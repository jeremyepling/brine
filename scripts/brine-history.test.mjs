import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rm,readFile,readdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {answer,decision,journal} from "./pack-voice.mjs";
import {summarize,readHistory} from "./brine-history.mjs";

test("link within one session across files, keep unconfirmed and rejected actions distinct",()=>{
  const ev=(session,event,time,props)=>({schema:1,session,id:"same",event,time,...props});
  const events=[
    ev("a","result",14,{status:"applied",message:"Added 1 Stone."}),
    ev("a","request",10,{source:"chat",world:"Home",profile:"Pack",text:"give me a stone"}),
    ev("a","decision",11,{profileKey:"riverside",kind:"give",planned:true}),
    ev("b","request",20,{world:"Hill",source:"voice"}),
    ev("b","feedback",21,{target:"same",rating:"wrong"}),
    ev("c","request",30,{world:"Hill"}),
    ev("c","result",32,{status:"refused"}),
    ev("d","request",40,{world:"Home"}),
    ev("d","decision",41,{kind:"unsupported",planned:false}),
    ev("d","result",42,{status:"replied"}),
    ev("e","result",50,{status:"applied"})
  ];
  assert.deepEqual(summarize(events).map(e=>e.status),["applied","unconfirmed","refused","unsupported"]);
  const [first]=summarize(events,{profile:"riverside"});
  assert.equal(first.durationMs,4);
  assert.equal(first.feedback,undefined);
  assert.deepEqual(summarize(events,{review:true,world:"Hill"}).map(e=>e.feedback),["wrong",undefined]);
  assert.equal(summarize(events,{from:31}).length,1);
});

test("voice and host records handle pause, bad lines, unrelated files and unavailable storage",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"brine-history-")),previous=process.env.BRINE_HISTORY_DIR;
  t.after(async()=>{
    if(previous===undefined)delete process.env.BRINE_HISTORY_DIR;
    else process.env.BRINE_HISTORY_DIR=previous;
    await rm(dir,{recursive:true,force:true});
  });
  process.env.BRINE_HISTORY_DIR=dir;
  const session=randomUUID(),id=randomUUID();
  await journal(session,id,"request",{text:"Hey brine, where am I?",source:"voice"});
  await journal(session,id,"decision",{kind:"position",route:"local"});
  const [file]=await readdir(dir);
  const before=await readFile(join(dir,file),"utf8");
  await writeFile(join(dir,"paused"),"");
  assert.equal(await journal(session,id,"request",{text:"private"}),false);
  assert.equal(await readFile(join(dir,file),"utf8"),before);
  await writeFile(join(dir,"2000-01-01-game-22.jsonl"),'{"broken"');
  await writeFile(join(dir,"unrelated.jsonl"),"skip");
  const {rows,skipped}=await readHistory(dir);
  assert.equal(skipped,1);
  assert.equal(rows.length,1);
  assert.equal(rows[0].source,"voice");
  process.env.BRINE_HISTORY_DIR=join(dir,file);
  assert.equal(await journal(session,id,"request",{text:"discard"}),false);
});

test("journal whitelists action details and records Codex for direct controls",async()=>{
  const trace={},signal=new AbortController().signal;
  const agent={turn:async({prompt})=>prompt.includes('data): "repair this"')?{intent:"repair",request:"repair this"}:{intent:"conversation",message:"An answer.",items:[]}};
  const ask=text=>answer(text,true,agent,signal,async()=>({held:randomUUID()}),{trace,canControl:true});
  const repair=decision(await ask("repair this"),trace,"test");
  assert.equal(repair.route,"codex");
  assert.equal(repair.kind,"repair");
  assert.equal("held" in repair,false);
  assert.equal(decision(await ask("what is a creeper"),trace,"test").route,"codex");
  assert.equal(decision(await ask("set impossible mode"),trace,"test").kind,"unsupported");
});

test("authority failures stay distinct from unsupported commands",async()=>{
  const trace={};
  const reply=await answer("give me a diamond",false,null,null,null,{trace});
  const d=decision(reply,trace,"test");
  assert.equal(d.reason,"permission");
  assert.equal(d.planned,false);
  const base={schema:1,time:1234,session:"game",id:"local"};
  const [row]=summarize([{...base,event:"request"},{...base,...d,event:"decision"},
    {...base,event:"result",status:"replied",message:reply.message}]);
  assert.equal(row.status,"permission");
  assert.equal(row.needsReview,true);
});

test("campaign answers are distinct from clarification and lost delivery",()=>{
  const status=(kind,reason,result="replied")=>summarize(["request","decision","result"].map((event,i)=>({
    schema:1,session:"test",id:"turn",time:10+i,event,kind,reason,status:result,planned:false
  })))[0].status;
  assert.equal(status("recommend_next_quest"),"answered");
  assert.equal(status("get_current_quest","answered"),"answered");
  assert.equal(status("get_building","clarification"),"no_action");
  assert.equal(status("get_building","answered","not_sent"),"not_sent");
  assert.equal(status("quest_map","permission"),"permission");
});
