"""从等角素材生商品缩略图。

  Blender --background --python tools/blender/make-thumbs.py -- <iso目录> <输出目录> [边长]

商品卡片上的图直接用房间里那张等角渲染，玩家看到什么样、买到手就是什么样，
比另外生一批「商品插画」更准，也省一次生图。

做法：读 webp → 按 alpha 算包围盒 → 裁掉透明边 → 缩放 → 存。
不裁边的话，720 的画布里家具只占中间一小块，缩到卡片尺寸后会小得看不清。
"""
import sys
import os
import json

import bpy
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
src_dir, out_dir = argv[0], argv[1]
size = int(argv[2]) if len(argv) > 2 else 256

# 商品 id → 等角素材文件名
PAIRS = {
    "furn-bed": "bedBasic",
    "furn-desk": "desk",
    "furn-chair": "chair",
    "furn-bookcase": "bookcase",
    "furn-sofa": "sofa",
    "furn-table": "teaTable",
    "furn-plant": "plant",
    "furn-lamp": "floorLamp",
    "furn-bed-warm": "bedWarm",
    "furn-bed-princess": "bedPrincess",
    "furn-bunk": "bunkBed",
    "furn-wardrobe": "wardrobe",
    "furn-vanity": "vanity",
    "furn-armchair": "armchair",
    "furn-shelf-tall": "shelfTall",
    "furn-bed-green": "bedGreen",
    "furn-desk-green": "deskGreen",
    "furn-bookcase-green": "bookcaseGreen",
    "furn-sofa-green": "sofaGreen",
    "furn-wardrobe-green": "wardrobeGreen",
    "decor-rug-rose": "rugRose",
    "decor-rug-lace": "rugLace",
    "decor-rug-square": "rugSquare",
    "decor-plush-unicorn": "plushUnicorn",
    "decor-plush-bunny": "plushBunny",
    "decor-gift": "giftPile",
    "decor-basket": "basket",
    "decor-tent": "tent",
    "trinket-crown": "crown",
    "trinket-crystalShoes": "crystalShoes",
    "trinket-musicBox": "musicBox",
    "trinket-bookStack": "bookStack",
    "trinket-chessBoard": "chessBoard",
    "trinket-guitar": "guitar",
    "trinket-bouquet": "bouquet",
    "trinket-balletShoes": "balletShoes",
    "decor-rug-rose-green": "rugRoseGreen",
    "decor-rug-square-green": "rugSquareGreen",
    "decor-rug-lace-green": "rugLaceGreen",
    "decor-plush-unicorn-green": "plushUnicornGreen",
    "decor-plush-bunny-green": "plushBunnyGreen",
    "decor-gift-green": "giftPileGreen",
    "decor-basket-green": "basketGreen",
    "decor-tent-green": "tentGreen",
    "decor-rug-rose-blue": "rugRoseBlue",
    "decor-rug-square-blue": "rugSquareBlue",
    "decor-rug-lace-blue": "rugLaceBlue",
    "decor-plush-unicorn-blue": "plushUnicornBlue",
    "decor-plush-bunny-blue": "plushBunnyBlue",
    "decor-gift-blue": "giftPileBlue",
    "decor-basket-blue": "basketBlue",
    "decor-tent-blue": "tentBlue",
    # 2026-11-20 高级家具批 + 小物批
    "furn-shelf-fancy": "fancyShelf",
    "furn-tea-treats": "teaTreats",
    "furn-vanity-gold": "vanityGold",
    "furn-coat-rack": "coatRack",
    "furn-nightstand-tall": "nightstandTall",
    "furn-bookshelf-mini": "bookshelfMini",
    "furn-desk-castle": "deskCastle",
    "furn-plant-bloom": "plantBloom",
    "trinket-fairy-wand": "fairyWand",
    "trinket-flower-dome": "flowerDome",
    "trinket-succulent": "succulent",
    "trinket-daisy": "daisyPot",
}

os.makedirs(out_dir, exist_ok=True)
made = []

for item_id, asset in PAIRS.items():
    path = os.path.join(src_dir, asset + ".webp")
    if not os.path.exists(path):
        print(f"THUMB_MISS {item_id} ← {asset}.webp")
        continue

    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)

    ys, xs = np.where(px[..., 3] > 0.05)
    if len(xs) == 0:
        print(f"THUMB_EMPTY {item_id}")
        bpy.data.images.remove(img)
        continue

    # 裁到内容，四周留 8% 余量，卡片上才不会顶到边
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    pad_x = max(2, int((x1 - x0) * 0.08))
    pad_y = max(2, int((y1 - y0) * 0.08))
    x0, x1 = max(0, x0 - pad_x), min(w - 1, x1 + pad_x)
    y0, y1 = max(0, y0 - pad_y), min(h - 1, y1 + pad_y)

    crop = px[y0:y1 + 1, x0:x1 + 1].copy()
    ch, cw = crop.shape[:2]

    # 等比缩放到正方形画布，居中放置，保持透明
    scale = size / max(cw, ch)
    tw, th = max(1, round(cw * scale)), max(1, round(ch * scale))

    tmp = bpy.data.images.new(f"t_{item_id}", cw, ch, alpha=True)
    tmp.pixels = crop.ravel()
    tmp.scale(tw, th)

    # 把小图贴到正方形画布中央
    small = np.array(tmp.pixels[:], dtype=np.float32).reshape(th, tw, 4)
    canvas = np.zeros((size, size, 4), dtype=np.float32)
    ox, oy = (size - tw) // 2, (size - th) // 2
    canvas[oy:oy + th, ox:ox + tw] = small

    out = bpy.data.images.new(f"thumb_{item_id}", size, size, alpha=True)
    out.pixels = canvas.ravel()
    png = os.path.join(out_dir, item_id + ".png")
    out.filepath_raw = png
    out.file_format = "PNG"
    out.save()

    webp = os.path.join(out_dir, item_id + ".webp")
    import subprocess
    subprocess.run(["cwebp", "-quiet", "-q", "90", "-alpha_q", "100", png, "-o", webp], check=True)
    os.remove(png)

    for i in (img, tmp, out):
        bpy.data.images.remove(i)
    made.append(item_id)

print("THUMB_META " + json.dumps({"count": len(made), "ids": made}))
print("THUMB_DONE")
