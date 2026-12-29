import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {fileURLToPath} from "node:url";

const root=process.env.WORLDSTUDIO_CHECKOUT??fileURLToPath(new URL("../",import.meta.url));
const origin="https://github.com/jeremyepling/minecraft-world-studio.git";
const help="Studio Git supports status, branch, log, diff, staged diff, fetch, commit staged as TITLE, push and push to main.";
const clean=s=>s.replace(/[\u0000-\u001f§]+/g," ").trim().slice(0,420);

// Local player input only. Never interpolate a transcript into a command or accept model tool output.
export async function git(args) {
  try {
    const {stdout}=await promisify(execFile)("git",["--no-pager",...args],{cwd:root,timeout:60000,
      env:{...process.env,GIT_TERMINAL_PROMPT:"0",GCM_INTERACTIVE:"never"},windowsHide:true});
    return stdout.trim();
  } catch {throw Error("Studio Git could not complete this operation. Check the checkout, remote access and branch status.");}
}

export function repositoryVoice(run=git,now=Date.now) {
  let pending;
  async function snapshot() {
    const branch=await run(["branch","--show-current"]);
    if(!/^(main|feature\/[a-z0-9-]+)$/.test(branch))throw Error("Use the Studio main or a named Studio feature checkout.");
    const sha=await run(["rev-parse","HEAD"]);
    const tree=await run(["write-tree"]);
    return {branch,sha,tree};
  }
  async function verifyOrigin() {
    for(const flags of [[],["--push"]]) {
      if(await run(["remote","get-url",...flags,"--all","origin"])!==origin)
        throw Error("Check Studio’s GitHub origin before using remote commands.");
    }
  }
  async function handle(input,authorize=async()=>true) {
    const request=input.trim().replace(/[.!?]+$/,"").replace(/^(?:please\s+|can you\s+|could you\s+)/i,"");
    const publish=/^(?:git )?push (?:all this |this )?to main(?: and (?:then )?update (?:it in )?(?:my )?ultimate selection(?: mod ?pack)?)?$/i.test(request);
    const text=publish?"push to main":request.replace(/^(?:git|git hub|github)\s+/i,"");
    if(!publish && text===request){pending=null;return null;}
    const cmd=text.toLowerCase();
    const prior=pending;
    pending=null;
    if(cmd==="cancel")return "Pending Git request cleared.";
    if(cmd==="status")return clean(await run(["status","--short","--branch"]));
    if(cmd==="branch")return "Studio branch "+clean(await run(["branch","--show-current"]));
    if(["history","log","last commit"].includes(cmd))return clean(await run(["log","--oneline",cmd==="last commit"?"-1":"-4"]));
    if(["diff","staged diff","diff staged"].includes(cmd))return clean(await run(["diff","--no-ext-diff","--stat",...(cmd==="diff"?[]:["--cached"])]))||"No changes in that diff.";
    if(cmd==="fetch"){
      await verifyOrigin();
      await run(["fetch","--no-tags","origin","main"]);
      return "Fetched Studio main. Local files stayed in place.";
    }
    if(cmd==="confirm"){
      if(!prior || now()>prior.expires)return "No recent Git request. Say the request again.";
      const current=await snapshot();
      if(JSON.stringify(current)!==JSON.stringify(prior.state))throw Error("Studio checkout changed. Ask again.");
      if(!prior.title)await verifyOrigin();
      if(!await authorize())throw Error("Studio session ended.");
      if(prior.title) {
        await run(["commit","-m",prior.title]);
        return "Committed staged Studio files on "+current.branch+".";
      }
      const ref="refs/heads/"+current.branch;
      await run(["push","origin",current.sha+":"+ref]);
      if((await run(["ls-remote","--heads","origin",ref])).split(/\s/)[0]!==current.sha)
        throw Error("Check GitHub. The Studio push could not be verified.");
      return "Published Studio "+current.sha.slice(0,8)+" to "+current.branch+".";
    }
    const title=text.match(/^commit staged as ([\p{L}\p{N}][\p{L}\p{N} ,.'_-]{2,99})$/iu)?.[1];
    if(!title && !["push","push to main","push main"].includes(cmd))return help;
    const state=await snapshot();
    if(title) {
      if(!await run(["diff","--cached","--name-only"]))return "No staged Studio changes.";
    } else {
      if(cmd!=="push" && state.branch!=="main")return "Studio is on "+state.branch+". Merge and test it before publishing main.";
      await verifyOrigin();
    }
    pending={state,title,expires:now()+30000};
    const what=title?"Commit the staged Studio changes as "+title:"Push Studio "+state.sha.slice(0,8)+" to origin/"+state.branch+" without uncommitted changes";
    return what+"? Say Git confirm within 30 seconds or Git cancel.";
  }
  return {handle,reset(){pending=null;}};
}
