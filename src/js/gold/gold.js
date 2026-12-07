// =============================================================================
//  gold.js · JavaScript + WebGL2 — "ซื้อทอง 80,000 แล้วไม่ขาย… ตอนนี้เขาเป็นยังไง?"
//  A vertical short in the floating-diorama style, built on the viral-short
//  method: a 3-second hook, an open loop, one visible change per Moment
//  (Place · Things · People · Light · Camera · Words), the camera telling the
//  story, light marking the beats, and one signature visual — "ติดดอย" made
//  literal: a mountain of gold whose ridge is the price chart, and Kek stuck
//  on its 80,000 summit. Everyone in the comments is a Kek too.
//  window.__pk.render(t) draws one frame (capture.mjs records it).
// =============================================================================
import { drawKek, defaultPose, EXPR, ARMS } from "./rig.js";


const W = 1080, H = 1920, DUR = 111.5;
const screen = document.getElementById("screen");
const out = screen.getContext("2d");
const glc = document.createElement("canvas");
glc.width = W; glc.height = H;
const gl = glc.getContext("webgl2", { antialias: true, premultipliedAlpha: true, alpha: true });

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
// The signature visual: "ติดดอย" made literal. The island carries a mountain of
// gold whose ridge IS the gold-price chart; the 80,000 peak is the summit.
const PX = 4.0 / 4.3;
const CHART = [[-4.3, 60500], [-3.5, 63800], [-2.9, 62600], [-2.2, 67500], [-1.5, 72800], [-1.0, 71000], [-0.4, 76500],
  [0.4, 80000], [1.0, 74500], [1.5, 76000], [2.2, 69000], [2.9, 64000], [3.6, 60200], [4.3, 57000]].map(([x, p]) => [x * PX, p]);
const ZR = -0.8;                                           // the ridge runs along z = ZR
const hOf = (p) => ((p - 52000) / 28000) * 3.6;            // price → height
const wOf = (h) => 0.6 + h * 0.5;                          // mountain half-depth at that height
function priceAt(x) {
  if (x <= CHART[0][0]) return CHART[0][1];
  for (let i = 1; i < CHART.length; i++) if (x <= CHART[i][0]) {
    const [x0, p0] = CHART[i - 1], [x1, p1] = CHART[i]; return lerp(p0, p1, (x - x0) / (x1 - x0));
  }
  return CHART[CHART.length - 1][1];
}
const ridgeY = (x) => hOf(priceAt(x));
const standY = (x, dz) => { const h = ridgeY(x); return h * Math.max(0, 1 - dz / wOf(h)); };  // on the front slope
const PEAK_X = CHART[7][0], VALLEY_X = CHART[1][0], END_X = CHART[CHART.length - 1][0];

const R0 = 5.0, SEG = 48, isle = (q) => R0 * (1 + 0.06 * Math.sin(q * 3 + 1) + 0.04 * Math.sin(q * 7));
const ground = (x, z) => 0.05 * Math.sin(x * 1.3) * Math.cos(z * 1.1);
function triO(m, a, b, c, col, want, em = 0) {            // a triangle whose normal faces `want`
  const n = cross(sub(b, a), sub(c, a));
  if (dot(n, want) < 0) tri(m, a, c, b, col, em); else tri(m, a, b, c, col, em);
}
const world = Mesh();
{
  const ringN = 6;
  for (let k = 0; k < SEG; k++) {
    const q0 = (k / SEG) * Math.PI * 2, q1 = ((k + 1) / SEG) * Math.PI * 2;
    for (let j = 0; j < ringN; j++) {
      const p = (q, jj) => { const r = isle(q) * jj / ringN, x = Math.cos(q) * r, z = Math.sin(q) * r; return [x, ground(x, z), z]; };
      const g = jitter(hex("#5aa548"), 0.05);
      if (j === 0) tri(world, p(q0, 0), p(q1, 1), p(q0, 1), g);
      else quad(world, p(q0, j), p(q1, j), p(q1, j + 1), p(q0, j + 1), g);
    }
    const bands = [[0, -0.22, "#3f8a3a"], [-0.22, -0.75, "#9a6a3e"], [-0.75, -1.25, "#6e4a2c"]];
    for (const [y0, y1, c] of bands) {
      const s = (q, y) => { const r = isle(q) * (1 + y * 0.03); return [Math.cos(q) * r, y + (y === 0 ? ground(Math.cos(q) * r, Math.sin(q) * r) : 0), Math.sin(q) * r]; };
      quad(world, s(q0, y0), s(q0, y1), s(q1, y1), s(q1, y0), jitter(hex(c), 0.08));
    }
  }
  for (let i = 0; i < 60; i++) { const q = rnd() * Math.PI * 2, r = isle(q), y = -0.3 - rnd() * 0.9; blob(world, Math.cos(q) * r, y, Math.sin(q) * r, 0.05 + rnd() * 0.07, hex("#cdbb9c")); }

  // the gold ingot the island rests on
  const tx = 4.3, bx = 5.0, top = -1.25, bot = -3.3;
  const gold = hex("#e9b43c"), goldS = hex("#c98f22");
  const T = [[-tx, top, -tx], [tx, top, -tx], [tx, top, tx], [-tx, top, tx]];
  const B = [[-bx, bot, -bx], [bx, bot, -bx], [bx, bot, bx], [-bx, bot, bx]];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(world, T[i], B[i], B[j], T[j], i % 2 ? gold : goldS, 0.08); }
  quad(world, B[0], B[1], B[2], B[3], goldS);

  // the mountain: a ridge following the chart, slopes falling to the grass
  const goldC = ["#f2c14e", "#eab443", "#efbb48", "#e4ac3a", "#f5c757"];
  const xs = [];
  for (let i = 0; i < CHART.length - 1; i++) for (let s = 0; s < 3; s++) xs.push(lerp(CHART[i][0], CHART[i + 1][0], s / 3));
  xs.push(END_X);
  const prof = (x, side, f) => {                 // a point on a slope: f = 0 ridge … 1 foot
    const h = ridgeY(x), w = wOf(h), wob = f > 0 && f < 1 ? Math.sin(x * 7.1 + side * 3 + f * 5) * 0.12 : 0;
    return [x, h * (1 - f) + wob * 0.5, ZR + side * w * f + wob * side];
  };
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1];
    for (const side of [1, -1]) {
      const F = [0, 0.35, 0.7, 1];
      for (let j = 0; j < F.length - 1; j++) {
        const p00 = prof(a, side, F[j]), p10 = prof(b, side, F[j]), p01 = prof(a, side, F[j + 1]), p11 = prof(b, side, F[j + 1]);
        const want = [0, 0.6, side];
        triO(world, p00, p10, p11, jitter(hex(goldC[(i * 3 + j) % 5]), 0.025), want, 0.04);
        triO(world, p00, p11, p01, jitter(hex(goldC[(i * 3 + j + 2) % 5]), 0.025), want, 0.04);
      }
    }
  }
  for (const [x, dir] of [[CHART[0][0], -1], [END_X, 1]]) {       // end caps
    const h = ridgeY(x), w = wOf(h);
    triO(world, [x, h, ZR], [x, 0, ZR + w], [x, 0, ZR - w], hex("#c98a24"), [dir, 0, 0]);
  }
  // the chart line itself, glowing along the ridge: green rising, red falling
  for (let i = 0; i < CHART.length - 1; i++) {
    const [x0, p0] = CHART[i], [x1, p1] = CHART[i + 1];
    cylinder(world, [x0, hOf(p0) + 0.04, ZR], [x1, hOf(p1) + 0.04, ZR], 0.07, 0.07, hex(p1 >= p0 ? "#2fe07a" : "#ff4058"), 6);
  }
  for (const [x, p] of CHART) blob(world, x, hOf(p) + 0.04, ZR, 0.09, hex("#fff6d0"), 1, 0.6);

  // the gold shop at the foot (left), awning in red and gold
  const sx = -3.15, sz = 2.55, sw = 0.85, sd = 0.6, sh = 1.15;
  const wall = hex("#f6ead2"), wallS = hex("#e2d2b4");
  const c = (x, y, z) => [sx + x, y, sz + z];
  quad(world, c(-sw, 0, sd), c(sw, 0, sd), c(sw, sh, sd), c(-sw, sh, sd), wall);
  quad(world, c(sw, 0, sd), c(sw, 0, -sd), c(sw, sh, -sd), c(sw, sh, sd), wallS);
  quad(world, c(-sw, 0, -sd), c(-sw, 0, sd), c(-sw, sh, sd), c(-sw, sh, -sd), wallS);
  quad(world, c(-sw, 0, -sd), c(sw, 0, -sd), c(sw, sh, -sd), c(-sw, sh, -sd), wallS);
  quad(world, c(-sw - 0.08, sh, sd + 0.08), c(sw + 0.08, sh, sd + 0.08), c(sw + 0.08, sh, -sd - 0.08), c(-sw - 0.08, sh, -sd - 0.08), hex("#b8322c"));
  for (let i = 0; i < 6; i++) {                                    // striped awning
    const x0 = -sw - 0.1 + i * (2 * sw + 0.2) / 6, x1 = x0 + (2 * sw + 0.2) / 6;
    quad(world, c(x0, 0.86, sd + 0.42), c(x1, 0.86, sd + 0.42), c(x1, 1.02, sd + 0.02), c(x0, 1.02, sd + 0.02), hex(i % 2 ? "#f2c14e" : "#c8342d"));
  }
  quad(world, c(-0.24, 0, sd + 0.01), c(0.24, 0, sd + 0.01), c(0.24, 0.66, sd + 0.01), c(-0.24, 0.66, sd + 0.01), hex("#5b3a22"));
  quad(world, c(0.36, 0.28, sd + 0.01), c(0.72, 0.28, sd + 0.01), c(0.72, 0.62, sd + 0.01), c(0.36, 0.62, sd + 0.01), hex("#ffe9a0"), 0.5);
  quad(world, c(-0.72, 0.28, sd + 0.01), c(-0.36, 0.28, sd + 0.01), c(-0.36, 0.62, sd + 0.01), c(-0.72, 0.62, sd + 0.01), hex("#ffe9a0"), 0.5);

  // the summit flag pole
  cylinder(world, [PEAK_X - 0.42, ridgeY(PEAK_X - 0.42) - 0.1, ZR + 0.05], [PEAK_X - 0.42, ridgeY(PEAK_X - 0.42) + 2.0, ZR + 0.05], 0.03, 0.025, hex("#6b4329"), 6);

  // a few rocks and flowers where nobody stands
  for (const [x, z, r] of [[3.4, 2.2, 0.34], [-1.0, 4.1, 0.22], [2.6, -3.2, 0.4], [-3.9, -1.9, 0.3]]) blob(world, x, 0.1, z, r, hex("#8e93a0"), 0.6);
  const fc = ["#ff6fa8", "#ffd84d", "#ffffff", "#b98cff", "#ff9f43"];
  for (let i = 0; i < 160; i++) {
    const q = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * isle(q) * 0.95, x = Math.cos(q) * r, z = Math.sin(q) * r;
    if (Math.abs(z - ZR) < wOf(ridgeY(x)) + 0.2 && Math.abs(x) < 4.2) continue;    // the mountain
    if (z > 1.7 && z < 4.0 && x > -4.2 && x < 3.0) continue;                         // the shop and queue
    blob(world, x, ground(x, z) + 0.07, z, 0.045 + rnd() * 0.03, hex(fc[i % fc.length]), 1, 0.15);
  }
}
const WORLD = upload(world);
const markM = Mesh(); blob(markM, 0, 0, 0, 0.17, hex("#fff1a8"), 1, 1.0);
const MARK = upload(markM);
const cloudM = Mesh();
for (let i = 0; i < 16; i++) {
  const a = rnd() * Math.PI * 2, r = 7 + rnd() * 5;
  if (Math.sin(a) > 0.2) { for (let j = 0; j < 4; j++) rnd(), rnd(), rnd(); continue; }
  for (let j = 0; j < 4; j++) blob(cloudM, Math.cos(a) * r + (rnd() - 0.5) * 2, -5.0 - rnd() * 2.5 + j * 0.2, Math.sin(a) * r + (rnd() - 0.5) * 2, 0.8 + rnd() * 0.9, [0.97, 0.97, 1], 0.55);
}
const CLOUDS = upload(cloudM);

// ------------------------------------------------------- cards (2D layer) --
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
const kekC = Card(512, 640), shadowC = Card(128, 128), flagC = Card(256, 128), shopC = Card(512, 160);
const crowdC = Array.from({ length: 10 }, () => Card(256, 320));
const signC = [Card(512, 180), Card(512, 180)];
{ const g = shadowC.ctx.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(20,30,40,0.5)"); g.addColorStop(1, "rgba(20,30,40,0)");
  shadowC.ctx.fillStyle = g; shadowC.ctx.fillRect(0, 0, 128, 128); push(shadowC); }
function paintStatic() {
  const f = flagC.ctx; f.fillStyle = "#e23b3b"; f.beginPath(); f.moveTo(0, 0); f.lineTo(256, 10); f.lineTo(240, 64); f.lineTo(256, 118); f.lineTo(0, 128); f.fill();
  f.fillStyle = "#fff"; f.font = '800 64px "Kanit", sans-serif'; f.textAlign = "center"; f.fillText("80,000", 118, 86); push(flagC);
  const s = shopC.ctx; s.fillStyle = "#b8322c"; roundRect(s, 6, 6, 500, 148, 26); s.fill();
  s.lineWidth = 8; s.strokeStyle = "#f2c14e"; s.stroke();
  s.fillStyle = "#ffd65a"; s.font = '800 96px "Kanit", sans-serif'; s.textAlign = "center"; s.fillText("ร้านทอง", 256, 112); push(shopC);
  const labels = [["ถือต่อ", "#1f9d55"], ["รอ 80,000 แล้วขาย", "#e07a12"]];
  labels.forEach(([txt, col], i) => {
    const k = signC[i].ctx; k.clearRect(0, 0, 512, 180);
    k.fillStyle = col; roundRect(k, 8, 18, 496, 140, 40); k.fill(); k.lineWidth = 8; k.strokeStyle = "#111"; k.stroke();
    k.fillStyle = "#fff"; k.font = '800 76px "Kanit", sans-serif'; k.textAlign = "center";
    const fit = Math.min(1, 440 / k.measureText(txt).width); k.save(); k.translate(256, 116); k.scale(fit, fit); k.fillText(txt, 0, 0); k.restore();
    push(signC[i]);
  });
}
function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

// ----------------------------------------------------------- the Moments --
// [start, layer, what changes]  — one layer per Moment
const MOMENTS = [
  [0.0, "Things", "hook: the price ball rolls off the 80,000 summit, Kek stays on top"],
  [3.2, "Camera", "pull back: the mountain IS the chart — he is literally stuck on the peak"],
  [8.6, "Words", "open loop: one sentence stopped the whole comment section"],
  [17.0, "Light", "flashback in sepia: 63,800, the shop is empty"],
  [22.6, "People", "80,000: the queue pops in, Kek among them"],
  [28.2, "Camera", "high angle: the minority-gets-rich rule on the chart"],
  [38.8, "People", "back to today: everyone from the queue now stands on the peak, commenting"],
  [51.4, "Things", "two signs split the crowd: hold / sell at 80,000"],
  [61.8, "Camera", "orbit: the loop of the stuck — sell, it flies, buy back"],
  [70.2, "Light", "blackout and a spotlight: the comment that silenced the post"],
  [80.6, "People", "the crowd laughs with him: everyone has been that person"],
  [90.0, "Light", "sunrise; he stays on the summit, alone and calm"],
  [102.0, "Words", "the question back to you"],
];
const WORDS = [                                           // [from, to, text, colour, y]
  [0.15, 1.7, "ซื้อทอง 80,000", "y"], [1.7, 3.3, "แล้วไม่ขาย…\nตอนนี้เขาเป็นยังไง?", "w"],
  [3.5, 6.0, "วันนี้ทองเหลือ 57,000", "r"], [6.0, 8.6, "ขาดทุนบาทละ 2 หมื่นกว่า", "r"],
  [8.8, 11.6, "แต่เขาพูดประโยคเดียว", "w"], [11.6, 14.4, "ที่ทำให้ทั้งคอมเมนต์\nต้องหยุดอ่าน", "y"],
  [14.4, 16.8, "ดูให้จบ แล้วจะรู้ว่า\nทำไมเขายังไม่ขาย", "w"],
  [17.3, 19.8, "ย้อนกลับไป… ทอง 63,800", "w"], [19.8, 22.4, "ร้านทองเงียบกริบ", "w"],
  [22.8, 25.4, "ทองแตะ 80,000", "g"], [25.4, 28.0, "ร้านแน่นจนแทบแตก!", "y"],
  [28.4, 31.0, "กฎคนส่วนน้อยรวย", "y"], [31.0, 33.6, "ตอนถูก… คนกลัว", "w"], [33.6, 36.2, "ตอนแพง… คนมั่นใจ", "w"],
  [36.2, 38.6, "แล้วคนซื้อ 80,000\nตอนนี้อยู่ไหน?", "y"],
  [38.9, 41.0, "เปิดคอมเมนต์ดู…", "w"], [46.6, 49.4, "ขำ… แต่ไม่ได้ตลก", "w"],
  [51.6, 54.2, "คอมเมนต์แตกเป็น 2 ฝ่าย", "y"],
  [62.0, 64.8, "วงจรคนติดดอย", "r"], [66.8, 69.8, "ไม่ได้ติดแค่ราคา\nแต่ติดใจตัวเอง", "y"],
  [70.4, 72.8, "แล้วก็มีคอมเมนต์หนึ่ง\nที่ทำให้ทั้งโพสต์เงียบ", "w"], [78.4, 80.4, "ประโยคนี้แหละ", "y"],
  [80.8, 84.0, "ไม่มีใครด่า…\nเพราะทุกคนเคยเป็นคนคนนั้น", "w"],
  [86.6, 89.8, "ทองถูก ไม่มีเงิน\nทองแพง เงินเต็มมือ", "y"],
  [90.4, 93.0, "เขาไม่ได้โง่", "w"], [93.0, 96.0, "แค่ซื้อตอนที่ทุกคน\nบอกว่าจะไปแสน", "w"],
  [96.0, 99.4, "ขายตอนเจ็บที่สุด\nอาจคือยอมแพ้ตอนใกล้จบ", "y"], [99.4, 101.8, "…หรืออาจเจ็บกว่านี้\nใครจะรู้", "w"],
];
// comment bubbles: [from, to, text, slot, who (-1 none, "kek", crowd index), tone, typewriter]
const BUBBLES = [
  [41.0, 44.6, "80000 นิ่งเลย", 0, 2, "n"],
  [42.6, 46.2, "โดนเหมือนกันค่ะ 81,500\nติดดอยตั้งแต่มกราแล้วจ้า", 1, 4, "n"],
  [44.6, 48.2, "ถือ 2 บาทแน่นๆ ตั้งแต่ 80000+\nยังด่าตัวเองไม่หยุดเลย", 0, 1, "n"],
  [46.2, 49.8, "80,000 ก็ซื้อมาแล้ว 555", 1, 5, "n"],
  [48.2, 51.4, "ซื้อ 73,000 แปดหมื่นไม่ขาย\nเศร้าอยู่ค่ะ ไม่รู้จะเอายังไงต่อ", 0, 6, "n"],
  [52.2, 55.6, "ยังไม่ขาย = ยังไม่ขาดทุนครับ", 0, 0, "g"],
  [53.8, 57.0, "ดอยจนชินแล้วค่ะ\nอยู่บนดอยไปด้วยกัน", 1, 3, "g"],
  [55.6, 59.0, "ถ้าขึ้นถึง 80,000 อีกครั้ง\nจะเทขายให้หมด!", 0, 5, "o"],
  [57.0, 59.8, "+1 ไปด้วย", 1, 7, "o"],
  [59.0, 61.8, "70,000 ก็ปล่อยแล้ว\nกลัวความโลภจะมาอีก", 0, 4, "n"],
  [72.8, 80.4, "ซื้อ 81,000 ตอนนี้เหลือ 64,000\nเงินหายไปเกือบ 2 ล้าน รู้สึกยังไง?", 0, -1, "n"],
  [75.0, 80.4, "ยอดดอยเลยครับ\nการลงทุนคือความเสี่ยง\nเงินหายไปเกือบ 2 ล้านเอง", 1, "kek", "k", true],
  [84.2, 89.8, "อยากไปซื้อค่ะ แต่หมดกระสุน", 0, 2, "n"],
];

// the gold price on the ticker, per second of the story
function price(t) {
  if (t < 0.6) return 80000;
  if (t < 2.2) { const u = ease((t - 0.6) / 1.6); return 80000 - 23000 * u + Math.sin(u * 18) * 600 * (1 - u); }
  if (t < 17.0) return 57000;
  if (t < 17.8) return lerp(57000, 63800, ease((t - 17.0) / 0.8));
  if (t < 22.6) return 63800;
  if (t < 24.8) return lerp(63800, 80000, ease((t - 22.6) / 2.2));
  if (t < 38.6) return 80000;
  if (t < 39.4) return lerp(80000, 57000, ease((t - 38.6) / 0.8));
  return 57000;
}
const flashback = (t) => t >= 17.0 && t < 38.6;
function markerX(t) {                       // where the price ball sits on the ridge
  const p = price(t);
  if (flashback(t)) return lerp(VALLEY_X, PEAK_X, clamp((p - 63800) / 16200));
  return lerp(PEAK_X, END_X, clamp((80000 - p) / 23000));
}

// ---------------------------------------------------------------- camera --
const KEKP = [PEAK_X, standY(PEAK_X, 0.15), ZR + 0.15];
const SHOT = {
  hook:  () => [[1.1, 4.7, 3.4], [0.35, 4.15, ZR], 42],
  wide:  () => [[-2.5, 7.5, 21.0], [0.2, 1.6, 0], 40],
  wide2: (t) => { const u = ease((t - 8.6) / 8.4); return [mix3([2.6, 6.8, 20.0], [1.0, 5.4, 9.0], u), mix3([0.2, 2.0, 0], [0.4, 3.3, -0.6], u), 38]; },   // a slow push in on the summit
  shop:  () => [[-2.3, 1.8, 8.6], [-2.9, 1.05, 2.4], 48],
  queue: () => [[0.2, 2.6, 14.0], [0.0, 0.9, 2.8], 42],
  rule:  (t) => [[4.5 - (t - 28.2) * 0.12, 11.5, 15.0], [0.0, 1.5, 0.2], 44],
  peak:  () => [[0.7, 5.0, 8.4], [0.4, 3.1, -0.4], 46],
  camps: () => [[0.4, 5.3, 9.8], [0.4, 3.0, -0.5], 48],
  orbit: (t) => { const a = (t - 61.8) * 0.33 + 0.25; return [[Math.sin(a) * 17, 8.5, Math.cos(a) * 17], [0.2, 2.0, -0.5], 40]; },
  spot:  () => [[0.95, 5.0, 3.6], [0.35, 4.85, ZR], 44],                  // Kek low in frame, under the comments
  dawn:  (t) => [[-1.0, 3.4, 15.5 - (t - 90) * 0.12], [0.4, 3.0, -0.8], 40],
  cta:   (t) => [[0.2, 6.0 + (t - 102) * 0.05, 19.0], [0.4, 2.4, -0.5], 42],
};
const SEQ = [[0, "hook"], [3.2, "wide", 1.6], [8.6, "wide2", 2.0], [17.0, "shop", 1.6], [22.6, "queue", 1.2], [28.2, "rule", 1.8],
  [38.8, "peak", 1.6], [51.4, "camps", 1.2], [61.8, "orbit", 1.4], [70.2, "spot", 1.4], [80.6, "peak", 1.4], [90.0, "dawn", 2.5], [102.0, "cta", 3.0]];
function camera(t) {
  let i = 0; while (i + 1 < SEQ.length && t >= SEQ[i + 1][0]) i++;
  const cur = SHOT[SEQ[i][1]](t), prev = i ? SHOT[SEQ[i - 1][1]](t) : cur;
  const k = i ? ease((t - SEQ[i][0]) / SEQ[i][2]) : 1;
  const eye = mix3(prev[0], cur[0], k);
  if (prev[0][1] > cur[0][1]) eye[1] = lerp(prev[0][1], cur[0][1], k * k * k);   // come down last
  else eye[1] = lerp(prev[0][1], cur[0][1], 1 - (1 - k) ** 3);                     // rise first
  return { eye, target: mix3(prev[1], cur[1], k), fov: lerp(prev[2], cur[2], k) };
}

// ----------------------------------------------------------------- light --
const LIGHTS = {
  day:   { sunCol: [1.08, 0.98, 0.86], sky: [0.62, 0.68, 0.82], gnd: [0.38, 0.33, 0.3], fog: [0.95, 0.85, 0.82], g: [[82, 160, 238], [255, 206, 170], [255, 236, 214]], sepia: 0, dark: 0 },
  sepia: { sunCol: [1.1, 0.92, 0.7], sky: [0.7, 0.62, 0.5], gnd: [0.4, 0.32, 0.24], fog: [0.9, 0.78, 0.6], g: [[190, 156, 110], [236, 206, 160], [246, 230, 200]], sepia: 1, dark: 0 },
  spot:  { sunCol: [0.14, 0.14, 0.24], sky: [0.12, 0.12, 0.2], gnd: [0.05, 0.05, 0.09], fog: [0.05, 0.05, 0.1], g: [[6, 6, 16], [14, 12, 28], [22, 18, 38]], sepia: 0, dark: 1 },
  dusk:  { sunCol: [1.0, 0.62, 0.52], sky: [0.46, 0.42, 0.62], gnd: [0.26, 0.2, 0.25], fog: [0.62, 0.46, 0.56], g: [[58, 60, 140], [232, 132, 120], [255, 192, 150]], sepia: 0, dark: 0 },
  dawn:  { sunCol: [1.15, 0.86, 0.62], sky: [0.66, 0.6, 0.75], gnd: [0.4, 0.3, 0.3], fog: [1.0, 0.82, 0.72], g: [[118, 150, 232], [255, 182, 140], [255, 226, 180]], sepia: 0, dark: 0 },
};
const LSEQ = [[0, "day"], [17.0, "sepia", 0.8], [38.6, "day", 0.8], [70.2, "spot", 0.9], [80.6, "dusk", 1.4], [90.0, "dawn", 2.5]];
function lightAt(t) {
  let i = 0; while (i + 1 < LSEQ.length && t >= LSEQ[i + 1][0]) i++;
  const cur = LIGHTS[LSEQ[i][1]], prev = i ? LIGHTS[LSEQ[i - 1][1]] : cur, k = i ? ease((t - LSEQ[i][0]) / LSEQ[i][2]) : 1;
  const m = (key) => mix3(prev[key], cur[key], k);
  return { sun: norm([-0.5, 0.75, 0.55]), sunCol: m("sunCol"), sky: m("sky"), gnd: m("gnd"), fog: m("fog"),
    g: [0, 1, 2].map((j) => mix3(prev.g[j], cur.g[j], k)), sepia: lerp(prev.sepia, cur.sepia, k), dark: lerp(prev.dark, cur.dark, k), dawn: LSEQ[i][1] === "dawn" ? k : 0 };
}

// ---------------------------------------------------------------- people --
const TINTS = ["#ffd6a5", "#bde0fe", "#ffc8dd", "#caffbf", "#e0c3fc", "#fdffb6", "#a0c4ff", "#ffadad", "#9bf6ff", "#ffc6ff"];
const QUEUE = Array.from({ length: 10 }, (_, i) => [-2.25 + i * 0.52, 0, 3.35 + Math.sin(i * 1.7) * 0.12]);
const KEK_IN_QUEUE = 5;
const RIDGE_X = [-1.75, -1.25, -0.75, -0.25, 1.0, 1.45, 1.9, 2.35];
const RIDGE = RIDGE_X.map((x, i) => [x, standY(x, 0.35 + (i % 2) * 0.12), ZR + 0.35 + (i % 2) * 0.12]);
function crowdExpr(i, t) {
  if (flashback(t)) return i % 3 ? "happy" : "smug";
  if (t < 51.4) return ["sad", "closed", "neutral", "soft", "shock", "happy", "sad", "soft"][i];
  if (t < 61.8) return i < 4 ? "smug" : ["angry", "think", "angry", "curious"][i - 4];
  if (t < 70.2) return "dizzy";
  if (t < 80.6) return "soft";
  return i % 2 ? "happy" : "wink";
}
function pose(expr, cw, ch, s, t, i) {
  const p = Object.assign(defaultPose(), EXPR.smug, EXPR[expr] || {});
  [p.armL, p.armR] = ARMS.hips();
  p.x = cw / 2; p.y = ch - 20 * s / 2.45; p.scale = s; p.shadow = 0;
  p.bob = Math.sin(t * 2.4 + i) * 1.2;
  if (expr !== "wink" && expr !== "happy" && Math.abs(((t + i * 0.7) % 3.4) - 0.08) < 0.08) { p.eyeL = { ...p.eyeL, open: 0 }; p.eyeR = { ...p.eyeR, open: 0 }; }
  return p;
}
function kekPose(t) {
  let e = "smug";
  if (t < 0.6) e = "smug"; else if (t < 3.2) e = "shock"; else if (t < 8.6) e = "sad"; else if (t < 17) e = "think";
  else if (t < 38.6) e = "happy"; else if (t < 51.4) e = "soft"; else if (t < 61.8) e = "curious"; else if (t < 70.2) e = "dizzy";
  else if (t < 80.6) e = "gentle"; else if (t < 90) e = "happy"; else if (t < 102) e = "soft"; else e = "wink";
  const p = pose(e, 512, 640, 2.45, t, 0);
  if (t >= 0.6 && t < 3.2) { p.sweat = 1; [p.armL, p.armR] = ARMS.up(); }
  if (t >= 3.2 && t < 8.6) { p.tear = (t - 3.2) * 0.6; [p.armL, p.armR] = ARMS.down(); }
  if (t >= 51.4 && t < 61.8) p.lookX = Math.sin((t - 51.4) * 1.6) > 0 ? 0.9 : -0.9;
  if (t >= 62) p.spiralPhase = t * 6;
  if (t >= 76.2 && t < 80.6) [p.armL, p.armR] = ARMS.shrug();
  if (t >= 80.6 && t < 90) { p.tear = 0.5 + (t % 1) * 0.5; p.hop = -Math.abs(Math.sin(t * 7)) * 6; }
  if (t >= 90 && t < 102) [p.armL, p.armR] = ARMS.down();
  if (t >= 104.6) [p.armL, p.armR] = ARMS.shrug();
  return p;
}
const kekOnPeak = (t) => !flashback(t);

// --------------------------------------------------------------- drawing --
function billboard(cd, pos, size, cam, VP, L, lit, alpha = 1) {
  const f = norm(sub(cam.eye, pos)), right = norm(cross([0, 1, 0], f));
  gl.useProgram(card.p); setLight(card.u, cam, L);
  gl.uniformMatrix4fv(card.u.uVP, false, VP);
  gl.uniform3fv(card.u.uPos, pos); gl.uniform3fv(card.u.uRight, right); gl.uniform2fv(card.u.uSize, size);
  gl.uniform1f(card.u.uLit, lit); gl.uniform1f(card.u.uAdd, 0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cd.tex); gl.uniform1i(card.u.uTex, 0);
  gl.bindVertexArray(qv); gl.drawArrays(gl.TRIANGLES, 0, 6);
}
function decal(cd, pos, right, size, cam, VP, L, lit = 0) {
  gl.useProgram(card.p); setLight(card.u, cam, L);
  gl.uniformMatrix4fv(card.u.uVP, false, VP); gl.uniform3fv(card.u.uPos, pos); gl.uniform3fv(card.u.uRight, right);
  gl.uniform2fv(card.u.uSize, size); gl.uniform1f(card.u.uLit, lit); gl.uniform1f(card.u.uAdd, 0);
  gl.bindTexture(gl.TEXTURE_2D, cd.tex); gl.bindVertexArray(qv); gl.drawArrays(gl.TRIANGLES, 0, 6);
}
function shadow(pos, s, cam, VP, L) {
  gl.useProgram(card.p); setLight(card.u, cam, L);
  const f = norm(sub(cam.eye, pos));
  gl.uniformMatrix4fv(card.u.uVP, false, VP);
  gl.uniform3fv(card.u.uPos, [pos[0], pos[1] + 0.02, pos[2] - s * 0.18]); gl.uniform3fv(card.u.uRight, norm(cross([0, 1, 0], f)));
  gl.uniform2fv(card.u.uSize, [s, s * 0.35]); gl.uniform1f(card.u.uLit, 0); gl.uniform1f(card.u.uAdd, 0);
  gl.bindTexture(gl.TEXTURE_2D, shadowC.tex); gl.depthMask(false); gl.bindVertexArray(qv); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.depthMask(true);
}
let glowPos = [0, -50, 0], glowCol = [0, 0, 0];
function setLight(u, cam, L) {
  gl.uniform3fv(u.uSun, L.sun); gl.uniform3fv(u.uSunCol, L.sunCol); gl.uniform3fv(u.uSky, L.sky); gl.uniform3fv(u.uGround, L.gnd);
  gl.uniform3fv(u.uGlowPos, glowPos); gl.uniform3fv(u.uGlowCol, glowCol); gl.uniform3fv(u.uFog, L.fog); gl.uniform3fv(u.uEye, cam.eye);
  gl.uniform1f(u.uFogK, 0.02);
}
function draw(m, M, VP, cam, L) {
  gl.useProgram(mesh.p); setLight(mesh.u, cam, L);
  gl.uniformMatrix4fv(mesh.u.uVP, false, VP); gl.uniformMatrix4fv(mesh.u.uM, false, M);
  gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n);
}
function project(VP, p) {                    // world → screen pixels
  const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12], y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13];
  const w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
  return [(x / w * 0.5 + 0.5) * W, (1 - (y / w * 0.5 + 0.5)) * H, w];
}

// people: who is where, and when
function crowdState(t) {
  const list = [];
  if (t >= 22.6 && t < 38.6) {                      // the queue, popping in from the shop door
    QUEUE.forEach((q, i) => {
      const k = back((t - 22.7 - i * 0.12) / 0.4) * (1 - clamp((t - 38.3) / 0.3));
      if (k > 0.01) list.push({ i, pos: q, k, kek: i === KEK_IN_QUEUE, expr: i === KEK_IN_QUEUE ? "happy" : crowdExpr(i, t) });
    });
  }
  if (t >= 38.8 && t < 90.4) {                       // the same people, now on the peak
    RIDGE.forEach((r, i) => {
      const k = back((t - 38.9 - i * 0.1) / 0.4) * (1 - clamp((t - 90.0) / 0.35))
        * (t < 70.2 ? 1 : t < 80.6 ? 1 - clamp((t - 70.2) / 0.3) : back((t - 80.6 - i * 0.06) / 0.4));   // off stage for the spotlight
      if (k > 0.01) list.push({ i, pos: r, k, expr: crowdExpr(i, t) });
    });
  }
  return list;
}

function sky(t, L) {
  const g = out.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgb(${L.g[0].map(Math.round).join(",")})`); g.addColorStop(0.55, `rgb(${L.g[1].map(Math.round).join(",")})`); g.addColorStop(1, `rgb(${L.g[2].map(Math.round).join(",")})`);
  out.fillStyle = g; out.fillRect(0, 0, W, H);
  if (L.dawn > 0) {                                  // the sun comes up behind the mountain
    const y = lerp(H * 0.5, H * 0.34, ease((t - 90) / 10)), r = 150;
    const s = out.createRadialGradient(W * 0.56, y, r * 0.6, W * 0.56, y, r * 3);
    s.addColorStop(0, `rgba(255,236,170,${0.95 * L.dawn})`); s.addColorStop(0.3, `rgba(255,190,120,${0.35 * L.dawn})`); s.addColorStop(1, "rgba(255,180,120,0)");
    out.fillStyle = s; out.fillRect(0, 0, W, H);
    out.fillStyle = `rgba(255,244,200,${L.dawn})`; out.beginPath(); out.arc(W * 0.56, y, r * 0.62, 0, Math.PI * 2); out.fill();
  }
}

// ----------------------------------------------------------- 2D overlays --
const FONT_W = '800 104px "Kanit", sans-serif';
const COLS = { w: "#ffffff", y: "#ffe14d", r: "#ff5a6a", g: "#5dff9c" };
function words(t) {
  for (const [a, b, s, c, y = 0.835] of WORDS) {
    if (t < a || t > b) continue;
    const k = back((t - a) / 0.25), f = 1 - clamp((t - (b - 0.18)) / 0.18);
    const lines = s.split("\n");
    out.save(); out.translate(W / 2, H * y - (lines.length - 1) * 58); out.scale(k, k); out.globalAlpha = f;
    out.font = FONT_W; out.textAlign = "center"; out.lineJoin = "round";
    const fit = Math.min(1, ...lines.map((l) => 960 / out.measureText(l).width)); out.scale(fit, fit);
    lines.forEach((l, j) => {
      out.lineWidth = 22; out.strokeStyle = "#111"; out.strokeText(l, 0, j * 120);
      out.fillStyle = COLS[c]; out.fillText(l, 0, j * 120);
    });
    out.restore();
  }
}
function ticker(t) {
  const vis = Math.min(clamp(t / 0.2), 1 - clamp((t - 70.2) / 0.4) + clamp((t - 80.6) / 0.6) - clamp((t - 101.6) / 0.4) * 2);
  if (vis <= 0.01) return;
  const p = Math.round(price(t) / 100) * 100, past = flashback(t);
  const up = past && t > 22.6, down = !past && p < 80000;
  const col = down ? "#ff4a5c" : up ? "#38e07a" : "#ffe14d";
  out.save(); out.globalAlpha = clamp(vis);
  out.fillStyle = "rgba(12,16,30,0.78)"; roundRect(out, W / 2 - 330, 46, 660, 200, 40); out.fill();
  out.lineWidth = 5; out.strokeStyle = past ? "#d9b67a" : "#f2c14e"; out.stroke();
  out.font = '700 40px "Mali", sans-serif'; out.fillStyle = "#e9e3d0"; out.textAlign = "center";
  out.fillText(past ? "ย้อนกลับไป · ราคาทองบาทละ" : "วันนี้ · ราคาทองบาทละ", W / 2, 100);
  const shake = t > 0.6 && t < 2.2 ? Math.sin(t * 70) * 6 : 0;
  out.font = '800 124px "Kanit", sans-serif'; out.fillStyle = col; out.lineWidth = 10; out.strokeStyle = "#111";
  const txt = p.toLocaleString("en-US");
  out.strokeText(txt, W / 2 + 30 + shake, 222); out.fillText(txt, W / 2 + 30 + shake, 222);
  out.beginPath();                                         // ▲ / ▼ drawn, not typed
  const ax = W / 2 - 230, ay = 180;
  if (down) { out.moveTo(ax - 30, ay - 26); out.lineTo(ax + 30, ay - 26); out.lineTo(ax, ay + 26); }
  else { out.moveTo(ax - 30, ay + 26); out.lineTo(ax + 30, ay + 26); out.lineTo(ax, ay - 26); }
  out.closePath(); out.fillStyle = col; out.fill();
  out.restore();
}
function pill(text, x, y, bg, fg = "#fff", size = 54, a = 1, keep = true) {
  out.save(); out.globalAlpha = a;
  out.font = `800 ${size}px "Kanit", sans-serif`; const w = out.measureText(text).width + size * 0.9, h = size * 1.45;
  if (keep) x = clamp(x, w / 2 + 24, W - w / 2 - 24);
  out.fillStyle = bg; roundRect(out, x - w / 2, y - h / 2, w, h, h / 2); out.fill();
  out.lineWidth = 5; out.strokeStyle = "#111"; out.stroke();
  out.fillStyle = fg; out.textAlign = "center"; out.fillText(text, x, y + size * 0.36);
  out.restore();
}
const TONE = { n: ["#ffffff", "#1b1b22"], g: ["#e3ffe9", "#0f5a2c"], o: ["#fff1df", "#7a3d00"], k: ["#fff8d6", "#3a2a00"] };
function bubble(t, [a, b, text, slot, who, tone, typing], VP, anchors) {
  if (t < a || t > b) return;
  const k = back((t - a) / 0.3), f = 1 - clamp((t - (b - 0.25)) / 0.25);
  let lines = text.split("\n");
  if (typing) {                                           // typed out, character by character
    const n = Math.floor((t - a - 0.3) * 16); let left = Math.max(0, n);
    lines = lines.map((l) => { const s = l.slice(0, left); left = Math.max(0, left - l.length); return s; });
  }
  const size = 50, lh = 66;
  out.save(); out.font = `700 ${size}px "Mali", sans-serif`;
  const full = text.split("\n");
  const tw = Math.min(820, Math.max(...full.map((l) => out.measureText(l).width)));
  const fit = Math.min(1, 820 / Math.max(...full.map((l) => out.measureText(l).width)));
  const bw = tw + 150, bh = 70 + full.length * lh * fit + 60;   // room for the "like · reply" line
  const left = slot === 0, bx = left ? 40 : W - 40 - bw, by = slot === 0 ? 280 : 590;
  const [bg, fg] = TONE[tone];
  // tail towards the speaker
  const anc = who === "kek" ? anchors.kek : typeof who === "number" && who >= 0 ? anchors.crowd[who] : null;
  out.globalAlpha = f;
  out.translate(bx + bw / 2, by + bh / 2); out.scale(k, k); out.translate(-(bx + bw / 2), -(by + bh / 2));
  if (anc) {
    const tx = clamp(anc[0], bx + 60, bx + bw - 60);
    out.fillStyle = bg; out.strokeStyle = "#111"; out.lineWidth = 6;
    out.beginPath(); out.moveTo(tx - 26, by + bh - 4); out.lineTo(anc[0], Math.min(anc[1] - 40, by + bh + 150)); out.lineTo(tx + 26, by + bh - 4); out.closePath();
    out.fill(); out.stroke();
  }
  out.fillStyle = bg; roundRect(out, bx, by, bw, bh, 38); out.fill(); out.lineWidth = 6; out.strokeStyle = "#111"; out.stroke();
  if (anc) { out.fillStyle = bg; out.fillRect(clamp(anc[0], bx + 60, bx + bw - 60) - 22, by + bh - 9, 44, 12); }
  // avatar: a tiny face (everyone here looks a bit like Kek)
  out.fillStyle = "#fff"; out.beginPath(); out.arc(bx + 62, by + 62, 34, 0, Math.PI * 2); out.fill(); out.lineWidth = 4; out.stroke();
  out.fillStyle = "#111"; out.beginPath(); out.arc(bx + 50, by + 60, 4.5, 0, 7); out.arc(bx + 74, by + 60, 4.5, 0, 7); out.fill();
  out.fillStyle = "rgba(0,0,0,0.18)"; roundRect(out, bx + 112, by + 40, 170, 20, 10); out.fill();
  out.fillStyle = fg; out.textAlign = "left";
  out.save(); out.translate(bx + 112, by + 70 + lh * fit * 0.78); out.scale(fit, fit);
  lines.forEach((l, j) => out.fillText(l, 0, j * lh));
  out.restore();
  out.font = '700 30px "Mali", sans-serif'; out.fillStyle = "rgba(0,0,0,0.4)";
  out.fillText("ถูกใจ · ตอบกลับ", bx + 112, by + bh - 18);
  out.restore();
}
function loopRing(t, VP) {                         // the loop of the stuck: sell → it flies → buy back
  if (t < 61.8 || t > 70.2) return;
  const a = clamp((t - 61.9) / 0.4) * (1 - clamp((t - 69.9) / 0.3));
  const c = project(VP, [PEAK_X, ridgeY(PEAK_X) * 0.75, ZR]);
  const rx = 380, ry = 170, cx = W / 2, cy = clamp(c[1], 760, 1180);
  out.save(); out.globalAlpha = a;
  out.lineWidth = 14; out.strokeStyle = "#ffe14d"; out.setLineDash([46, 26]); out.lineDashOffset = -t * 160;
  out.beginPath(); out.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); out.stroke(); out.setLineDash([]);
  const labels = [["ถึง 80,000 → ขาย", -Math.PI / 2, "#e07a12"], ["มันขึ้นต่อไปแสน!", Math.PI / 6, "#d62f45"], ["กลับไปซื้อต่อ", (5 * Math.PI) / 6, "#2b6fd6"]];
  const hot = Math.floor((t - 61.8) / 1.1) % 3;
  labels.forEach(([s, q, col], j) => {
    const x = cx + Math.cos(q) * rx, y = cy + Math.sin(q) * ry, pop = j === hot ? 1.12 : 0.92;
    pill(s, x, y, col, "#fff", 50 * pop, a);
  });
  out.restore();
}
function rulePins(t, VP) {                         // the rule, pinned on the chart
  if (t < 28.4 || t > 38.6) return;
  const a = (t < 31.0 ? 0 : clamp((t - 31.0) / 0.3)) * (1 - clamp((t - 38.3) / 0.3));
  const b = (t < 33.6 ? 0 : clamp((t - 33.6) / 0.3)) * (1 - clamp((t - 38.3) / 0.3));
  const v = project(VP, [VALLEY_X, ridgeY(VALLEY_X) + 0.5, ZR]), p = project(VP, [PEAK_X, ridgeY(PEAK_X) + 0.5, ZR]);
  if (a > 0) pill("63,800 · ร้านเงียบ", v[0], v[1] - 40, "#2b6fd6", "#fff", 48, a);
  if (b > 0) pill("80,000 · คิวยาวเหยียด", p[0], p[1] - 40, "#d62f45", "#fff", 48, b);
}
function lossChip(t, kekS) {
  if (t < 6.0 || t > 8.6) return;
  const k = back((t - 6.0) / 0.3) * (1 - clamp((t - 8.4) / 0.2));
  out.save(); out.translate(clamp(kekS[0] + 250, 260, W - 260), clamp(kekS[1] - 60, 320, H - 400)); out.scale(k, k); out.rotate(-0.08);
  pill("-23,000 / บาท", 0, 0, "#e23b3b", "#fff", 64, 1, false);
  out.restore();
}
function spotlight(L, kekS) {
  if (L.dark < 0.01) return;
  const g = out.createRadialGradient(kekS[0], kekS[1] + 120, 140, kekS[0], kekS[1] + 120, 560);
  g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,8,${0.72 * L.dark})`);
  out.fillStyle = g; out.fillRect(0, 0, W, H);
}
function cta(t) {
  if (t < 102) return;
  const a = clamp((t - 102.1) / 0.4);
  out.save();
  out.fillStyle = `rgba(8,10,24,${0.45 * a})`; out.fillRect(0, 0, W, H);
  out.globalAlpha = a;
  const k1 = back((t - 102.2) / 0.35);
  out.save(); out.translate(W / 2, 330); out.scale(k1, k1);
  out.font = '800 96px "Kanit", sans-serif'; out.textAlign = "center"; out.lineJoin = "round"; out.lineWidth = 20; out.strokeStyle = "#111";
  out.strokeText("ถ้าคุณซื้อตอน 80,000", 0, 0); out.fillStyle = "#fff"; out.fillText("ถ้าคุณซื้อตอน 80,000", 0, 0);
  out.font = '800 130px "Kanit", sans-serif'; out.strokeText("วันนี้จะ…", 0, 150); out.fillStyle = "#ffe14d"; out.fillText("วันนี้จะ…", 0, 150);
  out.restore();
  const tap = Math.floor((t - 103.2) / 0.6) % 2, kb = back((t - 102.9) / 0.35);
  if (t > 102.9) {
    out.save(); out.translate(W / 2, 640); out.scale(kb, kb);
    pill("ขาย", -270, 0, "#e23b3b", "#fff", t > 103.2 && tap === 0 ? 112 : 96, 1, false);
    pill("ถือต่อ", 280, 0, "#1f9d55", "#fff", t > 103.2 && tap === 1 ? 112 : 96, 1, false);
    out.font = '800 60px "Kanit", sans-serif'; out.textAlign = "center"; out.lineWidth = 12; out.strokeStyle = "#111"; out.strokeText("หรือ", 0, 20); out.fillStyle = "#fff"; out.fillText("หรือ", 0, 20);
    out.restore();
  }
  const lines = t < 108.6 ? ["คอมเมนต์บอกหน่อย", "ซื้อตอนเท่าไหร่? ยังถืออยู่ไหม?"] : ["คลิปหน้า", "เอาคอมเมนต์คุณมาเล่าต่อ"];
  const a2 = t < 108.6 ? clamp((t - 105.0) / 0.3) * (1 - clamp((t - 108.4) / 0.2)) : clamp((t - 108.6) / 0.3);
  out.globalAlpha = a * a2;
  out.font = '800 84px "Kanit", sans-serif'; out.textAlign = "center"; out.lineWidth = 18; out.strokeStyle = "#111";
  lines.forEach((l, j) => { const y = H * 0.8 + j * 104; out.strokeText(l, W / 2, y); out.fillStyle = j ? "#ffe14d" : "#fff"; out.fillText(l, W / 2, y); });
  out.globalAlpha = a;
  out.font = '700 32px "Mali", sans-serif'; out.fillStyle = "rgba(255,255,255,0.8)";
  out.fillText("* เล่าจากคอมเมนต์ในโซเชียล เพื่อความบันเทิง", W / 2, H - 92);
  out.fillText("ไม่ใช่คำแนะนำการลงทุน", W / 2, H - 50);
  out.restore();
}

// ------------------------------------------------------------------ frame --
export function render(t) {
  const L = lightAt(t), cam = camera(t);
  const VP0 = mul(perspective((cam.fov * Math.PI) / 180, W / H, 0.1, 120), lookAt(cam.eye, cam.target));
  const bob = Math.sin(t * 0.8) * 0.07, VP = mul(VP0, translate(0, bob, 0));
  const spotK = L.dark;
  glowPos = [KEKP[0] + 0.3, KEKP[1] + 1.4, KEKP[2] + 1.2]; glowCol = [2.4 * spotK, 2.2 * spotK, 1.8 * spotK];
  sky(t, L);
  gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  draw(WORLD, translate(0, 0, 0), VP, cam, L);
  draw(CLOUDS, translate(0, -bob * 0.7, 0, 1, t * 0.02), VP, cam, L);
  const mx = markerX(t);
  draw(MARK, translate(mx, ridgeY(mx) + 0.24 + Math.abs(Math.sin(t * 6)) * 0.05, ZR), VP, cam, L);
  decal(shopC, [-3.15, 1.2, 3.62], [1, 0, 0], [1.5, 0.47], cam, VP, L, 0.3);
  decal(flagC, [PEAK_X - 0.06, ridgeY(PEAK_X - 0.42) + 1.6, ZR + 0.06], [1, 0, 0], [0.72, 0.36], cam, VP, L, 0.3);
  // people
  const anchors = { kek: null, crowd: [] };
  const crowd = crowdState(t);
  for (const c of crowd) {
    const cd = crowdC[c.i];
    const pp = pose(c.expr, 256, 320, 1.22, t, c.i + 1);
    if (!c.kek) { pp.tint = TINTS[c.i]; pp.tintA = 0.22; }
    if (flashback(t)) pp.hop = -Math.abs(Math.sin(t * 6 + c.i)) * 5;
    if (t >= 80.6 && t < 90) { pp.hop = -Math.abs(Math.sin(t * 7 + c.i)) * 6; if (c.i % 3 === 0) pp.tear = 0.8; }
    if (t >= 51.4 && t < 61.8 && c.i >= 4) [pp.armL, pp.armR] = ARMS.up();
    cd.ctx.clearRect(0, 0, 256, 320); drawKek(cd.ctx, pp); push(cd);
    const s = 0.82 * c.k;
    shadow(c.pos, 0.6 * c.k, cam, VP, L);
    billboard(cd, c.pos, [s, s * 1.25], cam, VP, L, 0.55);
    const h = project(VP, [c.pos[0], c.pos[1] + 0.95, c.pos[2]]);
    anchors.crowd[c.i] = h;
  }
  if (t >= 51.4 && t < 62.0) {                         // the two camps' signs
    const k = back((t - 51.5) / 0.4) * (1 - clamp((t - 61.6) / 0.4));
    billboard(signC[0], [-1.0, standY(-1.0, 0.4) + 1.25, ZR + 0.4], [1.5 * k, 0.53 * k], cam, VP, L, 0.25);
    billboard(signC[1], [1.68, standY(1.68, 0.4) + 1.25, ZR + 0.4], [1.9 * k, 0.67 * k], cam, VP, L, 0.25);
  }
  let kekS = [W / 2, H / 2];
  if (kekOnPeak(t)) {
    kekC.ctx.clearRect(0, 0, 512, 640); drawKek(kekC.ctx, kekPose(t)); push(kekC);
    shadow(KEKP, 0.8, cam, VP, L);
    billboard(kekC, KEKP, [1.0, 1.25], cam, VP, L, 0.55);
    kekS = project(VP, [KEKP[0], KEKP[1] + 1.05, KEKP[2]]);
    anchors.kek = kekS;
  }
  out.drawImage(glc, 0, 0);
  // finish: grade, vignette, then the overlays and the Words layer
  if (L.sepia > 0.01) { out.fillStyle = `rgba(150,105,50,${0.2 * L.sepia})`; out.fillRect(0, 0, W, H); }
  const v = out.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, `rgba(0,0,20,${0.32 + 0.3 * L.sepia})`);
  out.fillStyle = v; out.fillRect(0, 0, W, H);
  spotlight(L, kekS);
  ticker(t);
  rulePins(t, VP);
  lossChip(t, kekS);
  loopRing(t, VP);
  for (const slot of [0, 1]) for (const b of BUBBLES) if (b[3] === slot) bubble(t, b, VP, anchors);   // lower bubbles cover upper tails
  words(t);
  cta(t);
  if (t < 0.12) { out.fillStyle = `rgba(255,255,255,${1 - t / 0.12})`; out.fillRect(0, 0, W, H); }   // a flash, not a fade-in
  const f = clamp((DUR - t) / 0.6);
  if (f < 1) { out.fillStyle = `rgba(0,0,0,${1 - f})`; out.fillRect(0, 0, W, H); }
}

await Promise.all([
  '800 104px "Kanit"', '700 50px "Mali"',
].flatMap((f) => [document.fonts.load(f, "ซื้อทอง 80,000 ร้านทองคำ"), document.fonts.load(f, "0123456789,.+-=?!…→·%")]));
await document.fonts.ready;
paintStatic();
window.__pk = { render: (t) => { render(t); return true; }, duration: DUR, fps: 30, frames: Math.round(DUR * 30), moments: MOMENTS };
window.__pkReady = true;
if (!new URLSearchParams(location.search).has("capture")) {
  const t0 = performance.now();
  const loop = () => { render(((performance.now() - t0) / 1000) % DUR); requestAnimationFrame(loop); };
  loop();
}
