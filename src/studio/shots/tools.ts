import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { type AnyNode, type AnyNodeId, useScene } from "@pascal-app/core";
import { sceneViewBounds, sceneViewPlan } from "@pascal-app/core/agent-operations";
import { z, type ZodType } from "zod";
import { json } from "../../context.js";
import type { PascalTool } from "../engine.js";
import { turnOn } from "../plugins/turn-on.js";
import type { ActorNode } from "./vendor/actor-definition.js";
import { bodyFor } from "./vendor/bodies.js";
import { ShotNode } from "./vendor/definition.js";
import { actionStarts, filmShots, makeFilm, shotLength } from "./vendor/film.js";
import { FOLLOW_MODES, type Follow } from "./vendor/follow.js";
import { ACTOR_KIND, SHOT_KIND, SHOTS_PLUGIN_ID, TRACK_KIND } from "./vendor/kind.js";
import { listingFloors } from "./vendor/listing.js";
import type { ShotKey, Vec3 } from "./vendor/path.js";
import { type InsideMove, insideMove, MOVES, type MoveId, moveInfo, type OutsideMove, outsideMove } from "./vendor/presets.js";
import { cleanPose } from "./vendor/rig.js";
import { ANIMATE, readKeyframes } from "./vendor/shots-animate.js";
import { castOf, READY_POSES, STOCK_MOVES } from "./vendor/shots-cast.js";
import { wholeKeys, withoutLooseEnds } from "./vendor/track.js";
import { TrackNode } from "./vendor/track-definition.js";

// Luw Studio's Shots for assistants: the project's camera moves (`luwai:shot` nodes) listed, made from a
// ready-made move fitted to the design or from keys of the assistant's own, changed and taken away, and the
// film's actors animated. The same five steps, inputs and answers as Studio's own assistant (luwstudio2
// apps/editor/luw/chat/v2/shots.ts), less what needs Studio's 3D view: the user's view as a key, playing a shot,
// making the film, a shot's frames for an AI video, giving a model a skeleton, making a move from words and
// seeing where a held piece jumps. A move frames what the scene's data says (sceneViewBounds, as render_view does),
// from Studio's default side; Studio itself frames what its view draws, from the side the user looks from.

type Nodes = Readonly<Record<string, AnyNode>>;
type Shot = ShotNode;

/** Studio's film is 16:9 unless the user picks another frame there. */
const FILM_ASPECT = 16 / 9;
/** The side a move starts from when no one's view says (Studio's own default). */
const DEFAULT_AZIMUTH_DEG = 45;
/** A person's eye in a room, as Studio's room tour and its inside moves stand (immersive-tour.ts). */
const ROOM_FOV_DEG = 60;

const MOVE_IDS = MOVES.map((m) => m.id) as [MoveId, ...MoveId[]];
const INSIDE = new Set<string>(MOVES.filter((m) => m.inside).map((m) => m.id));

/** A 35 mm camera's vertical field of view for a focal length, and back (Studio's lens row). */
export const fovOf = (mm: number) => (360 / Math.PI) * Math.atan(12 / mm);
export const focalOf = (fov: number) => Math.round(12 / Math.tan((fov * Math.PI) / 360));
const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places;

function refuse(message: string): never {
  throw new Error(message);
}

const nodesNow = () => useScene.getState().nodes as unknown as Nodes;

const siteId = (nodes: Nodes) => Object.values(nodes).find((n) => n.type === "site")?.id ?? null;

function shotNodes(nodes: Nodes = nodesNow()): Shot[] {
  return Object.values(nodes).filter((n) => (n.type as string) === SHOT_KIND) as unknown as Shot[];
}

function shotById(id: unknown): Shot {
  const shot = typeof id === "string" ? shotNodes().find((s) => s.id === id) : undefined;
  if (!shot) refuse("shotId must be a shot of this project (list_shots).");
  return shot;
}

/** Where each shot starts on the film's action, seconds (actors move on that clock). */
const starts = () => actionStarts(shotNodes());

function shotSummary(shot: Shot) {
  const from = starts().get(shot.id) ?? 0;
  return {
    id: shot.id,
    name: shot.name ?? "Shot",
    ...(shot.move ? { move: shot.move } : {}),
    seconds: shot.duration,
    pace: shot.ease === "linear" ? "constant" : "smooth",
    keys: shot.keys.map((k) => ({
      position: k.position.map((n) => round(n)),
      target: k.target.map((n) => round(n)),
      lensMm: focalOf(k.fov),
      ...(k.roll ? { rollDeg: k.roll } : {}),
      ...(k.hold ? { holdSeconds: k.hold } : {}),
    })),
    inFilm: shot.inFilm !== false,
    action: [round(from), round(from + shotLength(shot))],
    ...(shot.start !== undefined ? { startsAt: shot.start } : {}),
    ...(shot.follow ? { follow: shot.follow } : {}),
  };
}

/** Every shot in film order, those left out of the film in their places too. */
const inOrder = () => filmShots(shotNodes().map((s) => ({ ...s, inFilm: true })));

function filmLine() {
  const shots = filmShots(shotNodes());
  return { shots: shots.map((s) => s.id), seconds: round(makeFilm(shots, actionStarts(shots)).duration, 1) };
}

/** Whether the project has Shots on in Studio; it is offered from Studio's Plugins until then. */
function shotsOn(): boolean {
  const { installedPlugins, hasExplicitPluginInstallState } = useScene.getState();
  return !!hasExplicitPluginInstallState && (installedPlugins ?? []).includes(SHOTS_PLUGIN_ID);
}

/** What the user does in Luw Studio with what these tools made. */
function inStudio(): string {
  return shotsOn()
    ? "In Luw Studio the Shots panel plays these and makes the MP4 (free): this server can't film."
    : "In Luw Studio, Plugins → Shots shows these (installed once per project): it plays them and makes the MP4 (free). This server can't film.";
}

function rooms(nodes: Nodes = nodesNow()) {
  return listingFloors(nodes).flatMap((floor) => floor.rooms.map((room) => ({ id: room.id, name: room.name, floor: floor.name })));
}

/** Where a person stands in a room and looks (Studio's room tour, render_view's interior). */
function roomPose(nodes: Nodes, zoneId: string): { position: Vec3; target: Vec3 } | null {
  try {
    const { pose } = sceneViewPlan(nodes as Record<string, AnyNode>, { interior: { zoneId: zoneId as never }, fov: ROOM_FOV_DEG } as never);
    if (pose.projection !== "perspective") return null;
    return { position: [...pose.position] as Vec3, target: [...pose.target] as Vec3 };
  } catch {
    return null;
  }
}

/** The box a view of `subjectId` frames (every building when none), or null with nothing built. */
function framedBox(nodes: Nodes, subjectId?: string) {
  try {
    const box = sceneViewBounds(nodes as Record<string, AnyNode>, subjectId);
    const all = [...box.min, ...box.max];
    if (!all.every(Number.isFinite) || box.max[0] - box.min[0] <= 0 || box.max[2] - box.min[2] <= 0) return null;
    return { min: box.min as Vec3, max: box.max as Vec3 };
  } catch {
    return null;
  }
}

/** The keys of a ready-made move, or null when there is nothing to film. */
function moveKeys(move: MoveId, where: { subjectId?: string; roomId?: string }): ShotKey[] | null {
  const nodes = nodesNow();
  if (INSIDE.has(move)) {
    const room = where.roomId ?? rooms(nodes)[0]?.id;
    if (!room) return null;
    const pose = roomPose(nodes, room);
    if (!pose) return null;
    return insideMove(move as InsideMove, { eye: pose.position, target: pose.target, bounds: framedBox(nodes, room) ?? undefined });
  }
  const bounds = framedBox(nodes, where.subjectId);
  if (!bounds) return null;
  return outsideMove(move as OutsideMove, { bounds, aspect: FILM_ASPECT, azimuthDeg: DEFAULT_AZIMUTH_DEG, ground: bounds.min[1] });
}

/** A name not taken yet: "Orbit 360°", then "Orbit 360° 2" (Studio's own rule). */
function freeName(base: string): string {
  const taken = new Set(shotNodes().map((s) => s.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
}

function addShot(shot: {
  name: string;
  keys: ShotKey[];
  duration: number;
  ease?: "smooth" | "linear";
  move?: string;
  follow?: Follow;
}): string {
  const nodes = nodesNow();
  const parentId = siteId(nodes);
  const last = Math.max(0, ...shotNodes(nodes).map((s) => s.order ?? 0));
  const node = ShotNode.parse({
    parentId,
    name: freeName(shot.name),
    keys: shot.keys,
    duration: shot.duration,
    ease: shot.ease ?? "smooth",
    move: shot.move,
    ...(shot.follow ? { follow: shot.follow } : {}),
    order: last + 1,
  });
  useScene.getState().createNodes([{ node: node as unknown as AnyNode, parentId: (parentId ?? undefined) as AnyNodeId | undefined }]);
  return node.id;
}

function updateShot(id: string, patch: Partial<Omit<Shot, "id" | "type">>): void {
  useScene.getState().updateNode(id as AnyNodeId, patch as Partial<AnyNode>);
}

const seconds = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(120, Math.max(1, value)) : fallback;
const ease = (pace: unknown) => (pace === "constant" ? ("linear" as const) : pace === "smooth" ? ("smooth" as const) : undefined);

const Point = z.array(z.number()).length(3);
const Key = z.object({
  position: Point.describe("Where the camera stands, [x, y, z] world metres, y up."),
  target: Point.describe("What it looks at, [x, y, z]."),
  lensMm: z.number().optional().describe("Focal length, 16 (wide) to 85 (tight). Default 28."),
  rollDeg: z
    .number()
    .optional()
    .describe("Optional: degrees the camera turns about the way it looks, clockwise as seen through it (-180 to 180); level by default."),
  holdSeconds: z.number().optional().describe("Optional: stays still here this long."),
});
type KeyIn = z.infer<typeof Key>;

/** The model's keys as a shot's: metres, a lens in mm (16 to 85), an optional hold. */
function readKeys(value: KeyIn[] | undefined): ShotKey[] {
  if (!value || value.length < 1 || value.length > 24) refuse("keys is a list of 1 to 24 { position, target } (world metres, y up).");
  return value.map((k) => {
    const mm = typeof k.lensMm === "number" ? Math.min(85, Math.max(16, k.lensMm)) : 28;
    const hold = typeof k.holdSeconds === "number" ? Math.min(30, Math.max(0, k.holdSeconds)) : 0;
    const roll = typeof k.rollDeg === "number" ? round(Math.min(180, Math.max(-180, k.rollDeg)), 1) : 0;
    return {
      position: k.position as Vec3,
      target: k.target as Vec3,
      fov: round(fovOf(mm), 1),
      ...(roll ? { roll } : {}),
      ...(hold > 0 ? { hold } : {}),
    };
  });
}

const FollowIn = z
  .object({
    targetId: z.string().describe("The actor (list_shots actors)."),
    mode: z
      .enum(FOLLOW_MODES)
      .describe(
        "look: the camera goes along its keys and aims at the actor wherever it is; ride: the whole camera moves with the actor, its keys where it stands from where the actor is on the shot's first frame (one key travels alongside it).",
      ),
  })
  .nullable()
  .optional()
  .describe("The actor the camera follows, in place of keys matched to its moves by hand; null: none (the default).");

/** The actor a shot's camera follows: one of the film's actors; null, none. */
function readFollow(follow: Follow | null): Follow | undefined {
  if (follow === null) return undefined;
  const actors = castOf(nodesNow());
  if (!actors.some((a) => a.id === follow.targetId))
    refuse(`follow.targetId is one of the film's actors (list_shots): ${actors.map((a) => a.id).join(", ") || "none yet, animate one first"}.`);
  return follow;
}

/** The track that moves a target: its own id first, as Studio plays it (shots-cast.ts tracksByTarget). */
function trackOf(targetId: string): TrackNode | undefined {
  const tracks = Object.values(nodesNow()).filter((n) => (n.type as string) === TRACK_KIND) as unknown as TrackNode[];
  const its = tracks.filter((t) => t.targetId === targetId).sort((a, b) => a.id.localeCompare(b.id));
  return its.find((t) => t.id === `luwtrack_${targetId}`) ?? its[0];
}

/** An actor's keyframes, all replaced (Studio's animate, shots/animate.ts replaceTrack). */
function animate(targetId: string, keyframes: unknown) {
  const nodes = nodesNow();
  const target = nodes[targetId];
  const actor = (target?.type as string) === ACTOR_KIND ? (target as unknown as ActorNode) : null;
  const piece = target?.type === "item" || target?.type === "procedural-item";
  if (!target || (!actor && !piece)) refuse("targetId must be an actor (luwai:actor) or a piece of this project (an item).");
  const keys = withoutLooseEnds(
    wholeKeys(readKeyframes(keyframes, actor, nodes), ({ pose, ...patch }) =>
      actor && pose ? { ...patch, pose: cleanPose(pose, bodyFor(actor.body).skeleton.bends) } : patch,
    ),
  );
  const store = useScene.getState();
  const track = trackOf(targetId);
  // A piece's keys are in the frame of what it stands on now.
  const hostId = actor ? undefined : (target.parentId ?? undefined);
  if (keys.length === 0) {
    if (track) store.deleteNodes([track.id as AnyNodeId]);
  } else if (track) store.updateNode(track.id as AnyNodeId, { keys, hostId } as Partial<AnyNode>);
  else {
    const parentId = siteId(nodes);
    const node = TrackNode.parse({ id: `luwtrack_${targetId}`, parentId, targetId, keys, ...(hostId ? { hostId } : {}) });
    store.createNodes([{ node: node as unknown as AnyNode, parentId: (parentId ?? undefined) as AnyNodeId | undefined }]);
  }
  if (keys.length > 0) turnOn([SHOTS_PLUGIN_ID]);
  return keys;
}

const answer = (value: unknown): CallToolResult => json(value);
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

/** The outside moves for create_shot's description: id, what it does, its length. */
const OUTSIDE_LINES = MOVES.filter((m) => !m.inside)
  .map((m) => `${m.id} (${m.hint.toLowerCase()}, ${m.seconds} s)`)
  .join("; ");

/** animate_actor's inputs: Studio's own JSON Schema, read as the zod fields a tool here takes. */
const animateInputs = () => (z.fromJSONSchema(ANIMATE.parameters as never) as unknown as z.ZodObject).shape as unknown as Record<string, ZodType>;

export function shotTools(): PascalTool[] {
  return [
    {
      name: "list_shots",
      config: {
        title: "List camera shots",
        description:
          "The project's camera shots (Luw Studio's Shots: camera moves for a video of the project) in film order, each with the seconds of the film's action it films, and the film's length; the actors (whatever moves in the film: a mannequin, an actor with a skeleton and its moves, a scene piece animated in place) with their keyframes' seconds; the ready poses and the mannequins' ready moves animate_actor takes; the ready-made camera moves create_shot takes and the rooms an inside move can stand in. Read it before changing a shot or animating.",
        inputSchema: {},
        annotations: { title: "List shots", ...READ },
      },
      callback: () =>
        answer({
          shots: inOrder().map(shotSummary),
          film: filmLine(),
          actors: castOf(nodesNow()),
          readyPoses: READY_POSES,
          mannequinMoves: STOCK_MOVES,
          moves: MOVES.map((m) => ({ id: m.id, inside: m.inside, seconds: m.seconds, does: m.hint })),
          rooms: rooms(),
          shotsPlugin: shotsOn() ? "on" : "off: Plugins → Shots in Luw Studio",
        }),
    },
    {
      name: "create_shot",
      config: {
        title: "Create a camera shot",
        description: `Adds a camera shot at the end of the project's film (Luw Studio's Shots, free): a camera move the user plays in Luw Studio and makes into an MP4 video there. Use it when the user asks for a camera path, a fly-around, a walk-through, a drone shot or a video of the design. Give ONE of: \`move\`, a ready-made move fitted to the project: outside ${OUTSIDE_LINES} frame subjectId (a building or any piece; default every building); inside room-pan, room-push (walks into the room), room-orbit stand at eye height in roomId (a zone id from get_zones or list_shots; default the first room). \`keys\`: your own path, where the camera stands and looks, in order (an exterior at 1.6 m eye height or a drone height, a few metres between keys; the camera glides through them on a smooth curve).`,
        inputSchema: {
          move: z.enum(MOVE_IDS).optional(),
          subjectId: z.string().optional().describe("An outside move: the building or piece it frames."),
          roomId: z.string().optional().describe("An inside move: the room (zone id) it stands in."),
          keys: z.array(Key).optional().describe("Your own path, 1 to 24 keys."),
          name: z.string().optional().describe('Default: the move, or "Shot".'),
          seconds: z.number().optional().describe("Length, holds included, 1 to 120. Default: the move's, or 8."),
          pace: z
            .enum(["smooth", "constant"])
            .optional()
            .describe("smooth eases in and out; constant keeps one speed (an orbit). Default: the move's, or smooth."),
          follow: FollowIn,
        },
        annotations: { title: "Create shot", ...WRITE },
      },
      callback: (raw) => {
        const args = raw as { move?: MoveId; subjectId?: string; roomId?: string; keys?: KeyIn[]; name?: string; seconds?: number; pace?: string; follow?: Follow | null };
        if ((args.move === undefined) === (args.keys === undefined)) refuse("Give one of move or keys.");
        const name = typeof args.name === "string" && args.name.trim() ? args.name.trim() : undefined;
        const follow = args.follow ? readFollow(args.follow) : undefined;
        let id: string;
        if (args.move !== undefined) {
          const move = args.move;
          if (!MOVE_IDS.includes(move)) refuse(`move is one of ${MOVE_IDS.join(", ")}.`);
          const nodes = nodesNow();
          const inside = INSIDE.has(move);
          if (inside && args.roomId && !rooms(nodes).some((r) => r.id === args.roomId))
            refuse("roomId must be a room of this project (list_shots gives them).");
          if (!inside && args.subjectId && !nodes[args.subjectId]) refuse("subjectId must be a node of this project.");
          const keys = moveKeys(move, inside ? { roomId: args.roomId } : { subjectId: args.subjectId });
          if (!keys || keys.length === 0)
            refuse(inside ? "There is no room with space to stand in: build one first." : "There is nothing to film yet: build first.");
          const info = moveInfo(move);
          const roomName = inside && args.roomId ? rooms(nodes).find((r) => r.id === args.roomId)?.name : undefined;
          id = addShot({
            name: name ?? (roomName ? `${info.label} · ${roomName}` : info.label),
            keys,
            duration: seconds(args.seconds, info.seconds),
            ease: ease(args.pace) ?? info.ease,
            move,
            follow,
          });
        } else {
          id = addShot({ name: name ?? "Shot", keys: readKeys(args.keys), duration: seconds(args.seconds, 8), ease: ease(args.pace), follow });
        }
        return answer({ shot: shotSummary(shotById(id)), film: filmLine(), note: inStudio() });
      },
    },
    {
      name: "update_shot",
      config: {
        title: "Change a camera shot",
        description:
          "Changes a camera shot (list_shots): its name, length, pace, whether the film plays it, its place in the film, the second of the film's action it films from, the actor its camera follows, or its keys (the whole list again). The user's own edits stay unless you give keys.",
        inputSchema: {
          shotId: z.string(),
          name: z.string().optional(),
          seconds: z.number().optional().describe("Length, holds included, 1 to 120."),
          pace: z.enum(["smooth", "constant"]).optional(),
          inFilm: z.boolean().optional().describe("false leaves it out of the film, kept."),
          place: z.number().optional().describe("Its place in the film, 1 first."),
          startsAt: z
            .number()
            .optional()
            .describe(
              "The second of the film's action it films from, to film earlier action again from this camera (a replay); a negative number: right after the film's shots before it (the default).",
            ),
          keys: z.array(Key).optional().describe("All its keys, replaced."),
          follow: FollowIn,
        },
        annotations: { title: "Change shot", ...WRITE, idempotentHint: true },
      },
      callback: (raw) => {
        const args = raw as { shotId: string; name?: string; seconds?: number; pace?: string; inFilm?: boolean; place?: number; startsAt?: number; keys?: KeyIn[]; follow?: Follow | null };
        const shot = shotById(args.shotId);
        const patch: Partial<Shot> = {};
        if (typeof args.name === "string" && args.name.trim()) patch.name = args.name.trim();
        if (typeof args.seconds === "number") patch.duration = seconds(args.seconds, shot.duration);
        const pace = ease(args.pace);
        if (pace) patch.ease = pace;
        if (typeof args.inFilm === "boolean") patch.inFilm = args.inFilm;
        if (args.keys !== undefined) patch.keys = readKeys(args.keys);
        if (typeof args.startsAt === "number") patch.start = args.startsAt < 0 ? undefined : round(Math.min(3600, args.startsAt), 3);
        if (args.follow !== undefined) patch.follow = readFollow(args.follow);
        if (Object.keys(patch).length > 0) updateShot(shot.id, patch);
        if (typeof args.place === "number" && Number.isFinite(args.place)) {
          const order = inOrder().map((s) => s.id);
          const to = Math.min(order.length - 1, Math.max(0, Math.round(args.place) - 1));
          order.splice(order.indexOf(shot.id), 1);
          order.splice(to, 0, shot.id);
          order.forEach((id, index) => updateShot(id, { order: index + 1 }));
        }
        return answer({ shot: shotSummary(shotById(shot.id)), film: filmLine() });
      },
    },
    {
      name: "delete_shots",
      config: {
        title: "Delete camera shots",
        description: "Takes camera shots out of the project (list_shots ids). luw_studio_undo puts them back.",
        inputSchema: { shotIds: z.array(z.string()).min(1) },
        annotations: { title: "Delete shots", readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      },
      callback: (raw) => {
        const { shotIds } = raw as { shotIds: string[] };
        const known = new Set<string>(shotNodes().map((s) => s.id));
        const found = shotIds.filter((id) => known.has(id));
        if (found.length === 0) refuse("shotIds must be shots of this project (list_shots).");
        useScene.getState().deleteNodes(found as AnyNodeId[]);
        return answer({ deleted: found, film: filmLine() });
      },
    },
    {
      name: "animate_actor",
      config: {
        title: "Animate an actor",
        description: `${ANIMATE.description} A new mannequin is place_plugin_nodes({ kind: "${ACTOR_KIND}" }). The user plays it in Luw Studio's Shots panel.`,
        inputSchema: animateInputs(),
        annotations: { title: "Animate actor", ...WRITE, destructiveHint: true, idempotentHint: true },
      },
      callback: (raw) => {
        const { targetId, keyframes } = raw as { targetId: string; keyframes: unknown };
        const keys = animate(targetId, keyframes);
        return answer({
          targetId,
          keyframes: keys.length,
          ...(keys.length > 0 ? { from: keys[0]!.t, to: keys[keys.length - 1]!.t } : {}),
          film: filmLine(),
          note: inStudio(),
        });
      },
    },
  ];
}
