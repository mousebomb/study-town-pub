"""按格子切分 + 局域网 AI 抠图 + 等比缩放对齐。

  Blender --background --python tools/blender/split-grid.py -- <上色图集> <输出目录> [每格像素]

流程：
  1. 按图集固定网格裁（4×2，每格 720）
  2. 送局域网 `image.matting`（rembg-anime）抠图——比本地 flood fill 干净太多，
     它专门吃插画，边缘不会毛，也不会把淡色地毯当背景吃掉
  3. 等比缩放到白膜高度（保证房间里的大小对）
  4. 平移接地中心（保证落脚点对）

**不截断的关键**：缩放后要检查物件是否超出画布，超了就再缩一点。
之前直接缩放到目标尺寸、居中裁回 720，物件一旦放大过头就被切掉——
地毯一而再被切，就是这里出的问题。

抠图服务要先把图片上传成 asset，job 的 image 字段填 asset id；
轮询看 `state` 字段（不是 status），产物在 /v1/jobs/<id>/file/<filename>。
"""
import sys
import os
import json
import base64
import time
import urllib.request
import subprocess

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np

from atlas_models import FURNITURE  # noqa: E402

MB = 'http://192.168.50.8:8000'
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
src_color, out_dir = argv[0], argv[1]
cell = int(argv[2]) if len(argv) > 2 else 720
# 2026-11-20：竖长格支持（高件不再顶边被裁）。格宽是引擎比例基准必须传对，
# 格高可选、默认与格宽相等 = 完全旧行为
cell_h = int(argv[3]) if len(argv) > 3 else cell
CLAY = os.environ.get("ISO_CLAY")
NO_MATTING = "--no-matting" in argv
# 抠图变体：rembg-anime 专吃插画，但会把淡色/半透明件吃空（水晶鞋、芭蕾鞋、浅色地毯）；
# birefnet 是通用抠图，保形更稳。哪套用哪个由调用方给。
VARIANT = os.environ.get("MATTING_VARIANT", "rembg-anime")
# 捕获窗口右扩：生图偶尔把物件画得比白膜大，右缘溢出到隔壁格子，
# 按格子硬切就会留豁口（星月云朵毯/方格垫踩过）。给命中件向右多捕获
# 几十像素（伸进邻格与本格物件之间的空隙），matting 自然把背景去掉。
# 形如 '{"rugRose": 96}'，默认空 = 完全保持旧行为。
EXPAND = json.loads(os.environ.get("EXPAND_JSON", "{}"))

# 与 build-atlas.py 的 ATLAS_COLS 保持一致（小物批 2×2 用 2）
COLS = int(os.environ.get("ATLAS_COLS", "4"))
ROWS = -(-len(FURNITURE) // COLS)
IDS = [f[0] for f in FURNITURE]


def load_pixels(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    a = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    bpy.data.images.remove(img)
    return a


def save_png(arr, path):
    h, w = arr.shape[:2]
    img = bpy.data.images.new("tmp", w, h, alpha=True)
    img.pixels = arr.ravel()
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def matting(png_path):
    """送局域网抠图，返回透明 PNG 的路径；失败返回 None"""
    try:
        # 1. 上传
        boundary = '----mbai' + str(int(time.time() * 1000))
        with open(png_path, 'rb') as f:
            data = f.read()
        body = (
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="tile.png"\r\n'
            f'Content-Type: image/png\r\n\r\n'
        ).encode() + data + f'\r\n--{boundary}--\r\n'.encode()
        req = urllib.request.Request(f'{MB}/v1/assets', data=body,
                                     headers={'Content-Type': f'multipart/form-data; boundary={boundary}'},
                                     method='POST')
        asset = json.loads(urllib.request.urlopen(req, timeout=120).read())

        # 2. 提交任务
        params = {'image': asset['id']}
        if VARIANT == 'rembg-anime':
            params.update({'decontaminate': 'auto', 'edge_shrink': 1})
        payload = json.dumps({
            'capability': 'image.matting',
            'variant': VARIANT,
            'params': params,
        }).encode()
        req = urllib.request.Request(f'{MB}/v1/jobs', data=payload,
                                     headers={'Content-Type': 'application/json'}, method='POST')
        job = json.loads(urllib.request.urlopen(req, timeout=60).read())
        jid = job['id']

        # 3. 轮询（字段是 state）
        out_name = None
        for _ in range(60):
            time.sleep(1.5)
            st = json.loads(urllib.request.urlopen(f'{MB}/v1/jobs/{jid}', timeout=30).read())
            if st.get('state') in ('succeeded',):
                arts = st.get('artifacts') or []
                if arts:
                    out_name = os.path.basename(arts[0]['path'].replace('\\', '/'))
                break
            if st.get('state') in ('failed', 'error', 'canceled'):
                return None
        if not out_name:
            return None

        # 4. 下载
        dest = png_path.replace('.png', '_matte.png')
        with urllib.request.urlopen(f'{MB}/v1/jobs/{jid}/file/{out_name}', timeout=120) as r:
            open(dest, 'wb').write(r.read())
        return dest
    except Exception as e:
        print(f"  MATTE_FAIL {e}")
        return None


def resize_to(arr, tw, th):
    h, w = arr.shape[:2]
    ys = np.clip(((np.arange(th) + 0.5) * h / th).astype(int), 0, h - 1)
    xs = np.clip(((np.arange(tw) + 0.5) * w / tw).astype(int), 0, w - 1)
    return arr[ys][:, xs]


def strip_debris(fg):
    """清掉生图在格子边界画的装饰细线（matting 会把它当主体留下来）。
    判据：某列/行有足够内容，但两侧 4px 内的内容不到它的四成——
    真实零件不会细到只有 1~2px 还长达几十像素（仙女棒杆、琴弦这类
    真细件周围有连续多列同样粗细的内容，不会命中这个判据）。"""
    fg = fg.copy()
    h, w = fg.shape
    colcnt = fg.sum(axis=0)
    for x in np.where(colcnt > 60)[0]:
        lo, hi = max(0, x - 4), min(w, x + 5)
        around = colcnt[lo:hi].sum() - colcnt[x]
        if around < colcnt[x] * 0.4:
            fg[:, x] = False
    rowcnt = fg.sum(axis=1)
    for y in np.where(rowcnt > 60)[0]:
        lo, hi = max(0, y - 4), min(h, y + 5)
        around = rowcnt[lo:hi].sum() - rowcnt[y]
        if around < rowcnt[y] * 0.4:
            fg[y, :] = False
    return fg


color = load_pixels(src_color)
ch, cw = color.shape[:2]
clay = load_pixels(CLAY) if CLAY and os.path.exists(CLAY) else None

os.makedirs(out_dir, exist_ok=True)
made = []

for i, name in enumerate(IDS):
    col = i % COLS
    row = i // COLS
    y0 = ch - (row + 1) * cell_h
    x0 = col * cell
    # 右扩窗口捞溢出部分；x1 越界（col 已是最后一列）直接判尺寸不对跳过
    ext = int(EXPAND.get(name, 0))
    x1 = min(cw, x0 + cell + ext)
    tile = color[y0:y0 + cell_h, x0:x1].copy()
    if tile.shape[0] != cell_h or tile.shape[1] != cell + ext:
        print(f"CUT_WARN {name} 尺寸不对")
        continue

    # ---- 1. 抠图 ----
    fg = None
    if not NO_MATTING:
        tmp = os.path.join(out_dir, f"_{name}_raw.png")
        save_png(tile, tmp)
        matted = matting(tmp)
        if matted:
            a = load_pixels(matted)
            if a.shape[:2] == tile.shape[:2]:
                tile = a
                fg = tile[..., 3] > 0.4
            os.remove(tmp)
            if os.path.exists(matted):
                os.remove(matted)
    if fg is None:
        # 本地兜底：只在抠图服务不可用时才用
        fg = tile[..., 3] > 0.4 if tile[..., 3].mean() < 0.95 else np.ones((cell_h, cell), bool)
        tile[..., 3] = np.where(fg, 1.0, 0.0)
    # 细线清理要在对齐之前：边界装饰线不滤掉，会把包围盒和接地中心算歪
    fg = strip_debris(fg)

    if not fg.any():
        print(f"CUT_EMPTY {name}")
        continue

    # ---- 2. 等比缩放到白膜高度 ----
    if clay is not None:
        # 白膜格子的宽高各自按列数/行数推导（竖长格批次的白膜不是方格）
        clay_cw = clay.shape[1] // COLS
        clay_ch = clay.shape[0] // ROWS
        cy0 = clay.shape[0] - (row + 1) * clay_ch
        cx0 = col * clay_cw
        cys, cxs = np.where(clay[cy0:cy0 + clay_ch, cx0:cx0 + clay_cw, 3] > 0.3)
        sys_, sxs_ = np.where(fg)
        if len(cxs):
            # 横竖两个换算系数：白膜格 → 切分格。正常批次两者相等（同源画布等比缩放）
            k = cell / clay_cw
            k_v = cell_h / clay_ch
            h_c = (cys.max() - cys.min() + 1) * k_v
            h_s = sys_.max() - sys_.min() + 1
            sc = h_c / h_s if h_s > 4 else 1.0

            # 缩放后物件不能超出画布 —— 之前就是这里没检查，地毯被切掉
            obj_w = (sxs_.max() - sxs_.min() + 1) * sc
            obj_h = (sys_.max() - sys_.min() + 1) * sc
            if obj_w > cell * 0.97 or obj_h > cell_h * 0.97:
                sc *= min(cell * 0.97 / obj_w, cell_h * 0.97 / obj_h)

            if abs(sc - 1.0) > 0.02:
                # 窗口可能非方形（右扩捞豁口），宽高各自按 sc 缩，不能压成方形
                ntw = max(8, int(round(tile.shape[1] * sc)))
                nth = max(8, int(round(tile.shape[0] * sc)))
                tile = resize_to(tile, ntw, nth)
                fg = tile[..., 3] > 0.4
                # 居中放回格子画布（格子可以是竖长方形）
                canvas = np.zeros((cell_h, cell, 4), dtype=np.float32)
                fg_canvas = np.zeros((cell_h, cell), dtype=bool)
                ox, oy = (cell - ntw) // 2, (cell_h - nth) // 2
                sx0, sy0 = max(0, ox), max(0, oy)
                sx1, sy1 = min(cell, ox + ntw), min(cell_h, oy + nth)
                canvas[sy0:sy1, sx0:sx1] = tile[sy0 - oy:sy1 - oy, sx0 - ox:sx1 - ox]
                fg_canvas[sy0:sy1, sx0:sx1] = fg[sy0 - oy:sy1 - oy, sx0 - ox:sx1 - ox]
                tile, fg = canvas, fg_canvas
                sys_, sxs_ = np.where(fg)

            # ---- 3. 平移接地中心 ----
            s_cx = (sxs_.min() + sxs_.max()) / 2
            s_gy = sys_.min()
            c_cx = ((cxs.min() + cxs.max()) / 2) * k
            c_gy = cys.min() * k_v
            dx = int(round(c_cx - s_cx))
            dy = int(round(c_gy - s_gy))
            if dx or dy:
                tile = np.roll(np.roll(tile, dy, axis=0), dx, axis=1)
                fg = np.roll(np.roll(fg, dy, axis=0), dx, axis=1)
                if dx > 0:
                    fg[:, :dx] = False
                elif dx < 0:
                    fg[:, dx:] = False
                if dy > 0:
                    fg[:dy, :] = False
                elif dy < 0:
                    fg[dy:, :] = False

    # 缩放/平移步骤会从 tile 的 alpha 重新取 fg，细线会跟着复活，落盘前再滤一次
    fg = strip_debris(fg)
    tile[..., 3] = np.where(fg, tile[..., 3], 0.0)

    # ---- 4. 透明区 RGB 用邻近色填满，缩小时不渗黑 ----
    solid = tile[..., 3] > 0.4
    rgb = tile[..., :3]
    filled = solid.copy()
    for _ in range(40):
        f = np.where(filled[..., None], rgb, 0.0)
        sumc = np.zeros_like(rgb)
        cnt = np.zeros(filled.shape, dtype=np.float32)
        for dy_, dx_ in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sumc += np.roll(f, (dy_, dx_), axis=(0, 1))
            cnt += np.roll(filled.astype(np.float32), (dy_, dx_), axis=(0, 1))
        grow = (~filled) & (cnt > 0)
        if not grow.any():
            break
        rgb[grow] = sumc[grow] / cnt[grow][:, None]
        filled = filled | grow
    if (~filled).any() and solid.any():
        rgb[~filled] = rgb[solid].mean(axis=0)
    tile[..., :3] = np.clip(rgb, 0, 1)

    png = os.path.join(out_dir, name + ".png")
    save_png(tile, png)
    webp = os.path.join(out_dir, name + ".webp")
    subprocess.run(["cwebp", "-quiet", "-q", "90", "-alpha_q", "100", png, "-o", webp], check=True)
    os.remove(png)
    made.append(name)
    print(f"  OK {name}")

print("SPLIT_META " + json.dumps({"cell": cell, "count": len(made), "ids": made}))
print("SPLIT_DONE")
