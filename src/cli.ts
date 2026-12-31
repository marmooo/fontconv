import { extname } from "@std/path";
import { Command } from "commander";
import { convert } from "./mod.ts";
import type { Options } from "./types.ts";

const program = new Command();
program
  .name("fontconv")
  .description(
    "Convert and compress fonts (.ttf, .otf, .eot, .svg, .woff, .woff2).",
  )
  .version("0.1.0");
program
  .argument("<input>", 'Path of input font file ("-" for stdin)')
  .argument("<output>", 'Path of output font file ("-" for stdout)')
  .option(
    "--format <format>",
    "output format: ttf, otf, eot, svg, woff, woff2 " +
      "(default: output extension; required for stdout)",
  )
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
const { format: formatOption, ...options } = program.opts<
  Options & { format?: string }
>();

const FORMATS = [".ttf", ".otf", ".eot", ".svg", ".woff", ".woff2"];

function outputFormat(): string {
  if (formatOption !== undefined) {
    const format = formatOption.trim().toLowerCase();
    const dotted = format.startsWith(".") ? format : `.${format}`;
    if (!FORMATS.includes(dotted)) {
      throw new Error(
        `${formatOption} is not a supported format ` +
          `(use ${FORMATS.map((f) => f.slice(1)).join(", ")})`,
      );
    }
    return dotted;
  }
  if (outPath === "-") {
    throw new Error("--format is required when output is stdout (-)");
  }
  return extname(outPath).toLowerCase();
}

async function readStdin(): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of Deno.stdin.readable) {
    chunks.push(chunk);
    total += chunk.length;
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

function writeStdout(bytes: Uint8Array) {
  let offset = 0;
  while (offset < bytes.length) {
    offset += Deno.stdout.writeSync(bytes.subarray(offset));
  }
}

async function main() {
  const outFormat = outputFormat();
  for (
    const key of ["textFile", "codeFile", "nameFile", "ligatureFile"] as const
  ) {
    if (options[key] === "-") {
      throw new Error(
        `--${key.replace("File", "-file")} - is not supported: ` +
          "stdin is the input font",
      );
    }
  }
  // Refuse in-place conversion: a successful subset would
  // irreversibly destroy the input (symlinks included).
  if (inPath !== "-" && outPath !== "-") {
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
  }
  const inBytes = inPath === "-"
    ? await readStdin()
    : Deno.readFileSync(inPath);
  const isSvg = /^\s*(<\?xml|<svg|<!DOCTYPE)/.test(
    new TextDecoder().decode(inBytes.subarray(0, 4096)),
  );
  const inFont = isSvg ? new TextDecoder().decode(inBytes) : inBytes;
  const outFont = await convert(inFont, outFormat, options);
  if (outPath === "-") {
    writeStdout(
      outFormat === ".svg"
        ? new TextEncoder().encode(outFont as string)
        : outFont as Uint8Array,
    );
  } else if (outFormat === ".svg") {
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
