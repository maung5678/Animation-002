// =============================================================================
//  data.js · JavaScript — loads what the other languages produced:
//    timeline.json (SQL → Python)       palettes.json (Haskell)
//    springs.json  (Fortran)            tree.json     (Scheme → C++)
//    particles.*   (C + Assembly)       dialogue_timing.json (Java)
//    bootlog.json  (AWK)                loc.json (Perl)   report.txt (COBOL)
//    notes.txt     (Lua → for strumming and firefly sync)
// =============================================================================
import { hexToRgb, lerp, mixRgb, setSprings, clamp } from "./math.js";

export const D = {};

export async function loadAll(base = "data/") {
  const json = (f) => fetch(base + f).then((r) => { if (!r.ok) throw new Error(f + " " + r.status); return r.json(); });
  const text = (f) => fetch(base + f).then((r) => (r.ok ? r.text() : ""));
  const [tl, pal, spr, tree, pmeta, dlg, boot, loc, report, notes, bin] = await Promise.all([
    json("timeline.json"), json("palettes.json"), json("springs.json"), json("tree.json"),
    json("particles.json"), json("dialogue_timing.json"), json("bootlog.json"), json("loc.json"),
    text("report.txt"), text("notes.txt"), text("particles.b64.txt"),
  ]);
  Object.assign(D, { tl, pal, spr, tree, pmeta, dlg, boot, loc, report });
  // C bakes little-endian float32 frames; the page gets them as base64 text, servable by any host
  const raw = atob(bin.trim()), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  D.pbin = new Float32Array(bytes.buffer);
  setSprings(spr);
  D.notes = notes.split("\n").map((l) => l.trim().split(/\s+/)).filter((a) => a.length >= 6 && a[0][0] !== "#")
    .map(([t, d, instr, midi, vel]) => ({ t: +t, d: +d, instr, midi: +midi, vel: +vel }));
  D.phin = D.notes.filter((n) => n.instr === "phin");
  // palettes → rgb arrays
  const conv = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.map(hexToRgb)]));
  D.moods = Object.fromEntries(Object.entries(pal.moods).map(([k, v]) => [k, conv(v)]));
  D.ramps = Object.fromEntries(Object.entries(pal.ramps).map(([k, v]) => [k, v.map(conv)]));
  D.ground = tl.ground;
  return D;
}

export const beat = (name) => {
  const v = D.tl.beats[name];
  if (v === undefined) throw new Error("unknown beat " + name);
  return v;
};
export const place = (name) => D.tl.places[name];
export const sceneStart = (code) => D.tl.scenes.find((s) => s.code === code).start;

export function groundY(layer, x) {
  const L = D.ground[layer];
  const [ax, ay] = L.anchor;
  let y = ay;
  for (const [a, f, p] of L.terms) y += a * (Math.sin(f * x + p) - Math.sin(f * ax + p));
  return y;
}

/** Particle system playback (baked by C). Returns null outside its lifetime. */
export function particles(name, t) {
  const sys = D.pmeta.systems.find((s) => s.name === name);
  if (!sys) return null;
  const f = (t - sys.t0) * D.pmeta.fps;
  if (f < 0 || f > sys.frames - 1) return null;
  const i0 = Math.floor(f), i1 = Math.min(sys.frames - 1, i0 + 1), u = f - i0;
  const S = D.pmeta.stride, n = sys.count, bin = D.pbin;
  const base0 = sys.offset + i0 * n * S, base1 = sys.offset + i1 * n * S;
  return {
    kind: sys.kind, count: n,
    get(i, out = new Array(6)) {
      for (let k = 0; k < S; k++) {
        const a = bin[base0 + i * S + k], b = bin[base1 + i * S + k];
        out[k] = k === 4 && sys.kind === "fireflies" ? b : a + (b - a) * u;
      }
      return out;
    },
  };
}

/** Mood palette at a mood position: 0 sunset, 1 dusk, 2 night (OKLab ramps from Haskell). */
export function moodAt(pos) {
  pos = clamp(pos, 0, 2);
  const key = pos <= 1 ? "sunset>dusk" : "dusk>night";
  const u = (pos <= 1 ? pos : pos - 1) * 10;
  const ramp = D.ramps[key];
  const i = Math.min(9, Math.floor(u)), f = u - i;
  const a = ramp[i], b = ramp[i + 1], out = {};
  for (const k of Object.keys(a)) out[k] = a[k].map((c, j) => mixRgb(c, b[k][j], f));
  return out;
}

/** Linear blend of two palettes (same keys). */
export function blendPal(a, b, t) {
  const out = {};
  for (const k of Object.keys(a)) out[k] = a[k].map((c, j) => mixRgb(c, (b[k] || a[k])[j] || c, t));
  return out;
}

export const lerpPt = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
