import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {aimedFace,boundary,connectedFace,planSurface,surfaceTarget} from "./existing-surface.mjs";
import {StudioState} from "./studio-state.mjs";
import {applyDesign,reverseDesign} from "./tower.mjs";

const stone="minecraft:stone", lantern="minecraft:sea_lantern", air="minecraft:air";
const pos=(x,y,z)=>({x,y,z});
const key=({x,y,z})=>[x,y,z].join(",");
const hit={...pos(0,2,0),id:stone};
const player={x:.5,eyeY:2.5,z:-3,yaw:0,pitch:0};
const tint={paintTint:"green"}, gradient={paintFrom:"blackstone",paintTo:"moss_block"};
const brush={
  catalog:{maxCells:4096,surfaces:{north:"",west:""},tints:{green:""},
    patterns:[{id:"vertical"},{id:"blend"}],materials:[{id:"cool_stone"}],treatments:[{id:"balanced"}],
    blocks:["minecraft:mossy_stone_bricks","minecraft:blackstone","minecraft:moss_block"]},
  async compose({material,intent,pattern,surface,tint,endpoints,xyz}) {
    const mix=endpoints.length?endpoints:["mossy_stone_bricks"];
    const slots=Array.from({length:xyz.length/3},(_,i)=>endpoints.length && xyz[3*i+1]>1?"1":"0").join("");
    return {material,intent,pattern:pattern||"blend",surface,tint,endpoints,seed:1,size:3,mix,slots};
  }
};

function lab(t) {
  const dir=mkdtempSync(join(tmpdir(),"studio-face-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const blocks=new Map();
  for(let x=0;x<5;x++)for(let y=1;y<=4;y++)blocks.set(key(pos(x,y,0)),stone);
  blocks.delete("1,1,0");
  blocks.set("2,3,0","minecraft:glass");
  blocks.set("4,1,0","minecraft:stone_brick_stairs[facing=north]");
  blocks.set("3,2,0","minecraft:chest[facing=north]");
  for(let z=1;z<=3;z++)blocks.set(key(pos(4,4,z)),stone);
  blocks.set("0,2,3",stone);
  const client={async tool(name,args) {
    switch(name) {
      case "get_status":return {integratedServer:true,playerCount:1};
      case "get_self":return {dimension:"minecraft:overworld",gameMode:"creative"};
      case "get_screen":return {inWorld:true,lastWorldId:"sp:WorldStudioLab"};
      case "get_blocks_region":{
        const {from,to}=args, result=[];
        for(let x=from.x;x<=to.x;x++)for(let y=from.y;y<=to.y;y++)for(let z=from.z;z<=to.z;z++){
          const p=pos(x,y,z);
          result.push({...p,state:blocks.get(key(p))??air});
        }
        return {blocks:result,count:result.length,volume:result.length};
      }
      case "run_command":{
        const [conditions,fill]=args.command.split(" run fill ");
        const [x,y,z,,top,,after,,before]=fill.split(" ");
        client.beforeWrite?.();
        for(let j=+y;j<=+top;j++) {
          assert.ok(conditions.includes("if block "+[x,j,z,before].join(" ")));
          if(blocks.get(key(pos(x,j,z)))!==before)return {success:false,resultValue:0};
        }
        for(let j=+y;j<=+top;j++)blocks.set(key(pos(x,j,z)),after);
        return {success:true,resultValue:top-y+1};
      }
      default:assert.fail(name);
    }
  }};
  let store=new StudioState(dir);
  function plan(d=tint,opts={}) {
    const site={hit,player,managed:()=>false,...opts};
    site.paintTarget=surfaceTarget(store.data,site);
    return planSurface(client,store.data,site,d,brush);
  }
  async function edit(entry,signal) {
    const undo=!entry;
    entry??=store.data.history.at(-1);
    store.begin(undo?"undo":"apply",entry);
    let result;
    try {
      result=await applyDesign(client,undo?reverseDesign(entry.applied):entry.plan,store.callbacks(signal));
      return result;
    } finally {
      store.finish(result);
      store=new StudioState(dir);
    }
  }
  return {plan,edit,blocks,client,get state(){return store.data;}};
}

test("capture the entered face and refuse a corner tie",()=>{
  assert.equal(aimedFace(hit,player),"north");
  assert.equal(aimedFace(hit,{...player,z:4,yaw:180}),"south");
  assert.equal(aimedFace(hit,{...player,x:-2,z:.5,yaw:-90}),"west");
  assert.equal(aimedFace(hit,{...player,x:2,z:.5,yaw:90}),"east");
  assert.equal(aimedFace(hit,{...player,z:.5,eyeY:5,pitch:90}),"top");
  assert.equal(aimedFace(hit,{...player,z:.5,eyeY:0,pitch:-90}),"bottom");
  assert.equal(aimedFace(hit,{...player,x:-3,yaw:-45}),null);
});

test("step across joined bends but never jump a window to the back wall",()=>{
  const live=new Map(),bounds={from:pos(-5,0,-2),to:pos(5,5,6)};
  for(let x=-4;x<=4;x++)for(let y=1;y<5;y++)for(let z=-1;z<=5;z++)live.set(key(pos(x,y,z)),air);
  for(let y=1;y<=3;y++) {
    for(let x=-2;x<=2;x++){
      if(x!==1 || y!==2)live.set(key(pos(x,y,0)),stone);
      live.set(key(pos(x,y,4)),stone);
    }
    for(let z=0;z<=4;z++)live.set(key(pos(-2,y,z)),stone);
    live.set(key(pos(-3,y,1)),stone);
  }
  const {points}=connectedFace(live,bounds,hit,"north");
  assert.equal(points.length,17);
  assert.equal(points.filter(p=>p.z===1).length,3);
  assert.ok(points.every(p=>p.z<=1));
  assert.ok(boundary(points,"north").every(p=>p.z<1));
});

test("preview is read-only, refinement after restart reuses the mask, both undos respect a player edit",async t=>{
  const l=lab(t), original=new Map(l.blocks);
  const first=await l.plan();
  assert.deepEqual(l.blocks,original);
  assert.equal(first.plan.count,16);
  assert.ok(first.plan.next.points.every(p=>p.z===0 && original.get(key(p))===stone));
  assert.equal((await l.edit(first)).verified,16);
  const tinted=new Map(l.blocks);
  l.blocks.set("0,1,0",lantern);
  const next=await l.plan(gradient,{hit:null});
  assert.equal(next.key,first.key);
  assert.deepEqual(next.plan.next.points,first.plan.next.points);
  assert.equal(next.plan.next.artisticIntent.brushLayout.pattern,"vertical");
  assert.equal(next.plan.protectedCount,1);
  assert.equal((await l.edit(next)).verified,15);
  assert.equal(l.blocks.get("0,1,0"),lantern);
  assert.equal(l.blocks.get("0,4,0"),"minecraft:moss_block");
  assert.equal(l.blocks.get("2,1,0"),"minecraft:blackstone");
  assert.equal(l.state.surfaces[first.key].params.artisticIntent.revision,2);
  assert.equal((await l.edit()).verified,15);
  tinted.set("0,1,0",lantern);
  assert.deepEqual(l.blocks,tinted);
  assert.equal(l.state.surfaces[first.key].exclude.length,1);
  assert.equal((await l.edit()).verified,15);
  original.set("0,1,0",lantern);
  assert.deepEqual(l.blocks,original);
  assert.deepEqual(l.state.surfaces,{});
});

test("two markers clip the sheet and remembered faces cannot leak beyond a smaller selection",async t=>{
  const l=lab(t);
  const opts={selection:{from:"A",to:"B"},markers:[{...hit,name:"A"}],hit:null,
    region:{from:pos(0,2,0),to:pos(1,3,0)}};
  const first=await l.plan({...tint,paintSurface:"north"},opts);
  assert.equal(first.plan.count,4);
  await l.edit(first);
  opts.region.to.x=0;
  await assert.rejects(l.plan(gradient,opts),/crosses/);
  assert.equal(l.blocks.get("0,4,0"),stone);
  const other=surfaceTarget(l.state,{hit:pos(4,4,0),player});
  assert.equal(other.saved,null);
});

test("refuse unsafe anchors, ambiguous or oversized components, registered designs and shape edits",async t=>{
  const l=lab(t);
  await assert.rejects(l.plan(tint,{hit:null}),/Aim/);
  await assert.rejects(l.plan(tint,{hit:pos(3,2,0),player:{...player,x:3.5}}),/solid/);
  await assert.rejects(l.plan(tint,{hit:{...hit,id:lantern}}),/changed/);
  await assert.rejects(l.plan({...tint,paintSurface:"outside"}),/one side/);
  await assert.rejects(l.plan({...tint,height:9}),/Shape/);
  await assert.rejects(l.plan(tint,{managed:p=>p.x===3}),/overlaps/);
  for(let x=5;x<=16;x++)l.blocks.set(key(pos(x,4,0)),stone);
  await assert.rejects(l.plan(),/continues/);
  assert.equal(l.state.history.length,0);
});

test("late conflict splits a write, cancellation journals only confirmed blocks and allows checked recovery",async t=>{
  const l=lab(t), original=new Map(l.blocks);
  const entry=await l.plan(), controller=new AbortController();
  let calls=0;
  l.client.beforeWrite=()=>{
    if(++calls===1)l.blocks.set("0,2,0",lantern);
    else if(calls===2)controller.abort();
  };
  await assert.rejects(l.edit(entry,controller.signal),{name:"AbortError"});
  assert.equal(l.state.history.at(-1).partial,true);
  assert.equal(l.state.history.at(-1).applied.length,1);
  assert.deepEqual(l.state.surfaces,{});
  await l.edit();
  original.set("0,2,0",lantern);
  assert.deepEqual(l.blocks,original);
  assert.deepEqual(l.state.history,[]);
});
