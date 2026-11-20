#!/usr/bin/env node
/**
 * 把 wallItems.tsx 的四件矢量墙面件渲成「正视、不扭」的高分辨率参考图 PNG。
 *
 * 用途：作为 MBAI image.edit 图生图的底图——参考图是正视平面的，
 * 生图模型理解成本最低；等角斜切由 composite-wall.mjs 后置烘焙。
 *
 * 尺寸不硬编码：直接从 items.ts 读 wallW / wallH（格→米），跟游戏内完全一致。
 * 栅格化借本机 Chrome（项目不引入 npm 图像库，沿用 render-icon.mjs 的做法），
 * Chrome 渲染 SVG 的行为和游戏内完全同源（vector-effect / 渐变都认）。
 *
 * 用法：node tools/render-wall-art.mjs
 * Chrome 不在默认位置时：CHROME_PATH=/path/to/chrome node tools/render-wall-art.mjs
 */
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = join(ROOT, 'assets-src/wall')
const CHROME =
  process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

// 渲染分辨率：约 PX_PER_M 的 4 倍，参考图够清晰即可
const PPM = 213.3
// 四周留白（米）：必须 ≥ 0.6，拱形窗的纱帘外缘伸到 ±0.6、壁灯光晕伸到 0.36，
// 留小了参考图里尖端会被画布裁掉，生图和 mask 会跟着缺
const MARGIN = 0.8

mkdirSync(OUT_DIR, { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'wall-art-'))

// ---------- 第一步：esbuild 打包一个渲染入口，把 React 矢量导成 SVG ----------

const entryPath = join(tmp, 'entry.tsx')
writeFileSync(
  entryPath,
  `import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { ITEMS } from ${JSON.stringify(join(ROOT, 'src/game/items.ts'))}
import { WALL_ART } from ${JSON.stringify(join(ROOT, 'src/game/iso/wallItems.tsx'))}
import { CELL_M, ISO, PX_PER_M } from ${JSON.stringify(join(ROOT, 'src/game/iso/config.ts'))}

const PPM = ${PPM}
const MARGIN = ${MARGIN}
const OUT = ${JSON.stringify(tmp)}
const meta = []

// items.ts 已不携带 art 字段，绘制器映射由本工具自己维护（wallItems.tsx 的唯一消费方）
const ART_OF = {
  'furn-wall-window': 'archWindow',
  'furn-wall-door': 'archDoor',
  'furn-wall-art': 'picture',
  'furn-wall-lamp': 'wallLamp',
}

// 只处理墙面件；span/h 从 items.ts 的 iso 字段读，和游戏内同源
for (const it of ITEMS) {
  const iso = it.iso
  const artId = ART_OF[it.id]
  if (!iso || !artId) continue
  const draw = WALL_ART[artId]
  if (!draw) continue
  const span = (iso.wallW ?? 1) * CELL_M
  const h = iso.wallH ?? 0.6
  // 挂件局部坐标 y 向上，SVG y 向下：先平移到左下角留白处，再翻 y
  const w = Math.round((span + MARGIN * 2) * PPM)
  const hh = Math.round((h + MARGIN * 2) * PPM)
  const body = renderToStaticMarkup(draw({ span, h }))
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + hh + '">' +
    '<g transform="translate(' + (MARGIN * PPM).toFixed(1) + ' ' + ((h + MARGIN) * PPM).toFixed(1) +
    ') scale(' + PPM + ' ' + -PPM + ')">' + body + '</g></svg>'
  writeFileSync(OUT + '/art-' + it.id + '.svg', svg)
  console.log(it.id, w + 'x' + hh)

  // 剪切矩阵：正视 px → 烘焙后等角 px（沿墙水平分量 TW/2，纵向下沉 TW·K/2，竖直 PX_PER_M）
  // S 是烘焙倍数：最终 webp 每米 4 倍显示像素（PPM 本身就是 4 倍，所以 d 恰好是 1）
  const S = PPM / PX_PER_M
  const a = (ISO.TW / 2 / PPM) * S
  const b = ((ISO.TW * ISO.K) / 2 / PPM) * S
  const d = (PX_PER_M / PPM) * S
  meta.push({
    id: it.id,
    span,
    h,
    refW: w,
    refH: hh,
    margin: MARGIN,
    ppm: PPM,
    // composite-wall.mjs 直接用这几个数，不要各自再算一遍
    shear: { a: +a.toFixed(6), b: +b.toFixed(6), c: 0, d: +d.toFixed(6), e: 0, f: 0 },
    bakedW: Math.ceil(a * w),
    bakedH: Math.ceil(b * w + d * hh),
  })
}
writeFileSync(${JSON.stringify(join(OUT_DIR, 'meta.json'))}, JSON.stringify(meta, null, 2))
`,
)

await build({
  entryPoints: [entryPath],
  // 入口在系统临时目录，node 解析走不进项目，显式指给 esbuild
  nodePaths: [join(ROOT, 'node_modules')],
  outfile: join(tmp, 'entry.cjs'),
  bundle: true,
  // react-dom/server 是 CJS 且要 require node 内置模块，产物必须是 CJS
  format: 'cjs',
  platform: 'node',
  jsx: 'automatic',
  logLevel: 'silent',
})
execFileSync('node', [join(tmp, 'entry.cjs')], { stdio: 'inherit' })

// ---------- 第二步：Chrome headless 逐张截图，透明底 ----------

if (!existsSync(CHROME)) {
  console.error(`找不到 Chrome：${CHROME}，可用 CHROME_PATH 指定`)
  process.exit(1)
}

const svgFiles = readdirSync(tmp).filter((f) => f.endsWith('.svg'))
for (const f of svgFiles) {
  const id = f.replace(/^art-|\.svg$/g, '')
  const svg = readFileSync(join(tmp, f), 'utf8')
  const size = svg.match(/width="(\d+)" height="(\d+)"/)
  const [w, h] = [Number(size[1]), Number(size[2])]

  // SVG 内联进 HTML：本地文件、无异步加载，直接截就是最终像素
  const htmlPath = join(tmp, `${id}.html`)
  const pngPath = join(tmp, `${id}.png`)
  writeFileSync(
    htmlPath,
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
      // 本地可信内容，沙箱在受限环境会 SIGTRAP（同 render-icon.mjs）
      '--no-sandbox',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--force-device-scale-factor=1',
      // 不设透明底的话截图会垫一层白
      '--default-background-color=00000000',
      '--virtual-time-budget=3000',
      `--user-data-dir=${join(tmp, 'profile')}`,
      `--window-size=${w},${h}`,
      `--screenshot=${pngPath}`,
      `file://${htmlPath}`,
    ],
    { stdio: 'ignore' },
  )

  const out = join(OUT_DIR, `ref-${id}.png`)
  copyFileSync(pngPath, out)
  console.log(`✓ ${out} (${w}x${h})`)
}

rmSync(tmp, { recursive: true, force: true })
