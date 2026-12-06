// =============================================================================
//  main.go · Go — sfxmix: synthesises every sound effect and voice blip in
//  parallel (a pool of goroutines, one job per cue / syllable), then mixes
//  them with the Rust-rendered music: dialogue ducking, loudness alignment
//  and a look-ahead peak limiter. Writes the film's soundtrack.
//
//  usage: sfxmix <cues.json> <dialogue_timing.json> <music.wav> <out.wav> [seconds]
// =============================================================================
package main

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"runtime"
	"sort"
	"strconv"
	"sync"
)

type Cue struct {
	T    float64 `json:"t"`
	Kind string  `json:"kind"`
	Gain float64 `json:"gain"`
	Pan  float64 `json:"pan"`
	Dur  float64 `json:"dur"`
	Seed int     `json:"seed"`
}

type CueFile struct {
	Duration float64 `json:"duration"`
	Cues     []Cue   `json:"cues"`
}

type job struct {
	at   float64
	gain float64
	pan  float64
	bus  int // 0 sfx, 1 voice
	make func() [][]float64
}

type result struct {
	j   job
	buf [][]float64
}

func must(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, "[go] error:", err)
		os.Exit(1)
	}
}

func readJSON(path string, v any) {
	b, err := os.ReadFile(path)
	must(err)
	must(json.Unmarshal(b, v))
}

// readWav loads 16-bit PCM stereo (or mono) WAV as float channels.
func readWav(path string) ([2][]float64, error) {
	var out [2][]float64
	f, err := os.Open(path)
	if err != nil {
		return out, err
	}
	defer f.Close()
	r := bufio.NewReader(f)
	var hdr [12]byte
	if _, err := io.ReadFull(r, hdr[:]); err != nil || string(hdr[0:4]) != "RIFF" || string(hdr[8:12]) != "WAVE" {
		return out, errors.New("not a RIFF/WAVE file")
	}
	channels, bits := 2, 16
	for {
		var ch [8]byte
		if _, err := io.ReadFull(r, ch[:]); err != nil {
			return out, errors.New("no data chunk")
		}
		size := int(binary.LittleEndian.Uint32(ch[4:8]))
		body := make([]byte, size+size%2)
		if _, err := io.ReadFull(r, body); err != nil && string(ch[0:4]) != "data" {
			return out, err
		}
		switch string(ch[0:4]) {
		case "fmt ":
			channels = int(binary.LittleEndian.Uint16(body[2:4]))
			bits = int(binary.LittleEndian.Uint16(body[14:16]))
			if rate := binary.LittleEndian.Uint32(body[4:8]); rate != SR || bits != 16 {
				return out, fmt.Errorf("need 48 kHz 16-bit PCM, got %d Hz %d-bit", rate, bits)
			}
		case "data":
			n := size / (2 * channels)
			out[0], out[1] = make([]float64, n), make([]float64, n)
			for i := 0; i < n; i++ {
				for c := 0; c < channels; c++ {
					v := float64(int16(binary.LittleEndian.Uint16(body[(i*channels+c)*2:]))) / 32768
					if c < 2 {
						out[c][i] = v
					}
				}
				if channels == 1 {
					out[1][i] = out[0][i]
				}
			}
			return out, nil
		}
	}
}

func writeWav(path string, L, R []float64) error {
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	defer f.Close()
	w := bufio.NewWriter(f)
	n := uint32(len(L))
	le := binary.LittleEndian
	hdr := make([]byte, 44)
	copy(hdr[0:], "RIFF")
	le.PutUint32(hdr[4:], 36+n*4)
	copy(hdr[8:], "WAVEfmt ")
	le.PutUint32(hdr[16:], 16)
	le.PutUint16(hdr[20:], 1)
	le.PutUint16(hdr[22:], 2)
	le.PutUint32(hdr[24:], SR)
	le.PutUint32(hdr[28:], SR*4)
	le.PutUint16(hdr[32:], 4)
	le.PutUint16(hdr[34:], 16)
	copy(hdr[36:], "data")
	le.PutUint32(hdr[40:], n*4)
	w.Write(hdr)
	var s [4]byte
	for i := range L {
		le.PutUint16(s[0:], uint16(int16(math.Round(Clamp(L[i], -1, 1)*32767))))
		le.PutUint16(s[2:], uint16(int16(math.Round(Clamp(R[i], -1, 1)*32767))))
		w.Write(s[:])
	}
	return w.Flush()
}

// limit is a look-ahead peak limiter: the gain needed for every sample is
// min-filtered over 2·look samples, box-smoothed over look samples (so it is
// already down when a peak arrives) and released slowly.
func limit(L, R []float64, ceiling, lookSec, relSec float64) {
	n, look := len(L), N(lookSec)
	need := make([]float64, n)
	for i := range need {
		p := math.Max(math.Abs(L[i]), math.Abs(R[i]))
		need[i] = 1
		if p > ceiling {
			need[i] = ceiling / p
		}
	}
	// sliding-window minimum (monotonic deque) over [i-look, i+look]
	gmin := make([]float64, n)
	dq := make([]int, 0, 2*look+2)
	for i, j := 0, 0; i < n; i++ {
		for ; j < n && j <= i+look; j++ {
			for len(dq) > 0 && need[dq[len(dq)-1]] >= need[j] {
				dq = dq[:len(dq)-1]
			}
			dq = append(dq, j)
		}
		for dq[0] < i-look {
			dq = dq[1:]
		}
		gmin[i] = need[dq[0]]
	}
	// box smoothing (centred) then release
	sum, g := 0.0, 1.0
	rel := 1 - math.Exp(-1/(relSec*SR))
	half := look / 2
	for i := 0; i < n+half; i++ {
		if i < n {
			sum += gmin[i]
		} else {
			sum += 1
		}
		if i-look >= 0 {
			if i-look < n {
				sum -= gmin[i-look]
			} else {
				sum -= 1
			}
		}
		k := i - half
		if k < 0 || k >= n {
			continue
		}
		box := sum / float64(look)
		if i < look {
			box = gmin[k]
		}
		if box < g {
			g = box
		} else {
			g += (box - g) * rel
		}
		L[k] *= g
		R[k] *= g
	}
	for i := range L { // safety
		L[i] = Clamp(L[i], -ceiling, ceiling)
		R[i] = Clamp(R[i], -ceiling, ceiling)
	}
}

func db(x float64) float64 { return 20 * math.Log10(math.Max(x, 1e-9)) }

func main() {
	if len(os.Args) < 5 {
		fmt.Fprintln(os.Stderr, "usage: sfxmix <cues.json> <dialogue_timing.json> <music.wav> <out.wav> [seconds]")
		os.Exit(2)
	}
	var cf CueFile
	var lines []Line
	readJSON(os.Args[1], &cf)
	readJSON(os.Args[2], &lines)
	music, err := readWav(os.Args[3])
	if err != nil {
		fmt.Fprintln(os.Stderr, "[go] no music:", err, "— mixing effects and voices only")
	}
	total := cf.Duration
	if len(os.Args) > 5 {
		if v, err := strconv.ParseFloat(os.Args[5], 64); err == nil {
			total = v
		}
	}
	n := N(total)

	// ------------------------------------------------------------- jobs --
	var jobs []job
	missing := map[string]int{}
	for i, c := range cf.Cues {
		rec, ok := recipes[c.Kind]
		if !ok {
			missing[c.Kind]++
			continue
		}
		c := c
		seed := uint64(c.Seed)
		if seed == 0 {
			seed = uint64(i*7919 + 17)
		}
		jobs = append(jobs, job{at: c.T, gain: c.Gain, pan: c.Pan, bus: 0, make: func() [][]float64 { return rec(c, NewRng(seed)) }})
	}
	blips := 0
	for _, ln := range lines {
		ln := ln
		pan := -0.08
		if ln.Speaker == "bug" {
			pan = 0.22
		}
		for k, b := range ln.Blips {
			if len(b) < 5 {
				continue
			}
			b, k := b, k
			jobs = append(jobs, job{at: b[0], gain: 1, pan: pan, bus: 1, make: func() [][]float64 { return mono(blip(b, ln.Speaker, k)) }})
			blips++
		}
	}

	// ---------------------------------------------- render in parallel --
	workers := runtime.NumCPU()
	in := make(chan job)
	out := make(chan result, 64)
	var wg sync.WaitGroup
	for w := 0; w < workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := range in {
				out <- result{j, j.make()}
			}
		}()
	}
	go func() {
		for _, j := range jobs {
			in <- j
		}
		close(in)
		wg.Wait()
		close(out)
	}()
	var bus [2][2][]float64 // [sfx|voice][L|R]
	for b := range bus {
		bus[b][0], bus[b][1] = make([]float64, n), make([]float64, n)
	}
	for res := range out {
		j := res.j
		start := N(j.at)
		a := (Clamp(j.pan, -1, 1) + 1) * math.Pi / 4
		gl, gr := math.Cos(a)*j.gain, math.Sin(a)*j.gain
		for i := range res.buf[0] {
			k := start + i
			if k >= n {
				break
			}
			if len(res.buf) == 2 { // stereo recipe: keep its own image
				bus[j.bus][0][k] += res.buf[0][i] * j.gain
				bus[j.bus][1][k] += res.buf[1][i] * j.gain
			} else {
				bus[j.bus][0][k] += res.buf[0][i] * gl
				bus[j.bus][1][k] += res.buf[0][i] * gr
			}
		}
	}
	// voices: one consistent level for the whole film
	vp := math.Max(Peak(bus[1][0]), Peak(bus[1][1]))
	if vp > 0 {
		for c := 0; c < 2; c++ {
			for i := range bus[1][c] {
				bus[1][c][i] *= 0.62 / vp
			}
		}
	}

	// ------------------------------------------------------ ducking --
	duck := make([]float64, n)
	for i := range duck {
		duck[i] = 1
	}
	sort.Slice(lines, func(a, b int) bool { return lines[a].T < lines[b].T })
	const depth, att, rel = 0.42, 0.12, 0.4
	for _, ln := range lines {
		t0, t1 := ln.T-0.08, ln.End+ln.Hold*0.6
		for i := N(t0 - att); i < N(t1+rel) && i < n; i++ {
			if i < 0 {
				continue
			}
			t := float64(i) / SR
			g := 1.0
			switch {
			case t < t0:
				g = 1 - (1-depth)*(t-(t0-att))/att
			case t <= t1:
				g = depth
			default:
				g = depth + (1-depth)*(t-t1)/rel
			}
			duck[i] = math.Min(duck[i], g)
		}
	}

	// --------------------------------------------------------- mix --
	const musicGain, sfxGain, voiceGain = 0.95, 0.62, 0.9
	L, R := make([]float64, n), make([]float64, n)
	for i := 0; i < n; i++ {
		var m0, m1 float64
		if i < len(music[0]) {
			m0, m1 = music[0][i], music[1][i]
		}
		L[i] = m0*musicGain*duck[i] + bus[0][0][i]*sfxGain + bus[1][0][i]*voiceGain
		R[i] = m1*musicGain*duck[i] + bus[0][1][i]*sfxGain + bus[1][1][i]*voiceGain
	}
	// align loudness: RMS of the busy parts to −19 dBFS, then limit at −1 dBFS
	ss, cnt := 0.0, 0
	for i := 0; i < n; i++ {
		e := (L[i]*L[i] + R[i]*R[i]) / 2
		if e > 1e-6 {
			ss += e
			cnt++
		}
	}
	rms := math.Sqrt(ss / math.Max(1, float64(cnt)))
	gain := math.Pow(10, -19.0/20) / math.Max(rms, 1e-9)
	pre := 0.0
	for i := range L {
		L[i] *= gain
		R[i] *= gain
		pre = math.Max(pre, math.Max(math.Abs(L[i]), math.Abs(R[i])))
	}
	limit(L, R, 0.891, 0.005, 0.12)
	must(writeWav(os.Args[4], L, R))

	post, ss2 := 0.0, 0.0
	for i := range L {
		post = math.Max(post, math.Max(math.Abs(L[i]), math.Abs(R[i])))
		ss2 += (L[i]*L[i] + R[i]*R[i]) / 2
	}
	kinds := map[string]bool{}
	for _, c := range cf.Cues {
		kinds[c.Kind] = true
	}
	for k, v := range missing {
		fmt.Fprintf(os.Stderr, "[go] warning: no recipe for %q (%d cues)\n", k, v)
	}
	fmt.Fprintf(os.Stderr, "[go] sfxmix: %d cues (%d kinds) + %d voice blips on %d goroutine workers · ducking under %d lines\n",
		len(cf.Cues), len(kinds), blips, workers, len(lines))
	fmt.Fprintf(os.Stderr, "[go] master: pre-limit peak %+.1f dBFS → %.1f dBFS · rms %.1f dBFS · %.1f s → %s\n",
		db(pre), db(post), db(math.Sqrt(ss2/float64(len(L)))), total, os.Args[4])
}
