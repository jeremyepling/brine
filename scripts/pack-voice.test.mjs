import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,writeFile,rm,mkdir} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {randomUUID} from "node:crypto";
import {repositoryVoice} from "./studio-git.mjs";
import {answer,heartbeat,post} from "./pack-voice.mjs";

function fixture() {
  const f={time:0,url:"https://github.com/jeremyepling/minecraft-world-studio.git",
    branch:"main",head:"a".repeat(40),tree:"1234",calls:[]};
  f.repo=repositoryVoice(async args=>{
    f.calls.push(args);
    return ({branch:f.branch,"rev-parse":f.head,"write-tree":f.tree,remote:f.url,diff:"one.txt",
      status:"## main","ls-remote":f.head+"\trefs/heads/main"})[args[0]]??"";
  },()=>f.time);
  return f;
}

test("Git is an exact local shortcut. No shell, model, raw flags or other repositories",async()=>{
  const f=fixture();
  for(const s of ["Git reset --hard","git push && whoami","Git push --force","Git push to main and delete it","Git commit staged as $(test)","Do not git push"])
    await f.repo.handle(s);
  assert.deepEqual(f.calls,[]);
  assert.equal(await f.repo.handle("Git status."),"## main");
  f.url="https://github.com/another-account/example.git";
  await assert.rejects(f.repo.handle("Git push"),/origin/);
  assert.ok(!f.calls.some(([c])=>c==="push"));
});

test("publish only confirmed local HEAD to its own branch and verify remote",async()=>{
  const f=fixture();
  f.branch="feature/work";
  assert.match(await f.repo.handle("Git push to main"),/Merge and test/);
  f.branch="main";
  assert.match(await f.repo.handle("Push all this to main and then update it in my Ultimate Selection."),/Git confirm/);
  assert.match(await f.repo.handle("Git confirm"),/Published/);
  await f.repo.handle("Git confirm");
  assert.deepEqual(f.calls.filter(([c])=>c==="push"),[["push","origin",f.head+":refs/heads/main"]]);
  assert.equal(f.calls.at(-1)[0],"ls-remote");
});

test("expired, cancelled, disconnected or changed proposals cannot write",async()=>{
  const f=fixture();
  const ask=()=>f.repo.handle("Git commit staged as Finish the roof");
  await ask(); f.time=31000;await f.repo.handle("Git confirm");
  await ask(); f.repo.reset();await f.repo.handle("Git confirm");
  await ask(); await f.repo.handle("Git cancel");await f.repo.handle("Git confirm");
  await ask(); f.tree="5678";await assert.rejects(f.repo.handle("Git confirm"),/changed/);
  await ask(); await assert.rejects(f.repo.handle("Git confirm",async()=>false),/session/);
  assert.ok(!f.calls.some(([c])=>c==="commit"));
  await ask(); await f.repo.handle("git confirm");
  assert.deepEqual(f.calls.at(-1),["commit","-m","Finish the roof"]);
});

test("only direct creative requests can carry validated stacks",async()=>{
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
  const h={pid:77,ready:true,time:Date.now(),session:randomUUID(),creative:true};
  const save=data=>writeFile(join(dir,"worldstudio/heartbeat.json"),JSON.stringify({...h,...data}));
  await save({time:0}); assert.equal(await heartbeat(dir),null);
  for(const change of [{session:randomUUID()},{pid:78},{ready:false},{creative:false}]){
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
