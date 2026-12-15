"""Generate per-section narration WAVs with local Piper TTS and report durations."""
import json
import subprocess
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VOICE = ROOT / "voice.onnx"
OUT_DIR = ROOT / "public" / "narration"
OUT_DIR.mkdir(parents=True, exist_ok=True)

SECTIONS = {
    "a_setup": (
        "Meet NewsWire, an editorial desk inside Jira and Confluence. Setup takes two minutes. "
        "Connect a project and a Confluence space, choose a niche — technology, health, finance, "
        "or your own — and define your topics. Nothing runs until you press the button."
    ),
    "b_scout": (
        "Press Run news cycle. Scout searches live news topic by topic — Google News plus any RSS "
        "feeds you configure, no API keys — remembering every past editorial decision. Three candidate "
        "cards appear, scored by the QA Editor, including a real coverage signal: how many outlets are "
        "chasing the same story."
    ),
    "c_research": (
        "You pick the story — or save candidates for later, or discard the slate entirely. Research "
        "then builds a sourced brief in Confluence, fetching the story plus corroborating coverage "
        "from other outlets."
    ),
    "d_qa": (
        "Then verification. Every factual claim is checked deterministically against the fetched "
        "sources, then reviewed semantically. Here, three claims came back unverified. The draft was "
        "declined, and automatically sent back for one revision before a human has to step in."
    ),
    "e_writer": (
        "Once QA approves, the Writer drafts in your house voice — learned from your Confluence style "
        "guide and past articles. The draft lands in Confluence, ready to copy as HTML, plain text, "
        "or Markdown into any CMS, and assigned to an editor to publish."
    ),
    "f_memory": (
        "Every decision feeds editorial memory, so the desk gets sharper every cycle. On our test desk, "
        "ninety-seven percent of checked claims passed. NewsWire. Built on Forge, for Codegeist 2026."
    ),
}

durations = {}
for name, text in SECTIONS.items():
    out = OUT_DIR / f"{name}.wav"
    subprocess.run(
        [sys.executable, "-m", "piper", "-m", str(VOICE), "-f", str(out)],
        input=text.encode("utf-8"),
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    with wave.open(str(out), "rb") as wav:
        seconds = wav.getnframes() / wav.getframerate()
    durations[name] = round(seconds, 2)
    print(name, durations[name], "s")

(OUT_DIR / "durations.json").write_text(json.dumps(durations, indent=2))
print("total narration:", round(sum(durations.values()), 1), "s")
