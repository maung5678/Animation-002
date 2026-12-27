#!/usr/bin/env python3
# =============================================================================
#  ep_score.py · Python (numpy) — the music, the sound effects and the voice
#  mix of "เจ้าเก๊ก ตอน บั๊กตัวสุดท้าย", in one of four flavours so each look
#  sounds like itself:
#    dio    lo-fi: electric piano, sub bass, soft drums, vinyl crackle
#    paper  handmade: ukulele-like plucks, glockenspiel, woodblock, shaker
#    pixel  8-bit: pulse-wave arpeggios, triangle bass, noise drums, blips
#    comic  action: brass stabs, string pad, timpani, big hits
#    voice  the voices alone (for the side-by-side contest video)
#  The same cues, moods and voices for all four (from the timing file), so the
#  contest is fair. Deterministic: the same input makes the same file.
#  usage: ep_score.py STYLE TIMING.json OUT.wav
# =============================================================================
import json
import subprocess
import sys
import wave

import numpy as np

STYLE, TIMING, OUT = sys.argv[1], json.load(open(sys.argv[2], encoding="utf-8")), sys.argv[3]
SR = 44100
DUR = TIMING["duration"]
N = int((DUR + 0.5) * SR)
rng = np.random.default_rng({"dio": 1, "paper": 2, "pixel": 3, "comic": 4, "voice": 5}[STYLE])
mus = np.zeros((2, N), np.float32)
sfx = np.zeros((2, N), np.float32)
CHIP = STYLE == "pixel"


def put(buf, t, x, gain=1.0, pan=0.0):
    i = int(t * SR)
    if i >= N or i < 0:
        return
    x = np.asarray(x, np.float32)[: N - i] * gain
    buf[0, i:i + len(x)] += x * np.sqrt(0.5 * (1 - pan))
    buf[1, i:i + len(x)] += x * np.sqrt(0.5 * (1 + pan))


def env(n, a, r):
    e = np.ones(n, np.float32)
    na, nr = min(n, max(1, int(a * SR))), min(n, max(1, int(r * SR)))
    e[:na] = np.linspace(0, 1, na)
    e[-nr:] *= np.linspace(1, 0, nr)
    return e


def tt(d):
    return np.arange(int(d * SR)) / SR


def osc(f, d, kind="sine", duty=0.5):
    """f may be a number or an array (a sweep)"""
    t = tt(d)
    f = np.broadcast_to(np.asarray(f, np.float64), t.shape) if np.ndim(f) else np.full(t.shape, f)
    ph = np.cumsum(f) / SR
    if kind == "sine":
        return np.sin(2 * np.pi * ph).astype(np.float32)
    if kind == "square":
        return np.where((ph % 1) < duty, 1.0, -1.0).astype(np.float32) * 0.6
    if kind == "tri":
        return (2 * np.abs(2 * (ph % 1) - 1) - 1).astype(np.float32)
    if kind == "saw":
        return (2 * (ph % 1) - 1).astype(np.float32) * 0.7


def add(*xs):                                         # sum sounds of different lengths
    n = max(len(x) for x in xs)
    out = np.zeros(n, np.float32)
    for x in xs:
        out[: len(x)] += x
    return out


def noise(d):
    return rng.standard_normal(int(d * SR)).astype(np.float32)


def lp(x, k):                                         # moving average low-pass
    k = max(1, int(k))
    c = np.cumsum(np.concatenate([np.zeros(k, np.float32), x]))
    return ((c[k:] - c[:-k]) / k).astype(np.float32)


def hp(x, k):
    return (x - lp(x, k)).astype(np.float32)


def hz(n):
    names = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}
    return 440.0 * 2 ** ((names[n[:-1]] + 12 * (int(n[-1]) - 4) - 9) / 12)


CH = {"Am": ["A", "C", "E"], "F": ["F", "A", "C"], "C": ["C", "E", "G"], "G": ["G", "B", "D"], "Dm": ["D", "F", "A"],
      "E": ["E", "G#", "B"], "Em": ["E", "G", "B"]}


def chord(name, o=3):
    out, last = [], 0
    for n in CH[name]:
        f = hz(n + str(o))
        while f <= last:
            f *= 2
        out.append(f); last = f
    return out


# ------------------------------------------------------------ instruments --
def epiano(f, d):
    t = tt(d)
    mod = np.sin(2 * np.pi * f * 2 * t) * 1.2 * np.exp(-t * 3)
    x = np.sin(2 * np.pi * f * t + mod) * np.exp(-t * 1.6) * (1 + 0.15 * np.sin(2 * np.pi * 4.5 * t))
    return (x * env(len(t), 0.004, 0.1)).astype(np.float32)


def pluck(f, d=0.5, bright=1.0):
    t = tt(d)
    x = sum(w * np.sin(2 * np.pi * f * k * t) * np.exp(-t * (3 + k * 2.2 / bright)) for k, w in ((1, 1), (2, 0.6), (3, 0.35), (4, 0.2), (5, 0.1)))
    return (x * env(len(t), 0.002, 0.05)).astype(np.float32)


def bell(f, d=1.2):
    t = tt(d)
    x = sum(w * np.sin(2 * np.pi * f * k * t) * np.exp(-t * (2.2 + k)) for k, w in ((1, 1), (2.76, 0.45), (5.4, 0.22), (8.9, 0.08)))
    return (x * env(len(t), 0.001, 0.1)).astype(np.float32)


def chip(f, d, duty=0.25, decay=6):
    t = tt(d)
    return (osc(f, d, "square", duty) * np.exp(-t * decay) * env(len(t), 0.002, 0.02)).astype(np.float32)


def brass(f, d):
    t = tt(d)
    x = osc(f, d, "saw") + osc(f * 1.005, d, "saw")
    k = int(6 + 30 * (1 - np.exp(-t * 18)).mean())
    x = lp(x, 3) * 0.6 + lp(x, 9) * 0.4
    return (x * env(len(t), 0.03, 0.12) * (0.75 + 0.25 * np.exp(-t * 6))).astype(np.float32)


def pad(fs, d, kind="sine"):
    x = np.zeros(int(d * SR), np.float32)
    for f in fs:
        for det in (0.996, 1.004):
            y = osc(f * det, d, kind)
            if kind == "saw":
                y = lp(y, 14)
            x += y[: len(x)]
    return x * env(len(x), min(0.6, d / 3), min(0.8, d / 3)) / len(fs) / 2


def kick(chip_=False):
    t = tt(0.35)
    f = 120 * np.exp(-t * 28) + 42
    x = osc(f, 0.35, "square" if chip_ else "sine") * np.exp(-t * 9)
    return x.astype(np.float32)


def snare(d=0.18, soft=1.0):
    t = tt(d)
    return (hp(noise(d), 4) * np.exp(-t * 22 / soft) * 0.5 + osc(190, d) * np.exp(-t * 30) * 0.3).astype(np.float32)


def hat(d=0.05):
    t = tt(d)
    return (hp(noise(d), 2) * np.exp(-t * 70) * 0.35).astype(np.float32)


def block(f=900):                                     # woodblock
    t = tt(0.12)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t * 45) + np.sin(2 * np.pi * f * 2.6 * t) * np.exp(-t * 60) * 0.4).astype(np.float32)


def timp(f=70):
    t = tt(1.2)
    return (np.sin(2 * np.pi * f * t + np.sin(2 * np.pi * f * 1.5 * t) * 0.6 * np.exp(-t * 4)) * np.exp(-t * 3) + lp(noise(1.2), 20) * np.exp(-t * 12) * 0.4).astype(np.float32)


# ------------------------------------------------------------------ moods --
MOOD = {   # chords, beats per minute, energy 0…1
    "night": (["Am", "F", "C", "G"], 84, 0.35), "tension": (["Am", "Am", "F", "E"], 96, 0.55),
    "chase": (["Am", "G", "F", "E"], 150, 1.0), "tired": (["Dm", "Am"], 64, 0.15),
    "sneak": (["Am", "E"], 100, 0.4), "triumph": (["C", "G", "Am", "F"], 128, 0.9),
    "warm": (["F", "C", "G", "Am"], 88, 0.45), "outro": (["C", "G", "Am", "F"], 108, 0.7),
}


def bar(t, d, ch, beat, en, mood, bi):
    """one bar of the current mood in this style's band"""
    root = chord(ch, 2)[0]
    tri = chord(ch, 4)
    steps = 8
    st = d / steps
    if STYLE == "dio":
        for f in chord(ch, 3) + [tri[1] * 2]:
            put(mus, t, epiano(f, d + 0.4), 0.10, pan=np.sin(f) * 0.4)
        put(mus, t, osc(root, d, "sine") * env(int(d * SR), 0.02, 0.2), 0.22)
        if en > 0.2:
            for j in range(steps):
                if j in (0, 5) or (en > 0.7 and j == 3): put(mus, t + j * st, kick(), 0.35)
                if j in (2, 6): put(mus, t + j * st, snare(0.16, 0.6), 0.16)
                if en > 0.3: put(mus, t + j * st + (st * 0.12 if j % 2 else 0), hat(), 0.12, pan=0.3)
        if mood in ("warm", "outro", "night") and bi % 2 == 1:
            for j, q in enumerate([2, 1, 0, 1]):
                put(mus, t + j * d / 4, epiano(tri[q] * 2, 0.6), 0.06, pan=0.3)
    elif STYLE == "paper":
        for j in range(steps):                       # a strum on 1 and 3, little picks between
            if j in (0, 4):
                for k, f in enumerate(chord(ch, 4)):
                    put(mus, t + j * st + k * 0.018, pluck(f, 0.6), 0.09, pan=-0.2)
            elif en > 0.25 and j in (2, 3, 6, 7):
                put(mus, t + j * st, pluck(tri[j % 3], 0.3), 0.06, pan=0.25)
        put(mus, t, pluck(root, d, 0.6), 0.22)
        if en > 0.3:
            for j in range(steps):
                put(mus, t + j * st, hp(noise(0.06), 2) * np.exp(-tt(0.06) * 50) * 0.3, 0.12 if j % 2 else 0.06, pan=0.4)   # shaker
                if j in (2, 6): put(mus, t + j * st, block(800 if j == 2 else 650), 0.12, pan=-0.3)
        if mood in ("night", "warm", "outro", "triumph") or bi % 2 == 0:
            for j, q in enumerate([0, 2, 1, 2] if bi % 2 else [2, 1, 0, 1]):
                put(mus, t + j * d / 4 + d / 8, bell(tri[q] * 2, 1.0), 0.05, pan=0.35)
    elif STYLE == "pixel":
        arp = chord(ch, 4) + [chord(ch, 5)[0]]
        sub = 16 if en > 0.6 else 8
        for j in range(sub):
            put(mus, t + j * d / sub, chip(arp[j % 4], d / sub * 0.9, 0.25, 4), 0.07, pan=0.2)
        for j in range(4):
            put(mus, t + j * d / 4, osc(root * (2 if j % 2 else 1), d / 4 * 0.9, "tri") * env(int(d / 4 * 0.9 * SR), 0.005, 0.03), 0.2)
        if en > 0.2:
            for j in range(steps):
                if j in (0, 4) or (en > 0.8 and j == 6): put(mus, t + j * st, kick(True), 0.18)
                if j in (2, 6): put(mus, t + j * st, hp(noise(0.08), 2) * np.exp(-tt(0.08) * 30), 0.12)
                if en > 0.5: put(mus, t + j * st, hp(noise(0.02), 1) * 0.5, 0.06)
        if bi % 2 == 1 and mood not in ("tired", "sneak"):
            mel = [tri[2] * 2, tri[1] * 2, tri[0] * 2, tri[1] * 2]
            for j, f in enumerate(mel):
                put(mus, t + j * d / 4, chip(f, d / 4 * 0.8, 0.5, 2), 0.06, pan=-0.2)
    elif STYLE == "comic":
        put(mus, t, pad(chord(ch, 3), d + 0.3, "saw"), 0.16)
        put(mus, t, osc(root, d, "tri") * env(int(d * SR), 0.02, 0.2), 0.2)
        if en > 0.5:
            for j in (0, 3, 6):
                for f in chord(ch, 4):
                    put(mus, t + j * st, brass(f, st * 1.6), 0.05)
            for j in range(steps):
                if j in (0, 4): put(mus, t + j * st, timp(root), 0.35)
                if j % 2 == 1 or en > 0.9: put(mus, t + j * st, snare(0.12), 0.12, pan=0.2)
        elif en > 0.25:
            put(mus, t, timp(root), 0.25)
            for j in (2, 6):
                put(mus, t + j * st, pluck(tri[j % 3], 0.25), 0.08)
        else:
            put(mus, t, timp(root * 0.75), 0.12)


for sec in TIMING["music"]:
    t0, t1, mood = sec[0], sec[1], sec[2]
    if len(sec) > 3:
        t1 = sec[3]                                   # the music stops dead (the alarm)
    chords, bpm, en = MOOD[mood]
    beat = 60 / bpm
    d = beat * 4
    t, bi = t0, 0
    while t < t1 - 0.05:
        bar(t, min(d, t1 - t + 0.05), chords[bi % len(chords)], beat, en, mood, bi)
        t += d; bi += 1
# a sting on the title, a final chord at the end
sting = {"dio": lambda: sum(epiano(f, 2.5) for f in chord("Am", 3)) * 0.15, "paper": lambda: sum(bell(f * 2, 2.0) for f in chord("Am", 4)) * 0.1,
         "pixel": lambda: sum(chip(f, 0.9, 0.5, 2.5) for f in chord("Am", 4)) * 0.1, "comic": lambda: add(brass(hz("A3"), 1.0) * 0.25, timp(55) * 0.4), "voice": lambda: np.zeros(1, np.float32)}[STYLE]
put(mus, 0.0, sting(), 1.0)
cut = [s for s in TIMING["music"] if len(s) > 3]


# -------------------------------------------------------------------- sfx --
def sweep(f0, f1, d, kind="sine", curve=1.0):
    t = tt(d)
    f = f0 * (f1 / f0) ** ((t / d) ** curve)
    return osc(f, d, "square" if CHIP else kind)


def s_type(d):
    x = np.zeros(int(d * SR), np.float32)
    t = 0.0
    while t < d - 0.05:
        k = (chip(1800 + rng.random() * 600, 0.03, 0.5, 60) if CHIP else add(hp(noise(0.03), 2) * np.exp(-tt(0.03) * 120), block(2400) * 0.2))
        i = int(t * SR); x[i:i + len(k)] += k[: len(x) - i]
        t += 0.055 + rng.random() * 0.05
    return x


def s_tick():
    return chip(2600, 0.04, 0.5, 80) if CHIP else add(hp(noise(0.03), 1) * np.exp(-tt(0.03) * 120) * 0.8, block(3200) * 0.3)


def s_knuckle():
    return (chip(300, 0.05, 0.5, 50) if CHIP else hp(noise(0.05), 3) * np.exp(-tt(0.05) * 90) * 1.2)


def s_glitch():
    d = 0.5; x = noise(d)
    x = np.round(x * 3) / 3 * (np.sin(2 * np.pi * 37 * tt(d)) > 0)
    return (x * 0.5 + sweep(1800, 200, d, "square") * 0.3) * env(int(d * SR), 0.01, 0.1)


def s_pop():
    return sweep(400, 1600, 0.12) * np.exp(-tt(0.12) * 25)


def s_land():
    return osc(90 * np.exp(-tt(0.2) * 8) + 40, 0.2, "square" if CHIP else "sine") * np.exp(-tt(0.2) * 18) + lp(noise(0.2), 30) * np.exp(-tt(0.2) * 30) * 0.5


def s_boing():
    d = 0.45; t = tt(d)
    f = 300 * (1 + 0.6 * np.exp(-t * 6) * np.sin(2 * np.pi * 14 * t)) * (1 + t)
    if STYLE == "paper": f = f * 1.2
    return osc(f, d, "square" if CHIP else "sine") * np.exp(-t * 5) * 0.8


def s_whoosh(d=0.45):
    x = lp(noise(d), 10 if not CHIP else 2)[: int(d * SR)]
    return x * np.sin(np.linspace(0, np.pi, len(x))) ** 2 * (3 if not CHIP else 0.6)


def s_crash():
    d = 1.0; t = tt(d)
    x = hp(noise(d), 2) * np.exp(-t * 6) * 0.6
    for f in (2100, 3300, 4700, 2800):
        x += np.sin(2 * np.pi * f * t) * np.exp(-t * (8 + f / 1000)) * 0.25
    x = add(x, s_land())
    if CHIP: x = np.round(x * 4) / 4
    return x


def s_splash():
    d = 0.8; x = noise(d); k = np.linspace(2, 40, len(x))
    y = np.array([0.0] * 0) if False else lp(x, 6) * np.exp(-tt(d) * 3.5)
    return y * 1.2


def s_giggle():
    x = np.zeros(int(0.8 * SR), np.float32)
    for i in range(6):
        k = (chip if CHIP else lambda f, d, *a: osc(f, d) * np.exp(-tt(d) * 10))(1400 + (i % 2) * 300, 0.09, 0.5, 20)
        j = int(i * 0.12 * SR); x[j:j + len(k)] += k[: len(x) - j] * 0.6
    return x


def s_clockspin():
    x = np.zeros(int(1.0 * SR), np.float32); t = 0.0; step = 0.12
    while t < 0.95:
        k = s_tick(); j = int(t * SR); x[j:j + len(k)] += k[: len(x) - j]
        t += step; step = max(0.025, step * 0.8)
    return x


def s_sigh():
    d = 1.0; x = lp(noise(d), 8)
    return x * np.sin(np.linspace(0, np.pi, len(x))) * 0.8 if not CHIP else sweep(500, 200, d, "square", 1) * 0.3 * env(int(d * SR), 0.05, 0.4)


def s_grab():
    return add(s_whoosh(0.18) * 0.7, np.pad(s_land() * 0.5, (int(0.12 * SR), 0)))


def s_tiptoe():
    x = np.zeros(int(0.7 * SR), np.float32)
    for i, f in enumerate([660, 880, 660, 880]):
        k = chip(f, 0.08, 0.5, 30) if CHIP else pluck(f, 0.15) * 0.6
        j = int(i * 0.15 * SR); x[j:j + len(k)] += k[: len(x) - j]
    return x


def s_thump():
    d = 0.6; t = tt(d)
    x = osc(70 * np.exp(-t * 5) + 35, d, "square" if CHIP else "sine") * np.exp(-t * 6) + lp(noise(d), 12) * np.exp(-t * 14) * 0.6
    return x * 1.1


def s_key():
    return (chip(900, 0.07, 0.5, 40) if CHIP else add(hp(noise(0.06), 2) * np.exp(-tt(0.06) * 60), osc(420, 0.08) * np.exp(-tt(0.08) * 40) * 0.6)) * 1.1


def s_zap():
    d = 0.6
    return sweep(2400, 120, d, "square", 0.6) * env(int(d * SR), 0.005, 0.2) * 0.5 + (np.round(noise(d) * 2) / 2) * np.exp(-tt(d) * 6) * 0.2


def s_ding():
    if CHIP:
        return np.concatenate([chip(hz("E6"), 0.1, 0.5, 3), chip(hz("A6"), 0.5, 0.5, 4)])
    return np.concatenate([bell(hz("E6"), 0.12), bell(hz("A6"), 1.0)]) * 0.8


def s_alarm(d):
    x = np.zeros(int(d * SR), np.float32); t = 0.0; hi = True
    while t < d - 0.05:
        k = osc(988 if hi else 740, 0.24, "square") * env(int(0.24 * SR), 0.005, 0.02) * 0.5
        j = int(t * SR); x[j:j + len(k)] += k[: len(x) - j]; t += 0.26; hi = not hi
    return x


def s_rewind():
    d = 0.7
    return sweep(200, 2600, d, "saw", 1.5) * env(int(d * SR), 0.01, 0.1) * 0.4 + hp(noise(d), 3) * 0.1


def s_sparkle():
    x = np.zeros(int(1.2 * SR), np.float32)
    for i, n in enumerate(["A5", "C#6", "E6", "A6", "E7"]):
        k = chip(hz(n), 0.2, 0.5, 8) if CHIP else bell(hz(n), 0.6) * 0.5
        j = int(i * 0.07 * SR); x[j:j + len(k)] += k[: len(x) - j]
    return x


def s_chirp():
    x = np.zeros(int(0.9 * SR), np.float32)
    for i in range(3):
        t = tt(0.1); k = osc(3200 + 1200 * np.sin(2 * np.pi * 18 * t), 0.1, "square" if CHIP else "sine") * np.sin(np.pi * t / 0.1)
        j = int((i * 0.16 + (0.4 if i == 2 else 0)) * SR); x[j:j + len(k)] += k[: len(x) - j] * 0.5
    return x


def s_gasp():
    if STYLE == "comic":
        return add(brass(hz("D#3"), 0.6) * 0.6, timp(60) * 0.5)
    x = lp(noise(0.35), 5)[::-1]
    return x * np.linspace(0, 1, len(x)) ** 2 * 1.5 if not CHIP else sweep(300, 900, 0.25, "square", 1) * 0.4


def s_blep():
    return osc(180 + 40 * np.sin(2 * np.pi * 30 * tt(0.25)), 0.25, "saw" if not CHIP else "square") * env(int(0.25 * SR), 0.01, 0.08) * 0.5


def s_run():
    x = np.zeros(int(0.9 * SR), np.float32)
    for i in range(8):
        k = s_land() * 0.4 if not CHIP else chip(160, 0.04, 0.5, 40)
        j = int(i * 0.1 * SR); x[j:j + len(k)] += k[: len(x) - j]
    return x


GAIN = {"type": 0.35, "tick": 0.3, "knuckle": 0.5, "glitch": 0.45, "pop": 0.4, "gasp": 0.45, "land": 0.6, "blep": 0.35,
        "run": 0.35, "whoosh": 0.35, "boing": 0.4, "crash": 0.7, "splash": 0.45, "giggle": 0.35, "clockspin": 0.4,
        "sigh": 0.35, "grab": 0.45, "tiptoe": 0.35, "thump": 0.8, "key": 0.6, "zap": 0.5, "ding": 0.5, "alarm": 0.32,
        "rewind": 0.45, "sparkle": 0.45, "chirp": 0.3}
restore = next(b for b in TIMING["beats"] if b["id"] == "restore")
for c in TIMING["sfx"]:
    t, name = c[0], c[1]
    if name == "type": x = s_type(c[2])
    elif name == "alarm": x = s_alarm(restore["start"] + 0.85 - t)
    else: x = globals()["s_" + name]()
    g = GAIN[name] * (1.3 if STYLE == "comic" and name in ("crash", "thump", "zap", "key", "land") else 1.0)
    put(sfx, t, x, g, pan=float(np.sin(t * 1.7)) * 0.35)
# under the comic hits, a low boom; under the pixel hits, nothing extra (the chip is the joke)
if STYLE == "comic":
    for c in TIMING["sfx"]:
        if c[1] in ("crash", "thump", "zap"):
            put(sfx, c[0], timp(45), 0.5)
if STYLE == "dio":                                    # vinyl crackle bed
    cr = np.zeros(N, np.float32)
    idx = rng.integers(0, N, int(DUR * 40)); cr[idx] = rng.standard_normal(len(idx)) * 0.4
    mus += lp(cr, 2)[None, :N] * 0.5 + lp(noise(DUR + 0.5), 200)[None, :N] * 0.02

# ------------------------------------------------------------------- voice --
voice = np.zeros(N, np.float32)
for ln in TIMING["lines"]:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", ln["file"], "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).copy()
    x -= x.mean()
    x *= 10 ** (-16 / 20) / (np.sqrt((x ** 2).mean()) + 1e-9)
    i = int(ln["start"] * SR); x = x[: max(0, N - i)]
    voice[i:i + len(x)] += x
if STYLE == "pixel":                                  # the voice through a little speaker, to match
    v2 = hp(voice, 6) * 0.9 + voice * 0.25
    voice = v2 * np.sqrt(np.mean(voice ** 2) / (np.mean(v2 ** 2) + 1e-12))     # same loudness as before

# a little room on the music and effects (dio and comic more, pixel none)
def room(x, amt, d=1.1):
    if amt <= 0: return x
    n = int(d * SR); ir = rng.standard_normal(n).astype(np.float32) * np.exp(-np.arange(n) / SR * 5)
    ir = lp(ir, 3); ir /= np.sqrt((ir ** 2).sum())
    L = 1 << int(np.ceil(np.log2(x.shape[1] + n)))
    y = np.fft.irfft(np.fft.rfft(x, L) * np.fft.rfft(ir, L)[None, :], L)[:, : x.shape[1]].astype(np.float32)
    return x + y * amt


AMB = {"dio": 0.35, "paper": 0.18, "pixel": 0.0, "comic": 0.28, "voice": 0.0}[STYLE]
# levels measured with the balance line below: music about -22 dB and effects about -24 dB between lines
MUS_G = {"dio": 0.62, "paper": 1.78, "pixel": 1.16, "comic": 0.77, "voice": 0.0}[STYLE]
SFX_G = {"dio": 1.27, "paper": 1.4, "pixel": 1.7, "comic": 1.17, "voice": 0.0}[STYLE]
mus *= MUS_G
sfx *= SFX_G
mus = room(mus, AMB)
sfx = room(sfx, AMB * 0.6)

# --------------------------------------------------------------------- mix --
t = np.arange(N) / SR
talk = lp(np.concatenate([np.abs(voice), np.zeros(int(0.25 * SR), np.float32)]), int(0.25 * SR))[:N]
talk = np.clip(talk / 0.02, 0, 1)
mix = mus * (1 - 0.6 * talk) * 0.85 + sfx * (1 - 0.3 * talk) * 0.6 + voice[None, :]
db = lambda x: 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)
on = talk > 0.5
print(f"ep_score[{STYLE}] balance (dB, while speaking): voice {db(voice[on]):.1f} · music {db((mus * (1 - 0.6 * talk) * 0.85)[:, on]):.1f}"
      f" · sfx {db((sfx * (1 - 0.3 * talk) * 0.6)[:, on]):.1f} | between lines: music {db((mus * 0.85)[:, ~on]):.1f} · sfx {db((sfx * 0.6)[:, ~on]):.1f}")
mix *= np.clip((DUR - t) / 0.6, 0, 1)
mix = np.tanh(mix * 1.6) / 1.6 * 1.0      # soft limiter: unity for quiet sound, never past 0.63
pcm = (np.clip(mix, -1, 1) * 32767).astype("<i2").T.copy()
with wave.open(OUT, "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print(f"ep_score[{STYLE}]: {DUR:.1f} s, {len(TIMING['sfx'])} cues, {len(TIMING['lines'])} lines, peak {np.abs(mix).max():.2f}")
