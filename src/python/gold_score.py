#!/usr/bin/env python3
# =============================================================================
#  gold_score.py · Python (numpy) — the score and sound effects of the gold short
#  ("ซื้อทอง 80,000 แล้วไม่ขาย"). Every beat of the picture has its sound: the
#  price falling off the summit, a sepia music box for the flashback, a pop for
#  each comment, a loop that speeds up, a heartbeat under the spotlight, a
#  typewriter for the answer, and a sunrise. Deterministic: same input, same file.
#  usage: gold_score.py OUT.wav
# =============================================================================
import sys
import wave
import numpy as np

SR = 44100
DUR = 111.5
N = int(DUR * SR)
rng = np.random.default_rng(80000)
mus = np.zeros((2, N), np.float32)
sfx = np.zeros((2, N), np.float32)


def hz(note):                       # "A4" style → Hz
    names = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}
    n, o = note[:-1], int(note[-1])
    return 440.0 * 2 ** ((names[n] + 12 * (o - 4) - 9) / 12)


def put(buf, t, x, gain=1.0, pan=0.0):
    i = int(t * SR)
    if i >= N:
        return
    x = x[: N - i] * gain
    buf[0, i:i + len(x)] += x * np.sqrt(0.5 * (1 - pan))
    buf[1, i:i + len(x)] += x * np.sqrt(0.5 * (1 + pan))


def env(n, a, r):                   # attack / release envelope in seconds
    e = np.ones(n, np.float32)
    na, nr = max(1, int(a * SR)), max(1, int(r * SR))
    e[:na] = np.linspace(0, 1, na)
    e[-nr:] *= np.linspace(1, 0, nr)
    return e


def tone(f, d, parts=((1, 1.0),), decay=0.0, a=0.005, r=0.05, vib=0.0):
    n = int(d * SR)
    t = np.arange(n) / SR
    ph = 2 * np.pi * f * t + (vib * np.sin(2 * np.pi * 5 * t) if vib else 0)
    x = sum(w * np.sin(ph * k) * (np.exp(-t * decay * k) if decay else 1) for k, w in parts)
    return (x * env(n, a, r)).astype(np.float32)


def pluck(f, d=0.6):
    return tone(f, d, ((1, 1), (2, 0.5), (3, 0.25), (4, 0.12)), decay=4.5, a=0.002, r=0.08)


def bell(f, d=1.2):                 # the music box
    return tone(f, d, ((1, 1), (2.76, 0.4), (5.4, 0.2)), decay=3.0, a=0.001, r=0.1)


def pad(fs, d, gain=0.10):
    n = int(d * SR)
    x = np.zeros(n, np.float32)
    for f in fs:
        for det in (0.997, 1.003):
            x += tone(f * det, d, ((1, 1), (2, 0.3), (3, 0.12)), a=min(0.8, d / 3), r=min(1.0, d / 3))[:n]
    return x * gain / len(fs)


def noise(d):
    return rng.standard_normal(int(d * SR)).astype(np.float32)


def lowpass(x, k):                  # moving average: cheap and enough for whooshes
    c = np.cumsum(np.concatenate([[0], x]))
    return ((c[k:] - c[:-k]) / k).astype(np.float32)


def chord(name, octv=3):
    table = {"Am": ["A", "C", "E"], "F": ["F", "A", "C"], "C": ["C", "E", "G"], "G": ["G", "B", "D"],
             "Dm": ["D", "F", "A"], "Em": ["E", "G", "B"]}
    out, last = [], -1
    for n in table[name]:
        f = hz(n + str(octv))
        while f <= last:
            f *= 2
        out.append(f)
        last = f
    return out


def section(t0, t1, prog, beat, style, gain=1.0):
    """chords every bar of 4 beats; style draws the figure inside each bar"""
    bar, k, t = beat * 4, 0, t0
    while t < t1 - 0.05:
        c = prog[k % len(prog)]
        d = min(bar, t1 - t)
        put(mus, t, pad(chord(c, 3), d + 0.3, 0.09 * gain))
        put(mus, t, tone(chord(c, 2)[0] / 2, d, ((1, 1), (2, 0.4)), a=0.02, r=0.2) * 0.16 * gain)
        notes = chord(c, 4) + [chord(c, 5)[0]]
        if style == "arp":
            for j in range(8):
                if t + j * beat / 2 < t1:
                    put(mus, t + j * beat / 2, pluck(notes[(j * 2) % 4]), 0.10 * gain, pan=0.3 * (-1) ** j)
        elif style == "box":
            for j, q in enumerate([0, 2, 1, 3, 2, 0]):
                put(mus, t + j * bar / 6, bell(notes[q] * 2), 0.07 * gain, pan=0.4 * np.sin(j))
        elif style == "pizz":
            for j in range(8):
                if j in (0, 3, 4, 6) and t + j * beat / 2 < t1:
                    put(mus, t + j * beat / 2, pluck(notes[j % 3] / 2, 0.25), 0.16 * gain, pan=-0.2)
                if j in (2, 5, 7) and t + j * beat / 2 < t1:
                    put(mus, t + j * beat / 2, pluck(notes[(j + 1) % 4], 0.2), 0.09 * gain, pan=0.3)
        elif style == "warm":
            for j in range(4):
                put(mus, t + j * beat, pluck(notes[j % 4], 0.9), 0.08 * gain)
        k += 1
        t += bar


# ------------------------------------------------------------------ music --
B = 60 / 96
# 0–3.2  hook: a stab, then the fall
put(mus, 0.0, pad(chord("Am", 3) + [hz("A2")], 3.0, 0.16))
# 3.2–17 the loss, then the open loop (a ticking clock from 8.6)
section(3.2, 17.0, ["Am", "F", "C", "G"], B, "arp", 0.9)
# 17–38.6 flashback: a music box, brighter when the price climbs
section(17.0, 22.6, ["C", "Am", "F", "G"], B * 1.15, "box", 0.9)
section(22.6, 38.6, ["C", "G", "Am", "F"], B, "box", 1.1)
# 38.8–61.8 the comments: playful pizzicato
section(38.8, 61.8, ["F", "C", "Dm", "C"], B, "pizz", 1.0)
# 61.8–70.2 the loop: an arpeggio that keeps speeding up, round and round
t, k, step = 61.8, 0, B / 2
ring = [hz(n) for n in ["A3", "C4", "E4", "A4", "E4", "C4"]]
while t < 70.0:
    put(mus, t, pluck(ring[k % 6] * (1 + 0.06 * (k // 12)), 0.3), 0.12, pan=np.sin(k * 0.8) * 0.6)
    t += step; k += 1; step = max(0.085, step * 0.975)
put(mus, 61.8, pad(chord("Am", 3), 8.4, 0.10))
riser = tone(220, 2.0, ((1, 1),)) * np.linspace(0, 1, int(2.0 * SR)) ** 2
put(mus, 68.2, riser * np.sin(np.linspace(0, 1, len(riser)) * 60) ** 2, 0.10)
# 70.2–80.4 the silence: one low note now and then
for i, n in enumerate(["A2", "F2", "C3", "E2"]):
    put(mus, 71.2 + i * 2.4, tone(hz(n), 2.2, ((1, 1), (2, 0.3)), decay=1.2, a=0.01, r=0.4), 0.22)
# 80.6–90 everyone laughs along: warm and light
section(80.6, 90.0, ["C", "G", "Am", "F"], B, "warm", 1.0)
# 90–102 sunrise: a hopeful swell and a small melody
section(90.0, 102.0, ["F", "C", "G", "Am"], B * 1.2, "warm", 0.9)
for i, n in enumerate(["E5", "G5", "A5", "G5", "E5", "D5", "C5", "D5", "E5", "C5"]):
    put(mus, 91.0 + i * 1.05, bell(hz(n), 1.6), 0.08, pan=0.2)
# 102–111.5 the question: upbeat
section(102.0, 111.5, ["C", "G", "Am", "F"], B * 0.8, "arp", 1.1)


# -------------------------------------------------------------------- sfx --
def boom():
    d = 1.6; n = int(d * SR); t = np.arange(n) / SR
    f = 70 * np.exp(-t * 1.5) + 38
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.2) + lowpass(noise(d + 0.01), 30)[:n] * np.exp(-t * 9) * 0.6
    return x.astype(np.float32)


def slide_down(d=1.6):              # the price falling off the summit
    n = int(d * SR); t = np.arange(n) / SR
    f = 1100 * (0.12 ** (t / d))
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.02, 0.3)).astype(np.float32)


def pop():
    n = int(0.12 * SR); t = np.arange(n) / SR
    f = 500 + 1400 * t / 0.12
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 30)).astype(np.float32)


def ching():                        # the till
    return tone(2093, 1.0, ((1, 1), (1.5, 0.6), (2.4, 0.4), (3.1, 0.2)), decay=3.5, a=0.001, r=0.1)


def tick():
    x = noise(0.03); x = x - lowpass(np.concatenate([x, np.zeros(7, np.float32)]), 8)[:len(x)]
    return x * env(len(x), 0.001, 0.025) * 0.8


def whoosh(d=0.6):
    x = lowpass(noise(d + 0.01), 12)[: int(d * SR)]
    n = len(x); e = np.sin(np.linspace(0, np.pi, n)) ** 2
    return (x * e * 3).astype(np.float32)


def heart():
    def thump(f):
        n = int(0.18 * SR); t = np.arange(n) / SR
        return np.sin(2 * np.pi * f * t) * np.exp(-t * 22)
    x = np.zeros(int(0.5 * SR), np.float32)
    a = thump(55); x[: len(a)] += a; b = thump(48); x[int(0.22 * SR): int(0.22 * SR) + len(b)] += b * 0.7
    return x


def stop():                          # a record winding down into the silence
    d = 0.7; n = int(d * SR); t = np.arange(n) / SR
    f = 600 * (1 - t / d) ** 2 + 30
    return (np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * 0.3 * env(n, 0.005, 0.2) * (1 - t / d)).astype(np.float32)


put(sfx, 0.0, boom(), 0.9)
put(sfx, 0.0, ching(), 0.25, pan=0.2)
put(sfx, 0.6, slide_down(1.6), 0.22)
put(sfx, 2.2, boom(), 0.5)
for i in range(int((17.0 - 8.6) / B)):
    put(sfx, 8.6 + i * B, tick(), 0.25, pan=0.5 * (-1) ** i)
put(sfx, 3.2, whoosh(1.0), 0.35)
put(sfx, 16.8, whoosh(0.8), 0.35)            # into the flashback
put(sfx, 22.9, ching(), 0.35, pan=-0.3)
put(sfx, 24.6, ching(), 0.25, pan=0.3)
for i in range(10):
    put(sfx, 22.7 + i * 0.12, pop(), 0.12, pan=-0.6 + i * 0.13)   # the queue pops in
put(sfx, 38.6, slide_down(0.8), 0.18)
for i in range(8):
    put(sfx, 38.9 + i * 0.1, pop(), 0.1, pan=-0.5 + i * 0.14)
BUBBLES = [41.0, 42.6, 44.6, 46.2, 48.2, 52.2, 53.8, 55.6, 57.0, 59.0, 72.8, 75.0, 84.2]
for i, t0 in enumerate(BUBBLES):
    put(sfx, t0, pop(), 0.3, pan=-0.3 if i % 2 == 0 else 0.3)
put(sfx, 51.4, whoosh(0.5), 0.3)
put(sfx, 61.8, whoosh(0.8), 0.3)
put(sfx, 70.2, stop(), 0.5)
for i in range(11):
    put(sfx, 70.9 + i * 0.86, heart(), 0.5)
t = 75.3
while t < 79.2:                              # the answer is typed out
    put(sfx, t, tick(), 0.12, pan=0.2)
    t += 1 / 16 * (1 + 0.3 * np.sin(t * 7))
put(sfx, 80.6, whoosh(0.6), 0.3)
put(sfx, 90.0, whoosh(1.4), 0.25)
put(sfx, 102.2, pop(), 0.3)
put(sfx, 102.9, pop(), 0.3)
t = 103.2
while t < 108.0:
    put(sfx, t, pop(), 0.12, pan=-0.4 if int((t - 103.2) / 0.6) % 2 == 0 else 0.4)
    t += 0.6
put(sfx, 105.0, whoosh(0.5), 0.2)
put(sfx, 108.6, whoosh(0.5), 0.2)

# --------------------------------------------------------------------- mix --
# the music ducks under the silence and swells at the sunrise
tt = np.arange(N) / SR
duck = np.ones(N, np.float32)
duck[(tt >= 70.2) & (tt < 80.4)] = 0.35
duck = lowpass(np.concatenate([duck, np.ones(2205, np.float32)]), 2205)[:N]
mix = mus * duck * 1.0 + sfx
fade = np.clip((DUR - tt) / 1.2, 0, 1) * np.clip(tt / 0.01, 0, 1)
mix *= fade
mix = np.tanh(mix * 1.6) / np.tanh(1.6) * 0.9            # soft limiter
pcm = (np.clip(mix, -1, 1) * 32767).astype("<i2").T.copy()
with wave.open(sys.argv[1], "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print(f"gold_score: {DUR:.1f} s, peak {np.abs(mix).max():.2f}")
