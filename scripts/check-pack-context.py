"""Verify the private Brine typed-context case after stopping the client and host.

Use a disposable 1.21.1 NeoForge ScriptedClient with the typed ChatScreen
fixture in experiments/pack-context/TypedCheck.java and a copy of the authorized Survival saves/playtest baseline. Install
the current pack client and start the matching host with a private typed profile.
Disable recognition and give the JVM and host the same empty BRINE_HISTORY_DIR
at ROOT/history. Save the guarded launcher output to ROOT/typed-client.log.

From the checkout run python -B scripts/check-pack-context.py ROOT.
"""

import argparse
from collections import defaultdict
import json
from pathlib import Path
import re
import runpy
from uuid import UUID


VERSION = (Path(__file__).resolve().parents[1] / "pack-client/version.txt").read_text().strip()
controls = runpy.run_path(str(Path(__file__).with_name("check-pack-controls.py")))
require, snapshot = (controls[key] for key in ("require", "snapshot"))

TABLE = "minecraft:crafting_table"
PEARL = "minecraft:ender_pearl"
PEARL_PROMPT = "give me another stack of what I am holding"
PROMPTS = (
    "what is this",
    "what am I holding",
    "how do I make that block",
    PEARL_PROMPT,
    PEARL_PROMPT,
    "give me 3 of these",
)
STATUSES = ("replied", "replied", "answered", "refused", "applied", "applied")
EVENT_ORDER = ("request", "decision", "result")


def check_client(root, log):
    launcher = (root / "typed-client.log").read_text(encoding="utf8", errors="replace")
    require("Minecraft playtest: mouse capture blocked" in launcher
            and "Minecraft playtest: all sound muted" in launcher,
            "Expected the protected, muted scripted client")
    require("Minecraft 1.21.1 (minecraft)" in log and "(neoforge)" in log
            and re.search(rf"^\s+brine {re.escape(VERSION)} \(brine\)$", log, re.MULTILINE),
            f"Expected brine {VERSION} on Minecraft 1.21.1 NeoForge")
    require("CONTEXT_INITIAL table=0,202,3 held=minecraft:ender_pearl count=2 swap=minecraft:stick" in launcher,
            "Missing controlled crosshair and inventory setup")
    markers = re.findall(r"^CONTEXT_(SUBMITTED|VERIFIED) (\d+) (.+)$", launcher, re.MULTILINE)
    require(len(markers) == 2 * len(PROMPTS), "Expected six complete typed turns and matching server checks")
    ids = []
    for index, prompt in enumerate(PROMPTS, 1):
        submitted, verified = markers[2 * (index - 1):2 * index]
        require(submitted == ("SUBMITTED", str(index), "@brine " + prompt),
                f"Wrong ChatScreen input for turn {index}")
        kind, number, nonce = verified
        require(kind == "VERIFIED" and number == str(index) and str(UUID(nonce)) == nonce,
                f"Missing server check for turn {index}")
        ids.append(nonce)
    require(len(set(ids)) == len(PROMPTS), "Each turn needs a distinct journal request ID")
    submitted = launcher.index(f"CONTEXT_SUBMITTED 4 @brine {PEARL_PROMPT}")
    swapped = launcher.find("CONTEXT_SWITCHED slot=1")
    verified = launcher.index(f"CONTEXT_VERIFIED 4 {ids[3]}")
    require(submitted < swapped < verified, "The stale turn must switch slots after submitting and before verification")
    require("Stopping server" in log and "All dimensions are saved" in log,
            "Expected the scripted client to close and save cleanly")
    return ids


def check_history(root, ids):
    heartbeat = json.loads((root / "game/brine/heartbeat.json").read_text(encoding="utf8"))
    session = heartbeat["session"]
    grouped = defaultdict(list)
    for path in sorted((root / "history").glob("*.jsonl")):
        for line in path.read_text(encoding="utf8").splitlines():
            event = json.loads(line)
            key = event.get("event")
            require(key in EVENT_ORDER, f"Unexpected event {key!r} in {path.name}")
            time = event.get("time")
            require(type(time) is int and 10**12 <= time < 10**13, "Journal time must be epoch milliseconds")
            require(event.get("session") == session, "History includes activity from another session")
            grouped[event.get("id")].append(event)
    require(set(grouped) == set(ids), "History should contain exactly the six submitted request IDs")

    replies = []
    for index, (nonce, prompt, status) in enumerate(zip(ids, PROMPTS, STATUSES, strict=True), 1):
        # The host and game append separately and may timestamp events in the same millisecond.
        events = sorted(grouped[nonce], key=lambda event: (event["time"], EVENT_ORDER.index(event["event"])))
        require(tuple(event["event"] for event in events) == EVENT_ORDER,
                f"Turn {index} needs exactly one request, decision and result in order")
        request, decision, result = events
        context = dict(source="chat", text=prompt, world="playtest", profile="game", mode="survival",
                       dimension="minecraft:overworld", minecraft="1.21.1", loader="neoforge",
                       version=VERSION, canGive=True, canControl=True)
        for key, value in context.items():
            require(request.get(key) == value, f"Turn {index} has wrong request {key}")
        require(decision.get("profileKey") == "typed" and decision.get("route") == "local",
                f"Turn {index} did not use the private local host decision")
        if index <= 3:
            require(not decision.get("items"), f"Read-only turn {index} planned a grant")
        else:
            item, count = (PEARL, 16) if index <= 5 else (TABLE, 3)
            items = decision.get("items") or []
            require(len(items) == 1 and items[0].get("itemId") == item and items[0].get("count") == count
                    and not items[0].get("enchants"), f"Turn {index} planned the wrong stack")
        require(result.get("status") == status,
                f"Turn {index} expected {status}, got {result.get('status')}: {result.get('message')}")
        require(isinstance(result.get("message"), str) and result["message"].strip(), f"Turn {index} has no reply")
        replies.append(result["message"])

    require(TABLE in replies[0] and PEARL not in replies[0], "The block answer must identify the aimed crafting table")
    require(PEARL in replies[1] and TABLE not in replies[1], "The hand answer must identify the held ender pearl")
    recipe = replies[2].lower()
    header, _, grid = recipe.partition(": ")
    rows = [row.split(" | ") for row in grid.split(" / ")]
    require(TABLE in header and [len(row) for row in rows] == [2, 2]
            and all("plank" in cell for row in rows for cell in row),
            "The recipe must describe a two-by-two grid of planks for the aimed crafting table")
    require(replies[3] == "Your reference changed. Nothing given.", "The stale turn must refuse the changed reference")
    require(replies[4:] == ["Added 16 Ender Pearl.", "Added 3 Crafting Table."],
            "Expected the two successful plain-stack receipts")
    return replies


def check_save(root):
    data = snapshot(root / "game/saves/playtest")
    player = data["Player"]
    require(data["allowCommands"] and player["playerGameType"] == 0 and player["SelectedItemSlot"] == 0,
            "Save must retain the authorized Survival player and original selected slot")
    inventory = player["Inventory"]
    require(sorted(stack["Slot"] for stack in inventory) == [0, 1, 2, 3],
            "Unexpected saved slot, lost stack or unsolicited grant")
    slots = {stack["Slot"]: {key: value for key, value in stack.items() if key != "Slot"} for stack in inventory}
    original = slots[0]
    require(set(original) == {"id", "count", "components"} and original["id"] == PEARL and original["count"] == 2,
            "Named source stack was replaced or its count changed")
    components = original["components"]
    require(set(components) == {"minecraft:custom_name"}, "Original components changed")
    name = json.loads(components["minecraft:custom_name"])
    require(name in ("Brine context source", {"text": "Brine context source"}), "Original custom name changed")
    for slot, item, count in ((1, "minecraft:stick", 1), (2, PEARL, 16), (3, TABLE, 3)):
        require(slots[slot] == {"id": item, "count": count},
                f"Saved slot {slot} must contain exactly {count} unmodified {item}")


def verify(root):
    log = (root / "game/logs/latest.log").read_text(encoding="utf8", errors="replace")
    ids = check_client(root, log)
    voice = json.loads((root / "voice-state/typed/voice.json").read_text(encoding="utf-8-sig"))
    require(voice.get("voice") is False, "Voice recognition must stay disabled for typed input")
    replies = check_history(root, ids)
    chat = [line for line in log.splitlines() if "[CHAT]" in line or "[Not Secure]" in line]
    require(not any("@brine " + prompt.lower() in line.lower() for prompt in PROMPTS for line in chat),
            "An addressed Brine message reached public chat")
    hud = [line.split("[brine] ", 1)[1] for line in chat if "[brine] " in line]
    turn_replies = [message for message in hud if message in replies]
    require(turn_replies == replies, "Expected exactly one visible reply in the HUD for each private turn")
    check_save(root)
    print("BRINE CONTEXT VERIFIED: six typed turns, correct block and hand, table recipe, stale refusal, "
          "and exact plain grants saved alongside the named source stack")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    args = parser.parse_args()
    verify(args.root.resolve(strict=True))
