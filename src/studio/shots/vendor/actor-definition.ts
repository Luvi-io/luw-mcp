// Vendored from Luw Studio (emiralp/luwstudio2 abe934a3e, apps/editor/luw/shots/actor-definition.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// The `luwai:actor` node: a figure in the project's film (Luw Shots, 2026-12-13), a humanoid
// or a four-legged one (./bodies.ts), plain as an architect's model, drawn in the 3D view and
// in every picture. It stands where it is put, turned and posed as saved; its track
// (./track-definition.ts) moves, turns and poses it over the film's action.

import { BaseNode, type NodeDefinition, nodeType, objectId } from '@pascal-app/core'
import { z } from 'zod'
import { ACTOR_KIND } from './kind.js'

/** Each joint's moves in degrees (its body's joints, ./bodies.ts); what a joint cannot do is left out when read. */
export const PoseSchema = z.record(z.string(), z.record(z.string(), z.number()))

/** A move of a rigged character (./moves.ts plays it): baked into its file, or kept in one of its own. */
export const RigClip = z.object({
  /** The rigger's stock clip id (human_000089), or a described move's own. */
  id: z.string(),
  /** Its animation's name in the model file; a described move's words. */
  name: z.string(),
  /** Its length, seconds. */
  seconds: z.number().positive().max(120),
  /** It repeats until the next move; off, it plays once and the pose comes back. */
  loop: z.boolean(),
  /** A move described in words (./rig/motion.ts): a GLB of its animation alone, on our CDN. */
  src: z.string().optional(),
})
export type RigClip = z.infer<typeof RigClip>

/** The moves a character keeps: its ten stock ones and those described for it. */
export const MAX_MOVES = 40

/** The rigger's skeletons: 52 bones for a humanoid, 33 for a four-legged one. */
export const RIG_KINDS = ['human', 'quadruped'] as const
export type RigKind = (typeof RIG_KINDS)[number]

export const ActorNode = BaseNode.extend({
  id: objectId('luwactor'),
  type: nodeType(ACTOR_KIND),
  /** World metres: where its feet are. */
  position: z.tuple([z.number(), z.number(), z.number()]),
  /** Radians: y turns it about the vertical (0 looks along +Z, π/2 along +X); x leans it forward, z to its right, about its middle. */
  rotation: z.tuple([z.number(), z.number(), z.number()]).default([0, 0, 0]),
  /** Its skeleton (./bodies.ts BODY_KINDS); one this editor does not know draws as a humanoid. */
  body: z.string().default('humanoid'),
  /** Metres, head to heel (four-legged: the top of its head standing). */
  height: z.number().min(0.2).max(3).default(1.75),
  color: z.string().default('#ece9e4'),
  /** How it stands when no track moves it. */
  pose: PoseSchema.default({}),
  /** A mannequin's moves described in words; its stock ones come from Shots' move library (./rig/library.ts). */
  clips: z.array(RigClip).max(MAX_MOVES).optional(),
  /** A rigged character drawn in place of the mannequin, posed through the same joints. */
  model: z
    .object({
      /** The rigged character, packed (meshopt, WebP), on our CDN. */
      src: z.string(),
      /** The rigger's skeleton; `body` matches it. */
      rig: z.enum(RIG_KINDS),
      clips: z.array(RigClip).max(MAX_MOVES).default([]),
      /** The 3D Gen generation or asset id it was made from. */
      from: z.string().optional(),
    })
    .optional(),
})
export type ActorNode = z.infer<typeof ActorNode>

/** What an agent reads about the kind (MCP); never shown, so it stays English. */
const FOR_MODEL =
  "A figure in the project's film (Luw Shots): body is humanoid (a plain mannequin for a person, a player, a robot) or quadruped (a dog); it stands with its feet at position (world metres, y up), height metres tall (a quadruped to the top of its head), in color. rotation [x, y, z] in radians: y turns it about the vertical (0 looks along +Z, π/2 along +X), x leans it forward and z to its right about its middle (x −π/2 lies it on its back); turned or not it stands on its lowest point at position's y. pose holds its joints' moves in degrees from standing, by joint. A humanoid: head {nod, tilt, turn}, spine {bend, lean, turn}, rightUpperArm/leftUpperArm {raise, forward, twist}, rightLowerArm/leftLowerArm {bend}, rightUpperLeg/leftUpperLeg {forward, out, twist}, rightLowerLeg/leftLowerLeg {bend, foot}; turn and lean are positive to its left. A quadruped: body {rise, turn}, neck {raise, turn}, head {nod}, tail {raise, wag}, frontRightLeg/frontLeftLeg/rearRightLeg/rearLeftLeg {forward, out}, frontRightKnee/frontLeftKnee/rearRightKnee/rearLeftKnee {bend}. This is how it stands when nothing animates it; a luwai:track whose targetId is its id moves, turns and poses it over the film's action. clips, on a mannequin, are moves described for it in words ({id, name, seconds, loop, src}); leave them as they are. model, when present, is a rigged character the editor made from a 3D Gen model (Add a skeleton), drawn in place of the mannequin and posed through the same joints: src its file, rig its skeleton (human or quadruped, as body), clips its moves ({id, name, seconds, loop}) that a track's clip keys play: those baked into the file, and moves described in words, each with src, a file of its own holding that move alone (Describe a move); from what it was made from; leave it as it is."

export const actorDefinition = {
  kind: ACTOR_KIND,
  schemaVersion: 4,
  schema: ActorNode,
  category: 'furnish',
  defaults: () => ({
    object: 'node',
    parentId: null,
    visible: true,
    metadata: {},
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    body: 'humanoid',
    height: 1.75,
    color: '#ece9e4',
    pose: {},
  }),
  capabilities: { deletable: true },
  presentation: {
    label: 'Actor',
    description: "An actor in the project's film.",
    icon: { kind: 'iconify', name: 'lucide:person-standing' },
    paletteSection: 'furnish',
    hidden: true,
  },
  mcp: { description: FOR_MODEL },
} as unknown as NodeDefinition<typeof ActorNode>
