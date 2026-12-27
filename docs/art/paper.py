"""Classic Paper: the grain of the paper cube and the card arrows.

    python3 docs/art/paper.py public/art/classic     # numpy, opencv-python-headless, pillow

paper.webp   which way the surface faces. Repeats without a seam.
"""
import cv2, math, sys, numpy as np
from PIL import Image

OUT = sys.argv[1]
rng = np.random.default_rng(4)

def band(n, lo, hi, sx=1., sy=1.):
    """Noise that wraps around, between two sizes in pixels."""
    f = np.fft.fft2(rng.normal(size=(n, n)))
    fy, fx = np.fft.fftfreq(n)[:, None] * sy, np.fft.fftfreq(n)[None] * sx
    r = np.hypot(fx, fy)
    g = np.fft.ifft2(f * np.exp(-(r * lo) ** 2) * (1 - np.exp(-(r * hi) ** 2))).real
    return g / g.std()

def fibers(n, count, length, width, angle, spread, curl):
    """Short curved strands, each brighter or darker than the last, wrapped around."""
    m = np.zeros((n * 3, n * 3), np.float32)
    for _ in range(count):
        x, y = rng.uniform(0, n, 2); a = angle + rng.normal(0, spread); l = rng.uniform(.5, 1.3) * length
        c = rng.normal(0, curl); p = []; v = float(rng.uniform(.25, 1))
        for _ in range(12):
            p.append((x, y)); x += math.cos(a) * l / 12; y += math.sin(a) * l / 12; a += c
        for ox in range(3):
            for oy in range(3):
                cv2.polylines(m, [np.round((np.array(p) + [ox * n, oy * n]) * 16).astype(np.int32)], False, v, width, cv2.LINE_AA, 4)
    return m[n:2 * n, n:2 * n]

def slope(h, k):
    dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    n = np.stack([-dx, dy, np.ones_like(h)], 2)          # y points up in the picture
    return n / np.linalg.norm(n, axis=2, keepdims=True)

def packed(n): return np.clip(np.round((n * .5 + .5) * 255), 0, 255).astype(np.uint8)

N = 384
page = .55 * band(N, 3, 12) + .5 * band(N, 8, 34) + .3 * band(N, 40, 160) + 1.1 * cv2.GaussianBlur(fibers(N, 70, 26, 1, 0, 1.2, .06), (0, 0), .7)
Image.fromarray(packed(slope(page, .16))).save(f'{OUT}/paper.webp', quality=80, method=6)
