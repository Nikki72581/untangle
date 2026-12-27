"""Winter Frost: what is on and inside each face of the ice block. All in grey; src/cover.ts colors them.

    python3 docs/art/ice.py public/art/winter     # numpy, opencv-python-headless, pillow

frost.webp    ferns of frost growing in from the corners, and the white edge
inside.webp   cloudy ice, cracks and trapped bubbles, seen through the surface
ice.webp      which way the surface faces: fine crystals. Repeats without a seam.
(snowflakes.webp, behind the cube, is Pour's picture without the flake behind the hint.)
"""
import cv2, math, random, sys, numpy as np
from PIL import Image

OUT, N, SS = sys.argv[1], 900, 2
R, rng = random.Random(8), np.random.default_rng(8)
img = np.zeros((N * SS, N * SS), np.uint8)

def line(m, a, b, w, v):
    cv2.line(m, tuple(int(q * SS * 16) for q in a), tuple(int(q * SS * 16) for q in b), int(v), max(1, round(w * SS)), cv2.LINE_AA, 4)

def fern(x, y, a, l, w, depth=0, bend=0.):
    """A spine with needles at about 60 degrees, each a smaller fern, shorter toward the tip."""
    n = max(3, int(l / (11, 8, 7)[depth])); step = l / n
    for i in range(n):
        t = i / n; nx, ny = x + math.cos(a) * step, y + math.sin(a) * step
        line(img, (x, y), (nx, ny), w * (1 - .6 * t), (255, 215, 160)[depth] * (1 - .3 * t))
        if depth < 2 and t > .06:
            for s in (-1, 1):
                q = l * (.42, .34)[depth] * (1 - t) ** .8 * R.uniform(.5, 1.15)
                if q > 6: fern(nx, ny, a + s * math.radians(R.uniform(46, 60)), q, w * .62, depth + 1, -s * .02)
        x, y = nx, ny; a += bend + R.uniform(-.04, .04)

for cx, cy, turn in ((0, 0, 45), (N, 0, 135), (N, N, 225), (0, N, 315)):
    for off, l in ((-40, 118), (-24, 150), (-8, 205), (9, 190), (25, 158), (40, 112)):
        fern(cx, cy, math.radians(turn + off + R.uniform(-3, 3)), l * R.uniform(.85, 1.15), 1.9)
for i in range(70):                                    # short needles all along the edges
    side, u = R.randrange(4), R.uniform(.12, .88) * N
    x, y, a = ((u, 0, 90), (N, u, 180), (u, N, 270), (0, u, 0))[side]
    fern(x, y, math.radians(a + R.uniform(-38, 38)), R.uniform(16, 46), 1.2, 1)
f = cv2.resize(img, (N, N), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
y, x = np.mgrid[0:N, 0:N].astype(np.float32)
d = np.minimum(np.minimum(x, N - 1 - x), np.minimum(y, N - 1 - y)) / N
corner = np.minimum(np.minimum(np.hypot(x, y), np.hypot(N - x, y)), np.minimum(np.hypot(x, N - y), np.hypot(N - x, N - y))) / N
f = f * .95 + cv2.GaussianBlur(f, (0, 0), 3) * .35 + cv2.GaussianBlur(f, (0, 0), 14) * .3
f += .85 * np.exp(-(d / .008) ** 1.3) + .34 * np.exp(-d / .035) + .1 * np.exp(-corner / .1)
Image.fromarray((np.clip(f, 0, 1) * 255).astype(np.uint8)).resize((768, 768), Image.LANCZOS).save(f'{OUT}/frost.webp', quality=72, method=6)

def cloud(size, octaves=4):
    out, amp = np.zeros((N, N), np.float32), 1.
    for k in range(octaves):
        g = rng.normal(size=(int(N / size) + 3,) * 2).astype(np.float32)
        out += amp * cv2.resize(g, (N + int(2 * size),) * 2, interpolation=cv2.INTER_CUBIC)[int(size):int(size) + N, int(size):int(size) + N]
        amp *= .5; size = max(4, size / 2)
    return out / out.std()

c = .36 + .13 * cloud(260) + .02 * cloud(14, 2)
cracks = np.zeros((N * SS, N * SS), np.uint8)
for _ in range(9):                                     # thin, wandering fractures, brighter on one side
    px, py, a = R.uniform(0, N), R.uniform(0, N), R.uniform(0, 6.28)
    for i in range(R.randint(9, 22)):
        qx, qy = px + math.cos(a) * 17, py + math.sin(a) * 17
        line(cracks, (px, py), (qx, qy), 1.1, 110 + 90 * abs(math.sin(i * .7)))
        px, py = qx, qy; a += R.uniform(-.28, .28)
k = cv2.resize(cracks, (N, N), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
c += .3 * cv2.GaussianBlur(k, (0, 0), 1.6) + .9 * cv2.GaussianBlur(k, (0, 0), 9)
b = np.zeros((N * SS, N * SS), np.uint8)
for _ in range(190):                                   # bubbles: a bright rim and a glint
    px, py, r = R.uniform(0, N), R.uniform(0, N), R.uniform(1, 3.4) * (2 if R.random() < .06 else 1)
    cv2.circle(b, (int(px * SS), int(py * SS)), int(r * SS), R.randint(60, 130), max(1, int(r * .5)), cv2.LINE_AA)
    cv2.circle(b, (int((px - r * .35) * SS), int((py - r * .35) * SS)), max(1, int(r * .4 * SS)), 200, -1, cv2.LINE_AA)
c += .5 * cv2.resize(b, (N, N), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).resize((768, 768), Image.LANCZOS).save(f'{OUT}/inside.webp', quality=66, method=6)

M = 320
def band(lo, hi):
    q = np.fft.fft2(rng.normal(size=(M, M))); r = np.hypot(np.fft.fftfreq(M)[None], np.fft.fftfreq(M)[:, None])
    g = np.fft.ifft2(q * np.exp(-(r * lo) ** 2) * (1 - np.exp(-(r * hi) ** 2))).real
    return g / g.std()
h = np.abs(band(5, 20)) * .8 + band(20, 80) * .9 + .3 * band(2.5, 7)
dx, dy = [(np.roll(h, -1, a) - np.roll(h, 1, a)) * .11 for a in (1, 0)]
n = np.stack([-dx, dy, np.ones_like(h)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True)
Image.fromarray(np.clip(np.round((n * .5 + .5) * 255), 0, 255).astype(np.uint8)).save(f'{OUT}/ice.webp', quality=76, method=6)

flakes = Image.open(f'{OUT}/snowflakes.webp').convert('RGBA'); p = np.array(flakes); h, w = p.shape[:2]
if p[int(h * .94):int(h * .985), int(w * .02):int(w * .13), 3].any():
    p[int(h * .94):int(h * .985), int(w * .02):int(w * .13), 3] = 0
    Image.fromarray(p).save(f'{OUT}/snowflakes.webp', quality=60, alpha_quality=80, method=6)
