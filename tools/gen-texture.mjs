/**
 * 真 3D 路线的前置试验：让生图模型按 UV 布局图画贴图。
 *
 *   node tools/gen-texture.mjs --in assets-src/uvtest/desk_uv.png --out assets-src/uvtest/desk_tex.png
 *
 * 关键区别（和之前的「图集上色」不是一回事）：
 *   这里要的是**平铺材质**，不是物品插画。
 *   模型上的每个面都重复采样同一块纹理，如果 AI 画出一整张桌子的轮廓，贴上去就废了。
 *   所以提示词必须反复强调：只画连续均匀的肌理，不要画物体。
 *
 * 中转站的坑（gen-atlas.mjs 里踩过，这里沿用）：
 *   - 不要写「透明背景」、不要传 background:"transparent"
 *   - 参考图压到 1K 左右
 *   - 走 async + 轮询，同步请求挂不住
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

const src = argOf('--in') ?? path.join(ROOT, 'assets-src/uvtest/desk_uv.png')
const out = argOf('--out') ?? path.join(ROOT, 'assets-src/uvtest/desk_tex.png')
const resolution = argOf('--resolution') ?? '1K'

if (!KEY) {
  console.error('缺少 OEOAI_KEY')
  process.exit(1)
}

const PROMPT = [
  '参考图是一张 3D 模型书桌的 UV 展开布局图，共 8 个色块，按 4 列 2 行排列。',
  '每个色块的**灰度代表该面受光多少**：越白受光越多，越黑受光越少。',
  '请在每块里画出对应的材质与明暗，**边界必须严格保持在各自色块内**，不要越界、不要改变形状。',
  '第一行从左到右：① 顶面（最亮）② 底面（最暗）③ 朝左的面（中偏亮）④ 朝右的面（中偏暗）。',
  '第二行从左到右：⑤ 朝前的面（中偏暗）⑥ 朝后的面（暗）⑦ 纸品与陶瓷 ⑧ 植物叶片。',
  '①②③④⑤⑥ 全部是**同一种浅燕麦色木作**，颜色一致，只有明暗不同：',
  '顶面接近米白带暖光，底面是深棕（不是纯黑），朝左比朝右亮一档，明暗过渡自然。',
  '木纹要细腻、有柔和的手绘笔触，像水彩一层层罩上去。',
  '⑦ 画奶油白与淡粉的纸张、陶瓷质感；⑧ 画柔和的浅绿叶片。',
  '**这是平铺材质，不是物品插画**：每块里只画连续均匀的肌理，不要画出整张桌子、书本、盆栽的轮廓，',
  '不要画投影和强烈的镜面高光。',
  '画风：日系绘本手绘水彩，低饱和奶油暖调，温柔可爱。',
]

const buf = await readFile(src)
const dataUrl = `data:image/png;base64,${buf.toString('base64')}`
console.log(`UV 布局图 ${(buf.length / 1024).toFixed(0)} KB → ${resolution}`)

const headers = { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const body = {
  model: 'image-2.6-sunburst',
  prompt: PROMPT,
  images: [dataUrl],
  size: '1024x1024',
  quality: 'high',
  format: 'png',
  n: 1,
  response_format: 'url',
  async: true,
}

async function submit() {
  const res = await fetch(`${BASE}/images/generations`, {
    method: 'POST', headers, body: JSON.stringify(body),
  })
  const json = await res.json()
  if (json.task_id) return json.task_id
  console.error(`提交失败 ${res.status} ${JSON.stringify(json).slice(0, 200)}`)
  return null
}

async function poll(id) {
  const t0 = Date.now()
  for (;;) {
    await sleep(6000)
    const json = await (await fetch(`${BASE}/images/generations/${id}`, { headers })).json()
    if (json.data?.[0]?.url) return json.data[0].url
    if (json.status === 'failed') return null
    if (Date.now() - t0 > 480000) return null
  }
}

let url = null
for (let i = 1; i <= 3 && !url; i++) {
  const id = await submit()
  if (!id) { await sleep(4000); continue }
  console.log(`任务 ${id}`)
  url = await poll(id)
  if (!url) await sleep(4000)
}
if (!url) {
  console.error('三次都失败')
  process.exit(1)
}

const bytes = Buffer.from(await (await fetch(url)).arrayBuffer())
await mkdir(path.dirname(out), { recursive: true })
await writeFile(out, bytes)
console.log(`已保存 ${path.relative(ROOT, out)}`)
