// =============================================================================
//  capture.mjs · JavaScript (Node) — the render farm.
//  Serves the built page, opens it in several headless Chromium instances in
//  capture mode and lets them pull short chunks of frames from a shared queue
//  (window.__pk.render(t) draws one frame; frames depend on t alone, so any
//  worker can take any chunk). Each chunk's screenshots are piped straight into
//  its own ffmpeg encoder; the chunks are then joined and muxed with the
//  soundtrack and the Thai + English subtitle tracks.
//
//  Finished chunks are cached under a hash of the web build, so an interrupted
//  render resumes where it stopped, and any change to the page starts afresh.
//  A frame that throws is reported with its number and time, the other chunks
//  carry on, and the film is not assembled until every chunk is good.
//
//  usage: node capture.mjs --web build/web --out output/film.mp4
//                          [--audio build/audio/soundtrack.wav] [--subs build/audio]
//                          [--workers 4] [--from 0] [--to 3549] [--chunk 150]
//                          [--tmp build/frames] [--keep 1]
//         node capture.mjs --web build/web --check 1    draw every frame, record nothing,
//                                                        report every frame that throws
// =============================================================================
import { createServer } from "node:http";
import { readFile, readdir, mkdir, writeFile, rm, rename, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { cpus } from "node:os";
import path from "node:path";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const WEB = path.resolve(args.web || "build/web");
const OUT = path.resolve(args.out || "output/kek_hello_world.mp4");
const TMP = path.resolve(args.tmp || "build/frames");
const AUDIO = args.audio ? path.resolve(args.audio) : null;
const SUBS = args.subs ? path.resolve(args.subs) : null;
const WORKERS = Math.max(1, +(args.workers || Math.min(4, cpus().length)));
const CHUNK = Math.max(1, +(args.chunk || 150));
const CHECK = args.check === "1";
const log = (...m) => console.error("[node]", ...m);

// ---------------------------------------------------------------- playwright
async function loadPlaywright() {
  try { return await import("playwright"); } catch { /* fall through */ }
  const req = createRequire(import.meta.url);
  for (const p of [process.env.PLAYWRIGHT_PATH, "/opt/node-tools/node_modules/playwright"]) {
    if (p && existsSync(p)) return req(p);
  }
  throw new Error("playwright not found: npm i playwright, or set PLAYWRIGHT_PATH");
}

// ------------------------------------------------------------- static server
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".woff2": "font/woff2", ".bin": "application/octet-stream", ".txt": "text/plain; charset=utf-8", ".mp3": "audio/mpeg",
  ".wav": "audio/wav", ".vtt": "text/vtt; charset=utf-8" };
function serve(root) {
  const srv = createServer(async (req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p.endsWith("/")) p += "index.html";
    const f = path.join(root, path.normalize(p));
    if (!f.startsWith(root)) { res.writeHead(403); res.end(); return; }
    try {
      const body = await readFile(f);
      res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok(srv)));
}

// the cache key: every file of the page except its audio (which no frame depends on)
async function buildHash(root) {
  const h = createHash("sha1");
  const walk = async (dir) => {
    for (const e of (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const f = path.join(dir, e.name), rel = path.relative(root, f);
      if (e.isDirectory()) { if (rel !== "audio") await walk(f); continue; }
      h.update(rel + "\0"); h.update(await readFile(f));
    }
  };
  await walk(root);
  return h.digest("hex").slice(0, 12);
}

// ------------------------------------------------------------------- ffmpeg
function run(cmd, argv, opts = {}) {
  return new Promise((ok, fail) => {
    const p = spawn(cmd, argv, { stdio: ["ignore", "ignore", "pipe"], ...opts });
    let err = "";
    p.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
    p.on("close", (code) => (code === 0 ? ok() : fail(new Error(`${cmd} exited ${code}\n${err}`))));
  });
}

function encoder(file, fps) {
  const p = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-tune", "animation", "-pix_fmt", "yuv420p", "-r", String(fps), file],
  { stdio: ["pipe", "ignore", "pipe"] });
  let err = "";
  p.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
  p.stdin.on("error", () => {});          // a killed encoder must not take the farm down
  const done = new Promise((ok, fail) => p.on("close", (c) => (c === 0 ? ok() : fail(new Error("ffmpeg " + c + ": " + err)))));
  const write = (buf) => new Promise((ok) => (p.stdin.write(buf) ? ok() : p.stdin.once("drain", ok)));
  return { write, end: () => { p.stdin.end(); return done; }, kill: () => { p.kill("SIGKILL"); return done.catch(() => {}); } };
}

// ------------------------------------------------------------------- worker
const stamp = (f, fps) => `frame ${f} (t = ${(f / fps).toFixed(3)} s)`;

async function drawFrame(page, f, fps) {
  try {
    await page.evaluate((t) => window.__pk.render(t), f / fps);
  } catch (e) {
    const lines = String(e.message).split("\n");
    const at = (lines.find((l) => /^\s+at /.test(l)) || "").trim().replace(/https?:\/\/[^/]+\//, "");
    throw new Error(`${stamp(f, fps)}: ${lines[0].replace(/^page\.evaluate: /, "")}${at ? " — " + at : ""}`);
  }
}

// a frame that threw may leave the canvas mid-draw (unbalanced save/restore): start the page afresh
async function open(page, url) {
  await page.goto(url);
  await page.waitForFunction(() => window.__pkReady === true, null, { timeout: 120000 });
  return page.$("#screen");
}

async function worker(pw, url, id, queue, fps, progress) {
  const browser = await pw.chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const failures = [];
  try {
    const page = await browser.newPage({ viewport: { width: +(args.w || 1920), height: +(args.h || 1080) }, deviceScaleFactor: 1 });
    page.on("pageerror", (e) => log(`worker ${id} page error:`, e.message));
    let canvas = await open(page, url);
    // after a failure: reload the page; if even that fails the browser is gone,
    // and this worker stops (the others keep taking chunks from the queue)
    const reopen = async () => {
      try { canvas = await open(page, url); return true; } catch (e) {
        failures.push(`worker ${id} stopped: ${String(e.message).split("\n")[0]}`);
        log(failures.at(-1));
        return false;
      }
    };
    jobs: for (let job; (job = queue.shift());) {
      const { a, b, seg } = job;
      if (CHECK) {                                   // draw only; keep going past errors
        for (let f = a; f < b; f++) {
          try { await drawFrame(page, f, fps); } catch (e) {
            failures.push(e.message);
            if (!(await reopen())) break jobs;
          }
          progress();
        }
        continue;
      }
      const enc = encoder(seg + ".part.mp4", fps);
      try {
        for (let f = a; f < b; f++) {
          await drawFrame(page, f, fps);
          await enc.write(await canvas.screenshot({ type: "jpeg", quality: 94 }));
          progress();
        }
        await enc.end();
        await rename(seg + ".part.mp4", seg);
      } catch (e) {
        await enc.kill();
        await rm(seg + ".part.mp4", { force: true });
        failures.push(`chunk ${a}–${b - 1}: ${e.message}`);
        log(`worker ${id}: ${failures.at(-1)}`);
        if (!(await reopen())) break;
      }
    }
  } finally {
    await browser.close().catch(() => {});
  }
  return failures;
}

// --------------------------------------------------------------------- main
const pw = await loadPlaywright();
const tl = JSON.parse(await readFile(path.join(WEB, "data/timeline.json"), "utf8"));
const fps = tl.meta.fps;
const from = +(args.from || 0), to = +(args.to || tl.frames);
const cache = path.join(TMP, await buildHash(WEB));
await mkdir(cache, { recursive: true });
if (!CHECK) await mkdir(path.dirname(OUT), { recursive: true });

const chunks = [];
for (let a = from; a < to; a += CHUNK) {
  const b = Math.min(to, a + CHUNK);
  chunks.push({ a, b, seg: path.join(cache, `seg_${String(a).padStart(5, "0")}_${String(b).padStart(5, "0")}.mp4`) });
}
const queue = [];
for (const c of chunks) {
  if (!CHECK && existsSync(c.seg) && (await stat(c.seg)).size > 1000) continue;    // rendered by an earlier run
  queue.push(c);
}
const total = queue.reduce((n, c) => n + c.b - c.a, 0);
const cached = chunks.length - queue.length;

const srv = await serve(WEB);
const url = `http://127.0.0.1:${srv.address().port}/${args.page || "index.html"}?capture=1`;   // --page showcase.html
const t0 = Date.now();
let done = 0;
const progress = () => {
  if (++done % 150 === 0 || done === total) {
    const rate = done / ((Date.now() - t0) / 1000);
    log(`${done}/${total} frames · ${rate.toFixed(2)} fps · eta ${Math.round((total - done) / rate)} s`);
  }
};
log(`${CHECK ? "checking" : "capturing"} frames ${from}–${to - 1} of ${tl.frames} (${fps} fps): ${queue.length} chunks of ≤ ${CHUNK} frames` +
    `${cached ? `, ${cached} already rendered` : ""}, ${Math.min(WORKERS, queue.length)} headless Chromium workers`);
const failures = (await Promise.all(Array.from({ length: Math.min(WORKERS, queue.length) }, (_, w) =>
  worker(pw, url, w, queue, fps, progress)))).flat();
srv.close();
const secs = (Date.now() - t0) / 1000;
if (total) log(`${CHECK ? "drew" : "rendered"} ${total} frames in ${secs.toFixed(0)} s (${(total / secs).toFixed(2)} fps overall, ` +
               `${(secs * 1000 * Math.min(WORKERS, chunks.length) / total).toFixed(0)} ms per frame per worker)`);

if (failures.length) {
  const uniq = [...new Set(failures)];
  log(`${failures.length} failure${failures.length > 1 ? "s" : ""}:`);
  uniq.slice(0, 20).forEach((m) => log("  ✗ " + m));
  if (!CHECK) log(`good chunks are kept in ${path.relative(process.cwd(), cache)}; fix the frame and run again`);
  process.exit(1);
}
if (CHECK) { log(`check ok: every frame from ${from} to ${to - 1} draws without an error`); process.exit(0); }

// join the chunks, add the soundtrack and the subtitle tracks
const list = path.join(cache, "segments.txt");
await writeFile(list, chunks.map((c) => `file '${c.seg}'`).join("\n") + "\n");
const inputs = ["-f", "concat", "-safe", "0", "-i", list];
const maps = ["-map", "0:v"];
const codecs = ["-c:v", "copy"];
let k = 1;
if (AUDIO && existsSync(AUDIO)) { inputs.push("-i", AUDIO); maps.push("-map", `${k++}:a`); codecs.push("-c:a", "aac", "-b:a", "192k"); }
const subTracks = [];
if (SUBS) for (const [lang, iso] of [["th", "tha"], ["en", "eng"]]) {
  const f = path.join(SUBS, `subs.${lang}.srt`);
  if (existsSync(f)) { inputs.push("-i", f); maps.push("-map", `${k++}:s`); subTracks.push(iso); }
}
if (subTracks.length) codecs.push("-c:s", "mov_text");
subTracks.forEach((iso, i) => codecs.push(`-metadata:s:s:${i}`, `language=${iso}`, `-metadata:s:s:${i}`, `title=${iso === "tha" ? "ไทย" : "English"}`));
await run("ffmpeg", ["-y", "-loglevel", "error", ...inputs, ...maps, ...codecs,
  "-metadata", `title=${tl.meta.title_th} ${tl.meta.episode_th} · ${tl.meta.title_en}`,
  "-movflags", "+faststart", "-t", ((to - from) / fps).toFixed(3), OUT]);   // not -shortest: subtitles end early
log(`film → ${path.relative(process.cwd(), OUT)}`);
if (args.keep !== "1") await rm(TMP, { recursive: true, force: true });
