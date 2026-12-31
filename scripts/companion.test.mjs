import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {copyFile,readFile} from "node:fs/promises";
import {setTimeout as sleep} from "node:timers/promises";
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtemp,mkdir,rename,rm,writeFile,realpath} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {discover,matches} from "../companion/desktop.mjs";
import {answer} from "./pack-voice.mjs";

const build={version:"0.1.13",minecraft:"26.3",loader:"fabric"};
const builds={[createHash("sha512").update("client").digest("hex")]:build};

test("a client must match the running game, version and loader",()=>{
  assert(matches(build,{context:build}));
  for(const key of Object.keys(build)){
    assert(!matches(build,{context:{...build,[key]:"different"}}));
  }
  assert(!matches(build,{}));
});

test("default and custom profiles deduplicate, disable and reconnect by folder",async t=>{
  const root=await mkdtemp(join(tmpdir(),"brine-discover-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const pack=join(root,"My pack"),mods=join(pack,"mods"),jar=join(mods,"brine-26.3-fabric-0.1.13.jar");
  await mkdir(mods,{recursive:true});
  const scan=()=>discover([root,join(root,"missing")],[pack],builds);
  await writeFile(jar,"replaced");
  assert.equal((await scan()).size,0);
  await writeFile(jar,"client");
  const found=await scan();
  assert.equal(found.size,1);
  assert.deepEqual([...found.values()],[{path:await realpath(pack),build}]);
  await writeFile(join(mods,"brine-old.jar"),"client");
  assert.equal((await scan()).size,0);
  await rm(join(mods,"brine-old.jar"));
  await rename(jar,jar+".disabled");
  assert.equal((await scan()).size,0);
  await rename(jar+".disabled",jar);
  assert.deepEqual(await discover([],[pack],builds),found);
});

test("local mode keeps the rules and never requires Codex to clear weather",async()=>{
  const ask=(text,canControl)=>answer(text,false,null,undefined,null,{canControl});
  assert.match((await ask("Tell me a story")).message,/Enable it from the brine tray/);
  assert.equal((await ask("clear the weather",false)).action,undefined);
  assert.equal((await ask("clear the weather",true)).action.kind,"weather");
});

test("hidden lab launcher survives its caller, reports duplicates and stops cleanly",
  {skip:process.platform!=="win32",timeout:60000},async t=>{
    const root=await mkdtemp(join(tmpdir(),"brine lab "));
    const scripts=join(root,"scripts"), state=join(root,"local","chat-loop");
    await mkdir(scripts);
    const launcher=join(scripts,"Start-Chat.ps1");
    await copyFile(new URL("./Start-Chat.ps1",import.meta.url),launcher);
    // Test only the launcher. Never import the lab bridge or open a player's game.
    await writeFile(join(scripts,"chat-loop.mjs"),[
      'import {existsSync,writeFileSync} from "node:fs";',
      'const dir="local/chat-loop/";',
      'if(existsSync(dir+"started"))throw Error("Another brine listener is active.");',
      'writeFileSync(dir+"started",String(process.pid));',
      'console.log("Brine ready");',
      'const timer=setInterval(()=>{if(existsSync(dir+"stop.request")){',
      'writeFileSync(dir+"stopped",String(process.pid));clearInterval(timer);}},50);',
      'setTimeout(()=>process.exit(1),45000).unref();'
    ].join("\n"));
    const run=async flag=>(await promisify(execFile)("pwsh.exe",
      ["-NoProfile","-File",launcher,flag],{windowsHide:true,timeout:20000})).stdout;
    t.after(async()=>{
      await writeFile(join(state,"stop.request"),"").catch(()=>{});
      await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:100});
    });
    const output=await run("-Background");
    const pid=await readFile(join(state,"started"),"utf8");
    assert.ok(output.includes("Listener PID "+pid+"."),output);
    assert.match(await run("-Background"),/already running/);
    assert.match(await run("-Stop"),/graceful stop/);
    for(let i=0;i<40;i++){
      if(await readFile(join(state,"stopped"),"utf8").catch(()=>"")===pid)return;
      await sleep(100);
    }
    assert.fail("Listener did not observe the graceful shutdown request");
  });
