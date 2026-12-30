# brine companion for Windows x64

Install once per Windows account. The offline setup program includes the tray application, Node.js runtime, precompiled Windows speech helper and eight **brine 0.1.8** client jars. It needs no Workbench, PowerShell scripts, Git, Python, compiler or system Node installation on the player's PC. Minecraft Java Edition, the appropriate loader and the Windows desktop speech language are separate.

1. Run **brine-companion-1.0.0-windows-x64.exe**. Choose whether to start at sign-in. Launch brine when setup finishes.
2. Right-click the green cube by the clock and select **Open client jars**. If the pack already includes a matching client, skip the copy. Otherwise close Minecraft and copy exactly one jar for the pack's game version and loader into its mods folder. Fabric needs Fabric API.
3. Enter private singleplayer. Wait for the greeting and type **@brine help**. Close chat, hold **F8**, ask “Where am I?” and release. See the [player guide](../docs/pack-voice.md) for more examples.

The tray checks standard Modrinth, CurseForge, Prism Launcher and default Minecraft locations about every six seconds. For a different location use **Add a pack folder** and select the directory containing mods. **Custom packs** forgets manually added locations. Disable or remove a client jar to disconnect the automatically detected pack. Only the installer updates the bundled files. It never installs or updates mods inside a pack.

Use trusted local packs. brine checks the installed jar's SHA-512 against its bundled releases and compares the active session's game, loader and client version. A different build with the same version may require replacing the jar with the bundled one. These checks prevent mix-ups. Other processes with access to the same Windows account can still write to profile files. Avoid running two brine listeners, including a Workbench listener.

## Privacy and removal

Direct controls, simple supplies and Windows speech run locally. General conversation and some complex requests need a separately installed, signed-in Codex CLI with codex.exe on PATH. **Use Codex for questions** is off by default. Enabling it can send text and the referenced item ID to the player's own Codex account. Commands still require in-game permissions. The companion has no Minecraft server port, Workbench, lab bridge or repository access.

Quit through the tray and reopen from Start. Remove it under Windows Settings → Apps → Installed apps. Uninstall removes the startup entry and app files. It leaves player-installed mods, saves, preferences under %LOCALAPPDATA%\brine\companion and local [history](../docs/pack-voice.md) under %USERPROFILE%\.brine\history.

**Platform scope** • The Node.js listener and command rules are shared. macOS still needs a menu bar app, foreground and microphone checks, native speech, launcher discovery, a signed and notarized installer, and testing on Mac. This Windows build is unsigned. There is no self-update service.

## Build and test on the publisher's PC

Use PowerShell 7 on Windows x64 with the desktop .NET Framework compiler, curl.exe and tar.exe. From the repository root, supply the eight verified release jars in one directory. The builder checks the client version and target metadata and pins the [Node.js archive](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt) and [NSIS tool bundle](https://github.com/electron-userland/electron-builder-binaries/releases/tag/nsis%402.0.4) by SHA-256. Downloads, temporary files and the resulting installer stay under local/companion. Only the allowlisted application files and release jars enter the installer.

    ./companion/Build.ps1 -Clients ./pack-client/build/libs

For an isolated smoke check use Python 3 on the publisher's machine. Setup writes into the temporary fixture with a unique test registry key and shortcut. Its startup registration is redirected away from the Windows login path. The temporary profile and daily history never enter Git.

    $test = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString('N')))
    ./companion/Build.ps1 -Clients ./pack-client/build/libs -TestHome $test.FullName
    python -B companion/check-setup.py $test.FullName

The check runs the installed tray and bundled host with only Windows System32 on PATH, checks synthesized speech in memory, simulates a live pack under a temporary home, then reinstalls and uninstalls. It cannot verify a physical microphone, actual gameplay, signing reputation or the interactive wizard. Before distributing a release, verify those on a separate Windows player account.
