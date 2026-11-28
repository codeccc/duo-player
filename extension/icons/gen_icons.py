# 生成 Duo Player 扩展图标：暗色圆角底 + Netflix 红 ▶（与播放器内暗色红强调一致）
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
DARK = (23, 24, 28, 255)      # #17181c
RED = (229, 9, 20, 255)       # #e50914
RING = (229, 9, 20, 130)      # 半透明红描边


def make(size):
    s = size * 4  # 超采样
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pad = int(s * 0.04)
    rad = int(s * 0.22)
    d.rounded_rectangle([pad, pad, s - pad, s - pad], radius=rad, fill=DARK)
    bw = max(1, int(s * 0.025))
    d.rounded_rectangle([pad, pad, s - pad, s - pad], radius=rad, outline=RING, width=bw)
    # ▶ 三角形（光学居中，略偏右）
    cx = s * 0.52
    half_h = s * 0.20
    half_w = s * 0.17
    tri = [(cx - half_w * 0.85, s * 0.5 - half_h),
           (cx - half_w * 0.85, s * 0.5 + half_h),
           (cx + half_w, s * 0.5)]
    d.polygon(tri, fill=RED)
    return img.resize((size, size), Image.LANCZOS)


for sz in (16, 32, 48, 128):
    make(sz).save(os.path.join(HERE, "icon%d.png" % sz))
print("icons generated:", os.listdir(HERE))