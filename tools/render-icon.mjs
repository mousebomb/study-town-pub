#!/usr/bin/env node
/**
 * 从 assets-src/icon.png 生成全部站点图标位图。
 *
 * 源图是用局域网 mbai-platform 生成的 768×768 PNG（prompt / seed 记在 assets-manifest.json 的
 * `app/icon` 里）。项目本身没有任何图像处理库，所以借本机 Chrome 的 canvas 做降采样：
 * 先逐级减半再收到目标尺寸，比一步缩到底干净得多，16px 才不会糊。
 *
 * 用法：node tools/render-icon.mjs
 * Chrome 不在默认位置时：CHROME_PATH=/path/to/chrome node tools/render-icon.mjs
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = join(root, 'assets-src/icon.png')
const publicDir = join(root, 'public')

const CHROME =
  process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

// 圆角半径占边长的比例。0.22 接近 macOS / Chrome Web Store 的习惯值，
// 再大在 16px 下会圆得失去「方块」的轮廓。
const RADIUS_RATIO = 0.22

// ico 内含三档，其余是单尺寸 PNG
const ICO_SIZES = [16, 32, 48]
const PNG_TARGETS = [
  // iOS 会把图标里的透明像素渲染成黑色，再叠一层系统圆角，所以这档必须满铺不透明
  { size: 180, file: 'apple-touch-icon.png', round: false },
  { size: 192, file: 'icon-192.png', round: true },
  { size: 512, file: 'icon-512.png', round: true },
]

if (!existsSync(SOURCE)) {
  console.error(`缺少源图 ${SOURCE}：先跑 tools/gen.mjs 或从 mbai-platform 取图`)
  process.exit(1)
}

const srcUrl = pathToFileURL(SOURCE).href

/** 用 Chrome headless 把源图缩放到指定边长，返回 PNG Buffer。round 时四角切圆并留透明 */
function rasterize(size, tmpRoot, round = true) {
  const radius = round ? Math.round(size * RADIUS_RATIO * 100) / 100 : 0
  const htmlPath = join(tmpRoot, `icon-${size}.html`)
  const pngPath = join(tmpRoot, `icon-${size}.png`)

  writeFileSync(
    htmlPath,
    `<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;padding:0;overflow:hidden;background:transparent}
      canvas{display:block}
    </style></head><body><script>
      const TARGET = ${size}
      const RADIUS = ${radius}
      const img = new Image()
      img.onload = () => {
        // 逐级减半，避免一步从 768 缩到 16 时细节塌掉
        let w = img.width, h = img.height
        let canvas = document.createElement('canvas')
        canvas.width = w; canvas.height = h
        canvas.getContext('2d').drawImage(img, 0, 0)
        while (w > TARGET * 2) {
          w = Math.round(w / 2); h = Math.round(h / 2)
          const next = document.createElement('canvas')
          next.width = w; next.height = h
          next.getContext('2d').drawImage(canvas, 0, 0, w, h)
          canvas = next
        }
        const out = document.createElement('canvas')
        out.width = TARGET; out.height = TARGET
        const ctx = out.getContext('2d')
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        // 圆角必须在最终尺寸上裁，缩完再裁边缘的抗锯齿才干净
        if (RADIUS > 0) {
          const r = RADIUS, s = TARGET
          ctx.beginPath()
          ctx.moveTo(r, 0)
          ctx.arcTo(s, 0, s, s, r)
          ctx.arcTo(s, s, 0, s, r)
          ctx.arcTo(0, s, 0, 0, r)
          ctx.arcTo(0, 0, s, 0, r)
          ctx.closePath()
          ctx.clip()
        }
        ctx.drawImage(canvas, 0, 0, TARGET, TARGET)
        document.body.appendChild(out)
      }
      img.src = '${srcUrl}'
    </script></body></html>`,
  )

  execFileSync(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      // 受限环境（CI、沙箱）里 Chrome 自带的沙箱会直接 SIGTRAP，这里处理的是本地可信图片
      '--no-sandbox',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--force-device-scale-factor=1',
      // 不设这个，headless 截图会垫一层白底，圆角外就不是透明的了
      '--default-background-color=00000000',
      '--allow-file-access-from-files',
      '--virtual-time-budget=3000',
      `--user-data-dir=${join(tmpRoot, 'profile')}`,
      `--window-size=${size},${size}`,
      `--screenshot=${pngPath}`,
      `file://${htmlPath}`,
    ],
    { stdio: 'ignore' },
  )

  return readFileSync(pngPath)
}

/** 把多张 PNG 拼成一个 ICO 容器（Vista 起的 PNG 内嵌格式，主流浏览器都认） */
function buildIco(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // type = icon
  header.writeUInt16LE(images.length, 4) // 图像数量

  let offset = 6 + 16 * images.length
  const entries = []
  for (const { size, data } of images) {
    const entry = Buffer.alloc(16)
    entry.writeUInt8(size >= 256 ? 0 : size, 0) // 宽，256 记作 0
    entry.writeUInt8(size >= 256 ? 0 : size, 1) // 高
    entry.writeUInt8(0, 2) // 调色板色数，真彩为 0
    entry.writeUInt8(0, 3) // reserved
    entry.writeUInt16LE(1, 4) // 色彩平面
    entry.writeUInt16LE(32, 6) // 位深
    entry.writeUInt32LE(data.length, 8)
    entry.writeUInt32LE(offset, 12)
    offset += data.length
    entries.push(entry)
  }

  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)])
}

const tmpRoot = mkdtempSync(join(tmpdir(), 'study-town-icon-'))
try {
  const ico = buildIco(ICO_SIZES.map((size) => ({ size, data: rasterize(size, tmpRoot, true) })))
  writeFileSync(join(publicDir, 'favicon.ico'), ico)
  console.log(`favicon.ico          ${ICO_SIZES.join('/')}  ${(ico.length / 1024).toFixed(1)} KB`)

  for (const { size, file, round } of PNG_TARGETS) {
    const data = rasterize(size, tmpRoot, round)
    writeFileSync(join(publicDir, file), data)
    console.log(`${file.padEnd(21)}${size}  ${(data.length / 1024).toFixed(1)} KB`)
  }
} finally {
  rmSync(tmpRoot, { recursive: true, force: true })
}
