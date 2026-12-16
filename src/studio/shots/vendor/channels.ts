// Vendored from Luw Studio (emiralp/luwstudio2 9248362c8, apps/editor/luw/shots/channels.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// One number over the film's action (Luw Shots' keyframes, 2026-12-15): a joint's move, an
// axis of a rotation, the distance a walker has come. Between two keys the value goes on as
// the first key's ease says; `smooth` is a monotone cubic (Fritsch–Butland PCHIP), so it
// eases out of the first key and into the last, passes through a middle key without stopping
// and never overshoots a key. It is flat wherever the value turns back or holds, and next to a
// step. Before the first key the value holds the first, after the last the last. `arc` and
// `bounce` are a thrown object's ways through the air (./track.ts): any other value goes at one
// speed on them. Pure.

/** How a key's values go on to the next key that holds them. */
export const EASES = ['smooth', 'linear', 'in', 'out', 'step', 'arc', 'bounce'] as const
export type Ease = (typeof EASES)[number]

/** Seconds: two keys closer than this are one. */
export const KEY_NEAR = 0.05

export type ScalarKey = { t: number; v: number; ease: Ease }
export type Scalar = { keys: readonly ScalarKey[]; slopes: readonly number[] }

/** The keys (sorted by t, at least one) with each one's slope. */
export function compileScalar(keys: readonly ScalarKey[]): Scalar {
  const n = keys.length
  const slopes = new Array<number>(n).fill(0)
  for (let k = 1; k < n - 1; k++) {
    const prev = keys[k - 1]!
    const key = keys[k]!
    const next = keys[k + 1]!
    const h0 = key.t - prev.t
    const h1 = next.t - key.t
    if (h0 <= 1e-9 || h1 <= 1e-9 || prev.ease === 'step' || key.ease === 'step') continue
    const d0 = (key.v - prev.v) / h0
    const d1 = (next.v - key.v) / h1
    if (d0 * d1 <= 0) continue
    const w1 = 2 * h1 + h0
    const w2 = h1 + 2 * h0
    slopes[k] = (w1 + w2) / (w1 / d0 + w2 / d1)
  }
  return { keys, slopes }
}

/** The span holding t (t_k ≤ t < t_k+1), or -1 before the first key or at and after the last. */
function spanAt(keys: readonly ScalarKey[], t: number): number {
  if (keys.length < 2 || t < keys[0]!.t || t >= keys[keys.length - 1]!.t) return -1
  let lo = 0
  let hi = keys.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (keys[mid]!.t <= t) lo = mid
    else hi = mid
  }
  return lo
}

export function scalarAt(ch: Scalar, t: number): number {
  const { keys, slopes } = ch
  const k = spanAt(keys, t)
  if (k < 0) return t < keys[0]!.t ? keys[0]!.v : keys[keys.length - 1]!.v
  const a = keys[k]!
  const b = keys[k + 1]!
  const h = b.t - a.t
  if (h <= 1e-9) return b.v
  const u = (t - a.t) / h
  const d = b.v - a.v
  switch (a.ease) {
    case 'step':
      return a.v
    case 'linear':
    case 'arc':
    case 'bounce':
      return a.v + d * u
    case 'in':
      return a.v + d * u * u
    case 'out':
      return a.v + d * (2 * u - u * u)
    case 'smooth': {
      const u2 = u * u
      const u3 = u2 * u
      return (
        (2 * u3 - 3 * u2 + 1) * a.v +
        (u3 - 2 * u2 + u) * h * slopes[k]! +
        (-2 * u3 + 3 * u2) * b.v +
        (u3 - u2) * h * slopes[k + 1]!
      )
    }
  }
}

/** How fast the value changes at t, per second (0 where it holds). */
export function scalarSlope(ch: Scalar, t: number): number {
  const { keys, slopes } = ch
  const k = spanAt(keys, t)
  if (k < 0) return 0
  const a = keys[k]!
  const b = keys[k + 1]!
  const h = b.t - a.t
  if (h <= 1e-9) return 0
  const u = (t - a.t) / h
  const d = b.v - a.v
  switch (a.ease) {
    case 'step':
      return 0
    case 'linear':
    case 'arc':
    case 'bounce':
      return d / h
    case 'in':
      return (d * 2 * u) / h
    case 'out':
      return (d * (2 - 2 * u)) / h
    case 'smooth': {
      const u2 = u * u
      return (
        ((6 * u2 - 6 * u) * a.v + (-6 * u2 + 6 * u) * b.v) / h +
        (3 * u2 - 4 * u + 1) * slopes[k]! +
        (3 * u2 - 2 * u) * slopes[k + 1]!
      )
    }
  }
}

const TURN = 2 * Math.PI

/** `value` plus whole turns, within π of `near` (ties go to +π). */
export function unwrapNear(value: number, near: number): number {
  return value + TURN * Math.round((near - value) / TURN)
}

/** From a to b, `u` of the way, the short way round (only the walk's own heading uses it). */
export function mixAngle(a: number, b: number, u: number): number {
  const d = ((((b - a) % TURN) + TURN + Math.PI) % TURN) - Math.PI
  return a + d * u
}
