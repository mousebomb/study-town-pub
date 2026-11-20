"""快速体检一张图集：按格子统计 alpha 覆盖率，揪出空格 / 爆格 / 偏移。
用法：Blender --background --python tools/blender/check-atlas.py -- <png> <cols> <rows>
"""
import sys
import numpy as np
import bpy

argv = sys.argv[sys.argv.index("--") + 1:]
src, cols, rows = argv[0], int(argv[1]), int(argv[2])

img = bpy.data.images.load(src)
w, h = img.size
a = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
bpy.data.images.remove(img)

cell_w, cell_h = w // cols, h // rows
print(f"{src}  {w}x{h}  每格 {cell_w}x{cell_h}")
for row in range(rows):
    for col in range(cols):
        # 图集行序：build-atlas 把第一行画在画布顶部
        y0 = h - (row + 1) * cell_h
        x0 = col * cell_w
        cell = a[y0:y0 + cell_h, x0:x0 + cell_w, 3]
        fg = cell > 0.3
        cov = fg.mean()
        note = ""
        if cov < 0.01:
            note = "  <-- 空？"
        elif cov > 0.55:
            note = "  <-- 溢出？"
        else:
            ys, xs = np.where(fg)
            note = f"  bbox x[{xs.min()},{xs.max()}] y[{ys.min()},{ys.max()}]"
            if xs.min() < 8 or cell_w - xs.max() < 8 or ys.min() < 8 or cell_h - ys.max() < 8:
                note += "  <-- 贴边"
        print(f"  ({row},{col}) 覆盖 {cov:.3f}{note}")
print("CHECK_DONE")
