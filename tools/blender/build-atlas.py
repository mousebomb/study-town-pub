"""等角家具白膜图集渲染。

  Blender --background --python tools/blender/build-atlas.py -- <out.png> [px每米] [每格像素] [--blend <out.blend>]

几何全部来自 atlas_models.py（代码即模型）。这里只负责：
按米建模 → 每件单独渲一格（相机对准占地中心）→ 拼成 4×2 图集。

渲染约定（引擎侧依赖，改之前先看 src/game/iso/config.ts）：
- Z-up，占地中心在原点
- 正交相机，方位角 315°、俯角 30° → 屏幕斜率 0.5，标准 2:1 等角
- **所有家具共用同一尺度**（cell / px_per_m 米见方）。按各自包围盒自适应会让床和椅子一样大
- 背景透明
- 白模带 shade 灰度分组：书、摆件这类内部小物件调深，否则书架在外面看是一整块白板
"""
import sys
import math
import json
import os
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np
from mathutils import Matrix, Vector

from atlas_models import FURNITURE  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
out_png = argv[0]
px_per_m = float(argv[1]) if len(argv) > 1 else 240
cell = int(argv[2]) if len(argv) > 2 else 960
# 2026-11-20：格子允许「竖向加高」。相机对准 z=0 地面点，家具全向上长，
# 2m+ 的高件（塔楼、书柜顶饰）在方形 4m 格里会顶到格子边缘被裁——
# 生图模型看到被裁的白膜会自己扭视角补全，正交感就毁了。
# 横向格宽保持 4m（引擎 SPRITE_SCALE 的比例基准），只把竖向预算加高。
cell_h = int(argv[3]) if len(argv) > 3 else cell
blend_out = argv[argv.index("--blend") + 1] if "--blend" in argv else None

AZ_DEG = float(os.environ.get("ISO_AZ", "315"))
EL = math.radians(30)
AZ = math.radians(AZ_DEG)
CAM_DIR = Vector((
    math.cos(EL) * math.cos(AZ),
    math.cos(EL) * math.sin(AZ),
    math.sin(EL),
))

COLS = int(os.environ.get("ATLAS_COLS", "4"))
ROWS = math.ceil(len(FURNITURE) / COLS)


def build_camera(target=Vector((0, 0, 0))):
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    # 显式按「竖向」取 ortho_scale：方格下与 AUTO 等价，竖长格下 ortho_scale = 竖向米数，
    # 横向由宽高比自动铺满（960×1280 → 竖 5.33m、横 4m）。不显式设的话 AUTO 会拟合更大边，
    # 方格没问题、竖长格语义就说不清了
    cam_data.sensor_fit = "VERTICAL"
    cam = bpy.data.objects.new("cam", cam_data)
    cam.location = target + CAM_DIR * 30
    z_axis = CAM_DIR.normalized()
    x_axis = Vector((0, 0, 1)).cross(z_axis).normalized()
    y_axis = z_axis.cross(x_axis).normalized()
    cam.matrix_world = Matrix.Translation(cam.location) @ Matrix((x_axis, y_axis, z_axis)).transposed().to_4x4()
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    return cam


def setup_scene():
    scene = bpy.context.scene
    scene.render.resolution_x = cell
    scene.render.resolution_y = cell_h
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("W")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    scene.world = world

    sun = bpy.data.lights.new("key", type="SUN")
    sun.energy = 0.7
    sun.angle = math.radians(50)
    sun_obj = bpy.data.objects.new("key", sun)
    sun_obj.location = (2, 4, 7)
    sun_obj.rotation_euler = (math.radians(38), 0, math.radians(-135))
    bpy.context.collection.objects.link(sun_obj)


def apply_clay(meshes):
    """白模不是纯白：按 shade 分几档灰度，书和摆件稍深，AI 才分得清层次"""
    cache = {}

    def clay_for(shade):
        key = round(shade, 2)
        if key in cache:
            return cache[key]
        m = bpy.data.materials.new(f"clay{key}")
        m.use_nodes = True
        b = m.node_tree.nodes.get("Principled BSDF")
        v = 0.84 * key
        b.inputs["Base Color"].default_value = (v, v, v, 1)
        b.inputs["Roughness"].default_value = 0.92
        if "Specular IOR Level" in b.inputs:
            b.inputs["Specular IOR Level"].default_value = 0.06
        cache[key] = m
        return m

    for o in meshes:
        o.data.materials.clear()
        o.data.materials.append(clay_for(float(o.get("shade", 1.0))))


def render_cell(build):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build()
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]

    cam = build_camera()
    # ortho_scale 语义 = 竖向米数（sensor_fit=VERTICAL），方格时与旧行为完全一致
    cam.data.ortho_scale = cell_h / px_per_m
    setup_scene()
    apply_clay(meshes)
    return cam


tmp = tempfile.mkdtemp(prefix="atlas-cell-")
paths = []
for name, build, _vw, _vd in FURNITURE:
    render_cell(build)
    p = os.path.join(tmp, name + ".png")
    bpy.context.scene.render.filepath = p
    bpy.ops.render.render(write_still=True)
    paths.append(p)

# ---------------------------------------------------------------- 拼图
# numpy 行 0 = Blender 像素底行；图集行 0 画在画布顶部，与 split-grid 的取格约定一致

canvas = np.zeros((cell_h * ROWS, cell * COLS, 4), dtype=np.float32)
for i, p in enumerate(paths):
    img = bpy.data.images.load(p)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(img.size[1], img.size[0], 4)
    col = i % COLS
    row = i // COLS
    y0 = (ROWS - 1 - row) * cell_h
    canvas[y0:y0 + cell_h, col * cell:(col + 1) * cell] = px
    bpy.data.images.remove(img)

out = bpy.data.images.new("atlas", cell * COLS, cell_h * ROWS, alpha=True)
out.pixels = canvas.ravel()
out.filepath_raw = out_png
out.file_format = "PNG"
os.makedirs(os.path.dirname(out_png), exist_ok=True)
out.save()

# ---------------------------------------------------------------- 顺手存一份 .blend
# 迭代时开 GUI 看几何用；权威源仍然是 atlas_models.py
if blend_out:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # 把所有家具按 4×2 摆开，方便在视口里一眼看全
    step = 2.6
    for idx, (name, build, _vw, _vd) in enumerate(FURNITURE):
        before = set(bpy.data.objects)
        build()
        cx = (idx % COLS) * step
        cy = (idx // COLS) * step
        for o in set(bpy.data.objects) - before:
            o.location.x += cx
            o.location.y += cy
    build_camera()
    bpy.context.scene.camera.data.ortho_scale = 26
    os.makedirs(os.path.dirname(blend_out), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=blend_out)

cells = []
for i, (name, _b, vw, vd) in enumerate(FURNITURE):
    cells.append({
        "id": name,
        "col": i % COLS,
        "row": i // COLS,
        "x": (i % COLS) * cell,
        "y": (i // COLS) * cell,
        "size": cell,
        "sizeH": cell_h,
        "vw": vw,
        "vd": vd,
    })

print("ATLAS_META " + json.dumps({
    "width": cell * COLS,
    "height": cell_h * ROWS,
    "cell": cell,
    "cellH": cell_h,
    "pxPerMeter": px_per_m,
    "cells": cells,
}))
print("ATLAS_DONE")
