/**
 * 生成鼓励语音：调 mbai-platform 的 cosyvoice2-instruct（带情绪指令）。
 *
 *   node tools/gen-voice.mjs --list
 *   node tools/gen-voice.mjs                 全部重新生成
 *   node tools/gen-voice.mjs --only praise-low-1
 *   node tools/gen-voice.mjs --tier high
 *
 * 产物：public/audio/<id>.mp3（单声道 64k，体积小）
 * 溯源：每个片段的 voice / instruct / jobId 记进 tools/voice-manifest.json
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PROMPTS = path.join(ROOT, 'tools/prompts/voice.json')
const OUT_DIR = path.join(ROOT, 'public/audio')
const MANIFEST = path.join(ROOT, 'tools/voice-manifest.json')
const BASE = process.env.MBAI_BASE ?? 'http://192.168.50.8:8000'

const POLL_MS = 2000
const TIMEOUT_MS = 15 * 60 * 1000

/**
 * CosyVoice2 偶尔会把 instruct 本身念出来，表现为时长明显变长（实测 4 字念成 2.5 秒）。
 * 没有本地 ASR，就用「每字秒数」兜底：落在窗口外就重抽，最多 3 次。
 */
const RATIO_MIN = 0.10
const RATIO_MAX = 0.30
const MAX_ATTEMPTS = 3

function speechChars(text) {
  return text.replace(/[，。！？、,.!?\s]/g, '').length
}

function durationOf(file) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
  return Number(String(out).trim())
}

const args = process.argv.slice(2)
const arg = (name, fallback = '') => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : fallback
}
const has = (name) => args.includes(name)

async function api(p, init) {
  const res = await fetch(`${BASE}${p}`, init)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`${p} → ${res.status} ${body.slice(0, 160)}`)
  }
  return res
}

export function baseName(p) {
  return String(p ?? '').split(/[\\/]/).pop() ?? ''
}

async function runJob(params, variant = 'cosyvoice2-instruct') {
  const created = await api('/v1/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ capability: 'audio.tts', variant, params }),
  }).then((r) => r.json())

  const started = Date.now()
  while (Date.now() - started < TIMEOUT_MS) {
    await new Promise((r) => setTimeout(r, POLL_MS))
    const job = await api(`/v1/jobs/${created.id}`).then((r) => r.json())
    if (job.state === 'succeeded') return job
    if (job.state === 'failed' || job.state === 'canceled') {
      throw new Error(`任务失败：${job.error ?? job.state}`)
    }
  }
  throw new Error('任务超时')
}

async function main() {
  const { clips } = JSON.parse(await readFile(PROMPTS, 'utf8'))
  const only = arg('--only')
  const tier = arg('--tier')
  const picked = clips.filter((c) => (!only || c.id === only) && (!tier || c.tier === tier))

  if (has('--list') || picked.length === 0) {
    for (const c of clips) console.log(`${c.tier.padEnd(5)} ${c.id.padEnd(15)} ${c.voice.padEnd(11)} ${c.text}`)
    return
  }

  await api('/v1/health')
  await mkdir(OUT_DIR, { recursive: true })
  const manifest = existsSync(MANIFEST) ? JSON.parse(await readFile(MANIFEST, 'utf8')) : {}

  let ok = 0
  for (const [i, clip] of picked.entries()) {
    process.stdout.write(`[${i + 1}/${picked.length}] ${clip.id} ${clip.voice} …\n`)
    const mp3 = path.join(OUT_DIR, `${clip.id}.mp3`)
    let best = null

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const job = await runJob(
          {
            voice: clip.voice,
            text: clip.text,
            instruct: clip.instruct,
            speed: clip.speed,
          },
          clip.variant ?? 'cosyvoice2-instruct',
        )
        const name = baseName(job.artifacts?.[0]?.path)
        if (!name) throw new Error('没有产物')

        const res = await api(`/v1/jobs/${job.id}/file/${encodeURIComponent(name)}`)
        const wav = path.join(OUT_DIR, `${clip.id}.wav`)
        await writeFile(wav, Buffer.from(await res.arrayBuffer()))

        // 统一转单声道 64k mp3，并切掉首尾静音（模型常带 0.3s 空白，接在连对语音后很难听）
        execFileSync('ffmpeg', [
          '-y', '-loglevel', 'error', '-i', wav,
          '-af', 'silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB:stop_periods=-1:stop_duration=0.1:stop_threshold=-45dB',
          '-ac', '1', '-ar', '24000', '-b:a', '64k', mp3,
        ])
        execFileSync('rm', ['-f', wav])

        const ratio = durationOf(mp3) / speechChars(clip.text)
        const usable = ratio >= RATIO_MIN && ratio <= RATIO_MAX
        if (usable || !best) {
          best = { jobId: job.id, ratio, usable }
        }
        console.log(`    第 ${attempt} 次 ${ratio.toFixed(2)} 秒/字${usable ? ' ✓' : ' ✗ 疑似念了指令'}`)
        if (usable) break
      } catch (err) {
        console.error(`    第 ${attempt} 次失败：${err.message}`)
      }
    }

    if (!best) {
      console.error('    ✗ 全部重试失败')
      continue
    }

    manifest[clip.id] = {
      tier: clip.tier,
      text: clip.text,
      voice: clip.voice,
      instruct: clip.instruct,
      speed: clip.speed,
      variant: clip.variant ?? 'cosyvoice2-instruct',
      jobId: best.jobId,
      secondsPerChar: Number(best.ratio.toFixed(3)),
      file: `public/audio/${clip.id}.mp3`,
    }
    await writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
    ok++
  }
  console.log(`\n完成 ${ok}/${picked.length}`)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
