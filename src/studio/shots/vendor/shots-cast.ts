// Vendored from Luw Studio (emiralp/luwstudio2 abe934a3e, apps/editor/luw/chat/v2/shots-cast.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// The film's actors (Luw Shots) as the assistant reads them, in the snapshot and in `shots` action
// "list" (2026-12-15): whatever moves in the film is an actor. A mannequin and one with a skeleton
// (`luwai:actor`, a rigged `model` on the second) move, turn, take poses and play ready moves; a
// scene piece animated in place moves and turns, and can be in an actor's hand. The stock moves every mannequin has are told
// once (STOCK_MOVES), an actor's own with it. Pure: the scene's nodes in, so the snapshot reads it
// without loading Shots' working parts.

import type { AnyNode } from '@pascal-app/core'
const isGeneratedModel = (node: AnyNode) =>
  node.type === 'item' && /^custom-ai-/.test(node.asset.id) && node.asset.src.startsWith('https://')
import type { ActorNode, RigClip } from './actor-definition.js'
import { BODIES, type BodyKind } from './bodies.js'
import { actionStarts, filmShots, makeFilm, type ShotLike } from './film.js'
import { ACTOR_KIND, SHOT_KIND, TRACK_KIND } from './kind.js'
import { STOCK, starterMove } from './rig/starter.js'

type Nodes = Readonly<Record<string, AnyNode>>

/** A body as the model names it: `quadruped` is "four-legged" in every text it reads. */
export type BodyName = 'humanoid' | 'four-legged'
export const bodyName = (body: string | undefined): BodyName =>
  body === 'quadruped' ? 'four-legged' : 'humanoid'
export const bodyKind = (name: BodyName): BodyKind =>
  name === 'four-legged' ? 'quadruped' : 'humanoid'

/** The ready poses `animate` takes by id (bodies.ts), per body. */
export const READY_POSES: Readonly<Record<BodyName, readonly string[]>> = {
  humanoid: BODIES.humanoid.skeleton.poses.map((p) => p.id),
  'four-legged': BODIES.quadruped.skeleton.poses.map((p) => p.id),
}

export type ActorMove = { id: string; name: string; seconds: number; loops: boolean }

export type CastActor = {
  id: string
  name: string
  kind: 'mannequin' | 'with skeleton' | 'scene piece'
  body?: BodyName
  /** A mannequin's or skeleton's feet, world metres. */
  at?: [number, number, number]
  /** The moves a keyframe's `clip` plays: all of a skeleton's; a mannequin's described ones, over its stock ones (STOCK_MOVES). */
  moves?: ActorMove[]
  /** A scene piece made with 3D Gen, which Make a character can make a character with arms, legs and ready moves. */
  skeletonPossible?: true
  keyframes: number
  /** The first and last keyframe's second of the film's action. */
  from?: number
  to?: number
}

const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places

/** Moves by their ids, named as the Actors tab names them. */
const named = (clips: readonly RigClip[]): ActorMove[] =>
  clips.map((clip) => ({
    id: clip.id,
    name: starterMove(clip.id)?.label ?? clip.name,
    seconds: round(clip.seconds),
    loops: clip.loop,
  }))

/** The ready moves every mannequin of a body plays (`clip`), as a 3D Gen model given a skeleton does. */
export const STOCK_MOVES: Readonly<Record<BodyName, readonly ActorMove[]>> = {
  humanoid: named(STOCK.humanoid),
  'four-legged': named(STOCK.quadruped),
}

/** An actor's own moves: a skeleton's, or those described for a mannequin (a person's only, as clipsOf). */
export function movesOf(actor: Pick<ActorNode, 'body' | 'model' | 'clips'>): ActorMove[] {
  if (actor.model) return named(actor.model.clips)
  return actor.body === 'quadruped' ? [] : named(actor.clips ?? [])
}

type TrackLike = { id: string; targetId: string; keys: { t: number }[] }

/** The one track that moves each target: its own id (`luwtrack_<targetId>`) first (shots/stage.ts). */
function tracksByTarget(nodes: Nodes): Map<string, TrackLike> {
  const tracks = Object.values(nodes)
    .filter((n) => (n.type as string) === TRACK_KIND)
    .map((n) => n as unknown as TrackLike)
    .sort((a, b) => a.id.localeCompare(b.id))
  const out = new Map<string, TrackLike>()
  for (const track of tracks)
    if (track.id === `luwtrack_${track.targetId}` || !out.has(track.targetId))
      out.set(track.targetId, track)
  return out
}

const isPiece = (node: AnyNode | undefined) =>
  node?.type === 'item' || node?.type === 'procedural-item'

/** A scene piece's own name, else its catalog name (shots/objects.ts objectName). */
function pieceName(node: AnyNode): string {
  const n = node as AnyNode & {
    name?: string
    asset?: { name?: string }
    recipe?: { name?: string }
  }
  return n.name || n.asset?.name || n.recipe?.name || 'Piece'
}

/**
 * The film's actors: every mannequin and skeleton, and each scene piece with keyframes (or held
 * by the Actors tab, `heldId`).
 */
export function castOf(nodes: Nodes, heldId?: string | null): CastActor[] {
  const tracks = tracksByTarget(nodes)
  const timing = (id: string) => {
    const times = (tracks.get(id)?.keys ?? []).map((k) => k.t)
    return times.length === 0
      ? { keyframes: 0 }
      : { keyframes: times.length, from: round(Math.min(...times)), to: round(Math.max(...times)) }
  }
  const actors: CastActor[] = Object.values(nodes)
    .filter((n) => (n.type as string) === ACTOR_KIND)
    .map((n) => {
      const actor = n as unknown as ActorNode
      const moves = movesOf(actor)
      return {
        id: actor.id,
        name: actor.name?.trim() || 'Actor',
        kind: actor.model ? ('with skeleton' as const) : ('mannequin' as const),
        body: bodyName(actor.body),
        at: actor.position.map((v) => round(v)) as [number, number, number],
        ...(actor.model || moves.length > 0 ? { moves } : {}),
        ...timing(actor.id),
      }
    })
  const pieceIds = new Set(
    [...tracks.values()].filter((t) => t.keys.length > 0).map((t) => t.targetId),
  )
  if (heldId) pieceIds.add(heldId)
  for (const id of pieceIds) {
    const node = nodes[id]
    if (!node || !isPiece(node)) continue
    actors.push({
      id,
      name: pieceName(node),
      kind: 'scene piece',
      ...(isGeneratedModel(node) ? { skeletonPossible: true as const } : {}),
      ...timing(id),
    })
  }
  return actors
}

/** The shots in the scene and how long the film they make runs, seconds. */
export function filmOf(nodes: Nodes): { shots: number; seconds: number } {
  const shots = Object.values(nodes).filter(
    (n) => (n.type as string) === SHOT_KIND,
  ) as unknown as ShotLike[]
  const film = makeFilm(filmShots(shots), actionStarts(shots))
  return { shots: shots.length, seconds: round(film.duration, 1) }
}

/** What a thing in the scene can do in the film, for the snapshot's selection line; null: nothing. */
export function shotsAbilities(node: AnyNode | undefined): string | null {
  if (!node) return null
  if ((node.type as string) === ACTOR_KIND) {
    const actor = node as unknown as ActorNode
    const moves = movesOf(actor)
      .map((m) => `${m.id} ${m.name}`)
      .join(', ')
    if (!actor.model)
      return `an actor, a mannequin: it moves, turns, takes poses (readyPose too) and plays a ${bodyName(actor.body)} mannequin's ready moves (clip)${moves ? `, and its own: ${moves}` : ''}.`
    return `an actor with a skeleton: it moves, turns, takes poses and plays its moves (clip): ${moves}.`
  }
  if (!isPiece(node)) return null
  return isGeneratedModel(node)
    ? 'it moves and turns as it is, and an actor can hold it (held). Make a character (paid) makes it an actor with arms, legs and ready moves.'
    : 'it moves and turns, and an actor can hold it (held).'
}
