// Run only against a fresh disposable 1.21.1 NeoForge TypedCheck fixture.
// Records test player context under ROOT and never contacts a model provider.
import {appendFile, mkdir, writeFile} from "node:fs/promises";
import {join, resolve} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";

const turns = new Map([
  ["what is this", "identify"],
  ["what am I holding", "identify"],
  ["how do I make that block", "recipe"],
  ["give me another stack of what I am holding", "give"],
  ["give me 3 of these", "give"]
]);
const rootArg = process.argv[2];
if (!rootArg) throw Error("Usage: node experiments/pack-context/host.mjs ROOT");
const root = resolve(rootArg);
const receipt = join(root, "player-context.jsonl");
process.env.BRINE_HISTORY_DIR = join(root, "history");
process.env.BRINE_VOICE_STATE = join(root, "voice-state");
const voice = join(process.env.BRINE_VOICE_STATE, "typed");
await mkdir(voice, {recursive: true});
await writeFile(join(voice, "voice.json"), JSON.stringify({voice: false, key: "F8"}), {flag: "wx"});
await writeFile(receipt, "", {flag: "wx"});
const {watch} = await import("../../scripts/pack-voice.mjs");
const stop = new AbortController();
for (const event of ["SIGINT", "SIGTERM"]) process.on(event, () => stop.abort());

function promptField(lines, label) {
  const line = lines.find(value => value.startsWith(label));
  return line ? JSON.parse(line.slice(label.length)) : null;
}

await watch({typed: join(root, "game")}, stop.signal, () => ({
  async turn({prompt, isolated, onRetry, signal}) {
    const lines = prompt.split("\n");
    const request = promptField(lines, "Player request (data): ");
    const player = promptField(lines, "Player state (data): ");
    await appendFile(receipt, JSON.stringify({request, player, isolated}) + "\n");
    const intent = turns.get(request);
    if (!intent) throw Error("Unexpected fixture request");
    if (request === "what is this") {
      await onRetry({retryAt: Date.now() + 6000, attempt: 1});
      await sleep(3500, undefined, {signal});
    }
    return {intent, request, message: "", items: []};
  },
  async close() {}
}));
