/**
 * 限时活动入口。
 *
 * 家长改 public/config/event.json 就能上下线，不用改代码、不用重新构建：
 * 线上地址是 /study-town/config/event.json，随构建一起发布。
 *
 * 配置缺失、格式不对、过了截止日期，都当「没有活动」处理，不影响游戏。
 */

/** config/event.json 的原始结构，字段都允许缺省 */
interface EventConfig {
  /** 总开关；不写或 false 都不显示 */
  active?: boolean
  /** 横幅主标题，如「运算律特训」 */
  title?: string
  /** 横幅副标题，写奖励说明，如「仅限本周 · 1.5 倍奖励」 */
  desc?: string
  /** 进哪个单元，如 u4 */
  unitId?: string
  /** 一轮几题，默认 6 */
  count?: number
  /** 金币倍率，1.5 表示 1.5 倍，默认 1 */
  bonus?: number
  /** 截止日期 YYYY-MM-DD，当天结束前有效；不写表示长期 */
  until?: string
}

/** 校验通过、可以摆到界面上的活动 */
export interface ActiveEvent {
  title: string
  desc: string
  unitId: string
  count: number
  bonus: number
  until?: string
}

/** 加载活动配置；没有可用活动时返回 null */
export async function loadEventConfig(): Promise<ActiveEvent | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}config/event.json`, { cache: 'no-store' })
    if (!res.ok) return null
    return normalize((await res.json()) as EventConfig)
  } catch {
    // 没配活动是正常情况，静默跳过
    return null
  }
}

function normalize(raw: EventConfig | null): ActiveEvent | null {
  if (!raw || !raw.active) return null
  if (!raw.title || !raw.unitId) return null

  // 过了截止日期、或者日期写坏，都按活动已结束处理
  if (raw.until) {
    const end = new Date(`${raw.until}T23:59:59`)
    if (Number.isNaN(end.getTime()) || Date.now() > end.getTime()) return null
  }

  return {
    title: raw.title,
    desc: raw.desc ?? '',
    unitId: raw.unitId,
    count: Math.max(1, Math.floor(raw.count ?? 6)),
    bonus: raw.bonus && raw.bonus > 0 ? raw.bonus : 1,
    until: raw.until,
  }
}
