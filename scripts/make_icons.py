"""Draw the toolbar icons into icons/: active (coloured) and disabled (grey).

Run from anywhere: python3 scripts/make_icons.py  (needs Pillow).
Shapes are drawn at 512 px, then scaled down so the small sizes stay smooth.
"""
from pathlib import Path

from PIL import Image, ImageDraw

SIZES = (16, 32, 48, 128)
OUT = Path(__file__).resolve().parent.parent / 'icons'

THEMES = {
    # background, receipt, receipt lines, badge, badge arrow
    'active': ('#714B67', '#FFFFFF', '#714B67', '#00A09D', '#FFFFFF'),
    'disabled': ('#9CA3AF', '#F3F4F6', '#9CA3AF', '#6B7280', '#F3F4F6'),
}


def draw(background, paper, ink, badge, arrow):
    s = 512
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, s - 1, s - 1), radius=112, fill=background)

    # Receipt with a zigzag tear at the bottom.
    left, right, top, bottom = 132, 348, 84, 392
    teeth = 6
    step = (right - left) / teeth
    outline = [(left, top), (right, top), (right, bottom)]
    for i in range(teeth):
        x = right - step * i
        outline += [(x - step / 2, bottom + 28), (x - step, bottom)]
    d.polygon(outline, fill=paper)
    for y, width in ((150, 150), (208, 110), (266, 150)):
        d.rounded_rectangle((left + 34, y, left + 34 + width, y + 26), radius=13, fill=ink)

    # "Load" badge: a circle with a down arrow.
    cx, cy, r = 372, 372, 104
    d.ellipse((cx - r - 16, cy - r - 16, cx + r + 16, cy + r + 16), fill=background)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=badge)
    d.rounded_rectangle((cx - 17, cy - 62, cx + 17, cy + 22), radius=17, fill=arrow)
    d.polygon([(cx - 58, cy + 2), (cx + 58, cy + 2), (cx, cy + 64)], fill=arrow)
    return img


def main():
    OUT.mkdir(exist_ok=True)
    for name, colours in THEMES.items():
        big = draw(*colours)
        for size in SIZES:
            big.resize((size, size), Image.LANCZOS).save(OUT / f'{name}-{size}.png')
    print(f'Wrote {len(THEMES) * len(SIZES)} icons to {OUT}')


if __name__ == '__main__':
    main()
