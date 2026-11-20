# 美术与生图管线

## 1. 风格锚定

所有 prompt 开头统一拼一段风格前缀，保证全站一致：

```
日系绘本童话风，柔和手绘水彩质感，低饱和暖色调，圆润线条，明亮自然光，儿童向，干净背景，无文字，无水印
```

风格前缀写在 `tools/prompts/_style.json`，`gen.mjs` 自动拼在最前面，不靠人肉复制。

角色另加一句，锁人物设定：

```
四年级亚洲小女孩，黑色齐肩短发，圆脸，大眼睛，表情温和
```

## 2. 尺寸与输出规范

| 用途 | 生成尺寸 | 交付尺寸 | 说明 |
| --- | --- | --- | --- |
| 棋盘格子图标 | 512×512 | 256×256 | 透明底 |
| 建筑 | 512×512 | 256×256 | 透明底，斜俯视 2.5D |
| 角色立绘 | 768×1152 | 768×1152 | 所有层同尺寸同姿势 |
| 宠物 | 512×512 | 256×256 | 透明底 |
| 房间背景 | 1344×896 | 1344×896 | 横版，P3 才用 |
| UI 图标 | 256×256 | 128×128 | 透明底 |

**所有素材最终输出 WebP（保留透明通道），单张控制在 150KB 内**，v1 全部素材约 3MB。

原始 PNG 放 `assets-src/` 并 gitignore，只入库压缩后的 `public/assets/`。

## 3. 生图服务

服务跑在 PC 上：`http://192.168.50.8:8000`，本机通过局域网访问。开工前先 `GET /v1/health`。

### 3.1 可用能力

| 用途 | capability | variant | 特点 |
| --- | --- | --- | --- |
| 刷方案 / 试风格 | `image.txt2img` | `z-image-turbo` | 秒级，便宜，适合一次出 4~6 张挑 |
| 出成品 | `image.txt2img` | `qwen-image-aio` | 768² 约 80~90 秒，质量档 |
| 换装保人物 | `image.edit` | `qwen-image-edit-2509` | 给底图 + 指令改，保持场景一致 |
| 抠透明底 | `image.matting` | `birefnet` | 头发、毛发边缘强 |

### 3.2 调用契约

```
POST /v1/assets                    上传参考图，multipart 字段名 file，≤ 20MB
                                   → { id: "ast_xxxxxxxxxxxx", width, height, url }
POST /v1/jobs                      { capability, variant, params }
                                   → { id: "job_xxx", state: "queued", ... }
GET  /v1/jobs/{job_id}             每 2 秒轮询，state 为 succeeded / failed
                                   → artifacts: [{ filename, ... }]
GET  /v1/jobs/{job_id}/file/{name} 下载产物
GET  /v1/health                    引擎健康检查
```

参数里引用已上传素材时，直接写 asset id（`ast_xxx`），不带前缀。

`z-image-turbo` 和 `qwen-image-aio` 的常用参数：`prompt`、`negative_prompt`、`width`、`height`、`steps`、`cfg`、`seed`。`qwen-image-aio` 尺寸必须是 16 的倍数，范围 512~1328。

## 4. 工具脚本

### 4.1 `tools/gen.mjs`

```
node tools/gen.mjs --only map/tree-01              # 生成单张
node tools/gen.mjs --batch map                     # 生成整组
node tools/gen.mjs --batch char --variant qwen-image-aio
node tools/gen.mjs --retry-failed                  # 只重跑上次失败的
```

流程：

1. `GET /v1/health`，离线直接报错退出（不静默跳过）
2. 按 `tools/prompts/*.json` 逐条提交 `POST /v1/jobs`
3. 轮询 `GET /v1/jobs/{id}`，单任务超时 10 分钟
4. 下载到 `assets-src/<分组>/<slug>.png`
5. 把 prompt / seed / 尺寸 / 任务 id 写回 `assets-manifest.json`

**并发设为 1。** PC 只有 12GB 显存，并发只会互相换页拖慢。

### 4.2 `tools/postprocess.mjs`

```
node tools/postprocess.mjs map/tree-01          # 单张
node tools/postprocess.mjs --all                # 全量
```

1. 需要透明底的图先走 `image.matting/birefnet`
2. 按交付尺寸缩放（`sharp`，仅作为开发期工具依赖，不进 bundle）
3. 转 WebP，quality 82
4. 写入 `public/assets/<分组>/<slug>.webp`

### 4.3 等角房间家具（另一条管线，不走 mbai-platform）

房间家具是**按米建白膜 → 图集生图 → 按格子切分**，几何和画风分开做。
细节见 `AGENTS.md` 的「等角素材」一节，这里只列命令：

```
# 1) Blender 按米建白膜，4 列 × 2 行拼成一张图集
Blender --background --python tools/blender/build-atlas.py -- assets-src/atlas/atlas.png 240 960

# 2) 图集图生图（GPT-Image-2.6，需要环境变量 OEOAI_KEY），参考图压到 1K 再传
node tools/gen-atlas.mjs --batch furnLux

# 3) 按 4×2 固定网格裁切 → 抠底 → 描边 → public/assets/iso/*.webp
python3 tools/blender/split-grid.py assets-src/atlas/atlas-lux.png public/assets/iso
```

墙面件（窗 / 门 / 挂画 / 壁灯）因为要烘焙成等角平行四边形，走另一条三件套：
`tools/render-wall-art.mjs` → `tools/gen-wall-gpt.mjs` → `tools/composite-wall.mjs`。

地板和墙面**不是图片**：`src/game/iso/FloorArt.tsx` / `WallArt.tsx` 用 SVG 现画，
换配色只改 `items.ts` 里的 `FloorStyle` / `WallStyle`。

## 5. 角色换装（已改为整身立绘）

### 5.1 方案对比

| | 方案 A 整身立绘 | 方案 B 分层叠图 |
| --- | --- | --- |
| 做法 | 每套衣服生成一张完整立绘 | 固定底图，衣服单独出图叠加 |
| 加一套衣服的成本 | 一张图 | 一张图 + 对齐检查 |
| 人物一致性 | 靠 seed 侥幸，脸容易漂 | 脸和身体永远不变 |
| 可扩展性 | 20 套就是 20 张，线性涨 | 衣服可以无限加 |

**原计划选方案 B，实测不可行**，已退回方案 A。

### 5.0 实测结论（2026-11-04）

- `image.edit` 的输入是一整张图，输出也是一整张图，**没有「只输出衣服层」的能力**
- 三套衣服的产物都是完整的一个人，叠加后会变成三个人重叠
- 另外 `FluxKontextImageScale` 会把输入吸附到最近的尺寸档：768×1152 进、832×1248 出，尺寸对不上

**改为方案 A**：每套衣服出一张完整全身立绘，衣柜切换即换图。
代价是每加一套衣服就多一张图，且发型/鞋子/配饰无法独立更换。

不过发型可以**直接画进整套立绘**：同一张 prompt 里同时要求换发型和换衣服，
换装时就等于顺带换了造型。这样既能丰富服装，又不用回到会错位的分层方案。

服装主题按地域分成日系、欧式洛丽塔、中式三组，避免整柜都是日式校服和浴衣。
中式套装的 prompt 要明确写「这是中国传统马面裙 / 袄裙 / 褙子，不是和服」，
并把「和服、韩服、振袖、背后打结的腰带」放进 negative prompt。

### 5.2 分层结构

```
char/base.webp          身体 + 脸 + 默认发型（固定，永不变）
outfit/school.webp      校服（默认）
outfit/dress-01.webp    裙子 A
outfit/dress-02.webp    裙子 B
hair/*.webp             发型，覆盖头顶
shoes/*.webp            鞋子
accessory/*.webp        帽子、眼镜、背包
```

所有层同尺寸 768×1152，人物中心线和脚底基线固定，叠放时不做任何位移。

### 5.3 生成步骤

1. 出角色底图：`qwen-image-aio`，固定 seed，正面立姿，纯白背景
2. 底图上传 `POST /v1/assets`
3. `image.edit` 改衣服，指令明确「只改衣服，其他完全不变，保持姿势、脸、发型、背景」
4. `birefnet` 抠透明底
5. 按 768×1152 画布对齐，人物底边和中心线固定
6. 逐张人工检查：发际线、领口、手部、鞋子有没有穿帮
7. 不合格重生成，seed 和 prompt 都记进 manifest

### 5.4 验证门槛（已执行）

原定门槛：三套衣服切换时脖子、手臂、腰线不错位、不断层。

实测结果：不通过（编辑产物是整张人像，不是衣服层），已按预案切方案 A。

现在的要求降到：**每套立绘都能单独看**，脸和姿势大致一致即可。
代价是切换时发型和鞋子会跟着变——可以接受，因为每套是一套完整造型。

## 6. v1 素材清单（约 30 张）

| 分组 | 数量 | 内容 |
| --- | --- | --- |
| map 地面 | 3 | 草丛、石板路、水面 |
| map 建筑 | 6 | 家、衣衣小铺、星光衣橱、学校、公园门、喷泉 |
| map 点缀 | 8 | 树×2、花丛×2、路灯、长椅、路牌、邮筒 |
| map 底图 | 1 | 小镇全景中心插画 |
| char | 6 | 底图、校服、衣服×3、发型 |
| pet | 1 | 猫（格子露脸用） |
| ui | 5 | 金币、星星、骰子、宝箱、按钮 |

## 7. Prompt 草案

以下是初稿，实际出图后按效果迭代。`{STYLE}` 是第 1 节自动拼接的风格前缀。

### 角色底图

```
{STYLE}
四年级亚洲小女孩，黑色齐肩短发，圆脸，大眼睛，表情温和，
穿白色短袖衬衫和藏青百褶裙校服，正面站姿，双手自然下垂，
全身立绘，纯白背景，左右对称，人物居中占满画面高度
```

负向 prompt：`多余手指, 畸形手, 侧脸, 背面, 半身, 文字, 水印, 阴影投射到背景`

### 衣服（走 `image.edit`）

```
只把校服上衣换成米白色针织开衫，里面是浅粉色圆领衬衫，
下装保持藏青百褶裙不变。保持脸、发型、姿势、手臂位置、背景完全不变。
```

**要点：一次只改一件，改动点写得越具体越稳。**

### 建筑（斜俯视）

```
{STYLE}
一栋小巧的两层服装店，粉白色外墙，橱窗里挂着裙子，门前有遮阳棚和盆栽，
2.5D 斜俯视视角，正面朝向画面下方，纯白背景，单个建筑
```

### 树木 / 点缀

```
{STYLE}
一棵圆润的樱花树，粉色花冠，深棕色树干，2.5D 斜俯视视角，纯白背景
```

### 宠物猫

```
{STYLE}
一只坐着的橘白相间小猫，圆脸大眼睛，正脸看向镜头，表情可爱，
2.5D 视角，纯白背景，全身完整
```

### UI 图标

```
{STYLE}
一枚金色圆形游戏金币，表面有星星浮雕，扁平加轻微立体感，纯白背景，居中
```

## 8. 素材入库规范

`assets-manifest.json` 每条记录：

```json
{
  "slug": "map/tree-01",
  "src": "assets-src/map/tree-01.png",
  "out": "public/assets/map/tree-01.webp",
  "capability": "image.txt2img",
  "variant": "z-image-turbo",
  "prompt": "……",
  "negative": "……",
  "size": [512, 512],
  "seed": 123456,
  "jobId": "job_xxx",
  "matting": true,
  "note": "第一版偏黄，降 saturation 后重生成"
}
```

**所有图都能凭 manifest 原样重生成**，这是这套管线唯一必须守住的规矩。

## 9. 风险

| 风险 | 应对 |
| --- | --- |
| 分层换装对不齐 | 5.4 的三套验证门槛，不过就切方案 A |
| 12GB 显存出图慢 | 先用 z-image-turbo 定方案，只对定稿用 qwen-image-aio |
| 抠图边缘穿帮 | 逐张人工检查，不合格重生成 |
| 生图服务没开 | S1~S3 不依赖美术，不阻塞进度 |
| 素材风格漂移 | 风格前缀单点维护，不允许各 prompt 自己写风格描述 |
