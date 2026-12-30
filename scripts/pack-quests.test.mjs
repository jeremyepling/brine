import test from "node:test";
import assert from "node:assert/strict";
import {answer,questContext} from "./pack-voice.mjs";

const state={pack:"riverside",world:"Riverside",session:"secret-local-id",player:"private-player",completed:["a"],started:["a"],pinned:["b"],viewed:"c",unclaimed:["a"]};
const guide={pack:"riverside",schemaVersion:1,buildings:[
  {id:1,name:"Central Ironworks",dimension:"minecraft:overworld",plotCenterXZ:[320,-500],waypointXYZ:[321,65,-502],footprint:[30,26]},
  {id:2,name:"Parts Shop",dimension:"minecraft:overworld",plotCenterXZ:[420,-500],waypointXYZ:[420,66,-500],footprint:[30,26]}
],quests:[
  {code:"01A",ftbId:"a",name:"Iron press",building:1},
  {code:"01B",ftbId:"b",name:"Cobblestone",building:1},
  {code:"02C",ftbId:"c",name:"Cogwheels on a belt",building:2,kit:"Shafts and Planks",machine:"Deployer"},
  {code:"01E",ftbId:"e",name:"Survey",building:1}
],shipments:[
  {quest:"02C",source:2,sourceName:"Parts Shop",destination:1,destinationName:"Central Ironworks",phase:"later",cargoText:"Cogwheels",transport:"Rail"}
]};

test("quest lookup keeps personal session details local, recognizes later exports and uses distinct plot and marker positions",()=>{
  const ctx=questContext(guide,state,"where do Cogwheels go?");
  assert.equal(ctx.quests[0].machine,"Deployer");
  assert.equal(ctx.routes[0].phase,"later");
  assert.deepEqual(ctx.progress,[1,4]);
  assert.deepEqual(ctx.unclaimed,["Iron press"]);
  assert.doesNotMatch(JSON.stringify(ctx),/private-player|secret-local-id/);
  const named=questContext(guide,state,"Where is Central Ironworks?");
  assert.deepEqual(named.buildings[0].plotCenterXZ,[320,-500]);
  assert.deepEqual(named.buildings[0].waypointXYZ,[321,65,-502]);
});
test("explicit, viewed, pinned, recently read and nearest unfinished quest take precedence in that order",()=>{
  const player={dimension:"minecraft:overworld",ground:{x:420,z:-505}};
  const find=(s,text="What quest here?",last)=>questContext(guide,s,text,player,last).quests[0].code;
  assert.equal(find(state,"What about 01A?"),"01A");
  assert.equal(find(state),"02C");
  const closed={...state,viewed:null};
  assert.equal(find(closed,undefined,"e"),"01B");
  const unpinned={...closed,pinned:[]};
  assert.equal(find(unpinned,undefined,"e"),"01E");
  assert.equal(find(unpinned),"02C");
  assert.equal(questContext(guide,state,"give me a torch"),undefined);
  assert.equal(questContext({...guide,schemaVersion:2},state,"next quest"),undefined);
});
test("an addressed question attaches only the bounded read-only campaign excerpt",async()=>{
  const agent={turn:async({prompt})=>{
    assert.match(prompt,/Campaign \(data\).*Shafts and Planks/);
    assert.doesNotMatch(prompt,/secret-local-id|private-player/);
    return {intent:"conversation",message:"Feed one Plank into the Deployer.",request:"",items:[]};
  }};
  const text="What do I need for this quest?";
  const result=await answer(text,false,agent,new AbortController().signal,()=>assert.fail("catalog"),{campaign:questContext(guide,state,text)});
  assert.deepEqual(result,{message:"Feed one Plank into the Deployer."});
});
