// The kinds Luw Studio's plugins add, known to this server: a piece of theirs is made with its kind's own defaults
// and checked by its own schema, as in Studio, where the plugin draws it. They come in on the first scene or call
// that names one (vendor/kinds.js, from scripts/vendor-plugins.mjs): most calls need none, and they double the
// server's start.
import { type AnyNodeDefinition, nodeRegistry, registerNode } from "@pascal-app/core";
import type { z } from "zod";

export type PluginKind = {
  kind: string;
  schemaVersion: number;
  schema: z.ZodType;
  defaults: () => Record<string, unknown>;
  label: string;
  description?: string;
};
export type Plugin = { id: string; name: string; kinds: PluginKind[] };

let loading: Promise<Plugin[]> | undefined;

/** Studio's plugins, their kinds registered (one already there, as Bath Space's fixtures, is kept). */
export function plugins(): Promise<Plugin[]> {
  loading ??= import("./vendor/kinds.js").then(({ PLUGINS }) => {
    for (const { kinds } of PLUGINS)
      for (const { kind, schemaVersion, schema, defaults } of kinds)
        if (!nodeRegistry.has(kind))
          registerNode({ kind, schemaVersion, schema, category: "furnish", defaults, capabilities: {} } as unknown as AnyNodeDefinition);
    return PLUGINS;
  });
  return loading;
}

/** A kind of a plugin as a scene or a tool's input names one: "trees:tree". */
const NAMED = /"(?:type|kind)":"([\w-]+:[\w-]+)"/g;

/** Registers the plugins' kinds when `value` names one this server doesn't know yet. */
export async function knowPluginKinds(value: unknown): Promise<void> {
  if (loading) return void (await loading);
  for (const [, kind] of JSON.stringify(value ?? null).matchAll(NAMED)) if (!nodeRegistry.has(kind!)) return void (await plugins());
}
