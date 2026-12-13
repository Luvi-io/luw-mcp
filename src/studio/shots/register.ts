// Luw Studio's shot (`luwai:shot`, its Shots plugin: camera moves for a video of the project) and person
// (`luwai:actor`, a figure a shot poses with keys of its own, its `cast`) as kinds this server knows, so a
// scene's shots and people load, are read and are saved like any other piece, and the shot tools (./tools.ts)
// make shots with the kind's own schema, keeping the keys of the people they move. Only the schema (vendor/, from scripts/vendor-shots.mjs);
// Luw Studio, where Shots is installed, draws a shot's path, plays it and films it.
import { type AnyNodeDefinition, nodeRegistry, registerNode } from "@pascal-app/core";
import { actorDefinition } from "./vendor/actor-definition.js";
import { shotDefinition } from "./vendor/definition.js";

/** Registers the shot and the person once each (a kind already there, as in Luw Studio, is kept). */
export function registerShots(): void {
  for (const one of [shotDefinition, actorDefinition]) {
    const definition = one as unknown as AnyNodeDefinition & { kind: string };
    if (!nodeRegistry.has(definition.kind)) registerNode(definition);
  }
}
