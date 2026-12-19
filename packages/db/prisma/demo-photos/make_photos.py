"""Draws the demo product photos (backlog R3).

Plain, original illustrations made here with Pillow: a plate or a carton seen from above,
in flat colours. Nothing is copied from the web or from another business's menu, and no
person appears in any of them. The seed (`prisma/seed-photos.ts`) stores them in the
development photo store and lists them on the demo store's products.

Run from the repository root:  python packages/db/prisma/demo-photos/make_photos.py
Pillow is the only dependency. The output is deterministic (fixed random seeds).
"""

from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent
W, H = 800, 600

TABLE = (196, 160, 120)
TABLE_DARK = (176, 140, 102)
PLATE = (248, 247, 242)
PLATE_RIM = (226, 224, 216)


def table(seed: int, base=TABLE, grain=TABLE_DARK) -> Image.Image:
    rnd = random.Random(seed)
    img = Image.new("RGB", (W, H), base)
    d = ImageDraw.Draw(img)
    for y in range(0, H, 60):  # planks
        d.line([(0, y), (W, y)], fill=grain, width=3)
        for _ in range(6):
            x = rnd.randint(0, W)
            d.line([(x, y + 8), (x + rnd.randint(60, 200), y + 8 + rnd.randint(-4, 4))], fill=grain, width=1)
    return img


def plate(d: ImageDraw.ImageDraw, cx: int, cy: int, r: int) -> None:
    d.ellipse([cx - r - 10, cy - r + 4, cx + r + 14, cy + r + 18], fill=(150, 118, 86))  # shadow
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=PLATE_RIM)
    d.ellipse([cx - r + 26, cy - r + 26, cx + r - 26, cy + r - 26], fill=PLATE)


def blob(d: ImageDraw.ImageDraw, cx: int, cy: int, r: int, fill, seed: int, points: int = 14, wobble: float = 0.18) -> None:
    rnd = random.Random(seed)
    pts = []
    for i in range(points):
        a = 2 * math.pi * i / points
        rr = r * (1 + rnd.uniform(-wobble, wobble))
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    d.polygon(pts, fill=fill)


def dots(d: ImageDraw.ImageDraw, cx: int, cy: int, r: int, colours, n: int, size: int, seed: int) -> None:
    rnd = random.Random(seed)
    for _ in range(n):
        a = rnd.uniform(0, 2 * math.pi)
        rr = r * math.sqrt(rnd.random())
        x, y = cx + rr * math.cos(a), cy + rr * math.sin(a)
        s = rnd.randint(size // 2, size)
        d.ellipse([x - s, y - s * 0.7, x + s, y + s * 0.7], fill=rnd.choice(colours))


def pap_vleis(variant: int) -> Image.Image:
    img = table(10 + variant)
    d = ImageDraw.Draw(img)
    cx, cy = (400, 300) if variant == 0 else (420, 290)
    plate(d, cx, cy, 230)
    blob(d, cx - 70, cy - 10, 95, (250, 248, 236), seed=1 + variant)  # pap
    blob(d, cx - 80, cy - 20, 70, (255, 253, 245), seed=2 + variant)
    for i, (dx, dy) in enumerate([(70, -60), (110, 20), (60, 80)]):  # braai beef
        blob(d, cx + dx, cy + dy, 48, (120, 64, 38), seed=20 + i + variant, points=10, wobble=0.25)
        for k in range(4):
            d.line([(cx + dx - 30, cy + dy - 20 + k * 14), (cx + dx + 30, cy + dy - 30 + k * 14)], fill=(70, 36, 22), width=4)
    blob(d, cx + 20, cy + 120, 55, (150, 92, 48), seed=40 + variant, wobble=0.3)  # gravy
    if variant == 1:
        dots(d, cx - 40, cy + 130, 40, [(214, 60, 40), (240, 140, 40)], 30, 9, seed=7)  # a spoon of chakalaka
    return img


def chakalaka(variant: int) -> Image.Image:
    img = table(30 + variant)
    d = ImageDraw.Draw(img)
    cx, cy = 400, 300
    plate(d, cx, cy, 230)
    blob(d, cx + 60, cy, 110, (252, 250, 240), seed=3 + variant)  # rice
    dots(d, cx + 60, cy, 100, [(240, 238, 225), (230, 228, 214)], 220, 6, seed=4 + variant)
    blob(d, cx - 80, cy + 10, 105, (200, 72, 40), seed=5 + variant)  # relish
    dots(d, cx - 80, cy + 10, 95, [(225, 120, 40), (160, 40, 30), (240, 190, 60), (120, 150, 60)], 120, 10, seed=6 + variant)
    if variant == 1:
        d.ellipse([cx + 150, cy - 160, cx + 260, cy - 50], fill=(95, 150, 70))  # a sprig of green
    return img


def mogodu(variant: int) -> Image.Image:
    img = table(50 + variant)
    d = ImageDraw.Draw(img)
    cx, cy = 400, 300
    d.ellipse([cx - 210, cy - 190, cx + 230, cy + 230], fill=(150, 118, 86))
    d.ellipse([cx - 220, cy - 220, cx + 220, cy + 220], fill=(70, 74, 82))  # pot
    d.ellipse([cx - 190, cy - 190, cx + 190, cy + 190], fill=(180, 140, 90))  # broth
    rnd = random.Random(60 + variant)
    for _ in range(22):
        x, y = cx + rnd.randint(-140, 140), cy + rnd.randint(-140, 140)
        if (x - cx) ** 2 + (y - cy) ** 2 > 150**2:
            continue
        d.rounded_rectangle([x - 28, y - 18, x + 28, y + 18], radius=10, fill=(232, 222, 196))
        for k in range(-20, 24, 8):
            d.line([(x + k, y - 14), (x + k, y + 14)], fill=(205, 192, 160), width=2)
    return img


def walkie_talkies(variant: int) -> Image.Image:
    img = table(70 + variant)
    d = ImageDraw.Draw(img)
    cx, cy = 400, 300
    plate(d, cx, cy, 230)
    rnd = random.Random(80 + variant)
    for i in range(6):
        a = 2 * math.pi * i / 6 + 0.3
        x, y = cx + 100 * math.cos(a), cy + 100 * math.sin(a)
        blob(d, int(x), int(y), 34, (176, 96, 40), seed=90 + i, points=9, wobble=0.3)
        for t in range(3):  # grill marks
            d.line([(x - 22, y - 10 + t * 10), (x + 22, y - 18 + t * 10)], fill=(90, 44, 20), width=4)
    blob(d, cx, cy, 45, (232, 200, 90), seed=99)  # a lemon wedge's worth of sauce
    return img


def carton(label_colour, body_colour, seed: int) -> Image.Image:
    img = table(seed, base=(214, 206, 192), grain=(200, 192, 178))
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = 290, 110, 510, 520
    d.polygon([(x0 + 20, y1 + 10), (x1 + 30, y1 + 10), (x1 + 10, y0 + 40), (x0 + 40, y0 + 40)], fill=(170, 160, 146))  # shadow
    d.rectangle([x0, y0 + 60, x1, y1], fill=body_colour)
    d.polygon([(x0, y0 + 60), (x1, y0 + 60), (x1 - 40, y0), (x0 + 40, y0)], fill=tuple(max(c - 24, 0) for c in body_colour))
    d.rectangle([x0 + 80, y0 - 18, x1 - 80, y0 + 4], fill=(240, 240, 236))  # cap
    d.rounded_rectangle([x0 + 24, y0 + 170, x1 - 24, y0 + 330], radius=18, fill=label_colour)
    d.ellipse([x0 + 70, y0 + 205, x1 - 70, y0 + 295], fill=(250, 250, 246))
    return img


def glass(fill, seed: int) -> Image.Image:
    img = table(seed)
    d = ImageDraw.Draw(img)
    cx, cy = 400, 300
    d.ellipse([cx - 150, cy - 130, cx + 170, cy + 190], fill=(150, 118, 86))
    d.ellipse([cx - 160, cy - 160, cx + 160, cy + 160], fill=(232, 236, 238))
    d.ellipse([cx - 135, cy - 135, cx + 135, cy + 135], fill=fill)
    d.ellipse([cx - 90, cy - 110, cx - 30, cy - 70], fill=tuple(min(c + 18, 255) for c in fill))
    return img


PHOTOS = {
    "pap-vleis-1": lambda: pap_vleis(0),
    "pap-vleis-2": lambda: pap_vleis(1),
    "chakalaka-1": lambda: chakalaka(0),
    "chakalaka-2": lambda: chakalaka(1),
    "mogodu-1": lambda: mogodu(0),
    "walkie-talkies-1": lambda: walkie_talkies(0),
    "amasi-1": lambda: carton((40, 110, 170), (246, 246, 240), seed=110),
    "mageu-1": lambda: carton((214, 150, 40), (236, 228, 200), seed=120),
    "mageu-2": lambda: glass((232, 222, 190), seed=130),
}


def main() -> None:
    for name, draw in PHOTOS.items():
        img = draw().filter(ImageFilter.SMOOTH)
        img.save(OUT / f"{name}.jpg", "JPEG", quality=82, optimize=True)  # no EXIF: Pillow writes none here
        print(f"{name}.jpg  {(OUT / f'{name}.jpg').stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
