import type { Unit } from '../types'
import {
  groupNum,
  makeRoundable,
  pick,
  PLACE_NAME,
  randomDigits,
  readChinese,
  rnd,
  roundByStr,
  shuffle,
  withUnit,
} from './util'

/** 各数位名称，从高到低 */
const POS_NAMES = [
  { p: 7, name: '千万' },
  { p: 6, name: '百万' },
  { p: 5, name: '十万' },
  { p: 4, name: '万' },
  { p: 3, name: '千' },
  { p: 2, name: '百' },
  { p: 1, name: '十' },
  { p: 0, name: '个' },
]

/** 读数：给出数字，从四个读法里选正确的 */
const g1Read = withUnit('u1', () => {
  const len = rnd(6, 9)
  const n = Number(randomDigits(len))
  const right = readChinese(n)
  const wrongs: string[] = []
  let guard = 0
  // 干扰项：随机改动某一位数字后重新读，保证与正确读法不同
  while (wrongs.length < 3 && guard++ < 80) {
    const arr = String(n).split('')
    const pos = rnd(0, len - 1)
    const d = rnd(0, 9)
    if (arr[pos] === String(d)) continue
    arr[pos] = String(d)
    if (arr[0] === '0') continue
    const cand = readChinese(Number(arr.join('')))
    if (cand === right || wrongs.includes(cand)) continue
    wrongs.push(cand)
  }
  const options = shuffle([right, ...wrongs])
  return {
    tag: '读数',
    stem: `下面哪个是 <b>${groupNum(n)}</b> 的正确读法？`,
    choices: options.map((t) => ({ text: t, correct: t === right })),
    solution: `从高位读起：先读亿级，再读万级，最后读个级。\n每级末尾的 0 不读，中间不管有几个 0 都只读一个零。\n所以读作：${right}。`,
  }
})

/** 写数：给出中文读法，写出数字 */
const g1Write = withUnit('u1', () => {
  const len = rnd(6, 9)
  const n = Number(randomDigits(len))
  const read = readChinese(n)
  return {
    tag: '写数',
    stem: `“<b>${read}</b>”写作多少？`,
    blanks: [{ answer: String(n), width: 10 }],
    solution: `从高位写起，按数位顺序写；哪一位上一个单位也没有，就在那一位上写 0。\n所以写作：${n}。`,
  }
})

/** 比较大小：两个大数比一比 */
const g1Compare = withUnit('u1', () => {
  const lenA = rnd(6, 9)
  const a = Number(randomDigits(lenA))
  const kind = pick(['gt', 'lt', 'eq'] as const)
  let b: number
  if (kind === 'eq') {
    b = a
  } else {
    // 一半概率用不同位数，一半概率用相同位数
    const lenB = Math.random() < 0.5 ? lenA : rnd(6, 9)
    do {
      b = Number(randomDigits(lenB))
    } while (b === a)
  }
  const right = a > b ? '>' : a < b ? '<' : '='
  return {
    tag: '比较大小',
    stem: `比较大小：<b>${groupNum(a)}</b> ○ <b>${groupNum(b)}</b>`,
    choices: [
      { text: '>', correct: right === '>' },
      { text: '<', correct: right === '<' },
      { text: '=', correct: right === '=' },
    ],
    row: true,
    solution:
      a === b
        ? '两个数完全相同，所以填 =。'
        : `位数不同时，位数多的数大；位数相同时，从最高位开始一位一位比。\n所以 ${groupNum(a)} ${right} ${groupNum(b)}。`,
  }
})

/** 改写：整万 / 整亿数改写成以万或亿作单位 */
const g1Unit = withUnit('u1', () => {
  const isYi = Math.random() < 0.4
  const measure = isYi ? '亿' : '万'
  const k = isYi ? rnd(1, 999) : rnd(1, 9999)
  const n = k * (isYi ? 1e8 : 1e4)
  return {
    tag: '改写',
    stem: `把 <b>${groupNum(n)}</b> 改写成以“${measure}”为单位的数。`,
    unit: measure,
    blanks: [{ answer: String(k), width: Math.max(3, String(k).length) }],
    solution: `以“${measure}”为单位，去掉末尾的 ${isYi ? 8 : 4} 个 0，再添上“${measure}”字。\n所以是 ${k}${measure}。`,
  }
})

/** 求近似数：省略万位 / 亿位后面的尾数 */
const g1Round = withUnit('u1', () => {
  const isYi = Math.random() < 0.4
  const k = isYi ? 8 : 4
  const measure = isYi ? '亿' : '万'
  const len = isYi ? rnd(9, 12) : rnd(6, 9)
  const s = makeRoundable(len, k)
  const r = roundByStr(s, k)
  return {
    tag: '求近似数',
    stem: `把 <b>${groupNum(s)}</b> 省略${measure}位后面的尾数，约是多少${measure}？`,
    unit: measure,
    blanks: [{ answer: r.keep, width: Math.max(3, r.keep.length) }],
    solution: `看${PLACE_NAME[k - 1]}上的数字，是 ${r.dropped[0]}。\n${r.up ? `满 5，向${measure}位进 1` : '不满 5，直接舍去'}，所以约是 ${r.keep}${measure}。`,
  }
})

/** 数的组成：由几个计数单位组成，求这个数 */
const g1Compose = withUnit('u1', () => {
  // 随机挑三个不同数位，各放 1~9
  const picks = shuffle(POS_NAMES)
    .slice(0, 3)
    .sort((x, y) => y.p - x.p)
  let n = 0
  const parts = picks.map(({ p, name }) => {
    const d = rnd(1, 9)
    n += d * Math.pow(10, p)
    return `${d} 个${name}`
  })
  return {
    tag: '数的组成',
    stem: `一个数由 ${parts.join('、')} 组成，这个数是多少？`,
    blanks: [{ answer: String(n), width: 10 }],
    solution: `把每个计数单位的数按数位写下来，没有数的数位写 0。\n所以这个数是 ${groupNum(n)}。`,
  }
})

export const u1: Unit = {
  id: 'u1',
  name: '大数城堡',
  sub: '第一单元 · 认识更大的数',
  icon: '🏰',
  gens: [g1Read, g1Write, g1Compare, g1Unit, g1Round, g1Compose],
}
