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


def get_targets(repo_root: Path, mode: str, diff_ref: str | None) -> list[tuple[str, Path]]:
    public_dir = repo_root / "public"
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
        targets = []
        for line in res.stdout.splitlines():
            line = line.strip()
            if line.startswith("public/mouse-images/") and line.endswith(".webp"):
                p = repo_root / line
                if p.exists():
                    targets.append((line, p))
        return targets

    targets = []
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
            targets.append((dk, public_dir / img_url.lstrip("/")))
    presets_path = public_dir / "mouse-images" / "color-presets.json"
    if presets_path.exists():
        with open(presets_path, encoding="utf-8") as f:
            presets = json.load(f)
        seen_paths = {p for _, p in targets}
        if isinstance(presets, dict):
            for dk, entry in sorted(presets.items()):
                editions = entry.get("editions", []) if isinstance(entry, dict) else []
                for ed in editions:
                    for col in ed.get("colors", []) if isinstance(ed, dict) else []:
                        c_url = col.get("imageUrl") if isinstance(col, dict) else None
                        if isinstance(c_url, str) and c_url.startswith("/mouse-images/"):
                            p = public_dir / c_url.lstrip("/")
                            if p not in seen_paths:
                                seen_paths.add(p)
                                targets.append((f"{dk}:{col.get('id', 'color')}", p))
    return targets


def check_image(label: str, path: Path) -> list[str]:
    errs = []
    if not path.exists():
        return [f"[missing-image] {label}: {path} does not exist"]
    try:
        im = Image.open(path).convert("RGBA")
    except Exception as e:
        return [f"[corrupt-image] {label}: failed to open {path}: {e}"]

    if im.size != (512, 512):
        errs.append(f"[image-dimensions] {label}: expected 512x512, got {im.size[0]}x{im.size[1]}")
        return errs

    arr = np.asarray(im, dtype=np.uint8)
    alpha = arr[:, :, 3]
    mask = alpha > 10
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

    return errs


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--all", action="store_true", help="Check all primary mouse images from specs/*.json")
    parser.add_argument("--diff", nargs="?", const="", default=None, help="Check WebPs changed since git ref")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    mode = "diff" if args.diff is not None else "all"
    targets = get_targets(repo_root, mode, args.diff if args.diff else None)

    failures = []
    for label, p in targets:
        failures.extend(check_image(label, p))

    if failures:
        print(f"\n❌ validate-images FAILED ({len(failures)} issue(s)):", file=sys.stderr)
        for err in failures[:30]:
            print(f"  - {err}", file=sys.stderr)
        if len(failures) > 30:
            print(f"  ... and {len(failures) - 30} more", file=sys.stderr)
        return 1

    scope = "changed WebPs" if mode == "diff" else "primary images"
    print(f"✅ validate-images OK ({len(targets)} {scope} checked | 0 defects)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
