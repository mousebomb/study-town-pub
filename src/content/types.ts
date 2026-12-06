import type { Question } from '../game/types'

export type Generator = () => Question

/** 给生成器加权：权重 3 表示抽签时占 3 份，一轮里最多能出 3 次 */
export interface WeightedGen {
  gen: Generator
  weight: number
}

export interface Unit {
  id: string
  /** 关卡名，如「大数城堡」 */
  name: string
  /** 教材单元名，如「第一单元 · 认识更大的数」 */
  sub: string
  icon: string
  /** 普通函数等权出现一次；包成 WeightedGen 的按权重多出几次 */
  gens: Array<Generator | WeightedGen>
}

export interface ContentPack {
  id: string
  title: string
  units: Unit[]
}
