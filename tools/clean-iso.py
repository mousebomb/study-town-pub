"""按 alpha 做形态学开运算，清掉 i2i 在底色上留下的孤立小点；可选再叠一层剪影遮罩。

只动 alpha，不改颜色和尺寸，所以引擎锚点不受影响。

剪影遮罩（第二参数）是同一套几何的透明底渲染，行为是 **alpha 相乘**：
- i2i 自己画的投影、绿键残留都在剪影外面，会被乘成 0
- 剪影比实际画的物体略大时也不会露黑，因为物体自己的 alpha 本来就是 0

用法：
  uv run --offline --with pillow python tools/clean-iso.py <png> [mask.png]
"""
import sys
from PIL import Image, ImageChops, ImageFilter

# 半径 3 的 MinFilter 连做两次 ≈ 腐蚀 2px，再 MaxFilter 两次复原主体；
# 小于这个尺度的碎块在腐蚀阶段就消失了，不会回来。
ERODE = 2
DILATE = 2

# 剪影先向外放 4px 再相乘：i2i 常在轮廓外侧加帷幔、叶子这类装饰，
# 收得太紧会把它们裁掉；放宽之后仍能杀掉游离在外面的投影残渣。
MASK_DILATE = 4


def clean(path: str, mask_path: str | None = None) -> int:
    im = Image.open(path).convert('RGBA')
    alpha = im.getchannel('A')
    before = sum(1 for v in alpha.getdata() if v > 10)

    out = alpha
    for _ in range(ERODE):
        out = out.filter(ImageFilter.MinFilter(3))
    for _ in range(DILATE):
        out = out.filter(ImageFilter.MaxFilter(3))

    if mask_path:
        mask = Image.open(mask_path).convert('RGBA').getchannel('A')
        if mask.size != out.size:
            mask = mask.resize(out.size, Image.LANCZOS)
        for _ in range(MASK_DILATE):
            mask = mask.filter(ImageFilter.MaxFilter(3))
        mask = mask.filter(ImageFilter.GaussianBlur(0.8))
        out = ImageChops.multiply(out, mask)

    im.putalpha(out)
    im.save(path)
    after = sum(1 for v in out.getdata() if v > 10)
    return before - after


if len(sys.argv) > 2:
    clean(sys.argv[1], sys.argv[2])
    print(f'  {sys.argv[1].split("/")[-1]} 已按剪影收边')
else:
    for p in sys.argv[1:]:
        removed = clean(p)
        print(f'  {p.split("/")[-1]} 清理 {removed} 像素')
