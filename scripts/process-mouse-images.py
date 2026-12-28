#!/usr/bin/env python3
"""
Unified MOUSE DECK top-down mouse image processor & QA gate.

Implements the strict standards in .agents/rules/mouse-deck.md (Section 4):
  1. Background removal via rembg (isnet-general-use) + largest connected component (scipy.ndimage.label)
  2. Preserves original intact RGB; white/two-tone shell protection via pure-white exterior flood + binary_fill_holes
     (optional --mask-ref <dark-model.webp> to borrow crisp contour mask for white/perforated models)
  3. 2px outer rim white-halo decontamination via distance_transform_edt
  4. Optional wired-only cable retention (42-65px visible cable with smooth 35-40% tip fade; body-only scaling)
  5. Real-scale normalization: dimensionsMm.length * 3.2 px/mm (max 480px) centered on 512x512 transparent WebP
  6. Automatic aspect-ratio gate: hard-fails if any variant deviates > ±5% from its sibling reference
  7. Dark-background (#141418) QA contact sheet generation

Usage:
  python scripts/process-mouse-images.py --input-dir <raw_dir> --manifest <manifest.json> --out-dir public/mouse-images --qa-sheet <qa.png>
  python scripts/process-mouse-images.py --check-existing <model_id_prefix> --qa-sheet <qa.png>

Manifest JSON format:
  [
    {
      "deviceKind": "lamzu-maya-x",
      "source": "raw_black.png",
      "output": "lamzu-maya-x-black.webp",
      "wiredCable": false,
      "whiteProtection": false,
      "maskRef": null
    }
  ]
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SPECS_DIR = ROOT / 'specs'
CANVAS_SIZE = 512
PX_PER_MM = 3.2
MAX_BODY_PX = 480
ASPECT_TOLERANCE = 0.05  # ±5% hard gate
QA_BG_HEX = (20, 20, 24)  # #141418


def load_spec_length_mm(device_kind: str) -> float:
    spec_path = SPECS_DIR / f'{device_kind}.json'
    if not spec_path.exists():
        raise FileNotFoundError(f'Missing spec JSON: {spec_path}')
    spec = json.loads(spec_path.read_text(encoding='utf-8'))
    length = spec.get('dimensionsMm', {}).get('length')
    if not isinstance(length, (int, float)) or length <= 0:
        raise ValueError(f'Invalid dimensionsMm.length in {spec_path}: {length}')
    return float(length)


def has_clean_transparent_border(rgba: np.ndarray) -> bool:
    """Return True if the input image already has a clean transparent background."""
    alpha = rgba[:, :, 3]
    border = np.concatenate([alpha[0, :], alpha[-1, :], alpha[:, 0], alpha[:, -1]])
    border_transparent_ratio = float(np.mean(border <= 8))
    fg_ratio = float(np.mean(alpha >= 16))
    return border_transparent_ratio >= 0.95 and 0.01 <= fg_ratio <= 0.90


def extract_continuous_alpha(
    rgba_in: np.ndarray,
    white_protection: bool = False,
    force_rembg: bool = False,
    perforated: bool = False,
) -> np.ndarray:
    """
    Return a clean continuous 0..255 alpha channel for the main mouse body.

    Preserves soft outer-edge anti-aliasing (never binarizes 0/255) so SVG
    vector outlines and composited previews remain smooth at any display scale.
    """
    rgb = rgba_in[:, :, :3]
    if not force_rembg and has_clean_transparent_border(rgba_in):
        alpha = rgba_in[:, :, 3].copy()
    else:
        from rembg import new_session, remove  # lazy import so --check-existing stays instant

        session = new_session('isnet-general-use')
        pil_in = Image.fromarray(rgb, 'RGB')
        cut = remove(pil_in, session=session)
        alpha = np.array(cut.convert('RGBA'))[:, :, 3].copy()

    if white_protection:
        # Pure-white exterior flood protection for white/two-tone mice on white studio backdrops
        is_pure_white = (rgb[:, :, 0] >= 250) & (rgb[:, :, 1] >= 250) & (rgb[:, :, 2] >= 250)
        labeled_bg, _ = ndimage.label(is_pure_white)
        border_labels = set(np.unique(labeled_bg[0, :])) | set(np.unique(labeled_bg[-1, :])) | \
                        set(np.unique(labeled_bg[:, 0])) | set(np.unique(labeled_bg[:, -1]))
        border_labels.discard(0)
        exterior_white = np.isin(labeled_bg, list(border_labels))
        protected_interior = ~exterior_white
        if not perforated:
            protected_interior = ndimage.binary_fill_holes(protected_interior)
        alpha = np.where(protected_interior & (alpha < 255), np.maximum(alpha, 255), alpha).astype(np.uint8)

    # Keep only the largest connected component, dilated by 2px to preserve its full 0..255 AA ramp
    fg = alpha >= 16
    labeled, num = ndimage.label(fg)
    if num == 0:
        raise ValueError('Foreground mask is empty after background removal')
    sizes = ndimage.sum(fg, labeled, range(1, num + 1))
    largest_label = int(np.argmax(sizes)) + 1
    core = labeled == largest_label
    keep_band = ndimage.binary_dilation(core, iterations=2)
    alpha = np.where(keep_band, alpha, 0).astype(np.uint8)

    if not perforated:
        # Flood-fill exterior from 1px padded border where alpha < 128; preserve continuous AA
        # within Chebyshev distance <= 2px of exterior and fill deeper enclosed interior to 255.
        padded = np.pad(alpha, 1, mode='constant', constant_values=0)
        ext_candidate = padded < 128
        ext_labels, _ = ndimage.label(ext_candidate)
        ext_label = int(ext_labels[0, 0])
        exterior = ext_labels == ext_label
        ext_band = ndimage.maximum_filter(exterior, size=5)[1:-1, 1:-1]
        alpha = np.where(ext_band, alpha, 255).astype(np.uint8)

    return alpha


def decontaminate_rim(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Remove white studio halo along the outermost 2px rim while keeping interior RGB intact."""
    mask = alpha >= 16
    out = rgb.astype(np.float32).copy()
    dist_in = ndimage.distance_transform_edt(mask)
    rim = mask & (dist_in <= 2.0)
    interior = mask & (dist_in > 2.0)
    if not np.any(interior) or not np.any(rim):
        return rgb

    # Pull pure-white rim contamination slightly toward nearest interior pixel
    _, nearest_idx = ndimage.distance_transform_edt(~interior, return_indices=True)
    nearest_rgb = out[nearest_idx[0], nearest_idx[1]]
    brightness = out.mean(axis=2)
    halo = rim & (brightness > 220.0) & (nearest_rgb.mean(axis=2) < 180.0)
    out[halo] = out[halo] * 0.35 + nearest_rgb[halo] * 0.65
    return np.clip(out, 0, 255).astype(np.uint8)


def apply_wired_cable_fade(rgba: np.ndarray, body_top_y: int) -> np.ndarray:
    """Retain ~52px of cable above body_top_y and smoothly fade the top 38%."""
    out = rgba.copy()
    cable_keep_px = 54
    cable_top = max(0, body_top_y - cable_keep_px)
    out[:cable_top, :, 3] = 0
    fade_len = max(1, int(round(cable_keep_px * 0.38)))
    for dy in range(fade_len):
        y = cable_top + dy
        if 0 <= y < body_top_y:
            t = dy / fade_len
            out[y, :, 3] = np.round(out[y, :, 3].astype(np.float32) * t).astype(np.uint8)
    return out


def compose_real_scale_webp(
    rgba_crop: np.ndarray,
    length_mm: float,
    wired_cable: bool = False,
) -> tuple[Image.Image, float]:
    """Scale mouse body to length_mm * 3.2 px/mm (max 480px) centered on 512x512 RGBA."""
    alpha = rgba_crop[:, :, 3] > 16
    ys, xs = np.where(alpha)
    if len(ys) == 0:
        raise ValueError('Empty alpha channel during composition')

    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    cropped = rgba_crop[y0:y1, x0:x1]
    h, w = cropped.shape[:2]
    aspect = w / max(1, h)

    target_h = min(MAX_BODY_PX, int(round(length_mm * PX_PER_MM)))
    scale = target_h / max(1, h)
    target_w = max(1, int(round(w * scale)))
    if target_w > MAX_BODY_PX:
        scale = MAX_BODY_PX / max(1, w)
        target_w = MAX_BODY_PX
        target_h = max(1, int(round(h * scale)))

    resized = Image.fromarray(cropped, 'RGBA').resize((target_w, target_h), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))
    px = (CANVAS_SIZE - target_w) // 2
    py = (CANVAS_SIZE - target_h) // 2
    canvas.alpha_composite(resized, (px, py))

    if wired_cable:
        arr = apply_wired_cable_fade(np.array(canvas), py + int(round(target_h * 0.08)))
        canvas = Image.fromarray(arr, 'RGBA')

    return canvas, aspect


def measure_webp_aspect(webp_path: Path) -> tuple[float, int, int]:
    im = Image.open(webp_path).convert('RGBA')
    arr = np.array(im)
    ys, xs = np.where(arr[:, :, 3] > 16)
    if len(ys) == 0:
        raise ValueError(f'Empty image: {webp_path}')
    w = int(xs.max() - xs.min() + 1)
    h = int(ys.max() - ys.min() + 1)
    return w / max(1, h), w, h


def build_qa_contact_sheet(image_paths: list[Path], out_path: Path, cols: int = 5) -> None:
    if not image_paths:
        return
    tile = 256
    pad = 12
    label_h = 26
    rows = (len(image_paths) + cols - 1) // cols
    sheet_w = pad + cols * (tile + pad)
    sheet_h = pad + rows * (tile + label_h + pad)
    sheet = Image.new('RGB', (sheet_w, sheet_h), QA_BG_HEX)
    draw = ImageDraw.Draw(sheet)

    for idx, p in enumerate(image_paths):
        r, c = divmod(idx, cols)
        x = pad + c * (tile + pad)
        y = pad + r * (tile + label_h + pad)
        draw.rectangle([x, y, x + tile - 1, y + tile - 1], fill=(24, 24, 29), outline=(45, 45, 52))
        im = Image.open(p).convert('RGBA').resize((tile, tile), Image.Resampling.LANCZOS)
        bg_tile = Image.new('RGBA', (tile, tile), QA_BG_HEX + (255,))
        bg_tile.alpha_composite(im)
        sheet.paste(bg_tile.convert('RGB'), (x, y))
        name = p.stem if len(p.stem) <= 32 else p.stem[:29] + '...'
        draw.text((x + 4, y + tile + 6), name, fill=(220, 220, 228))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, 'PNG', optimize=True)
    print(f'Saved dark-bg QA sheet: {out_path} ({len(image_paths)} images)')


def check_existing(prefix: str, qa_sheet: Path | None) -> int:
    img_dir = ROOT / 'public' / 'mouse-images'
    matched = sorted(img_dir.glob(f'{prefix}*.webp'))
    if not matched:
        print(f'No WebP files matching prefix "{prefix}" in {img_dir}', file=sys.stderr)
        return 1

    aspects: list[tuple[Path, float, int, int]] = []
    for p in matched:
        asp, w, h = measure_webp_aspect(p)
        aspects.append((p, asp, w, h))

    ref_aspect = float(np.median([a[1] for a in aspects]))
    failures: list[str] = []
    for p, asp, w, h in aspects:
        delta = abs(asp - ref_aspect) / max(1e-6, ref_aspect)
        status = 'OK' if delta <= ASPECT_TOLERANCE else 'FAIL'
        print(f'  [{status}] {p.name}: {w}x{h} (aspect={asp:.3f}, delta={delta * 100:.1f}%)')
        if delta > ASPECT_TOLERANCE:
            failures.append(f'{p.name}: aspect delta {delta * 100:.1f}% exceeds ±5%')

    if qa_sheet:
        build_qa_contact_sheet(matched, qa_sheet)

    if failures:
        print(f'[FAIL] Aspect-ratio QA FAILED ({len(failures)} file(s)):', file=sys.stderr)
        for f in failures:
            print(f'  - {f}', file=sys.stderr)
        return 1

    print(f'[PASS] Aspect-ratio QA PASSED ({len(matched)} file(s), median aspect={ref_aspect:.3f})')
    return 0


def run_manifest(input_dir: Path, manifest_path: Path, out_dir: Path, qa_sheet: Path | None) -> int:
    items: list[dict[str, Any]] = json.loads(manifest_path.read_text(encoding='utf-8'))
    out_dir.mkdir(parents=True, exist_ok=True)
    by_device: dict[str, list[tuple[Path, float]]] = {}
    outputs: list[Path] = []

    for item in items:
        dk = item['deviceKind']
        src = input_dir / item['source']
        out_path = out_dir / item['output']
        length_mm = load_spec_length_mm(dk)

        rgba_in = np.array(Image.open(src).convert('RGBA'))
        rgb = rgba_in[:, :, :3]
        if item.get('maskRef'):
            ref_im = Image.open(out_dir / item['maskRef']).convert('RGBA')
            alpha = np.array(ref_im.resize((rgb.shape[1], rgb.shape[0]), Image.Resampling.LANCZOS))[:, :, 3].copy()
        else:
            alpha = extract_continuous_alpha(
                rgba_in,
                white_protection=bool(item.get('whiteProtection', False)),
                force_rembg=bool(item.get('forceRembg', False)),
                perforated=bool(item.get('perforated', False)),
            )

        clean_rgb = decontaminate_rim(rgb, alpha)
        rgba = np.dstack([clean_rgb, alpha])
        final_im, aspect = compose_real_scale_webp(
            rgba,
            length_mm=length_mm,
            wired_cable=bool(item.get('wiredCable', False)),
        )
        final_im.save(out_path, 'WEBP', quality=92, method=6)
        outputs.append(out_path)
        by_device.setdefault(dk, []).append((out_path, aspect))
        print(f'Processed {out_path.name} (length={length_mm}mm, aspect={aspect:.3f})')

    # Enforce ±5% sibling aspect ratio gate per deviceKind
    failures: list[str] = []
    for dk, entries in by_device.items():
        if len(entries) < 2:
            continue
        ref_asp = float(np.median([e[1] for e in entries]))
        for p, asp in entries:
            delta = abs(asp - ref_asp) / max(1e-6, ref_asp)
            if delta > ASPECT_TOLERANCE:
                failures.append(f'{dk}/{p.name}: aspect delta {delta * 100:.1f}% > ±5%')

    if qa_sheet:
        build_qa_contact_sheet(outputs, qa_sheet)

    if failures:
        print('[FAIL] Aspect-ratio gate FAILED:', file=sys.stderr)
        for f in failures:
            print(f'  - {f}', file=sys.stderr)
        return 1

    print(f'[PASS] Processed {len(outputs)} image(s) cleanly')
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description='MOUSE DECK unified mouse image pipeline & QA gate')
    parser.add_argument('--input-dir', type=Path)
    parser.add_argument('--manifest', type=Path)
    parser.add_argument('--out-dir', type=Path, default=ROOT / 'public' / 'mouse-images')
    parser.add_argument('--qa-sheet', type=Path, default=None)
    parser.add_argument('--check-existing', type=str, default=None, help='Audit existing WebP files by prefix')
    args = parser.parse_args()

    if args.check_existing:
        return check_existing(args.check_existing, args.qa_sheet)
    if args.input_dir and args.manifest:
        return run_manifest(args.input_dir, args.manifest, args.out_dir, args.qa_sheet)
    parser.print_help()
    return 1


if __name__ == '__main__':
    raise SystemExit(main())
