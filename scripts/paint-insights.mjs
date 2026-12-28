import {randomUUID} from "node:crypto";
import {readFile,rename,unlink,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {painterlyPalettes} from "../packages/geometry/painterly-materials.ts";

// Only request previously approved recipe materials. The loaded mod makes every comparison.
export function recipeRow(name,catalog) {
  const material=catalog?.materials.find(m=>m.id===name);
  if(material)return material.candidates.map(id=>id.replace(/^minecraft:/,""));
  if(!Object.hasOwn(painterlyPalettes,name))throw Error("Unknown masonry recipe.");
  const {base,deepShadow,shadow,midtone,light}=painterlyPalettes[name];
  return [base,deepShadow,shadow,midtone,light];
}

export function ids(row) {
  if(!Array.isArray(row)||!row.length||row.length>9)throw Error("Choose one to nine Paintbrush swatches.");
  return row.map(name=>{
    if(typeof name!=="string"||!/^(?:minecraft:)?[a-z0-9_]{1,65}(?:\[axis=[xyz]\])?$/.test(name))
      throw Error("Use plain Minecraft block names such as stone_bricks.");
    return "minecraft:"+name.replace(/^minecraft:/,"");
  });
}

// A listener owns the lab lock. Atomic handoff and a unique reply keep stale reads out of new turns.
export async function queryAtlas(directory,swatches,signal) {
  const row=ids(swatches);
  const report=await exchange(directory,{op:"describe",row},signal);
  if(report?.study?.catalogOnly!==false || report.study.shades.map(s=>s.id).join(",")!==row.join(","))
    throw Error("Expected a matching live Block & Brush report.");
  return report;
}

export async function catalogFromBrush(directory,signal) {
  const catalog=await exchange(directory,{op:"catalog",row:[]},signal,20);
  if(catalog?.version!==1||!Array.isArray(catalog.materials)||!Array.isArray(catalog.treatments)||
      !Array.isArray(catalog.patterns)||!Array.isArray(catalog.blocks)||!catalog.surfaces||!catalog.tints||
      !Number.isSafeInteger(catalog.maxCells)||catalog.maxCells<1||catalog.maxCells>16384)
    throw Error("Unsupported paint catalog.");
  for(const material of catalog.materials)ids(material.candidates);
  return catalog;
}

export async function planWithBrush(directory,signal,{material,intent,xyz,savedMix,pattern,surface,tint,endpoints}) {
  const layout=await exchange(directory,{op:"plan",row:savedMix.length?ids(savedMix):[],material,intent,xyz,
    pattern,surface,tint,endpoints:endpoints.length?ids(endpoints):[]},signal);
  if(layout?.material!==material||layout.intent!==intent||layout.slots?.length!==xyz.length/3)
    throw Error("Brush layout does not match this design.");
  const mix=ids(layout.mix).map(id=>id.slice(10));
  if(layout.surface!==surface || layout.tint!==tint || (pattern && layout.pattern!==pattern) ||
      !Array.isArray(layout.endpoints) || layout.endpoints.map(id=>id.slice(10)).join()!==endpoints.join() ||
      (endpoints.length && (mix[0]!==endpoints[0] || mix.at(-1)!==endpoints[1])) ||
      (savedMix.length && mix.join()!==savedMix.join()))
    throw Error("Brush reply changed the requested surface, color or pattern.");
  return {...layout,mix,endpoints};
}

async function exchange(directory,payload,signal,attempts=120) {
  signal?.throwIfAborted();
  const id=randomUUID();
  const request=join(directory,"paint-request.json");
  const temp=join(directory,"paint-"+id+".request");
  const response=join(directory,"paint-"+id+".json");
  try {
    await writeFile(temp,JSON.stringify({id,...payload}),{flag:"wx"});
    await rename(temp,request);
    for(let attempt=0;attempt<attempts;attempt++){
      await sleep(100,undefined,{signal});
      let message;
      try {message=JSON.parse(await readFile(response,"utf8"));}
      catch(e){if(e.code==="ENOENT")continue;throw e;}
      if(message.id!==id)throw Error("Mismatched Block & Brush reply.");
      if(message.error)throw Error(String(message.error).slice(0,160));
      return message.report;
    }
    throw Error("No live atlas reply. Check the Studio client and Block & Brush in this lab.");
  } finally {
    for(const file of [request,temp,response])await unlink(file).catch(()=>{});
  }
}

export function paletteQuery(request) {
  return /^palette(?:\s|$)/i.test(request)||/^(what|which)\b.*\b(?:go(?:es)? with|pairs? with|complements?|match(?:es)?|works? (?:well )?with) (?:this|that) (?:block|material|stone)\b/i.test(request);
}

export function requestedRow(request,site,style,catalog) {
  const explicit=request.match(/^palette(?:\s+(.+))?$/i);
  const name=explicit?.[1]?.trim().toLowerCase().replaceAll(" ","_")??style;
  if(explicit&&name&&Object.hasOwn(painterlyPalettes,name))return recipeRow(name,catalog);
  const row=explicit?.[1]?explicit[1].toLowerCase().split(/,|\band\b/).map(s=>s.trim().replace(/\s+/g,"_")):[site.hit?.id];
  if(!row[0])throw Error("Point at a block or list swatches after @studio palette.");
  return row;
}

// Hand the model the evidence. Never infer groups, evaluate pixels, rank pairs or rescore patterns here.
export function guidance(context) {
  if(!context.paintStudy)return [];
  return [
    "Interpret this live Block & Brush north-face study for the player's artistic aim. Swatch and pair indices are zero-based. Positive lightnessChange goes lighter. Compare tint, grain, edges and shape as well as value. Explain what to group, where to break the group for emphasis, and why. Keep incompatible shapes separate. Prefer plain artistic language.",
    "Patterns compare native placements on the same 272-cell window wall. A low isolated count alone does not establish visual quality. Alternatives start at the anchor. For one swatch suggest companions without claiming they were tested together. A report is not a rendered screenshot. Do not claim a native pattern was applied.",
    ...(context.observeOnly?["Use action=answer. This is a read-only study."]:[])
  ];
}
