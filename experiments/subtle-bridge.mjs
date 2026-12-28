import assert from "node:assert/strict";
import {readFile, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {air, command, compare, expected, logReply, openFixture, origin, receipt, shape, snapshot, worldKey} from "./bridge-fixture.mjs";

const {client, local, directory, self} = await openFixture("subtle-bridge");
const report = {case:"subtle-bridge", phase:"setup", turns:[]};
const state = async () => JSON.parse(await readFile(join(local, "chat-loop/state.json"), "utf8"));
const session = async () => JSON.parse(await readFile(join(local, "chat-loop/session.json"), "utf8"));
const west = "Subtle West Bank", east = "Subtle East Bank";
const banks = [[west, 9], [east, 25]];
const landing = "minecraft:emerald_block", lantern = "minecraft:sea_lantern";
const cameraSupport = "7 216 76";
const brushStops = ["sandstone", "sandstone", "cut_sandstone", "smooth_sandstone"];
const artisticIntent = {version:1, revision:1, approach:"painterly", palette:"warm_limestone", texture:"subtle",
  brushStops, atmosphere:"Warm limestone", focalPoint:"Arch", regions:{}};
const applied = /^Applied ([a-f0-9]+): 172 cells changed, 172 verified; 0 changed/i;
const undone = /^Undid ([a-f0-9]+): 171 cells changed, 171 verified; 1 changed/i;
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
    if (/^(?:Working|Thinking|Applying|Undoing|Studio ready|Planning|Surveying|Designing)\b/i.test(body)) return false;
    throw Error(`Unexpected reply to ${turn.message}: ${body}`);
  });
  return turn.reply.slice(5).match(accept);
}

try {
  const [status] = await chat("status", /^Studio ready\. Provider: [^.]+\./i);
  assert.match(status, /Provider: codex\./i, "Start the listener with signed-in Codex");
  const original = await state(), originalSession = await session();
  assert.equal(originalSession.selection, null, "Start with the Studio selection clear");
  assert.ok(!original.active && !original.history.at(-1)?.partial);
  assert.ok(!originalSession.markers.some(m => [west, east].includes(m.name)));
  const blank = await snapshot(client);
  assert.ok([...blank.values()].every(id => id === air), "Use a fresh, loaded copy of the empty bridge plot");

  await command(client, `setblock ${cameraSupport} minecraft:glass keep`);
  support = true;
  await command(client, "tp WorldStudio 7.5 217 76.5 facing 16.5 212 88.5");
  camera = true;
  for (const [name, x] of banks) {
    await command(client, `setblock ${x} 210 86 ${landing} keep`);
    await chat(`menu mark ${x} 210 86 ${name}`, /^Marked /i);
  }
  const base = new Map(blank);
  for (const [, x] of banks) base.set(`${x},210,86`, landing);
  compare(await snapshot(client), base, "bank placement");

  report.phase = "fresh warm limestone Subtle bridge";
  const [, id] = await chat(`Build a curved warm limestone bridge from ${west} to ${east}. ` +
    "Use Block & Brush Subtle on the masonry. Make the deck 3 blocks wide, the arch rise 2 blocks, and use signed bend +3.", applied);
  assert.match(report.turns.at(-1).reply, /WorldEdit placed this design/i);
  const built = await state(), entry = built.history.at(-1);
  assert.deepEqual(built.history.slice(0, -1), original.history);
  assert.equal(entry.id, id);
  assert.equal(entry.backend, "worldedit");
  const bridge = built.bridges[entry.key];
  assert.deepEqual(bridge.banks, [west, east]);
  assert.deepEqual(bridge.origin, origin);
  for (const [key, value] of Object.entries(shape)) assert.equal(bridge.params[key], value, key);
  assert.equal(bridge.params.artisticIntent.palette, "warm_limestone");
  assert.equal(bridge.params.artisticIntent.texture, "subtle");
  assert.deepEqual(bridge.params.artisticIntent.brushStops, brushStops);
  const live = await snapshot(client);
  compare(live, expected(base, {...shape, artisticIntent}), "bridge and surrounding air");
  const counts = {};
  for (const [key, block] of live) if (block !== base.get(key)) counts[block] = (counts[block] ?? 0) + 1;
  assert.deepEqual(counts, {"minecraft:sandstone":74, "minecraft:cut_sandstone":29,
    "minecraft:polished_andesite":20, "minecraft:stone_bricks":49});
  report.bridge = {id, backend:entry.backend, brushStops, counts, volume:live.size};

  report.phase = "capture";
  await command(client, "weather clear");
  await command(client, "time set noon");
  await delay(12000);
  const frame = await client.tool("screenshot");
  assert.ok(Buffer.isBuffer(frame) && frame.length > 1000);
  report.screenshot = "subtle-bridge-oblique.png";
  await writeFile(join(directory, report.screenshot), frame);

  report.phase = "guarded Studio undo";
  const point = worldKey(8, 2, 3), coords = point.replaceAll(",", " ");
  assert.equal(live.get(point), "minecraft:stone_bricks");
  await command(client, `execute if block ${coords} minecraft:stone_bricks run setblock ${coords} ${lantern}`);
  assert.equal((await chat("undo", undone))[1], id);
  compare(await snapshot(client), new Map(base).set(point, lantern), "undo preserves later sea lantern");
  const after = await state();
  assert.deepEqual(after.history, original.history);
  assert.deepEqual(after.bridges, original.bridges);

  report.phase = "restore baseline";
  await command(client, `execute if block ${coords} ${lantern} run setblock ${coords} ${air}`);
  for (const [name, x] of banks) {
    await chat(`forget marker ${name}`, /^Forgot marker /i);
    await command(client, `execute if block ${x} 210 86 ${landing} run setblock ${x} 210 86 ${air}`);
  }
  compare(await snapshot(client), blank, "restored bridge plot");
  assert.deepEqual((await session()).markers, originalSession.markers);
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
