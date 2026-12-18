// Vendored from Luw Studio (emiralp/luwstudio2 86a8baaa7, apps/editor/luw/shots/moves.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// A character's moves at one second of the film's action (Luw Shots, 2026-12-15). A person with a
// rigged model (luwai:actor `model`) plays the moves baked into it from the `clip` keys of its
// track (./track-definition.ts): a move plays from its key until the next move key, repeating,
// or once and then the pose comes back; null ends it. A move fades in over FADE up to its key, so
// at a key what it keys shows whole, as with every keyframe; the pose keys go on underneath. A
// locomotion move is kept in step with the distance walked, so the feet never slide. Everything
// is a function of the action second alone: a preview, a scrub and a video draw the same frame.
// Pure.

import type { RigClip, RigKind } from './actor-definition.js'
import { type GaitTag, starterMove } from './rig/starter.js'
import type { Gait } from './track.js'
import type { Clip } from './track-definition.js'

/** Seconds a move takes to come in, and to give way to the pose after a once move ends. */
export const FADE = 0.25

/** A move key of a track: its move from t on, or (null) none. */
export type MoveEvent = { t: number; clip: Clip | null }
/**
 * A keyed locomotion move's second, taken apart: its seconds on the clock (standing) and the
 * metres walked since its key (negative while it fades in), so the model's own stride can put
 * them together (inStep).
 */
export type Walked = { clock: number; metres: number }
/** One move showing: the second of it shown, and how much of the figure it moves (0..1). */
export type MoveLayer = { id: string; time: number; weight: number; walked?: Walked }
export type MovesAt = {
  /** One per move, their weights summing to 1 − poseWeight. */
  layers: MoveLayer[]
  /** How much the pose (and a mannequin's stride) shows under the moves, 0..1. */
  poseWeight: number
  /** The keyed move playing: the latest move key's, until a once move ends. */
  active: string | null
}
/** Between two action seconds: the metres a figure walked and the seconds it spent walking. */
export type Pace = (from: number, to: number) => { metres: number; seconds: number }

const smooth01 = (x: number) => {
  const u = Math.min(1, Math.max(0, x))
  return u * u * (3 - 2 * u)
}
const wrap = (x: number, period: number) => ((x % period) + period) % period

/** A key's move as the model has it. */
type Playing = {
  id: string
  seconds: number
  loop: boolean
  offset: number
  /** A repeating locomotion move: kept in step with the walk. */
  stride: boolean
}

/** The move a key starts, or null: none, or one its model lacks. */
function playing(clip: Clip | null, clips: readonly RigClip[]): Playing | null {
  const own = clip ? clips.find((c) => c.id === clip.id) : undefined
  if (!clip || !own) return null
  const loop = clip.loop ?? own.loop
  const stride = loop && starterMove(own.id)?.gait !== undefined
  return { id: own.id, seconds: own.seconds, loop, offset: clip.offset ?? 0, stride }
}

/** When a move keyed at `at` has played its last frame: never, for one that repeats. */
const endOf = (move: Playing, at: number) =>
  move.loop ? Number.POSITIVE_INFINITY : at + Math.max(0, move.seconds - move.offset)

/** A locomotion move's second: on the clock standing, walking one play for each `travel` metres. */
const steppedTime = (seconds: number, walked: Walked, travel: number) =>
  wrap(walked.clock + (walked.metres / travel) * seconds, seconds)

/** The second of a move keyed at `at` shown at t (before `at` while it fades in). */
function moveTime(move: Playing, at: number, t: number, pace: Pace | undefined): MoveLayer {
  const played = t - at
  const time = move.offset + played
  const shown = {
    id: move.id,
    time: move.loop ? wrap(time, move.seconds) : Math.min(Math.max(time, 0), move.seconds),
    weight: 1,
  }
  if (!move.stride || !pace) return shown
  const sign = played >= 0 ? 1 : -1
  const span = played >= 0 ? pace(at, t) : pace(t, at)
  const walked = { clock: time - sign * span.seconds, metres: sign * span.metres }
  // Until the model's own stride is measured (inStep), the stock list's; without one, the clock's.
  const travel = starterMove(move.id)?.travel
  return { ...shown, time: travel ? steppedTime(move.seconds, walked, travel) : shown.time, walked }
}

/** What a move key shows at t once it is in: its move, giving way to the pose once it ends. */
function shownBy(
  event: MoveEvent,
  t: number,
  clips: readonly RigClip[],
  pace: Pace | undefined,
): MoveLayer | null {
  const move = playing(event.clip, clips)
  if (!move) return null
  const end = endOf(move, event.t)
  const weight = t <= end ? 1 : 1 - smooth01((t - end) / FADE)
  return weight > 0 ? { ...moveTime(move, event.t, t, pace), weight } : null
}

/** `layer` at `scale` of its weight into `layers`: one layer a move, the heavier's second kept. */
function add(layers: MoveLayer[], layer: MoveLayer | null, scale: number): void {
  const weight = (layer?.weight ?? 0) * scale
  if (!layer || weight <= 0) return
  const i = layers.findIndex((l) => l.id === layer.id)
  const same = layers[i]
  if (!same) layers.push({ ...layer, weight })
  else layers[i] = { ...(weight > same.weight ? layer : same), weight: same.weight + weight }
}

/**
 * The moves with each keyed locomotion move in step with the model's own stride: `travel`, by
 * move id, the metres a play of it carries the figure (measured on the model at its height);
 * one without keeps the stock list's.
 */
export function inStep(
  moves: MovesAt | null,
  clips: readonly RigClip[],
  travel: (id: string) => number | null | undefined,
): MovesAt | null {
  if (!moves?.layers.some((l) => l.walked && l.walked.metres !== 0)) return moves
  const layers = moves.layers.map((layer) => {
    const metres = layer.walked && layer.walked.metres !== 0 ? travel(layer.id) : null
    const seconds = clips.find((c) => c.id === layer.id)?.seconds
    return metres && seconds && layer.walked
      ? { ...layer, time: steppedTime(seconds, layer.walked, metres) }
      : layer
  })
  return { ...moves, layers }
}

/** How long move key i takes to come in: FADE, or less when the key before is nearer. */
const fadeOf = (events: readonly MoveEvent[], i: number) =>
  i === 0 ? FADE : Math.min(FADE, events[i]!.t - events[i - 1]!.t)

/** A key keeps its moment to the millisecond: one keyed at t can stand this much after it. */
const ROUNDED = 5e-4

/** The keyed move playing at t: the latest move key at or before t, until a once move ends. */
export function activeMove(
  events: readonly MoveEvent[],
  t: number,
  clips: readonly RigClip[],
): string | null {
  let k = -1
  while (k + 1 < events.length && events[k + 1]!.t <= t + ROUNDED) k++
  const move = k >= 0 ? playing(events[k]!.clip, clips) : null
  return move && t < endOf(move, events[k]!.t) ? move.id : null
}

/**
 * The moves of a track's move keys (in time order) at action second t, for a model with these
 * clips; null for a track without move keys. Each key's move comes in over what the key before
 * it shows, the earlier move playing on meanwhile; a key naming a move the model lacks shows
 * the pose. `pace`: how the figure walks, for locomotion moves kept in step with it.
 */
export function movesAt(
  events: readonly MoveEvent[],
  t: number,
  clips: readonly RigClip[],
  pace?: Pace,
): MovesAt | null {
  if (events.length === 0) return null
  // The fades never reach back past the key before, so at most two keys show at once.
  let k = -1
  while (k + 1 < events.length && events[k + 1]!.t - fadeOf(events, k + 1) <= t) k++
  const layers: MoveLayer[] = []
  if (k >= 0) {
    const fade = fadeOf(events, k)
    const w = fade > 0 ? smooth01((t - events[k]!.t + fade) / fade) : 1
    add(layers, shownBy(events[k]!, t, clips, pace), w)
    if (k > 0) add(layers, shownBy(events[k - 1]!, t, clips, pace), 1 - w)
  }
  const moved = layers.reduce((sum, l) => sum + l.weight, 0)
  return { layers, poseWeight: Math.max(0, 1 - moved), active: activeMove(events, t, clips) }
}

/** When each keyed move plays: from its key to its last frame (once) or the next move key. */
export function moveSpans(
  events: readonly MoveEvent[],
  clips: readonly RigClip[],
): { id: string; from: number; to: number }[] {
  const spans: { id: string; from: number; to: number }[] = []
  events.forEach((event, i) => {
    const move = playing(event.clip, clips)
    const next = events[i + 1]?.t ?? Number.POSITIVE_INFINITY
    if (move) spans.push({ id: move.id, from: event.t, to: Math.min(next, endOf(move, event.t)) })
  })
  return spans
}

/**
 * A walker's locomotion moves, slowest first: each takes over from the ones before as its speed
 * goes from `from` to `to` metres a second (to tune on a live run).
 */
export const STRIDES: Readonly<
  Record<RigKind, readonly { gait: GaitTag; from: number; to: number }[]>
> = {
  human: [
    { gait: 'walk', from: 0, to: 0 },
    { gait: 'run', from: 1.9, to: 2.6 },
  ],
  quadruped: [
    { gait: 'walk', from: 0, to: 0 },
    { gait: 'trot', from: 1.2, to: 1.8 },
    { gait: 'run', from: 3.2, to: 4.2 },
  ],
}

/** A model's locomotion move: the metres a play carries the figure, and when it takes over. */
export type Stride = { id: string; seconds: number; travel: number; from: number; to: number }

/**
 * A model's locomotion moves (STRIDES), slowest first. `measured`: by clip id, the metres a play
 * carries the figure, read from the model at its height; else the stock list's (the dog's gallop
 * plays in place, so it has none there); a locomotion move without either is left out.
 */
export function stridesOf(
  model: { rig: RigKind; clips: readonly RigClip[] },
  measured?: ReadonlyMap<string, number>,
): Stride[] {
  const out: Stride[] = []
  for (const { gait, from, to } of STRIDES[model.rig]) {
    const clip = model.clips.find((c) => starterMove(c.id)?.gait === gait)
    const travel = clip ? (measured?.get(clip.id) ?? starterMove(clip.id)?.travel) : undefined
    if (clip && travel && travel > 0)
      out.push({ id: clip.id, seconds: clip.seconds, travel, from, to })
  }
  return out
}

/**
 * The moves with a walk's stride on them. While the figure walks (gait.weight) its locomotion
 * moves play under the keyed moves, in the pose's share: one play per `travel` metres walked, so
 * the feet keep to the floor at any speed, the faster ones taking over as it speeds up. The gait
 * then comes back without weight, so the pose under them does not stride too. Without
 * locomotion moves both come back as they are, and the mannequin's stride is what walks.
 */
export function withStride(
  moves: MovesAt | null,
  gait: Gait,
  strides: readonly Stride[],
): { moves: MovesAt | null; gait: Gait } {
  if (gait.weight <= 0 || strides.length === 0) return { moves, gait }
  const under = moves ? moves.poseWeight : 1
  const layers = moves ? [...moves.layers] : []
  // Each one's share is how far it has taken over, less what the faster ones have.
  let faster = 1
  for (let i = strides.length - 1; i >= 0; i--) {
    const { id, seconds, travel, from, to } = strides[i]!
    const over =
      i === 0 ? 1 : to > from ? smooth01((gait.speed - from) / (to - from)) : +(gait.speed >= from)
    const time = wrap((gait.distance / travel) * seconds, seconds)
    add(layers, { id, time, weight: 1 }, over * faster * gait.weight * under)
    faster *= 1 - over
  }
  return {
    moves: { layers, poseWeight: under * (1 - gait.weight), active: moves?.active ?? null },
    gait: { ...gait, weight: 0 },
  }
}
