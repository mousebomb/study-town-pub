"""导出 UV 布局图，交给生图模型当「填色说明书」。

  Blender --background --python tools/blender/uv-layout.py -- <家具id> <输出目录> [尺寸]

这是「真 3D」路线的前置：**先验证生图模型能不能看懂 UV 布局**。
标准 UV 贴图流程，不是投影：

  1. 主体按**面朝向**分组（上 / 下 / 左 / 右 / 前 / 后），小物件按材质分组
  2. 每组在贴图里占一块矩形，组内所有面按小圆盘采样该矩形
  3. 布局图每块涂标识色，导出
  4. 生图模型照着布局图画贴图
  5. 贴回模型，四个朝向都成立

为什么按朝向分而不是按材质：
  手绘贴图里的「亮灰暗」本质就是结构光——顶面亮、朝左面次之、朝右面暗。
  把朝向拆开，贴图才能把明暗画进去。
  全塞进一块平铺纹理，渲染出来就只是一层墙纸，没有体积。
"""
import sys
import os
import json

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np

# 面内 UV 取块中心这块矩形，所有面共用，保证贴图均匀不拼接
CORNERS = [(0.28, 0.28), (0.72, 0.28), (0.72, 0.72), (0.28, 0.72)]

from atlas_models import FURNITURE  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
target = argv[0]
out_dir = argv[1]
size = int(argv[2]) if len(argv) > 2 else 1024

# 标识色必须中性：鲜艳的标记色会被生图模型当成目标颜色带进结果里
# （试过用橙/玫红/暗紫，结果朝前的面被染成粉色、底面偏紫）。
# 这里全部用**灰阶**——灰度本身就是「该面受多少光」的指令，
# 颜色统一由提示词给，两件事不再打架。
GROUP_COLORS = {
    "up": (0.95, 0.95, 0.95),     # 最亮：顶面
    "down": (0.14, 0.14, 0.14),   # 最暗：底面
    "left": (0.72, 0.72, 0.72),   # 受光面，中亮
    "right": (0.40, 0.40, 0.40),  # 背光面，偏暗
    "front": (0.55, 0.55, 0.55),  # 中暗
    "back": (0.26, 0.26, 0.26),   # 暗
    "paper": (0.88, 0.88, 0.88),  # 纸品：亮
    "green": (0.66, 0.66, 0.66),  # 植物：中
}
GROUP_NAMES = {
    "up": "顶面（朝上，最亮）",
    "down": "底面（朝下，最暗）",
    "left": "朝左的面（受光面，中亮）",
    "right": "朝右的面（背光面，偏暗）",
    "front": "朝前的面（中暗）",
    "back": "朝后的面（暗）",
    "paper": "纸品与陶瓷（书本、笔筒、茶杯）",
    "green": "植物（叶片）",
}
MAT_GROUP = {"paper", "green", "fabric"}

exported = {}


def entry_of(name):
    e = next((f for f in FURNITURE if f[0] == name), None)
    if e is None:
        raise SystemExit(f"没有这件家具：{name}")
    return e


def apply_mods(objs):
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            try:
                bpy.ops.object.modifier_apply(modifier=m.name)
            except RuntimeError:
                pass


def group_of(obj, poly):
    mat = obj.get("mat", "body")
    if mat in MAT_GROUP:
        return mat
    n = (obj.matrix_world.to_3x3() @ poly.normal).normalized()
    ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
    if az >= ax and az >= ay:
        return "up" if n.z > 0 else "down"
    if ax >= ay:
        return "left" if n.x > 0 else "right"
    return "back" if n.y > 0 else "front"


def build(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    entry_of(name)[1]()
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    apply_mods(meshes)
    return meshes


def assign_uv(meshes):
    """按朝向/材质给每个面分配 UV 块，返回 (layout, 用到的组)"""
    groups = {}
    for o in meshes:
        for poly in o.data.polygons:
            groups.setdefault(group_of(o, poly), []).append((o, poly))

    cols, rows = 4, 2
    keys = [k for k in GROUP_COLORS if k in groups]
    keys = keys[: cols * rows]
    if not keys:
        return {}, []

    cell_w, cell_h = 1.0 / cols, 1.0 / rows
    layout = {}
    for idx, key in enumerate(keys):
        r, c = divmod(idx, cols)
        layout[key] = (c * cell_w, 1.0 - (r + 1) * cell_h, cell_w, cell_h)

    for o in meshes:
        me = o.data
        if not me.uv_layers:
            me.uv_layers.new(name="UVMap")
        uv = me.uv_layers.active
        for poly in me.polygons:
            g = group_of(o, poly)
            if g not in layout:
                continue
            x0, y0, w, h = layout[g]
            # 同一个组里的每个面都取「块中心的同一块矩形」。
            # 早先按圆盘摊开，相邻面采到贴图的不同位置，桌面上就出现了三角形拼贴。
            for k, li in enumerate(poly.loop_indices):
                cx, cy = CORNERS[k % 4]
                uv.data[li].uv = (x0 + w * cx, y0 + h * cy)
    return layout, keys


def draw_layout(layout, keys, path):
    canvas = np.zeros((size, size, 4), dtype=np.float32)
    canvas[..., :3] = 0.16
    canvas[..., 3] = 1.0
    for key in keys:
        x0, y0, w, h = layout[key]
        c = GROUP_COLORS.get(key, (0.5, 0.5, 0.5))
        xa, xb = int(x0 * size) + 5, int((x0 + w) * size) - 5
        ya, yb = int(y0 * size) + 5, int((y0 + h) * size) - 5
        canvas[ya:yb, xa:xb, :3] = c
        canvas[ya:yb, xa:xa + 2, :3] = 1
        canvas[ya:yb, xb - 2:xb, :3] = 1
        canvas[ya:ya + 2, xa:xb, :3] = 1
        canvas[yb - 2:yb, xa:xb, :3] = 1
    img = bpy.data.images.new("uv_layout", size, size, alpha=True)
    img.pixels = canvas.ravel()
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


os.makedirs(out_dir, exist_ok=True)
meshes = build(target)
layout, keys = assign_uv(meshes)

png = os.path.join(out_dir, f"{target}_uv.png")
draw_layout(layout, keys, png)

blend = os.path.join(out_dir, f"{target}_uv.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend)

print("UV_META " + json.dumps({
    "id": target,
    "png": png,
    "size": size,
    "cols": 4,
    "rows": 2,
    "groups": [{"key": k, "desc": GROUP_NAMES.get(k, k), "slot": i} for i, k in enumerate(keys)],
}))
print("UV_DONE")
