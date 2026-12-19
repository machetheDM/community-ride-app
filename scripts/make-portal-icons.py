"""Draws the merchant portal's install icons (docs/ui/round-2-direction.md, "Installing").

A lettermark, white on the brand green from globals.css; no artwork from anywhere else.
The maskable icon keeps the letters inside the middle 60%, so a launcher's circle or
squircle never cuts them. Run from the repository root:

    python scripts/make-portal-icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

BRAND = (0x0B, 0x6B, 0x4B)  # --color-brand
WHITE = (0xFF, 0xFF, 0xFF)  # --color-on-ink
OUT = Path("apps/merchant-portal/public/icons")
FONT = Path("C:/Windows/Fonts/segoeuib.ttf")


def icon(size: int, letters_share: float, rounded: bool) -> Image.Image:
    scale = 4  # drawn large and reduced, for smooth edges
    big = size * scale
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    if rounded:
        draw.rounded_rectangle((0, 0, big - 1, big - 1), radius=int(big * 0.22), fill=BRAND)
    else:
        draw.rectangle((0, 0, big, big), fill=BRAND)
    font = ImageFont.truetype(str(FONT), int(big * letters_share))
    box = draw.textbbox((0, 0), "CR", font=font)
    w, h = box[2] - box[0], box[3] - box[1]
    draw.text(((big - w) / 2 - box[0], (big - h) / 2 - box[1]), "CR", font=font, fill=WHITE)
    return img.resize((size, size), Image.LANCZOS)


OUT.mkdir(parents=True, exist_ok=True)
icon(192, 0.42, True).save(OUT / "icon-192.png", optimize=True)
icon(512, 0.42, True).save(OUT / "icon-512.png", optimize=True)
icon(512, 0.30, False).save(OUT / "icon-maskable-512.png", optimize=True)
icon(180, 0.40, False).save(Path("apps/merchant-portal/src/app/apple-icon.png"), optimize=True)
print("icons written to", OUT)
