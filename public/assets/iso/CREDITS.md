# 等角房间素材来源

本目录的 WebP 全部由本仓库的工具链产出，不含第三方模型、贴图或图库素材。

## 管线

**几何和画风分开做**：几何按米建模，画风交给生图模型，最后按固定网格切分。

1. `tools/blender/atlas_models.py` —— 每件家具一个 `f_*` 函数，全部尺寸按米下料
2. `tools/blender/build-atlas.py` —— 正交相机（方位角 315°、俯角 30°，屏幕斜率 0.5）
   每件单独渲一格、拼成 4 列 × 2 行的白膜图集，相机对准占地中心
3. `tools/gen-atlas.mjs` —— 白膜图集交给 GPT-Image-2.6 重绘成绘本画风
4. `tools/blender/split-grid.py` —— 按固定网格裁切 → 抠底 → 描边 → 本目录

白膜里刻意摆了书、茶杯、玩偶这些小物件：「空桌子」交给生图模型，它也会还你一张空桌子。

## 墙面件

窗 / 门 / 挂画 / 壁灯是另一条管线（要烘焙成后墙的等角平行四边形）：

1. `tools/render-wall-art.mjs` —— 从 `wallItems.tsx` 的矢量渲出正视参考图 + 剪切矩阵
2. `tools/gen-wall-gpt.mjs` —— 图生图细化
3. `tools/composite-wall.mjs` —— 抠白底 → 贴合矢量轮廓 → 等角剪切烘焙 → 本目录

## 地板与墙面

不是图片。`src/game/iso/FloorArt.tsx` / `WallArt.tsx` 用 SVG 现画，
配色与纹样由 `src/game/items.ts` 里的 `FloorStyle` / `WallStyle` 参数决定。

## `public/assets/iso-test/`

那是早期验证等角引擎时用 Kenney Furniture Kit（CC0 1.0）渲的测试图，
仅用于对照，运行时不再引用，可整目录删除。
