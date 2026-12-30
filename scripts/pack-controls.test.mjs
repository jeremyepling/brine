import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {mkdir,mkdtemp,writeFile,rm,readFile} from "node:fs/promises";
import {answer,control,readTyped,post} from "./pack-voice.mjs";
import {setTimeout as delay} from "node:timers/promises";

const cases=[
  ["Hey, I don’t want it to be raining.","weather","clear"],
  ["Clear the weather","weather","clear"],["make it rain","weather","rain"],
  ["weather thunder","weather","thunder"],["stop the rain","weather","clear"],
  ["Can you set the time of day to noon?","time","noon"],["make it midnight","time","midnight"],
  ["change it to sunrise","time","sunrise"],["/time set 6000","time","6000"],
  ["Switch me to creative mode","gamemode","creative"],["change my game mode to survival","gamemode","survival"],
  ["put me in spectator","gamemode","spectator"],["switch back to adventure","gamemode","adventure"],
  ["set the difficulty to normal","difficulty","normal"],
  ["I want to change my mode to survival","gamemode","survival"],
  ["stop the weather cycle","gamerule","false","doWeatherCycle"],
  ["set random tick speed to three","gamerule","3","randomTickSpeed"],
  ["set sleeping percentage to twenty-five","gamerule","25","playersSleepingPercentage"],
  ["turn off fire tick","gamerule","false","doFireTick"],
  ["disable fire spread","gamerule","false","doFireTick"],
  ["change fire tick to on","gamerule","true","doFireTick"],
  ["turn keep inventory on","gamerule","true","keepInventory"],
  ["freeze time","gamerule","false","doDaylightCycle"],["resume weather","gamerule","true","doWeatherCycle"],
  ["disable mob griefing","gamerule","false","mobGriefing"],
  ["set players sleeping percentage to 30%","gamerule","30","playersSleepingPercentage"],
  ["set random tick speed to 3","gamerule","3","randomTickSpeed"],
  ["/gamerule doMobSpawning false","gamerule","false","doMobSpawning"]
];
test("common world controls are local, bounded and usable in spectator",async()=>{
  for(const [text,kind,value,rule] of cases){
    const expected={kind,value,...(rule?{rule}:{})};
    assert.deepEqual((await answer(text,false,null,null,null,{canControl:true})).action,expected,text);
    assert.equal((await answer(text,true,null)).action,undefined,text);
  }
});
test("explanations, negatives, other players and out-of-range values never become commands",async()=>{
  for(const text of ["don't change my game mode to survival","how do I disable fire spread?",
    "If I switch to creative","/gamemode creative @a","switch Steve to survival","change time to 24000",
    "enable op","give me weather advice","set random tick speed to 101","set spawn radius to -5",
    "turn off fire tick and kill me","/weather clear; op me","/clear","/kill @e","/stop","/execute as @a run time set day"]){
    assert.equal(control(text)?.action,undefined,text);
    const fake={turn:async()=>({message:"Advice",action:{kind:"weather",value:"rain"},items:[]})};
    const reply=await answer(text,true,fake,null,null,{canControl:true});
    assert.equal(reply.action,undefined,text);
    assert.equal(reply.items,undefined,text);
  }
});
const snapshot={
  held:randomUUID(),heldName:"Diamond Pickaxe",
  items:[{itemId:"minecraft:diamond_pickaxe",name:"Diamond Pickaxe",mod:"Minecraft",maxStack:1}],
  enchantments:[{id:"minecraft:efficiency",name:"Efficiency",maxLevel:5},
    {id:"minecraft:mending",name:"Mending",maxLevel:1},{id:"example:vivid",name:"Vivid Spark",maxLevel:3}]
};
const ask=(text,live=snapshot)=>answer(text,true,null,undefined,async()=>live,{canControl:true});
const efficiency={id:"minecraft:efficiency",level:5},mending={id:"minecraft:mending",level:1};
test("enchanted grants use the live registry, support level words and never fall back to plain grants",async()=>{
  const r=await ask("Give me two diamond pickaxes with Efficiency five and Mending.");
  assert.deepEqual(r.items,Array(2).fill({itemId:"minecraft:diamond_pickaxe",count:1,maxStack:1,enchants:[efficiency,mending]}));
  for(const suffix of ["unknown","Efficiency 6","Efficiency 0","Efficiency V and efficiency three","Mending and missing"])
    assert.equal((await ask("Give me a diamond pickaxe with "+suffix)).items,undefined);
  const one=await ask("Give me a diamond pickaxe enchanted with Vivid Spark max");
  assert.equal(one.items[0].enchants[0].level,3);
  assert.equal((await ask("Give me a diamond pickaxe with Mending",{...snapshot,enchantments:[]})).items,undefined);
});
test("held edits bind the exact hand, handle ambiguity and reject an unexpected item",async()=>{
  for(const text of ["Enchant my pickaxe with Efficiency V","Add Efficiency level 5 to this","/enchant @s minecraft:efficiency 5","put efficiency five on my held item"]){
    assert.deepEqual((await ask(text)).action,{kind:"enchant",value:"",held:snapshot.held,enchants:[efficiency]},text);
    assert.equal((await ask(text,{...snapshot,held:""})).action,undefined);
  }
  assert.equal((await ask("Add Mending to my sword")).action,undefined);
  const other={id:"other:repair",name:"Mending",maxLevel:2};
  const two={...snapshot,enchantments:[...snapshot.enchantments,other]};
  assert.match((await ask("Add Mending to this",two)).message,/other:repair/);
  assert.deepEqual((await ask("Add other:repair II to this",two)).action.enchants,[{id:other.id,level:2}]);
  assert.equal((await answer("Enchant this with Mending",false,null)).action,undefined);
});
test("command discovery is read-only and paginated",async()=>{
  const inventory=async()=>Array.from({length:20},(_,i)=>"cmd"+i);
  const reply=await answer("list commands two",false,null,null,null,{inventory});
  assert.match(reply.message,/2\/2.*cmd14/);
  assert.equal(reply.action,undefined);
  assert.match((await ask("list game rules")).message,/doFireTick/);
});

test("typed requests are claimed once and scoped to the current game",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"brine-controls-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const folder=join(dir,"brine");
  await mkdir(folder);
  const h={pid:123,session:randomUUID(),ready:true,time:Date.now(),canGive:true,creative:false,canControl:false};
  const request={session:h.session,id:randomUUID(),time:Date.now(),text:"change the time to noon"};
  const seen=new Set();
  const send=async data=>{
    await writeFile(join(folder,"text-request.json"),JSON.stringify({...request,...data}));
    return readTyped(dir,h,seen);
  };
  for(const changes of [{session:randomUUID()},{time:0},{time:Date.now()+8000},{text:"a\nb"}])
    assert.equal(await send(changes),undefined);
  assert.equal(await send({}),request.text);
  assert.equal(await send({}),undefined);
  await writeFile(join(folder,"heartbeat.json"),JSON.stringify(h));
  assert.equal(await post(dir,h,control(request.text)),false);
  await writeFile(join(dir,"heartbeat.json"),JSON.stringify({...h,canControl:true}));
  assert.equal(await post(dir,h,control(request.text),AbortSignal.abort()),false);
  await assert.rejects(readFile(join(dir,"reply.json")),{code:"ENOENT"});
});

test("typed input works end-to-end through the local host with the microphone disabled",async t=>{
  const root=await mkdtemp(join(tmpdir(),"brine-typed-")),dir=join(root,"brine");
  const priorHistory=process.env.BRINE_HISTORY_DIR;
  process.env.BRINE_HISTORY_DIR=join(root,"history");
  const state=join(root,"state"),prev=process.env.BRINE_VOICE_STATE;
  const abort=new AbortController();
  let running;
  t.after(async()=>{
    abort.abort();
    await running;
    if(priorHistory===undefined)delete process.env.BRINE_HISTORY_DIR;
    else process.env.BRINE_HISTORY_DIR=priorHistory;
    if(prev===undefined)delete process.env.BRINE_VOICE_STATE;
    else process.env.BRINE_VOICE_STATE=prev;
    await rm(root,{force:true,recursive:true});
  });
  await mkdir(dir);
  await mkdir(join(state,"test"),{recursive:true});
  await writeFile(join(state,"test","voice.json"),JSON.stringify({voice:false,spoken:false}));
  process.env.BRINE_VOICE_STATE=state;
  const {watch}=await import("./pack-voice.mjs?typed");
  const session=randomUUID();
  const beat=()=>writeFile(join(dir,"heartbeat.json"),JSON.stringify({
    session,pid:123,time:Date.now(),creative:false,ready:true,canGive:false,canControl:true}));
  await beat();
  const receive=async()=>{
    const file=join(dir,"reply.json");
    for(let i=0;i<100;i++){
      const data=await readFile(file,"utf8").catch(()=>null);
      if(data){await rm(file);return JSON.parse(data);}
      await delay(30);
    }
    assert.fail("No host response");
  };
  let calls=0;
  running=watch({test:root},abort.signal,()=>({
    async turn(){calls++;return {intent:"weather",request:"clear the rain"};},
    async close(){}
  }));
  assert.equal((await receive()).session,session);
  await beat();
  const id=randomUUID();
  await writeFile(join(dir,"text-request.json"),JSON.stringify({session,id,time:Date.now(),text:"clear the weather"}));
  const reply=await receive();
  assert.deepEqual(reply.action,{kind:"weather",value:"clear"});
  assert.equal(reply.journalId,id);
  await beat();
  await writeFile(join(dir,"text-request.json"),JSON.stringify({session,id:randomUUID(),time:Date.now(),text:"that was wrong"}));
  assert.match((await receive()).message,/Feedback saved/);
  const {readHistory}=await import("./brine-history.mjs");
  const {rows}=await readHistory(process.env.BRINE_HISTORY_DIR);
  assert.equal(rows.length,1);
  assert.equal(calls,1);
  assert.equal(rows[0].decision.route,"codex");
  assert.equal(rows[0].decision.kind,"weather");
  assert.equal(rows[0].feedback,"wrong");
  assert.equal(rows[0].status,"unconfirmed");
});
