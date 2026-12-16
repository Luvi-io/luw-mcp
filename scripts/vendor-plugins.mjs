// Bundles the kinds Luw Studio's plugins add (trees, pools, landscape, street furniture, Bath Space, environment,
// Skeleton X-ray, Shots, Sprinklers) into src/studio/plugins/vendor/kinds.js: each kind's schema, defaults and words,
// as place_plugin_nodes and a project that holds such pieces need them. The plugins are written for the editor, so
// what draws (React, three's renderers, the editor and viewer packages, everything behind an import()) is replaced
// by empty stand-ins; zod and the editor's core stay this server's own. vendor/notices.json carries the licenses
// of what went in, for dist/THIRD_PARTY_NOTICES.md. Run at every vendoring, with scripts/vendor-editor.mjs.
//   node scripts/vendor-plugins.mjs <path to the luwstudio2 checkout, installed>
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { build } from "esbuild";

const root = resolve(new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const studio = resolve(process.argv[2] ?? "../luwstudio2");
const editor = join(studio, "apps", "editor");
const out = join(root, "src", "studio", "plugins", "vendor");
const commit = execFileSync("git", ["-C", studio, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();

// [the plugin's export, where it lives], in the order list_plugins shows them, with the name Studio's Plugins page shows.
const PLUGINS = [
  ["treesPlugin", "@pascal-app/plugin-trees", "Trees"],
  ["landscapePlugin", "@pascal-app/plugin-landscape", "Landscape"],
  ["poolPlugin", "@pascal-app/plugin-pool", "Pool"],
  ["streetscapePlugin", "@pascal-app/plugin-streetscape", "Streetscape"],
  ["environmentPlugin", "@pascal-app/plugin-environment", "Environment"],
  ["bathSpacePlugin", "@pascal-app/plugin-bath-space", "Bath Space"],
  ["bonesPlugin", "@pascal-app/plugin-bones", "Skeleton X-ray"],
  ["shotsPlugin", "luw/shots/plugin.ts", "Shots"],
  ["sprinklersPlugin", "luw/mep/sprinklers/plugin.ts", "Sprinklers"],
];
/** Small packages of pure code the plugins read while they load. */
const REAL = /^(zustand|clipper-lib|polygon-clipping|robust-predicates|splaytree)(\/|$)/;
/** This server has them: one zod and one core, whose registry the kinds join. */
const OURS = /^(zod|@pascal-app\/core)(\/|$)/;

const entry = `${PLUGINS.map(([name, from]) => `import { ${name} } from ${JSON.stringify(from)}`).join("\n")}
const text = (v) => (typeof v === "string" ? v : undefined)
export const PLUGINS = [${PLUGINS.map(([name, , label]) => `[${name}, ${JSON.stringify(label)}]`).join(", ")}].map(([p, name]) => ({
  id: p.id,
  name,
  kinds: (p.nodes ?? []).map((d) => ({
    kind: d.kind,
    schemaVersion: d.schemaVersion,
    schema: d.schema,
    defaults: d.defaults,
    label: text(d.presentation?.label) ?? d.kind,
    description: text(d.mcp?.description) ?? text(d.presentation?.description),
  })),
}))
`;
const EMPTY =
  'const f=function(){};const p=new Proxy(f,{get:(t,k)=>k==="__esModule"?true:k===Symbol.toPrimitive?()=>0:k==="prototype"?{}:k===Symbol.iterator?function*(){}:k==="then"?undefined:p,getPrototypeOf:()=>p,apply:()=>p,construct:()=>p});module.exports=p';

const result = await build({
  stdin: { contents: entry, resolveDir: editor, sourcefile: "plugins.js" },
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  minify: true,
  metafile: true,
  write: false,
  logLevel: "error",
  jsx: "automatic",
  legalComments: "none",
  absWorkingDir: studio,
  plugins: [
    {
      name: "studio",
      setup(b) {
        b.onResolve({ filter: /.*/ }, (a) => {
          if (a.kind === "entry-point") return;
          if (a.kind === "dynamic-import") return { path: a.path, namespace: "empty" };
          if (a.importer.endsWith("plugins.js") && a.path.startsWith("luw/")) return { path: join(editor, a.path) };
          if (a.importer.endsWith("plugins.js")) return { path: join(studio, "node_modules", a.path, "src", "index.ts"), sideEffects: false };
          if (a.path.startsWith("@/")) return { path: [".ts", ".tsx", "/index.ts", ""].map((x) => join(editor, a.path.slice(2)) + x).find((x) => existsSync(x)) };
          if (a.path.startsWith(".") || REAL.test(a.path)) return;
          if (OURS.test(a.path)) return { path: a.path, external: true };
          return { path: a.path, namespace: "empty" };
        });
        b.onLoad({ filter: /\.(css|png|svg|glb|jpg|webp)$/ }, () => ({ contents: 'export default ""', loader: "js" }));
        b.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ loader: "js", contents: EMPTY }));
      },
    },
  ],
});

// The license of every package that went in.
const dirs = new Set();
for (const input of Object.keys(result.metafile.inputs)) {
  const match = input.replaceAll("\\", "/").match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  if (match) dirs.add(resolve(studio, match[1]));
}
const notices = [...dirs].sort().map((dir) => {
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  return { name: pkg.name, version: pkg.version, license: pkg.license, author: pkg.author, ...(file ? { text: readFileSync(join(dir, file), "utf8").trim() } : {}) };
});

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const header = `// Bundled from Luw Studio's plugins (emiralp/luwstudio2 ${commit}) by scripts/vendor-plugins.mjs.\n// Do not edit: run the script again. Licenses: notices.json.\n`;
writeFileSync(join(out, "kinds.js"), header + result.outputFiles[0].text);
writeFileSync(join(out, "kinds.d.ts"), 'import type { Plugin } from "../register.js";\nexport declare const PLUGINS: Plugin[];\n');
writeFileSync(join(out, "notices.json"), `${JSON.stringify(notices, null, 2)}\n`);

const inputs = Object.entries(Object.values(result.metafile.outputs)[0].inputs).sort((a, b) => b[1].bytesInOutput - a[1].bytesInOutput);
console.log(`src/studio/plugins/vendor/kinds.js ${Math.round(result.outputFiles[0].text.length / 1024)} KB, ${notices.length} licenses`);
if (process.argv.includes("--sizes")) for (const [file, { bytesInOutput }] of inputs.slice(0, 25)) console.log(String(Math.round(bytesInOutput / 1024)).padStart(6), file);
