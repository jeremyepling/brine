"""Verify a private 1.21.1 NeoForge Brine history smoke run after clean shutdown.

Use a fresh guarded ScriptedClient copy of the pack assistant typed fixture
with saves/playtest, authorized Survival, and frozen noon. Use typed as the
voice host profile key and keep speech disabled. Set BRINE_HISTORY_DIR to the
same empty ROOT/history directory for the host and JVM. The typed harness
submits the addressed chat in-game and probes the integrated server.

Run python -B scripts/check-pack-history.py ROOT from this checkout once the
client and host have stopped. The checker reads the journal, logs and save.
"""

import argparse
import json
from pathlib import Path
import re
import runpy
from uuid import UUID


controls = runpy.run_path(str(Path(__file__).with_name("check-pack-controls.py")))
require, snapshot = (controls[key] for key in ("require", "snapshot"))
PROMPT = "set the time to midnight"
REPLY = "Applied /time set 18000."
EVENT_ORDER = ("request", "decision", "result")


def check_history(directory, world, profile, session, version):
    files = sorted(directory.glob("*.jsonl"))
    require(files, "Missing JSONL journal in the shared BRINE_HISTORY_DIR")
    events = []
    for path in files:
        for number, line in enumerate(path.read_text(encoding="utf8").splitlines(), 1):
            try:
                event = json.loads(line)
            except ValueError as exc:
                raise AssertionError(f"Invalid JSON in {path.name}, line {number}") from exc
            require(isinstance(event, dict), f"Expected an event object in {path.name}, line {number}")
            events.append(event)

    for event in events:
        require(event.get("event") in EVENT_ORDER, "Unexpected event in the typed turn journal")
        time = event.get("time")
        require(type(time) is int and 10**12 <= time < 10**13, "Journal time must be epoch milliseconds")
    # The client and host append separately and can timestamp events in the same millisecond.
    events.sort(key=lambda event: (event["time"], EVENT_ORDER.index(event["event"])))
    require(tuple(event["event"] for event in events) == EVENT_ORDER,
            "The one typed turn must produce exactly one ordered request, decision and result")
    request, decision, result = events
    for key in ("id", "session"):
        value = request.get(key)
        try:
            valid = isinstance(value, str) and str(UUID(value)) == value
        except ValueError:
            valid = False
        require(valid, f"Journal request {key} must be a canonical UUID")
        require(all(event.get(key) == value for event in events), f"Journal {key} changed during the turn")
    require(request.get("canControl") is True, "Expected journal to record the player's command permission")
    for event, expected in (
        (request, dict(source="chat", text=PROMPT, world=world, profile=profile, session=session,
                       version=version, minecraft="1.21.1", loader="neoforge", mode="survival",
                       dimension="minecraft:overworld")),
        (decision, dict(route="local", kind="time")),
        (result, dict(status="applied", message=REPLY)),
    ):
        for key, value in expected.items():
            require(event.get(key) == value, f"Journal {event['event']} has wrong {key}, expected {value!r}")


def verify(root):
    game = root / "game"
    world = game / "saves/playtest"
    client_log = (root / "typed-client.log").read_text(encoding="utf8", errors="replace")
    log = (game / "logs/latest.log").read_text(encoding="utf8", errors="replace")
    require("Minecraft 1.21.1 (minecraft)" in log and "(neoforge)" in log, "Expected Minecraft 1.21.1 NeoForge")
    loaded = re.search(r"^\s+brine (\S+) \(worldstudio_menu\)$", log, re.MULTILINE)
    require(loaded, "Missing loaded Brine version in game log")
    require("Minecraft playtest: mouse capture blocked" in client_log
            and "Minecraft playtest: all sound muted" in client_log,
            "Expected the protected, muted scripted client")

    addressed = f"@brine {PROMPT}"
    submitted = client_log.find(f"TYPED_SUBMITTED {addressed}")
    observed = client_log.find("TYPED_VERIFIED integrated server time 18000")
    require(0 <= submitted < observed, "Missing typed chat submission or independent integrated server result")
    chat = [line for line in log.splitlines() if "[CHAT]" in line or "[Not Secure]" in line]
    require(not any(addressed in line.lower() for line in chat), "Raw Brine request reached game chat")
    replies = [line.split("[brine] ", 1)[1] for line in chat if "[brine] " in line]
    require(replies.count(REPLY) == 1, "Expected one successful command result in Brine chat")

    voice = json.loads((root / "voice-state/typed/voice.json").read_text(encoding="utf-8-sig"))
    require(voice.get("voice") is False, "Voice recognition was enabled")
    data = snapshot(world)
    require("All dimensions are saved" in log and "Stopping server" in log
            and data["DayTime"] % 24000 == 18000 and data["GameRules"]["doDaylightCycle"] == "false",
            "Expected a clean save at frozen midnight")
    heartbeat = json.loads((game / "worldstudio/heartbeat.json").read_text(encoding="utf8"))
    check_history(root / "history", world.name, game.name, heartbeat["session"], loaded.group(1))
    print("BRINE HISTORY VERIFIED: private typed command set and saved 18000 ticks with one correlated journal turn")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("root", type=Path)
    args = parser.parse_args()
    verify(args.root.resolve(strict=True))
