// =============================================================================
//  main.js · JavaScript — boots the film in the browser.
//  Two modes:
//    player  (default)   : live playback with the Rust/Go soundtrack, scrubbing
//    capture (?capture=1): exposes window.__pk.render(t) for the Playwright
//                          render farm (src/js/render/capture.mjs)
// =============================================================================
import { loadAll, D } from "./data.js";
import { Compositor } from "./gl.js";
import { drawWorld, W, H } from "./world.js";
import { drawUI } from "./ui.js";
import { frame, uniforms } from "./scenes.js";

const qs = new URLSearchParams(location.search);
const CAPTURE = qs.has("capture");

function layer() {
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  return { c, ctx: c.getContext("2d", { willReadFrequently: false }) };
}

let comp, world, ui, screen;

export function render(t) {
  const S = frame(t);
  drawWorld(world.ctx, S);
  drawUI(ui.ctx, S);
  comp.upload("uWorld", world.c);
  comp.upload("uUI", ui.c);
  comp.set(uniforms(S));
  comp.draw();
  return S;
}

async function fontsReady() {
  const specs = [
    '500 40px "Mali"', '700 40px "Mali"', '700 40px "Kanit"', '800 40px "Kanit"',
    '500 40px "Chakra Petch"', '600 40px "Chakra Petch"', '500 40px "JetBrains Mono"', '700 40px "JetBrains Mono"',
  ];
  // load Thai and Latin subsets of every face
  await Promise.all(specs.flatMap((f) => [document.fonts.load(f, "พิณเขียว"), document.fonts.load(f, "Hello, World! {}")]));
  await document.fonts.ready;
}

export async function boot() {
  screen = document.getElementById("screen");
  screen.width = W; screen.height = H;
  world = layer();
  ui = layer();
  await Promise.all([loadAll("data/"), fontsReady()]);
  const vert = document.getElementById("vert").textContent;
  const frag = document.getElementById("frag").textContent;
  comp = new Compositor(screen, vert, frag);
  if (CAPTURE) {
    document.body.classList.add("capture");
    window.__pk = { render: (t) => { render(t); return true; }, duration: D.tl.duration, fps: D.tl.meta.fps, frames: D.tl.frames };
    window.__pkReady = true;
    return;
  }
  player();
}

// ------------------------------------------------------------------ player --
function player() {
  const audio = document.getElementById("soundtrack");
  const btn = document.getElementById("play");
  const bar = document.getElementById("scrub");
  const clock = document.getElementById("clock");
  const chapters = document.getElementById("chapters");
  const dur = D.tl.duration;
  bar.max = dur;
  let playing = false, t = 0, t0 = 0, wall0 = 0, useAudio = false;
  audio.addEventListener("canplay", () => { useAudio = true; }, { once: true });
  audio.addEventListener("error", () => { useAudio = false; });

  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const setPlaying = (on) => {
    playing = on;
    btn.textContent = on ? "❚❚" : "▶";
    btn.setAttribute("aria-label", on ? "Pause" : "Play");
    if (on) {
      if (t >= dur - 0.05) t = 0;
      t0 = t; wall0 = performance.now();
      if (useAudio) { audio.currentTime = t; audio.play().catch(() => { useAudio = false; }); }
    } else if (useAudio) audio.pause();
  };
  btn.addEventListener("click", () => setPlaying(!playing));
  bar.addEventListener("input", () => {
    t = +bar.value;
    t0 = t; wall0 = performance.now();
    if (useAudio) audio.currentTime = t;
  });
  document.addEventListener("keydown", (e) => {
    if (e.code === "Space") { e.preventDefault(); setPlaying(!playing); }
    if (e.code === "ArrowRight") { t = Math.min(dur, t + 5); t0 = t; wall0 = performance.now(); if (useAudio) audio.currentTime = t; }
    if (e.code === "ArrowLeft") { t = Math.max(0, t - 5); t0 = t; wall0 = performance.now(); if (useAudio) audio.currentTime = t; }
  });
  for (const c of chapters?.querySelectorAll("[data-t]") || []) {
    c.addEventListener("click", () => {
      t = +c.dataset.t; t0 = t; wall0 = performance.now();
      if (useAudio) audio.currentTime = t;
      if (!playing) setPlaying(true);
    });
  }
  let last = -1;
  const tick = () => {
    if (playing) {
      t = useAudio && !audio.paused ? audio.currentTime : t0 + (performance.now() - wall0) / 1000;
      if (t >= dur) { t = dur; setPlaying(false); }
    }
    if (Math.abs(t - last) > 1e-4) {
      render(t);
      last = t;
      bar.value = t;
      clock.textContent = `${fmt(t)} / ${fmt(dur)}`;
      const sc = D.tl.scenes.find((s) => t >= s.start && t < s.end);
      for (const c of chapters?.querySelectorAll("[data-t]") || []) c.classList.toggle("on", sc && c.dataset.code === sc.code);
    }
    requestAnimationFrame(tick);
  };
  document.body.classList.add("ready");
  tick();
}
