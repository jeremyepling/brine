// Opt-in, English Windows check. Both recognizers receive identical in-memory
// synthesis. Nothing is recorded, sent to a provider or applied in a game.
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {randomUUID} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {promisify} from "node:util";
import {compileVoiceHost} from "./brine-voice.mjs";
import {answer} from "./pack-voice.mjs";

const temp=await mkdtemp(join(tmpdir(),"brine-speech-"));
const snapshot={
  held:randomUUID(),heldName:"Diamond Pickaxe",
  enchantments:[{id:"minecraft:efficiency",name:"Efficiency",maxLevel:5}],
  items:[["enchanted_golden_apple","Enchanted Golden Apple"],["cooked_beef","Steak"],
    ["bricks","Bricks"],["ender_pearl","Ender Pearl"],["oak_planks","Oak Planks"]]
    .map(([id,name])=>({itemId:"minecraft:"+id,mod:"Minecraft",name,maxStack:id==="ender_pearl"?16:64}))
};
const cases=[
  ["Give me health","health choices"],["Give me health in Minecraft","health choices"],
  ["Give me steak","minecraft:cooked_beef 1"],
  ["Give me a stack of enchanted golden apples","minecraft:enchanted_golden_apple 64"],
  ["Enchant with efficiency five","minecraft:efficiency 5"],["Give me five bricks","minecraft:bricks 5"],
  ["Give me a notch apple","minecraft:enchanted_golden_apple 1"],["Clear the weather","weather clear"],
  ["Give me twelve ender pearls","minecraft:ender_pearl 12"],["Give me thirty oak planks","minecraft:oak_planks 30"],
  ["Switch to creative mode","gamemode creative"],["Set the time to noon","time noon"]
];
async function intent(input){
  const reply=await answer(input,true,{turn:async()=>({message:"unknown",items:[]})},
    new AbortController().signal,async()=>snapshot,{canControl:true});
  const e=reply.action?.enchants?.[0];
  if(e)return e.id+" "+e.level;
  if(reply.action)return reply.action.kind+" "+reply.action.value;
  if(reply.items?.length===1)return reply.items[0].itemId+" "+reply.items[0].count;
  return reply.message.includes("For healing")?"health choices":"unknown";
}
try {
  const exe=await compileVoiceHost(temp);
  const scores={desktop:0,local:0};
  for(const [phrase,expected] of cases){
    const {stdout}=await promisify(execFile)(exe,["--compare",phrase],{windowsHide:true,timeout:45000});
    const sample=JSON.parse(stdout);
    for(const key of Object.keys(scores)){
      const result=await intent(sample[key]);
      if(result===expected)scores[key]++;
      else console.log(key,phrase,"→",sample[key],"→",result);
    }
    console.log(sample.ms+"ms",sample.local);
  }
  console.log({scores,total:cases.length});
  // A local synthetic benchmark, not an accuracy promise for real microphones.
  assert.ok(scores.local>=scores.desktop && scores.local>=cases.length-2);
}finally{await rm(temp,{recursive:true,force:true});}
