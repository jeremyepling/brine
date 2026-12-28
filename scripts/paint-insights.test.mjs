import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readdir,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {guidance,ids,paletteQuery,queryAtlas,recipeRow,requestedRow} from "./paint-insights.mjs";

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

async function fixture(t) {
  const dir=await mkdtemp(join(tmpdir(),"studio-atlas-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const controller=new AbortController();
  const reply=queryAtlas(dir,["stone"],controller.signal);
  let request;
  for(let i=0;i<100 && !request;i++){
    await sleep(10);
    try {request=JSON.parse(await readFile(join(dir,"paint-request.json"),"utf8"));}
    catch(e){if(e.code!=="ENOENT")throw e;}
  }
  const {id,row}=request;
  assert.deepEqual(row,["minecraft:stone"]);
  const respond=data=>writeFile(join(dir,"paint-"+id+".json"),JSON.stringify({id,...data}));
  return {dir,controller,reply,respond};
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
