import { describe, expect, it } from "vitest";

// Luw Studio's Shots on this server (src/studio/shots): the shot kind loads and saves, the tools make,
// list, change and take away camera moves and animate the film's actors, as Studio's own assistant does.

const engine = () => import("../src/engine/index.js");
type Run = { result: { isError?: boolean; content: { type: string; text?: string }[] }; changed: boolean; graph: { nodes: Record<string, unknown> }; session: unknown };
const json = (run: Run) => JSON.parse(run.result.content[0]!.text!);
const text = (run: Run) => run.result.content.map((c) => c.text ?? "").join("\n");
const shots = (graph: { nodes: Record<string, unknown> }) =>
  Object.values(graph.nodes).filter((n) => (n as { type?: string }).type === "luwai:shot") as {
    id: string;
    name: string;
    keys: { position: number[]; target: number[]; fov: number }[];
    duration: number;
    order: number;
    parentId: string;
  }[];
const NO_CATALOG = { catalogUrl: "" };

async function withRoom() {
  const { defaultScene, runToolOnGraph } = await engine();
  const start = await defaultScene();
  const room = await runToolOnGraph(start, null, "create_room", { name: "Living room", polygon: [[0, 0], [6, 0], [6, 4], [0, 4]] }, NO_CATALOG);
  expect(room.result.isError).toBeFalsy();
  return { run: runToolOnGraph, room: room as unknown as Run, zoneId: JSON.parse((room as unknown as Run).result.content[0]!.text!).zoneId as string };
}

describe("shots", () => {
  it("offers the five shot tools with valid inputs", async () => {
    const { apiToolDefinitions } = await engine();
    const defs = apiToolDefinitions();
    for (const name of ["list_shots", "create_shot", "update_shot", "delete_shots", "animate_actor"]) {
      const def = defs.find((d) => d.name === name);
      expect(def, name).toBeDefined();
      expect(JSON.stringify(def!.input_schema), name).not.toMatch(/"items":\[/);
    }
    for (const name of ["play_shots", "make_film", "shot_frames"]) expect(defs.some((d) => d.name === name), name).toBe(false);
  });

  it("frames an orbit round the building, lists it, changes it and takes it away", async () => {
    const { run, room } = await withRoom();
    const made = (await run(room.graph as never, room.session, "create_shot", { move: "orbit" }, NO_CATALOG)) as unknown as Run;
    expect(made.result.isError, text(made)).toBeFalsy();
    expect(made.changed).toBe(true);
    const [shot] = shots(made.graph);
    expect(shot).toBeDefined();
    expect(shot!.name).toBe("Orbit 360°");
    expect(shot!.keys.length).toBeGreaterThan(3);
    // Round the room (6 by 4 m, its middle at 3, 2), from outside it, looking near its middle (each view
    // framed as render_view frames it) and going all the way round.
    for (const key of shot!.keys) {
      expect(Math.hypot(key.position[0]! - 3, key.position[2]! - 2)).toBeGreaterThan(4);
      expect(Math.hypot(key.target[0]! - 3, key.target[2]! - 2)).toBeLessThan(1);
      expect(key.position[1]).toBeGreaterThan(0);
    }
    const sides = new Set(shot!.keys.map((k) => `${Math.sign(Math.round(k.position[0]! - 3))},${Math.sign(Math.round(k.position[2]! - 2))}`));
    expect(sides.size).toBeGreaterThanOrEqual(4);
    const site = Object.values(made.graph.nodes).find((n) => (n as { type?: string }).type === "site") as { id: string };
    expect(shot!.parentId).toBe(site.id);
    expect(json(made).note).toMatch(/Plugins → Shots/);

    const second = (await run(made.graph as never, made.session, "create_shot", { move: "orbit", seconds: 10 }, NO_CATALOG)) as unknown as Run;
    expect(shots(second.graph).map((s) => s.name).sort()).toEqual(["Orbit 360°", "Orbit 360° 2"]);
    expect(json(second).film.shots).toHaveLength(2);

    const listed = (await run(second.graph as never, second.session, "list_shots", {}, NO_CATALOG)) as unknown as Run;
    const list = json(listed);
    expect(list.shots.map((s: { name: string }) => s.name)).toEqual(["Orbit 360°", "Orbit 360° 2"]);
    expect(list.film.seconds).toBe(26);
    expect(list.moves.map((m: { id: string }) => m.id)).toContain("room-pan");
    expect(list.rooms).toHaveLength(1);

    const moved = (await run(second.graph as never, second.session, "update_shot", { shotId: shot!.id, place: 2, seconds: 5, pace: "smooth" }, NO_CATALOG)) as unknown as Run;
    expect(moved.result.isError, text(moved)).toBeFalsy();
    expect(json(moved).film.shots[1]).toBe(shot!.id);
    expect(shots(moved.graph).find((s) => s.id === shot!.id)!.duration).toBe(5);

    const gone = (await run(moved.graph as never, moved.session, "delete_shots", { shotIds: [shot!.id] }, NO_CATALOG)) as unknown as Run;
    expect(gone.result.isError, text(gone)).toBeFalsy();
    expect(shots(gone.graph).map((s) => s.name)).toEqual(["Orbit 360° 2"]);
  });

  it("stands at eye height in a room for an inside move", async () => {
    const { run, room, zoneId } = await withRoom();
    const made = (await run(room.graph as never, room.session, "create_shot", { move: "room-pan", roomId: zoneId }, NO_CATALOG)) as unknown as Run;
    expect(made.result.isError, text(made)).toBeFalsy();
    const [shot] = shots(made.graph);
    expect(shot!.name).toBe("Room pan · Living room");
    for (const key of shot!.keys) {
      expect(key.position[0]).toBeGreaterThan(0);
      expect(key.position[0]).toBeLessThan(6);
      expect(key.position[2]).toBeGreaterThan(0);
      expect(key.position[2]).toBeLessThan(4);
      expect(key.position[1]).toBeGreaterThan(1);
      expect(key.position[1]).toBeLessThan(2.2);
    }
  });

  it("makes a shot from the assistant's own keys, lens in mm", async () => {
    const { run, room } = await withRoom();
    const keys = [
      { position: [10, 1.6, 10], target: [3, 1.5, 2], lensMm: 35 },
      { position: [-4, 1.6, 9], target: [3, 1.5, 2], holdSeconds: 1 },
    ];
    const made = (await run(room.graph as never, room.session, "create_shot", { keys, name: "Walk up", seconds: 12, pace: "constant" }, NO_CATALOG)) as unknown as Run;
    expect(made.result.isError, text(made)).toBeFalsy();
    const answer = json(made).shot;
    expect(answer.name).toBe("Walk up");
    expect(answer.pace).toBe("constant");
    expect(answer.keys.map((k: { lensMm: number }) => k.lensMm)).toEqual([35, 28]);
    expect(answer.keys[1].holdSeconds).toBe(1);
  });

  it("refuses without one source, an unknown room or nothing to film, and changes nothing", async () => {
    const { defaultScene, runToolOnGraph } = await engine();
    const empty = await defaultScene();
    const nothing = (await runToolOnGraph(empty, null, "create_shot", { move: "orbit" }, NO_CATALOG)) as unknown as Run;
    expect(nothing.result.isError).toBe(true);
    expect(text(nothing)).toMatch(/nothing to film/);
    expect(nothing.changed).toBe(false);
    const { run, room } = await withRoom();
    const both = (await run(room.graph as never, room.session, "create_shot", { move: "orbit", keys: [{ position: [1, 1, 1], target: [0, 0, 0] }] }, NO_CATALOG)) as unknown as Run;
    expect(text(both)).toMatch(/one of move or keys/);
    const none = (await run(room.graph as never, room.session, "create_shot", {}, NO_CATALOG)) as unknown as Run;
    expect(none.result.isError).toBe(true);
    const badRoom = (await run(room.graph as never, room.session, "create_shot", { move: "room-pan", roomId: "zone_nope" }, NO_CATALOG)) as unknown as Run;
    expect(text(badRoom)).toMatch(/roomId must be a room/);
  });

  it("keeps a project's shots through another tool's edit", async () => {
    const { run, room } = await withRoom();
    const made = (await run(room.graph as never, room.session, "create_shot", { move: "push-in" }, NO_CATALOG)) as unknown as Run;
    const more = (await run(made.graph as never, made.session, "create_room", { name: "Study", polygon: [[8, 0], [11, 0], [11, 3], [8, 3]] }, NO_CATALOG)) as unknown as Run;
    expect(more.result.isError, text(more)).toBeFalsy();
    expect(shots(more.graph)).toHaveLength(1);
  });

  it("animates an actor, gives it a piece to hold and follows it", async () => {
    const { run, room } = await withRoom();
    const on = (graph: unknown, tool: string, args: Record<string, unknown>) => run(graph as never, null, tool, args, NO_CATALOG) as unknown as Promise<Run>;
    const placed = await on(room.graph, "place_plugin_nodes", { nodes: [{ kind: "luwai:actor", x: 1, z: 1 }, { kind: "luwai:actor", x: 4, z: 1, params: { body: "quadruped" } }] });
    const [person, dog] = json(placed).placed.map((p: { id: string }) => p.id) as [string, string];
    const level = json(placed).levelId as string;
    const ball = { object: "node", id: "item_ball000000000000", type: "item", parentId: level, visible: true, metadata: {}, children: [], position: [2, 0, 2], rotation: [0, 0, 0], scale: [1, 1, 1], asset: { id: "ball", category: "decor", name: "Ball", thumbnail: "", src: "https://example.com/ball.glb", dimensions: [0.2, 0.2, 0.2], offset: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } };
    const nodes = placed.graph.nodes as Record<string, { children?: string[] }>;
    const scene = { ...placed.graph, nodes: { ...nodes, [ball.id]: ball, [level]: { ...nodes[level], children: [...(nodes[level]!.children ?? []), ball.id] } } };
    const tracks = (r: Run) => Object.values(r.graph.nodes).filter((n) => (n as { type: string }).type === "luwai:track") as { id: string; targetId: string; hostId?: string; keys: Record<string, unknown>[] }[];

    const walks = await on(scene, "animate_actor", {
      targetId: person,
      keyframes: [
        { seconds: 3, position: [4, 0, 1] },
        { seconds: 0, position: [1, 0, 1], rotationDeg: [0, 90, 0], walking: true, facing: true },
        { seconds: 4, clip: { id: "human_000076" } },
        { seconds: 6, readyPose: "sit" },
      ],
    });
    expect(walks.result.isError, text(walks)).toBeFalsy();
    const [track] = tracks(walks);
    expect(track).toMatchObject({ id: `luwtrack_${person}`, targetId: person });
    expect(track!.keys.map((k) => k.t)).toEqual([0, 3, 4, 6]);
    expect(track!.keys[0]).toMatchObject({ walk: true, face: true });
    expect((track!.keys[0]!.rotation as number[])[1]).toBeCloseTo(Math.PI / 2, 3);
    expect(track!.keys[3]!.pose).toHaveProperty("rightUpperLeg");

    const held = await on(walks.graph, "animate_actor", { targetId: ball.id, keyframes: [{ seconds: 0, position: [2, 0, 2] }, { seconds: 2, held: { by: person, part: "rightHand" } }, { seconds: 5, held: null, position: [4, 0, 2] }] });
    expect(held.result.isError, text(held)).toBeFalsy();
    expect(tracks(held).find((t) => t.targetId === ball.id)).toMatchObject({ hostId: level });

    const follows = await on(held.graph, "create_shot", { keys: [{ position: [0, 1.6, -3], target: [1, 1, 1], rollDeg: 5 }], follow: { targetId: person, mode: "look" } });
    expect(json(follows).shot).toMatchObject({ follow: { targetId: person, mode: "look" }, action: [0, 8] });
    const listed = json(await on(follows.graph, "list_shots", {}));
    expect(listed.actors.map((a: { id: string; keyframes: number }) => [a.id, a.keyframes])).toEqual([[person, 4], [dog, 0], [ball.id, 3]]);
    expect(listed.shotsPlugin).toBe("on");
    expect(listed.mannequinMoves.humanoid.length).toBe(10);

    for (const [args, why] of [
      [{ targetId: person, keyframes: [{ seconds: 1, clip: { id: "nope" } }] }, /clip\.id is one of/],
      [{ targetId: ball.id, keyframes: [{ seconds: 1, readyPose: "sit" }] }, /only moves and turns.*in Luw Studio: Shots, Make a character/],
      [{ targetId: ball.id, keyframes: [{ seconds: 1, held: { by: dog, part: "rightHand" } }] }, /mouth/],
      [{ targetId: "zone_x", keyframes: [] }, /must be an actor/],
    ] as const) {
      const run = await on(follows.graph, "animate_actor", args as never);
      expect(run.result.isError).toBe(true);
      expect(text(run)).toMatch(why);
    }
    const none = await on(follows.graph, "animate_actor", { targetId: person, keyframes: [] });
    expect(tracks(none).map((t) => t.targetId)).toEqual([ball.id]);
  });
});
