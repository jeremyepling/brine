# What Block & Brush could do for Studio

**Current implementation.** The [live integration](paint-and-placement.md) uses Block & Brush for atlas analysis, relationships, pattern scoring and Subtle material choices. WorldEdit can place fresh Studio designs. The earlier wall adapter idea below remains an experiment.

**Original recommendation.** Keep the conversation, named places, design intent and parametric tower and bridge recipes in Studio. For edits that the Mallet, Paintbrush or Chisel already understand, let Block & Brush compute the preview, validate the change and own its undo. First try a wall between two Studio markers. That would exercise the handoff with a small, easy-to-check footprint.

## What ran

Both headless trials passed on Fabric 26.3 at [Block & Brush 913ca5c](https://github.com/jeremyepling/block-and-brush/tree/913ca5cc2ab26f93cae0d73dcba69f31c6e12137). They used the mod’s existing GameTests, server handlers and simulated players in disposable worlds. They did not use the desktop, a live Studio connection or a voice command.

| Case | Observed result |
| --- | --- |
| [survival_material_freedom](https://github.com/jeremyepling/block-and-brush/blob/913ca5cc2ab26f93cae0d73dcba69f31c6e12137/src/main/java/net/j40climb/mallet/MaterialFreedomTests.java) | Built a paid wall, painted it, exercised break and replay, then moved and extruded a selection. Passed 1/1. |
| [survival_chisel](https://github.com/jeremyepling/block-and-brush/blob/913ca5cc2ab26f93cae0d73dcba69f31c6e12137/src/main/java/net/j40climb/mallet/ChiselTests.java) | Previewed a three-log branch, obstructed it and verified rejection. A fresh attempt paid for and built the branch. Tested a trail, paint, undo and redo across tools. Passed 1/1. |

Studio’s [earlier bridge trial](milestone-2.md) took one planning turn per edit. It placed a 172-block crossing, widened it, raised the arch and protected a hand-placed lantern. The Studio editor compared the live cells with the previous design on each revision. These are different jobs. The trials establish capabilities and ownership boundaries. They provide no matched speed or aesthetic ranking.

## Where each fits

| Player request | Current route | Proposed route |
| --- | --- | --- |
| “Make that tower taller but keep the window stains.” | Studio resolves the pointed object, updates its saved recipe and writes checked differences. | Keep this route until a native edit can preserve the same semantic regions and manual overrides. |
| “Build a wall between my markers.” | Studio knows the points. Its chat builder supports towers and bridges. Block & Brush can already build walls interactively. | Submit the two points, dimensions and material to the native planner. Return its footprint and any obstruction. |
| “Move this section, paint it, then undo.” | Block & Brush owns selection, cost checks and history. | Reuse its preview and replay operations. Associate a Studio receipt with a native edit identifier. Never undo the same change twice. |
| “Place this exported design.” | WorldEdit loads a schematic and owns the paste history. Axiom remains available for manual edits. | Keep bulk import and export separate from conversational revisions. |

## First integration test

[The current command surface](https://github.com/jeremyepling/block-and-brush/blob/913ca5cc2ab26f93cae0d73dcba69f31c6e12137/src/main/java/net/j40climb/mallet/ToolItem.java) has history and utility commands. Studio cannot currently invoke a general build through it. A small optional server-side adapter could pass a typed wall request to the [preview](https://github.com/jeremyepling/block-and-brush/blob/913ca5cc2ab26f93cae0d73dcba69f31c6e12137/src/main/java/net/j40climb/mallet/PreviewService.java) and [build](https://github.com/jeremyepling/block-and-brush/blob/913ca5cc2ab26f93cae0d73dcba69f31c6e12137/src/main/java/net/j40climb/mallet/BuildService.java) services in the active player’s context. Resolve any shared J binding before testing both clients together.

1. Name two points and ask for a five-block stone wall. Compare exact preview cells, cost and any rejected cells.
2. Put a lantern in the footprint between planning and execution. The stale preview must fail without spending materials. Replan and apply a clear version with the existing native checks.
3. Verify live states and one native undo entry. Reopen the world, undo once and compare the original blocks and inventory. A Studio retry must never duplicate the edit.

This adapter remains a proposal. The trials made no changes to Block & Brush or the installed Studio mod list.
