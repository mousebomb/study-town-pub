import type { BoardCell } from './types'

/**
 * 20 格环形棋盘。
 * 顺序沿着环形排列，第 0 格是「家」，也就是起点。
 */
export const BOARD: BoardCell[] = [
  { id: 0, type: 'start', name: '家', icon: '🏠', desc: '每次经过都能拿到零花钱', image: 'assets/map/building-home.webp' },
  { id: 1, type: 'quiz', name: '大数城堡', icon: '🏰', unitId: 'u1', count: 6 , image: 'assets/map/icon-castle.webp' },
  { id: 2, type: 'chance', name: '幸运风车', icon: '🎡', desc: '运气好就有金币', image: 'assets/map/icon-windmill.webp' },
  { id: 3, type: 'shop', name: '衣衣小铺', icon: '👗', shopId: 'shop-basic', image: 'assets/map/building-shop-basic.webp' },
  { id: 4, type: 'quiz', name: '线与角森林', icon: '🌲', unitId: 'u2', count: 6 , image: 'assets/map/icon-forest.webp' },
  { id: 5, type: 'chest', name: '宝箱', icon: '🎁', desc: '打开看看有什么', image: 'assets/ui/chest.webp' },
  { id: 6, type: 'quiz', name: '乘法工厂', icon: '🏭', unitId: 'u3', count: 6 , image: 'assets/map/icon-factory.webp' },
  { id: 7, type: 'rest', name: '中央公园', icon: '🌳', desc: '歇一会儿，捡到 5 金币', image: 'assets/map/building-park-gate.webp' },
  { id: 8, type: 'shop', name: '宠物店', icon: '🐾', shopId: 'shop-pet', image: 'assets/map/building-pet-shop.webp' },
  { id: 9, type: 'quiz', name: '运算律擂台', icon: '⚔️', unitId: 'u4', count: 6 , image: 'assets/map/icon-arena.webp' },
  { id: 10, type: 'chance', name: '幸运风车', icon: '🎡', desc: '运气好就有金币', image: 'assets/map/icon-windmill.webp' },
  { id: 11, type: 'quiz', name: '方向迷宫', icon: '🧭', unitId: 'u5', count: 6 , image: 'assets/map/icon-maze.webp' },
  {
    id: 12,
    type: 'shop',
    name: '星光衣橱',
    icon: '✨',
    shopId: 'shop-star',
    unlockLevel: 3,
    desc: '升到 3 级才开门',
    image: 'assets/map/building-shop-star.webp',
  },
  { id: 13, type: 'chest', name: '宝箱', icon: '🎁', desc: '打开看看有什么', image: 'assets/ui/chest.webp' },
  {
    id: 14,
    type: 'quiz',
    name: '混合挑战',
    icon: '🌈',
    unitId: 'random',
    count: 4,
    bonus: 1.5,
    desc: '随机抽单元，金币 ×1.5',
    image: 'assets/map/icon-rainbow.webp',
  },
  {
    id: 15,
    type: 'quiz',
    name: '运算律特训',
    icon: '⚔️',
    unitId: 'u4',
    count: 6,
    bonus: 1.2,
    desc: '交换律和结合律，多练几道',
    image: 'assets/map/icon-arena.webp',
  },
  { id: 16, type: 'pet', name: '宠物乐园', icon: '🐈', desc: '去看看小家伙', image: 'assets/pet/cat.webp' },
  {
    id: 17,
    type: 'quiz',
    name: '勇者挑战',
    icon: '🔥',
    unitId: 'random',
    count: 3,
    bonus: 2,
    desc: '只出 3 题，每题更值钱',
    image: 'assets/map/icon-fire.webp',
  },
  { id: 18, type: 'shop', name: '家具店', icon: '🛋️', shopId: 'shop-furniture', image: 'assets/map/building-furniture.webp' },
  { id: 19, type: 'rest', name: '家门', icon: '🚪', desc: '再走一步就回家了', image: 'assets/map/building-home.webp' },
]

export const BOARD_SIZE = BOARD.length

export function getCell(id: number): BoardCell {
  return BOARD[((id % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE]
}

/** 普通答题格按单元分组，混合挑战 / 勇者挑战走随机 */
export const QUIZ_UNITS = ['u1', 'u2', 'u3', 'u4', 'u5']
