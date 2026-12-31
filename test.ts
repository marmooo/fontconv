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

// --- Audit v8/v9: COLR rebuild, metadata, CLI, fuzz -----

function tableBytes(bytes: Uint8Array, tag: string): Uint8Array | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < view.getUint16(4, false); i++) {
    const o = 12 + i * 16;
    const name = String.fromCharCode(
      bytes[o],
      bytes[o + 1],
      bytes[o + 2],
      bytes[o + 3],
    );
    if (name === tag) {
      const offset = view.getUint32(o + 8, false);
      return bytes.slice(offset, offset + view.getUint32(o + 12, false));
    }
  }
  return undefined;
}

// Every glyph id a COLR table references (v0 bases/layers, v1
// bases, PaintGlyph/PaintColrGlyph, clip ranges), by walking
// the reachable paint graph.
function colrGlyphIds(bytes: Uint8Array): number[] {
  const colr = tableBytes(bytes, "COLR");
  if (!colr) return [];
  const v = new DataView(colr.buffer, colr.byteOffset, colr.byteLength);
  const u8 = (o: number) => v.getUint8(o);
  const u16 = (o: number) => v.getUint16(o, false);
  const u24 = (o: number) => (v.getUint8(o) << 16) | v.getUint16(o + 1, false);
  const u32 = (o: number) => v.getUint32(o, false);
  const ids: number[] = [];
  const numBase = u16(2);
  const baseOff = u32(4);
  const layerOff = u32(8);
  for (let i = 0; i < numBase; i++) {
    const o = baseOff + i * 6;
    ids.push(u16(o));
    for (let j = 0; j < u16(o + 4); j++) {
      ids.push(u16(layerOff + (u16(o + 2) + j) * 4));
    }
  }
  if (u16(0) < 1 || colr.length < 34) return ids;
  const layerPaints: number[] = [];
  const layerListOff = u32(18);
  if (layerListOff) {
    for (let i = 0; i < u32(layerListOff); i++) {
      layerPaints.push(layerListOff + u32(layerListOff + 4 + i * 4));
    }
  }
  const visited = new Set<number>();
  const walk = (offset: number) => {
    if (offset <= 0 || offset >= colr.length || visited.has(offset)) return;
    visited.add(offset);
    const format = u8(offset);
    if (format === 1) {
      for (let i = 0; i < u8(offset + 1); i++) {
        walk(layerPaints[u32(offset + 2) + i]);
      }
    } else if (format === 10) {
      ids.push(u16(offset + 4));
      walk(offset + u24(offset + 1));
    } else if (format === 11) {
      ids.push(u16(offset + 1));
    } else if (format >= 12 && format <= 31) {
      walk(offset + u24(offset + 1));
    } else if (format === 32) {
      walk(offset + u24(offset + 1));
      walk(offset + u24(offset + 5));
    }
  };
  const baseListOff = u32(14);
  if (baseListOff) {
    for (let i = 0; i < u32(baseListOff); i++) {
      const o = baseListOff + 4 + i * 6;
      ids.push(u16(o));
      walk(baseListOff + u32(o + 2));
    }
  }
  const clipOff = u32(22);
  if (clipOff) {
    for (let i = 0; i < u32(clipOff + 1); i++) {
      const o = clipOff + 5 + i * 7;
      ids.push(u16(o), u16(o + 2));
    }
  }
  return ids;
}

Deno.test("COLR subset rebuilds only reachable paints", async () => {
  const colr = Deno.readFileSync(COLR);
  const sourceColr = tableBytes(colr, "COLR")!;
  assertEquals(sourceColr.length, 453);
  const normalize = (svg: string) =>
    [...svg.matchAll(/fill="[^"]*"/g)].map((m) =>
      m[0].replace(/url\(#grad\d+\)/, "url(#grad)")
    ).join(",");
  for (const char of "ABCDEFGHIJK") {
    const out = new Uint8Array(
      await fontconv.convert(colr, ".ttf", { text: char }),
    );
    const font = await fontconv.getFont(out);
    const outColr = tableBytes(out, "COLR");
    if (char === "G") {
      assertEquals(outColr, undefined); // no color glyph selected
      continue;
    }
    assertExists(outColr);
    // The whole source table used to be copied verbatim.
    assert(
      outColr.length < sourceColr.length,
      `${char}: COLR ${outColr.length} !< ${sourceColr.length}`,
    );
    // No stale source glyph ids anywhere in the graph.
    for (const gid of colrGlyphIds(out)) {
      assert(gid < font.glyphs.length!, `${char}: stale gid ${gid}`);
    }
    // Rendering is unchanged (fills, modulo gradient ids).
    const before = await fontconv.convert(colr, ".svg", { text: char });
    const after = await fontconv.convert(out, ".svg", { text: char });
    assertEquals(normalize(after), normalize(before), char);
    // Re-subsetting the subset keeps working and does not grow.
    const again = new Uint8Array(
      await fontconv.convert(out, ".ttf", { text: char }),
    );
    assert(tableBytes(again, "COLR")!.length <= outColr.length, char);
  }
  // A v0-only subset is a version 0 table with just its records.
  const a = new Uint8Array(await fontconv.convert(colr, ".ttf", { text: "A" }));
  const aColr = tableBytes(a, "COLR")!;
  assertEquals(new DataView(aColr.buffer).getUint16(0, false), 0);
  assertEquals(aColr.length, 14 + 6 + 3 * 4);
  // Full conversion keeps every paint (no shrink, no loss).
  const full = new Uint8Array(await fontconv.convert(colr, ".ttf"));
  assertEquals(tableBytes(full, "COLR")!.length, sourceColr.length);
  for (const gid of colrGlyphIds(full)) {
    assert(gid < (await fontconv.getFont(full)).glyphs.length!);
  }
});

Deno.test("Metadata tables preserved (OS/2, name, head, hhea, post)", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  const source = await fontconv.getFont(roboto);
  for (const format of [".ttf", ".otf", ".woff2"] as const) {
    const out = new Uint8Array(
      await fontconv.convert(roboto, format, { text: "abc" }),
    );
    // woff2 needs decompression to inspect tables; getFont does it.
    const font = await fontconv.getFont(out);
    const os2 = font.tables.os2!;
    const srcOs2 = source.tables.os2!;
    assertEquals(os2.version, srcOs2.version, format);
    assertEquals(os2.usWeightClass, 400, format); // writer said 500
    assertEquals(os2.fsType, srcOs2.fsType, format);
    assertEquals(os2.panose, srcOs2.panose, format);
    assertEquals(os2.achVendID, "GOOG", format); // writer said XXXX
    assertEquals(os2.sTypoAscender, srcOs2.sTypoAscender, format);
    assertEquals(os2.usWinAscent, srcOs2.usWinAscent, format);
    assertEquals(os2.sCapHeight, srcOs2.sCapHeight, format);
    assertEquals(os2.ulUnicodeRange1, srcOs2.ulUnicodeRange1, format);
    // First/last describe the subset, not the source.
    assertEquals(os2.usFirstCharIndex, 0x61, format);
    assertEquals(os2.usLastCharIndex, 0x63, format);
    assertEquals(font.tables.head!.fontRevision, 3.009, format);
    assertEquals(font.tables.head!.created, source.tables.head!.created);
    assertEquals(font.tables.hhea!.ascender, source.tables.hhea!.ascender);
    assertEquals(
      font.tables.hhea!.advanceWidthMax,
      source.tables.hhea!.advanceWidthMax,
    );
    assertEquals(font.tables.hhea!.numberOfHMetrics, font.glyphs.length);
    assertEquals(font.tables.post!.underlinePosition, -150, format);
    if (format !== ".woff2") {
      // name table is byte-identical to the source (no
      // synthesized uniqueID/preferred records, no ltag).
      assertEquals(tableBytes(out, "name"), tableBytes(roboto, "name"));
      assertEquals(tableBytes(out, "ltag"), undefined);
      assertExists(tableBytes(out, "gasp"));
    }
  }
  // fsType is the embedding licence: COLR fixture says 4.
  const colrOut = await fontconv.getFont(
    await fontconv.convert(Deno.readFileSync(COLR), ".ttf", { text: "A" }),
  );
  assertEquals(colrOut.tables.os2!.fsType, 4);
  assertEquals(colrOut.tables.os2!.usWeightClass, 400);
  // CFF input keeps its metadata through glyf conversion.
  const cffOut = await fontconv.getFont(
    await fontconv.convert(Deno.readFileSync(CFF), ".ttf", { text: "A" }),
  );
  assertEquals(cffOut.tables.os2!.achVendID, "ADBO");
  assertEquals(cffOut.tables.post!.underlinePosition, -125);
  // WOFF input (no raw tables): OS/2/head/hhea/post rebuilt
  // from the parsed tables, not writer defaults.
  const woffOut = await fontconv.getFont(
    await fontconv.convert(
      Deno.readFileSync("fixtures/format-check.woff"),
      ".ttf",
      { code: "0xe88a" },
    ),
  );
  assertEquals(woffOut.tables.os2!.achVendID, "PfEd");
  assertEquals(woffOut.tables.os2!.usWeightClass, 400);
  assertEquals(woffOut.tables.post!.underlinePosition, 5);
  // A baked wght instance updates weight class and macStyle.
  const bold = await fontconv.getFont(
    await fontconv.convert(Deno.readFileSync(VF), ".ttf", {
      text: "a",
      variation: "wght=700",
    }),
  );
  assertEquals(bold.tables.os2!.usWeightClass, 700);
  assertEquals(bold.tables.head!.macStyle & 1, 1);
  assert(bold.tables.os2!.fsSelection & 0x0020);
});

cliTest("CLI is file-only (no stdin/stdout, no --format)", async () => {
  const help = await runCli(["--help"]);
  assert(help.success);
  assert(!help.stdout.includes("--format"), help.stdout);
  assert(!help.stdout.includes("stdin"), help.stdout);
  assert(!help.stdout.includes("stdout"), help.stdout);
  const dir = await Deno.makeTempDir();
  try {
    // "-" is a plain (missing) file path now, not a stream.
    const dash = await runCli(["--text", "a", "-", `${dir}/out.ttf`]);
    assert(!dash.success);
    assert(dash.stderr.includes("fontconv:"), dash.stderr);
    assert(!dash.stderr.includes("Uncaught"), dash.stderr);
    const format = await runCli([
      "--format",
      "woff2",
      ROBOTO,
      `${dir}/out.woff2`,
    ]);
    assert(!format.success);
    assert(format.stderr.includes("unknown option"), format.stderr);
    // Output format comes from the extension, case-insensitively.
    const upper = await runCli(["--text", "a", ROBOTO, `${dir}/out.TTF`]);
    assert(upper.success, upper.stderr);
    assert(fontconv.isTTF(Deno.readFileSync(`${dir}/out.TTF`)));
    const noExt = await runCli(["--text", "a", ROBOTO, `${dir}/out`]);
    assert(!noExt.success);
    assert(noExt.stderr.includes("not a supported format"), noExt.stderr);
    // In-place conversion is refused and leaves the input intact.
    const inPlace = `${dir}/in.ttf`;
    Deno.copyFileSync(ROBOTO, inPlace);
    const before = Deno.readFileSync(inPlace);
    const same = await runCli(["--text", "a", inPlace, inPlace]);
    assert(!same.success);
    assert(same.stderr.includes("same file"), same.stderr);
    assertEquals(Deno.readFileSync(inPlace), before);
  } finally {
    await Deno.remove(dir, { recursive: true });
  }
});

Deno.test("Verbatim glyf: composites keep components, no instructions", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  // U+00E9 (e-acute) is a composite of e + acute in Roboto,
  // with hinting instructions in the source records.
  const out = new Uint8Array(
    await fontconv.convert(roboto, ".ttf", {
      text: "\u00e9",
      removeLigatures: true,
    }),
  );
  const font = await fontconv.getFont(out);
  // .notdef + e-acute + its two component glyphs.
  assertEquals(font.glyphs.length, 4);
  assertEquals(cmapKeys(font), ["233"]);
  const source = await fontconv.getFont(roboto);
  assertEquals(
    font.charToGlyph("\u00e9").advanceWidth,
    source.charToGlyph("\u00e9").advanceWidth,
  );
  assertEquals(
    font.charToGlyph("\u00e9").path.commands,
    source.charToGlyph("\u00e9").path.commands,
  );
  // No glyph record carries instructions, and maxp says so.
  const glyf = tableBytes(out, "glyf")!;
  const loca = tableBytes(out, "loca")!;
  const locaView = new DataView(loca.buffer, loca.byteOffset);
  const glyfView = new DataView(glyf.buffer, glyf.byteOffset);
  for (let i = 0; i < font.glyphs.length!; i++) {
    const start = locaView.getUint32(i * 4, false);
    const end = locaView.getUint32((i + 1) * 4, false);
    if (start === end) continue;
    const contours = glyfView.getInt16(start, false);
    if (contours > 0) {
      assertEquals(
        glyfView.getUint16(start + 10 + contours * 2, false),
        0,
        `glyph ${i} instructions`,
      );
    } else {
      // Composite: WE_HAVE_INSTRUCTIONS (0x0100) is cleared.
      let pos = start + 10;
      for (;;) {
        const flags = glyfView.getUint16(pos, false);
        assertEquals(flags & 0x0100, 0, `glyph ${i} instruction flag`);
        pos += 4 + (flags & 0x0001 ? 4 : 2);
        if (flags & 0x0008) pos += 2;
        else if (flags & 0x0040) pos += 4;
        else if (flags & 0x0080) pos += 8;
        if (!(flags & 0x0020)) break;
      }
    }
  }
  const maxp = tableBytes(out, "maxp")!;
  const maxpView = new DataView(maxp.buffer, maxp.byteOffset);
  assertEquals(maxpView.getUint16(4, false), 4); // numGlyphs
  assert(maxpView.getUint16(10, false) > 0); // maxCompositePoints
  assertEquals(maxpView.getUint16(14, false), 1); // maxZones
  assertEquals(maxpView.getUint16(26, false), 0); // maxSizeOfInstructions
  assertEquals(maxpView.getUint16(28, false), 2); // maxComponentElements
  // Roundtrip: re-subsetting the verbatim output still works.
  const again = await fontconv.getFont(
    await fontconv.convert(out, ".ttf", {
      text: "\u00e9",
      removeLigatures: true,
    }),
  );
  assertEquals(cmapKeys(again), ["233"]);
  assert(again.charToGlyph("\u00e9").path.commands!.length > 0);
});

Deno.test("sfnt checksum adjustment is exact", async () => {
  const roboto = Deno.readFileSync(ROBOTO);
  for (const format of [".ttf", ".otf"] as const) {
    const out = new Uint8Array(
      await fontconv.convert(roboto, format, { text: "abc\u00e9" }),
    );
    let sum = 0;
    const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
    for (let i = 0; i + 4 <= out.length; i += 4) {
      sum = (sum + view.getUint32(i, false)) >>> 0;
    }
    assertEquals(sum, 0xb1b0afba, format);
  }
});

// Deterministic PRNG so fuzz failures reproduce.
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

Deno.test("Fuzz: random subset roundtrips keep glyphs and advances", async () => {
  const rand = mulberry32(0xC0FFEE);
  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(rand() * items.length)];
  const pools: {
    file: string;
    codes: number[];
    extra?: fontconv.Options[];
  }[] = [
    {
      file: ROBOTO,
      codes: [..."abcXYZ019 .,;:!?@#%&*()[]{}<>|/\\'\"`~^_+-="].map((c) =>
        c.codePointAt(0)!
      ),
    },
    { file: BOOTSTRAP, codes: [0xf102, 0xf1c9, 0xf213, 0xf309, 0xf406] },
    { file: MATERIAL, codes: [0xe88a, 0xe5d2, 0xe87d, 0xe8b8] },
    {
      file: COLR,
      codes: [..."ABCDEFGHIJK"].map((c) => c.codePointAt(0)!),
      extra: [{}, { removeColor: true }, { palette: 1 }],
    },
    {
      file: IVD,
      codes: [..."Aac"].map((c) => c.codePointAt(0)!),
      extra: [{}, { removeIvd: true }],
    },
    { file: CFF, codes: [0x20, 0x41, 0x3042, 0x6f22] },
    {
      file: VF,
      codes: [0x20, 0x41, 0x52, 0x61, 0x67],
      extra: [{}, { variation: "wght=700" }],
    },
  ];
  const formats = [".ttf", ".otf", ".woff", ".woff2"] as const;
  for (let iteration = 0; iteration < 48; iteration++) {
    const pool = pick(pools);
    const bytes = Deno.readFileSync(pool.file);
    const source = await fontconv.getFont(bytes);
    const count = 1 + Math.floor(rand() * 4);
    const codes = [
      ...new Set(
        Array.from({ length: count }, () => pick(pool.codes)),
      ),
    ];
    const options: fontconv.Options = {
      code: codes.map((c) => `0x${c.toString(16)}`).join(","),
      ...(pool.extra ? pick(pool.extra) : {}),
      ...(rand() < 0.25 ? { removeLigatures: true } : {}),
    };
    let current: Uint8Array = bytes;
    let advances: Map<number, number> | undefined;
    const steps = 1 + Math.floor(rand() * 3);
    for (let step = 0; step < steps; step++) {
      const format = pick(formats);
      // A baked variation instance is no longer a variable
      // font; later steps must not re-apply the option.
      const stepOptions = step === 0
        ? options
        : { ...options, variation: undefined };
      const out = new Uint8Array(
        await fontconv.convert(current, format, stepOptions),
      );
      assertMagic(format, out);
      const font = await fontconv.getFont(out);
      const label = `${pool.file} iter=${iteration} step=${step} ${format} ${
        JSON.stringify(options)
      }`;
      for (const code of codes) {
        const gid = font.encoding.cmap.glyphIndexMap[code];
        assert(gid !== undefined && gid > 0, `${label}: cmap ${code}`);
        const glyph = font.glyphs.get(gid);
        if (!options.variation && step === 0) {
          const sourceGlyph = source.glyphs.get(
            source.encoding.cmap.glyphIndexMap[code],
          );
          assertEquals(glyph.advanceWidth, sourceGlyph.advanceWidth, label);
        }
        advances ??= new Map();
        if (advances.has(code)) {
          assertEquals(glyph.advanceWidth, advances.get(code), label);
        } else advances.set(code, glyph.advanceWidth);
      }
      // COLR references never point outside the subset.
      if (format === ".ttf" || format === ".otf") {
        for (const gid of colrGlyphIds(out)) {
          assert(gid < font.glyphs.length!, `${label}: COLR gid ${gid}`);
        }
      }
      current = out;
    }
    // Final SVG rendering contains every selected character.
    const svg = await fontconv.convert(current, ".svg", {
      ...options,
      variation: undefined,
    });
    for (const code of codes) {
      const char = String.fromCodePoint(code);
      if (!/[&<>"']/.test(char)) {
        assert(svg.includes(`unicode="${char}"`), `svg ${pool.file} ${code}`);
      }
    }
  }
});

Deno.test("Fuzz: mutated and truncated inputs fail cleanly", async () => {
  const rand = mulberry32(0xBAD5EED);
  const fixtures = [COLR, "fixtures/format-check.ttf", IVD];
  for (let iteration = 0; iteration < 60; iteration++) {
    const bytes = Deno.readFileSync(
      fixtures[iteration % fixtures.length],
    ).slice();
    if (rand() < 0.3) {
      // Truncation.
      const cut = Math.floor(rand() * bytes.length);
      const truncated = bytes.slice(0, cut);
      try {
        const out = await fontconv.convert(truncated, ".ttf", { text: "Aa" });
        await fontconv.getFont(out as Uint8Array);
      } catch (error) {
        assert(error instanceof Error, `truncated ${cut}: ${error}`);
      }
      continue;
    }
    const flips = 1 + Math.floor(rand() * 8);
    for (let i = 0; i < flips; i++) {
      bytes[Math.floor(rand() * bytes.length)] = Math.floor(rand() * 256);
    }
    try {
      const out = await fontconv.convert(bytes, ".ttf", { text: "Aa" });
      // A conversion that succeeds must produce a parseable font.
      const font = await fontconv.getFont(out as Uint8Array);
      assert(font.glyphs.length! >= 1);
    } catch (error) {
      assert(error instanceof Error, `mutated iter=${iteration}: ${error}`);
      assert(
        !(error instanceof RangeError),
        `mutated iter=${iteration}: leaked RangeError ${error}`,
      );
    }
  }
});

Deno.test("Out-of-order selection keeps outlines with their glyphs", async () => {
  // Selection order differs from source glyph order; encoding
  // sorted by source index used to swap outlines/advances.
  const cff = Deno.readFileSync(CFF);
  const options = { code: "0x20,0x6f22,0x41" };
  for (const format of [".ttf", ".otf", ".woff", ".woff2"] as const) {
    const out = await fontconv.getFont(
      await fontconv.convert(cff, format, options),
    );
    assertEquals(out.charToGlyph(" ").advanceWidth, 224, format);
    assertEquals(out.charToGlyph(" ").path.commands!.length, 0, format);
    assertEquals(out.charToGlyph("漢").advanceWidth, 1000, format);
    assert(out.charToGlyph("漢").path.commands!.length > 50, format);
    assertEquals(out.charToGlyph("A").advanceWidth, 608, format);
    assert(
      out.charToGlyph("A").path.commands!.length <
        out.charToGlyph("漢").path.commands!.length,
      format,
    );
  }
});
