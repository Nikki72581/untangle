"""Candy Shop: the gentle dents and swirls of rolled fondant, as which way the surface faces. Repeats without a seam.

    python3 docs/art/fondant.py public/art/candy     # numpy, pillow
"""
import sys, numpy as np
from PIL import Image

N = 384
rng = np.random.default_rng(11)

def band(lo, hi, sx=1., sy=1.):
    f = np.fft.fft2(rng.normal(size=(N, N)))
    r = np.hypot(np.fft.fftfreq(N)[None] * sx, np.fft.fftfreq(N)[:, None] * sy)
    g = np.fft.ifft2(f * np.exp(-(r * lo) ** 2) * (1 - np.exp(-(r * hi) ** 2))).real
    return g / g.std()

def bend(h, x, y):
    """Drag the picture along two other pictures, wrapping around: this makes the folded swirls."""
    j, i = np.meshgrid(np.arange(N), np.arange(N))
    return h[np.round(i + y).astype(int) % N, np.round(j + x).astype(int) % N]

swirl = bend(band(60, 180, .6, 1.3), 14 * band(90, 240), 14 * band(90, 240))
h = swirl + .4 * band(40, 120) + .012 * band(6, 16)
dx, dy = [(np.roll(h, -1, a) - np.roll(h, 1, a)) * .42 for a in (1, 0)]
n = np.stack([-dx, dy, np.ones_like(h)], 2)
n /= np.linalg.norm(n, axis=2, keepdims=True)
Image.fromarray(np.clip(np.round((n * .5 + .5) * 255), 0, 255).astype(np.uint8)).save(f'{sys.argv[1]}/fondant.webp', quality=82, method=6)
