// =============================================================================
//  synth · Rust — renders the Lua score (notes.txt) to music.wav, std only.
//
//    phin          Karplus–Strong plucked string (the Isan lute) + body
//    khaen         free-reed mouth organ: band-limited reed wavetable + breath
//    pong          pong lang (Isan log xylophone): modal synthesis
//    ching / chap  small Thai finger cymbals, open and closed
//    klong         hand drum; kick, snare, hat, crash for the pop sections
//    chip / tri    chiptune pulse lead and triangle bass (PolyBLEP)
//    wah           muted-horn "wah-wah" (saw through a moving band-pass)
//    pad, glock, pizz
//
//  Every voice is rendered in parallel on all cores (std::thread::scope),
//  then summed into a stereo bus with a Freeverb-style hall and a gentle
//  compressor, and written as 48 kHz / 16-bit PCM.
//
//  usage: synth <notes.txt> <music.wav> [duration_seconds]
// =============================================================================
use std::env;
use std::f32::consts::PI;
use std::fs;
use std::io::{BufWriter, Write};
use std::thread;

const SR: f32 = 48_000.0;
const TAU: f32 = 2.0 * PI;

// ------------------------------------------------------------------ notes --
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
enum Instr { Phin, Pizz, Khaen, Pong, Glock, Ching, Chap, Klong, Kick, Snare, Hat, Crash, Chip, Tri, Wah, Pad }

impl Instr {
    fn parse(s: &str) -> Option<Instr> {
        Some(match s {
            "phin" => Instr::Phin, "pizz" => Instr::Pizz, "khaen" => Instr::Khaen, "pong" => Instr::Pong,
            "glock" => Instr::Glock, "ching" => Instr::Ching, "chap" => Instr::Chap, "klong" => Instr::Klong,
            "kick" => Instr::Kick, "snare" => Instr::Snare, "hat" => Instr::Hat, "crash" => Instr::Crash,
            "chip" => Instr::Chip, "tri" => Instr::Tri, "wah" => Instr::Wah, "pad" => Instr::Pad,
            _ => return None,
        })
    }
    /// (level, reverb send)
    fn mix(self) -> (f32, f32) {
        match self {
            Instr::Phin => (1.10, 0.26), Instr::Pizz => (0.80, 0.16), Instr::Khaen => (0.20, 0.30),
            Instr::Pong => (0.50, 0.20), Instr::Glock => (0.32, 0.36), Instr::Ching => (0.20, 0.24),
            Instr::Chap => (0.40, 0.10), Instr::Klong => (0.70, 0.12), Instr::Kick => (0.80, 0.04),
            Instr::Snare => (0.62, 0.14), Instr::Hat => (0.34, 0.05), Instr::Crash => (0.22, 0.22),
            Instr::Chip => (0.15, 0.18), Instr::Tri => (0.34, 0.05), Instr::Wah => (0.40, 0.22),
            Instr::Pad => (0.15, 0.42),
        }
    }
}

#[derive(Clone, Copy, Debug)]
struct Note { t: f32, d: f32, instr: Instr, midi: f32, vel: f32, pan: f32, cut: bool }

fn mtof(m: f32) -> f32 { 440.0 * 2f32.powf((m - 69.0) / 12.0) }

// -------------------------------------------------------------------- rng --
struct Rng(u64);
impl Rng {
    fn new(seed: u64) -> Rng { Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) ^ 0xD1B5_4A32_D192_ED03 | 1) }
    fn next(&mut self) -> u64 { let mut x = self.0; x ^= x << 13; x ^= x >> 7; x ^= x << 17; self.0 = x; x }
    fn f(&mut self) -> f32 { (self.next() >> 40) as f32 / (1u64 << 24) as f32 }
    fn bi(&mut self) -> f32 { self.f() * 2.0 - 1.0 }
}

// ---------------------------------------------------------------- filters --
#[derive(Clone, Copy)]
enum Kind { Lp, Hp, Bp }

#[derive(Clone, Copy)]
struct Biquad { b0: f32, b1: f32, b2: f32, a1: f32, a2: f32, z1: f32, z2: f32 }
impl Biquad {
    fn new(kind: Kind, f: f32, q: f32) -> Biquad {
        let mut b = Biquad { b0: 0.0, b1: 0.0, b2: 0.0, a1: 0.0, a2: 0.0, z1: 0.0, z2: 0.0 };
        b.set(kind, f, q);
        b
    }
    fn set(&mut self, kind: Kind, f: f32, q: f32) {
        let w = TAU * f.clamp(10.0, SR * 0.45) / SR;
        let (s, c) = w.sin_cos();
        let a = s / (2.0 * q);
        let (b0, b1, b2, a0, a1, a2) = match kind {
            Kind::Lp => ((1.0 - c) / 2.0, 1.0 - c, (1.0 - c) / 2.0, 1.0 + a, -2.0 * c, 1.0 - a),
            Kind::Hp => ((1.0 + c) / 2.0, -(1.0 + c), (1.0 + c) / 2.0, 1.0 + a, -2.0 * c, 1.0 - a),
            Kind::Bp => (a, 0.0, -a, 1.0 + a, -2.0 * c, 1.0 - a),
        };
        self.b0 = b0 / a0; self.b1 = b1 / a0; self.b2 = b2 / a0; self.a1 = a1 / a0; self.a2 = a2 / a0;
    }
    #[inline]
    fn run(&mut self, x: f32) -> f32 {
        let y = self.b0 * x + self.z1;
        self.z1 = self.b1 * x - self.a1 * y + self.z2;
        self.z2 = self.b2 * x - self.a2 * y;
        y
    }
}

/// per-sample multiplier that falls by 60 dB in `t60` seconds
fn t60k(t60: f32) -> f32 { (-6.907_755 / (t60.max(1e-4) * SR)).exp() }
fn decay(t: f32, t60: f32) -> f32 { (-6.907_755 * t / t60.max(1e-4)).exp() }

// band-limited oscillators (PolyBLEP)
#[inline]
fn blep(t: f32, dt: f32) -> f32 {
    if t < dt { let t = t / dt; t + t - t * t - 1.0 }
    else if t > 1.0 - dt { let t = (t - 1.0) / dt; t * t + t + t + 1.0 }
    else { 0.0 }
}
#[inline]
fn saw(ph: f32, dt: f32) -> f32 { 2.0 * ph - 1.0 - blep(ph, dt) }
#[inline]
fn pulse(ph: f32, dt: f32, duty: f32) -> f32 {
    let mut v = if ph < duty { 1.0 } else { -1.0 };
    v += blep(ph, dt);
    v -= blep((ph - duty).rem_euclid(1.0), dt);
    v - (2.0 * duty - 1.0)
}
#[inline]
fn wrap(p: f32) -> f32 { p - p.floor() }

fn samples(sec: f32) -> usize { (sec.max(0.0) * SR) as usize }

// ----------------------------------------------------------- instruments --
/// Karplus–Strong string: the delay line starts as the plucked shape (a triangle
/// peaking at the pick point, plus some noise for the nail) and loops through a
/// two-point average + fractional all-pass tuning. Damped faster after note-off.
fn ks(f: f32, dur: f32, bright: f32, t60: f32, pick: f32, noise: f32, rng: &mut Rng, tail: f32) -> Vec<f32> {
    let len = samples(dur + tail);
    let mut out = vec![0f32; len];
    let total = SR / f - 0.5;
    let mut n = total.floor() as usize;
    let mut frac = total - n as f32;
    if frac < 0.15 && n > 2 { n -= 1; frac += 1.0; }
    let c = (1.0 - frac) / (1.0 + frac);
    let g_on = 10f32.powf(-3.0 / (t60 * f));
    let g_off = 10f32.powf(-3.0 / (0.09 * f));
    // excitation: triangle pluck shape + filtered noise, DC removed
    let mut exc = vec![0f32; n];
    let mut lp = 0.0;
    for (i, e) in exc.iter_mut().enumerate() {
        let x = i as f32 / n as f32;
        let tri = if x < pick { x / pick } else { (1.0 - x) / (1.0 - pick) };
        lp += bright * (rng.bi() - lp);
        *e = (1.0 - noise) * tri + noise * lp;
    }
    let mean = exc.iter().sum::<f32>() / n as f32;
    for e in exc.iter_mut() { *e -= mean; }
    let mut dl = exc;
    let (mut idx, mut prev, mut ax, mut ay) = (0usize, 0f32, 0f32, 0f32);
    let off = samples(dur);
    for (s, o) in out.iter_mut().enumerate() {
        let x = dl[idx];
        let avg = 0.5 * (x + prev);
        prev = x;
        let y = c * avg + ax - c * ay;
        ax = avg; ay = y;
        dl[idx] = y * if s < off { g_on } else { g_off };
        idx += 1;
        if idx == n { idx = 0; }
        *o = x;
    }
    out
}

fn phin(n: &Note, rng: &mut Rng) -> Vec<f32> {
    let f = mtof(n.midi);
    let t60 = (1.6 * (440.0 / f).powf(0.35)).min(3.0);
    let s = ks(f, n.d, 0.55 + 0.35 * n.vel, t60, 0.14, 0.35, rng, 0.25);
    // the gourd body: two soft resonances, and a bright metal edge
    let mut b1 = Biquad::new(Kind::Bp, 240.0, 2.2);
    let mut b2 = Biquad::new(Kind::Bp, 1150.0, 2.8);
    let mut hp = Biquad::new(Kind::Hp, 90.0, 0.7);
    s.into_iter().map(|x| hp.run(x + 0.55 * b1.run(x) + 0.35 * b2.run(x))).collect()
}

fn pizz(n: &Note, rng: &mut Rng) -> Vec<f32> {
    let f = mtof(n.midi);
    let s = ks(f, n.d, 0.2, 0.5, 0.3, 0.08, rng, 0.12);
    let mut lp = Biquad::new(Kind::Lp, 2400.0, 0.7);
    s.into_iter().map(|x| lp.run(x) * 1.6).collect()
}

/// a struck bar / bell: sum of decaying partials (ratio, amplitude, T60) + a click
fn modal(f: f32, partials: &[(f32, f32, f32)], click: f32, click_lp: f32, rng: &mut Rng) -> Vec<f32> {
    let longest = partials.iter().map(|p| p.2).fold(0.0, f32::max);
    let len = samples(longest * 0.8 + 0.05);
    let mut out = vec![0f32; len];
    for &(ratio, amp, t60) in partials {
        let fr = f * ratio;
        if fr > SR * 0.45 { continue; }
        let (w, k) = (TAU * fr / SR, t60k(t60));
        let ph0 = rng.f() * 0.2;
        let mut a = amp;
        for (s, o) in out.iter_mut().enumerate() {
            *o += a * (w * s as f32 + ph0).sin();
            a *= k;
            if a < 1e-4 { break; }
        }
    }
    let mut lp = Biquad::new(Kind::Lp, click_lp, 0.7);
    for (s, o) in out.iter_mut().enumerate().take(samples(0.012)) {
        *o += click * lp.run(rng.bi()) * decay(s as f32 / SR, 0.012);
    }
    out
}

fn glock(n: &Note, rng: &mut Rng) -> Vec<f32> {
    modal(mtof(n.midi), &[(1.0, 1.0, 2.0), (2.76, 0.38, 0.7), (5.40, 0.16, 0.3), (8.93, 0.06, 0.14)], 0.25, 9000.0, rng)
}

fn pong(n: &Note, rng: &mut Rng) -> Vec<f32> {
    let f = mtof(n.midi);
    let s = (440.0 / f).powf(0.3);
    modal(f, &[(1.0, 1.0, 0.55 * s), (3.0, 0.26, 0.15 * s), (6.13, 0.08, 0.06 * s), (0.5, 0.05, 0.25 * s)], 0.5, 2400.0, rng)
}

fn khaen(n: &Note, rng: &mut Rng) -> Vec<f32> {
    let f = mtof(n.midi);
    const TN: usize = 2048;
    // one cycle of the reed: odd harmonics stronger, bright up to ~9 kHz
    let mut table = vec![0f32; TN + 1];
    let nh = ((9000.0 / f) as usize).clamp(1, 64);
    for h in 1..=nh {
        let hf = h as f32;
        let amp = if h % 2 == 1 { 1.0 } else { 0.5 } / hf.powf(0.85) * (1.0 - hf * f / 9800.0).max(0.0).sqrt();
        let ph = rng.f() * TAU;
        for (i, v) in table.iter_mut().enumerate().take(TN) { *v += amp * (TAU * hf * i as f32 / TN as f32 + ph).sin(); }
    }
    let peak = table.iter().fold(0f32, |m, v| m.max(v.abs())).max(1e-6);
    for v in table.iter_mut() { *v /= peak; }
    table[TN] = table[0];
    let read = |p: f32| { let x = p * TN as f32; let i = x as usize; let fr = x - i as f32; table[i] * (1.0 - fr) + table[i + 1] * fr };
    let rel = 0.28;
    let len = samples(n.d + rel);
    let off = n.d;
    let mut out = vec![0f32; len];
    let (mut p1, mut p2) = (rng.f(), rng.f());
    let det = 2f32.powf(3.5 / 1200.0);
    let (lfo_f, lfo_p) = (0.45 + 0.3 * rng.f(), rng.f() * TAU);
    let mut breath = Biquad::new(Kind::Bp, (f * 2.0).min(4000.0), 1.5);
    for (s, o) in out.iter_mut().enumerate() {
        let t = s as f32 / SR;
        let att = (t / 0.10).min(1.0);
        let env = att * att * (3.0 - 2.0 * att) * if t > off { (1.0 - (t - off) / rel).max(0.0) } else { 1.0 };
        let swell = 1.0 + 0.08 * (TAU * lfo_f * t + lfo_p).sin();
        let drift = 1.0 + 0.0015 * (TAU * 0.23 * t + lfo_p).sin();
        p1 = wrap(p1 + f * drift / SR);
        p2 = wrap(p2 + f * det * drift / SR);
        let reed = read(p1) + 0.35 * read(p2);
        let chiff = breath.run(rng.bi()) * (0.18 * decay(t, 0.12) + 0.035);
        *o = env * swell * (reed * 0.74 + chiff);
    }
    out
}

fn ching(n: &Note, rng: &mut Rng, closed: bool) -> Vec<f32> {
    let base = 2850.0 * 2f32.powf((n.midi - 84.0) / 120.0);
    let ring = if closed { 0.06 } else { 1.0 };
    let mut out = modal(base, &[(1.0, 1.0, 1.1 * ring), (1.007, 0.8, 1.0 * ring), (1.47, 0.55, 0.8 * ring),
                                (1.94, 0.42, 0.55 * ring), (2.43, 0.3, 0.4 * ring), (3.1, 0.18, 0.25 * ring)], 0.0, 9000.0, rng);
    if out.len() < samples(0.06) { out.resize(samples(0.06), 0.0); }
    let mut hp = Biquad::new(Kind::Hp, 4500.0, 0.8);
    let nz = if closed { 0.9 } else { 0.35 };
    for (s, o) in out.iter_mut().enumerate().take(samples(0.06)) {
        *o = *o * 0.5 + nz * hp.run(rng.bi()) * decay(s as f32 / SR, 0.045);
    }
    out
}

fn klong(n: &Note, rng: &mut Rng) -> Vec<f32> {
    let f0 = mtof(n.midi) * 2.0;
    let len = samples(0.6);
    let mut out = vec![0f32; len];
    let (mut ph, mut ph2) = (0f32, 0f32);
    let mut lp = Biquad::new(Kind::Lp, 1400.0, 0.7);
    for (s, o) in out.iter_mut().enumerate() {
        let t = s as f32 / SR;
        let f = f0 * (1.0 + 0.45 * (-t / 0.025).exp());
        ph = wrap(ph + f / SR);
        ph2 = wrap(ph2 + f * 1.58 / SR);
        *o = (TAU * ph).sin() * decay(t, 0.5) + 0.25 * (TAU * ph2).sin() * decay(t, 0.12)
            + 0.5 * lp.run(rng.bi()) * decay(t, 0.035);
    }
    out
}

fn kick(_n: &Note, rng: &mut Rng) -> Vec<f32> {
    let len = samples(0.5);
    let mut out = vec![0f32; len];
    let mut ph = 0f32;
    for (s, o) in out.iter_mut().enumerate() {
        let t = s as f32 / SR;
        ph = wrap(ph + (47.0 + 115.0 * (-t / 0.035).exp()) / SR);
        *o = (TAU * ph).sin() * decay(t, 0.42) + 0.3 * rng.bi() * decay(t, 0.004);
    }
    out
}

fn snare(_n: &Note, rng: &mut Rng) -> Vec<f32> {
    let len = samples(0.3);
    let mut out = vec![0f32; len];
    let mut hp = Biquad::new(Kind::Hp, 1300.0, 0.7);
    for (s, o) in out.iter_mut().enumerate() {
        let t = s as f32 / SR;
        *o = 0.5 * (TAU * 185.0 * t).sin() * decay(t, 0.09) + 0.25 * (TAU * 330.0 * t).sin() * decay(t, 0.06)
            + 0.8 * hp.run(rng.bi()) * decay(t, 0.2);
    }
    out
}

fn hat(_n: &Note, rng: &mut Rng) -> Vec<f32> {
    let len = samples(0.09);
    let mut hp = Biquad::new(Kind::Hp, 7200.0, 0.8);
    (0..len).map(|s| hp.run(rng.bi()) * decay(s as f32 / SR, 0.07)).collect()
}

fn crash(_n: &Note, rng: &mut Rng) -> Vec<f32> {
    let len = samples(1.8);
    let freqs = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];
    let mut ph = [0f32; 6];
    let mut hp = Biquad::new(Kind::Hp, 3800.0, 0.7);
    let mut hp2 = Biquad::new(Kind::Hp, 6000.0, 0.7);
    (0..len).map(|s| {
        let t = s as f32 / SR;
        let mut metal = 0.0;
        for k in 0..6 { ph[k] = wrap(ph[k] + freqs[k] / SR); metal += if ph[k] < 0.5 { 1.0 } else { -1.0 }; }
        (hp.run(rng.bi()) * 0.8 + hp2.run(metal / 6.0) * 0.6) * decay(t, 1.6) * (1.0 + 1.5 * decay(t, 0.05))
    }).collect()
}

fn chip(n: &Note, _rng: &mut Rng) -> Vec<f32> {
    let f = mtof(n.midi);
    let rel = 0.035;
    let len = samples(n.d + rel);
    let mut ph = 0f32;
    (0..len).map(|s| {
        let t = s as f32 / SR;
        let vib = if t > 0.12 { 2f32.powf(0.22 / 12.0 * (TAU * 5.5 * t).sin() * ((t - 0.12) / 0.1).min(1.0)) } else { 1.0 };
        let fr = f * vib;
        ph = wrap(ph + fr / SR);
        let env = (t / 0.003).min(1.0) * (0.72 + 0.28 * decay(t, 0.25))
            * if t > n.d { (1.0 - (t - n.d) / rel).max(0.0) } else { 1.0 };
        pulse(ph, fr / SR, 0.25) * env
    }).collect()
}

fn tri(n: &Note, _rng: &mut Rng) -> Vec<f32> {
    let f = mtof(n.midi);
    let rel = 0.03;
    let len = samples(n.d + rel);
    let mut ph = 0f32;
    (0..len).map(|s| {
        let t = s as f32 / SR;
        ph = wrap(ph + f / SR);
        let env = (t / 0.004).min(1.0) * (0.62 + 0.38 * decay(t, 0.5))
            * if t > n.d { (1.0 - (t - n.d) / rel).max(0.0) } else { 1.0 };
        (4.0 * (ph - 0.5).abs() - 1.0) * env
    }).collect()
}

fn wah(n: &Note, _rng: &mut Rng) -> Vec<f32> {
    let f = mtof(n.midi);
    let rel = 0.08;
    let len = samples(n.d + rel);
    let long = n.d > 0.6;
    let mut ph = 0f32;
    let mut bp = Biquad::new(Kind::Bp, 500.0, 3.0);
    let mut lp = Biquad::new(Kind::Lp, 900.0, 0.7);
    let mut out = Vec::with_capacity(len);
    for s in 0..len {
        let t = s as f32 / SR;
        let u = (t / n.d).min(1.0);
        let vib = if long && t > 0.25 { 2f32.powf(0.45 / 12.0 * (TAU * 6.0 * t).sin()) } else { 1.0 };
        let fr = f * vib * if long { 2f32.powf(-0.6 * u / 12.0) } else { 1.0 };
        ph = wrap(ph + fr / SR);
        let open = if long { 0.5 + 0.5 * (TAU * 3.0 * t).sin().abs() } else { (u / 0.3).min(1.0) * (1.0 - ((u - 0.3) / 0.7).max(0.0)) };
        if s % 32 == 0 { bp.set(Kind::Bp, 380.0 + 1300.0 * open, 3.2); }
        let x = saw(ph, fr / SR);
        let env = (t / 0.02).min(1.0) * if t > n.d { (1.0 - (t - n.d) / rel).max(0.0) } else { 1.0 };
        out.push(env * (1.6 * bp.run(x) + 0.35 * lp.run(x)));
    }
    out
}

fn pad(n: &Note, rng: &mut Rng) -> Vec<f32> {
    let f = mtof(n.midi);
    let (att, rel) = (0.45f32.min(n.d * 0.5), 0.8);
    let len = samples(n.d + rel);
    let det = [2f32.powf(-8.0 / 1200.0), 1.0, 2f32.powf(8.0 / 1200.0)];
    let mut ph = [rng.f(), rng.f(), rng.f()];
    let mut lp = Biquad::new(Kind::Lp, 1700.0, 0.8);
    let mut lp2 = Biquad::new(Kind::Lp, 3200.0, 0.6);
    (0..len).map(|s| {
        let t = s as f32 / SR;
        let mut v = 0.0;
        for k in 0..3 {
            let fr = f * det[k];
            ph[k] = wrap(ph[k] + fr / SR);
            v += saw(ph[k], fr / SR);
        }
        let a = (t / att).min(1.0);
        let env = a * a * (3.0 - 2.0 * a) * if t > n.d { (1.0 - (t - n.d) / rel).max(0.0).powi(2) } else { 1.0 };
        lp2.run(lp.run(v / 3.0)) * env
    }).collect()
}

fn render(n: &Note, rng: &mut Rng) -> Vec<f32> {
    match n.instr {
        Instr::Phin => phin(n, rng), Instr::Pizz => pizz(n, rng), Instr::Khaen => khaen(n, rng),
        Instr::Pong => pong(n, rng), Instr::Glock => glock(n, rng), Instr::Ching => ching(n, rng, false),
        Instr::Chap => ching(n, rng, true), Instr::Klong => klong(n, rng), Instr::Kick => kick(n, rng),
        Instr::Snare => snare(n, rng), Instr::Hat => hat(n, rng), Instr::Crash => crash(n, rng),
        Instr::Chip => chip(n, rng), Instr::Tri => tri(n, rng), Instr::Wah => wah(n, rng), Instr::Pad => pad(n, rng),
    }
}

// ----------------------------------------------------------------- reverb --
struct Comb { buf: Vec<f32>, idx: usize, fb: f32, damp: f32, store: f32 }
impl Comb {
    fn new(len: usize, fb: f32, damp: f32) -> Comb { Comb { buf: vec![0.0; len], idx: 0, fb, damp, store: 0.0 } }
    #[inline]
    fn run(&mut self, x: f32) -> f32 {
        let y = self.buf[self.idx];
        self.store = y * (1.0 - self.damp) + self.store * self.damp;
        self.buf[self.idx] = x + self.store * self.fb;
        self.idx += 1;
        if self.idx == self.buf.len() { self.idx = 0; }
        y
    }
}
struct Allpass { buf: Vec<f32>, idx: usize }
impl Allpass {
    fn new(len: usize) -> Allpass { Allpass { buf: vec![0.0; len], idx: 0 } }
    #[inline]
    fn run(&mut self, x: f32) -> f32 {
        let b = self.buf[self.idx];
        self.buf[self.idx] = x + b * 0.5;
        self.idx += 1;
        if self.idx == self.buf.len() { self.idx = 0; }
        b - x
    }
}

fn freeverb(send: &[f32]) -> (Vec<f32>, Vec<f32>) {
    let scale = SR / 44_100.0;
    let combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
    let aps = [556, 441, 341, 225];
    let mk = |spread: usize| {
        let c: Vec<Comb> = combs.iter().map(|&l| Comb::new(((l + spread) as f32 * scale) as usize, 0.86, 0.32)).collect();
        let a: Vec<Allpass> = aps.iter().map(|&l| Allpass::new(((l + spread) as f32 * scale) as usize)).collect();
        (c, a)
    };
    let run = |(mut c, mut a): (Vec<Comb>, Vec<Allpass>)| -> Vec<f32> {
        send.iter().map(|&x| {
            let x = x * 0.03;
            let mut y = 0.0;
            for cb in c.iter_mut() { y += cb.run(x); }
            for ap in a.iter_mut() { y = ap.run(y); }
            y
        }).collect()
    };
    thread::scope(|s| {
        let l = s.spawn(|| run(mk(0)));
        let r = run(mk(23));
        (l.join().expect("reverb thread"), r)
    })
}

// ------------------------------------------------------------------- main --
fn parse(text: &str) -> Vec<Note> {
    let mut v = Vec::new();
    for (ln, line) in text.lines().enumerate() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') { continue; }
        let f: Vec<&str> = line.split_whitespace().collect();
        if f.len() < 6 { eprintln!("[rust] line {}: too few fields", ln + 1); continue; }
        let Some(instr) = Instr::parse(f[2]) else { eprintln!("[rust] line {}: unknown instrument {}", ln + 1, f[2]); continue; };
        let num = |s: &str| s.parse::<f32>().unwrap_or(0.0);
        v.push(Note { t: num(f[0]), d: num(f[1]), instr, midi: num(f[3]), vel: num(f[4]), pan: num(f[5]).clamp(-1.0, 1.0),
                      cut: f.get(6).map(|c| *c == "1").unwrap_or(false) });
    }
    v
}

fn write_wav(path: &str, l: &[f32], r: &[f32]) -> std::io::Result<()> {
    let n = l.len() as u32;
    let mut w = BufWriter::new(fs::File::create(path)?);
    let data = n * 4;
    w.write_all(b"RIFF")?; w.write_all(&(36 + data).to_le_bytes())?; w.write_all(b"WAVE")?;
    w.write_all(b"fmt ")?; w.write_all(&16u32.to_le_bytes())?; w.write_all(&1u16.to_le_bytes())?; w.write_all(&2u16.to_le_bytes())?;
    w.write_all(&(SR as u32).to_le_bytes())?; w.write_all(&(SR as u32 * 4).to_le_bytes())?; w.write_all(&4u16.to_le_bytes())?; w.write_all(&16u16.to_le_bytes())?;
    w.write_all(b"data")?; w.write_all(&data.to_le_bytes())?;
    for i in 0..l.len() {
        for x in [l[i], r[i]] {
            let s = (x.clamp(-1.0, 1.0) * 32767.0).round() as i16;
            w.write_all(&s.to_le_bytes())?;
        }
    }
    w.flush()
}

fn db(x: f32) -> f32 { 20.0 * x.max(1e-9).log10() }

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 3 { eprintln!("usage: synth <notes.txt> <music.wav> [duration_seconds]"); std::process::exit(2); }
    let text = fs::read_to_string(&args[1]).expect("read notes");
    let notes = parse(&text);
    let end = notes.iter().map(|n| n.t + n.d).fold(0.0, f32::max) + 2.0;
    let dur = args.get(3).and_then(|s| s.parse::<f32>().ok()).unwrap_or(end);
    let len = samples(dur);
    let threads = thread::available_parallelism().map(|n| n.get()).unwrap_or(4).min(8);

    // render voices in parallel: each worker owns a dry stereo bus and a reverb send
    let buses: Vec<(Vec<f32>, Vec<f32>, Vec<f32>)> = thread::scope(|s| {
        let handles: Vec<_> = (0..threads).map(|w| {
            let notes = &notes;
            s.spawn(move || {
                let (mut l, mut r, mut send) = (vec![0f32; len], vec![0f32; len], vec![0f32; len]);
                for (i, n) in notes.iter().enumerate().filter(|(i, _)| i % threads == w) {
                    let mut rng = Rng::new((i as u64 + 1) * 7919 + n.midi as u64 * 104_729);
                    let voice = render(n, &mut rng);
                    let (level, rev) = n.instr.mix();
                    let g = level * n.vel;
                    let a = (n.pan + 1.0) * PI / 4.0;
                    let (gl, gr) = (a.cos() * g, a.sin() * g);
                    let start = samples(n.t);
                    // a note cut by the score (a hard stop) gets a 6 ms fade instead of ringing on
                    let stop = if n.cut { samples(n.d) } else { voice.len() };
                    let fade = samples(0.006);
                    for (k, &x) in voice.iter().enumerate().take(stop.min(voice.len())) {
                        let j = start + k;
                        if j >= len { break; }
                        let x = if n.cut && k + fade > stop { x * (stop - k) as f32 / fade as f32 } else { x };
                        l[j] += x * gl;
                        r[j] += x * gr;
                        send[j] += x * g * rev;
                    }
                }
                (l, r, send)
            })
        }).collect();
        handles.into_iter().map(|h| h.join().expect("voice thread")).collect()
    });
    let (mut l, mut r, mut send) = (vec![0f32; len], vec![0f32; len], vec![0f32; len]);
    for (bl, br, bs) in &buses {
        for i in 0..len { l[i] += bl[i]; r[i] += br[i]; send[i] += bs[i]; }
    }
    drop(buses);
    let (wl, wr) = freeverb(&send);
    // master: hall + DC block + soft bus compressor, then normalise to -3 dBFS
    let mut hl = Biquad::new(Kind::Hp, 24.0, 0.7);
    let mut hr = Biquad::new(Kind::Hp, 24.0, 0.7);
    let (att, relc) = (1.0 - (-1.0 / (0.005 * SR)).exp(), 1.0 - (-1.0 / (0.15 * SR)).exp());
    let mut env = 0f32;
    let (thr, ratio) = (0.45f32, 2.5f32);
    for i in 0..len {
        let x = hl.run(l[i] + wl[i] * 0.85);
        let y = hr.run(r[i] + wr[i] * 0.85);
        let lvl = x.abs().max(y.abs());
        env += (lvl - env) * if lvl > env { att } else { relc };
        let gain = if env > thr { (thr * (env / thr).powf(1.0 / ratio)) / env } else { 1.0 };
        l[i] = x * gain;
        r[i] = y * gain;
    }
    let peak = l.iter().chain(r.iter()).fold(0f32, |m, v| m.max(v.abs())).max(1e-6);
    let norm = 0.708 / peak;
    let mut sumsq = 0f64;
    for i in 0..len { l[i] *= norm; r[i] *= norm; sumsq += (l[i] as f64).powi(2) + (r[i] as f64).powi(2); }
    let rms = (sumsq / (2.0 * len as f64)).sqrt() as f32;
    write_wav(&args[2], &l, &r).expect("write wav");
    let mut kinds: Vec<Instr> = notes.iter().map(|n| n.instr).collect();
    kinds.sort();
    kinds.dedup();
    eprintln!("[rust] synth: {} notes · {} instruments · {} threads · {:.1} s → {} (peak -3.0 dBFS, rms {:.1} dBFS)",
              notes.len(), kinds.len(), threads, dur, args[2], db(rms));
    let _ = send.len();
    send.clear();
}
