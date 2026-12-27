#!/usr/bin/env python3
# =============================================================================
#  ep_tts.py · Python — the voices of "เจ้าเก๊ก ตอน บั๊กตัวสุดท้าย", made with
#  gTTS (Google's Thai text-to-speech; only the script's lines are sent).
#  One synthetic voice becomes three characters with ffmpeg:
#    N  the narrator   natural pitch, a storyteller's pace (×1.3)
#    K  Kek            pitched up a little, quick and bouncy
#    B  the bug        pitched up high with a wobble: small and cheeky
#  Each line of src/data/bug_episode.json becomes assets/voice/bug/<id>.wav, its
#  silence trimmed. Takes already on disk are kept: delete one, or pass --force,
#  to make it again. A recorded take with the same name simply replaces it.
#  usage: ep_tts.py EPISODE.json OUT_DIR [--force]
# =============================================================================
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from gtts import gTTS

args = sys.argv[1:]
ep, out = json.load(open(args[0], encoding="utf-8")), Path(args[1])
force = "--force" in args
if Path("/root/.ccr/ca-bundle.crt").exists():                # behind a TLS-inspecting proxy
    os.environ.setdefault("REQUESTS_CA_BUNDLE", "/root/.ccr/ca-bundle.crt")
out.mkdir(parents=True, exist_ok=True)

TRIM = ("silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04,"
        "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse")
# pitch × speed, then the pace corrected back with atempo (pitch kept)
VOICE = {
    "N": "aresample=44100,atempo=1.3",
    "K": "aresample=44100,asetrate=51156,aresample=44100,atempo=1.12",          # ×1.16 pitch
    "B": "aresample=44100,asetrate=63945,aresample=44100,atempo=0.93,vibrato=f=6.5:d=0.18",   # ×1.45 pitch
}
made = 0
for ln in ep["lines"]:
    dst = out / f"{ln['id']}.wav"
    if dst.exists() and not force:
        continue
    with tempfile.TemporaryDirectory() as tmp:
        mp3 = Path(tmp) / "line.mp3"
        gTTS(ln["text"], lang="th").save(str(mp3))
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp3), "-af",
                        f"{TRIM},{VOICE[ln['who']]},highpass=f=90", "-ac", "1", "-ar", "44100", str(dst)], check=True)
    made += 1
    print(f"ep_tts: {ln['id']} {ln['who']} · {ln['text']}", flush=True)
print(f"ep_tts: {made} new takes in {out}")
