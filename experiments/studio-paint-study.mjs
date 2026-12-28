import assert from "node:assert/strict";
import {readFile, stat} from "node:fs/promises";
import {join} from "node:path";
import {compare, logReply, openFixture, receipt, snapshot} from "./bridge-fixture.mjs";

// Run with the feature listener active in a copied Fabric 26.3 lab and the
// bridge test plot loaded. The editable bridge sequence lives in curved-bridge.mjs.
const {client, local, directory} = await openFixture("studio-paint-study");
const report = {case:"studio-paint-study", phase:"status", turns:[]};
const state = async () => JSON.parse(await readFile(join(local, "chat-loop/state.json"), "utf8"));
const journal = ({history, active, pending, lastUncertain}) => ({history, active, pending, lastUncertain});
const agentSessionPath = join(local, "chat-loop/agent-session.json");

function discussesGoldContrast(reply) {
  const gold = /\bgold(?:_block| block)?\b/i;
  const accent = /\b(?:accents?|contrasts?|highlights?|focal (?:point|detail)|stand(?:s|ing)? out)\b/i;
  const comparison = /\b(?:brighter|lighter|warmer|more saturated|higher (?:lightness|value))\b/i;
  const limitedUse = /\b(?:reserv(?:e|ed)|sparingly|limit(?:ed)?|keystones?|emblems?|inlays?|trim)\b/i;
  const sentences = reply.split(/[.!?]\s+/);
  return sentences.some((sentence, index) => {
    if (!gold.test(sentence)) return false;
    const next = sentences[index + 1] ?? "";
    const detail = /^(?:(?:use|reserve|save|keep|limit) it\b|it\b)/i.test(next) ? `${sentence} ${next}` : sentence;
    return accent.test(detail) || (comparison.test(sentence) && limitedUse.test(detail));
  });
}

async function hasAgentSession() {
  try {
    await stat(agentSessionPath);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

async function chat(body, timeout) {
  const turn = {message:`@studio ${body}`};
  report.turns.push(turn);
  turn.reply = await logReply(local, async () => {
    const sent = await client.tool("send_chat", {message:turn.message});
    assert.ok(sent.sent && !sent.asCommand, "Expected addressed player chat");
  }, line => {
    if (!line.startsWith("[AI] ")) return false;
    if (/^\[AI\] (?:Working with|Thinking|Planning|Surveying|Designing)\b/i.test(line)) return false;
    return true;
  }, timeout);
  return turn.reply.slice(5);
}

try {
  const hadAgentSession = await hasAgentSession();
  assert.match(await chat("status", 15000), /^Studio ready\. Provider: codex\./i,
    "Start the feature listener with a signed-in Codex session");
  const original = journal(await state());
  assert.ok(!original.active && !original.pending && !original.history.at(-1)?.partial,
    "Complete any earlier edit before starting the study");
  const blocks = await snapshot(client);
  report.volume = blocks.size;

  report.phase = "palette reply";
  const reply = await chat("palette stone bricks, stone, gold block", 120000);
  assert.match(reply, /^Paintbrush study \(loaded atlas\)\./i);
  assert.ok(discussesGoldContrast(reply), `Explain how gold contrasts or serves as a focal detail. Received: ${reply}`);

  report.phase = "read-only verification";
  assert.deepEqual(journal(await state()), original, "The study changed the build journal");
  compare(await snapshot(client), blocks, "palette study read-only plot");
  if (!hadAgentSession) {
    assert.equal(await hasAgentSession(), false, "The palette study created a persisted Codex session");
    report.agentSessionAbsent = true;
  }
  report.phase = "pass";
} catch (error) {
  report.error = String(error);
  throw error;
} finally {
  await client.close();
  await receipt(directory, report);
}
