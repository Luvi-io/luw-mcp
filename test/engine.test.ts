import { Ajv } from "ajv";
import { afterEach, describe, expect, it, vi } from "vitest";

// The engine entry (src/engine, published as @luw-ai/mcp/engine): the Studio scene tools on a scene the
// caller holds, with no project I/O.

type Engine = typeof import("../src/engine/index.js");
const engine = (): Promise<Engine> => import("../src/engine/index.js");
const json = (run: { result: { content: { type: string; text?: string }[] } }) => JSON.parse(run.result.content[0]!.text!);
const ofType = (graph: { nodes: Record<string, unknown> }, type: string) =>
  Object.values(graph.nodes).filter((node) => (node as { type?: string }).type === type);
const NO_CATALOG = { catalogUrl: "" };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("engine entry", () => {
  it("makes no network call on import, listing its tools or starting a scene", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no network in this test"));
    vi.resetModules();
    const { apiToolDefinitions, defaultScene, studioGuide } = await engine();
    apiToolDefinitions();
    studioGuide({ forApi: true });
    await defaultScene();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("lists the Studio scene tools as valid JSON Schemas without tuples or project_id", async () => {
    const { apiToolDefinitions } = await engine();
    const defs = apiToolDefinitions();
    const names = defs.map((d) => d.name);
    for (const name of [
      "create_room",
      "add_door",
      "add_window",
      "furnish_room",
      "get_level_summary",
      "paint",
      "run_batch",
      "verify_scene",
      "set_checkpoint",
      "kitchen_add_run",
      "bathroom_add",
      "create_roof",
    ]) {
      expect(names).toContain(name);
    }
    for (const name of ["add_object", "view_scene", "clear_scene", "undo", "redo", "export_glb", "export_json", "author_scene", "design_brief", "kitchen_check_clearance"]) {
      expect(names).not.toContain(name);
    }
    expect(names.filter((n) => n.startsWith("luw_studio"))).toEqual([]);
    const ajv = new Ajv({ strict: false });
    for (const def of defs) {
      const text = JSON.stringify(def.input_schema);
      expect(def.input_schema.type, def.name).toBe("object");
      expect(text, def.name).not.toMatch(/"items":\[|"additionalItems"/);
      expect(text, def.name).not.toContain("project_id");
      expect(def.input_schema, def.name).not.toHaveProperty("$schema");
      expect(() => ajv.compile(def.input_schema), def.name).not.toThrow();
      expect(def.description.length, def.name).toBeGreaterThan(0);
      expect(def.description, def.name).not.toMatch(/\bPascal\b/);
    }
    expect(defs.find((d) => d.name === "get_level_summary")?.read_only).toBe(true);
    expect(defs.find((d) => d.name === "create_room")?.read_only).toBe(false);
    // The host's own input, as the MCP server lists it.
    expect(JSON.stringify(defs.find((d) => d.name === "verify_scene")?.input_schema)).toContain('"since"');
  });

  it("runs create_room, add_door and furnish_room on the starting scene", async () => {
    const { defaultScene, runToolOnGraph } = await engine();
    const start = await defaultScene();
    const options = { ...NO_CATALOG, projectId: 7 };
    const room = await runToolOnGraph(start, null, "create_room", { name: "Bedroom", polygon: [[0, 0], [4, 0], [4, 3], [0, 3]] }, options);
    expect(room.result.isError).toBeFalsy();
    expect(room.changed).toBe(true);
    expect(ofType(room.graph, "wall")).toHaveLength(4);
    expect(ofType(start, "wall")).toHaveLength(0); // the scene passed in is left as it was
    const made = json(room);
    expect(made.unsaved).toBeUndefined();
    const wallId = made.wallIds[0];
    expect(typeof wallId).toBe("string");

    const door = await runToolOnGraph(room.graph, room.session, "add_door", { wallId, t: 0.5 }, options);
    expect(door.result.isError, JSON.stringify(door.result)).toBeFalsy();
    expect(door.changed).toBe(true);
    expect(ofType(door.graph, "door")).toHaveLength(1);

    const furnished = await runToolOnGraph(door.graph, door.session, "furnish_room", { zoneId: made.zoneId, roomType: "bedroom" }, options);
    expect(furnished.result.isError, JSON.stringify(furnished.result)).toBeFalsy();
    expect(furnished.changed).toBe(true);
    expect(ofType(furnished.graph, "item").length).toBeGreaterThan(0);
  });

  it("makes automatic sliding doors, says how wide they open, and previews a window's size without changing it", async () => {
    const { defaultScene, parseScene, runToolOnGraph, serializeScene } = await engine();
    const room = await runToolOnGraph(
      await defaultScene(),
      null,
      "create_room",
      {
        name: "Lobby",
        polygon: [[0, 0], [8, 0], [8, 6], [0, 6]],
        doors: [{ wallIndex: 0, t: 0.5, doorType: "sliding", slidingStyle: "bi-parting", style: "all-glass", operator: "exposed", width: 2.2, sidelightLeft: 0.6, sidelightRight: 0.6 }],
        windows: [{ wallIndex: 2, t: 0.5, width: 1.2, height: 1.2, sillHeight: 0.8 }],
      },
      NO_CATALOG,
    );
    expect(room.result.isError, JSON.stringify(room.result)).toBeFalsy();
    const { wallIds, doorIds, windowIds } = json(room);
    // The door comes back from a save as it was made.
    const saved = parseScene(serializeScene(room.graph));
    const graph = saved.kind === "scene" ? saved.graph : room.graph;
    expect(graph.nodes[doorIds[0]]).toMatchObject({ slidingStyle: "bi-parting", operator: "exposed", leafCount: 2, sidelightLeft: 0.6 });

    const door = await runToolOnGraph(graph, null, "add_door", { wallId: wallIds[1], t: 0.5, doorType: "sliding", slidingStyle: "single", slideDirection: "right", width: 1, sidelightRight: 1.1 }, NO_CATALOG);
    expect(json(door).clearWidth).toBeGreaterThan(0.8);
    const wrong = await runToolOnGraph(graph, null, "add_door", { wallId: wallIds[1], t: 0.5, doorType: "sliding", slidingStyle: "telescopic", leafCount: 4 }, NO_CATALOG);
    expect(wrong.result.isError).toBe(true);
    expect(wrong.result.content[0]!.text).toContain("leaf_count_mismatch");

    const levelId = (ofType(graph, "level")[0] as { id: string }).id;
    const review = await runToolOnGraph(graph, null, "review_openings", { levelId, openingIds: windowIds, height: "1500 mm" }, NO_CATALOG);
    expect(review.changed).toBe(false);
    expect(json(review)).toMatchObject({ ready: true, proposedIds: windowIds, rows: [{ issue: null, before: { height: 1.2 }, after: { height: 1.5 } }] });
    expect(json(review).rows[0].after.sill).toBeCloseTo(0.8);
  });

  it("copies a floor with a lamp on its ceiling and a bathroom's fixtures on its walls", async () => {
    const { defaultScene, parseScene, runToolOnGraph, serializeScene } = await engine();
    const room = await runToolOnGraph(await defaultScene(), null, "create_room", { name: "Bathroom", polygon: [[0, 0], [3, 0], [3, 3], [0, 3]] }, NO_CATALOG);
    const { zoneId, wallIds } = json(room);
    const bath = await runToolOnGraph(room.graph, room.session, "bathroom_add", { roomId: zoneId }, NO_CATALOG);
    expect(bath.result.isError, JSON.stringify(bath.result)).toBeFalsy();
    const nodes = structuredClone(bath.graph.nodes) as Record<string, any>;
    const ceiling = Object.values(nodes).find((node) => node.type === "ceiling")!;
    const lamp = { ...structuredClone(Object.values(nodes).find((node) => node.type === "item") ?? {}), object: "node", id: "item_lamponceiling01", type: "item", parentId: ceiling.id, visible: true, metadata: {}, position: [1.5, 0, 1.5], rotation: [0, 0, 0], scale: [1, 1, 1], children: [], asset: { id: "ceiling-lamp", category: "lighting", name: "Ceiling lamp", thumbnail: "", src: "https://example.com/lamp.glb", dimensions: [0.4, 0.3, 0.4], attachTo: "ceiling" } };
    nodes[lamp.id] = lamp;
    ceiling.children = [...ceiling.children, lamp.id];
    const stored = parseScene(serializeScene({ ...bath.graph, nodes }));
    if (stored.kind !== "scene") throw new Error("the scene did not read back");
    const onWalls = Object.values(stored.graph.nodes as Record<string, any>).filter((node) => wallIds.includes(node.parentId) && node.type.includes(":"));
    expect(onWalls.length).toBeGreaterThan(0);

    const level = (ofType(stored.graph, "level")[0] as { id: string }).id;
    const copy = await runToolOnGraph(stored.graph, null, "duplicate_level", { levelId: level }, NO_CATALOG);
    expect(copy.result.isError, JSON.stringify(copy.result)).toBeFalsy();
    const before = stored.graph.nodes as Record<string, any>;
    const after = copy.graph.nodes as Record<string, any>;
    const made = Object.values(after).filter((node) => !before[node.id]);
    expect(made.filter((node) => node.type === "item" && after[node.parentId].type === "ceiling" && !before[node.parentId])).toHaveLength(1);
    expect(made.filter((node) => node.type.includes(":") && after[node.parentId].type === "wall").map((node) => node.type).sort()).toEqual(onWalls.map((node) => node.type).sort());
    for (const node of made) if (after[node.parentId]?.children) expect(after[node.parentId].children, node.type).toContain(node.id);
  });

  it("reports no change for a read, a refusal, a bad argument or a tool it doesn't offer", async () => {
    const { defaultScene, runToolOnGraph } = await engine();
    const start = await defaultScene();
    for (const name of ["get_level_summary", "list_levels", "get_walls"]) {
      const read = await runToolOnGraph(start, null, name, {}, NO_CATALOG);
      expect(read.result.isError, name).toBeFalsy();
      expect(read.changed, name).toBe(false);
      expect(read.graph).toBe(start);
    }
    const bad = await runToolOnGraph(start, null, "create_room", { name: "X", polygon: "square" }, NO_CATALOG);
    expect(bad.result.isError).toBe(true);
    expect(bad.result.content[0]!.text).toContain("Input validation error: Invalid arguments for tool create_room");
    expect(bad.changed).toBe(false);
    for (const name of ["view_scene", "clear_scene", "no_such_tool"]) {
      const missing = await runToolOnGraph(start, null, name, {}, NO_CATALOG);
      expect(missing.result.isError, name).toBe(true);
      expect(missing.changed, name).toBe(false);
    }
    const room = await runToolOnGraph(start, null, "create_room", { name: "Hall", polygon: [[0, 0], [3, 0], [3, 3], [0, 3]] }, NO_CATALOG);
    const template = await runToolOnGraph(room.graph, room.session, "create_from_template", { id: "anything" }, NO_CATALOG);
    expect(template.result.isError).toBe(true);
    expect(template.result.content[0]!.text).toContain("replaces the whole scene");
    expect(template.graph).toBe(room.graph);
  });

  it("applies the tool's units, as the MCP server's schema check does", async () => {
    const { defaultScene, runToolOnGraph } = await engine();
    const run = await runToolOnGraph(await defaultScene(), null, "add_wall", { start: [0, 0], end: [4, 0], height: "250 cm" }, NO_CATALOG);
    expect(run.result.isError, JSON.stringify(run.result)).toBeFalsy();
    const wall = ofType(run.graph, "wall")[0] as { height?: number };
    expect(wall.height).toBeCloseTo(2.5);
  });

  it("carries the assistant's session from one call to the next", async () => {
    const { defaultScene, runToolOnGraph } = await engine();
    const start = await defaultScene();
    const mark = await runToolOnGraph(start, null, "set_checkpoint", { name: "before-walls" }, NO_CATALOG);
    expect(mark.result.isError, JSON.stringify(mark.result)).toBeFalsy();
    expect(JSON.stringify(mark.session)).toContain("before-walls");
    const wall = await runToolOnGraph(start, mark.session, "add_wall", { start: [0, 0], end: [4, 0] }, NO_CATALOG);
    const check = await runToolOnGraph(wall.graph, wall.session, "verify_scene", { since: "before-walls" }, NO_CATALOG);
    expect(check.result.isError, JSON.stringify(check.result)).toBeFalsy();
    expect(JSON.stringify(check.result)).toContain("wall");
    // A session that isn't one starts an empty one.
    const fresh = await runToolOnGraph(start, "not a session", "list_levels", {}, NO_CATALOG);
    expect(JSON.stringify(fresh.session)).not.toContain("before-walls");
  });

  it("lays a kitchen under a mezzanine on the floor, not on the mezzanine", async () => {
    const { defaultScene, runToolOnGraph } = await engine();
    const room = await runToolOnGraph(await defaultScene(), null, "create_room", { name: "Loft", polygon: [[0, 0], [5, 0], [5, 5], [0, 5]], wallHeight: 4.5 }, NO_CATALOG);
    const { zoneId, wallIds, slabId } = json(room);
    const loft = await runToolOnGraph(room.graph, room.session, "create_mezzanine", { hostZoneId: zoneId, polygon: [[0, 0], [5, 0], [5, 2], [0, 2]], elevation: 1.5 }, NO_CATALOG);
    expect(loft.result.isError, JSON.stringify(loft.result)).toBeFalsy();
    const kitchen = await runToolOnGraph(loft.graph, loft.session, "kitchen_add_run", { walls: [wallIds[0]] }, NO_CATALOG);
    expect(kitchen.result.isError, JSON.stringify(kitchen.result)).toBeFalsy();
    // Without a floor of its own a run stands on the highest slab under it: the mezzanine.
    expect(ofType(kitchen.graph, "cabinet").map((run) => (run as { supportSlabId?: string }).supportSlabId)).toEqual([slabId]);
  });

  it("stands every leg of a kitchen against its wall and none in one, in a room out of square too", async () => {
    const { defaultScene, runToolOnGraph } = await engine();
    for (const lean of [0, 0.3]) {
      const room = await runToolOnGraph(await defaultScene(), null, "create_room", { name: "Kitchen", polygon: [[0, 0], [5, 0], [5 + lean, 4], [0, 4]] }, NO_CATALOG);
      const { wallIds } = json(room);
      const kitchen = await runToolOnGraph(room.graph, room.session, "kitchen_add_run", { walls: wallIds.slice(0, 3) }, NO_CATALOG);
      expect(kitchen.result.isError, JSON.stringify(kitchen.result)).toBeFalsy();
      const nodes = kitchen.graph.nodes as Record<string, any>;
      const corners = ofType(kitchen.graph, "cabinet-module").flatMap((module: any) =>
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
          let [x, z] = [(a! * module.width) / 2, (b! * module.depth) / 2];
          for (let node = module; node.type !== "level"; node = nodes[node.parentId]) {
            const turn = Array.isArray(node.rotation) ? node.rotation[1] : node.rotation;
            [x, z] = [node.position[0] + x * Math.cos(turn) + z * Math.sin(turn), node.position[2] - x * Math.sin(turn) + z * Math.cos(turn)];
          }
          return [x, z] as const;
        }),
      );
      for (const id of wallIds.slice(0, 3)) {
        const { start, end } = nodes[id];
        const [dx, dz] = [end[0] - start[0], end[1] - start[1]];
        // A wall with no thickness of its own is 0.1 m, so its face is 0.05 m off its line.
        const gap = Math.min(...corners.map(([x, z]) => (dx * (z - start[1]) - dz * (x - start[0])) / Math.hypot(dx, dz))) - 0.05;
        expect(gap, `lean ${lean}, wall ${wallIds.indexOf(id)}`).toBeGreaterThan(-0.012);
        expect(gap, `lean ${lean}, wall ${wallIds.indexOf(id)}`).toBeLessThan(0.02);
      }
    }
  });

  it("reads and writes scenes as Studio stores them", async () => {
    const { defaultScene, parseScene, serializeScene, SCENE_FORMAT } = await engine();
    const graph = await defaultScene();
    const raw = serializeScene(graph);
    expect(JSON.parse(raw).luwFormat).toBe(SCENE_FORMAT);
    const back = parseScene(raw);
    expect(back.kind).toBe("scene");
    expect(back.kind === "scene" && back.legacy).toBe(false);
    expect(back.kind === "scene" && Object.keys(back.graph.nodes).length).toBe(Object.keys(graph.nodes).length);
    expect(parseScene("")).toEqual({ kind: "empty" });
    const legacy = parseScene(JSON.stringify(graph));
    expect(legacy.kind === "scene" && legacy.legacy).toBe(true);
    // Studio's stamp under its new name reads as Studio's too; anything else is legacy.
    const renamed = parseScene(JSON.stringify({ ...graph, luwFormat: "luw-1" }));
    expect(renamed.kind === "scene" && renamed.legacy).toBe(false);
    const other = parseScene(JSON.stringify({ ...graph, luwFormat: "luw-2" }));
    expect(other.kind === "scene" && other.legacy).toBe(true);
  });

  it("opens and edits a scene with the versions this build names, and refuses a newer one", async () => {
    const { defaultScene, runToolOnGraph, SCENE_VERSIONS } = await engine();
    const graph = await defaultScene();
    const level = Object.values(graph.nodes).find((n) => (n as { type: string }).type === "level") as { id: string };
    const wall = { levelId: level.id, start: [0, 0], end: [4, 0] };
    // What the vendored core stamps is what scene-versions.ts says: the file is written at every vendoring.
    expect(graph.familyVersions).toEqual(SCENE_VERSIONS);
    const edited = await runToolOnGraph({ ...graph, familyVersions: { ...SCENE_VERSIONS } }, null, "add_wall", wall, NO_CATALOG);
    expect(edited.result.isError).toBeFalsy();
    expect(edited.graph.familyVersions).toEqual(SCENE_VERSIONS);
    const newer = { ...graph, familyVersions: { ...SCENE_VERSIONS, wall: SCENE_VERSIONS.wall! + 1 } };
    await expect(runToolOnGraph(newer, null, "list_levels", {}, NO_CATALOG)).rejects.toThrow(/newer version/);
  });

  it("writes the guide for a host that has the project open, without the MCP workflow", async () => {
    const { studioGuide } = await engine();
    const api = studioGuide({ forApi: true });
    expect(api).not.toContain("project_id");
    expect(api).not.toContain("luw_studio_");
    expect(api).not.toContain("luw://");
    expect(api).toContain("kitchen_add_run");
    expect(api).toContain("## Scene Facts and Tools");
    expect(api).not.toMatch(/schema\/design/);
    expect(studioGuide()).toContain("luw_studio_list_projects");
  });

  it("keeps a finished design's services for when the user asks to finalize, in both guides", async () => {
    const { studioGuide, runOnScene, sceneTools, defaultScene } = await engine();
    for (const guide of [studioGuide(), studioGuide({ forApi: true })]) {
      expect(guide).toContain("only when the user asks to finalize");
      for (const kind of ["duct-segment", "duct-terminal", "hvac-equipment", "pipe-segment", "pipe-trap", "lineset"]) expect(guide).toContain(kind);
    }
    // What the guide describes, apply_patch makes.
    const scene = await defaultScene();
    const level = (Object.values(scene.nodes) as { id: string; type: string }[]).find((node) => node.type === "level")!;
    const patches = [
      { op: "create", parentId: level.id, node: { type: "duct-segment", path: [[0, 2.5, 0], [4, 2.5, 0]], diameter: 0.2032, system: "supply" } },
      { op: "create", parentId: level.id, node: { type: "pipe-trap", position: [3, 0.3, 0] } },
    ];
    const run = await runOnScene(scene, sceneTools().get("apply_patch")!, { patches }, {}, async () => []);
    expect(run.result.isError).toBeFalsy();
  });
});
