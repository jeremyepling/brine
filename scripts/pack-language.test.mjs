import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {answer} from "./pack-voice.mjs";

const row=(itemId,name,mod="Minecraft",maxStack=64)=>({itemId,name,mod,maxStack});
const apple=row("minecraft:enchanted_golden_apple","Enchanted Golden Apple");
const gear=row("create:precision_mechanism","Precision Mechanism","Create",16);
const efficiency={id:"minecraft:efficiency",name:"Efficiency",maxLevel:5};
const snapshot={items:[row("minecraft:golden_apple","Golden Apple"),apple,gear],
  held:randomUUID(),heldName:"Diamond Pickaxe",enchantments:[efficiency]};
const ask=(text,current=snapshot,permission=true)=>answer(text,permission,null,undefined,async()=>current,{canControl:permission});

test("familiar names and near spellings use a real item and the current stack limit",async()=>{
  for(const [request,item,count] of [
    ["give me an notch apple",apple,1],["Give me a notch, Apple.",apple,1],
    ["give me a stack of enchanged golden apples",apple,64],
    ["Could I have a stack of Notch apples, please?",apple,64],
    ["Can you just give me an enchanted goldne apple?",apple,1],
    ["giev me a stak of precision mechansims",gear,16],
    ["give me two precison mechanisms from Create",gear,2],
    ["um, can I get two Create precision mechanissms?",gear,2],
    ["give me a golden apple",snapshot.items[0],1]
  ]){
    assert.deepEqual((await ask(request)).items,[{itemId:item.itemId,count,maxStack:item.maxStack}],request);
  }
});

test("held item shorthand, filler words and misspelled enchantments",async()=>{
  for(const request of ["enchant with effeciency 5","enchant effeciency 5","Enchant it Efficiency five",
    "could you please enchant my pickaxe with efficiency V for me?","enchnat this with efficieny 5"]){
    assert.deepEqual((await ask(request)).action,{kind:"enchant",value:"",held:snapshot.held,
      enchants:[{id:efficiency.id,level:5}]},request);
  }
});

test("corrections cannot choose a mod, spellcheck IDs, raise limits or invent a recipient",async()=>{
  const other=row("other:part",gear.name,"Other");
  const duplicate={...snapshot,items:[...snapshot.items,other],enchantments:[efficiency,{...efficiency,id:"other:efficiency"}]};
  assert.match((await ask("give me a precison mechanism",duplicate)).message,/Which .*create:.*other:/);
  assert.equal((await ask("give me a precison mechanism from Create",duplicate)).items[0].itemId,gear.itemId);
  assert.match((await ask("enchant with effeciency 5",duplicate)).message,/Which/);
  assert.equal((await ask("give me a notch apple",{...snapshot,items:[gear]})).items,undefined);
  for(const text of ["enchant with effeciency 6","enchant minecraft:effeciency 5","enchant my sword with effeciency five",
    "give me a create:precison_mechanism","give me a precison mechanism from Other","/give @s minecraft:enchanged_golden_apple",
    "give me 13 stacks of enchanged golden apples","give me a mechanism","give me a notch apple for Steve"]){
    const r=await ask(text);
    assert.equal(r.action??r.items,undefined,text);
  }
  for(const text of ["enchant with effeciency 5","gimme a notch apple"]){
    assert.match((await ask(text,snapshot,false)).message,/permission/);
  }
  for(const text of ["Disney Health","Disney's state","don't give me a notch apple","explain how to enchant with efficiency 5"]){
    const reply=await answer(text,true,{turn:async()=>({message:"clarify",items:[]})},new AbortController().signal,async()=>snapshot);
    assert.equal(reply.action??reply.items,undefined);
  }
  assert.match((await ask("give me health")).message,/regeneration/);
});
