"""Build the Kasi Move pamphlets: screenshots, PDFs and page previews.

    python make.py                      # PDFs and previews from what is in img/
                                        # + print/ copies with real numbers, if contacts.local.json exists
    python make.py --screens <folder>   # first re-cut img/ from a folder of app screenshots

Needs Pillow, PyMuPDF (`fitz`) and Google Chrome or Microsoft Edge. The pages use Geist,
shipped in fonts/ (SIL Open Font License), so they print the same on any machine.

The screenshots come from the app running locally on fictional demo data. Every rand
amount on them is covered, because fares and delivery prices are not set yet and a
printed amount would read as a promise. The one exception is the decided R500 owed limit. The cut list below says exactly what
each committed image is, so it can be cut again from fresh screenshots.
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from collections import Counter
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
IMG = HERE / "img"
PREVIEW = HERE / "preview"
PAMPHLETS = ["drivers", "delivery"]

# name -> (source file under --screens, crop box, boxes around each rand amount to cover)
# Boxes are generous; the covered area is the tight box around the ink inside each one.
CUTS: dict[str, tuple[str, tuple[int, int, int, int], list[tuple[int, int, int, int]]]] = {
    # Drivers
    "driver-home": ("after/driver-02-home.png", (0, 0, 780, 1240), []),
    "driver-request": ("flows/03-ride-driver-request.png", (0, 0, 780, 1095), [(540, 755, 725, 830)]),
    "driver-complete": ("flows/06-ride-driver-complete.png", (0, 0, 780, 1095), [(540, 910, 725, 985)]),
    # The R500.00 owed limit stays visible: it is decided (OWED_LIMIT_RANDS) and the page prints it.
    # The balance above it is a demo amount and stays covered.
    "driver-fees": ("after/driver-04-earnings.png", (38, 804, 743, 1016), [(65, 888, 220, 940)]),
    "events-passenger": ("after/customer-06-events.png", (0, 0, 780, 790), [(55, 380, 107, 412)]),
    # Delivery
    "customer-code": ("flows/08-order-customer-code.png", (0, 0, 780, 715), []),
    "customer-progress": ("flows/11-order-customer-delivered.png", (0, 0, 780, 1060), []),
    "portal-new-order": ("flows/04-order-merchant-new.png", (0, 0, 760, 412), [(668, 200, 748, 228), (668, 230, 748, 258), (280, 334, 372, 366)]),
    "rider-available": ("flows/06-order-rider-available.png", (0, 0, 780, 812), [(560, 440, 722, 497)]),
    "rider-code": ("flows/09-order-rider-code.png", (0, 1300, 780, 1688), []),
}

# Never cut from these: they show a demo phone number, and the demo numbers fall in real
# South African mobile ranges (bbb brief, section 11).
NEVER = ("sign-in", "profile", "04-ride-driver-accepted", "portal-01")


def _background(region: Image.Image) -> tuple[int, int, int]:
    w, h = region.size
    edge = [region.getpixel((x, 0)) for x in range(w)] + [region.getpixel((x, h - 1)) for x in range(w)]
    edge += [region.getpixel((0, y)) for y in range(h)] + [region.getpixel((w - 1, y)) for y in range(h)]
    return Counter(edge).most_common(1)[0][0]


def cover_amount(im: Image.Image, box: tuple[int, int, int, int], pad: int = 5) -> None:
    """Cover the ink inside `box` with a quiet pill a shade darker than what is behind it."""
    region = im.crop(box)
    bg = _background(region)
    w, h = region.size
    xs, ys = [], []
    for y in range(h):
        for x in range(w):
            p = region.getpixel((x, y))
            if sum(abs(p[i] - bg[i]) for i in range(3)) > 60:
                xs.append(x)
                ys.append(y)
    if not xs:
        raise SystemExit(f"No amount found in {box}: check the cut list against the screenshot")
    x0, y0 = box[0] + min(xs) - pad, box[1] + min(ys) - pad
    x1, y1 = box[0] + max(xs) + pad, box[1] + max(ys) + pad
    fill = tuple(round(c * 0.9 + 20 * 0.1) for c in bg)
    ImageDraw.Draw(im).rounded_rectangle((x0, y0, x1, y1), radius=min(12, (y1 - y0) // 2), fill=fill)


def cut(screens: Path) -> None:
    IMG.mkdir(exist_ok=True)
    for name, (source, crop, amounts) in CUTS.items():
        if any(word in source for word in NEVER):
            raise SystemExit(f"{source} shows a phone number; do not use it")
        im = Image.open(screens / source).convert("RGB")
        for box in amounts:
            cover_amount(im, box)
        im.crop(crop).save(IMG / f"{name}.png", optimize=True)
        print(f"img/{name}.png  from {source}, {len(amounts)} amount(s) covered")


def browser() -> str:
    for candidate in (
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        shutil.which("chrome") or "",
        shutil.which("google-chrome") or "",
        shutil.which("msedge") or "",
    ):
        if candidate and Path(candidate).exists():
            return candidate
    raise SystemExit("No Chrome or Edge found to print the PDFs")


def pdf(name: str) -> Path:
    """Print through print.mjs: Chrome's --print-to-pdf switch ignores @page size."""
    out = HERE / f"{name}.pdf"
    result = subprocess.run(
        ["node", str(HERE / "print.mjs"), browser(), str(HERE / f"{name}.html"), str(out)],
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise SystemExit(f"Printing {name}.html failed:\n{result.stderr}")
    print(f"{out.name}  written")
    return out


def preview(path: Path, dpi: int = 110) -> None:
    import fitz  # PyMuPDF

    PREVIEW.mkdir(exist_ok=True)
    doc = fitz.open(path)
    sides = ["outside", "inside"]
    for i, page in enumerate(doc):
        side = sides[i] if i < len(sides) else f"page-{i + 1}"
        target = PREVIEW / f"{path.stem}-{side}.png"
        page.get_pixmap(dpi=dpi).save(target)
        w_mm, h_mm = page.rect.width / 72 * 25.4, page.rect.height / 72 * 25.4
        print(f"preview/{target.name}  {w_mm:.0f} x {h_mm:.0f} mm")
    if len(doc) != 2:
        raise SystemExit(f"{path.name} has {len(doc)} pages; a tri-fold has 2")


def derive() -> None:
    """Images cut from the committed ones. The shop portal's sidebar still says the app's
    working name, Community Ride, so the pamphlets use the orders area only."""
    with Image.open(IMG / "portal-new-order.png") as im:
        im.crop((240, 0, im.width, im.height)).save(IMG / "portal-orders.png")


CONTACTS = HERE / "contacts.local.json"
PRINT = HERE / "print"


def print_copies() -> None:
    """The public repository keeps phone numbers as placeholders (the owner's decision,
    19 December 2026). On the owner's laptop, contacts.local.json holds the real ones, and
    this writes print/<name>.pdf with them filled in. Both are git-ignored.

    contacts.local.json: {"phasha_phone": "+27 ...", "vathi_phone": "+27 ...", "dm_phone": "+27 ..."}
    """
    if not CONTACTS.exists():
        print("contacts.local.json not found: only the placeholder PDFs were made")
        return
    import json
    import re

    import segno  # pip install segno

    contacts = json.loads(CONTACTS.read_text(encoding="utf-8"))
    PRINT.mkdir(exist_ok=True)
    for name in PAMPHLETS:
        html = (HERE / f"{name}.html").read_text(encoding="utf-8")

        def number(match: re.Match) -> str:
            return contacts[match.group(1)]

        def qr(match: re.Match) -> str:
            digits = re.sub(r"\D", "", contacts[match.group(1)])
            code = segno.make(f"https://wa.me/{digits}", error="m")
            return f'<div>{code.svg_inline(dark="#111417", light="#ffffff", border=1, scale=1, omitsize=True)}</div>'

        html = re.sub(r'<span class="ph" data-fill="(\w+)">[^<]*</span>', number, html)
        html = re.sub(r'<div class="qr-ph" data-fill-qr="(\w+)">[^<]*</div>', qr, html)
        html = html.replace("<head>", '<head>\n<base href="../">', 1)
        page = PRINT / f"{name}.html"
        page.write_text(html, encoding="utf-8")
        out = PRINT / f"{name}.pdf"
        result = subprocess.run(
            ["node", str(HERE / "print.mjs"), browser(), str(page), str(out)], capture_output=True, text=True
        )
        if result.returncode != 0:
            raise SystemExit(f"Printing print/{name}.html failed:\n{result.stderr}")
        print(f"print/{out.name}  written, with real numbers (not committed)")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--screens", type=Path, help="folder of app screenshots to cut img/ from")
    args = parser.parse_args()
    if args.screens:
        cut(args.screens)
    derive()
    for name in PAMPHLETS:
        preview(pdf(name))
    print_copies()


if __name__ == "__main__":
    sys.exit(main())
