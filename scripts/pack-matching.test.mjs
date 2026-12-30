import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {answer,commandCatalog} from "./pack-voice.mjs";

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
  assert.equal((await ask("clear the weather")).calls,0);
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
  assert.match(reply.message,/No exact match/);
  await assert.rejects(ask({turn:async()=>{
    cancel.abort();
    return {intent:"give",request:"give me a diamond pickaxe"};
  }}),{name:"AbortError"});
});
