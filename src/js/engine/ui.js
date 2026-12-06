// =============================================================================
//  ui.js · JavaScript (Canvas 2D) — the UI layer: terminal, holographic code
//  panels (with tiny syntax highlighters), bilingual speech bubbles timed by
//  the Java Thai segmenter, the title card, the end card and the credits
//  (Perl line counts + the COBOL production report).
// =============================================================================
import { D } from "./data.js";
import { clamp, lerp, smooth, E, spring, TAU, hash } from "./math.js";
import { drawPinKhiao, defaultPose, EXPR } from "../rig.js";

const W = 1920, H = 1080;
const MONO = '"JetBrains Mono", monospace';
const THAI = '"Mali", sans-serif';
const HEAD = '"Kanit", sans-serif';
const TECH = '"Chakra Petch", sans-serif';

const langColor = (tag) => (D.tl.languages.find((l) => l.tag === tag || l.name.toLowerCase() === tag) || {}).color || "#9aa5ce";

// ---------------------------------------------------------------- terminal --
const PROMPT = [["pinkhiao", "#7cff9b"], ["@", "#9aa5ce"], ["world", "#6fb3d9"], [":~$ ", "#9aa5ce"]];

function termLines(t, rows) {
  // rows: [{t, kind, text, cps}] → array of span lines visible at time t
  const out = [];
  let cursor = null;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (t < r.t && r.kind !== "type") break;
    if (r.kind === "type") {
      if (t < r.t - 0.35) { if (!cursor) { out.push([...PROMPT]); cursor = { line: out.length - 1 }; } break; }
      const n = clamp(Math.floor((t - r.t) * r.cps) + 1, 0, r.text.length);
      out.push([...PROMPT, [r.text.slice(0, t < r.t ? 0 : n), "#f4f4f4"]]);
      const enter = r.t + r.text.length / r.cps + 0.12;
      if (t < enter) { cursor = { line: out.length - 1 }; break; }
    } else if (r.kind === "log") {
      const n = clamp(Math.floor((t - r.t) / D.tl.log.step) + 1, 0, D.boot.length);
      for (let k = 0; k < n; k++) {
        const L = D.boot[k];
        const spans = [[`[${L.tag}] `, langColor(L.tag)]];
        if (L.warn) {
          // highlight the innocent-looking 'bug' variable: foreshadowing
          const m = L.text.split(/('bug')/);
          for (const s of m) spans.push([s, s === "'bug'" ? "#ff5a5a" : "#ffd866"]);
        } else spans.push([L.text, "#c9d1e6"]);
        out.push(spans);
      }
      if (n < D.boot.length) { cursor = null; break; }
    } else if (r.kind === "out") {
      if (r.text === "@SUMMARY") {
        const loc = D.loc;
        const warns = D.boot.filter((x) => x.warn).length;
        out.push([["✔ ", "#7cff9b"], [`build ok · ${loc.language_count} languages · ${loc.total_code.toLocaleString("en-US")} lines of code · ${warns} warning${warns === 1 ? "" : "s"}`, "#7cff9b"]]);
      } else {
        const n = r.cps ? clamp(Math.floor((t - r.t) * r.cps) + 1, 0, r.text.length) : r.text.length;
        out.push([[r.text.slice(0, n), "#ffffff"]]);
      }
    }
  }
  return { out, cursor };
}

function drawTerminal(ctx, term) {
  const { rows, t, a } = term;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = "#070b10";
  ctx.fillRect(0, 0, W, H);
  // title bar
  ctx.fillStyle = "#121a24";
  ctx.fillRect(0, 0, W, 64);
  for (const [i, c] of ["#ff5f57", "#febc2e", "#28c840"].entries()) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(46 + i * 34, 32, 10, 0, TAU); ctx.fill();
  }
  ctx.font = `500 24px ${MONO}`;
  ctx.fillStyle = "#7d8aa3";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("pinkhiao@world: ~ — bash — 1920×1080", W / 2, 33);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const { out, cursor } = termLines(t, rows);
  const LH = 42, X0 = 70, Y0 = 132, MAX = 22;
  const scroll = Math.max(0, out.length - MAX);
  ctx.font = `500 31px ${MONO}`;
  for (let i = scroll; i < out.length; i++) {
    let x = X0;
    const y = Y0 + (i - scroll) * LH;
    for (const [s, col] of out[i]) {
      ctx.fillStyle = col;
      ctx.fillText(s, x, y);
      x += ctx.measureText(s).width;
    }
    if (cursor && cursor.line === i && Math.floor(t * 2.2) % 2 === 0) {
      ctx.fillStyle = "#7cff9b";
      ctx.fillRect(x + 2, y - 28, 17, 34);
    }
  }
  ctx.restore();
}

// --------------------------------------------------------- syntax colours --
const KW = {
  GLSL: /^(vec[234]|float|int|uniform|return|in|out|void)$/,
  Haskell: /^(let|where|in|data|type|import)$/,
  Scheme: /^(define|lambda|let|if|cond|grow)$/,
  C: /^(for|int|float|return|static|if|while)$/,
  JavaScript: /^(try|catch|const|let|function|return|new)$/,
  TypeScript: /^(delete|true|false|const|let)$/,
  Lua: /^(local|function|end|true|false)$/,
};
function tokenize(lang, line) {
  const out = [];
  const re = /("[^"]*"?|'[^']*'?|#\\.|\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_]*|\s+|.)/g;
  let m;
  while ((m = re.exec(line))) {
    const s = m[0];
    let c = "#e6e9f5";
    if (/^["']/.test(s) || /^#\\/.test(s)) c = "#b4f57a";
    else if (/^\d/.test(s)) c = "#ffb86c";
    else if (/^[A-Za-z_]/.test(s)) {
      if ((KW[lang] || /^$/).test(s)) c = "#ff7ab6";
      else if (line[m.index + s.length] === "(" || /^(lerpOklab|skyGradient|sunDisc|emit|xorshift128p|hold|run|play)$/.test(s)) c = "#ffd866";
      else if (/^[A-Z]/.test(s)) c = "#7cd3ff";
    } else if (/^[{}()\[\];,.<>=+\-*|:&!?]$/.test(s)) c = "#9aa5ce";
    out.push([s, c]);
  }
  return out;
}

// ------------------------------------------------------------- code panels --
function panelState(p, t) {
  // pop-in before typing, collapse after 'close'
  const open = p.t - 0.3;
  if (t < open || t > p.close + 0.45) return null;
  let text = "";
  if (t >= p.t) text = p.code.slice(0, clamp(Math.floor((t - p.t) * p.cps) + 1, 0, p.code.length));
  if (p.erase !== null && t >= p.erase) {
    const gone = clamp(Math.floor((t - p.erase) * 14) + 1, 0, p.code.length);
    text = p.code.slice(0, p.code.length - gone);
  }
  return { text, typing: t >= p.t && t < p.typed + 0.05, done: t >= p.typed };
}

function drawPanel(ctx, P, t, anchor) {
  // P = {rows: [panel rows of a group], ...}; one window per group
  const rows = P.rows;
  let st = null, row = null;
  for (const r of rows) {
    const s = panelState(r, t);
    if (s && (r.erase === null || t < (r.erased ?? Infinity) + 0.02 || r === rows[rows.length - 1])) { st = s; row = r; }
  }
  if (!st) return;
  const first = rows[0], last = rows[rows.length - 1];
  const lang = row.lang;
  const color = D.tl.languages.find((l) => l.name === lang)?.color || "#7cd3ff";
  ctx.save();
  ctx.font = `500 27px ${MONO}`;
  const cw = ctx.measureText("M").width;
  const lines = rows.reduce((m, r) => Math.max(m, r.code.split("\n").length), 1);
  const cols = rows.reduce((m, r) => Math.max(m, ...r.code.split("\n").map((l) => l.length)), 12);
  const pw = Math.max(420, cols * cw + 60), ph = 64 + lines * 38 + 26;
  // appear / execute / collapse
  const pop = spring("snappy", t - (first.t - 0.3));
  const closeU = clamp((t - last.close) / 0.42);
  const flash = clamp(1 - Math.abs(t - (last.close - 0.42)) / 0.12) * 0;
  let sx = pop * (1 - E.inBack(closeU)), sy = pop * (1 - E.inCubic(closeU));
  if (sx <= 0.01 || sy <= 0.01) { ctx.restore(); return; }
  // position: above the anchor (hand), kept inside the frame
  let x = anchor.x + (anchor.side ?? 1) * 40 - (anchor.side < 0 ? pw : 0);
  let y = anchor.y - ph - 60;
  x = clamp(x, 40, W - pw - 40);
  y = clamp(y, 40, H - ph - 40);
  const cx = x + pw / 2, cy = y + ph / 2;
  // collapse toward the target (where the code "lands")
  const tx = anchor.tx ?? cx, ty = anchor.ty ?? cy;
  const mx = lerp(cx, tx, E.inCubic(closeU)), my = lerp(cy, ty, E.inCubic(closeU));
  ctx.translate(mx, my);
  ctx.scale(sx, sy);
  ctx.translate(-pw / 2, -ph / 2);
  // glow + body
  ctx.shadowColor = color;
  ctx.shadowBlur = 28;
  ctx.fillStyle = "rgba(10,16,34,0.88)";
  ctx.beginPath(); ctx.roundRect(0, 0, pw, ph, 18); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 3;
  ctx.strokeStyle = color;
  ctx.beginPath(); ctx.roundRect(0, 0, pw, ph, 18); ctx.stroke();
  // title bar
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.22;
  ctx.beginPath(); ctx.roundRect(0, 0, pw, 50, [18, 18, 0, 0]); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(30, 25, 9, 0, TAU); ctx.fill();
  ctx.font = `600 25px ${TECH}`;
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(lang, 50, 26);
  const lw = ctx.measureText(lang).width;
  ctx.font = `500 22px ${MONO}`;
  ctx.fillStyle = "rgba(230,235,255,0.65)";
  ctx.fillText(row.file, 50 + lw + 18, 26);
  // run state badge
  if (st.done && row.erase === null) {
    const ok = clamp((t - row.typed) / 0.15);
    ctx.globalAlpha = ok;
    ctx.font = `600 22px ${TECH}`;
    const label = "▶ RUN";
    const bw = ctx.measureText(label).width + 26;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(pw - bw - 16, 11, bw, 30, 15); ctx.fill();
    ctx.fillStyle = "#0a1022";
    ctx.fillText(label, pw - bw - 3, 27);
    ctx.globalAlpha = 1;
  }
  // code
  ctx.textBaseline = "alphabetic";
  ctx.font = `500 27px ${MONO}`;
  const codeLines = st.text.split("\n");
  let cxp = 30, cyp = 50 + 44;
  for (let i = 0; i < codeLines.length; i++) {
    let xx = 30;
    for (const [s, c] of tokenize(lang, codeLines[i])) {
      ctx.fillStyle = c;
      ctx.fillText(s, xx, cyp + i * 38);
      xx += ctx.measureText(s).width;
    }
    cxp = xx;
  }
  const caretY = cyp + (codeLines.length - 1) * 38;
  if (!st.done || Math.floor(t * 2.5) % 2 === 0) {
    ctx.fillStyle = color;
    ctx.fillRect(cxp + 2, caretY - 24, 4, 30);
  }
  // scanlines
  ctx.globalAlpha = 0.06;
  ctx.fillStyle = "#ffffff";
  for (let yy = 52; yy < ph - 4; yy += 4) ctx.fillRect(4, yy, pw - 8, 1);
  ctx.restore();
}

// ------------------------------------------------------------ speech bubbles --
function wrapWords(ctx, words, maxW) {
  const lines = [[]];
  let w = 0;
  for (const wd of words) {
    const ww = ctx.measureText(wd.w).width;
    if (w + ww > maxW && lines[lines.length - 1].length && wd.w.trim()) { lines.push([]); w = 0; }
    if (!lines[lines.length - 1].length && !wd.w.trim()) continue;
    lines[lines.length - 1].push({ ...wd, ww });
    w += ww;
  }
  return lines;
}

function bubblePath(ctx, x, y, w, h, tail, style, t) {
  ctx.beginPath();
  if (style === "shock") {
    // jagged shout bubble
    const cx = x + w / 2, cy = y + h / 2, n = 22;
    for (let k = 0; k <= n; k++) {
      const a = k / n * TAU;
      const r = k % 2 ? 1.0 : 1.22;
      const px = cx + Math.cos(a) * (w / 2 + 18) * r, py = cy + Math.sin(a) * (h / 2 + 14) * r;
      k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath();
    return;
  }
  const r = Math.min(34, h / 2);
  ctx.roundRect(x, y, w, h, r);
  // tail
  if (tail) {
    const bx = clamp(tail.x, x + r, x + w - r);
    const by = tail.y < y ? y : y + h;
    const dir = tail.y < y ? -1 : 1;
    ctx.moveTo(bx - 20, by - dir * 2);
    ctx.quadraticCurveTo(bx - 6, by + dir * 22, tail.x, tail.y);
    ctx.quadraticCurveTo(bx + 8, by + dir * 14, bx + 22, by - dir * 2);
  }
}

function drawBubble(ctx, b, t) {
  const line = b.line, en = b.en;
  const appear = line.t - 0.12, gone = line.end + line.hold;
  if (t < appear || t > gone + 0.25) return;
  const pop = spring("bouncy", t - appear) * (1 - E.inBack(clamp((t - gone) / 0.25)));
  if (pop <= 0.01) return;
  const bug = line.speaker === "bug";
  const style = line.emotion === "shock" ? "shock" : "round";
  const fs = bug ? 38 : 46;
  ctx.save();
  ctx.font = `700 ${fs}px ${THAI}`;
  const lines = wrapWords(ctx, line.words, 640);
  const tw = Math.max(...lines.map((l) => l.reduce((s, w) => s + w.ww, 0)));
  ctx.font = `500 24px ${THAI}`;
  const ew = ctx.measureText(en).width;
  const w = Math.max(tw, ew) + 64, lh = fs * 1.5;
  const h = lines.length * lh + 34 + 34;
  // place above the speaker's head, inside the frame
  const ax = b.anchor.x, ay = b.anchor.y;
  let x = ax - w / 2 + (b.anchor.dx || 0), y = ay - h - 70;
  x = clamp(x, 30, W - w - 30);
  if (y < 30) y = 30;
  const tail = { x: clamp(ax, x + 40, x + w - 40), y: ay - 14 };
  ctx.translate(ax, ay);
  ctx.scale(pop, pop);
  ctx.translate(-ax, -ay);
  if (line.emotion === "dizzy") ctx.translate(Math.sin(t * 6) * 4, 0);
  ctx.lineJoin = "round";
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = bug ? "#b3202e" : "#141414";
  ctx.lineWidth = 5;
  ctx.shadowColor = "rgba(0,0,0,0.25)";
  ctx.shadowOffsetY = 6;
  ctx.shadowBlur = 10;
  bubblePath(ctx, x, y, w, h, style === "round" ? tail : null, style, t);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.stroke();
  if (style === "shock") {
    ctx.beginPath(); ctx.moveTo(tail.x - 16, y + h + 6); ctx.lineTo(tail.x, tail.y); ctx.lineTo(tail.x + 16, y + h + 6); ctx.fillStyle = "#fff"; ctx.fill(); ctx.stroke();
  }
  // Thai words appear in time with the voice (Java BreakIterator timing)
  ctx.font = `700 ${fs}px ${THAI}`;
  ctx.textBaseline = "middle";
  let yy = y + 30 + lh / 2;
  for (const l of lines) {
    const lw = l.reduce((s, w) => s + w.ww, 0);
    let xx = x + (w - lw) / 2;
    for (const wd of l) {
      const k = clamp((t - wd.t) / 0.09);
      if (k > 0) {
        ctx.save();
        ctx.globalAlpha = k;
        ctx.translate(xx + wd.ww / 2, yy + (1 - E.outBack(k)) * 10);
        ctx.fillStyle = bug ? "#b3202e" : line.emotion === "shock" ? "#d9262c" : "#161616";
        ctx.textAlign = "center";
        ctx.fillText(wd.w, 0, 0);
        ctx.restore();
      }
      xx += wd.ww;
    }
    yy += lh;
  }
  // English subtitle line inside the bubble
  ctx.font = `500 24px ${THAI}`;
  ctx.textAlign = "center";
  ctx.fillStyle = "#6b6f7a";
  ctx.globalAlpha = clamp((t - line.t) / 0.3);
  ctx.fillText(en, x + w / 2, y + h - 30);
  ctx.restore();
}

// -------------------------------------------------------------- title card --
function drawTitle(ctx, t, T) {
  const tin = T.tin, tout = T.tout;
  if (t < tin || t > tout + 0.6) return;
  const k = spring("bouncy", t - tin), out = E.inBack(clamp((t - tout) / 0.5));
  ctx.save();
  const x = T.x, y = T.y;
  ctx.translate(x + out * 1400, y);
  ctx.rotate(-0.04 + (1 - k) * 0.25);
  ctx.scale(k, k);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  // name
  ctx.font = `800 176px ${HEAD}`;
  ctx.lineWidth = 26;
  ctx.strokeStyle = "#0b2a16";
  ctx.strokeText("พิณเขียว", 0, 0);
  ctx.lineWidth = 12;
  ctx.strokeStyle = "#ffffff";
  ctx.strokeText("พิณเขียว", 0, 0);
  const g = ctx.createLinearGradient(0, -150, 0, 20);
  g.addColorStop(0, "#5fe08a"); g.addColorStop(1, "#14803c");
  ctx.fillStyle = g;
  ctx.fillText("พิณเขียว", 0, 0);
  // episode
  const k2 = spring("bouncy", t - tin - 0.25);
  ctx.save();
  ctx.translate(0, 86);
  ctx.scale(k2, k2);
  ctx.font = `600 52px ${TECH}`;
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#0b1730";
  ctx.strokeText("ตอน  Hello, World!", 0, 0);
  ctx.fillStyle = "#ffe36b";
  ctx.fillText("ตอน  Hello, World!", 0, 0);
  ctx.restore();
  ctx.restore();
}

// ---------------------------------------------------------------- end card --
function drawEndCard(ctx, t, E0) {
  if (t < E0.t0) return;
  const u = t - E0.t0;
  const fadeOut = clamp((t - (E0.roll - 0.5)) / 0.5);
  ctx.save();
  ctx.globalAlpha = 1 - fadeOut;
  // concentric rings (classic cartoon ending), in the reference blues
  const open = E.outCubic(clamp(u / 0.8));
  const cx = W / 2, cy = H / 2;
  const cols = ["#1a73e8", "#30bdfc", "#228eef", "#38d6ff"];
  for (let k = 14; k >= 0; k--) {
    const r = (90 + k * 85 + Math.sin(u * 3 - k * 0.5) * 4) * open;   // wobble grows with the rings: never < 0
    ctx.fillStyle = cols[k % cols.length];
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
  }
  const k = spring("bouncy", u - 0.25);
  ctx.translate(cx, cy + 30);
  ctx.scale(k, k);
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  ctx.font = `800 230px ${HEAD}`;
  ctx.lineWidth = 30; ctx.strokeStyle = "#0b1730"; ctx.strokeText("จบ", 0, 0);
  ctx.fillStyle = "#ffffff"; ctx.fillText("จบ", 0, 0);
  ctx.font = `600 48px ${TECH}`;
  ctx.lineWidth = 10; ctx.strokeText("The End", 0, 80);
  ctx.fillStyle = "#ffe36b"; ctx.fillText("The End", 0, 80);
  ctx.restore();
  // Pin Khiao pops in from the corner and winks
  const pk = spring("bouncy", u - 0.9);
  if (pk > 0.01 && fadeOut < 1) {
    ctx.save();
    ctx.globalAlpha = 1 - fadeOut;
    const p = Object.assign(defaultPose(), EXPR[u > 1.6 && u < 2.1 ? "wink" : "smug"], {
      x: 1640, y: 1080 + 300 * (1 - pk) + 40, scale: 1.55, shadow: 0, headTilt: -0.12,
    });
    drawPinKhiao(ctx, p);
    ctx.restore();
  }
}

// ----------------------------------------------------------------- credits --
function drawCredits(ctx, t, C) {
  if (t < C.roll - 0.5 || t > C.exit + 0.2) return;
  const u = t - C.roll;
  ctx.save();
  ctx.globalAlpha = clamp((t - (C.roll - 0.5)) / 0.5) * (1 - clamp((t - C.exit) / 0.2));
  ctx.fillStyle = "#0a0f1c";
  ctx.fillRect(0, 0, W, H);
  // layout first, so the roll can stop with the COBOL report centred on screen
  const langs = D.tl.languages;
  const rep = (D.report || "").replace(/\s+$/, "").split("\n");
  const pw = 900, lh = 34, ph = rep.length * lh + 80;
  const gridH = Math.ceil(langs.length / 3) * 112;
  const reportY0 = 820 + 270 + gridH + 90;                  // report top before scrolling
  const maxScroll = reportY0 - (H - ph) / 2 + 24;
  const scroll = Math.min(maxScroll, Math.max(0, u) * 230);
  ctx.textAlign = "center";
  let y = 820 - scroll;
  ctx.font = `800 84px ${HEAD}`;
  ctx.fillStyle = "#5fe08a";
  ctx.fillText("พิณเขียว", W / 2, y);
  ctx.font = `600 40px ${TECH}`;
  ctx.fillStyle = "#ffe36b";
  ctx.fillText("ตอน Hello, World!", W / 2, y + 60);
  ctx.font = `500 32px ${THAI}`;
  ctx.fillStyle = "#c9d1e6";
  const L = D.loc;
  ctx.fillText(`ทุกเฟรม ทุกเสียง สร้างจากโค้ด ${L.language_count} ภาษา · ${L.total_code.toLocaleString("en-US")} บรรทัด`, W / 2, y + 130);
  ctx.font = `500 24px ${MONO}`;
  ctx.fillStyle = "#7d8aa3";
  ctx.fillText(`every frame and every sound made from code: ${L.language_count} languages, ${L.total_code.toLocaleString("en-US")} lines`, W / 2, y + 172);
  y += 270;
  // language grid: 3 columns
  const colW = 560, x0 = W / 2 - colW * 1.5;
  langs.forEach((l, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = x0 + col * colW + 30, yy = y + row * 112;
    if (yy < -120 || yy > H + 120) return;
    const stats = (L.languages || {})[l.name] || {};
    ctx.textAlign = "left";
    ctx.fillStyle = l.color;
    ctx.beginPath(); ctx.roundRect(x, yy - 34, 10, 76, 5); ctx.fill();
    ctx.font = `700 36px ${MONO}`;
    ctx.fillText(l.name, x + 26, yy);
    ctx.font = `500 24px ${MONO}`;
    ctx.fillStyle = "#7d8aa3";
    const loc = stats.code ? `${stats.code} loc` : "";
    ctx.textAlign = "right";
    ctx.fillText(loc, x + colW - 60, yy);
    ctx.textAlign = "left";
    ctx.font = `500 24px ${THAI}`;
    ctx.fillStyle = "#c9d1e6";
    ctx.fillText(l.role_th, x + 26, yy + 36);
  });
  y += gridH + 90;
  // the COBOL production report on green-bar paper
  const px = W / 2 - pw / 2;
  if (y < H + 50) {
    ctx.fillStyle = "#f4f1e4";
    ctx.fillRect(px, y, pw, ph);
    for (let k = 0; k < rep.length + 2; k++) {
      if (k % 2 === 0) { ctx.fillStyle = "#d9ecd6"; ctx.fillRect(px, y + 40 + k * lh - lh * 0.75, pw, lh); }
    }
    // tractor-feed holes
    ctx.fillStyle = "#0a0f1c";
    for (let yy = y + 20; yy < y + ph; yy += 40) {
      ctx.beginPath(); ctx.arc(px + 22, yy, 8, 0, TAU); ctx.arc(px + pw - 22, yy, 8, 0, TAU); ctx.fill();
    }
    ctx.font = `500 26px ${MONO}`;
    ctx.fillStyle = "#26323a";
    ctx.textAlign = "left";
    rep.forEach((line, k) => ctx.fillText(line, px + 56, y + 56 + k * lh));
    ctx.font = `600 22px ${TECH}`;
    ctx.fillStyle = "#b8c4b8";
    ctx.textAlign = "center";
    ctx.fillText("PRINTED BY COBOL · report.cob", W / 2, y + ph + 40);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ public --
let GROUPS = null;
export function drawUI(ctx, S) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, W, H);
  const U = S.ui, t = S.t;
  if (U.terminal) drawTerminal(ctx, U.terminal);
  if (!GROUPS) {
    GROUPS = {};
    for (const p of D.tl.panels) (GROUPS[p.grp] ||= { rows: [] }).rows.push(p);
  }
  for (const [grp, G] of Object.entries(GROUPS)) {
    const a = U.panelAnchors?.[grp];
    if (a) drawPanel(ctx, G, t, a);
  }
  if (U.bubbles) {
    for (const line of D.dlg) {
      const anchor = U.bubbles[line.speaker];
      if (!anchor) continue;
      const en = D.tl.dialogue.find((d) => d.id === line.id)?.text_en || "";
      drawBubble(ctx, { line, en, anchor }, t);
    }
  }
  if (U.title) drawTitle(ctx, t, U.title);
  if (U.end) { drawEndCard(ctx, t, U.end); drawCredits(ctx, t, U.end); }
  if (U.exitTerm) drawTerminal(ctx, U.exitTerm);
}
