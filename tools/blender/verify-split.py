"""切分成品验收：逐件对照白膜，比覆盖率和接地高度。
覆盖率明显偏低 = 抠图吃掉了东西；高度差太多 = 生图画大/画小了没缩回来。

顺序必须用图集格序（ATLAS_SET 指定的清单），不能按文件名排序。

  ATLAS_SET=furnLux Blender --background --python tools/blender/verify-split.py -- \
    <白膜png> <切分目录> [cols]
"""
import sys
import os
import math
import numpy as np
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atlas_models import FURNITURE  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
clay_png, out_dir = argv[0], argv[1]
COLS = int(argv[2]) if len(argv) > 2 else 4
ROWS = math.ceil(len(FURNITURE) / COLS)

img = bpy.data.images.load(clay_png)
cw, ch = img.size
clay_px = np.array(img.pixels[:], dtype=np.float32).reshape(ch, cw, 4)
bpy.data.images.remove(img)
# 白膜格子宽高各自推导（竖长格批次的白膜不是方格）
clay_cw = cw // COLS
clay_ch = ch // ROWS
print(f"白膜 {cw}x{ch} 每格 {clay_cw}x{clay_ch}")

bad = 0
for i, (name, _b, _vw, _vd) in enumerate(FURNITURE):
    col, row = i % COLS, i // COLS
    cy0 = ch - (row + 1) * clay_ch
    cx0 = col * clay_cw
    cell = clay_px[cy0:cy0 + clay_ch, cx0:cx0 + clay_cw, 3]
    c_fg = cell > 0.3
    c_cov = c_fg.mean()
    cys = np.where(c_fg)[0]
    c_h = (cys.max() - cys.min() + 1) if len(cys) else 0

    p = os.path.join(out_dir, name + '.webp')
    if not os.path.exists(p):
        print(f"  {name:16s} 缺文件")
        bad += 1
        continue
    o = bpy.data.images.load(p)
    ow, oh = o.size
    px = np.array(o.pixels[:], dtype=np.float32).reshape(oh, ow, 4)
    bpy.data.images.remove(o)
    s_fg = px[..., 3] > 0.4
    s_cov = s_fg.mean()
    sys_ = np.where(s_fg)[0]
    s_h = (sys_.max() - sys_.min() + 1) if len(sys_) else 0

    # 高度换算到白膜同一尺度再比（白膜格高，不是格宽）
    ratio = s_h / (c_h * (oh / clay_ch)) if c_h else 0
    cov_ratio = s_cov / c_cov if c_cov else 0
    flag = ''
    if cov_ratio < 0.6 or ratio < 0.75 or ratio > 1.25:
        flag = '  <-- 异常'
        bad += 1
    print(f"  {name:16s} 覆盖 {s_cov:.3f} / 白膜 {c_cov:.3f} = {cov_ratio:.2f}"
          f"  高度比 {ratio:.2f}{flag}")
print(f"VERIFY {'FAIL' if bad else 'PASS'}（异常 {bad} 件）")
print("VERIFY_DONE")
