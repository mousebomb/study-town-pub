import { useMemo, useState } from 'react'
import { useGame } from '../../game/state'
import { SHOPS, shopItems } from '../../game/items'
import type { Item, SaveData, Slot } from '../../game/types'
import './Shop.css'
import Icon, { type IconName } from '../../components/Icon'

/** 每家店的图标，复用导航图标，不必为 4 家店单独生图 */
const SHOP_ICON: Record<string, IconName> = {
  'shop-basic': 'wardrobe',
  'shop-star': 'star',
  'shop-pet': 'pet',
  'shop-furniture': 'room',
}

/** 两家服装店之间可以原地切换，不用再跑回棋盘踩格子 */
const CLOTHING_SHOP_IDS = ['shop-basic', 'shop-star'] as const
/** 星光衣橱的解锁等级，与棋盘格子上的 unlockLevel 保持一致 */
const STAR_SHOP_LEVEL = 3

/** 穿戴类商品在卡片上的小标签 */
const SLOT_TAG: Record<Slot, string> = {
  outfit: '衣服',
  hair: '发型',
  shoes: '鞋子',
  accessory: '配饰',
}

/**
 * 家具店的分区。家具和墙面件是两种完全不同的摆放方式（一个占地面格子、一个挂墙上），
 * 混在一屏里孩子得从头翻到尾，分开放更好找。
 */
type FurnitureTab = 'ground' | 'wall' | 'surface'

const FURNITURE_TABS: Array<{ id: FurnitureTab; label: string }> = [
  { id: 'ground', label: '家具' },
  { id: 'wall', label: '墙面' },
  { id: 'surface', label: '地板墙纸' },
]

/** 商品种类标签 */
function kindTag(item: Item): string {
  if (item.kind === 'wear' && item.slot) return SLOT_TAG[item.slot]
  if (item.kind === 'furniture') return '家具'
  if (item.kind === 'surface') return item.surface?.target === 'wall' ? '墙纸' : '地面'
  if (item.kind === 'food') return '小零食'
  return item.species ? '领养' : '宠物用品'
}

/** 是否已拥有。食物和玩具是消耗品，永远可以再买 */
function isOwned(save: SaveData, item: Item): boolean {
  if (item.kind === 'food') return false
  if (item.kind === 'wear') return save.wardrobe.owned.includes(item.id)
  if (item.kind === 'furniture' || item.kind === 'surface') return (save.room?.owned ?? []).includes(item.id)
  if (item.kind === 'pet' && item.species) return save.pet?.species === item.species
  return (save.pet?.owned ?? []).includes(item.id)
}

/** 十六进制色转 rgba，用作占位图的柔和底色 */
function tint(hex: string, alpha: number): string {
  const raw = hex.replace('#', '')
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw
  const n = Number.parseInt(full, 16)
  if (full.length !== 6 || Number.isNaN(n)) return `rgba(238, 177, 46, ${alpha})`
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

export default function Shop() {
  const { state, dispatch } = useGame()
  const shop = state.shopId ? SHOPS[state.shopId] : undefined
  const items = shop ? shopItems(shop.id) : []
  const coins = state.save.player.coins

  const [tab, setTab] = useState<FurnitureTab>('ground')
  const isFurnitureShop = shop?.id === 'shop-furniture'
  // 服装店才显示两家店的切换条
  const isClothingShop = shop?.id === 'shop-basic' || shop?.id === 'shop-star'
  const starLocked = state.save.player.level < STAR_SHOP_LEVEL

  // 只有家具店分区；其余三家店照旧一屏列完
  const visible = useMemo(() => {
    if (!isFurnitureShop) return items
    return items.filter((it) => {
      const isWall = it.kind === 'furniture' && it.iso?.layer === 'wall'
      if (tab === 'wall') return isWall
      if (tab === 'surface') return it.kind === 'surface'
      return it.kind === 'furniture' && !isWall
    })
  }, [items, tab, isFurnitureShop])

  return (
    <div className="screen shop-screen">
      <header className="shop-topbar">
        <button
          type="button"
          className="btn btn--ghost btn--sm shop-back"
          onClick={() => dispatch({ type: 'go', scene: 'town' })}
        >
          <span aria-hidden="true">←</span> 返回小镇
        </button>

        <div className="shop-heading">
          <span className="shop-heading-icon" aria-hidden="true">
            {shop ? <Icon name={SHOP_ICON[shop.id] ?? 'star'} size={30} /> : '🏪'}
          </span>
          <div className="shop-heading-text">
            <h1>{shop?.name ?? '商店'}</h1>
            <p>{shop?.desc ?? '店主正在打瞌睡'}</p>
          </div>
        </div>

        <span className="pill">
          <Icon name="coin" size={18} /> <b>{coins}</b>
        </span>
      </header>

      {isClothingShop && (
        <nav className="shop-tabs" role="tablist" aria-label="服装店">
          {CLOTHING_SHOP_IDS.map((id) => {
            const locked = id === 'shop-star' && starLocked
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={shop?.id === id}
                className={`shop-tab${shop?.id === id ? ' is-active' : ''}${locked ? ' is-locked' : ''}`}
                onClick={() => {
                  if (locked) {
                    dispatch({ type: 'toast', message: `星光衣橱要 ${STAR_SHOP_LEVEL} 级才开门` })
                    return
                  }
                  dispatch({ type: 'openShop', shopId: id })
                }}
              >
                {SHOPS[id].name}
                {locked && <small>🔒</small>}
              </button>
            )
          })}
        </nav>
      )}

      {isFurnitureShop && (
        <nav className="shop-tabs" role="tablist" aria-label="家具分区">
          {FURNITURE_TABS.map((t) => {
            const count = items.filter((it) => {
              const isWall = it.kind === 'furniture' && it.iso?.layer === 'wall'
              if (t.id === 'wall') return isWall
              if (t.id === 'surface') return it.kind === 'surface'
              return it.kind === 'furniture' && !isWall
            }).length
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={`shop-tab${tab === t.id ? ' is-active' : ''}`}
                onClick={() => setTab(t.id)}
              >
                {t.label}
                <small>{count}</small>
              </button>
            )
          })}
        </nav>
      )}

      <div className="shop-body">
        {visible.length === 0 ? (
          <div className="shop-empty panel">
            <span aria-hidden="true">🧺</span>
            <p>这家店今天没有开</p>
          </div>
        ) : (
          <div className="shop-grid">
            {visible.map((item, index) => {
              const owned = isOwned(state.save, item)
              const poor = !owned && coins < item.price
              return (
                <article
                  key={item.id}
                  className={`shop-card${owned ? ' is-owned' : ''}`}
                  style={{ animationDelay: `${index * 26}ms` }}
                >
                  {owned && <span className="shop-badge">{item.species ? '已领养' : '已拥有'}</span>}

                  <div
                    className={`shop-thumb${poor ? ' is-poor' : ''}${
                      item.image ? (item.kind === 'wear' ? ' shop-thumb--outfit' : ' shop-thumb--item') : ''
                    }`}
                    style={{ background: tint(item.color, 0.2), borderColor: tint(item.color, 0.45) }}
                  >
                    {item.image ? (
                      <img src={`${import.meta.env.BASE_URL}${item.image}`} alt="" loading="lazy" />
                    ) : (
                      <span className="shop-thumb-emoji" aria-hidden="true">
                        {item.icon}
                      </span>
                    )}
                    {/* 买不起时正中盖一把大锁：光糊一层还能猜出大概，再挡住才真的勾人 */}
                    {poor && (
                      <span className="shop-lock" aria-hidden="true">
                        <img src={`${import.meta.env.BASE_URL}assets/ui/lock-big.webp`} alt="" loading="lazy" />
                      </span>
                    )}
                  </div>

                  <div className="shop-card-head">
                    <h2 className="shop-card-name">{item.name}</h2>
                    <span className="shop-card-tag">{kindTag(item)}</span>
                  </div>
                  <p className="shop-card-desc">{item.desc}</p>

                  <div className="shop-card-foot">
                    <span className="shop-price">
                      <Icon name="coin" size={15} />
                      <b>{item.price}</b>
                    </span>
                    <button
                      type="button"
                      className="btn btn--sm btn--primary shop-buy"
                      disabled={owned || poor}
                      onClick={() => dispatch({ type: 'buy', itemId: item.id })}
                    >
                      {owned ? (item.species ? '已领养' : '已拥有') : poor ? '金币不够' : item.species ? '领养' : '买下'}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
