import { useState } from 'react'

/**
 * 统一图标：优先用生图素材，加载失败退回 emoji。
 * 实际显示尺寸由 .icon-img 的 1.25em 决定，会跟着周围字号缩放；
 * 这里的 size 只是 CSS 加载前的兜底尺寸。
 */
const ICONS = {
  coin: { file: 'assets/ui/coin.webp', emoji: '🪙', label: '金币' },
  star: { file: 'assets/ui/star.webp', emoji: '⭐', label: '星星' },
  dice: { file: 'assets/ui/dice.webp', emoji: '🎲', label: '骰子' },
  lock: { file: 'assets/ui/lock.webp', emoji: '🔒', label: '未解锁' },
  wardrobe: { file: 'assets/ui/nav-wardrobe.webp', emoji: '👗', label: '衣柜' },
  pet: { file: 'assets/ui/nav-pet.webp', emoji: '🐾', label: '宠物' },
  room: { file: 'assets/ui/nav-room.webp', emoji: '🛋️', label: '房间' },
  mistakes: { file: 'assets/ui/nav-mistakes.webp', emoji: '📕', label: '错题本' },
  settings: { file: 'assets/ui/nav-settings.webp', emoji: '⚙️', label: '设置' },
} as const

export type IconName = keyof typeof ICONS

export default function Icon({
  name,
  size = 20,
  alt,
}: {
  name: IconName
  size?: number
  alt?: string
}) {
  const [broken, setBroken] = useState(false)
  const icon = ICONS[name]

  if (broken) {
    return (
      <span className="icon-emoji" style={{ fontSize: Math.round(size * 0.85) }} aria-hidden={!alt}>
        {icon.emoji}
      </span>
    )
  }

  return (
    <img
      className="icon-img"
      src={`${import.meta.env.BASE_URL}${icon.file}`}
      width={size}
      height={size}
      alt={alt ?? ''}
      loading="lazy"
      onError={() => setBroken(true)}
    />
  )
}
