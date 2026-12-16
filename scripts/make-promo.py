#!/usr/bin/env python3
"""Generate Yandex Games promo assets: icon, cover and 16:9 screenshots.

Usage: python3 scripts/make-promo.py [--shots DIR]
  --shots DIR  folder with raw 1280x800 gameplay screenshots (optional; skipped if missing)
"""
import math
import os
import random
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "promo")
SHOTS_OUT = os.path.join(OUT, "screenshots")
KEYART = os.path.join(ROOT, "public", "generated", "menu-keyart.jpg")
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_SERIF = "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"

SHOT_MAP = {
    "6c02d77e850fdae8.png": "01-colony-build.jpg",
    "46e6595d529d973c.png": "02-research.jpg",
    "96fca4f7a713f5b7.png": "03-night-pause.jpg",
}


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def vertical_gradient(size, top, bottom):
    w, h = size
    img = Image.new("RGB", size)
    d = ImageDraw.Draw(img)
    for y in range(h):
        d.line([(0, y), (w, y)], fill=lerp(top, bottom, y / max(1, h - 1)))
    return img


def draw_pine(d, x, base, height, width, color):
    trunk_w = max(3, int(width * 0.14))
    d.rectangle([x - trunk_w // 2, base - height * 0.18, x + trunk_w // 2, base], fill=color)
    tiers = 3
    for i in range(tiers):
        t = i / tiers
        y_bottom = base - height * (0.12 + 0.27 * i)
        y_top = base - height * (0.48 + 0.26 * i)
        half = width * (0.5 - 0.11 * i)
        d.polygon([(x, y_top), (x - half, y_bottom), (x + half, y_bottom)], fill=color)


def make_icon():
    size = 512
    img = vertical_gradient((size, size), (12, 34, 38), (30, 74, 66)).convert("RGBA")

    # warm sun glow behind the horizon
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    cx, cy = 340, 190
    for r, a in [(190, 26), (150, 40), (118, 60), (92, 90)]:
        gd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(244, 162, 60, a))
    glow = glow.filter(ImageFilter.GaussianBlur(18))
    img = Image.alpha_composite(img, glow)

    d = ImageDraw.Draw(img)
    sun_r = 72
    d.ellipse([cx - sun_r, cy - sun_r, cx + sun_r, cy + sun_r], fill=(250, 186, 84, 255))
    d.ellipse([cx - sun_r * 0.72, cy - sun_r * 0.78, cx + sun_r * 0.56, cy + sun_r * 0.5], fill=(255, 214, 132, 130))

    # distant mountain ridge
    ridge = (18, 48, 52, 255)
    d.polygon([(0, 330), (70, 268), (140, 312), (230, 250), (310, 306), (390, 262), (460, 310), (512, 280), (512, 512), (0, 512)], fill=ridge)

    # rolling ground
    ground = (10, 26, 28, 255)
    d.ellipse([-160, 360, 680, 720], fill=ground)

    # pines
    rnd = random.Random(7)
    for x, h, w in [(70, 190, 120), (150, 140, 96), (430, 180, 112), (500, 130, 84)]:
        draw_pine(d, x, 470, h, w, (8, 22, 24, 255))

    # central beacon tower with amber lantern
    bx = 256
    d.polygon([(bx - 34, 452), (bx - 16, 236), (bx + 16, 236), (bx + 34, 452)], fill=(22, 44, 44, 255))
    d.polygon([(bx - 22, 236), (bx, 190), (bx + 22, 236)], fill=(28, 56, 54, 255))
    d.line([(bx - 26, 360), (bx + 26, 360)], fill=(40, 74, 70, 255), width=5)
    d.line([(bx - 18, 290), (bx + 18, 290)], fill=(40, 74, 70, 255), width=5)
    lantern = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ld = ImageDraw.Draw(lantern)
    for r, a in [(54, 60), (34, 110)]:
        ld.ellipse([bx - r, 232 - r, bx + r, 232 + r], fill=(255, 176, 70, a))
    lantern = lantern.filter(ImageFilter.GaussianBlur(10))
    img = Image.alpha_composite(img, lantern)
    d = ImageDraw.Draw(img)
    d.ellipse([bx - 13, 219, bx + 13, 245], fill=(255, 208, 116, 255))
    d.rectangle([bx - 16, 206, bx + 16, 212], fill=(16, 34, 34, 255))

    # campfire embers
    for ex, ey, er in [(160, 430, 5), (350, 438, 4), (330, 420, 3), (186, 448, 3)]:
        d.ellipse([ex - er, ey - er, ex + er, ey + er], fill=(255, 180, 80, 220))

    # rounded corners mask + thin amber frame
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size - 1, size - 1], radius=96, fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    od = ImageDraw.Draw(out)
    od.rounded_rectangle([6, 6, size - 7, size - 7], radius=92, outline=(232, 168, 74, 255), width=8)

    os.makedirs(OUT, exist_ok=True)
    out.save(os.path.join(OUT, "icon-512.png"))
    out.resize((256, 256), Image.LANCZOS).save(os.path.join(OUT, "icon-256.png"))
    out.resize((64, 64), Image.LANCZOS).save(os.path.join(ROOT, "public", "favicon.png"))
    print("icon: public/promo/icon-512.png, icon-256.png, public/favicon.png")


def make_cover():
    src = Image.open(KEYART).convert("RGB")
    w, h = src.size  # 1280x720

    def crop_ratio(ratio):
        tw, th = w, int(round(w / ratio))
        if th > h:
            th = h
            tw = int(round(h * ratio))
        left = (w - tw) // 2
        top = (h - th) // 2
        return src.crop((left, top, left + tw, top + th))

    # 800x470 cover
    c1 = crop_ratio(800 / 470).resize((800, 470), Image.LANCZOS)
    c1.save(os.path.join(OUT, "cover-800x470.jpg"), quality=90, optimize=True)

    # 1920x1080 hero cover with title
    c2 = src.resize((1920, 1080), Image.LANCZOS).convert("RGBA")
    shade = Image.new("RGBA", (1920, 1080), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shade)
    for y in range(1080):
        a = int(150 * max(0.0, (y - 560) / 520) ** 1.3)
        sd.line([(0, y), (1920, y)], fill=(6, 16, 18, a))
    c2 = Image.alpha_composite(c2, shade)
    d = ImageDraw.Draw(c2)
    title_font = ImageFont.truetype(FONT_SERIF, 150)
    sub_font = ImageFont.truetype(FONT_BOLD, 38)
    tag_font = ImageFont.truetype(FONT_BOLD, 30)
    title = "ОКРАИНА"
    tw = d.textbbox((0, 0), title, font=title_font)
    tx = 96
    ty = 700
    d.text((tx + 5, ty + 6), title, font=title_font, fill=(0, 0, 0, 190))
    d.text((tx, ty), title, font=title_font, fill=(244, 200, 120, 255))
    d.rectangle([tx + 4, ty + 168, tx + 470, ty + 174], fill=(232, 168, 74, 255))
    d.text((tx + 4, ty + 194), "КОЛОНИЯ НА КРАЮ МИРА", font=sub_font, fill=(236, 232, 220, 255))
    d.text((tx + 4, ty + 252), "Стройте · Исследуйте · Обороняйтесь", font=tag_font, fill=(170, 200, 190, 255))
    c2.convert("RGB").save(os.path.join(OUT, "cover-1920x1080.jpg"), quality=90, optimize=True)
    print("cover: public/promo/cover-800x470.jpg, cover-1920x1080.jpg")


def make_screenshots(shots_dir):
    os.makedirs(SHOTS_OUT, exist_ok=True)
    if not shots_dir or not os.path.isdir(shots_dir):
        print("screenshots: source folder %r missing, keeping existing files" % shots_dir)
        return
    for src_name, dst_name in SHOT_MAP.items():
        p = os.path.join(shots_dir, src_name)
        if not os.path.isfile(p):
            print("screenshots: missing", p)
            continue
        im = Image.open(p).convert("RGB")
        w, h = im.size
        if abs(w / h - 16 / 9) > 0.01:
            tw = w
            th = int(round(w * 9 / 16))
            if th > h:
                th = h
                tw = int(round(h * 16 / 9))
            top = min(max(0, 60), h - th)
            left = (w - tw) // 2
            im = im.crop((left, top, left + tw, top + th))
        im = im.resize((1280, 720), Image.LANCZOS)
        im.save(os.path.join(SHOTS_OUT, dst_name), quality=88, optimize=True)
        print("screenshot:", dst_name, im.size)


def main():
    shots_dir = "/vercel/sandbox/.mini/screenshots"
    if "--shots" in sys.argv:
        shots_dir = sys.argv[sys.argv.index("--shots") + 1]
    os.makedirs(OUT, exist_ok=True)
    make_icon()
    make_cover()
    make_screenshots(shots_dir)


if __name__ == "__main__":
    main()
