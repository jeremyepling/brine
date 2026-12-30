import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtemp,mkdir,rename,rm,writeFile,realpath} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {discover,matches} from "./desktop.mjs";
import {answer} from "../scripts/pack-voice.mjs";

const build={version:"0.1.8",minecraft:"26.3",loader:"fabric"};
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
  const pack=join(root,"My pack"),mods=join(pack,"mods"),jar=join(mods,"brine-26.3-fabric-0.1.8.jar");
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
