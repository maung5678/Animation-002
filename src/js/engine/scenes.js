// =============================================================================
//  scenes.js · JavaScript — the choreography of all nine scenes.
//  frame(t) returns the complete state of the film at time t (camera, poses,
//  props, sky and post-FX uniforms, UI).  Every beat time comes from the SQL
//  storyboard; nothing here keeps state between frames, so frames can be
//  rendered in any order, by any number of workers.
// =============================================================================
import { D, beat, groundY, moodAt, sceneStart } from "./data.js";
import {
  clamp, lerp, smooth, E, tw, track, curve, spring, wander, hash, mix, merge, clone, TAU, hexToRgb, pulse,
} from "./math.js";
import { defaultPose, defaultBug, EXPR, ARMS, headCenter, handPos } from "../rig.js";
import { PK_SCALE, TREE_ROOT, toScreen, ROCK_X, phinShape, W, H } from "./world.js";

const B = (scene, name) => beat(`${scene}.${name}`);
const gy = (x) => groundY("near", x);
const X = (name, extra = {}) => merge(clone(EXPR[name]), extra);
const PK_H = 214 * PK_SCALE;               // feet → top of head, px
const BUG_SCALE = 1.25;

// ------------------------------------------------------------- utilities --
function blink(t, seed = 0) {
  const period = 3.3;
  const k = Math.floor((t + seed * 1.7) / period);
  const t0 = k * period - seed * 1.7 + 0.4 + hash(k * 1.7 + seed) * 1.9;
  const u = (t - t0) / 0.17;
  return u > 0 && u < 1 ? Math.abs(u * 2 - 1) : 1;
}

function talk(t, who) {
  let v = 0;
  for (const L of D.dlg) {
    if (L.speaker !== who || t < L.t - 0.05 || t > L.end + 0.3) continue;
    for (const b of L.blips) {
      const [bt, bd] = b;
      if (t >= bt && t <= bt + bd) v = Math.max(v, Math.sin((Math.PI * (t - bt)) / bd));
    }
  }
  return v;
}

function pathX(keys, t) {
  let dist = 0;
  if (t <= keys[0][0]) return { x: keys[0][1], dist: 0, v: 0 };
  for (let i = 1; i < keys.length; i++) {
    const [t0, x0] = keys[i - 1], [t1, x1, e = E.linear] = keys[i];
    if (t < t1) {
      const u = (t - t0) / (t1 - t0);
      const x = lerp(x0, x1, e(u));
      const u2 = Math.min(1, u + 0.01);
      const v = ((x1 - x0) * (e(u2) - e(u))) / ((t1 - t0) * (u2 - u || 1e-3));
      return { x, dist: dist + Math.abs(x - x0), v };
    }
    dist += Math.abs(x1 - x0);
  }
  return { x: keys[keys.length - 1][1], dist, v: 0 };
}

/** walk / run cycle driven by distance, so the feet never slide */
function gait(p, dist, run = 0, amt = 1) {
  if (amt <= 0.001) return;
  const stride = lerp(20, 32, run);
  const cycle = TAU * stride * PK_SCALE * 0.95;
  const ph = (dist / cycle) * TAU;
  const s = Math.sin(ph), c = Math.cos(ph);
  const lift = lerp(14, 32, run);
  const g = {
    legL: { x: s * stride, y: 61 - Math.max(0, c) * lift, bend: 1 },
    legR: { x: -s * stride, y: 61 - Math.max(0, -c) * lift, bend: 1 },
    armL: { x: -10 - s * lerp(18, 34, run), y: lerp(68, 30, run), bend: 1 },
    armR: { x: 10 + s * lerp(18, 34, run), y: lerp(68, 30, run), bend: 1 },
  };
  for (const k of ["legL", "legR", "armL", "armR"]) p[k] = mix(p[k], g[k], amt);
  if (run > 0.5 && amt > 0.5) { p.handL = "fist"; p.handR = "fist"; }
  p.bob += Math.abs(s) * lerp(3, 6, run) * amt;
  p.lean += lerp(0.05, 0.24, run) * amt;
  p.hop += -Math.abs(c) * lerp(0, 12, run) * amt;
}

function camTrack(keys) {
  return track({ x: 960, y: 540, zoom: 1 }, keys.map(([t, x, y, z, e]) => [t, { x, y, zoom: z }, e]));
}

function shakeAt(t, events) {
  let sx = 0, sy = 0;
  for (const [t0, amp, k = 9] of events) {
    const d = t - t0;
    if (d < 0 || d > 1.6) continue;
    const e = amp * Math.exp(-d * k);
    sx += e * Math.sin(d * 61 + t0 * 3);
    sy += e * Math.cos(d * 53 + t0 * 5);
  }
  return [sx, sy];
}

function pkAt(x, y, extra = {}) {
  return Object.assign(defaultPose(), { x, y, scale: PK_SCALE }, extra);
}

function finishPK(p, t, seed = 0) {
  // breathing, blinks, lip-sync
  p.bob += Math.sin(t * 2.3 + seed) * 1.1;
  const b = blink(t, seed);
  p.eyeL.open *= b;
  p.eyeR.open *= b;
  const m = talk(t, "pinkhiao");
  if (m > 0) p.mouthOpen = Math.max(p.mouthOpen, 0.25 + 0.75 * m);
  return p;
}

function bugAt(x, y, extra = {}) {
  return Object.assign(defaultBug(), { x, y, scale: BUG_SCALE }, extra);
}
function finishBug(b, t) {
  b.time = t;
  const k = blink(t, 7.3);
  b.blink = Math.max(b.blink, 1 - k);
  const m = talk(t, "bug");
  if (m > 0) { b.squash += 0.12 * m; b.hop -= 3 * m; }
  return b;
}

/** trunk surface x at height y (right side), for the climbing bug */
let TRUNK = null;
function trunkRight(y) {
  if (!TRUNK) {
    const [rx, ry] = TREE_ROOT();
    TRUNK = D.tree.segments.filter((s) => s[8] === 0).map((s) => ({
      y0: ry + s[1] * 1.45, y1: ry + s[3] * 1.45, x0: rx + s[0] * 1.45, x1: rx + s[2] * 1.45, w: s[4] * 1.45,
    }));
  }
  for (const s of TRUNK) {
    if (y <= s.y0 && y >= s.y1) {
      const u = (s.y0 - y) / Math.max(1, s.y0 - s.y1);
      return lerp(s.x0, s.x1, u) + s.w / 2 + 2;
    }
  }
  return 1390 + 16;
}

// ------------------------------------------------------- global world state --
const SNAP = {};
function times() {
  if (SNAP.snap1) return SNAP;
  Object.assign(SNAP, {
    snap1: B("s3_build", "snap1"), snap2: B("s3_build", "snap2"), snap3: B("s3_build", "snap3"), snap4: B("s3_build", "snap4"),
    biteF: B("s4_bug", "bite_flower"), biteB: B("s4_bug", "bite_branch"),
    heal: B("s7_heart", "heal"), transform: B("s7_heart", "transform"),
    s4: sceneStart("s4_bug"), s5: sceneStart("s5_chase"), s6: sceneStart("s6_idea"), s7: sceneStart("s7_heart"),
    s8: sceneStart("s8_finale"), s9: sceneStart("s9_end"),
  });
  return SNAP;
}

function moodPos(t) {
  const T = times();
  return curve([
    [T.s4, 0], [T.s5, 0.3, E.linear], [T.s6, 0.55, E.linear], [T.s7, 0.8, E.linear],
    [T.heal, 1.0, E.linear], [T.heal + 2.8, 2.0, E.inOutSine],
  ], t, E.linear);
}

function worldState(t) {
  const T = times();
  const rise = (d) => (t < T.snap2 + d ? 0 : spring("snappy", (t - T.snap2 - d) * 0.75));
  const eatGlitch = pulse(T.biteF - 0.05, T.biteF + 0.1, T.biteF + 0.45, T.biteF + 0.7, t);
  return {
    on: t >= T.snap1 - 0.01 && t < T.s9,
    hills: { far: rise(0.05), mid: rise(0.3), near: rise(0.55) },
    rock: t < T.snap2 + 0.9 ? 0 : spring("bouncy", t - T.snap2 - 0.9),
    tree: {
      growth: E.outCubic(clamp((t - T.snap3 - 0.5) / 3.0)),
      bite: t >= T.biteB && t < T.heal ? { x: 1338, y: 446, r: 52, amount: smooth(T.biteB, T.biteB + 0.45, t) } : null,
      bite0: { x: 1338, y: 446, r: 52, amount: 1 },
      regrow: t >= T.heal ? t - T.heal - 0.35 : undefined,
    },
    flowers: t >= T.snap4 ? {
      x: 900, age: t - T.snap4 - 0.15,
      eat: t >= T.biteF ? {
        glitch: eatGlitch, gone: smooth(T.biteF + 0.35, T.biteF + 0.65, t),
        regrow: t >= T.heal ? t - T.heal - 0.5 : undefined,
      } : null,
    } : null,
    wind: 0.35 + 0.65 * smooth(T.snap4, T.snap4 + 2, t),
  };
}

function skyState(t, S) {
  const T = times();
  const pal = S.pal;
  const night = smooth(T.heal, T.heal + 2.6, t);
  const prog = clamp((t - T.snap1) / (T.heal + 1 - T.snap1));
  const sunY = lerp(0.5, 0.79, prog);
  const revealR = t < T.snap1 ? 0 : E.inCubic(clamp((t - T.snap1) / 1.5)) * 2.6;
  return {
    uSkyA: pal.sky, uSkyB: D.moods.void.sky,
    uMood: revealR >= 2.55 ? 1 : 0,
    uSunBase: [0.2 - 0.03 * prog, sunY], uSunR: 0.062,
    uSunCol: pal.sun[0], uSunGlow: pal.sun[1],
    uSunAmt: (t >= T.snap1 ? 1 : 0) * (1 - night),
    uMoonBase: [0.17, lerp(0.34, 0.15, smooth(T.heal, T.heal + 4, t))], uMoonAmt: smooth(T.heal + 0.4, T.heal + 3, t),
    uStars: smooth(T.heal + 0.3, T.heal + 3.4, t),
    uClouds: t >= T.snap1 ? lerp(0.6, 0.22, night) : 0,
    uCloudLit: pal.cloud[0], uCloudDark: pal.cloud[1],
    revealR,
  };
}

function baseState(t) {
  const T = times();
  const pos = moodPos(t);
  const pal = moodAt(pos);
  const light = t < T.snap1 ? null : {
    tint: pal.tint[0], tintA: lerp(0.16, 0.42, clamp(pos / 2)) * smooth(T.snap1, T.snap1 + 1.2, t),
    rim: pal.rim[0], rimA: (pos < 1 ? 0.55 : lerp(0.55, 0.32, pos - 1)) * smooth(T.snap1, T.snap1 + 1.2, t), rimDir: -1,
  };
  const S = {
    t, cam: { x: 960, y: 540, zoom: 1, sx: 0, sy: 0, rot: 0 }, pal, light,
    world: worldState(t),
    props: { back: [], mid: [], front: [], top: [] },
    particlesBack: [], particlesFront: [],
    pk: null, bug: null, pkGhosts: [],
    ui: { panelAnchors: {}, bubbles: {} },
    zones: [], fx: {
      uGlitch: 0, uSeed: 0, uIris: [0.5, 0.5, 3], uFade: 0, uFlash: 0, uCrt: 0, uCrtOff: 0, uSkyOn: 1,
      uHeal: [0, 0, 0, 0], uChroma: 0, uVignette: 0.3, uGrain: 0.028, uTintAll: [1, 1, 1],
    },
  };
  S.sky = skyState(t, S);
  // particles that live across scenes
  if (t > T.snap4) { S.particlesBack.push("petals"); S.particlesFront.push("petals"); }
  for (const n of ["dust_skid", "dust_land", "dust_face"]) S.particlesFront.push(n);
  S.particlesFront.push("sparkle_clamp", "sparkle_morph", "fireflies");
  // glitch zones: where the bug has eaten, until the healing wave
  if (t >= T.biteF && t < T.heal + 0.4) {
    const k = t < T.heal ? 1 : 1 - smooth(T.heal, T.heal + 0.4, t);
    S.zones.push({ x: 1640, y: gy(1640) - 30, r: 70, s: (0.22 + 0.55 * pulse(T.biteF, T.biteF + 0.1, T.biteF + 0.5, T.biteF + 1.4, t)) * k });
  }
  if (t >= T.biteB && t < T.heal + 0.4) {
    const k = t < T.heal ? 1 : 1 - smooth(T.heal, T.heal + 0.4, t);
    S.zones.push({ x: 1335, y: 450, r: 95, s: (0.25 + 0.6 * pulse(T.biteB, T.biteB + 0.1, T.biteB + 0.5, T.biteB + 1.5, t)) * k });
  }
  return S;
}

// ---------------------------------------------------------------- scene 1 --
function s1(S, t) {
  const T0 = sceneStart("s1_boot"), off = B("s1_boot", "crt_off");
  S.world.on = false;
  S.fx.uSkyOn = 0;
  S.fx.uCrt = 1;
  S.fx.uVignette = 0.45;
  S.fx.uCrtOff = t < T0 + 0.35 ? 0.5 * (1 - E.outCubic((t - T0) / 0.35)) : smooth(off, off + 0.6, t);
  S.ui.terminal = { rows: D.tl.terminal, t, a: 1 };
}

// ---------------------------------------------------------------- scene 2 --
let TR = null;
function tracks() {
  if (TR) return TR;
  TR = {};
  const s2 = (n) => B("s2_birth", n);
  TR.s2 = track(defaultPose(), [
    [s2("dot"), merge(X("closed"), { mouth: "small", armL: { x: -12, y: 72 }, armR: { x: 12, y: 72 }, legL: { x: -3, y: 62 }, legR: { x: 3, y: 62 } })],
    [s2("eyes_open"), {}, "hold"],
    [s2("eyes_open") + 0.14, X("smug", { eyeL: { size: 1.18, brow: 1.2 }, eyeR: { size: 1.1 } }), E.outBack],
    [s2("eyes_open") + 0.45, { eyeL: { size: 1 }, eyeR: { size: 1 } }],
    [s2("look_l"), {}],
    [s2("look_l") + 0.2, { lookX: -1, headTurn: -0.32, headTilt: -0.04 }, E.outCubic],
    [s2("look_r"), {}],
    [s2("look_r") + 0.2, { lookX: 1, headTurn: 0.32, headTilt: 0.05 }, E.outCubic],
    [s2("look_cam"), {}],
    [s2("look_cam") + 0.22, { lookX: 0, headTurn: 0, headTilt: 0 }],
    [s2("brow"), {}],
    [s2("brow") + 0.16, { eyeL: { brow: 1.55, browAngle: -0.12 }, mouthW: 1.12 }, E.outBack],
    [s2("wave"), { armR: { x: 12, y: 72 } }],
    [s2("wave") + 0.28, { armR: { x: 40, y: -60 }, handR: "open", eyeL: { brow: 1.1, browAngle: 0 }, mouthW: 1 }, E.outBack],
    [s2("wave") + 1.75, {}],
    [s2("wave") + 2.05, { armR: { x: 12, y: 72 }, handR: "ball" }],
    [s2("look_around"), X("curious", { armR: { x: 12, y: 72 } })],
    [s2("look_around") + 0.3, { armR: { x: 4, y: -60 }, handR: "open", headTurn: -0.3, lookX: -1 }],
    [s2("look_around") + 1.0, { headTurn: 0.32, lookX: 1, headTilt: 0.05 }],
    [s2("look_around") + 1.6, { headTurn: 0.0, lookX: 0, headTilt: 0, armR: { x: 12, y: 72 }, handR: "ball" }],
    [s2("shrug"), {}],
    [s2("shrug") + 0.25, merge(X("smugShut"), { armL: { x: -50, y: -12 }, armR: { x: 50, y: -12 }, handL: "open", handR: "open", headTilt: -0.08 }), E.outBack],
    [s2("shrug") + 0.75, {}],
    [s2("pose"), merge(X("smug"), { armL: { x: -6.5, y: 37 }, armR: { x: 6.5, y: 37 }, handL: "ball", handR: "ball", headTilt: 0 })],
    [s2("pose") + 0.3, { lean: -0.04, eyeL: { brow: 1.15 } }, E.outBack],
  ]);
  return TR;
}

function pkS2(t) {
  const s2 = (n) => B("s2_birth", n);
  const p = tracks().s2(t);
  const floorY = gy(960);
  const fall0 = s2("land") - 0.35, land = s2("land");
  let y = floorY - 120 + Math.sin(t * 2.2) * 6 * (1 - smooth(fall0 - 0.3, fall0, t));
  if (t >= fall0) y = Math.min(floorY, floorY - 120 + 0.5 * 1960 * (t - fall0) ** 2);
  Object.assign(p, { x: 960, y, scale: PK_SCALE });
  p.draw = clamp((t - s2("head_draw")) / 0.8);
  p.fill = t < s2("head_fill") ? 0 : Math.max(0.001, spring("bouncy", t - s2("head_fill")));
  p.drawBody = clamp((t - s2("body_draw")) / 0.9);
  p.fillBody = clamp((t - s2("body_draw") - 0.75) / 0.35);
  p.shadow = 0.35 * smooth(s2("body_draw"), land, t) * (0.4 + 0.6 * smooth(fall0, land, t));
  if (t < land) p.squash = t > fall0 ? -0.08 : 0;
  else p.squash = 0.3 * spring("jiggle", t - land);
  // the wave: hand swings side to side
  const w = pulse(s2("wave") + 0.2, s2("wave") + 0.35, s2("wave") + 1.6, s2("wave") + 1.8, t);
  p.armR.x += Math.sin((t - s2("wave")) * 11) * 13 * w;
  // eyebrow boing
  if (t > s2("brow")) p.eyeL.brow += 0.25 * spring("jiggle", t - s2("brow"));
  if (t < s2("eyes_open")) { p.eyeL.open = 0; p.eyeR.open = 0; }
  finishPK(p, t, 0.3);
  if (t < s2("eyes_open") + 0.3) { p.eyeL.open = t < s2("eyes_open") ? 0 : 1; p.eyeR.open = p.eyeL.open; }
  if (t > s2("blink") && t < s2("blink") + 0.17) { const u = (t - s2("blink")) / 0.17; p.eyeL.open = p.eyeR.open = Math.abs(u * 2 - 1); }
  return p;
}

function s2(S, t) {
  const s2b = (n) => B("s2_birth", n);
  S.world.on = false;
  S.light = null;
  const p = pkS2(t);
  S.pk = p;
  // camera: start on the newborn head (the CRT dot), land, then frame the reference pose
  const cam = camTrack([
    [s2b("dot"), 960, 548, 1.35],
    [s2b("land") - 0.3, 960, 560, 1.35],
    [s2b("land") + 0.4, 960, 650, 1.25, E.inOutSine],
    [s2b("wave") + 1.6, 960, 660, 1.25],
    [s2b("look_around") + 0.6, 960, 640, 1.08],
    [s2b("shrug") + 0.8, 990, 650, 1.12],
    [s2b("pose") + 0.1, 1040, 680, 1.45],
    [s2b("title_in") + 0.4, 1150, 690, 1.9, E.inOutSine],
    [s2b("title_out"), 1160, 692, 1.95],
    [s2b("title_out") + 0.4, 1080, 700, 1.4, E.inOutSine],
  ])(t);
  const [sx, sy] = shakeAt(t, [[s2b("land"), 6, 10]]);
  Object.assign(S.cam, cam, { sx, sy });
  // the dot + glyph swirl that forms Pin Khiao
  const hc = [960, gy(960) - 120 - 163 * PK_SCALE];
  const glow = smooth(s2b("dot"), s2b("dot") + 0.25, t) * (0.45 + 0.55 * smooth(s2b("glyphs_in"), s2b("head_draw"), t)) * (1 - smooth(s2b("head_draw") + 0.3, s2b("head_fill") + 0.25, t));
  if (t < s2b("head_fill") + 0.4) S.props.top.push({ kind: "glyphs", t0: s2b("glyphs_in"), x: hc[0], y: hc[1], glow });
  // iris opens from the dot onto the reference-blue void
  const r = E.outCubic(clamp((t - s2b("dot") - 0.1) / 1.0)) * 2.2;
  S.irisWorld = { x: hc[0], y: hc[1], r: r < 2.15 ? r : 3 };
  S.ui.title = { tin: s2b("title_in"), tout: s2b("title_out"), x: 1340, y: 500 };
  if (t > s2b("eyes_open")) S.ui.bubbles.pinkhiao = pkBubbleAnchor(S, p);
  S.fx.uVignette = 0.38;
}

// ---------------------------------------------------------------- scene 3 --
function pkS3(t) {
  const b = (n) => B("s3_build", n);
  if (!TR.s3) {
    const snapKeys = (tp, ts, side) => {
      const arm = side > 0 ? "armR" : "armL", hand = side > 0 ? "handR" : "handL";
      const sx = side;
      return [
        [tp, {}],
        [tp + 0.3, { [arm]: { x: 36 * sx, y: -54 }, [hand]: "point", lookX: 0.55 * sx, lookY: -0.6, headTurn: 0.12 * sx }, E.outBack],
        [ts - 0.12, { [arm]: { x: 30 * sx, y: -62 } }],
        [ts, { [arm]: { x: 46 * sx, y: -40 }, [hand]: "snap", eyeL: { brow: 1.4 } }, E.outCubic],
        [ts + 0.35, {}],
        [ts + 0.8, { [arm]: { x: 6.5 * sx, y: 37 }, [hand]: "ball", lookX: 0, lookY: -0.2, headTurn: 0, eyeL: { brow: 1 } }],
      ];
    };
    TR.s3 = track(merge(defaultPose(), X("smug")), [
      [b("crack"), {}],
      [b("crack") + 0.35, merge(X("smugShut"), { armL: { x: 15.5, y: 12 }, armR: { x: -15.5, y: 12 }, handL: "fist", handR: "fist" })],
      [b("crack") + 1.1, {}],
      [b("crack") + 1.45, { armL: { x: -46, y: -42 }, armR: { x: 46, y: -42 }, handL: "open", handR: "open", lean: -0.05 }, E.outBack],
      [b("crack") + 1.9, merge(X("smug"), { armL: { x: -6.5, y: 37 }, armR: { x: 6.5, y: 37 }, handL: "ball", handR: "ball", lean: 0 })],
      ...snapKeys(b("panel1"), b("snap1"), 1),
      [b("snap1") + 0.9, merge(X("curious"), { lookY: -1, lookX: -0.2, headTilt: -0.06 })],
      [b("snap1") + 1.7, merge(X("smug"), { lookY: 0, lookX: 0, headTilt: 0 })],
      ...snapKeys(b("panel2"), b("snap2"), -1),
      ...snapKeys(b("panel3"), b("snap3"), 1),
      [b("snap3") + 1.0, { headTurn: 0.34, lookX: 1, lookY: -0.6 }],
      [b("snap3") + 2.2, merge(X("smug"), { armL: { x: 30, y: 18 }, armR: { x: -30, y: 22 }, handL: "ball", handR: "ball" })],
      [b("snap3") + 3.4, { lookY: -0.2, headTurn: 0.1, lookX: 0.3 }],
      [b("panel4") - 0.4, { armL: { x: -6.5, y: 37 }, armR: { x: 6.5, y: 37 }, headTurn: 0, lookX: 0 }],
      ...snapKeys(b("panel4"), b("snap4"), -1),
      [b("lean") - 0.1, { headTurn: 0.3 }],
      [b("lean") + 0.25, merge(X("smugShut"), { lean: 0.13, armL: { x: 30, y: 18 }, armR: { x: -30, y: 22 }, handL: "ball", handR: "ball", headTurn: 0, legL: { x: 9, y: 61 }, legR: { x: -4, y: 62 } }), E.outBack],
      [b("easy") - 0.1, {}],
      [b("easy") + 0.1, { eyeL: { open: 1, brow: 1.3 }, eyeR: { open: 0, lid: 0.4 }, lookX: 0.4 }],
      [b("easy") + 1.1, {}],
      [b("easy") + 1.3, merge(X("smugShut"), { lookX: 0 })],
    ]);
  }
  const p = TR.s3(t);
  // walk from home to the tree
  const walk0 = B("s3_build", "snap4") + 0.4, walk1 = B("s3_build", "lean") - 0.1;
  const P = pathX([[walk0, 960], [walk1, 1322, E.inOutSine]], t);
  const amt = pulse(walk0 - 0.1, walk0 + 0.15, walk1 - 0.15, walk1 + 0.05, t);
  gait(p, P.dist, 0, amt);
  if (amt > 0.01) p.headTurn = lerp(p.headTurn, 0.3, amt);
  // finger "conducting" the code while panels type
  for (const pn of D.tl.panels.slice(0, 4)) {
    const k = pulse(pn.t, pn.t + 0.1, pn.typed - 0.05, pn.typed + 0.05, t);
    if (k > 0) { const side = pn.id % 2 ? 1 : -1; (side > 0 ? p.armR : p.armL).x += Math.sin(t * 26) * 2.4 * k; (side > 0 ? p.armR : p.armL).y += Math.cos(t * 19) * 2 * k; }
  }
  // knuckle cracks
  for (const tc of [b("crack") + 0.45, b("crack") + 0.75]) if (t > tc) p.squash += 0.06 * spring("jiggle", t - tc);
  Object.assign(p, { x: P.x, y: gy(P.x), scale: PK_SCALE });
  return p;
}

function s3(S, t) {
  const b = (n) => B("s3_build", n);
  const T = times();
  const p = pkS3(t);
  // the near ground arrives under his feet: it bumps him up
  const off = (1 - S.world.hills.near) * 520;
  const groundAt = gy(p.x) + (S.world.hills.near > 0.001 ? off : 0);
  if (S.world.hills.near > 0.001 && groundAt < p.y) p.y = groundAt;
  if (t > T.snap2 + 0.55) p.hop += -10 * Math.max(0, spring("jiggle", t - T.snap2 - 0.62));
  finishPK(p, t, 1.1);
  S.pk = p;

  const cam = camTrack([
    [b("crack"), 1010, 690, 1.32],
    [b("snap1") - 0.1, 1000, 640, 1.3],
    [b("snap1") + 2.0, 960, 560, 1.0, E.inOutCubic],
    [b("snap3") - 0.3, 980, 560, 1.0],
    [b("snap3") + 1.2, 1110, 520, 0.92, E.inOutSine],
    [b("snap3") + 3.6, 1100, 530, 0.92],
    [b("panel4") + 0.2, 1040, 560, 0.98],
    [b("walk") + 0.3, 1150, 600, 1.08],
    [b("lean") + 0.2, 1260, 640, 1.22, E.inOutSine],
    [b("easy") + 0.4, 1300, 660, 1.34],
    [b("rustle"), 1340, 650, 1.3],
    [b("rustle") + 0.5, 1460, 640, 1.18, E.outCubic],
  ])(t);
  const [sx, sy] = shakeAt(t, [[b("crack") + 0.45, 3], [b("crack") + 0.75, 3], [T.snap2 + 0.75, 9, 6], [T.snap2 + 1.0, 6, 6]]);
  Object.assign(S.cam, cam, { sx, sy });

  // snaps: burst at the hand + the code collapses toward what it creates
  const snaps = [[b("snap1"), 1], [b("snap2"), -1], [b("snap3"), 1], [b("snap4"), -1]];
  for (const [ts, side] of snaps) {
    if (t > ts - 0.05 && t < ts + 0.5) {
      const h = handPos(pkS3(ts), side);
      S.props.top.push({ kind: "snap", x: h.x, y: h.y - 6, u: (t - ts) / 0.4 });
    }
  }
  // panel anchors (screen space): hand + where the code lands
  const targets = { p1: [W * 0.5, -200], p2: [200, 820], p3: toScreen(S.cam, 1390, 600), p4: [W * 0.5, 980] };
  for (const pn of D.tl.panels.slice(0, 4)) {
    if (t < pn.t - 0.4 || t > pn.close + 0.5) continue;
    const side = pn.id % 2 ? 1 : -1;
    const h = handPos(p, side);
    const [hx, hy] = toScreen(S.cam, h.x, h.y);
    const [tx, ty] = targets[pn.grp];
    S.ui.panelAnchors[pn.grp] = { x: hx, y: hy, side, tx, ty };
  }
  // sky reveal grows from the snapping hand (fixed on screen)
  if (!SNAP.revealUV) {
    const ts = T.snap1, pp = pkS3(ts);
    const camS = camTrack([[b("crack"), 1010, 690, 1.32], [b("snap1") - 0.1, 1000, 640, 1.3]])(ts);
    const h = handPos(pp, 1);
    const [x, y] = toScreen({ ...camS, sx: 0, sy: 0 }, h.x, h.y);
    SNAP.revealUV = [x / W, y / H];
  }
  // a red flicker in the grass: something is coming
  const rs = b("rustle");
  if (t > rs - 0.1 && t < rs + 0.9) {
    S.zones.push({ x: 1880, y: gy(1880) - 10, r: 60, s: 0.5 * pulse(rs, rs + 0.05, rs + 0.25, rs + 0.6, t) });
    if (t > rs + 0.05 && t < rs + 0.55) S.bug = finishBug(bugAt(1885, gy(1885) + 26, { facing: -1, alpha: 0.95, squash: 0.25, lid: 0.5 }), t);
  }
  S.ui.bubbles.pinkhiao = pkBubbleAnchor(S, p);
}

function pkBubbleAnchor(S, p) {
  const hc = headCenter(p);
  const [x, y] = toScreen(S.cam, hc.x, hc.y - 62 * p.scale);
  return { x, y };
}
function bugBubbleAnchor(S, b) {
  const [x, y] = toScreen(S.cam, b.x, b.y + b.hop - 52 * b.scale);
  return { x, y };
}

// ---------------------------------------------------------------- scene 4 --
const BRANCH = { x: 1352, y: 468 };
function bugS4(t) {
  const b = (n) => B("s4_bug", n);
  const flowerX = 1676;
  let x, y, rot = 0, walk = 0, legPhase = 0, facing = -1, squash = 0, hop = 0, extra = {};
  if (t < b("bite_flower") - 0.1) {
    const P = pathX([[b("bug_enter"), 2320], [b("bite_flower") - 0.1, flowerX, E.outSine]], t);
    x = P.x; y = gy(x); walk = 1; legPhase = P.dist / 7;
  } else if (t < b("to_tree")) {
    x = flowerX; y = gy(x);
    for (const tb of [0, 0.25, 0.5]) squash += 0.22 * Math.max(0, spring("jiggle", t - b("bite_flower") - tb));
    extra = { lid: 0.55, mood: "mischief" };
  } else if (t < b("climb")) {
    const P = pathX([[b("to_tree"), flowerX], [b("climb"), 1420, E.inOutSine]], t);
    x = P.x; y = gy(x); walk = 1; legPhase = P.dist / 7;
  } else if (t < b("bite_branch") - 0.15) {
    const u = (t - b("climb")) / (b("bite_branch") - 0.15 - b("climb"));
    const yy = lerp(gy(1420) - 4, 560, clamp(u / 0.7));
    if (u < 0.7) { x = trunkRight(yy); y = yy; rot = Math.PI / 2 * smooth(0, 0.12, u); }
    else {
      const v = (u - 0.7) / 0.3;
      x = lerp(trunkRight(560), BRANCH.x, E.inOutSine(v)); y = lerp(560, BRANCH.y, E.inOutSine(v));
      rot = lerp(Math.PI / 2, 0.12, E.inOutSine(v));
    }
    walk = 1; legPhase = t * 26;
  } else if (t < b("flee")) {
    x = BRANCH.x; y = BRANCH.y; rot = 0.12;
    if (t > b("bite_branch")) for (const tb of [0, 0.22, 0.44]) squash += 0.25 * Math.max(0, spring("jiggle", t - b("bite_branch") - tb));
    const tongue = pulse(b("blep"), b("blep") + 0.12, b("point") - 0.1, b("point") + 0.2, t);
    const giggle = pulse(b("blep") + 0.2, b("blep") + 0.3, b("point") - 0.2, b("point"), t);
    hop = -Math.abs(Math.sin(t * 18)) * 5 * giggle;
    extra = { tongue, lid: 0.55, lookX: -0.4, lookY: t > b("bonk") ? 0.9 : 0.2, mood: "mischief" };
    if (t > b("point") && t < b("flee")) extra.eyeSize = 1 + 0.15 * spring("jiggle", t - b("point"));
  } else {
    // drop to the ground and run
    const td = b("flee"), tl = td + 0.38;
    if (t < tl) {
      const u = (t - td) / (tl - td);
      x = lerp(BRANCH.x, 1440, u); y = lerp(BRANCH.y, gy(1440), u * u) - Math.sin(u * Math.PI) * 30; rot = lerp(0.12, 0.6, u); facing = 1;
    } else {
      const P = pathX([[tl, 1440], [B("s5_chase", "bug_stop"), 2000, E.linear]], t);
      x = P.x; y = gy(x); walk = 1; legPhase = P.dist / 6; facing = 1;
      if (t < tl + 0.3) squash = 0.3 * spring("jiggle", t - tl);
    }
  }
  return finishBug(bugAt(x, y, { rot, walk, legPhase, facing, squash, hop, ...extra, antenna: wander(t, 3, 2) * 0.6 }), t);
}

function pkS4(t) {
  const b = (n) => B("s4_bug", n);
  if (!TR.s4) {
    const lean = merge(X("smugShut"), {
      lean: 0.13, armL: { x: 30, y: 18 }, armR: { x: -30, y: 22 }, handL: "ball", handR: "ball",
      legL: { x: 9, y: 61 }, legR: { x: -4, y: 62 },
    });
    TR.s4 = track(merge(defaultPose(), lean), [
      [b("bug_enter"), {}],
      [b("bonk"), {}, "hold"],
      [b("bonk") + 0.06, { eyeL: { open: 0.1 }, eyeR: { open: 0.1 }, mouth: "flat", headSquash: 0.2 }, E.outCubic],
      [b("bonk") + 0.35, { headSquash: 0 }],
      [b("look_up"), {}],
      [b("look_up") + 0.18, merge(X("curious"), { lookY: -1, lookX: 0.35, headTilt: -0.14, lean: 0.04 }), E.outCubic],
      [b("shock"), {}, "hold"],
      [b("shock") + 0.08, merge(X("shock"), { armL: { x: -48, y: -34 }, armR: { x: 48, y: -34 }, handL: "open", handR: "open", lean: -0.08, legL: { x: -8, y: 62 }, legR: { x: 8, y: 62 }, headTilt: -0.1, lookY: -0.8 }), E.outBack],
      [b("shock") + 0.8, {}],
      [b("shock") + 1.1, merge(X("angry"), { armL: { x: -10, y: 60 }, armR: { x: 10, y: 60 }, handL: "fist", handR: "fist", lean: 0.02, lookY: -0.8, lookX: 0.3 })],
      [b("blep") + 0.2, {}],
      [b("blep") + 0.45, { eyeL: { lid: 0.55 }, eyeR: { lid: 0.58 }, headSquash: -0.05 }],
      [b("point"), {}],
      [b("point") + 0.2, { armR: { x: 52, y: -58 }, handR: "point", lean: 0.1, headSquash: 0, mouth: "teeth" }, E.outBack],
      [b("point") + 1.3, {}],
      [b("flee"), {}],
      [b("flee") + 0.2, merge(X("shock"), { armR: { x: 10, y: 60 }, handR: "fist", lean: 0, lookX: 1, lookY: 0.4, headTurn: 0.3, facing: 1 })],
      [b("flee") + 0.9, merge(X("angry"), { lookX: 1, lookY: 0, headTurn: 0.35 })],
    ]);
  }
  const p = TR.s4(t);
  Object.assign(p, { x: 1322, y: gy(1322), scale: PK_SCALE });
  if (t > b("bonk")) p.headSquash += 0.18 * spring("jiggle", t - b("bonk"));
  if (t > b("shock")) p.hop += -38 * Math.max(0, spring("jiggle", (t - b("shock")) * 0.7));
  return finishPK(p, t, 2.2);
}

function s4(S, t) {
  const b = (n) => B("s4_bug", n);
  const p = pkS4(t);
  const bug = bugS4(t);
  S.pk = p; S.bug = bug; bug.z = bug.y < p.y - 200 ? 2 : 0;
  const cam = camTrack([
    [b("bug_enter"), 1470, 620, 1.12],
    [b("bite_flower") - 0.3, 1560, 660, 1.25, E.inOutSine],
    [b("bite_flower") + 0.2, 1610, 700, 1.55, E.outCubic],
    [b("to_tree") + 0.1, 1600, 690, 1.5],
    [b("climb") - 0.1, 1450, 640, 1.15, E.inOutSine],
    [b("bite_branch") - 0.2, 1370, 560, 1.28],
    [b("bonk") + 0.2, 1350, 590, 1.36],
    [b("shock") + 0.1, 1335, 600, 1.55, E.outCubic],
    [b("blep") - 0.1, 1340, 580, 1.42],
    [b("point") + 0.4, 1330, 590, 1.38],
    [b("flee") + 0.3, 1400, 640, 1.2],
    [sceneStart("s5_chase"), 1450, 660, 1.15],
  ])(t);
  const [sx, sy] = shakeAt(t, [[b("bonk"), 5], [b("shock"), 10, 7]]);
  Object.assign(S.cam, cam, { sx, sy });
  // the bug's glitch aura + bite spikes
  S.zones.push({ x: bug.x, y: bug.y - 20, r: 60, s: 0.16 });
  S.fx.uGlitch = 0.07 * pulse(b("bite_flower"), b("bite_flower") + 0.05, b("bite_flower") + 0.25, b("bite_flower") + 0.4, t)
    + 0.1 * pulse(b("bite_branch"), b("bite_branch") + 0.05, b("bite_branch") + 0.3, b("bite_branch") + 0.5, t);
  // the twig: breaks off, falls on his head, bounces away
  const tb = b("bite_branch") + 0.25, tk = b("bonk");
  if (t > tb) {
    const hc = headCenter(pkS4(tk));
    const top = [hc.x, hc.y - 52 * PK_SCALE];
    let x, y, rot, a = 1;
    if (t < tk) { const u = (t - tb) / (tk - tb); x = lerp(1326, top[0], u); y = lerp(474, top[1], u * u); rot = 0.4 + u * 2.5; }
    else { const d = t - tk; x = top[0] - 160 * d; y = top[1] - 220 * d + 0.5 * 2000 * d * d; rot = 2.9 - d * 9; if (y > gy(x) - 6) { y = gy(x) - 6; rot = 3.3; } a = 1 - smooth(tk + 2.4, tk + 3, t); }
    S.props.front.push({ kind: "twig", x, y, rot, a });
  }
  // shock lines
  if (t > b("shock") && t < b("shock") + 0.8) {
    const hc = headCenter(p);
    S.props.front.push({ kind: "shock", x: hc.x, y: hc.y, r: 92 * PK_SCALE, len: 34, u: E.outBack(clamp((t - b("shock")) / 0.2)), a0: -Math.PI * 0.95, span: Math.PI * 0.9, n: 7, alpha: 1 - smooth(b("shock") + 0.5, b("shock") + 0.8, t) });
  }
  S.ui.bubbles.pinkhiao = pkBubbleAnchor(S, p);
  S.ui.bubbles.bug = bugBubbleAnchor(S, bug);
}

// ---------------------------------------------------------------- scene 5 --
const FACE_X = 470;
function pkS5(t) {
  const b = (n) => B("s5_chase", n);
  const go = b("go"), run0 = go + 0.35;
  if (!TR.s5) {
    TR.s5 = track(merge(defaultPose(), X("angry", { facing: 1, headTurn: 0.35, lookX: 1 })), [
      [go, {}],
      [go + 0.3, { lean: -0.18, armL: { x: -40, y: 20 }, armR: { x: -20, y: 30 }, legL: { x: -12, y: 56 }, legR: { x: 10, y: 58 }, squash: 0.12 }, E.outCubic],
      [run0, { lean: 0, squash: 0 }],
      [b("skid") - 0.05, {}],
      [b("skid") + 0.1, merge(X("shock"), { lean: -0.22, legL: { x: 26, y: 56 }, legR: { x: 14, y: 60 }, armL: { x: -36, y: -10 }, armR: { x: -10, y: -40 }, handL: "open", handR: "open" }), E.outCubic],
      [b("turn"), {}],
      [b("turn") + 0.15, merge(X("angry"), { facing: -1, lean: 0, legL: { x: -4, y: 62 }, legR: { x: 4, y: 62 }, armL: { x: -10, y: 60 }, armR: { x: 10, y: 60 }, handL: "fist", handR: "fist", lookX: 1 }), "hold"],
      [b("back") - 0.1, { squash: 0.1, lean: -0.1 }],
      [b("back") + 0.05, { squash: 0, lean: 0 }],
      [b("jump"), {}],
      [b("jump") + 0.12, { armL: { x: -40, y: -40 }, armR: { x: 30, y: -50 }, handL: "open", handR: "open", legL: { x: 20, y: 40 }, legR: { x: -24, y: 50 } }],
      [b("jump") + 0.5, {}],
      [b("dive"), {}],
      [b("dive") + 0.15, merge(X("shock"), { armL: { x: 30, y: -70 }, armR: { x: 44, y: -66 }, handL: "open", handR: "open", legL: { x: -14, y: 58 }, legR: { x: -24, y: 56 } })],
      [b("faceplant"), { eyeL: { open: 0 }, eyeR: { open: 0 }, mouth: "wavy" }, "hold"],
      [b("dizzy"), merge(X("dizzy"), { armL: { x: -34, y: 50 }, armR: { x: 30, y: 52 }, handL: "ball", handR: "ball", legL: { x: 26, y: 2 }, legR: { x: 38, y: 4 } }), "hold"],
      [b("shake"), {}],
      [b("shake") + 0.5, merge(X("angry"), { spiral: 0, eyeL: { lid: 0.2 }, eyeR: { lid: 0.3 } })],
      [b("shake") + 0.9, merge(X("think"), { facing: 1 }), "hold"],
    ]);
  }
  const p = TR.s5(t);
  const P = pathX([
    [go, 1322], [run0, 1322], [b("skid") - 0.05, 2000, E.inSine], [b("skid") + 0.7, 2080, E.outCubic],
    [b("back"), 2080], [b("jump"), 880, E.inSine], [b("jump") + 0.5, 650, E.linear], [b("dive"), 600, E.linear],
  ], t);
  let x = P.x, y = gy(P.x);
  const runAmt = t < b("skid") ? pulse(run0 - 0.05, run0 + 0.1, b("skid") - 0.1, b("skid"), t)
    : pulse(b("back") - 0.02, b("back") + 0.1, b("jump") - 0.02, b("jump"), t) + pulse(b("jump") + 0.48, b("jump") + 0.52, b("dive") - 0.05, b("dive"), t);
  gait(p, P.dist, 1, runAmt);
  p.blur = runAmt * 14;
  // leap over the rock
  if (t > b("jump") && t < b("jump") + 0.5) { const u = (t - b("jump")) / 0.5; p.hop = -Math.sin(u * Math.PI) * 112; }
  if (t > b("jump") + 0.5) p.squash += 0.2 * Math.max(0, spring("jiggle", t - b("jump") - 0.5));
  Object.assign(p, { x, y, scale: PK_SCALE });
  // dive → face-plant (rotate the whole body around the head)
  if (t >= b("dive") && t < b("dizzy")) {
    const d0 = b("dive"), d1 = b("faceplant");
    const start = headCenter(Object.assign(clone(p), { x: 600, y: gy(600) }));
    const end = [FACE_X, gy(FACE_X) - 42];
    let hx, hy, rot;
    if (t < d1) {
      const u = (t - d0) / (d1 - d0);
      hx = lerp(start.x, end[0], u); hy = lerp(start.y, end[1], u) - Math.sin(u * Math.PI) * 70;
      rot = -1.45 * E.outCubic(clamp(u * 1.6));
    } else {
      hx = end[0]; hy = end[1];
      rot = -1.45 - 0.62 * spring("bouncy", (t - d1) * 0.8);
      // legs kick in the air
      const k = Math.sin((t - d1) * 30) * 10 * (1 - smooth(d1, d1 + 0.5, t));
      p.legL.x += k; p.legR.x -= k;
    }
    p.x = hx; p.y = hy + 163 * PK_SCALE; p.hop = 0;
    p.rot = rot; p.pivotX = hx; p.pivotY = hy;
    p.blur = 0;
    p.shadow = 0;
  }
  // sitting dizzy, then shaking it off and walking to the rock
  if (t >= b("dizzy")) {
    const sitX = 545;
    p.x = sitX; p.y = gy(sitX); p.facing = -1;
    const up = smooth(b("shake") + 0.55, b("shake") + 0.85, t);
    p.sit = lerp(56, 0, up);
    p.legL = mix(p.legL, { x: -4, y: 62, bend: 1 }, up);
    p.legR = mix(p.legR, { x: 4, y: 62, bend: 1 }, up);
    if (t < b("dizzy") + 0.25) p.squash += 0.3 * spring("jiggle", t - b("dizzy"));
    p.spiralPhase = t * 9;
    if (t > b("shake") && t < b("shake") + 0.55) p.headTilt += Math.sin((t - b("shake")) * 55) * 0.22;
    // to the rock
    const w0 = b("shake") + 0.85, w1 = sceneStart("s6_idea") - 0.15;
    if (t > w0) {
      p.facing = 1;
      const Q = pathX([[w0, sitX], [w1, ROCK_X - 6, E.inOutSine]], t);
      p.x = Q.x; p.y = gy(Q.x);
      const a = pulse(w0, w0 + 0.1, w1 - 0.2, w1, t);
      gait(p, Q.dist, 0.2, a);
      // hop up onto the rock and sit
      const hs = w1 - 0.2;
      if (t > hs) {
        const u = clamp((t - hs) / 0.3);
        p.sit = lerp(0, 14, u);
        p.legL = mix(p.legL, { x: 20, y: 46, bend: 1 }, u);
        p.legR = mix(p.legR, { x: 26, y: 47, bend: 1 }, u);
      }
    }
  }
  return finishPK(p, t, 3.3);
}

function bugS5(t) {
  const b = (n) => B("s5_chase", n);
  const stop = b("bug_stop");
  let x, y, facing = 1, walk = 0, legPhase = 0, hop = 0, rot = 0, squash = 0, extra = { lid: 0.5, mood: "mischief" };
  if (t < stop) return bugS4(t);
  const runL0 = b("back") - 0.15;
  if (t < runL0) {
    x = 2000; y = gy(x);
    squash = 0.25 * Math.max(0, spring("jiggle", t - stop));
    facing = t > b("turn") - 0.2 ? -1 : 1;
    extra.tongue = pulse(b("turn") - 0.1, b("turn"), runL0 - 0.15, runL0, t);
  } else if (t < b("dive") + 0.05) {
    const P = pathX([[runL0, 2000], [b("dive") + 0.05, 520, E.linear]], t);
    x = P.x; y = gy(x); facing = -1; walk = 1; legPhase = P.dist / 6;
    // hop over the rock
    if (x < ROCK_X + 110 && x > ROCK_X - 110) { const u = (ROCK_X + 110 - x) / 220; hop = -Math.sin(u * Math.PI) * 95; }
  } else {
    // sidestep: jump over the diving hero, then run back to the tree
    const j0 = b("dive") + 0.05, j1 = b("faceplant") + 0.25;
    if (t < j1) {
      const u = (t - j0) / (j1 - j0);
      x = lerp(520, 700, u); y = gy(x); hop = -Math.sin(u * Math.PI) * 190; rot = u * TAU; facing = -1;
    } else {
      const giggleEnd = b("dizzy") + 0.4;
      if (t < giggleEnd) {
        x = 700; y = gy(x); facing = -1;
        extra.tongue = 1; hop = -Math.abs(Math.sin(t * 18)) * 6;
      } else {
        const climb0 = b("shake") - 0.4;
        if (t < climb0) {
          const P = pathX([[giggleEnd, 700], [climb0, 1420, E.inOutSine]], t);
          x = P.x; y = gy(x); facing = 1; walk = 1; legPhase = P.dist / 6;
        } else {
          const u = clamp((t - climb0) / 1.3);
          const yy = lerp(gy(1420) - 4, 560, clamp(u / 0.7));
          facing = -1;
          if (u < 0.7) { x = trunkRight(yy); y = yy; rot = Math.PI / 2; }
          else { const v = (u - 0.7) / 0.3; x = lerp(trunkRight(560), BRANCH.x, v); y = lerp(560, BRANCH.y, v); rot = lerp(Math.PI / 2, 0.12, v); }
          walk = u < 1 ? 1 : 0; legPhase = t * 26;
        }
      }
    }
  }
  return finishBug(bugAt(x, y, { facing, walk, legPhase, hop, rot, squash, ...extra, antenna: wander(t, 5, 3) * 0.8 }), t);
}

function s5(S, t) {
  const b = (n) => B("s5_chase", n);
  const p = pkS5(t), bug = bugS5(t);
  S.pk = p; S.bug = bug; bug.z = 0;
  // speed trails
  const runAmt = clamp(p.blur / 14);
  if (runAmt > 0.2 && !p.rot) {
    for (let k = 1; k <= 3; k++) {
      const g = pkS5(t - k * 0.035);
      if (g.rot) continue;
      g.alpha = 0.22 / k * runAmt;
      g.shadow = 0;
      S.pkGhosts.push(g);
    }
    S.props.mid.push({ kind: "speed", x: p.x, y: p.y, dir: p.facing, a: runAmt });
  }
  const follow = clamp(p.x, 700, 1900);
  const cam = camTrack([
    [b("go"), 1450, 660, 1.15],
    [b("go") + 0.6, 1560, 640, 1.08],
    [b("bug_stop"), 1900, 640, 1.08, E.inOutSine],
    [b("skid") + 0.4, 1960, 650, 1.2],
    [b("turn") + 0.2, 1900, 640, 1.22],
    [b("back") + 0.4, 1600, 620, 1.0, E.inSine],
    [b("jump") - 0.2, 980, 620, 1.0, E.linear],
    [b("jump") + 0.4, 760, 640, 1.05],
    [b("faceplant") + 0.05, 600, 690, 1.3, E.outCubic],
    [b("dizzy") + 0.2, 560, 710, 1.6, E.inOutSine],
    [b("shake") + 0.4, 580, 710, 1.55],
    [sceneStart("s6_idea"), 690, 700, 1.6, E.inOutSine],
  ])(t);
  const [sx, sy] = shakeAt(t, [[b("skid"), 4], [b("jump") + 0.5, 6], [b("faceplant"), 22, 6]]);
  Object.assign(S.cam, cam, { sx, sy });
  S.zones.push({ x: bug.x, y: bug.y - 20 + bug.hop, r: 60, s: 0.16 });
  // dizzy stars orbiting the head
  if (t > b("dizzy") && t < b("shake") + 0.5) {
    const hc = headCenter(p);
    const a = smooth(b("dizzy"), b("dizzy") + 0.2, t) * (1 - smooth(b("shake") + 0.1, b("shake") + 0.5, t));
    for (const front of [false, true]) (front ? S.props.front : S.props.mid).push({ kind: "stars", x: hc.x, y: hc.y - 70 * PK_SCALE, rx: 78 * PK_SCALE, ry: 18 * PK_SCALE, s: PK_SCALE, alpha: a, front });
  }
  if (!p.rot) S.ui.bubbles.pinkhiao = pkBubbleAnchor(S, p);
  S.ui.bubbles.bug = bugBubbleAnchor(S, bug);
}

// ---------------------------------------------------------------- scene 6 --
const CAGE_X = 1000;
const PK6_X = 820;
function pkS6(t) {
  const b = (n) => B("s6_idea", n);
  if (!TR.s6) {
    TR.s6 = track(merge(defaultPose(), X("think", {
      facing: 1, sit: 14, legL: { x: 20, y: 46 }, legR: { x: 26, y: 47 },
      armR: { x: -13, y: -8 }, handR: "fist", armL: { x: 22, y: 26 }, handL: "ball", lookX: 0.6, lookY: -0.7, headTilt: 0.08,
    })), [
      [b("think"), {}],
      [b("bulb"), {}, "hold"],
      [b("bulb") + 0.12, merge(X("shock"), { eyeL: { size: 1.12, brow: 1.6 }, mouth: "grin", armR: { x: 30, y: -40 }, handR: "point", headTilt: 0, lookY: -1, lookX: 0 }), E.outBack],
      [b("stand"), {}],
      [b("stand") + 0.35, merge(X("smug"), { sit: 0, legL: { x: -3, y: 62 }, legR: { x: 3, y: 62 }, armL: { x: -6.5, y: 37 }, armR: { x: 6.5, y: 37 }, handR: "ball", lookX: 0.6, lookY: 0, headTurn: 0.2 })],
      [b("panel5"), {}],
      [b("panel5") + 0.3, { armR: { x: 38, y: -52 }, handR: "point", lookX: 0.6, lookY: -0.6 }, E.outBack],
      [b("throw") - 0.35, {}],
      [b("throw") - 0.12, { armR: { x: -40, y: 6 }, handR: "open", lean: -0.12 }, E.outCubic],
      [b("throw") + 0.05, { armR: { x: 62, y: -50 }, lean: 0.14, lookX: 1, lookY: -0.6 }, E.outCubic],
      [b("throw") + 0.5, { lean: 0.04 }],
      [b("clamp"), {}],
      [b("clamp") + 0.3, merge(X("happy"), { armR: { x: 10, y: 60 }, handR: "fist", armL: { x: -10, y: 60 }, handL: "fist", lookX: 0.8 })],
      [b("gotcha"), {}],
      [b("gotcha") + 0.15, { armR: { x: 20, y: -74 }, handR: "fist", lean: -0.05 }, E.outBack],
      [b("gotcha") + 1.4, {}],
      [b("gotcha") + 1.8, merge(X("smug"), { armR: { x: 6.5, y: 37 }, armL: { x: -6.5, y: 37 }, handR: "ball", handL: "ball", lean: 0, lookX: 0.7, lookY: 0.2, headTurn: 0.15 })],
    ]);
  }
  const p = TR.s6(t);
  const P = pathX([[b("stand"), ROCK_X - 6], [b("stand") + 0.4, PK6_X, E.inOutSine]], t);
  Object.assign(p, { x: P.x, y: gy(P.x), scale: PK_SCALE });
  if (t > b("stand") && t < b("stand") + 0.4) p.hop = -Math.sin((t - b("stand")) / 0.4 * Math.PI) * 40;
  if (t < b("bulb")) { p.legR.y -= Math.max(0, Math.sin(t * 13)) * 5; }  // tapping foot
  if (t > b("bulb")) p.hop += -14 * Math.max(0, spring("jiggle", t - b("bulb")));
  if (t > b("gotcha")) p.hop += -30 * Math.max(0, spring("jiggle", (t - b("gotcha")) * 0.7));
  return finishPK(p, t, 4.4);
}

function cagePath(t) {
  const c = B("s6_idea", "clamp"), land = c + 0.95;
  if (t < c + 0.25) return { x: BRANCH.x, y: BRANCH.y, rot: 0 };
  if (t < land) {
    const u = (t - c - 0.25) / (land - c - 0.25);
    return { x: lerp(BRANCH.x, CAGE_X, E.inOutSine(u)), y: lerp(BRANCH.y, gy(CAGE_X), E.inQuad(u)) - Math.sin(u * Math.PI) * 120, rot: Math.sin(u * Math.PI) * 0.4 };
  }
  return { x: CAGE_X, y: gy(CAGE_X), rot: 0, landed: t - land };
}

function bugS6(t) {
  const b = (n) => B("s6_idea", n);
  const c = b("clamp");
  if (t < c) {
    const nib = Math.max(0, Math.sin(t * 9)) * 0.12;
    return finishBug(bugAt(BRANCH.x, BRANCH.y, { rot: 0.12, squash: nib, lid: 0.5, lookX: -0.6, lookY: 0.6, antenna: wander(t, 1, 2) * 0.6 }), t);
  }
  const cp = cagePath(t);
  const shocked = { mood: "shock", eyeSize: 1.25, lid: 0, tremble: 0.6 };
  const bb = bugAt(cp.x, cp.y, { rot: cp.rot, ...shocked, antenna: spring("antenna", t - c) });
  if (cp.landed !== undefined) { bb.squash = 0.3 * Math.max(0, spring("jiggle", cp.landed)); bb.mood = cp.landed > 0.5 ? "sad" : "shock"; }
  return finishBug(bb, t);
}

function bracesFor(t, bug) {
  const b = (n) => B("s6_idea", n);
  const th = b("throw"), c = b("clamp");
  if (t < th) return null;
  const size = 150;
  const handX = PK6_X + 60, handY = gy(PK6_X) - 230;
  const close = (bx, by) => ({ l: { x: bx - 66, y: by - 32 }, r: { x: bx + 66, y: by - 32 } });
  if (t < c) {
    const u = (t - th) / (c - th);
    const tgt = close(bug.x, bug.y);
    const arc = (s) => ({
      x: lerp(handX, tgt[s].x + (s === "l" ? -60 : 60) * (1 - u), E.inOutSine(u)),
      y: lerp(handY, tgt[s].y, u) - Math.sin(u * Math.PI) * (s === "l" ? 220 : 160),
      rot: (1 - u) * (s === "l" ? -TAU * 1.5 : TAU * 1.5), s: 0.6 + 0.4 * u, a: 1,
    });
    return { l: arc("l"), r: arc("r"), size, glow: 1, label: 0, cx: bug.x, cy: bug.y - 32 };
  }
  const k = spring("bouncy", t - c);
  const pos = close(bug.x, bug.y);
  return {
    l: { ...pos.l, rot: 0, s: 0.85 + 0.15 * k, a: 1 }, r: { ...pos.r, rot: 0, s: 0.85 + 0.15 * k, a: 1 },
    size, glow: 0.5 + 0.5 * Math.exp(-(t - c) * 3), label: smooth(c + 0.2, c + 0.6, t), cx: bug.x, cy: bug.y - 32,
  };
}

function s6(S, t) {
  const b = (n) => B("s6_idea", n);
  const p = pkS6(t), bug = bugS6(t);
  S.pk = p; S.bug = bug; bug.z = 2;
  const cam = camTrack([
    [b("think"), 700, 700, 1.6],
    [b("bulb") - 0.4, 730, 690, 1.68],
    [b("stand") + 0.2, 830, 680, 1.45],
    [b("panel5") + 0.3, 960, 640, 1.22, E.inOutSine],
    [b("throw"), 1000, 610, 1.15],
    [b("clamp"), 1180, 560, 1.12, E.inOutSine],
    [b("clamp") + 0.4, 1170, 570, 1.15],
    [b("clamp") + 1.1, 950, 650, 1.3, E.inOutSine],
    [b("gotcha") + 0.6, 920, 660, 1.42],
    [sceneStart("s7_heart"), 940, 660, 1.5],
  ])(t);
  const [sx, sy] = shakeAt(t, [[b("clamp"), 7], [b("clamp") + 0.95, 6]]);
  Object.assign(S.cam, cam, { sx, sy });
  // lightbulb moment
  if (t > b("bulb") - 0.05 && t < b("panel5") + 0.3) {
    const hc = headCenter(p);
    const s = spring("bouncy", t - b("bulb")) * (1 - E.inBack(clamp((t - b("panel5") + 0.1) / 0.3)));
    S.props.top.push({ kind: "bulb", x: hc.x + 10, y: hc.y - 120 * PK_SCALE, s: s * 1.1, alpha: 1, on: smooth(b("bulb") + 0.1, b("bulb") + 0.2, t) });
  }
  // thinking: "..." dots float up (drawn as small circles)
  const br = bracesFor(t, bug);
  if (br) S.props.front.push({ kind: "braces", ...br });
  if (t < b("clamp")) S.zones.push({ x: bug.x - 20, y: bug.y - 20, r: 60, s: 0.16 + 0.1 * Math.max(0, Math.sin(t * 9)) });
  S.ui.bubbles.pinkhiao = pkBubbleAnchor(S, p);
  // try/catch panel above the raised hand
  const pn = D.tl.panels.find((x) => x.grp === "p5");
  if (t > pn.t - 0.4 && t < pn.close + 0.5) {
    const h = handPos(p, 1);
    const [hx, hy] = toScreen(S.cam, h.x, h.y);
    const [tx, ty] = toScreen(S.cam, BRANCH.x, BRANCH.y - 40);
    S.ui.panelAnchors.p5 = { x: hx, y: hy, side: 1, tx, ty };
  }
}

// ---------------------------------------------------------------- scene 7 --
function pkS7(t) {
  const b = (n) => B("s7_heart", n);
  if (!TR.s7) {
    TR.s7 = track(merge(defaultPose(), X("smug", { facing: 1, lookX: 0.8, lookY: 0.3, headTurn: 0.15 })), [
      [b("cage"), {}],
      [b("panel6") - 0.3, {}],
      [b("panel6"), merge(X("angry"), { armR: { x: 36, y: -50 }, handR: "point", lookX: 0.6, lookY: -0.5 }), E.outBack],
      [b("hesitate"), {}],
      [b("hesitate") + 0.5, { armR: { x: 56, y: -40 }, lookX: 1, lookY: 0.3, eyeL: { lid: 0.1, lidAngle: 0.1 } }, E.inOutSine],
      [b("hesitate") + 1.4, { eyeL: { lid: 0.2, lidAngle: -0.2, brow: 0.6 }, eyeR: { lid: 0.3, lidAngle: -0.2 }, mouth: "flat" }],
      [b("soften"), {}],
      [b("soften") + 0.5, merge(X("soft"), { armR: { x: 40, y: -30 }, headTilt: 0.1, lookX: 1, lookY: 0.4 })],
      [b("erase"), {}],
      [b("erase") + 0.2, { armR: { x: 34, y: -50 }, headTilt: 0.04 }],
      [b("retype"), {}],
      [b("retype") + 0.3, merge(X("gentle"), { lookX: 0.6, lookY: -0.5 })],
      [b("transform") - 0.15, {}],
      [b("transform"), { armR: { x: 62, y: -44 }, lean: 0.08 }, E.outCubic],
      [b("transform") + 0.15, merge(X("shock"), { lean: -0.08, armR: { x: 10, y: 60 }, handR: "open", armL: { x: -10, y: 60 }, handL: "open", lookX: 0.8, lookY: -0.6 }), E.outBack],
      [b("heal") - 0.4, {}],
      [b("heal"), merge(X("happy"), { lean: 0, lookY: -0.9, headTilt: -0.06 })],
      [b("heal") + 0.4, { headTurn: -0.3, lookX: -1 }],
      [b("feature") - 0.2, merge(X("gentle"), { headTurn: 0.2, lookX: 0.5, lookY: -0.8, armR: { x: 6.5, y: 37 }, armL: { x: -6.5, y: 37 }, handR: "ball", handL: "ball" })],
      [b("feature") + 2.6, { lookX: -0.5, lookY: -0.9 }],
    ]);
  }
  const p = TR.s7(t);
  Object.assign(p, { x: PK6_X + 20, y: gy(PK6_X + 20), scale: PK_SCALE });
  // the hovering finger trembles
  const hes = pulse(b("hesitate") + 0.5, b("hesitate") + 0.6, b("soften"), b("soften") + 0.3, t);
  p.armR.x += Math.sin(t * 40) * 1.6 * hes;
  p.sweat = hes;
  if (t > b("soften") && t < b("soften") + 0.8) p.bob += Math.sin((t - b("soften")) / 0.8 * Math.PI) * 4; // a sigh
  return finishPK(p, t, 5.5);
}

function fireflyPath(t) {
  // the bug-turned-firefly after the transformation
  const T = times();
  const tr = T.transform;
  const start = [CAGE_X, gy(CAGE_X)];
  const rise = clamp((t - tr - 0.4) / 1.2);
  const hx = lerp(start[0], 960 + Math.sin(t * 1.3) * 90, E.inOutSine(rise));
  const hy = lerp(start[1], gy(960) - 330 + Math.sin(t * 2.1) * 28, E.inOutSine(rise));
  return [hx, hy];
}

function bugS7(t) {
  const b = (n) => B("s7_heart", n);
  const tr = b("transform");
  if (t < tr) {
    const sad = { mood: "sad", tremble: 1, tear: smooth(b("cage") + 0.4, b("cage") + 1.2, t), lid: 0, lookX: -0.8, lookY: -0.3 };
    const bb = bugAt(CAGE_X, gy(CAGE_X), sad);
    for (const ts of [b("cage") + 1.6, b("hesitate") + 1.3]) if (t > ts) bb.squash += 0.15 * Math.max(0, spring("jiggle", t - ts));
    if (t > b("retype")) { bb.mood = "mischief"; bb.lid = 0; bb.tear = 1 - smooth(b("retype"), b("retype") + 0.8, t); bb.tremble = 0.3; bb.lookY = -0.6; }
    return finishBug(bb, t);
  }
  const [x, y] = fireflyPath(t);
  const glow = smooth(tr, tr + 0.7, t), wings = smooth(tr + 0.4, tr + 1.0, t);
  return finishBug(bugAt(x, y, {
    glow, wings, wingPhase: t * 38, mood: "mischief", lid: 0, eyeSize: 1.1, lookX: -0.6, lookY: 0.2,
    facing: Math.cos(t * 1.3) > 0 ? 1 : -1, rot: Math.sin(t * 2.1) * 0.15, antenna: wander(t, 2, 3) * 0.7, scale: BUG_SCALE * lerp(1, 0.85, glow),
  }), t);
}

function s7(S, t) {
  const b = (n) => B("s7_heart", n);
  const T = times();
  const p = pkS7(t), bug = bugS7(t);
  S.pk = p; S.bug = bug; bug.z = 2;
  const cam = camTrack([
    [b("cage"), CAGE_X - 20, gy(CAGE_X) - 82, 2.25],
    [b("panel6") - 0.6, CAGE_X - 30, gy(CAGE_X) - 90, 2.35],
    [b("panel6") + 0.1, 930, 650, 1.42, E.inOutCubic],
    [b("hesitate") + 0.3, 900, 640, 1.55],
    [b("soften"), 870, 650, 1.85, E.inOutSine],
    [b("erase") + 0.2, 880, 640, 1.7],
    [b("retype") + 0.3, 930, 640, 1.42],
    [b("transform"), 950, 640, 1.38],
    [b("heal") - 0.2, 960, 600, 1.2],
    [b("heal") + 1.6, 1080, 540, 0.98, E.inOutSine],
    [b("feature") + 0.5, 1000, 600, 1.18],
    [sceneStart("s8_finale"), 1020, 580, 1.08],
  ])(t);
  const [sx, sy] = shakeAt(t, [[b("transform"), 8]]);
  Object.assign(S.cam, cam, { sx, sy });
  // the cage of braces, then it bursts open
  const tr = b("transform");
  if (t < tr + 0.8) {
    const k = clamp((t - tr) / 0.8);
    const bx = CAGE_X, by = gy(CAGE_X) - 32;
    S.props.front.push({
      kind: "braces", size: 150, glow: 0.35 + 0.65 * k, label: 1 - smooth(tr - 0.2, tr, t), cx: bx, cy: by,
      l: { x: bx - 66 - 260 * E.outCubic(k), y: by - 120 * k, rot: -k * 2.5, s: 1, a: 1 - k },
      r: { x: bx + 66 + 260 * E.outCubic(k), y: by - 110 * k, rot: k * 2.5, s: 1, a: 1 - k },
    });
  }
  S.fx.uFlash = 0.55 * Math.exp(-Math.max(0, t - tr) * 5) * (t > tr ? 1 : 0);
  // healing wave from the firefly
  if (t > T.heal) {
    const [fx, fy] = fireflyPath(T.heal);
    S.healWorld = { x: fx, y: fy, r: E.outCubic(clamp((t - T.heal) / 1.6)) * 2.4, s: 1 - smooth(T.heal + 1.0, T.heal + 1.8, t) };
  }
  if (bug.glow > 0.3) S.props.top.push({ kind: "firefly", x: bug.x - 26 * bug.scale * bug.facing, y: bug.y - 14 * bug.scale, size: 6, a: bug.glow, pulse: 0.3 });
  S.ui.bubbles.pinkhiao = pkBubbleAnchor(S, p);
  S.ui.bubbles.bug = bugBubbleAnchor(S, bug);
  if (t < b("transform")) {
    // caged: speak from beside the right brace, clear of the "catch (bug)" label
    const [ax, ay] = toScreen(S.cam, CAGE_X + 118, gy(CAGE_X) - 96);
    S.ui.bubbles.bug = { x: ax, y: ay };
  }
  const h = handPos(p, 1);
  const [hx, hy] = toScreen(S.cam, h.x, h.y);
  const [tx, ty] = toScreen(S.cam, CAGE_X, gy(CAGE_X) - 30);
  if (t < b("transform") + 1) S.ui.panelAnchors.p6 = { x: hx, y: hy, side: 1, tx, ty };
}

// ---------------------------------------------------------------- scene 8 --
const SIT_X = 1300;
function phinState(t) {
  const b = (n) => B("s8_finale", n);
  const build = clamp((t - b("summon") - 0.1) / 1.1);
  const fade = 1 - smooth(b("rise"), b("rise") + 0.5, t);
  const vib = [0, 0, 0];
  for (const n of D.phin) {
    const d = t - n.t;
    if (d >= 0 && d < 0.6) vib[n.midi % 3] = Math.max(vib[n.midi % 3], Math.exp(-d * 7));
  }
  return { build, a: fade * (build > 0 ? 1 : 0), vib };
}

function strum(t) {
  // last phin note onset → strumming hand flick
  let v = 0, pitch = 0;
  for (const n of D.phin) {
    const d = t - n.t;
    if (d >= 0 && d < 0.35) { v = Math.max(v, Math.exp(-d * 12)); pitch = n.midi; }
  }
  return { v, pitch };
}

function pkS8(t) {
  const b = (n) => B("s8_finale", n);
  const sitT = b("sit") + 1.1;
  if (!TR.s8) {
    const play = { armL: { x: 24, y: 28 }, armR: { x: 52, y: -6 }, handL: "ball", handR: "ball" };
    TR.s8 = track(merge(defaultPose(), X("gentle", { facing: 1, lookY: -0.8, lookX: 0.3 })), [
      [b("night"), {}],
      [b("sit"), merge(X("smug"), { lookY: 0, lookX: 0.6, headTurn: 0.2 })],
      [sitT, { headTurn: 0, lookX: 0 }],
      [sitT + 0.4, { sit: 58, legL: { x: 30, y: 2 }, legR: { x: 42, y: 4 }, lean: -0.05 }, E.outCubic],
      [b("summon") - 0.1, {}],
      [b("summon") + 0.1, { armR: { x: 44, y: -40 }, handR: "snap" }, E.outCubic],
      [b("summon") + 0.5, merge(X("curious"), play)],
      [b("play"), merge(X("closed"), { mouth: "smile", ...play })],
      [b("heart"), {}],
      [b("heart") + 0.3, merge(X("shock"), { eyeL: { pupil: 0.8 }, mouth: "o", lookY: -1, lookX: -0.4, ...play })],
      [b("heart") + 1.4, merge(X("gentle"), { lookY: -1, lookX: -0.4, ...play })],
      [b("rise"), {}],
      [b("rise") + 0.6, merge(X("smug"), { sit: 0, legL: { x: -3, y: 62 }, legR: { x: 3, y: 62 }, lean: 0, armL: { x: -12, y: 70 }, armR: { x: 12, y: 70 }, lookY: 0, lookX: 0 })],
      [b("pose"), {}],
      [b("pose") + 0.3, merge(X("smug"), { armL: { x: -6.5, y: 37 }, armR: { x: 6.5, y: 37 }, lean: -0.04, eyeL: { brow: 1.25 } }), E.outBack],
      [b("wink"), {}, "hold"],
      [b("wink") + 0.1, X("wink", { armL: { x: -6.5, y: 37 }, armR: { x: 6.5, y: 37 }, lean: -0.04 }), E.outBack],
    ]);
  }
  const p = TR.s8(t);
  const P = pathX([[b("sit") - 0.05, PK6_X + 20], [sitT, SIT_X, E.inOutSine]], t);
  Object.assign(p, { x: P.x, y: gy(P.x), scale: PK_SCALE });
  gait(p, P.dist, 0, pulse(b("sit"), b("sit") + 0.15, sitT - 0.15, sitT, t));
  if (t > b("sit") && t < sitT) p.headTurn = 0.3;
  // playing the phin
  const ph = phinState(t);
  if (ph.a > 0.01) {
    const s = strum(t);
    if (t > b("play")) {
      p.armL.y += -10 * s.v;                  // strum flick
      p.armR.x += ((s.pitch % 5) - 2) * 3;    // fretting hand slides with the melody
      p.headTilt += Math.sin((t - b("play")) * Math.PI / 0.6) * 0.05;  // nod on the beat (100 BPM)
    }
    p.held = (ctx) => {
      ctx.translate(-14, -50);
      ctx.rotate(-0.42);
      ctx.scale(0.47, 0.47);
      phinShape(ctx, ph, t);
    };
  }
  if (t > b("pose")) p.hop += -8 * Math.max(0, spring("jiggle", t - b("pose") - 0.1));
  finishPK(p, t, 6.6);
  if (t > b("play") && t < b("heart")) { p.eyeL.open = 0; p.eyeR.open = 0; }
  return p;
}

// where the fireflies draw their heart: the C emitter's own parameters (SQL → C → JSON)
const heartParams = () => D.pmeta.systems.find((s) => s.name === "fireflies").params;

function bugS8(t) {
  const b = (n) => B("s8_finale", n);
  const p = pkS8(t);
  const hc = headCenter(p);
  // hovers around his head; joins the heart; comes back for the wink
  let x = hc.x + 110 + Math.sin(t * 1.7) * 50, y = hc.y - 120 + Math.sin(t * 2.6) * 26;
  const T0 = sceneStart("s8_finale");
  const [fx0, fy0] = fireflyPath(T0);
  const k0 = smooth(T0, T0 + 1.5, t);
  x = lerp(fx0, x, k0); y = lerp(fy0, y, k0);
  const HP = heartParams();
  const hk = pulse(b("heart") - 0.4, b("heart") + 0.4, HP.heart_off - 0.2, HP.heart_off + 0.6, t);
  x = lerp(x, HP.heart_x, hk); y = lerp(y, HP.heart_y + 4 * HP.heart_s, hk);
  return finishBug(bugAt(x, y, {
    glow: 1, wings: 1, wingPhase: t * 38, mood: "mischief", lid: 0, eyeSize: 1.1, lookX: -0.5, lookY: 0.3,
    facing: Math.cos(t * 1.7) > 0 ? -1 : 1, rot: Math.sin(t * 2.6) * 0.15, antenna: wander(t, 4, 3) * 0.7, scale: BUG_SCALE * 0.85,
  }), t);
}

function s8(S, t) {
  const b = (n) => B("s8_finale", n);
  const p = pkS8(t), bug = bugS8(t);
  S.pk = p; S.bug = bug; bug.z = 2;
  const cam = camTrack([
    [b("night"), 1020, 580, 1.08],
    [b("sit") + 0.6, 1150, 600, 1.12],
    [b("summon"), 1250, 640, 1.38, E.inOutSine],
    [b("play") + 0.5, 1260, 640, 1.42],
    [b("heart") - 0.3, 1250, 630, 1.3],
    [b("heart") + 0.9, 1160, 470, 0.96, E.inOutSine],
    [b("rise") + 0.4, 1170, 490, 0.98],
    [b("rise") + 1.4, 1280, 640, 1.35, E.inOutSine],
    [b("pose") + 0.3, 1300, 660, 1.62, E.inOutSine],
    [b("iris"), 1300, 670, 1.75],
  ])(t);
  Object.assign(S.cam, cam);
  if (bug.glow > 0.3) S.props.top.push({ kind: "firefly", x: bug.x - 26 * bug.scale * bug.facing, y: bug.y - 14 * bug.scale, size: 6, a: 1, pulse: strum(t).v * 0.6 });
  // musical glyphs float up from the phin while he plays
  const notes = [];
  for (const n of D.phin) {
    const d = t - n.t;
    if (d < 0 || d > 1.6) continue;
    const hc = headCenter(p);
    notes.push({ ch: n.midi % 2 ? "♪" : "♫", x: hc.x - 80 + (n.midi % 7) * 14 + Math.sin(d * 4 + n.midi) * 16, y: hc.y + 60 - d * 140, a: (1 - d / 1.6) * 0.9, col: "#f6ffb0" });
  }
  if (notes.length) S.props.top.push({ kind: "notes", list: notes });
  // faint heart trace under the fireflies
  const HP = heartParams();
  const hk = pulse(b("heart"), b("heart") + 0.6, HP.heart_off - 0.6, HP.heart_off + 0.2, t);
  if (hk > 0) S.props.back.push({ kind: "heart", x: HP.heart_x, y: HP.heart_y, s: HP.heart_s, a: hk });
  // the Lua panel
  const pn = D.tl.panels.find((x) => x.grp === "p7");
  if (t > pn.t - 0.4 && t < pn.close + 0.5) {
    const h = handPos(p, 1);
    const [hx, hy] = toScreen(S.cam, h.x, h.y);
    const [tx, ty] = toScreen(S.cam, p.x, p.y - 60);
    S.ui.panelAnchors.p7 = { x: hx - 60, y: hy - 40, side: -1, tx, ty };
  }
  // iris-out on his head (with the firefly inside)
  const ti = b("iris");
  if (t > ti) {
    const hc = headCenter(p);
    const u = t - ti;
    const r = u < 0.6 ? lerp(1.6, 0.16, E.inOutCubic(u / 0.6)) : u < 0.95 ? 0.16 : lerp(0.16, 0, E.inCubic(clamp((u - 0.95) / 0.35)));
    S.irisWorld = { x: hc.x + 20, y: hc.y - 10, r };
  }
  S.ui.bubbles.pinkhiao = pkBubbleAnchor(S, p);
}

// ---------------------------------------------------------------- scene 9 --
function s9(S, t) {
  const b = (n) => B("s9_end", n);
  S.world.on = false;
  S.light = null;
  S.fx.uSkyOn = 0;
  S.ui.end = { t0: b("the_end"), roll: b("roll"), exit: b("exit") };
  const ex = b("exit");
  if (t > ex - 0.05) {
    S.ui.exitTerm = { t, a: 1, rows: [{ t: ex + 0.05, kind: "type", text: "exit", cps: 14 }, { t: ex + 0.55, kind: "out", text: "logout", cps: 0 }, { t: ex + 0.7, kind: "out", text: "[Process completed]", cps: 0 }] };
    S.fx.uCrt = 1;
    S.fx.uCrtOff = smooth(ex + 0.85, ex + 1.35, t);
  }
}

// ------------------------------------------------------------------ frame --
const SCENES = { s1_boot: s1, s2_birth: s2, s3_build: s3, s4_bug: s4, s5_chase: s5, s6_idea: s6, s7_heart: s7, s8_finale: s8, s9_end: s9 };

export function frame(t) {
  tracks();
  const sc = D.tl.scenes.find((s) => t >= s.start && t < s.end) || D.tl.scenes[D.tl.scenes.length - 1];
  const S = baseState(t);
  S.scene = sc.code;
  SCENES[sc.code](S, t);
  finalize(S);
  return S;
}

function finalize(S) {
  const sky = S.sky, cam = S.cam, fx = S.fx;
  // sun & moon drift slightly with the camera (parallax at infinity)
  const px = (cam.x - 960) / W, py = (cam.y - 540) / H;
  sky.uSun = [sky.uSunBase[0] - px * 0.06, sky.uSunBase[1] - py * 0.05];
  sky.uMoon = [sky.uMoonBase[0] - px * 0.03, sky.uMoonBase[1] - py * 0.03];
  const rv = SNAP.revealUV || [0.55, 0.45];
  sky.uReveal = [rv[0], rv[1], sky.revealR];
  // glitch zones world → uv
  const zones = [];
  for (const z of S.zones.slice(0, 6)) {
    const [x, y] = toScreen(cam, z.x, z.y);
    zones.push([x / W, y / H, (z.r * cam.zoom) / H, z.s]);
  }
  while (zones.length < 6) zones.push([0, 0, 0, 0]);
  fx.uZones = zones;
  fx.uSeed = Math.floor(S.t * 15) % 97;
  if (S.irisWorld) {
    const [x, y] = toScreen(cam, S.irisWorld.x, S.irisWorld.y);
    fx.uIris = [x / W, y / H, S.irisWorld.r];
  }
  if (S.healWorld) {
    const [x, y] = toScreen(cam, S.healWorld.x, S.healWorld.y);
    fx.uHeal = [x / W, y / H, S.healWorld.r, S.healWorld.s];
  }
  if (S.scene === "s9_end" || S.scene === "s1_boot") fx.uSkyOn = 0;
}

export function uniforms(S) {
  const s = S.sky;
  return {
    uRes: [W, H], uTime: S.t,
    uSkyA: s.uSkyA, uSkyB: s.uSkyB, uMood: s.uMood, uSun: s.uSun, uSunR: s.uSunR, uSunCol: s.uSunCol, uSunGlow: s.uSunGlow,
    uSunAmt: s.uSunAmt, uMoon: s.uMoon, uMoonAmt: s.uMoonAmt, uStars: s.uStars, uClouds: s.uClouds,
    uCloudLit: s.uCloudLit, uCloudDark: s.uCloudDark, uReveal: s.uReveal,
    ...S.fx,
  };
}
