# brine

Playing a modpack on Windows x64? [Install the standalone companion](companion/README.md) for text and push-to-talk without Workbench.

**Build in Minecraft by showing Brine the spot and telling it what you want.** Mark two riverbanks and ask for a curved stone bridge, or point at a tower and ask for a taller roof. Keep working in Axiom while Brine handles the parts you want help with.

![Stone watchtower with a stepped copper roof above a winding hillside road in WorldStudioLab](screenshots/hillside-watchtower-and-road.png)

- **Design on the real site.** Give Brine named markers, your current view, or the build you are looking at so it can place and revise supported structures in context.
- **Make several passes.** Try quieter stonework, weathering near the waterline, or a higher arch. Brine remembers the design direction for its builds.
- **Keep control of the world.** Preview an edit with particles, use checked undo, and protect hand-placed work when revising a Brine build.
- **Keep building with familiar tools.** Use Axiom alongside Brine and export finished designs to WorldEdit.

brine is a local creative lab for **Minecraft Java 26.3 on Fabric**. It connects Minecraft to Codex through MCPFabric. [Installation guide](docs/installation.md) · [Build gallery](screenshots/)

## Campaign companion

In the enrolled Riverside singleplayer world, press **F6**, open a quest and ask `@brine What do I need for this quest?` in chat. For PC voice, close the menu and hold **F8** with Minecraft focused. The private guide can follow the F6 view on another device.

With the [local Quest Atlas tools](docs/pack-voice.md#local-campaign-tools) installed, try these in order.

- `@brine I'm working on the Precision Mechanism Factory`
- `@brine How big is it?`
- `@brine What goes from 06 to 15?`
- `@brine How many more do I need?`
- `@brine What's my saved project?`
- `@brine Clear my project`

[Riverside](https://github.com/jeremyepling/riverside) authors the campaign. [Modpack Toolkit](https://github.com/jeremyepling/modpack-toolkit) generates FTB chapters and shared quest records. Brine reads the pack's `config/brine/knowledge/riverside.json` to connect those records to the current FTB quest, player location and inventory. A planned route describes the intended build. It does not measure remote stock.

[Quest Atlas](https://github.com/jeremyepling/quest-atlas) owns the website and the desktop relay. The relay exchanges progress, pins and manual requests with Brine through [local files](docs/pack-voice.md#desktop-relay-contract). FTB Quests validates submissions and stores progress. Advancements and reward claims stay in game. The Site credential remains outside Minecraft. A new pack must provide an enrolled adapter for live sync.

[Workbench](https://github.com/jeremyepling/minecraft-workspace) registers this project as `brine` and verifies the client separately from offline pack builds.

## Meet brine

Point at a block and ask `@brine what is this?`, `@brine how do I make one of those?` or `@brine give me another stack of these`. [Brine checks the crosshair first, then your main hand.](docs/pack-voice.md#point-or-hold)

**Pack 0.1.10** sends each gameplay request and a bounded [player snapshot](docs/pack-voice.md#when-brine-asks-codex) to GPT-6.2 Sol with low reasoning. Ask how much XP you need to level up or what is inside a carried shulker box. The listener needs Codex sign-in.

Starting with 0.1.6, brine keeps a [30-day local activity journal](docs/pack-voice.md#activity-journal) across private worlds. Try `@brine that was wrong` immediately after a mistake. You can pause the journal across profiles.

In Riverside or another enrolled Modrinth profile, enter private singleplayer. Open chat and try `@brine where am I?` or `@brine help`. The companion handles a leading mention locally instead of sending it to Minecraft chat. The /brine command works too.

Hold **F8** and say “Hey brine, mark this as base.” Release to submit. On the managed 26.1.2 Fabric profile use **F7**. After moving away, say “Take me to base” and then “Go back”. You can leave out the name when speaking. With commands enabled try “Give me a stack of precision mechanisms” in a pack with Create.

See the [pack guide](docs/pack-voice.md) and [command inventory](docs/command-inventory.md) for places, world controls, effects, experience, supplies, enchantments and repairs. The dedicated building lab retains the brine name and controls.

## Ask about paint

**Already built it yourself?** Point at plain stone and say `@brine preview Make this side greener.` Check the particle outline, then repeat the request without `preview` to paint. You can [refine that face and undo each pass](docs/paint-and-placement.md#paint-a-wall-you-built) without a Brine recipe.

Try `@brine palette stone bricks, stone, gold block` or point at a block and ask `@brine What goes with this block?`. To build, try `@brine Build a warm limestone tower here. Keep the walls calm and understated.` Follow with `@brine Make only the north wall greener.` or `@brine On that same face, fade from blackstone at the bottom to moss block at the top.` The optional [Block & Brush integration](docs/paint-and-placement.md) supplies the live measurements. The model explains the choices. A clear new site can use one WorldEdit paste. For a Brine build, use `@brine undo`.

In-game Codex sessions stay out of Recents. The [local listener](docs/agent-providers.md) keeps the conversation log and reloads recent context when it restarts.

## Open the lab

Open **brine.cmd** and wait for **Brine ready** in WorldStudioLab. Press **J → Ask Brine…**, type `@brine` followed by your request in chat, or enable `@brine voice on` and hold **F8** to talk. Try **“Give me 3 oak planks, 2 torches and a lantern.”** Use **“Preview give me…”** to check the list first. [Requests and inventory limits](docs/collaborate.md#ask-for-supplies) · [Block & Brush comparison](docs/block-and-brush-comparison.md)

For painterly masonry, aim at ground and ask **“Build a painterly medieval tower in warm limestone.”** Then try **“Make the walls quieter,”** **“Make this tower four blocks taller,”** or **“Critique this build.”** The object remembers its art direction. [Player guide](docs/painterly-building.md) · [In-game comparison](docs/painterly-results.md)

For window streaks, aim at a Brine tower and ask **“Weather this tower.”** To use your position as a light source, aim at a tower or bridge and ask **“Cast a shadow from where I am standing.”** [Artistic skills and examples](docs/current-milestone.md)

To weather an existing Brine bridge, aim at it and choose **J → Ask Brine…**. Try **“Darken the stone near the waterline and keep the upper stonework lighter.”** Follow with **“Make the weathering subtler.”** [Bridge weathering and undo](docs/current-milestone.md)

For a curved bridge, mark both landings with **J → Mark this block**. Name them **West Bank** and **East Bank**, then use **J → Ask Brine…** and enter **“Build a curved stone bridge between West Bank and East Bank.”** Follow with **“Raise its arch by two blocks.”** [Bridge and tower workflows](docs/milestone-2.md)

Double-click **brine.cmd** to open the lab and its chat listener. Aim at a block, press **J**, choose **Mark this block**, and give it a name. Press **J → Saved markers** to find it again. [In-game menu, chat and voice](docs/collaborate.md)

For a client-only launch from PowerShell 7, use the private `WorldStudioLab` save and local player `WorldStudio`.

```powershell
.\scripts\Start-Client.ps1
```

If you used the client-only launch, start the listener from a second PowerShell terminal.

```powershell
.\scripts\Start-Chat.ps1 -Background
```

When **Brine ready** appears in Minecraft, try `@brine make the hillside watchtower roof two blocks taller`. The request applies immediately. To see a particle guide first, start the request with `@brine preview`. Use `@brine undo` for a checked reversal. [Chat commands and recovery](docs/in-game-building.md)

For the full MCP toolset, open **this repository** as a Codex project, or run `codex` from a second terminal in the repository. In a new conversation, try:

> Use brine to inspect my position and the block I’m looking at. Show me a short in-game message describing the site. Wait for me before building.

Start with `agent_brief` and `get_self`. Check for `sp:WorldStudioLab`, the Overworld and Creative mode. For a player-only reply, use `show_message`. In-game messages are readable during an active Codex turn. The separate listener starts a design turn when the local player addresses `@brine`.

Use `send_chat` with the normal WorldEdit command text when the edit should use the player's clipboard, selection or history. For an AI-owned WorldEdit session, the console route worked after an explicit world override. [Exact commands and readback](docs/console-worldedit.json) Check block states afterward. For the gallery fixtures start in their empty reserved plots on a fresh save. Several intentionally reject a second run over the completed build.

## Agent skills for brine

Read the [brine agent guide](AGENTS.md) for the project-scoped Minecraft bridge, live-world checks, and fixture rules. The Brine listener and launcher use the project workflows described in the [installation guide](docs/installation.md). Shared development guidance comes from the [Minecraft workspace setup](https://github.com/jeremyepling/minecraft-workspace/blob/main/README.md).

- Use [artistic building](skills/minecraft-artistic-building/SKILL.md) to design, critique, or revise builds using saved art direction, site constraints, and block palettes.
- Use [weathering](skills/minecraft-weathering/SKILL.md) to age surfaces with site-aware material and color changes.
- Use [cast shadows](skills/minecraft-cast-shadows/SKILL.md) to shade nearby geometry from a player-selected light position.

## Connect and recover

```powershell
codex mcp get brine
python .\scripts\check_codex.py --capture
```

The first command checks the registration. The second starts a fresh local Codex app-server, lists the curated tools, reads the current game and retrieves a framebuffer into `local/codex-frame.png`. It needs Python 3 and a running client. A closed game produces a bridge error, while the stdio server can still list tools. Closing Codex closes that stdio process. Save and quit Minecraft to close the game. The [installation guide](docs/installation.md) covers the launcher, fresh installs and backups.

Private runtime files, world backups, tokens, SQLite data and downloaded binaries live in the ignored `local/` directory. The project-specific `.codex/config.toml` is generated locally. The installer preserves other entries and stops on a conflicting registration. The stock server comes from the [pinned MCPFabric release](https://github.com/denfry/mcpfabric/releases/tag/v0.10.0).

## Results

For project direction, see the [product vision](docs/product-vision.md), [current milestone](docs/current-milestone.md), and [roadmap](docs/roadmap.md). For implementation details, see the [architecture](docs/architecture.md), [decisions](docs/decisions.md), [known limitations](docs/known-limitations.md), and [test procedures](docs/testing.md).

| Question | Evidence |
| --- | --- |
| What worked, and what should we build next? | [Evaluation and decisions](docs/evaluation-report.md) |
| How do I reproduce the installation or test the manual interaction? | [Installation](docs/installation.md) · [Playtest](docs/playtest.md) |
| What can Codex see and do? | [Tool inventory](docs/mcp-tool-inventory.md) · [Complete wire schemas](docs/tools-all.json) · [Real Codex turn](docs/codex-model-smoke.json) · [Screenshot-to-chat test](docs/codex-visual-chat.json) |
| How are permission checks, scripts and storage implemented? | [Pinned source review](docs/source-review.md) · [Script runtime checks](docs/script-contract.json) |
| How does the tower change, and how do the walls look? | [Experiments and performance](docs/experiments.md) · [Gallery](screenshots/) · [Raw timings](benchmarks/results/trials.jsonl) |
| Which pieces should we reuse for collaborative revisions? | [Architecture](docs/architecture.md) · [Ecosystem and artistic references](docs/ecosystem.md) |
