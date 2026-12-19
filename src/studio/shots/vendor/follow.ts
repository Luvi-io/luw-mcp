// Vendored from Luw Studio (emiralp/luwstudio2 d496f2895, apps/editor/luw/shots/follow.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// A shot's camera following one actor (Luw Shots, 2026-12-16): the camera's keys stay the
// person's, and the actor's place over the film's action moves what they film.
// - look: the eye goes along its keys; the aim is the actor, wherever it is then.
// - ride: the whole keyed camera, eye and aim, is carried by how far the actor has gone since the
//   shot's first frame, so the keys are where the camera stands from where the actor started.
// Pure: where the actor is comes from the caller (./stage.ts followSpot reads the scene), so the
// film, the lens, the video and the marks all apply a follow here and nowhere else.

import { poseAt, type ShotPlan, type ShotPose, type Vec3 } from './path.js'

export const FOLLOW_MODES = ['look', 'ride'] as const
export type FollowMode = (typeof FOLLOW_MODES)[number]
export type Follow = { targetId: string; mode: FollowMode }

/** The point a camera keeps to on an actor at an action second; null when it can't be followed. */
export type Spot = (targetId: string, t: number) => Vec3 | null

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

/**
 * The shot's camera `local` seconds in, the shot filming the action from `actionStart`: its keys'
 * pose, and with a follow whose actor `spot` finds, that pose following it. Roll and lens stay
 * the keys'.
 */
export function shotPose(
  plan: ShotPlan,
  local: number,
  follow: Follow | null | undefined,
  actionStart: number,
  spot: Spot | null,
): ShotPose {
  const at = Math.min(Math.max(local, 0), plan.duration)
  const pose = poseAt(plan, at)
  if (!follow || !spot) return pose
  const now = spot(follow.targetId, actionStart + at)
  if (!now) return pose
  if (follow.mode === 'look') return { ...pose, target: now }
  const first = spot(follow.targetId, actionStart)
  if (!first) return pose
  const gone = sub(now, first)
  return { ...pose, position: add(pose.position, gone), target: add(pose.target, gone) }
}
