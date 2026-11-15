/**
 * 后处理：把 assets-src 里的 PNG 缩放并转成 WebP，输出到 public/assets。
 * 只依赖 macOS 自带的 sips 和 homebrew 的 cwebp，不引入 npm 依赖。
 *
 *   node tools/postprocess.mjs --all
 *   node tools/postprocess.mjs map/tree-01
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MANIFEST = path.join(ROOT, 'assets-manifest.json')
const OUT_DIR = path.join(ROOT, 'public/assets')

/** 读 PNG 尺寸 */
function sizeOf(file) {
  const out = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file]).toString()
  const w = Number(out.match(/pixelWidth:\s*(\d+)/)?.[1])
  const h = Number(out.match(/pixelHeight:\s*(\d+)/)?.[1])
  return [w, h]
}

/**
 * 用 alpha 通道算实际内容边界。
 * 生图素材四周常有大片透明留白（实测只占画布的 65%），
 * 直接按 1em 渲染会比 emoji 小一号，所以先裁到内容再补齐成正方形。
 */
function alphaBBox(file) {
  const [w, h] = sizeOf(file)
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-vf', 'alphaextract,format=gray', '-f', 'rawvideo', '-'],
    { maxBuffer: 64 * 1024 * 1024 },
  )
  if (raw.length < w * h) return null
  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      if (raw[row + x] > 12) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

/** 裁掉透明边，再居中补成正方形，内容占 88% */
function trimToContent(src, dst) {
  const box = alphaBBox(src)
  if (!box) return false
  const side = Math.round(Math.max(box.w, box.h) / 0.88)
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', src,
    '-vf', `crop=${box.w}:${box.h}:${box.x}:${box.y},pad=${side}:${side}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`,
    dst,
  ])
  return true
}

const args = process.argv.slice(2)
const all = args.includes('--all')
const only = args[0] && !args[0].startsWith('--') ? args[0] : null

const manifest = JSON.parse(await readFile(MANIFEST, 'utf8'))
const slugs = all ? Object.keys(manifest) : only ? [only] : []

if (slugs.length === 0) {
  console.log('用法：node tools/postprocess.mjs --all | <slug>')
  process.exit(1)
}

let done = 0
for (const slug of slugs) {
  const entry = manifest[slug]
  if (!entry) {
    console.error(`✗ ${slug} 不在 assets-manifest.json 里`)
    continue
  }
  const src = path.join(ROOT, entry.src)
  if (!existsSync(src)) {
    console.error(`✗ ${slug} 源文件不存在：${entry.src}`)
    continue
  }

  const out = path.join(ROOT, entry.out)
  await mkdir(path.dirname(out), { recursive: true })

  // 图标类素材先裁掉透明留白，视觉尺寸才和 emoji 一致
  const trimmed = path.join(tmpdir(), `study-town-${slug.replace(/\//g, '-')}-trim.png`)
  const base = entry.trim && trimToContent(src, trimmed) ? trimmed : src

  // 缩放到目标宽度（sips -Z 按最长边等比缩放）
  const target = entry.outWidth ?? entry.size?.[0] ?? 512
  const tmp = path.join(tmpdir(), `study-town-${slug.replace(/\//g, '-')}.png`)
  execFileSync('sips', ['-Z', String(target), base, '--out', tmp], { stdio: 'ignore' })

  // 透明通道保留：-alpha_q 100
  execFileSync('cwebp', ['-quiet', '-q', '82', '-alpha_q', '100', tmp, '-o', out], { stdio: 'ignore' })

  done++
  console.log(`✓ ${slug} → ${path.relative(ROOT, out)}`)
}

console.log(`\n完成 ${done}/${slugs.length}`)
