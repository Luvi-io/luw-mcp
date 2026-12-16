// Vendored from Luw Studio (emiralp/luwstudio2 75640b9ac, apps/editor/luw/shots/path.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// Shots (Luw's camera paths): where the camera is at any moment of a shot. Pure,
// so it can be tested and run the same in the editor, the /render page and an
// export. A shot is a list of keys (where the camera stands, what it looks at,
// its lens, its roll); the camera glides through every key on a centripetal Catmull-Rom
// curve (no loops or overshoot between keys close together), the eye and the
// aim each on their own curve. Time is spent by distance, so the camera keeps
// one speed through near and far keys, and a run starts and ends the way a
// camera operator moves: a gentle pick-up, a steady glide, a gentle stop. A key
// can hold the camera still for a moment; the move then stops there and starts
// again. One key is a still camera for the shot's length.

import { compileScalar, type Scalar, scalarAt } from './channels.js'

export type Vec3 = [number, number, number]

export type ShotKey = {
  position: Vec3
  target: Vec3
  /** Vertical field of view in degrees. */
  fov: number
  /** Degrees about the line of sight, clockwise as seen through the camera; left out, level. */
  roll?: number
  /** Seconds the camera stands still at this key before it moves on. */
  hold?: number
}

/** 'smooth' picks up and stops gently; 'linear' keeps one speed from the first frame to the last. */
export type ShotEase = 'smooth' | 'linear'

export type ShotTiming = {
  keys: readonly ShotKey[]
  /** Seconds, holds included. */
  duration: number
  ease: ShotEase
}

export type ShotPose = {
  position: Vec3
  target: Vec3
  fov: number
  /** Degrees, as a key's; left out, level. */
  roll?: number
}

/** Part of a run spent picking up speed, and again slowing to the stop (each end). */
const RAMP = 0.22
/** Points measured along each stretch between two keys to spend time by distance. */
const SAMPLES = 48
/** How much a metre of the aim's travel counts against a metre of the eye's. */
const AIM_WEIGHT = 0.5
/** A turn on the spot still takes time: a radian of the view counts as this many metres. */
const TURN_WEIGHT = 3
const DEG = Math.PI / 180

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2])
const dist = (a: Vec3, b: Vec3) => len(sub(a, b))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
]

/**
 * A point on the centripetal Catmull-Rom stretch from p1 to p2 (Barry and Goldman's
 * form, alpha 0.5), t from 0 at p1 to 1 at p2.
 */
function catmullRom(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 {
  const knot = (a: Vec3, b: Vec3) => Math.max(Math.sqrt(dist(a, b)), 1e-4)
  const t0 = 0
  const t1 = t0 + knot(p0, p1)
  const t2 = t1 + knot(p1, p2)
  const t3 = t2 + knot(p2, p3)
  const u = lerp(t1, t2, t)
  const mix = (a: Vec3, b: Vec3, ta: number, tb: number): Vec3 =>
    lerp3(a, b, tb === ta ? 0 : (u - ta) / (tb - ta))
  const a1 = mix(p0, p1, t0, t1)
  const a2 = mix(p1, p2, t1, t2)
  const a3 = mix(p2, p3, t2, t3)
  const b1 = mix(a1, a2, t0, t2)
  const b2 = mix(a2, a3, t1, t3)
  return mix(b1, b2, t1, t2)
}

/** The curve through `points`, stretch `i` (points[i] to points[i + 1]) at t. */
export function curvePoint(points: readonly Vec3[], i: number, t: number): Vec3 {
  const p1 = points[i]!
  const p2 = points[i + 1]!
  // The ends continue straight on, as if a key stood one stretch beyond them.
  const p0 = points[i - 1] ?? sub([2 * p1[0], 2 * p1[1], 2 * p1[2]], p2)
  const p3 = points[i + 2] ?? sub([2 * p2[0], 2 * p2[1], 2 * p2[2]], p1)
  if (dist(p1, p2) < 1e-6) return p1
  return catmullRom(p0, p1, p2, p3, t)
}

function angleBetween(a: Vec3, b: Vec3): number {
  const la = len(a)
  const lb = len(b)
  if (la < 1e-9 || lb < 1e-9) return 0
  const dot = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb)
  return Math.acos(Math.min(1, Math.max(-1, dot)))
}

/** One stretch between two points: how far along it the curve has come at each sample. */
export type Stretch = { cumulative: number[]; length: number }

function measureStretch(keys: readonly ShotKey[], i: number, roll: Scalar | null): Stretch {
  const eyes = keys.map((k) => k.position)
  const aims = keys.map((k) => k.target)
  const cumulative = [0]
  let prevEye = eyes[i]!
  let prevAim = aims[i]!
  let prevRoll = roll ? scalarAt(roll, i) : 0
  let total = 0
  for (let s = 1; s <= SAMPLES; s++) {
    const t = s / SAMPLES
    const eye = curvePoint(eyes, i, t)
    const aim = curvePoint(aims, i, t)
    const rolled = roll ? scalarAt(roll, i + t) : 0
    // Whichever moves most sets the pace: the eye on a glide, the aim on a pan, the view's
    // turn when the camera swings past what it looks at or rolls about it.
    total += Math.max(
      dist(prevEye, eye),
      AIM_WEIGHT * dist(prevAim, aim),
      TURN_WEIGHT * angleBetween(sub(prevAim, prevEye), sub(aim, eye)),
      TURN_WEIGHT * Math.abs(rolled - prevRoll) * DEG,
    )
    cumulative.push(total)
    prevEye = eye
    prevAim = aim
    prevRoll = rolled
  }
  return { cumulative, length: total }
}

/** The stretch from points[i] to points[i + 1] of the curve through `points`, by its length. */
export function measurePoints(points: readonly Vec3[], i: number): Stretch {
  const cumulative = [0]
  let prev = points[i]!
  let total = 0
  for (let s = 1; s <= SAMPLES; s++) {
    const p = curvePoint(points, i, s / SAMPLES)
    total += dist(prev, p)
    cumulative.push(total)
    prev = p
  }
  return { cumulative, length: total }
}

/** The curve's own t on a stretch for a share of its length (0 to 1). */
export function stretchParam(stretch: Stretch, share: number): number {
  if (stretch.length <= 1e-9) return share
  const goal = share * stretch.length
  const c = stretch.cumulative
  let lo = 0
  let hi = c.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (c[mid]! < goal) lo = mid
    else hi = mid
  }
  const span = c[hi]! - c[lo]!
  const within = span <= 1e-12 ? 0 : (goal - c[lo]!) / span
  return (lo + within) / SAMPLES
}

/** Share of a run's distance covered at a share of its time. */
export function easeShare(ease: ShotEase, t: number): number {
  const x = Math.min(1, Math.max(0, t))
  if (ease === 'linear') return x
  // A trapezoid of speed: up to cruising over RAMP, steady, down to rest over RAMP.
  const top = 1 / (1 - RAMP)
  if (x < RAMP) return (top * x * x) / (2 * RAMP)
  if (x > 1 - RAMP) {
    const r = 1 - x
    return 1 - (top * r * r) / (2 * RAMP)
  }
  return top * (x - RAMP / 2)
}

/** A run: keys `from` to `to` the camera crosses without stopping. */
type Run = { from: number; to: number; length: number; seconds: number; start: number }

/** The shot laid out in time: its runs and holds, measured once. */
export type ShotPlan = {
  keys: readonly ShotKey[]
  stretches: Stretch[]
  /** Moments: a hold (the camera at a key) or a run, in order, each with its start. */
  parts: ({ kind: 'hold'; key: number; start: number; seconds: number } | ({ kind: 'run' } & Run))[]
  duration: number
  ease: ShotEase
  /** The roll over the keys (key i at i), or null when every key is level. */
  roll: Scalar | null
}

/** `degrees` plus whole turns, within a half turn of `near`. */
export const nearDegrees = (degrees: number, near: number) =>
  degrees + 360 * Math.round((near - degrees) / 360)

/**
 * The roll through the keys by their index: monotone, so a roll held over two keys stays put
 * between them and a middle key is passed without a kink. A roll is the camera's angle, so each
 * key's is taken within a half turn of the key before: 170° to -170° turns 20°, not 340°.
 */
function rollOf(keys: readonly ShotKey[]): Scalar | null {
  if (!keys.some((k) => k.roll)) return null
  let last = keys[0]?.roll ?? 0
  return compileScalar(
    keys.map((k, i) => {
      last = nearDegrees(k.roll ?? 0, last)
      return { t: i, v: last, ease: 'smooth' as const }
    }),
  )
}

export function planShot(shot: ShotTiming): ShotPlan {
  const keys = shot.keys
  const n = keys.length
  const roll = rollOf(keys)
  const stretches: Stretch[] = []
  for (let i = 0; i + 1 < n; i++) stretches.push(measureStretch(keys, i, roll))
  const holds = keys.map((k) => Math.max(0, k.hold ?? 0))
  if (n === 1) {
    const seconds = Math.max(shot.duration, holds[0]!)
    const parts: ShotPlan['parts'] = [{ kind: 'hold', key: 0, start: 0, seconds }]
    return { keys, stretches, parts, duration: seconds, ease: shot.ease, roll }
  }
  const totalHold = holds.reduce((a, b) => a + b, 0)
  // The runs share what time the holds leave, by their length.
  const runs: Omit<Run, 'seconds' | 'start'>[] = []
  let from = 0
  for (let i = 1; i < n; i++) {
    if (i === n - 1 || holds[i]! > 0) {
      let length = 0
      for (let s = from; s < i; s++) length += stretches[s]!.length
      runs.push({ from, to: i, length })
      from = i
    }
  }
  const moving = Math.max(0, shot.duration - totalHold)
  const totalLength = runs.reduce((a, r) => a + r.length, 0)
  const parts: ShotPlan['parts'] = []
  let clock = 0
  const pushHold = (key: number) => {
    if (holds[key]! <= 0) return
    parts.push({ kind: 'hold', key, start: clock, seconds: holds[key]! })
    clock += holds[key]!
  }
  pushHold(0)
  for (const run of runs) {
    const seconds =
      totalLength > 1e-9 ? (moving * run.length) / totalLength : moving / Math.max(1, runs.length)
    parts.push({ kind: 'run', ...run, seconds, start: clock })
    clock += seconds
    pushHold(run.to)
  }
  return { keys, stretches, parts, duration: Math.max(clock, 1e-6), ease: shot.ease, roll }
}

function keyPose(key: ShotKey): ShotPose {
  return { position: [...key.position], target: [...key.target], fov: key.fov, roll: key.roll ?? 0 }
}

/** The pose on stretch `i` at the curve's own t. */
function stretchPose(plan: ShotPlan, i: number, u: number): ShotPose {
  const { keys } = plan
  const eyes = keys.map((k) => k.position)
  const aims = keys.map((k) => k.target)
  return {
    position: curvePoint(eyes, i, u),
    target: curvePoint(aims, i, u),
    fov: lerp(keys[i]!.fov, keys[i + 1]!.fov, u),
    roll: plan.roll ? scalarAt(plan.roll, i + u) : 0,
  }
}

/** Where the camera is `seconds` into the shot. */
export function poseAt(plan: ShotPlan, seconds: number): ShotPose {
  const { keys } = plan
  if (keys.length === 0) return { position: [0, 10, 10], target: [0, 0, 0], fov: 50, roll: 0 }
  if (keys.length === 1) return keyPose(keys[0]!)
  const t = Math.min(Math.max(seconds, 0), plan.duration)
  let part = plan.parts[plan.parts.length - 1]
  for (const p of plan.parts) {
    if (t < p.start + p.seconds) {
      part = p
      break
    }
  }
  if (!part) return keyPose(keys[keys.length - 1]!)
  if (part.kind === 'hold') return keyPose(keys[part.key]!)
  const share = easeShare(plan.ease, part.seconds > 0 ? (t - part.start) / part.seconds : 1)
  // The stretch this share of the run falls in, and how far into it.
  let goal = share * part.length
  let i = part.from
  for (; i < part.to - 1; i++) {
    const l = plan.stretches[i]!.length
    if (goal <= l) break
    goal -= l
  }
  const stretch = plan.stretches[i]!
  const within = stretch.length > 1e-9 ? Math.min(1, goal / stretch.length) : share
  return stretchPose(plan, i, stretchParam(stretch, within))
}

/** Points along the eye's path, for drawing it in the view. */
export function pathPoints(plan: ShotPlan, perStretch = 24): Vec3[] {
  const eyes = plan.keys.map((k) => k.position)
  if (eyes.length < 2) return eyes.map((e) => [...e] as Vec3)
  const out: Vec3[] = []
  for (let i = 0; i + 1 < eyes.length; i++)
    for (let s = 0; s < perStretch; s++) out.push(curvePoint(eyes, i, s / perStretch))
  out.push([...eyes[eyes.length - 1]!])
  return out
}

/** Share of a run's time at which it has covered `distance` of its length (easeShare turned round). */
function easeTime(ease: ShotEase, distance: number): number {
  if (distance <= 0) return 0
  if (distance >= 1) return 1
  let lo = 0
  let hi = 1
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (easeShare(ease, mid) < distance) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** When the camera reaches each key, in seconds from the shot's start (a hold begins there). */
export function keyTimes(plan: ShotPlan): number[] {
  const times = plan.keys.map(() => 0)
  for (const part of plan.parts) {
    if (part.kind === 'hold') {
      times[part.key] = part.start
      continue
    }
    let covered = 0
    for (let k = part.from + 1; k <= part.to; k++) {
      covered += plan.stretches[k - 1]!.length
      const share =
        part.length > 1e-9 ? covered / part.length : (k - part.from) / (part.to - part.from)
      times[k] = part.start + part.seconds * easeTime(plan.ease, share)
    }
  }
  return times
}

/** Where the camera is a share of the way along the stretch from key `i` to key `i + 1`. */
export function poseOnStretch(plan: ShotPlan, i: number, share: number): ShotPose {
  const { keys } = plan
  const stretch = plan.stretches[i]
  if (!stretch) return keyPose(keys[Math.min(i, keys.length - 1)]!)
  return stretchPose(plan, i, stretchParam(stretch, Math.min(1, Math.max(0, share))))
}
