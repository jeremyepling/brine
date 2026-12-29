# Use Studio while playing

In a managed test profile, enter private singleplayer and wait for the Studio message. Keep Minecraft focused, close menus, hold **F8**, speak, then release. On the managed **26.1.2 Fabric** profile use **F7**. Windows transcribes the audio locally. General questions and direct item requests send text to a private Codex agent session. Replies appear in your HUD. In the dedicated Creative lab, enable voice with `@studio voice on`. The pack listener is enabled in the enrolled profiles.

| Say | Result |
| --- | --- |
| Give me 32 oak planks and four lanterns | Codex translates both items and quantities. |
| Slash give me a stack of stone | Requests a stack of stone for you. |
| Give me four Create precision mechanisms | Requests a mod item. For ambiguous names use a specific registry ID. |
| Cancel | Interrupt the pending agent turn. |

Requests work in private singleplayer Survival and Creative when your player has **/give permission**. Keep an empty slot available for each stack. You can request up to 12 plain stacks, subject to the item's stack limit. The server validates the full request before delivering anything. The game shows the delivered counts and names. Spectators and sessions open to LAN cannot use this feature.

For an exact stack, `/give @s minecraft:stone 32` is accepted as Studio input. The lab supports `@studio /give @s minecraft:stone 32` in chat. A raw Minecraft slash command in regular chat still uses Minecraft's command handler. Studio accepts only self delivery and plain item IDs. No item data, arbitrary command execution, repository access or permission changes are available through voice.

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
