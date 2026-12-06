# AGENTS.md

给 AI 编码助手的项目约定。改代码前先读一遍，尤其是「架构红线」。

## 项目概述

「知识小镇」——养成系小镇棋盘游戏，内容为小学四年级上册数学。

- 技术栈：TypeScript + Vite + React 19，**除此之外不加任何运行时依赖**
- 部署：GitHub Pages（GitHub Actions 自动构建）
- 许可：AGPL-3.0

## 架构红线

**引擎与内容必须分层。**

- `src/game/` 是通用引擎，**不允许 import 任何具体题库**，只认 `src/content/types.ts` 的接口
- `src/content/` 是四年级专属内容，明年换五年级时整体替换这一层
- 换内容层时引擎代码一行不改，这样才不需要运行期版本切换

## 数值与数据

- 所有金币数值集中在 `src/game/economy.ts`。不要在场景里写魔法数字
- 商品定义在 `src/game/items.ts`；存档只存物品 id，不存物品详情
- 棋盘 20 格定义在 `src/game/board.ts`
- 限时活动入口在 `src/game/event.ts`，读 `public/config/event.json`；文件缺失或配置不合法都当「没有活动」，不影响游戏
- 存档键 `studyTown.save.v1`，结构见 `src/game/types.ts` 的 `SaveData`
- 改存档结构时必须同步 `src/game/save.ts` 的 `sanitize()`，保证老存档能吃下

## 房间材质

地面和墙纸是**商品**（`kind: 'surface'`），买下来直接换掉房间底层，不产生摆放物。

- 材质只描述配色和纹样（`FloorStyle` / `WallStyle`），引擎按参数现画，**换材质不需要出素材**
- 存档在 `RoomState.floor` / `RoomState.wallpaper`，材质 id 也进 `room.owned`
- 免费默认款 `floor-oak` / `wall-cream` 写在新存档里，老存档由 `sanitizeRoom` 补上
- 引擎侧配色走 CSS 变量（`--iso-floor-*` / `--iso-wall-*`），`IsoMap` 只认样式对象，不认商品
- 购买即应用；已拥有的在房间「布置」栏里点色块切换（`applySurface`）

## 等角地图引擎

`src/game/iso/` 是通用等角引擎，不认识任何具体家具，房间只是它的第一个使用者。

- `config.ts` 是全项目唯一的比例源头：
  - `ISO`（TW = 64 / K = 0.5）
  - `CELL_M = 0.6`：**一格 = 0.6 米**。房间 8×8 格 ≈ 4.8×4.8 米，是一间正常儿童房
  - `PX_PER_M = ISO.TW / 2 / CELL_M`：1 米 = 53.3 逻辑像素
  - `CEILING_M = 2.7`、`WALL_H = CEILING_M × PX_PER_M`
  - `ATLAS_FRAME_M` / `ATLAS_CELL_PX` / `SPRITE_SCALE`：图集每格覆盖几米、几像素，以及对应的显示缩放
- **为什么不是「一格一米」**：8×8 格按一米算就是 64 平方米，一张 1.25 米的真实单人床只占 4%，
  怎么画都显小（这就是之前「床只占一点点」的根因）。改成 0.6 米后家具才占得满。
  改 `CELL_M` 必须同步改 `items.ts` 里每件家具的 `iso.w / iso.d`
- **所有竖向尺寸一律按米算**：踢脚线 14cm、护墙板 92cm、腰线 8cm、檐口 14cm，全在 `WallArt.tsx`
  里用米下料再用 `PX_PER_M` 换算。别再按「墙高的百分比」拍——那样踢脚线会随墙高一起长
- 墙面和地板是**引擎现画**（`WallArt.tsx` / `FloorArt.tsx`），不消费任何图片：
  线脚、护墙板、雕花框、墙纸纹理、木板缝全是 SVG。换配色只改 `items.ts` 的 `WallStyle` / `FloorStyle`
- `project.ts`：投影 / 反投影 / 占地格 / 深度排序，纯函数，`npm run test:iso` 覆盖
- `IsoMap.tsx`：SVG 画地板和两面后墙，`img` 画物件。**DOM 顺序就是遮挡顺序**，不要用 z-index 另搞一套
- 深度键 `x + y + w + d`（占地矩形前缘），同键按渲染顺序稳定

家具在 `items.ts` 里用可选字段描述，引擎只认这个字段：

```ts
iso?: {
  image: string
  w: number
  d: number
  layer?: 'floor' | 'object' | 'wall'
  scale?: number
  /** 墙面件：沿墙占几格 / 挂件中心离地高度（米）/ 挂件高度（米） */
  wallW?: number
  wallLift?: number
  wallH?: number
  /** 转 180° 的图，只有 quad 家具用到 */
  altImage?: string
  /** 是否开放 0~3 四向，目前只有椅子 / 扶手椅 */
  quad?: boolean
}
```

只有 `object` 层参与碰撞：`floor`（地毯）谁都能压、也不挡谁，`wall` 挂在后墙上不走地面。

绘制顺序是 `floor → wall → object`：墙上的东西永远在家具后面，家具必须能挡住挂画的下沿。

### 墙面层

墙面件不占地面格子，用两套独立坐标：

- `FurniturePlacement.wall: 'back' | 'side'` 决定挂哪面墙；有值时 `x` 表示沿墙起点，`y` 无意义
- `iso.wallW`：沿墙占几格（默认 1）；`iso.wallLift`：挂件**中心**的离地高度（米）；`iso.wallH`：挂件高度（米，拖拽预览框用）
- 判定走 `room.ts` 的 `canPlaceOnWall`：不出墙、同一面墙上不重叠；墙面件之间不跟地面家具冲突
- 引擎把指针反解到两面墙的局部坐标（`solveWall`），选更贴合的那面，挂点按指针居中、再夹进墙的范围
- 墙面件不画地面投影
- **挂件朝向由墙决定，不用 `rot`**：素材已烘焙成后墙等角平行四边形，挂到侧墙要镜像一次才贴平，
  规则在 `project.ts` 的 `mirrored(wall, rot)` 里——`wall` 有值时只看墙，忽略 `rot`。
  UI 上墙面件的「翻转」按钮是禁用的，别给它接上一套朝向语义

墙面件素材管线（2026-11-20 起，引擎零特判、只认 `iso.image` 指向的烘焙 WebP）：

```
tools/render-wall-art.mjs   wallItems.tsx 矢量 → 正视高清参考图 + meta.json（含剪切矩阵）
tools/gen-wall-gpt.mjs      参考图 → GPT-Image-2.6 图生图细化（prompt 在 prompts/wall.json）
tools/composite-wall.mjs    抠白底 → 贴合矢量轮廓 → 等角剪切烘焙 → public/assets/iso/*.webp + 商店图标
```

- `wallItems.tsx` 不进引擎渲染路径，只是几何源：它的 alpha 现在**只当尺寸基准**，不再当 mask。
  早期用矢量 alpha 当 mask，壁灯那种「生图外形和矢量差得远」的件会被直接切掉底座，已废弃
- 矢量兜底的方式改为「贴合」：生图内容包围盒等比贴合到矢量 alpha > 128 的实心区域（避开壁灯柔光），
  画布尺寸仍取矢量参考图，所以挂件大小、挂点、`wallLift` 全都不变，生图漂移不会传导到占地比例
- 抠白底必须是**四边 flood fill**（tol 4），不能全局色键——窗套、门板的奶油白离纯白只有十几个色阶。
  抠完还要把透明区的 RGB 沿物体色扩散十几圈，否则缩放插值会把白底渗成一圈白边
- 生图通道：GPT-Image-2.6（OEOAI 中转站）。**提示词里不能出现「透明背景」**、也不要传
  `background: "transparent"`，否则直接 502；参考图压到 150KB 以内；走 `async` + 轮询
- 旧的 `gen-wall.mjs`（局域网 MBAI 的 qwen image.edit）保留备用，但它的画风约束太弱，
  壁灯会出成写实棚拍图，四件套画风对不上，默认走 GPT 那条
- 烘焙图的四边留白是对称的（`MARGIN = 0.8` 米，拱形窗纱帘外缘伸到 ±0.6，再小会裁），
  所以**包围盒中心 = 挂件矩心**，图片中心直接对齐锚点，`wallLift` 不需要补偿
- 剪切矩阵参数全取 `config.ts`（`ISO.TW / K / PX_PER_M` 单一比例源），烘 4 倍显示像素 → `iso.scale: 0.25`
- 改 `CELL_M` / `WALL_H` 时重跑三件工具即可，引擎代码不用动
- 挂画画芯换名画：生图产物在 `assets-src/wall/paintings/`（批量脚本 `tools/gen-paintings.mjs`），
  挑中后走同一套合成管线出 WebP

朝向规则：

- 默认 `rot: 0 | 1`，只用一套素材，`1` 表示水平镜像。2:1 等角下屏幕镜像恰好等价于格坐标 x/y 互换，
  所以地面件 `rot` 为 1 时**占地宽深同时互换**、渲染加 `scaleX(-1)`，两者天然对齐，不要只改其中一个
- 少数前后不对称的小件开 `iso.quad`（当前只有椅子 / 扶手椅），`rot` 扩到 0~3：
  2 / 3 用 `iso.altImage`（真正把模型转 180° 重渲的那张），**不能靠图片翻转**——
  等角投影只压缩高度轴、不翻转它，直接翻会把家具上下颠倒
- 墙面件不走这条规则，见上面的 `mirrored()`

房间尺寸在 `src/game/room.ts` 的 `ROOM_COLS / ROOM_ROWS`，当前 8×8。

取景：`Room.tsx` 的 `MAX_MAP_SCALE` 卡的是「屏幕装得下多少」。
墙加高之后真正的约束是高度，这个值给低了会把整张地图缩在屏幕中间，房间又小又挤。

## 等角素材

**按米建模 → 一张图集生图 → 按格子切分。** 几何和画风必须分开做，混在一起就会出低多边形硬边。

### 1. 建模与白膜：`tools/blender/build-atlas.py`

- 家具直接用 Python 按**米**建（盒体 + 圆柱 + 倒角），不再用 Kenney 那套风格化模型——
  它的 1 世界单位既不是米也不是格，书桌折出来一米多高，床和桌子永远对不上
- 正交相机，方位角 315°、俯角 30° → 屏幕斜率 0.5，标准 2:1
- **每件单独渲一格，相机对准原点**（= 占地中心），所以「图片中心 = 占地中心」
- **所有家具共用同一尺度**（`cell / px_per_m` 米见方）。绝不能按各自包围盒自适应，
  那样床和椅子都会撑满格子，比例信息全丢
- 4 列 × 2 行拼成 3840×1920，正好 2:1。**不要斜着散排**，生图模型会重新构图
- 白模带 `shade` 灰度分组：书、摆件这些内部小物件调深一点，
  否则书架从外面看就是一整块白板，生图也不会画里面的书
- **白模里要摆东西**：桌面放书堆、笔筒、茶杯、小玩偶；书架塞满书、积木、棋盘。
  空桌子生图也会给你画成空桌子

### 2. 生图：`tools/gen-atlas.mjs`（GPT-Image-2.6，OEOAI 中转站）

踩过的坑，都别重犯：

- **提示词里绝对不能写「透明背景」**——只要出现这几个字，中转站立即返回 `generation_failed`
- **不要传 `background: "transparent"`**，同样稳定 502。模型默认输出就带 alpha（背景七成是全透明）
- **参考图压到 1K**（约 100KB）。3.4MB 的原图会被判失败
- **走 `async: true` + 轮询**。同步请求要跑 30~60 秒，连接挂不住会报「没有产出图片」
- 500 / `generation_failed` 是偶发的，给三次机会再下结论，别当成参数问题去乱改
- 提示词结构：结构锁定 → 逐件清单 → 画风 → 画面约束；负面约束（不要霓虹描边、不要发光边缘）放最后

### 3. 按格子切分：`tools/blender/split-grid.py`（当前主路径）

**图集本身就是 4×2 的固定网格，坐标是已知的，直接按格子裁就行。**

只做三件事：按格子裁 → 抠背景 → 描边。

- 生图的形状和模型本来就有几个像素的差异，这很正常，不需要精确到像素；
  按白膜包围盒去缩放对齐反而会把画大的部分（云朵边、蓬松尾巴）切掉
- 只做**平移**修正：把「接地中心」对到白膜接地中心（坐标要减格子原点再乘 720/960）。
  平移用 `np.roll` + 清边界，不缩放
- 去背：先看生图给没给 alpha；没给就从格子边缘按底色扩散（tol 0.28）。
  **背景带渐变时扩散会失败**（前景覆盖率接近满格），要兜底成「亮度够高就是背景」
- 只保留最大连通块：生图常在格子边留一条浅色条纹，色差判据吃不掉，按连通块一刀干净
- 透明区的 RGB 要用邻近色填满（alpha 保持 0），否则缩小到房间里时会渗黑

### 3b. 旧版：`tools/blender/split-atlas.py`（包围盒配准，已停用）

**这条路试过，用户否决了**，留在这里是为了不再走第二遍。

思路是几何由我们出、纹理由 AI 出（投影 UV + Emission 直出）。
否决原因：细腿、窄面投影面积太小，UV 会采到轮廓外，渲染出一条条黑柱；
而且本质上是「把一张等角画糊到几何上」，模型一转纹理就废，跟真 3D 不是一回事。

如果以后还要碰这条线，先看下面「UV 贴图试验」的结论。

- 算 UV（不用 `bpy.ops.uv.project_from_view`，headless 下 poll 不过；直接按相机空间做线性换算）
- 白膜包围盒 → AI 包围盒的**内缩 16%** 区域：内缩是为了让几何边缘永远落在 AI 家具内部，
  不沾到轮廓外那圈半透明背景色
- 材质用 **Emission** 直出贴图颜色，避免被光照二次洗
- 贴图节点 `extension = "EXTEND"`，UV 轻微越界时取边缘像素而不是变黑
- 先用 `modifier_apply` 把倒角应用掉再算 UV，否则倒角新生成的面拿不到合法 UV
- 输出图心 = 占地中心，**不需要任何配准**，几何精确，占地图严丝合缝

### 4. 投影贴图：`tools/blender/retexture-atlas.py`（试验后否决）

- 生图会把家具挪动几个百分点，**按固定格子硬切会切掉一角**。
  用白膜的包围盒中心当基准做配准，把每件对齐到「图片中心 = 占地中心」
- 生图还会把家具放大 30~60%，**白膜剪影套不住**，所以不用剪影当 mask；
  改用**从格子边缘 flood fill 掉背景**——家具内部的奶油白不连通边缘，不会被误伤
- 每格只取**面积最大的连通块**：家具常溢出到隔壁格子，按格子切会把邻居的一角带进来
- 切完做边缘去白边：半透明像素的 RGB 换成最近的实心邻居，否则深色底上会描一圈灰

### 几何与 .blend

- **权威源是 `tools/blender/atlas_models.py`**：每个 `f_*` 函数就是一件家具，
  尺寸是参数，加零件就是加一行。代码即模型，能 diff、能版本管理
- `tools/blender/models/study-town-furniture.blend` 是**快照**，只为了在 Blender GUI 里看几何，
  改完记得回写 `atlas_models.py`，否则下次重渲会把 GUI 里的手改覆盖掉
- 重新生成：`Blender --background --python tools/blender/build-atlas.py -- <out.png> 240 960 --blend <out.blend>`

### UV 贴图试验（真 3D 路线，2026-11-19 试验后暂停）

验证过、结论明确，以后再捡起来不用重新试：

- **生图模型看得懂 UV 布局图**：给 8 个灰阶色块（灰阶 = 受光程度）+ 位置说明，
  GPT-Image 能精确地在每块里画出对应明暗的同色系材质，边界不越界，画的是平铺材质而不是插画
- 坑：**标识色必须中性灰阶**。用橙/玫红/暗紫做过一轮，结果朝前的面被染成粉色、底面偏紫
- 坑：**每个面要取「块中心的同一块矩形」**。按圆盘摊开会让相邻面采到贴图不同位置，桌面上出现三角形拼贴
- 停在这里的原因：几何太简陋，贴图再好也像低模；用户判断投入产出不划算
- 相关脚本：`uv-layout.py`（出布局图）、`gen-texture.mjs`（按布局图生贴图）、`apply-texture.py`（贴回渲染四朝向）

### 已知遗留

- 细长零件（桌腿、椅腿）的投影面积太小，UV 偶尔采到轮廓外，渲染出黑色竖条。
  试过「细零件统一糊一个色」，但 `min(dimensions)` 判据会把书架的薄板一起误判，已回退
- 下一步可以考虑整体转 three.js 实时渲染：几何已经是真 3D 模型，
  导出 glTF 后天然支持四向旋转和正确遮挡，不再有「图心对齐」这类问题

### 旧的 Kenney 管线（已停用，仅留档）

`tools/render-iso.mjs` + `tools/stylize-iso.mjs` 是上一版做法（Kenney glTF → 单件渲染 → 本地 i2i）。
停用原因：几何单位不是米、比例对不上、i2i denoise 一高就改轮廓改出缺角。相关脚本保留但不要再用。

## 题目

- 题目全部由生成器现场产出，不是固定题库
- 每个生成器必须返回完整 `Question`：`html` / `inputType` / `answer` / `explain` / `unitId` / `tag`
- 选择题必须**恰好一个正确答案**且选项不重复
- 改完题库跑 `npm run test:gen`，每个生成器 500 轮，必须全绿
- 想让某个生成器多出题，把它包成 `{ gen, weight }`：权重几就占几张签，
  普通生成器只占一张，所以一轮里最多出现一次。见 `src/content/index.ts` 的 `dealTickets`
- `random` 混合模式里权重同样生效，这是有意的，不要在 random 分支把权重抹平

## 代码风格

- 全部注释、文案用中文
- 严格模式开了 `noUnusedLocals` / `noUnusedParameters`，不留未使用变量
- 临时模拟、未实现的地方必须写 `TODO` 注释
- 场景各自带一个 CSS 文件，类名加场景前缀（`town-` / `quiz-` / `shop-` / `wardrobe-` / `pet-` / `room-`），避免互相污染
- 复用 `src/styles.css` 里的设计变量和通用类，不要另起一套配色

## 路径与 base

- 站点是**子目录部署**（GitHub Pages 项目页），`vite.config.ts` 的 `base` 来自 `VITE_BASE`，默认 `/study-town-pub/`
- 代码里取静态资源一律用 `import.meta.env.BASE_URL` 拼，不要写死 `/assets/...`
- `index.html` 里的图标与 manifest 用**相对路径**，子目录部署才不会指到根域 404
- `public/manifest.webmanifest` 里一律用相对路径

## 美术

- 平面素材（地图 / 服装 / 宠物 / UI / 商品缩略图）由 mbai-platform 生成（局域网 `192.168.50.8:8000`），管线见 `docs/art.md`
- 房间家具、地面摆件、墙面件走 Blender 白膜 + GPT-Image 图集，见上面的「等角素材」
- 地板、后墙、护墙板、墙纸纹理由引擎 SVG 现画，不是图片
- 原始 PNG 放 `assets-src/`，**已 gitignore**；压缩后的 WebP 才进 `public/assets/`
- 每张平面图的 prompt / seed / 尺寸记进 `assets-manifest.json`，家具与挂画另有 `paintings-manifest.json`，保证可原样重生成
- 商品图放 `public/assets/item/`，等角图放 `public/assets/iso/`；`icon` / `color` 只在图片加载失败时兜底

## 站点图标

- 源图是 `assets-src/icon.png`（mbai-platform 生成，prompt / seed / jobId 见
  `assets-manifest.json` 的 `app/icon`），和其余生图原始素材一样**已 gitignore**
- 改完跑 `node tools/render-icon.mjs`：借本机 Chrome 的 canvas 逐级减半降采样，产出
  `favicon.ico`（内含 16/32/48）、`apple-touch-icon.png`（180）、`icon-192.png`、`icon-512.png`
- **生图一定会自带圆角卡片白边**，进脚本前必须先抹平，否则缩到 16px 四角会留白点；
  具体两步（最近邻铺底 + 大半径模糊覆盖、主体裁切放大）记在 manifest 的 `note` 里
- **圆角在渲染时施加，不要画进源图**：`RADIUS_RATIO = 0.22` 是相对边长的比例，必须在
  最终尺寸的画布上用 `clip()` 裁，缩完再裁边缘的抗锯齿才干净（hexdump 过：四角 alpha = 0）
- `apple-touch-icon.png` **故意不切圆角**：iOS 对透明像素渲染成黑色，再叠一层系统圆角会变双层，
  所以这档保持满铺不透明；`tools/render-icon.mjs` 里 PNG_TARGETS 的 `round: false` 就是这个意思
- **标签页里实际只有 16×16**：主体要占画面七成以上；画面里已经有草地和树这类大片绿色时，
  红顶是唯一的高对比色，不要再往上叠元素
- 安卓主屏靠 `public/manifest.webmanifest`，里面一律用相对路径，不写死部署子目录名
- 这是子目录站点，`index.html` 必须显式声明图标，否则浏览器会一路往上找根域的图标

## 语音

- 鼓励语音用 mbai-platform 的 `audio.tts / cosyvoice2-instruct` 生成，必须带情绪指令
- 音色在 `narrator_f` / `narrator_m` / `hero` / `heroine` 之间轮换，避免一直是同一个声音
- 台词、情绪、语速、音色都写在 `tools/prompts/voice.json`；改完跑 `node tools/gen-voice.mjs` 重新生成
- 产物是 `public/audio/*.mp3`（单声道 64k），溯源信息在 `tools/voice-manifest.json`
- 分组固定四档：`praise-low-*`（普通答对）/ `mid-*`（连对 3+）/ `high-*`（连对 5+）/ `top-*`（满星）

## 成绩推送（可选）

只在答题结算时推送，购买不推。全部在 `src/game/push.ts`，**只有飞书直连一条通道**：

- webhook 由玩家在「设置」面板里自己填，存 `localStorage['studyTown.push.v1']`
- **不要**把 webhook 写进代码、配置文件或构建变量——产物是公开的，写进去就等于公开凭据
- 地址要校验必须是飞书 / Lark 域名（`saveWebhook()` 里做），避免误填
- 没配置时静默跳过，绝不影响游戏
- 对外签名 `pushQuizResult(result, cellName, coinsNow)` 不要改，`Quiz.tsx` 直接依赖它

## 部署

- 推 `main` 自动跑 `.github/workflows/deploy.yml` → GitHub Pages
- `base` 由 workflow 里的 `actions/configure-pages` 输出 `base_path` 注入 `VITE_BASE`
- 不要提交 `dist/`、`node_modules/`、`assets-src/`

## 其他

- `.DS_Store`、`assets-src/` 不入库
