import {
  createContext,
  useContext,
  useEffect,
  useReducer,
  type Dispatch,
  type ReactNode,
} from 'react'
import type { PetSpecies, Question, QuizResult, SaveData, Scene, Slot } from './types'
import { ECON } from './economy'
import { getItem } from './items'
import { applyItemEffect, tickPet } from './pet'
import { canPlace, canPlaceOnWall, firstFreeSpot, firstFreeWallSpot, isWallItem } from './room'
import { clearSave, defaultSave, loadSave, saveSave } from './save'

/** 一次答题会话的静态配置，由棋盘的答题格给出 */
export interface QuizRun {
  cellId: number
  cellName: string
  unitId: string
  count: number
  bonus: number
  /** 错题重练：直接使用这里给的题目，不再现场出题 */
  retry?: boolean
  questions?: Question[]
  /** 掷骰前的位置：答题中途退出时退回这里，避免靠逃课推进棋盘刷圈 */
  from?: { position: number; laps: number }
  /** 这一步经过起点拿到的金币，中途退出时一并扣回 */
  refund?: number
}

export interface GameState {
  save: SaveData
  scene: Scene
  shopId: string | null
  quiz: QuizRun | null
  result: QuizResult | null
  toast: string | null
}

export type Action =
  | { type: 'go'; scene: Scene }
  | { type: 'openShop'; shopId: string }
  | { type: 'startQuiz'; run: QuizRun }
  | { type: 'finishQuiz'; result: QuizResult }
  | { type: 'abandonQuiz' }
  | { type: 'closeResult' }
  | { type: 'moveTo'; position: number; laps: number; coins: number }
  | { type: 'addCoins'; amount: number }
  | { type: 'buy'; itemId: string }
  | { type: 'equip'; slot: Slot; itemId: string }
  | { type: 'adopt'; species: PetSpecies; name: string }
  | { type: 'usePetItem'; itemId: string }
  | { type: 'equipPet'; slot: 'outfit' | 'accessory'; itemId: string }
  | { type: 'placeFurniture'; itemId: string; x: number; y: number; rot?: number; wall?: 'back' | 'side' }
  | { type: 'applySurface'; itemId: string }
  | { type: 'removeFurniture'; itemId: string }
  | { type: 'replaceSave'; data: SaveData }
  | { type: 'patchSave'; data: SaveData }
  | { type: 'reset' }
  | { type: 'toast'; message: string }
  | { type: 'clearToast' }
  | { type: 'closeResult' }

/** 错题去重用的签名：同一道题（生成器 + 题干 + 答案）算一条 */
export function questionKey(q: Question): string {
  return `${q.tag}|${q.answer}|${q.html}`
}

function initialState(): GameState {
  const save = loadSave()
  return {
    save,
    scene: 'town',
    shopId: null,
    quiz: null,
    result: null,
    toast: null,
  }
}

/** 加经验并处理升级，升级时发金币 */
function grantExp(save: SaveData, exp: number): SaveData {
  const player = { ...save.player, exp: save.player.exp + exp }
  const need = ECON.levelExp
  let coins = save.player.coins
  let leveled = player.level

  while (player.exp >= leveled * need) {
    player.exp -= leveled * need
    leveled += 1
    coins += ECON.levelReward
  }
  player.level = leveled
  player.coins = coins
  return { ...save, player }
}

/** 买过的东西按种类进各自的仓库。食物可重复购买，所以永远不算「已拥有」 */
function ownsItem(save: SaveData, itemId: string, kind: string): boolean {
  if (kind === 'food') return false
  if (kind === 'wear') return save.wardrobe.owned.includes(itemId)
  // 家具和房间材质都存在 room.owned 里
  if (kind === 'furniture' || kind === 'surface') return (save.room?.owned ?? []).includes(itemId)
  return (save.pet?.owned ?? []).includes(itemId)
}

function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'go':
      return { ...state, scene: action.scene }

    case 'openShop':
      return { ...state, scene: 'shop', shopId: action.shopId }

    case 'startQuiz':
      return { ...state, scene: 'quiz', quiz: action.run, result: null }

    case 'closeResult':
      return { ...state, result: null }

    /**
     * 答题中途退出：棋子退回掷骰前的位置，跨过起点拿的钱也收回。
     * 不这么做的话，落到答题格后一键退出就能继续掷骰子，靠反复刷圈白拿零花钱。
     */
    case 'abandonQuiz': {
      const run = state.quiz
      if (!run?.from) return { ...state, quiz: null }
      const save: SaveData = {
        ...state.save,
        board: run.from,
        player: {
          ...state.save.player,
          // 兜底不小于 0：这一步的钱可能已经被花掉
          coins: Math.max(0, state.save.player.coins - (run.refund ?? 0)),
        },
      }
      return { ...state, save, quiz: null }
    }

    case 'patchSave':
      return { ...state, save: action.data }

    case 'finishQuiz': {
      const { result } = action
      let save: SaveData = {
        ...state.save,
        player: { ...state.save.player, coins: state.save.player.coins + result.coins },
      }
      save = grantExp(save, result.correct * 10)

      if (result.retry) {
        // 错题重练：答对的题从错题本移除，答错的不再累加次数
        const done = new Set((result.corrected ?? []).map(questionKey))
        save = {
          ...save,
          quiz: {
            ...save.quiz,
            wrongBook: save.quiz.wrongBook.filter((it) => !done.has(questionKey(it.q))),
          },
        }
      } else {
        save = {
          ...save,
          quiz: {
            ...save.quiz,
            stats: {
              ...save.quiz.stats,
              [result.cellId]: {
                correct: (save.quiz.stats[result.cellId]?.correct ?? 0) + result.correct,
                total: (save.quiz.stats[result.cellId]?.total ?? 0) + result.total,
              },
            },
          },
        }
        save = mergeWrongBook(save, result.wrong)
      }
      return { ...state, save, result }
    }

    case 'moveTo': {
      const save: SaveData = {
        ...state.save,
        board: { position: action.position, laps: action.laps },
        player: { ...state.save.player, coins: state.save.player.coins + action.coins },
      }
      return { ...state, save }
    }

    case 'addCoins': {
      const save: SaveData = {
        ...state.save,
        player: { ...state.save.player, coins: Math.max(0, state.save.player.coins + action.amount) },
      }
      return { ...state, save }
    }

    case 'buy': {
      const item = getItem(action.itemId)
      if (!item) return state
      const { save } = state
      // 领养类商品：带 species 的宠物。已有宠物时不允许再领养
      const isAdoption = item.kind === 'pet' && Boolean(item.species)
      if (ownsItem(save, item.id, item.kind)) {
        return { ...state, toast: '这个已经买过啦' }
      }
      if (isAdoption && save.pet) {
        return { ...state, toast: '已经有一只小伙伴了' }
      }
      if (save.player.coins < item.price) {
        return { ...state, toast: `还差 ${item.price - save.player.coins} 金币` }
      }
      if ((item.kind === 'pet' || item.kind === 'food') && !save.pet && !isAdoption) {
        return { ...state, toast: '先去领养一只小宠物吧' }
      }

      const next: SaveData = {
        ...save,
        player: { ...save.player, coins: save.player.coins - item.price },
      }

      if (item.kind === 'wear') {
        next.wardrobe = {
          ...next.wardrobe,
          owned: [...next.wardrobe.owned, item.id],
          // 衣服买了立刻穿上，省一步操作
          equipped: item.slot ? { ...next.wardrobe.equipped, [item.slot]: item.id } : next.wardrobe.equipped,
        }
      } else if (item.kind === 'surface') {
        // 材质买完就直接换上，不占 layout
        const room = next.room ?? { owned: [], layout: [] }
        next.room = {
          ...room,
          owned: [...room.owned, item.id],
          floor: item.surface?.target === 'floor' ? item.id : room.floor,
          wallpaper: item.surface?.target === 'wall' ? item.id : room.wallpaper,
        }
      } else if (item.kind === 'furniture') {
        const room = next.room ?? { owned: [], layout: [] }
        // 墙面件挂墙，地面件找空格；两种都可能找不到，那就先只进仓库
        const spot = isWallItem(item.id) ? firstFreeWallSpot(room, item.id) : firstFreeSpot(room, item.id)
        next.room = {
          owned: [...room.owned, item.id],
          layout: spot ? [...room.layout, spot] : room.layout,
        }
      } else if (isAdoption && item.species) {
        // 领养：pet-cat / pet-dog 这类带 species 的商品
        next.pet = {
          species: item.species,
          name: action.itemId === 'pet-cat' ? '咪咪' : '豆豆',
          hunger: 80,
          mood: 80,
          intimacy: 20,
          owned: [],
          equipped: {},
          lastFedAt: Date.now(),
          lastTickAt: Date.now(),
        }
      } else if (next.pet) {
        next.pet = { ...next.pet, owned: [...next.pet.owned, item.id] }
      }

      return { ...state, save: next, toast: `买到「${item.name}」啦` }
    }

    case 'equip': {
      const { owned } = state.save.wardrobe
      if (!owned.includes(action.itemId)) return state
      return {
        ...state,
        save: {
          ...state.save,
          wardrobe: {
            ...state.save.wardrobe,
            equipped: { ...state.save.wardrobe.equipped, [action.slot]: action.itemId },
          },
        },
      }
    }

    case 'adopt': {
      if (state.save.pet) return { ...state, toast: '已经有一只小伙伴了' }
      const now = Date.now()
      return {
        ...state,
        save: {
          ...state.save,
          pet: {
            species: action.species,
            name: action.name,
            hunger: 80,
            mood: 80,
            intimacy: 20,
            owned: [],
            equipped: {},
            lastFedAt: now,
            lastTickAt: now,
          },
        },
      }
    }

    case 'usePetItem': {
      const item = getItem(action.itemId)
      if (!item || !state.save.pet) return state
      if (!state.save.pet.owned.includes(item.id)) return state
      const pet = tickPet(state.save.pet, Date.now())
      // 食物和玩具都是消耗品：用掉一个就从仓库里减一个
      const owned = [...pet.owned]
      owned.splice(owned.indexOf(item.id), 1)
      return {
        ...state,
        save: { ...state.save, pet: { ...applyItemEffect(pet, item), owned } },
        toast: item.effect?.hunger ? '吃得真香' : '玩得很开心',
      }
    }

    case 'equipPet': {
      const pet = state.save.pet
      if (!pet || !pet.owned.includes(action.itemId)) return state
      return {
        ...state,
        save: {
          ...state.save,
          pet: { ...pet, equipped: { ...pet.equipped, [action.slot]: action.itemId } },
        },
      }
    }

    case 'placeFurniture': {
      const room = state.save.room
      const rot = action.rot ?? 0
      if (!room) return { ...state, toast: '这里放不下' }
      // 墙面件走墙面判定：位置是沿墙起点，不占地面
      if (action.wall) {
        if (!canPlaceOnWall(room, action.itemId, action.wall, action.x)) return { ...state, toast: '这里放不下' }
        const layout = room.layout.filter((p) => p.itemId !== action.itemId)
        return {
          ...state,
          save: {
            ...state.save,
            room: {
              ...room,
              layout: [...layout, { itemId: action.itemId, x: action.x, y: 0, rot, wall: action.wall }],
            },
          },
        }
      }
      if (!canPlace(room, action.itemId, action.x, action.y, rot)) {
        return { ...state, toast: '这里放不下' }
      }
      const layout = room.layout.filter((p) => p.itemId !== action.itemId)
      return {
        ...state,
        save: {
          ...state.save,
          room: { ...room, layout: [...layout, { itemId: action.itemId, x: action.x, y: action.y, rot }] },
        },
      }
    }

    case 'applySurface': {
      const room = state.save.room
      if (!room || !room.owned.includes(action.itemId)) return state
      const item = getItem(action.itemId)
      if (item?.surface?.target === 'floor') {
        return { ...state, save: { ...state.save, room: { ...room, floor: action.itemId } } }
      }
      if (item?.surface?.target === 'wall') {
        return { ...state, save: { ...state.save, room: { ...room, wallpaper: action.itemId } } }
      }
      return state
    }

    case 'removeFurniture': {
      const room = state.save.room
      if (!room) return state
      return {
        ...state,
        save: {
          ...state.save,
          room: { ...room, layout: room.layout.filter((p) => p.itemId !== action.itemId) },
        },
      }
    }

    case 'replaceSave': {
      // 导入后整局重启，避免残留的答题会话指向旧数据
      const data = { ...action.data, meta: { ...action.data.meta, updatedAt: Date.now() } }
      saveSave(data)
      return { save: data, scene: 'town', shopId: null, quiz: null, result: null, toast: '存档已导入' }
    }

    case 'reset': {
      clearSave()
      const data = defaultSave()
      saveSave(data)
      return { save: data, scene: 'town', shopId: null, quiz: null, result: null, toast: '已重新开始' }
    }

    case 'toast':
      return { ...state, toast: action.message }

    case 'clearToast':
      return { ...state, toast: null }

    default:
      return state
  }
}

/** 合并错题本：同题累加次数，最多保留 60 条 */
function mergeWrongBook(save: SaveData, wrong: Question[]): SaveData {
  if (wrong.length === 0) return save
  const book = [...save.quiz.wrongBook]
  for (const q of wrong) {
    const key = questionKey(q)
    const idx = book.findIndex((it) => questionKey(it.q) === key)
    if (idx >= 0) {
      book[idx] = { ...book[idx], count: book[idx].count + 1, lastAt: Date.now() }
    } else {
      book.push({ q, count: 1, lastAt: Date.now() })
    }
  }
  // 超出上限时丢掉最久没出现的那条
  book.sort((a, b) => a.lastAt - b.lastAt)
  return { ...save, quiz: { ...save.quiz, wrongBook: book.slice(-60) } }
}

const GameContext = createContext<{ state: GameState; dispatch: Dispatch<Action> } | null>(null)

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, initialState)

  // 存档防抖：状态连续变化时只在停下来 500ms 后写一次
  useEffect(() => {
    const timer = window.setTimeout(() => saveSave(state.save), 500)
    return () => window.clearTimeout(timer)
  }, [state.save])

  // 进入游戏时结算一次宠物状态的离线衰减
  useEffect(() => {
    if (!state.save.pet) return
    const next = tickPet(state.save.pet)
    if (next !== state.save.pet) {
      dispatch({
        type: 'patchSave',
        data: { ...state.save, pet: next },
      })
    }
    // 只在挂载时跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return <GameContext.Provider value={{ state, dispatch }}>{children}</GameContext.Provider>
}

export function useGame() {
  const ctx = useContext(GameContext)
  if (!ctx) throw new Error('useGame 必须在 GameProvider 内使用')
  return ctx
}

export function useGameState() {
  return useGame().state
}
