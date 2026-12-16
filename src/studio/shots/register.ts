// Luw Studio's Shots (its plugin for a video of the project) as kinds this server knows: a camera shot
// (`luwai:shot`), an actor (`luwai:actor`) and its animation (`luwai:track`), so a scene's load, are read and are
// saved like any other piece, and the shot tools (./tools.ts) make them with the kinds' own schemas. Only the
// schemas (vendor/, from scripts/vendor-shots.mjs); Luw Studio, where Shots is installed, draws, plays and films.
import { type AnyNodeDefinition, nodeRegistry, registerNode } from "@pascal-app/core";
import { actorDefinition } from "./vendor/actor-definition.js";
import { shotDefinition } from "./vendor/definition.js";
import { trackDefinition } from "./vendor/track-definition.js";

/** Registers them once (a kind already there, as in Luw Studio, is kept). */
export function registerShots(): void {
  for (const one of [shotDefinition, actorDefinition, trackDefinition]) {
    const definition = one as unknown as AnyNodeDefinition & { kind: string };
    if (!nodeRegistry.has(definition.kind)) registerNode(definition);
  }
}
