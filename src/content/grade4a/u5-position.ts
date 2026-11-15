import type { Unit } from '../types'
import { gridSVG, pick, rnd, shuffle, withUnit } from './util'

/** 数对表示位置 */
const g5Pair = withUnit('u5', () => {
  let col: number
  let row: number
  do {
    col = rnd(1, 8)
    row = rnd(1, 8)
  } while (col === row) // 避免选项重复
  const right = `(${col},${row})`
  const opts = shuffle([
    right,
    `(${row},${col})`,
    `(${col + 1},${row})`,
    `(${col},${row + 1})`,
  ])
  return {
    tag: '数对',
    stem: `小明坐在第 <b>${col}</b> 列第 <b>${row}</b> 行，用数对表示是（ ）。`,
    choices: opts.map((t) => ({ text: t, correct: t === right })),
    solution: `数对先写列，再写行。第 ${col} 列第 ${row} 行写作 (${col},${row})。`,
  }
})

/** 根据数对说位置 */
const g5Read = withUnit('u5', () => {
  let col: number
  let row: number
  do {
    col = rnd(1, 8)
    row = rnd(1, 8)
  } while (col === row)
  const right = `第 ${col} 列第 ${row} 行`
  const opts = shuffle([
    right,
    `第 ${row} 列第 ${col} 行`,
    `第 ${col} 行第 ${row} 列`,
    `第 ${row} 行第 ${col} 列`,
  ])
  return {
    tag: '数对',
    stem: `数对 <b>(${col},${row})</b> 表示（ ）。`,
    choices: opts.map((t) => ({ text: t, correct: t === right })),
    solution: `数对中前一个数表示列，后一个数表示行。\n所以 (${col},${row}) 表示第 ${col} 列第 ${row} 行。`,
  }
})

/** 数对平移 */
const g5Move = withUnit('u5', () => {
  const col = rnd(2, 5)
  const row = rnd(2, 5)
  const dir = pick(['右', '左', '上', '下'] as const)
  const step = rnd(1, 3)
  let nc = col
  let nr = row
  if (dir === '右') nc = col + step
  if (dir === '左') nc = col - step
  if (dir === '上') nr = row + step
  if (dir === '下') nr = row - step
  const right = `(${nc},${nr})`
  // 选项去重：平移后可能与镜像项、原位项撞车
  const opts = [
    ...new Set([
      right,
      `(${nr},${nc})`,
      `(${col},${row})`,
      dir === '右' || dir === '左' ? `(${col},${row + step})` : `(${col + step},${row})`,
      `(${col + 1},${row + 1})`,
    ]),
  ].slice(0, 4)
  return {
    tag: '数对',
    stem: `点 A 的数对是 <b>(${col},${row})</b>，把它向${dir}平移 <b>${step}</b> 格，平移后的数对是（ ）。`,
    choices: opts.map((t) => ({ text: t, correct: t === right })),
    solution: `向左右平移，列数变化；向上下平移，行数变化。\n向${dir}平移 ${step} 格后是 (${nc},${nr})。`,
  }
})

const DIRS = ['正北', '正南', '正东', '正西', '东北', '西南', '东南', '西北'] as const

const OPPOSITE: Record<string, string> = {
  正北: '正南',
  正南: '正北',
  正东: '正西',
  正西: '正东',
  东北: '西南',
  西南: '东北',
  东南: '西北',
  西北: '东南',
}

/**
 * 方向：相反方向。
 * 8 种方向是知识点本身的上限，生成不出更多，只能换问法：
 * 一半问「B 在 A 的什么方向」，一半做成判断题。
 */
const g5Direction = withUnit('u5', () => {
  const from = pick(DIRS)
  const right = OPPOSITE[from]

  if (Math.random() < 0.5) {
    // 判断题：给出的方向可能对也可能错，各占一半
    const claimRight = Math.random() < 0.5
    const shown = claimRight ? right : pick(DIRS.filter((d) => d !== right))
    return {
      tag: '方向',
      stem: `如果 A 在 B 的 <b>${from}</b> 方向，那么 B 在 A 的 <b>${shown}</b> 方向。<br>这句话对吗？`,
      choices: [
        { text: '✓ 对', correct: claimRight },
        { text: '✗ 错', correct: !claimRight },
      ],
      row: true,
      solution: `两个物体互相观察，方向正好相反。\n${from}的相反方向是${right}，所以这句话${claimRight ? '是对的' : '是错的'}。`,
    }
  }

  const others = shuffle(DIRS.filter((d) => d !== right)).slice(0, 3)
  const opts = shuffle([right, ...others])
  return {
    tag: '方向',
    stem: `如果 A 在 B 的 <b>${from}</b> 方向，那么 B 在 A 的（ ）方向。`,
    choices: opts.map((t) => ({ text: t, correct: t === right })),
    solution: `两个物体互相观察，方向正好相反。\n${from}的相反方向是${right}。`,
  }
})

/** 方格图：用 SVG 画 5×5 点阵，标出 A 点 */
const g5Grid = withUnit('u5', () => {
  let col: number
  let row: number
  do {
    col = rnd(1, 5)
    row = rnd(1, 5)
  } while (col === row) // 避免 (col,row) 与 (row,col) 重复
  const right = `(${col},${row})`
  const opts = [
    ...new Set([
      right,
      `(${row},${col})`,
      `(${col + 1},${row})`,
      `(${col},${row + 1})`,
    ]),
  ]
  return {
    tag: '数对',
    stem: `下图中红点 A 的位置用数对表示是（ ）。${gridSVG(col, row)}`,
    choices: opts.map((t) => ({ text: t, correct: t === right })),
    solution: `数对先写列，再写行。A 在第 ${col} 列第 ${row} 行，所以是 (${col},${row})。`,
  }
})

export const u5: Unit = {
  id: 'u5',
  name: '方向迷宫',
  sub: '第五单元 · 方向与位置',
  icon: '🧭',
  gens: [g5Pair, g5Read, g5Move, g5Direction, g5Grid],
}
