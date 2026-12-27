#!/usr/bin/env python3
# =============================================================================
#  ep_timing.py · Python (numpy) — fits "บั๊กตัวสุดท้าย" to its voices.
#  Lays each beat's lines in order (never two at once), grows a beat when its
#  lines need more room than planned, and measures every take frame by frame
#  so Kek's and the bug's mouths open with their own words (lip sync at 30 fps).
#  Writes the timing JSON all four styles and the score read, plus a Thai SRT.
#  usage: ep_timing.py EPISODE.json VOICE_DIR OUT.json [OUT.srt]
# =============================================================================
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

SR, FPS = 44100, 30
GAP, TAIL = 0.14, 0.45
ep = json.load(open(sys.argv[1], encoding="utf-8"))
vdir, out = Path(sys.argv[2]), Path(sys.argv[3])
srt = Path(sys.argv[4]) if len(sys.argv) > 4 else None


def load(f):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32)


beats, lines, t = [], [], 0.0
takes = {}
for b in ep["beats"]:
    start, cursor = t, t
    for ln in (l for l in ep["lines"] if l["beat"] == b["id"]):
        f = vdir / f"{ln['id']}.wav"
        if not f.exists():
            continue
        x = load(f); takes[ln["id"]] = x
        s = max(start + ln["at"], cursor + GAP)
        e = s + len(x) / SR
        lines.append({"id": ln["id"], "who": ln["who"], "beat": b["id"], "text": ln["text"],
                      "start": round(s, 3), "end": round(e, 3), "file": str(f)})
        cursor = e
    dur = max(b["plan"], cursor - start + TAIL)
    beats.append({"id": b["id"], "start": round(start, 3), "dur": round(dur, 3), "plan": b["plan"]})
    t += dur
DUR = round(t, 3)

# mouths: the loudness of each speaker's words, frame by frame, 0…1
nf = int(np.ceil(DUR * FPS)) + 1
mouth = {"K": np.zeros(nf), "B": np.zeros(nf), "N": np.zeros(nf)}
for ln in lines:
    x = takes[ln["id"]]
    hop = SR // FPS
    fr = [np.sqrt(np.mean(x[i:i + hop] ** 2)) for i in range(0, len(x), hop)]
    fr = np.array(fr) / (np.percentile(fr, 95) + 1e-9)
    i0 = int(round(ln["start"] * FPS))
    seg = np.clip(fr, 0, 1.2)[: nf - i0]
    mouth[ln["who"]][i0:i0 + len(seg)] = np.maximum(mouth[ln["who"]][i0:i0 + len(seg)], seg)
for k in mouth:                                       # a mouth can't snap shut in one frame
    m = mouth[k]
    for i in range(1, len(m)):
        m[i] = max(m[i], m[i - 1] * 0.55)

sfx = []
bmap = {b["id"]: b for b in beats}
for c in ep["sfx"]:
    sfx.append([round(bmap[c[0]]["start"] + c[1], 3), c[2]] + c[3:])
music = []
for m in ep["music"]:
    b = bmap[m[0]]
    music.append([b["start"], round(b["start"] + b["dur"], 3), m[1]] + ([round(b["start"] + m[2], 3)] if len(m) > 2 else []))

json.dump({"title": ep["title"], "duration": DUR, "fps": FPS, "beats": beats, "lines": lines, "sfx": sfx, "music": music,
           "mouth": {k: [round(float(v), 2) for v in m] for k, m in mouth.items()}},
          open(out, "w", encoding="utf-8"), ensure_ascii=False)
if srt:
    def ts(s):
        ms = int(round(s * 1000)); return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"
    srt.write_text("".join(f"{i}\n{ts(l['start'])} --> {ts(l['end'] + 0.25)}\n{l['text']}\n\n"
                           for i, l in enumerate(lines, 1)), encoding="utf-8")
grown = [f"{b['id']}+{b['dur'] - b['plan']:.1f}" for b in beats if b["dur"] > b["plan"] + 0.01]
print(f"ep_timing: {len(lines)} lines, {DUR:.1f} s" + (f" (grown: {', '.join(grown)})" if grown else ""))
