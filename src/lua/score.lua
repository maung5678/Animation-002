-- =============================================================================
--  score.lua · Lua — the film's music, written in a tiny score DSL.
--  Reads the SQL-compiled timeline (sections, BPM and every story beat) and
--  the Brainfuck program's output, and writes one note per line for the
--  Rust synth:      t  dur  instrument  midi  velocity  pan
--
--  The key is C major / A minor; the finale is in "lai yai" (ลายใหญ่), the
--  Isan pentatonic A C D E G played on phin, khaen and pong lang.
--
--  usage: lua score.lua <timeline.lua> <hello.txt> <notes.txt>
-- =============================================================================
local TL = dofile(assert(arg[1], "usage: lua score.lua timeline.lua hello.txt notes.txt"))
local HELLO = "Hello, World!"
do
  local f = io.open(arg[2] or "", "r")
  if f then HELLO = f:read("a"):gsub("%s+$", ""); f:close() end
end
local OUT = assert(io.open(assert(arg[3], "no output path"), "w"))

-- ------------------------------------------------------------------ core --
local notes = {}
local MUTE = {}           -- {t0, t1}: nothing starts inside, nothing rings into it
local function note(t, d, instr, midi, vel, pan)
  if d <= 0 or vel <= 0 then return end
  notes[#notes + 1] = { t = t, d = d, i = instr, m = midi, v = math.min(1, vel), p = pan or 0 }
end
local function beat(name) return assert(TL.beats[name], "unknown beat " .. name) end
local SEC = {}
for _, s in ipairs(TL.sections) do SEC[s.name] = s end

-- "A4", "C#5", "Bb2" → MIDI number
local PC = { C = 0, D = 2, E = 4, F = 5, G = 7, A = 9, B = 11 }
local function P(s)
  if type(s) == "number" then return s end
  local l, acc, oct = s:match("^([A-G])([#b]?)(%-?%d)$")
  assert(l, "bad pitch " .. tostring(s))
  local m = 12 * (tonumber(oct) + 1) + PC[l]
  if acc == "#" then m = m + 1 elseif acc == "b" then m = m - 1 end
  return m
end

-- a time grid: g(b) = time of beat b; g.step = seconds per beat
local function grid(t0, bpm)
  local spb = 60 / bpm
  return setmetatable({ t0 = t0, spb = spb }, { __call = function(_, b) return t0 + b * spb end })
end

-- melody: list of { pitch | false, beats [, vel] } played back to back
local function melody(g, b0, instr, list, vel, pan, legato)
  local b = b0
  for _, n in ipairs(list) do
    local p, len, v = n[1], n[2], n[3] or vel
    if p then note(g(b), len * g.spb * (legato or 0.92), instr, P(p), v, pan) end
    b = b + len
  end
  return b
end

-- rhythm: pattern string over steps of `step` beats, one char per step
--   'x' accent, 'o' normal, '.' rest   → fn(t, vel, stepIndex)
local function rhythm(g, b0, bars, beatsPerBar, step, pat, fn)
  local n = math.floor(bars * beatsPerBar / step + 0.5)
  for k = 0, n - 1 do
    local c = pat:sub(k % #pat + 1, k % #pat + 1)
    if c ~= "." then fn(g(b0 + k * step), c == "x" and 1.0 or 0.7, k) end
  end
end

local CH = {          -- chord shapes (semitones above the root)
  maj = { 0, 4, 7 }, min = { 0, 3, 7 }, maj7 = { 0, 4, 7, 11 }, min7 = { 0, 3, 7, 10 },
  dom7 = { 0, 4, 7, 10 }, add9 = { 0, 4, 7, 14 }, maj9 = { 0, 4, 7, 11, 14 }, dim7 = { 0, 3, 6, 9 },
  sus2 = { 0, 2, 7 },
}
local function chord(root, kind) local r, out = P(root), {}
  for i, iv in ipairs(CH[kind]) do out[i] = r + iv end
  return out
end
local function pad(t, d, root, kind, vel, pan)
  for _, m in ipairs(chord(root, kind)) do note(t, d, "pad", m, vel, pan or 0) end
end

-- The Brainfuck output, as music: every character of "Hello, World!" becomes
-- a note of the C major pentatonic, octave chosen by its ASCII block.
local PENT = { 0, 2, 4, 7, 9 }
local function ascii_pitch(ch)
  local c = ch:byte()
  return 12 * (3 + c // 32) + PENT[c % 5 + 1]
end
local HELLO_NOTES = {}
for ch in HELLO:gmatch(".") do HELLO_NOTES[#HELLO_NOTES + 1] = ascii_pitch(ch) end

-- ======================================================== s1 · terminal ===
-- the program prints "Hello, World!" and the terminal chirps it, char by char
do
  local t = beat("s1_boot.bf_out") + 0.05
  for k, m in ipairs(HELLO_NOTES) do note(t + (k - 1) * 0.07, 0.06, "chip", m, 0.32, 0.1) end
end

-- ========================================================= s2 · birth ===
do
  local S = SEC.intro
  local g = grid(S.t0, S.bpm)
  local b = function(n) return beat("s2_birth." .. n) end
  -- wonder: Cmaj9 swelling from the CRT dot, Fmaj7 once he lands
  pad(b("dot"), b("land") - b("dot") + 0.4, "C3", "maj9", 0.30)
  note(b("dot"), b("land") - b("dot"), "pad", P("C2"), 0.22)
  pad(b("land"), b("wave") - b("land") + 0.2, "F3", "maj7", 0.26)
  note(b("land"), b("wave") - b("land"), "pad", P("F2"), 0.2)
  -- code glyphs swirling in: a rising glockenspiel cascade (pentatonic 16ths)
  local up = { "C5", "D5", "E5", "G5", "A5", "C6", "D6", "E6", "G6", "A6", "C7" }
  local tt = b("glyphs_in")
  for k = 0, 21 do
    local p = up[k % #up + 1]
    note(tt + k * (b("head_draw") - tt) / 22, 0.25, "glock", P(p) - (k < 11 and 12 or 0), 0.18 + 0.02 * k, (k % 2 == 0) and -0.3 or 0.3)
  end
  note(b("head_fill"), 0.6, "glock", P("C7"), 0.55, 0.0)
  note(b("land"), 0.4, "klong", P("C2"), 0.6, 0.0)
  note(b("eyes_open"), 0.5, "glock", P("G6"), 0.4, -0.1)
  note(b("blink"), 0.25, "glock", P("E7"), 0.25, 0.1)
  note(b("look_l"), 0.3, "pizz", P("E4"), 0.45, -0.5)
  note(b("look_r"), 0.3, "pizz", P("G4"), 0.45, 0.5)
  note(b("look_cam"), 0.4, "pizz", P("C5"), 0.5, 0.0)
  -- "Hello, World!": a bright C major lift under the greeting
  pad(b("wave"), 2.0, "C4", "add9", 0.24)
  note(b("wave"), 2.0, "pad", P("C3"), 0.22)
  melody(grid(b("wave") + 0.9, 150), 0, "glock", { { "G5", 0.5 }, { "C6", 0.5 }, { "E6", 1.5 } }, 0.38, 0.2)
  -- "...wait, where is the world?" — a question with no answer
  pad(b("look_around"), 2.2, "A3", "min7", 0.24)
  note(b("look_around"), 2.2, "pad", P("A2"), 0.2)
  melody(grid(b("look_around") + 0.1, 150), 0, "pizz",
    { { "A4", 1 }, { "C5", 1 }, { "E5", 1 }, { false, 1 }, { "D5", 1.6 } }, 0.42, -0.2)
  -- the shrug: ba-dum
  note(b("shrug") + 0.05, 0.25, "pizz", P("G3"), 0.6, -0.2)
  note(b("shrug") + 0.35, 0.4, "pizz", P("C3"), 0.7, -0.2)
  pad(b("shrug"), 1.0, "G3", "sus2", 0.18)
  -- title card fanfare: the first phin pluck of the film
  local ti = b("title_in")
  local arp = { "G4", "C5", "E5", "G5", "C6" }
  for k, p in ipairs(arp) do note(ti - 0.32 + (k - 1) * 0.08, 0.5, "chip", P(p), 0.35, 0.1) end
  pad(ti, 1.9, "C4", "maj9", 0.3)
  note(ti, 1.9, "pad", P("C3"), 0.26)
  note(ti, 1.6, "phin", P("C5"), 0.75, 0.2)
  note(ti + 0.02, 1.6, "phin", P("G4"), 0.5, 0.2)
  note(ti, 1.2, "glock", P("C6"), 0.45, -0.2)
  note(ti, 1.0, "crash", P("C4"), 0.35, 0.3)
  note(ti, 0.6, "klong", P("C2"), 0.7, 0.0)
end

-- ===================================================== s3 · build the world ===
-- 120 BPM, one bar = 2 s; every finger snap lands on a downbeat and adds a layer
do
  local S = SEC.build
  local g = grid(S.t0, S.bpm)
  local stopAt = beat("s3_build.rustle")             -- something moves in the tree…
  local prog = { { "C", "maj" }, { "A", "min" }, { "F", "maj" }, { "G", "maj" } }
  local snapBar = function(n) return math.floor((beat("s3_build." .. n) - S.t0) / (4 * g.spb) + 0.5) end
  local B1, B2, B3, B4 = snapBar("snap1"), snapBar("snap2"), snapBar("snap3"), snapBar("snap4")
  local bars = math.floor((S.t1 - S.t0) / (4 * g.spb) + 0.5)
  local function ok(t, d) return t + d <= stopAt + 0.02 end
  for bar = 0, bars - 1 do
    local c = prog[bar % 4 + 1]
    local root = P(c[1] .. "2")
    local b0 = bar * 4
    local tones = chord(c[1] .. "4", c[2])
    -- triangle bass, bouncy octaves
    local bass = { { 0, 0, 0.9 }, { 1.5, 12, 0.35 }, { 2, 7, 0.75 }, { 3.5, 12, 0.35 } }
    for _, n in ipairs(bass) do
      local t, d = g(b0 + n[1]), n[3] * g.spb
      if ok(t, d) then note(t, d, "tri", root + n[2], 0.55, 0) end
    end
    -- hats from the start (quiet), off-beats lifted
    rhythm(g, b0, 1, 4, 0.5, "ox", function(t, v) if ok(t, 0.05) then note(t, 0.05, "hat", 90, 0.16 * v + 0.06, 0.3) end end)
    -- snap1: the sky — pad chords
    if bar >= B1 and ok(g(b0), 3.8 * g.spb) then
      for _, m in ipairs(tones) do note(g(b0), 3.8 * g.spb, "pad", m, 0.2, 0) end
    end
    -- snap2: the hills — kick and clap
    if bar >= B2 then
      rhythm(g, b0, 1, 4, 1, "xoxo", function(t, v, k)
        if ok(t, 0.3) then
          if k % 2 == 0 then note(t, 0.3, "kick", 36, 0.75, 0) else note(t, 0.2, "snare", 38, 0.45, -0.05) end
        end
      end)
    end
    -- snap3: the tree — a pong lang (Isan log xylophone) ostinato on chord tones
    if bar >= B3 then
      local arp = { { 1, 0 }, { 3, 0 }, { 1, 12 }, { 2, 12 }, { 1, 12 }, { 3, 0 }, { 2, 0 }, { 3, 0 } }
      for k = 0, 7 do
        local t = g(b0 + k * 0.5)
        local a = arp[k + 1]
        if ok(t, 0.3) then note(t, 0.3, "pong", tones[a[1]] + a[2], k % 2 == 0 and 0.5 or 0.36, -0.3) end
      end
    end
  end
  -- snap4: the flowers — the Brainfuck "Hello, World!" theme on chiptune
  local b0 = B4 * 4
  local rhythmBeats = { 0.5, 0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1.5 }
  local b = b0
  for k, m in ipairs(HELLO_NOTES) do
    local t, d = g(b), rhythmBeats[k] * g.spb * 0.9
    if ok(t, d) then note(t, d, "chip", m, 0.36, 0.12) end
    b = b + rhythmBeats[k]
  end
  MUTE[#MUTE + 1] = { stopAt, S.t1 }
end

-- ========================================================= s4 · the bug ===
-- 100 BPM, pizzicato tiptoes in A minor; a stinger when he sees the damage
do
  local S = SEC.sneak
  local g = grid(S.t0, S.bpm)
  local b = function(n) return beat("s4_bug." .. n) end
  local stop = b("bite_branch") + 0.25
  local walk = { "A2", "C3", "E3", "G#2", "A2", "C3", "E3", "D3", "F2", "A2", "C3", "B2", "E2", "G#2", "B2", "E3" }
  local k = 0
  while true do
    local t = g(k)
    if t + 0.2 > stop then break end
    note(t, 0.2, "pizz", P(walk[k % #walk + 1]), 0.62, -0.15)
    if k % 2 == 1 then note(g(k + 0.5), 0.12, "pizz", P(k % 4 == 1 and "E5" or "A4"), 0.3, 0.35) end
    k = k + 1
  end
  -- the bug's theme: a glitchy chromatic wiggle on chiptune
  local wiggle = { { "E5", 0.25 }, { "F5", 0.25 }, { "E5", 0.25 }, { "D#5", 0.25 }, { "E5", 0.5 }, { false, 0.5 },
                   { "B4", 0.25 }, { "C5", 0.25 }, { "B4", 0.25 }, { "A#4", 0.25 }, { "B4", 0.5 } }
  melody(g, 0, "chip", wiggle, 0.26, 0.5, 0.6)
  melody(g, 8, "chip", wiggle, 0.26, 0.5, 0.6)
  -- the bonk: silence. then he looks up — and sees it.
  local s = b("shock")
  MUTE[#MUTE + 1] = { stop, s - 0.01 }
  for _, m in ipairs(chord("B3", "dim7")) do note(s, 0.9, "chip", m, 0.3, 0) end
  pad(s, 1.6, "B2", "dim7", 0.3)
  note(s, 0.8, "klong", P("A1"), 0.9, 0)
  note(s, 1.2, "crash", P("C4"), 0.4, 0.2)
  -- "*giggle*": the bug's taunt
  melody(grid(b("blep") + 0.05, 220), 0, "chip", { { "G5", 1 }, { "E5", 1 }, { "A5", 1 }, { "G5", 1 }, { "E5", 2 } }, 0.3, 0.4, 0.8)
  -- "Stop right there!": tension rises into the chase
  local p0 = b("point") + 0.85
  local chrom = { "A2", "A#2", "B2", "C3", "C#3", "D3", "D#3", "E3" }
  local stepT = (SEC.chase.t0 - p0) / #chrom
  for i, p in ipairs(chrom) do
    note(p0 + (i - 1) * stepT, stepT * 0.9, "tri", P(p), 0.5 + i * 0.03, 0)
    note(p0 + (i - 1) * stepT, stepT * 0.9, "pizz", P(p) + 12, 0.35, 0.3)
  end
  pad(b("point"), SEC.chase.t0 - b("point"), "A2", "min", 0.18)
end

-- ========================================================== s5 · chase ===
-- 144 BPM gallop; brakes for the skid; silence for the faceplant
do
  local S = SEC.chase
  local g = grid(S.t0, S.bpm)
  local b = function(n) return beat("s5_chase." .. n) end
  local brake0, brake1 = b("skid"), b("back")
  local cut = b("faceplant") - 0.02
  local function live(t, d) return (t + d <= brake0 or t >= brake1 - 0.01) and t + d <= cut end
  local prog = { "A", "G", "F", "E" }
  local nb = math.floor((cut - S.t0) / g.spb) + 1
  for k = 0, nb - 1 do
    local bar = k // 4
    local rootName = prog[bar % 4 + 1]
    local root = P(rootName .. "2")
    local t = g(k)
    if live(t, 0.25) then note(t, 0.25, "kick", 36, 0.8, 0) end
    if k % 2 == 1 and live(t, 0.2) then note(t, 0.2, "snare", 38, 0.55, -0.05) end
    for h = 0, 1 do
      local th = g(k + h * 0.5)
      if live(th, 0.04) then note(th, 0.04, "hat", 90, h == 1 and 0.28 or 0.18, 0.3) end
    end
    -- galloping bass: root root octave root
    local gal = { { 0, 0 }, { 0.5, 0 }, { 0.75, 12 } }
    for _, n in ipairs(gal) do
      local tb = g(k + n[1])
      if live(tb, 0.18) then note(tb, 0.18, "tri", root + n[2], 0.6, 0) end
    end
    -- frantic chip arpeggio in 16ths (A minor; G, F, E major)
    local third = rootName == "A" and 3 or 4
    local run = { 0, third, 7, 12, 12 + third, 12, 7, third }
    for s = 0, 3 do
      local ts = g(k + s * 0.25)
      local iv = run[(k % 2) * 4 + s + 1]
      if live(ts, 0.09) then note(ts, 0.09, "chip", root + 24 + iv, 0.22, 0.15) end
    end
  end
  -- the skid: a sliding stab, then the turn
  for _, m in ipairs(chord("E4", "dom7")) do note(b("turn"), 0.25, "chip", m, 0.28, 0) end
  -- jump: up; dive: down; faceplant: nothing at all
  local j0, j1 = b("jump"), b("dive")
  for i = 0, 9 do note(j0 + i * (j1 - j0) / 10, (j1 - j0) / 10, "chip", P("A4") + i * 2, 0.2, -0.3) end
  for i = 0, 5 do note(j1 + i * (cut - j1) / 6, (cut - j1) / 6, "chip", P("A6") - i * 4, 0.22, -0.4) end
  -- dizzy: the deflated "wah, wah, wah, waaah"
  local w0 = b("dizzy") + 0.9
  local wah = { "E4", "D#4", "D4", "C#4" }
  for i, p in ipairs(wah) do note(w0 + (i - 1) * 0.42, i == 4 and 1.1 or 0.36, "wah", P(p), 0.38, -0.2) end
  MUTE[#MUTE + 1] = { cut, w0 - 0.01 }
end

-- =========================================================== s6 · idea ===
do
  local S = SEC.idea
  local b = function(n) return beat("s6_idea." .. n) end
  -- pondering: a soft walking line under the ticking clock
  local th = grid(b("think") + 0.1, 120)
  melody(th, 0, "pizz", { { "D3", 1 }, { "F3", 1 }, { "A3", 1 }, { "C4", 1 }, { "B3", 1 } }, 0.34, -0.1, 0.5)
  pad(b("think"), 2.0, "D3", "min7", 0.14)
  pad(b("think") + 2.0, b("bulb") - b("think") - 2.0, "G2", "dom7", 0.14)
  -- the light bulb!
  local u = b("bulb") + 0.05
  for k, p in ipairs({ "C6", "E6", "G6", "C7" }) do note(u + (k - 1) * 0.06, 0.8, "glock", P(p), 0.45, 0.2) end
  -- the plan: a clever little groove from the moment he stands
  local g = grid(b("stand"), 120)
  local stopG = b("clamp")
  local prog = { { "C", "maj" }, { "F", "maj" }, { "G", "maj" }, { "C", "maj" } }
  for bar = 0, 3 do
    local c = prog[bar + 1]
    local root = P(c[1] .. "2")
    for k = 0, 7 do
      local t = g(bar * 4 + k * 0.5)
      if t + 0.2 < stopG then
        if k % 2 == 0 then note(t, 0.35, "tri", root + (k == 4 and 7 or 0), 0.55, 0) end
        note(t, 0.05, "hat", 90, k % 2 == 1 and 0.25 or 0.14, 0.3)
        if k == 0 or k == 4 then note(t, 0.25, "kick", 36, 0.6, 0) end
        if k == 2 or k == 6 then note(t, 0.2, "snare", 38, 0.4, 0) end
        local ch = chord(c[1] .. "4", c[2])
        note(t, 0.22, "pong", ch[(k % 3) + 1] + (k >= 4 and 12 or 0), 0.34, -0.3)
      end
    end
  end
  -- throw: the braces fly (a rising run)…
  local r = { "C5", "D5", "E5", "G5", "A5", "C6", "D6", "E6", "G6" }
  local t0, t1 = b("throw"), stopG
  for k, p in ipairs(r) do note(t0 + (k - 1) * (t1 - t0) / #r, (t1 - t0) / #r, "chip", P(p), 0.3, 0.3) end
  -- …and clamp shut
  pad(stopG, 1.2, "C3", "maj", 0.3)
  for _, m in ipairs(chord("C4", "maj")) do note(stopG, 0.5, "chip", m, 0.3, 0) end
  note(stopG, 0.4, "kick", 36, 0.9, 0)
  note(stopG, 1.4, "crash", P("C4"), 0.5, 0.35)
  note(stopG, 0.9, "ching", P("C6"), 0.5, 0.35)
  -- "Gotcha!" → ta-da
  local f = beat("s6_idea.gotcha") + 0.75
  melody(grid(f, 180), 0, "chip", { { "G4", 1 }, { "C5", 1 }, { "E5", 1 } }, 0.34, 0.1, 0.9)
  local fe = f + 3 * 60 / 180
  for _, m in ipairs(chord("C5", "maj")) do note(fe, 0.7, "chip", m, 0.28, 0.1) end
  note(fe, 0.7, "glock", P("C6"), 0.4, -0.2)
  pad(fe, 1.0, "C3", "maj", 0.22)
  note(fe, 0.3, "klong", P("C2"), 0.6, 0)
end

-- ===================================================== s7 · the decision ===
-- 72 BPM, tender: the caged bug, "delete bug;", a change of heart
do
  local S = SEC.heart
  local b = function(n) return beat("s7_heart." .. n) end
  local g = grid(S.t0, S.bpm)
  pad(b("cage"), b("panel6") - b("cage"), "A2", "min", 0.24)
  note(b("cage"), b("panel6") - b("cage"), "pad", P("A1"), 0.18)
  -- a lonely phin line for the caged bug
  melody(grid(b("cage") + 0.7, 72), 0, "phin",
    { { "A4", 1 }, { "C5", 0.5 }, { "D5", 0.5 }, { "E5", 1 }, { "D5", 0.5 }, { "C5", 0.5 }, { "A4", 1.5 } }, 0.45, 0.2)
  -- "delete bug;" — the cold minor, then the unresolved dominant
  pad(b("panel6"), b("hesitate") - b("panel6"), "D3", "min", 0.22)
  note(b("panel6"), b("hesitate") - b("panel6"), "pad", P("D2"), 0.2)
  pad(b("hesitate"), b("soften") - b("hesitate"), "E2", "dom7", 0.22)
  note(b("hesitate") + 0.3, 1.2, "glock", P("B5"), 0.18, 0.2)
  -- he softens: warm F major 7
  pad(b("soften"), b("transform") - b("soften"), "F2", "maj7", 0.24)
  note(b("soften") + 0.2, 0.9, "glock", P("E6"), 0.22, -0.1)
  note(b("soften") + 0.6, 1.2, "glock", P("C6"), 0.2, 0.1)
  -- retype: hope climbs
  local h = { "C5", "D5", "E5", "G5", "A5" }
  local r0, r1 = b("retype"), b("transform")
  for k, p in ipairs(h) do note(r0 + (k - 1) * (r1 - r0) / #h, 0.5, "glock", P(p), 0.25 + 0.04 * k, 0.15) end
  -- bug.isFeature = true → the transformation swell
  local tr = b("transform")
  for k = 0, 15 do
    local p = P("C5") + PENT[k % 5 + 1] + 12 * (k // 5)
    note(tr + k * 0.04, 0.6, "glock", p, 0.22 + 0.015 * k, (k % 2 == 0) and -0.3 or 0.3)
  end
  pad(tr, b("heal") - tr + 0.1, "C3", "add9", 0.3)
  note(tr, b("heal") - tr, "pad", P("C2"), 0.25)
  note(tr, 1.6, "crash", P("C4"), 0.3, 0)
  -- the healing wave: F major, then home to C for the line
  pad(b("heal"), b("feature") - b("heal") + 0.1, "F3", "maj9", 0.28)
  note(b("heal"), b("feature") - b("heal"), "pad", P("F2"), 0.24)
  local fe = b("feature")
  pad(fe, 1.3, "C3", "maj", 0.24); note(fe, 1.3, "pad", P("C2"), 0.2)
  pad(fe + 1.3, 1.0, "G2", "maj", 0.2); note(fe + 1.3, 1.0, "pad", P("B1"), 0.18)
  pad(fe + 2.3, S.t1 - fe - 2.3 + 0.4, "A2", "min7", 0.22)
  melody(grid(fe + 0.1, 72), 0, "phin", { { "E5", 0.5 }, { "D5", 0.5 }, { "C5", 1 }, { "D5", 0.5 }, { "E5", 0.5 }, { "G5", 1.5 } }, 0.32, 0.25)
end

-- ======================================================= s8 · the finale ===
-- 100 BPM, night: khaen drone, phin "lai yai", pong lang, ching and klong
do
  local S = SEC.finale
  local g = grid(S.t0, S.bpm)
  local b = function(n) return beat("s8_finale." .. n) end
  local endT = SEC.credits.t0
  -- khaen: the A–E drone breathes all night, a third reed moves per bar
  note(b("night"), endT - b("night"), "khaen", P("A3"), 0.32, -0.15)
  note(b("night"), endT - b("night"), "khaen", P("E4"), 0.26, -0.15)
  local third = { "A4", "G4", "C5", "A4", "D5", "C5" }
  for bar = 0, 5 do
    local t = g(bar * 4)
    if t < endT then note(t, math.min(4 * g.spb, endT - t), "khaen", P(third[bar + 1]), 0.18, -0.15) end
  end
  -- summon: the phin materialises
  local su = b("summon")
  for k, p in ipairs({ "A5", "C6", "E6", "A6" }) do note(su + 0.05 + (k - 1) * 0.07, 0.6, "glock", P(p), 0.3, 0.2) end
  -- the groove from the first pluck to the iris
  local play, rise, irisT = b("play"), b("rise"), b("iris")
  local gp = grid(play, S.bpm)
  local nBeats = math.floor((irisT - play) / gp.spb + 0.5)
  for k = 0, nBeats - 1 do
    local t = gp(k)
    -- ching on the off-beats, chap (closed) on 2 and 4
    note(gp(k + 0.5), 0.6, "ching", P("C6"), 0.32, 0.35)
    if k % 2 == 1 then note(t, 0.1, "chap", P("C6"), 0.4, 0.35) end
    -- klong: boom . . boom | boom . . .
    if k % 4 == 0 then note(t, 0.4, "klong", P("A1"), 0.7, 0) end
    if k % 4 == 1 then note(gp(k + 0.5), 0.4, "klong", P("A1"), 0.5, 0) end
    if k % 4 == 2 then note(t, 0.4, "klong", P("E2"), 0.55, 0) end
    -- pong lang: a rolling lai yai ostinato
    local po = { "A4", "C5", "D5", "E5", "G5", "E5", "D5", "C5" }
    for h = 0, 1 do note(gp(k + h * 0.5), 0.25, "pong", P(po[(k * 2 + h) % 8 + 1]), h == 0 and 0.34 or 0.24, -0.35) end
  end
  -- phin melody (also drives the fireflies' glow, via the C particle baker)
  local lai = {                                   -- 6 beats to the heart, 5 beats in it
    { "A4", 0.5 }, { "C5", 0.25 }, { "D5", 0.25 }, { "E5", 0.5 }, { "D5", 0.25 }, { "C5", 0.25 }, { "A4", 1.0 },
    { "E5", 0.25 }, { "G5", 0.25 }, { "A5", 0.25 }, { "G5", 0.25 }, { "E5", 0.25 }, { "D5", 0.25 }, { "C5", 0.25 }, { "D5", 0.25 },
    { "E5", 1.0 },
    -- the heart
    { "A5", 0.5 }, { "C6", 0.5 }, { "A5", 0.25 }, { "G5", 0.25 }, { "E5", 0.5 },
    { "D5", 0.25 }, { "E5", 0.25 }, { "G5", 0.25 }, { "A5", 0.25 }, { "E5", 0.5 }, { "D5", 0.25 }, { "C5", 0.25 },
    { "A4", 1.0 },
  }
  local endB = melody(gp, 0, "phin", lai, 0.62, 0.2, 0.98)
  -- the phin's drone string under the melody
  for k = 0, math.floor(endB) - 1 do
    if gp(k) < rise then note(gp(k), 0.5, "phin", P("A3"), 0.24, 0.2) end
  end
  -- the heart in the sky: glockenspiel sparkles
  local hb = b("heart")
  for k, p in ipairs({ "E6", "A6", "C7", "E7" }) do note(hb + (k - 1) * 0.12, 1.0, "glock", P(p), 0.22, (k % 2 == 0) and 0.4 or -0.4) end
  -- stand, pose, wink, iris: the button
  local po = b("pose")
  for _, m in ipairs({ P("A3"), P("E4"), P("A4"), P("E5") }) do note(po, irisT - po + 1.2, "khaen", m, 0.22, -0.15) end
  note(po, 0.5, "klong", P("A1"), 0.9, 0)
  note(po, 1.4, "crash", P("C4"), 0.35, 0.3)
  note(po, 1.0, "ching", P("C6"), 0.5, 0.35)
  note(b("wink"), 0.5, "glock", P("E7"), 0.32, 0.3)
  note(irisT, 1.4, "phin", P("A4"), 0.6, 0.2)
  note(irisT, 1.4, "phin", P("E5"), 0.45, 0.2)
  note(irisT, 1.4, "glock", P("A6"), 0.3, -0.2)
end

-- ===================================================== s9 · the end card ===
do
  local S = SEC.credits
  local b = function(n) return beat("s9_end." .. n) end
  -- "จบ": ta-da
  local te = b("the_end")
  for k, p in ipairs({ "C5", "E5", "G5", "C6" }) do note(te + (k - 1) * 0.07, 0.9, "chip", P(p), 0.32, 0.1) end
  pad(te, 2.0, "C3", "maj9", 0.26); note(te, 2.0, "pad", P("C2"), 0.22)
  note(te, 1.2, "glock", P("C7"), 0.35, -0.2)
  note(te, 0.4, "klong", P("C2"), 0.7, 0)
  -- the credits groove: Isan meets chiptune, playing "Hello, World!" home
  local roll, exitT = b("roll"), b("exit")
  local g = grid(roll, S.bpm)
  local finalT = exitT - 0.8
  local nb = math.floor((finalT - roll) / g.spb)
  local prog = { { "A", "min" }, { "F", "maj" }, { "C", "maj" }, { "G", "maj" } }
  for k = 0, nb - 1 do
    local t = g(k)
    local c = prog[(k // 4) % 4 + 1]
    local root = P(c[1] .. "2")
    if k % 2 == 0 then note(t, 0.3, "kick", 36, 0.6, 0) else note(t, 0.2, "snare", 38, 0.34, 0) end
    note(g(k + 0.5), 0.5, "ching", P("C6"), 0.24, 0.35)
    note(t, 0.5, "tri", root + ((k % 2 == 1) and 7 or 0), 0.5, 0)
    local ch = chord(c[1] .. "4", c[2])
    for h = 0, 1 do note(g(k + h * 0.5), 0.22, "pong", ch[(k * 2 + h) % 3 + 1] + (h == 1 and 12 or 0), 0.26, -0.35) end
    if k % 4 == 0 then
      for _, m in ipairs(ch) do note(t, 4 * g.spb * 0.95, "khaen", m - 12, 0.12, -0.15) end
    end
  end
  -- lead: the Hello theme on chip, the phin answers in lai yai
  local rb = { 0.5, 0.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1.5 }
  local bb = 0
  for k, m in ipairs(HELLO_NOTES) do
    note(g(bb), rb[k] * g.spb * 0.9, "chip", m, 0.3, 0.12)
    bb = bb + rb[k]
  end
  melody(g, 8, "phin", { { "E5", 0.5 }, { "G5", 0.5 }, { "A5", 0.5 }, { "G5", 0.5 }, { "E5", 0.5 }, { "D5", 0.5 }, { "C5", 1 },
                         { "D5", 0.5 }, { "E5", 0.5 }, { "G5", 0.5 }, { "E5", 0.5 }, { "D5", 1 }, { "C5", 1 } }, 0.5, 0.25)
  local tail = 16
  if g(tail) < finalT then
    bb = tail
    for k, m in ipairs(HELLO_NOTES) do
      if g(bb) < finalT - 0.1 then note(g(bb), rb[k] * g.spb * 0.9, "chip", m + 12, 0.24, 0.12) end
      bb = bb + rb[k]
    end
  end
  -- the final chord, then silence for "$ exit"
  pad(finalT, 1.0, "C3", "maj9", 0.3); note(finalT, 1.0, "pad", P("C2"), 0.26)
  for _, m in ipairs(chord("C5", "maj")) do note(finalT, 0.7, "phin", m, 0.45, 0.2) end
  note(finalT, 0.8, "glock", P("C7"), 0.35, -0.2)
  note(finalT, 0.5, "klong", P("C2"), 0.8, 0)
  note(finalT, 1.0, "crash", P("C4"), 0.3, 0.3)
end

-- --------------------------------------------------------------- output --
-- nothing rings into a silence (the rustle in the tree, the bonk, the faceplant)
for _, n in ipairs(notes) do
  for _, w in ipairs(MUTE) do
    if n.t >= w[1] and n.t < w[2] then n.d = 0
    elseif n.t < w[1] and n.t + n.d > w[1] then n.d = w[1] - n.t; n.cut = true end
  end
end
table.sort(notes, function(a, b) if a.t ~= b.t then return a.t < b.t end return a.i < b.i end)
OUT:write("# t dur instrument midi velocity pan cut   (generated by score.lua)\n")
local count, perInstr = 0, {}
for _, n in ipairs(notes) do
  if n.d > 0.005 then
    OUT:write(string.format("%.4f %.4f %s %d %.3f %.2f %d\n", n.t, n.d, n.i, n.m, n.v, n.p, n.cut and 1 or 0))
    count = count + 1
    perInstr[n.i] = (perInstr[n.i] or 0) + 1
  end
end
OUT:close()
local names = {}
for k in pairs(perInstr) do names[#names + 1] = k end
table.sort(names)
local parts = {}
for _, k in ipairs(names) do parts[#parts + 1] = k .. " " .. perInstr[k] end
io.stderr:write(string.format("[lua] score: %d notes · %s\n", count, table.concat(parts, ", ")))
