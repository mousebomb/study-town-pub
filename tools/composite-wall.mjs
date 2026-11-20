#!/usr/bin/env node
/**
 * 墙面件合成：生图产物 → 抠白底 + 贴合矢量轮廓 → 等角剪切烘焙 → WebP + 商店图标。
 *
 * 三步（全借本机 Chrome + ffmpeg，项目不引入 npm 图像库）：
 *   A. 抠底贴合：gen 生图先按四边 flood fill 抠掉白底（并把透明区 RGB 填上物体色），
 *      再把内容包围盒等比贴合到矢量轮廓的实心区域上——生图负责质感，尺寸和挂点仍由矢量定
 *   B. shear：按 meta.json 的矩阵（参数源头是 config.ts）把正视图扭成后墙等角平行四边形
 *      —— 留白四边对称，包围盒中心恰好等于墙面矩心，引擎现有 img 路径零改动直接吃
 *   C. 输出：cwebp 进 public/assets/iso/，另从抠底图裁方图出商店 icon
 *
 * 用法：node tools/composite-wall.mjs              全部四件
 *       node tools/composite-wall.mjs --only furn-wall-art
 * 依赖 render-wall-art.mjs 的参考图和 meta.json、gen-wall-gpt.mjs 的生图产物。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(ROOT, 'assets-src/wall')
const META = JSON.parse(readFileSync(join(SRC, 'meta.json'), 'utf8'))
const CHROME =
  process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : ''
const BUFFER_MAX = 128 * 1024 * 1024

/** 读像素尺寸（sips 是 macOS 自带，不引 npm 图像库） */
function imgSize(file) {
  const m = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file]).toString()
  return { w: +m.match(/pixelWidth:\s*(\d+)/)[1], h: +m.match(/pixelHeight:\s*(\d+)/)[1] }
}

if (!existsSync(CHROME)) {
  console.error(`找不到 Chrome：${CHROME}，可用 CHROME_PATH 指定`)
  process.exit(1)
}

/** id → iso 素材名：furn-wall-window → wallWindow（跟现有 iso/ 命名一致） */
const isoName = (id) =>
  id
    .replace(/^furn-/, '')
    .split('-')
    .map((s, i) => (i === 0 ? s : s[0].toUpperCase() + s.slice(1)))
    .join('')

/** Chrome headless 截图一张内嵌 SVG 的页面（同 render-icon.mjs 的做法） */
function shootSvg(svg, w, h, tmp) {
  const html = join(tmp, `page-${w}x${h}-${Math.random().toString(36).slice(2)}.html`)
  const png = html.replace('.html', '.png')
  writeFileSync(
    html,
    `<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;padding:0;overflow:hidden;background:transparent}
      svg{display:block}
    </style></head><body>${svg}</body></html>`,
  )
  execFileSync(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--force-device-scale-factor=1',
      '--default-background-color=00000000',
      '--allow-file-access-from-files',
      '--virtual-time-budget=3000',
      `--user-data-dir=${join(tmp, 'profile')}`,
      `--window-size=${w},${h}`,
      `--screenshot=${png}`,
      `file://${html}`,
    ],
    { stdio: 'ignore' },
  )
  return readFileSync(png)
}

/** 用 alpha 通道算内容边界（判据：alpha > t，t 默认 12 能兜住柔光边） */
function alphaBBox(file, t = 12) {
  const { w, h } = imgSize(file)
  const raw = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-vf', 'alphaextract,format=gray', '-f', 'rawvideo', '-'],
    { maxBuffer: BUFFER_MAX },
  )
  let minX = w, minY = h, maxX = -1, maxY = -1
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      if (raw[row + x] > t) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) throw new Error(`${file} 没有前景内容`)
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

/**
 * 抠白底：从画面四边 flood fill，只吃与边缘连通的近白像素。
 *
 * 为什么不用全局色键：窗套、门板的奶油白离纯白只有十几个色阶，
 * 全局键会把家具本身打穿；而它们不连通画面边缘，flood fill 吃不进去。
 * 这条判据和 tools/blender/split-grid.py 一致，别改成全局键。
 */
function keyBackground(file, outFile) {
  const { w, h } = imgSize(file)
  const rgb = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-vf', 'format=rgb24', '-f', 'rawvideo', '-'],
    { maxBuffer: BUFFER_MAX },
  )
  // 四角均值当底色基准：生图的白底偶尔带一点点偏色
  const base = [0, 0, 0]
  for (const [x, y] of [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]]) {
    const i = (y * w + x) * 3
    for (let c = 0; c < 3; c++) base[c] += rgb[i + c] / 4
  }
  const TOL = 4
  const nearBase = (p) => {
    const i = p * 3
    return (
      Math.abs(rgb[i] - base[0]) <= TOL &&
      Math.abs(rgb[i + 1] - base[1]) <= TOL &&
      Math.abs(rgb[i + 2] - base[2]) <= TOL
    )
  }

  const bg = new Uint8Array(w * h)
  const stack = []
  const push = (x, y) => {
    const p = y * w + x
    if (bg[p] || !nearBase(p)) return
    bg[p] = 1
    stack.push(p)
  }
  for (let x = 0; x < w; x++) {
    push(x, 0)
    push(x, h - 1)
  }
  for (let y = 0; y < h; y++) {
    push(0, y)
    push(w - 1, y)
  }
  while (stack.length) {
    const p = stack.pop()
    const x = p % w
    const y = (p / w) | 0
    if (x > 0) push(x - 1, y)
    if (x < w - 1) push(x + 1, y)
    if (y > 0) push(x, y - 1)
    if (y < h - 1) push(x, y + 1)
  }

  // 透明区的 RGB 要填成邻近的物体色，否则缩放插值会把白底“渗”成一圈白边。
  // 做法是逐圈把已知颜色往透明区里扩散，alpha 仍然是 0，只是给插值留个正确颜色。
  const known = new Uint8Array(w * h)
  const color = Buffer.from(rgb)
  for (let p = 0; p < w * h; p++) known[p] = bg[p] ? 0 : 1
  for (let pass = 0; pass < 16; pass++) {
    const next = Uint8Array.from(known)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x
        if (known[p]) continue
        let r = 0, g = 0, b = 0, n = 0
        for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
          const q = ny * w + nx
          if (!known[q]) continue
          r += color[q * 3]
          g += color[q * 3 + 1]
          b += color[q * 3 + 2]
          n++
        }
        if (!n) continue
        color[p * 3] = r / n
        color[p * 3 + 1] = g / n
        color[p * 3 + 2] = b / n
        next[p] = 1
      }
    }
    known.set(next)
  }

  const rgba = Buffer.alloc(w * h * 4)
  for (let p = 0; p < w * h; p++) {
    rgba[p * 4] = color[p * 3]
    rgba[p * 4 + 1] = color[p * 3 + 1]
    rgba[p * 4 + 2] = color[p * 3 + 2]
    rgba[p * 4 + 3] = bg[p] ? 0 : 255
  }
  // 必须落成文件再喂 ffmpeg：走 stdin 时空管道会被截断到 64KB，只编出左上角一小块
  const raw = outFile.replace(/\.png$/, '.rgba')
  writeFileSync(raw, rgba)
  execFileSync('ffmpeg', [
    '-v', 'error', '-y',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', raw,
    '-frames:v', '1', outFile,
  ])
  rmSync(raw, { force: true })
}

/** 把内容裁方、内容占 88%、缩到 128，出商店图标 WebP（沿用 postprocess.mjs 的比例） */
function makeIcon(maskedFile, outFile, tmp) {
  const b = alphaBBox(maskedFile)
  const side = Math.round((Math.max(b.w, b.h) / 0.88) / 2) * 2
  const png = join(tmp, `icon-${basename(outFile, '.webp')}.png`)
  execFileSync('ffmpeg', [
    '-v', 'error',
    // 覆盖旧产物：无 TTY 时 ffmpeg 会卡在 Overwrite? 确认上
    '-y',
    '-i', maskedFile,
    '-vf',
    `crop=${b.w}:${b.h}:${b.x}:${b.y},` +
      `pad=${side}:${side}:-1:-1:0x00000000,format=rgba,scale=128:128`,
    '-frames:v', '1',
    png,
  ])
  execFileSync('cwebp', ['-q', '82', png, '-o', outFile])
}

const tmp = mkdtempSync(join(tmpdir(), 'wall-comp-'))

for (const it of META) {
  if (only && it.id !== only) continue
  const gen = join(SRC, `gen-${it.id}.png`)
  const ref = join(SRC, `ref-${it.id}.png`)
  if (!existsSync(gen)) {
    console.error(`缺少 ${gen}：先跑 tools/gen-wall-gpt.mjs（或 gen-wall.mjs）`)
    process.exit(1)
  }

  // ---------- A. 抠白底 → 等比贴合到矢量轮廓 ----------
  const keyed = join(tmp, `keyed-${it.id}.png`)
  keyBackground(gen, keyed)

  // 生图会按自己的理解挪位置、改大小：把它的内容包围盒等比贴合到矢量轮廓的实心区域上。
  // 不贴合的话，像壁灯这种「灯罩画大了一圈」的产物会明显偏出挂件锚点。
  // 矢量轮廓取 alpha > 128 的实心部分，避开壁灯那圈柔光（柔光会把包围盒撑大一倍多）。
  const genBox = alphaBBox(keyed)
  const refBox = alphaBBox(ref, 128)
  const s = Math.min(refBox.w / genBox.w, refBox.h / genBox.h)
  const tx = refBox.x + refBox.w / 2 - s * (genBox.x + genBox.w / 2)
  const ty = refBox.y + refBox.h / 2 - s * (genBox.y + genBox.h / 2)
  const genSize = imgSize(gen)

  // 画布尺寸还用矢量参考图的：包围盒四边留白对称，图片中心 = 挂件矩心，
  // 引擎靠这一条把图对准锚点，不要换成生图的原始尺寸
  const maskSvg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${it.refW}" height="${it.refH}">` +
    `<image href="${pathToFileURL(keyed).href}" width="${genSize.w}" height="${genSize.h}" ` +
    `transform="matrix(${s} 0 0 ${s} ${tx} ${ty})"/></svg>`
  const maskedPng = join(tmp, `masked-${it.id}.png`)
  writeFileSync(maskedPng, shootSvg(maskSvg, it.refW, it.refH, tmp))

  // ---------- B. 等角剪切：正视 px → 后墙平行四边形 ----------
  const { a, b, c, d, e, f } = it.shear
  const shearSvg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${it.bakedW}" height="${it.bakedH}">` +
    `<image href="${pathToFileURL(maskedPng).href}" width="${it.refW}" height="${it.refH}" ` +
    `transform="matrix(${a} ${b} ${c} ${d} ${e} ${f})"/></svg>`
  const bakedPng = join(tmp, `baked-${it.id}.png`)
  writeFileSync(bakedPng, shootSvg(shearSvg, it.bakedW, it.bakedH, tmp))

  // ---------- C. 落盘：iso 素材 + 商店图标 ----------
  const isoOut = join(ROOT, 'public/assets/iso', `${isoName(it.id)}.webp`)
  execFileSync('cwebp', ['-q', '82', bakedPng, '-o', isoOut])
  const iconOut = join(ROOT, 'public/assets/item', `${it.id}.webp`)
  makeIcon(maskedPng, iconOut, tmp)

  const kb = (readFileSync(isoOut).length / 1024).toFixed(0)
  console.log(`✓ ${it.id} → ${isoOut} ${it.bakedW}x${it.bakedH} ${kb}KB + icon`)
}

rmSync(tmp, { recursive: true, force: true })
console.log('完成')
