import { beforeAll, describe, expect, it } from "vitest";

// Luw Studio's plugins on this server (src/studio/plugins): their kinds come in on the first scene or call that
// names one, place_plugin_nodes makes a piece with its kind's own schema and turns its plugin on, and a piece a
// newer Studio saved keeps what this build doesn't know.

const engine = () => import("../src/engine/index.js");
type Node = { id: string; type: string; parentId: string; position?: number[]; rotation?: number[]; [key: string]: unknown };
type Run = { result: { isError?: boolean; content: { text?: string }[] }; changed: boolean; graph: { nodes: Record<string, Node>; installedPlugins?: string[] }; session: unknown };
const text = (run: Run) => run.result.content.map((c) => c.text ?? "").join("\n");
const NO_CATALOG = { catalogUrl: "" };

async function start() {
  const { defaultScene, runToolOnGraph } = await engine();
  const graph = await defaultScene();
  const on = (g: unknown, tool: string, args: Record<string, unknown>) => runToolOnGraph(g as never, null, tool, args, NO_CATALOG) as unknown as Promise<Run>;
  return { graph, on };
}
const ofType = (run: Run, type: string) => Object.values(run.graph.nodes).filter((n) => n.type === type);

describe("plugins", () => {
  // Vitest rewrites the 2 MB of bundled kinds on their first import, which a test's 5 s don't cover on a busy
  // machine; the built server loads them in under half a second.
  beforeAll(async () => {
    const { graph, on } = await start();
    await on(graph, "list_plugins", {});
  }, 60_000);

  it("lists each plugin with its kinds, and one with the fields its kinds take", async () => {
    const { graph, on } = await start();
    const all = JSON.parse(text(await on(graph, "list_plugins", {}))).plugins as { id: string; on: boolean; kinds: unknown[] }[];
    expect(all.map((p) => p.id)).toEqual(expect.arrayContaining(["luw:trees", "luw:pool", "luw:streetscape", "luwai:shots"]));
    expect(all.every((p) => p.kinds.length > 0 && p.on === false)).toBe(true);
    const { plugin } = JSON.parse(text(await on(graph, "list_plugins", { pluginId: "luw:trees" })));
    expect(plugin.kinds.find((k: { kind: string }) => k.kind === "trees:tree").fields).toContain("preset");
    const bones = JSON.parse(text(await on(graph, "list_plugins", { pluginId: "luw:bones" }))).plugin;
    expect(bones.kinds.find((k: { kind: string }) => k.kind === "bones:framing").notPlacedHere).toMatch(/Luw Studio/);
    expect(text(await on(graph, "list_plugins", { pluginId: "luw:nope" }))).toMatch(/Unknown plugin.*luw:trees/);
  });

  it("places pieces on the ground floor and turns their plugins on", async () => {
    const { graph, on } = await start();
    const made = await on(graph, "place_plugin_nodes", {
      nodes: [
        { kind: "trees:tree", x: 2, z: -3, rotation: 90, params: { preset: "pine", height: 9 } },
        { kind: "pool:pool", x: 10, z: 0 },
        { kind: "streetscape:road-network" },
      ],
    });
    expect(made.result.isError, text(made)).toBeFalsy();
    const [tree] = ofType(made, "trees:tree");
    expect(tree).toMatchObject({ position: [2, 0, -3], preset: "pine", height: 9 });
    expect(tree!.rotation![1]).toBeCloseTo(Math.PI / 2);
    expect(made.graph.nodes[tree!.parentId]!.type).toBe("level");
    expect(ofType(made, "pool:pool")).toHaveLength(1);
    expect(ofType(made, "streetscape:road-network")).toHaveLength(1);
    expect(made.graph.installedPlugins).toEqual(expect.arrayContaining(["pascal:trees", "pascal:pool", "pascal:streetscape"]));
    expect(JSON.parse(text(made)).pluginsTurnedOn).toContain("luw:trees");
    const moved = await on(made.graph, "apply_patch", { patches: [{ op: "update", id: tree!.id, data: { position: [5, 0, 5] } }] });
    expect(ofType(moved, "trees:tree")[0]!.position).toEqual([5, 0, 5]);
  });

  it("makes nothing of a call with one piece it can't make, and says why", async () => {
    const { graph, on } = await start();
    const tree = { kind: "trees:tree", x: 0, z: 0 };
    for (const [node, why] of [
      [{ kind: "sofa", x: 0, z: 0 }, /no plugin has "sofa".*search_assets/],
      [{ kind: "trees:tree" }, /give its x and z/],
      [{ ...tree, params: { colour: "red" } }, /has no colour.*preset/],
      [{ ...tree, params: { preset: "banana" } }, /preset: .*pine/],
      [{ kind: "bones:framing" }, /Skeleton X-ray.*not engineering/],
      [{ kind: "luwai:sprinklers" }, /Sprinklers.*not engineering/],
      [{ kind: "luwai:shot" }, /create_shot/],
      [{ kind: "landscape:pathway", x: 0, z: 0 }, /drawn by hand in Luw Studio/],
    ] as const) {
      const run = await on(graph, "place_plugin_nodes", { nodes: [tree, node] });
      expect(run.result.isError, JSON.stringify(node)).toBe(true);
      expect(text(run)).toMatch(why);
      expect(run.changed).toBe(false);
    }
  });

  it("keeps what a newer plugin saved on a piece, through other edits", async () => {
    const { graph, on } = await start();
    const made = await on(graph, "place_plugin_nodes", { nodes: [{ kind: "trees:tree", x: 1, z: 1 }] });
    const [tree] = ofType(made, "trees:tree");
    const saved = { ...made.graph, nodes: { ...made.graph.nodes, [tree!.id]: { ...tree!, fromTomorrow: { a: 1 } } } };
    const later = await on(saved, "create_room", { name: "A", polygon: [[0, 0], [3, 0], [3, 3], [0, 3]] });
    expect(later.result.isError, text(later)).toBeFalsy();
    expect(ofType(later, "trees:tree")[0]).toMatchObject({ fromTomorrow: { a: 1 } });
  });
});
