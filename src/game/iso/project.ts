import { ISO } from './config.ts'

/** 屏幕逻辑坐标（未乘相机缩放、未加相机偏移） */
export interface ScreenPoint {
  sx: number
  sy: number
}

/** 浮点格坐标 */
export interface GridPoint {
  x: number
  y: number
}

/** 占地矩形：左上格坐标 + 宽深格数 */
export interface FootRect {
  x: number
  y: number
  w: number
  d: number
}

/**
 * 格坐标 → 屏幕逻辑坐标。
 * 约定：格 (0,0) 的后顶点落在原点 (0,0)，x 轴向右下、y 轴向左下。
 */
export function project(x: number, y: number): ScreenPoint {
  return {
    sx: ((x - y) * ISO.TW) / 2,
    sy: ((x + y) * ISO.TW * ISO.K) / 2,
  }
}

/** 屏幕逻辑坐标 → 浮点格坐标（不取整），project 的逆运算 */
export function unproject(sx: number, sy: number): GridPoint {
  const half = ISO.TW / 2
  // 由 sx = (x - y) * half、sy = (x + y) * half * K 反解出二元一次方程组
  const diff = sx / half
  const sum = sy / (half * ISO.K)
  return { x: (sum + diff) / 2, y: (sum - diff) / 2 }
}

/** 占地 w×d 的物件，其占地矩形中心的屏幕坐标，用于图片定位 */
export function anchorAt(x: number, y: number, w: number, d: number): ScreenPoint {
  return project(x + w / 2, y + d / 2)
}

/** 占地矩形覆盖的全部整数格（逐行逐列，按 y 外层 x 内层） */
export function footprint(x: number, y: number, w: number, d: number): GridPoint[] {
  const cells: GridPoint[] = []
  for (let dy = 0; dy < d; dy++) {
    for (let dx = 0; dx < w; dx++) {
      cells.push({ x: x + dx, y: y + dy })
    }
  }
  return cells
}

/** 两个占地矩形是否相交；边贴边、角贴角都不算相交 */
export function overlaps(a: FootRect, b: FootRect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d
}

/**
 * 遮挡排序键：取占地矩形的前缘格（最靠近观察者的一条边）。
 * 数值大的画在上面。
 */
export function depthKey(x: number, y: number, w: number, d: number): number {
  return x + y + w + d
}

/**
 * rot 为 1 时宽深互换。
 * 2:1 等角下屏幕水平镜像恰好等价于格坐标 x/y 互换（project 里 sx = (x−y)·TW/2，sx 取反即 (x,y)→(y,x)），
 * 所以素材只需一张，渲染时 scaleX(-1) 翻转、占地同时互换，两者天然对齐。
 */
export function rotated(w: number, d: number, rot: number): { w: number; d: number } {
  // rot 1 / 3 是水平镜像，等角下等价于 x/y 互换，所以宽深要一起换
  return rot % 2 === 1 ? { w: d, d: w } : { w, d }
}

/**
 * 渲染时是否水平镜像。
 * 地面件靠 rot：2:1 等角下屏幕镜像等价于 x/y 互换，翻转就是换朝向。
 * 墙面件由「挂在哪面墙」决定：素材是按后墙渲的，挂到侧墙必须镜像一次才能贴平墙面，
 * 所以墙面件忽略 rot，由墙自己决定朝向。
 */
export function mirrored(wall: 'back' | 'side' | undefined, rot: number): boolean {
  if (wall) return wall === 'side'
  return rot % 2 === 1
}

/**
 * 是否上下翻转（rot 2 / 3）。
 * 2:1 等角下物体绕竖轴转 180°，屏幕投影正好是图片旋转 180°，
 * 所以四个朝向不需要额外素材：原图 / 水平镜像 / 旋转 180° / 垂直镜像。
 */
export function flippedV(rot: number): boolean {
  return rot >= 2
}

/** 占地矩形是否完整落在 cols×rows 的棋盘内 */
export function inBounds(
  x: number,
  y: number,
  w: number,
  d: number,
  cols: number,
  rows: number,
): boolean {
  return x >= 0 && y >= 0 && x + w <= cols && y + d <= rows
}
