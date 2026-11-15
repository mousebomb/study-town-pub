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
- `src/content/` 是四年级专属内容，换学年时整体替换这一层
- 换内容层时引擎代码一行不改，这样才不需要运行期版本切换

## 数值与数据

- 所有金币数值集中在 `src/game/economy.ts`。不要在场景里写魔法数字
- 商品定义在 `src/game/items.ts`；存档只存物品 id，不存物品详情
- 棋盘 20 格定义在 `src/game/board.ts`
- 存档键 `studyTown.save.v1`，结构见 `src/game/types.ts` 的 `SaveData`
- 改存档结构时必须同步 `src/game/save.ts` 的 `sanitize()`，保证老存档能吃下

## 题目

- 题目全部由生成器现场产出，不是固定题库
- 每个生成器必须返回完整 `Question`：`html` / `inputType` / `answer` / `explain` / `unitId` / `tag`
- 选择题必须**恰好一个正确答案**且选项不重复
- 改完题库跑 `npm run test:gen`，每个生成器 500 轮，必须全绿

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

- 素材由 mbai-platform 生成（局域网 `192.168.50.8:8000`），管线见 `docs/art.md`
- 原始 PNG 放 `assets-src/`，**已 gitignore**；压缩后的 WebP 才进 `public/assets/`
- 每张图的 prompt / seed / 尺寸记进 `assets-manifest.json`，保证可原样重生成
- 当前部分图形还是占位（CSS / emoji / 内联 SVG），替换时认 `TODO` 注释

## 站点图标

- 源图是 `assets-src/icon.png`（mbai-platform 生成，prompt / seed / jobId 见
  `assets-manifest.json` 的 `app/icon`），和其余生图原始素材一样**已 gitignore**
- 改完跑 `node tools/render-icon.mjs`：借本机 Chrome 的 canvas 逐级减半降采样，产出
  `favicon.ico`（内含 16/32/48）、`apple-touch-icon.png`（180）、`icon-192.png`、`icon-512.png`
- **生图一定会自带圆角卡片白边**，进脚本前必须先抹平，否则缩到 16px 四角会留白点；
  具体两步（最近邻铺底 + 大半径模糊覆盖、主体裁切放大）记在 manifest 的 `note` 里
- **圆角在渲染时施加，不要画进源图**：`RADIUS_RATIO = 0.22` 是相对边长的比例，必须在
  最终尺寸的画布上用 `clip()` 裁，缩完再裁边缘的抗锯齿才干净
- `apple-touch-icon.png` **故意不切圆角**：iOS 对透明像素渲染成黑色，再叠一层系统圆角会变双层，
  所以这档保持满铺不透明；`tools/render-icon.mjs` 里 PNG_TARGETS 的 `round: false` 就是这个意思
- **标签页里实际只有 16×16**：主体要占画面七成以上

## 语音

- 鼓励语音用 mbai-platform 的 `audio.tts / cosyvoice2-instruct` 生成，必须带情绪指令
- 音色在 `narrator_f` / `narrator_m` / `hero` / `heroine` 之间轮换，避免一直是同一个声音
- 台词、情绪、语速、音色都写在 `tools/prompts/voice.json`；改完跑 `node tools/gen-voice.mjs` 重新生成
- 产物是 `public/audio/*.mp3`（单声道 64k），溯源信息在 `tools/voice-manifest.json`
- 分组固定四档：`praise-low-*`（普通答对）/ `mid-*`（连对 3+）/ `high-*`（连对 5+）/ `top-*`（满星）

## 成绩推送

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
