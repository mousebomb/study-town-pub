/**
 * 鼓励语音。
 * 音频由 tools/gen-voice.mjs 调 mbai-platform 的 cosyvoice2-instruct 生成，
 * 带情绪指令（兴奋、雀跃、语速偏快），音色在 narrator_f / narrator_m / hero / heroine 间轮换。
 */

type PraiseLevel = 'low' | 'mid' | 'high'

const CLIPS: Record<PraiseLevel, string[]> = {
  low: ['praise-low-1', 'praise-low-2', 'praise-low-3', 'praise-low-4', 'praise-low-5'],
  mid: ['praise-mid-1', 'praise-mid-2', 'praise-mid-3', 'praise-mid-4'],
  high: ['praise-high-1', 'praise-high-2', 'praise-high-3', 'praise-high-4'],
}

/** 满星专用，情绪拉满的三条 */
const PERFECT = ['praise-top-1', 'praise-top-2', 'praise-top-3']

const MUTE_KEY = 'studyTown.sound.v1'

let muted = false
const cache = new Map<string, HTMLAudioElement>()

function baseUrl(): string {
  return `${import.meta.env.BASE_URL}audio/`
}

function getAudio(name: string): HTMLAudioElement {
  let audio = cache.get(name)
  if (!audio) {
    audio = new Audio(`${baseUrl()}${name}.mp3`)
    audio.preload = 'auto'
    cache.set(name, audio)
  }
  return audio
}

/** 预加载，避免第一次播放时有延迟 */
export function initAudio(): void {
  muted = localStorage.getItem(MUTE_KEY) === '1'
  for (const name of [...Object.values(CLIPS).flat(), ...PERFECT]) getAudio(name).load()
}

export function isMuted(): boolean {
  return muted
}

export function setMuted(value: boolean): void {
  muted = value
  try {
    localStorage.setItem(MUTE_KEY, value ? '1' : '0')
  } catch {
    // 忽略
  }
}

/** 按连对题数选一档鼓励语音；满星从 top 组里抽 */
export function playPraise(streak: number, perfect = false): void {
  if (muted) return
  const names = perfect ? PERFECT : CLIPS[streak >= 5 ? 'high' : streak >= 3 ? 'mid' : 'low']
  playClip(names[Math.floor(Math.random() * names.length)])
}

function playClip(name: string): void {
  try {
    const audio = getAudio(name)
    audio.currentTime = 0
    void audio.play().catch(() => {
      // 浏览器拦截自动播放时静默失败，不影响游戏
    })
  } catch {
    // 忽略
  }
}
