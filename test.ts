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
  assertEquals(glyph2.name, "glyph1"); // synthesized post name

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
import { assert, assertRejects, assertThrows } from "@std/assert";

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

// --- Expanded coverage -------------------------------------------

const ROBOTO = "fixtures/Roboto-Regular.ttf";
const MATERIAL = "fixtures/material-icons.woff2";
const BOOTSTRAP = "fixtures/bootstrap-icons.woff2";
const COLR = "fixtures/colr-test.ttf";
const IVD = "fixtures/ivd-test.ttf";
const VF = "fixtures/vf-test.ttf";
const CFF = "fixtures/cff-test.otf";
const BINARY_FORMATS = [".ttf", ".otf", ".woff", ".woff2", ".eot"] as const;

function assertMagic(format: string, out: Uint8Array | string) {
  if (format === ".svg") {
    assertEquals(typeof out, "string");
    assert((out as string).includes("<font"), "svg font element");
    return;
  }
  const bytes = out as Uint8Array;
  assert(bytes.length > 100, `${format} output too small`);
  const check = {
    ".ttf": fontconv.isTTF,
    ".otf": fontconv.isOTF,
    ".woff": fontconv.isWOFF,
    ".woff2": fontconv.isWOFF2,
    ".eot": fontconv.isEOT,
  }[format]!;
  assert(check(bytes), `${format} magic bytes`);
}

function cmapKeys(font: fontconv.FontObject): string[] {
  return Object.keys(font.encoding.cmap.glyphIndexMap).sort(
    (a, b) => Number(a) - Number(b),
  );
}

Deno.test("Conversion matrix: every input to every output", async () => {
  const inputs: [string, Uint8Array | string, fontconv.Options][] = [
    ["ttf", Deno.readFileSync(ROBOTO), { text: "Ab" }],
    ["otf/CFF", Deno.readFileSync(CFF), { text: "A" }],
    ["woff", Deno.readFileSync("fixtures/format-check.woff"), {
      code: "0xe88a",
    }],
    ["woff2", Deno.readFileSync(MATERIAL), { code: "0xe88a" }],
    ["svg", Deno.readTextFileSync("fixtures/format-check.svg"), {
      code: "0xe88a",
    }],
  ];
  for (const [name, input, options] of inputs) {
    for (const format of [...BINARY_FORMATS, ".svg"] as const) {
      const out = await fontconv.convert(input, format, options);
      assertMagic(format, out);
      if (format !== ".eot" && format !== ".svg") {
        // Binary outputs (except EOT, which cannot be read back)
        // must reparse with the selected glyph present.
        const font = await fontconv.getFont(out as Uint8Array);
        assert(font.glyphs.length! >= 2, `${name} -> ${format} glyphs`);
        assert(cmapKeys(font).length >= 1, `${name} -> ${format} cmap`);
      }
    }
  }
  // EOT is output-only.
  const eot = Deno.readFileSync("fixtures/format-check.eot");
  for (const format of [...BINARY_FORMATS, ".svg"] as const) {
    await assertRejects(
      () => fontconv.convert(eot, format),
      Error,
      ".eot format input is not supported",
    );
  }
});

Deno.test("Roundtrip chain keeps glyph and advance", async () => {
  const source = await fontconv.getFont(Deno.readFileSync(ROBOTO));
  let current: Uint8Array | string = Deno.readFileSync(ROBOTO);
  for (const format of [".woff2", ".woff", ".otf", ".ttf"] as const) {
    current = await fontconv.convert(current, format, { text: "aW" });
    assertMagic(format, current);
  }
  const font = await fontconv.getFont(current as Uint8Array);
  for (const char of "aW") {
    assertEquals(
      font.charToGlyph(char).advanceWidth,
      source.charToGlyph(char).advanceWidth,
    );
    assert(font.charToGlyph(char).path.commands!.length > 0);
  }
  const svg = await fontconv.convert(current, ".svg", { text: "aW" });
  assert(svg.includes('unicode="a"') && svg.includes('unicode="W"'));
});

Deno.test("Subset by code: hex, decimal, spaces, duplicates", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  const out = await fontconv.convert(roboto, ".ttf", {
    code: " 0x61 , 98 ,0x61 ",
  });
  const font = await fontconv.getFont(out);
  assertEquals(cmapKeys(font), ["97", "98"]);
  // Duplicates are deduped, not written as extra glyphs.
  assertEquals(font.glyphs.length, 3);
  const dupText = await fontconv.getFont(
    await fontconv.convert(roboto, ".ttf", { text: "aaa" }),
  );
  assertEquals(dupText.glyphs.length, 2);
  assertEquals(cmapKeys(dupText), ["97"]);
});

Deno.test("Subset by name and ligature lists", async () => {
  const boot = Deno.readFileSync(BOOTSTRAP);
  const byName = await fontconv.getFont(
    await fontconv.convert(boot, ".ttf", { name: "alarm, box" }),
  );
  assertEquals(
    Object.values(byName.glyphs.glyphs).map((g) => g.name).sort(),
    [".notdef", "alarm", "box"],
  );
  const material = Deno.readFileSync(MATERIAL);
  const byLigature = await fontconv.getFont(
    await fontconv.convert(material, ".ttf", { ligature: "home,menu" }),
  );
  assertEquals(
    Object.values(fontconv.getLigatureMap(byLigature, "by"))
      .map((l) => l.name).sort(),
    ["home", "menu"],
  );
});

Deno.test("Selector files", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  const dir = await Deno.makeTempDir();
  try {
    await Deno.writeTextFile(`${dir}/chars.lst`, "a\nb\n");
    await Deno.writeTextFile(`${dir}/codes.lst`, "0x61\n98\n");
    await Deno.writeTextFile(`${dir}/names.lst`, "alarm\n");
    await Deno.writeTextFile(`${dir}/ligs.lst`, "home\n");
    for (
      const options of [
        { textFile: `${dir}/chars.lst` },
        { codeFile: `${dir}/codes.lst` },
      ]
    ) {
      const font = await fontconv.getFont(
        await fontconv.convert(roboto, ".ttf", options),
      );
      assertEquals(cmapKeys(font), ["97", "98"]);
    }
    const byName = await fontconv.convert(
      Deno.readFileSync(BOOTSTRAP),
      ".ttf",
      { nameFile: `${dir}/names.lst` },
    );
    assertEquals(await getName(byName, "0xf102"), "alarm");
    const byLigature = await fontconv.getFont(
      await fontconv.convert(Deno.readFileSync(MATERIAL), ".ttf", {
        ligatureFile: `${dir}/ligs.lst`,
      }),
    );
    assertEquals(
      Object.values(fontconv.getLigatureMap(byLigature, "by"))
        .map((l) => l.name),
      ["home"],
    );
    await assertRejects(() =>
      fontconv.convert(roboto, ".ttf", { textFile: `${dir}/missing.lst` })
    );
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("Selector errors", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  await assertRejects(
    () => fontconv.convert(roboto, ".ttf", { text: "a", code: "98" }),
    Error,
    "Only one glyph selector",
  );
  await assertRejects(
    () => fontconv.convert(roboto, ".ttf", { text: "" }),
    Error,
    "No glyphs found",
  );
  await assertRejects(
    () => fontconv.convert(roboto, ".ttf", { name: "no-such-glyph" }),
    Error,
    "No glyphs found",
  );
  await assertRejects(
    () => fontconv.convert(roboto, ".ttf", { ligature: "nope" }),
    Error,
    "No glyphs found",
  );
  for (const code of ["xyz", "-1", "99999999", "0x110000"]) {
    await assertRejects(
      () => fontconv.convert(roboto, ".ttf", { code }),
      Error,
      "Invalid code point",
    );
  }
  // A character missing from the font must not silently
  // produce a duplicate-.notdef font with an empty cmap.
  await assertRejects(
    () => fontconv.convert(roboto, ".ttf", { text: "\u{10FFFF}" }),
    Error,
    "No glyphs found",
  );
  await assertRejects(
    () => fontconv.convert(roboto, ".ttf", { code: "0x10ffff" }),
    Error,
    "No glyphs found",
  );
  // Missing characters next to present ones are dropped.
  const font = await fontconv.getFont(
    await fontconv.convert(roboto, ".ttf", { text: "a\u{10FFFF}" }),
  );
  assertEquals(cmapKeys(font), ["97"]);
  assertEquals(font.glyphs.length, 2);
});

Deno.test("Alias codepoints share one glyph", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  // U+0394 and U+2206 map to the same Roboto glyph.
  const font = await fontconv.getFont(
    await fontconv.convert(roboto, ".ttf", { text: "\u0394\u2206" }),
  );
  assertEquals(font.encoding.cmap.glyphIndexMap, { "916": 1, "8710": 1 });
  assertEquals(font.glyphs.length, 2);
  const svg = await fontconv.convert(roboto, ".svg", {
    text: "\u0394\u2206",
  });
  assert(svg.includes('unicode="\u0394"'));
  assert(svg.includes('unicode="\u2206"'));
});

Deno.test("Supplementary plane glyphs", async () => {
  const material = Deno.readFileSync(MATERIAL);
  const font = await fontconv.getFont(
    await fontconv.convert(material, ".ttf", { code: "0x10fffd" }),
  );
  assertEquals(font.charToGlyph("\u{10FFFD}").name, "goat");
  assertEquals(
    font.encoding.cmap.glyphIndexMap[0x10FFFD] !== undefined,
    true,
  );
  const svg = await fontconv.convert(material, ".svg", {
    text: "\u{10FFFD}",
  });
  assert(svg.includes('unicode="\u{10FFFD}"'));
});

Deno.test("Empty glyphs keep advance width", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  const source = await fontconv.getFont(roboto);
  for (const char of [" ", "\u00A0"]) {
    const font = await fontconv.getFont(
      await fontconv.convert(roboto, ".ttf", { text: char }),
    );
    const glyph = font.charToGlyph(char);
    assertEquals(glyph.advanceWidth, source.charToGlyph(char).advanceWidth);
    assertEquals(glyph.path.commands!.length, 0);
    assertEquals(cmapKeys(font), [String(char.codePointAt(0))]);
  }
  // Space next to a letter, through woff2 as well.
  const font = await fontconv.getFont(
    await fontconv.convert(roboto, ".woff2", { text: " a" }),
  );
  assertEquals(cmapKeys(font), ["32", "97"]);
});

Deno.test("XML-special characters in SVG output", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  const svg = await fontconv.convert(roboto, ".svg", { text: '"&<>' });
  assert(!svg.includes('unicode="""'));
  assert(svg.includes("&quot;") || svg.includes("&#34;"));
  assert(svg.includes("&amp;"));
  // And the SVG converts back with those glyphs.
  const font = await fontconv.getFont(
    await fontconv.convert(svg, ".ttf", { text: '"&' }),
  );
  assertEquals(cmapKeys(font), ["34", "38"]);
});

Deno.test("Ligature removal in SVG and binary", async () => {
  const material = Deno.readFileSync(MATERIAL);
  const svg = await fontconv.convert(material, ".svg", {
    code: "0xe88a",
  });
  // Ligature glyph plus its component characters, so svg2ttf
  // can rebuild the ligature from the SVG font.
  for (const unicode of ['unicode="h"', 'unicode="o"', 'unicode="home"']) {
    assert(svg.includes(unicode), unicode);
  }
  const svgPlain = await fontconv.convert(material, ".svg", {
    code: "0xe88a",
    removeLigatures: true,
  });
  assert(!svgPlain.includes('unicode="home"'));
  for (const format of BINARY_FORMATS) {
    const out = await fontconv.convert(material, format, {
      code: "0xe88a",
      removeLigatures: true,
    });
    assertMagic(format, out);
  }
  const font = await fontconv.getFont(
    await fontconv.convert(material, ".woff2", {
      code: "0xe88a",
      removeLigatures: true,
    }),
  );
  assertEquals(Object.values(fontconv.getLigatureMap(font, "by")).length, 0);
});

Deno.test("getLigatureMap and getNameMap", async () => {
  const material = await fontconv.getFont(Deno.readFileSync(MATERIAL));
  const by = fontconv.getLigatureMap(material, "by");
  const home = Object.values(by).find((l) => l.name === "home");
  assertExists(home);
  assertEquals(material.glyphs.get(home.by).unicode, 0xE88A);
  const bootstrap = await fontconv.getFont(Deno.readFileSync(BOOTSTRAP));
  const names = fontconv.getNameMap(bootstrap);
  assertEquals(
    bootstrap.glyphs.get(names["alarm"]!).unicode,
    0xF102,
  );
  assertEquals(names["no-such-glyph"], undefined);
});

Deno.test("IVD across binary formats", async () => {
  const ivd = Deno.readFileSync(IVD);
  for (const format of [".ttf", ".otf", ".woff2"] as const) {
    const out = new Uint8Array(
      await fontconv.convert(ivd, format, { text: "A" }),
    );
    // WOFF2 keeps IVD through decompression on the way back.
    const sfnt = format === ".woff2"
      ? new Uint8Array(await fontconv.convert(out, ".ttf", { text: "A" }))
      : out;
    const entries = collectIvdEntries(sfnt);
    assertEquals(entries.length, 1, format);
    assertEquals([entries[0].base, entries[0].vs], [0x41, 0xFE00]);
  }
  for (const format of [".woff", ".eot"] as const) {
    assertMagic(
      format,
      await fontconv.convert(ivd, format, { text: "A" }),
    );
  }
  // removeIvd strips sequences everywhere.
  for (const format of [".ttf", ".otf"] as const) {
    const out = new Uint8Array(
      await fontconv.convert(ivd, format, { text: "A", removeIvd: true }),
    );
    assertEquals(collectIvdEntries(out).length, 0, format);
  }
  // A subset without the IVD base carries no sequences.
  const noBase = new Uint8Array(
    await fontconv.convert(ivd, ".ttf", { text: "b" }),
  );
  assertEquals(collectIvdEntries(noBase).length, 0);
  // WOFF input has compressed tables: IVD cannot be read.
  const woff = await fontconv.convert(ivd, ".woff", { text: "A" });
  const fromWoff = new Uint8Array(
    await fontconv.convert(woff, ".ttf", { text: "A" }),
  );
  assertEquals(collectIvdEntries(fromWoff).length, 0);
});

Deno.test("COLR across formats and palettes", async () => {
  const colr = Deno.readFileSync(COLR);
  for (const format of BINARY_FORMATS) {
    assertMagic(format, await fontconv.convert(colr, format, { text: "A" }));
  }
  // WOFF output keeps COLRv0 color on the way back to TTF.
  const woff = await fontconv.convert(colr, ".woff", { text: "A" });
  const fromWoff = await fontconv.getFont(
    await fontconv.convert(woff, ".ttf", { text: "A" }),
  );
  assertEquals(fromWoff.tables.colr!.baseGlyphRecords.length, 1);
  // Palettes change the SVG fills.
  const fills = (svg: string) =>
    [...svg.matchAll(/fill="([^"]*)"/g)].map((m) => m[1]).sort();
  const palette0 = fills(
    await fontconv.convert(colr, ".svg", { text: "A", palette: 0 }),
  );
  const palette1 = fills(
    await fontconv.convert(colr, ".svg", { text: "A", palette: 1 }),
  );
  assert(palette0.length > 0);
  assert(JSON.stringify(palette0) !== JSON.stringify(palette1));
  // removeColor: plain outlines, no COLR table, palette ignored.
  const plain = await fontconv.getFont(
    await fontconv.convert(colr, ".ttf", {
      text: "A",
      removeColor: true,
      palette: 1,
    }),
  );
  assertEquals(plain.tables.colr, undefined);
  // Palette on a font without COLR throws for SVG too, like
  // binary output already did.
  const roboto = Deno.readFileSync(ROBOTO);
  await assertRejects(
    () => fontconv.convert(roboto, ".svg", { text: "a", palette: 0 }),
    Error,
    "palette option requires a COLR font",
  );
  await assertRejects(
    () => fontconv.convert(roboto, ".ttf", { text: "a", palette: 0 }),
    Error,
    "palette option requires a COLR font",
  );
  // Palette is fine when the subset has no color glyph.
  assertMagic(
    ".ttf",
    await fontconv.convert(colr, ".ttf", { text: "B", palette: 0 }),
  );
  const noColor = await fontconv.getFont(
    await fontconv.convert(colr, ".ttf", { text: " " }),
  );
  assertEquals(noColor.tables.colr, undefined);
});

Deno.test("Variation instances", async () => {
  const vf = Deno.readFileSync(VF);
  const pathOf = async (options: fontconv.Options) => {
    const font = await fontconv.getFont(
      await fontconv.convert(vf, ".ttf", { text: "a", ...options }),
    );
    return font.charToGlyph("a").path.toPathData();
  };
  const regular = await pathOf({});
  const boldString = await pathOf({ variation: "wght=700" });
  const boldObject = await pathOf({ variation: { wght: 700 } });
  assert(regular !== boldString);
  assertEquals(boldString, boldObject);
  // Out-of-range values clamp to the axis maximum.
  assertEquals(
    await pathOf({ variation: "wght=99999" }),
    await pathOf({
      variation: "wght=900",
    }),
  );
  // Variation applies to SVG and WOFF2 output too.
  const svgRegular = await fontconv.convert(vf, ".svg", { text: "a" });
  const svgBold = await fontconv.convert(vf, ".svg", {
    text: "a",
    variation: "wght=700",
  });
  assert(svgRegular !== svgBold);
  assertMagic(
    ".woff2",
    await fontconv.convert(vf, ".woff2", {
      text: "a",
      variation: "wght=700",
    }),
  );
  await assertRejects(
    () => fontconv.convert(vf, ".ttf", { text: "a", variation: { wght: NaN } }),
    Error,
    "Invalid variation value",
  );
  await assertRejects(
    () =>
      fontconv.convert(Deno.readFileSync(ROBOTO), ".svg", {
        text: "a",
        variation: "wght=700",
      }),
  );
});

Deno.test("removeNotdef spellings and binary glyph 0", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  for (const options of [{ removeNotdef: true }, { removeNotDef: true }]) {
    const svg = await fontconv.convert(roboto, ".svg", {
      text: "a",
      ...options,
    });
    assert(!svg.includes("<missing-glyph"));
  }
  // Binary output always keeps glyph 0.
  const font = await fontconv.getFont(
    await fontconv.convert(roboto, ".ttf", {
      text: "a",
      removeNotdef: true,
    }),
  );
  assertEquals(font.glyphs.get(0).name, ".notdef");
});

Deno.test("Single-glyph ttf2svg options throw", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  for (
    const key of [
      "viewBox",
      "metrics",
      "width",
      "height",
      "glyphHeight",
      "translateY",
    ]
  ) {
    await assertRejects(
      () =>
        fontconv.convert(roboto, ".svg", {
          text: "a",
          [key]: 1,
        } as fontconv.Options),
      Error,
      "single-glyph SVG option",
    );
  }
});

Deno.test("CFF input and otf2ttf", async () => {
  const cff = Deno.readFileSync(CFF);
  assert(fontconv.isOTF(cff));
  for (const format of [...BINARY_FORMATS, ".svg"] as const) {
    assertMagic(
      format,
      await fontconv.convert(cff, format, { text: "A\u6F22\u3042" }),
    );
  }
  const font = await fontconv.getFont(
    await fontconv.convert(cff, ".ttf", { text: "A\u6F22\u3042" }),
  );
  for (const char of ["A", "\u6F22", "\u3042"]) {
    assert(font.charToGlyph(char).path.commands!.length > 0, char);
  }
  const ttf = fontconv.otf2ttf(cff, { text: "A" });
  assert(fontconv.isTTF(ttf));
  assertEquals(cmapKeys(await fontconv.getFont(ttf)), ["65"]);
  assert(fontconv.isTTF(fontconv.otf2ttf(cff)));
  assertThrows(
    () => fontconv.otf2ttf(new Uint8Array([1, 2, 3, 4])),
    Error,
    "Invalid font data",
  );
  assertThrows(
    () => fontconv.otf2ttf(cff, { viewBox: "expand" }),
    Error,
    "single-glyph SVG option",
  );
});

Deno.test("Malformed input errors", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  await assertRejects(
    () => fontconv.convert(new Uint8Array(0), ".ttf"),
    Error,
    "Invalid font data",
  );
  await assertRejects(
    () =>
      fontconv.convert(
        new TextEncoder().encode("not a font at all........"),
        ".ttf",
      ),
    Error,
    "Invalid font data",
  );
  await assertRejects(
    () => fontconv.convert(roboto.slice(0, 100), ".ttf", { text: "a" }),
    Error,
    "Invalid font data",
  );
  await assertRejects(() =>
    fontconv.convert(
      Deno.readFileSync(MATERIAL).slice(0, 50),
      ".ttf",
      { code: "0xe88a" },
    )
  );
  await assertRejects(() =>
    fontconv.convert(
      Deno.readFileSync("fixtures/format-check.woff").slice(0, 50),
      ".ttf",
    )
  );
  await assertRejects(() => fontconv.convert("", ".ttf"));
  await assertRejects(
    () => fontconv.convert("<html>hi</html>", ".ttf"),
    Error,
    "not an SVG font",
  );
  await assertRejects(
    () => fontconv.getFont(new Uint8Array([1, 2, 3])),
    Error,
    "Invalid font data",
  );
  await assertRejects(
    () => fontconv.getFont(Deno.readFileSync("fixtures/format-check.eot")),
    Error,
    ".eot format input is not supported",
  );
  for (const format of [".xyz", ""]) {
    await assertRejects(
      () => fontconv.convert(roboto, format as ".ttf", { text: "a" }),
      Error,
      "is not a supported format",
    );
  }
});

Deno.test("Format detection on short and string input", () => {
  const empty = new Uint8Array(0);
  assertEquals(fontconv.isTTF(empty), false);
  assertEquals(fontconv.isOTF(empty), false);
  assertEquals(fontconv.isWOFF(empty), false);
  assertEquals(fontconv.isWOFF2(empty), false);
  assertEquals(fontconv.isEOT(empty), false);
  assertEquals(fontconv.isSVG(empty), false);
  assertEquals(fontconv.isSVG("<svg/>"), true);
  assertEquals(fontconv.isTTF("not bytes"), false);
});

Deno.test("Metrics, names, and input views preserved", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  const source = await fontconv.getFont(roboto);
  const font = await fontconv.getFont(
    await fontconv.convert(roboto, ".ttf", { text: "aiW" }),
  );
  assertEquals(font.unitsPerEm, source.unitsPerEm);
  assertEquals(font.ascender, source.ascender);
  assertEquals(font.descender, source.descender);
  // Node Buffer-style view into a larger backing buffer.
  const big = new Uint8Array(roboto.length + 100);
  big.set(roboto, 50);
  const view = big.subarray(50, 50 + roboto.length);
  const fromView = await fontconv.getFont(
    await fontconv.convert(view, ".ttf", { text: "a" }),
  );
  assertEquals(cmapKeys(fromView), ["97"]);
  // Converting the same bytes twice gives independent subsets.
  const first = await fontconv.getFont(
    await fontconv.convert(roboto, ".ttf", { text: "a" }),
  );
  const second = await fontconv.getFont(
    await fontconv.convert(roboto, ".ttf", { text: "b" }),
  );
  assertEquals(cmapKeys(first), ["97"]);
  assertEquals(cmapKeys(second), ["98"]);
  // Full conversion keeps every glyph exactly once.
  const full = await fontconv.getFont(await fontconv.convert(roboto, ".ttf"));
  assertEquals(full.glyphs.length, source.glyphs.length);
  assertEquals(
    cmapKeys(full).length,
    Object.keys(source.encoding.cmap.glyphIndexMap).length,
  );
});

// --- CLI ----------------------------------------------------------

interface CliResult {
  success: boolean;
  code: number;
  stdout: string;
  stderr: string;
}

type DenoCommandFullCtor = new (
  command: string,
  options: { args: string[]; stdout: string; stderr: string },
) => {
  output(): Promise<{
    success: boolean;
    code: number;
    stdout: Uint8Array;
    stderr: Uint8Array;
  }>;
};

async function runCli(args: string[]): Promise<CliResult> {
  const Command = DenoCommand as unknown as DenoCommandFullCtor;
  const { success, code, stdout, stderr } = await new Command(
    Deno.execPath(),
    {
      args: ["run", "-A", "--min-dep-age", "0", "src/cli.ts", ...args],
      stdout: "piped",
      stderr: "piped",
    },
  ).output();
  const decoder = new TextDecoder();
  return {
    success,
    code,
    stdout: decoder.decode(stdout),
    stderr: decoder.decode(stderr),
  };
}

const cliTest = (name: string, fn: () => Promise<void>) =>
  Deno.test({
    name,
    ignore: typeof DenoCommand !== "function",
    fn,
  });

cliTest("CLI help and version", async () => {
  const help = await runCli(["--help"]);
  assert(help.success);
  assert(help.stdout.includes("Usage: fontconv"));
  assert(help.stdout.includes("--remove-ligatures"));
  const version = await runCli(["--version"]);
  assert(version.success);
  assertEquals(version.stdout.trim(), "0.1.0");
});

cliTest("CLI argument errors are clean", async () => {
  const missing = await runCli([]);
  assert(!missing.success);
  assert(missing.stderr.includes("missing required argument"));
  const unknown = await runCli(["--no-such-flag", "in.ttf", "out.ttf"]);
  assert(!unknown.success);
  const noInput = await runCli(["/nonexistent.ttf", "/tmp/out.ttf"]);
  assert(!noInput.success);
  assert(noInput.stderr.includes("fontconv:"));
  assert(!noInput.stderr.includes("Uncaught"), noInput.stderr);
  const dir = await Deno.makeTempDir();
  try {
    const badExt = await runCli([ROBOTO, `${dir}/out.xyz`]);
    assert(!badExt.success);
    assert(badExt.stderr.includes(".xyz is not a supported format"));
    assert(!badExt.stderr.includes("Uncaught"), badExt.stderr);
    const badPalette = await runCli([
      "--palette",
      "abc",
      COLR,
      `${dir}/out.svg`,
    ]);
    assert(!badPalette.success);
    assert(badPalette.stderr.includes("fontconv:"));
    const eotInput = await runCli([
      "fixtures/format-check.eot",
      `${dir}/out.ttf`,
    ]);
    assert(!eotInput.success);
    assert(eotInput.stderr.includes(".eot format input is not supported"));
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

cliTest("CLI conversion flags", async () => {
  const dir = await Deno.makeTempDir();
  try {
    const cases: [string[], string, (out: Uint8Array | string) => void][] = [
      [
        ["--text", "ab", ROBOTO, `${dir}/text.ttf`],
        `${dir}/text.ttf`,
        (out) => assert(fontconv.isTTF(out as Uint8Array)),
      ],
      [
        ["--code", "0x61,98", ROBOTO, `${dir}/code.woff2`],
        `${dir}/code.woff2`,
        (out) => assert(fontconv.isWOFF2(out as Uint8Array)),
      ],
      [
        ["--name", "alarm", BOOTSTRAP, `${dir}/name.woff`],
        `${dir}/name.woff`,
        (out) => assert(fontconv.isWOFF(out as Uint8Array)),
      ],
      [
        ["--ligature", "home", MATERIAL, `${dir}/lig.otf`],
        `${dir}/lig.otf`,
        (out) => assert(fontconv.isOTF(out as Uint8Array)),
      ],
      [
        [
          "--code",
          "0xe88a",
          "--remove-ligatures",
          MATERIAL,
          `${dir}/nolig.ttf`,
        ],
        `${dir}/nolig.ttf`,
        (out) => assert(fontconv.isTTF(out as Uint8Array)),
      ],
      [
        ["--text", "A", "--remove-ivd", IVD, `${dir}/noivd.ttf`],
        `${dir}/noivd.ttf`,
        (out) => assertEquals(collectIvdEntries(out as Uint8Array).length, 0),
      ],
      [
        ["--text", "A", "--remove-color", COLR, `${dir}/plain.svg`],
        `${dir}/plain.svg`,
        (out) => assert(!(out as string).includes("fill=")),
      ],
      [
        ["--text", "A", "--palette", "1", COLR, `${dir}/color.svg`],
        `${dir}/color.svg`,
        (out) => assert((out as string).includes("fill=")),
      ],
      [
        ["--text", "a", "--remove-notdef", ROBOTO, `${dir}/nonotdef.svg`],
        `${dir}/nonotdef.svg`,
        (out) => assert(!(out as string).includes("<missing-glyph")),
      ],
    ];
    for (const [args, outPath, check] of cases) {
      const result = await runCli(args);
      assert(result.success, `${args.join(" ")}: ${result.stderr}`);
      check(
        outPath.endsWith(".svg")
          ? Deno.readTextFileSync(outPath)
          : Deno.readFileSync(outPath),
      );
    }
    // --text-file and glyph content of a subset.
    await Deno.writeTextFile(`${dir}/chars.lst`, "a\nb\n");
    const fromFile = await runCli([
      "--text-file",
      `${dir}/chars.lst`,
      ROBOTO,
      `${dir}/from-file.ttf`,
    ]);
    assert(fromFile.success, fromFile.stderr);
    const font = await fontconv.getFont(
      Deno.readFileSync(`${dir}/from-file.ttf`),
    );
    assertEquals(cmapKeys(font), ["97", "98"]);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("Audit fixes: format, unknown options, woff flavor", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  // Format is case-insensitive and the dot is optional.
  assert(fontconv.isTTF(await fontconv.convert(roboto, "TTF", { text: "a" })));
  // A typo'd option must not silently convert the full font.
  await assertRejects(
    // deno-lint-ignore no-explicit-any
    () => fontconv.convert(roboto, ".ttf", { texxt: "a" } as any),
    Error,
    'Unknown option "texxt"',
  );
  // WOFF flavor must match the embedded outlines (glyf, not CFF).
  const woff = await fontconv.convert(roboto, ".woff", { text: "a" });
  const flavor = new DataView(woff.buffer, woff.byteOffset).getUint32(4);
  assertEquals(flavor, 0x00010000);
  const back = await fontconv.getFont(woff);
  assertEquals(cmapKeys(back), ["97"]);
  // SVG passed as bytes is detected by content.
  const svg = await fontconv.convert(roboto, ".svg", { text: "a" });
  const fromSvgBytes = await fontconv.convert(
    new TextEncoder().encode(svg),
    ".ttf",
    { text: "a" },
  );
  assert(fontconv.isTTF(fromSvgBytes));
  // palette on a COLR font with a non-color subset is a no-op.
  const colr = Deno.readFileSync(COLR);
  await fontconv.convert(colr, ".ttf", { text: " ", palette: 0 });
  await assertRejects(
    () => fontconv.convert(colr, ".ttf", { text: " ", palette: 99 }),
    Error,
    "out of range",
  );
});

Deno.test("Audit fixes: IVD default UVS kept", async () => {
  const ivd = Deno.readFileSync(IVD);
  const out = await fontconv.convert(ivd, ".ttf", { text: "Aac" });
  // cmap14 subtable exists and mentions the default sequence base.
  const { parseCmap14 } = await import("@marmooo/ttf2svg");
  const cmap14 = parseCmap14(out);
  let defaults = 0;
  for (const { defaultRanges } of cmap14.values()) {
    defaults += defaultRanges.length;
  }
  assert(defaults > 0, "default UVS ranges preserved");
});
