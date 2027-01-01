# From a prototype to a building partner

The [standalone pack companion](../companion/README.md) and Workbench share the pack listener. The former supplies a changing set of trusted profiles, validates the live client identity and enables Codex only by choice. The tray owns the listener process through a private pipe. Closing the pipe disconnects the listener from the game. The tray sets both module roots to the bundled Quest Atlas and Modpack Toolkit copies. The independent building lab launches its listener in a hidden window with its own logs so it can outlive the terminal.

The listener loads portable weathering and cast-shadow instructions into its structured planner. The planner chooses an effect and a light reference. Brine resolves the reference against the target and the player’s pose and saves it in local block coordinates. Reusing the recipe preserves the material finish across restarts and exports.

Bridge weathering separates the player’s intent, the site survey and material selection. Chat supplies a finish strength. The Minecraft adapter measures a water elevation under the bridge, and the standalone material function uses that elevation, each voxel’s role and coherent noise to choose stone. The object record retains the finish and its water elevation for revisions, undo and schematic generation. [Current milestone](current-milestone.md) · [Material function](../packages/geometry/materials.ts)

The first useful loop is to point at a hill, request a build there, walk around it and request one revision. The player should be able to place a custom block between those steps and find it still there afterward.

## One collaboration loop

1. Bind a request to this world, dimension, player, eye ray and selected bounds. Read terrain and the affected cells. Report an entrance facing and a proposed footprint the player can identify.
2. Generate massing locally from a few parameters. Show a slice, dimensions and material counts. A temporary, separate staging plot or external schematic viewer is enough for a first visual preview. A command-generated change to the real site is a commit.
3. For a build request, re-read the footprint and compare it with the survey. Apply a bounded difference with a recorded seed and before-state. Check the changed cells and one ring of untouched neighbors. Keep an uncertain or interrupted operation pending until readback resolves it.
4. Reply in the game with the location and a short description. For an edit request, reuse the geometry parameters, survey again, and present any human changes before modifying the same cells.

Addressed chat reaches a local listener and a persistent agent runtime. The listener saves the transcript and spatial references, validates agent decisions, and issues conditional Minecraft writes per column. Read-only visual turns can include the current framebuffer. [Collaboration controls](collaborate.md) · [Implementation and limits](in-game-building.md)

## Boundaries for Milestone 1

The native client menu submits addressed chat from the lab player. For a new marker it includes the block under the crosshair when the menu opened. The listener checks the world, range and live block before saving the point. The picker reads the scoped Brine session when opened. Menu, typed and spoken requests share the same dispatcher, edit receipts and HUD replies. WorldEdit uses its own history. [Current milestone](current-milestone.md) · [Technical decisions](decisions.md)

| Responsibility | Direction as the collaboration loop grows |
| --- | --- |
| Minecraft client | Carry the request, player context, markers, selections, progress and interruption. Introduce native Fabric input or rendering when an in-game interaction needs it. Keep provider credentials and runtime-specific logic in the local process. |
| Local orchestration | The persistent Codex App Server adapter shares one in-memory thread for the connection, interrupts turns and accepts images. Ollama supplies text inference through loopback, and a mock adapter exercises the listener offline. The listener selects features from runtime capabilities. |
| Speech | The opt-in Windows helper authorizes each push-to-talk hold against the focused lab. The transcript uses the same request handler as chat. Recognition and synthesis can be enabled independently. [Speech controls](voice.md) |
| World knowledge | Keep stable world and dimension references, spatial observations, creative preferences and edit receipts in Brine-owned storage. The world plan must survive replacing that provider. |
| Building and artistic knowledge | Tools expose operations such as surveying or committing a difference. Algorithms compute geometry and materials reproducibly. Agent skills explain when to use those operations and how to judge the result from multiple viewpoints. |

These are responsibilities within the evolving product. Split a package or process when the working interaction needs that boundary. [Product vision](product-vision.md) · [Future roadmap](roadmap.md)

The initial proposal for asynchronous in-game requests was a **local listener** that reads addressed messages from the known player, tracks the event cursor, and submits one turn to a dedicated Codex thread. Persist the cursor and request ID to prevent replays on reconnect. Handle interrupt separately from undo. Keep the local player in charge of applying changes, especially following cancellation or a stale survey. This runner could use Codex app-server's documented thread and turn methods with the same MCP registration. A chat message becomes input data. It should never grant more game or filesystem permissions. [Codex app-server](https://developers.openai.com/codex/app-server/) · [MCB prompt queue](https://github.com/Gasased/mcb) · [ACP example](https://github.com/emil28092005/minecraft-builder-mcp)

## Standalone geometry SDK

The bridge sweeps a masonry section along a quadratic Bézier centerline, caps the deck with stone, and unions the result with extruded bank footings. The first bank sets the local origin. Its immutable endpoint offsets, dimensions and bank names are stored separately from provider conversations. The adapter surveys the old and proposed occupied voxels, preserves divergent states, and journals eligible column fills. Preview and export use the same generated coordinates. Sponge v3 schematics map the local pivot to WorldEdit’s placement origin and store the bounding box offset. [Bridge geometry](../packages/geometry/bridge.ts) · [Schematic writer](../scripts/schematic.mjs)

Brine writes the subset needed for generated full blocks. It uses a gzipped big-endian NBT compound, a block-state palette, and x-fastest voxel order. The local WorldEdit 7.4.6 export supplied the 26.3 data version (5023) and original-placement metadata. WorldEdit handles loading, transforms, pasting and clipboard history. [Sponge v3 specification](https://github.com/SpongePowered/Schematic-Specification/blob/master/versions/schematic-3.md)

The tower uses two circular lofts sampled in local integer coordinates, with world +X east, +Y up and +Z south. The wall and cap have independent shell thicknesses. Subtractive predicates cut the openings before material assignment. The adapter translates emitted occupied cells by the tower origin. A cell removed from the old design proposes a guarded air write. Air outside both designs receives no write. The original QuickJS experiment remains a compatibility reference. [Geometry](../packages/geometry/voxels.ts) · [Adapter](../scripts/tower.mjs)

Start with integer coordinates, a bounded sparse voxel field, immutable transforms, cylinder/profile sampling, hollowing and subtraction. Add explicit air and a distinct untouched cell. Make materials a second pass over positions, normals or exposed faces, height, nearby water and a fixed seed. Preserve full block states, including orientation and waterlogging, in the Minecraft adapter. Define the coordinate convention once and test a rotated stair against the game.

Use seeded coherent noise to place variation in patches. Combine it with a directional value ramp, a smaller foundation dampness term and exposure tests. Give the artist parameters with visible units, such as patch width in blocks and foundation depth. A histogram alone cannot tell whether two surfaces have the same composition. Compare fixed-camera captures and colors at several distances.

| Candidate | What it could supply | Adoption check |
| --- | --- | --- |
| simplex-noise.js | 2D and 3D noise with an injected seeded random generator | Freeze generator and seed for repeatable materials. Test adjacent chunks for seams. [Library](https://github.com/jwagner/simplex-noise.js) |
| Three.js CatmullRomCurve3 | Sampled splines for centerlines, sweeps and variable road widths | Test arc-length sampling, corner overshoot and maximum road grade offline. [API](https://threejs.org/docs/pages/CatmullRomCurve3.html) |
| voxelize | Triangle meshes to an ndarray | Defer until a real mesh input arrives. Test thin features, axis conventions, interior fill and scale on a tiny closed mesh. [Library](https://github.com/mikolalysenko/voxelize) |
| prismarine-schematic | Schematic reading and writing from Node | Round-trip block states, offsets and data version with WorldEdit 7.4.6 before selecting this codec for 26.3. Registry coverage, block entities and format versions need a fixture. [Library](https://github.com/PrismarineJS/prismarine-schematic) |
| WorldEdit | Native shapes, masks, history, schematics and transformations | Prefer its existing operations when the player's edit session and readback give the desired behavior. [API](https://worldedit.enginehub.org/en/latest/api/) |

Keep npm libraries on the external TypeScript side. The stock QuickJS guest has bounded memory, no npm loader and limited bridge calls. For a few cuboids, emit fills. For repeated, heterogeneous geometry, compare a schematic paste with coalesced state runs. Native plans offer semantic checks for openings, materials, rotation and reachability on small structures. A complex loft should never require a separate model turn per block. Defer mesh booleans, baked lighting and regional automation until a build requires them.

## Human edits and future architectural objects

The smallest useful stored object is one ID, world/dimension, transform, parameters, palette, seed and the last committed state for owned cells. Later, connect parts through parent IDs and maintain an immutable revision log. Bounds accelerate queries but cannot establish ownership. An untouched courtyard inside a castle's bounds still belongs to the player.

| Relationship among prior generated, live and proposed states | Action |
| --- | --- |
| Live equals prior | Apply the proposed difference. |
| Live equals proposed | Already satisfied. |
| Proposed equals prior but live differs | Keep the live edit. |
| All three differ | Show the affected cells and let the player choose. Preserve them by default. |
| Proposed expansion reaches a previously unowned cell | Check the surveyed live state and protected area before claiming the cell. |

Include block entities and multiblock dependencies in any eventual transaction model. Replacing a container from a block ID alone cannot restore its contents. Checked undo applies the inverse only where current state still matches the recorded after-state. A crash journal and atomic live compare-and-apply would close a race that external read-then-write cannot eliminate. MCPFabric memory can remember the name of a tower. Its plans can compare a target with the current world, but neither tracks who changed a particular stone. The collaborative Paper project already demonstrates parts of this design. [Source assessment](source-review.md) · [Checked editor](https://github.com/emil28092005/minecraft-builder-mcp)

## Art direction and procedural materials

The listener loads the portable artistic skill for a relevant request or an already styled target. It resolves a bounded provider decision against the selected recipe. Semantic material bindings, mood, focal point and art revision persist with the object. The geometry package evaluates a deterministic material field, and the existing journal applies the resulting differences. Project style snapshots live with world state and can seed independent objects. [Architecture, schema and limits](painterly-building.md)

## Where native code earns its cost

Keep the first listener, geometry and material computation outside the game. An independent Fabric companion becomes worthwhile for an atomic server-tick comparison and commit, ordered block-change events with attribution, native region locks, or a transaction integrated with WorldEdit's Java history. Native ghost overlays, an independent client render pass, spatial markers, voice keys and a dedicated in-game panel are other candidates after testing existing Axiom or Litematica features. A second client can supply a separate camera at additional runtime cost. An external MCP process alone cannot make a multi-request Minecraft edit atomic. A companion can expose a narrow Minecraft command first. Only add a second MCP protocol if command arguments and result readback prove inadequate.

## Brine, Block & Brush and WorldEdit

The model interprets one turn's measured evidence. The optional [client adapter](../client/src/main/java/dev/brine/menu/BrinePaintRequest.java) invokes Block & Brush's `PaintAtlasV1.catalog()`, `describe(List)` and `compose(...)` on a client tick inside the authorized lab. The report is data. It grants no edit permissions. A nonce pairs each temporary request with its response, and the listener rejects catalog-only or mismatched answers. The design retains ordered block choices and per-part masks. The model receives the catalog, current layer metadata and optional study. Slot arrays and previous paint layers stay out of its prompt. Atlas storage, relationships, weights, candidate construction and pattern scores belong in Block & Brush.

Brine generates the object and checks the footprint. [WorldEdit placement](../scripts/worldedit.mjs) uses a temporary schematic only for eligible new designs. Brine records the intent to place the whole batch before dispatch and the verified result after exact readback. The journal still owns recovery. [Flow and limitations](paint-and-placement.md)

## Painting existing surfaces

The listener captures a hit and eye ray before reasoning. The planner chooses a typed `paint_surface` action. [Surface selection](../scripts/existing-surface.mjs) checks the lab, surveys whole slabs and grows a six-connected component of the seed state. The outermost matching block on each projected line qualifies only when it touches air in the requested direction. A second traversal follows adjacent visible columns over solid steps up to four blocks deep. The server refuses ambiguous sides, clipped open-ended searches, managed geometry and overlapping saved faces.

Brine sorts the sheet by X, Z and Y. [The brush adapter](../scripts/brush-design.mjs) supplies relative coordinates in that order to the same native composition API used for generated structures. Block & Brush owns color analysis and pattern choice. Brine stores absolute points, expected states, finish and exclusions under a surface ID in the existing journal. Further edits check live states and exposure against that fixed list. The ordinary conditional fills and receipt-based undo handle changes during execution. WorldEdit bulk placement stays reserved for new empty sites. A missing surface map in an older save starts empty.

## Pack client

The pack client writes a short-lived session heartbeat under the profile's `brine` folder. A fresh ID binds the world, player and dimension. A private Node process routes local speech, checks the foreground JVM and revalidates readiness on delivery. The client claims a reply once, rejects stale packets and checks permissions, stack limits and free slots on the integrated server. Ending the session drops pending voice requests and closes the ephemeral agent thread. The dedicated lab keeps its separate bridge and menu. [Protocol and lifecycle](pack-voice.md)

#### Live pack items

The voice host requests a new catalog with a random ID in `brine/catalog-request.json`. The client visits the current item registry on the Minecraft thread in roughly three-millisecond slices. It reads enabled plain stacks, localized names, loader mod labels, registry IDs and maximum counts. A background writer replaces `catalog.json` with the finished rows. The last snapshot can remain on disk. The host only accepts a response for the current session and request within 15 seconds, with a fresh heartbeat and permission.

The host resolves exact IDs, spoken display names and common English plurals, with registry paths as a fallback. Complex phrases go to Codex for names and quantities in items or stacks. The catalog stays local. Each requested stack carries its expected limit. The integrated server resolves the ID again and checks that limit, permissions and all empty slots before the first write.

#### Shared controls in managed packs

Fabric and NeoForge register `/brine`. A cancellable outbound chat event consumes a leading standalone `@brine` case-insensitively. It routes the text to the same handler and prevents a fallback to ordinary chat, including when disconnected from the host. After chat closes, the client writes a fresh `text-request.json` bound to the session. The host claims the file once and routes it through the same handler as speech. The private host is required even when voice is disabled. Common controls bypass inference. The model has no command output field. Only allowlisted structured actions can produce commands, through the integrated player's permission-checked dispatcher. A separate `commands.json` snapshot supports discovery.

A supply may include enchantment IDs and levels resolved from the current game catalog. Held actions also carry an opaque token. A server-side snapshot checks selected slot, stack identity, count and components. Validation runs against a detached stack. A replacement is committed only after checking the player and hand again. Grant stacks are prepared together before writing any empty slots.

#### Places, effects and equipment

The host interprets supported phrases locally and sends one typed action through the existing session mailbox. The server validates each field independently, rechecks focus, session and command permission at execution, and uses the player’s own command source for effects and XP. Structure queries check locate permission before looking up a fixed tag or structure in the loaded registry. Generation-disabled worlds skip the lookup. The native nearest search uses five placement rings for random-spread structures. Strongholds use their own finite concentric positions. The response includes coordinates directly. Named positions are data only. `brine-places-<player UUID>.json` in the world directory is replaced atomically. Travel checks the world border, dimension, clear space, footing and hazards, then rechecks authority after loading chunks. Successful moves save their departure as the return point.

The catalog exposes opaque identities for the held stack and worn equipment. Armor uses the same reference, count and component checks as the hand, scoped to four slots. Repair changes damage in place. No replacement items, inventory transfer or spill are involved.

### Local activity journal

`ActivityJournal` uses a bounded asynchronous writer. `pack-voice.mjs` writes independent host events in the same user directory. Schema 1 records have a UTC millisecond time, session UUID, request UUID and event type. A separate reply nonce still enforces replay checks. The optional journal ID only correlates accepted replies. A decision describes a plan. The executor reports an `Outcome` after its own permission checks and action. `scripts/brine-history.mjs` groups these by session and request, joins explicit feedback, and computes elapsed time without running a model or sending game commands. The building lab has separate project memory.

### Live subjects

The private client samples a small Focus record on the client thread for chat submission and the ready heartbeat. The host uses the typed snapshot or the current voice session, never a previous turn. Only standard item and block names, registry identifiers, stack limits, position, face, hotbar slot, direction and mod labels cross the local bridge. The activity journal's decision includes the chosen source and ID. Unrelated subjects stay out of that decision. A referenced grant must match all plain stacks, the live client subject, then the integrated server’s item or block immediately before insertion. Existing permissions and capacity checks remain in force. Read-only recipe queries use the integrated server. Palette queries call the optional PaintAtlasV1 on the client thread. No map, diary integration or passive travel tracking is required.

## Campaign tool calls

The pack host checks the active singleplayer world and fresh session projection.
It supplies Quest Atlas with the pack export, bounded inventory, FTB state
and local conversation references. Codex selects one registry tool with short
string arguments. The host executes it locally. A second isolated turn can
return only a message from bounded facts. Explicit project changes use a
local acknowledgement. Session and player identifiers stay outside prompts.
The website relay remains independent.

## Quest map delivery

The pack host stages Quest Atlas focus until it posts the response to the same game session. A direct marked-map request takes priority over the item enchantment parser. Quest Atlas resolves a site, then the host posts a single quest_map action. On the integrated server thread Brine checks the session, freshness, permission, Overworld border and slot before creating a vanilla map at scale 2 with a red X. Optional malformed waypoints are skipped independently of quest progress. Only the client outcome confirms a grant.

## Pack request lifetime

The isolated matcher receives raw addressed text and up to three recent turns beside the live snapshot. A new attach starts empty. The host stages turn context until successful mailbox publication. A confirmation is consumed before the next request, even if execution fails. Only a game result proves application. Retries repeat file operations, never a dispatched action. Windows snapshot workers can back off while the game thread defers to a later tick. Unread fresh text requests keep their mailbox slot.
