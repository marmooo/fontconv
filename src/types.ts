// fontconv option and font object types. The base Font/Glyph/
// Options shapes come from @marmooo/ttf2svg (which declares the
// opentype.js 2.0 objects locally, since @types/opentype.js is
// still 1.3.x); fontconv needs a few more fields the writer
// side uses, declared here as extensions.

import type { Font, Glyph, Options as Ttf2svgOptions } from "@marmooo/ttf2svg";

export type { Font, Glyph, VariationCoords } from "@marmooo/ttf2svg";

// ttf2svg options apply per output format (see README table);
// the single-glyph SVG ones (viewBox/metrics/width/height/
// glyphHeight/translateY) throw instead of being ignored.
export interface Options extends Omit<Ttf2svgOptions, "buffer"> {
  // Historical fontconv spelling of removeNotdef.
  removeNotDef?: boolean;
}

export type FontContent = Uint8Array | string;

export type PathCommand =
  | { type: "M" | "L"; x: number; y: number }
  | { type: "Q"; x1: number; y1: number; x: number; y: number }
  | {
    type: "C";
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    x: number;
    y: number;
  }
  | { type: "Z" };

export interface FontGlyph extends Glyph {
  path: Glyph["path"] & { commands?: PathCommand[] };
  // Source glyph id, remembered before opentype.js Font
  // construction reassigns index to the subset position; COLR /
  // cmap14 injection remaps through it.
  sourceGlyphIndex?: number;
  // Variation coords key already baked into path/advanceWidth.
  variationBaked?: string;
  leftSideBearing?: number;
}

// Parsed metadata tables (opentype.js shapes), used to rebuild
// OS/2/head/hhea/post when the raw sfnt bytes are unavailable
// (WOFF input) instead of accepting the writer's defaults.
export interface Os2Table {
  version: number;
  xAvgCharWidth: number;
  usWeightClass: number;
  usWidthClass: number;
  fsType: number;
  ySubscriptXSize: number;
  ySubscriptYSize: number;
  ySubscriptXOffset: number;
  ySubscriptYOffset: number;
  ySuperscriptXSize: number;
  ySuperscriptYSize: number;
  ySuperscriptXOffset: number;
  ySuperscriptYOffset: number;
  yStrikeoutSize: number;
  yStrikeoutPosition: number;
  sFamilyClass: number;
  panose: number[];
  ulUnicodeRange1: number;
  ulUnicodeRange2: number;
  ulUnicodeRange3: number;
  ulUnicodeRange4: number;
  achVendID: string;
  fsSelection: number;
  usFirstCharIndex: number;
  usLastCharIndex: number;
  sTypoAscender: number;
  sTypoDescender: number;
  sTypoLineGap: number;
  usWinAscent: number;
  usWinDescent: number;
  ulCodePageRange1?: number;
  ulCodePageRange2?: number;
  sxHeight?: number;
  sCapHeight?: number;
  usDefaultChar?: number;
  usBreakChar?: number;
  usMaxContent?: number;
}

export interface HeadTable {
  fontRevision: number;
  flags: number;
  unitsPerEm: number;
  // Unix seconds (opentype.js converts from the 1904 epoch).
  created: number;
  modified: number;
  macStyle: number;
  lowestRecPPEM: number;
  fontDirectionHint: number;
}

export interface HheaTable {
  ascender: number;
  descender: number;
  lineGap: number;
  advanceWidthMax: number;
  minLeftSideBearing: number;
  minRightSideBearing: number;
  xMaxExtent: number;
  caretSlopeRise: number;
  caretSlopeRun: number;
  caretOffset: number;
  numberOfHMetrics: number;
}

export interface PostTable {
  italicAngle: number;
  underlinePosition: number;
  underlineThickness: number;
  isFixedPitch: number;
  minMemType42: number;
  maxMemType42: number;
  minMemType1: number;
  maxMemType1: number;
}

export interface FontObject extends Font {
  tables: Omit<Font["tables"], "os2" | "hhea"> & {
    os2?: Os2Table;
    head?: HeadTable;
    hhea?: HheaTable;
    post?: PostTable;
  };
  glyphs: {
    glyphs: Record<string, FontGlyph>;
    length?: number;
    get(index: number | string): FontGlyph;
  };
  encoding: { cmap: { glyphIndexMap: Record<string, number> } };
  substitution: {
    addLigature(
      feature: string,
      ligature: { sub: (number | undefined)[]; by: number },
    ): void;
  };
  charToGlyph(char: string): FontGlyph;
  toArrayBuffer(): ArrayBuffer;
}

// GSUB ligature subtable shape (opentype.js parsed), for
// ligature.ts; not exported by @marmooo/ttf2svg.
export interface GsubSubtable {
  coverage?: {
    format: number;
    glyphs?: number[];
    ranges?: { start: number; end: number }[];
  };
  ligatureSets?: { components: number[]; ligGlyph: number }[][];
}
