# Minecraft command inventory

Hold the pack's push-to-talk key or type `@brine` followed by a request in chat. Try `@brine help`, `@brine list commands`, `@brine list commands 2` and `@brine list game rules`. Both `/brine` and `/studio` also accept these requests.

## What you can ask for now

| Intent | Example | Scope |
| --- | --- | --- |
| Live references | “What is this?”, “What am I holding?”, “How do I make that block?”, “What matches this?” | [Point or hold](pack-voice.md#point-or-hold). Read-only lookups, with optional Block & Brush palette matching. |
| Contextual items | “Give me another stack of these.” | Plain grants only. Uses the targeted item form or main hand and checks again on delivery. |

| Weather | “I don't want it to be raining.” | Clear, rain or thunder in this world. |
| Time | “Set the time to noon.” | Sunrise, day, noon, sunset, night, midnight or 0–23999 ticks. |
| Game mode | “Switch me to Creative.” | Survival, Creative, Adventure or Spectator for yourself. You can switch back from Spectator. |
| Difficulty | “Set difficulty to hard.” | Peaceful, easy, normal or hard where Minecraft allows the change. |
| Game rules | “Turn off fire spread.” | 22 supported settings, listed below. |
| Supplies | “Give me a stack of precision mechanisms.” | Your own empty slots, up to 12 stacks. The loaded registry decides the item ID and count. |
| Enchanted supplies | “Give me a diamond pickaxe with Efficiency V and Fortune three.” | One item type per enchanted request. Multiple identical stacks can be requested. |
| Held enchantment | “Add Mending to this.” | Main hand only. Preserve existing components and valid enchantments. |

## Places and player requests

| Say or type after `@brine` | Result |
| --- | --- |
| Mark this as base | Save the exact position. Reusing a name updates it. |
| List my places | See your saved names, coordinates and dimensions. |
| Forget waypoint base | Remove that name. |
| Take me back to my base | Travel to the saved spot named base, in the same dimension. |
| Go back | Return to your last successful brine departure. A second trip swaps the two positions. |
| Where am I? | Read coordinates, dimension and biome. |
| Where’s the nearest village? | Run the player’s structure lookup and leave the player in place. |
| Give me night vision for ten minutes | Apply a level I effect. Say “clear night vision” to remove it. |
| Give me thirty levels | Add 30 levels. “Give me 30 XP” adds 30 points. |
| Repair everything I’m wearing | Repair damaged items in the head, chest, legs and feet slots. |
| Repair this | Repair the main hand item. |

**Saved places.** Name up to 32 places per player per world. Use 1–40 characters starting with an English letter or digit. You can include spaces, underscores and hyphens. “Set my home here” saves a place called home. “Take me home” uses it. Save, list, forget and “Where am I?” work in a private game without enabling cheats. Travel requires teleport permission and a safe landing. Stand on a solid surface when saving a location. Travel never digs out a blocked destination.

**Nearby structures.** Ask for a village, mineshaft, stronghold, woodland mansion, ocean monument, pillager outpost, nether fortress, ancient city or trial chambers. The game checks your locate permission and searches the current dimension only when structures are enabled. A miss means nothing was found nearby. Try again from another area.

**Effects and experience.** Ask for “list effects” for the current 16 supported effects. The default duration is 60 seconds. Use seconds, minutes or an hour, with a maximum of 3600 seconds. Each grant adds at most 100 levels or 10000 points. These actions require their respective command permissions.

**Equipment.** Keep the item in your hand or keep your armor equipped while Studio checks it. Repairs require the same private inventory access as supplies and permission for the item command. An equipment change after the snapshot cancels the repair. The operation leaves the offhand and spare inventory items alone.

A weather or time change is immediate. To keep the new setting, follow “Clear the weather” with “Freeze weather” and “Set time to noon” with “Freeze time”. Say “Resume weather” or “Resume time” to restart the respective cycle. Difficulty and rules affect the world and persist after quitting. There is no Studio undo for these changes.

## Rules you can change

Use “turn on”, “turn off”, “enable”, “disable” or “set ... to ...”. The rule names below work across the supported versions. Studio translates them to the local command syntax. On newer releases, [Mojang changed fire spread to a radius](https://www.minecraft.net/en-us/article/minecraft-java-edition-1-21-11). Turning it off sets 0. Turning it back on restores the default 128, including when a custom radius was previously set.

| Group | Supported names |
| --- | --- |
| World and spawning | doFireTick, doDaylightCycle, doWeatherCycle, mobGriefing, doMobSpawning, doInsomnia, doPatrolSpawning, doTraderSpawning |
| Survival | keepInventory, fallDamage, fireDamage, drowningDamage, freezeDamage, doImmediateRespawn, naturalRegeneration, showDeathMessages |
| Drops | doMobLoot, doTileDrops, doEntityDrops |
| Numeric | playersSleepingPercentage (0–100), randomTickSpeed (0–100), spawnRadius (0–128) |

Try “Turn on keep inventory”, “Disable mob griefing”, “Turn off fall damage”, “Set random tick speed to three” or “Set sleeping percentage to 50%”. The numeric bounds are Studio limits.

## How discovery works

The integrated game exports the command roots visible to your player and the world's game rule names in `worldstudio/commands.json` inside that profile. The file refreshes on session or command dispatcher changes and when Studio detects changed access. Live results can include mod commands, aliases and development commands. Client-only commands such as `/studio` can be absent from a server inventory. In the private 1.21.1 NeoForge test, 78 roots were visible, including `hammer`, `config` and `neoforge`.

Discovery provides names for browsing. Execution requires a dedicated action, validated arguments, current permission, and a private focused game. Running arbitrary command text or enabling a mod command just because its name is present would make a similarly named or misheard request capable of much more than intended.

## Java Edition inventory by purpose

These are all top-level names, including aliases, in the generated reports. The first row covers commands used by Studio or checked for permission for the operations above. The remaining commands stay manual. A particular world may expose fewer commands.

| Purpose | Command roots |
| --- | --- |
| Available in brine | `difficulty`, `effect`, `enchant`, `experience`, `gamemode`, `gamerule`, `give`, `item`, `locate`, `teleport`, `time`, `weather` |
| Location and movement | `ride`, `rotate`, `seed`, `setworldspawn`, `spawnpoint`, `spectate`, `spreadplayers`, `tp`, `waypoint` |
| Player effects and progression | `advancement`, `attribute`, `damage`, `defaultgamemode`, `kill`, `recipe`, `trigger`, `xp` |
| Inventory and entities | `clear`, `loot`, `summon`, `tag` |
| Building, chunks and world boundaries | `clone`, `fill`, `fillbiome`, `forceload`, `place`, `setblock`, `worldborder` |
| Chat and presentation | `bossbar`, `dialog`, `me`, `msg`, `particle`, `playsound`, `posteffect`, `say`, `stopsound`, `swing`, `teammsg`, `tell`, `tellraw`, `title`, `tm`, `w` |
| Player and server information | `fetchprofile`, `help`, `list`, `version` |
| Automation and structured data | `compute`, `data`, `execute`, `function`, `random`, `return`, `schedule`, `scoreboard`, `team` |
| Sessions, access and moderation | `ban`, `ban-ip`, `banlist`, `deop`, `kick`, `op`, `pardon`, `pardon-ip`, `publish`, `setidletimeout`, `transfer`, `unpublish`, `whitelist` |
| Server operations, debugging and timing | `datapack`, `debug`, `jfr`, `perf`, `reload`, `save-all`, `save-off`, `save-on`, `stop`, `stopwatch`, `test`, `tick` |

Compared the root keys of the [mcmeta](https://github.com/misode/mcmeta) generated command trees. Counts include dedicated-server commands and exclude individual subcommands.

| Report | Roots | Changes since the previous row |
| --- | ---: | --- |
| [1.21.1](https://raw.githubusercontent.com/misode/mcmeta/1.21.1-summary/commands/data.json) | 83 | Baseline |
| [26.1.2](https://raw.githubusercontent.com/misode/mcmeta/26.1.2-summary/commands/data.json) | 91 | dialog, fetchprofile, rotate, stopwatch, swing, test, version, waypoint |
| [26.3](https://raw.githubusercontent.com/misode/mcmeta/26.3-summary/commands/data.json) | 94 | compute, posteffect, unpublish |
| [26.4.1](https://raw.githubusercontent.com/misode/mcmeta/26.4.1-summary/commands/data.json) | 94 | Same roots |
