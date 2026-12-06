#!/usr/bin/env python3
"""compile_timeline.py · Python

Reads the SQLite storyboard (built from story/storyboard.sql) and compiles it
into the data files every other language in the pipeline consumes:

  timeline.json   → JavaScript engine (picture), Go (sound), Ruby (subtitles)
  cues.json       → Go SFX renderer (every sound cue, incl. generated key clicks)
  timeline.lua    → Lua music score (section boundaries + beats)
  dialogue.tsv    → Java Thai segmenter
  particles.cfg   → C particle simulator

Usage: compile_timeline.py <storyboard.db> <out_dir> [hello.txt]
"""
from __future__ import annotations

import json
import math
import re
import sqlite3
import sys
from pathlib import Path

LOG_LINES = 24          # bootlog.awk always emits exactly this many lines
LOG_STEP = 0.075        # seconds between log lines in the terminal scene
ERASE_CPS = 14.0        # backspace speed


def ground_fn(layers: dict, name: str):
    """y(x) for a ground layer, anchored so that y(anchor_x) == anchor_y."""
    L = layers[name]
    ax, ay, terms = L["anchor"][0], L["anchor"][1], L["terms"]

    def y(x: float) -> float:
        return ay + sum(a * (math.sin(f * x + p) - math.sin(f * ax + p)) for a, f, p in terms)

    return y


def main() -> None:
    db_path, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    hello = "Hello, World!"
    if len(sys.argv) > 3 and Path(sys.argv[3]).exists():
        hello = Path(sys.argv[3]).read_text(encoding="utf-8").strip() or hello
    out_dir.mkdir(parents=True, exist_ok=True)

    con = sqlite3.connect(db_path)
    con.row_factory = sqlite3.Row
    q = lambda sql, *a: [dict(r) for r in con.execute(sql, a)]

    meta = {r["key"]: r["value"] for r in q("SELECT * FROM meta")}
    fps = int(meta["fps"])

    scenes = q("SELECT * FROM scenes ORDER BY start")
    start_of = {s["code"]: s["start"] for s in scenes}
    for s in scenes:
        s["end"] = round(s["start"] + s["duration"], 4)
    duration = max(s["end"] for s in scenes)

    beats = {}
    for b in q("SELECT * FROM beats"):
        beats[f'{b["scene"]}.{b["name"]}'] = round(start_of[b["scene"]] + b["t"], 4)

    def at(scene: str, beat: str, offset: float = 0.0) -> float:
        return round(beats[f"{scene}.{beat}"] + offset, 4)

    def resolve_ref(v: str) -> str:
        m = re.fullmatch(r"@([a-z0-9_]+)\.([a-z0-9_]+)([+-][0-9.]+)?", v)
        if not m:
            return v
        return f'{at(m.group(1), m.group(2), float(m.group(3) or 0)):.4f}'

    # ---------------------------------------------------------- world layout
    layers = {}
    for L in q("SELECT * FROM ground_layers ORDER BY depth"):
        layers[L["layer"]] = {
            "depth": L["depth"], "parallax": L["parallax"],
            "anchor": [L["anchor_x"], L["anchor_y"]], "terms": [],
        }
    for t in q("SELECT * FROM ground_terms"):
        layers[t["layer"]]["terms"].append([t["amp"], t["freq"], t["phase"]])
    near = ground_fn(layers, "near")

    places = {}
    for p in q("SELECT * FROM places"):
        y = p["y"] if p["y"] is not None else near(p["x"])
        places[p["name"]] = [round(p["x"], 2), round(y, 2)]

    # -------------------------------------------------------------- dialogue
    dialogue = []
    for d in q("""SELECT d.*, b.t AS bt FROM dialogue d
                  JOIN beats b ON b.scene = d.scene AND b.name = d.beat"""):
        text = hello if d["text_th"] == "@BF" else d["text_th"]
        dialogue.append({
            "id": d["id"], "speaker": d["speaker"], "emotion": d["emotion"],
            "t": at(d["scene"], d["beat"], d["offset"]),
            "text_th": text, "text_en": d["text_en"], "hold": d["hold"],
        })
    dialogue.sort(key=lambda d: d["t"])

    # ------------------------------------------------------------- terminal
    terminal = []
    for r in q("SELECT * FROM terminal ORDER BY id"):
        text = hello if r["text"] == "@BF" else r["text"]
        terminal.append({"t": at("s1_boot", r["beat"]), "kind": r["kind"], "text": text, "cps": r["cps"]})

    # ---------------------------------------------------------- code panels
    panels = []
    for p in q("SELECT * FROM code_panels ORDER BY id"):
        t0 = at(p["scene"], p["beat"], p["offset"])
        panel = {
            "id": p["id"], "grp": p["grp"], "lang": p["lang"], "file": p["file"],
            "code": p["code"], "cps": p["cps"], "t": t0,
            "typed": round(t0 + len(p["code"]) / p["cps"], 4),
            "close": at(p["scene"], p["close_beat"], p["close_offset"]),
            "erase": at(p["scene"], p["erase_beat"]) if p["erase_beat"] else None,
            "anchor": p["anchor"],
        }
        panels.append(panel)

    # ------------------------------------------------------------ sound cues
    cues = []
    for x in q("""SELECT x.*, b.t AS bt FROM sfx x
                  JOIN beats b ON b.scene = x.scene AND b.name = x.beat"""):
        cues.append({"t": at(x["scene"], x["beat"], x["offset"]), "kind": x["kind"],
                     "gain": x["gain"], "pan": x["pan"], "dur": x["dur"]})
    # typing clicks are generated, so picture and sound can never drift apart
    for p in panels:
        for i, ch in enumerate(p["code"]):
            if not ch.isspace():
                cues.append({"t": round(p["t"] + i / p["cps"], 4), "kind": "key",
                             "gain": 0.32, "pan": 0.25, "dur": 0, "seed": p["id"] * 1000 + i})
        if p["erase"] is not None:
            for i in range(len(p["code"])):
                cues.append({"t": round(p["erase"] + i / ERASE_CPS, 4), "kind": "backspace",
                             "gain": 0.30, "pan": 0.25, "dur": 0, "seed": 9000 + i})
            p["erased"] = round(p["erase"] + len(p["code"]) / ERASE_CPS, 4)
    for r in terminal:
        if r["kind"] == "type":
            for i, ch in enumerate(r["text"]):
                if not ch.isspace():
                    cues.append({"t": round(r["t"] + i / r["cps"], 4), "kind": "key",
                                 "gain": 0.42, "pan": 0.0, "dur": 0, "seed": int(r["t"] * 100) + i})
            cues.append({"t": round(r["t"] + len(r["text"]) / r["cps"] + 0.12, 4), "kind": "enter",
                         "gain": 0.45, "pan": 0.0, "dur": 0})
        elif r["kind"] == "log":
            for i in range(LOG_LINES):
                cues.append({"t": round(r["t"] + i * LOG_STEP, 4), "kind": "tick",
                             "gain": 0.22, "pan": 0.0, "dur": 0, "seed": 500 + i})
        elif r["kind"] == "out" and r["text"] == "@SUMMARY":
            cues.append({"t": r["t"], "kind": "beep_ok", "gain": 0.5, "pan": 0.0, "dur": 0})
    cues.sort(key=lambda c: c["t"])

    # ---------------------------------------------------------------- music
    music = []
    for m in q("SELECT * FROM music_sections"):
        s = next(s for s in scenes if s["code"] == m["scene"])
        music.append({"name": m["name"], "t0": s["start"], "t1": s["end"], "bpm": m["bpm"], "mood": m["mood"]})
    music.sort(key=lambda m: m["t0"])

    # ------------------------------------------------------------- emitters
    emitters = []
    for e in q("SELECT * FROM emitters"):
        px, py = places[e["place"]]
        params = {}
        for kv in e["params"].split():
            k, v = kv.split("=", 1)
            params[k] = float(resolve_ref(v))
        emitters.append({
            "name": e["name"], "kind": e["kind"], "count": e["count"],
            "t0": at(e["scene"], e["beat"], e["offset"]), "dur": e["duration"],
            "x": round(px + e["dx"], 2), "y": round(py + e["dy"], 2), "params": params,
        })

    languages = q("SELECT * FROM languages ORDER BY ord")

    timeline = {
        "meta": {**meta, "fps": fps, "width": int(meta["width"]), "height": int(meta["height"])},
        "duration": duration, "frames": int(round(duration * fps)),
        "scenes": scenes, "beats": beats, "dialogue": dialogue, "terminal": terminal,
        "log": {"lines": LOG_LINES, "step": LOG_STEP},
        "panels": panels, "music": music, "ground": layers, "places": places,
        "emitters": emitters, "languages": languages, "hello": hello,
    }
    (out_dir / "timeline.json").write_text(json.dumps(timeline, ensure_ascii=False, indent=1), encoding="utf-8")
    (out_dir / "cues.json").write_text(json.dumps({"duration": duration, "cues": cues,
                                                    "dialogue": dialogue}, ensure_ascii=False, indent=1), encoding="utf-8")

    # Lua: a plain table literal the score can dofile()
    def lua_str(s: str) -> str:
        return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'
    lua = ["-- generated by compile_timeline.py · do not edit", "return {",
           f"  duration = {duration},", "  sections = {"]
    for m in music:
        lua.append(f'    {{ name = {lua_str(m["name"])}, t0 = {m["t0"]}, t1 = {m["t1"]}, bpm = {m["bpm"]}, mood = {lua_str(m["mood"])} }},')
    lua += ["  },", "  beats = {"]
    for k, v in sorted(beats.items(), key=lambda kv: kv[1]):
        lua.append(f'    [{lua_str(k)}] = {v},')
    lua += ["  },", "  dialogue = {"]
    for d in dialogue:
        lua.append(f'    {{ t = {d["t"]}, speaker = {lua_str(d["speaker"])} }},')
    lua += ["  },", "}"]
    (out_dir / "timeline.lua").write_text("\n".join(lua) + "\n", encoding="utf-8")

    with open(out_dir / "dialogue.tsv", "w", encoding="utf-8") as f:
        for d in dialogue:
            f.write(f'{d["id"]}\t{d["speaker"]}\t{d["emotion"]}\t{d["t"]}\t{d["hold"]}\t{d["text_th"]}\n')

    with open(out_dir / "particles.cfg", "w", encoding="utf-8") as f:
        f.write(f"# generated by compile_timeline.py\nfps {fps}\n")
        for name in ("near", "mid", "far"):
            L = layers[name]
            f.write(f'ground {name} {L["anchor"][0]} {L["anchor"][1]} ' +
                    " ".join(f"{a} {fr} {p}" for a, fr, p in L["terms"]) + "\n")
        for e in emitters:
            kv = " ".join(f"{k}={v:g}" for k, v in e["params"].items())
            f.write(f'emit {e["name"]} {e["kind"]} {e["t0"]:.4f} {e["dur"]} {e["count"]} {e["x"]} {e["y"]} {kv}\n')

    print(f"[py] timeline: {len(scenes)} scenes, {len(beats)} beats, {len(dialogue)} lines, "
          f"{len(panels)} panels, {len(cues)} sound cues, {len(emitters)} emitters, "
          f"{duration:.1f}s = {timeline['frames']} frames")


if __name__ == "__main__":
    main()
