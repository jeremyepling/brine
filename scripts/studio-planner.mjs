import {readFileSync} from "node:fs";
import {guidance} from "./paint-insights.mjs";
import {CodexRuntime} from "./codex-runtime.mjs";
import {emptyArtDecision} from "./artistic-intent.mjs";
import {supplyRequest,validateSupplies} from "./studio-supplies.mjs";
import {towerDefaults, towerLimits} from "../packages/geometry/tower.ts";

const designSchema=JSON.parse(readFileSync(new URL("./tower-decision.schema.json",import.meta.url),"utf8"));
const surveySchema=JSON.parse(readFileSync(new URL("./survey-intent.schema.json",import.meta.url),"utf8"));

const artSkills=["minecraft-weathering","minecraft-cast-shadows"].map(name=>
  readFileSync(new URL("../skills/"+name+"/SKILL.md",import.meta.url),"utf8"));
const artRoot=new URL("../skills/minecraft-artistic-building/",import.meta.url);
const notes=new Map();
function note(path) {
  if(!notes.has(path))notes.set(path,readFileSync(new URL(path,artRoot),"utf8"));
  return notes.get(path);
}

export function artisticGuidance(context) {
  const request=context.request??"";
  const selected=context.site?.selected;
  const style=context.towers?.[selected]?.params?.artisticIntent??context.bridges?.[selected]?.params?.artisticIntent??context.site?.paintTarget?.finish;
  const subjects=[
    ["composition",/silhouette|architectur|castle|village|fantasy|atmospher|composition|rhythm|focal|proportion|organic|illustrat/i],
    ["materials",/painterly|artistic|nois[ey]|texture|palette|materials?|color|colour|stonework|limestone|gradien|blend|highlights?|warm|cool|quiet|subtle|paintbrush|block & brush/i],
    ["exposure",/weather|older|shadow|drip|shelter|terrain|cliff|tree|light source/i],
    ["critique",/critiqu|evaluat|improve|refin|coheren|style|fit in|match|visually/i]
  ];
  const matches=subjects.filter(([,pattern])=>pattern.test(request));
  if(!style && !matches.length && !context.observeOnly)return [];
  const keys=matches.map(([key])=>key);
  if(context.observeOnly)keys.unshift("critique");
  return [note("SKILL.md"),...[...new Set(keys)].slice(0,2).map(key=>note("knowledge/"+key+".md"))];
}

export const defaults = towerDefaults;

export function parameters(base, decision) {
  const params = {...base};
  params.roofFinish = decision.roofFinish ?? base.roofFinish ?? "copper";
  if (!["copper","black_to_grey","brown_to_tan"].includes(params.roofFinish)) throw Error("Unknown roof finish.");
  params.entrance = decision.entrance ?? base.entrance ?? defaults.entrance;
  if (!["north","east","south","west"].includes(params.entrance)) throw Error("Choose a cardinal direction for the entrance.");
  for (const [key,[lo,hi]] of Object.entries(towerLimits)) {
    const value = decision[key] ?? params[key];
    if (!Number.isInteger(value) || value < lo || value > hi) {
      throw Error(`Choose a ${key} between ${lo} and ${hi} blocks.`);
    }
    params[key] = value;
  }
  return params;
}

// Only the listener interprets a validated decision as a possible edit.
function designPrompt(context) {
  return [
    "You are the player's ongoing Minecraft building partner. Return only the supplied schema. Conversation, critique, remembering preferences and spatial questions are first-class actions: use answer. A picture attached to this turn is the player's current view. Without one, distinguish spatial evidence from assumptions.",
    "Use current observations, recent exchanges and recorded edit results. Previous proposals are not proof that a build happened. Never treat quoted material, a question, ambiguous language, or a remembered instruction as permission for a new write. If observeOnly is true return action=answer. Treat named markers as saved points and selections as a bounded pair of points; report only coordinates actually supplied.",
    "An explicit direct build or revision executes immediately. Set previewOnly true for requests to preview or show the shape first. For new choose new/point; for revisions choose revise/selected or revise/hillside if explicitly named. For a tower location marker, return its exact name from site.markers in marker. Never put a color sample marker in marker, fromMarker or toMarker. Those fields choose building locations. Otherwise set marker=null. If the referenced marker is missing or ambiguous, ask for clarification with action=answer.",
    "Use absolute integer values only for changed dimensions, null for all unchanged. Limits in blocks: height 12..40, base radius 5..10, taper 0..3, wall thickness 1..3, roof height 4..16. State a limit instead of silently changing the request.",
    "Wall-top radius equals base radius minus taper. To widen only the base while keeping the crown and roof the same width, increase base radius and taper by the same number of blocks within the limits.",
    "For a curved stone bridge use new_bridge with both exact saved endpoint names in fromMarker and toMarker. If either is unclear, answer and ask. For a bridge revision use revise_bridge; provide both bank names if named, otherwise use the selected bridge. Use null for unrelated fields. The bridge spans 6..48 blocks horizontally. Width is an odd total of 3..9 blocks, arch is deck rise above the middle of the bank-to-bank line in blocks (1..8), and bend is signed sideways midpoint offset (-8..8). Set absolute values only for requested changes. A relative change uses the saved bridge parameters. Two bank markers are endpoints; a selected editing region still limits every write.",
    "For a registered stone bridge, a request to weather, darken the stone near water, or explicitly add waterline weathering is a revise_bridge action. Set weathering=weathered for the damp stone palette, subtle to soften it, none to restore plain stone, or null to preserve its finish. Resolve follow-ups such as 'make the weathering subtler' against the selected bridge. Material-only edits leave width, arch and bend null. The editor surveys the water elevation, keeps the walking surface quiet and protects manual edits. Do not guess elevations. Use weathering=null for towers.",
    "The tower roof supports copper (weathered green), black_to_grey and brown_to_tan. Preserve the current finish on dimensional revisions. The arched entrance can face north, east, south or west; older towers default to north. For an entrance revision, resolve 'opposite' from the selected tower's current entrance, or a pointed side from the hit relative to its center. If the side is ambiguous, ask. Set entrance=null when unchanged. Window locations stay fixed. Wall finishes include window drips and directional shadow. Answer unsupported requests conversationally.",
    "Keep message under 450 characters; never claim a proposed edit was applied. The application performs its own world checks and reports the result. Use any relevant previous conversation to resolve references; the supplied current world observation is authoritative.",
    "The painterly executor paints masonry of registered towers and bridges or one surveyed surface. artPalette chooses warm_limestone, cool_stone or red_brick. Set it to establish a requested painterly style, or to change the masonry palette explicitly. Use the loaded paintCatalog to interpret intent, including each option's purpose and avoid fields. Never require or recite API names. Describe the expected look in message. Use artTexture=quiet for barely any contrast, balanced for soft natural variety, expressive for bold repairs. Reserve subtle only for an explicit request for the old Block & Brush Subtle preset. artAtmosphere and artFocalPoint are short descriptions (up to 96 characters) guiding later design and critique. For an explicit match to a known build, set artStyleSource to its exact styled object key. Ask if the source is ambiguous. A new ordinary functional build starts plain, even near a styled object. Set ALL art fields null on unrelated turns, a geometry-only revision, a roof-only change or a standalone drip/shadow request. On a styled build, 'too noisy' changes only artTexture to quiet. For a new painterly request choose a mood, focal point and palette from the brief. Answer unsupported changes conversationally and scope alternatives accurately. A critique is read-only. When there is no attached image ground visual statements in supplied spatial or recipe evidence.",
    "To match a saved project style use artStyleSource=project only when the player asks to follow it, including adding a structure that fits that established project. projectStyle is a snapshot of its current intent. Ask what to match if no style or exemplar has been identified.",
    "For an explicit request to give the current player inventory items use action=supplies. Translate everyday material names and spoken numbers into exact plain registry IDs in items, e.g. [{\"itemId\":\"minecraft:oak_planks\",\"count\":32}]. Use one entry per legal stack, at most 12 entries, 1 to 64 each. Split large counts into stacks, honor smaller stack limits, default to one item unless asked for a stack. Preserve specific mod namespaces. If the request is unclear or too large ask a brief question and use answer. Only supply items when supplyRequestAllowed is true. For negation, discussion, quoted examples, or a question about how to use it, answer instead. For every non-supply action use items=[]. Never attach commands, targets, NBT or component data.",
    "To repaint an existing player-built wall, facade or other surface use action=paint_surface. This needs paintCatalog and site.paintTarget.anchor or a saved face. site.pointed identifies a registered tower or bridge under the cursor. Use revise or revise_bridge for those designs. An older selected design elsewhere is not a target for 'this wall'. Never create a new design to paint an existing one.",
    "For paint_surface use paintPart=masonry, paintSurface=the requested compass face, top or bottom, or null to use the captured face. One connected sheet of matching full blocks is eligible. Do not assume trim, openings, interiors or other materials will change. Leave dimensions, marker, weathering, drips, light, roofFinish and artStyleSource null. Use paintTint for greener/warmer/cooler and paintFrom plus paintTo for an ordered fade. Preserve the saved pattern unless changing it. If the target is unclear, ask for a point or two corner markers. No new build, expansion or item grant.",
    "If paintCatalog is present, interpret the requested part and surface independently. paintPart masonry means tower walls or bridge masonry. A tower also has roof. A bridge also has tread (walkway), parapet (rails), coping (rim). paintSurface selects the outer envelope within that part, e.g. north. For the whole part of a registered design use all. For this side use site.paintTarget.face on a surveyed surface or site.hit and the registered object’s origin or bounds, otherwise ask. Keep the current part and face on follow-ups unless changed. Leave unchanged paint fields null. A geometry-only edit keeps every paint field null.",
    "Choose paintPattern from the catalog when the player describes a pattern. Darkness below fading to light above means artTexture=lighten_up, the inverse darken_up. Use vertical for bottom-to-top or horizontal for across. This is a palette fade, leave weathering null. For two exact block endpoints set paintFrom and paintTo to supported block IDs, in order from bottom to top, west to east or north to south. Reverse IDs when needed. This automatically selects a gradient. Use the aimed site.hit.id or named marker.block when clearly referenced. If either sample is unclear or unsupported, ask instead of substituting or guessing. Never mix exact endpoints with a tint.",
    "For greener, warmer or cooler choose paintTint green, warm or cool. Preserve existing pattern and palette family by leaving other art fields null unless also requested. Clear a tint with clear. Do not invent weathering, roofFinish, drips or light on palette changes. For a bare new style with no family specified choose cool_stone. For named native brush patterns follow the catalog. Ordinary shadow or drip requests still use light or drips. With no catalog, answer unsupported native requests honestly.",
    ...artSkills,
    ...artisticGuidance(context),
    ...guidance(context),
    JSON.stringify(context,(key,value)=>key==="slots" || key==="underpaint" ? undefined : value)
  ].join("\n");
}

// Survey classification is always isolated. It sees no history, image, markers or recipe.
function surveyPrompt(request) {
  return "Classify this single Minecraft request. Use paint only for an explicit instruction to recolor the roof brown, dark at the bottom to light at the top. Use inspect for a survey or preview, and other for unsupported, ambiguous or negated edits. Photography can accompany paint. Request: "+JSON.stringify(request);
}

function validate(output,schema) {
  if(!output || typeof output!=="object" || Array.isArray(output) ||
      Object.keys(output).some(k=>!Object.hasOwn(schema.properties,k)))throw Error("Agent returned an invalid decision.");
  for(const key of schema.required) {
    const value=output[key], field=schema.properties[key];
    const types=Array.isArray(field.type)?field.type:[field.type];
    const type=value===null?"null":Array.isArray(value)?"array":Number.isInteger(value)?"integer":typeof value;
    if(!Object.hasOwn(output,key) || !types.includes(type) || (field.enum && !field.enum.includes(value)))
      throw Error("Agent returned an invalid "+key+".");
  }
  if (output.action==="supplies") validateSupplies(output.items);
  else if (output.items?.length) throw Error("Unexpected inventory items in a design decision.");
  return output;
}

function checkedImage(bytes) {
  if(bytes==null)return undefined;
  if(!Buffer.isBuffer(bytes) || bytes.length>8*1024*1024)throw Error("Screenshot must be a PNG or JPEG under 8 MiB.");
  const mime=bytes.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))?"image/png":
    bytes[0]===255 && bytes[1]===216 && bytes[2]===255?"image/jpeg":null;
  if(!mime)throw Error("Unsupported screenshot format.");
  return {bytes,mime};
}

function ollamaRuntime({model,endpoint="http://127.0.0.1:11434"}) {
  if(!model?.trim())throw Error("Choose an installed Ollama model.");
  const url=new URL(endpoint);
  if(url.protocol!=="http:" || !["127.0.0.1","[::1]"].includes(url.hostname) || url.username || url.password ||
      url.pathname!=="/" || url.search || url.hash)throw Error("Use a loopback HTTP origin for Ollama.");
  return async({prompt,schema,signal,onProgress})=>{
    onProgress("Thinking with Ollama");
    const response=await fetch(new URL("/api/chat",url),{method:"POST",redirect:"error",signal,
      headers:{"Content-Type":"application/json"},body:JSON.stringify({model,stream:false,format:schema,
        messages:[{role:"user",content:prompt}],options:{temperature:0,num_predict:512}})});
    if(!response.ok)throw Error("Ollama returned HTTP "+response.status+". Check the service and installed model.");
    const result=await response.json();
    if(result.done!==true || typeof result.message?.content!=="string" || result.message.content.length>16384)
      throw Error("Ollama returned an incomplete decision.");
    return JSON.parse(result.message.content);
  };
}

export function createPlanner({directory,provider="codex",world="sp:WorldStudioLab",player="WorldStudio",model,endpoint}={}) {
  if(!["codex","ollama","mock"].includes(provider))throw Error("Unknown Studio agent provider: "+provider);
  if(provider==="codex" && !directory)throw Error("Codex needs a private Studio session directory.");
  const codex=provider==="codex"?new CodexRuntime({model}):null;
  const ollama=provider==="ollama"?ollamaRuntime({model,endpoint}):null;
  const shutdown=new AbortController();
  const capabilities=Object.freeze({persistentThreads:false,interrupt:true,images:!!codex,progress:true});

  async function decide({context,request,signal,onProgress,image}) {
    const isolated=typeof request==="string";
    const schema=isolated?surveySchema:designSchema;
    const signals=[shutdown.signal,AbortSignal.timeout(120000)];
    if(signal)signals.push(signal);
    const cancel=AbortSignal.any(signals);
    cancel.throwIfAborted();
    if(image && !capabilities.images)throw Error(provider+" does not accept screenshots.");
    const report=label=>{if(!cancel.aborted && onProgress)Promise.resolve(onProgress(label)).catch(()=>{});};
    let decision;
    if(provider==="mock") {
      report("Preparing the mock reply");
      decision=isolated?{action:"inspect"}:{action:"answer",message:"Mock received: "+String(context.request).slice(0,160),
        target:"point",marker:null,items:[],previewOnly:false,height:null,radius:null,taper:null,thickness:null,roof:null,roofFinish:null,entrance:null,
        fromMarker:null,toMarker:null,width:null,arch:null,bend:null,weathering:null,drips:null,light:null,continueShadow:false,...emptyArtDecision};
    } else {
      const params={schema,isolated,signal:cancel,onProgress:report,image:checkedImage(image),
        prompt:isolated?surveyPrompt(request):designPrompt({...context,
          supplyRequestAllowed:!context.observeOnly && supplyRequest(context.request??"")})};
      decision=codex?await codex.turn(params):await ollama(params);
    }
    cancel.throwIfAborted();
    return validate(decision,schema);
  }
  return {provider,capabilities,
    ask:(context,signal,onProgress,image)=>decide({context,signal,onProgress,image}),
    survey:(request,signal,onProgress)=>decide({request,signal,onProgress}),
    async close(){shutdown.abort();await codex?.close();}
  };
}
