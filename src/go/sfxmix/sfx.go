// =============================================================================
//  sfx.go · Go — every sound effect in the film, synthesised from scratch.
//  One recipe per cue kind in the storyboard's sfx table (SQL → Python →
//  cues.json). Recipes return mono (one channel, panned by the cue) or
//  stereo (two channels: the circling birds, the crickets, the wind).
// =============================================================================
package main

import "math"

type Recipe func(c Cue, r *Rng) [][]float64

func mono(x []float64) [][]float64 { return [][]float64{x} }

func dur(c Cue, def float64) float64 {
	if c.Dur > 0.01 {
		return c.Dur
	}
	return def
}

var recipes = map[string]Recipe{
	// --- the terminal ---------------------------------------------------
	"crt_hum": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(dur(c, 4)))
		hp := NewBQ("hp", 3000, 0.7)
		for i := range x {
			t := float64(i) / SR
			x[i] = 0.5*math.Sin(2*math.Pi*60*t) + 0.3*math.Sin(2*math.Pi*120*t) + 0.15*math.Sin(2*math.Pi*180*t) +
				0.025*math.Sin(2*math.Pi*12000*t) + 0.04*hp.Run(r.B())
		}
		Fade(x, 0.4, 0.05)
		return mono(Normalize(x, 0.16))
	},
	"key":       func(c Cue, r *Rng) [][]float64 { return mono(keyClick(r, 1.0, 2400+r.U()*1600, 150+r.U()*70)) },
	"backspace": func(c Cue, r *Rng) [][]float64 { return mono(keyClick(r, 0.8, 3200+r.U()*900, 200)) },
	"enter": func(c Cue, r *Rng) [][]float64 {
		x := keyClick(r, 1.0, 1800, 115)
		y := keyClick(r, 0.55, 2600, 140)
		out := make([]float64, len(x)+N(0.08))
		copy(out, x)
		for i, v := range y {
			out[N(0.075)+i] += v
		}
		return mono(out)
	},
	"tick": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.03))
		f := 1500 + r.U()*900
		for i := range x {
			t := float64(i) / SR
			x[i] = math.Sin(2*math.Pi*f*t) * Decay(t, 0.02)
		}
		return mono(Normalize(x, 0.5))
	},
	"beep_ok": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.24))
		for i := range x {
			t := float64(i) / SR
			f, u := 880.0, t/0.09
			if t >= 0.11 {
				f, u = 1320, (t-0.11)/0.11
			} else if t >= 0.09 {
				continue
			}
			x[i] = (math.Sin(2*math.Pi*f*t) + 0.25*math.Sin(6*math.Pi*f*t)) * math.Min(1, u*20) * math.Min(1, (1-u)*20)
		}
		return mono(Normalize(x, 0.5))
	},
	"crt_off": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.7))
		var o Osc
		hp := NewBQ("hp", 2000, 0.7)
		for i := range x {
			t := float64(i) / SR
			u := t / 0.45
			x[i] = 0.6*Sine(o.Step(Sweep(3200, 55, u)))*Decay(t, 0.6) + 0.5*hp.Run(r.B())*Decay(t, 0.12) +
				0.8*math.Sin(2*math.Pi*48*t)*Decay(t, 0.2)
		}
		return mono(Normalize(x, 0.8))
	},
	// --- magic ----------------------------------------------------------
	"shimmer": func(c Cue, r *Rng) [][]float64 { return mono(grains(r, dur(c, 1.5), 55, 2500, 7000, 0.08, 0.25, true)) },
	"sparkle": func(c Cue, r *Rng) [][]float64 { return mono(pings(r, dur(c, 1.0), 18, 3000, 8000)) },
	"chime": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(dur(c, 1.5)+1.4))
		for k, f := range []float64{1046.5, 1318.5, 1568.0, 2093.0, 2637.0} {
			Bell(x, N(float64(k)*0.11), f, 0.5, [][3]float64{{1, 1, 1.3}, {2.76, 0.3, 0.5}, {5.4, 0.1, 0.2}})
		}
		return mono(Normalize(x, 0.7))
	},
	"twinkle": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.8))
		Bell(x, 0, 2637, 0.6, [][3]float64{{1, 1, 0.4}, {2.76, 0.3, 0.15}})
		Bell(x, N(0.08), 3951, 0.6, [][3]float64{{1, 1, 0.5}, {2.76, 0.3, 0.15}})
		return mono(Normalize(x, 0.7))
	},
	"heal": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 2.0)
		x := make([]float64, N(d+0.5))
		lp := NewBQ("lp", 400, 0.7)
		chord := []float64{261.6, 392.0, 523.3, 659.3}
		for i := range x {
			t := float64(i) / SR
			u := t / d
			a := math.Pow(math.Min(1, u*3), 2) * math.Max(0, 1-math.Max(0, u-0.6)/0.5)
			v := 0.0
			for k, f := range chord {
				v += math.Sin(2*math.Pi*f*t*(1+0.002*float64(k))) / float64(k+1)
			}
			lp.Set("lp", Sweep(300, 5000, u), 0.7)
			x[i] = a * (0.5*v + 0.6*lp.Run(r.B()))
		}
		g := grains(r, d, 40, 3000, 8000, 0.06, 0.2, true)
		for i := 0; i < len(g) && i < len(x); i++ {
			x[i] += 0.5 * g[i]
		}
		return mono(Normalize(x, 0.7))
	},
	"iris": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 1.0)
		x := make([]float64, N(d+0.15))
		bp := NewBQ("bp", 3000, 1.2)
		var o Osc
		for i := range x {
			t := float64(i) / SR
			u := t / (d * 0.85)
			bp.Set("bp", Sweep(3200, 500, u), 1.2)
			if u < 1 {
				x[i] = Arch(u) * (0.8*bp.Run(r.B()) + 0.3*Sine(o.Step(Sweep(1300, 260, u))))
			}
		}
		pop := popSound(r, 700, 180)
		for i, v := range pop {
			if j := N(d*0.85) + i; j < len(x) {
				x[j] += 0.8 * v
			}
		}
		return mono(Normalize(x, 0.7))
	},
	// --- drawing and building -------------------------------------------
	"scribble": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 0.8)
		x := make([]float64, N(d))
		hi, lo := NewBQ("bp", 3200, 0.9), NewBQ("bp", 1100, 1.2)
		ph, speed := 0.0, 7.0
		for i := range x {
			t := float64(i) / SR
			if i%2400 == 0 {
				speed = r.Range(5, 10)
			}
			ph += speed / SR
			stroke := math.Pow(math.Abs(math.Sin(math.Pi*ph)), 1.5)
			n := r.B()
			x[i] = stroke * (hi.Run(n) + 0.6*lo.Run(n)) * Arch(t/d+0.0001)
		}
		return mono(Normalize(x, 0.6))
	},
	"pop":       func(c Cue, r *Rng) [][]float64 { return mono(Normalize(popSound(r, 1000, 220), 0.8)) },
	"pop_eyes": func(c Cue, r *Rng) [][]float64 {
		a, b := popSound(r, 1500, 520), popSound(r, 1650, 560)
		x := make([]float64, len(b)+N(0.06))
		copy(x, a)
		for i, v := range b {
			x[N(0.06)+i] += v
		}
		return mono(Normalize(x, 0.7))
	},
	"blink": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.12))
		Bell(x, 0, 2600, 1, [][3]float64{{1, 1, 0.06}, {2.4, 0.3, 0.03}})
		return mono(Normalize(x, 0.4))
	},
	"thud_soft": func(c Cue, r *Rng) [][]float64 { return mono(thump(r, 95, 48, 0.3, 0.6, 300)) },
	"land":      func(c Cue, r *Rng) [][]float64 { return mono(thump(r, 130, 62, 0.16, 0.5, 600)) },
	"thud": func(c Cue, r *Rng) [][]float64 {
		x := thump(r, 85, 40, 0.5, 0.8, 450)
		bp := NewBQ("bp", 900, 1.0)
		for i := 0; i < N(0.05) && i < len(x); i++ {
			x[i] += 0.7 * bp.Run(r.B()) * Decay(float64(i)/SR, 0.04)
		}
		return mono(Normalize(x, 0.95))
	},
	"crack": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.16))
		hp := NewBQ("hp", 1500, 0.7)
		for _, at := range []float64{0, 0.045, 0.085} {
			s := N(at)
			for i := 0; i < N(0.02); i++ {
				t := float64(i) / SR
				x[s+i] += (hp.Run(r.B()) + 0.4*math.Sin(2*math.Pi*900*t)) * Decay(t, 0.008)
			}
		}
		return mono(Normalize(x, 0.7))
	},
	"snap": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.12))
		bp, hp := NewBQ("bp", 2300, 1.3), NewBQ("hp", 4000, 0.7)
		for i := range x {
			t := float64(i) / SR
			n := r.B()
			x[i] = 1.2*bp.Run(n)*Decay(t, 0.035) + 0.6*hp.Run(n)*Decay(t, 0.008) + 0.3*math.Sin(2*math.Pi*1600*t)*Decay(t, 0.02)
		}
		return mono(Normalize(x, 0.95))
	},
	"sky_whoosh": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 1.6)
		x := make([]float64, N(d))
		lp := NewBQ("lp", 300, 0.9)
		for i := range x {
			u := float64(i) / float64(len(x))
			if i%32 == 0 {
				lp.Set("lp", Sweep(300, 7000, math.Sin(math.Pi*u*0.85)), 0.9)
			}
			x[i] = lp.Run(r.B()) * Arch(u)
		}
		g := grains(r, d, 25, 3000, 7000, 0.06, 0.2, true)
		for i := 0; i < len(g) && i < len(x); i++ {
			x[i] += 0.4 * g[i]
		}
		return mono(Normalize(x, 0.7))
	},
	"rumble": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 1.4)
		x := make([]float64, N(d))
		lp := NewBQ("lp", 160, 0.8)
		for i := range x {
			t := float64(i) / SR
			u := t / d
			env := math.Min(1, u*8) * math.Pow(1-u, 1.5)
			x[i] = env * (1.6*lp.Run(r.B()) + 0.5*math.Sin(2*math.Pi*42*t)*(0.7+0.3*math.Sin(2*math.Pi*9*t)))
		}
		return mono(Normalize(x, 0.85))
	},
	"drop": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.25))
		var o Osc
		for i := range x {
			t := float64(i) / SR
			x[i] = Sine(o.Step(Sweep(480, 1500, t/0.07))) * math.Min(1, t/0.004) * Decay(t, 0.18)
		}
		return mono(Normalize(x, 0.6))
	},
	"grow": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 3.0)
		x := make([]float64, N(d))
		var o Osc
		creak := NewBQ("bp", 700, 6)
		for i := range x {
			t := float64(i) / SR
			u := t / d
			f := Sweep(150, 680, u) * (1 + 0.012*math.Sin(2*math.Pi*6*t))
			x[i] = 0.5 * Tri(o.Step(f)) * math.Pow(Arch(u), 0.6)
			if r.U() < 0.0009 {
				for k := 0; k < N(0.03) && i+k < len(x); k++ {
					x[i+k] += 0.6 * creak.Run(r.B()) * Decay(float64(k)/SR, 0.03)
				}
			}
		}
		g := pings(r, d*0.4, 10, 3000, 7000)
		for i := range g {
			if j := N(d*0.6) + i; j < len(x) {
				x[j] += 0.4 * g[i]
			}
		}
		return mono(Normalize(x, 0.6))
	},
	"pops": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 1.0)
		x := make([]float64, N(d+0.1))
		for k := 0; k < 26; k++ {
			p := popSound(r, r.Range(900, 1800), r.Range(300, 600))
			at := N(r.U() * d)
			a := r.Range(0.4, 1)
			for i, v := range p {
				if at+i < len(x) {
					x[at+i] += a * v
				}
			}
		}
		return mono(Normalize(x, 0.6))
	},
	"wind": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 5)
		ch := make([][]float64, 2)
		for k := range ch {
			x := make([]float64, N(d))
			lp := NewBQ("lp", 600, 0.7)
			ph := r.U() * 6
			for i := range x {
				t := float64(i) / SR
				if i%64 == 0 {
					lp.Set("lp", 450+380*math.Sin(2*math.Pi*0.21*t+ph), 0.7)
				}
				x[i] = lp.Run(r.B()) * (0.65 + 0.35*math.Sin(2*math.Pi*0.13*t+ph*1.7))
			}
			Fade(x, 1.2, 1.6)
			ch[k] = Normalize(x, 0.5)
		}
		return ch
	},
	// --- feet, bugs and leaves ------------------------------------------
	"steps":      func(c Cue, r *Rng) [][]float64 { return mono(steps(r, dur(c, 1), 2.7, 1.0)) },
	"steps_fast": func(c Cue, r *Rng) [][]float64 { return mono(steps(r, dur(c, 1.5), 6.8, 0.8)) },
	"crawl": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 2)
		x := make([]float64, N(d))
		hp := NewBQ("hp", 2500, 0.7)
		for t := 0.0; t < d; t += 1/15.0 + r.Range(-0.012, 0.012) {
			s := N(t)
			for i := 0; i < N(0.012) && s+i < len(x); i++ {
				tt := float64(i) / SR
				x[s+i] += (hp.Run(r.B()) + 0.4*math.Sin(2*math.Pi*3200*tt)) * Decay(tt, 0.006) * r.Range(0.5, 1)
			}
		}
		Fade(x, 0.15, 0.2)
		return mono(Normalize(x, 0.5))
	},
	"rustle": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 0.6)
		x := make([]float64, N(d))
		bp := NewBQ("bp", 4200, 0.7)
		g := 0.0
		for i := range x {
			if r.U() < 0.004 {
				g = r.Range(0.4, 1)
			}
			g *= 0.9993
			x[i] = bp.Run(r.B()) * g * Arch(float64(i)/float64(len(x)))
		}
		return mono(Normalize(x, 0.6))
	},
	"glitch": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 0.4)
		x := make([]float64, N(d))
		var o Osc
		f, hold, held, next := 440.0, 0, 0.0, 0
		for i := range x {
			if i >= next { // jump to a new random pitch every 12–40 ms
				f = r.Range(180, 2200)
				next = i + N(r.Range(0.012, 0.04))
			}
			v := Square(o.Step(f), 0.3)
			if r.U() < 0.0015 {
				v = r.B() * 2
			}
			if hold == 0 { // sample-and-hold decimation, then 3-bit crush
				held = math.Round(v*3) / 3
				hold = 6
			}
			hold--
			gate := 1.0
			if int(float64(i)/SR*28)%3 == 2 {
				gate = 0.15
			}
			x[i] = held * gate
		}
		Fade(x, 0.003, 0.02)
		return mono(Normalize(x, 0.45))
	},
	"fall": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 0.6)
		x := make([]float64, N(d))
		var o Osc
		for i := range x {
			t := float64(i) / SR
			u := t / d
			x[i] = Sine(o.Step(Sweep(1600, 330, u)*(1+0.01*math.Sin(2*math.Pi*9*t)))) * math.Min(1, u*12) * (1 - u*0.5)
		}
		Fade(x, 0, 0.03)
		return mono(Normalize(x, 0.5))
	},
	"bonk": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.4))
		Bell(x, 0, 880, 1, [][3]float64{{1, 1, 0.14}, {2.57, 0.45, 0.06}, {4.1, 0.2, 0.03}})
		lp := NewBQ("lp", 1500, 0.7)
		for i := 0; i < N(0.02); i++ {
			x[i] += 0.8 * lp.Run(r.B()) * Decay(float64(i)/SR, 0.015)
		}
		b := thump(r, 200, 120, 0.12, 0.4, 800)
		for i, v := range b {
			x[i] += 0.6 * v
		}
		return mono(Normalize(x, 0.9))
	},
	"shock": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.6))
		var o Osc
		for i := range x {
			t := float64(i) / SR
			x[i] = 0.7 * Sine(o.Step(Sweep(260, 1600, t/0.12))) * math.Min(1, t/0.005) * Decay(t, 0.35)
		}
		Bell(x, N(0.1), 2400, 0.35, [][3]float64{{1, 1, 0.45}, {1.5, 0.4, 0.3}})
		return mono(Normalize(x, 0.8))
	},
	"blep": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.16))
		var o Osc
		bp := NewBQ("bp", 1200, 2)
		for i := range x {
			t := float64(i) / SR
			u := t / 0.13
			f := 320 + 420*Arch(u)
			x[i] = (Sine(o.Step(f)) + 0.3*bp.Run(r.B())) * Arch(math.Min(u, 0.999))
		}
		return mono(Normalize(x, 0.6))
	},
	"zip": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.2))
		var o Osc
		hp := NewBQ("hp", 3000, 0.7)
		for i := range x {
			t := float64(i) / SR
			u := t / 0.16
			x[i] = (Sine(o.Step(Sweep(380, 2600, u))) + 0.25*hp.Run(r.B())) * math.Min(1, u*10) * math.Max(0, 1-math.Max(0, u-0.7)/0.3)
		}
		return mono(Normalize(x, 0.6))
	},
	"skid": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 0.7)
		x := make([]float64, N(d))
		var o Osc
		bp, lp := NewBQ("bp", 1900, 3), NewBQ("lp", 700, 0.7)
		f := 2100.0
		for i := range x {
			t := float64(i) / SR
			f += r.B() * 30
			f += (2100 - f) * 0.001
			u := t / d
			x[i] = (0.5*Sine(o.Step(f)) + 0.6*bp.Run(r.B()) + 0.8*lp.Run(r.B())) * math.Min(1, u*30) * math.Pow(1-u, 1.3)
		}
		return mono(Normalize(x, 0.7))
	},
	"jump": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.26))
		var o Osc
		for i := range x {
			t := float64(i) / SR
			ph := o.Step(Sweep(210, 950, t/0.2))
			x[i] = (Sine(ph) + 0.2*Sine(3*ph)) * math.Min(1, t/0.005) * Decay(t, 0.3)
		}
		return mono(Normalize(x, 0.55))
	},
	"whoosh": func(c Cue, r *Rng) [][]float64 { return mono(noiseSweep(r, 0.38, 2600, 350, 1.3)) },
	"swish":  func(c Cue, r *Rng) [][]float64 { return mono(noiseSweep(r, 0.2, 600, 3200, 1.2)) },
	"swoosh": func(c Cue, r *Rng) [][]float64 { return mono(noiseSweep(r, 0.45, 420, 3600, 1.0)) },
	"tweet": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 2)
		L, R := make([]float64, N(d+0.2)), make([]float64, N(d+0.2))
		k := 0
		for t := 0.0; t < d; t += 0.3 + r.Range(-0.04, 0.04) {
			s := N(t)
			pan := math.Sin(2 * math.Pi * 0.9 * t)
			a := (pan + 1) * math.Pi / 4
			f0 := 3300.0 + 300*float64(k%3)
			var o Osc
			for i := 0; i < N(0.09) && s+i < len(L); i++ {
				u := float64(i) / float64(N(0.09))
				v := Sine(o.Step(f0+1300*Arch(u))) * Arch(u) * (1 - 0.6*t/d)
				L[s+i] += v * math.Cos(a)
				R[s+i] += v * math.Sin(a)
			}
			k++
		}
		Normalize(L, 0.5)
		Normalize(R, 0.5)
		return [][]float64{L, R}
	},
	"shake": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 0.6)
		x := make([]float64, N(d))
		bp := NewBQ("bp", 520, 1.2)
		for i := range x {
			t := float64(i) / SR
			am := 0.5 + 0.5*Square(math.Mod(t*14, 1), 0.5)
			x[i] = (bp.Run(r.B()) + 0.4*math.Sin(2*math.Pi*140*t)) * am * Arch(t/d)
		}
		return mono(Normalize(x, 0.6))
	},
	"ding": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(1.6))
		Bell(x, 0, 1568, 1, [][3]float64{{1, 1, 1.4}, {2.0, 0.25, 0.8}, {2.76, 0.35, 0.5}, {5.4, 0.12, 0.2}})
		return mono(Normalize(x, 0.8))
	},
	"clang": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(1.2))
		Bell(x, 0, 420, 1, [][3]float64{{1, 1, 0.9}, {1.004, 0.7, 0.8}, {2.41, 0.6, 0.6}, {4.0, 0.45, 0.45}, {5.9, 0.3, 0.3}, {8.0, 0.2, 0.2}})
		hp := NewBQ("hp", 2000, 0.7)
		for i := 0; i < N(0.04); i++ {
			x[i] += 0.8 * hp.Run(r.B()) * Decay(float64(i)/SR, 0.03)
		}
		return mono(Normalize(x, 0.85))
	},
	"sniffle": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.42))
		bp := NewBQ("bp", 1900, 0.8)
		for _, at := range []float64{0, 0.2} {
			s := N(at)
			for i := 0; i < N(0.13); i++ {
				u := float64(i) / float64(N(0.13))
				x[s+i] += bp.Run(r.B()) * u * u * (1 - math.Pow(u, 8))
			}
		}
		return mono(Normalize(x, 0.4))
	},
	"boing": func(c Cue, r *Rng) [][]float64 {
		x := make([]float64, N(0.6))
		var o Osc
		for i := range x {
			t := float64(i) / SR
			f := 190 * (1 + 0.55*math.Sin(2*math.Pi*13*t)*Decay(t, 0.5)) * (1 + 0.3*t)
			x[i] = Tri(o.Step(f)) * math.Min(1, t/0.004) * Decay(t, 0.55)
		}
		return mono(Normalize(x, 0.6))
	},
	"crickets": func(c Cue, r *Rng) [][]float64 {
		d := dur(c, 10)
		L, R := make([]float64, N(d)), make([]float64, N(d))
		for k, f := range []float64{4300, 4750, 5150} {
			pan := []float64{-0.7, 0.6, 0.1}[k]
			a := (pan + 1) * math.Pi / 4
			gl, gr := math.Cos(a), math.Sin(a)
			for t := r.Range(0, 0.8); t < d; t += r.Range(0.55, 0.95) {
				for p := 0; p < 3; p++ {
					s := N(t + float64(p)*0.032)
					for i := 0; i < N(0.014) && s+i < len(L); i++ {
						u := float64(i) / float64(N(0.014))
						v := math.Sin(2*math.Pi*f*float64(i)/SR) * Arch(u) * (0.6 + 0.4*float64(k%2))
						L[s+i] += v * gl
						R[s+i] += v * gr
					}
				}
			}
		}
		Fade(L, 2, 1.5)
		Fade(R, 2, 1.5)
		Normalize(L, 0.3)
		Normalize(R, 0.3)
		return [][]float64{L, R}
	},
}

// ------------------------------------------------------------- builders --
func keyClick(r *Rng, amp, fc, thock float64) []float64 {
	x := make([]float64, N(0.07))
	bp := NewBQ("bp", fc, 1.4)
	a := amp * r.Range(0.75, 1)
	for i := range x {
		t := float64(i) / SR
		x[i] = a * (bp.Run(r.B())*Decay(t, 0.022) + 0.5*math.Sin(2*math.Pi*thock*t)*Decay(t, 0.03))
	}
	return Normalize(x, 0.55*a)
}

func popSound(r *Rng, f0, f1 float64) []float64 {
	x := make([]float64, N(0.1))
	var o Osc
	for i := range x {
		t := float64(i) / SR
		x[i] = Sine(o.Step(Sweep(f0, f1, t/0.05))) * math.Min(1, t/0.002) * Decay(t, 0.08)
	}
	return x
}

func thump(r *Rng, f0, f1, t60, noise, lpf float64) []float64 {
	x := make([]float64, N(t60+0.05))
	var o Osc
	lp := NewBQ("lp", lpf, 0.7)
	for i := range x {
		t := float64(i) / SR
		x[i] = Sine(o.Step(Sweep(f0, f1, t/0.06)))*Decay(t, t60) + noise*lp.Run(r.B())*Decay(t, 0.06)
	}
	return Normalize(x, 0.85)
}

func noiseSweep(r *Rng, d, f0, f1, q float64) []float64 {
	x := make([]float64, N(d))
	bp := NewBQ("bp", f0, q)
	for i := range x {
		u := float64(i) / float64(len(x))
		if i%32 == 0 {
			bp.Set("bp", Sweep(f0, f1, u), q)
		}
		x[i] = bp.Run(r.B()) * math.Pow(Arch(u), 1.3)
	}
	return Normalize(x, 0.6)
}

func steps(r *Rng, d, rate, amp float64) []float64 {
	x := make([]float64, N(d+0.1))
	lp, hp := NewBQ("lp", 600, 0.7), NewBQ("hp", 3000, 0.7)
	k := 0
	for t := 0.0; t < d; t += 1/rate + r.Range(-0.01, 0.01) {
		s := N(t)
		a := amp * (0.8 + 0.2*float64(k%2))
		for i := 0; i < N(0.08) && s+i < len(x); i++ {
			tt := float64(i) / SR
			x[s+i] += a * (lp.Run(r.B())*Decay(tt, 0.06) + 0.35*hp.Run(r.B())*Decay(tt, 0.05))
		}
		k++
	}
	return Normalize(x, 0.6)
}

// grains: sine pings scattered over d seconds (a glittering texture)
func grains(r *Rng, d, perSec, f0, f1, g0, g1 float64, swell bool) []float64 {
	x := make([]float64, N(d+g1))
	n := int(perSec * d)
	for k := 0; k < n; k++ {
		t := r.U() * d
		a := r.Range(0.3, 1)
		if swell {
			a *= 0.3 + 0.7*Arch(t/d)
		}
		Grain(x, N(t), r.Range(f0, f1), r.Range(g0, g1), a)
	}
	return Normalize(x, 0.6)
}

// pings: bright little bells scattered over d seconds
func pings(r *Rng, d, perSec, f0, f1 float64) []float64 {
	x := make([]float64, N(d+0.3))
	n := int(perSec*d) + 1
	for k := 0; k < n; k++ {
		Bell(x, N(r.U()*d), r.Range(f0, f1), r.Range(0.3, 1), [][3]float64{{1, 1, 0.18}, {2.76, 0.25, 0.08}})
	}
	return Normalize(x, 0.6)
}
