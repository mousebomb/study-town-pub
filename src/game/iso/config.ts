export interface IsoConfig {
  /** 一格在屏幕上的逻辑宽度 */
  TW: number
  /** 一格在屏幕上的高度与宽度之比（2:1 等角 = 0.5） */
  K: number
}

/**
 * 等角投影参数。
 * K = 瓦片高度 / 瓦片宽度。2:1 等角恒为 0.5。
 */
export const ISO: IsoConfig = { TW: 64, K: 0.5 }

/**
 * 格子边长（米）。**这是全项目唯一的比例基准。**
 *
 * 为什么是 0.6 而不是 1：
 *   房间 8×8 格。一格 1 米就是 64 平方米，一张 1.25 米宽的真实单人床只占 4%，
 *   无论怎么画都显小，用户一眼就会说「床只占一点点」。
 *   一格 0.6 米 → 房间 4.8×4.8 ≈ 23 平方米，是一间正常的儿童房，
 *   真实尺寸的家具摆进去才占得满。
 *
 * 以前是拿书桌高度反推 PX_PER_M、拿床长反推格数，两个假设互相矛盾，
 * 家具、墙、地板三方永远对不上。现在只认地板：格子是尺，一切从米换算。
 */
export const CELL_M = 0.6

/** 1 米在屏幕上等于多少逻辑像素 */
export const PX_PER_M = ISO.TW / 2 / CELL_M

/**
 * 天花板高度（米）。
 * 墙高、踢脚线、腰线、檐口全部由它和 PX_PER_M 推导，改层高只改这一个数。
 */
export const CEILING_M = 2.7

/** 两面后墙的高度（逻辑像素） */
export const WALL_H = CEILING_M * PX_PER_M

/**
 * 家具图集的每格边长（米）。
 * 生成端 tools/blender/build-atlas.py 的 cell / px_per_m 必须等于这个数，
 * 否则家具在引擎里会整体偏大或偏小。改一边必须改另一边。
 */
export const ATLAS_FRAME_M = 4.0

/** 图集每格的像素边长（tools/blender/split-atlas.py 的 cell 参数） */
export const ATLAS_CELL_PX = 720

/**
 * 位图家具的显示缩放。
 * 一张 720px 的图覆盖 3.2 米，所以缩到 3.2 × 32 = 102.4 逻辑像素。
 * 所有家具共用这一个值——这正是「一格一米」带来的好处：不用再逐件调 scale。
 */
export const SPRITE_SCALE = (ATLAS_FRAME_M * PX_PER_M) / ATLAS_CELL_PX

/**
 * 小件摆件（地毯、玩偶、礼物盒）图集每格只覆盖 2.5 米。
 * 用 4 米的画布渲它们，玩偶在图上只占十几个像素，切出来糊得看不清。
 */
export const DECOR_FRAME_M = 2.5
export const SPRITE_SCALE_DECOR = (DECOR_FRAME_M * PX_PER_M) / ATLAS_CELL_PX

/**
 * 小饰品（皇冠、水晶鞋、棋盘、吉他这类）图集每格只覆盖 1.5 米。
 * 它们比摆件还小一半，2.5 米画布上连结构都看不清。
 */
export const TRINKET_FRAME_M = 1.5
export const SPRITE_SCALE_TRINKET = (TRINKET_FRAME_M * PX_PER_M) / ATLAS_CELL_PX
