"""Verify the private Brine typed-context case after stopping the client and host.

Use a disposable 1.21.1 NeoForge ScriptedClient with the typed ChatScreen
fixture in experiments/pack-context/TypedCheck.java and a copy of the authorized
Survival saves/playtest baseline. Install the current pack client and run
node experiments/pack-context/host.mjs ROOT for the private typed profile.
Give the JVM BRINE_HISTORY_DIR=ROOT/history and save the guarded launcher
output to ROOT/typed-client.log. The test host simulates a single model rate
limit during the first request. Keep all captures and saves private.

From the checkout run python -B scripts/check-pack-context.py ROOT.
"""

import argparse
from collections import defaultdict
import json
import math
from pathlib import Path
import re
import runpy
from uuid import UUID


VERSION = (Path(__file__).resolve().parents[1] / "pack-client/version.txt").read_text().strip()
controls = runpy.run_path(str(Path(__file__).with_name("check-pack-controls.py")))
require, snapshot = (controls[key] for key in ("require", "snapshot"))

TABLE = "minecraft:crafting_table"
PEARL = "minecraft:ender_pearl"
STICK = "minecraft:stick"
BOX = "minecraft:blue_shulker_box"
CARROT = "minecraft:carrot"
SHIELD = "minecraft:shield"
ARMOR = {
    "head": "minecraft:iron_helmet",
    "chest": "minecraft:chainmail_chestplate",
    "legs": "minecraft:golden_leggings",
    "feet": "minecraft:leather_boots",
}
CONTENTS = [("minecraft:diamond", 4), ("minecraft:torch", 17)]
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
    countdown = list(re.finditer(r"^CONTEXT_RETRY_SECONDS ([1-6])$", launcher, re.MULTILINE))
    seconds = [int(marker.group(1)) for marker in countdown]
    clear = list(re.finditer(r"^CONTEXT_RETRY_CLEARED$", launcher, re.MULTILINE))
    require(len(seconds) >= 2 and seconds[0] == 6
            and all(before > after for before, after in zip(seconds, seconds[1:])),
            "Expected the retry overlay to start at six seconds and count down")
    require(len(clear) == 1
            and launcher.index(f"CONTEXT_SUBMITTED 1 @brine {PROMPTS[0]}") < countdown[0].start()
            and countdown[-1].end() < clear[0].start() < launcher.index(f"CONTEXT_VERIFIED 1 {ids[0]}"),
            "The retry overlay must appear during the first request and clear after its reply")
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
            require(not any(json.dumps(value) in line
                            for value in (BOX, CARROT, SHIELD, "Brine context source", "playerContext",
                                          "player", "hotbar", "inventory", "health", "totalXp")),
                    "The history included private player state")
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
        require(decision.get("profileKey") == "typed" and decision.get("route") == "codex",
                f"Turn {index} did not reach the private Codex test double")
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


def check_player_context(root):
    path = root / "player-context.jsonl"
    turns = [json.loads(line) for line in path.read_text(encoding="utf8").splitlines()]
    require([turn["request"] for turn in turns] == list(PROMPTS),
            "Expected exactly one model call for each typed request in sequence")

    def stack(item):
        return item.get("id"), item.get("count")

    for index, turn in enumerate(turns, 1):
        player = turn["player"]
        require(isinstance(player, dict), f"Turn {index} has no live player state in the model prompt")
        require(turn.get("isolated") is True, f"Turn {index} must use an isolated model turn")
        expected_stats = dict(health=14, maxHealth=20, hunger=13, saturation=3,
                              level=7, totalXp=96, xpToNextLevel=16)
        for key, value in expected_stats.items():
            require(player.get(key) == value, f"Turn {index} has wrong player {key}")
        require(math.isclose(player.get("progress", -1), 5 / 21, abs_tol=1e-5),
                f"Turn {index} has wrong XP progress")

        selected = 1 if index == 4 else 0
        expected_hand = (STICK, 1) if selected == 1 else (PEARL, 2)
        require(player["selectedSlot"] == selected and stack(player["mainHand"]) == expected_hand,
                f"Turn {index} has stale main-hand state")
        require(stack(player["offHand"]) == (SHIELD, 1),
                f"Turn {index} has wrong offhand")
        require({slot: stack(item) for slot, item in player["armor"].items()}
                == {slot: (item, 1) for slot, item in ARMOR.items()},
                f"Turn {index} has wrong equipped armor")
        expected_hotbar = [(0, PEARL, 2), (1, STICK, 1)]
        if index == 6:
            expected_hotbar.append((2, PEARL, 16))
        require([(item["slot"], *stack(item)) for item in player["hotbar"]] == expected_hotbar,
                f"Turn {index} has wrong hotbar or missed the prior grant")
        require([(item["slot"], *stack(item)) for item in player["inventory"]]
                == [(11, BOX, 1), (14, CARROT, 7)], f"Turn {index} has wrong main inventory")
        box, _ = player["inventory"]
        require([stack(item) for item in box["contents"]] == CONTENTS,
                f"Turn {index} has wrong shulker contents")
        require("Brine context source" not in json.dumps(player),
                f"Turn {index} model prompt leaked the custom item name")


def check_save(root):
    data = snapshot(root / "game/saves/playtest")
    player = data["Player"]
    require(data["allowCommands"] and player["playerGameType"] == 0 and player["SelectedItemSlot"] == 0,
            "Save must retain the authorized Survival player and original selected slot")
    inventory = player["Inventory"]
    require(sorted(stack["Slot"] for stack in inventory) == [-106, 0, 1, 2, 3, 11, 14, 100, 101, 102, 103],
            "Unexpected saved slot, lost stack or unsolicited grant")
    slots = {stack["Slot"]: {key: value for key, value in stack.items() if key != "Slot"} for stack in inventory}
    original = slots[0]
    require(set(original) == {"id", "count", "components"} and original["id"] == PEARL and original["count"] == 2,
            "Named source stack was replaced or its count changed")
    components = original["components"]
    require(set(components) == {"minecraft:custom_name"}, "Original components changed")
    name = json.loads(components["minecraft:custom_name"])
    require(name in ("Brine context source", {"text": "Brine context source"}), "Original custom name changed")
    for slot, item, count in ((1, STICK, 1), (2, PEARL, 16), (3, TABLE, 3), (14, CARROT, 7),
                              (-106, SHIELD, 1), (100, ARMOR["feet"], 1), (101, ARMOR["legs"], 1),
                              (102, ARMOR["chest"], 1), (103, ARMOR["head"], 1)):
        require(slots[slot] == {"id": item, "count": count},
                f"Saved slot {slot} must contain exactly {count} unmodified {item}")
    box = slots[11]
    require(box["id"] == BOX and box["count"] == 1, "Saved inventory must keep the original shulker")
    contents = box["components"]["minecraft:container"]
    require([(entry["slot"], entry["item"]["id"], entry["item"]["count"]) for entry in contents]
            == [(1, *CONTENTS[0]), (2, *CONTENTS[1])], "Saved shulker contents changed")


def verify(root):
    log = (root / "game/logs/latest.log").read_text(encoding="utf8", errors="replace")
    ids = check_client(root, log)
    voice = json.loads((root / "voice-state/typed/voice.json").read_text(encoding="utf-8-sig"))
    require(voice.get("voice") is False, "Voice recognition must stay disabled for typed input")
    check_player_context(root)
    replies = check_history(root, ids)
    chat = [line for line in log.splitlines() if "[CHAT]" in line or "[Not Secure]" in line]
    require(not any("Codex rate limited." in line for line in chat),
            "The above-hotbar retry notice reached chat")
    require(not any("@brine " + prompt.lower() in line.lower() for prompt in PROMPTS for line in chat),
            "An addressed Brine message reached public chat")
    hud = [line.split("[brine] ", 1)[1] for line in chat if "[brine] " in line]
    turn_replies = [message for message in hud if message in replies]
    require(turn_replies == replies, "Expected exactly one visible reply in the HUD for each private turn")
    check_save(root)
    print("BRINE CONTEXT VERIFIED: six typed Codex turns, a transient retry countdown, fresh player state, "
          "separate crosshair and hand, table recipe, stale refusal, private journal, and exact grants saved")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    args = parser.parse_args()
    verify(args.root.resolve(strict=True))
