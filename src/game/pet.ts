import type { Item, PetSpecies, PetState } from './types'

/** 宠物品种的展示信息：宠物屋和主界面合照共用 */
export const PET_SPECIES: Record<PetSpecies, { label: string; emoji: string; image: string }> = {
  cat: { label: '布偶猫', emoji: '🐱', image: 'assets/pet/cat.webp' },
  dog: { label: '柯基犬', emoji: '🐶', image: 'assets/pet/dog.webp' },
}

/** 每小时的状态衰减 */
const DECAY_PER_HOUR = { hunger: 4, mood: 3, intimacy: 1 }

/** 按离线时长结算宠物状态衰减，最多补 72 小时 */
export function tickPet(pet: PetState, now = Date.now()): PetState {
  const hours = Math.min(72, Math.max(0, (now - pet.lastTickAt) / 3_600_000))
  if (hours < 0.2) return pet
  return {
    ...pet,
    hunger: clamp(pet.hunger - DECAY_PER_HOUR.hunger * hours),
    mood: clamp(pet.mood - DECAY_PER_HOUR.mood * hours),
    intimacy: clamp(pet.intimacy - DECAY_PER_HOUR.intimacy * hours),
    lastTickAt: now,
  }
}

/** 喂食 / 玩耍：按物品效果加状态 */
export function applyItemEffect(pet: PetState, item: Item, now = Date.now()): PetState {
  const e = item.effect ?? {}
  return {
    ...pet,
    hunger: clamp(pet.hunger + (e.hunger ?? 0)),
    mood: clamp(pet.mood + (e.mood ?? 0)),
    intimacy: clamp(pet.intimacy + (e.intimacy ?? 0)),
    lastFedAt: now,
    lastTickAt: now,
  }
}

/** 宠物当前心情文案，按亲密度和状态给一句 */
export function petMoodText(pet: PetState): string {
  if (pet.hunger < 25) return '肚子咕咕叫……'
  if (pet.mood < 25) return '有点无聊，想玩一会儿'
  if (pet.intimacy >= 80) return '蹭着你的手不肯走'
  if (pet.intimacy >= 50) return '已经很黏你了'
  return '还在慢慢熟悉你'
}

function clamp(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)))
}
