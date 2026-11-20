import { ISO, PX_PER_M, WALL_H } from './config.ts'
import { project } from './project.ts'
import { pts } from './geometry.ts'
import type { WallStyle } from '../types'

/**
 * 墙面绘制。
 *
 * 全部按米下料，自下而上分六层：踢脚线 → 护墙板 → 腰线 → 墙纸区（含雕花线脚框）→ 檐口。
 * 参考图里的墙面之所以"贵"，靠的就是这几层线脚的数量和它们之间的宽度差，
 * 而不是靠一张贴图。线脚宽度必须不一样（1.6 / 7.6 / 8 / 140 / 14 cm），
 * 全都一样粗就变成条码了。
 */

/** 竖向分档（米）。改层高只影响顶部墙纸区，下面几档是固定家具尺度 */
const SKIRT = 0.14 // 踢脚线
const SKIRT_CAP = 0.018 // 踢脚线顶的亮边
const WAINSCOT_TOP = 0.92 // 护墙板上沿
const RAIL = 0.08 // 腰线（护墙板顶到墙纸区底）
const CORNICE = 0.14 // 檐口
const CORNICE_STEP = 0.035 // 檐口中间的台阶线

/** 雕花框：沿墙每 PANEL_PITCH 米一个，左右各留 PANEL_GAP */
const PANEL_PITCH = 2
const PANEL_GAP = 0.28

interface Props {
  cols: number
  rows: number
  style: WallStyle
  /** 后墙和侧墙要不要分两套碎花（朝向不同，pattern 矩阵不同） */
  seed?: number
}

export default function WallArt({ cols, rows, style }: Props) {
  const M = PX_PER_M
  const offX = (rows * ISO.TW) / 2

  /** 墙面局部坐标：along 沿墙（格=米），up 离地高度（米） */
  const P = (wall: 'back' | 'side', along: number, up: number) => {
    const p = wall === 'back' ? project(along, 0) : project(0, along)
    return { sx: p.sx + offX, sy: p.sy + WALL_H - up * M }
  }

  /** 墙面上的一块：沿墙 from..to，高度 bottom..top（米） */
  const quad = (wall: 'back' | 'side', from: number, to: number, bottom: number, top: number) =>
    pts([P(wall, from, top), P(wall, to, top), P(wall, to, bottom), P(wall, from, bottom)])

  /** 一条沿墙的线 */
  const hLine = (wall: 'back' | 'side', len: number, up: number) => ({
    x1: P(wall, 0, up).sx,
    y1: P(wall, 0, up).sy,
    x2: P(wall, len, up).sx,
    y2: P(wall, len, up).sy,
  })

  const len = (wall: 'back' | 'side') => (wall === 'back' ? cols : rows)
  const walls: Array<'back' | 'side'> = ['back', 'side']

  /** 碎花 / 星纹图案的贴图矩阵：让图案跟着墙面倾斜，而不是贴着屏幕平铺 */
  const motifMatrix = (wall: 'back' | 'side') => {
    const ux = wall === 'back' ? ISO.TW / 2 : -ISO.TW / 2
    const uy = (ISO.TW * ISO.K) / 2
    return `matrix(${ux} ${uy} 0 ${-M} 0 0)`
  }

  const upperBottom = WAINSCOT_TOP + RAIL
  const upperTop = WALL_H / M - CORNICE

  return (
    <g className="wall-art">
      <defs>
        {/* 墙纸：上亮下暗，模拟天光 */}
        <linearGradient id="wall-grad-back" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={style.base[0]} />
          <stop offset="100%" stopColor={style.base[1]} />
        </linearGradient>
        <linearGradient id="wall-grad-side" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={style.base[0]} />
          <stop offset="100%" stopColor={style.base[1]} />
        </linearGradient>

        {/* 护墙板：细木作，比墙纸略深一点点 */}
        <linearGradient id="wall-wainscot" x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0%" stopColor={style.wainscot} />
          <stop offset="100%" stopColor={style.wainscotDeep ?? style.wainscot} />
        </linearGradient>

        {walls.map((wall) => (
          <pattern
            key={wall}
            id={`wall-motif-${wall}`}
            width="1"
            height="1"
            patternUnits="userSpaceOnUse"
            patternTransform={motifMatrix(wall)}
          >
            {style.motif === 'star' ? (
              <StarMotif color={style.line} />
            ) : style.motif === 'flower' ? (
              <FlowerMotif color={style.line} />
            ) : (
              <StripeMotif color={style.line} />
            )}
          </pattern>
        ))}
      </defs>

      {walls.map((wall) => {
        const L = len(wall)
        const grad = wall === 'back' ? 'wall-grad-back' : 'wall-grad-side'
        return (
          <g key={wall}>
            {/* 1. 墙纸打底 */}
            <polygon points={quad(wall, 0, L, 0, WALL_H / M)} fill={`url(#${grad})`} />

            {/* 2. 墙纸区的碎花，只铺在腰线以上 */}
            <polygon points={quad(wall, 0, L, upperBottom, upperTop)} fill={`url(#wall-motif-${wall})`} />

            {/* 3. 护墙板 */}
            <polygon points={quad(wall, 0, L, 0, WAINSCOT_TOP)} fill="url(#wall-wainscot)" />

            {/* 4. 护墙板上的竖条凹板：每 1 米一块，板内再收一圈细线 */}
            {Array.from({ length: Math.ceil(L / 0.6) }, (_, i) => {
              const a = i * 0.6 + 0.07
              const b = i * 0.6 + 0.53
              if (b > L) return null
              return (
                <g key={`w${i}`}>
                  <polygon
                    points={quad(wall, a, b, SKIRT + 0.06, WAINSCOT_TOP - 0.06)}
                    fill={style.wainscot}
                    stroke={style.line}
                    strokeWidth="1"
                    strokeOpacity="0.45"
                  />
                  <polygon
                    points={quad(wall, a + 0.035, b - 0.035, SKIRT + 0.1, WAINSCOT_TOP - 0.1)}
                    fill="none"
                    stroke={style.line}
                    strokeWidth="0.7"
                    strokeOpacity="0.35"
                  />
                  {/* 板子底部的暗边，凹进去的感觉就出来了 */}
                  <polygon
                    points={quad(wall, a + 0.035, b - 0.035, SKIRT + 0.06, SKIRT + 0.085)}
                    fill={style.line}
                    fillOpacity="0.22"
                  />
                </g>
              )
            })}

            {/* 5. 腰线：底座 + 顶上一道金线，两档宽度不同才像木作 */}
            <polygon points={quad(wall, 0, L, WAINSCOT_TOP, WAINSCOT_TOP + 0.03)} fill={style.rail} />
            <polygon
              points={quad(wall, 0, L, WAINSCOT_TOP + 0.03, WAINSCOT_TOP + RAIL)}
              fill={style.railLight ?? style.rail}
            />
            <line {...hLine(wall, L, WAINSCOT_TOP + RAIL)} stroke={style.line} strokeWidth="0.8" strokeOpacity="0.4" />

            {/* 6. 墙纸区的雕花线脚框：外框 + 内框，双线才看得出凹进去 */}
            {Array.from({ length: Math.max(1, Math.floor(L / PANEL_PITCH)) }, (_, i) => {
              const f = i * PANEL_PITCH + PANEL_GAP
              const t = (i + 1) * PANEL_PITCH - PANEL_GAP
              if (t > L) return null
              const b0 = upperBottom + 0.16
              const b1 = upperTop - 0.16
              return (
                <g key={`p${i}`}>
                  <polygon points={quad(wall, f, t, b0, b1)} fill={style.panelFill ?? 'none'} />
                  <polygon
                    points={quad(wall, f, t, b0, b1)}
                    fill="none"
                    stroke={style.rail}
                    strokeWidth="1.6"
                    strokeOpacity="0.75"
                  />
                  <polygon
                    points={quad(wall, f + 0.06, t - 0.06, b0 + 0.07, b1 - 0.07)}
                    fill="none"
                    stroke={style.line}
                    strokeWidth="0.8"
                    strokeOpacity="0.5"
                  />
                </g>
              )
            })}

            {/* 7. 檐口：三道台阶，顶面最亮 */}
            <polygon points={quad(wall, 0, L, upperTop, upperTop + CORNICE_STEP)} fill={style.line} fillOpacity="0.16" />
            <polygon
              points={quad(wall, 0, L, upperTop + CORNICE_STEP, WALL_H / M - CORNICE_STEP)}
              fill={style.railLight ?? style.rail}
            />
            <polygon
              points={quad(wall, 0, L, WALL_H / M - CORNICE_STEP, WALL_H / M)}
              fill={style.rail}
            />

            {/* 8. 踢脚线 */}
            <polygon points={quad(wall, 0, L, 0, SKIRT)} fill={style.skirt ?? style.wainscot} />
            <polygon
              points={quad(wall, 0, L, SKIRT, SKIRT + SKIRT_CAP)}
              fill={style.railLight ?? style.rail}
            />
          </g>
        )
      })}
    </g>
  )
}

/** 细竖纹：每 0.16 米一道，极淡。等角斜切下比碎花稳，看着也更贵 */
function StripeMotif({ color }: { color: string }) {
  return (
    <g fill={color}>
      {Array.from({ length: 6 }, (_, i) => (
        <rect key={i} x={i * 0.1667 + 0.06} y="0" width="0.012" height="1" fillOpacity="0.35" />
      ))}
    </g>
  )
}

/** 碎花：一小朵玫瑰 + 两片叶子，交错排布 */
function FlowerMotif({ color }: { color: string }) {
  const flower = (cx: number, cy: number, s: number) => (
    <g key={`${cx}-${cy}`} transform={`translate(${cx} ${cy}) scale(${s})`}>
      <g fill={color} fillOpacity="0.4">
        <ellipse rx="0.105" ry="0.06" cy="-0.05" />
        <ellipse rx="0.105" ry="0.06" cy="0.05" />
        <ellipse rx="0.06" ry="0.105" cx="-0.05" />
        <ellipse rx="0.06" ry="0.105" cx="0.05" />
      </g>
      <circle r="0.03" fill={color} fillOpacity="0.45" />
      <path d="M0 0.06 Q 0.03 0.12 0 0.16" stroke={color} strokeOpacity="0.6" strokeWidth="0.012" fill="none" />
    </g>
  )
  return (
    <g>
      {flower(0.26, 0.28, 1)}
      {flower(0.76, 0.76, 0.82)}
      {flower(0.72, 0.24, 0.55)}
      {flower(0.3, 0.78, 0.5)}
    </g>
  )
}

/** 星纹：给星空墙用，简单的四角星 */
function StarMotif({ color }: { color: string }) {
  const star = (cx: number, cy: number, s: number) => (
    <path
      key={`${cx}-${cy}`}
      transform={`translate(${cx} ${cy}) scale(${s})`}
      d="M0 -0.06 L0.016 -0.016 L0.06 0 L0.016 0.016 L0 0.06 L-0.016 0.016 L-0.06 0 L-0.016 -0.016 Z"
      fill={color}
      fillOpacity="0.35"
    />
  )
  return (
    <g>
      {star(0.25, 0.25, 1)}
      {star(0.72, 0.62, 0.8)}
      {star(0.62, 0.18, 0.6)}
      <circle cx="0.38" cy="0.78" r="0.012" fill={color} fillOpacity="0.3" />
    </g>
  )
}
