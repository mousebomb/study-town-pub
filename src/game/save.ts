import type { FurniturePlacement, PetState, RoomState, SaveData } from './types'
import { DEFAULT_OWNED } from './items'
import { BOARD_SIZE } from './board'
import { ROOM_COLS, ROOM_ROWS } from './room'

export const SAVE_KEY = 'studyTown.save.v1'

export function defaultSave(): SaveData {
  const now = Date.now()
  return {
    version: 1,
    player: { name: '小玩家', coins: 0, exp: 0, level: 1 },
    board: { position: 0, laps: 0 },
    wardrobe: { owned: [...DEFAULT_OWNED], equipped: { outfit: 'outfit-school' } },
    quiz: { stats: {}, wrongBook: [] },
    flags: { seenIntro: false, achievements: [] },
    meta: { createdAt: now, updatedAt: now },
  }
}

/**
 * 把外部数据补成完整存档。
 * 缺字段一律填默认值，多余字段忽略——旧存档、手改过的存档都能吃下。
 */
function sanitize(raw: unknown): SaveData {
  const base = defaultSave()
  if (!raw || typeof raw !== 'object') return base
  const d = raw as Partial<SaveData>

  const player = { ...base.player, ...(d.player ?? {}) }
  const board = { ...base.board, ...(d.board ?? {}) }
  const wardrobe = {
    owned: Array.isArray(d.wardrobe?.owned) ? [...new Set(d.wardrobe!.owned)] : base.wardrobe.owned,
    equipped: { ...(d.wardrobe?.equipped ?? base.wardrobe.equipped) },
  }
  const quiz = {
    stats: (d.quiz?.stats && typeof d.quiz.stats === 'object' ? d.quiz.stats : {}) as SaveData['quiz']['stats'],
    wrongBook: Array.isArray(d.quiz?.wrongBook) ? d.quiz!.wrongBook.slice(-60) : [],
  }

  return {
    version: 1,
    player: {
      name: typeof player.name === 'string' ? player.name : base.player.name,
      coins: num(player.coins, 0),
      exp: num(player.exp, 0),
      level: Math.max(1, num(player.level, 1)),
    },
    board: {
      // 手改过的小数/越界位置收敛回 0~19，否则小人会被送到棋盘外面
      position: ((Math.trunc(num(board.position, 0)) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE,
      laps: Math.max(0, Math.trunc(num(board.laps, 0))),
    },
    wardrobe,
    quiz,
    pet: sanitizePet(d.pet, Date.now()),
    room: sanitizeRoom(d.room),
    flags: { ...base.flags, ...(d.flags ?? {}) },
    meta: { ...base.meta, ...(d.meta ?? {}) },
  }
}

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

/** 0~100 的状态值，越界或非数字一律拉回范围 */
function stat(v: unknown, fallback: number): number {
  return Math.max(0, Math.min(100, Math.round(num(v, fallback))))
}

/**
 * 宠物状态校验。
 * 缺字段会让 tickPet 算出 NaN 并扩散到状态条，缺 owned 数组会直接在 includes 处抛错白屏，
 * 所以这里必须逐字段补齐；species 坏了就整只作废，等于回到「还没领养」。
 */
function sanitizePet(raw: unknown, now: number): PetState | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const p = raw as Partial<PetState>
  if (p.species !== 'cat' && p.species !== 'dog') return undefined
  const species = p.species
  const name = typeof p.name === 'string' && p.name.trim() ? p.name : species === 'cat' ? '咪咪' : '豆豆'
  return {
    species,
    name,
    hunger: stat(p.hunger, 80),
    mood: stat(p.mood, 80),
    intimacy: stat(p.intimacy, 20),
    owned: Array.isArray(p.owned) ? p.owned.filter((id): id is string => typeof id === 'string') : [],
    equipped: {
      outfit: typeof p.equipped?.outfit === 'string' ? p.equipped.outfit : undefined,
      accessory: typeof p.equipped?.accessory === 'string' ? p.equipped.accessory : undefined,
    },
    // 时间戳丢了用当前时间补，绝不能用 0——那会一次性结算 72 小时衰减，宠物直接归零
    lastFedAt: num(p.lastFedAt, now),
    lastTickAt: num(p.lastTickAt, now),
  }
}

/** 房间校验：越界/重复摆放的家具丢回仓库，摆出来的也算已拥有 */
function sanitizeRoom(raw: unknown): RoomState | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Partial<RoomState>
  const owned = Array.isArray(r.owned) ? r.owned.filter((id): id is string => typeof id === 'string') : []
  const layout: FurniturePlacement[] = []
  for (const p of Array.isArray(r.layout) ? r.layout : []) {
    if (!p || typeof p.itemId !== 'string') continue
    // 坐标必须取整：小数会拼出 "2.7 / span 2" 这种非法 grid-column，家具会渲染到错位置
    const x = Math.trunc(num(p.x, -1))
    const y = Math.trunc(num(p.y, -1))
    if (x < 0 || y < 0 || x >= ROOM_COLS || y >= ROOM_ROWS) continue
    if (layout.some((q) => q.itemId === p.itemId)) continue
    layout.push({ itemId: p.itemId, x, y })
  }
  // 只摆在 layout 里、却不在 owned 里的家具，收起来后会凭空消失，这里补齐
  for (const p of layout) {
    if (!owned.includes(p.itemId)) owned.push(p.itemId)
  }
  return owned.length > 0 || layout.length > 0 ? { owned, layout } : undefined
}

/** 读存档。没有或损坏都返回新存档，不抛异常。 */
export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (!raw) return defaultSave()
    return sanitize(JSON.parse(raw))
  } catch {
    // 存档损坏就当新开一局，总比白屏强
    return defaultSave()
  }
}

export function saveSave(data: SaveData): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...data, meta: { ...data.meta, updatedAt: Date.now() } }))
  } catch {
    // 存储满了或被禁用时不打断游戏
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY)
  } catch {
    // 忽略
  }
}

/** 导出成 JSON 文件，文件名带日期方便区分 */
export function exportSave(data: SaveData): void {
  const stamp = new Date().toISOString().slice(0, 10)
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `study-town-${stamp}.json`
  a.click()
  URL.revokeObjectURL(url)
}

/** 导入存档。解析失败抛错，由调用方提示用户。 */
export async function importSave(file: File): Promise<SaveData> {
  const text = await file.text()
  const parsed = JSON.parse(text) as unknown
  if (!parsed || typeof parsed !== 'object' || !('player' in parsed)) {
    throw new Error('这不是知识小镇的存档文件')
  }
  return sanitize(parsed)
}
