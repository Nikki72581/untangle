"""Zen Stone: sandstone (light), basalt (dark), their grit, and sand raked into waves.

    python3 docs/art/stone.py public/art/zen     # numpy, opencv-python-headless, pillow

sandstone.webp, basalt.webp   colors. Repeat without a seam, like the next two.
grit.webp                     which way the surface faces
chisel.webp                   the same for the arrows, smoother
speckle.webp                  the arrows' flecks: how light each spot is
ripples.webp                  light and shade only, laid over the bottom of the page by style.css
"""
import cv2, math, sys, numpy as np
from PIL import Image

OUT, N = sys.argv[1], 640
rng = np.random.default_rng(21)

def band(lo, hi, n=N):
    q = np.fft.fft2(rng.normal(size=(n, n))); r = np.hypot(np.fft.fftfreq(n)[None], np.fft.fftfreq(n)[:, None])
    g = np.fft.ifft2(q * np.exp(-(r * lo) ** 2) * (1 - np.exp(-(r * hi) ** 2))).real
    return (g / g.std()).astype(np.float32)

def flecks(count, small, big, n=N, long=2.6):
    """Small chips of mineral, each a squashed blob at its own angle, wrapped around."""
    m = np.zeros((n * 3, n * 3), np.float32)
    for _ in range(count):
        x, y = rng.uniform(0, n, 2); r = small + (big - small) * rng.random() ** 3; a = rng.uniform(0, 180); v = float(rng.uniform(.3, 1)); e = rng.uniform(1, long)
        for ox in range(3):
            for oy in range(3):
                cv2.ellipse(m, (int((x + ox * n) * 16), int((y + oy * n) * 16)), (int(r * e * 16), int(r * 16)), a, 0, 360, v, -1, cv2.LINE_AA, 4)
    return cv2.GaussianBlur(m, (0, 0), .7)[n:2 * n, n:2 * n]

def hexc(h): return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
def save(rgb, name, q): Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=q, method=6)

pits, chips, dust = flecks(520, .7, 2.6), flecks(620, .8, 3.6), flecks(2600, .5, 1.1, long=1.6)
grain = band(1.6, 5)
cloud = band(60, 200)

s = hexc('#f3e3cc')[None, None] * (1 + .018 * cloud + .018 * band(12, 50) + .022 * grain)[..., None]
s += (hexc('#fff8ea') - s) * (.6 * chips)[..., None]
s += (hexc('#bb9c78') - s) * (.5 * pits + .22 * dust)[..., None]
save(s, 'sandstone', 70)

b = hexc('#4d4b49')[None, None] * (1 + .03 * cloud + .035 * band(12, 50) + .06 * grain)[..., None]
b += (hexc('#8f887d') - b) * (.55 * chips + .16 * dust)[..., None]
b += (hexc('#24221f') - b) * (.7 * pits)[..., None]
save(b, 'basalt', 66)

h = .5 * band(3, 10) + .55 * band(10, 44) - 2.2 * pits + .7 * chips
dx, dy = [(np.roll(h, -1, a) - np.roll(h, 1, a)) * .11 for a in (1, 0)]
n = np.stack([-dx, dy, np.ones_like(h)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True)
save((n * .5 + .5) * 255, 'grit', 62)

M = 256
c = .7 * band(4, 14, M) + .5 * band(14, 50, M)
dx, dy = [(np.roll(c, -1, a) - np.roll(c, 1, a)) * .07 for a in (1, 0)]
n = np.stack([-dx, dy, np.ones_like(c)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True)
save((n * .5 + .5) * 255, 'chisel', 70)
spots = flecks(170, .8, 2.6, M, 1.7); pale = flecks(120, .8, 2.2, M, 1.7)
Image.fromarray(np.clip(228 * (1 + .012 * band(2, 8, M) - .3 * spots) + 27 * pale, 0, 255).astype(np.uint8)).save(f'{OUT}/speckle.webp', quality=74, method=6)

W, H = 900, 640
y, x = np.mgrid[0:H, 0:W].astype(np.float32)
# Rake lines: they rise from the lower left, dip, and rise again to the right.
flow = y + 92 * np.sin(x / W * 5.1 + .4) + 26 * np.sin(x / W * 11 + 1.3)
wave = np.cos(flow / 36 * 2 * np.pi); wave = np.sign(wave) * np.abs(wave) ** .8
slope = -(np.roll(wave, -1, 0) - np.roll(wave, 1, 0)) * 2.4 - (np.roll(wave, -1, 1) - np.roll(wave, 1, 1)) * 1.4
slope = cv2.GaussianBlur(slope, (0, 0), 1.8)
left = np.exp(-(np.hypot((x + 60) / 300, (y - H * .5) / 190)) ** 2.4); right = np.exp(-(np.hypot((W + 60 - x) / 330, (y - H * .5) / 200)) ** 2.4)
a = np.clip(np.abs(slope), 0, 1) * np.clip(left + right, 0, 1) * np.clip((H - y) / 60, 0, 1) * np.clip(y / 60, 0, 1)
o = np.zeros((H, W, 4), np.uint8); o[..., :3] = np.where(slope > 0, 255, 0)[..., None]; o[..., 3] = np.clip(a * 46, 0, 255)
Image.fromarray(o).resize((675, 480), Image.LANCZOS).save(f'{OUT}/ripples.webp', quality=10, alpha_quality=35, method=6)
