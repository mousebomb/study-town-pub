/**
 * 批量生成「世界名画的儿童绘本水彩风格化」候选图（房间挂画候选）。
 *
 *   node tools/gen-paintings.mjs --list              只列出全部任务和计算出的尺寸，不生图
 *   node tools/gen-paintings.mjs --only starry-night  只生成一幅（先跑一幅验证通道）
 *   node tools/gen-paintings.mjs                      串行跑全部，自动跳过已成功的
 *
 * - 通道：image.txt2img / qwen-image-aio（质量档），并发固定为 1（PC 只有 12GB 显存）
 * - 单任务超时 10 分钟，最多尝试 3 次，仍失败则记入 manifest 继续下一幅
 * - manifest 每完成一幅就落盘（tools/paintings-manifest.json），重跑自动断点续跑
 * - 产物 PNG 落到 assets-src/wall/paintings/<slug>.png（assets-src 已 gitignore）
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STYLE_FILE = path.join(ROOT, 'tools/prompts/_style.json')
const MANIFEST = path.join(ROOT, 'tools/paintings-manifest.json')
const OUT_DIR = path.join(ROOT, 'assets-src/wall/paintings')
const BASE = process.env.MBAI_BASE ?? 'http://192.168.50.8:8000'

const VARIANT = 'qwen-image-aio'
/** 与项目内 char/base 的 qwen-image-aio 参数保持一致 */
const STEPS = 10
const CFG = 1.0
const POLL_MS = 2000
const TIMEOUT_MS = 10 * 60 * 1000
const MAX_ATTEMPTS = 3
/** 长边目标值：16 的倍数，落在 512~1328 内，单幅出图时间约 80~90 秒 */
const LONG_SIDE = 1024

const NEGATIVE =
  '画框, 相框, 边框, 玻璃反光, 文字, 水印, 签名, 裸体, 血腥, 恐怖, 照片质感, 3D渲染'

/** 宗教题材的补充要求（西斯廷圣母 / 岩间圣母 / 三王来拜 / 花园中的圣母共用） */
const RELIGIOUS_NOTE = '宗教题材，人物衣着完整，姿态庄严温柔。'

/**
 * 名画清单。ratio 是原作长宽比 [w, h]，个别条目与主清单的提示有出入时
 * 已按原作真实比例修正（如《星空》《向日葵》实为竖版，《垛草》《拿破仑穿越阿尔卑斯山》实为横版）。
 * note 为追加到 prompt 末尾的单幅补充要求。
 */
const PAINTINGS = [
  { slug: 'the-billiard-room', title: '桌球', artist: '布瓦伊', ratio: [4, 3] },
  { slug: 'mona-lisa', title: '蒙娜丽莎', artist: '达芬奇', ratio: [2, 3] },
  { slug: 'napoleon-crossing-the-alps', title: '拿破仑穿越阿尔卑斯山', artist: '达维特', ratio: [261, 220] },
  { slug: 'unequal-marriage', title: '不相称的婚姻', artist: '普基廖夫', ratio: [5, 4] },
  { slug: 'the-blind-girl', title: '盲女', artist: '密莱', ratio: [4, 3] },
  { slug: 'school-of-athens', title: '雅典学院', artist: '拉斐尔', ratio: [16, 10] },
  { slug: 'woman-with-pearl', title: '珍珠女郎', artist: '柯罗', ratio: [4, 3] },
  { slug: 'kent-beach', title: '肯特海滩', artist: '居丹', ratio: [4, 3] },
  { slug: 'portrait-of-shishkin', title: '希什金肖像', artist: '克拉姆斯柯依', ratio: [4, 5] },
  { slug: 'painter-with-daughter', title: '画家与女儿像', artist: '维瑞', ratio: [4, 5] },
  { slug: 'blue-boy', title: '穿蓝装的小孩', artist: '庚斯博罗', ratio: [7, 8] },
  { slug: 'liberty-leading-people', title: '自由引导人民', artist: '德拉克罗瓦', ratio: [5, 4] },
  { slug: 'innocent-x', title: '英诺森十世肖像', artist: '委拉斯开兹', ratio: [5, 6] },
  { slug: 'soap-bubbles', title: '吹肥皂泡的少年', artist: '夏尔丹', ratio: [5, 6] },
  { slug: 'the-gleaners', title: '拾穗者', artist: '米勒', ratio: [4, 3] },
  { slug: 'marie-landing-marseille', title: '玛丽皇后在马赛港登陆', artist: '鲁本斯', ratio: [4, 3] },
  { slug: 'dance-at-moulin-galette', title: '红磨坊的舞会', artist: '雷诺阿', ratio: [4, 3] },
  { slug: 'montmartre-winter-morning', title: '蒙马特大街冬天的早晨', artist: '毕沙罗', ratio: [5, 4] },
  { slug: 'impression-sunrise', title: '日出·印象', artist: '莫奈', ratio: [4, 3] },
  { slug: 'adoration-of-magi', title: '三王来拜', artist: '达芬奇', ratio: [1, 1], note: RELIGIOUS_NOTE },
  { slug: 'haymaking', title: '垛草', artist: '勒帕热', ratio: [160, 119] },
  { slug: 'la-loge', title: '包厢', artist: '雷诺阿', ratio: [5, 4] },
  { slug: 'evening-bells', title: '晚钟', artist: '米勒', ratio: [5, 4] },
  { slug: 'boy-eating-grapes', title: '吃葡萄与甜瓜的少年', artist: '穆立罗', ratio: [5, 6] },
  { slug: 'unexpected-return', title: '意外归来', artist: '列宾', ratio: [3, 2] },
  { slug: 'alpine-avalanche', title: '阿尔卑斯山的雪崩', artist: '卢泰尔堡', ratio: [4, 3] },
  { slug: 'lady-with-ermine', title: '抱银鼬的女子', artist: '达芬奇', ratio: [3, 4] },
  { slug: 'unknown-woman', title: '无名女郎', artist: '克拉姆斯柯依', ratio: [4, 5] },
  { slug: 'marius-imprisoned', title: '被囚禁的马里尤斯', artist: '德鲁埃', ratio: [4, 3] },
  { slug: 'tahitian-women', title: '塔希堤妇女', artist: '高更', ratio: [3, 2] },
  { slug: 'first-steps', title: '第一步', artist: '梵高', ratio: [1, 1] },
  { slug: 'bougival-dance', title: '布吉瓦的舞会', artist: '雷诺阿', ratio: [3, 2] },
  { slug: 'wheat-sifters', title: '筛麦妇', artist: '库尔贝', ratio: [4, 5] },
  { slug: 'sunflowers', title: '向日葵', artist: '梵高', ratio: [73, 92] },
  { slug: 'creation-of-adam', title: '创造亚当', artist: '米开朗基罗', ratio: [2, 1], note: '只画亚当的上半身与上帝手指相触的经典构图即可。' },
  { slug: 'woman-with-parasol', title: '打伞的女人', artist: '莫奈', ratio: [5, 4] },
  { slug: 'the-dream-picasso', title: '梦', artist: '毕加索', ratio: [4, 3] },
  { slug: 'virgin-of-rocks', title: '岩间圣母', artist: '达芬奇', ratio: [3, 4], note: RELIGIOUS_NOTE },
  { slug: 'milkmaid', title: '倒牛奶的女仆', artist: '维米尔', ratio: [1, 1] },
  { slug: 'flute-concert', title: '腓特烈听桑索西长笛音乐会', artist: '门采尔', ratio: [1, 1] },
  { slug: 'birch-grove', title: '白桦丛', artist: '列维坦', ratio: [3, 2] },
  { slug: 'starry-night', title: '星空', artist: '梵高', ratio: [4, 5], note: '漩涡状星空笔触是最重要的辨识特征，必须保留。' },
  { slug: 'barge-haulers-volga', title: '伏尔加河上的纤夫', artist: '列宾', ratio: [281, 131] },
  { slug: 'bar-at-folies-bergere', title: '福利·贝热尔的吧台', artist: '马奈', ratio: [4, 3] },
  { slug: 'las-meninas', title: '宫娥', artist: '委拉斯开兹', ratio: [7, 6] },
  { slug: 'helena-fourment', title: '海伦娜·弗尔曼肖像', artist: '鲁本斯', ratio: [4, 5] },
  { slug: 'ballet-dancer', title: '女芭蕾演员', artist: '德加', ratio: [4, 5] },
  { slug: 'belle-jardiniere', title: '花园中的圣母', artist: '拉斐尔', ratio: [2, 3], note: RELIGIOUS_NOTE },
  { slug: 'ninth-wave', title: '九级浪', artist: '艾伊瓦佐夫斯基', ratio: [3, 2] },
  { slug: 'child-merchant', title: '贩卖孩子的商人', artist: '维安', ratio: [4, 3] },
  { slug: 'water-lilies', title: '睡莲', artist: '莫奈', ratio: [1, 1] },
  { slug: 'the-umbrellas', title: '伞', artist: '雷诺阿', ratio: [3, 2] },
  { slug: 'vesuvius-eruption', title: '维苏威火山爆发', artist: '勒鲁', ratio: [4, 3] },
  { slug: 'sistine-madonna', title: '西斯廷圣母', artist: '拉斐尔', ratio: [3, 4], note: RELIGIOUS_NOTE },
  { slug: 'irises', title: '鸢尾花', artist: '梵高', ratio: [73, 92] },
  { slug: 'girl-with-pearl-earring', title: '戴珍珠耳环的少女', artist: '维米尔', ratio: [7, 8] },
  { slug: 'last-supper', title: '最后的晚餐', artist: '达芬奇', ratio: [1.9, 1], note: '宽横构图，长桌一字排开。' },
  { slug: 'moulin-rouge-dance', title: '红磨坊舞会', artist: '劳特累克', ratio: [4, 3] },
  { slug: 'daydream-rossitti', title: '白日梦', artist: '罗赛蒂', ratio: [3, 5] },
  { slug: 'third-class-carriage', title: '三等车厢', artist: '杜米埃', ratio: [4, 3] },
  { slug: 'girl-with-cat', title: '少女与猫', artist: '佩宏诺', ratio: [1, 1] },
  { slug: 'death-and-fire', title: '死与火', artist: '克利', ratio: [1, 1] },
  { slug: 'the-dream-rousseau', title: '梦', artist: '卢梭', ratio: [3, 2] },
  { slug: 'mondrian-diamond', title: '红、白、蓝的菱形画', artist: '蒙德里安', ratio: [1, 1], note: '忠实还原蒙德里安的红黄蓝几何分割与黑色格线，只是笔触带一点手绘水彩质感。' },
  { slug: 'dnieper-moonlit-night', title: '第聂伯河上的月夜', artist: '库因芝', ratio: [3, 2] },
  { slug: 'roses-of-heliogabalus', title: '埃拉加巴卢斯的玫瑰', artist: '塔德玛', ratio: [8, 5] },
  { slug: 'persistence-of-memory', title: '记忆的永恒', artist: '达利', ratio: [4, 3] },
  { slug: 'wordless-song', title: '无言的歌', artist: '斯特拉德威克', ratio: [4, 3] },
  { slug: 'the-kiss', title: '吻', artist: '克里姆特', ratio: [1, 1], note: '保留金色装饰纹样和拥抱的情侣剪影，人物衣着完整包裹，不要画任何裸露。' },
]

/**
 * 按原作长宽比换算生成尺寸：
 * 长边取 LONG_SIDE，短边四舍五入到 16 的倍数；极端长宽比会把短边压到 512 以下，
 * 此时把短边夹回 512 再按比例重算长边（上限 1328）。
 */
function sizeFor([rw, rh]) {
  const round16 = (n) => Math.round(n / 16) * 16
  let w
  let h
  if (rw >= rh) {
    w = LONG_SIDE
    h = round16((LONG_SIDE * rh) / rw)
  } else {
    h = LONG_SIDE
    w = round16((LONG_SIDE * rw) / rh)
  }
  if (Math.min(w, h) < 512) {
    if (h < 512) {
      h = 512
      w = Math.min(1328, round16((512 * rw) / rh))
    } else {
      w = 512
      h = Math.min(1328, round16((512 * rh) / rw))
    }
  }
  return [w, h]
}

function orientation([rw, rh]) {
  if (rw > rh) return '横版'
  if (rw < rh) return '竖版'
  return '方形'
}

function buildPrompt(stylePrefix, item) {
  const lines = [
    stylePrefix,
    `以世界名画《${item.title}》(${item.artist}的原作)为唯一参照，忠实还原原作的构图、人物或景物位置、透视关系和整体配色，`,
    '重绘成柔和手绘水彩儿童绘本风格，笔触圆润温柔，保留原作最具辨识度的视觉特征，',
    '画面就是画作本身，不带画框、不带画框装饰边、不加任何装饰元素，纯画面内容，',
    `${orientation(item.ratio)}构图`,
  ]
  if (item.note) lines.push(item.note)
  return lines.join('\n')
}

async function api(p, init) {
  const res = await fetch(`${BASE}${p}`, init)
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`${p} → ${res.status} ${body.slice(0, 200)}`)
  }
  return res
}

/** 服务端在 Windows 上跑，产物路径是反斜杠形式，取最后一段当文件名 */
function baseName(p) {
  return String(p ?? '').split(/[\\/]/).pop() ?? ''
}

/** 提交任务并轮询到完成，返回任务对象 */
async function runJob(params) {
  const created = await api('/v1/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ capability: 'image.txt2img', variant: VARIANT, params }),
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

/** 校验 PNG 签名并解析 IHDR 宽高，防止下载到坏文件 */
function pngSize(buf) {
  const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (buf.length < 24 || !buf.subarray(0, 8).equals(SIG)) {
    throw new Error('下载的文件不是合法 PNG')
  }
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)]
}

async function loadManifest() {
  if (!existsSync(MANIFEST)) return {}
  try {
    return JSON.parse(await readFile(MANIFEST, 'utf8'))
  } catch {
    // manifest 损坏时不直接放弃：保留可读部分太冒险，退回空重跑未记录的即可
    return {}
  }
}

async function saveManifest(manifest) {
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)))
  await writeFile(MANIFEST, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8')
}

async function main() {
  const args = process.argv.slice(2)
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : ''

  const stylePrefix = JSON.parse(await readFile(STYLE_FILE, 'utf8')).prefix

  if (args.includes('--list')) {
    for (const p of PAINTINGS) {
      const [w, h] = sizeFor(p.ratio)
      console.log(`${p.slug.padEnd(30)} ${String(w).padStart(4)}×${String(h).padEnd(4)} ${orientation(p.ratio)}`)
    }
    console.log(`\n共 ${PAINTINGS.length} 幅`)
    return
  }

  let picked = PAINTINGS
  if (only) picked = PAINTINGS.filter((p) => p.slug === only)
  if (picked.length === 0) throw new Error(`找不到任务：${only}`)

  // 开工前先确认引擎在线，离线直接报错退出，不静默跳过
  const health = await api('/v1/health').then((r) => r.json()).catch(() => null)
  if (!health) throw new Error(`连不上生图服务 ${BASE}，先把 mbai-platform 跑起来`)

  const manifest = await loadManifest()
  await mkdir(OUT_DIR, { recursive: true })

  // 断点续跑：manifest 里已成功的跳过
  const todo = picked.filter((p) => manifest[p.slug]?.state !== 'succeeded')
  const skipped = picked.length - todo.length
  if (skipped > 0) console.log(`manifest 里已有 ${skipped} 幅成功记录，跳过`)

  let ok = 0
  const failed = []

  for (const [i, item] of todo.entries()) {
    const label = `[${i + 1}/${todo.length}] ${item.slug}`
    const [width, height] = sizeFor(item.ratio)
    const prompt = buildPrompt(stylePrefix, item)
    // 每幅随机 seed，重试沿用同一个，保证 manifest 记录可复现
    const seed = manifest[item.slug]?.seed ?? Math.floor(Math.random() * 2 ** 31)
    let lastErr = null

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      process.stdout.write(`${label} ${width}×${height} 第 ${attempt}/${MAX_ATTEMPTS} 次 …\n`)
      try {
        const job = await runJob({ prompt, negative_prompt: NEGATIVE, width, height, steps: STEPS, cfg: CFG, seed })
        const fileName = baseName(job.artifacts?.[0]?.path)
        if (!fileName) throw new Error('任务成功但没有产物')

        const res = await api(`/v1/jobs/${job.id}/file/${encodeURIComponent(fileName)}`)
        const buf = Buffer.from(await res.arrayBuffer())
        const [pw, ph] = pngSize(buf)
        const dest = path.join(OUT_DIR, `${item.slug}.png`)
        await writeFile(dest, buf)

        manifest[item.slug] = {
          slug: item.slug,
          title: item.title,
          artist: item.artist,
          prompt,
          negative: NEGATIVE,
          size: [width, height],
          seed,
          jobId: job.id,
          state: 'succeeded',
          path: path.relative(ROOT, dest),
        }
        // 每完成一幅立即落盘，断了随时能续跑
        await saveManifest(manifest)
        ok++
        const sizeNote = pw === width && ph === height ? '' : `（实际 ${pw}×${ph}，与请求不符）`
        console.log(`    ✓ ${(buf.length / 1024).toFixed(0)} KB ${pw}×${ph} ${path.relative(ROOT, dest)}${sizeNote}`)
        lastErr = null
        break
      } catch (err) {
        lastErr = err
        console.error(`    ✗ ${err.message}`)
      }
    }

    if (lastErr) {
      failed.push(item.slug)
      manifest[item.slug] = {
        slug: item.slug,
        title: item.title,
        artist: item.artist,
        prompt,
        negative: NEGATIVE,
        size: [width, height],
        seed,
        jobId: '',
        state: 'failed',
        path: '',
        error: `${MAX_ATTEMPTS} 次尝试均失败：${lastErr.message}`,
      }
      await saveManifest(manifest)
    }
  }

  console.log(`\n完成 ${ok}/${todo.length}`)
  if (failed.length) {
    console.error(`失败：${failed.join(', ')}`)
    process.exitCode = 1
  }
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
