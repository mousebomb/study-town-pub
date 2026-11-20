#!/usr/bin/env node
/**
 * 墙面件图生图：把 render-wall-art.mjs 出的正视矢量参考图喂给
 * mbai-platform 的 image.edit（qwen-image-edit-2509），细化成绘本质感。
 *
 *   node tools/gen-wall.mjs                  全部四件
 *   node tools/gen-wall.mjs --only furn-wall-art
 *
 * 服务地址读环境变量 MBAI_BASE，默认 http://192.168.50.8:8000。
 * 产物落到 assets-src/wall/gen-<id>.png，溯源写进 assets-manifest.json 的 wall/<id>。
 * 幂等：已存在的产物跳过，失败重试最多 3 次。
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC_DIR = path.join(ROOT, 'assets-src/wall')
const MANIFEST = path.join(ROOT, 'assets-manifest.json')
const PROMPTS = JSON.parse(await readFile(path.join(ROOT, 'tools/prompts/wall.json'), 'utf8'))
const STYLE = JSON.parse(
  await readFile(path.join(ROOT, 'tools/prompts/_style.json'), 'utf8'),
)
const BASE = process.env.MBAI_BASE ?? 'http://192.168.50.8:8000'

// 统一负面约束：墙面件本体之外的东西一律不要
const NEGATIVE =
  '墙壁, 房间背景, 室内场景, 家具, 地板, 文字, 水印, 签名, 透视变形, 厚重阴影, 玻璃反光'

const POLL_MS = 2000
const TIMEOUT_MS = 10 * 60 * 1000
const RETRY = 3

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : ''

async function api(p, init) {
  const res = await fetch(`${BASE}${p}`, init)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`${p} → ${res.status} ${body.slice(0, 200)}`)
  }
  return res
}

async function loadManifest() {
  if (!existsSync(MANIFEST)) return {}
  try {
    return JSON.parse(await readFile(MANIFEST, 'utf8'))
  } catch {
    return {}
  }
}

/** 上传参考图，返回 asset id（不带前缀，直接写进参数） */
async function uploadAsset(file) {
  const buf = await readFile(file)
  const form = new FormData()
  // 服务端契约：multipart 字段名 file
  form.append('file', new Blob([buf], { type: 'image/png' }), path.basename(file))
  const res = await api('/v1/assets', { method: 'POST', body: form })
  const { id } = await res.json()
  return id
}

/** 服务端在 Windows 上跑，产物路径是反斜杠形式，取最后一段当文件名 */
const baseName = (p) => p.split(/[\\/]/).pop()

async function runJob(params) {
  const res = await api('/v1/jobs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ capability: 'image.edit', variant: 'qwen-image-edit-2509', params }),
  })
  const { id } = await res.json()

  const deadline = Date.now() + TIMEOUT_MS
  for (;;) {
    await new Promise((r) => setTimeout(r, POLL_MS))
    const job = await (await api(`/v1/jobs/${id}`)).json()
    if (job.state === 'succeeded') return job
    if (job.state === 'failed') throw new Error(`job ${id} failed: ${JSON.stringify(job).slice(0, 300)}`)
    if (Date.now() > deadline) throw new Error(`job ${id} 超时`)
  }
}

// ---------- 主流程 ----------

const health = await (await api('/v1/health')).json()
if (!health.engine?.ok) {
  console.error('生图服务不在线，直接退出（不静默跳过）')
  process.exit(1)
}

await mkdir(SRC_DIR, { recursive: true })
const manifest = await loadManifest()
const tasks = PROMPTS.filter((t) => !only || t.id === only)

for (const t of tasks) {
  const outFile = path.join(SRC_DIR, `gen-${t.id}.png`)
  if (existsSync(outFile)) {
    console.log(`跳过 ${t.id}（已存在）`)
    continue
  }
  const refFile = path.join(SRC_DIR, `ref-${t.id}.png`)
  if (!existsSync(refFile)) {
    console.error(`缺少参考图 ${refFile}：先跑 tools/render-wall-art.mjs`)
    process.exit(1)
  }

  const prompt = `${STYLE.prefix}\n${t.prompt}`
  const seed = Math.floor(Math.random() * 1e9)

  for (let attempt = 1; attempt <= RETRY; attempt++) {
    try {
      process.stdout.write(`提交 ${t.id}（第 ${attempt} 次）… `)
      const assetId = await uploadAsset(refFile)
      const job = await runJob({ image: assetId, prompt, negative_prompt: NEGATIVE, seed })
      const file = job.artifacts?.[0]
      if (!file?.path) throw new Error(`job 成功但没有产物: ${JSON.stringify(job).slice(0, 300)}`)
      const buf = Buffer.from(await (await api(`/v1/jobs/${job.id}/file/${baseName(file.path)}`)).arrayBuffer())
      await writeFile(outFile, buf)

      manifest[`wall/${t.id}`] = {
        slug: `wall/${t.id}`,
        src: `assets-src/wall/ref-${t.id}.png`,
        out: `assets-src/wall/gen-${t.id}.png`,
        capability: 'image.edit',
        variant: 'qwen-image-edit-2509',
        prompt,
        negative: NEGATIVE,
        seed,
        jobId: job.id,
        refUpload: assetId,
      }
      const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)))
      await writeFile(MANIFEST, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8')
      console.log(`✓ ${(buf.length / 1024).toFixed(0)}KB`)
      break
    } catch (e) {
      console.error(`✗ ${e.message}`)
      if (attempt === RETRY) {
        console.error(`${t.id} 重试 ${RETRY} 次仍失败，跳过`)
        break
      }
    }
  }
}

console.log('完成')
