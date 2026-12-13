from PIL import Image

p = r"C:\Users\Admin\Documents\Agents\Hackathons\2026-10-27-codegeist-2026\newswire.jpeg"
img = Image.open(p)
print("mode", img.mode, "size", img.size)
rgb = img.convert("RGB")
for y in (0, 256, 512, 768, 1023):
    row = []
    for x in (0, 256, 512, 768, 1023):
        row.append(rgb.getpixel((x, y)))
    print(y, row)
th = rgb.resize((256, 256), Image.LANCZOS)
th.save(r"C:\Users\Admin\Documents\Agents\Hackathons\2026-10-27-codegeist-2026\pitch\logo\thumb.png")
print("saved thumb")
