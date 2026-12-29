# Pick the wall colors, then place the build

Ask for a comparison while you build. The first block anchors the suggested alternatives. The player can use the chat, Ask Studio or the existing voice input.

| Try this in chat | What happens |
| --- | --- |
| `@studio palette stone bricks, stone, gold block` | Compares a row of blocks. Stone and stone bricks keep similar value. Gold makes a strong jump and could mark the doorway. |
| `@studio What goes with this block?` | Uses the block under the crosshair as the anchor for new rows. |
| `@studio palette warm limestone` | Explains a built-in wall palette. Also try `cool stone` and `red brick`. |
| `@studio Build a warm limestone tower here. Keep the stone quiet.` | Chooses a restrained group and a native clustered pattern. |
| `@studio Make just the north wall greener.` | Changes the palette on the selected side. The rest stays in its previous materials. |
| `@studio On that same face go from blackstone to moss block.` | Infers a bottom-to-top gradient. For a sideways transition say “across”. |
| `@studio Give the bridge parapets some distinct patches of repair.` | Targets the rails separately from the rim and walking surface. |
| `@studio why` | Shows the selected design's last recorded choice, its purpose, actual materials and planner summary. |
| `@studio art direction` | Reports the selected build’s saved direction and focal point. |
| `@studio Make this tower four blocks taller.` | Carries the stored tones forward. |
| `@studio undo` | Reverses the last registered Studio edit and skips subsequent changes. |

Use one to nine comma-separated vanilla block names in a custom query. Prefixing a request with `palette` makes it read-only. A plain `@studio palette` reads the selected design's named palette when available. A pointed question uses the hit block. This studies a proposed row, independent of a player's inventory or open Paintbrush. An unknown swatch gets an explicit error. An analysis never authorizes replacements.

## Paint a wall you built

Aim at an exposed, solid block in the middle of the wall. The crosshair supplies the starting block and the side you are looking at. For a tight boundary, mark two opposite corners with `@studio mark A` and `@studio mark B`, then use `@studio select A to B`. Keep your crosshair inside the box or name the face and use A as the starting block. A single selected marker also works with an explicit direction.

1. Try `@studio preview Make this side greener.` The outline traces a sample of the edges and openings. The message gives the face, finish, change count and protected count. Preview leaves the blocks and saved surfaces alone.
2. Point again and say `@studio Paint this wall. Make just its north face greener.` Substitute the appropriate side. Direct requests apply immediately. The planner surveys again, so keep the same target.
3. Replace one of the painted blocks by hand. Aim at the painted face and say `@studio On that same face, fade from blackstone at the bottom to moss block at the top.` The brush plans the full gradient, including the protected position. Studio skips the hand edit.
4. Use `@studio why` for the palette and pattern or `@studio art direction` for the saved finish. Use `@studio undo` once per pass. `@studio cancel` interrupts work between guarded writes. Undo any interrupted revision before continuing. Release markers with `@studio select clear`.

One face means one connected sheet of the same supported solid block, including steps around a curve. Blocks change on every side of the cube. Glass, air, different trim, stairs, block entities and surrounding disconnected walls stay out. If the wall joins a neighboring building made of identical blocks, set corners first. A selection limits where the search can go. It never selects every block in the box. The saved footprint remains fixed across refinements and cannot be enlarged by moving markers.

### Existing wall and tower comparison

The Fabric 26.3 lab used Codex, MCPFabric 0.10.0 and Block & Brush 0.0.88 with WorldEdit 7.4.6 installed. Vanilla commands placed these test shapes without Studio recipes. Preview correctly identified the north face on both and left the whole plot unchanged.

| Test shape | Original | Green tint | Blackstone to moss | After both undos |
| --- | --- | --- | --- | --- |
| Window wall | ![Window wall original](../screenshots/existing-paint-facade-north-original.png) | ![Window wall green](../screenshots/existing-paint-facade-north-green.png) | ![Window wall gradient](../screenshots/existing-paint-facade-north-gradient.png) | ![Window wall undone](../screenshots/existing-paint-facade-north-undone.png) |
| Stepped tower | ![Stepped tower original](../screenshots/existing-paint-tower-north-original.png) | ![Stepped tower green](../screenshots/existing-paint-tower-north-green.png) | ![Stepped tower gradient](../screenshots/existing-paint-tower-north-gradient.png) | ![Stepped tower undone](../screenshots/existing-paint-tower-north-undone.png) |

The first tint changed 50 wall blocks and 54 tower blocks. It produced a strong copper tile pattern, more pronounced than a subtle moss stain. For the second pass, one sea lantern was placed in each bottom row. The gradient changed 48 and 52 blocks respectively. On each shape one block already matched and the hand-placed lantern stayed intact even though the brush requested blackstone there. Both undos left that lantern in place. The window, doorway, trim and neighboring walls stayed unchanged. The [test](testing.md#existing-build-paint) compares every cell, including the far side hidden from the camera.

## Who decides what

**Block & Brush owns the atlas and the analysis.** The mod already measures Minecraft's block sprites while stitching its atlas. Its [public Java API](https://github.com/jeremyepling/block-and-brush/blob/main/docs/paint-insights.md) reads that metadata through the Paintbrush face resolver, including shape aliases, weighted models and inventory tints. It owns all color distances, texture comparisons, group bounds, alternative rows, weighting, pattern scoring and proposed Subtle material choices. It checks for a new model set when a resource pack reloads. Studio asks for the north face. This measures a material under the loaded pack, without the scene lighting, biome or camera.

**The model interprets the report.** Ask what is close enough for a broad wall, which adjacent step could be distracting and where a contrast could help. A full block and a slab can share a shade while serving different purposes. A swatch may be too busy for background masonry and perfect for a bright focal point. The eight pattern trials use the same window wall and row so that the model can discuss relative clustering. An isolated-cell count cannot tell you if a design looks good.

**Studio handles the conversation and the edit.** Its menu client relays a bounded list of IDs to the optional mod on the client thread. The listener and menu use a short-lived request and reply under the private lab directory. No new network service, UI or account is needed. Studio passes the report to the selected model and discards the exchange. The private conversation log may contain the model's answer. Studio keeps no texture database, scoring rules or copies of the atlas.

## Point at two colors

Mark one sample with `@studio mark Low Color`, aim at the second and use `@studio mark High Color`. Aim back at a registered design. Try “On this tower's outside walls go from the block at Low Color at the base to the one at High Color at the top.” Markers remember the sampled block ID. Move a marker to resample it. A single crosshair gives one reference. If the second block is ambiguous, name it or mark it. Use `@studio preview` before the request for a footprint check. This outlines the affected region without rendering a ghost palette.

## What the brush offers

The model sees short descriptions, examples of when to avoid each pattern, available parts, tint options and supported plain blocks. It can answer questions before making a change. It sends structured choices through the same private listener. No extra MCP server or access to the player's equipped brush is needed.

| Desired effect | Native operation |
| --- | --- |
| Quiet repairs, large patches, visible islands | Patches |
| Connected, flowing material variation | Blend |
| Scattered flecks, when intentionally requested | Random |
| Two ordered endpoints, light to dark or dark to light | Vertical by default, horizontal when requested |
| Dark lower courses, sheltered edges, streaks under openings | Ground, shadow, runoff |

Choose walls or roof on towers. On bridges use masonry, tread, coping or parapet. Within a part choose all, outside, north, south, east, west, top or bottom. A face is the first block per sightline through that part. Outside combines all four side views. This can include a block visible through an opening. Shared corners change on both visible sides because each edit changes a whole cube. Sideways ramps run west to east, or north to south on east and west faces. A region selection remains a guard against edits outside it.

Block & Brush measures the available north faces, chooses the row, fits intermediate colors, selects the surface and runs the native pattern. A warm, cool or green tint changes the color family. Two named supported blocks pin exact endpoints instead. The listener saves the resulting layer, including skipped cells, with the object's recipe. Older layers remain under local changes. Resizing asks the mod to fit the saved mix to the new geometry. Up to 32 layers and 16,384 cells per part are supported. Native weather sees only the chosen part. Existing design weathering and lighting can still affect the final appearance.

`local/chat-loop/paint-edit-<id>.json` records the request, structured decision, pattern purpose, chosen layout and WorldEdit command strings for a native design. It stays local after undo. The command list is empty on direct revisions. The journal contains the protected cells and verified runs. These files contain player text. Keep them private.

For an explicitly requested legacy Subtle finish the mod chooses four block IDs for the recipe's shadow, midtone, base and light roles. A role can reuse a block. The listener validates these against the existing masonry recipe and stores just the resolved building materials in the design. A change to the named palette asks the brush again. Revising height or undoing the change keeps the original materials even after a pack change. The existing Studio spatial field distributes the blocks. Roofs, trim, treads, coping and parapets keep their existing roles. Explicit stains and shadows can add stronger tones. For hand-built surfaces, use the current native quiet treatment.

## Installation

Close the lab, follow the [base installation](installation.md), and place one compatible Block & Brush Fabric 26.3 jar with `PaintAtlasV1.catalog`, `describe` and `compose` in `local/instance/mods`. Back up any older copy outside the mods folder first. Rebuild the Studio menu client using JDK 25 and PowerShell 7 from the Studio checkout.

```powershell
./scripts/Build-StudioMenu.ps1
```

Both mods default to J. In this lab keep J for Studio and bind Block & Brush Edit to M in Controls. Other instances can use their existing mappings.

Launch **World Studio.cmd**. Test with `@studio palette warm limestone` and look for **Paintbrush study (loaded atlas)**. No Java or Python sampler runs in the listener. If the mod is unavailable, a new study or new Subtle finish fails explicitly. Ordinary recipes and existing saved finishes still work. Block & Brush ships the Java API for all its targets. The Studio connection is tested on Fabric 26.3 only.

## Live example

![Warm limestone supports beneath a gray stone deck on a curved test bridge](../screenshots/brush-subtle-bridge.png)

At clear noon the continuous gray deck reads first. The warmer, quieter underside makes the arch easy to follow. This suspended test plot isolates the materials. It does not test integration with the banks of a real river.

The actual request was `@studio Build a curved warm limestone bridge from Subtle West Bank to Subtle East Bank. Use Block & Brush Subtle on the masonry. Make the deck 3 blocks wide, the arch rise 2 blocks, and use signed bend +3.` Studio placed and verified 172 blocks in one WorldEdit paste. After a separate edit replaced one deck block with a sea lantern, `@studio undo` restored 171, preserving the lantern. Removing the test fixtures restored the full 9,234-cell plot.

## Four-turn bridge test

A signed-in Codex session in a disposable Fabric 26.3 lab used the menu client and Block & Brush at `5686ecf`. The fixture compared 9,234 cells after each stage at clear noon. The suspended plot makes the underside visible. It does not establish how this palette looks against terrain.

| Quiet limestone | Dark to light |
| --- | --- |
| ![Quiet supporting stone](../screenshots/brush-intent-quiet.png) | ![Darker feet on the same bridge](../screenshots/brush-intent-fade.png) |
| **North side greener** | **North side from blackstone to moss** |
| ![A greener finish on the north side](../screenshots/brush-intent-north-green.png) | ![Dark supports fading into moss beneath the deck](../screenshots/brush-intent-north-gradient.png) |

| Player words from the test | Model choice | Brush result | Verified edits |
| --- | --- | --- | --- |
| “Keep the stone calm and understated with barely any contrast.” | Quiet masonry, no named pattern | Patches of 90 cut sandstone, 12 sandstone and 1 smooth sandstone | 172 total blocks including 103 masonry via WorldEdit |
| “Keep the same bridge shape and stone family but fade the masonry from dark at the bottom to light at the top.” | Lighten upward, vertical, all masonry | Brown terracotta, dripstone block, sandstone, cut sandstone and smooth sandstone | 87 direct |
| “Keep that fade but make just the north face of the bridge masonry greener.” | North face and green tint, pattern unchanged | 6 green concrete, 6 lime terracotta, 15 mossy stone bricks, 3 waxed weathered cut copper and 11 waxed oxidized cut copper | 41 direct |
| “On that same north face go from blackstone at the bottom to moss block at the top.” | North face, vertical, two exact endpoints | 6 blackstone, 16 gray concrete, 8 green terracotta and 11 moss blocks | 41 direct |

The last two edits skipped 62 masonry blocks and all 69 deck, rim and rail blocks. Studio reversed both face changes, then preserved a later manually placed lantern through both earlier undos. The fixture removed the lantern and checked the original area. The green tint looks more like blue-green patina at the top. The explicit moss endpoint gives a grassier green. The small piers show distinct steps in both gradients. For a softer read on such a short span, use a closer pair of endpoints.

## WorldEdit placement and recovery

In the solo Creative WorldStudioLab Overworld, the listener can place a fresh design of at least 64 cells with one WorldEdit paste. The design must only add solid blocks into verified air and have zero protected cells. The cutoff is a routing choice. It is not a measured crossover point. Small or mixed edits, revisions, surveys and undo stay on Studio's checked path.

The listener reserves the WorldEdit **console** session while running. Keep other automation off that session. Studio sets the world override, empties the console clipboard, loads a uniquely named temporary Sponge schematic, checks dimensions and offset, rereads the footprint and sets the air-only global mask. It journals the full batch before paste. `-a` leaves schematic blanks untouched and `-o` uses the authored origin. Studio checks command feedback, count and every planned block state, then records the verified runs. It clears the console mask, clipboard and world override and removes the temporary file. The player's WorldEdit clipboard, selection and undo history remain independent.

If setup cannot establish a usable session before paste, Studio can use checked fills. After dispatch there is no automatic replay. A missing response, wrong count, interrupted journal or divergent readback can leave a protected uncertain footprint. Stop other edits and inspect the reported area and local journal before recovery. Use `@studio undo` for confirmed Studio changes, including a verified WorldEdit batch. A player's own `//undo` handles their own WorldEdit edits. A single paste already running cannot be interrupted midway by Studio. This is a guarded operation without a region lock or an atomic cross-mod transaction.
