// Vendored from Luw Studio (emiralp/luwstudio2 abe934a3e, apps/editor/luw/shots/walk.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// How a Shots figure strides (2026-12-13): the legs and arms swing with the distance walked, not
// the time, so a fast walk takes long strides at a quick step and the feet keep to the floor.
// Where and when a figure walks is its track's (./track.ts). Pure.

import { angleOf, bodyOf, type Pose } from './rig.js'
import type { Gait } from './track.js'

/** How far each thigh swings forward and back in a stride, degrees. */
const THIGH = 22

const DEG = Math.PI / 180

/** A full stride (two steps) for a person of this height, metres. */
export function strideOf(height: number): number {
  const b = bodyOf(height)
  const leg = b.thigh + b.shin + b.ankle
  return 4 * leg * Math.sin(THIGH * DEG)
}

/**
 * The pose with the walk's swing on it: the legs stride (the walk takes them over in step with
 * `gait.weight`), the arms swing against them on top of what the pose has them do. A pose that
 * sits or kneels walks less, so a person sitting down as they arrive stops striding as they bend.
 */
export function withGait(pose: Pose, gait: Gait, height: number): Pose {
  const bent =
    (angleOf(pose, 'rightUpperLeg', 'forward') + angleOf(pose, 'leftUpperLeg', 'forward')) / 2
  const w = gait.weight * Math.min(1, Math.max(0, 1 - bent / 50))
  if (w <= 0) return pose
  const phase = (2 * Math.PI * gait.distance) / strideOf(height)
  const s = Math.sin(phase)
  const c = Math.cos(phase)
  const mix = (from: number, to: number) => from + (to - from) * w
  const leg = (side: 'right' | 'left', swing: number, lift: number) => {
    const upper = side === 'right' ? 'rightUpperLeg' : 'leftUpperLeg'
    const lower = side === 'right' ? 'rightLowerLeg' : 'leftLowerLeg'
    return {
      [upper]: {
        ...pose[upper],
        forward: mix(angleOf(pose, upper, 'forward'), THIGH * swing),
        out: mix(angleOf(pose, upper, 'out'), 0),
      },
      // The knee bends as the leg swings through, straight as it carries the weight.
      [lower]: {
        ...pose[lower],
        bend: mix(angleOf(pose, lower, 'bend'), 4 + 50 * Math.max(0, lift) ** 1.5),
        foot: mix(angleOf(pose, lower, 'foot'), 0),
      },
    }
  }
  const arm = (side: 'right' | 'left', swing: number) => {
    const upper = side === 'right' ? 'rightUpperArm' : 'leftUpperArm'
    const lower = side === 'right' ? 'rightLowerArm' : 'leftLowerArm'
    // A raised arm stays up: only an arm at the side swings.
    const free = Math.max(0, 1 - angleOf(pose, upper, 'raise') / 60)
    return {
      [upper]: {
        ...pose[upper],
        forward: angleOf(pose, upper, 'forward') + 18 * swing * w * free,
      },
      [lower]: {
        ...pose[lower],
        bend: angleOf(pose, lower, 'bend') + 12 * w * free,
      },
    }
  }
  return {
    ...pose,
    spine: { ...pose.spine, bend: angleOf(pose, 'spine', 'bend') + 3 * w },
    ...leg('right', s, c),
    ...leg('left', -s, -c),
    ...arm('right', -s),
    ...arm('left', s),
  }
}
