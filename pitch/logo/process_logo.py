from PIL import Image
import numpy as np
import os

ROOT = r"C:\Users\Admin\Documents\Agents\Hackathons\2026-10-27-codegeist-2026"
SRC = os.path.join(ROOT, "newswire.jpeg")
OUT = os.path.join(ROOT, "pitch", "logo")
os.makedirs(OUT, exist_ok=True)

arr = np.asarray(Image.open(SRC).convert("RGB")).astype(np.float32)
mn = arr.min(axis=2)
alpha = (255.0 - mn).clip(0, 255)
a = (alpha / 255.0)[..., None]
rgb = np.where(a > 0.004, (arr - 255.0 * (1.0 - a)) / np.maximum(a, 1e-6), 0.0)
rgb = np.clip(rgb, 0, 255)
logo = Image.fromarray(np.dstack([rgb, alpha]).astype(np.uint8), "RGBA")

# Bbox from the alpha mask only.
mask = alpha > 16
ys, xs = np.where(mask)
logo = logo.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
w, h = logo.size
print("content box:", (w, h))

# Column projection to split the lockup (monogram vs wordmark).
a_np = np.asarray(logo)[:, :, 3]
cols = (a_np > 16).sum(axis=0)
runs, in_run, start = [], False, 0
for x, v in enumerate(cols):
    if v > 0 and not in_run:
        start, in_run = x, True
    elif v == 0 and in_run:
        runs.append((start, x))
        in_run = False
if in_run:
    runs.append((start, len(cols)))

merged = []
for r in runs:
    if merged and r[0] - merged[-1][1] < 18:
        merged[-1] = (merged[-1][0], r[1])
    else:
        merged.append(tuple(r))
print("column runs:", merged)


def save_square(im, name, sizes, pad_frac=0.12):
    iw, ih = im.size
    side = max(iw, ih)
    pad = int(side * pad_frac)
    canvas = Image.new("RGBA", (side + 2 * pad, side + 2 * pad), (0, 0, 0, 0))
    canvas.paste(im, ((canvas.width - iw) // 2, (canvas.height - ih) // 2), im)
    canvas.save(os.path.join(OUT, f"{name}.png"))
    for s in sizes:
        canvas.resize((s, s), Image.LANCZOS).save(os.path.join(OUT, f"{name}-{s}.png"))


save_square(logo, "newswire-logo", [48, 72, 96, 144, 192, 512])

if len(merged) >= 2:
    left = logo.crop((merged[0][0], 0, merged[0][1], h))
    save_square(left, "newswire-mark", [48, 72, 96, 144, 192, 512])
print("written to", OUT)
