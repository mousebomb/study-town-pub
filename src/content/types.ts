import type { Question } from '../game/types'

export type Generator = () => Question

export interface Unit {
  id: string
  /** 关卡名，如「大数城堡」 */
  name: string
  /** 教材单元名，如「第一单元 · 认识更大的数」 */
  sub: string
  icon: string
  gens: Generator[]
}

export interface ContentPack {
  id: string
  title: string
  units: Unit[]
}
