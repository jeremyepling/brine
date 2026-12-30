import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,writeFile,rm,mkdir} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {randomUUID} from "node:crypto";
import {answer,heartbeat,post,liveCatalog,readPlayer} from "./pack-voice.mjs";

const stone={itemId:"minecraft:stone",mod:"Minecraft",name:"Stone",maxStack:64};
const gear={itemId:"create:precision_mechanism",mod:"Create",name:"Precision Mechanism",maxStack:64};
const pearl={itemId:"minecraft:ender_pearl",mod:"Minecraft",name:"Ender Pearl",maxStack:16};
const tool={itemId:"many_tools:t1",mod:"Many Tools",name:"Forged Hammer",maxStack:1};
const catalog=[stone,gear,pearl,tool];
const ask=(text,rows=catalog,agent=null)=>answer(text,true,agent,undefined,async()=>rows);
const stack=({itemId,maxStack},count=maxStack)=>({itemId,count,maxStack});

test("spoken and exact requests resolve installed names, IDs and actual stacks locally",async()=>{
  for(const text of ["slash give me four stone","/give @s stone 4"])
    assert.deepEqual((await ask(text)).items,[stack(stone,4)]);
  assert.deepEqual((await ask("/give @s create:precision_mechanism")).items,[stack(gear,1)]);
  for(const text of ["Give me a stack of precision mechanisms.","Could you give me one full stack of Create precision mechanisms, please?", "Give me a stack of precision mechanisms from the Create mod"])
    assert.deepEqual((await ask(text)).items,[stack(gear)]);
  assert.deepEqual((await ask("Give me seventeen ender pearls")).items,[stack(pearl),stack(pearl,1)]);
  assert.deepEqual((await ask("Give me two stacks of Many Tools forged hammers")).items,[stack(tool),stack(tool)]);
  assert.deepEqual((await ask("/give @s minecraft:ender_pearl 33")).items,[stack(pearl),stack(pearl),stack(pearl,1)]);
});

test("every request follows pack, language, name and stack size changes",async()=>{
  let rows=catalog;
  const give=name=>answer("Give me a stack of "+name,true,null,null,async()=>rows);
  assert.deepEqual((await give("precision mechanisms")).items,[stack(gear)]);
  const custom={...gear,name:"Mécanisme de précision",maxStack:99,itemId:"modpack:unit"};
  rows=[custom];
  assert.equal((await give("precision mechanisms")).items,undefined);
  assert.deepEqual((await give(custom.name)).items,[stack(custom)]);
  rows=[{...custom,maxStack:3}];
  assert.deepEqual((await give(custom.name)).items,[stack(rows[0])]);
});

test("ambiguities request a mod qualifier, partial guesses do not grant items",async()=>{
  const other={...gear,mod:"Other Works",itemId:"other:unit",maxStack:8};
  const rows=[...catalog,other];
  const uncertain=await ask("Give me a stack of precision mechanisms",rows);
  assert.equal(uncertain.items,undefined);
  assert.match(uncertain.message,/create:precision_mechanism.*other:unit/);
  for(const name of ["Other Works precision mechanisms","precision mechanisms from Other","other:unit"])
    assert.deepEqual((await ask("Give me a stack of "+name,rows)).items,[stack(other)]);
  assert.equal((await ask("Give me a mechanism",rows)).items,undefined);
  assert.deepEqual((await ask("Give me a stone",[stone,{...tool,itemId:"tools:stone"}])).items,[stack(stone,1)]);
});

test("give stays self only, with no command chaining, item data or permission escalation",async()=>{
  for(const request of ["/give @a stone", "slash give Steve stone","/give @s stone 1 run op", "/give @s stone[damage=1]", "/op @s","Give me thirteen stacks of stone","Give me zero stone","/give @s missing:stone"])
    assert.equal((await ask(request)).items,undefined);
  let reads=0;
  const lookup=async()=>{reads++;return catalog;};
  assert.match((await answer("/give @s stone",false,null,null,lookup)).message,/permission/);
  const agent={turn:async()=>({message:"Example",items:[{name:"stone",quantity:1,unit:"items"}]})};
  assert.equal((await answer("don't give me stone",true,agent,null,lookup)).items,undefined);
  assert.equal(reads,0);
});

test("the planner supplies spoken phrases and units only, all items resolve before a grant",async()=>{
  const names=[{name:"precision mechanisms",quantity:1,unit:"stacks"},{name:"ender pearls",quantity:20,unit:"items"}];
  const agent={turn:async({prompt})=>{
    assert.doesNotMatch(prompt,/create:precision_mechanism/);
    return {intent:"give",request:"give me a stack of precision mechanisms and twenty ender pearls",message:"Request",items:names};
  }};
  const request=rows=>ask("Give me a stack of precision mechanisms and twenty ender pearls.",rows,agent);
  assert.deepEqual((await request(catalog)).items,[stack(gear),stack(pearl),stack(pearl,4)]);
  assert.equal((await request([gear])).items,undefined);
  const last=names.pop();
  assert.equal((await request(catalog)).items,undefined);
  names.push(last);
  names[1].quantity=192;
  assert.equal((await request(catalog)).items,undefined);
  names[1]={name:"stone",quantity:1,unit:"items"};
  assert.equal((await request(catalog)).items,undefined);
});

test("a spoken conjunction within a single item stays part of its name",async()=>{
  const item={...tool,name:"Flint and Steel",itemId:"minecraft:flint_and_steel",mod:"Minecraft"};
  const agent={turn:async()=>({intent:"give",request:"give me a flint and steel",message:"",items:[{name:item.name,quantity:1,unit:"items"}]})};
  assert.deepEqual((await ask("Give me a flint and steel.",[item],agent)).items,[stack(item)]);
});

test("malformed or unavailable catalog cannot grant an item",async()=>{
  for(const rows of [[],[stone,stone],[{...stone,maxStack:0}],[{...stone,maxStack:100}],[{...stone,itemId:"mod:stone @a"}],null])
    assert.match((await ask("Give me stone",rows)).message,/couldn't read/);
});

test("a lookup waits for a fresh request ID, rejects a session change and honors cancellation",async t=>{
  const root=await mkdtemp(join(tmpdir(),"brine-catalog-")),dir=join(root,"brine");
  t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(dir);
  const h={pid:77,ready:true,time:Date.now(),session:randomUUID(),creative:false,canGive:true};
  const save=(name,data)=>writeFile(join(dir,name+".json"),JSON.stringify(data));
  await save("heartbeat",h);
  await save("catalog",{...h,id:randomUUID(),items:[stone]});
  const first=liveCatalog(root,h,AbortSignal.timeout(4000));
  let request;
  for(let i=0;i<40 && !request;i++){
    await new Promise(resolve=>setTimeout(resolve,10));
    request=await readFile(join(dir,"catalog-request.json"),"utf8").then(JSON.parse,()=>null);
  }
  assert.equal(request.session,h.session);
  await new Promise(resolve=>setTimeout(resolve,125));
  await save("catalog",{...request,items:[gear]});
  assert.deepEqual(await first,[gear]);
  const controller=new AbortController();
  const cancelled=liveCatalog(root,h,controller.signal);
  controller.abort();
  await assert.rejects(cancelled,{name:"AbortError"});
  await save("heartbeat",{...h,session:randomUUID()});
  await assert.rejects(liveCatalog(root,h),/session changed/);
});

test("profile mail is scoped to the original session, process, readiness and current mode",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"brine-voice-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,"brine"));
  const h={pid:77,ready:true,time:Date.now(),session:randomUUID(),creative:false,canGive:true};
  const save=data=>writeFile(join(dir,"brine/heartbeat.json"),JSON.stringify({...h,...data}));
  await save({time:0}); assert.equal(await heartbeat(dir),null);
  for(const change of [{session:randomUUID()},{pid:78},{ready:false},{canGive:false}]){
    await save(change);
    assert.equal(await post(dir,h,{message:"a",items:[{itemId:"minecraft:stone",count:1}]}),false);
  }
  await save({});
  assert.equal(await post(dir,h,{message:"a"}),true);
  const reply=JSON.parse(await readFile(join(dir,"brine/reply.json")));
  assert.equal(reply.session,h.session);
  assert.equal(reply.message,"a");
  assert.match(reply.id,/^[a-f0-9-]{36}$/);
});

test("read-only player state ignores stale responses and consumes only this request",async t=>{
  const root=await mkdtemp(join(tmpdir(),"brine-player-")),dir=join(root,"brine");
  t.after(()=>rm(root,{force:true,recursive:true}));
  await mkdir(dir);
  const h={pid:77,session:randomUUID(),ready:true,time:Date.now(),creative:false,canGive:false};
  const save=(name,data)=>writeFile(join(dir,name+".json"),JSON.stringify(data));
  await save("heartbeat",h);
  await save("player",{...h,id:randomUUID(),player:{level:99}});
  const pending=readPlayer(root,h,AbortSignal.timeout(4000));
  const request=join(dir,"player-request.json");
  let id;
  for(let i=0;i<100 && !id;i++){
    await new Promise(resolve=>setTimeout(resolve,10));
    id=await readFile(request,"utf8").then(text=>JSON.parse(text).id).catch(()=>null);
  }
  assert.ok(id);
  await new Promise(resolve=>setTimeout(resolve,110));
  await save("player",{...h,id,time:Date.now(),player:{level:7}});
  assert.deepEqual(await pending,{level:7});
  await assert.rejects(readFile(join(dir,"player.json")),{code:"ENOENT"});
  await save("heartbeat",{...h,session:randomUUID()});
  await assert.rejects(readPlayer(root,h,AbortSignal.timeout(3000)),/session changed/);
});
