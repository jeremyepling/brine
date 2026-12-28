import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {finishNative,partCoordinates} from "./brush-design.mjs";
import {withArtisticIntent} from "./artistic-intent.mjs";
import {bridgeCells,bridgeParameters} from "../packages/geometry/bridge.ts";
import {towerCells,towerDefaults} from "../packages/geometry/tower.ts";
import {validateArtisticIntent,brushMaterials} from "../packages/geometry/painterly-materials.ts";
import {checkRun} from "./tower.mjs";

const bridge=bridgeParameters({dx:18,dy:0,dz:0});
const schema=JSON.parse(readFileSync(new URL("./tower-decision.schema.json",import.meta.url),"utf8"));
const ids=key=>schema.properties[key].enum.filter(Boolean).map(id=>({id}));
const catalog={patterns:ids("paintPattern"),surfaces:{all:"",north:""},tints:{green:""},
  materials:ids("artPalette"),treatments:ids("artTexture"),maxCells:16384,blocks:brushMaterials.map(id=>"minecraft:"+id)};
function probe() {
  const calls=[];
  return {catalog,calls,compose:async spec=>{
    calls.push(spec);
    const {material,intent,pattern,surface,tint,endpoints,xyz,savedMix}=spec;
    const mix=savedMix.length?savedMix:endpoints.length?endpoints:tint?["moss_block"]:["sandstone"];
    const slots=Array.from({length:xyz.length/3},(_,i)=>surface==="north" && i%2?"-":String(i%mix.length)).join("");
    return {material,intent,pattern:pattern||"patches",surface,tint,endpoints,mix,slots,seed:42,size:3};
  }};
}
const apply=(prior,d,brush,kind="bridge",shape={})=>finishNative(
  {...withArtisticIntent(prior,d,kind),...shape},prior,d,kind,brush);

test("ordinary requests retain the pattern on a local tint and infer a gradient from named blocks",async()=>{
  const brush=probe();
  const first=await apply(bridge,{artPalette:"warm_limestone",artTexture:"quiet"},brush);
  const saved=structuredClone(first);
  const green=await apply(first,{paintTint:"green",paintSurface:"north"},brush);
  assert.equal(brush.calls.at(-1).pattern,"patches");
  assert.deepEqual(first,saved);
  const colors=[...bridgeCells(green)].map(p=>p.material);
  assert.ok(colors.includes("moss_block") && colors.includes("sandstone"));
  assert.equal(green.artisticIntent.revision,2);
  const fade=await apply(green,{paintFrom:"minecraft:blackstone",paintTo:"moss_block"},brush);
  const layout=fade.artisticIntent.brushLayout;
  assert.equal(layout.pattern,"vertical");
  assert.equal(layout.tint,"");
  assert.equal(layout.surface,"north");
  assert.equal(fade.artisticIntent.underpaint.length,1);
  assert.deepEqual([...bridgeCells(fade)].map(({material,...p})=>p),[...bridgeCells(bridge)].map(({material,...p})=>p));
  const revised=await apply(fade,{},brush,"bridge",{arch:4});
  assert.deepEqual(brush.calls.at(-2).savedMix,layout.mix);
  assert.deepEqual(brush.calls.at(-1).savedMix,["sandstone"]);
  assert.ok([...bridgeCells(revised)].length>0);
  const replay=JSON.parse(JSON.stringify(revised));
  assert.deepEqual([...bridgeCells(replay)],[...bridgeCells(revised)]);
  await assert.rejects(apply(replay,{},{},"bridge",{width:9}),/Reconnect/);
  assert.deepEqual(await apply(replay,{},{}),replay);
});

test("a roof or bridge rail change preserves the other semantic parts",async()=>{
  for(const [base,kind,part,generate] of [[towerDefaults,"tower","roof",towerCells],[bridge,"bridge","parapet",bridgeCells]]) {
    const revised=await apply(base,{paintPart:part,paintSurface:"all",paintTint:"green"},probe(),kind);
    const before=[...generate(base)], after=[...generate(revised)];
    assert.equal(before.length,after.length);
    const n=partCoordinates(kind,base,part).length/3;
    assert.equal(after.filter(p=>p.material==="moss_block").length,n);
    assert.ok(after.every((p,i)=>p.material==="moss_block" || p.material===before[i].material));
    assert.ok(n<before.length);
  }
});

test("unsupported samples, corrupt slots and missing surfaces fail before edits",async()=>{
  const brush=probe();
  for(const d of [{paintFrom:"stone"},{paintFrom:"chest",paintTo:"moss_block"},
    {paintTint:"green",paintFrom:"stone",paintTo:"andesite"},{paintPart:"roof"},{paintSurface:"invalid"}])
    await assert.rejects(apply(bridge,d,brush));
  assert.equal(brush.calls.length,0);
  const good=await apply(bridge,{paintTint:"green"},brush);
  for(const bad of [{mix:["air"]},{mix:["command_block"]},{slots:"6"},{slots:"1"}, {part:"roof"}]) {
    const copy=structuredClone(good);
    Object.assign(copy.artisticIntent.brushLayout,bad);
    assert.throws(()=>[...bridgeCells(copy)]);
  }
  validateArtisticIntent(good.artisticIntent);
  for(const after of catalog.blocks)checkRun({x:0,y:55,z:0,top:55,before:"minecraft:air",after});
});

test("a new roof layer leaves existing weather and masonry alone, including after a descriptive revision",async()=>{
  const brush=probe();
  const bare={...towerDefaults,drips:true};
  const prior=await apply(bare,{artPalette:"red_brick",artTexture:"quiet"},brush,"tower");
  const next=await apply(prior,{paintPart:"roof",artPalette:"cool_stone",paintTint:"green"},brush,"tower");
  const walls=params=>[...towerCells(params)].filter(p=>p.y<params.height);
  assert.deepEqual(walls(next),walls(prior));
  assert.deepEqual(next.artisticIntent.regions,{walls:"red_brick",trim:"existing",roof:"cool_stone"});
  const note=await apply(next,{artFocalPoint:"the green ridge"},brush,"tower");
  assert.equal(note.artisticIntent.focalPoint,"the green ridge");
  assert.deepEqual(note.artisticIntent.regions,next.artisticIntent.regions);
  assert.deepEqual([...towerCells(note)],[...towerCells(next)]);
  assert.equal(brush.calls.length,2);
});

test("a scoped native edit over an older Studio recipe preserves its skipped slots",async()=>{
  const legacy=withArtisticIntent(bridge,{artPalette:"red_brick",artTexture:"expressive"},"bridge");
  const edited=await apply(legacy,{paintSurface:"north",paintTint:"green"},probe());
  const before=[...bridgeCells(legacy)];
  let painted=0;
  for(const [i,p] of [...bridgeCells(edited)].entries()){
    if(p.material==="moss_block")painted++;
    else assert.deepEqual(p,before[i]);
  }
  assert.ok(painted>0 && painted<before.length);
  assert.deepEqual(edited.artisticIntent.legacyBase,legacy.artisticIntent);
});
