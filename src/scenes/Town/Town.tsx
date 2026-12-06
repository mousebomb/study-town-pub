import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { BOARD, BOARD_SIZE, getCell } from '../../game/board'
import { ECON } from '../../game/economy'
import { getItem } from '../../game/items'
import { isMuted, setMuted } from '../../game/audio'
import { getWebhook, saveWebhook } from '../../game/push'
import { exportSave, importSave } from '../../game/save'
import { loadEventConfig, type ActiveEvent } from '../../game/event'
import { PET_SPECIES } from '../../game/pet'
import { useGame } from '../../game/state'
import type { BoardCell } from '../../game/types'
import './Town.css'
import Icon from '../../components/Icon'

/** public 下的素材地址 */
function assetUrl(p: string): string {
  return `${import.meta.env.BASE_URL}${p}`
}

/** 格子图标：优先用生图素材，加载失败退回 emoji */
function CellIcon({ cell, broken, onBroken }: { cell: BoardCell; broken: boolean; onBroken: () => void }) {
  if (cell.image && !broken) {
    return (
      <img
        className="town-cell__art"
        src={assetUrl(cell.image)}
        alt=""
        loading="lazy"
        onError={onBroken}
      />
    )
  }
  return <span className="town-cell__icon">{cell.icon}</span>
}

/** 骰子跳动时长 */
const ROLL_MS = 600
/** 逐格移动耗时：正常 / 点「跳过」后 */
const STEP_MS = 220
const STEP_FAST_MS = 40

/** 骰子点数对应的点位（3×3 九宫格下标） */
const DICE_PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

/** 环形棋盘在 6×6 网格里的位置，返回值是 1 基的网格线 */
function gridOf(id: number): { row: number; col: number } {
  if (id <= 5) return { row: 1, col: id + 1 }
  if (id <= 10) return { row: id - 4, col: 6 }
  if (id <= 15) return { row: 6, col: 16 - id }
  return { row: 21 - id, col: 1 }
}

/** 一次移动里的单格记录 */
interface WalkStep {
  position: number
  laps: number
  /** 这一步顺带拿到的金币（经过起点） */
  coins: number
  /** 是否跨过了起点 */
  crossed: boolean
}

/** 从起点位置出发，把一次掷骰拆成逐格路径 */
function buildPath(start: number, steps: number, laps: number): WalkStep[] {
  const path: WalkStep[] = []
  let pos = start
  let lap = laps
  for (let i = 0; i < steps; i += 1) {
    pos = (pos + 1) % BOARD_SIZE
    const crossed = pos === 0
    let coins = 0
    if (crossed) {
      lap += 1
      coins += ECON.board.passStart + ECON.board.lapBonus
    }
    path.push({ position: pos, laps: lap, coins, crossed })
  }
  return path
}

export default function Town() {
  const { state, dispatch } = useGame()
  const { save } = state
  const { player, flags } = save

  // 存档里的位置可能被改坏，展示时归一化到 0~19
  const pos = ((save.board.position % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE
  // 小人用当前套装的立绘，裁成圆形头像贴在格子上
  const walkerImage = getItem(save.wardrobe.equipped.outfit ?? 'outfit-school')?.image
  // 主界面左边的合照：同一套立绘 + 脚边的宠物
  const petImage = save.pet ? PET_SPECIES[save.pet.species].image : null
  const need = player.level * ECON.levelExp
  const expPct = Math.min(100, Math.round((player.exp / Math.max(1, need)) * 100))

  const [dice, setDice] = useState(1)
  const [rolling, setRolling] = useState(false)
  const [moving, setMoving] = useState(false)
  const [fast, setFast] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [centerBroken, setCenterBroken] = useState(false)
  const [walkerBroken, setWalkerBroken] = useState(false)
  const [heroBroken, setHeroBroken] = useState(false)
  const [brokenCells, setBrokenCells] = useState<Record<number, boolean>>({})
  const [confirmReset, setConfirmReset] = useState(false)
  const [soundOff, setSoundOff] = useState(false)
  // 设置面板里正在编辑的 webhook，保存后才写 localStorage
  const [hookInput, setHookInput] = useState('')
  // 家长配置的限时活动；没配就是 null，界面不显示
  const [event, setEvent] = useState<ActiveEvent | null>(null)

  const fastRef = useRef(false)
  const aliveRef = useRef(true)
  const stepTimers = useRef<number[]>([])
  const diceTicker = useRef<number | null>(null)
  const diceTimer = useRef<number | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)

  // 离开场景时清掉所有计时器，避免卸载后继续 dispatch
  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      stepTimers.current.forEach((id) => window.clearTimeout(id))
      stepTimers.current = []
      if (diceTicker.current !== null) window.clearInterval(diceTicker.current)
      if (diceTimer.current !== null) window.clearTimeout(diceTimer.current)
    }
  }, [])

  // 活动配置只在进小镇时读一次，改配置后刷新页面即可生效
  useEffect(() => {
    let alive = true
    loadEventConfig().then((cfg) => {
      if (alive) setEvent(cfg)
    })
    return () => {
      alive = false
    }
  }, [])

  /** 落格事件：到达终点后只触发一次。refund 是这次移动里跨过起点拿到的金币 */
  function landOn(cell: BoardCell, refund: number) {
    switch (cell.type) {
      case 'quiz':
        dispatch({
          type: 'startQuiz',
          run: {
            cellId: cell.id,
            cellName: cell.name,
            unitId: cell.unitId ?? 'u1',
            count: cell.count ?? 6,
            bonus: cell.bonus ?? 1,
            // 记下掷骰前的位置，中途退出时退回原处
            from: { position: pos, laps: save.board.laps },
            refund,
          },
        })
        break

      case 'shop': {
        if (!cell.shopId) break
        if (cell.unlockLevel && cell.unlockLevel > player.level) {
          dispatch({ type: 'toast', message: `这里还没开门，先升到 ${cell.unlockLevel} 级吧` })
        } else {
          dispatch({ type: 'openShop', shopId: cell.shopId })
        }
        break
      }

      case 'chance': {
        const pool = [...ECON.chance.plus, ...ECON.chance.minus]
        const amount = pool[Math.floor(Math.random() * pool.length)]
        dispatch({ type: 'addCoins', amount })
        dispatch({
          type: 'toast',
          message: amount >= 0 ? `捡到 ${amount} 金币` : `被风吹走 ${-amount} 金币`,
        })
        break
      }

      case 'chest': {
        const amount = ECON.chest[Math.floor(Math.random() * ECON.chest.length)]
        dispatch({ type: 'addCoins', amount })
        dispatch({ type: 'toast', message: `宝箱里有 ${amount} 金币` })
        break
      }

      case 'rest':
        dispatch({ type: 'addCoins', amount: ECON.board.restCoins })
        dispatch({ type: 'toast', message: `歇了一会儿，捡到 ${ECON.board.restCoins} 金币` })
        break

      case 'start':
        // 经过起点时 buildPath 已经发过「经过 +20」和「整圈 +30」，落格这里不再重复给，
        // 否则停在 0 格会一次拿 70，比正常走一圈还多。
        break

      case 'pet':
        dispatch({ type: 'go', scene: 'pet' })
        break

      default:
        break
    }
  }

  /** 逐格推进，走完再结算落格 */
  function walk(path: WalkStep[]) {
    let index = 0
    // 累计这一步跨过起点拿到的金币，退出答题时要原样扣回
    let gained = 0

    const step = () => {
      if (!aliveRef.current) return

      if (index >= path.length) {
        setMoving(false)
        setFast(false)
        fastRef.current = false
        landOn(getCell(path[path.length - 1].position), gained)
        return
      }

      const item = path[index]
      index += 1
      gained += item.coins
      dispatch({ type: 'moveTo', position: item.position, laps: item.laps, coins: item.coins })

      if (item.crossed) {
        dispatch({
          type: 'toast',
          message: `经过起点 +${ECON.board.passStart}，整圈奖励 +${ECON.board.lapBonus}`,
        })
      }

      // 每一步重新读一次速度，点了「跳过」后立刻生效
      const delay = fastRef.current ? STEP_FAST_MS : STEP_MS
      stepTimers.current.push(window.setTimeout(step, delay))
    }

    stepTimers.current.push(window.setTimeout(step, STEP_MS))
  }

  function roll() {
    if (rolling || moving) return

    stepTimers.current.forEach((id) => window.clearTimeout(id))
    stepTimers.current = []
    setRolling(true)
    setFast(false)
    fastRef.current = false

    const face = 1 + Math.floor(Math.random() * 6)
    diceTicker.current = window.setInterval(() => {
      setDice(1 + Math.floor(Math.random() * 6))
    }, 70)

    diceTimer.current = window.setTimeout(() => {
      if (!aliveRef.current) return
      if (diceTicker.current !== null) {
        window.clearInterval(diceTicker.current)
        diceTicker.current = null
      }
      setDice(face)
      setRolling(false)
      setMoving(true)
      walk(buildPath(pos, face, save.board.laps))
    }, ROLL_MS)
  }

  /** 跳过：只加速后续格子，不打断当前这一步 */
  function skip() {
    setFast(true)
    fastRef.current = true
  }

  function openSettings() {
    // initAudio 在 App 的 effect 里跑，打开设置时再同步一次静音状态最稳
    setSoundOff(isMuted())
    // 回显已保存的 webhook（本地已存的话）
    setHookInput(getWebhook())
    setConfirmReset(false)
    setSettingsOpen(true)
  }

  function toggleSound() {
    const next = !isMuted()
    setMuted(next)
    setSoundOff(next)
  }

  function handleSaveHook() {
    if (saveWebhook(hookInput)) {
      dispatch({ type: 'toast', message: hookInput.trim() ? '推送地址已保存' : '已关闭成绩推送' })
    } else {
      dispatch({ type: 'toast', message: '地址填错了，要飞书机器人 webhook' })
    }
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const data = await importSave(file)
      dispatch({ type: 'replaceSave', data })
      setSettingsOpen(false)
    } catch (err) {
      const message =
        err instanceof Error && err.message.includes('知识小镇')
          ? err.message
          : '存档读取失败，请确认选的是导出的 JSON 文件'
      dispatch({ type: 'toast', message })
    } finally {
      event.target.value = ''
    }
  }

  function handleReset() {
    dispatch({ type: 'reset' })
    setSettingsOpen(false)
    setConfirmReset(false)
  }

  function closeIntro() {
    dispatch({
      type: 'patchSave',
      data: { ...save, flags: { ...flags, seenIntro: true } },
    })
  }

  const walker = gridOf(pos)

  return (
    <div className="screen town">
      <header className="topbar town-topbar">
        <span className="pill" title="金币">
          <Icon name="coin" size={18} /> <b>{player.coins}</b>
        </span>

        <div className="town-level" title={`经验 ${player.exp} / ${need}`}>
          <span className="town-level__tag">Lv.{player.level}</span>
          <div className="town-level__bar">
            <div className="town-level__fill" style={{ width: `${expPct}%` }} />
          </div>
          <span className="town-level__exp">
            {player.exp}/{need}
          </span>
        </div>

        <div className="spacer" />
        <span className="town-name">🧍‍♀️ {player.name}</span>
      </header>

      {event && (
        <button
          type="button"
          className="town-event"
          onClick={() =>
            dispatch({
              type: 'startQuiz',
              run: {
                // 活动不占棋盘格，用 -1 记统计
                cellId: -1,
                cellName: event.title,
                unitId: event.unitId,
                count: event.count,
                bonus: event.bonus,
              },
            })
          }
        >
          <span className="town-event__badge">限时</span>
          <b className="town-event__title">{event.title}</b>
          {event.desc && <span className="town-event__desc">{event.desc}</span>}
          <span className="town-event__go">去练习 →</span>
        </button>
      )}

      <div className="town-stage">
        {/* DOM 顺序是「棋盘 → 侧栏」：宽屏并排时侧栏自然落在右边，
            手机 column 时棋盘在上、工具条在下，两边都不需要 order 反转 */}

        <div className="town-board">
          {/* 草地纹理铺在格子缝隙里，加载失败就退回纯色底 */}
          <img
            className="town-board__bg"
            src={assetUrl('assets/map/ground-grass.webp')}
            alt=""
            aria-hidden
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
          {BOARD.map((cell) => {
            const { row, col } = gridOf(cell.id)
            const locked = cell.unlockLevel !== undefined && cell.unlockLevel > player.level
            const here = cell.id === pos
            const className = [
              'town-cell',
              `town-cell--${cell.type}`,
              locked ? 'town-cell--locked' : '',
              here ? 'town-cell--here' : '',
            ]
              .filter(Boolean)
              .join(' ')

            return (
              <div
                key={cell.id}
                className={className}
                style={{ gridRow: row, gridColumn: col }}
                title={cell.desc ?? cell.name}
              >
                <CellIcon
                  cell={cell}
                  broken={Boolean(brokenCells[cell.id])}
                  onBroken={() => setBrokenCells((prev) => ({ ...prev, [cell.id]: true }))}
                />
                <span className="town-cell__name">{cell.name}</span>
                {locked && (
                  <span className="town-cell__lock">
                    <Icon name="lock" size={14} />
                  </span>
                )}
              </div>
            )
          })}

          <div className="town-center">
            {centerBroken ? (
              <>
                <span className="town-sun" aria-hidden>
                  ☀️
                </span>
                <span className="town-cloud town-cloud--a" aria-hidden>
                  ☁️
                </span>
                <span className="town-cloud town-cloud--b" aria-hidden>
                  ☁️
                </span>
                <span className="town-house" aria-hidden>
                  🏡
                </span>
                <span className="town-tree town-tree--a" aria-hidden>
                  🌳
                </span>
                <span className="town-tree town-tree--b" aria-hidden>
                  🌲
                </span>
                <span className="town-flower" aria-hidden>
                  🌷
                </span>
              </>
            ) : (
              <img
                className="town-center__art"
                src={assetUrl('assets/map/town-center.webp')}
                alt=""
                onError={() => setCenterBroken(true)}
              />
            )}

            <div className="town-center__panel">
              <div className={`town-die${rolling ? ' town-die--rolling' : ''}`} aria-label={`骰子 ${dice} 点`}>
                {Array.from({ length: 9 }, (_, i) => (
                  <span
                    key={i}
                    className={`town-die__pip${DICE_PIPS[dice].includes(i) ? ' is-on' : ''}`}
                  />
                ))}
              </div>

              {moving ? (
                <button type="button" className="btn btn--sm town-skip" onClick={skip}>
                  跳过 ⏩
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn--primary town-roll"
                  onClick={roll}
                  disabled={rolling}
                >
                  {rolling ? (
                    '骰子转呀转…'
                  ) : (
                    <>
                      掷骰子 <Icon name="dice" size={18} />
                    </>
                  )}
                </button>
              )}

              <span className="town-hint">
                {moving ? '正在赶路…' : rolling ? '看看几点…' : '经过家就能领到零花钱'}
              </span>
            </div>
          </div>

          <div
            className={`town-walker${fast ? ' town-walker--fast' : ''}`}
            style={{
              left: `${((walker.col - 0.78) / 6) * 100}%`,
              top: `${((walker.row - 0.78) / 6) * 100}%`,
            }}
            aria-hidden
          >
            {walkerImage && !walkerBroken ? (
              <img
                className="town-walker__face"
                src={assetUrl(walkerImage)}
                alt=""
                onError={() => setWalkerBroken(true)}
              />
            ) : (
              '🧍‍♀️'
            )}
          </div>
        </div>

        <aside className="town-side">
          <section className="town-hero" aria-label="我和小伙伴的合照">
            <div className="town-hero__stage">
              {walkerImage && !heroBroken ? (
                <img
                  className="town-hero__figure"
                  src={assetUrl(walkerImage)}
                  alt="角色立绘"
                  onError={() => setHeroBroken(true)}
                />
              ) : (
                <span className="town-hero__fallback" aria-hidden>
                  🧍‍♀️
                </span>
              )}
              {petImage && (
                <img
                  className="town-hero__pet"
                  src={assetUrl(petImage)}
                  alt="我的宠物"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
              )}
            </div>
          </section>

          <nav className="town-tools">
            <button type="button" className="btn town-tool" onClick={() => dispatch({ type: 'go', scene: 'wardrobe' })}>
              <Icon name="wardrobe" size={19} />
              衣柜
            </button>
            <button type="button" className="btn town-tool" onClick={() => dispatch({ type: 'go', scene: 'pet' })}>
              <Icon name="pet" size={19} />
              宠物
            </button>
            <button type="button" className="btn town-tool" onClick={() => dispatch({ type: 'go', scene: 'room' })}>
              <Icon name="room" size={19} />
              房间
            </button>
            <button type="button" className="btn town-tool" onClick={() => dispatch({ type: 'go', scene: 'mistakes' })}>
              <Icon name="mistakes" size={19} />
              错题本
            </button>
            <button type="button" className="btn town-tool" onClick={openSettings}>
              <Icon name="settings" size={19} />
              设置
            </button>
          </nav>
        </aside>
      </div>

      {settingsOpen && (
        <div className="modal-mask" onClick={() => setSettingsOpen(false)}>
          <div className="modal town-settings" onClick={(e) => e.stopPropagation()}>
            <h2>小镇设置</h2>

            <div className="town-setting">
              <div>
                <b>音效</b>
                <p className="town-setting__desc">答对时播放的鼓励语音</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={!soundOff}
                aria-label="音效"
                className={`town-switch${soundOff ? '' : ' is-on'}`}
                onClick={toggleSound}
              >
                <span />
              </button>
            </div>

            <div className="town-setting town-setting--stack">
              <div>
                <b>成绩推送</b>
                <p className="town-setting__desc">
                  填飞书机器人 webhook，答题结算时推一条消息；只存在这台设备的浏览器里，清空即关闭
                </p>
              </div>
              <div className="row">
                <input
                  type="password"
                  className="town-setting__input"
                  value={hookInput}
                  placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/..."
                  onChange={(e) => setHookInput(e.target.value)}
                />
                <button type="button" className="btn btn--sm" onClick={handleSaveHook}>
                  保存
                </button>
              </div>
            </div>

            <div className="town-setting">
              <div>
                <b>存档</b>
                <p className="town-setting__desc">换设备时可以用文件搬过去</p>
              </div>
              <div className="row">
                <button type="button" className="btn btn--sm" onClick={() => exportSave(save)}>
                  导出
                </button>
                <button type="button" className="btn btn--sm" onClick={() => fileRef.current?.click()}>
                  导入
                </button>
              </div>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={handleImport}
            />

            <div className="town-setting">
              <div>
                <b>重新开始</b>
                <p className="town-setting__desc">金币、衣服、宠物都会清空</p>
              </div>
              {confirmReset ? (
                <div className="row">
                  <button type="button" className="btn btn--sm" onClick={() => setConfirmReset(false)}>
                    再想想
                  </button>
                  <button type="button" className="btn btn--sm town-danger" onClick={handleReset}>
                    确定重来
                  </button>
                </div>
              ) : (
                <button type="button" className="btn btn--sm" onClick={() => setConfirmReset(true)}>
                  重新开始
                </button>
              )}
            </div>

            <button type="button" className="btn btn--primary town-close" onClick={() => setSettingsOpen(false)}>
              好啦
            </button>
          </div>
        </div>
      )}

      {!flags.seenIntro && !settingsOpen && (
        <div className="modal-mask">
          <div className="modal town-intro">
            <h2>欢迎来到知识小镇</h2>
            <p className="town-intro__lead">从家门口出发，骰子带你逛一圈。</p>
            <ul className="town-intro__list">
              <li>
                <Icon name="dice" size={16} /> 掷骰子走格子，答对数学题就能拿金币。
              </li>
              <li>
                <Icon name="wardrobe" size={16} /> 金币可以买衣服、养宠物、布置自己的房间。
              </li>
              <li>
                <Icon name="coin" size={16} /> 每次经过家都会领到零花钱，走满一圈还有额外奖励。
              </li>
            </ul>
            <button type="button" className="btn btn--primary town-close" onClick={closeIntro}>
              开始
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
