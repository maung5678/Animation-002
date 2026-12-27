// =============================================================================
//  paper.js · JavaScript (Canvas 2D) — Look B: "กระดาษตัดแปะ" (papercut).
//  Every thing is a piece of coloured card: flat colour, a paper grain, a white
//  cut edge on the characters, and a soft drop shadow that shows how far each
//  layer stands off the one behind. It moves like stop-motion: the picture
//  steps at 12 drawings a second and the cut edges "boil" a little each step.
// =============================================================================
import { drawKek, drawBug } from "./rig.js";
import { W, H, STAGE, load, state, clamp, lerp } from "./story.js";
import { F, applyCam, canvas, rr, mugTransform, pixels, drawScreen, subtitle, titleCard, ctaCard, clockAngles, fonts, boot } from "./kit.js";

const out = document.getElementById("screen").getContext("2d");
const [layC, lay] = canvas(W, H);                         // the characters, before the cut edge
const [scrC, scr] = canvas(560, 360);
const S = STAGE;

// paper grain: a tile of soft noise
const [grainC, grain] = canvas(256, 256);
{
  const d = grain.createImageData(256, 256);
  let sd = 11; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < d.data.length; i += 4) { const v = 200 + r() * 55; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  grain.putImageData(d, 0, 0);
  grain.globalAlpha = 0.35; grain.filter = "blur(1px)"; grain.drawImage(grainC, 0, 0); grain.filter = "none";
}
const grainP = out.createPattern(grainC, "repeat");

let step = 0;                                              // which stop-motion drawing we are on
const wob = (i, a = 3) => Math.sin(step * 3.7 + i * 12.9) * a;
// a piece of card: a polygon whose corners shift a little every step
function card(c, pts, fill, lift = 1, i = 0) {
  c.save();
  c.shadowColor = "rgba(20,10,40,0.38)"; c.shadowBlur = 10 * lift; c.shadowOffsetX = 5 * lift; c.shadowOffsetY = 7 * lift;
  c.fillStyle = fill; c.beginPath();
  pts.forEach(([x, y], k) => { const X = x + wob(i + k, 1.4), Y = y + wob(i + k + 5, 1.4); k ? c.lineTo(X, Y) : c.moveTo(X, Y); });
  c.closePath(); c.fill(); c.restore();
}
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
function circle(c, x, y, r, fill, lift = 1, i = 0, n = 22) {
  card(c, Array.from({ length: n }, (_, k) => [x + Math.cos((k / n) * 6.283) * r, y + Math.sin((k / n) * 6.283) * r]), fill, lift, i);
}

const LOOK = {
  bg: "#132238", bar: "#1d3150", ink: "#f2efe4", dim: "#8fa3bf", k: "#ff9fb2", f: "#ffd27a", v: "#9ee6c8", s: "#c2f29b", c: "#7f93b0",
  e: "#ffb3a7", bad: "#e8505b", badDark: "#8e2430", ok: "#5fd38d", okBg: "#16332a", mono: '"JetBrains Mono"', monoBold: '700 "JetBrains Mono"',
  thai: '"Mali"', thaiBold: '700 "Mali"',
};

function room(c, s) {
  const dawn = s.room.dawn;
  // the wall: two tones of card, a strip of wainscot
  c.fillStyle = lerpHex("#2e3266", "#7f7fb8", dawn); c.fillRect(-400, -400, W + 800, S.deskBack + 400);
  card(c, box(-400, 980, W + 800, 210), lerpHex("#262a58", "#6c6ca6", dawn), 0.6, 1);
  // the window: sky, moon (or sun), city, frame
  const w = S.window;
  card(c, box(w.x - 18, w.y - 18, w.w + 36, w.h + 36), "#e9dcc4", 1.2, 2);
  c.save(); c.beginPath(); c.rect(w.x, w.y, w.w, w.h); c.clip();
  const g = c.createLinearGradient(0, w.y, 0, w.y + w.h);
  g.addColorStop(0, lerpHex("#101640", "#ffb38a", dawn)); g.addColorStop(1, lerpHex("#2a2f78", "#ffe0a3", dawn));
  c.fillStyle = g; c.fillRect(w.x, w.y, w.w, w.h);
  circle(c, w.x + w.w * 0.72, w.y + lerp(110, 300, dawn), 46, lerpHex("#fff6cf", "#ffcf5c", dawn), 0.8, 3);
  for (let i = 0; i < 14; i++) {                         // stars
    c.fillStyle = `rgba(255,255,230,${0.8 * (1 - dawn)})`;
    c.fillRect(w.x + ((i * 97) % w.w), w.y + ((i * 53) % (w.h * 0.5)), 4, 4);
  }
  const city = [[0, 300], [50, 240], [95, 280], [140, 190], [200, 260], [250, 210], [300, 300], [380, 230]];
  city.forEach(([x, hh], i) => {
    card(c, box(w.x + x, w.y + hh, 60 + (i % 2) * 20, w.h - hh + 10), lerpHex("#1a1d4a", "#8a6f9e", dawn), 0.7, 10 + i);
    for (let k = 0; k < 4; k++) if ((i + k) % 3) { c.fillStyle = `rgba(255,220,120,${0.9 * (1 - dawn)})`; c.fillRect(w.x + x + 14 + (k % 2) * 24, w.y + hh + 24 + Math.floor(k / 2) * 40, 12, 16); }
  });
  c.restore();
  card(c, box(w.x + w.w / 2 - 8, w.y, 16, w.h), "#e9dcc4", 0.6, 20);
  card(c, box(w.x, w.y + w.h / 2 - 8, w.w, 16), "#e9dcc4", 0.6, 21);
  // a sticky note and a little poster
  card(c, [[110, 650], [250, 640], [258, 780], [118, 790]], "#ffe066", 1, 30);
  c.save(); c.translate(184, 715); c.rotate(-0.06); c.fillStyle = "#5a4a00"; c.font = '700 30px "Mali"'; c.textAlign = "center";
  c.fillText("deploy", 0, -14); c.fillText("วันศุกร์??", 0, 26); c.restore();
  // the clock
  const k = S.clock, a = clockAngles(s.clock);
  circle(c, k.x, k.y, k.r + 12, "#d9534f", 1.3, 40, 28);
  circle(c, k.x, k.y, k.r, "#fbf5e6", 0.4, 41, 28);
  for (let i = 0; i < 12; i++) { c.fillStyle = "#3b3355"; const q = (i / 12) * 6.283; c.fillRect(k.x + Math.sin(q) * (k.r - 16) - 4, k.y - Math.cos(q) * (k.r - 16) - 4, 8, 8); }
  hand(c, k.x, k.y, a.h, k.r * 0.5, 12); hand(c, k.x, k.y, a.m, k.r * 0.78, 8);
  circle(c, k.x, k.y, 9, "#3b3355", 0.3, 42, 10);
}
function hand(c, x, y, ang, len, w) {
  card(c, [[x - Math.cos(ang) * w / 2, y - Math.sin(ang) * w / 2], [x + Math.sin(ang) * len, y - Math.cos(ang) * len], [x + Math.cos(ang) * w / 2, y + Math.sin(ang) * w / 2]], "#3b3355", 0.5, 50);
}
function desk(c, s) {
  const dawn = s.room.dawn;
  card(c, box(-400, S.deskBack, W + 800, S.deskFront - S.deskBack), lerpHex("#b07a4a", "#d39a62", dawn), 1, 60);   // top
  card(c, box(-400, S.deskFront, W + 800, 900), lerpHex("#7a4b2a", "#9a6038", dawn), 1.6, 61);                  // front
  card(c, box(160, 1430, 760, 170), lerpHex("#6a3f22", "#875231", dawn), 0.8, 62);                               // the drawer
  card(c, box(490, 1500, 100, 24), "#e0b877", 0.8, 63);
  // the coffee
  if (s.spill > 0) {
    const r = s.spill;
    card(c, [[S.mug.x - 70, S.FRONT - 6], [S.mug.x - 70 - 150 * r, S.FRONT - 2], [S.mug.x - 40 - 120 * r, S.FRONT + 12], [S.mug.x + 80 * r, S.FRONT + 14], [S.mug.x + 60 * r, S.FRONT - 4]], "#5b3416", 0.2, 64);
  }
}
function monitor(c, s) {
  const sc = S.screen, m = S.monitor;
  card(c, [[m.x - 120, m.base], [m.x + 120, m.base], [m.x + 90, m.base - 22], [m.x - 90, m.base - 22]], "#c9c3d6", 1, 70);
  card(c, box(m.x - 26, sc.y + sc.h, 52, m.base - sc.y - sc.h - 10), "#aaa3bd", 1, 71);
  card(c, box(sc.x - 26, sc.y - 26, sc.w + 52, sc.h + 52), "#e6e1f0", 1.6, 72);
  drawScreen(scr, s, sc.w, sc.h, LOOK);
  c.save(); c.drawImage(scrC, sc.x, sc.y);
  c.globalAlpha = 0.18; c.fillStyle = grainP; c.globalCompositeOperation = "multiply"; c.fillRect(sc.x, sc.y, sc.w, sc.h); c.restore();
  // the screen's glow on the wall and desk
  const glow = s.screen.mode === "alarm" ? "rgba(255,60,80," : s.screen.mode === "ok" || s.screen.mode === "fine" ? "rgba(90,255,160," : "rgba(140,190,255,";
  const g = c.createRadialGradient(sc.x + sc.w / 2, sc.y + sc.h / 2, 60, sc.x + sc.w / 2, sc.y + sc.h / 2, 700);
  g.addColorStop(0, glow + `${0.22 * (1 - s.room.dawn * 0.7)})`); g.addColorStop(1, glow + "0)");
  c.save(); c.globalCompositeOperation = "screen"; c.fillStyle = g; c.fillRect(sc.x - 800, sc.y - 800, sc.w + 1600, 2400); c.restore();
}
function keyboard(c, s) {
  const k = S.keyboard;
  card(c, [[k.x0 - 10, k.y + k.h], [k.x1 + 10, k.y + k.h], [k.x1, k.y], [k.x0, k.y]], "#3d3a52", 1.2, 80);
  const keys = 12, kw = (k.x1 - k.x0) / keys;
  for (let i = 0; i < keys; i++) {
    const x = k.x0 + i * kw + 3;
    const name = Math.abs(x + kw / 2 - S.keys.del) < kw / 2 ? "del" : Math.abs(x + kw / 2 - S.keys.ctrl) < kw / 2 ? "ctrl" : Math.abs(x + kw / 2 - S.keys.z) < kw / 2 ? "z" : null;
    const down = s.keyDown && (s.keyDown === name || (s.keyDown === "ctrlz" && (name === "ctrl" || name === "z")));
    const col = name === "del" ? "#e8505b" : name ? "#ffd166" : "#f1eefc";
    card(c, box(x, k.y - 16 + (down ? 9 : 0), kw - 6, 22), col, down ? 0.2 : 0.7, 90 + i);
    if (name) { c.fillStyle = "#2b2540"; c.font = '700 15px "JetBrains Mono"'; c.textAlign = "center"; c.fillText(name === "del" ? "DEL" : name === "ctrl" ? "CTRL" : "Z", x + kw / 2 - 3, k.y + 1 + (down ? 9 : 0)); }
  }
}
function mug(c, s) {
  const m = s.mug; if (!m.show) return;
  const { w, h } = S.mug;
  c.save(); mugTransform(c, m);
  card(c, [[w / 2 - 6, -h * 0.75], [w / 2 + 40, -h * 0.7], [w / 2 + 40, -h * 0.3], [w / 2 - 6, -h * 0.25]], "#f2f2f2", 0.6, 100);
  card(c, box(w / 2 - 4, -h * 0.66, 30, h * 0.3), "#7a4b2a", 0.1, 101);
  card(c, box(-w / 2, -h, w, h), "#f6f1e6", 1, 102);
  card(c, box(-w / 2, -h * 0.62, w, 30), "#4d96ff", 0.2, 103);
  c.fillStyle = "#ffffff"; c.font = '700 22px "JetBrains Mono"'; c.textAlign = "center"; c.fillText("</>", 0, -h * 0.62 + 23);
  c.restore();
}
// the characters: drawn on their own layer, then given a white cut edge and a shadow
function cutout(c, drawFn) {
  lay.setTransform(1, 0, 0, 1, 0, 0); lay.clearRect(0, 0, W, H);
  lay.save(); lay.setTransform(c.getTransform()); drawFn(lay); lay.restore();
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  c.filter = "brightness(0) invert(1)";
  const e = 6;
  for (let i = 0; i < 12; i++) { const q = (i / 12) * 6.283; c.drawImage(layC, Math.cos(q) * e, Math.sin(q) * e); }
  c.filter = "none";
  c.shadowColor = "rgba(20,10,40,0.45)"; c.shadowBlur = 14; c.shadowOffsetX = 8; c.shadowOffsetY = 10;
  c.drawImage(layC, 0, 0);
  c.restore();
}
function fx(c, s) {
  for (const f of s.fx) {
    if (f.kind === "stars") for (let i = 0; i < 4; i++) {
      const q = s.t * 5 + (i / 4) * 6.283;
      star(c, f.x + Math.cos(q) * 90, f.y + Math.sin(q) * 26, 22, "#ffd166", 110 + i);
    }
    if (f.kind === "speed") for (let i = 0; i < 6; i++) card(c, box(f.x - f.dir * (120 + i * 30), f.y - 120 + i * 50, -f.dir * 160, 10), "rgba(255,255,255,0.75)", 0.3, 120 + i);
    if (f.kind === "zzz") ["z", "Z", "Z"].forEach((z, i) => {
      const k = (s.t * 0.6 + i / 3) % 1;
      c.save(); c.globalAlpha = Math.sin(k * Math.PI); c.font = `700 ${30 + i * 12}px "Mali"`; c.fillStyle = "#e6e1f0";
      c.fillText(z, f.x + k * 60 + i * 10, f.y - k * 120); c.restore();
    });
    if (f.kind === "impact") { const r = 40 + f.k * 140; for (let i = 0; i < 10; i++) { const q = (i / 10) * 6.283; card(c, [[f.x + Math.cos(q) * r * 0.5, f.y + Math.sin(q) * r * 0.5], [f.x + Math.cos(q + 0.12) * r, f.y + Math.sin(q + 0.12) * r], [f.x + Math.cos(q - 0.12) * r, f.y + Math.sin(q - 0.12) * r]], "#ffd166", 0.4, 130 + i); } }
    if (f.kind === "sparkle") for (let i = 0; i < 6; i++) { const q = (i / 6) * 6.283 + f.k * 2; star(c, f.x + Math.cos(q) * 110 * f.k, f.y + Math.sin(q) * 80 * f.k, 18 * (1 - f.k * 0.5), "#fff3a3", 140 + i); }
    if (f.kind === "hearts") for (let i = 0; i < 3; i++) { const k = (s.t * 0.5 + i / 3) % 1; heart(c, f.x + Math.sin(k * 6 + i) * 30 + i * 40, f.y - k * 160, 20, `rgba(255,111,145,${Math.sin(k * Math.PI)})`); }
  }
  for (const p of pixels(s.pix)) { c.globalAlpha = p.a; card(c, box(p.x, p.y, p.s, p.s), p.col, 0.4, 150); c.globalAlpha = 1; }
}
function star(c, x, y, r, col, i) {
  card(c, Array.from({ length: 10 }, (_, k) => { const q = (k / 10) * 6.283 - 1.57, rr2 = k % 2 ? r * 0.45 : r; return [x + Math.cos(q) * rr2, y + Math.sin(q) * rr2]; }), col, 0.5, i);
}
function heart(c, x, y, r, col) {
  c.save(); c.fillStyle = col; c.beginPath(); c.moveTo(x, y + r * 0.9);
  c.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.6, y - r * 1.3, x, y - r * 0.4);
  c.bezierCurveTo(x + r * 0.6, y - r * 1.3, x + r * 1.6, y - r * 0.2, x, y + r * 0.9); c.fill(); c.restore();
}
function lerpHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const m = (sh) => Math.round(((pa >> sh) & 255) + ((((pb >> sh) & 255) - ((pa >> sh) & 255)) * t));
  return `rgb(${m(16)},${m(8)},${m(0)})`;
}

const SUB = { font: '700 "Mali"', size: 62, fill: "#2b2540", ink: "#2b2540", box: "#fff8e7", boxA: 0.96, boxR: 18, y: 1610, maxW: 860, tag: true,
  who: { K: "#2f7d46", B: "#b3122e", N: "#2b2540" }, tagInk: "#fff8e7" };
const TITLE = { font: '700 "Mali"', big: 104, small: 52, fill: "#fff8e7", fill2: "#ffd166", stroke: "#2b2540", strokeW: 14, y: 300 };
const CTA = { font: '700 "Mali"', size: 50, bg: "#fff8e7", fg: "#2b2540", y: 360, r: 22 };

export function render(tReal) {
  const t = Math.floor(tReal * 12) / 12;                 // stop-motion: 12 drawings a second
  step = Math.floor(tReal * 12);
  const s = state(t);
  out.setTransform(1, 0, 0, 1, 0, 0);
  out.fillStyle = "#1a1c3a"; out.fillRect(0, 0, W, H);
  applyCam(out, s.cam);
  room(out, s); desk(out, s); monitor(out, s); keyboard(out, s);
  if (s.mug.rot > 2 || s.mug.tilt) { if (s.bug) cutout(out, (c) => drawBug(c, s.bug)); mug(out, s); }
  cutout(out, (c) => { drawKek(c, s.kek); if (s.bug && !(s.mug.rot > 2 || s.mug.tilt)) drawBug(c, s.bug); });
  if (!(s.mug.rot > 2 || s.mug.tilt)) mug(out, s);
  fx(out, s);
  // the light of the room: an alarm wash, the dawn
  out.setTransform(1, 0, 0, 1, 0, 0);
  if (s.room.red > 0) { out.fillStyle = `rgba(255,40,60,${0.28 * s.room.red})`; out.globalCompositeOperation = "multiply"; out.fillRect(0, 0, W, H); out.globalCompositeOperation = "source-over"; }
  out.globalAlpha = 0.22; out.globalCompositeOperation = "multiply"; out.fillStyle = grainP; out.fillRect(0, 0, W, H);
  out.globalAlpha = 1; out.globalCompositeOperation = "source-over";
  const v = out.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(20,10,40,0.45)"); out.fillStyle = v; out.fillRect(0, 0, W, H);
  titleCard(out, s, TITLE); subtitle(out, s, SUB); ctaCard(out, s, CTA);
  if (s.fade < 1) { out.fillStyle = `rgba(0,0,0,${1 - s.fade})`; out.fillRect(0, 0, W, H); }
}

await fonts(['700 60px "Mali"', '500 30px "JetBrains Mono"', '700 30px "JetBrains Mono"']);
const T = await load();
boot(render, T);
