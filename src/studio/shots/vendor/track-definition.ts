// Vendored from Luw Studio (emiralp/luwstudio2 75640b9ac, apps/editor/luw/shots/track-definition.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// The `luwai:track` node: how one figure (`luwai:actor`) or object moves over the film's action
// (Luw Shots, 2026-12-15), one track per thing, its id `luwtrack_<targetId>` so it is known from
// the target alone. Keys sit on the action's clock in seconds (./film.ts), not on a shot, so
// deleting, reordering or lengthening a shot never moves them. It draws nothing; ./track.ts
// reads it.

import { BaseNode, type NodeDefinition, nodeType, objectId } from '@pascal-app/core'
import { z } from 'zod'
import { PoseSchema } from './actor-definition.js'
import { EASES } from './channels.js'
import { TRACK_KIND } from './kind.js'

// The eases live with the code that plays them (./channels.ts); a track's keys name them.
export { EASES, type Ease } from './channels.js'

const Vec3 = z.tuple([z.number(), z.number(), z.number()])

/** A move of a figure's model (luwai:actor `model.clips`), as a key starts it. */
export const ClipSchema = z.object({
  id: z.string(),
  /** Seconds into the move it starts at; left out, 0. */
  offset: z.number().min(0).max(120).optional(),
  /** Left out: the move's own (model.clips[].loop). */
  loop: z.boolean().optional(),
})
export type Clip = z.infer<typeof ClipSchema>

/** The parts of each body an object can be held by or touch (./limbs.ts finds them). */
export const PARTS_OF = {
  human: ['rightHand', 'leftHand', 'rightFoot', 'leftFoot', 'head'],
  quadruped: ['mouth', 'frontRightPaw', 'frontLeftPaw', 'rearRightPaw', 'rearLeftPaw'],
} as const
const PARTS = [...PARTS_OF.human, ...PARTS_OF.quadruped] as const
export type Part = (typeof PARTS)[number]

/** An object held by an actor, as a key starts it (./hold.ts). */
export const HeldSchema = z.object({
  /** The actor (luwai:actor) holding it. */
  by: z.string(),
  part: z.enum(PARTS),
  /** Where on the part it is; left out, the part's own side: the palm, the toes, the crown, the muzzle. */
  side: z.enum(['above', 'below']).optional(),
  /** It stays level, turning only with the actor; left out, it turns with the part. */
  upright: z.boolean().optional(),
  /** It is at the part at t only, and goes on from there to the next key; left out, it goes with the part. */
  touch: z.boolean().optional(),
  /** Moved off where it touches the part, metres, in the frame it turns with. */
  offset: Vec3.optional(),
})
export type Held = z.infer<typeof HeldSchema>

export const TrackKeySchema = z.object({
  /** Seconds of the film's action (./film.ts). */
  t: z.number().min(0).max(3600),
  /** Where the target is, in the frame and metres of its own `position`. */
  position: Vec3.optional(),
  /** Radians, as the target's own `rotation`; never wrapped (2π more is one more turn). */
  rotation: Vec3.optional(),
  /** A figure's joints (luwai:actor `pose`): a joint or move left out is 0. */
  pose: PoseSchema.optional(),
  /** A move of the figure's model starting at t; null ends a move there. */
  clip: ClipSchema.nullable().optional(),
  /** An object held by an actor from t on; null lets it go at t, where it is then. */
  held: HeldSchema.nullable().optional(),
  /**
   * How the values go on to the next key that holds them; left out, smooth, but before a key that
   * takes the object into a hand, step: it stays put until it is taken. `arc`: an object through
   * the air as if thrown; `bounce`: down to the floor and up again.
   */
  ease: z.enum(EASES).optional(),
  /**
   * The procedural animations of the way from this place to the next (./track.ts), left out off:
   * `face` turns the target to the way it goes and back to its keyed turn where it stops; `walk`
   * strides a figure's legs with the distance (an object never strides).
   */
  face: z.boolean().optional(),
  walk: z.boolean().optional(),
})
export type TrackKey = z.infer<typeof TrackKeySchema>

export const TrackNode = BaseNode.extend({
  id: objectId('luwtrack'),
  type: nodeType(TRACK_KIND),
  /** The figure (luwai:actor) or object the keys move. */
  targetId: z.string(),
  /** In time order. */
  keys: z.array(TrackKeySchema).default([]),
  /**
   * An object's host when it was first keyed (its parentId then): its keys are in that host's
   * frame, so they apply only while it stands on it (./track.ts movedOffHost). A person's has none.
   */
  hostId: z.string().optional(),
})
export type TrackNode = z.infer<typeof TrackNode>

/** What an agent reads about the kind (MCP); never shown, so it stays English. */
const FOR_MODEL =
  "How one figure (luwai:actor) or object moves over the film's action (Luw Shots), one track per thing: targetId is its id, keys its keyframes in time order. Each key: t, seconds of the action (by default the film's own time; see luwai:shot start), and any of position (where it is, in the same frame and metres as the target's own position: a figure's feet, world metres), rotation ([x, y, z] radians as the target's own rotation; not wrapped: 2π more is one more turn), pose (a figure's joint moves in degrees as luwai:actor pose; a joint left out is 0) and ease, how the values go on to the next key that holds them: smooth (default: through middle keys without stopping, gently at the first and last), linear (one speed), in (speeds up: a fall), out (slows down: a throw rising), step (holds, then jumps at the next key: a cut). Position, rotation and pose each move on their own between the keys that hold them, held before the first and after the last; without keys of one the target shows its own. Between two places the target goes along a smooth path through them. Keys alone only move and turn: nothing turns or strides by itself. Two procedural animations, each off unless true, are set on a key with a position for the way from it to the next place, as ease is: face (the target turns to face the way it goes, easing in and out at the ends, and is back at its keyed rotation where it stops; for walking somewhere, or furniture pushed along) and walk (a figure's legs stride with the distance walked, an actor with a model playing its own walking move in step; objects never stride). A slide, sitting down, a dive or a sideways step leaves both off. held, only for an object: from t on it is held by an actor ({by: the luwai:actor id, part: rightHand, leftHand, rightFoot, leftFoot or head of a humanoid, mouth, frontRightPaw, frontLeftPaw, rearRightPaw or rearLeftPaw of a quadruped, side: above or below the part, left out the palm, the toes, the crown or the muzzle, upright: true keeps it level, touch: true only touches it at t and goes on to the next key, as a key whose ease is arc or bounce does, offset: metres off where it touches}) and goes with that part, needing no position; null lets it go at t where it is then. Into a hold it stays put from the key before (step) unless that key's ease is linear, in, out, arc or bounce. Two more eases for an object's place: arc (through the air under gravity, as if thrown) and bounce (down to the floor and up to the next place). clip, only for a figure with a model (luwai:actor model): one of its model's moves from t on ({id: a model.clips id, offset: seconds into the move it starts at, loop: true repeats it until the next clip key, false plays it once and then the pose comes back; left out, the move's own}), faded in over a quarter second up to t, shown in place of the pose keys, which go on underneath; null ends a move at t. hostId, an object's parent when its track was made (the editor sets it): once the object is moved onto another parent its keys don't apply and it stands where it is, until its keys are written whole again (animate), which takes its parent then. It draws nothing."

export const trackDefinition = {
  kind: TRACK_KIND,
  schemaVersion: 4,
  schema: TrackNode,
  category: 'furnish',
  defaults: () => ({ object: 'node', parentId: null, visible: true, metadata: {}, keys: [] }),
  capabilities: { deletable: true },
  tree: { hidden: () => true },
  presentation: {
    label: 'Animation',
    description: 'How an actor moves in the film.',
    icon: { kind: 'iconify', name: 'lucide:route' },
    paletteSection: 'furnish',
    hidden: true,
  },
  mcp: { description: FOR_MODEL },
} as unknown as NodeDefinition<typeof TrackNode>
