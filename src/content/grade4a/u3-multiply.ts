import type { Unit } from '../types'
import { pick, rnd, shuffle, withUnit } from './util'

/** 三位数乘两位数竖式计算 */
const g3Multiply = withUnit('u3', () => {
  const a = rnd(112, 986)
  const b = rnd(12, 98)
  const ans = a * b
  return {
    tag: '竖式计算',
    stem: `计算：<b>${a} × ${b}</b> = ?`,
    blanks: [{ answer: String(ans), width: String(ans).length + 1 }],
    solution: `先算 ${a} × ${b % 10}，再算 ${a} × ${Math.floor(b / 10)} 个十，最后把两次的积相加。\n${a} × ${b} = ${ans}。`,
  }
})

/** 估算：把两个因数看成整百、整十 */
const g3Estimate = withUnit('u3', () => {
  const a0 = rnd(2, 9) * 100
  const b0 = rnd(2, 9) * 10
  const a = a0 + rnd(-4, 4)
  const b = b0 + rnd(-4, 4)
  const est = a0 * b0
  const options = shuffle([est, est * 10, est / 10])
  return {
    tag: '估算',
    stem: `估算：<b>${a} × ${b}</b> 大约是多少？`,
    choices: options.map((v) => ({ text: String(v), correct: v === est })),
    solution: `把 ${a} 看成 ${a0}，把 ${b} 看成 ${b0}。\n${a0} × ${b0} = ${est}，所以大约是 ${est}。`,
  }
})

/** 积的变化规律：一个因数不变，另一个因数乘几 */
const g3Rule = withUnit('u3', () => {
  const a = rnd(12, 48)
  const b = rnd(3, 9)
  const k = rnd(2, 9)
  const c = a * b
  return {
    tag: '积的变化',
    stem: `已知 <b>${a} × ${b} = ${c}</b>，那么 <b>${a} × ${b * k}</b> = ?`,
    blanks: [{ answer: String(c * k), width: 6 }],
    solution: `一个因数 ${a} 不变，另一个因数从 ${b} 变成 ${b * k}，乘了 ${k}，积也乘 ${k}。\n所以 ${c} × ${k} = ${c * k}。`,
  }
})

/** 因数中间或末尾有 0 的乘法 */
const g3Zero = withUnit('u3', () => {
  const mode = pick(['mid', 'tail'] as const)
  let a: number
  let b: number
  if (mode === 'mid') {
    // 三位数中间有 0，如 305
    a = rnd(1, 9) * 100 + rnd(1, 9)
    b = rnd(12, 98)
  } else {
    // 两个因数末尾都有 0，如 450 × 30
    a = rnd(12, 98) * 10
    b = rnd(12, 98) * 10
  }
  const ans = a * b
  return {
    tag: mode === 'mid' ? '中间有 0 的乘法' : '末尾有 0 的乘法',
    stem: `计算：<b>${a} × ${b}</b> = ?`,
    blanks: [{ answer: String(ans), width: String(ans).length + 1 }],
    solution:
      mode === 'mid'
        ? `中间有 0 也要和另一个因数分别相乘，不能漏掉。\n${a} × ${b} = ${ans}。`
        : `先把 0 前面的数相乘，再在积的末尾添上两个因数末尾所有的 0。\n${a} × ${b} = ${ans}。`,
  }
})

/** 解决问题：速度×时间、单价×数量 */
const g3Story = withUnit('u3', () => {
  const mode = pick(['speed', 'price'] as const)
  if (mode === 'speed') {
    const v = rnd(60, 120)
    const t = rnd(3, 9)
    return {
      tag: '解决问题',
      stem: `一辆汽车每小时行驶 <b>${v}</b> 千米，从甲地到乙地用了 <b>${t}</b> 小时。甲、乙两地相距多少千米？`,
      unit: '千米',
      blanks: [{ answer: String(v * t), width: 5 }],
      solution: `路程 = 速度 × 时间 = ${v} × ${t} = ${v * t}（千米）。`,
    }
  }
  const p = rnd(15, 98)
  const n = rnd(3, 12)
  return {
    tag: '解决问题',
    stem: `每本笔记本 <b>${p}</b> 元，买 <b>${n}</b> 本一共要多少元？`,
    unit: '元',
    blanks: [{ answer: String(p * n), width: 5 }],
    solution: `总价 = 单价 × 数量 = ${p} × ${n} = ${p * n}（元）。`,
  }
})

/** 不计算比较积的大小 */
const g3Compare = withUnit('u3', () => {
  const a = rnd(12, 48)
  const b = rnd(3, 9)
  const mode = pick(['same', 'lt', 'gt'] as const)
  let left: string
  let right: string
  let ans: string
  let why: string
  if (mode === 'same') {
    left = `${a} × ${b}`
    right = `${b} × ${a}`
    ans = '='
    why = '两个因数交换位置，积不变（乘法交换律）。'
  } else if (mode === 'lt') {
    left = `${a} × ${b}`
    right = `${a} × ${b + 1}`
    ans = '<'
    why = `一个因数相同，另一个因数 ${b} < ${b + 1}，所以左边的积小。`
  } else {
    left = `${a} × ${b}`
    right = `${a} × ${b - 1}`
    ans = '>'
    why = `一个因数相同，另一个因数 ${b} > ${b - 1}，所以左边的积大。`
  }
  return {
    tag: '比较积',
    stem: `不计算，比较大小：<b>${left}</b> ○ <b>${right}</b>`,
    choices: [
      { text: '>', correct: ans === '>' },
      { text: '<', correct: ans === '<' },
      { text: '=', correct: ans === '=' },
    ],
    row: true,
    solution: why,
  }
})

export const u3: Unit = {
  id: 'u3',
  name: '乘法工厂',
  sub: '第三单元 · 乘法',
  icon: '🏭',
  gens: [g3Multiply, g3Estimate, g3Rule, g3Zero, g3Story, g3Compare],
}
