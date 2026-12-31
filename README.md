# fontconv

Convert and compress fonts (.ttf, .otf, .eot, .svg, .woff, .woff2).

## Installation

### Deno

```sh
deno install -fr -RWE -g npm:fontconv
```

### Node

```sh
npm install fontconv -g
```

## Usage

```ts
import { convert } from "npm:fontconv";

const inFont = Deno.readFileSync("in.ttf");
const outFont = await convert(inFont, ".woff2", { text: "abcdef" });
Deno.writeFileSync("out.woff2", outFont);
```

`convert(font, format, options)`: `font` is the font bytes (`Uint8Array`; SVG
fonts may also be passed as a string), `format` is `".ttf"` / `".otf"` /
`".eot"` / `".svg"` / `".woff"` / `".woff2"` (case-insensitive, dot optional).
Options: one glyph selector (`text` / `code` / `name` / `ligature`, or the
`*File` variants; no selector converts the whole font) plus `removeLigatures`,
`removeNotdef`, `removeIvd`, `removeColor`, `palette`, and `variation`. Unknown
options throw. EOT is output-only. Also exported: `getFont`, `otf2ttf`,
`getNameMap`, `getLigatureMap`, and the `isTTF` / `isOTF` / `isEOT` / `isSVG` /
`isWOFF` / `isWOFF2` magic checks.

### CLI

```text
Usage: fontconv [options] <input> <output>

Convert and compress fonts (.ttf, .otf, .eot, .svg, .woff, .woff2).

Arguments:
  input                   Path of input font file ("-" for stdin)
  output                  Path of output font file ("-" for stdout)

Options:
  -V, --version           output the version number
  --format <format>       output format: ttf, otf, eot, svg, woff, woff2
                          (default: output extension; required for stdout)
  --text <string>         characters to compress
  --text-file <path>      Path of line separated character file to compress
  --code <string>         comma separated codepoints to compress
  --code-file <path>      Path of line separated codepoint file to compress
  --name <string>         comma separated glyph names to compress
  --name-file <path>      Path of line separated glyph name file to compress
  --ligature <string>     comma separated ligatures to compress
  --ligature-file <path>  Path of line separated ligature file to compress
  --remove-ligatures      remove ligatures associated with the glyphs
  --remove-notdef         remove .notdef glyph (.svg output)
  --remove-ivd            remove IVD variation sequences
  --remove-color          remove COLR color (plain outlines)
  --palette <number>      CPAL palette index
  --variation <string>    variable font instance, e.g. wght=700,opsz=14
  -h, --help              display help for command
```

### Examples

```sh
fontconv in.ttf out.woff
fontconv in.woff2 out.otf
fontconv --text abcdef in.ttf out.woff2
fontconv --text-file characters.lst in.ttf out.woff2
fontconv --code 0x61,98 in.ttf out.woff2
fontconv --code-file codepoints.lst in.ttf out.woff2
fontconv --name alarm,box in.otf out.woff
fontconv --name-file names.lst in.otf out.woff
fontconv --ligature home,menu --remove-ligatures in.otf out.woff
fontconv --ligature-file ligatures.lst in.otf out.woff
fontconv --variation wght=700 in.ttf out.woff2
fontconv --palette 1 in.ttf out.svg
cat in.ttf | fontconv --text abcdef --format woff2 - - > out.woff2
```

Input/output `-` mean stdin/stdout; the input format is sniffed from the bytes,
and `--format` selects the output format (required for stdout, otherwise it
overrides the output extension). Selector files (`--text-file` etc.) cannot be
`-`.

`codepoints.lst`

```text
0xe88a
59448
```

## Options from @marmooo/ttf2svg

| Option            | .svg              | .ttf/.otf/.woff/.woff2/.eot    |
| ----------------- | ----------------- | ------------------------------ |
| `variation`       | instance outlines | baked into outlines/advances   |
| IVD sequences     | kept              | kept (cmap format 14 injected) |
| `removeIvd`       | yes               | yes                            |
| COLR color        | kept              | kept (COLR/CPAL injected)      |
| `removeColor`     | yes               | plain outlines                 |
| `palette`         | yes               | yes (becomes default palette)  |
| `removeNotdef`    | yes               | no (glyph 0 must exist)        |
| `removeLigatures` | yes               | yes                            |

Binary outputs inject cmap format 14 and COLR/CPAL tables into the written font
with glyph ids remapped to the subset; IVD variant and COLR layer glyphs are
included in the subset. The COLR table is rebuilt from only the paints the
subset can reach, so a one-glyph subset does not carry the whole color table or
stale glyph ids. `.ttf` outlines are converted from CFF to glyf (cubic curves
approximated by quadratics); `.woff2` keeps the source outline flavour (glyf
stays glyf, CFF stays CFF).

Source metadata is preserved in binary output: OS/2 (weight, fsType embedding
licence, panose, vendor, typo/win metrics), the name table verbatim with its
ltag, head revision/dates/macStyle, hhea metrics, post underline/italic, and
meta/gasp. Only subset-dependent fields change (OS/2 first/last char index, hhea
numberOfHMetrics, head bounding box, and weight class/macStyle when a
`variation` instance is baked). Tables that reference glyph ids or variation
axes the subset no longer has (GPOS, GDEF, STAT, vertical metrics, hinting) are
not carried over.

Full conversions of large fonts evict each glyph's cached outline data as it is
encoded/rendered, so peak memory stays well below holding every glyph's points
and path commands at once.

Not applicable: `viewBox`, `metrics`, `width`, `height`, `glyphHeight`, and
`translateY` are single-glyph SVG options in @marmooo/ttf2svg; fontconv has no
single-glyph output, so passing them throws instead of being silently ignored.

IVD/COLRv1 need the raw sfnt bytes: TTF/OTF input, or WOFF2 (decompressed
first). WOFF input keeps COLRv0 color but has no IVD. SVG input loses IVD
sequences and COLR color in svg2ttf. EOT input is not supported.

## License

MIT
