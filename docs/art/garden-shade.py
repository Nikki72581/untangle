"""Out-of-focus branches in the top corners of Caterpillar Garden.

    python3 docs/art/garden-shade.py public/art/garden     # numpy, opencv-python-headless, pillow
"""
import cv2, math, random, sys, numpy as np
from PIL import Image

W, H = 520, 760

def branch(seed, stems):
    random.seed(seed)
    m = np.zeros((H, W), np.uint8)
    def leaf(x, y, a, r):
        t = np.linspace(0, 1, 24); w = .2 * np.sin(np.pi * t ** 1.2) ** .8
        p = np.concatenate([np.stack([t, w], 1), np.stack([t, -w], 1)[::-1]]) * r
        c, s = math.cos(a), math.sin(a)
        p = np.stack([p[:, 0] * c - p[:, 1] * s + x, p[:, 0] * s + p[:, 1] * c + y], 1)
        cv2.fillPoly(m, [np.round(p * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    for x, y, a, length in stems:
        n = int(length / 58)
        for i in range(n):
            nx, ny = x + math.cos(a) * 58, y + math.sin(a) * 58
            cv2.line(m, (int(x), int(y)), (int(nx), int(ny)), 255, 5, cv2.LINE_AA)
            x, y = nx, ny; a += random.uniform(-.09, .13)
            r = 112 * (1 - .45 * i / n) * random.uniform(.85, 1.1)
            for side in (-1, 1): leaf(x, y, a + side * random.uniform(.55, .85), r)
        leaf(x, y, a, 70)
    f = m.astype(np.float32) / 255
    near, far = cv2.GaussianBlur(f, (0, 0), 6), cv2.GaussianBlur(f, (0, 0), 15)
    k = np.clip(np.linspace(-.1, 1.1, H), 0, 1)[:, None]
    return (near * (1 - k) + far * k) * (1 - .55 * k)

left = branch(3, [(-20, 40, .3, 460), (-30, 250, .7, 400), (-30, 480, .9, 220)])
right = branch(9, [(W + 20, 300, 2.7, 330), (W + 20, 520, 2.45, 280)])
for name, a in (('left', left), ('right', right)):
    # The mask alone: style.css colors it for light and dark.
    o = np.zeros((H, W, 4), np.uint8); o[..., 3] = np.clip(a * 255, 0, 255)
    Image.fromarray(o).resize((W // 2, H // 2), Image.LANCZOS).save(f'{sys.argv[1]}/shade-{name}.webp', quality=70, alpha_quality=70, method=6)
