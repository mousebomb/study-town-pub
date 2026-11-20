import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useGame } from '../../game/state'
import { ITEMS, getItem } from '../../game/items'
import { ROOM_COLS, ROOM_ROWS, canPlace, canPlaceOnWall, isWallItem, placementSize, wallSpan } from '../../game/room'
import { ISO, SPRITE_SCALE, WALL_H } from '../../game/iso/config'
import { flippedV, mirrored } from '../../game/iso/project'
import type { FloorStyle, RoomState, WallStyle } from '../../game/types'
import IsoMap from '../../game/iso/IsoMap'
import type { IsoGhost, IsoMapHandle, IsoPlacement, IsoSpriteDef, PointerInfo } from '../../game/iso/IsoMap'
import './Room.css'
import Icon from '../../components/Icon'

/**
 * 舞台逻辑尺寸，公式与 IsoMap 内部一致。
 * 这里算一份是为了按容器大小反推缩放比，舞台本身仍由 IsoMap 按自己的尺寸绘制。
 */
const STAGE_W = ((ROOM_COLS + ROOM_ROWS) * ISO.TW) / 2
const STAGE_H = ((ROOM_COLS + ROOM_ROWS) * ISO.TW * ISO.K) / 2 + WALL_H

/** 家具的等角精灵表：每件家具一张图，scale 缺省沿用引擎标定的尺子 */
const SPRITES: Record<string, IsoSpriteDef> = {}
for (const item of ITEMS) {
  if (!item.iso) continue
  SPRITES[item.id] = {
    image: `${import.meta.env.BASE_URL}${item.iso.image}`,
    layer: item.iso.layer ?? 'object',
    scale: item.iso.scale ?? SPRITE_SCALE,
    lift: item.iso.wallLift,
    wallH: item.iso.wallH,
    altImage: item.iso.altImage ? `${import.meta.env.BASE_URL}${item.iso.altImage}` : undefined,
  }
}

/** 按下后位移不超过这个距离就当「点一下」选中，超过才算拖动 */
const DRAG_THRESHOLD = 6

/** 拖动的主体：从仓库里拿出来，还是在地图上搬已摆放的 */
type DragFrom = 'storage' | 'map'

/** 一次拖拽的完整状态。ref 里存一份给 document 监听读，state 一份给渲染用 */
interface Drag {
  itemId: string
  from: DragFrom
  /** 拖拽期间固定不动的朝向（0~3，只有 quad 家具会用到 2/3） */
  rot: number
  /** 指针相对占地中心的格偏移；从仓库拖出时恒为 0 */
  offX: number
  offY: number
  /** 按下时的客户端坐标，用于分辨点击与拖拽 */
  startX: number
  startY: number
  /** 位移已经超过阈值，真的在拖 */
  moved: boolean
  /** 指针是否在舞台内 */
  inside: boolean
  /** 地面件的落点（整数格）；墙面件或指针在舞台外时为 null */
  cell: { x: number; y: number } | null
  /** 墙面件的挂点；地面件为 null */
  wall: { wall: 'back' | 'side'; start: number } | null
  /** 落点能不能放 */
  ok: boolean
  /** 地面件是占地格数（已按 rot 换算），墙面件是沿墙格数 */
  w: number
  d: number
}

/** 还没算出落点的那部分拖拽字段 */
type DragBase = Omit<Drag, 'inside' | 'cell' | 'wall' | 'ok' | 'w' | 'd'>

/** 选中项：家具 id + 当前朝向。仓库里还没摆出来的家具也有朝向，拖出来时直接生效 */
interface Selected {
  id: string
  rot: number
}

/** 本地提示。用时间戳做 key，连续触发同一句话也能重新计时。 */
interface Hint {
  text: string
  at: number
}

/** 已拥有的地面/墙纸，用于切换 */
function ownedSurfaces(room: RoomState | undefined, target: 'floor' | 'wall') {
  return (room?.owned ?? []).flatMap((id) => {
    const item = getItem(id)
    return item?.surface?.target === target ? [item] : []
  })
}

export default function Room() {
  const { state, dispatch } = useGame()
  const room = state.save.room

  // 当前生效的材质。存档里的 id 已经过校验，这里再挡一次 target 对不上的情况
  const floorDef = room?.floor ? getItem(room.floor)?.surface : undefined
  const wallDef = room?.wallpaper ? getItem(room.wallpaper)?.surface : undefined
  const floorStyle: FloorStyle | undefined = floorDef?.target === 'floor' ? floorDef.floor : undefined
  const wallStyle: WallStyle | undefined = wallDef?.target === 'wall' ? wallDef.wall : undefined

  const [editing, setEditing] = useState(false)
  const [selected, setSelected] = useState<Selected | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [hint, setHint] = useState<Hint | null>(null)
  /** 舞台容器的可用尺寸（内容盒，已扣掉内边距） */
  const [box, setBox] = useState({ w: 0, h: 0 })

  const stageRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<IsoMapHandle>(null)
  /** document 级监听拿不到最新的 state 闭包，拖拽状态一律从 ref 读 */
  const dragRef = useRef<Drag | null>(null)

  const placed = room?.layout ?? []

  // 提示条 1.6 秒后自动消失
  useEffect(() => {
    if (!hint) return
    const timer = window.setTimeout(() => setHint(null), 1600)
    return () => window.clearTimeout(timer)
  }, [hint])

  // 容器尺寸变了（窗口缩放、横竖屏切换）就重算缩放比
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect) setBox({ w: rect.width, h: rect.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  /**
   * 缩放比：宽高都要塞得下，取更小的那个比例。
   * 上限只是防止超宽屏把房间放到糊掉；墙加高之后真正的约束是高度，
   * 这个值卡太低会让整张地图缩在屏幕中间，房间显得很小。
   */
  const MAX_MAP_SCALE = 2.6
  const mapScale =
    box.w > 0 && box.h > 0 ? Math.min(box.w / STAGE_W, box.h / STAGE_H, MAX_MAP_SCALE) : 0

  const placements = useMemo<IsoPlacement[]>(() => {
    if (!room) return []
    return room.layout.flatMap((p) => {
      const iso = getItem(p.itemId)?.iso
      // 没有等角素材的家具没东西可画，直接跳过；存档层不会出现这种情况
      if (!iso) return []
      // 墙面件沿墙占 wallW 格，地面件用旋转前的 w/d，朝向交给引擎换算
      const w = p.wall ? wallSpan(p.itemId) : iso.w
      const d = p.wall ? 1 : iso.d
      return [{ id: p.itemId, spriteId: p.itemId, x: p.x, y: p.y, w, d, rot: p.rot ?? 0, wall: p.wall }]
    })
  }, [room])

  // 已拥有但还没摆出来的家具
  const storage = (room?.owned ?? []).flatMap((id) => {
    if (placed.some((p) => p.itemId === id)) return []
    const item = getItem(id)
    return item?.iso ? [item] : []
  })

  const selectedItem = selected ? getItem(selected.id) : undefined
  const selectedPlaced = selected ? placed.some((p) => p.itemId === selected.id) : false

  const showHint = (text: string) => setHint({ text, at: Date.now() })

  const goShop = () => dispatch({ type: 'openShop', shopId: 'shop-furniture' })

  /**
   * 指针 → 落点。
   * 地面件：落点 = 指针所在浮点格减去占地一半，再减掉抓取偏移，最后四舍五入到整格。
   * 墙面件：交给引擎把指针反解到墙上，沿墙起点由挂件中心对准指针算出。
   * 拖拽过程和松手都用这一套算法，保证幽灵显示的位置就是真正落下的位置。
   */
  const locate = (itemId: string, rot: number, offX: number, offY: number, clientX: number, clientY: number) => {
    const map = mapRef.current
    const inside = map ? map.containsClientPoint(clientX, clientY) : false
    if (!map || !inside) {
      return { inside: false, cell: null, wall: null, ok: false, w: 0, d: 0 }
    }

    // 墙面件：位置是沿墙起点，不占地面格子
    if (isWallItem(itemId)) {
      const span = wallSpan(itemId)
      const at = map.clientToWall(clientX, clientY, span)
      return {
        inside: true,
        cell: null,
        wall: at,
        ok: room ? canPlaceOnWall(room, itemId, at.wall, at.start) : false,
        w: span,
        d: 1,
      }
    }

    const size = placementSize(itemId, rot)
    const g = map.clientToCell(clientX, clientY)
    const x = Math.round(g.x - size.w / 2 - offX)
    const y = Math.round(g.y - size.h / 2 - offY)
    return {
      inside: true,
      cell: { x, y },
      wall: null,
      ok: room ? canPlace(room, itemId, x, y, rot) : false,
      w: size.w,
      d: size.h,
    }
  }

  const makeDrag = (base: DragBase, clientX: number, clientY: number): Drag => ({
    ...base,
    ...locate(base.itemId, base.rot, base.offX, base.offY, clientX, clientY),
  })

  const applyDrag = (next: Drag | null) => {
    dragRef.current = next
    setDrag(next)
  }

  /** 松手：合法就落位，拖到舞台外就从地图上收走 */
  const finishDrag = (clientX: number, clientY: number) => {
    const d = dragRef.current
    if (!d) return
    applyDrag(null)

    // 位移没超过阈值 = 点了一下，只切选中，家具一件也不动
    if (!d.moved) {
      setSelected({ id: d.itemId, rot: d.rot })
      return
    }

    // 用松手瞬间的坐标重算，不能信任最后一次 pointermove 的结果
    const at = locate(d.itemId, d.rot, d.offX, d.offY, clientX, clientY)

    if (!at.inside) {
      // 从地图拖到舞台外松手 = 收进仓库；从仓库拖出去松手 = 什么也不做
      if (d.from === 'map') {
        dispatch({ type: 'removeFurniture', itemId: d.itemId })
        setSelected(null)
        showHint('收进家具仓库了')
      }
      return
    }

    if (!at.cell && !at.wall) {
      showHint(d.from === 'map' ? '这里放不下，家具留在原地' : '这里放不下')
      return
    }
    if (!at.ok) {
      showHint(d.from === 'map' ? '这里放不下，家具留在原地' : '这里放不下')
      return
    }

    if (at.wall) {
      dispatch({
        type: 'placeFurniture',
        itemId: d.itemId,
        x: at.wall.start,
        y: 0,
        rot: d.rot,
        wall: at.wall.wall,
      })
    } else if (at.cell) {
      dispatch({ type: 'placeFurniture', itemId: d.itemId, x: at.cell.x, y: at.cell.y, rot: d.rot })
    }
    setSelected({ id: d.itemId, rot: d.rot })
  }

  // 拖拽起点可能在舞台外的仓库里，所以监听挂在 document 上，pointerup / pointercancel 都要收尾
  useEffect(() => {
    if (!drag) return
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current
      if (!d) return
      // 一旦越过阈值就不再退回「点击」，免得手指抖一下把拖拽变成选中
      const moved = d.moved || Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > DRAG_THRESHOLD
      applyDrag(makeDrag({ ...d, moved }, e.clientX, e.clientY))
    }
    const onUp = (e: PointerEvent) => finishDrag(e.clientX, e.clientY)
    const onCancel = () => applyDrag(null)

    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
    document.addEventListener('pointercancel', onCancel)
    return () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.removeEventListener('pointercancel', onCancel)
    }
    // 拖拽状态本身从 ref 读，这里只需要在「开始/结束拖拽」和房间数据变化时重挂监听
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag !== null, room])

  /** 从仓库项按下：指针还在底部条上，幽灵要等进了舞台才出现 */
  const startFromStorage = (e: ReactPointerEvent, itemId: string) => {
    if (!editing) return
    // 沿用已经转好的朝向，免得转完再拖出来又变回原样
    const rot = selected?.id === itemId ? selected.rot : 0
    const base: DragBase = {
      itemId,
      from: 'storage',
      rot,
      offX: 0,
      offY: 0,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    }
    applyDrag(makeDrag(base, e.clientX, e.clientY))
  }

  /** 在地图上按下：命中家具就开始搬，点空地则取消选中 */
  const handleMapPointerDown = (info: PointerInfo) => {
    if (!editing || !room) return
    const id = info.placementId
    if (!id) {
      setSelected(null)
      return
    }
    const entry = room.layout.find((p) => p.itemId === id)
    if (!entry) return
    const rot = entry.rot ?? 0
    // 墙面件的落点由引擎按指针居中算，不需要抓取偏移
    const wall = isWallItem(entry.itemId)
    const size = placementSize(entry.itemId, rot)
    // 抓哪儿就停在哪儿：记下指针相对占地中心的偏移，免得一抓家具就跳到格子中间
    const offX = wall ? 0 : info.cellX - (entry.x + size.w / 2)
    const offY = wall ? 0 : info.cellY - (entry.y + size.h / 2)
    setSelected({ id, rot })
    const base: DragBase = {
      itemId: id,
      from: 'map',
      rot,
      offX,
      offY,
      startX: info.event.clientX,
      startY: info.event.clientY,
      moved: false,
    }
    applyDrag(makeDrag(base, info.event.clientX, info.event.clientY))
  }

  /**
   * 换朝向。
   * 普通家具只有 0 / 1（原图 / 水平镜像）；标了 `quad` 的家具（目前只有椅子）
   * 转一圈 0 → 1 → 2 → 3：原图 → 水平镜像 → 旋转 180° → 垂直镜像。
   * 2:1 等角下物体绕竖轴转 180° 等于图片旋转 180°，所以不用额外素材。
   */
  const rotateSelected = () => {
    if (!selected) return
    // 墙面件的朝向由挂在哪面墙决定，翻不翻没有意义
    if (isWallItem(selected.id)) return
    const quad = getItem(selected.id)?.iso?.quad ?? false
    const next = quad ? (selected.rot + 1) % 4 : (selected.rot === 0 ? 1 : 0)
    const entry = room?.layout.find((p) => p.itemId === selected.id)
    // 仓库里的家具还没落地，只改放下时的朝向
    if (!room || !entry) {
      setSelected({ id: selected.id, rot: next })
      return
    }
    if (!canPlace(room, entry.itemId, entry.x, entry.y, next)) {
      showHint('这里翻过来放不下')
      return
    }
    dispatch({ type: 'placeFurniture', itemId: selected.id, x: entry.x, y: entry.y, rot: next })
    setSelected({ id: selected.id, rot: next })
  }

  /** 把选中的家具收回仓库 */
  const removeSelected = () => {
    if (!selected || !selectedPlaced) return
    dispatch({ type: 'removeFurniture', itemId: selected.id })
    setSelected(null)
    showHint('收进家具仓库了')
  }

  // 布置 / 完成：退出时清掉所有临时状态
  const toggleEditing = () => {
    applyDrag(null)
    setSelected(null)
    setHint(null)
    setEditing((on) => !on)
  }

  // 幽灵只在拖起来以后才画；占地已按朝向换算过（w/d 是换过的），镜像交给 mirrored() 统一算
  const ghost: IsoGhost | null =
    drag && drag.moved
      ? drag.wall
        ? {
            spriteId: drag.itemId,
            x: drag.wall.start,
            y: 0,
            w: drag.w,
            d: drag.d,
            wall: drag.wall.wall,
            mirror: mirrored(drag.wall.wall, drag.rot),
            flipV: flippedV(drag.rot),
            ok: drag.ok,
          }
        : drag.cell
          ? {
              spriteId: drag.itemId,
              x: drag.cell.x,
              y: drag.cell.y,
              w: drag.w,
              d: drag.d,
              mirror: mirrored(undefined, drag.rot),
              flipV: flippedV(drag.rot),
              ok: drag.ok,
            }
          : null
      : null

  const draggingItem = drag ? getItem(drag.itemId) : undefined

  /** 仓库条和状态栏上的占格说明：墙面件说沿墙几格，地面件说几乘几 */
  const sizeLabel = (itemId: string, rot: number) => {
    if (isWallItem(itemId)) return `墙面 ${wallSpan(itemId)} 格`
    const size = placementSize(itemId, rot)
    return `${size.w} × ${size.h} 格`
  }

  let barText = '房间还空着'
  if (room) {
    if (drag && drag.moved && draggingItem) {
      barText = `正在摆放「${draggingItem.name}」`
    } else if (editing && selectedItem && selected) {
      barText = `已选中「${selectedItem.name}」· ${sizeLabel(selected.id, selected.rot)}`
    } else if (editing) {
      barText = '从仓库里拖一件家具到房间里'
    } else {
      barText = placed.length > 0 ? `已经摆了 ${placed.length} 件家具` : '房间还空着，点「布置」把家具拖进来'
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

      <div className="room-stage" ref={stageRef}>
        {/* 这层按缩放后的实际视觉尺寸撑开，地图才能老老实实居中且不溢出 */}
        <div className="room-stage__fit" style={{ width: STAGE_W * mapScale, height: STAGE_H * mapScale }}>
          <IsoMap
            ref={mapRef}
            cols={ROOM_COLS}
            rows={ROOM_ROWS}
            sprites={SPRITES}
            placements={placements}
            floorStyle={floorStyle}
            wallStyle={wallStyle}
            editing={editing}
            ghost={ghost}
            selectedId={drag ? null : (selected?.id ?? null)}
            scale={mapScale}
            onPointerDown={handleMapPointerDown}
          />
        </div>

        {/* 空房间才盖引导：布置模式必须让地图露出来，否则没地方拖 */}
        {!editing && placed.length === 0 && (
          <div className="room-empty">
            <b>{room ? '房间还空着' : '房间还空空的'}</b>
            <p>{room ? '点「布置」把仓库里的家具拖进来' : '去家具店挑几件喜欢的家具吧'}</p>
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
            <div className="room-bar__actions">
              <button
                type="button"
                className="btn btn--sm"
                disabled={!selected || isWallItem(selected.id)}
                onClick={rotateSelected}
              >
                翻转
              </button>
              <button type="button" className="btn btn--sm" disabled={!selectedPlaced} onClick={removeSelected}>
                收起
              </button>
            </div>

            {storage.length === 0 ? (
              <p className="room-bar__empty">买来的家具都摆上啦，去家具店看看新货吧。</p>
            ) : (
              <div className="room-bar__list">
                {storage.map((item) => {
                  const rot = selected?.id === item.id && selected ? selected.rot : 0
                  return (
                    <button
                      type="button"
                      key={item.id}
                      className={`room-storage ${selected?.id === item.id ? 'is-selected' : ''}`}
                      onPointerDown={(e) => startFromStorage(e, item.id)}
                    >
                      <span className="room-storage__icon">
                        <img
                          src={`${import.meta.env.BASE_URL}${item.iso!.image}`}
                          alt=""
                          draggable={false}
                          loading="lazy"
                        />
                      </span>
                      <span className="room-storage__meta">
                        <b>{item.name}</b>
                        <small>{sizeLabel(item.id, rot)}</small>
                      </span>
                    </button>
                  )
                })}
              </div>
            )}

            {/* 材质切换：只列已经买过的，点一下立刻换 */}
            <div className="room-surfaces">
              {(['floor', 'wall'] as const).map((target) => {
                const list = ownedSurfaces(room, target)
                const activeId = target === 'floor' ? room.floor : room.wallpaper
                return (
                  <div className="room-surface-group" key={target}>
                    <small className="room-surface-label">{target === 'floor' ? '地面' : '墙纸'}</small>
                    <div className="room-surface-list">
                      {list.map((item) => (
                        <button
                          type="button"
                          key={item.id}
                          className={`room-surface ${activeId === item.id ? 'is-active' : ''}`}
                          onClick={() => dispatch({ type: 'applySurface', itemId: item.id })}
                        >
                          <span className="room-surface__chip" style={{ background: item.color }} />
                          {item.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
