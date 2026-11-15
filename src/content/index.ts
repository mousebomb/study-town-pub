import type { Question } from '../game/types'
import type { ContentPack, Generator, Unit } from './types'
import { u1 } from './grade4a/u1-bignum'
import { u2 } from './grade4a/u2-line-angle'
import { u3 } from './grade4a/u3-multiply'
import { u4 } from './grade4a/u4-law'
import { u5 } from './grade4a/u5-position'

export type { ContentPack, Generator, Unit } from './types'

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
 * 出一组题。
 * unitId 传 'random' 时从全部单元随机抽题（混合挑战 / 勇者挑战）。
 * 同一轮里尽量不重复同一个生成器，题目才不会连着出同一类；
 * 抽到已经出过的题干就重抽，避免同一轮里出现一模一样的题。
 */
export function buildQuestions(unitId: string, count: number): Question[] {
  const units = unitId === 'random' ? CONTENT.units : CONTENT.units.filter((u) => u.id === unitId)
  if (units.length === 0) return []

  const pool = units.flatMap((u) => u.gens)
  if (pool.length === 0) return []

  const picked: Question[] = []
  const used = new Set<Generator>()
  const stems = new Set<string>()

  for (let i = 0; i < count; i++) {
    // 先用本轮没出过的生成器，用完了再放开
    const fresh = pool.filter((g) => !used.has(g))
    const candidates = fresh.length > 0 ? fresh : pool
    const gen = candidates[Math.floor(Math.random() * candidates.length)]
    used.add(gen)

    // 重抽有上限：固定题库（比如只有 6 条定义题）抽不出新题时不能死循环
    let q = gen()
    for (let retry = 0; retry < 6 && stems.has(q.html); retry++) q = gen()
    stems.add(q.html)
    picked.push(q)
  }
  return picked
}
