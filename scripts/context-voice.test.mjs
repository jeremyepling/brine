import assert from "node:assert/strict";
import test from "node:test";
import {answer,retryMailbox,decision} from "./pack-voice.mjs";

const wool={itemId:"minecraft:red_wool",name:"Red Wool",mod:"Minecraft",maxStack:64};
const spawnEgg={itemId:"minecraft:wolf_spawn_egg",name:"Wolf Spawn Egg",mod:"Minecraft",maxStack:64};
const woolGrant=[{itemId:wool.itemId,count:64,maxStack:64}];
const morning={kind:"time",value:"day"};
const woolRequest="give me 64 red wool";
const wolfSpeech="Give me red wolf.";
const giveWool={intent:"give",request:woolRequest,message:"",items:[{name:"red wool",quantity:64,unit:"items"}]};
const askWool={intent:"clarify",request:"",proposal:woolRequest,message:"Did you mean 64 red wool?",items:[]};
const askDay={intent:"clarify",request:"",proposal:"set time to day",message:"Did you mean set the time to day?",items:[]};
const conversationReply={intent:"conversation",request:"",items:[],message:"Let's check."};

function fixture() {
  const conversation={};
  const prompts=[];
  const options={conversation,session:"session-a",canControl:true};
  let milliseconds=100_000;
  return {
    prompts,advance:delta=>{milliseconds+=delta;},
    ask(text,decision,{canGive=true,catalog=[wool,spawnEgg],signal,...overrides}={}) {
      const agent={turn:async({prompt,isolated})=>{
        prompts.push({prompt,isolated});
        return typeof decision==="function"?decision():decision??conversationReply;
      }};
      return answer(text,canGive,agent,signal,async()=>({items:catalog}),
        {...options,now:()=>milliseconds,...overrides});
    }
  };
}

function noAction(reply,label) {
  assert.equal(reply.items,undefined,label);
  assert.equal(reply.action,undefined,label);
}

async function confirmLocal(f,expected,options) {
  const turns=f.prompts.length;
  const result=await f.ask("Yes.",undefined,options);
  assert.equal(f.prompts.length,turns,"confirmation is handled locally");
  if(expected===woolGrant){
    assert.deepEqual(result.items,expected);
    assert.equal(result.action,undefined);
  }else{
    assert.deepEqual(result.action,expected);
    assert.equal(result.items,undefined);
  }
}

async function proposeWool(f,options) {
  const reply=await f.ask(wolfSpeech,askWool,options);
  noAction(reply,"asking for confirmation must leave the inventory alone");
  assert.match(reply.message,/\b64\b.*red wool/i);
}

test("quantity before or after the spoken item grants exactly 64 red wool",async()=>{
  const f=fixture();
  for(const phrase of ["Give me red wool, 64.","give me 64 red wool","Give me red wool, sixty-four."]){
    const reply=await f.ask(phrase,giveWool);
    assert.deepEqual(reply.items,woolGrant,phrase);
    assert.equal(reply.action,undefined,phrase);
  }
});

test("red wolf after red wool asks first and grants one exact stack on yes",async()=>{
  const f=fixture();
  assert.deepEqual((await f.ask(woolRequest,giveWool)).items,woolGrant);
  await proposeWool(f);
  assert.equal(f.prompts.length,2);
  assert.match(f.prompts.at(-1).prompt,/give me 64 red wool/i);
  assert.ok(f.prompts.every(turn=>turn.isolated));
  await confirmLocal(f,woolGrant);
  noAction(await f.ask("yes"),"a duplicate yes must have no effect");
  assert.equal(f.prompts.length,2);
});

test("the confirmation prompt describes the validated plan despite contradictory model prose",async()=>{
  const f=fixture();
  const reply=await f.ask(wolfSpeech,{...askWool,message:"Did you mean 3 red wool?"});
  noAction(reply);
  assert.match(reply.message,/\b64\b.*red wool/i);
  assert.doesNotMatch(reply.message,/\b3\b/);
  await confirmLocal(f,woolGrant);
});

test("unclear speech must clarify and a named day proposal executes only after confirmation",async()=>{
  const f=fixture();
  const first=await f.ask("C-time today.",{...askDay,proposal:"",message:"Did you mean to change the time?"});
  noAction(first);
  assert.match(first.message,/\btime\b/i);
  noAction(await f.ask("yes"),"a question without a specific proposal cannot authorize an action");
  noAction(await f.ask("C-time today.",{intent:"time",request:"set time to day",message:"",items:[]}),
    "an ambiguous transcript cannot authorize a model-inferred time change");
  const today=await f.ask("Set time today.",askDay);
  noAction(today);
  assert.match(today.message,/\btime\b.*\bday\b/i);
  await confirmLocal(f,morning);
  assert.deepEqual((await f.ask("set tiem to mornign",{intent:"time",request:"set time to day",items:[]})).action,morning);
  noAction(await f.ask("set tiem to mornign",{intent:"time",request:"set time to night",items:[]}));
  for(const phrase of ["Set day to morning.","set tiem to mornign"]){
    const result=await f.ask(phrase,{intent:"time",request:"set time to morning",message:"",items:[]});
    assert.deepEqual(result.action,morning,phrase);
    assert.equal(result.items,undefined,phrase);
  }
});

test("old confirmations and old context expire when the session changes",async()=>{
  const f=fixture();
  const newSession={session:"session-b"};
  await f.ask("Can you tell me about Cairn Quarry?");
  await proposeWool(f);
  assert.match(f.prompts.at(-1).prompt,/Cairn Quarry/i);
  noAction(await f.ask("yes",undefined,newSession),"the first input after a session change cannot grant the pending stack");
  assert.equal(f.prompts.length,2);
  await proposeWool(f,newSession);
  assert.doesNotMatch(f.prompts.at(-1).prompt,/Cairn Quarry/i);
  await confirmLocal(f,woolGrant,newSession);
  noAction(await f.ask("yes",undefined,newSession));
});

test("isolated model prompts carry only the most recent three conversation turns",async()=>{
  const f=fixture();
  for(const place of ["Pebble Grove","Boulder Ridge","Crag Bluff","Talus Bay","Scree Hill"]){
    await f.ask("Tell me about "+place+".");
  }
  const {prompt,isolated}=f.prompts.at(-1);
  assert.equal(isolated,true);
  assert.doesNotMatch(prompt,/Pebble Grove/i);
  for(const place of ["Boulder Ridge","Crag Bluff","Talus Bay","Scree Hill"]){
    assert.match(prompt,new RegExp(place,"i"));
  }
});

test("no, cancel, an intervening request and timeout discard the pending grant",async t=>{
  const interruptions={
    no:f=>f.ask("No."),
    cancel:f=>f.ask("cancel"),
    intervening:f=>f.ask("Tell me about building roofs."),
    expired:f=>f.advance(46_000)
  };
  for(const [name,interrupt] of Object.entries(interruptions)){
    await t.test(name,async()=>{
      const f=fixture();
      await proposeWool(f);
      const interrupted=await interrupt(f);
      if(interrupted)noAction(interrupted);
      noAction(await f.ask("yes"),"the pending request must be discarded");
      await proposeWool(f);
      if(name==="expired")f.advance(44_000);
      await confirmLocal(f,woolGrant);
    });
  }
});

test("a cancelled model turn cannot leave behind a confirmation",async()=>{
  const f=fixture();
  const abort=new AbortController();
  await assert.rejects(f.ask(wolfSpeech,()=>{
    abort.abort();
    return askWool;
  },{signal:abort.signal}),{name:"AbortError"});
  noAction(await f.ask("yes"),"a cancelled proposal was never presented");
  await proposeWool(f);
  await confirmLocal(f,woolGrant);
});

test("a confirmation rechecks item and world permissions and consumes denied proposals",async()=>{
  const f=fixture();
  await proposeWool(f);
  noAction(await f.ask("yes",undefined,{canGive:false}));
  noAction(await f.ask("yes"),"restored give authority cannot revive the old proposal");
  await proposeWool(f);
  await confirmLocal(f,woolGrant);

  noAction(await f.ask("Set time today.",askDay));
  noAction(await f.ask("yes",undefined,{canControl:false}));
  noAction(await f.ask("yes"),"restored control authority cannot revive the old proposal");
  noAction(await f.ask("Set time today.",askDay));
  await confirmLocal(f,morning);
});

test("a confirmation cannot grant a different item resolved under the old name",async()=>{
  const f=fixture();
  await proposeWool(f);
  const catalog=[{...wool,itemId:"example:red_wool",mod:"Example"},spawnEgg];
  noAction(await f.ask("yes",undefined,{catalog}),"red wool now resolves to a different registry item");
  noAction(await f.ask("yes"),"restoring the original catalog cannot replay the stale proposal");
  await proposeWool(f);
  await confirmLocal(f,woolGrant);
});

test("clarification cannot rewrite explicit quantities, recipients, negation or advice",async()=>{
  for(const phrase of [
    "Give me 2 red wolf.",
    "Give Alex 64 red wool.",
    "Don't give me 64 red wolf.",
    "What would happen if you give me 64 red wolf?"
  ]){
    const f=fixture();
    noAction(await f.ask(phrase,askWool),phrase);
    noAction(await f.ask("yes"),phrase);
  }
});

test("typed and spoken quantities can follow the item, but counts cannot drift",async()=>{
  for(const input of ["Give me red wool, sixty-four.","Give me red wool 64"]){
    const trace={};
    const result=await fixture().ask(input,giveWool,{trace});
    assert.deepEqual(result.items,woolGrant);
    const logged=decision(result,trace,"test");
    assert.equal(logged.interpretation.request,woolRequest);
    assert.ok(logged.codexMs>=0);
    noAction(await fixture().ask(input.replace(/sixty-four|64/,"10"),giveWool));
  }
});

test("transient mailbox locks retry, permanent errors and cancellation stop",async()=>{
  let calls=0;
  const locked=Object.assign(Error("busy"),{code:"EBUSY"});
  assert.equal(await retryMailbox(async()=>{if(++calls<3)throw locked;return 42;}),42);
  assert.equal(calls,3);
  await assert.rejects(retryMailbox(async()=>{calls++;throw Error("missing");}),/missing/);
  assert.equal(calls,4);
  const controller=new AbortController();
  await assert.rejects(retryMailbox(async()=>{controller.abort();throw locked;},controller.signal),{name:"AbortError"});
});
