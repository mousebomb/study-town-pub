import { ISO, PX_PER_M } from './config.ts'

/**
 * 等角几何工具。
 *
 * 约定：**一切长度单位是米，一切格坐标是「格」= 1 米**。
 * 家具组件拿到的局部坐标系原点在占地左上角 (0,0)，x 往右下、y 往左下、z 向上。
 * 渲染时整体平移到占地中心的屏幕坐标，所以组件内部不用关心自己在房间哪儿。
 */

/** 屏幕逻辑点 */
export interface Pt {
  sx: number
  sy: number
}

/** 格坐标 + 米制高度 → 屏幕坐标（相对占地左上角） */
export function iso(gx: number, gy: number, z = 0): Pt {
  return {
    sx: ((gx - gy) * ISO.TW) / 2,
    sy: ((gx + gy) * ISO.TW * ISO.K) / 2 - z * PX_PER_M,
  }
}

/** 点串 → SVG points 属性 */
export const pts = (list: Pt[]) => list.map((p) => `${p.sx.toFixed(2)},${p.sy.toFixed(2)}`).join(' ')

/** 立方体的三个可见面：顶面、朝左面、朝右面 */
export interface BoxFaces {
  top: string
  left: string
  right: string
}

/**
 * 立方体。x/y/w/d 是占地，z0/z1 是高度（米）。
 * 光源在左上，所以顶面最亮、朝左面次之、朝右面最暗——三层色阶是画立体感的唯一手段。
 */
export function box(x: number, y: number, w: number, d: number, z0: number, z1: number): BoxFaces {
  const x1 = x + w
  const y1 = y + d
  return {
    top: pts([iso(x, y, z1), iso(x1, y, z1), iso(x1, y1, z1), iso(x, y1, z1)]),
    // 朝左面：y 取 y+d 那一侧（sx 变小的一侧）
    left: pts([iso(x, y1, z1), iso(x1, y1, z1), iso(x1, y1, z0), iso(x, y1, z0)]),
    // 朝右面：x 取 x+w 那一侧
    right: pts([iso(x1, y, z1), iso(x1, y1, z1), iso(x1, y1, z0), iso(x1, y, z0)]),
  }
}

/**
 * 水平圆盘（圆柱的顶面 + 侧壁一起用）。
 * 2:1 等角下，地面上的圆投影成椭圆，长短轴比恒为 2:1。
 * 返回顶面椭圆和贴合下半圈的侧壁路径。
 */
export function disc(cx: number, cy: number, r: number, z: number, h: number) {
  const bottom = iso(cx, cy, z)
  const top = iso(cx, cy, z + h)
  const rx = r * ISO.TW * Math.SQRT1_2
  const ry = rx * ISO.K
  // 侧壁：顶面椭圆的下半弧 → 底面右端 → 底面下半弧回到左端。
  // sweep=0 是从左到右经过下方，sweep=1 是从右到左经过下方。
  const body = [
    `M ${(top.sx - rx).toFixed(2)} ${top.sy.toFixed(2)}`,
    `A ${rx.toFixed(2)} ${ry.toFixed(2)} 0 0 0 ${(top.sx + rx).toFixed(2)} ${top.sy.toFixed(2)}`,
    `L ${(bottom.sx + rx).toFixed(2)} ${bottom.sy.toFixed(2)}`,
    `A ${rx.toFixed(2)} ${ry.toFixed(2)} 0 0 1 ${(bottom.sx - rx).toFixed(2)} ${bottom.sy.toFixed(2)}`,
    'Z',
  ].join(' ')
  return { top, rx, ry, body, bottom }
}

/** 竖直圆头（灯柱、花盆底等）：用路径近似一个正圆投影，等角下仍是椭圆 */
export function ballSvg(cx: number, cy: number, r: number, z: number, fill: string, key?: string) {
  const c = iso(cx, cy, z)
  const rx = r * ISO.TW * Math.SQRT1_2
  const ry = r * PX_PER_M
  return { cx: c.sx, cy: c.sy, rx, ry, fill, key }
}
