import type { FurniturePlacement, RoomState } from './types'
import { getItem } from './items'

export const ROOM_COLS = 8
export const ROOM_ROWS = 8

/**
 * 家具的占格尺寸。
 * 优先用等角信息（iso.w / iso.d），没有就退回旧的 w / h 方块，再没有按 1×1。
 * rot 为 1 时宽深互换。
 */
export function placementSize(itemId: string, rot: number = 0): { w: number; h: number } {
  const item = getItem(itemId)
  const w = item?.iso?.w ?? item?.w ?? 1
  const h = item?.iso?.d ?? item?.h ?? 1
  return rot === 1 ? { w: h, h: w } : { w, h }
}

/**
 * 该家具是否占用地面空间（参与碰撞）。
 * floor 层是地毯这类平铺件，谁都能压在上面；wall 层挂在墙上，本来就不走路面。
 * 两者都不算障碍。
 */
export function blocksSpace(itemId: string): boolean {
  return (getItem(itemId)?.iso?.layer ?? 'object') === 'object'
}

/** 墙面件：挂在墙上、不占地面格子 */
export function isWallItem(itemId: string): boolean {
  return getItem(itemId)?.iso?.layer === 'wall'
}

/** 墙面件沿墙占几格，默认 1 */
export function wallSpan(itemId: string): number {
  return Math.max(1, getItem(itemId)?.iso?.wallW ?? 1)
}

/** 一面墙有多长（格） */
export function wallLength(wall: 'back' | 'side'): number {
  return wall === 'back' ? ROOM_COLS : ROOM_ROWS
}

/** 判断墙面件能否挂在 wall 墙的 start 位置：不出墙、不与同墙的其它挂件重叠 */
export function canPlaceOnWall(room: RoomState, itemId: string, wall: 'back' | 'side', start: number): boolean {
  if (!isWallItem(itemId)) return false
  const span = wallSpan(itemId)
  if (!Number.isInteger(start) || start < 0 || start + span > wallLength(wall)) return false

  for (const p of room.layout) {
    // 挪自己时跳过旧位置；换墙当然也不冲突
    if (p.itemId === itemId || p.wall !== wall) continue
    const other = wallSpan(p.itemId)
    if (start < p.x + other && p.x < start + span) return false
  }
  return true
}

/** 找第一段空墙，用于买到墙面件后自动挂上去。先后墙再侧墙 */
export function firstFreeWallSpot(room: RoomState, itemId: string): FurniturePlacement | null {
  for (const wall of ['back', 'side'] as const) {
    for (let start = 0; start + wallSpan(itemId) <= wallLength(wall); start++) {
      if (canPlaceOnWall(room, itemId, wall, start)) return { itemId, x: start, y: 0, wall }
    }
  }
  return null
}

/** 判断家具能否放在 (x, y)：不越界、不与已有家具重叠。rot 为 1 时宽深互换 */
export function canPlace(room: RoomState, itemId: string, x: number, y: number, rot: number = 0): boolean {
  if (!getItem(itemId)) return false
  // 墙面件走 canPlaceOnWall，不能放在地面上
  if (isWallItem(itemId)) return false
  const { w, h } = placementSize(itemId, rot)
  if (x < 0 || y < 0 || x + w > ROOM_COLS || y + h > ROOM_ROWS) return false

  // 平铺件不挡路，也轮不到别人挡它：只看边界
  if (!blocksSpace(itemId)) return true

  for (const p of room.layout) {
    // 同一件家具挪位置时，跳过它自己的旧足迹
    if (p.itemId === itemId) continue
    // 地毯这类不占位的跳过
    if (!blocksSpace(p.itemId)) continue
    const other = placementSize(p.itemId, p.rot ?? 0)
    const overlap = x < p.x + other.w && p.x < x + w && y < p.y + other.h && p.y < y + h
    if (overlap) return false
  }
  return true
}

/** 找第一个空位，用于购买后自动摆放。按行优先扫全图，默认不旋转 */
export function firstFreeSpot(room: RoomState, itemId: string): FurniturePlacement | null {
  for (let y = 0; y < ROOM_ROWS; y++) {
    for (let x = 0; x < ROOM_COLS; x++) {
      if (canPlace(room, itemId, x, y)) return { itemId, x, y }
    }
  }
  return null
}
