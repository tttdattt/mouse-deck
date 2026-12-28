#!/usr/bin/env python3
"""
Automated image & cutout quality gate for MOUSE DECK.
Usage:
  python scripts/validate-images.py --all
  python scripts/validate-images.py --diff [git_ref]
"""
import argparse
import glob
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage


def get_targets(repo_root: Path, mode: str, diff_ref: str | None) -> tuple[list[tuple[str, Path]], list[str]]:
    public_dir = repo_root / "public"
    images_dir = public_dir / "mouse-images"
    if mode == "diff":
        ref = diff_ref
        if not ref:
            res = subprocess.run(
                ["git", "describe", "--tags", "--abbrev=0"],
                cwd=repo_root,
                capture_output=True,
                text=True,
            )
            ref = res.stdout.strip() if res.returncode == 0 and res.stdout.strip() else "HEAD~1"
        res = subprocess.run(
            ["git", "diff", "--name-only", ref],
            cwd=repo_root,
            capture_output=True,
            text=True,
            check=False,
        )
        untracked = subprocess.run(
            ["git", "ls-files", "--others", "--exclude-standard", "--", "public/mouse-images/"],
            cwd=repo_root,
            capture_output=True,
            text=True,
            check=False,
        )
        targets: list[tuple[str, Path]] = []
        seen: set[Path] = set()
        for line in (res.stdout + "\n" + untracked.stdout).splitlines():
            line = line.strip()
            if line.startswith("public/mouse-images/") and line.endswith(".webp"):
                p = (repo_root / line).resolve()
                if p.exists() and p not in seen:
                    seen.add(p)
                    targets.append((line, p))
        return targets, []

    targets = []
    seen_paths: set[Path] = set()
    for sp_path in sorted(glob.glob(str(repo_root / "specs" / "*.json"))):
        if os.path.basename(sp_path) == "unverified-shared-dongles.json":
            continue
        with open(sp_path, encoding="utf-8") as f:
            sp = json.load(f)
        if not isinstance(sp, dict) or "deviceKind" not in sp:
            continue
        dk = sp["deviceKind"]
        img_url = sp.get("imageUrl") or f"/mouse-images/{dk}.webp"
        if img_url.startswith("/mouse-images/"):
            p = (public_dir / img_url.lstrip("/")).resolve()
            if p not in seen_paths:
                seen_paths.add(p)
                targets.append((dk, p))
    presets_path = images_dir / "color-presets.json"
    if presets_path.exists():
        with open(presets_path, encoding="utf-8") as f:
            presets = json.load(f)
        if isinstance(presets, dict):
            for dk, entry in sorted(presets.items()):
                editions = entry.get("editions", []) if isinstance(entry, dict) else []
                for ed in editions:
                    for col in ed.get("colors", []) if isinstance(ed, dict) else []:
                        c_url = col.get("imageUrl") if isinstance(col, dict) else None
                        if isinstance(c_url, str) and c_url.startswith("/mouse-images/"):
                            p = (public_dir / c_url.lstrip("/")).resolve()
                            if p not in seen_paths:
                                seen_paths.add(p)
                                targets.append((f"{dk}:{col.get('id', 'color')}", p))
    # Dynamically resolved WLMOUSE eid6528x WebPs referenced from Rust collection.rs
    for wp in sorted(images_dir.glob("wlmouse-*-eid6528*.webp")):
        rp = wp.resolve()
        if rp not in seen_paths:
            seen_paths.add(rp)
            targets.append((f"rust-dynamic:{wp.name}", rp))

    orphan_errors: list[str] = []
    for wp in sorted(images_dir.rglob("*.webp")):
        rp = wp.resolve()
        if rp not in seen_paths:
            rel = rp.relative_to(repo_root.resolve()).as_posix()
            orphan_errors.append(f"[image-orphan-file] unreferenced WebP file: {rel}")

    return targets, orphan_errors


def check_image(label: str, path: Path, allow_legacy_crop: bool = False) -> list[str]:
    errs = []
    if not path.exists():
        return [f"[missing-image] {label}: {path} does not exist"]
    try:
        im = Image.open(path).convert("RGBA")
    except Exception as e:
        return [f"[corrupt-image] {label}: failed to open {path}: {e}"]

    if not allow_legacy_crop and im.size != (512, 512):
        errs.append(f"[image-dimensions] {label}: expected 512x512, got {im.size[0]}x{im.size[1]}")
        return errs

    arr = np.asarray(im, dtype=np.uint8)
    alpha = arr[:, :, 3]
    mask = alpha > 10
    if not allow_legacy_crop:
        coverage = float(mask.mean())
        if coverage < 0.02 or coverage > 0.85:
            errs.append(f"[image-coverage] {label}: alpha coverage {coverage:.3f} outside [0.02, 0.85]")

        border = np.concatenate([mask[0, :], mask[-1, :], mask[:, 0], mask[:, -1]])
        border_touch = float(border.mean())
        if border_touch > 0.05:
            errs.append(f"[image-border] {label}: border-touching ratio {border_touch:.3f} > 0.05")

    interior = alpha > 128
    if int(interior.sum()) > 0:
        rgb = arr[:, :, :3].astype(np.float32)
        rgb_std = float(rgb[interior].std())
        gx = np.abs(np.diff(rgb, axis=1, prepend=rgb[:, :1, :])).mean(axis=2)
        gy = np.abs(np.diff(rgb, axis=0, prepend=rgb[:1, :, :])).mean(axis=2)
        mean_grad = float(((gx + gy) * 0.5)[interior].mean())
        if rgb_std < 2.5 and mean_grad < 0.45:
            errs.append(
                f"[image-blank-silhouette] {label}: flat silhouette/blob detected (rgb_std={rgb_std:.2f}, grad={mean_grad:.2f})"
            )

    if not allow_legacy_crop:
        outer_mask = ndimage.binary_fill_holes(alpha >= 20)
        interior_zone = ndimage.binary_erosion(outer_mask, iterations=2)
        struct8 = np.ones((3, 3), dtype=bool)

        raw_holes = interior_zone & (alpha < 32)
        hole_labeled, true_hole_count = ndimage.label(raw_holes, structure=struct8)
        pinhole_areas: list[int] = []
        if true_hole_count <= 4:
            for cid in range(1, true_hole_count + 1):
                area = int((hole_labeled == cid).sum())
                if area <= 24:
                    pinhole_areas.append(area)

        # Protect real holes and their 2px anti-aliased inner rim
        protected_hole_zone = (
            ndimage.binary_dilation(raw_holes, structure=struct8, iterations=2)
            if true_hole_count > 0
            else np.zeros_like(raw_holes, dtype=bool)
        )
        dip_mask = interior_zone & (~protected_hole_zone) & (alpha < 245)
        dip_px = int(dip_mask.sum())
        if dip_px > 0:
            _, dip_count = ndimage.label(dip_mask, structure=struct8)
            errs.append(
                f"[image-interior-alpha-dip] {label}: {dip_count} interior semi-transparent dip component(s) ({dip_px} px)"
            )
        if true_hole_count <= 4 and pinhole_areas:
            errs.append(
                f"[image-interior-pinhole] {label}: {len(pinhole_areas)} tiny interior pinhole(s) ({sum(pinhole_areas)} px)"
            )

    return errs


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--all", action="store_true", help="Check all primary mouse images from specs/*.json")
    parser.add_argument("--diff", nargs="?", const="", default=None, help="Check WebPs changed since git ref")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    mode = "diff" if args.diff is not None else "all"
    targets, orphan_errors = get_targets(repo_root, mode, args.diff if args.diff else None)

    failures = list(orphan_errors)
    for label, p in targets:
        failures.extend(check_image(label, p, allow_legacy_crop=label.startswith("rust-dynamic:")))

    if failures:
        print(f"\n❌ validate-images FAILED ({len(failures)} issue(s)):", file=sys.stderr)
        for err in failures[:30]:
            print(f"  - {err}", file=sys.stderr)
        if len(failures) > 30:
            print(f"  ... and {len(failures) - 30} more", file=sys.stderr)
        return 1

    scope = "changed WebPs" if mode == "diff" else "unique mouse WebPs"
    print(f"✅ validate-images OK ({len(targets)} {scope} checked | 0 defects, 0 orphans)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
