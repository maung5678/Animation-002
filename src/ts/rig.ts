// ============================================================================
//  rig.ts  ·  TypeScript
//  Character rigs for "เจ้าเก๊ก ตอน Hello, World!".
//
//  Kek — modelled on reference/blueprint.jpg: a big round white
//  head with a lavender under-shade, one round eye with a floating brow, one
//  "smug" eye with a heavy flat lid, a lopsided smirk, a narrow green shirt
//  and black stick limbs (hands-on-hips is his signature pose).
//
//  Bug — a small red beetle with a </> on its shell, who becomes a firefly.
//
//  Rig units: the hero's head is 132 × 102 units; his feet stand at (0, 0)
//  and y grows downward (Canvas convention).  pose.scale converts to pixels.
// ============================================================================

export type Ctx = CanvasRenderingContext2D;
export type Vec = { x: number; y: number };

export interface Eye {
  open: number;      // 1 open … 0 closed (blink)
  lid: number;       // 0 no lid … 1 lid down to the centre
  lidAngle: number;  // + inner end lower (angry), − inner end higher (sad)
  lower: number;     // lower-lid squint (0…1)
  size: number;      // scale of the eye
  pupil: number;     // pupil scale
  brow: number;      // floating brow arc visibility / lift (0…1.6)
  browAngle: number; // tilt of the brow arc
  happy: number;     // 0…1 → "^" closed happy arc
}

export interface Limb { x: number; y: number; bend: number; behind?: boolean }

export interface Pose {
  x: number; y: number; scale: number; facing: number; alpha: number;
  lean: number; squash: number; bob: number; hop: number; sit: number;
  headTilt: number; headTurn: number; headX: number; headY: number; headSquash: number;
  lookX: number; lookY: number;
  eyeL: Eye; eyeR: Eye;
  mouth: string; mouthOpen: number; mouthX: number; mouthW: number;
  armL: Limb; armR: Limb; legL: Limb; legR: Limb;
  handL: string; handR: string;
  shadow: number;
  draw: number; fill: number;           // birth: line draw-on and fill progress
  drawBody?: number; fillBody?: number; // optional separate progress for the body
  held?: (ctx: Ctx, p: Pose) => void;   // a prop held in the hands (drawn between body and front arms)
  spiral: number; spiralPhase: number;  // dizzy eyes
  blush: number; sweat: number; tear: number;
  tint: string; tintA: number;          // mood lighting
  rim: string; rimA: number; rimDir: number;
  blur: number;                         // motion smear (px), sign = direction
}

const INK = "#111111";
const HEAD_FILL = "#ffffff";
const HEAD_SHADE = "#a9a4ce";
const EYE_SHADE = "#b9b5da";
const SHIRT = "#146a32";
const SHIRT_LIGHT = "#1f8f3f";
const SHIRT_DARK = "#0d4f24";

// --------------------------------------------------------------- geometry --
export const R = {
  headW: 132, headH: 102, neckY: -112, headCY: -163,
  shoulderX: 15.5, shoulderY: -106, upperArm: 42, foreArm: 42,
  hipX: 7.5, hipY: -60, thigh: 32, shin: 31,
  line: 3.5, outline: 4.0,
};

const eye = (o: Partial<Eye> = {}): Eye => ({
  open: 1, lid: 0, lidAngle: 0, lower: 0, size: 1, pupil: 1, brow: 0, browAngle: 0, happy: 0, ...o,
});

/** Expression presets: partial poses merged by the choreography. */
export const EXPR: Record<string, Partial<Pose>> = {
  smug:    { eyeL: eye({ brow: 1 }), eyeR: eye({ lid: 0.3, lidAngle: 0.04 }), mouth: "smirk" },
  neutral: { eyeL: eye({ brow: 0.7 }), eyeR: eye({ lid: 0.1, brow: 0 }), mouth: "small" },
  curious: { eyeL: eye({ brow: 1.3, size: 1.04 }), eyeR: eye({ lid: 0.28, lidAngle: -0.1 }), mouth: "side" },
  shock:   { eyeL: eye({ brow: 1.5, size: 1.2, pupil: 0.55 }), eyeR: eye({ brow: 1.5, size: 1.18, pupil: 0.55 }), mouth: "o" },
  happy:   { eyeL: eye({ happy: 1, brow: 0.9 }), eyeR: eye({ happy: 1, brow: 0.9 }), mouth: "grin" },
  angry:   { eyeL: eye({ lid: 0.4, lidAngle: 0.38 }), eyeR: eye({ lid: 0.44, lidAngle: 0.38 }), mouth: "teeth" },
  soft:    { eyeL: eye({ lid: 0.18, lidAngle: -0.32, brow: 0 }), eyeR: eye({ lid: 0.2, lidAngle: -0.32 }), mouth: "small" },
  sad:     { eyeL: eye({ lid: 0.3, lidAngle: -0.4, pupil: 1.15 }), eyeR: eye({ lid: 0.32, lidAngle: -0.4, pupil: 1.15 }), mouth: "frown" },
  closed:  { eyeL: eye({ open: 0, brow: 0.6 }), eyeR: eye({ open: 0 }), mouth: "smirk" },
  smugShut:{ eyeL: eye({ open: 0, brow: 1 }), eyeR: eye({ open: 0, lid: 0.4 }), mouth: "smirk" },
  dizzy:   { eyeL: eye({ brow: 0.6 }), eyeR: eye({ lid: 0 }), mouth: "wavy", spiral: 1 },
  wink:    { eyeL: eye({ brow: 1.2 }), eyeR: eye({ happy: 1 }), mouth: "grinSide" },
  think:   { eyeL: eye({ brow: 1.4 }), eyeR: eye({ lid: 0.34, lidAngle: 0.1 }), mouth: "side" },
  gentle:  { eyeL: eye({ lid: 0.12, lidAngle: -0.22, brow: 0 }), eyeR: eye({ lid: 0.16, lidAngle: -0.22 }), mouth: "smile" },
};

export function defaultPose(): Pose {
  return {
    x: 0, y: 0, scale: 1, facing: 1, alpha: 1,
    lean: 0, squash: 0, bob: 0, hop: 0, sit: 0,
    headTilt: 0, headTurn: 0, headX: 0, headY: 0, headSquash: 0,
    lookX: 0, lookY: 0,
    eyeL: eye({ brow: 1 }), eyeR: eye({ lid: 0.3, lidAngle: 0.04 }),
    mouth: "smirk", mouthOpen: 0, mouthX: 0, mouthW: 1,
    armL: { x: -6.5, y: 37, bend: 1 }, armR: { x: 6.5, y: 37, bend: 1 },
    legL: { x: -2, y: 62, bend: 1 }, legR: { x: 2, y: 62, bend: 1 },
    handL: "ball", handR: "ball",
    shadow: 0.35, draw: 1, fill: 1,
    spiral: 0, spiralPhase: 0, blush: 0, sweat: 0, tear: 0,
    tint: "#ffffff", tintA: 0, rim: "#ffb25a", rimA: 0, rimDir: -1,
    blur: 0,
  };
}

/** Hand targets (relative to each shoulder) for common gestures. */
export const ARMS = {
  hips:  (): [Limb, Limb] => [{ x: -6.5, y: 37, bend: 1 }, { x: 6.5, y: 37, bend: 1 }],
  down:  (): [Limb, Limb] => [{ x: -9, y: 74, bend: 1 }, { x: 9, y: 74, bend: 1 }],
  up:    (): [Limb, Limb] => [{ x: -30, y: -66, bend: 1 }, { x: 30, y: -66, bend: 1 }],
  cross: (): [Limb, Limb] => [{ x: 30, y: 18, bend: 1 }, { x: -30, y: 22, bend: 1 }],
  shrug: (): [Limb, Limb] => [{ x: -50, y: -10, bend: 1 }, { x: 50, y: -10, bend: 1 }],
};

// --------------------------------------------------------------- helpers --
/** Two-bone IK.  (ox, oy) is the preferred side for the joint when bend = +1. */
function ik(sx: number, sy: number, tx: number, ty: number, l1: number, l2: number, bend: number,
            ox = 0, oy = 0): Vec {
  let dx = tx - sx, dy = ty - sy;
  let d = Math.hypot(dx, dy);
  const max = l1 + l2 - 0.01;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  d = Math.max(d, Math.abs(l1 - l2) + 0.01);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const mx = sx + (dx * a) / d, my = sy + (dy * a) / d;
  let px = -dy / d, py = dx / d;
  if (px * ox + py * oy < 0) { px = -px; py = -py; }
  return { x: mx + bend * px * h, y: my + bend * py * h };
}

function clampReach(sx: number, sy: number, tx: number, ty: number, len: number): Vec {
  const dx = tx - sx, dy = ty - sy, d = Math.hypot(dx, dy);
  if (d <= len) return { x: tx, y: ty };
  return { x: sx + (dx / d) * len, y: sy + (dy / d) * len };
}

/** Superellipse-ish head outline as a polygon (head-local, centred). */
function headPolygon(n = 96): Vec[] {
  const a = R.headW / 2, b = R.headH / 2, pts: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const th = (i / n) * Math.PI * 2;
    const c = Math.cos(th), s = Math.sin(th);
    const lower = s > 0;
    const e = lower ? 2.75 : 2.3;
    const x = a * Math.sign(c) * Math.pow(Math.abs(c), 2 / e);
    const y = b * Math.sign(s) * Math.pow(Math.abs(s), 2 / e);
    pts.push({ x, y });
  }
  return pts;
}
const HEAD = headPolygon();
const HEAD_LEN = HEAD.reduce((L, p, i) => L + Math.hypot(p.x - HEAD[(i + 1) % HEAD.length].x, p.y - HEAD[(i + 1) % HEAD.length].y), 0);

function pathPoly(ctx: Ctx, pts: Vec[], close = true) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  if (close) ctx.closePath();
}

/** Sample a smooth limb: a quadratic curve that passes through the joint. */
function limbCurve(a: Vec, j: Vec, b: Vec, n = 14): Vec[] {
  const cx = 2 * j.x - (a.x + b.x) / 2, cy = 2 * j.y - (a.y + b.y) / 2;
  const pts: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push({ x: u * u * a.x + 2 * u * t * cx + t * t * b.x, y: u * u * a.y + 2 * u * t * cy + t * t * b.y });
  }
  return pts;
}

/** Stroke only the first `frac` of a polyline (draw-on effect). */
function strokePartial(ctx: Ctx, pts: Vec[], frac: number, closed: boolean) {
  if (frac <= 0) return;
  const segs: [Vec, Vec, number][] = [];
  let total = 0;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], l = Math.hypot(b.x - a.x, b.y - a.y);
    segs.push([a, b, l]);
    total += l;
  }
  let left = total * Math.min(1, frac);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const [a, b, l] of segs) {
    if (left <= 0) break;
    const u = Math.min(1, left / l);
    ctx.lineTo(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u);
    left -= l;
  }
  ctx.stroke();
}

// --------------------------------------------------------------- face ----
function drawEye(ctx: Ctx, cx: number, cy: number, r: number, e: Eye, look: Vec, base: Vec,
                 side: number, spiral: number, spiralPhase: number, inkW: number) {
  const Rr = r * e.size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;

  // floating brow arc (the reference's left eye)
  if (e.brow > 0.02 && e.lid < 0.12 && e.happy < 0.5) {
    const lift = 4 + 6.5 * e.brow;
    const bx = cx, by = cy - Rr - lift;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(e.browAngle * side);
    ctx.globalAlpha *= Math.min(1, e.brow * 1.5);
    ctx.lineWidth = inkW * 0.78;
    ctx.beginPath();
    ctx.moveTo(-Rr * 0.4, Rr * 0.12);
    ctx.quadraticCurveTo(-Rr * 0.05, -Rr * 0.3, Rr * 0.38, -Rr * 0.04);
    ctx.stroke();
    ctx.restore();
  }

  if (e.happy > 0.5) {                              // ^ ^
    ctx.lineWidth = inkW;
    ctx.beginPath();
    ctx.moveTo(cx - Rr * 0.78, cy + Rr * 0.22);
    ctx.quadraticCurveTo(cx, cy - Rr * 0.9, cx + Rr * 0.78, cy + Rr * 0.22);
    ctx.stroke();
    return;
  }
  if (e.open < 0.1) {                               // closed: a soft line
    ctx.lineWidth = inkW;
    ctx.beginPath();
    ctx.moveTo(cx - Rr * 0.85, cy + Rr * 0.05);
    ctx.quadraticCurveTo(cx, cy + Rr * 0.42, cx + Rr * 0.85, cy + Rr * 0.05);
    ctx.stroke();
    if (e.lid > 0.3) {                              // keep the smug lid when shut
      ctx.beginPath();
      ctx.moveTo(cx - Rr * 1.05, cy - Rr * 0.18);
      ctx.lineTo(cx + Rr * 1.2, cy - Rr * 0.28);
      ctx.stroke();
    }
    return;
  }

  const ry = Rr * (0.15 + 0.85 * e.open);
  // lid line: y at the eye centre, tilted (inner end = towards the nose)
  const lidY = cy - Rr + e.lid * Rr * 1.15;
  const tilt = e.lidAngle * -side;                  // inner side is -side
  const lidAt = (x: number) => lidY + Math.tan(tilt) * (x - cx);

  ctx.save();
  // clip: eye ellipse ∩ below the lid ∩ above the lower lid
  ctx.beginPath();
  ctx.ellipse(cx, cy, Rr, ry, 0, 0, Math.PI * 2);
  ctx.clip();
  if (e.lid > 0.01) {
    ctx.beginPath();
    ctx.moveTo(cx - Rr * 2, lidAt(cx - Rr * 2));
    ctx.lineTo(cx + Rr * 2, lidAt(cx + Rr * 2));
    ctx.lineTo(cx + Rr * 2, cy + Rr * 2);
    ctx.lineTo(cx - Rr * 2, cy + Rr * 2);
    ctx.closePath();
    ctx.clip();
  }
  if (e.lower > 0.01) {
    ctx.beginPath();
    ctx.rect(cx - Rr * 2, cy - Rr * 2, Rr * 4, Rr * (3 - e.lower * 1.1));
    ctx.clip();
  }
  // white with a lavender crescent (lower outer side, like the reference)
  ctx.fillStyle = EYE_SHADE;
  ctx.fillRect(cx - Rr * 2, cy - Rr * 2, Rr * 4, Rr * 4);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.ellipse(cx + side * Rr * 0.16, cy - Rr * 0.17, Rr * 0.97, ry * 0.97, 0, 0, Math.PI * 2);
  ctx.fill();

  if (spiral > 0.01) {                              // dizzy spiral
    ctx.lineWidth = inkW * 0.55;
    ctx.globalAlpha *= spiral;
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const u = i / 60, ang = u * Math.PI * 5 + spiralPhase * side, rad = u * Rr * 0.82;
      const px = cx + Math.cos(ang) * rad, py = cy + Math.sin(ang) * rad * (ry / Rr);
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.stroke();
  } else {
    const pr = Rr * 0.215 * e.pupil;
    let ox = (base.x + look.x * 0.45) * Rr, oy = (base.y + look.y * 0.4) * ry;
    const lim = Math.hypot(ox / (Rr - pr * 1.6), oy / Math.max(1, ry - pr * 1.6));
    if (lim > 1) { ox /= lim; oy /= lim; }
    const px = cx + ox, py = cy + oy;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(px, py, pr, pr * Math.min(1, ry / Rr + 0.15), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // outline (only below the lid)
  ctx.save();
  if (e.lid > 0.01) {
    ctx.beginPath();
    ctx.moveTo(cx - Rr * 2, lidAt(cx - Rr * 2));
    ctx.lineTo(cx + Rr * 2, lidAt(cx + Rr * 2));
    ctx.lineTo(cx + Rr * 2, cy + Rr * 2);
    ctx.lineTo(cx - Rr * 2, cy + Rr * 2);
    ctx.closePath();
    ctx.clip();
  }
  ctx.lineWidth = inkW;
  ctx.beginPath();
  ctx.ellipse(cx, cy, Rr, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (e.lower > 0.05) {
    ctx.beginPath();
    const ly = cy + Rr - e.lower * Rr * 1.1;
    ctx.moveTo(cx - Rr * 0.9, ly + Rr * 0.1);
    ctx.quadraticCurveTo(cx, ly - Rr * 0.12, cx + Rr * 0.9, ly + Rr * 0.1);
    ctx.stroke();
  }
  ctx.restore();

  // the heavy lid line itself, overshooting on the outer side
  if (e.lid > 0.01) {
    const x0 = cx - Rr * (side > 0 ? 1.1 : 1.12), x1 = cx + Rr * (side > 0 ? 1.18 : 1.1);
    ctx.lineWidth = inkW * 1.05;
    ctx.beginPath();
    ctx.moveTo(x0, lidAt(x0));
    ctx.lineTo(x1, lidAt(x1));
    ctx.stroke();
  }
}

function drawMouth(ctx: Ctx, p: Pose, mx: number, inkW: number) {
  ctx.lineWidth = inkW * 0.8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  const w = p.mouthW;
  const open = p.mouthOpen;
  const kind = p.mouth;
  ctx.save();
  ctx.translate(mx, 0);
  ctx.scale(w, 1);
  if (open > 0.06 || kind === "grin" || kind === "o" || kind === "teeth" || kind === "grinSide") {
    let cx = 6, top = 25, wid = 19, h = 6 + 15 * open, tilt = -0.08;
    if (kind === "smirk" || kind === "grinSide") { cx = 10; tilt = -0.16; }
    if (kind === "o") { cx = 6; wid = 8 + 4 * open; h = 11 + 6 * open; top = 26; tilt = 0; }
    if (kind === "grin" || kind === "grinSide") { wid = 20; h = Math.max(h, 12); top = 19; }
    if (kind === "teeth") { wid = 18; h = 9 + 6 * open; top = 27; tilt = 0.05; }
    ctx.save();
    ctx.translate(cx, top);
    ctx.rotate(tilt);
    const shape = () => {
      ctx.beginPath();
      if (kind === "o") {
        ctx.ellipse(0, h / 2, wid, h / 2, 0, 0, Math.PI * 2);
      } else {
        ctx.moveTo(-wid, 0);
        ctx.quadraticCurveTo(0, 3, wid, 0);
        ctx.quadraticCurveTo(wid * 0.75, h * 1.15, 0, h * 1.1);
        ctx.quadraticCurveTo(-wid * 0.75, h * 1.15, -wid, 0);
      }
      ctx.closePath();
    };
    shape();
    ctx.fillStyle = "#3b1d2b";
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (kind === "teeth") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(-wid, -2, wid * 2, h * 1.2);
      ctx.lineWidth = inkW * 0.35;
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * wid * 0.33, 0); ctx.lineTo(i * wid * 0.33, h * 1.2); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-wid, h * 0.55); ctx.lineTo(wid, h * 0.55); ctx.stroke();
    } else {
      ctx.fillStyle = "#ff7b98";
      ctx.beginPath();
      ctx.ellipse(wid * 0.15, h * 1.15, wid * 0.62, h * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.lineWidth = inkW * 0.8;
    shape();                        // outline the mouth, not the tongue or the last tooth line
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    return;
  }
  ctx.beginPath();
  switch (kind) {
    case "smirk":       // the reference: lopsided, rising to the right with a dimple
      ctx.moveTo(-19.3, 27.8);
      ctx.quadraticCurveTo(7, 37.5, 35, 24);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(33.4, 25.6);
      ctx.quadraticCurveTo(37, 24, 38, 20.6);
      break;
    case "smile":
      ctx.moveTo(-17, 25);
      ctx.quadraticCurveTo(4, 41, 25, 25);
      break;
    case "small":
      ctx.moveTo(-6, 29);
      ctx.quadraticCurveTo(5, 34, 16, 28);
      break;
    case "side":
      ctx.moveTo(10, 31);
      ctx.quadraticCurveTo(17, 29, 25, 31);
      break;
    case "flat":
      ctx.moveTo(-10, 30);
      ctx.lineTo(16, 30);
      break;
    case "frown":
      ctx.moveTo(-10, 34);
      ctx.quadraticCurveTo(4, 24, 18, 34);
      break;
    case "wavy":
      for (let i = 0; i <= 16; i++) {
        const x = -14 + i * 2, y = 30 + Math.sin(i * 1.2) * 2.6;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      break;
    default:
      ctx.moveTo(-10, 28);
      ctx.quadraticCurveTo(4, 35, 18, 28);
  }
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------- the hero --
export function drawKek(ctx: Ctx, p: Pose): void {
  if (p.alpha <= 0.001) return;
  ctx.save();
  ctx.globalAlpha *= p.alpha;
  ctx.translate(p.x, p.y);
  ctx.scale(p.scale, p.scale);

  // ground shadow (not mirrored, not squashed)
  if (p.shadow > 0) {
    const lift = Math.max(0, -p.hop);
    const sw = 46 * (1 + p.squash * 0.6) / (1 + lift / 160);
    ctx.save();
    ctx.globalAlpha *= p.shadow / (1 + lift / 120);
    ctx.fillStyle = "#1d1430";
    ctx.beginPath();
    ctx.ellipse(0, 1, sw, 7.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.translate(0, p.hop);
  ctx.scale(p.facing, 1);
  // squash & stretch about the feet
  ctx.scale(1 + p.squash * 0.55, 1 - p.squash);
  if (p.blur) { ctx.transform(1, 0, -p.blur * 0.002 * p.facing, 1, 0, 0); }

  const inkW = R.line;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;

  // body pivot: hips; lean rotates the upper body
  const hipY = R.hipY + p.sit + p.bob * 0.4;
  const body = p.drawBody ?? p.draw, fillB = p.fillBody ?? p.fill;
  const legs = () => {
    for (const [leg, sx] of [[p.legL, -R.hipX], [p.legR, R.hipX]] as [Limb, number][]) {
      const tx = sx + leg.x, ty = hipY + leg.y;
      const foot = clampReach(sx, hipY, tx, ty, R.thigh + R.shin);
      const knee = ik(sx, hipY, foot.x, foot.y, R.thigh, R.shin, leg.bend, 1, 0);
      const d = Math.min(1, body * 1.4 - 0.25);
      if (d <= 0) continue;
      ctx.lineWidth = inkW;
      strokePartial(ctx, limbCurve({ x: sx, y: hipY }, knee, foot, 8), d, false);
      if (d >= 1) {
        ctx.fillStyle = INK;
        ctx.beginPath();
        const dir = Math.sign(foot.x - sx) || (sx < 0 ? -1 : 1);
        ctx.ellipse(foot.x + dir * 3.2, foot.y - 2.6, 7.4, 4.1, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  legs();

  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(p.lean);
  ctx.translate(0, -hipY + p.sit + p.bob);

  const arm = (limb: Limb, side: number, hand: string) => {
    const sx = side * R.shoulderX, sy = R.shoulderY;
    const tgt = clampReach(sx, sy, sx + limb.x, sy + limb.y, R.upperArm + R.foreArm);
    const elbow = ik(sx, sy, tgt.x, tgt.y, R.upperArm, R.foreArm, limb.bend, side, 0.35);
    const d = Math.min(1, body * 1.4 - 0.3);
    if (d <= 0) return;
    ctx.lineWidth = inkW;
    ctx.strokeStyle = INK;
    strokePartial(ctx, limbCurve({ x: sx, y: sy }, elbow, tgt), d, false);
    if (d < 1) return;
    ctx.fillStyle = INK;
    const fx = tgt.x - elbow.x, fy = tgt.y - elbow.y, fl = Math.hypot(fx, fy) || 1;
    const ux = fx / fl, uy = fy / fl;
    switch (hand) {
      case "point":
        ctx.beginPath(); ctx.arc(tgt.x, tgt.y, 4.2, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = inkW * 0.8;
        ctx.beginPath(); ctx.moveTo(tgt.x, tgt.y); ctx.lineTo(tgt.x + ux * 10, tgt.y + uy * 10); ctx.stroke();
        break;
      case "fist":
        ctx.beginPath(); ctx.arc(tgt.x, tgt.y, 5.6, 0, Math.PI * 2); ctx.fill();
        break;
      case "open":
        ctx.beginPath(); ctx.arc(tgt.x, tgt.y, 4.0, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = inkW * 0.6;
        for (const a of [-0.6, 0, 0.6]) {
          const c = Math.cos(a), s = Math.sin(a);
          const vx = ux * c - uy * s, vy = ux * s + uy * c;
          ctx.beginPath(); ctx.moveTo(tgt.x, tgt.y); ctx.lineTo(tgt.x + vx * 8.5, tgt.y + vy * 8.5); ctx.stroke();
        }
        break;
      case "snap":
        ctx.beginPath(); ctx.arc(tgt.x, tgt.y, 4.6, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = inkW * 0.55;
        for (let i = 0; i < 4; i++) {
          const a = -Math.PI / 2 + (i - 1.5) * 0.55;
          ctx.beginPath();
          ctx.moveTo(tgt.x + Math.cos(a) * 9, tgt.y + Math.sin(a) * 9);
          ctx.lineTo(tgt.x + Math.cos(a) * 15, tgt.y + Math.sin(a) * 15);
          ctx.stroke();
        }
        break;
      default:
        ctx.beginPath(); ctx.arc(tgt.x, tgt.y, 4.3, 0, Math.PI * 2); ctx.fill();
    }
  };

  if (p.armL.behind) arm(p.armL, -1, p.handL);
  if (p.armR.behind) arm(p.armR, 1, p.handR);

  // ---- torso (narrow green shirt)
  const tw0 = 16.5, tw1 = 18.5, ty0 = R.neckY - 2, ty1 = hipY + 4;
  const torso: Vec[] = [
    { x: -tw0, y: ty0 }, { x: tw0, y: ty0 }, { x: tw1, y: ty1 - 6 },
    { x: tw1 - 3, y: ty1 }, { x: -tw1 + 3, y: ty1 }, { x: -tw1, y: ty1 - 6 },
  ];
  if (fillB > 0) {
    ctx.save();
    pathPoly(ctx, torso);
    ctx.clip();
    const fillTop = ty1 - (ty1 - ty0) * Math.min(1, fillB);
    ctx.fillStyle = SHIRT;
    ctx.fillRect(-tw1 - 2, fillTop, (tw1 + 2) * 2, ty1 - fillTop + 2);
    ctx.fillStyle = SHIRT_LIGHT;
    ctx.beginPath();
    ctx.moveTo(1, fillTop);
    ctx.quadraticCurveTo(-3, (fillTop + ty1) / 2, 3, ty1 + 2);
    ctx.lineTo(tw1 + 3, ty1 + 2);
    ctx.lineTo(tw1 + 3, fillTop);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = SHIRT_DARK;
    ctx.fillRect(-tw1 - 2, ty1 - 5, (tw1 + 2) * 2, 7);
    ctx.restore();
  }
  ctx.lineWidth = inkW * 0.95;
  strokePartial(ctx, torso, Math.min(1, body * 1.3 - 0.15), true);

  // ---- head
  const neck = { x: 0, y: R.neckY };
  ctx.save();
  ctx.translate(neck.x, neck.y);
  ctx.rotate(p.headTilt);
  ctx.translate(p.headX, R.headCY - R.neckY + p.headY);
  ctx.scale(1 + p.headSquash * 0.5, 1 - p.headSquash);

  if (p.fill > 0) {
    ctx.save();
    const fs = 0.4 + 0.6 * Math.min(1, p.fill);
    ctx.scale(fs, fs);
    ctx.globalAlpha *= Math.min(1, p.fill * 2);
    pathPoly(ctx, HEAD);
    ctx.clip();
    ctx.fillStyle = HEAD_SHADE;
    ctx.fillRect(-90, -70, 180, 140);
    ctx.fillStyle = HEAD_FILL;
    ctx.beginPath();
    const sh = HEAD.map(q => ({ x: q.x * 0.985 - 2.5 + p.headTurn * 3, y: q.y * 0.95 - 4.5 }));
    pathPoly(ctx, sh);
    ctx.fill();
    ctx.restore();
  }
  ctx.lineWidth = R.outline;
  ctx.strokeStyle = INK;
  strokePartial(ctx, HEAD, Math.min(1, p.draw * 1.25), true);

  if (p.fill >= 0.98) {
    // face features, shifted by the 2.5-D head turn
    const turn = p.headTurn;
    const fx = turn * 15;
    const lookV = { x: p.lookX, y: p.lookY };
    ctx.save();
    ctx.translate(fx, 0);
    const near = (side: number) => 1 + 0.12 * side * turn;
    // face layout (our own, not the blueprint's): two equal eyes, level and mirrored about the
    // centre, pupils centred and sharing one gaze, mouth centred, so he never looks cross-eyed
    ctx.save();
    ctx.translate(-27, -1);
    ctx.scale(near(-1) * (1 - Math.max(0, -turn) * 0.18), 1);
    drawEye(ctx, 0, 0, 17.5, p.eyeL, lookV, { x: 0, y: 0.06 }, -1, p.spiral, p.spiralPhase, 3.1);
    ctx.restore();
    // right (smug) eye
    ctx.save();
    ctx.translate(27, -1);
    ctx.scale(near(1) * (1 - Math.max(0, turn) * 0.18), 1);
    drawEye(ctx, 0, 0, 17.5, p.eyeR, lookV, { x: 0, y: 0.06 }, 1, p.spiral, p.spiralPhase + 1.3, 3.1);
    ctx.restore();

    if (p.blush > 0.01) {
      ctx.save();
      ctx.globalAlpha *= p.blush * 0.55;
      ctx.fillStyle = "#ff8fa8";
      for (const bx of [-40, 40]) { ctx.beginPath(); ctx.ellipse(bx, 26, 9, 4.5, 0, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
    drawMouth(ctx, p, p.mouthX - 8 + turn * 4, R.line);   // the mouth shapes are drawn ~8 px right of centre
    if (p.tear > 0.01) {
      ctx.save();
      ctx.globalAlpha *= Math.min(1, p.tear);
      ctx.fillStyle = "#8fd3ff";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      const ty = 20 + 10 * (p.tear % 1);
      ctx.beginPath(); ctx.ellipse(-36, ty, 3.4, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    if (p.sweat > 0.01) {
      ctx.save();
      ctx.globalAlpha *= p.sweat;
      ctx.fillStyle = "#9fe0ff";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(58, -30);
      ctx.quadraticCurveTo(66, -16, 60, -10);
      ctx.quadraticCurveTo(52, -14, 58, -30);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore(); // head

  if (p.held) { ctx.save(); p.held(ctx, p); ctx.restore(); }
  if (!p.armL.behind) arm(p.armL, -1, p.handL);
  if (!p.armR.behind) arm(p.armR, 1, p.handR);
  ctx.restore(); // lean
  ctx.restore();
}

/** World-space point of the head centre (for bubbles, iris, glows). */
export function headCenter(p: Pose): Vec {
  const lx = Math.sin(p.lean) * (R.hipY - R.headCY);
  // hop is in rig units (applied after pose.scale), like everything else in the rig
  const y = p.y + (p.hop + (R.headCY + p.sit + p.bob + p.headY) * (1 - p.squash)) * p.scale;
  return { x: p.x + (lx + p.headX) * p.scale * p.facing * (1 + p.squash * 0.55), y };
}

/** World-space hand position (after IK), side -1 = left, +1 = right. */
export function handPos(p: Pose, side: number): Vec {
  const limb = side < 0 ? p.armL : p.armR;
  const sx = side * R.shoulderX, sy = R.shoulderY;
  const tgt = clampReach(sx, sy, sx + limb.x, sy + limb.y, R.upperArm + R.foreArm);
  const hipY = R.hipY + p.sit + p.bob * 0.4;
  // apply lean around the hip
  const dx = tgt.x, dy = tgt.y + p.sit + p.bob - hipY;
  const c = Math.cos(p.lean), s = Math.sin(p.lean);
  const rx = dx * c - dy * s, ry = dx * s + dy * c + hipY;
  return {
    x: p.x + rx * p.facing * (1 + p.squash * 0.55) * p.scale,
    y: p.y + (p.hop + ry * (1 - p.squash)) * p.scale,
  };
}

// ---------------------------------------------------------------- the bug --
export interface BugPose {
  x: number; y: number; scale: number; facing: number; rot: number; alpha: number;
  squash: number; hop: number; walk: number; legPhase: number;
  lookX: number; lookY: number; lid: number; eyeSize: number; blink: number;
  mood: string; tongue: number; tear: number; tremble: number;
  glow: number; wings: number; wingPhase: number; antenna: number; time: number;
  glitch: number;
  talk?: number;                        // speaking: the mouth opens (lip sync)
}

export function defaultBug(): BugPose {
  return {
    x: 0, y: 0, scale: 1, facing: -1, rot: 0, alpha: 1, squash: 0, hop: 0, walk: 0, legPhase: 0,
    lookX: 0, lookY: 0, lid: 0.35, eyeSize: 1, blink: 0, mood: "mischief", tongue: 0, tear: 0,
    tremble: 0, glow: 0, wings: 0, wingPhase: 0, antenna: 0, time: 0, glitch: 0,
  };
}

function mixHex(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (v: number, s: number) => (v >> s) & 255;
  const m = (s: number) => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * t);
  return `rgb(${m(16)},${m(8)},${m(0)})`;
}

export function drawBug(ctx: Ctx, b: BugPose): void {
  if (b.alpha <= 0.001) return;
  ctx.save();
  ctx.globalAlpha *= b.alpha;
  const shake = b.tremble ? Math.sin(b.time * 90) * 1.4 * b.tremble : 0;
  ctx.translate(b.x + shake, b.y + b.hop);
  ctx.scale(b.scale, b.scale);
  if (b.glow < 0.5) {               // shadow on the ground
    ctx.save();
    ctx.globalAlpha *= 0.28 * (1 - b.glow * 2) / (1 + Math.max(0, -b.hop) / 40);
    ctx.fillStyle = "#1d1430";
    ctx.beginPath(); ctx.ellipse(0, 1 - b.hop / b.scale, 30, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.rotate(b.rot);
  ctx.scale(b.facing, 1);
  ctx.scale(1 + b.squash * 0.5, 1 - b.squash);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;

  const g = b.glow;
  // glowing tail (firefly)
  if (g > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const pulse = 0.85 + 0.15 * Math.sin(b.time * 6);
    const grd = ctx.createRadialGradient(-26, -14, 2, -26, -14, 70 * pulse);
    grd.addColorStop(0, `rgba(255,250,170,${0.95 * g})`);
    grd.addColorStop(0.25, `rgba(210,255,120,${0.55 * g})`);
    grd.addColorStop(1, "rgba(120,255,140,0)");
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(-26, -14, 70 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // legs (three visible), walking cycle
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const ph = b.legPhase + i * 2.1;
    const lift = b.walk * Math.max(0, Math.sin(ph)) * 5;
    const sw = b.walk * Math.cos(ph) * 6;
    const hx = -14 + i * 13;
    ctx.beginPath();
    ctx.moveTo(hx, -8);
    ctx.lineTo(hx + sw * 0.5 - 3, -3 - lift);
    ctx.lineTo(hx + sw - 5, 0 - lift * 0.6);
    ctx.stroke();
  }

  // antennae (spring wobble)
  const wob = b.antenna;
  ctx.lineWidth = 2.6;
  for (const [ax, phase] of [[22, 0], [28, 0.8]] as [number, number][]) {
    const tipx = ax + 10 + Math.sin(phase) * 2 + wob * 6, tipy = -38 - wob * 3;
    ctx.beginPath();
    ctx.moveTo(ax, -22);
    ctx.quadraticCurveTo(ax + 2, -34, tipx, tipy);
    ctx.stroke();
    ctx.fillStyle = g > 0.5 ? mixHex("#e23b3b", "#ffe86b", g) : "#e23b3b";
    ctx.beginPath(); ctx.arc(tipx, tipy, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  // shell
  const shellA = mixHex("#e8443f", "#ffd75e", g), shellHi = mixHex("#ff7a6b", "#fff2a8", g), shellLo = mixHex("#a6232f", "#c6a43a", g);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-32, -6);
  ctx.bezierCurveTo(-32, -40, 22, -44, 24, -8);
  ctx.closePath();
  ctx.fillStyle = shellA;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = shellLo;
  ctx.beginPath(); ctx.ellipse(-2, 2, 34, 14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = shellHi;
  ctx.beginPath(); ctx.ellipse(-10, -28, 13, 6, -0.25, 0, Math.PI * 2); ctx.fill();
  // the </> marking
  ctx.strokeStyle = g > 0.5 ? "rgba(120,80,0,0.7)" : "#5a0d18";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-15, -23); ctx.lineTo(-20, -17); ctx.lineTo(-15, -11);
  ctx.moveTo(-1, -23); ctx.lineTo(4, -17); ctx.lineTo(-1, -11);
  ctx.moveTo(-5, -25); ctx.lineTo(-10, -9);
  ctx.stroke();
  ctx.restore();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.beginPath();
  ctx.moveTo(-32, -6);
  ctx.bezierCurveTo(-32, -40, 22, -44, 24, -8);
  ctx.closePath();
  ctx.stroke();

  // wings (firefly)
  if (b.wings > 0.01) {
    ctx.save();
    const flap = Math.sin(b.wingPhase) * 0.5 + 0.5;
    ctx.globalAlpha *= b.wings;
    for (const [ox, rot] of [[-8, -0.5 - flap * 0.6], [4, -0.2 - flap * 0.5]] as [number, number][]) {
      ctx.save();
      ctx.translate(ox, -30);
      ctx.rotate(rot);
      ctx.fillStyle = "rgba(230,250,255,0.55)";
      ctx.strokeStyle = "rgba(20,20,40,0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(-16, -6, 20, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // head
  ctx.fillStyle = "#1b1b22";
  ctx.beginPath(); ctx.arc(24, -14, 13, 0, Math.PI * 2); ctx.fill();
  // eyes
  const es = b.eyeSize;
  for (const [ex, er] of [[22, 7.6], [33, 6.6]] as [number, number][]) {
    const r = er * es;
    const open = 1 - b.blink;
    ctx.save();
    ctx.beginPath(); ctx.ellipse(ex, -18, r, r * Math.max(0.12, open), 0, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff"; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
    ctx.clip();
    const px = ex + 2.4 + b.lookX * r * 0.4, py = -17 + b.lookY * r * 0.4;
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(px, py, r * (b.mood === "sad" ? 0.62 : 0.5), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(px + r * 0.18, py - r * 0.22, r * 0.18, 0, Math.PI * 2); ctx.fill();
    if (b.mood === "sad") { ctx.beginPath(); ctx.arc(px - r * 0.2, py + r * 0.2, r * 0.09, 0, Math.PI * 2); ctx.fill(); }
    // mischievous half-lid
    if (b.lid > 0.02 && b.mood !== "sad" && b.mood !== "shock") {
      ctx.fillStyle = "#1b1b22";
      ctx.fillRect(ex - r - 2, -18 - r - 2, r * 2 + 4, r * 2 * b.lid + 2);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ex - r, -18 - r + r * 2 * b.lid); ctx.lineTo(ex + r, -18 - r + r * 2 * b.lid - 1.5); ctx.stroke();
    }
    ctx.restore();
  }
  // mouth (speaking)
  if ((b.talk || 0) > 0.04) {
    const k = Math.min(1.2, b.talk || 0);
    ctx.fillStyle = "#3a0712";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(29, -5, 3.6 + k * 1.4, 1.2 + k * 4.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ff6f91";
    ctx.beginPath(); ctx.ellipse(29, -3 + k * 2, 2.4 + k, 0.8 + k * 1.5, 0, 0, Math.PI * 2); ctx.fill();
  }
  // tongue (blep)
  if (b.tongue > 0.01) {
    ctx.fillStyle = "#ff6f91";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(31, -4 + 4 * b.tongue, 3.4, 4.5 * b.tongue, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  // tears
  if (b.tear > 0.01) {
    ctx.fillStyle = "#8fd3ff";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    const k = (b.time * 1.3) % 1;
    ctx.globalAlpha *= Math.min(1, b.tear);
    ctx.beginPath(); ctx.ellipse(18, -9 + k * 10, 2.4, 3.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
