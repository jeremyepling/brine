# Minecraft command inventory

Hold the pack's push-to-talk key or type `/studio` followed by a request in chat. `/studio help` gives examples. `/studio list commands` pages through the game commands visible to this player. Use `/studio list commands 2` for the next page. `/studio list game rules` shows the Studio subset.

## What you can ask for now

| Intent | Example | Scope |
| --- | --- | --- |
| Weather | “I don't want it to be raining.” | Clear, rain or thunder in this world. |
| Time | “Set the time to noon.” | Sunrise, day, noon, sunset, night, midnight or 0–23999 ticks. |
| Game mode | “Switch me to Creative.” | Survival, Creative, Adventure or Spectator for yourself. You can switch back from Spectator. |
| Difficulty | “Set difficulty to hard.” | Peaceful, easy, normal or hard where Minecraft allows the change. |
| Game rules | “Turn off fire spread.” | 22 supported settings, listed below. |
| Supplies | “Give me a stack of precision mechanisms.” | Your own empty slots, up to 12 stacks. The loaded registry decides the item ID and count. |
| Enchanted supplies | “Give me a diamond pickaxe with Efficiency V and Fortune three.” | One item type per enchanted request. Multiple identical stacks can be requested. |
| Held enchantment | “Add Mending to this.” | Main hand only. Preserve existing components and valid enchantments. |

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

These are all top-level names, including aliases, in the generated reports. Only the first row has Studio actions for the specific operations above. The remaining commands stay manual. A particular world may expose fewer commands.

| Purpose | Command roots |
| --- | --- |
| Available in Studio | `difficulty`, `enchant`, `gamemode`, `gamerule`, `give`, `time`, `weather` |
| Location and movement | `locate`, `ride`, `rotate`, `seed`, `setworldspawn`, `spawnpoint`, `spectate`, `spreadplayers`, `teleport`, `tp`, `waypoint` |
| Player effects and progression | `advancement`, `attribute`, `damage`, `defaultgamemode`, `effect`, `experience`, `kill`, `recipe`, `trigger`, `xp` |
| Inventory and entities | `clear`, `item`, `loot`, `summon`, `tag` |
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

## Suggested next additions

1. Read-only answers about current settings, location, biome and the nearest structure. These complement command discovery without moving the player.
2. Named return points with “take me home” and “go back”. Validate the destination, dimension, unloaded chunks and safe landing before teleporting.
3. Bounded effects and experience for the local player, with durations, level caps and explicit removal. Keep destructive inventory changes, world edits and server administration separate.
