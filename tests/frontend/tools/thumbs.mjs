// Makes the library's pictures (frontend/hv-m3-lib.webp): every piece of hv-m3-cat.js drawn alone, in the sprite's
// order. Run: node tests/frontend/tools/thumbs.mjs (needs Playwright and python3 with Pillow for the webp).
import http from "http";
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)(process.env.NODE_PATH ? process.env.NODE_PATH + "/playwright" : "playwright");
const FE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../../custom_components/hverdagsro/frontend") + "/";
const { CAT, CELL_W, CELL_H, COLS } = await import(FE + "hv-m3-cat.js");
const Lib = await import(FE + "hv-m3-lib.js");
const Bk = await import(FE + "hv-m3-bake.js");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hv-thumbs-"));
const list = [];
for (const c of CAT)
  for (const it of c.items) {
    const v = it.vars ? it.vars[Math.min(1, it.vars.length - 1)] : null, s = v ? v.s : it.s;
    const x = { [it.k]: it.v, w: s[0], d: s[1], h: s[2], ...(it.x || {}), ...(v?.x || {}) };
    const m = Lib.pieceMesh(x), one = m.items[0];
    const dy = -one.lo[1];
    const k = 2.2 / Math.max(one.hi[0] - one.lo[0], one.hi[1] - one.lo[1], one.hi[2] - one.lo[2]);
    m.pos = m.pos.map((p) => [p[0] * k, (p[1] + dy) * k, p[2] * k]);
    one.lo = [one.lo[0] * k, 0, one.lo[2] * k];
    one.hi = [one.hi[0] * k, (one.hi[1] + dy) * k, one.hi[2] * k];
    m.pts = m.pts.map((p) => p.map((q) => q * k));
    m.out = m.pts;
    m.emi = m.emi.map(() => [0, 0]);
    const f = path.join(tmp, list.length + ".bin");
    fs.writeFileSync(f, Buffer.from(Bk.pack(m, null)));
    list.push(f);
  }
const sv = http.createServer((q, r) => {
  const u = new URL(q.url, "http://x").pathname;
  if (u === "/")
    return r.end(`<body style="margin:0;background:transparent"><canvas id=c style="width:${CELL_W}px;height:${CELL_H}px;display:block"></canvas><script type="module">
import {unpack} from '/fe/hv-m3-bake.js';import {view3d} from '/fe/hv-m3-view.js';
window.go=async(i)=>{const old=document.getElementById('c');const c=old.cloneNode();old.replaceWith(c);
const R=unpack(await (await fetch('/bin/'+i)).arrayBuffer());const v=view3d(c,R,{keep:true,dpr:2,pad:1.12,base:-Math.PI*0.2});
v.S.amb=[0.55,0.54,0.52];v.S.sky=[0.5,0.52,0.58];v.draw();return 1;};document.title='ready';</script>`);
  const p = u.startsWith("/fe/") ? FE + u.slice(4) : list[+u.slice(5)];
  r.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : "application/octet-stream" });
  fs.createReadStream(p).pipe(r);
});
await new Promise((r) => sv.listen(0, r));
const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const p = await b.newPage({ viewport: { width: CELL_W, height: CELL_H }, deviceScaleFactor: 2 });
await p.goto("http://localhost:" + sv.address().port + "/");
await p.waitForFunction(() => document.title === "ready");
const shots = [];
for (let i = 0; i < list.length; i++) {
  await p.evaluate((i) => window.go(i), i);
  await p.waitForTimeout(60);
  const f = path.join(tmp, i + ".png");
  await p.screenshot({ path: f, omitBackground: true });
  shots.push(f);
}
await b.close();
sv.close();
const py = `import sys
from PIL import Image
cols,w,h=${COLS},${CELL_W * 2},${CELL_H * 2}
fs=sys.argv[2:];rows=(len(fs)+cols-1)//cols
sh=Image.new('RGBA',(cols*w,rows*h),(0,0,0,0))
for i,f in enumerate(fs): sh.alpha_composite(Image.open(f).convert('RGBA'),((i%cols)*w,(i//cols)*h))
sh.save(sys.argv[1],'WEBP',quality=82,method=6)`;
execFileSync("python3", ["-c", py, FE + "hv-m3-lib.webp", ...shots]);
console.log("pictures:", shots.length);
