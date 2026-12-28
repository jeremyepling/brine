import assert from "node:assert/strict";
import {readFile, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {bridgeCells} from "../packages/geometry/bridge.ts";
import {air, command, compare, logReply, openFixture, origin, receipt, shape, snapshot, worldKey} from "./bridge-fixture.mjs";

const {client, local, directory, self} = await openFixture("intent-bridge");
const report = {case:"intent-bridge", phase:"preflight", turns:[], captures:[]};
const read = async name => JSON.parse(await readFile(join(local, "chat-loop", name), "utf8"));
const west = "Limestone West Bank", east = "Limestone East Bank";
const banks = [[west, 9], [east, 25]];
const landing = "minecraft:emerald_block", lantern = "minecraft:sea_lantern";
const cameraSupport = "7 216 76";
const applied = /^Applied ([a-f0-9]+): (\d+) cells changed, (\d+) verified; (\d+) changed/i;
const undone = /^Undid ([a-f0-9]+): (\d+) cells changed, (\d+) verified; (\d+) changed/i;
const fixedMesh = [...bridgeCells(shape)];
const masonry = fixedMesh.filter(cell => cell.material === "andesite");
let support = false, camera = false;

async function chat(input, accept) {
  const turn = {message:`@studio ${input}`};
  report.turns.push(turn);
  turn.reply = await logReply(local, async () => {
    const sent = await client.tool("send_chat", {message:turn.message});
    assert.ok(sent.sent && !sent.asCommand);
  }, line => {
    if (!line.startsWith("[AI] ")) return false;
    const body = line.slice(5);
    if (accept.test(body)) return true;
    if (/^(?:Working|Thinking|Applying|Undoing|Planning|Surveying|Designing)\b/i.test(body)) return false;
    throw Error(`Unexpected reply to ${turn.message}: ${body}`);
  });
  return turn.reply.slice(5).match(accept);
}

function checkReceipt(reply, id, changes, skipped) {
  assert.equal(reply[1], id);
  assert.deepEqual(reply.slice(2).map(Number), [changes, changes, skipped]);
}

function expectedLayout(base, bridge, texture, pattern, previous) {
  assert.deepEqual(bridge.origin, origin);
  assert.deepEqual(bridge.banks, [west, east]);
  for (const [key, value] of Object.entries(shape)) assert.equal(bridge.params[key], value, key);
  assert.equal(bridge.params.weathering, "none");
  const intent = bridge.params.artisticIntent;
  assert.equal(intent.palette, "warm_limestone");
  if (texture) assert.equal(intent.texture, texture);
  const {pattern: layoutPattern, mix, slots} = intent.brushLayout;
  assert.equal(layoutPattern, pattern);
  assert.ok(Array.isArray(mix) && mix.length > 0 && mix.length <= 5);
  assert.ok(mix.every(id => typeof id === "string" && /^[a-z][a-z0-9_]*$/.test(id)));
  assert.match(slots, previous ? /^[0-4-]+$/ : /^[0-4]+$/);
  if (previous) assert.ok(slots.includes("-") && /[0-4]/.test(slots), "A scoped edit must leave part of the masonry intact");
  assert.equal(slots.length, masonry.length);

  // Decode the recorded native pattern on the plain bridge mesh. The tread,
  // coping and parapets keep their original blocks, as do the banks and air.
  const want = new Map(base);
  let index = 0;
  for (const cell of fixedMesh) {
    const key = worldKey(cell.x, cell.y, cell.z);
    assert.equal(base.get(key), air, `Expected a clear bridge cell at ${key}`);
    const slot = cell.material === "andesite" ? slots[index++] : null;
    if (slot === "-") {
      assert.notEqual(previous.get(key), air, `Expected masonry at preserved slot ${key}`);
      want.set(key, previous.get(key));
      continue;
    }
    const material = slot === null ? cell.material : mix[Number(slot)];
    assert.ok(material, `Missing stone for slot at ${key}`);
    want.set(key, `minecraft:${material}`);
  }
  return want;
}

function checkNorthMask(layout) {
  assert.equal(layout.surface, "north");
  const northByColumn = new Map();
  for (const cell of masonry) {
    const key = `${cell.x},${cell.y}`;
    northByColumn.set(key, Math.min(cell.z, northByColumn.get(key) ?? Infinity));
  }
  return masonry.filter((cell, index) => {
    const selected = cell.z === northByColumn.get(`${cell.x},${cell.y}`);
    assert.equal(layout.slots[index] !== "-", selected, `North masonry mask at ${worldKey(cell.x, cell.y, cell.z)}`);
    return selected;
  });
}

function checkExtremes(north, live) {
  const bottom = Math.min(...north.map(cell => cell.y));
  const top = Math.max(...north.map(cell => cell.y));
  assert.ok(bottom < top, "The north masonry must span multiple heights");
  const blocksAt = y => north.filter(cell => cell.y === y).map(cell => live.get(worldKey(cell.x, cell.y, cell.z)));
  assert.ok(blocksAt(bottom).includes("minecraft:blackstone"), "Blackstone belongs at the bottom of the selected face");
  assert.ok(blocksAt(top).includes("minecraft:moss_block"), "Moss block belongs at the top of the selected face");
}

async function scopedRevision({input, key, history, base, previous, validate, screenshot}) {
  const reply = await chat(input, applied);
  const saved = await read("state.json"), revision = saved.history.at(-1);
  assert.equal(revision.key, key);
  assert.deepEqual(saved.history.slice(0, -1), history);
  const bridge = saved.bridges[key], intent = bridge.params.artisticIntent;
  const expected = expectedLayout(base, bridge, null, "vertical", previous);
  const live = await snapshot(client);
  compare(live, expected, report.phase);
  const north = checkNorthMask(intent.brushLayout);
  validate(intent.brushLayout, live, north);
  const changed = [...expected.keys()].filter(key => expected.get(key) !== previous.get(key)).length;
  assert.ok(changed > 0, "The north-facing masonry should visibly change");
  checkReceipt(reply, revision.id, changed, 0);
  await capture(screenshot);
  return {id:revision.id, changed, saved, live, intent};
}

async function capture(filename) {
  await command(client, "weather clear");
  await command(client, "time set noon");
  await delay(12000);
  const frame = await client.tool("screenshot");
  assert.ok(Buffer.isBuffer(frame) && frame.length > 1000);
  await writeFile(join(directory, filename), frame);
  report.captures.push(filename);
}

try {
  const [status] = await chat("status", /^Studio ready\. Provider: [^.]+\./i);
  assert.match(status, /Provider: codex\./i, "Start the listener with signed-in Codex");
  const original = await read("state.json"), originalSession = await read("session.json");
  assert.equal(originalSession.selection, null, "Start with the Studio selection clear");
  assert.ok(!original.active && !original.history.at(-1)?.partial);
  assert.ok(!originalSession.markers.some(m => [west, east].includes(m.name)));
  const blank = await snapshot(client);
  assert.ok([...blank.values()].every(id => id === air), "Use a fresh, loaded copy of the empty bridge plot");
  assert.equal(fixedMesh.length, 172);

  await command(client, `setblock ${cameraSupport} minecraft:glass keep`);
  support = true;
  await command(client, "tp WorldStudio 7.5 217 76.5 facing 17.5 213.5 89.5");
  camera = true;
  const base = new Map(blank);
  for (const [name, x] of banks) {
    await command(client, `setblock ${x} 210 86 ${landing} keep`);
    await chat(`menu mark ${x} 210 86 ${name}`, /^Marked /i);
    base.set(`${x},210,86`, landing);
  }
  compare(await snapshot(client), base, "bank placement");

  report.phase = "quiet bridge";
  const freshReply = await chat(`Build a curved warm limestone bridge from ${west} to ${east}. ` +
    "Make the deck 3 blocks wide, the arch rise 2 blocks, and use signed bend +3. " +
    "Keep the stone calm and understated with barely any contrast.", applied);
  const fresh = await read("state.json"), entry = fresh.history.at(-1);
  checkReceipt(freshReply, entry.id, fixedMesh.length, 0);
  assert.deepEqual(fresh.history.slice(0, -1), original.history);
  assert.equal(entry.backend, "worldedit");
  const quietBridge = fresh.bridges[entry.key];
  const quiet = expectedLayout(base, quietBridge, "quiet", "patches");
  compare(await snapshot(client), quiet, "quiet bridge, banks and surrounding air");
  report.quiet = {id:entry.id, backend:entry.backend, volume:quiet.size, intent:quietBridge.params.artisticIntent};
  await capture("intent-bridge-quiet.png");

  report.phase = "bottom-to-top fade";
  const fadeReply = await chat("Keep the same bridge shape and stone family but fade the masonry from dark at the bottom to light at the top.", applied);
  const faded = await read("state.json"), revision = faded.history.at(-1);
  assert.equal(revision.key, entry.key);
  assert.deepEqual(faded.history.slice(0, -1), fresh.history);
  const fadeBridge = faded.bridges[entry.key];
  const fade = expectedLayout(base, fadeBridge, "lighten_up", "vertical");
  compare(await snapshot(client), fade, "faded bridge, banks and surrounding air");
  const changed = [...fade.keys()].filter(key => fade.get(key) !== quiet.get(key));
  assert.ok(changed.length > 0, "The requested fade should change the visible masonry");
  checkReceipt(fadeReply, revision.id, changed.length, 0);
  report.fade = {id:revision.id, changed:changed.length, intent:fadeBridge.params.artisticIntent};
  await capture("intent-bridge-fade.png");

  report.phase = "greener north masonry";
  const greener = await scopedRevision({input:"Keep that fade but make just the north face of the bridge masonry greener.",
    key:entry.key, history:faded.history, base, previous:fade, screenshot:"intent-bridge-north-green.png",
    validate(layout) {
      assert.equal(layout.tint, "green");
    }});
  report.northGreen = {id:greener.id, changed:greener.changed, intent:greener.intent};

  report.phase = "blackstone-to-moss north masonry";
  const gradient = await scopedRevision({input:"On that same north face go from blackstone at the bottom to moss block at the top.",
    key:entry.key, history:greener.saved.history, base, previous:greener.live, screenshot:"intent-bridge-north-gradient.png",
    validate(layout, live, north) {
      assert.deepEqual(layout.endpoints, ["blackstone", "moss_block"]);
      assert.equal(layout.mix[0], "blackstone");
      assert.equal(layout.mix.at(-1), "moss_block");
      checkExtremes(north, live);
    }});
  report.northGradient = {id:gradient.id, changed:gradient.changed, intent:gradient.intent};

  report.phase = "undo north masonry revisions";
  checkReceipt(await chat("undo", undone), gradient.id, gradient.changed, 0);
  compare(await snapshot(client), greener.live, "undo explicit gradient restores green north face");
  assert.deepEqual((await read("state.json")).history, greener.saved.history);
  checkReceipt(await chat("undo", undone), greener.id, greener.changed, 0);
  compare(await snapshot(client), fade, "undo green north face restores full fade");
  const restoredFade = await read("state.json");
  assert.deepEqual(restoredFade.history, faded.history);
  assert.deepEqual(restoredFade.bridges, faded.bridges);

  report.phase = "guarded Studio undo";
  const point = changed[0], coords = point.replaceAll(",", " ");
  assert.notEqual(fade.get(point), air);
  await command(client, `execute if block ${coords} ${fade.get(point)} run setblock ${coords} ${lantern}`);
  checkReceipt(await chat("undo", undone), revision.id, changed.length - 1, 1);
  compare(await snapshot(client), new Map(quiet).set(point, lantern), "undo fade preserves later lantern");
  const restoredQuiet = await read("state.json");
  assert.deepEqual(restoredQuiet.history, fresh.history);
  assert.deepEqual(restoredQuiet.bridges[entry.key].params, quietBridge.params);

  checkReceipt(await chat("undo", undone), entry.id, fixedMesh.length - 1, 1);
  compare(await snapshot(client), new Map(base).set(point, lantern), "undo bridge preserves later lantern");
  const restored = await read("state.json");
  assert.deepEqual(restored.history, original.history);
  assert.deepEqual(restored.bridges, original.bridges);
  report.undo = {protectedLantern:point, verifiedBoth:true};

  report.phase = "restore baseline";
  await command(client, `execute if block ${coords} ${lantern} run setblock ${coords} ${air}`);
  for (const [name, x] of banks) {
    await chat(`forget marker ${name}`, /^Forgot marker /i);
    await command(client, `execute if block ${x} 210 86 ${landing} run setblock ${x} 210 86 ${air}`);
  }
  compare(await snapshot(client), blank, "restored bridge plot");
  assert.deepEqual((await read("session.json")).markers, originalSession.markers);
  report.phase = "pass";
} catch (error) {
  report.error = String(error);
  throw error;
} finally {
  try {
    if (camera) await command(client, `tp WorldStudio ${[self.x, self.y, self.z, self.yaw, self.pitch].join(" ")}`);
    if (support) await command(client, `execute if block ${cameraSupport} minecraft:glass run setblock ${cameraSupport} air`);
  } finally {
    await client.close();
    await receipt(directory, report);
  }
}
