# Pick the wall colors, then place the build

Ask for a comparison while you build. The first block anchors the suggested alternatives. The player can use the chat, Ask Studio or the existing voice input.

| Try this in chat | What happens |
| --- | --- |
| `@studio palette stone bricks, stone, gold block` | Compares a row of blocks. Stone and stone bricks keep similar value. Gold makes a strong jump and could mark the doorway. |
| `@studio What goes with this block?` | Uses the block under the crosshair as the anchor for new rows. |
| `@studio palette warm limestone` | Explains a built-in wall palette. Also try `cool stone` and `red brick`. |
| `@studio Build a warm limestone tower here. Use Block & Brush Subtle on the walls.` | Uses close relatives of cut sandstone on the masonry. |
| `@studio art direction` | Reports the selected build's style, including the resolved Subtle materials. |
| `@studio Make this tower four blocks taller.` | Carries the stored tones forward. |
| `@studio undo` | Reverses the last registered Studio edit and skips subsequent changes. |

Use one to nine comma-separated vanilla block names in a custom query. Prefixing a request with `palette` makes it read-only. A plain `@studio palette` reads the selected design's named palette when available. A pointed question uses the hit block. This studies a proposed row, independent of a player's inventory or open Paintbrush. An unknown swatch gets an explicit error. An analysis never authorizes replacements.

## Who decides what

**Block & Brush owns the atlas and the analysis.** The mod already measures Minecraft's block sprites while stitching its atlas. Its [public Java API](https://github.com/jeremyepling/block-and-brush/blob/main/docs/paint-insights.md) reads that metadata through the Paintbrush face resolver, including shape aliases, weighted models and inventory tints. It owns all color distances, texture comparisons, group bounds, alternative rows, weighting, pattern scoring and proposed Subtle material choices. It checks for a new model set when a resource pack reloads. Studio asks for the north face. This measures a material under the loaded pack, without the scene lighting, biome or camera.

**The model interprets the report.** Ask what is close enough for a broad wall, which adjacent step could be distracting and where a contrast could help. A full block and a slab can share a shade while serving different purposes. A swatch may be too busy for background masonry and perfect for a bright focal point. The eight pattern trials use the same window wall and row so that the model can discuss relative clustering. An isolated-cell count cannot tell you if a design looks good.

**Studio handles the conversation and the edit.** Its menu client relays a bounded list of IDs to the optional mod on the client thread. The listener and menu use a short-lived request and reply under the private lab directory. No new network service, UI or account is needed. Studio passes the report to the selected model and discards the exchange. The private conversation log may contain the model's answer. Studio keeps no texture database, scoring rules or copies of the atlas.

For a new Subtle finish the mod chooses four block IDs for the recipe's shadow, midtone, base and light roles. A role can reuse a block. The listener validates these against the existing masonry recipe and stores just the resolved building materials in the design. A change to the named palette asks the brush again. Revising height or undoing the change keeps the original materials even after a pack change. The existing Studio spatial field distributes the blocks. Roofs, trim, treads, coping and parapets keep their existing roles. Explicit stains and shadows can add stronger tones. Native patterns are compared on the test panel. Applying arbitrary Paintbrush strokes to existing selections remains future work.

## Installation

Close the lab, follow the [base installation](installation.md), and place one compatible Block & Brush Fabric 26.3 jar with `PaintAtlasV1` in `local/instance/mods`. Back up any older copy outside the mods folder first. Rebuild the Studio menu client using JDK 25 and PowerShell 7 from the Studio checkout.

```powershell
./scripts/Build-StudioMenu.ps1
```

Both mods default to J. In this lab keep J for Studio and bind Block & Brush Edit to M in Controls. Other instances can use their existing mappings.

Launch **World Studio.cmd**. Test with `@studio palette warm limestone` and look for **Paintbrush study (loaded atlas)**. No Java or Python sampler runs in the listener. If the mod is unavailable, a new study or new Subtle finish fails explicitly. Ordinary recipes and existing saved finishes still work. Block & Brush ships the Java API for all its targets. The Studio connection is tested on Fabric 26.3 only.

## Live example

![Warm limestone supports beneath a gray stone deck on a curved test bridge](../screenshots/brush-subtle-bridge.png)

At clear noon the continuous gray deck reads first. The warmer, quieter underside makes the arch easy to follow. This suspended test plot isolates the materials. It does not test integration with the banks of a real river.

The actual request was `@studio Build a curved warm limestone bridge from Subtle West Bank to Subtle East Bank. Use Block & Brush Subtle on the masonry. Make the deck 3 blocks wide, the arch rise 2 blocks, and use signed bend +3.` Studio placed and verified 172 blocks in one WorldEdit paste. After a separate edit replaced one deck block with a sea lantern, `@studio undo` restored 171, preserving the lantern. Removing the test fixtures restored the full 9,234-cell plot.

## WorldEdit placement and recovery

In the solo Creative WorldStudioLab Overworld, the listener can place a fresh design of at least 64 cells with one WorldEdit paste. The design must only add solid blocks into verified air and have zero protected cells. The cutoff is a routing choice. It is not a measured crossover point. Small or mixed edits, revisions, surveys and undo stay on Studio's checked path.

The listener reserves the WorldEdit **console** session while running. Keep other automation off that session. Studio sets the world override, empties the console clipboard, loads a uniquely named temporary Sponge schematic, checks dimensions and offset, rereads the footprint and sets the air-only global mask. It journals the full batch before paste. `-a` leaves schematic blanks untouched and `-o` uses the authored origin. Studio checks command feedback, count and every planned block state, then records the verified runs. It clears the console mask, clipboard and world override and removes the temporary file. The player's WorldEdit clipboard, selection and undo history remain independent.

If setup cannot establish a usable session before paste, Studio can use checked fills. After dispatch there is no automatic replay. A missing response, wrong count, interrupted journal or divergent readback can leave a protected uncertain footprint. Stop other edits and inspect the reported area and local journal before recovery. Use `@studio undo` for confirmed Studio changes, including a verified WorldEdit batch. A player's own `//undo` handles their own WorldEdit edits. A single paste already running cannot be interrupted midway by Studio. This is a guarded operation without a region lock or an atomic cross-mod transaction.
