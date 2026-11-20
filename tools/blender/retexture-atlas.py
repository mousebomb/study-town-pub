"""把 AI 上色图投影回几何，重渲成「几何精确 + 手绘质感」的家具图。

  Blender --background --python tools/blender/retexture-atlas.py -- <上色图集.png> <输出目录> [每格像素]

为什么要有这一步：
  直接切 AI 图，透视是 AI 给的，会歪几度，家具和格子永远差一点。
  投影贴图反过来：**几何完全由 atlas_models.py 决定（严格正交）**，
  AI 图只当纹理用——用 "Project from View" 把屏幕坐标烤成 UV，
  同一个相机再渲一遍，纹理就落在正确的面上。

一个前提：AI 会把家具画得比白膜大 20~50%。
  这在这里反而是好事——几何整个落在 AI 画的家具内部，
  每个面都能采到正确的颜色，不会采到背景。
  如果哪天 AI 画小了，边缘就会露出底色，那时候再调提示词。

输出：每件一张 <id>.webp，图片中心 = 占地中心，可以直接进 items.ts。
"""
import sys
import os
import math
import json
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np
from mathutils import Matrix, Vector

from atlas_models import FURNITURE  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ai_png, out_dir = argv[0], argv[1]
cell = int(argv[2]) if len(argv) > 2 else 720
# 白膜图集：用来算每件的包围盒，好把 AI 图里的家具对到几何上
clay_png = os.environ.get("ISO_CLAY", os.path.join(os.path.dirname(ai_png), "props-clay.png"))
CLAY_CELL = 960

COLS = 4
AZ_DEG = float(os.environ.get("ISO_AZ", "315"))
EL = math.radians(30)
AZ = math.radians(AZ_DEG)
CAM_DIR = Vector((
    math.cos(EL) * math.cos(AZ),
    math.cos(EL) * math.sin(AZ),
    math.sin(EL),
))

# 图集每格覆盖的世界尺寸（米），与 build-atlas.py 的 cell / px_per_m 必须一致
FRAME_M = float(os.environ.get("ISO_FRAME_M", "4.0"))


def build_camera():
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = FRAME_M
    cam = bpy.data.objects.new("cam", cam_data)
    cam.location = CAM_DIR * 30
    z_axis = CAM_DIR.normalized()
    x_axis = Vector((0, 0, 1)).cross(z_axis).normalized()
    y_axis = z_axis.cross(x_axis).normalized()
    cam.matrix_world = Matrix.Translation(cam.location) @ Matrix((x_axis, y_axis, z_axis)).transposed().to_4x4()
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    return cam


# ---------------------------------------------------------------- 先把图集按格裁好

src = bpy.data.images.load(ai_png)
sw, sh = src.size
full = np.array(src.pixels[:], dtype=np.float32).reshape(sh, sw, 4)
bpy.data.images.remove(src)

clay_src = bpy.data.images.load(clay_png)
cw0, ch0 = clay_src.size
clay_full = np.array(clay_src.pixels[:], dtype=np.float32).reshape(ch0, cw0, 4)
bpy.data.images.remove(clay_src)


def bbox(mask):
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return None
    return int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())


def largest_component(mask):
    from collections import deque
    h, w = mask.shape
    seen = np.zeros((h, w), dtype=bool)
    best = np.zeros((h, w), dtype=bool)
    best_n = 0
    for sy in range(h):
        for sx in range(w):
            if not mask[sy, sx] or seen[sy, sx]:
                continue
            q = deque([(sy, sx)])
            seen[sy, sx] = True
            comp = []
            while q:
                y, x = q.popleft()
                comp.append((y, x))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            if len(comp) > best_n:
                best_n = len(comp)
                best = np.zeros((h, w), dtype=bool)
                for y, x in comp:
                    best[y, x] = True
    return best


# 每件的「白膜包围盒 → AI 包围盒」映射。AI 会把家具挪位置、放大，
# 直接用屏幕坐标当 UV 就会采到隔壁或背景，必须按包围盒对一遍。
fits = []
for i, (name, _b, _vw, _vd) in enumerate(FURNITURE):
    col = i % COLS
    row = i // COLS
    cy0 = clay_full.shape[0] - (row + 1) * CLAY_CELL
    cx0 = col * CLAY_CELL
    cm = largest_component(clay_full[cy0:cy0 + CLAY_CELL, cx0:cx0 + CLAY_CELL, 3] > 0.3)
    cb = bbox(cm)

    sy0 = sh - (row + 1) * cell
    sx0 = col * cell
    # AI 图背景可能是白也可能是透明，用「非背景」粗判：取 alpha>0.5 或颜色不是近白
    tile = full[sy0:sy0 + cell, sx0:sx0 + cell]
    if tile[..., 3].mean() < 0.95:
        fg = tile[..., 3] > 0.5
    else:
        edges = np.concatenate([tile[0, :, :3], tile[-1, :, :3], tile[:, 0, :3], tile[:, -1, :3]])
        bgc = np.median(edges, axis=0)
        fg = np.abs(tile[..., :3] - bgc).max(axis=2) > 0.14
    sb = bbox(largest_component(fg))
    fits.append((cb, sb))

tmp = tempfile.mkdtemp(prefix="atlas-tex-")
tex_paths = []
for i, (name, _b, _vw, _vd) in enumerate(FURNITURE):
    col = i % COLS
    row = i // COLS
    y0 = sh - (row + 1) * cell
    x0 = col * cell
    tile = full[y0:y0 + cell, x0:x0 + cell].copy()

    # 边缘延展：把背景的 RGB 用邻域前景色填满（alpha 保持 0）。
    # 投影 UV 偶尔会踩到轮廓外一点点，不填的话那块会变成黑/白，家具上就出现黑斑。
    if tile[..., 3].mean() > 0.95:
        edges = np.concatenate([tile[0, :, :3], tile[-1, :, :3], tile[:, 0, :3], tile[:, -1, :3]])
        bgc = np.median(edges, axis=0)
        solid = np.abs(tile[..., :3] - bgc).max(axis=2) > 0.14
    else:
        solid = tile[..., 3] > 0.5
    for _ in range(40):
        rgb = tile[..., :3]
        filled = np.where(solid[..., None], rgb, 0.0)
        sumc = np.zeros_like(rgb)
        cnt = np.zeros(tile.shape[:2], dtype=np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sumc += np.roll(filled, (dy, dx), axis=(0, 1))
            cnt += np.roll(solid.astype(np.float32), (dy, dx), axis=(0, 1))
        grow = (~solid) & (cnt > 0)
        rgb[grow] = sumc[grow] / cnt[grow][:, None]
        solid = solid | grow
    # 剩下的零星背景（离前景太远，扩散够不到）统一填成前景平均色。
    # 不填的话这些像素的 RGB 还是 0，投影上去就是一块黑。
    rest = ~solid
    if rest.any() and solid.any():
        rgb = tile[..., :3]
        rgb[rest] = rgb[solid].mean(axis=0)
    tile[..., :3] = np.clip(tile[..., :3], 0, 1)
    # Blender 存 PNG 时会按 sRGB 再编码一次，这里直接写原值即可
    img = bpy.data.images.new(f"tex_{name}", cell, cell, alpha=True)
    img.pixels = tile.ravel()
    p = os.path.join(tmp, f"{name}.png")
    img.filepath_raw = p
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    tex_paths.append(p)

# ---------------------------------------------------------------- 逐件投影贴图

os.makedirs(out_dir, exist_ok=True)
made = []

for i, (name, build, _vw, _vd) in enumerate(FURNITURE):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build()
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    cam = build_camera()

    scene = bpy.context.scene
    scene.render.resolution_x = cell
    scene.render.resolution_y = cell
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.view_settings.view_transform = "Standard"

    # 先把倒角修改器应用掉。UV 必须落在最终几何上：
    # 不 apply 的话倒角新生成的面拿不到合法 UV，细腿一侧就会变成黑块。
    for o in meshes:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            try:
                bpy.ops.object.modifier_apply(modifier=m.name)
            except RuntimeError:
                pass

    # 自己算「投影 UV」：把每个顶点投到相机画面上，直接当 UV 用。
    # 不用 bpy.ops.uv.project_from_view —— 它在 background 模式下 poll 不过去。
    # 正交相机里这是纯线性换算：u = 0.5 + x/ortho，v = 0.5 + y/ortho。
    inv = cam.matrix_world.inverted()
    ortho = cam.data.ortho_scale

    for o in meshes:
        me = o.data
        if not me.uv_layers:
            me.uv_layers.new(name="ProjectUV")
        uv = me.uv_layers.active

        for poly in me.polygons:
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                world_co = o.matrix_world @ me.vertices[vi].co
                p_local = inv @ world_co
                # 屏幕归一化 → 白膜像素 → AI 像素
                ux = 0.5 + p_local.x / ortho
                uy = 0.5 + p_local.y / ortho
                cb, sb = fits[i]
                if cb is None or sb is None:
                    uv.data[li].uv = (ux, uy)
                    continue
                # 把白膜的包围盒映射到 AI 包围盒的「内缩 8%」区域。
                # 内缩是为了让几何边缘永远落在 AI 家具内部，
                # 不会沾到轮廓外那圈半透明的背景色。
                INSET = 0.16
                cw_ = cb[1] - cb[0] + 1
                ch_ = cb[3] - cb[2] + 1
                gw_ = sb[1] - sb[0] + 1
                gh_ = sb[3] - sb[2] + 1
                px_ = ux * CLAY_CELL
                py_ = uy * CLAY_CELL
                fx = (px_ - cb[0]) / cw_
                fy = (py_ - cb[2]) / ch_
                uv.data[li].uv = (
                    (sb[0] + gw_ * (INSET + fx * (1 - 2 * INSET))) / cell,
                    (sb[2] + gh_ * (INSET + fy * (1 - 2 * INSET))) / cell,
                )

    # 材质：Emission 直出贴图颜色，避免再被光照洗一遍（明暗 AI 图里已经有了）
    tex = bpy.data.images.load(tex_paths[i])
    mat = bpy.data.materials.new(f"paint_{name}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out_node = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    tex_node.image = tex
    tex_node.extension = "EXTEND"
    tex_node.interpolation = "Linear"
    nt.links.new(tex_node.outputs["Color"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out_node.inputs["Surface"])

    for o in meshes:
        o.data.materials.clear()
        o.data.materials.append(mat)

    png = os.path.join(tmp, f"{name}_render.png")
    scene.render.filepath = png
    bpy.ops.render.render(write_still=True)

    # 补黑块：Emission 材质不做光照，渲染里出现接近纯黑的像素只可能是
    # UV 采到了空值（细腿、窄面最容易中招）。用邻域颜色迭代填掉。
    png_img = bpy.data.images.load(png)
    arr = np.array(png_img.pixels[:], dtype=np.float32).reshape(cell, cell, 4)
    bad = (arr[..., :3].max(axis=2) < 0.06) & (arr[..., 3] > 0.5)
    if bad.any():
        good = ~bad
        rgb = arr[..., :3]
        for _ in range(6):
            filled = np.where(good[..., None], rgb, 0.0)
            sumc = np.zeros_like(rgb)
            cnt = np.zeros((cell, cell), dtype=np.float32)
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                sumc += np.roll(filled, (dy, dx), axis=(0, 1))
                cnt += np.roll(good.astype(np.float32), (dy, dx), axis=(0, 1))
            fix = bad & (cnt > 0)
            rgb[fix] = sumc[fix] / cnt[fix][:, None]
            good = good | fix
        arr[..., :3] = np.clip(rgb, 0, 1)
        png_img.pixels = arr.ravel()
        # save_render 才会按当前的像素缓冲重新编码写盘；
        # 对 load() 进来的图直接 save() 有可能写回它自己的缓存副本。
        png_img.save_render(png)

    webp = os.path.join(out_dir, name + ".webp")
    import subprocess
    subprocess.run(["cwebp", "-quiet", "-q", "90", "-alpha_q", "100", png,
                    "-o", webp], check=True)
    bpy.data.images.remove(png_img)
    made.append(name)

print("RETEX_META " + json.dumps({"cell": cell, "count": len(made), "ids": made}))
print("RETEX_DONE")
