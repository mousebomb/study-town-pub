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
| 角色立绘 | 768×1152 | 426×640（部分 512×768） | 2:3 竖版，统一按容器等比缩放 |
| 宠物 | 512×512 | 256×256 | 透明底 |
| 商品缩略图 | 512×512 | 256×256 | 家具 / 宠物用品图标，透明底 |
| UI 图标 | 256×256 | 128×128 | 透明底 |
| 等角家具 | 图集每格 960×960 | 切分后约 480~720 见方 | 不按单件包围盒缩放，统一用 `iso.scale` |
| 墙面件 | 矢量参考图 | 等角烘焙 WebP | 按挂件实际比例烘焙，显示 `iso.scale: 0.25` |

**所有素材最终输出 WebP（保留透明通道），单张控制在 150KB 内**，当前 `public/assets/` 共 254 个 WebP、约 3.9MB。
房间不再使用横版背景图：地板和后墙由 `FloorArt.tsx` / `WallArt.tsx` 用 SVG 现画。

原始 PNG 放 `assets-src/` 并 gitignore，只入库压缩后的 `public/assets/`。

## 3. 生图服务

服务跑在 PC 上：`http://192.168.50.8:8000`，本机通过局域网访问。开工前先 `GET /v1/health`。

### 3.1 可用能力

| 用途 | capability | variant | 特点 |
| --- | --- | --- | --- |
| 刷方案 / 试风格 | `image.txt2img` | `z-image-turbo` | 秒级，便宜，适合一次出 4~6 张挑 |
| 出成品 | `image.txt2img` | `qwen-image-aio` | 768² 约 80~90 秒，质量档 |
| 换装保人物 | `image.edit` | `qwen-image-edit-2509` | 给底图 + 指令改，保持场景一致 |
| 抠透明底（家具 / 摆件） | `image.matting` | `birefnet` | 头发、毛发边缘强 |
| 抠透明底（角色立绘） | `image.matting` | `rembg-anime` | 黑发压白底时白边更少，见 5.4 |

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

### 4.4 其他脚本

| 脚本 | 用途 |
| --- | --- |
| `tools/gen-paintings.mjs` | 批量生成挂画画芯（名画风），产物在 `assets-src/wall/paintings/` |
| `tools/render-icon.mjs` | 站点图标：源图 → favicon / apple-touch-icon / PNG |
| `tools/gen-voice.mjs` | 鼓励语音，prompt 与音色在 `tools/prompts/voice.json` |
| `tools/test-generators.mjs` | 题库 500 轮校验 |
| `tools/test-iso.mjs` | 等角投影 / 占格 / 排序纯函数测试 |

## 5. 角色换装（方案 A：整身立绘）

### 5.1 最终方案

- 每套衣服生成一张完整全身立绘，衣柜只启用 `outfit` 一个槽位
- 当前 43 套：基础 10 套（衣衣小铺）+ 星光 33 套（星光衣橱，含 12 套国风典藏）
- 立绘统一 2:3 竖版，交付 426×640（早期三张为 512×768），页面按容器等比缩放
- 发型 / 鞋子 / 配饰不做独立槽位；部分套装把发型直接画进立绘，换衣服时一起换造型

### 5.2 为什么不用分层叠图（2026-11-04 实测）

原计划选方案 B（固定底图 + 衣服单独出图叠加），实测不可行：

- `image.edit` 的输入是一整张图，输出也是一整张图，**没有「只输出衣服层」的能力**
- 三套衣服的产物都是完整的一个人，叠加后会变成三个人重叠
- `FluxKontextImageScale` 会把输入吸附到最近的尺寸档：768×1152 进、832×1248 出，尺寸对不上

结论：退回方案 A。代价是每加一套衣服就多一张图，且发型 / 鞋子 / 配饰无法独立更换。

### 5.3 生成步骤

1. 出角色底图：`qwen-image-aio`，固定 seed，正面立姿，纯白背景
2. 底图上传 `POST /v1/assets`
3. `image.edit` 改衣服，指令明确「只改衣服，其他完全不变，保持姿势、脸、发型、背景」
4. 抠透明底（见 5.4）
5. 按画布对齐，人物底边和中心线固定
6. 逐张人工检查：发际线、领口、手部、鞋子有没有穿帮
7. 不合格重生成，seed 和 prompt 都记进 manifest

### 5.4 抠图与缩放

角色立绘的抠图统一走 `image.matting / rembg-anime`（`decontaminate=white`、`edge_shrink=0`）。
`birefnet` 在发丝和领口会留一圈明显白边，角色这种「黑发压在白底上」的图尤其明显。

抠完还要补一道**边缘换色**：把轮廓 4px 内（含透明区）的 RGB 换成离它最近的深处颜色。
原因是白底和黑发的抗锯齿像素本身就混成了浅灰，只切 alpha 切不掉；
把透明区的 RGB 也填上，后续任何缩放才不会再从透明像素里渗白。

缩到交付尺寸时用**预乘 alpha**（先乘 alpha 再缩、缩完除回来），不要直接 `sips -Z`——
直接缩放会把透明像素的白色再混进边缘一次。

### 5.5 验收门槛（已执行）

原定门槛是三套衣服切换时脖子、手臂、腰线不错位、不断层；
实测分层方案不通过，已按预案切方案 A。

现在的要求是：**每套立绘都能单独看**，脸和姿势大致一致即可。
代价是切换时发型和鞋子会跟着变——可以接受，因为每套是一套完整造型。

## 6. 当前素材清单

| 分组 | 数量 | 内容 |
| --- | --- | --- |
| map | 28 | 地面、建筑、点缀、棋盘图标、小镇全景 |
| outfit | 43 | 10 套基础 + 33 套星光（含 12 套国风典藏） |
| item | 74 | 68 件家具 / 墙面件的商品缩略图 + 6 款材质缩略图 |
| iso | 84 | 家具、地面摆件、墙面件的等角 WebP（另有 `CREDITS.md`） |
| iso-test | 11 | 早期等角引擎对照图，运行时不再引用，可整目录删除 |
| pet | 2 | 布偶猫、柯基犬 |
| ui | 11 | 金币、星星、骰子、宝箱、锁、导航图标 |
| char | 1 | 早期角色底图，运行时已不再引用，仅留档 |
| audio | 16 | 四档鼓励语音（普通 / 连对 3 / 连对 5 / 满星） |

合计 254 个 WebP，`public/assets/` 约 3.9MB。

早期 v1 计划只列了约 30 张图；后续家具、墙面件、商品缩略图、国风服装都扩了，
上表以 `public/assets/` 的实际文件为准。

## 7. Prompt 草案

以下是初稿，保留在这里用于理解风格。**实际跑图时以脚本里的 prompt 为准**：
平面素材在 `tools/prompts/*.json`，家具图集在 `tools/gen-atlas.mjs` 的逐件清单里，
墙面件在 `tools/prompts/wall.json`，挂画画芯在 `tools/gen-paintings.mjs`。
`{STYLE}` 是第 1 节自动拼接的风格前缀。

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
| 生图把家具挪位 / 放大 | 按固定网格切分，只做接地中心平移，不按包围盒缩放 |
| 生图外形和矢量差得远 | 墙面件改成「抠底 + 贴合矢量实心区域」，不再拿矢量 alpha 当 mask |
| 白底 / 渐变底抠不干净 | 四边 flood fill（tol 4），失败再按亮度兜底；透明区 RGB 向物体色扩散 |
| 12GB 显存出图慢 | 平面图先用 z-image-turbo 定方案，只对定稿用 qwen-image-aio |
| 抠图边缘穿帮 | 逐张人工检查，不合格重生成；角色单独走 rembg-anime |
| 生图服务没开 | S1~S3 不依赖美术，不阻塞进度 |
| 素材风格漂移 | 风格前缀单点维护；等角素材用统一画风段落 + 负面约束 |
