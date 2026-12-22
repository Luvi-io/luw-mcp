// Vendored from Luw Studio (emiralp/luwstudio2 abe934a3e, apps/editor/luw/chat/v2/shots-animate.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// The assistant's `animate` step (./shots.ts): what its keyframes are to the model and how they are
// read into a track's keys, every refusal included. Pure (the scene's nodes in), so luw-mcp runs
// the same rules on its servers (its scripts/vendor-shots.mjs copies this file).

import type { AnyNode } from '@pascal-app/core'
import { AgentRefusal } from '@pascal-app/core/agent-tools'
import type { ActorNode } from './actor-definition.js'
import { BODIES, bodyFor, type ReadyPose, withReadyPose } from './bodies.js'
import { EASES, type Ease } from './channels.js'
import { ACTOR_KIND } from './kind.js'
import type { Vec3 } from './path.js'
import type { Pose } from './rig.js'
import { clipsOf } from './rig/starter.js'
import { type Clip, type Held, PARTS_OF, type TrackKey } from './track-definition.js'
import { bodyName, READY_POSES, STOCK_MOVES } from './shots-cast.js'

type Nodes = Readonly<Record<string, AnyNode>>

function refuse(code: string, message: string): never {
  throw new AgentRefusal(code, message)
}

/** The ready poses by body, for a keyframe's readyPose: the whole ones, and those that go over the pose before. */
const READY_POSE_LINES = (['humanoid', 'quadruped'] as const)
  .map((kind) => {
    const poses = BODIES[kind].skeleton.poses
    const ids = (whole: boolean) =>
      poses
        .filter((p) => !!p.whole === whole)
        .map((p) => p.id)
        .join(', ')
    return `${bodyName(kind)}: whole ${ids(true)}; over the pose before ${ids(false)}`
  })
  .join('. ')

/** The mannequins' ready moves by body, for a keyframe's clip: id, what it is, its length. */
const STOCK_MOVE_LINES = Object.entries(STOCK_MOVES)
  .map(
    ([body, moves]) =>
      `${body}: ${moves.map((m) => `${m.id} ${m.name} (${m.seconds} s)`).join(', ')}`,
  )
  .join('. ')

export const vec3 = (value: unknown): Vec3 | null =>
  Array.isArray(value) &&
  value.length === 3 &&
  value.every((n) => typeof n === 'number' && Number.isFinite(n))
    ? (value as Vec3)
    : null

const DEG = Math.PI / 180

/** A pose as the model gives it: joints, each with its moves in degrees. */
function readPose(value: unknown, at: string): Pose {
  const ok =
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value).every(
      (moves) =>
        !!moves &&
        typeof moves === 'object' &&
        !Array.isArray(moves) &&
        Object.values(moves).every((n) => typeof n === 'number' && Number.isFinite(n)),
    )
  if (!ok) refuse('bad_keyframes', `${at}.pose is { joint: { move: degrees } }.`)
  return value as Pose
}

/** A keyframe's move of an actor: one it plays, from a second into it, looping or not; null ends one. */
function readClip(value: unknown, actor: ActorNode, at: string): Clip | null {
  if (value === null) return null
  const ids = clipsOf(actor).map((c) => c.id)
  const c = (value ?? {}) as Record<string, unknown>
  if (typeof value !== 'object' || Array.isArray(value) || !ids.includes(c.id as string))
    refuse('bad_keyframes', `${at}.clip.id is one of this actor's moves: ${ids.join(', ')}.`)
  const offset = c.offset
  if (
    offset !== undefined &&
    (typeof offset !== 'number' || !Number.isFinite(offset) || offset < 0 || offset > 120)
  )
    refuse('bad_keyframes', `${at}.clip.offset is seconds into the move, 0 to 120.`)
  if (c.loop !== undefined && typeof c.loop !== 'boolean')
    refuse('bad_keyframes', `${at}.clip.loop is true or false.`)
  return {
    id: c.id as string,
    ...(offset !== undefined ? { offset: offset as number } : {}),
    ...(c.loop !== undefined ? { loop: c.loop as boolean } : {}),
  }
}

/** A scene piece in an actor's hand from this keyframe on, or (null) let go. */
function readHeld(value: unknown, at: string, nodes: Nodes): Held | null {
  if (value === null) return null
  const h = (value ?? {}) as Record<string, unknown>
  const by = nodes[h.by as string]
  if ((by?.type as string) !== ACTOR_KIND)
    refuse('bad_keyframes', `${at}.held.by is the id of the actor (luwai:actor) holding it.`)
  const { body } = by as unknown as ActorNode
  const parts: readonly string[] = PARTS_OF[bodyFor(body).rig]
  if (!parts.includes(h.part as string))
    refuse(
      'bad_keyframes',
      `${at}.held.part is one of ${parts.join(', ')} for this ${bodyName(body)} actor.`,
    )
  if (h.side !== undefined && h.side !== 'above' && h.side !== 'below')
    refuse('bad_keyframes', `${at}.held.side is above or below; left out, the part's own side.`)
  for (const flag of ['upright', 'touch'] as const)
    if (h[flag] !== undefined && typeof h[flag] !== 'boolean')
      refuse('bad_keyframes', `${at}.held.${flag} is true or false.`)
  const offset = h.offset === undefined ? undefined : vec3(h.offset)
  if (offset === null) refuse('bad_keyframes', `${at}.held.offset is [x, y, z] metres.`)
  return {
    by: h.by as string,
    part: h.part as Held['part'],
    side: h.side,
    // Level unless told otherwise, as a dot pressed in the view.
    upright: h.upright !== false,
    touch: h.touch as boolean | undefined,
    offset,
  }
}

/** Refuses a place given to a piece while a hand has it: the hand says where it is. */
function refusePlacesInHand(keys: readonly TrackKey[]): void {
  let since: number | null = null
  for (const { t, held, position, ease } of keys) {
    if (held) since = t
    else if (held === null) since = null
    if (position && since !== null)
      refuse(
        'bad_keyframes',
        `At ${t} s the piece is in a hand (held since ${since} s), which says where it is: leave position out there, or let it go first (held: null).`,
      )
    // Only touched, thrown or bounced: it is on its own again.
    if (held && (held.touch || ease === 'arc' || ease === 'bounce')) since = null
  }
}

/**
 * The model's keyframes as a track's keys: action seconds, metres, radians from degrees (as given,
 * unwrapped). `actor` null: a scene piece, which only moves and turns; `nodes`: the scene, for who holds it. A ready pose goes over the
 * keyframe's own pose, else the pose the keyframes before it give, else how the actor stands.
 */
export function readKeyframes(value: unknown, actor: ActorNode | null, nodes: Nodes): TrackKey[] {
  if (!Array.isArray(value) || value.length > 200)
    refuse(
      'bad_keyframes',
      'keyframes is a list of at most 200 keyframes ([] removes the animation).',
    )
  const poses = actor ? bodyFor(actor.body).skeleton.poses : []
  const read = value.map((raw, i) => {
    const k = (raw ?? {}) as Record<string, unknown>
    const at = `keyframes[${i}]`
    const t = k.seconds
    if (typeof t !== 'number' || !Number.isFinite(t) || t < 0 || t > 3600)
      refuse('bad_keyframes', `${at}.seconds is a second of the film's action, 0 to 3600.`)
    const position = k.position === undefined ? undefined : vec3(k.position)
    const turned = k.rotationDeg === undefined ? undefined : vec3(k.rotationDeg)
    if (position === null || turned === null)
      refuse('bad_keyframes', `${at}: position and rotationDeg are each [x, y, z].`)
    if (!actor && (k.pose !== undefined || k.readyPose !== undefined || k.clip !== undefined))
      refuse(
        'bad_keyframes',
        `${at}: a scene piece only moves and turns; a pose or a move needs an actor with joints (a mannequin, or a character with a skeleton, made in Luw Studio: Shots, Make a character).`,
      )
    if (actor && k.held !== undefined)
      refuse(
        'bad_keyframes',
        `${at}: held goes on the keyframes of the piece that is held (animate that piece, with held.by this actor).`,
      )
    const held = k.held === undefined ? undefined : readHeld(k.held, at, nodes)
    const pose = k.pose === undefined ? undefined : readPose(k.pose, at)
    let ready: ReadyPose | undefined
    if (k.readyPose !== undefined) {
      ready = poses.find((p) => p.id === k.readyPose)
      if (!ready)
        refuse(
          'bad_keyframes',
          `${at}.readyPose is one of ${poses.map((p) => p.id).join(', ')} for this ${bodyName(actor?.body)} actor.`,
        )
    }
    let clip: Clip | null | undefined
    if (k.clip !== undefined && actor) clip = readClip(k.clip, actor, at)
    if (k.ease !== undefined && !EASES.includes(k.ease as Ease))
      refuse('bad_keyframes', `${at}.ease is one of ${EASES.join(', ')}.`)
    for (const flag of ['facing', 'walking'] as const) {
      if (k[flag] !== undefined && typeof k[flag] !== 'boolean')
        refuse('bad_keyframes', `${at}.${flag} is true or false.`)
      if (k[flag] === true && !position)
        refuse(
          'bad_keyframes',
          `${at}.${flag} goes on a keyframe with a position: it is how the way from that place to the next goes.`,
        )
    }
    if (!actor && k.walking === true)
      refuse(
        'bad_keyframes',
        `${at}.walking: a scene piece has no legs to walk; facing turns it the way it goes.`,
      )
    if (!position && !turned && !pose && !ready && clip === undefined && held === undefined)
      refuse('bad_keyframes', `${at} needs position, rotationDeg, pose, readyPose, clip or held.`)
    const ease = k.ease as Ease | undefined
    return { t, position, turned, pose, ready, clip, held, ease, face: k.facing, walk: k.walking }
  })
  let before: Pose = (actor?.pose ?? {}) as Pose
  const keys = read
    .sort((a, b) => a.t - b.t)
    .map(({ t, position, turned, pose: own, ready, clip, held, ease, face, walk }) => {
      const pose = ready ? withReadyPose(own ?? before, ready) : own
      if (pose) before = pose
      return {
        t,
        ...(position ? { position } : {}),
        ...(turned ? { rotation: turned.map((d) => d * DEG) as Vec3 } : {}),
        ...(pose ? { pose } : {}),
        ...(clip !== undefined ? { clip } : {}),
        ...(held !== undefined ? { held } : {}),
        ...(ease !== undefined ? { ease } : {}),
        ...(face === true ? { face } : {}),
        ...(walk === true ? { walk } : {}),
      }
    })
  refusePlacesInHand(keys)
  return keys
}

const KEYFRAME_SCHEMA = {
  type: 'object',
  properties: {
    seconds: {
      type: 'number',
      description: "The second of the film's action (list_shots gives each shot's action seconds).",
    },
    position: {
      type: 'array',
      items: { type: 'number' },
      description:
        "[x, y, z] metres: a mannequin's or a skeleton's feet in world metres, y up; a scene piece's own position, in the frame its position field uses.",
    },
    rotationDeg: {
      type: 'array',
      items: { type: 'number' },
      description:
        "[x, y, z] degrees as its own rotation (a mannequin's or a skeleton's y turns it, 0 facing +Z, 90 facing +X); written as given, so 720 is two whole turns.",
    },
    pose: {
      type: 'object',
      description:
        "A mannequin or an actor with a skeleton: joint moves in degrees, as the actor's pose (luwai:actor); a joint left out is 0.",
    },
    readyPose: {
      type: 'string',
      enum: [...new Set(Object.values(READY_POSES).flat())],
      description: `A mannequin or an actor with a skeleton: a ready pose by id, in place of joint moves (${READY_POSE_LINES}). A whole one is the actor's whole pose; the others (an arm, the head, the tail) go over this keyframe's pose, else the pose the keyframes before it give, else how it stands.`,
    },
    clip: {
      anyOf: [
        {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              description: `One of the actor's moves. Every mannequin plays its body's: ${STOCK_MOVE_LINES}. An actor with a skeleton plays those listed with it.`,
            },
            offset: {
              type: 'number',
              description: 'Seconds into the move it starts at; 0 by default.',
            },
            loop: {
              type: 'boolean',
              description:
                "true repeats it until the next clip keyframe, false plays it once and the pose comes back; the move's own by default.",
            },
          },
          required: ['id'],
          additionalProperties: false,
        },
        { type: 'null' },
      ],
      description:
        'A mannequin or an actor with a skeleton: one of its ready moves played from this second (a dance, a kick, sitting), shown in place of its pose keyframes, which go on underneath; null ends a move here. To walk between two places it needs no clip: walking plays the walking move in step.',
    },
    held: {
      anyOf: [
        {
          type: 'object',
          properties: {
            by: { type: 'string', description: 'The actor (luwai:actor id) holding it.' },
            part: {
              type: 'string',
              enum: [...PARTS_OF.human, ...PARTS_OF.quadruped],
              description: `A humanoid's ${PARTS_OF.human.join(', ')}; a four-legged one's ${PARTS_OF.quadruped.join(', ')}.`,
            },
            side: {
              type: 'string',
              enum: ['above', 'below'],
              description:
                "Where on the part it touches: above or below it (a ball dribbled is below the hand, one on the foot above it). Left out, the part's own side: the palm, the toes, the top of the head, the muzzle.",
            },
            upright: {
              type: 'boolean',
              description:
                'true (default) keeps it level as the hand turns, turning only with the actor: a cup, a plate, a ball. false turns it with the hand: a bat, a sword, a phone.',
            },
            touch: {
              type: 'boolean',
              description:
                'true: it only touches the part at this second and goes on to the next keyframe (a ball kicked along the floor). A keyframe with ease arc or bounce leaves the hand so by itself.',
            },
            offset: {
              type: 'array',
              items: { type: 'number' },
              description: '[x, y, z] metres moved off where it touches; rarely needed.',
            },
          },
          required: ['by', 'part'],
          additionalProperties: false,
        },
        { type: 'null' },
      ],
      description:
        "A scene piece only: from this second on an actor's hand (foot, head, mouth) holds it. It touches that part and goes with it through the actor's walks, poses and moves, so give no position while it is held and never copy the hand's path into keyframes. Until then it stays where the keyframe before has it. null lets it go, where it is then, or at this keyframe's position (a table top). A ball dribbled: a keyframe per touch, each with held (side below) and ease bounce; thrown and caught: held with ease arc, then held by the one who catches it.",
    },
    ease: {
      type: 'string',
      enum: [...EASES],
      description:
        'How it goes on to the next keyframe: smooth (default, through middle keyframes without stopping), linear (one speed), in (speeds up), out (slows down), step (holds, then jumps); for a scene piece also arc (through the air under gravity, as if thrown) and bounce (down to the floor and up to the next place).',
    },
    facing: {
      type: 'boolean',
      description:
        'On a keyframe with a position: on the way from this place to the next it turns to face the way it goes, easing in and out at the ends, and is back at its keyed rotation where it stops (key rotationDeg there to choose which way it then faces). Off by default: keyframes alone never turn it.',
    },
    walking: {
      type: 'boolean',
      description:
        'A mannequin or an actor with a skeleton, on a keyframe with a position: its legs stride on the way from this place to the next, in step with the distance. Off by default: keyframes alone never stride.',
    },
  },
  required: ['seconds'],
  additionalProperties: false,
} as const

/** The step's words and inputs. */
export const ANIMATE = {
  description:
    "Animates an actor over the film's action, free: its keyframes, all replaced. Whatever moves in the film is an actor: a mannequin, an actor with a skeleton (both luwai:actor) or a scene piece (furniture, any other piece, a 3D Gen model) animated in place. Each keyframe is a second of the action with any of position, rotationDeg, pose or readyPose, clip, held, ease, facing and walking. A scene piece moves and turns, and is carried, dribbled or thrown by an actor (held, on the piece's own keyframes); a mannequin and an actor with a skeleton also take poses and play ready moves (clip). Position, rotation and pose each move on their own between the keyframes that hold them and hold before the first and after the last; between two places it goes along a smooth path. Keyframes alone only move and turn it: it faces the way it goes (facing) and strides (walking, not a scene piece) only on the ways whose starting keyframe says so. The film's time is the action's unless a shot films earlier action again (startsAt). An empty list removes its animation; it can be undone.",
  parameters: {
    type: 'object',
    properties: {
      targetId: {
        type: 'string',
        description: 'The actor: a luwai:actor id, or the node id of a scene piece.',
      },
      keyframes: {
        type: 'array',
        items: KEYFRAME_SCHEMA,
        description: 'All its keyframes, replacing the ones it has; [] removes its animation.',
      },
    },
    required: ['targetId', 'keyframes'],
    additionalProperties: false,
  },
} as const
