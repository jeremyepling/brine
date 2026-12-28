import {valueNoise, weatheringPalette} from "./materials.ts";
import type {Voxel} from "./voxels.ts";

/** Solid, state-free blocks. The base covers the quiet areas between tonal accents. */
export const painterlyPalettes = {
  warm_limestone: {deepShadow:"brown_terracotta", shadow:"dripstone_block", midtone:"sandstone", base:"cut_sandstone", light:"smooth_sandstone"},
  cool_stone: {deepShadow:"deepslate_bricks", shadow:"polished_tuff", midtone:"tuff", base:"stone_bricks", light:"smooth_stone"},
  red_brick: {deepShadow:"nether_bricks", shadow:"brown_terracotta", midtone:"terracotta", base:"bricks", light:"granite"}
} as const;
export const painterlyMaterials: readonly string[] = Object.freeze(
  [...new Set(Object.values(painterlyPalettes).flatMap(palette=>Object.values(palette)))]
);
// Placement allowlist only. Candidate selection and color relationships live in Block & Brush.
export const brushMaterials: readonly string[] = Object.freeze(
  [...new Set([...painterlyMaterials,
    ...("stone andesite polished_andesite polished_diorite diorite blackstone polished_blackstone " +
      "cobbled_deepslate polished_deepslate deepslate_tiles cobblestone mossy_stone_bricks " +
      "mossy_cobblestone moss_block green_terracotta green_concrete lime_terracotta lime_concrete " +
      "dark_prismarine prismarine_bricks warped_planks waxed_weathered_cut_copper " +
      "waxed_oxidized_cut_copper waxed_cut_copper waxed_exposed_cut_copper calcite quartz_block " +
      "packed_mud mud_bricks red_sandstone blue_concrete cyan_concrete black_concrete white_concrete " +
      "gray_concrete light_gray_concrete red_concrete yellow_concrete orange_concrete brown_concrete " +
      "white_terracotta black_terracotta cyan_terracotta " +
      "red_terracotta").split(" ")])]
);
export type PaletteName = keyof typeof painterlyPalettes;
const thresholds = {
  quiet: {shadow:-.29, midtone:-.19, light:.23},
  balanced: {shadow:-.18, midtone:-.075, light:.14},
  expressive: {shadow:-.13, midtone:-.035, light:.095}
} as const;
export interface BrushLayout {
  material: PaletteName; intent: string; pattern: string; surface: string; tint: string;
  part: string; seed: number; size: number; mix: string[]; slots: string; endpoints: string[];
}
export interface ArtisticIntent {
  version: 1;
  revision: number;
  approach: "painterly";
  palette: PaletteName;
  texture: keyof typeof thresholds | "subtle" | "lighten_up" | "darken_up";
  brushLayout?: BrushLayout;
  underpaint?: BrushLayout[];
  legacyBase?: ArtisticIntent;
  brushStops?: readonly string[];
  atmosphere: string;
  focalPoint: string;
  regions: object;
}

/** Validate the executable intent once per recipe, before yielding any block changes. */
export function validateArtisticIntent(intent: ArtisticIntent | null | undefined): void {
  if (intent==null) return;
  if (intent.version!==1 || intent.approach!=="painterly" || !Number.isSafeInteger(intent.revision) || intent.revision<1)
    throw new RangeError("Use a version 1 painterly intent with an integer revision.");
  if (!Object.hasOwn(painterlyPalettes,intent.palette) ||
      (!["subtle","lighten_up","darken_up"].includes(intent.texture) && !Object.hasOwn(thresholds,intent.texture)))
    throw new RangeError("Choose a registered painterly palette and texture.");
  if (intent.brushLayout) {
    if (intent.brushLayout.intent!==intent.texture || intent.brushLayout.material!==intent.palette ||
        (intent.underpaint?.length??0)>31) throw new RangeError("Invalid paint history.");
    for (const layer of [intent.brushLayout,...(intent.underpaint??[])]) {
      if (!Array.isArray(layer.mix) || !layer.mix.length || layer.mix.length>5 ||
          layer.mix.some(id=>!brushMaterials.includes(id)) || new Set(layer.mix).size!==layer.mix.length ||
          typeof layer.slots!=="string" || !/^[-0-4]{1,16384}$/.test(layer.slots) ||
          [...layer.slots].some(s=>s!=="-" && Number(s)>=layer.mix.length) ||
          !["masonry","roof","parapet","tread","coping"].includes(layer.part))
        throw new RangeError("Invalid saved brush layout.");
    }
    if(intent.legacyBase?.brushLayout || intent.legacyBase?.legacyBase)throw new RangeError("Nested paint base.");
    validateArtisticIntent(intent.legacyBase);
  }
  if (intent.texture!=="subtle" && intent.brushStops!==undefined)
    throw new RangeError("Only Subtle uses saved masonry stops.");
  if (intent.texture==="subtle") {
    const palette=painterlyPalettes[intent.palette], stops=intent.brushStops;
    const allowed=new Set<string>(Object.values(palette));
    if (!Array.isArray(stops) || stops.length!==4 || stops[2]!==palette.base ||
        stops.some(id=>!allowed.has(id))) throw new RangeError("Use only the saved masonry palette for Subtle.");
  }
}

/** Sample a smooth 3D field by interpolating two adjacent seeded noise planes. */
function field({x,y,z}: Voxel, scale:number, seed:number): number {
  const level=Math.floor(y/scale);
  const fraction=y/scale-level;
  const mix=fraction*fraction*(3-2*fraction);
  const sample=(layer:number) => valueNoise(x/scale,z/scale,seed+layer*101);
  return (1-mix)*sample(level) + mix*sample(level+1);
}

/**
 * Paint one eligible masonry voxel. Local coordinates anchor patches across edits
 * and schematic exports. Intent revisions and descriptive metadata never reseed them.
 * Foundation height is the lowest designed course in the same local coordinates.
 */
export function painterlyStone(p:Voxel, intent:ArtisticIntent, foundation:number): string {
  const palette=painterlyPalettes[intent.palette];
  const macro=field(p,11,67)-.5;
  const medium=field(p,3.4,137)-.5;
  const foundationShade=.085*Math.max(0,1-Math.max(0,p.y-foundation)/6);
  const tone=.90*macro+.44*medium-foundationShade;
  if (intent.texture==="subtle") {
    // Block & Brush chose the four materials. Reuse the existing Studio field unchanged.
    const [shadow,midtone,base,light]=intent.brushStops!;
    const levels=thresholds.balanced;
    return tone<levels.shadow ? shadow : tone<levels.midtone ? midtone : tone>levels.light ? light : base;
  }
  if(intent.texture==="lighten_up" || intent.texture==="darken_up")throw Error("This gradient needs a brush layout.");
  const levels=thresholds[intent.texture];
  if (tone<levels.shadow) return palette.shadow;
  if (tone<levels.midtone) return palette.midtone;
  if (tone>levels.light) return palette.light;
  return palette.base;
}

/** Replay the saved part-local order. Dashes keep the previous layer, including untouched plain blocks. */
export function paintSampler(intent:ArtisticIntent | null | undefined) {
  const layers=intent?.brushLayout ? [intent.brushLayout,...(intent.underpaint??[])] : [];
  const base=layers.length ? intent?.legacyBase : intent;
  const cursors=new Map<string,number>();
  return {
    sample(part:string,p:Voxel,foundation:number,plain:string) {
      const i=cursors.get(part)??0;
      cursors.set(part,i+1);
      for(const layer of layers) {
        if(layer.part!==part)continue;
        const slot=layer.slots[i];
        if(slot===undefined)throw Error("Incomplete brush layout.");
        if(slot!=="-")return {material:layer.mix[Number(slot)],palette:layer.material};
      }
      return part==="masonry" && base ? {material:painterlyStone(p,base,foundation),palette:base.palette}
        : {material:plain,palette:undefined};
    },
    finish() {
      if(layers.some(l=>cursors.get(l.part)!==l.slots.length))throw Error("Saved brush layout no longer fits the design.");
    }
  };
}

/** Apply a real stain or shadow without lightening already dark stone inside the mask. */
export function painterlyShade(base:string, name:PaletteName, tone:"deepShadow"|"shadow"|"midtone"): string {
  const palette=painterlyPalettes[name];
  if (base===palette.deepShadow || (tone==="midtone" && base===palette.shadow)) return base;
  return palette[tone];
}

/** Translate the existing waterline mask into tones of the selected artistic palette. */
export function painterlyWeathering(base:string, name:PaletteName, wetMaterial:string): string {
  if (wetMaterial===weatheringPalette.wet) return painterlyShade(base,name,"shadow");
  if (wetMaterial===weatheringPalette.transition) return painterlyShade(base,name,"midtone");
  if (wetMaterial===weatheringPalette.highlight) return painterlyPalettes[name].light;
  return base;
}
