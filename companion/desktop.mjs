// Standalone launcher adapter. The shared pack listener owns every game interaction.
import {createHash} from "node:crypto";
import {lstat,readFile,readdir,realpath} from "node:fs/promises";
import {join,resolve} from "node:path";
import {createInterface} from "node:readline";
import {pathToFileURL} from "node:url";
import {watch,createPackAgent} from "../scripts/pack-voice.mjs";

const digest=(algorithm,data)=>createHash(algorithm).update(data).digest("hex");
const local=p=>/^[a-z]:[\\/]/i.test(p);
const keyFor=p=>"auto-"+digest("sha256",p.toLowerCase()).slice(0,12);

export async function discover(roots,folders,builds){
  const candidates=new Set(folders);
  for(const root of roots){
    const children=await readdir(root,{withFileTypes:true}).catch(()=>[]);
    for(const child of children)if(child.isDirectory())candidates.add(join(root,child.name));
  }
  const found=new Map();
  for(const folder of candidates){
    try{
      if(!(await lstat(folder)).isDirectory())continue;
      const path=await realpath(folder);
      if(process.platform==="win32" && !local(path))continue;
      const key=keyFor(path);
      if(found.has(key))continue;
      const mods=join(path,"mods");
      if(!(await lstat(mods)).isDirectory())continue;
      // Refuse a redirected mailbox even if its destination is another authorized game.
      const mailbox=await lstat(join(path,"brine")).catch(e=>{if(e.code!=="ENOENT")throw e;});
      if(mailbox && !mailbox.isDirectory())continue;
      const names=(await readdir(mods)).filter(n=>/^(?:brine|worldstudio_menu)(?:[-_. ].*)?\.jar$/i.test(n));
      if(names.length!==1)continue;
      const file=join(mods,names[0]),info=await lstat(file);
      if(!info.isFile() || info.size>8*1024*1024)continue;
      const build=builds[digest("sha512",await readFile(file))];
      if(build)found.set(key,{path,build});
    }catch{ /* A launcher can move or update one instance while others stay connected. */ }
  }
  return found;
}

export function matches(build,pulse){
  const c=pulse.context;
  return !!build && c?.version===build.version && c.minecraft===build.minecraft && c.loader===build.loader;
}

async function main(){
  const settings=JSON.parse(await readFile(process.argv[2],"utf8"));
  const builds=JSON.parse(await readFile(new URL("./clients.json",import.meta.url),"utf8"));
  const controller=new AbortController();
  // The tray owns this private pipe. Also exit if it crashes or the user signs out.
  const input=createInterface({input:process.stdin});
  const stop=()=>{controller.abort();input.close();};
  input.once("close",()=>controller.abort());
  input.on("line",line=>{if(line==="stop")stop();});
  const home=process.env.USERPROFILE;
  const roots=[join(process.env.APPDATA,"ModrinthApp","profiles"),
    join(home,"curseforge","minecraft","Instances")].filter(local);
  const folders=settings.folders.filter(local);
  folders.push(join(process.env.APPDATA,".minecraft"));
  // Prism keeps each game inside its own instance directory.
  const prism=join(process.env.APPDATA,"PrismLauncher","instances");
  let entries=new Map(),next=0,last="";
  async function profiles(){
    if(Date.now()>=next){
      const instances=await readdir(prism,{withFileTypes:true}).catch(()=>[]);
      const games=instances.filter(x=>x.isDirectory()).flatMap(x=>["minecraft",".minecraft"].map(n=>join(prism,x.name,n)));
      entries=await discover(roots,[...folders,...games],builds);
      next=Date.now()+6000;
    }
    return Object.fromEntries([...entries].map(([key,{path}])=>[key,path]));
  }
  await watch(profiles,controller.signal,settings.codex===true && settings.contextConsent===1?createPackAgent:()=>null,{
    accept:(key,pulse)=>matches(entries.get(key)?.build,pulse),
    status:(count,active)=>{
      const status=active?active+" connected":count?count+(count===1?" pack":" packs")+" found. Waiting for a world":"Waiting for a matching brine pack";
      if(last!==status){console.log(status);last=status;}
    }
  });
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  main().catch(()=>{console.error("brine companion could not start.");process.exit(1);});
}
