"""Draw docs/social-preview.png (1280x640) for GitHub's social preview.

Run: python3 scripts/make_social_preview.py  (needs Pillow). Upload the result
in the repository Settings > General > Social preview.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from make_icons import THEMES, draw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / 'social-preview.png'
TITLE = 'pos-demo-seeder'
TAGLINE = ['Load Odoo POS demo data into any runbot', 'or local Odoo in one click.']
FOOTER = 'Chrome extension · printers · payments · employees · India · UrbanPiper'


def font(size, bold=False):
    names = ['DejaVuSans-Bold.ttf' if bold else 'DejaVuSans.ttf']
    for directory in ('/usr/share/fonts/truetype/dejavu', '/usr/share/fonts/dejavu', '/Library/Fonts'):
        for name in names:
            path = Path(directory) / name
            if path.exists():
                return ImageFont.truetype(str(path), size)
    return ImageFont.load_default(size)


def fitted(lines, size, max_width, bold=False):
    """Largest font, from size down, where every line fits in max_width."""
    while size > 12:
        f = font(size, bold)
        if all(f.getlength(line) <= max_width for line in lines):
            return f
        size -= 2
    return font(size, bold)


def main():
    width, height = 1280, 640
    image = Image.new('RGB', (width, height), '#2A1F28')
    d = ImageDraw.Draw(image)
    d.rectangle((0, height - 12, width, height), fill='#00A09D')

    logo = draw(*THEMES['active']).resize((260, 260), Image.LANCZOS)
    image.paste(logo, (90, 170), logo)

    x = 400
    max_width = width - x - 70
    d.text((x, 185), TITLE, font=fitted([TITLE], 76, max_width, bold=True), fill='#FFFFFF')
    tagline_font = fitted(TAGLINE, 38, max_width)
    for i, line in enumerate(TAGLINE):
        d.text((x, 295 + i * 50), line, font=tagline_font, fill='#E9DDE6')
    d.text((x, 420), FOOTER, font=fitted([FOOTER], 24, max_width), fill='#B9A6B4')

    OUT.parent.mkdir(exist_ok=True)
    image.save(OUT, optimize=True)
    print(f'Wrote {OUT} ({OUT.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
