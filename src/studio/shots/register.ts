// Luw Studio's shot (`luwai:shot`, its Shots plugin: camera moves for a video of the project) as a kind this
// server knows, so a scene's shots load, are read and are saved like any other piece, and the shot tools
// (./tools.ts) make them with the kind's own schema. Only the schema (vendor/, from scripts/vendor-shots.mjs);
// Luw Studio, where Shots is installed, draws a shot's path, plays it and films it.
import { type AnyNodeDefinition, nodeRegistry, registerNode } from "@pascal-app/core";
import { shotDefinition } from "./vendor/definition.js";

/** Registers the shot once (a kind already there, as in Luw Studio, is kept). */
export function registerShots(): void {
  const definition = shotDefinition as unknown as AnyNodeDefinition & { kind: string };
  if (nodeRegistry.has(definition.kind)) return;
  registerNode(definition);
}
