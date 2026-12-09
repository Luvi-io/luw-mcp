// Vendored from Luw Studio (emiralp/luwstudio2 21008cade, apps/editor/luw/shots/presets.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// Shots' ready-made moves: the keys of a camera move worked out from what it
// films. Outside moves frame a subject's box (a building, the selection, the
// whole site) the way the assistant's pictures do (orbitPose: the eight corners
// held in the frame with a margin), starting from the side the person is
// looking from; inside moves stand where render_view's room pictures stand
// (Pascal's sceneViewPlan interior pose, a person's eye in the room). Pure, so
// each move can be tested; the panel feeds it the scene.

import { type Bounds3, orbitPose } from './capture-pose.js'
import type { ShotEase, ShotKey, Vec3 } from './path.js'

export type OutsideMove =
  | 'orbit'
  | 'arc'
  | 'push-in'
  | 'pull-back'
  | 'reveal'
  | 'descent'
  | 'rise'
  | 'flyover'
  | 'tracking'
  | 'top-spin'
export type InsideMove = 'room-pan' | 'room-push' | 'room-orbit'
export type MoveId = OutsideMove | InsideMove

export type MoveInfo = {
  id: MoveId
  label: string
  /** What the camera does, in a line, for the picker. */
  hint: string
  inside: boolean
  seconds: number
  ease: ShotEase
}

export const MOVES: readonly MoveInfo[] = [
  {
    id: 'orbit',
    label: 'Orbit 360°',
    hint: 'Circles the whole building once',
    inside: false,
    seconds: 16,
    ease: 'linear',
  },
  {
    id: 'arc',
    label: 'Quarter arc',
    hint: 'Swings a quarter round the front',
    inside: false,
    seconds: 8,
    ease: 'smooth',
  },
  {
    id: 'push-in',
    label: 'Push in',
    hint: 'Glides slowly toward the building',
    inside: false,
    seconds: 7,
    ease: 'smooth',
  },
  {
    id: 'pull-back',
    label: 'Pull back',
    hint: 'Backs away and shows more around it',
    inside: false,
    seconds: 7,
    ease: 'smooth',
  },
  {
    id: 'reveal',
    label: 'Reveal',
    hint: 'Starts close on the facade, ends on the whole',
    inside: false,
    seconds: 9,
    ease: 'smooth',
  },
  {
    id: 'descent',
    label: 'Drone descent',
    hint: 'Comes down from high above to eye level',
    inside: false,
    seconds: 9,
    ease: 'smooth',
  },
  {
    id: 'rise',
    label: 'Crane up',
    hint: 'Rises from the ground to a view from above',
    inside: false,
    seconds: 9,
    ease: 'smooth',
  },
  {
    id: 'flyover',
    label: 'Flyover',
    hint: 'Flies straight over the top',
    inside: false,
    seconds: 9,
    ease: 'smooth',
  },
  {
    id: 'tracking',
    label: 'Tracking',
    hint: 'Slides sideways along the front',
    inside: false,
    seconds: 8,
    ease: 'smooth',
  },
  {
    id: 'top-spin',
    label: 'Plan spin',
    hint: 'Looks straight down and turns',
    inside: false,
    seconds: 8,
    ease: 'linear',
  },
  {
    id: 'room-pan',
    label: 'Room pan',
    hint: 'Turns slowly across a room from one spot',
    inside: true,
    seconds: 8,
    ease: 'smooth',
  },
  {
    id: 'room-push',
    label: 'Room walk-in',
    hint: 'Walks a few steps into a room',
    inside: true,
    seconds: 7,
    ease: 'smooth',
  },
  {
    id: 'room-orbit',
    label: 'Room orbit',
    hint: 'Circles inside a room around its middle',
    inside: true,
    seconds: 12,
    ease: 'linear',
  },
]

export function moveInfo(id: MoveId): MoveInfo {
  return MOVES.find((m) => m.id === id) ?? MOVES[0]!
}

const DEG = Math.PI / 180
/** A person's eye above the floor they stand on. */
export const EYE_HEIGHT = 1.6
/** The lens of the outside moves (the assistant's pictures use 50°). */
const OUTSIDE_FOV = 45
/** The lens of a person standing in a room. */
const INSIDE_FOV = 65

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, scale(sub(b, a), t))
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2])

const middleOf = (b: Bounds3): Vec3 => [
  (b.min[0] + b.max[0]) / 2,
  (b.min[1] + b.max[1]) / 2,
  (b.min[2] + b.max[2]) / 2,
]

/** The side the camera looks from, in the orbit's degrees (0 from +z, 90 from +x). */
export function azimuthOf(eye: Vec3, target: Vec3): number {
  return Math.atan2(eye[0] - target[0], eye[2] - target[2]) / DEG
}

/** The camera keys of a framed view from one side and height, its distance scaled. */
function framed(
  bounds: Bounds3,
  aspect: number,
  azimuthDeg: number,
  polarDeg: number,
  distanceScale = 1,
  fov = OUTSIDE_FOV,
): ShotKey {
  const pose = orbitPose(bounds, { azimuthDeg, polarDeg, aspect })
  // orbitPose frames for its own 50° lens: the same picture through `fov` stands further back.
  const lens = Math.tan((pose.fov * DEG) / 2) / Math.tan((fov * DEG) / 2)
  const back = sub(pose.position, pose.target)
  const position = add(pose.target, scale(back, lens * distanceScale))
  return { position, target: pose.target, fov }
}

/** Keeps every key's eye above the ground. */
function aboveGround(keys: ShotKey[], ground: number): ShotKey[] {
  return keys.map((k) => ({
    ...k,
    position: [k.position[0], Math.max(k.position[1], ground + 0.4), k.position[2]],
  }))
}

export type OutsideInput = {
  /** What the move films. */
  bounds: Bounds3
  /** The picture's width over its height. */
  aspect: number
  /** The side to start from (the person's own view's side). */
  azimuthDeg: number
  /** The ground the subject stands on (its lowest point when unknown). */
  ground?: number
}

export function outsideMove(move: OutsideMove, input: OutsideInput): ShotKey[] {
  const { bounds, aspect, azimuthDeg: a0 } = input
  const ground = input.ground ?? bounds.min[1]
  const middle = middleOf(bounds)
  const size = Math.max(bounds.max[0] - bounds.min[0], bounds.max[2] - bounds.min[2], 1)
  const height = Math.max(bounds.max[1] - bounds.min[1], 1)
  const keys = ((): ShotKey[] => {
    switch (move) {
      case 'orbit': {
        // Twelve keys a full turn: the curve through them is a circle to the eye.
        return Array.from({ length: 13 }, (_, i) => framed(bounds, aspect, a0 + i * 30, 66))
      }
      case 'arc':
        return [-45, -15, 15, 45].map((d) => framed(bounds, aspect, a0 + d, 72))
      case 'push-in':
        return [framed(bounds, aspect, a0, 76, 1.25), framed(bounds, aspect, a0, 78, 0.62)]
      case 'pull-back':
        return [framed(bounds, aspect, a0, 78, 0.62), framed(bounds, aspect, a0, 72, 1.35)]
      case 'reveal': {
        // Close on the facade facing the camera, at a person's height, then the whole.
        const end = framed(bounds, aspect, a0 + 20, 66, 1.1)
        const toEye = sub(end.position, middle)
        const flat = len([toEye[0], 0, toEye[2]]) || 1
        const dir: Vec3 = [toEye[0] / flat, 0, toEye[2] / flat]
        const face = add(
          [middle[0], ground + Math.min(height / 2, 3), middle[2]],
          scale(dir, size / 2),
        )
        const start: ShotKey = {
          position: add(face, scale(dir, 3)),
          target: face,
          fov: OUTSIDE_FOV,
        }
        const mid: ShotKey = {
          position: add(face, add(scale(dir, size * 0.5), [0, height * 0.3, 0])),
          target: lerp3(face, end.target, 0.5),
          fov: OUTSIDE_FOV,
        }
        return [start, mid, end]
      }
      case 'descent':
        return [
          framed(bounds, aspect, a0 - 30, 18, 1.5),
          framed(bounds, aspect, a0 - 12, 50, 1.2),
          eyeLevel(framed(bounds, aspect, a0, 84, 1), ground, middle),
        ]
      case 'rise':
        return [
          eyeLevel(framed(bounds, aspect, a0, 86, 0.85), ground, middle),
          framed(bounds, aspect, a0 + 10, 55, 1.05),
          framed(bounds, aspect, a0 + 20, 28, 1.3),
        ]
      case 'flyover': {
        // Straight across, from beyond the near side to beyond the far side, high over the roof.
        const dir: Vec3 = [Math.sin(a0 * DEG), 0, Math.cos(a0 * DEG)]
        const y = bounds.max[1] + Math.max(size * 0.45, 8)
        const reach = size * 0.9 + 10
        const from = add([middle[0], y, middle[2]], scale(dir, reach))
        const to = add([middle[0], y, middle[2]], scale(dir, -reach))
        const ahead = (p: Vec3): Vec3 => add([p[0], middle[1], p[2]], scale(dir, -size * 0.6))
        return [
          { position: from, target: ahead(from), fov: 55 },
          { position: to, target: ahead(to), fov: 55 },
        ]
      }
      case 'tracking': {
        const front = framed(bounds, aspect, a0, 82, 0.8)
        const right: Vec3 = [Math.cos(a0 * DEG), 0, -Math.sin(a0 * DEG)]
        const step = size * 0.45
        return [-1, 1].map((s) => ({
          position: add(front.position, scale(right, s * step)),
          target: add(front.target, scale(right, s * step)),
          fov: OUTSIDE_FOV,
        }))
      }
      case 'top-spin': {
        // Straight down, the picture turning a quarter: the plan as a drawing comes alive.
        const top = framed(bounds, aspect, a0, 1, 1.05, 40)
        const offset = 0.02 // the up vector can't be the view's own line
        return [0, 30, 60, 90].map((d) => ({
          position: [
            top.target[0] + Math.sin((a0 + d) * DEG) * offset,
            top.position[1],
            top.target[2] + Math.cos((a0 + d) * DEG) * offset,
          ],
          target: top.target,
          fov: 40,
        }))
      }
    }
  })()
  return aboveGround(keys, ground)
}

/** A framed key brought down to a person's eye, still aiming at the subject's middle. */
function eyeLevel(key: ShotKey, ground: number, middle: Vec3): ShotKey {
  return {
    ...key,
    position: [key.position[0], ground + EYE_HEIGHT, key.position[2]],
    target: [
      key.target[0],
      Math.max(ground + EYE_HEIGHT, middle[1] * 0.5 + ground * 0.5),
      key.target[2],
    ],
  }
}

export type InsideInput = {
  /** Where a person stands in the room and looks (render_view's interior pose). */
  eye: Vec3
  target: Vec3
  /** The room's floor box, when known: room-orbit circles inside it. */
  bounds?: Bounds3
}

export function insideMove(move: InsideMove, input: InsideInput): ShotKey[] {
  const { eye } = input
  const look = sub(input.target, eye)
  const flat = len([look[0], 0, look[2]]) || 1
  const dir: Vec3 = [look[0] / flat, 0, look[2] / flat]
  const reach = Math.max(flat, 2)
  const aimAt = (deg: number): Vec3 => {
    const a = Math.atan2(dir[0], dir[2]) + deg * DEG
    return [eye[0] + Math.sin(a) * reach, input.target[1], eye[2] + Math.cos(a) * reach]
  }
  switch (move) {
    case 'room-pan':
      return [-50, -17, 17, 50].map((d) => ({ position: eye, target: aimAt(d), fov: INSIDE_FOV }))
    case 'room-push': {
      const step = Math.min(2.4, reach * 0.45)
      return [
        { position: eye, target: input.target, fov: INSIDE_FOV },
        { position: add(eye, scale(dir, step)), target: input.target, fov: INSIDE_FOV - 5 },
      ]
    }
    case 'room-orbit': {
      const b = input.bounds
      const middle: Vec3 = b
        ? [(b.min[0] + b.max[0]) / 2, eye[1] - 0.4, (b.min[2] + b.max[2]) / 2]
        : add(eye, scale(dir, reach / 2))
      const radius = b
        ? Math.max(0.6, Math.min(b.max[0] - b.min[0], b.max[2] - b.min[2]) * 0.3)
        : Math.max(0.6, reach * 0.3)
      return Array.from({ length: 13 }, (_, i) => {
        const a = Math.atan2(-dir[0], -dir[2]) + i * 30 * DEG
        return {
          position: [
            middle[0] + Math.sin(a) * radius,
            eye[1],
            middle[2] + Math.cos(a) * radius,
          ] as Vec3,
          target: [
            middle[0] - Math.sin(a) * radius * 2.2,
            middle[1],
            middle[2] - Math.cos(a) * radius * 2.2,
          ] as Vec3,
          fov: INSIDE_FOV + 5,
        }
      })
    }
  }
}
