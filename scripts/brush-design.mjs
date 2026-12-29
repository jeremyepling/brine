import {bridgeParameters,bridgeSurfaces} from "../packages/geometry/bridge.ts";
import {towerSurfaces} from "../packages/geometry/tower.ts";
import {validateArtisticIntent} from "../packages/geometry/painterly-materials.ts";

// Match the generator's part-local iteration order, ignoring all previous material choices.
export function partCoordinates(kind,params,part) {
  if(kind==="surface") {
    const origin=params.points[0];
    return params.points.flatMap(p=>[p.x-origin.x,p.y-origin.y,p.z-origin.z]);
  }
  const plain={...params,artisticIntent:null,weathering:"none",waterline:null};
  const points=kind==="bridge"?bridgeSurfaces(bridgeParameters(plain)):towerSurfaces(plain);
  const xyz=[];
  for(const p of points)if((p.part??(p.paintable?"masonry":"roof"))===part)xyz.push(p.x,p.y,p.z);
  if(!xyz.length)throw Error("That part isn't present on this design. Choose another surface.");
  return xyz;
}

const layers=art=>art?.brushLayout?[art.brushLayout,...(art.underpaint??[])]:[];
const gradients=["vertical","horizontal"];
const effects=["ground","shadow","runoff"];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// Studio resolves references and owns bounds and replay. The brush chooses the actual blocks.
export async function finishNative(next,base,d,kind,{catalog,compose}) {
  const art=next.artisticIntent, old=base.artisticIntent;
  if(!art)return next;
  const controls=[d.paintPart,d.paintPattern,d.paintSurface,d.paintTint,d.paintFrom,d.paintTo].some(v=>v!=null);
  if(art.texture==="subtle" && !controls)return next; // Legacy four-stop layout
  if(art.texture==="subtle")throw Error("Choose a new finish to change this older paint treatment.");
  const fade=["lighten_up","darken_up"].includes(art.texture);
  const repaint=controls||d.artPalette!=null||d.artTexture!=null;
  if(!art.brushLayout && !repaint && old && !d.artStyleSource)return next;
  if(!catalog && !controls && !fade && !art.brushLayout && !old?.brushLayout)return next;
  const original=layers(d.artStyleSource?art:old);
  const shapeKeys=kind==="bridge"?["dx","dy","dz","arch","bend","width"]:["height","radius","taper","thickness","entrance","roof"];
  const resize=!!d.artStyleSource || shapeKeys.some(k=>next[k]!==base[k]);
  if(!resize && !repaint)return next;
  if(!catalog)throw Error("Reconnect Block & Brush to paint or resize this finish. No blocks changed.");
  const run=async (spec,savedMix=[])=>{
    const {material,intent,pattern,surface,tint,endpoints,part}=spec;
    const xyz=partCoordinates(kind,next,part);
    if(xyz.length/3>catalog.maxCells)throw Error("This part is too large for the loaded brush.");
    if(!Object.hasOwn(catalog.surfaces,surface) || (pattern && !catalog.patterns.some(p=>p.id===pattern)) ||
        (tint && !Object.hasOwn(catalog.tints,tint)) || !catalog.treatments.some(t=>t.id===intent) ||
        !catalog.materials.some(m=>m.id===material))throw Error("That finish isn't available from the loaded brush.");
    const layout=await compose({material,intent,pattern,surface,tint,endpoints,xyz,savedMix});
    if(layout.slots.length!==xyz.length/3 || !catalog.patterns.some(p=>p.id===layout.pattern) ||
       layout.mix.some(id=>!catalog.blocks.includes("minecraft:"+id)))throw Error("Unsupported brush reply.");
    return {...layout,part};
  };
  let stack=[];
  for(const layer of original)stack.push(resize?await run(layer,layer.mix):layer);
  if(repaint || !stack.length) {
    const prev=stack[0];
    const part=d.paintPart??prev?.part??"masonry";
    const surface=d.paintSurface??(part===prev?.part?prev.surface:"all");
    const named=d.paintFrom!=null||d.paintTo!=null;
    const endpoints=named?[d.paintFrom,d.paintTo].map(s=>s?.replace(/^minecraft:/,"")):[];
    if(named && (endpoints[0]===endpoints[1] || endpoints.some(id=>!catalog.blocks.includes("minecraft:"+id))))
      throw Error("Name two different supported solid blocks for the start and end of the fade.");
    if(named && d.paintTint && d.paintTint!=="clear")throw Error("Choose exact endpoints or a color shift for this pass.");
    // Endpoint pairs imply a gradient. Preserve the existing gradient direction for color-only follow-ups.
    const priorPattern=prev?.pattern;
    const pattern=named ? (d.paintPattern==="horizontal" || (!d.paintPattern && priorPattern==="horizontal")?"horizontal":"vertical")
      : d.paintPattern??(d.artTexture && d.artTexture!==prev?.intent?"":priorPattern??"");
    const changedPalette=d.artPalette!=null && d.artPalette!==prev?.material;
    const tint=named || d.paintTint==="clear"?"":d.paintTint??(changedPalette?"":prev?.tint??"");
    if(!named && !tint && !changedPalette && gradients.includes(pattern) && d.paintTint==null && d.artTexture==null)
      endpoints.push(...(prev?.endpoints??[]));
    const spec={material:art.palette,intent:art.texture,pattern,surface,tint,endpoints,part};
    const layout=await run(spec);
    if(!layout.slots.match(/[0-4]/))throw Error("The chosen surface has no matching paint marks. No blocks changed.");
    if(!effects.includes(layout.pattern))stack=stack.filter(l=>l.part!==part || (surface!=="all" && l.surface!==surface));
    // Existing faces store the exact expected block beneath each skipped slot.
    if(kind==="surface")stack=[];
    stack.unshift(layout);
  }
  const [brushLayout,...underpaint]=stack;
  const revised={...art,brushLayout,underpaint};
  const prior=d.artStyleSource?art:old;
  if(prior && !prior.brushLayout)revised.legacyBase=prior;
  else if(prior?.legacyBase)revised.legacyBase=prior.legacyBase;
  const regions=Object.fromEntries(Object.keys(art.regions).map(k=>[k,"existing"]));
  const regionName=part=>kind==="tower" && part==="masonry"?"walls":part;
  if(revised.legacyBase)regions[regionName("masonry")]=revised.legacyBase.palette;
  for(const layer of [...stack].reverse())regions[regionName(layer.part)]=layer.material;
  revised.regions=regions;
  if(old && repaint && !same(brushLayout,old.brushLayout))revised.revision=Math.max(old.revision+1,revised.revision);
  validateArtisticIntent(revised);
  return {...next,artisticIntent:revised};
}

export function paintSummary(art) {
  const layer=art.brushLayout;
  if(!layer)return art.texture+" "+art.palette.replaceAll("_"," ");
  const target=(layer.surface==="all"?"":layer.surface+" ")+layer.part;
  const row=layer.endpoints.length?layer.endpoints.join(" to "):layer.tint||layer.material;
  const pattern=({vertical:"bottom to top",horizontal:"across",patches:"in patches",blend:"softly blended",
    ground:"around the base",random:"speckled",shadow:"under ledges",runoff:"below openings"})[layer.pattern];
  return (target+" · "+row+" "+pattern).replaceAll("_"," ");
}
