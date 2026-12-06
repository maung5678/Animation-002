// =============================================================================
//  math.js · JavaScript — timing, easing, noise, springs and keyframe tracks.
//  Every function of the film is a pure function of time t, so any frame can
//  be rendered alone (parallel render farm) and the live player can scrub.
// =============================================================================

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, x) => clamp((x - a) / (b - a));
export const smooth = (a, b, x) => { const t = invLerp(a, b, x); return t * t * (3 - 2 * t); };
export const smoother = (a, b, x) => { const t = invLerp(a, b, x); return t * t * t * (t * (t * 6 - 15) + 10); };
export const pulse = (a, b, c, d, x) => smooth(a, b, x) * (1 - smooth(c, d, x));
export const TAU = Math.PI * 2;

export const E = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  outSine: (t) => Math.sin((t * Math.PI) / 2),
  inSine: (t) => 1 - Math.cos((t * Math.PI) / 2),
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  inBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return c3 * t * t * t - c1 * t * t; },
  inOutBack: (t) => {
    const c2 = 1.70158 * 1.525;
    return t < 0.5 ? (Math.pow(2 * t, 2) * ((c2 + 1) * 2 * t - c2)) / 2
                   : (Math.pow(2 * t - 2, 2) * ((c2 + 1) * (t * 2 - 2) + c2) + 2) / 2;
  },
  outExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inExpo: (t) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  outBounce: (t) => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};

/** tween: value of a → b between t0 and t1. */
export function tw(t, t0, t1, a, b, ease = E.inOutCubic) {
  if (t <= t0) return a;
  if (t >= t1) return b;
  return lerp(a, b, ease((t - t0) / (t1 - t0)));
}

// ------------------------------------------------------------------ noise --
export function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
export function hash2(x, y) { return hash(x * 157.31 + y * 113.97); }
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return lerp(hash(i + seed * 17.13), hash(i + 1 + seed * 17.13), u) * 2 - 1;
}
/** smooth wander in [-1, 1] */
export function wander(t, seed = 0, speed = 1) {
  return (noise1(t * speed, seed) * 0.6 + noise1(t * speed * 2.3, seed + 3) * 0.3 + noise1(t * speed * 5.1, seed + 7) * 0.1);
}

// ---------------------------------------------------------------- springs --
// Curves come from src/fortran/springs.f90 (RK4). Step curves go 0 → 1 with
// overshoot; impulse curves (jiggle, antenna) go 0 → kick → 0.
let SPR = null;
export function setSprings(s) { SPR = s; }
export function spring(name, dt) {
  if (dt <= 0 || !SPR) return 0;
  const c = SPR.curves[name];
  const x = dt * SPR.rate;
  if (x >= c.length - 1) return c[c.length - 1];
  const i = Math.floor(x);
  return lerp(c[i], c[i + 1], x - i);
}
/** spring from a to b triggered at t0 */
export function springTo(t, t0, a, b, name = "bouncy") {
  if (t <= t0) return a;
  return a + (b - a) * spring(name, t - t0);
}

// --------------------------------------------------------- keyframe tracks --
function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }

/** Deep-merge b into a (b wins), returns a new object. */
export function merge(a, b) {
  if (!isObj(a) || !isObj(b)) return b === undefined ? a : clone(b);
  const out = { ...a };
  for (const k of Object.keys(b)) out[k] = isObj(a[k]) && isObj(b[k]) ? merge(a[k], b[k]) : clone(b[k]);
  return out;
}
export function clone(v) {
  if (Array.isArray(v)) return v.map(clone);
  if (isObj(v)) { const o = {}; for (const k of Object.keys(v)) o[k] = clone(v[k]); return o; }
  return v;
}

/** Deep interpolation: numbers lerp, booleans/strings switch halfway. */
export function mix(a, b, t) {
  if (typeof a === "number" && typeof b === "number") return a + (b - a) * t;
  if (Array.isArray(a) && Array.isArray(b)) return a.map((v, i) => mix(v, b[i], t));
  if (isObj(a) && isObj(b)) {
    const o = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(k in b)) o[k] = a[k];
      else if (!(k in a)) o[k] = b[k];
      else o[k] = mix(a[k], b[k], t);
    }
    return o;
  }
  return t < 0.5 ? a : b;
}

/**
 * A keyframe track over partial states.
 * keys: [[time, partialState, ease?], ...] sorted by time.  Each key is merged
 * on top of the previous one, then neighbours are interpolated.
 * Ease of a key applies to the segment *arriving* at that key.  Use
 * ease = "hold" to jump at the key time.
 */
export function track(base, keys) {
  const full = [];
  let cur = clone(base);
  for (const [t, part, ease] of keys) {
    cur = merge(cur, part);
    full.push({ t, s: cur, ease: ease || E.inOutCubic });
  }
  return (t) => {
    if (!full.length) return clone(base);
    if (t <= full[0].t) return clone(full[0].s);
    for (let i = 1; i < full.length; i++) {
      const k = full[i];
      if (t < k.t) {
        const p = full[i - 1];
        if (k.ease === "hold") return clone(p.s);
        const u = (t - p.t) / (k.t - p.t);
        return mix(p.s, k.s, (typeof k.ease === "function" ? k.ease : E.inOutCubic)(u));
      }
    }
    return clone(full[full.length - 1].s);
  };
}

/** Piecewise-linear lookup on [[t, v], ...] with optional easing per segment. */
export function curve(keys, t, ease = E.inOutCubic) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t < keys[i][0]) {
      const [t0, v0] = keys[i - 1], [t1, v1, e] = keys[i];
      return lerp(v0, v1, (e || ease)((t - t0) / (t1 - t0)));
    }
  }
  return keys[keys.length - 1][1];
}

// ---------------------------------------------------------------- colour --
export function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
}
export function rgbToCss(c, a = 1) {
  return `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;
}
export function mixRgb(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
