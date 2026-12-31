import { getLigatureMap } from "./ligature.js";
import { compress, decompress } from "wawoff2";
import opentype from "opentype.js";
const { Font, Glyph, parse } = opentype;
import {
  collectIvdEntries,
  filterGlyphs,
  font2svgFont,
  parseVariation,
  ttf2svgFont,
} from "@marmooo/ttf2svg";
import svg2ttf from "svg2ttf";
import ttf2eot from "ttf2eot";
import ttf2woff from "ttf2woff";
// import ttf2woff2 from "npm:ttf2woff2@5.0.0";
// import * as fonteditor from "npm:fonteditor-core@2.3.3"; // glyph names are lost

export { getLigatureMap };

export function isOTF(uint8Array) {
  return uint8Array[0] === 0x4F &&
    uint8Array[1] === 0x54 &&
    uint8Array[2] === 0x54 &&
    uint8Array[3] === 0x4F;
}

export function isTTF(uint8Array) {
  return uint8Array[0] === 0x00 &&
    uint8Array[1] === 0x01 &&
    uint8Array[2] === 0x00 &&
    uint8Array[3] === 0x00;
}

export function isEOT(uint8Array) {
  return uint8Array[34] === 0x4C && uint8Array[35] === 0x50;
}

export function isSVG(object) {
  return typeof object === "string";
}

export function isWOFF(uint8Array) {
  return uint8Array[0] === 0x77 &&
    uint8Array[1] === 0x4F &&
    uint8Array[2] === 0x46 &&
    uint8Array[3] === 0x46;
}

export function isWOFF2(uint8Array) {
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
export function otf2ttf(otf, options = {}) {
  const opts = normalizeOptions(options, ".ttf");
  // SVG intermediate: IVD and COLR color do not survive svg2ttf.
  const svg = ttf2svgFont(new Uint8Array(otf), {
    ...opts,
    removeColor: true,
  }).replace(
    /<glyph ([^>]*?)\/>/g,
    (match, attrs) =>
      attrs.includes(" d=") ? match : `<glyph ${attrs} d="M0 0Z"/>`,
  );
  return svg2ttf(svg).buffer;
}

// // TODO: not work
// export function eot2ttf(eot) {
//   const ttfObj = fonteditor.default.eot2ttf(eot.buffer);
//   const ttfBuffer = new fonteditor.default.TTFWriter().write(ttfObj);
//   return new Uint8Array(ttfBuffer);
// }

export async function getFont(fontContent) {
  if (isSVG(fontContent)) {
    const ttf = svg2ttf(fontContent);
    return parse(ttf.buffer.buffer);
  } else if (isWOFF2(fontContent)) {
    const data = await decompress(fontContent);
    return parse(Uint8Array.from(data).buffer);
  } else if (isEOT(fontContent)) {
    // const ttf = eot2ttf(fontContent);
    // return parse(ttf.buffer);
    throw new Error(".eot format input is not supported.");
  } else {
    // Node Buffers are views into a pool; parse needs the exact
    // bytes, not the whole backing buffer.
    return parse(
      fontContent.buffer.slice(
        fontContent.byteOffset,
        fontContent.byteOffset + fontContent.byteLength,
      ),
    );
  }
}

// Raw sfnt bytes are needed for cmap format 14 (IVD) and COLRv1
// parsing in ttf2svg. WOFF tables are compressed, so only
// TTF/OTF input (and WOFF2 after decompression) provides them;
// WOFF input still gets COLRv0 via opentype.js, but no IVD.
async function getFontAndBuffer(fontContent) {
  if (isWOFF2(fontContent)) {
    const data = Uint8Array.from(await decompress(fontContent));
    return {
      font: parse(
        data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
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
function svgWithGlyphNames(font, svg) {
  const names = new Map();
  for (const glyph of Object.values(font.glyphs.glyphs)) {
    if (glyph.unicode != null && typeof glyph.name === "string" && glyph.name) {
      names.set(String.fromCodePoint(glyph.unicode), glyph.name);
    }
  }
  const ligatureNames = new Set();
  const ligatureUnicodes = new Set();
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
  const escapeAttr = (value) =>
    value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  return svg.replace(
    /<glyph unicode="([^"]*)"/g,
    (match, unicode) => {
      const decoded = unicode
        .replaceAll("&quot;", '"')
        .replaceAll("&amp;", "&")
        .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));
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
    (match, attrs) => {
      if (attrs.includes("horiz-adv-x=")) return match;
      // Only ligature glyphs and their unicode twins: giving every
      // glyph a width would also merge distinct empty glyphs.
      const name = attrs.match(/glyph-name="([^"]*)"/)?.[1];
      const unicode = attrs.match(/unicode="([^"]*)"/)?.[1];
      const decoded = unicode
        ?.replaceAll("&quot;", '"')
        .replaceAll("&amp;", "&")
        .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));
      return ligatureNames.has(name) || ligatureNames.has(unicode) ||
          ligatureUnicodes.has(decoded)
        ? `<glyph ${attrs} horiz-adv-x="${font.unitsPerEm}"/>`
        : match;
    },
  );
}

async function convertFormat(font, format, ivd = []) {
  let binary = new Uint8Array(font.toArrayBuffer());
  // cmap14 injection works on the written sfnt; the CFF -> TTF
  // route below rebuilds via SVG, where glyph ids change.
  if (ivd.length > 0 && !(format === ".ttf" && isOTF(binary))) {
    binary = injectCmap14(binary, ivd);
  }

  // CFF (OTF) outlines cannot be stored in a .ttf file with correct magic bytes.
  // Fall back to svg2ttf via SVG font as an intermediate to perform
  // cubic-to-quadratic conversion (CFF -> glyf),
  // producing a proper glyf-based TTF. All other formats accept CFF as-is since
  // ttf2woff, ttf2eot, and wawoff2 do not inspect the outline type.
  if (format === ".ttf" && isOTF(binary)) {
    if (ivd.length > 0) {
      console.warn(
        "fontconv: IVD (cmap format 14) is lost in CFF -> TTF conversion via SVG; use .otf/.woff/.woff2 to keep it",
      );
    }
    // Color fragments are nested paths svg2ttf cannot read;
    // the intermediate SVG must be plain outlines.
    const svg = svgWithGlyphNames(
      font,
      font2svgFont(font, { removeColor: true }),
    ).replace(
      /<glyph ([^>]*?)\/>/g,
      (match, attrs) =>
        attrs.includes(" d=") ? match : `<glyph ${attrs} d="M0 0Z"/>`,
    );
    return svg2ttf(svg).buffer;
  }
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

export function getNameMap(font) {
  const map = {};
  for (const glyph of Object.values(font.glyphs.glyphs)) {
    map[glyph.name] = glyph.index;
  }
  return map;
}

// opentype.js 2.0: names are grouped by platform, then field, then language.
function nameValue(font, field) {
  for (const platform of Object.values(font.names ?? {})) {
    const value = platform?.[field];
    if (value) return value.en ?? Object.values(value)[0];
  }
  return undefined;
}

function createTemporaryFont(font, glyphs, options = {}) {
  const notdefGlyph = font.glyphs.get(0);
  notdefGlyph.name = ".notdef";

  // avoid the warning caused by opentype.js below
  // Undefined CHARARRAY encountered and treated as an empty string.
  glyphs.forEach((glyph) => {
    if (!glyph.name) glyph.name = "";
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

function createLigaturesFont(font, glyphs, options = {}, variantGlyphs = []) {
  const ligatureMap = getLigatureMap(font, "by");
  // SVG fonts duplicate a ligature glyph next to its unicode glyph;
  // match those by glyph name when the index does not line up.
  const ligatureByName = {};
  for (const ligature of Object.values(ligatureMap)) {
    const target = font.glyphs.get(ligature.by);
    if (target?.name) ligatureByName[target.name] = ligature;
  }
  const ligatureFor = (glyph) =>
    ligatureMap[glyph.index] ??
      (glyph.name ? ligatureByName[glyph.name] : undefined);
  const charSet = new Set();
  for (const glyph of glyphs) {
    const ligature = ligatureFor(glyph);
    if (ligature) {
      Array.from(ligature.name).forEach((char) => {
        charSet.add(char);
      });
    }
  }
  glyphs.forEach((glyph) => {
    const char = glyph.unicode == null
      ? ""
      : String.fromCodePoint(glyph.unicode);
    if (charSet.has(char)) charSet.delete(char);
  });

  const ligatureGlyphs = [];
  charSet.forEach((char) => {
    const unicode = char.codePointAt(0);
    const glyphIndex = font.encoding.cmap.glyphIndexMap[unicode];
    const glyph = font.glyphs.get(glyphIndex);
    ligatureGlyphs.push(glyph);
  });
  const newGlyphs = [...ligatureGlyphs, ...glyphs, ...variantGlyphs];
  const tmpFont = createTemporaryFont(font, newGlyphs, options);

  const charMap = {};
  newGlyphs.forEach((glyph, index) => {
    const char = glyph.unicode == null
      ? ""
      : String.fromCodePoint(glyph.unicode);
    charMap[char] = index + 1;
  });
  glyphs.forEach((glyph, i) => {
    const ligature = ligatureFor(glyph);
    if (ligature) {
      const sub = Array.from(ligature.name)
        .map((char) => charMap[char]);
      const by = ligatureGlyphs.length + i + 1;
      tmpFont.substitution.addLigature("liga", { sub, by });
      glyph.name = ligature.name;
    }
  });

  const otf = tmpFont.toArrayBuffer();
  const newFont = parse(otf);
  return newFont;
}

// Returns { font, glyphOrder }: glyphOrder[i] is the glyph at
// glyph id i + 1 in the written font (0 is .notdef), so IVD
// variant glyphs can be mapped to their new ids for cmap14.
function createFont(font, glyphs, options, variantGlyphs = []) {
  if (options.removeLigatures) {
    const glyphOrder = [...glyphs, ...variantGlyphs];
    return {
      font: createTemporaryFont(font, glyphOrder, options),
      glyphOrder,
    };
  }
  const ligatureFont = createLigaturesFont(
    font,
    glyphs,
    options,
    variantGlyphs,
  );
  // createLigaturesFont prepends ligature component glyphs; the
  // count is recoverable from the glyph total.
  const total = Object.keys(ligatureFont.glyphs.glyphs).length;
  const prepended = total - 1 - glyphs.length - variantGlyphs.length;
  return { font: ligatureFont, glyphOrder: null, prepended };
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
//   COLR color cannot be written by opentype.js/svg2ttf, so
//   color glyphs become plain outlines (removeColor is the
//   explicit form; palette throws instead of silently doing
//   nothing). removeNotdef cannot apply: glyph 0 must exist.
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
];

function normalizeOptions(options, format) {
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
  if (opts.palette !== undefined && format !== ".svg") {
    throw new Error(
      `Option "palette" only applies to .svg output; COLR color cannot be written to ${format}`,
    );
  }
  return opts;
}

// Select the variation instance on the parsed font (same rules
// as ttf2svg: unknown axis / non-variable font throw, values
// clamp, unspecified axes reset to defaults).
function applyVariation(font, options) {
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
  const full = {};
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
function bakeVariation(font, glyph, options) {
  if (!options.variation || !font.variation) return;
  glyph.path; // ensure points are loaded for gvar interpolation
  const varied = font.variation.getTransform(glyph, font.variation.get());
  glyph.path = varied.path;
  glyph.advanceWidth = varied.advanceWidth;
}

// IVD entries whose base glyph is selected, with cloned variant
// glyphs (unicode cleared so the writer cmap keeps mapping the
// base codepoint to the base glyph).
function ivdVariantGlyphs(font, buffer, glyphs, options) {
  if (!buffer || options.removeIvd) return { entries: [], variantGlyphs: [] };
  let all;
  try {
    all = collectIvdEntries(buffer);
  } catch {
    return { entries: [], variantGlyphs: [] };
  }
  const selected = new Set(
    glyphs.map((glyph) => glyph.unicode).filter((cp) => cp != null),
  );
  const entries = all.filter((entry) => selected.has(entry.base));
  const variantGlyphs = [];
  const indexByGlyphID = new Map();
  for (const entry of entries) {
    if (!indexByGlyphID.has(entry.glyphID)) {
      const source = font.glyphs.get(entry.glyphID);
      bakeVariation(font, source, options);
      indexByGlyphID.set(entry.glyphID, variantGlyphs.length);
      variantGlyphs.push(
        new Glyph({
          name: typeof source.name === "string" ? source.name : "",
          advanceWidth: source.advanceWidth,
          path: source.path,
        }),
      );
    }
    entry.variantIndex = indexByGlyphID.get(entry.glyphID);
  }
  return { entries, variantGlyphs };
}

function checksum(bytes) {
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

// Append a cmap format 14 subtable mapping IVD sequences to the
// variant glyph ids in the written font. entries: [{base, vs, gid}]
function injectCmap14(binary, entries) {
  const view = new DataView(
    binary.buffer,
    binary.byteOffset,
    binary.byteLength,
  );
  const u16 = (o) => view.getUint16(o, false);
  const u32 = (o) => view.getUint32(o, false);
  const numTables = u16(4);
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const o = 12 + i * 16;
    const tag = String.fromCharCode(
      binary[o],
      binary[o + 1],
      binary[o + 2],
      binary[o + 3],
    );
    tables.push({ tag, offset: u32(o + 8), length: u32(o + 12) });
  }
  const cmap = tables.find((table) => table.tag === "cmap");
  if (!cmap) return binary;
  // Existing subtables, copied verbatim.
  const subCount = u16(cmap.offset + 2);
  const subs = [];
  for (let i = 0; i < subCount; i++) {
    const o = cmap.offset + 4 + i * 8;
    const subOffset = cmap.offset + u32(o + 4);
    const format = u16(subOffset);
    const length = format === 14
      ? u32(subOffset + 4)
      : u16(subOffset + 2) || cmap.offset + cmap.length - subOffset;
    subs.push({
      platform: u16(o),
      encoding: u16(o + 2),
      bytes: binary.slice(subOffset, subOffset + length),
    });
  }
  if (subs.some((sub) => sub.platform === 0 && sub.encoding === 5)) {
    return binary; // already has format 14
  }
  // Build format 14: group by variation selector.
  const byVs = new Map();
  for (const entry of entries) {
    if (!byVs.has(entry.vs)) byVs.set(entry.vs, []);
    byVs.get(entry.vs).push(entry);
  }
  const vsList = [...byVs.keys()].sort((a, b) => a - b);
  let fmt14Length = 10 + vsList.length * 11;
  for (const vs of vsList) fmt14Length += 4 + byVs.get(vs).length * 5;
  const fmt14 = new Uint8Array(fmt14Length);
  const fv = new DataView(fmt14.buffer);
  const u24 = (o, v) => {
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
    const list = byVs.get(vs).sort((a, b) => a.base - b.base);
    u24(recordOffset, vs);
    fv.setUint32(recordOffset + 3, 0, false); // no default UVS table
    fv.setUint32(recordOffset + 7, dataOffset, false);
    fv.setUint32(dataOffset, list.length, false);
    list.forEach((entry, i) => {
      u24(dataOffset + 4 + i * 5, entry.base);
      fv.setUint16(dataOffset + 7 + i * 5, entry.gid, false);
    });
    recordOffset += 11;
    dataOffset += 4 + list.length * 5;
  }
  subs.push({ platform: 0, encoding: 5, bytes: fmt14 });
  // New cmap table.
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
  // Rebuild the sfnt with the new cmap.
  const align4 = (n) => (n + 3) & ~3;
  let total = 12 + tables.length * 16;
  for (const table of tables) {
    total += align4(table.tag === "cmap" ? newCmap.length : table.length);
  }
  const out = new Uint8Array(total);
  const ov = new DataView(out.buffer);
  out.set(binary.subarray(0, 4), 0);
  ov.setUint16(4, numTables, false);
  const pow2 = 2 ** Math.floor(Math.log2(numTables));
  ov.setUint16(6, pow2 * 16, false);
  ov.setUint16(8, Math.log2(pow2), false);
  ov.setUint16(10, numTables * 16 - pow2 * 16, false);
  let pos = 12 + tables.length * 16;
  tables.forEach((table, i) => {
    const bytes = table.tag === "cmap"
      ? newCmap
      : binary.slice(table.offset, table.offset + table.length);
    if (table.tag === "head") {
      // checkSumAdjustment is zeroed for checksum computation.
      new DataView(bytes.buffer, bytes.byteOffset).setUint32(8, 0, false);
    }
    const o = 12 + i * 16;
    for (let j = 0; j < 4; j++) out[o + j] = table.tag.charCodeAt(j);
    ov.setUint32(o + 4, checksum(bytes), false);
    ov.setUint32(o + 8, pos, false);
    ov.setUint32(o + 12, bytes.length, false);
    out.set(bytes, pos);
    if (table.tag === "head") table.headPos = pos;
    pos += align4(bytes.length);
  });
  const head = tables.find((table) => table.tag === "head");
  if (head?.headPos !== undefined) {
    ov.setUint32(head.headPos + 8, (0xB1B0AFBA - checksum(out)) >>> 0, false);
  }
  return out;
}

export async function convert(fontContent, format, options = {}) {
  const opts = normalizeOptions(options, format);
  const { font, buffer } = await getFontAndBuffer(fontContent);
  applyVariation(font, opts);
  if (format === ".svg") {
    // Direct ttf2svg rendering keeps IVD sequences and COLR
    // color, which a rebuilt subset font would lose.
    let svg = font2svgFont(font, { ...opts, buffer });
    if (!opts.removeLigatures) {
      // Ligature glyphs need their component characters in the
      // SVG font or svg2ttf cannot rebuild the ligature.
      const glyphs = filterGlyphs(font, opts);
      const ligatureMap = getLigatureMap(font, "by");
      const components = new Set();
      for (const glyph of glyphs) {
        const ligature = ligatureMap[glyph.index];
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
        const lines = extra.split("\n").filter((line) => {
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
  const glyphs = filterGlyphs(font, opts);
  if (glyphs.length < 1) {
    throw new Error(
      `No glyphs found for the given options: ${JSON.stringify(options)}`,
    );
  }
  if (font.tables.colr && !opts.removeColor) {
    console.warn(
      `fontconv: COLR color is lost in ${format} output (plain outlines); use .svg to keep color or removeColor to silence`,
    );
  }
  const { entries, variantGlyphs } = ivdVariantGlyphs(
    font,
    buffer,
    glyphs,
    opts,
  );
  const { font: tempFont, glyphOrder, prepended } = createFont(
    font,
    glyphs,
    opts,
    variantGlyphs,
  );
  const variantBase = glyphOrder
    ? 1 + glyphs.length
    : 1 + prepended + glyphs.length;
  const ivd = entries.map((entry) => ({
    base: entry.base,
    vs: entry.vs,
    gid: variantBase + entry.variantIndex,
  }));
  return await convertFormat(tempFont, format, ivd);
}
