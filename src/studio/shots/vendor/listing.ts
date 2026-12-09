// Vendored from Luw Studio (emiralp/luwstudio2 21008cade, apps/editor/luw/share/listing.ts) by scripts/vendor-shots.mjs.
// Do not edit: run the script again.
// What the Listing viewer (viewers.ts) lists beside the model: each floor with
// its rooms and their areas, read from the scene alone, the way a sales or
// rental listing reads (biggest room first on its floor). A room's area is its
// outline's, as the viewer's own room names and floor list show it, so the
// numbers beside the model and on it agree. Pure.

import { type AnyNode, area, findLevelAncestorId, getLevelDisplayName } from '@pascal-app/core'

type Nodes = Readonly<Record<string, AnyNode>>

export type ListingRoom = { id: string; name: string; area: number }
export type ListingFloor = {
  id: string
  name: string
  level: number
  area: number
  rooms: ListingRoom[]
}

const finite = (value: number) => (Number.isFinite(value) && value > 0 ? value : 0)

/** The floors that hold rooms, lowest first, each with its rooms by size, and their total. */
export function listingFloors(nodes: Nodes): ListingFloor[] {
  const floors = new Map<string, ListingFloor>()
  for (const node of Object.values(nodes)) {
    if (node.type !== 'zone') continue
    const levelId = findLevelAncestorId(node.id as never, nodes as never)
    const level = levelId ? nodes[levelId] : undefined
    if (level?.type !== 'level') continue
    let size = 0
    try {
      size = finite(area([{ outer: node.polygon, holes: node.holes ?? [] }]))
    } catch {
      // A room whose outline can't be measured is listed without its area.
    }
    let floor = floors.get(level.id)
    if (!floor) {
      floor = {
        id: level.id,
        name: getLevelDisplayName({ name: level.name, level: level.level ?? 0 }),
        level: level.level ?? 0,
        area: 0,
        rooms: [],
      }
      floors.set(level.id, floor)
    }
    floor.rooms.push({ id: node.id, name: node.name?.trim() || 'Room', area: size })
    floor.area += size
  }
  const out = [...floors.values()].sort((a, b) => a.level - b.level)
  for (const floor of out)
    floor.rooms.sort((a, b) => b.area - a.area || a.name.localeCompare(b.name))
  return out
}

/** Every room's floor area together, square metres. */
export const totalArea = (floors: readonly ListingFloor[]) =>
  floors.reduce((sum, floor) => sum + floor.area, 0)
