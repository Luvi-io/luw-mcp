// Vendored from Luw Studio (emiralp/luwstudio2 86a8baaa7, apps/editor/luw/shots/rig.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// A person in a shot (Luw Shots' people, 2026-12-13): the body's joints, the ways each one
// moves (in degrees from standing), the body's measures for a height, and ready-made poses.
// Pure, so the renderer, the film and the tests read one body: a pose in, every joint's turn
// and how high the hips stand out.
//
// The figure faces +Z with y up (Pascal's front), so its right hand is on -X. A joint's moves
// mean the same on both sides ("raise" lifts either arm out to its own side); the left and
// right mirror happens here. The hips stand so the lowest heel, toe or knee is on the floor:
// lift a leg and the figure stands on the other, bend both knees and it sits or kneels.

import { Quaternion, Vector3 } from 'three'
import type { ReadyPose } from './bodies.js'
import type { BoneSpec, Drag, Shape } from './figure.js'

export const LIMBS = [
  'head',
  'spine',
  'rightUpperArm',
  'rightLowerArm',
  'leftUpperArm',
  'leftLowerArm',
  'rightUpperLeg',
  'rightLowerLeg',
  'leftUpperLeg',
  'leftLowerLeg',
] as const
export type Limb = (typeof LIMBS)[number]

/**
 * A joint's moves, each an angle in degrees from standing; a move left out is 0. Joints by
 * name, so one pose shape serves every body (./bodies.ts): a person's, a dog's.
 */
export type Pose = { [joint: string]: Record<string, number> }

// Labels name the body part with the move: the page translator keys on the English alone, and
// a bare "Bend", "Head" or "Point" already reads in another sense (a pipe's, a header's, a dot).
export type Bend = { id: string; label: string; min: number; max: number }

export const LIMB_LABELS: Record<Limb, string> = {
  head: 'Head and neck',
  spine: 'Torso',
  rightUpperArm: 'Right arm',
  rightLowerArm: 'Right elbow',
  leftUpperArm: 'Left arm',
  leftLowerArm: 'Left elbow',
  rightUpperLeg: 'Right leg',
  rightLowerLeg: 'Right knee',
  leftUpperLeg: 'Left leg',
  leftLowerLeg: 'Left knee',
}

const ARM: readonly Bend[] = [
  { id: 'raise', label: 'Raise sideways', min: 0, max: 180 },
  { id: 'forward', label: 'Raise forward', min: -60, max: 180 },
  { id: 'twist', label: 'Arm twist', min: -90, max: 90 },
]
const ELBOW: readonly Bend[] = [{ id: 'bend', label: 'Elbow bend', min: 0, max: 150 }]
const LEG: readonly Bend[] = [
  { id: 'forward', label: 'Leg forward', min: -30, max: 120 },
  { id: 'out', label: 'Leg out', min: -15, max: 60 },
  { id: 'twist', label: 'Leg twist', min: -45, max: 45 },
]
const KNEE: readonly Bend[] = [
  { id: 'bend', label: 'Knee bend', min: 0, max: 150 },
  // Toes down (the instep to the floor, kneeling) or up.
  { id: 'foot', label: 'Toes down', min: -30, max: 90 },
]

/** What each joint can do: positive turns and leans the head and torso to the figure's left. */
export const BENDS: Record<Limb, readonly Bend[]> = {
  head: [
    { id: 'nod', label: 'Nod', min: -50, max: 60 },
    { id: 'tilt', label: 'Tilt the head', min: -40, max: 40 },
    { id: 'turn', label: 'Turn the head', min: -80, max: 80 },
  ],
  spine: [
    { id: 'bend', label: 'Bend forward', min: -30, max: 90 },
    { id: 'lean', label: 'Lean sideways', min: -40, max: 40 },
    { id: 'turn', label: 'Torso turn', min: -60, max: 60 },
  ],
  rightUpperArm: ARM,
  rightLowerArm: ELBOW,
  leftUpperArm: ARM,
  leftLowerArm: ELBOW,
  rightUpperLeg: LEG,
  rightLowerLeg: KNEE,
  leftUpperLeg: LEG,
  leftLowerLeg: KNEE,
}

/** The body's measures for a height, in metres: an adult's proportions. */
export function bodyOf(height: number) {
  const h = height
  return {
    height: h,
    hipX: 0.055 * h,
    thigh: 0.245 * h,
    shin: 0.246 * h,
    /** The ankle over the sole. */
    ankle: 0.039 * h,
    heel: 0.03 * h,
    toe: 0.11 * h,
    /** Hips to the waist, where the chest turns. */
    waist: 0.1 * h,
    /** Waist to the neck. */
    chest: 0.188 * h,
    shoulderX: 0.12 * h,
    /** The shoulder joint under the neck's base. */
    shoulderDrop: 0.018 * h,
    upperArm: 0.17 * h,
    forearm: 0.15 * h,
    hand: 0.1 * h,
    neck: 0.05 * h,
    head: 0.13 * h,
    /** The front of the knee and shin, for kneeling. */
    shinFront: 0.035 * h,
  }
}
export type Body = ReturnType<typeof bodyOf>

/** The bones the renderer turns: the torso and the head each bend over two. */
export type Turns = {
  waist: Quaternion
  chest: Quaternion
  neck: Quaternion
  head: Quaternion
  rightUpperArm: Quaternion
  rightLowerArm: Quaternion
  leftUpperArm: Quaternion
  leftLowerArm: Quaternion
  rightUpperLeg: Quaternion
  rightLowerLeg: Quaternion
  rightFoot: Quaternion
  leftUpperLeg: Quaternion
  leftLowerLeg: Quaternion
  leftFoot: Quaternion
}

const DEG = Math.PI / 180
const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)

/** A move's angle in the pose, kept within what the joint can do (the joints of `bends`). */
export function angleIn(
  bends: Readonly<Record<string, readonly Bend[]>>,
  pose: Pose,
  joint: string,
  id: string,
): number {
  const value = pose[joint]?.[id]
  const bend = bends[joint]?.find((b) => b.id === id)
  if (typeof value !== 'number' || !Number.isFinite(value) || !bend) return 0
  return Math.min(bend.max, Math.max(bend.min, value))
}

/** A move's angle in a person's pose, kept within what the joint can do. */
export function angleOf(pose: Pose, limb: Limb, id: string): number {
  return angleIn(BENDS, pose, limb, id)
}

/** Turns about Z, then X, then Y, applied to a bone in that order from the last. */
function turn(z: number, x: number, y: number): Quaternion {
  const qz = new Quaternion().setFromAxisAngle(Z, z * DEG)
  const qx = new Quaternion().setFromAxisAngle(X, x * DEG)
  const qy = new Quaternion().setFromAxisAngle(Y, y * DEG)
  return qz.multiply(qx).multiply(qy)
}

/** A limb hanging down (an arm, a leg) raised out to its side, swung forward, twisted. */
function limbTurn(side: 1 | -1, out: number, forward: number, twist: number): Quaternion {
  return turn(side * out, -forward, side * twist)
}

/** Every bone's turn for a pose. */
export function turnsOf(pose: Pose): Turns {
  const a = (limb: Limb, id: string) => angleOf(pose, limb, id)
  // The torso and the head share each move between their two bones: a curve, not a hinge.
  const half = (limb: 'spine' | 'head', x: string, z: string, y: string) =>
    new Quaternion()
      .setFromAxisAngle(Y, (a(limb, y) / 2) * DEG)
      .multiply(new Quaternion().setFromAxisAngle(Z, (-a(limb, z) / 2) * DEG))
      .multiply(new Quaternion().setFromAxisAngle(X, (a(limb, x) / 2) * DEG))
  const spine = half('spine', 'bend', 'lean', 'turn')
  const head = half('head', 'nod', 'tilt', 'turn')
  const arm = (limb: 'rightUpperArm' | 'leftUpperArm', side: 1 | -1) =>
    limbTurn(side, a(limb, 'raise'), a(limb, 'forward'), a(limb, 'twist'))
  const leg = (limb: 'rightUpperLeg' | 'leftUpperLeg', side: 1 | -1) =>
    limbTurn(side, a(limb, 'out'), a(limb, 'forward'), a(limb, 'twist'))
  return {
    waist: spine,
    chest: spine.clone(),
    neck: head,
    head: head.clone(),
    rightUpperArm: arm('rightUpperArm', -1),
    // An elbow brings the forearm forward, a knee takes the shin back.
    rightLowerArm: new Quaternion().setFromAxisAngle(X, -a('rightLowerArm', 'bend') * DEG),
    leftUpperArm: arm('leftUpperArm', 1),
    leftLowerArm: new Quaternion().setFromAxisAngle(X, -a('leftLowerArm', 'bend') * DEG),
    rightUpperLeg: leg('rightUpperLeg', -1),
    rightLowerLeg: new Quaternion().setFromAxisAngle(X, a('rightLowerLeg', 'bend') * DEG),
    rightFoot: new Quaternion().setFromAxisAngle(X, a('rightLowerLeg', 'foot') * DEG),
    leftUpperLeg: leg('leftUpperLeg', 1),
    leftLowerLeg: new Quaternion().setFromAxisAngle(X, a('leftLowerLeg', 'bend') * DEG),
    leftFoot: new Quaternion().setFromAxisAngle(X, a('leftLowerLeg', 'foot') * DEG),
  }
}

/** Where a leg's heel, toe, knee and shin front are, from the hips' middle. */
function legPoints(
  body: Body,
  side: 1 | -1,
  upper: Quaternion,
  lower: Quaternion,
  foot: Quaternion,
): Vector3[] {
  const hip = new Vector3(side * body.hipX, 0, 0)
  const knee = hip.clone().add(new Vector3(0, -body.thigh, 0).applyQuaternion(upper))
  const shin = upper.clone().multiply(lower)
  const ankle = knee.clone().add(new Vector3(0, -body.shin, 0).applyQuaternion(shin))
  const sole = shin.clone().multiply(foot)
  const at = (from: Vector3, turn: Quaternion, y: number, z: number) =>
    from.clone().add(new Vector3(0, y, z).applyQuaternion(turn))
  return [
    at(ankle, sole, -body.ankle, -body.heel),
    at(ankle, sole, -body.ankle, body.toe),
    at(knee, shin, 0, body.shinFront),
    at(ankle, shin, 0, body.shinFront),
  ]
}

/** How high the hips stand for the lowest heel, toe or knee to be on the floor. */
export function hipsHeight(body: Body, turns: Turns): number {
  const points = [
    ...legPoints(body, -1, turns.rightUpperLeg, turns.rightLowerLeg, turns.rightFoot),
    ...legPoints(body, 1, turns.leftUpperLeg, turns.leftLowerLeg, turns.leftFoot),
  ]
  return -Math.min(...points.map((p) => p.y))
}

/** Where a hand's middle is, from the floor under the hips' middle (for the tests and the agent). */
export function handAt(pose: Pose, height: number, side: 'right' | 'left'): Vector3 {
  const body = bodyOf(height)
  const turns = turnsOf(pose)
  const s = side === 'right' ? -1 : 1
  const upper = side === 'right' ? turns.rightUpperArm : turns.leftUpperArm
  const lower = side === 'right' ? turns.rightLowerArm : turns.leftLowerArm
  const chest = turns.waist.clone().multiply(turns.chest)
  const shoulder = new Vector3(0, hipsHeight(body, turns), 0)
    .add(new Vector3(0, body.waist, 0).applyQuaternion(turns.waist))
    .add(new Vector3(s * body.shoulderX, body.chest - body.shoulderDrop, 0).applyQuaternion(chest))
  const arm = chest.clone().multiply(upper)
  const elbow = shoulder.clone().add(new Vector3(0, -body.upperArm, 0).applyQuaternion(arm))
  const forearm = arm.multiply(lower)
  return elbow.add(new Vector3(0, -(body.forearm + body.hand / 2), 0).applyQuaternion(forearm))
}

/** Ready-made poses, from the figure's own sides (./bodies.ts withReadyPose). */
export const POSES: readonly ReadyPose[] = [
  { id: 'stand', label: 'Stand', pose: {}, whole: true },
  {
    id: 'raise-right',
    label: 'Raise right arm',
    pose: { rightUpperArm: { raise: 165, forward: 0, twist: 0 }, rightLowerArm: { bend: 10 } },
  },
  {
    id: 'raise-left',
    label: 'Raise left arm',
    pose: { leftUpperArm: { raise: 165, forward: 0, twist: 0 }, leftLowerArm: { bend: 10 } },
  },
  {
    id: 'wave',
    label: 'Wave',
    pose: { rightUpperArm: { raise: 95, forward: 0, twist: 90 }, rightLowerArm: { bend: 75 } },
  },
  {
    id: 'point',
    label: 'Point ahead',
    pose: { rightUpperArm: { raise: 0, forward: 90, twist: 0 }, rightLowerArm: { bend: 5 } },
  },
  {
    id: 'arms-up',
    label: 'Both arms up',
    pose: {
      rightUpperArm: { raise: 165, forward: 0, twist: 0 },
      rightLowerArm: { bend: 10 },
      leftUpperArm: { raise: 165, forward: 0, twist: 0 },
      leftLowerArm: { bend: 10 },
    },
  },
  { id: 'look-left', label: 'Look left', pose: { head: { turn: 60 }, spine: { turn: 15 } } },
  { id: 'look-right', label: 'Look right', pose: { head: { turn: -60 }, spine: { turn: -15 } } },
  { id: 'bow', label: 'Take a bow', pose: { spine: { bend: 45 }, head: { nod: 15 } } },
  {
    id: 'step',
    label: 'Step forward',
    whole: true,
    pose: {
      rightUpperLeg: { forward: 25 },
      rightLowerLeg: { bend: 10 },
      leftUpperLeg: { forward: -15 },
      leftLowerLeg: { bend: 20, foot: -20 },
      rightUpperArm: { forward: -15 },
      rightLowerArm: { bend: 15 },
      leftUpperArm: { forward: 20 },
      leftLowerArm: { bend: 20 },
    },
  },
  {
    id: 'sit',
    label: 'Sit',
    whole: true,
    pose: {
      spine: { bend: 5 },
      rightUpperLeg: { forward: 90, out: 5 },
      rightLowerLeg: { bend: 90 },
      leftUpperLeg: { forward: 90, out: 5 },
      leftLowerLeg: { bend: 90 },
      rightUpperArm: { forward: 25 },
      rightLowerArm: { bend: 50 },
      leftUpperArm: { forward: 25 },
      leftLowerArm: { bend: 50 },
    },
  },
  {
    id: 'kneel',
    label: 'Kneel',
    whole: true,
    pose: {
      rightLowerLeg: { bend: 90, foot: 90 },
      leftUpperLeg: { forward: 90 },
      leftLowerLeg: { bend: 90 },
      spine: { bend: 5 },
    },
  },
]

/**
 * A pose with only the moves that are not 0, each kept within its joint (the joints of
 * `bends`, a person's when not given): what is saved.
 */
export function cleanPose(
  pose: Pose,
  bends: Readonly<Record<string, readonly Bend[]>> = BENDS,
): Pose {
  const out: Pose = {}
  for (const [joint, list] of Object.entries(bends)) {
    const moves: Record<string, number> = {}
    for (const bend of list) {
      const value = Math.round(angleIn(bends, pose, joint, bend.id) * 10) / 10
      if (value !== 0) moves[bend.id] = value
    }
    if (Object.keys(moves).length > 0) out[joint] = moves
  }
  return out
}

/** A person's bones and shapes for a height (./figure.ts): capsules on the bones of turnsOf. */
export function bipedBones(height: number): BoneSpec[] {
  const b = bodyOf(height)
  const h = b.height
  const capsule = (radius: number, total: number): Shape => ({
    kind: 'capsule',
    radius,
    length: Math.max(0.001, total - 2 * radius),
  })
  const footRadius = 0.026 * h
  const arm = (side: 1 | -1): BoneSpec[] => {
    const right = side === -1
    const upper = right ? 'rightUpperArm' : 'leftUpperArm'
    const lower = right ? 'rightLowerArm' : 'leftLowerArm'
    return [
      {
        id: upper,
        parent: 'chest',
        at: [side * b.shoulderX, b.chest - b.shoulderDrop, 0],
        parts: [
          { shape: { kind: 'sphere', radius: 0.034 * h }, at: [0, 0, 0] },
          {
            shape: capsule(0.032 * h, b.upperArm + 0.03 * h),
            at: [0, -b.upperArm / 2, 0],
          },
        ],
      },
      {
        id: lower,
        parent: upper,
        at: [0, -b.upperArm, 0],
        parts: [
          { shape: capsule(0.026 * h, b.forearm + 0.02 * h), at: [0, -b.forearm / 2, 0] },
          {
            shape: capsule(0.024 * h, b.hand),
            at: [0, -(b.forearm + b.hand / 2), 0],
            scale: [0.9, 1, 0.6],
          },
        ],
      },
    ]
  }
  const leg = (side: 1 | -1): BoneSpec[] => {
    const right = side === -1
    const upper = right ? 'rightUpperLeg' : 'leftUpperLeg'
    const lower = right ? 'rightLowerLeg' : 'leftLowerLeg'
    const foot = right ? 'rightFoot' : 'leftFoot'
    return [
      {
        id: upper,
        parent: 'hips',
        at: [side * b.hipX, 0, 0],
        parts: [
          {
            shape: capsule(0.048 * h, b.thigh + 0.04 * h),
            at: [0, -b.thigh / 2, 0],
          },
        ],
      },
      {
        id: lower,
        parent: upper,
        at: [0, -b.thigh, 0],
        parts: [{ shape: capsule(0.036 * h, b.shin + 0.03 * h), at: [0, -b.shin / 2, 0] }],
      },
      {
        id: foot,
        parent: lower,
        at: [0, -b.shin, 0],
        parts: [
          {
            shape: capsule(footRadius, b.heel + b.toe),
            at: [0, -b.ankle + footRadius, (b.toe - b.heel) / 2],
            scale: [1.1, 0.8, 1],
            rotation: [Math.PI / 2, 0, 0],
          },
        ],
      },
    ]
  }
  return [
    {
      id: 'hips',
      parent: null,
      at: [0, 0, 0],
      parts: [
        {
          shape: capsule(0.075 * h, 0.17 * h),
          at: [0, 0.02 * h, 0],
          scale: [1, 0.62, 0.72],
          rotation: [0, 0, Math.PI / 2],
        },
      ],
    },
    {
      id: 'waist',
      parent: 'hips',
      at: [0, 0, 0],
      parts: [
        {
          shape: capsule(0.07 * h, b.waist + 0.06 * h),
          at: [0, b.waist / 2 + 0.02 * h, 0],
          scale: [1.15, 1, 0.75],
        },
      ],
    },
    {
      id: 'chest',
      parent: 'waist',
      at: [0, b.waist, 0],
      parts: [
        {
          shape: capsule(0.07 * h, 0.19 * h),
          at: [0, 0.1 * h, 0],
          scale: [1.45, 1, 0.75],
        },
      ],
    },
    {
      id: 'neck',
      parent: 'chest',
      at: [0, b.chest, 0],
      parts: [
        {
          shape: { kind: 'cylinder', top: 0.026 * h, bottom: 0.03 * h, length: b.neck + 0.02 * h },
          at: [0, b.neck / 2, 0],
        },
      ],
    },
    {
      id: 'head',
      parent: 'neck',
      at: [0, b.neck, 0],
      parts: [
        {
          shape: { kind: 'sphere', radius: 0.06 * h },
          at: [0, 0.062 * h, 0.005 * h],
          scale: [0.92, 1.12, 1],
        },
        {
          shape: { kind: 'sphere', radius: 0.012 * h },
          at: [0, 0.055 * h, 0.058 * h],
        },
      ],
    },
    ...arm(-1),
    ...arm(1),
    ...leg(-1),
    ...leg(1),
  ]
}

/** Which joint a drag on each of a person's bones turns (the hips move the person instead). */
const spine: Drag = {
  joint: 'spine',
  bone: 'chest',
  frame: 'hips',
  kind: 'up',
  forward: 'bend',
  side: 'lean',
}
const head: Drag = {
  joint: 'head',
  bone: 'head',
  frame: 'chest',
  kind: 'up',
  forward: 'nod',
  side: 'tilt',
}
const limb = (joint: string, frame: string, side: 1 | -1, out: string): Drag => ({
  joint,
  bone: joint,
  frame,
  kind: 'limb',
  side,
  out,
  forward: 'forward',
})
const hinge = (joint: string, frame: string, kind: 'elbow' | 'knee'): Drag => ({
  joint,
  bone: joint,
  frame,
  kind,
  bend: 'bend',
})
export const BIPED_DRAGS: Readonly<Record<string, Drag>> = {
  waist: spine,
  chest: spine,
  neck: head,
  head,
  rightUpperArm: limb('rightUpperArm', 'chest', -1, 'raise'),
  leftUpperArm: limb('leftUpperArm', 'chest', 1, 'raise'),
  rightLowerArm: hinge('rightLowerArm', 'rightUpperArm', 'elbow'),
  leftLowerArm: hinge('leftLowerArm', 'leftUpperArm', 'elbow'),
  rightUpperLeg: limb('rightUpperLeg', 'hips', -1, 'out'),
  leftUpperLeg: limb('leftUpperLeg', 'hips', 1, 'out'),
  rightLowerLeg: hinge('rightLowerLeg', 'rightUpperLeg', 'knee'),
  leftLowerLeg: hinge('leftLowerLeg', 'leftUpperLeg', 'knee'),
  rightFoot: hinge('rightLowerLeg', 'rightUpperLeg', 'knee'),
  leftFoot: hinge('leftLowerLeg', 'leftUpperLeg', 'knee'),
}
