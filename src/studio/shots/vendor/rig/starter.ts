// Vendored from Luw Studio (emiralp/luwstudio2 75640b9ac, apps/editor/luw/shots/rig/starter.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// The stock moves a character is rigged with (Luw Shots, 2026-12-15): ten for a humanoid and ten
// for a four-legged one, picked from the rigger's catalog of 447 (fal hyper3d rigging). The
// rigger bakes them into the character's file; ../moves.ts plays them on the film's clock.
// Labels follow the senses rule: no bare word with another sense in the catalog ("Run" is a
// kitchen run, so the human one is Jog; "Idle" is Stand still; "Walk" is the walkthrough's
// button, so Walking; the seated loop is Sitting, apart from the ready pose Sit).

import type { ActorNode, RigClip } from '../actor-definition.js'
import type { BodyKind } from '../bodies.js'

/** A locomotion move's place among a walker's speeds (../moves.ts STRIDES). */
export type GaitTag = 'walk' | 'run' | 'trot' | 'stroll'

export type StarterMove = {
  /** The rigger's clip id. */
  id: string
  label: string
  /** Its length, seconds: (frames − 1) / 30. */
  seconds: number
  /** Whether it repeats by default. */
  loop: boolean
  /** Metres one play carries the figure along +Z (the catalog's); null in place. */
  travel: number | null
  /** A locomotion move: kept in step with the distance walked. */
  gait?: GaitTag
}

export const STARTER: Readonly<Record<BodyKind, readonly StarterMove[]>> = {
  humanoid: [
    { id: 'human_000090', label: 'Stand still', seconds: 8.333, loop: true, travel: null },
    {
      id: 'human_000089',
      label: 'Walking',
      seconds: 1.033,
      loop: true,
      travel: 1.8452,
      gait: 'walk',
    },
    { id: 'human_000029', label: 'Jog', seconds: 2.567, loop: true, travel: 5.0734, gait: 'run' },
    // No plain standing wave is in the catalog.
    { id: 'human_000052', label: 'Salute', seconds: 2.833, loop: false, travel: null },
    // A seated loop: no stand-to-sit move is in the catalog.
    { id: 'human_000085', label: 'Sitting', seconds: 9.567, loop: true, travel: null },
    { id: 'human_000030', label: 'Jump', seconds: 1.867, loop: false, travel: null },
    { id: 'human_000076', label: 'Kick', seconds: 1.5, loop: false, travel: null },
    { id: 'human_000027', label: 'Hip hop dance', seconds: 4.467, loop: true, travel: null },
    { id: 'human_000079', label: 'Salsa dance', seconds: 4.5, loop: true, travel: null },
    {
      id: 'human_000183',
      label: 'Stroll and look around',
      seconds: 11.967,
      loop: true,
      travel: 16.6151,
      gait: 'stroll',
    },
  ],
  quadruped: [
    { id: 'canine_000001', label: 'Stand still', seconds: 3.567, loop: true, travel: null },
    {
      id: 'canine_000041',
      label: 'Walking',
      seconds: 1.167,
      loop: true,
      travel: 0.9989,
      gait: 'walk',
    },
    {
      id: 'canine_000040',
      label: 'Trot',
      seconds: 0.633,
      loop: true,
      travel: 1.6648,
      gait: 'trot',
    },
    // An in-place loop: how far a play carries it is measured from the model's feet.
    { id: 'canine_000002', label: 'Gallop', seconds: 0.767, loop: true, travel: null, gait: 'run' },
    { id: 'canine_000032', label: 'Sit', seconds: 11.633, loop: true, travel: null },
    { id: 'canine_000026', label: 'Lie down', seconds: 19.167, loop: true, travel: null },
    { id: 'canine_000036', label: 'Jump up', seconds: 2.333, loop: false, travel: null },
    { id: 'canine_000017', label: 'Eat', seconds: 6.433, loop: true, travel: null },
    // Up onto its hind legs: no tail-wag move is in the catalog.
    { id: 'canine_000003', label: 'Beg', seconds: 2.667, loop: false, travel: null },
    { id: 'canine_000043', label: 'Sleep', seconds: 1.667, loop: true, travel: null },
  ],
}

const byId = new Map(
  Object.values(STARTER).flatMap((moves) => moves.map((m) => [m.id, m] as const)),
)

/** A stock move by its clip id, of either body. */
export function starterMove(id: string): StarterMove | undefined {
  return byId.get(id)
}

/** Where a mannequin's stock moves are served from (apps/editor/public), a file per move by its id (./library.ts). */
export const MOVES_DIR = '/shots/moves'

const stockOf = (body: BodyKind): RigClip[] =>
  STARTER[body].map(({ id, label, seconds, loop }) => ({
    id,
    name: label,
    seconds,
    loop,
    src: `${MOVES_DIR}/${id}.glb`,
  }))

/** A mannequin's stock moves by body: the starter list, each in a file of its own. */
export const STOCK: Readonly<Record<BodyKind, readonly RigClip[]>> = {
  humanoid: stockOf('humanoid'),
  quadruped: stockOf('quadruped'),
}

/** The moves an actor plays: a character's own, else its body's stock moves and those described for it. */
export function clipsOf(actor: Pick<ActorNode, 'body' | 'model' | 'clips'>): readonly RigClip[] {
  if (actor.model) return actor.model.clips
  // Described moves are a person's (./motion.ts reads a human take): a mannequin turned into a
  // dog keeps them for when it is a person again.
  if (actor.body === 'quadruped') return STOCK.quadruped
  return actor.clips?.length ? [...STOCK.humanoid, ...actor.clips] : STOCK.humanoid
}
