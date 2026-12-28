import assert from "node:assert/strict";
import {mkdtemp,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
import {StudioSession} from "./studio-session.mjs";
import {createPlanner} from "./studio-planner.mjs";

// Signed-in, opt-in test. Uses a fresh private session and never opens Minecraft.
const directory=await mkdtemp(join(tmpdir(),"worldstudio-session-check-"));
const token="Cairn-"+randomBytes(4).toString("hex");
const file=join(directory,"agent-session.json");
const context=request=>({request,site:{hit:null,selected:null,markers:[]},towers:{},recent:[]});
const opts={directory,world:"runtime-test",player:"test"};
let planner=createPlanner(opts);
try {
  const scope={world:opts.world,player:opts.player,dimension:"minecraft:overworld"};
  const log=new StudioSession(directory,scope);
  const reminder="Remember the exact project nickname "+token+". This is only a conversation.";
  const first=await planner.ask(context(reminder));
  log.record("user",reminder);
  log.record("assistant",first.message);
  assert.equal(first.action,"answer");
  await assert.rejects(readFile(file),{code:"ENOENT"});
  await planner.close();
  planner=createPlanner(opts);
  const second=await planner.ask({...context("What exact nickname did I ask you to remember last turn?"),recent:new StudioSession(directory,scope).recent});
  assert.equal(second.action,"answer");
  assert.ok(second.message.includes(token),"Previous turn was not recalled.");
  await assert.rejects(readFile(file),{code:"ENOENT"});
  const survey=await planner.survey("Just inspect this roof; do not paint it.");
  assert.equal(survey.action,"inspect");
  await assert.rejects(readFile(file),{code:"ENOENT"});
  const stop=new AbortController();
  await assert.rejects(planner.ask(context("What makes a tower visually interesting?"),stop.signal,label=>{
    if(label==="Thinking with Codex")setTimeout(()=>stop.abort(),500);
  }),e=>e.name==="AbortError");
  const resumed=await planner.ask(context("Repeat the exact nickname from before."));
  assert.ok(resumed.message.includes(token));
  const square=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAb0lEQVR4nO3PAQkAAAyEwO9feoshgnABdLep8QUNyPEFDcjxBQ3I8QUNyPEFDcjxBQ3I8QUNyPEFDcjxBQ3I8QUNyPEFDcjxBQ3I8QUNyPEFDcjxBQ3I8QUNyPEFDcjxBQ3I8QUNyPEFDcjxBQ3IPanc8OLDQitxAAAAAElFTkSuQmCC","base64");
  const visual=await planner.ask({...context("What is the dominant solid color of this image?"),observeOnly:true},undefined,undefined,square);
  assert.equal(visual.action,"answer");
  assert.match(visual.message,/\bred\b/i);
  const grant=await planner.ask(context("Hey, give me three oak planks, two torches and a lantern."));
  assert.equal(grant.action,"supplies");
  assert.deepEqual(Object.fromEntries(grant.items.map(s=>[s.itemId.replace(/^minecraft:/,""),s.count])),
    {oak_planks:3,torch:2,lantern:1});
  assert.equal(grant.items.length,3);
  const question=await planner.ask(context("How can I ask you for those again? Don't give me items now."));
  assert.equal(question.action,"answer");
  assert.deepEqual(question.items,[]);
  const study=context("Build a warm limestone tower here. Use Block & Brush Subtle on the walls.");
  study.site.hit={id:"minecraft:grass_block",x:32,y:68,z:17};
  const finish=await planner.ask(study);
  assert.equal(finish.action,"new");
  assert.equal(finish.artPalette,"warm_limestone");
  assert.equal(finish.artTexture,"subtle");
  console.log(JSON.stringify({provider:planner.provider,subtleMasonry:true,translatedSupplies:true,refusedRepeat:true,inMemoryOnly:true,recalledAfterProcessRestart:true,
    surveyDecision:survey.action,interrupted:true,recalledAfterInterruption:true,identifiedImage:true}));
} finally {await planner.close();}
