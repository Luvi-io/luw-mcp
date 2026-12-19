// Vendored from Luw Studio (emiralp/luwstudio2 d496f2895, apps/editor/luw/shots/figure.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// A body as data, for every kind of figure Shots draws (./bodies.ts): its bones, each hung
// from its parent at an offset and turned by the pose, and the plain shapes on them. One
// renderer draws any of them (./actor-renderer.tsx), one rule stands them on the floor, one rests
// a leaned one on its lowest point, and one turns a joint to follow the pointer when a limb is
// dragged in the view. Pure but for three's maths.

import {
  type BufferGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  Euler,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three'

type Vec3 = [number, number, number]

/** A plain shape on a bone, in the bone's frame: what a look (./bodies.ts) draws it as. */
export type Shape =
  | { kind: 'capsule'; radius: number; length: number }
  | { kind: 'sphere'; radius: number }
  | { kind: 'cylinder'; top: number; bottom: number; length: number }

/** A part drawn dark (a dog's nose) rather than in the figure's colour. */
export type Paint = 'dark'

export type Part = {
  shape: Shape
  at: Vec3
  scale?: Vec3
  rotation?: Vec3
  paint?: Paint
}

/** A bone: hung from `parent` at `at` (in the parent's frame), turned by the pose's turn of `id`. */
export type BoneSpec = { id: string; parent: string | null; at: Vec3; parts: Part[] }

/**
 * How dragging a bone's parts turns a joint: the axis of the joint's bone (`bone`) follows the
 * pointer, read back into the joint's moves in the frame of `frame` (the bone the joint turns
 * from: for a back or a neck bent over two bones, the one below both):
 *  - limb: hanging down; out to its side (`side` mirrors left and right) and forward;
 *  - elbow / knee: a hinge folding forward or back;
 *  - up: standing up (a back, a head); forward and to the side;
 *  - reach: pointing along +Z or -Z (a neck, a tail, a dog's back), offset by its rest angle;
 *    up and round.
 */
type Turned = { joint: string; bone: string; frame: string }
export type Drag = Turned &
  (
    | { kind: 'limb'; side: 1 | -1; out: string; forward: string }
    | { kind: 'elbow' | 'knee'; bend: string }
    | { kind: 'up'; forward: string; side: string }
    | { kind: 'reach'; back: boolean; rest: number; up: string; round: string }
  )

const DEG = Math.PI / 180

/** The axis a dragged bone points along, in its own frame. */
export function restAxis(drag: Drag): Vector3 {
  switch (drag.kind) {
    case 'limb':
    case 'elbow':
    case 'knee':
      return new Vector3(0, -1, 0)
    case 'up':
      return new Vector3(0, 1, 0)
    case 'reach':
      return new Vector3(0, 1, 0)
  }
}

/**
 * The joint's moves for the bone's axis pointing along `d` (unit, in the frame the joint turns
 * in: its parent bone's), the inverse of how ./rig.ts and ./quadruped.ts turn them.
 */
export function solveDrag(drag: Drag, d: Vector3): Record<string, number> {
  const clamp = (n: number) => Math.min(1, Math.max(-1, n))
  switch (drag.kind) {
    case 'limb':
      // Turned out by side·out about Z after forward about X: d = (cos f sin o', -cos f cos o', sin f).
      return {
        [drag.forward]: Math.asin(clamp(d.z)) / DEG,
        [drag.out]: Math.atan2(d.x, -d.y) / DEG / drag.side,
      }
    case 'elbow':
      return { [drag.bend]: Math.atan2(d.z, -d.y) / DEG }
    case 'knee':
      return { [drag.bend]: Math.atan2(-d.z, -d.y) / DEG }
    case 'up':
      return {
        [drag.forward]: Math.atan2(d.z, d.y) / DEG,
        [drag.side]: Math.atan2(d.x, d.y) / DEG,
      }
    case 'reach': {
      const along = drag.back ? -d.z : d.z
      return {
        [drag.up]: Math.atan2(d.y, Math.hypot(along, d.x)) / DEG - drag.rest,
        [drag.round]: (drag.back ? -1 : 1) * (Math.atan2(d.x, along) / DEG),
      }
    }
  }
}

/** Each bone's place and turn from the root's frame, for the pose's `turns` (root at its origin). */
export function bonesInRoot(
  bones: readonly BoneSpec[],
  turns: Readonly<Record<string, Quaternion>>,
): Map<string, { at: Vector3; turn: Quaternion }> {
  const out = new Map<string, { at: Vector3; turn: Quaternion }>()
  for (const bone of bones) {
    const own = turns[bone.id] ?? new Quaternion()
    const parent = bone.parent ? out.get(bone.parent) : undefined
    if (!parent) {
      out.set(bone.id, { at: new Vector3(), turn: own.clone() })
      continue
    }
    const at = new Vector3(...bone.at).applyQuaternion(parent.turn).add(parent.at)
    out.set(bone.id, { at, turn: parent.turn.clone().multiply(own) })
  }
  return out
}

/** A shape's mesh, as the view draws it. */
export function geometryOf(shape: Shape): BufferGeometry {
  switch (shape.kind) {
    case 'capsule':
      return new CapsuleGeometry(shape.radius, shape.length, 6, 16)
    case 'sphere':
      return new SphereGeometry(shape.radius, 24, 18)
    case 'cylinder':
      return new CylinderGeometry(shape.top, shape.bottom, shape.length, 14)
  }
}

/** A point of a figure's surface, in the frame of the bone it is on. */
export type SurfacePoint = { bone: string; at: Vector3 }

/** Every corner of the meshes the figure is drawn with (geometryOf its parts), each once. */
export function surfaceOf(bones: readonly BoneSpec[]): SurfacePoint[] {
  const out: SurfacePoint[] = []
  const place = new Matrix4()
  for (const bone of bones)
    for (const part of bone.parts) {
      place.compose(
        new Vector3(...part.at),
        new Quaternion().setFromEuler(new Euler(...(part.rotation ?? [0, 0, 0]))),
        new Vector3(...(part.scale ?? [1, 1, 1])),
      )
      const geometry = geometryOf(part.shape)
      const corners = geometry.getAttribute('position')
      const seen = new Set<string>()
      for (let i = 0; i < corners.count; i++) {
        const at = new Vector3().fromBufferAttribute(corners, i)
        const key = `${at.x} ${at.y} ${at.z}`
        if (seen.has(key)) continue
        seen.add(key)
        out.push({ bone: bone.id, at: at.applyMatrix4(place) })
      }
      geometry.dispose()
    }
  return out
}

/** The surface's points with the bones turned by `turns` and the root bone at `root` (the feet's floor at y 0). */
export function surfaceAt(
  bones: readonly BoneSpec[],
  surface: readonly SurfacePoint[],
  turns: Readonly<Record<string, Quaternion>>,
  root: Vector3,
): Vector3[] {
  const placed = bonesInRoot(bones, turns)
  return surface.flatMap(({ bone, at }) => {
    const b = placed.get(bone)
    return b ? [at.clone().applyQuaternion(b.turn).add(b.at).add(root)] : []
  })
}

/**
 * How high a figure's turning group stands for its lowest point to rest on the floor, the figure
 * leaned by `lean` (x) and `side` (z) about its middle, `height / 2` over its feet: `points`, its
 * surface standing (surfaceAt; a character's, ./rig/retarget.ts characterSurface).
 */
export function leanedLift(
  points: readonly Vector3[],
  height: number,
  lean: number,
  side: number,
): number {
  const middle = height / 2
  const turn = new Quaternion().setFromEuler(new Euler(lean, 0, side))
  const at = new Vector3()
  let low = Number.POSITIVE_INFINITY
  for (const p of points)
    low = Math.min(low, at.set(p.x, p.y - middle, p.z).applyQuaternion(turn).y)
  return Number.isFinite(low) ? -low : middle
}

/** How high the root stands for the lowest of `contacts` (points in their bones' frames) to be on the floor. */
export function groundHeight(
  bones: readonly BoneSpec[],
  turns: Readonly<Record<string, Quaternion>>,
  contacts: readonly { bone: string; at: Vec3 }[],
): number {
  const placed = bonesInRoot(bones, turns)
  let lowest = Number.POSITIVE_INFINITY
  for (const c of contacts) {
    const bone = placed.get(c.bone)
    if (!bone) continue
    const y = new Vector3(...c.at).applyQuaternion(bone.turn).add(bone.at).y
    lowest = Math.min(lowest, y)
  }
  return Number.isFinite(lowest) ? -lowest : 0
}
