import type { Unit } from '../types'
import { pick, rnd, shuffle, withUnit } from './util'

interface SimpleCase {
  expr: string
  ans: number
  sol: string
}

/** 两位数（12~49），给「拆成 100 ± k」的模板用 */
const twoDigit = () => rnd(12, 49)

/** 13~49 的非整十数：本身是整十的话就没什么可凑的了 */
const notTens = () => {
  let v = rnd(13, 49)
  while (v % 10 === 0) v = rnd(13, 49)
  return v
}

/**
 * 简便计算模板。
 * 覆盖四上「运算律」单元要求掌握的全部凑法，不要只出「凑 100」一种：
 *   拆成 100 ± k 用分配律 / 分配律反向 / 凑整千 125×8 / 凑整百 25×4
 *   凑整十 2×5 / 拆因数 / 加法凑整 / 连减 / 连除 / 分配律正向
 */
const SIMPLE_TEMPLATES: Array<() => SimpleCase> = [
  /* ---------------- 拆成 100 ± k，用乘法分配律 ---------------- */
  () => {
    const a = twoDigit()
    return {
      expr: `${a} × 99`,
      ans: a * 99,
      sol: `${a} × 99 = ${a} × (100 − 1) = ${a * 100} − ${a} = ${a * 99}`,
    }
  },
  () => {
    const a = twoDigit()
    return {
      expr: `${a} × 101`,
      ans: a * 101,
      sol: `${a} × 101 = ${a} × (100 + 1) = ${a * 100} + ${a} = ${a * 101}`,
    }
  },
  () => {
    const a = twoDigit()
    return {
      expr: `${a} × 102`,
      ans: a * 102,
      sol: `${a} × 102 = ${a} × (100 + 2) = ${a * 100} + ${a * 2} = ${a * 102}`,
    }
  },
  () => {
    const a = twoDigit()
    return {
      expr: `${a} × 98`,
      ans: a * 98,
      sol: `${a} × 98 = ${a} × (100 − 2) = ${a * 100} − ${a * 2} = ${a * 98}`,
    }
  },

  /* ---------------- 分配律反向：把一个数看成它乘 1 ---------------- */
  () => {
    const a = twoDigit()
    return {
      expr: `${a} × 99 + ${a}`,
      ans: a * 100,
      sol: `${a} × 99 + ${a} × 1 = ${a} × (99 + 1) = ${a} × 100 = ${a * 100}`,
    }
  },
  () => {
    const a = twoDigit()
    return {
      expr: `${a} × 101 − ${a}`,
      ans: a * 100,
      sol: `${a} × 101 − ${a} × 1 = ${a} × (101 − 1) = ${a} × 100 = ${a * 100}`,
    }
  },
  () => {
    const a = twoDigit()
    return {
      expr: `${a} × 98 + ${a} × 2`,
      ans: a * 100,
      sol: `${a} × 98 + ${a} × 2 = ${a} × (98 + 2) = ${a} × 100 = ${a * 100}`,
    }
  },

  /* ---------------- 凑整百：25 × 4 = 100 ---------------- */
  () => {
    const b = rnd(3, 19)
    return {
      expr: `25 × ${b} × 4`,
      ans: 100 * b,
      sol: `25 × 4 = 100，100 × ${b} = ${100 * b}`,
    }
  },
  () => {
    const b = rnd(3, 19)
    return {
      expr: `4 × ${b} × 25`,
      ans: 100 * b,
      sol: `4 × 25 = 100，100 × ${b} = ${100 * b}`,
    }
  },

  /* ---------------- 凑整千：125 × 8 = 1000 ---------------- */
  () => {
    const b = rnd(3, 9)
    return {
      expr: `125 × ${b} × 8`,
      ans: 1000 * b,
      sol: `125 × 8 = 1000，1000 × ${b} = ${1000 * b}`,
    }
  },
  () => {
    const b = rnd(3, 9)
    return {
      expr: `8 × ${b} × 125`,
      ans: 1000 * b,
      sol: `8 × 125 = 1000，1000 × ${b} = ${1000 * b}`,
    }
  },
  // 125 × 24 这类：把 24 拆成 8 × 3，照样凑成 1000
  () => {
    const b = rnd(3, 9)
    return {
      expr: `125 × ${8 * b}`,
      ans: 1000 * b,
      sol: `${8 * b} 拆成 8 × ${b}：125 × 8 = 1000，1000 × ${b} = ${1000 * b}`,
    }
  },

  /* ---------------- 凑整十：2 × 5 = 10 ---------------- */
  () => {
    const b = notTens()
    return {
      expr: `2 × ${b} × 5`,
      ans: 10 * b,
      sol: `2 × 5 = 10，10 × ${b} = ${10 * b}`,
    }
  },
  () => {
    const b = notTens()
    return {
      expr: `5 × ${b} × 2`,
      ans: 10 * b,
      sol: `5 × 2 = 10，10 × ${b} = ${10 * b}`,
    }
  },
  () => {
    const b = rnd(3, 19)
    return {
      expr: `50 × ${b} × 2`,
      ans: 100 * b,
      sol: `50 × 2 = 100，100 × ${b} = ${100 * b}`,
    }
  },
  () => {
    const b = rnd(3, 19)
    return {
      expr: `20 × ${b} × 5`,
      ans: 100 * b,
      sol: `20 × 5 = 100，100 × ${b} = ${100 * b}`,
    }
  },

  /* ---------------- 加法凑整：三个数里有两个能凑 ------------------ */
  // 凑 100
  () => {
    const a = rnd(11, 89)
    const c = 100 - a
    const b = rnd(11, 89)
    // 三个数打散排列，避免永远「大 + 中 + 小」的固定观感
    const nums = shuffle([a, c, b])
    return {
      expr: `${nums[0]} + ${nums[1]} + ${nums[2]}`,
      ans: 100 + b,
      sol: `${a} + ${c} = 100，100 + ${b} = ${100 + b}`,
    }
  },
  // 凑 1000（三位数补数）
  () => {
    const a = rnd(101, 899)
    const c = 1000 - a
    const b = rnd(101, 899)
    const nums = shuffle([a, c, b])
    return {
      expr: `${nums[0]} + ${nums[1]} + ${nums[2]}`,
      ans: 1000 + b,
      sol: `${a} + ${c} = 1000，1000 + ${b} = ${1000 + b}`,
    }
  },
  // 凑整十
  () => {
    const total = pick([30, 40, 50, 60, 70, 80, 90])
    const a = rnd(11, total - 11)
    const c = total - a
    const b = rnd(11, 89)
    const nums = shuffle([a, c, b])
    return {
      expr: `${nums[0]} + ${nums[1]} + ${nums[2]}`,
      ans: total + b,
      sol: `${a} + ${c} = ${total}，${total} + ${b} = ${total + b}`,
    }
  },

  /* ---------------- 连减：后两个数加起来是整十 / 整百 ---------------- */
  () => {
    const b = rnd(15, 85)
    const c = 100 - b
    const a = rnd(200, 600)
    return {
      expr: `${a} − ${b} − ${c}`,
      ans: a - 100,
      sol: `${b} + ${c} = 100，${a} − 100 = ${a - 100}`,
    }
  },
  () => {
    const total = pick([30, 40, 50, 60, 70])
    const b = rnd(11, total - 11)
    const c = total - b
    const a = rnd(200, 600)
    return {
      expr: `${a} − ${b} − ${c}`,
      ans: a - total,
      sol: `${b} + ${c} = ${total}，${a} − ${total} = ${a - total}`,
    }
  },

  /* ---------------- 连除：后两个除数相乘是整十 / 整百 ---------------- */
  () => {
    const [b, c] = pick([
      [25, 4],
      [125, 8],
      [50, 2],
      [20, 5],
    ])
    const k = rnd(3, 9)
    const a = b * c * k
    return {
      expr: `${a} ÷ ${b} ÷ ${c}`,
      ans: k,
      sol: `${b} × ${c} = ${b * c}，${a} ÷ ${b * c} = ${k}`,
    }
  },

  /* ---------------- 分配律正向：括号里先凑整 ---------------- */
  () => {
    const a = rnd(11, 89)
    const b = 100 - a
    const c = rnd(4, 25)
    return {
      expr: `(${a} + ${b}) × ${c}`,
      ans: 100 * c,
      sol: `${a} + ${b} = 100，100 × ${c} = ${100 * c}`,
    }
  },
  () => {
    const total = pick([30, 40, 50, 60, 70, 80])
    const a = rnd(11, total - 11)
    const b = total - a
    const c = rnd(4, 9)
    return {
      expr: `(${a} + ${b}) × ${c}`,
      ans: total * c,
      sol: `${a} + ${b} = ${total}，${total} × ${c} = ${total * c}`,
    }
  },
  // a × m + c × m：先加括号再乘，比两边各算一次快
  () => {
    const a = rnd(11, 89)
    const c = 100 - a
    const m = rnd(3, 9)
    return {
      expr: `${a} × ${m} + ${c} × ${m}`,
      ans: 100 * m,
      sol: `${a} + ${c} = 100，100 × ${m} = ${100 * m}`,
    }
  },
]

/** 简便计算 */
const g4Simple = withUnit('u4', () => {
  const it = pick(SIMPLE_TEMPLATES)()
  return {
    tag: '简便计算',
    stem: `用简便方法计算：<b>${it.expr}</b> = ?`,
    blanks: [{ answer: String(it.ans), width: String(it.ans).length + 1 }],
    solution: it.sol,
  }
})

const LAW_BANK = [
  { eq: '45 + 56 = 56 + 45', right: '加法交换律' },
  { eq: '128 + 367 = 367 + 128', right: '加法交换律' },
  { eq: '(28 + 45) + 55 = 28 + (45 + 55)', right: '加法结合律' },
  { eq: '37 + 63 + 45 = 37 + (63 + 45)', right: '加法结合律' },
  { eq: '45 + (55 + 28) = (45 + 55) + 28', right: '加法结合律' },
  { eq: 'a + b + c = a + (b + c)', right: '加法结合律' },
  { eq: '25 × 4 = 4 × 25', right: '乘法交换律' },
  { eq: '125 × 8 = 8 × 125', right: '乘法交换律' },
  { eq: '25 × 8 × 4 = 25 × 4 × 8', right: '乘法交换律' },
  { eq: '(25 × 4) × 8 = 25 × (4 × 8)', right: '乘法结合律' },
  { eq: '9 × 125 × 8 = 9 × (125 × 8)', right: '乘法结合律' },
  { eq: '15 × 4 × 25 = 15 × (4 × 25)', right: '乘法结合律' },
  { eq: 'a × b × c = a × (b × c)', right: '乘法结合律' },
  { eq: '(40 + 4) × 25 = 40 × 25 + 4 × 25', right: '乘法分配律' },
  { eq: '12 × (5 + 3) = 12 × 5 + 12 × 3', right: '乘法分配律' },
  { eq: '56 × 99 + 56 = 56 × (99 + 1)', right: '乘法分配律' },
  { eq: '63 × 8 + 37 × 8 = (63 + 37) × 8', right: '乘法分配律' },
  { eq: '(a + b) × c = a × c + b × c', right: '乘法分配律' },
]

/** 判断运用了什么运算律 */
const g4Law = withUnit('u4', () => {
  const it = pick(LAW_BANK)
  const all = ['加法交换律', '加法结合律', '乘法交换律', '乘法结合律', '乘法分配律']
  return {
    tag: '运算律',
    stem: `<b>${it.eq}</b><br>这里运用了什么运算律？`,
    choices: all.map((t) => ({ text: t, correct: t === it.right })),
    solution: `观察等式中数的位置和运算顺序的变化，可以判断是${it.right}。`,
  }
})

interface FillCase {
  stem: string
  ans: number
  sol: string
}

/** 填数模板 */
const FILL_TEMPLATES: Array<() => FillCase> = [
  // a × 99 + a = a × □
  () => {
    const a = twoDigit()
    return {
      stem: `${a} × 99 + ${a} = ${a} × □，□ 里填几？`,
      ans: 100,
      sol: `${a} × 99 + ${a} × 1 = ${a} × (99 + 1) = ${a} × 100，所以填 100。`,
    }
  },
  // (a + □) × 4 = a × 4 + b × 4
  () => {
    const a = rnd(11, 40)
    let b = rnd(11, 40)
    while (b === a) b = rnd(11, 40)
    return {
      stem: `(${a} + □) × 4 = ${a} × 4 + ${b} × 4，□ 里填几？`,
      ans: b,
      sol: `等号右边是 ${a} 和 ${b} 分别乘 4，所以括号里是 ${a} + ${b}，填 ${b}。`,
    }
  },
  // 125 × □ × 8 = 125 × 8 × b
  () => {
    const b = rnd(3, 9)
    return {
      stem: `125 × □ × 8 = 125 × 8 × ${b}，□ 里填几？`,
      ans: b,
      sol: `交换了 □ 和 8 的位置，积不变，所以填 ${b}。`,
    }
  },
  // a × 102 = a × 100 + a × □
  () => {
    const a = twoDigit()
    return {
      stem: `${a} × 102 = ${a} × 100 + ${a} × □，□ 里填几？`,
      ans: 2,
      sol: `102 拆成 100 + 2，${a} 分别乘 100 和 2，所以填 2。`,
    }
  },
  // a × 98 + a × □ = a × 100
  () => {
    const a = twoDigit()
    return {
      stem: `${a} × 98 + ${a} × □ = ${a} × 100，□ 里填几？`,
      ans: 2,
      sol: `98 加上 2 正好是 100，所以填 2。`,
    }
  },
  // a × 101 = a × 100 + □
  () => {
    const a = twoDigit()
    return {
      stem: `${a} × 101 = ${a} × 100 + □，□ 里填几？`,
      ans: a,
      sol: `101 拆成 100 + 1，${a} 要分别乘 100 和 1，所以填 ${a}。`,
    }
  },
  // 25 × b × □ = 100 × b
  () => {
    const b = rnd(3, 19)
    return {
      stem: `25 × ${b} × □ = 100 × ${b}，□ 里填几？`,
      ans: 4,
      sol: `25 × 4 = 100，所以填 4。`,
    }
  },
  // 125 × b × □ = 1000 × b
  () => {
    const b = rnd(3, 9)
    return {
      stem: `125 × ${b} × □ = 1000 × ${b}，□ 里填几？`,
      ans: 8,
      sol: `125 × 8 = 1000，所以填 8。`,
    }
  },
  // n ÷ 25 ÷ 4 = n ÷ □
  () => {
    const k = rnd(3, 9)
    const n = 100 * k
    return {
      stem: `${n} ÷ 25 ÷ 4 = ${n} ÷ □，□ 里填几？`,
      ans: 100,
      sol: `连续除以两个数，等于除以这两个数的积：25 × 4 = 100，所以填 100。`,
    }
  },
]

/** 填数：补全运算律等式 */
const g4Fill = withUnit('u4', () => {
  const it = pick(FILL_TEMPLATES)()
  return {
    tag: '填数',
    stem: it.stem,
    blanks: [{ answer: String(it.ans), width: 3 }],
    solution: it.sol,
  }
})

const JUDGE_BANK = [
  {
    s: '56 × 99 + 56 = 56 × 100',
    right: true,
    why: '56 × 99 + 56 × 1 = 56 × (99 + 1) = 56 × 100，运用乘法分配律。',
  },
  {
    s: '(a + b) × c = a × c + b',
    right: false,
    why: '括号外的 c 要分别乘括号里的两个数，应该是 a × c + b × c。',
  },
  {
    s: '125 × 8 × 25 = 125 × 25 × 8',
    right: true,
    why: '交换了 8 和 25 的位置，积不变，运用乘法交换律。',
  },
  {
    s: 'a − b − c = a − (b − c)',
    right: false,
    why: '连续减去两个数，等于减去这两个数的和：a − (b + c)。',
  },
  {
    s: '25 × 4 ÷ 25 × 4 = 1',
    right: false,
    why: '乘除是同级运算，要从左往右算：(25 × 4) ÷ 25 × 4 = 100 ÷ 25 × 4 = 16。',
  },
  {
    s: 'a ÷ b ÷ c = a ÷ (b × c)',
    right: true,
    why: '连续除以两个数，等于除以这两个数的积。',
  },
  {
    s: 'a × 99 = a × 100 − 1',
    right: false,
    why: '少减了。a × 99 = a × (100 − 1) = a × 100 − a，减掉的应该是 a，不是 1。',
  },
  {
    s: '36 × 101 = 36 × 100 + 100',
    right: false,
    why: '应该加 36 而不是加 100：36 × 101 = 3600 + 36 = 3636。',
  },
  {
    s: 'a − (b + c) = a − b + c',
    right: false,
    why: '去掉括号后两项都要减：a − (b + c) = a − b − c。',
  },
  {
    s: '125 × 8 = 1000，所以 125 × 16 = 2000',
    right: true,
    why: '16 是 8 的 2 倍，一个因数乘 2，积也乘 2：1000 × 2 = 2000。',
  },
  {
    s: '25 × 12 = 25 × 4 × 3',
    right: true,
    why: '把 12 拆成 4 × 3，25 × 4 = 100，100 × 3 = 300，和 25 × 12 相等。',
  },
  {
    s: 'a × b + a × c = a × (b + c)',
    right: true,
    why: '这是乘法分配律反过来用，两边都等于 a 个 (b + c)。',
  },
  {
    s: 'a ÷ b + a ÷ c = a ÷ (b + c)',
    right: false,
    why: '除法没有这样的分配律。可以举反例：12 ÷ 3 + 12 ÷ 4 = 7，而 12 ÷ 7 不是整数。',
  },
  {
    s: '45 × 99 + 45 = 45 × 100',
    right: true,
    why: '45 × 99 + 45 × 1 = 45 × (99 + 1) = 45 × 100 = 4500。',
  },
  {
    s: '(a × b) × c = a × (b × c)',
    right: true,
    why: '这是乘法结合律，只改变运算顺序，不改变结果。',
  },
]

/** 判断对错：运算律易错点 */
const g4Judge = withUnit('u4', () => {
  const it = pick(JUDGE_BANK)
  return {
    tag: '判断对错',
    stem: `<b>${it.s}</b><br>这句话对吗？`,
    choices: [
      { text: '✓ 对', correct: it.right },
      { text: '✗ 错', correct: !it.right },
    ],
    row: true,
    solution: it.why,
  }
})

interface ApplyCase {
  stem: string
  sol: string
}

/** 应用题情境：都是「两样东西的单价加起来正好凑整」，方便用分配律 */
const APPLY_SCENES: Array<(n: number, a: number, b: number) => ApplyCase> = [
  (n, a, b) => ({
    stem: `学校买 <b>${n}</b> 套桌椅，每张桌子 <b>${a}</b> 元，每把椅子 <b>${b}</b> 元。一共要多少元？`,
    sol: `一套桌椅 ${a} + ${b} = ${a + b}（元）。\n${n} 套一共 ${a + b} × ${n} = ${(a + b) * n}（元）。`,
  }),
  (n, a, b) => ({
    stem: `校服上衣每件 <b>${a}</b> 元，裤子每条 <b>${b}</b> 元。买 <b>${n}</b> 套校服一共要多少元？`,
    sol: `一套校服 ${a} + ${b} = ${a + b}（元）。\n${n} 套一共 ${a + b} × ${n} = ${(a + b) * n}（元）。`,
  }),
  (n, a, b) => ({
    stem: `成人票每张 <b>${a}</b> 元，学生票每张 <b>${b}</b> 元。老师买 <b>${n}</b> 张成人票和 <b>${n}</b> 张学生票，一共要多少元？`,
    sol: `1 张成人票加 1 张学生票 ${a} + ${b} = ${a + b}（元）。\n各买 ${n} 张，一共 ${a + b} × ${n} = ${(a + b) * n}（元）。`,
  }),
  (n, a, b) => ({
    stem: `故事书每本 <b>${a}</b> 元，科普书每本 <b>${b}</b> 元。两种书各买 <b>${n}</b> 本，一共要多少元？`,
    sol: `1 本故事书加 1 本科普书 ${a} + ${b} = ${a + b}（元）。\n各买 ${n} 本，一共 ${a + b} × ${n} = ${(a + b) * n}（元）。`,
  }),
]

/** 解决问题：用乘法分配律简算 */
const g4Apply = withUnit('u4', () => {
  // 单价之和凑整十或整百；a、b 的比例控制在 3:7 ~ 7:3，别总是「大 + 小」
  const total = pick([50, 60, 70, 80, 90, 100])
  const lo = Math.round(total * 0.3)
  const hi = Math.round(total * 0.7)
  const a = rnd(lo, hi)
  const b = total - a
  const n = pick([15, 20, 25, 40, 50])
  const scene = pick(APPLY_SCENES)(n, a, b)
  return {
    tag: '解决问题',
    stem: scene.stem,
    unit: '元',
    blanks: [{ answer: String(total * n), width: 6 }],
    solution: scene.sol,
  }
})

export const u4: Unit = {
  id: 'u4',
  name: '运算律擂台',
  sub: '第四单元 · 运算律',
  icon: '⚔️',
  gens: [g4Simple, g4Law, g4Fill, g4Judge, g4Apply],
}
