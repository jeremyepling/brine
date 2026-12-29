import test from "node:test";
import assert from "node:assert/strict";
import {answer,contextualRequest,decision} from "./pack-voice.mjs";
import {summarize} from "./brine-history.mjs";

const hand={kind:"item",id:"minecraft:ender_pearl",itemId:"minecraft:ender_pearl",name:"Ender Pearl",mod:"Minecraft",maxStack:16,slot:2};
const target={kind:"block",id:"example:beam",itemId:"example:beam_item",name:"Beam",mod:"Example",maxStack:32,x:7,y:10,z:-8,face:"east"};
const ground={...target,id:"minecraft:andesite",itemId:"minecraft:andesite",name:"Andesite",mod:"Minecraft",face:"up"};
const view={hand,target,ground,facing:"south"};
const ask=(text,focus=view,canGive=true,trace={},agent={turn:()=>assert.fail("unexpected agent turn")})=>
  answer(text,canGive,agent,new AbortController().signal,()=>assert.fail("unexpected catalog request"),{trace,focus});

test("all ambiguous references prefer crosshair, then hand, even when requesting more",async()=>{
  for(const phrase of ["what is this","hey brine, what's that?","what mod is this from?","which mod added this","what are these"]){
    assert.match((await ask(phrase)).message,/example:beam.*Example/);
    assert.match((await ask(phrase,{hand})).message,/minecraft:ender_pearl/);
  }
  for(const words of ["this","these","that","those","it"]){
    const q="give me another stack of "+words;
    const grant=await ask(q);
    assert.equal(grant.reference.source,"target");
    assert.deepEqual(grant.items,[{itemId:target.itemId,count:32,maxStack:32}]);
    assert.equal((await ask(q,{hand})).items[0].count,16);
  }
  assert.equal((await ask("give me another 64 of these")).items.length,2);
  assert.equal((await ask("give me another sixty four of these")).items.length,2);
  assert.equal((await ask("give me more of these")).items[0].count,32);
  assert.equal((await ask("give me three of these")).items[0].count,3);
});

test("explicit references do not silently switch to another item",async()=>{
  assert.match((await ask("what am I holding?")).message,/ender_pearl/);
  assert.match((await ask("what am I standing on")).message,/andesite/);
  assert.match((await ask("which direction am I facing?")).message,/south/);
  assert.match((await ask("what's around me")).message,/Andesite.*Beam.*Ender Pearl/);
  assert.match((await ask("what am I looking at?",{hand})).message,/Point directly/);
  assert.equal((await ask("give me another stack of what I am holding")).items[0].count,16);
  assert.equal((await ask("give me a stack of what I'm looking at")).reference.source,"target");
  assert.equal((await ask("give me a stack of the block under my feet")).reference.source,"ground");
  assert.match((await ask("give me another stack of what I am holding",{target})).message,/main hand/);
  for(const q of ["give me 0 of these","give me 13 stacks of these","give me twenty five stacks of that"])
    assert.equal((await ask(q)).items,undefined);
  assert.equal((await ask("give me 3 of that block",{hand})).items,undefined);
  assert.equal((await ask("give me 3 of these",{})).items,undefined);
  assert.match((await ask("give me a stack of this",view,false)).message,/permission/);
  assert.equal(contextualRequest("give me a stack of diamond blocks",view),undefined);
  assert.equal(contextualRequest("don't give me a stack of this",view),undefined);
  assert.equal(contextualRequest("give me two of these and four diamonds",view),undefined);
});

test("entities and itemless blocks identify safely without converting to eggs or granting the hand",async()=>{
  for(const kind of ["block","entity"]){
    const focus={hand,target:{...target,kind,itemId:null,maxStack:0}};
    assert.equal((await ask("give me a stack of these",focus)).items,undefined);
    assert.equal((await ask("how do I make this",focus)).action,undefined);
    assert.match((await ask("what's this?",focus,false)).message,/example:beam/);
  }
});

test("recipe and atlas requests are read-only, use the correct registry form and pass the targeted face",async()=>{
  assert.equal((await ask("how do I make one of those?",view,false)).action.kind,"recipe");
  assert.equal((await ask("give me the recipe for this",view,false)).action.kind,"recipe");
  assert.deepEqual((await ask("how do I make this?",view,false)).action,{kind:"recipe",value:target.itemId});
  assert.deepEqual((await ask("what would look good next to this?",view,false)).action,{kind:"palette",value:target.id,rule:"east"});
  assert.equal((await ask("give me a palette that complements this block")).action.kind,"palette");
  assert.equal((await ask("recipe for the item in my hand")).action.value,hand.id);
});

test("contextual advice receives only the intended ID and cannot turn a response into a grant",async()=>{
  const trace={};
  const agent={turn:async({prompt})=>{
    assert.match(prompt,/example:beam/);
    assert.doesNotMatch(prompt,/ender_pearl|andesite|secret/);
    return {message:"Use it for trim.",items:[{name:"diamond",quantity:1,unit:"items"}]};
  }};
  const response=await ask("how do I use this?",{...view,target:{...target,name:"secret"}},false,trace,agent);
  assert.deepEqual(response,{message:"Use it for trim."});
  assert.deepEqual(trace.subject,{source:"target",id:target.id});
});

test("activity report distinguishes identification from missing references",async()=>{
  for(const focus of [view,{}]){
    const trace={};
    const reply=await ask("what is this?",focus,false,trace);
    const base={schema:1,time:3,id:"one",session:"two"};
    const [row]=summarize([{...base,event:"request"},{...base,event:"decision",...decision(reply,trace,"test")},
      {...base,event:"result",status:"replied"}]);
    assert.equal(row.needsReview,!focus.target);
  }
});
