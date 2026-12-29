import {mkdir,readFile,stat,writeFile,rename,rm} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {join,resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {setTimeout as sleep} from "node:timers/promises";
import {CodexRuntime} from "./codex-runtime.mjs";
import {supplyRequest,validateSupplies,giveInput} from "./studio-supplies.mjs";
import {createVoice} from "./studio-voice.mjs";

const schema={type:"object",additionalProperties:false,required:["message","items"],properties:{
  message:{type:"string"},items:{type:"array",items:{type:"object",additionalProperties:false,
    required:["itemId","count"],properties:{itemId:{type:"string"},count:{type:"integer"}}}}}};
const stateRoot=process.env.WORLDSTUDIO_VOICE_STATE??fileURLToPath(new URL("../local/pack-voice/",import.meta.url));
export async function answer(input,canGive,agent,signal) {
  let parsed;
  try{parsed=giveInput(input);}catch(e){return {message:e.message};}
  const {request:text}=parsed;
  if(text.startsWith("/"))return {message:"For items say give me, then the amount and item."};
  const supply=supplyRequest(text);
  if(supply && !canGive)return {message:"This player needs /give permission in private singleplayer. No items added."};
  if(parsed.items)return {message:"Studio item request",items:validateSupplies(parsed.items).map(({id,count})=>({itemId:id,count}))};
  const prompt=[
    "Help a player inside a Minecraft modpack. Reply in a short sentence. You cannot inspect or edit the world, execute commands or access files.",
    supply?"Only for a clear direct request for items, translate plain stack names into Minecraft registry IDs and quantities. Split stacks as needed, at most twelve stacks, 1 to 64 per stack. Use vanilla IDs by default. Never add NBT or components. Ask if ambiguous. The game checks permissions and delivers the items. Do not claim success.":"Use items=[] for every answer. Giving items requires a direct request in private singleplayer with give permission.",
    "Player request: "+JSON.stringify(text)
  ].join("\n");
  const result=await agent.turn({prompt,schema,signal,isolated:false,onProgress:()=>{}});
  const message=String(result.message).replace(/[\u0000-\u001f§]/g," ").slice(0,300);
  if(!supply || !result.items?.length)return {message};
  const items=validateSupplies(result.items).map(({id,count})=>({itemId:id,count}));
  return {message:"Studio item request",items};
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
        const reply=await answer(text,(await heartbeat(root))?.canGive===true,agent,signal);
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
