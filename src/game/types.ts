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
  /** 房间网格坐标（左上角），0~ROOM_COLS-1 / 0~ROOM_ROWS-1；墙面件里表示沿墙起点 */
  x: number
  y: number
  /**
   * 等角朝向，1 表示水平镜像；缺省视为 0。
   * 2:1 等角下镜像等价于 x/y 互换，所以占地宽深会跟着换。
   */
  /** 朝向：0/1 普通，0~3 见 iso.quad */
  rot?: number
  /** 墙面件挂在哪个墙。有值时走墙面判定，x 是沿墙起点，y 无意义 */
  wall?: 'back' | 'side'
}

/** 房间布置。P3 使用。 */
export interface RoomState {
  owned: string[]
  layout: FurniturePlacement[]
  /** 当前铺的地面材质 id（surface 商品），缺省用默认款 */
  floor?: string
  /** 当前贴的墙纸 id，缺省用默认款 */
  wallpaper?: string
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
export type ItemKind = 'wear' | 'pet' | 'food' | 'furniture' | 'surface'

/**
 * 地面材质：只描述配色与纹样，不占格子。
 * 玩家买下来就应用到房间，同一时间只有一个生效。
 */
export interface FloorStyle {
  /** 底色渐变：靠墙端 / 靠外端 */
  base: [string, string]
  /** 板缝 / 格线颜色 */
  line: string
  /** 隔行加深的叠加色 */
  band: string
  /** 纹样：木板缝 / 方格瓷砖 / 纯色 */
  pattern: 'plank' | 'grid' | 'plain'
}

/** 墙面底层材质。护墙板和腰线跟墙纸配套换，不然配色会打架 */
export interface WallStyle {
  base: [string, string]
  /** 竖纹 / 格线颜色 */
  line: string
  /** 护墙板底色 */
  wainscot: string
  /** 腰线与檐口金线 */
  rail: string
  /** 纹样：大块凹面板 / 格纹 / 纯色 */
  pattern: 'panel' | 'grid' | 'plain'
  /** 护墙板下沿的暗色，不给就用 wainscot（靠渐变本身撑立体感） */
  wainscotDeep?: string
  /** 腰线 / 檐口的亮面，不给就用 rail */
  railLight?: string
  /** 踢脚线颜色，不给就用 wainscot */
  skirt?: string
  /** 雕花框内部填充，不给就不填 */
  panelFill?: string
  /** 墙纸花纹：碎花 / 星纹 */
  motif?: 'flower' | 'star' | 'stripe'
}

/** 材质商品：买的是「换掉房间底层」，不产生任何摆放物 */
export type SurfaceDef =
  | { target: 'floor'; floor: FloorStyle }
  | { target: 'wall'; wall: WallStyle }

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
  /** kind 为 surface 时的材质定义：买下来直接换掉房间底层 */
  surface?: SurfaceDef
  /** 家具占格，默认 1×1 */
  w?: number
  h?: number
  /** 等角摆放用的渲染信息。没有这个字段的家具退回旧的 w/h 方块渲染 */
  iso?: {
    /** 渲染图路径，相对 public 根目录 */
    image: string
    /** 等角占地格数（沿两条等角轴） */
    w: number
    d: number
    /**
     * 渲染层：floor 永远垫在最下面（地毯），wall 挂在后墙上，object 是普通家具。
     * 只有 object 层参与地面碰撞，floor 可以被任意家具压住，wall 不走地面。
     */
    layer?: 'floor' | 'object' | 'wall'
    /** 显示缩放覆盖，默认用 SPRITE_SCALE */
    scale?: number
    /** 墙面件：沿墙占几格，默认 1 */
    wallW?: number
    /** 墙面件：挂件**中心**的离地高度（米）。图片/矢量都按中心对齐锚点 */
    wallLift?: number
    /** 墙面件：挂件高度（米），只用于拖拽预览框 */
    wallH?: number
    /**
     * 转 180° 的那张图（只有四面朝向的家具需要）。
     * 等角下图片旋转 180° 得不到「物体转 180°」——投影只压缩高度轴、不翻转它，
     * 直接翻转会把家具上下颠倒（椅腿朝上）。所以必须真的把模型转过来重渲一张。
     */
    altImage?: string
    /**
     * 是否开放四个朝向（rot 0~3）。
     * 只有前后不对称、且玩家确实需要四个方向的小件才开（目前只有椅子）。
     * 床、沙发这类开了会露馅：转到背面时床头会顶到镜头前，光照方向也是反的。
     */
    quad?: boolean
  }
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
