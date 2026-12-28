import {randomUUID} from "node:crypto";
import {readFile,rename,unlink,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {painterlyPalettes} from "../packages/geometry/painterly-materials.ts";

// Only request previously approved recipe materials. The loaded mod makes every comparison.
export function recipeRow(name) {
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
  signal?.throwIfAborted();
  const row=ids(swatches), id=randomUUID();
  const request=join(directory,"paint-request.json");
  const temp=join(directory,"paint-"+id+".request");
  const response=join(directory,"paint-"+id+".json");
  try {
    await writeFile(temp,JSON.stringify({id,row}),{flag:"wx"});
    await rename(temp,request);
    for(let attempt=0;attempt<120;attempt++){
      await sleep(100,undefined,{signal});
      let message;
      try {message=JSON.parse(await readFile(response,"utf8"));}
      catch(e){if(e.code==="ENOENT")continue;throw e;}
      if(message.id!==id)throw Error("Mismatched Block & Brush reply.");
      if(message.error)throw Error(String(message.error).slice(0,160));
      const report=message.report;
      if(report?.study?.catalogOnly!==false || report.study.shades.map(s=>s.id).join(",")!==row.join(","))
        throw Error("Expected a matching live Block & Brush report.");
      return report;
    }
    throw Error("No live atlas reply. Check the Studio client and Block & Brush in this lab.");
  } finally {
    for(const file of [request,temp,response])await unlink(file).catch(()=>{});
  }
}

export function paletteQuery(request) {
  return /^palette(?:\s|$)/i.test(request)||/^(what|which)\b.*\b(?:go(?:es)? with|pairs? with|complements?|match(?:es)?|works? (?:well )?with) (?:this|that) (?:block|material|stone)\b/i.test(request);
}

export function requestedRow(request,site,style) {
  const explicit=request.match(/^palette(?:\s+(.+))?$/i);
  const name=explicit?.[1]?.trim().toLowerCase().replaceAll(" ","_")??style;
  if(explicit&&name&&Object.hasOwn(painterlyPalettes,name))return recipeRow(name);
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
