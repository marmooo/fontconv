import { getLigatureMap } from "./ligature.js";
import { compress, decompress } from "wawoff2";
import opentype from "opentype.js";
const { Font, parse } = opentype;
import { filterGlyphs, font2svgFont, ttf2svgFont } from "@marmooo/ttf2svg";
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
export function otf2ttf(otf) {
  const svg = ttf2svgFont(new Uint8Array(otf));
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
    return parse(fontContent.buffer);
  }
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
      return ligatureNames.has(name) || ligatureNames.has(unicode)
        ? `<glyph ${attrs} horiz-adv-x="${font.unitsPerEm}"/>`
        : match;
    },
  );
}

async function convertFormat(font, format) {
  if (format === ".svg") return svgWithGlyphNames(font, font2svgFont(font));
  const binary = new Uint8Array(font.toArrayBuffer());

  // CFF (OTF) outlines cannot be stored in a .ttf file with correct magic bytes.
  // Fall back to svg2ttf via SVG font as an intermediate to perform
  // cubic-to-quadratic conversion (CFF -> glyf),
  // producing a proper glyf-based TTF. All other formats accept CFF as-is since
  // ttf2woff, ttf2eot, and wawoff2 do not inspect the outline type.
  if (format === ".ttf" && isOTF(binary)) {
    return svg2ttf(svgWithGlyphNames(font, font2svgFont(font))).buffer;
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

function createTemporaryFont(font, glyphs) {
  const notdefGlyph = font.glyphs.get(0);
  notdefGlyph.name = ".notdef";

  // avoid the warning caused by opentype.js below
  // Undefined CHARARRAY encountered and treated as an empty string.
  glyphs.forEach((glyph) => {
    if (!glyph.name) glyph.name = "";
  });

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

function createLigaturesFont(font, glyphs) {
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
  const newGlyphs = [...ligatureGlyphs, ...glyphs];
  const tmpFont = createTemporaryFont(font, newGlyphs);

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

function createFont(font, glyphs, options) {
  if (options.removeLigatures) {
    return createTemporaryFont(font, glyphs);
  } else {
    return createLigaturesFont(font, glyphs);
  }
}

export async function convert(fontContent, format, options = {}) {
  const font = await getFont(fontContent);
  const glyphs = filterGlyphs(font, options);
  if (glyphs.length < 1) {
    throw new Error(
      `No glyphs found for the given options: ${JSON.stringify(options)}`,
    );
  }
  const tempFont = createFont(font, glyphs, options);
  return await convertFormat(tempFont, format);
}
