import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {answer} from "./pack-voice.mjs";

const items=[
  ["minecraft:diamond_pickaxe","Diamond Pickaxe",1],["minecraft:ender_pearl","Ender Pearl",16],
  ["minecraft:oak_planks","Oak Planks",64],["minecraft:enchanted_golden_apple","Enchanted Golden Apple",64],
  ["create:precision_mechanism","Precision Mechanism",32],["example:beam","Beam",32],
  ["minecraft:golden_apple","Golden Apple",64],["minecraft:cooked_beef","Steak",64],
  ["other:coil","Copper Coil",16],["example:coil","Copper Coil",64]
].map(([itemId,name,maxStack])=>({itemId,name,maxStack,mod:itemId.split(":")[0]}));
const snapshot={items,held:randomUUID(),armor:randomUUID(),heldName:"Diamond Pickaxe",
  enchantments:[["efficiency",5],["unbreaking",3],["mending",1],["fortune",3]]
    .map(([name,maxLevel])=>({id:"minecraft:"+name,name,maxLevel}))};
const focus={target:{...items[5],kind:"block",id:"example:beam",face:"east",x:1,y:2,z:3},
  hand:{...items[1],kind:"item",id:"minecraft:ender_pearl",slot:1},facing:"north"};
const groups={
  items:[
    ["Please gimme two diamnod pickaxes","minecraft:diamond_pickaxe 1,minecraft:diamond_pickaxe 1"],
    ["Could I get a stak of ender perals?","minecraft:ender_pearl 16"],
    ["give me a stack oak plankks","minecraft:oak_planks 64"],
    ["can you give me 2 stacks of presicion mechanisms from Create","create:precision_mechanism 32,create:precision_mechanism 32"],
    ["give me like 3 golden aples","minecraft:golden_apple 3"],
    ["hey brine, could I have a notch apple please","minecraft:enchanted_golden_apple 1"],
    ["give me a stack of those","example:beam 32"],
    ["could you please give me two of what I'm holding","minecraft:ender_pearl 2"],
    ["can i get 4 steak please","minecraft:cooked_beef 4"],
    ["Give me 2 oak planks and 3 ender pearls","minecraft:oak_planks 2,minecraft:ender_pearl 3"]
  ],
  equipment:[
    ["enchat with effiency five","enchant efficiency 5"],
    ["please put unbreakng III on this","enchant unbreaking 3"],
    ["enchant my pickaxe with fortune 3 and mendng","enchant fortune 3,mending 1"],
    ["add efficency level five to the item in my hand","enchant efficiency 5"],
    ["enchant this with efficiency, five","enchant efficiency 5"],
    ["enchant it with unbreaking max","enchant unbreaking 3"],
    ["reapir my armor","repair armor"],
    ["could you fix the item I'm holding please","repair hand"],
    ["mend all my armour","repair armor"],
    ["fix what's in my hand","repair hand"]
  ],
  weatherTime:[
    ["clear the wether","weather clear"],
    ["can you make it stop rainning please","weather clear"],
    ["stop the rian","weather clear"],
    ["would you mind clearing the rain?","weather clear"],
    ["make it sunny again","weather clear"],
    ["set tiem to noon","time noon"],
    ["make it day time","time day"],
    ["set the time to midnigth","time midnight"],
    ["could you make it mornign please","time day"],
    ["freeze the time","gamerule false doDaylightCycle"]
  ],
  settings:[
    ["switch me to creatve","gamemode creative"],
    ["put me in survial mode","gamemode survival"],
    ["change my gamemode to spectater","gamemode spectator"],
    ["can you switch me back to survival please","gamemode survival"],
    ["set dificulty to peaceful","difficulty peaceful"],
    ["change difficulty to normla","difficulty normal"],
    ["turn off fire tikc","gamerule false doFireTick"],
    ["turn on keep inventroy","gamerule true keepInventory"],
    ["disable mob greifing","gamerule false mobGriefing"],
    ["set random tick speeed to 3","gamerule 3 randomTickSpeed"]
  ],
  player:[
    ["give me night vison for 5 mins","effect night_vision 300"],
    ["can i get water breathng for ten minutes","effect water_breathing 600"],
    ["clear fire resistence","clearEffect fire_resistance"],
    ["give me 30 levles","experience 30 levels"],
    ["add twenty experiance points","experience 20 points"],
    ["what are my coordiantes","position"],
    ["find the nearest villlage","locate village"],
    ["teleprot me to my base","travel base"],
    ["how do i crafft this","recipe example:beam"],
    ["what matchees this block","palette example:beam east"]
  ],
  refuse:[
    ["dont switch me to creatve"],["how do I turn off fire tikc"],["switch Steve to survial"],
    ["give me an apple or a diamnod pickaxe"],["give me copper coill"],
    ["give me 13 staks of oak planks"],["enchant with efficency 6"],
    ["set random tick speeed to 101"],["clear the wether then set time to night"],["/give @a minecraft:oak_plankss 32"]
  ]
};

function summarize(reply){
  if(reply.items)return reply.items.map(i=>i.itemId+" "+i.count).join(",");
  const a=reply.action;
  if(!a)return "no action";
  if(a.held)assert.equal(a.held,a.value==="armor"?snapshot.armor:snapshot.held);
  if(a.enchants)return "enchant "+a.enchants.map(e=>e.id.split(":")[1]+" "+e.level).join(",");
  return [a.kind,a.value,a.rule].filter(Boolean).join(" ");
}
assert.equal(Object.values(groups).flat().length,60);
for(const [group,cases] of Object.entries(groups)){
  for(const [phrase,expected="no action"] of cases){
    test(group+" | "+phrase,async()=>{
      // A conversation is never a command. No model may fill gaps in the fixture.
      const ask=allow=>answer(phrase,allow,{turn:async()=>({message:"clarify",items:[]})},
        new AbortController().signal,async()=>snapshot,{focus,canControl:allow});
      assert.equal(summarize(await ask(true)),expected);
      if(!/^(position|recipe|palette)\b/.test(expected))assert.equal(summarize(await ask(false)),"no action");
    });
  }
}
