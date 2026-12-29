import {mkdir,readFile,stat,writeFile,rename,rm} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {join,resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {setTimeout as sleep} from "node:timers/promises";
import {CodexRuntime} from "./codex-runtime.mjs";
import {spokenInteger,supplyRequest,planPackSupplies,simpleGive,giveInput,enchantingRequest,planEnchantments} from "./studio-supplies.mjs";
import {createVoice} from "./studio-voice.mjs";

const schema={type:"object",additionalProperties:false,required:["message","items"],properties:{
  message:{type:"string"},items:{type:"array",items:{type:"object",additionalProperties:false,
    required:["name","quantity","unit"],properties:{
      name:{type:"string"},quantity:{type:"integer"},unit:{enum:["items","stacks"],type:"string"}
    }}}}};
const stateRoot=process.env.WORLDSTUDIO_VOICE_STATE??fileURLToPath(new URL("../local/pack-voice/",import.meta.url));

// Only these intents can reach the integrated server. A chat answer, including
// anything returned by Codex, can never be a command. Keep version spelling in Java.
const switches={
  doFireTick:["fire tick","fire spread","fire ticks","fire spreading"],
  doDaylightCycle:["daylight cycle","day night cycle","time progression","advance time"],
  doWeatherCycle:["weather cycle","weather changes","advance weather"],
  keepInventory:["keep inventory","keep my inventory","keep inventory on death"],
  mobGriefing:["mob griefing","mob damage to blocks"],
  doMobSpawning:["mob spawning","natural mob spawning"],
  fallDamage:["fall damage"],fireDamage:["fire damage"],drowningDamage:["drowning damage"],
  freezeDamage:["freeze damage","freezing damage"],doImmediateRespawn:["immediate respawn","instant respawn"],
  naturalRegeneration:["natural regeneration","natural healing"],doMobLoot:["mob loot","mob drops"],
  doTileDrops:["tile drops","block drops"],doEntityDrops:["entity drops"],
  showDeathMessages:["death messages","show death messages"],doInsomnia:["insomnia","phantom spawning"],
  doPatrolSpawning:["patrol spawning","pillager patrols"],doTraderSpawning:["trader spawning","wandering trader spawning"]
};
const quantities={
  randomTickSpeed:[100,"random tick speed"],spawnRadius:[128,"spawn radius"],
  playersSleepingPercentage:[100,"players sleeping percentage","sleep percentage","sleeping percentage"]
};
const namedAction=(kind,value,rule)=>({message:"Studio control",action:{kind,value,...(rule?{rule}:{})}});
const ruleKey=name=>name.replace(/^minecraft:/,"").replace(/[_ -]/g,"");
function gameRule(text) {
  const command=spokenInteger(text).replace(/^(?:set|change|switch|turn|toggle) (?:the )?/,"").replace(/^game ?rule /,"");
  const start=command.match(/^(enable|disable|on|off|start|stop) (.+)$/);
  const end=command.match(/^(.+?)(?: to)? (on|off|true|false|enabled|disabled|-?\d+%?)$/);
  if(!start && !end)return;
  const key=ruleKey((start?start[2]:end[1]).replace(/^(?:the )?(?:game ?rule )?/,""));
  const value=start?start[1]:end[2];
  for(const [rule,aliases] of Object.entries(switches)){
    if(![rule.toLowerCase(),...aliases].some(alias=>ruleKey(alias)===key))continue;
    if(!/^(?:on|off|true|false|enabled?|disabled?|start|stop)$/.test(value))
      return {message:"Choose on or off for "+aliases[0]+"."};
    return namedAction("gamerule",String(["enable","enabled","true","on","start"].includes(value)),rule);
  }
  for(const [rule,[max,...aliases]] of Object.entries(quantities)){
    if(![rule.toLowerCase(),...aliases].some(alias=>ruleKey(alias)===key))continue;
    const valid=rule==="playersSleepingPercentage"?/^\d+%?$/.test(value):/^\d+$/.test(value);
    if(!valid || parseInt(value,10)>max)return {message:"Choose a whole number from 0 to "+max+" for "+aliases[0]+"."};
    return namedAction("gamerule",String(parseInt(value,10)),rule);
  }
}

function directPhrase(input) {
  return input.trim().toLowerCase().replace(/’/g,"'").replace(/\s+/g," ")
    .replace(/^(?:(?:hey|hi|studio|codex|please|okay|ok)[, ]+)+/,"")
    .replace(/^(?:can|could|would|will) you (?:please )?/,"")
    .replace(/(?:,? please)?[.!?]*$/,"").replace(/^(?:\/\s*|slash )/,"");
}

export function control(input) {
  const text=directPhrase(input).replace(/^(?:i want to |i'd like to |i want you to )/,"");
  const mode=text.match(/^(?:(?:switch|change|set|put|take|move)(?: (?:me|my|the))?(?: game ?mode| mode)?(?: back)? (?:to |into |in )?|(?:go|go back|switch back) (?:to |into )?|game ?mode (?:to )?|be in )(survival|creative|adventure|spectator)(?: mode)?(?: @s)?$/);
  if(mode)return namedAction("gamemode",mode[1]);
  const difficulty=text.match(/^(?:(?:change|set|switch) (?:the )?)?difficulty (?:to )?(peaceful|easy|normal|hard)$/);
  if(difficulty)return namedAction("difficulty",difficulty[1]);

  if(/^(?:clear (?:up )?(?:the )?(?:weather|rain|skies|storm)|stop (?:the )?(?:rain|storm|thunder|snow|raining|snowing)|make it stop (?:raining|snowing)|i (?:don't|dont|do not) want (?:it to (?:be raining|rain|snow)|(?:any )?(?:rain|snow))|no more rain|make it (?:clear|sunny))$/.test(text))
    return namedAction("weather","clear");
  const weather=text.match(/^(?:(?:(?:set|change|switch) (?:the )?)?weather (?:to )?|make it |start (?:the )?)(clear|sunny|rain|rainy|thunder|thunderstorm|storm|stormy)$/);
  if(weather)return namedAction("weather",["clear","sunny"].includes(weather[1])?"clear":weather[1].startsWith("rain")?"rain":"thunder");

  const time=text.match(/^(?:(?:(?:set|change|switch) (?:the )?)?time(?: of day)? (?:to |set )?|make it |set it to |switch to |change it to |i want it to be )(day|daytime|morning|noon|midday|night|nighttime|midnight|sunrise|dawn|sunset|dusk|\d{1,5})(?: ticks)?$/);
  if(time){
    const value=({daytime:"day",morning:"day",midday:"noon",nighttime:"night",dawn:"sunrise",dusk:"sunset"})[time[1]]??time[1];
    if(Number(value)>23999)return {message:"Choose a time from 0 through 23999 ticks."};
    return namedAction("time",/^\d+$/.test(value)?String(Number(value)):value);
  }
  if(/^(freeze|pause|stop|resume|unfreeze|restart) (?:the )?(time|clock|weather)$/.test(text))
    return namedAction("gamerule",String(/^(resume|unfreeze|restart)/.test(text)),text.endsWith("weather")?"doWeatherCycle":"doDaylightCycle");
  if(text==="keep my inventory on death")return namedAction("gamerule","true","keepInventory");
  return gameRule(text);
}

const helpText="Try ‘clear the weather’, ‘set time to noon’, ‘switch to creative’, ‘set difficulty to normal’, ‘turn off fire spread’, ‘give me a diamond pickaxe with Efficiency V’ or ‘add Mending to this’. Ask for ‘list game rules’ or ‘list commands’.";
async function help(input,inventory) {
  const text=directPhrase(input);
  if(/^(?:help|what (?:commands|can you do|do you support)|what commands (?:can i use|do you support))$/.test(text))
    return {message:helpText};
  if(/^(?:list|show)(?: me)? (?:the )?(?:supported )?game ?rules$/.test(text))
    return {message:"Studio rules: "+[...Object.keys(switches),...Object.keys(quantities)].join(", ")+"."};
  const list=spokenInteger(text);
  if(!/^(?:list|show)(?: me)? (?:all |the |available )?(?:minecraft )?commands(?: \d+)?$/.test(list))return;
  const names=await inventory?.();
  if(!names?.length)return {message:"Command list unavailable. "+helpText};
  const page=Number(list.match(/\d+$/)?.[0]??1),pages=Math.ceil(names.length/14);
  if(page<1 || page>pages)return {message:"Choose a command page from 1 through "+pages+"."};
  return {message:"Game commands "+page+"/"+pages+" (includes manual commands): "+names.slice((page-1)*14,page*14).join(", ")+
    (page<pages?". Say ‘list commands "+(page+1)+"’ for more.":"")};
}

function enchantedIntent(text,supply) {
  const phrase=directPhrase(text);
  if(/\b(?:not|don'?t|never|instead of|without|example|explain|pretend)\b|["“”`]/.test(phrase))return;
  return enchantingRequest(phrase,supply);
}

export async function answer(input,canGive,agent,signal,lookup,{canControl=false,inventory}={}) {
  const info=await help(input,inventory);
  if(info)return info;
  const setting=control(input);
  if(setting)return setting.action && !canControl?{message:"Enable commands in private singleplayer to change world settings."}:setting;
  let parsed;
  try{parsed=giveInput(input,{pack:true});}catch(e){return {message:e.message};}
  const {request:text}=parsed;
  const supply=supplyRequest(text);
  const enchant=enchantedIntent(text,supply);
  if(enchant?.message)return enchant;
  if(!enchant && (text.startsWith("/") || /^slash /i.test(text) || /^(?:set |switch |turn |change |enable |disable |game ?mode |game ?rule |time set |weather |difficulty )/i.test(directPhrase(text))))return {message:helpText};
  if((supply || enchant) && !canGive)return {message:"This player needs /give permission in private singleplayer. No items added."};
  let requests;
  if(supply) {
    requests=parsed.items?.map(({itemId,count})=>({
      name:itemId.includes(":")?itemId:"minecraft:"+itemId,quantity:count,unit:"items"
    }))??simpleGive(text);
  }
  if(!requests && !enchant) {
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
    if(enchant)return planEnchantments(enchant,catalog);
    return planPackSupplies(Array.isArray(catalog)?catalog:catalog?.items,requests);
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
export async function liveCatalog(root,session,signal,full=false) {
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
    return full?reply:reply.items;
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
  if(!sameSession(session,current) || !current.ready || (data.items || data.action?.kind==="enchant") && current.canGive!==true ||
     data.action && data.action.kind!=="enchant" && current.canControl!==true)return false;
  const id=randomUUID(),tmp=join(dir,id+".tmp");
  try{
    await writeFile(tmp,JSON.stringify({...data,id,time:Date.now(),session:session.session}),{flag:"wx"});
    await rename(tmp,file);
    return true;
  }finally{await rm(tmp,{force:true});}
}

// File requests are local to the game directory. Claim once, remember IDs
// for this session, and never move queued text from one world to another.
export async function readTyped(root,session,seen) {
  const dir=join(root,"worldstudio"),claim=join(dir,randomUUID()+".claim");
  try {await rename(join(dir,"text-request.json"),claim);}
  catch(e){if(e.code==="ENOENT")return;throw e;}
  try{
    if((await stat(claim)).size>8192)return;
    const msg=JSON.parse(await readFile(claim,"utf8"));
    if(!msg || msg.session!==session.session || typeof msg.id!=="string" ||
       !/^[a-f0-9-]{36}$/i.test(msg.id) || seen.has(msg.id) ||
       !Number.isSafeInteger(msg.time) || msg.time<Date.now()-15000 || msg.time>Date.now()+2000 ||
       typeof msg.text!=="string" || msg.text.length>512 || /[\u0000-\u001f]/.test(msg.text))return;
    seen.add(msg.id);
    return msg.text.trim();
  }catch(e){if(!(e instanceof SyntaxError))throw e;}
  finally{await rm(claim,{force:true});}
}

async function commands(root,session) {
  try{
    const file=join(root,"worldstudio","commands.json");
    if((await stat(file)).size>1024*1024)return;
    const current=JSON.parse(await readFile(file,"utf8"));
    if(current.session!==session.session || !Array.isArray(current.commands))return;
    return current.commands.filter(s=>typeof s==="string" && /^[\w:./-]{1,100}$/.test(s)).sort();
  }catch{return;}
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
  async function onText(input) {
    const text=input.replace(/^@?studio\b[:,]?\s*/i,"").replace(/[.!?]+$/,"").trim();
    if(!text || !await authorize())return;
    if(/^cancel$/i.test(text)){turn?.abort();return;}
    if(turn){await send({message:"Studio is busy. Say cancel or try again after the reply."});return;}
    turn=new AbortController();
    try{
      const signal=AbortSignal.any([abort.signal,turn.signal,AbortSignal.timeout(90000)]);
      const auth=await heartbeat(root);
      if(!sameSession(h,auth) || !auth.ready)return;
      const reply=await answer(text,auth.canGive===true,agent,signal,
        cancel=>liveCatalog(root,h,cancel,true),{canControl:auth.canControl===true,inventory:()=>commands(root,h)});
      if(!signal.aborted && await authorize())await send(reply);
    }catch(e){
      if(!abort.signal.aborted)await send({message:e.name==="AbortError"?"Studio request cancelled.":"Studio could not complete the request. Check the local voice host and Codex sign-in."});
    }finally{turn=null;}
  }
  const voice=createVoice({directory,instanceDirectory:root,packPid:h.pid,authorize,
    onStatus:message=>send({message}),onText});
  voice.connect();
  await send({message:await voice.configure("voice","status")+" Type /studio help for controls."});
  const seen=new Set();
  return {root,h,async poll(){
    const text=await readTyped(root,h,seen);
    if(text)void onText(text).catch(()=>{});
  },async close(){abort.abort();await voice.close();await agent.close();}};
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
        if(h?.ready)await active.get(key).poll().catch(()=>{});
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
