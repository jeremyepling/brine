# Testing the collaboration loop

See [standalone installer checks](../companion/README.md#build-and-test-on-the-publishers-pc) for the isolated install, listener and uninstall exercise. Use a separate PC for a live microphone check. Keep the Workbench listener separate. Run node --test scripts/companion.test.mjs to exercise discovery, command permissions and the lab launcher with a disposable listener. The launcher test checks that a hidden process survives its calling shell, recognizes a duplicate and stops via its own request file.

Use the standalone Fabric 26.3 lab for live checks. The tower geometry and adapter tests run directly from a checkout, including before Minecraft is installed. Run from the repository root with Node.js 22.16 or newer.

```powershell
$tests = Get-ChildItem packages/geometry,scripts -Filter '*.test.mjs' -Recurse
node --experimental-strip-types --test $tests.FullName
```

These tests exercise deterministic tower edits, material revisions, guarded writes, conflicts, lost acknowledgements, restart recovery and undo receipts. They can run with Minecraft closed.

## Quest exchange

The shared Node suite includes `scripts/pack-quests.test.mjs`. Check the selected factory coordinates, route phase and unclaimed rewards. Ensure a player UUID and session identifier never enter the campaign prompt. Run the guarded [pack builds](pack-voice.md#build-contract) with the Workbench Gradle target for each Minecraft version and loader. `QuestExchangeTest` covers wrong-session input, manual-only completion, pin idempotence, timeouts, state confirmation and replay.

Use a disposable Riverside 1.21.1 NeoForge campaign for the client check. Compare the F6 selection and pinned quest to the local snapshot, close the detail and submit a manual checkmark. Confirm an advancement request fails, rewards stay unclaimed and a reconnect rejects old messages. Compare the restarted quest book against the confirmed state.

## Pack language and voice

The shared suite includes replay cases in scripts/pack-language.test.mjs for aliases, spelling, shorthand, ambiguity, permission failures and explicit IDs. On Windows with desktop English speech, run the following after [installing local speech](pack-voice.md#local-english-speech).

    node scripts/check-voice.mjs
    node scripts/check-minecraft-speech.mjs

The second test routes identical synthesized audio through Windows and Whisper, then exercises the real parser against a small fixed registry. Count expected decisions, including clarification for ambiguous healing requests. Whisper gets Minecraft vocabulary hints. A silent sample must produce no command. No microphone, speakers or Minecraft world are used. For live testing, try a short F8 request such as “Where am I?” and compare the latest voice transcript with the actual words spoken.

### Rate limit notification

Run `node --test scripts/retry-notice.test.mjs` to check both event orderings, missing timing, cancellation and terminal failure. The shared Java tests check time rounding, stale statuses, session changes and independence from the reply queue. In the protected typed fixture below, a simulated first-turn wait triggers a six-second countdown. The test samples the Minecraft overlay, requires a decrease and checks that the first reply clears it. No countdown line should enter chat or the request journal.

A separate loopback check used Codex CLI 0.180.0-alpha.5.1 with a temporary home and synthetic responses. An HTTP 429 with a three-second Retry-After followed by success yielded three, two and one seconds in the status file, one resolved action and no remaining status. No provider account or game world was used for that check.

### Matching evaluation

The [paired evaluation](command-comparison.md) separates model decisions from local validation. The pack listener and live smoke test both use GPT-6.2 Sol on low reasoning. The protected 1.21.1 NeoForge typed test uses `experiments/pack-context/host.mjs` with a recording test double. Follow `scripts/check-pack-context.py` to verify the six isolated prompts, inventory, equipment, shulker contents, stats, XP, stale-hand rejection and recovery. Keep its temporary recordings outside Git.

Run the 60 repeatable player-command cases with the following command. These use a fixed inventory and no model. The mock provider checks also try wrong recipients, quantities, commands and cancellation.

    node --test scripts/pack-phrasing.test.mjs scripts/pack-matching.test.mjs

The following opt-in check uses your signed-in Codex account for eight synthetic requests. It creates ephemeral threads. It does not contact a running game. Inspect the proposed intent, wording and final decision separately. Results can vary between runs.

    node scripts/check-pack-matching.mjs

The first local parser run passed 27 of 60 cases. With the input changes all 60 passed. The Windows desktop and Whisper benchmark produced the expected intent on 7 and 12 of 12 synthetic utterances respectively. The live Codex evaluation went from 7 to 8 of 8 after fixing position queries. These are regression fixtures and do not estimate accuracy for arbitrary speech.

## Creative supplies

Run the Node suite above for request gating, stack bounds, invalid identifiers, full inventories, hotbar placement, late slot conflicts, cancellation and lost acknowledgements. The opt-in `node --experimental-strip-types scripts/check-agent-session.mjs` checks a signed-in Codex conversation, including spoken numbers in text and a negative follow-up, without accessing a microphone or world.

For live testing, use a disposable copy of the Fabric 26.3 lab with its own authenticated bridge, matching port in the copied listener, private session and unpaused Creative player. Leave three slots empty, remove any existing oak planks, torches and lanterns from the fixture player and wait for **Brine ready**. From the test checkout run `node --experimental-strip-types experiments/brine-supplies.mjs --lab-root PATH` with the copied project root. The fixture sends real addressed player chat, verifies exact stacks and checks preview, screenshot inspection and negation against inventory, nearby blocks and the build journal. It cleans up only matching plain stacks in previously empty slots, compares the original inventory and writes a private receipt. Discard the lab copy on any cleanup error.

For human voice acceptance, enable voice, close chat and hold F8 until **Listening**. Say “Preview give me three oak planks, two torches and a lantern.” Release, check the transcript and proposed counts and confirm that no items appeared. Repeat without “preview” in the disposable lab. The synthetic speech check cannot measure microphone quality.

**Observed on Fabric 26.3 with MCPFabric 0.10.0 and Codex.** The fixture delivered three oak planks, two torches and a lantern. Preview, look and negation each left the granted stacks intact. Cleanup restored the full baseline inventory. The local block sample and edit journal stayed unchanged. A separate “put four oak planks in my hotbar” test delivered exactly four in slot zero. Voice on, status and off worked in chat. The Windows recognizer passed with synthetic English audio. Physical F8 and microphone use remain a human check.

## Painterly art direction

Run the Node tests in `scripts` and `packages/geometry` using Node 22.16+ with `--experimental-strip-types --test`. They cover palette roles, geometry/region preservation, direction, snapshots and checked undo. For visual acceptance, start the real Codex listener in a separate disposable installed lab with an authenticated loopback port distinct from 25639. With its empty reserved sky plot and the client in Creative, run `node --experimental-strip-types experiments/painterly-foundation.mjs --lab-root <copied-lab>`. The case exercises actual chat and records full block comparisons and seven fixed-camera PNGs in that lab. [Setup and safeguards](../experiments/bridge-fixture.mjs) · [Results](painterly-results.md) · [Benchmark matrix](painterly-building.md)

## Direct chat fixture

### Opening stains and cast shadows

Use `node --experimental-strip-types experiments/architectural-patina.mjs --lab-root <copied-project>` in a disposable Fabric 26.3 installation at the river fixture. The listener needs the repository’s `skills/` directory alongside its scripts and geometry package. The case compares a tower and bridge at fixed views, checks a direction clarification, and verifies the world after undo.

### Bridge weathering

In a disposable copy with its own authenticated port, the original riverbanks and the feature listener running, use `node --experimental-strip-types experiments/bridge-weathering.mjs --lab-root <copied-project>`. The case exercises addressed player chat, two finish strengths, a protected block and undo, with fixed-camera captures at each finish. [Player instructions](current-milestone.md)

Historical behavior before in-memory mode. The initial run encountered an archived Codex conversation before construction. A separate signed-in App Server check used a copy of that archived session reference and verified automatic creation, permission checks and persistence of a fresh planner thread. Brine keeps its local bridge records and recent chat across that transition.

### Curved bridge and backend comparison

In a separate installed lab copy, use a distinct authenticated loopback port, open the Creative Overworld, and start the listener. Use Node 22.16+ to run the cases one at a time. Both cases use the same initially empty test volume. The chat case creates and cleans up its named bank markers. The comparison uses the disposable player's WorldEdit clipboard and undo history.

```powershell
node --experimental-strip-types experiments/curved-bridge.mjs --lab-root <copied-project>
node --experimental-strip-types benchmarks/bridge-backends.mjs --lab-root <copied-project>
```

The chat case records exact requests and checks the bank approaches, curvature, deck height, manual override, widths, screenshot views and undo. The benchmark records preparation, mutation and readback separately with tool counts for each backend. Both check the entire plotted volume. [Bridge instructions](milestone-2.md) · [Benchmark results](../benchmarks/README.md)

### Parametric tower revisions

Start the listener and game in a disposable Brine copy with its own authenticated loopback port and a clear selection. Run `node experiments/parametric-tower.mjs --lab-root <copied-project>`. The fixture uses addressed chat to build a small copper tower, raises its roof by four blocks, moves the entrance to the south, and undoes the revisions. It checks each state against an independent shape calculation, including a hand-placed sea lantern in the roof and air around the building. The private receipt contains the chat text, verified edit counts and timings.

### Hillside roof revision

Use a disposable lab copy at the expected baseline with its matching listener state. This fixture requires the original 10-block hillside roof in copper or its registered black-to-grey finish, a clear cell above the crown, Creative mode in the Overworld, the normal listener running, and the game unpaused with no menu open. The later brown survey roof is a different starting state. Preserve the active creative build when preparing a fixture. [Installation and backup](installation.md) · [Chat setup](in-game-building.md)

```powershell
node experiments/chat-loop.mjs
```

The fixture sends a preview and checks that the full survey and undo history are unchanged. It then sends one build request, checks the revised roof and journal entry, sends undo, and compares the world and previous history with their baseline. Inspect the reported phase and private receipt before calling the run a pass. The earlier approval-based trial is historical evidence. [Current fixture](../experiments/chat-loop.mjs) · [Earlier trial](chat-loop-playtest.md)

## Milestone 1 sessions and speech

Run the no-block-edit collaboration case with the normal listener active: `node experiments/collaboration-session.mjs --restart`. It checks addressed chat, ray-hit markers, selections, conversation recall after a fresh thread and unchanged world state. For component checks, `node --experimental-strip-types scripts/check-agent-session.mjs` uses a disposable signed-in Codex thread; `node scripts/check-voice.mjs` exercises the Windows speech engine using synthesized audio. [Fixture and required starting conditions](collaboration-session-test.md)

## Native marker menu

To check the menu, use a disposable Brine installation with its own listener and aim at solid ground in Creative. Run `node experiments/marker-menu.mjs --lab-root <copied-project>`. Press the bound menu key at each of its two prompts. The fixture operates the native widgets, compares the saved point to an independent raycast, selects it, captures the screens and restores the previous marker state.

The Fabric 26.3 run passed on November 24, 2026. Two J keypresses opened the menu. Saving created a point at the independently measured block `(-34, 115, 40)`. Picking **Use this point** set the listener's selection to that marker. Cleanup restored the previous marker list and selection. [In-game menu capture](../screenshots/brine-marker-menu.png)

## Human acceptance

For Milestone 1, record an hour of actual building from the player's perspective. Note where the agent loses a referenced location, where the player needs a terminal, whether progress and interruption are understandable, and whether returning to the world restores the right context. Include a real manual edit followed by an agent revision. Record the game/loader version, revision, requested action, observed result and any untested steps. [Milestone 1](milestone-1.md) · [Integrated-client checks](playtest.md)

## Loaded paint atlas, placement and private sessions

1. Run the Node tests above, including `codex-runtime.test.mjs`, `paint-insights.test.mjs`, `brine-state.test.mjs` and `worldedit.test.mjs`. The signed-in session check verifies a fresh in-memory thread can recall a test nickname from the saved local message window. Confirm no new planner chat in Recents.
2. In a private Fabric 26.3 lab copy with a separate authenticated loopback port, build the current menu client and install Block & Brush. Use an empty bridge plot, a fresh listener directory and singleplayer Creative. Run `node --experimental-strip-types experiments/brine-paint-study.mjs --lab-root PATH`. The reply should relate brighter gold to a focal use. The journal and all 9,234 cells must stay unchanged. Require a loaded atlas response and no new persisted thread ID.
3. Run `node --experimental-strip-types experiments/subtle-bridge.mjs --lab-root PATH` with the same private listener. This changes the test lab to clear noon, uses two named markers and compares the entire plot with a curved bridge on the default resources. Check the backend and ordered finish roles. It changes a deck block to a lantern, checks that Brine undo preserves it, removes the fixture and confirms baseline restoration. [Live result](paint-and-placement.md#live-example)
4. The isolated executor fixture `node --experimental-strip-types experiments/fast-placement.mjs --lab-root PATH` separately tests the player clipboard and player history. Run on a disposable copy. A previous user's clipboard is never a test fixture.

5. In a fresh, empty private plot run `node --experimental-strip-types experiments/intent-bridge.mjs --lab-root PATH`. Use the matching Brine client, current Block & Brush, Codex provider and clear selection. This creates a bridge, switches from quiet patches to a lightening gradient, tints just its north masonry and then fades that side from blackstone to moss. Compare the full plot after each step and the north envelope independently. Inspect the four matching views, the private paint receipts, the undo sequence and the surviving manual lantern.

## Existing build paint

Run `node --experimental-strip-types --test scripts/existing-surface.test.mjs`. These tests use simulated block reads and writes to exercise aim, connected steps, windows, limits, marker clipping, a missed ray after reload, partial cancellation and undo. The mock brush only exercises the interface.

For Minecraft, prepare the private 26.3 lab above with the matching menu and listener, Block & Brush, Codex, an empty bridge plot, an empty surface registry and no selection. Run `node --experimental-strip-types experiments/existing-paint.mjs --lab-root PATH`. The fixture verifies the authenticated copy, creates two unregistered builds with vanilla commands, checks the aimed hit, requests a read-only preview and a green tint, changes a bottom block to a sea lantern and requests a blackstone-to-moss fade. It compares all 9,234 cells against independently authored footprints, checks the planned slot at the lantern and validates every journal write. Both undo steps must preserve that lantern. It saves four views per build in the private lab, restores the verified empty plot on success and returns the player to the original pose. A failure leaves the disposable plot for inspection. Use a fresh copy for another attempt.

### Pack voice

Run `node --test scripts/pack-voice.test.mjs scripts/brine-voice.test.mjs` and `node scripts/check-voice.mjs`. The latter uses synthetic speech. Build each target through the workspace runner as shown in [pack voice](pack-voice.md). The packClient task runs the shared Java tests. In a disposable private client verify HUD delivery, denial without permission, an authorized plain stack, a replay and a stale session. Check for exactly one enabled jar per profile with the artifact SHA-512. For an end-to-end hardware test hold the profile key, say “give me four stone” and release. Switch out of Minecraft mid-hold and verify no delayed request is accepted.

#### Live registry check

In a disposable singleplayer client with a test mod, request a stack of an unstackable modded tool by its displayed name and a stack of ender pearls. Verify one tool and the current pearl limit. Inspect `brine/catalog.json` locally for the resolved IDs, translated names, mod labels and limits. Ask again after a language change and confirm a new request ID and current translations. Change the installed item set only in a separate test instance and relaunch. An absent item or duplicate display name should leave all slots untouched. Repeat with a mod qualifier to resolve the ambiguity. Replay a consumed reply and submit a mismatched expected stack size separately. Neither may add items.

The Node pack voice tests also simulate registry replacement, limits of 1, 16, 64 and 99, dropped list entries, cancellation and session changes. The shared Java tests cover request freshness, replay and changed limits. Use the 1.21.1 Fabric Gradle target for that build so Loom runs on its supported JDK while emitting Java 21 bytecode.

#### Pack controls and enchantments

Run `node --test scripts/pack-controls.test.mjs scripts/pack-voice.test.mjs` for parsing, session changes, limits, ambiguous registry entries, typed file replay and the voice-disabled host loop. The shared Java matrix includes the action allowlist, cross-version rule names, conflicting enchantments and hand identity checks.

In a private NeoForge 1.21.1 test copy follow `scripts/check-pack-controls.py`. Run `prepare ROOT` before the guarded scripted client starts, `drive ROOT` while connected, and `verify ROOT` after a clean save and exit. The script requires an isolated temporary copy and a spare hotbar slot. Verify the exact saved tool components, unchanged unrelated slots, mode, daylight, fire spread and weather. Separately run the local host against a fresh private profile with voice disabled, submit `/brine set the time to midnight` from the chat screen and verify 18000 ticks with daylight cycling disabled.

For 0.1.4 the private NeoForge 1.21.1 run passed both checks. It discovered 78 command roots and 42 enchantments. All other targets received build and unit checks. The Windows helper passed synthetic speech. Physical microphone and full third-party pack gameplay remain untested.

#### brine in a test pack

Run `node --test scripts/pack-assistant.test.mjs scripts/pack-controls.test.mjs scripts/pack-voice.test.mjs` and the complete Brine suite. The pack tests check that only a leading standalone mention is intercepted, including mixed case, whitespace, commas and colons. Verify both loader manifests still advertise the same mod ID and display lowercase brine.

Use the guarded, muted scripted client with the matching built jar in a private NeoForge 1.21.1 game directory. `scripts/check-pack-assistant.py` expects the same authorized Survival baseline as the controls smoke case with two free hotbar slots. Follow the fixture header and point each phase at the same disposable root.

1. Run `prepare` while closed. The temporary datapack creates two safe pads and damaged named items with known enchantments and custom data.
2. Run `outbound` in game. The script exercises the structured reply path and uses independent server probes for position, effect duration and removal, XP replay and both equipment scopes. The flat world with structures disabled must refuse a search immediately.
3. Exit and run `checkpoint`. Reopen the unchanged save and run `return`. The first trip must use the previous session's return point. Obstruct the next destination, check refusal and then remove the obstruction for a successful retry. Save and exit, then run `verify` to compare inventory and position.
4. In a separate fresh copy use `prepare ROOT --locate-village` then `locate ROOT` to check a real village lookup without moving the player.
5. For chat use a separate local host with speech disabled and a scripted chat client. Submit `@brine set the time to midnight` via the chat screen from a frozen noon baseline. The `typed` verifier expects the scripted submission and server observation in the client log, the lowercase response, no raw chat broadcast, and 18000 ticks after a clean save. This verifier needs the private scripted client harness. Do the same manually with chat if the harness is unavailable.

### 0.1.5 playtest on December 29, 2026

The packaged NeoForge 1.21.1 client passed the travel, restart, effect, XP and equipment probes above in disposable saves. A separate structure-enabled save returned a village 213 blocks away. With voice disabled, the real chat screen handled `@brine set the time to midnight` locally and the saved time was 18000. A later transient Windows heartbeat write failure recovered. The other seven targets had build and unit coverage. Voice testing used synthetic speech. This run did not exercise a physical microphone or launch a full personal modpack.

### Activity history

Run the full suite above, including `scripts/brine-history.test.mjs`. For the guarded NeoForge 1.21.1 typed-chat test, give the private Windows voice host and JVM the same fresh `BRINE_HISTORY_DIR` and disable voice for the fixture. Follow `scripts/check-pack-history.py` and run `python -B scripts/check-pack-history.py ROOT` after closing both. Use the same environment variable with `node scripts/brine-history.mjs --json`. Check for one chat request, a local time decision, an applied result, a saved world time of 18000, and no journal entry for the greeting. Check `--pause` and `--resume` only against an isolated history directory.

The packaged 0.1.6 NeoForge 1.21.1 client passed this test in a private Survival world. All eight builds ran 30 Java tests each. Automated cases include a refused trip, a recorded place, a query, expiry, pause, missing results, mismatched sessions, feedback, unauthorized commands and cancelled sends. Synthetic Windows speech was checked separately. No live microphone or full third-party pack playthrough was used.

### Contextual references

Run `scripts/pack-context.test.mjs` with the full Node suite and FocusTest in the shared Java matrix. The isolated NeoForge 1.21.1 fixture is [TypedCheck.java](../experiments/pack-context/TypedCheck.java). Follow the header and [checker instructions](../scripts/check-pack-context.py). After shutdown use `python -B scripts/check-pack-context.py ROOT` with the private run root. In Survival with a named pearl stack selected while facing a crafting table, “what is this” must identify the table. Check the separate hand answer, live 2×2 recipe, stale slot refusal, fresh 16-pearl retry, and “give me 3 of these” delivering tables. Verify the original named stack, saved inventory, session and journal. Do not commit the private histories or saves.

## brine rename and upgrade

Use the installed Workbench Invoke-MinecraftParity.ps1 with the brine checkout and Full scope. Check the exact mod ID, game, loader, version and entry point in every jar. Run check-pack-context.py on the private 1.21.1 NeoForge fixture with the matching host. Compare the installed bytes against the tested client. TravelTest covers reading a legacy place file and subsequent writes without losing the old copy. Verify the lab jar separately in its own profile.

Recorded JSON and JSONL observations from previous versions retain the original identifiers and chat text. Use brine for new sessions.

## Campaign dialogue replay

Run `node --test scripts/pack-quests.test.mjs` for isolated host checks.
With the [two local modules](pack-voice.md#local-campaign-tools) available,
run `node scripts/check-campaign.mjs C:\path\to\riverside.json` on an exported
Riverside 0.6.0 campaign. Append `--live` to use the configured Codex account.
This costs model usage and sends questions and selected campaign facts.
The harness creates a disposable projection, inventory and project directory.
It checks shipment recall, changes to counts, site switching, a reconnect,
clearing a project, started status, kit versus batch and rejected stale sessions.
It does not launch the game, capture audio or access a personal save.

## Command recovery and marked maps

Run the pack phrasing and history tests with Node. Repeat the campaign replay above. Expect site 1 after the first quest, site 15 for the Airship Hangar, and no grant after an ungrounded reference or permission loss. The shared QuestMapTest checks invalid and duplicate sites, session changes, expiry, replay, full inventory and permission loss.

For visual verification use a disposable private Riverside copy. Hold the first quest map, confirm one item named Central Ironworks and check the X at the authored waypoint as terrain fills. Repeat with a full inventory and with commands disabled. Confirm no items drop, slots stay intact and no map data is allocated. The dialogue replay checks planned actions only.

## Pack voice replay

Run `node --test scripts/*.test.mjs` for argument drift, proposal expiry and single use, cancellation, registry changes and transient file locks. With a signed-in Codex CLI run `node scripts/check-context-voice.mjs` for five transcript groups using a synthetic catalog and no game mailbox. It uses Codex allowance. On Windows after installing speech run `node scripts/check-minecraft-speech.mjs` for local synthesized English, silence and GPU headroom boundaries. In a disposable game use chat and F8, check the exact count, repeat yes twice and confirm only one grant. Check speech engine and duration with the journal and observe frame times under normal play.

## Pack client release

1. Start a Full Brine workflow from the installed Minecraft workspace. Keep feature checks in their own worktree. For a private Feature Playtest run `python -B tools/brine_release.py feature QUEUE_ID` after a clean passing queue job. Use the staged 1.21.1 NeoForge client and matching scripts in the disposable context fixture. Isolate history and voice state. Verify the changed behavior and a matching reply when relevant.
2. Require a Full workflow handoff for the exact feature tip. The Node suite, JUnit and client archive checks cover the host and eight Minecraft and loader combinations. A passing build alone cannot establish voice or gameplay behavior.
3. Run `./Build-PlaytestMod.ps1 brine -MergeFrom feature/example` from the installed workspace. It advances pack-client/version.txt for shipped client or listener changes unless already raised, then verifies final main. Push that verified revision and check the remote SHA. The Main patch action covers direct pushes.
4. Check `./Sync-Brine.ps1 -Status`, the Integration Preview archive and the published host snapshot. Check the Riverside watcher separately. It requires a new numeric version, a verified private archive and Survival evidence with the pinned tools. Only idle pack delivery may install an approved Riverside pin. Never use a personal profile as a test fixture.
