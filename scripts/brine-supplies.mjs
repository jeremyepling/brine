import {setTimeout as delay} from "node:timers/promises";

// Model output may supply plain registry IDs and counts only. The recipient,
// inventory slot and command grammar always come from the local editor.
const actor = "execute as WorldStudio at @s if dimension minecraft:overworld if entity @s[gamemode=creative]";
const itemId = /^(?:[a-z0-9_.-]{1,48}:)?[a-z0-9_./-]{1,96}$/;

// Slash-like input is data. Only the local player can be the recipient.
export function giveInput(input,{pack=false}={}) {
  const text=input.trim();
  if(!/^(?:\/\s*|slash )give\b/i.test(text))return {request:text};
  const args=text.replace(/^(?:\/\s*|slash )give\s*/i,"").replace(/\s+/g," ").replace(/[.!?]+$/,"");
  const direct=args.match(/^@s ([a-z0-9_.:/-]+)(?: ([1-9][0-9]?))?$/);
  if(direct) {
    const items=[{itemId:direct[1],count:Number(direct[2]??1)}];
    if(!pack)validateSupplies(items);
    return {request:"give me "+items[0].count+" "+items[0].itemId,items};
  }
  if(/^(?:me|myself|at (?:s|self)) .+/i.test(args) && !/[@\[\]{};]/.test(args))
    return {request:"give me "+args.replace(/^(?:me|myself|at (?:s|self)) /i,"")};
  throw Error("For items say give me 32 oak planks or use /give @s minecraft:oak_planks 32.");
}

export function supplyRequest(text) {
  const request = text.trim().replace(/\s+/g," ").replace(/^(?:(?:hey|hi|brine|codex|please|okay|ok)[,\s]+)+/i, "");
  if (/\b(?:not|don['’]?t|never|instead of|example|hypothetically|quote|without|would happen|pretend|explain|ideas?|advice|suggestions?|list|tips?|recommendations?)\b|["“”`]/i.test(request)) return false;
  return /^(?:(?:could|can|would|will) you (?:please )?)?(?:(?:give|get|bring|hand|pass|send|fetch|spawn|supply) me\b|(?:put|add|drop) .+ (?:in|into|to) my (?:inventory|hotbar)\b|stock my inventory\b)/i.test(request);
}

export function validateSupplies(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 12)
    throw Error("Request between one and twelve stacks at a time.");
  return items.map(item => {
    if (!item || typeof item !== "object" || Object.keys(item).length !== 2 ||
        typeof item.itemId !== "string" || !itemId.test(item.itemId) ||
        !Number.isSafeInteger(item.count) || item.count < 1 || item.count > 64)
      throw Error("Use plain item names and 1–64 items per stack.");
    const id = item.itemId.includes(":") ? item.itemId : "minecraft:" + item.itemId;
    if (id === "minecraft:air") throw Error("Choose a tangible inventory item.");
    return {id, count:item.count};
  });
}

function slots(inventory) {
  if (!Array.isArray(inventory?.hotbar) || !Array.isArray(inventory?.main))
    throw Error("Brine could not read the inventory.");
  const occupied = new Map();
  for (const stack of [...inventory.hotbar,...inventory.main]) {
    if (!Number.isInteger(stack.slot) || stack.slot < 0 || stack.slot >= 36 || occupied.has(stack.slot))
      throw Error("Brine received an incomplete inventory.");
    occupied.set(stack.slot,stack);
  }
  return occupied;
}

function label(stack) {
  return stack.count + " " + stack.id.replace(/^minecraft:/,"").replaceAll("_"," ");
}

function slotName(index) {
  return index < 9 ? "hotbar."+index : "inventory."+(index-9);
}

export async function deliverSupplies(client, items, {checkContext, signal, previewOnly=false, hotbarOnly=false}) {
  const stacks = validateSupplies(items);
  signal.throwIfAborted();
  await checkContext();
  const occupied = slots(await client.tool("get_inventory"));
  const free = Array.from({length:hotbarOnly?9:36},(_,i)=>i).filter(i=>!occupied.has(i));
  if (free.length < stacks.length)
    throw Error(`Free up ${stacks.length} ${hotbarOnly?"hotbar":"inventory"} slots first. You have ${free.length} empty.`);

  // Parse every item against the live registry before the first write. The
  // second 'unless' is true only for a valid item predicate in an empty slot.
  const plan = stacks.map((stack,i)=>({...stack,index:free[i],slot:slotName(free[i])}));
  for (const {id,slot} of plan) {
    signal.throwIfAborted();
    const command = `${actor} unless items entity @s ${slot} * unless items entity @s ${slot} ${id} run data get entity @s SelectedItemSlot`;
    const response = await client.tool("run_command",{command});
    if (!response.success) throw Error(`Check the item ${id} and your free slots. No items added.`);
  }
  if (previewOnly) return "Supply preview — " + plan.map(label).join(", ") + ". Inventory unchanged.";

  const delivered = [];
  for (const stack of plan) {
    const {id,count,index,slot} = stack;
    let attempted = false;
    try {
      await checkContext();
      signal.throwIfAborted();
      // Recheck emptiness and creative mode in the same server command as the
      // write. No stack or item components can be displaced, even after lag.
      const command = `${actor} unless items entity @s ${slot} * run item replace entity @s ${slot} with ${id} ${count}`;
      attempted = true;
      const result = await client.tool("run_command",{command});
      if (!result.success) {
        attempted = false;
        throw Error("Check the stack size and available space.");
      }
      let found = false;
      for (let poll=0; poll<12; poll++) {
        if (poll) await delay(50);
        const actual = slots(await client.tool("get_inventory")).get(index);
        if (actual?.id === id && actual.count === count) { found = true; break; }
      }
      if (!found) throw Error("Inventory readback did not match.");
      delivered.push(label(stack));
    } catch (error) {
      const prior = delivered.length ? "Already verified "+delivered.join(", ")+". " : "";
      const detail = attempted ? "Check that slot before requesting it again." :
        signal.aborted ? "Cancelled." : error.message;
      return prior + "Stopped at " + label(stack) + ". " + detail;
    }
  }
  return "Added to your inventory — " + delivered.join(", ") + ".";
}

// The pack host receives only a single request's live registry. The lab's fixed command
// protocol above stays separate. Never let generated IDs or stack sizes enter a pack reply.
const registryId=/^[a-z0-9_.-]+:[a-z0-9_./-]+$/;
const words=s=>s.normalize("NFKC").toLowerCase().replace(/§./gu,"")
  .replace(/['’]/gu,"").replace(/[^\p{L}\p{N}\p{M}]+/gu," ").trim();
const compactName=s=>words(s).replaceAll(" ","");

function spokenForms(name) {
  const label=words(name);
  if(!label)return [];
  const forms=[label];
  if(/[^aeiou]y$/.test(label))forms.push(label.slice(0,-1)+"ies");
  else if(/(?:s|x|ch|sh|z)$/.test(label))forms.push(label+"es");
  else forms.push(label+"s");
  if(label.endsWith("s") && !label.endsWith("ss"))forms.push(label.slice(0,-1));
  return forms;
}

// Bounded spelling distance. Only recurse at the first mismatch and stop at
// two edits. For short words allow only a swap or a repeated letter.
function withinEdits(x,y,left){
  if(x===y)return true;
  if(!left || Math.abs(x.length-y.length)>left)return false;
  let i=0;
  while(i<x.length && x[i]===y[i])i++;
  if(i===x.length || i===y.length)return true;
  const rest=(a,b)=>withinEdits(x.slice(i+a),y.slice(i+b),left-1);
  return (x[i]===y[i+1] && x[i+1]===y[i] && rest(2,2)) ||
    rest(1,1) || rest(0,1) || rest(1,0);
}

export function nearWord(x,y,extended=false){
  if(x===y || Math.abs(x.length-y.length)>2 || !/^[a-z]{4,}$/.test(x) || !/^[a-z]{4,}$/.test(y))return false;
  if(Math.max(x.length,y.length)<6){
    if(x.length!==y.length)return x.replace(/([a-z])\1/,"$1")===y || y.replace(/([a-z])\1/,"$1")===x;
    let n=0;
    while(x[n]===y[n])n++;
    return x[n]===y[n+1] && x[n+1]===y[n] && x.slice(n+2)===y.slice(n+2);
  }
  const two=extended && Math.min(x.length,y.length)>=8 && x.slice(0,2)===y.slice(0,2) && x.at(-1)===y.at(-1);
  return withinEdits(x,y,two?2:1);
}

function closeName(query,label) {
  if(query===label || Math.abs(query.length-label.length)>2)return false;
  const a=query.split(" "),b=label.split(" ");
  if(a.length!==b.length)return false;
  let changed=false;
  for(let i=0;i<a.length;i++){
    if(a[i]===b[i])continue;
    if(changed || !nearWord(a[i],b[i],true))return false;
    changed=true;
  }
  return changed;
}

function findItem(items,phrase) {
  const query=words(phrase);
  const labels=[],aliases=[],near=[];
  if(!query)return {message:"Which item do you want?"};
  for(const item of items) {
    const {itemId:id,name,mod}=item;
    if(phrase.includes(":")) {
      if(id===phrase.toLowerCase())return {item};
      continue;
    }
    const [namespace,path]=id.split(":");
    const names=spokenForms(name),paths=spokenForms(path);
    const matches=n=>{
      if(n===query)return true;
      const prefix=query.endsWith(" "+n) ? query.slice(0,-n.length-1) : "";
      const suffix=query.startsWith(n+" from ") ? query.slice(n.length+6).replace(/^the /,"").replace(/ mod$/,"") : "";
      if(!prefix && !suffix)return false;
      return [mod,namespace].some(label=>{
        const full=compactName(label);
        return full && [full,full+"s"].includes(compactName(prefix||suffix));
      });
    };
    if(names.some(matches))labels.push(item);
    else if(paths.some(matches))aliases.push(item);
    else if(near.length<4 && names.some(n=>(" "+n+" ").includes(" "+query+" ")))near.push(item);
  }
  let matches=labels.length?labels:aliases;
  if(!matches.length && !/[:@_/\[\]{};]/.test(phrase)){
    if(/^notch apples?$/.test(query)){
      matches=items.filter(i=>i.itemId==="minecraft:enchanted_golden_apple");
    }else{
      // A qualified request can only match the named mod, even during correction.
      const suffix=query.match(/^(.+) from (?:the )?(.+?)(?: mod)?$/);
      matches=items.filter(item=>{
        const [namespace,path]=item.itemId.split(":");
        const forms=[...spokenForms(item.name),...spokenForms(path)];
        let name=query;
        if(suffix){
          if(![item.mod,namespace].some(m=>compactName(m)===compactName(suffix[2])))return false;
          name=suffix[1];
        }else{
          if(forms.some(n=>closeName(query,n)))return true;
          const prefix=[words(item.mod),words(namespace)].find(m=>m && query.startsWith(m+" "));
          if(!prefix)return false;
          name=query.slice(prefix.length+1);
        }
        return forms.some(n=>closeName(name,n));
      });
    }
  }
  if(matches.length===1)return {item:matches[0]};
  const choices=matches.length?matches:near;
  const options=choices.slice(0,4).map(i=>i.name+" ("+i.itemId+")").join(", ");
  if(matches.length)return {message:"Which "+phrase+"? "+options+". Repeat the request with the mod name."};
  return {unmatched:true,message:"No exact match for "+phrase+" in this world."+(options?" Did you mean "+options+"?":" Check the item or mod name.")};
}

export function planPackSupplies(catalog,requests) {
  const seen=new Set();
  if(!Array.isArray(catalog) || !catalog.length || catalog.some(item=>{
    if(!item || typeof item.itemId!=="string" || !registryId.test(item.itemId) ||
        item.itemId==="minecraft:air" || seen.has(item.itemId) ||
        typeof item.name!=="string" || !item.name.trim() || typeof item.mod!=="string" ||
        !Number.isSafeInteger(item.maxStack) || item.maxStack<1 || item.maxStack>99)return true;
    seen.add(item.itemId);
    return false;
  }))throw Error("Invalid live item registry.");
  if(!Array.isArray(requests) || !requests.length || requests.length>12)
    return {message:"Ask for up to twelve stacks at once."};
  const items=[];
  for(const {name,quantity,unit} of requests) {
    if(typeof name!=="string" || !name.trim() || name.length>256 ||
       !Number.isSafeInteger(quantity) || quantity<1 || !["items","stacks"].includes(unit))
      return {message:"Please repeat the item name and a positive whole quantity."};
    const match=findItem(catalog,name.trim());
    if(!match.item)return match;
    const {item}=match;
    const {itemId,maxStack}=item;
    if(itemId.length>256)return {message:"That item's registry ID is too long."};
    let total=unit==="stacks"?quantity*maxStack:quantity;
    if(total>(12-items.length)*maxStack)
      return {message:item.name+" stacks to "+maxStack+". Request at most twelve stacks in total."};
    while(total>0) {
      const count=Math.min(total,maxStack);
      items.push({itemId,count,maxStack});
      total-=count;
    }
  }
  return {message:"brine item request",items};
}

// Keep ordinary dictation local, including stack units. Let the conversation
// planner parse more complex wording without ever asking it for registry IDs.
const numbers="zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const tens="zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
// Normalize a whole number at the end of a rule setting or command page.
export function spokenInteger(text) {
  const parts=text.replace(/-/g," ").split(" ");
  const last=parts.at(-1);
  let n=numbers.indexOf(last),length=1;
  if(tens.includes(last))n=10*tens.indexOf(last);
  if(n>0 && n<10 && tens.indexOf(parts.at(-2))>=2){
    n+=10*tens.indexOf(parts.at(-2));
    length=2;
  }
  if(n<0)return text;
  return [...parts.slice(0,-length),n].join(" ");
}
export function simpleGive(text) {
  const match=text.trim().replace(/^(?:(?:hey|hi|brine|codex|please|okay|ok)[,\s]+)+/i,"")
    .match(/^(?:(?:could|can|would|will) you (?:please )?)?(?:give|get|bring|hand|pass|send|fetch|spawn|supply) me\s+(.+?)(?:,?\s+please)?[.!?]*$/i);
  if(!match)return null;
  const tail=match[1].trim();
  if(/[,;]|\band\b|\b(?:hundred|thousand|half|dozen|pair|couple|plus|each|or|with|instead)\b/i.test(tail))return null;
  const tokens=tail.toLowerCase().replace(/(\b(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety))-/g,"$1 ").split(/\s+/);
  let quantity=1;
  if(/^\d+$/.test(tokens[0]))quantity=Number(tokens.shift());
  else if(["a","an"].includes(tokens[0]))tokens.shift();
  else if(numbers.includes(tokens[0]))quantity=numbers.indexOf(tokens.shift());
  else if(tens.includes(tokens[0])) {
    quantity=10*tens.indexOf(tokens.shift());
    if(numbers.indexOf(tokens[0])>0 && numbers.indexOf(tokens[0])<10)quantity+=numbers.indexOf(tokens.shift());
  }
  if(tokens[0]==="full" && /^stacks?$/.test(tokens[1]))tokens.shift();
  const stacks=/^stacks?$/.test(tokens[0]);
  if(stacks)tokens.shift();
  if(stacks && tokens[0]==="of")tokens.shift();
  if(!tokens.length)return null;
  return [{name:tokens.join(" "),quantity,unit:stacks?"stacks":"items"}];
}

// Enchantment phrases always need an explicit target. Never silently downgrade
// an enchanted grant to a plain item if a name or level cannot be resolved.
export function enchantingRequest(text,supply) {
  if(supply){
    const grant=text.match(/^(.+?)\s+(?:enchanted\s+)?with\s+(.+)$/i);
    if(grant)return {grant:grant[1].replace(/\b(an? )enchanted /i,"$1"),list:grant[2]};
    const namedItem=/\benchanted\b/i.test(text)?simpleGive(text)?.[0]?.name:null;
    if(namedItem?.startsWith("enchanted ") && ["enchanted golden apple","enchanted golden apples"].some(n=>closeName(namedItem,n)))return;
    if(/\benchants?\b|\benchantments?\b|\benchanted\b(?! (?:golden apple|book))/i.test(text))
      return {message:"Try ‘Give me a diamond pickaxe with Efficiency V and Mending’."};
    return;
  }
  const explicit=text.match(/^enchant @s ([a-z0-9_.:/-]+(?: \d+)?)$/);
  if(explicit)return {list:explicit[1]};
  if(text.includes("@"))return {message:"I can only enchant your own held item."};
  const enchant=text.match(/^enchant (?:(?:(.+?) )?(?:with|using) )?(.+)$/);
  if(enchant)return {target:enchant[1],list:enchant[1]?enchant[2]:enchant[2].replace(/^(?:this|it|my held item) /,"")};
  const add=text.match(/^(?:add|put|apply) (.+?) (?:on|to|onto) (.+)$/);
  if(add)return {list:add[1],target:add[2]};
}

function enchantLevel(value) {
  if(!value)return 1;
  if(/^\d+$/.test(value))return Number(value);
  const roman=["","i","ii","iii","iv","v","vi","vii","viii","ix","x"];
  return Math.max(roman.indexOf(value),numbers.indexOf(value));
}

export function planEnchantments(request,snapshot) {
  if(!Array.isArray(snapshot?.enchantments) || !snapshot.enchantments.length)
    return {message:"Enchantment lookup is unavailable in this game."};
  if(!request.grant) {
    if(!/^[a-f0-9-]{36}$/i.test(snapshot.held??""))return {message:"Hold the item in your main hand first."};
    const target=words(request.target??"").replace(/^(?:the |my |this )/,"");
    if(target && !/^(?:this|it|this item|held item|hand|main hand|item in my (?:main )?hand|item im holding|item i am holding|what im holding|item|tool in my hand)$/.test(target) &&
       !(" "+words(snapshot.heldName??"")).endsWith(" "+target))
      return {message:"Check your main hand. Try ‘Add Mending to this’."};
  }
  const list=request.list.toLowerCase().replace(/^(?:the )?enchantments? /,"")
    .split(/\s*(?:,\s*(?:and )?|\band\b|\bplus\b|&)\s*/);
  if(list.length>16)return {message:"Request up to 16 enchantments on one item type at a time."};
  const enchants=[];
  const valid=snapshot.enchantments.filter(e=>registryId.test(e?.id) && typeof e.name==="string" &&
    Number.isInteger(e.maxLevel) && e.maxLevel>=1);
  for(const raw of list) {
    const phrase=raw.trim().replace(/ enchantment$/,"");
    const parts=phrase.match(/^(.+?) (?:at )?(?:level )?(\d+|[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten|max|maximum)$/);
    const name=parts?.[1]??phrase;
    const query=words(name);
    let matches=valid.filter(e=>{
      if(name.includes(":"))return e.id===name;
      const [mod,path]=e.id.split(":");
      return [e.name,path,mod+" "+e.name,mod+" "+path].some(n=>words(n)===words(name));
    });
    if(!matches.length && /^[a-z ]+$/.test(name)){
      matches=valid.filter(e=>{
        const [mod,path]=e.id.split(":");
        return [e.name,path].some(n=>closeName(query,words(n)) ||
          (query.startsWith(mod+" ") && closeName(query.slice(mod.length+1),words(n))));
      });
    }
    if(matches.length!==1)return {unmatched:!matches.length,message:matches.length?"Which "+name+"? Use "+matches.slice(0,4).map(e=>e.id).join(" or ")+".":"Unknown enchantment ‘"+name+"’. No changes made."};
    const {id,maxLevel}=matches[0];
    const level=/^max(?:imum)?$/.test(parts?.[2])?maxLevel:enchantLevel(parts?.[2]);
    if(level<1 || level>Math.min(maxLevel,255))return {message:"Choose level 1 to "+Math.min(maxLevel,255)+" for "+matches[0].name+"."};
    if(enchants.some(e=>e.id===id))return {message:"Specify each enchantment once."};
    enchants.push({id,level});
  }
  if(!request.grant)return {message:"brine enchantment",action:{kind:"enchant",value:"",held:snapshot.held,enchants}};
  const items=simpleGive(request.grant);
  if(!items)return {message:"Request one item type with its enchantments at a time."};
  const plan=planPackSupplies(snapshot.items,items);
  if(plan.items)for(const stack of plan.items)stack.enchants=enchants;
  return plan;
}
