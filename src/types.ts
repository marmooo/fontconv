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

export interface FontObject extends Font {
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
