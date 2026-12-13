// Copies Luw Studio's Shots (apps/editor/luw/shots, our camera paths and film) into src/studio/shots/vendor: the
// shot node's schema and its people's (luwai:actor, whose poses a shot keys), the ready-made moves fitted to what they film, the camera path and the two helpers they
// read (the assistant's framing, the room list). Only what runs on scene data: the panel, the preview and the
// film need the editor's 3D view. src/studio/shots/register.ts registers the kind, src/studio/shots/tools.ts
// gives the assistant its tools. Run at every vendoring, with scripts/vendor-editor.mjs.
//   node scripts/vendor-shots.mjs <path to the luwstudio2 checkout>
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const studio = resolve(process.argv[2] ?? "../luwstudio2");
const out = resolve(new URL("../src/studio/shots/vendor", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
let commit = "unknown";
try {
  commit = execFileSync("git", ["-C", studio, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
} catch {
  // A checkout without git still vendors.
}

// [file in the Studio repo, name here]
const FILES = [
  ["apps/editor/luw/shots/kind.ts", "kind.ts"],
  ["apps/editor/luw/shots/definition.ts", "definition.ts"],
  ["apps/editor/luw/shots/actor-definition.ts", "actor-definition.ts"],
  ["apps/editor/luw/shots/path.ts", "path.ts"],
  ["apps/editor/luw/shots/film.ts", "film.ts"],
  ["apps/editor/luw/shots/presets.ts", "presets.ts"],
  ["apps/editor/luw/chat/capture-pose.ts", "capture-pose.ts"],
  ["apps/editor/luw/share/listing.ts", "listing.ts"],
];

/** Replaces `from` once in `source`, or stops: a change in Studio the script must learn about. */
function must(source, from, to, file) {
  if (!source.includes(from)) throw new Error(`${file}: "${from.slice(0, 60)}" not found; update scripts/vendor-shots.mjs`);
  return source.replace(from, to);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const [file, name] of FILES) {
  let source = readFileSync(join(studio, file), "utf8");
  if (name === "presets.ts") source = must(source, "from '@/luw/chat/capture-pose'", "from './capture-pose'", file);
  // The node draws its path in Studio's view only: no renderer here.
  if (name === "definition.ts")
    source = must(source, "  renderer: { kind: 'parametric', module: () => import('./renderer') },\n", "", file);
  // A person is drawn in Studio's view only too.
  if (name === "actor-definition.ts")
    source = must(source, "  renderer: { kind: 'parametric', module: () => import('./actor-renderer') },\n", "", file);
  // NodeNext: relative imports name their .js file.
  source = source.replace(/(from\s+['"])(\.{1,2}\/[^'"]+?)(['"])/g, (_, a, path, b) => `${a}${path.endsWith(".js") ? path : `${path}.js`}${b}`);
  const left = source.match(/from\s+['"]@\/[^'"]+['"]/);
  if (left) throw new Error(`${file}: imports ${left[0]}, which this server doesn't have; update scripts/vendor-shots.mjs`);
  const header = `// Vendored from Luw Studio (emiralp/luwstudio2 ${commit}, ${file}) by scripts/vendor-shots.mjs.\n// Do not edit: run the script again.\n`;
  const target = join(out, name);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, header + source);
  console.log(`src/studio/shots/vendor/${name}`);
}
