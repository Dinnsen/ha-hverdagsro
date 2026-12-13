/* Hverdagsro – pynt på huset (0.55): the occasions on the household's own house front, as small photo-like pictures
   (frontend/pynt/*.webp) set in its windows and its front garden. Design canvas "runde 4: Forside med husfront",
   artboard "C · Pynt på huset, fotoversion".

   Where things go comes from the house front's settings (hv-husfront.js), all in the picture's own pixels:
     windows [{ box, sill }]   stars and candlesticks (jul), two candles (4. maj, in the evening), pumpkins and cobwebs
                               (halloween), Easter branches (påske), birch rods with feathers (fastelavn), a string of
                               hearts (valentin, årsdag). sill: false = something stands before it, nothing goes on it;
                               a narrow window (a door's glass) gets only a star and a candle
     flag [x, y, height]       Dannebrog on the flagpole on grundlovsdag, birthdays and the wedding day, from 8 to sunset
     fire [x, y, size?]        the bonfire on Sankt Hans evening
     pumpkins [[x, y, w, c?]]  pumpkins in the garden (halloween), carved (c) unless said otherwise when 15 px or wider
     flowers [[x, y, w]]       daffodils in the beds (påske)
   Nothing in here knows a household.

     pyntHtml(key, c, { lit, flag, fire, seen }) → the inside of a layer as big as the picture (its own pixels); seen
                                                 [x0, x1]: the part of the picture on the screen (a phone cuts the
                                                 sides), the flag and the fire are moved into it
     PYNT                                       the occasions that have something on the house
     css                                        the classes (hfp-)

   Small pictures and CSS movement only: no filters, no blend modes. */
export const PYNT = new Set(["jul", "nytaar", "fastelavn", "valentin", "paaske", "maj4", "grundlov", "fodselsdag", "bryllup", "aarsdag", "sankthans", "halloween"]);
const url = (n) => new URL(`./pynt/${n}.webp`, import.meta.url).href;
const f = (n) => +(+n).toFixed(1);
// a picture whose foot stands at (x, foot), or that hangs from (x, top)
const sp = (cls, x, foot, w, h, more = "") => `<i class="hfp ${cls}" style="left:${f(x - w / 2)}px;top:${f(foot - h)}px;width:${f(w)}px;height:${f(h)}px${more}"></i>`;
const hang = (cls, x, top, w, h) => sp(cls, x, top + h, w, h);
const pool = (x, y, rx, ry, a) => `<i class="hfp-pool" style="left:${f(x - rx)}px;top:${f(y - ry)}px;width:${f(rx * 2)}px;height:${f(ry * 2)}px;opacity:${a}"></i>`;
// a cobweb in a window's upper corner (side 1: the left corner, -1: the right)
function web(x, y, r, side) {
  let s = "";
  const ang = [0, 22, 45, 68, 90].map((a) => (a * Math.PI) / 180);
  for (const a of ang) s += `M${f(x)},${f(y)} l${f(side * Math.cos(a) * r)},${f(Math.sin(a) * r)} `;
  for (const k of [0.35, 0.6, 0.85])
    ang.forEach((a, i) => {
      const px = x + side * Math.cos(a) * r * k, py = y + Math.sin(a) * r * k;
      s += `${i ? `Q${f(x + side * Math.cos(a - 0.2) * r * k * 0.86)},${f(y + Math.sin(a - 0.2) * r * k * 0.86)} ` : "M"}${f(px)},${f(py)} `;
    });
  return `<path d="${s}" fill="none" stroke="#E7E3EA" stroke-width=".3" opacity=".75"/>`;
}

/* The windows as the decorations see them: their middle and sill, narrow ones (a door's glass), the order of the wide
   ones (cobwebs take turns between the left and the right corner). */
function windowsOf(c) {
  let n = 0;
  return (c.windows || [])
    .filter((w) => Array.isArray(w?.box) && w.box.length === 4 && w.box[2] > w.box[0] && w.box[3] > w.box[1])
    .map((win) => {
      const [x0, y0, x1, y1] = win.box, w = x1 - x0, h = y1 - y0, narrow = w < 0.4 * h;
      return { x0, y0, x1, y1, w, h, mid: (x0 + x1) / 2, narrow, sill: win.sill !== false, two: w >= 1.15 * h, i: narrow ? -1 : n++ };
    });
}
// The size the decorations were designed at: a window about 52 px high (the median of the house's windows)
function unit(c, W) {
  const hs = W.map((w) => w.h).sort((a, b) => a - b);
  if (hs.length) return (hs[Math.floor((hs.length - 1) / 2)] + hs[Math.floor(hs.length / 2)]) / 2 / 52;
  return (c.size?.[1] || 465) / 465;
}

function inWindows(key, W, L, U) {
  let s = "", ov = "";
  for (const w of W) {
    const foot = w.y1 - 0.5;
    if (key === "jul") {
      const st = Math.min(0.85 * w.w, w.narrow ? 0.4 * w.h : 9 + 0.22 * w.h), xs = w.narrow || !w.two ? [w.mid] : [w.x0 + 0.255 * w.w, w.x1 - 0.245 * w.w];
      for (const x of xs) s += hang(L ? "starL" : "starD", x, w.y0 - st * 0.04, st, st);
      if (w.sill && !w.narrow) {
        const bw = Math.min(0.74 * w.w, 0.74 * w.h);
        s += sp(L ? "bridgeL" : "bridgeD", w.mid, foot + 0.5, bw, bw * 0.56);
      }
    } else if (key === "maj4") {
      if (!L || (!w.sill && !w.narrow)) continue;
      for (const x of w.narrow ? [w.mid] : [w.x0 + w.w / 3, w.x1 - w.w / 3]) s += sp("candleL", x, foot + 0.5, 7.5 * U, 23 * U);
    } else if (w.narrow) continue;
    else if (key === "halloween") {
      if (w.sill) {
        const pw = 0.33 * w.h, x = w.mid + (w.two ? 0.15 * w.w : 0);
        if (L) s += pool(x, w.y1 + 1, pw * 0.8, 3 * U, 0.5);
        s += sp(L ? "pumpL" : "pumpD", x, w.y1, pw, pw * 0.875);
      }
      const side = w.i % 2 ? -1 : 1;
      ov += web(side > 0 ? w.x0 + 0.5 : w.x1 - 0.5, w.y0 + 0.5, 0.29 * w.h, side);
    } else if (key === "paaske") {
      if (w.sill) {
        const ew = Math.min(0.58 * w.w, 0.56 * w.h);
        s += sp("eggs", w.mid, foot, ew, ew * 1.283);
      } else s += sp("eggs", w.x0 + 0.265 * w.w, w.y1 - 0.245 * w.h, 0.44 * w.h, 0.44 * w.h * 1.283);
    } else if (key === "fastelavn") {
      if (!w.sill) continue;
      const fw = Math.min(0.58 * w.w, 0.58 * w.h);
      s += sp("feath", w.mid, foot, fw, fw * 1.283);
    } else if (key === "valentin" || key === "aarsdag") {
      // a string of hearts hanging in a curve over the window
      const n = Math.max(4, Math.round(w.w / 9)), x0 = w.x0 + 2, x1 = w.x1 - 2, y = w.y0 + 1.5 * U;
      ov += `<path d="M${f(x0)},${f(y)} Q${f((x0 + x1) / 2)},${f(w.y0 + 12 * U)} ${f(x1)},${f(y)}" fill="none" stroke="#EDE7DA" stroke-width="${f(0.4 * U)}"/>`;
      for (let i = 1; i < n; i++) {
        const t = i / n;
        s += hang(i % 2 ? "heart" : "heart2", x0 + (x1 - x0) * t, y + 21 * U * t * (1 - t) + 0.6 * U, 6.5 * U, 6.5 * U);
      }
    }
  }
  return { s, ov };
}

/* Dannebrog: the cloth in narrow strips that rise and fall one after the other, a wave from the pole out; each strip
   darkens as it turns away from the light. Drawn for a pole 276 px high and scaled to the settings'. */
function flagHtml([x, foot, h]) {
  const fw = 70, fh = 52, n = 14, sw = fw / n;
  let strips = "";
  for (let i = 0; i < n; i++) strips += `<i class="hfp-fs" style="left:${f(i * sw)}px;width:${f(sw + 0.6)}px;background-position:-${f(i * sw)}px 0;--a:${f(0.4 + 2.2 * (i / (n - 1)) ** 1.2)}px;animation-delay:-${f(i * 0.09)}s"></i>`;
  return `<div class="hfp-at" style="left:${f(x)}px;top:${f(foot)}px;transform:scale(${f(h / 276 * 1000) / 1000})"><i class="hfp-shadow"></i><i class="hfp-pole"></i><i class="hfp-knob"></i><div class="hfp-flag">${strips}</div></div>`;
}
/* The bonfire: logs with embers, five tongues of flame that flicker each in their own time, sparks that rise; its light
   falls on the ground round it. */
function fireHtml([x, foot, size], U) {
  const T = [[-9, 17, 30, 0, 0.43], [7, 18, 34, 1, 0.51], [-2, 22, 46, 2, 0.39], [-14, 13, 22, 1, 0.57], [12, 13, 24, 0, 0.47]];
  let t = "";
  for (const [dx, w, hh, k, d] of T) t += `<i class="hfp-ft t${k}" style="left:${f(28 + dx - w / 2)}px;width:${w}px;height:${hh}px;animation-duration:${d}s;animation-delay:-${f(d * 0.6)}s"></i>`;
  let e = "";
  for (let i = 0; i < 9; i++) e += `<i class="hfp-em" style="left:${f(18 + ((i * 37) % 22))}px;animation-delay:-${f(i * 0.27)}s;animation-duration:${f(1.4 + (i % 3) * 0.35)}s"></i>`;
  return `<div class="hfp-at" style="left:${f(x)}px;top:${f(foot)}px;transform:scale(${f((size || U) * 1000) / 1000})"><i class="hfp-ground"></i><i class="hfp-glow"></i><div class="hfp-fire"><i class="hfp-logs"></i>${t}${e}</div></div>`;
}

// a flag or a fire that would stand where the screen cuts the picture is moved in, `right` wide from its foot
function inside(x, right, seen, more = 0) {
  if (!seen) return x;
  const m = (seen[1] - seen[0]) * (0.09 + (seen[0] > 0 ? more : 0));
  return Math.max(seen[0] + m, Math.min(seen[1] - m - right, x));
}
export function pyntHtml(key, c, { lit = false, flag = false, fire = false, seen = null } = {}) {
  if (!PYNT.has(key) || !c) return "";
  const W = windowsOf(c), U = unit(c, W), L = !!lit;
  let { s, ov } = inWindows(key, W, L, U);
  if (key === "halloween")
    for (const [x, y, w, cv] of c.pumpkins || []) {
      const face = cv == null ? w >= 15 : !!cv;
      if (L && face) s += pool(x, y + 1, w * 1.6, w * 0.45, 0.6);
      s += sp(face ? (L ? "pumpL" : "pumpD") : L ? "plainN" : "plainD", x, y + 1, w, w * (face ? 0.875 : 0.8));
    }
  if (key === "paaske") for (const [x, y, w] of c.flowers || []) s += sp("daff", x, y, w, w * 0.511);
  if (flag && Array.isArray(c.flag) && ["grundlov", "fodselsdag", "bryllup"].includes(key)) {
    const [x, y, h] = c.flag;
    // on a phone the flag also keeps clear of the sunrise's time in the corner
    s += flagHtml([inside(x, (h * 72) / 276, seen, 0.035), y, h]);
  }
  if (fire && Array.isArray(c.fire) && key === "sankthans") {
    const [x, y, z] = c.fire;
    s += fireHtml([inside(x, 28 * (z || U), seen), y, z], U);
  }
  const [w, h] = c.size || [1195, 465];
  return s + (ov ? `<svg class="hfp-ov" viewBox="0 0 ${w} ${h}" aria-hidden="true">${ov}</svg>` : "");
}

const bg = (cls, n) => `.${cls} { background-image: url("${url(n)}"); }`;
export const css = `
/* ---------- the occasions on the house (hfp-): a layer as big as the picture, scaled to the house ---------- */
.hfp-layer { position: absolute; left: 0; top: 0; transform-origin: 0 0; pointer-events: none; }
.hfp-ov { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.hfp, .hfp-pool, .hfp-at i, .hfp-at div { position: absolute; display: block; }
.hfp { background-size: 100% 100%; background-repeat: no-repeat; }
${bg("starL", "star-lit")} ${bg("starD", "star-day")} ${bg("bridgeL", "bridge-lit")} ${bg("bridgeD", "bridge-day")} ${bg("candleL", "candle-lit")}
${bg("pumpL", "pumpkin-lit")} ${bg("pumpD", "pumpkin-day")} ${bg("plainN", "pumpkin-plain-night")} ${bg("plainD", "pumpkin-plain-day")}
${bg("eggs", "eggs")} ${bg("feath", "feathers")} ${bg("daff", "daffodils")} ${bg("heart", "heart")} ${bg("heart2", "heart2")}
.hfp.starL, .hfp.candleL, .hfp.bridgeL, .hfp.pumpL { animation: hfpflick 2.2s ease-in-out infinite alternate; }
.hfp-pool { border-radius: 50%; background: radial-gradient(closest-side, rgba(255,170,70,.9), rgba(255,150,50,0)); }
.hfp-at { position: absolute; width: 0; height: 0; transform-origin: 0 0; }
/* the flag */
.hfp-pole { left: -1.2px; top: -276px; width: 2.4px; height: 276px; background: linear-gradient(90deg, #BDBDB6, #FBFBF8 45%, #D4D4CC); }
.hfp-knob { left: -2.6px; top: -280.5px; width: 5.2px; height: 5.2px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #FFF2B8, #D7A93B 55%, #8C6A1C); }
.hfp-shadow { left: -6px; top: -2px; width: 12px; height: 4px; border-radius: 50%; background: radial-gradient(closest-side, rgba(0,0,0,.35), rgba(0,0,0,0)); }
.hfp-at .hfp-flag { left: 1px; top: -273px; width: 70px; height: 52px; }
.hfp-at .hfp-fs { top: 0; height: 100%; background-image: url("${url("flagstill")}"); background-size: 70px 52px; animation: hfpwave 1.5s ease-in-out infinite; }
.hfp-fs::after { content: ""; position: absolute; inset: 0; background: #000; opacity: 0; animation: hfpshade 1.5s ease-in-out infinite; animation-delay: inherit; }
/* the bonfire */
.hfp-at .hfp-ground { left: -95px; top: -24px; width: 190px; height: 44px; border-radius: 50%; background: radial-gradient(closest-side, rgba(255,150,60,.55), rgba(255,130,40,.18) 60%, rgba(255,120,40,0)); animation: hfpglow 2.1s ease-in-out infinite alternate; }
.hfp-at .hfp-glow { left: -120px; top: -170px; width: 240px; height: 220px; border-radius: 50%; background: radial-gradient(closest-side, rgba(255,150,60,.22), rgba(255,130,40,0)); animation: hfpglow 1.7s ease-in-out infinite alternate; }
.hfp-at .hfp-fire { left: -28px; top: -70px; width: 56px; height: 70px; }
.hfp-at .hfp-logs { left: 5px; bottom: 0; width: 46px; height: 17px; background: url("${url("logs")}") 0 0 / 100% 100%; }
.hfp-at .hfp-ft { bottom: 9px; background-size: 100% 100%; transform-origin: 50% 100%; animation: hfpflame .45s ease-in-out infinite alternate; }
.hfp-ft.t0 { background-image: url("${url("tongue0")}"); } .hfp-ft.t1 { background-image: url("${url("tongue1")}"); } .hfp-ft.t2 { background-image: url("${url("tongue2")}"); }
.hfp-at .hfp-em { bottom: 20px; width: 1.6px; height: 1.6px; border-radius: 50%; background: #FFD27A; box-shadow: 0 0 3px 1px rgba(255,150,40,.8); animation: hfpember 1.6s ease-out infinite; }
@keyframes hfpflick { 0% { opacity: 1; } 40% { opacity: .82; } 70% { opacity: .95; } 100% { opacity: .86; } }
@keyframes hfpwave { 0%, 100% { transform: translateY(calc(var(--a) * -1)) scaleY(.985); } 50% { transform: translateY(var(--a)) scaleY(1.01); } }
@keyframes hfpshade { 0%, 100% { opacity: .16; } 50% { opacity: 0; } }
@keyframes hfpflame { 0% { transform: scale(.92, .82) skewX(-5deg); opacity: .85; } 35% { transform: scale(1.04, 1.08) skewX(3deg); opacity: 1; } 70% { transform: scale(.96, .94) skewX(-2deg); opacity: .92; } 100% { transform: scale(1.02, 1.14) skewX(6deg); opacity: 1; } }
@keyframes hfpember { 0% { transform: translate(0, 0); opacity: 0; } 10% { opacity: 1; } 100% { transform: translate(6px, -52px); opacity: 0; } }
@keyframes hfpglow { 0% { opacity: .88; } 50% { opacity: 1; } 100% { opacity: .92; } }
@media (prefers-reduced-motion: reduce) { .hfp, .hfp-at i, .hfp-fs::after { animation: none !important; } .hfp-at .hfp-em { display: none; } }
`;
