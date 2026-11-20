#!/usr/bin/env node
/**
 * 墙面件生图（GPT-Image-2.6 / OEOAI 中转站）。
 *
 *   node tools/gen-wall-gpt.mjs                     全部四件，已有产物跳过
 *   node tools/gen-wall-gpt.mjs --only furn-wall-lamp --force
 *
 * 为什么单开一个脚本：gen-wall.mjs 走的是局域网 MBAI 的 image.edit（qwen），
 * 它对「手绘质感」的约束太弱，壁灯直接出成了写实棚拍图，四件套画风对不上。
 * GPT-Image-2.6 的指令遵循更强，这里把「外形锁定 + 画风」写在同一段提示词里。
 *
 * 参考图仍是 render-wall-art.mjs 出的正视图：只交代外形和比例，质感全部交给提示词。
 * 产物落到 assets-src/wall/gen-<id>.png，溯源写进 assets-manifest.json 的 wall/<id>。
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC_DIR = path.join(ROOT, 'assets-src/wall')
const MANIFEST = path.join(ROOT, 'assets-manifest.json')
const PROMPTS = JSON.parse(await readFile(path.join(ROOT, 'tools/prompts/wall.json'), 'utf8'))

const KEY = process.env.OEOAI_KEY
const BASE = 'https://www.oeoai.com/v1'

const argOf = (k) => {
  const i = process.argv.indexOf(k)
  return i > -1 ? process.argv[i + 1] : undefined
}

const only = argOf('--only') ?? ''
const force = process.argv.includes('--force')
const model = argOf('--model') ?? 'image-2.6-sunburst'
const resolution = argOf('--resolution') ?? '2K'

if (!KEY) {
  console.error('缺少 OEOAI_KEY 环境变量')
  process.exit(1)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const headers = { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }

/** 提交异步任务，返回 task_id；失败返回 null 交给外层重试 */
async function submit(body) {
  const res = await fetch(`${BASE}/images/generations`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
  const json = await res.json()
  if (json.task_id) return json.task_id
  console.error(`  提交失败 ${res.status} ${JSON.stringify(json).slice(0, 200)}`)
  return null
}

/** 轮询到出图，返回图片地址 */
async function poll(taskId) {
  const started = Date.now()
  for (;;) {
    await sleep(6000)
    const json = await (await fetch(`${BASE}/images/generations/${taskId}`, { headers })).json()
    if (json.data?.[0]?.url) return json.data[0].url
    if (json.status === 'failed') {
      console.error('  任务失败')
      return null
    }
    const secs = Math.round((Date.now() - started) / 1000)
    if (secs > 480) {
      console.error('  超时 8 分钟，放弃')
      return null
    }
    if (secs % 30 < 6) console.log(`  出图中… ${secs}s`)
  }
}

async function loadManifest() {
  if (!existsSync(MANIFEST)) return {}
  try {
    return JSON.parse(await readFile(MANIFEST, 'utf8'))
  } catch {
    return {}
  }
}

await mkdir(SRC_DIR, { recursive: true })
const manifest = await loadManifest()
const tasks = PROMPTS.filter((t) => !only || t.id === only)
if (!tasks.length) {
  console.error(`没有匹配的任务：${only}`)
  process.exit(1)
}

for (const t of tasks) {
  const out = path.join(SRC_DIR, `gen-${t.id}.png`)
  if (existsSync(out) && !force) {
    console.log(`跳过 ${t.id}（已存在，加 --force 覆盖）`)
    continue
  }
  const ref = path.join(SRC_DIR, `ref-${t.id}.png`)
  if (!existsSync(ref)) {
    console.error(`缺少参考图 ${ref}：先跑 tools/render-wall-art.mjs`)
    process.exit(1)
  }

  // 参考图是 1K 级的矢量正视图（6~30KB），
  // 不能超过 150KB——中转站对大图会直接判 generation_failed
  const dataUrl = `data:image/png;base64,${(await readFile(ref)).toString('base64')}`
  console.log(`${t.id}：${t.aspect} ${resolution}`)

  const body = {
    model,
    prompt: t.prompt,
    images: [dataUrl],
    // 不写 background:"transparent"，中转站会 502；白底由合成阶段抠掉
    aspect_ratio: t.aspect,
    resolution,
    quality: 'high',
    format: 'png',
    n: 1,
    response_format: 'url',
    async: true,
  }

  let url = null
  for (let attempt = 1; attempt <= 3 && !url; attempt++) {
    const id = await submit(body)
    if (!id) {
      await sleep(5000)
      continue
    }
    console.log(`  任务 ${id}`)
    url = await poll(id)
    if (!url) await sleep(5000)
  }
  if (!url) {
    console.error(`${t.id} 三次都失败，跳过（中转站偶发不稳，重跑即可）`)
    continue
  }

  const bytes = Buffer.from(await (await fetch(url)).arrayBuffer())
  await writeFile(out, bytes)
  manifest[`wall/${t.id}`] = {
    slug: `wall/${t.id}`,
    src: `assets-src/wall/ref-${t.id}.png`,
    out: `assets-src/wall/gen-${t.id}.png`,
    capability: 'image.generation',
    variant: model,
    resolution,
    aspect: t.aspect,
    prompt: t.prompt,
  }
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)))
  await writeFile(MANIFEST, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8')
  console.log(`  ✓ ${(bytes.length / 1024).toFixed(0)}KB → ${path.relative(ROOT, out)}`)
}

console.log('完成')
