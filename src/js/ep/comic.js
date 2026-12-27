// =============================================================================
//  comic.js · JavaScript (Canvas 2D) — Look D: "การ์ตูนช่อง" (motion comic).
//  A page that moves: bold flat colour under a halftone screen, heavy ink on
//  every edge, a white gutter round the panel, inset panels that punch in on
//  the big moments, speech balloons with tails for Kek and the bug, yellow
//  caption boxes for the narrator, speed lines and action bursts, and every
//  sound lettered on the page ("โครม!", "แป๊ะ!", "ปี๊บๆๆ!").
// =============================================================================
import { drawKek, drawBug } from "./rig.js";
import { W, H, STAGE, load, state, clamp, lerp, back, easeOut } from "./story.js";
import { F, applyCam, canvas, rr, mugTransform, pixels, drawScreen, clockAngles, fonts, boot, SOUNDS } from "./kit.js";

const out = document.getElementById("screen").getContext("2d");
const [sceneC, scene] = canvas(W, H);
const [insetC, inset] = canvas(W, H);
const [layC, lay] = canvas(W, H);
const [scrC, scr] = canvas(560, 360);
const S = STAGE;
const INK = "#111018", INKW = 7;

// the halftone screen: dots on a 45° grid
const [dotC, dot] = canvas(24, 24);
dot.fillStyle = "#000"; for (const [x, y] of [[6, 6], [18, 18]]) { dot.beginPath(); dot.arc(x, y, 4.2, 0, 7); dot.fill(); }
const dotP = out.createPattern(dotC, "repeat");

const LOOK = {
  bg: "#0f1d3a", bar: "#1b2d55", ink: "#ffffff", dim: "#9fb3d9", k: "#ff7eb6", f: "#ffd23f", v: "#5ce1e6", s: "#a6ff8f", c: "#7d8fbf",
  e: "#ffb3a7", bad: "#ff2e4d", badDark: "#99112a", ok: "#36e07a", okBg: "#0f3a24", mono: '700 "JetBrains Mono"', monoBold: '700 "JetBrains Mono"',
  thai: '800 "Kanit"', thaiBold: '800 "Kanit"',
};

function shape(c, pts, fill, w = INKW) {
  c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
  c.fillStyle = fill; c.fill(); c.lineJoin = "round"; c.lineWidth = w; c.strokeStyle = INK; c.stroke();
}
const box = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
function halftone(c, x, y, w, h, a = 0.18) { c.save(); c.globalAlpha = a; c.fillStyle = dotP; c.fillRect(x, y, w, h); c.restore(); }

function room(c, s) {
  const dawn = s.room.dawn;
  c.fillStyle = dawn > 0.5 ? "#7aa7ff" : "#2445a8"; c.fillRect(-400, -400, W + 800, S.deskBack + 400);
  const g = c.createLinearGradient(0, 0, 0, S.deskBack); g.addColorStop(0, "rgba(0,0,30,0.35)"); g.addColorStop(1, "rgba(0,0,30,0)");
  c.fillStyle = g; c.fillRect(-400, -400, W + 800, S.deskBack + 400);
  halftone(c, -400, -400, W + 800, S.deskBack + 400, 0.16);
  const w = S.window;
  shape(c, box(w.x - 20, w.y - 20, w.w + 40, w.h + 40), "#ffe9b8");
  c.save(); c.beginPath(); c.rect(w.x, w.y, w.w, w.h); c.clip();
  c.fillStyle = dawn > 0.02 ? lerpHex("#141c4d", "#ff9a5a", dawn) : "#141c4d"; c.fillRect(w.x, w.y, w.w, w.h);
  halftone(c, w.x, w.y + w.h * 0.4, w.w, w.h, 0.25);
  c.beginPath(); c.arc(w.x + w.w * 0.7, w.y + lerp(110, 300, dawn), 48, 0, 7); c.fillStyle = dawn > 0.5 ? "#ffd23f" : "#fff6d0"; c.fill(); c.lineWidth = 5; c.strokeStyle = INK; c.stroke();
  [[0, 300], [50, 240], [95, 280], [140, 190], [200, 260], [250, 210], [300, 300]].forEach(([x, hh], i) => {
    shape(c, box(w.x + x, w.y + hh, 70, w.h - hh + 20), dawn > 0.5 ? "#5a4a8a" : "#0b1033", 5);
    for (let k = 0; k < 4; k++) if ((i + k) % 3) { c.fillStyle = dawn > 0.5 ? "#7d6fb0" : "#ffd23f"; c.fillRect(w.x + x + 14 + (k % 2) * 26, w.y + hh + 24 + Math.floor(k / 2) * 40, 14, 16); }
  });
  c.restore();
  shape(c, box(w.x + w.w / 2 - 9, w.y, 18, w.h), "#ffe9b8", 5); shape(c, box(w.x, w.y + w.h / 2 - 9, w.w, 18), "#ffe9b8", 5);
  // the clock
  const k = S.clock, a = clockAngles(s.clock);
  c.beginPath(); c.arc(k.x, k.y, k.r + 12, 0, 7); c.fillStyle = "#ff2e4d"; c.fill(); c.lineWidth = INKW; c.strokeStyle = INK; c.stroke();
  c.beginPath(); c.arc(k.x, k.y, k.r, 0, 7); c.fillStyle = "#fffdf2"; c.fill(); c.stroke();
  for (const [ang, len, wd] of [[a.h, 0.5, 12], [a.m, 0.8, 8]]) {
    c.beginPath(); c.moveTo(k.x, k.y); c.lineTo(k.x + Math.sin(ang) * k.r * len, k.y - Math.cos(ang) * k.r * len); c.lineWidth = wd; c.lineCap = "round"; c.stroke();
  }
  // a poster: "DEPLOY FRIDAY" in a burst
  burst(c, 180, 720, 95, 70, "#ffd23f", 12);
  c.save(); c.translate(180, 722); c.rotate(-0.12); c.font = F('800 "Kanit"', 34); c.textAlign = "center"; c.textBaseline = "middle";
  c.fillStyle = INK; c.fillText("DEPLOY", 0, -16); c.fillText("ศุกร์!", 0, 22); c.restore();
}
function burst(c, x, y, r1, r0, fill, n = 14, w = 6) {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) { const q = (i / (n * 2)) * 6.283, r = i % 2 ? r0 : r1; c.lineTo(x + Math.cos(q) * r, y + Math.sin(q) * r); }
  c.closePath(); c.fillStyle = fill; c.fill(); c.lineWidth = w; c.strokeStyle = INK; c.lineJoin = "round"; c.stroke();
}
function desk(c, s) {
  shape(c, box(-400, S.deskBack, W + 800, S.deskFront - S.deskBack), "#f08a3c");
  halftone(c, -400, S.deskBack, W + 800, 60, 0.22);
  shape(c, box(-400, S.deskFront, W + 800, 900), "#b4541f");
  halftone(c, -400, S.deskFront, W + 800, 900, 0.2);
  shape(c, box(160, 1430, 760, 170), "#9a4418"); shape(c, box(490, 1500, 100, 24), "#ffd23f", 5);
  if (s.spill > 0) {
    const r = s.spill;
    c.beginPath(); c.ellipse(S.mug.x - 40 - 30 * r, S.FRONT + 4, 40 + 130 * r, 12 + 6 * r, 0, 0, 7); c.fillStyle = "#4a2208"; c.fill(); c.lineWidth = 5; c.strokeStyle = INK; c.stroke();
  }
}
function monitor(c, s) {
  const sc = S.screen, m = S.monitor;
  shape(c, [[m.x - 120, m.base], [m.x + 120, m.base], [m.x + 90, m.base - 24], [m.x - 90, m.base - 24]], "#c7d0e6");
  shape(c, box(m.x - 26, sc.y + sc.h + 20, 52, m.base - sc.y - sc.h - 44), "#9aa6c4");
  shape(c, box(sc.x - 28, sc.y - 28, sc.w + 56, sc.h + 56), "#e8edf8", 8);
  halftone(c, sc.x - 28, sc.y + sc.h, sc.w + 56, 28, 0.3);
  drawScreen(scr, s, sc.w, sc.h, LOOK);
  c.drawImage(scrC, sc.x, sc.y);
  c.lineWidth = 5; c.strokeStyle = INK; c.strokeRect(sc.x, sc.y, sc.w, sc.h);
}
function keyboard(c, s) {
  const k = S.keyboard;
  shape(c, [[k.x0 - 10, k.y + k.h], [k.x1 + 10, k.y + k.h], [k.x1, k.y], [k.x0, k.y]], "#3b3f5c");
  const keys = 12, kw = (k.x1 - k.x0) / keys;
  for (let i = 0; i < keys; i++) {
    const x = k.x0 + i * kw + 4, cx = x + kw / 2 - 4;
    const name = Math.abs(cx - S.keys.del) < kw / 2 ? "del" : Math.abs(cx - S.keys.ctrl) < kw / 2 ? "ctrl" : Math.abs(cx - S.keys.z) < kw / 2 ? "z" : null;
    const down = s.keyDown && (s.keyDown === name || (s.keyDown === "ctrlz" && (name === "ctrl" || name === "z")));
    shape(c, box(x, k.y - 18 + (down ? 10 : 0), kw - 8, 24), name === "del" ? "#ff2e4d" : name ? "#ffd23f" : "#ffffff", 4);
  }
}
function mug(c, s) {
  const m = s.mug; if (!m.show) return;
  const { w, h } = S.mug;
  c.save(); mugTransform(c, m);
  c.beginPath(); c.arc(w / 2 + 6, -h * 0.5, 30, -1.3, 1.3); c.lineWidth = 20; c.strokeStyle = INK; c.stroke(); c.lineWidth = 10; c.strokeStyle = "#ffffff"; c.stroke();
  shape(c, box(-w / 2, -h, w, h), "#ffffff");
  shape(c, box(-w / 2, -h * 0.62, w, 32), "#2ec4ff", 5);
  halftone(c, w / 4, -h, w / 4, h, 0.3);
  c.restore();
}
function inked(c, fn) {                                 // characters: a heavy ink edge behind the drawing
  lay.setTransform(1, 0, 0, 1, 0, 0); lay.clearRect(0, 0, W, H);
  lay.save(); lay.setTransform(c.getTransform()); fn(lay); lay.restore();
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  c.filter = "brightness(0)";
  const e = 4.5 * (c.getTransform().a > 0 ? 1 : 1);
  for (let i = 0; i < 10; i++) { const q = (i / 10) * 6.283; c.drawImage(layC, Math.cos(q) * e, Math.sin(q) * e); }
  c.filter = "none"; c.drawImage(layC, 0, 0); c.restore();
}
function lines(c, s) {                                  // speed lines and action bursts
  for (const f of s.fx) {
    if (f.kind === "speed") {
      c.save(); c.lineCap = "round";
      for (let i = 0; i < 9; i++) { const y = f.y - 160 + i * 38, l = 160 + (i % 3) * 80; c.beginPath(); c.moveTo(f.x - f.dir * 90, y); c.lineTo(f.x - f.dir * (90 + l), y); c.lineWidth = 6 - (i % 3) * 1.5; c.strokeStyle = INK; c.stroke(); }
      c.restore();
    }
    if (f.kind === "impact") burst(c, f.x, f.y, 70 + f.k * 120, 40 + f.k * 60, "#ffd23f", 12);
    if (f.kind === "stars") for (let i = 0; i < 4; i++) { const q = s.t * 6 + (i / 4) * 6.283; star(c, f.x + Math.cos(q) * 90, f.y + Math.sin(q) * 26, 22); }
    if (f.kind === "sparkle") for (let i = 0; i < 6; i++) { const q = (i / 6) * 6.283; star(c, f.x + Math.cos(q) * 120 * f.k, f.y + Math.sin(q) * 90 * f.k, 20); }
    if (f.kind === "hearts") for (let i = 0; i < 3; i++) { const k = (s.t * 0.5 + i / 3) % 1; heart(c, f.x + i * 50, f.y - k * 160, 22); }
    if (f.kind === "zzz") ["Z", "Z", "Z"].forEach((z, i) => { const k = (s.t * 0.6 + i / 3) % 1; letter(c, z, f.x + k * 60 + i * 14, f.y - k * 120, 34 + i * 12, 0.1, "#ffffff"); });
  }
  for (const p of pixels(s.pix)) shape(c, box(p.x, p.y, p.s, p.s), p.col, 3);
}
function star(c, x, y, r) {
  shape(c, Array.from({ length: 10 }, (_, k) => { const q = (k / 10) * 6.283 - 1.57, rr2 = k % 2 ? r * 0.45 : r; return [x + Math.cos(q) * rr2, y + Math.sin(q) * rr2]; }), "#ffd23f", 4);
}
function heart(c, x, y, r) {
  c.beginPath(); c.moveTo(x, y + r * 0.9);
  c.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.6, y - r * 1.3, x, y - r * 0.4);
  c.bezierCurveTo(x + r * 0.6, y - r * 1.3, x + r * 1.6, y - r * 0.2, x, y + r * 0.9);
  c.fillStyle = "#ff4f8b"; c.fill(); c.lineWidth = 4; c.strokeStyle = INK; c.stroke();
}
function letter(c, txt, x, y, size, rot, fill = "#ffd23f", edge = "#ff2e4d") {
  c.save(); c.translate(x, y); c.rotate(rot);
  c.font = F('800 "Kanit"', size); c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
  c.lineWidth = size * 0.36; c.strokeStyle = INK; c.strokeText(txt, 0, 0);
  c.lineWidth = size * 0.16; c.strokeStyle = edge; c.strokeText(txt, 0, 0);
  c.fillStyle = fill; c.fillText(txt, 0, 0); c.restore();
}

function drawScene(c, s, cam) {
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "#111"; c.fillRect(0, 0, W, H);
  applyCam(c, cam);
  room(c, s); desk(c, s); monitor(c, s); keyboard(c, s);
  if (s.beat === "appear" && s.u > 1.85 && s.u < 2.8) { burst(c, s.kek.x, s.kek.y - 200, 330, 230, "#fff3a0", 18); }
  if (s.beat === "delete" && s.u > 3.2) burst(c, s.kek.x, s.kek.y - 200, 340, 240, "#ff8fa3", 18);
  const under = s.mug.rot > 2 || s.mug.tilt;
  if (under) { if (s.bug) inked(c, (l) => drawBug(l, s.bug)); mug(c, s); }
  inked(c, (l) => { drawKek(l, s.kek); if (s.bug && !under) drawBug(l, s.bug); });
  if (!under) mug(c, s);
  lines(c, s);
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (s.room.red > 0) { c.fillStyle = `rgba(255,30,60,${0.3 * s.room.red})`; c.globalCompositeOperation = "multiply"; c.fillRect(0, 0, W, H); c.globalCompositeOperation = "source-over"; }
}

// where a sound happens, for its lettering
function soundAt(name, s) {
  const k = s.kek, b = s.bug;
  const P = { crash: [S.mug.x, S.mug.y - 200], splash: [S.mug.x - 40, S.FRONT - 60], thump: [640, S.FRONT - 190], key: [k.x, k.y - 40],
    zap: [640, S.FRONT - 170], ding: [S.screen.x + S.screen.w * 0.5, S.screen.y - 40], alarm: [S.screen.x + S.screen.w * 0.5, S.screen.y - 60],
    glitch: [S.screen.x + 120, S.screen.y - 30], rewind: [S.screen.x + S.screen.w * 0.5, S.screen.y - 50], knuckle: [k.x + 80, k.y - 300],
    gasp: [k.x - 60, k.y - 380], grab: [k.x - 40, k.y - 300], sparkle: [640, S.FRONT - 220], clockspin: [S.clock.x, S.clock.y + 150] };
  if (P[name]) return P[name];
  if (b) return [b.x, b.y - 120];
  return [k.x, k.y - 330];
}
const LETTER = new Set(["crash", "splash", "thump", "key", "zap", "ding", "alarm", "glitch", "rewind", "knuckle", "gasp", "grab", "sparkle", "boing", "pop", "whoosh", "clockspin", "blep", "giggle", "land"]);

function toScreen(cam, x, y) { return [(x - cam.cx) * cam.z + W / 2, (y - cam.cy) * cam.z + H / 2]; }

function balloon(c, s, cam) {
  if (!s.sub || s.sub.who === "N") return;
  const { text, who, k } = s.sub;
  const sp = who === "K" ? s.kek : s.bug;
  if (!sp) return;
  const head = who === "K" ? toScreen(cam, sp.x, sp.y - 300 * (sp.scale / 1.5) + (sp.hop || 0)) : toScreen(cam, sp.x, sp.y - 60);
  c.save(); c.globalAlpha = clamp(k * 2);
  c.font = F('700 "Mali"', 58); c.textAlign = "center"; c.textBaseline = "middle";
  const words = text.split(" "); let L = [text];
  if (c.measureText(text).width > 640 && words.length > 1) { const m = Math.ceil(words.length / 2); L = [words.slice(0, m).join(" "), words.slice(m).join(" ")]; }
  const tw = Math.max(...L.map((l) => c.measureText(l).width)), bw = tw + 110, bh = L.length * 76 + 70;
  const bx = clamp(head[0], bw / 2 + 50, W - bw / 2 - 50), by = Math.max(bh / 2 + 140, head[1] - 170 - bh / 2);
  const pop = back(clamp(k * 1.6));
  c.translate(bx, by); c.scale(pop, pop);
  // the tail toward the speaker
  const tx = (head[0] - bx), ty = (head[1] - by) * 0.86;
  c.beginPath(); c.moveTo(-28, bh * 0.3); c.lineTo(tx * 0.8, Math.max(bh * 0.5 + 30, ty)); c.lineTo(28, bh * 0.3); c.closePath();
  c.fillStyle = "#ffffff"; c.fill(); c.lineWidth = 7; c.strokeStyle = INK; c.stroke();
  c.beginPath(); c.ellipse(0, 0, bw / 2, bh / 2, 0, 0, 7); c.fillStyle = "#ffffff"; c.fill(); c.stroke();
  c.beginPath(); c.moveTo(-30, bh * 0.3); c.lineTo(30, bh * 0.3); c.lineWidth = 12; c.strokeStyle = "#ffffff"; c.stroke();   // hide the seam
  c.fillStyle = who === "B" ? "#c8102e" : INK;
  L.forEach((l, i) => c.fillText(l, 0, (i - (L.length - 1) / 2) * 76 + 4));
  c.restore();
}
function caption(c, s) {                               // the narrator: a yellow caption box
  if (!s.sub || s.sub.who !== "N") return;
  const { text, k } = s.sub;
  c.save(); c.globalAlpha = clamp(k * 2);
  c.font = F('800 "Kanit"', 54); c.textBaseline = "middle";
  const words = text.split(" "); let L = [text];
  if (c.measureText(text).width > 820 && words.length > 1) { const m = Math.ceil(words.length / 2); L = [words.slice(0, m).join(" "), words.slice(m).join(" ")]; }
  const tw = Math.max(...L.map((l) => c.measureText(l).width));
  const x = 70, y = 1500, w = tw + 70, h = L.length * 72 + 44;
  c.translate(x, y); c.rotate(-0.015);
  shape(c, box(8, 10, w, h), INK, 1); shape(c, box(0, 0, w, h), "#ffe14d", 6);
  c.fillStyle = INK; L.forEach((l, i) => c.fillText(l, 35, 22 + 36 + i * 72));
  c.restore();
}
function sounds(c, s, cam) {
  for (const q of s.cues) {
    if (!LETTER.has(q.name)) continue;
    const [x, y] = toScreen(cam, ...soundAt(q.name, s));
    const k = back(clamp(q.age / 0.18)) * (1 - clamp((q.age - 0.5) / 0.2));
    if (k <= 0) continue;
    const big = ["crash", "thump", "alarm", "zap"].includes(q.name) ? 130 : 92;
    letter(c, SOUNDS[q.name], clamp(x, 200, W - 200), clamp(y, 260, 1350), big * k, Math.sin(q.name.length * 3) * 0.2,
      q.name === "alarm" ? "#ffffff" : "#ffd23f", q.name === "alarm" ? "#ff2e4d" : q.name === "ding" ? "#36e07a" : "#ff2e4d");
  }
}
// inset panels: a second camera on the big moments
function insetFor(s) {
  const u = s.u;
  if (s.beat === "catch" && u > 2.6) return { cam: { cx: 700, cy: S.FRONT - 50, z: 3.6 }, rect: [560, 300, 440, 520], rot: 0.03, k: clamp((u - 2.6) / 0.25) };
  if (s.beat === "delete" && u > 1.25 && u < 2.6) return { cam: { cx: S.keys.del, cy: S.ON_KEYS - 60, z: 3.0 }, rect: [80, 300, 460, 420], rot: -0.04, k: clamp((u - 1.25) / 0.2) };
  if (s.beat === "restore" && u > 0.35 && u < 1.6) return { cam: { cx: (S.keys.ctrl + S.keys.z) / 2, cy: S.ON_KEYS - 60, z: 2.6 }, rect: [560, 280, 460, 420], rot: 0.04, k: clamp((u - 0.35) / 0.2) };
  if (s.beat === "chase" && u > 3.1 && u < 4.4) return { cam: { cx: S.mug.x - 40, cy: S.FRONT - 120, z: 2.8 }, rect: [540, 280, 480, 460], rot: 0.05, k: clamp((u - 3.1) / 0.2) };
  return null;
}

const TITLE = { font: '800 "Kanit"', big: 112, small: 54, fill: "#ffe14d", fill2: "#ffffff", stroke: INK, strokeW: 18, y: 330 };
const CTA = { font: '800 "Kanit"', size: 50, bg: "#ffe14d", fg: INK, y: 300, r: 10, edge: INK, edgeW: 8 };
import { titleCard, ctaCard } from "./kit.js";

export function render(t) {
  const s = state(t);
  drawScene(scene, s, s.cam);
  out.setTransform(1, 0, 0, 1, 0, 0);
  out.fillStyle = "#fffdf5"; out.fillRect(0, 0, W, H);                // the page
  const G = 26;                                                         // the gutter
  out.save(); out.beginPath(); out.rect(G, G, W - 2 * G, H - 2 * G); out.clip();
  out.drawImage(sceneC, 0, 0); out.restore();
  out.lineWidth = 10; out.strokeStyle = INK; out.strokeRect(G, G, W - 2 * G, H - 2 * G);
  const ins = insetFor(s);
  if (ins) {
    drawScene(inset, s, ins.cam);
    const [x, y, w, h] = ins.rect, k = back(ins.k);
    out.save(); out.translate(x + w / 2, y + h / 2); out.rotate(ins.rot); out.scale(k, k);
    out.fillStyle = "#fffdf5"; out.fillRect(-w / 2 - 16, -h / 2 - 16, w + 32, h + 32);
    out.beginPath(); out.rect(-w / 2, -h / 2, w, h); out.save(); out.clip();
    out.drawImage(insetC, W / 2 - w / 2, H / 2 - h / 2, w, h, -w / 2, -h / 2, w, h); out.restore();
    out.lineWidth = 9; out.strokeStyle = INK; out.strokeRect(-w / 2, -h / 2, w, h);
    out.restore();
  }
  sounds(out, s, s.cam);
  balloon(out, s, s.cam);
  caption(out, s);
  titleCard(out, s, TITLE);
  ctaCard(out, s, CTA);
  if (s.fade < 1) { out.fillStyle = `rgba(0,0,0,${1 - s.fade})`; out.fillRect(0, 0, W, H); }
}
function lerpHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const m = (sh) => Math.round(((pa >> sh) & 255) + ((((pb >> sh) & 255) - ((pa >> sh) & 255)) * t));
  return `rgb(${m(16)},${m(8)},${m(0)})`;
}

await fonts(['800 60px "Kanit"', '700 60px "Mali"', '700 30px "JetBrains Mono"']);
const T = await load();
boot(render, T);
