// =============================================================================
//  kit.js · JavaScript — what the four looks share besides the performance:
//  the monitor's contents, the camera, the mug's pivot, the flying pixels of a
//  deleted bug, the subtitle, the title and the call to action, and the Thai
//  words for each sound. Each look passes its own palette and fonts ("look"),
//  so the same frame can be dressed four ways.
// =============================================================================
import { drawBug, defaultBug } from "./rig.js";
import { W, H, STAGE, clamp, lerp, ease, back } from "./story.js";

// "700 \"Mali\"" + 62 → "700 62px \"Mali\"" (a weight, if any, must come before the size)
export const F = (spec, size) => { const m = /^(\d+)\s+(.*)$/.exec(spec); return m ? `${m[1]} ${Math.round(size)}px ${m[2]}` : `${Math.round(size)}px ${spec}`; };

export function applyCam(ctx, cam, k = 1) {               // stage → screen (k: canvas scale)
  ctx.setTransform(cam.z * k, 0, 0, cam.z * k, (W / 2 - cam.cx * cam.z) * k, (H / 2 - cam.cy * cam.z) * k);
}
export function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; }

export function rr(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

// the mug turns about its middle; a tilt lifts its right rim (it pivots on the left one) (to peek under it)
export function mugTransform(c, m) {
  const { w, h } = STAGE.mug;
  c.translate(m.x, m.y + (m.hop || 0));
  if (m.tilt) { c.translate(-w / 2, 0); c.rotate(-m.tilt); c.translate(w / 2, 0); }
  c.translate(0, -h / 2); c.rotate(m.rot); c.translate(0, h / 2);
}

// a deleted bug: a cloud of pixels on its way into the screen (or back out)
export function pixels(p, n = 46) {
  if (!p) return [];
  const out = [];
  for (let i = 0; i < n; i++) {
    const r1 = Math.sin(i * 12.9898) * 43758.5453 % 1, r2 = Math.sin(i * 78.233) * 12345.678 % 1;
    const delay = Math.abs(r1) * 0.35, k = clamp((p.k - delay) / (1 - 0.35));
    const sx = p.from[0] + r1 * 60, sy = p.from[1] + r2 * 40;
    const curve = Math.sin(k * Math.PI) * (80 + Math.abs(r2) * 140);
    const x = lerp(sx, p.to[0] + r2 * 90, k), y = lerp(sy, p.to[1] + r1 * 60, k) - curve;
    const col = ["#c8102e", "#1b1b22", "#ff6f91", "#ffd23f", "#ffffff"][i % 5];
    out.push({ x, y, s: 10 + Math.abs(r1) * 12, col, a: p.dir > 0 ? 1 - k * 0.6 : 0.4 + k * 0.6 });
  }
  return out;
}

export const SOUNDS = {
  crash: "โครม!", thump: "ตึง!", pop: "ป๊อป!", boing: "ดึ๋ง!", whoosh: "ฟิ้ว!", key: "แป๊ะ!", zap: "ซู่ม!",
  ding: "ติ๊ง!", alarm: "ปี๊บๆๆ!", splash: "ซ่า!", knuckle: "กร๊อบ!", land: "ตุ้บ!", glitch: "ซ่าาา", rewind: "วี้ดดด!",
  sparkle: "วิ้ง!", grab: "หมับ!", chirp: "จิ๊บๆ", gasp: "เฮือก!", blep: "แบร่!", clockspin: "ติ๊กๆๆๆ", giggle: "คิกๆ",
};

// ------------------------------------------------------------- the screen --
const CODE = [
  ["k", "async function "], ["f", "deploy"], ["n", "(friday) {"], null,
  ["c", "  // ห้ามแตะ! ไม่รู้ทำไมมันเวิร์ก"], null,
  ["n", "  const "], ["v", "users"], ["n", " = await db.all();"], null,
  ["n", "  if (users."], ["v", "length"], ["n", " > 0) {"], null,
  ["n", "    "], ["e", "bug.hold(system);"], null,
  ["n", "  }"], null,
  ["k", "  return "], ["s", "\"ok\""], ["n", ";"], null,
  ["n", "}"], null,
  ["c", "// TODO: นอน"], null,
];
function codeLines() {                                    // [[ [cls, text], ... ], ...]
  const L = [[]];
  for (const t of CODE) t ? L[L.length - 1].push(t) : L.push([]);
  return L.filter((l) => l.length);
}
const LINES = codeLines();

/** draws the monitor's glass into c (w × h). look: { bg, ink, k, f, v, s, c, e, ok, bad, mono, thai, pixel } */
export function drawScreen(c, s, w, h, look) {
  const sc = s.screen, t = s.t;
  c.save();
  c.fillStyle = look.bg; c.fillRect(0, 0, w, h);
  const mode = sc.mode;
  const fs = Math.round(h * 0.062), lh = fs * 1.5;
  const code = (dim = 1, jitter = 0) => {
    c.font = F(look.mono, fs); c.textBaseline = "top";
    // the title bar
    c.globalAlpha = dim;
    c.fillStyle = look.bar; c.fillRect(0, 0, w, fs * 1.7);
    c.fillStyle = look.dim; c.fillText("deploy_friday.js", fs * 0.8, fs * 0.35);
    for (let i = 0; i < 3; i++) { c.fillStyle = ["#ff5f57", "#febc2e", "#28c840"][i]; c.beginPath(); c.arc(w - fs * (1 + i * 1.2), fs * 0.85, fs * 0.33, 0, 7); c.fill(); }
    const scroll = (sc.scroll || 0) % 1 * lh * 0;
    LINES.forEach((ln, i) => {
      let x = fs * 2.6, y = fs * 2.3 + i * lh - scroll;
      if (jitter) x += Math.sin(i * 7 + t * 60) * jitter;
      c.fillStyle = look.dim; c.globalAlpha = dim * 0.6; c.fillText(String(i + 1).padStart(2, " "), fs * 0.4, y);
      c.globalAlpha = dim;
      for (const [cls, txt] of ln) {
        c.font = F(/[\u0E00-\u0E7F]/.test(txt) ? look.thai : look.mono, fs);
        c.fillStyle = look[cls] || look.ink; c.fillText(txt, x, y);
        const tw = c.measureText(txt).width;
        if (cls === "e" && sc.err > 0) {                    // the red squiggle under the bug
          c.strokeStyle = look.bad; c.lineWidth = Math.max(1, fs * 0.12); c.beginPath();
          for (let q = 0; q <= tw; q += fs * 0.25) c.lineTo(x + q, y + fs * 1.15 + ((q / (fs * 0.25)) % 2 ? fs * 0.12 : 0));
          c.stroke();
        }
        x += tw;
      }
    });
    // the cursor
    if (Math.floor(t * 2) % 2 === 0) { c.fillStyle = look.ink; c.fillRect(fs * 2.6, fs * 2.3 + LINES.length * lh, fs * 0.55, fs * 1.05); }
    c.globalAlpha = 1;
  };
  const badge = (txt, bg, fg = "#fff", big = 1) => {
    c.font = F(look.thaiBold || look.thai, Math.round(fs * 1.05 * big)); c.textBaseline = "middle";
    const tw = c.measureText(txt).width, bw = tw + fs * 1.4 * big, bh = fs * 1.7 * big;
    c.fillStyle = bg; rr(c, w - bw - fs * 0.6, h - bh - fs * 0.6, bw, bh, look.pixel ? 0 : bh / 2); c.fill();
    c.fillStyle = fg; c.fillText(txt, w - bw - fs * 0.6 + fs * 0.7 * big, h - bh / 2 - fs * 0.6);
  };
  const center = (txt, size, col, y, font = look.thaiBold || look.thai) => {
    c.font = F(font, Math.round(size)); c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = col;
    c.fillText(txt, w / 2, y); c.textAlign = "left";
  };
  if (mode === "code" || mode === "bugface" || mode === "glitch") {
    code(mode === "bugface" ? 0.35 : 1, mode === "glitch" ? 14 : 0);
    if (sc.err) badge(`${sc.err} error`, look.bad, "#fff", 1 + 0.08 * Math.sin(t * 8));
  }
  if (mode === "glitch") {                                // slices, colour split and snow
    for (let i = 0; i < 9; i++) {
      const y = ((Math.sin(i * 91 + Math.floor(t * 24) * 13) + 1) / 2) * h, hh = 6 + (i % 3) * 10;
      c.drawImage(c.canvas, 0, y, w, hh, (Math.sin(i + t * 40) * 40), y, w, hh);
    }
    c.globalCompositeOperation = "lighter"; c.globalAlpha = 0.25; c.fillStyle = "#ff0040"; c.fillRect(0, 0, w, h); c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
  }
  if (mode === "bugface") {                               // the bug presses against the glass from inside
    const b = defaultBug(); b.time = t; b.scale = lerp(1.2, 3.4, ease(sc.k)); b.x = w * 0.52; b.y = h * 0.78; b.facing = -1;
    b.lid = 0.45; b.tongue = sc.k > 0.6 ? 1 : 0; b.hop = -Math.abs(Math.sin(t * 9)) * 6;
    drawBug(c, b);
  }
  if (mode === "deleting") {
    code(0.4);
    c.fillStyle = look.bar; rr(c, w * 0.12, h * 0.42, w * 0.76, h * 0.16, look.pixel ? 0 : 12); c.fill();
    c.fillStyle = look.bad; rr(c, w * 0.12, h * 0.42, w * 0.76 * sc.k, h * 0.16, look.pixel ? 0 : 12); c.fill();
    center("กำลังลบบั๊ก...", fs * 1.3, look.ink, h * 0.34);
  }
  if (mode === "ok") {
    c.fillStyle = look.okBg; c.fillRect(0, 0, w, h);
    const k = back(clamp((s.u - 1.7) / 0.35));
    center("✓", h * 0.34 * k, look.ok, h * 0.36, look.mono);
    center("0 errors", fs * 2.2 * k, look.ok, h * 0.64, look.monoBold || look.mono);
    center("พร้อม deploy!", fs * 1.25, look.ink, h * 0.82);
  }
  if (mode === "alarm") {
    c.fillStyle = sc.blink > 0.5 ? look.bad : look.badDark; c.fillRect(0, 0, w, h);
    c.font = F(look.mono, Math.round(fs * 0.8)); c.textBaseline = "top"; c.fillStyle = "rgba(255,255,255,0.55)";
    const errs = ["TypeError: system is undefined", "ReferenceError: bug is not defined", "PaymentService: crashed", "Login: 500", "db: connection lost", "Cart: NaN items"];
    for (let i = 0; i < 10; i++) c.fillText(errs[i % errs.length], fs * 0.6, fs * 0.5 + i * fs * 1.15 - ((s.t * 60) % (fs * 1.15)));
    center(`${sc.err} errors`, fs * 3.2 * (1 + 0.05 * Math.sin(t * 20)), "#ffffff", h * 0.5, look.monoBold || look.mono);
    center("ระบบล่ม!", fs * 1.6, "#fff4b0", h * 0.75);
  }
  if (mode === "rewind") {
    c.fillStyle = look.bg; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 6) { c.fillStyle = `rgba(255,255,255,${0.05 + 0.05 * Math.sin(y * 0.3 + t * 40)})`; c.fillRect(0, y, w, 2); }
    center("◀◀  Ctrl + Z", fs * 2.2, look.ink, h * 0.46, look.monoBold || look.mono);
    center("ย้อนกลับ...", fs * 1.2, look.dim, h * 0.66);
  }
  if (mode === "fine") {
    code(0.25);
    center("✓ ระบบปกติ", fs * 2.1, look.ok, h * 0.42);
    center("1 bug · เพื่อนกัน ♥", fs * 1.25, look.ink, h * 0.62);
  }
  c.restore();
}

// ---------------------------------------------------- words on the frame --
/** look: { font, size, fill, stroke, strokeW, box, boxA, y, who: {K, B, N} colours, maxW } */
export function subtitle(c, s, look) {
  if (!s.sub || s.sub.k <= 0) return;
  const { text, who, k } = s.sub;
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = k;
  c.font = F(look.font, look.size); c.textAlign = "center"; c.textBaseline = "middle";
  // break long lines at a space, to at most two lines
  const words = text.split(" ");
  let lines = [text];
  if (c.measureText(text).width > look.maxW && words.length > 1) {
    let best = 1, bd = 1e9;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
      const d = Math.abs(c.measureText(a).width - c.measureText(b).width);
      if (d < bd) { bd = d; best = i; }
    }
    lines = [words.slice(0, best).join(" "), words.slice(best).join(" ")];
  }
  const lh = look.size * 1.32, y0 = look.y - ((lines.length - 1) * lh) / 2;
  const pop = look.pop ? 1 + 0.08 * (1 - clamp(k * 1.0)) : 1;
  if (look.box) {
    const tw = Math.max(...lines.map((l) => c.measureText(l).width));
    c.fillStyle = look.box; c.globalAlpha = k * (look.boxA ?? 1);
    rr(c, W / 2 - tw / 2 - look.size * 0.6, y0 - lh / 2 - look.size * 0.18, tw + look.size * 1.2, lh * lines.length + look.size * 0.36, look.boxR ?? look.size * 0.4);
    c.fill(); c.globalAlpha = k;
  }
  lines.forEach((l, i) => {
    const y = y0 + i * lh;
    c.save(); c.translate(W / 2, y); c.scale(pop, pop);
    if (look.stroke) { c.lineJoin = "round"; c.lineWidth = look.strokeW; c.strokeStyle = look.stroke; c.strokeText(l, 0, 0); }
    c.fillStyle = (look.who && look.who[who]) || look.fill; c.fillText(l, 0, 0);
    c.restore();
  });
  if (look.tag && who !== "N") {                         // who is speaking
    const ts = Math.round(look.size * 0.55);
    c.font = F(look.font, ts);
    const name = who === "K" ? "เจ้าเก๊ก" : "บั๊ก", nw = c.measureText(name).width;
    const ty = y0 - lh / 2 - look.size * 0.18 - ts * 0.55;      // a name pill sitting on the box's top edge
    c.fillStyle = (look.who && look.who[who]) || look.fill;
    rr(c, W / 2 - nw / 2 - ts * 0.6, ty - ts * 0.72, nw + ts * 1.2, ts * 1.44, ts * 0.72); c.fill();
    c.fillStyle = look.tagInk || "#ffffff"; c.fillText(name, W / 2, ty + ts * 0.06);
  }
  c.restore();
}
export function titleCard(c, s, look) {
  if (s.title <= 0) return;
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = s.title;
  c.textAlign = "center"; c.textBaseline = "middle";
  c.font = F(look.font, look.small); c.lineJoin = "round";
  if (look.stroke) { c.lineWidth = look.strokeW * 0.6; c.strokeStyle = look.stroke; c.strokeText("เจ้าเก๊ก ตอน", W / 2, look.y - look.big * 1.32); }
  c.fillStyle = look.fill2 || look.fill; c.fillText("เจ้าเก๊ก ตอน", W / 2, look.y - look.big * 1.32);
  c.font = F(look.font, look.big);
  if (look.stroke) { c.lineWidth = look.strokeW; c.strokeStyle = look.stroke; c.strokeText("บั๊กตัวสุดท้าย", W / 2, look.y); }
  c.fillStyle = look.fill; c.fillText("บั๊กตัวสุดท้าย", W / 2, look.y);
  c.restore();
}
export function ctaCard(c, s, look) {
  if (!s.cta) return;
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  const k = s.cta;
  c.translate(W / 2, look.y); c.scale(k, k);
  c.font = F(look.font, look.size); c.textAlign = "center"; c.textBaseline = "middle";
  const txt = "เคยเจอบั๊กแบบนี้ไหม? คอมเมนต์เลย 👇".replace(" 👇", "");
  const tw = c.measureText(txt).width;
  c.fillStyle = look.bg; rr(c, -tw / 2 - 44, -look.size * 0.95, tw + 88, look.size * 1.9, look.r ?? look.size); c.fill();
  if (look.edge) { c.lineWidth = look.edgeW || 6; c.strokeStyle = look.edge; c.stroke(); }
  c.fillStyle = look.fg; c.fillText(txt, 0, 4);
  // a bouncing arrow toward the comments
  const b = Math.abs(Math.sin(s.t * 5)) * 18;
  c.fillStyle = look.bg; c.beginPath(); c.moveTo(-30, look.size * 1.3 + b); c.lineTo(30, look.size * 1.3 + b); c.lineTo(0, look.size * 1.3 + 40 + b); c.closePath(); c.fill();
  c.restore();
}

export function clockAngles(min) {                        // minutes since midnight → hand angles
  const h = (min / 60) % 12, m = min % 60;
  return { h: (h / 12) * Math.PI * 2, m: (m / 60) * Math.PI * 2 };
}

export async function fonts(list, sample = "เจ้าเก๊ก บั๊กตัวสุดท้าย ตีสาม 0123456789 ✓◀ errors") {
  await Promise.all(list.map((f) => document.fonts.load(f, sample)));
  await document.fonts.ready;
}

/** the common page wiring: capture mode, or a looping preview */
export function boot(render, T) {
  window.__pk = { render: (t) => { render(t); return true; }, duration: T.duration, fps: 30, frames: Math.round(T.duration * 30) };
  window.__pkReady = true;
  if (!new URLSearchParams(location.search).has("capture")) {
    const t0 = performance.now();
    const loop = () => { render(((performance.now() - t0) / 1000) % T.duration); requestAnimationFrame(loop); };
    loop();
  }
}
