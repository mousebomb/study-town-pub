import type { Question } from '../game/types'
import type { ContentPack, Generator, Unit, WeightedGen } from './types'
import { u1 } from './grade4a/u1-bignum'
import { u2 } from './grade4a/u2-line-angle'
import { u3 } from './grade4a/u3-multiply'
import { u4 } from './grade4a/u4-law'
import { u5 } from './grade4a/u5-position'

export type { ContentPack, Generator, Unit, WeightedGen } from './types'

/** 内容包：四年级上册。明年换五年级时整体替换这一层。 */
export const CONTENT: ContentPack = {
  id: 'grade4a',
  title: '四年级上册',
  units: [u1, u2, u3, u4, u5],
}

export function getUnit(unitId: string): Unit | undefined {
  return CONTENT.units.find((u) => u.id === unitId)
}

/**
 * 把单元的生成器摊成一张张「签」：权重几就放几张，普通生成器放一张。
 * 一轮抽题时从签池里不放回地抽，等权生成器最多出现一次，
 * 加了权重的才会重复出现。
 */
function dealTickets(pool: ReadonlyArray<Generator | WeightedGen>): Generator[] {
  const tickets: Generator[] = []
  for (const item of pool) {
    if (typeof item === 'function') {
      tickets.push(item)
      continue
    }
    // 权重取整并保证至少 1，避免配错时把题抽没
    const w = Math.max(1, Math.floor(item.weight))
    for (let k = 0; k < w; k++) tickets.push(item.gen)
  }
  return tickets
}

/**
 * 出一组题。
 * unitId 传 'random' 时从全部单元随机抽题（混合挑战 / 勇者挑战）。
 * 抽签不放回：普通生成器一轮最多出一次，避免连着出同一类；
 * 包了权重的生成器签多，会按权重多出几道。
 * random 模式下权重同样生效——薄弱点本该在混合挑战里多出，这是有意的，
 * 不要在 random 分支里把权重抹平成等权。
 * 抽到已经出过的题干就重抽，避免同一轮里出现一模一样的题。
 */
export function buildQuestions(unitId: string, count: number): Question[] {
  const units = unitId === 'random' ? CONTENT.units : CONTENT.units.filter((u) => u.id === unitId)
  if (units.length === 0) return []

  const pool = units.flatMap((u) => u.gens)
  if (pool.length === 0) return []

  const picked: Question[] = []
  const stems = new Set<string>()
  let tickets = dealTickets(pool)

  for (let i = 0; i < count; i++) {
    // 签池抽空了重新发一轮：单元素组的题量可能不够 count
    if (tickets.length === 0) tickets = dealTickets(pool)
    const gen = tickets.splice(Math.floor(Math.random() * tickets.length), 1)[0]

    // 重抽有上限：固定题库（比如只有 6 条定义题）抽不出新题时不能死循环
    let q = gen()
    for (let retry = 0; retry < 6 && stems.has(q.html); retry++) q = gen()
    stems.add(q.html)
    picked.push(q)
  }
  return picked
}
