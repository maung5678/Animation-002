#!/usr/bin/env python3
# =============================================================================
#  gold_timing.py · Python — fits the gold short's picture to its voice-over.
#  The picture is written on its own 111.5 s "story" clock. Each narration line
#  (src/data/gold_narration.tsv) owns a stretch of that clock; when its take
#  (assets/voice/gold/<id>.wav) runs longer than the stretch, the stretch is
#  slowed down to fit, and when it is shorter the picture keeps its pace.
#  Writes {duration, anchors: [[real_s, story_s], …], lines: [{id, at, file}]}:
#  gold.js maps real time to story time through the anchors, gold_score.py
#  places each take at its `at` and maps every cue through the same anchors.
#  With no takes on disk the map is the identity and the short is unchanged.
#  usage: gold_timing.py NARRATION.tsv VOICE_DIR OUT.json
# =============================================================================
import json
import subprocess
import sys
from pathlib import Path

STORY = 111.5
LEAD, TAIL = 0.12, 0.38          # breath before a line, and after it before the picture moves on

tsv, voice_dir, out = sys.argv[1], Path(sys.argv[2]), sys.argv[3]
rows = []
for line in Path(tsv).read_text(encoding="utf-8").splitlines():
    if not line.strip() or line.startswith("#"):
        continue
    i, a, b, text = line.split("\t")
    rows.append((i, float(a), float(b), text))


def length(f):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)],
                       capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


anchors, lines = [[0.0, 0.0]], []
real, story = 0.0, 0.0
for i, a, b, _ in rows:
    real += a - story                      # the picture between lines keeps its own pace
    anchors.append([round(real, 4), a])
    take = voice_dir / f"{i}.wav"
    span = b - a
    if take.exists():
        need = LEAD + length(take) + TAIL
        span_real = max(need, span * 0.8)  # never rush the picture by more than a fifth
        lines.append({"id": i, "at": round(real + LEAD, 4), "file": str(take)})
    else:
        span_real = span
    real += span_real
    story = b
    anchors.append([round(real, 4), b])
real += STORY - story
anchors.append([round(real, 4), STORY])

# drop repeated points (a line starting exactly where the last one ended)
clean = []
for p in anchors:
    if clean and abs(clean[-1][1] - p[1]) < 1e-9:
        clean[-1] = p if p[0] > clean[-1][0] else clean[-1]
        continue
    clean.append(p)
Path(out).write_text(json.dumps({"duration": round(real, 3), "anchors": clean, "lines": lines}, ensure_ascii=False))
print(f"gold_timing: {len(lines)}/{len(rows)} lines voiced, {STORY:.1f} s story → {real:.1f} s")
