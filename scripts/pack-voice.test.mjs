import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,writeFile,rm,mkdir} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {randomUUID} from "node:crypto";
import {answer,heartbeat,post} from "./pack-voice.mjs";

test("spoken slash give and ordinary item requests have the same scope",async()=>{
  let heard;
  const items=[{itemId:"minecraft:stone",count:4}];
  const agent={turn:async({prompt})=>{heard=prompt;return {message:"Request",items};}};
  assert.deepEqual((await answer("slash give me four stone",true,agent)).items,items);
  assert.match(heard,/give me four stone/);
  assert.deepEqual((await answer("/give @s stone 4",true,null)).items,items);
  assert.deepEqual((await answer("/give @s create:precision_mechanism",true,null)).items,[{itemId:"create:precision_mechanism",count:1}]);
});

test("give is self only, with no command chaining or item data",async()=>{
  for(const request of ["/give @a stone", "slash give Steve stone","/give @s stone 65","/give @s stone 1 run op", "/give @s stone[damage=1]", "/op @s"])
    assert.equal((await answer(request,true,null)).items,undefined);
  assert.match((await answer("/give @s stone",false,null)).message,/permission/);
});

test("only direct permitted requests can carry validated stacks",async()=>{
  const items=[{itemId:"minecraft:stone",count:4}];
  const agent={turn:async()=>({message:"Example",items})};
  assert.deepEqual((await answer("give me four stone",true,agent)).items,items);
  assert.equal((await answer("give me four stone",false,agent)).items,undefined);
  assert.equal((await answer("don't give me anything",true,agent)).items,undefined);
  items[0].itemId="stone run op @s";
  await assert.rejects(answer("give me stone",true,agent),/plain/);
});

test("profile mail is scoped to the original session, process, readiness and current mode",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"studio-voice-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,"worldstudio"));
  const h={pid:77,ready:true,time:Date.now(),session:randomUUID(),creative:false,canGive:true};
  const save=data=>writeFile(join(dir,"worldstudio/heartbeat.json"),JSON.stringify({...h,...data}));
  await save({time:0}); assert.equal(await heartbeat(dir),null);
  for(const change of [{session:randomUUID()},{pid:78},{ready:false},{canGive:false}]){
    await save(change);
    assert.equal(await post(dir,h,{message:"a",items:[{itemId:"minecraft:stone",count:1}]}),false);
  }
  await save({});
  assert.equal(await post(dir,h,{message:"a"}),true);
  const reply=JSON.parse(await readFile(join(dir,"worldstudio/reply.json")));
  assert.equal(reply.session,h.session);
  assert.equal(reply.message,"a");
  assert.match(reply.id,/^[a-f0-9-]{36}$/);
});
