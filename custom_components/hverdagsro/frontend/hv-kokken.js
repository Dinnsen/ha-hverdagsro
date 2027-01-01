/* Hverdagsro – Køkkenskærmen (0.75.0, the approved "Huset fylder 2" for a tablet in the kitchen).

   The house fills the screen (the same picture as Hjem's top: hv-husfront.js housePicture), with the clock and the
   weather over it and one row of small cards along the bottom. A tap on a card makes it big where it is; a swipe goes
   to the next card (or the next page of cards); a tap on the house makes it small again. "Åbn" opens the card's own
   popup or page: the weather (openWeather, below), Elpriser, the appliance's board, the car, the room (the room
   cards from Hjem), the meal tonight in cooking mode (from Middagsro, the screen kept on), Sikkerhed, Musik, Kalender
   and the waste. The quick menu is Hverdagsro's own + button, bottom right.

   It is a layer over the panel (not a page): the page under it is not drawn while it is shown, so an old tablet only
   draws this. Started with the app's address ?skaerm=koekken (app.html sets the panel's screen attribute; a kiosk
   browser shows it and nothing else), or from Mere › Køkkenskærm. With the screen attribute it comes back by itself
   after two minutes without a touch, and Home Assistant's own pages are never opened.

   Kept light for a slow tablet: no backdrop blur, only transforms and opacity animate, the house is one canvas painted
   when its picture changes, and everything stops while the screen is off (document hidden).

   CSS prefix kk-. */
import { esc, morph, startOfDay } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { own } from "./hv-text.js";
import { weatherKind } from "./hv-sky.js";
import { housePicture, paintInto } from "./hv-husfront.js";
import { skyDeco } from "./hv-husfront-sky.js";
import { headerSky, kitchenLive, kitchenStill, skyInfo } from "./hv-himmel.js";
import { priceSlots, hourly, levelOf, priceUnit, startCapability, cheapestWindow, nextDeadline, progInfo, planStart, DOOR_TEXT } from "./hv-cheap.js";
import { openElpriser, elprisHero } from "./hv-elpris.js";
import { evCars, carSheet, priceColor } from "./hv-energy.js";
import { roomCards } from "./hv-rumkort.js";
import { cardRooms, screenArea } from "./hv-hjemrum.js";
import { openCount, kitchenSecList } from "./hv-security.js";
import { alarmState, alarmLabel, quickFor, qaVisible, runQA, routineName } from "./hv-quick.js";
import { status as applStatus, kindName } from "./hv-appliances.js";
import { boardModel, heroHtml, openBoard } from "./hv-appboard.js";
import { quickSpeakers, quickZone, areaSpeakers, cover } from "./hv-music.js";
import { deck } from "./hv-deck.js";
import { dishArt } from "./hv-dish.js";
import { dinnerOn, mealsFor } from "./hv-lists.js";
import { kitchenCard } from "./hv-beskeder.js";
import * as Party from "./hv-party.js";
import { KINDS as AB_KINDS, applButtons, applPress, css as abCss, en as abEn } from "./hv-applbtns.js";
import { faces, fullActs, fullInputs, fullCss, paintEv, fullPaint, musicTick, openMusic, openCars, openMeals, plate, mealDays } from "./hv-kokken-fuld.js";
import { openCarsLet, openSikLet, sikLeft, openRoomsLet, openApplLet, openShopLet, applLite, lApplList, roomsBig, roomsLite, letPaint, popWide, letActs, letInputs, letCss, lf, lBars, lAppl, lDeck, lDish, lCars, lShield, lRooms, lWx, lBins } from "./hv-kokken-let.js";

const SM = 132, BIG = 440, GAP = 10, BH = 360, IDLE = 120e3;
const C = { besked: "#FF8A65", selskab: "#FF6FA8", strom: "#F5C84B", appl: "#62B6FF", musik: "#FFA15C", biler: "#4ADE80", mad: "#FF7A6B", rut: "#9C8CFF", sik: "#4ADE80", rum: "#F5C84B", kal: "#F98BC4", vejr: "#62B6FF", ur: "#FFA15C", affald: "#4ADE80" };
const K = { ctx: null, open: false, full: false, focus: null, pg: 0, el: null, timer: null, last: 0, away: false, x: null, swiped: 0, wake: null, ring: null };
const pad = (n) => String(n).padStart(2, "0");
const BAD = new Set(["unknown", "unavailable", "", undefined, null]);
const cap = (s) => String(s || "").charAt(0).toUpperCase() + String(s || "").slice(1);
const kiosk = (ctx) => ctx.panel?.hasAttribute?.("screen");

/* ------------------------------------------------------------------ the weather */
const WXT = { "clear-night": "Klart", sunny: "Sol", partlycloudy: "Delvis skyet", cloudy: "Skyet", fog: "Tåge", rainy: "Regn", pouring: "Kraftig regn", snowy: "Sne", "snowy-rainy": "Slud", windy: "Blæsende", "windy-variant": "Blæsende", lightning: "Torden", "lightning-rainy": "Torden", hail: "Hagl", exceptional: "Usædvanligt vejr" };
const icoOf = (cond, at) => {
  const k = weatherKind(cond);
  if (k === "sun" && at) {
    const h = new Date(at).getHours();
    if (h < 7 || h >= 17) return "moon";
  }
  return k;
};
function wxNow(ctx) {
  const id = ctx.data.settings.weather || ctx.entities("weather")[0];
  const st = id ? ctx.st(id) : null;
  if (!st || BAD.has(st.state)) return null;
  const a = st.attributes || {};
  const f = ctx.forecast || {};
  const now = Date.now();
  const hours = (f.hourly || []).filter((x) => +new Date(x.datetime) > now - 3600e3).slice(0, 25);
  return { id, st, a, cond: st.state, temp: a.temperature, unit: a.wind_speed_unit || "m/s", hours, days: (f.daily || []).slice(0, 7) };
}
const ms = (v, unit) => (v == null || !Number.isFinite(+v) ? null : /km/.test(unit) ? +v / 3.6 : /mph/.test(unit) ? +v * 0.447 : +v);
const wet = (x) => (x.precipitation || 0) >= 0.2 || (x.precipitation_probability ?? 0) >= 60;
/* When it rains next (or now) and when it stops again, within the hours given. */
function rainSpell(hours) {
  const i = hours.findIndex(wet);
  if (i < 0) return null;
  let j = i;
  while (j + 1 < hours.length && wet(hours[j + 1])) j++;
  const part = hours.slice(i, j + 1), top = part.reduce((a, b) => ((b.precipitation || 0) > (a.precipitation || 0) ? b : a), part[0]);
  return { from: new Date(hours[i].datetime), to: new Date(+new Date(hours[j].datetime) + 3600e3), now: i === 0, mm: part.reduce((s, x) => s + (x.precipitation || 0), 0), top: new Date(top.datetime) };
}
const deg = (v) => (v == null || !Number.isFinite(+v) ? "–" : `${Math.round(+v)}°`);
/* Day length for a date at a latitude (hours), as an almanac does it (the sun's declination). */
function dayLength(d, lat) {
  const n = Math.round((startOfDay(d) - new Date(d.getFullYear(), 0, 0)) / 864e5);
  const decl = 23.44 * Math.sin(((2 * Math.PI) / 365) * (n - 81)) * (Math.PI / 180), phi = (lat * Math.PI) / 180;
  const c = (Math.sin((-0.833 * Math.PI) / 180) - Math.sin(phi) * Math.sin(decl)) / (Math.cos(phi) * Math.cos(decl));
  return c >= 1 ? 0 : c <= -1 ? 24 : (2 * Math.acos(c) * 180) / Math.PI / 15;
}
/* What to wear, from the hours of the day ahead (07–21). */
function wear(ctx, W) {
  const t = ctx.t, out = [], day = W.hours.filter((x) => {
    const h = new Date(x.datetime).getHours();
    return h >= 7 && h <= 21;
  }).slice(0, 14);
  const L = day.length ? day : W.hours.slice(0, 12);
  const feels = Math.min(...L.map((x) => x.apparent_temperature ?? x.temperature).filter(Number.isFinite), W.a.apparent_temperature ?? W.temp ?? 99);
  const rain = L.some(wet), heavy = L.some((x) => (x.precipitation || 0) >= 1.5), snow = L.some((x) => /snow/.test(x.condition || ""));
  const uv = Math.max(0, ...L.map((x) => x.uv_index || 0), W.a.uv_index || 0);
  if (snow) out.push(["snow", t("Varmt tøj og støvler"), "#B3A6FF"]);
  else if (rain) out.push(["rain", t("Regnjakke"), "#62B6FF"]);
  if (feels <= 3) out.push(["snow", t("Hue og vanter"), "#B3A6FF"]);
  else if (feels <= 12 && !rain) out.push(["walk", t("Jakke"), "#9C8CFF"]);
  if (rain && heavy && !snow) out.push(["walk", t("Gummistøvler"), "#5CD6A6"]);
  if (uv >= 3) out.push(["sun", t("Solcreme"), "#F5C84B"]);
  if (!out.length) out.push(["sun", t("Let tøj"), "#F5C84B"]);
  return out;
}
/* Worth knowing: frost tonight, strong wind, the sun's day. */
function worth(ctx, W) {
  const t = ctx.t, out = [];
  const night = W.hours.slice(0, 24).filter((x) => {
    const h = new Date(x.datetime).getHours();
    return h >= 20 || h <= 8;
  });
  const low = Math.min(...night.map((x) => x.temperature).filter(Number.isFinite));
  if (Number.isFinite(low) && low <= 0.5) out.push(["snow", "#9AD0FF", t("Frost i nat ned til {t}", { t: deg(low) }), t("Bilruderne kan fryse til i morgen tidlig")]);
  const gust = Math.max(0, ...W.hours.slice(0, 18).map((x) => ms(x.wind_gust_speed ?? x.wind_speed, W.unit) || 0));
  if (gust >= 14) out.push(["air", "#FFA15C", t("Kraftig vind, stød op til {n} m/s", { n: Math.round(gust) }), t("Tag ting ind fra haven")]);
  const sun = ctx.hass.states["sun.sun"]?.attributes || {};
  const rise = sun.next_rising ? new Date(sun.next_rising) : null, set = sun.next_setting ? new Date(sun.next_setting) : null;
  if (rise && set) {
    const lat = +ctx.hass.config?.latitude || 56, now = new Date();
    const a = dayLength(now, lat), b = dayLength(new Date(+now + 864e5), lat), diff = Math.round((b - a) * 60);
    const len = `${Math.floor(a)} t ${Math.round((a % 1) * 60)} min`;
    const sub = diff > 0 ? t("Dagene bliver længere · +{n} min i morgen", { n: diff }) : diff < 0 ? t("Dagene bliver kortere · {n} min i morgen", { n: diff }) : t("Lige så lang i morgen");
    out.push(["sunrise", "#F5C84B", `${t("Sol")} ${ctx.fmt.time(rise)}–${ctx.fmt.time(set)} · ${len}`, sub]);
  }
  return out;
}
function chart(ctx, W) {
  const H = W.hours.slice(0, 24);
  if (H.length < 4) return "";
  const w = 704, h = 170, cw = w / H.length, temps = H.map((x) => x.temperature);
  const lo = Math.min(...temps) - 1, hi = Math.max(...temps) + 1, base = h - 40;
  const ty = (v) => 26 + (1 - (v - lo) / (hi - lo || 1)) * (h - 120);
  const pts = H.map((x, i) => [i * cw + cw / 2, ty(x.temperature)]);
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const mx = ((pts[i - 1][0] + pts[i][0]) / 2).toFixed(1);
    d += ` C${mx},${pts[i - 1][1].toFixed(1)} ${mx},${pts[i][1].toFixed(1)} ${pts[i][0].toFixed(1)},${pts[i][1].toFixed(1)}`;
  }
  // dark hours: from the sun's setting to its rising, within the 24 hours
  const sun = ctx.hass.states["sun.sun"]?.attributes || {}, t0 = +new Date(H[0].datetime);
  const xs = (at) => ((+at - t0) / 3600e3) * cw;
  let night = "";
  if (sun.next_setting && sun.next_rising) {
    const set = new Date(sun.next_setting), rise = new Date(sun.next_rising);
    const a = rise < set ? 0 : xs(set), b = rise < set ? xs(rise) : Math.min(w, xs(rise));
    if (rise < set && b > 0) night += `<rect x="0" y="0" width="${Math.min(w, b).toFixed(0)}" height="${h - 34}" rx="14" class="kkw-night"/>`;
    const s2 = rise < set ? xs(set) : a, e2 = rise < set ? xs(new Date(+rise + 864e5)) : b;
    if (s2 < w) night += `<rect x="${Math.max(0, s2).toFixed(0)}" y="0" width="${(Math.min(w, rise < set ? e2 : e2 > s2 ? e2 : w) - Math.max(0, s2)).toFixed(0)}" height="${h - 34}" rx="14" class="kkw-night"/>`;
  }
  const bars = H.map((x, i) => {
    const mm = x.precipitation || 0, p = x.precipitation_probability;
    if (mm < 0.05 && !(p >= 40)) return "";
    const bh = Math.min(70, mm * 30 + 6);
    return `<rect x="${(i * cw + 4).toFixed(1)}" y="${(base - bh).toFixed(1)}" width="${(cw - 8).toFixed(1)}" height="${bh.toFixed(1)}" rx="5" fill="#62B6FF" opacity="${(0.35 + (p ?? 70) / 160).toFixed(2)}"/>`;
  }).join("");
  const labels = H.map((x, i) => (i % 3 ? "" : `<text x="${pts[i][0].toFixed(0)}" y="${(pts[i][1] - 14).toFixed(0)}" class="kkw-t">${deg(x.temperature)}</text><text x="${pts[i][0].toFixed(0)}" y="${base + 22}" class="kkw-h">${i === 0 ? esc(ctx.t("Nu")) : pad(new Date(x.datetime).getHours())}</text>`)).join("");
  const icons = H.map((x, i) => (i % 3 ? "" : `<span class="kkw-ic" style="left:${(18 + i * cw + cw / 2 - 13).toFixed(0)}px">${svg(icoOf(x.condition, x.datetime))}</span>`)).join("");
  const wind = H.map((x, i) => {
    if (i % 3) return "";
    const v = ms(x.wind_speed, W.unit);
    return `<span class="kkw-wd" style="left:${(18 + i * cw + cw / 2 - 20).toFixed(0)}px"><svg width="16" height="16" viewBox="0 0 16 16" style="transform:rotate(${((x.wind_bearing ?? 0) + 180) % 360}deg)"><path d="M8 2 L13 13 L8 10 L3 13 Z"/></svg><b class="num">${v == null ? "–" : Math.round(v)}</b></span>`;
  }).join("");
  return `<svg class="kkw-svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs><linearGradient id="kkwg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F5B21E" stop-opacity=".45"/><stop offset="1" stop-color="#F5B21E" stop-opacity="0"/></linearGradient></defs>${night}${bars}
    <path d="${d} L${pts[pts.length - 1][0].toFixed(1)},${base} L${pts[0][0].toFixed(1)},${base} Z" fill="url(#kkwg)" opacity=".5"/><path d="${d}" fill="none" stroke="#F5B21E" stroke-width="4" stroke-linecap="round"/>
    <line x1="${pts[0][0].toFixed(0)}" y1="8" x2="${pts[0][0].toFixed(0)}" y2="${base}" stroke="#fff" stroke-width="2" stroke-dasharray="3 5"/><circle cx="${pts[0][0].toFixed(0)}" cy="${pts[0][1].toFixed(0)}" r="7" fill="#fff" stroke="#F5B21E" stroke-width="3"/>${labels}</svg>${icons}${wind}`;
}
/* 0.82.0: the weather at the top of Let's screen: the popup's 24 hours in small (icons, the temperature as a line,
   rain as bars, the dark hours and the wind), a little bigger than the row of hours it replaces. */
function miniChart(ctx, W) {
  const H = W.hours.slice(0, 24);
  if (H.length < 4) return "";
  const w = 456, h = 74, cw = w / H.length, temps = H.map((x) => x.temperature);
  const lo = Math.min(...temps) - 0.5, hi = Math.max(...temps) + 0.5, base = h - 20;
  const ty = (v) => 20 + (1 - (v - lo) / (hi - lo || 1)) * (base - 30);
  const pts = H.map((x, i) => [i * cw + cw / 2, ty(x.temperature)]);
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const mx = ((pts[i - 1][0] + pts[i][0]) / 2).toFixed(1);
    d += ` C${mx},${pts[i - 1][1].toFixed(1)} ${mx},${pts[i][1].toFixed(1)} ${pts[i][0].toFixed(1)},${pts[i][1].toFixed(1)}`;
  }
  const sun = ctx.hass.states["sun.sun"]?.attributes || {}, t0 = +new Date(H[0].datetime);
  const xs = (at) => Math.max(0, Math.min(w, ((+at - t0) / 3600e3) * cw));
  let night = "";
  if (sun.next_setting && sun.next_rising) {
    const set = new Date(sun.next_setting), rise = new Date(sun.next_rising);
    const span = (a, b) => (b > a ? `<rect x="${a.toFixed(0)}" y="0" width="${(b - a).toFixed(0)}" height="${base}" rx="8" fill="rgba(120,110,200,.14)"/>` : "");
    night = rise < set ? span(0, xs(rise)) + span(xs(set), xs(new Date(+rise + 864e5))) : span(xs(set), xs(rise));
  }
  const bars = H.map((x, i) => {
    const mm = x.precipitation || 0, p = x.precipitation_probability;
    if (mm < 0.05 && !(p >= 40)) return "";
    const bh = Math.min(30, mm * 14 + 4);
    return `<rect x="${(i * cw + 2).toFixed(1)}" y="${(base - bh).toFixed(1)}" width="${(cw - 4).toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="#62B6FF" opacity="${(0.45 + (p ?? 70) / 200).toFixed(2)}"/>`;
  }).join("");
  const lab = H.map((x, i) => (i % 3 ? "" : `<text x="${pts[i][0].toFixed(0)}" y="${(pts[i][1] - 8).toFixed(0)}" class="kkm-t">${deg(x.temperature)}</text><text x="${pts[i][0].toFixed(0)}" y="${h - 4}" class="kkm-h">${i === 0 ? esc(ctx.t("Nu")) : pad(new Date(x.datetime).getHours())}</text>`)).join("");
  const top = H.map((x, i) => (i % 3 ? "" : `<span style="left:${(i * cw + cw / 2 - 11).toFixed(0)}px">${svg(icoOf(x.condition, x.datetime))}</span>`)).join("");
  const wind = H.map((x, i) => {
    if (i % 3) return "";
    const v = ms(x.wind_speed, W.unit);
    return `<span style="left:${(i * cw + cw / 2 - 18).toFixed(0)}px"><svg width="11" height="11" viewBox="0 0 16 16" style="transform:rotate(${((x.wind_bearing ?? 0) + 180) % 360}deg)"><path d="M8 2 L13 13 L8 10 L3 13 Z"/></svg><b class="num">${v == null ? "–" : Math.round(v)}</b></span>`;
  }).join("");
  return `<span class="kkm"><span class="kkm-ic">${top}</span><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${night}${bars}<path d="${d}" fill="none" stroke="#F5B21E" stroke-width="3" stroke-linecap="round"/><circle cx="${pts[0][0].toFixed(0)}" cy="${pts[0][1].toFixed(0)}" r="4.5" fill="#fff" stroke="#F5B21E" stroke-width="2.5"/>${lab}</svg><span class="kkm-wd">${wind}</span></span>`;
}
function rainWords(ctx, W) {
  const t = ctx.t, r = rainSpell(W.hours.slice(0, 24));
  if (!r) return { head: t("Tørt det næste døgn"), sub: "", r };
  const mm = ctx.fmt.num(r.mm, r.mm < 10 ? 1 : 0);
  const tom = startOfDay(r.to) > startOfDay(new Date());
  const head = r.now ? t("Regn nu, til ca. kl. {to}", { to: pad(r.to.getHours()) }) : t("Regn fra kl. {from} til ca. {to}", { from: pad(r.from.getHours()), to: pad(r.to.getHours()) });
  return { head, sub: `${t("Mest kl. {h}", { h: pad(r.top.getHours()) })} · ${mm} mm ${t("i alt")}${tom ? "" : ` · ${t("tørt bagefter")}`}`, r };
}
function weatherHtml(ctx) {
  const t = ctx.t, W = wxNow(ctx);
  if (!W) return `<div class="kkw-empty">${esc(t("Vejret er ikke sat op."))}</div>`;
  const a = W.a, feels = a.apparent_temperature, wind = ms(a.wind_speed, W.unit), gust = ms(a.wind_gust_speed, W.unit);
  const rw = rainWords(ctx, W);
  const hrs = rw.r && !rw.r.now ? Math.max(1, Math.round((rw.r.from - Date.now()) / 3600e3)) : 0;
  const now = `<div class="kkw-now ${esc(weatherKind(W.cond))}"><div class="kkw-anim" aria-hidden="true">${svg(icoOf(W.cond, new Date()))}${weatherKind(W.cond) === "rain" ? "<i></i><i></i><i></i><i></i>" : ""}</div>
    <div class="kkw-big"><b class="num">${deg(W.temp)}</b><span>${esc(t(WXT[W.cond] || "Vejret"))}</span><small>${esc([feels != null ? t("Føles som {t}", { t: deg(feels) }) : "", wind != null ? `${Math.round(wind)} m/s` : ""].filter(Boolean).join(" · "))}</small></div>
    <div class="kkw-rain">${svg("drop")}<div><b>${esc(rw.head)}</b>${rw.sub ? `<small>${esc(rw.sub)}</small>` : ""}</div></div>
    ${hrs ? `<div class="kkw-k">${esc(t("Tørt nu · {n} timer til regn", { n: hrs }))}</div>` : ""}</div>`;
  const chips = wear(ctx, W).map(([i, n, c]) => `<span class="kkw-chip" style="--c:${c}">${svg(i)}${esc(n)}</span>`).join("");
  const facts = worth(ctx, W).map(([i, c, h, s]) => `<div class="kkw-fact">${svg(i)}<span><b>${esc(h)}</b><small>${esc(s)}</small></span></div>`).join("");
  const dew = a.dew_point;
  const tiles = [
    ["wave", t("Vind"), wind != null ? `${Math.round(wind)} m/s` : "–", [gust != null ? t("Stød {n}", { n: Math.round(gust) }) : "", a.wind_bearing != null ? t("fra {d}", { d: bearing(ctx, a.wind_bearing) }) : ""].filter(Boolean).join(" · ")],
    ["drop", t("Fugt"), a.humidity != null ? `${Math.round(a.humidity)} %` : "–", dew != null ? t("Dugpunkt {t}", { t: deg(dew) }) : ""],
    ["sun", "UV", a.uv_index != null ? ctx.fmt.num(a.uv_index, 0) : "–", (a.uv_index ?? 0) >= 6 ? t("Høj – brug solcreme") : (a.uv_index ?? 0) >= 3 ? t("Moderat") : t("Lav")],
  ].map(([i, n, v, s]) => `<div class="kkw-tile">${svg(i)}<div><small>${esc(n)}</small><b class="num">${esc(v)}</b><em>${esc(s)}</em></div></div>`).join("");
  const days = W.days;
  let week = "";
  if (days.length) {
    const lo = Math.min(...days.map((d) => d.templow ?? d.temperature)), hi = Math.max(...days.map((d) => d.temperature)), span = hi - lo || 1, t0 = +startOfDay(new Date());
    week = days.map((d) => {
      const mn = d.templow ?? d.temperature, mx = d.temperature, dd = +startOfDay(new Date(d.datetime));
      const nm = dd === t0 ? t("I dag") : cap(ctx.fmt.day(d.datetime)), mm = d.precipitation || 0, k = weatherKind(d.condition);
      return `<div class="kkw-d"><span>${esc(nm)}</span><i class="kkw-di ${k}">${svg(k)}</i><em class="num${(d.precipitation_probability ?? (mm >= 2 ? 80 : 0)) >= 50 ? " wet" : ""}">${mm >= 0.1 ? `${ctx.fmt.num(mm, 1)} mm` : ""}</em><small class="num">${deg(mn)}</small><span class="kkw-bar"><i style="left:${(((mn - lo) / span) * 100).toFixed(0)}%;right:${(100 - ((mx - lo) / span) * 100).toFixed(0)}%"></i></span><b class="num">${deg(mx)}</b></div>`;
    }).join("");
  }
  return `<div class="kkw">
    <div class="kkw-l">${now}
      <div class="kkw-sec">${esc(t("Det skal I have på"))}</div><div class="kkw-chips">${chips}</div>
      ${facts ? `<div class="kkw-sec">${esc(t("Værd at vide"))}</div>${facts}` : ""}</div>
    <div class="kkw-r">
      <div class="kkw-24"><div class="kkw-sec">${esc(t("De næste 24 timer"))}</div><div class="kkw-leg"><span><i class="t"></i>${esc(t("Temperatur"))}</span><span><i class="r"></i>${esc(t("Regn"))}</span><span><i class="n"></i>${esc(t("Mørkt"))}</span></div>
        <div class="kkw-chart">${chart(ctx, W) || `<p class="kkw-wait">${esc(t("Vejrudsigten er ikke hentet endnu."))}</p>`}</div></div>
      <div class="kkw-row2"><div class="kkw-tiles">${tiles}</div>${week ? `<div class="kkw-week"><div class="kkw-sec">${esc(t("Ugen"))}</div>${week}</div>` : ""}</div>
    </div></div>`;
}
const DIRS = ["N", "NØ", "Ø", "SØ", "S", "SV", "V", "NV"], DIRS_EN = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const bearing = (ctx, b) => (ctx.lang() === "da" ? DIRS : DIRS_EN)[Math.round((((+b % 360) + 360) % 360) / 45) % 8];

/* The weather as a popup: here on the kitchen screen, and on a wide screen when the weather is tapped (panel). */
export const openWeather = own("kokken", (ctx) => {
  const t = ctx.t, W = wxNow(ctx);
  const upd = W?.st?.last_updated ? ctx.fmt.time(W.st.last_updated) : "";
  const s = ctx.sheet(`<div class="kk-sh"><div class="kk-shh"><span class="kk-shi" style="--c:#62B6FF">${svg("cloudy")}</span><div><h2>${esc(t("Vejret"))}</h2><small>${esc([W ? ctx.name(W.id) : "", upd ? t("opdateret {t}", { t: upd }) : ""].filter(Boolean).join(" · "))}</small></div><button class="kk-shx" data-close>${svg("x")}${esc(t("Luk"))}</button></div><div class="kk-shb" id="kkw-body">${weatherHtml(ctx)}</div></div>`, { wide: true, cls: "kk-sheet" });
  const tick = setInterval(() => {
    if (!s.el.isConnected) return clearInterval(tick);
    const b = s.el.querySelector("#kkw-body");
    if (b) morph(b, own("kokken", weatherHtml)(ctx));
  }, 60e3);
  return s;
});

/* ------------------------------------------------------------------ the cards */
const head = (k, icon, label) => `<span class="kk-eb">${svg(icon)}${esc(label)}</span>`;

function cStrom(ctx) {
  const t = ctx.t;
  if (!ctx.data.settings.price) return null;
  let slots = [];
  try {
    slots = priceSlots(ctx);
  } catch (e) {
    return null;
  }
  if (!slots.length) return null;
  const now = new Date(), H = hourly(slots, now, 24).filter((x) => x.p != null);
  if (!H.length) return null;
  const { cur } = priceUnit(ctx), p = H[0].p, list = H.map((x) => x.p), lv = levelOf(p, list);
  const min = H.reduce((a, b) => (b.p < a.p ? b : a)), max = H.reduce((a, b) => (b.p > a.p ? b : a));
  const lo = Math.min(...list), hi = Math.max(...list), span = hi - lo || 1;
  const barsS = H.slice(0, 18).map((x) => `<i style="height:${(8 + ((x.p - lo) / span) * 40).toFixed(0)}px;background:${priceColor(x.p)}"></i>`).join("");
  const barsB = H.map((x, i) => `<i class="${i === 0 ? "now" : ""}${x === min ? " min" : ""}" style="height:${(10 + ((x.p - lo) / span) * 110).toFixed(0)}px;background:${priceColor(x.p)}"></i>`).join("");
  const labs = H.filter((x, i) => i % 3 === 0).map((x) => `<span>${pad(x.at.getHours())}</span>`).join("");
  const word = { cheap: t("Billig"), mid: t("Mellem"), dear: t("Dyr") }[lv];
  // 0.79.0 (Let): the cheapest run of hours around the cheapest hour
  const cheap = () => {
    const i = H.indexOf(min), tol = min.p + span * 0.15;
    let a = i, b = i;
    while (a > 0 && H[a - 1].p <= tol) a--;
    while (b < H.length - 1 && H[b + 1].p <= tol) b++;
    return t("Billigst {from}–{to}", { from: pad(H[a].at.getHours()), to: pad((H[b].at.getHours() + 1) % 24) });
  };
  return {
    k: "strom", label: t("Strøm"), icon: "bolt",
    let: K.full ? null : () => lf(lBars(H.slice(0, 12).map((x) => [x.p - Math.min(0, lo), priceColor(x.p)])), `${ctx.fmt.num(p, 2)}<small>${esc(cur)}</small>`, cheap()),
    // 0.81.0 (Let): the big card is the top of the Elpriser popup (price now, the 30 hours, tonight and tomorrow)
    letBig: K.full ? null : () => `<div class="kl-sb">${elprisHero(ctx, now)}</div>`,
    small: `<div class="kk-pbars">${barsS}</div><b class="kk-v num">${ctx.fmt.num(p, 2)}<small> ${esc(cur)}</small></b>`,
    big: `<div class="kk-bh"><b class="kk-huge num">${ctx.fmt.num(p, 2)}</b><span class="kk-u">${esc(priceUnit(ctx).unit)}</span><span class="kk-tag lv-${lv}">${esc(word)}</span></div>
      <div class="kk-bs"><b class="ok">${esc(t("Billigst {from}", { from: ctx.fmt.time(min.at) }))}</b> · ${ctx.fmt.num(min.p, 2)} ${esc(cur)} · ${esc(t("dyrest {from}", { from: ctx.fmt.time(max.at) }))}</div>
      <div class="kk-pb">${barsB}</div><div class="kk-pl">${labs}</div>`,
    open: (c) => openElpriser(c),
  };
}

function pickAppliance(ctx) {
  // 0.82.0 (Let): only the appliances in the screen's room, the kitchen, the utility room and the living room
  const near = K.full ? null : applLite(ctx)?.nearIds;
  const list = (ctx.data.appliances || []).filter((a) => a?.entity && ["washer", "dryer", "dish", "oven", "airfryer", "coffee", "vacuum", "mower", "hob"].includes(a.kind) && (!near || !near.size || near.has(a.id)));
  if (!list.length) return null;
  const rank = (a) => ACTIVE[applStatus(ctx, a).key] ?? restRank(a);
  return { a: [...list].sort((x, y) => rank(x) - rank(y))[0], list };
}
/* 0.88.0: the busy ones first; when nothing is busy, the dishwasher */
const ACTIVE = { run: 0, error: 0, paused: 1, scheduled: 2, done: 3 };
const restRank = (a) => (a.kind === "dish" ? 4 : 5);
/* The dishwasher's own buttons on the big card: Eco now, Eco at the cheapest time, Quick 45° now (Home Connect). */
function dishProgs(ctx, a) {
  const cap = startCapability(ctx, a);
  if (cap.mode !== "hc") return null;
  const find = (re) => cap.programs.find((p) => re.test(p.key))?.key || null;
  const eco = find(/eco/i);
  const quick = find(/quick_?45|quick.*45|hurtig.*45|kurz.*45/i) || find(/quick|kurz|express|speed|short|hurtig/i);
  return eco || quick ? { cap, eco, quick } : null;
}
function dishCheap(ctx, a, prog) {
  let slots = [];
  try {
    slots = priceSlots(ctx);
  } catch (e) {
    slots = [];
  }
  if (slots.length < 2) return null;
  const w = cheapestWindow(slots, progInfo(a, prog || "", ctx).min, { until: nextDeadline(new Date(), ctx) });
  return w.fits ? +w.start : null;
}
function dishButtons(ctx, a) {
  const t = ctx.t, D = dishProgs(ctx, a);
  if (!D) return "";
  const c = D.eco ? dishCheap(ctx, a, D.eco) : null;
  const b = (v, icon, label, sub, pri = false) => `<button class="kk-db${pri ? " pri" : ""}" data-act="kk-dish" data-v="${v}" data-id="${esc(a.id)}">${svg(icon)}<b>${esc(label)}</b><small>${esc(sub)}</small></button>`;
  return `<div class="kk-dbtns">${D.eco ? b("now", "play", t("Start nu"), t("Eco"), true) : ""}${D.eco && c ? b("cheap", "bolt", t("Start billigst"), c - Date.now() > 15 * 60e3 ? t("Eco kl. {t}", { t: ctx.fmt.time(c) }) : t("Eco nu")) : ""}${D.quick ? b("quick", "clock", t("Quick"), t("Hurtig 45° nu")) : ""}</div>`;
}
/* 0.90.1: what the living sky does on this screen, once, to Home Assistant's log (no names, only the sky's own
   numbers: quality, engine, whether the screen draws it in hardware) */
function skyReport(ctx, how) {
  if (K.skyReported === how) return;
  K.skyReported = how;
  let info = {};
  try {
    info = skyInfo();
  } catch (e) {
    info = { error: String(e?.message || e) };
  }
  const gl = (() => {
    try {
      const c = document.createElement("canvas"), g = c.getContext("webgl2") || c.getContext("webgl");
      const d = g && g.getExtension("WEBGL_debug_renderer_info");
      return g ? String((d && g.getParameter(d.UNMASKED_RENDERER_WEBGL)) || g.getParameter(g.RENDERER) || "") : "none";
    } catch (e) {
      return "error";
    }
  })();
  ctx.ws("client_log", { data: "sky " + JSON.stringify({ how, gl, size: [innerWidth, innerHeight, devicePixelRatio], ...info }).slice(0, 1500) }).catch(() => {});
}

/* 0.90.2: a picture that cannot be fetched shows the browser's broken-picture icon (seen in the corner of a kitchen
   tablet). On the kitchen screen it is hidden at once, and the screen tells the log once which one it was: the
   picture's path without its query (no tokens), its place and its parent's class, and what lies in the top corner. */
const PIC = { on: false, seen: [], sent: false };
const picPath = (src) => String(src || "").replace(/[?#].*$/, "").replace(/^https?:\/\/[^/]+/, "").slice(-120);
function picHide(img) {
  // 0.90.3: an SVG <image> too (a room drawing's TV picture)
  const svgImg = img?.tagName?.toLowerCase() === "image" && img.namespaceURI === "http://www.w3.org/2000/svg";
  if (!img || (img.tagName !== "IMG" && !svgImg) || img.dataset?.kkBroken) return;
  img.dataset.kkBroken = "1";
  if (svgImg) img.setAttribute("visibility", "hidden");
  else img.style.display = "none";
  if (PIC.seen.length < 8) {
    const b = img.getBoundingClientRect();
    PIC.seen.push({ src: picPath(img.currentSrc || img.getAttribute("src") || img.getAttribute("href")), at: [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)], in: String(img.parentElement?.className || img.parentElement?.tagName || "").slice(0, 60) });
  }
}
function picScan(ctx) {
  const roots = [document, ctx.root];
  for (const r of roots) for (const img of r.querySelectorAll?.("img") || []) if (img.complete && img.getAttribute("src") && !img.naturalWidth) picHide(img);
}
function picWatch(ctx) {
  if (PIC.on) return;
  PIC.on = true;
  // a picture's error does not bubble: listen while it falls through the tree (capture)
  const onErr = (e) => picHide(e.target);
  ctx.root.addEventListener("error", onErr, true);
  document.addEventListener("error", onErr, true);
  picScan(ctx);
  setTimeout(() => {
    picScan(ctx);
    if (PIC.sent) return;
    PIC.sent = true;
    const cls = (e) => `${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}.${String(e.className?.baseVal ?? e.className ?? "").split(/\s+/).filter(Boolean).slice(0, 2).join(".")}`;
    // 0.90.3: what lies in the top corner, also inside shadow roots, and every picture-like element whose box covers it
    let corner = [], boxes = [];
    try {
      const seen = new Set();
      const deep = (r) => {
        for (const e of r.elementsFromPoint?.(12, 12) || []) {
          if (seen.has(e)) continue;
          seen.add(e);
          corner.push(cls(e));
          if (e.shadowRoot) deep(e.shadowRoot);
        }
      };
      deep(document);
      const walk = (r) => {
        for (const e of r.querySelectorAll("img,image,svg,canvas,video,audio,iframe,object,embed,input,picture")) {
          const b = e.getBoundingClientRect();
          if (b.left <= 24 && b.top <= 24 && b.right >= 4 && b.bottom >= 4 && b.width < 300) boxes.push(`${cls(e)} ${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}x${Math.round(b.height)}`);
        }
        for (const e of r.querySelectorAll("*")) if (e.shadowRoot) walk(e.shadowRoot);
      };
      walk(document);
    } catch (e) {
      corner.push("error");
    }
    const data = "pic " + JSON.stringify({ broken: PIC.seen, corner: corner.slice(0, 14), boxes: boxes.slice(0, 10), ua: navigator.userAgent.replace(/\s*\(.*?\)/g, "").slice(0, 120) });
    ctx.ws("client_log", { data: data.slice(0, 2000) }).catch(() => {});
  }, 20000);
}

/* 0.89.2: the coffee machine's big card: off → Tænd; on → Latte, Kaffe, Sluk (Home Connect) */
function coffeeKit(ctx, a) {
  const cap = startCapability(ctx, a);
  if (cap.mode !== "hc" || !cap.ents.power) return null;
  const find = (re) => cap.programs.find((p) => re.test(p.key))?.key || null;
  return { cap, latte: find(/caffe_latte$/) || find(/latte/), coffee: find(/beverage_coffee$/) || find(/americano$/) };
}
function coffeeButtons(ctx, a) {
  const t = ctx.t, C = coffeeKit(ctx, a);
  if (!C) return "";
  const b = (v, icon, label, sub, pri = false) => `<button class="kk-db${pri ? " pri" : ""}" data-act="kk-coffee" data-v="${v}" data-id="${esc(a.id)}">${svg(icon)}<b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</button>`;
  if (C.cap.power !== true) return `<div class="kk-dbtns">${b("on", "power", t("Tænd"), t("Kaffemaskinen"), true)}</div>`;
  return `<div class="kk-dbtns">${C.latte ? b("latte", "coffee", t("Latte"), "", true) : ""}${C.coffee ? b("coffee", "coffee", t("Kaffe"), "") : ""}${b("off", "power", t("Sluk"), "")}</div>`;
}
const SHORT = { washer: "Vask", dryer: "Tørring", dish: "Opvask", oven: "Ovn", hob: "Kogeplade", airfryer: "Airfryer", coffee: "Kaffe", vacuum: "Støvsuger", mower: "Græsslåning" };
function cAppl(ctx) {
  const t = ctx.t, P = pickAppliance(ctx);
  if (!P) return null;
  const a = P.a, s = applStatus(ctx, a);
  let m = null, hero = "";
  try {
    m = boardModel(ctx, a);
    hero = heroHtml(ctx, a, m, { card: true });
  } catch (e) {
    hero = "";
  }
  const name = a.name || kindName(a.kind);
  // 0.85.0 (Let): the big card shows the one picked below (the active ones first, in the kitchen's order); tap a small
  // one to show it big. Fuld keeps its own (the small ones open the board).
  let big = a, bigHero = hero, order = P.list;
  if (!K.full) {
    const act = (applLite(ctx)?.active || []).map((r) => r.a.id);
    const rk = (x) => (act.includes(x.id) ? act.indexOf(x.id) : 100 + (ACTIVE[applStatus(ctx, x).key] ?? restRank(x)));
    order = [...P.list].sort((x, y) => rk(x) - rk(y));
    big = order.find((x) => x.id === K.applPick) || order[0];
    if (big !== a) {
      try {
        bigHero = heroHtml(ctx, big, boardModel(ctx, big), { card: true });
      } catch (e) {
        bigHero = "";
      }
    }
  }
  const bs = big === a ? s : applStatus(ctx, big);
  const others = order.filter((x) => x !== big).slice(0, 3).map((x) => {
    const st = applStatus(ctx, x), on = ["run", "paused", "scheduled", "done", "error"].includes(st.key);
    return `<button class="kk-mini${on ? ` on k-${esc(st.key)}` : ""}" data-act="${K.full ? "kk-board" : "kk-apick"}" data-id="${esc(x.id)}" aria-label="${esc(t(K.full ? "Åbn {what}" : "Vis {what} stort", { what: x.name || kindName(x.kind) }))}">${svg(x.kind)}<span><b>${esc(x.name || kindName(x.kind))}</b><small>${esc(st.txt)}</small></span></button>`;
  }).join("");
  // 0.79.0 (Let): the machine's own picture, and what it does in a word or a time
  const letFace = () => {
    // 0.81.0: the active ones in the kitchen's order (the screen's room, kitchen, utility room, living room)
    const AL = applLite(ctx)?.active || [];
    if (AL.length > 1) {
      const run = AL.filter((r) => r.w.tone === "run").length, first = AL[0];
      return lf(lApplList(ctx, AL), run ? `${run}<small> ${esc(t("kører"))}</small>` : esc(first.w.sub), `${first.a.name || kindName(first.a.kind)} · ${first.w.sub}`, AL.some((r) => r.w.tone === "alert"));
    }
    let val = esc(s.txt), sub = name, hot = false;
    if (m?.running && m.left != null) {
      val = m.left >= 60 ? `${Math.floor(m.left / 60)}.${pad(m.left % 60)}<small>${esc(t("t"))}</small>` : `${m.left}<small>${esc(t("min"))}</small>`;
      sub = m.finish ? t("Færdig {t}", { t: ctx.fmt.time(m.finish) }) : name;
    } else if (s.key === "done") {
      val = esc(t("Færdig"));
      sub = t("Kan tømmes");
      hot = true;
    } else if (s.key === "scheduled" && m?.planStart) {
      val = esc(ctx.fmt.time(m.planStart));
      sub = t("Starter da");
    }
    return lf(hero ? lAppl(hero, { washer: 128, dryer: 140, dish: 100, oven: 132, coffee: 120 }[a.kind], a.kind === "coffee") : `<div class="kl-shield">${svg(a.kind)}</div>`, val, sub, hot);
  };
  return {
    k: "appl", label: t(!K.full && (applLite(ctx)?.active.length || 0) > 1 ? "Apparater" : SHORT[(K.focus === "appl" ? big : a).kind] || "Apparater"), icon: (K.focus === "appl" ? big : a).kind,
    let: K.full ? null : letFace,
    small: `<span class="kk-sart">${svg(a.kind)}</span><b class="kk-v t">${esc(s.txt.length > 11 ? s.txt.split(" ").slice(-1)[0] : s.txt)}</b>`,
    big: `<div class="kk-appl">${bigHero || `<div class="kk-applf">${svg(big.kind)}<b>${esc(bs.txt)}</b></div>`}</div>${big.kind === "dish" && !(bs.key in ACTIVE) ? dishButtons(ctx, big) : big.kind === "coffee" ? coffeeButtons(ctx, big) : AB_KINDS.has(big.kind) ? applButtons(ctx, big, bs) : ""}${others ? `<div class="kk-minis">${others}</div>` : ""}`,
    open: (c) => (K.full ? openBoard(c, a.id) : openApplLet(c, big.id)),
  };
}

function cMusik(ctx) {
  const t = ctx.t;
  if (!ctx.on("music")) return null;
  let list = [], zone = null, here = [];
  try {
    // 0.78.0: the speakers in the screen's own room (its area); else the speaker Musik would pick, never a TV
    here = areaSpeakers(ctx, screenArea(ctx));
    list = here.length ? here : quickSpeakers(ctx);
    zone = here.length ? null : quickZone(ctx);
  } catch (e) {
    return null;
  }
  if (!list.length) return null;
  const z = here.length ? here.find((x) => x.state === "playing") || here.find((x) => !x.off) || here[0] : list.find((x) => x.state === "playing") || list.find((x) => x.id === zone) || list[0];
  if (z.off) {
    return {
      k: "musik", label: t("Musik"), icon: "music",
      let: K.full ? null : () => lf(lDeck(deck(ctx, z.id, null)).replace('class="kl-deck"', 'class="kl-deck off"'), esc(z.name), t("Svarer ikke")),
      small: `<span class="kk-disc">${svg("speaker")}</span><b class="kk-v t">${esc(t("Svarer ikke"))}</b>`,
      big: `<div class="kk-mu"><span class="kk-cover">${svg("speaker")}</span><div class="kk-mut"><b>${esc(z.name)}</b><small>${esc(t("Højttaleren svarer ikke lige nu"))}</small></div></div>`,
      open: (c) => (K.full ? leave(c, "musik") : openMusic(c, z.id)),
    };
  }
  const s = ctx.st(z.id), a = s?.attributes || {}, play = s?.state === "playing";
  // 0.86.0: party mode – the DJ desk instead of the record player (hv-party.js)
  if (Party.partyMode(ctx))
    return {
      k: "musik", label: t("Musik"), icon: "music",
      let: K.full ? null : () => lf(Party.deskHtml(ctx, z.id, "mini"), esc(a.media_title || (play ? t("Spiller") : t("Stille"))), `${z.name} · ${t("Party mode")}`),
      small: `${Party.deskHtml(ctx, z.id, "mini")}<b class="kk-v t">${esc(a.media_title || (play ? t("Spiller") : t("Stille")))}</b>`,
      big: () => Party.deskHtml(ctx, z.id, "card"),
      open: (c) => (K.full ? leave(c, "musik") : openMusic(c, z.id)),
    };
  const pic = a.entity_picture ? `<img src="${esc(a.entity_picture)}" alt="" loading="lazy">` : svg("music");
  const vol = a.volume_level != null ? Math.round(a.volume_level * 100) : null;
  // 0.79.0 (Let): Musik's own record player, standing still
  const letFace = () => {
    const url = a.entity_picture ? (ctx.hass.hassUrl ? ctx.hass.hassUrl(a.entity_picture) : a.entity_picture) : "";
    const active = play || s?.state === "paused";
    const pic = active ? () => (url ? `<img class="cover" src="${esc(url)}" alt="">` : cover(`${a.media_title || ""}|${a.media_artist || ""}|${a.media_album_name || ""}`, Number(a.media_duration) ? "" : a.media_channel || "")) : null;
    const how = play ? t("spiller") : s?.state === "paused" ? t("på pause") : t("stille");
    return lf(lDeck(deck(ctx, z.id, pic)), esc(a.media_title || z.name), `${z.name} · ${how}`);
  };
  return {
    k: "musik", label: t("Musik"), icon: "music",
    let: K.full ? null : letFace,
    small: `<span class="kk-disc${play ? " spin" : ""}">${pic}</span><b class="kk-v t">${esc(a.media_title || (play ? t("Spiller") : t("Stille")))}</b>`,
    big: `<div class="kk-mu"><span class="kk-cover${play ? " spin" : ""}">${pic}</span><div class="kk-mut"><b>${esc(a.media_title || t("Intet spiller"))}</b><small>${esc([a.media_artist, z.name].filter(Boolean).join(" · "))}</small>
      <div class="kk-mub"><button data-act="kk-media" data-id="${esc(z.id)}" data-s="media_previous_track" aria-label="${esc(t("Forrige"))}">${svg("prev")}</button><button class="pp" data-act="kk-media" data-id="${esc(z.id)}" data-s="media_play_pause" aria-label="${esc(play ? t("Pause") : t("Afspil"))}">${svg(play ? "pause" : "play")}</button><button data-act="kk-media" data-id="${esc(z.id)}" data-s="media_next_track" aria-label="${esc(t("Næste"))}">${svg("next")}</button></div>
      ${vol != null ? `<label class="kk-vol">${svg("speaker")}<input type="range" min="0" max="100" value="${vol}" data-in="kk-vol" data-id="${esc(z.id)}" aria-label="${esc(t("Lydstyrke"))}"><b class="num">${vol}</b></label>` : ""}</div></div>`,
    // 0.80.0 (Let): Musik's popup with its three tabs (Afspiller, Højttalere, Udforsk), standing still
    open: (c) => (K.full ? leave(c, "musik") : openMusic(c, z.id)),
  };
}

/* 0.86.0: Selskab – the party's step now (hv-party.js); only on the day of a party. Its popup is a wide Let popup. */
function cSelskab(ctx) {
  Party.setPopup(popWide);
  return Party.kitchenCard(ctx); // prototype 5: its own small card (hv-party-kk.js), in Let and Fuld
}

function cBiler(ctx) {
  const t = ctx.t;
  let cars = [];
  try {
    cars = evCars(ctx);
  } catch (e) {
    return null;
  }
  if (!cars.length) return null;
  const word = (c) => (c.charging ? t("Lader") : c.connected ? t("Tilsluttet") : c.home === false ? t("Ude") : t("Hjemme"));
  const ring = (c, r = 30) => {
    const p = Math.max(0, Math.min(100, c.soc ?? 0)), L = 2 * Math.PI * r;
    return `<svg width="${r * 2 + 10}" height="${r * 2 + 10}" viewBox="0 0 ${r * 2 + 10} ${r * 2 + 10}" class="kk-ring"><circle cx="${r + 5}" cy="${r + 5}" r="${r}" stroke-width="7" class="tr"/><circle cx="${r + 5}" cy="${r + 5}" r="${r}" stroke-width="7" stroke="${c.color || "#4ADE80"}" stroke-dasharray="${((p / 100) * L).toFixed(1)} ${L.toFixed(1)}" transform="rotate(-90 ${r + 5} ${r + 5})" stroke-linecap="round"/><text x="${r + 5}" y="${r + 10}" text-anchor="middle">${c.soc == null ? "–" : c.soc}</text></svg>`;
  };
  const first = cars.find((c) => c.charging) || cars[0];
  // 0.79.0 (Let): each car with its name and battery; under them only what matters
  const letFace = () => {
    // 0.80.1: with more cars, the words are about all of them (not the first car's "Hjemme")
    if (cars.length === 1) {
      const sub = first.target ? t("{name} · mål {n} %", { name: first.name, n: first.target }) : first.name;
      return lf(lCars(cars), esc(first.charging ? t("Lader nu") : word(first)), sub, !!first.charging);
    }
    const ch = cars.filter((c) => c.charging), home = cars.filter((c) => c.home !== false).length;
    const val = ch.length ? t("Lader nu") : home === cars.length ? t("Hjemme") : home ? t("{n} af {m} hjemme", { n: home, m: cars.length }) : t("Alle ude");
    const sub = ch.length ? ch.map((c) => c.name).join(" · ") : t("{n} biler · ingen lader", { n: cars.length });
    return lf(lCars(cars.slice(0, 2)), esc(val), sub, !!ch.length);
  };
  // 0.80.0 (Let): the big card in EV Planner's way: tonight in a line, a tile per car (battery, goal, ready), the next
  // day's prices with the charging window under them, and Smart / Lad nu
  const letBig = () => {
    const now = Date.now(), hm = (d) => ctx.fmt.time(new Date(d));
    const planOf = (c) => (c.plan?.start && new Date(c.plan.end || c.plan.start) > now ? c.plan : null);
    const lead = cars.find((c) => c.charging) || cars.find(planOf);
    const pl = lead && planOf(lead);
    const head = lead ? (lead.charging ? t("{name} lader nu", { name: lead.name }) : t("{name} lader {from}–{to}", { name: lead.name, from: hm(pl.start), to: pl.end ? hm(pl.end) : "" })) : t("Ingen bil skal lade i nat");
    const rest = cars.filter((c) => c !== lead && !planOf(c) && !c.charging).map((c) => t("{name} skal ikke lade", { name: c.name }));
    const sub = [...rest, pl?.cost != null ? t("{n} kr. i alt", { n: ctx.fmt.num(pl.cost, 0) }) : ""].filter(Boolean).join(" · ");
    const tiles = cars.slice(0, 2).map((c) => {
      const p = Math.max(0, Math.min(100, c.soc ?? 0)), tg = c.target != null ? Math.max(0, Math.min(100, Math.round(c.target))) : null;
      const line = [c.deadline ? t("klar {t}", { t: hm(c.deadline) }) : c.charging ? t("lader nu") : c.connected ? t("tilsluttet") : c.home === false ? t("ude") : t("hjemme"), tg != null ? t("mål {n} %", { n: tg }) : ""].filter(Boolean).join(" · ");
      return `<button class="kl-bc" style="--c:${esc(c.color || "#4ADE80")}" data-act="kk-car" data-id="${esc(c.key)}"><span class="kl-bcn">${svg(c.charging ? "bolt" : "car")}<b>${esc(c.name)}</b><i class="kl-bcgo">›</i></span><b class="kl-bcp num">${c.soc ?? "–"} %</b><span class="kl-bcb"><i style="width:${p}%"></i>${tg != null ? `<u style="left:${tg}%"></u>` : ""}</span><small>${esc(line)}</small></button>`;
    }).join("");
    let H = [];
    try {
      H = hourly(priceSlots(ctx), new Date(), 24).filter((x) => x.p != null);
    } catch (e) {
      H = [];
    }
    let pr = "";
    if (H.length) {
      const { cur } = priceUnit(ctx), top = Math.max(...H.map((x) => x.p), 0.01), lo = Math.min(0, ...H.map((x) => x.p));
      const bars = H.map((x, i) => `<i style="height:${Math.max(4, ((x.p - lo) / (top - lo)) * 34).toFixed(0)}px;background:${priceColor(x.p)}"${i === 0 ? ' class="now"' : ""}></i>`).join("");
      const t0 = H[0].at.getTime(), span = 24 * 36e5;
      const win = pl ? (() => {
        const a = Math.max(0, (new Date(pl.start) - t0) / span), b = Math.min(1, (new Date(pl.end || pl.start) - t0) / span);
        return b > a ? `<i style="left:${(a * 100).toFixed(1)}%;width:${((b - a) * 100).toFixed(1)}%;background:${esc(lead.color || "#4ADE80")}"></i>` : "";
      })() : "";
      const min = H.reduce((a, b) => (b.p < a.p ? b : a));
      pr = `<div class="kl-bpr"><div><span>${esc(t("Det næste døgn"))}</span><span>${esc(t("billigst kl. {h}", { h: pad(min.at.getHours()) }))} · ${ctx.fmt.num(min.p, 2)} ${esc(cur)}</span></div><div class="kl-bbars">${bars}</div><div class="kl-bwin">${win}</div></div>`;
    }
    // 0.81.0: no Smart / Lad nu here; a tap on a car opens its own popup (EV Planner's car sheet, without the 3D car)
    return `<div class="kl-bb"><div class="kl-bbh"><b>${esc(head)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div><div class="kl-bcs">${tiles}</div>${pr}</div>`;
  };
  return {
    k: "biler", label: t("Biler"), icon: "car",
    let: K.full ? null : letFace,
    letBig: K.full ? null : letBig,
    small: `<span class="kk-cars">${cars.slice(0, 2).map((c) => `<i style="--c:${c.color || "#4ADE80"}" class="${c.charging ? "ch" : ""}">${svg("car")}</i>`).join("")}</span><b class="kk-v num">${first.soc ?? "–"}<small> %</small></b>`,
    big: `<div class="kk-carl">${cars.slice(0, 3).map((c) => `<button class="kk-car" data-act="${K.full ? "kk-car" : "kl-cars"}" data-id="${esc(c.key)}">${ring(c)}<span><b>${esc(c.name)}</b><small>${esc(word(c))}${c.target ? ` · ${esc(t("mål {n} %", { n: c.target }))}` : ""}</small></span>${svg("chev")}</button>`).join("")}</div>`,
    // 0.80.0 (Let): EV Planner's popup (I aften and Bilernes uge), standing still
    open: (c) => (K.full ? carSheet(c, first.key) : openCars(c)),
  };
}

/* Middagsro's meal plan with the recipe (steps and ingredients), when Middagsro is there. */
function mrDay(ctx) {
  const st = ctx.load("kk:mr", () => ctx.hass.callWS({ type: "middagsro/state" }).catch(() => null), 10 * 60e3);
  const today = ctx.fmt.iso(new Date());
  const day = st?.latest_plan?.days?.find((d) => d.date === today) || null;
  if (!day) return null;
  let src = day;
  if (day.uses_leftovers_from && !(day.ingredients || []).length) {
    const orig = st.latest_plan.days.find((d) => d.date === day.uses_leftovers_from);
    if (orig) src = { ...day, orig };
  }
  return src;
}
function cMad(ctx) {
  const t = ctx.t;
  if (!ctx.on("meals") || !ctx.data.settings.meals_calendar) return null;
  let dn = null;
  try {
    dn = dinnerOn(mealsFor(ctx), new Date());
  } catch (e) {
    dn = null;
  }
  const md = mrDay(ctx);
  const title = String(md?.dish || dn?.title || "").replace(/^\W+\s*/u, "").trim();
  if (!title) return null;
  const min = md?.total_minutes || +(String(dn?.desc || "").match(/(\d+)\s*min/i)?.[1] || 0) || null;
  const rest = md?.type === "rester" || /rester/i.test(dn?.desc || "");
  const steps = (md?.steps || []).length;
  // 0.80.0 (Let): the big card in Middagsro's way: the dish on its plate, its tags, tomorrow, the week as small plates
  const letBig = () => {
    let days = [];
    try {
      days = mealDays(ctx, HELP);
    } catch (e) {
      days = [];
    }
    const tm = days[1];
    const wk = days.slice(1, 6).map((x) => `<div class="kl-mwd"><span>${x.title ? plate(x.title, 38) : "<i></i>"}</span><small>${esc(ctx.fmt.day(x.d).slice(0, 3).toUpperCase())}</small><b>${esc(x.title || "–")}</b></div>`).join("");
    const shop = (ctx.data.settings.todo || []).find((e) => ctx.hass.states[e] && (ctx.hass.entities?.[e]?.platform === "middagsro" || /middagsro/i.test(e)));
    const n = shop ? Number(ctx.hass.states[shop].state) || 0 : 0;
    return `<div class="kl-mb"><span class="kl-mbp">${plate(title, 156)}</span><div class="kl-mbi"><b class="kl-mbt">${esc(title)}</b>
      <div class="kl-mbtags">${min ? `<span>${svg("clock")}${esc(t("{n} min", { n: min }))}</span>` : ""}${rest ? `<span class="r">${esc(t("Rester"))}</span>` : ""}${md?.servings ? `<span>${svg("users")}${esc(String(md.servings))}</span>` : ""}</div>
      ${tm?.title ? `<div class="kl-mbtm"><span>${plate(tm.title, 40)}</span><div><small>${esc(t("I morgen"))}</small><b>${esc(tm.title)}</b></div></div>` : ""}</div>
      <div class="kl-mbw">${wk}</div>
      <div class="kl-mbb">${steps ? `<button class="w" data-act="kk-cook">${svg("flame")}${esc(t("Lav opskriften"))}</button>` : `<button class="w" data-act="kk-open-mad">${svg("food")}${esc(t("Madplanen"))}</button>`}${shop ? `<button data-act="kf-shop">${svg("cart")}${esc(n ? t("Indkøb · {n}", { n }) : t("Indkøb"))}</button>` : ""}</div></div>`;
  };
  return {
    k: "mad", label: t("I aften"), icon: "food",
    letBig: K.full ? null : letBig,
    // 0.79.0 (Let): the dish drawn on its plate, as in Middagsro
    let: K.full ? null : () => lf(lDish(dishArt(title, "kl-dsvg")), esc(title), [min ? t("{n} min", { n: min }) : t("Aftensmad"), rest ? t("rester") : ""].filter(Boolean).join(" · ")),
    small: `<span class="kk-plate"><i></i></span><b class="kk-v t">${esc(title)}</b>`,
    big: `<div class="kk-mad"><span class="kk-plate big"><i></i></span><div><small class="kk-k">${esc(t("I aften"))} · ${esc(cap(ctx.fmt.day(new Date())))}</small><b class="kk-dish">${esc(title)}</b>
      <div class="kk-tags">${min ? `<span>${svg("clock")}${esc(t("{n} min", { n: min }))}</span>` : ""}${rest ? `<span>${esc(t("Rester"))}</span>` : ""}${md?.servings ? `<span>${esc(t("{n} pers.", { n: md.servings }))}</span>` : ""}</div>
      ${steps ? `<button class="kk-go" data-act="kk-cook">${svg("play")}${esc(t("Lav opskriften"))}</button>` : ""}</div></div>`,
    // 0.80.0 (Let): Madplan's popup with more (the note, the shopping list, the budget), standing still
    open: K.full ? (steps ? (c) => cook(c) : (c) => leave(c, "madplan")) : (c) => openMeals(c, HELP, true),
  };
}

function nextRoutine(ctx) {
  const hour = new Date().getHours() + new Date().getMinutes() / 60;
  const all = ctx.me ? quickFor(ctx, ctx.me) : ctx.data.quick || [];
  const now = all.filter((q) => qaVisible(ctx, q, hour));
  if (now.length) return { q: now[0], at: null };
  const later = all.filter((q) => q.cond?.kind === "time" || q.cond?.from != null).map((q) => ({ q, from: +q.cond.from })).filter((x) => Number.isFinite(x.from) && x.from > hour).sort((a, b) => a.from - b.from)[0];
  return later ? { q: later.q, at: later.from } : all[0] ? { q: all[0], at: null } : null;
}
function cRut(ctx) {
  const t = ctx.t;
  if (!ctx.on("quick")) return null;
  const n = nextRoutine(ctx);
  if (!n) return null;
  const q = n.q, when = n.at != null ? `${pad(Math.floor(n.at))}.${pad(Math.round((n.at % 1) * 60))}` : t("Nu");
  return {
    k: "rut", label: t("Næste"), icon: q.icon || "homeout",
    small: `<span class="kk-rsm" style="--c:${esc(q.color || "#9C8CFF")}">${svg(q.icon || "homeout")}</span><b class="kk-v t">${esc(routineName(q.label))}</b>`,
    big: `<div class="kk-rut"><span class="kk-rbig" style="--c:${esc(q.color || "#9C8CFF")}">${svg(q.icon || "homeout")}</span><div><small class="kk-k">${esc(n.at != null ? t("Kl. {t}", { t: when }) : t("Nu"))}</small><b class="kk-dish">${esc(routineName(q.label))}</b>
      <button class="kk-go" data-act="kk-run" data-id="${esc(q.id)}">${svg("play")}${esc(t("Kør nu"))}</button></div></div>`,
    open: null,
  };
}

function cSik(ctx) {
  const t = ctx.t;
  if (!ctx.on("security")) return null;
  let open = 0;
  try {
    open = openCount(ctx);
  } catch (e) {
    open = 0;
  }
  const al = alarmState(ctx);
  const [label, col] = al ? alarmLabel(ctx, al) : [t("Ingen alarm"), "#8C86A6"];
  const armed = al && al.state !== "disarmed";
  // 0.79.0 (Let): a shield (or the open door, with how many); orange when something is open
  const letFace = () => {
    let what = "";
    try {
      what = open ? kitchenSecList(ctx).rows.find((r) => r.bad)?.name || "" : "";
    } catch (e) {
      what = "";
    }
    return lf(lShield(open ? "door" : armed ? "lock" : "shield", open), esc(open ? t("{n} åben", { n: open }) : t("Alt lukket")), open ? what : label, !!open);
  };
  return {
    k: "sik", label: t("Sikkerhed"), icon: "shield",
    lc: open ? "#FFA15C" : null,
    let: K.full ? null : letFace,
    // 0.81.0 (Let): the big card is the popup's left side: the ring, the words, the chips, the alarm and the cameras
    letBig: K.full ? null : () => `<div class="kl-sbg">${sikLeft(ctx, { log: false, cam: true })}</div>`,
    small: `<span class="kk-shield${open ? " warn" : ""}">${svg(armed ? "lock" : open ? "door" : "shield")}</span><b class="kk-v t">${esc(open ? t("{n} åben", { n: open }) : t("Alt lukket"))}</b>`,
    big: `<div class="kk-sik"><span class="kk-shield big${open ? " warn" : ""}" style="--c:${esc(col)}">${svg(armed ? "lock" : "shield")}</span><div><small class="kk-k" style="color:${esc(col)}">${esc(label)}</small>
      <b class="kk-dish">${esc(open ? (open === 1 ? t("1 ting står åben") : t("{n} ting står åbne", { n: open })) : t("Alt er lukket"))}</b>
      ${al ? `<button class="kk-go${armed ? "" : " soft"}" data-act="kk-alarm">${svg(armed ? "unlock" : "lock")}${esc(armed ? t("Frakobl") : t("Tilkobl"))}</button>` : ""}</div></div>`,
    open: (c) => (K.full ? leave(c, "sikkerhed") : openSikLet(c)),
  };
}

function cRum(ctx) {
  const t = ctx.t;
  if (!ctx.on("house")) return null;
  let m = null;
  try {
    m = K.full ? cardRooms(ctx) : roomsLite(ctx);
  } catch (e) {
    m = null;
  }
  if (!m?.list?.length) return null;
  const lit = m.list.filter((c) => c.x?.lit).length;
  return {
    k: "rum", label: t("Rum"), icon: "room",
    // 0.79.0 (Let): a tile per room, yellow when its light is on
    let: K.full ? null : () => lf(lRooms(m.list.slice(0, 9).map((c) => !!c.x?.lit)), `${lit}<small>${esc(t("af {n}", { n: m.list.length }))}</small>`, t("rum med lys tændt")),
    small: `<span class="kk-rooms">${m.list.slice(0, 9).map((c) => `<i class="${c.x?.lit ? "on" : ""}"></i>`).join("")}</span><b class="kk-v num">${lit}<small> ${esc(t("tændt"))}</small></b>`,
    // 0.78.0: Let draws the rooms as plain rows with a switch (no isometric rooms)
    big: K.full ? `<div class="kk-rk">${roomCards(ctx)}</div>` : () => roomsBig(ctx),
    // 0.77.0: the room shown on the card, in its popup with its layers (Lys, Lyd, Tryghed, Luft, Apparater)
    open: (c) => {
      if (!K.full) return openRoomsLet(c);
      const id = c.root.querySelector('.kk-c[data-kk="rum"] .rk-slide.cur')?.dataset.id || m.list.find((x) => x.here)?.id || m.list[0].id;
      roomSheet(c, id);
    },
  };
}

function cKal(ctx) {
  const t = ctx.t;
  if (!ctx.on("calendar")) return null;
  const cals = [...new Set([...(ctx.data.settings.calendars || []), ...ctx.members().map((m) => m.calendar)].filter(Boolean))];
  if (!cals.length) return null;
  const s = startOfDay(new Date()), ev = ctx.events(cals, s, new Date(+s + 2 * 864e5)) || [];
  const now = Date.now();
  const list = ev.filter((e) => +e.end > now || (e.allDay && +startOfDay(e.start) === +s)).sort((a, b) => a.start - b.start).slice(0, 5);
  const color = (e) => ctx.members().find((m) => m.calendar === e.calendar)?.color || "#F98BC4";
  const first = list.find((e) => !e.allDay) || list[0];
  return {
    k: "kal", label: t("Kalender"), icon: "cal",
    small: `<span class="kk-kbars">${list.slice(0, 3).map((e) => `<i style="background:${esc(color(e))}"></i>`).join("") || "<i></i>"}</span><b class="kk-v ${first && !first.allDay ? "num" : "t"}">${first ? esc(first.allDay ? t("I dag") : ctx.fmt.time(first.start)) : esc(t("Fri"))}</b>`,
    big: `<div class="kk-kal">${list.length ? list.map((e) => `<div class="kk-ev" style="--c:${esc(color(e))}"><small class="num">${esc(e.allDay ? (+startOfDay(e.start) === +s ? t("Hele dagen") : t("I morgen")) : `${+startOfDay(e.start) === +s ? "" : `${t("I morgen")} `}${ctx.fmt.time(e.start)}`)}</small><b>${esc(e.title)}</b></div>`).join("") : `<p class="kk-none">${esc(t("Intet i kalenderen i dag"))}</p>`}</div>`,
    open: (c) => leave(c, "kalender"),
  };
}

function cVejr(ctx) {
  const t = ctx.t, W = wxNow(ctx);
  if (!W) return null;
  const rw = rainWords(ctx, W), H = W.hours.slice(0, 16);
  const rain = H.map((x) => x.precipitation || 0), hi = Math.max(1, ...rain);
  const bars = H.map((x, i) => `<i style="height:${Math.max(4, (rain[i] / hi) * 44).toFixed(0)}px" class="${rain[i] >= 0.1 ? "w" : ""}"></i>`).join("");
  const r = rw.r;
  const small = r ? `<b class="kk-v num">${pad(r.from.getHours())}<small>–${pad(r.to.getHours())}</small></b>` : `<b class="kk-v num">${deg(W.temp)}</b>`;
  // 0.79.0 (Let): the temperature, and the rain the next 14 hours
  const letFace = () => {
    const R = rain.slice(0, 14), top = Math.max(0.5, ...R);
    const sub = r ? `${pad(r.from.getHours())}–${pad(r.to.getHours())} · ${ctx.fmt.num(r.mm, r.mm < 10 ? 1 : 0)} mm` : t("Tørt det næste døgn");
    return lf(lWx(icoOf(W.cond, new Date()), deg(W.temp), R.map((v) => (v >= 0.1 ? (v / top) * 28 : 0))), esc(r ? t("Regn") : t(WXT[W.cond] || "Vejret")), sub, !!r);
  };
  return {
    k: "vejr", label: t("Vejr"), icon: r ? "rain" : weatherKind(W.cond),
    let: K.full ? null : letFace,
    small: `<span class="kk-rbars">${bars}</span>${small}`,
    big: `<div class="kk-wxb"><b class="kk-dish">${esc(rw.head)}</b>${rw.sub ? `<small class="kk-sub">${svg("drop")}${esc(rw.sub)}</small>` : ""}
      <div class="kk-wxbars">${H.map((x, i) => `<i style="height:${Math.max(4, (rain[i] / hi) * 90).toFixed(0)}px" class="${rain[i] >= 0.1 ? "w" : ""}"></i>`).join("")}</div>
      <div class="kk-pl">${H.filter((x, i) => i % 4 === 0).map((x) => `<span>${pad(new Date(x.datetime).getHours())}</span>`).join("")}</div>
      <div class="kk-chips">${wear(ctx, W).slice(0, 3).map(([i, n, c]) => `<span style="--c:${c}">${svg(i)}${esc(n)}</span>`).join("")}</div></div>`,
    open: (c) => openWeather(c),
  };
}

/* ------------------------------------------------------------------ the kitchen timer */
const TKEY = "hverdagsro-kk-timer";
const timers = () => {
  try {
    return JSON.parse(localStorage.getItem(TKEY) || "[]").filter((x) => x && x.end);
  } catch (e) {
    return [];
  }
};
const saveTimers = (l) => {
  try {
    localStorage.setItem(TKEY, JSON.stringify(l.slice(0, 4)));
  } catch (e) {
    /* private mode */
  }
};
const mmss = (s) => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
function cUr(ctx) {
  const t = ctx.t, L = timers(), now = Date.now();
  // 0.76.0: a timer can be paused (Fuld): its time left is kept in paused
  const run = L.filter((x) => x.paused != null || x.end > now).sort((a, b) => (a.paused ?? a.end - now) - (b.paused ?? b.end - now)), done = L.filter((x) => x.paused == null && x.end <= now);
  const first = run[0];
  const leftOf = (x) => (x.paused != null ? x.paused : Math.max(0, x.end - now)) / 1000;
  const ring = (x, r) => {
    const left = leftOf(x), p = Math.min(1, left / Math.max(1, x.len)), Lc = 2 * Math.PI * r;
    return `<svg width="${r * 2 + 12}" height="${r * 2 + 12}" class="kk-ring" aria-hidden="true"><circle cx="${r + 6}" cy="${r + 6}" r="${r}" stroke-width="8" class="tr"/><circle cx="${r + 6}" cy="${r + 6}" r="${r}" stroke-width="8" stroke="#FFA15C" stroke-dasharray="${(p * Lc).toFixed(1)} ${Lc.toFixed(1)}" transform="rotate(-90 ${r + 6} ${r + 6})" stroke-linecap="round"/></svg>`;
  };
  return {
    k: "ur", label: t("Køkkenur"), icon: "timer",
    small: done.length ? `<span class="kk-ding">${svg("bell")}</span><b class="kk-v t">${esc(t("Færdig!"))}</b>` : first ? `<span class="kk-urs">${ring(first, 22)}</span><b class="kk-v num"${first.paused == null ? ` data-kk-left="${first.end}"` : ""}>${mmss(leftOf(first))}</b>` : `<span class="kk-urs">${svg("timer")}</span><b class="kk-v t">${esc(t("Timer"))}</b>`,
    big: `<div class="kk-ur">${done.map((x) => `<button class="kk-urd" data-act="kk-tstop" data-id="${esc(x.id)}">${svg("bell")}<b>${esc(x.name || t("Timeren er færdig"))}</b><span>${esc(t("Stop"))}</span></button>`).join("")}
      ${run.map((x) => `<div class="kk-urr">${ring(x, 30)}<div><b class="num"${x.paused == null ? ` data-kk-left="${x.end}"` : ""}>${mmss(leftOf(x))}</b><small>${esc(x.name || t("Timer"))}</small></div><button data-act="kk-tadd" data-id="${esc(x.id)}">+1 min</button><button data-act="kk-tstop" data-id="${esc(x.id)}" aria-label="${esc(t("Stop"))}">${svg("x")}</button></div>`).join("")}
      <div class="kk-urq">${[3, 5, 10, 15, 20, 30].map((m) => `<button data-act="kk-tnew" data-m="${m}">${m} min</button>`).join("")}</div></div>`,
    open: null,
  };
}
function addTimer(min, name = "") {
  const l = timers();
  l.push({ id: Math.random().toString(36).slice(2, 8), end: Date.now() + min * 60e3, len: min * 60, name });
  saveTimers(l);
}
let BEEP = null;
function ding() {
  try {
    BEEP ||= new (window.AudioContext || window.webkitAudioContext)();
    const g = BEEP.createGain();
    g.connect(BEEP.destination);
    for (let i = 0; i < 3; i++) {
      const o = BEEP.createOscillator(), t0 = BEEP.currentTime + i * 0.35;
      o.frequency.value = 880;
      o.connect(g);
      g.gain.setValueAtTime(0.25, t0);
      o.start(t0);
      o.stop(t0 + 0.2);
    }
  } catch (e) {
    /* no sound */
  }
  try {
    window.fully?.turnScreenOn?.();
  } catch (e) {
    /* not Fully Kiosk */
  }
}

function cAffald(ctx) {
  const t = ctx.t;
  let L = [];
  try {
    L = ctx.waste?.() || [];
  } catch (e) {
    L = [];
  }
  if (!L.length) return null;
  const first = L[0], when = (w) => (w.days === 0 ? t("i dag") : w.days === 1 ? t("i morgen") : w.days < 7 ? ctx.fmt.day(w.date) : ctx.fmt.date(w.date, { day: "numeric", month: "short" }));
  const bin = (c, size) => `<svg width="${size}" height="${size * 1.2}" viewBox="0 0 20 24" aria-hidden="true"><rect x="2" y="2" width="16" height="4" rx="1.5" fill="${esc(c || "#4ADE80")}"/><path d="M3.5 7h13l-1.3 15H4.8z" fill="${esc(c || "#4ADE80")}" opacity=".85"/></svg>`;
  return {
    k: "affald", label: t("Affald"), icon: "trash",
    let: K.full ? null : () => lf(lBins(L.slice(0, 2).map((w, i) => `<i>${bin(w.color, i ? 34 : 46)}</i>`).join("")), esc(first.name), cap(when(first))),
    small: `<span class="kk-bins">${L.slice(0, 4).map((w, i) => `<i class="${i === 0 ? "f" : ""}">${bin(w.color, 18)}</i>`).join("")}</span><b class="kk-v t">${esc(first.name)}</b>`,
    big: `<div class="kk-bin">${L.slice(0, 4).map((w, i) => `<div class="${i === 0 && w.days <= 1 ? "soon" : ""}">${bin(w.color, 52)}<b>${esc(w.name)}</b><small>${esc(cap(when(w)))}</small></div>`).join("")}</div>`,
    open: (c) => c.wasteSheet?.(),
  };
}

/* 0.93.0: the house's open messages (Beskedcentralen), first when there are any. */
function cBesked(ctx) {
  return kitchenCard(ctx, K.full ? null : lf, lShield);
}
const MAKERS = [cBesked, cSelskab, cStrom, cAppl, cMusik, cBiler, cMad, cRut, cSik, cRum, cKal, cVejr, cUr, cAffald];
/* 0.78.0: Let (a slow tablet) shows fewer cards: no Næste, Kalender or Køkkenur. */
const LET_OFF = new Set([cRut, cKal, cUr]);
function cards(ctx) {
  const out = [];
  for (const f of MAKERS) {
    if (!K.full && LET_OFF.has(f)) continue;
    try {
      const c = own("kokken", f)(ctx);
      if (c) out.push(K.full ? own("kokken", faces)(ctx, c, HELP) : c);
    } catch (e) {
      console.error("Hverdagsro:", e);
    }
  }
  return out;
}
/* 0.76.0: the screen's own helpers, for the Fuld look (hv-kokken-fuld.js). */
const HELP = { wxNow, rainWords, wear, deg, icoOf, WXT, timers, saveTimers, addTimer, mmss, mrDay, nextRoutine };
/* Fuld: the approved design 1:1 (glass, the real art on the cards), chosen with the app's ?udgave=fuld (app.html
   keeps it on the device and sets the panel's udgave attribute). Let is the default. */
const LOOK_KEY = "hverdagsro-kk-udgave";
function isFull(ctx) {
  const a = ctx.panel?.getAttribute?.("udgave");
  if (a) return a === "fuld";
  try {
    return localStorage.getItem(LOOK_KEY) === "fuld";
  } catch (e) {
    return false;
  }
}

/* ------------------------------------------------------------------ the screen */
function rowWidth() {
  // 0.78.0: Let has no + button, so the row has the whole width
  return Math.max(320, innerWidth - (innerWidth > 700 && K.full ? 130 : 48));
}
/* 0.78.0: in Let the small cards fit the row (no scrolling): they get a little smaller when there are many. */
/* 0.79.0: Let's small cards are 144 × 176 (smaller when they don't fit, with the same shape). */
const LSM = 144, LSMH = 196; // 0.82.0: 20 px taller, so nothing stands on top of anything
function smSize(n) {
  if (K.full) return SM;
  if (n < 2) return LSM;
  return Math.max(96, Math.min(LSM, Math.floor((rowWidth() - 10 - (n - 1) * GAP) / n)));
}
function trackLeft(n, fo) {
  const SM = K.sm || 132;
  const VW = rowWidth(), all = n * SM + (n - 1) * GAP;
  if (fo < 0) return all <= VW ? (VW - all) / 2 : Math.max(VW - all - 14, 14 - K.pg * (VW - 160));
  const tot = (n - 1) * SM + BIG + (n - 1) * GAP, cx = fo * (SM + GAP) + BIG / 2;
  return Math.max(VW - tot - 14, Math.min(14, VW / 2 - cx));
}
function topHtml(ctx) {
  const t = ctx.t, now = new Date(), W = wxNow(ctx);
  const day = `${cap(ctx.fmt.day(now))} ${ctx.fmt.date(now, { day: "numeric", month: "long" })}`;
  let wx = "";
  if (W) {
    const rw = rainWords(ctx, W), hrs = W.hours.filter((x, i) => i % 2 === 0).slice(0, 8);
    wx = `<button class="kk-wx" data-act="kk-weather" aria-label="${esc(t("Vejret"))}"><span class="kk-wxn">${svg(icoOf(W.cond, now))}<b class="num">${deg(W.temp)}</b></span><span class="kk-wxs">${esc(rw.r ? (rw.r.now ? t("Regn nu") : t("Regn fra kl. {h}", { h: pad(rw.r.from.getHours()) })) : t(WXT[W.cond] || "Vejret"))}</span>
      ${!K.full && W.hours.length >= 4 ? `<span class="kk-wxh kk-wxm">${miniChart(ctx, W)}</span>` : hrs.length ? `<span class="kk-wxh">${hrs.map((x) => `<span><small class="num">${pad(new Date(x.datetime).getHours())}</small>${svg(icoOf(x.condition, x.datetime))}<b class="num">${deg(x.temperature)}</b></span>`).join("")}</span>` : ""}</button>`;
  }
  // 0.84.0: the occasion as on Hjem ("Jul i morgen", "Glædelig jul"), under the date; only to read here
  const oc = (ctx.panel?._decorChip?.() || "").replace(/^<button class="hl dchip" data-decor="1"/, '<span class="hl dchip kk-dchip"').replace(/<\/button>$/, "</span>");
  // 0.86.0: the party under the date (in the clock's column), and the New Year's countdown at the top
  return `<div class="kk-clock"><b class="num" id="kk-time">${ctx.fmt.time(now)}</b><span>${esc(day)}</span>${oc}${Party.kitchenLine(ctx)}</div>${wx}${Party.kitchenTop(ctx)}`;
}
function html(ctx) {
  const t = ctx.t, L = cards(ctx), n = L.length;
  let fo = K.focus ? L.findIndex((c) => c.k === K.focus) : -1;
  if (fo < 0) K.focus = null;
  K.sm = smSize(n);
  const left = trackLeft(n, fo);
  const row = L.map((c, i) => {
    const big = i === fo;
    const lt = !K.full && c.let;
    return `<div class="kk-c${big ? " big" : ""}" data-kk="${c.k}" style="--c:${(!K.full && c.lc) || C[c.k]}${c.style ? `;${c.style}` : ""}">
      <button class="kk-hit" data-act="kk-focus" data-k="${c.k}" aria-label="${esc(c.label)}" ${big ? "hidden" : ""}></button>
      <span class="kk-h">${head(c.k, c.icon, c.label.toUpperCase())}</span>
      <span class="kk-acts">${big ? `<button class="kk-pin${K.pin === c.k ? " on" : ""}" data-act="kk-pin" data-k="${c.k}" aria-pressed="${K.pin === c.k}" aria-label="${esc(t(K.pin === c.k ? "Fastgjort: lukker ikke af sig selv" : "Fastgør, så den ikke lukker af sig selv"))}">${PIN}</button>` : ""}${c.open ? `<button class="kk-open" data-act="kk-open" data-k="${c.k}" tabindex="${big ? 0 : -1}">${esc(t("Åbn"))}${svg("chev")}</button>` : ""}</span>
      <div class="kk-s${lt ? " kl2" : ""}" aria-hidden="${big}">${lt ? c.let() : c.small}</div>
      <div class="kk-b${lt && c.letBig ? " kl-bigf" : ""}" ${big ? "" : 'aria-hidden="true"'}>${big ? (lt && c.letBig ? c.letBig() : typeof c.big === "function" ? c.big() : c.big) : ""}</div></div>`;
  }).join("");
  const tip = fo < 0 ? t("Tryk på et kort · swipe for flere") : t("Swipe til næste · tryk på huset for at gøre det lille igen");
  partyAwake(!!ctx.data?.party?.active);
  return `<button class="kk-bg" data-act="kk-unfocus" aria-label="${esc(t("Gør kortet lille"))}" tabindex="-1"></button>
    ${Party.kitchenOver(ctx)}<div class="kk-top">${topHtml(ctx)}</div>
    <div class="kk-tip">${esc(tip)}</div>
    ${K.full ? "" : '<div class="kl-hz" aria-hidden="true"></div>'}
    <div class="kk-row" id="kk-row"><div class="kk-trk" style="transform:translateX(${left.toFixed(0)}px);--kk-sm:${K.sm}px;--kk-smh:${K.full ? K.sm : Math.round((K.sm * LSMH) / LSM)}px;--kl-k:${K.full ? 1 : (K.sm / LSM).toFixed(4)}">${row}</div></div>
    ${kiosk(ctx) ? "" : `<button class="kk-close" data-act="kk-close">${svg("x")}${esc(t("Luk"))}</button>`}`;
}

function shell(ctx) {
  if (K.el?.isConnected) return K.el;
  const el = document.createElement("div");
  el.className = "kk";
  el.id = "kk";
  el.innerHTML = `<div class="kk-sky" id="kk-sky"><canvas class="kk-live" id="kk-live" aria-hidden="true"></canvas></div><div class="kk-occ" id="kk-occ" aria-hidden="true"></div><div class="kk-house"><div class="kk-frame" id="kk-frame"><canvas id="kk-cv" width="2" height="2"></canvas><div class="kk-deco" id="kk-deco"></div></div></div><div class="kk-fx" id="kk-fx" aria-hidden="true"></div><div class="kk-shade"></div><div class="kk-ui" id="kk-ui"></div>`;
  ctx.root.appendChild(el);
  K.el = el;
  picWatch(ctx);
  // a swipe along the row: the next page of cards, or the next card when one is big
  const row = () => el.querySelector("#kk-row");
  el.addEventListener("pointerdown", (e) => {
    K.last = Date.now();
    K.x = row()?.contains(e.target) ? { x: e.clientX, y: e.clientY, drag: false } : null;
  });
  // 0.75.1: the row follows the finger while it moves (no wait until it is lifted)
  el.addEventListener("pointermove", (e) => {
    const d = K.x;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.drag && (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy))) return;
    const trk = el.querySelector(".kk-trk");
    if (!trk) return;
    if (!d.drag) {
      d.drag = true;
      d.left = +(trk.style.transform.match(/-?[\d.]+/)?.[0] || 0);
      trk.classList.add("drag");
    }
    trk.style.transform = `translateX(${(d.left + dx * 0.9).toFixed(0)}px)`;
  });
  el.addEventListener("pointercancel", () => {
    if (K.x?.drag) el.querySelector(".kk-trk")?.classList.remove("drag");
    K.x = null;
    paint(ctx);
  });
  el.addEventListener("pointerup", (e) => {
    const d = K.x;
    K.x = null;
    if (!d) return;
    if (d.drag) el.querySelector(".kk-trk")?.classList.remove("drag");
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (d.drag && Math.abs(dx) < 50) {
      K.swiped = Date.now();
      ui0(el);
      return paint(ctx);
    }
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy)) return;
    K.swiped = Date.now();
    const L = [...el.querySelectorAll(".kk-c")].map((c) => c.dataset.kk), i = L.indexOf(K.focus);
    if (i >= 0) K.focus = L[Math.max(0, Math.min(L.length - 1, i + (dx < 0 ? 1 : -1)))];
    else {
      const all = L.length * (K.sm || SM) + (L.length - 1) * GAP, pages = Math.max(0, Math.ceil((all - rowWidth()) / (rowWidth() - 160)));
      K.pg = Math.max(0, Math.min(pages, K.pg + (dx < 0 ? 1 : -1)));
    }
    ui0(el);
    paint(ctx);
  });
  // 0.78.0: the house fills the screen again when the screen turns or changes size (a kiosk browser can report the
  // size before it has turned, and the house stayed zoomed in until the next paint)
  let rz = null;
  const resized = () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      if (!K.open) return;
      ui0(el);
      paint(ctx);
    }, 250);
  };
  window.addEventListener("resize", resized);
  window.addEventListener("orientationchange", resized);
  // clicks after a swipe are not taps
  el.addEventListener("click", (e) => {
    if (Date.now() - K.swiped < 350) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
  return el;
}
/* after a drag the row goes back to where the layout says (drawn again even with the same html) */
const ui0 = (el) => {
  const ui = el.querySelector("#kk-ui");
  if (ui) ui._h = "";
};
function paintHouse(ctx) {
  // 0.84.1: on an occasion the picture's sky is cut away, so its figures fly in the sky behind the house
  // 0.89.1: the living sky from Hjem behind the house, when this screen has it on (Mine indstillinger › Himlen på Hjem)
  // 0.90.1: a screen where the living sky cannot draw keeps the picture's own sky (it was cut away and a pale
  // gradient stood in its place)
  const liveOn = kitchenLive() && !K.skyFail;
  const P = housePicture(ctx, { cut: liveOn || !!(ctx.panel?._decor?.() || []).length, done: () => K.open && paint(ctx) });
  const el = K.el, frame = el.querySelector("#kk-frame");
  el.classList.toggle("nohouse", !P);
  const sky = P?.sky || ["#1B2440", "#2D3A5E", "#3C4A6E"];
  el.style.setProperty("--kk-sky", `linear-gradient(180deg, ${sky[0]}, ${sky[1]} 55%, ${sky[2]})`);
  const S = P?.S;
  if (!P) {
    el.classList.remove("rain", "snow", "live");
    return;
  }
  // 0.78.1: the whole house is shown: the whole picture fits the screen, stands on the bottom edge, and the sky above
  // it is the screen's own sky
  // 0.79.0: Let on a screen lying down: the house in the whole width, 82 px down on a 800 px screen (Christian's
  // choice in the design), so the cards stand under it on the horizon
  const [w, h] = P.size, Wd = innerWidth, Hd = innerHeight;
  const wide = !K.full && Wd > Hd && (Wd / w) * h < Hd;
  const k = wide ? Wd / w : Math.min(Wd / w, Hd / h);
  const l = (Wd - w * k) / 2, tp = wide ? Math.min(Math.round((Hd * 82) / 800), Hd - h * k) : Hd - h * k;
  const tf = `width:${w}px;height:${h}px;transform:translate(${l.toFixed(1)}px,${tp.toFixed(1)}px) scale(${k.toFixed(5)})`;
  if (frame.style.cssText !== tf) frame.style.cssText = tf;
  // the sky's horizon is the picture's lowest sky row; the sky draws only once the picture has been read
  let live = false;
  if (liveOn && P.low != null) {
    const hz = Math.max(0.25, Math.min(0.97, (tp + P.low * h * k) / Hd));
    live = headerSky(el.querySelector("#kk-live"), ctx, hz, true, kitchenStill());
    if (!live) {
      K.skyFail = true;
      skyReport(ctx, "failed");
      requestAnimationFrame(() => K.open && paint(ctx));
    } else if (!K.skyTold) {
      K.skyTold = true;
      setTimeout(() => skyReport(ctx, "running"), 20000);
    }
  }
  el.classList.toggle("live", live);
  // 0.91.8: a still sky (one picture a minute) keeps the moving rain and snow over it; only the sky stands still
  const drops = !live || kitchenStill();
  el.classList.toggle("rain", drops && S.kind === "rain");
  el.classList.toggle("snow", drops && S.kind === "snow");
  const deco = el.querySelector("#kk-deco");
  if (deco._h !== P.deco) {
    deco._h = P.deco;
    deco.innerHTML = P.deco;
  }
  paintInto(el.querySelector("#kk-cv"), P.size, P.list);
  // 0.84.0: the occasion's figures as on Hjem (Santa, the witch and the bats, fireworks, balloons).
  // 0.84.1: in the sky over the roof and behind the house (the picture's sky is cut away), as on Hjem; only once the
  // picture has been read and its roof is known. Not the moon (on Hjem it stands lower behind the house).
  const occ = el.querySelector("#kk-occ"), roof = P.high == null ? null : Math.max(140, tp + P.high * h * k);
  const oh = P.occ && roof != null ? skyDeco(P.occ.key, { W: Wd, t: Math.round(roof), wide: true, dark: S.dark }).front : "";
  if (occ._h !== oh) {
    occ._h = oh;
    occ.innerHTML = oh;
  }
}
function fx() {
  const box = K.el?.querySelector("#kk-fx");
  if (!box || box.firstChild) return;
  // the rain: 40 drops, each its own CSS animation (transform only)
  let s = "";
  for (let i = 0; i < 40; i++) s += `<i style="left:${((i * 37) % 100).toFixed(1)}%;animation-delay:-${((i * 0.173) % 1.4).toFixed(2)}s;animation-duration:${(0.9 + ((i * 7) % 5) * 0.12).toFixed(2)}s"></i>`;
  box.innerHTML = s;
}

function paint(ctx) {
  if (!K.open || !ctx.data) return;
  const el = shell(ctx);
  try {
    paintHouse(ctx);
  } catch (e) {
    console.error("Hverdagsro:", e);
  }
  fx();
  // 0.91.6: no party effects (disco ball, lasers, spots, the party's own fireworks) over the house on the kitchen
  // screen: too heavy for a kitchen tablet, and the occasion already has its fireworks
  const ui = el.querySelector("#kk-ui"), h = own("kokken", html)(ctx);
  if (ui._h !== h) {
    ui._h = h;
    const focused = ctx.root.activeElement;
    if (focused?.matches?.("input[type=range]") && ui.contains(focused)) return; // don't move a slider under a finger
    morph(ui, h);
  }
  el.classList.toggle("has", !!K.focus);
  el.classList.toggle("full", K.full);
  if (K.full) paintEv(ctx, el, () => paint(ctx));
  // 0.80.0: Fuld's popups open in Let too (Musik, Biler, Madplan), so they are painted in both
  fullPaint(ctx, morph);
  const pop = ctx.root.querySelector(".kf-psheet");
  if (pop) paintEv(ctx, pop, () => paint(ctx));
  letPaint(ctx, morph); // 0.86.0: also in Fuld (only the Selskab popup is a Let popup there)
  pinSheets(ctx);
  pagePaint(ctx);
  // the timers ring when they are done (once each)
  const L = timers(), now = Date.now();
  for (const x of L) if (x.paused == null && x.end <= now && !x.rang) {
    x.rang = true;
    saveTimers(L);
    ding();
    ctx.toast(ctx.t("{name} er færdig", { name: x.name || ctx.t("Timeren") }));
    K.focus = "ur";
  }
}
/* 0.83.0: a small, faint pin on the big card and on every popup: pinned, it doesn't close by itself after two minutes
   (it closes as usual with a tap). The big card's pin is K.pin (the card's key); a popup's is data-kk-pin on its
   backdrop, and goes with it. */
const PIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3.5h6l-.8 5.2 3.3 3.3H6.5l3.3-3.3z"/><path d="M12 12v8.5"/></svg>';
function pinSheets(ctx) {
  for (const bg of ctx.root.querySelectorAll(".sheet-bg")) {
    const sh = bg.querySelector(":scope > .sheet");
    if (!sh || sh.querySelector(":scope > .kk-spin")) continue;
    const on = bg.dataset.kkPin === "1";
    sh.insertAdjacentHTML("beforeend", `<button class="kk-spin${on ? " on" : ""}" data-act="kk-pinpop" aria-pressed="${on}" aria-label="${esc(ctx.t(on ? "Fastgjort: lukker ikke af sig selv" : "Fastgør, så den ikke lukker af sig selv"))}">${PIN}</button>`);
  }
}
function tick(ctx) {
  if (!K.open || document.hidden) return;
  const el = K.el;
  const tm = el?.querySelector("#kk-time");
  if (tm) tm.textContent = ctx.fmt.time(new Date());
  for (const b of el?.querySelectorAll("[data-kk-left]") || []) b.textContent = mmss(Math.max(0, +b.dataset.kkLeft - Date.now()) / 1000);
  if (timers().some((x) => x.paused == null && x.end <= Date.now() && !x.rang)) paint(ctx);
  musicTick(ctx);
  // two minutes without a touch on a kitchen tablet: back to the kitchen screen, the cards small, popups closed
  pinSheets(ctx);
  const loose = [...ctx.root.querySelectorAll(".sheet-bg")].filter((b) => b.dataset.kkPin !== "1");
  if (kiosk(ctx) && Date.now() - K.last > IDLE && ((K.focus && K.focus !== K.pin) || loose.length)) {
    if (K.focus !== K.pin) K.focus = null;
    for (const b of loose) b.close?.();
    paint(ctx);
  }
}

/* ------------------------------------------------------------------ open, close, leave for a page */
export function isOpen() {
  return K.open;
}
export function open(ctx) {
  K.ctx = ctx;
  if (K.open) return paint(ctx);
  K.open = true;
  K.full = isFull(ctx);
  ctx.kitchen = true;
  guardGo(ctx);
  K.last = Date.now();
  ctx.$("app")?.classList.add("kk-on");
  ctx.$("app")?.classList.toggle("kk-full", K.full);
  ctx.panel?.classList?.add("kk-host");
  shell(ctx).hidden = false;
  paint(ctx);
  clearInterval(K.timer);
  K.timer = setInterval(() => tick(ctx), 1000);
  ctx.$("kk-back")?.remove();
}
export function close(ctx) {
  K.open = false;
  ctx.kitchen = false;
  if (K.go0) {
    ctx.go = K.go0;
    K.go0 = null;
  }
  clearInterval(K.timer);
  if (K.el) K.el.hidden = true;
  ctx.$("app")?.classList.remove("kk-on", "kk-full");
  ctx.panel?.classList?.remove("kk-host");
  ctx.render(true);
}
/* A room in its popup with its layers (the room cards' own), dark like the kitchen screen. */
function roomSheet(ctx, id) {
  ctx.acts["rk-more"]?.({ dataset: { id } }, null, ctx);
  const all = ctx.root.querySelectorAll(".sheet.rk-sheet");
  all[all.length - 1]?.classList.add("kk-dark");
}
/* 0.77.0: while the kitchen screen is shown, a link to a page (from a popup, a room's layers …) opens the page as a
   popup on a kitchen tablet or for someone who is not a member, and a room as the room's popup with its layers; it
   never asks "Hvem er du?". A member on a computer leaves for the page, with the button back. */
function guardGo(ctx) {
  if (K.go0) return;
  K.go0 = ctx.go;
  ctx.go = (view) => {
    if (!K.open) return K.go0(view);
    const [v, ...rest] = String(view).split(":"), arg = rest.join(":");
    if (v === "rum" && arg) {
      for (const b of ctx.root.querySelectorAll(".sheet-bg")) b.close?.();
      return roomSheet(ctx, arg);
    }
    if (!(kiosk(ctx) || !ctx.me)) return leave(ctx, view);
    if (ctx.views[v] && !arg) {
      for (const b of ctx.root.querySelectorAll(".sheet-bg")) b.close?.();
      return pageOpen(ctx, v);
    }
  };
}
/* 0.75.1: a page (Musik, Sikkerhed, Kalender, Madplan) opens as a popup over the kitchen screen, drawn by the page's
   own module and kept up to date on every paint. A kitchen tablet often has no member of its own, and a page of its
   own would ask "Hvem er du?". */
function pageOpen(ctx, view) {
  const v = ctx.views[view];
  if (!v) return;
  const mod = ctx.panel?._viewModule?.[view] || null;
  const draw = () => {
    try {
      return `<div class="view v-${esc(view)}">${(mod ? own(mod, v.render) : v.render)(ctx)}</div>`;
    } catch (e) {
      console.error("Hverdagsro:", e);
      return "";
    }
  };
  let title = view;
  try {
    title = (mod ? own(mod, v.title || (() => view)) : v.title || (() => view))(ctx) || view;
  } catch (e) {
    title = view;
  }
  const html = draw();
  const s = ctx.sheet(`<div class="kk-sh"><div class="kk-shh"><span class="kk-shi" style="--c:${C[PAGE_K[view]] || "#9C8CFF"}">${svg(PAGE_I[view] || "home")}</span><div><h2>${esc(title)}</h2></div><button class="kk-shx" data-close>${svg("x")}${esc(ctx.t("Luk"))}</button></div><div class="kk-shb kk-pg" id="kk-pg">${html}</div></div>`, { wide: true, cls: `kk-sheet kk-pgsheet${K.full ? ` kf-pgsheet kf-pg-${view}` : ""}`, onClose: () => (K.page = null) });
  K.page = { view, el: s.el.querySelector("#kk-pg"), draw, html };
  try {
    (mod ? own(mod, v.after || (() => {})) : v.after || (() => {}))(ctx);
  } catch (e) {
    console.error("Hverdagsro:", e);
  }
}
const PAGE_K = { musik: "musik", sikkerhed: "sik", kalender: "kal", madplan: "mad" };
const PAGE_I = { musik: "music", sikkerhed: "shield", kalender: "cal", madplan: "food" };
function pagePaint(ctx) {
  const P = K.page;
  if (!P || !P.el?.isConnected) return (K.page = null);
  const h = P.draw();
  if (h === P.html) return;
  P.html = h;
  if (P.el.contains(ctx.root.activeElement) && ctx.root.activeElement.matches?.("input, textarea, select")) return;
  morph(P.el, h);
}
/* A page of its own: the kitchen screen steps aside, with a button back to it (only outside a kiosk). */
function leave(ctx, view) {
  if (kiosk(ctx) || !ctx.me) return pageOpen(ctx, view);
  const go = K.go0 || ctx.go;
  close(ctx);
  go(view);
  if (!ctx.$("kk-back")) {
    const b = document.createElement("button");
    b.id = "kk-back";
    b.className = "kk-back";
    b.innerHTML = `${svg("back")}<span>${esc(ctx.t("Køkkenskærm"))}</span>`;
    b.addEventListener("click", () => {
      b.remove();
      open(ctx);
    });
    ctx.root.appendChild(b);
  }
  K.away = Date.now();
}
/* The panel calls this on every render: keeps the layer up to date, and brings a kiosk back after a while. */
export function onRender(ctx) {
  if (K.open) return paint(ctx);
  if (kiosk(ctx) && K.away && Date.now() - (K.lastAny || K.away) > IDLE) {
    K.away = 0;
    open(ctx);
  }
}
/* Every touch anywhere counts (the idle timer). */
export function touched() {
  K.last = Date.now();
  K.lastAny = Date.now();
}
setInterval(() => {
  if (!K.open && K.ctx && K.away && kiosk(K.ctx) && Date.now() - (K.lastAny || K.away) > IDLE && !document.hidden) {
    K.away = 0;
    for (const b of K.ctx.root.querySelectorAll(".sheet-bg")) b.close?.();
    open(K.ctx);
  }
}, 5000);

/* 0.91.13: the kitchen screen stays on while a party runs (as in cooking mode): the browser's wake lock, and Fully
   Kiosk Browser asked every 30 s to keep the screen on and the screensaver off. */
const PA = { on: false, lock: null, poke: null };
function partyAwake(on) {
  if (on === PA.on) return;
  PA.on = on;
  clearInterval(PA.poke);
  PA.poke = null;
  try {
    PA.lock?.release?.();
  } catch (e) {
    /* gone */
  }
  PA.lock = null;
  if (!on) return;
  const keep = () => {
    try {
      window.fully?.turnScreenOn?.();
      window.fully?.stopScreensaver?.();
    } catch (e) {
      /* not Fully */
    }
    if (!PA.lock && document.visibilityState === "visible")
      navigator.wakeLock?.request?.("screen").then((l) => {
        if (PA.on) PA.lock = l;
        else l.release?.();
        l.addEventListener?.("release", () => PA.lock === l && (PA.lock = null));
      }, () => {});
  };
  keep();
  PA.poke = setInterval(keep, 30e3);
}
export const partyAwakeState = () => PA.on;

/* ------------------------------------------------------------------ cooking mode */
const cook = own("kokken", (ctx) => {
  const t = ctx.t, md = mrDay(ctx);
  if (!md) return leave(ctx, "madplan");
  const src = md.orig && !(md.steps || []).length ? md.orig : md;
  const steps = (md.steps || []).length ? md.steps : src.steps || [];
  const ing = (src.ingredients || []).filter((x) => x?.name);
  const S = { i: 0, awake: true, got: new Set() };
  const title = String(md.dish || "").replace(/^\W+\s*/u, "");
  const s = ctx.sheet(`<div class="kk-sh kk-cook"><div class="kk-shh"><span class="kk-shi" style="--c:#FF7A6B">${svg("food")}</span><div><h2>${esc(title)}</h2><small id="kkc-n"></small></div><button class="kk-awake" data-kkc="awake"></button><button class="kk-shx" data-close>${svg("check")}${esc(t("Færdig"))}</button></div><div class="kk-shb kkc" id="kkc"></div></div>`, { wide: true, cls: "kk-sheet", onClose: () => sleep() });
  const body = s.el.querySelector("#kkc");
  let lock = null, poke = null;
  const awake = async () => {
    try {
      lock = await navigator.wakeLock?.request?.("screen");
    } catch (e) {
      lock = null;
    }
    clearInterval(poke);
    // Fully Kiosk Browser keeps the screen on when the page asks it to
    poke = setInterval(() => {
      try {
        window.fully?.turnScreenOn?.();
        window.fully?.stopScreensaver?.();
      } catch (e) {
        /* not Fully */
      }
    }, 30e3);
  };
  const sleep = () => {
    try {
      lock?.release?.();
    } catch (e) {
      /* gone */
    }
    lock = null;
    clearInterval(poke);
  };
  const draw = () => {
    const st = steps[S.i] || {};
    s.el.querySelector("#kkc-n").textContent = steps.length ? t("Lav opskriften · trin {i} af {n}", { i: S.i + 1, n: steps.length }) : "";
    const aw = s.el.querySelector("[data-kkc=awake]");
    aw.innerHTML = `${svg(S.awake ? "sun" : "moon")}<span>${esc(S.awake ? t("Skærmen holdes tændt") : t("Skærmen slukker selv"))}</span>`;
    aw.classList.toggle("on", S.awake);
    body.innerHTML = `<div class="kkc-ing"><div class="kkw-sec">${esc(t("Det skal I bruge"))}</div>${ing.length ? ing.map((x, i) => `<button class="kkc-i${S.got.has(i) ? " got" : ""}" data-kkc="got" data-i="${i}"><i>${svg("check")}</i><span><b>${esc(x.name)}</b>${x.amount ? `<small>${esc(x.amount)}</small>` : ""}</span></button>`).join("") : `<p class="kk-none">${esc(t("Ingen ingredienser"))}</p>`}</div>
      <div class="kkc-step"><div class="kkc-no">${esc(t("Trin {i}", { i: S.i + 1 }))}</div><p class="kkc-txt">${esc(st.text || "")}</p>
        ${st.minutes ? `<button class="kk-go" data-kkc="timer">${svg("timer")}${esc(t("Start timer · {n} min", { n: st.minutes }))}</button>` : `<button class="kk-go soft" data-kkc="timer5">${svg("timer")}${esc(t("Timer"))}</button>`}
        <div class="kkc-nav"><button class="kk-go soft" data-kkc="prev" ${S.i ? "" : "disabled"}>${svg("back")}${esc(t("Forrige"))}</button><span class="kkc-dots">${steps.map((x, i) => `<i class="${i === S.i ? "on" : i < S.i ? "done" : ""}"></i>`).join("")}</span><button class="kk-go" data-kkc="next" ${S.i < steps.length - 1 ? "" : "disabled"}>${esc(t("Næste trin"))}${svg("go")}</button></div></div>`;
  };
  s.el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-kkc]");
    if (!b) return;
    const k = b.dataset.kkc;
    if (k === "next") S.i = Math.min(steps.length - 1, S.i + 1);
    else if (k === "prev") S.i = Math.max(0, S.i - 1);
    else if (k === "got") {
      const i = +b.dataset.i;
      S.got.has(i) ? S.got.delete(i) : S.got.add(i);
    } else if (k === "awake") {
      S.awake = !S.awake;
      S.awake ? awake() : sleep();
    } else if (k === "timer" || k === "timer5") {
      const m = k === "timer" ? steps[S.i]?.minutes || 5 : 5;
      addTimer(m, `${title} · ${t("trin {i}", { i: S.i + 1 })}`);
      ctx.toast(t("Køkkenuret går · {n} min", { n: m }));
    }
    draw();
  });
  awake();
  draw();
});

/* ------------------------------------------------------------------ acts */
const acts = {
  ...fullActs((ctx) => paint(ctx), { timers, saveTimers, addTimer, page: (c, v) => pageOpen(c, v) }),
  ...letActs,
  // 0.81.0: Indkøb opens its own popup (in Middagsro's way, with Tilføj vare) instead of the Lister page
  "kf-shop": (el, ev, ctx) => openShopLet(ctx),
  "kl-cars": (el, ev, ctx) => openCarsLet(ctx),
  "kk-focus": (el, ev, ctx) => {
    K.focus = K.focus === el.dataset.k ? null : el.dataset.k;
    K.applPick = null;
    if (K.focus !== K.pin) K.pin = null;
    paint(ctx);
  },
  "kk-unfocus": (el, ev, ctx) => {
    if (!K.focus) return;
    K.focus = null;
    K.pin = null;
    paint(ctx);
  },
  "kk-pin": (el, ev, ctx) => {
    K.pin = K.pin === el.dataset.k ? null : el.dataset.k;
    paint(ctx);
  },
  "kk-pinpop": (el, ev, ctx) => {
    const bg = el.closest(".sheet-bg");
    if (!bg) return;
    const on = bg.dataset.kkPin !== "1";
    bg.dataset.kkPin = on ? "1" : "";
    el.classList.toggle("on", on);
    el.setAttribute("aria-pressed", String(on));
    el.setAttribute("aria-label", ctx.t(on ? "Fastgjort: lukker ikke af sig selv" : "Fastgør, så den ikke lukker af sig selv"));
  },
  "kk-open": (el, ev, ctx) => {
    const c = cards(ctx).find((x) => x.k === el.dataset.k);
    c?.open?.(ctx);
  },
  "kk-weather": (el, ev, ctx) => openWeather(ctx),
  "kk-close": (el, ev, ctx) => close(ctx),
  "kk-board": (el, ev, ctx) => openBoard(ctx, el.dataset.id),
  // 0.88.0: the dishwasher from the big card: Eco now, Eco at the cheapest time, Quick 45° now
  "kk-dish": async (el, ev, ctx) => {
    const a = (ctx.data.appliances || []).find((x) => x.id === el.dataset.id);
    const D = a && dishProgs(ctx, a);
    if (!D) return;
    const t = ctx.t, nm = a.name || kindName(a.kind), v = el.dataset.v;
    const prog = v === "quick" ? D.quick : D.eco;
    let at = Date.now();
    if (v === "cheap") {
      const c = dishCheap(ctx, a, prog);
      if (c && c - Date.now() > 15 * 60e3) at = c;
    }
    el.disabled = true;
    const r = await planStart(ctx, a, { program: prog, start: at });
    el.disabled = false;
    if (r.ok) ctx.toast(at > Date.now() + 60e3 ? t("{name} starter Eco kl. {time}, når strømmen er billigst", { name: nm, time: ctx.fmt.time(at) }) : v === "quick" ? t("{name} kører Hurtig 45°", { name: nm }) : t("{name} kører Eco", { name: nm }));
    else if (r.reason === "door") ctx.toast(t(DOOR_TEXT));
    else if (r.reason === "remote") ctx.toast(t("Tryk Fjernstart på maskinen først"));
    else ctx.toast(t("{name} ville ikke starte", { name: nm }));
    paint(ctx);
  },
  "kk-ab": async (el, ev, ctx) => {
    await applPress(ctx, el);
    paint(ctx);
  },
  "kk-coffee": async (el, ev, ctx) => {
    const a = (ctx.data.appliances || []).find((x) => x.id === el.dataset.id);
    const C = a && coffeeKit(ctx, a);
    if (!C) return;
    const t = ctx.t, v = el.dataset.v;
    el.disabled = true;
    try {
      if (v === "on" || v === "off") {
        await ctx.hass.callService("switch", v === "on" ? "turn_on" : "turn_off", { entity_id: C.cap.ents.power });
        ctx.toast(v === "on" ? t("Kaffemaskinen tænder") : t("Kaffemaskinen slukker"));
      } else {
        const r = await planStart(ctx, a, { program: v === "latte" ? C.latte : C.coffee, start: Date.now() });
        if (r.ok) ctx.toast(v === "latte" ? t("Laver en latte") : t("Laver en kop kaffe"));
        else if (r.reason === "remote") ctx.toast(t("Tryk Fjernstart på maskinen først"));
        else ctx.toast(t("Kaffemaskinen ville ikke starte. Står der en kop?"));
      }
    } catch (e) {
      ctx.toast(t("Kaffemaskinen ville ikke starte. Står der en kop?"));
    }
    el.disabled = false;
    paint(ctx);
  },
  "kk-apick": (el, ev, ctx) => {
    K.applPick = el.dataset.id;
    paint(ctx);
  },
  "kk-car": (el, ev, ctx) => carSheet(ctx, el.dataset.id, "now", { no3d: true }),
  "kk-cook": (el, ev, ctx) => cook(ctx),
  "kk-open-mad": (el, ev, ctx) => openMeals(ctx, HELP, true),
  "kk-alarm": (el, ev, ctx) => ctx.acts.alarm?.(null, null, ctx),
  "kk-run": (el, ev, ctx) => {
    const q = (ctx.data.quick || []).find((x) => x.id === el.dataset.id);
    if (q) runQA(ctx, q, ctx.$("fab"));
  },
  "kk-media": (el, ev, ctx) => ctx.call("media_player", el.dataset.s, { entity_id: el.dataset.id }),
  "kk-tnew": (el, ev, ctx) => {
    addTimer(+el.dataset.m);
    paint(ctx);
  },
  "kk-tadd": (el, ev, ctx) => {
    const l = timers(), x = l.find((y) => y.id === el.dataset.id);
    if (x) (x.end += 60e3), (x.len += 60);
    saveTimers(l);
    paint(ctx);
  },
  "kk-tstop": (el, ev, ctx) => {
    saveTimers(timers().filter((y) => y.id !== el.dataset.id));
    paint(ctx);
  },
};
const inputs = {
  ...fullInputs,
  ...letInputs,
  "kk-vol": (el, ev, ctx) => {
    const b = el.parentElement?.querySelector("b");
    if (b) b.textContent = el.value;
    if (ev.type === "change") ctx.call("media_player", "volume_set", { entity_id: el.dataset.id, volume_level: +el.value / 100 });
  },
};

/* ------------------------------------------------------------------ the look */
const css = `
.hv-app.kk-on > :not(.fab) { display: none !important; }
.hv-app.kk-on:not(.kk-full) > .fab { display: none !important; }
:host(.kk-host) { overflow: hidden !important; }
.kk { position: fixed; inset: 0; z-index: 50; overflow: hidden; color: #F3F1FA; font-family: var(--font-body, Inter, system-ui, sans-serif); background: #120F1E; -webkit-user-select: none; user-select: none; touch-action: manipulation; }
.kk[hidden] { display: none; }
.kk, .kk *, .kk-sheet, .kk-sheet * { -webkit-tap-highlight-color: transparent; }
.kk button, .kk-sheet button { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.kk button:focus:not(:focus-visible), .kk-sheet button:focus:not(:focus-visible), .kk-sheet:focus { outline: none; }
.hv-app.kk-on .fab, .hv-app.kk-on .fab * { -webkit-tap-highlight-color: transparent; }
.kk *, .kk-sheet * { box-sizing: border-box; }
.kk button { font: inherit; color: inherit; }
.kk-sky { position: absolute; inset: 0; background: var(--kk-sky, #1B2440); }
.kk-live { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.kk-house { position: absolute; inset: 0; pointer-events: none; }
.kk-frame { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
.kk-frame canvas { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; transition: opacity .8s ease; }
.kk-frame canvas.drawn { opacity: 1; }
.kk-deco { position: absolute; inset: 0; }
.kk.nohouse .kk-house { display: none; }
.kk-shade { position: absolute; inset: 0; pointer-events: none; background: linear-gradient(180deg, rgba(18,15,30,.62), rgba(18,15,30,0) 32%, rgba(18,15,30,0) 56%, rgba(18,15,30,.82)); }
.kk-fx { position: absolute; inset: 0 0 25% 0; pointer-events: none; overflow: hidden; display: none; }
.kk.rain .kk-fx, .kk.snow .kk-fx { display: block; }
.kk-fx i { position: absolute; top: -40px; width: 2px; height: 26px; border-radius: 2px; background: linear-gradient(rgba(180,210,255,0), rgba(180,210,255,.55)); animation: kkrain 1s linear infinite; will-change: transform; }
.kk.snow .kk-fx i { width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,.8); animation-name: kksnow; animation-duration: 6s !important; }
@keyframes kkrain { to { transform: translate(-30px, 115vh); } }
@keyframes kksnow { to { transform: translate(40px, 110vh); } }
.kk-bg { position: absolute; inset: 0; border: 0; background: transparent; cursor: default; }
.kk-ui { position: absolute; inset: 0; }
.kk-top { position: absolute; left: 40px; right: 40px; top: calc(24px + env(safe-area-inset-top, 0px)); display: flex; justify-content: space-between; align-items: flex-start; pointer-events: none; }
.kk-clock { text-shadow: 0 4px 30px rgba(0,0,0,.5); }
.kk-clock b { display: block; font-size: clamp(64px, 9vw, 112px); font-weight: 800; letter-spacing: -.03em; line-height: 1; }
.kk-clock span { display: block; font-size: clamp(18px, 2vw, 26px); font-weight: 700; margin-top: 8px; }
.kk-wx { pointer-events: auto; border: 0; background: transparent; text-align: right; display: flex; flex-direction: column; align-items: flex-end; cursor: pointer; padding: 0; text-shadow: 0 4px 30px rgba(0,0,0,.5); }
.kk-wxn { display: flex; align-items: center; gap: 12px; }
.kk-wxn svg { width: 56px; height: 56px; }
.kk-wxn b { font-size: clamp(56px, 7vw, 92px); font-weight: 800; line-height: 1; }
.kk-wxs { font-size: 22px; font-weight: 700; }
.kk-wxh { margin-top: 14px; display: flex; gap: 2px; padding: 10px 12px; border-radius: 22px; background: rgba(20,16,36,.72); box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); text-shadow: none; }
.kk-wxh > span { width: 46px; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.kk-wxh small { font-size: 12px; font-weight: 700; color: #B4AECB; }
.kk-wxh svg { width: 22px; height: 22px; }
.kk-wxh b { font-size: 15px; font-weight: 800; line-height: 1; }
.kk-tip { position: absolute; left: 50%; bottom: ${24 + SM + 14}px; transform: translateX(-50%); padding: 8px 16px; border-radius: 18px; background: rgba(14,12,28,.72); font-size: 14px; font-weight: 700; color: #D7D2EA; white-space: nowrap; pointer-events: none; transition: bottom .34s cubic-bezier(.2,.8,.2,1); }
.kk.has .kk-tip { bottom: ${24 + BH + 14}px; }
.kk:not(.full) .kk-row { width: calc(100% - 48px) !important; }
.kk-row { position: absolute; left: 0; width: calc(100% - 130px); bottom: calc(24px + env(safe-area-inset-bottom, 0px)); height: ${BH}px; overflow: hidden; touch-action: pan-y; pointer-events: none; -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 14px, #000 calc(100% - 14px), transparent); mask-image: linear-gradient(90deg, transparent 0, #000 14px, #000 calc(100% - 14px), transparent); }
.kk-trk { position: absolute; left: 0; bottom: 0; height: ${BH}px; display: flex; align-items: flex-end; gap: ${GAP}px; transition: transform .38s cubic-bezier(.2,.8,.2,1); pointer-events: auto; will-change: transform; }
.kk-trk.drag { transition: none; }
.kk-c { position: relative; flex: none; width: var(--kk-sm, ${SM}px); height: var(--kk-sm, ${SM}px); border-radius: 26px; background: rgba(24,20,40,.86); box-shadow: inset 0 0 0 1px rgba(255,255,255,.13), 0 18px 40px rgba(0,0,0,.3); overflow: hidden; transition: width .34s cubic-bezier(.2,.8,.2,1), height .34s cubic-bezier(.2,.8,.2,1), background .3s; contain: layout paint; }
.kk-c::before { content: ""; position: absolute; left: 18px; right: 18px; top: 0; height: 3px; border-radius: 0 0 3px 3px; background: var(--c); opacity: .9; }
.kk-c.big { width: ${BIG}px; height: ${BH}px; background: rgba(28,24,46,.95); }
.kk-hit { position: absolute; inset: 0; border: 0; background: transparent; cursor: pointer; z-index: 3; }
.kk-h { position: absolute; left: 12px; top: 13px; pointer-events: none; z-index: 2; }
.kk-eb { max-width: 110px; overflow: hidden; display: flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 800; letter-spacing: .07em; color: var(--c); white-space: nowrap; transition: font-size .4s; }
.kk-eb svg { width: 14px; height: 14px; }
.kk-c.big .kk-h { left: 20px; top: 18px; }
.kk-c.big .kk-eb { font-size: 14px; max-width: 300px; }
.kk-c.big .kk-eb svg { width: 18px; height: 18px; }
.kk-acts { position: absolute; right: 12px; top: 10px; display: flex; align-items: center; gap: 6px; z-index: 4; pointer-events: none; }
.kk-acts > * { pointer-events: auto; }
.kk-open { position: relative; height: 34px; padding: 0 10px 0 14px; border-radius: 17px; border: 0; background: rgba(255,255,255,.1); font-size: 13px; font-weight: 800; display: flex; align-items: center; gap: 4px; cursor: pointer; opacity: 0; pointer-events: none; transition: opacity .3s; z-index: 4; }
.kk-open svg { width: 16px; height: 16px; transform: rotate(-90deg); }
.kk-c.big .kk-open { opacity: 1; pointer-events: auto; transition: opacity .2s .15s; }
.kk-s { position: absolute; left: 0; top: 0; width: var(--kk-sm, ${SM}px); height: var(--kk-sm, ${SM}px); pointer-events: none; transition: opacity .12s; }
.kk-c.big .kk-s { opacity: 0; }
.kk-b { position: absolute; left: 0; top: 56px; right: 0; bottom: 0; padding: 0 20px 18px; opacity: 0; transform: translateY(8px); transition: opacity .1s, transform .2s; z-index: 2; }
.kk-c.big .kk-b { opacity: 1; transform: none; transition: opacity .2s .12s, transform .3s .1s cubic-bezier(.2,.8,.2,1); }
.kk-v { position: absolute; left: 12px; right: 10px; bottom: 12px; font-size: 29px; font-weight: 800; letter-spacing: -.02em; line-height: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kk-v.t { font-size: 20px; }
.kk-v small { font-size: 15px; color: #B4AECB; }
.kk-close { position: absolute; right: 24px; top: 24px; display: none; }
.kk-close { display: flex; align-items: center; gap: 6px; position: absolute; left: 50%; top: 18px; right: auto; transform: translateX(-50%); height: 40px; padding: 0 16px; border-radius: 20px; border: 0; background: rgba(14,12,28,.72); font-size: 14px; font-weight: 800; cursor: pointer; }
.kk-close svg { width: 16px; height: 16px; }
.hv-app.kk-on .fab .fab-btn { width: 84px; height: 84px; background: linear-gradient(140deg, #4C8DFF, #8E5BFF); box-shadow: 0 18px 40px rgba(76,141,255,.45), inset 0 1px 0 rgba(255,255,255,.3); color: #fff; }
.hv-app.kk-on .fab .fab-btn svg { width: 36px; height: 36px; }
.hv-app.kk-on .fab { right: 24px; bottom: calc(24px + env(safe-area-inset-bottom, 0px)); }
.hv-app.kk-on .fab-scrim, .hv-app.kk-on .qs-scrim { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
.kk-back { position: fixed; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 58; display: flex; align-items: center; gap: 8px; height: 52px; padding: 0 22px 0 16px; border-radius: 26px; border: 0; background: #1E1934; color: #F3F1FA; font: 800 16px var(--font-body, Inter, system-ui, sans-serif); box-shadow: 0 14px 30px rgba(0,0,0,.35); cursor: pointer; }
.kk-back svg { width: 20px; height: 20px; }
/* small faces */
.kk-pbars { position: absolute; left: 12px; right: 12px; top: 40px; height: 48px; display: flex; align-items: flex-end; gap: 2px; }
.kk-pbars i { flex: 1; border-radius: 2px; }
.kk-sart, .kk-urs, .kk-ding { position: absolute; left: 12px; top: 36px; width: 52px; height: 52px; border-radius: 16px; background: color-mix(in srgb, var(--c) 18%, transparent); display: grid; place-items: center; color: var(--c); }
.kk-sart svg, .kk-ding svg { width: 30px; height: 30px; }
.kk-urs { background: none; width: auto; }
.kk-urs > svg:not(.kk-ring) { width: 40px; height: 40px; color: var(--c); }
.kk-ding { animation: kkding .6s ease-in-out infinite alternate; }
@keyframes kkding { to { transform: rotate(12deg) scale(1.08); } }
.kk-disc, .kk-cover { position: absolute; left: 12px; top: 34px; width: 56px; height: 56px; border-radius: 50%; overflow: hidden; background: radial-gradient(circle, #2A2340 28%, #0E0B18 29%, #1A1528 70%); display: grid; place-items: center; color: var(--c); box-shadow: 0 0 0 3px rgba(255,255,255,.06); }
.kk-disc img, .kk-cover img { width: 100%; height: 100%; object-fit: cover; }
.kk-disc.spin, .kk-cover.spin { animation: kkspin 6s linear infinite; }
@keyframes kkspin { to { transform: rotate(360deg); } }
.kk-cars { position: absolute; left: 12px; top: 38px; display: flex; gap: 6px; }
.kk-cars i { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: color-mix(in srgb, var(--c) 16%, transparent); color: var(--c); }
.kk-cars i.ch { box-shadow: 0 0 0 2px var(--c); }
.kk-cars svg { width: 28px; height: 28px; }
.kk-plate { position: absolute; left: 14px; top: 34px; width: 54px; height: 54px; border-radius: 50%; background: radial-gradient(circle, #fff 52%, #E9E4F4 54%, #fff 70%); box-shadow: 0 6px 14px rgba(0,0,0,.3); }
.kk-plate i { position: absolute; inset: 30%; border-radius: 50%; background: radial-gradient(circle at 40% 40%, #E8763B, #B8401E); }
.kk-plate.big { position: relative; left: 0; top: 0; flex: none; width: 150px; height: 150px; }
.kk-rsm, .kk-shield { position: absolute; left: 12px; top: 36px; width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--c) 18%, transparent); color: var(--c); }
.kk-rsm svg, .kk-shield svg { width: 28px; height: 28px; }
.kk-shield.warn::after { content: ""; position: absolute; right: 2px; top: 2px; width: 12px; height: 12px; border-radius: 50%; background: #FF8A6B; animation: kkping 1.6s ease-out infinite; }
@keyframes kkping { 0% { box-shadow: 0 0 0 0 rgba(255,138,107,.7); } 100% { box-shadow: 0 0 0 12px rgba(255,138,107,0); } }
.kk-rooms { position: absolute; left: 12px; top: 38px; display: grid; grid-template-columns: repeat(3, 14px); gap: 5px; }
.kk-rooms i { width: 14px; height: 14px; border-radius: 4px; background: rgba(255,255,255,.12); }
.kk-rooms i.on { background: #F5C84B; box-shadow: 0 0 10px rgba(245,200,75,.6); }
.kk-kbars { position: absolute; left: 12px; right: 30px; top: 40px; display: grid; gap: 6px; }
.kk-kbars i { height: 9px; border-radius: 5px; background: rgba(255,255,255,.14); }
.kk-kbars i:nth-child(2) { width: 70%; }
.kk-kbars i:nth-child(3) { width: 50%; }
.kk-rbars { position: absolute; left: 12px; right: 12px; top: 40px; height: 46px; display: flex; align-items: flex-end; gap: 2px; }
.kk-rbars i { flex: 1; border-radius: 2px; background: rgba(255,255,255,.12); }
.kk-rbars i.w { background: #62B6FF; }
.kk-bins { position: absolute; left: 12px; top: 40px; display: flex; gap: 4px; align-items: flex-end; }
.kk-bins i { opacity: .55; }
.kk-bins i.f { opacity: 1; }
/* big faces */
.kk-bh { display: flex; align-items: baseline; gap: 8px; }
.kk-huge { font-size: 54px; font-weight: 900; letter-spacing: -.03em; line-height: 1; }
.kk-u { font-size: 16px; font-weight: 700; color: #B4AECB; }
.kk-tag { margin-left: auto; align-self: center; height: 30px; padding: 0 12px; border-radius: 15px; display: inline-flex; align-items: center; font-size: 13px; font-weight: 800; background: rgba(240,192,74,.16); color: #F5C84B; }
.kk-tag.lv-cheap { background: rgba(60,203,131,.16); color: #5CD6A6; }
.kk-tag.lv-dear { background: rgba(240,86,74,.16); color: #FF8A7A; }
.kk-bs { font-size: 14px; font-weight: 700; color: #B4AECB; margin-top: 6px; }
.kk-bs .ok { color: #5CD6A6; }
.kk-pb { display: flex; align-items: flex-end; gap: 2px; height: 130px; margin-top: 14px; }
.kk-pb i { flex: 1; border-radius: 3px 3px 1px 1px; opacity: .85; }
.kk-pb i.now { opacity: 1; box-shadow: 0 0 0 2px #fff; }
.kk-pl { display: flex; justify-content: space-between; margin-top: 6px; font-size: 12px; font-weight: 800; color: #8C86A6; }
.kk-appl { height: 190px; border-radius: 20px; overflow: hidden; position: relative; }
.kk-applf { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: rgba(255,255,255,.05); color: var(--c); font-size: 20px; }
.kk-applf svg { width: 64px; height: 64px; }
.kk-minis { display: flex; gap: 8px; margin-top: 10px; }
.kk-dbtns { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 8px; margin-top: 10px; }
.kk-appl:has(+ .kk-dbtns), .kk-appl:has(+ .kk-dnote) { height: 132px; }
.kk-db { position: relative; display: flex; flex-direction: column; justify-content: center; min-width: 0; min-height: 56px; padding: 8px 10px; border: 0; border-radius: 16px; background: rgba(255,255,255,.08); color: #fff; text-align: left; font: inherit; cursor: pointer; }
.kk-db .ic { position: absolute; top: 9px; right: 9px; width: 16px; height: 16px; color: var(--c, #62B6FF); }
.kk-db b { font-size: 14.5px; padding-right: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kk-db small { font-size: 12px; opacity: .75; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kk-db.pri { background: var(--c, #62B6FF); color: #0E1424; }
.kk-db.pri .ic { color: #0E1424; }
.kk-db:disabled { opacity: .55; }
.kk-mini { flex: 1; min-width: 0; height: 54px; border-radius: 16px; border: 0; background: rgba(255,255,255,.06); display: flex; align-items: center; gap: 8px; padding: 0 10px; text-align: left; cursor: pointer; }
.kk-mini svg { width: 24px; height: 24px; flex: none; color: #B4AECB; }
.kk-mini span { min-width: 0; display: grid; }
.kk-mini b { font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kk-mini small { font-size: 11px; color: #B4AECB; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kk-mini.on { background: rgba(98,182,255,.14); box-shadow: inset 0 0 0 1.5px rgba(98,182,255,.45); }
.kk-mini.on svg, .kk-mini.on small { color: #8FD0FF; }
.kk-mini.k-done small, .kk-mini.k-error small { color: #FFB86B; }
.kk-mu { display: flex; gap: 20px; align-items: center; height: 100%; }
.kk-mu .kk-cover { position: relative; left: 0; top: 0; width: 170px; height: 170px; flex: none; }
.kk-mut { min-width: 0; flex: 1; display: grid; gap: 6px; }
.kk-mut > b { font-size: 26px; font-weight: 900; line-height: 1.1; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.kk-mut > small { font-size: 14px; font-weight: 700; color: #B4AECB; }
.kk-mub { display: flex; gap: 10px; align-items: center; margin-top: 6px; }
.kk-mub button { width: 48px; height: 48px; border-radius: 50%; border: 0; background: rgba(255,255,255,.08); display: grid; place-items: center; cursor: pointer; }
.kk-mub button.pp { width: 62px; height: 62px; background: #F3F1FA; color: #15121F; }
.kk-mub svg { width: 22px; height: 22px; }
.kk-vol { display: flex; align-items: center; gap: 10px; margin-top: 8px; }
.kk-vol svg { width: 18px; height: 18px; color: #B4AECB; flex: none; }
.kk-vol input { flex: 1; accent-color: var(--c); }
.kk-carl { display: grid; gap: 10px; }
.kk-car { display: flex; align-items: center; gap: 14px; border: 0; height: 88px; border-radius: 20px; background: rgba(255,255,255,.06); padding: 0 14px; text-align: left; cursor: pointer; }
.kk-car span { flex: 1; display: grid; }
.kk-car b { font-size: 20px; }
.kk-car small { font-size: 14px; color: #B4AECB; font-weight: 700; }
.kk-car > svg:last-child { width: 20px; height: 20px; transform: rotate(-90deg); color: #8C86A6; }
.kk-ring .tr { stroke: rgba(255,255,255,.1); fill: none; }
.kk-ring circle { fill: none; }
.kk-ring text { fill: #F3F1FA; font-size: 17px; font-weight: 900; font-family: inherit; }
.kk-mad, .kk-rut, .kk-sik { display: flex; gap: 20px; align-items: center; height: 100%; }
.kk-k { display: block; font-size: 13px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #B4AECB; }
.kk-dish { display: block; font-size: 32px; font-weight: 900; letter-spacing: -.02em; line-height: 1.08; margin: 4px 0 10px; }
.kk-tags, .kk-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.kk-tags span, .kk-chips span { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px; border-radius: 15px; background: rgba(255,255,255,.08); font-size: 13px; font-weight: 800; }
.kk-chips span { background: color-mix(in srgb, var(--c) 18%, transparent); color: var(--c); }
.kk-tags svg, .kk-chips svg { width: 15px; height: 15px; }
.kk-go { display: inline-flex; align-items: center; gap: 8px; height: 50px; padding: 0 20px; border-radius: 25px; border: 0; background: #F3F1FA; color: #15121F !important; font-size: 16px; font-weight: 800; cursor: pointer; }
.kk-go.soft { background: rgba(255,255,255,.1); color: #F3F1FA !important; }
.kk-go svg { width: 18px; height: 18px; }
.kk-go:disabled { opacity: .35; }
.kk-rbig, .kk-shield.big { position: relative; left: 0; top: 0; flex: none; width: 120px; height: 120px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--c, #9C8CFF) 18%, transparent); color: var(--c, #9C8CFF); }
.kk-rbig svg, .kk-shield.big svg { width: 54px; height: 54px; }
.kk-rk { margin: -4px -8px 0; }
.kk-rk .rk { gap: 6px; }
.kk-rk .rk-slide { width: 100%; height: 252px; }
.kk-kal { display: grid; gap: 8px; }
.kk-ev { display: grid; grid-template-columns: 96px 1fr; align-items: center; gap: 10px; min-height: 48px; padding: 0 14px; border-radius: 16px; background: rgba(255,255,255,.05); box-shadow: inset 4px 0 0 var(--c); }
.kk-ev small { font-size: 14px; font-weight: 800; color: #B4AECB; }
.kk-ev b { font-size: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kk-none { color: #B4AECB; font-weight: 700; }
.kk-sub { display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 700; color: #B4AECB; margin-top: -6px; }
.kk-sub svg { width: 16px; height: 16px; color: #62B6FF; }
.kk-wxbars { display: flex; align-items: flex-end; gap: 3px; height: 96px; margin-top: 14px; }
.kk-wxbars i { flex: 1; border-radius: 4px 4px 2px 2px; background: rgba(255,255,255,.1); }
.kk-wxbars i.w { background: #62B6FF; }
.kk-wxb .kk-chips { margin-top: 12px; }
.kk-ur { display: grid; gap: 8px; }
.kk-urr { display: flex; align-items: center; gap: 12px; height: 84px; border-radius: 20px; background: rgba(255,255,255,.06); padding: 0 12px; }
.kk-urr > div { flex: 1; display: grid; }
.kk-urr b { font-size: 30px; font-weight: 900; }
.kk-urr small { font-size: 13px; color: #B4AECB; font-weight: 700; }
.kk-urr button { height: 44px; min-width: 44px; padding: 0 12px; border-radius: 22px; border: 0; background: rgba(255,255,255,.1); font-weight: 800; display: grid; place-items: center; cursor: pointer; }
.kk-urr button svg { width: 18px; height: 18px; }
.kk-urd { display: flex; align-items: center; gap: 12px; height: 70px; border-radius: 20px; border: 0; background: #FFA15C; color: #2A1305 !important; padding: 0 18px; font-size: 18px; cursor: pointer; animation: kkding .6s ease-in-out infinite alternate; }
.kk-urd b { flex: 1; text-align: left; }
.kk-urd svg { width: 26px; height: 26px; }
.kk-urq { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.kk-urq button { height: 52px; border-radius: 18px; border: 0; background: rgba(255,255,255,.07); font-size: 16px; font-weight: 800; cursor: pointer; }
.kk-bin { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 96px)); justify-content: center; gap: 8px; height: 100%; align-content: center; }
.kk-bin > div { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 14px 0; border-radius: 20px; background: rgba(255,255,255,.04); }
.kk-bin > div.soon { background: rgba(74,222,128,.12); box-shadow: inset 0 0 0 2px rgba(74,222,128,.5); }
.kk-bin b { font-size: 16px; }
.kk-bin small { font-size: 13px; color: #B4AECB; font-weight: 700; }
/* the popups (weather, cooking) */
/* 0.77.0: the pages and popups over the kitchen screen are always dark, like the screen under them */
.kk-pgsheet, .kk-sheet, .rk-sheet.kk-dark { --bg: #15121F; --surface: #1F1A33; --surface-2: #29233F; --ink: #F1EFFA; --muted: #A7A3BD; --line: #2D2A42; --petrol: #2CC4B8; --violet: #9B83FF; --coral: #FF8E70; --good: #3CCB83; --warn: #F0A93A; --bad: #F06A5E; --gold: #F6C243; --shadow: 0 1px 2px rgba(0,0,0,.3), 0 10px 28px rgba(0,0,0,.28); color-scheme: dark; color: var(--ink); }
.kk-sheet.sheet { outline: none; border: 0; width: min(1232px, calc(100vw - 48px)); max-width: none; max-height: calc(100vh - 48px); padding: 0; border-radius: 34px; overflow: hidden; background: linear-gradient(165deg, #221D38, #15121F 60%); color: #F3F1FA; }
.kk-sh { display: flex; flex-direction: column; max-height: calc(100vh - 48px); }
.kk-shh { display: flex; align-items: center; gap: 14px; padding: 28px 28px 16px 36px; }
.kk-shh h2 { margin: 0; font-size: 34px; font-weight: 900; letter-spacing: -.02em; line-height: 1.1; }
.kk-shh small { font-size: 16px; font-weight: 700; color: #B4AECB; }
.kk-shh > div { flex: 1; min-width: 0; }
.kk-shi { width: 56px; height: 56px; border-radius: 18px; flex: none; display: grid; place-items: center; background: color-mix(in srgb, var(--c) 16%, transparent); color: var(--c); }
.kk-shi svg { width: 30px; height: 30px; }
.kk-shx, .kk-awake { height: 56px; padding: 0 22px; border-radius: 28px; border: 0; background: rgba(255,255,255,.09); color: #F3F1FA; font: 800 17px var(--font-body, Inter, system-ui, sans-serif); display: flex; align-items: center; gap: 8px; cursor: pointer; }
.kk-awake.on { background: rgba(245,200,75,.16); color: #F5C84B; }
.kk-shx svg, .kk-awake svg { width: 20px; height: 20px; }
.kk-shb { overflow: auto; padding: 0 36px 32px; }
.kkw { display: grid; grid-template-columns: 396px 1fr; gap: 24px; }
.kkw-l, .kkw-r { min-width: 0; }
.kkw-now { position: relative; height: 300px; border-radius: 28px; background: linear-gradient(165deg, #2A3A66, #1C2340); overflow: hidden; padding: 22px; }
.kkw-anim { position: absolute; left: 22px; top: 24px; width: 110px; height: 110px; animation: kkwf 6s ease-in-out infinite alternate; }
.kkw-anim svg { width: 110px; height: 110px; }
.kkw-anim i { position: absolute; top: 68px; width: 3px; height: 15px; border-radius: 2px; background: #62B6FF; animation: kkwd 1.1s linear infinite; }
.kkw-anim i:nth-of-type(1) { left: 33px; } .kkw-anim i:nth-of-type(2) { left: 48px; animation-delay: .27s; } .kkw-anim i:nth-of-type(3) { left: 64px; animation-delay: .54s; } .kkw-anim i:nth-of-type(4) { left: 79px; animation-delay: .81s; }
@keyframes kkwf { to { transform: translate(8px, -3px); } }
@keyframes kkwd { 0% { transform: translateY(-6px); opacity: 0; } 30% { opacity: 1; } 100% { transform: translateY(26px); opacity: 0; } }
.kkw-big { position: absolute; left: 150px; top: 22px; display: grid; }
.kkw-big b { font-size: 84px; font-weight: 900; letter-spacing: -.04em; line-height: 1; }
.kkw-big span { font-size: 18px; font-weight: 800; margin-top: 2px; }
.kkw-big small { font-size: 15px; font-weight: 700; color: #B9C3E6; }
.kkw-rain { position: absolute; left: 22px; right: 22px; top: 160px; display: flex; gap: 10px; border-radius: 20px; background: rgba(98,182,255,.16); padding: 14px 16px; }
.kkw-rain svg { width: 22px; height: 22px; color: #62B6FF; flex: none; margin-top: 2px; }
.kkw-rain b { display: block; font-size: 19px; font-weight: 900; }
.kkw-rain small { display: block; font-size: 14px; font-weight: 700; color: #B9C3E6; margin-top: 4px; }
.kkw-k { position: absolute; left: 22px; bottom: 18px; font-size: 13px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #8FA0D0; }
.kkw-sec { font-size: 13px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: #8C86A6; margin: 18px 0 10px; }
.kkw-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.kkw-chip { display: inline-flex; align-items: center; gap: 8px; height: 42px; padding: 0 15px 0 12px; border-radius: 21px; background: color-mix(in srgb, var(--c) 14%, transparent); color: var(--c); font-size: 15px; font-weight: 800; white-space: nowrap; }
.kkw-chip svg { width: 18px; height: 18px; }
.kkw-fact { display: flex; align-items: center; gap: 12px; min-height: 56px; border-radius: 18px; background: rgba(255,255,255,.05); padding: 8px 16px; margin-bottom: 8px; }
.kkw-fact > svg { width: 22px; height: 22px; flex: none; color: #F5C84B; }
.kkw-fact b { display: block; font-size: 16px; }
.kkw-fact small { display: block; font-size: 13px; font-weight: 700; color: #B4AECB; }
.kkw-24 { position: relative; height: 300px; border-radius: 28px; background: rgba(255,255,255,.04); padding: 0 18px; }
.kkw-24 > .kkw-sec { position: absolute; left: 22px; top: 0; }
.kkw-leg { position: absolute; right: 22px; top: 14px; display: flex; gap: 14px; font-size: 13px; font-weight: 800; color: #B4AECB; }
.kkw-leg span { display: flex; align-items: center; gap: 6px; }
.kkw-leg i { width: 14px; height: 12px; border-radius: 3px; }
.kkw-leg i.t { height: 4px; background: #F5B21E; } .kkw-leg i.r { width: 10px; background: #62B6FF; } .kkw-leg i.n { background: rgba(120,110,200,.35); }
.kkw-chart { position: absolute; left: 18px; right: 18px; top: 42px; height: 250px; }
.kkw-svg { position: absolute; left: 0; top: 0; overflow: visible; width: 100%; }
/* 0.84.0: the occasion, as on Hjem */
.kk-occ { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.kk-clock .kk-dchip { display: inline-flex; align-self: flex-start; align-items: center; gap: 8px; margin-top: 14px; height: 38px; padding: 0 16px 0 12px; border-radius: 19px; background: rgba(20,16,40,.6); background: color-mix(in srgb, var(--dc) 30%, rgba(20,16,40,.55)); color: #fff; font-size: 17px; font-weight: 800; box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--dc) 60%, transparent); }
.kk-clock .kk-dchip .dem { font-size: 20px; line-height: 1; }
/* 0.83.0: the pin (faint until it is on) */
.kk-pin, .kk-spin { width: 30px; height: 30px; border: 0; border-radius: 50%; background: transparent; color: #F3F1FA; opacity: .28; display: grid; place-items: center; cursor: pointer; padding: 0; }
.kk-pin svg, .kk-spin svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round; stroke-linecap: round; transform: rotate(35deg); }
.kk-pin.on, .kk-spin.on { opacity: .9; color: #FFD36B; }
.kk-pin.on svg, .kk-spin.on svg { fill: currentColor; transform: none; }
.kk-spin { position: absolute; left: 12px; top: 12px; z-index: 6; }
.kk-pin:focus-visible, .kk-spin:focus-visible { outline: 2px solid #9C8CFF; opacity: .9; }
/* 0.82.0: the small 24-hour weather at the top (Let) */
.kk-wxm { display: block; padding: 10px 14px 8px; }
.kk-wxm > .kkm { position: relative; display: block; width: 456px; gap: 0; }
.kk-wxm .kkm > svg { display: block; overflow: visible; width: 456px; height: 74px; }
.kkm-ic, .kkm-wd { position: relative; display: block; height: 24px; }
.kkm-wd { height: 16px; margin-top: 2px; }
.kkm-ic > span { position: absolute; top: 0; width: 22px; height: 22px; }
.kk-wxm .kkm-ic svg { width: 22px; height: 22px; }
.kkm-wd > span { position: absolute; top: 0; width: 36px; display: flex; align-items: center; justify-content: center; gap: 3px; color: #B4AECB; }
.kk-wxm .kkm-wd svg { width: 11px; height: 11px; fill: #B4AECB; }
.kk-wxm .kkm-wd b { font-size: 11.5px; font-weight: 700; line-height: 1; }
.kkm-t { fill: #F3F1FA; font-size: 13px; font-weight: 800; text-anchor: middle; font-family: inherit; }
.kkm-h { fill: #B4AECB; font-size: 11.5px; font-weight: 700; text-anchor: middle; font-family: inherit; }
.kkw-night { fill: rgba(120,110,200,.10); }
.kkw-t { fill: #F3F1FA; font-size: 16px; font-weight: 800; text-anchor: middle; font-family: inherit; }
.kkw-h { fill: #8C86A6; font-size: 13px; font-weight: 800; text-anchor: middle; font-family: inherit; }
.kkw-ic { position: absolute; top: 162px; margin-left: -18px; color: #C9C3E0; }
.kkw-ic svg { width: 26px; height: 26px; }
.kkw-wd { position: absolute; top: 196px; margin-left: -18px; width: 40px; text-align: center; font-size: 13px; font-weight: 800; color: #B4AECB; display: grid; justify-items: center; }
.kkw-wd svg { fill: #B4AECB; }
.kkw-wait { padding-top: 60px; color: #B4AECB; text-align: center; }
.kkw-row2 { display: grid; grid-template-columns: 228px 1fr; gap: 12px; margin-top: 16px; }
.kkw-tiles { display: grid; gap: 8px; align-content: start; }
.kkw-tile { height: 72px; border-radius: 20px; background: rgba(255,255,255,.05); display: flex; align-items: center; gap: 12px; padding: 0 16px; }
.kkw-tile > svg { width: 24px; height: 24px; color: #C9C3E0; flex: none; }
.kkw-tile div { display: grid; min-width: 0; }
.kkw-tile small { font-size: 12px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #8C86A6; }
.kkw-tile b { font-size: 22px; font-weight: 900; line-height: 1.1; }
.kkw-tile em { font-size: 12px; font-style: normal; font-weight: 700; color: #B4AECB; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kkw-week { border-radius: 20px; background: rgba(255,255,255,.05); padding: 0 18px 10px; }
.kkw-week .kkw-sec { margin: 12px 0 4px; }
.kkw-d { display: grid; grid-template-columns: 86px 30px 70px 34px 1fr 34px; align-items: center; gap: 8px; height: 33px; font-size: 15px; font-weight: 800; }
.kkw-di svg { width: 22px; height: 22px; color: #C9C3E0; }
.kkw-di.rain svg { color: #62B6FF; } .kkw-di.sun svg { color: #F5C84B; }
.kkw-d em { font-style: normal; font-size: 13px; color: #8C86A6; } .kkw-d em.wet { color: #62B6FF; }
.kkw-d small { text-align: right; font-size: 15px; color: #B4AECB; }
.kkw-bar { position: relative; height: 8px; border-radius: 4px; background: rgba(255,255,255,.08); }
.kkw-bar i { position: absolute; top: 0; bottom: 0; border-radius: 4px; background: linear-gradient(90deg, #62B6FF, #F5B21E); }
.kkw-empty { padding: 40px; text-align: center; color: #B4AECB; }
/* cooking */
.kkc { display: grid; grid-template-columns: 340px 1fr; gap: 24px; }
.kkc-ing { display: grid; gap: 6px; align-content: start; }
.kkc-ing .kkw-sec { margin-top: 0; }
.kkc-i { display: flex; align-items: center; gap: 12px; min-height: 52px; border-radius: 16px; border: 0; background: rgba(255,255,255,.05); padding: 6px 14px; text-align: left; cursor: pointer; color: #F3F1FA; }
.kkc-i i { width: 26px; height: 26px; border-radius: 8px; flex: none; display: grid; place-items: center; box-shadow: inset 0 0 0 2px rgba(255,255,255,.25); color: transparent; }
.kkc-i i svg { width: 16px; height: 16px; }
.kkc-i.got i { background: #5CD6A6; box-shadow: none; color: #0E2A1C; }
.kkc-i.got b { text-decoration: line-through; opacity: .55; }
.kkc-i span { display: grid; }
.kkc-i b { font-size: 16px; }
.kkc-i small { font-size: 13px; color: #B4AECB; font-weight: 700; }
.kkc-step { border-radius: 28px; background: rgba(255,255,255,.04); padding: 28px 32px; display: flex; flex-direction: column; gap: 18px; min-height: 420px; }
.kkc-step > .kk-go { align-self: flex-start; }
.kkc-no { font-size: 15px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: #FF7A6B; }
.kkc-txt { margin: 0; font-size: 30px; font-weight: 700; line-height: 1.35; flex: 1; }
.kkc-nav { display: flex; align-items: center; gap: 12px; }
.kkc-dots { flex: 1; display: flex; justify-content: center; gap: 8px; }
.kkc-dots i { width: 10px; height: 10px; border-radius: 50%; background: rgba(255,255,255,.18); }
.kkc-dots i.on { background: #FF7A6B; transform: scale(1.3); } .kkc-dots i.done { background: rgba(255,122,107,.5); }
@media (max-width: 900px) {
  .kkw, .kkc { grid-template-columns: 1fr; }
  .kkw-row2 { grid-template-columns: 1fr; }
  .kkw-24 { overflow-x: auto; }
  .kk-top { left: 20px; right: 20px; }
  .kk-wxh { display: none; }
  .kk-row { width: calc(100% - 24px); }
}
@media (prefers-reduced-motion: reduce) { .kk *, .kk-sheet * { animation: none !important; transition: none !important; } }
`;

const en = {
  "Eco": "Eco", "Eco kl. {t}": "Eco at {t}", "Eco nu": "Eco now", "Start nu": "Start now", "Start billigst": "Start cheapest", "Quick": "Quick", "Hurtig 45° nu": "Quick 45° now", "{name} kører Hurtig 45°": "{name} is running Quick 45°", "{name} kører Eco": "{name} is running Eco", "{name} ville ikke starte": "{name} would not start", "{name} starter Eco kl. {time}, når strømmen er billigst": "{name} starts Eco at {time}, when power is cheapest", "Tryk Fjernstart på maskinen først": "Press Remote start on the machine first", "Tænd": "Turn on", "Kaffemaskinen": "The coffee machine", "Latte": "Latte", "Kaffe": "Coffee", "Sluk": "Turn off", "Kaffemaskinen tænder": "The coffee machine is turning on", "Kaffemaskinen slukker": "The coffee machine is turning off", "Laver en latte": "Making a latte", "Laver en kop kaffe": "Making a cup of coffee", "Kaffemaskinen ville ikke starte. Står der en kop?": "The coffee machine would not start. Is there a cup?", "Lågen er ikke lukket ordentligt. Luk den, og prøv igen.": "The door isn't closed properly. Close it and try again.",
  "Rundt i huset": "Around the house", "{n} apparater": "{n} appliances", "1 apparat": "1 appliance", "Åbn {what}": "Open {what}", "Vis {what} stort": "Show {what} big", "Hele huset": "The whole house",
  "kører": "running", "{n} kører": "{n} running", "{n} vil have hjælp": "{n} want a hand", "Alt er stille": "All is quiet", "Ingen apparater": "No appliances", "Mere": "More", "Ingen indkøbsliste": "No shopping list", "1 vare": "1 item", "{n} varer": "{n} items", "ca. {n} kr": "about {n} kr", "Søger …": "Searching …", "Tilføj “{q}”": "Add “{q}”", "som tekst": "as text", "Ofte købt": "Often bought", "Lyn-tilføj": "Quick add", "Mangler I noget?": "Missing anything?", "Tilføj vare – fx mælk, bananer": "Add an item – e.g. milk, bananas", "Tilføj vare": "Add an item", "Tilføj": "Add", "{n} {u} tilbage": "{n} {u} left", "Køb {name}": "Buy {name}", "{name} er på listen": "{name} is on the list", "{name} er købt": "{name} is bought", "Frugt og grønt": "Fruit and vegetables", "Mejeri og æg": "Dairy and eggs", "Kød og fisk": "Meat and fish", "Brød": "Bread", "Frost": "Frozen", "Husholdning": "Household", "Kolonial": "Groceries", "Kameraer": "Cameras", "Kameraet svarer ikke": "The camera isn't responding", "Luk kamera": "Close camera",
  "Alle hjemme": "All home", "Klar": "Ready", "{n} af {m} hjemme": "{n} of {m} home", "Alle ude": "All away", "{n} biler · ingen lader": "{n} cars · none charging",
  "{name} lader nu": "{name} is charging now", "{name} lader {from}–{to}": "{name} charges {from}–{to}", "Ingen bil skal lade i nat": "No car needs to charge tonight", "{name} skal ikke lade": "{name} doesn't need to charge", "{n} kr. i alt": "{n} kr. in all", "klar {t}": "ready {t}", "tilsluttet": "plugged in", "ude": "away", "hjemme": "home", "Det næste døgn": "The next 24 hours", "billigst kl. {h}": "cheapest at {h}", "Madplanen": "The meal plan", "Indkøb · {n}": "Shopping · {n}", "Indkøb": "Shopping", "Døre lukket": "Doors closed", "Vinduer lukket": "Windows closed", "Låst": "Locked", "Røg OK": "Smoke OK", "Alarm": "Alarm", "Seneste døgn": "Last 24 hours", "Døre": "Doors", "Vinduer": "Windows", "Låse": "Locks", "Røg og vand": "Smoke and water", "{n} ulåst": "{n} unlocked", "Tjek nu": "Check now", "Alle låst": "All locked", "Alt OK": "All OK", "Alle lukket": "All closed", "Lås": "Lock", "+ {n} mere": "+ {n} more", "Ingen døre eller vinduer er sat op": "No doors or windows are set up", "{n} af {m} rum med lys tændt": "{n} of {m} rooms with lights on", "Dør": "Door", "åben": "open", "{n} af {m} tændt": "{n} of {m} on", "Ingen lamper": "No lamps", "Sluk alt": "All off", "Sluk {name}": "Turn off {name}", "Tænd {name}": "Turn on {name}", "Hele rummet": "The whole room", "Tændt": "On", "Lysstyrke i {name}": "Brightness in {name}", "Stemninger": "Moods", "Også i rummet": "Also in the room", "Lys": "Lights", "Ingen rum": "No rooms", "+ {n} varer mere": "+ {n} more items", "{n} mangler": "{n} missing", "Alt er købt.": "Everything is bought.", "Indkøbslisten": "The shopping list", "Ugens budget": "The week's budget", "tilbage": "left", "Brugt {a} af {b} {u}": "Spent {a} of {b} {u}", "{n} personer": "{n} people", "Favorit": "Favourite", "Note": "Note",
  "Billigst {from}–{to}": "Cheapest {from}–{to}", "t": "h", "Færdig {t}": "Done {t}", "Kan tømmes": "Ready to empty", "Starter da": "Starts then", "på pause": "paused", "stille": "quiet", "Lader nu": "Charging now", "{name} · mål {n} %": "{name} · goal {n} %", "Aftensmad": "Dinner", "rester": "leftovers", "af {n}": "of {n}", "rum med lys tændt": "rooms with lights on",
  "Køkkenskærm": "Kitchen screen", "Tryk på et kort · swipe for flere": "Tap a card · swipe for more", "Swipe til næste · tryk på huset for at gøre det lille igen": "Swipe to the next · tap the house to make it small again",
  "Gør kortet lille": "Make the card small", "Vask": "Laundry", "Tørring": "Drying", "Opvask": "Dishes", "Ovn": "Oven", "Kogeplade": "Hob", "Airfryer": "Air fryer", "Kaffe": "Coffee", "Støvsuger": "Vacuum", "Græsslåning": "Mowing", "Apparater": "Appliances", "Åbn": "Open", "Strøm": "Power", "Billig": "Cheap", "Mellem": "Medium", "Dyr": "Expensive", "Billigst {from}": "Cheapest {from}", "dyrest {from}": "dearest {from}",
  "Musik": "Music", "Spiller": "Playing", "Stille": "Quiet", "Intet spiller": "Nothing is playing", "Forrige": "Previous", "Næste": "Next", "Afspil": "Play", "Pause": "Pause", "Lydstyrke": "Volume",
  "Biler": "Cars", "Lader": "Charging", "Tilsluttet": "Plugged in", "Ude": "Away", "Hjemme": "Home", "mål {n} %": "target {n} %",
  "I aften": "Tonight", "{n} min": "{n} min", "Rester": "Leftovers", "{n} pers.": "{n} people", "Lav opskriften": "Cook the recipe", "Kl. {t}": "At {t}", "Nu": "Now", "Kør nu": "Run now",
  "Sikkerhed": "Security", "Ingen alarm": "No alarm", "{n} åben": "{n} open", "Alt lukket": "All closed", "1 ting står åben": "1 thing is open", "{n} ting står åbne": "{n} things are open", "Alt er lukket": "Everything is closed", "Frakobl": "Disarm", "Tilkobl": "Arm",
  "Rum": "Rooms", "tændt": "on", "Kalender": "Calendar", "Fri": "Free", "I dag": "Today", "Hele dagen": "All day", "I morgen": "Tomorrow", "Intet i kalenderen i dag": "Nothing in the calendar today",
  "Regn": "Rain", "Vejret": "The weather", "Køkkenur": "Kitchen timer", "Færdig!": "Done!", "Timer": "Timer", "Timeren er færdig": "The timer is done", "Stop": "Stop", "Affald": "Waste", "i dag": "today", "i morgen": "tomorrow",
  "{name} er færdig": "{name} is done", "Timeren": "The timer", "Luk": "Close", "opdateret {t}": "updated {t}",
  "Klart": "Clear", "Sol": "Sun", "Delvis skyet": "Partly cloudy", "Skyet": "Cloudy", "Tåge": "Fog", "Kraftig regn": "Heavy rain", "Sne": "Snow", "Slud": "Sleet", "Blæsende": "Windy", "Torden": "Thunder", "Hagl": "Hail", "Usædvanligt vejr": "Unusual weather",
  "Varmt tøj og støvler": "Warm clothes and boots", "Regnjakke": "Rain jacket", "Hue og vanter": "Hat and mittens", "Jakke": "Jacket", "Gummistøvler": "Wellies", "Solcreme": "Sunscreen", "Let tøj": "Light clothes",
  "Frost i nat ned til {t}": "Frost tonight down to {t}", "Bilruderne kan fryse til i morgen tidlig": "The car windows may freeze early tomorrow", "Kraftig vind, stød op til {n} m/s": "Strong wind, gusts up to {n} m/s", "Tag ting ind fra haven": "Take things in from the garden",
  "Dagene bliver længere · +{n} min i morgen": "The days are getting longer · +{n} min tomorrow", "Dagene bliver kortere · {n} min i morgen": "The days are getting shorter · {n} min tomorrow", "Lige så lang i morgen": "As long tomorrow",
  "Tørt det næste døgn": "Dry for the next 24 hours", "Regn nu, til ca. kl. {to}": "Rain now, until about {to}", "Regn fra kl. {from} til ca. {to}": "Rain from {from} until about {to}", "Mest kl. {h}": "Most at {h}", "i alt": "in all", "tørt bagefter": "dry afterwards",
  "Vejret er ikke sat op.": "The weather is not set up.", "Føles som {t}": "Feels like {t}", "Tørt nu · {n} timer til regn": "Dry now · {n} hours to rain", "Det skal I have på": "What to wear", "Værd at vide": "Worth knowing",
  "Vind": "Wind", "Stød {n}": "Gusts {n}", "fra {d}": "from {d}", "Fugt": "Humidity", "Dugpunkt {t}": "Dew point {t}", "Høj – brug solcreme": "High – use sunscreen", "Moderat": "Moderate", "Lav": "Low",
  "De næste 24 timer": "The next 24 hours", "Temperatur": "Temperature", "Mørkt": "Dark", "Vejrudsigten er ikke hentet endnu.": "The forecast hasn't loaded yet.", "Ugen": "The week",
  "Regn nu": "Rain now", "Regn fra kl. {h}": "Rain from {h}", "Færdig": "Done", "Lav opskriften · trin {i} af {n}": "Cooking · step {i} of {n}", "Skærmen holdes tændt": "The screen stays on", "Skærmen slukker selv": "The screen turns off by itself",
  "Det skal I bruge": "What you need", "Ingen ingredienser": "No ingredients", "Trin {i}": "Step {i}", "Start timer · {n} min": "Start timer · {n} min", "Næste trin": "Next step", "trin {i}": "step {i}", "Køkkenuret går · {n} min": "The kitchen timer is running · {n} min",
  "Billigst": "Cheapest", "Fortsæt": "Resume", "Henter …": "Loading …", "Søg i Spotify": "Search Spotify", "Der er ingen Spotify-konto at søge i": "There is no Spotify account to search", "Spotify svarer ikke: {error}": "Spotify does not answer: {error}", "Ryd": "Clear", "Kunstner": "Artist", "Numre": "Songs", "Kunstnere": "Artists", "Albums": "Albums", "Playlister": "Playlists", "Podcasts": "Podcasts", "Intet fundet.": "Nothing found.", "Højttaleren kan ikke vise musik at vælge": "The speaker can't show music to choose", "Ingen højttalere": "No speakers", "Intet her": "Nothing here",
  "Luk den, før I tilkobler.": "Close it before you arm.", "Lydstyrke {name}": "Volume {name}", "Med i {name}": "With {name}", "Ny timer": "New timer", "Om {h} t {m} min": "In {h} h {m} min", "Om {n} min": "In {n} min", "Planlagt": "Planned", "På pause": "Paused",
  "Regn {from}–{to}": "Rain {from}–{to}", "Slukket": "Off", "Spil med {name}": "Play with {name}", "Tilbage": "Back", "Tilkobl hjemme": "Arm at home", "Tilkobl ude": "Arm away", "Tilkoblet": "Armed", "færdig {t}": "done {t}", "ikke sat til": "not plugged in",
  "lader nu": "charging now", "lader {from}–{to}": "charging {from}–{to}", "min": "min", "spiller": "playing", "{n} dør ulåst": "{n} door unlocked", "Smart": "Smart", "Lad nu": "Charge now", "Afspiller": "Player", "Højttalere": "Speakers", "Udforsk": "Explore",
  "Afspil i {name}": "Play in {name}", "Bilernes uge": "The cars' week", "Bland": "Shuffle", "Det næste døgns priser": "The next 24 hours' prices", "EV Planner har ikke en uge for bilerne endnu.": "EV Planner has no week for the cars yet.", "Gentag": "Repeat",
  "Hele huset": "The whole house", "Hele madplanen": "The whole meal plan", "Ingen bil skal lade i aften.": "No car needs to charge tonight.", "Ingen biler": "No cars", "Ingen middag": "No dinner", "Køen er tom.": "The queue is empty.", "Madplan": "Meal plan",
  "Med i gruppen": "In the group", "Grupper": "Group", "Fastgør, så den ikke lukker af sig selv": "Pin, so it doesn't close by itself", "Fastgjort: lukker ikke af sig selv": "Pinned: doesn't close by itself", "Styr {name}": "Control {name}", "Du styrer den": "You control it", "Næste i køen": "Next in the queue", "Pause i {name}": "Pause in {name}", "Pris": "Price", "Saml hele huset": "Gather the whole house", "Spil i": "Play in", "Spiller i {name}": "Playing in {name}", "Så har den {n} %.": "Then it has {n} %.",
  "Sådan": "How", "Uge {n}": "Week {n}", "billigst {from}": "cheapest {from}", "klar kl. {t}": "ready at {t}", "nattens pris": "tonight's price", "nu": "now", "{name} lader nu.": "{name} is charging now.", "{name} lader {from}–{to}.": "{name} charges {from}–{to}.", "{name} skal ikke lade i nat.": "{name} doesn't need to charge tonight.",
};

export default { id: "kokken", views: {}, acts, inputs, css: css + fullCss + letCss + abCss, en: { ...abEn, ...en } };
