// Opt-in live model evaluation. Synthetic requests and a fixed catalog only.
// No world, microphone, executable commands or player history.
import {randomUUID} from "node:crypto";
import {CodexRuntime} from "./codex-runtime.mjs";
import {answer} from "./pack-voice.mjs";

const agent=new CodexRuntime({});
const held=randomUUID();
const snapshot={held,heldName:"Diamond chestplate",items:[
  {itemId:"minecraft:diamond_pickaxe",mod:"Minecraft",name:"Diamond Pickaxe",maxStack:1}],
  enchantments:[{id:"minecraft:fire_protection",name:"Fire Protection",maxLevel:4}]};
const cases=[
  ["switch my gamemdoe to creatvie","gamemode","creative"],
  ["give me a diamnod pikcaxe","give","minecraft:diamond_pickaxe"],
  ["enchant with firre protecion 3","enchant","minecraft:fire_protection"],
  ["would you get rid of this downpour?","weather","clear"],
  ["tell me my current coordinates","position",""],
  ["don't switch my gamemdoe to creatvie","none",""],
  ["What happens if you turn off fire tick?","none",""],
  ["Disney Health","none",""]
];
let passed=0;
try{
  for(const [text,want,value] of cases){
    const trace={};
    let suggestion;
    const capture={turn:async opts=>(suggestion=await agent.turn(opts))};
    const r=await answer(text,true,capture,AbortSignal.timeout(45000),async()=>snapshot,{canControl:true,trace});
    const kind=r.action?.kind??(r.items?"give":"none");
    const actual=r.action?.enchants?.[0]?.id??r.action?.value??r.items?.[0]?.itemId??"";
    const ok=kind===want && actual===value && !!suggestion &&
      (kind!=="enchant" || (r.action.held===held && r.action.enchants[0].level===3));
    console.log(JSON.stringify({text,selected:suggestion?.intent,request:suggestion?.request,kind,actual,ok}));
    if(ok)passed++;
  }
}finally{await agent.close();}
console.log(passed+" / "+cases.length+" expected decisions");
if(passed!==cases.length)process.exitCode=1;
