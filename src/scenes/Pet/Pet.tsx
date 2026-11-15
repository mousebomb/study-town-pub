import { useState } from 'react'
import { useGame } from '../../game/state'
import { ITEMS, getItem } from '../../game/items'
import { petMoodText } from '../../game/pet'
import type { Item, PetSpecies } from '../../game/types'
import './Pet.css'
import Icon from '../../components/Icon'
import ItemThumb from '../../components/ItemThumb'

/** 物种展示信息 */
const SPECIES: Record<PetSpecies, { label: string; emoji: string; image: string }> = {
  cat: { label: '布偶猫', emoji: '🐱', image: 'assets/pet/cat.webp' },
  dog: { label: '柯基犬', emoji: '🐶', image: 'assets/pet/dog.webp' },
}

/** 可领养的宠物：带 species 的宠物商品 */
const ADOPTABLE = ITEMS.filter((it) => it.kind === 'pet' && it.species)

const EFFECT_LABEL = { hunger: '饱食', mood: '心情', intimacy: '亲密' } as const

/** 把食物效果拼成一句话 */
function effectText(item: Item): string {
  const e = item.effect
  if (!e) return item.desc
  const parts: string[] = []
  if (e.hunger) parts.push(`${EFFECT_LABEL.hunger} +${e.hunger}`)
  if (e.mood) parts.push(`${EFFECT_LABEL.mood} +${e.mood}`)
  if (e.intimacy) parts.push(`${EFFECT_LABEL.intimacy} +${e.intimacy}`)
  return parts.length > 0 ? parts.join(' · ') : item.desc
}

export default function Pet() {
  const { state, dispatch } = useGame()

  return (
    <div className="screen pet-screen">
      <header className="topbar">
        <button
          type="button"
          className="btn btn--icon"
          onClick={() => dispatch({ type: 'go', scene: 'town' })}
          aria-label="返回小镇"
        >
          ←
        </button>
        <h1 className="pet-title">宠物屋</h1>
        <span className="spacer" />
        <span className="pill" aria-label={`金币 ${state.save.player.coins}`}>
          <Icon name="coin" size={18} />
          <b>{state.save.player.coins}</b>
        </span>
      </header>

      {state.save.pet ? <PetHome /> : <AdoptPanel />}
    </div>
  )
}

/** 还没领养时的引导页 */
function AdoptPanel() {
  const { dispatch } = useGame()

  return (
    <section className="pet-adopt panel">
      <div className="pet-adopt__head">
        <span className="pet-adopt__paw" aria-hidden="true">
          <Icon name="pet" size={34} />
        </span>
        <h2>选一个小伙伴吧</h2>
        <p>它会住在宠物屋里，等你来喂它、陪它玩。</p>
      </div>

      <div className="pet-adopt__list">
        {ADOPTABLE.map((item) => (
          <button
            type="button"
            key={item.id}
            className="pet-adopt__card"
            onClick={() => dispatch({ type: 'buy', itemId: item.id })}
          >
            <span
              className="pet-adopt__figure"
              style={{
                background: `radial-gradient(circle at 50% 38%, #fffdf7 0%, ${item.color}cc 62%, ${item.color}66 100%)`,
              }}
              aria-hidden="true"
            >
              <span className="pet-adopt__emoji">{item.icon}</span>
              {item.image && (
                <img
                  className="pet-adopt__img"
                  src={`${import.meta.env.BASE_URL}${item.image}`}
                  alt=""
                  onError={(e) => {
                    // 素材缺失时退回 emoji，不影响领养
                    e.currentTarget.style.display = 'none'
                  }}
                />
              )}
            </span>
            <b className="pet-adopt__name">{item.name}</b>
            <span className="pet-adopt__desc">{item.desc}</span>
            <span className="pet-adopt__price">
              <Icon name="coin" size={14} /> {item.price}
            </span>
            <span className="btn btn--primary btn--sm pet-adopt__btn">领养</span>
          </button>
        ))}
      </div>

      <div className="pet-adopt__foot">
        <span>金币不够也没关系，答几道题就攒回来了。</span>
        <button
          type="button"
          className="btn"
          onClick={() => dispatch({ type: 'openShop', shopId: 'shop-pet' })}
        >
          <Icon name="pet" size={17} /> 去宠物店
        </button>
      </div>
    </section>
  )
}

/** 有宠物时的主界面 */
function PetHome() {
  const { state, dispatch } = useGame()
  const pet = state.save.pet
  if (!pet) return null

  const sp = SPECIES[pet.species]
  const [imgBroken, setImgBroken] = useState(false)

  // 已拥有的食物和玩具，按 id 合并计数。带 species 的食物只给对应物种看
  const foodCounts = new Map<string, number>()
  for (const id of pet.owned) foodCounts.set(id, (foodCounts.get(id) ?? 0) + 1)
  const foods = [...foodCounts.entries()].flatMap(([id, count]) => {
    const item = getItem(id)
    if (!item || item.kind !== 'food') return []
    if (item.species && item.species !== pet.species) return []
    return [{ item, count }]
  })

  // 已拥有且带宠物槽位的装扮
  const wearables = pet.owned.flatMap((id) => {
    const item = getItem(id)
    return item && item.petSlot ? [item] : []
  })

  // 当前穿戴的物品，作为形象上的小角标
  const worn = [pet.equipped.outfit, pet.equipped.accessory].flatMap((id) => {
    if (!id) return []
    const item = getItem(id)
    return item ? [item] : []
  })

  return (
    <>
      <div className="pet-body">
        <section className="pet-stage panel" aria-label="宠物形象">
          <div className="pet-stage__scene">
            <span className="pet-stage__window" aria-hidden="true" />
            <span className="pet-stage__rug" aria-hidden="true" />
            <div className="pet-avatar">
              {!imgBroken ? (
                <img
                  className="pet-avatar__img"
                  src={`${import.meta.env.BASE_URL}${sp.image}`}
                  alt={sp.label}
                  onError={() => setImgBroken(true)}
                />
              ) : (
                <span className="pet-avatar__emoji" role="img" aria-label={sp.label}>
                  {sp.emoji}
                </span>
              )}
              {worn.map((item) => (
                <span
                  key={item.id}
                  className={`pet-avatar__badge pet-avatar__badge--${item.petSlot ?? 'accessory'}`}
                  title={item.name}
                  aria-label={item.name}
                >
                  {item.icon}
                  {item.image && (
                    <img
                      src={`${import.meta.env.BASE_URL}${item.image}`}
                      alt=""
                      onError={(e) => {
                        e.currentTarget.style.display = 'none'
                      }}
                    />
                  )}
                </span>
              ))}
            </div>
          </div>

          <div className="pet-stage__info">
            <div className="pet-stage__line">
              <b className="pet-stage__name">{pet.name}</b>
              <span className="pet-tag">{sp.label}</span>
            </div>
            <p className="pet-stage__mood">{petMoodText(pet)}</p>
          </div>
        </section>

        <aside className="pet-side">
          <section className="pet-card panel">
            <div className="pet-card__head">
              <h2>状态</h2>
              <span className="pet-card__count">越陪越亲近</span>
            </div>
            <div className="pet-stats">
              <StatBar label="饱食度" value={pet.hunger} tone="hunger" />
              <StatBar label="心情" value={pet.mood} tone="mood" />
              <StatBar label="亲密度" value={pet.intimacy} tone="love" />
            </div>
          </section>

          <section className="pet-card panel">
            <div className="pet-card__head">
              <h2>喂食 / 玩耍</h2>
              <span className="pet-card__count">{foods.reduce((n, f) => n + f.count, 0)} 个</span>
            </div>
            {foods.length === 0 ? (
              <p className="pet-empty">还没有零食和玩具，去宠物店带一点回来吧。</p>
            ) : (
              <div className="pet-grid">
                {foods.map(({ item, count }) => (
                  <button
                    type="button"
                    key={item.id}
                    className="pet-item"
                    onClick={() => dispatch({ type: 'usePetItem', itemId: item.id })}
                  >
                    <ItemThumb item={item} className="pet-item__icon" style={{ background: `${item.color}33` }} />
                    <span className="pet-item__text">
                      <b>
                        {item.name}
                        <span className="pet-item__num">×{count}</span>
                      </b>
                      <small>{effectText(item)}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="pet-card panel">
            <div className="pet-card__head">
              <h2>宠物装扮</h2>
              <span className="pet-card__count">{wearables.length} 件</span>
            </div>
            {wearables.length === 0 ? (
              <p className="pet-empty">小雨衣、铃铛项圈……宠物店里有不少小配件。</p>
            ) : (
              <div className="pet-grid">
                {wearables.map((item) => {
                  const slot = item.petSlot
                  if (!slot) return null
                  const on = pet.equipped[slot] === item.id
                  return (
                    <button
                      type="button"
                      key={item.id}
                      className={`pet-item pet-item--wear ${on ? 'is-on' : ''}`}
                      onClick={() => {
                        if (!on) dispatch({ type: 'equipPet', slot, itemId: item.id })
                      }}
                    >
                      <ItemThumb item={item} className="pet-item__icon" style={{ background: `${item.color}33` }} />
                      <span className="pet-item__text">
                        <b>{item.name}</b>
                        <small>{slot === 'outfit' ? '穿在身上' : '戴在身上'}</small>
                      </span>
                      <span className="pet-item__state">{on ? '已穿戴' : '换这个'}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>
        </aside>
      </div>

      <footer className="pet-foot">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => dispatch({ type: 'openShop', shopId: 'shop-pet' })}
        >
          <Icon name="pet" size={17} /> 去宠物店
        </button>
        <span className="pet-foot__tip">喂饱、陪玩，小家伙就会越来越黏你。</span>
      </footer>
    </>
  )
}

/** 0~100 的状态条 */
function StatBar({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: 'hunger' | 'mood' | 'love'
}) {
  const v = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div className={`pet-stat pet-stat--${tone}`}>
      <span className="pet-stat__label">{label}</span>
      <div
        className="pet-stat__track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v}
      >
        <span className="pet-stat__fill" style={{ width: `${v}%` }} />
      </div>
      <b className="pet-stat__num">{v}</b>
    </div>
  )
}
