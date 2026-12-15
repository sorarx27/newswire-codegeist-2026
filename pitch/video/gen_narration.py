"""Generate per-section narration with local Piper TTS (Amy voice).

Sentence-by-sentence synthesis with inserted silences for natural pacing,
slower length scale, and phonetic respellings for words Piper mispronounces
in plain text (the on-screen script keeps correct spelling; only the TTS
input is respelled).
"""
import json
import re
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VOICE = ROOT / "voice-amy.onnx"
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
        "cards appear, scored by the QA Editor across timeliness, momentum, audience utility, niche "
        "fit, and novelty."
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
        "Every decision feeds editorial memory, so the desk gets sharper every cycle. Approvals, "
        "rejections, and saves all teach Scout what this newsroom values. NewsWire. Built on Forge, "
        "for Codegeist 2026."
    ),
}

# Applied to the TTS input only (never shown on screen).
RESPELLINGS = [
    (r"\bniche\b", "neesh"),
    (r"\bNiche\b", "Neesh"),
    (r"\bQA\b", "Q A"),
    (r"\bHTML\b", "H T M L"),
    (r"\bRSS\b", "R S S"),
    (r"\bCMS\b", "C M S"),
]

SENTENCE_PAUSE_S = 0.38


def respell(text: str) -> str:
    for pattern, replacement in RESPELLINGS:
        text = re.sub(pattern, replacement, text)
    return text


def synth_sentence(text: str, out_path: Path) -> None:
    subprocess.run(
        [sys.executable, "-m", "piper", "-m", str(VOICE), "--length-scale", "1.15", "-f", str(out_path)],
        input=respell(text).encode("utf-8"),
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


durations = {}
with tempfile.TemporaryDirectory() as tmp:
    tmp_dir = Path(tmp)
    for name, text in SECTIONS.items():
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]
        chunks = []
        for idx, sentence in enumerate(sentences):
            piece = tmp_dir / f"{name}_{idx}.wav"
            synth_sentence(sentence, piece)
            with wave.open(str(piece), "rb") as wav:
                chunks.append((wav.getparams(), wav.readframes(wav.getnframes())))
        out = OUT_DIR / f"{name}.wav"
        params = chunks[0][0]
        with wave.open(str(out), "wb") as wav:
            wav.setparams(params)
            silence = b"\x00" * (params.nchannels * params.sampwidth * int(params.framerate * SENTENCE_PAUSE_S))
            for idx, (_, frames) in enumerate(chunks):
                wav.writeframes(frames)
                if idx < len(chunks) - 1:
                    wav.writeframes(silence)
        with wave.open(str(out), "rb") as wav:
            seconds = wav.getnframes() / wav.getframerate()
        durations[name] = round(seconds, 2)
        print(name, durations[name], "s,", len(sentences), "sentences")

(OUT_DIR / "durations.json").write_text(json.dumps(durations, indent=2))
print("total narration:", round(sum(durations.values()), 1), "s")
