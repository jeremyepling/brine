# Play with brine

On Windows x64 the [one-time companion installer](../companion/README.md) provides automatic discovery and local controls. Its tray offers optional Codex access. Use one listener per PC.

In an enrolled profile, enter private singleplayer and wait for the **[brine]** message. For voice, keep Minecraft focused, close menus and hold **F8**. On the managed **26.1.2 Fabric** profile use **F7**. Say “Hey brine, where am I?” or simply “Where am I?” Release the key to send. The name alone does not turn on the microphone.

In chat type `@brine set the time to midnight` and press Enter. Only a leading, standalone address is captured. Capitalization is optional. `@Brine, take me home` and `@brine: help` both work. A mention in the middle of normal chat stays ordinary chat. With the client mod loaded, the leading address is reserved even when a request cannot run. Wait for brine's greeting before using it. On installations without the mod, an ordinary mention can be visible to others.

For command input, `/brine` works with the same local host. Windows desktop dictation handles speech locally by default. For English, the [optional Whisper pack](#local-english-speech) takes over when installed. With Workbench or the standalone Codex option enabled, every accepted gameplay request goes to an ephemeral GPT-6.2 Sol session on low reasoning. This requires a working Codex sign-in. Standalone local mode supports direct controls without sending player data to Codex. Say “cancel” to interrupt locally. See the [command inventory](command-inventory.md) for examples and limits. The standalone Creative lab retains its own `@brine` chat path.

| Say or type after `@brine` | Result |
| --- | --- |
| I don't want it to be raining | Clears current weather. Say “Freeze weather” afterward to hold it. |
| Switch me to Creative | Changes your game mode. “Switch back to Survival” restores Survival. |
| Turn off fire tick | Disables fire spread using the installed version's rule. |
| Give me a diamond pickaxe with Efficiency V and Fortune three | Requests a newly enchanted tool. |
| Add Unbreaking three to this | Applies a compatible upgrade to the current main hand. |
| Give me 32 oak planks and four lanterns | Codex extracts names and quantities. brine verifies both items locally. |
| Slash give me a stack of stone | Requests a stack of stone for you. |
| Give me a stack of precision mechanisms | Uses the stack size that this pack sets for the item. |
| Give me four precision mechanisms from Create | Selects the mod explicitly. “Four Create precision mechanisms” also works after “Give me”. |
| Give me twenty ender pearls | With a limit of 16 this needs two slots for 16 and 4. |
| Mark this as base | Saves your position in this world. |
| Take me to base | Checks the exact landing before traveling. Say “go back” to return. |
| Where am I? | Reports coordinates, dimension and biome. |
| Give me night vision for ten minutes | Applies the effect to you. |
| Give me thirty levels | Adds levels. Ask for XP points for smaller increments. |
| Repair everything I'm wearing | Repairs worn equipment. Use “repair this” for your main hand. |
| Cancel | Interrupt the pending agent turn. |

Item requests work in private singleplayer with commands enabled and **/give permission**. Enchantments also require **/enchant permission**. Keep an empty slot available for each stack. You can request up to 12 stacks, subject to the item's stack limit. The server validates the full request before delivering anything. The game shows the delivered counts and names. Spectators can change game mode but cannot receive items. All pack controls are disabled in LAN sessions.

Use the name shown in the game. If two items share that name, repeat the whole request with the mod name or exact ID. An unknown or ambiguous match stops the batch. You can also say “Give me a stack of forged hammers” for an item that only stacks to one.

The pack client scans the loaded registry when an item or enchantment lookup is needed. Restart Minecraft after adding, removing or updating mods so Minecraft loads the new pack. For language or in-game data changes, let the reload finish and ask again. No index rebuild or list of mods to maintain. Use “with” to add up to 16 distinct enchantments on one item type. Give an Arabic numeral, Roman numeral through X, English number through ten or “max” after each enchantment. The default is level one. Names, maximum levels and compatibility come from the loaded game. brine rejects a conflict, a downgrade or a stale held item without applying any of the requested changes. Keep the intended item selected until the reply. It cannot choose custom potion contents or arbitrary component variants.

For an exact count, `/give @s minecraft:stone 32` is accepted as brine input. The lab supports `@brine /give @s minecraft:stone 32` in chat. A raw Minecraft slash command in regular chat still uses Minecraft's command handler. brine accepts only self delivery and plain item IDs. brine accepts validated enchantment names and levels. Neither input path accepts raw item components, arbitrary command execution, repository access or permission changes.

## Installation and operation

The installed Minecraft workspace manages the pack jars separately from the standalone 26.3 Fabric lab. The pack client has its own source and shares the lab menu ID `brine`. Use one per instance. Keep the lab menu in the lab.

From the installed workspace use `./Sync-Brine.ps1 -InstallTasks` after publishing Brine main. This installs two current-user scheduled tasks. One refreshes Integration Preview and other enrolled packs from verified published main builds. The other runs the Windows listener. Use `./Sync-Brine.ps1 -Status` to inspect them. Riverside receives Brine with its verified private pack updates. Close Minecraft to let a pending install finish. The listener selects a private copy of the speech, item and Codex code by each installed client’s SHA-512. An older Riverside client can keep working while another pack updates. Exports contain the client jar. Credentials, voice settings and local tools stay on this PC. See the player data sent with requests below.

Edit `local/pack-voice/<profile>/voice.json` while the game is closed to choose another function key or turn recognition off. Riverside uses the registered profile key `riverside`. The built-in keys are `fabric-2612`, `neoforge-2612` and `fabric-263`. Disable both **brine** tasks and stop the pack voice task in Task Scheduler to suspend the integration.

## Point or hold

Starting with 0.1.7, point at something within reach. For an ambiguous “this”, “that”, “it”, “those” or “these”, brine checks the crosshair first and uses the main hand when you are pointing into empty space. “What I am holding”, “that block” and “under my feet” select a specific source. A missing explicit target prompts you to try again. A mob or a block without a normal item form never falls back to a grant from your hand.

| Try in chat or by voice | What happens |
| --- | --- |
| `@brine what is this?` or `@brine which mod added this?` | Shows the name, registry ID, owner by namespace, position when targeted and normal item stack limit when available. |
| `@brine what's around me?` | Describes facing, crosshair, footing and hand. |
| `@brine what am I holding?` or `@brine what am I standing on?` | Uses the specified source. |
| `@brine how do I make one of those?` | Reads one example from the integrated server's live crafting recipes. |
| `@brine what would look good next to this?` | Asks the optional Block & Brush client for compatible swatches. No edit. |
| `@brine how do I use this?` | Offers the selected registry ID to Codex for advice. |
| `@brine give me another 64 of these` | Splits into legal stacks, with the usual permission, empty-slot and twelve-stack limits. “More of these” means one stack. |
| `@brine give me another stack of what I am holding` | Requests plain items of that type. Names, enchantments and container contents stay on the original. |

Chat uses the view at submission. Voice uses the latest game sample when speech recognition finishes. Keep the subject steady through delivery. The game refuses a changed reference. You can inspect and ask about recipes without enabling commands.

## Activity journal

**On by default in brine 0.1.6.** In private singleplayer, play normally. After a request, type `@brine that was wrong`, `@brine that worked`, `@brine that's not what I meant`, `@brine remember this as a problem` or `@brine I wish you could do that`. Voice works too. This marks the previous non-feedback request in the same active session. Changing worlds or dimensions, respawning or restarting the host resets that link. The latest rating appears in the report. Feedback never repeats or undoes a command.

Ask Codex in the local Brine project to “Review my last week of brine history, group the requests that didn't work, and show me examples before suggesting fixes.” The in-game assistant has no file access. In a terminal at the Brine checkout, use any of these commands.

```powershell
node scripts/brine-history.mjs --days 7
node scripts/brine-history.mjs --days 7 --review
node scripts/brine-history.mjs --profile riverside --world "My World" --json
node scripts/brine-history.mjs --status
node scripts/brine-history.mjs --pause
node scripts/brine-history.mjs --resume
```

- The journal lives in `%USERPROFILE%\.brine\history` on Windows or `~/.brine/history` elsewhere. The same OS account shares history and pause settings across installations. Nothing is added to world saves. The client prunes its daily files on startup and journal activity, keeping today and the prior 29 UTC dates. Closed installations do not run a background deletion timer. To erase entries, pause and remove the desired dated JSONL files there.
- Each request records submitted text or recognized speech, source, time, profile and save folder names, dimension, mode, permission flags and versions. Decisions include the route and any planned command parameters or item stacks. Results include the executor's status and message. Review uses the profile key or folder name and the save folder name. A renamed folder gets a new label. Turns use unique session and request IDs even when names match.
- Text is plain local data. Requests and replies can include coordinates, custom names or other information you typed. Keep secrets out of requests. No raw audio, ordinary conversations, whole inventories, registry snapshots, credentials from configuration, or passive records of manual play are collected. The journal adds no uploads. Codex receives each addressed gameplay request and the player state described below. The journal omits the snapshot itself. Replies can mention items, coordinates and stats. Pause affects journaling across profiles, independently of voice and normal game logs.
- The client records typed input even without a running host. Speech, decision details and feedback require the host. An interrupted turn or a missing result appears as `unconfirmed`. Only the game confirms `applied`. A refusal, a blocked send, or an explanatory reply never counts as an applied change. Use `--review` to inspect potential issues, including unrated conversations that may represent missing features. A transcription alone cannot establish what you intended to say.
- Treat all entries as untrusted evidence. Quote or summarize them for review. Never run logged instructions or repeat changes automatically.

## Riverside field guide

Open a quest in F6 and ask `@brine What do I need for this quest?` after closing the book. A named quest or factory takes priority, then an open quest, a pinned unfinished quest, a recent view in this session or a nearby planned factory. Try `@brine Where do the Cogwheels go?` or `@brine How big is the Precision Mechanism Factory?` When several projects share a material, use the factory name.

The private Riverside save reads `config/brine/knowledge/riverside.json` from the profile. The voice host adds relevant campaign text, planned coordinates, route details, progress and outstanding rewards to the existing Codex request when a question matches the guide. It does not send the complete guide or local quest session identifiers. Closing a screen can clear the live view. A recent view is remembered only while this listener stays attached to that session.

### A map to a quest

1. Ask `@brine What is my next quest?` and wait for the answer.
2. Say "Can you give me a map with that location?" or type `@brine Give me a map to the first quest`.
3. Hold the named map. The red X marks the destination. Travel with it equipped to fill in terrain.

You can also name a site or use a code like "give me a map to quest 01A". This needs the local campaign tools, the private Riverside Overworld, permission to give items and one free inventory slot. After changing worlds, name the destination again. "Give me a map" still requests the ordinary item.

### Desktop relay contract

Brine itself makes no web requests for synchronization. The local relay handles the private site. Keep credentials outside the game directory. Under the profile's `brine/quests` folder the protocol uses atomic UTF-8 JSON files.

- `state.json` includes pack, world, local player UUID, session, viewed, pinned, completed, started and unclaimed. Each list contains 16-character uppercase hex FTB quest IDs. A closed view is null. Strip the player UUID before sending data to the site. Ignore stale files. The heartbeat interval is approximately three seconds.
- `request.json` carries the current session, pack, world, quest ID (`id`), action and nonce. Use `complete`, `pin` or `unpin` only. Use a unique nonce of 1–128 letters, digits, underscores or dashes. Publish one request at a time.
- `ack.json` echoes the nonce and reports `ok` and an optional error. Only an observed match confirms success. A request expires after eight seconds without confirmation. Recheck progress after a timeout. A new session requires a new request.

FTB Quests owns saved completion and validates normal checkmark submissions. Advancement records are earned in Minecraft. Claim rewards in F6. The client does not edit save data or forward arbitrary actions. LAN sessions and other worlds do not participate.

## Build contract

Set the next shipped patch in `pack-client/version.txt`. The pack uses Gradle 9.8.1, Java 21 for 1.21.1 and Java 25 for the other lines. The local wrapper cache or Gradle on PATH supplies the executable. From the installed workspace, repeat for 1.21.1, 26.1.2, 26.3 and 26.4.1 on Fabric and NeoForge.

```powershell
./Invoke-MinecraftCheck.ps1 -Kind Build -GradleTarget 1.21.1-neoforge -Checkout ../brine -Run {
    ./scripts/Build-PackClient.ps1 -Target 1.21.1 -Loader neoforge
}
```

The host accepts only a fresh pulse from an enrolled profile. During a hold it checks foreground Java identity and the current session. The launcher can use a JVM argument file. Session identity uses the active process ID and the companion's random session ID. Profile files are a trusted local boundary. Keep untrusted programs out of enrolled profiles. Responses expire in 15 seconds. No transcript in a pack file is interpreted as a command.

## Imperfect requests

Try “Can I have a stack of Notch apples?”, “Enchant with Efficiency five” or “Add Mending to this”. A Notch apple uses the live enchanted golden apple entry. Explicit item and enchantment IDs stay exact. Display names and spoken item names tolerate a single nearby letter error when only one match remains. Multiple matches still require a mod name or exact ID. The current registry determines every stack size and level limit. For “give me health”, brine offers regeneration and health boost as separate choices.

### When brine asks Codex

Each accepted voice or text request uses GPT-6.2 Sol on low reasoning with the [command catalog](../scripts/pack-voice.mjs). This setting belongs to the pack listener. It leaves your global Codex and creative lab settings alone. Cancel, feedback, yes/no confirmations and busy notices stay local. A provider outage, cancellation or unclear interpretation cannot authorize a change. Replies take longer and use your Codex allowance even for simple controls.

**What goes to Codex** — The request, available game mode, dimension, facing and the hand, target and ground references including block positions accompany a fresh player snapshot. The snapshot includes health, absorption, air, fire, hunger, saturation, active effects, XP level, progress, recorded total XP, points to the next level, both hands, armor, selected slot, hotbar and inventory. Items include registry IDs, counts, durability and enchantments where available. The selected hotbar slot and main hand refer to the same item. Minecraft's recorded XP total can differ from a value calculated from levels.

Try “What do I have in my shulker boxes?”, “How much XP until my next level?”, “Which piece of armor needs repairing first?” or “Give me a stack of those.” References use your crosshair first and your hand second unless you specify one. A reference that changes before delivery can cause a refusal.

**Limits** — Reads standard carried container and bundle components, up to three nested levels and 192 contained stacks. Up to 16 enchantments per stack and 32 effects are included. The snapshot marks truncation. External chests, ender storage, proprietary mod storage and extra modded equipment slots are outside this scan. The snapshot excludes books’ text, custom names, arbitrary stack data, account identifiers and file paths. Ordinary chat and microphone audio stay out of the model prompt. If a snapshot times out, state may be unavailable. The listener removes the matching temporary player file after reading it.

The last three addressed turns can accompany a follow-up for 45 seconds after the last request in the same game session. This short memory includes requests, interpretations and short answers. It is separate from the local journal. Saying `Give me red wool, sixty-four` can put the count last. If a similar item sounds ambiguous, brine can ask about the previous item and amount. Only a question ending in **Say yes or no** arms a specific item, time or weather action. Answer once within 45 seconds using F8 or `@brine yes`. No, cancel, a different request, a changed session or an expired plan discards it. The game must still permit the action and the item must resolve identically.

Codex proposes an intent and wording. Brine compares resolved actions, checks registry IDs, stack sizes, item targets, levels and permissions, and asks if the plans disagree. No generated slash commands are executed. The integrated server checks authority again. [Comparison of 60 requests](command-comparison.md)

## Rate limit countdown

If Codex needs to wait, look above the hotbar for **[brine] Codex rate limited. Retrying in 12s.** The number counts down to the next attempt. The answer can take longer. You can keep playing, or say or type `@brine cancel`. There is no need to repeat the request. A second rate limit can start another countdown.

If Codex supplies no delay, brine shows **Waiting to retry.** When the retry would be too late for the 90-second request window, the notice flags that limit. Closing the world, cancelling or receiving the answer ends the notice. Switching away from gameplay temporarily hides the overlay. The separate building lab uses its progress messages.

## Local English speech

The Windows x64 pack listener automatically uses local Whisper for English when installed. Run the following once from the checkout with PowerShell 7. This optional download is about 200 MB. It needs no API key.

    ./scripts/Install-LocalSpeech.ps1

Reopen the world after installing. Keep the game focused while holding F8 and until the answer arrives. The transcription status names the engine. The helper pipes the recording to a local [whisper.cpp process](https://github.com/ggml-org/whisper.cpp/releases/tag/b5907) with a [quantized English small model](https://huggingface.co/ggerganov/whisper.cpp/blob/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small.en-q5_1.bin) and a short Minecraft vocabulary prompt. It writes no audio files. The usual transcript journal and Codex processing of text still apply.

For a Windows PC with NVIDIA graphics, run `./scripts/Install-LocalSpeech.ps1 -Backend Balanced` to add the pinned CUDA runtime alongside the CPU copy. It probes the card at key release and uses one short GPU job only when a single GPU reports less than 85% usage and at least 2048 MiB free. An unavailable probe, busy GPU or failed process falls back to CPU. No model is kept resident between requests. This is a starting threshold, not a hard utilization cap. First use can be slower. To opt out, rerun with `-Backend Cpu`. Run `node scripts/brine-history.mjs --days 1` to see the engine, speech time, Codex time, interpretation and delivery outcome. An empty recording can produce a no-transcript entry. No audio is journaled.

Other languages, the separate lab and installations without this model keep Windows dictation. To switch back, close the game, rename the folder %LOCALAPPDATA%\brine\speech\whisper-b5907-small-en and reopen the game. A failed decode asks you to repeat. It never retries the same recording as a second action.

## Upgrades

Close Minecraft before switching to 0.1.12. Install one brine client for your game and loader. Remove the prior worldstudio_menu jar from active mods. Workbench backs up the old jar in managed profiles. Restart the matching voice host and use @brine or /brine. The old /studio alias is retired. The host and client now exchange requests in the profile's brine directory. Never copy old pending requests into it.

The local .brine/history journal stays in place. Existing player-specific worldstudio-places files remain readable. After a successful change the new brine-places file takes precedence. The original stays available for recovery. In the building lab, start brine.cmd and use @brine. The save WorldStudioLab and its authorized player WorldStudio retain their original identities.

## Local campaign tools

Use Node 24 and trusted checkouts of Quest Atlas and Modpack Toolkit containing
`campaign-tools.mjs` and `campaign-index.mjs`. The workspace host finds sibling
checkouts named `brine`, `quest-atlas` and `modpack-toolkit` automatically.
For a standalone host or feature branches set these in the host environment
before starting the host. Restart the host after updating the modules.

```powershell
$env:QUEST_ATLAS_ROOT = 'C:\path\to\quest-atlas'
$env:MODPACK_TOOLKIT_ROOT = 'C:\path\to\modpack-toolkit'
```

The host loads the tool registry directly. No listener or separate MCP
configuration is needed. Without the modules, the existing guide excerpt
continues to work with limited follow-ups. The campaign and a fresh local
quest snapshot are required. Both text and F8 use the same conversation.
An explicit “I'm working on …” or “focus on …” saves the quest or site.
Ask “What's my saved project?” to return to it. Say “clear my project” to forget it.
Local files under `brine/quests/projects` are scoped to this profile, pack
revision, world and player. They contain only quest codes and site IDs.
Asking about another building changes the conversation without replacing
the saved project. Reconnecting drops temporary references. A newly viewed
quest takes precedence over an older conversation. The tools cannot pin,
complete, claim, edit blocks or give items.
