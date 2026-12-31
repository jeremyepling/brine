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

test("Atlas follow-ups use empty inferred fields and a message-only answer, never actions",async()=>{
  const calls=[];
  const campaign={valid:async()=>true,remember:x=>calls.push(x),atlas:{
    tools:[{name:"compare_inventory",description:"Compare visible items"}],
    context:()=>({current:{quest:{code:"06D"}}}),
    call:async(name,args)=>{
      assert.equal(name,"compare_inventory");
      assert.deepEqual(args,{});
      return {data:{missing:88},memory:{code:"06D"}};
    }
  }};
  const agent={turn:async({prompt,schema})=>{
    if(schema.properties.intent){
      assert.ok(schema.properties.intent.enum.includes("compare_inventory"));
      assert.match(prompt,/06D/);
      return {intent:"compare_inventory",campaignArgs:{quest:""}};
    }
    assert.deepEqual(Object.keys(schema.properties),["message"]);
    assert.match(prompt,/missing.*88/);
    return {message:"88 more",intent:"give",items:[{itemId:"bad:id",count:88}]};
  }};
  const reply=await answer("How many more?",true,agent,AbortSignal.timeout(1000),assert.fail,{campaign});
  assert.deepEqual(reply,{message:"88 more"});
  assert.deepEqual(calls,[{code:"06D"}]);
});
test("a question cannot authorize project edits and a stale result never becomes focus",async()=>{
  let writes=0;
  const campaign={valid:async()=>false,remember:assert.fail,atlas:{
    tools:[{name:"clear_active_project"},{name:"get_building"}],context:()=>({}),
    call:async name=>{
      if(name==="clear_active_project")writes++;
      return {data:{id:1},memory:{building:1}};
    }
  }};
  const ask=(text,intent)=>answer(text,false,{turn:async()=>({intent,message:"Old answer"})},
    AbortSignal.timeout(1000),assert.fail,{campaign});
  assert.match((await ask("Can I clear my project?","clear_active_project")).message,/Say/);
  assert.match((await ask("Clear my project","clear_active_project")).message,/session changed/);
  assert.match((await ask("How big is it?","get_building")).message,/session changed/);
  assert.equal(writes,0);
});

test("cancellation while rechecking the quest session stops a pending project write",async()=>{
  const controller=new AbortController();
  let writes=0;
  const campaign={valid:async()=>{controller.abort();return true;},remember:assert.fail,atlas:{
    tools:[{name:"clear_active_project"}],context:()=>({}),call:async()=>{writes++;return {data:{},reset:true};}
  }};
  await assert.rejects(answer("Clear my project",false,{turn:async()=>({intent:"clear_active_project"})},
    controller.signal,assert.fail,{campaign}),{name:"AbortError"});
  assert.equal(writes,0);
});
