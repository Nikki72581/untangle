"""Woodland Cabin: a face of maple (light) and of walnut (dark), and the grain you can feel.

    python3 docs/art/wood.py public/art/cabin     # numpy, opencv-python-headless, pillow

maple.webp, walnut.webp   the color of a whole face, sawn along the grain
paint.webp                brush marks along the painted arrows, the same way
grain.webp                which way the surface faces: long fibers and pores. Repeats without a seam.
"""
import cv2, math, sys, numpy as np
from PIL import Image

OUT, N = sys.argv[1], 1024

def noise(rng, h, w, sy, sx, octaves=4, fall=.5):
    """Smooth noise, stretched along the grain: sy and sx are the size of its largest blobs in pixels."""
    out, amp = np.zeros((h, w), np.float32), 1.
    for _ in range(octaves):
        g = rng.normal(size=(max(4, int(h / sy) + 4), max(4, int(w / sx) + 4))).astype(np.float32)
        big = cv2.resize(g, (int(g.shape[1] * sx), int(g.shape[0] * sy)), interpolation=cv2.INTER_CUBIC)
        out += amp * big[int(sy):int(sy) + h, int(sx):int(sx) + w]; amp *= fall; sy, sx = max(1.5, sy / 2), max(2, sx / 2)
    return out / out.std()

def ramp(t, stops):
    t = np.clip(t, 0, 1); xs = [s[0] for s in stops]
    cols = [[int(s[1][i:i + 2], 16) for i in (1, 3, 5)] for s in stops]
    return np.stack([np.interp(t, xs, [c[k] for c in cols]) for k in range(3)], 2)

def streaks(rng, count, length, width, wave):
    m = np.zeros((N, N), np.float32)
    for _ in range(count):
        x, y = rng.uniform(-length, N), rng.uniform(0, N); l = length * rng.uniform(.4, 1.4)
        xs = np.linspace(x, x + l, 14); col = np.clip(xs, 0, N - 1).astype(int)
        ys = y - wave[min(N - 1, int(y)), col] + wave[min(N - 1, int(y)), col[0]]
        cv2.polylines(m, [np.round(np.stack([xs, ys], 1) * 16).astype(np.int32)], False, float(rng.uniform(.35, 1)), width, cv2.LINE_AA, 4)
    return m

def board(seed, stops, bands, contrast, pores, figure):
    """Growth rings cut lengthwise: the bands wander, pinch and open into long tongues."""
    rng = np.random.default_rng(seed)
    y = np.mgrid[0:N, 0:N][0].astype(np.float32)
    wave = noise(rng, N, N, 420, 760, 3, .4) * 46
    rings = (y + wave + noise(rng, N, N, 150, 620, 2) * 14) / N * bands
    f = rings % 1
    band = np.where(f < .8, f / .8, (1 - f) / .2) ** 1.5            # slow, then a sharp late-wood line
    band = cv2.GaussianBlur(band.astype(np.float32), (0, 0), 1.6)
    strength = .55 + .45 * np.clip(noise(rng, N, N, 260, 520, 2) * .5 + .5, 0, 1)
    t = .5 - contrast * band * strength + .10 * noise(rng, N, N, 300, 700, 3) + .055 * noise(rng, N, N, 5, 190, 3)
    if figure:                                                          # maple's faint ripples across the grain
        t += figure * noise(rng, N, N, 150, 26, 2) * np.clip(noise(rng, N, N, 240, 300, 2) * .5 + .5, 0, 1)
    rgb = ramp(t, stops)
    dark = cv2.GaussianBlur(streaks(rng, pores[0], pores[1], pores[2], wave), (0, 0), .6)
    rgb *= (1 - pores[3] * dark)[..., None]
    return np.clip(rgb, 0, 255).astype(np.uint8)

maple = board(5, [(0, '#b9793c'), (.35, '#d99d58'), (.6, '#e9b877'), (1, '#f5d29c')], 11, .26, (900, 46, 1, .16), .035)
walnut = board(12, [(0, '#3f2413'), (.3, '#6a4026'), (.6, '#8f5d3a'), (1, '#b5825a')], 13, .42, (3600, 52, 1, .5), .012)
Image.fromarray(maple).save(f'{OUT}/maple.webp', quality=80, method=6)
Image.fromarray(walnut).save(f'{OUT}/walnut.webp', quality=78, method=6)

M = 384
rng = np.random.default_rng(3)
def band(lo, hi, sx, sy):
    f = np.fft.fft2(rng.normal(size=(M, M)))
    r = np.hypot(np.fft.fftfreq(M)[None] * sx, np.fft.fftfreq(M)[:, None] * sy)
    g = np.fft.ifft2(f * np.exp(-(r * lo) ** 2) * (1 - np.exp(-(r * hi) ** 2))).real
    return g / g.std()
h = .5 * band(3, 12, 14, 1) + .5 * band(6, 40, 9, 1) - .5 * np.clip(band(2.4, 9, 9, 1) - 1.3, 0, 2)

def facing(h, k):
    dx, dy = [(np.roll(h, -1, a) - np.roll(h, 1, a)) * k for a in (1, 0)]
    n = np.stack([-dx, dy, np.ones_like(h)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True)
    return Image.fromarray(np.clip(np.round((n * .5 + .5) * 255), 0, 255).astype(np.uint8))

facing(h, .13).save(f'{OUT}/grain.webp', quality=82, method=6)
brush = (.6 * band(3, 14, 10, 1) + .4 * band(10, 60, 6, 1)).T
facing(brush, .07).resize((256, 256), Image.LANCZOS).save(f'{OUT}/paint.webp', quality=82, method=6)
