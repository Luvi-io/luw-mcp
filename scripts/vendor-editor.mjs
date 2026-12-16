// Rebuilds vendor/pascal-app-{core,mcp,nodes}-<version>-luw.tgz from a Luw Studio checkout: the editor's core,
// MCP and built-in kinds as Luw Studio runs them (the upstream MIT packages with Luw's patches, listed in its
// LUW.md), which the studio tools bundle. Run after Luw Studio merges the upstream editor or changes a patch, then
// `npm install`. The studio tools take only the kinds' agent tools (the kitchen's), which need core
// alone: the nodes tarball leaves out its peers (the editor, the viewer, React Three Fiber), which
// would only be installed, never bundled.
//   node scripts/vendor-editor.mjs <path to the luwstudio2 checkout>
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const studio = resolve(process.argv[2] ?? "../luwstudio2");
const vendor = resolve(new URL("../vendor", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });

for (const name of ["core", "mcp", "nodes"]) {
  const dir = join(studio, "packages", name);
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  run("bun", ["run", "build"], dir);
  for (const old of readdirSync(vendor).filter((f) => f.startsWith(`pascal-app-${name}-`))) rmSync(join(vendor, old));
  let packDir = dir;
  if (name === "nodes") {
    packDir = join(vendor, ".nodes-stage");
    rmSync(packDir, { recursive: true, force: true });
    mkdirSync(packDir, { recursive: true });
    const { peerDependencies: _peers, peerDependenciesMeta: _meta, devDependencies: _dev, scripts: _scripts, ...rest } = pkg;
    writeFileSync(join(packDir, "package.json"), `${JSON.stringify(rest, null, 2)}
`);
    cpSync(join(dir, "dist"), join(packDir, "dist"), { recursive: true });
    cpSync(join(dir, "README.md"), join(packDir, "README.md"));
  }
  run("npm", ["pack", "--pack-destination", vendor], packDir);
  if (packDir !== dir) rmSync(packDir, { recursive: true, force: true });
  renameSync(join(vendor, `pascal-app-${name}-${pkg.version}.tgz`), join(vendor, `pascal-app-${name}-${pkg.version}-luw.tgz`));
  console.log(`vendor/pascal-app-${name}-${pkg.version}-luw.tgz`);
}
// The MCP package's agent guide on building (its sections on scene tools, stairs and designs), as this
// build ships it: src/studio/pascal-guide.ts, so the guide moves with the tools on every vendoring.
// catalog-of-tools.ts leaves out a line naming a tool Luw doesn't offer; its other sections are about
// the open package's own projects and hosting.
const GUIDE_SECTIONS = ["## Scene Facts and Tools", "## Stairs", "## Custom Designs"];
const mcpVersion = JSON.parse(readFileSync(join(studio, "packages", "mcp", "package.json"), "utf8")).version;
const { AGENT_GUIDE } = await import(pathToFileURL(join(studio, "packages", "mcp", "dist", "resources", "agent-guide.js")).href);
const sections = String(AGENT_GUIDE)
  .split(/\n(?=## )/)
  .map((section) => section.trim())
  .filter((section) => GUIDE_SECTIONS.includes(section.split("\n")[0]));
if (sections.length !== GUIDE_SECTIONS.length)
  throw new Error(`The agent guide no longer has the sections ${GUIDE_SECTIONS.join(", ")}: pick its new ones here.`);
const guideFile = resolve(vendor, "..", "src", "studio", "pascal-guide.ts");
writeFileSync(
  guideFile,
  `// Sections of Pascal's MCP agent guide (@pascal-app/mcp ${mcpVersion}, resources/agent-guide.ts, MIT,
// Copyright (c) Pascal): how to build. Written by scripts/vendor-editor.mjs from the vendored build; don't
// edit it by hand. catalog-of-tools.ts drops the lines naming a tool Luw leaves out, and the words go out
// in Luw Studio's name (luw-name.ts).
export const PASCAL_GUIDE_SECTIONS: readonly string[] = ${JSON.stringify(sections, null, 2)};
`,
);
console.log("src/studio/pascal-guide.ts");
// The scene versions this build reads: Studio stamps its own into every scene it saves (familyVersions), and
// a build older than the stamp refuses the scene, reads included. /health names them (http.ts), so Luw
// Studio's CI can tell when this server has fallen behind it (its scripts/check-scene-versions.mjs).
const { sparseFamilyVersions } = await import(pathToFileURL(join(studio, "packages", "core", "dist", "ingress", "family-versions.js")).href);
writeFileSync(
  resolve(vendor, "..", "src", "studio", "scene-versions.ts"),
  `// The versions of a scene's kinds this build reads (and stamps into what it saves), those above the editor's
// frozen baseline. Written by scripts/vendor-editor.mjs from the vendored core; don't edit it by hand.
export const SCENE_VERSIONS: Readonly<Record<string, number>> = ${JSON.stringify(sparseFamilyVersions(), null, 2)};
`,
);
console.log("src/studio/scene-versions.ts");
// npm reuses a cached tarball whose integrity the lockfile holds, so a plain `npm install` keeps the old
// build when the version did not change: install the files themselves, which records their new integrity.
console.log("Now point package.json at these files if the version changed, and run:");
console.log("  npm install --save-dev ./vendor/pascal-app-core-<version>-luw.tgz ./vendor/pascal-app-mcp-<version>-luw.tgz ./vendor/pascal-app-nodes-<version>-luw.tgz");
