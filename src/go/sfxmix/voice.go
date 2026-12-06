// =============================================================================
//  voice.go · Go — the characters' voices. No words are recorded: every Thai
//  syllable becomes one sung blip whose pitch glides along the tone contour
//  Java read from the tone marks (p0 → p1, in semitones). Pin Khiao has a
//  warm, round voice; the bug squeaks (its contour already sits ~9 semitones up).
// =============================================================================
package main

import "math"

type Line struct {
	ID      int         `json:"id"`
	Speaker string      `json:"speaker"`
	Emotion string      `json:"emotion"`
	T       float64     `json:"t"`
	End     float64     `json:"end"`
	Hold    float64     `json:"hold"`
	Text    string      `json:"text"`
	Blips   [][]float64 `json:"blips"`
}

// vowel formants (F1, F2) cycled syllable by syllable: a, o, e, u, ae
var vowels = [][2]float64{{730, 1090}, {570, 840}, {530, 1840}, {320, 870}, {660, 1720}}

func blip(b []float64, speaker string, k int) []float64 {
	d, p0, p1, v := b[1], b[2], b[3], b[4]
	base, bright, fmul := 247.0, 1.0, 1.0 // Pin Khiao: around B3
	if speaker == "bug" {
		base, bright, fmul = 262.0, 1.8, 1.55
	}
	const rel = 0.035
	x := make([]float64, N(d+rel))
	vw := vowels[k%len(vowels)]
	f1, f2 := NewBQ("bp", vw[0]*fmul, 4), NewBQ("bp", vw[1]*fmul, 5)
	ph := 0.0
	for i := range x {
		t := float64(i) / SR
		u := Clamp(t/d, 0, 1)
		semi := p0 + (p1-p0)*(u*u*(3-2*u))
		f := base * math.Pow(2, semi/12) * (1 + 0.01*math.Sin(2*math.Pi*5.5*t))
		ph += f / SR
		ph -= math.Floor(ph)
		// band-limited glottal-ish source: 14 harmonics, odd ones stronger for the bug
		src := 0.0
		for h := 1; h <= 14; h++ {
			if float64(h)*f > SR*0.45 {
				break
			}
			a := 1 / math.Pow(float64(h), 1.25-0.35*(bright-1))
			if speaker == "bug" && h%2 == 0 {
				a *= 0.35
			}
			src += a * math.Sin(2*math.Pi*float64(h)*ph)
		}
		env := math.Min(1, t/0.008)
		if t > d {
			env *= math.Max(0, 1-(t-d)/rel)
		}
		x[i] = v * env * (0.3*src + 1.3*f1.Run(src) + 0.9*f2.Run(src))
	}
	return x
}
