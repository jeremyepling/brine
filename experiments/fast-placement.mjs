import assert from "node:assert/strict";
import {applyDesign, previewBridge, reverseDesign} from "../scripts/tower.mjs";
import {placeFresh} from "../scripts/worldedit.mjs";
import {air, command, compare, expected, logReply, openFixture, origin, receipt, shape, snapshot, worldKey} from "./bridge-fixture.mjs";

const {client, local, directory} = await openFixture("fast-placement");
const report = {case:"fast-placement", phase:"preflight", params:shape, events:[]};
const sentinel = "4,205,78";
const marker = "minecraft:gold_block";
const lantern = "minecraft:sea_lantern";
const manualPoint = worldKey(8, 2, 3);
const coords = manualPoint.replaceAll(",", " ");
const count = runs => runs.reduce((total, run) => total + run.top - run.y + 1, 0);

async function playerCommand(message, feedback) {
  return logReply(local, async () => {
    const result = await client.tool("send_chat", {message});
    assert.ok(result.sent && result.asCommand, `Could not send ${message}`);
  }, line => feedback.test(line), 12000);
}

const consolePlacement = {
  async tool(name, args) {
    assert.notEqual(name, "send_chat", "Fast placement must leave the player's WorldEdit session alone");
    if (name === "run_command" && /^\/{2,}paste\b/.test(args.command)) report.events.push("console paste");
    return client.tool(name, args);
  }
};

try {
  const baseline = await snapshot(client);
  assert.ok([...baseline.values()].every(id => id === air), "Use a fresh, loaded copy of the empty bridge plot");
  const laid = expected(baseline, shape);
  const cells = [...laid.values()].filter(id => id !== air).length;
  assert.ok(cells > 0 && laid.get(sentinel) === air && laid.get(manualPoint) !== air);
  report.volume = baseline.size;
  report.designCells = cells;

  // One distinguishable cell gives the player a live clipboard and a latest undo entry.
  report.phase = "seed player WorldEdit";
  await playerCommand(`//pos1 ${sentinel}`, /First position set to/i);
  await playerCommand(`//pos2 ${sentinel}`, /Second position set to/i);
  await playerCommand(`//set ${marker}`, /Operation completed \(1 blocks? affected\)/i);
  await playerCommand("//copy", /^1 blocks? affected\.?$/i);
  const seeded = new Map(baseline).set(sentinel, marker);
  compare(await snapshot(client), seeded, "player WorldEdit setup");

  report.phase = "preview";
  const plan = await previewBridge(client, origin, null, shape);
  assert.equal(plan.count, cells);
  assert.equal(plan.protectedCount, 0);
  compare(await snapshot(client), seeded, "read-only preview");

  report.phase = "fast placement";
  const before = [], verified = [];
  const result = await placeFresh(consolePlacement, plan, {
    local,
    onBeforeBatch(runs) {
      before.push(...runs);
      report.events.push("journal before paste");
    },
    onBatchVerified(runs) {
      verified.push(...runs);
      report.events.push("batch verified");
    }
  });
  compare(await snapshot(client), new Map(laid).set(sentinel, marker), "fast placement");
  assert.equal(result?.backend, "worldedit", "Fixture must exercise the WorldEdit backend");
  assert.equal(result.written, cells);
  assert.equal(result.verified, cells);
  assert.equal(result.skipped, 0);
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(before, result.applied);
  assert.deepEqual(verified, result.applied);
  assert.equal(count(verified), cells);
  assert.ok(report.events.length && report.events.length % 3 === 0);
  for (let i = 0; i < report.events.length; i += 3) {
    assert.deepEqual(report.events.slice(i, i + 3), ["journal before paste", "console paste", "batch verified"]);
  }

  report.phase = "guarded Studio undo";
  // Simulate a later hand edit inside the bridge, after all placement checks.
  await command(client, `execute if block ${coords} ${laid.get(manualPoint)} run setblock ${coords} ${lantern}`);
  const undo = await applyDesign(client, reverseDesign(result.applied));
  const keptLantern = new Map(baseline).set(manualPoint, lantern);
  const keptBoth = new Map(keptLantern).set(sentinel, marker);
  compare(await snapshot(client), keptBoth, "Studio undo with later lantern");
  assert.equal(undo.verified, cells - 1);
  assert.equal(undo.skipped, 1);

  report.phase = "player undo history";
  await playerCommand("//undo", /Undid 1 available edits/i);
  compare(await snapshot(client), keptLantern, "player undo should remove only its original marker");

  report.phase = "player clipboard";
  await playerCommand("//paste -a -o", /has been pasted/i);
  compare(await snapshot(client), keptBoth, "player clipboard should still contain its original marker");

  report.phase = "cleanup";
  await playerCommand("//undo", /Undid 1 available edits/i);
  compare(await snapshot(client), keptLantern, "player undo of clipboard probe");
  await command(client, `execute if block ${coords} ${lantern} run setblock ${coords} ${air}`);
  compare(await snapshot(client), baseline, "fixture cleanup");
  report.phase = "pass";
} catch (error) {
  report.error = String(error);
  throw error;
} finally {
  await client.close();
  await receipt(directory, report);
}
