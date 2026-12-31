import * as fontconv from "./src/mod.ts";
import { assertEquals, assertExists } from "@std/assert";

// async function generateTestFile() {
//   const materialIcons = Deno.readFileSync("fixtures/material-icons.woff2");
//   const svg = await fontconv.convert(materialIcons, ".svg", { code: "0xe88a" });
//   Deno.writeTextFileSync("fixtures/format-check.svg", svg);
//   const ttf = await fontconv.convert(svg, ".ttf");
//   Deno.writeFileSync("fixtures/format-check.ttf", ttf);
//   const otf = await fontconv.convert(svg, ".otf");
//   Deno.writeFileSync("fixtures/format-check.otf", otf);
//   const eot = await fontconv.convert(svg, ".eot");
//   Deno.writeFileSync("fixtures/format-check.eot", eot);
//   const woff = await fontconv.convert(svg, ".woff");
//   Deno.writeFileSync("fixtures/format-check.woff", woff);
//   const woff2 = await fontconv.convert(svg, ".woff2");
//   Deno.writeFileSync("fixtures/format-check.woff2", woff2);
// }

async function getName(
  uint8Array: Uint8Array | string,
  code: string | number,
) {
  const font = await fontconv.getFont(uint8Array);
  const glyphIndex = font.encoding.cmap.glyphIndexMap[Number(code)];
  const glyph = font.glyphs.get(glyphIndex.toString());
  return glyph.name;
}

async function getLigature(
  uint8Array: Uint8Array | string,
  code: string | number,
) {
  const font = await fontconv.getFont(uint8Array);
  const glyphIndex = font.encoding.cmap.glyphIndexMap[Number(code)];
  const ligatureMap = fontconv.getLigatureMap(font, "by");
  return ligatureMap[glyphIndex].name;
}

// await generateTestFile();

Deno.test("Format check", () => {
  const otf = Deno.readFileSync("fixtures/format-check.otf");
  const ttf = Deno.readFileSync("fixtures/format-check.ttf");
  const eot = Deno.readFileSync("fixtures/format-check.eot");
  const svg = Deno.readTextFileSync("fixtures/format-check.svg");
  const woff = Deno.readFileSync("fixtures/format-check.woff");
  const woff2 = Deno.readFileSync("fixtures/format-check.woff2");
  assertEquals(fontconv.isOTF(otf), true);
  assertEquals(fontconv.isOTF(ttf), false);
  assertEquals(fontconv.isOTF(eot), false);
  assertEquals(fontconv.isOTF(svg), false);
  assertEquals(fontconv.isOTF(woff), false);
  assertEquals(fontconv.isOTF(woff2), false);
  assertEquals(fontconv.isTTF(otf), false);
  assertEquals(fontconv.isTTF(ttf), true);
  assertEquals(fontconv.isTTF(eot), false);
  assertEquals(fontconv.isTTF(svg), false);
  assertEquals(fontconv.isTTF(woff), false);
  assertEquals(fontconv.isTTF(woff2), false);
  assertEquals(fontconv.isEOT(otf), false);
  assertEquals(fontconv.isEOT(ttf), false);
  assertEquals(fontconv.isEOT(eot), true);
  assertEquals(fontconv.isEOT(svg), false);
  assertEquals(fontconv.isEOT(woff), false);
  assertEquals(fontconv.isEOT(woff2), false);
  assertEquals(fontconv.isSVG(otf), false);
  assertEquals(fontconv.isSVG(ttf), false);
  assertEquals(fontconv.isSVG(eot), false);
  assertEquals(fontconv.isSVG(svg), true);
  assertEquals(fontconv.isSVG(woff), false);
  assertEquals(fontconv.isSVG(woff2), false);
  assertEquals(fontconv.isWOFF(otf), false);
  assertEquals(fontconv.isWOFF(ttf), false);
  assertEquals(fontconv.isWOFF(eot), false);
  assertEquals(fontconv.isWOFF(svg), false);
  assertEquals(fontconv.isWOFF(woff), true);
  assertEquals(fontconv.isWOFF(woff2), false);
  assertEquals(fontconv.isWOFF2(otf), false);
  assertEquals(fontconv.isWOFF2(ttf), false);
  assertEquals(fontconv.isWOFF2(eot), false);
  assertEquals(fontconv.isWOFF2(svg), false);
  assertEquals(fontconv.isWOFF2(woff), false);
  assertEquals(fontconv.isWOFF2(woff2), true);
});
Deno.test("Input check", async () => {
  const otf = await Deno.readFile("fixtures/format-check.otf");
  const ttf = await Deno.readFile("fixtures/format-check.ttf");
  // const eot = await Deno.readFile("fixtures/format-check.eot");
  const svg = await Deno.readTextFile("fixtures/format-check.svg");
  const woff = await Deno.readFile("fixtures/format-check.woff");
  const woff2 = await Deno.readFile("fixtures/format-check.woff2");
  const options = { code: "0xe88a" };
  const otfttf = await fontconv.convert(otf, ".ttf", options);
  const ttfttf = await fontconv.convert(ttf, ".ttf", options);
  // const eotttf = await fontconv.convert(eot, ".ttf", options);
  const svgttf = await fontconv.convert(svg, ".ttf", options);
  const woffttf = await fontconv.convert(woff, ".ttf", options);
  const woff2ttf = await fontconv.convert(woff2, ".ttf", options);
  assertEquals(fontconv.isTTF(otfttf), true);
  assertEquals(fontconv.isTTF(ttfttf), true);
  // assertEquals(fontconv.isTTF(eotttf), true);
  assertEquals(fontconv.isTTF(svgttf), true);
  assertEquals(fontconv.isTTF(woffttf), true);
  assertEquals(fontconv.isTTF(woff2ttf), true);
});
Deno.test("Output check", async () => {
  const font = Deno.readFileSync("fixtures/material-icons.woff2");
  const options = { code: "0xe88a" };
  const otf = await fontconv.convert(font, ".otf", options);
  const ttf = await fontconv.convert(font, ".ttf", options);
  const eot = await fontconv.convert(font, ".eot", options);
  const svg = await fontconv.convert(font, ".svg", options);
  const woff = await fontconv.convert(font, ".woff", options);
  const woff2 = await fontconv.convert(font, ".woff2", options);
  assertEquals(fontconv.isOTF(otf), true);
  assertEquals(fontconv.isTTF(ttf), true);
  assertEquals(fontconv.isEOT(eot), true);
  assertEquals(fontconv.isSVG(svg), true);
  assertEquals(fontconv.isWOFF(woff), true);
  assertEquals(fontconv.isWOFF2(woff2), true);
});
Deno.test("Options check1", async () => {
  const font1 = Deno.readFileSync("fixtures/bootstrap-icons.woff2");
  const name = "alarm";
  const code = "0xf102";
  const text = String.fromCharCode(Number(code));
  const ttf1 = await fontconv.convert(font1, ".ttf", { code });
  assertEquals(await getName(ttf1, code), name);
  const ttf2 = await fontconv.convert(font1, ".ttf", { text });
  assertEquals(await getName(ttf2, code), name);
  const ttf3 = await fontconv.convert(font1, ".ttf", { name });
  assertEquals(await getName(ttf3, code), name);
});
Deno.test("Options check2", async () => {
  const font = Deno.readFileSync("fixtures/material-icons.woff2");
  const ligature = "home";
  const code = "0xe88a";
  const ttf = await fontconv.convert(font, ".ttf", { ligature });
  assertEquals(await getLigature(ttf, code), ligature);
});
Deno.test("Name check", async () => {
  const font = Deno.readFileSync("fixtures/bootstrap-icons.woff2");
  const name = "alarm";
  const options = { code: "0xf102", removeNotDef: true };
  const otf = await fontconv.convert(font, ".otf", options);
  const ttf = await fontconv.convert(font, ".ttf", options);
  const svg = await fontconv.convert(font, ".svg", options);
  const woff = await fontconv.convert(font, ".woff", options);
  const woff2 = await fontconv.convert(font, ".woff2", options);
  const code = Number(options.code);
  assertEquals(await getName(otf, code), name);
  assertEquals(await getName(ttf, code), name);
  assertEquals(await getName(svg, code), name);
  assertEquals(await getName(woff, code), name);
  assertEquals(await getName(woff2, code), name);
});
Deno.test("Ligature check (opentype.js)", async () => {
  const file = Deno.readFileSync("fixtures/material-icons.woff2");
  const options1 = { code: "0xe88a" };
  const ttf1 = await fontconv.convert(file, ".ttf", options1);
  const font1 = await fontconv.getFont(ttf1);
  const ligatures1 = fontconv.getLigatureMap(font1, "by");
  const values1 = Object.values(ligatures1);
  assertEquals(values1.length, 1);
  assertEquals(values1[0].name, "home");

  const options2 = { code: "0xe88a", removeLigatures: true };
  const ttf2 = await fontconv.convert(file, ".ttf", options2);
  const font2 = await fontconv.getFont(ttf2);
  const ligatures2 = fontconv.getLigatureMap(font2, "by");
  const values2 = Object.values(ligatures2);
  assertEquals(values2.length, 0);

  const char = String.fromCodePoint(Number(options1.code));
  const glyph1 = font1.charToGlyph(char);
  const glyph2 = font2.charToGlyph(char);
  assertEquals(glyph1.name, "home");
  assertEquals(glyph2.name, "");

  const path1 = glyph1.path.toPathData();
  const path2 = glyph2.path.toPathData();
  assertEquals(path1, path2);
});
Deno.test("Ligature check (svg2ttf)", async () => {
  const file = Deno.readFileSync("fixtures/material-icons.woff2");
  const options = { code: "0xe88a" };
  const svg = await fontconv.convert(file, ".svg", options);
  const ttf = await fontconv.convert(svg, ".ttf", options);
  const font = await fontconv.getFont(ttf);
  const ligatures = fontconv.getLigatureMap(font, "by");
  const values = Object.values(ligatures);
  assertEquals(values.length, 1);
  assertEquals(values[0].name, "home");
});
Deno.test("Double Quote check", async () => {
  const file = Deno.readFileSync("fixtures/Roboto-Regular.ttf");
  const options = { text: '"' };
  const woff2 = await fontconv.convert(file, ".woff2", options);
  const font = await fontconv.getFont(woff2);
  assertExists(font.charToGlyph('"'));
});

import { collectIvdEntries } from "@marmooo/ttf2svg";
import { assert, assertRejects } from "@std/assert";

Deno.test("IVD check", async () => {
  const file = Deno.readFileSync("fixtures/ivd-test.ttf");
  const svg = await fontconv.convert(file, ".svg", { text: "A" });
  assert(svg.includes(`unicode="A${String.fromCodePoint(0xFE00)}"`));
  const svgNoIvd = await fontconv.convert(file, ".svg", {
    text: "A",
    removeIvd: true,
  });
  assert(!svgNoIvd.includes(String.fromCodePoint(0xFE00)));
  // Binary output keeps IVD via injected cmap format 14,
  // including .ttf (CFF outlines are converted to glyf).
  const ttf = await fontconv.convert(file, ".ttf", { text: "A" });
  const entries = collectIvdEntries(new Uint8Array(ttf));
  assertEquals(entries.length, 1);
  assertEquals(entries[0].base, 0x41);
  assertEquals(entries[0].vs, 0xFE00);
  const font = await fontconv.getFont(new Uint8Array(ttf));
  assert(font.glyphs.get(entries[0].glyphID).path.commands!.length > 0);
  const woff2 = await fontconv.convert(file, ".woff2", { text: "A" });
  const roundtrip = await fontconv.convert(woff2, ".otf", { text: "A" });
  assertEquals(collectIvdEntries(new Uint8Array(roundtrip)).length, 1);
  const ttfNoIvd = await fontconv.convert(file, ".otf", {
    text: "A",
    removeIvd: true,
  });
  assertEquals(collectIvdEntries(new Uint8Array(ttfNoIvd)).length, 0);
});

Deno.test("Variation check", async () => {
  const file = Deno.readFileSync("fixtures/vf-test.ttf");
  const svgDefault = await fontconv.convert(file, ".svg", { text: "a" });
  const svgBold = await fontconv.convert(file, ".svg", {
    text: "a",
    variation: "wght=700",
  });
  assert(svgDefault !== svgBold);
  const ttfDefault = await fontconv.convert(file, ".ttf", { text: "a" });
  const ttfBold = await fontconv.convert(file, ".ttf", {
    text: "a",
    variation: { wght: 700 },
  });
  const glyphDefault = (await fontconv.getFont(new Uint8Array(ttfDefault)))
    .charToGlyph("a");
  const glyphBold = (await fontconv.getFont(new Uint8Array(ttfBold)))
    .charToGlyph("a");
  assert(glyphDefault.path.toPathData() !== glyphBold.path.toPathData());
  await assertRejects(() =>
    fontconv.convert(file, ".ttf", { text: "a", variation: "xxxx=1" })
  );
  const roboto = Deno.readFileSync("fixtures/Roboto-Regular.ttf");
  await assertRejects(() =>
    fontconv.convert(roboto, ".ttf", { text: "a", variation: "wght=700" })
  );
});

Deno.test("COLR check", async () => {
  const file = Deno.readFileSync("fixtures/colr-test.ttf");
  const svg = await fontconv.convert(file, ".svg");
  assert(svg.includes("fill=") || svg.includes("fill:"));
  const svgPlain = await fontconv.convert(file, ".svg", {
    removeColor: true,
  });
  assert(!svgPlain.includes("fill="));
  const svgPalette = await fontconv.convert(file, ".svg", { palette: 0 });
  assert(svgPalette.includes("fill=") || svgPalette.includes("fill:"));
  await assertRejects(() => fontconv.convert(file, ".svg", { palette: 99 }));
  // Binary output keeps color via injected COLR/CPAL tables.
  const tableTags = (bytes: Uint8Array) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tags: string[] = [];
    for (let i = 0; i < view.getUint16(4, false); i++) {
      const o = 12 + i * 16;
      tags.push(
        String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]),
      );
    }
    return tags;
  };
  for (const format of [".ttf", ".otf"] as const) {
    const binary = new Uint8Array(
      await fontconv.convert(file, format, { text: "A" }),
    );
    const tags = tableTags(binary);
    assert(tags.includes("COLR") && tags.includes("CPAL"), format);
    const font = await fontconv.getFont(binary);
    assertEquals(font.tables.colr!.baseGlyphRecords.length, 1);
    const base = font.charToGlyph("A");
    assertEquals(font.tables.colr!.baseGlyphRecords[0].glyphID, base.index);
    // Layer glyphs joined the subset.
    assertEquals(font.tables.colr!.layerRecords.length, 3);
    assertEquals(
      font.tables.colr!.layerRecords.map((layer) =>
        font.glyphs.get(layer.glyphID).name
      ),
      ["A.layer1", "A.layer2", "A.layer3"],
    );
  }
  const plain = new Uint8Array(
    await fontconv.convert(file, ".ttf", { text: "A", removeColor: true }),
  );
  assert(!tableTags(plain).includes("COLR"));
  // palette swaps the requested palette into the default slot.
  const palette1 = new Uint8Array(
    await fontconv.convert(file, ".ttf", { text: "A", palette: 1 }),
  );
  const fontPalette1 = await fontconv.getFont(palette1);
  const fontPalette0 = await fontconv.getFont(
    new Uint8Array(await fontconv.convert(file, ".ttf", { text: "A" })),
  );
  assert(
    JSON.stringify(fontPalette1.tables.cpal!.colorRecordIndices) !==
      JSON.stringify(fontPalette0.tables.cpal!.colorRecordIndices),
  );
  await assertRejects(() => fontconv.convert(file, ".ttf", { palette: 99 }));
  // WOFF2 roundtrip keeps color; otf2ttf too.
  const woff2 = await fontconv.convert(file, ".woff2", { text: "A" });
  const roundtrip = new Uint8Array(
    await fontconv.convert(woff2, ".ttf", { text: "A" }),
  );
  assert(tableTags(roundtrip).includes("COLR"));
  const otf = await fontconv.convert(file, ".otf", { text: "A" });
  const fromOtf = new Uint8Array(
    fontconv.otf2ttf(new Uint8Array(otf), { text: "A" }),
  );
  assert(fontconv.isTTF(fromOtf));
  assert(tableTags(fromOtf).includes("COLR"));
});

Deno.test("removeNotdef and inapplicable options", async () => {
  const file = Deno.readFileSync("fixtures/Roboto-Regular.ttf");
  const svg = await fontconv.convert(file, ".svg", { text: "a" });
  assert(svg.includes("<missing-glyph"));
  const svgNoNotdef = await fontconv.convert(file, ".svg", {
    text: "a",
    removeNotdef: true,
  });
  assert(!svgNoNotdef.includes("<missing-glyph"));
  await assertRejects(() =>
    fontconv.convert(file, ".svg", { text: "a", viewBox: "expand" })
  );
});

// dnt's Node shim has no Deno.Command.
type DenoCommandCtor = new (
  command: string,
  options: { args: string[] },
) => { output(): Promise<{ success: boolean }> };
const DenoCommand = (Deno as unknown as { Command?: DenoCommandCtor })
  .Command;

Deno.test({
  name: "CLI variation",
  ignore: typeof DenoCommand !== "function",
  fn: async () => {
    const out = await Deno.makeTempFile({ suffix: ".ttf" });
    const command = new DenoCommand!(Deno.execPath(), {
      args: [
        "run",
        "-A",
        "--min-dep-age",
        "0",
        "src/cli.ts",
        "--text",
        "a",
        "--variation",
        "wght=700",
        "fixtures/vf-test.ttf",
        out,
      ],
    });
    const { success } = await command.output();
    assert(success);
    const font = await fontconv.getFont(Deno.readFileSync(out));
    assertExists(font.charToGlyph("a"));
    await Deno.remove(out);
  },
});
