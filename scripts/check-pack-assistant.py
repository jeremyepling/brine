"""Live Studio player assistant fixture for private 1.21.1 NeoForge.

Make a fresh Temp/worldstudio-player-assistant-* copy with game/saves/playtest
and project. Use the closed Survival pack-controls baseline with frozen time,
commands enabled and two free hotbar slots. Leave the voice host stopped.
Run prepare while closed, outbound during the first guarded ScriptedClient,
and checkpoint after clean shutdown. Reopen the exact same copy without edits,
run return during the second launch, then verify after clean shutdown.

When structure generation is disabled, outbound checks the fast refusal.
For a separate positive lookup, use prepare ROOT --locate-village on a fresh
copy with village structures in its generator, then run locate ROOT while live.
The typed step verifies a separate private profile after its chat fixture submits
the brine request through the screen and it saves, with voice recognition off.
The outbound and return steps drive structured client replies directly. Use
their output and both client logs as evidence. The typed check adds the client
chat and host path without using a microphone.
"""
import argparse
import gzip
import json
import math
import os
from pathlib import Path
import re
import runpy
import uuid


controls = runpy.run_path(str(Path(__file__).with_name("check-pack-controls.py")))
require, wait, now, snapshot = (controls[key] for key in ("require", "wait", "now", "snapshot"))
PACK = "studio_assistant_fixture"
OBJECTIVE = "studio_assist"
TAG = "studio_assistant_ready"
EQUIPMENT = {
    "weapon.mainhand": ("diamond_pickaxe", "Fixture pickaxe", 87),
    "armor.head": ("diamond_helmet", "Fixture helmet", 34),
    "armor.feet": ("diamond_boots", "Fixture boots", 26),
    "spare": ("diamond_helmet", "Fixture spare", 55),
}
PROBES = {
    "start": 11001, "depart": 11002, "missing_mark": 11003, "arrive": 11004,
    "effect_on": 11005, "effect_off": 11006, "experience": 11007,
    "reject_armor": 11008, "repair_armor": 11009, "reject_hand": 11010,
    "repair_hand": 11011, "reopened": 11012, "returned": 11013,
    "blocked": 11014, "unblock": 11015, "retry_back": 11016,
}


def write_json(path, value):
    with path.open("x", encoding="utf8") as out:
        json.dump(value, out, indent=2, default=list)


def read_json(path):
    return json.loads(path.read_text(encoding="utf8"))


def normalized(value):
    return json.loads(json.dumps(value, default=list))


def xyz(pos):
    return " ".join(str(coord) for coord in pos)


def at(pos):
    x, y, z = pos
    return f"if entity @s[x={x},y={y},z={z},distance=..0.05]"


def damage(slot, level):
    return f"if items entity @s {slot} minecraft:{EQUIPMENT[slot][0]}[minecraft:damage={level}]"


def fixture_pack(world, plan):
    base, away = plan["base"], plan["away"]
    spare = f"hotbar.{plan['spare']}"
    path = world / "datapacks" / PACK
    path.mkdir()
    write_json(path / "pack.mcmeta", {"pack": {"pack_format": 48, "description": "Studio assistant live fixture"}})

    def text(path, value):
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("x", encoding="utf8", newline="\n") as out:
            out.write(value + "\n")

    def function(name, lines):
        text(path / f"data/{PACK}/function/{name}.mcfunction", "\n".join(lines))

    for event in ["load", "tick"]:
        tags = path / f"data/minecraft/tags/function/{event}.json"
        tags.parent.mkdir(parents=True, exist_ok=True)
        write_json(tags, {"values": [f"{PACK}:{event}"]})
    function("load", [f"scoreboard objectives add {OBJECTIVE} dummy"])
    low_x, high_x = math.floor(base[0]) - 1, math.floor(away[0]) + 1
    y, z = base[1], math.floor(base[2])
    setup = [f"fill {low_x} {y} {z-1} {high_x} {y+2} {z+1} minecraft:air",
             f"fill {low_x} {y-1} {z-1} {high_x} {y-1} {z+1} minecraft:sea_lantern",
             f"tp @s {xyz(base)}",
             "difficulty peaceful", "gamerule doMobSpawning false",
             "gamerule doDaylightCycle false", "time set 6000"]
    for slot, (item, name, wear) in EQUIPMENT.items():
        target = spare if slot == "spare" else slot
        setup.append(f'item replace entity @s {target} with minecraft:{item}'
                     f'[minecraft:damage={wear},minecraft:custom_name=\'"{name}"\','
                     'minecraft:enchantments={levels:{"minecraft:unbreaking":3}},'
                     f'minecraft:custom_data={{studioFixture:"{name}"}}]')
    setup.extend([f"tag @s add {TAG}", "say assistant-fixture seeded"])
    function("seed", setup)

    held, head, boots = "weapon.mainhand", "armor.head", "armor.feet"
    worn_initial = f"{damage(head, 34)} {damage(boots, 26)}"
    worn_repaired = f"{damage(head, 0)} {damage(boots, 0)}"
    effect = 'entity @s active_effects[{id:"minecraft:night_vision"}]'
    assertions = {
        "start": f"{at(base)} {damage(held, 87)} {worn_initial} if entity @s[level={plan['starting_xp']}]",
        "depart": at(away), "missing_mark": at(away), "arrive": at(base),
        "effect_on": f"if score #duration {OBJECTIVE} matches 11000..12000",
        "effect_off": f"unless data {effect}",
        "experience": f"if entity @s[level={plan['starting_xp'] + 30}]",
        "reject_armor": f"{damage(held, 87)} {worn_initial}",
        "repair_armor": f"{damage(held, 87)} {worn_repaired}",
        "reject_hand": f"{damage(held, 87)} {worn_repaired}",
        "repair_hand": f"{damage(held, 0)} {worn_repaired}",
        "reopened": at(base), "returned": at(away), "blocked": at(away),
        "unblock": at(away), "retry_back": at(base),
    }
    tick = [f"execute as @a[tag=!{TAG}] at @s run function {PACK}:seed",
            f"execute store result score #time {OBJECTIVE} run time query daytime"]
    for name, minute in PROBES.items():
        lines = ["time set 6000", f"scoreboard players set #pass {OBJECTIVE} 0"]
        if name == "depart":
            lines.append(f"tp @s {xyz(away)}")
        if name in {"blocked", "unblock"}:
            block = "minecraft:stone" if name == "blocked" else "minecraft:air"
            lines.append(f"setblock {math.floor(base[0])} {y} {z} {block}")
        if name == "effect_on":
            lines.append(f"execute store result score #duration {OBJECTIVE} run data get {effect}.duration")
        lines.extend([
            f"execute {assertions[name]} run scoreboard players set #pass {OBJECTIVE} 1",
            f"execute if score #pass {OBJECTIVE} matches 1 run say assistant-fixture {name} PASS",
            f"execute unless score #pass {OBJECTIVE} matches 1 run say assistant-fixture {name} FAIL",
        ])
        function(name, lines)
        tick.append(f"execute if score #time {OBJECTIVE} matches {minute} as @a[tag={TAG}] at @s run function {PACK}:{name}")
    function("tick", tick)


def prepare(root, world, enable_structures=False):
    require(not (root / "game/worldstudio").exists() and not (root / "game/logs").exists(),
            "Prepare a fresh, closed copy without old Studio mailboxes or logs")
    data = snapshot(world)
    player = data["Player"]
    require(data["allowCommands"] and player["playerGameType"] == 0
            and player["Dimension"] == "minecraft:overworld" and TAG not in player.get("Tags", []),
            "Need a fresh authorized Overworld Survival baseline")
    require(data["GameRules"]["doDaylightCycle"] == "false", "Baseline must have frozen time")
    require(not player.get("active_effects"), "Need an effect-free player")
    occupied = {stack["Slot"] for stack in player["Inventory"]}
    require(100 not in occupied and 103 not in occupied, "Need empty helmet and boots slots")
    empty = [slot for slot in range(9) if slot not in occupied]
    require(len(empty) >= 2, "Need two empty hotbar slots")
    slot, spare = empty[:2]
    x, _, z = player["Pos"]
    base = [math.floor(x) + .5, 240, math.floor(z) + .5]
    away = [base[0] + 8, 240, base[2]]
    structures = data["WorldGenSettings"]["generate_features"]
    if enable_structures and not structures:
        generator = data["WorldGenSettings"]["dimensions"]["minecraft:overworld"]["generator"]
        require(generator["type"] == "minecraft:flat"
                and "minecraft:villages" in generator["settings"]["structure_overrides"],
                "Need a flat baseline configured to place villages when structures are enabled")
    plan = dict(base=base, away=away, slot=slot, spare=spare, inventory=player["Inventory"],
                starting_xp=player["XpLevel"], structures=bool(structures or enable_structures))
    files = [world / "level.dat", *(world / "playerdata").glob("*.dat")]
    require(len(files) == 2, "Need one saved local player")
    key = b"\x03\x00\x10SelectedItemSlot"
    original = key + player["SelectedItemSlot"].to_bytes(4, "big")
    updated = key + slot.to_bytes(4, "big")
    replacements = {}
    for path in files:
        require(path.resolve(strict=True) == path and path.stat().st_nlink == 1, "Need private save files")
        blob = gzip.decompress(path.read_bytes())
        require(blob.count(key) == 1 and blob.count(original) == 1, "Unexpected selected slot tag")
        blob = blob.replace(original, updated)
        if path.name == "level.dat" and enable_structures and not structures:
            disabled = b"\x01\x00\x11generate_features\x00"
            require(blob.count(disabled) == 1, "Unexpected structure generation tag")
            blob = blob.replace(disabled, disabled[:-1] + b"\x01")
        replacements[path] = gzip.compress(blob)
    require((world / "datapacks").resolve(strict=True) == world / "datapacks", "Need private datapack folder")
    write_json(root / "assistant-plan.json", plan)
    fixture_pack(world, plan)
    for path, blob in replacements.items():
        temp = path.with_suffix(".studio-assistant-tmp")
        with temp.open("xb") as out:
            out.write(blob)
        os.replace(temp, path)
    print("PREPARED", json.dumps(normalized(plan)), flush=True)


class Driver:
    def __init__(self, root, excluded_session=None):
        self.directory = root / "game/worldstudio"
        self.log = root / "game/logs/latest.log"
        h = wait("ready, private Survival player", lambda: (h if (h := self.heartbeat()).get("session")
                 and h["session"] != excluded_session and h.get("canGive") and h.get("canControl")
                 and not h.get("creative") else None), 180)
        self.hello = {key: h[key] for key in ("session", "pid", "player")}
        self.session = h["session"]
        inventory = wait("command inventory", lambda: (c if (c := self.read("commands.json")).get("session")
                         == self.session else None))
        expected = {"time", "teleport", "locate", "experience", "effect", "item"}
        require(expected <= set(inventory["commands"]), "Missing vanilla player-assistant command")

    def read(self, name):
        try:
            return read_json(self.directory / name)
        except (FileNotFoundError, PermissionError, ValueError):
            return {}

    def heartbeat(self):
        h = self.read("heartbeat.json")
        return h if h.get("ready") and abs(h["time"] - now()) < 2500 else {}

    def send(self, name, request_id=None, old_session=None, **fields):
        require(self.heartbeat().get("session") == self.session, "Player session changed")
        key = request_id or str(uuid.uuid4())
        target = self.directory / name
        require(not target.exists(), "An earlier request is pending")
        temp = self.directory / (str(uuid.uuid4()) + ".tmp")
        write_json(temp, dict(fields, session=old_session or self.session, time=now(), id=key))
        os.replace(temp, target)
        wait("client claim of " + name, lambda: not target.exists())
        return key

    def catalog(self):
        key = self.send("catalog-request.json")
        result = wait("fresh equipment catalog", lambda: (c if (c := self.read("catalog.json")).get("id")
                      == key and c.get("session") == self.session else None))
        require(result["heldName"] == "Fixture pickaxe", "Catalog points to the wrong held stack")
        require(str(uuid.UUID(result["held"])) == result["held"] and str(uuid.UUID(result["armor"])) == result["armor"]
                and result["held"] != result["armor"], "Invalid equipment tokens")
        return result

    def observe(self, pattern, offset=0, seconds=15):
        def read_match():
            with self.log.open("rb") as stream:
                stream.seek(offset)
                return re.search(pattern, stream.read().decode("utf8", errors="replace"), re.IGNORECASE)
        observed = wait(pattern, read_match, seconds).group(0)
        print("OBSERVED", observed, flush=True)
        return observed

    def action(self, kind, value="", expect=None, timeout=15, **options):
        offset = self.log.stat().st_size
        print("ACTION", kind, value, flush=True)
        key = self.send("reply.json", message="Fixture", action=dict(options, kind=kind, value=value))
        result = None
        if expect:
            result = self.observe(r"\[(?:brine|Studio)\] [^\r\n]*(?:" + expect + r")[^\r\n]*", offset, timeout)
        return key, result

    def probe(self, name):
        offset = self.log.stat().st_size
        self.action("time", str(PROBES[name]))
        observed = self.observe(rf"assistant-fixture {name} (?:PASS|FAIL)", offset)
        require(observed.endswith("PASS"), f"Independent server assertion failed at {name}")


def require_coords(text, point):
    x, y, z = map(math.floor, point)
    require(re.search(rf"(?<![\d.\-]){x}(?:\.\d+)?\s*[, ]\s*{y}(?:\.\d+)?\s*[, ]\s*{z}(?:\.\d+)?(?![\d.])", text),
            f"Studio returned wrong coordinates for {point}")


def locate_village(driver, enabled):
    if enabled:
        _, found = driver.action("locate", "village", expect=r"Nearest village at|Could not locate a village", timeout=45)
        require(re.search(r"Nearest village at \[[-\d]+, ~, [-\d]+\] \(\d+ blocks away\)", found),
                "Expected a village with coordinates and distance")
    else:
        driver.action("locate", "village", expect=r"Could not locate a village\. Structure generation is disabled", timeout=5)


def locate_only(root):
    plan = read_json(root / "assistant-plan.json")
    driver = Driver(root)
    driver.probe("arrive")
    locate_village(driver, plan["structures"])
    driver.probe("arrive")
    write_json(root / "assistant-locate.json", dict(driver.hello, structures=plan["structures"]))


def outbound(root):
    plan = read_json(root / "assistant-plan.json")
    require(not (root / "assistant-outbound.json").exists(), "Use a fresh fixture for another outbound run")
    driver = Driver(root)
    driver.observe(r"assistant-fixture seeded")
    driver.probe("start")
    _, position = driver.action("position", expect=r"You are at .*Biome is")
    require_coords(position, plan["base"])
    driver.action("mark", "base", expect="Remembered base at")
    _, place = driver.action("places", expect="base at")
    require_coords(place, plan["base"])
    driver.probe("depart")
    driver.action("back", expect="No previous trip")
    driver.action("travel", "missing", expect="No saved place named missing")
    driver.probe("missing_mark")
    driver.action("travel", "base", expect="Traveled to base at")
    driver.probe("arrive")
    if not plan.get("structures", True):
        locate_village(driver, enabled=False)
        driver.probe("arrive")
    driver.action("effect", "night_vision", expect=r"Applied /effect give", rule="600")
    driver.probe("effect_on")
    driver.action("clearEffect", "night_vision", expect=r"Applied /effect clear")
    driver.probe("effect_off")
    xp_id, _ = driver.action("experience", "30", expect=r"Applied /experience add", rule="levels")
    driver.send("reply.json", request_id=xp_id, message="Replay", action=dict(kind="experience", value="30", rule="levels"))
    driver.probe("experience")
    first = driver.catalog()
    driver.action("repair", "armor", expect="Nothing repaired", held=first["held"])
    driver.probe("reject_armor")
    driver.action("repair", "armor", expect=r"Repaired (?:your )?worn equipment", held=first["armor"])
    driver.probe("repair_armor")
    second = driver.catalog()
    require(second["held"] == first["held"] and second["armor"] != first["armor"], "Wrong stack changed during armor repair")
    driver.action("repair", "hand", expect="Nothing repaired", held=first["armor"])
    driver.probe("reject_hand")
    driver.action("repair", "hand", expect="Repaired your held item", held=second["held"])
    driver.probe("repair_hand")
    third = driver.catalog()
    require(third["held"] != first["held"] and third["armor"] == second["armor"], "Wrong stack changed during hand repair")
    write_json(root / "assistant-outbound.json", dict(driver.hello, disabledLocateChecked=plan.get("structures") is False))
    print("OUTBOUND COMPLETE. Close normally and run checkpoint.", flush=True)


def saved_player(root, world, point, plan):
    log = (root / "game/logs/latest.log").read_text(encoding="utf8", errors="replace")
    require("All dimensions are saved" in log and "Stopping server" in log, "Need a clean integrated-server shutdown")
    player = snapshot(world)["Player"]
    require(TAG in player.get("Tags", []) and player["Dimension"] == "minecraft:overworld"
            and math.dist(player["Pos"], point) < .05 and player["playerGameType"] == 0, "Wrong saved player state")
    require(player["XpLevel"] == plan["starting_xp"] + 30 and not player.get("active_effects"), "Wrong saved XP or effects")
    require(player["SelectedItemSlot"] == plan["slot"], "Selected hotbar slot changed")
    slots = dict(zip(EQUIPMENT, [plan["slot"], 103, 100, plan["spare"]], strict=True))
    inventory = {stack["Slot"]: stack for stack in player["Inventory"]}
    before = {stack["Slot"]: stack for stack in plan["inventory"]}
    require(normalized(list(stack for slot, stack in sorted(inventory.items()) if slot not in slots.values()))
            == [stack for _, stack in sorted(before.items())], "An unrelated inventory slot changed")
    for key, (item, name, wear) in EQUIPMENT.items():
        stack = inventory[slots[key]]
        require(stack["id"] == "minecraft:" + item and stack["count"] == 1, f"Wrong item or count in {key}")
        components = dict(stack["components"])
        require(components.pop("minecraft:damage", 0) == (wear if key == "spare" else 0), f"Wrong damage in {key}")
        custom_name = json.loads(components.pop("minecraft:custom_name"))
        require(custom_name in (name, {"text": name}), f"Name lost from {key}")
        require(components == {"minecraft:enchantments": {"levels": {"minecraft:unbreaking": 3}},
                               "minecraft:custom_data": {"studioFixture": name}}, f"Components changed in {key}")
    return dict(pos=player["Pos"], xp=player["XpLevel"], inventory=normalized(list(inventory.values())))


def checkpoint(root, world):
    outbound_result = read_json(root / "assistant-outbound.json")
    plan = read_json(root / "assistant-plan.json")
    saved = saved_player(root, world, plan["base"], plan)
    print("CHECKPOINT VERIFIED", saved["pos"], saved["xp"], flush=True)
    write_json(root / "assistant-checkpoint.json", dict(outbound_result, saved=saved))


def return_trip(root):
    checkpoint_result = read_json(root / "assistant-checkpoint.json")
    require(not (root / "assistant-return.json").exists(), "Return trip was already attempted")
    old_session = checkpoint_result["session"]
    driver = Driver(root, excluded_session=old_session)
    require(driver.hello["pid"] != checkpoint_result["pid"] and driver.hello["player"] == checkpoint_result["player"],
            "Need a new client process with the same player")
    with driver.log.open(encoding="utf8") as stream:
        require("assistant-fixture seeded" not in stream.read(), "Fixture reset on restart")
    driver.probe("reopened")
    _, place = driver.action("places", expect="base at")
    require_coords(place, read_json(root / "assistant-plan.json")["base"])
    driver.send("reply.json", old_session=old_session, message="Stale reply",
                action=dict(kind="experience", value="5", rule="levels"))
    driver.probe("experience")
    # This is the first travel action in this process. Fresh travel here could mask a lost return point.
    driver.action("back", expect="Returned to")
    driver.probe("returned")
    driver.probe("blocked")
    driver.action("back", expect="Travel stopped")
    driver.probe("unblock")
    driver.action("back", expect="Returned to")
    driver.probe("retry_back")
    driver.action("back", expect="Returned to")
    driver.probe("returned")
    write_json(root / "assistant-return.json", driver.hello)
    print("RETURN COMPLETE. Close normally and run verify.", flush=True)


def verify(root, world):
    checkpoint_result = read_json(root / "assistant-checkpoint.json")
    returned = read_json(root / "assistant-return.json")
    plan = read_json(root / "assistant-plan.json")
    saved = saved_player(root, world, plan["away"], plan)
    require(saved["inventory"] == checkpoint_result["saved"]["inventory"], "Inventory changed after clean restart")
    write_json(root / "assistant-result.json", dict(outbound=checkpoint_result, returned=returned, saved=saved))
    print("SAVE VERIFIED", saved["pos"], saved["xp"], "levels, equipment and remaining inventory preserved", flush=True)


def verify_typed(root, world):
    log = (root / "game/logs/latest.log").read_text(encoding="utf8", errors="replace")
    client_log = (root / "typed-client.log").read_text(encoding="utf8", errors="replace")
    data = snapshot(world)
    request = "@brine set the time to midnight"
    require("TYPED_SUBMITTED " + request in client_log and "TYPED_VERIFIED integrated server time 18000" in client_log,
            "Typed fixture did not observe the native chat submission and server result")
    require(re.search(r"\[brine\] Applied /time set 18000\.", log), "Missing brine control outcome in game log")
    visible = [line for line in log.splitlines() if "[CHAT]" in line or "[Not Secure]" in line]
    require(not any(request.lower() in line.lower() for line in visible), "Raw brine request reached game chat")
    require(read_json(root / "voice-state/typed/voice.json")["voice"] is False, "Voice recognition was enabled")
    require("All dimensions are saved" in log and data["DayTime"] % 24000 == 18000
            and data["GameRules"]["doDaylightCycle"] == "false", "Typed result did not persist after a clean stop")
    write_json(root / "assistant-typed.json", dict(request=request, savedTime=18000, voice=False, rawChat=False))
    print("TYPED SAVE VERIFIED", request, "time 18000, private chat interception, voice disabled", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("step", choices=["prepare", "outbound", "checkpoint", "return", "verify", "locate", "typed"])
    parser.add_argument("root", type=Path)
    parser.add_argument("--locate-village", action="store_true")
    args = parser.parse_args()
    if args.locate_village and args.step != "prepare":
        parser.error("--locate-village is only valid during prepare")
    root = args.root.resolve(strict=True)
    require(root == args.root.absolute() and root.parent.name.lower() == "temp"
            and root.name.startswith("worldstudio-player-assistant-") and (root / "project").is_dir(),
            "Need a private Temp/worldstudio-player-assistant-* copy")
    world = root / "game/saves/playtest"
    require(world.resolve(strict=True) == world and (root / "game/worldstudio").resolve() == root / "game/worldstudio",
            "Linked game directories, saves or mailboxes are disallowed")
    if args.step == "prepare":
        prepare(root, world, args.locate_village)
    elif args.step == "outbound":
        outbound(root)
    elif args.step == "return":
        return_trip(root)
    elif args.step == "locate":
        locate_only(root)
    else:
        {"checkpoint": checkpoint, "verify": verify, "typed": verify_typed}[args.step](root, world)
