import type { FontObject, GsubSubtable } from "./types.ts";

export interface Ligature {
  name: string;
  sub: number[];
  by: number;
}

type ReverseGlyphIndexMap = Record<number, string>;

// Cmap entries outside Unicode (crafted fonts) must not crash
// String.fromCodePoint; they simply have no character.
function charOf(codePoint: number): string {
  return codePoint >= 0 && codePoint <= 0x10FFFF &&
      !(codePoint >= 0xD800 && codePoint <= 0xDFFF)
    ? String.fromCodePoint(codePoint)
    : "";
}

function* parseCoverageFormat1(
  subtable: GsubSubtable,
  reverseGlyphIndexMap: ReverseGlyphIndexMap,
): Generator<Ligature> {
  if (!subtable.ligatureSets) return;
  for (let i = 0; i < subtable.ligatureSets.length; i++) {
    for (const ligature of subtable.ligatureSets[i]) {
      const initialIndex = subtable.coverage!.glyphs![i];
      const coverage1 = reverseGlyphIndexMap[initialIndex];
      const components = ligature.components.map((component) => {
        const codePoint = reverseGlyphIndexMap[component];
        return codePoint == null ? "" : charOf(Number(codePoint));
      });
      const sub = [initialIndex, ...ligature.components];
      const name = (coverage1 == null ? "" : charOf(Number(coverage1))) +
        components.join("");
      yield { name, sub, by: ligature.ligGlyph };
    }
  }
}

function* parseCoverageFormat2(
  subtable: GsubSubtable,
  reverseGlyphIndexMap: ReverseGlyphIndexMap,
): Generator<Ligature> {
  if (!subtable.ligatureSets) return;
  // Expand only as far as ligatureSets can reference, honouring
  // each range's coverage index: crafted ranges (e.g. 500 x
  // 0..65535) otherwise expand to tens of millions of entries
  // before a single ligature is looked at.
  const limit = subtable.ligatureSets.length;
  const coverage2: number[] = new Array(limit);
  for (const range of subtable.coverage!.ranges!) {
    const index = (range as { index?: number }).index ?? 0;
    const count = Math.min(range.end - range.start + 1, limit - index);
    for (let i = 0; i < count; i++) {
      if (index + i >= 0) coverage2[index + i] = range.start + i;
    }
    if (index >= limit) break;
  }
  for (let i = 0; i < subtable.ligatureSets.length; i++) {
    for (const ligature of subtable.ligatureSets[i]) {
      if (coverage2[i] === undefined) continue;
      const components = ligature.components.map((component) => {
        const codePoint = reverseGlyphIndexMap[component];
        return codePoint == null ? "" : charOf(Number(codePoint));
      });
      const coverage = reverseGlyphIndexMap[coverage2[i]];
      const name = (coverage == null ? "" : charOf(Number(coverage))) +
        components.join("");
      const sub = [coverage2[i], ...ligature.components];
      yield { name, sub, by: ligature.ligGlyph };
    }
  }
}

// Ligatures are scanned several times per conversion (subset
// check, font construction, SVG glyph names); each scan walks
// the whole GSUB and rebuilds the reverse cmap. Cache per font
// object: parsed fonts are not mutated in their GSUB/cmap.
const ligatureCache = new WeakMap<FontObject, Ligature[]>();

export function parseLigatures(font: FontObject): Ligature[] {
  let ligatures = ligatureCache.get(font);
  if (!ligatures) {
    ligatures = [...scanLigatures(font)];
    ligatureCache.set(font, ligatures);
  }
  return ligatures;
}

// https://github.com/opentypejs/opentype.js/issues/384
// https://jsfiddle.net/nvbajtmo/
function* scanLigatures(font: FontObject): Generator<Ligature> {
  const gsub = font.tables.gsub;
  if (!gsub) return;
  // Only ligature subtables matter; building the reverse cmap
  // (one entry per codepoint) for a font whose GSUB has none
  // is wasted work on every conversion.
  const subtables: GsubSubtable[] = [];
  for (const lookup of gsub.lookups) {
    for (const subtable of lookup.subtables) {
      if (subtable.coverage && subtable.ligatureSets) {
        subtables.push(subtable);
      }
    }
  }
  if (subtables.length === 0) return;
  const glyphIndexMap = font.tables.cmap.glyphIndexMap;
  const reverseGlyphIndexMap: ReverseGlyphIndexMap = {};
  for (const codePoint in glyphIndexMap) {
    reverseGlyphIndexMap[glyphIndexMap[codePoint]] = codePoint;
  }
  for (const subtable of subtables) {
    if (subtable.coverage!.format === 1) {
      yield* parseCoverageFormat1(subtable, reverseGlyphIndexMap);
    } else {
      yield* parseCoverageFormat2(subtable, reverseGlyphIndexMap);
    }
  }
}

export function getLigatureMap(
  font: FontObject,
  key: keyof Ligature,
): Record<string, Ligature> {
  const map: Record<string, Ligature> = {};
  for (const ligature of parseLigatures(font)) {
    map[String(ligature[key])] = ligature;
  }
  return map;
}
