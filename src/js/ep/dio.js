// =============================================================================
//  dio.js · JavaScript + WebGL2 — Look A: "ไดโอรามา 3D" (floating diorama).
//  Kek's room as a little world floating in the night: a chunk of floor with
//  rock beneath, two walls, the desk, a real 3D monitor, keyboard and mug,
//  flat-shaded low-poly like the earlier shorts. Kek and the bug are drawn by
//  the 2D rig onto cards that stand in the scene and catch its light; the
//  monitor's glow lights the room (blue, green when it passes, red in the
//  alarm), and the dawn comes in through the window. The camera follows the
//  shared performance's framing, as a camera in a real room would.
// =============================================================================
import { drawKek, drawBug } from "./rig.js";
import { W, H, STAGE, load, state } from "./story.js";
import { F, canvas, rr, pixels, drawScreen, subtitle, titleCard, ctaCard, clockAngles, fonts, boot } from "./kit.js";

const screen = document.getElementById("screen");
const out = screen.getContext("2d");
const glc = document.createElement("canvas");
glc.width = W; glc.height = H;
const gl = glc.getContext("webgl2", { antialias: true, premultipliedAlpha: true, alpha: true });
const S = STAGE;
// ------------------------------------------------------------------ math --
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const back = (x) => { x = clamp(x); const c = 1.8; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

function perspective(fov, asp, n, f) {
  const t = 1 / Math.tan(fov / 2);
  return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0];
}
function lookAt(e, c, up = [0, 1, 0]) {
  const z = norm(sub(e, c)), x = norm(cross(up, z)), y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1];
}
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
const translate = (x, y, z, s = 1, ry = 0) => {
  const c = Math.cos(ry) * s, n = Math.sin(ry) * s;
  return [c, 0, -n, 0, 0, s, 0, 0, n, 0, c, 0, x, y, z, 1];
};

// --------------------------------------------------------------- shaders --
function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n);
  }
  return { p, u };
}
const LIGHT = `
uniform vec3 uSun, uSunCol, uSky, uGround, uGlowPos, uGlowCol, uFog, uEye; uniform float uFogK;
vec3 light(vec3 c, vec3 n, vec3 wp, float em) {
  vec3 amb = mix(uGround, uSky, n.y * 0.5 + 0.5);
  vec3 l = c * (amb + uSunCol * max(dot(n, uSun), 0.0));
  vec3 g = uGlowPos - wp; float d2 = dot(g, g);
  l += c * uGlowCol * max(dot(n, normalize(g)), 0.25) / (1.0 + d2 * 0.9) + c * em;
  return mix(l, uFog, clamp((length(wp - uEye) - 14.0) * uFogK, 0.0, 0.7));
}`;
const mesh = program(`#version 300 es
in vec3 aP; in vec3 aN; in vec4 aC; uniform mat4 uVP, uM; out vec3 vN, vW; out vec4 vC;
void main(){ vec4 w = uM * vec4(aP,1.0); vW = w.xyz; vN = mat3(uM) * aN; vC = aC; gl_Position = uVP * w; }`,
`#version 300 es
precision highp float; in vec3 vN, vW; in vec4 vC; out vec4 o; ${LIGHT}
void main(){ o = vec4(light(vC.rgb, normalize(vN), vW, vC.a), 1.0); }`);
const card = program(`#version 300 es
in vec2 aQ; uniform mat4 uVP; uniform vec3 uPos, uRight; uniform vec2 uSize; out vec2 vT; out vec3 vW;
void main(){ vT = vec2(aQ.x + 0.5, 1.0 - aQ.y);
  vec3 w = uPos + uRight * aQ.x * uSize.x + vec3(0.0, aQ.y * uSize.y, 0.0); vW = w; gl_Position = uVP * vec4(w,1.0); }`,
`#version 300 es
precision highp float; in vec2 vT; in vec3 vW; uniform sampler2D uTex; uniform float uLit, uAdd; out vec4 o; ${LIGHT}
void main(){ vec4 c = texture(uTex, vT); if (c.a < 0.04) discard;
  vec3 rgb = c.rgb / c.a;
  vec3 l = mix(rgb, light(rgb, normalize(uEye - vW), vW, 0.0) * 1.25, uLit);
  o = vec4(l * c.a, c.a * (1.0 - uAdd)); }`);

// ---------------------------------------------------------------- meshes --
function Mesh() { return { v: [] }; }
function tri(m, a, b, c, col, em = 0) {
  const n = norm(cross(sub(b, a), sub(c, a)));
  for (const p of [a, b, c]) m.v.push(...p, ...n, ...col, em);
}
function quad(m, a, b, c, d, col, em) { tri(m, a, b, c, col, em); tri(m, a, c, d, col, em); }
function upload(m) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.v), gl.STATIC_DRAW);
  [["aP", 3, 0], ["aN", 3, 12], ["aC", 4, 24]].forEach(([n, s, o]) => {
    const l = gl.getAttribLocation(mesh.p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 40, o);
  });
  return { vao, n: m.v.length / 10 };
}
const jitter = (c, k = 0.06) => c.map((v) => clamp(v + (rnd() - 0.5) * k));
// low-poly sphere (icosahedron, one subdivision), flat shaded: the diorama look
function blob(m, cx, cy, cz, r, col, sy = 1, em = 0) {
  const t = (1 + Math.sqrt(5)) / 2;
  let V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const F2 = [];
  for (const [a, b, c] of F) {
    const ab = V.push(norm(mix3(V[a], V[b], 0.5))) - 1, bc = V.push(norm(mix3(V[b], V[c], 0.5))) - 1, ca = V.push(norm(mix3(V[c], V[a], 0.5))) - 1;
    F2.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
  }
  const P = V.map((p) => { const k = r * (0.9 + rnd() * 0.2); return [cx + p[0] * k, cy + p[1] * k * sy, cz + p[2] * k]; });
  for (const [a, b, c] of F2) tri(m, P[a], P[b], P[c], jitter(col), em);
}
function cylinder(m, a, b, r0, r1, col, sides = 7) {
  const ax = norm(sub(b, a)), u = norm(cross(ax, Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(ax, u);
  const ring = (c, r, k) => { const q = (k / sides) * Math.PI * 2; return c.map((x, i) => x + (u[i] * Math.cos(q) + v[i] * Math.sin(q)) * r); };
  for (let k = 0; k < sides; k++) quad(m, ring(a, r0, k), ring(a, r0, k + 1), ring(b, r1, k + 1), ring(b, r1, k), jitter(col, 0.04));
}


// ================================================================ the world --
const rotZ = (M, a) => { const c = Math.cos(a), s = Math.sin(a); return mul(M, [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); };
const T3 = (x, y, z) => translate(x, y, z);

// stage (px) → world: 180 px to a unit across; the desk band's y is depth
const X = (x) => (x - 640) / 180;
const DZ = (y) => (y - 1260) / 75;
function feet(x, y, lane = null) {                      // where a character stands (or flies)
  if (y >= 1268) return [X(x), y < 1305 ? 0.1 : 0, DZ(y)];
  const k = clamp((1268 - y) / 420);
  return [X(x), (1290 - y) / 200, lane ?? lerp(0.6, -0.5, k)];
}

// ================================================================ the room --
const world = Mesh();
const FLOOR = -2.5;
// the floating chunk: a floor slab, its rocky underside, two walls
quad(world, [-5, FLOOR, -2.4], [-5, FLOOR, 2.6], [4.6, FLOOR, 2.6], [4.6, FLOOR, -2.4], hex("#6b4a7a"), 0);
for (let i = 0; i < 26; i++) {
  const a = (i / 26) * Math.PI * 2;
  blob(world, Math.cos(a) * 4.0 - 0.2 + (rnd() - 0.5), FLOOR - 0.7 - rnd() * 0.6, Math.sin(a) * 1.9 + 0.1, 0.9 + rnd() * 0.5, hex(i % 3 ? "#4a3557" : "#5c4269"), 0.8);
}
blob(world, -0.2, FLOOR - 1.6, 0.1, 1.8, hex("#3c2a48"), 0.8);
blob(world, 0.4, FLOOR - 2.6, 0.2, 0.9, hex("#33233f"), 1);
quad(world, [-5, FLOOR, -2.4], [4.6, FLOOR, -2.4], [4.6, 4.8, -2.4], [-5, 4.8, -2.4], hex("#3b3f86"), 0);           // back wall
quad(world, [-5, FLOOR, 2.6], [-5, FLOOR, -2.4], [-5, 4.8, -2.4], [-5, 4.8, 2.6], hex("#34387a"), 0);              // left wall
quad(world, [-5, 0.9, -2.38], [-5, 1.15, -2.38], [4.6, 1.15, -2.38], [4.6, 0.9, -2.38], hex("#2c306d"), 0);         // wainscot rail
// the desk
function boxM(m, x0, y0, z0, x1, y1, z1, col, em = 0) {
  const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const f = [[4, 5, 6, 7], [1, 0, 3, 2], [3, 7, 6, 2], [0, 1, 5, 4], [0, 4, 7, 3], [5, 1, 2, 6]];
  for (const [a, b, d, e] of f) quad(m, c[a], c[b], c[d], c[e], jitter(col, 0.03), em);
}
boxM(world, -4.4, -0.2, -1.5, 3.9, 0, 1.25, hex("#b47a4a"));
boxM(world, -4.4, -0.2, 1.22, 3.9, -0.02, 1.3, hex("#8c5a34"));
for (const [x, z] of [[-4.2, -1.3], [3.7, -1.3], [-4.2, 1.05], [3.7, 1.05]]) boxM(world, x - 0.12, FLOOR, z - 0.12, x + 0.12, -0.2, z + 0.12, hex("#7a4b2a"));
boxM(world, -2.6, -1.25, 1.0, 1.6, -0.2, 1.25, hex("#8c5a34"));                       // the drawer
boxM(world, -0.7, -0.78, 1.25, 0.1, -0.66, 1.33, hex("#e0b877"));
// the monitor (screen card in front of its bezel)
const SC = { x0: X(S.screen.x), x1: X(S.screen.x + S.screen.w), y0: (S.monitor.base - S.screen.y - S.screen.h) / 180, y1: (S.monitor.base - S.screen.y) / 180, z: -0.62 };
boxM(world, SC.x0 - 0.17, SC.y0 - 0.17, SC.z - 0.16, SC.x1 + 0.17, SC.y1 + 0.17, SC.z - 0.01, hex("#d8d3e6"));
boxM(world, -0.15, 0, -0.95, 0.15, SC.y0, -0.8, hex("#a9a3bf"));
boxM(world, -0.7, 0, -1.15, 0.7, 0.08, -0.6, hex("#c9c3d6"));
// the keyboard base
const KB = { x0: X(S.keyboard.x0), x1: X(S.keyboard.x1), z0: 0.12, z1: 0.62 };
boxM(world, KB.x0 - 0.05, 0, KB.z0, KB.x1 + 0.05, 0.07, KB.z1, hex("#3d3a52"));
// a lamp and a little plant, for depth
boxM(world, 2.9, 0, -1.1, 3.4, 0.08, -0.6, hex("#2f2c44"));
cylinder(world, [3.15, 0.08, -0.85], [3.0, 1.5, -0.7], 0.05, 0.05, hex("#2f2c44"));
blob(world, 2.75, 1.55, -0.55, 0.32, hex("#ffd27a"), 0.7, 0.9);
cylinder(world, [-3.6, 0, -0.9], [-3.6, 0.45, -0.9], 0.28, 0.34, hex("#c96f4a"), 9);
for (let i = 0; i < 7; i++) blob(world, -3.6 + Math.cos(i) * 0.22, 0.65 + (i % 3) * 0.18, -0.9 + Math.sin(i) * 0.2, 0.2, hex(i % 2 ? "#3cb043" : "#2f8f3a"), 1.2);
// books on the floor-side shelf of the wall
for (let i = 0; i < 6; i++) boxM(world, -4.9, 2.6, -2.2 + i * 0.32, -4.6, 3.2 + (i % 3) * 0.15, -1.95 + i * 0.32, hex(["#e43b44", "#ffd23f", "#38b6ff", "#3cb043", "#ff8c42", "#a8b5ff"][i]));
boxM(world, -4.98, 2.5, -2.3, -4.5, 2.6, 0.0, hex("#8c5a34"));
const WORLD = upload(world);

// keys (pressable), the mug and a pixel
const keyM = (col) => { const m = Mesh(); boxM(m, -0.15, 0, -0.18, 0.15, 0.12, 0.18, hex(col)); return upload(m); };
const KEY = { n: keyM("#f1eefc"), y: keyM("#ffd166"), r: keyM("#e8505b") };
const mugM = Mesh();
cylinder(mugM, [0, 0, 0], [0, 0.78, 0], 0.32, 0.33, hex("#f6f1e6"), 14);
cylinder(mugM, [0, 0.36, 0], [0, 0.52, 0], 0.335, 0.335, hex("#4d96ff"), 14);
blob(mugM, 0.42, 0.42, 0, 0.17, hex("#f6f1e6"), 1.3);
const MUG = upload(mugM);
const spillM = Mesh();
for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283; tri(spillM, [0, 0.012, 0], [Math.cos(a + 0.45) * (1 + 0.2 * Math.sin(i * 3 + 3)), 0.012, Math.sin(a + 0.45) * 0.4], [Math.cos(a) * (1 + 0.2 * Math.sin(i * 3)), 0.012, Math.sin(a) * 0.4], hex("#5b3416"), 0.1); }
const SPILL = upload(spillM);

// ---------------------------------------------------- cards (2D layer) --
const qv = gl.createVertexArray(); gl.bindVertexArray(qv);
gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 0, 0.5, 1, -0.5, 1]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(gl.getAttribLocation(card.p, "aQ"));
gl.vertexAttribPointer(gl.getAttribLocation(card.p, "aQ"), 2, gl.FLOAT, false, 0, 0);
function Card(w, h) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return { c, ctx: c.getContext("2d"), tex };
}
function push(cd) {
  gl.bindTexture(gl.TEXTURE_2D, cd.tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cd.c); gl.generateMipmap(gl.TEXTURE_2D);
}
const kekC = Card(640, 800), bugC = Card(512, 512), shadowC = Card(128, 128), screenC = Card(560, 360);
const windowC = Card(512, 600), clockC = Card(256, 256), noteC = Card(256, 256), pixC = Card(16, 16);
{ const g = shadowC.ctx.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(10,8,30,0.55)"); g.addColorStop(1, "rgba(10,8,30,0)");
  shadowC.ctx.fillStyle = g; shadowC.ctx.fillRect(0, 0, 128, 128); push(shadowC);
  pixC.ctx.fillStyle = "#fff"; pixC.ctx.fillRect(0, 0, 16, 16); push(pixC); }
function paintNote() {
  const c = noteC.ctx; c.fillStyle = "#ffe066"; c.fillRect(8, 8, 240, 240);
  c.fillStyle = "#5a4a00"; c.font = F('800 "Kanit"', 52); c.textAlign = "center"; c.fillText("deploy", 128, 105); c.fillText("วันศุกร์??", 128, 180); push(noteC);
}
function paintWindow(s) {
  const c = windowC.ctx, w = 512, h = 600, dawn = s.room.dawn;
  c.fillStyle = "#e9dcc4"; c.fillRect(0, 0, w, h);
  const g = c.createLinearGradient(0, 30, 0, h - 30);
  g.addColorStop(0, mixHex("#0e1440", "#ffb38a", dawn)); g.addColorStop(1, mixHex("#2a2f78", "#ffe0a3", dawn));
  c.fillStyle = g; c.fillRect(30, 30, w - 60, h - 60);
  c.fillStyle = `rgba(255,255,230,${1 - dawn})`; for (let i = 0; i < 30; i++) c.fillRect(40 + ((i * 97) % 430), 40 + ((i * 53) % 260), 3, 3);
  c.fillStyle = mixHex("#fff6cf", "#ffcf5c", dawn); c.beginPath(); c.arc(360, 140 + dawn * 220, 50, 0, 7); c.fill();
  [[0, 380], [70, 300], [130, 350], [190, 250], [270, 330], [330, 270], [400, 370]].forEach(([x, hh], i) => {
    c.fillStyle = mixHex("#1a1d4a", "#8a6f9e", dawn); c.fillRect(30 + x, hh, 80, h - hh - 30);
    c.fillStyle = `rgba(255,220,120,${0.9 * (1 - dawn)})`; for (let k = 0; k < 4; k++) if ((i + k) % 3) c.fillRect(30 + x + 16 + (k % 2) * 30, hh + 30 + Math.floor(k / 2) * 50, 14, 20);
  });
  c.fillStyle = "#e9dcc4"; c.fillRect(w / 2 - 10, 30, 20, h - 60); c.fillRect(30, h / 2 - 10, w - 60, 20);
  push(windowC);
}
function paintClock(s) {
  const c = clockC.ctx, a = clockAngles(s.clock);
  c.clearRect(0, 0, 256, 256);
  c.fillStyle = "#d9534f"; c.beginPath(); c.arc(128, 128, 124, 0, 7); c.fill();
  c.fillStyle = "#fbf5e6"; c.beginPath(); c.arc(128, 128, 106, 0, 7); c.fill();
  c.fillStyle = "#3b3355"; for (let i = 0; i < 12; i++) { const q = (i / 12) * 6.283; c.fillRect(128 + Math.sin(q) * 88 - 5, 128 - Math.cos(q) * 88 - 5, 10, 10); }
  c.strokeStyle = "#3b3355"; c.lineCap = "round";
  for (const [ang, len, wd] of [[a.h, 52, 14], [a.m, 82, 9]]) { c.lineWidth = wd; c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.sin(ang) * len, 128 - Math.cos(ang) * len); c.stroke(); }
  push(clockC);
}
function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const m = (sh) => Math.round(((pa >> sh) & 255) + ((((pb >> sh) & 255) - ((pa >> sh) & 255)) * t));
  return `rgb(${m(16)},${m(8)},${m(0)})`;
}
const LOOK = {
  bg: "#132238", bar: "#1d3150", ink: "#f2efe4", dim: "#8fa3bf", k: "#ff9fb2", f: "#ffd27a", v: "#9ee6c8", s: "#c2f29b", c: "#7f93b0",
  e: "#ffb3a7", bad: "#e8505b", badDark: "#8e2430", ok: "#5fd38d", okBg: "#16332a", mono: '500 "JetBrains Mono"', monoBold: '700 "JetBrains Mono"',
  thai: '800 "Kanit"', thaiBold: '800 "Kanit"',
};

// --------------------------------------------------------------- drawing --
let glowPos = [0, 1.6, 0], glowCol = [0, 0, 0];
function setLight(u, cam, L) {
  gl.uniform3fv(u.uSun, L.sun); gl.uniform3fv(u.uSunCol, L.sunCol); gl.uniform3fv(u.uSky, L.sky); gl.uniform3fv(u.uGround, L.gnd);
  gl.uniform3fv(u.uGlowPos, glowPos); gl.uniform3fv(u.uGlowCol, glowCol); gl.uniform3fv(u.uFog, L.fog); gl.uniform3fv(u.uEye, cam.eye);
  gl.uniform1f(u.uFogK, 0.0);
}
function draw(m, M, VP, cam, L) {
  gl.useProgram(mesh.p); setLight(mesh.u, cam, L);
  gl.uniformMatrix4fv(mesh.u.uVP, false, VP); gl.uniformMatrix4fv(mesh.u.uM, false, M);
  gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n);
}
function cardDraw(cd, pos, right, size, cam, VP, L, lit) {
  gl.useProgram(card.p); setLight(card.u, cam, L);
  gl.uniformMatrix4fv(card.u.uVP, false, VP); gl.uniform3fv(card.u.uPos, pos); gl.uniform3fv(card.u.uRight, right);
  gl.uniform2fv(card.u.uSize, size); gl.uniform1f(card.u.uLit, lit); gl.uniform1f(card.u.uAdd, 0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cd.tex); gl.uniform1i(card.u.uTex, 0);
  gl.bindVertexArray(qv); gl.drawArrays(gl.TRIANGLES, 0, 6);
}
const facing = (cam, pos) => norm(cross([0, 1, 0], norm(sub(cam.eye, pos))));
function shadow(pos, s, cam, VP, L) {
  gl.depthMask(false);
  cardDraw(shadowC, [pos[0], pos[1] + 0.015, pos[2] - s * 0.17], facing(cam, pos), [s, s * 0.34], cam, VP, L, 0);
  gl.depthMask(true);
}
function project(VP, p) {
  const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12], y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13];
  const w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
  return [(x / w * 0.5 + 0.5) * W, (1 - (y / w * 0.5 + 0.5)) * H, w];
}

// the light of the room, by the story's state
function lights(s) {
  const dawn = s.room.dawn, red = s.room.red;
  const night = { sun: norm([0.5, 0.8, 0.6]), sunCol: [0.18, 0.2, 0.42], sky: [0.22, 0.24, 0.5], gnd: [0.12, 0.08, 0.2], fog: [0.05, 0.06, 0.16] };
  const day = { sun: norm([0.3, 0.6, 0.9]), sunCol: [1.0, 0.78, 0.55], sky: [0.62, 0.6, 0.78], gnd: [0.35, 0.25, 0.25], fog: [0.6, 0.5, 0.5] };
  const L = {};
  for (const k of Object.keys(night)) L[k] = mix3(night[k], day[k], dawn);
  if (red > 0) L.sky = mix3(L.sky, [0.6, 0.12, 0.16], red * 0.7);
  const mode = s.screen.mode;
  const gc = mode === "alarm" ? [3.2, 0.5, 0.6] : mode === "ok" || mode === "fine" ? [0.9, 2.6, 1.4] : mode === "glitch" ? [2.4, 1.2, 2.6] : [1.1, 1.6, 2.8];
  glowPos = [0, (SC.y0 + SC.y1) / 2, SC.z + 1.2]; glowCol = gc.map((v) => v * (1 - dawn * 0.6));
  return L;
}
function camera(s) {
  const c = s.cam, t = s.t;
  // further back than the 2D looks, so a wide shot shows the whole floating room
  const target = [X(c.cx) * 0.85, (1290 - c.cy) / 200 + 0.1 - (c.z < 1.1 ? 0.5 : 0), 0.1];
  const d = 13.5 / Math.pow(c.z, 1.15) * (1 + 0.5 * clamp((1.2 - c.z) / 0.2));
  const eye = [target[0] + d * 0.2 + Math.sin(t * 0.25) * 0.3, target[1] + d * 0.3, target[2] + d];
  return { eye, target, fov: 36 };
}

// the characters' cards: the rig draws into them, then they stand in the room
function kekCard(s) {
  const p = { ...s.kek, x: 320, y: 760, scale: 2.0, shadow: 0 };
  kekC.ctx.clearRect(0, 0, 640, 800); drawKek(kekC.ctx, p); push(kekC);
}
function bugCard(s) {
  const b = { ...s.bug, x: 256, y: 400, scale: 3.2 * (s.bug.scale / 1.45), rot: s.bug.rot };
  bugC.ctx.clearRect(0, 0, 512, 512); drawBug(bugC.ctx, b); push(bugC);
}

export function render(t) {
  const s = state(t);
  const L = lights(s), cam = camera(s);
  const VP = mul(perspective((cam.fov * Math.PI) / 180, W / H, 0.1, 80), lookAt(cam.eye, cam.target));
  // the night (or the dawn) behind the floating room
  const dawn = s.room.dawn;
  const g = out.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, mixHex("#070b24", "#f6b07a", dawn)); g.addColorStop(1, mixHex("#1b1450", "#ffe2b0", dawn));
  out.setTransform(1, 0, 0, 1, 0, 0); out.fillStyle = g; out.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) { out.fillStyle = `rgba(255,255,240,${(0.3 + 0.7 * ((i * 37) % 10) / 10) * (1 - dawn)})`; out.fillRect((i * 151) % W, (i * 263) % H, 3, 3); }
  paintWindow(s); paintClock(s);
  drawScreen(screenC.ctx, s, 560, 360, LOOK); push(screenC);
  gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const bob = Math.sin(t * 0.7) * 0.05;
  const B = T3(0, bob, 0);
  const VPb = mul(VP, B);
  draw(WORLD, T3(0, 0, 0), VPb, cam, L);
  // the walls' cards: window, clock, sticky note; the monitor's glass
  cardDraw(windowC, [X(S.window.x + S.window.w / 2), 1.2, -2.36], [1, 0, 0], [2.3, 2.7], cam, VPb, L, 0.35);
  cardDraw(clockC, [X(S.clock.x), 2.4, -2.36], [1, 0, 0], [1.05, 1.05], cam, VPb, L, 0.5);
  cardDraw(noteC, [-4.97, 1.4, -1.2], [0, 0, 1], [0.8, 0.8], cam, VPb, L, 0.5);
  cardDraw(screenC, [0, SC.y0, SC.z + 0.005], [1, 0, 0], [SC.x1 - SC.x0, SC.y1 - SC.y0], cam, VPb, L, 0);
  // keys
  const keys = 12, kw = (KB.x1 - KB.x0) / keys;
  for (let i = 0; i < keys; i++) {
    const cxS = S.keyboard.x0 + (i + 0.5) * ((S.keyboard.x1 - S.keyboard.x0) / keys);
    const name = Math.abs(cxS - S.keys.del) < 22 ? "del" : Math.abs(cxS - S.keys.ctrl) < 22 ? "ctrl" : Math.abs(cxS - S.keys.z) < 22 ? "z" : null;
    const down = s.keyDown && (s.keyDown === name || (s.keyDown === "ctrlz" && (name === "ctrl" || name === "z")));
    draw(name === "del" ? KEY.r : name ? KEY.y : KEY.n, T3(KB.x0 + (i + 0.5) * kw, down ? 0.0 : 0.05, 0.37), VPb, cam, L);
  }
  // coffee, mug
  if (s.spill > 0) draw(SPILL, mul(T3(X(S.mug.x - 60) - 0.4, 0, 0.55), [s.spill, 0, 0, 0, 0, 1, 0, 0, 0, 0, s.spill, 0, 0, 0, 0, 1]), VPb, cam, L);
  const m = s.mug;
  if (m.show) {
    const held = m.y < 1250;
    const base = held ? [X(m.x), (1290 - m.y) / 200, DZ(s.kek.y) + 0.05] : [X(m.x), 0, DZ(Math.max(m.y, 1290))];
    const h = 0.78;
    let M = T3(base[0], base[1] + (m.hop || 0) / -200, base[2]);
    if (m.tilt) { M = mul(M, T3(-0.33, 0, 0)); M = rotZ(M, m.tilt); M = mul(M, T3(0.33, 0, 0)); }
    M = mul(M, T3(0, h / 2, 0)); M = rotZ(M, -m.rot); M = mul(M, T3(0, -h / 2, 0));
    draw(MUG, M, VPb, cam, L);
  }
  // the characters
  const kp = feet(s.kek.x, s.kek.y, null);
  kekCard(s); shadow(kp, 0.9, cam, VPb, L);
  const KS = 1.5 / 2.0 / 180;                          // card px → world units (the rig draws Kek at ×2 into the card)
  cardDraw(kekC, [kp[0], kp[1] - 40 * KS, kp[2] + 0.02], facing(cam, kp), [640 * KS, 800 * KS], cam, VPb, L, 0.6);
  if (s.bug && !(m.rot > 2 && !m.tilt)) {
    const bp = feet(s.bug.x, s.bug.y);
    bugCard(s); if (bp[1] < 0.2) shadow(bp, 0.5, cam, VPb, L);
    cardDraw(bugC, [bp[0], bp[1] - 0.29, bp[2] + 0.06], facing(cam, bp), [1.28, 1.28], cam, VPb, L, 0.6);
  }
  for (const p of pixels(s.pix, 40)) {
    const wp = [X(p.x), (1300 - p.y) / 190, lerp(0.6, SC.z + 0.2, s.pix.dir > 0 ? s.pix.k : 1 - s.pix.k)];
    pixC.ctx.fillStyle = p.col; pixC.ctx.fillRect(0, 0, 16, 16); push(pixC);
    cardDraw(pixC, wp, facing(cam, wp), [0.11, 0.11], cam, VPb, L, 0);
  }
  out.drawImage(glc, 0, 0);
  // grade, alarm wash, vignette
  if (s.room.red > 0) { out.fillStyle = `rgba(255,30,50,${0.22 * s.room.red})`; out.fillRect(0, 0, W, H); }
  const v = out.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,20,0.45)"); out.fillStyle = v; out.fillRect(0, 0, W, H);
  // effects, drawn over the frame at their projected places
  overlayFx(s, VPb);
  titleCard(out, s, TITLE); subtitle(out, s, SUB); ctaCard(out, s, CTA);
  if (s.t < 0.12) { out.fillStyle = `rgba(255,255,255,${1 - s.t / 0.12})`; out.fillRect(0, 0, W, H); }
  if (s.fade < 1) { out.fillStyle = `rgba(0,0,0,${1 - s.fade})`; out.fillRect(0, 0, W, H); }
}
function overlayFx(s, VP) {
  const P = (x, y, lift = 0) => { const f = feet(x, y >= 1268 ? y : y); return project(VP, [f[0], f[1] + lift, f[2]]); };
  for (const f of s.fx) {
    if (f.kind === "stars") { const [x, y] = P(s.kek.x, s.kek.y, 1.95); for (let i = 0; i < 4; i++) { const q = s.t * 5 + (i / 4) * 6.283; glowStar(x + Math.cos(q) * 90, y + Math.sin(q) * 26, 22); } }
    if (f.kind === "zzz") { const [x, y] = project(VP, [X(730), SC.y1 + 0.5, SC.z]); ["z", "Z", "Z"].forEach((z, i) => { const k = (s.t * 0.6 + i / 3) % 1; out.globalAlpha = Math.sin(k * Math.PI); out.font = F('800 "Kanit"', 40 + i * 14); out.fillStyle = "#e6e1f0"; out.fillText(z, x + k * 60 + i * 12, y - k * 130); out.globalAlpha = 1; }); }
    if (f.kind === "speed") { const [x, y] = P(s.kek.x, s.kek.y, 0.9); out.strokeStyle = "rgba(255,255,255,0.6)"; out.lineCap = "round"; for (let i = 0; i < 6; i++) { out.lineWidth = 5; out.beginPath(); out.moveTo(x - f.dir * 80, y - 100 + i * 40); out.lineTo(x - f.dir * (230 + (i % 3) * 60), y - 100 + i * 40); out.stroke(); } }
    if (f.kind === "impact") { const [x, y] = P(f.x, S.FRONT, 0.3); ring(x, y, 40 + f.k * 220, 1 - f.k); }
    if (f.kind === "sparkle") { const [x, y] = P(640, S.FRONT, 0.4); for (let i = 0; i < 6; i++) { const q = (i / 6) * 6.283 + f.k * 2; glowStar(x + Math.cos(q) * 140 * f.k, y + Math.sin(q) * 90 * f.k, 20); } }
    if (f.kind === "hearts") { const [x, y] = P(600, S.FRONT, 2.1); for (let i = 0; i < 3; i++) { const k = (s.t * 0.5 + i / 3) % 1; heart(x + i * 50 - 50, y - k * 160, 22, Math.sin(k * Math.PI)); } }
  }
}
function glowStar(x, y, r) {
  out.save(); out.shadowColor = "#ffd166"; out.shadowBlur = 18; out.fillStyle = "#fff2b0"; out.beginPath();
  for (let k = 0; k < 10; k++) { const q = (k / 10) * 6.283 - 1.57, rr2 = k % 2 ? r * 0.45 : r; out.lineTo(x + Math.cos(q) * rr2, y + Math.sin(q) * rr2); }
  out.closePath(); out.fill(); out.restore();
}
function ring(x, y, r, a) { out.save(); out.globalAlpha = a; out.lineWidth = 10; out.strokeStyle = "#fff6c8"; out.beginPath(); out.arc(x, y, r, 0, 7); out.stroke(); out.restore(); }
function heart(x, y, r, a) {
  out.save(); out.globalAlpha = a; out.fillStyle = "#ff6f91"; out.beginPath(); out.moveTo(x, y + r * 0.9);
  out.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.6, y - r * 1.3, x, y - r * 0.4);
  out.bezierCurveTo(x + r * 0.6, y - r * 1.3, x + r * 1.6, y - r * 0.2, x, y + r * 0.9); out.fill(); out.restore();
}

const SUB = { font: '800 "Kanit"', size: 66, fill: "#ffffff", stroke: "#141030", strokeW: 14, y: 1640, maxW: 900, tag: true, pop: true,
  who: { K: "#ffffff", B: "#ffd0d6", N: "#fff1b8" }, tagInk: "#141030" };
SUB.who = { K: "#ffffff", B: "#ffd0d6", N: "#fff1b8" };
const TITLE = { font: '800 "Kanit"', big: 112, small: 54, fill: "#ffffff", fill2: "#ffd27a", stroke: "#141030", strokeW: 18, y: 330 };
const CTA = { font: '800 "Kanit"', size: 50, bg: "#ffffff", fg: "#141030", y: 300 };

await fonts(['800 60px "Kanit"', '500 30px "JetBrains Mono"', '700 30px "JetBrains Mono"']);
paintNote();
const T = await load();
boot(render, T);
