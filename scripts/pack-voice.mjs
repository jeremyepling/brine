import {mkdir,readFile,stat,writeFile,rename,rm} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {join,resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {setTimeout as sleep} from "node:timers/promises";
import {CodexRuntime} from "./codex-runtime.mjs";
import {supplyRequest,planPackSupplies,simpleGive,giveInput} from "./studio-supplies.mjs";
import {createVoice} from "./studio-voice.mjs";

const schema={type:"object",additionalProperties:false,required:["message","items"],properties:{
  message:{type:"string"},items:{type:"array",items:{type:"object",additionalProperties:false,
    required:["name","quantity","unit"],properties:{
      name:{type:"string"},quantity:{type:"integer"},unit:{enum:["items","stacks"],type:"string"}
    }}}}};
const stateRoot=process.env.WORLDSTUDIO_VOICE_STATE??fileURLToPath(new URL("../local/pack-voice/",import.meta.url));

export async function answer(input,canGive,agent,signal,lookup) {
  let parsed;
  try{parsed=giveInput(input,{pack:true});}catch(e){return {message:e.message};}
  const {request:text}=parsed;
  if(text.startsWith("/"))return {message:"For items say give me, then the amount and item."};
  const supply=supplyRequest(text);
  if(supply && !canGive)return {message:"This player needs /give permission in private singleplayer. No items added."};
  let requests;
  if(supply) {
    requests=parsed.items?.map(({itemId,count})=>({
      name:itemId.includes(":")?itemId:"minecraft:"+itemId,quantity:count,unit:"items"
    }))??simpleGive(text);
  }
  if(!requests) {
    const prompt=[
      "Help a player inside a Minecraft modpack. Reply in a short sentence. You cannot inspect or edit the world, execute commands or access files.",
      supply?"Extract each exact item name phrase from the request, including the mod qualifier if spoken. Do not translate or invent item IDs. Return a separate entry for each item with a whole quantity and unit items or stacks. Preserve stack counts literally: two stacks means quantity 2, unit stacks. Never infer the stack limit. Default to one item. If any part is unclear return items=[] and ask for clarification. Never claim delivery.":"Use items=[] for every answer.",
      "Player request: "+JSON.stringify(text)
    ].join("\n");
    const result=await agent.turn({prompt,schema,signal,isolated:false,onProgress:()=>{}});
    const message=String(result.message).replace(/[\u0000-\u001f§]/g," ").slice(0,300);
    if(!supply || !result.items?.length)return {message};
    // The planner only extracts spoken phrases. A previous turn cannot introduce a new item.
    if(!completeExtraction(text,result.items))
      return {message:"Please repeat the item names, amounts and any mod names."};
    requests=result.items;
  }
  try{
    const catalog=await lookup(signal);
    signal?.throwIfAborted();
    return planPackSupplies(catalog,requests);
  }catch(e){
    if(signal?.aborted)throw e;
    return {message:"I couldn't read the current item registry. Stay in the game and try again. No items added."};
  }
}

// Require distinct mentions, and a named item in every part of a spoken list.
// Mark entire names first so a conjunction in "flint and steel" stays intact.
function completeExtraction(text,items) {
  if(!Array.isArray(items))return false;
  const normalize=s=>s.toLowerCase().replace(/[.!?]+(?=\s|$)/g,"").replace(/\s+/g," ").trim();
  let rest=" "+normalize(text).replace(/^(?:(?:hey|hi|studio|codex|please|okay|ok)[,\s]+)+/,"")
    .replace(/,?\s+please$/,"").replace(/[,;]\s*/g," , ")+" ";
  for(const item of items) {
    if(typeof item?.name!=="string" || !item.name.trim())return false;
    const mention=" "+normalize(item.name).replace(/[,;]\s*/g," , ")+" ";
    if(!rest.includes(mention))return false;
    rest=rest.replace(mention," \0 ");
  }
  return rest.split(/\s*(?:,(?:\s+and\b)?|\band\b|\bplus\b)\s*/).every(part=>part.includes("\0"));
}

// A new request for every grant picks up the current language, loaded items and stack components.
// Only a reply to this nonce from this player's current session can authorize the lookup.
export async function liveCatalog(root,session,signal) {
  const dir=join(root,"worldstudio"),id=randomUUID(),time=Date.now();
  const tmp=join(dir,id+".tmp"),target=join(dir,"catalog.json");
  async function check() {
    signal?.throwIfAborted();
    const h=await heartbeat(root);
    if(!sameSession(session,h) || !h.ready || !h.canGive)throw Error("Studio session changed.");
  }
  await check();
  try{
    await writeFile(tmp,JSON.stringify({session:session.session,id,time}),{flag:"wx"});
    await rename(tmp,join(dir,"catalog-request.json"));
  }finally{await rm(tmp,{force:true});}
  let previous;
  while(Date.now()-time<15000){
    await sleep(100,undefined,{signal});
    await check();
    const meta=await stat(target).catch(()=>null);
    if(!meta || meta.mtimeMs===previous)continue;
    if(meta.size>64*1024*1024)throw Error("Item registry exceeds the local limit.");
    previous=meta.mtimeMs;
    const reply=JSON.parse(await readFile(target,"utf8"));
    if(reply.id!==id || reply.session!==session.session)continue;
    if(!Number.isSafeInteger(reply.time) || reply.time<time-2000 || reply.time>Date.now()+2000 ||
        Date.now()-time>=15000)throw Error("Stale registry.");
    await check();
    return reply.items;
  }
  throw Error("Item registry timed out.");
}

export async function heartbeat(root,now=Date.now()) {
  try {
    const file=join(root,"worldstudio","heartbeat.json");
    if((await stat(file)).size>4096)return null;
    const h=JSON.parse(await readFile(file,"utf8"));
    if(!Number.isSafeInteger(h.time) || Math.abs(now-h.time)>2500 || !Number.isSafeInteger(h.pid) || h.pid<=0 ||
       typeof h.session!=="string" || !/^[a-f0-9-]{36}$/i.test(h.session) || typeof h.ready!=="boolean" ||
       typeof h.creative!=="boolean")return null;
    return h;
  }catch{return null;}
}
export function sameSession(a,b){return Boolean(a && b && a.pid===b.pid && a.session===b.session);}

export async function post(root,session,data) {
  const dir=join(root,"worldstudio"),file=join(dir,"reply.json");
  // Keep the previous reply intact until consumed. Expired files are safe to replace.
  for(let retry=0;retry<20;retry++) {
    const pending=await stat(file).catch(()=>null);
    if(!pending || Date.now()-pending.mtimeMs>15000)break;
    if(retry===19)return false;
    await sleep(100);
  }
  const current=await heartbeat(root);
  if(!sameSession(session,current) || !current.ready || data.items && current.canGive!==true)return false;
  const id=randomUUID(),tmp=join(dir,id+".tmp");
  try{
    await writeFile(tmp,JSON.stringify({...data,id,time:Date.now(),session:session.session}),{flag:"wx"});
    await rename(tmp,file);
    return true;
  }finally{await rm(tmp,{force:true});}
}

async function attach(root,key,h) {
  const directory=join(stateRoot,key);
  await mkdir(directory,{recursive:true});
  try{await writeFile(join(directory,"voice.json"),JSON.stringify({voice:true,key:key==="fabric-2612"?"F7":"F8"}),{flag:"wx"});}
  catch(e){if(e.code!=="EEXIST")throw e;}
  const agent=new CodexRuntime({}),abort=new AbortController();
  const authorize=async()=>{
    const current=await heartbeat(root);
    return !abort.signal.aborted && sameSession(h,current) && current.ready;
  };
  let sending=Promise.resolve(),turn;
  function send(data) {
    sending=sending.then(()=>post(root,h,data)).catch(()=>false);
    return sending;
  }
  const voice=createVoice({directory,instanceDirectory:root,packPid:h.pid,authorize,
    onStatus:message=>send({message}),
    async onText(input) {
      const text=input.replace(/^@?studio\b[:,]?\s*/i,"").replace(/[.!?]+$/,"").trim();
      if(!text || !await authorize())return;
      if(/^cancel$/i.test(text)){turn?.abort();return;}
      if(turn)return;
      turn=new AbortController();
      try{
        const signal=AbortSignal.any([abort.signal,turn.signal,AbortSignal.timeout(90000)]);
        const reply=await answer(text,(await heartbeat(root))?.canGive===true,agent,signal,
          cancel=>liveCatalog(root,h,cancel));
        if(!signal.aborted && await authorize())await send(reply);
      }catch(e){
        if(!abort.signal.aborted)await send({message:e.name==="AbortError"?"Studio request cancelled.":"Studio could not complete the request. Check the local voice host and Codex sign-in."});
      }finally{turn=null;}
    }});
  voice.connect();
  await send({message:await voice.configure("voice","status")});
  return {root,h,async close(){abort.abort();await voice.close();await agent.close();}};
}

// Workbench provides enrolled game directories. The pack cannot request a shell, repository or host.
export async function watch(profiles,signal) {
  const active=new Map();
  try{
    while(!signal.aborted){
      for(const [key,root] of Object.entries(profiles)){
        if(!/^[a-z0-9-]+$/.test(key))throw Error("Invalid Studio profile.");
        const h=await heartbeat(root),old=active.get(key);
        if(old && !sameSession(h,old.h)){await old.close();active.delete(key);}
        if(h?.ready && !active.has(key))active.set(key,await attach(root,key,h));
      }
      await sleep(active.size?450:1200);
    }
  }finally{for(const app of active.values())await app.close();}
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const config=JSON.parse((await readFile(process.argv[2],"utf8")).replace(/^\uFEFF/,""));
  const stop=new AbortController();
  // A successful main deployment switches hosts between runs without killing unrelated Node processes.
  const marker=process.env.WORLDSTUDIO_REVISION_FILE;
  if(marker)setInterval(async()=>{
    try{if((await readFile(marker,"utf8")).trim()!==process.env.WORLDSTUDIO_REVISION)stop.abort();}
    catch{stop.abort();}
  },2500).unref();
  for(const event of ["SIGINT","SIGTERM"])process.on(event,()=>stop.abort());
  await watch(config,stop.signal);
}
