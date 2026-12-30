// Integration replay. Supply a Riverside v1 export, never a player's profile.
// --live uses the pack's Codex runtime with synthetic player state.
import {mkdtemp,mkdir,readFile,writeFile,rm,utimes} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
import {answer,campaignFor,createPackAgent,playerContext} from "./pack-voice.mjs";

const guide=JSON.parse(await readFile(process.argv[2],"utf8"));
assert.equal(guide.pack,"riverside");
const root=await mkdtemp(join(tmpdir(),"brine-campaign-"));
const live=process.argv.includes("--live");
const runtime=live?createPackAgent():null;
const h={context:{world:"Riverside"},session:"fixture-session"};
const state={world:"Riverside",player:"fixture-player",pack:"riverside",session:h.session,
  completed:[],started:[],pinned:[],unclaimed:[]};
const player=playerContext({inventory:[{id:"create:precision_mechanism",count:40}],hotbar:[]});
const dir=join(root,"brine","quests");
const memory={};
let failures=0;
async function snapshot() {
  await writeFile(join(dir,"state.json"),JSON.stringify(state));
}
async function ask(text,intent,args,check) {
  await snapshot();
  const campaign=await campaignFor(root,h,text,player,null,memory);
  assert.ok(campaign?.atlas,"Install Quest Atlas and Modpack Toolkit next to brine or set their roots");
  if (!check) assert.ok(await campaign.valid(),"Project guard replay requires a current session");
  let selection,facts;
  const agent={async turn(opts) {
    assert.doesNotMatch(opts.prompt,/fixture-player|fixture-session/);
    if (opts.schema.properties.intent) {
      selection=live?await runtime.turn(opts):{intent,campaignArgs:args};
      return selection;
    }
    facts=JSON.parse(opts.prompt.split("\nFacts: ")[1]);
    return live?runtime.turn(opts):{message:"Read only",items:[{itemId:"fake:item"}],intent:"give"};
  }};
  const trace={};
  const heartbeat=setInterval(()=>utimes(join(dir,"state.json"),new Date(),new Date()).catch(()=>{}),1500);
  const reply=await answer(text,true,agent,AbortSignal.timeout(90000),async()=>{throw Error("Unexpected registry request");},
    {player,campaign,trace,canControl:true}).finally(()=>clearInterval(heartbeat));
  assert.ok(!reply.action && !reply.items);
  const actual=live?reply.message:JSON.stringify(facts??reply.message);
  if (!check) assert.equal(trace.kind,intent,text);
  const ok=campaign.atlas.tools.some(t=>t.name===trace.kind) && (check?.test(actual)??true);
  if(!ok) failures++;
  console.log(JSON.stringify({text,tool:selection?.intent,args:selection?.campaignArgs,reply:reply.message,ok}));
}
async function map(text,site,allow=true) {
  await snapshot();
  const campaign=await campaignFor(root,h,text,player,null,memory);
  const agent=runtime??{turn:async()=>({intent:"quest_map"})};
  const heartbeat=setInterval(()=>utimes(join(dir,"state.json"),new Date(),new Date()).catch(()=>{}),1500);
  const reply=await answer(text,allow,agent,AbortSignal.timeout(45000),async()=>assert.fail("Unexpected registry request"),
    {player,campaign}).finally(()=>clearInterval(heartbeat));
  assert.equal(reply.items,undefined);
  assert.deepEqual(reply.action,site?{kind:"quest_map",value:String(site)}:undefined,text+" / "+reply.message);
  console.log(JSON.stringify({text,action:reply.action,ok:true}));
}
async function assertSavedProject(building,message) {
  const {atlas}=await campaignFor(root,h,"What's my saved project?",player,null,{});
  const {data}=await atlas.call("get_active_project",{});
  assert.equal(data.saved && data.building?.name,building,message);
}
try {
  await mkdir(dir,{recursive:true});
  const knowledge=join(root,"config","brine","knowledge");
  await mkdir(knowledge,{recursive:true});
  await writeFile(join(knowledge,"riverside.json"),JSON.stringify(guide));
  const hangar=guide.buildings.find(b=>b.id===15);
  await ask("I'm working on the Precision Mechanism Factory","set_active_project",{building:"Precision Mechanism Factory"},/Saved.*Precision/i);
  await ask("How big is it?","get_building_footprint",{},/40.{0,14}28|28.{0,14}40/i);
  await ask("What goes from 06 to 15?","get_shipping_routes",{building:"06",destination:"15"},/128/);
  await ask("Where do those go?","get_shipping_routes",{},/Airship Hangar/i);
  await ask("How many do I still need?","compare_inventory",{},/\b88\b/);
  await ask("Can I finish this with what I have?","compare_inventory",{},/\b88\b|\bshort\b|not enough|can't|cannot|\bno\b/i);
  player.inventory[0].count=52;
  await ask("And now, how many more?","compare_inventory",{},/\b76\b/);
  await ask("What about the Airship Hangar, where is it?","get_building",{building:hangar.name},new RegExp(String(hangar.waypointXYZ[0])));
  await ask("How big is that one?","get_building_footprint",{},new RegExp(hangar.footprint.join(".{0,14}")));
  h.session=state.session="fixture-restart";
  await ask("What's my saved project?","get_active_project",{},/Precision Mechanism Factory/i);
  if (!live) {
    const project="Precision Mechanism Factory";
    const args={building:hangar.name};
    await assertSavedProject(project,"Initial project must be persisted before the guard replay");
    for (const text of ["I’m working on the Airship Hangar, but don’t save it.", "Remember the Airship Hangar?"]) {
      await ask(text,"set_active_project",args);
      await assertSavedProject(project,`Saved project changed after ${JSON.stringify(text)}`);
    }
    await ask("I'm working on the Airship Hangar","set_active_project",args,/Saved.*Airship Hangar/i);
    await assertSavedProject(hangar.name,"Explicitly saving the same building must succeed");
  }
  await ask("Clear my project","clear_active_project",{},/cleared/i);
  state.started=[guide.quests.find(q=>q.code==="01A").ftbId];
  player.inventory=[{id:"minecraft:iron_ingot",count:3}];
  await map("Give me a map to that location");
  await ask("What is my next quest?","recommend_next_quest",{},/01A|First shift|Central Ironworks/i);
  await map("Can you give me a map with that location?",1);
  await map("Give me a map to the location for the first quest.",1);
  if(!live){
    await map("Get me a marked map of the Airship Hangar",15);
    await map("Give me a map to that location",15);
    await map("Give me a map for my current quest",15);
    await map("Give me a map to quest 01A",1);
    await map("Give me a map to First shift at the press",1);
    await map("Give me a map to quest First shift at the press",1);
    await map("Give me a map to Depot's first Iron delivery",3);
    await map("Give me a map to Depot\u2019s first Iron delivery",3);
    await map("Give me a map for building 15",15);
    await map("Give me a map to the first quest",undefined,false);
    await map("Give me a map to a nonexistent site");
    await map("Give me a map with that location and two apples");
    h.session=state.session="different-session";
    await map("Give me a map to that location");
  }
  await ask("Which quest did I start?","get_current_quest",{},/01A|First shift/i);
  await map("Give me a map showing that quest",1);
  await ask("How many more iron ingots do I need for the kit?","compare_inventory",{},/\b5\b|\bfive\b/i);
  await ask("What's the machine for this quest?","get_production_process",{},/mechanical[_ ]press/i);
  await snapshot();
  assert.equal(await campaignFor(root,{...h,session:"wrong"},"How big is it?",player,null,memory),undefined);
  assert.equal(await campaignFor(root,{...h,context:{world:"Other"}},"How big is it?",player,null,memory),undefined);
  assert.equal(failures,0);
} finally {
  await runtime?.close();
  await rm(root,{force:true,recursive:true});
}
