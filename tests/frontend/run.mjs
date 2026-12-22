/* Open the panel with a fake Home Assistant and take a screenshot.
   node tests/frontend/run.mjs --view hjem --user anna --out /tmp/x.png [--width 1280] [--narrow] [--dark] [--lang en]
     [--setup 0] [--as ida] [--click "selector"]... [--wait 900] [--full] [--touch (window.__swipe for evals)]
   [--scale 2] (pixels per CSS pixel)
   Prints console errors and exits 1 if there were any. */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const opt = { view: "", user: "", mock: "", out: "", width: 1280, height: 900, wait: 900, clicks: [], setup: "1", lang: "da", as: "", xp: "", evals: [] };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--narrow") opt.narrow = true;
  else if (a === "--touch") opt.touch = true;
  else if (a === "--motion") opt.motion = true;
  else if (a === "--dark") opt.dark = true;
  else if (a === "--full") opt.full = true;
  else if (a === "--click") opt.clicks.push(args[++i]);
  else if (a === "--eval") opt.evals.push(args[++i]);
  else opt[a.replace(/^--/, "")] = args[++i];
}
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
const server = http.createServer((req, res) => {
  // The art pack, as Home Assistant serves it (www/hverdagsro-art → /local/hverdagsro-art).
  const url = new URL(req.url, "http://x"), rel = decodeURIComponent(url.pathname).replace(/^\/local\/hverdagsro-art\//, "/art/");
  // Middagsro's panel code: a small stand-in, or the real one with MIDDAGSRO_STATIC=<its frontend folder>
  // (and its state with MIDDAGSRO_STATE=<a middagsro/state answer as JSON>).
  const mr = rel.match(/^\/middagsro_static\/(.+)$/);
  // EV Planner's frontend (the cars by the charger on the kitchen screen's Fuld look) with EV_STATIC=<its folder>
  const ev = process.env.EV_STATIC && rel.match(/^\/ev_household_planner_static\/(.+)$/);
  const base = ev ? path.resolve(process.env.EV_STATIC) : mr ? path.resolve(process.env.MIDDAGSRO_STATIC || path.join(ROOT, "tests/frontend/fake-middagsro")) : ROOT;
  const p = rel === "/middagsro_state.json" && process.env.MIDDAGSRO_STATE ? path.resolve(process.env.MIDDAGSRO_STATE) : ev ? path.join(base, ev[1]) : mr ? path.join(base, mr[1]) : path.join(ROOT, rel);
  if (!(p.startsWith(base) || p === path.resolve(process.env.MIDDAGSRO_STATE || "-")) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
// WebGL (the 3D rooms) in the headless browser: SwiftShader
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: +opt.width, height: +opt.height }, colorScheme: opt.dark ? "dark" : "light", reducedMotion: opt.motion ? "no-preference" : "reduce", ...(opt.touch ? { hasTouch: true, isMobile: true } : {}), ...(opt.scale ? { deviceScaleFactor: +opt.scale } : {}) });
// --touch: a real finger for the evals, window.__swipe(x1, y1, x2, y2, ms) (Chrome's own touch events, so the page
// scrolls as on a phone)
if (opt.touch) {
  const cdp = await page.context().newCDPSession(page);
  await page.exposeFunction("__swipe", async (x1, y1, x2, y2, ms = 250) => {
    const n = Math.max(6, Math.round(ms / 16));
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x1, y: y1 }] });
    for (let i = 1; i <= n; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x1 + ((x2 - x1) * i) / n, y: y1 + ((y2 - y1) * i) / n }] });
      await new Promise((r) => setTimeout(r, ms / n));
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    return true;
  });
}
// a mouse for the evals: window.__drag(x1, y1, x2, y2) (press, move, release)
await page.exposeFunction("__drag", async (x1, y1, x2, y2) => {
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x1 + ((x2 - x1) * i) / 10, y1 + ((y2 - y1) * i) / 10);
  await page.mouse.up();
  return true;
});
// map tiles from the internet: a blank tile instead (the test makes no outside requests)
const BLANK = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
await page.route(/basemaps\.cartocdn\.com|tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: BLANK }));
// a keyboard for the evals: window.__type("text") and window.__press("Enter") (Chrome's own key events, so
// contenteditable lines get real beforeinput events with target ranges)
await page.exposeFunction("__type", async (text) => (await page.keyboard.type(text, { delay: 8 }), true));
await page.exposeFunction("__press", async (key) => (await page.keyboard.press(key), true));
// a camera for the evals: window.__shot("/tmp/x.png") (what the page shows right now, e.g. during an animation)
await page.exposeFunction("__shot", async (p) => (await page.screenshot({ path: p }), true));
const errors = [];
page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && !/camera_proxy|favicon|Failed to load resource|GL Driver Message|WebGL-0x/.test(m.text()) && errors.push(`${m.type()}: ${m.text()}`));
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}\n${e.stack || ""}`));
const q = new URLSearchParams({ mock: opt.mock, user: opt.user, setup: opt.setup, lang: opt.lang, view: opt.view, as: opt.as, xp: opt.xp, narrow: opt.narrow ? "1" : "0", dark: opt.dark ? "1" : "0", m3: opt.m3 || "" });
await page.goto(`http://localhost:${port}/tests/frontend/harness.html?${q}`);
await page.waitForTimeout(+opt.wait);
for (const sel of opt.clicks) {
  try {
    await page.locator(`hverdagsro-panel >> ${sel}`).first().click({ timeout: 3000 });
  } catch (e) {
    errors.push(`click failed: ${sel}: ${e.message.split("\n")[0]}`);
  }
  await page.waitForTimeout(500);
}
for (const code of opt.evals) {
  try {
    const r = await page.evaluate(code);
    if (r !== undefined) console.log("eval:", typeof r === "string" ? r : JSON.stringify(r));
  } catch (e) {
    errors.push(`eval failed: ${e.message}`);
  }
}
if (opt.full) await page.evaluate(() => Object.assign(window.__panel.style, { height: "auto", overflow: "visible" }));
if (opt.out) await page.screenshot({ path: opt.out, fullPage: !!opt.full });
const view = await page.evaluate(() => window.__panel?.ctx?.view);
console.log(`view=${view}`);
if (errors.length) console.log(errors.join("\n"));
await browser.close();
server.close();
process.exit(errors.length ? 1 : 0);
