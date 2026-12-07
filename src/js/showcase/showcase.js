// =============================================================================
//  showcase.js · JavaScript — "พิมพ์เขียว → โค้ด": a 12-second card that puts the
//  blueprint image beside the character the TypeScript rig draws, wipes from the
//  blueprint face to our redesign (level, equal eyes: the blueprint read cross-eyed), then shows how far the code takes it beyond
//  a single still: every expression of the rig, alive.
//  Capture: window.__pk.render(t) like the film, so capture.mjs records it.
// =============================================================================
import { drawKek, defaultPose, EXPR, ARMS } from "./rig.js";

const W = 1920, H = 1080, DUR = 12;
const cv = document.getElementById("screen");
const ctx = cv.getContext("2d");
const img = new Image();
img.src = "blueprint.jpg";

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const back = (x) => { x = clamp(x); const c = 1.7; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
const TH = { smug: "เก๊ก", neutral: "ปกติ", curious: "สงสัย", shock: "ตกใจ", happy: "ดีใจ", angry: "โกรธ", soft: "อ่อนโยน",
  sad: "เศร้า", closed: "หลับตา", smugShut: "เก๊กหลับตา", dizzy: "มึนงง", wink: "ขยิบตา", think: "ครุ่นคิด", gentle: "ยิ้มอ่อน" };
const HEAD = '800 64px "Kanit", sans-serif';

// the blueprint's framing, measured on the 736 px image: head 106–668 wide, top at 78
const FIT = { scale: 4.55, x: 0.531, y: 1.411 };       // feet below the frame, as in the image

function bluePanel(x, y, s) {
  const g = ctx.createLinearGradient(x + s, y, x, y + s);
  g.addColorStop(0, "#33ccff"); g.addColorStop(1, "#1a73e8");
  ctx.fillStyle = g; ctx.fillRect(x, y, s, s);
}

function character(x, y, s, t, over = {}) {
  const p = Object.assign(defaultPose(), EXPR.smug, over);
  [p.armL, p.armR] = ARMS.hips();
  p.x = x + s * FIT.x; p.y = y + s * FIT.y; p.scale = FIT.scale * s / 736; p.shadow = 0;
  p.bob = Math.sin(t * 2.4) * 1.2;                                  // breathing
  const blink = Math.abs(((t + 0.4) % 3.1) - 0.08) < 0.08;
  if (blink) { p.eyeL = { ...p.eyeL, open: 0 }; p.eyeR = { ...p.eyeR, open: 0 }; }
  Object.assign(p, over);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, s, s); ctx.clip();
  drawKek(ctx, p);
  ctx.restore();
}

function label(text, x, y, size = 34, color = "#e8eefc", align = "center") {
  ctx.font = `700 ${size}px "Mali", sans-serif`; ctx.textAlign = align;
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}

function title(text, a) {
  ctx.globalAlpha = a; ctx.font = HEAD; ctx.textAlign = "center"; ctx.fillStyle = "#ffffff";
  ctx.fillText(text, W / 2, 112); ctx.globalAlpha = 1;
}

export function render(t) {
  ctx.fillStyle = "#0b1730"; ctx.fillRect(0, 0, W, H);
  const S = 760, Y = 190;
  if (t < 4.6) {                                   // 1 · side by side, the code draws itself
    const a = ease(t / 0.6);
    title("พิมพ์เขียว → ตัวละครที่โค้ดวาดเอง", a);
    const lx = 140, rx = W - 140 - S;
    ctx.globalAlpha = a;
    ctx.drawImage(img, lx, Y, S, S);
    bluePanel(rx, Y, S);
    character(rx, Y, S, t, { draw: clamp((t - 0.5) / 1.6), fill: clamp((t - 1.7) / 0.6) });
    label("พิมพ์เขียว (รูปที่ให้มา)", lx + S / 2, Y + S + 60);
    label("วาดสดด้วยโค้ด · TypeScript rig", rx + S / 2, Y + S + 60);
    ctx.font = '500 26px "JetBrains Mono", monospace'; ctx.fillStyle = "#7fb2ff";
    ctx.fillText("drawKek(ctx, pose)", rx + S / 2, Y + S + 104);
    ctx.globalAlpha = 1;
  } else if (t < 8.2) {                             // 2 · overlay: a wipe from the blueprint face to our redesigned one
    const u = t - 4.6, m = ease(u / 0.7);
    const S2 = 800, x = (W - S2) / 2, y = 160;
    title("พิมพ์เขียว → จัดวางหน้าใหม่ ไม่ให้ตาเหล่", 1);
    ctx.drawImage(img, x, y, S2, S2);
    const wipe = x + S2 * (0.5 + 0.42 * Math.sin((u - 0.7) * 1.9) * m);
    ctx.save(); ctx.beginPath(); ctx.rect(wipe, y, x + S2 - wipe, S2); ctx.clip();
    bluePanel(x, y, S2); character(x, y, S2, t + 4);
    ctx.restore();
    ctx.fillStyle = "#ffe36b"; ctx.fillRect(wipe - 3, y - 10, 6, S2 + 20);
    label("◀ พิมพ์เขียว", wipe - 24, y + S2 + 60, 30, "#e8eefc", "right");
    label("หน้าใหม่ ▶", wipe + 24, y + S2 + 56, 30, "#e8eefc", "left");
  } else {                                          // 3 · beyond the still: 14 expressions, alive
    const u = t - 8.2;
    title("จากภาพนิ่งภาพเดียว → 14 สีหน้า ท่าทาง และโลกทั้งใบ", ease(u / 0.5));
    const keys = Object.keys(EXPR), cols = 7, cs = 236, gap = 20;
    const x0 = (W - cols * cs - (cols - 1) * gap) / 2, y0 = 200;
    keys.forEach((k, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      const k2 = back((u - i * 0.07) / 0.45);
      if (k2 <= 0) return;
      const x = x0 + c * (cs + gap), y = y0 + r * (cs + 120);
      ctx.save();
      ctx.translate(x + cs / 2, y + cs / 2); ctx.scale(k2, k2); ctx.translate(-cs / 2, -cs / 2);
      bluePanel(0, 0, cs);
      const p = { ...EXPR[k] };
      character(0, 0, cs, t + i, p);
      ctx.restore();
      ctx.globalAlpha = clamp(k2);
      label(TH[k] || k, x + cs / 2, y + cs + 48, 30, "#cfe0ff");
      ctx.globalAlpha = 1;
    });
  }
  // fade in / out
  const f = Math.min(clamp(t / 0.3), clamp((DUR - t) / 0.4));
  if (f < 1) { ctx.fillStyle = `rgba(0,0,0,${1 - f})`; ctx.fillRect(0, 0, W, H); }
}

await Promise.all([
  img.decode(),
  ...['800 64px "Kanit"', '700 34px "Mali"', '500 26px "JetBrains Mono"'].flatMap((f) => [document.fonts.load(f, "พิมพ์เขียว"), document.fonts.load(f, "drawKek ▶")]),
]);
await document.fonts.ready;
window.__pk = { render: (t) => { render(t); return true; }, duration: DUR, fps: 30, frames: DUR * 30 };
window.__pkReady = true;
if (!new URLSearchParams(location.search).has("capture")) {
  const t0 = performance.now();
  const loop = () => { render(((performance.now() - t0) / 1000) % DUR); requestAnimationFrame(loop); };
  loop();
}
