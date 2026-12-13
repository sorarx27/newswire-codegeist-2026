from PIL import Image
import numpy as np

ROOT = r"C:\Users\Admin\Documents\Agents\Hackathons\2026-10-27-codegeist-2026"
arr = np.asarray(Image.open(ROOT + r"\newswire.jpeg").convert("RGB")).astype(np.float32)
mn = arr.min(axis=2)
alpha = (255.0 - mn).clip(0, 255)

for t in (8, 16, 32, 64, 96, 128):
    m = alpha > t
    ys, xs = np.where(m)
    print("t", t, "count", int(m.sum()), "bbox", (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())) if m.any() else None)

for y0 in range(0, 1024, 64):
    band = alpha[y0:y0 + 64]
    print(y0, "max", int(band.max()), "px>32", int((band > 32).sum()), "px>96", int((band > 96).sum()))
