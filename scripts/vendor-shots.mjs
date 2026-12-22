// Copies Luw Studio's Shots (apps/editor/luw/shots, our camera paths and film) into src/studio/shots/vendor: the
// shot node's schema, the ready-made moves fitted to what they film, the camera path and the two helpers they
// read (the assistant's framing, the room list); the actors' and their keyframes' schemas, their bodies' poses
// and ready moves, and the assistant's rules on keyframes (chat/v2/shots-animate.ts). Only what runs on scene
// data: the panel, the preview and the film need the editor's 3D view. src/studio/shots/register.ts registers
// the kinds, src/studio/shots/tools.ts gives the assistant its tools. Run at every vendoring, with
// scripts/vendor-editor.mjs.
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
  ["apps/editor/luw/shots/path.ts", "path.ts"],
  ["apps/editor/luw/shots/channels.ts", "channels.ts"],
  ["apps/editor/luw/shots/follow.ts", "follow.ts"],
  ["apps/editor/luw/shots/film.ts", "film.ts"],
  ["apps/editor/luw/shots/presets.ts", "presets.ts"],
  ["apps/editor/luw/shots/actor-definition.ts", "actor-definition.ts"],
  ["apps/editor/luw/shots/track-definition.ts", "track-definition.ts"],
  ["apps/editor/luw/shots/track.ts", "track.ts"],
  ["apps/editor/luw/shots/moves.ts", "moves.ts"],
  ["apps/editor/luw/shots/walk.ts", "walk.ts"],
  ["apps/editor/luw/shots/figure.ts", "figure.ts"],
  ["apps/editor/luw/shots/rig.ts", "rig.ts"],
  ["apps/editor/luw/shots/quadruped.ts", "quadruped.ts"],
  ["apps/editor/luw/shots/bodies.ts", "bodies.ts"],
  ["apps/editor/luw/shots/rig/starter.ts", "rig/starter.ts"],
  ["apps/editor/luw/chat/v2/shots-cast.ts", "shots-cast.ts"],
  ["apps/editor/luw/chat/v2/shots-animate.ts", "shots-animate.ts"],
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
  // The nodes draw in Studio's view only: no renderer here.
  if (name === "definition.ts" || name === "track-definition.ts")
    source = must(source, "  renderer: { kind: 'parametric', module: () => import('./renderer') },\n", "", file);
  if (name === "actor-definition.ts")
    source = must(source, "  renderer: { kind: 'parametric', module: () => import('./actor-renderer') },\n", "", file);
  // Studio's file loads its model compressor with this one question.
  if (name === "shots-cast.ts")
    source = must(
      source,
      "import { isGeneratedModel } from '@/luw/models/lighter-models'\n",
      "const isGeneratedModel = (node: AnyNode) =>\n  node.type === 'item' && /^custom-ai-/.test(node.asset.id) && node.asset.src.startsWith('https://')\n",
      file,
    );
  // Make a character is Studio's own: no tool for it here.
  if (name === "shots-animate.ts")
    source = must(source, 'a character with a skeleton: \\`shots\\` action "make_character")', "a character with a skeleton, made in Luw Studio: Shots, Make a character)", file);
  source = source.replaceAll("from '@/luw/shots/", "from './");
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
