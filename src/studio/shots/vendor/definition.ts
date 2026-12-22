// Vendored from Luw Studio (emiralp/luwstudio2 abe934a3e, apps/editor/luw/shots/definition.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// The `luwai:shot` node: one camera move of the project's film, saved with the
// scene (so it reaches versions, collaborators and the assistant like any other
// piece). It draws nothing in the model: its path and keys show in the view
// only while the Shots panel is open (./presentation.tsx). What the people and
// objects do is not the shot's: they follow the film's action (`luwai:track`),
// of which the shot films a stretch (./film.ts).

import { BaseNode, type NodeDefinition, nodeType, objectId } from '@pascal-app/core'
import { z } from 'zod'
import { FOLLOW_MODES } from './follow.js'
import { SHOT_KIND } from './kind.js'

const Vec3 = z.tuple([z.number(), z.number(), z.number()])

export const ShotKeySchema = z.object({
  position: Vec3,
  target: Vec3,
  fov: z.number().min(10).max(120).default(45),
  /** Degrees the camera turns about its line of sight, clockwise as seen through it; left out, level. */
  roll: z.number().min(-180).max(180).optional(),
  hold: z.number().min(0).max(30).optional(),
})

export const ShotNode = BaseNode.extend({
  id: objectId('luwshot'),
  type: nodeType(SHOT_KIND),
  /** The camera's keys, in the order it passes them. */
  keys: z.array(ShotKeySchema).default([]),
  /** Seconds, holds included. */
  duration: z.number().min(1).max(120).default(8),
  ease: z.enum(['smooth', 'linear']).default('smooth'),
  /** The ready-made move it started as, if any (its name in the list). */
  move: z.string().optional(),
  /** Its place in the film; shots left out of the film keep theirs. */
  order: z.number().default(0),
  /** Whether the film plays it. */
  inFilm: z.boolean().default(true),
  /** The second of the action it begins filming; left out, where the film shots before it end (./film.ts). */
  start: z.number().min(0).max(3600).optional(),
  /** The actor its camera follows (./follow.ts): `look` aims at it, `ride` goes along with it. */
  follow: z.object({ targetId: z.string(), mode: z.enum(FOLLOW_MODES) }).optional(),
})
export type ShotNode = z.infer<typeof ShotNode>

/** What an agent reads about the kind (MCP); never shown, so it stays English. */
const FOR_MODEL =
  "One camera move of the project's film (Luw Shots): keys are where the camera stands (position), what it looks at (target), its vertical lens in degrees (fov) and an optional roll in degrees (the camera turned about its line of sight, positive clockwise as seen through it; left out, level), with an optional hold in seconds; the camera glides through every key on a smooth curve at one speed, picking up and stopping gently when ease is \"smooth\"; one key is a still camera. duration is the shot's length in seconds, holds included; order is its place in the film; inFilm whether the film plays it. The film's people and moving objects follow one action timeline in seconds (luwai:track); start is the second of that action the shot begins filming: left out, it begins where the film shots before it end, so the film's time is the action's; set it to film the same action again from another camera. follow, when present, makes the camera follow one actor (a luwai:actor, or a scene piece a luwai:track moves; targetId its id): mode \"look\" keeps the eye on its keys and aims at the actor (a little above its feet; a piece's middle) wherever it is in the action; mode \"ride\" moves the whole keyed camera, eye and aim, by how far the actor has gone since the shot's first frame, so the keys are where the camera stands from where the actor starts. World metres, y up. It draws nothing in the model."

export const shotDefinition = {
  kind: SHOT_KIND,
  schemaVersion: 3,
  schema: ShotNode,
  category: 'furnish',
  defaults: () => ({
    object: 'node',
    parentId: null,
    visible: true,
    metadata: {},
    keys: [],
    duration: 8,
    ease: 'smooth',
    order: 0,
    inFilm: true,
  }),
  capabilities: { deletable: true },
  presentation: {
    label: 'Shot',
    description: "A camera move of the project's film.",
    icon: { kind: 'iconify', name: 'lucide:clapperboard' },
    paletteSection: 'furnish',
    hidden: true,
  },
  mcp: { description: FOR_MODEL },
} as unknown as NodeDefinition<typeof ShotNode>
