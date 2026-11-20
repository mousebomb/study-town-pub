import { ISO, WALL_H } from './config.ts'
import { project } from './project.ts'
import { pts } from './geometry.ts'
import type { FloorStyle } from '../types'

/**
 * 地板绘制。
 *
 * 只画「板缝」和「光照」，不画网格——网格是布置模式的辅助线，不是地板本身。
 * 板宽固定 0.2 米（真实木地板 15~20cm），一格 1 米正好 5 块板，
 * 这个密度是判断"房间多大"最直接的视觉线索，给稀了一格就成一块巨板。
 */
const PLANK = 0.3

interface Props {
  cols: number
  rows: number
  style: FloorStyle
}

export default function FloorArt({ cols, rows, style }: Props) {
  const offX = (rows * ISO.TW) / 2
  const T = (gx: number, gy: number) => {
    const p = project(gx, gy)
    return { sx: p.sx + offX, sy: p.sy + WALL_H }
  }

  const seams: Array<{ key: string; x1: number; y1: number; x2: number; y2: number }> = []

  if (style.pattern === 'plank') {
    // 长缝：沿 x 轴通铺
    for (let y = PLANK; y < rows - 1e-6; y += PLANK) {
      const a = T(0, y)
      const b = T(cols, y)
      seams.push({ key: `p${y.toFixed(2)}`, x1: a.sx, y1: a.sy, x2: b.sx, y2: b.sy })
    }
    // 端缝：每块板 1.2~1.8 米，相邻行错开
    for (let i = 0; i < Math.round(rows / PLANK); i++) {
      const y0 = i * PLANK
      const off = (i % 3) * 0.3
      for (let x = off; x < cols; x += 0.9) {
        if (x < 1e-6) continue
        const a = T(x, y0)
        const b = T(x, y0 + PLANK)
        seams.push({ key: `e${i}-${x.toFixed(2)}`, x1: a.sx, y1: a.sy, x2: b.sx, y2: b.sy })
      }
    }
  } else if (style.pattern === 'grid') {
    for (let y = 1; y < rows; y++) {
      const a = T(0, y)
      const b = T(cols, y)
      seams.push({ key: `gy${y}`, x1: a.sx, y1: a.sy, x2: b.sx, y2: b.sy })
    }
    for (let x = 1; x < cols; x++) {
      const a = T(x, 0)
      const b = T(x, rows)
      seams.push({ key: `gx${x}`, x1: a.sx, y1: a.sy, x2: b.sx, y2: b.sy })
    }
  }

  const diamond = pts([T(0, 0), T(cols, 0), T(cols, rows), T(0, rows)])

  return (
    <g className="floor-art">
      <defs>
        {/* 左上角偏亮、右下角偏暗：地板不是一张平色卡 */}
        <linearGradient id="floor-grad" x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0%" stopColor={style.base[0]} />
          <stop offset="100%" stopColor={style.base[1]} />
        </linearGradient>
        <radialGradient id="floor-glow" cx="0.28" cy="0.22" r="0.75">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>

      <polygon points={diamond} fill="url(#floor-grad)" />
      <polygon points={diamond} fill="url(#floor-glow)" />

      {/* 逐行微色差：奇数行压一层极淡的色，地板才有板材感 */}
      {style.pattern !== 'plain' &&
        Array.from({ length: Math.ceil(rows / 0.4) }, (_, i) => {
          const y = i * 0.4
          return (
            <polygon
              key={`band${i}`}
              points={pts([T(0, y), T(cols, y), T(cols, y + 0.2), T(0, y + 0.2)])}
              fill={style.band}
            />
          )
        })}

      {seams.map((s) => (
        <line key={s.key} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={style.line} strokeWidth="0.7" />
      ))}
    </g>
  )
}
