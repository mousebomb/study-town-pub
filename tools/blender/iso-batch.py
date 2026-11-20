"""等角素材批渲染（Blender 端）。

由 tools/render-iso.mjs 调用，一般不直接运行：
  Blender --background --python tools/blender/iso-batch.py -- <gltf目录> <输出目录> [px/单位] <模型名...>

渲染约定（引擎侧依赖这些约定，改之前先看 src/game/iso/config.ts）：
- Blender 导入 glTF 后为 Z-up，1 世界单位 ≈ 1.5 格
- 正交相机，方位角 225°、俯角 30° → 屏幕斜率 0.5，标准 2:1 等角
- 相机对准模型底面中心，画布以该点为中心对称扩展
- 图片中心 = 模型底面中心，引擎用 translate(-50%, -50%) 定位
"""
import sys
import math
import os

import bpy
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
gltf_dir, out_dir, px_per_unit = argv[0], argv[1], float(argv[2])
targets = argv[3:]

# 相机方位角（度），默认 315。等角 4 个方位各差 90°，换朝向只改这一个值。
# 225 渲出来的长边朝右上，和引擎 y 轴（左下）差 90°，实测会整张对不上。
AZ_DEG = float(os.environ.get("ISO_AZ", "315"))

# 背景模式：transparent = 透明底直接进引擎；green / blue = 纯色底，走完风格迁移再色键去背。
# 选色原则：和家具本身颜色差得越远越好。粉色床品不能用品红，绿植不能用绿色，所以按件选。
BG_MODE = os.environ.get("ISO_BG", "transparent")
BG_COLORS = {
    "green": (0.0, 1.0, 0.0, 1.0),
    "blue": (0.0, 0.25, 1.0, 1.0),
    "magenta": (1.0, 0.0, 1.0, 1.0),
}

# 白膜模式：把模型材质全部换成中性灰白，只保留几何与明暗。
# 带材质时 i2i 会照着 Kenney 的低多边形硬边画，棱角分明；白膜等于把「怎么画」完全交给生成模型。
CLAY = os.environ.get("ISO_CLAY", "1") == "1"

# 俯角 30°；方位角可配，四个等角朝向分别是 45/135/225/315
EL = math.radians(30)
AZ = math.radians(AZ_DEG)
CAM_DIR = Vector((
    math.cos(EL) * math.cos(AZ),
    math.cos(EL) * math.sin(AZ),
    math.sin(EL),
))


def scene_bounds():
    """所有网格体在世界坐标下的包围盒"""
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for o in bpy.context.scene.objects:
        if o.type != "MESH":
            continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            for i in range(3):
                mn[i] = min(mn[i], w[i])
                mx[i] = max(mx[i], w[i])
    return mn, mx


def setup_background():
    """品红底色：色差足够大，色键不会误伤家具颜色。

    注意必须用 Light Path 把「相机看到的背景」和「实际照明」分开：
    直接把 world 设成品红，白膜也会被染成粉色。
    """
    if BG_MODE not in BG_COLORS:
        return
    world = bpy.context.scene.world
    if not world:
        world = bpy.data.worlds.new("W")
        bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    mix = nt.nodes.new("ShaderNodeMixShader")
    light_path = nt.nodes.new("ShaderNodeLightPath")
    env = nt.nodes.new("ShaderNodeBackground")
    cam_bg = nt.nodes.new("ShaderNodeBackground")

    env.inputs[0].default_value = (1.0, 1.0, 1.0, 1.0)
    env.inputs[1].default_value = 0.75
    cam_bg.inputs[0].default_value = BG_COLORS[BG_MODE]
    cam_bg.inputs[1].default_value = 1.0

    # Is Camera Ray = 1 时用相机背景，否则用照明环境
    nt.links.new(light_path.outputs["Is Camera Ray"], mix.inputs["Fac"])
    nt.links.new(env.outputs["Background"], mix.inputs[1])
    nt.links.new(cam_bg.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])


def apply_clay():
    """统一换成中性灰白材质：粗糙无高光，让体积由光照而不是贴图决定"""
    clay = bpy.data.materials.new("clay")
    clay.use_nodes = True
    bsdf = clay.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.82, 0.82, 0.82, 1)
        bsdf.inputs["Roughness"].default_value = 0.95
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.05
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        obj.data.materials.clear()
        obj.data.materials.append(clay)


def setup_lighting():
    """白色环境光为主，加一盏弱侧光，避免纯平也避免过曝"""
    world = bpy.data.worlds.new("W")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (1, 1, 1, 1)
    bg.inputs[1].default_value = 0.45
    bpy.context.scene.world = world

    sun = bpy.data.lights.new("key", type="SUN")
    sun.energy = 0.5
    sun.angle = math.radians(45)
    obj = bpy.data.objects.new("key", sun)
    obj.location = (2, 3, 6)
    obj.rotation_euler = (math.radians(40), 0, math.radians(-120))
    bpy.context.collection.objects.link(obj)


def render_one(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(gltf_dir, name + ".glb"))

    mn, mx = scene_bounds()
    pivot = Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z))

    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam = bpy.data.objects.new("cam", cam_data)
    cam.location = pivot + CAM_DIR * 20
    # 手动构造 lookAt：局部 z 轴朝相机外，x 为屏幕右，y 为屏幕上
    z_axis = CAM_DIR.normalized()
    x_axis = Vector((0, 0, 1)).cross(z_axis).normalized()
    y_axis = z_axis.cross(x_axis).normalized()
    cam.matrix_world = (
        Matrix.Translation(cam.location)
        @ Matrix((x_axis, y_axis, z_axis)).transposed().to_4x4()
    )
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    # 转到相机空间，求相对 pivot 的对称包围范围
    inv = cam.matrix_world.inverted()
    pv = inv @ pivot
    corners = [
        Vector((x, y, z))
        for x in (mn.x, mx.x)
        for y in (mn.y, mx.y)
        for z in (mn.z, mx.z)
    ]
    half_w = max(abs((inv @ c).x - pv.x) for c in corners) * 1.28
    half_h = max(abs((inv @ c).y - pv.y) for c in corners) * 1.28
    # 统一成正方形画布：i2i 在窄长画布上会重新构图、把主体放大到裁切，
    # 正方形能显著降低这种漂移；留白对称，图心仍然等于底面中心
    half = max(half_w, half_h)

    cam_data.ortho_scale = half * 2
    scene = bpy.context.scene
    scene.render.resolution_x = max(64, round(half * 2 * px_per_unit))
    scene.render.resolution_y = max(64, round(half * 2 * px_per_unit))
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = BG_MODE == "transparent"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.view_settings.view_transform = "Standard"

    if CLAY:
        apply_clay()
    setup_lighting()
    setup_background()

    os.makedirs(out_dir, exist_ok=True)
    scene.render.filepath = os.path.join(out_dir, name + ".png")
    bpy.ops.render.render(write_still=True)

    # 把包围盒尺寸打给外层脚本，便于写进清单
    print(
        "ISO_META %s %.4f %.4f %.4f %d %d"
        % (name, mx.x - mn.x, mx.y - mn.y, mx.z - mn.z,
           scene.render.resolution_x, scene.render.resolution_y)
    )


for name in targets:
    render_one(name)

print("ISO_DONE")
