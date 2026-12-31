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
  ttf2svgFontChunks,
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
  preserve?: PreservedTables;
  // Raw source sfnt, for the composite-component scan that
  // decides which glyph points may be evicted while encoding.
  sourceBuffer?: Uint8Array;
  // Variation outlines are already materialized on every glyph,
  // so points are never needed again during encoding.
  variationBaked?: boolean;
  // Source outlines are CFF: .woff2 keeps CFF then, instead of
  // approximating cubics as glyf quadratics like .ttf must.
  sourceIsCff?: boolean;
  // Called just before a glyph's outline is encoded: bakes a
  // variation instance and/or resolves a clone's deferred
  // source path. Deferring both keeps every selected outline
  // from being materialized before encoding starts.
  prepareGlyph?: (glyph: FontGlyph) => void;
  // Clone glyph -> source glyph whose path it shares.
  deferredSources?: Map<FontGlyph, FontGlyph>;
  // Verbatim glyf plan (source records copied, component ids
  // remapped) when the source is glyf and no variation is
  // baked; outlines are then never decoded at all.
  glyfPlan?: GlyfPlan;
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
  // Nothing to annotate: skip two regex passes (and their
  // copies) over a potentially huge SVG font string.
  if (names.size === 0) return svg;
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

// Metadata tables carried over from the source font. The
// opentype.js writer regenerates OS/2/head/hhea/post from
// defaults (weight 500, fsType 0, vendor "XXXX", guessed
// typo/win metrics and cap height, zeroed underline/panose)
// and synthesizes extra name records (a broken ": Family
// Regular" uniqueID when no manufacturer is set). None of that
// is the source font's metadata, and fsType is the embedding
// licence, so binary output preserves the source tables,
// adjusting only what the subset changes: OS/2 first/last char
// index, hhea numberOfHMetrics, head bbox/indexToLocFormat
// (glyf path), and weight class/macStyle when a variation
// instance is baked. name is copied verbatim when the raw
// bytes are available (TTF/OTF/WOFF2 input), with its ltag;
// meta/gasp have no glyph references and are copied too.
// STAT/GPOS/GDEF/BASE/vhea/vmtx/VORG and hinting tables are
// not carried: they reference glyph ids or axes the subset
// font no longer has.
interface PreservedTables {
  os2?: Uint8Array;
  name?: Uint8Array;
  ltag?: Uint8Array | null; // null: remove the writer's ltag
  meta?: Uint8Array;
  gasp?: Uint8Array;
  head?: Uint8Array; // 54 bytes, fields patched into the output head
  hhea?: Uint8Array; // 36 bytes, numberOfHMetrics patched later
  postHeader?: Uint8Array; // first 32 bytes of post
}

function buildOs2(font: FontObject): Uint8Array | undefined {
  const os2 = font.tables.os2;
  if (!os2) return undefined;
  const size = os2.version >= 2 ? 96 : os2.version === 1 ? 78 : 68;
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  const u16 = (o: number, value: number) => {
    if (o + 2 <= size) v.setUint16(o, value & 0xffff, false);
  };
  const i16 = (o: number, value: number) => {
    if (o + 2 <= size) v.setInt16(o, value, false);
  };
  const u32 = (o: number, value: number) => {
    if (o + 4 <= size) v.setUint32(o, value >>> 0, false);
  };
  u16(0, os2.version);
  i16(2, os2.xAvgCharWidth);
  u16(4, os2.usWeightClass);
  u16(6, os2.usWidthClass);
  u16(8, os2.fsType);
  i16(10, os2.ySubscriptXSize);
  i16(12, os2.ySubscriptYSize);
  i16(14, os2.ySubscriptXOffset);
  i16(16, os2.ySubscriptYOffset);
  i16(18, os2.ySuperscriptXSize);
  i16(20, os2.ySuperscriptYSize);
  i16(22, os2.ySuperscriptXOffset);
  i16(24, os2.ySuperscriptYOffset);
  i16(26, os2.yStrikeoutSize);
  i16(28, os2.yStrikeoutPosition);
  i16(30, os2.sFamilyClass);
  for (let i = 0; i < 10; i++) out[32 + i] = os2.panose?.[i] ?? 0;
  u32(42, os2.ulUnicodeRange1);
  u32(46, os2.ulUnicodeRange2);
  u32(50, os2.ulUnicodeRange3);
  u32(54, os2.ulUnicodeRange4);
  const vend = (os2.achVendID ?? "").padEnd(4, " ");
  for (let i = 0; i < 4; i++) out[58 + i] = vend.charCodeAt(i) & 0x7f;
  u16(62, os2.fsSelection);
  u16(64, os2.usFirstCharIndex);
  u16(66, os2.usLastCharIndex);
  i16(68, os2.sTypoAscender);
  i16(70, os2.sTypoDescender);
  i16(72, os2.sTypoLineGap);
  u16(74, os2.usWinAscent);
  u16(76, os2.usWinDescent);
  u32(78, os2.ulCodePageRange1 ?? 0);
  u32(82, os2.ulCodePageRange2 ?? 0);
  i16(86, os2.sxHeight ?? 0);
  i16(88, os2.sCapHeight ?? 0);
  u16(90, os2.usDefaultChar ?? 0);
  u16(92, os2.usBreakChar ?? 32);
  u16(94, os2.usMaxContent ?? 0);
  return out;
}

function buildHead(font: FontObject): Uint8Array {
  const head = font.tables.head;
  const out = new Uint8Array(54);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x00010000, false);
  v.setUint32(
    4,
    Math.round((head?.fontRevision ?? 1) * 65536) >>> 0,
    false,
  );
  v.setUint32(12, 0x5F0F3CF5, false); // magicNumber
  v.setUint16(16, head?.flags ?? 0, false);
  v.setUint16(18, font.unitsPerEm, false);
  // Parsed created/modified are Unix seconds; head counts from
  // 1904. Written as hi/lo words (values exceed u32 in 2040+).
  const epoch = 2082844800;
  for (
    const [offset, value] of [
      [20, head?.created],
      [28, head?.modified],
    ] as const
  ) {
    const seconds = Math.max(0, Math.round((value ?? 0) + epoch));
    v.setUint32(offset, Math.floor(seconds / 2 ** 32), false);
    v.setUint32(offset + 4, seconds >>> 0, false);
  }
  v.setUint16(44, head?.macStyle ?? 0, false);
  v.setUint16(46, head?.lowestRecPPEM ?? 8, false);
  v.setInt16(48, head?.fontDirectionHint ?? 2, false);
  return out;
}

function buildHhea(font: FontObject): Uint8Array | undefined {
  const hhea = font.tables.hhea;
  if (!hhea) return undefined;
  const out = new Uint8Array(36);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x00010000, false);
  v.setInt16(4, hhea.ascender, false);
  v.setInt16(6, hhea.descender, false);
  v.setInt16(8, hhea.lineGap, false);
  v.setUint16(10, hhea.advanceWidthMax, false);
  v.setInt16(12, hhea.minLeftSideBearing, false);
  v.setInt16(14, hhea.minRightSideBearing, false);
  v.setInt16(16, hhea.xMaxExtent, false);
  v.setInt16(18, hhea.caretSlopeRise, false);
  v.setInt16(20, hhea.caretSlopeRun, false);
  v.setInt16(22, hhea.caretOffset, false);
  v.setUint16(34, hhea.numberOfHMetrics, false);
  return out;
}

function buildPostHeader(font: FontObject): Uint8Array | undefined {
  const post = font.tables.post;
  if (!post) return undefined;
  const out = new Uint8Array(32);
  const v = new DataView(out.buffer);
  v.setInt32(4, Math.round(post.italicAngle * 65536), false);
  v.setInt16(8, post.underlinePosition, false);
  v.setInt16(10, post.underlineThickness, false);
  v.setUint32(12, post.isFixedPitch >>> 0, false);
  v.setUint32(16, post.minMemType42 >>> 0, false);
  v.setUint32(20, post.maxMemType42 >>> 0, false);
  v.setUint32(24, post.minMemType1 >>> 0, false);
  v.setUint32(28, post.maxMemType1 >>> 0, false);
  return out;
}

function preservedTables(
  font: FontObject,
  buffer: Uint8Array | undefined,
  glyphOrder: FontGlyph[],
  options: Options,
): PreservedTables {
  const preserve: PreservedTables = {};
  if (buffer) {
    const os2 = extractTable(buffer, "OS/2");
    if (os2 && os2.length >= 68) preserve.os2 = os2.slice();
    const name = extractTable(buffer, "name");
    if (name && name.length >= 6) {
      const nv = new DataView(name.buffer, name.byteOffset, name.byteLength);
      const count = nv.getUint16(2, false);
      const stringOffset = nv.getUint16(4, false);
      // Every record's string must lie inside the table, or
      // the preserved name table would be less parseable than
      // the writer's regenerated one.
      let valid = 6 + count * 12 <= name.length &&
        stringOffset <= name.length;
      for (let i = 0; valid && i < count; i++) {
        const o = 6 + i * 12;
        valid = stringOffset + nv.getUint16(o + 10, false) +
            nv.getUint16(o + 8, false) <= name.length;
      }
      if (valid) {
        preserve.name = name;
        // The writer invents an ltag for language-tagged names;
        // with the source name table, only the source ltag (if
        // any) is the right one.
        preserve.ltag = extractTable(buffer, "ltag");
      }
    }
    preserve.meta = extractTable(buffer, "meta") ?? undefined;
    preserve.gasp = extractTable(buffer, "gasp") ?? undefined;
    const head = extractTable(buffer, "head");
    if (head && head.length >= 54) preserve.head = head.slice(0, 54);
    const hhea = extractTable(buffer, "hhea");
    if (hhea && hhea.length >= 36) preserve.hhea = hhea.slice(0, 36);
    const post = extractTable(buffer, "post");
    if (post && post.length >= 32) {
      preserve.postHeader = post.slice(0, 32);
    }
  }
  // WOFF/SVG input has no raw tables; rebuild from the parsed
  // ones (name stays the writer's: platform encodings and
  // language tags cannot be reconstructed faithfully).
  preserve.os2 ??= buildOs2(font);
  preserve.head ??= buildHead(font);
  preserve.hhea ??= buildHhea(font);
  preserve.postHeader ??= buildPostHeader(font);

  if (preserve.os2) {
    const v = new DataView(
      preserve.os2.buffer,
      preserve.os2.byteOffset,
      preserve.os2.byteLength,
    );
    // First/last char index describe the subset's BMP cmap.
    let first = Infinity;
    let last = -Infinity;
    for (const glyph of glyphOrder) {
      for (const cp of glyph.unicodes ?? [glyph.unicode]) {
        if (cp !== undefined && cp <= 0xFFFF) {
          first = Math.min(first, cp);
          last = Math.max(last, cp);
        }
      }
    }
    if (last >= 0) {
      v.setUint16(64, first, false);
      v.setUint16(66, last, false);
    }
    // A baked wght instance is no longer the default weight.
    const coords = typeof options.variation === "string"
      ? parseVariation(options.variation)
      : options.variation;
    const wght = coords?.wght;
    if (wght !== undefined && Number.isFinite(wght)) {
      const weight = Math.min(1000, Math.max(1, Math.round(wght)));
      v.setUint16(4, weight, false);
      const bold = weight >= 700;
      let fsSelection = v.getUint16(62, false);
      fsSelection = bold
        ? (fsSelection | 0x0020) & ~0x0040
        : fsSelection & ~0x0020;
      if (!bold && !(fsSelection & 0x0001)) fsSelection |= 0x0040;
      v.setUint16(62, fsSelection, false);
      if (preserve.head) {
        const hv = new DataView(
          preserve.head.buffer,
          preserve.head.byteOffset,
          preserve.head.byteLength,
        );
        const macStyle = hv.getUint16(44, false);
        hv.setUint16(44, bold ? macStyle | 0x0001 : macStyle & ~0x0001, false);
      }
    }
  }
  return preserve;
}

// Written sfnt for a binary output format, with cmap format 14
// (IVD) and COLR/CPAL injected. opentype.js always writes CFF
// outlines; glyf formats (.ttf/.woff/.eot) instead encode
// glyf/loca from the glyph paths first and clear the outlines,
// so the writer's CFF table (which would be discarded) is
// written empty: a full large-font conversion then never holds
// every glyph's points + path commands at once, which is what
// OOMed WenJinMincho P0 at ~4 GiB. Glyph ids stay valid across
// every binary format because the glyph order never changes.
function sfntBinary(
  font: FontObject,
  format: string,
  extra: SfntExtra = {},
): Uint8Array {
  const replacements = new Map<string, Uint8Array | null>();
  let magic: number | undefined;
  // .woff2 keeps the source outline flavour: glyf input stays
  // glyf (exact, and avoids the CFF writer's memory peak),
  // CFF input stays CFF (exact cubics). .otf is CFF by
  // definition, so it always takes the writer path.
  const glyfFormat = format === ".ttf" || format === ".woff" ||
    format === ".eot" || (format === ".woff2" && !extra.sourceIsCff);
  let glyf: ReturnType<typeof encodeGlyf> | undefined;
  let cff: ReturnType<typeof encodeCff> | undefined;
  if (glyfFormat) {
    glyf = encodeGlyf(font, extra);
  } else {
    cff = encodeCff(font, extra);
  }
  const binary: Uint8Array = new Uint8Array(font.toArrayBuffer());
  if (glyf) {
    replacements.set("CFF ", null);
    replacements.set("glyf", glyf.glyf);
    replacements.set("loca", glyf.loca);
    replacements.set("maxp", glyf.maxp);
    replacements.set("head", glyf.head);
    replacements.set("post", glyf.post);
    magic = 0x00010000;
  } else {
    // .otf / CFF-flavoured .woff2: our CFF table replaces the
    // writer's (written from cleared outlines); the cached
    // points are dead weight from here on.
    evictGlyphCaches(font);
    replacements.set("CFF ", cff!.cff);
    magic = 0x4F54544F; // OTTO
    const preserve = extra.preserve;
    const head = extractTable(binary, "head")?.slice();
    if (head && head.length >= 54) {
      if (preserve?.head) patchHeadFields(head, preserve.head);
      if (cff!.bounds) {
        const hv = new DataView(head.buffer, head.byteOffset, head.byteLength);
        hv.setInt16(36, Math.floor(cff!.bounds[0]), false);
        hv.setInt16(38, Math.floor(cff!.bounds[1]), false);
        hv.setInt16(40, Math.ceil(cff!.bounds[2]), false);
        hv.setInt16(42, Math.ceil(cff!.bounds[3]), false);
      }
      replacements.set("head", head);
    }
    if (preserve?.postHeader) {
      const post = extractTable(binary, "post")?.slice();
      if (post && post.length >= 32) {
        post.set(preserve.postHeader.subarray(4, 32), 4);
        replacements.set("post", post);
      }
    }
  }
  const preserve = extra.preserve;
  if (preserve?.os2) replacements.set("OS/2", preserve.os2);
  if (preserve?.name) {
    replacements.set("name", preserve.name);
    replacements.set("ltag", preserve.ltag ?? null);
  }
  if (preserve?.meta) replacements.set("meta", preserve.meta);
  if (preserve?.gasp) replacements.set("gasp", preserve.gasp);
  if (preserve?.hhea) {
    const hhea = preserve.hhea.slice();
    // The written hmtx has one metric per glyph.
    new DataView(hhea.buffer, hhea.byteOffset).setUint16(
      34,
      extra.glyphNames?.length ??
        Object.keys(font.glyphs.glyphs).length,
      false,
    );
    replacements.set("hhea", hhea);
  }
  if (extra.ivd && extra.ivd.length > 0) {
    const cmap = extractTable(binary, "cmap");
    if (cmap) replacements.set("cmap", cmapWithFormat14(cmap, extra.ivd));
  }
  if (extra.colr) replacements.set("COLR", extra.colr);
  if (extra.cpal) replacements.set("CPAL", extra.cpal);
  // Always rebuild: sorts the table directory (opentype.js
  // writes it unsorted) and fixes checksums/head adjustment.
  return rebuildSfnt(binary, replacements, magic);
}

// Copy the source head fields the writer invents (revision,
// flags, created/modified, macStyle, lowestRecPPEM, direction
// hint) into an output head, keeping its unitsPerEm, bbox and
// indexToLocFormat.
function patchHeadFields(head: Uint8Array, source: Uint8Array): void {
  head.set(source.subarray(4, 8), 4); // fontRevision
  head.set(source.subarray(16, 18), 16); // flags
  head.set(source.subarray(20, 36), 20); // created/modified
  head.set(source.subarray(44, 50), 44); // macStyle..fontDirectionHint
}

// Drop opentype.js's per-glyph outline caches (points + path
// commands). Only safe once nothing will read the outlines
// again: after the writer ran, or per glyph during glyf
// encoding under the composite rules in encodeGlyf.
function evictGlyphCaches(font: FontObject): void {
  for (const glyph of Object.values(font.glyphs.glyphs)) {
    if (glyph.path) glyph.path.commands = [];
    glyph.points = undefined;
    glyph.endPointIndices = undefined;
    glyph.components = undefined;
    glyph.instructions = undefined;
  }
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
  format: string,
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
  const { entries, variantGlyphs, sources } = ivdVariantGlyphs(
    font,
    buffer,
    glyphs,
    options,
  );
  const color = colorGlyphs(font, buffer, glyphs, options);
  for (const [clone, source] of color.sources) sources.set(clone, source);
  // Verbatim glyf: when the output keeps glyf outlines and the
  // source records are well-formed, copy them instead of
  // decoding every outline to points/commands and re-encoding.
  // Composite components join the subset as extra glyphs (as
  // in fonttools subsetting) instead of being flattened.
  const sourceIsCff = buffer ? isOTF(buffer) : "cff" in font.tables;
  const glyfFormat = format === ".ttf" || format === ".woff" ||
    format === ".eot" || (format === ".woff2" && !sourceIsCff);
  let glyfPlan: GlyfPlan | undefined;
  const componentGlyphs: FontGlyph[] = [];
  if (glyfFormat && buffer && !options.variation) {
    const roots = [
      0,
      ...glyphs.map((g) => g.index!),
      ...variantGlyphs.map((g) => g.sourceGlyphIndex!),
      ...color.clones.map((g) => g.sourceGlyphIndex!),
    ];
    // Ligature component glyphs are prepended by createFont;
    // their records must be in the plan too.
    if (!options.removeLigatures) {
      const selectedIds = new Set(roots);
      for (const ligature of parseLigatures(font)) {
        if (
          selectedIds.has(ligature.by) && ligature.sub.length >= 2 &&
          ligature.name.length >= 2
        ) {
          roots.push(...ligature.sub);
        }
      }
    }
    const plan = planVerbatimGlyf(buffer, roots);
    if (plan) {
      glyfPlan = plan;
      for (const id of plan.componentIds) {
        const source = font.glyphs.get(id);
        if (source) componentGlyphs.push(cloneGlyph(source, id, sources));
      }
      // A component glyph that cannot be materialized would
      // leave a dangling component reference; fall back to
      // outline encoding for the whole font.
      if (componentGlyphs.length !== plan.componentIds.length) {
        glyfPlan = undefined;
        componentGlyphs.length = 0;
      }
    }
  }
  const { font: tempFont, glyphOrder } = createFont(
    font,
    glyphs,
    options,
    [...variantGlyphs, ...color.clones, ...componentGlyphs],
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
    variantGlyphs.length - color.clones.length - componentGlyphs.length;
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
      // Glyph names for the .ttf post format 2 table.
      glyphNames: [".notdef", ...glyphOrder.map((g) => g.name ?? "")],
      preserve: preservedTables(font, buffer, glyphOrder, options),
      sourceBuffer: buffer,
      variationBaked: options.variation !== undefined,
      sourceIsCff,
      deferredSources: sources,
      glyfPlan,
      prepareGlyph: (glyph) => {
        const source = sources.get(glyph);
        if (source) {
          bakeVariation(font, source, options);
          glyph.path = source.path;
          glyph.advanceWidth = source.advanceWidth;
          glyph.leftSideBearing = source.leftSideBearing;
        } else {
          bakeVariation(font, glyph, options);
        }
      },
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
): FontObject {
  const notdefGlyph = font.glyphs.get(0);
  notdefGlyph.name = ".notdef";

  // avoid the warning caused by opentype.js below
  // Undefined CHARARRAY encountered and treated as an empty string.
  glyphs.forEach((glyph) => {
    if (!glyph.name) glyph.name = "";
    // Remember the source id for COLR / cmap14 remapping.
    // Clones carry sourceGlyphIndex already. glyph.index must
    // stay the source id: opentype.js lazy-loads outlines by
    // index, so renumbering before encoding loads wrong glyphs.
    if (glyph.sourceGlyphIndex === undefined) {
      glyph.sourceGlyphIndex = glyph.index;
    }
  });
  notdefGlyph.sourceGlyphIndex ??= 0;

  // opentype.js GlyphSet touches glyph.path for every glyph
  // (to set unitsPerEm), which decodes every selected outline
  // at once and keeps them all alive: the main memory peak of
  // a large subset. Park a placeholder path on each glyph for
  // the constructor, then restore the lazy loader; encoding
  // resolves (and evicts) one outline at a time. Variation
  // baking is likewise deferred to encoding (prepareGlyph).
  const allGlyphs = [notdefGlyph, ...glyphs];
  const saved = new Map<FontGlyph, PropertyDescriptor>();
  for (const glyph of allGlyphs) {
    const descriptor = Object.getOwnPropertyDescriptor(glyph, "path");
    if (!descriptor || saved.has(glyph)) continue;
    saved.set(glyph, descriptor);
    Object.defineProperty(glyph, "path", {
      configurable: true,
      enumerable: descriptor.enumerable,
      value: { commands: [], unitsPerEm: font.unitsPerEm },
    });
  }
  let tmpFont: FontObject;
  try {
    tmpFont = new Font({
      familyName: nameValue(font, "fontFamily") ?? "",
      styleName: nameValue(font, "fontSubfamily") ?? "Regular",
      unitsPerEm: font.unitsPerEm,
      ascender: font.ascender,
      descender: font.descender,
      glyphs: allGlyphs,
    });
  } finally {
    for (const [glyph, descriptor] of saved) {
      Object.defineProperty(glyph, "path", descriptor);
    }
  }
  tmpFont.names = font.names;
  return tmpFont;
}

function createLigaturesFont(
  font: FontObject,
  glyphs: FontGlyph[],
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
  const tmpFont = createTemporaryFont(font, newGlyphs);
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
  // No write/re-parse roundtrip: the writer emits the GSUB
  // ligatures added above directly, and re-parsing a large
  // subset doubled both time and peak memory (every glyph's
  // outline caches loaded twice) for no change in output.
  return { font: tmpFont, glyphOrder: newGlyphs };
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
      font: createTemporaryFont(font, glyphOrder),
      glyphOrder,
    };
  }
  return createLigaturesFont(font, glyphs, variantGlyphs);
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
  // The instance outline shifts xMin; hmtx lsb must follow or
  // it keeps the default instance's bearing.
  let xMin = Infinity;
  for (const command of glyph.path.commands ?? []) {
    if (command.type !== "Z") {
      xMin = Math.min(xMin, command.x);
      if (command.type === "Q" || command.type === "C") {
        xMin = Math.min(xMin, command.x1);
      }
      if (command.type === "C") xMin = Math.min(xMin, command.x2);
    }
  }
  if (xMin !== Infinity) glyph.leftSideBearing = Math.round(xMin);
}

// IVD entries whose base glyph is selected, with cloned variant
// glyphs (unicode cleared so the writer cmap keeps mapping the
// base codepoint to the base glyph).
type IvdVariantEntry = IvdEntry & { variantIndex?: number };

// Extra glyph (IVD variant / COLR layer / composite component)
// sharing a source glyph's outline. The path is NOT resolved
// here: source.path would decode the outline immediately, and
// thousands of variant clones materialized every outline
// before encoding started. prepareGlyph resolves it just
// before that glyph is encoded (and bakes any variation).
function cloneGlyph(
  source: FontGlyph,
  sourceId: number,
  sources: Map<FontGlyph, FontGlyph>,
): FontGlyph {
  const clone = new Glyph({
    name: typeof source.name === "string" ? source.name : "",
    advanceWidth: source.advanceWidth,
  });
  clone.sourceGlyphIndex = sourceId;
  clone.leftSideBearing = source.leftSideBearing;
  sources.set(clone, source);
  return clone;
}

function ivdVariantGlyphs(
  font: FontObject,
  buffer: Uint8Array | undefined,
  glyphs: FontGlyph[],
  options: Options,
): {
  entries: IvdVariantEntry[];
  variantGlyphs: FontGlyph[];
  sources: Map<FontGlyph, FontGlyph>;
} {
  const sources = new Map<FontGlyph, FontGlyph>();
  if (!buffer || options.removeIvd) {
    return { entries: [], variantGlyphs: [], sources };
  }
  let cmap14;
  try {
    cmap14 = parseCmap14(buffer);
  } catch {
    return { entries: [], variantGlyphs: [], sources };
  }
  // Every codepoint mapping to a selected glyph, not just
  // glyph.unicode: an IVD base may be the alias codepoint.
  // glyph.unicodes carries all of them (opentype.js fills it
  // from the cmap), so the whole cmap need not be scanned.
  const selected = new Set<number>();
  for (const glyph of glyphs) {
    for (const cp of glyph.unicodes ?? []) selected.add(cp);
    if (glyph.unicode != null) selected.add(glyph.unicode);
  }
  const isVs = (vs: number) =>
    (vs >= 0xFE00 && vs <= 0xFE0F) || (vs >= 0xE0100 && vs <= 0xE01EF);
  const entries: IvdVariantEntry[] = [];
  const variantGlyphs: FontGlyph[] = [];
  const indexByGlyphID = new Map<number, number>();
  const numGlyphs = font.glyphs.length ??
    Object.keys(font.glyphs.glyphs).length;
  for (const [vs, { defaultRanges, nonDefault }] of cmap14) {
    if (!isVs(vs)) continue;
    for (const [base, glyphID] of nonDefault) {
      if (!selected.has(base)) continue;
      if (glyphID <= 0 || glyphID >= numGlyphs) continue; // crafted gid
      if (!indexByGlyphID.has(glyphID)) {
        const source = font.glyphs.get(glyphID);
        if (!source) continue;
        indexByGlyphID.set(glyphID, variantGlyphs.length);
        variantGlyphs.push(cloneGlyph(source, glyphID, sources));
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
  return { entries, variantGlyphs, sources };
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
  // Word-at-a-time: this runs over every table of a rebuilt
  // sfnt, tens of megabytes for a large font, and the byte
  // loop was ~5% of a 10k-glyph subset conversion.
  let sum = 0;
  const words = bytes.length >> 2;
  if (bytes.byteOffset % 4 === 0) {
    const view = new Uint32Array(bytes.buffer, bytes.byteOffset, words);
    for (let i = 0; i < words; i++) {
      const w = view[i];
      // Little-endian host word -> big-endian table word.
      sum = (sum +
        (((w & 0xff) << 24) | ((w & 0xff00) << 8) |
          ((w >>> 8) & 0xff00) | (w >>> 24))) >>> 0;
    }
  } else {
    const view = new DataView(
      bytes.buffer,
      bytes.byteOffset,
      bytes.byteLength,
    );
    for (let i = 0; i < words; i++) {
      sum = (sum + view.getUint32(i * 4, false)) >>> 0;
    }
  }
  const tail = words * 4;
  if (tail < bytes.length) {
    let word = 0;
    for (let j = 0; j < 4; j++) {
      word = (word << 8) | (bytes[tail + j] ?? 0);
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
  // A view, not a copy: large tables (COLR, name) are only read
  // or copied once into the rebuilt sfnt. Callers that patch
  // bytes slice first.
  return binary.subarray(table.offset, table.offset + table.length);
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
      // View, not copy: out.set below is the one copy.
      tables.push({
        tag: table.tag,
        bytes: binary.subarray(table.offset, table.offset + table.length),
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
  // Whole-font checksum accumulated from the header, directory
  // and per-table checksums (padding is zero), instead of a
  // second checksum pass over the assembled font.
  let totalChecksum = (ov.getUint32(0, false) + ov.getUint32(4, false) +
    ov.getUint32(8, false)) >>> 0;
  tables.forEach((table, i) => {
    let bytes = table.bytes;
    if (table.tag === "head") {
      // checkSumAdjustment is zeroed for the checksum; copy the
      // 54-byte head instead of mutating a view into the source.
      bytes = bytes.slice();
      new DataView(bytes.buffer, bytes.byteOffset).setUint32(8, 0, false);
      headPos = pos;
    }
    const o = 12 + i * 16;
    for (let j = 0; j < 4; j++) out[o + j] = table.tag.charCodeAt(j);
    const tableChecksum = checksum(bytes);
    ov.setUint32(o + 4, tableChecksum, false);
    ov.setUint32(o + 8, pos, false);
    ov.setUint32(o + 12, bytes.length, false);
    totalChecksum = (totalChecksum + ov.getUint32(o, false) +
      tableChecksum + pos + bytes.length + tableChecksum) >>> 0;
    out.set(bytes, pos);
    pos += align4(bytes.length);
  });
  if (headPos !== undefined) {
    ov.setUint32(headPos + 8, (0xB1B0AFBA - totalChecksum) >>> 0, false);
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
  // Reachable PaintGlyph/PaintColrGlyph glyphID fields, for the
  // verbatim-copy fallback in buildColrTables.
  paintGlyphFields: number[];
  // LayerList paint offsets (absolute in the COLR table).
  layerPaints: number[];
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
  const paintGlyphFields: number[] = [];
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
    layerPaints,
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

// Reachable COLR rebuild: copy only the paints, color lines,
// transforms, clip boxes and layer entries the subset's base
// glyphs can reach, with glyph ids remapped. Copying the whole
// source table (the old behaviour, kept below as a fallback for
// paint formats this code does not know) kept every unreachable
// paint in a one-glyph subset and left stale source glyph ids
// in them, pointing past the end of the subset or at the wrong
// glyph. CPAL is copied whole: it is small, and remapping
// palette indices would mean patching every stop/solid/layer.
class ColrRebuildError extends Error {}

// Paint table sizes by format (COLRv1 spec); odd formats 3..31
// are the variable variants and carry a trailing varIndexBase.
const PAINT_SIZES = [
  0,
  6,
  5,
  9,
  16,
  20,
  16,
  20,
  12,
  16,
  6,
  3,
  7,
  11,
  8,
  12,
  8,
  12,
  12,
  16,
  6,
  10,
  10,
  14,
  6,
  10,
  10,
  14,
  8,
  12,
  12,
  16,
  8,
];

type ColrNodeKind = "paint" | "colorLine" | "transform" | "clipBox";

interface ColrNode {
  kind: ColrNodeKind;
  offset: number; // in the source COLR table
  size: number;
  variable: boolean;
  // Offset24 child fields (relative to this node) to repoint.
  children: { field: number; child: ColrNode }[];
  // PaintGlyph/PaintColrGlyph glyphID field to remap.
  glyphField?: number;
  // PaintColrLayers layer range in the source LayerList.
  layerRange?: { first: number; count: number };
  pos: number; // assigned in the rebuilt table
}

// Byte length of a DeltaSetIndexMap at `offset`, or null when it
// cannot be proven (caller then copies to the end of COLR).
function deltaSetIndexMapSize(
  colr: Uint8Array,
  offset: number,
): number | null {
  if (offset + 2 > colr.length) return null;
  const view = new DataView(colr.buffer, colr.byteOffset, colr.byteLength);
  const format = view.getUint8(offset);
  const entrySize = ((view.getUint8(offset + 1) >> 4) & 0x3) + 1;
  let header: number;
  let count: number;
  if (format === 0) {
    if (offset + 4 > colr.length) return null;
    header = 4;
    count = view.getUint16(offset + 2, false);
  } else if (format === 1) {
    if (offset + 6 > colr.length) return null;
    header = 6;
    count = view.getUint32(offset + 2, false);
  } else return null;
  const size = header + count * entrySize;
  return offset + size <= colr.length ? size : null;
}

// Byte length of an ItemVariationStore at `offset`, or null.
function itemVariationStoreSize(
  colr: Uint8Array,
  offset: number,
): number | null {
  const view = new DataView(colr.buffer, colr.byteOffset, colr.byteLength);
  const inBounds = (o: number, n: number) =>
    o >= offset && o + n <= colr.length;
  if (!inBounds(offset, 8)) return null;
  let end = offset + 8;
  const regionList = offset + view.getUint32(offset + 2, false);
  if (!inBounds(regionList, 4)) return null;
  const axisCount = view.getUint16(regionList, false);
  const regionCount = view.getUint16(regionList + 2, false);
  end = Math.max(end, regionList + 4 + axisCount * regionCount * 6);
  const dataCount = view.getUint16(offset + 6, false);
  if (!inBounds(offset + 8, dataCount * 4)) return null;
  for (let i = 0; i < dataCount; i++) {
    const rel = view.getUint32(offset + 8 + i * 4, false);
    if (!rel) continue;
    const data = offset + rel;
    if (!inBounds(data, 6)) return null;
    const itemCount = view.getUint16(data, false);
    const wordRaw = view.getUint16(data + 2, false);
    const regionIndexCount = view.getUint16(data + 4, false);
    const wordCount = wordRaw & 0x7FFF;
    if (wordCount > regionIndexCount) return null;
    const longWords = (wordRaw & 0x8000) !== 0;
    const perItem = wordCount * (longWords ? 4 : 2) +
      (regionIndexCount - wordCount) * (longWords ? 2 : 1);
    end = Math.max(
      end,
      data + 6 + regionIndexCount * 2 + itemCount * perItem,
    );
  }
  return end <= colr.length ? end - offset : null;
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
  try {
    return { colr: rebuildColr(analysis, idMap), cpal };
  } catch (error) {
    if (!(error instanceof ColrRebuildError)) throw error;
    console.warn(
      `fontconv: COLR paint graph not rebuilt (${error.message}); ` +
        "copying the source table",
    );
    return buildColrTablesVerbatim(buffer, analysis, idMap, palette);
  }
}

function rebuildColr(
  analysis: ColrAnalysis,
  idMap: Map<number, number>,
): Uint8Array {
  const { colr, version, v0, layers, v1, clips, header, baseIds } = analysis;
  const view = new DataView(colr.buffer, colr.byteOffset, colr.byteLength);
  const u8 = (o: number) => view.getUint8(o);
  const u16 = (o: number) => view.getUint16(o, false);
  const u24 = (o: number) =>
    (view.getUint8(o) << 16) | view.getUint16(o + 1, false);
  const u32 = (o: number) => view.getUint32(o, false);
  const fail = (message: string): never => {
    throw new ColrRebuildError(message);
  };

  const bases = [...baseIds].filter((id) => idMap.has(id));
  const byNewId = (a: number, b: number) => idMap.get(a)! - idMap.get(b)!;
  const v0Bases = bases.filter((id) => v0.has(id)).sort(byNewId);
  const v1Bases = bases.filter((id) => v1.has(id)).sort(byNewId);

  // COLRv0 records; identical shared layer ranges are written
  // once (duplicating them per base amplified crafted fonts).
  const layerRecords: { glyphID: number; paletteIndex: number }[] = [];
  const sharedRanges = new Map<string, number>();
  const v0Records = v0Bases.map((id) => {
    const range = v0.get(id)!;
    const slice = layers.slice(range.first, range.first + range.count);
    const key = `${range.first}:${slice.length}`;
    let first = sharedRanges.get(key);
    if (first === undefined) {
      first = layerRecords.length;
      sharedRanges.set(key, first);
      for (const layer of slice) {
        layerRecords.push({
          glyphID: idMap.get(layer.glyphID) ?? 0,
          paletteIndex: layer.paletteIndex,
        });
      }
    }
    return { glyphID: idMap.get(id)!, first, count: slice.length };
  });
  if (layerRecords.length > 0xFFFF || v0Records.length > 0xFFFF) {
    throw new Error(
      "COLR layer records exceed 65535 in subset; use removeColor",
    );
  }

  // Collect the reachable paint graph.
  const nodes = new Map<string, ColrNode>();
  const nodeFor = (
    kind: ColrNodeKind,
    offset: number,
    variable: boolean,
    depth = 0,
  ): ColrNode => {
    if (depth > 1024) fail("paint graph nested too deeply");
    const key = `${kind}:${offset}:${variable ? 1 : 0}`;
    const existing = nodes.get(key);
    if (existing) return existing;
    if (offset <= 0 || offset >= colr.length) {
      fail(`paint offset ${offset} out of bounds`);
    }
    const node: ColrNode = {
      kind,
      offset,
      size: 0,
      variable,
      children: [],
      pos: -1,
    };
    nodes.set(key, node); // before recursing: shared paints once
    const childAt = (
      field: number,
      childKind: ColrNodeKind,
      childVariable: boolean,
    ) => {
      const rel = u24(offset + field);
      // A zero Offset24 points at the paint itself; keep the
      // field verbatim instead of making the graph cyclic.
      if (rel !== 0) {
        node.children.push({
          field,
          child: nodeFor(childKind, offset + rel, childVariable, depth + 1),
        });
      }
    };
    if (kind === "colorLine") {
      if (offset + 3 > colr.length) fail("truncated color line");
      const stops = u16(offset + 1);
      node.size = 3 + stops * (variable ? 10 : 6);
    } else if (kind === "transform") {
      node.size = variable ? 28 : 24; // Affine2x3 / VarAffine2x3
    } else if (kind === "clipBox") {
      const format = u8(offset);
      if (format === 1) node.size = 9;
      else if (format === 2) {
        node.size = 13;
        node.variable = true;
      } else fail(`unknown clip box format ${format}`);
    } else {
      const format = u8(offset);
      if (format < 1 || format > 32) fail(`unknown paint format ${format}`);
      node.size = PAINT_SIZES[format];
      node.variable = format >= 3 && format <= 31 && format % 2 === 1;
      if (offset + node.size > colr.length) fail("truncated paint");
      if (format === 1) { // PaintColrLayers
        const count = u8(offset + 1);
        const first = u32(offset + 2);
        if (first + count > analysis.layerPaints.length) {
          fail("PaintColrLayers range out of bounds");
        }
        node.layerRange = { first, count };
        for (let i = 0; i < count; i++) {
          nodeFor("paint", analysis.layerPaints[first + i], false, depth + 1);
        }
      } else if (format >= 4 && format <= 9) { // gradients
        childAt(1, "colorLine", format % 2 === 1);
      } else if (format === 10) { // PaintGlyph
        childAt(1, "paint", false);
        node.glyphField = 4;
      } else if (format === 11) { // PaintColrGlyph
        node.glyphField = 1;
      } else if (format === 12 || format === 13) { // Paint[Var]Transform
        childAt(1, "paint", false);
        childAt(4, "transform", format === 13);
      } else if (format === 32) { // PaintComposite
        childAt(1, "paint", false);
        childAt(5, "paint", false);
      } else if (format >= 14 && format <= 31) { // transform family
        childAt(1, "paint", false);
      }
    }
    if (offset + node.size > colr.length) fail(`truncated ${kind}`);
    return node;
  };

  const basePaints = new Map<number, ColrNode>();
  for (const id of v1Bases) {
    basePaints.set(id, nodeFor("paint", v1.get(id)!, false));
  }
  // Clip box per base glyph (source ranges are non-overlapping;
  // last match wins, as before).
  const clipEntries: { id: number; box: ColrNode }[] = [];
  for (const id of v1Bases) {
    let boxOffset: number | undefined;
    for (const clip of clips) {
      if (id >= clip.start && id <= clip.end) boxOffset = clip.boxOffset;
    }
    if (boxOffset !== undefined) {
      clipEntries.push({ id, box: nodeFor("clipBox", boxOffset, false) });
    }
  }

  // LayerList entries for the reachable PaintColrLayers ranges,
  // identical ranges shared.
  const layerEntries: ColrNode[] = [];
  const layerRangeStart = new Map<string, number>();
  for (const node of nodes.values()) {
    if (!node.layerRange) continue;
    const { first, count } = node.layerRange;
    const key = `${first}:${count}`;
    if (!layerRangeStart.has(key)) {
      layerRangeStart.set(key, layerEntries.length);
      for (let i = 0; i < count; i++) {
        layerEntries.push(
          nodeFor("paint", analysis.layerPaints[first + i], false),
        );
      }
    }
  }

  // Parents before children, so every Offset24 child field is a
  // positive forward offset even for shared paints. A cycle
  // cannot be laid out that way; fall back to the verbatim copy.
  const ordered: ColrNode[] = [];
  const state = new Map<ColrNode, "open" | "done">();
  const visit = (node: ColrNode) => {
    const seen = state.get(node);
    if (seen === "done") return;
    if (seen === "open") fail("cyclic paint graph");
    state.set(node, "open");
    for (const { child } of node.children) visit(child);
    if (node.layerRange) {
      const { first, count } = node.layerRange;
      for (let i = 0; i < count; i++) {
        visit(nodeFor("paint", analysis.layerPaints[first + i], false));
      }
    }
    state.set(node, "done");
    ordered.push(node);
  };
  for (const node of basePaints.values()) visit(node);
  for (const entry of clipEntries) visit(entry.box);
  ordered.reverse(); // children-first -> parents-first

  // Variable paints/clips need the variation tables; copy only
  // those, only when a reachable node actually varies.
  const needsVariation = ordered.some((node) => node.variable);
  const varTables: { offset: number; bytes: Uint8Array }[] = [];
  if (needsVariation && version >= 1) {
    for (
      const [offset, sizeOf] of [
        [header.varIndexMapOffset, deltaSetIndexMapSize],
        [header.itemVariationStoreOffset, itemVariationStoreSize],
      ] as const
    ) {
      if (!offset || offset >= colr.length) continue;
      const size = sizeOf(colr, offset) ?? colr.length - offset;
      varTables.push({ offset, bytes: colr.subarray(offset, offset + size) });
    }
  }

  // A subset with only COLRv0 bases must not claim version 1:
  // renderers prefer the v1 list and would draw those glyphs
  // without color.
  const outVersion = v1Bases.length ? version : 0;
  const headerSize = outVersion >= 1 ? 34 : 14;
  const v0RecordsPos = headerSize;
  const v0LayersPos = v0RecordsPos + v0Records.length * 6;
  const baseListPos = v0LayersPos + layerRecords.length * 4;
  const baseListSize = outVersion >= 1 && v1Bases.length
    ? 4 + v1Bases.length * 6
    : 0;
  const layerListPos = baseListPos + baseListSize;
  const layerListSize = layerEntries.length ? 4 + layerEntries.length * 4 : 0;
  const clipListPos = layerListPos + layerListSize;
  const clipListSize = clipEntries.length ? 5 + clipEntries.length * 7 : 0;
  let pos = clipListPos + clipListSize;
  const varTablePos = new Map<number, number>();
  for (const table of varTables) {
    varTablePos.set(table.offset, pos);
    pos += table.bytes.length;
  }
  for (const node of ordered) {
    node.pos = pos;
    pos += node.size;
  }

  const out = new Uint8Array(pos);
  const ov = new DataView(out.buffer);
  const setU24 = (o: number, value: number) => {
    if (value < 0 || value > 0xFFFFFF) fail(`offset ${value} too large`);
    ov.setUint8(o, (value >> 16) & 0xff);
    ov.setUint16(o + 1, value & 0xffff, false);
  };
  ov.setUint16(0, outVersion, false);
  ov.setUint16(2, v0Records.length, false);
  ov.setUint32(4, v0Records.length ? v0RecordsPos : 0, false);
  ov.setUint32(8, layerRecords.length ? v0LayersPos : 0, false);
  ov.setUint16(12, layerRecords.length, false);
  v0Records.forEach((record, i) => {
    const o = v0RecordsPos + i * 6;
    ov.setUint16(o, record.glyphID, false);
    ov.setUint16(o + 2, record.first, false);
    ov.setUint16(o + 4, record.count, false);
  });
  layerRecords.forEach((record, i) => {
    const o = v0LayersPos + i * 4;
    ov.setUint16(o, record.glyphID, false);
    ov.setUint16(o + 2, record.paletteIndex, false);
  });
  if (outVersion >= 1) {
    ov.setUint32(14, baseListSize ? baseListPos : 0, false);
    ov.setUint32(18, layerListSize ? layerListPos : 0, false);
    ov.setUint32(22, clipListSize ? clipListPos : 0, false);
    ov.setUint32(
      26,
      header.varIndexMapOffset
        ? varTablePos.get(header.varIndexMapOffset) ?? 0
        : 0,
      false,
    );
    ov.setUint32(
      30,
      header.itemVariationStoreOffset
        ? varTablePos.get(header.itemVariationStoreOffset) ?? 0
        : 0,
      false,
    );
    if (baseListSize) {
      ov.setUint32(baseListPos, v1Bases.length, false);
      v1Bases.forEach((id, i) => {
        const o = baseListPos + 4 + i * 6;
        ov.setUint16(o, idMap.get(id)!, false);
        ov.setUint32(o + 2, basePaints.get(id)!.pos - baseListPos, false);
      });
    }
    if (layerListSize) {
      ov.setUint32(layerListPos, layerEntries.length, false);
      layerEntries.forEach((node, i) => {
        ov.setUint32(layerListPos + 4 + i * 4, node.pos - layerListPos, false);
      });
    }
    if (clipListSize) {
      ov.setUint8(clipListPos, 1);
      ov.setUint32(clipListPos + 1, clipEntries.length, false);
      clipEntries.forEach((entry, i) => {
        const o = clipListPos + 5 + i * 7;
        ov.setUint16(o, idMap.get(entry.id)!, false);
        ov.setUint16(o + 2, idMap.get(entry.id)!, false);
        setU24(o + 4, entry.box.pos - clipListPos);
      });
    }
  }
  for (const table of varTables) {
    out.set(table.bytes, varTablePos.get(table.offset)!);
  }
  for (const node of ordered) {
    out.set(colr.subarray(node.offset, node.offset + node.size), node.pos);
    for (const { field, child } of node.children) {
      setU24(node.pos + field, child.pos - node.pos);
    }
    if (node.glyphField !== undefined) {
      const source = u16(node.offset + node.glyphField);
      ov.setUint16(node.pos + node.glyphField, idMap.get(source) ?? 0, false);
    }
    if (node.layerRange) {
      const { first, count } = node.layerRange;
      ov.setUint32(
        node.pos + 2,
        layerRangeStart.get(`${first}:${count}`)!,
        false,
      );
    }
  }
  return out;
}

function buildColrTablesVerbatim(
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
  if (
    !font.tables.colr?.baseGlyphRecords?.length && !cpal &&
    !font.tables.cpal
  ) {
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
): {
  clones: FontGlyph[];
  build: ColrBuild | null;
  sources: Map<FontGlyph, FontGlyph>;
} {
  const sources = new Map<FontGlyph, FontGlyph>();
  if (options.removeColor) return { clones: [], build: null, sources };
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
      return { clones: [], build: null, sources };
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
    return { clones: [], build: null, sources };
  }
  const clones: FontGlyph[] = [];
  for (const id of [...needed].sort((a, b) => a - b)) {
    if (id === 0 || selected.has(id)) continue;
    const source = font.glyphs.get(id);
    if (!source) continue;
    clones.push(cloneGlyph(source, id, sources));
  }
  return { clones, build, sources };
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
  // Verbatim composite stats for maxp.
  compositePoints?: number;
  compositeContours?: number;
  componentElements?: number;
  componentDepth?: number;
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

// Glyphs in the order the opentype.js writer emits them: the
// position keys of font.glyphs.glyphs. glyph.index is NOT that
// order: Font construction keeps a parsed glyph's source index,
// so sorting by index swaps outlines whenever the selection
// order differs from source order (fuzz-found: CFF subset
// "space, 漢, A" wrote A's outline for 漢).
function glyphsInWriterOrder(font: FontObject): FontGlyph[] {
  return Object.entries(font.glyphs.glyphs)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([, glyph]) => glyph);
}

// CFF table encoding for .otf / CFF-flavoured .woff2, evicting
// each glyph's outline caches as it is encoded. The opentype.js
// writer builds charstrings and the whole table as JS number
// arrays while retaining every glyph's commands, which OOMs a
// full large font even after points are evicted (~150 KiB of
// peak RSS per glyph on WenJinMincho P0). Encoding here writes
// Type 2 charstrings straight into byte arrays; the writer then
// only produces the remaining tables from cleared outlines, as
// in the glyf path. Hinting (stem hints, BlueValues) is not
// carried, matching the glyf path's dropped instructions.
function dictNumber(value: number, out: number[]): void {
  if (Number.isInteger(value) && value >= -107 && value <= 107) {
    out.push(value + 139);
  } else if (Number.isInteger(value) && value >= 108 && value <= 1131) {
    const v = value - 108;
    out.push(247 + (v >> 8), v & 0xff);
  } else if (Number.isInteger(value) && value >= -1131 && value <= -108) {
    const v = -value - 108;
    out.push(251 + (v >> 8), v & 0xff);
  } else if (Number.isInteger(value) && value >= -32768 && value <= 32767) {
    out.push(28, (value >> 8) & 0xff, value & 0xff);
  } else {
    // 16.16 fixed point.
    const fixed = Math.round(value * 65536);
    out.push(
      255,
      (fixed >> 24) & 0xff,
      (fixed >> 16) & 0xff,
      (fixed >> 8) & 0xff,
      fixed & 0xff,
    );
  }
}

// DICT offset/size operands use the 5-byte int32 form so the
// Top DICT size does not depend on the offsets it contains.
function dictInt32(value: number, out: number[]): void {
  out.push(
    29,
    (value >> 24) & 0xff,
    (value >> 16) & 0xff,
    (value >> 8) & 0xff,
    value & 0xff,
  );
}

function cffIndex(items: Uint8Array[]): Uint8Array {
  if (items.length === 0) return new Uint8Array(2); // count 0
  const total = items.reduce((sum, item) => sum + item.length, 0) + 1;
  const offSize = total <= 0xff
    ? 1
    : total <= 0xffff
    ? 2
    : total <= 0xffffff
    ? 3
    : 4;
  const out = new Uint8Array(2 + 1 + (items.length + 1) * offSize + total - 1);
  const view = new DataView(out.buffer);
  view.setUint16(0, items.length, false);
  out[2] = offSize;
  let offset = 1;
  items.forEach((item, i) => {
    for (let j = 0; j < offSize; j++) {
      out[3 + i * offSize + j] = (offset >> (8 * (offSize - 1 - j))) & 0xff;
    }
    offset += item.length;
  });
  for (let j = 0; j < offSize; j++) {
    out[3 + items.length * offSize + j] = (offset >> (8 * (offSize - 1 - j))) &
      0xff;
  }
  let pos = 3 + (items.length + 1) * offSize;
  for (const item of items) {
    out.set(item, pos);
    pos += item.length;
  }
  return out;
}

function encodeCharstring(glyph: FontGlyph): {
  bytes: Uint8Array;
  bounds?: [number, number, number, number];
} {
  const out: number[] = [];
  // Width first (Private defaultWidthX/nominalWidthX are 0).
  dictNumber(Math.round(glyph.advanceWidth), out);
  let x = 0;
  let y = 0;
  let bounds: [number, number, number, number] | undefined;
  const extend = (px: number, py: number) => {
    // In place: allocating a fresh bounds array per point was
    // a measurable GC source on large fonts.
    if (bounds) {
      if (px < bounds[0]) bounds[0] = px;
      if (py < bounds[1]) bounds[1] = py;
      if (px > bounds[2]) bounds[2] = px;
      if (py > bounds[3]) bounds[3] = py;
    } else bounds = [px, py, px, py];
  };
  // Batch consecutive segments under one operator (stack
  // limit 48 operands): one operator byte per segment adds up
  // over a large font.
  let pendingOperator = -1;
  const pendingOperands: number[] = [];
  const flush = () => {
    if (pendingOperator < 0) return;
    for (const operand of pendingOperands) dictNumber(operand, out);
    out.push(pendingOperator);
    pendingOperator = -1;
    pendingOperands.length = 0;
  };
  const batch = (operator: number) => {
    if (pendingOperator >= 0 && pendingOperator !== operator) flush();
    pendingOperator = operator;
  };
  const line = (px: number, py: number) => {
    batch(5); // rlineto
    pendingOperands.push(px - x, py - y);
    if (pendingOperands.length >= 48) flush();
    x = px;
    y = py;
    extend(px, py);
  };
  const curve = (
    rawC1x: number,
    rawC1y: number,
    rawC2x: number,
    rawC2y: number,
    px: number,
    py: number,
  ) => {
    // Control points rounded to integers: quadratic->cubic
    // conversion otherwise emits 5-byte fixed-point deltas for
    // every segment (error <= 0.5 units, as in the glyf path).
    const c1x = Math.round(rawC1x);
    const c1y = Math.round(rawC1y);
    const c2x = Math.round(rawC2x);
    const c2y = Math.round(rawC2y);
    batch(8); // rrcurveto
    pendingOperands.push(
      c1x - x,
      c1y - y,
      c2x - c1x,
      c2y - c1y,
      px - c2x,
      py - c2y,
    );
    if (pendingOperands.length >= 48) flush();
    extend(c1x, c1y);
    extend(c2x, c2y);
    extend(px, py);
    x = px;
    y = py;
  };
  for (const command of glyph.path?.commands ?? []) {
    switch (command.type) {
      case "M":
        flush();
        dictNumber(command.x - x, out);
        dictNumber(command.y - y, out);
        out.push(21); // rmoveto
        x = command.x;
        y = command.y;
        extend(x, y);
        break;
      case "L":
        line(command.x, command.y);
        break;
      case "Q": {
        // Quadratic -> cubic control points.
        const c1x = x + (2 / 3) * (command.x1 - x);
        const c1y = y + (2 / 3) * (command.y1 - y);
        const c2x = command.x + (2 / 3) * (command.x1 - command.x);
        const c2y = command.y + (2 / 3) * (command.y1 - command.y);
        curve(c1x, c1y, c2x, c2y, command.x, command.y);
        break;
      }
      case "C":
        curve(
          command.x1,
          command.y1,
          command.x2,
          command.y2,
          command.x,
          command.y,
        );
        break;
      case "Z":
        flush();
        break; // contours close implicitly
    }
  }
  flush();
  out.push(14); // endchar
  return { bytes: new Uint8Array(out), bounds };
}

function encodeCff(
  font: FontObject,
  extra: SfntExtra,
): { cff: Uint8Array; bounds?: [number, number, number, number] } {
  const glyphs = glyphsInWriterOrder(font);
  const components = extra.variationBaked
    ? null
    : compositeComponentGlyphs(extra.sourceBuffer);
  const pathUses = outlineUses(glyphs);
  let bounds: [number, number, number, number] | undefined;
  const charstrings = glyphs.map((glyph) => {
    extra.prepareGlyph?.(glyph);
    const encoded = encodeCharstring(glyph);
    if (encoded.bounds) {
      glyph.leftSideBearing = Math.round(encoded.bounds[0]);
      if (bounds) {
        bounds[0] = Math.min(bounds[0], encoded.bounds[0]);
        bounds[1] = Math.min(bounds[1], encoded.bounds[1]);
        bounds[2] = Math.max(bounds[2], encoded.bounds[2]);
        bounds[3] = Math.max(bounds[3], encoded.bounds[3]);
      } else bounds = [...encoded.bounds];
    } else glyph.leftSideBearing ??= 0;
    evictAfterEncode(glyph, pathUses, components, extra);
    return encoded.bytes;
  });

  // String INDEX: glyph names (charset SIDs) plus Top DICT
  // name strings, deduplicated.
  const strings: string[] = [];
  const stringIds = new Map<string, number>();
  const sid = (value: string): number => {
    let id = stringIds.get(value);
    if (id === undefined) {
      id = 391 + strings.length;
      stringIds.set(value, id);
      strings.push(value);
    }
    return id;
  };
  const glyphSids = glyphs.map((glyph, i) => {
    if (i === 0) return 0; // .notdef is implicit in the charset
    const raw = extra.glyphNames?.[i] ?? glyph.name;
    const name = typeof raw === "string" && raw
      ? raw.replace(/[^A-Za-z0-9._]/g, "_")
      : `glyph${i}`;
    return sid(name);
  });
  const fullName = nameValue(font, "fullName");
  const familyName = nameValue(font, "fontFamily");
  const weight = nameValue(font, "fontSubfamily");
  const postScriptName = nameValue(font, "postScriptName") ??
    (familyName ?? "font").replace(/[^A-Za-z0-9-]/g, "");
  const topDictStrings: [number, number][] = []; // [sid, operator]
  if (fullName) topDictStrings.push([sid(fullName), 2]);
  if (familyName) topDictStrings.push([sid(familyName), 3]);
  if (weight) topDictStrings.push([sid(weight), 4]);

  const encoder = new TextEncoder();
  const nameIndex = cffIndex([encoder.encode(postScriptName)]);
  const stringIndex = cffIndex(strings.map((s) => encoder.encode(s)));
  const globalSubrIndex = cffIndex([]);
  const charStringsIndex = cffIndex(charstrings);
  // Charset format 0: one SID per glyph after .notdef.
  const charset = new Uint8Array(1 + Math.max(0, glyphs.length - 1) * 2);
  const charsetView = new DataView(charset.buffer);
  glyphSids.slice(1).forEach((id, i) => {
    charsetView.setUint16(1 + i * 2, id, false);
  });
  // Private DICT: defaultWidthX/nominalWidthX default to 0,
  // which is what the charstring widths assume; empty is valid.
  const privateDict = new Uint8Array(0);

  const header = new Uint8Array([1, 0, 4, 2]); // CFF 1.0, hdrSize 4, offSize 2
  // Top DICT INDEX size is fixed once the string SIDs are
  // known (offsets use the 5-byte form), so layout is direct.
  const topDictSize = (() => {
    const probe: number[] = [];
    for (const [id, op] of topDictStrings) {
      dictNumber(id, probe);
      probe.push(op);
    }
    if (bounds) {
      for (const value of bounds) dictNumber(Math.round(value), probe);
      probe.push(5); // FontBBox
    }
    dictInt32(0, probe);
    probe.push(15); // charset
    dictInt32(0, probe);
    probe.push(16); // Encoding: 0 = StandardEncoding
    dictInt32(0, probe);
    probe.push(17); // CharStrings
    dictInt32(0, probe);
    dictInt32(0, probe);
    probe.push(18); // Private
    return probe.length;
  })();
  const topDictIndexSize = cffIndex([new Uint8Array(topDictSize)]).length;
  const charsetOffset = header.length + nameIndex.length + topDictIndexSize +
    stringIndex.length + globalSubrIndex.length;
  const charStringsOffset = charsetOffset + charset.length;
  const privateOffset = charStringsOffset + charStringsIndex.length;

  const topDict: number[] = [];
  for (const [id, op] of topDictStrings) {
    dictNumber(id, topDict);
    topDict.push(op);
  }
  if (bounds) {
    for (const value of bounds) dictNumber(Math.round(value), topDict);
    topDict.push(5);
  }
  dictInt32(charsetOffset, topDict);
  topDict.push(15);
  dictInt32(0, topDict);
  topDict.push(16);
  dictInt32(charStringsOffset, topDict);
  topDict.push(17);
  dictInt32(privateDict.length, topDict);
  dictInt32(privateOffset, topDict);
  topDict.push(18);

  const parts = [
    header,
    nameIndex,
    cffIndex([new Uint8Array(topDict)]),
    stringIndex,
    globalSubrIndex,
    charset,
    charStringsIndex,
    privateDict,
  ];
  const cff = new Uint8Array(
    parts.reduce((sum, part) => sum + part.length, 0),
  );
  let pos = 0;
  for (const part of parts) {
    cff.set(part, pos);
    pos += part.length;
  }
  return { cff, bounds };
}

// How many written glyphs share each source outline, keyed by
// source glyph id (clones share their source's path). Counted
// without touching glyph.path: reading it here would decode
// every outline before encoding any of them.
function outlineUses(glyphs: FontGlyph[]): Map<number | FontGlyph, number> {
  const uses = new Map<number | FontGlyph, number>();
  for (const glyph of glyphs) {
    const key = glyph.sourceGlyphIndex ?? glyph;
    uses.set(key, (uses.get(key) ?? 0) + 1);
  }
  return uses;
}

// Evict one glyph's outline caches after encoding it, under
// the composite rules (see compositeComponentGlyphs). Clones
// share the source glyph's path object, so commands are
// cleared only after the last glyph using that outline.
function evictAfterEncode(
  glyph: FontGlyph,
  pathUses: Map<number | FontGlyph, number>,
  components: Set<number> | null,
  extra: SfntExtra,
): void {
  const key = glyph.sourceGlyphIndex ?? glyph;
  const uses = (pathUses.get(key) ?? 1) - 1;
  pathUses.set(key, uses);
  if (uses > 0) return;
  if (glyph.path) glyph.path.commands = [];
  const source = glyph.sourceGlyphIndex ?? glyph.index;
  if (
    extra.variationBaked ||
    (components && source !== undefined && !components.has(source))
  ) {
    // A clone's points live on its source glyph.
    const target = extra.deferredSources?.get(glyph) ?? glyph;
    for (const g of [glyph, target]) {
      g.points = undefined;
      g.endPointIndices = undefined;
      g.components = undefined;
      g.instructions = undefined;
    }
  }
}

// Glyph ids referenced as composite components in the source
// glyf table, or null when that cannot be proven (CFF/WOFF
// bytes, malformed records). Building a composite glyph reads
// its components' points and silently drops a component whose
// points are gone, so points may only be evicted for glyphs
// outside this set (same rule as @marmooo/ttf2svg's release
// eviction).
function compositeComponentGlyphs(
  buf: Uint8Array | undefined,
): Set<number> | null {
  if (!buf || buf.length < 12) return null;
  const magic = String.fromCharCode(...buf.subarray(0, 4));
  if (magic === "OTTO" || magic === "wOFF" || magic === "wOF2") return null;
  try {
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const u16 = (o: number) => view.getUint16(o, false);
    const i16 = (o: number) => view.getInt16(o, false);
    const head = extractTable(buf, "head");
    const maxp = extractTable(buf, "maxp");
    const loca = extractTable(buf, "loca");
    const glyf = extractTable(buf, "glyf");
    if (!head || !maxp || !loca || !glyf) return null;
    const numGlyphs = new DataView(
      maxp.buffer,
      maxp.byteOffset,
      maxp.byteLength,
    ).getUint16(4, false);
    const longLoca = new DataView(
      head.buffer,
      head.byteOffset,
      head.byteLength,
    ).getInt16(50, false) !== 0;
    const locaView = new DataView(
      loca.buffer,
      loca.byteOffset,
      loca.byteLength,
    );
    const locaAt = (index: number) =>
      longLoca
        ? locaView.getUint32(index * 4, false)
        : locaView.getUint16(index * 2, false) * 2;
    if (loca.length < (numGlyphs + 1) * (longLoca ? 4 : 2)) return null;
    // Table offsets in the source buffer, for glyf records.
    const glyfOffset = glyf.byteOffset - buf.byteOffset;
    const referenced = new Set<number>();
    for (let index = 0; index < numGlyphs; index++) {
      const start = locaAt(index);
      const end = locaAt(index + 1);
      if (start === end) continue; // empty glyph
      if (start > end || end > glyf.length || end - start < 10) return null;
      const glyphOffset = glyfOffset + start;
      if (i16(glyphOffset) >= 0) continue; // simple glyph
      let offset = glyphOffset + 10;
      const glyphEnd = glyfOffset + end;
      let flags: number;
      do {
        if (offset + 4 > glyphEnd) return null;
        flags = u16(offset);
        const componentIndex = u16(offset + 2);
        if (componentIndex >= numGlyphs) return null;
        referenced.add(componentIndex);
        offset += 4;
        offset += flags & 0x0001 ? 4 : 2; // ARG_1_AND_2_ARE_WORDS
        if (flags & 0x0008) offset += 2; // WE_HAVE_A_SCALE
        else if (flags & 0x0040) offset += 4; // WE_HAVE_AN_X_AND_Y_SCALE
        else if (flags & 0x0080) offset += 8; // WE_HAVE_A_TWO_BY_TWO
      } while (flags & 0x0020); // MORE_COMPONENTS
    }
    return referenced;
  } catch {
    return null;
  }
}

// --- Verbatim glyf records ------------------------------------
//
// A glyf source converted to a glyf format need not decode
// outlines at all: records are copied, composite component
// ids remapped to the subset, and hinting instructions
// stripped (fpgm/prep/cvt are not carried over, as in the
// outline path). This is exact (no rounding) and avoids the
// points/commands objects that dominate large-font time and
// memory. Records are validated structurally first; anything
// malformed falls back to outline encoding for the whole
// font, preserving its error behaviour on crafted input.

interface GlyfRecord {
  start: number; // offset in the glyf table
  length: number; // data length, excluding loca padding
  bounds?: [number, number, number, number];
  points: number; // simple glyph points (0 for composite/empty)
  contours: number;
  components: { gid: number; offset: number; flags: number }[];
  instructionOffset: number; // in-record, -1 when none
  instructionLength: number;
  compositePoints: number;
  compositeContours: number;
  componentDepth: number;
}

interface GlyfPlan {
  glyf: Uint8Array;
  records: Map<number, GlyfRecord>;
  // Component glyph ids not already selected, in discovery
  // order; they join the subset as extra glyphs.
  componentIds: number[];
}

function planVerbatimGlyf(
  buffer: Uint8Array,
  roots: number[],
): GlyfPlan | null {
  const magic = String.fromCharCode(...buffer.subarray(0, 4));
  if (magic === "OTTO" || magic === "wOFF" || magic === "wOF2") return null;
  const head = extractTable(buffer, "head");
  const maxp = extractTable(buffer, "maxp");
  const loca = extractTable(buffer, "loca");
  const glyf = extractTable(buffer, "glyf");
  if (
    !head || head.length < 54 || !maxp || maxp.length < 6 || !loca ||
    !glyf
  ) {
    return null;
  }
  const numGlyphs = new DataView(maxp.buffer, maxp.byteOffset, maxp.byteLength)
    .getUint16(4, false);
  if (numGlyphs === 0) return null;
  const longLoca = new DataView(head.buffer, head.byteOffset, head.byteLength)
    .getInt16(50, false) !== 0;
  if (loca.length < (numGlyphs + 1) * (longLoca ? 4 : 2)) return null;
  const locaView = new DataView(loca.buffer, loca.byteOffset, loca.byteLength);
  const offsets = new Uint32Array(numGlyphs + 1);
  for (let i = 0; i <= numGlyphs; i++) {
    offsets[i] = longLoca
      ? locaView.getUint32(i * 4, false)
      : locaView.getUint16(i * 2, false) * 2;
    if (offsets[i] > glyf.length) return null;
    if (i > 0 && offsets[i] < offsets[i - 1]) return null;
  }
  const view = new DataView(glyf.buffer, glyf.byteOffset, glyf.byteLength);
  const records = new Map<number, GlyfRecord>();
  const visiting = new Set<number>();

  const parseRecord = (gid: number): GlyfRecord | null => {
    const cached = records.get(gid);
    if (cached) return cached;
    if (gid < 0 || gid >= numGlyphs || visiting.has(gid)) return null;
    const start = offsets[gid];
    const span = offsets[gid + 1] - start;
    const empty: GlyfRecord = {
      start,
      length: 0,
      points: 0,
      contours: 0,
      components: [],
      instructionOffset: -1,
      instructionLength: 0,
      compositePoints: 0,
      compositeContours: 0,
      componentDepth: 0,
    };
    if (span === 0) {
      records.set(gid, empty);
      return empty;
    }
    if (span < 10) return null;
    const numContours = view.getInt16(start, false);
    const bounds: [number, number, number, number] = [
      view.getInt16(start + 2, false),
      view.getInt16(start + 4, false),
      view.getInt16(start + 6, false),
      view.getInt16(start + 8, false),
    ];
    if (bounds[0] > bounds[2] || bounds[1] > bounds[3]) return null;
    const record: GlyfRecord = { ...empty, bounds };
    visiting.add(gid);
    try {
      if (numContours > 0) {
        // Simple glyph: end points, instructions, flag/point
        // data. The flag scan validates the exact data length
        // without building point objects.
        const endPtsOffset = start + 10;
        if (10 + numContours * 2 + 2 > span) return null;
        let points = 0;
        for (let i = 0; i < numContours; i++) {
          const end = view.getUint16(endPtsOffset + i * 2, false) + 1;
          if (end <= points) return null;
          points = end;
        }
        const instructionOffset = 10 + numContours * 2;
        const instructionLength = view.getUint16(
          start + instructionOffset,
          false,
        );
        let pos = instructionOffset + 2 + instructionLength;
        if (pos > span) return null;
        let remaining = points;
        let xBytes = 0;
        let yBytes = 0;
        while (remaining > 0) {
          if (pos >= span) return null;
          const flag = glyf[start + pos++];
          if (flag & 0x80) return null; // reserved bit (0x40 is overlap)
          let repeat = 1;
          if (flag & 0x08) {
            if (pos >= span) return null;
            repeat += glyf[start + pos++];
          }
          if (repeat > remaining) return null;
          remaining -= repeat;
          if (flag & 0x02) xBytes += repeat;
          else if (!(flag & 0x10)) xBytes += repeat * 2;
          if (flag & 0x04) yBytes += repeat;
          else if (!(flag & 0x20)) yBytes += repeat * 2;
        }
        pos += xBytes + yBytes;
        if (pos > span || span - pos >= 4) return null;
        record.length = pos;
        record.points = points;
        record.contours = numContours;
        if (instructionLength > 0) {
          record.instructionOffset = instructionOffset;
          record.instructionLength = instructionLength;
        }
      } else if (numContours === -1) {
        let pos = 10;
        let hasInstructions = false;
        for (;;) {
          if (pos + 4 > span) return null;
          const flags = view.getUint16(start + pos, false);
          const componentGid = view.getUint16(start + pos + 2, false);
          if (flags & ~0x1fef) return null; // reserved bits
          if (componentGid >= numGlyphs) return null;
          record.components.push({ gid: componentGid, offset: pos, flags });
          if (flags & 0x0100) hasInstructions = true;
          pos += 4 + (flags & 0x0001 ? 4 : 2);
          if (flags & 0x0008) pos += 2;
          else if (flags & 0x0040) pos += 4;
          else if (flags & 0x0080) pos += 8;
          if (pos > span) return null;
          if (!(flags & 0x0020)) break;
        }
        if (hasInstructions) {
          if (pos + 2 > span) return null;
          const instructionLength = view.getUint16(start + pos, false);
          record.instructionOffset = pos;
          record.instructionLength = instructionLength;
          pos += 2 + instructionLength;
          if (pos > span) return null;
        }
        if (span - pos >= 4) return null;
        record.length = pos;
        for (const component of record.components) {
          const sub = parseRecord(component.gid);
          if (!sub) return null;
          record.compositePoints += sub.points + sub.compositePoints;
          record.compositeContours += sub.contours + sub.compositeContours;
          record.componentDepth = Math.max(
            record.componentDepth,
            sub.componentDepth + 1,
          );
        }
        if (
          record.compositePoints > 0xffff ||
          record.compositeContours > 0xffff
        ) {
          return null;
        }
      } else {
        return null;
      }
    } finally {
      visiting.delete(gid);
    }
    records.set(gid, record);
    return record;
  };

  const rootSet = new Set(roots);
  const componentIds: number[] = [];
  const seen = new Set<number>();
  const queue = [...roots];
  while (queue.length > 0) {
    const gid = queue.pop()!;
    if (seen.has(gid)) continue;
    seen.add(gid);
    const record = parseRecord(gid);
    if (!record) return null;
    if (!rootSet.has(gid)) componentIds.push(gid);
    for (const component of record.components) queue.push(component.gid);
  }
  return { glyf, records, componentIds };
}

// Copy one source record for the subset: instructions removed,
// component ids remapped through idMap.
function verbatimGlyphBytes(
  plan: GlyfPlan,
  record: GlyfRecord,
  idMap: Map<number, number>,
): Uint8Array {
  if (record.length === 0) return new Uint8Array(0);
  const source = plan.glyf.subarray(
    record.start,
    record.start + record.length,
  );
  const strip = record.instructionLength > 0;
  if (!strip && record.components.length === 0) {
    // View into the source buffer; the glyf table assembly is
    // the one copy.
    return source;
  }
  const out = new Uint8Array(
    record.length - (strip
      ? record.instructionLength +
        (record.components.length > 0 ? 2 : 0)
      : 0),
  );
  if (strip) {
    out.set(source.subarray(0, record.instructionOffset), 0);
    // Simple glyphs keep a zero instructionLength field;
    // composite instructions are a trailing field, dropped.
    const tail = record.instructionOffset + 2 +
      record.instructionLength;
    const tailOffset = record.components.length > 0
      ? record.instructionOffset
      : record.instructionOffset + 2;
    out.set(source.subarray(tail), tailOffset);
  } else {
    out.set(source, 0);
  }
  const view = new DataView(out.buffer);
  for (const component of record.components) {
    const mapped = idMap.get(component.gid);
    if (mapped === undefined) {
      throw new Error(
        `Composite component glyph ${component.gid} is not in the subset`,
      );
    }
    view.setUint16(component.offset + 2, mapped, false);
    if (strip) {
      view.setUint16(
        component.offset,
        component.flags & ~0x0100,
        false,
      );
    }
  }
  return out;
}

// Encode glyf/loca/maxp/head/post for the subset font,
// evicting each glyph's outline caches as soon as it is
// encoded (see sfntBinary). Clones share the source glyph's
// path object, so commands are cleared only after the last
// glyph using that path has been encoded.
function encodeGlyf(
  font: FontObject,
  extra: SfntExtra,
): {
  glyf: Uint8Array;
  loca: Uint8Array;
  maxp: Uint8Array;
  head: Uint8Array;
  post: Uint8Array;
} {
  const glyphNames = extra.glyphNames;
  const glyphs = glyphsInWriterOrder(font);
  let encoded: EncodedGlyph[];
  if (
    extra.glyfPlan &&
    glyphs.some((glyph) => {
      const source = glyph.sourceGlyphIndex ?? glyph.index;
      return source === undefined || !extra.glyfPlan!.records.has(source);
    })
  ) {
    // A glyph joined after planning (should not happen);
    // outline encoding handles every glyph in the font.
    extra.glyfPlan = undefined;
  }
  if (extra.glyfPlan) {
    const plan = extra.glyfPlan;
    const idMap = new Map<number, number>();
    glyphs.forEach((glyph, i) => {
      const source = glyph.sourceGlyphIndex ?? glyph.index;
      if (source !== undefined && !idMap.has(source)) {
        idMap.set(source, i);
      }
    });
    encoded = glyphs.map((glyph) => {
      const source = glyph.sourceGlyphIndex ?? glyph.index;
      const record = source === undefined
        ? undefined
        : plan.records.get(source);
      if (!record) {
        throw new Error(`No glyf record for glyph ${source}`);
      }
      // hmtx lsb is the source bearing, preserved as-is.
      glyph.leftSideBearing ??= record.bounds?.[0] ?? 0;
      // The writer must not decode outlines we never loaded:
      // it only needs empty commands for its discarded CFF.
      glyph.path = { commands: [] } as unknown as FontGlyph["path"];
      return {
        bytes: verbatimGlyphBytes(plan, record, idMap),
        points: record.points,
        contours: record.contours,
        bounds: record.bounds,
        compositePoints: record.compositePoints,
        compositeContours: record.compositeContours,
        componentElements: record.components.length,
        componentDepth: record.componentDepth,
      };
    });
  } else {
    const components = extra.variationBaked
      ? null
      : compositeComponentGlyphs(extra.sourceBuffer);
    const pathUses = outlineUses(glyphs);
    encoded = glyphs.map((glyph) => {
      extra.prepareGlyph?.(glyph);
      const result = encodeGlyph(glyphContours(glyph));
      // hmtx lsb must match the encoded outline (a baked
      // variation instance shifts xMin; clones may have no lsb).
      if (result.bounds) glyph.leftSideBearing = result.bounds[0];
      else glyph.leftSideBearing ??= 0;
      evictAfterEncode(glyph, pathUses, components, extra);
      return result;
    });
  }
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
  maxpView.setUint16(
    10,
    encoded.reduce((m, g) => Math.max(m, g.compositePoints ?? 0), 0),
    false,
  );
  maxpView.setUint16(
    12,
    encoded.reduce((m, g) => Math.max(m, g.compositeContours ?? 0), 0),
    false,
  );
  // Instructions are stripped in both paths: no twilight zone,
  // storage, function definitions or stack.
  maxpView.setUint16(14, 1, false); // maxZones
  maxpView.setUint16(
    28,
    encoded.reduce((m, g) => Math.max(m, g.componentElements ?? 0), 0),
    false,
  );
  maxpView.setUint16(
    30,
    encoded.reduce((m, g) => Math.max(m, g.componentDepth ?? 0), 0),
    false,
  );
  const head = extra.preserve?.head?.slice() ?? buildHead(font);
  const headView = new DataView(head.buffer, head.byteOffset, head.byteLength);
  headView.setUint16(18, font.unitsPerEm, false);
  let bounds: [number, number, number, number] | undefined;
  for (const glyph of encoded) {
    if (!glyph.bounds) continue;
    if (bounds) {
      bounds[0] = Math.min(bounds[0], glyph.bounds[0]);
      bounds[1] = Math.min(bounds[1], glyph.bounds[1]);
      bounds[2] = Math.max(bounds[2], glyph.bounds[2]);
      bounds[3] = Math.max(bounds[3], glyph.bounds[3]);
    } else bounds = [...glyph.bounds];
  }
  if (bounds) {
    headView.setInt16(36, bounds[0], false);
    headView.setInt16(38, bounds[1], false);
    headView.setInt16(40, bounds[2], false);
    headView.setInt16(42, bounds[3], false);
  }
  headView.setInt16(50, 1, false); // indexToLocFormat: long
  headView.setInt16(52, 0, false); // glyphDataFormat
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
  if (extra.preserve?.postHeader) {
    post.set(extra.preserve.postHeader.subarray(4, 32), 4);
  }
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
    // font (colorGlyphs); ttf2svg alone would ignore it. A
    // COLRv1-only font has no v0 base records, so check the
    // tables, not the records.
    if (
      opts.palette !== undefined && !opts.removeColor &&
      !font.tables.colr && !font.tables.cpal &&
      !(buffer && extractTable(buffer, "COLR"))
    ) {
      throw new Error("palette option requires a COLR font");
    }
    // Direct ttf2svg rendering keeps IVD sequences and COLR
    // color, which a rebuilt subset font would lose. With raw
    // bytes available, render through the bytes API: it evicts
    // each glyph's outline caches after use, so a full large
    // font does not retain every glyph's points + commands
    // (the font-object API cannot, the caller's font must stay
    // reusable). This parses a second internal font; the first
    // parse never loads outlines on this path.
    const renderSvg = (renderOptions: Options): string => {
      if (!buffer) return font2svgFont(font, { ...renderOptions, buffer });
      let out = "";
      for (const chunk of ttf2svgFontChunks(buffer, renderOptions)) {
        out += chunk;
      }
      return out;
    };
    let svg = renderSvg(opts);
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
        const extra = renderSvg({
          text: [...components].join(""),
          removeIvd: true,
          removeColor: opts.removeColor,
          palette: opts.palette,
          variation: opts.variation,
          removeNotdef: true,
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
