import { extname } from "@std/path";
import { Command } from "commander";
import { convert } from "./mod.js";

const program = new Command();
program
  .name("fontconv")
  .description(
    "Convert and compress fonts (.ttf, .otf, .eot, .svg, .woff, .woff2).",
  )
  .version("0.1.0");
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
    "CPAL palette index (.svg output)",
    (v) => Number(v),
  )
  .option(
    "--variation <string>",
    "variable font instance, e.g. wght=700,opsz=14",
  );
program.parse();

const inPath = program.args[0];
const outPath = program.args[1];
const options = program.opts();

async function main() {
  const inFormat = extname(inPath);
  const inFont = (inFormat === ".svg")
    ? Deno.readTextFileSync(inPath)
    : Deno.readFileSync(inPath);
  const outFormat = extname(outPath);
  const outFont = await convert(inFont, outFormat, options);
  if (outFormat === ".svg") {
    Deno.writeTextFileSync(outPath, outFont);
  } else {
    Deno.writeFileSync(outPath, outFont);
  }
}

main();
