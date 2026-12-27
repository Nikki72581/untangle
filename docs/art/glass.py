"""Neon: light caught in the edges of a smoked glass cube.

    python3 docs/art/glass.py public/art/neon     # numpy, opencv-python-headless, pillow

mist.webp   one face, light only: bright and hazy at the edges, clear in the middle
"""
import cv2, sys, numpy as np
from PIL import Image

OUT, N = sys.argv[1], 512
rng = np.random.default_rng(8)

def cloud(size):
    small = rng.normal(size=(N // size + 3,) * 2).astype(np.float32)
    big = cv2.resize(small, None, fx=size, fy=size, interpolation=cv2.INTER_CUBIC)[size:size + N, size:size + N]
    return big / big.std()

y, x = np.mgrid[0:N, 0:N].astype(np.float32) / (N - 1)
soft = .5 * cloud(96) + .35 * cloud(40) + .15 * cloud(14)
edges = [x, 1 - x, y, 1 - y]
haze = sum(np.exp(-e * (1 + .16 * soft) / .085) for e in edges)
wide = sum(np.exp(-e / .24) for e in edges)
corner = sum(np.exp(-np.hypot(a, b) / .13) for a in edges[:2] for b in edges[2:])
light = .5 * haze + .13 * wide * (1 + .22 * soft) + .34 * corner
light = 1 - np.exp(-light)
# A little dither, so the long fade has no steps.
out = np.clip(light * 255 + rng.uniform(-.8, .8, light.shape), 0, 255).astype(np.uint8)
Image.fromarray(out).save(f'{OUT}/mist.webp', quality=80, method=6)
