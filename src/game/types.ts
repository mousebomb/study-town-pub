/** 衣柜槽位 */
export type Slot = 'outfit' | 'hair' | 'shoes' | 'accessory'

/** 题目输入方式 */
export type InputType = 'number' | 'text' | 'choice'

/** 一道题。由内容层的生成器现场产出，不入存档（错题本除外）。 */
export interface Question {
  /** 题干 HTML，可含 SVG */
  html: string
  inputType: InputType
  /** inputType 为 choice 时的选项 */
  options?: string[]
  /** 标准答案（未经归一化） */
  answer: string
  /** 答错时展示的解析 */
  explain: string
  /** 所属单元 id，如 u1 */
  unitId: string
  /** 生成器标识，用于错题归因 */
  tag: string
  /** 输入框后缀，如 ° */
  suffix?: string
  /** 选择题是否横向排列 */
  row?: boolean
}

/** 错题本条目 */
export interface WrongItem {
  q: Question
  count: number
  lastAt: number
}

/** 游戏存档。物品定义在 items.ts，这里只存 id。 */
export interface SaveData {
  version: 1
  player: { name: string; coins: number; exp: number; level: number }
  board: { position: number; laps: number }
  wardrobe: { owned: string[]; equipped: Partial<Record<Slot, string>> }
  quiz: {
    /** 按格子 id 统计答题情况 */
    stats: Record<string, { correct: number; total: number }>
    wrongBook: WrongItem[]
  }
  pet?: PetState
  room?: RoomState
  flags: { seenIntro: boolean; achievements: string[] }
  meta: { createdAt: number; updatedAt: number }
}

export type PetSpecies = 'cat' | 'dog'

/** 宠物状态。hunger / mood / intimacy 均为 0~100。 */
export interface PetState {
  species: PetSpecies
  name: string
  hunger: number
  mood: number
  intimacy: number
  /** 已拥有的宠物用品 id */
  owned: string[]
  equipped: { outfit?: string; accessory?: string }
  lastFedAt: number
  /** 上次结算状态衰减的时间，避免离线期间数值不变 */
  lastTickAt: number
}

export interface FurniturePlacement {
  itemId: string
  /** 房间网格坐标，0~4 */
  x: number
  y: number
}

/** 房间布置。P3 使用。 */
export interface RoomState {
  owned: string[]
  layout: FurniturePlacement[]
}

/** 棋盘格子类型 */
export type CellType =
  | 'start'
  | 'quiz'
  | 'shop'
  | 'chance'
  | 'chest'
  | 'rest'
  | 'pet'
  | 'room'

/** 棋盘格子 */
export interface BoardCell {
  id: number
  type: CellType
  name: string
  icon: string
  /** quiz 用：内容层单元 id */
  unitId?: string
  /** quiz 用：题数 */
  count?: number
  /** quiz 用：金币倍率，默认 1 */
  bonus?: number
  /** shop 用：商店 id */
  shopId?: string
  /** 解锁所需等级 */
  unlockLevel?: number
  /** 一句话说明，落格弹窗用 */
  desc?: string
  /** 生图素材路径，相对 public 根目录 */
  image?: string
}

/** 商品种类 */
export type ItemKind = 'wear' | 'pet' | 'food' | 'furniture'

/** 商品定义。静态目录，不入存档。 */
export interface Item {
  id: string
  name: string
  kind: ItemKind
  /** kind 为 wear 时的槽位 */
  slot?: Slot
  /** kind 为 pet 时的槽位 */
  petSlot?: 'outfit' | 'accessory'
  /** 所属商店 id */
  shop: string
  price: number
  /** 占位图 emoji；有 image 时作为兜底 */
  icon: string
  /** 占位配色；有 image 时只作卡片底色 */
  color: string
  /** 生图产物路径，相对 public 根目录，如 assets/outfit/pink.webp */
  image?: string
  desc: string
  /** 解锁所需等级 */
  unlockLevel?: number
  /** 食物效果 */
  effect?: { hunger?: number; mood?: number; intimacy?: number }
  /** 宠物用品对应的物种；用于领养 */
  species?: PetSpecies
  /** 家具占格，默认 1×1 */
  w?: number
  h?: number
}

/** 答题会话的结算结果 */
export interface QuizResult {
  cellId: number
  unitId: string
  correct: number
  total: number
  coins: number
  wrong: Question[]
  /** 是否满星 */
  perfect: boolean
  /** 错题重练模式 */
  retry?: boolean
  /** 重练时答对的题，会从错题本里移除 */
  corrected?: Question[]
}

/** 场景 */
export type Scene =
  | 'town'
  | 'quiz'
  | 'shop'
  | 'wardrobe'
  | 'pet'
  | 'room'
  | 'mistakes'
