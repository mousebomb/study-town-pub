import { useState } from 'react'
import { useGame } from '../../game/state'
import { ITEMS, getItem } from '../../game/items'
import type { Item } from '../../game/types'
import './Wardrobe.css'
import Icon from '../../components/Icon'

/** public 下的素材路径 */
export function assetUrl(p?: string): string {
  return p ? `${import.meta.env.BASE_URL}${p}` : ''
}

export default function Wardrobe() {
  const { state, dispatch } = useGame()
  const coins = state.save.player.coins
  const owned = state.save.wardrobe.owned
  const equippedId = state.save.wardrobe.equipped.outfit ?? 'outfit-school'

  const [previewId, setPreviewId] = useState(equippedId)
  const preview = getItem(previewId) ?? getItem('outfit-school')!
  const dirty = previewId !== equippedId

  // 全部套装：已拥有的排前面，没买的排后面
  const outfits = ITEMS.filter((it) => it.kind === 'wear' && it.slot === 'outfit').sort((a, b) => {
    const ao = owned.includes(a.id) ? 0 : 1
    const bo = owned.includes(b.id) ? 0 : 1
    return ao - bo || a.price - b.price
  })

  function pick(item: Item) {
    if (!owned.includes(item.id)) {
      dispatch({ type: 'toast', message: '先去商店买这套吧' })
      return
    }
    setPreviewId(item.id)
  }

  function save() {
    dispatch({ type: 'equip', slot: 'outfit', itemId: previewId })
    dispatch({ type: 'toast', message: '换好啦' })
  }

  return (
    <div className="screen wardrobe-screen">
      <header className="topbar">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => dispatch({ type: 'go', scene: 'town' })}>
          ← 返回小镇
        </button>
        <span className="spacer" />
        <h1 className="wardrobe-title">
          <Icon name="wardrobe" size={22} /> 试衣间
        </h1>
        <span className="spacer" />
        <span className="pill">
          <Icon name="coin" size={18} /> <b>{coins}</b>
        </span>
      </header>

      <div className="wardrobe-body">
        <section className="wardrobe-stage" aria-label="角色立绘">
          <div className="wardrobe-glow" aria-hidden="true" />
          {preview.image ? (
            <img className="wardrobe-figure" src={assetUrl(preview.image)} alt={`穿着${preview.name}的角色`} />
          ) : (
            // TODO: 素材缺失时的兜底，正常不会走到
            <div className="wardrobe-figure wardrobe-figure--empty">{preview.icon}</div>
          )}
          <div className="wardrobe-shadow" aria-hidden="true" />
          <div className="wardrobe-caption">
            <span>{preview.name}</span>
            <span className={dirty ? 'is-dirty' : ''}>{dirty ? '还没保存' : '已保存'}</span>
          </div>
        </section>

        <section className="wardrobe-panel">
          <div className="wardrobe-panel-head">
            <h2>衣柜</h2>
            <div className="row">
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => dispatch({ type: 'openShop', shopId: 'shop-basic' })}
              >
                去服装店
              </button>
              <button type="button" className="btn btn--primary btn--sm" onClick={save} disabled={!dirty}>
                保存搭配
              </button>
            </div>
          </div>

          <div className="wardrobe-grid">
            {outfits.map((item) => {
              const isOwned = owned.includes(item.id)
              const isOn = item.id === previewId
              return (
                <button
                  type="button"
                  key={item.id}
                  className={`wardrobe-card${isOn ? ' is-on' : ''}${isOwned ? '' : ' is-locked'}`}
                  onClick={() => pick(item)}
                  aria-pressed={isOn}
                  aria-label={isOwned ? `换上「${item.name}」` : `去商店买「${item.name}」`}
                >
                  <div className={`wardrobe-thumb${isOwned ? '' : ' is-locked'}`} style={{ background: `${item.color}22` }}>
                    {item.image ? (
                      <img src={assetUrl(item.image)} alt="" loading="lazy" />
                    ) : (
                      <span aria-hidden="true">{item.icon}</span>
                    )}
                    {!isOwned && (
                      <span className="wardrobe-lock" aria-hidden="true">
                        <img src={assetUrl('assets/ui/lock-big.webp')} alt="" loading="lazy" />
                      </span>
                    )}
                  </div>
                  <div className="wardrobe-card-foot">
                    <b>{item.name}</b>
                    {isOwned ? (
                      <span className="wardrobe-state">{isOn ? '穿着中' : '已拥有'}</span>
                    ) : (
                      <span className="wardrobe-price">
                        <Icon name="coin" size={13} /> {item.price}
                      </span>
                    )}
                  </div>
                </button>
              )
            })}
          </div>

          <p className="wardrobe-hint">点一下试穿，满意了再保存</p>
        </section>
      </div>
    </div>
  )
}
