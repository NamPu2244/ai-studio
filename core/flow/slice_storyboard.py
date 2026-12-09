#!/usr/bin/env python3
"""
Slice a Master Storyboard Grid image (e.g. 3x2, 3x3, 4x3, 2x2) into individual panel JPEGs.
Automatically trims ~2.5% inset from each cell edge so dark grid borders never bleed into frames.

Usage:
  python3 core/flow/slice_storyboard.py <input_image> <output_dir> [--cols 3] [--rows 2] [--count 6] [--prefix panel]
Outputs JSON summary to stdout: {"cols": 3, "rows": 2, "files": ["panel_01.jpg", ...]}
"""
import argparse
import json
import math
import os
import sys
from PIL import Image


def infer_grid(count: int, img_w: int, img_h: int):
    if count <= 1:
        return 1, 1
    if count == 2:
        return (2, 1) if img_w >= img_h else (1, 2)
    if count == 3:
        return 3, 1
    if count == 4:
        return 2, 2
    if count <= 6:
        return 3, 2
    if count <= 9:
        return 3, 3
    if count <= 12:
        return 4, 3
    cols = math.ceil(math.sqrt(count))
    rows = math.ceil(count / cols)
    return cols, rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('input_image')
    ap.add_argument('output_dir')
    ap.add_argument('--cols', type=int, default=0)
    ap.add_argument('--rows', type=int, default=0)
    ap.add_argument('--count', type=int, default=6)
    ap.add_argument('--inset', type=float, default=0.025)
    ap.add_argument('--prefix', default='panel')
    args = ap.parse_args()

    os.makedirs(args.output_dir, exist_ok=True)
    im = Image.open(args.input_image).convert('RGB')
    W, H = im.size

    if args.cols > 0 and args.rows > 0:
        cols, rows = args.cols, args.rows
    else:
        cols, rows = infer_grid(max(1, args.count), W, H)

    cell_w = W / cols
    cell_h = H / rows
    inset_x = int(round(cell_w * max(0.0, min(0.12, args.inset))))
    inset_y = int(round(cell_h * max(0.0, min(0.12, args.inset))))

    max_panels = min(cols * rows, max(1, args.count) if args.count > 0 else cols * rows)
    files = []
    idx = 0
    for r in range(rows):
        for c in range(cols):
            if idx >= max_panels:
                break
            x0 = int(round(c * cell_w)) + inset_x
            y0 = int(round(r * cell_h)) + inset_y
            x1 = int(round((c + 1) * cell_w)) - inset_x
            y1 = int(round((r + 1) * cell_h)) - inset_y
            if x1 <= x0 + 16 or y1 <= y0 + 16:
                x0, y0 = int(round(c * cell_w)), int(round(r * cell_h))
                x1, y1 = int(round((c + 1) * cell_w)), int(round((r + 1) * cell_h))
            crop = im.crop((x0, y0, x1, y1))
            idx += 1
            fname = f'{args.prefix}_{idx:02d}.jpg'
            out_path = os.path.join(args.output_dir, fname)
            crop.save(out_path, 'JPEG', quality=94, optimize=True)
            files.append(fname)

    print(json.dumps({'cols': cols, 'rows': rows, 'files': files}))


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        print(json.dumps({'error': str(e)}), file=sys.stderr)
        sys.exit(1)
