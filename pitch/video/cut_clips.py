"""Cut speed-adjusted clips from the raw recordings, timed to narration.

Segment 5 jump-cuts around a clipboard-error banner visible in the raw
NC2 recording at ~153-159s: 146-152s (package view) splices directly to
159s+ (clean Confluence article view).
"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC_DIR = Path(r"C:\Users\Admin\Videos\newswire")
OUT_DIR = ROOT / "public" / "clips"
OUT_DIR.mkdir(parents=True, exist_ok=True)
DURATIONS = json.loads((ROOT / "public" / "narration" / "durations.json").read_text())

# (output, source, [(start, raw_duration), ...], target_duration, crop or None)
SEGMENTS = [
    ("s1_setup.mp4", "newscycle_1.mp4", [(16, 46)], DURATIONS["a_setup"], None),
    ("s2_scout.mp4", "newscycle_1.mp4", [(100, 52)], DURATIONS["b_scout"], None),
    ("s3_research.mp4", "newscycle_2.mp4", [(70, 34)], DURATIONS["c_research"], None),
    ("s4_qa.mp4", "newscycle_1.mp4", [(258, 30)], DURATIONS["d_qa"], "crop=1480:832:430:204,scale=1920:1080"),
    ("s5_writer.mp4", "newscycle_2.mp4", [(146, 6), (159, 14)], DURATIONS["e_writer"], None),
    ("s6_memory.mp4", "newscycle_1.mp4", [(330, 26)], DURATIONS["f_memory"] + 1.5, None),
]

for name, src_name, ranges, target_dur, crop in SEGMENTS:
    raw_total = sum(duration for _, duration in ranges)
    speed = raw_total / target_dur
    src = SRC_DIR / src_name
    out = OUT_DIR / name

    if len(ranges) == 1:
        start, raw_dur = ranges[0]
        vf = f"setpts=PTS/{speed:.4f},fps=30"
        if crop:
            vf = f"{crop},{vf}"
        cmd = [
            "ffmpeg", "-y", "-v", "error",
            "-ss", str(start), "-i", str(src), "-t", str(raw_dur),
            "-vf", vf, "-an",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "17",
            str(out),
        ]
    else:
        inputs = []
        for start, raw_dur in ranges:
            inputs += ["-ss", str(start), "-i", str(src)]
        labels = "".join(f"[{i}:v]" for i in range(len(ranges)))
        trims = "".join(
            f"[{i}:v]trim=0:{ranges[i][1]},setpts=PTS-STARTPTS[v{i}];" for i in range(len(ranges))
        )
        concat_in = "".join(f"[v{i}]" for i in range(len(ranges)))
        cmd = [
            "ffmpeg", "-y", "-v", "error",
            *inputs,
            "-filter_complex", f"{trims}{concat_in}concat=n={len(ranges)}:v=1:a=0,setpts=PTS/{speed:.4f},fps=30",
            "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "17",
            str(out),
        ]
    subprocess.run(cmd, check=True)
    print(f"{name}: speed={speed:.2f}x -> {out.stat().st_size // 1024} KB")
