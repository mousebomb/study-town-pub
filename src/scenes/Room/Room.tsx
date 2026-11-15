import { useEffect, useState } from 'react'
import { useGame } from '../../game/state'
import { getItem } from '../../game/items'
import { ROOM_COLS, ROOM_ROWS, canPlace } from '../../game/room'
import './Room.css'
import Icon from '../../components/Icon'
import ItemThumb from '../../components/ItemThumb'

/** 网格里的全部格子，按行优先排好 */
const CELLS = Array.from({ length: ROOM_COLS * ROOM_ROWS }, (_, i) => ({
  x: i % ROOM_COLS,
  y: Math.floor(i / ROOM_COLS),
}))

/** 本地提示。用时间戳做 key，连续点同一处也能重新计时。 */
interface Hint {
  text: string
  at: number
}

export default function Room() {
  const { state, dispatch } = useGame()
  const room = state.save.room
  const [editing, setEditing] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const [hint, setHint] = useState<Hint | null>(null)

  // 提示条 1.6 秒后自动消失
  useEffect(() => {
    if (!hint) return
    const timer = window.setTimeout(() => setHint(null), 1600)
    return () => window.clearTimeout(timer)
  }, [hint])

  const placed = room?.layout ?? []
  const selectedItem = selected ? getItem(selected) : undefined
  // 鼠标悬停处的预览是否可放
  const previewOk = room && selectedItem && hover ? canPlace(room, selectedItem.id, hover.x, hover.y) : false

  // 已拥有但还没摆出来的家具
  const storage = (room?.owned ?? []).flatMap((id) => {
    if (placed.some((p) => p.itemId === id)) return []
    const item = getItem(id)
    return item ? [item] : []
  })

  const showHint = (text: string) => setHint({ text, at: Date.now() })

  const goShop = () => dispatch({ type: 'openShop', shopId: 'shop-furniture' })

  // 布置 / 完成：退出时清掉所有临时状态
  const toggleEditing = () => {
    setEditing((on) => !on)
    setSelected(null)
    setHover(null)
    setHint(null)
  }

  // 点格子放置选中的家具
  const placeAt = (x: number, y: number) => {
    if (!editing) return
    if (!selected || !selectedItem || !room) {
      showHint('先在下面选一件家具')
      return
    }
    if (!canPlace(room, selected, x, y)) {
      showHint('这里放不下')
      return
    }
    dispatch({ type: 'placeFurniture', itemId: selected, x, y })
    setSelected(null)
    setHover(null)
  }

  // 布置模式下点已摆放的家具就收起来
  const removeAt = (itemId: string) => {
    if (!editing) return
    dispatch({ type: 'removeFurniture', itemId })
    setSelected((cur) => (cur === itemId ? null : cur))
  }

  // 格子样式：编辑时显示辅助线，悬停时显示放置预览
  const cellClass = (x: number, y: number): string => {
    const classes = ['room-cell']
    if (!editing) return classes.join(' ')
    classes.push('room-cell--grid')
    if (!selectedItem || !hover) return classes.join(' ')

    const w = selectedItem.w ?? 1
    const h = selectedItem.h ?? 1
    const inArea = x >= hover.x && x < hover.x + w && y >= hover.y && y < hover.y + h
    if (inArea) classes.push(previewOk ? 'is-ok' : 'is-bad')
    return classes.join(' ')
  }

  let barText = '房间还空着'
  if (room) {
    if (editing) {
      barText = selectedItem ? `已选中「${selectedItem.name}」，点房间空位放下` : '点一件家具，再点房间里的空位'
    } else {
      barText = `已经摆了 ${placed.length} 件家具`
    }
  }

  return (
    <div className="screen room-screen">
      <header className="topbar">
        <button
          type="button"
          className="btn btn--icon"
          onClick={() => dispatch({ type: 'go', scene: 'town' })}
          aria-label="返回小镇"
        >
          ←
        </button>
        <h1 className="room-title">我的房间</h1>
        <span className="spacer" />
        <span className="pill" aria-label={`金币 ${state.save.player.coins}`}>
          <Icon name="coin" size={18} />
          <b>{state.save.player.coins}</b>
        </span>
        {room && (
          <button
            type="button"
            className={`btn btn--sm ${editing ? 'btn--green' : 'btn--primary'}`}
            onClick={toggleEditing}
          >
            {editing ? '完成' : '布置'}
          </button>
        )}
      </header>

      <div className="room-stage">
        <section className="room-floor panel" aria-label="房间地板">
          <div
            className={`room-grid ${editing ? 'is-editing' : ''}`}
            onMouseLeave={() => setHover(null)}
          >
            {CELLS.map(({ x, y }) => (
              <div
                key={`${x}-${y}`}
                className={cellClass(x, y)}
                style={{ gridColumn: x + 1, gridRow: y + 1 }}
                onClick={() => placeAt(x, y)}
                onMouseEnter={() => {
                  if (editing && selected) setHover({ x, y })
                }}
              />
            ))}

            {placed.map((p) => {
              const item = getItem(p.itemId)
              if (!item) return null
              const w = item.w ?? 1
              const h = item.h ?? 1
              return (
                <button
                  type="button"
                  key={p.itemId}
                  className={`room-item ${w === 1 && h === 1 ? 'room-item--small' : ''} ${
                    editing ? 'room-item--editable' : ''
                  }`}
                  style={{
                    gridColumn: `${p.x + 1} / span ${w}`,
                    gridRow: `${p.y + 1} / span ${h}`,
                    background: `linear-gradient(180deg, ${item.color}59, ${item.color}a6)`,
                    borderColor: item.color,
                  }}
                  onClick={(e) => {
                    e.stopPropagation()
                    removeAt(p.itemId)
                  }}
                  disabled={!editing}
                  title={editing ? `${item.name}（点一下收起来）` : item.name}
                >
                  <ItemThumb item={item} className="room-item__icon" />
                  <span className="room-item__name">{item.name}</span>
                </button>
              )
            })}
          </div>

          {!room && (
            <div className="room-floor__empty">
              <b>房间还空空的</b>
              <p>去家具店挑几件喜欢的家具吧</p>
              <button type="button" className="btn btn--primary" onClick={goShop}>
                <Icon name="room" size={18} /> 去家具店
              </button>
            </div>
          )}

          {hint && (
            <div className="room-hint" role="status">
              {hint.text}
            </div>
          )}
        </section>
      </div>

      <section className={`room-bar panel ${editing ? 'is-editing' : ''}`}>
        <div className="room-bar__head">
          <b className="room-bar__title">{editing ? '家具仓库' : '房间布置'}</b>
          <span className="room-bar__text">{barText}</span>
          <span className="spacer" />
          <button type="button" className="btn btn--sm" onClick={goShop}>
            <Icon name="room" size={16} /> 去家具店
          </button>
        </div>

        {editing && room && (
          <>
            {storage.length === 0 ? (
              <p className="room-bar__empty">买来的家具都摆上啦，去家具店看看新货吧。</p>
            ) : (
              <div className="room-bar__list">
                {storage.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={`room-storage ${selected === item.id ? 'is-selected' : ''}`}
                    onClick={() => {
                      setSelected((cur) => (cur === item.id ? null : item.id))
                      setHover(null)
                    }}
                  >
                    <ItemThumb
                      item={item}
                      className="room-storage__icon"
                      style={{ background: `${item.color}33` }}
                    />
                    <span className="room-storage__meta">
                      <b>{item.name}</b>
                      <small>
                        {item.w ?? 1} × {item.h ?? 1} 格
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}
