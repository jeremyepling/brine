"""Studio 1.21.1 NeoForge smoke case on a disposable copy of saves/playtest.

Run 'prepare ROOT' while closed, then 'drive ROOT' during the guarded client,
then 'verify ROOT' after a normal save and shutdown. ROOT must be a fresh
Temp/worldstudio-voice-controls-* directory containing game and project.
The baseline needs commands, Survival, a free hotbar slot and frozen time
and weather. This exercises the integrated player boundary, not speech input.
"""
import argparse
import gzip
import json
import os
from pathlib import Path
import runpy
import time
import uuid


def require(ok, reason):
    if not ok:
        raise AssertionError(reason)


def snapshot(world):
    # Share Workbench's NBT reader rather than vendoring game data or a parser.
    workspace = next(parent / "workspace" for parent in Path(__file__).resolve().parents
                     if (parent / "workspace/tools/block-palette/lab/verify_world.py").is_file())
    reader = runpy.run_path(str(workspace / "tools/block-palette/lab/verify_world.py"))["read_nbt"]
    data = reader(gzip.decompress((world / "level.dat").read_bytes()))["Data"]
    require(data["Version"]["Name"] == "1.21.1", "Expected a 1.21.1 save")
    return data


def prepare(root, world):
    require(not (root / "game/worldstudio").exists(), "Prepare a fresh copy before launch")
    data = snapshot(world)
    player = data["Player"]
    require(data["allowCommands"] and player["playerGameType"] == 0, "Need authorized Survival")
    rules = data["GameRules"]
    require(rules["doFireTick"] == "true" and rules["doWeatherCycle"] == "false"
            and rules["doDaylightCycle"] == "false" and data["DayTime"] % 24000 != 6000,
            "Expected frozen weather and time outside noon, fire spread enabled")
    occupied = {stack["Slot"] for stack in player["Inventory"]}
    slot = next(i for i in range(9) if i not in occupied)
    files = [world / "level.dat", *(world / "playerdata").glob("*.dat")]
    require(len(files) == 2, "Only a single local player may be in this fixture")
    # A plain grant goes in the first empty slot. Select it without a keyboard
    # so that subsequent held-item actions edit exactly the stack just granted.
    key = b"\x03\x00\x10SelectedItemSlot"
    original = key + player["SelectedItemSlot"].to_bytes(4, "big")
    updated = key + slot.to_bytes(4, "big")
    changed = {}
    for path in files:
        require(path.resolve().is_relative_to(world), "Unexpected linked save file")
        blob = gzip.decompress(path.read_bytes())
        require(blob.count(key) == 1 and blob.count(original) == 1, "Unexpected selected slot tag")
        changed[path] = gzip.compress(blob.replace(original, updated))
    with (root / "controls-before.json").open("x", encoding="utf8") as out:
        json.dump({"slot": slot, "inventory": player["Inventory"]}, out)
    for path, blob in changed.items():
        temp = path.with_suffix(".studio-tmp")
        with temp.open("xb") as out:
            out.write(blob)
        os.replace(temp, path)
    print("PREPARED", slot)


def now():
    return int(time.time() * 1000)


def wait(label, check, seconds=15):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        value = check()
        if value:
            return value
        time.sleep(.1)
    raise TimeoutError(label)


def drive(root):
    require((root / "controls-before.json").is_file(), "Run prepare before launch")
    directory = root / "game/worldstudio"

    def read(name):
        try:
            return json.loads((directory / name).read_text(encoding="utf8"))
        except (FileNotFoundError, PermissionError, ValueError):
            return {}

    def heartbeat():
        h = read("heartbeat.json")
        return h if h.get("ready") and abs(h["time"] - now()) < 2500 else {}

    h = wait("authorized private player", lambda: heartbeat() or None, 180)
    session = h["session"]
    require(h["canGive"] and h["canControl"] and not h["creative"], "Wrong initial mode or permissions")
    inventory = wait("command inventory", lambda: (c if (c := read("commands.json")).get("session") == session else None))
    require({"gamemode", "time", "weather", "gamerule", "give", "enchant"} <= set(inventory["commands"]),
            "Missing vanilla command")
    require("doFireTick" in inventory["gamerules"], "Missing fire tick rule")

    def send(name, request_id=None, **fields):
        require(heartbeat().get("session") == session, "Session changed")
        key = request_id or str(uuid.uuid4())
        target = directory / name
        require(not target.exists(), "An earlier request is still pending")
        temp = directory / (str(uuid.uuid4()) + ".tmp")
        temp.write_text(json.dumps(dict(fields, session=session, time=now(), id=key)), encoding="utf8")
        os.replace(temp, target)
        wait("client claim of " + name, lambda: not target.exists())
        return key

    def catalog():
        key = send("catalog-request.json")
        return wait("fresh item catalog", lambda: (c if (c := read("catalog.json")).get("id") == key
                                                  and c.get("session") == session else None))

    def action(kind, value="", **options):
        print("ACTION", kind, value, flush=True)
        send("reply.json", message="Fixture", action=dict(options, kind=kind, value=value))
        time.sleep(.7)

    def mode(name, creative, can_give):
        action("gamemode", name)
        wait("mode " + name, lambda: (m := heartbeat()).get("session") == session
             and m["canControl"] and m["creative"] == creative and m["canGive"] == can_give)

    mode("creative", True, True)
    mode("spectator", False, False)
    mode("survival", False, True)
    action("weather", "rain")
    action("weather", "clear")
    action("time", "noon")
    action("gamerule", "false", rule="doFireTick")
    initial = catalog()
    require(initial.get("held") == "", "Selected hand must start empty")
    entries = {entry["id"]: entry["maxLevel"] for entry in initial["enchantments"]}
    require(entries["minecraft:efficiency"] == 5 and entries["minecraft:fortune"] == 3,
            "Unexpected enchantment limits")

    def ench(name, level):
        return {"id": "minecraft:" + name, "level": level}

    tool = dict(itemId="minecraft:diamond_pickaxe", count=1, maxStack=1,
                enchants=[ench("efficiency", 4), ench("fortune", 3)])
    # A conflicting second stack must prevent even the first stack being written.
    conflict = dict(tool, enchants=[ench("fortune", 3), ench("silk_touch", 1)])
    send("reply.json", message="conflict", items=[tool, conflict])
    require(catalog().get("held") == "", "Partial grant before validation")
    grant = send("reply.json", message="grant", items=[tool])
    first = catalog()["held"]
    require(first, "Missing granted tool")
    send("reply.json", grant, message="replay", items=[tool])
    action("enchant", held=first, enchants=[ench("unbreaking", 3)])
    second = catalog()["held"]
    require(second and second != first, "Enchantment failed or held token ignores component changes")
    for identity, forbidden in [(first, ench("mending", 1)), (second, ench("silk_touch", 1)),
                                (second, ench("efficiency", 6))]:
        action("enchant", held=identity, enchants=[forbidden])
        require(catalog()["held"] == second, "Stale, incompatible or excessive enchantment mutated the stack")
    print("DRIVER_COMPLETE", len(inventory["commands"]), "commands,", len(entries), "enchantments", flush=True)


def verify(root, world):
    before = json.loads((root / "controls-before.json").read_text(encoding="utf8"))
    data = snapshot(world)
    player = data["Player"]
    require(data["DayTime"] % 24000 == 6000, "Noon was not saved")
    require(data["GameRules"]["doFireTick"] == "false", "Fire spread was not disabled")
    require(not data["raining"] and not data["thundering"], "Weather not cleared")
    require(player["playerGameType"] == 0, "Did not return to Survival")
    require(player["SelectedItemSlot"] == before["slot"], "Selected slot changed")
    stacks = player["Inventory"]
    others = [stack for stack in stacks if stack["Slot"] != before["slot"]]
    require(others == before["inventory"], "An earlier stack changed or an extra grant survived")
    require(len(stacks) == len(others) + 1, "Expected one new stack")
    held = next(stack for stack in stacks if stack["Slot"] == before["slot"])
    require(held["id"] == "minecraft:diamond_pickaxe" and held["count"] == 1, "Wrong held item")
    expected = {"minecraft:efficiency": 4, "minecraft:fortune": 3, "minecraft:unbreaking": 3}
    require(held["components"]["minecraft:enchantments"]["levels"] == expected, "Incorrect enchantments")
    log = (root / "game/logs/latest.log").read_text(encoding="utf8", errors="replace")
    for command in ("weather rain", "weather clear"):
        require(any(tag + " Applied /" + command in log for tag in ("[brine]", "[Studio]")), "Missing outcome for " + command)
    print("SAVE_VERIFIED", len(others), "original stacks preserved,", expected)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("step", choices=["prepare", "drive", "verify"])
    parser.add_argument("root", type=Path)
    args = parser.parse_args()
    base = args.root.resolve(strict=True)
    require(base.parent.name.lower() == "temp" and base.name.startswith("worldstudio-voice-controls-")
            and (base / "project").is_dir(), "Need isolated Temp/worldstudio-voice-controls-*")
    save = base / "game/saves/playtest"
    require(save.resolve(strict=True) == save and (base / "game/worldstudio").resolve() == base / "game/worldstudio",
            "Linked worlds or mailboxes are not allowed")
    if args.step == "prepare":
        prepare(base, save)
    elif args.step == "drive":
        drive(base)
    else:
        verify(base, save)
