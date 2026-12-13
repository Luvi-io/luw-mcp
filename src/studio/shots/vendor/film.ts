// Vendored from Luw Studio (emiralp/luwstudio2 324893845, apps/editor/luw/shots/film.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// The film: the project's shots one after another, each a cut from the last.
// Pure: a list of shots (as the scene holds them) in, the pose at any moment out.

import { planShot, poseAt, type ShotEase, type ShotKey, type ShotPlan, type ShotPose } from './path.js'

export type ShotLike = {
  id: string
  keys: readonly ShotKey[]
  duration: number
  ease: ShotEase
  order?: number
  inFilm?: boolean
  name?: string
}

export type FilmPart = { id: string; plan: ShotPlan; start: number }
export type Film = { parts: FilmPart[]; duration: number }

/** The shots the film plays, in their order (ties by name, then id, so it never shuffles). */
export function filmShots<T extends ShotLike>(shots: readonly T[]): T[] {
  return shots
    .filter((s) => s.inFilm !== false && s.keys.length > 0)
    .sort(
      (a, b) =>
        (a.order ?? 0) - (b.order ?? 0) ||
        (a.name ?? '').localeCompare(b.name ?? '') ||
        a.id.localeCompare(b.id),
    )
}

export function makeFilm(shots: readonly ShotLike[]): Film {
  let clock = 0
  const parts: FilmPart[] = []
  for (const shot of shots) {
    if (shot.keys.length === 0) continue
    const plan = planShot(shot)
    parts.push({ id: shot.id, plan, start: clock })
    clock += plan.duration
  }
  return { parts, duration: clock }
}

/** The shot playing `seconds` into the film. */
export function filmPartAt(film: Film, seconds: number): FilmPart | null {
  if (film.parts.length === 0) return null
  for (const p of film.parts) if (seconds < p.start + p.plan.duration) return p
  return film.parts[film.parts.length - 1]!
}

/** The shot playing `seconds` into the film and where its camera is. */
export function filmPoseAt(film: Film, seconds: number): { id: string; pose: ShotPose } | null {
  const part = filmPartAt(film, seconds)
  return part ? { id: part.id, pose: poseAt(part.plan, seconds - part.start) } : null
}
