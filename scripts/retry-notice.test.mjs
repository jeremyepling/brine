import assert from "node:assert/strict";
import test from "node:test";
import {EventEmitter} from "node:events";
import {mkdir,mkdtemp,readdir,readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {setTimeout as sleep} from "node:timers/promises";
import {CodexRuntime,retryTiming} from "./codex-runtime.mjs";
import {answer,retryDisplay} from "./pack-voice.mjs";

const error={message:"provider details should stay private",codexErrorInfo:{responseStreamDisconnected:{httpStatusCode:429}}};
const line=(fields={})=>JSON.stringify({target:"codex_core::responses_retry",fields:{
  message:"retrying response stream",turn_id:"turn",retries:1,delay:"42.999895s",http_status_code:429,...fields}});
test("only a structured 429 delay supplies an ETA",()=>{
  assert.deepEqual(retryTiming(line(),500),{turnId:"turn",attempt:1,retryAt:43500});
  assert.equal(retryTiming(line({delay:"900ms"}),0).retryAt,900);
  for(const input of ["retrying response stream","{",line({delay:"-7s"}),line({http_status_code:503}),
      line({delay:"secret"}),line({delay:"86401s"}),line({turn_id:null})])assert.equal(retryTiming(input),undefined);
});

async function exercise(events,onRetry) {
  const runtime=new CodexRuntime({});
  const server=new EventEmitter();
  const emit=(method,params)=>server.emit("notification",{method,params:{threadId:"thread",turnId:"turn",...params}});
  const timing=attempt=>server.emit("retryTiming",retryTiming(line({retries:attempt}),500));
  server.request=async method=>{
    if(method==="turn/start"){
      emit("turn/started",{turn:{id:"turn"}});
      const fail=await events(emit,timing);
      emit("turn/completed",{turn:fail?{status:"failed",error:fail}:
        {status:"completed",items:[{type:"agentMessage",text:JSON.stringify({intent:"weather",request:"clear the weather"})}]}});
      return {turn:{id:"turn"}};
    }
    assert.equal(method,"thread/unsubscribe");
  };
  runtime.connect=async()=>server;
  runtime.openThread=async()=>"thread";
  const result=await answer("clear the weather",false,runtime,new AbortController().signal,null,{canControl:true,onRetry});
  assert.equal(server.listenerCount("retryTiming"),0);
  assert.equal(server.listenerCount("notification"),0);
  return result;
}

test("pair retry records in either order, ignoring other turns and transient server errors",async()=>{
  const events=[];
  const result=await exercise((emit,timing)=>{
    emit("error",{error,willRetry:true,turnId:"stale"});
    emit("error",{error,willRetry:true,threadId:"other"});
    timing(1);
    emit("error",{error,willRetry:true});
    emit("error",{error,willRetry:true});
    timing(2);
    timing(2);
    emit("error",{error:{codexErrorInfo:"serverOverloaded"},willRetry:true});
  },e=>events.push(e));
  assert.deepEqual(events,[{attempt:1,retryAt:43500},{attempt:2,retryAt:43500}]);
  assert.deepEqual(result.action,{kind:"weather",value:"clear"});
});

test("missing retry metadata never fabricates seconds, final 429 never executes",async()=>{
  const events=[];
  const result=await exercise(async emit=>{
    emit("error",{error,willRetry:true});
    await sleep(210);
    emit("error",{error,willRetry:false});
    return error;
  },e=>events.push(e));
  assert.deepEqual(events,[{attempt:1,retryAt:undefined}]);
  assert.equal(result.action,undefined);
  assert.match(result.message,/rate limited/);
  assert.doesNotMatch(result.message,/private/);
});

test("overlay cannot survive cancellation or a completed request or publish a gameplay reply",async t=>{
  const root=await mkdtemp(join(tmpdir(),"brine-hud-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const folder=join(root,"brine");
  await mkdir(folder);
  for(const cancel of [true,false]){
    const abort=new AbortController();
    const display=retryDisplay(root,"session",abort.signal,Date.now()+90000);
    display.onRetry({retryAt:Date.now()+42000});
    const file=join(folder,"retry-session.json");
    for(let i=0;i<100 && !(await readdir(folder)).includes("retry-session.json");i++)await sleep(10);
    assert.equal(JSON.parse(await readFile(file,"utf8")).session,"session");
    if(cancel)abort.abort();
    else await display.close();
    display.onRetry({retryAt:Date.now()+2000});
    await sleep(65);
    assert.deepEqual(await readdir(folder),[]);
    await display.close();
  }
});
