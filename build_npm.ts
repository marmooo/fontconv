import { copySync } from "@std/fs";
import { build, emptyDir } from "@deno/dnt";

await emptyDir("./npm");

await build({
  entryPoints: [
    "./src/mod.ts",
    {
      kind: "bin",
      name: "fontconv",
      path: "./src/cli.ts",
    },
  ],
  outDir: "./npm",
  importMap: "deno.json",
  compilerOptions: {
    lib: ["ESNext"],
  },
  shims: {
    deno: true,
  },
  package: {
    name: "fontconv",
    version: "0.1.0",
    description:
      "Convert and compress fonts (.ttf, .otf, .eot, .svg, .woff, .woff2).",
    license: "MIT",
    repository: {
      type: "git",
      url: "git+https://github.com/marmooo/fontconv/repo.git",
    },
    bugs: {
      url: "https://github.com/marmooo/fontconv/issues",
    },
  },
  postBuild() {
    Deno.copyFileSync("LICENSE", "npm/LICENSE");
    Deno.copyFileSync("README.md", "npm/README.md");
    copySync("fixtures", "npm/esm/fixtures");
    copySync("fixtures", "npm/script/fixtures");
    // Tests run in the dnt build, but fixtures must not ship:
    // they bloat the published package (soundfont pattern).
    Deno.writeTextFileSync(
      "npm/.npmignore",
      "/esm/fixtures/\n/script/fixtures/\n/esm/_dnt.test_shims.*\n/script/_dnt.test_shims.*\n/esm/test.*\n/script/test.*\n",
      { append: true },
    );
  },
});
