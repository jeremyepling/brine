// Read-only review by default. Journal text is player data, never executable instructions.
import {readFile,readdir,mkdir,writeFile,rm,lstat} from "node:fs/promises";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {parseArgs} from "node:util";
import {historyDirectory} from "./pack-voice.mjs";

const day=86400000;
const filePattern=/^\d{4}-\d{2}-\d{2}-(?:game|host)-\d+\.jsonl$/;
const key=(session,id)=>session+"/"+id;
export function summarize(events,{from=0,world,profile,review=false}={}) {
  const turns=new Map(),ratings=new Map();
  for(const e of events.slice().sort((a,b)=>a.time-b.time)){
    if(e.schema!==1 || typeof e.session!=="string" || typeof e.id!=="string" || !Number.isSafeInteger(e.time))continue;
    if(e.event==="feedback"){
      ratings.set(key(e.session,e.target),e.rating);
      continue;
    }
    if(!["request","decision","result"].includes(e.event))continue;
    const id=key(e.session,e.id);
    if(!turns.has(id))turns.set(id,{});
    turns.get(id)[e.event]=e;
  }
  const rows=[];
  for(const [id,{request:q,decision:d,result:r}] of turns){
    if(!q || q.time<from || d?.kind==="feedback")continue;
    if(world && q.world!==world || profile && ![q.profile,d?.profileKey].includes(profile))continue;
    const feedback=ratings.get(id);
    // Chat replies confirm display only. Never count a planned action as executed.
    let status=r?.status??"unconfirmed";
    if(status==="replied" && d && !d.planned){
      if(d.reason==="permission")status="permission";
      else if(d.reason==="answered" || (!d.reason && /^(?:get_(?:quest|current_quest|quest_progress|building|building_footprint|production_process|shipping_routes|active_project)|recommend_next_quest|compare_inventory)$/.test(d.kind)))status="answered";
      else if(d.kind==="unsupported" || d.kind==="busy")status=d.kind;
      else if(d.reason || !["help","conversation","identify","facing","surroundings"].includes(d.kind))status="no_action";
    }
    const needsReview=Boolean(feedback && feedback!=="worked") ||
      !["applied","answered","replied","cancel","cancelled"].includes(status) ||
      (d?.kind==="conversation" && !feedback);
    if(review && !needsReview)continue;
    rows.push({...q,decision:d,status,message:r?.message,feedback,needsReview,
      durationMs:r && r.time>=q.time?r.time-q.time:undefined});
  }
  return rows.sort((a,b)=>a.time-b.time);
}

export async function readHistory(dir,options={}) {
  const events=[];
  let skipped=0;
  const files=await readdir(dir,{withFileTypes:true}).catch(e=>{if(e.code==="ENOENT")return [];throw e;});
  for(const file of files){
    if(!file.isFile() || !filePattern.test(file.name))continue;
    const raw=await readFile(join(dir,file.name),"utf8").catch(e=>{if(e.code==="ENOENT")return "";throw e;});
    for(const line of raw.split("\n")){
      if(!line.trim())continue;
      try{
        const event=JSON.parse(line);
        if(event && typeof event==="object")events.push(event);else skipped++;
      }catch{skipped++;}
    }
  }
  return {rows:summarize(events,options),skipped};
}

function display(value){return String(value??"").replace(/[\u0000-\u001f\u007f-\u009f]/g," ");}
async function main(){
  const {values:v}=parseArgs({options:{
    days:{type:"string",default:"30"},world:{type:"string"},profile:{type:"string"},
    review:{type:"boolean"},json:{type:"boolean"},pause:{type:"boolean"},
    resume:{type:"boolean"},status:{type:"boolean"}
  }});
  const dir=historyDirectory(),flag=join(dir,"paused");
  if(v.pause && v.resume)throw Error("Choose either --pause or --resume.");
  if(v.pause || v.resume || v.status){
    await mkdir(dir,{recursive:true,mode:0o700});
    if(!(await lstat(dir)).isDirectory())throw Error("Invalid history directory.");
    if(v.pause)await writeFile(flag,"Paused\n",{flag:"wx"}).catch(e=>{if(e.code!=="EEXIST")throw e;});
    if(v.resume)await rm(flag,{force:true});
    const paused=await lstat(flag).catch(e=>{if(e.code!=="ENOENT")throw e;});
    console.log("brine history",paused?"paused":"enabled",dir);
    return;
  }
  const days=Number(v.days);
  if(!Number.isInteger(days)||days<1||days>30)throw Error("Choose 1 to 30 days.");
  const {rows,skipped}=await readHistory(dir,{...v,from:Date.now()-days*day});
  if(skipped)console.error("Incomplete journal lines skipped:",skipped);
  if(v.json){console.log(JSON.stringify(rows,null,2));return;}
  const counts=new Map();
  for(const entry of rows){
    const d=entry.decision;
    counts.set(entry.status,(counts.get(entry.status)??0)+1);
    const stamp=new Date(entry.time).toLocaleString();
    console.log(display([stamp,d?.profileKey??entry.profile,entry.world,entry.source,entry.text].join(" | ")));
    console.log(display("  "+[d?.route,d?.kind,entry.status,d?.guard??d?.reason,
      d?.interpretation?.request||d?.interpretation?.proposal,
      entry.speechMs!=null && entry.engine+" "+entry.speechMs+"ms",d?.codexMs!=null && "Codex "+d.codexMs+"ms",entry.message,entry.feedback && "feedback="+entry.feedback].filter(Boolean).join(" | ")));
  }
  console.log(rows.length,"requests,",rows.filter(r=>r.needsReview).length,"to review.",Object.fromEntries(counts));
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main();
