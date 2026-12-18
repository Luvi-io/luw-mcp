// Vendored from Luw Studio (emiralp/luwstudio2 86a8baaa7, apps/editor/luw/shots/bodies.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// The kinds of figure a Shots person can be (2026-12-13), by skeleton, as previz tools have
// them: a humanoid (./rig.ts), a plain mannequin that stands for anyone (a person, a
// footballer, a robot), and a four-legged one (./quadruped.ts). A body is its bones, joints
// and their moves, ready poses, how it stands and walks, and which drags turn which joint;
// every one keys, walks and is dragged into a pose the same way. A new kind is one entry here.

import type { Quaternion } from 'three'
import type { RigKind } from './actor-definition.js'
import type { BoneSpec, Drag } from './figure.js'
import {
  DOG_BENDS,
  DOG_DRAGS,
  DOG_LABELS,
  DOG_POSES,
  dogBones,
  dogGait,
  dogGround,
  dogStride,
  dogTurns,
} from './quadruped.js'
import {
  BENDS,
  type Bend,
  BIPED_DRAGS,
  bipedBones,
  bodyOf,
  hipsHeight,
  LIMB_LABELS,
  POSES,
  type Pose,
  type Turns,
  turnsOf,
} from './rig.js'
import type { Gait } from './track.js'
import { strideOf, withGait } from './walk.js'

/**
 * A ready-made pose: a `whole` one is the figure's whole pose (sit, stand); the others set only
 * the limbs they name, every move of each, over what the figure already does.
 */
export type ReadyPose = { id: string; label: string; pose: Pose; whole?: true }

/** `current` with a ready pose taken on; the zeros it sets drop when the pose is saved. */
export function withReadyPose(current: Pose, ready: ReadyPose): Pose {
  if (ready.whole) return ready.pose
  const out: Pose = { ...current }
  for (const [joint, moves] of Object.entries(ready.pose))
    out[joint] = { ...current[joint], ...moves }
  return out
}

export type Skeleton = {
  /** Each joint's moves. */
  bends: Readonly<Record<string, readonly Bend[]>>
  labels: Readonly<Record<string, string>>
  poses: readonly ReadyPose[]
  bones: (height: number) => BoneSpec[]
  turns: (pose: Pose) => Readonly<Record<string, Quaternion>>
  /** How high the root bone stands for this height and pose's turns. */
  ground: (height: number, turns: Readonly<Record<string, Quaternion>>) => number
  gait: (pose: Pose, gait: Gait, height: number) => Pose
  stride: (height: number) => number
  drags: Readonly<Record<string, Drag>>
  /** The joint the panel's sliders start on. */
  firstJoint: string
}

export const BODY_KINDS = ['humanoid', 'quadruped'] as const
export type BodyKind = (typeof BODY_KINDS)[number]

type Body = {
  label: string
  skeleton: Skeleton
  /** The rigger's skeleton of its kind: a character's, and the one its stock moves are made on (./rig/library.ts). */
  rig: RigKind
  /** Its height when made, and the heights it can have, metres. */
  height: number
  min: number
  max: number
  color: string
}

export const BODIES: Readonly<Record<BodyKind, Body>> = {
  humanoid: {
    label: 'Humanoid',
    skeleton: {
      bends: BENDS,
      labels: LIMB_LABELS,
      poses: POSES,
      bones: bipedBones,
      turns: (pose) => turnsOf(pose) as unknown as Record<string, Quaternion>,
      ground: (height, turns) => hipsHeight(bodyOf(height), turns as unknown as Turns),
      gait: withGait,
      stride: strideOf,
      drags: BIPED_DRAGS,
      firstJoint: 'rightUpperArm',
    },
    rig: 'human',
    height: 1.75,
    min: 0.9,
    max: 2.2,
    color: '#ece9e4',
  },
  quadruped: {
    label: 'Four-legged',
    skeleton: {
      bends: DOG_BENDS,
      labels: DOG_LABELS,
      poses: DOG_POSES,
      bones: dogBones,
      turns: dogTurns,
      ground: dogGround,
      gait: dogGait,
      stride: dogStride,
      drags: DOG_DRAGS,
      firstJoint: 'neck',
    },
    rig: 'quadruped',
    height: 0.7,
    min: 0.3,
    max: 1.3,
    color: '#a87b52',
  },
}

/** The body of a figure as saved; one this editor does not know draws as a humanoid. */
export function bodyFor(kind: string | undefined): Body {
  return BODIES[kind as BodyKind] ?? BODIES.humanoid
}
