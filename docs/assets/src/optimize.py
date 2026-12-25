#!/usr/bin/env python3
"""Dev helper: shrink the rendered README PNGs ~10x by palette-quantizing them in place.
FASTOCTREE keeps small saturated details (the window dots, syntax colours) that median-cut dulls.
Needs Pillow (dev-only):  pip install pillow  &&  python3 docs/assets/src/optimize.py
Run it once after `node docs/assets/src/render.mjs`; running it again on already-optimized files is harmless."""
import glob, os
from PIL import Image

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
for path in sorted(glob.glob(os.path.join(root, '*.png')) + glob.glob(os.path.join(root, 'screenshots', '*.png'))):
    before = os.path.getsize(path)
    img = Image.open(path).convert('RGB')
    img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG).save(path, optimize=True)
    print(f"{os.path.relpath(path, root):32} {before // 1024:5d} KB -> {os.path.getsize(path) // 1024:4d} KB")
