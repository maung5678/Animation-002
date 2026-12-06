// =============================================================================
//  world.js · JavaScript (Canvas 2D) — paints the world layer.
//  Hills follow the ground profile stored in SQL, the tree is the Scheme
//  L-system laid out by the C++ turtle, colours are Haskell OKLab palettes,
//  particles were simulated in C with the Assembly RNG.  The sky itself is
//  drawn later, in GLSL, behind this layer.
// =============================================================================
import { D, groundY, particles } from "./data.js";
import { clamp, lerp, smooth, hash, TAU, rgbToCss, mixRgb, E, spring, invLerp } from "./math.js";
import { drawPinKhiao, drawBug } from "../rig.js";

export const W = 1920, H = 1080;
export const PK_SCALE = 1.3, TREE_SCALE = 1.45;

const css = (c, a = 1) => rgbToCss(c, a);
const shade = (c, k) => c.map((v) => clamp(v * k));
const toward = (c, d, t) => mixRgb(c, d, t);

// ------------------------------------------------------------------ camera --
export function camTx(cam, p = 1) {
  const z = 1 + (cam.zoom - 1) * p;
  return { z, cx: 960 + (cam.x - 960) * p, cy: 540 + (cam.y - 540) * p };
}
export function applyCam(ctx, cam, p = 1, ox = 0, oy = 0) {
  const { z, cx, cy } = camTx(cam, p);
  ctx.setTransform(1, 0, 0, 1, ox, oy);
  ctx.translate(960 + (cam.sx || 0) * p, 540 + (cam.sy || 0) * p);
  if (cam.rot) ctx.rotate(cam.rot * p);
  ctx.scale(z, z);
  ctx.translate(-cx, -cy);
}
export function toScreen(cam, x, y, p = 1) {
  const { z, cx, cy } = camTx(cam, p);
  let dx = (x - cx) * z, dy = (y - cy) * z;
  if (cam.rot) {
    const c = Math.cos(cam.rot * p), s = Math.sin(cam.rot * p);
    [dx, dy] = [dx * c - dy * s, dx * s + dy * c];
  }
  return [960 + (cam.sx || 0) * p + dx, 540 + (cam.sy || 0) * p + dy];
}
/** world x range visible on a parallax layer */
function visibleX(cam, p, margin = 80) {
  const { z, cx } = camTx(cam, p);
  return [cx - (960 + margin) / z - 40, cx + (960 + margin) / z + 40];
}

// ------------------------------------------------------------- scenery data --
let TREE = null, FLOWERS = null, TUFTS = null, MIDTREES = null;
export const TREE_ROOT = () => [1390, groundY("near", 1390)];

function prepare() {
  if (TREE) return;
  const [rx, ry] = TREE_ROOT();
  const k = TREE_SCALE;
  TREE = {
    segs: D.tree.segments.map(([x0, y0, x1, y1, w, d0, d1, br, depth]) => ({
      x0: rx + x0 * k, y0: ry + y0 * k, x1: rx + x1 * k, y1: ry + y1 * k, w: w * k, d0, d1, depth,
    })),
    leaves: D.tree.leaves.map(([x, y, r, d, br], i) => ({
      x: rx + x * k, y: ry + y * k, r: r * k, d, i,
      kind: hash(i * 3.77 + 1.3) < 0.26 ? "leaf" : "blossom",
      shadeI: Math.floor(hash(i * 1.91 + 0.4) * 3),
      ph: hash(i * 7.13) * TAU,
    })),
  };
  // sprinkle of tiny white blossoms over the crown
  TREE.dots = TREE.leaves.filter((_, i) => i % 5 === 0).map((l, j) => ({
    x: l.x + (hash(j * 4.1) - 0.5) * l.r * 1.2, y: l.y + (hash(j * 8.3) - 0.5) * l.r * 1.1,
    r: 2.6 + hash(j * 2.2) * 2.2, d: l.d, ph: l.ph,
  }));

  FLOWERS = [];
  for (let i = 0; i < 96; i++) {
    const x = 120 + i * 23 + (hash(i * 3.1) - 0.5) * 16;
    if (Math.abs(x - 1390) < 38 || Math.abs(x - 760) < 92 || Math.abs(x - 1640) < 26) continue;
    const front = hash(i * 9.1) > 0.55;
    FLOWERS.push({
      x, front, dy: front ? 34 + hash(i * 6.6) * 110 : hash(i * 6.6) * 10,
      h: 14 + hash(i * 7.7) * 16, r: 6 + hash(i * 5.3) * 4.5, c: (i * 7 + (i >> 2)) % 4,
      ph: hash(i * 2.9) * TAU, seed: i,
    });
  }
  FLOWERS.push({ x: 1640, front: false, dy: 4, h: 34, r: 11, c: 2, ph: 1, seed: 999, special: true });

  TUFTS = [];
  for (let i = 0; i < 180; i++) {
    TUFTS.push({ x: 60 + i * 13 + hash(i * 1.7) * 9, h: 9 + hash(i * 4.4) * 14, ph: hash(i * 3.3) * TAU, dy: hash(i * 5.5) < 0.3 ? 20 + hash(i) * 120 : 0 });
  }
  MIDTREES = [150, 430, 610, 1010, 1180, 1700, 1930, 2250].map((x, i) => ({ x, s: 0.75 + hash(i * 9.9) * 0.55, ph: i * 1.3 }));
}

// ------------------------------------------------------------------ ground --
function groundPath(ctx, layer, cam, p, off, bottom) {
  const [x0, x1] = visibleX(cam, p);
  ctx.beginPath();
  ctx.moveTo(x0, bottom);
  for (let x = x0; x <= x1 + 12; x += 12) ctx.lineTo(x, groundY(layer, x) + off);
  ctx.lineTo(x1 + 12, bottom);
  ctx.closePath();
}

function drawHillLayer(ctx, S, layer, p, fillTop, fillBot, rim, off) {
  const { z, cy } = camTx(S.cam, p);
  const bottom = cy + 560 / z + 400;
  applyCam(ctx, S.cam, p);
  const g0 = groundY(layer, 960) + off;
  const grd = ctx.createLinearGradient(0, g0 - 60, 0, g0 + 340);
  grd.addColorStop(0, css(fillTop));
  grd.addColorStop(1, css(fillBot));
  ctx.fillStyle = grd;
  groundPath(ctx, layer, S.cam, p, off, bottom);
  ctx.fill();
  // sun-lit rim along the crest
  const [x0, x1] = visibleX(S.cam, p);
  ctx.lineWidth = 4;
  ctx.strokeStyle = css(rim, 0.75);
  ctx.beginPath();
  for (let x = x0; x <= x1 + 12; x += 12) {
    const y = groundY(layer, x) + off + 2;
    x === x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawMidTrees(ctx, S, off) {
  const P = S.pal;
  applyCam(ctx, S.cam, 0.6);
  for (const m of MIDTREES) {
    const y = groundY("mid", m.x) + off + 6;
    const s = m.s * 1.0;
    ctx.fillStyle = css(shade(P.trunk[2], 0.8), 0.9);
    ctx.fillRect(m.x - 3 * s, y - 34 * s, 6 * s, 36 * s);
    ctx.fillStyle = css(toward(P.hills[2], P.leaf[1], 0.35));
    ctx.beginPath();
    ctx.arc(m.x, y - 46 * s, 22 * s, 0, TAU);
    ctx.arc(m.x - 13 * s, y - 34 * s, 15 * s, 0, TAU);
    ctx.arc(m.x + 14 * s, y - 36 * s, 16 * s, 0, TAU);
    ctx.fill();
    ctx.fillStyle = css(P.hillRim[2], 0.35);
    ctx.beginPath();
    ctx.arc(m.x - 7 * s, y - 55 * s, 9 * s, 0, TAU);
    ctx.fill();
  }
}

function drawNearGround(ctx, S, off) {
  const P = S.pal, cam = S.cam;
  const { z, cy } = camTx(cam, 1);
  const bottom = cy + 560 / z + 400;
  applyCam(ctx, cam, 1);
  const g0 = groundY("near", 960) + off;
  const grd = ctx.createLinearGradient(0, g0 - 30, 0, g0 + 260);
  grd.addColorStop(0, css(P.grass[0]));
  grd.addColorStop(0.45, css(P.grass[1]));
  grd.addColorStop(1, css(P.grass[2]));
  ctx.fillStyle = grd;
  groundPath(ctx, "near", cam, 1, off, bottom);
  ctx.fill();
  // darker edge line (cartoon ink, soft)
  const [x0, x1] = visibleX(cam, 1);
  ctx.strokeStyle = css(shade(P.grass[2], 0.55), 0.55);
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = x0; x <= x1 + 12; x += 12) {
    const y = groundY("near", x) + off;
    x === x0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  // tufts of grass swaying in the wind
  const wind = S.world.wind ?? 1, t = S.t;
  ctx.lineCap = "round";
  for (const tf of TUFTS) {
    if (tf.x < x0 || tf.x > x1) continue;
    const y = groundY("near", tf.x) + off + tf.dy + 1;
    const sway = Math.sin(t * 1.9 + tf.ph + tf.x * 0.004) * 3.5 * wind;
    ctx.strokeStyle = css(tf.dy ? P.grass[2] : toward(P.grass[0], P.hillRim[2], 0.25), tf.dy ? 0.55 : 0.95);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (const [dx, hk] of [[-4, 0.7], [0, 1], [4, 0.8]]) {
      ctx.moveTo(tf.x + dx, y);
      ctx.quadraticCurveTo(tf.x + dx * 1.3, y - tf.h * hk * 0.6, tf.x + dx * 1.6 + sway * hk, y - tf.h * hk);
    }
    ctx.stroke();
  }
}

// -------------------------------------------------------------------- rock --
export const ROCK_X = 760;
export function rockTop(x = ROCK_X) { return groundY("near", x) - 64; }
function drawRock(ctx, S, s) {
  if (s <= 0.001) return;
  const P = S.pal;
  const x = ROCK_X, y = groundY("near", x) + (S.world.groundOff || 0) + 6;
  applyCam(ctx, S.cam, 1);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const base = toward([0.56, 0.55, 0.62], P.hills[0], 0.35);
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(-78, 0);
    ctx.bezierCurveTo(-86, -40, -52, -74, -8, -72);
    ctx.bezierCurveTo(40, -74, 84, -46, 80, 0);
    ctx.closePath();
  };
  ctx.fillStyle = css(shade(base, 0.8));
  path(); ctx.fill();
  ctx.save(); path(); ctx.clip();
  ctx.fillStyle = css(toward(base, [1, 1, 1], 0.25));
  ctx.beginPath(); ctx.ellipse(-22, -50, 40, 18, -0.2, 0, TAU); ctx.fill();
  ctx.fillStyle = css(shade(base, 0.6));
  ctx.beginPath(); ctx.ellipse(18, 8, 80, 22, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = css(P.hillRim[1], 0.35);
  ctx.beginPath(); ctx.ellipse(-30, -62, 26, 6, -0.25, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#1a1626";
  path(); ctx.stroke();
  // little crack + moss
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(24, -58); ctx.lineTo(16, -44); ctx.lineTo(24, -34); ctx.stroke();
  ctx.fillStyle = css(P.grass[1]);
  ctx.beginPath(); ctx.ellipse(-50, -6, 22, 7, 0.1, 0, TAU); ctx.ellipse(46, -4, 18, 6, -0.1, 0, TAU); ctx.fill();
  ctx.restore();
}

// -------------------------------------------------------------------- tree --
function biteHidden(x, y, W0) {
  // parts of the crown eaten by the bug (between bite and heal)
  if (!W0 || W0.amount <= 0) return false;
  const d = Math.hypot(x - W0.x, y - W0.y);
  return d < W0.r * W0.amount;
}

function drawTree(ctx, S) {
  const T = S.world.tree;
  if (!T || T.growth <= 0) return;
  const P = S.pal, t = S.t, g = T.growth;
  const wf = 0.3 + 0.7 * smooth(0, 1, g);
  const sway = (S.world.wind ?? 1);
  applyCam(ctx, S.cam, 1);
  ctx.lineCap = "round";
  const visible = [];
  for (const s of TREE.segs) {
    if (g <= s.d0) continue;
    const f = clamp((g - s.d0) / Math.max(1e-3, s.d1 - s.d0));
    const mx = (s.x0 + s.x1) / 2, my = (s.y0 + s.y1) / 2;
    if (T.bite && s.depth >= 2 && biteHidden(mx, my, T.bite)) continue;
    // gentle sway grows with height
    const h0 = Math.max(0, (TREE_ROOT()[1] - s.y0) / 700), h1 = Math.max(0, (TREE_ROOT()[1] - s.y1) / 700);
    const sw = Math.sin(t * 0.9 + 0.6) * 5 * sway;
    visible.push([s.x0 + sw * h0 * h0, s.y0, lerp(s.x0, s.x1, f) + sw * h1 * h1, lerp(s.y0, s.y1, f), s.w * wf]);
  }
  const ink = shade(P.trunk[2], 0.55);
  for (const [pass, col, extra] of [[0, ink, 5], [1, P.trunk[1], 0]]) {
    ctx.strokeStyle = css(col);
    for (const [x0, y0, x1, y1, w] of visible) {
      ctx.lineWidth = w + extra;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
  }
  // bark highlight on the lit side
  ctx.strokeStyle = css(P.trunk[0], 0.9);
  for (const [x0, y0, x1, y1, w] of visible) {
    if (w < 9) continue;
    ctx.lineWidth = w * 0.28;
    ctx.beginPath(); ctx.moveTo(x0 - w * 0.22, y0); ctx.lineTo(x1 - w * 0.22, y1); ctx.stroke();
  }
  // roots
  if (g > 0.02) {
    const [rx, ry] = TREE_ROOT();
    ctx.fillStyle = css(P.trunk[1]);
    ctx.strokeStyle = css(ink);
    ctx.lineWidth = 3;
    const rw = 30 * wf * TREE_SCALE;
    ctx.beginPath();
    ctx.moveTo(rx - rw * 1.4, ry + 4);
    ctx.quadraticCurveTo(rx - rw * 0.5, ry - 6, rx - rw * 0.45, ry - 26 * wf);
    ctx.lineTo(rx + rw * 0.45, ry - 26 * wf);
    ctx.quadraticCurveTo(rx + rw * 0.5, ry - 6, rx + rw * 1.5, ry + 4);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  }

  // crown: puffs pop in as the growth front passes them
  const puffs = [];
  for (const l of TREE.leaves) {
    const dt = (g - l.d) * 3.2;        // growth units → seconds-ish
    if (dt <= 0) continue;
    let s = spring("bouncy", dt * 0.55);
    if (T.bite && biteHidden(l.x, l.y, T.bite)) {
      if (T.bite.amount >= 1 || hash(l.i + Math.floor(t * 15)) < T.bite.amount) continue;
    }
    if (T.regrow !== undefined && T.bite0 && biteHidden(l.x, l.y, T.bite0)) s *= spring("bouncy", T.regrow);
    if (s <= 0.01) continue;
    const wob = Math.sin(t * 1.4 + l.ph) * 2.2 * sway * smooth(TREE_ROOT()[1] - 200, TREE_ROOT()[1] - 600, l.y);
    puffs.push({ x: l.x + wob, y: l.y + wob * 0.3, r: l.r * s, l });
  }
  const pick = (l, layer) => {
    if (l.kind === "leaf") return [P.leaf[1], P.leaf[0], toward(P.leaf[0], [1, 1, 1], 0.3)][layer];
    return [P.blossom[2], P.blossom[l.shadeI === 2 ? 3 : 1], P.blossom[0]][layer];
  };
  ctx.fillStyle = css(shade(P.blossom[2], 0.62));
  for (const p of puffs) { ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 3.2, 0, TAU); ctx.fill(); }
  for (const p of puffs) { ctx.fillStyle = css(pick(p.l, 0)); ctx.beginPath(); ctx.arc(p.x + 2, p.y + 4, p.r, 0, TAU); ctx.fill(); }
  for (const p of puffs) { ctx.fillStyle = css(pick(p.l, 1)); ctx.beginPath(); ctx.arc(p.x - 1, p.y - 1, p.r * 0.86, 0, TAU); ctx.fill(); }
  for (const p of puffs) { ctx.fillStyle = css(pick(p.l, 2), 0.9); ctx.beginPath(); ctx.arc(p.x - p.r * 0.28, p.y - p.r * 0.32, p.r * 0.42, 0, TAU); ctx.fill(); }
  // tiny white blossoms
  ctx.fillStyle = css(toward(P.flowers[0], P.blossom[0], 0.2));
  for (const d of TREE.dots) {
    const dt = (g - d.d) * 3.2 - 0.25;
    if (dt <= 0) continue;
    if (T.bite && biteHidden(d.x, d.y, T.bite)) continue;
    const r = d.r * spring("bouncy", dt * 0.6);
    const wob = Math.sin(t * 1.4 + d.ph) * 2.2 * sway;
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * TAU + d.ph;
      ctx.beginPath(); ctx.arc(d.x + wob + Math.cos(a) * r * 0.8, d.y + Math.sin(a) * r * 0.8, r * 0.62, 0, TAU); ctx.fill();
    }
  }
}

// ----------------------------------------------------------------- flowers --
function drawFlower(ctx, P, f, s, t, wind, glitch = 0) {
  if (s <= 0.01) return;
  const y = groundY("near", f.x) + f.dy;
  const sway = Math.sin(t * 2.1 + f.ph) * 3 * wind;
  const h = f.h * s, hx = f.x + sway * s, hy = y - h;
  ctx.strokeStyle = css(shade(P.grass[2], 0.85));
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(f.x, y); ctx.quadraticCurveTo(f.x, y - h * 0.5, hx, hy); ctx.stroke();
  // leaf on the stem
  ctx.fillStyle = css(P.grass[1]);
  ctx.beginPath(); ctx.ellipse(f.x + 5 * s, y - h * 0.35, 6 * s, 2.6 * s, -0.5, 0, TAU); ctx.fill();
  const r = f.r * s;
  const col = P.flowers[f.c];
  const gl = glitch;
  const ox = gl ? (hash(f.seed + Math.floor(t * 20)) - 0.5) * 18 * gl : 0;
  ctx.fillStyle = css(shade(col, 0.8));
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * TAU + f.ph + sway * 0.04;
    ctx.beginPath(); ctx.arc(hx + ox + Math.cos(a) * r * 0.75, hy + Math.sin(a) * r * 0.75, r * 0.62, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = css(col);
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * TAU + f.ph + sway * 0.04;
    ctx.beginPath(); ctx.arc(hx + ox + Math.cos(a) * r * 0.7 - 0.8, hy + Math.sin(a) * r * 0.7 - 1, r * 0.5, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = f.c === 1 ? "#ff9b4a" : "#ffd23f";
  ctx.beginPath(); ctx.arc(hx + ox, hy, r * 0.38, 0, TAU); ctx.fill();
  if (gl > 0.05) {   // glitch blocks while it is being eaten
    for (let k = 0; k < 4; k++) {
      const hh = hash(f.seed * 3 + k + Math.floor(t * 24));
      ctx.fillStyle = hh > 0.5 ? `rgba(255,40,200,${0.7 * gl})` : `rgba(40,255,230,${0.7 * gl})`;
      ctx.fillRect(hx - r + hh * r * 2, hy - r + hash(k + hh) * r * 2, 6 + hh * 14, 3 + hh * 5);
    }
  }
}

function drawFlowers(ctx, S, front) {
  const F = S.world.flowers;
  if (!F) return;
  const P = S.pal, t = S.t, wind = S.world.wind ?? 1;
  applyCam(ctx, S.cam, 1);
  const [x0, x1] = visibleX(S.cam, 1);
  for (const f of FLOWERS) {
    if (f.front !== front || f.x < x0 || f.x > x1) continue;
    const delay = Math.abs(f.x - F.x) / 1500 + hash(f.seed * 1.3) * 0.12;
    let s = spring("bouncy", F.age - delay);
    let gl = 0;
    if (f.special && F.eat) {
      // eaten → glitch → gone ; healed → pops back
      gl = F.eat.glitch;
      s *= 1 - F.eat.gone;
      if (F.eat.regrow !== undefined) s = Math.max(s, spring("bouncy", F.eat.regrow));
    }
    drawFlower(ctx, P, f, s, t, wind, gl);
  }
}

// ------------------------------------------------------------- characters --
const OFF = [];
function offscreen(i, w, h) {
  if (!OFF[i]) {
    const c = document.createElement("canvas");
    OFF[i] = { c, ctx: c.getContext("2d") };
  }
  const o = OFF[i];
  if (o.c.width < w || o.c.height < h) {
    o.c.width = Math.max(o.c.width, Math.ceil(w / 64) * 64);
    o.c.height = Math.max(o.c.height, Math.ceil(h / 64) * 64);
  }
  return o;
}

/** Draw an actor with mood lighting: multiply tint + rim light (two offscreen passes). */
function drawActor(ctx, cam, fn, box, light) {
  const lit = light && ((light.tintA || 0) > 0.01 || (light.rimA || 0) > 0.01);
  if (!lit) { applyCam(ctx, cam, 1); fn(ctx, false); return; }
  const pts = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([x, y]) => toScreen(cam, x, y));
  const sx0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0]))) - 6);
  const sy0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1]))) - 6);
  const sx1 = Math.min(W, Math.ceil(Math.max(...pts.map((p) => p[0]))) + 6);
  const sy1 = Math.min(H, Math.ceil(Math.max(...pts.map((p) => p[1]))) + 6);
  const w = sx1 - sx0, h = sy1 - sy0;
  if (w <= 0 || h <= 0) return;
  const A = offscreen(0, w, h), a = A.ctx;
  a.setTransform(1, 0, 0, 1, 0, 0);
  a.globalCompositeOperation = "source-over";
  a.globalAlpha = 1;
  a.clearRect(0, 0, w + 2, h + 2);
  applyCam(a, cam, 1, -sx0, -sy0);
  fn(a, false);
  if ((light.tintA || 0) > 0.01) {
    // keep a copy of the coverage, multiply the colours, then restore the
    // coverage with ONE destination-in draw (per-stroke destination-in would
    // erase everything outside each stroke)
    const M = offscreen(2, w, h), m = M.ctx;
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.globalCompositeOperation = "copy";
    m.drawImage(A.c, 0, 0, w, h, 0, 0, w, h);
    m.globalCompositeOperation = "source-over";
    a.setTransform(1, 0, 0, 1, 0, 0);
    a.globalCompositeOperation = "multiply";
    a.fillStyle = css(mixRgb([1, 1, 1], light.tint, light.tintA));
    a.fillRect(0, 0, w, h);
    a.globalCompositeOperation = "destination-in";
    a.drawImage(M.c, 0, 0, w, h, 0, 0, w, h);
    a.globalCompositeOperation = "source-over";
  }
  if ((light.rimA || 0) > 0.01) {
    const B = offscreen(1, w, h), b = B.ctx;
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.globalCompositeOperation = "source-over";
    b.clearRect(0, 0, w + 2, h + 2);
    applyCam(b, cam, 1, -sx0, -sy0);
    fn(b, true);
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.globalCompositeOperation = "source-in";
    b.fillStyle = css(light.rim);
    b.fillRect(0, 0, w, h);
    b.globalCompositeOperation = "destination-out";
    const k = 4.2 * cam.zoom;
    applyCam(b, cam, 1, -sx0 - (light.rimDir || -1) * k, -sy0 + k * 0.6);
    fn(b, true);
    b.globalCompositeOperation = "source-over";
    a.setTransform(1, 0, 0, 1, 0, 0);
    a.globalAlpha = light.rimA;
    a.globalCompositeOperation = "lighter";
    a.drawImage(B.c, 0, 0, w, h, 0, 0, w, h);
    a.globalAlpha = 1;
    a.globalCompositeOperation = "source-over";
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(A.c, 0, 0, w, h, sx0, sy0, w, h);
  ctx.restore();
}

function pkBox(p) {
  const s = p.scale, hop = p.hop * s;
  const rot = p.rot ? 1.6 : 1;
  return [p.x - 150 * s * rot, p.y + hop - 250 * s * rot, p.x + 150 * s * rot, p.y + hop + 30 * s * rot];
}
function drawPK(ctx, S, p, light) {
  const fn = (c, mask) => {
    const q = mask ? { ...p, shadow: 0 } : p;
    if (p.rot) {
      // whole-body rotation about a pivot (dives, face-plants)
      c.save();
      c.translate(p.pivotX ?? p.x, p.pivotY ?? p.y);
      c.rotate(p.rot);
      c.translate(-(p.pivotX ?? p.x), -(p.pivotY ?? p.y));
      drawPinKhiao(c, { ...q, shadow: 0 });
      c.restore();
    } else drawPinKhiao(c, q);
  };
  drawActor(ctx, S.cam, fn, pkBox(p), light);
}
function drawBugActor(ctx, S, b, light) {
  const s = b.scale;
  const box = [b.x - 110 * s, b.y + b.hop - 110 * s, b.x + 110 * s, b.y + b.hop + 40 * s];
  const fn = (c, mask) => {
    if (b.glow > 0.5 || !mask) drawBug(c, b);
    else drawBug(c, { ...b, glow: 0 });
  };
  drawActor(ctx, S.cam, fn, box, b.glow > 0.3 ? null : light);
}

// --------------------------------------------------------------- particles --
const PCOL = {
  sparkle: [[1, 0.97, 0.7], [0.75, 1, 0.95], [1, 0.75, 0.95]],
};
function drawParticles(ctx, S, name, layer) {
  const sys = particles(name, S.t);
  if (!sys) return;
  const P = S.pal;
  applyCam(ctx, S.cam, 1);
  const o = new Array(6);
  if (sys.kind === "petals") {
    for (let i = 0; i < sys.count; i++) {
      if ((i % 3 === 0) !== (layer === "front")) continue;
      sys.get(i, o);
      const [x, y, size, a, rot, flip] = o;
      if (a <= 0.01) continue;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(1, Math.max(0.12, Math.abs(flip)));
      ctx.fillStyle = css(flip > 0 ? P.blossom[0] : P.blossom[1], a);
      ctx.beginPath();
      ctx.ellipse(0, 0, size, size * 0.62, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = css(P.blossom[2], a * 0.5);
      ctx.beginPath(); ctx.ellipse(size * 0.35, 0, size * 0.35, size * 0.2, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
  } else if (sys.kind === "dust") {
    const col = toward(P.grass[0], [0.95, 0.9, 0.82], 0.6);
    for (let i = 0; i < sys.count; i++) {
      sys.get(i, o);
      const [x, y, size, a] = o;
      if (a <= 0.01) continue;
      ctx.fillStyle = css(col, a * 0.75);
      ctx.beginPath(); ctx.arc(x, y, size, 0, TAU); ctx.fill();
      ctx.fillStyle = css([1, 1, 1], a * 0.25);
      ctx.beginPath(); ctx.arc(x - size * 0.3, y - size * 0.3, size * 0.5, 0, TAU); ctx.fill();
    }
  } else if (sys.kind === "sparkle") {
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < sys.count; i++) {
      sys.get(i, o);
      const [x, y, size, a, rot, hue] = o;
      if (a <= 0.01 || size <= 0.2) continue;
      const c = PCOL.sparkle[Math.floor(hue * 3) % 3];
      sparkleShape(ctx, x, y, size * 1.6, rot, c, a);
    }
    ctx.globalCompositeOperation = "source-over";
  } else if (sys.kind === "fireflies") {
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < sys.count; i++) {
      sys.get(i, o);
      const [x, y, size, a, wing, pulse] = o;
      if (a <= 0.01) continue;
      fireflyGlow(ctx, x, y, size, a, pulse);
    }
    ctx.globalCompositeOperation = "source-over";
  }
}

export function fireflyGlow(ctx, x, y, size, a, pulse = 0) {
  const r = size * (5 + pulse * 2.2);
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,255,210,${a})`);
  g.addColorStop(0.18, `rgba(235,255,140,${a * 0.75})`);
  g.addColorStop(0.5, `rgba(150,255,120,${a * 0.22})`);
  g.addColorStop(1, "rgba(90,255,140,0)");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}

function sparkleShape(ctx, x, y, r, rot, c, a) {
  ctx.fillStyle = css(c, a);
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const ang = rot + k * Math.PI / 4, rr = k % 2 ? r * 0.28 : r;
    const px = x + Math.cos(ang) * rr, py = y + Math.sin(ang) * rr;
    k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function star5(ctx, x, y, r, rot) {
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = rot - Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r;
    k ? ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
}

// ------------------------------------------------------------------- props --
const GLYPHS = "{}();<>=+*/#&|!?λ01xyfn$@[]%:=>".split("").concat(["fn", "let", "if", "=>", "::", "{}", "</>", "++", "λ", "0x"]);

function drawGlyphSwirl(ctx, S, g) {
  applyCam(ctx, S.cam, 1);
  const langs = D.tl.languages;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 230; i++) {
    const t0 = g.t0 + hash(i * 1.37) * 1.15, dur = 1.0 + hash(i * 2.11) * 0.6;
    const u = (S.t - t0) / dur;
    if (u <= 0 || u >= 1) continue;
    const e = E.inQuad(u);
    const a0 = hash(i * 4.7) * TAU, r0 = 260 + hash(i * 3.3) * 620;
    const ang = a0 + e * (2.2 + hash(i) * 1.5);
    const r = r0 * (1 - e);
    const x = g.x + Math.cos(ang) * r, y = g.y + Math.sin(ang) * r * 0.75;
    const col = langs[i % langs.length].color;
    const size = lerp(36 + hash(i * 6.1) * 30, 9, e);
    ctx.globalAlpha = smooth(0, 0.15, u) * (1 - smooth(0.85, 1, u));
    ctx.fillStyle = col;
    ctx.font = `700 ${size.toFixed(1)}px "JetBrains Mono"`;
    ctx.fillText(GLYPHS[i % GLYPHS.length], x, y);
  }
  ctx.globalAlpha = 1;
  // gathering glow at the centre
  const k = g.glow;
  if (k > 0.01) {
    const rr = 40 + 130 * k;
    const grd = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, rr);
    grd.addColorStop(0, `rgba(255,255,255,${0.9 * k})`);
    grd.addColorStop(0.3, `rgba(170,230,255,${0.45 * k})`);
    grd.addColorStop(1, "rgba(80,160,255,0)");
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(g.x, g.y, rr, 0, TAU); ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
}

function drawSnapBurst(ctx, S, b) {
  const u = b.u;
  if (u <= 0 || u >= 1) return;
  applyCam(ctx, S.cam, 1);
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = `rgba(255,250,215,${(1 - u) * 0.95})`;
  ctx.lineWidth = 5 * (1 - u) + 1;
  ctx.lineCap = "round";
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * TAU + 0.2;
    const r0 = 18 + u * 50, r1 = 34 + E.outCubic(u) * 95;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke();
  }
  ctx.fillStyle = `rgba(255,255,230,${(1 - u) * 0.8})`;
  ctx.beginPath(); ctx.arc(0, 0, 14 * (1 - u) + 4, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawShockLines(ctx, S, s) {
  applyCam(ctx, S.cam, 1);
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.strokeStyle = s.color || "#1a1a1a";
  ctx.lineCap = "round";
  ctx.lineWidth = 6;
  const n = s.n || 7;
  for (let k = 0; k < n; k++) {
    const a = s.a0 + k / (n - 1) * s.span;
    const r0 = s.r, r1 = s.r + s.len * s.u;
    ctx.globalAlpha = s.alpha ?? 1;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.stroke();
  }
  ctx.restore();
}

function drawStars(ctx, S, s) {
  applyCam(ctx, S.cam, 1);
  for (let k = 0; k < 3; k++) {
    const a = S.t * 5.2 + k * TAU / 3;
    const x = s.x + Math.cos(a) * s.rx, y = s.y + Math.sin(a) * s.ry;
    const front = Math.sin(a) > 0;
    if (front !== s.front) continue;
    const sz = (13 + Math.sin(a) * 3) * s.s;
    ctx.save();
    ctx.globalAlpha = s.alpha;
    ctx.fillStyle = "#ffd93b";
    ctx.strokeStyle = "#1a1a1a";
    ctx.lineWidth = 3;
    star5(ctx, x, y, sz, S.t * 3 + k);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}

function drawBulb(ctx, S, b) {
  if (b.s <= 0.01) return;
  applyCam(ctx, S.cam, 1);
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.scale(b.s, b.s);
  ctx.globalAlpha = b.alpha;
  // glow + rays
  ctx.globalCompositeOperation = "lighter";
  const grd = ctx.createRadialGradient(0, -10, 0, 0, -10, 110);
  grd.addColorStop(0, `rgba(255,240,150,${0.85 * b.on})`);
  grd.addColorStop(1, "rgba(255,200,80,0)");
  ctx.fillStyle = grd;
  ctx.beginPath(); ctx.arc(0, -10, 110, 0, TAU); ctx.fill();
  ctx.strokeStyle = `rgba(255,230,120,${b.on})`;
  ctx.lineWidth = 5; ctx.lineCap = "round";
  for (let k = 0; k < 7; k++) {
    const a = -Math.PI + k / 6 * Math.PI;
    const r0 = 48, r1 = 48 + 22 * b.on + Math.sin(S.t * 12 + k) * 3;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, -10 + Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, -10 + Math.sin(a) * r1); ctx.stroke();
  }
  ctx.globalCompositeOperation = "source-over";
  // glass
  ctx.fillStyle = b.on > 0.5 ? "#fff3a0" : "#e8eef5";
  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, -14, 30, Math.PI * 0.78, Math.PI * 2.22);
  ctx.lineTo(10, 26); ctx.lineTo(-10, 26);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  // filament
  ctx.strokeStyle = b.on > 0.5 ? "#ff9d2e" : "#777";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-7, 22); ctx.lineTo(-5, -6); ctx.lineTo(0, 2); ctx.lineTo(5, -6); ctx.lineTo(7, 22); ctx.stroke();
  // base
  ctx.fillStyle = "#9aa3ad";
  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.roundRect(-12, 26, 24, 16, 4); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-12, 33); ctx.lineTo(12, 33); ctx.stroke();
  ctx.restore();
}

function drawBraces(ctx, S, br) {
  applyCam(ctx, S.cam, 1);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const side of [-1, 1]) {
    const p = side < 0 ? br.l : br.r;
    if (!p || p.a <= 0.01) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.scale(p.s, p.s);
    ctx.globalAlpha = p.a;
    const ch = side < 0 ? "{" : "}";
    ctx.font = `700 ${br.size}px "JetBrains Mono"`;
    // glow
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(241,224,90,${0.35 * br.glow})`;
    for (const [dx, dy] of [[-4, 0], [4, 0], [0, -4], [0, 4]]) ctx.fillText(ch, dx, dy);
    ctx.globalCompositeOperation = "source-over";
    ctx.lineWidth = 9;
    ctx.strokeStyle = "#1a1a1a";
    ctx.lineJoin = "round";
    ctx.strokeText(ch, 0, 0);
    ctx.fillStyle = "#f1e05a";
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  }
  if (br.label > 0.01) {
    ctx.globalAlpha = br.label;
    ctx.font = `700 30px "JetBrains Mono"`;
    ctx.fillStyle = "#f1e05a";
    ctx.strokeStyle = "#1a1a1a";
    ctx.lineWidth = 6;
    ctx.strokeText("catch (bug)", br.cx, br.cy - br.size * 0.62);
    ctx.fillText("catch (bug)", br.cx, br.cy - br.size * 0.62);
  }
  ctx.restore();
}

function drawTwig(ctx, S, tw) {
  if (tw.a <= 0.01) return;
  const P = S.pal;
  applyCam(ctx, S.cam, 1);
  ctx.save();
  ctx.translate(tw.x, tw.y);
  ctx.rotate(tw.rot);
  ctx.globalAlpha = tw.a;
  ctx.lineCap = "round";
  ctx.strokeStyle = css(shade(P.trunk[2], 0.55));
  ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(30, 0); ctx.moveTo(6, 0); ctx.lineTo(22, -14); ctx.stroke();
  ctx.strokeStyle = css(P.trunk[1]);
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(30, 0); ctx.moveTo(6, 0); ctx.lineTo(22, -14); ctx.stroke();
  for (const [x, y, r, c] of [[24, -20, 12, P.blossom[1]], [34, -8, 10, P.blossom[0]], [-30, -6, 9, P.leaf[0]]]) {
    ctx.fillStyle = css(shade(c, 0.7)); ctx.beginPath(); ctx.arc(x + 1.5, y + 2, r + 2, 0, TAU); ctx.fill();
    ctx.fillStyle = css(c); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawSpeedLines(ctx, S, s) {
  applyCam(ctx, S.cam, 1);
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${0.55 * s.a})`;
  ctx.lineCap = "round";
  for (let k = 0; k < 9; k++) {
    const y = s.y - 230 + k * 30 + hash(k * 3.3) * 14;
    const len = 80 + hash(k * 5.1 + Math.floor(S.t * 12)) * 120;
    const x = s.x - s.dir * (90 + hash(k * 7.7 + Math.floor(S.t * 12)) * 140);
    ctx.lineWidth = 3 + hash(k) * 3;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - s.dir * len, y); ctx.stroke();
  }
  ctx.restore();
}

// The phin: an Isan lute materialising out of code (Lua) — body, neck, naga head.
function drawPhin(ctx, S, ph) {
  if (ph.a <= 0.01) return;
  applyCam(ctx, S.cam, 1);
  ctx.save();
  ctx.translate(ph.x, ph.y);
  ctx.rotate(ph.rot);
  ctx.scale(ph.s, ph.s);
  phinShape(ctx, ph, S.t);
  ctx.restore();
}

/** Draws the phin in the current transform: body centre at (0,0), neck along +x. */
export function phinShape(ctx, ph, t) {
  ctx.save();
  ctx.globalAlpha *= ph.a;
  const build = ph.build;          // 0 → 1: outline draws on, then wood fills in
  const outline = () => {
    ctx.beginPath();
    // body (pear shape) around (0,0); neck goes to +x
    ctx.moveTo(30, -26);
    ctx.bezierCurveTo(4, -50, -62, -46, -62, 0);
    ctx.bezierCurveTo(-62, 46, 4, 50, 30, 26);
    ctx.bezierCurveTo(40, 16, 40, -16, 30, -26);
    ctx.closePath();
  };
  // wood
  const fillA = smooth(0.45, 0.9, build);
  if (fillA > 0) {
    ctx.save();
    ctx.globalAlpha *= fillA;
    ctx.fillStyle = "#c98a4b";
    outline(); ctx.fill();
    ctx.fillStyle = "#a96b33";
    ctx.beginPath(); ctx.ellipse(-8, 8, 40, 26, 0.1, 0, TAU); ctx.fill();
    // sound hole with code rosette
    ctx.fillStyle = "#3a2210";
    ctx.beginPath(); ctx.arc(-14, 0, 13, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#7cff9b"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(-14, 0, 17, 0, TAU); ctx.stroke();
    // neck + headstock
    ctx.fillStyle = "#8a5426";
    ctx.beginPath(); ctx.roundRect(28, -8, 190, 16, 4); ctx.fill();
    ctx.fillStyle = "#6b3c18";
    ctx.beginPath();
    ctx.moveTo(214, -10); ctx.quadraticCurveTo(246, -30, 262, -44); ctx.quadraticCurveTo(266, -24, 250, -8);
    ctx.lineTo(222, 10); ctx.closePath(); ctx.fill();
    // frets
    ctx.strokeStyle = "#f6e7c1"; ctx.lineWidth = 2.5;
    for (let k = 0; k < 9; k++) { const x = 50 + k * 17; ctx.beginPath(); ctx.moveTo(x, -8); ctx.lineTo(x, 8); ctx.stroke(); }
    ctx.restore();
  }
  // glowing code outline
  ctx.save();
  ctx.lineWidth = 4;
  ctx.strokeStyle = fillA > 0.9 ? "#1a1a1a" : "#7cff9b";
  if (fillA < 0.9) { ctx.shadowColor = "#7cff9b"; ctx.shadowBlur = 16; }
  const len = clamp(build / 0.5);
  ctx.setLineDash([900 * len, 900]);
  outline(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(30, -8); ctx.lineTo(214, -8); ctx.moveTo(30, 8); ctx.lineTo(222, 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(214, -10); ctx.quadraticCurveTo(246, -30, 262, -44); ctx.quadraticCurveTo(266, -24, 250, -8); ctx.lineTo(222, 10); ctx.stroke();
  ctx.restore();
  // strings (vibrate on notes)
  if (build > 0.6) {
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 3; k++) {
      const y0 = -4 + k * 4, amp = (ph.vib?.[k] || 0) * 3.2;
      ctx.strokeStyle = amp > 0.2 ? "#fff6b0" : "#e9e2d0";
      ctx.beginPath();
      ctx.moveTo(-40, y0);
      ctx.quadraticCurveTo(80, y0 + Math.sin(t * 140 + k) * amp, 214, y0 * 0.6);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// heart outline of light (fireflies form it; this is the faint trace)
function drawHeartTrace(ctx, S, h) {
  if (h.a <= 0.01) return;
  applyCam(ctx, S.cam, 1);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = `rgba(255,240,150,${0.25 * h.a})`;
  ctx.lineWidth = 10;
  ctx.shadowColor = "rgba(255,240,140,0.8)";
  ctx.shadowBlur = 30;
  ctx.beginPath();
  for (let k = 0; k <= 120; k++) {
    const a = k / 120 * TAU;
    const x = 16 * Math.pow(Math.sin(a), 3), y = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
    k ? ctx.lineTo(h.x + x * h.s, h.y + y * h.s) : ctx.moveTo(h.x + x * h.s, h.y + y * h.s);
  }
  ctx.stroke();
  ctx.restore();
}

function drawNoteGlyphs(ctx, S, n) {
  applyCam(ctx, S.cam, 1);
  ctx.save();
  ctx.textAlign = "center";
  ctx.font = `700 34px "JetBrains Mono"`;
  for (const g of n.list) {
    ctx.globalAlpha = g.a;
    ctx.fillStyle = g.col;
    ctx.fillText(g.ch, g.x, g.y);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ public --
export function drawWorld(ctx, S) {
  prepare();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, W, H);
  const Wd = S.world;
  const P = S.pal;
  const rise = (Wd.on && Wd.hills) || { far: 0, mid: 0, near: 0 };
  const off = (r, depth) => (1 - r) * depth;

  if (rise.far > 0.001) drawHillLayer(ctx, S, "far", 0.35, toward(P.hills[0], P.sky[7] || P.hills[0], 0.12), P.hills[0], P.hillRim[0], off(rise.far, 620));
  if (rise.mid > 0.001) {
    drawHillLayer(ctx, S, "mid", 0.6, P.hills[1], toward(P.hills[1], P.hills[2], 0.6), P.hillRim[1], off(rise.mid, 560));
    drawMidTrees(ctx, S, off(rise.mid, 560));
  }
  for (const pr of S.props.back || []) drawProp(ctx, S, pr);
  if (Wd.on) drawTree(ctx, S);
  for (const n of S.particlesBack || []) drawParticles(ctx, S, n, "back");
  if (rise.near > 0.001) drawNearGround(ctx, S, Wd.groundOff = off(rise.near, 520));
  else Wd.groundOff = 0;
  if (Wd.on) { drawRock(ctx, S, Wd.rock || 0); drawFlowers(ctx, S, false); }
  for (const pr of S.props.mid || []) drawProp(ctx, S, pr);

  // actors (ghost trails first)
  const light = S.light;
  for (const g of S.pkGhosts || []) drawPK(ctx, S, g, null);
  const actors = [];
  if (S.bug) actors.push([S.bug.z ?? 0, () => drawBugActor(ctx, S, S.bug, light)]);
  if (S.pk) actors.push([S.pk.z ?? 1, () => drawPK(ctx, S, S.pk, light)]);
  actors.sort((a, b) => a[0] - b[0]).forEach(([, f]) => f());

  for (const pr of S.props.front || []) drawProp(ctx, S, pr);
  if (Wd.on) drawFlowers(ctx, S, true);
  for (const n of S.particlesFront || []) drawParticles(ctx, S, n, "front");
  for (const pr of S.props.top || []) drawProp(ctx, S, pr);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
}

function drawProp(ctx, S, pr) {
  switch (pr.kind) {
    case "glyphs": return drawGlyphSwirl(ctx, S, pr);
    case "snap": return drawSnapBurst(ctx, S, pr);
    case "shock": return drawShockLines(ctx, S, pr);
    case "stars": return drawStars(ctx, S, pr);
    case "bulb": return drawBulb(ctx, S, pr);
    case "braces": return drawBraces(ctx, S, pr);
    case "twig": return drawTwig(ctx, S, pr);
    case "speed": return drawSpeedLines(ctx, S, pr);
    case "phin": return drawPhin(ctx, S, pr);
    case "heart": return drawHeartTrace(ctx, S, pr);
    case "notes": return drawNoteGlyphs(ctx, S, pr);
    case "firefly": applyCam(ctx, S.cam, 1); ctx.globalCompositeOperation = "lighter"; fireflyGlow(ctx, pr.x, pr.y, pr.size, pr.a, pr.pulse || 0); ctx.globalCompositeOperation = "source-over"; return;
    case "particles": return drawParticles(ctx, S, pr.name, pr.layer || "front");
    case "pkExtra": return drawPK(ctx, S, pr.pose, S.light);
    default: throw new Error("unknown prop " + pr.kind);
  }
}
