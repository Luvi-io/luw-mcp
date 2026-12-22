// Vendored from Luw Studio (emiralp/luwstudio2 abe934a3e, apps/editor/luw/shots/track.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// One animated thing at a moment of the film's action (Luw Shots' keyframes, 2026-12-15): its
// track's keys (./track-definition.ts) compiled into channels, and the edits made to them.
// Position, rotation and pose each move on their own between the keys that hold them
// (./channels.ts), held before the first and after the last; with no keys of one the target
// shows its own (its rest). A place goes on to the next along a centripetal Catmull-Rom path
// through the places (./path.ts), timed by the distance along it, so it keeps going through a
// corner key. Keys only move and turn (2026-12-16): a stretch between two places faces the way
// it goes (`face`) or strides with the distance (`walk`, a figure's legs) only where its key
// says so, so sitting down, sliding into a seat or a sideways dive keep their keyed turn.
// An object also goes through the air as if thrown (`arc`) or down to the floor and up (`bounce`).
// Rotations are numbers, never wrapped. A figure with a model plays its moves from the move keys
// (./moves.ts). The keys that put an object in an actor's hand are ./hold.ts's. Pure.

import type { Quaternion } from 'three'
import type { RigClip } from './actor-definition.js'
import {
  compileScalar,
  type Ease,
  KEY_NEAR,
  mixAngle,
  type Scalar,
  scalarAt,
  scalarSlope,
} from './channels.js'
import { activeMove, type MoveEvent, type MovesAt, movesAt, type Pace } from './moves.js'
import { curvePoint, measurePoints, type Stretch, stretchParam, type Vec3 } from './path.js'
import type { Pose } from './rig.js'
import type { Clip, Held, TrackKey } from './track-definition.js'

/** Below this a place key moves the target nowhere: it turns on the spot. */
export const STILL = 0.05
/** Over this distance a facing stretch turns from the keyed yaw to the way it goes, and back. */
export const TURN = 0.6
/** A walk this fast or faster swings the legs fully, metres a second. */
export const FULL_SWING = 0.6
/** Metres a second squared. */
const GRAVITY = 9.81

/** How a target stands when no key moves it. */
export type Rest = { position: Vec3; rotation: Vec3; pose: Pose }
/**
 * How far the figure has walked (metres, for the legs' swing), how much it walks now (0..1) and
 * how fast (metres a second along its path).
 */
export type Gait = { distance: number; weight: number; speed: number }
export type TargetState = {
  position: Vec3
  rotation: Vec3
  pose: Pose
  gait: Gait
  /** A figure with a model: its moves now; null without move keys. */
  moves: MovesAt | null
  /** An object in an actor's hand now (./hold.ts). */
  held?: HeldNow
}
/** What holds an object at a moment, for the edits made to it there. */
export type HeldNow = {
  held: Held
  /** The second of the key that took it. */
  since: number
  /** Its own keyed turn, before the hand's is put on it. */
  turn: Vec3
  /** How far what it turns with has turned since it was taken, and that frame now, in the world. */
  carry: Quaternion
  grip: Quaternion
}

/** Key k to key k + 1 of the places: a cut, a turn on the spot, a way along the path, or through the air. */
type Segment = 'jump' | 'stand' | 'travel' | 'toss'
/** Places `from` to `to`, gone through one segment after another. */
type Span = { from: number; to: number }
/** Places gone through without a stop, and the curve's stretches between them. */
type Run = Span & { points: Vec3[]; stretches: Stretch[] }

export type PathChannel = {
  times: number[]
  points: Vec3[]
  eases: Ease[]
  segments: Segment[]
  runs: Run[]
  /** Each travel segment's run, -1 for the others. */
  runOf: number[]
  /** Places gone through facing the way it goes: travel segments keyed `face`. */
  facing: Span[]
  /** Each segment's facing span, -1 for the others. */
  facingOf: number[]
  /** Whether each segment strides: a travel segment keyed `walk`. */
  strides: boolean[]
  /** Metres along the path by each place. */
  walked: number[]
  /** Metres along the path over time. */
  distance: Scalar
}

export type CompiledTrack = {
  position: PathChannel | null
  rotation: readonly [Scalar, Scalar, Scalar] | null
  pose: ReadonlyMap<string, ReadonlyMap<string, Scalar>> | null
  /** The move keys, in time order. */
  clips: readonly MoveEvent[]
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const lerp3 = (a: Vec3, b: Vec3, u: number): Vec3 => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
]
const smooth01 = (x: number) => {
  const u = Math.min(1, Math.max(0, x))
  return u * u * (3 - 2 * u)
}
const easeOf = (key: TrackKey): Ease => key.ease ?? 'smooth'
const byTime = (a: TrackKey, b: TrackKey) => a.t - b.t

/** The share of a stand segment covered `u` of the way through its time. */
function eased(ease: Ease, u: number): number {
  switch (ease) {
    case 'step':
      return 0
    case 'linear':
    case 'arc':
    case 'bounce':
      return u
    case 'in':
      return u * u
    case 'out':
      return 2 * u - u * u
    case 'smooth':
      return smooth01(u)
  }
}

/**
 * A thrown object `s` seconds into its way of `whole` seconds from a to b: over the floor at one
 * speed, in height under gravity (`arc`: the longer the way, the higher it goes), or down to
 * `floor` and up again (`bounce`: in hand's reach its fall is pushed, as a dribbled ball's is).
 */
function tossed(a: Vec3, b: Vec3, s: number, whole: number, ease: Ease, floor: number): Vec3 {
  const at = lerp3(a, b, s / whole)
  if (ease === 'arc') return [at[0], at[1] + 0.5 * GRAVITY * s * (whole - s), at[2]]
  const down = Math.max(0, a[1] - floor)
  const up = Math.max(0, b[1] - floor)
  if (down + up < 1e-6) return at
  const hit = (whole * down) / (down + up)
  const [high, long, off] = s < hit ? [down, hit, hit - s] : [up, whole - hit, s - hit]
  // Never slower at the top than standing still: a long way falls slower than gravity would have it.
  const pull = Math.min(GRAVITY, (2 * high) / (long * long))
  return [at[0], floor + off * (high / long + 0.5 * pull * (long - off)), at[2]]
}

/** Segments `on` holds for, one after another, as spans of places; and each one's span or -1. */
function spansOf(count: number, on: (k: number) => boolean): { spans: Span[]; of: number[] } {
  const spans: Span[] = []
  const of: number[] = []
  for (let k = 0; k < count; k++) {
    if (!on(k)) {
      of.push(-1)
      continue
    }
    const last = spans[spans.length - 1]
    if (last && last.to === k) last.to = k + 1
    else spans.push({ from: k, to: k + 1 })
    of.push(spans.length - 1)
  }
  return { spans, of }
}

function compilePath(keys: readonly TrackKey[]): PathChannel | null {
  const placed = keys.filter((k): k is TrackKey & { position: Vec3 } => !!k.position)
  if (placed.length === 0) return null
  const times = placed.map((k) => k.t)
  const points = placed.map((k) => [...k.position] as Vec3)
  const eases = placed.map(easeOf)
  const segments: Segment[] = []
  for (let k = 0; k + 1 < points.length; k++) {
    const chord = sub(points[k + 1]!, points[k]!)
    const ease = eases[k]!
    if (ease === 'step') segments.push('jump')
    else if (ease === 'arc' || ease === 'bounce') segments.push('toss')
    else segments.push(Math.hypot(...chord) < STILL ? 'stand' : 'travel')
  }
  const travels = (k: number) => segments[k] === 'travel'
  const through = spansOf(segments.length, travels)
  const runs: Run[] = through.spans.map((span) => {
    const at = points.slice(span.from, span.to + 1)
    return { ...span, points: at, stretches: at.slice(1).map((_, i) => measurePoints(at, i)) }
  })
  const facing = spansOf(segments.length, (k) => travels(k) && !!placed[k]!.face)
  const strides = segments.map((_, k) => travels(k) && !!placed[k]!.walk)
  const walked = [0]
  for (let k = 0; k < segments.length; k++) {
    const run = runs[through.of[k]!]
    walked.push(walked[k]! + (run ? run.stretches[k - run.from]!.length : 0))
  }
  const distance = compileScalar(times.map((t, k) => ({ t, v: walked[k]!, ease: eases[k]! })))
  return {
    times,
    points,
    eases,
    segments,
    runs,
    runOf: through.of,
    facing: facing.spans,
    facingOf: facing.of,
    strides,
    walked,
    distance,
  }
}

function compileRotation(keys: readonly TrackKey[]): CompiledTrack['rotation'] {
  const turned = keys.filter((k): k is TrackKey & { rotation: Vec3 } => !!k.rotation)
  if (turned.length === 0) return null
  const axis = (i: 0 | 1 | 2) =>
    compileScalar(turned.map((k) => ({ t: k.t, v: k.rotation[i], ease: easeOf(k) })))
  return [axis(0), axis(1), axis(2)]
}

function compilePose(keys: readonly TrackKey[]): CompiledTrack['pose'] {
  const posed = keys.filter((k): k is TrackKey & { pose: Pose } => !!k.pose)
  if (posed.length === 0) return null
  const out = new Map<string, Map<string, Scalar>>()
  for (const { pose } of posed) {
    for (const [joint, moves] of Object.entries(pose)) {
      for (const move of Object.keys(moves)) {
        const joints = out.get(joint) ?? new Map<string, Scalar>()
        out.set(joint, joints)
        if (joints.has(move)) continue
        // A key that leaves a move out holds it at 0: each pose key is a whole pose.
        const value = (k: (typeof posed)[number]) => {
          const v = k.pose[joint]?.[move]
          return typeof v === 'number' && Number.isFinite(v) ? v : 0
        }
        joints.set(
          move,
          compileScalar(posed.map((k) => ({ t: k.t, v: value(k), ease: easeOf(k) }))),
        )
      }
    }
  }
  return out
}

const compiled = new WeakMap<readonly TrackKey[], CompiledTrack>()

/** Cached per keys array (a WeakMap): node objects are new on every change. */
export function compileTrack(keys: readonly TrackKey[]): CompiledTrack {
  const hit = compiled.get(keys)
  if (hit) return hit
  const sorted = [...keys].sort(byTime)
  const track: CompiledTrack = {
    position: compilePath(sorted),
    rotation: compileRotation(sorted),
    pose: compilePose(sorted),
    clips: sorted
      .filter((k): k is TrackKey & { clip: Clip | null } => k.clip !== undefined)
      .map(({ t, clip }) => ({ t, clip })),
  }
  compiled.set(keys, track)
  return track
}

/** The segment holding t (t_k ≤ t < t_k+1), or -1 before the first place or at and after the last. */
function segmentAt(path: PathChannel, t: number): number {
  const { times } = path
  if (t < times[0]! || t >= times[times.length - 1]!) return -1
  let k = 0
  while (k + 2 < times.length && times[k + 1]! <= t) k++
  return k
}

/** The point `along` metres into stretch `i` of a run. */
function alongRun(run: Run, i: number, along: number): Vec3 {
  const stretch = run.stretches[i]!
  const share = stretch.length > 1e-9 ? along / stretch.length : 0
  return curvePoint(run.points, i, stretchParam(stretch, Math.min(1, Math.max(0, share))))
}

/** The way the path goes `along` metres into stretch `i` of a run: a unit vector. */
function runTangent(run: Run, i: number, along: number): Vec3 {
  const length = run.stretches[i]!.length
  const h = Math.min(0.01, length / 4)
  const a = Math.max(0, along - h)
  const b = Math.min(length, along + h)
  const d = sub(alongRun(run, i, b), alongRun(run, i, a))
  const span = b - a
  return span > 1e-12 ? [d[0] / span, d[1] / span, d[2] / span] : [0, 0, 0]
}

/** Where the path is at t (`floor`: what a bounce comes off): the place, and on travel segment k its run, stretch and how far in. */
function placeAt(
  path: PathChannel,
  t: number,
  floor: number,
): { position: Vec3; travel: { k: number; run: Run; i: number; along: number } | null } {
  const k = segmentAt(path, t)
  if (k < 0) {
    const last = t < path.times[0]! ? 0 : path.points.length - 1
    return { position: [...path.points[last]!], travel: null }
  }
  const a = path.points[k]!
  const b = path.points[k + 1]!
  switch (path.segments[k]!) {
    case 'jump':
      return { position: [...a], travel: null }
    case 'stand': {
      const u = (t - path.times[k]!) / (path.times[k + 1]! - path.times[k]!)
      return { position: lerp3(a, b, eased(path.eases[k]!, u)), travel: null }
    }
    case 'toss': {
      const from = path.times[k]!
      const whole = path.times[k + 1]! - from
      const position = tossed(a, b, t - from, whole, path.eases[k]!, floor)
      return { position, travel: null }
    }
    case 'travel': {
      const run = path.runs[path.runOf[k]!]!
      const i = k - run.from
      const along = scalarAt(path.distance, t) - path.walked[k]!
      return { position: alongRun(run, i, along), travel: { k, run, i, along } }
    }
  }
}

const headingOf = (d: Vec3) => Math.atan2(d[0], d[2])
const level = (d: Vec3) => Math.hypot(d[0], d[2])

/**
 * The yaw facing the way `d` goes, `along` metres into a facing span `length` long: from the
 * keyed yaw to the path's heading over its first TURN metres, and back to the keyed yaw over its
 * last, so it sets off and stops as keyed.
 */
function facingYaw(keyed: number, d: Vec3, along: number, length: number): number {
  if (level(d) <= 1e-6) return keyed
  const turn = Math.min(TURN, length / 2)
  return mixAngle(keyed, headingOf(d), smooth01(along / turn) * smooth01((length - along) / turn))
}

function poseAt(pose: NonNullable<CompiledTrack['pose']>, t: number): Pose {
  const out: Pose = {}
  for (const [joint, moves] of pose) {
    const values: Record<string, number> = {}
    for (const [move, scalar] of moves) {
      const v = scalarAt(scalar, t)
      if (v !== 0) values[move] = v
    }
    if (Object.keys(values).length > 0) out[joint] = values
  }
  return out
}

/** Between two action seconds: the metres a figure goes on its path, and its seconds on the way. */
function paceOf(path: PathChannel): Pace {
  return (from, to) => {
    let seconds = 0
    for (const run of path.runs) {
      const start = Math.max(from, path.times[run.from]!)
      seconds += Math.max(0, Math.min(to, path.times[run.to]!) - start)
    }
    return { metres: scalarAt(path.distance, to) - scalarAt(path.distance, from), seconds }
  }
}

/**
 * The target at action second t: `rest` where its track has no keys of a channel (a bounce comes
 * off the floor it stands on there). On a stretch
 * keyed `face` it faces the way it goes; on one keyed `walk` a figure (`legs`) strides with the
 * distance, an object never. `clips`: a figure's model's moves, which its move keys play.
 */
export function targetAt(
  track: CompiledTrack | null,
  rest: Rest,
  t: number,
  legs: boolean,
  clips?: readonly RigClip[],
): TargetState {
  const path = track?.position ?? null
  const place = path ? placeAt(path, t, rest.position[1]) : null
  const rotation = track?.rotation
  const turn = (i: 0 | 1 | 2) => (rotation ? scalarAt(rotation[i], t) : rest.rotation[i])
  let yaw = turn(1)
  const distance = path ? scalarAt(path.distance, t) : 0
  const gait: Gait = { distance: legs ? distance : 0, weight: 0, speed: 0 }
  if (path && place?.travel) {
    const { k, run, i, along } = place.travel
    const d = runTangent(run, i, along)
    const span = path.facing[path.facingOf[k]!]
    if (span) {
      const from = path.walked[span.from]!
      yaw = facingYaw(yaw, d, distance - from, path.walked[span.to]! - from)
    }
    if (legs && path.strides[k]) {
      gait.speed = scalarSlope(path.distance, t)
      gait.weight = Math.min(1, (gait.speed * level(d)) / FULL_SWING)
    }
  }
  return {
    position: place ? place.position : [...rest.position],
    rotation: [turn(0), yaw, turn(2)],
    pose: track?.pose ? poseAt(track.pose, t) : rest.pose,
    gait,
    moves: track && clips ? movesAt(track.clips, t, clips, path ? paceOf(path) : undefined) : null,
  }
}

/**
 * Whether the path turns the target at t (a stretch keyed `face`), so a turn keyed there would
 * not show: inside the stretch, not at the keys at its ends, where the keyed yaw shows.
 */
export function facesAt(track: CompiledTrack, t: number): boolean {
  const path = track.position
  return (
    !!path &&
    path.facing.some(
      (span) => t > path.times[span.from]! + KEY_NEAR && t < path.times[span.to]! - KEY_NEAR,
    )
  )
}

/**
 * Whether an object stands on another host than the one its track was made on (`hostId`): its
 * keys are in that host's frame, so they no longer apply. A track without a host (a person's)
 * always applies.
 */
export function movedOffHost(
  track: { hostId?: string },
  parentId: string | null | undefined,
): boolean {
  return track.hostId !== undefined && track.hostId !== parentId
}

// ---------------------------------------------------------------------------------------------
// Edits: pure, on a track's keys. The scene's actions (./animate.ts) write what they return.

/**
 * What one edit keys: any channels, a move (null: none from there), an object taken by an actor
 * (null: let go), and how the key goes on to the next (its ease, its procedural animations).
 */
export type KeyPatch = {
  position?: Vec3
  rotation?: Vec3
  pose?: Pose
  clip?: TrackKey['clip']
  held?: TrackKey['held']
} & Into

/** How a key goes on to the next: its ease, and whether the way there faces its way and walks. */
export type Into = { ease?: Ease; face?: boolean; walk?: boolean }
const INTO = ['ease', 'face', 'walk'] as const

/** The channels holding a value between keys; a move has none before its key, so never anchors. */
const CHANNELS = ['position', 'rotation', 'pose'] as const
/** Whether a key holds a channel: one that takes an object or lets it go has its place and turn. */
const holds = (key: TrackKey, c: (typeof CHANNELS)[number]) =>
  key[c] !== undefined || (c !== 'pose' && key.held !== undefined)
const MAX_T = 3600

const round = (x: number, per: number) => Math.round(x * per) / per + 0
const roundTime = (t: number) => round(Math.min(MAX_T, Math.max(0, t)), 1000)

/** A pose as keys keep it: moves to a tenth of a degree, the zeros left out. */
export function roundPose(pose: Pose): Pose {
  const out: Pose = {}
  for (const [joint, moves] of Object.entries(pose)) {
    const kept: Record<string, number> = {}
    for (const [move, value] of Object.entries(moves)) {
      const v = Number.isFinite(value) ? round(value, 10) : 0
      if (v !== 0) kept[move] = v
    }
    if (Object.keys(kept).length > 0) out[joint] = kept
  }
  return out
}

/** A move as keys keep it: its start to the millisecond, a start at 0 left out. */
function tidyClip(clip: Clip): Clip {
  const out: Clip = { id: clip.id }
  const offset = round(Math.max(0, clip.offset ?? 0), 1000)
  if (offset > 0) out.offset = offset
  if (clip.loop !== undefined) out.loop = clip.loop
  return out
}

/** A hold as keys keep it: its offset to the millimetre, the offs left out. */
function tidyHeld(held: Held): Held {
  const out: Held = { by: held.by, part: held.part }
  if (held.side) out.side = held.side
  if (held.upright) out.upright = true
  if (held.touch) out.touch = true
  const offset = held.offset?.map((v) => round(v, 1000)) as Vec3 | undefined
  if (offset?.some((v) => v !== 0)) out.offset = offset
  return out
}

/** A key as tracks keep it: places to the mm, turns to 0.0001 rad, smooth and offs left out. */
function tidy(key: TrackKey): TrackKey {
  const out: TrackKey = { t: key.t }
  if (key.position) out.position = key.position.map((v) => round(v, 1000)) as Vec3
  if (key.rotation) out.rotation = key.rotation.map((v) => round(v, 1e4)) as Vec3
  if (key.pose) out.pose = roundPose(key.pose)
  if (key.clip !== undefined) out.clip = key.clip && tidyClip(key.clip)
  if (key.held !== undefined) out.held = key.held && tidyHeld(key.held)
  if (key.ease && key.ease !== 'smooth') out.ease = key.ease
  if (key.face) out.face = true
  if (key.walk) out.walk = true
  return out
}

/** The index of the key nearest t within `near` seconds, or -1. */
export function keyIndexNear(keys: readonly TrackKey[], t: number, near = KEY_NEAR): number {
  let best = -1
  for (let i = 0; i < keys.length; i++) {
    const d = Math.abs(keys[i]!.t - t)
    if (d <= near && (best < 0 || d < Math.abs(keys[best]!.t - t))) best = i
  }
  return best
}

/** `part` keyed at t in `keys` (in place): into the key within KEY_NEAR of t, or a new one. */
function mergeInto(keys: TrackKey[], t: number, part: Omit<TrackKey, 't'>): void {
  const i = keyIndexNear(keys, t)
  if (i >= 0) keys[i] = tidy({ ...keys[i]!, ...part })
  else keys.push(tidy({ ...part, t: roundTime(t) }))
}

/** Where an edit anchors: at `t` with what showed there, for each channel no key holds from `since` on. */
export type Anchor = { t: number; since: number; shown: TargetState }

/**
 * The keys with `patch` keyed at t: a key within KEY_NEAR of t takes it and keeps the channels
 * it leaves alone. With an `anchor`, each channel of the patch that no key holds in
 * [anchor.since, t) is also keyed at anchor.t with the value it showed there before the edit, so
 * the edit changes nothing up to then. Values are rounded as tracks keep them; a pose comes
 * cleaned for its body (rig.ts cleanPose) from the caller.
 */
export function putKey(
  keys: readonly TrackKey[],
  t: number,
  patch: KeyPatch,
  anchor: Anchor | null,
): TrackKey[] {
  const i = keyIndexNear(keys, t)
  const at = i >= 0 ? keys[i]!.t : roundTime(t)
  const out = keys.filter((_, j) => j !== i)
  const given = CHANNELS.filter((c) => patch[c] !== undefined)
  if (anchor && at - anchor.t > KEY_NEAR) {
    for (const c of given) {
      const keyed = out.some((k) => holds(k, c) && k.t >= anchor.since && k.t < at)
      if (!keyed) mergeInto(out, anchor.t, { [c]: anchor.shown[c] })
    }
  }
  const key: TrackKey = { ...keys[i], t: at }
  for (const c of given) Object.assign(key, { [c]: patch[c] })
  if (patch.clip !== undefined) key.clip = patch.clip
  if (patch.held !== undefined) key.held = patch.held
  for (const what of INTO)
    if (patch[what] !== undefined) Object.assign(key, { [what]: patch[what] })
  out.push(tidy(key))
  return out.sort(byTime)
}

/**
 * Keys given whole, as a track keeps them: sorted, two within KEY_NEAR merged (the later one's
 * channels win), rounded. `fit`: a patch as its target can take it.
 */
export function wholeKeys(
  keys: readonly TrackKey[],
  fit: (patch: KeyPatch) => KeyPatch,
): TrackKey[] {
  let out: TrackKey[] = []
  for (const { t, ...patch } of [...keys].sort(byTime)) out = putKey(out, t, fit(patch), null)
  return out
}

export function dropKey(keys: readonly TrackKey[], index: number): TrackKey[] {
  return keys.filter((_, i) => i !== index)
}

/** The keys (in time order) without a let-go that lets go of nothing: the key that took it is gone. */
export function withoutLooseEnds(keys: readonly TrackKey[]): TrackKey[] {
  let inHand = false
  return keys.flatMap((key) => {
    const { held, ...rest } = key
    if (held === undefined) return [key]
    const loose = held === null && !inHand
    inHand = held !== null
    if (!loose) return [key]
    const { t: _t, ease: _ease, ...kept } = rest
    return Object.keys(kept).length > 0 ? [rest] : []
  })
}

/** The keys with the hold taken at `since` changed by `patch`. */
export function changeHold(
  keys: readonly TrackKey[],
  since: number,
  patch: Partial<Held>,
): TrackKey[] {
  return keys.map((key) =>
    key.held && key.t === since ? tidy({ ...key, held: { ...key.held, ...patch } }) : key,
  )
}

/** Key `index` moved to t; onto another key within KEY_NEAR, the two merge and the moved one's channels win. */
export function retimeKey(keys: readonly TrackKey[], index: number, t: number): TrackKey[] {
  const moved = keys[index]
  if (!moved) return [...keys]
  const out = keys.filter((_, i) => i !== index)
  const j = keyIndexNear(out, t)
  if (j >= 0) out[j] = tidy({ ...out[j]!, ...moved, t: out[j]!.t })
  else out.push({ ...moved, t: roundTime(t) })
  return out.sort(byTime)
}

/**
 * The key that keeps `what` for the move into key `index`, which the panel shows on the key the
 * move arrives at (-1: none): the ease on the key before, as every key's ease takes it on to the
 * next; facing and walking, which ride the path, on the place before when key `index` is a place.
 */
export function intoKey(keys: readonly TrackKey[], index: number, what: keyof Into): number {
  if (what === 'ease') return index - 1
  if (!keys[index]?.position) return -1
  for (let i = index - 1; i >= 0; i--) if (keys[i]!.position) return i
  return -1
}

/** The keys with the move into key `index` set as `into` says, each on the key intoKey names. */
export function setInto(keys: readonly TrackKey[], index: number, into: Into): TrackKey[] {
  const out = [...keys]
  for (const what of INTO) {
    const i = into[what] === undefined ? -1 : intoKey(out, index, what)
    if (i >= 0) out[i] = tidy({ ...out[i]!, [what]: into[what] })
  }
  return out
}

/**
 * The keys with `patch` keyed at `at.t` by the anchor rule, what `rest` and the old keys showed
 * at the anchor kept there:
 * - a channel's first key (none of it before t) also keys the start of the shot window it was
 *   made in, so an arm raised at a shot's last frame rises over the shot, not from its start;
 * - a channel with a key before t goes on from that key, across shot cuts too, as keyframes do
 *   (a jump is the "step" ease, a later start one more key);
 * - a pose keyed inside a move of the figure's model (`clips`) ends the move in the same key:
 *   one or the other per moment, so the pose shows there.
 */
export function keyAt(
  keys: readonly TrackKey[],
  patch: KeyPatch,
  at: { t: number; windowStart: number },
  rest: Rest,
  clips: readonly RigClip[] = [],
): TrackKey[] {
  if (Object.values(patch).every((v) => v === undefined)) return [...keys]
  const track = compileTrack(keys)
  // Judged at the key the pose lands in, which may be the move's own.
  const near = keyIndexNear(keys, at.t)
  const inMove =
    patch.pose !== undefined &&
    patch.clip === undefined &&
    activeMove(track.clips, near >= 0 ? keys[near]!.t : at.t, clips) !== null
  const t = Math.min(at.windowStart, at.t)
  const anchor: Anchor = {
    t,
    since: Number.NEGATIVE_INFINITY,
    shown: targetAt(track, rest, t, false),
  }
  return putKey(keys, at.t, inMove ? { ...patch, clip: null } : patch, anchor)
}
