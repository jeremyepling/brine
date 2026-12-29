# Use Studio while playing

In a managed test profile, enter private singleplayer and wait for the Studio message. Keep Minecraft focused, close menus, hold **F8**, speak, then release. On the managed **26.1.2 Fabric** profile use **F7**. Windows transcribes the audio locally. Studio handles common world controls, enchantments and simple give requests locally. General questions and more complicated requests send text to a private Codex agent session. Replies appear in your HUD. In the dedicated Creative lab, enable voice with `@studio voice on`. The pack listener is enabled in the enrolled profiles.

Prefer typing? Open normal chat, type `/studio set the time to midnight` and press Enter. This client command goes to the local host even if microphone recognition is disabled. Use `/studio help`, `/studio list game rules` or `/studio list commands`. See the [command inventory](command-inventory.md) for examples and version differences.

| Say or type after `/studio` | Result |
| --- | --- |
| I don't want it to be raining | Clears current weather. Say “Freeze weather” afterward to hold it. |
| Switch me to Creative | Changes your game mode. “Switch back to Survival” restores Survival. |
| Turn off fire tick | Disables fire spread using the installed version's rule. |
| Give me a diamond pickaxe with Efficiency V and Fortune three | Requests a newly enchanted tool. |
| Add Unbreaking three to this | Applies a compatible upgrade to the current main hand. |
| Give me 32 oak planks and four lanterns | Codex extracts names and quantities. Studio verifies both items locally. |
| Slash give me a stack of stone | Requests a stack of stone for you. |
| Give me a stack of precision mechanisms | Uses the stack size that this pack sets for the item. |
| Give me four precision mechanisms from Create | Selects the mod explicitly. “Four Create precision mechanisms” also works after “Give me”. |
| Give me twenty ender pearls | With a limit of 16 this needs two slots for 16 and 4. |
| Cancel | Interrupt the pending agent turn. |

Item requests work in private singleplayer with commands enabled and **/give permission**. Enchantments also require **/enchant permission**. Keep an empty slot available for each stack. You can request up to 12 stacks, subject to the item's stack limit. The server validates the full request before delivering anything. The game shows the delivered counts and names. Spectators can change game mode but cannot receive items. All pack controls are disabled in LAN sessions.

Use the name shown in the game. If two items share that name, repeat the whole request with the mod name or exact ID. An unknown or ambiguous match stops the batch. You can also say “Give me a stack of forged hammers” for an item that only stacks to one.

The pack client scans the loaded registry for each request. Restart Minecraft after adding, removing or updating mods so Minecraft loads the new pack. For language or in-game data changes, let the reload finish and ask again. No index rebuild or list of mods to maintain. Use “with” to add up to 16 distinct enchantments on one item type. Give an Arabic numeral, Roman numeral through X, English number through ten or “max” after each enchantment. The default is level one. Names, maximum levels and compatibility come from the loaded game. Studio rejects a conflict, a downgrade or a stale held item without applying any of the requested changes. Keep the intended item selected until the reply. It cannot choose custom potion contents or arbitrary component variants.

For an exact count, `/give @s minecraft:stone 32` is accepted as Studio input. The lab supports `@studio /give @s minecraft:stone 32` in chat. A raw Minecraft slash command in regular chat still uses Minecraft's command handler. Studio accepts only self delivery and plain item IDs. Studio accepts validated enchantment names and levels. Neither input path accepts raw item components, arbitrary command execution, repository access or permission changes.

## Installation and operation

The installed Minecraft workspace manages the pack jars separately from the standalone 26.3 Fabric lab. The pack client has its own source and shares the lab menu ID `worldstudio_menu`. Use one per instance. Keep the lab menu in the lab.

From the installed workspace use `./Sync-WorldStudio.ps1 -InstallTasks` after publishing Studio main. This installs two current-user scheduled tasks. One refreshes the managed test profiles on verified local main publication. The other runs the Windows listener. Use `./Sync-WorldStudio.ps1 -Status` to inspect them. Close Minecraft before updating Ultimate Selection. A busy profile retries later. The listener loads a private copy of the speech, item and Codex code from the deployed revision. Exports contain the client jar. Credentials, voice settings, player state and local tools stay on this PC.

Edit `local/pack-voice/<profile>/voice.json` while the game is closed to choose another function key or turn recognition off. Profile keys are `ultimate`, `fabric-2612`, `neoforge-2612` and `fabric-263`. Disable both **Minecraft World Studio** tasks and stop the pack voice task in Task Scheduler to suspend the integration. The original Ultimate Selection personal overlay task remains separate.

## Build contract

Set the next shipped patch in `pack-client/version.txt`. The pack uses Gradle 9.8.1, Java 21 for 1.21.1 and Java 25 for the other lines. The local wrapper cache or Gradle on PATH supplies the executable. From the installed workspace, repeat for 1.21.1, 26.1.2, 26.3 and 26.4.1 on Fabric and NeoForge.

```powershell
./Invoke-MinecraftCheck.ps1 -Kind Build -MinecraftVersion 1.21.1 -Checkout ../minecraft-world-studio -Run {
    ./scripts/Build-PackClient.ps1 -Target 1.21.1 -Loader neoforge
}
```

The host accepts only a fresh pulse from an enrolled profile. During a hold it checks foreground Java identity and the current session. The launcher can use a JVM argument file. Session identity uses the active process ID and the companion's random session ID. Profile files are a trusted local boundary. Keep untrusted programs out of enrolled profiles. Responses expire in 15 seconds. No transcript in a pack file is interpreted as a command.
