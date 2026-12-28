import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {command, logReply, openFixture, receipt} from "./bridge-fixture.mjs";

// node --experimental-strip-types experiments/studio-supplies.mjs --lab-root PATH
// Start the normal listener in the copied Fabric 26.3 lab before running.
const {client, local, directory, self} = await openFixture("studio-supplies");
const world = "sp:WorldStudioLab", dimension = "minecraft:overworld", player = "WorldStudio";
const request = "give me 3 oak planks, 2 torches and a lantern.";
const expected = {"minecraft:oak_planks":3, "minecraft:torch":2, "minecraft:lantern":1};
const report = {case:"studio-supplies", world, platform:"Fabric 26.3", phase:"setup", turns:[]};
const inventory = () => client.tool("get_inventory");
const state = async () => JSON.parse(await readFile(join(local, "chat-loop/state.json"), "utf8"));
const journal = ({history, active, pending}) => ({history, active, pending});
const target = stack => Object.hasOwn(expected, stack.id);
const held = inv => [...inv.hotbar, ...inv.main];
const feet = {x:Math.floor(self.x), y:Math.floor(self.y), z:Math.floor(self.z)};
let baseline, originalJournal, originalBlocks, attempted = false;

async function blocks() {
  const from = {x:feet.x-2, y:Math.max(-64,feet.y-2), z:feet.z-2};
  const to = {x:feet.x+2, y:Math.min(319,feet.y+2), z:feet.z+2};
  const data = await client.tool("get_blocks_region", {from, to, dimension, includeAir:true, includeState:true});
  assert.equal(data.dimension, dimension);
  assert.equal(data.truncated, false);
  assert.equal(data.blocks.length, 25 * (to.y - from.y + 1), "Local block sample must be loaded");
  return data.blocks.map(b => [b.x,b.y,b.z,b.state]);
}

async function chat(phase, body, accept) {
  report.phase = phase;
  const message = "@studio " + body;
  const event = {phase, message};
  report.turns.push(event);
  event.reply = await logReply(local, async () => {
    if (phase !== "setup") attempted = true;
    const sent = await client.tool("send_chat", {message});
    assert.ok(sent.sent && !sent.asCommand, "The request must travel through normal player chat");
  }, line => {
    if (!line.startsWith("[AI] ")) return false;
    const reply = line.slice(5);
    if (/^(Working|Thinking|Planning|Previewing|Surveying|Designing|Applying)\b/i.test(reply)) {
      assert.notEqual(phase, "setup", "Finish the listener's active request before testing");
      return false;
    }
    return true;
  });
  if (accept) assert.match(event.reply.slice(5), accept, phase + " did not complete");
  return event;
}

async function unchanged(phase) {
  assert.deepEqual(journal(await state()), originalJournal, phase + " changed the block journal");
  assert.deepEqual(await blocks(), originalBlocks, phase + " changed blocks around the player");
}

async function cleanup() {
  const screen = await client.tool("get_screen");
  const status = await client.tool("get_status");
  const current = await client.tool("get_self");
  assert.ok(screen.inWorld && screen.lastWorldId===world && screen.screen==="none" && !screen.paused);
  assert.ok(status.integratedServer && status.playerCount===1 && !status.aiPaused);
  assert.equal(current.dimension, dimension);
  assert.equal(current.gameMode, "creative");
  const removed = {};
  for (const stack of held(await inventory()).filter(target)) {
    const {id, count, slot} = stack;
    assert.ok(Number.isInteger(slot) && slot>=0 && slot<36 && !held(baseline).some(item => item.slot===slot),
      "Cleanup requires a slot empty at baseline");
    removed[id] = (removed[id] ?? 0) + count;
    assert.ok(Number.isInteger(count) && count>0 && removed[id]<=expected[id], "Unexpected stack quantity during cleanup");
    const nbt = `Inventory[{Slot:${slot}b,id:"${id}",count:${count}}]`;
    const slotName = slot<9 ? `hotbar.${slot}` : `inventory.${slot-9}`;
    await command(client, `execute if data entity ${player} ${nbt} unless data entity ${player} ${nbt}.components run item replace entity ${player} ${slotName} with minecraft:air`);
  }
  assert.deepEqual(await inventory(), baseline, "The original inventory must be restored exactly");
  report.removed = removed;
}

try {
  baseline = await inventory();
  assert.ok(held(baseline).length<=33, "Reserve at least three empty player inventory slots");
  assert.ok(![...held(baseline), ...baseline.armor, baseline.offhand].some(target),
    "Start without oak planks, torches or lanterns so cleanup only removes fixture items");
  originalJournal = journal(await state());
  assert.ok(Array.isArray(originalJournal.history) && !originalJournal.active && !originalJournal.pending);
  originalBlocks = await blocks();
  await command(client, "data get entity " + player + " Inventory");
  await chat("setup", "status", /^Studio ready\. Provider:/);

  await chat("grant", "Hey, " + request, /^Added to your inventory\b/i);
  const granted = await inventory();
  const additions = {};
  for (const stack of held(granted).filter(target)) additions[stack.id] = (additions[stack.id] ?? 0) + stack.count;
  assert.deepEqual(additions, expected, "Grant exact requested quantities in hotbar or main inventory");
  assert.deepEqual({...granted, hotbar:granted.hotbar.filter(s => !target(s)), main:granted.main.filter(s => !target(s))},
    baseline, "Grant changed something outside the requested inventory stacks");
  report.additions = additions;
  await unchanged("Grant");

  for (const [phase, body, accept] of [
    ["preview", "preview " + request, /^Supply preview\b/i],
    ["look", "look " + request],
    ["negation", "Don't " + request]
  ]) {
    const event = await chat(phase, body, accept);
    if (!accept) assert.doesNotMatch(event.reply.slice(5), /^(Added to your inventory|One request is active)\b/i);
    assert.deepEqual(await inventory(), granted, phase + " changed the inventory");
    await unchanged(phase);
  }
} catch (error) {
  report.failure = String(error);
  throw error;
} finally {
  report.lastPhase = report.phase;
  try {
    if (attempted) await cleanup();
  } catch (error) {
    report.cleanupFailure = String(error);
    if (!report.failure) throw error;
  } finally {
    report.phase = report.failure || report.cleanupFailure ? "failed" : "passed";
    try { await receipt(directory, report); }
    finally { await client.close(); }
  }
}
