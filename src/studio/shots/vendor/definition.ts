// Vendored from Luw Studio (emiralp/luwstudio2 324893845, apps/editor/luw/shots/definition.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// The `luwai:shot` node: one camera move of the project's film, saved with the
// scene (so it reaches versions, collaborators and the assistant like any other
// piece). It draws nothing in the model: its path and keys show in the view
// only while the Shots panel is open (./presentation.tsx).

import { BaseNode, type NodeDefinition, nodeType, objectId } from '@pascal-app/core'
import { z } from 'zod'
import { PoseSchema } from './actor-definition.js'
import { SHOT_KIND } from './kind.js'

const Vec3 = z.tuple([z.number(), z.number(), z.number()])

export const ShotKeySchema = z.object({
  position: Vec3,
  target: Vec3,
  fov: z.number().min(10).max(120).default(45),
  hold: z.number().min(0).max(30).optional(),
})

/** A person's keys in the shot: a pose at a share of its length (./cast.ts). */
export const CastTrackSchema = z.object({
  actorId: z.string(),
  keys: z.array(z.object({ at: z.number().min(0).max(1), pose: PoseSchema })),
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
  /** What the people (`luwai:actor`) do while it plays. */
  cast: z.array(CastTrackSchema).optional(),
})
export type ShotNode = z.infer<typeof ShotNode>

/** What an agent reads about the kind (MCP); never shown, so it stays English. */
const FOR_MODEL =
  'One camera move of the project\'s film (Luw Shots): keys are where the camera stands (position), what it looks at (target) and its vertical lens in degrees (fov), with an optional hold in seconds; the camera glides through every key on a smooth curve at one speed, picking up and stopping gently when ease is "smooth". duration is the shot\'s length in seconds, holds included; order is its place in the film; inFilm whether the film plays it; cast, for each person (actorId of a luwai:actor), keys of a pose at a share of the shot (at 0 its start, 1 its end), eased from one to the next and held before the first and after the last. World metres, y up. It draws nothing in the model.'

export const shotDefinition = {
  kind: SHOT_KIND,
  schemaVersion: 1,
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
