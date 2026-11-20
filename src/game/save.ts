import type { FurniturePlacement, PetState, RoomState, SaveData } from './types'
import { DEFAULT_FLOOR, DEFAULT_OWNED, DEFAULT_WALLPAPER, ITEMS, getItem } from './items'
import { BOARD_SIZE } from './board'
import { ROOM_COLS, ROOM_ROWS, blocksSpace, canPlaceOnWall, isWallItem, placementSize } from './room'

/** 目录里所有商品 id；校验存档时按集合查，免得每件家具线性扫一遍 ITEMS */
const ITEM_IDS = new Set(ITEMS.map((it) => it.id))

export const SAVE_KEY = 'studyTown.save.v1'

export function defaultSave(): SaveData {
  const now = Date.now()
  return {
    version: 1,
    player: { name: '小玩家', coins: 0, exp: 0, level: 1 },
    board: { position: 0, laps: 0 },
    wardrobe: { owned: [...DEFAULT_OWNED], equipped: { outfit: 'outfit-school' } },
    quiz: { stats: {}, wrongBook: [] },
    // 开局送四件最基础的家具：床、书桌、椅子、书架，摆成一个能看的角落。
    // 剩下的沙发、圆桌、绿植、落地灯要去家具店买，房间才有成长感。
    room: {
      owned: [
        'furn-bed', 'furn-desk', 'furn-chair', 'furn-bookcase', 'decor-rug-rose', 'decor-plush-unicorn', 'decor-tent', 'decor-rug-rose-blue', 'decor-plush-bunny-blue', 'decor-tent-blue', 'trinket-crown', 'trinket-guitar',
        'furn-wall-window', 'furn-wall-art', 'furn-wall-lamp',
        DEFAULT_FLOOR, DEFAULT_WALLPAPER,
      ],
      // 坐标按 8×8 格、一格 0.6 米算，贴着两面后墙摆，中间留空给孩子自己折腾
      layout: [
        { itemId: 'furn-bed', x: 0, y: 0, rot: 0 },
        { itemId: 'furn-desk', x: 2, y: 0, rot: 0 },
        { itemId: 'furn-chair', x: 3, y: 1, rot: 0 },
        { itemId: 'furn-bookcase', x: 5, y: 0, rot: 0 },
        { itemId: 'decor-rug-rose-blue', x: 1, y: 3, rot: 0 },
        { itemId: 'decor-plush-bunny-blue', x: 5, y: 6, rot: 0 },
        { itemId: 'decor-tent-blue', x: 5, y: 4, rot: 0 },
        { itemId: 'decor-plush-unicorn', x: 1, y: 6, rot: 0 },
        { itemId: 'decor-tent', x: 5, y: 5, rot: 0 },
        { itemId: 'trinket-crown', x: 6, y: 6, rot: 0 },
        { itemId: 'trinket-guitar', x: 1, y: 4, rot: 0 },
        { itemId: 'furn-wall-window', x: 1, y: 0, rot: 0, wall: 'back' },
        { itemId: 'furn-wall-art', x: 5, y: 0, rot: 0, wall: 'back' },
        { itemId: 'furn-wall-lamp', x: 3, y: 0, rot: 0, wall: 'side' },
      ],
      floor: DEFAULT_FLOOR,
      wallpaper: DEFAULT_WALLPAPER,
    },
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

/**
 * 房间校验。
 * owned 只留目录里真有的 id；layout 逐项查「已拥有 / 坐标是 8×8 内的整数 / 不越界 / 不重叠」，
 * 不合格的整项丢弃，免得渲染层拿到越界坐标或叠在一起的两件家具。
 * 老存档的 layout 只有 itemId/x/y，缺 rot 视为 0 原样吃下。
 */
function sanitizeRoom(raw: unknown): RoomState | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Partial<RoomState>
  const owned: string[] = []
  for (const id of Array.isArray(r.owned) ? r.owned : []) {
    if (typeof id !== 'string' || !ITEM_IDS.has(id) || owned.includes(id)) continue
    owned.push(id)
  }

  const layout: FurniturePlacement[] = []
  for (const p of Array.isArray(r.layout) ? r.layout : []) {
    if (!p || typeof p.itemId !== 'string' || !ITEM_IDS.has(p.itemId)) continue
    // 没买过的不可能摆出来；同一件家具也只保留第一次出现的摆位
    if (!owned.includes(p.itemId) || layout.some((q) => q.itemId === p.itemId)) continue
    // 材质不是摆放物，混进 layout 的直接丢掉
    if (getItem(p.itemId)?.surface) continue

    // 墙面件走另一套判定：位置是沿墙起点，同一面墙上不能重叠
    if (isWallItem(p.itemId)) {
      if (p.wall !== 'back' && p.wall !== 'side') continue
      const wall = p.wall
      const start = Math.trunc(num(p.x, -1))
      if (!canPlaceOnWall({ owned, layout }, p.itemId, wall, start)) continue
      const maxRot = getItem(p.itemId)?.iso?.quad ? 3 : 1
      const rot = Number.isInteger(p.rot) ? Math.min(maxRot, Math.max(0, p.rot as number)) : 0
      layout.push({ itemId: p.itemId, x: start, y: 0, rot, wall })
      continue
    }

    // 坐标必须取整：小数会拼出非法格位，家具会渲染到错位置
    const x = Math.trunc(num(p.x, -1))
    const y = Math.trunc(num(p.y, -1))
    if (x < 0 || y < 0 || x >= ROOM_COLS || y >= ROOM_ROWS) continue
    const maxRot = getItem(p.itemId)?.iso?.quad ? 3 : 1
    const rot = Number.isInteger(p.rot) ? Math.min(maxRot, Math.max(0, p.rot as number)) : 0
    const { w, h } = placementSize(p.itemId, rot)
    if (x + w > ROOM_COLS || y + h > ROOM_ROWS) continue
    // 与前面已接受的项叠在一起就丢掉，宁可少摆一件也不让画面穿模。
    // 地毯这类平铺件不参与判断：它自己可以压在任何东西上，别人也可以压在它上面
    const blocks = blocksSpace(p.itemId)
    const hit =
      blocks &&
      layout.some((q) => {
        if (!blocksSpace(q.itemId)) return false
        const o = placementSize(q.itemId, q.rot ?? 0)
        return x < q.x + o.w && q.x < x + w && y < q.y + o.h && q.y < y + h
      })
    if (hit) continue
    layout.push({ itemId: p.itemId, x, y, rot })
  }

  // 存档里压根没有房间数据就当没装修过，保持原来的空状态
  if (owned.length === 0 && layout.length === 0) return undefined

  // 材质：必须是已拥有的、且目标对得上的那类，否则回落到默认款。
  // 老存档没有这两个字段，补默认款，默认款没买过就顺手补进 owned
  const pick = (raw: unknown, target: 'floor' | 'wall', fallback: string) => {
    const id = typeof raw === 'string' ? raw : ''
    const item = ITEMS.find((it) => it.id === id)
    if (item?.surface?.target === target && owned.includes(id)) return id
    if (!owned.includes(fallback)) owned.push(fallback)
    return fallback
  }

  return {
    owned,
    layout,
    floor: pick(r.floor, 'floor', DEFAULT_FLOOR),
    wallpaper: pick(r.wallpaper, 'wall', DEFAULT_WALLPAPER),
  }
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
