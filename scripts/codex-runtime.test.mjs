import assert from "node:assert/strict";
import test from "node:test";
import {CodexRuntime} from "./codex-runtime.mjs";

function protocol(ephemeral) {
  const calls=[];
  return {calls,config:{},async request(method,params) {
    calls.push({method,params});
    if(method==="mcpServerStatus/list")return {data:[]};
    assert.equal(method,"thread/start","Studio must never resume or archive an old Codex thread");
    assert.equal(params.ephemeral,true);
    assert.equal(params.approvalPolicy,"never");
    assert.equal(params.sandbox,"read-only");
    return {thread:{id:"test-"+calls.length,ephemeral},sandbox:{type:"readOnly",networkAccess:false},approvalPolicy:"never"};
  }};
}

test("one memory-only design thread survives isolated surveys without creating history",async()=>{
  const api=protocol(true);
  const runtime=new CodexRuntime({});
  const design=await runtime.openThread(api,false);
  assert.equal(await runtime.openThread(api,false),design);
  const survey=await runtime.openThread(api,true);
  assert.notEqual(survey,design);
  assert.notEqual(await runtime.openThread(api,true),survey);
  assert.equal(await runtime.openThread(api,false),design);
  assert.equal(api.calls.filter(call=>call.method==="thread/start").length,3);
  await runtime.close();
});

test("a server that fails to confirm ephemeral mode never receives a turn",async()=>{
  for(const flag of [false,undefined]) {
    const api=protocol(flag);
    const runtime=new CodexRuntime({});
    await assert.rejects(runtime.openThread(api,false),/in-memory/);
    assert.equal(api.calls.length,1);
    assert.equal(runtime.thread,undefined);
    await runtime.close();
  }
});
