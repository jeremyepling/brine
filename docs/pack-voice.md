# Use Studio while playing

In a managed test profile, enter private singleplayer and wait for the Studio message. Keep Minecraft focused, close menus, hold **F8**, speak, then release. On the managed **26.1.2 Fabric** profile use **F7**. Windows transcribes the audio locally. General questions and direct item requests send text to a private Codex agent session. Git shortcuts run locally and return their result only to your HUD. In the dedicated lab, enable voice with `@studio voice on` and use the same Git shortcuts by voice or as `@studio git status`.

| Say | Result |
| --- | --- |
| Git status, Git branch, Git log, Git last commit | Read the Studio checkout. |
| Git diff, Git staged diff | Show a short summary of changed files. |
| Git fetch | Fetch Studio main without switching branches. |
| Git commit staged as Finish the roof | Propose a commit of the existing index. Stage intended files separately. |
| Git push | Propose publishing the current Studio main or named feature branch to its counterpart on the verified Jeremy-owned remote. |
| Push all this to main and then update it in my Ultimate Selection | Propose pushing the committed main tip. A feature branch still requires the checked merge workflow. Workbench picks up published main. |
| Git confirm, Git cancel | Confirm the proposed commit or push within 30 seconds, or discard it. Changing the session, branch, index or HEAD invalidates the proposal. |
| Give me 32 oak planks and four lanterns | Ask Codex for plain items. Requires private Creative, give permission and one empty inventory slot per stack. |
| Cancel | Interrupt a pending conversation turn. |

Git targets this Studio repository only. No shell, arbitrary command, force push, automatic staging, branch switch or destructive reset is exposed. The pack client has no access to lab building commands. It never opens a Minecraft control port. Normal gameplay requests have no publication confirmation.

## Installation and operation

The installed Minecraft workspace manages the pack jars separately from the standalone 26.3 Fabric lab. The pack client has its own source and shares the lab menu ID `worldstudio_menu`. Use one per instance. Keep the lab menu in the lab.

From the installed workspace use `./Sync-WorldStudio.ps1 -InstallTasks` after publishing Studio main. This installs two current-user scheduled tasks. One refreshes the managed test profiles on verified local main publication. The other runs the Windows listener. Use `./Sync-WorldStudio.ps1 -Status` to inspect them. Close Minecraft before updating Ultimate Selection. A busy profile retries later. The listener loads a private copy of the speech, Git and Codex code from the deployed revision. Exports contain the client jar. Credentials, voice settings, player state and local tools stay on this PC.

Edit `local/pack-voice/<profile>/voice.json` while the game is closed to choose another function key or turn recognition off. Profile keys are `ultimate`, `fabric-2612`, `neoforge-2612` and `fabric-263`. Disable both **Minecraft World Studio** tasks and stop the pack voice task in Task Scheduler to suspend the integration. The original Ultimate Selection personal overlay task remains separate.

## Build contract

Set the next shipped patch in `pack-client/version.txt`. The pack uses Gradle 9.8.1, Java 21 for 1.21.1 and Java 25 for the other lines. The local wrapper cache or Gradle on PATH supplies the executable. From the installed workspace, repeat for 1.21.1, 26.1.2, 26.3 and 26.4.1 on Fabric and NeoForge.

```powershell
./Invoke-MinecraftCheck.ps1 -Kind Build -MinecraftVersion 1.21.1 -Checkout ../minecraft-world-studio -Run {
    ./scripts/Build-PackClient.ps1 -Target 1.21.1 -Loader neoforge
}
```

The host accepts only a fresh pulse from an enrolled profile. During a hold it checks foreground Java identity and the current session. The launcher can use a JVM argument file. Session identity uses the active process ID and the companion's random session ID. Profile files are a trusted local boundary. Keep untrusted programs out of enrolled profiles. Responses expire in 15 seconds. No transcript in a pack file is interpreted as a command.
