import type { FurniturePlacement, RoomState } from './types'
import { getItem } from './items'

export const ROOM_COLS = 5
export const ROOM_ROWS = 4

/** 判断家具能否放在 (x, y)：不越界、不与已有家具重叠 */
export function canPlace(room: RoomState, itemId: string, x: number, y: number): boolean {
  const item = getItem(itemId)
  if (!item) return false
  const w = item.w ?? 1
  const h = item.h ?? 1
  if (x < 0 || y < 0 || x + w > ROOM_COLS || y + h > ROOM_ROWS) return false

  for (const p of room.layout) {
    if (p.itemId === itemId) continue
    const other = getItem(p.itemId)
    if (!other) continue
    const ow = other.w ?? 1
    const oh = other.h ?? 1
    const overlap = x < p.x + ow && p.x < x + w && y < p.y + oh && p.y < y + h
    if (overlap) return false
  }
  return true
}

/** 找第一个空位，用于购买后自动摆放 */
export function firstFreeSpot(room: RoomState, itemId: string): FurniturePlacement | null {
  for (let y = 0; y < ROOM_ROWS; y++) {
    for (let x = 0; x < ROOM_COLS; x++) {
      if (canPlace(room, itemId, x, y)) return { itemId, x, y }
    }
  }
  return null
}
