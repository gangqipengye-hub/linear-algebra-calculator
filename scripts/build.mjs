import { existsSync } from "node:fs";
import { copyFile, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const project = fileURLToPath(new URL("../", import.meta.url));
const theme = new URL("./theme-build.mjs", import.meta.url);
const themed = existsSync(theme);
if (themed) await import(theme.href);

await copyFile(new URL("../node_modules/katex/LICENSE", import.meta.url), new URL("../dist/licenses/katex.txt", import.meta.url));

await build({
  absWorkingDir: project,
  entryPoints: {
    workspace: "src/workspace.jsx",
    "spectrum-math": "src/spectrum-math.mjs"
  },
  outdir: "dist/js",
  bundle: true,
  format: "esm",
  jsx: "automatic",
  target: ["safari16.4", "chrome110", "firefox114"],
  loader: { ".woff2": "dataurl" },
  plugins: [{
    name: "katex-offline-fonts",
    setup(build) {
      build.onLoad({ filter: /katex[\\/]dist[\\/]katex\.min\.css$/ }, async ({path}) => ({
        contents: (await readFile(path, "utf8")).replace(/,url\([^)]*\.(?:woff|ttf)\)\s*format\([^)]*\)/g, ""),
        loader: "css",
        resolveDir: dirname(path)
      }));
    }
  }],
  alias: { "app-effects": themed ? "./src/effects.clannad.jsx" : "./src/effects.jsx" },
  minify: true,
  legalComments: "eof",
  define: { "process.env.NODE_ENV": '"production"', __CLANNAD_THEME__: String(themed) },
  logLevel: "info"
});
