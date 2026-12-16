import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { type AnyNode, type AnyNodeId, useScene } from "@pascal-app/core";
import { z } from "zod";
import { json } from "../../context.js";
import type { PascalTool } from "../engine.js";
import { ACTOR_KIND, SHOT_KIND, TRACK_KIND } from "../shots/vendor/kind.js";
import { type Plugin, type PluginKind, plugins } from "./register.js";
import { installed, turnOn } from "./turn-on.js";

// Luw Studio's plugins for assistants: what each adds and how to place it. The same two tools as Studio's own
// assistant (luwstudio2 apps/editor/luw/chat/v2/hosted/plugins.ts), where placing turns the plugin on in the
// project by itself instead of a third tool.

/** Keys every node has, or that the tool sets itself: not a kind's own parameters. */
const COMMON = new Set(["object", "id", "type", "name", "parentId", "visible", "camera", "metadata", "position", "rotation"]);
/** Kinds with no position that lie on the level as a whole. */
const WHOLE_LEVEL = new Set(["streetscape:road-network"]);
/** Kinds this server doesn't place, and what does. */
const ELSEWHERE: Readonly<Record<string, string>> = {
  "bones:framing": "opens in Luw Studio (Plugins, Skeleton X-ray), where the user first accepts that it is a sketch, not engineering",
  "luwai:sprinklers": "opens in Luw Studio (Plugins, Sprinklers), where the user first accepts that it is a sketch, not engineering",
  [SHOT_KIND]: "is made by create_shot",
  [TRACK_KIND]: "is made by animate_actor",
};

function refuse(message: string): never {
  throw new Error(message);
}

const fieldsOf = (kind: PluginKind) =>
  Object.keys((kind.schema as z.ZodType & { shape?: object }).shape ?? {}).filter((key) => !COMMON.has(key));

const positioned = (kind: PluginKind) => Array.isArray(kind.defaults().position);

/** Why a kind isn't placed here, or null. */
function elsewhere(kind: PluginKind): string | null {
  if (ELSEWHERE[kind.kind]) return ELSEWHERE[kind.kind]!;
  if (positioned(kind) || WHOLE_LEVEL.has(kind.kind)) return null;
  return "is drawn by hand in Luw Studio, from its plugin's panel";
}

function levelId(asked: unknown): string {
  const nodes = useScene.getState().nodes as unknown as Record<string, { type: string; level?: number }>;
  if (asked !== undefined) {
    if (typeof asked !== "string" || nodes[asked]?.type !== "level") refuse("levelId must be a level of this project (list_levels).");
    return asked;
  }
  // The ground floor, else the lowest one there is.
  const levels = Object.entries(nodes).filter(([, n]) => n.type === "level");
  const height = (n: { level?: number }) => n.level ?? 0;
  const first = levels.find(([, n]) => height(n) === 0) ?? levels.sort(([, a], [, b]) => height(a) - height(b))[0];
  if (!first) refuse("This project has no level yet: add_level first.");
  return first[0];
}

type PlacedIn = { kind: string; x?: number; z?: number; y?: number; rotation?: number; params?: Record<string, unknown> };

/** One piece as asked, over its kind's defaults and checked by its schema. */
function build(all: readonly Plugin[], asked: PlacedIn, at: string): { node: AnyNode; plugin: string } {
  const plugin = all.find((p) => p.kinds.some((k) => k.kind === asked.kind));
  const kind = plugin?.kinds.find((k) => k.kind === asked.kind);
  if (!plugin || !kind)
    refuse(
      `${at}: no plugin has "${asked.kind}". list_plugins gives the kinds. Furniture, appliances and potted plants are catalog pieces (search_assets, place_items); walls, doors, garden trees and the rest have their own tools.`,
    );
  const why = elsewhere(kind);
  if (why) refuse(`${at}: "${kind.kind}" ${why}.`);
  const fields = fieldsOf(kind);
  const accepted = `It takes: ${fields.join(", ") || "none"}.`;
  const unknown = Object.keys(asked.params ?? {}).filter((key) => !fields.includes(key));
  if (unknown.length > 0) refuse(`${at}: "${kind.kind}" has no ${unknown.join(", ")}. ${accepted}`);
  const defaults = kind.defaults();
  const candidate: Record<string, unknown> = { ...defaults, ...asked.params };
  if (positioned(kind) && !WHOLE_LEVEL.has(kind.kind)) {
    if (asked.x === undefined || asked.z === undefined) refuse(`${at}: "${kind.kind}" is placed by position: give its x and z.`);
    candidate.position = [asked.x, asked.y ?? 0, asked.z];
    if (asked.rotation !== undefined) {
      const radians = (asked.rotation * Math.PI) / 180;
      if (Array.isArray(defaults.rotation)) candidate.rotation = [defaults.rotation[0] ?? 0, radians, defaults.rotation[2] ?? 0];
      else if (typeof defaults.rotation === "number") candidate.rotation = radians;
    }
  }
  const parsed = kind.schema.safeParse(candidate);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`);
    refuse(`${at}: invalid params for "${kind.kind}": ${issues.join("; ")}. ${accepted}`);
  }
  return { node: parsed.data as AnyNode, plugin: plugin.id };
}

const answer = (value: unknown): CallToolResult => json(value);

export function pluginTools(): PascalTool[] {
  return [
    {
      name: "list_plugins",
      config: {
        title: "List plugins",
        description:
          "Luw Studio's plugins (trees, landscape, pools, street furniture and roads, environment, bathroom fixtures, film actors): id, whether this project has it on, and the kinds it adds. With pluginId: each kind's description and the parameter names (fields) place_plugin_nodes takes for it. Not plugins: furniture, appliances and potted plants (search_assets, place_items); garden trees, hedges, planting, rocks, paving and lawns (add_tree, add_hedge, add_planting, add_rock, add_site_surface).",
        inputSchema: { pluginId: z.string().optional().describe("One plugin, by id as listed.") },
        annotations: { title: "List plugins", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      callback: async (raw) => {
        const { pluginId } = raw as { pluginId?: string };
        const all = await plugins();
        const on = installed();
        const head = (p: Plugin) => ({ id: p.id, name: p.name, on: on.includes(p.id) });
        if (pluginId === undefined)
          return answer({
            plugins: all.map((p) => ({ ...head(p), kinds: p.kinds.map((k) => ({ kind: k.kind, label: k.label })) })),
            note: "list_plugins with a pluginId gives each kind's description and fields; read it before placing.",
          });
        const plugin = all.find((p) => p.id === pluginId);
        if (!plugin) refuse(`Unknown plugin "${pluginId}". There are: ${all.map((p) => `"${p.id}"`).join(", ")}.`);
        return answer({
          plugin: {
            ...head(plugin),
            kinds: plugin.kinds.map((k) => {
              const why = elsewhere(k);
              return {
                kind: k.kind,
                label: k.label,
                ...(k.description ? { description: k.description } : {}),
                ...(why ? { notPlacedHere: why } : { fields: fieldsOf(k) }),
              };
            }),
          },
        });
      },
    },
    {
      name: "place_plugin_nodes",
      config: {
        title: "Place plugin pieces",
        description: `Places pieces of Luw Studio's plugins on a level (a pool, a pergola, a street lamp, a road network, an actor for the film), all of them in one call, and turns their plugin on in the project. Use it when the user asks for such a thing. kind is as list_plugins gives it, params takes only the fields list_plugins gives for that kind; x and z place every kind but a road network (${[...WHOLE_LEVEL].join(", ")}), which lies on the level by its own fields. Later, apply_patch changes one (its position or its own fields) and delete_node takes it away. All or nothing: one piece that can't be made refuses the call.`,
        inputSchema: {
          levelId: z.string().optional().describe("The level they stand on. Default: the ground floor."),
          nodes: z
            .array(
              z.object({
                kind: z.string().min(1).describe("The kind, as list_plugins gives it."),
                x: z.number().optional().describe("x, metres."),
                z: z.number().optional().describe("z, metres."),
                y: z.number().optional().describe("Height above the level, metres (default 0)."),
                rotation: z.number().optional().describe("Turn about the vertical, degrees."),
                params: z.record(z.string(), z.unknown()).optional().describe("The kind's own fields; left out, its defaults."),
              }),
            )
            .min(1)
            .max(200),
        },
        annotations: { title: "Place plugin pieces", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      },
      callback: async (raw) => {
        const { nodes, levelId: asked } = raw as { nodes: PlacedIn[]; levelId?: string };
        const all = await plugins();
        const level = levelId(asked);
        const built = nodes.map((node, i) => build(all, node, `nodes[${i}]`));
        const turnedOn = turnOn(built.map((b) => b.plugin));
        useScene.getState().createNodes(built.map(({ node }) => ({ node, parentId: level as AnyNodeId })));
        return answer({
          placed: built.map(({ node }) => ({ id: node.id, kind: node.type })),
          levelId: level,
          ...(turnedOn.length > 0 ? { pluginsTurnedOn: turnedOn } : {}),
          ...(built.some(({ node }) => (node.type as string) === ACTOR_KIND)
            ? { note: "animate_actor moves an actor over the film; the Shots panel in Luw Studio plays it." }
            : {}),
        });
      },
    },
  ];
}
