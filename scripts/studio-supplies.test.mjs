import test from "node:test";
import assert from "node:assert/strict";
import {deliverSupplies, supplyRequest, validateSupplies} from "./studio-supplies.mjs";

const items=[{itemId:"oak_planks",count:3},{itemId:"minecraft:torch",count:2},{itemId:"lantern",count:1}];

test("recognize direct inventory requests and reject discussion, quotes and negation",()=>{
  for(const text of ["Hey, give me 3 oak planks, 2 torches and a lantern.","Could you please bring me some stone?",
    "please put a shovel in my hotbar","Add a lantern to my inventory","Studio, get me three torches"])
    assert.ok(supplyRequest(text),text);
  for(const text of ["Don't give me torches","How do I ask you to give me stone?","Give me ideas for a roof",
    "Give me a list of blocks","give me stone but do NOT actually add it","look give me stone",'“give me stone”',
    "Mark this block","/give @a minecraft:torch","give me an example"])
    assert.equal(supplyRequest(text),false,text);
});

test("only bounded, plain, self-directed stacks enter the editor",()=>{
  assert.deepEqual(validateSupplies([{itemId:"example:wood/panel",count:64}]),[{id:"example:wood/panel",count:64}]);
  for(const input of [null,[],Array(13).fill(items[0]),[null],[{...items[0],player:"@a"}],
    ...[0,-1,65,1.1,"2"].map(count=>[{itemId:"stone",count}]),
    ...["air","minecraft:air","@a","stone\n","stone run say nope","stone[]","dirt{}","stone 4","a:b:c","/give @p stone"].map(itemId=>[{itemId,count:1}])])
    assert.throws(()=>validateSupplies(input));
});

function lab({used=0,invalid,onWrite=()=>{}}={}) {
  const control=new AbortController();
  const content=Array.from({length:used},(_,slot)=>({id:"minecraft:dirt",count:1,slot}));
  const writes=[], checks=[];
  let contexts=0;
  const client={async tool(name,{command}={}) {
    if(name==="get_inventory")return {hotbar:content.filter(s=>s.slot<9),main:content.filter(s=>s.slot>=9)};
    assert.equal(name,"run_command");
    assert.match(command,/^execute as WorldStudio at @s if dimension minecraft:overworld if entity @s\[gamemode=creative\] unless items entity @s /);
    if(!command.includes("run item replace")) {
      assert.ok(!writes.length,"all registry checks precede all writes");
      checks.push(command);
      return {success:!invalid||!command.includes(invalid)};
    }
    const [,kind,n,id,count]=command.match(/unless items entity @s ((?:hotbar|inventory))\.(\d+) \* run item replace entity @s \1\.\2 with (\S+) (\d+)$/);
    const slot=(kind==="hotbar"?0:9)+Number(n);
    writes.push(slot);
    const stack={slot,id,count:Number(count)};
    onWrite({stack,content,control});
    if(content.some(s=>s.slot===slot))return {success:false};
    content.push(stack);
    return {success:true};
  }};
  const run=opts=>deliverSupplies(client,items,{signal:control.signal,checkContext:async()=>{contexts++},...opts});
  return {run,content,writes,checks,contexts:()=>contexts};
}

test("new stacks use empty slots across the hotbar boundary, checking context before each",async()=>{
  const f=lab({used:8});
  const before=structuredClone(f.content);
  assert.match(await f.run(),/Added to your inventory .*3 oak planks, 2 torch, 1 lantern/);
  assert.deepEqual(f.writes,[8,9,10]);
  assert.equal(f.contexts(),4);
  assert.deepEqual(f.content.slice(0,8),before);
});

test("insufficient space, an unknown last ID, wrong world or unreadable inventory prevent all writes",async()=>{
  for(const [used,hotbarOnly] of [[34,false],[8,true]]) {
    const f=lab({used});
    await assert.rejects(f.run({hotbarOnly}),/Free up/);
    assert.deepEqual(f.checks,[]);
  }
  const f=lab({invalid:"minecraft:lantern"});
  await assert.rejects(f.run(),/No items added/);
  assert.equal(f.checks.length,3);
  await assert.rejects(f.run({checkContext:()=>{throw Error("wrong world")}}),/wrong world/);
  assert.deepEqual(f.writes,[]);
  await assert.rejects(deliverSupplies({tool:async()=>({})},items,{signal:new AbortController().signal,checkContext:()=>{}}),/could not read/);
});

test("preview resolves IDs without adding anything",async()=>{
  const f=lab();
  assert.match(await f.run({previewOnly:true}),/Supply preview .*Inventory unchanged/);
  assert.equal(f.checks.length,3);
  assert.deepEqual(f.writes,[]);
});

test("a newly occupied slot and cancellation both stop the remaining grants",async()=>{
  const f=lab({onWrite:({stack,content})=>{if(stack.slot===1)content.push({slot:1,id:"minecraft:map",count:1})}});
  assert.match(await f.run(),/Already verified 3 oak planks.*Stopped at 2 torch/);
  assert.equal(f.content[1].id,"minecraft:map");
  assert.deepEqual(f.writes,[0,1]);
  const g=lab({onWrite:({control})=>control.abort()});
  assert.match(await g.run(),/Already verified 3 oak planks.*Cancelled/);
  assert.deepEqual(g.writes,[0]);
});

test("failed readback or lost acknowledgement never causes an automatic retry",async()=>{
  for(const onWrite of [({stack})=>{stack.count--},()=>{throw Error("lost response")}]) {
    const f=lab({onWrite});
    assert.match(await f.run(),/Check that slot/);
    assert.deepEqual(f.writes,[0]);
  }
});
