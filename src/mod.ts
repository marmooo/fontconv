import { getLigatureMap, parseLigatures } from "./ligature.ts";
import type { Ligature } from "./ligature.ts";
// @ts-expect-error: wawoff2 ships no types
import { compress, decompress } from "wawoff2";
// @types/opentype.js is still 1.3.x (pre-2.0 names/variation),
// so the import is cast to the local shapes in types.ts.
// @ts-expect-error: opentype.js ships no types
import opentypeImport from "opentype.js";
import {
  filterGlyphs,
  font2svgFont,
  parseCmap14,
  parseVariation,
} from "@marmooo/ttf2svg";
import type { IvdEntry, VariationCoords } from "@marmooo/ttf2svg";
// @ts-expect-error: svg2ttf ships no types
import svg2ttf from "svg2ttf";
// @ts-expect-error: ttf2eot ships no types
import ttf2eot from "ttf2eot";
// @ts-expect-error: ttf2woff ships no types
import ttf2woff from "ttf2woff";
import type { FontContent, FontGlyph, FontObject, Options } from "./types.ts";

export type { Ligature } from "./ligature.ts";
export type {
  Font,
  FontContent,
  FontGlyph,
  FontObject,
  Glyph,
  Options,
  VariationCoords,
} from "./types.ts";

interface GlyphOptions {
  name?: string;
  unicode?: number;
  advanceWidth: number;
  path?: FontGlyph["path"];
}

const opentype = opentypeImport as {
  Font: new (
    options: {
      familyName: string;
      styleName: string;
      unitsPerEm: number;
      ascender: number;
      descender: number;
      glyphs: FontGlyph[];
    },
  ) => FontObject;
  Glyph: new (options: GlyphOptions) => FontGlyph;
  parse(buffer: ArrayBuffer): FontObject;
};
const { Font, Glyph, parse } = opentype;

// Extra tables/glyph data injected into a written binary font.
interface SfntExtra {
  ivd?: { base: number; vs: number; gid: number }[]; // gid -1 = default UVS
  colr?: Uint8Array;
  cpal?: Uint8Array | null;
  glyphNames?: (string | number | undefined)[];
}
// import ttf2woff2 from "npm:ttf2woff2@5.0.0";
// import * as fonteditor from "npm:fonteditor-core@2.3.3"; // glyph names are lost

export { getLigatureMap };

export function isOTF(uint8Array: FontContent): boolean {
  return uint8Array[0] === 0x4F &&
    uint8Array[1] === 0x54 &&
    uint8Array[2] === 0x54 &&
    uint8Array[3] === 0x4F;
}

export function isTTF(uint8Array: FontContent): boolean {
  const magic = typeof uint8Array === "string"
    ? uint8Array.slice(0, 4)
    : String.fromCharCode(...uint8Array.subarray(0, 4));
  return magic === "\x00\x01\x00\x00" || magic === "true" ||
    magic === "typ1";
}

export function isEOT(uint8Array: FontContent): boolean {
  // "LP" at 34 is necessary but not sufficient: those bytes are
  // a table checksum in sfnt/WOFF, so known magics win first.
  return !isTTF(uint8Array) && !isOTF(uint8Array) &&
    !isWOFF(uint8Array) && !isWOFF2(uint8Array) &&
    uint8Array[34] === 0x4C && uint8Array[35] === 0x50;
}

export function isSVG(object: unknown): object is string {
  return typeof object === "string";
}

export function isWOFF(uint8Array: FontContent): boolean {
  return uint8Array[0] === 0x77 &&
    uint8Array[1] === 0x4F &&
    uint8Array[2] === 0x46 &&
    uint8Array[3] === 0x46;
}

export function isWOFF2(uint8Array: FontContent): boolean {
  return uint8Array[0] === 0x77 &&
    uint8Array[1] === 0x4F &&
    uint8Array[2] === 0x46 &&
    uint8Array[3] === 0x32;
}

// glyph names are lost
//   difficult: OTF --> TTF
//   easy:      OTF --> SVG --> TTF
// export function otf2ttf(otf) {
//   const ttfObj = fonteditor.default.otf2ttfobject(otf);
//   const ttfBuffer = new fonteditor.default.TTFWriter().write(ttfObj);
//   return new Uint8Array(ttfBuffer);
// }
// opentype.js parse failures on malformed input surface as
// bare DataView RangeErrors; name the actual problem instead.
// opentype.js expands cmap format 12 groups codepoint by
// codepoint; a crafted endCode (0x95000065) OOMs the process
// before any error. Validate groups before handing over.
function validateCmap12(bytes: Uint8Array): void {
  let cmap: Uint8Array | null;
  try {
    cmap = extractTable(bytes, "cmap");
  } catch {
    return; // opentype.js parse will report it as Invalid font data
  }
  if (!cmap || cmap.length < 4) return;
  const view = new DataView(cmap.buffer, cmap.byteOffset, cmap.byteLength);
  const count = view.getUint16(2, false);
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (4 + i * 8 + 8 > cmap.length) return;
    const sub = view.getUint32(4 + i * 8 + 4, false);
    if (sub + 16 > cmap.length || view.getUint16(sub, false) !== 12) continue;
    const groups = view.getUint32(sub + 12, false);
    if (sub + 16 + groups * 12 > cmap.length) {
      throw new Error("Invalid font data: truncated cmap format 12");
    }
    for (let g = 0; g < groups; g++) {
      const o = sub + 16 + g * 12;
      const start = view.getUint32(o, false);
      const end = view.getUint32(o + 4, false);
      if (end > 0x10FFFF || start > end) {
        throw new Error(
          `Invalid font data: cmap format 12 range ${start}..${end}`,
        );
      }
      total += end - start + 1;
      if (total > 0x110000) {
        throw new Error("Invalid font data: cmap format 12 too large");
      }
    }
  }
}

function parseFont(buffer: ArrayBuffer): FontObject {
  validateCmap12(new Uint8Array(buffer));
  try {
    return parse(buffer);
  } catch (error) {
    throw new Error(
      `Invalid font data: ${
        error instanceof Error ? error.message : String(error)
      }`,
      { cause: error },
    );
  }
}

export function otf2ttf(
  otf: Uint8Array,
  options: Options = {},
): Uint8Array {
  const opts = normalizeOptions(options, ".ttf");
  const buffer = new Uint8Array(otf);
  const font = parseFont(
    buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    ) as ArrayBuffer,
  );
  applyVariation(font, opts);
  return convertBinary(font, buffer, ".ttf", opts);
}

// // TODO: not work
// export function eot2ttf(eot) {
//   const ttfObj = fonteditor.default.eot2ttf(eot.buffer);
//   const ttfBuffer = new fonteditor.default.TTFWriter().write(ttfObj);
//   return new Uint8Array(ttfBuffer);
// }

export async function getFont(
  fontContent: FontContent,
): Promise<FontObject> {
  if (isSVG(fontContent)) {
    if (!/<svg[\s>]/.test(fontContent.slice(0, 4096))) {
      throw new Error("Invalid font data: not an SVG font");
    }
    const ttf = svg2ttf(fontContent);
    return parseFont(ttf.buffer.buffer as ArrayBuffer);
  } else if (isWOFF2(fontContent)) {
    const data = await decompress(fontContent);
    return parseFont(Uint8Array.from(data).buffer as ArrayBuffer);
  } else if (isEOT(fontContent)) {
    // const ttf = eot2ttf(fontContent);
    // return parse(ttf.buffer);
    throw new Error(".eot format input is not supported.");
  } else {
    // Node Buffers are views into a pool; parse needs the exact
    // bytes, not the whole backing buffer.
    return parseFont(
      fontContent.buffer.slice(
        fontContent.byteOffset,
        fontContent.byteOffset + fontContent.byteLength,
      ) as ArrayBuffer,
    );
  }
}

// Raw sfnt bytes are needed for cmap format 14 (IVD) and COLRv1
// parsing in ttf2svg. WOFF tables are compressed, so only
// TTF/OTF input (and WOFF2 after decompression) provides them;
// WOFF input still gets COLRv0 via opentype.js, but no IVD.
async function getFontAndBuffer(
  fontContent: FontContent,
): Promise<{ font: FontObject; buffer: Uint8Array | undefined }> {
  if (isWOFF2(fontContent)) {
    const data = Uint8Array.from(await decompress(fontContent));
    return {
      font: parseFont(
        data.buffer.slice(
          data.byteOffset,
          data.byteOffset + data.byteLength,
        ) as ArrayBuffer,
      ),
      buffer: data,
    };
  }
  const font = await getFont(fontContent);
  const buffer =
    !isSVG(fontContent) && (isTTF(fontContent) || isOTF(fontContent))
      ? new Uint8Array(fontContent)
      : undefined;
  return { font, buffer };
}

// ttf2svg 0.3 no longer emits glyph-name; svg2ttf needs it to keep
// glyph names (and ligature names) in the generated TTF.
function svgWithGlyphNames(font: FontObject, svg: string): string {
  const names = new Map<string, string>();
  for (const glyph of Object.values(font.glyphs.glyphs)) {
    if (glyph.unicode != null && typeof glyph.name === "string" && glyph.name) {
      if (glyph.unicode <= 0x10FFFF) {
        names.set(String.fromCodePoint(glyph.unicode), glyph.name);
      }
    }
  }
  const ligatureNames = new Set<string>();
  const ligatureUnicodes = new Set<string>();
  for (const ligature of Object.values(getLigatureMap(font, "by"))) {
    ligatureNames.add(ligature.name);
    const glyph = font.glyphs.get(ligature.by);
    names.set(
      ligature.name,
      typeof glyph?.name === "string" && glyph.name
        ? glyph.name
        : ligature.name,
    );
    if (typeof glyph?.name === "string" && glyph.name) {
      ligatureNames.add(glyph.name);
    }
    if (glyph?.unicode != null) {
      ligatureUnicodes.add(String.fromCodePoint(glyph.unicode));
    }
  }
  const escapeAttr = (value: string) =>
    // deno-lint-ignore no-control-regex
    value.replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD]/g, "")
      .replaceAll("&", "&amp;").replaceAll('"', "&quot;")
      .replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return svg.replace(
    /<glyph unicode="([^"]*)"/g,
    (match: string, unicode: string) => {
      const decoded = unicode
        .replaceAll("&quot;", '"')
        .replaceAll("&amp;", "&")
        .replace(
          /&#(\d+);/g,
          (_: string, code: string) => String.fromCodePoint(Number(code)),
        );
      const name = names.get(decoded);
      return name
        ? `<glyph glyph-name="${escapeAttr(name)}" unicode="${unicode}"`
        : match;
    },
  ).replace(
    // svg2ttf deduplicates glyphs by width + path; a missing
    // horiz-adv-x (ttf2svg omits it when it equals unitsPerEm)
    // defeats that and duplicates ligature glyphs.
    /<glyph ([^>]*?)\/>/g,
    (match: string, attrs: string) => {
      if (attrs.includes("horiz-adv-x=")) return match;
      // Only ligature glyphs and their unicode twins: giving every
      // glyph a width would also merge distinct empty glyphs.
      const name = attrs.match(/glyph-name="([^"]*)"/)?.[1];
      const unicode = attrs.match(/unicode="([^"]*)"/)?.[1];
      const decoded = unicode
        ?.replaceAll("&quot;", '"')
        .replaceAll("&amp;", "&")
        .replace(
          /&#(\d+);/g,
          (_: string, code: string) => String.fromCodePoint(Number(code)),
        );
      return (name !== undefined && ligatureNames.has(name)) ||
          (unicode !== undefined && ligatureNames.has(unicode)) ||
          (decoded !== undefined && ligatureUnicodes.has(decoded))
        ? `<glyph ${attrs} horiz-adv-x="${font.unitsPerEm}"/>`
        : match;
    },
  );
}

// Written sfnt for a binary output format, with cmap format 14
// (IVD) and COLR/CPAL injected. opentype.js always writes CFF
// outlines; a .ttf output swaps the CFF table for glyf/loca
// converted from the same glyph paths, so glyph ids (and the
// injected tables) stay valid across every binary format.
function sfntBinary(
  font: FontObject,
  format: string,
  extra: SfntExtra = {},
): Uint8Array {
  let binary: Uint8Array = new Uint8Array(font.toArrayBuffer());
  const replacements = new Map<string, Uint8Array | null>();
  let magic: number | undefined;
  if (
    (format === ".ttf" || format === ".woff" || format === ".eot") &&
    isOTF(binary)
  ) {
    const glyf = cffToGlyf(font, binary, extra.glyphNames);
    replacements.set("CFF ", null);
    replacements.set("glyf", glyf.glyf);
    replacements.set("loca", glyf.loca);
    replacements.set("maxp", glyf.maxp);
    replacements.set("head", glyf.head);
    replacements.set("post", glyf.post);
    magic = 0x00010000;
  }
  if (extra.ivd && extra.ivd.length > 0) {
    const cmap = extractTable(binary, "cmap");
    if (cmap) replacements.set("cmap", cmapWithFormat14(cmap, extra.ivd));
  }
  if (extra.colr) replacements.set("COLR", extra.colr);
  if (extra.cpal) replacements.set("CPAL", extra.cpal);
  // Always rebuild: sorts the table directory (opentype.js
  // writes it unsorted) and fixes checksums/head adjustment.
  binary = rebuildSfnt(binary, replacements, magic);
  return binary;
}

async function convertFormat(
  font: FontObject,
  format: string,
  extra: SfntExtra = {},
): Promise<Uint8Array> {
  const binary = sfntBinary(font, format, extra);
  switch (format) {
    case ".otf":
    case ".ttf":
      // .otf: Returns glyf-based outlines if input is TTF. True CFF conversion
      // (glyf -> CFF) is not supported in JavaScript yet. All modern environments
      // accept glyf outlines in an .otf container.
      return binary;
    case ".eot":
      return ttf2eot(binary);
    case ".woff":
      return ttf2woff(binary);
    case ".woff2":
      return await compress(binary);
    default:
      throw new Error(`${format} is not a supported format.`);
  }
}

// Shared binary-output path for convert() and otf2ttf(): subset,
// include IVD variant and COLR layer glyphs as extra glyphs,
// then inject cmap14 / COLR / CPAL with remapped glyph ids.
function prepareBinary(
  font: FontObject,
  buffer: Uint8Array | undefined,
  _format: string,
  options: Options,
): { tempFont: FontObject; extra: SfntExtra } {
  // Dedupe the selection (repeated text/code, alias codepoints
  // sharing a glyph) and drop glyph 0: .notdef is always
  // prepended by createTemporaryFont, and stringToGlyphs maps
  // characters missing from the font to it, which used to
  // produce a duplicate .notdef and an empty cmap silently.
  const seen = new Set<number>();
  const glyphs = (filterGlyphs(font, options) as FontGlyph[]).filter(
    (glyph) => {
      if (glyph.index === undefined || glyph.index === 0) return false;
      if (seen.has(glyph.index)) return false;
      seen.add(glyph.index);
      return true;
    },
  );
  if (glyphs.length < 1) {
    throw new Error(
      `No glyphs found for the given options: ${JSON.stringify(options)}`,
    );
  }
  const { entries, variantGlyphs } = ivdVariantGlyphs(
    font,
    buffer,
    glyphs,
    options,
  );
  const color = colorGlyphs(font, buffer, glyphs, options);
  const { font: tempFont, glyphOrder } = createFont(
    font,
    glyphs,
    options,
    [...variantGlyphs, ...color.clones],
  );
  // Source glyph id -> written glyph id. Selected glyphs win
  // over clones of the same source glyph.
  const idMap = new Map<number, number>([[0, 0]]);
  glyphOrder.forEach((glyph, i) => {
    const source = glyph.sourceGlyphIndex ?? glyph.index;
    if (source !== undefined && !idMap.has(source)) {
      idMap.set(source, i + 1);
    }
  });
  const prepended = glyphOrder.length - glyphs.length -
    variantGlyphs.length - color.clones.length;
  const ivd = entries.map((entry) => ({
    base: entry.base,
    vs: entry.vs,
    gid: entry.variantIndex === -1
      ? -1
      : 1 + prepended + glyphs.length + entry.variantIndex!,
  }));
  const tables = color.build ? color.build(idMap) : {};
  return {
    tempFont,
    extra: {
      ivd,
      ...tables,
      // Original glyph objects carry names the re-parsed
      // ligature font lost (post format 3); .ttf post needs them.
      glyphNames: [".notdef", ...glyphOrder.map((g) => g.name ?? "")],
    },
  };
}

function convertBinary(
  font: FontObject,
  buffer: Uint8Array | undefined,
  format: string,
  options: Options,
): Uint8Array {
  const { tempFont, extra } = prepareBinary(font, buffer, format, options);
  return sfntBinary(tempFont, format, extra);
}

export function getNameMap(
  font: FontObject,
): Record<string, number | undefined> {
  const map: Record<string, number | undefined> = {};
  for (const glyph of Object.values(font.glyphs.glyphs)) {
    map[String(glyph.name)] = glyph.index;
  }
  return map;
}

// opentype.js 2.0: names are grouped by platform, then field, then language.
function nameValue(font: FontObject, field: string): string | undefined {
  for (const platform of Object.values(font.names ?? {})) {
    const value = platform?.[field];
    if (value) return value.en ?? Object.values(value)[0];
  }
  return undefined;
}

function createTemporaryFont(
  font: FontObject,
  glyphs: FontGlyph[],
  options: Options = {},
): FontObject {
  const notdefGlyph = font.glyphs.get(0);
  notdefGlyph.name = ".notdef";

  // avoid the warning caused by opentype.js below
  // Undefined CHARARRAY encountered and treated as an empty string.
  glyphs.forEach((glyph) => {
    if (!glyph.name) glyph.name = "";
    // opentype.js Font construction reassigns glyph.index to
    // the subset position; remember the source id for COLR /
    // cmap14 remapping. Clones carry sourceGlyphIndex already.
    if (glyph.sourceGlyphIndex === undefined) {
      glyph.sourceGlyphIndex = glyph.index;
    }
    bakeVariation(font, glyph, options);
  });
  bakeVariation(font, notdefGlyph, options);

  const tmpFont = new Font({
    familyName: nameValue(font, "fontFamily") ?? "",
    styleName: nameValue(font, "fontSubfamily") ?? "Regular",
    unitsPerEm: font.unitsPerEm,
    ascender: font.ascender,
    descender: font.descender,
    glyphs: [notdefGlyph, ...glyphs],
  });
  tmpFont.names = font.names;
  return tmpFont;
}

function createLigaturesFont(
  font: FontObject,
  glyphs: FontGlyph[],
  options: Options = {},
  variantGlyphs: FontGlyph[] = [],
): { font: FontObject; glyphOrder: FontGlyph[] } {
  // All sequences per target glyph: getLigatureMap(font, "by")
  // keeps only the last, turning f+i->fi / f+j->fi into f+j only.
  const byTarget = new Map<number, Ligature[]>();
  const byName = new Map<string, Ligature[]>();
  for (const ligature of parseLigatures(font)) {
    // A component with no cmap entry cannot be typed; writing it
    // would produce an invalid componentCount=1 ligature.
    if (ligature.sub.length < 2 || ligature.name.length < 2) continue;
    if (!byTarget.has(ligature.by)) byTarget.set(ligature.by, []);
    byTarget.get(ligature.by)!.push(ligature);
    const target = font.glyphs.get(ligature.by);
    if (typeof target?.name === "string" && target.name) {
      if (!byName.has(target.name)) byName.set(target.name, []);
      byName.get(target.name)!.push(ligature);
    }
  }
  const ligaturesFor = (glyph: FontGlyph): Ligature[] =>
    byTarget.get(glyph.index!) ??
      (typeof glyph.name === "string" ? byName.get(glyph.name) ?? [] : []);
  // Component glyphs the subset is missing (by source glyph id,
  // so aliased codepoints sharing a glyph still resolve).
  const selectedIds = new Set(glyphs.map((g) => g.index));
  const ligatureGlyphs: FontGlyph[] = [];
  const added = new Set<number>();
  for (const glyph of glyphs) {
    for (const ligature of ligaturesFor(glyph)) {
      for (const componentId of ligature.sub) {
        if (selectedIds.has(componentId) || added.has(componentId)) continue;
        const component = font.glyphs.get(componentId);
        if (component) {
          added.add(componentId);
          ligatureGlyphs.push(component);
        }
      }
    }
  }
  const newGlyphs = [...ligatureGlyphs, ...glyphs, ...variantGlyphs];
  const tmpFont = createTemporaryFont(font, newGlyphs, options);
  const newId = new Map<number, number>();
  newGlyphs.forEach((glyph, index) => {
    const source = glyph.sourceGlyphIndex ?? glyph.index;
    if (source !== undefined && !newId.has(source)) {
      newId.set(source, index + 1);
    }
  });
  glyphs.forEach((glyph, i) => {
    for (const ligature of ligaturesFor(glyph)) {
      const sub = ligature.sub.map((id) => newId.get(id));
      if (sub.some((id) => id === undefined)) continue;
      tmpFont.substitution.addLigature("liga", {
        sub: sub as number[],
        by: ligatureGlyphs.length + i + 1,
      });
      if (!glyph.name) glyph.name = ligature.name;
    }
  });
  const otf = tmpFont.toArrayBuffer();
  const newFont = parse(otf);
  return { font: newFont, glyphOrder: newGlyphs };
}

// Returns { font, glyphOrder }: glyphOrder[i] is the glyph at
// glyph id i + 1 in the written font (0 is .notdef), so IVD
// variant glyphs can be mapped to their new ids for cmap14.
function createFont(
  font: FontObject,
  glyphs: FontGlyph[],
  options: Options,
  variantGlyphs: FontGlyph[] = [],
): { font: FontObject; glyphOrder: FontGlyph[] } {
  const ligatureTargets = options.removeLigatures
    ? new Set<number>()
    : new Set([...parseLigatures(font)].map((l) => l.by));
  const hasLigature = glyphs.some((glyph) => ligatureTargets.has(glyph.index!));
  if (!hasLigature) {
    // Also the large-font fast path: createLigaturesFont writes
    // and re-parses the whole subset, doubling binary time/RSS
    // for CJK subsets with no ligatures at all.
    const glyphOrder = [...glyphs, ...variantGlyphs];
    return {
      font: createTemporaryFont(font, glyphOrder, options),
      glyphOrder,
    };
  }
  return createLigaturesFont(font, glyphs, options, variantGlyphs);
}

// --- ttf2svg 0.3.0 features -------------------------------------
//
// Applicable per output format:
// - .svg (SVG font): IVD sequences, COLR color/palette/
//   removeColor, variation instance, removeNotdef,
//   removeLigatures all apply (ttf2svg renders them).
// - .ttf/.otf/.woff/.woff2/.eot: variation is baked into the
//   outlines/advances; IVD is kept by injecting a cmap format 14
//   subtable (variant glyphs are included in the subset);
//   COLR/CPAL tables are injected into the written sfnt with
//   remapped glyph ids (layer glyphs join the subset; palette
//   swaps the requested palette into the default slot).
//   removeNotdef cannot apply: glyph 0 must exist.
// - viewBox/metrics/width/height/glyphHeight/translateY are
//   single-glyph SVG options in ttf2svg; fontconv has no
//   single-glyph output, so they throw instead of being ignored.

const SINGLE_GLYPH_OPTIONS = [
  "viewBox",
  "metrics",
  "width",
  "height",
  "glyphHeight",
  "translateY",
] as const;

const KNOWN_OPTIONS = new Set([
  "text",
  "textFile",
  "code",
  "codeFile",
  "name",
  "nameFile",
  "ligature",
  "ligatureFile",
  "removeLigatures",
  "removeNotdef",
  "removeNotDef",
  "removeIvd",
  "removeColor",
  "palette",
  "variation",
  ...SINGLE_GLYPH_OPTIONS,
]);

function normalizeOptions(options: Options, format: string): Options {
  // A typo'd option must not silently convert the full font.
  for (const key of Object.keys(options)) {
    if (!KNOWN_OPTIONS.has(key)) {
      throw new Error(`Unknown option "${key}"`);
    }
  }
  const opts = { ...options };
  // Historical spelling in fontconv tests/callers.
  if (opts.removeNotDef !== undefined && opts.removeNotdef === undefined) {
    opts.removeNotdef = opts.removeNotDef;
  }
  delete opts.removeNotDef;
  for (const key of SINGLE_GLYPH_OPTIONS) {
    if (opts[key] !== undefined) {
      throw new Error(
        `Option "${key}" is a single-glyph SVG option in ttf2svg and does not apply to fontconv ${format} output`,
      );
    }
  }
  return opts;
}

// Select the variation instance on the parsed font (same rules
// as ttf2svg: unknown axis / non-variable font throw, values
// clamp, unspecified axes reset to defaults).
function applyVariation(font: FontObject, options: Options): void {
  if (!options.variation) return;
  const coords = typeof options.variation === "string"
    ? parseVariation(options.variation)
    : options.variation;
  if (!font.variation || !font.tables.fvar) {
    throw new Error(
      "variation option requires a variable font (no fvar with gvar/cff2)",
    );
  }
  const axes = font.tables.fvar.axes;
  const byTag = new Map(axes.map((axis) => [axis.tag.trim(), axis]));
  const full: VariationCoords = {};
  for (const axis of axes) full[axis.tag] = axis.defaultValue;
  for (const [tag, value] of Object.entries(coords)) {
    const axis = byTag.get(tag.trim());
    if (!axis) {
      throw new Error(
        `Unknown variation axis "${tag}": font axes are ${
          axes.map((a) => a.tag.trim()).join(", ")
        }`,
      );
    }
    if (!Number.isFinite(value)) {
      throw new Error(`Invalid variation value for "${tag}": ${value}`);
    }
    full[axis.tag] = Math.min(axis.maxValue, Math.max(axis.minValue, value));
  }
  font.variation.set(full);
}

// Bake the selected instance into a glyph about to be written:
// glyph.path alone ignores variation, the transformed glyph
// carries the instance outline and advance width.
function bakeVariation(
  font: FontObject,
  glyph: FontGlyph,
  options: Options,
): void {
  if (!options.variation || !font.variation) return;
  const key = JSON.stringify(font.variation.get());
  if (glyph.variationBaked === key) return;
  glyph.variationBaked = key;
  glyph.path; // ensure points are loaded for gvar interpolation
  const varied = font.variation.getTransform(glyph, font.variation.get());
  glyph.path = varied.path as FontGlyph["path"];
  glyph.advanceWidth = varied.advanceWidth;
}

// IVD entries whose base glyph is selected, with cloned variant
// glyphs (unicode cleared so the writer cmap keeps mapping the
// base codepoint to the base glyph).
type IvdVariantEntry = IvdEntry & { variantIndex?: number };

function ivdVariantGlyphs(
  font: FontObject,
  buffer: Uint8Array | undefined,
  glyphs: FontGlyph[],
  options: Options,
): { entries: IvdVariantEntry[]; variantGlyphs: FontGlyph[] } {
  if (!buffer || options.removeIvd) return { entries: [], variantGlyphs: [] };
  let cmap14;
  try {
    cmap14 = parseCmap14(buffer);
  } catch {
    return { entries: [], variantGlyphs: [] };
  }
  // Every codepoint mapping to a selected glyph, not just
  // glyph.unicode: an IVD base may be the alias codepoint.
  const selectedIds = new Set(glyphs.map((g) => g.index));
  const selected = new Set<number>();
  for (
    const [cp, gid] of Object.entries(font.encoding.cmap.glyphIndexMap)
  ) {
    if (selectedIds.has(gid)) selected.add(Number(cp));
  }
  for (const glyph of glyphs) {
    if (glyph.unicode != null) selected.add(glyph.unicode);
  }
  const isVs = (vs: number) =>
    (vs >= 0xFE00 && vs <= 0xFE0F) || (vs >= 0xE0100 && vs <= 0xE01EF);
  const entries: IvdVariantEntry[] = [];
  const variantGlyphs: FontGlyph[] = [];
  const indexByGlyphID = new Map<number, number>();
  const numGlyphs = Object.keys(font.glyphs.glyphs).length;
  for (const [vs, { defaultRanges, nonDefault }] of cmap14) {
    if (!isVs(vs)) continue;
    for (const [base, glyphID] of nonDefault) {
      if (!selected.has(base)) continue;
      if (glyphID <= 0 || glyphID >= numGlyphs) continue; // crafted gid
      if (!indexByGlyphID.has(glyphID)) {
        const source = font.glyphs.get(glyphID);
        if (!source) continue;
        bakeVariation(font, source, options);
        indexByGlyphID.set(glyphID, variantGlyphs.length);
        const clone = new Glyph({
          name: typeof source.name === "string" ? source.name : "",
          advanceWidth: source.advanceWidth,
          path: source.path,
        });
        clone.sourceGlyphIndex = glyphID;
        clone.leftSideBearing = source.leftSideBearing;
        variantGlyphs.push(clone);
      }
      entries.push({
        base,
        vs,
        glyphID,
        variantIndex: indexByGlyphID.get(glyphID)!,
      });
    }
    // Default UVS: sequence renders as the base glyph; dropping
    // the record makes renderers treat it as missing.
    for (const [start, end] of defaultRanges) {
      for (let base = start; base <= end && base <= 0x10FFFF; base++) {
        if (selected.has(base)) {
          entries.push({ base, vs, glyphID: -1, variantIndex: -1 });
        }
      }
    }
  }
  entries.sort((a, b) => a.base - b.base || a.vs - b.vs);
  return { entries, variantGlyphs };
}

// --- sfnt table injection (cmap14 / COLR / CPAL / glyf) -------
//
// opentype.js and svg2ttf cannot write cmap format 14 or
// COLR/CPAL, so those tables are injected into the written
// sfnt afterwards, with glyph ids remapped to the subset.
// COLRv1 paint graphs are copied verbatim (their offsets are
// relative, so they survive relocation) and only the glyph id
// fields are patched; base/clip lists are rebuilt for the
// subset. Layer/variant glyphs are included in the subset as
// extra glyphs so every referenced id exists.

function checksum(bytes: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    let word = 0;
    for (let j = 0; j < 4; j++) {
      word = (word << 8) | (bytes[i + j] ?? 0);
    }
    sum = (sum + word) >>> 0;
  }
  return sum;
}

interface TableRecord {
  tag: string;
  offset: number;
  length: number;
}

function tableDirectory(binary: Uint8Array): TableRecord[] {
  const view = new DataView(
    binary.buffer,
    binary.byteOffset,
    binary.byteLength,
  );
  const numTables = view.getUint16(4, false);
  const tables: TableRecord[] = [];
  for (let i = 0; i < numTables; i++) {
    const o = 12 + i * 16;
    tables.push({
      tag: String.fromCharCode(
        binary[o],
        binary[o + 1],
        binary[o + 2],
        binary[o + 3],
      ),
      offset: view.getUint32(o + 8, false),
      length: view.getUint32(o + 12, false),
    });
  }
  return tables;
}

function extractTable(
  binary: Uint8Array | undefined,
  tag: string,
): Uint8Array | null {
  if (!binary || binary.length < 12) return null;
  const table = tableDirectory(binary).find((t) => t.tag === tag);
  if (!table || table.offset + table.length > binary.length) return null;
  return binary.slice(table.offset, table.offset + table.length);
}

// Rebuild an sfnt replacing/adding/removing (null) tables.
function rebuildSfnt(
  binary: Uint8Array,
  replacements: Map<string, Uint8Array | null>,
  magic?: number,
): Uint8Array {
  const existing = tableDirectory(binary);
  const tables: { tag: string; bytes: Uint8Array }[] = [];
  const seenTags = new Set<string>();
  for (const table of existing) {
    if (seenTags.has(table.tag)) continue; // duplicate directory entry
    seenTags.add(table.tag);
    if (table.offset + table.length > binary.length) continue;
    if (replacements.has(table.tag)) {
      const bytes = replacements.get(table.tag);
      if (bytes) tables.push({ tag: table.tag, bytes });
      replacements.delete(table.tag);
    } else {
      tables.push({
        tag: table.tag,
        bytes: binary.slice(table.offset, table.offset + table.length),
      });
    }
  }
  for (const [tag, bytes] of replacements) {
    if (bytes) tables.push({ tag, bytes });
  }
  tables.sort((a, b) => a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0);
  const align4 = (n: number) => (n + 3) & ~3;
  let total = 12 + tables.length * 16;
  for (const table of tables) total += align4(table.bytes.length);
  const out = new Uint8Array(total);
  const ov = new DataView(out.buffer);
  if (magic !== undefined) ov.setUint32(0, magic, false);
  else out.set(binary.subarray(0, 4), 0);
  const numTables = tables.length;
  ov.setUint16(4, numTables, false);
  const pow2 = 2 ** Math.floor(Math.log2(numTables));
  ov.setUint16(6, pow2 * 16, false);
  ov.setUint16(8, Math.log2(pow2), false);
  ov.setUint16(10, numTables * 16 - pow2 * 16, false);
  let pos = 12 + tables.length * 16;
  let headPos: number | undefined;
  tables.forEach((table, i) => {
    const bytes = table.bytes;
    if (table.tag === "head") {
      new DataView(bytes.buffer, bytes.byteOffset).setUint32(8, 0, false);
      headPos = pos;
    }
    const o = 12 + i * 16;
    for (let j = 0; j < 4; j++) out[o + j] = table.tag.charCodeAt(j);
    ov.setUint32(o + 4, checksum(bytes), false);
    ov.setUint32(o + 8, pos, false);
    ov.setUint32(o + 12, bytes.length, false);
    out.set(bytes, pos);
    pos += align4(bytes.length);
  });
  if (headPos !== undefined) {
    ov.setUint32(headPos + 8, (0xB1B0AFBA - checksum(out)) >>> 0, false);
  }
  return out;
}

// Append a cmap format 14 subtable mapping IVD sequences to the
// variant glyph ids in the written font. entries: [{base, vs, gid}]
function cmapWithFormat14(
  cmap: Uint8Array,
  entries: { base: number; vs: number; gid: number }[],
): Uint8Array {
  const view = new DataView(cmap.buffer, cmap.byteOffset, cmap.byteLength);
  const u16 = (o: number) => view.getUint16(o, false);
  const u32 = (o: number) => view.getUint32(o, false);
  const subCount = u16(2);
  const subs: { platform: number; encoding: number; bytes: Uint8Array }[] = [];
  for (let i = 0; i < subCount; i++) {
    const o = 4 + i * 8;
    const subOffset = u32(o + 4);
    const format = u16(subOffset);
    const length = format === 14
      ? u32(subOffset + 4)
      : u16(subOffset + 2) || cmap.length - subOffset;
    subs.push({
      platform: u16(o),
      encoding: u16(o + 2),
      bytes: cmap.slice(subOffset, subOffset + length),
    });
  }
  if (subs.some((sub) => sub.platform === 0 && sub.encoding === 5)) {
    return cmap; // already has format 14
  }
  const byVs = new Map<
    number,
    { base: number; vs: number; gid: number }[]
  >();
  for (const entry of entries) {
    if (!byVs.has(entry.vs)) byVs.set(entry.vs, []);
    byVs.get(entry.vs)!.push(entry);
  }
  const vsList = [...byVs.keys()].sort((a, b) => a - b);
  const defaults = (vs: number) =>
    byVs.get(vs)!.filter((e) => e.gid < 0).sort((a, b) => a.base - b.base);
  const nonDefaults = (vs: number) => byVs.get(vs)!.filter((e) => e.gid >= 0);
  // Merge consecutive default bases into ranges.
  const defaultRanges = (vs: number): [number, number][] => {
    const ranges: [number, number][] = [];
    for (const entry of defaults(vs)) {
      const last = ranges.at(-1);
      if (last && entry.base === last[1] + 1 && last[1] - last[0] < 255) {
        last[1] = entry.base;
      } else ranges.push([entry.base, entry.base]);
    }
    return ranges;
  };
  let fmt14Length = 10 + vsList.length * 11;
  for (const vs of vsList) {
    if (defaultRanges(vs).length) {
      fmt14Length += 4 + defaultRanges(vs).length * 4;
    }
    if (nonDefaults(vs).length) fmt14Length += 4 + nonDefaults(vs).length * 5;
  }
  const fmt14 = new Uint8Array(fmt14Length);
  const fv = new DataView(fmt14.buffer);
  const u24 = (o: number, v: number) => {
    fv.setUint8(o, (v >> 16) & 0xff);
    fv.setUint8(o + 1, (v >> 8) & 0xff);
    fv.setUint8(o + 2, v & 0xff);
  };
  fv.setUint16(0, 14, false);
  fv.setUint32(2, fmt14Length, false);
  fv.setUint32(6, vsList.length, false);
  let recordOffset = 10;
  let dataOffset = 10 + vsList.length * 11;
  for (const vs of vsList) {
    const list = nonDefaults(vs).sort((a, b) => a.base - b.base);
    const ranges = defaultRanges(vs);
    u24(recordOffset, vs);
    fv.setUint32(recordOffset + 3, ranges.length ? dataOffset : 0, false);
    if (ranges.length) {
      fv.setUint32(dataOffset, ranges.length, false);
      ranges.forEach(([start, end], i) => {
        u24(dataOffset + 4 + i * 4, start);
        fv.setUint8(dataOffset + 7 + i * 4, end - start);
      });
      dataOffset += 4 + ranges.length * 4;
    }
    fv.setUint32(recordOffset + 7, list.length ? dataOffset : 0, false);
    if (list.length) {
      fv.setUint32(dataOffset, list.length, false);
      list.forEach((entry, i) => {
        u24(dataOffset + 4 + i * 5, entry.base);
        fv.setUint16(dataOffset + 7 + i * 5, entry.gid, false);
      });
      dataOffset += 4 + list.length * 5;
    }
    recordOffset += 11;
  }
  subs.push({ platform: 0, encoding: 5, bytes: fmt14 });
  let cmapLength = 4 + subs.length * 8;
  for (const sub of subs) cmapLength += (sub.bytes.length + 3) & ~3;
  const newCmap = new Uint8Array(cmapLength);
  const cv = new DataView(newCmap.buffer);
  cv.setUint16(0, 0, false);
  cv.setUint16(2, subs.length, false);
  let offset = 4 + subs.length * 8;
  subs.forEach((sub, i) => {
    cv.setUint16(4 + i * 8, sub.platform, false);
    cv.setUint16(6 + i * 8, sub.encoding, false);
    cv.setUint32(8 + i * 8, offset, false);
    newCmap.set(sub.bytes, offset);
    offset += (sub.bytes.length + 3) & ~3;
  });
  return newCmap;
}

// --- COLR analysis ----------------------------------------------

interface ColrHeader {
  baseGlyphListOffset?: number;
  layerListOffset?: number;
  clipListOffset?: number;
  varIndexMapOffset?: number;
  itemVariationStoreOffset?: number;
}

interface ColrAnalysis {
  colr: Uint8Array;
  version: number;
  v0: Map<number, { first: number; count: number }>;
  layers: { glyphID: number; paletteIndex: number }[];
  v1: Map<number, number>;
  clips: { start: number; end: number; boxOffset: number }[];
  header: ColrHeader;
  baseIds: Set<number>;
  needed: Set<number>;
  paintGlyphFields: number[];
}

function analyzeColr(
  buffer: Uint8Array,
  selectedIds: number[],
): ColrAnalysis | null {
  const colr = extractTable(buffer, "COLR");
  if (!colr || colr.length < 14) return null;
  const view = new DataView(colr.buffer, colr.byteOffset, colr.byteLength);
  const u8 = (o: number) => view.getUint8(o);
  const u16 = (o: number) => view.getUint16(o, false);
  const u24 = (o: number) =>
    (view.getUint8(o) << 16) | view.getUint16(o + 1, false);
  const u32 = (o: number) => view.getUint32(o, false);
  const version = Math.min(u16(0), 1);
  const numBaseRecords = u16(2);
  const baseRecordsOffset = u32(4);
  const layerRecordsOffset = u32(8);
  const numLayerRecords = u16(12);
  // Crafted offsets/counts must degrade to no-color, not leak
  // DataView RangeErrors into conversions that need no color.
  const inBounds = (offset: number, length: number) =>
    offset >= 0 && offset + length <= colr.length;
  if (
    (numBaseRecords && !inBounds(baseRecordsOffset, numBaseRecords * 6)) ||
    (numLayerRecords && !inBounds(layerRecordsOffset, numLayerRecords * 4))
  ) {
    console.warn("fontconv: malformed COLR table; color is lost");
    return null;
  }
  const v0 = new Map<number, { first: number; count: number }>();
  const layers: { glyphID: number; paletteIndex: number }[] = [];
  for (let i = 0; i < numLayerRecords; i++) {
    const o = layerRecordsOffset + i * 4;
    layers.push({ glyphID: u16(o), paletteIndex: u16(o + 2) });
  }
  for (let i = 0; i < numBaseRecords; i++) {
    const o = baseRecordsOffset + i * 6;
    v0.set(u16(o), { first: u16(o + 2), count: u16(o + 4) });
  }
  const v1 = new Map<number, number>(); // glyphID -> paint offset
  const clips: { start: number; end: number; boxOffset: number }[] = [];
  const layerPaints: number[] = [];
  let header: ColrHeader = {};
  if (version >= 1 && colr.length >= 34) {
    header = {
      baseGlyphListOffset: u32(14),
      layerListOffset: u32(18),
      clipListOffset: u32(22),
      varIndexMapOffset: u32(26),
      itemVariationStoreOffset: u32(30),
    };
    if (header.layerListOffset) {
      if (!inBounds(header.layerListOffset, 4)) return null;
      const count = u32(header.layerListOffset);
      if (!inBounds(header.layerListOffset + 4, count * 4)) return null;
      for (let i = 0; i < count; i++) {
        layerPaints.push(
          header.layerListOffset + u32(header.layerListOffset + 4 + i * 4),
        );
      }
    }
    if (header.baseGlyphListOffset) {
      if (!inBounds(header.baseGlyphListOffset, 4)) return null;
      const count = u32(header.baseGlyphListOffset);
      if (!inBounds(header.baseGlyphListOffset + 4, count * 6)) return null;
      for (let i = 0; i < count; i++) {
        const o = header.baseGlyphListOffset + 4 + i * 6;
        const paintOffset = u32(o + 2);
        if (paintOffset) {
          v1.set(u16(o), header.baseGlyphListOffset + paintOffset);
        }
      }
    }
    if (header.clipListOffset) {
      if (!inBounds(header.clipListOffset, 5)) return null;
      const count = u32(header.clipListOffset + 1);
      if (!inBounds(header.clipListOffset + 5, count * 7)) return null;
      for (let i = 0; i < count; i++) {
        const o = header.clipListOffset + 5 + i * 7;
        const boxOffset = u24(o + 4);
        if (boxOffset) {
          clips.push({
            start: u16(o),
            end: u16(o + 2),
            boxOffset: header.clipListOffset + boxOffset,
          });
        }
      }
    }
  }
  const hasColor = (id: number) => v0.has(id) || v1.has(id);
  const baseIds = new Set(selectedIds.filter(hasColor));
  const needed = new Set<number>();
  const paintGlyphFields: number[] = []; // glyphID fields to patch
  const visitedPaints = new Set<number>();
  const visitedBases = new Set<number>();
  const baseQueue = [...baseIds];
  while (baseQueue.length) {
    const base = baseQueue.pop()!;
    if (visitedBases.has(base)) continue;
    visitedBases.add(base);
    const range = v0.get(base);
    if (range) {
      for (
        const layer of layers.slice(range.first, range.first + range.count)
      ) {
        needed.add(layer.glyphID);
      }
    }
    const paintOffset = v1.get(base);
    if (paintOffset === undefined) continue;
    const stack = [paintOffset];
    while (stack.length) {
      const offset = stack.pop()!;
      if (offset <= 0 || offset >= colr.length || visitedPaints.has(offset)) {
        continue;
      }
      visitedPaints.add(offset);
      const format = u8(offset);
      if (format === 1) { // PaintColrLayers
        const count = u8(offset + 1);
        const first = u32(offset + 2);
        for (let i = 0; i < count; i++) {
          if (layerPaints[first + i] !== undefined) {
            stack.push(layerPaints[first + i]);
          }
        }
      } else if (format === 10) { // PaintGlyph
        needed.add(u16(offset + 4));
        paintGlyphFields.push(offset + 4);
        stack.push(offset + u24(offset + 1));
      } else if (format === 11) { // PaintColrGlyph
        const target = u16(offset + 1);
        needed.add(target);
        paintGlyphFields.push(offset + 1);
        if (hasColor(target) && !visitedBases.has(target)) {
          baseIds.add(target);
          baseQueue.push(target);
        }
      } else if (format >= 12 && format <= 31) { // transform family
        stack.push(offset + u24(offset + 1));
      } else if (format === 32) { // PaintComposite
        stack.push(offset + u24(offset + 1), offset + u24(offset + 5));
      }
    }
  }
  if (baseIds.size === 0) return null;
  return {
    colr,
    version,
    v0,
    layers,
    v1,
    clips,
    header,
    baseIds,
    needed,
    paintGlyphFields,
  };
}

function buildCpal(
  cpal: Uint8Array | null,
  palette: number | undefined,
): Uint8Array | null {
  if (!cpal || cpal.length < 12) {
    if (cpal) console.warn("fontconv: truncated CPAL; color is lost");
    return null;
  }
  const out = cpal.slice();
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  const numPalettes = view.getUint16(4, false);
  if (12 + numPalettes * 2 > out.length) {
    console.warn("fontconv: truncated CPAL; color is lost");
    return null;
  }
  if (palette === undefined) return out;
  if (!Number.isInteger(palette) || palette < 0 || palette >= numPalettes) {
    throw new Error(
      `Palette index ${palette} is out of range (font has ${numPalettes} palettes)`,
    );
  }
  if (palette !== 0) {
    // Renderers use palette 0 by default; swap the requested
    // palette into that slot.
    const first = view.getUint16(12, false);
    view.setUint16(12, view.getUint16(12 + palette * 2, false), false);
    view.setUint16(12 + palette * 2, first, false);
    // CPAL v1: paletteTypes / paletteLabels follow the color
    // records; swap those entries too or metadata lies.
    if (
      view.getUint16(0, false) >= 1 && out.length >= 12 + numPalettes * 2 + 12
    ) {
      const tail = 12 + numPalettes * 2;
      const types = view.getUint32(tail + 4, false);
      const labels = view.getUint32(tail + 8, false);
      const swap32 = (base: number) => {
        if (base && base + numPalettes * 4 <= out.length) {
          const a = view.getUint32(base, false);
          view.setUint32(
            base,
            view.getUint32(base + palette * 4, false),
            false,
          );
          view.setUint32(base + palette * 4, a, false);
        }
      };
      const swap16 = (base: number) => {
        if (base && base + numPalettes * 2 <= out.length) {
          const a = view.getUint16(base, false);
          view.setUint16(
            base,
            view.getUint16(base + palette * 2, false),
            false,
          );
          view.setUint16(base + palette * 2, a, false);
        }
      };
      swap32(types);
      swap16(labels);
    }
  }
  return out;
}

function buildColrTables(
  buffer: Uint8Array,
  analysis: ColrAnalysis,
  idMap: Map<number, number>,
  palette: number | undefined,
): { colr?: Uint8Array; cpal?: Uint8Array | null } {
  const cpal = buildCpal(extractTable(buffer, "CPAL"), palette);
  if (!cpal) {
    console.warn("fontconv: COLR without CPAL; color is lost");
    return {};
  }
  const { colr, version, v0, layers, v1, clips, header, baseIds } = analysis;
  const bases = [...baseIds].filter((id) => idMap.has(id));
  const v0Bases = bases.filter((id) => v0.has(id))
    .sort((a, b) => idMap.get(a)! - idMap.get(b)!);
  const v1Bases = bases.filter((id) => v1.has(id))
    .sort((a, b) => idMap.get(a)! - idMap.get(b)!);
  const layerRecords: { glyphID: number; paletteIndex: number }[] = [];
  const v0Records = v0Bases.map((id) => {
    const range = v0.get(id)!;
    const first = layerRecords.length;
    // Clamp to records that exist; the header count must match
    // what was written, and u16 fields must not wrap (shared
    // layer ranges duplicated per base amplified 232KB -> 80MB).
    const slice = layers.slice(range.first, range.first + range.count);
    for (const layer of slice) {
      layerRecords.push({
        glyphID: idMap.get(layer.glyphID) ?? 0,
        paletteIndex: layer.paletteIndex,
      });
    }
    return { glyphID: idMap.get(id)!, first, count: slice.length };
  });
  if (layerRecords.length > 0xFFFF || v0Records.length > 0xFFFF) {
    throw new Error(
      "COLR layer records exceed 65535 in subset; use removeColor",
    );
  }
  // A subset with only COLRv0 bases must not claim version 1:
  // renderers prefer the v1 list and would draw those glyphs
  // without color.
  const outVersion = v1Bases.length ? version : 0;
  const headerSize = outVersion >= 1 ? 34 : 14;
  const v0Size = headerSize + v0Records.length * 6 +
    layerRecords.length * 4;
  const baseListSize = outVersion >= 1 && v1Bases.length
    ? 4 + v1Bases.length * 6
    : 0;
  const clipEntries: { id: number; boxOffset: number }[] = [];
  if (outVersion >= 1) {
    for (const id of v1Bases) {
      let boxOffset: number | undefined;
      for (const clip of clips) {
        if (id >= clip.start && id <= clip.end) boxOffset = clip.boxOffset;
      }
      if (boxOffset !== undefined) clipEntries.push({ id, boxOffset });
    }
  }
  const clipListSize = clipEntries.length ? 5 + clipEntries.length * 7 : 0;
  // The rebuilt base/clip lists precede the copied table: their
  // offsets are unsigned and must point forward into the copy.
  const baseListPos = v0Size;
  const clipListPos = baseListPos + baseListSize;
  const copiedStart = clipListPos + clipListSize;
  const total = copiedStart + colr.length;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out.set(colr, copiedStart);
  // Patch PaintGlyph / PaintColrGlyph glyph ids in the copy.
  const colrView = new DataView(colr.buffer, colr.byteOffset, colr.byteLength);
  for (const field of analysis.paintGlyphFields) {
    const source = colrView.getUint16(field, false);
    view.setUint16(copiedStart + field, idMap.get(source) ?? 0, false);
  }
  view.setUint16(0, outVersion, false);
  view.setUint16(2, v0Records.length, false);
  view.setUint32(4, v0Records.length ? headerSize : 0, false);
  view.setUint32(
    8,
    layerRecords.length ? headerSize + v0Records.length * 6 : 0,
    false,
  );
  view.setUint16(12, layerRecords.length, false);
  v0Records.forEach((record, i) => {
    const o = headerSize + i * 6;
    view.setUint16(o, record.glyphID, false);
    view.setUint16(o + 2, record.first, false);
    view.setUint16(o + 4, record.count, false);
  });
  layerRecords.forEach((record, i) => {
    const o = headerSize + v0Records.length * 6 + i * 4;
    view.setUint16(o, record.glyphID, false);
    view.setUint16(o + 2, record.paletteIndex, false);
  });
  if (outVersion >= 1) {
    view.setUint32(14, baseListSize ? baseListPos : 0, false);
    view.setUint32(
      18,
      header.layerListOffset ? copiedStart + header.layerListOffset : 0,
      false,
    );
    view.setUint32(22, clipListSize ? clipListPos : 0, false);
    view.setUint32(
      26,
      header.varIndexMapOffset ? copiedStart + header.varIndexMapOffset : 0,
      false,
    );
    view.setUint32(
      30,
      header.itemVariationStoreOffset
        ? copiedStart + header.itemVariationStoreOffset
        : 0,
      false,
    );
    if (baseListSize) {
      view.setUint32(baseListPos, v1Bases.length, false);
      v1Bases.forEach((id, i) => {
        const o = baseListPos + 4 + i * 6;
        view.setUint16(o, idMap.get(id)!, false);
        view.setUint32(o + 2, copiedStart + v1.get(id)! - baseListPos, false);
      });
    }
    if (clipListSize) {
      view.setUint8(clipListPos, 1);
      view.setUint32(clipListPos + 1, clipEntries.length, false);
      clipEntries.forEach((entry, i) => {
        const o = clipListPos + 5 + i * 7;
        view.setUint16(o, idMap.get(entry.id)!, false);
        view.setUint16(o + 2, idMap.get(entry.id)!, false);
        const box = copiedStart + entry.boxOffset - clipListPos;
        view.setUint8(o + 4, (box >> 16) & 0xff);
        view.setUint16(o + 5, box & 0xffff, false);
      });
    }
  }
  return { colr: out, cpal };
}

// COLRv0 fallback when raw bytes are unavailable (WOFF input):
// rebuild COLR/CPAL from the records opentype.js parsed.
function buildColrTablesFromFont(
  font: FontObject,
  baseIds: Set<number>,
  idMap: Map<number, number>,
  palette: number | undefined,
): { colr?: Uint8Array; cpal?: Uint8Array | null } {
  const colr = font.tables.colr!;
  const cpalTable = font.tables.cpal;
  if (!cpalTable) {
    console.warn("fontconv: COLR without CPAL; color is lost");
    return {};
  }
  const records = new Map(
    colr.baseGlyphRecords.map((r) => [r.glyphID, r]),
  );
  const bases = [...baseIds].filter((id) => records.has(id) && idMap.has(id))
    .sort((a, b) => idMap.get(a)! - idMap.get(b)!);
  const layerRecords: { glyphID: number; paletteIndex: number }[] = [];
  const baseRecords = bases.map((id) => {
    const record = records.get(id)!;
    const first = layerRecords.length;
    for (
      const layer of colr.layerRecords.slice(
        record.firstLayerIndex,
        record.firstLayerIndex + record.numLayers,
      )
    ) {
      layerRecords.push({
        glyphID: idMap.get(layer.glyphID) ?? 0,
        paletteIndex: layer.paletteIndex,
      });
    }
    return {
      glyphID: idMap.get(id)!,
      first,
      count: layerRecords.length - first,
    };
  });
  const colrBytes = new Uint8Array(
    14 + baseRecords.length * 6 + layerRecords.length * 4,
  );
  const cv = new DataView(colrBytes.buffer);
  cv.setUint16(2, baseRecords.length, false);
  cv.setUint32(4, baseRecords.length ? 14 : 0, false);
  cv.setUint32(8, layerRecords.length ? 14 + baseRecords.length * 6 : 0, false);
  cv.setUint16(12, layerRecords.length, false);
  baseRecords.forEach((record, i) => {
    const o = 14 + i * 6;
    cv.setUint16(o, record.glyphID, false);
    cv.setUint16(o + 2, record.first, false);
    cv.setUint16(o + 4, record.count, false);
  });
  layerRecords.forEach((record, i) => {
    const o = 14 + baseRecords.length * 6 + i * 4;
    cv.setUint16(o, record.glyphID, false);
    cv.setUint16(o + 2, record.paletteIndex, false);
  });
  const numPalettes = cpalTable.colorRecordIndices.length;
  const cpalBytes = new Uint8Array(
    12 + numPalettes * 2 + cpalTable.colorRecords.length * 4,
  );
  const pv = new DataView(cpalBytes.buffer);
  pv.setUint16(2, cpalTable.numPaletteEntries, false);
  pv.setUint16(4, numPalettes, false);
  pv.setUint16(6, cpalTable.colorRecords.length, false);
  pv.setUint32(8, 12 + numPalettes * 2, false);
  cpalTable.colorRecordIndices.forEach((index, i) => {
    pv.setUint16(12 + i * 2, index, false);
  });
  cpalTable.colorRecords.forEach((value, i) => {
    const o = 12 + numPalettes * 2 + i * 4;
    cpalBytes[o] = (value >>> 24) & 0xff; // B
    cpalBytes[o + 1] = (value >>> 16) & 0xff; // G
    cpalBytes[o + 2] = (value >>> 8) & 0xff; // R
    cpalBytes[o + 3] = value & 0xff; // A
  });
  return { colr: colrBytes, cpal: buildCpal(cpalBytes, palette) };
}

// Extra glyphs COLR rendering needs (layer / PaintGlyph /
// PaintColrGlyph targets not already selected), plus a builder
// for the remapped COLR/CPAL tables.
type ColrBuild = (
  idMap: Map<number, number>,
) => { colr?: Uint8Array; cpal?: Uint8Array | null };

// palette on a COLR font whose subset has no color glyphs is a
// validated no-op (SVG already behaved that way); on a font
// without COLR it throws.
function validatePalette(
  font: FontObject,
  buffer: Uint8Array | undefined,
  palette: number | undefined,
): void {
  if (palette === undefined) return;
  const cpal = buffer ? extractTable(buffer, "CPAL") : null;
  const numPalettes = cpal && cpal.length >= 6
    ? new DataView(cpal.buffer, cpal.byteOffset).getUint16(4, false)
    : font.tables.cpal?.colorRecordIndices?.length;
  if (!font.tables.colr?.baseGlyphRecords?.length && !cpal) {
    throw new Error("palette option requires a COLR font");
  }
  if (
    numPalettes !== undefined &&
    (!Number.isInteger(palette) || palette < 0 || palette >= numPalettes)
  ) {
    throw new Error(
      `Palette index ${palette} is out of range (font has ${numPalettes} palettes)`,
    );
  }
}

function colorGlyphs(
  font: FontObject,
  buffer: Uint8Array | undefined,
  glyphs: FontGlyph[],
  options: Options,
): { clones: FontGlyph[]; build: ColrBuild | null } {
  if (options.removeColor) return { clones: [], build: null };
  const selectedIds = glyphs.map((glyph) => glyph.index)
    .filter((id): id is number => id !== undefined);
  const selected = new Set(selectedIds);
  let needed: Set<number>;
  let build: ColrBuild;
  const analysis = buffer ? analyzeColr(buffer, selectedIds) : null;
  if (analysis) {
    needed = analysis.needed;
    build = (idMap) =>
      buildColrTables(buffer!, analysis, idMap, options.palette);
  } else if (font.tables.colr?.baseGlyphRecords?.length) {
    const records = new Map(
      font.tables.colr.baseGlyphRecords.map((r) => [r.glyphID, r]),
    );
    const baseIds = new Set(selectedIds.filter((id) => records.has(id)));
    if (baseIds.size === 0) {
      validatePalette(font, buffer, options.palette);
      return { clones: [], build: null };
    }
    needed = new Set();
    for (const id of baseIds) {
      const record = records.get(id)!;
      for (
        const layer of font.tables.colr!.layerRecords.slice(
          record.firstLayerIndex,
          record.firstLayerIndex + record.numLayers,
        )
      ) needed.add(layer.glyphID);
    }
    build = (idMap) =>
      buildColrTablesFromFont(font, baseIds, idMap, options.palette);
  } else {
    validatePalette(font, buffer, options.palette);
    return { clones: [], build: null };
  }
  const clones: FontGlyph[] = [];
  for (const id of [...needed].sort((a, b) => a - b)) {
    if (id === 0 || selected.has(id)) continue;
    const source = font.glyphs.get(id);
    if (!source) continue;
    bakeVariation(font, source, options);
    const clone = new Glyph({
      name: typeof source.name === "string" ? source.name : "",
      advanceWidth: source.advanceWidth,
      path: source.path,
    });
    clone.sourceGlyphIndex = id;
    clones.push(clone);
  }
  return { clones, build };
}

// --- CFF -> glyf -------------------------------------------------

interface Point {
  x: number;
  y: number;
}

function cubicToQuad(
  p0: Point,
  c1: Point,
  c2: Point,
  p3: Point,
  out: { control: Point; end: Point }[],
  depth = 0,
): void {
  const q = {
    x: (3 * (c1.x + c2.x) - p0.x - p3.x) / 4,
    y: (3 * (c1.y + c2.y) - p0.y - p3.y) / 4,
  };
  const cubicAt = (t: number): Point => {
    const u = 1 - t;
    return {
      x: u ** 3 * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x +
        t ** 3 * p3.x,
      y: u ** 3 * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y +
        t ** 3 * p3.y,
    };
  };
  const quadAt = (t: number): Point => {
    const u = 1 - t;
    return {
      x: u * u * p0.x + 2 * u * t * q.x + t * t * p3.x,
      y: u * u * p0.y + 2 * u * t * q.y + t * t * p3.y,
    };
  };
  let error = 0;
  for (const t of [0.25, 0.5, 0.75]) {
    const a = cubicAt(t);
    const b = quadAt(t);
    error = Math.max(error, Math.hypot(a.x - b.x, a.y - b.y));
  }
  if (error <= 1 || depth >= 10) {
    out.push({ control: q, end: p3 });
    return;
  }
  const mid = (a: Point, b: Point): Point => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  });
  const m01 = mid(p0, c1);
  const m12 = mid(c1, c2);
  const m23 = mid(c2, p3);
  const m012 = mid(m01, m12);
  const m123 = mid(m12, m23);
  const m = mid(m012, m123);
  cubicToQuad(p0, m01, m012, m, out, depth + 1);
  cubicToQuad(m, m123, m23, p3, out, depth + 1);
}

interface ContourPoint extends Point {
  on: boolean;
}

function glyphContours(glyph: FontGlyph): ContourPoint[][] {
  const contours: ContourPoint[][] = [];
  let contour: ContourPoint[] | null = null;
  let current: Point = { x: 0, y: 0 };
  const point = (x: number, y: number, on: boolean): ContourPoint => ({
    x: Math.round(x),
    y: Math.round(y),
    on,
  });
  for (const command of glyph.path?.commands ?? []) {
    switch (command.type) {
      case "M":
        contour = [point(command.x, command.y, true)];
        contours.push(contour);
        current = { x: command.x, y: command.y };
        break;
      case "L":
        contour?.push(point(command.x, command.y, true));
        current = { x: command.x, y: command.y };
        break;
      case "Q":
        contour?.push(
          point(command.x1, command.y1, false),
          point(command.x, command.y, true),
        );
        current = { x: command.x, y: command.y };
        break;
      case "C": {
        const segments: { control: Point; end: Point }[] = [];
        cubicToQuad(
          current,
          { x: command.x1, y: command.y1 },
          { x: command.x2, y: command.y2 },
          { x: command.x, y: command.y },
          segments,
        );
        for (const segment of segments) {
          contour?.push(
            point(segment.control.x, segment.control.y, false),
            point(segment.end.x, segment.end.y, true),
          );
        }
        current = { x: command.x, y: command.y };
        break;
      }
      case "Z":
        contour = null;
        break;
    }
  }
  return contours.map((points) => {
    // Drop a closing point that repeats the start.
    while (
      points.length > 1 && points.at(-1)!.on &&
      points.at(-1)!.x === points[0].x && points.at(-1)!.y === points[0].y
    ) points.pop();
    return points;
  }).filter((points) => points.length > 0);
}

interface EncodedGlyph {
  bytes: Uint8Array;
  points: number;
  contours?: number;
  bounds?: [number, number, number, number];
}

function encodeGlyph(contours: ContourPoint[][]): EncodedGlyph {
  if (contours.length === 0) return { bytes: new Uint8Array(0), points: 0 };
  const points = contours.flat();
  if (points.length > 0xFFFF || contours.length > 0x7FFF) {
    throw new Error(
      `Glyph too complex for glyf: ${points.length} points, ${contours.length} contours`,
    );
  }
  let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity;
  for (const p of points) {
    if (p.x < -32768 || p.x > 32767 || p.y < -32768 || p.y > 32767) {
      throw new Error(`Glyph coordinate out of glyf range: ${p.x},${p.y}`);
    }
    xMin = Math.min(xMin, p.x);
    yMin = Math.min(yMin, p.y);
    xMax = Math.max(xMax, p.x);
    yMax = Math.max(yMax, p.y);
  }
  const flags: number[] = [];
  const xBytes: number[] = [];
  const yBytes: number[] = [];
  let prevX = 0;
  let prevY = 0;
  for (const p of points) {
    let flag = p.on ? 1 : 0;
    const dx = p.x - prevX;
    const dy = p.y - prevY;
    prevX = p.x;
    prevY = p.y;
    if (dx === 0) flag |= 16;
    else if (dx > 0 && dx <= 255) {
      flag |= 2 | 16;
      xBytes.push(dx);
    } else if (dx < 0 && dx >= -255) {
      flag |= 2;
      xBytes.push(-dx);
    } else {
      xBytes.push((dx >> 8) & 0xff, dx & 0xff);
    }
    if (dy === 0) flag |= 32;
    else if (dy > 0 && dy <= 255) {
      flag |= 4 | 32;
      yBytes.push(dy);
    } else if (dy < 0 && dy >= -255) {
      flag |= 4;
      yBytes.push(-dy);
    } else {
      yBytes.push((dy >> 8) & 0xff, dy & 0xff);
    }
    flags.push(flag);
  }
  const headerSize = 10 + contours.length * 2 + 2;
  const bytes = new Uint8Array(
    headerSize + flags.length + xBytes.length + yBytes.length,
  );
  const view = new DataView(bytes.buffer);
  view.setInt16(0, contours.length, false);
  view.setInt16(2, xMin, false);
  view.setInt16(4, yMin, false);
  view.setInt16(6, xMax, false);
  view.setInt16(8, yMax, false);
  let end = -1;
  contours.forEach((contour, i) => {
    end += contour.length;
    view.setUint16(10 + i * 2, end, false);
  });
  view.setUint16(10 + contours.length * 2, 0, false); // instructions
  bytes.set(flags, headerSize);
  bytes.set(xBytes, headerSize + flags.length);
  bytes.set(yBytes, headerSize + flags.length + xBytes.length);
  return {
    bytes,
    points: points.length,
    contours: contours.length,
    bounds: [xMin, yMin, xMax, yMax],
  };
}

function cffToGlyf(
  font: FontObject,
  binary: Uint8Array,
  glyphNames: (string | number | undefined)[] | undefined,
): {
  glyf: Uint8Array;
  loca: Uint8Array;
  maxp: Uint8Array;
  head: Uint8Array;
  post: Uint8Array;
} {
  const glyphs = Object.values(font.glyphs.glyphs)
    .sort((a, b) => a.index! - b.index!);
  const encoded = glyphs.map((glyph) => encodeGlyph(glyphContours(glyph)));
  const align4 = (n: number) => (n + 3) & ~3;
  const loca = new Uint8Array((glyphs.length + 1) * 4);
  const locaView = new DataView(loca.buffer);
  let offset = 0;
  encoded.forEach((glyph, i) => {
    locaView.setUint32(i * 4, offset, false);
    offset += align4(glyph.bytes.length);
  });
  locaView.setUint32(glyphs.length * 4, offset, false);
  const glyf = new Uint8Array(offset);
  encoded.forEach((glyph, i) => {
    glyf.set(glyph.bytes, locaView.getUint32(i * 4, false));
  });
  const maxp = new Uint8Array(32);
  const maxpView = new DataView(maxp.buffer);
  maxpView.setUint32(0, 0x00010000, false);
  maxpView.setUint16(4, glyphs.length, false);
  maxpView.setUint16(
    6,
    encoded.reduce((m, g) => Math.max(m, g.points), 0),
    false,
  );
  maxpView.setUint16(
    8,
    encoded.reduce((m, g) => Math.max(m, g.contours ?? 0), 0),
    false,
  );
  maxpView.setUint16(14, 2, false); // maxZones
  const head = extractTable(binary, "head")?.slice() ?? new Uint8Array(54);
  const headView = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const bounds = encoded.filter((g) => g.bounds).map((g) => g.bounds!);
  if (bounds.length) {
    headView.setInt16(
      36,
      bounds.reduce((m, b) => Math.min(m, b[0]), Infinity),
      false,
    );
    headView.setInt16(
      38,
      bounds.reduce((m, b) => Math.min(m, b[1]), Infinity),
      false,
    );
    headView.setInt16(
      40,
      bounds.reduce((m, b) => Math.max(m, b[2]), -Infinity),
      false,
    );
    headView.setInt16(
      42,
      bounds.reduce((m, b) => Math.max(m, b[3]), -Infinity),
      false,
    );
  }
  headView.setInt16(50, 1, false); // indexToLocFormat: long
  // post format 2 keeps glyph names (opentype.js writes
  // format 3; the old svg2ttf route preserved names).
  // One custom name per glyph, never shared: opentype.js's post
  // parser reads a name for every glyph with index >= 258
  // (not per unique index), so shared names misalign/crash it.
  const customNames: string[] = [];
  const nameIndices = glyphs.map((glyph, i) => {
    const raw = glyphNames?.[i] ?? glyph.name;
    // Empty/invalid names break post format 2 readers
    // (opentype.js crashes on a zero-length custom name);
    // synthesize a valid one. Ligature sequence names may
    // contain combining marks etc. - sanitize to post charset.
    const name = typeof raw === "string" && raw
      ? raw.replace(/[^A-Za-z0-9._]/g, "_")
      : `glyph${i}`;
    if (name === ".notdef" && i === 0) return 0;
    customNames.push(name);
    return 257 + customNames.length;
  });
  const encoder = new TextEncoder();
  const encodedNames = customNames.map((name) =>
    encoder.encode(name).slice(0, 63)
  );
  const post = new Uint8Array(
    34 + glyphs.length * 2 +
      encodedNames.reduce((sum, name) => sum + 1 + name.length, 0),
  );
  const postView = new DataView(post.buffer);
  postView.setUint32(0, 0x00020000, false);
  postView.setUint16(32, glyphs.length, false);
  nameIndices.forEach((index, i) => {
    postView.setUint16(34 + i * 2, index, false);
  });
  let postPos = 34 + glyphs.length * 2;
  for (const name of encodedNames) {
    post[postPos++] = name.length;
    post.set(name, postPos);
    postPos += name.length;
  }
  return { glyf, loca, maxp, head, post };
}

export type BinaryFormat = ".ttf" | ".otf" | ".eot" | ".woff" | ".woff2";

export function convert(
  fontContent: FontContent,
  format: ".svg",
  options?: Options,
): Promise<string>;
export function convert(
  fontContent: FontContent,
  format: BinaryFormat,
  options?: Options,
): Promise<Uint8Array>;
export function convert(
  fontContent: FontContent,
  format: string,
  options?: Options,
): Promise<string | Uint8Array>;
export async function convert(
  fontContent: FontContent,
  format: string,
  options: Options = {},
): Promise<string | Uint8Array> {
  format = format.trim().toLowerCase();
  if (!format.startsWith(".")) format = `.${format}`;
  const opts = normalizeOptions(options, format);
  if (
    typeof fontContent !== "string" &&
    fontContent.subarray(0, 4096).includes(0x3C) &&
    /^\s*(<\?xml|<svg|<!DOCTYPE)/.test(
      new TextDecoder().decode(fontContent.subarray(0, 4096)),
    )
  ) {
    fontContent = new TextDecoder().decode(fontContent);
  }
  const { font, buffer } = await getFontAndBuffer(fontContent);
  applyVariation(font, opts);
  if (format === ".svg") {
    // Binary output already throws for palette on a non-COLR
    // font (colorGlyphs); ttf2svg alone would ignore it.
    if (
      opts.palette !== undefined && !opts.removeColor &&
      !font.tables.colr?.baseGlyphRecords?.length
    ) {
      throw new Error("palette option requires a COLR font");
    }
    // Direct ttf2svg rendering keeps IVD sequences and COLR
    // color, which a rebuilt subset font would lose.
    let svg = font2svgFont(font, { ...opts, buffer });
    if (!opts.removeLigatures) {
      // Ligature glyphs need their component characters in the
      // SVG font or svg2ttf cannot rebuild the ligature.
      const glyphs = filterGlyphs(font, opts) as FontGlyph[];
      const ligatureMap = getLigatureMap(font, "by");
      const components = new Set<string>();
      for (const glyph of glyphs) {
        const ligature = ligatureMap[String(glyph.index)];
        if (ligature) {
          for (const char of ligature.name) components.add(char);
        }
      }
      if (components.size > 0) {
        const extra = font2svgFont(font, {
          text: [...components].join(""),
          removeIvd: true,
          removeColor: opts.removeColor,
          palette: opts.palette,
          variation: opts.variation,
          removeNotdef: true,
          buffer,
        });
        const present = new Set(
          [...svg.matchAll(/<glyph unicode="([^"]*)"/g)].map((m) => m[1]),
        );
        const lines = extra.split("\n").filter((line: string) => {
          const match = line.match(/^<glyph unicode="([^"]*)"/);
          return match && !present.has(match[1]);
        });
        if (lines.length > 0) {
          svg = svg.replace("</font>", lines.join("\n") + "\n</font>");
        }
      }
    }
    return svgWithGlyphNames(font, svg);
  }
  const { tempFont, extra } = prepareBinary(font, buffer, format, opts);
  return await convertFormat(tempFont, format, extra);
}
