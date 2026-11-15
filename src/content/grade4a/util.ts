import type { Question } from '../../game/types'
import type { Generator } from '../types'

/* ---------------------- 随机 ---------------------- */

/** 闭区间随机整数 */
export function rnd(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

/** 随机取数组一项 */
export function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}

/** 洗牌，不改原数组 */
export function shuffle<T>(arr: readonly T[]): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 生成指定长度的随机数（首位非 0） */
export function randomDigits(len: number): string {
  let s = String(rnd(1, 9))
  for (let i = 1; i < len; i++) s += String(rnd(0, 9))
  return s
}

/** 按「四位一级」加空格，符合中文读数习惯：384265 -> "38 4265" */
export function groupNum(v: number | string): string {
  const s = String(v)
  const parts: string[] = []
  for (let i = s.length; i > 0; i -= 4) {
    parts.unshift(s.slice(Math.max(0, i - 4), i))
  }
  return parts.join(' ')
}

/* -------- 四舍五入（字符串运算，避开浮点误差） -------- */

/** 数位名称，键为 10 的指数 */
export const PLACE_NAME: Record<number, string> = {
  1: '十位',
  2: '百位',
  3: '千位',
  4: '万位',
  5: '十万位',
  6: '百万位',
  7: '千万位',
  8: '亿位',
}

/** 数字字符串 +1，处理连续进位（9999 -> 10000） */
function plusOne(s: string): string {
  const a = s.split('')
  for (let i = a.length - 1; i >= 0; i--) {
    if (a[i] === '9') {
      a[i] = '0'
    } else {
      a[i] = String(Number(a[i]) + 1)
      return a.join('')
    }
  }
  return '1' + a.join('')
}

/**
 * 按四舍五入保留 s 的前若干位
 * @param s 原数字字符串
 * @param k 精确到 10 的 k 次方位，如 4 表示精确到万位
 */
export function roundByStr(
  s: string,
  k: number,
): { keep: string; up: boolean; dropped: string } {
  const cut = s.length - k
  const keepRaw = s.slice(0, cut)
  const dropped = s.slice(cut)
  const up = dropped[0] >= '5'
  let keep = up ? plusOne(keepRaw) : keepRaw
  keep = keep.replace(/^0+(?=\d)/, '')
  return { keep, up, dropped }
}

/** 生成一个尾数不全为 0 的数，避免近似值恰好等于原数 */
export function makeRoundable(len: number, k: number): string {
  for (let t = 0; t < 20; t++) {
    const s = randomDigits(len)
    if (s.slice(len - k).split('').some((c) => c !== '0')) return s
  }
  return randomDigits(len)
}

/* -------- 中文读数 -------- */

const CN_DIG = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']
const CN_UNIT = ['', '十', '百', '千']

/** 读一个 1~4 位的级（不含「万」「亿」等级名）；级首的零交给外层补 */
function readSection(sec: string): string {
  let out = ''
  let zero = false
  for (let i = 0; i < sec.length; i++) {
    const d = +sec[i]
    const pos = sec.length - 1 - i
    if (d === 0) {
      zero = true
    } else {
      if (zero && out) out += '零'
      zero = false
      out += CN_DIG[d] + CN_UNIT[pos]
    }
  }
  return out
}

/** 读整个数（支持到万亿位），如 30050060 -> 三千零五万零六十 */
export function readChinese(n: number): string {
  const s = String(n)
  const groups: string[] = []
  for (let i = s.length; i > 0; i -= 4) {
    groups.unshift(s.slice(Math.max(0, i - 4), i))
  }
  const NAMES = ['', '万', '亿', '万亿']
  let out = ''
  let pendingZero = false
  for (let g = 0; g < groups.length; g++) {
    const sec = groups[g]
    const val = Number(sec)
    const name = NAMES[groups.length - 1 - g]
    if (val === 0) {
      if (out) pendingZero = true
      continue
    }
    // 万级 / 亿级开头是 0 时也要补一个零
    const needZero = out && (pendingZero || sec.padStart(4, '0')[0] === '0')
    if (needZero) out += '零'
    out += readSection(sec) + name
    pendingZero = false
  }
  if (out.startsWith('一十')) out = out.slice(1)
  return out
}

/* -------- 方格图 -------- */

/** 5×5 点阵图，标出 A 点 */
export function gridSVG(col: number, row: number): string {
  const N = 5
  const cell = 44
  const pad = 30
  const size = pad * 2 + cell * (N - 1)
  let dots = ''
  for (let r = 1; r <= N; r++) {
    for (let c = 1; c <= N; c++) {
      const x = pad + (c - 1) * cell
      const y = pad + (N - r) * cell
      const hit = c === col && r === row
      dots += `<circle cx="${x}" cy="${y}" r="${hit ? 8 : 3.5}" fill="${hit ? '#ff6b3d' : '#b9c8de'}"/>`
    }
  }
  let labels = ''
  for (let c = 1; c <= N; c++) {
    labels += `<text x="${pad + (c - 1) * cell}" y="${size - 8}" font-size="12" fill="#6b7c93" text-anchor="middle">${c}</text>`
  }
  for (let r = 1; r <= N; r++) {
    labels += `<text x="10" y="${pad + (N - r) * cell + 4}" font-size="12" fill="#6b7c93">${r}</text>`
  }
  const ax = pad + (col - 1) * cell
  const ay = pad + (N - row) * cell
  const mark = `<text x="${ax}" y="${ay - 14}" font-size="14" font-weight="700" fill="#ff6b3d" text-anchor="middle">A</text>`
  return `<svg class="grid-svg" viewBox="0 0 ${size} ${size}" width="210" height="210" role="img" aria-label="方格图">${dots}${labels}${mark}</svg>`
}

/* -------- 源题 → Question -------- */

interface SourceChoice {
  text: string
  correct: boolean
}

interface SourceBlank {
  answer: string
  width?: number
}

/** 沿用旧项目 midterm-4a 的题目结构 */
export interface SourceQuestion {
  tag: string
  stem: string
  choices?: SourceChoice[]
  blanks?: SourceBlank[]
  /** 输入框后的单位，如 °、千米、元、万、亿 */
  unit?: string
  row?: boolean
  solution: string
}

/** 给旧生成器补上 unitId，并转成 Question */
export function withUnit(unitId: string, gen: () => SourceQuestion): Generator {
  return () => {
    const s = gen()
    const q: Question = {
      html: s.stem,
      inputType: 'text',
      answer: '',
      explain: s.solution,
      unitId,
      tag: s.tag,
    }

    if (s.choices) {
      // 统一打乱选项顺序：生成器内部固定顺序会让小家伙把答案位置背下来
      const mixed = shuffle(s.choices)
      // 生成器保证恰有一个正确项
      const right = mixed.find((c) => c.correct)!
      q.inputType = 'choice'
      q.options = mixed.map((c) => c.text)
      q.answer = right.text
    } else if (s.blanks && s.blanks.length > 0) {
      const ans = s.blanks[0].answer
      q.inputType = /^-?\d+(\.\d+)?$/.test(ans.trim()) ? 'number' : 'text'
      q.answer = ans
    }

    if (s.unit) q.suffix = s.unit
    if (s.row) q.row = true
    return q
  }
}
