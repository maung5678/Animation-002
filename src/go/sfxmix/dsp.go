// =============================================================================
//  dsp.go · Go — the small DSP toolkit every sound effect is built from:
//  deterministic noise, RBJ biquads, envelopes, sweeps and band-limited-ish
//  oscillators. Mono buffers are []float64 at 48 kHz.
// =============================================================================
package main

import "math"

const SR = 48000.0

// Rng is a xorshift64 generator: the same seed always makes the same sound.
type Rng struct{ s uint64 }

func NewRng(seed uint64) *Rng { return &Rng{s: (seed+1)*0x9E3779B97F4A7C15 ^ 0xD1B54A32D192ED03 | 1} }

// U returns a float in [0, 1).
func (r *Rng) U() float64 {
	r.s ^= r.s << 13
	r.s ^= r.s >> 7
	r.s ^= r.s << 17
	return float64(r.s>>11) / float64(1<<53)
}

// B returns a float in [-1, 1).
func (r *Rng) B() float64 { return r.U()*2 - 1 }

// Range returns a float in [a, b).
func (r *Rng) Range(a, b float64) float64 { return a + (b-a)*r.U() }

// Biquad is an RBJ cookbook filter (transposed direct form II).
type Biquad struct{ b0, b1, b2, a1, a2, z1, z2 float64 }

func NewBQ(kind string, f, q float64) *Biquad { b := &Biquad{}; b.Set(kind, f, q); return b }

func (b *Biquad) Set(kind string, f, q float64) {
	f = math.Max(10, math.Min(f, SR*0.45))
	w := 2 * math.Pi * f / SR
	s, c := math.Sin(w), math.Cos(w)
	a := s / (2 * q)
	var b0, b1, b2, a0, a1, a2 float64
	switch kind {
	case "lp":
		b0, b1, b2 = (1-c)/2, 1-c, (1-c)/2
	case "hp":
		b0, b1, b2 = (1+c)/2, -(1 + c), (1+c)/2
	default: // band-pass, 0 dB peak
		b0, b1, b2 = a, 0, -a
	}
	a0, a1, a2 = 1+a, -2*c, 1-a
	b.b0, b.b1, b.b2, b.a1, b.a2 = b0/a0, b1/a0, b2/a0, a1/a0, a2/a0
}

func (b *Biquad) Run(x float64) float64 {
	y := b.b0*x + b.z1
	b.z1 = b.b1*x - b.a1*y + b.z2
	b.z2 = b.b2*x - b.a2*y
	return y
}

// N converts seconds to samples.
func N(sec float64) int {
	if sec < 0 {
		return 0
	}
	return int(sec * SR)
}

// Decay falls by 60 dB in t60 seconds.
func Decay(t, t60 float64) float64 { return math.Exp(-6.907755 * t / t60) }

// Sweep interpolates a frequency exponentially from f0 to f1 (u in 0..1).
func Sweep(f0, f1, u float64) float64 { return f0 * math.Pow(f1/f0, Clamp(u, 0, 1)) }

func Clamp(x, a, b float64) float64 { return math.Max(a, math.Min(b, x)) }

// Arch is a smooth 0→1→0 window over u in 0..1.
func Arch(u float64) float64 {
	if u <= 0 || u >= 1 {
		return 0
	}
	return math.Sin(math.Pi * u)
}

// Fade applies a linear fade-in and fade-out (seconds) in place.
func Fade(x []float64, in, out float64) {
	ni, no := N(in), N(out)
	for i := range x {
		g := 1.0
		if ni > 0 && i < ni {
			g = float64(i) / float64(ni)
		}
		if no > 0 && len(x)-i < no {
			g *= float64(len(x)-i) / float64(no)
		}
		x[i] *= g
	}
}

// Osc is a phase accumulator.
type Osc struct{ ph float64 }

func (o *Osc) Step(f float64) float64 {
	o.ph += f / SR
	o.ph -= math.Floor(o.ph)
	return o.ph
}

func Sine(ph float64) float64 { return math.Sin(2 * math.Pi * ph) }
func Tri(ph float64) float64  { return 4*math.Abs(ph-0.5) - 1 }
func Square(ph, duty float64) float64 {
	if ph < duty {
		return 1
	}
	return -1
}

// Grain adds a windowed sine ping into x at sample `at`.
func Grain(x []float64, at int, f, dur, amp float64) {
	n := N(dur)
	for i := 0; i < n && at+i < len(x); i++ {
		if at+i < 0 {
			continue
		}
		u := float64(i) / float64(n)
		x[at+i] += amp * math.Sin(2*math.Pi*f*float64(i)/SR) * Arch(u) * Arch(u)
	}
}

// Bell adds a struck bell (partials with their own T60s) into x at `at`.
func Bell(x []float64, at int, f, amp float64, partials [][3]float64) {
	for _, p := range partials {
		fr := f * p[0]
		if fr > SR*0.45 {
			continue
		}
		for i := 0; at+i < len(x); i++ {
			t := float64(i) / SR
			a := amp * p[1] * Decay(t, p[2])
			if a < 1e-5 {
				break
			}
			if at+i >= 0 {
				x[at+i] += a * math.Sin(2*math.Pi*fr*t)
			}
		}
	}
}

// Peak returns the largest absolute sample.
func Peak(x []float64) float64 {
	p := 0.0
	for _, v := range x {
		p = math.Max(p, math.Abs(v))
	}
	return p
}

// Normalize scales x so its peak is `to` (no-op for silence).
func Normalize(x []float64, to float64) []float64 {
	if p := Peak(x); p > 1e-9 {
		for i := range x {
			x[i] *= to / p
		}
	}
	return x
}
