/* Hverdagsro – den levende himmel (0.63.0): the sky behind the house at the top of Hjem, its sun and moon in the
   weather sheet, and the sky's quality in Mine indstillinger. Design canvas "runde 9: Levende himmel bag huset".

   The sky itself is Cielo's (hv-cielo.js, MIT). Here: the household's place and weather, the house picture's own sky
   cut away so the live one shows above the roof, and the quality, which each screen chooses for itself (localStorage):
   a phone and a tablet on the wall can differ. Nothing here knows a household.

   Exports
     headerSky(canvas, ctx, horizon, front) → true while the live sky draws (else the painted sky stays); front: a
                        layer over the page (the kitchen screen), whose sky the page's own header under it leaves alone
     skyline(url, done) → { mask, low, high } | null    the picture's sky cut away (mask null: it is transparent
                                                  already); low: the lowest sky row (0–1); high: the roof's top (0–1)
     skylineOf(px, w, h) → [rows per column] | null   (pure, for the unit tests)
     sunMoonHtml(ctx)   the sun and the moon in the weather sheet
     skyCard(ctx)       Mine indstillinger › Himlen på Hjem */
import { esc } from "./hv-core.js";
import { loadImg } from "./hv-husbillede.js";
import * as Cielo from "./hv-cielo.js";

const BAD = new Set(["unknown", "unavailable", "", undefined, null]);
export const QUALITIES = [
  ["cinema", "Cinema"],
  ["high", "Høj"],
  ["medium", "Mellem"],
  ["low", "Lav"],
  ["still", "Stille"],
];
const KEY = "hv-sky";
export function prefs() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { q: QUALITIES.some((x) => x[0] === p.q) ? p.q : "cinema", auto: p.auto !== false };
  } catch (e) {
    return { q: "cinema", auto: true };
  }
}
function savePrefs(p) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch (e) {
    /* private mode: for this visit only */
  }
  for (const s of [HEAD.still ? null : HEAD.sky, PREV.sky]) if (s) {
    s.setQuality(p.q);
    s.setAuto(p.auto);
  }
}
let GL = null;
const glOK = () => (GL == null ? (GL = Cielo.glOK()) : GL);
const place = (ctx) => {
  const c = ctx.hass?.config || {};
  return [Number.isFinite(+c.latitude) && c.latitude != null ? +c.latitude : 55.7, Number.isFinite(+c.longitude) && c.longitude != null ? +c.longitude : 12.5];
};

/* ------------------------------------------------------------------ the weather, as Cielo reads it */
const WET = new Set(["rainy", "pouring", "snowy", "snowy-rainy", "lightning-rainy", "hail"]);
const WIND = { "km/h": 1 / 3.6, "m/s": 1, mph: 0.44704, kn: 0.514444, "ft/s": 0.3048 };
const BEARING = { N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5, S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5 };
function weatherOf(ctx) {
  const id = ctx.data?.settings?.weather || ctx.entities("weather")[0];
  const st = id ? ctx.st(id) : null;
  if (!st || BAD.has(st.state)) return { cond: "partlycloudy" };
  const a = st.attributes || {}, n = (v) => (v != null && v !== "" && Number.isFinite(+v) ? +v : undefined);
  const ws = n(a.wind_speed), t = n(a.temperature);
  const b = n(a.wind_bearing) ?? BEARING[String(a.wind_bearing || "").toUpperCase()];
  return {
    cond: st.state,
    // 0.63.5: a closed deck is flat and grey all day; a fifth less cover keeps the clouds' shapes, and now and then a
    // star or the moon between them (rain and snow keep their full cover)
    cloud: n(a.cloud_coverage) == null ? undefined : WET.has(st.state) ? n(a.cloud_coverage) : n(a.cloud_coverage) * 0.8,
    windMs: ws == null ? undefined : ws * (WIND[a.wind_speed_unit] ?? 1 / 3.6),
    bearing: b,
    tempC: t == null ? undefined : /F/.test(a.temperature_unit || "") ? ((t - 32) * 5) / 9 : t,
  };
}

/* ------------------------------------------------------------------ the sky at the top of Hjem */
const HEAD = { cv: null, sky: null, failed: false, wsig: "", hz: -1, front: false, still: false };
const shown = (cv) => !!cv && cv.isConnected && cv.getClientRects().length > 0;
// still (0.91.8): one picture a minute in Cinema, as on the phone but without movement (Køkkenskærmen)
export function headerSky(canvas, ctx, horizon, front = false, still = false) {
  if (PREV.cv && !PREV.cv.isConnected) {
    // Mine indstillinger was left: its little sky goes
    PREV.sky?.destroy();
    PREV.cv = PREV.sky = null;
  }
  if (!canvas) return false;
  // One sky draws at a time. While the kitchen screen is shown, Hjem's header under it (drawn every 30 s) used
  // to take the sky from it and back again; each time the other canvas lost its WebGL context for good, and the
  // tablet showed Chromium's "sad canvas" in the sky's corner. Now the sky in front keeps it while it is shown.
  if (HEAD.cv && HEAD.cv !== canvas && HEAD.front && !front && shown(HEAD.cv)) return false;
  if (HEAD.cv !== canvas) {
    HEAD.sky?.destroy();
    Object.assign(HEAD, { cv: canvas, sky: null, failed: false, wsig: "", hz: -1, front: !!front, still: !!still });
  }
  if (HEAD.sky && HEAD.still !== !!still) {
    HEAD.sky.destroy();
    Object.assign(HEAD, { sky: null, wsig: "", hz: -1, still: !!still });
  }
  // a sky whose context was lost and not given back: the painted sky again
  if (HEAD.sky && !HEAD.sky.info().ok) {
    HEAD.sky.destroy();
    Object.assign(HEAD, { sky: null, failed: true });
    return false;
  }
  if (!HEAD.sky) {
    if (HEAD.failed || !glOK()) return false;
    const p = prefs(), [lat, lon] = place(ctx);
    const sky = Cielo.mount(canvas, still ? { lat, lon, quality: "still", stillQ: "cinema", auto: false, horizon } : { lat, lon, quality: p.q, auto: p.auto, horizon });
    if (!sky.info().ok) {
      sky.destroy();
      HEAD.failed = true;
      return false;
    }
    Object.assign(HEAD, { sky, hz: horizon });
  }
  // 0.91.8: a still sky draws no rain or snow (frozen streaks); the screen's own moving drops go over it
  const w0 = weatherOf(ctx), w = still && WET.has(w0.cond) ? { ...w0, cond: "cloudy" } : w0, sig = JSON.stringify(w);
  if (sig !== HEAD.wsig) {
    HEAD.wsig = sig;
    HEAD.sky.set(w);
  }
  if (Math.abs(horizon - HEAD.hz) > 0.004) {
    HEAD.hz = horizon;
    HEAD.sky.setHorizon(horizon);
  }
  return true;
}

// what the sky at the top is doing (the tests, diagnostics)
export const skyInfo = () => ({ ...(HEAD.sky ? { ...HEAD.sky.info(), horizon: HEAD.hz } : { ok: false, failed: HEAD.failed }), preview: PREV.sky ? PREV.sky.info() : null });

/* ------------------------------------------------------------------ the picture's own sky, cut away */
/* For each column of the picture, how far down the sky goes: from the top while the pixels are sky (blue, or bright and
   grey as clouds, or transparent), until two in a row are not. A picture without a sky above the house gives null.
   px: RGBA bytes, w × h. */
const isSky = (r, g, b) => {
  const l = 0.299 * r + 0.587 * g + 0.114 * b, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return (b >= r - 6 && b >= g - 18 && l > 105) || (l > 168 && mx - mn < 46);
};
export function skylineOf(px, w, h) {
  if (!px || !w || !h) return null;
  const cap = Math.floor(h * 0.75), raw = [];
  for (let x = 0; x < w; x++) {
    let y = 0, miss = 0, edge = cap;
    for (; y < cap; y++) {
      const i = (y * w + x) * 4;
      // a transparent pixel is sky too: a picture whose sky is already cut away (0.63.2) gets its horizon from it
      if (px[i + 3] >= 128 && !isSky(px[i], px[i + 1], px[i + 2])) {
        if (++miss >= 2) {
          edge = y - 1; // the first of the two
          break;
        }
      } else miss = 0;
    }
    if (y === cap) edge = cap - miss;
    raw.push(Math.max(0, edge));
  }
  // a little smoothing: the median of each column and its neighbours (a lamp post's single column stays)
  const out = raw.map((_, x) => {
    const n = raw.slice(Math.max(0, x - 2), x + 3).sort((a, b) => a - b);
    return n[n.length >> 1];
  });
  const mean = out.reduce((a, b) => a + b, 0) / w;
  if (mean < h * 0.03) return null; // no sky in the picture
  if (out.filter((y) => y >= cap - 1).length > w * 0.5) return null; // the picture is mostly "sky": not a house front
  return out;
}
const CUT = new Map();
export function skyline(url, done) {
  if (!url) return null;
  const c = CUT.get(url);
  if (c) return c.low != null ? c : null;
  CUT.set(url, { busy: true });
  loadImg(url)
    .then((im) => {
      CUT.set(url, im ? cutFrom(im) : {});
      done?.();
    })
    .catch(() => CUT.set(url, {}));
  return null;
}
function cutFrom(im) {
  try {
    const W = im.naturalWidth || im.width, H = im.naturalHeight || im.height, k = Math.min(1, 720 / W);
    const w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k));
    const cv = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = cv.getContext("2d", { willReadFrequently: true });
    g.drawImage(im, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    const rows = skylineOf(px, w, h);
    if (!rows) return {};
    const sorted = rows.slice().sort((a, b) => a - b), low = sorted[Math.floor(sorted.length * 0.9)] / h;
    // 0.84.1: where the roof begins (its highest tenth, so a chimney or an antenna doesn't count)
    const high = sorted[Math.floor(sorted.length * 0.1)] / h;
    // 0.63.4: a picture whose sky is already transparent is left as it is (the sky simply lies behind it); only its
    // horizon is taken from it
    let clear = 0, top = 0;
    for (let x = 0; x < w; x++)
      if (rows[x] > 2) {
        top++;
        if (px[x * 4 + 3] < 128) clear++;
      }
    if (top && clear > top * 0.6) return { mask: null, low, high };
    // the mask: clear above the line, a soft edge of two pixels, the house below
    const m = g.createImageData(w, h);
    for (let x = 0; x < w; x++)
      for (let y = 0; y < h; y++) {
        const i = (y * w + x) * 4, a = Math.max(0, Math.min(1, (y - rows[x] + 1) / 2));
        m.data[i] = m.data[i + 1] = m.data[i + 2] = 255;
        m.data[i + 3] = Math.round(a * 255);
      }
    g.putImageData(m, 0, 0);
    return { mask: cv, low, high };
  } catch (e) {
    return {}; // a picture from another site can't be read: it keeps its sky
  }
}

/* ------------------------------------------------------------------ the sun and the moon, in the weather sheet */
const PHASE = (p) => (p < 0.03 || p > 0.97 ? "Nymåne" : p < 0.22 ? "Tiltagende segl" : p < 0.28 ? "Første kvarter" : p < 0.47 ? "Tiltagende måne" : p < 0.53 ? "Fuldmåne" : p < 0.72 ? "Aftagende måne" : p < 0.78 ? "Sidste kvarter" : "Aftagende segl");
const SUN_I = "M12 4v2 M12 18v2 M4 12h2 M18 12h2 M6.3 6.3l1.4 1.4 M16.3 16.3l1.4 1.4 M6.3 17.7l1.4-1.4 M16.3 7.7l1.4-1.4 M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z";
const MOON_I = "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z";
const ic = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
export function sunMoonHtml(ctx) {
  const t = ctx.t, [lat, lon] = place(ctx), now = Date.now(), a = Cielo.almanac(now, lat, lon);
  const rise = a.sun.find((e) => e.type === "rise"), set = a.sun.find((e) => e.type === "set");
  const sun = rise || set
    ? [rise && t("Op {t}", { t: ctx.fmt.time(new Date(rise.t)) }), set && t("ned {t}", { t: ctx.fmt.time(new Date(set.t)) })].filter(Boolean).join(" · ")
    : Cielo.sunPosition(now, lat, lon).alt > 0 ? t("Oppe hele dagen") : t("Nede hele dagen");
  const up = Cielo.moonPosition(now, lat, lon).alt > 0;
  return `<div class="hv-sm"><div class="hv-sm-sun"><span>${ic(SUN_I)}${esc(t("Solen"))}</span><b class="num">${esc(sun)}</b></div><div class="hv-sm-moon"><span>${ic(MOON_I)}${esc(t("Månen"))}</span><b class="num">${esc(`${t(PHASE(a.moon.phase))} · ${t("{n} % lys", { n: Math.round(a.moon.fraction * 100) })}`)}</b><small>${esc(up ? t("På himlen nu") : t("Under horisonten nu"))}</small></div></div>`;
}

/* ------------------------------------------------------------------ Mine indstillinger › Himlen på Hjem */
const PREV = { cv: null, sky: null };
let help = false;
const HOUSE = `<svg aria-hidden="true" viewBox="0 0 358 150" preserveAspectRatio="xMidYMax slice"><path d="M-20 150 L-20 112 L179 84 L378 112 L378 150 Z" fill="#3A3443"/><path d="M-30 116 L179 78 L388 116 L388 106 L179 68 L-30 106 Z" fill="#F4F6FA"/><rect x="24" y="124" width="40" height="22" rx="3" fill="#FFD98A"/><rect x="250" y="122" width="84" height="28" rx="3" fill="#5D5670"/></svg>`;
/* 0.89.1: the living sky on Køkkenskærmen too, a choice for this screen (on unless it was turned off)
   0.91.8: still there unless it is set to move ("1"): one picture a minute, as heavy as a picture, the fireworks stay.
   "0" off, "s" still, "1" moving. */
const KK = "hv-kk-live";
const kkMode = () => {
  try {
    const v = localStorage.getItem(KK);
    return v === "0" ? "0" : v === "1" ? "1" : "s";
  } catch (e) {
    return "s";
  }
};
export const kitchenLive = () => kkMode() !== "0";
export const kitchenStill = () => kkMode() === "s";
function setKitchen(v) {
  try {
    localStorage.setItem(KK, v);
  } catch (e) {
    /* private mode */
  }
}
export function skyCard(ctx) {
  const top = ctx.data?.settings?.show?.top, pics = ctx.data?.husfront;
  if ((top && top !== "front") || !pics || !(pics.day || pics.night)) return "";
  const t = ctx.t, p = prefs(), gl = glOK();
  if (gl) requestAnimationFrame(() => preview(ctx, 40));
  const rows = QUALITIES.map(([k, n]) => `<button class="hv-skyq${p.q === k ? " on" : ""}" role="radio" aria-checked="${p.q === k}" data-act="sky-q" data-q="${k}" ${gl ? "" : "disabled"}><i aria-hidden="true"></i><span>${esc(t(n))}</span>${k === "cinema" ? `<em>${esc(t("Standard"))}</em>` : ""}</button>`).join("");
  return `<section class="card s5 hv-skyc"><div class="card-head"><h2>${esc(t("Himlen på Hjem"))}</h2><span class="hv-skyc-r"><span class="meta">${esc(t("Denne skærm"))}</span><button class="hv-skyh" data-act="sky-help" aria-pressed="${help}" aria-label="${esc(t("Hvad betyder det?"))}">?</button></span></div>
    ${help ? `<p class="hv-skyhelp">${esc(t("Himlen bag huset følger vejret, solen og månen. Cinema har flest detaljer og bruger mest strøm. Stille er ét billede, der skifter hvert minut. Valget gælder kun den skærm, du sidder ved. Skru ned af sig selv: kan skærmen ikke følge med, går himlen et trin ned. På Køkkenskærmen står himlen stille som standard: ét billede i Cinema, der skifter hvert minut."))}</p>` : ""}
    ${gl ? `<div class="hv-skyprev"><canvas id="hv-skyprev" aria-hidden="true"></canvas>${HOUSE}</div>` : `<p class="t-sub">${esc(t("Denne skærm kan ikke vise den levende himmel."))}</p>`}
    <div class="hv-skyqs" role="radiogroup" aria-label="${esc(t("Kvalitet"))}">${rows}</div>
    <div class="hv-skyauto"><span id="hv-skyauto-l">${esc(t("Skru ned af sig selv"))}</span><button class="hv-skysw" role="switch" aria-checked="${p.auto}" aria-labelledby="hv-skyauto-l" data-act="sky-auto" ${gl ? "" : "disabled"}></button></div>
    <div class="hv-skyauto"><span id="hv-skykk-l">${esc(t("Også på Køkkenskærmen"))}</span><button class="hv-skysw" role="switch" aria-checked="${kitchenLive()}" aria-labelledby="hv-skykk-l" data-act="sky-kk" ${gl ? "" : "disabled"}></button></div>
    ${kitchenLive() ? `<div class="hv-skyauto"><span id="hv-skykm-l">${esc(t("Bevæger sig på Køkkenskærmen"))}</span><button class="hv-skysw" role="switch" aria-checked="${!kitchenStill()}" aria-labelledby="hv-skykm-l" data-act="sky-kkm" ${gl ? "" : "disabled"}></button></div>` : ""}</section>`;
}
function preview(ctx, tries) {
  // the page may be put in place (or swapped for its finished copy) a little after it is drawn: look again for a
  // couple of seconds, and give a new canvas the sky
  const cv = ctx.$("hv-skyprev");
  if (cv && cv !== PREV.cv) {
    PREV.sky?.destroy();
    PREV.cv = cv;
    const p = prefs(), [lat, lon] = place(ctx);
    PREV.sky = Cielo.mount(cv, { lat, lon, quality: p.q, auto: p.auto, horizon: 0.72 });
    PREV.sky.set(weatherOf(ctx));
  }
  if (tries > 0) setTimeout(() => preview(ctx, tries - 1), 60);
}

const acts = {
  "sky-kk": (el, ev, ctx) => {
    setKitchen(kitchenLive() ? "0" : "s");
    ctx.render();
  },
  "sky-kkm": (el, ev, ctx) => {
    setKitchen(kitchenStill() ? "1" : "s");
    ctx.render();
  },
  "sky-q": (el, ev, ctx) => {
    savePrefs({ ...prefs(), q: el.dataset.q });
    ctx.render();
  },
  "sky-auto": (el, ev, ctx) => {
    const p = prefs();
    savePrefs({ ...p, auto: !p.auto });
    ctx.render();
  },
  "sky-help": (el, ev, ctx) => {
    help = !help;
    ctx.render();
  },
};

const css = `
.hv-sm { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 0 0 14px; }
.hv-sm > div { border-radius: 18px; padding: 14px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.hv-sm-sun { background: color-mix(in srgb, #F2B01E 16%, var(--surface)); } .hv-sm-moon { background: color-mix(in srgb, var(--violet) 12%, var(--surface)); }
.hv-sm span { display: flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: color-mix(in srgb, var(--ink) 72%, transparent); }
.hv-sm b { font-size: 15px; font-weight: 700; } .hv-sm small { font-size: 13px; color: var(--muted); }
.hf-wsh { display: flex; align-items: center; gap: 12px; margin: 0 0 14px; } .hf-wsh b { font-family: var(--font-display); font-size: 40px; font-weight: 800; line-height: 1; } .hf-wsh span { font-size: 17px; font-weight: 700; }
.hv-skyc .card-head { margin-bottom: 12px; } .hv-skyc-r { display: flex; align-items: center; gap: 8px; }
.hv-skyh { width: 44px; height: 44px; border: 0; border-radius: 22px; background: var(--surface-2); color: var(--ink); font: 800 17px var(--font-body); cursor: pointer; }
.hv-skyhelp { margin: 0 0 12px; padding: 12px 14px; border-radius: 16px; background: var(--surface-2); font-size: 14px; line-height: 1.45; }
.hv-skyprev { position: relative; height: 150px; border-radius: 18px; overflow: hidden; background: linear-gradient(#36588F, #9AB4D4); margin-bottom: 12px; }
.hv-skyprev canvas, .hv-skyprev svg { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; }
.hv-skyqs { display: flex; flex-direction: column; gap: 6px; }
.hv-skyq { width: 100%; min-height: 48px; display: flex; align-items: center; gap: 12px; padding: 0 14px; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); font: 700 15px var(--font-body); text-align: left; cursor: pointer; }
.hv-skyq.on { background: color-mix(in srgb, var(--violet) 14%, var(--surface)); box-shadow: inset 0 0 0 2px var(--violet); }
.hv-skyq i { width: 20px; height: 20px; flex: none; box-sizing: border-box; border-radius: 50%; border: 2px solid var(--muted); background: var(--surface); }
.hv-skyq.on i { border: 6px solid var(--violet); }
.hv-skyq span { flex: 1; } .hv-skyq em { font-style: normal; height: 24px; padding: 0 10px; border-radius: 12px; background: var(--surface); display: flex; align-items: center; font-size: 12px; font-weight: 800; color: var(--muted); }
.hv-skyq:disabled { opacity: .5; cursor: default; }
.hv-skyauto { display: flex; align-items: center; gap: 12px; min-height: 48px; margin-top: 8px; } .hv-skyauto span { flex: 1; font-size: 15px; font-weight: 700; }
.hv-skysw { width: 52px; height: 32px; flex: none; border: 0; border-radius: 16px; position: relative; background: var(--line); cursor: pointer; padding: 0; }
.hv-skysw::after { content: ""; position: absolute; top: 3px; left: 3px; width: 26px; height: 26px; border-radius: 50%; background: #fff; transition: transform .2s; box-shadow: 0 1px 3px rgba(0,0,0,.25); }
.hv-skysw[aria-checked="true"] { background: var(--violet); } .hv-skysw[aria-checked="true"]::after { transform: translateX(20px); }
`;

const en = {
  Cinema: "Cinema", "Høj": "High", Mellem: "Medium", Lav: "Low", Stille: "Still", Standard: "Default",
  "Himlen på Hjem": "The sky on Home", "Denne skærm": "This screen", "Hvad betyder det?": "What does it mean?", Kvalitet: "Quality",
  "Skru ned af sig selv": "Turn down by itself",
  "Også på Køkkenskærmen": "On the kitchen screen too",
  "Bevæger sig på Køkkenskærmen": "Moves on the kitchen screen",
  "Himlen bag huset følger vejret, solen og månen. Cinema har flest detaljer og bruger mest strøm. Stille er ét billede, der skifter hvert minut. Valget gælder kun den skærm, du sidder ved. Skru ned af sig selv: kan skærmen ikke følge med, går himlen et trin ned. På Køkkenskærmen står himlen stille som standard: ét billede i Cinema, der skifter hvert minut.":
    "The sky behind the house follows the weather, the sun and the moon. Cinema has the most detail and uses the most power. Still is one picture that changes every minute. The choice is for the screen you are using only. Turn down by itself: if the screen can't keep up, the sky goes a step down. On the kitchen screen the sky stands still by default: one Cinema picture that changes every minute.",
  "Denne skærm kan ikke vise den levende himmel.": "This screen can't show the living sky.",
  Solen: "The sun", "Månen": "The moon", "Op {t}": "Up {t}", "ned {t}": "down {t}", "Oppe hele dagen": "Up all day", "Nede hele dagen": "Down all day",
  "{n} % lys": "{n}% lit", "På himlen nu": "In the sky now", "Under horisonten nu": "Below the horizon now",
  "Nymåne": "New moon", "Tiltagende segl": "Waxing crescent", "Første kvarter": "First quarter", "Tiltagende måne": "Waxing gibbous", "Fuldmåne": "Full moon",
  "Aftagende måne": "Waning gibbous", "Sidste kvarter": "Last quarter", "Aftagende segl": "Waning crescent",
};

export default { id: "himmel", views: {}, acts, inputs: {}, css, en };
