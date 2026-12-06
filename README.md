# 知识小镇

给小学生玩的养成系小镇棋盘游戏，题库是小学四年级上册数学。

![小镇全景](./docs/screenshots/town.webp)

掷骰子走格子 → 答数学题赚金币 → 商店买衣服 / 宠物用品 / 家具 / 地板墙纸 → 在试衣间和等角房间里看到自己的积累。

错题可以进错题本重练；家长还能用一份静态 JSON 配限时活动，首页顶部直接出现活动横幅。

- 在线试玩：<https://mousebomb.github.io/study-town-pub/>
- 美术与生图管线：[`docs/art.md`](./docs/art.md)
- 许可：[AGPL-3.0](./LICENSE)

## 界面一览

| 答题 | 结算 |
| --- | --- |
| ![答题](./docs/screenshots/quiz.webp) | ![结算](./docs/screenshots/result.webp) |

| 商店 | 试衣间 |
| --- | --- |
| ![商店](./docs/screenshots/shop.webp) | ![试衣间](./docs/screenshots/wardrobe.webp) |

| 宠物屋 | 我的房间 |
| --- | --- |
| ![宠物屋](./docs/screenshots/pet.webp) | ![我的房间](./docs/screenshots/room.webp) |

<p align="center">
  <img src="./docs/screenshots/mistakes.webp" alt="错题本" width="49%">
</p>

## 技术栈

```
TypeScript + Vite + React 19
```

除此之外没有任何运行时依赖。不用路由库、状态库、UI 库、动画库。

## 本地开发

```bash
npm install
npm run dev          # http://localhost:5173/study-town-pub/
npm run build        # 产物在 dist/
npm run preview      # 按构建产物预览，路径与线上一致
npm run typecheck    # 类型检查
npm run test:gen     # 题库生成器批量校验（默认每个生成器 500 轮）
npm run test:iso     # 等角引擎的投影 / 反投影 / 占地图校验
```

## 目录结构

```
src/
├── game/            通用引擎：棋盘、经济、存档、宠物、房间、限时活动
│   ├── types.ts       所有核心类型
│   ├── save.ts        localStorage 存档 + 导出导入 + 老存档迁移
│   ├── state.tsx      useReducer + Context + 防抖存档
│   ├── board.ts       20 格棋盘
│   ├── economy.ts     全部金币数值
│   ├── items.ts       商品目录（服装 / 宠物用品 / 食物 / 家具 / 材质）
│   ├── pet.ts         宠物状态衰减与效果
│   ├── room.ts        房间占格、碰撞、墙面挂点规则
│   ├── event.ts       限时活动配置（读 public/config/event.json，可选）
│   ├── iso/           通用等角地图引擎（投影、排序、地板、墙面、家具层）
│   ├── audio.ts       鼓励语音
│   └── push.ts        答题结算推送（可选）
├── content/         四年级题库（明年换五年级时整体替换这一层）
│   ├── types.ts       ContentPack / Unit / Generator / WeightedGen 接口
│   ├── index.ts       内容包汇总 + 抽题（支持生成器权重）
│   └── grade4a/       5 个单元，共 33 个生成器（u4 里有一个加权）
├── components/      Icon / ItemThumb / Toast
└── scenes/          Town / Quiz / Shop / Wardrobe / Pet / Room / Mistakes
```

**引擎不认识任何具体题目**，只认 `src/content/types.ts` 里的接口。换掉内容层，引擎原样复用。

## 关键约定

- 所有金币数值集中在 `src/game/economy.ts`，不散落到场景里
- 商品定义在 `src/game/items.ts`，存档只存物品 id，不存物品详情
- 家具、墙面件、地板墙纸都是商品：家具进 `room.layout`，材质进 `room.floor` / `room.wallpaper`
- 存档键 `studyTown.save.v1`，写盘有 500ms 防抖；改结构时必须同步 `save.ts` 的 `sanitize()`
- 题目全部由生成器现场产出，不是固定题库；想让某个生成器多出题，把它包成 `{ gen, weight }`
- 场景各自带一个 CSS 文件，类名加场景前缀，避免互相污染
- 房间是等角（2:1）房间：一格 = 0.6 米，地面和墙纸按样式参数现画 SVG，换配色不需要出素材

## 等角房间

`src/game/iso/` 是通用等角引擎，不认识任何具体家具，房间只是它的第一个使用者。

- 所有比例取自 `config.ts`：格子 64 逻辑像素、斜率 0.5、一格 0.6 米、层高 2.7 米
- 家具在 `items.ts` 里用 `iso: { image, w, d, layer, scale }` 描述占地与图层
- 墙面件不占地面格，用 `wall: 'back' | 'side'` 加沿墙坐标，判定在 `room.ts` 的 `canPlaceOnWall`
- 遮挡靠 DOM 顺序，深度键是占地矩形的前缘；地板 / 墙面是引擎现画，家具是 WebP 图

`npm run test:iso` 覆盖投影、反投影、占地图与镜像规则。

## 题库

每个生成器返回完整的 `Question`（`html` / `inputType` / `answer` / `explain` / `unitId` / `tag`）。选择题必须恰好一个正确答案且选项不重复。

```bash
npm run test:gen     # 每个生成器 500 轮，字段完整 / 答案非空 / 选择题唯一解
```

生成器可以加权：`{ gen: g4SwapDist, weight: 3 }` 表示它在抽签池里占 3 张签，
一轮里可能多出几道；普通生成器只占 1 张，最多出现一次。`random` 混合模式里权重同样生效。

## 限时活动（可选）

在 `public/config/event.json` 写一段配置，首页顶部就会出现活动横幅，点一下直接进固定关卡：

```json
{
  "active": true,
  "title": "运算律特训",
  "desc": "仅限本周 · 1.5 倍奖励",
  "unitId": "u4",
  "count": 6,
  "bonus": 1.5,
  "until": "2026-12-13"
}
```

文件缺失、格式不对、过了 `until` 日期，都当没有活动处理，不影响游戏。这份文件随构建发布，
改完重新构建即可，不需要动代码。仓库默认不带这份配置。

## 成绩推送（可选）

答题结算时可以推一条纯文本消息到飞书群，购买不推。

在游戏里打开 **设置 → 成绩推送**，填入飞书群机器人的 webhook 保存即可。地址存在当前浏览器的 `localStorage`（`studyTown.push.v1`），**不会上传到任何服务器**；清空输入框即关闭。换设备或换浏览器需要重新填。

> 飞书机器人地址本身就是一把钥匙，别把填了地址的设备借给别人，也别把构建产物连同地址一起发布。

推送内容长这样：

```
【知识小镇 · 练习】大数城堡 通关！
结果：答对 6/6，三星 ⭐⭐⭐
获得：金币 +45（当前 320）
错题：无
```

标题固定带「练习」两个字的，方便飞书机器人的自定义关键词校验通过。

## 美术

角色、地图、宠物、UI 由 [mbai-platform](https://github.com/mousebomb/mbai-platform)（局域网 `192.168.50.8:8000`）生成，管线与 prompt 见 [docs/art.md](./docs/art.md)。

- 角色：整身立绘（校服 + 换装，含国风典藏套装），`public/assets/outfit/*.webp`
- 商品缩略图：`public/assets/item/*.webp`，商店与房间共用
- 地图：建筑、地面、点缀、中央小镇全景，`public/assets/map/*.webp`
- 宠物：猫 / 狗，`public/assets/pet/*.webp`
- UI：金币、星星、骰子、宝箱、锁，`public/assets/ui/*.webp`
- 房间家具：`public/assets/iso/*.webp`，另一条管线——Blender 按米建白膜 →
  GPT-Image 图生图（4×2 图集一次出 8 件）→ 按格子切分、抠底、描边，
  几何源在 `tools/blender/atlas_models.py`，来源说明见 `public/assets/iso/CREDITS.md`
- 地板和墙纸不是图片，引擎按样式参数现画 SVG

原始 PNG 在 `assets-src/`（已 gitignore），每张图的 prompt / seed / jobId 记在 `assets-manifest.json`，可原样重生成。没有搭 mbai-platform 也能玩，只是跑不了 `npm run gen`。

## 语音

鼓励语音由 `tools/gen-voice.mjs` 调 mbai-platform 的 `cosyvoice2-instruct` 生成（带情绪指令，音色在男女声之间轮换）。

```bash
node tools/gen-voice.mjs --list          # 看清单
node tools/gen-voice.mjs                 # 全部重新生成
node tools/gen-voice.mjs --tier high     # 只重生成某一档
```

台词与情绪写在 `tools/prompts/voice.json`，产物已入库（`public/audio/*.mp3`），不重新生成也能直接用。

## 部署

推到 `main` 后 GitHub Actions（`.github/workflows/deploy.yml`）自动构建并发布到 GitHub Pages。

首次启用：仓库 **Settings → Pages → Source** 选 **GitHub Actions**。

`vite.config.ts` 的 `base` 默认是 `/study-town-pub/`，CI 里由 Pages 的 `base_path` 注入 `VITE_BASE` 覆盖，所以改仓库名不用改代码。部署到自己的域名或子目录时，构建前设对应的 `VITE_BASE` 即可。

## 许可

[AGPL-3.0](./LICENSE)。可以自由使用、修改、分发；如果你把它改造成网络服务提供给他人使用，需要公开改动后的源码。
