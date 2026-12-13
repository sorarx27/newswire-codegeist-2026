from PIL import Image
import numpy as np

img = Image.open(r"C:\Users\Admin\Documents\Agents\Hackathons\2026-10-27-codegeist-2026\newswire.jpeg").convert("L")
a = np.array(img)
print("shape", a.shape, "min", a.min(), "max", a.max())
print("corners", a[0, 0], a[0, -1], a[-1, 0], a[-1, -1])
print("percentiles", [int(np.percentile(a, p)) for p in (50, 75, 90, 95, 98, 99, 99.5, 99.9)])

for t in (40, 60, 80, 100, 120, 140, 160):
    m = a > t
    if m.any():
        ys, xs = np.where(m)
        print("t", t, "count", int(m.sum()), "bbox", (xs.min(), ys.min(), xs.max(), ys.max()))
    else:
        print("t", t, "empty")

m = a > 120
rows = m.sum(axis=1)
runs = []
inrun = False
for y, v in enumerate(rows):
    if v > 0 and not inrun:
        start, inrun = y, True
    elif v == 0 and inrun:
        runs.append((start, y))
        inrun = False
if inrun:
    runs.append((start, len(rows)))
print("row runs t120", runs)
