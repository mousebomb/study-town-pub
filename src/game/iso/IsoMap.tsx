import { useImperativeHandle, useMemo, useRef } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent, Ref } from 'react'
import type { FloorStyle, WallStyle } from '../types'
import { ISO, PX_PER_M, WALL_H } from './config.ts'
import { anchorAt, depthKey, mirrored, project, rotated, unproject } from './project.ts'
import WallArt from './WallArt.tsx'
import FloorArt from './FloorArt.tsx'
import './IsoMap.css'

/** 一张精灵图：图片路径 + 图层 + 可选显示缩放 */
export interface IsoSpriteDef {
  /** 图片路径，相对 public 根目录 */
  image: string
  /** 转 180° 的那张图（只有四面朝向的家具需要）。等角下图片旋转 180° 得不到物体转 180°，必须单独渲 */
  altImage?: string
  /** 渲染层：floor（地毯）垫底，wall（挂墙件）居中，object 最上层（永远挡在墙面前面） */
  layer: 'floor' | 'object' | 'wall'
  /** 图片显示缩放，默认 1 */
  scale?: number
  /** 墙面件：底边离地高度（米） */
  lift?: number
  /** 墙面件：挂件高度（米），只用于画预览框 */
  wallH?: number
}

/** 图层绘制顺序，数字小的先画。墙上的东西永远在家具后面，所以 wall 排在 object 之前 */
const LAYER_ORDER: Record<IsoSpriteDef['layer'], number> = { floor: 0, wall: 1, object: 2 }

/* 引擎自带的中性配色，业务层不给材质时兜底 */
const DEFAULT_FLOOR_STYLE: FloorStyle = {
  base: ['#f2e2c8', '#e2cba6'],
  line: 'rgba(150, 118, 78, 0.22)',
  band: 'rgba(160, 126, 74, 0.06)',
  pattern: 'plank',
}

const DEFAULT_WALL_STYLE: WallStyle = {
  base: ['#fdf6ea', '#f2e3cd'],
  line: 'rgba(176, 143, 102, 0.22)',
  wainscot: '#f4e6d1',
  rail: '#dcbe8c',
  pattern: 'panel',
}

/** 一件已摆放的物件；w/d 是旋转前的占地格数 */
export interface IsoPlacement {
  id: string
  spriteId: string
  x: number
  y: number
  w: number
  d: number
  rot?: number
  /** 墙面件挂在哪个墙。有值时 x 是沿墙起点、w 是沿墙占几格，y/d 不参与 */
  wall?: 'back' | 'side'
}

export interface PointerInfo {
  /** 浮点格坐标（可越界，可能为负） */
  cellX: number
  cellY: number
  /** 命中的已摆放物件 id，没有则 undefined */
  placementId?: string
  /** 原始事件，业务层用来读 pointerId / 阻止默认行为 */
  event: ReactPointerEvent
}

/**
 * 交给业务层的坐标换算能力。
 * 家具仓库在舞台外，拖拽起点收不到舞台的指针事件，只能由业务层把客户端坐标送进来换算。
 */
export interface IsoMapHandle {
  /** 客户端坐标 → 浮点格坐标，舞台外也能算（返回越界值由调用方判断） */
  clientToCell: (clientX: number, clientY: number) => { x: number; y: number }
  /**
   * 客户端坐标 → 墙面挂点。把点反解到两面墙上，取更靠近的那面，
   * span 是挂件沿墙占的格数，落点按指针居中算，返回值已经夹到这面墙的范围内。
   */
  clientToWall: (clientX: number, clientY: number, span: number) => { wall: 'back' | 'side'; start: number }
  /** 舞台在视口里的矩形，用来判断是否拖出了舞台 */
  containsClientPoint: (clientX: number, clientY: number) => boolean
}

/** 拖拽预览幽灵 */
export interface IsoGhost {
  spriteId: string
  /** 地面件：占地左上角 */
  x: number
  y: number
  /** 地面件：已按朝向换算过的占地格数 */
  w: number
  d: number
  /** 是否水平镜像。用 project.ts 的 mirrored() 算，别在这里再写一套 */
  mirror?: boolean
  /** 是否上下翻转（rot 2 / 3），同样用 project.ts 的 flippedV() */
  flipV?: boolean
  /** 墙面件：挂在哪面墙。有值时 x 是沿墙起点、w 是占墙格数 */
  wall?: 'back' | 'side'
  ok: boolean
}

interface IsoMapProps {
  cols: number
  rows: number
  sprites: Record<string, IsoSpriteDef>
  placements: IsoPlacement[]
  /** 地面材质；不给就用引擎自带的中性配色 */
  floorStyle?: FloorStyle
  /** 墙面材质；不给就用引擎自带的中性配色 */
  wallStyle?: WallStyle
  /** 布置模式：显示菱形网格线、物件可点 */
  editing?: boolean
  /** 拖拽预览幽灵，坐标是整数格 */
  ghost?: IsoGhost | null
  /** 选中态高亮：在对应占地上画一圈金色描边 */
  selectedId?: string | null
  /** 舞台缩放（1 = 逻辑像素 1:1） */
  scale?: number
  /** 业务层要拿坐标换算能力，所以允许传 ref（React 19 里 ref 直接走 props） */
  ref?: Ref<IsoMapHandle>
  /** 指针按下，交出浮点格坐标与命中的物件 id */
  onPointerDown?: (info: PointerInfo) => void
  onPointerMove?: (info: PointerInfo) => void
  onPointerUp?: (info: PointerInfo) => void
  /** 指针被系统取消（触摸被打断等），业务层要在这里收尾拖拽 */
  onPointerCancel?: (info: PointerInfo) => void
}

/** 屏幕逻辑点，内部用来拼 SVG 坐标 */
interface Pt {
  sx: number
  sy: number
}

/** 夹到 [lo, hi] */
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * 四个朝向的贴图翻转符号（2:1 等角下物体绕竖轴转 180° = 图片旋转 180°）。
 *   0 原图        1 水平镜像      2 旋转 180°      3 上下翻转
 * 注意 rot 2 必须同时翻水平——只翻垂直会把家具上下颠倒，椅腿朝上。
 */
const rotSx = (rot: number) => (rot % 2 === 1 ? -1 : 1)

export default function IsoMap({
  cols,
  rows,
  sprites,
  placements,
  floorStyle = DEFAULT_FLOOR_STYLE,
  wallStyle = DEFAULT_WALL_STYLE,
  editing = false,
  ghost = null,
  selectedId = null,
  scale = 1,
  ref,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: IsoMapProps) {
  const stageRef = useRef<HTMLDivElement>(null)

  // ---------- 舞台几何 ----------
  // 地板菱形：宽 (cols+rows)*TW/2，高 (cols+rows)*TW*K/2；墙朝上生长，所以整体下移一个墙高
  const floorW = ((cols + rows) * ISO.TW) / 2
  const floorH = ((cols + rows) * ISO.TW * ISO.K) / 2
  const wallH = WALL_H
  /** 地板左上角偏移：把最左顶点 (0,rows) 挪到 x=0，整张地图就落在正坐标区域 */
  const offsetX = (rows * ISO.TW) / 2
  const stageW = floorW
  const stageH = floorH + wallH

  /** 格坐标 → SVG 坐标（project 之后补上水平偏移与墙高） */
  const toScreen = (gx: number, gy: number): Pt => {
    const p = project(gx, gy)
    return { sx: p.sx + offsetX, sy: p.sy + wallH }
  }

  /** 占地矩形中心的 SVG 坐标，图片和阴影都挂在这里 */
  const anchorScreen = (x: number, y: number, w: number, d: number): Pt => {
    const p = anchorAt(x, y, w, d)
    return { sx: p.sx + offsetX, sy: p.sy + wallH }
  }

  /**
   * 墙面坐标 → SVG 坐标。
   * along 是沿墙的格坐标（后墙走 x 轴、侧墙走 y 轴），up 是离地高度（米）。
   */
  const wallPoint = (wall: 'back' | 'side', along: number, up = 0): Pt => {
    const p = wall === 'back' ? project(along, 0) : project(0, along)
    return { sx: p.sx + offsetX, sy: p.sy + wallH - up * PX_PER_M }
  }

  /** 墙面件图片的锚点：沿墙居中，再抬到挂高 */
  const wallAnchorScreen = (wall: 'back' | 'side', start: number, span: number, lift = 0): Pt =>
    wallPoint(wall, start + span / 2, lift)

  /**
   * 屏幕点 → 墙面局部坐标。
   * 墙是个平行四边形：一条边沿墙走、另一条纯粹向上，所以能直接解出来。
   * 返回 u（沿墙 0~1）和 v（离地 0~1，向上为正），都可能越界。
   */
  const solveWall = (pt: Pt, wall: 'back' | 'side') => {
    const base = toScreen(0, 0)
    const far = wall === 'back' ? toScreen(cols, 0) : toScreen(0, rows)
    const edgeU = { sx: far.sx - base.sx, sy: far.sy - base.sy }
    const u = (pt.sx - base.sx) / edgeU.sx
    // 竖直边固定是 WALL_H，所以 v 由 sy 的残差直接得出
    const v = (edgeU.sy * u - (pt.sy - base.sy)) / WALL_H
    return { u, v }
  }

  // ---------- 渲染顺序 ----------
  // 先按层 floor → wall → object，同层按前缘深度升序；DOM 顺序即遮挡顺序，不用 z-index
  const items = useMemo(() => {
    const list = placements.flatMap((p, index) => {
      const sprite = sprites[p.spriteId]
      if (!sprite) return []
      const dims = rotated(p.w, p.d, p.rot ?? 0)
      return [{ p, index, sprite, w: dims.w, d: dims.d, mirror: mirrored(p.wall, p.rot ?? 0) }]
    })
    list.sort((a, b) => {
      const layerDiff = LAYER_ORDER[a.sprite.layer] - LAYER_ORDER[b.sprite.layer]
      if (layerDiff !== 0) return layerDiff
      const diff = depthKey(a.p.x, a.p.y, a.w, a.d) - depthKey(b.p.x, b.p.y, b.w, b.d)
      // 深度相同按原始顺序，保证每次渲染稳定
      return diff !== 0 ? diff : a.index - b.index
    })
    return list
  }, [placements, sprites])

  // ---------- 指针换算 ----------
  /** 客户端坐标 → 舞台逻辑像素；舞台带缩放，必须除掉实测到的缩放比 */
  const toLocal = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return null
    const realScale = rect.width / stageW
    return { x: (clientX - rect.left) / realScale, y: (clientY - rect.top) / realScale }
  }

  /** 客户端坐标 → 浮点格坐标；舞台外也算得出来，越界由调用方判断 */
  const clientToCell = (clientX: number, clientY: number) => {
    const local = toLocal(clientX, clientY)
    // 舞台还没挂上时没有可信的原点，返回 0,0；此时 containsClientPoint 也是 false，不会被当真
    if (!local) return { x: 0, y: 0 }
    const g = unproject(local.x - offsetX, local.y - wallH)
    return { x: g.x, y: g.y }
  }

  /** 越界程度：落在墙面内就是 0，越出去越多值越大。用来在两堵墙之间选一面 */
  const outOfWall = (s: { u: number; v: number }, len: number) =>
    Math.abs(s.u * len - clamp(s.u * len, 0, len)) + Math.abs(s.v - clamp(s.v, 0, 1))

  /** 客户端坐标 → 墙面挂点：两面墙各解一次，取更贴合的那面，落点按指针居中 */
  const clientToWall = (clientX: number, clientY: number, span: number) => {
    const local = toLocal(clientX, clientY)
    const pt = { sx: local?.x ?? 0, sy: local?.y ?? 0 }
    const back = solveWall(pt, 'back')
    const side = solveWall(pt, 'side')
    const wall: 'back' | 'side' = outOfWall(back, cols) <= outOfWall(side, rows) ? 'back' : 'side'
    const len = wall === 'back' ? cols : rows
    const s = wall === 'back' ? back : side
    const start = Math.round(s.u * len - span / 2)
    return { wall, start: clamp(start, 0, Math.max(0, len - span)) }
  }

  /** 指针是否落在舞台矩形内，业务层用它判断有没有拖出舞台 */
  const containsClientPoint = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect) return false
    return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom
  }

  useImperativeHandle(ref, () => ({ clientToCell, clientToWall, containsClientPoint }))

  const readPointer = (event: ReactPointerEvent): PointerInfo => {
    const local = toLocal(event.clientX, event.clientY)
    const g = local ? unproject(local.x - offsetX, local.y - wallH) : { x: 0, y: 0 }

    // 命中测试：倒序遍历（后画的在上层），第一个命中的就是要找的
    let placementId: string | undefined
    if (editing) {
      const cx = Math.floor(g.x)
      const cy = Math.floor(g.y)
      // 墙面件不在格子上，先用墙面局部坐标找：沿墙覆盖到指针、且离墙不远
      const wallPick = local ? pickWallAt({ sx: local.x, sy: local.y }) : null
      if (wallPick) {
        for (let i = items.length - 1; i >= 0; i--) {
          const it = items[i]
          if (it.p.wall !== wallPick.wall) continue
          if (wallPick.along >= it.p.x && wallPick.along < it.p.x + it.w) {
            placementId = it.p.id
            break
          }
        }
      }
      if (!placementId) {
        for (let i = items.length - 1; i >= 0; i--) {
          const it = items[i]
          if (it.p.wall) continue
          if (cx >= it.p.x && cx < it.p.x + it.w && cy >= it.p.y && cy < it.p.y + it.d) {
            placementId = it.p.id
            break
          }
        }
      }
    }

    return { cellX: g.x, cellY: g.y, placementId, event }
  }

  /** 指针落在哪面墙上、沿墙坐标是多少；离两面墙都远时返回 null */
  const pickWallAt = (pt: Pt): { wall: 'back' | 'side'; along: number } | null => {
    const back = solveWall(pt, 'back')
    const side = solveWall(pt, 'side')
    const wall: 'back' | 'side' = outOfWall(back, cols) <= outOfWall(side, rows) ? 'back' : 'side'
    const len = wall === 'back' ? cols : rows
    const s = wall === 'back' ? back : side
    if (s.v < -0.15 || s.v > 1.1) return null
    const along = s.u * len
    if (along < -0.2 || along > len + 0.2) return null
    return { wall, along }
  }

  // ---------- 地板与墙的多边形 ----------
  const poly = (points: Pt[]) => points.map((p) => `${p.sx},${p.sy}`).join(' ')

  /** 墙面上的矩形，用于选中框和幽灵预览 */
  const wallQuad = (wall: 'back' | 'side', from: number, to: number, bottom: number, top: number) =>
    poly([wallPoint(wall, from, top), wallPoint(wall, to, top), wallPoint(wall, to, bottom), wallPoint(wall, from, bottom)])

  // 网格线只在布置模式出现，浏览态完全干净
  const gridCells = editing
    ? Array.from({ length: cols * rows }, (_, i) => {
        const x = i % cols
        const y = Math.floor(i / cols)
        return poly([toScreen(x, y), toScreen(x + 1, y), toScreen(x + 1, y + 1), toScreen(x, y + 1)])
      })
    : []

  // ---------- 选中态 ----------
  const SELECT_MARGIN = 0.14
  const selectedEntry = selectedId ? items.find((it) => it.p.id === selectedId) : undefined

  const wallRect = (wall: 'back' | 'side', start: number, span: number, lift: number, height: number) =>
    wallQuad(wall, start, start + span, lift, lift + height)

  const selectedFoot = selectedEntry
    ? selectedEntry.p.wall
      ? wallRect(
          selectedEntry.p.wall,
          selectedEntry.p.x,
          selectedEntry.p.w,
          Math.max(0, (selectedEntry.sprite.lift ?? 0) - 0.06),
          (selectedEntry.sprite.wallH ?? 0.6) + 0.12,
        )
      : poly([
          toScreen(selectedEntry.p.x - SELECT_MARGIN, selectedEntry.p.y - SELECT_MARGIN),
          toScreen(selectedEntry.p.x + selectedEntry.w + SELECT_MARGIN, selectedEntry.p.y - SELECT_MARGIN),
          toScreen(
            selectedEntry.p.x + selectedEntry.w + SELECT_MARGIN,
            selectedEntry.p.y + selectedEntry.d + SELECT_MARGIN,
          ),
          toScreen(selectedEntry.p.x - SELECT_MARGIN, selectedEntry.p.y + selectedEntry.d + SELECT_MARGIN),
        ])
    : null

  // ---------- 幽灵 ----------
  const ghostSprite = ghost ? sprites[ghost.spriteId] : undefined
  const ghostAnchor = !ghost
    ? null
    : ghost.wall
      ? wallAnchorScreen(ghost.wall, ghost.x, ghost.w, ghostSprite?.lift ?? 0)
      : anchorScreen(ghost.x, ghost.y, ghost.w, ghost.d)
  const ghostFoot = !ghost
    ? null
    : ghost.wall
      ? wallRect(ghost.wall, ghost.x, ghost.w, ghostSprite?.lift ?? 0, ghostSprite?.wallH ?? 0.6)
      : poly([
          toScreen(ghost.x, ghost.y),
          toScreen(ghost.x + ghost.w, ghost.y),
          toScreen(ghost.x + ghost.w, ghost.y + ghost.d),
          toScreen(ghost.x, ghost.y + ghost.d),
        ])

  /** 单张精灵图：阴影 + 图片都以占地中心为基准点 */
  const renderSprite = (
    key: string,
    sprite: IsoSpriteDef,
    at: Pt,
    w: number,
    d: number,
    modifier = '',
    mirror = false,
    shadow = true,
    flipV = false,
  ) => {
    // 阴影按占地菱形的投影宽高再收一点，免得四角露出椭圆
    const shadowW = (((w + d) * ISO.TW) / 2) * 0.76
    const shadowH = (((w + d) * ISO.TW * ISO.K) / 2) * 0.76
    const scale = sprite.scale ?? 1
    return (
      <div key={key} className={`iso-sprite${modifier}`} style={{ left: `${at.sx}px`, top: `${at.sy}px` }}>
        {shadow && (
          <span className="iso-sprite__shadow" style={{ width: `${shadowW}px`, height: `${shadowH}px` }} />
        )}
        <img
          className="iso-sprite__img"
          src={sprite.image}
          alt=""
          draggable={false}
          style={{
            transform: `translate(-50%, -50%) scale(${mirror ? -scale : scale}, ${flipV ? -scale : scale})`,
          }}
        />
      </div>
    )
  }

  const stageStyle: CSSProperties = {
    width: `${stageW}px`,
    height: `${stageH}px`,
    ['--iso-scale' as string]: scale,
  }

  return (
    <div
      ref={stageRef}
      className={`iso-stage${editing ? ' iso-stage--editing' : ''}`}
      style={stageStyle}
      onPointerDown={(e) => onPointerDown?.(readPointer(e))}
      onPointerMove={(e) => onPointerMove?.(readPointer(e))}
      onPointerUp={(e) => onPointerUp?.(readPointer(e))}
      onPointerCancel={(e) => onPointerCancel?.(readPointer(e))}
    >
      <svg
        className="iso-svg"
        width={stageW}
        height={stageH}
        viewBox={`0 0 ${stageW} ${stageH}`}
        aria-hidden="true"
      >
        <defs>
          {/* 墙根接触阴影：一块贴着墙脚的深色，模糊后就是环境光遮蔽 */}
          <filter id="iso-ao" x="-20%" y="-40%" width="140%" height="200%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
          <filter id="iso-soft-blur" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.5" />
          </filter>
        </defs>

        {/* 两面后墙：踢脚线 / 护墙板 / 腰线 / 雕花框 / 墙纸碎花 / 檐口，全按米下料 */}
        <WallArt cols={cols} rows={rows} style={wallStyle} />

        {/* 侧墙整体压一层暗，两面墙才不是同一块板 */}
        <polygon
          points={wallQuad('side', 0, rows, 0, WALL_H)}
          fill="rgba(84, 62, 40, 0.06)"
        />

        {/* 地板：木纹 / 瓷砖 / 纯色 */}
        <FloorArt cols={cols} rows={rows} style={floorStyle} />

        {/* 贴着两面墙脚的一条暗边，地板和墙才不会硬碰硬地接在一起 */}
        <g filter="url(#iso-ao)" className="iso-floor-ao">
          <polygon points={poly([toScreen(0, 0), toScreen(cols, 0), toScreen(cols, 0.9), toScreen(0, 0.9)])} />
          <polygon points={poly([toScreen(0, 0), toScreen(0, rows), toScreen(0.9, rows), toScreen(0.9, 0)])} />
        </g>

        {gridCells.map((points, i) => (
          <polygon key={i} className="iso-grid-line" points={points} />
        ))}

        {/* 布置模式下把每件家具的占地菱形画出来，用来肉眼核对「图片和格子对不对得上」 */}
        {editing &&
          items
            .filter((it) => !it.p.wall)
            .map((it) => (
              <polygon
                key={`foot-${it.p.id}`}
                className="iso-footprint"
                points={poly([
                  toScreen(it.p.x, it.p.y),
                  toScreen(it.p.x + it.w, it.p.y),
                  toScreen(it.p.x + it.w, it.p.y + it.d),
                  toScreen(it.p.x, it.p.y + it.d),
                ])}
              />
            ))}

        {selectedFoot && <polygon className="iso-selected" points={selectedFoot} />}

        {ghostFoot && <polygon className={ghost?.ok ? 'iso-ghost-ok' : 'iso-ghost-bad'} points={ghostFoot} />}
      </svg>

      {/* 物件用绝对定位的 img，叠在 SVG 之上；DOM 顺序已经排好遮挡关系。
          墙面件也走这里：素材已离线烘焙成等角平行四边形，图片中心对齐挂件锚点 */}
      {items
        .map((it) => {
          const rot = it.p.rot ?? 0
          const sprite =
            !it.p.wall && rot >= 2 && it.sprite.altImage
              ? { ...it.sprite, image: it.sprite.altImage }
              : it.sprite
          return renderSprite(
          it.p.id,
          sprite,
          it.p.wall
            ? wallAnchorScreen(it.p.wall, it.p.x, it.w, it.sprite.lift ?? 0)
            : anchorScreen(it.p.x, it.p.y, it.w, it.d),
          it.w,
          it.d,
          it.p.id === selectedId ? ' iso-sprite--selected' : '',
            // 四面朝向：rot 2/3 换用 altImage（真的转了 180° 那张），
            // 再叠加水平镜像。不能用翻转凑——等角下图片翻转等于把家具上下颠倒
            it.p.wall ? it.mirror : rotSx(it.p.rot ?? 0) < 0,
            !it.p.wall,
            false,
          )
        })}

      {ghost && ghostSprite && ghostAnchor &&
        renderSprite(
          '__ghost',
          ghostSprite,
          ghostAnchor,
          ghost.w,
          ghost.d,
          ' iso-sprite--ghost',
          ghost.mirror,
          !ghost.wall,
          ghost.flipV ?? false,
        )}
    </div>
  )
}
