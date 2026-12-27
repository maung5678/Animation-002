// =============================================================================
//  label.mjs · JavaScript (Node + headless Chromium) — renders a piece of HTML
//  to a transparent PNG, with the project's Thai web fonts. ffmpeg then lays it
//  over video (the four-way contest's labels).
//  usage: node label.mjs --web build/web --w 1080 --h 1920 --html FILE.html --out FILE.png
// =============================================================================
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith("--") ? [...a, [x.slice(2), all[i + 1]]] : a), []));
const WEB = path.resolve(args.web || "build/web");
const req = createRequire(import.meta.url);
const pw = await import("playwright").catch(() => req(["/opt/node-tools/node_modules/playwright", process.env.PLAYWRIGHT_PATH].find((p) => p && existsSync(p))));
const html = await readFile(args.html, "utf8");
const srv = createServer(async (q, r) => {
  const p = decodeURIComponent(q.url.split("?")[0]);
  if (p === "/") { r.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); r.end(html); return; }
  try { r.writeHead(200, { "Content-Type": p.endsWith(".woff2") ? "font/woff2" : "application/octet-stream" }); r.end(await readFile(path.join(WEB, p))); }
  catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => srv.listen(0, ok));
const b = await (pw.chromium || pw.default.chromium).launch();
const page = await b.newPage({ viewport: { width: +args.w, height: +args.h } });
await page.goto(`http://127.0.0.1:${srv.address().port}/`);
await page.evaluate(async () => { await document.fonts.ready; });
await page.screenshot({ path: args.out, omitBackground: true });
await b.close(); srv.close();
console.error(`[node] label → ${path.basename(args.out)}`);
