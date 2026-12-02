import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const project = fileURLToPath(new URL("../", import.meta.url));
const theme = new URL("./theme-build.mjs", import.meta.url);
const themed = existsSync(theme);
if (themed) await import(theme.href);

await build({
  absWorkingDir: project,
  entryPoints: ["src/workspace.jsx"],
  outfile: "dist/js/workspace.js",
  bundle: true,
  format: "esm",
  jsx: "automatic",
  target: ["safari16.4", "chrome110", "firefox114"],
  alias: { "app-effects": themed ? "./src/effects.clannad.jsx" : "./src/effects.jsx" },
  minify: true,
  legalComments: "eof",
  define: { "process.env.NODE_ENV": '"production"', __CLANNAD_THEME__: String(themed) },
  logLevel: "info"
});
