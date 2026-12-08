#!/usr/bin/env python3
# =============================================================================
#  gold_tts.py · Python — a synthetic Thai voice-over for the gold short, made
#  with gTTS (Google's Thai text-to-speech; only the script's lines are sent).
#  Each line of src/data/gold_narration.tsv becomes assets/voice/gold/<id>.wav:
#  the silence trimmed from both ends and the pace lifted to a storyteller's (×1.4, pitch kept),
#  so it sounds like a storyteller, not a dictionary. Takes already on disk are
#  kept: delete one, or pass --force, to make it again. A recorded take with
#  the same name simply replaces the synthetic one.
#  usage: gold_tts.py NARRATION.tsv OUT_DIR [--tempo 1.4] [--force]
# =============================================================================
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from gtts import gTTS

args = sys.argv[1:]
tsv, out = Path(args[0]), Path(args[1])
tempo = float(args[args.index("--tempo") + 1]) if "--tempo" in args else 1.4
force = "--force" in args
if Path("/root/.ccr/ca-bundle.crt").exists():                # behind a TLS-inspecting proxy
    os.environ.setdefault("REQUESTS_CA_BUNDLE", "/root/.ccr/ca-bundle.crt")
out.mkdir(parents=True, exist_ok=True)

trim = ("silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,"
        "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse")
made = 0
for line in tsv.read_text(encoding="utf-8").splitlines():
    if not line.strip() or line.startswith("#"):
        continue
    i, _, _, text = line.split("\t")
    dst = out / f"{i}.wav"
    if dst.exists() and not force:
        continue
    with tempfile.TemporaryDirectory() as tmp:
        mp3 = Path(tmp) / "line.mp3"
        gTTS(text, lang="th").save(str(mp3))
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp3), "-af", f"{trim},atempo={tempo},highpass=f=80",
                        "-ac", "1", "-ar", "44100", str(dst)], check=True)
    made += 1
    print(f"gold_tts: {i} · {text[:40]}", flush=True)
print(f"gold_tts: {made} new takes in {out}")
