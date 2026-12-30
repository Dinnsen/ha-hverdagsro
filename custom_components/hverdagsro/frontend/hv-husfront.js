/* Hverdagsro – Husfront (0.35.0): the household's own house seen from the front, under a living sky. Prototype:
   "Forside med husfront" (runde 4): variant C "Levende foto" for the home page and D "huset bag toppen" for the pages.
   Nothing in here knows a household: the pictures, the layers, the windows and the cars are the family's settings.

   Settings: ctx.data.husfront, saved with ctx.save("husfront", …) and checked in validation.py:
     day, dusk, night, winter   the pictures (/local/… or http(s)), all the same size, the sky at the top of them dark
                    or blue as the time of day; dusk and night come in by the sun's height, winter while snow lies
                    (`snow` on, else Hverdagsro's own Sne på jorden)
     size [w, h]    the pictures' own pixels; every point below is in these pixels
     eave           [[x, y], [x, y]] – the edge of the roof: where flags and light chains hang
     layers         [{ url, at, when: [{entity, is|not|max}], light, occasion }] – pictures of one thing each, same size,
                    transparent elsewhere. at: back (a garage door that is open), light (a lamp's light: lies under the
                    cars, brightness = opacity), mid (bins, things), front (a light chain, the alarm's glow)
     windows        [{ room, box, path, lamp }] – a window lit by its room's lamps, in their colour and brightness
     cars           [{ name, ev, home, soc, plugged, charging, done, lock, garage, warn, image, image_plugged,
                    image_charging, cable, port, badge, box, garage_box }]
     spots          [{ box, act: toggle|more|waste|alarm, entities, name }] – more that can be tapped
     flag, fire, pumpkins, flowers, windows[].sill – where the occasions stand (hv-husfront-deco.js, 0.55)
   Without a picture the top of the pages is the painted sky as before.

   Sådan bygges det (performance on a phone): the house is ONE canvas (pictures, lights and windows drawn once per
   change, one at a time) with the old picture fading out over it; the sky, rain and snow are a few elements moved by
   CSS. No filters or blend modes.
   0.63.0: on Hjem the sky is the living one (hv-himmel.js, Cielo's WebGL sky with the real sun and moon): the house
   picture's own sky is cut away so it shows above the roof, and the painted stars, clouds, rain, snow, the occasion's
   moon and the sun's arc are gone. Without WebGL the painted sky stays as it was.

   Exports
     on(ctx) → the settings, when there is a picture            header(panel, { big }) → "home" | "sub" | "" (mode)
     chips(ctx, panel) → the row under the greeting (home)      card(ctx) → the card in Indstillinger › Hjemmet */
import { esc, morph, startOfDay } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { own } from "./hv-text.js";
import { weatherKind } from "./hv-sky.js";
import * as K from "./hv-roomkit.js";
import { okUrl, learnSize, loadImg } from "./hv-husbillede.js";
import { roomNow } from "./hv-hjemrum.js";
import { pres } from "./hv-home.js";
import { dayAhead, evCars } from "./hv-energy.js";
import { priceSlots } from "./hv-cheap.js";
import { dinnerOn, mealsFor } from "./hv-lists.js";
import { alarmLabel, alarmState } from "./hv-quick.js";
import { openCount } from "./hv-security.js";
import { occasions } from "./hv-decor.js";
import { pyntHtml, PYNT, css as pyntCss } from "./hv-husfront-deco.js";
import { skyDeco, css as skyCss } from "./hv-husfront-sky.js";
import { headerSky, skyline, sunMoonHtml } from "./hv-himmel.js";

const BAD = new Set(["unknown", "unavailable", "", undefined, null]);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const rgb = (c, a = 1) => `rgba(${c.map((v) => Math.round(v)).join(",")},${+(+a).toFixed(3)})`;
const pad = (n) => String(n).padStart(2, "0");
const rnd = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const ic = (d, size = 18, sw = 2) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const D = {
  home: "M3.5 11L12 4l8.5 7 M5.5 9.5V20h13V9.5",
  away: "M4 12h12 M12 7l5 5-5 5 M20 5v14",
  plugged: "M9 3v5 M15 3v5 M7 8h10v3a5 5 0 0 1-10 0z M12 16v5",
  charging: "M13 3L5 14h6l-1 7 8-11h-6z",
  done: "M5 12.5l4.5 4.5L19 7",
  lock: "M7.5 11V8a4.5 4.5 0 0 1 9 0v3 M5.5 11h13v9.5h-13z M12 15v2",
  unlock: "M7.5 11V8a4.5 4.5 0 0 1 8.7-1.6 M5.5 11h13v9.5h-13z M12 15v2",
  garage: "M3 10l9-6 9 6v10.5H3z M6.5 12.5h11 M6.5 15.5h11 M6.5 18.5h11",
  garageOpen: "M3 10l9-6 9 6v10.5H3z M6.5 12.5h11 M6.5 20.5v-5 M17.5 20.5v-5",
  back: "M15 5l-7 7 7 7",
  bin: "M5 7h14 M9 7V4.5h6V7 M6.5 7l1 13h9l1-13 M10 11v6 M14 11v6",
  warn: "M12 4l9 16H3z M12 10v4 M12 17h.01",
  music: "M9 18V6l11-2v12 M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
};

/* ------------------------------------------------------------------ the settings */
export function on(ctx) {
  const c = ctx?.data?.husfront;
  if (!c || typeof c !== "object") return null;
  return okUrl(c.day) || okUrl(c.night) ? c : null;
}
const FRONT = { ctx: null, panel: null, box: null, mode: "", W: 0, ro: null, keys: {}, cars: [] };
function sizeOf(c) {
  if (Array.isArray(c.size) && c.size[0] > 0 && c.size[1] > 0) return c.size;
  return learnSize(okUrl(c.day) || okUrl(c.night), () => FRONT.panel?._header?.());
}
/* A condition of the settings: { entity, is: [...] } | { entity, not: [...] } | { entity, max }. null = it can't say. */
function holds(ctx, w) {
  const s = ctx.st(w?.entity)?.state;
  if (BAD.has(s)) return null;
  if (Array.isArray(w.is)) return w.is.includes(s);
  if (Array.isArray(w.not)) return !w.not.includes(s);
  if (w.max != null) return Number.isFinite(+s) && +s <= w.max;
  return s === "on";
}

/* ------------------------------------------------------------------ the scene: sun, sky and weather */
const SKY = { night: ["#060914", "#192030"], dusk: ["#3A3E5C", "#A699B5"], day: ["#3F78C0", "#86C0F0"] };
// How grey the weather makes the house and the sky (as a picture-elements house front usually has it).
const SEV = { partlycloudy: 0.08, cloudy: 0.18, fog: 0.22, exceptional: 0.15, rainy: 0.25, snowy: 0.22, "snowy-rainy": 0.3, pouring: 0.4, "lightning-rainy": 0.4, lightning: 0.35, hail: 0.35, windy: 0.04, "windy-variant": 0.04 };
const CLOUDS = { rainy: 0.5, pouring: 0.7, cloudy: 0.7, fog: 0.7, snowy: 0.7, "snowy-rainy": 0.7, partlycloudy: 0.34, sunny: 0.2, "clear-night": 0.12, windy: 0.4, "windy-variant": 0.5, "lightning-rainy": 0.7, lightning: 0.6, hail: 0.6, exceptional: 0.4 };
const hoursOf = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(+d) ? null : d.getHours() + d.getMinutes() / 60;
};
function scene(ctx, c) {
  const now = new Date(), hour = now.getHours() + now.getMinutes() / 60;
  const sun = ctx.hass.states["sun.sun"], a = sun?.attributes || {};
  const rise = hoursOf(a.next_rising) ?? 7, set = hoursOf(a.next_setting) ?? 18;
  let el = Number.isFinite(+a.elevation) && a.elevation != null ? +a.elevation : hour > rise && hour < set ? 30 * Math.sin((Math.PI * (hour - rise)) / Math.max(1, set - rise)) : -12;
  el = Math.round(el * 2) / 2;
  const v1 = clamp((el + 8) / 6), v2 = okUrl(c.dusk) ? clamp((el - 2) / 6) : clamp((el + 5) / 8);
  const wxId = ctx.data.settings.weather || ctx.entities("weather")[0];
  const wx = wxId ? ctx.st(wxId) : null, raw = wx && !BAD.has(wx.state) ? wx.state : "", kind = raw ? weatherKind(raw) : "";
  const sev = SEV[raw] || 0;
  const col = (i) => {
    const b = mix(mix(hex(SKY.night[i]), hex(SKY.dusk[i]), v1), hex(SKY.day[i]), v2), g = b[0] * 0.3 + b[1] * 0.59 + b[2] * 0.11;
    return mix(b, [g * 0.94, g, g * 1.06], clamp(sev * 2) * v2);
  };
  const dark = (1 - v2) * (0.7 + 0.3 * (1 - v1));
  return { hour, rise, set, el, v1, v2, dark, day: v2, raw, kind, sev, wx, wxId, top: col(0), bot: col(1), clouds: CLOUDS[raw] ?? 0.3, clear: !raw || ["clear-night", "sunny", "partlycloudy"].includes(raw), night: v1 < 0.5 && v2 === 0,
    scrim: Math.min(0.5, sev + 0.26 * (1 - v1) + 0.08 * v1 * (1 - v2)) };
}

/* ------------------------------------------------------------------ the cars */
/* [{ name, home, soc, state: "none"|"plugged"|"charging"|"done", ev (key), cfg }] – the settings' cars, else EV Planner's. */
function carsOf(ctx, c) {
  let evs = [];
  try {
    evs = evCars(ctx);
  } catch (e) {
    evs = [];
  }
  const num = (id) => {
    const s = id ? ctx.st(id)?.state : undefined;
    return BAD.has(s) || !Number.isFinite(+s) ? null : Math.round(+s);
  };
  const list = c.cars?.length ? c.cars : evs.slice(0, 2).map((e) => ({ name: e.name, ev: e.name }));
  return list.map((x) => {
    const ev = evs.find((e) => x.ev && String(e.name).toLowerCase() === String(x.ev).toLowerCase()) || evs.find((e) => x.ev && String(e.name).toLowerCase().includes(String(x.ev).toLowerCase())) || null;
    const ask = (k, d) => {
      const v = x[k] ? holds(ctx, x[k]) : null;
      return v == null ? d : v;
    };
    const home = ask("home", ev?.home ?? true) !== false;
    const charging = ask("charging", !!ev?.charging), plugged = charging || ask("plugged", !!ev?.connected), done = plugged && !charging && ask("done", false);
    const state = !home ? "none" : charging ? "charging" : done ? "done" : plugged ? "plugged" : "none";
    const lockSt = x.lock ? ctx.st(x.lock)?.state : null, garSt = x.garage ? ctx.st(x.garage)?.state : null;
    return { cfg: x, name: x.name, ev: ev?.key || "", home, soc: num(x.soc) ?? ev?.soc ?? null, state, warn: ask("warn", false), locked: BAD.has(lockSt) ? null : lockSt === "locked" || lockSt === "locking", open: BAD.has(garSt) ? null : garSt !== "closed" };
  });
}

/* Snow on the house (0.54): the family's own switch (settings `snow`) when it is on, else Hverdagsro's own "Sne på
   jorden", which counts the snow that has fallen and melted (binary_sensor of this integration, snow.py) */
const autoSnow = (ctx) => Object.values(ctx.hass.entities || {}).find((e) => e.platform === "hverdagsro" && e.translation_key === "snow")?.entity_id || null;
function snowLies(ctx, c) {
  if (c.snow && ctx.st(c.snow)?.state === "on") return true;
  const id = autoSnow(ctx);
  return !!id && ctx.st(id)?.state === "on";
}

/* ------------------------------------------------------------------ the house: one canvas */
/* What is drawn now, in order. Every item is plain data, so the whole list is the key of the picture. */
function drawing(ctx, c, S, cars, occ) {
  const o = [], img = (u, a = 1, light = 0) => okUrl(u) && a > 0 && o.push(["i", okUrl(u), Math.round(a * 20) / 20, light]);
  const base = okUrl(c.night) || okUrl(c.day);
  img(base);
  if (okUrl(c.night)) {
    if (okUrl(c.dusk)) img(c.dusk, S.v1);
    if (okUrl(c.day)) img(c.day, S.v2);
  } else o.push(["f", `rgba(6,9,20,${(0.62 * S.dark).toFixed(2)})`]); // only a day picture: darkened in the evening
  if (okUrl(c.winter) && snowLies(ctx, c)) img(c.winter);
  // 0.74.3: the evening picture lifted a little (screen), so the house is not lost in the dark
  if (S.dark > 0.2) img(okUrl(c.winter) && snowLies(ctx, c) ? c.winter : base, 0.32 * S.dark, 2);
  const L = (c.layers || []).filter((l) => {
    if ((l.when || []).some((w) => holds(ctx, w) !== true)) return false;
    if (l.occasion && (!occ || l.occasion !== occ.key || S.dark < 0.3)) return false;
    return !(l.light && ctx.st(l.light)?.state !== "on");
  });
  const bright = (l) => {
    const b = l.light ? ctx.st(l.light)?.attributes?.brightness : null;
    return b == null ? 1 : clamp(b / 255, 0.08, 1);
  };
  for (const l of L) if (l.at === "back") img(l.url);
  // 0.74.3: a little lighter than before (the owner: the house was a bit dark)
  o.push(["g", (S.scrim * 0.72).toFixed(2), Math.min(0.55, S.scrim * 0.72 + 0.12 * (1 - S.v1)).toFixed(2)]);
  for (const l of L) if (l.at === "light") img(l.url, bright(l), 1);
  for (const k of cars) if (k.home) img(k.cfg.image);
  for (const k of cars) if (k.home && k.state !== "none") img(k.state === "charging" ? k.cfg.image_charging || k.cfg.image_plugged : k.cfg.image_plugged);
  for (const l of L) if (l.at === "mid" || !l.at) img(l.url, bright(l));
  o.push(["f", `rgba(0,0,0,${(S.scrim * 0.3).toFixed(2)})`]);
  for (const w of c.windows || []) {
    let col = [255, 190, 120], I = 0, lit = false;
    try {
      const r = roomNow(ctx, w.room);
      if (r?.lit) {
        // the room's lamps: the colour weighted by brightness, the light of all of them together
        let sw = 0, m = [0, 0, 0], off = 1;
        for (const l of r.L) if (l.s === 1) {
          const b = l.b ?? 0.8;
          m = m.map((v, i) => v + l.c[i] * b);
          sw += b;
          off *= 1 - b * 0.9;
        }
        if (sw) (col = m.map((v) => v / sw)), (I = 1 - off), (lit = true);
      }
    } catch (e) {
      /* the room is gone */
    }
    o.push(["w", w.box, w.path || "", w.lamp || [0.5, 0.25], lit ? col.map((v) => Math.round(v / 8) * 8) : null, Math.round(I * 10) / 10, Math.round(S.dark * 20) / 20]);
  }
  for (const l of L) if (l.at === "front") img(l.url, l.light ? bright(l) : /alarm/.test((l.when || []).map((w) => w.entity).join()) ? 0.35 : 1, l.light || l.occasion || !/alarm/.test((l.when || []).map((w) => w.entity).join()) ? 1 : 0);
  return o;
}
function paintWindow(g, [, box, path, lamp, col, I, dark]) {
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0;
  let P;
  try {
    P = path ? new Path2D(path) : null;
  } catch (e) {
    P = null;
  }
  if (!P) {
    P = new Path2D();
    P.rect(x0, y0, w, h);
  }
  if (!col) {
    // off: a dark pane with a little of the sky in it
    const f = g.createLinearGradient(0, y0, 0, y1);
    f.addColorStop(0, "rgba(58,74,110,.85)");
    f.addColorStop(0.35, "rgba(18,26,44,.92)");
    f.addColorStop(1, "rgba(8,12,22,.95)");
    g.globalAlpha = dark * 0.8;
    g.fillStyle = f;
    g.fill(P);
    g.globalAlpha = 1;
    return;
  }
  const spill = (cx, cy, rx, ry, a) => {
    g.save();
    g.translate(cx, cy);
    g.scale(rx, ry);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    r.addColorStop(0, rgb(col, 0.7));
    r.addColorStop(0.55, rgb(col, 0.22));
    r.addColorStop(1, rgb(col, 0));
    g.globalAlpha = a;
    g.fillStyle = r;
    g.beginPath();
    g.arc(0, 0, 1, 0, 7);
    g.fill();
    g.restore();
  };
  const sp = dark * (0.35 + 0.5 * I);
  spill(x0 + w / 2, y0 + h * 0.45, w * 0.62 + 10, h * 0.7 + 6, sp * 0.55); // on the wall
  spill(x0 + w / 2, y1 + 10, w * 0.75 + 18, 16 + 18 * I, sp); // on the ground
  const cx = x0 + w * lamp[0], cy = y0 + h * lamp[1], f = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.95);
  f.addColorStop(0, rgb(mix(col, [255, 255, 255], 0.55)));
  f.addColorStop(0.45, rgb(col));
  f.addColorStop(1, rgb(col.map((v) => v * 0.55)));
  g.globalAlpha = (0.35 + 0.65 * dark) * (0.6 + 0.4 * I);
  g.fillStyle = f;
  g.fill(P);
  const s = g.createLinearGradient(x0, y0, x1, y1);
  s.addColorStop(0.42, "rgba(255,255,255,0)");
  s.addColorStop(0.5, "rgba(255,255,255,.16)");
  s.addColorStop(0.6, "rgba(255,255,255,0)");
  g.fillStyle = s;
  g.fill(P);
  g.globalAlpha = 1;
}
const PIC = { sig: "", want: null, busy: false };
async function paintHouse(size, list) {
  const sig = JSON.stringify([size, list]);
  PIC.want = { sig, size, list };
  if (PIC.busy || PIC.sig === sig) return;
  PIC.busy = true;
  try {
    while (PIC.want && PIC.sig !== PIC.want.sig) {
      const job = PIC.want, [w, h] = job.size, k = Math.min(1, 1400 / w);
      const cv = Object.assign(document.createElement("canvas"), { width: Math.round(w * k), height: Math.round(h * k) }), g = cv.getContext("2d");
      g.scale(cv.width / w, cv.height / h);
      let got = 0;
      for (const it of job.list) {
        if (PIC.want !== job && PIC.want.sig !== job.sig) break; // a newer picture is wanted already
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
        if (it[0] === "i") {
          const im = await loadImg(it[1]);
          if (!im) continue;
          got++;
          g.globalAlpha = it[2];
          if (it[3]) g.globalCompositeOperation = it[3] === 2 ? "screen" : "lighten";
          g.drawImage(im, 0, 0, w, h);
        } else if (it[0] === "f") {
          // 0.63.5: tints only darken the house itself; a transparent sky in the picture stays transparent
          g.globalCompositeOperation = "source-atop";
          g.fillStyle = it[1];
          g.fillRect(0, 0, w, h);
        } else if (it[0] === "g") {
          g.globalCompositeOperation = "source-atop";
          const f = g.createLinearGradient(0, 0, 0, h);
          f.addColorStop(0.4, `rgba(0,0,0,${it[1]})`);
          f.addColorStop(1, `rgba(0,0,0,${it[2]})`);
          g.fillStyle = f;
          g.fillRect(0, 0, w, h);
        } else if (it[0] === "w") paintWindow(g, it);
        else if (it[0] === "m") {
          // 0.63.0: the picture's own sky away (the living sky shows through)
          const k = skyline(it[1]);
          if (k?.mask) {
            g.globalCompositeOperation = "destination-in";
            g.drawImage(k.mask, 0, 0, w, h);
          }
        }
      }
      if (PIC.want.sig !== job.sig) continue;
      PIC.sig = job.sig;
      const box = FRONT.ctx?.$?.("hf");
      const now = box?.querySelector("[data-hf-cv]"), old = box?.querySelector("[data-hf-old]");
      if (!now) break;
      if (!got) continue;
      // the picture before this one fades out over the new one
      const fade = now.width === cv.width && now._drawn && !reduced();
      if (fade && old) {
        old.width = now.width;
        old.height = now.height;
        old.getContext("2d").drawImage(now, 0, 0);
        old.style.transition = "none";
        old.style.opacity = "1";
      }
      now.width = cv.width;
      now.height = cv.height;
      now.getContext("2d").drawImage(cv, 0, 0);
      now._drawn = true;
      box.classList.add("drawn");
      if (fade && old) {
        void old.offsetWidth;
        old.style.transition = "opacity 1.1s ease";
        old.style.opacity = "0";
      }
    }
  } finally {
    PIC.busy = false;
  }
}

/* ------------------------------------------------------------------ where things are */
/* The house and the top of the page for a width: as the prototype's 390 (phone) and 1280 (tablet, PC). */
function geometry(W, mode, size, wide) {
  const ratio = size[1] / size[0], ar = Math.min(ratio, 0.46);
  // 0.59: on a big screen the picture fills the top's whole width, as on a phone. The page's top shows a band of the
  // house's front (a little more from above than below); Hjem shows the whole picture, cropped from the top first
  // when the screen is low, so the cars stay.
  if (wide) {
    const w = W, h = W * ar;
    if (mode === "sub") {
      const HF = Math.round(Math.min(300, h));
      return { HF, w, h, l: 0, t: (HF - h) * 0.45, side: false, full: true };
    }
    // at least the old height (the greeting, the weather and the family have their places in it); a low picture
    // stands on the top's bottom edge with the sky above it
    const HF = Math.round(Math.max(530, Math.min(h * 0.96, innerHeight * 0.7)));
    return { HF, w, h, l: 0, t: h < HF ? HF - h : (HF - h) * 0.75, side: false, full: true };
  }
  if (mode === "sub") {
    const w = Math.min((W * 440) / 390, 620);
    return { HF: 224, w, h: w * ar, l: w > W ? (-W * 25) / 390 : (W - w) / 2, t: 70, side: w <= W };
  }
  const w = Math.min((W * 450) / 390, 660), h = w * ar;
  return { HF: Math.round(322 + h + 21), w, h, l: w > W ? (-W * 50) / 390 : (W - w) / 2, t: 322, side: w <= W };
}

/* ------------------------------------------------------------------ the sky, the weather */
function skyHtml(S, W, G, mode, wide, occ, live) {
  let h = "";
  if (live) return h; // the living sky draws the stars, the clouds and the real moon
  const maxY = mode === "sub" ? 60 : wide ? 160 : 260;
  if (S.night && S.clear) {
    const r = rnd(11), n = mode === "sub" ? 14 : wide ? 70 : 34;
    for (let i = 0; i < n; i++) {
      const s = r() < 0.15 ? 2.4 : 1.4;
      h += `<i class="hf-star" style="left:${(r() * 100).toFixed(1)}%;top:${Math.round(8 + r() * maxY)}px;width:${s}px;height:${s}px;animation-delay:-${(r() * 5).toFixed(1)}s;animation-duration:${(3.5 + r() * 3).toFixed(1)}s"></i>`;
    }
  }
  if (mode === "home") {
    const r = rnd(23), n = wide ? 7 : 4, col = S.day > 0.5 ? "255,255,255" : S.v1 > 0.5 ? "235,238,245" : "150,160,200";
    for (let i = 0; i < n; i++) {
      const w = (wide ? 260 : 190) + r() * 160, hh = w * 0.46;
      h += `<i class="hf-cloud${i % 2 ? " b" : ""}" style="left:${Math.round(-60 + r() * (W - 40))}px;top:${Math.round(10 + r() * (wide ? 140 : 220))}px;width:${Math.round(w)}px;height:${Math.round(hh)}px;background:radial-gradient(closest-side,rgba(${col},${(S.clouds * 0.42).toFixed(2)}),rgba(${col},${(S.clouds * 0.2).toFixed(2)}) 45%,rgba(${col},0))"></i>`;
    }
    // 0.55: the occasion's figures (hv-husfront-sky.js): the moon behind the house
    if (occ) h += skyDeco(occ.key, { W, t: G.t, wide, dark: S.dark }).back;
  }
  return h;
}
function fallHtml(S, wide, occ, G, W, live) {
  // the occasion's figures over the house (Santa, the witch, bats, fireworks, balloons)
  let h = occ ? skyDeco(occ.key, { W, t: G.t, wide, dark: S.dark }).front : "";
  // 0.63.4: rain and snow fall in front of the house too (the living sky draws them behind it)
  if (S.kind === "rain") {
    const r = rnd(7), n = wide ? 91 : 53;
    for (let i = 0; i < n; i++) h += `<i class="hf-drop" style="left:${(r() * 100).toFixed(1)}%;height:${Math.round(12 + r() * 10)}px;opacity:${(0.25 + r() * 0.35).toFixed(2)};animation-duration:${(0.75 + r() * 0.45).toFixed(2)}s;animation-delay:-${(r() * 2).toFixed(2)}s"></i>`;
  } else if (S.kind === "snow") {
    const r = rnd(7), n = wide ? 104 : 60;
    for (let i = 0; i < n; i++) {
      const s = (2 + r() * 3).toFixed(1);
      h += `<i class="hf-flake" style="left:${(r() * 100).toFixed(1)}%;width:${s}px;height:${s}px;opacity:${(0.5 + r() * 0.45).toFixed(2)};animation-duration:${(7 + r() * 6).toFixed(1)}s;animation-delay:-${(r() * 12).toFixed(1)}s"></i>`;
    }
  }
  return h;
}
/* ------------------------------------------------------------------ over the house: cables, occasions, what can be tapped */
const CAR_COL = { plugged: "#4FC3F7", charging: "#4ADE80", done: "#34D399" };
/* 0.74.3: a cable drawn as straight pieces (M x y L x y …) hangs as one soft curve: the small zigzags of the drawing
   are taken out (Ramer–Douglas–Peucker, 4 px) and the rest is drawn through as a Catmull-Rom curve. Paths with
   curves of their own are kept as they are. */
export function softCable(d) {
  if (!/^\s*M[\d\s.,-]+(L[\d\s.,-]+)+$/i.test(d || "")) return d;
  const n = (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number), P = [];
  for (let i = 0; i + 1 < n.length; i += 2) P.push([n[i], n[i + 1]]);
  if (P.length < 3) return d;
  const keep = (a, b) => {
    let far = -1, at = -1;
    const [x1, y1] = P[a], [x2, y2] = P[b], L = Math.hypot(x2 - x1, y2 - y1) || 1;
    for (let i = a + 1; i < b; i++) {
      const dd = Math.abs((y2 - y1) * P[i][0] - (x2 - x1) * P[i][1] + x2 * y1 - y2 * x1) / L;
      if (dd > far) (far = dd), (at = i);
    }
    return far > 4 ? [...keep(a, at), ...keep(at, b).slice(1)] : [P[a], P[b]];
  };
  const Q = keep(0, P.length - 1), f = (v) => Math.round(v * 10) / 10;
  if (Q.length < 3) return `M${f(Q[0][0])} ${f(Q[0][1])} L${f(Q[1][0])} ${f(Q[1][1])}`;
  let out = `M${f(Q[0][0])} ${f(Q[0][1])}`;
  for (let i = 0; i < Q.length - 1; i++) {
    const p0 = Q[i - 1] || Q[i], p1 = Q[i], p2 = Q[i + 1], p3 = Q[i + 2] || p2;
    out += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return out;
}
function cableSvg(c, cars) {
  return cars
    .filter((k) => k.state !== "none" && k.cfg.cable)
    .map((k) => {
      const col = CAR_COL[k.state], d = esc(softCable(k.cfg.cable)), p = k.cfg.port;
      const line = (w, o, cls = "", st = col) => `<path${cls ? ` class="${cls}"` : ""} d="${d}" fill="none" stroke="${st}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${o}"/>`;
      return `<g>${line(12, 0.28)}${line(4, 0.9)}${k.state === "charging" ? line(3, 1, "hf-flow", "#ECFFF2") : ""}${p ? `<circle${k.state === "charging" ? ' class="hf-pulse"' : ""} cx="${p[0]}" cy="${p[1]}" r="11" fill="${col}" opacity=".45"/><circle cx="${p[0]}" cy="${p[1]}" r="4" fill="#fff"/>` : ""}</g>`;
    })
    .join("");
}
function hotHtml(ctx, c, cars, size) {
  const [w, h] = size, pc = (v, of) => `${((v / of) * 100).toFixed(2)}%`;
  const box = (b) => `left:${pc((b[0] + b[2]) / 2, w)};top:${pc((b[1] + b[3]) / 2, h)};width:${pc(b[2] - b[0], w)};height:${pc(b[3] - b[1], h)}`;
  let out = "";
  // the cars and the garages first, the windows last (they are the small ones and win where they meet)
  cars.forEach((k, i) => {
    if (k.cfg.garage && k.cfg.garage_box) out += `<button class="hf-b" style="${box(k.cfg.garage_box)}" data-act="hf-garage" data-i="${i}" aria-label="${esc(garageWord(ctx, k))}"></button>`;
  });
  cars.forEach((k, i) => {
    if (k.home && k.cfg.box) out += `<button class="hf-b" style="${box(k.cfg.box)}" data-act="hf-car" data-i="${i}" aria-label="${esc(carWord(ctx, k))}"></button>`;
  });
  (c.spots || []).forEach((s, i) => (out += `<button class="hf-b" style="${box(s.box)}" data-act="hf-spot" data-i="${i}" aria-label="${esc(s.name || ctx.t(s.act === "waste" ? "Skrald" : s.act === "alarm" ? "Alarm" : "Lys"))}"></button>`));
  for (const x of c.windows || []) {
    const r = K.allRooms(ctx).find((q) => q.id === x.room);
    if (r) out += `<button class="hf-b" style="${box(x.box)}" data-act="hf-window" data-id="${esc(x.room)}" aria-label="${esc(ctx.t("Lyset i {room}", { room: r.name }))}"></button>`;
  }
  // how much is in the cars that are plugged in
  cars.forEach((k) => {
    if (k.state === "none" || !k.cfg.badge || k.soc == null) return;
    const col = CAR_COL[k.state], C = 2 * Math.PI * 7;
    out += `<span class="hf-badge${k.state === "charging" ? " hf-pulse" : ""}" style="left:${pc(k.cfg.badge[0], w)};top:${pc(k.cfg.badge[1], h)};--c:${col}"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="2.4"/><circle cx="9" cy="9" r="7" fill="none" stroke="${col}" stroke-width="2.4" stroke-dasharray="${((C * k.soc) / 100).toFixed(1)} ${C.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 9 9)"/></svg>${ic(D[k.state], 12, 2.6)}<b class="num">${k.soc} %</b></span>`;
  });
  return out;
}
const carState = (ctx, k) => (!k.home ? ctx.t("Væk") : ctx.t({ none: "Hjemme", plugged: "Sat til", charging: "Lader", done: "Opladt" }[k.state]));
const carWord = (ctx, k) => `${k.name}: ${carState(ctx, k)}${k.soc == null ? "" : `, ${k.soc} %`}${k.warn ? `. ${ctx.t("Advarsel fra bilen")}` : ""}`;
const garageWord = (ctx, k) => `${ctx.name(k.cfg.garage)}: ${k.open ? ctx.t("åben. Tryk for at lukke") : ctx.t("lukket. Tryk for at åbne")}`;
function carsHtml(ctx, cars) {
  return cars
    .map((k, i) => {
      const st = !k.home ? "away" : k.state;
      return `<div class="hf-car ${st}">${k.soc == null ? "" : `<span class="hf-fill" style="width:${k.soc}%"></span>`}${
        k.locked == null ? "" : `<button class="hf-cl${k.locked ? "" : " un"}" data-act="hf-lock" data-i="${i}" aria-pressed="${k.locked}" aria-label="${esc(`${k.name}: ${k.locked ? ctx.t("låst. Tryk for at låse op") : ctx.t("ulåst. Tryk for at låse")}`)}">${ic(k.locked ? D.lock : D.unlock, 19, 2.2)}</button>`
      }<button class="hf-cm" data-act="hf-car" data-i="${i}" aria-label="${esc(carWord(ctx, k))}"><b><span class="hf-cn">${esc(k.name)}</span>${k.warn ? "<i></i>" : ""}</b><small class="num">${ic(D[st === "none" ? "home" : st], 11, 2.4)}${esc(carState(ctx, k))}${k.soc == null ? "" : ` ${k.soc}%`}</small></button>${
        k.open == null ? "" : `<button class="hf-cg${k.open ? " open" : ""}" data-act="hf-garage" data-i="${i}" aria-pressed="${k.open}" aria-label="${esc(garageWord(ctx, k))}">${ic(k.open ? D.garageOpen : D.garage, 20, 1.9)}</button>`
      }</div>`;
    })
    .join("");
}

/* ------------------------------------------------------------------ the top's words */
const WXT = { "clear-night": "Klart", sunny: "Sol", partlycloudy: "Delvis skyet", cloudy: "Skyet", fog: "Tåge", rainy: "Regn", pouring: "Kraftig regn", snowy: "Sne", "snowy-rainy": "Slud", windy: "Blæsende", "windy-variant": "Blæsende", lightning: "Torden", "lightning-rainy": "Torden", hail: "Hagl", exceptional: "Usædvanligt vejr" };
const WXI = { rain: "rain", snow: "snow", cloudy: "cloudy", partly: "partly", sun: "sun" };
const wxIcon = (S) => (S.kind === "sun" && S.night ? ic(D.moon, 30, 1.9) : svg(WXI[S.kind] || "partly"));
function weatherHtml(ctx, panel, S) {
  if (!S.wx || BAD.has(S.wx.state)) return "";
  const t = S.wx.attributes.temperature, d = (panel._forecast?.daily || [])[0];
  const range = d && d.temperature != null ? `${Math.round(d.templow ?? d.temperature)}–${Math.round(d.temperature)}°` : "";
  const word = ctx.t(WXT[S.raw] || "Vejret");
  return `<button class="hf-wx" data-act="hf-wx" aria-label="${esc(`${ctx.t("Vejret")}: ${word}${t == null ? "" : `, ${Math.round(t)}°`}. ${ctx.t("Åbn vejrudsigten")}`)}"><span class="hf-wxt">${wxIcon(S)}${t == null ? "" : `<b class="num">${Math.round(t)}°</b>`}</span><span class="hf-wxs num">${esc([word, range].filter(Boolean).join(" · "))}</span></button>`;
}
function familyHtml(ctx) {
  const list = ctx.members().map((m) => ({ m, home: pres(ctx, m).home !== false }));
  if (!list.length) return "";
  list.sort((a, b) => b.home - a.home);
  const n = list.filter((x) => x.home).length;
  return `<div class="hf-fam" role="group" aria-label="${esc(list.map((x) => `${x.m.name}: ${x.home ? ctx.t("hjemme") : ctx.t("ude")}`).join(", "))}">${list.slice(0, 7).map((x) => `<span class="${x.home ? "in" : "out"}" title="${esc(x.m.name)}">${ctx.avatar(x.m.id)}</span>`).join("")}<em class="num">${esc(ctx.t("{n} hjemme", { n }))}</em></div>`;
}
/* The advent wreath: the candles that are lit on Sunday so far (while Christmas is decorated for). */
function advent(now) {
  const eve = new Date(now.getFullYear(), 11, 24), fourth = new Date(eve);
  fourth.setDate(24 - eve.getDay());
  const t0 = startOfDay(now);
  let n = 0;
  for (let i = 0; i < 4; i++) {
    const d = new Date(fourth);
    d.setDate(fourth.getDate() - 21 + i * 7);
    if (t0 >= d) n++;
  }
  return n && t0 <= eve ? n : 0;
}
function chipsHtml(ctx, panel) {
  const decor = panel._decor?.() || [];
  const out = [];
  const n = decor.some((d) => d.key === "jul") ? advent(new Date()) : 0;
  if (n)
    out.push(`<span class="hf-chip hf-adv"><span class="hf-candles" aria-hidden="true">${[8, 10, 12, 13].map((h, i) => `<i class="${i < n ? "on" : ""}" style="height:${i < n ? h + (n - 1) * 0 : 13}px">${i < n ? "<u></u>" : ""}</i>`).join("")}</span>${esc(ctx.t("{n}. advent", { n }))}</span>`);
  const waste = (panel._wasteList?.() || []).filter((w) => w.days <= 1);
  if (waste.length) {
    const d = waste[0].days;
    out.push(`<button class="hf-chip" data-act="hf-waste">${ic(D.bin, 16)}${esc(`${waste.filter((w) => w.days === d).map((w) => w.name).join(" + ")} ${d ? ctx.t("i morgen") : ctx.t("i dag")}`)}</button>`);
  }
  return `<div class="line hf-chips">${out.slice(0, 1).join("")}${panel._decorChip()}${out.slice(1).join("")}${panel._dinnerChip()}</div>`;
}

/* ------------------------------------------------------------------ the pages (D): their colour and what matters now */
const PAGE = { sikkerhed: "#2FB57A", kalender: "#4F8DFF", opgaver: "#8B7CFF", madplan: "#FF8A5C", lister: "#F5A524", musik: "#B05CFF", shop: "#F472B6", onsker: "#F472B6", skema: "#34C38F", person: "#8B7CFF" };
// pages that are their own whole screen (the house builder, the game, the guide) keep the thin top
const OWN = new Set(["husbygger", "vaerelse", "guide", "tavle", "hvem", "ikke-klar"]);
function pageChips(ctx, panel, view) {
  const t = ctx.t, out = [];
  const dot = (txt) => out.push(`<span class="hf-chip"><i class="hf-dot"></i>${esc(txt)}</span>`);
  const icon = (d, txt, warn) => out.push(`<span class="hf-chip${warn ? " warn" : ""}">${ic(d, 16, 2.2)}${esc(txt)}</span>`);
  try {
    if (view === "sikkerhed") {
      const al = alarmState(ctx);
      if (al) dot(alarmLabel(ctx, al)[0]);
      const n = openCount(ctx);
      if (n) icon(D.warn, n === 1 ? t("1 åben") : t("{n} åbne", { n }), true);
    } else if (view === "kalender") {
      const now = new Date(), next = (panel._todayEvents?.() || []).filter((e) => !e.allDay && e.start > now && startOfDay(e.start).getTime() === startOfDay(now).getTime()).sort((a, b) => a.start - b.start)[0];
      dot(next ? `${next.title} ${ctx.fmt.time(next.start)}` : t("Ikke mere i dag"));
    } else if (view === "opgaver") {
      const x = tasksNow(ctx);
      if (x.total) dot(t("{n} af {m} klaret", { n: x.done, m: x.total }));
    } else if (view === "madplan") {
      const dn = dinnerOn(mealsFor(ctx, 2), startOfDay(new Date()));
      if (dn?.title) dot(dn.title);
    } else if (view === "lister") {
      const id = (ctx.data.settings.todo || [])[0], n = id ? Number(ctx.st(id)?.state) : NaN;
      if (n > 0) dot(`${n} · ${ctx.name(id)}`);
    } else if (view === "musik") {
      const p = (ctx.data.settings.media || []).map((id) => ctx.st(id)).find((s) => s?.state === "playing");
      if (p?.attributes?.media_title) icon(D.music, p.attributes.media_title);
    } else if (view === "person") {
      const m = ctx.member(ctx.arg);
      if (m) dot(pres(ctx, m).txt);
    }
  } catch (e) {
    /* a chip is never worth a broken page */
  }
  return out.join("");
}
function tasksNow(ctx) {
  let done = 0, total = 0;
  for (const m of ctx.members())
    for (const x of ctx.missionsOn(m)) {
      total++;
      if (`${x.id}:${m.id}` in (ctx.data.done_today || {})) done++;
    }
  return { done, total };
}

/* ------------------------------------------------------------------ the first cards of Hjem: the price, dinner, tasks */
function cardsHtml(ctx) {
  const t = ctx.t;
  let h = "";
  const hrs = ctx.on("energy") ? dayAhead(ctx) : [];
  if (hrs.length) {
    const now = Date.now(), q = priceSlots(ctx).find((s) => s.kind === "day" && +s.at <= now && now < +s.end), p0 = q ? q.p : hrs[0].p;
    const kr = (v) => Number(v).toFixed(2).replace(".", ctx.lang() === "da" ? "," : ".");
    const mx = Math.max(...hrs.map((x) => x.p)), mn = Math.min(...hrs.map((x) => x.p)), low = hrs.reduce((a, b) => (b.p < a.p ? b : a));
    const bars = hrs
      .map((x, i) => {
        const l = (x.p - mn) / (mx - mn || 1), c = l < 0.3 ? "#2FB57A" : l < 0.62 ? "#F5A524" : "#F2654A";
        return `<i${i ? "" : ' class="now"'} style="height:${Math.round(15 + l * 85)}%;background:${c};--b:${c}"></i>`;
      })
      .join("");
    h += `<button class="hf-card el" data-act="en-price" aria-label="${esc(t("Åbn elprisen"))}"><span class="hf-elr"><span><em>${esc(t("El nu"))}</em><b class="num">${kr(p0)}<small> kr</small></b></span><span class="hf-bars" aria-hidden="true">${bars}</span></span><span class="hf-low num">${esc(t("Billigst kl. {t} · {p} kr", { t: pad(Math.floor(low.h) % 24), p: kr(low.p) }))}</span></button>`;
  }
  if (ctx.on("meals") && ctx.data.settings.meals_calendar) {
    const dn = dinnerOn(mealsFor(ctx, 2), startOfDay(new Date()));
    h += `<button class="hf-card" data-go="madplan"><span class="hf-ci" style="--c:#FF8A5C">${ic("M4 11h16v2.5a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z M2.5 11h19 M9 7.5c0-1 1-1 1-2 M14 7.5c0-1 1-1 1-2", 22, 1.9)}</span><span class="hf-ct"><em>${esc(t("Aftensmad"))}</em><strong>${esc(dn?.title || t("Ikke planlagt"))}</strong></span></button>`;
  }
  if (ctx.on("missions")) {
    const x = tasksNow(ctx);
    if (x.total)
      h += `<button class="hf-card" data-go="opgaver"><span class="hf-ci" style="--c:var(--violet)">${ic("M10 6h10 M10 12h10 M10 18h10 M4 6l1 1 2-2 M4 12l1 1 2-2 M4 18l1 1 2-2", 22, 1.9)}</span><span class="hf-ct"><em>${esc(t("Opgaver"))}</em><strong class="hf-dots${x.total > 4 ? " many" : ""}">${x.total <= 6 ? Array.from({ length: x.total }, (_, i) => `<i class="${i < x.done ? "on" : ""}"></i>`).join("") : ""}<span class="num">${x.done}/${x.total}</span></strong></span></button>`;
  }
  return h;
}

/* ------------------------------------------------------------------ the top of the page */
const put = (el, key, html, patch = false) => {
  if (!el || FRONT.keys[key] === html) return;
  if (key === "info" && FRONT.slide) return; // a lock or garage is being slid: drawn again when it is let go
  if (patch && el.firstElementChild) morph(el, html);
  else el.innerHTML = html;
  FRONT.keys[key] = html;
};
/* Called by the panel whenever its header is drawn. Returns the mode: "home" (the house is the page's top), "sub"
   (the house lies behind the top of the page) or "" (no picture, or a page with a top of its own). */
function header(panel, { big }) {
  const ctx = panel.ctx, app = ctx.$("app"), box = ctx.$("hf");
  if (!app || !box) return "";
  // 0.58: the family can choose the drawn house or the sky alone at the top (Husbygger › Oversigt)
  const top = ctx.data?.settings?.show?.top;
  const c = top && top !== "front" ? null : on(ctx), size = c && sizeOf(c);
  const mode = !c || !size || !ctx.data.setup_done || app.classList.contains("bleed") ? "" : big ? "home" : OWN.has(ctx.view) ? "" : "sub";
  app.classList.toggle("hf", !!mode);
  app.classList.toggle("hf-home", mode === "home");
  app.classList.toggle("hf-sub", mode === "sub");
  box.hidden = !mode && !box._leaving;
  ctx.$("hf-info").hidden = !mode;
  ctx.$("hf-back").hidden = mode !== "sub";
  FRONT.mode = mode;
  // 0.58.1: a page without the house (a page with its own top) must not keep the big-screen look of the last one
  if (!mode) {
    app.classList.remove("hf-wide", "hf-menu", "hf-scrolled", "hf-full");
    return "";
  }
  if (FRONT.box !== box) {
    // a new panel element (Home Assistant left the panel and came back): nothing is drawn in it yet
    FRONT.ro?.disconnect();
    Object.assign(FRONT, { box, ro: null, keys: {} });
    PIC.sig = "";
  }
  Object.assign(FRONT, { ctx, panel });
  if (panel.shadowRoot && !SLID.has(panel.shadowRoot)) {
    SLID.add(panel.shadowRoot);
    bindSlide(panel.shadowRoot);
  }
  const hero = ctx.$("hero"), W = Math.round(hero.clientWidth || innerWidth), wide = innerWidth > 860 && W >= 700;
  app.classList.toggle("hf-wide", wide);
  app.classList.toggle("hf-menu", !ctx.$("menu-btn").hidden);
  if (!FRONT.ro && typeof ResizeObserver === "function") {
    FRONT.ro = new ResizeObserver(() => FRONT.mode && Math.abs((hero.clientWidth || 0) - FRONT.W) > 1 && FRONT.panel._header());
    FRONT.ro.observe(hero);
    panel.addEventListener("scroll", () => app.classList.toggle("hf-scrolled", !!FRONT.mode && panel.scrollTop > (hero.offsetHeight || 0) - 76), { passive: true });
  }
  FRONT.W = W;
  const G = geometry(W, mode, size, wide), S = scene(ctx, c);
  const occAll = panel._decor?.() || [], occ = occAll.find((d) => PYNT.has(d.key)) || null;
  const cars = carsOf(ctx, c);
  FRONT.cars = cars;
  const page = PAGE[ctx.view] || (ctx.view === "person" && ctx.member(ctx.arg)?.color) || "#8B7CFF";
  app.style.setProperty("--hf-h", `${G.HF}px`);
  app.classList.toggle("hf-full", !!G.full);
  if (!box.firstElementChild)
    box.innerHTML = `<div class="hf-sky" id="hf-sky"><canvas class="hf-live" id="hf-live" aria-hidden="true"></canvas><div id="hf-skyin"></div></div><div class="hf-in"><div class="hf-house" id="hf-house"><div class="hf-frame" id="hf-frame"><canvas class="hf-cv" data-hf-cv width="2" height="2"></canvas><canvas class="hf-cv" data-hf-old width="2" height="2" style="opacity:0"></canvas><span class="hf-blend"></span><svg class="hf-svg" viewBox="0 0 ${size[0]} ${size[1]}" preserveAspectRatio="none" aria-hidden="true" id="hf-cable"></svg><div id="hf-hot"></div></div></div><div class="hf-pynt" aria-hidden="true"><div class="hf-frame"><div class="hfp-layer" id="hf-deco"></div></div></div><span class="hf-tint"></span><div class="hf-fall" id="hf-fall" aria-hidden="true"></div><span class="hf-scrim"></span><span class="hf-fade"></span></div>`;
  const st = box.style;
  for (const [k, v] of [["--hf-l", `${G.l.toFixed(1)}px`], ["--hf-t", `${G.t.toFixed(1)}px`], ["--hf-w", `${G.w.toFixed(1)}px`], ["--hf-hh", `${G.h.toFixed(1)}px`], ["--hf-ar", `${size[0]} / ${size[1]}`], ["--hf-top", rgb(S.top)], ["--hf-mid", rgb(mix(S.top, S.bot, 0.55))], ["--hf-bot", rgb(S.bot)], ["--hf-bot0", rgb(S.bot, 0)], ["--hf-sc", S.day > 0.5 ? ".42" : ".28"], ["--hf-page", page]]) if (st.getPropertyValue(k) !== v) st.setProperty(k, v);
  app.style.setProperty("--hf-page", page);
  app.style.setProperty("--hf-l", `${G.l.toFixed(1)}px`);
  app.style.setProperty("--hf-w", `${G.w.toFixed(1)}px`);
  box.classList.toggle("side", !!G.side);
  box.classList.toggle("sub", mode === "sub");
  // 0.63.0: the living sky on Hjem, the picture's own sky cut away (its lowest sky row is the sky's horizon)
  const cutUrl = okUrl(c.day) || okUrl(c.night);
  let live = false, cut = null;
  // 0.74.3: the sub pages' top has the same living sky (the owner: the clouds were gone under the page's title)
  if (mode === "home" || mode === "sub") {
    cut = skyline(cutUrl, () => FRONT.mode && FRONT.panel?._header?.());
    const cv = ctx.$("hf-live"), H = cv?.clientHeight || 0;
    const hz = H ? clamp((H - G.HF + G.t + (cut ? cut.low : 0) * G.h) / H, 0.25, 0.97) : 0.6;
    live = headerSky(cv, ctx, hz);
  }
  box.classList.toggle("live", live);
  box.classList.toggle("cut", live && !!cut);
  put(ctx.$("hf-skyin"), "sky", skyHtml(S, W, G, mode, wide, occ, live));
  put(ctx.$("hf-fall"), "fall", mode === "home" ? fallHtml(S, wide, occ, G, W, live) : "");
  put(ctx.$("hf-cable"), "cable", cableSvg(c, cars));
  // 0.55: the occasion on the house and in the garden, in the picture's own pixels, scaled to the house. The flag flies
  // on the day from 8 to sunset, the bonfire burns on the evening.
  const deco = ctx.$("hf-deco"), today = !!occ && occ.d0 <= 0 && !occ.past;
  const k = G.w / size[0], seen = [Math.max(0, -G.l / k), Math.min(size[0], (W - G.l) / k)].map(Math.round);
  put(deco, "deco", occ ? pyntHtml(occ.key, { ...c, size }, { lit: S.dark >= 0.35, flag: today && S.hour >= 8 && S.el > -0.83, fire: today && S.dark >= 0.35, seen }) : "");
  const dk = `width:${size[0]}px;height:${size[1]}px;transform:scale(${k.toFixed(5)})`;
  if (deco.style.cssText !== dk) deco.style.cssText = dk;
  const parent = !ctx.isKid;
  put(ctx.$("hf-hot"), "hot", mode === "home" && parent ? hotHtml(ctx, c, cars, size) : "", true);
  const list = drawing(ctx, c, S, cars, occ);
  if (live && cut?.mask) list.push(["m", cutUrl]);
  paintHouse(size, list);
  // the words
  const info = ctx.$("hf-info");
  if (mode === "home") put(info, "info", `${weatherHtml(ctx, panel, S)}${familyHtml(ctx)}${parent && cars.length ? `<div class="hf-cars">${carsHtml(ctx, cars)}</div>` : ""}`, true);
  else put(info, "info", `<div class="hf-head"><h1>${esc(panel._miniTitle())}</h1><div class="hf-chips">${pageChips(ctx, panel, ctx.view)}</div></div>`, true);
  const bk = ctx.$("hf-back");
  if (!bk.firstElementChild) bk.innerHTML = ic(D.back, 22, 2.4);
  bk.setAttribute("aria-label", ctx.t("Tilbage til forsiden"));
  return mode;
}

/* The day's occasion greets in the greeting's place ("Glædelig jul"), on the day itself. */
function dayGreeting(ctx, panel) {
  const e = (panel._decor?.() || [])[0];
  // the evening of 4 May is quiet: the candles say it
  if (!e || e.past || e.d0 > 0 || e.key === "maj4") return "";
  const o = occasions(ctx.data.settings, ctx.data.family).find((x) => x[0] === e.key);
  if (!o) return "";
  return e.key === "fodselsdag" ? [ctx.t("Tillykke"), ctx.member(e.who)?.name].filter(Boolean).join(", ") : ctx.t(o[6]);
}

/* ------------------------------------------------------------------ the weather, when it is tapped */
function weatherSheet(ctx, panel) {
  const t = ctx.t, f = panel._forecast || {}, now = Date.now();
  const hours = (f.hourly || []).filter((x) => +new Date(x.datetime) > now - 3600e3).slice(0, 24);
  const days = (f.daily || []).slice(0, 7);
  const lo = Math.min(...days.map((d) => d.templow ?? d.temperature)), hi = Math.max(...days.map((d) => d.temperature));
  const t0 = startOfDay(new Date()).getTime();
  const hr = hours
    .map((x) => `<div><small class="num">${pad(new Date(x.datetime).getHours())}</small>${svg(WXI[weatherKind(x.condition)])}<b class="num">${Math.round(x.temperature)}°</b>${x.precipitation ? `<em class="num">${ctx.fmt.num(x.precipitation, 1)}</em>` : "<em></em>"}</div>`)
    .join("");
  const dr = days
    .map((d) => {
      const mn = d.templow ?? d.temperature, mx = d.temperature, span = hi - lo || 1, dd = startOfDay(new Date(d.datetime)).getTime();
      const nm = dd === t0 ? t("I dag") : ctx.fmt.day(d.datetime);
      return `<div class="hf-wd"><b>${esc(nm.charAt(0).toUpperCase() + nm.slice(1))}</b>${svg(WXI[weatherKind(d.condition)])}<em class="num">${d.precipitation ? `${ctx.fmt.num(d.precipitation, 1)} mm` : ""}</em><small class="num">${Math.round(mn)}°</small><span><i style="left:${((mn - lo) / span) * 100}%;right:${100 - ((mx - lo) / span) * 100}%"></i></span><small class="num">${Math.round(mx)}°</small></div>`;
    })
    .join("");
  // 0.63.0: the weather now, the sun and the moon (the sun's arc left the top)
  const id = ctx.data.settings.weather || ctx.entities("weather")[0], st = id ? ctx.st(id) : null, ok = st && !BAD.has(st.state), temp = ok ? st.attributes?.temperature : null;
  const head = ok ? `<h2 class="hf-wsh">${temp == null ? "" : `<b class="num">${Math.round(temp)}°</b>`}<span>${esc(t(WXT[st.state] || "Vejret"))}</span></h2>` : `<h2>${esc(t("Vejret"))}</h2>`;
  ctx.sheet(`<div class="hf-ws">${head}${sunMoonHtml(ctx)}${hr ? `<div class="hf-wh">${hr}</div>` : ""}${dr ? `<div class="hf-wds">${dr}</div>` : ""}${hr || dr ? "" : `<p class="t-sub">${esc(t("Vejrudsigten er ikke hentet endnu."))}</p>`}</div>`);
}

/* ------------------------------------------------------------------ the card in Indstillinger › Hjemmet */
function card(ctx) {
  if (!ctx.isParent) return "";
  const t = ctx.t, c = ctx.data.husfront || {}, is = !!on(ctx);
  const field = (k, label, ph) => `<label><span>${esc(t(label))}</span><input data-in="hf-url" data-k="${k}" value="${esc(c[k] || "")}" placeholder="/local/${ph}.webp" autocomplete="off" spellcheck="false" inputmode="url"></label>`;
  return `<section class="card hb-card" data-st="hjemmet" id="husfront"><div class="card-head"><h2>${esc(t("Husfront"))}</h2><span class="meta">${esc(t("Forsiden"))}</span></div>
    <p class="t-sub" style="margin:-6px 0 12px">${esc(t("Jeres hus forfra, under en levende himmel."))}</p>
    ${is ? `<div class="hb-prev hf-prev"><img src="${esc(okUrl(c.night) || okUrl(c.day))}" alt="" loading="lazy">${okUrl(c.night) && okUrl(c.day) ? `<img class="half" src="${esc(okUrl(c.day))}" alt="" loading="lazy">` : ""}</div>` : ""}
    <div class="hb-fields">${field("day", "Dag", "hus/front-dag")}${field("night", "Aften og nat (valgfrit)", "hus/front-nat")}${field("dusk", "Skumring (valgfrit)", "hus/front-skumring")}${field("winter", "Sne (valgfrit)", "hus/front-sne")}</div>
    <p class="hb-stat num">${esc(is ? t("{l} lag · {w} vinduer · {c} biler", { l: (c.layers || []).length, w: (c.windows || []).length, c: (c.cars || []).length }) : t("Intet billede – toppen er den malede himmel"))}</p>
    <div class="hb-acts"><button class="btn soft" data-act="hf-json">JSON</button>${is ? `<button class="btn soft" data-act="hf-remove">${esc(t("Fjern"))}</button>` : ""}</div></section>`;
}
function openJson(ctx) {
  const t = ctx.t, s = ctx.sheet(`<div class="hb-json"><h2>${esc(t("Husfront som JSON"))}</h2><p class="t-sub">${esc(t("Lag, vinduer og biler sættes op her."))}</p>
    <textarea spellcheck="false" autocomplete="off" aria-label="JSON">${esc(JSON.stringify(ctx.data.husfront || {}, null, 1))}</textarea>
    <div class="sheet-actions"><button class="btn soft" data-close>${esc(t("Luk"))}</button><button class="btn" data-hfj>${esc(t("Gem"))}</button></div></div>`, { wide: true });
  s.el.querySelector("[data-hfj]").addEventListener("click", async () => {
    let v;
    try {
      v = JSON.parse(s.el.querySelector("textarea").value || "{}");
    } catch (err) {
      return ctx.toast(t("Det er ikke gyldig JSON"));
    }
    if (await ctx.save("husfront", v)) {
      s.close();
      ctx.toast(t("Husfronten er gemt"));
      ctx.render(true);
    }
  });
}
const inputs = {
  "hf-url": async (el, ev, ctx) => {
    if (ev.type !== "change") return;
    const v = el.value.trim();
    if (v && !okUrl(v)) return ctx.toast(ctx.t("Skriv en adresse som /local/hus/billede.webp"));
    const c = { ...(ctx.data.husfront || {}), [el.dataset.k]: v }, main = okUrl(c.day) || okUrl(c.night);
    if (!main) return ctx.save("husfront", {}).then(() => ctx.render(true));
    const im = await loadImg(main);
    if (!im) return ctx.toast(ctx.t("Billedet kunne ikke hentes"));
    if (!c.size) c.size = [im.naturalWidth, im.naturalHeight];
    if (await ctx.save("husfront", c)) ctx.render(true);
  },
};

/* ------------------------------------------------------------------ what a tap does */
const moreInfo = (ctx, id) => id && ctx.host.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: id }, bubbles: true, composed: true }));
const carAt = (el) => (FRONT.cars || [])[+el.dataset.i];

/* Træk for at låse / åbne: the lock slides from the left to the right, the garage from the right to the left. Over the
   line it is done without asking (the slide is the yes); let go before and it slides back and nothing happens. A tap
   still does what it did (Lås op and Åbn ask first). */
const SLID = new WeakSet();
const OVER = 0.85;
let SLIDE = null, NOTAP = 0;
function bindSlide(root) {
  // e: a pointer event, or a finger's touch event made to look like one (see below)
  const down = (e) => {
    const knob = e.target.closest?.(".hf-car .hf-cl, .hf-car .hf-cg");
    if (!knob || e.button > 0) return;
    const car = knob.closest(".hf-car"), k = carAt(knob), lock = knob.classList.contains("hf-cl");
    const id = lock ? k?.cfg.lock : k?.cfg.garage;
    if (!id || !id.startsWith(lock ? "lock." : "cover.")) return;
    SLIDE = { knob, car, k, lock, id, x: e.clientX, y: e.clientY, pid: e.pointerId, max: Math.max(1, car.clientWidth - knob.offsetWidth - 6), on: false, p: 0, over: false };
  };
  const move = (e) => {
    const S = SLIDE;
    if (!S || e.pointerId !== S.pid) return;
    const dx = (e.clientX - S.x) * (S.lock ? 1 : -1), dy = e.clientY - S.y;
    if (!S.on) {
      if (dx > 10 && dx > Math.abs(dy) * 1.3) {
        S.on = true;
        FRONT.slide = true;
        const ctx = FRONT.ctx;
        const [hint, col] = S.lock ? (S.k.locked ? ["Lås op", "#F59E0B"] : ["Lås", "#EDE7BE"]) : S.k.open ? ["Luk", "rgba(255,255,255,.55)"] : ["Åbn", "#FFD58A"];
        S.car.dataset.hint = `${S.lock ? "" : "‹ "}${ctx.t(hint)}${S.lock ? " ›" : ""}`;
        S.car.style.setProperty("--sc", col);
        S.car.classList.add("hf-sliding", S.lock ? "hf-sl-l" : "hf-sl-r");
      } else if (Math.abs(dy) > 12 || dx < -10) {
        SLIDE = null;
        return;
      } else return;
    }
    e.preventDefault();
    const d = Math.max(0, Math.min(S.max, dx));
    S.p = d / S.max;
    S.knob.style.transform = `translateX(${S.lock ? d : -d}px)`;
    S.car.style.setProperty("--hp", S.p.toFixed(3));
    const over = S.p >= OVER;
    if (over !== S.over) {
      S.over = over;
      S.car.classList.toggle("hf-over", over);
      if (over) navigator.vibrate?.(15);
    }
  };
  const end = (e) => {
    const S = SLIDE;
    if (!S || e.pointerId !== S.pid) return;
    SLIDE = null;
    if (!S.on) return;
    e.preventDefault(); // a finger: no tap after the slide
    NOTAP = performance.now();
    FRONT.slide = false;
    S.knob.style.transition = "transform .25s ease";
    S.knob.style.transform = "";
    S.car.classList.remove("hf-sliding", "hf-over", "hf-sl-l", "hf-sl-r");
    S.car.style.removeProperty("--hp");
    delete S.car.dataset.hint;
    setTimeout(() => S.knob.style.removeProperty("transition"), 300);
    if (e.type !== "pointercancel" && S.p >= OVER) {
      const ctx = FRONT.ctx;
      if (S.lock) ctx.call("lock", S.k.locked ? "unlock" : "lock", { entity_id: S.id });
      else ctx.call("cover", S.k.open ? "close_cover" : "open_cover", { entity_id: S.id });
    }
    FRONT.panel?._header?.();
  };
  // a mouse or a pen
  const mouse = (fn) => (e) => e.pointerType !== "touch" && fn(e);
  root.addEventListener("pointerdown", mouse(down), true);
  root.addEventListener("pointermove", mouse(move), { capture: true, passive: false });
  root.addEventListener("pointerup", mouse(end), true);
  root.addEventListener("pointercancel", mouse(end), true);
  /* A finger by its touch events: in the Home Assistant app the page takes a finger's pointer events (pointercancel)
     before the knob moves – the same as the record player's knob (0.63.8). */
  const finger = (fn, type) => (e) => {
    const t = SLIDE && type !== "pointerdown" ? [...e.changedTouches].find((x) => `t${x.identifier}` === SLIDE.pid) : e.changedTouches[0];
    if (!t || (type === "pointerdown" && e.touches.length !== 1)) return;
    fn({ type, target: e.target, clientX: t.clientX, clientY: t.clientY, pointerId: `t${t.identifier}`, button: 0, preventDefault: () => e.cancelable && e.preventDefault() });
  };
  root.addEventListener("touchstart", finger(down, "pointerdown"), { capture: true, passive: true });
  root.addEventListener("touchmove", finger(move, "pointermove"), { capture: true, passive: false });
  root.addEventListener("touchend", finger(end, "pointerup"), { capture: true, passive: false });
  root.addEventListener("touchcancel", finger(end, "pointercancel"), true);
  root.addEventListener(
    "click",
    (e) => {
      if (performance.now() - NOTAP < 400 && e.target.closest?.(".hf-car")) {
        NOTAP = 0;
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true
  );
}
const acts = {
  "hf-back": (el, ev, ctx) => ctx.go(ctx.panel._homeView()),
  "hf-wx": (el, ev, ctx) => weatherSheet(ctx, ctx.panel),
  "hf-waste": (el, ev, ctx) => ctx.wasteSheet(),
  "hf-window": (el, ev, ctx) => ctx.acts["hj-light"]?.(el, ev, ctx),
  "hf-car": (el, ev, ctx) => {
    const k = carAt(el);
    if (!k) return;
    if (k.ev && ctx.acts["en-car"]) return ctx.acts["en-car"]({ dataset: { id: k.ev } }, ev, ctx);
    moreInfo(ctx, k.cfg.soc || k.cfg.home?.entity || k.cfg.lock);
  },
  "hf-lock": (el, ev, ctx) => {
    const k = carAt(el), id = k?.cfg.lock;
    if (!id) return;
    if (!id.startsWith("lock.")) return moreInfo(ctx, id);
    if (!k.locked) return ctx.call("lock", "lock", { entity_id: id });
    ctx.confirm(ctx.t("Lås {name} op?", { name: k.name }), "", ctx.t("Lås op"), () => ctx.call("lock", "unlock", { entity_id: id }));
  },
  "hf-garage": (el, ev, ctx) => {
    const k = carAt(el), id = k?.cfg.garage;
    if (!id) return;
    if (!id.startsWith("cover.")) return moreInfo(ctx, id);
    if (k.open) return ctx.call("cover", "close_cover", { entity_id: id });
    ctx.confirm(ctx.t("Åbn {name}?", { name: ctx.name(id) }), "", ctx.t("Åbn"), () => ctx.call("cover", "open_cover", { entity_id: id }));
  },
  "hf-spot": (el, ev, ctx) => {
    const s = (on(ctx)?.spots || [])[+el.dataset.i];
    if (!s) return;
    if (s.act === "waste") return ctx.wasteSheet();
    if (s.act === "alarm") return ctx.acts.alarm?.(null, ev, ctx);
    const ids = s.entities || [];
    if (s.act === "more" || ids.some((id) => /^(lock|cover|alarm_control_panel)\./.test(id))) return moreInfo(ctx, ids[0]);
    const any = ids.some((id) => ctx.hass.states[id]?.state === "on");
    ctx.call("homeassistant", any ? "turn_off" : "turn_on", { entity_id: ids });
  },
  "hf-json": (el, ev, ctx) => openJson(ctx),
  "hf-remove": (el, ev, ctx) =>
    ctx.confirm(ctx.t("Fjern husfronten?"), ctx.t("Toppen er den malede himmel igen. Billederne bliver liggende i Home Assistant."), ctx.t("Fjern"), async () => {
      if (await ctx.save("husfront", {})) ctx.render(true);
    }),
};

const css = `
/* ---------- Husfront: the house behind the top of the page (hf-) ---------- */
.hv-app.hf .hero::after, .hv-app.hf #sky, .hv-app.hf #clay-top, .hv-app.hf #waste-hit, .hv-app.hf .mini-title, .hv-app.hf #status-sec { display: none !important; }
.hf-top { position: absolute; inset: 0; z-index: 0; } .hf-top[hidden] { display: none; }
.hv-app.hf > .hero { overflow: visible; height: var(--hf-h); transition: none; z-index: 1; }
.hv-app.hf > .hero > .wrap { position: relative; z-index: 2; pointer-events: none; max-width: none; padding: 14px; justify-content: flex-start; } .hv-app.hf > .hero > .wrap > * { pointer-events: auto; }
.hv-app.hf > main { position: relative; z-index: 2; }
.hf-sky { position: absolute; left: 0; right: 0; top: 0; height: calc(var(--hf-h) + env(safe-area-inset-top, 0px)); overflow: hidden; background: linear-gradient(180deg, var(--hf-top) 0, var(--hf-mid) calc(var(--hf-t) * .55), var(--hf-bot) calc(var(--hf-t) + 30px), color-mix(in srgb, var(--hf-bot) 25%, var(--bg)) 100%); }
.hf-top.sub .hf-sky { height: calc(var(--hf-t) + var(--hf-hh) + env(safe-area-inset-top, 0px)); background: linear-gradient(180deg, var(--hf-top) 0, var(--hf-bot) calc(var(--hf-t) + 20px + env(safe-area-inset-top, 0px)), var(--bg) 100%); }
.hf-sky > div, .hf-in { position: absolute; left: 0; right: 0; top: env(safe-area-inset-top, 0px); height: var(--hf-h); }
.hf-in { pointer-events: none; overflow: hidden; } .hf-top.sub .hf-in { height: calc(var(--hf-t) + var(--hf-hh)); }
.hf-house { position: absolute; isolation: isolate; left: var(--hf-l); top: var(--hf-t); width: var(--hf-w); height: var(--hf-hh); overflow: hidden; opacity: 0; transition: opacity .7s ease; } .hf-top.drawn .hf-house { opacity: 1; }
.hf-top.side .hf-house { -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 8%, #000 95%, transparent 100%), linear-gradient(180deg, transparent 0, #000 24%); mask-image: linear-gradient(90deg, transparent 0, #000 8%, #000 95%, transparent 100%), linear-gradient(180deg, transparent 0, #000 24%); -webkit-mask-composite: source-in; mask-composite: intersect; }
.hf-top.sub .hf-house { -webkit-mask-image: linear-gradient(180deg, transparent 0, #000 14%, #000 62%, transparent 100%); mask-image: linear-gradient(180deg, transparent 0, #000 14%, #000 62%, transparent 100%); }
.hf-top.sub.side .hf-house { -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 14%, #000 90%, transparent 100%), linear-gradient(180deg, transparent 0, #000 14%, #000 62%, transparent 100%); mask-image: linear-gradient(90deg, transparent 0, #000 14%, #000 90%, transparent 100%), linear-gradient(180deg, transparent 0, #000 14%, #000 62%, transparent 100%); -webkit-mask-composite: source-in; mask-composite: intersect; }
.hf-frame { position: absolute; left: 0; right: 0; bottom: 0; aspect-ratio: var(--hf-ar); }
.hf-top .hf-house canvas.hf-cv, .hf-svg { position: absolute; z-index: 0; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; } .hf-svg { overflow: visible; }
.hero .hf-live { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; z-index: 0; } .hf-top.cut .hf-blend { display: none; }
.hf-blend { position: absolute; left: 0; right: 0; top: 0; height: 18%; background: linear-gradient(180deg, var(--hf-bot), var(--hf-bot0)); }
/* the occasions (0.55): over the house as big as it, without its fade at the top (a flag stands up into the sky) */
.hf-pynt { position: absolute; left: var(--hf-l); top: var(--hf-t); width: var(--hf-w); height: var(--hf-hh); overflow: hidden; pointer-events: none; opacity: 0; transition: opacity .7s ease; } .hf-top.drawn .hf-pynt { opacity: 1; }
.hf-top.sub .hf-pynt { -webkit-mask-image: linear-gradient(180deg, #000 0, #000 62%, transparent 100%); mask-image: linear-gradient(180deg, #000 0, #000 62%, transparent 100%); }
.hf-tint { display: none; } .hf-top.sub .hf-tint { display: block; position: absolute; left: 0; right: 0; top: calc(var(--hf-t) + var(--hf-hh) - 150px); height: 120px; background: linear-gradient(180deg, transparent, color-mix(in srgb, var(--hf-page) 14%, transparent) 60%, transparent); }
.hf-scrim { position: absolute; left: 0; right: 0; top: calc(0px - env(safe-area-inset-top, 0px)); height: 190px; background: linear-gradient(180deg, rgba(6,8,24,var(--hf-sc)), rgba(6,8,24,0)); } .hf-top.sub .hf-scrim { height: 120px; }
.hf-fade { position: absolute; left: 0; right: 0; bottom: 0; height: 96px; background: linear-gradient(180deg, transparent, var(--bg)); } .hf-top.sub .hf-fade { display: none; }
.hf-fall { position: absolute; inset: 0; overflow: hidden; }
.hf-star, .hf-cloud, .hf-drop, .hf-flake { position: absolute; display: block; pointer-events: none; }
.hf-star { border-radius: 50%; background: #fff; animation: hftw 4.5s ease-in-out infinite; }
.hf-cloud { animation: hfdrift 40s ease-in-out infinite alternate; } .hf-cloud.b { animation: hfdrift 56s ease-in-out -20s infinite alternate-reverse; }
.hf-drop { top: -30px; width: 1.3px; border-radius: 1px; background: linear-gradient(180deg, rgba(200,215,255,0), rgb(214,226,255)); animation: hffall 1s linear infinite; }
.hf-flake { top: -10px; border-radius: 50%; background: #fff; animation: hfsnow 10s linear infinite; }
.hf-flow { stroke-dasharray: 5 15; animation: hfflow 1.1s linear infinite; } .hf-pulse { animation: hfpulse 1.6s ease-in-out infinite; }
/* the sun */
/* what can be tapped on the house */
.hf-b { position: absolute; transform: translate(-50%, -50%); min-width: 44px; min-height: 44px; border: 0; padding: 0; border-radius: 12px; background: none; pointer-events: auto; cursor: pointer; -webkit-tap-highlight-color: rgba(255,255,255,.12); } .hf-b:focus-visible { outline: 2.5px solid #fff; }
.hf-badge { position: absolute; transform: translate(-50%, -100%); display: flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px 0 3px; border-radius: 12px; font-size: 12px; color: #fff; white-space: nowrap; background: rgba(10,12,22,.78); box-shadow: inset 0 0 0 1.5px var(--c), 0 0 12px color-mix(in srgb, var(--c) 55%, transparent); pointer-events: none; } .hf-badge b { font-weight: 800; } .hf-badge > svg + svg { color: var(--c); }
/* the top row */
.hv-app.hf .hero-top { gap: 8px; min-height: 44px; } .hv-app.hf .hbtn, .hv-app.hf .menu-btn { width: 44px; height: 44px; } .hv-app.hf .brand svg { width: 44px; height: 44px; border-radius: 14px; } .hv-app.hf .hbtn > .ic { width: 22px; height: 22px; }
.hv-app.hf .glass { background: rgba(255,255,255,.14); -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); }
.hv-app.hf .me .av { width: 38px; height: 38px; font-size: 16px; } .hv-app.hf .wx-btn { height: 40px; } .hv-app.hf .wx-btn .chev { display: none; }
.hv-app.hf-home .wx-btn, .hv-app.hf .clock { display: none; } .hf-back[hidden] { display: none; } .hf-back { place-items: center; }
.hv-app.hf-sub .menu-btn { display: none; } .hv-app.hf-wide .hf-back { display: none; } .hv-app.hf-wide.hf-sub .menu-btn:not([hidden]) { display: grid; }
/* the words: home */
.hv-app.hf .spacer, .hv-app.hf .tl-wrap { display: none !important; }
.hv-app.hf-home .greet { position: absolute; left: 18px; right: 0; top: 72px; margin: 0; display: flex; flex-direction: column; gap: 2px; }
.hv-app.hf-home .greet .date { font-size: 13px; font-weight: 700; color: rgba(255,255,255,.86); letter-spacing: 0; opacity: 1; text-shadow: 0 1px 8px rgba(0,0,0,.35); }
.hv-app.hf-home .greet h1 { margin: 0; font-size: 30px; line-height: 1.15; min-height: 34px; font-weight: 700; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: 14px; text-shadow: 0 2px 14px rgba(0,0,0,.35); } .hv-app.hf-home .greet h1.long { font-size: 26px; } .hv-app.hf-home .greet h1.xlong { font-size: 22px; }
/* a child's chips over the house photo: one row of pills like the grown-ups' (they were squeezed into tall bubbles) */
.hv-app.hf-home .greet .kidbar > .glass { -webkit-backdrop-filter: none; backdrop-filter: none; } .hv-app.hf-home .greet .kidbar > .glass .ic, .hv-app.hf-home .greet .kidbar > .glass svg { width: 15px; height: 15px; flex: none; }
.hv-app.hf-home .greet .hf-chips, .hv-app.hf-home .greet .kidbar { display: flex; flex-wrap: nowrap; gap: 8px; overflow-x: auto; margin-top: 6px; padding-right: 18px; scrollbar-width: none; } .greet .hf-chips::-webkit-scrollbar { display: none; }
.hf-chip, .hv-app.hf-home .greet .hl, .hv-app.hf-home .greet .kidbar > .glass { display: inline-flex; align-items: center; gap: 6px; height: 32px; min-height: 32px; box-sizing: border-box; padding: 0 12px 0 10px; border: 0; border-radius: 16px; flex: none; font: 700 13px var(--font-body); color: #fff; white-space: nowrap; background: rgba(255,255,255,.13); box-shadow: inset 0 0 0 1px rgba(255,255,255,.14); text-shadow: none; } button.hf-chip { cursor: pointer; position: relative; } button.hf-chip::after, .greet .hl.dchip::after { content: ""; position: absolute; inset: -6px 0; } .greet .hl.dchip { position: relative; }
.hv-app.hf-home .greet .hl.dchip { background: color-mix(in srgb, var(--dc) 55%, transparent); font-weight: 800; }
.hf-candles { display: flex; align-items: flex-end; gap: 3px; height: 20px; padding-bottom: 3px; box-sizing: border-box; } .hf-candles i { position: relative; width: 6px; border-radius: 2px 2px 1px 1px; background: rgba(244,235,221,.42); } .hf-candles i.on { background: linear-gradient(180deg, #FFF8EC, #E9DCC6); }
.hf-candles u { position: absolute; left: 50%; top: -9px; width: 6px; height: 9px; margin-left: -3px; border-radius: 50% 50% 45% 45% / 65% 65% 35% 35%; background: radial-gradient(circle at 50% 72%, #FFFBE0 0, #FFD36B 45%, #FF9F2E 75%); box-shadow: 0 0 8px 2px rgba(255,180,80,.6); transform-origin: 50% 100%; animation: hfflame 2.6s ease-in-out infinite; }
.hf-info { position: absolute; inset: 0; pointer-events: none !important; color: #fff; } .hf-info[hidden] { display: none; } .hf-info > * { pointer-events: auto; }
.hf-wx { position: absolute; left: 12px; top: 176px; border: 0; background: none; padding: 4px 6px 4px 0; display: flex; flex-direction: column; align-items: flex-start; color: #fff; text-align: left; cursor: pointer; font: inherit; } .hf-wxt { display: flex; align-items: center; gap: 8px; } .hf-wxt svg { width: 30px; height: 30px; } .hf-wxt b { font-family: var(--font-display); font-size: 40px; line-height: 1; font-weight: 700; text-shadow: 0 2px 12px rgba(0,0,0,.3); }
.hf-wxs { font-size: 13px; font-weight: 700; color: rgba(255,255,255,.86); margin-top: 2px; text-shadow: 0 1px 8px rgba(0,0,0,.4); }
.hf-fam { position: absolute; right: 14px; top: 182px; display: flex; align-items: center; } .hf-fam > span { margin-left: -7px; display: grid; border-radius: 50%; } .hf-fam > span:first-child { margin-left: 0; } .hf-fam .av { width: 30px; height: 30px; font-size: 13px; border: 0; box-shadow: 0 0 0 2px rgba(12,14,30,.55); } .hf-fam .out { margin-left: 6px; opacity: .75; } .hf-fam .out + .out { margin-left: 4px; } .hf-fam .out .av { box-shadow: none; border: 1.5px dashed rgba(255,255,255,.7); box-sizing: border-box; background: rgba(20,22,40,.35) !important; }
.hf-fam em { font-style: normal; margin-left: 8px; font-size: 12px; font-weight: 700; color: rgba(255,255,255,.86); text-shadow: 0 1px 8px rgba(0,0,0,.4); white-space: nowrap; }
.hf-cars { position: absolute; left: 10px; right: 10px; bottom: 8px; display: flex; gap: 8px; }
.hf-car { position: relative; display: flex; align-items: center; gap: 2px; height: 48px; padding: 0 3px; border-radius: 24px; overflow: hidden; flex: 1 1 0; min-width: 0; background: rgba(14,13,26,.72); box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); --e: rgba(226,226,140,.85); transition: opacity .6s ease; } .hf-car.away { opacity: .78; } .hf-car.done { box-shadow: inset 0 0 0 1px rgba(52,211,153,.45); }
.hf-fill { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, rgba(186,190,92,.18), rgba(196,198,98,.42)); box-shadow: inset -2px 0 0 var(--e); transition: width .4s ease; } .hf-car.plugged { --e: rgba(79,195,247,.95); } .hf-car.plugged .hf-fill { background: linear-gradient(90deg, rgba(79,195,247,.18), rgba(79,195,247,.38)); } .hf-car.charging { --e: rgba(134,239,172,.95); } .hf-car.charging .hf-fill { background: linear-gradient(90deg, rgba(74,222,128,.18) 0 50%, rgba(74,222,128,.38) 50% 100%) 0 0/20px 100% repeat-x; animation: hfcharge 2.4s linear infinite; } .hf-car.done { --e: rgba(110,231,183,.95); } .hf-car.done .hf-fill { background: linear-gradient(90deg, rgba(47,181,122,.3), rgba(52,211,153,.5)); }
.hf-cl, .hf-cg { position: relative; width: 42px; height: 42px; flex: none; border: 0; padding: 0; border-radius: 50%; display: grid; place-items: center; cursor: pointer; } .hf-cl { background: #EDE7BE; color: #1B1730; } .hf-cl.un { background: #F59E0B; } .hf-cg { background: rgba(255,255,255,.1); color: #fff; } .hf-cg.open { background: #FFD58A; color: #1B1730; } .hf-cl::after, .hf-cg::after { content: ""; position: absolute; inset: -3px; }
.hf-cm { position: relative; flex: 1; min-width: 0; height: 100%; border: 0; background: none; padding: 0 0 0 2px; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: 1px; text-align: left; color: #fff; cursor: pointer; font: inherit; } .hf-cm:first-of-type { padding-left: 14px; }
.hf-cl + .hf-cm { padding-left: 2px; } .hf-cm b { display: flex; align-items: center; gap: 5px; font-size: 13px; font-weight: 800; max-width: 100%; } .hf-cn { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .hf-cm b i { width: 7px; height: 7px; flex: none; border-radius: 50%; background: #F5A524; box-shadow: 0 0 0 2px rgba(245,165,36,.25); } .hf-cm small { display: flex; align-items: center; gap: 3px; font-size: 11px; font-weight: 700; color: rgba(255,255,255,.84); white-space: nowrap; overflow: hidden; max-width: 100%; } .hf-cm small svg { flex: none; } .hf-car.plugged small { color: #B3E5FC; } .hf-car.charging small { color: #BBF7D0; } .hf-car.done small { color: #A7F3D0; }
.hf-cl:active, .hf-cg:active, .hf-wx:active, .hf-card:active { transform: scale(.97); }
.hf-cl, .hf-cg { touch-action: pan-y; z-index: 2; }
.hf-car.hf-sliding::before { content: ""; position: absolute; inset: 0; z-index: 1; border-radius: inherit; background: var(--sc); opacity: calc(.18 + var(--hp, 0) * .5); pointer-events: none; }
.hf-car.hf-sliding::after { content: attr(data-hint); position: absolute; inset: 0; z-index: 1; display: grid; place-items: center; font-size: 13px; font-weight: 800; color: #fff; opacity: calc(.4 + var(--hp, 0) * .6); pointer-events: none; }
.hf-car.hf-sliding .hf-cm, .hf-car.hf-sliding .hf-fill { opacity: 0; transition: opacity .15s; }
.hf-car.hf-sl-l .hf-cg, .hf-car.hf-sl-r .hf-cl { opacity: .35; } .hf-car.hf-sl-l::after { justify-items: end; padding-right: 58px; } .hf-car.hf-sl-r::after { justify-items: start; padding-left: 58px; }
.hf-car.hf-over::before { opacity: .85; } .hf-car.hf-over .hf-cl, .hf-car.hf-over .hf-cg { box-shadow: 0 0 0 3px rgba(255,255,255,.7); }
.hf-info button:focus-visible, .hf-card:focus-visible { outline: 2.5px solid #fff; outline-offset: 2px; } .hf-card:focus-visible { outline-color: var(--violet); }
/* the words: the pages */
.hf-head { position: absolute; left: 16px; right: 16px; top: 70px; display: flex; flex-direction: column; gap: 8px; } .hf-head h1 { margin: 0; font-family: var(--font-display); font-size: 28px; line-height: 1.1; font-weight: 700; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-shadow: 0 2px 14px rgba(0,0,0,.6); }
.hf-head .hf-chips { display: flex; gap: 8px; flex-wrap: nowrap; overflow: hidden; } .hf-head .hf-chip { gap: 7px; padding: 0 12px; font-weight: 800; background: rgba(10,10,24,.42); flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; } .hf-head .hf-chip svg { flex: none; } .hf-head .hf-chip.warn svg { color: #FBBF4A; } .hf-dot { width: 9px; height: 9px; flex: none; border-radius: 50%; background: var(--hf-page); box-shadow: 0 0 10px 2px color-mix(in srgb, var(--hf-page) 60%, transparent); }
.hv-app.hf-sub > main { padding-top: 0 !important; margin-top: 0; }
/* the first cards of Hjem */
.hf-first { display: none; } .hv-app.hf-home .hf-first:not([hidden]) { display: grid; position: relative; z-index: 2; grid-template-columns: 1fr 1fr; gap: 10px; max-width: none; margin: 0; padding: 16px 14px 0; }
.hf-card { position: relative; display: flex; align-items: center; gap: 12px; min-width: 0; min-height: 72px; box-sizing: border-box; border: 0; border-radius: 24px; padding: 14px 16px; text-align: left; font: inherit; color: var(--ink); cursor: pointer; background: var(--surface); box-shadow: inset 0 0 0 1px var(--line), var(--shadow); } .hf-card.el { grid-column: 1 / -1; display: block; }
.hf-card em { font-style: normal; font-size: 11.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); } .hf-elr { display: flex; align-items: center; justify-content: space-between; gap: 14px; } .hf-elr > span:first-child { display: flex; flex-direction: column; gap: 6px; flex: none; } .hf-elr b { font-family: var(--font-display); font-size: 28px; line-height: 1; font-weight: 800; } .hf-elr small { font: 600 12.5px var(--font-body); color: var(--muted); } .hf-low { display: block; margin-top: 8px; font-size: 12.5px; font-weight: 600; color: var(--muted); }
.hf-bars { display: flex; align-items: flex-end; gap: 2px; height: 40px; flex: 1; min-width: 0; } .hf-bars i { flex: 1; min-width: 0; border-radius: 3px; opacity: .82; } .hf-bars i.now { opacity: 1; box-shadow: 0 0 0 2px var(--surface), 0 0 0 3.5px var(--b); }
.hf-ci { width: 40px; height: 40px; flex: none; border-radius: 13px; display: grid; place-items: center; color: var(--c); background: color-mix(in srgb, var(--c) 14%, transparent); } .hf-ct { display: flex; flex-direction: column; gap: 4px; min-width: 0; } .hf-ct strong { font-size: 15px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; } .hf-ct strong.hf-dots { display: flex; align-items: center; gap: 4px; } .hf-dots i { flex: none; width: 9px; height: 9px; border-radius: 50%; box-shadow: inset 0 0 0 2px var(--violet); } .hf-dots i.on { background: var(--violet); } .hf-dots span { margin-left: 3px; } .hf-dots.many { gap: 3px !important; } .hf-dots.many i { width: 7px; height: 7px; box-shadow: inset 0 0 0 1.6px var(--violet); }
/* a big screen: the tabs lie in the top row, the greeting to the left of the house */
@media (min-width: 861px) {
  .hv-app.hf-wide { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto 1fr; }
  .hv-app.hf-wide > .hero { grid-row: 1; grid-column: 1; } .hv-app.hf-wide > .hf-first { grid-row: 2; grid-column: 1; } .hv-app.hf-wide > main { grid-row: 3; grid-column: 1; width: 100%; box-sizing: border-box; }
  .hv-app.hf-wide > .hero > .wrap { padding: 14px 28px; }
  .hv-app.hf-wide .hf-top:not(.sub) .hf-sky { background: linear-gradient(180deg, var(--hf-top) 0, var(--hf-mid) 170px, var(--hf-bot) calc(100% - 70px), color-mix(in srgb, var(--hf-bot) 25%, var(--bg)) 100%); } .hv-app.hf-wide .hf-top:not(.sub) .hf-fade { height: 70px; background: linear-gradient(180deg, transparent, var(--bg)) ; }
  .hv-app.hf-wide .hf-top:not(.sub) .hf-scrim { height: 100%; background: linear-gradient(180deg, rgba(6,8,24,var(--hf-sc)), rgba(6,8,24,0) 190px), radial-gradient(46% 46% at 12% 70%, rgba(6,8,24,calc(var(--hf-sc) * .8)), rgba(6,8,24,0)); }
  .hv-app.hf-wide > .tabs { grid-row: 1 / 4; grid-column: 1; align-self: start; z-index: 30; margin: 0 232px 0 84px; height: 72px; background: none; border: 0; -webkit-backdrop-filter: none; backdrop-filter: none; pointer-events: none; }
  .hv-app.hf-wide.hf-home > .tabs { margin-right: 150px; } .hv-app.hf-wide.hf-menu:not(.hf-scrolled) > .tabs { margin-left: 136px; }
  .hv-app.hf-wide > .tabs .wrap { max-width: none; height: 72px; padding: 0; margin: 0; align-items: center; gap: 2px; } .hv-app.hf-wide > .tabs .tab { pointer-events: auto; height: 44px; padding: 0 11px; gap: 7px; border-radius: 14px; font-size: 14px; font-weight: 700; color: rgba(255,255,255,.8); flex: none; }
  .hv-app.hf-wide > .tabs .tab[aria-selected="true"] { color: #fff; background: rgba(255,255,255,.16); box-shadow: none; }
  .hv-app.hf-wide.hf-scrolled > .tabs { margin: 0; height: 60px; pointer-events: auto; background: color-mix(in srgb, var(--bg) 92%, transparent); border-bottom: 1px solid var(--line); } .hv-app.hf-wide.hf-scrolled > .tabs .wrap { height: 60px; padding: 0 28px; } .hv-app.hf-wide.hf-scrolled > .tabs .tab { color: var(--muted); } .hv-app.hf-wide.hf-scrolled > .tabs .tab[aria-selected="true"] { color: var(--ink); background: var(--surface); box-shadow: var(--shadow); }
  .hv-app.hf-wide .brand .nm, .hv-app.hf-wide .me .nm { display: none; } .hv-app.hf-wide .me { padding: 3px; }
  .hv-app.hf-wide.hf-home .greet { left: 40px; right: auto; top: 252px; width: min(450px, calc(var(--hf-l) - 30px)); gap: 6px; } .hv-app.hf-wide.hf-home .greet .date { font-size: 15px; } .hv-app.hf-wide.hf-home .greet h1, .hv-app.hf-wide.hf-home .greet h1.long, .hv-app.hf-wide.hf-home .greet h1.xlong { font-size: clamp(28px, 3.1vw, 40px); } .hv-app.hf-wide.hf-home .greet .hf-chips { margin-top: 10px; }
  .hv-app.hf-wide .hf-wx { left: 36px; top: 416px; } .hv-app.hf-wide .hf-wxt b { font-size: 48px; } .hv-app.hf-wide .hf-fam { left: 210px; right: auto; top: 436px; } .hv-app.hf-wide .hf-fam .av { width: 34px; height: 34px; }
  .hv-app.hf-wide .hf-cars { left: calc(var(--hf-l) + var(--hf-w) * .078); right: auto; width: calc(var(--hf-w) * .83); bottom: 14px; } .hv-app.hf-wide .hf-car { height: 52px; border-radius: 26px; } .hv-app.hf-wide .hf-cl, .hv-app.hf-wide .hf-cg { width: 46px; height: 46px; } .hv-app.hf-wide .hf-cm b { font-size: 14px; }
  .hv-app.hf-wide .hf-head { left: 40px; right: auto; top: auto; bottom: 34px; max-width: calc(100% - 80px); } .hv-app.hf-wide .hf-head h1 { font-size: 40px; }
  .hv-app.hf-wide.hf-home .hf-first:not([hidden]) { grid-template-columns: 1.25fr 1fr 1fr; gap: 14px; width: 100%; max-width: 1400px; box-sizing: border-box; margin: 0 auto; padding: 16px 28px 0; } .hv-app.hf-wide .hf-card.el { grid-column: auto; } .hv-app.hf-wide .hf-card { border-radius: 26px; align-items: flex-start; } .hv-app.hf-wide .hf-bars { height: 54px; }
  .hv-app.hf-wide > main.wrap { max-width: 1400px; padding-left: 28px; padding-right: 28px; }
  /* 0.59: the picture under the whole top: the words on its left side over a shade, the cars' buttons to the right */
  .hv-app.hf-full.hf-home .greet { width: min(540px, 40vw); } .hv-app.hf-full .hf-cars { left: auto; right: 28px; width: min(660px, 46vw); }
  .hv-app.hf-full .hf-top .hf-scrim { height: 100%; background: linear-gradient(180deg, rgba(6,8,24,calc(var(--hf-sc) + .1)), rgba(6,8,24,0) 150px), linear-gradient(90deg, rgba(6,8,24,.5), rgba(6,8,24,0) 42%); }
}
/* the weather sheet */
.hf-ws h2 { margin: 0 0 12px; } .hf-wh { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; margin: 0 -6px 14px; } .hf-wh > div { flex: 0 0 48px; display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 8px 0; border-radius: 14px; background: var(--surface-2); } .hf-wh small, .hf-wd small { font-size: 12px; font-weight: 700; color: var(--muted); } .hf-wh svg, .hf-wd svg { width: 22px; height: 22px; } .hf-wh em, .hf-wd em { font-style: normal; font-size: 11px; font-weight: 700; color: #3B82F6; min-height: 14px; }
.hf-wd { display: grid; grid-template-columns: minmax(70px, 1fr) 24px 54px 34px minmax(60px, 1.4fr) 34px; align-items: center; gap: 8px; min-height: 44px; border-top: 1px solid var(--line); font-size: 14px; } .hf-wd span { position: relative; height: 6px; border-radius: 3px; background: var(--surface-2); } .hf-wd span i { position: absolute; top: 0; bottom: 0; border-radius: 3px; background: linear-gradient(90deg, #60A5FA, #FBBF24); } .hf-wd small:last-child { color: var(--ink); text-align: right; }
.hf-prev { aspect-ratio: 5 / 2; } .hf-prev img { object-fit: cover; } .hf-prev img.half { clip-path: polygon(0 0, 50% 0, 50% 100%, 0 100%); }
@keyframes hftw { 0%, 100% { opacity: .3; } 50% { opacity: 1; } }
@keyframes hfdrift { from { transform: translateX(-26px); } to { transform: translateX(26px); } }
@keyframes hffall { from { transform: translate(0, -40px) rotate(8deg); } to { transform: translate(-78px, 590px) rotate(8deg); } }
@keyframes hfsnow { 0% { transform: translate(0, -10px); } 50% { transform: translate(16px, 270px); } 100% { transform: translate(-8px, 560px); } }
@keyframes hfflow { to { stroke-dashoffset: -40; } }
@keyframes hfpulse { 0%, 100% { opacity: .7; } 50% { opacity: 1; } }
@keyframes hfcharge { from { background-position: 0 0; } to { background-position: 40px 0; } }
@keyframes hfflame { 0%, 100% { transform: scale(1, 1); } 50% { transform: scale(.92, .84); } }
@media (prefers-reduced-motion: reduce) { .hf-drop, .hf-flake { display: none; } .hf-flow { stroke-dasharray: none; opacity: .5; } }
`;

const en = {
  "Solen står op {a} og går ned {b}": "The sun rises at {a} and sets at {b}",
  Væk: "Away", Hjemme: "Home", "Sat til": "Plugged in", Lader: "Charging", Opladt: "Charged",
  "Advarsel fra bilen": "Warning from the car",
  "åben. Tryk for at lukke": "open. Tap to close", "lukket. Tryk for at åbne": "closed. Tap to open",
  "låst. Tryk for at låse op": "locked. Tap to unlock", "ulåst. Tryk for at låse": "unlocked. Tap to lock",
  "Lås {name} op?": "Unlock {name}?", "Lås op": "Unlock", Lås: "Lock", "Åbn {name}?": "Open {name}?", Åbn: "Open",
  "Lyset i {room}": "The light in {room}", Skrald: "Waste", Alarm: "Alarm", Lys: "Light",
  Klart: "Clear", Sol: "Sunny", "Delvis skyet": "Partly cloudy", Skyet: "Cloudy", Tåge: "Fog", Regn: "Rain", "Kraftig regn": "Heavy rain", Sne: "Snow", Slud: "Sleet", Blæsende: "Windy", Torden: "Thunder", Hagl: "Hail", "Usædvanligt vejr": "Unusual weather",
  Vejret: "The weather", "Åbn vejrudsigten": "Open the forecast", "Vejrudsigten er ikke hentet endnu.": "The forecast hasn't loaded yet.", "I dag": "Today",
  hjemme: "home", ude: "out", "{n} hjemme": "{n} home", "{n}. advent": "Advent {n}", "i morgen": "tomorrow", "i dag": "today",
  "1 åben": "1 open", "{n} åbne": "{n} open", "Ikke mere i dag": "Nothing more today", "{n} af {m} klaret": "{n} of {m} done",
  "El nu": "Power now", "Åbn elprisen": "Open the electricity price", "Billigst kl. {t} · {p} kr": "Cheapest at {t} · {p} kr", Aftensmad: "Dinner", "Ikke planlagt": "Not planned", Opgaver: "Tasks",
  "Tilbage til forsiden": "Back to the home page", Tillykke: "Happy birthday",
  Husfront: "House front", Forsiden: "The home page", "Jeres hus forfra, under en levende himmel.": "Your house from the front, under a living sky.",
  Dag: "Day", "Aften og nat (valgfrit)": "Evening and night (optional)", "Skumring (valgfrit)": "Dusk (optional)", "Sne (valgfrit)": "Snow (optional)",
  "{l} lag · {w} vinduer · {c} biler": "{l} layers · {w} windows · {c} cars", "Intet billede – toppen er den malede himmel": "No picture – the top is the painted sky",
  Fjern: "Remove", Luk: "Close", Gem: "Save", "Husfront som JSON": "House front as JSON", "Lag, vinduer og biler sættes op her.": "Layers, windows and cars are set up here.",
  "Det er ikke gyldig JSON": "That isn't valid JSON", "Husfronten er gemt": "The house front is saved", "Billedet kunne ikke hentes": "The picture couldn't be loaded", "Skriv en adresse som /local/hus/billede.webp": "Type an address like /local/house/picture.webp",
  "Fjern husfronten?": "Remove the house front?", "Toppen er den malede himmel igen. Billederne bliver liggende i Home Assistant.": "The top is the painted sky again. The pictures stay in Home Assistant.",
};

const _header = own("husfront", header), _chips = own("husfront", chipsHtml), _cards = own("husfront", cardsHtml), _card = own("husfront", card), _greeting = own("husfront", dayGreeting), _weather = own("husfront", weatherSheet);

/* ------------------------------------------------------------------ 0.75.0: the house for the kitchen screen */
/* What the top draws, for another place (hv-kokken.js): the picture's size, its list (the same as the top's, without
   the living sky's cut), the scene and the occasion's decorations in the picture's own pixels. null without a house. */
export function housePicture(ctx, { cut = false, done = null } = {}) {
  const c = on(ctx);
  if (!c) return null;
  const size = sizeOf(c);
  if (!size) return null;
  const S = scene(ctx, c);
  const occAll = ctx.panel?._decor?.() || [], occ = occAll.find((d) => PYNT.has(d.key)) || null;
  let cars = [];
  try {
    cars = carsOf(ctx, c);
  } catch (e) {
    cars = [];
  }
  const today = !!occ && occ.d0 <= 0 && !occ.past;
  const deco = occ ? pyntHtml(occ.key, { ...c, size }, { lit: S.dark >= 0.35, flag: today && S.hour >= 8 && S.el > -0.83, fire: today && S.dark >= 0.35, seen: [0, size[0]] }) : "";
  // 0.84.1: with cut, the picture's own sky is cut away as on Hjem (what flies in the sky goes behind the house), and
  // high says where the roof begins (0–1 of the picture), once the picture has been read
  const list = drawing(ctx, c, S, cars, occ), cutUrl = cut ? okUrl(c.day) || okUrl(c.night) : "";
  const k = cutUrl ? skyline(cutUrl, done) : null;
  if (k?.mask) list.push(["m", cutUrl]);
  return { size, list, S, deco, occ, high: k ? k.high : null, low: k ? k.low : null, sky: [rgb(S.top), rgb(mix(S.top, S.bot, 0.55)), rgb(S.bot)] };
}
/* Paints a list into a canvas (the newest list wins; at most 1600 px wide). */
const INTO = new WeakMap();
export async function paintInto(cv, size, list) {
  const sig = JSON.stringify([size, list]);
  const job = INTO.get(cv) || {};
  job.want = sig;
  INTO.set(cv, job);
  if (job.busy || job.sig === sig) return;
  job.busy = true;
  try {
    while (job.want !== job.sig) {
      const my = job.want, [w, h] = size, k = Math.min(1, 1600 / w);
      const off = Object.assign(document.createElement("canvas"), { width: Math.round(w * k), height: Math.round(h * k) }), g = off.getContext("2d");
      g.scale(off.width / w, off.height / h);
      let got = 0;
      for (const it of list) {
        g.globalAlpha = 1;
        g.globalCompositeOperation = "source-over";
        if (it[0] === "i") {
          const im = await loadImg(it[1]);
          if (!im) continue;
          got++;
          g.globalAlpha = it[2];
          if (it[3]) g.globalCompositeOperation = it[3] === 2 ? "screen" : "lighten";
          g.drawImage(im, 0, 0, w, h);
        } else if (it[0] === "f") {
          g.globalCompositeOperation = "source-atop";
          g.fillStyle = it[1];
          g.fillRect(0, 0, w, h);
        } else if (it[0] === "g") {
          g.globalCompositeOperation = "source-atop";
          const f = g.createLinearGradient(0, 0, 0, h);
          f.addColorStop(0.4, `rgba(0,0,0,${it[1]})`);
          f.addColorStop(1, `rgba(0,0,0,${it[2]})`);
          g.fillStyle = f;
          g.fillRect(0, 0, w, h);
        } else if (it[0] === "w") paintWindow(g, it);
        else if (it[0] === "m") {
          const km = skyline(it[1]);
          if (km?.mask) {
            g.globalCompositeOperation = "destination-in";
            g.drawImage(km.mask, 0, 0, w, h);
          }
        }
      }
      if (job.want !== my) continue;
      job.sig = my;
      if (!got) break;
      cv.width = off.width;
      cv.height = off.height;
      cv.getContext("2d").drawImage(off, 0, 0);
      cv.classList.add("drawn");
    }
  } finally {
    job.busy = false;
  }
}

export { _header as header, _chips as chips, _cards as cards, _card as card, _greeting as greeting, _weather as weather };
export default { id: "husfront", views: {}, acts, inputs, css: css + skyCss + pyntCss, en };
