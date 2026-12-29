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
  const request = text.trim().replace(/\s+/g," ").replace(/^(?:(?:hey|hi|studio|codex|please|okay|ok)[,\s]+)+/i, "");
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
    throw Error("Studio could not read the inventory.");
  const occupied = new Map();
  for (const stack of [...inventory.hotbar,...inventory.main]) {
    if (!Number.isInteger(stack.slot) || stack.slot < 0 || stack.slot >= 36 || occupied.has(stack.slot))
      throw Error("Studio received an incomplete inventory.");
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
  const matches=labels.length?labels:aliases;
  if(matches.length===1)return {item:matches[0]};
  const choices=matches.length?matches:near;
  const options=choices.slice(0,4).map(i=>i.name+" ("+i.itemId+")").join(", ");
  if(matches.length)return {message:"Which "+phrase+"? "+options+". Repeat the request with the mod name."};
  return {message:"No exact match for "+phrase+" in this world."+(options?" Did you mean "+options+"?":" Check the item or mod name.")};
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
    const {item,message}=findItem(catalog,name.trim());
    if(!item)return {message};
    const {itemId,maxStack}=item;
    if(itemId.length>256)return {message:"That item's registry ID is too long for Studio."};
    let total=unit==="stacks"?quantity*maxStack:quantity;
    if(total>(12-items.length)*maxStack)
      return {message:item.name+" stacks to "+maxStack+". Request at most twelve stacks in total."};
    while(total>0) {
      const count=Math.min(total,maxStack);
      items.push({itemId,count,maxStack});
      total-=count;
    }
  }
  return {message:"Studio item request",items};
}

// Keep ordinary dictation local, including stack units. Let the conversation
// planner parse more complex wording without ever asking it for registry IDs.
const numbers="zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const tens="zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
export function simpleGive(text) {
  const match=text.trim().replace(/^(?:(?:hey|hi|studio|codex|please|okay|ok)[,\s]+)+/i,"")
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
