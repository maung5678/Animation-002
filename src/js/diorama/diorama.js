// =============================================================================
//  diorama.js · JavaScript + WebGL2 — "เจ้าเก๊ก" as a vertical short in the
//  floating-diorama style: flat 2D cut-out characters (the same TypeScript rig)
//  standing in a small lit 3D world, a floating island resting on a giant
//  Enter key. Every Moment changes ONE layer of six:
//      Place · Things · People · Light · Camera · Words
//  window.__pk.render(t) draws one frame (capture.mjs records it).
// =============================================================================
import { drawKek, defaultPose, EXPR, ARMS, drawBug, defaultBug } from "./rig.js";

const W = 1080, H = 1920, DUR = 23;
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

// the island: an uneven disc of grass with its soil cut away in bands, on a keycap
const R0 = 5.0, SEG = 48, isle = (q) => R0 * (1 + 0.07 * Math.sin(q * 3 + 1) + 0.05 * Math.sin(q * 7));
const ground = (x, z) => 0.06 * Math.sin(x * 1.3) * Math.cos(z * 1.1);
const world = Mesh();
{
  const ringN = 6;
  for (let k = 0; k < SEG; k++) {
    const q0 = (k / SEG) * Math.PI * 2, q1 = ((k + 1) / SEG) * Math.PI * 2;
    for (let j = 0; j < ringN; j++) {
      const p = (q, jj) => { const r = isle(q) * jj / ringN, x = Math.cos(q) * r, z = Math.sin(q) * r; return [x, ground(x, z), z]; };
      const g = jitter(hex("#4f9a42"), 0.05);
      if (j === 0) tri(world, p(q0, 0), p(q1, 1), p(q0, 1), g);
      else quad(world, p(q0, j), p(q1, j), p(q1, j + 1), p(q0, j + 1), g);
    }
    // the cut-away edge: grass lip, two soils, rock
    const bands = [[0, -0.22, "#3f8a3a"], [-0.22, -0.75, "#9a6a3e"], [-0.75, -1.25, "#6e4a2c"]];
    for (const [y0, y1, c] of bands) {
      const s = (q, y) => { const r = isle(q) * (1 + y * 0.03); return [Math.cos(q) * r, y + (y === 0 ? ground(Math.cos(q) * r, Math.sin(q) * r) : 0), Math.sin(q) * r]; };
      quad(world, s(q0, y0), s(q0, y1), s(q1, y1), s(q1, y0), jitter(hex(c), 0.08));
    }
  }
  // pebbles in the soil face
  for (let i = 0; i < 70; i++) { const q = rnd() * Math.PI * 2, r = isle(q) * 1.0, y = -0.3 - rnd() * 0.9; blob(world, Math.cos(q) * r, y, Math.sin(q) * r, 0.05 + rnd() * 0.07, hex("#cdbb9c")); }
  // the giant Enter key it all sits on
  const kx = 5.7, top = -1.25, bot = -3.6, bev = 0.5;
  const cap = hex("#a9b0c2"), side = hex("#b9bfcd");
  const T = [[-kx, top, -kx], [kx, top, -kx], [kx, top, kx], [-kx, top, kx]];
  const B = [[-kx - bev, bot, -kx - bev], [kx + bev, bot, -kx - bev], [kx + bev, bot, kx + bev], [-kx - bev, bot, kx + bev]];
  quad(world, T[3], T[2], T[1], T[0], cap);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(world, T[i], B[i], B[j], T[j], side); }
  quad(world, B[0], B[1], B[2], B[3], hex("#9aa0b0"));
  // the tree (Scheme + C++ in the film; here a low-poly cousin)
  cylinder(world, [1.5, -0.05, -1.0], [1.35, 2.2, -1.05], 0.26, 0.15, hex("#6b4329"));
  cylinder(world, [1.4, 1.5, -1.0], [0.6, 2.1, -0.2], 0.12, 0.07, hex("#6b4329"));
  cylinder(world, [1.4, 1.7, -1.0], [2.3, 2.5, -1.2], 0.11, 0.06, hex("#6b4329"));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    blob(world, 1.45 + Math.cos(a) * 0.8, 2.75 + Math.sin(a * 2) * 0.25, -1.05 + Math.sin(a) * 0.6, 0.55 + rnd() * 0.25, hex(i % 3 ? "#f2a7d4" : "#e889c2"));
  }
  blob(world, 2.35, 2.55, -1.15, 0.5, hex("#f2a7d4"));
  // rocks and flowers
  for (const [x, z, r] of [[-2.6, -1.8, 0.55], [2.9, 1.4, 0.4], [-0.5, -2.6, 0.35]]) blob(world, x, 0.12, z, r, hex("#8e93a0"), 0.6);
  const fc = ["#ffffff", "#ffd44d", "#ff7eb6", "#b9a6ff", "#ff9b54"];
  for (let i = 0; i < 140; i++) {
    const q = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * isle(q) * 0.94, x = Math.cos(q) * r, z = Math.sin(q) * r;
    if (Math.hypot(x + 0.3, z - 0.9) < 1.3 || (z > 0.6 && Math.abs(x) < 2.2)) continue;
    blob(world, x, ground(x, z) + 0.07, z, 0.045 + rnd() * 0.03, hex(fc[i % fc.length]), 1, 0.15);
  }
}
const WORLD = upload(world);
// the branch tip the bug bites off
const chunkM = Mesh(); blob(chunkM, 0, 0, 0, 0.42, hex("#f2a7d4")); blob(chunkM, 0.25, 0.1, 0.1, 0.3, hex("#e889c2"));
const CHUNK = upload(chunkM);
const CHUNK_AT = [0.55, 2.15, -0.15];
const cloudM = Mesh();
for (let i = 0; i < 14; i++) {
  const a = rnd() * Math.PI * 2, r = 7 + rnd() * 5;
  if (Math.sin(a) > 0.2) { for (let j = 0; j < 4; j++) rnd(), rnd(), rnd(); continue; }   // nothing between camera and island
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
const kekC = Card(512, 640), bugC = Card(512, 512), braceC = Card(512, 256), shadowC = Card(128, 128), keyC = Card(512, 256), glowC = Card(128, 128);
{ const g = shadowC.ctx.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(20,30,40,0.55)"); g.addColorStop(1, "rgba(20,30,40,0)");
  shadowC.ctx.fillStyle = g; shadowC.ctx.fillRect(0, 0, 128, 128); push(shadowC);
  const h = glowC.ctx.createRadialGradient(64, 64, 0, 64, 64, 64); h.addColorStop(0, "rgba(255,250,170,1)"); h.addColorStop(0.25, "rgba(200,255,120,0.55)"); h.addColorStop(1, "rgba(120,255,120,0)");
  glowC.ctx.fillStyle = h; glowC.ctx.fillRect(0, 0, 128, 128); push(glowC); }
function keyLegend() {                          // "ENTER" printed on the giant key
  const k = keyC.ctx; k.clearRect(0, 0, 512, 256); k.fillStyle = "#23283a"; k.textAlign = "center";
  k.font = '700 120px "JetBrains Mono", monospace'; k.fillText("ENTER", 256, 170); push(keyC);
}

// ----------------------------------------------------------- the Moments --
// [start, layer, what changes]  — exactly one layer per Moment
const MOMENTS = [
  [0.0, "Things", "the bug bites the branch off Kek's tree"],
  [3.0, "Camera", "pull back: the whole world floats on an Enter key"],
  [5.0, "People", "Kek pops in"],
  [7.0, "Camera", "low hero angle"],
  [9.0, "Things", "giant { } drop over the bug"],
  [11.0, "Camera", "two-shot from behind the cage"],
  [13.0, "Light", "sunset to night"],
  [15.0, "People", "Kek's face softens"],
  [17.0, "Things", "the bug becomes a firefly"],
  [19.0, "Camera", "rise into the night, the firefly heals the tree"],
];
const WORDS = [
  [0.3, 1.6, "ต้นไม้ของฉัน…"], [1.7, 3.0, "โดนแทะ!!", 0, 0.2], [3.4, 4.9, "โลกที่เกิดจาก Enter", 0, 0.2],
  [5.3, 6.9, "เจ้าบั๊ก!", 0, 0.2], [7.7, 8.9, "try {", 1], [9.3, 10.9, "} catch (bug)", 1], [11.3, 12.9, "…แง"],
  [13.3, 14.9, "delete bug; ?", 1], [15.3, 16.9, "bug.isFeature = true;", 1], [17.4, 18.9, "ไม่ใช่บั๊ก…"], [19.6, 22.6, "เป็นฟีเจอร์ต่างหาก"],
];
const SHOTS = {                                // eye, target, fov
  close: [[0.6, 1.7, 4.4], [0.55, 1.45, -0.1], 46],
  wide:  [[-5.5, 6.5, 26.0], [-0.4, -1.4, 0], 36],
  hero:  [[-0.55, 0.32, 5.1], [-0.35, 0.95, 0.9], 52],
  cage:  [[1.1, 0.95, 6.1], [-0.3, 0.85, 0.9], 48],
  night: [[-7.0, 6.5, 15.5], [0.2, 0.3, 0], 42],
};
function camera(t) {
  const seq = [[0, "close"], [3.0, "wide"], [7.0, "hero"], [11.0, "cage"], [19.0, "night"]];
  let i = 0; while (i + 1 < seq.length && t >= seq[i + 1][0]) i++;
  const cur = SHOTS[seq[i][1]], prev = i ? SHOTS[seq[i - 1][1]] : cur;
  const k = i ? ease((t - seq[i][0]) / (i === seq.length - 1 ? 3.2 : 1.1)) : 1;
  const drift = (t - seq[i][0]) * 0.03;      // a breath of dolly while a shot holds
  const eye = mix3(prev[0], cur[0], k);
  if (prev[0][1] > cur[0][1]) eye[1] = lerp(prev[0][1], cur[0][1], k * k * k);   // come down last: never dive through the island
  else eye[1] = lerp(prev[0][1], cur[0][1], 1 - (1 - k) ** 3);                     // and rise first when pulling back
  for (let j = 0; j < 3; j += 2) eye[j] *= 1 - drift * 0.25;
  return { eye, target: mix3(prev[1], cur[1], k), fov: lerp(prev[2], cur[2], k) };
}
function lightAt(t) {
  const n = ease((t - 13.2) / 1.6);            // the Light Moment
  return {
    n, sun: norm([lerp(-0.5, -0.3, n), lerp(0.75, 0.35, n), 0.55]),
    sunCol: mix3([1.08, 0.98, 0.86], [0.16, 0.2, 0.42], n), sky: mix3([0.62, 0.68, 0.82], [0.17, 0.2, 0.42], n),
    gnd: mix3([0.38, 0.33, 0.3], [0.08, 0.08, 0.16], n), fog: mix3([0.95, 0.8, 0.82], [0.1, 0.12, 0.3], n),
  };
}

// --------------------------------------------------------------- frame --
const KEK = [-0.75, 0, 1.0], BUG = [0.25, 0, 0.9];
function bugPos(t) {
  if (t < 1.6) return [CHUNK_AT[0] + 0.05, CHUNK_AT[1] - 0.18, CHUNK_AT[2] + 0.42];
  if (t < 2.5) { const u = (t - 1.6) / 0.9; return [lerp(CHUNK_AT[0] + 0.05, BUG[0], u), lerp(CHUNK_AT[1] - 0.18, 0, u * u) + Math.sin(u * Math.PI) * 0.3, lerp(-0.3, BUG[2], u)]; }
  if (t < 17.0) return BUG;
  const u = t - 17.0, a = u * 1.6 + 2.4, r = ease(u / 2) * 1.2;           // the firefly circles the tree
  return [1.45 + Math.cos(a) * r - (1 - ease(u / 2)) * 1.2, lerp(0.15, 2.2, ease(u / 2.5)) + Math.sin(u * 3) * 0.15, -1.0 + Math.sin(a) * r * 0.8 + (1 - ease(u / 2)) * 1.9];
}
function drawCards(t, cam, VP, L) {
  // Kek
  const pop = back((t - 5.0) / 0.5);
  if (pop > 0) {
    const p = Object.assign(defaultPose(), EXPR.smug);
    const e = t < 7 ? "angry" : t < 9 ? "smug" : t < 11 ? "happy" : t < 15.2 ? "sad" : t < 19 ? "gentle" : "wink";
    Object.assign(p, EXPR[e]);
    [p.armL, p.armR] = t >= 9 && t < 10.5 ? ARMS.up() : ARMS.hips();
    p.x = 256; p.y = 620; p.scale = 2.45; p.shadow = 0; p.bob = Math.sin(t * 2.6) * 1.2; p.headTilt = t > 15.2 && t < 19 ? 0.1 : 0; if (t > 5 && t < 19) { p.lookX = 0.9; p.lookY = 0.3; }
    if (Math.abs(((t + 0.3) % 3.3) - 0.08) < 0.08 && e !== "wink") { p.eyeL = { ...p.eyeL, open: 0 }; p.eyeR = { ...p.eyeR, open: 0 }; }
    kekC.ctx.clearRect(0, 0, 512, 640); drawKek(kekC.ctx, p); push(kekC);
    billboard(kekC, KEK, [1.5 * pop, 1.875 * pop], cam, VP, L, 0.55);
  }
  // the bug / firefly
  const b = Object.assign(defaultBug(), { x: 256, y: 300, scale: 2.6, time: t });
  const bp = bugPos(t);
  b.facing = t < 17 ? 1 : -1;
  if (t < 1.6) { b.mood = "mischief"; b.tongue = Math.abs(Math.sin(t * 14)) * 0.8; b.squash = Math.sin(t * 14) * 0.06; }
  else if (t < 11) { b.mood = "mischief"; b.hop = t < 3 ? 0 : Math.abs(Math.sin(t * 5)) * -6; }
  else if (t < 17) { b.mood = "sad"; b.tear = ease((t - 11.6) / 1); b.tremble = 0.4; }
  if (t >= 17) { b.mood = "happy"; b.glow = 1; b.wings = 1; b.wingPhase = t * 40; }
  bugC.ctx.clearRect(0, 0, 512, 512); drawBug(bugC.ctx, b); push(bugC);
  billboard(bugC, [bp[0], bp[1] - 0.31, bp[2]], [1.24, 1.24], cam, VP, L, t >= 17 ? 0.1 : 0.55);
  if (t >= 16.9) billboard(glowC, [bp[0], bp[1] - 0.55, bp[2]], [0.7, 0.7], cam, VP, L, 0, true, ease((t - 16.9) / 0.6));
  // the braces cage
  const drop = t >= 9.0 && t < 17.15 ? ease((t - 9.0) / 0.55) : 0;
  if (drop > 0) {
    braceC.ctx.clearRect(0, 0, 512, 256);
    braceC.ctx.font = '700 230px "JetBrains Mono", monospace'; braceC.ctx.textAlign = "center"; braceC.ctx.lineWidth = 16;
    braceC.ctx.strokeStyle = "#1b1b22"; braceC.ctx.fillStyle = "#ffd84d";
    const g = 150 - Math.min(1, (t - 9.4) / 0.25) * 40 * (t > 9.4 ? 1 : 0);
    for (const [s, x] of [["{", 256 - g], ["}", 256 + g]]) { braceC.ctx.strokeText(s, x, 205); braceC.ctx.fillText(s, x, 205); }
    push(braceC);
    const fade = 1 - ease((t - 16.95) / 0.2) * 0.6;
    billboard(braceC, [BUG[0], lerp(2.4, 0, drop), BUG[2] + 0.05], [1.3 * fade, 0.65 * fade], cam, VP, L, 0.2);
  }
}
function billboard(cd, pos, size, cam, VP, L, lit, add = false, alpha = 1) {
  const f = norm(sub(cam.eye, pos)), right = norm(cross([0, 1, 0], f));
  gl.useProgram(card.p); setLight(card.u, cam, L);
  gl.uniformMatrix4fv(card.u.uVP, false, VP);
  gl.uniform3fv(card.u.uPos, pos); gl.uniform3fv(card.u.uRight, right); gl.uniform2fv(card.u.uSize, size);
  gl.uniform1f(card.u.uLit, lit); gl.uniform1f(card.u.uAdd, add ? 1 : 0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cd.tex); gl.uniform1i(card.u.uTex, 0);
  if (add) { gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.blendColor(alpha, alpha, alpha, alpha); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE); }
  gl.bindVertexArray(qv); gl.drawArrays(gl.TRIANGLES, 0, 6);
  if (add) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true); }
}
function decal(cd, pos, right, size, cam, VP, L) {   // a card fixed in the world, not turned to the camera
  gl.useProgram(card.p); setLight(card.u, cam, L);
  gl.uniformMatrix4fv(card.u.uVP, false, VP); gl.uniform3fv(card.u.uPos, pos); gl.uniform3fv(card.u.uRight, right);
  gl.uniform2fv(card.u.uSize, size); gl.uniform1f(card.u.uLit, 0.0); gl.uniform1f(card.u.uAdd, 0);
  gl.bindTexture(gl.TEXTURE_2D, cd.tex); gl.bindVertexArray(qv); gl.drawArrays(gl.TRIANGLES, 0, 6);
}
function shadow(pos, s, cam, VP, L) {           // a soft disc lying on the grass
  gl.useProgram(card.p); setLight(card.u, cam, L);
  const f = norm(sub(cam.eye, pos));
  gl.uniformMatrix4fv(card.u.uVP, false, VP);
  gl.uniform3fv(card.u.uPos, [pos[0], 0.02, pos[2] - s * 0.18]); gl.uniform3fv(card.u.uRight, norm(cross([0, 1, 0], f)));
  gl.uniform2fv(card.u.uSize, [s, s * 0.35]); gl.uniform1f(card.u.uLit, 0); gl.uniform1f(card.u.uAdd, 0);
  gl.bindTexture(gl.TEXTURE_2D, shadowC.tex); gl.depthMask(false); gl.bindVertexArray(qv); gl.drawArrays(gl.TRIANGLES, 0, 6); gl.depthMask(true);
}
let glowPos = [0, -50, 0], glowCol = [0, 0, 0];
function setLight(u, cam, L) {
  gl.uniform3fv(u.uSun, L.sun); gl.uniform3fv(u.uSunCol, L.sunCol); gl.uniform3fv(u.uSky, L.sky); gl.uniform3fv(u.uGround, L.gnd);
  gl.uniform3fv(u.uGlowPos, glowPos); gl.uniform3fv(u.uGlowCol, glowCol); gl.uniform3fv(u.uFog, L.fog); gl.uniform3fv(u.uEye, cam.eye);
  gl.uniform1f(u.uFogK, 0.025);
}
function draw(m, M, VP, cam, L) {
  gl.useProgram(mesh.p); setLight(mesh.u, cam, L);
  gl.uniformMatrix4fv(mesh.u.uVP, false, VP); gl.uniformMatrix4fv(mesh.u.uM, false, M);
  gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n);
}

function sky(t, L) {
  const g = out.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgb(${mix3([82, 160, 238], [10, 14, 44], L.n).join(",")})`);
  g.addColorStop(0.55, `rgb(${mix3([255, 196, 170], [44, 38, 96], L.n).join(",")})`);
  g.addColorStop(1, `rgb(${mix3([255, 234, 214], [64, 52, 120], L.n).join(",")})`);
  out.fillStyle = g; out.fillRect(0, 0, W, H);
  if (L.n > 0) { seed = 99; out.fillStyle = "#fff";
    for (let i = 0; i < 160; i++) { const x = rnd() * W, y = rnd() * H * 0.7, s = rnd() * 2.6 + 0.6; out.globalAlpha = L.n * (0.5 + 0.5 * Math.sin(t * 2 + i)); out.fillRect(x, y, s, s); }
    out.globalAlpha = 1; }
}
function words(t) {
  for (const [a, b, s, code, y = 0.86] of WORDS) {
    if (t < a || t > b) continue;
    const k = back((t - a) / 0.25), f = 1 - clamp((t - (b - 0.2)) / 0.2);
    out.save(); out.translate(W / 2, H * y); out.scale(k, k); out.globalAlpha = f;
    out.font = code ? '700 74px "JetBrains Mono", monospace' : '800 104px "Kanit", sans-serif';
    const fit = Math.min(1, 940 / out.measureText(s).width); out.scale(fit, fit);
    out.textAlign = "center"; out.lineJoin = "round"; out.lineWidth = 20; out.strokeStyle = "#111";
    out.strokeText(s, 0, 0); out.fillStyle = code ? "#ffe36b" : "#ffffff"; out.fillText(s, 0, 0);
    out.restore();
  }
}

export function render(t) {
  const L = lightAt(t), cam = camera(t);
  const VP = mul(perspective((cam.fov * Math.PI) / 180, W / H, 0.1, 120), lookAt(cam.eye, cam.target));
  const bp = bugPos(t), fly = t >= 17 ? ease((t - 17) / 0.6) : 0;
  glowPos = [bp[0], bp[1] + 0.2, bp[2]]; glowCol = [0.7 * fly, 1.3 * fly, 0.4 * fly];
  sky(t, L);
  gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const bob = Math.sin(t * 0.8) * 0.08;                                    // the island floats
  const M = translate(0, bob, 0);
  draw(WORLD, M, VP, cam, L);
  draw(CLOUDS, translate(0, bob * 0.3, 0, 1, t * 0.02), VP, cam, L);
  // the bitten-off chunk: on the branch, falls and rolls, regrows in the last Moment
  let cm;
  if (t < 1.6) cm = translate(CHUNK_AT[0], CHUNK_AT[1] + bob, CHUNK_AT[2]);
  else if (t < 19.6) { const u = clamp((t - 1.6) / 0.75); cm = translate(lerp(CHUNK_AT[0], -1.7, u), lerp(CHUNK_AT[1], 0.3, u * u) + bob, lerp(CHUNK_AT[2], -0.7, u), 1, u * 3); }
  else { const u = ease((t - 19.6) / 1.2); cm = translate(lerp(-1.7, CHUNK_AT[0], u), lerp(0.3, CHUNK_AT[1], u) + bob + Math.sin(u * Math.PI) * 0.8, lerp(-0.7, CHUNK_AT[2], u), 1, (1 - u) * 3); }
  draw(CHUNK, cm, VP, cam, L);
  const VPb = mul(VP, translate(0, bob, 0));
  decal(keyC, [0, -2.45 + bob, 6.12], [1, 0, 0], [4.4, 1.0], cam, VP, L);
  decal(keyC, [6.12, -2.45 + bob, 0], [0, 0, -1], [4.4, 1.0], cam, VP, L);
  if (t >= 5) shadow(KEK, 1.0 * back((t - 5) / 0.5), cam, VPb, L);
  if (t >= 2.5 && t < 17) shadow(BUG, 0.5, cam, VPb, L);
  drawCards(t, cam, VPb, L);
  out.drawImage(glc, 0, 0);
  // finish: vignette, then the Words layer
  const v = out.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, `rgba(0,0,20,${0.35 + 0.25 * L.n})`);
  out.fillStyle = v; out.fillRect(0, 0, W, H);
  words(t);
  const f = Math.min(clamp(t / 0.25), clamp((DUR - t) / 0.6));
  if (f < 1) { out.fillStyle = `rgba(0,0,0,${1 - f})`; out.fillRect(0, 0, W, H); }
}

await Promise.all(['800 104px "Kanit"', '700 74px "JetBrains Mono"'].flatMap((f) => [document.fonts.load(f, "ต้นไม้ของฉัน"), document.fonts.load(f, "try { } bug; Enter ↵")]));
await document.fonts.ready;
keyLegend();
window.__pk = { render: (t) => { render(t); return true; }, duration: DUR, fps: 30, frames: DUR * 30, moments: MOMENTS };
window.__pkReady = true;
if (!new URLSearchParams(location.search).has("capture")) {
  const t0 = performance.now();
  const loop = () => { render(((performance.now() - t0) / 1000) % DUR); requestAnimationFrame(loop); };
  loop();
}
