import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {mkdir,mkdtemp,rm,writeFile} from "node:fs/promises";
import {answer,post} from "./pack-voice.mjs";

const ask=(text,canControl=true,lookup,canGive=true)=>answer(text,canGive,null,undefined,lookup,{canControl});
const phrases=[
  ["hey brine, take me home","travel","home"],["BRINE, where am I?","position",""],
  ["@brine take me back","back",""],["Hi, Brine: give me 30 levels","experience","30","levels"],
  ["Mark this as my base","mark","base"],["set my home here","mark","home"],
  ["remember this spot as the falls","mark","the falls"],
  ["list my saved locations","places",""],["forget waypoint base","forget","base"],
  ["What biome am I in?","position",""],["Where am I?","position",""],
  ["Take me back to my base","travel","base"],["take me home","travel","home"],
  ["Go back","back",""],["where's the nearest village?","locate","village"],
  ["find the closest pillager outpost","locate","outpost"],["locate ancient city","locate","ancient_city"],
  ["give me night vision for ten minutes","effect","night_vision","600"],
  ["give me speed","effect","speed","60"],["give me haste for an hour","effect","haste","3600"],
  ["give me fire resistance for 30 seconds","effect","fire_resistance","30"],
  ["turn off night vision","clearEffect","night_vision"],["clear the speed effect","clearEffect","speed"],
  ["Give me thirty levels","experience","30","levels"],["give me 12 XP","experience","12","points"],
  ["add twenty-five experience levels","experience","25","levels"],["give me 10000 experience points","experience","10000","points"]
];

test("direct requests resolve without a model, with only local place metadata available without commands",async()=>{
  for(const [text,kind,value,rule] of phrases){
    const action={kind,value,...(rule?{rule}:{})};
    assert.deepEqual((await ask(text)).action,action,text);
    const local=["position","mark","places","forget"].includes(kind);
    assert.deepEqual((await ask(text,false,null,false)).action,local?action:undefined,text);
  }
});
test("unavailable and out-of-bounds requests cannot add items or trigger commands",async()=>{
  for(const text of ["give me 0 levels","give me -1 XP","give me 101 levels","give me 10001 experience points",
    "give me 1.5 levels","give me speed for 61 minutes","give me speed for 0 seconds",
    "give me haste for two hours","give me speed for ten seconds and strength","tp @a","mark this as ../base",
    "go to home and change my mode","take me to 1,2,3","mark "+"a".repeat(41),"locate unknown"]){
    const r=await ask(text);
    assert.ok(r.message,text);
    assert.equal(r.action,undefined,text);
    assert.equal(r.items,undefined,text);
  }
});
test("a question or negated instruction never authorizes a player action",async()=>{
  const agent={turn:async()=>({message:"Advice",action:{kind:"travel",value:"home"},items:[]})};
  for(const text of ["How do I go back?","don't take me home","don't give me XP","can you explain how to repair my armor?",
    "repair my entire inventory","clear all effects","tell me about night vision"]){
    const r=await answer(text,true,agent,undefined,null,{canControl:true});
    assert.equal(r.action,undefined,text);
    assert.equal(r.items,undefined,text);
  }
});
test("repairs use current equipment identity and never silently target another slot",async()=>{
  const hand=randomUUID(),armor=randomUUID();
  for(const [text,value] of [["Repair everything I'm wearing","armor"],["repair my armor","armor"],
    ["fix what I'm holding","hand"],["repair my held item","hand"],["repair this","hand"]]){
    const r=await ask(text,true,async()=>({held:hand,armor}));
    assert.deepEqual(r.action,{kind:"repair",value,held:value==="armor"?armor:hand});
    for(const snapshot of [{held:"",armor:""},{held:"bad",armor:"bad"},null])
      assert.equal((await ask(text,true,async()=>snapshot)).action,undefined);
    assert.equal((await ask(text,false)).action,undefined);
    assert.equal((await ask(text,true,null,false)).action,undefined);
  }
});
test("outgoing actions recheck permissions and session, including queries",async t=>{
  const root=await mkdtemp(join(tmpdir(),"studio-player-"));
  t.after(()=>rm(root,{force:true,recursive:true}));
  const dir=join(root,"worldstudio");
  await mkdir(dir);
  const h={session:randomUUID(),pid:823,ready:true,time:Date.now(),creative:false,canGive:false,canControl:false};
  const beat=changes=>writeFile(join(dir,"heartbeat.json"),JSON.stringify({...h,...changes}));
  await beat({});
  assert.equal(await post(root,h,await ask("take me home")),false);
  await beat({canControl:true});
  assert.equal(await post(root,h,await ask("repair this",true,async()=>({held:randomUUID()}))),false);
  await beat({session:randomUUID()});
  assert.equal(await post(root,h,await ask("where am I")),false);
  await beat({});
  assert.equal(await post(root,h,await ask("where am I")),true);
});

test("brine keeps lowercase identity and addresses ordinary item and world requests",async()=>{
  assert.match((await ask("Hey brine, what's your name?")).message,/I'm brine/);
  assert.match((await ask("@BRINE")).message,/take me to base/);
  assert.equal((await ask("brine, stop the rain")).action.value,"clear");
  const stone={itemId:"minecraft:stone",name:"Stone",maxStack:64,mod:"Minecraft"};
  const result=await ask("hey, brine, give me four stone",true,async()=>[stone]);
  assert.equal(result.items[0].count,4);
});
