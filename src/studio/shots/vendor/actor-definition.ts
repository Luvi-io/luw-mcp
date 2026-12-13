// Vendored from Luw Studio (emiralp/luwstudio2 324893845, apps/editor/luw/shots/actor-definition.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// The `luwai:actor` node: a person in the project's film (Luw Shots, 2026-12-13), a plain
// figure of an architect's model drawn in the 3D view and in every picture. It stands where
// it is put, turned and posed as saved; a shot can move it with keys of its own
// (./definition.ts `cast`), which play with the shot's camera.

import { BaseNode, type NodeDefinition, nodeType, objectId } from '@pascal-app/core'
import { z } from 'zod'
import { ACTOR_KIND } from './kind.js'

/** Each joint's moves in degrees (./rig.ts BENDS); what a joint cannot do is left out when read. */
export const PoseSchema = z.record(z.string(), z.record(z.string(), z.number()))

export const ActorNode = BaseNode.extend({
  id: objectId('luwactor'),
  type: nodeType(ACTOR_KIND),
  /** World metres: where its feet are. */
  position: z.tuple([z.number(), z.number(), z.number()]),
  /** Degrees about y: 0 looks along +Z, 90 along +X. */
  facing: z.number().default(0),
  /** Metres, head to heel. */
  height: z.number().min(0.9).max(2.2).default(1.75),
  color: z.string().default('#ece9e4'),
  /** How it stands when no shot moves it. */
  pose: PoseSchema.default({}),
})
export type ActorNode = z.infer<typeof ActorNode>

/** What an agent reads about the kind (MCP); never shown, so it stays English. */
const FOR_MODEL =
  "A person in the project's film (Luw Shots): a plain figure standing with its feet at position (world metres, y up), turned facing degrees about y (0 looks along +Z), height metres tall, in color. pose holds its joints' moves in degrees from standing, by joint: head {nod, tilt, turn}, spine {bend, lean, turn}, rightUpperArm/leftUpperArm {raise, forward, twist}, rightLowerArm/leftLowerArm {bend}, rightUpperLeg/leftUpperLeg {forward, out, twist}, rightLowerLeg/leftLowerLeg {bend, foot}; turn and lean are positive to its left; it always stands on its lowest heel, toe or knee. A shot's cast animates it with keys over the shot."

export const actorDefinition = {
  kind: ACTOR_KIND,
  schemaVersion: 1,
  schema: ActorNode,
  category: 'furnish',
  defaults: () => ({
    object: 'node',
    parentId: null,
    visible: true,
    metadata: {},
    position: [0, 0, 0],
    facing: 0,
    height: 1.75,
    color: '#ece9e4',
    pose: {},
  }),
  capabilities: { deletable: true },
  presentation: {
    label: 'Person',
    description: "A person in the project's film.",
    icon: { kind: 'iconify', name: 'lucide:person-standing' },
    paletteSection: 'furnish',
    hidden: true,
  },
  mcp: { description: FOR_MODEL },
} as unknown as NodeDefinition<typeof ActorNode>
