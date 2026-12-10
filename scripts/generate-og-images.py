"""
Generate 1200x630 OGP PNG cards for MOUSE DECK and all supported brands.
Outputs:
  public/og/default.png
  public/og/brand-<slug>.png
"""
from __future__ import annotations

import base64
import subprocess
import tempfile
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
BRAND_LOGOS_DIR = ROOT / 'public' / 'brand-logos'
OG_DIR = ROOT / 'public' / 'og'
APP_ICON_PATH = ROOT / 'src-tauri' / 'icons' / 'icon.png'

W, H = 1200, 630

BRANDS = [
    ('lamzu', 'lamzu.webp'),
    ('attackshark', 'attack-shark.webp'),
    ('wlmouse', 'wlmouse.svg'),
    ('endgamegear', 'endgame-gear.webp'),
    ('atk', 'atk.webp'),
    ('vxe', 'vxe.webp'),
]


def load_font(size: int, bold: bool = True) -> ImageFont.FreeTypeFont:
    candidates = [
        r'C:\Windows\Fonts\bahnschrift.ttf',
        r'C:\Windows\Fonts\segoeuib.ttf' if bold else r'C:\Windows\Fonts\segoeui.ttf',
        r'C:\Windows\Fonts\arialbd.ttf',
    ]
    for path in candidates:
        if Path(path).exists():
            font = ImageFont.truetype(path, size)
            if 'bahnschrift' in path.lower():
                try:
                    font.set_variation_by_axes([700 if bold else 400, 100])
                except Exception:
                    pass
            return font
    return ImageFont.load_default()


def make_backdrop() -> Image.Image:
    """Dark #111113 canvas with subtle radial center glow and thin #FF5500 top accent."""
    yy, xx = np.mgrid[0:H, 0:W]
    dx = (xx - W * 0.5) / (W * 0.55)
    dy = (yy - H * 0.48) / (H * 0.65)
    dist = np.clip(np.sqrt(dx * dx + dy * dy), 0.0, 1.0)
    glow = (1.0 - dist) ** 2.2

    r = np.clip(17 + glow * 15, 0, 255).astype(np.uint8)
    g = np.clip(17 + glow * 15, 0, 255).astype(np.uint8)
    b = np.clip(19 + glow * 19, 0, 255).astype(np.uint8)
    bg = np.stack([r, g, b], axis=2)

    img = Image.fromarray(bg, 'RGB').convert('RGBA')
    draw = ImageDraw.Draw(img)
    # Subtle top accent bar (#FF5500)
    draw.rectangle([0, 0, W, 4], fill=(255, 85, 0, 255))
    # Very subtle inner border
    draw.rectangle([28, 28, W - 29, H - 29], outline=(255, 255, 255, 18), width=1)
    return img


def render_svg_to_rgba(svg_path: Path, width: int = 1000, height: int = 300) -> Image.Image:
    """Render SVG to transparent RGBA via headless Microsoft Edge (exact browser rendering)."""
    svg_b64 = base64.b64encode(svg_path.read_bytes()).decode('ascii')
    html = f"""<!doctype html>
<html><body style="margin:0;padding:0;background:transparent;width:{width}px;height:{height}px;display:flex;align-items:center;justify-content:center;overflow:hidden;">
<img src="data:image/svg+xml;base64,{svg_b64}" style="max-width:{width - 20}px;max-height:{height - 20}px;object-fit:contain;" />
</body></html>"""
    edge_paths = [
        r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
        r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
    ]
    edge = next((p for p in edge_paths if Path(p).exists()), None)
    if not edge:
        raise RuntimeError('Microsoft Edge not found for SVG rasterization')

    with tempfile.TemporaryDirectory() as td:
        html_file = Path(td) / 'render.html'
        png_file = Path(td) / 'out.png'
        html_file.write_text(html, encoding='utf-8')
        subprocess.run(
            [
                edge,
                '--headless=new',
                '--disable-gpu',
                '--default-background-color=00000000',
                f'--window-size={width},{height}',
                f'--screenshot={png_file}',
                html_file.as_uri(),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        im = Image.open(png_file).convert('RGBA')
        # Trim transparent margins
        bbox = im.getbbox()
        return im.crop(bbox) if bbox else im


def load_brand_logo(filename: str) -> Image.Image:
    path = BRAND_LOGOS_DIR / filename
    if path.suffix.lower() == '.svg':
        return render_svg_to_rgba(path)
    im = Image.open(path).convert('RGBA')
    bbox = im.getbbox()
    return im.crop(bbox) if bbox else im


def draw_tracked_text(
    draw: ImageDraw.ImageDraw,
    text: str,
    font: ImageFont.FreeTypeFont,
    center_x: int,
    y: int,
    fill: tuple[int, int, int, int],
    tracking: int = 8,
) -> None:
    widths = [draw.textbbox((0, 0), ch, font=font)[2] for ch in text]
    total_w = sum(widths) + tracking * max(0, len(text) - 1)
    x = center_x - total_w // 2
    for ch, cw in zip(text, widths):
        draw.text((x, y), ch, font=font, fill=fill)
        x += cw + tracking


def load_clean_app_icon(size: int) -> Image.Image:
    """Load MOUSE DECK app icon and gently blend its outer black corners into dark canvas."""
    icon = Image.open(APP_ICON_PATH).convert('RGBA').resize((size, size), Image.Resampling.LANCZOS)
    return icon


def generate_default_og() -> None:
    img = make_backdrop()
    draw = ImageDraw.Draw(img)

    icon = load_clean_app_icon(240)
    ix = (W - icon.width) // 2
    iy = 128
    img.paste(icon, (ix, iy), icon)

    title_font = load_font(72, bold=True)
    draw_tracked_text(draw, 'MOUSE DECK', title_font, W // 2, iy + icon.height + 34, (244, 244, 246, 255), tracking=12)

    OG_DIR.mkdir(parents=True, exist_ok=True)
    out = OG_DIR / 'default.png'
    img.convert('RGB').save(out, 'PNG', optimize=True)
    print(f'Generated {out.relative_to(ROOT)}')


def generate_brand_og(slug: str, filename: str) -> None:
    img = make_backdrop()
    draw = ImageDraw.Draw(img)

    logo = load_brand_logo(filename)
    max_w, max_h = 780, 250
    scale = min(max_w / logo.width, max_h / logo.height)
    new_w = max(1, int(round(logo.width * scale)))
    new_h = max(1, int(round(logo.height * scale)))
    logo_resized = logo.resize((new_w, new_h), Image.Resampling.LANCZOS)

    lx = (W - new_w) // 2
    ly = (H - new_h) // 2 - 14
    img.paste(logo_resized, (lx, ly), logo_resized)

    # Subtle MOUSE DECK attribution badge in bottom-right
    mini_icon = load_clean_app_icon(34)
    badge_font = load_font(22, bold=True)
    label = 'MOUSE DECK'
    bbox = draw.textbbox((0, 0), label, font=badge_font)
    text_w = bbox[2] - bbox[0]
    text_h = bbox[3] - bbox[1]
    pad_right = 52
    pad_bottom = 44
    tx = W - pad_right - text_w
    ty = H - pad_bottom - text_h - 4
    img.paste(mini_icon, (tx - mini_icon.width - 10, ty - 5), mini_icon)
    draw.text((tx, ty), label, font=badge_font, fill=(142, 142, 154, 255))

    out = OG_DIR / f'brand-{slug}.png'
    img.convert('RGB').save(out, 'PNG', optimize=True)
    print(f'Generated {out.relative_to(ROOT)} ({new_w}x{new_h})')


def main() -> None:
    generate_default_og()
    for slug, filename in BRANDS:
        generate_brand_og(slug, filename)

    # Build a 2-column preview sheet in scratch for visual QA
    scratch = Path(r'C:\Users\datto\.gemini\antigravity\brain\0b486749-030b-47ed-b3b6-2a46b999f4c7\scratch')
    cards = ['default.png'] + [f'brand-{s}.png' for s, _ in BRANDS]
    cw, ch = 480, 252
    rows = (len(cards) + 1) // 2
    sheet = Image.new('RGB', (cw * 2 + 30, ch * rows + 10 * (rows + 1)), (8, 8, 10))
    for i, name in enumerate(cards):
        r, c = divmod(i, 2)
        im = Image.open(OG_DIR / name).resize((cw, ch), Image.Resampling.LANCZOS)
        sheet.paste(im, (10 + c * (cw + 10), 10 + r * (ch + 10)))
    qa_path = scratch / 'og_cards_qa.png'
    sheet.save(qa_path)
    print(f'Saved QA sheet: {qa_path}')


if __name__ == '__main__':
    main()
