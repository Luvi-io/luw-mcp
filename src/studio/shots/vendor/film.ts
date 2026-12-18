// Vendored from Luw Studio (emiralp/luwstudio2 86a8baaa7, apps/editor/luw/shots/film.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// The film: the project's shots one after another, each a cut from the last.
// The people and objects follow one action, counted in seconds (./track.ts); each shot
// films the stretch of it from its action start for its length. By default a film shot
// starts where the film shots before it end, so the film's time is the action's; a shot
// given a `start` films that moment again (a replay from another camera). Pure: a list of
// shots (as the scene holds them) in, the camera and the action second at any moment out.

import { type Follow, type Spot, shotPose } from './follow.js'
import {
  planShot,
  type ShotEase,
  type ShotKey,
  type ShotPlan,
  type ShotPose,
  type ShotTiming,
} from './path.js'

export type ShotLike = {
  id: string
  keys: readonly ShotKey[]
  duration: number
  ease: ShotEase
  order?: number
  inFilm?: boolean
  name?: string
  start?: number
  follow?: Follow
}

/**
 * A shot of the film: its camera, when it plays (film seconds), the action second it opens on and
 * the actor its camera follows, if any.
 */
export type FilmPart = {
  id: string
  plan: ShotPlan
  start: number
  action: number
  follow?: Follow
}
export type Film = { parts: FilmPart[]; duration: number }

/** A shot's length as the film plays it, holds included. */
export function shotLength(shot: ShotTiming): number {
  return planShot(shot).duration
}

/** Every shot in the film's order (ties by name, then id, so it never shuffles). */
export function sortShots<T extends ShotLike>(shots: readonly T[]): T[] {
  return [...shots].sort(
    (a, b) =>
      (a.order ?? 0) - (b.order ?? 0) ||
      (a.name ?? '').localeCompare(b.name ?? '') ||
      a.id.localeCompare(b.id),
  )
}

const inFilm = (s: ShotLike) => s.inFilm !== false && s.keys.length > 0

/** The shots the film plays, in their order. */
export function filmShots<T extends ShotLike>(shots: readonly T[]): T[] {
  return sortShots(shots).filter(inFilm)
}

/**
 * Each shot's first second of the action: its `start`, or else the latest end of the film shots
 * before it. Always from every shot of the scene: a subset would shift the windows.
 */
export function actionStarts(shots: readonly ShotLike[]): Map<string, number> {
  const starts = new Map<string, number>()
  let end = 0
  for (const s of sortShots(shots)) {
    const start = s.start ?? end
    starts.set(s.id, start)
    if (inFilm(s)) end = Math.max(end, start + shotLength(s))
  }
  return starts
}

/** `shots` one after another in the order given, each filming from its action start. */
export function makeFilm(shots: readonly ShotLike[], starts: ReadonlyMap<string, number>): Film {
  let clock = 0
  const parts: FilmPart[] = []
  for (const shot of shots) {
    if (shot.keys.length === 0) continue
    const plan = planShot(shot)
    const action = starts.get(shot.id) ?? 0
    parts.push({ id: shot.id, plan, start: clock, action, follow: shot.follow })
    clock += plan.duration
  }
  return { parts, duration: clock }
}

/** The second of a shot an edit is keyed at: the playhead's on it, else the last looked at there, else its start. */
export function secondToHold(
  shotId: string,
  playhead: { id: string; seconds: number } | null,
  lastSeen: (shotId: string) => number | undefined,
): number {
  return playhead?.id === shotId ? playhead.seconds : (lastSeen(shotId) ?? 0)
}

/**
 * Where a person's card keys a pick when no moment may be held yet (a move): the shot the
 * playhead is on, else the one picked, else the film's first (or, with none in the film, the
 * first left out of it), at secondToHold; null without a shot that has a camera.
 */
export function momentToKey(
  shots: readonly ShotLike[],
  held: { playhead: { id: string; seconds: number } | null; selectedId: string | null },
  lastSeen: (shotId: string) => number | undefined,
): { shotId: string; seconds: number } | null {
  const filmed = sortShots(shots).filter((s) => s.keys.length > 0)
  const shot =
    filmed.find((s) => s.id === held.playhead?.id) ??
    filmed.find((s) => s.id === held.selectedId) ??
    filmShots(filmed)[0] ??
    filmed[0]
  return shot ? { shotId: shot.id, seconds: secondToHold(shot.id, held.playhead, lastSeen) } : null
}

/** The shot playing `seconds` into the film. */
export function filmPartAt(film: Film, seconds: number): FilmPart | null {
  if (film.parts.length === 0) return null
  for (const p of film.parts) if (seconds < p.start + p.plan.duration) return p
  return film.parts[film.parts.length - 1]!
}

/**
 * Film second `seconds`: the shot, how far into it, its camera there and the action second. A
 * shot that follows an actor follows it where `spot` finds it (./follow.ts); without, as keyed.
 */
export function filmMomentAt(
  film: Film,
  seconds: number,
  spot: Spot | null = null,
): { id: string; local: number; pose: ShotPose; action: number } | null {
  const part = filmPartAt(film, seconds)
  if (!part) return null
  const local = Math.min(Math.max(seconds - part.start, 0), part.plan.duration)
  const pose = shotPose(part.plan, local, part.follow, part.action, spot)
  return { id: part.id, local, pose, action: part.action + local }
}
