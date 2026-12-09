// Vendored from Luw Studio (emiralp/luwstudio2 21008cade, apps/editor/luw/chat/capture-pose.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// Where the assistant's capture camera stands. Pure, so the framing can be
// tested; chat-capture.ts feeds it the subject's world bounds.

export type Vec3 = [number, number, number]

export interface Bounds3 {
  min: Vec3
  max: Vec3
}

export const SHOT_FOV_DEG = 50
export const DEFAULT_AZIMUTH_DEG = 45
export const DEFAULT_POLAR_DEG = 45
/** Room around the subject, so its silhouette does not touch the frame. */
const MARGIN = 1.08

const DEG = Math.PI / 180

const center = (b: Bounds3): Vec3 => [
  (b.min[0] + b.max[0]) / 2,
  (b.min[1] + b.max[1]) / 2,
  (b.min[2] + b.max[2]) / 2,
]

/**
 * A perspective pose orbiting the subject: `azimuthDeg` swings around it (0 /
 * 90 / 180 / 270 are the four sides, 0 looking from +z), `polarDeg` tilts from
 * straight down (0) to a level elevation (90). The eye stands as near as holds
 * the eight corners of the bounds in the frame from that angle, and aims so
 * they sit in its middle: the subject fills the picture from every side. (It
 * used to fit the bounding sphere, which left a flat's plan a third of the
 * frame wide.)
 */
export function orbitPose(
  bounds: Bounds3,
  {
    azimuthDeg = DEFAULT_AZIMUTH_DEG,
    polarDeg = DEFAULT_POLAR_DEG,
    aspect,
  }: { azimuthDeg?: number; polarDeg?: number; aspect: number },
): { position: Vec3; target: Vec3; fov: number } {
  const middle = center(bounds)
  // Straight down, the camera's up vector would be parallel to its view.
  const polar = Math.min(Math.max(polarDeg, 1), 90) * DEG
  const azimuth = azimuthDeg * DEG
  // The camera's axes: `back` from the subject to the eye, `right` and `up` across the picture.
  const back: Vec3 = [
    Math.sin(polar) * Math.sin(azimuth),
    Math.cos(polar),
    Math.sin(polar) * Math.cos(azimuth),
  ]
  const right: Vec3 = [Math.cos(azimuth), 0, -Math.sin(azimuth)]
  const up: Vec3 = [
    back[1] * right[2] - back[2] * right[1],
    back[2] * right[0] - back[0] * right[2],
    back[0] * right[1] - back[1] * right[0],
  ]
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(
    (corner) =>
      middle.map(
        (value, axis) => ((corner >> axis) & 1 ? bounds.max : bounds.min)[axis]! - value,
      ) as Vec3,
  )
  // Half the frame, less the margin, at one unit from the eye.
  const tanV = Math.tan((SHOT_FOV_DEG * DEG) / 2) / MARGIN
  const tanH = tanV * Math.max(aspect, 0.1)
  const distance = Math.max(
    fit(corners, right, back, tanH).distance,
    fit(corners, up, back, tanV).distance,
    0.5,
  )
  const stepRight = centring(corners, right, back, tanH, distance)
  const stepUp = centring(corners, up, back, tanV, distance)
  const target = middle.map(
    (value, axis) => value + right[axis]! * stepRight + up[axis]! * stepUp,
  ) as Vec3
  return {
    position: target.map((value, axis) => value + back[axis]! * distance) as Vec3,
    target,
    fov: SHOT_FOV_DEG,
  }
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/**
 * Along one picture axis, for a frame reaching `tan` to either side at one unit
 * from the eye: the nearest eye that holds every corner, and the step sideways
 * that puts it there.
 */
function fit(corners: Vec3[], axis: Vec3, back: Vec3, tan: number) {
  let low = Number.NEGATIVE_INFINITY
  let high = Number.NEGATIVE_INFINITY
  for (const corner of corners) {
    const side = dot(corner, axis) / tan
    const near = dot(corner, back)
    high = Math.max(high, side + near)
    low = Math.max(low, -side + near)
  }
  return { distance: (high + low) / 2, shift: (tan * (high - low)) / 2 }
}

/**
 * The step along one picture axis that leaves the same room on either side of
 * the corners from `distance`: the frame is narrowed until it just holds them
 * from there. (The axis that set the distance is found at once; on the other
 * the corners nearer the eye look larger, so the middle of the box is not the
 * middle of its picture.)
 */
function centring(corners: Vec3[], axis: Vec3, back: Vec3, tan: number, distance: number) {
  let narrow = 0
  let wide = tan
  for (let pass = 0; pass < 30; pass++) {
    const between = (narrow + wide) / 2
    if (fit(corners, axis, back, between).distance > distance) narrow = between
    else wide = between
  }
  return fit(corners, axis, back, wide).shift
}

/** Compass sides (view_scene's `from`) in the order an azimuth turns through them: 0 is +z, the plan's south. */
const AZIMUTH_SIDES = [
  'south',
  'south-east',
  'east',
  'north-east',
  'north',
  'north-west',
  'west',
  'south-west',
] as const

/** The side of a room the eye stands on for `azimuthDeg`, as orbitPose's camera would. */
export function azimuthSide(azimuthDeg: number): (typeof AZIMUTH_SIDES)[number] {
  return AZIMUTH_SIDES[((Math.round(azimuthDeg / 45) % 8) + 8) % 8]!
}

/**
 * A render from inside a room: the 16 mm lens an interior is photographed
 * with (65° tall on a 16:9 frame), not the 75° a view for the model's own
 * eyes takes, which bends the room at the frame's edges.
 */
export const ROOM_RENDER_FOV_DEG = 65

/**
 * The flattest tilt a cut room is looked into from outside: past it the camera
 * sinks below the cut and the picture is the outer face of a wall.
 */
export const ROOM_CUT_MAX_POLAR_DEG = 60

/**
 * An orthographic shot straight down with −z (north) at the top. The camera
 * sits a hair to +z of the target so "up" resolves instead of degenerating.
 */
export function topDownPose(
  bounds: Bounds3,
  aspect: number,
): { position: Vec3; target: Vec3; viewWidth: number } {
  const target = center(bounds)
  const width = bounds.max[0] - bounds.min[0]
  const depth = bounds.max[2] - bounds.min[2]
  return {
    position: [target[0], bounds.max[1] + 50, target[2] + 1e-3],
    target,
    viewWidth: Math.max(width, depth * Math.max(aspect, 0.1), 1) * MARGIN,
  }
}
