import type { Unit } from '../types'
import { pick, rnd, shuffle, withUnit } from './util'

interface SimpleCase {
  expr: string
  ans: number
  sol: string
}

/** 两位数（12~49），给「拆成 100 ± k」的模板用 */
const twoDigit = () => rnd(12, 49)

/**
 * 「先凑整、再乘第三个数」的简算解析。
 * 首尾两个数本来隔着中间那个，要用交换律把它们换到相邻，再用结合律先算。
 * 解析里点出两个律的名字，练习才和辨析题对得上。
 */
const pairSol = (a: number, b: number, k: number) =>
  `先把 ${a} 和 ${b} 换到一起（交换律），再让 ${a} × ${b} = ${a * b} 先算（结合律）：\n${a * b} × ${k} = ${a * b * k}`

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
      sol: pairSol(25, 4, b),
    }
  },
  () => {
    const b = rnd(3, 19)
    return {
      expr: `4 × ${b} × 25`,
      ans: 100 * b,
      sol: pairSol(4, 25, b),
    }
  },

  /* ---------------- 凑整千：125 × 8 = 1000 ---------------- */
  () => {
    const b = rnd(3, 9)
    return {
      expr: `125 × ${b} × 8`,
      ans: 1000 * b,
      sol: pairSol(125, 8, b),
    }
  },
  () => {
    const b = rnd(3, 9)
    return {
      expr: `8 × ${b} × 125`,
      ans: 1000 * b,
      sol: pairSol(8, 125, b),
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
      sol: pairSol(2, 5, b),
    }
  },
  () => {
    const b = notTens()
    return {
      expr: `5 × ${b} × 2`,
      ans: 10 * b,
      sol: pairSol(5, 2, b),
    }
  },
  () => {
    const b = rnd(3, 19)
    return {
      expr: `50 × ${b} × 2`,
      ans: 100 * b,
      sol: pairSol(50, 2, b),
    }
  },
  () => {
    const b = rnd(3, 19)
    return {
      expr: `20 × ${b} × 5`,
      ans: 100 * b,
      sol: pairSol(20, 5, b),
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

/* ============================================================
 * 乘法交换律 / 结合律专项
 * 教材里两个律连着讲，孩子最常见的错是只记住「乘法有规律」，
 * 分不清「换位置」和「加括号」。这几个生成器就是针对这个。
 * ============================================================ */

/** 一乘就凑整的配对，教材点名的就这几组 */
const MUL_PAIRS: Array<[number, number]> = [
  [25, 4],
  [125, 8],
  [50, 2],
  [20, 5],
  [500, 2],
  [25, 8],
  [125, 4],
  [4, 50],
  [5, 2],
]

/**
 * 交换律 vs 结合律辨析。
 * 只给两个选项，不掺加法律和分配律——选项一多，孩子靠排除法就能蒙对，
 * 反而测不出她到底懂不懂。判据固定成一句话：
 * 位置变了、括号没变 → 交换律；位置没变、括号变了 → 结合律。
 */
const g4MulLaw = withUnit('u4', () => {
  const [x, y] = pick(MUL_PAIRS)
  const z = notTens()
  const form = pick([
    'twoSwap',
    'threeSwapLast',
    'threeSwapFirst',
    'assocNoBracket',
    'assocLeft',
    'assocRight',
  ] as const)

  let eq: string
  let right: 'swap' | 'assoc'
  let why: string

  switch (form) {
    case 'twoSwap':
      eq = `${x} × ${y} = ${y} × ${x}`
      right = 'swap'
      why = `两个乘数还是 ${x} 和 ${y}，只是换了位置，积不变。`
      break
    case 'threeSwapLast':
      eq = `${x} × ${y} × ${z} = ${x} × ${z} × ${y}`
      right = 'swap'
      why = `乘数还是 ${x}、${y}、${z}，只是 ${y} 和 ${z} 换了位置，没有出现新的括号。\n这类题在作业里一般判为交换律；想凑整时再配合结合律把两个乘数括起来。`
      break
    case 'threeSwapFirst':
      eq = `${x} × ${y} × ${z} = ${y} × ${x} × ${z}`
      right = 'swap'
      why = `只把 ${x} 和 ${y} 调换了位置，其余都没动。`
      break
    case 'assocNoBracket':
      eq = `${x} × ${y} × ${z} = ${x} × (${y} × ${z})`
      right = 'assoc'
      why = `乘数的顺序完全没变，只是右边加了括号，先算 ${y} × ${z}，改变了运算顺序。`
      break
    case 'assocLeft':
      eq = `(${x} × ${y}) × ${z} = ${x} × (${y} × ${z})`
      right = 'assoc'
      why = `乘数的顺序完全没变，括号从左边挪到了右边，先算的换成了 ${y} × ${z}。`
      break
    default:
      eq = `${x} × (${y} × ${z}) = (${x} × ${y}) × ${z}`
      right = 'assoc'
      why = `乘数的顺序完全没变，括号从右边挪到了左边，先算的换成了 ${x} × ${y}。`
      break
  }

  return {
    tag: '交换律与结合律',
    stem: `<b>${eq}</b><br>这里运用了哪个运算律？`,
    choices: [
      { text: '乘法交换律', correct: right === 'swap' },
      { text: '乘法结合律', correct: right === 'assoc' },
    ],
    solution: `${why}\n判断口诀：位置变了、括号没变 → 交换律；位置没变、括号变了 → 结合律。`,
  }
})

/** 交换律 / 结合律填数，补的是两边等式互相「对位」的能力 */
const g4MulFill = withUnit('u4', () => {
  const [x, y] = pick(MUL_PAIRS)
  const k = notTens()
  const mode = pick(['swapTwo', 'tail', 'split', 'bracket', 'front'] as const)

  switch (mode) {
    case 'swapTwo':
      return {
        tag: '运算律填数',
        stem: `${x} × ${y} = ${y} × □`,
        blanks: [{ answer: String(x), width: 3 }],
        solution: `交换律：两个乘数换位置，积不变。右边缺的就是 ${x}。`,
      }
    case 'tail':
      return {
        tag: '运算律填数',
        stem: `${x} × ${y} × ${k} = ${x} × (${y} × □)`,
        blanks: [{ answer: String(k), width: 3 }],
        solution: `两边乘的数一样，右边只是加了括号改变运算顺序，所以 □ 里填 ${k}。`,
      }
    case 'split':
      // 把 y × k 拆成两个数相乘，凑出能和 x 配对的那个
      return {
        tag: '运算律填数',
        stem: `${x} × ${y * k} = ${x} × □ × ${k}`,
        blanks: [{ answer: String(y), width: 3 }],
        solution: `${y * k} 拆成 ${y} × ${k}，所以 □ 里填 ${y}。\n这样 ${x} × ${y} = ${x * y}，再乘 ${k} 就好算了。`,
      }
    case 'bracket':
      return {
        tag: '运算律填数',
        stem: `${x} × (${y} × ${k}) = (${x} × □) × ${k}`,
        blanks: [{ answer: String(y), width: 3 }],
        solution: `括号从右边挪到左边，乘数一个都没少，缺的是 ${y}。`,
      }
    default:
      return {
        tag: '运算律填数',
        stem: `□ × ${y} × ${k} = ${x} × ${k} × ${y}`,
        blanks: [{ answer: String(x), width: 3 }],
        solution: `右边是 ${x} × ${k} × ${y}，左边只差 ${x} 没露出来，所以填 ${x}。`,
      }
  }
})

/** 只用交换律和结合律的简算，不掺分配律，专练「先找能凑整的两个」 */
const g4MulSimple = withUnit('u4', () => {
  const [x, y] = pick(MUL_PAIRS)
  const p = x * y
  const mode = pick(['swapMiddle', 'adjacent', 'doublePair'] as const)

  if (mode === 'doublePair') {
    const [a, b] = pick([
      [4, 25],
      [2, 50],
      [20, 5],
      [25, 4],
    ])
    const [c, d] = pick([
      [8, 125],
      [4, 25],
      [2, 50],
      [50, 2],
    ])
    // 两对数字不能撞车，否则打散后看不出一对一对
    if (new Set([a, b, c, d]).size === 4) {
      const ans = a * b * c * d
      return {
        tag: '乘法简算',
        stem: `用简便方法计算：<b>${a} × ${c} × ${b} × ${d}</b>`,
        blanks: [{ answer: String(ans), width: String(ans).length + 1 }],
        solution: `把能凑整的两个先配成一对：\n${a} × ${b} = ${a * b}，${c} × ${d} = ${c * d}，\n${a * b} × ${c * d} = ${ans}。`,
      }
    }
  }

  if (mode === 'adjacent') {
    const k = notTens()
    return {
      tag: '乘法简算',
      stem: `用简便方法计算：<b>${x} × ${y} × ${k}</b>`,
      blanks: [{ answer: String(p * k), width: String(p * k).length + 1 }],
      solution: `${x} × ${y} = ${p}，\n${p} × ${k} = ${p * k}。`,
    }
  }

  // 中间隔着第三个数：先把两个能凑整的换到一起，再相乘
  const k = notTens()
  return {
    tag: '乘法简算',
    stem: `用简便方法计算：<b>${x} × ${k} × ${y}</b>`,
    blanks: [{ answer: String(p * k), width: String(p * k).length + 1 }],
    solution: `${x} 和 ${y} 隔着 ${k}，先把它们换到一起（交换律）：\n${x} × ${y} × ${k}\n再让 ${x} × ${y} = ${p} 先算（结合律）：\n${p} × ${k} = ${p * k}。`,
  }
})

/* ============================================================
 * 交换律 + 分配律：公因数位置不对齐
 * 典型：85 × 82 + 82 × 15 = 82 × (85 + 15)
 * 上面几个生成器里的 a × m + c × m，公因数都在末位，位置已经对好，
 * 孩子不用动位置就能看出来。一到「公因数一前一后」，往往就找不到它了，
 * 这里专练「先交换、再提取」这一步。
 * ============================================================ */

/** 公因数：两位数，跳过整十，避免一眼就能口算 */
const commonFactor = () => {
  let v = rnd(11, 99)
  while (v % 10 === 0) v = rnd(11, 99)
  return v
}

const g4SwapDist = withUnit('u4', () => {
  const m = commonFactor()
  const mode = pick(['add', 'sub', 'three'] as const)

  // 两加一减一：a × m + m × c，a + c 凑整十 / 整百
  if (mode === 'add') {
    const total = pick([100, 100, 60, 70, 80, 90])
    let a = rnd(11, total - 11)
    while (a === m || total - a === m) a = rnd(11, total - 11)
    const c = total - a
    return {
      tag: '交换律与分配律',
      stem: `用简便方法计算：<b>${a} × ${m} + ${m} × ${c}</b>`,
      blanks: [{ answer: String(total * m), width: String(total * m).length + 1 }],
      solution:
        `两个乘法里都有 ${m}，只是位置不一样。先把 ${a} × ${m} 换成 ${m} × ${a}（交换律），\n` +
        `${m} × ${a} + ${m} × ${c} = ${m} × (${a} + ${c})（分配律）\n` +
        `= ${m} × ${total} = ${total * m}。`,
    }
  }

  // 减法同理：a × m − m × c，a − c 是整十
  if (mode === 'sub') {
    const diff = pick([10, 20, 30, 40, 50])
    let c = rnd(11, 88 - diff)
    while (c === m || c + diff === m) c = rnd(11, 88 - diff)
    const a = c + diff
    return {
      tag: '交换律与分配律',
      stem: `用简便方法计算：<b>${a} × ${m} − ${m} × ${c}</b>`,
      blanks: [{ answer: String(diff * m), width: String(diff * m).length + 1 }],
      solution:
        `两个乘法里都有 ${m}，先把 ${a} × ${m} 换成 ${m} × ${a}（交换律），\n` +
        `${m} × ${a} − ${m} × ${c} = ${m} × (${a} − ${c})（分配律）\n` +
        `= ${m} × ${diff} = ${diff * m}。`,
    }
  }

  // 三个乘法项都含 m，其中一个位置不对：合并成 100 个 m
  let a = 0
  let b = 0
  let c = 0
  do {
    a = rnd(15, 40)
    b = rnd(15, 85 - a)
    c = 100 - a - b
  } while (a === m || b === m || c === m || a === b || b === c || a === c)

  return {
    tag: '交换律与分配律',
    stem: `用简便方法计算：<b>${a} × ${m} + ${b} × ${m} + ${m} × ${c}</b>`,
    blanks: [{ answer: String(100 * m), width: String(100 * m).length + 1 }],
    solution:
      `三个乘法里都有 ${m}，先把 ${a} × ${m} 换成 ${m} × ${a}（交换律），\n` +
      `${m} × (${a} + ${b} + ${c})（分配律）\n` +
      `= ${m} × 100 = ${100 * m}。`,
  }
})

/* ---------------- 面积 ---------------- */

/** 长方形面积：长宽都挑成能凑整的，算面积顺便练简算 */
const RECT_CASES = [
  { len: 25, wid: 16, hint: '25 × 4 = 100，把 16 拆成 4 × 4' },
  { len: 25, wid: 24, hint: '25 × 4 = 100，把 24 拆成 4 × 6' },
  { len: 25, wid: 32, hint: '25 × 4 = 100，把 32 拆成 4 × 8' },
  { len: 125, wid: 8, hint: '125 × 8 = 1000' },
  { len: 125, wid: 16, hint: '125 × 8 = 1000，16 里有 2 个 8' },
  { len: 50, wid: 12, hint: '50 × 2 = 100，把 12 拆成 2 × 6' },
  { len: 50, wid: 24, hint: '50 × 2 = 100，把 24 拆成 2 × 12' },
  { len: 20, wid: 15, hint: '20 × 5 = 100，把 15 拆成 3 × 5' },
]

/**
 * L 形组合图形：整体 W×H 的长方形，右上角挖掉 gw×gh。
 * 四条关键边用制图标准标注：延伸线从图形边引出，尺寸线两端画 45° 短斜线，
 * 数字压在尺寸线外侧——这样孩子一眼就能看出每个数对应哪条边。
 */
function lShapeSVG(W: number, H: number, gw: number, gh: number): string {
  const S = 260 // 画布宽
  const pad = 58 // 四周留给尺寸标注
  const scale = Math.min((S - pad * 2) / W, (S - pad * 2) / H)
  const w = W * scale
  const h = H * scale
  const cw = gw * scale
  const ch = gh * scale
  const x0 = pad
  const y0 = pad
  const x1 = x0 + w
  const y1 = y0 + h
  const nx = x1 - cw // 缺口左侧的竖边

  const DIM = '#9a8b7f' // 尺寸线
  const EXT = '#c9bfb5' // 延伸线
  const TXT = '#5b6b82' // 尺寸数字

  // 制图里代替箭头：45° 短斜线
  const tick = (x: number, y: number) =>
    `<line x1="${x - 4}" y1="${y + 4}" x2="${x + 4}" y2="${y - 4}" stroke="${DIM}" stroke-width="1.2"/>`

  // 白描边让数字压在线上也能看清
  const label = (x: number, y: number, text: string, rotate = false) =>
    `<text x="${x}" y="${y}" font-size="13" fill="${TXT}" text-anchor="middle"` +
    (rotate ? ` transform="rotate(-90 ${x} ${y})"` : '') +
    ` paint-order="stroke" stroke="#fff" stroke-width="4" stroke-linejoin="round">${text}</text>`

  /** 水平尺寸：两条延伸线 + 尺寸线 + 两端斜线 + 数字（dy 控制数字在线上方还是下方） */
  const hDim = (a: number, b: number, y: number, extFrom: number, extTo: number, text: string, dy: number) =>
    `<line x1="${a}" y1="${extFrom}" x2="${a}" y2="${extTo}" stroke="${EXT}" stroke-width="1"/>` +
    `<line x1="${b}" y1="${extFrom}" x2="${b}" y2="${extTo}" stroke="${EXT}" stroke-width="1"/>` +
    `<line x1="${a}" y1="${y}" x2="${b}" y2="${y}" stroke="${DIM}" stroke-width="1"/>` +
    tick(a, y) +
    tick(b, y) +
    label((a + b) / 2, y + dy, text)

  /** 垂直尺寸：dx 控制数字在尺寸线哪一侧 */
  const vDim = (a: number, b: number, x: number, extFrom: number, extTo: number, text: string, dx: number) =>
    `<line x1="${extFrom}" y1="${a}" x2="${extTo}" y2="${a}" stroke="${EXT}" stroke-width="1"/>` +
    `<line x1="${extFrom}" y1="${b}" x2="${extTo}" y2="${b}" stroke="${EXT}" stroke-width="1"/>` +
    `<line x1="${x}" y1="${a}" x2="${x}" y2="${b}" stroke="${DIM}" stroke-width="1"/>` +
    tick(x, a) +
    tick(x, b) +
    label(x + dx, (a + b) / 2, text, true)

  // 从左上角顺时针一圈画成 L 形
  const points = [
    [x0, y0],
    [nx, y0],
    [nx, y0 + ch],
    [x1, y0 + ch],
    [x1, y1],
    [x0, y1],
  ]
    .map(([a, b]) => `${a},${b}`)
    .join(' ')

  const VH = Math.max(200, y1 + pad)

  return `<svg viewBox="0 0 ${S} ${VH}" width="300" height="${Math.round((VH / S) * 300)}" role="img" aria-label="L 形图形">` +
    `<polygon points="${points}" fill="#ffe8de" stroke="#ff6b3d" stroke-width="2" stroke-linejoin="round"/>` +
    // 底边 W：尺寸线在下方，数字放线下面
    hDim(x0, x1, y1 + 24, y1, y1 + 26, `${W} 米`, 16) +
    // 缺口宽 gw：尺寸线在上方，数字放线上面
    hDim(nx, x1, y0 - 24, y0, y0 - 26, `${gw} 米`, -14) +
    // 左边 H：尺寸线在左侧，数字放更左边
    vDim(y0, y1, x0 - 24, x0, x0 - 26, `${H} 米`, -13) +
    // 缺口高 gh：尺寸线在右侧，数字放更右边
    vDim(y0, y0 + ch, x1 + 24, x1, x1 + 26, `${gh} 米`, 13) +
    '</svg>'
}

/**
 * 面积计算。四种形态：
 *   1. 长方形：长宽凑整，算面积就是一次简算
 *   2. 正方形：边长平方
 *   3. 铺地砖：一块面积 × 块数
 *   4. L 形组合图形：整块减缺口，或者切成两块加起来
 */
const g4Area = withUnit('u4', () => {
  const mode = pick(['rect', 'square', 'tiles', 'lshape'] as const)

  if (mode === 'rect') {
    const { len, wid, hint } = pick(RECT_CASES)
    return {
      tag: '面积计算',
      stem: `一块长方形菜地，长 <b>${len}</b> 米，宽 <b>${wid}</b> 米。它的面积是多少平方米？`,
      unit: '平方米',
      blanks: [{ answer: String(len * wid), width: String(len * wid).length + 1 }],
      solution: `长方形面积 = 长 × 宽 = ${len} × ${wid}。\n${hint}，\n所以面积是 ${len * wid} 平方米。`,
    }
  }

  if (mode === 'square') {
    const side = pick([15, 20, 25, 30, 40, 50])
    return {
      tag: '面积计算',
      stem: `一个正方形花坛，边长 <b>${side}</b> 米。它的面积是多少平方米？`,
      unit: '平方米',
      blanks: [{ answer: String(side * side), width: String(side * side).length + 1 }],
      solution: `正方形面积 = 边长 × 边长 = ${side} × ${side} = ${side * side}（平方米）。`,
    }
  }

  if (mode === 'tiles') {
    const { s, n } = pick([
      { s: 25, n: 16 },
      { s: 20, n: 25 },
      { s: 50, n: 40 },
    ])
    const one = s * s
    const area = one * n
    return {
      tag: '面积计算',
      stem: `一块正方形地砖，边长 <b>${s}</b> 分米。这样的地砖 <b>${n}</b> 块，一共铺多少平方分米？`,
      unit: '平方分米',
      blanks: [{ answer: String(area), width: String(area).length + 1 }],
      solution: `先算一块：${s} × ${s} = ${one}（平方分米）。\n${n} 块一共 ${one} × ${n} = ${area}（平方分米）。`,
    }
  }

  // L 形：整体减去缺口，或者切成两块
  const W = pick([30, 40, 50])
  const H = pick([20, 30, 40])
  const gw = pick([10, 20])
  const gh = pick([10, 15])
  const whole = W * H
  const cut = gw * gh
  const area = whole - cut
  const left = (W - gw) * H
  const right = gw * (H - gh)

  return {
    tag: '面积计算',
    stem: `下图是一块地（单位：米），它的面积是多少平方米？${lShapeSVG(W, H, gw, gh)}`,
    unit: '平方米',
    blanks: [{ answer: String(area), width: String(area).length + 1 }],
    solution: `方法一：先当成一整块长方形，再减掉缺的一角。\n${W} × ${H} = ${whole}，${gw} × ${gh} = ${cut}，${whole} − ${cut} = ${area}（平方米）。\n方法二：竖着切成两块长方形。\n左边 ${W - gw} × ${H} = ${left}，右边 ${gw} × ${H - gh} = ${right}，${left} + ${right} = ${area}（平方米）。`,
  }
})

export const u4: Unit = {
  id: 'u4',
  name: '运算律擂台',
  sub: '第四单元 · 运算律',
  icon: '⚔️',
  gens: [
    g4Simple,
    g4Law,
    g4MulLaw,
    g4Fill,
    g4MulFill,
    g4MulSimple,
    // 公因数位置不对齐是当前薄弱点，签数加到 3，一轮里能多出几道
    { gen: g4SwapDist, weight: 3 },
    g4Judge,
    g4Apply,
    g4Area,
  ],
}
