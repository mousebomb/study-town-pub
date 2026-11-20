"""把 UV 贴图贴回模型，渲四个朝向验证「真 3D」是否成立。

  Blender --background --python tools/blender/apply-texture.py -- <家具id> <贴图png> <输出目录> [尺寸]

验证点：
  1. 贴图有没有落到正确的材质组上（木作 / 纸品 / 植物）
  2. 换四个方位角渲染，贴图是否依然成立——这是投影贴图做不到、
     也是「真 3D」唯一的意义所在
"""
import sys
import os
import math
import json

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np

# 面内 UV 取块中心这块矩形，所有面共用，保证贴图均匀不拼接
CORNERS = [(0.28, 0.28), (0.72, 0.28), (0.72, 0.72), (0.28, 0.72)]
from mathutils import Matrix, Vector

from atlas_models import FURNITURE  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
target, tex_png, out_dir = argv[0], argv[1], argv[2]
size = int(argv[3]) if len(argv) > 3 else 720

EL = math.radians(30)
# 四个等角朝向：卡片里玩家转一圈看到的四个面
AZIMUTHS = [315, 45, 135, 225]

GROUP_COLORS = {
    "body": (1.00, 0.45, 0.10),
    "paper": (0.95, 0.20, 0.55),
    "green": (0.20, 0.72, 0.30),
    "fabric": (0.55, 0.35, 0.95),
}
PAD = 0.08

entry = next((f for f in FURNITURE if f[0] == target), None)
if entry is None:
    raise SystemExit(f"没有这件家具：{target}")


def build_with_uv():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    entry[1]()
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]

    groups = {}
    for o in meshes:
        groups.setdefault(o.get("mat", "body"), []).append(o)

    keys = [k for k in GROUP_COLORS if k in groups] + [k for k in groups if k not in GROUP_COLORS]
    keys = list(dict.fromkeys(keys))
    cols, rows = 2, (len(keys) + 1) // 2
    cell = 1.0 / max(cols, rows)

    layout = {}
    for idx, key in enumerate(keys):
        r, c = divmod(idx, cols)
        layout[key] = (c * cell, 1.0 - (r + 1) * cell, cell)

    for key, objs in groups.items():
        x0, y0, w = layout[key]
        for o in objs:
            bpy.context.view_layer.objects.active = o
            for m in list(o.modifiers):
                try:
                    bpy.ops.object.modifier_apply(modifier=m.name)
                except RuntimeError:
                    pass
            me = o.data
            if not me.uv_layers:
                me.uv_layers.new(name="UVMap")
            uv = me.uv_layers.active
            # 每个面摊成一个圆盘采样：既要采到块里的纹理，又不能全压成一个点
            for poly in me.polygons:
                for k, li in enumerate(poly.loop_indices):
                    cx, cy = CORNERS[k % 4]
                    uv.data[li].uv = (x0 + w * cx, y0 + w * cy)
    return meshes


def look_at(cam, az_deg):
    az = math.radians(az_deg)
    cam_dir = Vector((math.cos(EL) * math.cos(az), math.cos(EL) * math.sin(az), math.sin(EL)))
    cam.location = cam_dir * 30
    z_axis = cam_dir.normalized()
    x_axis = Vector((0, 0, 1)).cross(z_axis).normalized()
    y_axis = z_axis.cross(x_axis).normalized()
    cam.matrix_world = Matrix.Translation(cam.location) @ Matrix((x_axis, y_axis, z_axis)).transposed().to_4x4()


meshes = build_with_uv()

tex = bpy.data.images.load(tex_png)
# 用 Emission 直出贴图颜色：明暗已经在贴图里按朝向画好了，
# 再叠一层渲染光照就会「双重打光」，顶面过曝、底面发灰。
mat = bpy.data.materials.new("painted")
mat.use_nodes = True
nt = mat.node_tree
nt.nodes.clear()
out_node = nt.nodes.new("ShaderNodeOutputMaterial")
emit = nt.nodes.new("ShaderNodeEmission")
t = nt.nodes.new("ShaderNodeTexImage")
t.image = tex
t.interpolation = "Linear"
t.extension = "EXTEND"
nt.links.new(t.outputs["Color"], emit.inputs["Color"])
nt.links.new(emit.outputs["Emission"], out_node.inputs["Surface"])
for o in meshes:
    o.data.materials.clear()
    o.data.materials.append(mat)

cam_data = bpy.data.cameras.new("cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 4.0
cam = bpy.data.objects.new("cam", cam_data)
bpy.context.collection.objects.link(cam)
bpy.context.scene.camera = cam

scene = bpy.context.scene
scene.render.resolution_x = size
scene.render.resolution_y = size
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.engine = "BLENDER_EEVEE_NEXT"
scene.view_settings.view_transform = "Standard"

world = bpy.data.worlds.new("W")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.85
scene.world = world

sun = bpy.data.lights.new("key", type="SUN")
sun.energy = 1.2
sun.angle = math.radians(55)
sun_obj = bpy.data.objects.new("key", sun)
sun_obj.location = (2, 4, 7)
sun_obj.rotation_euler = (math.radians(35), 0, math.radians(-130))
bpy.context.collection.objects.link(sun_obj)

os.makedirs(out_dir, exist_ok=True)
out_paths = []
for az in AZIMUTHS:
    look_at(cam, az)
    p = os.path.join(out_dir, f"{target}_{az}.png")
    scene.render.filepath = p
    bpy.ops.render.render(write_still=True)
    out_paths.append(p)

print("APPLY_META " + json.dumps({"id": target, "azimuths": AZIMUTHS, "files": out_paths}))
print("APPLY_DONE")
