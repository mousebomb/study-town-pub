"""等角家具的几何定义。**代码即模型**——这里就是唯一的源文件。

为什么不用 .blend 当源：
  .blend 是二进制，git 里没法 diff，改一个尺寸也看不清改了什么。
  这里每个函数就是一件家具，尺寸是参数，加零件就是加一行。
  build-atlas.py 负责渲白膜，retexture-atlas.py 负责把 AI 上色图投影回这些几何上，
  两边 import 的是同一份模型，永远不会走样。

坐标约定（引擎侧依赖）：
- 单位是米，1 格 = CELL_M = 0.6 米
- 家具占地中心在原点，+Y 是「朝后」（引擎里 y 小的一侧），+X 是「朝右」
- 视觉尺寸 ≈ 占格 × 0.95，这样图片和占地图才对得上
"""
import math

import bpy
from mathutils import Vector


def _finish(obj, bevel=0.012, segments=4):
    """统一加倒角。圆润边缘是可爱感的来源，直角出不来玩具的质感。

    倒角宽度按零件最小边自适应：薄板（层板、地毯）如果照抄大倒角会被削没。
    """
    if bevel > 0:
        dims = [d for d in obj.dimensions if d > 1e-6]
        b = min(bevel, min(dims) * 0.32) if dims else bevel
        m = obj.modifiers.new("bev", "BEVEL")
        m.width = b
        m.segments = segments
        m.limit_method = "ANGLE"
    return obj


def box(x, y, z, w, d, h, bevel=0.026, shade=1.0, mat="body"):
    """立方体。shade 是白模上的灰度系数：小于 1 表示这是「内部小物件」，
    渲染时会变深一点，AI 才分得清书架里有一排书，而不是一整块白板。"""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x + w / 2, y + d / 2, z + h / 2))
    o = bpy.context.object
    o.scale = (w, d, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o["shade"] = shade
    o["mat"] = mat
    return _finish(o, bevel)


def cyl(x, y, z, r, h, bevel=0.018, verts=32, mat="body", shade=1.0):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=verts, location=(x, y, z + h / 2))
    o = _finish(bpy.context.object, bevel)
    o["mat"] = mat
    o["shade"] = shade
    return o


def sphere(x, y, z, r, mat="body"):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=24, ring_count=12, location=(x, y, z))
    o = bpy.context.object
    o["mat"] = mat
    return o


# ---------------------------------------------------------------- 家具（单位：米）

def f_bed(w=1.14, d=1.74, head_h=0.92):
    hw, hd = w / 2, d / 2
    parts = []
    leg = 0.07
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(box(sx * (hw - 0.08) - leg / 2, sy * (hd - 0.1) - leg / 2, 0, leg, leg, 0.16))
    parts.append(box(-hw + 0.03, -hd + 0.03, 0.16, w - 0.06, d - 0.06, 0.16))
    parts.append(box(-hw + 0.05, -hd + 0.06, 0.32, w - 0.1, d - 0.14, 0.22))
    # 床头板放在 +Y：引擎里 +Y 是「靠后墙」
    parts.append(box(-hw + 0.05, hd - 0.09, 0.16, w - 0.1, 0.09, head_h - 0.16))
    parts.append(box(-hw + 0.05, -hd, 0.16, w - 0.1, 0.09, 0.46))
    parts.append(box(-hw + 0.06, -hd + 0.14, 0.53, w - 0.12, d - 0.62, 0.1, bevel=0.03))
    for sx in (-1, 1):
        parts.append(box(sx * (hw - 0.32) - 0.25, hd - 0.52, 0.53, 0.5, 0.3, 0.13, bevel=0.05))

    # 四根角柱 + 球头顶饰。少了它们，生图模型会自己瞎补，而且经常补漏一根。
    # 白模把结构交代全，AI 只负责上色和柔化，才不会丢件。
    post_r = 0.038
    for sx in (-1, 1):
        x = sx * (hw - post_r)
        parts.append(cyl(x, hd - post_r, 0.13, post_r, head_h - 0.13 + 0.08, verts=16))
        parts.append(sphere(x, hd - post_r, head_h + 0.08, 0.062))
        parts.append(cyl(x, -hd + post_r, 0.13, post_r, 0.36, verts=16))
        parts.append(sphere(x, -hd + post_r, 0.5, 0.055))
    return parts


def f_desk(w=1.14, d=0.55, h=0.72):
    hw, hd = w / 2, d / 2
    parts = []
    t = 0.045
    parts.append(box(-hw, -hd, h - t, w, d, t, bevel=0.014))
    leg = 0.055
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(box(sx * (hw - 0.09) - leg / 2, sy * (hd - 0.08) - leg / 2, 0, leg, leg, h - t))
    parts.append(box(hw - 0.5, -hd + 0.05, 0.12, 0.44, d - 0.1, h - t - 0.12, bevel=0.01))

    # 桌面摆件：没有这些小东西，桌子就是一块板，生图也会画成一块板
    # 一摞书
    for i, (bw, bd, bh, dx, dy) in enumerate([
        (0.30, 0.22, 0.035, 0.0, 0.0),
        (0.28, 0.21, 0.028, 0.012, 0.008),
        (0.25, 0.19, 0.03, 0.026, 0.016),
    ]):
        parts.append(box(-hw + 0.14 + dx, hd - 0.28 + dy, h + i * 0.036, bw, bd, bh, bevel=0.006, shade=0.7, mat="paper"))
    # 笔筒
    parts.append(cyl(-hw + 0.62, hd - 0.16, h, 0.055, 0.15, verts=20, mat="paper"))
    for i, (px, py) in enumerate([(-0.02, 0.01), (0.0, -0.02), (0.02, 0.005)]):
        parts.append(cyl(-hw + 0.62 + px, hd - 0.16 + py, h + 0.12, 0.007, 0.16, bevel=0.0, verts=8))
    # 茶杯 + 小碟
    parts.append(cyl(0.02, hd - 0.18, h, 0.075, 0.012, verts=24))
    parts.append(cyl(0.02, hd - 0.18, h + 0.012, 0.05, 0.06, verts=20, mat="paper"))
    # 小机器人玩偶：方身体 + 圆头 + 两根天线
    parts.append(box(hw - 0.34, hd - 0.24, h, 0.13, 0.1, 0.15, bevel=0.02, shade=0.72, mat="green"))
    parts.append(sphere(hw - 0.275, hd - 0.19, h + 0.23, 0.085, mat="green"))
    for sx in (-1, 1):
        parts.append(cyl(hw - 0.275 + sx * 0.05, hd - 0.19, h + 0.28, 0.008, 0.07, bevel=0.0, verts=8))
        parts.append(sphere(hw - 0.275 + sx * 0.05, hd - 0.19, h + 0.36, 0.022))
    return parts


def f_chair(w=0.54, d=0.54):
    hw, hd = w / 2, d / 2
    seat = 0.45
    t = 0.06
    parts = [box(-hw + 0.04, -hd + 0.04, seat - t, w - 0.08, d - 0.08, t, bevel=0.02)]
    leg = 0.045
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(box(sx * (hw - 0.08) - leg / 2, sy * (hd - 0.08) - leg / 2, 0, leg, leg, seat - t))
    # 靠背在 -Y 外侧，人面朝 +Y（桌子方向）。
    # 关键是让靠背和座面**咬合**：靠背底边要落到座面里，中间不能留缝，
    # 否则生图会把它画成一块浮在后面的板（上一版就是这样穿帮的）。
    parts.append(box(-hw + 0.03, -hd + 0.02, seat - 0.03, w - 0.06, 0.09, 0.55, bevel=0.02))
    # 靠背两侧立柱，从地面一直顶到靠背顶端，结构才立得住
    for sx in (-1, 1):
        parts.append(cyl(sx * (hw - 0.07), -hd + 0.06, 0.0, 0.026, seat + 0.55, verts=12))
    return parts


def f_bookcase(w=1.13, d=0.52, h=1.66):
    hw, hd = w / 2, d / 2
    parts = [
        box(-hw, -hd, 0, 0.04, d, h),
        box(hw - 0.04, -hd, 0, 0.04, d, h),
        box(-hw, -hd, 0, w, d, 0.05),
        box(-hw, -hd, h - 0.05, w, d, 0.05),
        box(-hw, hd - 0.03, 0, w, 0.03, h),
    ]
    shelf_z = []
    for i in range(1, 4):
        z = i * (h - 0.1) / 4
        parts.append(box(-hw + 0.04, -hd + 0.01, z, w - 0.08, d - 0.02, 0.035))
        shelf_z.append(z)
    shelf_z = [0.05] + shelf_z

    # 每层塞东西：书、盒子、积木塔、棋盘。
    # 空格子生图也会留空，看起来就像个半成品家具。
    inner_w = w - 0.1
    for si, z in enumerate(shelf_z):
        base = z + 0.03
        top = (z + (h - 0.1) / 4) if si < len(shelf_z) - 1 else h - 0.06
        row_h = top - base
        x = -hw + 0.07
        if si % 3 == 0:
            # 一整排书，高矮厚薄都不一样
            k = 0
            while x < hw - 0.14:
                bw = 0.036 + (k % 3) * 0.012
                bh = row_h * (0.55 + ((k * 7 + si) % 5) * 0.08)
                parts.append(box(x, -hd + 0.05, base, bw, d - 0.12, bh, bevel=0.004, shade=0.66))
                x += bw + 0.016
                k += 1
        elif si % 3 == 1:
            # 书 + 一个收纳盒
            for k in range(5):
                bw = 0.038 + (k % 3) * 0.012
                bh = row_h * (0.5 + (k % 3) * 0.12)
                parts.append(box(x, -hd + 0.05, base, bw, d - 0.12, bh, bevel=0.004, shade=0.66))
                x += bw + 0.018
            parts.append(box(x + 0.02, -hd + 0.07, base, inner_w * 0.3, d - 0.15, row_h * 0.5, bevel=0.012, shade=0.78))
        else:
            # 积木塔 + 棋盘和棋子
            zc = base
            for k, (bw, bd, bh) in enumerate([(0.1, 0.09, 0.06), (0.08, 0.07, 0.055), (0.06, 0.055, 0.05)]):
                parts.append(box(x + 0.01 + k * 0.008, -hd + 0.07 + k * 0.005, zc, bw, bd, bh, bevel=0.008, shade=0.78))
                zc += bh
            parts.append(box(x + 0.16, -hd + 0.06, base, 0.2, d - 0.14, 0.022, bevel=0.004, shade=0.7))
            for k in range(4):
                parts.append(cyl(x + 0.2 + (k % 2) * 0.07, -hd + 0.12 + (k // 2) * 0.1, base + 0.022, 0.016, 0.035, bevel=0.004, verts=10))
    return parts


def f_sofa(w=1.74, d=1.12):
    hw, hd = w / 2, d / 2
    parts = [box(-hw, -hd, 0.1, w, d, 0.32)]
    parts.append(box(-hw, hd - 0.2, 0.42, w, 0.2, 0.5, bevel=0.05))
    for sx in (-1, 1):
        parts.append(box(sx * (hw - 0.16) - 0.08, -hd + 0.18, 0.42, 0.16, d - 0.18, 0.26, bevel=0.05))
    for i in (-1, 1):
        parts.append(box(i * (w / 4) - (w / 4 - 0.1), -hd + 0.2, 0.42, w / 2 - 0.12, d - 0.24, 0.12, bevel=0.05))
    # 两个靠枕：斜靠在背垫上，沙发才不是一块长条
    for sx in (-1, 1):
        parts.append(box(sx * 0.42 - 0.13, hd - 0.3, 0.54, 0.26, 0.13, 0.24, bevel=0.05))
    return parts


def f_table(w=1.14, d=0.56, h=0.44):
    parts = [
        cyl(0, 0, h - 0.05, min(w, d) * 0.46, 0.05),
        cyl(0, 0, 0.03, 0.06, h - 0.08),
        cyl(0, 0, 0, min(w, d) * 0.34, 0.03),
    ]
    # 茶壶：肚 + 盖 + 嘴
    parts.append(sphere(0.08, 0.02, h + 0.075, 0.075))
    parts.append(cyl(0.08, 0.02, h + 0.13, 0.032, 0.028, bevel=0.006, verts=16))
    parts.append(sphere(0.08, 0.02, h + 0.17, 0.016))
    parts.append(cyl(0.18, 0.02, h + 0.06, 0.016, 0.075, bevel=0.004, verts=10))
    # 两只茶杯带碟子
    for dx, dy in [(-0.22, -0.1), (-0.22, 0.14)]:
        parts.append(cyl(dx, dy, h, 0.072, 0.01, verts=20))
        parts.append(cyl(dx, dy, h + 0.01, 0.048, 0.055, verts=20))
    return parts


def f_plant(w=0.52, h=1.12):
    parts = [
        cyl(0, 0, 0, w / 2, 0.28, bevel=0.02, verts=24),
        cyl(0, 0, 0.26, w / 2 - 0.02, 0.03, verts=24),
    ]
    # 叶子：压扁的椭球，沿不同角度向外斜伸，这样才像一盆植物而不是一坨球
    # 叶子要够高：生图里的植物普遍是高瘦型，几何太矮胖的话
    # 投影贴图对不上包围盒，压下来就成了一坨
    for angle, dz, length, tilt in [
        (0.3, 0.74, 0.34, 0.55),
        (1.9, 0.86, 0.30, 0.75),
        (3.4, 0.68, 0.37, 0.35),
        (4.7, 0.80, 0.31, 0.65),
        (5.7, 0.90, 0.28, 0.85),
    ]:
        rx = math.cos(angle) * length * 0.55
        ry = math.sin(angle) * length * 0.55
        o = sphere(rx, ry, dz, length * 0.34)
        o.scale = (1.7, 0.9, 0.55)
        o.rotation_euler = (0, math.radians(-28 - tilt * 20), angle)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        parts.append(o)
    return parts


def f_lamp(w=0.5, h=1.6):
    parts = [
        cyl(0, 0, 0, w / 2, 0.05, verts=28),
        cyl(0, 0, 0.05, 0.025, h - 0.35, verts=16),
    ]
    bpy.ops.mesh.primitive_cone_add(radius1=0.24, radius2=0.14, depth=0.3, vertices=32, location=(0, 0, h - 0.15))
    parts.append(_finish(bpy.context.object, 0.01))
    return parts


def f_chair_rev():
    """椅子转 180°。等角下这是唯一能拿到「另两个朝向」的办法：
    2:1 投影只压缩高度轴、不翻转它，所以图片旋转 180° 得不到物体转 180°，
    必须真的把模型转过来重渲一次。"""
    parts = f_chair()
    for o in parts:
        o.location.x = -o.location.x
        o.location.y = -o.location.y
    return parts


def f_crown(w=0.42, d=0.42):
    """皇冠：一圈金环 + 五个尖齿 + 顶珠"""
    parts = [cyl(0, 0, 0, w / 2, 0.06, bevel=0.01, verts=28)]
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.3
        x, y = math.cos(a) * w * 0.34, math.sin(a) * w * 0.34
        bpy.ops.mesh.primitive_cone_add(radius1=0.045, radius2=0.008, depth=0.16, vertices=8, location=(x, y, 0.14))
        parts.append(_finish(bpy.context.object, 0.005))
        parts.append(sphere(x, y, 0.23, 0.028))
    # 正面一颗宝石
    parts.append(sphere(0, -w * 0.42, 0.09, 0.045))
    return parts


def f_crystal_shoes(w=0.5, d=0.5):
    """水晶鞋：一双，鞋头朝前，后跟细高"""
    parts = []
    for sx in (-1, 1):
        bx = sx * 0.13
        # 鞋身
        parts.append(box(bx - 0.08, -0.18, 0.02, 0.16, 0.3, 0.07, bevel=0.025, shade=0.95))
        # 鞋头翘起
        parts.append(box(bx - 0.07, -0.26, 0.06, 0.14, 0.1, 0.05, bevel=0.02, shade=0.98))
        # 鞋跟
        parts.append(cyl(bx, 0.1, 0, 0.018, 0.08, bevel=0.004, verts=8))
        # 蝴蝶结
        parts.append(sphere(bx, 0.08, 0.11, 0.035))
    return parts


def f_music_box(w=0.4, d=0.4):
    """八音盒：方盒 + 半开的盖 + 侧面摇柄 + 盒前的小人偶"""
    parts = [
        box(-0.18, -0.18, 0, 0.36, 0.36, 0.14, bevel=0.012),
        # 盖（立起来一点）
        box(-0.18, -0.18, 0.2, 0.36, 0.05, 0.2, bevel=0.01, shade=0.95),
        # 摇柄
        cyl(0.2, 0.02, 0.07, 0.012, 0.1, bevel=0.003, verts=8),
        # 内衬
        box(-0.14, -0.14, 0.14, 0.28, 0.28, 0.02, bevel=0.006, shade=0.8, mat="fabric"),
    ]
    # 盒顶上的小舞者
    body = sphere(0, 0.02, 0.22, 0.04)
    body.scale = (0.9, 0.9, 1.6)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(body)
    parts.append(sphere(0, 0.02, 0.3, 0.032))
    return parts


def f_book_stack(w=0.42, d=0.42):
    """一摞书：四本厚薄不一、方向错开，最上面摊开一本"""
    parts = []
    data = [(-0.16, -0.15, 0.3, 0.28, 0.045), (-0.14, -0.13, 0.29, 0.26, 0.035),
            (-0.17, -0.12, 0.28, 0.27, 0.05), (-0.15, -0.16, 0.27, 0.25, 0.03)]
    z = 0.0
    for i, (x, y, bw, bd, bh) in enumerate(data):
        parts.append(box(x, y, z, bw, bd, bh, bevel=0.005, shade=0.9 if i % 2 else 1.0, mat="paper"))
        z += bh
    # 摊开的一本（两片斜面）
    parts.append(box(-0.16, -0.06, z, 0.16, 0.22, 0.02, bevel=0.004, shade=0.97, mat="paper"))
    parts.append(box(0.0, -0.06, z, 0.16, 0.22, 0.02, bevel=0.004, shade=0.97, mat="paper"))
    return parts


def f_chess_board(w=0.44, d=0.44):
    """棋盘：薄板 + 交替格子 + 几枚棋子"""
    parts = [box(-0.2, -0.2, 0, 0.4, 0.4, 0.025, bevel=0.008)]
    # 6×6 的格子，深浅交替（只用 shade 区分，生图会自己上色）
    cell = 0.32 / 6
    for r in range(6):
        for c in range(6):
            if (r + c) % 2:
                parts.append(box(-0.16 + c * cell, -0.16 + r * cell, 0.025, cell, cell, 0.006,
                                 bevel=0.002, shade=0.72, mat="paper"))
    # 棋子
    for i, (x, y) in enumerate([(-0.12, -0.1), (-0.02, -0.12), (0.08, -0.08), (-0.1, 0.06)]):
        parts.append(cyl(x, y, 0.031, 0.022, 0.05, bevel=0.005, verts=10, mat="paper"))
        parts.append(sphere(x, y, 0.085, 0.018))
    return parts


def f_guitar(w=0.4, d=0.5):
    """吉他：斜靠在地上，琴身是压扁的球，琴颈细长"""
    parts = []
    body = sphere(0, -0.06, 0.13, 0.15)
    body.scale = (1.0, 1.25, 0.55)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(body)
    # 琴颈
    parts.append(box(-0.028, 0.1, 0.12, 0.056, 0.28, 0.03, bevel=0.008))
    # 琴头
    parts.append(box(-0.04, 0.37, 0.11, 0.08, 0.09, 0.03, bevel=0.006))
    # 音孔周围一圈
    parts.append(cyl(0, -0.06, 0.19, 0.05, 0.01, bevel=0.003, verts=16, mat="paper"))
    return parts


def f_bouquet(w=0.4, d=0.4):
    """花束：包装纸裹住一捧花，几朵探出来"""
    parts = []
    # 包装锥
    bpy.ops.mesh.primitive_cone_add(radius1=0.09, radius2=0.2, depth=0.22, vertices=20, location=(0, 0, 0.11))
    cone = _finish(bpy.context.object, 0.004)
    cone["mat"] = "fabric"
    parts.append(cone)
    # 花头
    for i, (x, y, z, r) in enumerate([
        (0, 0, 0.3, 0.075), (-0.1, 0.04, 0.26, 0.06), (0.1, -0.03, 0.27, 0.06),
        (0.03, 0.1, 0.25, 0.055), (-0.05, -0.09, 0.25, 0.05),
    ]):
        parts.append(sphere(x, y, z, r, mat="green"))
    # 系带
    parts.append(cyl(0, 0, 0.14, 0.075, 0.02, bevel=0.004, verts=16, mat="fabric"))
    return parts


def f_ballet_shoes(w=0.4, d=0.44):
    """芭蕾舞鞋：一双并排，缎带散在地上"""
    parts = []
    for sx in (-1, 1):
        bx = sx * 0.09
        parts.append(box(bx - 0.06, -0.16, 0.01, 0.12, 0.26, 0.04, bevel=0.018, shade=0.96, mat="fabric"))
        parts.append(box(bx - 0.05, -0.22, 0.04, 0.1, 0.08, 0.03, bevel=0.015, shade=0.98, mat="fabric"))
        # 缎带
        parts.append(box(bx - 0.1, 0.06, 0.005, 0.2, 0.03, 0.01, bevel=0.003, mat="fabric"))
        parts.append(box(bx - 0.02, 0.02, 0.005, 0.03, 0.16, 0.01, bevel=0.003, mat="fabric"))
    return parts


def f_rug_round(w=1.7, d=1.7, h=0.018):
    """圆形地毯：贴地薄片，layer 走 floor，谁都能压在上面"""
    o = cyl(0, 0, 0, w / 2, h, bevel=0.006, verts=56, mat="fabric")
    parts = [o]
    # 中间一层花心，生图才有地方画玫瑰花
    parts.append(cyl(0, 0, h, w * 0.31, 0.008, bevel=0.004, verts=48, mat="fabric"))
    return parts


def f_rug_square(w=1.7, d=1.15, h=0.018):
    """方形地垫：边上一圈滚边，中间留白给花纹"""
    parts = [box(-w / 2, -d / 2, 0, w, d, h, bevel=0.008, mat="fabric")]
    parts.append(box(-w * 0.34, -d * 0.32, h, w * 0.68, d * 0.64, 0.007, bevel=0.005, mat="fabric"))
    return parts


def f_plush_unicorn(w=0.44, d=0.5):
    """独角兽毛绒玩偶：身体 + 头 + 角 + 四条短腿，圆滚滚的"""
    parts = []
    body = sphere(0, -0.03, 0.16, 0.16)
    body.scale = (1.15, 1.05, 0.95)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(body)
    head = sphere(0, 0.16, 0.3, 0.12)
    head.scale = (1.0, 1.0, 1.05)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(head)
    # 角
    bpy.ops.mesh.primitive_cone_add(radius1=0.032, radius2=0.006, depth=0.14, vertices=12, location=(0, 0.2, 0.45))
    parts.append(_finish(bpy.context.object, 0.004))
    # 四条腿
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(cyl(sx * 0.09, sy * 0.09, 0, 0.035, 0.1, verts=10))
    # 尾巴
    tail = sphere(0, -0.18, 0.14, 0.06)
    parts.append(tail)
    return parts


def f_plush_bunny(w=0.4, d=0.46):
    """兔子毛绒玩偶：坐姿，两只长耳朵最显眼"""
    parts = []
    body = sphere(0, 0, 0.14, 0.14)
    body.scale = (1.0, 0.95, 1.1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(body)
    parts.append(sphere(0, 0.05, 0.32, 0.1))
    for sx in (-1, 1):
        ear = sphere(sx * 0.05, 0.06, 0.46, 0.045)
        ear.scale = (1.0, 0.7, 2.0)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        parts.append(ear)
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(cyl(sx * 0.07, sy * 0.06, 0, 0.03, 0.08, verts=10))
    return parts


def f_gift_pile(w=0.5, d=0.5):
    """礼物盒堆：三个大小不一的盒子，带十字丝带"""
    parts = [
        box(-0.16, -0.14, 0, 0.24, 0.24, 0.2, bevel=0.01, mat="paper"),
        box(0.06, -0.1, 0, 0.18, 0.18, 0.15, bevel=0.01, mat="paper"),
        box(-0.06, 0.05, 0.2, 0.15, 0.15, 0.13, bevel=0.01, mat="paper"),
    ]
    # 丝带：每个盒子顶上一条十字
    for cx, cy, cz, s in [(-0.04, -0.02, 0.2, 0.24), (0.15, -0.01, 0.15, 0.18), (0.015, 0.125, 0.33, 0.15)]:
        parts.append(box(cx - s / 2, cy - 0.014, cz, s, 0.028, 0.006, bevel=0.002, mat="fabric"))
        parts.append(box(cx - 0.014, cy - s / 2, cz, 0.028, s, 0.006, bevel=0.002, mat="fabric"))
    return parts


def f_basket(w=0.46, d=0.46):
    """收纳篮：矮圆桶 + 里面露出来的毛绒玩具"""
    parts = [cyl(0, 0, 0, w / 2, 0.24, bevel=0.012, verts=28)]
    parts.append(cyl(0, 0, 0.22, w / 2 - 0.015, 0.02, bevel=0.006, verts=28, mat="fabric"))
    # 篮口探出两个小脑袋
    parts.append(sphere(-0.08, 0.04, 0.3, 0.075))
    parts.append(sphere(0.09, -0.04, 0.28, 0.06))
    return parts


def f_tent(w=1.0, d=1.0):
    """小帐篷：四角锥顶 + 三面围布，留一面当门"""
    parts = []
    # 底座
    parts.append(box(-w / 2, -d / 2, 0, w, d, 0.03, bevel=0.008))
    # 四根小柱
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(cyl(sx * (w / 2 - 0.05), sy * (d / 2 - 0.05), 0, 0.03, 0.62, verts=10))
    # 顶篷：压扁的球
    top = sphere(0, 0, 0.72, 0.5)
    top.scale = (1.0, 1.0, 0.42)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(top)
    # 两片帷布（左右）
    for sx in (-1, 1):
        parts.append(box(sx * (w / 2 - 0.06) - 0.02, -d / 2 + 0.04, 0.03, 0.04, d - 0.08, 0.6, bevel=0.01, mat="fabric"))
    return parts


def f_bed_princess(w=1.14, d=1.74, head_h=1.15):
    """公主床：四根立柱 + 顶篷，比普通床多一层帷幔的骨架"""
    parts = f_bed(w, d, head_h)
    hw, hd = w / 2, d / 2
    post = 0.045
    for sx in (-1, 1):
        for sy in (-1, 1):
            x = sx * (hw - post)
            y = sy * (hd - post)
            parts.append(cyl(x, y, 0.1, post, head_h + 0.25, verts=14))
            parts.append(sphere(x, y, head_h + 0.29, 0.055))
    # 顶篷横杆
    parts.append(box(-hw + post, hd - post * 2, head_h + 0.18, w - post * 2, 0.05, 0.04))
    parts.append(box(-hw + post, -hd + post, head_h + 0.18, w - post * 2, 0.05, 0.04))
    return parts


def f_bunk(w=1.14, d=1.74):
    """上下铺：孩子房最实用的一件，上铺带护栏和爬梯"""
    hw, hd = w / 2, d / 2
    parts = []
    post = 0.05
    H = 1.72
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(cyl(sx * (hw - post), sy * (hd - post), 0, post, H, verts=14))
    # 下铺
    parts.append(box(-hw + 0.03, -hd + 0.03, 0.16, w - 0.06, d - 0.06, 0.1))
    parts.append(box(-hw + 0.05, -hd + 0.05, 0.26, w - 0.1, d - 0.1, 0.14, bevel=0.03))
    # 上铺
    parts.append(box(-hw + 0.03, -hd + 0.03, 1.04, w - 0.06, d - 0.06, 0.1))
    parts.append(box(-hw + 0.05, -hd + 0.07, 1.14, w - 0.1, d - 0.14, 0.13, bevel=0.03))
    # 上铺护栏：外侧一整块挡板。以前只做了 24 公分高、4.5 公分厚，
    # 渲染出来比一根线还细，生图直接没画。加高加厚才看得出来。
    parts.append(box(-hw + 0.03, -hd + 0.03, 1.14, w - 0.06, 0.055, 0.38, shade=0.92))
    # 护栏上沿加一道扶手，结构更清楚
    parts.append(box(-hw + 0.02, -hd + 0.02, 1.5, w - 0.04, 0.085, 0.045, shade=0.95))
    # 爬梯：挂在 +X 侧面、靠近床头（+Y）那一端，这才是真实上下铺的位置。
    # 之前放在正面正中，人根本爬不上去，还挡着床。
    lad_x = hw - 0.055
    for dy in (hd - 0.12, hd - 0.56):
        parts.append(cyl(lad_x, dy, 0.16, 0.022, 1.02, verts=10))
    for k in range(3):
        parts.append(box(lad_x - 0.035, hd - 0.56, 0.42 + k * 0.27, 0.07, 0.46, 0.035))
    return parts


def f_wardrobe(w=1.13, d=0.52, h=1.9):
    """衣柜：两扇门，门缝和把手都要建出来，否则生图只会画成一个柜子"""
    hw, hd = w / 2, d / 2
    parts = [box(-hw, -hd, 0, w, d, h)]
    # 门板凹进去一点
    parts.append(box(-hw + 0.03, -hd - 0.012, 0.06, w / 2 - 0.045, 0.012, h - 0.14, shade=0.97))
    parts.append(box(0.015, -hd - 0.012, 0.06, w / 2 - 0.045, 0.012, h - 0.14, shade=0.97))
    for x in (-0.055, 0.055):
        parts.append(sphere(x, -hd - 0.03, h * 0.55, 0.024))
    # 顶部线脚
    parts.append(box(-hw - 0.02, -hd - 0.02, h, w + 0.04, d + 0.04, 0.045))
    return parts


def f_vanity(w=1.13, d=0.52, h=0.74):
    """梳妆台：桌面 + 两侧抽屉柜 + 立镜"""
    hw, hd = w / 2, d / 2
    t = 0.04
    parts = [box(-hw, -hd, h - t, w, d, t)]
    for sx in (-1, 1):
        parts.append(box(sx * (hw - 0.06) - 0.42, -hd + 0.04, 0.08, 0.42, d - 0.08, h - t - 0.08))
        # 抽屉面
        parts.append(box(sx * (hw - 0.08) - 0.4, -hd + 0.005, 0.2, 0.38, 0.02, 0.14, shade=0.97))
        parts.append(box(sx * (hw - 0.08) - 0.4, -hd + 0.005, 0.4, 0.38, 0.02, 0.14, shade=0.97))
    # 立镜
    parts.append(box(-0.28, hd - 0.08, h, 0.56, 0.05, 0.72, shade=0.9))
    parts.append(box(-0.24, hd - 0.1, h + 0.04, 0.48, 0.02, 0.64, shade=1.0))
    return parts


def f_armchair(w=0.54, d=0.54):
    """单人扶手椅：靠背在 -Y 外侧，面朝 +Y，和椅子统一朝向。

    上一版扶手和靠背各画各的、互相压着，生图糊成一团。
    这一版先把靠背立满整个宽度，扶手只做两侧窄条并从座面顶起来，
    三者边界清楚，AI 就不会把它们画混。
    """
    hw, hd = w / 2, d / 2
    # 底座 + 坐垫
    parts = [box(-hw + 0.03, -hd + 0.03, 0.08, w - 0.06, d - 0.06, 0.34, bevel=0.03)]
    parts.append(box(-hw + 0.09, -hd + 0.11, 0.42, w - 0.18, d - 0.18, 0.1, bevel=0.04))
    # 靠背：整宽，底部扎进座面
    parts.append(box(-hw + 0.03, -hd + 0.03, 0.42, w - 0.06, 0.13, 0.48, bevel=0.04))
    # 扶手：两条窄柱，独立抬高，和靠背留出缝
    for sx in (-1, 1):
        parts.append(box(sx * (hw - 0.075) - 0.02, -hd + 0.16, 0.5, 0.09, d - 0.26, 0.13, bevel=0.03))
    return parts


def f_shelf_tall(w=1.13, d=0.52, h=2.0):
    """高展示柜：五层，比书架高且更深，能摆更多东西"""
    hw, hd = w / 2, d / 2
    parts = [
        box(-hw, -hd, 0, 0.045, d, h),
        box(hw - 0.045, -hd, 0, 0.045, d, h),
        box(-hw, -hd, 0, w, d, 0.05),
        box(-hw, -hd, h - 0.05, w, d, 0.05),
        box(-hw, hd - 0.03, 0, w, 0.03, h),
    ]
    shelf_z = [0.05]
    for i in range(1, 5):
        z = i * (h - 0.1) / 5
        parts.append(box(-hw + 0.045, -hd + 0.01, z, w - 0.09, d - 0.02, 0.032))
        shelf_z.append(z)
    # 层里塞东西：书、盒子、小摆件
    for si, z in enumerate(shelf_z):
        base = z + 0.032
        row_h = (h - 0.1) / 5 - 0.06
        x = -hw + 0.07
        if si % 2 == 0:
            k = 0
            while x < hw - 0.16:
                bw = 0.034 + (k % 3) * 0.012
                bh = row_h * (0.55 + ((k * 5 + si) % 4) * 0.1)
                parts.append(box(x, -hd + 0.05, base, bw, d - 0.12, bh, bevel=0.004, shade=0.66))
                x += bw + 0.016
                k += 1
        else:
            parts.append(box(x, -hd + 0.06, base, 0.28, d - 0.14, row_h * 0.55, bevel=0.01, shade=0.78))
            parts.append(box(x + 0.36, -hd + 0.07, base, 0.16, d - 0.16, row_h * 0.4, bevel=0.01, shade=0.7))
            parts.append(cyl(x + 0.66, -hd + 0.2, base, 0.07, row_h * 0.45, verts=16, mat="green"))
    return parts


# ---------------------------------------------------------------- 高级家具批（furnLux）

def f_fancy_shelf(w=1.13, d=0.52, h=2.0):
    """高级展示柜：基座 + 檐口线脚 + 顶角球饰，五层格子塞满
    闪亮精致的小东西（水晶簇、首饰盒、香水瓶、蛋糕罩、皇冠、星星、八音盒、水晶球）。
    空柜子和普通书架没区别，「高级」必须由内容物说出来。"""
    hw, hd = w / 2, d / 2
    parts = [
        box(-hw, -hd, 0, 0.045, d, h),
        box(hw - 0.045, -hd, 0, 0.045, d, h),
        box(-hw, -hd, 0, w, d, 0.05),
        box(-hw, hd - 0.03, 0, w, 0.03, h),
    ]
    # 基座和顶部檐口都比柜体突出一圈，线脚感立刻和普通书架拉开
    parts.append(box(-hw - 0.025, -hd - 0.025, 0, w + 0.05, d + 0.05, 0.08, bevel=0.015))
    parts.append(box(-hw - 0.025, -hd - 0.025, h, w + 0.05, d + 0.05, 0.06, bevel=0.015))
    # 檐口四角小球饰
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(sphere(sx * (hw - 0.06), sy * (hd - 0.06), h + 0.09, 0.035))
    # 五层层板
    shelf_z = [0.05]
    for i in range(1, 5):
        z = i * (h - 0.1) / 5
        parts.append(box(-hw + 0.045, -hd + 0.01, z, w - 0.09, d - 0.02, 0.032))
        shelf_z.append(z)

    # 每层塞满：0 水晶簇+首饰盒 / 1 蛋糕罩+香水瓶 / 2 皇冠+星星+小书 /
    # 3 八音盒+一排小书 / 4 水晶球+小皇冠
    for si, z in enumerate(shelf_z):
        base = z + 0.032
        iy = -hd + 0.14
        if si == 0:
            for dx, ch in [(-0.36, 0.22), (-0.28, 0.15), (-0.2, 0.19), (-0.12, 0.13)]:
                x = -hw + 0.5 + dx
                bpy.ops.mesh.primitive_cone_add(
                    radius1=0.03, radius2=0.005, depth=ch, vertices=8,
                    location=(x, iy, base + ch / 2))
                parts.append(_finish(bpy.context.object, 0.005))
            parts.append(box(0.02, iy - 0.06, base, 0.24, 0.24, 0.13, bevel=0.012, shade=0.85))
            parts.append(sphere(0.14, iy + 0.06, base + 0.13, 0.032))
        elif si == 1:
            # 蛋糕罩：底盘 + 半球罩 + 顶球
            parts.append(cyl(-hw + 0.18, iy, base, 0.1, 0.02, bevel=0.006, verts=24))
            dome = sphere(-hw + 0.18, iy, base + 0.02, 0.09)
            dome.scale = (1.0, 1.0, 1.3)
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            parts.append(dome)
            parts.append(sphere(-hw + 0.18, iy, base + 0.14, 0.02))
            # 两支香水瓶：瓶身小柱 + 瓶颈 + 球盖
            for dx, bh in [(0.12, 0.16), (0.3, 0.12)]:
                parts.append(cyl(-hw + 0.18 + dx, iy, base, 0.035, bh, bevel=0.006, verts=16))
                parts.append(cyl(-hw + 0.18 + dx, iy, base + bh, 0.012, 0.04, bevel=0.0, verts=8))
                parts.append(sphere(-hw + 0.18 + dx, iy, base + bh + 0.05, 0.022))
        elif si == 2:
            # 小皇冠：金环 + 三个球齿 + 正面一颗宝石
            cx = -hw + 0.2
            parts.append(cyl(cx, iy, base, 0.075, 0.05, bevel=0.008, verts=20))
            for a in (-0.9, 0.0, 0.9):
                parts.append(sphere(cx + math.sin(a) * 0.06, iy, base + 0.06, 0.022))
            parts.append(sphere(cx, iy - 0.07, base + 0.03, 0.026))
            # 星星摆件（压扁球）+ 两本小书
            parts.append(sphere(-0.02, iy, base + 0.06, 0.06))
            for k, bw in enumerate([0.04, 0.035]):
                parts.append(box(0.1 + k * 0.06, iy - 0.02, base, bw, 0.2, 0.15 - k * 0.04,
                                 bevel=0.004, shade=0.66))
        elif si == 3:
            # 八音盒（盒 + 盖 + 小人）+ 一排小书
            parts.append(box(-hw + 0.12, iy - 0.07, base, 0.22, 0.24, 0.11, bevel=0.008, shade=0.9))
            parts.append(box(-hw + 0.12, iy - 0.07, base + 0.15, 0.22, 0.05, 0.11, bevel=0.008, shade=0.95))
            parts.append(sphere(-hw + 0.23, iy + 0.05, base + 0.17, 0.03))
            x = -hw + 0.44
            k = 0
            while x < hw - 0.12:
                bw = 0.032 + (k % 3) * 0.01
                parts.append(box(x, iy - 0.02, base, bw, 0.2, 0.13 + (k % 2) * 0.03,
                                 bevel=0.004, shade=0.66))
                x += bw + 0.014
                k += 1
        else:
            # 水晶球（球 + 底座）+ 小皇冠
            cx = -hw + 0.2
            parts.append(cyl(cx, iy, base, 0.06, 0.06, bevel=0.006, verts=20))
            parts.append(sphere(cx, iy, base + 0.13, 0.075))
            cx2 = 0.14
            parts.append(cyl(cx2, iy, base, 0.06, 0.04, bevel=0.006, verts=20))
            for a in (-0.9, 0.0, 0.9):
                parts.append(sphere(cx2 + math.sin(a) * 0.05, iy, base + 0.05, 0.018))
    return parts


def f_tea_treats(w=1.14, d=0.56, h=0.42):
    """点心茶几：矮桌 + 三层点心架摆满蛋糕马卡龙 + 茶壶茶杯 + 饼干碟。
    参考图里那种「放满好吃的东西」的茶几，重点全在桌上的内容。"""
    hw, hd = w / 2, d / 2
    t = 0.04
    parts = [box(-hw, -hd, h - t, w, d, t, bevel=0.012)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(cyl(sx * (hw - 0.09), sy * (hd - 0.07), 0, 0.026, h - t, verts=12))
    # 三层点心架：立柱 + 三只盘，每层摆点心
    sx0 = -0.24
    parts.append(cyl(sx0, 0.02, h - t, 0.014, 0.3, bevel=0.004, verts=8))
    for i, (r, z) in enumerate([(0.16, h - t + 0.02), (0.12, h + 0.09), (0.085, h + 0.16)]):
        parts.append(cyl(sx0, 0.02, z, r, 0.016, bevel=0.006, verts=24))
        # 每层一枚小蛋糕：压扁球 + 顶珠当樱桃
        cake = sphere(sx0 + (i - 1) * 0.03, 0.02, z + 0.03, 0.045)
        cake.scale = (1.1, 1.1, 0.8)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        parts.append(cake)
        parts.append(sphere(sx0 + (i - 1) * 0.03, 0.02, z + 0.075, 0.016))
        # 底层再撒两枚马卡龙（小圆片）
        if i == 0:
            for dx, dy in [(0.07, -0.1), (-0.08, 0.09)]:
                parts.append(cyl(sx0 + dx, 0.02 + dy, z + 0.016, 0.028, 0.02, bevel=0.006, verts=16,
                                 shade=0.85))
    # 茶壶：肚 + 盖 + 嘴
    parts.append(sphere(0.22, 0.04, h + 0.08, 0.078))
    parts.append(cyl(0.22, 0.04, h + 0.14, 0.03, 0.03, bevel=0.006, verts=16))
    parts.append(sphere(0.22, 0.04, h + 0.18, 0.016))
    parts.append(cyl(0.33, 0.04, h + 0.06, 0.015, 0.08, bevel=0.004, verts=10))
    # 两只茶杯带碟
    for dx, dy in [(0.08, -0.16), (0.38, -0.13)]:
        parts.append(cyl(dx, dy, h, 0.06, 0.012, verts=20))
        parts.append(cyl(dx, dy, h + 0.012, 0.04, 0.05, verts=20, shade=0.95))
    # 饼干碟 + 三块小圆饼干
    parts.append(cyl(-0.08, -0.18, h, 0.09, 0.014, bevel=0.005, verts=24))
    for dx, dy in [(-0.11, -0.2), (-0.05, -0.16), (-0.09, -0.14)]:
        parts.append(cyl(dx, dy, h + 0.014, 0.028, 0.012, bevel=0.004, verts=16, shade=0.85))
    # 一小碗糖果
    parts.append(cyl(0.38, 0.14, h, 0.055, 0.045, bevel=0.008, verts=20, shade=0.9))
    for dx, dy in [(0.36, 0.13), (0.4, 0.15), (0.38, 0.12)]:
        parts.append(sphere(dx, dy, h + 0.05, 0.014))
    return parts


def f_vanity_gold(w=1.13, d=0.52, h=0.74):
    """镶金边圆镜梳妆台：两侧抽屉柜 + 圆形立镜（金框）+ 桌面香水和首饰盘。
    圆盘用绕 X 转 90° 的扁圆柱，等角下呈椭圆，生图会画成圆镜。"""
    hw, hd = w / 2, d / 2
    t = 0.04
    parts = [box(-hw, -hd, h - t, w, d, t, bevel=0.014)]
    for sx in (-1, 1):
        parts.append(box(sx * (hw - 0.055) - 0.42, -hd + 0.04, 0.06, 0.42, d - 0.08, h - t - 0.06))
        # 两层抽屉面 + 金圆把手
        for z in (0.16, 0.4):
            parts.append(box(sx * (hw - 0.08) - 0.39, -hd + 0.005, z, 0.36, 0.02, 0.17,
                             bevel=0.008, shade=0.97))
            parts.append(sphere(sx * (hw - 0.27), -hd - 0.015, z + 0.085, 0.021))
    # 圆形立镜：金框环 + 镜面小盘，立在桌面后沿、微微后仰
    mirror_z = h + 0.4
    for r, th, sh in ((0.27, 0.04, 0.88), (0.225, 0.02, 1.0)):
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=th, vertices=40,
                                           location=(0, hd - 0.18, mirror_z))
        o = bpy.context.object
        o.rotation_euler = (math.radians(87), 0, 0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        o["shade"] = sh
        parts.append(_finish(o, 0.008))
    # 镜托：两根小斜柱
    for sx in (-1, 1):
        parts.append(cyl(sx * 0.06, hd - 0.12, h, 0.013, 0.26, verts=8))
    # 桌面右侧：两支香水瓶（一高一矮）
    for dx, bh in [(0.36, 0.17), (0.48, 0.11)]:
        parts.append(cyl(dx, hd - 0.16, h, 0.035, bh, bevel=0.006, verts=16, shade=0.9))
        parts.append(cyl(dx, hd - 0.16, h + bh, 0.012, 0.04, bevel=0.0, verts=8))
        parts.append(sphere(dx, hd - 0.16, h + bh + 0.05, 0.02))
    # 桌面左侧：首饰盘（扁盘 + 三颗小珠）
    parts.append(cyl(-0.4, hd - 0.16, h, 0.09, 0.016, bevel=0.005, verts=24))
    for dx, dy in [(-0.44, hd - 0.18), (-0.37, hd - 0.13), (-0.35, hd - 0.19)]:
        parts.append(sphere(dx, dy, h + 0.025, 0.018))
    # 镜前一小瓶护肤霜
    parts.append(cyl(-0.05, hd - 0.15, h, 0.045, 0.06, bevel=0.006, verts=16, shade=0.9))
    return parts


def f_coat_rack(h=1.72):
    """衣帽杆：底座圆盘 + 立杆 + 顶球和一圈挂钩，
    挂着一件粉色小外套、一顶帽子和一条围巾。"""
    parts = [
        cyl(0, 0, 0, 0.17, 0.035, bevel=0.01, verts=28),
        cyl(0, 0, 0.035, 0.022, h - 0.035, verts=12),
        sphere(0, 0, h, 0.038),
    ]
    # 一圈四个挂钩
    for a in (0.35, 1.9, 3.5, 5.05):
        x, y = math.cos(a) * 0.075, math.sin(a) * 0.075
        parts.append(sphere(x, y, h - 0.08, 0.028))
    # 正面挂的小外套：圆润肩部 + 微喇叭下摆，挂在钩子上
    parts.append(box(-0.14, -0.05, 0.62, 0.28, 0.11, 0.72, bevel=0.04, mat="fabric"))
    for sx in (-1, 1):
        shoulder = sphere(sx * 0.13, -0.03, 1.34, 0.08, mat="fabric")
        shoulder.scale = (1.2, 1.0, 0.8)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        parts.append(shoulder)
        # 袖子沿身侧垂下
        parts.append(box(sx * 0.19 - 0.04, -0.04, 0.98, 0.075, 0.09, 0.34, bevel=0.025, mat="fabric"))
    # 领口小结
    parts.append(sphere(0, -0.06, 1.4, 0.035, mat="fabric"))
    # 右侧钩子上的帽子：宽帽檐 + 半球帽冠
    parts.append(cyl(0.15, -0.1, 1.06, 0.11, 0.02, bevel=0.008, verts=24, mat="fabric"))
    hat = sphere(0.15, -0.1, 1.08, 0.075, mat="fabric")
    hat.scale = (1.0, 1.0, 0.8)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(hat)
    # 左侧钩子上的围巾：绕杆一圈 + 两条垂尾
    parts.append(cyl(-0.16, 0.02, 1.18, 0.05, 0.05, bevel=0.01, verts=20, mat="fabric"))
    for dx in (-0.04, 0.02):
        parts.append(box(-0.2 + dx, -0.02, 0.78, 0.05, 0.05, 0.42, bevel=0.012, mat="fabric"))
    return parts


def f_nightstand_tall(w=0.6, d=0.6, h=1.32):
    """高床头柜：下半是双层抽屉柜，上半是三层开放展示格，
    摆小闹钟、小盆栽、相框和一摞小书。"""
    hw, hd = w / 2, d / 2
    parts = [
        box(-hw, -hd, 0, w, d, 0.6, bevel=0.02),
        # 底座 + 台面线脚
        box(-hw - 0.02, -hd - 0.02, 0, w + 0.04, d + 0.04, 0.04, bevel=0.01),
        box(-hw - 0.015, -hd - 0.015, 0.6, w + 0.03, d + 0.03, 0.035, bevel=0.008),
    ]
    # 两层抽屉面 + 圆把手
    for z in (0.09, 0.33):
        parts.append(box(-hw + 0.045, -hd - 0.012, z, w - 0.09, 0.02, 0.19, bevel=0.008, shade=0.97))
        parts.append(sphere(0, -hd - 0.03, z + 0.095, 0.022))
    # 上半：两块侧板 + 背板 + 两块中层板 + 顶板
    parts.append(box(-hw, -hd + 0.02, 0.635, 0.03, d - 0.04, h - 0.635))
    parts.append(box(hw - 0.03, -hd + 0.02, 0.635, 0.03, d - 0.04, h - 0.635))
    parts.append(box(-hw, hd - 0.025, 0.635, w, 0.025, h - 0.635, bevel=0.006))
    parts.append(box(-hw, -hd + 0.02, h - 0.03, w, d - 0.04, 0.03, bevel=0.008))
    shelf_z = []
    for z in (0.87, 1.09):
        parts.append(box(-hw + 0.03, -hd + 0.03, z, w - 0.06, d - 0.06, 0.022))
        shelf_z.append(z)
    # 底层格：一摞小书
    z = 0.655
    for i, bh in enumerate((0.05, 0.04, 0.045)):
        parts.append(box(-hw + 0.08, -hd + 0.06, z, 0.22, 0.2, bh, bevel=0.004,
                         shade=0.7 if i % 2 else 0.8, mat="paper"))
        z += bh
    # 中层格：小闹钟（圆脸 + 双铃）+ 相框
    z = 0.892
    parts.append(cyl(-0.14, -hd + 0.14, z, 0.065, 0.09, bevel=0.008, verts=24, shade=0.9))
    for sx in (-1, 1):
        parts.append(sphere(-0.14 + sx * 0.05, -hd + 0.14, z + 0.1, 0.022))
    parts.append(box(0.1, -hd + 0.08, z, 0.02, 0.04, 0.14, bevel=0.005, shade=0.85))
    parts.append(box(0.1, -hd + 0.14, z + 0.01, 0.02, 0.16, 0.11, bevel=0.004, shade=0.95))
    # 顶层格：小盆栽 + 一颗星星摆件
    z = 1.112
    parts.append(cyl(-0.15, -hd + 0.14, z, 0.045, 0.07, bevel=0.006, verts=16))
    parts.append(sphere(-0.15, -hd + 0.14, z + 0.14, 0.06, mat="green"))
    parts.append(sphere(0.14, -hd + 0.14, z + 0.05, 0.045))
    return parts


def f_bookshelf_mini(w=0.5, d=0.36, h=0.92):
    """一格宽的小书柜：三层塞满小书，顶上摆小花瓶和相框。
    占地一格（0.6 米），深度按真实书柜做窄。"""
    hw, hd = w / 2, d / 2
    parts = [
        box(-hw, -hd, 0, 0.03, d, h),
        box(hw - 0.03, -hd, 0, 0.03, d, h),
        box(-hw, -hd, 0, w, d, 0.04),
        box(-hw, -hd, h - 0.04, w, d, 0.04),
        box(-hw, hd - 0.022, 0, w, 0.022, h),
    ]
    # 两块中层板 → 三格
    shelf_z = [0.04]
    for i in (1, 2):
        z = i * (h - 0.08) / 3 + 0.04
        parts.append(box(-hw + 0.03, -hd + 0.01, z, w - 0.06, d - 0.02, 0.022))
        shelf_z.append(z)
    # 三格塞书，高矮错落
    for si, z in enumerate(shelf_z):
        top = (h - 0.08) / 3
        x = -hw + 0.045
        k = 0
        while x < hw - 0.07:
            bw = 0.034 + (k % 3) * 0.011
            bh = top * (0.72 + ((k * 3 + si) % 4) * 0.07)
            parts.append(box(x, -hd + 0.04, z + 0.022, bw, d - 0.1, bh, bevel=0.004, shade=0.68))
            x += bw + 0.013
            k += 1
        # 每格里平放一本书压尾
        parts.append(box(x - 0.005, -hd + 0.05, z + 0.022, 0.09, d - 0.12, 0.03, bevel=0.004,
                         shade=0.78, mat="paper"))
    # 顶上：小花瓶（瓶 + 两朵花球）+ 相框
    parts.append(cyl(-0.12, 0.05, h, 0.05, 0.14, bevel=0.006, verts=16, shade=0.9))
    parts.append(sphere(-0.16, 0.05, h + 0.2, 0.038, mat="green"))
    parts.append(sphere(-0.07, 0.07, h + 0.24, 0.032, mat="green"))
    parts.append(cyl(-0.12, 0.05, h + 0.12, 0.006, 0.09, bevel=0.0, verts=6, mat="green"))
    parts.append(cyl(-0.1, 0.06, h + 0.15, 0.006, 0.11, bevel=0.0, verts=6, mat="green"))
    parts.append(box(0.14, 0.04, h, 0.02, 0.05, 0.13, bevel=0.005, shade=0.85))
    parts.append(box(0.14, 0.1, h + 0.008, 0.02, 0.19, 0.11, bevel=0.004, shade=0.95))
    return parts


def f_desk_castle(w=1.74, d=1.14, h_desk=0.72):
    """城堡连体书桌：后侧是带垛口和双塔的书架墙，前侧是书桌。
    桌面摆摊开的童话书、作业本、钢笔、墨水瓶、笔筒、一摞书和一小盆植物。"""
    hw, hd = w / 2, d / 2
    parts = []
    # ---- 后侧城堡书架墙（占 y 后半）----
    wall_d = 0.5
    wall_y0 = hd - wall_d
    tower_w = 0.36
    tower_h = 1.78
    # 中段书架：背板 + 三层层板（左右由塔楼充当侧板）
    mid_hw = hw - tower_w - 0.01
    parts.append(box(-mid_hw, wall_y0, 0, mid_hw * 2, wall_d, 1.42, bevel=0.012))
    for z in (0.48, 0.95):
        parts.append(box(-mid_hw + 0.03, wall_y0 + 0.03, z, mid_hw * 2 - 0.06, wall_d - 0.05, 0.03))
    # 中段三层塞书
    for z, rh in [(0.05, 0.43), (0.51, 0.44), (0.98, 0.44)]:
        x = -mid_hw + 0.05
        k = 0
        while x < mid_hw - 0.07:
            bw = 0.035 + (k % 3) * 0.011
            bh = rh * (0.62 + ((k * 5 + int(z * 10)) % 4) * 0.1)
            parts.append(box(x, wall_y0 + 0.06, z + (0.03 if z > 0.05 else 0), bw, 0.3, bh,
                             bevel=0.004, shade=0.66))
            x += bw + 0.014
            k += 1
    # 中段顶上的垛口（一排小方块）
    c = -mid_hw + 0.06
    while c < mid_hw - 0.08:
        parts.append(box(c, wall_y0 + 0.04, 1.42, 0.11, wall_d - 0.08, 0.11, bevel=0.006))
        c += 0.24
    # 两座塔楼：塔身 + 垛口檐 + 四棱锥顶 + 顶球 + 小旗
    for sx in (-1, 1):
        tx = sx * (hw - tower_w / 2 - 0.02)
        parts.append(box(tx - tower_w / 2, wall_y0, 0, tower_w, wall_d, tower_h, bevel=0.014))
        parts.append(box(tx - tower_w / 2 - 0.03, wall_y0 - 0.03, tower_h, tower_w + 0.06,
                         wall_d + 0.06, 0.05, bevel=0.008))
        bpy.ops.mesh.primitive_cone_add(radius1=tower_w * 0.72, radius2=0.01, depth=0.32,
                                        vertices=4, location=(tx, wall_y0 + wall_d / 2, tower_h + 0.21))
        roof = bpy.context.object
        roof.rotation_euler = (0, 0, math.radians(45))
        parts.append(_finish(roof, 0.01))
        parts.append(sphere(tx, wall_y0 + wall_d / 2, tower_h + 0.42, 0.04))
        # 小旗：细杆 + 旗面
        parts.append(cyl(tx, wall_y0 + wall_d / 2, tower_h + 0.45, 0.008, 0.16, bevel=0.0, verts=8))
        parts.append(box(tx, wall_y0 + wall_d / 2, tower_h + 0.53, 0.14, 0.02, 0.07,
                         bevel=0.004, shade=0.9, mat="fabric"))
        # 塔身正面一扇小窗（深色凹块，生图画成拱窗）
        parts.append(box(tx - 0.05, wall_y0 - 0.012, tower_h * 0.45, 0.1, 0.015, 0.16,
                         bevel=0.005, shade=0.75))
    # ---- 前侧书桌 ----
    desk_d = 0.55
    desk_y0 = wall_y0 - desk_d - 0.02
    t = 0.045
    parts.append(box(-hw, desk_y0, h_desk - t, w, desk_d, t, bevel=0.014))
    for sx in (-1, 1):
        for sy in (0, 1):
            parts.append(box(sx * (hw - 0.08) - 0.05, desk_y0 + 0.06 if sy else -hd + 0.03,
                             0, 0.05, 0.05, h_desk - t))
    # 桌面右端抽屉柜
    parts.append(box(hw - 0.5, desk_y0 + 0.03, 0.1, 0.44, desk_d - 0.08, h_desk - t - 0.1, bevel=0.01))
    parts.append(box(hw - 0.47, desk_y0 + 0.005, 0.22, 0.38, 0.02, 0.14, shade=0.97))
    parts.append(sphere(hw - 0.28, desk_y0 + 0.01, 0.3, 0.02))
    # ---- 桌面内容 ----
    top = h_desk
    dy = desk_y0 + desk_d / 2
    # 摊开的童话书：两半页微微翘起
    for sx in (-1, 1):
        page = box(sx * 0.02 - (0.15 if sx < 0 else 0), dy - 0.08, top + 0.005,
                   0.15, 0.26, 0.016, bevel=0.004, shade=0.97, mat="paper")
        page.rotation_euler = (0, math.radians(sx * 14), 0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        parts.append(page)
    # 作业本 + 上面一支铅笔
    parts.append(box(0.42, dy - 0.05, top, 0.2, 0.26, 0.012, bevel=0.003, shade=0.93, mat="paper"))
    pen = cyl(0.42, dy + 0.02, top + 0.014, 0.007, 0.16, bevel=0.002, verts=8, mat="paper")
    pen.rotation_euler = (0, 0, math.radians(24))
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    parts.append(pen)
    # 钢笔（斜放）+ 墨水瓶（小瓶 + 球盖）
    fpen = cyl(0.12, dy + 0.14, top + 0.014, 0.006, 0.13, bevel=0.002, verts=8)
    fpen.rotation_euler = (0, 0, math.radians(-18))
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    parts.append(fpen)
    parts.append(cyl(0.28, dy + 0.1, top, 0.03, 0.07, bevel=0.005, verts=16, shade=0.85))
    parts.append(cyl(0.28, dy + 0.1, top + 0.07, 0.012, 0.025, bevel=0.0, verts=8))
    parts.append(sphere(0.28, dy + 0.1, top + 0.1, 0.017))
    # 笔筒 + 三支笔
    parts.append(cyl(-0.36, dy + 0.06, top, 0.04, 0.11, bevel=0.005, verts=16))
    for dx, dy2, dz in [(-0.02, 0.01, 0.0), (0.01, -0.01, 0.01), (-0.01, -0.02, 0.02)]:
        parts.append(cyl(-0.36 + dx, dy + 0.06 + dy2, top + 0.1 + dz * 0.3, 0.005, 0.08,
                         bevel=0.0, verts=6))
    # 一摞书（左端）+ 一小盆植物（右端桌角）
    z = top
    for i, (bw, bd, bh) in enumerate([(0.22, 0.17, 0.035), (0.2, 0.16, 0.03), (0.18, 0.15, 0.028)]):
        parts.append(box(-hw + 0.1, dy - 0.06, z, bw, bd, bh, bevel=0.004, shade=0.7, mat="paper"))
        z += bh
    parts.append(cyl(hw - 0.14, dy + 0.14, top, 0.05, 0.08, bevel=0.006, verts=16))
    parts.append(sphere(hw - 0.14, dy + 0.14, top + 0.18, 0.065, mat="green"))
    return parts


def f_plant_bloom(w=0.52, h=1.22):
    """开花盆栽：大花盆 + 几根花茎顶着粉色花球，配几片大绿叶。
    和普通绿植区分：花球是主角。"""
    parts = [
        cyl(0, 0, 0, w / 2, 0.26, bevel=0.02, verts=24),
        cyl(0, 0, 0.24, w / 2 - 0.022, 0.03, verts=24),
    ]
    # 花茎 + 花球（压扁球 + 花心小球）
    for x, y, z, r in [(-0.1, 0.05, 0.72, 0.075), (0.11, -0.04, 0.9, 0.085),
                       (0.0, 0.12, 0.62, 0.06), (-0.03, -0.12, 1.0, 0.065)]:
        parts.append(cyl(x * 0.45, y * 0.45, 0.26, 0.008, z - 0.32, bevel=0.0, verts=6, mat="green"))
        fl = sphere(x, y, z, r, mat="green")
        fl.scale = (1.05, 1.05, 0.8)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        parts.append(fl)
        parts.append(sphere(x, y, z + 0.028, 0.022))
    # 几片大叶子
    for angle, dz, length, tilt in [
        (0.8, 0.5, 0.3, 0.5), (2.6, 0.44, 0.32, 0.35),
        (4.2, 0.52, 0.28, 0.6), (5.4, 0.4, 0.3, 0.4),
    ]:
        rx = math.cos(angle) * length * 0.6
        ry = math.sin(angle) * length * 0.6
        leaf = sphere(rx, ry, dz, length * 0.36, mat="green")
        leaf.scale = (1.7, 0.9, 0.5)
        leaf.rotation_euler = (0, math.radians(-24 - tilt * 20), angle)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        parts.append(leaf)
    return parts


# ---------------------------------------------------------------- 小物批（trinket2）

def f_fairy_wand(w=0.4, d=0.4):
    """仙女棒：细杆顶上一颗金色五角星，星星下系着粉色丝带，杆上串小珠。
    五角星 = 中心球 + 五个水平放射的细锥，生图画出星形。"""
    parts = [cyl(0, 0, 0, 0.013, 0.46, bevel=0.004, verts=10)]
    for z in (0.1, 0.19, 0.28):
        parts.append(sphere(0, 0, z, 0.02))
    star_z = 0.54
    parts.append(sphere(0, 0, star_z, 0.045))
    for k in range(5):
        a = math.radians(90 + 72 * k)  # 一个尖朝正上
        x = math.cos(a) * 0.06
        z = math.sin(a) * 0.06
        bpy.ops.mesh.primitive_cone_add(radius1=0.02, radius2=0.004, depth=0.09, vertices=8,
                                        location=(x, 0, star_z + z))
        cone = bpy.context.object
        # 圆锥默认沿 +Z：绕 Y 转 (90° - a) 让它指向 (cos a, 0, sin a)，星星立着朝向镜头
        cone.rotation_euler = (0, math.radians(90) - a, 0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        parts.append(_finish(cone, 0.004))
    # 星星正中一颗亮珠
    parts.append(sphere(0, 0, star_z + 0.012, 0.02))
    # 星星下系的丝带：两条小飘带
    for dx, rot in [(-0.03, 0.1), (0.03, -0.12)]:
        ribbon = box(dx - 0.015, -0.01, 0.32, 0.03, 0.012, 0.16, bevel=0.003, mat="fabric")
        ribbon.rotation_euler = (0, rot, 0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        parts.append(ribbon)
    return parts


def f_flower_dome(w=0.4, d=0.4):
    """永生花玻璃罩：木底座 + 玻璃钟罩 + 罩内一朵玫瑰 + 前面系丝带蝴蝶结。"""
    parts = [
        cyl(0, 0, 0, 0.17, 0.045, bevel=0.01, verts=28),
        cyl(0, 0, 0.04, 0.152, 0.012, verts=28, shade=0.96),
    ]
    # 罩内玫瑰：茎 + 花球 + 两片叶
    parts.append(cyl(0, 0, 0.05, 0.009, 0.09, bevel=0.0, verts=8, mat="green"))
    rose = sphere(0, 0, 0.17, 0.055)
    rose.scale = (1.0, 1.0, 0.9)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(rose)
    for dx, dy in [(0.05, 0.03), (-0.05, -0.02)]:
        leaf = sphere(dx, dy, 0.11, 0.03, mat="green")
        leaf.scale = (1.5, 0.8, 0.45)
        leaf.rotation_euler = (0, 0, math.atan2(dy, dx))
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        parts.append(leaf)
    # 玻璃钟罩：竖向略长的球，shade 提亮提示这是玻璃
    dome = sphere(0, 0, 0.05, 0.145)
    dome.scale = (1.0, 1.0, 1.35)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    dome["shade"] = 0.95
    parts.append(dome)
    # 罩前的丝带蝴蝶结：两个斜放的小圈 + 中心结
    for sx in (-1, 1):
        knot = sphere(sx * 0.055, -0.13, 0.075, 0.028, mat="fabric")
        knot.scale = (1.3, 0.7, 0.9)
        knot.rotation_euler = (0, 0, math.radians(sx * 35))
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        parts.append(knot)
    parts.append(sphere(0, -0.13, 0.075, 0.02, mat="fabric"))
    return parts


def f_succulent(w=0.4, d=0.4):
    """多肉盆栽：一圈厚叶片围成玫瑰形，中间再抱一个小芯，奶油色小盆。"""
    parts = [
        cyl(0, 0, 0, 0.15, 0.14, bevel=0.012, verts=24),
        cyl(0, 0, 0.12, 0.132, 0.02, verts=24, shade=0.9),
    ]
    # 外圈 8 片厚叶：沿半径斜上摊开
    for i in range(8):
        a = 2 * math.pi * i / 8
        leaf = sphere(math.cos(a) * 0.075, math.sin(a) * 0.075, 0.19, 0.048, mat="green")
        leaf.scale = (1.7, 0.9, 0.55)
        leaf.rotation_euler = (0, math.radians(26), a)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        parts.append(leaf)
    # 内圈 5 片更立
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.4
        leaf = sphere(math.cos(a) * 0.038, math.sin(a) * 0.038, 0.23, 0.034, mat="green")
        leaf.scale = (1.4, 0.8, 0.7)
        leaf.rotation_euler = (0, math.radians(52), a)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        parts.append(leaf)
    # 正中一个小芯
    parts.append(sphere(0, 0, 0.26, 0.026, mat="green"))
    return parts


def f_daisy_pot(w=0.4, d=0.4):
    """小雏菊盆栽：几根细茎顶着白瓣黄心的小花，奶白花盆。"""
    parts = [cyl(0, 0, 0, 0.13, 0.16, bevel=0.012, verts=24)]
    for x, y, z in [(-0.06, 0.04, 0.4), (0.06, -0.05, 0.5),
                    (0.0, 0.1, 0.34), (-0.05, -0.08, 0.56)]:
        # 细茎从盆口斜着长向花头
        parts.append(cyl(x * 0.5, y * 0.5, 0.15, 0.006, z - 0.2, bevel=0.0, verts=6, mat="green"))
        # 花头：压扁白球当花瓣 + 小黄球当花心
        petal = sphere(x, y, z, 0.05)
        petal.scale = (1.0, 1.0, 0.55)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        parts.append(petal)
        parts.append(sphere(x, y, z + 0.012, 0.02))
    # 一两片贴盆的叶
    for a in (0.7, 3.6):
        leaf = sphere(math.cos(a) * 0.09, math.sin(a) * 0.09, 0.22, 0.032, mat="green")
        leaf.scale = (1.6, 0.8, 0.4)
        leaf.rotation_euler = (0, math.radians(18), a)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        parts.append(leaf)
    return parts


# ---------------------------------------------------------------- 2026-11-20 高级家具批 + 小物批
# 高级家具：展示柜要「贵」在内容物；茶几/梳妆台/床头柜全靠桌上摆件说故事
FURN_LUX = [
    ("fancyShelf", f_fancy_shelf, 1.13, 0.52),
    ("teaTreats", f_tea_treats, 1.14, 0.56),
    ("vanityGold", f_vanity_gold, 1.13, 0.52),
    ("coatRack", f_coat_rack, 0.5, 0.5),
    ("nightstandTall", f_nightstand_tall, 0.6, 0.6),
    ("bookshelfMini", f_bookshelf_mini, 0.5, 0.36),
    ("deskCastle", f_desk_castle, 1.74, 1.14),
    ("plantBloom", f_plant_bloom, 0.52, 0.52),
]

# 小物批只有 4 件，2×2 摆（ATLAS_COLS=2），避免 4×2 留空格惹生图瞎画
TRINKET2 = [
    ("fairyWand", f_fairy_wand, 0.4, 0.4),
    ("flowerDome", f_flower_dome, 0.4, 0.4),
    ("succulent", f_succulent, 0.4, 0.4),
    ("daisyPot", f_daisy_pot, 0.4, 0.4),
]

# id, 构造器, 视觉宽, 视觉深
# 地毯不进图集：它是贴地薄片，生图会把它画成有厚度的一块毯，边缘最难保形。
# 地毯交给引擎用矢量画（菱形 + 一圈花边就够），比生图准。
# 三套模型清单。build/split 用环境变量 ATLAS_SET 选：
#   furn（默认，家具）/ decor（地面摆件）/ trinket（小饰品）
FURN = [
    ("chair", f_chair, 0.54, 0.54),
    ("chairRev", f_chair_rev, 0.54, 0.54),
    ("armchair", f_armchair, 0.54, 0.54),
    ("bedWarm", lambda: f_bed(1.14, 1.74, 0.92), 1.14, 1.74),
    ("desk", f_desk, 1.14, 0.55),
    ("bookcase", f_bookcase, 1.13, 0.52),
    ("sofa", f_sofa, 1.74, 1.12),
    ("wardrobe", f_wardrobe, 1.13, 0.52),
]

# ---------------- 星月套专用：造型和粉色版不同 ----------------

def f_rug_cloud(w=1.7, d=1.7):
    """云朵形地毯：一圈小圆沿椭圆排布，中间一块圆底"""
    parts = [cyl(0, 0, 0, w * 0.4, 0.018, bevel=0.006, verts=48, mat="fabric")]
    n = 14
    for i in range(n):
        a = 2 * math.pi * i / n
        parts.append(cyl(math.cos(a) * w * 0.36, math.sin(a) * d * 0.36, 0,
                         w * 0.075, 0.018, bevel=0.006, verts=16, mat="fabric"))
    return parts


def f_rug_moon(w=1.15, d=1.15):
    """月牙形地毯：沿弧线排一圈小圆，中间挖空"""
    parts = []
    n = 12
    for i in range(n):
        t = math.pi * 0.15 + math.pi * 0.7 * i / (n - 1)
        r = w * 0.38
        parts.append(cyl(math.cos(t) * r, math.sin(t) * r - d * 0.1, 0,
                         w * 0.085, 0.018, bevel=0.005, verts=14, mat="fabric"))
    return parts


def f_rug_square_cloud(w=1.7, d=1.15, h=0.018):
    """云朵角方毯：四个角是圆的"""
    parts = [box(-w / 2 + 0.12, -d / 2 + 0.12, 0, w - 0.24, d - 0.24, h, bevel=0.01, mat="fabric")]
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(cyl(sx * (w / 2 - 0.12), sy * (d / 2 - 0.12), 0, 0.12, h, bevel=0.005, verts=20, mat="fabric"))
    return parts


def f_unicorn_curly(w=0.44, d=0.5):
    """卷毛独角兽：身体 + 一串小球做卷鬃毛 + 蓬松尾巴"""
    parts = []
    body = sphere(0, -0.03, 0.16, 0.15)
    body.scale = (1.2, 1.0, 0.95)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(body)
    parts.append(sphere(0, 0.15, 0.3, 0.115))
    # 卷鬃毛：沿脖子排一列小球
    for i in range(5):
        parts.append(sphere(-0.02 + i * 0.012, 0.06 - i * 0.05, 0.34 - i * 0.045, 0.055))
    # 蓬松尾巴
    for i, (dx, dz) in enumerate([(0, 0.0), (0.02, 0.05), (-0.02, 0.09)]):
        parts.append(sphere(dx, -0.19, 0.13 + dz, 0.065))
    bpy.ops.mesh.primitive_cone_add(radius1=0.03, radius2=0.006, depth=0.13, vertices=12, location=(0, 0.19, 0.44))
    parts.append(_finish(bpy.context.object, 0.004))
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(cyl(sx * 0.085, sy * 0.085, 0, 0.033, 0.1, verts=10))
    return parts


def f_bunny_lying(w=0.46, d=0.4):
    """侧躺的兔子：身体横躺、一只耳朵竖一只垂下"""
    parts = []
    body = sphere(0, -0.02, 0.1, 0.14)
    body.scale = (1.45, 1.0, 0.8)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(body)
    parts.append(sphere(0.16, 0.09, 0.13, 0.095))
    # 竖耳
    ear = sphere(0.2, 0.13, 0.24, 0.035)
    ear.scale = (1.0, 0.7, 2.2)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(ear)
    # 垂耳
    ear2 = sphere(0.1, 0.12, 0.17, 0.035)
    ear2.scale = (1.8, 0.7, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(ear2)
    # 后腿
    parts.append(sphere(-0.14, -0.05, 0.07, 0.075))
    return parts


def f_basket_handle(w=0.46, d=0.46):
    """带提手的圆篮：矮圆桶 + 半圆提手"""
    parts = [cyl(0, 0, 0, w / 2, 0.22, bevel=0.012, verts=28)]
    parts.append(cyl(0, 0, 0.2, w / 2 - 0.015, 0.02, bevel=0.006, verts=28, mat="fabric"))
    # 提手：沿半圆排一串小球
    for i in range(9):
        t = math.pi * i / 8
        parts.append(sphere(math.cos(t) * 0.2, 0, 0.22 + math.sin(t) * 0.16, 0.018))
    # 篮里的小熊
    parts.append(sphere(-0.04, 0.03, 0.28, 0.075))
    return parts


def f_tent_dome(w=1.0, d=1.0):
    """圆顶帐篷：半球顶 + 一圈门帘 + 顶尖小星"""
    parts = []
    parts.append(cyl(0, 0, 0, w * 0.46, 0.03, bevel=0.01, verts=32))
    dome = sphere(0, 0, 0.03, w * 0.46)
    dome.scale = (1.0, 1.0, 0.95)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(dome)
    # 门帘：正面一条竖向开口
    parts.append(box(-0.12, -w * 0.42, 0.02, 0.24, 0.06, 0.4, bevel=0.01, mat="fabric"))
    # 顶尖小星星
    parts.append(sphere(0, 0, 0.48, 0.04))
    return parts


DECOR = [
    ("rugRose", f_rug_round, 1.7, 1.7),
    ("rugLace", lambda: f_rug_round(1.15, 1.15), 1.15, 1.15),
    ("rugSquare", f_rug_square, 1.7, 1.15),
    ("plushUnicorn", f_plush_unicorn, 0.44, 0.5),
    ("plushBunny", f_plush_bunny, 0.4, 0.46),
    ("giftPile", f_gift_pile, 0.5, 0.5),
    ("basket", f_basket, 0.46, 0.46),
    ("tent", f_tent, 1.0, 1.0),
]

TRINKET = [
    ("crown", f_crown, 0.42, 0.42),
    ("crystalShoes", f_crystal_shoes, 0.5, 0.5),
    ("musicBox", f_music_box, 0.4, 0.4),
    ("bookStack", f_book_stack, 0.42, 0.42),
    ("chessBoard", f_chess_board, 0.44, 0.44),
    ("guitar", f_guitar, 0.4, 0.5),
    ("bouquet", f_bouquet, 0.4, 0.4),
    ("balletShoes", f_ballet_shoes, 0.4, 0.44),
]


# 星月套：造型和粉色版不同，所以单独一套模型
DECOR_BLUE = [
    ("rugRose", f_rug_cloud, 1.7, 1.7),
    ("rugLace", f_rug_moon, 1.15, 1.15),
    ("rugSquare", f_rug_square_cloud, 1.7, 1.15),
    ("plushUnicorn", f_unicorn_curly, 0.44, 0.5),
    ("plushBunny", f_bunny_lying, 0.46, 0.4),
    ("giftPile", f_gift_pile, 0.5, 0.5),
    ("basket", f_basket_handle, 0.46, 0.46),
    ("tent", f_tent_dome, 1.0, 1.0),
]

SETS = {"furn": FURN, "decor": DECOR, "trinket": TRINKET, "decorBlue": DECOR_BLUE,
        "furnLux": FURN_LUX, "trinket2": TRINKET2}

_CURRENT = [

]

FURNITURE = SETS[__import__("os").environ.get("ATLAS_SET", "furn")]
