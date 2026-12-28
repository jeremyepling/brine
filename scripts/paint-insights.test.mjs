import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readdir,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {guidance,ids,paletteQuery,queryAtlas,recipeRow,requestedRow,planWithBrush,catalogFromBrush} from "./paint-insights.mjs";

test("read-only study addresses a named recipe, held view or explicit blocks",()=>{
  for(const s of ["palette","palette stone bricks, andesite","What goes with this block?","Which colors match this material?"])
    assert.equal(paletteQuery(s),true,s);
  for(const s of ["Paint this tower","Change the palette to red brick","Give me 32 bricks"])
    assert.equal(paletteQuery(s),false,s);
  assert.deepEqual(requestedRow("palette warm limestone",{}),recipeRow("warm_limestone"));
  assert.deepEqual(requestedRow("palette",{},"cool_stone"),recipeRow("cool_stone"));
  assert.deepEqual(requestedRow("What goes with this block?",{hit:{id:"minecraft:stone"}},"cool_stone"),["minecraft:stone"]);
  assert.deepEqual(requestedRow("palette stone bricks, stone and gold block",{}),["stone_bricks","stone","gold_block"]);
  assert.deepEqual(ids(["stone","minecraft:oak_log[axis=y]"]),["minecraft:stone","minecraft:oak_log[axis=y]"]);
  for(const input of [[],Array(10).fill("stone"),["stone run say test"],["--class-path"],["../test"],["stone[]"]])
    assert.throws(()=>ids(input));
  assert.deepEqual(guidance({request:"Enlarge this tower"}),[]);
  assert.match(guidance({paintStudy:{},observeOnly:true}).join(" "),/action=answer/);
});

async function fixture(t,ask=(dir,signal)=>queryAtlas(dir,["stone"],signal)) {
  const dir=await mkdtemp(join(tmpdir(),"studio-atlas-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const controller=new AbortController();
  const reply=ask(dir,controller.signal);
  let request;
  for(let i=0;i<100 && !request;i++){
    await sleep(10);
    try {request=JSON.parse(await readFile(join(dir,"paint-request.json"),"utf8"));}
    catch(e){if(e.code!=="ENOENT")throw e;}
  }
  const {id,row}=request;
  if(request.op==="describe")assert.deepEqual(row,["minecraft:stone"]);
  const respond=data=>writeFile(join(dir,"paint-"+id+".json"),JSON.stringify({id,...data}));
  return {dir,controller,reply,respond,request};
}

test("the adapter passes through the loaded report and retains no copy",async t=>{
  const {dir,reply,respond}=await fixture(t);
  const report={study:{catalogOnly:false,shades:[{id:"minecraft:stone"}]},futureHint:"from the brush"};
  await respond({report});
  assert.deepEqual(await reply,report);
  assert.deepEqual(await readdir(dir),[]);
});

test("the adapter rejects a stale reply, catalog data, different materials, absence and cancellation",async t=>{
  for(const data of [
    {id:"wrong"}, {report:{study:{catalogOnly:true,shades:[{id:"minecraft:stone"}]}}},
    {report:{study:{catalogOnly:false,shades:[{id:"minecraft:gold_block"}]}}}, {error:"No mod"},null]){
    const {dir,controller,reply,respond}=await fixture(t);
    const check=assert.rejects(reply,/Mismatched|matching live|No mod|aborted/);
    if(data)await respond(data);else controller.abort();
    await check;
    assert.deepEqual(await readdir(dir),[]);
  }
});

test("discovery and native paint use separate bounded requests and discard replies",async t=>{
  const catalog={version:1,maxCells:16384,materials:[{id:"cool_stone",candidates:["minecraft:stone"]}],
    treatments:[{id:"quiet"}],patterns:[{id:"vertical"}],surfaces:{north:"front"},tints:{green:"moss"},blocks:["minecraft:stone"]};
  const discovery=await fixture(t,catalogFromBrush);
  assert.equal(discovery.request.op,"catalog");
  await discovery.respond({report:catalog});
  assert.deepEqual(recipeRow("cool_stone",await discovery.reply),["stone"]);
  assert.deepEqual(await readdir(discovery.dir),[]);
  const spec={material:"cool_stone",intent:"balanced",pattern:"vertical",surface:"north",
    tint:"",endpoints:["blackstone","moss_block"],xyz:[0,0,0,0,1,0],savedMix:[]};
  const row=["minecraft:blackstone","minecraft:moss_block"];
  for (const override of [null,{surface:"east"},{mix:[...row].reverse()},{slots:"0"},{pattern:"blend"}]){
    const {dir,reply,respond,request}=await fixture(t,(d,s)=>planWithBrush(d,s,spec));
    assert.equal(request.op,"plan");
    assert.deepEqual(request.xyz,spec.xyz);
    assert.deepEqual(request.endpoints,row);
    const report={material:spec.material,intent:spec.intent,surface:"north",pattern:"vertical",tint:"",
      mix:row,endpoints:row,slots:"01",size:3,seed:42,...override};
    const check=override ? assert.rejects(reply,/match|changed/) : reply;
    await respond({report});
    const result=await check;
    if(!override)assert.deepEqual(result.mix,spec.endpoints);
    assert.deepEqual(await readdir(dir),[]);
  }
});
