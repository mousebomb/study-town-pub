"""给已有家具图补描边，并清掉误留的纯黑块。

  Blender --background --python tools/blender/outline-iso.py -- <输入目录> <输出目录> [文件名...]

**不覆盖原文件**：输出到另一个目录，对比满意了再手动拷回 public/assets/iso。

为什么要单独跑：
  第一批家具（书桌、书架、沙发、床、落地灯、茶几、绿植）是在加勾线之前切的，
  和后面两批混在一起，房间里就一半有描边一半没有。

顺带处理纯黑：
  生图偶尔会在家具内部或边缘画一块纯黑（上下铺栏杆后面就有一块），
  Emission 之外的渲染里那是背景漏出来的错觉。这里把「近黑且被实心包围」的像素
  用邻域颜色迭代填掉——家具本身没有纯黑，填掉不会伤结构。
"""
import sys
import os

from collections import deque

import bpy
import numpy as np


def largest_component(mask):
    """只保留面积最大的连通块。

    生图常在格子边缘画浅色/亮色条纹，颜色和背景差得多，flood fill 吃不掉，
    切完就跟着家具一起留在图里（沙发右侧那条黄边就是这么来的）。
    这些条纹和家具本体在像素上不连通，按连通块一筛就干净了。
    """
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
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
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

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
# --no-outline：只清黑块和半透明残影，不描边。
# 已经有生图自带勾线的件（比如上下铺）只需要清黑块，再描一次会明显变粗。
DRAW_OUTLINE = "--no-outline" not in argv
# --punch-dark：把「画成深色、实际应该是空隙」的区域挖成透明。
# 生图会把上下铺两层之间、公主床帷幔之间这种空隙直接涂成深色，
# 看起来像个黑洞。这些地方本来就该透出背后的地板/墙。
PUNCH_DARK = "--punch-dark" not in []
PUNCH_THRESHOLD = 0.45
PUNCH_DARK = "--punch-dark" in argv
argv = [a for a in argv if a not in ("--no-outline", "--punch-dark")]
src_dir, out_dir = argv[0], argv[1]
names = argv[2:] or [f[:-5] for f in sorted(os.listdir(src_dir)) if f.endswith('.webp')]

OUTLINE = np.array([0.40, 0.28, 0.20], dtype=np.float32)
OUTLINE_MIX = 0.68

os.makedirs(out_dir, exist_ok=True)
made = []

for name in names:
    path = os.path.join(src_dir, name + '.webp')
    if not os.path.exists(path):
        print(f"OUTLINE_MISS {name}")
        continue

    img = bpy.data.images.load(path)
    w, h = img.size
    a = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)

    # ---- 0. 半透明残影先清掉 ----
    # 生图会在边缘留 alpha 0.2~0.6 的淡条形残影，在浅色卡片上看不出来，
    # 叠到深色背景上就是一道黄边。家具本体是实心的（alpha≈1），
    # 把阈值抬到 0.55 再归一化，残影就没了，边缘抗锯齿还能保住。
    a[..., 3] = np.clip((a[..., 3] - 0.55) / 0.45, 0.0, 1.0)
    solid = a[..., 3] > 0.5

    # ---- 0a. 去掉背景条纹：生图沿格子边缘画的纯黄/纯绿条，饱和度极高，
    #          家具本身都是低饱和的粉、木、奶油色，按饱和度一刀切很安全 ----
    rgb0 = a[..., :3]
    mx = rgb0.max(axis=2)
    mn = rgb0.min(axis=2)
    sat = np.where(mx > 1e-5, (mx - mn) / np.maximum(mx, 1e-5), 0.0)
    garish = solid & (sat > 0.62) & (mx > 0.88)
    if garish.sum() > 20:
        solid = solid & ~garish
        a[..., 3] = np.where(solid, a[..., 3], 0.0)
        print(f"OUTLINE_GARISH {name} 去掉 {int(garish.sum())} 个高饱和背景像素")

    # ---- 0b. 只留最大连通块 ----
    main = largest_component(solid)
    dropped = int(solid.sum() - main.sum())
    if dropped > 40:
        a[..., 3] = np.where(main, a[..., 3], 0.0)
        solid = main
        print(f"OUTLINE_TRIM {name} 去掉 {dropped} 个背景像素")

    # ---- 1. 清纯黑块 ----
    rgb = a[..., :3]
    dark = solid & (rgb.max(axis=2) < 0.06)
    if dark.any():
        good = solid & ~dark
        for _ in range(8):
            filled = np.where(good[..., None], rgb, 0.0)
            sumc = np.zeros_like(rgb)
            cnt = np.zeros((h, w), dtype=np.float32)
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                sumc += np.roll(filled, (dy, dx), axis=(0, 1))
                cnt += np.roll(good.astype(np.float32), (dy, dx), axis=(0, 1))
            fix = dark & (cnt > 0)
            rgb[fix] = sumc[fix] / cnt[fix][:, None]
            good = good | fix
            dark = dark & ~fix
            if not dark.any():
                break
        a[..., :3] = np.clip(rgb, 0, 1)
        print(f"OUTLINE_BLACK {name} 清掉 {int((solid & (a[..., :3].max(axis=2) < 0.06)).sum())} 个残留")

    # ---- 1b. 把「深色空隙」挖成透明 ----
    if PUNCH_DARK:
        lum = a[..., :3].max(axis=2)
        hole = (a[..., 3] > 0.5) & (lum < PUNCH_THRESHOLD)
        if hole.sum() > 50:
            # 只挖「被实心包围的内部空洞」，别把家具边缘的暗部也切掉
            inner = hole.copy()
            ring = np.zeros_like(inner)
            ring[1:-1, 1:-1] = (
                (a[1:-1, 1:-1, 3] > 0.5)
                & (a[2:, 1:-1, 3] > 0.5) & (a[:-2, 1:-1, 3] > 0.5)
                & (a[1:-1, 2:, 3] > 0.5) & (a[1:-1, :-2, 3] > 0.5)
            )
            inner = hole & ring
            a[..., 3] = np.where(inner, 0.0, a[..., 3])
            print(f"OUTLINE_PUNCH {name} 挖空 {int(inner.sum())} 个深色空隙像素")

    # ---- 1c. 透明区 RGB 填充（不是上色，是防渗黑）----
    # 透明像素的 RGB 默认是 (0,0,0)。图片被缩小或叠到合成层时，
    # 黑色会被插值到边缘，看起来就是一块黑边/黑洞。
    # 把透明区的 RGB 换成最近的实心色、alpha 保持 0：视觉上照样透明，
    # 但插值时带出来的是家具颜色，不会发黑。
    solid = a[..., 3] > 0.5
    rgb = a[..., :3]
    filled = solid.copy()
    for _ in range(40):
        f = np.where(filled[..., None], rgb, 0.0)
        sumc = np.zeros_like(rgb)
        cnt = np.zeros(filled.shape, dtype=np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sumc += np.roll(f, (dy, dx), axis=(0, 1))
            cnt += np.roll(filled.astype(np.float32), (dy, dx), axis=(0, 1))
        grow = (~filled) & (cnt > 0)
        if not grow.any():
            break
        rgb[grow] = sumc[grow] / cnt[grow][:, None]
        filled = filled | grow
    # 还没覆盖到的远端透明区填主色，避免残留 (0,0,0)
    if (~filled).any() and solid.any():
        rgb[~filled] = rgb[solid].mean(axis=0)
    a[..., :3] = np.clip(rgb, 0, 1)

    # ---- 2. 描边：剪影内侧三像素压深 ----
    solid = a[..., 3] > 0.5
    eroded = solid.copy()
    # 3px：和生图自带的勾线粗细对齐（2px 在房间里偏细，用户要求再加粗三成）
    for _ in range(3):
        e = eroded.copy()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            e &= np.roll(eroded, (dy, dx), axis=(0, 1))
        eroded = e
    ring = solid & ~eroded if DRAW_OUTLINE else None
    if ring is not None and ring.any():
        rgb = a[..., :3]
        rgb[ring] = rgb[ring] * (1 - OUTLINE_MIX) + OUTLINE * OUTLINE_MIX
        a[..., :3] = np.clip(rgb, 0, 1)

    out = bpy.data.images.new(f"o_{name}", w, h, alpha=True)
    out.pixels = a.ravel()
    png = os.path.join(out_dir, name + '.png')
    out.filepath_raw = png
    out.file_format = 'PNG'
    out.save()

    import subprocess
    webp = os.path.join(out_dir, name + '.webp')
    subprocess.run(['cwebp', '-quiet', '-q', '90', '-alpha_q', '100', png, '-o', webp], check=True)
    os.remove(png)

    for i in (img, out):
        bpy.data.images.remove(i)
    made.append(name)

print(f"OUTLINE_DONE {len(made)} → {out_dir}")
