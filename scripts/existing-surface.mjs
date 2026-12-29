import {randomBytes} from "node:crypto";
import {brushMaterials} from "../packages/geometry/painterly-materials.ts";
import {inside} from "./studio-session.mjs";
import {appendRun,boundsOf,checkSite,scan} from "./tower.mjs";
import {withArtisticIntent} from "./artistic-intent.mjs";
import {finishNative} from "./brush-design.mjs";

const axes=["x","y","z"];
const faces={north:["z",-1],south:["z",1],west:["x",-1],east:["x",1],top:["y",1],bottom:["y",-1]};
const key=p=>[p.x,p.y,p.z].join(",");
const shift=(p,axis,d)=>({...p,[axis]:p[axis]+d});
const point=({x,y,z})=>({x,y,z});
const air=new Set(["minecraft:air","minecraft:cave_air","minecraft:void_air"]);
const plain=new Set(brushMaterials.map(id=>"minecraft:"+id));
const narrow="Mark two corners and use @studio select A to B to limit the surface.";
const span=points=>boundsOf(points.map(p=>({...p,top:p.y})));
const adjacent=function*(p,dims) {
  for(const axis of dims)for(const d of [-1,1])yield shift(p,axis,d);
};

// Recover the entered cube face from the captured eye ray, independent of where the player looks later.
export function aimedFace(hit,player) {
  if(!hit || !player)return null;
  const yaw=player.yaw*Math.PI/180, pitch=player.pitch*Math.PI/180;
  const ray={x:-Math.sin(yaw)*Math.cos(pitch),y:-Math.sin(pitch),z:Math.cos(yaw)*Math.cos(pitch)};
  const eye={...player,y:player.eyeY};
  let entry=-Infinity,exit=Infinity,face=null;
  for(const axis of axes) {
    const v=ray[axis], near=hit[axis]-eye[axis];
    if(Math.abs(v)<1e-8) {
      if(near>0 || near < -1)return null;
      continue;
    }
    const t=(near+(v<0?1:0))/v;
    if(t>entry+1e-6) {
      entry=t;
      face=Object.keys(faces).find(f=>faces[f][0]===axis && faces[f][1]===-Math.sign(v));
    } else if(Math.abs(t-entry)<1e-6)face=null;
    exit=Math.min(exit,(near+(v>0?1:0))/v);
  }
  return entry>=0 && entry<=exit ? face : null;
}

export function surfaceAt(surfaces,p) {
  if(!p)return null;
  return Object.keys(surfaces).find(k=>surfaces[k].params.points.some(v=>key(v)===key(p)));
}

export function surfaceTarget(state,site) {
  const marker=site.markers?.find(m=>m.name===site.selection?.from);
  const aim=site.hit && (!site.region || inside(site.region,site.hit)) ? site.hit : null;
  const anchor=site.selection && !site.selection.to ? marker : aim??marker;
  const current=surfaceAt(state.surfaces,anchor);
  const saved=current??(!site.selection && !site.hit && state.surfaces[state.selected]?state.selected:null);
  const remembered=state.surfaces[saved];
  const art=remembered?.params.artisticIntent, layer=art?.brushLayout;
  // The planner needs the finish and direction, not thousands of per-block slot indices.
  const finish=art && {palette:art.palette,texture:art.texture,revision:art.revision,
    atmosphere:art.atmosphere,focalPoint:art.focalPoint,pattern:layer?.pattern,tint:layer?.tint,endpoints:layer?.endpoints};
  return {anchor,face:remembered?.params.face??(anchor===aim?aimedFace(aim,site.player):null),
    saved:saved??null,original:remembered?.params.original,blocks:remembered?.params.points.length,
    finish};
}

function surveyBox(anchor,region) {
  const from={},to={};
  for(const axis of axes) {
    const radius=axis==="y"?20:16;
    from[axis]=region?region.from[axis]-1:anchor[axis]-radius;
    to[axis]=region?region.to[axis]+1:anchor[axis]+radius;
  }
  from.y=Math.max(-64,from.y);
  to.y=Math.min(319,to.y);
  if(axes.some(a=>to[a]-from[a]> (a==="y"?55:63)))throw Error("Use a smaller surface selection.");
  return {from,to};
}

// A six-connected component keeps disconnected walls separate. Work on one exact safe full-block
// state at a time. The brush receives only the exposed sheet, never a whole building or fill box.
export function connectedFace(live,bounds,anchor,face,region) {
  if(!Object.hasOwn(faces,face))throw Error("Which face should I paint? Aim at it or name a compass direction.");
  const original=live.get(key(anchor));
  if(!plain.has(original))throw Error("Aim at plain solid masonry. Detailed, functional and unsupported blocks stay protected.");
  if(anchor.id && original!==anchor.id)throw Error("The aimed block changed. Aim at the surface again.");
  const [axis,sign]=faces[face], plane=axes.filter(a=>a!==axis);
  const line=p=>plane.map(a=>p[a]).join(",");
  const front=new Map(), seen=new Set([key(anchor)]), queue=[point(anchor)];
  for(const p of queue) {
    if(!inside(bounds,p) || region && !inside(region,p))throw Error("Aim within the selected region.");
    if(!region && axes.some(a=>p[a]===bounds.from[a] || p[a]===bounds.to[a]))
      throw Error("This material continues beyond the survey. "+narrow);
    const q=front.get(line(p));
    if(!q || sign*(p[axis]-q[axis])>0)front.set(line(p),p);
    for(const n of adjacent(p,axes)) {
      const k=key(n);
      if(!seen.has(k) && (!region || inside(region,n)) && live.get(k)===original) {
        seen.add(k);queue.push(n);
        if(queue.length>16384)throw Error("Too much connected material. "+narrow);
      }
    }
  }
  const visible=p=>p && air.has(live.get(key(shift(p,axis,sign))));
  const first=front.get(line(anchor));
  if(!visible(first) || key(first)!==key(anchor))
    throw Error("Aim at an exposed block on the requested "+face+" face.");
  // Cross a bend only along solid steps. A far wall seen through a window cannot bridge an air gap.
  const points=[first], visited=new Set([line(first)]);
  for(const p of points)for(const n of adjacent(p,plane)) {
    const id=line(n), q=front.get(id);
    if(visited.has(id) || !visible(q))continue;
    const near=sign*(p[axis]-q[axis])>0?p:q;
    const gap=Math.abs(p[axis]-q[axis]);
    if(gap>4)continue;
    let joined=true;
    for(let i=1;i<=gap;i++)if(!seen.has(key(shift(near,axis,-sign*i))))joined=false;
    if(joined){visited.add(id);points.push(q);}
  }
  if(points.length<2)throw Error("Only one matching block is visible. Aim at the main surface or select two corners.");
  if(points.length>4096)throw Error("Choose a smaller section of this face. "+narrow);
  points.sort((a,b)=>a.x-b.x || a.z-b.z || a.y-b.y);
  return {points,original,face};
}

export function boundary(points,face) {
  const [axis,sign]=faces[face], plane=axes.filter(a=>a!==axis);
  const set=new Set(points.map(key));
  const edge=points.filter(p=>[...adjacent(p,plane)].some(n=>!set.has(key(n))));
  return edge.filter((_,i)=>i%Math.ceil(edge.length/64)===0).map(p=>{
    const center={x:p.x+.5,y:p.y+.5,z:p.z+.5};
    return shift(center,axis,.57*sign);
  });
}

function excludedKeys(spans) {
  const excluded=new Set();
  for(const r of spans)for(let y=r.y;y<=r.top;y++)excluded.add(key({...r,y}));
  return excluded;
}

export async function planSurface(client,state,site,d,brush,signal) {
  if(!brush.catalog)throw Error("Connect Block & Brush before painting an existing surface.");
  if(d.paintPart && d.paintPart!=="masonry")throw Error("Aim at one exposed surface to paint it directly.");
  if(d.artStyleSource || d.light || d.drips || d.roofFinish || d.weathering && d.weathering!=="none" ||
     [d.height,d.radius,d.thickness,d.taper,d.roof,d.entrance,d.width,d.arch,d.bend].some(v=>v!=null))
    throw Error("I can repaint the exposed blocks here. Shape changes need a registered design.");
  if(![d.paintFrom,d.paintTo,d.paintTint,d.artPalette,d.artTexture,d.paintPattern].some(v=>v!=null))
    throw Error("What color, pattern or gradient would you like on this surface?");
  const target=site.paintTarget;
  const before=state.surfaces[target.saved]??null;
  if(d.paintSurface==="all" || d.paintSurface==="outside")throw Error("Choose one side to paint first, such as the north face.");
  const anchor=target.anchor;
  if(!before && !anchor)throw Error("Aim at a wall or select a marker on it first.");
  const face=d.paintSurface??target.face;
  if(!Object.hasOwn(faces,face))throw Error("Which side should I paint? Aim at one face or name a direction.");
  if(before && face!==before.params.face)throw Error("Aim at the new side first. I kept the saved face unchanged.");
  if(site.pointed && !before)throw Error("This is a registered design. Ask to paint its walls or roof.");
  await checkSite(client);
  signal?.throwIfAborted();
  const bounds=before ? surveyBox(null,before.bounds) : surveyBox(anchor,site.region);
  const live=await scan(client,bounds);
  signal?.throwIfAborted();
  const {points,original}=before?.params??connectedFace(live,bounds,anchor,face,site.region);
  const designBounds=span(points),origin=designBounds.from;
  if(site.region && points.some(p=>!inside(site.region,p)))throw Error("The saved face crosses this selection. Select the full face or clear the selection.");
  if(!before) {
    const claimed=new Set(Object.values(state.surfaces).flatMap(s=>s.params.points.map(key)));
    if(points.some(p=>claimed.has(key(p)) || site.managed(p)))throw Error("That surface overlaps another saved design. "+narrow);
  }
  const excluded=[...(before?.exclude??[]),...(state.uncertainSpans??[])];
  const skip=excludedKeys(excluded);
  const [axis,sign]=faces[face];
  const expected=before?.params.expected??points.map(()=>original);
  const updated=[...expected],runs=[],newlyExcluded=[];
  const base=before?.params??{points,face,original};
  const decision={...d,paintPart:"masonry",paintSurface:face,artTexture:d.artTexture==="subtle"?"quiet":d.artTexture};
  const next=await finishNative(withArtisticIntent(base,decision,"surface"),base,decision,"surface",brush);
  const layout=next.artisticIntent.brushLayout;
  let protectedCount=0;
  for(const [i,p] of points.entries()) {
    if(skip.has(key(p))) {protectedCount++;continue;}
    if(live.get(key(p))!==expected[i] || !air.has(live.get(key(shift(p,axis,sign))))) {
      protectedCount++;appendRun(newlyExcluded,p);continue;
    }
    const slot=layout.slots[i];
    if(slot==="-")continue;
    const after="minecraft:"+layout.mix[Number(slot)];
    if(!plain.has(after))throw Error("Unsupported surface material.");
    updated[i]=after;
    if(after!==expected[i])appendRun(runs,{...p,before:expected[i],after});
  }
  const count=runs.reduce((sum,r)=>sum+r.top-r.y+1,0);
  return {kind:"surface",key:target.saved??"surface-"+randomBytes(6).toString("hex"),before,designBounds,
    plan:{origin,previous:before?.params??null,next:{...next,expected:updated},bounds:designBounds,runs,count,
      protectedCount,excluded:[...(before?.exclude??[]),...newlyExcluded]}};
}
