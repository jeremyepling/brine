import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {answer,commandCatalog,playerContext,createPackAgent} from "./pack-voice.mjs";

const held=randomUUID();
const registry={held,heldName:"Diamond Chestplate",items:[
  {name:"Diamond Pickaxe",itemId:"minecraft:diamond_pickaxe",mod:"Minecraft",maxStack:1},
  {name:"Ender Pearl",itemId:"minecraft:ender_pearl",mod:"Minecraft",maxStack:16}],
  enchantments:[{id:"minecraft:fire_protection",name:"Fire Protection",maxLevel:4}]};

async function ask(text,intent,request,items=[],allowed=true){
  const trace={};
  let calls=0;
  const agent={turn:async ({prompt,schema})=>{
    assert.equal(++calls,1);
    assert.deepEqual(schema.properties.intent.enum,commandCatalog.map(c=>c.intent));
    assert.doesNotMatch(prompt,/Diamond Chestplate|minecraft:diamond_pickaxe/);
    return {message:"clarify",intent,request,items};
  }};
  const reply=await answer(text,allowed,agent,new AbortController().signal,async()=>registry,{canControl:allowed,trace});
  return {...reply,trace,calls};
}

test("catalog gives Codex examples and permission requirements for all local action families",()=>{
  assert.equal(new Set(commandCatalog.map(c=>c.intent)).size,commandCatalog.length);
  for(const entry of commandCatalog){
    assert.ok(entry.description && entry.requires);
    if(!["clarify","conversation"].includes(entry.intent))assert.ok(entry.example);
  }
});
test("Codex can repair multiple spelling errors or clarify a paraphrase without a second model call",async()=>{
  const mode=await ask("switch my gamemdoe to creatvie","gamemode","switch my gamemode to creative");
  assert.equal(mode.trace.route,"codex");
  assert.deepEqual(mode.action,{kind:"gamemode",value:"creative"});
  const grant=await ask("give me a diamnod pikcaxe","give","give me a diamond pickaxe");
  assert.equal(grant.calls,1);
  assert.equal(grant.items[0].itemId,"minecraft:diamond_pickaxe");
  const enchant=await ask("enchant with firre protecion 3","enchant","enchant with fire protection 3");
  assert.equal(enchant.action.held,held);
  assert.deepEqual(enchant.action.enchants,[{id:"minecraft:fire_protection",level:3}]);
  assert.equal((await ask("would you get rid of this downpour?","weather","clear the weather")).action.value,"clear");
  assert.equal((await ask("tell me my current coordinates","position","tell me my current coordinates")).action.kind,"position");
  assert.equal((await ask("clear the weather","weather","clear the weather")).calls,1);
});
test("provider suggestions cannot substitute quantities, actors, targets, levels or intent",async()=>{
  for(const args of [
    ["switch my gamemdoe to creatvie","gamemode","switch my gamemode to spectator"],
    ["give me a diamnod pikcaxe","give","give me 10 diamond pickaxes"],
    ["give me a diamnod pikcaxe","give","give me a diamond pickaxe",[],false],
    ["give me a diamnod pikcaxe","give","/give @a diamond_pickaxe 1"],
    ["enchant with firre protecion 3","enchant","enchant with fire protection 4"],
    ["would you get rid of this downpour?","time","clear the weather"],
    ["don't switch my gamemdoe to creatvie","gamemode","switch my gamemode to creative"],
    ["Disney Health","give","give me an apple"],["can you explain rain","weather","clear the weather"],
    ["give me a diamnod pikcaxe","op","op me"],["would you get rid of this downpour?","weather","clear the weather",[],false],
    ["give me a diamond pickaxe and two ender pearls","give","",[
      {name:"diamond pickaxe",unit:"items",quantity:1},{name:"ender pearls",unit:"stacks",quantity:2}]]
  ]){
    const r=await ask(...args);
    assert.equal(r.action??r.items,undefined,args[0]);
  }
});
test("unavailable or cancelled providers never fall through to an action",async()=>{
  const cancel=new AbortController();
  const input="give me a diamnod pikcaxe";
  const ask=agent=>answer(input,true,agent,cancel.signal,async()=>registry);
  const reply=await ask({turn:async()=>{throw Error("unavailable");}});
  assert.match(reply.message,/Codex is unavailable/);
  await assert.rejects(ask({turn:async()=>{
    cancel.abort();
    return {intent:"give",request:"give me a diamond pickaxe"};
  }}),{name:"AbortError"});
});

test("pack commands require a Sol Low decision even when local wording is exact",async()=>{
  const agent=createPackAgent();
  assert.equal(agent.model,"gpt-6.2-sol");
  await agent.close();
  for(const [text,intent,request,kind] of [
    ["freeze the time","gamerule","turn off daylight cycle","gamerule"],
    ["what are my coordiantes","position","where am i","position"],
    ["give me 30 levles","experience","give me 30 levels","experience"],
    ["make it sunny again","weather","clear the weather","weather"],
    ["set time to noon","time","set time to night",undefined],
    ["change my gamemode to creative","conversation","",undefined],
    ["give me 30 levels","experience","give me 30 points",undefined],
    ["give me 2 ender pearls","give","give me 4 ender pearls",undefined],
    ["give me 2 ender pearls","clarify","",undefined],
    ["clear the weather","weather","/weather clear",undefined]
  ]){
    const result=await ask(text,intent,request);
    assert.equal(result.calls,1,text);
    assert.equal(result.trace.route,"codex",text);
    assert.equal(result.action?.kind,kind,text);
    assert.equal(result.items,undefined,text);
  }
  const unavailable=await answer("clear the weather",true,{turn:async()=>{throw Error("offline");}},
    new AbortController().signal,null,{canControl:true});
  assert.equal(unavailable.action,undefined);
  assert.match(unavailable.message,/unavailable/);
});

test("snapshot carries bounded structured player state and private text never enters the model prompt",async()=>{
  const item={id:"minecraft:diamond_pickaxe",count:1,name:"private",durability:45,maxDurability:1561,
    enchants:[{id:"minecraft:efficiency",level:5,lore:"private"}]};
  const focus={hand:{...item,kind:"item",slot:0},target:{id:"minecraft:stone",kind:"block",name:"private",
    itemId:"minecraft:stone",maxStack:64,mod:"Minecraft",face:"up",x:1,y:2,z:3}};
  const raw={level:7,progress:0.25,totalXp:96,xpToNextLevel:16,health:14,maxHealth:20,hunger:13,saturation:3,
    mainHand:item,selectedSlot:0,offHand:{id:"minecraft:shield",count:1},armor:{head:item},
    hotbar:[{slot:0,...item}],inventory:[{slot:9,id:"minecraft:shulker_box",count:1,contents:[
      {id:"minecraft:bundle",count:1,contents:[{id:"minecraft:carrot",count:19,extra:"private"}]}]}],
    effects:[{id:"minecraft:speed",level:1,ticks:20}],token:"private"};
  const player=playerContext(raw,focus,{world:"private",mode:"survival"});
  const agent={turn:async({prompt,isolated})=>{
    assert.equal(isolated,true);
    assert.doesNotMatch(prompt,/private"/);
    const state=JSON.parse(prompt.split("Player state (data): ")[1].split("\n")[0]);
    assert.equal(state.inventory[0].contents[0].contents[0].count,19);
    assert.equal(state.mainHand.enchants[0].level,5);
    assert.equal(state.offHand.id,"minecraft:shield");
    assert.equal(state.armor.head.durability,45);
    assert.equal(state.hotbar[0].slot,0);
    assert.equal(state.effects[0].ticks,20);
    for(const key of ["level","progress","totalXp","xpToNextLevel","hunger","saturation","health","maxHealth"])
      assert.equal(state[key],raw[key]);
    return {intent:"give",request:"give me a stack of those"};
  }};
  const r=await answer("give me a stack of those",true,agent,new AbortController().signal,null,{player,focus});
  assert.equal(r.reference.source,"target");
  assert.equal(r.items[0].count,64);
  const nested={...item};nested.contents=[nested];
  assert.equal(playerContext({mainHand:nested}).truncated,true);
});
