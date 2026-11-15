import type { Unit } from '../types'
import { pick, rnd, withUnit } from './util'

/**
 * 直线、射线、线段。
 * 教材上的事实就那几条，靠「换问法」扩量：正向描述选类型、反向问端点、
 * 生活情境辨认。不是加难度，是让同一个知识点换几种面貌出现。
 */
const LINE_BANK = [
  /* ---- 正向：描述特征，选是哪种线 ---- */
  { q: '（ ）可以向两端无限延长。', right: '直线', opts: ['直线', '射线', '线段'] },
  { q: '（ ）只有一个端点。', right: '射线', opts: ['直线', '射线', '线段'] },
  { q: '（ ）有两个端点，可以量出长度。', right: '线段', opts: ['直线', '射线', '线段'] },
  { q: '下面哪种线没有端点？（ ）', right: '直线', opts: ['直线', '射线', '线段'] },
  { q: '直线上两点之间的一段叫做（ ）。', right: '线段', opts: ['直线', '射线', '线段'] },
  { q: '把线段的一端无限延长，得到的是（ ）。', right: '射线', opts: ['直线', '射线', '线段'] },
  { q: '把线段的两端无限延长，得到的是（ ）。', right: '直线', opts: ['直线', '射线', '线段'] },
  { q: '手电筒射出的光线可以看作（ ）。', right: '射线', opts: ['直线', '射线', '线段'] },
  { q: '两点之间（ ）最短。', right: '线段', opts: ['直线', '射线', '线段'] },

  /* ---- 反向：问端点个数 / 条数 ---- */
  { q: '线段有（ ）个端点。', right: '2', opts: ['0', '1', '2'] },
  { q: '射线有（ ）个端点。', right: '1', opts: ['0', '1', '2'] },
  { q: '直线有（ ）个端点。', right: '没有', opts: ['没有', '1 个', '2 个'] },
  { q: '过一点可以画（ ）条直线。', right: '无数', opts: ['1', '2', '无数'] },
  { q: '过两点可以画（ ）条直线。', right: '1', opts: ['1', '2', '无数'] },
  { q: '过两点可以画（ ）条线段。', right: '1', opts: ['1', '2', '无数'] },
]

/** 直线、射线、线段的特征 */
const g2Line = withUnit('u2', () => {
  const it = pick(LINE_BANK)
  return {
    tag: '线与角',
    stem: it.q,
    choices: it.opts.map((t) => ({ text: t, correct: t === it.right })),
    row: true,
    solution: `直线没有端点，可以向两端无限延长；射线只有一个端点；线段有两个端点，能量出长度。\n所以答案是：${it.right}。`,
  }
})

const ANGLE_KINDS = ['锐角', '直角', '钝角', '平角', '周角'] as const

/** 角的分类 */
const g2AngleType = withUnit('u2', () => {
  const kind = pick(ANGLE_KINDS)
  const deg = {
    锐角: rnd(15, 85),
    直角: 90,
    钝角: rnd(95, 175),
    平角: 180,
    周角: 360,
  }[kind]
  return {
    tag: '角的分类',
    stem: `一个角是 <b>${deg}°</b>，它是（ ）。`,
    choices: ANGLE_KINDS.map((t) => ({ text: t, correct: t === kind })),
    solution: `小于 90° 是锐角，等于 90° 是直角，大于 90° 小于 180° 是钝角，等于 180° 是平角，等于 360° 是周角。\n所以 ${deg}° 是${kind}。`,
  }
})

/**
 * 角度计算，三种问法：
 *   1. 两个角正好拼成直角 / 平角 / 周角
 *   2. 用一副三角尺拼角（教材第三单元要求掌握）
 *   3. 钟面整点时针与分针的夹角
 */
const g2AngleCalc = withUnit('u2', () => {
  const mode = pick(['complement', 'triSquare', 'clock'] as const)

  if (mode === 'triSquare') {
    // 一副三角尺（30-60-90 和 45-45-90）两两相拼能得到的全部度数
    const [a, b] = pick([
      [30, 45], // 75°
      [45, 60], // 105°
      [30, 90], // 120°
      [45, 90], // 135°
      [60, 90], // 150°
      [90, 90], // 180°
    ])
    const sum = a + b
    return {
      tag: '三角尺拼角',
      stem: `用一副三角尺，把 <b>${a}°</b> 的角和 <b>${b}°</b> 的角拼在一起，拼成的角是多少度？`,
      unit: '°',
      blanks: [{ answer: String(sum), width: 4 }],
      solution: `两个角拼在一起，度数相加：${a}° + ${b}° = ${sum}°。`,
    }
  }

  if (mode === 'clock') {
    // 只取 1~6 点：7 点以后时针分针的小夹角就不是「点数 × 30°」了
    const h = rnd(1, 6)
    const deg = h * 30
    return {
      tag: '钟面角',
      stem: `钟面一圈是 360°，钟面上有 12 个一样大的大格。<b>${h}</b> 点整时，时针和分针组成的角是多少度？`,
      unit: '°',
      blanks: [{ answer: String(deg), width: 4 }],
      solution: `360° ÷ 12 = 30°，每个大格是 30°。\n${h} 点整时，时针和分针之间有 ${h} 个大格，30° × ${h} = ${deg}°。`,
    }
  }

  const kind = pick(['直角', '平角', '周角'] as const)
  const total = { 直角: 90, 平角: 180, 周角: 360 }[kind]
  const a = rnd(15, total - 15)
  const b = total - a
  return {
    tag: '角度计算',
    stem: `两个角正好组成一个${kind}，其中一个角是 <b>${a}°</b>，另一个角是多少度？`,
    unit: '°',
    blanks: [{ answer: String(b), width: 4 }],
    solution: `${kind}是 ${total}°，另一个角 = ${total}° − ${a}° = ${b}°。`,
  }
})

/** 量角器：读数或判断看内圈还是外圈 */
const g2Protractor = withUnit('u2', () => {
  const mode = pick(['read', 'side'] as const)
  if (mode === 'read') {
    const deg = rnd(10, 170)
    return {
      tag: '量角器',
      stem: `用量角器量角，角的一边与内圈 0 刻度线重合，另一边对着内圈 <b>${deg}</b> 刻度线。这个角是多少度？`,
      unit: '°',
      blanks: [{ answer: String(deg), width: 4 }],
      solution: `量角时“两合一看”：中心点与角的顶点重合，0 刻度线与角的一条边重合，再看另一条边对着的刻度。\n所以这个角是 ${deg}°。`,
    }
  }
  return {
    tag: '量角器',
    stem: '量角时，角的开口向左，应该看量角器的（ ）刻度线。',
    choices: [
      { text: '外圈', correct: true },
      { text: '内圈', correct: false },
    ],
    row: true,
    solution: '角的开口向左看外圈刻度线，开口向右看内圈刻度线。',
  }
})

/**
 * 平行与垂直。
 * 同样靠换问法扩量：定义式填空、生活图形（长方形/正方形）辨认、位置关系判断。
 */
const PARALLEL_BANK = [
  { q: '在同一平面内，不相交的两条直线叫做（ ）。', right: '平行线', opts: ['平行线', '垂线', '相交线'] },
  { q: '两条直线相交成直角时，这两条直线互相（ ）。', right: '垂直', opts: ['平行', '垂直', '重合'] },
  { q: '两条直线相交成（ ）时，这两条直线互相垂直。', right: '直角', opts: ['锐角', '直角', '钝角'] },
  { q: '两条直线互相垂直，它们相交成的四个角都是（ ）。', right: '直角', opts: ['锐角', '直角', '钝角'] },
  { q: '两条平行线之间的距离（ ）。', right: '处处相等', opts: ['处处相等', '越来越宽', '越来越窄'] },
  { q: '两条平行线之间的垂直线段长度（ ）。', right: '都相等', opts: ['都相等', '越靠中间越长', '两头长中间短'] },
  { q: '把两条平行线向两端无限延长，它们（ ）。', right: '永远不会相交', opts: ['永远不会相交', '会在很远的地方相交', '会重合'] },
  { q: '从直线外一点到这条直线所画的线段中，（ ）最短。', right: '垂直线段', opts: ['垂直线段', '斜线段', '任意线段'] },
  { q: '过直线外一点，可以画（ ）条已知直线的垂线。', right: '1', opts: ['1', '2', '无数'] },
  { q: '过直线上一点，可以画（ ）条这条直线的垂线。', right: '1', opts: ['1', '2', '无数'] },
  { q: '一条直线的平行线有（ ）条。', right: '无数', opts: ['1', '2', '无数'] },
  { q: '在同一平面内，两条直线的位置关系有（ ）。', right: '相交和平行', opts: ['相交和平行', '只有相交', '只有平行'] },
  { q: '长方形相邻的两条边互相（ ）。', right: '垂直', opts: ['平行', '垂直', '重合'] },
  { q: '长方形的对边互相（ ）。', right: '平行', opts: ['平行', '垂直', '重合'] },
  { q: '正方形相邻的两条边（ ）。', right: '互相垂直', opts: ['互相平行', '互相垂直', '没有关系'] },
]

/** 平行与垂直 */
const g2Parallel = withUnit('u2', () => {
  const it = pick(PARALLEL_BANK)
  return {
    tag: '平行与垂直',
    stem: it.q,
    choices: it.opts.map((t) => ({ text: t, correct: t === it.right })),
    solution: `同一平面内不相交的两条直线互相平行；相交成直角时互相垂直。\n所以答案是：${it.right}。`,
  }
})

const JUDGE_BANK = [
  { s: '直线比射线长。', right: false, why: '直线和射线都无限长，不能比较长短。' },
  { s: '角的两边越长，角就越大。', right: false, why: '角的大小与两边张开的程度有关，与边的长短无关。' },
  { s: '平角就是一条直线。', right: false, why: '平角是一个角，有顶点和两条边；直线没有端点。' },
  { s: '在同一平面内，不相交的两条直线互相平行。', right: true, why: '这是平行线的定义。' },
  { s: '两条直线相交成直角，这两条直线互相垂直。', right: true, why: '这是垂直的定义。' },
  { s: '从直线外一点到这条直线，垂直线段最短。', right: true, why: '垂直线段就是这点到直线的距离，是最短的。' },
  { s: '过一点只能画一条直线。', right: false, why: '过一点可以画无数条直线，过两点才只能画一条。' },
  { s: '线段是直线上两点之间的一段。', right: true, why: '直线上两点之间的一段就是线段，线段有两个端点。' },
  { s: '经过一点可以画无数条射线。', right: true, why: '从这一点出发，向各个方向都能画射线，有无数条。' },
  {
    s: '两条直线不相交就一定互相平行。',
    right: false,
    why: '少了「在同一平面内」这个前提。不在同一平面内的两条直线，既不相交，也不平行。',
  },
  { s: '两条平行线之间的距离处处相等。', right: true, why: '平行线之间的垂直线段长度都相等，所以距离处处相等。' },
  {
    s: '从直线外一点到这条直线可以画无数条线段，其中垂直线段最短。',
    right: true,
    why: '可以画无数条，量一量会发现垂直线段最短，它的长度就是这点到直线的距离。',
  },
  {
    s: '过直线外一点可以画两条直线与已知直线平行。',
    right: false,
    why: '过直线外一点，只能画一条直线与已知直线平行。',
  },
  { s: '用一副三角尺可以拼出 75° 的角。', right: true, why: '30° + 45° = 75°，一副三角尺上正好有 30° 和 45° 两个角。' },
]

/** 判断对错：线与角的常见易错点 */
const g2Judge = withUnit('u2', () => {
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

export const u2: Unit = {
  id: 'u2',
  name: '线与角森林',
  sub: '第二单元 · 线与角',
  icon: '🌲',
  gens: [g2Line, g2AngleType, g2AngleCalc, g2Protractor, g2Parallel, g2Judge],
}
