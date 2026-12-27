"""
Generate 1200x630 OGP PNG cards for MOUSE DECK and all supported brands.
Outputs:
  public/og/default.png
  public/og/brand-<slug>.png
"""
from __future__ import annotations

import json
import re
import subprocess
import tempfile
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SPECS_DIR = ROOT / 'specs'
BRAND_LOGOS_DIR = ROOT / 'public' / 'brand-logos'
BRAND_DIR = ROOT / 'public' / 'brand'
OG_DIR = ROOT / 'public' / 'og'
SYMBOL_PATH = BRAND_DIR / 'mouse-deck-symbol.png'
WORDMARK_PATH = BRAND_DIR / 'mouse-deck-wordmark.png'
LOCKUP_PATH = BRAND_DIR / 'mouse-deck-lockup.png'

W, H = 1200, 630


def discover_brands() -> list[tuple[str, str]]:
    """Auto-discover all supported brands from specs/*.json and match public/brand-logos/."""
    logo_by_slug: dict[str, str] = {}
    for p in sorted(BRAND_LOGOS_DIR.iterdir()):
        if p.is_file() and p.suffix.lower() in ('.svg', '.webp', '.png'):
            slug = re.sub(r'[^a-z0-9]', '', p.stem.lower())
            logo_by_slug.setdefault(slug, p.name)
    seen: set[str] = set()
    discovered: list[tuple[str, str]] = []
    for sp_path in sorted(SPECS_DIR.glob('*.json')):
        if sp_path.name == 'unverified-shared-dongles.json':
            continue
        with open(sp_path, encoding='utf-8') as f:
            sp = json.load(f)
        brand = str(sp.get('brand') or '').strip()
        if not brand:
            continue
        slug = re.sub(r'[^a-z0-9]', '', brand.lower())
        if slug in seen:
            continue
        seen.add(slug)
        if slug not in logo_by_slug:
            raise FileNotFoundError(f'Missing brand logo for "{brand}" (slug={slug}) in {BRAND_LOGOS_DIR}')
        discovered.append((slug, logo_by_slug[slug]))
    return discovered


BRANDS = discover_brands()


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
    return img


def render_svg_to_rgba(svg_path: Path) -> Image.Image:
    """Render SVG to transparent RGBA via @resvg/resvg-js-cli (fast & deterministic)."""
    with tempfile.TemporaryDirectory() as td:
        png_file = Path(td) / 'out.png'
        npx_cmd = 'npx.cmd' if subprocess.os.name == 'nt' else 'npx'
        subprocess.run(
            [npx_cmd, '--yes', '@resvg/resvg-js-cli', str(svg_path), str(png_file)],
            shell=False,
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        im = Image.open(png_file).convert('RGBA')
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


def load_trimmed_rgba(path: Path) -> Image.Image:
    im = Image.open(path).convert('RGBA')
    bbox = im.getbbox()
    return im.crop(bbox) if bbox else im


def generate_default_og() -> None:
    img = make_backdrop()

    symbol = load_trimmed_rgba(SYMBOL_PATH)
    sym_h = 228
    sym_w = max(1, int(round(symbol.width * (sym_h / symbol.height))))
    symbol_rs = symbol.resize((sym_w, sym_h), Image.Resampling.LANCZOS)

    wordmark = load_trimmed_rgba(WORDMARK_PATH)
    wm_h = 68
    wm_w = max(1, int(round(wordmark.width * (wm_h / wordmark.height))))
    wordmark_rs = wordmark.resize((wm_w, wm_h), Image.Resampling.LANCZOS)

    gap = 48
    total_h = sym_h + gap + wm_h
    top_y = (H - total_h) // 2 - 4
    img.alpha_composite(symbol_rs, ((W - sym_w) // 2, top_y))
    img.alpha_composite(wordmark_rs, ((W - wm_w) // 2, top_y + sym_h + gap))

    OG_DIR.mkdir(parents=True, exist_ok=True)
    out = OG_DIR / 'default.png'
    img.convert('RGB').save(out, 'PNG', optimize=True)
    print(f'Generated {out.relative_to(ROOT)}')


def generate_brand_og(slug: str, filename: str) -> None:
    img = make_backdrop()

    logo = load_brand_logo(filename)
    max_w, max_h = 780, 250
    scale = min(max_w / logo.width, max_h / logo.height)
    new_w = max(1, int(round(logo.width * scale)))
    new_h = max(1, int(round(logo.height * scale)))
    logo_resized = logo.resize((new_w, new_h), Image.Resampling.LANCZOS)

    lx = (W - new_w) // 2
    ly = (H - new_h) // 2 - 14
    img.alpha_composite(logo_resized, (lx, ly))

    # Official MOUSE DECK lockup attribution in bottom-right (subtle 62% opacity)
    lockup = load_trimmed_rgba(LOCKUP_PATH)
    lk_h = 34
    lk_w = max(1, int(round(lockup.width * (lk_h / lockup.height))))
    lockup_rs = lockup.resize((lk_w, lk_h), Image.Resampling.LANCZOS)
    arr = np.array(lockup_rs)
    arr[:, :, 3] = np.round(arr[:, :, 3].astype(np.float32) * 0.62).astype(np.uint8)
    lockup_muted = Image.fromarray(arr, 'RGBA')
    img.alpha_composite(lockup_muted, (W - 52 - lk_w, H - 44 - lk_h))

    out = OG_DIR / f'brand-{slug}.png'
    img.convert('RGB').save(out, 'PNG', optimize=True)
    print(f'Generated {out.relative_to(ROOT)} ({new_w}x{new_h})')


def tint_rgba(im: Image.Image, hex_rgb: tuple[int, int, int], opacity: float) -> Image.Image:
    """Colorize an RGBA mouse image with a clean silhouette tint preserving shading."""
    arr = np.array(im, dtype=np.float32)
    alpha = arr[:, :, 3]
    lum = (0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]) / 255.0
    # Boost dark surfaces slightly so silhouette contour stays crisp
    factor = 0.45 + 0.55 * lum
    out = np.zeros_like(arr)
    out[:, :, 0] = np.clip(hex_rgb[0] * factor, 0, 255)
    out[:, :, 1] = np.clip(hex_rgb[1] * factor, 0, 255)
    out[:, :, 2] = np.clip(hex_rgb[2] * factor, 0, 255)
    out[:, :, 3] = np.clip(alpha * opacity, 0, 255)
    return Image.fromarray(out.astype(np.uint8), 'RGBA')


def generate_finder_og() -> None:
    """Generate dedicated 1200x630 OGP card for MOUSE FINDER with real-scale overlay visual."""
    img = make_backdrop()
    draw = ImageDraw.Draw(img)

    # --- Right side: Real-scale comparison grid + overlaid mice ---
    grid_cx, grid_cy = 900, 318
    grid_w, grid_h = 460, 480
    gx0, gy0 = grid_cx - grid_w // 2, grid_cy - grid_h // 2
    gx1, gy1 = gx0 + grid_w, gy0 + grid_h

    # Radial-faded subtle grid layer
    grid_layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(grid_layer)
    step = 32
    for x in range(gx0, gx1 + 1, step):
        gdraw.line([(x, gy0), (x, gy1)], fill=(255, 255, 255, 22), width=1)
    for y in range(gy0, gy1 + 1, step):
        gdraw.line([(gx0, y), (gx1, y)], fill=(255, 255, 255, 22), width=1)

    # Fade grid smoothly toward edges
    yy, xx = np.mgrid[0:H, 0:W]
    gdx = (xx - grid_cx) / (grid_w * 0.52)
    gdy = (yy - grid_cy) / (grid_h * 0.52)
    gdist = np.clip(np.sqrt(gdx * gdx + gdy * gdy), 0.0, 1.0)
    gmask = np.clip(1.0 - gdist ** 2.4, 0.0, 1.0)
    g_arr = np.array(grid_layer, dtype=np.float32)
    g_arr[:, :, 3] *= gmask
    img.alpha_composite(Image.fromarray(g_arr.astype(np.uint8), 'RGBA'))

    # Vertical faint centerline + horizontal dashed #FF5500 alignment baseline
    line_layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ldraw = ImageDraw.Draw(line_layer)
    ldraw.line([(grid_cx, gy0 + 24), (grid_cx, gy1 - 24)], fill=(255, 255, 255, 28), width=1)
    for x in range(gx0 + 18, gx1 - 18, 14):
        ldraw.line([(x, grid_cy), (min(x + 7, gx1 - 18), grid_cy)], fill=(255, 85, 0, 165), width=2)
    img.alpha_composite(line_layer)

    # Overlaid real-scale top-down mice (512x512 pre-scaled at 3.2 px/mm)
    mice_dir = ROOT / 'public' / 'mouse-images'
    back_path = mice_dir / 'razer-deathadder-v4-pro-white.webp'
    front_path = mice_dir / 'lamzu-maya-x-eid1.webp'

    if back_path.exists():
        back_im = Image.open(back_path).convert('RGBA').resize((460, 460), Image.Resampling.LANCZOS)
        back_tinted = tint_rgba(back_im, (56, 189, 248), 0.58)
        img.alpha_composite(back_tinted, (grid_cx - 230, grid_cy - 230))

    if front_path.exists():
        front_im = Image.open(front_path).convert('RGBA').resize((460, 460), Image.Resampling.LANCZOS)
        f_arr = np.array(front_im, dtype=np.float32)
        f_arr[:, :, 3] = np.clip(f_arr[:, :, 3] * 0.94, 0, 255)
        img.alpha_composite(Image.fromarray(f_arr.astype(np.uint8), 'RGBA'), (grid_cx - 230, grid_cy - 230))

    # --- Left side: Brand lockup + MOUSE FINDER title + concise tagline ---
    left_x = 92

    # Subtle MOUSE DECK lockup at top-left
    lockup = load_trimmed_rgba(LOCKUP_PATH)
    lk_h = 28
    lk_w = max(1, int(round(lockup.width * (lk_h / lockup.height))))
    lockup_rs = lockup.resize((lk_w, lk_h), Image.Resampling.LANCZOS)
    lk_arr = np.array(lockup_rs)
    lk_arr[:, :, 3] = np.round(lk_arr[:, :, 3].astype(np.float32) * 0.65).astype(np.uint8)
    img.alpha_composite(Image.fromarray(lk_arr, 'RGBA'), (left_x, 96))

    # Main 2-line title: MOUSE / FINDER
    title_font = load_font(94, bold=True)
    sub_font = load_font(25, bold=False)
    draw = ImageDraw.Draw(img)
    draw.text((left_x - 3, 194), 'MOUSE', font=title_font, fill=(244, 244, 246, 255))
    draw.text((left_x - 3, 290), 'FINDER', font=title_font, fill=(244, 244, 246, 255))

    # Clean short #FF5500 accent rule
    draw.rectangle([left_x, 412, left_x + 56, 416], fill=(255, 85, 0, 255))

    # Concise subtitle
    draw.text(
        (left_x, 440),
        'Real-Scale Compare & Mouse Fitting',
        font=sub_font,
        fill=(161, 161, 170, 255),
    )

    OG_DIR.mkdir(parents=True, exist_ok=True)
    out = OG_DIR / 'finder.png'
    img.convert('RGB').save(out, 'PNG', optimize=True)
    print(f'Generated {out.relative_to(ROOT)}')


def main() -> None:
    generate_default_og()
    generate_finder_og()
    for slug, filename in BRANDS:
        generate_brand_og(slug, filename)

    # Build a 2-column preview sheet only if scratch directory exists
    qa_dir = ROOT / 'scripts'
    cards = ['default.png'] + [f'brand-{s}.png' for s, _ in BRANDS]
    cw, ch = 480, 252
    rows = (len(cards) + 1) // 2
    sheet = Image.new('RGB', (cw * 2 + 30, ch * rows + 10 * (rows + 1)), (8, 8, 10))
    for i, name in enumerate(cards):
        r, c = divmod(i, 2)
        im = Image.open(OG_DIR / name).resize((cw, ch), Image.Resampling.LANCZOS)
        sheet.paste(im, (10 + c * (cw + 10), 10 + r * (ch + 10)))
    qa_path = Path(tempfile.gettempdir()) / 'mouse_deck_og_cards_qa.png'
    sheet.save(qa_path)
    print(f'Saved QA sheet: {qa_path}')


if __name__ == '__main__':
    main()
