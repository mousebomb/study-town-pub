/**
 * 等角家具风格迁移：把 Blender 渲出的中性底图，用 mbai 的图生图换成日系绘本风。
 *
 *   node tools/stylize-iso.mjs --only bedSingle
 *   node tools/stylize-iso.mjs --all
 *
 * 用 z-image-turbo-i2i 而不是 qwen-image-edit：后者会把图重绘成 1024² 的整幅构图，
 * 底图只占一角，锚点直接失效。i2i 的 denoise 才是控制「保结构换画风」的正确旋钮。
 *
 * 关键约束：
 * - denoise 0.4~0.5：再高会改轮廓，再低只换颜色没有笔触
 * - 提示词锁死「等角透视、轮廓、位置、大小不变」，否则引擎锚点会失效
 * - 不 trim、不 matting：透明底由底图带过来，抠图会破坏画布边界
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASE = 'http://192.168.50.8:8000'
const SRC_DIR = path.join(ROOT, 'assets-src/iso')
const OUT_DIR = path.join(ROOT, 'public/assets/iso')

/** 风格迁移提示词：先锁几何，再换画风。顺序反了模型会先改构图 */
/** 每件家具画成什么。缺省时用通用描述，实战里应该逐件写清楚材质和配色 */
const SUBJECTS = {
  bedSingle: '一张儿童单人木床，浅原木色床架，粉色被子，白色床单，米白色枕头，床脚圆润，被子有柔软的褶皱',
  bedDouble: '一张双人木床，深胡桃色床架，米黄色被子，两个白色枕头',
  desk: '一张儿童书桌，浅原木色桌面，桌下带两个小抽屉',
  chair: '一把儿童小木椅，圆润的木质靠背和椅腿',
  bookcaseClosed: '一个带门的小书架，浅木色，柜门上有圆形把手',
  loungeSofa: '一张双人布艺沙发，米色布料，深木色扶手，坐垫蓬松，边角圆润',
  tableCoffee: '一张矮茶几，浅木色桌面，四条木腿',
  rugRectangle: '一块长方形地毯，暖黄色底，边缘有简单几何花纹',
  rugRound: '一块圆形地毯，浅粉色底，外圈有波浪花纹',
  pottedPlant: '一盆绿色小盆栽，陶土花盆，叶片圆润茂盛',
  lampRoundFloor: '一盏落地灯，细长金属灯杆，米色布艺灯罩',
  // 墙面件：几何是 1 单位见方的墙板，画风迁移时按下面描述重绘
  wallWindow: '一扇奶白色拱形窗户，窗框带简单的弧形雕花，窗内是淡蓝色天空和几朵白云',
  wallDoorwayWide: '一扇奶白色拱形木门，门框带简单雕花，门板关着，门板上有圆形把手',
  lampWall: '一盏壁灯，黄铜灯座，米白色小布艺灯罩',
  wall: '一幅挂在墙上的小画，浅金色雕花画框，画里是月亮和星星的夜空',
}

/**
 * 同一套几何可以做多个风格变体，用来铺「先买便宜再换贵的」这条商品线。
 * key 是变体名，会拼成 `<模型名>__<变体>.webp`，items.ts 里按需引用。
 */
const VARIANTS = {
  /** 基础款：最便宜，颜色最素 */
  basic: {
    prompt: '一张儿童单人木床，浅原木色床架，米白色被子，白色枕头，样式朴素',
    price: 150,
  },
  /** 暖色款：暖黄木纹 + 格纹被子，中档 */
  warm: {
    prompt: '一张儿童单人木床，暖蜂蜜色木质床架，米黄色格纹被子，奶白色枕头，温馨的童话感',
    price: 220,
  },
  /** 公主款：最贵，白色床架 + 粉色蕾丝 + 帷幔 */
  princess: {
    prompt: '一张公主风单人床，奶白色雕花床架，粉色蕾丝被子，蓬松的粉色枕头，床头挂着半透明的薄纱帷幔，梦幻可爱',
    price: 380,
  },
}

const STYLE_PROMPT = [
  '保持这张等角图的空间结构完全不变：等角透视角度、物体朝向、轮廓外形、在画布中的位置与大小比例都不许改动。',
  '只把画风改成日系绘本童话风：柔和手绘水彩质感，低饱和暖色调，圆润线条，明亮自然光，儿童向插画。',
  '背景保留纯品红色（#FF00FF）平铺，不要改变背景色，不要添加地面、阴影、光晕或任何环境元素，不要出现文字和水印。',
  // 底色是绿键，i2i 会顺手把绿染到物体边缘和投影上。
  // 这个 variant 的 inputs 里没有 negative_prompt，负面约束只能写进正向提示词。
  '物体本身不要使用绿色，不要在物体周围画投影。',
].join('')

/**
 * denoise 太高会改轮廓、太低只换颜色。
 * 0.65 只能换色，出不来笔触（实测三组底图在 0.65 几乎无差别）；
 * 0.82 笔触够了但轮廓开始漂，家具会踩出占地。0.75 是这条线的折中。
 */
const DENOISE = 0.75

/**
 * 细节经不起 0.75 的几件：门板会被画成空门洞、盆栽叶子会被重组成别的形状。
 * 这几件退回 0.65，只换材质不改造型。
 */
const GENTLE = new Set(['wallDoorwayWide', 'pottedPlant', 'lampWall'])

/**
 * 色键底色，按家具主色选：粉色床品不能用品红，绿植不能用绿色。
 * 渲染端用 ISO_BG 出对应底色，这里必须一致。
 */
const KEY_BY_NAME = {
  pottedPlant: '0x0040FF',
  rugRound: '0x00FF00',
}
const DEFAULT_KEY = '0x00FF00'

/** 键色对应要去掉的溢色通道，桌面端也叫 despill。不压这一层，边缘会留一圈键色噪点 */
const SPILL_BY_KEY = {
  '0x00FF00': 'green',
  '0x0040FF': 'blue',
  '0xFF00FF': 'magenta',
}

/**
 * 键色残点的硬判表达式。
 * 滤镜的相似度阈值管不住 i2i 在底色上随手点的浅色噪点，只能按通道关系直接清 alpha。
 * 必须按键色生成：绿植的键是蓝色，如果用绿色的判据，叶子会被一起抠掉。
 */
function spillAlphaExpr(key) {
  const [c1, c2] =
    key === '0x0040FF' ? ['b', 'max(r(X,Y),g(X,Y))'] : ['g', 'max(r(X,Y),b(X,Y))']
  return `a='if(gt(${c1}(X,Y)-${c2},10),0,alpha(X,Y))'`
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function api(pathname, init) {
  const res = await fetch(BASE + pathname, init)
  if (!res.ok) throw new Error(`${pathname} → HTTP ${res.status}`)
  return res
}

/** 上传底图拿 asset id */
async function upload(file) {
  const form = new FormData()
  form.append('file', new Blob([await readFile(file)]), path.basename(file))
  return (await api('/v1/assets', { method: 'POST', body: form }).then((r) => r.json())).id
}

/** 提交任务并轮询到结束 */
async function run(job) {
  const created = await api('/v1/jobs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(job),
  }).then((r) => r.json())

  const deadline = Date.now() + 10 * 60 * 1000
  while (Date.now() < deadline) {
    const cur = await api(`/v1/jobs/${created.id}`).then((r) => r.json())
    if (cur.state === 'succeeded') return cur
    if (cur.state === 'failed') throw new Error(`任务失败：${cur.error ?? '未知原因'}`)
    await wait(2000)
  }
  throw new Error('任务超时')
}

const args = process.argv.slice(2)
const onlyIdx = args.indexOf('--only')
const wantAll = args.includes('--all')
/** 只重跑色键+调色，不重新请求生图。调后处理参数时用，省掉每件几十秒的等待 */
const REPROCESS = args.includes('--reprocess')
/** 可选：只渲某一个风格变体。不传时用 SUBJECTS 里的默认描述 */
const variantIdx = args.indexOf('--variant')
const VARIANT = variantIdx > -1 ? args[variantIdx + 1] : null
const names = wantAll
  ? (await import('node:fs')).readdirSync(SRC_DIR).filter(
      (f) =>
        f.endsWith('.png') &&
        !f.endsWith('.raw.png') &&
        !f.endsWith('.styled.png') &&
        // 剪影是裁边用的辅助文件，不是待迁移的底图
        !f.endsWith('.mask.png'),
    )
      .map((f) => f.slice(0, -4))
  : onlyIdx > -1
    ? [args[onlyIdx + 1]]
    : []

if (!names.length) {
  console.error('用法：node tools/stylize-iso.mjs --only <名字> | --all')
  process.exit(1)
}

const health = await api('/v1/health').then((r) => r.json()).catch(() => null)
if (!health) throw new Error(`连不上生图服务 ${BASE}`)

await mkdir(OUT_DIR, { recursive: true })

if (REPROCESS) {
  for (const name of names) {
    postProcess(name)
    console.log(`  ${name} 重处理完成`)
  }
  console.log('完成')
  process.exit(0)
}

for (const [i, name] of names.entries()) {
  const src = path.join(SRC_DIR, `${name}.png`)
  console.log(`[${i + 1}/${names.length}] ${name} …`)

  const image = await upload(src)
  const subject = VARIANT ? VARIANTS[VARIANT]?.prompt : (SUBJECTS[name] ?? '一件儿童房的家具')
  if (!subject) throw new Error(`未知的变体：${VARIANT}`)

  const job = await run({
    capability: 'image.img2img',
    variant: 'z-image-turbo-i2i',
    params: {
      image,
      prompt: `${subject}。${STYLE_PROMPT}`,
      denoise: GENTLE.has(name) ? 0.65 : DENOISE,
      megapixels: 0.45,
      steps: 8,
      cfg: 1.0,
      seed: 20261119,
    },
  })

  const artifact = job.artifacts?.[0]
  if (!artifact) throw new Error('任务成功但没有产物')
  const bytes = Buffer.from(
    await api(`/v1/jobs/${job.id}/file/${encodeURIComponent(artifact.path.split(/[\\/]/).pop())}`).then((r) =>
      r.arrayBuffer(),
    ),
  )
  const outKey = VARIANT ? `${name}__${VARIANT}` : name
  const raw = path.join(SRC_DIR, `${outKey}.raw.png`)
  await writeFile(raw, bytes)
  postProcess(name, outKey)
  console.log(`    ok ${artifact.path}`)
}

/**
 * i2i 之后的后处理：色键去背 + 去溢色 + 清键色残点 + 轻微提饱和 + 精确还原画布。
 * 不用 matting 服务——它会把图裁到主体，画布尺寸和锚点全废。
 */
function postProcess(name, outKey = name) {
  const src = path.join(SRC_DIR, `${name}.png`)
  const raw = path.join(SRC_DIR, `${outKey}.raw.png`)
  const styled = path.join(SRC_DIR, `${outKey}.styled.png`)
  const key = KEY_BY_NAME[name] ?? DEFAULT_KEY

  const srcSize = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', src])
    .toString()
    .match(/pixelWidth:\s*(\d+)[\s\S]*pixelHeight:\s*(\d+)/)
  const dstW = Number(srcSize?.[1])
  const dstH = Number(srcSize?.[2])

  execFileSync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-i',
    raw,
    '-vf',
    [
      `chromakey=${key}:0.18:0.02`,
      `despill=type=${SPILL_BY_KEY[key] ?? 'green'}:mix=0.6`,
      'format=rgba',
      `geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':${spillAlphaExpr(key)}`,
      'eq=saturation=1.45:contrast=1.06',
      `scale=${dstW}:${dstH}`,
    ].join(','),
    '-pix_fmt',
    'rgba',
    '-f',
    'image2',
    styled,
  ])

  // i2i 会在底色上随手点一些小碎块，色键和 despill 都管不到，用开运算按体积清掉。
  // 剪影只在高 denoise 时才用：低 denoise 本来就不会自造投影，
  // 而剪影对「画在几何空洞里的东西」是致命的（门板、窗玻璃都是画在洞里的）。
  const useMask = !GENTLE.has(name) && existsSync(path.join(SRC_DIR, `${name}.mask.png`))
  execFileSync('uv', [
    'run',
    '--offline',
    '--quiet',
    '--with',
    'pillow',
    'python',
    path.join(ROOT, 'tools/clean-iso.py'),
    styled,
    ...(useMask ? [path.join(SRC_DIR, `${name}.mask.png`)] : []),
  ])

  execFileSync('cwebp', [
    '-quiet',
    '-q',
    '88',
    '-alpha_q',
    '100',
    styled,
    '-o',
    path.join(OUT_DIR, `${outKey}.webp`),
  ])
}

console.log('完成')
