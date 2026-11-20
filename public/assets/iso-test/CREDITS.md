# 等角测试素材来源

这些 WebP 由 `tools/render-iso.mjs` 从 Kenney Furniture Kit 的 GLTF 模型离线渲染而来，
仅用于验证等角地图引擎的结构与交互，**不是最终美术素材**（低多边形风格与项目绘本风不搭）。

- 原始素材：Kenney Furniture Kit
- 来源：https://www.kenney.nl/assets/furniture-kit
- 授权：CC0 1.0 Universal（见 LICENSE-kenney.txt），可商用、可修改、无需署名
- 渲染参数：正交相机，方位角 225°、俯角 30°（屏幕斜率 0.5，标准 2:1 等角）
- 渲染产物的图心 = 模型底面中心，引擎按 `translate(-50%, -50%)` 定位
- 原始尺寸 300 px / 世界单位（1 世界单位 ≈ 1.5 格），显示时统一缩放

测试完成后可整目录删除。
