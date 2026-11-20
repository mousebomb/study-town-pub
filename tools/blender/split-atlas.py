"""把生图图集切成分件素材，并把每件摆正到「图片中心 = 占地中心」。

由 tools/split-atlas.mjs 调用：
  Blender --background --python tools/blender/split-atlas.py -- <生图png> <白膜png> <输出目录> [每格像素]

为什么不能按固定格子直接切：
  生图模型会把每件家具挪动几个百分点，按格子硬切就会切掉一部分。
  这里用白膜当配准基准——白膜里「格子中心 = 占地中心」是精确的，
  只要把生图里每件的包围盒中心对到白膜包围盒中心，偏移就抵消了。

为什么用 flood fill 去背而不是白膜剪影：
  生图会把家具放大 30~60%，白膜剪影套不住，硬套会削掉一圈。
  flood fill 从格子边缘出发吃掉背景，家具内部的奶油白不连通边缘，不会被误伤。
"""
import sys
import os
import json
import subprocess
from collections import deque

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np

from atlas_models import FURNITURE  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
src_color, src_clay, out_dir = argv[0], argv[1], argv[2]
cell = int(argv[3]) if len(argv) > 3 else 720

COLS = 4
CLAY_CELL = 960
# 家具清单来自 atlas_models，改模型时不用再同步两个地方
IDS = [f[0] for f in FURNITURE]


def load_pixels(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    a = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    bpy.data.images.remove(img)
    return a


def flood_background(rgb, tol=0.24):
    """从四边出发，把连通的「背景色」像素标成背景。返回 True = 前景。

    判据不用「接近纯白」，改用「与四边采样色的色差」：
    生图的背景经常是带一点米黄/浅粉的白，纯白阈值会把这种底色漏掉，
    结果家具旁边留一条浅色残带。
    """
    h, w = rgb.shape[:2]
    edges = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    bg = np.median(edges, axis=0)
    near_white = np.abs(rgb - bg).max(axis=2) < tol
    vis = np.zeros((h, w), dtype=bool)
    q = deque()

    def seed(y, x):
        if near_white[y, x] and not vis[y, x]:
            vis[y, x] = True
            q.append((y, x))

    for x in range(w):
        seed(0, x)
        seed(h - 1, x)
    for y in range(h):
        seed(y, 0)
        seed(y, w - 1)

    while q:
        y, x = q.popleft()
        if y > 0:
            seed(y - 1, x)
        if y < h - 1:
            seed(y + 1, x)
        if x > 0:
            seed(y, x - 1)
        if x < w - 1:
            seed(y, x + 1)
    return ~vis


def largest_component(mask):
    """取面积最大的连通块：生图里家具会溢出到隔壁格子，
    按格子硬切就会把邻居的一角带进来。只保留最大那块即可。"""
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


def bbox_center(mask):
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return None
    return (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2


def resize_nn(a, w, h):
    ys = np.clip(((np.arange(h) + 0.5) * a.shape[0] / h).astype(int), 0, a.shape[0] - 1)
    xs = np.clip(((np.arange(w) + 0.5) * a.shape[1] / w).astype(int), 0, a.shape[1] - 1)
    return a[ys][:, xs]


def bbox(mask):
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return None
    return int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())


def resize_region(img, out_w, out_h):
    """最近邻重采样。gen 的家具会被放大 30~60%，必须按白膜比例缩回来，
    否则图片进引擎后比占格大一圈，拖拽时就会看到明显的错位。"""
    h, w = img.shape[:2]
    ys = np.clip(((np.arange(out_h) + 0.5) * h / out_h).astype(int), 0, h - 1)
    xs = np.clip(((np.arange(out_w) + 0.5) * w / out_w).astype(int), 0, w - 1)
    return img[ys][:, xs]


def ground_center(mask):
    """接地中心：包围盒的水平中点 + 底边。

    为什么不用包围盒中心：家具是向上长的，包围盒中心会随高度上下漂，
    而且生图里的高度未必和白膜一致，一换算就是几十像素的误差。
    接地线是家具唯一贴着地面的地方，最稳。
    """
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return None
    return (xs.min() + xs.max()) / 2, ys.min()


color = load_pixels(src_color)
ch, cw = color.shape[:2]
clay = load_pixels(src_clay)
clay_mask = clay[..., 3] > 0.3

# 去背：自带 alpha 就直接用，否则 flood fill
if color[..., 3].mean() < 0.95:
    fg = color[..., 3] > 0.5
    print("CUT_MODE 自带 alpha")
else:
    fg = flood_background(color[..., :3])
    print("CUT_MODE flood fill，前景 %.1f%%" % (fg.mean() * 100))

# 用白膜格子中心当「占地中心」，把生图里每件的包围盒中心配准过去
scale = cell / CLAY_CELL
out_h, out_w = cell, cell
tiles = []

k = cell / CLAY_CELL  # 白膜坐标 → 输出坐标

for i, name in enumerate(IDS):
    col = i % COLS
    row = i // COLS
    # Blender 像素原点在左下，图集第 0 行在最上面
    cy0 = clay.shape[0] - (row + 1) * CLAY_CELL
    cx0 = col * CLAY_CELL
    clay_cell = largest_component(clay_mask[cy0:cy0 + CLAY_CELL, cx0:cx0 + CLAY_CELL])
    cb = bbox(clay_cell)
    if cb is None:
        print(f"CUT_WARN {name} 白膜里没有前景，跳过")
        continue

    sy0 = ch - (row + 1) * cell
    sx0 = col * cell
    cell_fg = fg[sy0:sy0 + cell, sx0:sx0 + cell]
    cell_main = largest_component(cell_fg)
    sb = bbox(cell_main)
    if sb is None:
        print(f"CUT_WARN {name} 生图里没有前景，跳过")
        continue

    # 必须等比缩放：宽高各自缩放会把家具压扁/拉长，等角关系直接崩掉。
    # 取两个方向里较小的比例，保证缩完不超出白膜的包围盒。
    cw, chh = cb[1] - cb[0] + 1, cb[3] - cb[2] + 1
    gw, gh = sb[1] - sb[0] + 1, sb[3] - sb[2] + 1
    kk = min((cw * k) / gw, (chh * k) / gh)
    tw = max(2, int(round(gw * kk)))
    th = max(2, int(round(gh * kk)))

    # 从生图里取这一件的包围盒，缩放到白膜尺寸
    region = color[sy0 + sb[2]:sy0 + sb[3] + 1, sx0 + sb[0]:sx0 + sb[1] + 1]
    region_fg = cell_main[sb[2]:sb[3] + 1, sb[0]:sb[1] + 1]
    scaled = resize_region(region, tw, th)
    scaled_fg = resize_region(region_fg.astype(np.float32)[..., None], tw, th)[..., 0] > 0.5

    # 输出画布：让缩放块的「接地中心」落在白膜接地中心的对应位置
    gx_out = (cb[0] + cb[1]) / 2 * k
    gy_out = cb[2] * k
    px = int(round(gx_out - tw / 2))
    py = int(round(gy_out))

    tile = np.zeros((out_h, out_w, 4), dtype=np.float32)
    tile_fg = np.zeros((out_h, out_w), dtype=bool)

    tx0 = max(0, px)
    ty0 = max(0, py)
    tx1 = min(out_w, px + tw)
    ty1 = min(out_h, py + th)
    if tx1 > tx0 and ty1 > ty0:
        tile[ty0:ty1, tx0:tx1] = scaled[ty0 - py:ty1 - py, tx0 - px:tx1 - px]
        tile_fg[ty0:ty1, tx0:tx1] = scaled_fg[ty0 - py:ty1 - py, tx0 - px:tx1 - px]

    # 白膜剪影兜底：生图常在格子边缘留一圈浅色条纹，flood fill 吃不干净
    # （颜色接近背景）。离白膜剪影太远的地方一定是背景，直接切掉。
    # 位置按白膜 bbox 精确换算，不能按生图 bbox——那会把整件切掉。
    guard = largest_component(clay_mask[cy0:cy0 + CLAY_CELL, cx0:cx0 + CLAY_CELL])
    if guard.any():
        cw_g, ch_g = cb[1] - cb[0] + 1, cb[3] - cb[2] + 1
        crop = guard[cb[2]:cb[2] + ch_g, cb[0]:cb[0] + cw_g]
        tw_c = max(1, int(round(cw_g * k)))
        th_c = max(1, int(round(ch_g * k)))
        sg = resize_nn(crop.astype(np.float32), tw_c, th_c) > 0.5
        gs = np.zeros((out_h, out_w), dtype=bool)
        px_c = int(round(cb[0] * k))
        py_c = int(round(cb[2] * k))
        gx0, gy0 = max(0, px_c), max(0, py_c)
        gx1, gy1 = min(out_w, px_c + tw_c), min(out_h, py_c + th_c)
        if gx1 > gx0 and gy1 > gy0:
            gs[gy0:gy1, gx0:gx1] = sg[gy0 - py_c:gy1 - py_c, gx0 - px_c:gx1 - px_c]
        # 向外放宽：生图会把家具放大 30~60%，留够余量才不会被切到
        # 兜底 mask 外扩 80px：生图常把物件画得比白模大一圈，
        # 45px 会削掉边缘（蓝色那套的圆毯就被切掉了一块）
        for _ in range(80):
            gs = gs | np.roll(gs, 1, 0) | np.roll(gs, -1, 0) | np.roll(gs, 1, 1) | np.roll(gs, -1, 1)
        tile_fg = tile_fg & gs

    tile[..., 3] = tile_fg.astype(np.float32)
    tiles.append((name, tile))

# 勾线：剪影内侧压一圈深色细线，赛璐珞那种感觉。
# 生图出来的东西颜色都偏浅偏粉，挤在一起分不清边界，勾一道线立刻有轮廓。
OUTLINE = np.array([0.42, 0.30, 0.22], dtype=np.float32)
OUTLINE_MIX = 0.55

# 边缘平滑 + 去白边
for name, tile in tiles:
    a = tile[..., 3]
    a = (a + np.roll(a, 1, 0) + np.roll(a, -1, 0) + np.roll(a, 1, 1) + np.roll(a, -1, 1)) / 5
    tile[..., 3] = np.clip(a, 0, 1)

    solid = tile[..., 3] > 0.5
    for _ in range(3):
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
    tile[..., :3] = np.clip(tile[..., :3], 0, 1)

    # 1.5px 内描边：先腐蚀两次求内边界，再把那圈颜色往深棕压
    solid = tile[..., 3] > 0.5
    eroded = solid.copy()
    for _ in range(2):
        e = eroded.copy()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            e &= np.roll(eroded, (dy, dx), axis=(0, 1))
        eroded = e
    ring = solid & ~eroded
    if ring.any():
        rgb = tile[..., :3]
        rgb[ring] = rgb[ring] * (1 - OUTLINE_MIX) + OUTLINE * OUTLINE_MIX
        tile[..., :3] = np.clip(rgb, 0, 1)

os.makedirs(out_dir, exist_ok=True)
made = []
for name, tile in tiles:
    tile_img = bpy.data.images.new(name, out_w, out_h, alpha=True)
    tile_img.pixels = tile.ravel()
    png = os.path.join(out_dir, name + ".png")
    tile_img.filepath_raw = png
    tile_img.file_format = "PNG"
    tile_img.save()
    bpy.data.images.remove(tile_img)

    webp = os.path.join(out_dir, name + ".webp")
    subprocess.run(["cwebp", "-quiet", "-q", "90", "-alpha_q", "100", png, "-o", webp], check=True)
    os.remove(png)
    made.append(name)

print("SPLIT_META " + json.dumps({"cell": cell, "count": len(made), "ids": made}))
print("SPLIT_DONE")
