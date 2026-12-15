"""Cut speed-adjusted clips from the raw recordings, timed to narration."""
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC_DIR = Path(r"C:\Users\Admin\Videos\newswire")
OUT_DIR = ROOT / "public" / "clips"
OUT_DIR.mkdir(parents=True, exist_ok=True)

# (name, source file, start sec, raw duration sec, target duration sec, crop or None)
SEGMENTS = [
    ("s1_setup.mp4", "newscycle_1.mp4", 16, 46, 17.28, None),
    ("s2_scout.mp4", "newscycle_1.mp4", 100, 52, 21.5, None),
    ("s3_research.mp4", "newscycle_2.mp4", 70, 34, 11.73, None),
    ("s4_qa.mp4", "newscycle_1.mp4", 258, 30, 14.61, "crop=1480:832:430:204,scale=1920:1080"),
    ("s5_writer.mp4", "newscycle_2.mp4", 132, 41, 15.77, None),
    ("s6_memory.mp4", "newscycle_1.mp4", 330, 26, 14.3, None),
]

for name, src, start, raw_dur, target_dur, crop in SEGMENTS:
    speed = raw_dur / target_dur
    vf = f"setpts=PTS/{speed:.4f},fps=30"
    if crop:
        vf = f"{crop},{vf}"
    out = OUT_DIR / name
    cmd = [
        "ffmpeg", "-y", "-v", "error",
        "-ss", str(start), "-i", str(SRC_DIR / src), "-t", str(raw_dur),
        "-vf", vf, "-an",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "17",
        str(out),
    ]
    subprocess.run(cmd, check=True)
    print(f"{name}: speed={speed:.2f}x -> {out.stat().st_size // 1024} KB")
