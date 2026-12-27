// =============================================================================
//  story.js · JavaScript — "เจ้าเก๊ก ตอน บั๊กตัวสุดท้าย": the performance.
//  One acting track shared by all four looks (diorama, paper, pixel, comic), so
//  the contest is about style alone. state(t) answers everything a frame needs:
//  where Kek and the bug are and how they move (walk and run cycles, hops,
//  squash and stretch, blinks, breathing, lip sync from the voice takes), the
//  props, the monitor, the clock, the room light, the camera and the subtitle.
//  The stage is a 1080 × 1920 desk at night: wall above y 1180, the desk top
//  between 1180 (back) and 1340 (front edge), the desk front below.
// =============================================================================
import { defaultPose, defaultBug, EXPR, ARMS, handPos } from "./rig.js";

export const W = 1080, H = 1920;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
export const easeOut = (x) => 1 - (1 - clamp(x)) ** 3;
export const easeIn = (x) => clamp(x) ** 3;
export const back = (x) => { x = clamp(x); const c = 1.7; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
export const at = (u, a, b) => clamp((u - a) / (b - a));
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// keyframes: [[time, value], ...] with smooth steps between
function kf(u, keys, fn = ease) {
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 0; i + 1 < keys.length; i++) {
    const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
    if (u < t1) return lerp(v0, v1, fn((u - t0) / (t1 - t0)));
  }
  return keys[keys.length - 1][1];
}
// a hop from a to b, `h` px high
const hopArc = (k, a, b, h) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) - Math.sin(Math.PI * clamp(k)) * h];

// ------------------------------------------------------------- the stage --
export const STAGE = {
  deskBack: 1180, deskFront: 1340,
  screen: { x: 360, y: 770, w: 560, h: 360 },             // the monitor's glass
  monitor: { x: 640, base: 1236 },
  keyboard: { x0: 380, x1: 910, y: 1290, h: 34 },
  keys: { ctrl: 420, z: 520, del: 870 },
  mug: { x: 190, y: 1300, w: 118, h: 140 },
  clock: { x: 220, y: 430, r: 92 },
  window: { x: 600, y: 270, w: 380, h: 440 },
  ON_KEYS: 1288, FRONT: 1326,
};
const S = STAGE;

let T = null;                                          // the timing file (ep_timing.py)
export async function load(url = "ep_timing.json") {
  const r = await fetch(url, { cache: "no-store" });
  T = await r.json();
  return T;
}
export const timing = () => T;

function beatAt(t) {
  let b = T.beats[0];
  for (const x of T.beats) if (t >= x.start) b = x;
  return b;
}
const mouthOf = (who, t) => { const m = T.mouth[who]; const i = Math.round(t * 30); return m[Math.max(0, Math.min(m.length - 1, i))] || 0; };

// ---------------------------------------------------------- acting bits --
function blink(t, salt) {                               // ~every 3 s, 0.13 s long
  const per = 3.1, k = Math.floor(t / per), off = hash(k + salt) * 1.8;
  const x = t - k * per - off;
  return x > 0 && x < 0.13 ? Math.sin((x / 0.13) * Math.PI) : 0;
}
function expr(p, name) {
  const e = EXPR[name];
  if (e) Object.assign(p, JSON.parse(JSON.stringify({ ...e, spiral: e.spiral || 0 })));
}
function walkCycle(p, phase, amp, run = false) {      // legs, arms and a bounce
  const s = Math.sin(phase), c = Math.cos(phase);
  const stride = run ? 20 : 13, lift = run ? 16 : 9;
  p.legL = { x: -2 + s * stride * amp, y: 62 - Math.max(0, -c) * lift * amp, bend: 1 };
  p.legR = { x: 2 - s * stride * amp, y: 62 - Math.max(0, c) * lift * amp, bend: 1 };
  const sw = run ? 30 : 16;
  p.armL = { x: -8 - s * sw * amp, y: (run ? 28 : 40) + Math.abs(s) * 4, bend: 1 };
  p.armR = { x: 8 + s * sw * amp, y: (run ? 28 : 40) + Math.abs(c) * 4, bend: 1 };
  p.hop -= Math.abs(Math.sin(phase)) * (run ? 10 : 4) * amp;
  p.lean = (run ? 0.18 : 0.05) * amp;
  if (run) { p.handL = "fist"; p.handR = "fist"; }
}
function stomp(p, t, rate = 14) {                     // typing by tap-dancing on giant keys
  const ph = t * rate;
  p.legL = { x: -4, y: 62 - Math.max(0, Math.sin(ph)) * 12, bend: 1 };
  p.legR = { x: 4, y: 62 - Math.max(0, -Math.sin(ph)) * 12, bend: 1 };
  p.armL = { x: -22, y: 18 + Math.sin(ph) * 8, bend: 1 };
  p.armR = { x: 22, y: 18 - Math.sin(ph) * 8, bend: 1 };
  p.hop -= Math.abs(Math.sin(ph)) * 3;
}

function kekBase(t) {
  const p = defaultPose();
  p.scale = 1.5; p.y = S.FRONT; p.shadow = 0.32;
  p.bob = Math.sin(t * 2.3) * 2.2;                    // breathing
  return p;
}
function finishKek(p, t) {
  const b = blink(t, 3);
  if (b) for (const e of [p.eyeL, p.eyeR]) e.open = Math.min(e.open, 1 - b);
  const m = mouthOf("K", t);
  if (m > 0.04) {                                      // lip sync: open with the words, nod a little
    p.mouthOpen = Math.max(p.mouthOpen, Math.min(1, m * 0.9));
    if (p.mouth === "smirk" || p.mouth === "small" || p.mouth === "side" || p.mouth === "flat") p.mouth = m > 0.7 ? "o" : "smile";
    p.headTilt += Math.sin(t * 11) * 0.035 * m;
    p.headY += -m * 2;
  }
  return p;
}
function bugBase(t) {
  const b = defaultBug();
  b.scale = 1.45; b.time = t; b.facing = -1; b.y = S.FRONT;
  b.hop = -Math.abs(Math.sin(t * 3.1)) * 1.5;
  b.blink = blink(t, 9);
  return b;
}
function finishBug(b, t) {
  const m = mouthOf("B", t);
  b.talk = m;
  if (m > 0.04) b.hop -= Math.abs(Math.sin(t * 17)) * 2 * m;
  return b;
}

// ---------------------------------------------------------------- beats --
// each returns { kek, bug, mug, spill, pix, screen, cam, fx, room }
const MUG0 = { x: S.mug.x, y: S.mug.y, rot: 0, up: 0, show: 1 };
const BEATS = {
  hook(u, t) {
    const k = kekBase(t); k.x = 470; k.y = S.ON_KEYS; k.facing = 1;
    expr(k, "think"); k.lookY = -0.9; k.lookX = 0.6; k.headTilt = -0.08;
    stomp(k, t, 13);
    return { kek: k, screen: { mode: "code", err: 1, scroll: u * 0.4 },
      cam: { cx: lerp(560, 540, ease(u / 3.6)), cy: 1050, z: lerp(1.85, 2.15, ease(u / 3.6)) } };
  },
  brag(u, t) {
    const k = kekBase(t); k.x = 470; k.y = S.ON_KEYS;
    const turn = at(u, 0.15, 0.45), back2 = at(u, 3.0, 3.25);
    k.facing = 1; k.headTurn = -0.6 * turn * (1 - back2);
    expr(k, back2 > 0.5 ? "think" : "smug");
    k.lookX = lerp(0.6, -0.1, turn) + back2 * 0.7; k.lookY = back2 > 0.5 ? -0.9 : 0.1;
    if (u < 3.0) {
      if (u > 1.4 && u < 2.3) {                          // crack the knuckles
        const c = Math.sin((u - 1.4) * 22) * 4;
        k.armL = { x: 16, y: -8 + c, bend: 1 }; k.armR = { x: -16, y: -8 - c, bend: 1 }; k.handL = "fist"; k.handR = "fist";
        k.squash = 0.04 * Math.abs(Math.sin(u * 22));
      } else if (u <= 1.4) {
        [k.armL, k.armR] = ARMS.hips(); k.lean = -0.06;
      } else { [k.armL, k.armR] = ARMS.hips(); }
      if (u > 0.3 && u < 1.4) { k.armR = { x: 34, y: -46, bend: 1 }; k.handR = "point"; }   // "ห้านาที"
    } else stomp(k, t, 20);
    return { kek: k, screen: { mode: "code", err: 1, scroll: 1.4 + Math.max(0, u - 3) * 3 },
      cam: { cx: 520, cy: lerp(1080, 1060, ease(u / 4.6)), z: lerp(1.45, 1.55, ease(u / 4.6)) } };
  },
  appear(u, t) {
    const k = kekBase(t); k.x = 470; k.y = S.ON_KEYS; k.facing = 1;
    const shock = u > 1.85;
    expr(k, shock ? "shock" : "curious"); k.lookY = -0.8; k.lookX = 0.4;
    if (u < 1.85) { stomp(k, t, u < 0.3 ? 18 : 3); }
    else {                                               // jumps back, falls on his bottom, then up again
      const j = at(u, 1.85, 2.35);
      k.x = lerp(470, 400, easeOut(j)); k.hop = -Math.sin(Math.PI * j) * 60;
      k.squash = u > 2.35 && u < 2.55 ? 0.18 * Math.sin(at(u, 2.35, 2.55) * Math.PI) : 0;
      [k.armL, k.armR] = ARMS.up(); k.sweat = 1;
      if (u > 2.6) { expr(k, "angry"); k.lookX = 1; k.lookY = 0.3; [k.armL, k.armR] = [{ x: -10, y: 30, bend: 1 }, { x: 22, y: 30, bend: 1 }]; k.handL = k.handR = "fist"; k.sweat = 0; }
    }
    let bug = null;
    const sc = S.screen;
    if (u >= 1.8) {
      const j = at(u, 1.8, 2.4);
      const [x, y] = hopArc(easeOut(j), [sc.x + sc.w * 0.55, sc.y + sc.h * 0.55], [700, S.FRONT], 120);
      bug = bugBase(t); bug.x = x; bug.y = y; bug.hop = 0; bug.rot = (1 - j) * -2.4;
      bug.facing = -1; bug.scale = lerp(2.6, 1.45, easeOut(j));
      if (u > 2.4) { bug.squash = u < 2.6 ? 0.25 * Math.sin(at(u, 2.4, 2.6) * Math.PI) : 0; bug.rot = 0; }
      if (u > 2.75) { bug.tongue = 1; bug.lid = 0.45; bug.mood = "mischief"; bug.hop = -Math.abs(Math.sin(t * 7)) * 8; }
    }
    return { kek: k, bug,
      screen: { mode: u < 0.3 ? "code" : u < 0.8 ? "glitch" : u < 1.8 ? "bugface" : "code", err: 1, k: at(u, 0.8, 1.8), scroll: 4 },
      cam: u < 1.8 ? { cx: 620, cy: 1010, z: lerp(1.18, 1.3, ease(u / 1.8)) } : { cx: 590, cy: 1110, z: 1.42 },
      shake: u > 2.4 && u < 2.75 ? (2.75 - u) * 40 : 0 };
  },
  chase(u, t) {
    const k = kekBase(t); k.facing = 1;
    const bug = bugBase(t);
    let mug = { ...MUG0 }, spill = 0, fx = [];
    // Kek: run right (0.2–1.0), miss, run left (1.8–2.9), dive into the mug (2.9–3.1), dazed, then the fast chase
    const kx = kf(u, [[0, 400], [0.2, 400], [1.0, 640], [1.15, 670], [1.8, 660], [2.9, 300], [3.1, 250]]);
    k.x = kx;
    if (u < 1.0) { walkCycle(k, u * 22, 1, true); expr(k, "angry"); k.lookX = 1; }
    else if (u < 1.8) {                                  // the swing, the miss and the spin
      expr(k, u < 1.25 ? "angry" : "shock");
      const sw = at(u, 0.9, 1.15);
      k.armR = { x: lerp(-30, 60, sw), y: lerp(-60, 30, sw), bend: 1 }; k.handR = "fist";
      k.blur = u < 1.2 ? 30 : 0; k.facing = u > 1.45 ? -1 : 1; k.lookY = -0.6; k.lookX = 0.2;
      k.squash = u > 1.15 && u < 1.35 ? 0.12 : 0;
    } else if (u < 2.9) { k.facing = -1; walkCycle(k, u * 22, 1, true); expr(k, "angry"); k.lookX = 1; k.lookY = -0.3; }
    else if (u < 3.1) { k.facing = -1; k.lean = 0.6; k.hop = -Math.sin(at(u, 2.9, 3.1) * Math.PI) * 26; [k.armL, k.armR] = ARMS.up(); expr(k, "angry"); }
    else if (u < 4.55) {                                 // dazed in the coffee
      k.facing = -1; expr(k, "dizzy"); k.spiral = 1; k.spiralPhase = t * 6; k.sit = 26;
      k.legL = { x: -18, y: 40, bend: -1 }; k.legR = { x: 20, y: 42, bend: -1 }; [k.armL, k.armR] = ARMS.down();
      k.squash = u < 3.3 ? 0.2 * (1 - at(u, 3.1, 3.3)) : 0; k.headTilt = Math.sin(t * 5) * 0.12;
      fx.push({ kind: "stars", x: k.x, y: k.y - 360, k: 1 });
    } else {                                              // the fast chase: back and forth across the desk
      const leg = Math.floor((u - 4.55) / 0.7), f = ((u - 4.55) % 0.7) / 0.7;
      const dir = leg % 2 === 0 ? 1 : -1;
      k.x = dir > 0 ? lerp(220, 880, f) : lerp(880, 220, f); k.facing = dir;
      walkCycle(k, u * 30, 1.1, true); expr(k, "angry"); k.blur = 26 * dir; k.lookX = 1;
      fx.push({ kind: "speed", x: k.x, y: k.y - 160, dir, k: 1 });
    }
    // the bug: hops over Kek (1.0–1.6), onto the mug (2.4–2.9), away to the keyboard (3.3–4.0), then leads the chase
    let bx, by, brot = 0;
    if (u < 1.0) { bx = 700; by = S.FRONT; bug.facing = -1; bug.tongue = u < 0.6 ? 1 : 0; }
    else if (u < 1.6) { [bx, by] = hopArc(at(u, 1.0, 1.6), [700, S.FRONT], [470, S.FRONT], 300); brot = at(u, 1.0, 1.6) * -Math.PI * 2; bug.facing = -1; }
    else if (u < 2.4) { bx = 470; by = S.FRONT; bug.facing = 1; bug.tongue = 1; bug.lid = 0.5; }
    else if (u < 2.9) { [bx, by] = hopArc(at(u, 2.4, 2.9), [470, S.FRONT], [S.mug.x, S.mug.y - S.mug.h + 4], 160); bug.facing = -1; }
    else if (u < 3.3) { bx = S.mug.x; by = S.mug.y - S.mug.h + 4; bug.facing = 1; bug.mood = "shock"; }
    else if (u < 4.0) { [bx, by] = hopArc(at(u, 3.3, 4.0), [S.mug.x, S.mug.y - S.mug.h], [760, S.ON_KEYS], 240); brot = at(u, 3.3, 4.0) * Math.PI * 2; bug.facing = 1; }
    else if (u < 4.55) { bx = 760; by = S.ON_KEYS; bug.facing = -1; bug.tongue = 1; bug.lid = 0.55; bug.hop = -Math.abs(Math.sin(t * 12)) * 12; }
    else {
      const leg = Math.floor((u - 4.55) / 0.7), f = ((u - 4.55) % 0.7) / 0.7, dir = leg % 2 === 0 ? 1 : -1;
      bx = dir > 0 ? lerp(330, 990, f) : lerp(770, 110, f); by = S.FRONT; bug.facing = dir; bug.walk = 1; bug.legPhase = t * 40; bug.tongue = 1;
    }
    bug.x = bx; bug.y = by; bug.rot = brot;
    if (u >= 3.1) {                                       // the mug tips over and the coffee runs
      const k2 = at(u, 3.1, 3.45);
      mug = { x: S.mug.x - 60 * easeOut(k2), y: S.mug.y, rot: -Math.PI / 2 * back(k2), up: 0, show: 1 };
      spill = easeOut(at(u, 3.25, 4.4));
    }
    let cam = { cx: 540, cy: 1080, z: 1.02 };
    if (u > 2.6 && u < 4.55) cam = { cx: lerp(540, 380, ease(at(u, 2.6, 3.0))), cy: 1120, z: lerp(1.02, 1.3, ease(at(u, 2.6, 3.0))) };
    return { kek: k, bug, mug, spill, fx, screen: { mode: "code", err: 1, scroll: 5 }, cam,
      shake: u > 3.1 && u < 3.5 ? (3.5 - u) * 60 : 0 };
  },
  tired(u, t) {
    const k = kekBase(t); k.x = 430; k.facing = 1;
    expr(k, "sad"); k.eyeL.lid = 0.55; k.eyeR.lid = 0.58; k.sit = 30; k.sweat = 1;
    k.legL = { x: -22, y: 38, bend: -1 }; k.legR = { x: 24, y: 40, bend: -1 }; [k.armL, k.armR] = ARMS.down();
    k.headTilt = 0.12 + Math.sin(t * 1.4) * 0.05; k.lookY = 0.4; k.lean = 0.12;
    if (u > 2.4 && u < 3.6) { k.headTilt += 0.1; }
    const bug = bugBase(t); bug.x = 700; bug.y = S.screen.y - 20; bug.facing = -1;   // napping on top of the monitor
    bug.lid = 0.85; bug.hop = 0; bug.tongue = 0.4;
    const fx = [{ kind: "zzz", x: 730, y: S.screen.y - 90, k: 1 }];
    return { kek: k, bug, mug: { x: S.mug.x - 60, y: S.mug.y, rot: -Math.PI / 2, up: 0, show: 1 }, spill: 1, fx,
      screen: { mode: "code", err: 1, scroll: 5 }, clockSpin: at(u, 0, 0.9),
      cam: { cx: lerp(540, 470, ease(u / 4.8)), cy: lerp(1060, 1130, ease(u / 4.8)), z: lerp(1.08, 1.4, ease(u / 4.8)) } };
  },
  catch(u, t) {
    const k = kekBase(t); k.facing = 1;
    const bug = bugBase(t);
    let mug, fx = [];
    // Kek gets up, grabs the mug (0.6), tiptoes (1.4–1.95), slams it over the bug (2.0)
    k.x = kf(u, [[0, 430], [0.5, 330], [0.9, 300], [1.4, 420], [1.95, 560], [2.4, 560], [2.7, 505]]);
    if (u < 0.5) { walkCycle(k, u * 14, 0.7); k.facing = -1; expr(k, "think"); }
    else if (u < 0.9) { k.facing = -1; expr(k, "smug"); [k.armL, k.armR] = ARMS.down(); k.sit = 18 * Math.sin(at(u, 0.5, 0.9) * Math.PI); }
    else if (u < 1.4) { k.facing = 1; expr(k, "smug"); walkCycle(k, u * 10, 0.5); }
    else if (u < 1.95) { k.facing = 1; expr(k, "smugShut"); walkCycle(k, u * 9, 0.6); k.hop -= 6; }
    else if (u < 2.4) { k.facing = 1; expr(k, "angry"); k.squash = u < 2.15 ? 0.16 : 0; }
    else { k.facing = 1; expr(k, u > 5.0 ? "smug" : "think"); k.lookY = 0.8; k.lookX = 0.5; k.sit = 14; }
    // the mug: lying on its side → held up high → slammed upside down → lifted a crack to peek
    if (u < 0.6) mug = { x: S.mug.x - 60, y: S.mug.y, rot: -Math.PI / 2, up: 0, show: 1 };
    else if (u < 2.0) {
      [k.armL, k.armR] = ARMS.up(); k.handL = k.handR = "open";
      const hp = handPos(k, 1);
      mug = { x: hp.x, y: hp.y + 30 + (u < 0.9 ? 0 : 0), rot: Math.PI * ease(at(u, 0.6, 1.0)), up: 1, show: 1 };
    } else {
      const lift = u > 2.4 ? Math.sin(Math.PI * at(u, 2.4, 6.3)) ** 0.5 * 0.34 : 0;
      mug = { x: 640, y: S.FRONT, rot: Math.PI + lift * 0.0, up: 1, show: 1, tilt: lift };
      if (u > 2.4) { [k.armL, k.armR] = [{ x: 30, y: 20, bend: 1 }, { x: 38, y: 24, bend: 1 }]; }
      if (u < 2.25) fx.push({ kind: "impact", x: 640, y: S.FRONT - 70, k: at(u, 2.0, 2.25) });
    }
    // the bug: napping on the monitor, hops down (0.8–1.3), sits at 640, trapped at 2.0 and pleads
    if (u < 0.8) { bug.x = 700; bug.y = S.screen.y - 20; bug.lid = 0.85; bug.hop = 0; }
    else if (u < 1.3) { const [x, y] = hopArc(at(u, 0.8, 1.3), [700, S.screen.y - 20], [640, S.FRONT], 80); bug.x = x; bug.y = y; }
    else { bug.x = 640; bug.y = S.FRONT; bug.facing = -1; bug.tongue = u < 2.0 ? 1 : 0; }
    let hide = u >= 2.0;
    if (u > 2.4) {                                        // peeking out under the rim, begging
      bug.mood = "sad"; bug.tear = 1; bug.eyeSize = 1.25; bug.lookX = -0.4; bug.lookY = -0.5; bug.lid = 0; bug.tremble = 0.6;
      hide = false; bug.x = 640 + 30 + 26 * clamp(mug.tilt / 0.2); bug.facing = 1; bug.lookX = -0.6;
    }
    return { kek: k, bug: hide ? null : bug, mug, spill: 1, fx, screen: { mode: "code", err: 1, scroll: 5 },
      cam: u < 2.4 ? { cx: 500, cy: 1110, z: 1.18 } : { cx: lerp(640, 650, ease(at(u, 2.4, 6.6))), cy: 1215, z: lerp(1.75, 1.95, ease(at(u, 2.4, 6.6))) },
      shake: u > 2.0 && u < 2.3 ? (2.3 - u) * 70 : 0 };
  },
  delete(u, t) {
    const k = kekBase(t);
    let fx = [], pix = null, bug = null;
    // Kek runs to the Delete key (0.3–1.0), jumps (1.0–1.3) and stomps it; dances; then the alarm
    k.x = kf(u, [[0, 600], [0.3, 600], [1.0, 800], [1.3, S.keys.del]]);
    k.facing = 1;
    if (u < 0.3) { expr(k, "smug"); [k.armL, k.armR] = ARMS.hips(); k.lookX = -0.6; }
    else if (u < 1.0) { walkCycle(k, u * 22, 1, true); expr(k, "angry"); }
    else if (u < 1.3) { k.hop = -Math.sin(at(u, 1.0, 1.3) * Math.PI) * 120; k.y = lerp(S.FRONT, S.ON_KEYS, at(u, 1.0, 1.3)); [k.armL, k.armR] = ARMS.up(); expr(k, "angry"); }
    else {
      k.y = S.ON_KEYS;
      if (u < 1.5) k.squash = 0.2;
      if (u < 3.2) {
        expr(k, "happy"); [k.armL, k.armR] = ARMS.up(); k.hop = -Math.abs(Math.sin(u * 9)) * 26; k.handL = k.handR = "open";
        k.headTilt = Math.sin(u * 9) * 0.12;
      } else {
        expr(k, "shock"); k.sweat = 1; k.lookY = -0.9; k.lookX = -0.5; k.facing = -1;
        [k.armL, k.armR] = [{ x: -30, y: -60, bend: 1 }, { x: 30, y: -60, bend: 1 }];
        k.hop = u < 3.5 ? -Math.sin(at(u, 3.2, 3.5) * Math.PI) * 50 : 0;
        k.x += Math.sin(t * 50) * 2;
      }
    }
    // the mug: the bug inside zaps into pixels that fly into the screen (1.35–2.1); the empty mug rights itself
    const sc = S.screen;
    if (u > 1.35) pix = { k: easeIn(at(u, 1.35, 2.1)), from: [640, S.FRONT - 30], to: [sc.x + sc.w / 2, sc.y + sc.h / 2], dir: 1 };
    const mug = u < 1.35 ? { x: 640, y: S.FRONT, rot: Math.PI, up: 1, show: 1 } : { x: 640, y: S.FRONT, rot: Math.PI * (1 - back(at(u, 1.5, 1.9))), up: 1, show: 1, hop: -Math.sin(at(u, 1.35, 1.7) * Math.PI) * 90 };
    if (u > 1.3 && u < 1.55) fx.push({ kind: "impact", x: S.keys.del, y: S.ON_KEYS - 30, k: at(u, 1.3, 1.55) });
    const red = u > 3.2 ? 0.5 + 0.5 * Math.sin((u - 3.2) * 10) : 0;
    return { kek: k, bug, mug, spill: 1, pix, fx, keyDown: u > 1.28 && u < 1.6 ? "del" : null,
      screen: { mode: u < 1.35 ? "code" : u < 1.7 ? "deleting" : u < 3.2 ? "ok" : "alarm", err: u < 3.2 ? 1 : 47, k: at(u, 1.35, 1.7), blink: red, scroll: 5 },
      room: { red: red * at(u, 3.2, 3.4) },
      cam: u < 3.2 ? { cx: lerp(600, 680, ease(at(u, 0, 1.3))), cy: 1080, z: 1.12 } : { cx: 650, cy: 1060, z: lerp(1.18, 1.32, ease(at(u, 3.2, 3.6))) },
      shake: u > 3.2 ? 6 + (u < 3.5 ? 20 : 0) : u > 1.3 && u < 1.55 ? 24 : 0 };
  },
  restore(u, t) {
    const k = kekBase(t);
    let fx = [], pix = null, bug = null;
    // Ctrl (0.4) + Z (0.75): the pixels fly back out (0.85–1.6) and become the bug again
    k.y = S.ON_KEYS;
    if (u < 0.4) { k.x = lerp(S.keys.del, S.keys.ctrl, easeOut(at(u, 0, 0.4))); k.facing = -1; k.hop = -Math.sin(at(u, 0, 0.4) * Math.PI) * 90; expr(k, "shock"); [k.armL, k.armR] = ARMS.up(); }
    else if (u < 0.75) { k.x = lerp(S.keys.ctrl, S.keys.z, easeOut(at(u, 0.4, 0.75))); k.facing = 1; k.hop = -Math.sin(at(u, 0.4, 0.75) * Math.PI) * 60; expr(k, "angry"); }
    else if (u < 1.9) { k.x = S.keys.z; k.facing = 1; expr(k, "curious"); k.lookX = 0.9; k.lookY = 0.2; k.squash = u < 0.9 ? 0.16 : 0; }
    else {                                                 // down from the keyboard, kneel by the bug, a pat
      k.x = kf(u, [[1.9, S.keys.z], [2.6, 560]]); k.y = lerp(S.ON_KEYS, S.FRONT, at(u, 1.9, 2.6)); k.facing = 1;
      if (u < 2.6) walkCycle(k, u * 14, 0.7); else { k.sit = 16; expr(k, "gentle"); k.lookX = 0.8; k.lookY = 0.5; }
      if (u >= 2.6) { const pat = Math.sin(u * 7) * 6; k.armR = { x: 46, y: 18 + pat, bend: 1 }; k.handR = "open"; }
      if (u > 4.2) { expr(k, "happy"); k.headTilt = 0.1; }
    }
    const sc = S.screen;
    if (u > 0.85 && u < 1.6) pix = { k: easeOut(at(u, 0.85, 1.6)), from: [sc.x + sc.w / 2, sc.y + sc.h / 2], to: [640, S.FRONT - 30], dir: -1 };
    if (u >= 1.5) {
      bug = bugBase(t); bug.x = 640; bug.y = S.FRONT; bug.facing = -1;
      bug.alpha = at(u, 1.5, 1.7); bug.scale = 1.45 * back(at(u, 1.5, 1.8));
      bug.mood = u < 2.8 ? "sad" : "mischief"; bug.lid = u < 2.8 ? 0 : 0.2; bug.lookX = -0.6; bug.lookY = -0.4;
      if (u > 2.8) { bug.hop = -Math.abs(Math.sin(t * 6)) * 7; bug.tongue = u > 4.0 ? 0.6 : 0; }
      if (u > 1.5 && u < 2.0) fx.push({ kind: "sparkle", x: 640, y: S.FRONT - 50, k: at(u, 1.5, 2.0) });
    }
    if (u > 3.0) fx.push({ kind: "hearts", x: 600, y: S.FRONT - 330, k: at(u, 3.0, 7.4) });
    return { kek: k, bug, mug: { x: 640 + 110, y: S.FRONT, rot: 0, up: 1, show: 1 }, spill: 1, pix, fx,
      keyDown: u > 0.36 && u < 0.6 ? "ctrl" : u > 0.7 && u < 1.0 ? "ctrlz" : null,
      screen: { mode: u < 0.85 ? "alarm" : u < 1.6 ? "rewind" : "fine", err: u < 0.85 ? 47 : 1, k: at(u, 0.85, 1.6), blink: 0.5 + 0.5 * Math.sin(u * 10), scroll: 5 },
      room: { red: u < 0.85 ? 0.6 * (1 - at(u, 0.6, 0.85)) : 0, dawn: ease(at(u, 2.5, 7.4)) },
      cam: { cx: lerp(560, 560, 0), cy: lerp(1120, 1000, ease(at(u, 2.2, 7.4))), z: lerp(1.3, 1.0, ease(at(u, 2.2, 7.4))) } };
  },
  cta(u, t) {
    const k = kekBase(t); k.x = 520; k.facing = 1; expr(k, "happy");
    k.armR = { x: 34, y: -62 + Math.sin(t * 9) * 8, bend: 1 }; k.handR = "open"; k.lookX = 0; k.lookY = 0;
    const bug = bugBase(t); bug.x = 650; bug.facing = -1; bug.mood = "mischief"; bug.lid = 0.15;
    bug.hop = -Math.abs(Math.sin(t * 6)) * 14; bug.lookX = -0.2;
    return { kek: k, bug, mug: { x: 760, y: S.FRONT, rot: 0, up: 1, show: 1 }, spill: 1,
      screen: { mode: "fine", err: 1, scroll: 5 }, room: { dawn: 1 }, cta: back(at(u, 0.6, 1.1)),
      cam: { cx: 560, cy: lerp(1000, 980, ease(u / 5)), z: lerp(1.0, 1.06, ease(u / 5)) } };
  },
};

// --------------------------------------------------------------- state --
export function state(t) {
  const b = beatAt(t), u = t - b.start;
  const s = BEATS[b.id](u, t);
  s.t = t; s.beat = b.id; s.u = u; s.bd = b.dur; s.duration = T.duration;
  s.kek = finishKek(s.kek, t);
  if (s.bug) s.bug = finishBug(s.bug, t);
  s.mug = s.mug || { ...MUG0 };
  s.spill = s.spill || 0;
  s.fx = s.fx || [];
  s.room = { night: 1, dawn: 0, red: 0, ...(s.room || {}) };
  s.shake = s.shake || 0;
  s.cam = s.cam || { cx: 540, cy: 960, z: 1 };
  if (s.shake) { s.cam.cx += Math.sin(t * 71) * s.shake * 0.5; s.cam.cy += Math.cos(t * 59) * s.shake * 0.5; }
  // the clock: 3:00 → 3:05 by the chase, spins to 5:00, creeps toward 6:00 by dawn
  const tb = T.beats.find((x) => x.id === "tired");
  const spin = clamp((t - tb.start) / 0.9);
  s.clock = t < tb.start ? 180 + 5 * (t / tb.start) : 185 + 115 * ease(spin) + (t - tb.start - 0.9 > 0 ? (t - tb.start - 0.9) * 2.2 : 0);
  // the subtitle: the line being spoken (and a breath after it)
  s.sub = null;
  for (const l of T.lines) if (t >= l.start - 0.05 && t < l.end + 0.3) s.sub = { text: l.text, who: l.who, k: clamp((t - l.start + 0.05) / 0.12) * clamp((l.end + 0.3 - t) / 0.15), p: clamp((t - l.start) / (l.end - l.start)) };
  // recent sound cues, for the looks that draw their sounds (comic lettering, pixel flashes)
  s.cues = T.sfx.filter(([ts]) => t >= ts && t < ts + 0.7).map(([ts, name]) => ({ name, age: t - ts }));
  s.title = clamp(1 - (t - 2.6) / 0.5) ;
  s.fade = clamp((T.duration - t) / 0.5) * clamp(t / 0.15);
  return s;
}
