import type { QuizResult, Question } from './types'
import { stars } from './economy'

/**
 * 成绩推送（可选功能）。
 *
 * 只走飞书群机器人：webhook 由玩家在「设置」面板里自己填，存在 localStorage，
 * 刷新后仍在；填了就推，没填就静默跳过，绝不影响游戏。
 *
 * 为什么不放配置文件：本项目面向 GitHub Pages 这类纯静态公开托管，
 * 任何打包进产物的地址都相当于公开，所以凭据只留在用户自己的浏览器里。
 *
 * 与私有版 study-town 的差异（合并上游代码时请逐条重打）：
 *   1. 删掉「本站服务端中转」通道，只保留飞书直连
 *   2. 配置来源从 config/push.json 改为 localStorage['studyTown.push.v1']
 *   3. 对外的 pushQuizResult 签名没变，Quiz.tsx 等调用方无需改动
 */

/** localStorage 键名，与存档键 studyTown.save.v1 保持同一命名风格 */
const PUSH_KEY = 'studyTown.push.v1'

interface PushConfig {
  /** 飞书机器人 webhook 完整地址 */
  webhook?: string
}

/** 运行时缓存的 webhook，空串表示未配置 */
let webhook = ''

/** 只认飞书/Lark 机器人地址，挡掉误填的普通网址 */
function isFeishuWebhook(url: string): boolean {
  if (!/^https:\/\//i.test(url)) return false
  return url.includes('feishu.cn/') || url.includes('larksuite.com/')
}

/** 读 localStorage 里的配置，损坏或被禁用时按未配置处理 */
function readStored(): string {
  try {
    const raw = localStorage.getItem(PUSH_KEY)
    if (!raw) return ''
    const cfg = JSON.parse(raw) as PushConfig | null
    return typeof cfg?.webhook === 'string' ? cfg.webhook.trim() : ''
  } catch {
    return ''
  }
}

/** 应用启动时读一次，之后靠 saveWebhook 更新内存值 */
export function loadPushConfig(): void {
  webhook = readStored()
}

/** 当前生效的 webhook，给设置面板回显用 */
export function getWebhook(): string {
  return webhook
}

/**
 * 保存 webhook；传空串等于清除。
 * 返回 false 表示地址格式不对或存储失败，调用方据此提示。
 */
export function saveWebhook(raw: string): boolean {
  const url = raw.trim()
  if (url && !isFeishuWebhook(url)) return false
  try {
    if (url) localStorage.setItem(PUSH_KEY, JSON.stringify({ webhook: url }))
    else localStorage.removeItem(PUSH_KEY)
  } catch {
    return false
  }
  webhook = url
  return true
}

/** 去掉 HTML 标签，飞书只收纯文本 */
function plain(html: string): string {
  return html
    .replace(/<svg[\s\S]*?<\/svg>/g, '（图）')
    .replace(/<br\s*\/?>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function wrongLines(list: Question[], limit = 5): string[] {
  return list.slice(0, limit).map((q, i) => `${i + 1}) ${plain(q.html)} → ${q.answer}`)
}

/** 拼结算文案，纯文本、换行分隔 */
function buildMessage(result: QuizResult, cellName: string, coinsNow: number): string {
  const star = stars(result.correct, result.total)
  const lines = [
    `【知识小镇 · 练习】${cellName} 通关！`,
    `结果：答对 ${result.correct}/${result.total}，${'⭐'.repeat(star) || '继续加油'}`,
    `获得：金币 +${result.coins}（当前 ${coinsNow}）`,
  ]
  if (result.wrong.length > 0) {
    lines.push(`本轮错题 ${result.wrong.length} 道：`)
    lines.push(...wrongLines(result.wrong))
  } else {
    lines.push('错题：无')
  }
  return lines.join('\n')
}

/** 直连飞书机器人；失败只吞掉，不影响游戏 */
function sendToFeishu(text: string): void {
  fetch(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ msg_type: 'text', content: { text } }),
  }).catch(() => {
    // 推送失败不影响游戏
  })
}

/** 推送一次答题结算 */
export function pushQuizResult(result: QuizResult, cellName: string, coinsNow: number): void {
  if (!webhook) return
  sendToFeishu(buildMessage(result, cellName, coinsNow))
}
