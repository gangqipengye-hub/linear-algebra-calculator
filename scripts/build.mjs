import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const revision = "249231e58bac4a16e209634509ace340beab6e6e";
const base = "https://raw.githubusercontent.com/DavidHDev/react-bits/" + revision + "/";
const components = [
  ["GlassSurface/GlassSurface.jsx", "d435562be2930a98270e3ff5881402a301f84813b06f0603ed353af12a9c96b3"],
  ["GlassSurface/GlassSurface.css", "90cfc3ad54ad7aa92bb2b700696e2d9f2d8704162ba1b94ebf0b6f8dcecc4e61"],
  ["Counter/Counter.jsx", "25e98c26331ef7b6b4326c48b7540feb1a2208b09160c7f2b96e4fbf146522f8"],
  ["Counter/Counter.css", "9f224c728e16bb2b4137cd0e5a3ff370043bc9c838450fa8aaed89e190a8a6f8"]
];
const project = fileURLToPath(new URL("../", import.meta.url));

async function getComponent([name, hash]) {
  const local = new URL("../.react-bits/" + name.split("/").at(-1), import.meta.url);
  const digest = bytes => createHash("sha256").update(bytes).digest("hex");
  const cached = await readFile(local).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (cached && digest(cached) === hash) return;
  const response = await fetch(base + "src/content/Components/" + name, {
    signal: AbortSignal.timeout(30_000)
  });
  if (!response.ok) throw Error("React Bits download failed: " + name + " (" + response.status + ")");
  const data = Buffer.from(await response.arrayBuffer());
  if (digest(data) !== hash) throw Error("React Bits checksum mismatch: " + name);
  await writeFile(local, data);
}

await mkdir(new URL("../.react-bits/", import.meta.url), { recursive: true });
await Promise.all(components.map(getComponent));
await build({
  absWorkingDir: project,
  entryPoints: ["src/workspace.jsx"],
  outfile: "dist/js/workspace.js",
  bundle: true,
  format: "esm",
  jsx: "automatic",
  target: ["safari16.4", "chrome110", "firefox114"],
  minify: true,
  legalComments: "eof",
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "info"
});
