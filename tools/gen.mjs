/**
 * 批量生图：调用 mbai-platform。
 *
 *   node tools/gen.mjs --list                 列出所有任务
 *   node tools/gen.mjs --batch map            生成一整组
 *   node tools/gen.mjs --only map/tree-01     只生成一张
 *   node tools/gen.mjs --batch char --variant qwen-image-aio
 *
 * 服务地址读环境变量 MBAI_BASE，默认 http://192.168.50.8:8000。
 * 产物落到 assets-src/<slug>.png，prompt / seed / jobId 写回 assets-manifest.json。
 */
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PROMPTS_DIR = path.join(ROOT, 'tools/prompts')
const SRC_DIR = path.join(ROOT, 'assets-src')
const MANIFEST = path.join(ROOT, 'assets-manifest.json')
const BASE = process.env.MBAI_BASE ?? 'http://192.168.50.8:8000'

/** 并发固定为 1：PC 只有 12GB 显存，并发只会互相换页拖慢 */
const POLL_MS = 2000
const TIMEOUT_MS = 10 * 60 * 1000

const args = process.argv.slice(2)
function arg(name, fallback = '') {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : fallback
}
const has = (name) => args.includes(name)

async function api(p, init) {
  const res = await fetch(`${BASE}${p}`, init)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`${p} → ${res.status} ${body.slice(0, 200)}`)
  }
  return res
}

/** 读取全部 prompt 组，拼上风格前缀 */
async function loadTasks() {
  const files = (await readdir(PROMPTS_DIR)).filter((f) => f.endsWith('.json') && !f.startsWith('_'))
  const style = JSON.parse(await readFile(path.join(PROMPTS_DIR, '_style.json'), 'utf8'))
  const tasks = []
  for (const file of files) {
    const group = file.replace(/\.json$/, '')
    const list = JSON.parse(await readFile(path.join(PROMPTS_DIR, file), 'utf8'))
    // voice.json 也是 json，但结构是 { clips: [...] }，不是生图任务，跳过
    if (!Array.isArray(list)) continue
    for (const item of list) {
      const prefix = item.charRef ? style.charPrefix : style.prefix
      tasks.push({
        group,
        ...item,
        params: { ...item.params, prompt: `${prefix}\n${item.params.prompt}` },
      })
    }
  }
  return tasks
}

async function loadManifest() {
  if (!existsSync(MANIFEST)) return {}
  try {
    return JSON.parse(await readFile(MANIFEST, 'utf8'))
  } catch {
    return {}
  }
}

async function saveManifest(manifest) {
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)))
  await writeFile(MANIFEST, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8')
}

/** 服务端在 Windows 上跑，产物路径是反斜杠形式，取最后一段当文件名 */
function baseName(p) {
  return String(p ?? '').split(/[\\/]/).pop() ?? ''
}

async function downloadTo(jobId, filename, dest) {
  const res = await api(`/v1/jobs/${jobId}/file/${encodeURIComponent(filename)}`)
  const buf = Buffer.from(await res.arrayBuffer())
  await mkdir(path.dirname(dest), { recursive: true })
  await writeFile(dest, buf)
  return buf.length
}

/** 把已下载的图送去做抠透明底，结果覆盖原文件 */
async function matteInPlace(filePath) {
  const form = new FormData()
  form.append('file', new Blob([await readFile(filePath)]), path.basename(filePath))
  const asset = await api('/v1/assets', { method: 'POST', body: form }).then((r) => r.json())

  const job = await runJob({
    capability: 'image.matting',
    variant: 'birefnet',
    params: { image: asset.id },
  })
  const artifact = job.artifacts?.[0]
  const name = baseName(artifact?.path)
  if (!name) throw new Error('抠图任务成功但没有产物')

  const res = await api(`/v1/jobs/${job.id}/file/${encodeURIComponent(name)}`)
  await writeFile(filePath, Buffer.from(await res.arrayBuffer()))
}

/** 提交任务并等到完成，返回任务对象 */
async function runJob(task) {
  const created = await api('/v1/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      capability: task.capability,
      variant: task.variant,
      params: task.params,
    }),
  }).then((r) => r.json())

  const jobId = created.id
  const started = Date.now()
  let job = created

  while (Date.now() - started < TIMEOUT_MS) {
    await new Promise((r) => setTimeout(r, POLL_MS))
    job = await api(`/v1/jobs/${jobId}`).then((r) => r.json())
    if (job.state === 'succeeded') return job
    if (job.state === 'failed' || job.state === 'canceled') {
      throw new Error(`任务 ${jobId} ${job.state}：${job.error ?? '未知原因'}`)
    }
    if (job.progress > 0) process.stdout.write(`\r    进度 ${(job.progress * 100).toFixed(0)}%   `)
  }
  throw new Error(`任务 ${jobId} 超时（10 分钟）`)
}

async function main() {
  const tasks = await loadTasks()
  const batch = arg('--batch')
  const only = arg('--only')
  const variant = arg('--variant')

  let picked = tasks
  if (batch) picked = tasks.filter((t) => t.group === batch)
  if (only) picked = tasks.filter((t) => t.slug === only)
  if (variant) picked = picked.map((t) => ({ ...t, variant }))

  if (has('--list') || picked.length === 0) {
    for (const t of tasks) console.log(`${t.group.padEnd(6)} ${t.slug.padEnd(24)} ${t.variant}`)
    console.log(`\n共 ${tasks.length} 个任务`)
    return
  }

  // 先确认引擎在线，离线直接退出，不静默跳过
  const health = await api('/v1/health').then((r) => r.json()).catch(() => null)
  if (!health) throw new Error(`连不上生图服务 ${BASE}，先把 mbai-platform 跑起来`)

  // 各能力变体支持的参数不一样（比如 z-image-turbo 没有 negative_prompt），
  // 提交前按服务端声明裁掉多余参数，prompt 文件就能统一写全
  const caps = await api('/v1/capabilities').then((r) => r.json())
  const allowed = new Map(
    caps.map((c) => [`${c.capability}/${c.variant}`, new Set(Object.keys(c.inputs ?? {}))]),
  )

  const manifest = await loadManifest()
  let ok = 0
  const failed = []

  for (const [i, task] of picked.entries()) {
    const label = `[${i + 1}/${picked.length}] ${task.slug}`
    process.stdout.write(`${label} …\n`)
    try {
      // 参考图任务先上传底图
      if (task.refImage) {
        const refPath = path.join(ROOT, task.refImage)
        const form = new FormData()
        form.append('file', new Blob([await readFile(refPath)]), path.basename(refPath))
        const asset = await api('/v1/assets', { method: 'POST', body: form }).then((r) => r.json())
        task.params = { ...task.params, image: asset.id }
      }

      const spec = allowed.get(`${task.capability}/${task.variant}`)
      if (spec) {
        const dropped = Object.keys(task.params).filter((k) => !spec.has(k))
        if (dropped.length) console.log(`    跳过不支持的参数：${dropped.join(', ')}`)
        task.params = Object.fromEntries(Object.entries(task.params).filter(([k]) => spec.has(k)))
      }

      const job = await runJob(task)
      const artifact = job.artifacts?.[0]
      const fileName = baseName(artifact?.path)
      if (!fileName) throw new Error('任务成功但没有产物')

      const dest = path.join(SRC_DIR, `${task.slug}.png`)
      const bytes = await downloadTo(job.id, fileName, dest)

      // 后面还要当参考图用的（如角色底图），先留一份带背景的原图
      if (task.keepRaw) await copyFile(dest, dest.replace(/\.png$/, '.raw.png'))

      // 需要透明底的图立刻抠一遍，覆盖原文件
      if (task.matting) await matteInPlace(dest)

      manifest[task.slug] = {
        src: path.relative(ROOT, dest),
        out: `public/assets/${task.slug}.webp`,
        capability: task.capability,
        variant: task.variant,
        prompt: task.params.prompt,
        negative: task.params.negative_prompt ?? '',
        size: [task.params.width ?? null, task.params.height ?? null],
        seed: task.params.seed ?? -1,
        jobId: job.id,
        outWidth: task.outWidth ?? null,
        trim: Boolean(task.trim),
        matting: Boolean(task.matting),
        note: task.note ?? '',
      }
      await saveManifest(manifest)
      ok++
      console.log(`    ✓ ${(bytes / 1024).toFixed(0)} KB → ${path.relative(ROOT, dest)}`)
    } catch (err) {
      failed.push(task.slug)
      console.error(`    ✗ ${err.message}`)
    }
  }

  console.log(`\n完成 ${ok}/${picked.length}`)
  if (failed.length) {
    console.error(`失败：${failed.join(', ')}`)
    process.exit(1)
  }
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
