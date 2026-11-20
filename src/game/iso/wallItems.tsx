import type { ReactNode } from 'react'

/**
 * 墙面装饰件的矢量绘制（几何源，2026-11-20 起不进引擎渲染路径）。
 *
 * 消费方是 tools/render-wall-art.mjs：这里渲成正视参考图，
 * 喂给图生图细化（gen-wall-gpt.mjs），再由 composite-wall.mjs 抠白底、贴合矢量尺寸
 * 并烘焙成等角 WebP——生图负责质感，尺寸和挂点永远由矢量兜底。
 * 引擎本身只认 items.ts 里 iso.image 指向的烘焙 WebP。
 *
 * 坐标系是**墙面局部坐标**：x 沿墙（米），y 向上（米），原点在挂件左下角。
 *
 * 所有描边都加 non-scaling-stroke，否则参考图栅格化时会被 scale 按百倍放大成粗黑边。
 */

export interface WallArtProps {
  /** 沿墙宽度（米） */
  span: number
  /** 挂件高度（米） */
  h: number
}

const NS = { vectorEffect: 'non-scaling-stroke' as const }

const CREAM = '#fdf7ef'
const PINK = '#f9d8e2'
const PINK_DEEP = '#efb9c9'
const GOLD = '#e6c58a'
const GOLD_DEEP = '#c9a25c'
const LINE = 'rgba(150, 112, 78, 0.45)'

/* ------------------------------ 拱形窗 ------------------------------ */

function ArchWindow({ span, h }: WallArtProps) {
  const arch = span / 2
  const bodyH = h - arch * 0.55
  const hole = `M 0 0 L 0 ${bodyH} Q ${span / 2} ${bodyH + arch * 1.08} ${span} ${bodyH} L ${span} 0 Z`

  return (
    <>
      <defs>
        <linearGradient id="wall-win-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#dbe9f8" />
          <stop offset="65%" stopColor="#eff5fc" />
          <stop offset="100%" stopColor="#fbf4e8" />
        </linearGradient>
      </defs>

      {/* 窗外天光 */}
      <path d={hole} fill="url(#wall-win-sky)" />
      {/* 斜光 */}
      <path
        d={`M ${span * 0.22} 0 L ${span * 0.44} 0 L ${span * 0.2} ${bodyH} L ${span * 0.04} ${bodyH} Z`}
        fill="#ffffff"
        fillOpacity="0.42"
      />

      {/* 窗棂 */}
      <line x1="0" y1={bodyH * 0.45} x2={span} y2={bodyH * 0.45} stroke={CREAM} strokeWidth="3" {...NS} />
      <line x1={span / 2} y1="0" x2={span / 2} y2={bodyH + arch * 0.9} stroke={CREAM} strokeWidth="3" {...NS} />

      {/* 窗套 */}
      <path d={hole} fill="none" stroke={CREAM} strokeWidth="12" {...NS} />
      <path d={hole} fill="none" stroke={LINE} strokeWidth="1" {...NS} />
      <path
        d={`M -0.07 0 L -0.07 ${bodyH} Q ${span / 2} ${bodyH + arch * 1.08 + 0.07} ${span + 0.07} ${bodyH} L ${span + 0.07} 0`}
        fill="none"
        stroke={GOLD}
        strokeWidth="2.2"
        {...NS}
      />

      {/* 窗台 */}
      <rect x={-0.14} y={-0.06} width={span + 0.28} height="0.07" fill={CREAM} stroke={LINE} strokeWidth="1" {...NS} />

      {/* 两侧纱帘 + 束带 */}
      {[0, 1].map((side) => {
        const x0 = side === 0 ? -0.1 : span + 0.1
        const dir = side === 0 ? 1 : -1
        return (
          <g key={side}>
            <path
              d={`M ${x0} 0 L ${x0} ${h + 0.08} L ${x0 + dir * 0.5} ${h + 0.08} Q ${x0 + dir * 0.22} ${h * 0.5} ${x0 + dir * 0.32} 0 Z`}
              fill={PINK}
              fillOpacity="0.5"
              stroke={PINK_DEEP}
              strokeWidth="1"
              {...NS}
            />
            <rect x={x0 + (side === 0 ? 0.06 : -0.22)} y={h * 0.4} width="0.16" height="0.09" fill={PINK_DEEP} rx="0.02" />
          </g>
        )
      })}
    </>
  )
}

/* ------------------------------ 拱形门 ------------------------------ */

function ArchDoor({ span, h }: WallArtProps) {
  const arch = span / 2
  const bodyH = h - arch * 0.5
  const hole = `M 0 0 L 0 ${bodyH} Q ${span / 2} ${bodyH + arch * 1.08} ${span} ${bodyH} L ${span} 0 Z`

  return (
    <>
      <path d={hole} fill="#f8e8d0" />
      <path d={hole} fill="none" stroke={CREAM} strokeWidth="16" {...NS} />
      <path d={hole} fill="none" stroke={LINE} strokeWidth="1" {...NS} />

      {/* 门芯凹板 */}
      <rect x={span * 0.22} y={0.16} width={span * 0.56} height={bodyH * 0.36} fill="none" stroke={GOLD_DEEP} strokeWidth="1.4" {...NS} />
      <rect x={span * 0.22} y={bodyH * 0.6} width={span * 0.56} height={bodyH * 0.28} fill="none" stroke={GOLD_DEEP} strokeWidth="1.4" {...NS} />
      <circle cx={span * 0.82} cy={bodyH * 0.48} r="0.035" fill={GOLD} stroke={GOLD_DEEP} strokeWidth="1" {...NS} />

      {/* 门套 */}
      <path
        d={`M -0.1 0 L -0.1 ${bodyH} Q ${span / 2} ${bodyH + arch * 1.08 + 0.1} ${span + 0.1} ${bodyH} L ${span + 0.1} 0`}
        fill="none"
        stroke={GOLD}
        strokeWidth="3"
        {...NS}
      />
    </>
  )
}

/* ------------------------------ 星月挂画 ------------------------------ */

function Picture({ span, h }: WallArtProps) {
  const pad = Math.min(span, h) * 0.13
  return (
    <>
      <defs>
        <linearGradient id="wall-art-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4d5892" />
          <stop offset="100%" stopColor="#7e88ba" />
        </linearGradient>
      </defs>

      <rect x="0" y="0" width={span} height={h} fill={GOLD} stroke={GOLD_DEEP} strokeWidth="1.6" {...NS} />
      <rect x={pad} y={pad} width={span - pad * 2} height={h - pad * 2} fill="url(#wall-art-sky)" stroke={CREAM} strokeWidth="1.2" {...NS} />

      {/* 月牙 */}
      <circle cx={span * 0.62} cy={h * 0.6} r={Math.min(span, h) * 0.16} fill="#ffeab8" />
      <circle cx={span * 0.67} cy={h * 0.64} r={Math.min(span, h) * 0.14} fill="url(#wall-art-sky)" />

      {/* 星点 */}
      {[
        [0.28, 0.28, 0.55],
        [0.42, 0.74, 0.4],
        [0.74, 0.28, 0.45],
        [0.22, 0.54, 0.32],
        [0.8, 0.48, 0.36],
      ].map(([x, y, s], i) => (
        <circle key={i} cx={span * x} cy={h * y} r={Math.min(span, h) * 0.02 * s} fill="#fff6d8" />
      ))}

      {/* 挂绳 */}
      <path d={`M ${span / 2} ${h} L ${span / 2} ${h + 0.09}`} stroke={GOLD_DEEP} strokeWidth="1.2" {...NS} />
    </>
  )
}

/* ------------------------------ 壁灯 ------------------------------ */

/**
 * 薄壁灯：一块贴墙的窄背板 + 一片平贴墙面的半圆罩。
 * 刻意不做「挑出来的圆锥罩」——等角镜头是俯视的，看不到朝下开口的内壁，
 * 而且墙面件本来就没有厚度，画成立体灯罩一定穿帮。
 */
function WallLamp({ span, h }: WallArtProps) {
  const cx = span / 2
  const r = span * 0.35
  const domeY = h * 0.53
  return (
    <>
      <defs>
        <linearGradient id="wall-lamp-glow" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#ffe6a8" />
          <stop offset="100%" stopColor="#fff6dc" />
        </linearGradient>
      </defs>

      {/* 贴墙的窄背板 */}
      <rect
        x={cx - span * 0.12}
        y={h * 0.1}
        width={span * 0.24}
        height={h * 0.44}
        rx={span * 0.1}
        fill={CREAM}
        stroke={GOLD_DEEP}
        strokeWidth="1"
        {...NS}
      />
      {/* 半圆罩：平边朝下，罩面透出暖光 */}
      <path
        d={`M ${cx - r} ${domeY} A ${r} ${r} 0 0 0 ${cx + r} ${domeY} Z`}
        fill="url(#wall-lamp-glow)"
        stroke={GOLD_DEEP}
        strokeWidth="1.2"
        {...NS}
      />
      {/* 罩口一道金边，压住半圆的直边 */}
      <line x1={cx - r} y1={domeY} x2={cx + r} y2={domeY} stroke={GOLD} strokeWidth="1.6" {...NS} />
      {/* 罩顶小圆饰 */}
      <circle cx={cx} cy={domeY + r * 0.62} r={r * 0.1} fill={GOLD} stroke={GOLD_DEEP} strokeWidth="1" {...NS} />
    </>
  )
}

export const WALL_ART: Record<string, (p: WallArtProps) => ReactNode> = {
  archWindow: ArchWindow,
  archDoor: ArchDoor,
  picture: Picture,
  wallLamp: WallLamp,
}
