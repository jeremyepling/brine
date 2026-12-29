import {setTimeout as delay} from "node:timers/promises";

// Model output may supply plain registry IDs and counts only. The recipient,
// inventory slot and command grammar always come from the local editor.
const actor = "execute as WorldStudio at @s if dimension minecraft:overworld if entity @s[gamemode=creative]";
const itemId = /^(?:[a-z0-9_.-]{1,48}:)?[a-z0-9_./-]{1,96}$/;

// Slash-like input is data. Only the local player can be the recipient.
export function giveInput(input) {
  const text=input.trim();
  if(!/^(?:\/\s*|slash )give\b/i.test(text))return {request:text};
  const args=text.replace(/^(?:\/\s*|slash )give\s*/i,"").replace(/\s+/g," ").replace(/[.!?]+$/,"");
  const direct=args.match(/^@s ([a-z0-9_.:/-]+)(?: ([1-9][0-9]?))?$/);
  if(direct) {
    const items=[{itemId:direct[1],count:Number(direct[2]??1)}];
    validateSupplies(items);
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
