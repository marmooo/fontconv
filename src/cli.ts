import { Command } from "commander";
import { convert } from "./mod.ts";
import type { Options } from "./types.ts";

const program = new Command();
program
  .name("fontconv")
  .description(
    "Convert and compress fonts (.ttf, .otf, .eot, .svg, .woff, .woff2).",
  )
  .version("0.1.1");
program
  .argument("<input>", "Path of input font file")
  .argument("<output>", "Path of output font file")
  .option("--text <string>", "characters to compress")
  .option(
    "--text-file <path>",
    "Path of line separated character file to compress",
  )
  .option("--code <string>", "comma separated codepoints to compress")
  .option(
    "--code-file <path>",
    "Path of line separated codepoint file to compress",
  )
  .option("--name <string>", "comma separated glyph names to compress")
  .option(
    "--name-file <path>",
    "Path of line separated glyph name file to compress",
  )
  .option("--ligature <string>", "comma separated ligatures to compress")
  .option(
    "--ligature-file <path>",
    "Path of line separated ligature file to compress",
  )
  .option(
    "--remove-ligatures",
    "remove ligatures associated with the glyphs",
  )
  .option("--remove-notdef", "remove .notdef glyph (.svg output)")
  .option("--remove-ivd", "remove IVD variation sequences")
  .option("--remove-color", "remove COLR color (plain outlines)")
  .option(
    "--palette <number>",
    "CPAL palette index",
    (v: string) => Number(v),
  )
  .option(
    "--variation <string>",
    "variable font instance, e.g. wght=700,opsz=14",
  );
program.parse();

const inPath = program.args[0];
const outPath = program.args[1];
const options = program.opts<Options>();

// Extension of the output path, dot included ("" when there is
// none). Local instead of @std/path: that one helper pulled the
// whole @std/path tree into the published npm package.
function extname(path: string): string {
  const base = path.slice(
    Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1,
  );
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot) : "";
}

async function main() {
  const outFormat = extname(outPath).toLowerCase();
  // Refuse in-place conversion: a successful subset would
  // irreversibly destroy the input (symlinks included).
  try {
    const [a, b] = [Deno.statSync(inPath), Deno.statSync(outPath)];
    if (a.dev === b.dev && a.ino === b.ino && a.ino !== null) {
      throw new Error("input and output are the same file");
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("same file")) {
      throw error;
    }
    // output may not exist yet; input errors surface on read
  }
  const inBytes = Deno.readFileSync(inPath);
  const isSvg = /^\s*(<\?xml|<svg|<!DOCTYPE)/.test(
    new TextDecoder().decode(inBytes.subarray(0, 4096)),
  );
  const inFont = isSvg ? new TextDecoder().decode(inBytes) : inBytes;
  const outFont = await convert(inFont, outFormat, options);
  if (outFormat === ".svg") {
    Deno.writeTextFileSync(outPath, outFont as string);
  } else {
    Deno.writeFileSync(outPath, outFont as Uint8Array);
  }
}

main().catch((error: unknown) => {
  console.error(
    `fontconv: ${error instanceof Error ? error.message : String(error)}`,
  );
  Deno.exit(1);
});
