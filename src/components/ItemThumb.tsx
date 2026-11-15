import { useState } from 'react'
import type { CSSProperties } from 'react'
import type { Item } from '../game/types'

/**
 * 商品 / 家具图标：有生图素材就显示图片，加载失败自动退回 emoji。
 * 尺寸和底色全部交给使用处的 className 决定，这里只管「显示什么」。
 */
export default function ItemThumb({
  item,
  className,
  style,
}: {
  item: Item
  className: string
  style?: CSSProperties
}) {
  const [broken, setBroken] = useState(false)
  const useImage = Boolean(item.image) && !broken

  return (
    <span className={className} style={style} aria-hidden="true">
      {useImage ? (
        <img
          src={`${import.meta.env.BASE_URL}${item.image}`}
          alt=""
          loading="lazy"
          onError={() => setBroken(true)}
        />
      ) : (
        item.icon
      )}
    </span>
  )
}
