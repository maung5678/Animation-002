// =============================================================================
//  pixel.js · JavaScript (Canvas 2D) — Look C: "พิกเซลอาร์ต" (8-bit game).
//  The whole stage is drawn into a 216 × 384 picture, every pixel is snapped to
//  an 18-colour palette with ordered (Bayer) dithering, and the result is
//  blown up five times with hard edges, under faint CRT scanlines. Words come
//  in a game's dialogue box, typed out letter by letter, with a HUD on top.
// =============================================================================
import { drawKek, drawBug } from "./rig.js";
import { W, H, STAGE, load, state, clamp, lerp } from "./story.js";
import { F, applyCam, canvas, mugTransform, pixels, drawScreen, clockAngles, fonts, boot, SOUNDS } from "./kit.js";

const K = 5, LW = W / K, LH = H / K;
const out = document.getElementById("screen").getContext("2d");
const [loC, lo] = canvas(LW, LH);
const [scrC, scr] = canvas(560, 360);
const S = STAGE;

const PAL = ["#0d0b1e", "#1f1b3a", "#2e2a5c", "#463f8c", "#6d6fd1", "#a8b5ff", "#f4f4f4", "#ffd23f", "#ff8c42", "#e43b44",
  "#a2263c", "#3cb043", "#1f6f3a", "#8a5a3b", "#5a3a26", "#c4a484", "#ffb3a7", "#38b6ff"].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v / 16 - 0.5) * 34);
const cache = new Map();
function quantize() {
  const img = lo.getImageData(0, 0, LW, LH), d = img.data;
  for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) {
    const i = (y * LW + x) * 4, b = BAYER[(y & 3) * 4 + (x & 3)];
    const r = Math.min(255, Math.max(0, d[i] + b)), g = Math.min(255, Math.max(0, d[i + 1] + b)), bl = Math.min(255, Math.max(0, d[i + 2] + b));
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (bl >> 3);
    let best = cache.get(key);
    if (best === undefined) {
      let bd = 1e9;
      for (let k = 0; k < PAL.length; k++) {
        const p = PAL[k], dr = r - p[0], dg = g - p[1], db = bl - p[2];
        const dd = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
        if (dd < bd) { bd = dd; best = k; }
      }
      cache.set(key, best);
    }
    const p = PAL[best]; d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = 255;
  }
  lo.putImageData(img, 0, 0);
}

const LOOK = {
  bg: "#1f1b3a", bar: "#2e2a5c", ink: "#f4f4f4", dim: "#a8b5ff", k: "#ff8c42", f: "#ffd23f", v: "#38b6ff", s: "#3cb043", c: "#6d6fd1",
  e: "#ffb3a7", bad: "#e43b44", badDark: "#a2263c", ok: "#3cb043", okBg: "#1f3a2a", mono: '700 "JetBrains Mono"', monoBold: '700 "JetBrains Mono"',
  thai: '600 "Chakra Petch"', thaiBold: '600 "Chakra Petch"', pixel: true,
};
const R = (c, x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };

function room(c, s) {
  const dawn = s.room.dawn;
  R(c, -400, -400, W + 800, S.deskBack + 400, dawn > 0.5 ? "#6d6fd1" : "#2e2a5c");
  for (let y = -400; y < S.deskBack; y += 60) for (let x = -400 + ((y / 60) % 2) * 60; x < W + 400; x += 120) R(c, x, y, 110, 50, dawn > 0.5 ? "#7a7ce0" : "#342f66");   // bricks
  const w = S.window;
  R(c, w.x - 20, w.y - 20, w.w + 40, w.h + 40, "#c4a484");
  const sky = c.createLinearGradient(0, w.y, 0, w.y + w.h);
  sky.addColorStop(0, dawn > 0.02 ? lerpHex("#1f1b3a", "#ff8c42", dawn) : "#0d0b1e"); sky.addColorStop(1, lerpHex("#2e2a5c", "#ffd23f", dawn));
  R(c, w.x, w.y, w.w, w.h, sky);
  for (let i = 0; i < 16; i++) if ((Math.floor(s.t * 3) + i) % 5) R(c, w.x + ((i * 97) % w.w), w.y + ((i * 53) % (w.h * 0.55)), 6, 6, dawn > 0.6 ? "#ffd23f" : "#f4f4f4");
  R(c, w.x + w.w * 0.68, w.y + lerp(80, 280, dawn), 70, 70, dawn > 0.5 ? "#ffd23f" : "#f4f4f4");
  [[0, 300], [50, 240], [95, 280], [140, 190], [200, 260], [250, 210], [300, 300]].forEach(([x, hh], i) => {
    R(c, w.x + x, w.y + hh, 70, w.h - hh, "#1f1b3a");
    for (let k = 0; k < 4; k++) if ((i + k + Math.floor(s.t)) % 3) R(c, w.x + x + 14 + (k % 2) * 26, w.y + hh + 24 + Math.floor(k / 2) * 40, 14, 16, dawn > 0.5 ? "#463f8c" : "#ffd23f");
  });
  R(c, w.x + w.w / 2 - 10, w.y, 20, w.h, "#c4a484"); R(c, w.x, w.y + w.h / 2 - 10, w.w, 20, "#c4a484");
  // the clock: a square game clock with a digital face
  const k = S.clock;
  R(c, k.x - k.r - 10, k.y - k.r * 0.6 - 10, k.r * 2 + 20, k.r * 1.2 + 20, "#e43b44");
  R(c, k.x - k.r, k.y - k.r * 0.6, k.r * 2, k.r * 1.2, "#0d0b1e");
  const mins = Math.floor(s.clock), hh = Math.floor(mins / 60) % 12 || 12, mm = mins % 60;
  c.font = F('700 "JetBrains Mono"', 64); c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#e43b44";
  c.fillText(`${String(hh).padStart(2, "0")}${Math.floor(s.t * 2) % 2 ? ":" : " "}${String(mm).padStart(2, "0")}`, k.x, k.y + 4);
  // a poster: a game cartridge label
  R(c, 90, 640, 170, 150, "#ffd23f"); R(c, 105, 655, 140, 70, "#e43b44");
  c.font = F('700 "JetBrains Mono"', 30); c.fillStyle = "#0d0b1e"; c.fillText("DEPLOY", 175, 760);
}
function desk(c, s) {
  R(c, -400, S.deskBack, W + 800, S.deskFront - S.deskBack, "#8a5a3b");
  for (let x = -400; x < W + 400; x += 90) R(c, x, S.deskBack + 40 + ((x / 90) % 3) * 30, 50, 8, "#5a3a26");
  R(c, -400, S.deskFront, W + 800, 900, "#5a3a26");
  R(c, -400, S.deskFront, W + 800, 14, "#c4a484");
  R(c, 160, 1430, 760, 170, "#4a2e1e"); R(c, 490, 1500, 100, 24, "#c4a484");
  if (s.spill > 0) { const r = s.spill; R(c, S.mug.x - 70 - 150 * r, S.FRONT - 8, 150 * r + 70 + 80 * r, 22, "#4a2e1e"); }
}
function monitor(c, s) {
  const sc = S.screen, m = S.monitor;
  R(c, m.x - 120, m.base - 24, 240, 24, "#6d6fd1"); R(c, m.x - 28, sc.y + sc.h, 56, m.base - sc.y - sc.h, "#463f8c");
  R(c, sc.x - 30, sc.y - 30, sc.w + 60, sc.h + 60, "#a8b5ff"); R(c, sc.x - 30, sc.y + sc.h + 10, sc.w + 60, 20, "#6d6fd1");
  R(c, sc.x + sc.w - 30, sc.y + sc.h + 14, 14, 10, s.t % 1 < 0.5 ? "#3cb043" : "#1f6f3a");
  drawScreen(scr, s, sc.w, sc.h, LOOK);
  c.save(); c.imageSmoothingEnabled = true; c.drawImage(scrC, sc.x, sc.y); c.restore();
}
function keyboard(c, s) {
  const k = S.keyboard;
  R(c, k.x0 - 10, k.y, k.x1 - k.x0 + 20, k.h, "#1f1b3a");
  const keys = 12, kw = (k.x1 - k.x0) / keys;
  for (let i = 0; i < keys; i++) {
    const x = k.x0 + i * kw + 4, cx = x + kw / 2 - 4;
    const name = Math.abs(cx - S.keys.del) < kw / 2 ? "del" : Math.abs(cx - S.keys.ctrl) < kw / 2 ? "ctrl" : Math.abs(cx - S.keys.z) < kw / 2 ? "z" : null;
    const down = s.keyDown && (s.keyDown === name || (s.keyDown === "ctrlz" && (name === "ctrl" || name === "z")));
    R(c, x, k.y - 18 + (down ? 10 : 0), kw - 8, 24, name === "del" ? "#e43b44" : name ? "#ffd23f" : "#f4f4f4");
    R(c, x, k.y + 4 + (down ? 2 : 0), kw - 8, 6 - (down ? 4 : 0), "#6d6fd1");
  }
}
function mug(c, s) {
  const m = s.mug; if (!m.show) return;
  const { w, h } = S.mug;
  c.save(); mugTransform(c, m);
  R(c, w / 2 - 4, -h * 0.72, 44, 18, "#f4f4f4"); R(c, w / 2 + 26, -h * 0.72, 18, h * 0.44, "#f4f4f4"); R(c, w / 2 - 4, -h * 0.32, 44, 18, "#f4f4f4");
  R(c, -w / 2, -h, w, h, "#f4f4f4"); R(c, -w / 2, -h * 0.62, w, 32, "#38b6ff"); R(c, -w / 2 + 10, -h + 10, 18, h - 20, "#ffffff");
  c.restore();
}
function fx(c, s) {
  for (const f of s.fx) {
    if (f.kind === "stars") for (let i = 0; i < 4; i++) { const q = s.t * 6 + (i / 4) * 6.283; R(c, f.x + Math.cos(q) * 90 - 10, f.y + Math.sin(q) * 26 - 10, 20, 20, "#ffd23f"); }
    if (f.kind === "speed") for (let i = 0; i < 6; i++) R(c, f.x - f.dir * (110 + i * 25) - (f.dir > 0 ? 160 : 0), f.y - 120 + i * 50, 160, 10, "#f4f4f4");
    if (f.kind === "zzz") ["z", "Z", "Z"].forEach((z, i) => { const k = (s.t * 0.6 + i / 3) % 1; c.font = F('700 "JetBrains Mono"', 40 + i * 16); c.fillStyle = "#a8b5ff"; c.fillText(z, f.x + k * 60 + i * 10, f.y - k * 120); });
    if (f.kind === "impact") for (let i = 0; i < 8; i++) { const q = (i / 8) * 6.283, r = 40 + f.k * 150; R(c, f.x + Math.cos(q) * r - 12, f.y + Math.sin(q) * r - 12, 24, 24, i % 2 ? "#ffd23f" : "#f4f4f4"); }
    if (f.kind === "sparkle") for (let i = 0; i < 8; i++) { const q = (i / 8) * 6.283; R(c, f.x + Math.cos(q) * 120 * f.k - 8, f.y + Math.sin(q) * 90 * f.k - 8, 16, 16, "#ffd23f"); }
    if (f.kind === "hearts") for (let i = 0; i < 3; i++) { const k = (s.t * 0.5 + i / 3) % 1; heart(c, f.x + i * 50, f.y - k * 160, "#e43b44"); }
  }
  for (const p of pixels(s.pix, 40)) R(c, p.x, p.y, 20, 20, p.col);
}
function heart(c, x, y, col) {                         // a 7 × 6 pixel heart
  const m = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"];
  m.forEach((row, j) => [...row].forEach((b, i) => b === "1" && R(c, x + i * 7, y + j * 7, 7, 7, col)));
}
function lerpHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const m = (sh) => Math.round(((pa >> sh) & 255) + ((((pb >> sh) & 255) - ((pa >> sh) & 255)) * t));
  return `rgb(${m(16)},${m(8)},${m(0)})`;
}

// ------------------------------------------------- full-resolution layer --
function box(c, x, y, w, h) {                          // a game window: dark, a double white border
  c.fillStyle = "#0d0b1e"; c.fillRect(x, y, w, h);
  c.fillStyle = "#f4f4f4"; c.fillRect(x + 10, y + 10, w - 20, 6); c.fillRect(x + 10, y + h - 16, w - 20, 6);
  c.fillRect(x + 10, y + 10, 6, h - 20); c.fillRect(x + w - 16, y + 10, 6, h - 20);
}
function dialogue(c, s) {
  if (!s.sub) return;
  const { text, who, k, p } = s.sub;
  const n = Math.max(1, Math.round([...text].length * clamp(p * 1.35 + 0.05)));
  const shown = [...text].slice(0, n).join("");
  c.save(); c.globalAlpha = clamp(k * 3);
  const x = 50, y = 1440, w = W - 100, h = 250;
  box(c, x, y, w, h);
  if (who !== "N") {
    const name = who === "K" ? "เจ้าเก๊ก" : "บั๊ก";
    c.font = F('600 "Chakra Petch"', 46); const tw = c.measureText(name).width;
    box(c, x + 30, y - 62, tw + 70, 90);
    c.fillStyle = who === "K" ? "#3cb043" : "#e43b44"; c.textBaseline = "middle"; c.fillText(name, x + 65, y - 15);
  }
  c.font = F('600 "Chakra Petch"', 58); c.textBaseline = "top"; c.textAlign = "left";
  c.fillStyle = who === "N" ? "#ffd23f" : "#f4f4f4";
  // wrap at spaces into the box
  const words = shown.split(" "), lines = [""];
  for (const wd of words) { const tryL = lines[lines.length - 1] ? lines[lines.length - 1] + " " + wd : wd; if (c.measureText(tryL).width > w - 110) lines.push(wd); else lines[lines.length - 1] = tryL; }
  lines.slice(0, 2).forEach((l, i) => c.fillText(l, x + 55, y + 48 + i * 82));
  if (p > 0.75 && Math.floor(s.t * 3) % 2) { c.fillStyle = "#f4f4f4"; c.beginPath(); c.moveTo(x + w - 70, y + h - 60); c.lineTo(x + w - 40, y + h - 60); c.lineTo(x + w - 55, y + h - 40); c.fill(); }
  c.restore();
}
function hud(c, s) {
  c.fillStyle = "rgba(13,11,30,0.85)"; c.fillRect(0, 0, W, 96);
  c.font = F('700 "JetBrains Mono"', 40); c.textBaseline = "middle"; c.textAlign = "left"; c.fillStyle = "#f4f4f4";
  const beat = ["hook", "brag", "appear", "chase", "tired", "catch", "delete", "restore", "cta"].indexOf(s.beat) + 1;
  c.fillText(`STAGE ${beat}-9`, 34, 50);
  const bugs = s.screen.err ?? 1;
  c.fillStyle = bugs > 1 ? "#e43b44" : "#ffd23f"; c.textAlign = "center"; c.fillText(`BUG×${bugs}`, W / 2, 50);
  const hp = s.beat === "tired" ? 1 : s.beat === "chase" && s.u > 3.1 ? 2 : 3;
  for (let i = 0; i < 3; i++) { const col = i < hp ? "#e43b44" : "#463f8c"; heartFull(c, W - 250 + i * 72, 26, col); }
}
function heartFull(c, x, y, col) { const m = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"]; m.forEach((row, j) => [...row].forEach((b, i) => { if (b === "1") { c.fillStyle = col; c.fillRect(x + i * 8, y + j * 8, 8, 8); } })); }
function title(c, s) {
  if (s.title <= 0) return;
  c.save(); c.globalAlpha = s.title;
  box(c, 120, 200, W - 240, 290);
  c.textAlign = "center"; c.textBaseline = "middle";
  c.font = F('600 "Chakra Petch"', 48); c.fillStyle = "#a8b5ff"; c.fillText("เจ้าเก๊ก ตอน", W / 2, 270);
  c.font = F('600 "Chakra Petch"', 96); c.fillStyle = "#ffd23f"; c.fillText("บั๊กตัวสุดท้าย", W / 2, 385);
  c.restore();
}
function cta(c, s) {
  if (!s.cta) return;
  c.save(); c.translate(W / 2, 330); c.scale(s.cta, s.cta);
  box(c, -470, -110, 940, 220);
  c.textAlign = "center"; c.textBaseline = "middle"; c.font = F('600 "Chakra Petch"', 56); c.fillStyle = "#f4f4f4";
  c.fillText("เคยเจอบั๊กแบบนี้ไหม?", 0, -32);
  if (Math.floor(s.t * 2.5) % 2) { c.fillStyle = "#ffd23f"; c.fillText("▶ กดคอมเมนต์เลย", 0, 40); }
  c.restore();
}
function flash(c, s) {                                   // a one-frame flash on the big hits
  for (const q of s.cues) if (["crash", "thump", "zap", "key", "land"].includes(q.name) && q.age < 1 / 30 + 0.001) { c.fillStyle = "rgba(255,255,255,0.35)"; c.fillRect(0, 0, W, H); }
}

export function render(t) {
  const s = state(t);
  lo.setTransform(1, 0, 0, 1, 0, 0); lo.fillStyle = "#0d0b1e"; lo.fillRect(0, 0, LW, LH);
  lo.imageSmoothingEnabled = false;
  applyCam(lo, s.cam, 1 / K);
  room(lo, s); desk(lo, s); monitor(lo, s); keyboard(lo, s);
  const under = s.mug.rot > 2 || s.mug.tilt;
  if (under) { if (s.bug) drawBug(lo, s.bug); mug(lo, s); }
  drawKek(lo, s.kek);
  if (!under) { if (s.bug) drawBug(lo, s.bug); mug(lo, s); }
  fx(lo, s);
  lo.setTransform(1, 0, 0, 1, 0, 0);
  if (s.room.red > 0) { lo.fillStyle = `rgba(228,59,68,${0.35 * s.room.red})`; lo.fillRect(0, 0, LW, LH); }
  quantize();
  out.setTransform(1, 0, 0, 1, 0, 0); out.imageSmoothingEnabled = false;
  out.drawImage(loC, 0, 0, W, H);
  for (let y = 0; y < H; y += K) { out.fillStyle = "rgba(0,0,0,0.13)"; out.fillRect(0, y + K - 1, W, 1); }   // scanlines
  const v = out.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 0.78);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.5)"); out.fillStyle = v; out.fillRect(0, 0, W, H);
  flash(out, s); hud(out, s); title(out, s); dialogue(out, s); cta(out, s);
  if (s.fade < 1) { out.fillStyle = `rgba(0,0,0,${1 - s.fade})`; out.fillRect(0, 0, W, H); }
}

await fonts(['600 60px "Chakra Petch"', '700 30px "JetBrains Mono"']);
const T = await load();
boot(render, T);
