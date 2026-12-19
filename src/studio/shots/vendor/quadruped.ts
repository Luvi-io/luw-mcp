// Vendored from Luw Studio (emiralp/luwstudio2 d496f2895, apps/editor/luw/shots/quadruped.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// A four-legged body for Shots' people (2026-12-13): a dog, as plain as the person, for a
// film's previz. Its back pitches and turns from the hips; the neck reaches forward and up,
// the head nods on it, the tail rises and wags; each leg swings forward and out and folds at
// the knee. It stands on its lowest paw, knee, haunch or chest, so folded legs lay it down and
// a raised front sits it. It trots: the diagonal legs step together. Pure but for three's maths.

import { Quaternion, Vector3 } from 'three'
import type { ReadyPose } from './bodies.js'
import { type BoneSpec, type Drag, groundHeight, type Shape } from './figure.js'
import { angleIn, type Bend, type Pose } from './rig.js'
import type { Gait } from './track.js'

const LEGS = [
  ['frontRightLeg', 'frontRightKnee', 'Front right leg', 'Front right knee'],
  ['frontLeftLeg', 'frontLeftKnee', 'Front left leg', 'Front left knee'],
  ['rearRightLeg', 'rearRightKnee', 'Back right leg', 'Back right knee'],
  ['rearLeftLeg', 'rearLeftKnee', 'Back left leg', 'Back left knee'],
] as const

const LEG: readonly Bend[] = [
  { id: 'forward', label: 'Leg forward', min: -60, max: 120 },
  { id: 'out', label: 'Leg out', min: -15, max: 45 },
]
const KNEE: readonly Bend[] = [{ id: 'bend', label: 'Knee bend', min: 0, max: 150 }]

export const DOG_BENDS: Readonly<Record<string, readonly Bend[]>> = {
  body: [
    { id: 'rise', label: 'Lift the front', min: -20, max: 70 },
    { id: 'turn', label: 'Turn the body', min: -45, max: 45 },
  ],
  neck: [
    { id: 'raise', label: 'Raise the neck', min: -60, max: 45 },
    { id: 'turn', label: 'Turn the neck', min: -80, max: 80 },
  ],
  head: [{ id: 'nod', label: 'Nod', min: -45, max: 45 }],
  tail: [
    { id: 'raise', label: 'Raise the tail', min: -60, max: 60 },
    { id: 'wag', label: 'Wag the tail', min: -70, max: 70 },
  ],
  ...Object.fromEntries(
    LEGS.flatMap(([leg, knee]) => [
      [leg, LEG],
      [knee, KNEE],
    ]),
  ),
}

export const DOG_LABELS: Readonly<Record<string, string>> = {
  body: "Dog's back",
  neck: "Dog's neck",
  head: "Dog's head",
  tail: 'Tail',
  ...Object.fromEntries(
    LEGS.flatMap(([leg, knee, legLabel, kneeLabel]) => [
      [leg, legLabel],
      [knee, kneeLabel],
    ]),
  ),
}

/** A dog's measures for its height (the top of its head standing), metres. */
function dogOf(height: number) {
  const h = height
  return {
    h,
    upper: 0.27 * h,
    lower: 0.25 * h,
    paw: 0.035 * h,
    length: 0.62 * h,
    hipX: 0.08 * h,
    neck: 0.27 * h,
    tail: 0.3 * h,
    belly: 0.11 * h,
  }
}

const DEG = Math.PI / 180
const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const about = (axis: Vector3, degrees: number) =>
  new Quaternion().setFromAxisAngle(axis, degrees * DEG)
/** The neck's rest: reaching forward and up at this many degrees over level. */
const NECK_REST = 40
/** The tail's rest: reaching back and up at this many degrees over level. */
const TAIL_REST = 25

/** Every bone's turn for a dog's pose. */
export function dogTurns(pose: Pose): Record<string, Quaternion> {
  const a = (joint: string, id: string) => angleIn(DOG_BENDS, pose, joint, id)
  // Reaching along +Z (back: -Z) at `up` degrees over level, turned `round` about y: the bone's +Y.
  const reach = (up: number, round: number, back: boolean) =>
    about(Y, round).multiply(about(X, back ? -(90 - up) : 90 - up))
  const turns: Record<string, Quaternion> = {
    body: about(Y, a('body', 'turn')).multiply(about(X, -a('body', 'rise'))),
    neck: reach(NECK_REST + a('neck', 'raise'), a('neck', 'turn'), false),
    // The head level when the neck rests, nodding down from there.
    head: about(X, -(90 - NECK_REST) - a('neck', 'raise') + a('head', 'nod')),
    tail: reach(TAIL_REST + a('tail', 'raise'), a('tail', 'wag'), true),
  }
  for (const [leg, knee] of LEGS) {
    const side = leg.includes('Right') ? -1 : 1
    turns[leg] = about(Z, side * a(leg, 'out')).multiply(about(X, -a(leg, 'forward')))
    turns[knee] = about(X, a(knee, 'bend'))
  }
  return turns
}

/** A dog's bones and shapes for its height (./figure.ts); its feet's middle under the body's. */
export function dogBones(height: number): BoneSpec[] {
  const d = dogOf(height)
  const capsule = (radius: number, total: number): Shape => ({
    kind: 'capsule',
    radius,
    length: Math.max(0.001, total - 2 * radius),
  })
  const legs = LEGS.flatMap(([leg, knee]): BoneSpec[] => {
    const side = leg.includes('Right') ? -1 : 1
    const front = leg.startsWith('front')
    return [
      {
        id: leg,
        parent: front ? 'chest' : 'body',
        at: [side * d.hipX, -0.02 * d.h, 0],
        parts: [{ shape: capsule(0.045 * d.h, d.upper + 0.05 * d.h), at: [0, -d.upper / 2, 0] }],
      },
      {
        id: knee,
        parent: leg,
        at: [0, -d.upper, 0],
        parts: [
          { shape: capsule(0.03 * d.h, d.lower + 0.03 * d.h), at: [0, -d.lower / 2, 0] },
          {
            shape: { kind: 'sphere', radius: d.paw },
            at: [0, -d.lower, 0.012 * d.h],
            scale: [1, 0.75, 1.3],
          },
        ],
      },
    ]
  })
  return [
    {
      // The hips, half a body behind the dog's place, so it turns about its middle.
      id: 'body',
      parent: null,
      at: [0, 0, -d.length / 2],
      parts: [
        {
          shape: capsule(d.belly, d.length + 2 * d.belly),
          at: [0, 0.03 * d.h, d.length / 2],
          rotation: [Math.PI / 2, 0, 0],
          scale: [0.85, 1, 1],
        },
      ],
    },
    { id: 'chest', parent: 'body', at: [0, 0, d.length], parts: [] },
    {
      id: 'neck',
      parent: 'chest',
      at: [0, 0.06 * d.h, 0.03 * d.h],
      parts: [{ shape: capsule(0.055 * d.h, d.neck + 0.05 * d.h), at: [0, d.neck / 2, 0] }],
    },
    {
      id: 'head',
      parent: 'neck',
      at: [0, d.neck, 0],
      parts: [
        {
          shape: { kind: 'sphere', radius: 0.085 * d.h },
          at: [0, 0.01 * d.h, 0.02 * d.h],
          scale: [0.9, 0.85, 1.05],
        },
        {
          shape: capsule(0.045 * d.h, 0.17 * d.h),
          at: [0, -0.015 * d.h, 0.11 * d.h],
          rotation: [Math.PI / 2, 0, 0],
        },
        {
          shape: { kind: 'sphere', radius: 0.022 * d.h },
          at: [0, -0.005 * d.h, 0.19 * d.h],
          paint: 'dark',
        },
        {
          shape: capsule(0.025 * d.h, 0.11 * d.h),
          at: [-0.055 * d.h, 0.08 * d.h, -0.01 * d.h],
          rotation: [0.25, 0, 0.35],
          scale: [1, 1, 0.5],
        },
        {
          shape: capsule(0.025 * d.h, 0.11 * d.h),
          at: [0.055 * d.h, 0.08 * d.h, -0.01 * d.h],
          rotation: [0.25, 0, -0.35],
          scale: [1, 1, 0.5],
        },
      ],
    },
    {
      id: 'tail',
      parent: 'body',
      at: [0, 0.06 * d.h, -0.03 * d.h],
      parts: [{ shape: capsule(0.022 * d.h, d.tail), at: [0, d.tail / 2, 0] }],
    },
    ...legs,
  ]
}

/** How high a dog's hips stand: on its lowest paw, knee, haunch or chest. */
export function dogGround(height: number, turns: Readonly<Record<string, Quaternion>>): number {
  const d = dogOf(height)
  const contacts = [
    { bone: 'body', at: [0, -d.belly + 0.02 * d.h, -0.02 * d.h] as [number, number, number] },
    { bone: 'chest', at: [0, -d.belly + 0.02 * d.h, 0] as [number, number, number] },
    ...LEGS.flatMap(([, knee]) => [
      { bone: knee, at: [0, -d.lower - d.paw * 0.75, 0] as [number, number, number] },
      { bone: knee, at: [0, 0, 0.03 * d.h] as [number, number, number] },
    ]),
  ]
  return groundHeight(dogBones(height), turns, contacts)
}

/** A full stride of a dog of this height, metres. */
export function dogStride(height: number): number {
  const d = dogOf(height)
  return 4 * (d.upper + d.lower) * Math.sin(25 * DEG)
}

/** The pose with a trot on it: diagonal legs together, the tail swinging. */
export function dogGait(pose: Pose, gait: Gait, height: number): Pose {
  const lying = angleIn(DOG_BENDS, pose, 'rearRightKnee', 'bend') / 120
  const w = gait.weight * Math.min(1, Math.max(0, 1 - lying))
  if (w <= 0) return pose
  const phase = (2 * Math.PI * gait.distance) / dogStride(height)
  const s = Math.sin(phase)
  const c = Math.cos(phase)
  const out: Pose = { ...pose }
  const a = (joint: string, id: string) => angleIn(DOG_BENDS, pose, joint, id)
  for (const [leg, knee] of LEGS) {
    const lead = leg === 'frontRightLeg' || leg === 'rearLeftLeg' ? 1 : -1
    out[leg] = {
      ...pose[leg],
      forward: a(leg, 'forward') + (25 * lead * s - a(leg, 'forward')) * w,
    }
    out[knee] = {
      ...pose[knee],
      bend: a(knee, 'bend') + (5 + 45 * Math.max(0, lead * c) ** 1.5 - a(knee, 'bend')) * w,
    }
  }
  out.tail = { ...pose.tail, wag: a('tail', 'wag') + 20 * Math.sin(2 * phase) * w }
  return out
}

const reach = (joint: string, frame: string, back: boolean, rest: number, round: string): Drag => ({
  joint,
  bone: joint,
  frame,
  kind: 'reach',
  back,
  rest,
  up: 'raise',
  round,
})

/** Which joint a drag on each of a dog's bones turns (the body moves the dog instead). */
export const DOG_DRAGS: Readonly<Record<string, Drag>> = {
  neck: reach('neck', 'chest', false, NECK_REST, 'turn'),
  head: reach('neck', 'chest', false, NECK_REST, 'turn'),
  tail: reach('tail', 'body', true, TAIL_REST, 'wag'),
  ...Object.fromEntries(
    LEGS.flatMap(([leg, knee]) => {
      const side = leg.includes('Right') ? -1 : 1
      const frame = leg.startsWith('front') ? 'chest' : 'body'
      return [
        [leg, { joint: leg, bone: leg, frame, kind: 'limb', side, out: 'out', forward: 'forward' }],
        [knee, { joint: knee, bone: knee, frame: leg, kind: 'knee', bend: 'bend' }],
      ]
    }),
  ),
}

/** A dog's ready-made poses (./bodies.ts withReadyPose). */
export const DOG_POSES: readonly ReadyPose[] = [
  { id: 'stand', label: 'Stand', pose: {}, whole: true },
  {
    id: 'sit',
    label: 'Sit',
    whole: true,
    pose: {
      body: { rise: 42 },
      frontRightLeg: { forward: -42 },
      frontLeftLeg: { forward: -42 },
      rearRightLeg: { forward: 75 },
      rearRightKnee: { bend: 145 },
      rearLeftLeg: { forward: 75 },
      rearLeftKnee: { bend: 145 },
      neck: { raise: -20 },
    },
  },
  {
    id: 'lie-down',
    label: 'Lie down',
    whole: true,
    pose: {
      frontRightLeg: { forward: 85 },
      frontRightKnee: { bend: 10 },
      frontLeftLeg: { forward: 85 },
      frontLeftKnee: { bend: 10 },
      rearRightLeg: { forward: 70, out: 15 },
      rearRightKnee: { bend: 145 },
      rearLeftLeg: { forward: 70, out: 15 },
      rearLeftKnee: { bend: 145 },
      neck: { raise: -15 },
      tail: { raise: -40 },
    },
  },
  {
    id: 'paw',
    label: 'Give a paw',
    whole: true,
    pose: {
      body: { rise: 42 },
      frontRightLeg: { forward: 30 },
      frontRightKnee: { bend: 50 },
      frontLeftLeg: { forward: -42 },
      rearRightLeg: { forward: 75 },
      rearRightKnee: { bend: 145 },
      rearLeftLeg: { forward: 75 },
      rearLeftKnee: { bend: 145 },
      neck: { raise: -10 },
    },
  },
  {
    id: 'head-up',
    label: 'Head up',
    pose: { neck: { raise: 30 }, head: { nod: -20 }, tail: { raise: 40 } },
  },
  { id: 'sniff', label: 'Sniff the floor', pose: { neck: { raise: -60 }, head: { nod: 30 } } },
  { id: 'look-left', label: 'Look left', pose: { neck: { turn: 60 }, body: { turn: 10 } } },
  { id: 'look-right', label: 'Look right', pose: { neck: { turn: -60 }, body: { turn: -10 } } },
  { id: 'tail-up', label: 'Tail up', pose: { tail: { raise: 55 } } },
]
