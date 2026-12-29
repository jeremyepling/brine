import assert from "node:assert/strict";
import {readFile, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {air, command, compare, key, logReply, openFixture, receipt, snapshot} from "./bridge-fixture.mjs";

const stone = "minecraft:stone";
const trim = "minecraft:stone_bricks";
const glass = "minecraft:glass";
const lantern = "minecraft:sea_lantern";
const blackstone = "minecraft:blackstone";
const moss = "minecraft:moss_block";
const green = new Set([
  "green_concrete", "moss_block", "mossy_stone_bricks", "mossy_cobblestone",
  "dark_prismarine", "waxed_weathered_cut_copper", "waxed_oxidized_cut_copper", "lime_terracotta",
].map(block => "minecraft:" + block));
const minY = 210, maxY = 215;
const facade = {
  name: "facade",
  target: [10, 213, 86],
  aim: [10.5, 212, 81.5],
  camera: [12.5, 213, 78.5],
  look: [10.5, 213, 86.5],
  manual: key(7, minY, 86),
  north: new Set(),
};
const tower = {
  name: "tower",
  target: [23, 213, 84],
  aim: [23.5, 212, 79.5],
  camera: [26.5, 214, 78.5],
  look: [23.5, 213, 87.5],
  manual: key(21, minY, 85),
  north: new Set(),
};

function scenery() {
  const placed = new Map();
  const put = (x, y, z, block) => {
    const cell = key(x, y, z);
    assert.ok(!placed.has(cell), "Duplicate fixture placement at " + cell);
    placed.set(cell, block);
  };

  for (let x = 6; x <= 14; x++) {
    put(x, minY - 1, 86, trim);
    put(x, maxY + 1, 86, trim);
    for (let y = minY; y <= maxY; y++) {
      if (x === 9 && y <= minY + 1) continue; // Doorway, empty through the wall.
      if (x === 12 && (y === 213 || y === 214)) {
        put(x, y, 86, glass);
        continue;
      }
      put(x, y, 86, stone);
      facade.north.add(key(x, y, 86));
    }
  }
  for (let z = 87; z <= 89; z++) {
    for (let y = minY; y <= maxY; y++) put(14, y, z, stone); // Connected return.
  }
  for (let x = 6; x <= 8; x++) {
    for (let y = minY; y <= minY + 2; y++) put(x, y, 92, stone); // Disconnected wall.
  }

  // Nine authored rows form a hollow stepped ring, including face-connected
  // corners. The north envelope is written separately below.
  const ring = [
    "...###...",
    "..##.##..",
    ".##...##.",
    "##.....##",
    "#.......#",
    "##.....##",
    ".##...##.",
    "..##.##..",
    "...###...",
  ];
  for (let r = 0; r < ring.length; r++) {
    const z = 84 + r;
    for (let c = 0; c < ring[r].length; c++) {
      if (ring[r][c] !== "#") continue;
      const x = 19 + c;
      put(x, minY - 1, z, trim);
      put(x, maxY + 1, z, trim);
      for (let y = minY; y <= maxY; y++) {
        if (x === 23 && z === 92 && y <= minY + 1) continue; // Rear doorway.
        const window = x === 27 && z === 88 && (y === 213 || y === 214);
        put(x, y, z, window ? glass : stone);
      }
    }
  }
  [87, 86, 85, 84, 84, 84, 85, 86, 87].forEach((z, i) => {
    for (let y = minY; y <= maxY; y++) tower.north.add(key(19 + i, y, z));
  });

  for (const site of [facade, tower]) {
    for (const [x, y, z] of [site.aim, site.camera]) put(Math.floor(x), y - 1, Math.floor(z), glass);
    assert.ok(site.north.has(key(...site.target)));
    assert.ok(site.north.has(site.manual));
    for (const cell of site.north) assert.equal(placed.get(cell), stone, "Fixture mask at " + cell);
  }
  assert.equal(facade.north.size, 50);
  assert.equal(tower.north.size, 54);
  return placed;
}

// Coalesce matching vertical columns for ordinary vanilla placement and
// guarded cleanup. All plot cells are checked before and after setup.
function columns(cells) {
  const points = [...cells].map(([cell, block]) => [...cell.split(",").map(Number), block]);
  points.sort(([x, y, z], [otherX, otherY, otherZ]) => x - otherX || z - otherZ || y - otherY);
  const runs = [];
  for (const [x, y, z, block] of points) {
    const previous = runs.at(-1);
    if (previous?.x === x && previous.z === z && previous.top + 1 === y && previous.block === block) {
      previous.top = y;
    } else {
      runs.push({x, y, z, top: y, block});
    }
  }
  return runs;
}

const {client, local, directory, self} = await openFixture("existing-paint");
const report = {case: "existing-paint", phase: "preflight", turns: [], captures: [], builds: []};
const read = async name => JSON.parse(await readFile(join(local, "chat-loop", name), "utf8"));
const applied = /^Applied ([a-f0-9]+): (\d+) cells changed, (\d+) verified; (\d+) changed/i;
const undone = /^Undid ([a-f0-9]+): (\d+) cells changed, (\d+) verified; (\d+) changed/i;
let moved = false;

async function chat(input, accept) {
  const turn = {message: "@studio " + input};
  report.turns.push(turn);
  turn.reply = await logReply(local, async () => {
    const sent = await client.tool("send_chat", {message: turn.message});
    assert.ok(sent.sent && !sent.asCommand);
  }, line => {
    if (!line.startsWith("[AI] ")) return false;
    const body = line.slice(5);
    if (accept.test(body)) return true;
    if (/^(?:Working|Thinking|Applying|Undoing|Planning|Surveying|Designing)\b/i.test(body)) return false;
    throw Error("Unexpected reply to " + turn.message + ": " + body);
  });
  return turn.reply.slice(5).match(accept);
}

function checkReceipt(reply, id, changed, preserved) {
  assert.equal(reply[1], id);
  assert.deepEqual(reply.slice(2).map(Number), [changed, changed, preserved]);
}

async function view(position, target) {
  const [x, y, z] = position;
  const [dx, dy, dz] = [target[0] - x, target[1] - (y + 1.62), target[2] - z];
  const yaw = Math.atan2(-dx, dz) * 180 / Math.PI;
  const pitch = Math.atan2(-dy, Math.hypot(dx, dz)) * 180 / Math.PI;
  moved = true;
  await command(client, "tp WorldStudio " + [...position, yaw, pitch].join(" "));
}

async function aim(site) {
  await view(site.aim, site.target.map(n => n + 0.5));
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const pose = await client.tool("get_self");
    const ray = await client.tool("raycast", {
      origin: {x: pose.x, y: pose.y + 1.62, z: pose.z},
      yaw: pose.yaw, pitch: pose.pitch,
      maxDistance: 5, includeEntities: false, dimension: pose.dimension,
    });
    if (ray.hitType === "block" && key(ray.block.x, ray.block.y, ray.block.z) === key(...site.target)) return;
    await delay(60);
  }
  assert.fail("The crosshair did not hit the " + site.name + " north face at " + key(...site.target));
}

async function capture(site, phase) {
  await view(site.camera, site.look);
  await command(client, "weather clear");
  await command(client, "time set noon");
  // Let chat fade so both the foot of the wall and the manual edit remain visible.
  await delay(11500);
  const frame = await client.tool("screenshot");
  assert.ok(Buffer.isBuffer(frame) && frame.length > 1000);
  const filename = "existing-paint-" + site.name + "-north-" + phase + ".png";
  await writeFile(join(directory, filename), frame);
  report.captures.push(filename);
}

function expectedPaint(site, surface, previous, phase) {
  const {points, artisticIntent} = surface.params;
  const {slots, mix, tint, pattern, endpoints} = artisticIntent.brushLayout;
  const footprint = points.map(p => key(p.x, p.y, p.z));
  assert.equal(footprint.length, site.north.size);
  assert.deepEqual(new Set(footprint), site.north, phase + " saved footprint");
  assert.equal(slots.length, footprint.length);
  if (phase === "green") assert.equal(tint, "green");
  else {
    assert.equal(pattern, "vertical");
    assert.deepEqual(endpoints, ["blackstone", "moss_block"]);
  }

  const want = new Map(previous);
  for (const [i, cell] of footprint.entries()) {
    const slot = slots[i];
    assert.match(slot, /^[0-4]$/, phase + " paint coverage at " + cell);
    assert.ok(mix[Number(slot)], phase + " mix entry at " + cell);
    const block = "minecraft:" + mix[Number(slot)];
    if (phase === "green") {
      assert.ok(green.has(block), "Expected a greener material at " + cell + ", found " + block);
    } else {
      const y = points[i].y;
      if (y === minY) assert.equal(block, blackstone, "Bottom endpoint at " + cell);
      if (y === maxY) assert.equal(block, moss, "Top endpoint at " + cell);
    }
    if (phase === "gradient" && cell === site.manual) {
      assert.equal(previous.get(cell), lantern, "Manual lantern must be present before the gradient");
      continue;
    }
    want.set(cell, block);
  }
  return want;
}

function checkRevision(state, prior, surfaceKey) {
  const revision = state.history.at(-1);
  assert.equal(revision.kind, "surface");
  if (surfaceKey) assert.equal(revision.key, surfaceKey);
  assert.equal(Object.hasOwn(prior.surfaces ?? {}, revision.key), Boolean(surfaceKey));
  assert.deepEqual(state.history.slice(0, -1), prior.history);
  assert.deepEqual(state.bridges, prior.bridges);
  assert.deepEqual(state.towers, prior.towers);
  assert.ok(state.surfaces[revision.key]);
  return revision;
}

async function applyPaint(site, phase, previous, prior, surfaceKey) {
  report.phase = site.name + " " + phase;
  await aim(site);
  const request = phase === "green"
    ? "Paint this wall. Make just its north face greener."
    : "On that same face, fade from blackstone at the bottom to moss block at the top.";
  const reply = await chat(request, applied);
  const saved = await read("state.json");
  const revision = checkRevision(saved, prior, surfaceKey);
  const expected = expectedPaint(site, saved.surfaces[revision.key], previous, phase);
  compare(await snapshot(client), expected, report.phase);
  const changed = [...site.north].filter(cell => previous.get(cell) !== expected.get(cell));
  assert.ok(changed.length > 0, report.phase + " should visibly change eligible cells");
  checkReceipt(reply, revision.id, changed.length, 0);

  // Check every write claimed by the journal against the independently
  // authored mask and the confirmed live comparison.
  const journalCells = new Set();
  for (const run of revision.applied) {
    for (let y = run.y; y <= run.top; y++) {
      const cell = key(run.x, y, run.z);
      assert.ok(!journalCells.has(cell), "Duplicate journal claim at " + cell);
      assert.equal(run.before, previous.get(cell), "Journal prior block at " + cell);
      assert.equal(run.after, expected.get(cell), "Journal new block at " + cell);
      journalCells.add(cell);
    }
  }
  assert.deepEqual(journalCells, new Set(changed), report.phase + " journal footprint");
  await capture(site, phase);
  return {revision, saved, expected, count: changed.length};
}

async function exercise(site, built, original) {
  report.phase = site.name + " original";
  await capture(site, "original");
  await aim(site);
  const preview = await chat("preview Make this side greener.", /^Surface preview\./);
  assert.match(preview.input, /north masonry/);
  compare(await snapshot(client), built, site.name + " read-only preview");
  const previewState = await read("state.json");
  assert.deepEqual(previewState.history, original.history);
  assert.deepEqual(previewState.surfaces ?? {}, {});
  const greener = await applyPaint(site, "green", built, original);

  report.phase = site.name + " manual edit";
  const coords = site.manual.replaceAll(",", " ");
  const painted = greener.expected.get(site.manual);
  await command(client, "execute if block " + coords + " " + painted + " run setblock " + coords + " " + lantern);
  const manual = new Map(greener.expected).set(site.manual, lantern);
  compare(await snapshot(client), manual, report.phase);
  const gradient = await applyPaint(site, "gradient", manual, greener.saved, greener.revision.key);

  report.phase = site.name + " gradient undo";
  checkReceipt(await chat("undo", undone), gradient.revision.id, gradient.count, 0);
  compare(await snapshot(client), manual, report.phase);
  assert.deepEqual((await read("state.json")).history, greener.saved.history);

  report.phase = site.name + " green undo";
  checkReceipt(await chat("undo", undone), greener.revision.id, greener.count - 1, 1);
  compare(await snapshot(client), new Map(built).set(site.manual, lantern), report.phase);
  const restored = await read("state.json");
  for (const field of ["history", "bridges", "towers"]) assert.deepEqual(restored[field], original[field]);
  assert.deepEqual(restored.surfaces ?? {}, original.surfaces ?? {}, "Undo removed the temporary surface record");
  await capture(site, "undone");
  await command(client, "execute if block " + coords + " " + lantern + " run setblock " + coords + " " + stone);
  compare(await snapshot(client), built, site.name + " restored for cleanup");

  report.builds.push({
    name: site.name, eligible: site.north.size, preservedLantern: site.manual,
    green: {id: greener.revision.id, changed: greener.count},
    gradient: {id: gradient.revision.id, changed: gradient.count},
  });
}

async function restorePose() {
  await command(client, "tp WorldStudio " + [self.x, self.y, self.z, self.yaw, self.pitch].join(" "));
  moved = false;
}

try {
  const [status] = await chat("status", /^Studio ready\. Provider: [^.]+\./i);
  assert.match(status, /Provider: codex\./i, "Start the listener with signed-in Codex");
  const original = await read("state.json");
  const session = await read("session.json");
  assert.equal(session.selection, null, "Start with the Studio selection clear");
  assert.ok(!original.active && !original.pending && !original.history.at(-1)?.partial);
  assert.deepEqual(original.surfaces ?? {}, {}, "Use a fresh listener without a remembered surface");
  const blank = await snapshot(client);
  assert.ok([...blank.values()].every(block => block === air), "Use a fresh copy with the empty bridge sky plot loaded");

  report.phase = "ordinary block placements";
  const fixture = scenery();
  const built = new Map(blank);
  for (const [cell, block] of fixture) {
    assert.equal(blank.get(cell), air, "Clear placement precondition at " + cell);
    built.set(cell, block);
  }
  const runs = columns(fixture);
  for (const {x, y, z, top, block} of runs) {
    const pos = [x, y, z].join(" ");
    await command(client, top === y
      ? "setblock " + pos + " " + block + " keep"
      : "fill " + pos + " " + [x, top, z].join(" ") + " " + block + " keep");
  }
  compare(await snapshot(client), built, report.phase);
  await exercise(facade, built, original);
  await exercise(tower, built, original);

  report.phase = "clear verified fixture cells";
  for (const {x, y, z, top, block} of runs) {
    const pos = [x, y, z].join(" ");
    await command(client, top === y
      ? "execute if block " + pos + " " + block + " run setblock " + pos + " " + air
      : "fill " + pos + " " + [x, top, z].join(" ") + " " + air + " replace " + block);
  }
  compare(await snapshot(client), blank, "Restored blank plot");
  await restorePose();
  report.phase = "pass";
} catch (error) {
  report.error = String(error);
  throw error;
} finally {
  try {
    if (moved) await restorePose();
  } finally {
    await client.close();
    await receipt(directory, report);
  }
}
