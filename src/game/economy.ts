/**
 * 全部经济数值集中在这里。
 * 试玩后只改这一个文件，不要散落到场景代码里。
 */
export const ECON = {
  /** 普通答题格 */
  quiz: {
    perCorrect: 5,
    fullStarBonus: 15,
    /** 连对奖励：连续答对 streakAt 题后，从第 streakAt+1 题起每题多给 */
    streakBonus: 2,
    streakAt: 3,
  },
  /** 勇者挑战格 */
  boss: {
    perCorrect: 12,
    fullStarBonus: 30,
  },
  /** 错题重练：只给基础奖励，避免刷金币 */
  retry: {
    perCorrect: 3,
  },
  /** 棋盘行走收益 */
  board: {
    /** 经过起点 */
    passStart: 20,
    /** 满一圈 */
    lapBonus: 30,
    /** 休息格捡到的金币 */
    restCoins: 5,
  },
  /** 机会格 */
  chance: {
    plus: [20, 30, 40],
    minus: [-20, -30],
  },
  /** 宝箱格 */
  chest: [20, 30, 40, 60],
  /** 升一级所需经验 */
  levelExp: 100,
  /** 升级奖励金币 */
  levelReward: 50,
} as const

/** 按答对题数计算金币 */
export function quizCoins(correct: number, total: number, bonus = 1): number {
  // 只有勇者挑战（bonus 2）用单独的 boss 定价表；混合挑战（bonus 1.5）仍按普通单价再乘倍率。
  // 这里必须写 >= 2：写成 > 1 会把 1.5 也当成 boss，导致 4 道题给得比 6 道题还多一倍。
  const table = bonus >= 2 ? ECON.boss : ECON.quiz
  const base = correct * table.perCorrect
  const full = correct === total && total > 0 ? table.fullStarBonus : 0
  // 连对奖励按整关答对题数粗算：连续答对 3 题以上，超出部分每题加 2
  const streak =
    'streakBonus' in table
      ? Math.max(0, correct - ECON.quiz.streakAt) * ECON.quiz.streakBonus
      : 0
  return Math.round((base + full + streak) * bonus)
}

/** 星级：3 星满分，错一题 2 星，错两题 1 星，再差 0 星 */
export function stars(correct: number, total: number): number {
  if (total === 0) return 0
  const wrong = total - correct
  if (wrong === 0) return 3
  if (wrong === 1) return 2
  if (wrong === 2) return 1
  return 0
}
