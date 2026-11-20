/**
 * 家具图集生图：把 Blender 的白膜拼版图交给 GPT-Image，重绘成绘本画风。
 *
 *   node tools/gen-atlas.mjs --batch furnLux           # 高级家具批（8 件，4×2）
 *   node tools/gen-atlas.mjs --batch trinket2           # 小物批（4 件，2×2）
 *   node tools/gen-atlas.mjs --batch decorBlue          # 旧星月摆件批（默认，留档）
 *
 * 为什么要白膜而不是带材质的渲染：
 *   带材质时生成模型会照着低多边形硬边描，出来还是 3D 感；
 *   白膜只交代几何和光照，画风完全交给提示词——这两件事必须分开。
 *
 * 为什么拼成一张：
 *   一次出 8 件只按 1 张计费。切分按 build-atlas.py 给的固定格子坐标做，
 *   每件都落在画布正中，锚点天然正确。
 *
 * 为什么走异步：
 *   这张图要跑 30~60 秒，同步请求挂不住连接，中转站会返回
 *   generation_failed（"没有产出图片"）。异步提交 + 轮询才是对的用法。
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const KEY = process.env.OEOAI_KEY
const BASE = 'https://www.oeoai.com/v1'

const argOf = (k) => {
  const i = process.argv.indexOf(k)
  return i > -1 ? process.argv[i + 1] : undefined
}

/**
 * 提示词分四段：结构锁定 → 清单 → 画风 → 画面约束。
 * 结构锁定必须放最前面，否则模型先按自己的理解重新构图。
 * 各批次只改「清单」和「画风配色」两段，结构锁定与画面约束保持一致。
 */
const STRUCT_HEAD = (rows, cols) =>
  `参考图是 ${rows * cols} 件儿童房物件的白模，按 ${cols} 列 ${rows} 行整齐排列，等角俯视。` +
  '请把它重绘成手绘绘本插画风格的房间物件，严格保留每件的位置、朝向、占地大小和相对比例。' +
  '统一的等角俯视角度（约 30 度俯角）；必须严格保持正交等角投影（竖棱竖直、两轴斜率 2:1）。'

const STRUCT_TAIL = [
  '**每件都要画得完整饱满**：外轮廓不能有任何部分被格子边缘切到，四周必须留出充足空白。',
  '画面要求：不要地面、不要墙壁、不要投影、不要光晕、不要文字、不要标签、不要边框、不要背景装饰；每件独立悬浮，彼此不接触。',
  '不要彩色描边、不要霓虹色轮廓光、不要发光边缘、不要色差色散效果。',
  '背景必须是完全干净的**浅奶油色**单色：不要纸张纹理、横条、竖条、渐变、噪点或装饰图案，也不要深色或黑色背景。',
  '每件的外轮廓要有一道细细的深棕色勾线，像绘本书里的描边。',
].join('')

const BATCHES = {
  // ---- 高级家具批：8 件，4×2 竖长格（960×1280，横 4m/竖 5.33m），高件不再顶边被裁 ----
  furnLux: {
    src: 'assets-src/atlas/furnlux-clay-1k.png',
    out: 'assets-src/atlas/furnlux-color.png',
    aspect: '3:2',
    prompt: [
      STRUCT_HEAD(2, 4),
      '第一行从左到右：一座**高档展示柜**（金色檐口和基座线脚、顶部四角有小圆球饰、五层格子里摆满闪亮精致的小玩意：水晶簇、首饰盒、小蛋糕罩、香水瓶、小皇冠、金色星星、八音盒、水晶球）；' +
        '一张**点心茶几**（矮桌上三层点心架摆满小蛋糕和马卡龙，旁边茶壶、两只茶杯、一碟小饼干和一碗糖果）；' +
        '一张带**圆形镶金边镜子**的梳妆台（金色雕花圆镜立在后沿，两侧带抽屉和金色圆把手，桌面有香水瓶和摆着珍珠的首饰盘）；' +
        '一根**衣帽杆**（立杆顶部一圈挂钩，挂着一件粉色小外套、一顶帽子和一条围巾）。',
      '第二行从左到右：一张**高高的床头柜**（下半是两层抽屉，上半是三层开放展示格，摆着小闹钟、小盆栽、相框和一摞小书）；' +
        '一个**一格宽的小书柜**（三层塞满一排排小书，顶上放着小花瓶和相框）；' +
        '一张**城堡造型的连体书桌**（背后是带垛口和两座尖顶塔楼的书架墙，架上塞满书，塔楼有小旗和小窗；桌面摆着摊开的童话书、作业本、钢笔、墨水瓶、笔筒、一摞书和一小盆植物）；' +
        '一盆**开满粉色花朵的大盆栽**。',
      '画风与配色：奶油白与樱花粉为主，金色线脚和金色把手点缀，柔和的手绘水彩质感，圆润饱满，像童话里公主房间的家具，可爱又精致。',
      '细节：展示柜的每层格子都要满满当当、小物闪亮可爱；茶几的点心要诱人；镜子必须是**圆形**的、带金色雕花边；衣帽杆上的衣物要挂得自然；城堡书桌的塔楼顶上要有小旗。',
      STRUCT_TAIL,
    ].join(''),
  },

  // ---- 小物批：4 件，2×2，仙女棒 / 永生花 / 盆栽 ----
  trinket2: {
    src: 'assets-src/atlas/trinket2-clay-1k.png',
    out: 'assets-src/atlas/trinket2-color.png',
    aspect: '1:1',
    prompt: [
      STRUCT_HEAD(2, 2),
      '左上：一根**仙女棒**（细长杆顶着一颗金色五角星，星星下系着粉色丝带飘带，杆上串着小珠子）；' +
        '右上：一个**永生花玻璃罩**（透明玻璃圆钟罩罩着一朵粉玫瑰和绿叶，木色圆底座，前面系着丝带蝴蝶结）；' +
        '左下：一盆**多肉植物**（胖乎乎的厚叶片围成玫瑰花形，奶油色小花盆）；' +
        '右下：一盆**小雏菊**（几根细茎顶着白色花瓣黄色花心的小花，奶白花盆）。',
      '画风与配色：奶油白与樱花粉为主，金色和淡绿点缀，柔和的手绘水彩质感，圆润饱满，可爱又干净。',
      '细节：星星要画出五个尖角；玻璃罩要透亮、能看清里面的玫瑰；多肉叶片要厚实饱满；雏菊花瓣要细巧。',
      STRUCT_TAIL,
    ].join(''),
  },

  // ---- 旧星月摆件批（留档，勿删：重跑星月套时用） ----
  decorBlue: {
    src: 'assets-src/atlas/decor-blue-clay-1k.png',
    out: 'assets-src/atlas/decor-blue-color.png',
    aspect: '2:1',
    prompt: [
      STRUCT_HEAD(2, 4),
      '第一行从左到右：一块**云朵形**大圆地毯、一块**月牙形**小地毯、一块四角圆的方形地垫、一只卷毛的独角兽玩偶。',
      '第二行从左到右：一只**侧躺**的兔子玩偶、一堆系着丝带的礼物盒、一个带提手的圆收纳篮、一顶**圆顶**小帐篷。',
      '画风与配色：**星月蓝**——雾蓝色与奶油白为主，银白与淡金色点缀，' +
        '星星、小月亮、蕾丝和云朵的纹样，柔和的手绘水彩质感，圆润饱满，像安静夜空下的小物件，清冷又温柔。',
      '细节：云朵毯的边是一圈蓬松的云朵、中间一弯金色月亮和星星；月牙毯就是一弯月牙本身；' +
        '地垫是淡蓝底配金色星星、四角是圆的；独角兽鬃毛是一串卷卷、尾巴蓬松、身上有银色小星；' +
        '侧躺的兔子一只耳朵竖起、一只垂着；礼物盒是蓝白星星包装配金丝带；' +
        '提篮是编织质感、带半圆提手、里面坐着戴睡帽的小熊；圆顶帐篷是星空布面、门帘垂着、顶尖一颗星。',
      STRUCT_TAIL,
    ].join(''),
  },
}

const batchName = argOf('--batch') ?? 'decorBlue'
const batch = BATCHES[batchName]
if (!batch) {
  console.error(`未知批次 ${batchName}，可选：${Object.keys(BATCHES).join(' / ')}`)
  process.exit(1)
}

// 参考图必须压到 1K 级：3.4MB 的原始白膜会让中转站直接判失败，
// 100~150KB 的缩版才稳定通过。白膜本来只需要交代结构，不需要细节。
const src = argOf('--in') ?? path.join(ROOT, batch.src)
const out = argOf('--out') ?? path.join(ROOT, batch.out)
const resolution = argOf('--resolution') ?? '2K'
const model = argOf('--model') ?? 'image-2.6-sunburst'

if (!KEY) {
  console.error('缺少 OEOAI_KEY 环境变量')
  process.exit(1)
}

const buf = await readFile(src)
const dataUrl = `data:image/png;base64,${buf.toString('base64')}`
console.log(`批次 ${batchName}：参考图 ${(buf.length / 1024).toFixed(0)} KB → ${resolution} (${batch.aspect})`)

const body = {
  model,
  prompt: batch.prompt,
  images: [dataUrl],
  // 这个中转站的 background:"transparent" 会稳定 502，
  // 但不传它时模型默认就带 alpha（实测背景七成完全透明），所以透明底靠默认输出。
  aspect_ratio: batch.aspect,
  resolution,
  quality: 'high',
  format: 'png',
  n: 1,
  response_format: 'url',
  async: true,
}

const headers = { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 提交异步任务；失败返回 null，由外层重试 */
async function submit() {
  const res = await fetch(`${BASE}/images/generations`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
  const json = await res.json()
  if (json.task_id) return json.task_id
  console.error(`提交失败 ${res.status} ${JSON.stringify(json).slice(0, 200)}`)
  return null
}

/** 轮询到终态，返回图片地址 */
async function poll(taskId) {
  const started = Date.now()
  for (;;) {
    await sleep(6000)
    const res = await fetch(`${BASE}/images/generations/${taskId}`, { headers })
    const json = await res.json()
    if (json.data?.[0]?.url) return json.data[0].url
    if (json.status === 'failed') {
      console.error('任务失败')
      return null
    }
    const secs = Math.round((Date.now() - started) / 1000)
    if (secs > 480) {
      console.error('超时 8 分钟，放弃')
      return null
    }
    if (secs % 30 < 6) console.log(`  出图中… ${secs}s`)
  }
}

let url = null
for (let attempt = 1; attempt <= 3 && !url; attempt++) {
  const id = await submit()
  if (!id) {
    await sleep(5000)
    continue
  }
  console.log(`任务 ${id}，等待出图`)
  url = await poll(id)
  if (!url) await sleep(5000)
}

if (!url) {
  console.error('三次都失败，稍后重跑（中转站偶发不稳，不是参数问题）')
  process.exit(1)
}

console.log(`下载 ${url}`)
const img = await fetch(url)
const bytes = Buffer.from(await img.arrayBuffer())
await mkdir(path.dirname(out), { recursive: true })
await writeFile(out, bytes)
console.log(`已保存 ${path.relative(ROOT, out)} (${(bytes.length / 1024).toFixed(0)} KB)`)
