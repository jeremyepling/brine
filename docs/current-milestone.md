# Milestone 3 — Artistic intelligence

## Windows companion 1.0.1

The [standalone installer](../companion/README.md) includes the eight existing 0.1.13 clients, the pack listener and the two Riverside query modules. The Windows tray runs direct controls locally until the player enables Codex. The Workbench listener continues to use Codex by default.

## brine 0.1.13 - Riverside quest maps

Ask for the next quest, then ask for a map to that location. The pack companion resolves the waypoint from Quest Atlas and can grant a marked map in a private Riverside world. Try the [field guide examples](pack-voice.md#riverside-field-guide). Short phrases like "set day to morning" now resolve to the same time as "set the time to morning".

## brine 0.1.12 • Riverside field guide

The pack companion reads the enrolled Riverside campaign and checks the active private world's FTB quest state. Ask about a pinned job, a factory's footprint, a material route or the next unfinished build. The [local exchange](pack-voice.md#riverside-field-guide) lets the separate guide relay observe progress, pin a quest or submit a manual checkmark.

## brine 0.1.11 • Codex retry notice

Typed and voice requests show a [rate limit countdown](pack-voice.md#rate-limit-countdown) above the hotbar. The existing Codex client owns retries. The pack keeps the status separate from gameplay results.

## brine 0.1.10 • Context for every pack request

[Sol Low](pack-voice.md#when-brine-asks-codex) interprets chat and dictation with a fresh private-world snapshot. Validate the proposed action locally, preserve explicit references and leave the world unchanged on cancellation, ambiguity or lost authority. [Model comparison](command-comparison.md)

## brine 0.1.9 • Pack input refinements

The shared pack listener now supports [near spellings, held-item shorthand and optional local English Whisper](pack-voice.md#imperfect-requests). The client protocol is unchanged. Unclear requests can use the Codex command catalog with a single bounded local replay. See [matching evaluation](testing.md#matching-evaluation).

## brine 0.1.8

The pack companion and the separate building lab now use brine for the repository, mod ID, commands, namespace and Workbench key. The lab retains its existing singleplayer account and save identity so authorization and saved designs still match. Use matching clients and hosts. See [upgrades](pack-voice.md#upgrades).

## Voice and test packs

0.1.7 connects chat and push-to-talk to live references. Ambiguous references prefer the crosshair, then the main hand. A request for more items must preserve the original stack and stop if the reference changes. [Try it](pack-voice.md#point-or-hold).

In 0.1.6, [activity history](pack-voice.md#activity-journal) connects player input, local or Codex decisions, and the executor's result. Check real outcomes separately from player satisfaction. Prioritize repeated failures and missing capabilities using private playtest evidence.

The managed pack companion is now **brine**. Version 0.1.5 adds per-player saved places, return travel, position and structure queries, status effects, experience and equipment repairs. A blocked trip must preserve the last departure. A repair must preserve the stack and all components except damage. Hold the voice key or type `@brine`, `/brine` or the original `/brine` followed by a request. [World controls](command-inventory.md) run as the player with commands enabled. A grant or a held item can receive compatible enchantments. A stale hand, excessive level or conflict must leave all stacks unchanged. Brine resolves item names and stack sizes from the current singleplayer game, including Riverside Industrial Company on 1.21.1 NeoForge. An ambiguous name should prompt for a mod name without delivering any part of the request. The full painter stays in the dedicated lab. [Try pack voice](pack-voice.md).

## Paint existing builds

A pointed wall or bounded selection can now receive a native brush treatment even without a Brine recipe. Keep the footprint through a second pass and skip changes made by hand. The acceptance test uses a flat facade and a hollow stepped tower, checks the entire plot and reverses both passes. [Player walkthrough](paint-and-placement.md#paint-a-wall-you-built) · [Repeatable test](testing.md#existing-build-paint)

## Collaboration update · Supplies while building

Ask for plain items through chat, the J menu or F8. A verified supply receipt stays separate from architectural edits. [Try the requests](collaborate.md#ask-for-supplies). The [Block & Brush comparison](block-and-brush-comparison.md) identifies a wall between markers as the smallest useful test for a future native editing adapter.

## First slice · Weathered bridge stone

Aim at a registered Brine bridge and use **J → Ask Brine…**. You can also identify a bridge by its two bank names.

1. Ask **“Give this bridge darker, weathered stone near the waterline. Keep the upper stonework lighter and the walking surface quiet. Preserve the shape and my hand-placed blocks.”**
2. Ask **“Make the weathering subtler.”** The strongest parts of the original patches remain, with more of the original stone showing through.
3. Use **@brine undo** to return to the stronger finish. A second undo restores the original stone where the live blocks still match Brine’s work.

The first paint pass surveys water below the actual deck. Low masonry takes on dark tuff brick and polished tuff, while smooth stone catches the light higher up. A shared noise field gives neighboring blocks related values and keeps the patches in place between revisions. The walking lane keeps its original material. Both finishes use the original coordinates and can be exported with the registered bridge. [Material selection](../packages/geometry/materials.ts) · [Building and exporting a bridge](milestone-2.md)

The survey checks down to eight blocks below the lower landing. The most frequently observed exposed water elevation becomes the reference for this bridge. A dry crossing gets a quieter foundation treatment. Brine saves the sampled elevation with the finish so later edits can reproduce it.

### River crossing playtest

Brine built the bridge through chat and found water at Y62. The full finish changed 58 of its 218 placed blocks. Tuff bricks and polished tuff averaged Y63.3, while smooth stone averaged Y67.1. The subtler pass kept 16 of those accents in place and restored 42 blocks to their original material. Both undos preserved the cut copper at the west landing. The fixture placed that block with a conditional Minecraft command to simulate a hand edit. An independent readback checked all 4,914 cells after each revision and confirmed the river was restored after cleanup. [Exact chat, palette counts and undo results](bridge-weathering-results.json)

| Original | Weathered | Subtle |
| --- | --- | --- |
| ![Original river bridge](../screenshots/bridge-original-downstream.png) | ![Darker lower courses and lighter upper stone](../screenshots/bridge-weathered-downstream.png) | ![Fewer accents after softening](../screenshots/bridge-subtle-downstream.png) |

## Window drips and cast shadows

Aim at a registered windowed tower and open **J → Ask Brine…**. Try **“Weather this tower with drips below its windows.”** The masonry darkens just below the sills and lightens down the wall over a distance derived from the building height.

For a separate material pass, ask **“Add cast shadows to this tower.”** Brine asks where the light comes from. Reply **“From directly overhead”** or name a compass direction. To position the light yourself, stand above the masonry you want to shade, where the light should originate and say **“Cast a shadow on this bridge from where I am standing.”** The listener records a light point relative to the build. Moving afterward leaves the finish in place. Choosing your facing direction uses your compass heading at a raised angle.

New cast shadows have irregular clusters along the edges of the darker stone. To update an older uniform shadow while keeping its light source, ask **“Break up the shadow bands on this tower.”** Brine saves the finish with the build.

The two instructions combine on the same build. The renderer tests the registered design’s occupied blocks, including its projecting roof or deck, and the editor checks live block states before painting. Use **@brine undo** for each pass. [Weathering skill](../skills/minecraft-weathering/SKILL.md) · [Cast-shadow skill](../skills/minecraft-cast-shadows/SKILL.md)

In an offline comparison, the same sill produced a two-block streak on a 12-block wall and a six-block streak on a 40-block wall. A plate projecting from a wall cast three material bands below it. Moving the light to the opposite side removed that shadow. [Geometry regression cases](../packages/geometry/architectural-materials.test.mjs)

In Fabric 26.3 chat, the tower acquired 24 streak blocks. The shadow request asked for a direction before changing any blocks. Overhead light changed 220 masonry blocks, and the bridge’s player-position light changed nine below its deck. A cut-copper test edit survived checked undo. [Chat, captures and block verification](architectural-patina-results.json)

| Original tower | Window drips | Drips and overhead shadow |
| --- | --- | --- |
| ![Original tower](../screenshots/tower-original-north-elevation.png) | ![Darker streaks under the tower windows](../screenshots/tower-window-drips-north-elevation.png) | ![Added shadow below the copper eaves](../screenshots/tower-overhead-shadow-north-elevation.png) |

| Original bridge underside | With light at the player’s position |
| --- | --- |
| ![Original stone under the bridge](../screenshots/bridge-original-upstream-soffit.png) | ![Directional shadow beneath the projecting deck](../screenshots/bridge-player-shadow-upstream-soffit.png) |

### Shadow variation

| Earlier bands | Clustered tones |
| --- | --- |
| ![Level bands under the tower eave](../screenshots/tower-overhead-shadow-north-elevation.png) | ![Irregular edges under the same eave](../screenshots/tower-overhead-shadow-varied.png) |

The live test found 79 tower blocks and two bridge blocks with different tones from the earlier finish. Both checked undos preserved a simulated hand edit. [Bridge underside](../screenshots/bridge-player-shadow-varied.png) · [Chat and block verification](shadow-variation-results.json)

## Painterly building foundation

Registered towers and bridges support three curated masonry palettes, quiet to expressive coverage, local art direction and opt-in project style reuse. The real chat scenario creates a tower, quiets its masonry and raises it while preserving its style and a hand edit. It also exercises critique from an actual rendered frame. [Matched views and verification](painterly-results.md) · [Player workflow, material evidence and next deliverables](painterly-building.md)

## Live Block & Brush studies and checked WorldEdit placement

Point and ask what goes with a block, or request a named or custom palette. Block & Brush reads the loaded atlas and offers measured palette choices, eight pattern descriptions, surface selectors and native paint plans. The agent interprets the report. A new tower or bridge on a clear site can use WorldEdit while keeping Brine undo. In-game Codex turns stay out of Recents. [Try it](paint-and-placement.md) · [Conversation lifetime](agent-providers.md)

The live Fabric 26.3 test built a curved bridge, revised its full masonry and then changed only 41 north-facing blocks twice. A later lantern survived undo. [Compare the four views](paint-and-placement.md#four-turn-bridge-test). Next, compare the same treatments on a tall facade, where value spacing, surface depth and material transitions are easier to judge.

## Campaign conversation

For an enrolled Riverside player, follow a selected site or shipment through
short questions, refresh carried counts each turn and recover an explicit
project after reconnecting. [Setup and examples](pack-voice.md#local-campaign-tools).

## Pack client 0.1.14

Codex interprets the addressed utterance before local validation. Session-scoped clarification, mailbox retries, recognition timing and optional balanced CUDA are available in the [pack listener](pack-voice.md).

## Release handoff

Use the [pack release checks](testing.md#pack-client-release) for main and Riverside. Version 0.1.14 remains the existing client baseline. The release workflow changes no gameplay or installer payload.
