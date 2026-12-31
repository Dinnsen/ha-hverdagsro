/* Hverdagsro – den levende himmel bag huset på Hjem (0.63.0). Design canvas "runde 9: Levende himmel bag huset".

   The sky, the sun, the moon and the weather in it are Cielo Weather Card by Fabio Scarparo
   (https://github.com/fabioscarparo/cielo-weather-card), its src/20-util, 30-astro, 40-sky-model, 50-shader,
   55-cinema and 60-renderer as they are, without its card, its landscape and its forecast. The driver at the end is
   Hverdagsro's: the sky behind a house (no scenery), a horizon where the house's own sky was, the quality chosen per
   screen, still when it is not seen. Cielo's licence:

   MIT License

   Copyright (c) 2026 Fabio Scarparo

   Permission is hereby granted, free of charge, to any person obtaining a copy
   of this software and associated documentation files (the "Software"), to deal
   in the Software without restriction, including without limitation the rights
   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
   copies of the Software, and to permit persons to whom the Software is
   furnished to do so, subject to the following conditions:

   The above copyright notice and this permission notice shall be included in all
   copies or substantial portions of the Software.

   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
   SOFTWARE.

   Exports: mount(canvas, opts) → { set, setTime, setQuality, setAuto, setHorizon, info, destroy }, almanac(ms, lat,
   lon), glOK(), sunPosition, moonPosition, moonIllumination. */
/* eslint-disable */
// ---- Cielo 20-util.js ----
// Shared numeric, locale formatting, unit conversion, and color utilities.

const escapeHtml = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (e0, e1, x) => {
  const k = clamp((x - e0) / (e1 - e0), 0, 1);
  return k * k * (3 - 2 * k);
};
const NO_VALUE = new Set(["unavailable", "unknown", ""]);

const num = (v) => {
  if (v === null || v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

// Locale-aware number and date formatting aligned with the Home Assistant user profile.

function numberLocale(hass) {
  switch (hass?.locale?.number_format) {
    case "comma_decimal":
      return "en-US";
    case "decimal_comma":
      return "de";
    case "space_comma":
      return "fr";
    case "quote_decimal":
      return "de-CH";
    case "system":
      return undefined;
    default:
      return hass?.locale?.language || hass?.language;
  }
}

const _formatters = new Map();
function cachedFormatter(kind, locale, options) {
  const key = `${kind}|${locale}|${JSON.stringify(options)}`;
  let f = _formatters.get(key);
  if (!f) {
    try {
      f = kind === "n" ? new Intl.NumberFormat(locale, options) : new Intl.DateTimeFormat(locale, options);
    } catch (err) {
      f = kind === "n" ? new Intl.NumberFormat(undefined, options) : new Intl.DateTimeFormat(undefined, { ...options, timeZone: undefined });
    }
    _formatters.set(key, f);
  }
  return f;
}

function formatNumber(hass, value, digits = 0) {
  if (value === undefined || value === null || !Number.isFinite(value)) return "";
  const f = cachedFormatter("n", numberLocale(hass), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: hass?.locale?.number_format !== "none",
  });
  // Normalize -0 produced by rounding near-zero negative values.
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits;
  return f.format(Object.is(rounded, -0) ? 0 : rounded);
}

function timeZoneOf(hass) {
  const tz = hass?.locale?.time_zone;
  if (tz === "server") return hass?.config?.time_zone || undefined;
  return undefined; // "local" or unset delegates to the browser time zone.
}

function hour12Of(hass) {
  const f = hass?.locale?.time_format;
  if (f === "12") return true;
  if (f === "24") return false;
  return undefined; // "language" or "system" defers to locale defaults.
}

function dateLocale(hass) {
  return hass?.locale?.time_format === "system" ? undefined : hass?.locale?.language || hass?.language;
}

// Extract calendar components in the active time zone: { key: "YYYY-MM-DD", hour, minute }.
function dateParts(ms, hass) {
  const f = cachedFormatter("d", "en-CA", {
    timeZone: timeZoneOf(hass),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const p = {};
  for (const part of f.formatToParts(new Date(ms))) p[part.type] = part.value;
  const hour = Number(p.hour) % 24;
  return { key: `${p.year}-${p.month}-${p.day}`, hour, minute: Number(p.minute) };
}

function formatTime(ms, hass) {
  return cachedFormatter("d", dateLocale(hass), {
    timeZone: timeZoneOf(hass),
    hour: "numeric",
    minute: "2-digit",
    hour12: hour12Of(hass),
  }).format(new Date(ms));
}

// Compact axis tick label for the hourly graph (e.g. "15:00" or "3 PM").
function formatHour(ms, hass) {
  const h12 = hour12Of(hass);
  const probe = cachedFormatter("d", dateLocale(hass), { hour: "numeric", hour12: h12, timeZone: timeZoneOf(hass) });
  const uses12 = probe.resolvedOptions().hour12;
  if (uses12) return probe.format(new Date(ms));
  return cachedFormatter("d", dateLocale(hass), {
    timeZone: timeZoneOf(hass),
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

function formatWeekday(ms, hass, style = "short") {
  return cachedFormatter("d", dateLocale(hass), { timeZone: timeZoneOf(hass), weekday: style }).format(new Date(ms));
}

function formatDayLong(ms, hass) {
  return cachedFormatter("d", dateLocale(hass), {
    timeZone: timeZoneOf(hass),
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(ms));
}

const capitalize = (s) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

// Unit conversions and compass bearings.

function windToMs(value, unit) {
  if (value === undefined) return undefined;
  switch (String(unit || "km/h").toLowerCase()) {
    case "m/s":
      return value;
    case "mph":
      return value * 0.44704;
    case "kn":
    case "kt":
    case "knots":
      return value * 0.514444;
    case "ft/s":
      return value * 0.3048;
    case "mm/s":
      return value / 1000;
    default:
      return value / 3.6;
  }
}

const isFahrenheit = (unit) => /F/i.test(String(unit || ""));
const toCelsius = (v, unit) => (v === undefined ? undefined : isFahrenheit(unit) ? ((v - 32) * 5) / 9 : v);
const fromCelsius = (v, unit) => (isFahrenheit(unit) ? (v * 9) / 5 + 32 : v);

const CARDINALS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

function bearingDeg(b) {
  const n = num(b);
  if (n !== undefined) return ((n % 360) + 360) % 360;
  if (typeof b === "string") {
    const i = CARDINALS.indexOf(b.trim().toUpperCase());
    if (i >= 0) return i * 22.5;
  }
  return undefined;
}

function cardinal(deg, hass) {
  if (deg === undefined) return "";
  const letters = CARDINAL_LETTERS[langOf(hass)] || CARDINAL_LETTERS.en;
  const c = CARDINALS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
  return c.replace(/[NESW]/g, (l) => letters[l]);
}

// sRGB/linear color conversions and Home Assistant temperature scale.

const srgbToLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linToSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function hexLin(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [srgbToLin(((v >> 16) & 255) / 255), srgbToLin(((v >> 8) & 255) / 255), srgbToLin((v & 255) / 255)];
}

function linCss(c, scale = 1) {
  const ch = (x) => Math.round(clamp(linToSrgb(clamp(x * scale, 0, 1)), 0, 1) * 255);
  return `rgb(${ch(c[0])}, ${ch(c[1])}, ${ch(c[2])})`;
}

// Temperature-to-color stops in Celsius, backed by Home Assistant theme variables.
const TEMP_STOPS = [
  [-12, "deep-purple", "#673ab7"],
  [-4, "indigo", "#3f51b5"],
  [2, "blue", "#2196f3"],
  [8, "light-blue", "#03a9f4"],
  [13, "cyan", "#00bcd4"],
  [18, "green", "#4caf50"],
  [23, "amber", "#ffc107"],
  [28, "orange", "#ff9800"],
  [33, "deep-orange", "#ff5722"],
  [38, "red", "#f44336"],
];
const tempStopColor = (stop) => `var(--${stop[1]}-color, ${stop[2]})`;

function tempColorVar(celsius) {
  let best = TEMP_STOPS[0];
  for (const s of TEMP_STOPS) if (Math.abs(s[0] - celsius) < Math.abs(best[0] - celsius)) best = s;
  return tempStopColor(best);
}

// Builds a CSS linear gradient mapping [lo, hi] in display units onto TEMP_STOPS.
function tempGradientCss(lo, hi, unit, direction = "to top") {
  const span = Math.max(hi - lo, 0.001);
  const stops = TEMP_STOPS.map((s) => {
    const pos = ((fromCelsius(s[0], unit) - lo) / span) * 100;
    return `${tempStopColor(s)} ${pos.toFixed(1)}%`;
  });
  return `linear-gradient(${direction}, ${stops.join(", ")})`;
}

// Deterministic PRNG (Mulberry32) used to generate a consistent noise texture across devices.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
// ---- Cielo 30-astro.js ----
// Low-precision solar and lunar ephemeris (accurate to a few arcminutes), based on
// Jean Meeus / Astronomy Answers formulas. Uses plain function declarations so unit
// tests can evaluate this file directly in a vm context.

var RAD = Math.PI / 180;
var OBLIQUITY = RAD * 23.4397;

// Julian days elapsed since the J2000.0 epoch (2000-01-01T12:00:00Z).
function astroDays(ms) {
  return ms / 86400000 - 10957.5;
}

function rightAscension(l, b) {
  return Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l));
}

function declination(l, b) {
  return Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l));
}

function siderealTime(d, lw) {
  return RAD * (280.16 + 360.9856235 * d) - lw;
}

function wrapPi(a) {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

function sunCoords(d) {
  var M = RAD * (357.5291 + 0.98560028 * d);
  var C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  var L = M + C + RAD * 102.9372 + Math.PI;
  return { dec: declination(L, 0), ra: rightAscension(L, 0) };
}

function moonCoords(d) {
  var L = RAD * (218.316 + 13.176396 * d);
  var M = RAD * (134.963 + 13.064993 * d);
  var F = RAD * (93.272 + 13.22935 * d);
  var l = L + RAD * 6.289 * Math.sin(M);
  var b = RAD * 5.128 * Math.sin(F);
  return { ra: rightAscension(l, b), dec: declination(l, b), dist: 385001 - 20905 * Math.cos(M) };
}

// Convert equatorial coordinates (RA, Dec) to local horizon coordinates
// (altitude and clockwise azimuth from north), in radians.
function horizontalPosition(d, lat, lon, ra, dec) {
  var phi = RAD * lat;
  var H = siderealTime(d, RAD * -lon) - ra;
  var alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  var azSouth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  var az = azSouth + Math.PI;
  return { alt: alt, az: az - 2 * Math.PI * Math.floor(az / (2 * Math.PI)) };
}

function sunPosition(ms, lat, lon) {
  var d = astroDays(ms);
  var c = sunCoords(d);
  var p = horizontalPosition(d, lat, lon, c.ra, c.dec);
  p.dec = c.dec;
  return p;
}

function moonPosition(ms, lat, lon) {
  var d = astroDays(ms);
  var c = moonCoords(d);
  return horizontalPosition(d, lat, lon, c.ra, c.dec);
}

// Lunar illumination fraction [0, 1] and cycle phase [0, 1):
// 0 = new moon, 0.25 = first quarter, 0.5 = full moon, 0.75 = last quarter.
function moonIllumination(ms) {
  var d = astroDays(ms);
  var s = sunCoords(d);
  var m = moonCoords(d);
  var sdist = 149598000;
  var phi = Math.acos(
    Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra)
  );
  var inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  var angle = Math.atan2(
    Math.cos(s.dec) * Math.sin(s.ra - m.ra),
    Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra)
  );
  return {
    fraction: (1 + Math.cos(inc)) / 2,
    phase: 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / Math.PI,
  };
}

// Apparent horizon threshold accounting for solar semidiameter and atmospheric refraction (-0.833 deg).
var SUN_HORIZON = RAD * -0.833;

// Finds sunrise and sunset crossings in [fromMs, toMs] as [{ t, type: "rise" | "set" }].
// Coarse 10-minute sampling with 12-iteration bisection handles polar day and night safely.

function sunEvents(fromMs, toMs, lat, lon) {
  var out = [];
  var step = 600000;
  var prevT = fromMs;
  var prevUp = sunPosition(prevT, lat, lon).alt > SUN_HORIZON;
  for (var t = fromMs + step; t <= toMs + step; t += step) {
    var up = sunPosition(t, lat, lon).alt > SUN_HORIZON;
    if (up !== prevUp) {
      var a = prevT;
      var b = t;
      for (var i = 0; i < 12; i++) {
        var mid = (a + b) / 2;
        if (sunPosition(mid, lat, lon).alt > SUN_HORIZON === prevUp) a = mid;
        else b = mid;
      }
      var when = Math.round((a + b) / 2);
      if (when >= fromMs && when <= toMs) out.push({ t: when, type: up ? "rise" : "set" });
    }
    prevT = t;
    prevUp = up;
  }
  return out;
}

function isSunUp(ms, lat, lon) {
  return sunPosition(ms, lat, lon).alt > SUN_HORIZON;
}

// Returns continuous nighttime spans [[startMs, endMs], ...] within [fromMs, toMs] for graph shading.
function nightIntervals(fromMs, toMs, lat, lon) {
  var events = sunEvents(fromMs, toMs, lat, lon);
  var out = [];
  var start = isSunUp(fromMs, lat, lon) ? null : fromMs;
  for (var i = 0; i < events.length; i++) {
    var e = events[i];
    if (e.type === "set") start = e.t;
    else if (start !== null) {
      out.push([start, e.t]);
      start = null;
    }
  }
  if (start !== null) out.push([start, toMs]);
  return out;
}
// ---- Cielo 40-sky-model.js ----
// Maps timestamp, coordinates, and weather state into linear-space uniform targets
// consumed by the WebGL sky shader.

// Baseline visual profile per Home Assistant weather condition.
// cover: fractional cloud coverage [0, 1]; dark: storm optical darkening [0, 1];
// remaining fields encode normalized effect intensities [0, 1].
var CONDITION_LOOK = {
  sunny: { cover: 0.1 },
  "clear-night": { cover: 0.08 },
  partlycloudy: { cover: 0.47 },
  cloudy: { cover: 0.9, dark: 0.25 },
  fog: { cover: 0.6, dark: 0.1, fog: 1 },
  rainy: { cover: 0.93, dark: 0.45, rain: 0.55 },
  pouring: { cover: 1, dark: 0.75, rain: 1 },
  lightning: { cover: 0.92, dark: 0.7, lightning: 1 },
  "lightning-rainy": { cover: 1, dark: 0.8, rain: 0.8, lightning: 1 },
  snowy: { cover: 0.93, dark: 0.2, snow: 0.75 },
  "snowy-rainy": { cover: 0.93, dark: 0.4, rain: 0.4, snow: 0.45 },
  hail: { cover: 0.96, dark: 0.6, hail: 0.85, rain: 0.3 },
  windy: { cover: 0.32, wind: 1 },
  "windy-variant": { cover: 0.66, dark: 0.15, wind: 1 },
  exceptional: { cover: 0.75, dark: 0.5, haze: 1 },
};

function conditionLook(cond) {
  var base = { cover: 0.4, dark: 0, rain: 0, snow: 0, hail: 0, fog: 0, lightning: 0, wind: 0, haze: 0 };
  var look = CONDITION_LOOK[cond] || {};
  for (var k in look) base[k] = look[k];
  return base;
}

// Solar-altitude palette keyframes in degrees, authored in sRGB and converted to linear space:
// [altDeg, zenith, horizon, sunGlow, directLight, glowStrength, lightStrength, sunsetBand]
var SKY_KEYS = [
  [-90, "#03050b", "#0c1324", "#000000", "#000000", 0, 0, 0],
  [-18, "#050915", "#111a31", "#000000", "#000000", 0, 0, 0],
  [-12, "#08112b", "#172042", "#241a3e", "#000000", 0.35, 0, 0.3],
  [-8, "#0f1a40", "#34345e", "#5c3159", "#000000", 0.6, 0, 0.7],
  [-4, "#182a5c", "#74506f", "#b5525a", "#c0402a", 0.85, 0.14, 1],
  [-1, "#22397a", "#c97564", "#ff6a3d", "#ff4d1f", 1, 0.55, 1],
  [2, "#2c4d95", "#eea079", "#ff8a4c", "#ff7a3a", 1, 0.9, 1],
  [6, "#3462ad", "#f1c39c", "#ffae6c", "#ffad6a", 0.8, 1.15, 0.75],
  [12, "#3a72c3", "#d4dfeb", "#ffd9a8", "#ffe1bd", 0.55, 1.35, 0.3],
  [25, "#2f71cf", "#b0d0ee", "#fff1dc", "#fff3e6", 0.4, 1.5, 0.05],
  [45, "#2a69ca", "#a2c7ee", "#ffffff", "#ffffff", 0.3, 1.55, 0],
  [90, "#2565c4", "#9dc4ed", "#ffffff", "#ffffff", 0.3, 1.6, 0],
].map(function (k) {
  return { alt: k[0], zenith: hexLin(k[1]), horizon: hexLin(k[2]), glow: hexLin(k[3]), light: hexLin(k[4]), glowK: k[5], lightK: k[6], sunsetK: k[7] };
});

var GREY_DAY_Z = hexLin("#7f8996");
var GREY_DAY_H = hexLin("#aab2bc");
var GREY_NIGHT_Z = hexLin("#0b0e14");
var GREY_NIGHT_H = hexLin("#151920");
var RIDGE_DAY = hexLin("#46566b");
var RIDGE_NIGHT = hexLin("#030407");
var SNOW_DAY = hexLin("#c9d3de");
var SNOW_NIGHT = hexLin("#1d2330");
var DUST = hexLin("#b0844f");
var MOONLIGHT = [0.62, 0.7, 0.9];

function v3mix(a, b, k) {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}
function v3scale(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}
function v3add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function v3norm(a) {
  var l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
function v3lum(a) {
  return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
}

function paletteAt(altDeg) {
  var i = 0;
  while (i < SKY_KEYS.length - 2 && SKY_KEYS[i + 1].alt < altDeg) i++;
  var a = SKY_KEYS[i];
  var b = SKY_KEYS[i + 1];
  var k = clamp((altDeg - a.alt) / (b.alt - a.alt), 0, 1);
  k = k * k * (3 - 2 * k);
  return {
    zenith: v3mix(a.zenith, b.zenith, k),
    horizon: v3mix(a.horizon, b.horizon, k),
    glow: v3mix(a.glow, b.glow, k),
    light: v3mix(a.light, b.light, k),
    glowK: lerp(a.glowK, b.glowK, k),
    lightK: lerp(a.lightK, b.lightK, k),
    sunsetK: lerp(a.sunsetK, b.sunsetK, k),
  };
}

// Computes camera framing oriented toward the equator (south in the northern hemisphere).
// Compresses azimuth so sunrise and sunset remain inside the viewport margins, and
// compresses elevation so solar noon stays visible within the card aspect ratio.
function viewFrame(ms, lat, hfov) {
  var yaw = lat >= 0 ? Math.PI : 0;
  var dec = sunCoords(astroDays(ms)).dec;
  var phi = lat * RAD;
  var x = Math.sin(dec) / Math.max(Math.cos(phi), 0.01);
  var riseAz = Math.acos(clamp(x, -1, 1));
  var dev = clamp(Math.abs(wrapPi(riseAz - yaw)), 35 * RAD, 170 * RAD);
  var kAz = clamp((hfov * 0.5 * 0.84) / dev, 0.3, 1.25);
  var noon = Math.PI / 2 - Math.abs(phi - dec);
  var kEl = noon > 0 ? Math.min(1, (25 * RAD) / noon) : 1;
  return { yaw: yaw, kAz: kAz, kEl: kEl };
}

function viewDir(az, alt, frame) {
  var rel = wrapPi(az - frame.yaw) * frame.kAz;
  var el = alt > 0 ? alt * frame.kEl : alt;
  var ce = Math.cos(el);
  return [Math.sin(rel) * ce, Math.sin(el), Math.cos(rel) * ce];
}

// Builds the shader target state for a timestamp and forecast sample.
// Input: { t, lat, lon, hfov, cond, cloud (0..100), precip (mm/h), windMs, bearing, tempC }
function buildSkyTarget(o) {
  var frame = viewFrame(o.t, o.lat, o.hfov);
  var sun = sunPosition(o.t, o.lat, o.lon);
  var moon = moonPosition(o.t, o.lat, o.lon);
  var ill = moonIllumination(o.t);
  var altDeg = sun.alt / RAD;
  var moonAltDeg = moon.alt / RAD;
  var P = paletteAt(altDeg);
  var c = conditionLook(o.cond);

  var wet = c.rain || c.snow || c.hail || c.lightning;
  var cover = c.cover;
  if (o.cloud !== undefined) {
    cover = clamp(0.2 * c.cover + 0.8 * (o.cloud / 100), 0, 1);
    if (wet) cover = Math.max(cover, 0.85);
  }
  var rain = c.rain;
  var snow = c.snow;
  var hail = c.hail;
  if (o.precip !== undefined && wet) {
    var k = clamp(0.45 + o.precip / 3, 0.45, 1.25);
    rain = clamp(rain * k * 1.3, 0, 1);
    snow = clamp(snow * k * 1.3, 0, 1);
    hail = clamp(hail * k * 1.3, 0, 1);
  }

  var dayF = smooth(-8, 8, altDeg);
  var nightF = 1 - dayF;
  var overcast = smooth(0.55, 1, cover) * (0.75 + 0.25 * c.dark);
  var storm = 1 - 0.55 * c.dark;
  var gz = v3scale(v3mix(GREY_NIGHT_Z, GREY_DAY_Z, dayF), storm);
  var gh = v3scale(v3mix(GREY_NIGHT_H, GREY_DAY_H, dayF), storm);
  var zenith = v3mix(P.zenith, gz, overcast);
  var horizon = v3mix(P.horizon, gh, overcast);
  if (c.fog) {
    var l = v3lum(horizon) * 1.15;
    horizon = v3mix(horizon, [l, l, l * 1.03], 0.6 * c.fog);
    zenith = v3mix(zenith, horizon, 0.55 * c.fog);
  }
  if (c.haze) {
    horizon = v3mix(horizon, v3scale(DUST, 0.15 + 0.85 * dayF), 0.55 * c.haze);
    zenith = v3mix(zenith, v3scale(DUST, 0.08 + 0.4 * dayF), 0.35 * c.haze);
  }
  var glow = v3scale(P.glow, P.glowK * (1 - 0.92 * overcast) * (1 - 0.5 * c.fog));

  var sunDir = viewDir(sun.az, sun.alt, frame);
  var moonDir = viewDir(moon.az, moon.alt, frame);

  var sunI = P.lightK;
  var moonI = smooth(-2, 10, moonAltDeg) * ill.fraction * 0.16 * nightF;
  var sunLight = v3scale(P.light, sunI);
  var moonLight = v3scale(MOONLIGHT, moonI);
  var w = sunI / (sunI + moonI + 1e-4);
  var lightDir = sunI + moonI > 1e-4 ? v3norm(v3mix(moonDir, sunDir, w)) : [0, 1, 0];
  var lightCol = v3scale(v3add(sunLight, moonLight), 1 - 0.6 * c.dark);

  var ambTop = v3add(v3scale(zenith, 0.9), v3scale(horizon, 0.25));
  var ambBot = v3add(v3scale(horizon, 0.5), v3scale(zenith, 0.12));
  ambTop = v3add(ambTop, [0.006, 0.008, 0.016]);
  // Subtle warm bounce on nocturnal overcast clouds to simulate ambient ground light.
  ambBot = v3add(ambBot, v3scale([0.03, 0.022, 0.014], nightF * cover));
  ambTop = v3add(ambTop, v3scale(moonLight, 0.3));
  ambTop = v3scale(ambTop, 1 - 0.45 * c.dark);
  ambBot = v3scale(ambBot, 1 - 0.45 * c.dark);

  var ridge = v3scale(v3mix(RIDGE_NIGHT, RIDGE_DAY, dayF), 1 - 0.35 * c.dark);
  var snowGround = Math.max(c.snow, o.tempC !== undefined && o.tempC < -1 && cover > 0.6 ? 0.4 : 0);
  if (snowGround) ridge = v3mix(ridge, v3mix(SNOW_NIGHT, SNOW_DAY, dayF), 0.65 * snowGround);

  // Phase angle in radians for lunar disc shading; mirrored in the southern hemisphere.
  var phaseAngle = ill.phase * 2 * Math.PI * (o.lat >= 0 ? 1 : -1);

  var windMs = (o.windMs || 0) + c.wind * 9;
  var toward = (o.bearing === undefined ? 270 : o.bearing + 180) * RAD;
  var rel = wrapPi(toward - frame.yaw);
  // Enforce a minimum lateral wind component so cloud drift remains visible across
  // the viewport even when wind blows directly toward or away from the camera.
  var side = Math.sin(rel);
  side = (side < 0 ? -1 : 1) * Math.max(Math.abs(side), 0.6);
  var ahead = Math.cos(rel);
  var wl = Math.sqrt(side * side + ahead * ahead);
  var windDir = [side / wl, ahead / wl];

  return {
    sunDir: sunDir,
    moonDir: moonDir,
    lightDir: lightDir,
    lightCol: lightCol,
    sunCol: v3scale(P.light, (1 - 0.3 * c.dark) * (1 - 0.95 * overcast)),
    zenith: zenith,
    horizon: horizon,
    glow: glow,
    ambTop: ambTop,
    ambBot: ambBot,
    ridge: ridge,
    sunset: P.sunsetK * (1 - 0.7 * overcast),
    sunVis: smooth(-2, 0.5, altDeg),
    moonVis: smooth(-1, 3, moonAltDeg) * (0.3 + 0.7 * nightF),
    moonPhase: phaseAngle,
    moonFrac: ill.fraction,
    night: smooth(-4, -13, altDeg) * (1 - 0.8 * c.fog),
    cover: cover,
    dark: c.dark,
    rain: rain,
    snow: snow,
    hail: hail,
    fog: c.fog,
    haze: c.haze,
    lightning: c.lightning,
    exposure: 1 + 0.7 * nightF,
    windDir: windDir,
    windSpeed: 0.05 + Math.min(windMs, 20) * 0.014,
    slant: -Math.sin(rel) * Math.min(windMs / 14, 1) * 0.35,
    altDeg: altDeg,
  };
}

// Target keys interpolated per frame by the card renderer.
var SKY_VEC3 = ["sunDir", "moonDir", "lightDir", "lightCol", "sunCol", "zenith", "horizon", "glow", "ambTop", "ambBot", "ridge"];
var SKY_FLOAT = ["sunset", "sunVis", "moonVis", "moonFrac", "night", "cover", "dark", "rain", "snow", "hail", "fog", "haze", "exposure"];
// ---- Cielo 50-shader.js ----
// Single-pass procedural sky fragment shader (WebGL 1 / GLSL ES 1.00).
// Renders the atmospheric gradient, celestial bodies, raymarched volumetric clouds,
// lightning, layered parallax terrain with aerial perspective, fog, and precipitation.
// Raymarch sample counts (STEPS, LSTEPS) are injected as #define directives at compile time.
// With CLOUD_TEX defined (cinema tier) the clouds come from the accumulated cloud pass in
// 55-cinema.js instead of the inline raymarch, and light shafts are added on top.

const SKY_VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const SKY_PRECISION = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

// Uniforms and helpers shared by the sky shader and the cinema cloud pass.
const SKY_COMMON = `
uniform vec2 uRes;
uniform float uTime;
uniform sampler2D uNoise;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uLightDir;
uniform vec3 uLightCol;
uniform vec3 uSunCol;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform vec3 uAmbTop;
uniform vec3 uAmbBot;
uniform vec3 uRidge;
uniform float uSunset;
uniform float uSunVis;
uniform float uMoonVis;
uniform float uMoonPhase;
uniform float uMoonFrac;
uniform float uNight;
uniform float uCover;
uniform float uDark;
uniform float uRain;
uniform float uSnow;
uniform float uHail;
uniform float uFog;
uniform float uHaze;
uniform float uExposure;
uniform vec2 uWind;
uniform float uSlant;
uniform float uFlash;
uniform float uFlashAz;
uniform float uBolt;
uniform float uBoltSeed;
uniform float uHfov;
uniform float uHMin;
uniform float uHMax;
uniform float uFront;
uniform vec2 uPar;
uniform float uScenery;

// Cloud slab altitude bounds [CB, CT] and maximum raymarch distance in world units.
const float CB = 1.0;
const float CT = 2.6;
const float TMAX = 44.0;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Single-lookup 3D value noise using a 256x256 RG noise atlas where G stores R shifted
// by (37, 17), encoding adjacent z-slices for hardware bilinear interpolation.
float noise3(vec3 x) {
  vec3 p = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  vec2 uv = (p.xy + vec2(37.0, 17.0) * p.z) + f.xy;
  vec2 rg = texture2D(uNoise, (uv + 0.5) / 256.0).yx;
  return mix(rg.x, rg.y, f.z);
}

float noise1(float x) {
  float i = floor(x);
  float f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash11(i), hash11(i + 1.0), f);
}

// 5-octave 1D fBM normalized to [0, 1]; ridged blends between rolling hills and sharp peaks.
float terrain(float x, float ridged) {
  float s = 0.0;
  float a = 0.5;
  float f = 1.0;
  for (int i = 0; i < 5; i++) {
    float n = noise1(x * f + float(i) * 17.31);
    n = mix(n, 1.0 - abs(2.0 * n - 1.0), ridged);
    s += a * n;
    a *= 0.5;
    f *= 2.13;
  }
  return s / 0.96875;
}

// Guarded 2D normalization that avoids NaN on degenerate zero-length horizontal projections.
vec2 safeNorm2(vec2 v) {
  float l = length(v);
  return l > 1e-5 ? v / l : vec2(0.0, 1.0);
}

// Henyey-Greenstein phase function for forward and backward cloud scattering.
float hg(float mu, float g) {
  float g2 = g * g;
  float denom = max(1.0 + g2 - 2.0 * g * clamp(mu, -1.0, 1.0), 1e-4);
  return (1.0 - g2) / (denom * sqrt(denom));
}

// Exponential shoulder compressor above 0.8 linear to prevent harsh highlight clipping.
vec3 softClip(vec3 c) {
  vec3 hi = 1.0 - 0.2 * exp(-(c - 0.8) / 0.2);
  return mix(c, hi, step(0.8, c));
}

// Sky dome

// Evaluates background sky radiance. Setting sharp = 0 omits the tight solar corona
// so horizon samples reused for haze and fog do not stretch into a vertical glare band.
vec3 skyColor(vec3 rd, float sharp) {
  float y = clamp(rd.y, 0.0, 1.0);
  float hy = 1.0 - y;
  float hy2 = hy * hy;
  vec3 c = mix(uZenith, uHorizon, hy2 * hy2 * hy);
  float mu = clamp(dot(rd, uSunDir), 0.0, 1.0);
  if (mu > 0.0001) {
    float mu2 = mu * mu;
    float mu4 = mu2 * mu2;
    c += uGlow * (0.18 * mu4 + sharp * (0.45 * pow(mu, 32.0) + 1.2 * pow(mu, 512.0)));
  }
  if (uSunset > 0.001) {
    vec2 a = safeNorm2(rd.xz);
    vec2 b = safeNorm2(uSunDir.xz);
    float side = clamp(dot(a, b) * 0.5 + 0.5, 0.0, 1.0);
    if (side > 0.0001) c += uGlow * uSunset * pow(side, 2.5) * exp(-y * 9.0) * 0.9;
  }
  if (uMoonVis > 0.001 && uMoonFrac > 0.001) {
    float mm = clamp(dot(rd, uMoonDir), 0.0, 1.0);
    if (mm > 0.0001) c += vec3(0.5, 0.58, 0.75) * uMoonVis * uMoonFrac * (0.02 * pow(mm, 8.0) + 0.07 * pow(mm, 220.0));
  }
  if (rd.y < 0.0) c = mix(uHorizon, uHorizon * 0.55, clamp(-rd.y * 5.0, 0.0, 1.0));
  return c;
}

#ifdef HIST8
// Hverdagsro: the cinema cloud history in RGBA8, for screens without a float colour buffer. Radiance is packed with a
// Reinhard curve and a square root (more steps in the dark), alpha as it is; a dither that changes every frame rounds
// the 8 bits up or down at random, so the history's blend (0.86) never sticks on a step and no bands form.
vec4 histDec(vec4 e) {
  vec3 r = min(e.rgb * e.rgb, vec3(0.996));
  return vec4(r / (1.0 - r), e.a);
}
vec4 histEnc(vec4 c, vec2 px, float frame) {
  vec3 x = max(c.rgb, vec3(0.0));
  vec4 e = vec4(sqrt(x / (1.0 + x)), clamp(c.a, 0.0, 1.0));
  float n = hash12(px + frame * vec2(7.13, 3.71)) - 0.5;
  return clamp(e + n / 255.0, 0.0, 1.0);
}
#endif
`;

const SKY_FRAG =
  SKY_PRECISION +
  SKY_COMMON +
  `
vec3 starField(float az, float hh) {
  vec2 g = vec2(az, hh) * 62.0;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float r = hash12(id);
  if (r > 0.075) return vec3(0.0);
  vec2 o = (vec2(hash12(id + 7.13), hash12(id + 3.71)) - 0.5) * 0.7;
  float pxPerCell = uRes.x / (uHfov * 62.0);
  float d = length(f - o) * pxPerCell;
  float b = hash12(id + 11.9);
  b = pow(b, 6.0) * 1.6 + 0.05;
  float tw = 0.7 + 0.3 * sin(uTime * (1.3 + r * 30.0) + r * 600.0);
  float s = (1.0 - smoothstep(0.0, 0.55 + b * 0.5, d)) * b * tw;
  vec3 c = mix(vec3(1.0, 0.86, 0.72), vec3(0.75, 0.84, 1.0), hash12(id + 5.3));
  return c * s;
}

vec3 milkyWay(float az, float hh) {
  float center = 0.32 + 0.28 * sin(az * 0.7 + 1.3);
  float band = exp(-pow((hh - center) / 0.13, 2.0));
  float n = noise3(vec3(az * 5.0, hh * 7.0, 2.0)) * 0.6 + noise3(vec3(az * 13.0, hh * 15.0, 5.0)) * 0.4;
  return vec3(0.75, 0.8, 1.0) * band * smoothstep(0.35, 0.8, n) * 0.022;
}

// Hverdagsro: a screen pixel covers uHfov / width across and (uHMax - uHMin) / height up, which differ (on a phone
// about 1.8 : 1). A disc round in the sky then came out tall and narrow; its across-part is scaled by that ratio.
float hvPxAspect() { return (uHfov / uRes.x) / max((uHMax - uHMin) / uRes.y, 1e-6); }
vec2 hvDiscQ(vec3 rd, vec3 m) {
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), m));
  vec3 up = cross(m, right);
  return vec2(dot(rd, right) / hvPxAspect(), dot(rd, up));
}

vec3 moonDisc(vec3 rd) {
  vec3 m = uMoonDir;
  if (dot(rd, m) < 0.8) return vec3(0.0);
  float R = 0.038;
  vec2 q = hvDiscQ(rd, m) / R;
  float d = length(q);
  if (d > 1.1) return vec3(0.0);
  float z = sqrt(max(1.0 - d * d, 0.0));
  vec3 n = vec3(q, z);
  vec3 L = vec3(sin(uMoonPhase), 0.0, -cos(uMoonPhase));
  float lit = smoothstep(-0.06, 0.12, dot(n, L));
  float maria = noise3(vec3(q * 2.2 + 4.0, 3.0)) * 0.6 + noise3(vec3(q * 5.0 + 9.0, 7.0)) * 0.4;
  float tex = 0.7 + 0.3 * smoothstep(0.62, 0.38, maria);
  float edge = 1.0 - smoothstep(0.94, 1.0, d);
  return vec3(1.0, 0.96, 0.88) * (lit * tex * 1.3 + 0.03) * edge;
}

#ifndef CLOUD_TEX
// Volumetric clouds

float cloudField(vec3 q) {
  return noise3(q) * 0.52 + noise3(q * 2.07 + vec3(3.1, 1.7, 8.3)) * 0.3 + noise3(q * 4.33 + vec3(7.2, 4.1, 2.9)) * 0.18;
}

float density(vec3 p, float detail) {
  float h = (p.y - CB) / (CT - CB);
  if (h <= 0.0 || h >= 1.0) return 0.0;
  vec3 q = p * 0.45;
  q.xz += uWind;
  q.y -= uTime * 0.01;
  float n = cloudField(q);
  float thr = mix(0.8, 0.27, uCover);
  float top = mix(0.6, 1.0, uCover * uCover);
  float prof = smoothstep(0.0, 0.14, h) * (1.0 - smoothstep(top * 0.45, top, h));
  float d = n - thr - (1.0 - prof) * 0.3;
  if (d <= 0.0) return 0.0;
  if (detail > 0.5) {
    float e = noise3(q * 6.1 + vec3(0.0, uTime * 0.05, 0.0)) * 0.62 + noise3(q * 13.7) * 0.38;
    d -= e * 0.085 * (1.0 + h);
    if (d <= 0.0) return 0.0;
  }
  return min(d * 5.0, 1.0);
}

float lightDepth(vec3 p) {
  float od = 0.0;
  for (int j = 0; j < LSTEPS; j++) {
    float s = (float(j) + 0.5) / float(LSTEPS);
    od += density(p + uLightDir * (0.06 + s * s * 1.3), 0.0);
  }
  float h = clamp((CT - p.y) / (CT - CB), 0.0, 1.0);
  float slab = max(uCover - 0.55, 0.0) * 6.0 * (1.0 + uDark) * h / max(uLightDir.y, 0.2);
  return od * 4.35 / float(LSTEPS) + slab;
}

// Raymarches the horizontal cloud slab with dual-lobe Henyey-Greenstein scattering,
// Beer-Lambert + powder attenuation, and per-pixel jitter to suppress banding.
vec4 clouds(vec3 rd, float jit, float az, out float dist) {
  dist = TMAX;
  if (rd.y < 0.012 || uCover < 0.01) return vec4(0.0);
  float t0 = CB / rd.y;
  if (t0 > TMAX) return vec4(0.0);
  float t1 = min(CT / rd.y, TMAX);
  float dt = (t1 - t0) / float(STEPS);
  float t = t0 + dt * jit;
  float T = 1.0;
  vec3 acc = vec3(0.0);
  float mu = dot(rd, uLightDir);
  float ph = 0.7 * hg(mu, 0.62) + 0.3 * hg(mu, -0.2);
  float flash = uFlash * exp(-abs(az - uFlashAz) * 3.2);
  float first = -1.0;
  float sigmaK = 3.4 + 2.6 * uDark;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = rd * t;
    float d = density(p, 1.0);
    if (d > 0.001) {
      if (first < 0.0) first = t;
      float h = clamp((p.y - CB) / (CT - CB), 0.0, 1.0);
      float od = lightDepth(p);
      float beer = exp(-od) * 0.8 + exp(-od * 0.22) * 0.25;
      float powder = 1.0 - 0.5 * exp(-d * 7.0);
      vec3 amb = mix(uAmbBot, uAmbTop, h * h);
      vec3 L = uLightCol * beer * (0.3 + 0.7 * ph) * powder + amb;
      L += vec3(0.8, 0.85, 1.0) * flash * (1.4 - h) * 0.9;
      float a = 1.0 - exp(-d * sigmaK * dt);
      acc += T * a * L;
      T *= 1.0 - a;
      if (T < 0.015) break;
    }
    t += dt;
  }
  if (first > 0.0) dist = first;
  float fade = 1.0 - smoothstep(TMAX * 0.5, TMAX, dist);
  return vec4(acc, 1.0 - T) * fade;
}
#else
uniform sampler2D uClouds;

// Crepuscular rays (screen-space radial light shafts). Marches from each pixel toward
// the sun over the accumulated cloud alpha: sunlit air crossing broken cloud gaps adds
// warm forward scatter, while completely clear or fully sealed skies stay unaffected.
vec3 shafts(vec2 uv, vec3 rd, float jit, float cover, float hh) {
  if (uSunVis < 0.001 || uCover < 0.12 || hh < uFront - 0.05) return vec3(0.0);
  float azS = atan(uSunDir.x, uSunDir.z);
  float hhS = uSunDir.y / max(length(uSunDir.xz), 0.001);
  vec2 sp = vec2((azS - uPar.x * 0.015) / uHfov + 0.5, (hhS - uPar.y * 0.012 - uHMin) / (uHMax - uHMin));
  float frame = 1.0 - smoothstep(0.6, 1.25, abs(sp.x - 0.5));
  float mu = clamp(dot(rd, uSunDir), 0.0, 1.0);
  if (frame <= 0.0 || mu < 0.001) return vec3(0.0);
  float halo = pow(mu, 4.0) * 0.6 + pow(mu, 32.0) * 0.4;
  if (halo < 0.002) return vec3(0.0);
  vec2 d = sp - uv;
  float len = length(d * vec2(uRes.x / uRes.y, 1.0));
  vec2 stepv = d * min(1.0, 0.85 / max(len, 0.001)) / float(SHAFT_STEPS);
  vec2 p = uv + stepv * jit;
  float open = 0.0;
  float wsum = 0.0;
  float w = 1.0;
  for (int i = 0; i < SHAFT_STEPS; i++) {
    open += (1.0 - texture2D(uClouds, p).a) * w;
    wsum += w;
    w *= 0.94;
    p += stepv;
  }
  open = clamp(open / wsum, 0.0, 1.0);
  // Require both cloud presence and sunlit gaps so clear skies stay unchanged.
  float breaks = smoothstep(0.12, 0.38, uCover) * (1.0 - smoothstep(0.88, 0.99, uCover));
  float beam = open > 0.001 ? pow(open, 2.2) * smoothstep(0.12, 0.65, open) : 0.0;
  float k = 0.42 * (0.45 + 1.05 * uSunset + 0.5 * uHaze + 0.35 * uFog) * uSunVis * frame * breaks;
  return uGlow * halo * k * beam * (1.0 - 0.6 * cover);
}
#endif

// Terrain silhouettes (uScenery: 0 = none, 1 = mountains, 2 = hills)

float crest0(float x) {
  if (uScenery < 1.5) return 0.035 + 0.2 * (terrain(x * 1.3 + 3.0, 0.7) - 0.45);
  return 0.012 + 0.06 * (terrain(x * 1.1 + 3.0, 0.0) - 0.5);
}
float crest1(float x) {
  if (uScenery < 1.5) return -0.005 + 0.13 * (terrain(x * 2.2 + 11.0, 0.5) - 0.45);
  return -0.012 + 0.05 * (terrain(x * 1.7 + 11.0, 0.0) - 0.5);
}
float crest2(float x) {
  if (uScenery < 1.5) return -0.045 + 0.075 * (terrain(x * 3.6 + 23.0, 0.25) - 0.45);
  return -0.04 + 0.04 * (terrain(x * 2.6 + 23.0, 0.0) - 0.5);
}
float crestFront(float x) {
  return uFront + 0.075 * (terrain(x * 1.6 + 41.0, 0.0) - 0.5);
}

vec3 ridgeColor(float c, float hh, float haze, vec3 hz, vec3 rd, float pxh) {
  float below = clamp((c - hh) * 5.0, 0.0, 1.0);
  float k = clamp(haze + below * 0.16 * (1.0 - haze) + uFog * 0.35 + uRain * 0.15 + uHaze * 0.15, 0.0, 0.97);
  vec3 col = mix(uRidge, hz, k);
  vec2 a = safeNorm2(rd.xz);
  vec2 b = safeNorm2(uSunDir.xz);
  float side = clamp(dot(a, b), 0.0, 1.0);
  float s2 = side * side;
  float rim = (1.0 - smoothstep(0.0, pxh * 3.0, c - hh)) * (s2 * s2 * s2) * (uSunset * 0.8 + 0.2 * uSunVis);
  return col + uGlow * rim * 0.6;
}

// Screen-space precipitation layers

float rainLayer(vec2 p, float scale, float speed, float amount, float px, float seed, float width) {
  p.x += p.y * uSlant;
  vec2 q = vec2(p.x * scale, p.y * scale * 0.18 + uTime * speed + seed);
  float cx = floor(q.x);
  q.y += hash11(cx + seed * 13.0) * 10.0;
  vec2 id = vec2(cx, floor(q.y));
  vec2 f = fract(q);
  if (hash12(id + seed) > amount * 0.9) return 0.0;
  float x0 = 0.15 + 0.7 * hash12(id + 7.7 + seed);
  float w = px * scale * width;
  float line = 1.0 - smoothstep(0.0, w, abs(f.x - x0));
  float len = 0.25 + 0.35 * hash12(id + 3.3);
  return line * (1.0 - smoothstep(0.0, len, f.y));
}

float flakeLayer(vec2 p, float scale, float speed, float amount, float px, float seed, float size, float sway) {
  p.x += p.y * uSlant * 0.6;
  vec2 q = p * scale;
  q.y += uTime * speed;
  vec2 id = floor(q);
  vec2 f = fract(q) - 0.5;
  float r = hash12(id + seed);
  if (r > amount) return 0.0;
  vec2 o = (vec2(hash12(id + 1.3 + seed), hash12(id + 5.1 + seed)) - 0.5) * 0.55;
  o.x += sin(uTime * (0.8 + r) + r * 40.0) * sway;
  float d = length(f - o) / (px * scale);
  return 1.0 - smoothstep(size * 0.35, size, d);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float azB = (uv.x - 0.5) * uHfov;
  float az = azB + uPar.x * 0.015;
  float hh = mix(uHMin, uHMax, uv.y) + uPar.y * 0.012;
  vec3 rd = normalize(vec3(sin(az), hh, cos(az)));
  float pxh = (uHMax - uHMin) / uRes.y;
  // Interleaved gradient noise (Jimenez 2014) offsets the initial raymarch step per pixel.
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));

  vec3 col = skyColor(rd, 1.0);
  vec3 hz = skyColor(normalize(vec3(rd.x, 0.03, rd.z)), 0.0);

  if (uNight > 0.001 && hh > -0.05) {
    float above = smoothstep(-0.02, 0.12, hh);
    col += (starField(az, hh) + milkyWay(az, hh)) * uNight * above;
  }
  if (uMoonVis > 0.001) col += moonDisc(rd) * uMoonVis;
  if (uSunVis > 0.001) {
    float mu = dot(rd, uSunDir);
    // Attenuate the solar disc under overcast skies while leaving a muted glow in fog.
    float veil = (1.0 - smoothstep(0.7, 0.92, uCover)) * (1.0 - 0.7 * uFog);
    // Hverdagsro: the disc as round on the screen as the moon's (hvDiscQ); the glow above stays as it was
    vec2 sq = mu > 0.8 ? hvDiscQ(rd, uSunDir) : vec2(1.0);
    float muD = 1.0 - 0.5 * dot(sq, sq);
    col += uSunCol * smoothstep(0.9988, 0.99905, muD) * 9.0 * uSunVis * veil;
  }

#ifdef CLOUD_TEX
  // Cinema: clouds arrive shaded and hazed from the cloud pass. Lightning lights them
  // here, so the accumulated layer stays steady while the flash stays instant.
  vec4 cl = texture2D(uClouds, uv);
#ifdef HIST8
  cl = histDec(cl);
#endif
  cl.rgb += vec3(0.8, 0.85, 1.0) * uFlash * exp(-abs(az - uFlashAz) * 3.2) * 0.8 * cl.a;
  col = col * (1.0 - cl.a) + cl.rgb;
  col += shafts(uv, rd, jit, cl.a, hh);
#else
  float dist;
  vec4 cl = clouds(rd, jit, az, dist);
  // Blend distant clouds into the horizon color via exponential aerial perspective.
  cl.rgb = mix(cl.rgb, hz * cl.a, (1.0 - exp(-dist * 0.035)) * 0.85);
  col = col * (1.0 - cl.a) + cl.rgb;
#endif

  col += vec3(0.55, 0.6, 0.8) * uFlash * 0.1 * exp(-abs(az - uFlashAz) * 2.0) * smoothstep(-0.1, 0.3, hh);

  if (uBolt > 0.001 && hh < 0.32 && hh > -0.12) {
    float bx = uFlashAz + (noise1(hh * 18.0 + uBoltSeed) - 0.5) * 0.07 + (noise1(hh * 55.0 + uBoltSeed * 1.7) - 0.5) * 0.025;
    float dx = abs(az - bx) / (uHfov / uRes.x);
    float fadeTop = 1.0 - smoothstep(0.24, 0.32, hh);
    col += vec3(0.8, 0.85, 1.0) * (exp(-dx * dx * 0.5) * 6.0 + exp(-dx * 0.25) * 0.25) * uBolt * fadeTop;
  }

  float cf = uFront;
  if (uScenery > 0.5) {
    float c0 = crest0(azB + uPar.x * 0.025);
    col = mix(col, ridgeColor(c0, hh, 0.6, hz, rd, pxh), 1.0 - smoothstep(c0 - pxh, c0 + pxh, hh));
    float c1 = crest1(azB + uPar.x * 0.04);
    col = mix(col, ridgeColor(c1, hh, 0.4, hz, rd, pxh), 1.0 - smoothstep(c1 - pxh, c1 + pxh, hh));
    float c2 = crest2(azB + uPar.x * 0.06);
    col = mix(col, ridgeColor(c2, hh, 0.2, hz, rd, pxh), 1.0 - smoothstep(c2 - pxh, c2 + pxh, hh));
    cf = crestFront(azB + uPar.x * 0.09);
  }
  {
    // Foreground meadow silhouette with directional solar rim lighting along the crest.
    vec3 g = mix(uRidge * 0.72, hz, 0.08 + uFog * 0.3 + uRain * 0.08);
    g *= 0.8 + 0.2 * smoothstep(uHMin, cf, hh);
    vec2 ga = safeNorm2(rd.xz);
    vec2 gb = safeNorm2(uSunDir.xz);
    float gs = clamp(dot(ga, gb), 0.0, 1.0);
    float gs2 = gs * gs;
    float rim = (1.0 - smoothstep(0.0, pxh * 2.5, cf - hh)) * (gs2 * gs2) * (uSunset * 0.9 + 0.25 * uSunVis);
    g += uGlow * rim * 0.5 + hz * (1.0 - smoothstep(0.0, pxh * 1.5, cf - hh)) * 0.12;
    col = mix(col, g, 1.0 - smoothstep(cf - pxh * 0.75, cf + pxh * 0.75, hh));
  }

  vec3 fogc = mix(hz, vec3(dot(hz, vec3(0.3, 0.55, 0.15))), 0.4) * 1.08 + uAmbTop * 0.1;
  if (uFog > 0.001) {
    float fn = noise3(vec3(azB * 2.5 + uTime * 0.015, hh * 9.0, uTime * 0.01));
    float fb = uFog * exp(-max(hh + 0.02, 0.0) * 6.0) * (0.65 + 0.35 * fn);
    col = mix(col, fogc, clamp(fb, 0.0, 0.95));
    col = mix(col, fogc, uFog * 0.25);
  }
  col = mix(col, hz * 0.9, uRain * 0.25 * exp(-max(hh, 0.0) * 5.0));
  if (uHaze > 0.001) col = mix(col, uHorizon * 1.05, uHaze * 0.3);

  vec2 sp = vec2(gl_FragCoord.x / uRes.y, uv.y);
  float px = 1.0 / uRes.y;
  if (uRain > 0.01) {
    float r = rainLayer(sp, 13.0, 2.1, uRain, px, 0.0, 1.6) * 0.6
            + rainLayer(sp, 23.0, 2.7, uRain, px, 1.7, 1.2) * 0.42
            + rainLayer(sp, 38.0, 3.3, uRain, px, 3.3, 1.0) * 0.3;
    vec3 rc = mix(uHorizon, vec3(0.9), 0.55) * 0.8 + uAmbTop + vec3(0.6, 0.65, 0.8) * uFlash * 0.5;
    col = mix(col, rc, clamp(r, 0.0, 1.0) * 0.55);
  }
  if (uSnow > 0.01) {
    float s = flakeLayer(sp, 6.0, 1.6, uSnow * 0.55, px, 0.0, 3.4, 0.16)
            + flakeLayer(sp, 10.0, 1.8, uSnow * 0.6, px, 2.1, 2.4, 0.14) * 0.8
            + flakeLayer(sp, 16.0, 2.0, uSnow * 0.65, px, 4.7, 1.7, 0.12) * 0.6;
    vec3 sc = clamp(uAmbTop * 2.5 + uLightCol * 0.4, vec3(0.16), vec3(1.0));
    col = mix(col, sc, clamp(s, 0.0, 1.0) * 0.9);
  }
  if (uHail > 0.01) {
    float g = flakeLayer(sp, 9.0, 9.0, uHail * 0.45, px, 8.0, 2.8, 0.02)
            + flakeLayer(sp, 15.0, 11.0, uHail * 0.5, px, 9.5, 2.0, 0.02) * 0.7;
    vec3 gc = clamp(uAmbTop * 2.8 + uLightCol * 0.5, vec3(0.2), vec3(1.0));
    col = mix(col, gc, clamp(g, 0.0, 1.0) * 0.85);
  }

  // Exposure, soft highlight roll-off, gamma encoding, and 8-bit dithering to reduce banding.
  col *= uExposure;
  col = softClip(max(col, vec3(0.0)));
  col = pow(col, vec3(1.0 / 2.2));
  col += (hash12(gl_FragCoord.xy + fract(uTime) * 17.0) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;
// ---- Cielo 55-cinema.js ----
// Cinema quality tier (WebGL 2 / GLSL ES 3.00).
// Renders clouds in a dedicated reduced-resolution pass into a ping-pong RGBA16F history
// buffer with temporal reprojection for wind drift and pointer parallax. Shapes come
// from tileable 3D Perlin-Worley and Worley volumes baked once on the GPU; shading
// combines multi-lobe Henyey-Greenstein scattering, 3-octave multiple scattering,
// backlit silver lining, and height-aware ambient occlusion. The composite pass
// (CLOUD_TEX in 50-shader.js) layers the clouds and evaluates crepuscular rays.
// References: Schneider & Vos (GPU Pro 7), Hillaire (Frostbite 2016), Wrenninge (2013).

const SKY_VERT3 = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

// Compatibility preamble allowing GLSL ES 1.00 SKY_COMMON to compile under ES 3.00.
const CLOUD_HEAD = `
precision highp float;
precision highp sampler3D;
#define texture2D texture
`;

const CLOUD_PASS = `
uniform sampler3D uShape;
uniform sampler3D uDetail;
uniform sampler2D uHistory;
uniform float uBlend;
uniform vec2 uPrevPar;
uniform vec2 uWindDelta;
uniform vec2 uJitter;
uniform float uFrame;
out vec4 outColor;

// Noise tilings per world unit; chosen so the 4096-unit wind offset wraps on an exact
// integer tile count (1000 shape tiles, 8000 detail tiles) with zero seam pops.
const float SHAPE = 0.10986328125;
const float DETAIL = 0.87890625;
// Converts legacy wind offsets (in 0.45x noise space) back into world units.
const float WIND_K = 2.2222222;
const float SIG = 12.0;
const float GAIN = 0.96;

float remap(float v, float a, float b, float c, float d) {
  return c + (v - a) / max(b - a, 1e-4) * (d - c);
}

// Mesoscale coverage map forming distinct cloud banks and clear-sky corridors.
// Frequencies align with the 4096-unit wind wrap (1024 and 2048 atlas texels).
float weather(vec3 p) {
  vec2 w = p.xz * 0.45 + uWind;
  return noise3(vec3(w * 0.25, 1.7)) * 0.65 + noise3(vec3(w * 0.5 + 7.0, 4.2)) * 0.35;
}

float coverage(vec3 p) {
  float c = clamp(uCover, 0.0, 1.0);
  float wm = clamp((weather(p) - 0.5) * 1.9, -0.5, 0.5);
  // Broken skies vary the most. Above about 0.8 the deck closes and only its thickness
  // varies, so cloudy, rainy and stormy skies read as overcast, as in the other tiers.
  float m = max(4.0 * c * (1.0 - c), 0.0);
  float broken = m > 0.0001 ? pow(m, 0.85) : 0.0;
  float spread = mix(0.15, 0.9, broken) * (1.0 - 0.75 * smoothstep(0.62, 0.9, c));
  return clamp(c + wm * spread, 0.0, 1.0);
}

// Base cumulus field: Perlin-Worley carved by low-frequency Worley and shaped by a vertical
// profile (flat condensation bases, billowy tops that grow taller with cover and storms).
float shape(vec3 p, float cov, out float h, out vec3 q) {
  h = (p.y - CB) / (CT - CB);
  q = vec3(0.0);
  if (h <= 0.0 || h >= 1.0 || cov <= 0.01) return 0.0;
  vec2 xz = p.xz + uWind * WIND_K;
  q = vec3(xz.x, p.y * 1.45 - uTime * 0.003, xz.y) * SHAPE;
  vec4 n = textureLod(uShape, q, 0.0);
  float low = dot(n.gba, vec3(0.625, 0.25, 0.125));
  float base = clamp(remap(n.r, (1.0 - low) * 0.26, 1.0, 0.0, 1.0), 0.0, 1.0);
  float top = mix(0.66, 1.0, clamp(cov + uDark * 0.25, 0.0, 1.0));
  float prof = smoothstep(0.0, 0.11, h) * (1.0 - smoothstep(top * 0.55, top, h));
  float thr = mix(0.52, 0.06, cov > 0.0001 ? pow(cov, 0.85) : 0.0);
  float d = max(remap(base * prof, thr, 1.0, 0.0, 1.0), 0.0);
  // Overcast: a stratus deck fills the gaps between cells, thicker where the cells are.
  // It follows the sky's overall cover, so broken and windy skies keep their gaps.
  float deck = smoothstep(0.72, 0.9, uCover) * smoothstep(0.6, 0.85, cov);
  float sprof = smoothstep(0.0, 0.06, h) * (1.0 - smoothstep(0.3, 0.7, h));
  d = max(d, deck * sprof * (0.24 + 0.36 * base));
  return d * smoothstep(0.02, 0.26, cov);
}

// High-frequency erosion: soft wisps near bases, cauliflower billow domes along upper edges.
float erode(float d, vec3 q, float h, float lod) {
  vec3 dq = q * (DETAIL / SHAPE) + vec3(uTime * 0.005, uTime * 0.009, 0.0);
  float hf = dot(textureLod(uDetail, dq, lod).rgb, vec3(0.625, 0.25, 0.125));
  float m = mix(hf, 1.0 - hf, clamp(h * 4.5, 0.0, 1.0));
  return max(remap(d, m * 0.3, 1.0, 0.0, 1.0), 0.0);
}

// Sunward optical depth: geometric march through the shape volume plus large-scale deck
// extinction for thick overcast and storm canopies beyond the local march radius.
float lightDepth(vec3 p, float cov) {
  float od = 0.0;
  float s = 0.07;
  float x = 0.0;
  for (int j = 0; j < LSTEPS; j++) {
    x += s;
    float hh;
    vec3 qq;
    od += shape(p + uLightDir * (x - 0.5 * s), cov, hh, qq) * s;
    s *= 1.65;
  }
  float rest = clamp((CT - p.y) / (CT - CB), 0.0, 1.0);
  float deck = max(uCover - 0.58, 0.0) * 3.8 * (1.0 + 0.9 * uDark) * rest / max(uLightDir.y, 0.22);
  return od * (SIG * (1.0 + 0.45 * uDark)) + deck;
}

// Multi-lobe phase function combining isotropic fill, broad forward scatter, a sharp
// forward silver-lining peak, and gentle back-scatter. c < 1 softens higher octaves.
float phase(float mu, float c) {
  return 0.2 + 0.8 * (0.54 * hg(mu, 0.6 * c) + 0.22 * hg(mu, 0.87 * c) + 0.24 * hg(mu, -0.25 * c));
}

void main() {
  vec2 uv0 = gl_FragCoord.xy / uRes;
  vec2 uv = (gl_FragCoord.xy + uJitter) / uRes;
  float az0 = (uv0.x - 0.5) * uHfov + uPar.x * 0.015;
  float hh0 = mix(uHMin, uHMax, uv0.y) + uPar.y * 0.012;
  vec3 rd0 = normalize(vec3(sin(az0), hh0, cos(az0)));
  float az = (uv.x - 0.5) * uHfov + uPar.x * 0.015;
  float hh = mix(uHMin, uHMax, uv.y) + uPar.y * 0.012;
  vec3 rd = normalize(vec3(sin(az), hh, cos(az)));
  // Interleaved gradient noise advanced by the golden ratio conjugate each frame.
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.618034);

  vec4 cur = vec4(0.0);
  float depth = (CB + CT) * 0.5 / max(rd.y, 0.04);
  if (rd.y > 0.012 && uCover > 0.01 && CB / rd.y < TMAX) {
    float t0 = CB / rd.y;
    float t1 = min(CT / rd.y, TMAX);
    int n = int(clamp((t1 - t0) / 0.045, 20.0, float(STEPS)));
    float dt = (t1 - t0) / float(n);
    float t = t0 + dt * jit;
    vec3 hz = skyColor(normalize(vec3(rd.x, 0.03, rd.z)), 0.0);
    float mu = dot(rd, uLightDir);
    float p0 = phase(mu, 1.0);
    float p1 = phase(mu, 0.45);
    float p2 = phase(mu, 0.15);
    // Light diffused through thick cloud: two-stream transmission falls off as 1 / depth,
    // not exponentially. Weighted up as the sky closes, so overcast stays a bright grey
    // with a lighter patch toward the sun, while cumulus keep their contrast.
    float pd = phase(mu, 0.3) * (0.12 + 0.3 * smoothstep(0.6, 0.95, uCover));
    float px = uHfov / uRes.x;
    float T = 1.0;
    vec3 acc = vec3(0.0);
    float dz = 0.0;
    float wz = 0.0;
    for (int i = 0; i < STEPS; i++) {
      if (i >= n || T < 0.01) break;
      vec3 p = rd * t;
      float cov = coverage(p);
      float h;
      vec3 q;
      float d = shape(p, cov, h, q);
      if (d > 0.0) {
        d = erode(d, q, h, log2(max(t * px * DETAIL * 64.0, 1.0)));
        d *= 1.0 - smoothstep(TMAX * 0.5, TMAX, t);
      }
      if (d > 0.001) {
        float sig = d * SIG * (1.0 + 0.55 * uDark);
        float od = lightDepth(p, cov);
        // 3-octave multiple scattering (Hillaire 2016: each octave halves extinction and
        // weight), so shaded cores and bases stay darker than sunlit edges and tops.
        float ms = exp(-od) * p0 + 0.5 * exp(-od * 0.5) * p1 + 0.25 * exp(-od * 0.25) * p2;
        // Powder darkening applies on front-lit edges while releasing backlit silver linings.
        float powder = mix(1.0 - 0.55 * exp(-sig * 0.45), 1.0, smoothstep(0.15, 0.8, mu));
        // Vertical and optical ambient occlusion keeps overcast and storm bases sculpted.
        float ao = mix(0.42, 1.0, smoothstep(0.0, 0.85, h)) * (0.55 + 0.45 * exp(-od * 0.25));
        vec3 amb = mix(uAmbBot * (0.45 + 0.4 * ao), uAmbTop * (0.75 + 0.25 * ao), smoothstep(0.0, 0.9, h));
        vec3 S = uLightCol * (ms * powder * GAIN + pd / (1.0 + 0.11 * od)) + amb;
        // Per-sample exponential aerial perspective matching the standard tiers.
        S = mix(S, hz, (1.0 - exp(-t * 0.035)) * 0.85);
        float a = T * (1.0 - exp(-sig * dt));
        acc += a * S;
        dz += a * t;
        wz += a;
        T -= a;
      }
      t += dt;
    }
    cur = vec4(acc, 1.0 - T);
    if (wz > 0.001) depth = dz / wz;
  }

  // Reproject from the unjittered pixel ray so temporal history never wobbles with uJitter.
  vec3 P = rd0 * depth;
  P.xz += uWindDelta * WIND_K;
  float azP = atan(P.x, P.z);
  float hhP = P.y / max(length(P.xz), 0.0001);
  vec2 prev = vec2((azP - uPrevPar.x * 0.015) / uHfov + 0.5, (hhP - uPrevPar.y * 0.012 - uHMin) / (uHMax - uHMin));
  float valid = step(0.0, prev.x) * step(prev.x, 1.0) * step(0.0, prev.y) * step(prev.y, 1.0);
  if (any(isnan(cur)) || any(isinf(cur))) cur = vec4(0.0);
  cur = clamp(cur, vec4(0.0), vec4(64.0, 64.0, 64.0, 1.0));
  float w = uBlend * valid;
  vec4 outC = cur;
  if (w > 0.001) {
    vec4 hist = texture(uHistory, prev);
#ifdef HIST8
    hist = histDec(hist);
#endif
    // Reject corrupted history samples (NaN/Inf) so an artifact can never persist across frames.
    if (!any(isnan(hist)) && !any(isinf(hist))) outC = mix(cur, hist, w);
  }
#ifdef HIST8
  outColor = histEnc(outC, gl_FragCoord.xy, uFrame);
#else
  outColor = outC;
#endif
}
`;

// Precomputes tileable 3D noise textures one z-slice per draw.
// uKind 0 (shape, RGBA 128^3): Perlin-Worley base in R; Worley fBm at 4, 8, 16 cells in GBA.
// uKind 1 (detail, RGB 64^3, mipmapped): Worley fBm at 2, 4, 8 cells in RGB.
const NOISE_BAKE = `#version 300 es
precision highp float;
uniform float uZ;
uniform float uKind;
uniform float uSize;
out vec4 outColor;

// pcg3d integer hash (Jarzynski & Olano, 2020).
vec3 hash33(vec3 c, float seed) {
  uint s = uint(seed);
  uvec3 v = uvec3(ivec3(c)) + uvec3(s * 7919u, s * 104729u, s * 1299709u);
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return vec3(v) * (1.0 / 4294967296.0);
}

float worley(vec3 p, float period, float seed) {
  vec3 x = p * period;
  vec3 i = floor(x);
  vec3 f = x - i;
  float d = 1.0;
  for (int k = 0; k < 27; k++) {
    vec3 o = vec3(float(k % 3), float((k / 3) % 3), float(k / 9)) - 1.0;
    vec3 r = o + hash33(mod(i + o, period), seed) - f;
    d = min(d, dot(r, r));
  }
  return sqrt(d);
}

float worleyFbm(vec3 p, float freq, float seed) {
  float f0 = clamp((1.0 - worley(p, freq, seed)) * 1.25 - 0.12, 0.0, 1.0);
  float f1 = clamp((1.0 - worley(p, freq * 2.0, seed + 1.0)) * 1.25 - 0.12, 0.0, 1.0);
  float f2 = clamp((1.0 - worley(p, freq * 4.0, seed + 2.0)) * 1.25 - 0.12, 0.0, 1.0);
  return f0 * 0.625 + f1 * 0.25 + f2 * 0.125;
}

float corner(vec3 i, vec3 o, vec3 f, float period, float seed) {
  vec3 v = hash33(mod(i + o, period), seed) * 2.0 - 1.0;
  float l = length(v);
  vec3 g = l > 1e-4 ? v / l : vec3(0.0, 1.0, 0.0);
  return dot(g, f - o);
}

float perlin(vec3 p, float period, float seed) {
  vec3 x = p * period;
  vec3 i = floor(x);
  vec3 f = x - i;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = corner(i, vec3(0.0, 0.0, 0.0), f, period, seed);
  float b = corner(i, vec3(1.0, 0.0, 0.0), f, period, seed);
  float c = corner(i, vec3(0.0, 1.0, 0.0), f, period, seed);
  float d = corner(i, vec3(1.0, 1.0, 0.0), f, period, seed);
  float e = corner(i, vec3(0.0, 0.0, 1.0), f, period, seed);
  float g = corner(i, vec3(1.0, 0.0, 1.0), f, period, seed);
  float h = corner(i, vec3(0.0, 1.0, 1.0), f, period, seed);
  float k = corner(i, vec3(1.0, 1.0, 1.0), f, period, seed);
  return mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, g, u.x), mix(h, k, u.x), u.y), u.z);
}

float perlinFbm(vec3 p, float freq, float seed) {
  float s = 0.0;
  float amp = 1.0;
  float w = 0.0;
  for (int o = 0; o < 5; o++) {
    s += amp * perlin(p, freq, seed + float(o));
    w += amp;
    amp *= 0.5;
    freq *= 2.0;
  }
  return s / w;
}

void main() {
  vec3 p = vec3(gl_FragCoord.xy / uSize, uZ);
  if (uKind < 0.5) {
    float pf = clamp(perlinFbm(p, 4.0, 1.0) * 1.15 + 0.5, 0.0, 1.0);
    float wf = worleyFbm(p, 4.0, 11.0);
    float low = (1.0 - wf) * 0.45;
    float pw = clamp((pf - low) / max(1.0 - low, 0.001), 0.0, 1.0);
    outColor = vec4(pw, worleyFbm(p, 4.0, 21.0), worleyFbm(p, 8.0, 31.0), worleyFbm(p, 16.0, 41.0));
  } else {
    outColor = vec4(worleyFbm(p, 2.0, 51.0), worleyFbm(p, 4.0, 61.0), worleyFbm(p, 8.0, 71.0), 1.0);
  }
}
`;
// ---- Cielo 60-renderer.js ----
// WebGL host for the procedural sky shader.
// Renders a full-screen triangle at a scaled internal resolution and relies on compositor
// upscaling to keep fill-rate cost low. Cinema quality switches to WebGL 2, accumulating a
// reduced-resolution volumetric cloud pass in an RGBA16F history buffer before compositing.

const QUALITY = {
  lite: { scale: 0.25, steps: 12, light: 1, fps: 15 },
  low: { scale: 0.34, steps: 16, light: 2, fps: 24 },
  medium: { scale: 0.5, steps: 26, light: 3, fps: 30 },
  high: { scale: 0.72, steps: 40, light: 4, fps: 60 },
  // cloud: cloud pass pixels per CSS pixel, whatever the screen density, up to maxCloudPx.
  cinema: { scale: 1, steps: 48, light: 5, fps: 30, dpr: 1.5, cloud: 0.75, maxCloudPx: 520000 },
  // Hverdagsro: Cinema for a weak graphics chip (a screen without a float colour buffer starts here, and Cinema steps
  // down to it before High): the same clouds, the sky drawn at one pixel per CSS pixel and the cloud pass at half,
  // with a little fewer steps. Its history is RGBA8 where floats can't be drawn (HIST8).
  cinemaLite: { scale: 1, steps: 40, light: 4, fps: 30, dpr: 1, cloud: 0.5, maxCloudPx: 260000 },
};

// Temporal blend factor for cinema cloud history (0.86 corresponds to ~7-frame exponential decay).
const CLOUD_HISTORY = 0.86;

function halton(i, base) {
  let f = 1;
  let r = 0;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

class SkyRenderer {
  // Request WebGL 2 via options.webgl2 for cinema mode. Because a canvas locks in its
  // first context type permanently, the card selects this option before construction.
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.wantGL2 = !!options.webgl2;
    this._onLostCb = options.onLost || null;
    this._onRestoredCb = options.onRestored || null;
    this.failed = false;
    this.lost = false;
    this.quality = null;
    this._onLost = (ev) => {
      ev.preventDefault();
      this.lost = true;
      this.lostAt = performance.now();
      // Hverdagsro: a canvas whose context is lost is drawn by Chromium as a "sad canvas" (a sad face in its corner):
      // hidden until the context is back
      this._show(false);
      this._onLostCb?.();
    };
    this._onRestored = () => {
      this.lost = false;
      this._show(true);
      this._setup();
      const q = this.requested;
      this.quality = null;
      if (q) this.setQuality(q);
      this._onRestoredCb?.();
    };
    canvas.addEventListener("webglcontextlost", this._onLost);
    canvas.addEventListener("webglcontextrestored", this._onRestored);
    this._setup();
  }

  _setup() {
    const opts = {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    };
    const types = this.wantGL2 ? ["webgl2", "webgl"] : ["webgl"];
    const open = (extra) => {
      for (const type of types) {
        let ctx = null;
        try {
          ctx = this.canvas.getContext(type, { ...opts, ...extra });
        } catch (e) {
          ctx = null;
        }
        if (ctx) return ctx;
      }
      return null;
    };
    // Probe for hardware acceleration first. When only a software renderer is available
    // (e.g. VMs or unaccelerated kiosks), fall back to a regular context and still-frame mode.
    let gl = open({ failIfMajorPerformanceCaveat: true });
    this.software = !gl;
    if (!gl) gl = open({});
    if (gl && !this.software) {
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      const name = String((info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || "");
      this.software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
    }
    // Hverdagsro: a canvas keeps its context; one lost for good (another sky's dispose, a GPU reset that was not
    // undone) can't draw again, and Chromium shows a sad face in its place
    if (!gl || gl.isContextLost()) {
      this.failed = true;
      this._show(false);
      return;
    }
    this._show(true);
    this.gl = gl;
    this.gl2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
    // Cinema renders its history in RGBA16F, which needs a float/half-float color buffer extension. Hverdagsro:
    // without one it keeps the history in RGBA8 (HIST8) instead of giving Cinema up.
    this.floatOK = this.gl2 && !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"));
    this.cinemaOK = this.gl2 && !this.software && !gl.isContextLost();
    this.program = null;
    this.cloud = null;
    this.shapeTex = this.detailTex = null;
    this.fbo = null;
    this.hist = null;
    this.histW = this.histH = 0;
    this.histIdx = 0;
    this._frameNo = 0;
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.texture = this._noiseTexture(gl);
  }

  _show(on) {
    const st = this.canvas.style;
    if (st && st.visibility !== (on ? "" : "hidden")) st.visibility = on ? "" : "hidden";
  }

  // Packs two z-shifted copies of deterministic 256x256 noise into R and G so the
  // fragment shader can evaluate 3D value noise in a single bilinear lookup.
  _noiseTexture(gl) {
    const size = 256;
    const rnd = mulberry32(20261215);
    const r = new Uint8Array(size * size);
    for (let i = 0; i < r.length; i++) r[i] = (rnd() * 256) | 0;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const j = ((y - 17) & 255) * size + ((x - 37) & 255);
        data[i * 4] = r[i];
        data[i * 4 + 1] = r[j];
        data[i * 4 + 2] = 0;
        data[i * 4 + 3] = 255;
      }
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return tex;
  }

  // Cinema falls back to high when the context cannot run it; `quality` holds the tier in use.
  setQuality(name) {
    if (this.failed) return;
    this.requested = name;
    if ((name === "cinema" || name === "cinemaLite") && !this.cinemaOK) name = "high";
    // a screen without a float colour buffer is a small graphics chip: its Cinema is the lighter one
    if (name === "cinema" && !this.floatOK) name = "cinemaLite";
    if (this.quality === name) return;
    this.quality = name;
    this._compile(name);
  }

  _compile(name) {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) return;
    const q = QUALITY[name] || QUALITY.medium;
    let defines = `#define STEPS ${q.steps}\n#define LSTEPS ${q.light}\n`;
    if (q.cloud) defines += "#define CLOUD_TEX\n#define SHAFT_STEPS 16\n" + (this.floatOK ? "" : "#define HIST8\n");
    const main = this._program(SKY_VERT, defines + SKY_FRAG);
    let cloud = null;
    if (main && q.cloud) {
      cloud = this._program(SKY_VERT3, `#version 300 es\n${defines}${CLOUD_HEAD}${SKY_COMMON}${CLOUD_PASS}`);
      if (!cloud || !this._bakeNoise()) {
        console.warn("Cielo: cinema quality is not available here, using high");
        gl.deleteProgram(main.prog);
        if (cloud) gl.deleteProgram(cloud.prog);
        this.cinemaOK = false;
        this.quality = "high";
        this._compile("high");
        return;
      }
    }
    if (!main) {
      this.failed = true;
      return;
    }
    if (this.program) gl.deleteProgram(this.program);
    if (this.cloud) gl.deleteProgram(this.cloud.prog);
    this.program = main.prog;
    this.u = main.u;
    this.cloud = cloud;
    this._reset = true;
    if (!cloud) this._dropHistory();
  }

  _program(vsSrc, fsSrc) {
    const gl = this.gl;
    const vs = this._shader(gl.VERTEX_SHADER, vsSrc);
    const fs = vs && this._shader(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, "aPos");
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn("Cielo: sky program did not link", gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }
    const u = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      u[info.name] = gl.getUniformLocation(prog, info.name);
    }
    return { prog, u };
  }

  _shader(type, src) {
    const gl = this.gl;
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn("Cielo: sky shader did not compile", gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  _bindQuad() {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  // Bakes tileable 3D shape (128^3 RGBA8) and detail (64^3 mipmapped RGBA8) volumes once
  // per WebGL 2 context (~9 MB VRAM total), rendering one z-slice per draw call.
  _bakeNoise() {
    if (this.shapeTex) return true;
    const gl = this.gl;
    const bake = this._program(SKY_VERT3, NOISE_BAKE);
    if (!bake) return false;
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.useProgram(bake.prog);
    this._bindQuad();
    let ok = true;
    const make = (size, kind, mips) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, tex);
      gl.texStorage3D(gl.TEXTURE_3D, mips ? Math.log2(size) + 1 : 1, gl.RGBA8, size, size, size);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, wrap, gl.REPEAT);
      gl.viewport(0, 0, size, size);
      gl.uniform1f(bake.u.uKind, kind);
      gl.uniform1f(bake.u.uSize, size);
      for (let z = 0; z < size && ok; z++) {
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, z);
        if (z === 0) ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        gl.uniform1f(bake.u.uZ, (z + 0.5) / size);
        if (ok) {
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          if ((z & 15) === 15) gl.flush();
        }
      }
      if (ok && mips) gl.generateMipmap(gl.TEXTURE_3D);
      return tex;
    };
    const shape = make(128, 0, false);
    const detail = ok ? make(64, 1, true) : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.deleteProgram(bake.prog);
    if (!ok) {
      gl.deleteTexture(shape);
      if (detail) gl.deleteTexture(detail);
      return false;
    }
    this.shapeTex = shape;
    this.detailTex = detail;
    return true;
  }

  // Allocates ping-pong RGBA16F history targets at cloud pass resolution (RGBA8 without a float colour buffer).
  _sizeClouds(w, h) {
    if (this.hist && this.histW === w && this.histH === h) return true;
    const gl = this.gl;
    this._dropHistory();
    const make = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, this.floatOK ? gl.RGBA16F : gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };
    this.hist = [make(), make()];
    this.fbo = gl.createFramebuffer();
    // Explicitly zero both ping-pong targets to prevent driver-dependent garbage.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    let ok = true;
    for (const tex of this.hist) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) ok = false;
      else gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) {
      this._dropHistory();
      return false;
    }
    this.histW = w;
    this.histH = h;
    this.histIdx = 0;
    this._reset = true;
    return true;
  }

  _dropHistory() {
    const gl = this.gl;
    if (!gl) return;
    if (this.hist) for (const t of this.hist) gl.deleteTexture(t);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    this.hist = null;
    this.fbo = null;
    this.histW = this.histH = 0;
  }

  resize(cssW, cssH) {
    if (this.failed) return;
    const q = QUALITY[this.quality] || QUALITY.medium;
    const dpr = Math.min(window.devicePixelRatio || 1, q.dpr || 2);
    const w = Math.max(1, Math.round(cssW * dpr * q.scale));
    const h = Math.max(1, Math.round(cssH * dpr * q.scale));
    this.cssW = cssW;
    this.cssH = cssH;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  _uniforms(u, s, v, w, h) {
    const gl = this.gl;
    const f1 = (name, x) => u[name] && gl.uniform1f(u[name], x);
    const f2 = (name, x, y) => u[name] && gl.uniform2f(u[name], x, y);
    const f3 = (name, a) => u[name] && gl.uniform3f(u[name], a[0], a[1], a[2]);
    f2("uRes", w, h);
    f1("uTime", v.time);
    for (const k of SKY_VEC3) f3(`u${k[0].toUpperCase()}${k.slice(1)}`, s[k]);
    for (const k of SKY_FLOAT) f1(`u${k[0].toUpperCase()}${k.slice(1)}`, s[k]);
    f1("uMoonPhase", s.moonPhase);
    f2("uWind", v.wind[0], v.wind[1]);
    f1("uSlant", s.slant);
    f1("uFlash", v.flash);
    f1("uFlashAz", v.flashAz);
    f1("uBolt", v.bolt);
    f1("uBoltSeed", v.boltSeed);
    f1("uHfov", v.hfov);
    f1("uHMin", v.hMin);
    f1("uHMax", v.hMax);
    f1("uFront", v.front);
    f2("uPar", v.par[0], v.par[1]);
    f1("uScenery", v.scenery);
  }

  // Cinema cloud pass. Static snapshots (v.snap) average eight Halton-jittered passes for
  // clean noise-free output; animation accumulates one reprojected pass per frame and
  // lowers history weight automatically while scrubbing or transitioning weather states.
  _drawClouds(s, v, w, h) {
    const gl = this.gl;
    const q = QUALITY[this.quality];
    let cw = Math.max(1, Math.round((this.cssW || w) * q.cloud));
    let ch = Math.max(1, Math.round((this.cssH || h) * q.cloud));
    // Cap offscreen cloud pixel count so large kiosk displays stay smooth at 30 FPS.
    if (q.maxCloudPx && cw * ch > q.maxCloudPx) {
      const k = Math.sqrt(q.maxCloudPx / (cw * ch));
      cw = Math.max(1, Math.round(cw * k));
      ch = Math.max(1, Math.round(ch * k));
    }
    if (!this._sizeClouds(cw, ch)) {
      console.warn("Cielo: cinema cloud framebuffer is unsupported here, using high");
      this.cinemaOK = false;
      this.quality = "high";
      this._compile("high");
      return false;
    }
    const view = `${v.hfov}|${v.hMin}|${v.hMax}`;
    if (view !== this._view) {
      this._view = view;
      this._reset = true;
    }
    const fresh = this._reset || v.snap || !this._prevWind;
    const wrap = (d) => (d > 2048 ? d - 4096 : d < -2048 ? d + 4096 : d);
    const dw = fresh ? [0, 0] : [wrap(v.wind[0] - this._prevWind[0]), wrap(v.wind[1] - this._prevWind[1])];
    const pp = fresh ? v.par : this._prevPar;
    // Detect rapid sky transitions (scrubbing or condition swaps) to suppress temporal ghosting.
    let histWeight = CLOUD_HISTORY;
    if (!fresh && this._prevSky) {
      const delta =
        Math.abs(s.cover - this._prevSky.cover) * 8 +
        Math.abs(s.dark - this._prevSky.dark) * 6 +
        Math.abs(Math.asin(clamp(s.sunDir[1], -1, 1)) - this._prevSky.sunAlt) * 23;
      if (delta > 0.02) histWeight = Math.max(0.25, CLOUD_HISTORY * Math.exp(-delta * 1.4));
    }
    const c = this.cloud;
    const u = c.u;
    gl.useProgram(c.prog);
    this._bindQuad();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, this.shapeTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_3D, this.detailTex);
    if (u.uNoise) gl.uniform1i(u.uNoise, 0);
    if (u.uShape) gl.uniform1i(u.uShape, 1);
    if (u.uDetail) gl.uniform1i(u.uDetail, 2);
    if (u.uHistory) gl.uniform1i(u.uHistory, 3);
    this._uniforms(u, s, v, cw, ch);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, cw, ch);
    const passes = v.snap ? 8 : 1;
    for (let i = 0; i < passes; i++) {
      const src = this.hist[this.histIdx];
      const dst = this.hist[1 - this.histIdx];
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dst, 0);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, src);
      this._frameNo = (this._frameNo + 1) % 4096;
      const k = (this._frameNo % 16) + 1;
      // Apply Halton sub-pixel XY jitter only on multi-pass static snapshots; live animation
      // uses ray-depth golden-ratio jitter so screen-space cloud edges never wobble.
      const jx = v.snap ? halton(k, 2) - 0.5 : 0;
      const jy = v.snap ? halton(k, 3) - 0.5 : 0;
      gl.uniform2f(u.uJitter, jx, jy);
      if (u.uFrame) gl.uniform1f(u.uFrame, this._frameNo % 64);
      gl.uniform2f(u.uWindDelta, i ? 0 : dw[0], i ? 0 : dw[1]);
      gl.uniform2f(u.uPrevPar, (i ? v.par : pp)[0], (i ? v.par : pp)[1]);
      gl.uniform1f(u.uBlend, i === 0 && fresh ? 0 : v.snap ? i / (i + 1) : histWeight);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.histIdx = 1 - this.histIdx;
    }
    this._reset = false;
    this._prevPar = [v.par[0], v.par[1]];
    this._prevWind = [v.wind[0], v.wind[1]];
    // altDeg is not interpolated per frame, so the sun altitude comes from sunDir.
    this._prevSky = { cover: s.cover, dark: s.dark, sunAlt: Math.asin(clamp(s.sunDir[1], -1, 1)) };
  }

  // Uploads smoothed sky state `s` and per-frame view/animation state `v`, then renders.
  draw(s, v) {
    const gl = this.gl;
    if (this.failed || this.lost || !gl || !this.program || gl.isContextLost()) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    if (this.cloud && this._drawClouds(s, v, w, h) === false) {
      if (this.failed || !this.program) return;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.program);
    this._bindQuad();
    const u = this.u;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    if (u.uNoise) gl.uniform1i(u.uNoise, 0);
    if (this.cloud && u.uClouds) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.hist[this.histIdx]);
      gl.uniform1i(u.uClouds, 3);
    }
    this._uniforms(u, s, v, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    this.canvas.removeEventListener("webglcontextlost", this._onLost);
    this.canvas.removeEventListener("webglcontextrestored", this._onRestored);
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      if (this.program) gl.deleteProgram(this.program);
      if (this.cloud) gl.deleteProgram(this.cloud.prog);
      if (this.texture) gl.deleteTexture(this.texture);
      if (this.shapeTex) gl.deleteTexture(this.shapeTex);
      if (this.detailTex) gl.deleteTexture(this.detailTex);
      this._dropHistory();
      if (this.buffer) gl.deleteBuffer(this.buffer);
      // Hverdagsro: only a canvas that has left the page gives its context up. One still on the page (Hjem's sky
      // under the kitchen screen, a canvas that gets a new sky) would otherwise show Chromium's sad canvas and could
      // never draw again: a canvas has one context for good.
      if (!this.canvas.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
    this.gl = null;
    this.failed = true;
  }
}
// ---- Hverdagsro: the driver ----
// The living sky behind the house at the top of Hjem: Cielo's sky model, shader and renderer above, without its
// landscape (scenery 0) and without its card. The house covers the ground; `horizon` is where the roof line meets
// the sky, as a fraction of the canvas height from the top.
//
//   HvSky.mount(canvas, { lat, lon, quality, horizon, auto, allowSoftware })
//     → { set(weather), setQuality(q), setHorizon(f), setTime(ms|null), info(), destroy() }
//   weather: { cond, cloud (0–100), windMs, bearing, tempC, precip }
//   quality: "cinema" | "high" | "medium" | "low" | "still" (one picture, no movement)
//   auto:    steps down when the screen can't keep up (cinema → high → medium → low → still)
//   stillQ:  the quality a still sky's picture is drawn in (default high; a snapshot averages eight passes)
// The view faces south (north on the southern half) and squeezes the sky's width so the sun's whole way fits
// (Cielo). On a narrow phone the moon can stand outside that; at night the squeeze also takes the moon in, so a
// moon that is up is seen.
var hvLon = 12.5, cieloViewFrame = viewFrame;
viewFrame = function (ms, lat, hfov) {
  var fr = cieloViewFrame(ms, lat, hfov);
  var m = moonPosition(ms, lat, hvLon), sun = sunPosition(ms, lat, hvLon);
  if (m.alt > 0 && sun.alt < 0.1) {
    var rel = Math.abs(wrapPi(m.az - fr.yaw));
    if (rel > 0.01) fr.kAz = Math.max(0.3, Math.min(fr.kAz, (hfov * 0.5 * 0.8) / rel));
  }
  return fr;
};
// 0.63.3: under a closed cloud deck the sun's light is diffuse. Cielo keeps the sun's direct (and in a Danish
// winter always low and warm) light on the clouds, so an overcast day turned brown. Here: the direct light grey and
// weaker, the clouds lit by the grey sky around them, no golden-hour tint.
function hvOvercast(t) {
  var k = smooth(0.7, 0.97, t.cover);
  if (k <= 0) return t;
  var L = v3lum(t.lightCol);
  t.lightCol = v3scale(v3mix(t.lightCol, [L * 0.92, L * 0.98, L * 1.08], k), 1 - 0.45 * k);
  t.sunCol = v3mix(t.sunCol, [0, 0, 0], k);
  t.ambTop = v3mix(t.ambTop, v3scale(t.zenith, 1.15), 0.3 * k);
  t.ambBot = v3mix(t.ambBot, v3scale(t.horizon, 0.75), 0.3 * k);
  t.sunset *= 1 - 0.85 * k;
  return t;
}
// cinemaLite: Cinema for a smaller graphics chip (hv-cielo QUALITY), the step between Cinema and High
var HV_STEP = { cinema: "cinemaLite", cinemaLite: "high", high: "medium", medium: "low", low: "still" };
function hvMount(canvas, opts) {
  opts = opts || {};
  var o = {
    lat: opts.lat != null ? opts.lat : 55.7,
    lon: opts.lon != null ? opts.lon : 12.5,
    horizon: opts.horizon != null ? opts.horizon : 0.55,
    quality: opts.quality || "cinema",
    auto: opts.auto !== false,
    // 0.91.8: the quality a still sky draws its one picture in (Køkkenskærmen: Cinema, as on the phone, but still)
    stillQ: opts.stillQ || null,
    time: null,
  };
  var weather = { cond: "partlycloudy" };
  var r = null, sky = null, target = null, raf = 0, lastTs = 0, targetAt = 0, visible = true, dead = false;
  var view = { w: 0, h: 0, hfov: 2, hMin: -0.4, hMax: 0.7, front: -0.1 };
  var clock = 0, wind = [0, 0], perf = { ema: 0, slowFor: 0 }, stepped = null;
  var flash = { v: 0, az: 0, bolt: 0, seed: 0, t: 9, next: 3, hasBolt: false };

  function open() {
    r = new SkyRenderer(canvas, { webgl2: true });
    if (r.failed) return;
    if (opts.allowSoftware && r.gl2) r.cinemaOK = !r.gl.isContextLost();
    r.setQuality(engineQ());
  }
  function engineQ() {
    var q = stepped || o.quality;
    return q === "still" ? (o.quality === "still" ? o.stillQ || "high" : "medium") : q;
  }
  // a computer without a graphics chip (software WebGL) gets one picture a minute, as Cielo does
  function still() {
    return (stepped || o.quality) === "still" || !!(r && r.software && !opts.allowSoftware);
  }
  function now() {
    return o.time != null ? o.time : Date.now();
  }
  function layout() {
    var w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    // 0.63.1: the sky's own horizon (elevation 0) is at `horizon`, where the house's roof meets the sky; Cielo's
    // ground line (front) just under it, so no band of its ground shows between the sky and the roof
    var below = h * (1 - o.horizon);
    var range = 1.1, pxh = range / h, hMin = -below * pxh;
    var hfov = clamp(range * (w / h), 1.1, 2.9);
    view = { w: w, h: h, hfov: hfov, hMin: hMin, hMax: hMin + range, front: hMin + Math.max(0, below - 3) * pxh };
    if (r && !r.failed) r.resize(w, h);
  }
  function retarget() {
    hvLon = o.lon;
    target = hvOvercast(buildSkyTarget({
      t: now(), lat: o.lat, lon: o.lon, hfov: view.hfov, cond: weather.cond || "partlycloudy",
      cloud: weather.cloud, precip: weather.precip, windMs: weather.windMs, bearing: weather.bearing, tempC: weather.tempC,
    }));
    targetAt = performance.now();
  }
  function lightning(dt, amount) {
    var L = flash;
    if (amount > 0.3 && !still()) {
      L.next -= dt;
      if (L.next <= 0) {
        L.t = 0;
        L.az = (Math.random() - 0.5) * view.hfov * 0.75;
        L.hasBolt = Math.random() < 0.65;
        L.seed = Math.random() * 100;
        L.next = (2.2 + Math.random() * 6) / amount;
      }
    }
    L.t += dt;
    var env = L.t < 0.05 ? 1 : L.t < 0.1 ? 0.25 : L.t < 0.17 ? 0.85 : Math.exp(-(L.t - 0.17) * 9);
    L.v = L.t > 1.2 ? 0 : env * Math.min(amount, 1);
    L.bolt = L.hasBolt && L.t < 0.28 ? env : 0;
  }
  function frame(dt, snap) {
    if (!target || !r || r.failed || r.lost) return;
    if (!snap && performance.now() - targetAt > 30000) retarget();
    var s = sky, key;
    if (!s || snap) s = sky = JSON.parse(JSON.stringify(target));
    else {
      var k = 1 - Math.exp(-dt * 5), kw = 1 - Math.exp(-dt * 2.5);
      for (key of SKY_VEC3) s[key] = v3mix(s[key], target[key], k);
      s.sunDir = v3norm(s.sunDir);
      s.moonDir = v3norm(s.moonDir);
      s.lightDir = v3norm(s.lightDir);
      for (key of SKY_FLOAT) s[key] = lerp(s[key], target[key], key === "rain" || key === "snow" || key === "hail" ? kw : k);
      s.moonPhase += wrapPi(target.moonPhase - s.moonPhase) * k;
      s.slant = lerp(s.slant, target.slant, kw);
      s.lightning = lerp(s.lightning, target.lightning, kw);
      s.windSpeed = lerp(s.windSpeed, target.windSpeed, kw);
      s.windDir = [lerp(s.windDir[0], target.windDir[0], kw), lerp(s.windDir[1], target.windDir[1], kw)];
    }
    clock = (clock + dt) % 100000;
    wind[0] = (wind[0] + s.windDir[0] * s.windSpeed * dt) % 4096;
    wind[1] = (wind[1] + s.windDir[1] * s.windSpeed * dt) % 4096;
    lightning(dt, s.lightning);
    r.draw(s, {
      time: clock, wind: wind, flash: flash.v, flashAz: flash.az, bolt: flash.bolt, boltSeed: flash.seed,
      hfov: view.hfov, hMin: view.hMin, hMax: view.hMax, front: view.front, par: [0, 0], scenery: 0, snap: snap,
    });
  }
  function running() {
    return !dead && visible && !document.hidden && r && !r.failed && !r.lost && target && !still();
  }
  function watch(elapsed, minDt) {
    if (!o.auto) return;
    perf.ema = perf.ema ? perf.ema * 0.92 + elapsed * 0.08 : elapsed;
    if (perf.ema > minDt * 1.7 && elapsed < 500) perf.slowFor += elapsed;
    else perf.slowFor = Math.max(0, perf.slowFor - elapsed * 0.5);
    if (perf.slowFor > 3000) {
      perf.ema = 0;
      perf.slowFor = 0;
      stepped = HV_STEP[stepped || o.quality] || "still";
      r.setQuality(engineQ());
      layout();
      if (still()) requestStill();
    }
  }
  function tick(ts) {
    raf = 0;
    if (!running()) return;
    raf = requestAnimationFrame(tick);
    var q = QUALITY[r.quality] || QUALITY.medium, minDt = 1000 / q.fps;
    if (!lastTs) lastTs = ts - minDt;
    var elapsed = ts - lastTs;
    if (elapsed < minDt - 2) return;
    lastTs = ts;
    watch(elapsed, minDt);
    frame(Math.min(elapsed / 1000, 0.1), false);
  }
  function start() {
    if (raf || !running()) return;
    lastTs = 0;
    raf = requestAnimationFrame(tick);
  }
  var stillTimer = 0;
  function requestStill() {
    requestAnimationFrame(function () {
      if (!dead) frame(0, true);
    });
    clearInterval(stillTimer);
    // a still sky follows the time of day: a new picture each minute
    if (still()) stillTimer = setInterval(function () {
      if (!dead && visible && !document.hidden) {
        retarget();
        frame(0, true);
      }
    }, 60000);
  }
  function onVis() {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else start();
  }
  var io = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(function (es) {
    visible = es[es.length - 1].isIntersecting;
    if (visible) start();
  }) : null;
  var ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(function () {
    layout();
    retarget();
    if (still()) frame(0, true);
  }) : null;

  open();
  layout();
  retarget();
  if (io) io.observe(canvas);
  if (ro) ro.observe(canvas);
  document.addEventListener("visibilitychange", onVis);
  requestStill();
  start();

  return {
    set: function (w) {
      weather = Object.assign({}, w || {});
      retarget();
      if (still()) frame(0, true);
      start();
    },
    setTime: function (ms) {
      o.time = ms;
      retarget();
      if (still()) frame(0, true);
    },
    setQuality: function (q) {
      o.quality = q || "cinema";
      stepped = null;
      perf = { ema: 0, slowFor: 0 };
      if (!r || r.failed) return;
      r.setQuality(engineQ());
      layout();
      requestStill();
      start();
    },
    setAuto: function (on) {
      o.auto = !!on;
      if (!on && stepped) this.setQuality(o.quality);
    },
    setHorizon: function (f) {
      o.horizon = f;
      layout();
      retarget();
    },
    info: function () {
      return {
        // a context lost for more than a few seconds (and not given back) counts as not drawing
        ok: !!(r && !r.failed && !(r.lost && performance.now() - r.lostAt > 4000)), quality: o.quality, running: stepped || o.quality,
        engine: r && r.quality, cinemaOK: !!(r && r.cinemaOK), float: !!(r && r.floatOK), lost: !!(r && r.lost), software: !!(r && r.software),
        sun: target && target.altDeg, moon: target && { vis: target.moonVis, frac: target.moonFrac },
      };
    },
    destroy: function () {
      dead = true;
      cancelAnimationFrame(raf);
      clearInterval(stillTimer);
      document.removeEventListener("visibilitychange", onVis);
      if (io) io.disconnect();
      if (ro) ro.disconnect();
      if (r) r.dispose();
      r = null;
    },
  };
}
// the moon's phase as words and the sun's times, for the weather sheet
function hvAlmanac(ms, lat, lon) {
  var ill = moonIllumination(ms), day = new Date(ms);
  day.setHours(0, 0, 0, 0);
  var ev = sunEvents(day.getTime(), day.getTime() + 86400000, lat, lon);
  return { moon: { phase: ill.phase, fraction: ill.fraction }, sun: ev };
}
// can this screen draw the sky at all
function hvGlOK() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch (e) {
    return false;
  }
}
export { hvMount as mount, hvAlmanac as almanac, hvGlOK as glOK, sunPosition, moonPosition, moonIllumination };
