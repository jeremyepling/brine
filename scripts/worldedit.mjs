import {randomUUID} from "node:crypto";
import {mkdir,writeFile,unlink} from "node:fs/promises";
import {join} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";
import {boundsOf,checkRun,checkSite,scan} from "./tower.mjs";
import {exportSchematic} from "./schematic.mjs";

const air="minecraft:air";
const world="WorldStudioLab_minecraft:overworld";
const vector=p=>[p.x,p.y,p.z].join(", ");
const dimensions=({from,to})=>["x","y","z"].map(k=>to[k]-from[k]+1).join(", ");

function matches(runs,live,field) {
  return runs.every(r=>{
    for(let y=r.y;y<=r.top;y++) if(live.get([r.x,y,r.z].join(","))!==r[field])return false;
    return true;
  });
}

// The lab listener owns the WorldEdit console session. Never use player chat or //undo.
// null means it is safe to use checked fills. After dispatch only a verified receipt
// can complete the batch. A timeout or short paste leaves the whole footprint uncertain.
export async function placeFresh(client,plan,{local,signal,onBeforeBatch,onBatchVerified,onCommand}) {
  const {runs,origin,count}=plan;
  if(plan.previous!==null || plan.protectedCount!==0 || count<64 ||
     runs.some(r=>r.before!==air || r.after===air))return null;
  for(const r of runs) checkRun(r);
  if(count!==runs.reduce((n,r)=>n+r.top-r.y+1,0))throw Error("Inconsistent placement count.");
  const bounds=boundsOf(runs);
  signal?.throwIfAborted();
  await checkSite(client);
  const command=async command=>{
    onCommand?.(command);
    const r=await client.tool("run_command",{command});
    return r.success && Array.isArray(r.output)?r.output.join("\n"):null;
  };
  const dir=join(local,"instance/config/worldedit/schematics");
  const name="studio_fresh_"+randomUUID()+".schem",file=join(dir,name);
  await mkdir(dir,{recursive:true});
  await writeFile(file,exportSchematic(runs,origin),{flag:"wx"});
  let bound=false,masked=false,cleared=false;
  try {
    const reply=await command("///world "+world);
    if(!reply?.includes("Set the world override to "+world))return null;
    bound=true;
    if(await command("//clearclipboard")!=="Clipboard cleared.")return null;
    cleared=true;
    const load=await command("///schem load "+name);
    if(load===null || load && !/loaded.*paste/i.test(load))return null;
    // A successful command alone does not mean the async disk load succeeded.
    let ready=false;
    for(let attempt=0;attempt<20;attempt++) {
      signal?.throwIfAborted();
      const info=await command("///size -c");
      if(info?.includes("Size: ("+dimensions(bounds)+")") &&
         info.includes("Offset: ("+vector(origin)+")")) {ready=true;break;}
      if(!info?.includes("clipboard is empty"))break;
      await sleep(50);
    }
    if(!ready)return null;
    // Retain the exact authored footprint and keep blanks in the schematic transparent.
    await checkSite(client);
    if(!matches(runs,await scan(client,bounds),"before"))return null;
    masked=true;
    if(await command("///gmask minecraft:air")!=="Global mask set.")return null;
    await checkSite(client);
    signal?.throwIfAborted();
    await onBeforeBatch(runs);
    const paste=await command("///paste -a -o");
    await checkSite(client);
    const after=await scan(client,bounds);
    const counts=[count+" blocks affected",count.toLocaleString("en-US")+" blocks affected"];
    if(!paste?.includes("has been pasted at ("+vector(origin)+")") ||
       !paste.split("\n").some(line=>counts.includes(line.trim())) || !matches(runs,after,"after"))
      throw Error("Unconfirmed WorldEdit batch. Inspect the protected footprint before retrying.");
    await onBatchVerified(runs);
    return {backend:"worldedit",applied:runs,written:count,verified:count,skipped:0,conflicts:[]};
  } finally {
    const reset=async (cmd,expected)=>{
      try {
        await checkSite(client);
        if(await command(cmd)===expected)return;
      } catch {}
      console.warn("Check console WorldEdit state after "+cmd);
    };
    if(masked)await reset("///gmask","Global mask disabled.");
    if(cleared)await reset("//clearclipboard","Clipboard cleared.");
    if(bound)await reset("///world","Removed world override.");
    await unlink(file).catch(()=>console.warn("Could not remove temporary "+name));
  }
}
