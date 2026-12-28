import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {placeFresh} from "./worldedit.mjs";

function lab(t,override=()=>{}) {
  const local=mkdtempSync(join(tmpdir(),"studio-we-"));
  t.after(()=>rmSync(local,{recursive:true,force:true}));
  const events=[];
  const runs=Array.from({length:8},(_,x)=>({x,y:100,z:0,top:107,before:"minecraft:air",after:"minecraft:stone_bricks"}));
  const plan={origin:{x:0,y:100,z:0},previous:null,runs,count:64,protectedCount:0};
  const control=new AbortController();
  let pasted=false;
  const client={async tool(name,args) {
    const cmd=args?.command;
    if(cmd)events.push(cmd);
    const changed=override({name,args,cmd,pasted,control});
    if(changed!==undefined)return changed;
    if(name==="get_status")return {integratedServer:true,playerCount:1};
    if(name==="get_screen")return {inWorld:true,lastWorldId:"sp:WorldStudioLab"};
    if(name==="get_self")return {dimension:"minecraft:overworld",gameMode:"creative"};
    if(name==="get_blocks_region"){
      const blocks=[];
      for(const {x,z,before,after} of runs)for(let y=args.from.y;y<=args.to.y;y++)blocks.push({x,y,z,state:pasted?after:before});
      return {count:blocks.length,volume:blocks.length,blocks};
    }
    assert.equal(name,"run_command");
    const results={
      "///world WorldStudioLab_minecraft:overworld":["Set the world override to WorldStudioLab_minecraft:overworld"],
      "///world":["Removed world override."],
      "//clearclipboard":["Clipboard cleared."],
      "///gmask minecraft:air":["Global mask set."],
      "///gmask":["Global mask disabled."],
      "///size -c":["Offset: (0, 100, 0)","Size: (8, 8, 1)"],
      "///paste -a -o":["The clipboard has been pasted at (0, 100, 0)","64 blocks affected"]
    };
    if(cmd==="///paste -a -o")pasted=true;
    if(cmd.startsWith("///schem load "))return {success:true,output:[]};
    assert.ok(Object.hasOwn(results,cmd),cmd);
    return {success:true,output:results[cmd]};
  }};
  const run=options=>placeFresh(client,{...plan,...options},{local,signal:control.signal,
    onBeforeBatch:()=>events.push("started"),onBatchVerified:()=>events.push("verified")});
  return {run,events,local};
}

test("one air-masked transparent paste between journal records, with session and file cleanup",async t=>{
  const {run,events,local}=lab(t);
  assert.equal((await run()).verified,64);
  assert.deepEqual(events.slice(-7),["///gmask minecraft:air","started","///paste -a -o","verified","///gmask","//clearclipboard","///world"]);
  assert.deepEqual(readdirSync(join(local,"instance/config/worldedit/schematics")),[]);
});

test("a revision, occupied design, undo, or small placement remains on the guarded route",async t=>{
  const {run,events}=lab(t);
  for(const edit of [{previous:{}},{protectedCount:1},{previous:undefined},{count:12}])
    assert.equal(await run(edit),null);
  assert.deepEqual(events,[]);
});

test("console acknowledgement is insufficient for load, mask, size or origin",async t=>{
  for(const prefix of ["///world ","///schem load","///gmask ","///size","//clearclipboard"]){
    const {run,events}=lab(t,({cmd})=>cmd?.startsWith(prefix)?{success:true,output:["Offset: (30, 100, 0)","Size: (8, 8, 1)"]}:undefined);
    assert.equal(await run(),null);
    assert.ok(!events.includes("started"));
    assert.ok(!events.includes("///paste -a -o"));
  }
});

test("pause or cancellation before commit never starts a batch",async t=>{
  const {run,events}=lab(t,({cmd,control})=>{if(cmd==="///gmask minecraft:air")control.abort()});
  await assert.rejects(run(),{name:"AbortError"});
  assert.ok(!events.includes("started"));
  assert.ok(events.includes("///gmask"));
});

test("lost reply, short paste or divergent readback stay uncertain without automatic fallback",async t=>{
  for(const failure of ["lost","partial","mismatch"]){
    const {run,events}=lab(t,({cmd,pasted,name,args})=>{
      if(cmd==="///paste -a -o"){
        if(failure==="lost")throw Error("lost");
        if(failure==="partial")return {success:true,output:["The clipboard has been pasted at (0, 100, 0)","63 blocks affected"]};
      }
      if(name==="get_blocks_region"&&pasted&&failure==="mismatch"){
        const blocks=Array.from({length:32},(_,i)=>({x:i%8,y:args.from.y+Math.floor(i/8),z:0,state:"minecraft:gold_block"}));
        return {count:32,volume:32,blocks};
      }
    });
    await assert.rejects(run(),/lost|Unconfirmed/);
    assert.equal(events.filter(c=>c==="///paste -a -o").length,1);
    assert.ok(events.includes("started")&&!events.includes("verified"));
    assert.ok(events.includes("///gmask"));
  }
});
