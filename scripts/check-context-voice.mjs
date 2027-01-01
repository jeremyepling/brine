// Opt-in Codex text replay with a synthetic catalog and no game mailbox.
import assert from "node:assert/strict";
import {answer,createPackAgent} from "./pack-voice.mjs";

const catalog={items:[
  {itemId:"minecraft:red_wool",name:"Red Wool",mod:"Minecraft",maxStack:64},
  {itemId:"minecraft:wolf_spawn_egg",name:"Wolf Spawn Egg",mod:"Minecraft",maxStack:64}
]};
const wool=[{itemId:"minecraft:red_wool",count:64,maxStack:64}];
const day={kind:"time",value:"day"};

function noAction(reply) {
  assert.equal(reply.items,undefined);
  assert.equal(reply.action,undefined);
}

const cases={
  async "red-wool-quantity"(ask) {
    assert.deepEqual((await ask("Give me red wool, 64.")).items,wool);
    assert.deepEqual((await ask("give me 64 red wool")).items,wool);
  },
  async "red-wolf-follow-up"(ask) {
    assert.deepEqual((await ask("give me 64 red wool")).items,wool);
    const prompt=await ask("Give me red wolf.");
    noAction(prompt);
    assert.match(prompt.message,/(?:64|sixty[- ]four|stack).*red wool|red wool.*(?:64|sixty[- ]four|stack)/i);
    assert.deepEqual((await ask("Yes.",{local:true})).items,wool);
    noAction(await ask("Yes.",{local:true}));
  },
  async "unclear-time"(ask) {
    const prompt=await ask("C-time today.");
    noAction(prompt);
    assert.match(prompt.message,/\?/);
  },
  async "set-time-today"(ask) {
    const result=await ask("Set time today.");
    if(result.action){
      assert.deepEqual(result.action,day);
    }else{
      noAction(result);
      assert.match(result.message,/\b(?:day|daytime|morning)\b/i);
      assert.deepEqual((await ask("Yes.",{local:true})).action,day);
    }
  },
  async "morning-and-typos"(ask) {
    for(const text of ["Set day to morning.","set tiem to mornign"]){
      assert.deepEqual((await ask(text)).action,day);
    }
  }
};

const requested=process.argv.slice(2);
const selected=requested.length?requested:Object.keys(cases);
for(const name of selected){
  if(!Object.hasOwn(cases,name))throw new Error("Unknown replay case "+name+". Choose "+Object.keys(cases).join(", ")+".");
}

const agent=createPackAgent();
let passed=0;
try{
  for(const name of selected){
    const conversation={};
    async function ask(text,{local=false}={}) {
      let decision,calls=0;
      const observed={turn:async options=>{
        calls++;
        if(local)throw Error("Confirmation unexpectedly reached Codex");
        decision=await agent.turn(options);
        return decision;
      }};
      const reply=await answer(text,true,observed,AbortSignal.timeout(45_000),async()=>catalog,
        {canControl:true,conversation,session:name});
      console.log(JSON.stringify({name,text,calls,decision,reply}));
      assert.equal(calls,local?0:1);
      return reply;
    }
    try{
      await cases[name](ask);
      passed++;
    }catch(error){
      console.error(name,error);
    }
  }
}finally{
  await agent.close();
}
console.log(passed+" / "+selected.length+" context voice replay cases passed");
if(passed!==selected.length)process.exitCode=1;
