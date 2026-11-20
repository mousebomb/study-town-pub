/**
 * 等角素材：从 Kenney Furniture Kit 的 glTF 模型离线渲染成 WebP。
 *
 *   node tools/render-iso.mjs                                  # 默认家具清单 → public/assets/iso-test
 *   node tools/render-iso.mjs --models wallWindow,lampWall      # 只渲指定模型
 *   node tools/render-iso.mjs --png-out assets-src/iso           # 顺手把白膜 PNG 留在风格迁移的输入目录
 *   node tools/render-iso.mjs --src <gltf目录>                   # 换模型来源
 *
 * 只在制作阶段跑，产物才入库。渲染端见 tools/blender/iso-batch.py。
 * 依赖：本机 Blender、sips、cwebp（后两个项目其它脚本也在用）。
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, readdir, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = path.join(ROOT, 'public/assets/iso-test')
const PY = path.join(ROOT, 'tools/blender/iso-batch.py')
const BLENDER = '/Applications/Blender.app/Contents/MacOS/Blender'
// Kenney 素材包已停用，这里只是旧管线的默认路径
const DEFAULT_SRC = path.join(homedir(), 'Downloads/kenney_furniture-kit/Models/GLTF format')

/**
 * 渲染像素/世界单位。
 * 所有模型必须用同一个值，比例关系才成立；引擎侧的 SPRITE_SCALE 直接依赖它。
 */
const PX_PER_UNIT = 300

/**
 * 当前需要的那批模型。换素材时改这里
 */
const FURNITURE = [
  'bedSingle',
  'bedDouble',
  'desk',
  'chair',
  'bookcaseClosed',
  'loungeSofa',
  'tableCoffee',
  'rugRectangle',
  'rugRound',
  'pottedPlant',
  'lampRoundFloor',
]

/** 墙面件：贴墙摆放，几何也是 1 世界单位见方，走同一套渲染 */
const WALL = ['wallWindow', 'wallDoorway', 'lampWall', 'wall']

/** 取 `--key value` 形式的参数值 */
const argOf = (key) => {
  const i = process.argv.indexOf(key)
  return i > -1 ? process.argv[i + 1] : undefined
}

// --models 用逗号分隔，不给就用默认家具清单
const MODELS = argOf('--models')?.split(',').filter(Boolean) ?? FURNITURE
const src = argOf('--src') ?? DEFAULT_SRC
// stylize-iso 读 assets-src/iso，白膜要落在那里；不给 --out 时仍写 iso-test 供对照
const outDir = argOf('--out') ?? OUT_DIR
// 额外留一份 PNG 到指定目录（风格迁移的底图来源）
const pngOut = argOf('--png-out')
// 额外渲一张透明底剪影，风格迁移后按它裁边，去掉绿键残留和模型自加的投影
const maskOut = argOf('--mask-out')

if (!existsSync(BLENDER)) {
  console.error(`找不到 Blender：${BLENDER}`)
  process.exit(1)
}
if (!existsSync(src)) {
  console.error(`找不到模型目录：${src}`)
  process.exit(1)
}

const tmp = await mkdtemp(path.join(tmpdir(), 'iso-render-'))
console.log(`渲染 ${MODELS.length} 个模型 → ${tmp}`)

try {
  const out = execFileSync(
    BLENDER,
    ['--background', '--python', PY, '--', src, tmp, String(PX_PER_UNIT), ...MODELS],
    { maxBuffer: 32 * 1024 * 1024 },
  ).toString()

  // 校验渲染端把每个模型都跑完了，缺一个就中止，避免静默产出不全的素材
  const done = new Set(
    out
      .split('\n')
      .filter((l) => l.startsWith('ISO_META '))
      .map((l) => l.split(' ')[1]),
  )
  const missing = MODELS.filter((m) => !done.has(m))
  if (missing.length) throw new Error(`以下模型没有渲染出来：${missing.join(', ')}`)

  await mkdir(outDir, { recursive: true })
  const files = (await readdir(tmp)).filter((f) => f.endsWith('.png'))

  // --png-out：把原尺寸 PNG 也留一份，风格迁移脚本从这里读底图
  if (pngOut) {
    await mkdir(pngOut, { recursive: true })
    for (const file of files) {
      const buf = await readFile(path.join(tmp, file))
      await writeFile(path.join(pngOut, file), buf)
    }
    console.log(`  PNG → ${path.relative(ROOT, pngOut)}`)
  }

  // --mask-out：再渲一遍透明底，存成 <名字>.mask.png。
  // 几何完全一样，所以这张的 alpha 就是精确剪影，风格迁移后拿它裁边
  if (maskOut) {
    const maskTmp = await mkdtemp(path.join(tmpdir(), 'iso-mask-'))
    try {
      execFileSync(
        BLENDER,
        ['--background', '--python', PY, '--', src, maskTmp, String(PX_PER_UNIT), ...MODELS],
        { maxBuffer: 32 * 1024 * 1024, env: { ...process.env, ISO_BG: 'transparent' } },
      )
      await mkdir(maskOut, { recursive: true })
      for (const file of await readdir(maskTmp)) {
        if (!file.endsWith('.png')) continue
        const buf = await readFile(path.join(maskTmp, file))
        await writeFile(path.join(maskOut, file.replace(/\.png$/, '.mask.png')), buf)
      }
      console.log(`  mask → ${path.relative(ROOT, maskOut)}`)
    } finally {
      await rm(maskTmp, { recursive: true, force: true })
    }
  }

  for (const file of files) {
    const png = path.join(tmp, file)
    const webp = path.join(outDir, file.replace(/\.png$/, '.webp'))
    // 不做任何缩放：按最长边缩放会破坏「同一 px/单位」的基准，家具之间的体量比例就乱了
    execFileSync('cwebp', ['-quiet', '-q', '82', '-alpha_q', '100', png, '-o', webp])
    console.log(`  ${path.basename(webp)}`)
  }
  console.log(`完成：${files.length} 张 → ${path.relative(ROOT, outDir)}`)
} finally {
  await rm(tmp, { recursive: true, force: true })
}
