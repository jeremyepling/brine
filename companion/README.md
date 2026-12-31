# brine companion for Windows x64

Install once per Windows account. The offline setup program includes the tray application, Node.js runtime, precompiled Windows speech helper and eight **brine 0.1.13** client jars. It needs no Workbench, PowerShell scripts, Git, Python, compiler or system Node installation on the player's PC. Minecraft Java Edition, the appropriate loader and the Windows desktop speech language are separate.

1. Run **brine-companion-1.0.1-windows-x64.exe**. Choose whether to start at sign-in. Launch brine when setup finishes.
2. Right-click the green cube by the clock and select **Open client jars**. If the pack already includes a matching client, skip the copy. Otherwise close Minecraft and copy exactly one jar for the pack's game version and loader into its mods folder. Fabric needs Fabric API.
3. Enter private singleplayer. Wait for the greeting and type **@brine help**. Close chat, hold **F8**, ask “Where am I?” and release. See the [player guide](../docs/pack-voice.md) for more examples.

The tray checks standard Modrinth, CurseForge, Prism Launcher and default Minecraft locations about every six seconds. For a different location use **Add a pack folder** and select the directory containing mods. **Custom packs** forgets manually added locations. Disable or remove a client jar to disconnect the automatically detected pack. Only the installer updates the bundled files. It never installs or updates mods inside a pack.

Use trusted local packs. brine checks the installed jar's SHA-512 against its bundled releases and compares the active session's game, loader and client version. A different build with the same version may require replacing the jar with the bundled one. These checks prevent mix-ups. Other processes with access to the same Windows account can still write to profile files. Avoid running two brine listeners, including a Workbench listener.

## Privacy and removal

Direct controls, simple supplies and Windows speech run locally. Install and sign in to the Codex CLI with codex.exe on PATH for quest maps, general questions and AI command matching. **Use Codex for commands and questions** is off by default. Enabling it sends gameplay requests and relevant player context to the player's own account, including inventory, equipment, location, targets and quest data. Riverside needs its own quest guide and FTB progress in the pack. The installer bundles the query modules.

Upgrading from 1.0.0 preserves custom folders and the sign-in startup choice. Re-enable Codex in the tray to accept the expanded context. Replace any older client in your pack with the matching bundled jar before starting the game. Commands still require in-game permissions. The companion has no Minecraft server port, Workbench, lab bridge or repository access.

Quit through the tray and reopen from Start. Remove it under Windows Settings → Apps → Installed apps. Uninstall removes the startup entry and app files. It leaves player-installed mods, saves, preferences under %LOCALAPPDATA%\brine\companion and local [history](../docs/pack-voice.md) under %USERPROFILE%\.brine\history.

**Platform scope** • The Node.js listener and command rules are shared. macOS still needs a menu bar app, foreground and microphone checks, native speech, launcher discovery, a signed and notarized installer, and testing on Mac. This Windows build is unsigned. There is no self-update service.

## Build and test on the publisher's PC

Use PowerShell 7 on Windows x64 with the desktop .NET Framework compiler, curl.exe and tar.exe. From the repository root, supply the eight verified release jars in one directory. The builder checks the client version and target metadata and pins the [Node.js archive](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt) and [NSIS tool bundle](https://github.com/electron-userland/electron-builder-binaries/releases/tag/nsis%402.0.4) by SHA-256. Downloads, temporary files and the resulting installer stay under local/companion. Only the allowlisted application files and release jars enter the installer.

The publisher also needs sibling checkouts of [Quest Atlas](https://github.com/jeremyepling/quest-atlas/tree/4f3233015bc519a2fef0bd08a517b33d76b4b7a1) and [Modpack Toolkit](https://github.com/jeremyepling/modpack-toolkit/tree/5223d32b4231ec1bb8068c124bbaab86b342ea93). Pass -Projects to override their parent directory. The build verifies the LF-normalized SHA-256 of campaign-tools.mjs and campaign-index.mjs before copying them. These modules belong to their respective projects. Review their distribution terms before sharing publicly.

    ./companion/Build.ps1 -Clients ./pack-client/build/libs

For an isolated smoke check use Python 3 on the publisher's machine. Setup writes into the temporary fixture with a unique test registry key and shortcut. Its startup registration is redirected away from the Windows login path. The temporary profile and daily history never enter Git.

    $test = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString('N')))
    ./companion/Build.ps1 -Clients ./pack-client/build/libs -TestHome $test.FullName
    python -B companion/check-setup.py $test.FullName

The check runs the installed tray and bundled host with only Windows System32 on PATH, checks synthesized speech in memory, simulates a live pack under a temporary home, then reinstalls and uninstalls. It also simulates the file and registry layout of 1.0.0 to check old jar cleanup, startup opt-out and renewed Codex consent. It cannot verify a physical microphone, actual gameplay, signing reputation or the interactive wizard. Before distributing a release, verify those on a separate Windows player account.
