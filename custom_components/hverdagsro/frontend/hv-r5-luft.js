/* Hverdagsro – Rum, the Luft layer (0.32.0, owner: Agent 3): the prototype V5Luft.dc.html on the room's own entities.
   Two views behind a switch: Temperatur – the comfort map (humidity across, temperature up; without a humidity sensor
   the time of day across) with today's trail from the recorder, the room now (a green ring is good air: PM2.5 < 12,
   VOC < 150, humidity 40–60 %), Hverdagsro's "rart" zone and the thermostat's target (− / + and a tap on the map →
   climate.set_temperature); and Luftkvalitet – today's curves of PM2.5, VOC, CO2 and humidity (whichever the room has)
   with a cursor to step through the day. Below: the room's thermostats, fans and humidifiers. "Mere" opens Klima.
   Cut against the prototype: door and vacuum marks in the curves, Hverdagsro's time estimate ("nået ca. kl."), the
   pin/hide editing of the list (nothing is counted for it yet) and every sample value.
   Contract: hv-room5.js. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { roomAir, roomClimate } from "./hv-roomkit.js";
import { airGrade, gradeTxt, airHistory, valueAt, targetOf, setTarget, stepOf, climateWord, isHeating, deg, airTiles } from "./hv-klima.js";
import { own } from "./hv-text.js";

const THERMO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 14.5V5a2 2 0 0 0-4 0v9.5a4 4 0 1 0 4 0z"/></svg>';
const WIND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h8"/></svg>';
const CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const ARROW = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const px = (v) => `${v.toFixed(1)}px`;
const HOUR = 3600e3;

/* What each room shows while the page is open: the view and the cursor in the curves. */
const LF = { view: {}, cur: {} };

const hasAir = (air) => air.temp != null || air.hum != null || air.pm25 != null || air.voc != null || air.co2 != null || air.aqi != null;
export const LAYER = {
  key: "luft",
  name: "Luft",
  icon: "air",
  colorVar: "--ly-luft",
  has: (ctx, room) => {
    try {
      return !!roomClimate(ctx, room)?.ids?.length || hasAir(roomAir(ctx, room));
    } catch (e) {
      return false;
    }
  },
};

/* The day so far: from 06:00 (from midnight before 07:00). */
const dayFrom = () => {
  const d = new Date();
  d.setHours(d.getHours() < 7 ? 0 : 6, 0, 0, 0);
  return d;
};
const KVAL = [
  { k: "pm25", name: "PM2,5", fmt: (ctx, v) => `${ctx.fmt.num(v, 0)} µg/m³`, ref: 15, refTxt: "WHO-grænse 15", color: "#6250D6" },
  { k: "voc", name: "VOC-indeks", fmt: (ctx, v) => ctx.fmt.num(v, 0), ref: 100, refTxt: "100 = normalt", color: "#C2410C" },
  { k: "co2", name: "CO₂", fmt: (ctx, v) => `${ctx.fmt.num(v, 0)} ppm`, ref: 1000, refTxt: "1000 = luft ud", color: "#0E7490" },
  { k: "hum", name: "Fugt", fmt: (ctx, v) => `${ctx.fmt.num(v, 0)} %`, band: [40, 60], refTxt: "rart 40–60 %", color: "#1F64B8" },
];

/* ------------------------------------------------------------------ Temperatur: the comfort map */
function tempView(ctx, room, air, cl, id, hist, from) {
  const t = ctx.t;
  const now = Date.now();
  const W = 326;
  const T = air.ids.temp ? (hist?.[air.ids.temp] || []) : [];
  const Hs = air.ids.hum ? (hist?.[air.ids.hum] || []) : [];
  const byHum = air.hum != null;
  // The trail: one point an hour from the start of the day, then now.
  const trail = [];
  for (let x = +from; x < now - 20 * 60e3; x += HOUR) {
    const tv = valueAt(T, x), hv = byHum ? valueAt(Hs, x) : null;
    if (tv != null && (!byHum || hv != null)) trail.push({ at: x, t: tv, h: hv });
  }
  const target = id ? targetOf(ctx, id) : null;
  const on = id && ctx.hass.states[id]?.state !== "off";
  const temps = [air.temp, target, ...trail.map((p) => p.t)].filter((v) => v != null);
  const hums = [air.hum, ...trail.map((p) => p.h)].filter((v) => v != null);
  const tLo = Math.floor(Math.min(18.5, ...temps.map((v) => v - 0.6)) * 2) / 2, tHi = Math.ceil(Math.max(24, ...temps.map((v) => v + 0.6)) * 2) / 2;
  const hLo = Math.max(0, Math.min(30, ...hums.map((v) => v - 5))), hHi = Math.min(100, Math.max(65, ...hums.map((v) => v + 5)));
  const X = byHum ? (h) => 30 + ((h - hLo) / (hHi - hLo)) * 292 : (at) => 30 + ((at - +from) / Math.max(HOUR, now - +from)) * 292;
  const Y = (v) => 4 + ((tHi - v) / (tHi - tLo)) * 184;
  const xOf = (p) => (byHum ? X(p.h) : X(p.at));
  const zlo = 20, zhi = 23;
  const zx0 = byHum ? X(40) : 30, zx1 = byHum ? X(60) : 322;
  const zone = `<div class="v5f-zone" style="left:${px(zx0)};width:${px(zx1 - zx0)};top:${px(Y(Math.min(zhi, tHi)))};height:${px(Y(Math.max(zlo, tLo)) - Y(Math.min(zhi, tHi)))}"><span>${esc(t("Rart"))}</span></div>`;
  const yTicks = [];
  for (let v = Math.ceil(tLo); v <= tHi; v += tHi - tLo > 7 ? 3 : 2) yTicks.push(v);
  const grid = yTicks.map((v) => `M30 ${Y(v).toFixed(1)}H322`).join(" ") + (byHum ? " " + [40, 60].map((h) => `M${X(h).toFixed(1)} 4V188`).join(" ") : "");
  const xTicks = byHum
    ? [[30, t("tørt"), "0"], [X(40), "40 %", "-50%"], [X(60), "60 %", "-50%"], [322, t("fugtigt"), "-100%"]].filter(([x], i, all) => i === 1 || i === 2 || Math.abs(x - all[i === 0 ? 1 : 2][0]) > 58)
    : [6, 12, 18].map((hh) => [X(new Date(+from).setHours(hh, 0, 0, 0)), String(hh).padStart(2, "0"), "-50%"]).filter(([x]) => x > 40 && x < 300).concat([[322, t("nu"), "-100%"]]);
  const nowP = air.temp != null ? { t: air.temp, h: air.hum, at: now } : null;
  const pts = nowP ? [...trail, nowP] : trail;
  const trailD = pts.map((p, i) => `${i ? "L" : "M"}${xOf(p).toFixed(1)} ${Y(p.t).toFixed(1)}`).join(" ");
  const dots = trail.map((p) => `<span class="v5f-tdot" style="left:${px(xOf(p) - 3)};top:${px(Y(p.t) - 3)}"></span>`).join("");
  const first = trail[0];
  const firstLbl = first ? `<span class="v5f-tlbl" style="left:${px(Math.min(260, xOf(first) + 7))};top:${px(Y(first.t) - 2)}">${esc(t("kl. {h}", { h: new Date(first.at).getHours() }))}</span>` : "";
  const g = airGrade(ctx, air);
  const heat = !!id && isHeating(ctx, id);
  let now_ = "";
  if (nowP) {
    const nx = xOf(nowP), ny = Y(nowP.t);
    const moving = on && target != null && Math.abs(target - nowP.t) >= 0.2;
    const ty = target != null ? Y(target) : ny;
    const acc = !moving ? "#1C7A4F" : target > nowP.t ? "#C2410C" : "#1F64B8";
    now_ = `${moving ? `<span class="v5f-conn" style="left:${px(nx - 1)};top:${px(Math.min(ny, ty))};height:${px(Math.abs(ty - ny))};border-color:${acc}"></span><span class="v5f-ring" style="left:${px(nx - 12)};top:${px(ty - 12)};border-color:${acc}"></span><span class="v5f-tl" style="${nx > 200 ? `right:${px(W - nx + 18)}` : `left:${px(nx + 18)}`};top:${px(ty - 10)};color:${acc}">${esc(deg(ctx, target))}</span>` : ""}
      <span class="v5f-halo${heat ? " warm" : ""}" style="left:${px(nx - 20)};top:${px(ny - 20)}"></span>
      ${g ? `<span class="v5f-good ${g}" style="left:${px(nx - 15)};top:${px(ny - 15)}"></span>` : ""}
      <span class="v5f-dot" style="left:${px(nx - 9)};top:${px(ny - 9)}"></span>
      <span class="v5f-nl" style="${nx > 200 ? `right:${px(W - nx + 20)}` : `left:${px(nx + 20)}`};top:${px(ny - 10 + (moving && Math.abs(ty - ny) < 22 ? (ty < ny ? 14 : -14) : 0))}">${esc(t("Nu {t}", { t: deg(ctx, nowP.t) }) + (air.hum != null ? ` · ${ctx.fmt.num(air.hum, 0)} %` : ""))}</span>`;
  }
  const where = air.temp == null ? "" : air.temp > zhi ? t("over rart-zonen") : air.temp < zlo ? t("under rart-zonen") : t("inde i rart-zonen");
  const label = t("Komfortkort: {t} og {h}.", { t: deg(ctx, air.temp), h: air.hum != null ? `${ctx.fmt.num(air.hum, 0)} %` : "–" }) + (where ? " " + where : "");
  const stepper =
    id && target != null && on
      ? `<div class="v5f-step">
          <button class="v5f-btn cold" data-act="v5f-step" data-id="${esc(id)}" data-d="-1" aria-label="${esc(t("Koldere: sænk målet"))}">${ARROW("M5 12h14")}</button>
          <div class="v5f-tgt" aria-live="polite"><b>${esc(deg(ctx, target))}<span> ${esc(t("ønsket"))}</span></b><small class="${heat ? "warm" : where === t("inde i rart-zonen") ? "ok" : ""}">${esc(heat ? t("{name} varmer op", { name: ctx.name(id) }) : where ? t("Nu {w}", { w: where }) : climateWord(ctx, id))}</small></div>
          <button class="v5f-btn warm" data-act="v5f-step" data-id="${esc(id)}" data-d="1" aria-label="${esc(t("Varmere: hæv målet"))}">${ARROW("M12 5v14M5 12h14")}</button>
        </div>`
      : "";
  const kvalOk = KVAL.some((L) => air[L.k] != null);
  return `<div class="v5f-fade v5f-temp">
    <div class="v5f-map" role="img" aria-label="${esc(label)}">
      ${yTicks.map((v) => `<span class="v5f-yt" style="top:${px(Y(v) - 8)}">${v}°</span>`).join("")}
      <div class="v5f-bg"></div>
      <svg width="${W}" height="212" viewBox="0 0 ${W} 212" aria-hidden="true"><path d="${grid}" class="v5f-grid"/></svg>
      ${zone}
      <svg width="${W}" height="212" viewBox="0 0 ${W} 212" aria-hidden="true"><path class="v5f-draw" pathLength="1" d="${trailD}" fill="none" stroke="#8B6CFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" stroke-opacity=".65"/></svg>
      ${dots}${firstLbl}${now_}
      ${xTicks.map(([x, l, tr]) => `<span class="v5f-xt" style="left:${px(x)};transform:translateX(${tr})">${esc(l)}</span>`).join("")}
      ${id && target != null && on ? `<button class="v5f-tap" data-act="v5f-map" data-id="${esc(id)}" data-lo="${tLo}" data-hi="${tHi}" tabindex="-1" aria-hidden="true"></button>` : ""}
    </div>
    ${stepper}
    ${airTiles(ctx, air, "kl-tiles v5f-tiles", kvalOk && air.temp != null ? "v5f-view" : "")}
  </div>`;
}

/* ------------------------------------------------------------------ Luftkvalitet: today's curves */
function kvalView(ctx, room, air, hist, from) {
  const t = ctx.t;
  const now = Date.now();
  const W = 326;
  const lanes = KVAL.filter((L) => air[L.k] != null).slice(0, 3);
  if (!lanes.length) return "";
  const span = Math.max(HOUR, now - +from);
  const tx = (at) => 12 + ((at - +from) / span) * (W - 24);
  const cur = LF.cur[room.id] != null && LF.cur[room.id] < now ? LF.cur[room.id] : now;
  const top = (i) => i * 80;
  const series = lanes.map((L) => {
    const s = (hist?.[air.ids[L.k]] || []).filter((p) => p.t >= +from - HOUR);
    return s.concat([{ t: now, v: air[L.k] }]);
  });
  let svgs = "", heads = "", dots = "";
  lanes.forEach((L, i) => {
    const s = series[i], vals = s.map((p) => p.v).concat(L.ref != null ? [L.ref] : L.band || []);
    const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.12 || 1;
    const ly = (v) => top(i) + 70 - ((v - (lo - pad)) / (hi + pad - (lo - pad))) * 40;
    const d = s.map((p, k) => `${k ? "L" : "M"}${tx(Math.max(+from, p.t)).toFixed(1)} ${ly(p.v).toFixed(1)}`).join(" ");
    svgs += `<span class="v5f-lane" style="top:${top(i)}px"></span>`;
    if (L.band) svgs += `<span class="v5f-band" style="top:${px(ly(L.band[1]))};height:${px(ly(L.band[0]) - ly(L.band[1]))}"></span>`;
    heads += `<div class="v5f-lh" style="top:${top(i) + 4}px"><b>${esc(t(L.name))}</b><i class="${L.band ? "b" : "r"}"></i><small>${esc(t(L.refTxt))}</small><span></span><em>${esc(L.fmt(ctx, valueAt(s, cur)))}</em></div>`;
    const area = `${d} L${tx(now).toFixed(1)} ${top(i) + 70} L${tx(Math.max(+from, s[0].t)).toFixed(1)} ${top(i) + 70} Z`;
    dots += `<span class="v5f-cd" style="left:${px(tx(cur) - 6)};top:${px(ly(valueAt(s, cur)) - 6)};border-color:${L.color}"></span>`;
    L._paths = `${L.ref != null ? `<path d="M12 ${ly(L.ref).toFixed(1)}H314" class="v5f-ref"/>` : ""}<path class="v5f-area" d="${area}" fill="${L.color}" fill-opacity=".1"/><path class="v5f-draw" pathLength="1" d="${d}" fill="none" stroke="${L.color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="animation-delay:${i * 0.3}s"/>`;
  });
  const H = lanes.length * 80 - 4;
  const hours = [];
  for (let h = new Date(+from).getHours() + 4; h < 24; h += 4) {
    const at = new Date(+from).setHours(h, 0, 0, 0);
    if (at < now - 1.5 * HOUR) hours.push(`<span class="v5f-hr" style="left:${px(tx(at))};top:${H + 4}px">${String(h).padStart(2, "0")}</span>`);
  }
  hours.push(`<span class="v5f-hr" style="left:${px(tx(now) - 4)};top:${H + 4}px">${esc(t("nu"))}</span>`);
  const vals = Object.fromEntries(lanes.map((L, i) => [L.k, valueAt(series[i], cur)]));
  const g = airGrade(ctx, { ...air, ...vals });
  const isNow = cur >= now - 60e3;
  const prevOff = cur - HOUR < +from, nextOff = isNow;
  const hm = new Date(cur);
  const clock = ctx.fmt.time(hm);
  return `<div class="v5f-fade v5f-kval">
    <div class="v5f-chart" style="height:${H + 20}px" role="img" aria-label="${esc(t("Luftkvaliteten i dag. {when}: {what}", { when: isNow ? t("Nu") : t("Kl. {t}", { t: clock }), what: lanes.map((L) => `${t(L.name)} ${L.fmt(ctx, vals[L.k])}`).join(", ") }))}">
      ${svgs}
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${lanes.map((L) => L._paths).join("")}</svg>
      ${heads}
      <span class="v5f-cl" style="left:${px(tx(cur) - 1)};height:${H}px"></span>${dots}${hours.join("")}
      <button class="v5f-tap wide" data-act="v5f-cur" data-room="${esc(room.id)}" data-from="${+from}" style="height:${H}px" tabindex="-1" aria-hidden="true"></button>
    </div>
    <div class="v5f-step">
      <button class="v5f-btn nav" data-act="v5f-cur" data-room="${esc(room.id)}" data-d="-1" ${prevOff ? "disabled" : ""} aria-label="${esc(t("Tidligere i dag"))}">${ARROW("M15 6l-6 6 6 6")}</button>
      <div class="v5f-tgt" aria-live="polite"><b>${esc(isNow ? t("Nu") : t("kl. {t}", { t: clock }))}</b><small>${esc(g ? t("{g} luft", { g: gradeTxt(ctx, g) }) + (isNow ? " " + t("lige nu") : "") : "")}</small></div>
      <button class="v5f-btn nav" data-act="v5f-cur" data-room="${esc(room.id)}" data-d="1" ${nextOff ? "disabled" : ""} aria-label="${esc(t("Senere i dag"))}">${ARROW("M9 6l6 6-6 6")}</button>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ the layer */
export function layer(ctx, room, opts = {}) {
  const t = ctx.t;
  if (!room) return { html: "" };
  const air = roomAir(ctx, room);
  const cl = roomClimate(ctx, room);
  const id = cl?.main && ctx.hass.states[cl.main] && !["unavailable", "unknown"].includes(ctx.hass.states[cl.main].state) ? cl.main : null;
  if (!id && !hasAir(air)) return { html: "" };
  const hasTemp = air.temp != null;
  const hasKval = KVAL.some((L) => air[L.k] != null);
  let view = LF.view[room.id] || (hasTemp ? "temp" : "kval");
  if (view === "temp" && !hasTemp) view = "kval";
  if (view === "kval" && !hasKval) view = "temp";
  const from = dayFrom();
  const hist = airHistory(ctx, [air.ids.temp, air.ids.hum, air.ids.pm25, air.ids.voc, air.ids.co2], from);
  const g = airGrade(ctx, air);
  const target = id ? targetOf(ctx, id) : null;
  const word = id ? climateWord(ctx, id) : "";
  const status = [
    id && target != null && air.temp != null && Math.abs(target - air.temp) >= 0.2 && isHeating(ctx, id) ? `${word} ${deg(ctx, air.temp)} → ${deg(ctx, target)}` : id && target != null ? `${word} ${deg(ctx, target)}` : air.temp != null ? deg(ctx, air.temp) : "",
    g ? t("{g} luft", { g: gradeTxt(ctx, g) }).toLowerCase() : air.hum != null ? `${ctx.fmt.num(air.hum, 0)} % ${t("fugt")}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const sw =
    hasTemp && hasKval
      ? `<div class="v5f-sw" role="group" aria-label="${esc(t("Grafen viser"))}"><span class="v5f-knob${view === "kval" ? " r" : ""}"></span>
          <button data-act="v5f-view" data-room="${esc(room.id)}" data-v="temp" aria-pressed="${view === "temp"}">${THERMO}${esc(t("Temperatur"))}</button>
          <button data-act="v5f-view" data-room="${esc(room.id)}" data-v="kval" aria-pressed="${view === "kval"}">${WIND}${esc(t("Luftkvalitet"))}</button></div>`
      : "";
  const body = hist === undefined ? `<div class="v5f-wait"></div>` : view === "temp" ? tempView(ctx, room, air, cl, id, hist, from) : kvalView(ctx, room, air, hist, from);
  // The room's own climate things: thermostats, fans, humidifiers.
  const things = [...(cl?.ids || []), ...(cl?.fans || []), ...(cl?.humidifiers || [])].filter((x) => ctx.hass.states[x]).slice(0, 6);
  const tiles = things
    .map((x) => {
      const s = ctx.hass.states[x], d = x.split(".")[0];
      const sub = d === "climate" ? `${deg(ctx, Number(s.attributes?.current_temperature) || null)} → ${deg(ctx, targetOf(ctx, x))} · ${climateWord(ctx, x)}` : s.state === "on" ? t("Tændt") : s.state === "off" ? t("Slukket") : ctx.hass.formatEntityState?.(s) || s.state;
      const on = d === "climate" ? s.state !== "off" : s.state === "on";
      const act = d === "climate" ? `data-act="r5-open" data-k="klima"` : `data-act="v5f-toggle" data-id="${esc(x)}"`;
      return `<button class="v5f-thing${on ? " on" : ""} ${d}" ${act} aria-label="${esc(`${ctx.name(x)}: ${sub}`)}"><span class="v5f-ti">${d === "climate" ? THERMO : svg(d === "fan" ? "fan" : "drop")}</span><b>${esc(ctx.name(x))}</b><small>${esc(sub)}</small></button>`;
    })
    .join("");
  const wide = opts.layout === "wide";
  const html = `<section class="v5f${wide ? " wide" : ""}" data-room="${esc(room.id)}">
    <div class="v5f-head"><span class="v5f-ico">${THERMO}</span><span class="v5f-ht"><h2>${esc(t("Luft"))}</h2><span>${esc(status)}</span></span>
      <button class="v5f-more" data-act="r5-open" data-k="klima" aria-label="${esc(t("Mere om luft og varme i {room}", { room: room.name || "" }))}">${esc(t("Mere"))}${CHEV}</button></div>
    ${sw}
    ${body}
    ${tiles ? `<div class="v5f-sec">${esc(t("I rummet"))}</div><div class="v5f-things">${tiles}</div>` : ""}
  </section>`;
  return { html };
}

/* ------------------------------------------------------------------ acts */
const roomEl = (el) => el.closest(".v5f");
const acts = {
  "v5f-view": (el, e, ctx) => {
    const r = el.dataset.room || roomEl(el)?.dataset.room;
    if (!r) return;
    LF.view[r] = el.dataset.v;
    ctx.render();
  },
  "v5f-step": (el, e, ctx) => {
    const id = el.dataset.id, cur = targetOf(ctx, id);
    if (cur == null) return;
    setTarget(ctx, id, cur + Number(el.dataset.d) * stepOf(ctx, id), () => ctx.render());
    ctx.render();
  },
  "v5f-map": (el, e, ctx) => {
    const r = el.getBoundingClientRect();
    if (!r.height) return;
    const lo = Number(el.dataset.lo), hi = Number(el.dataset.hi);
    // The tap is at plot height (4–188 of 212): put the target there.
    const f = (e.clientY - r.top) / r.height;
    setTarget(ctx, el.dataset.id, hi - f * (hi - lo), () => ctx.render());
    ctx.render();
  },
  "v5f-cur": (el, e, ctx) => {
    const room = el.dataset.room;
    const now = Date.now();
    if (el.dataset.d) {
      const cur = LF.cur[room] ?? now;
      const base = new Date(cur);
      base.setMinutes(0, 0, 0);
      const next = Number(el.dataset.d) < 0 ? (+base === cur ? cur - HOUR : +base) : +base + HOUR;
      LF.cur[room] = next >= now ? null : next;
    } else {
      const r = el.getBoundingClientRect(), from = Number(el.dataset.from);
      const f = Math.max(0, Math.min(1, (e.clientX - r.left - 12) / Math.max(1, r.width - 24)));
      const at = from + f * (now - from);
      LF.cur[room] = at >= now - 5 * 60e3 ? null : Math.round(at / (5 * 60e3)) * 5 * 60e3;
    }
    ctx.render();
  },
  "v5f-toggle": (el, e, ctx) => ctx.call("homeassistant", "toggle", { entity_id: el.dataset.id }),
};

const css = `
.v5f { --v5f-acc: var(--ly-luft, #E4572E); background: var(--surface); color: var(--ink); border-radius: 24px; padding: 16px; display: flex; flex-direction: column; gap: 12px; box-shadow: var(--r5-card-shadow, 0 12px 30px -24px rgba(27,23,48,.5)); }
/* On the phone the card keeps the page's 16 px edges, as Lys, Lyd and Tryghed (the wide column has its own). */
.r5:not(.wide) .v5f { margin: 0 16px; }
.v5f-head { min-height: 44px; display: flex; align-items: center; gap: 10px; }
.v5f-ico { width: 36px; height: 36px; flex: none; border-radius: 12px; display: grid; place-items: center; background: color-mix(in srgb, var(--v5f-acc) 14%, var(--surface)); color: color-mix(in srgb, var(--v5f-acc) 80%, var(--ink)); }
.v5f-ico svg { width: 20px; height: 20px; }
.v5f-ht { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.v5f-ht h2 { margin: 0; font: 800 22px/24px var(--font-display); }
.v5f-ht span { font-size: 12.5px; line-height: 18px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5f-more { height: 44px; flex: none; border: 0; border-radius: 14px; background: var(--surface-2); padding: 0 10px 0 14px; display: flex; align-items: center; gap: 2px; font: inherit; font-size: 13px; font-weight: 800; color: var(--ink); cursor: pointer; }
.v5f-more svg { width: 18px; height: 18px; }
.v5f-sw { position: relative; height: 48px; box-sizing: border-box; padding: 2px; border-radius: 16px; background: var(--surface-2); display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px; }
.v5f-knob { position: absolute; top: 2px; bottom: 2px; left: 2px; width: calc(50% - 3px); border-radius: 14px; background: var(--surface); box-shadow: 0 2px 8px rgba(27,23,48,.12); transition: left .4s cubic-bezier(.3,.7,.3,1); }
.v5f-knob.r { left: calc(50% + 1px); }
.v5f-sw button { position: relative; height: 44px; border: 0; border-radius: 14px; background: transparent; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 0; font: inherit; font-size: 13.5px; font-weight: 800; color: var(--muted); cursor: pointer; }
.v5f-sw button[aria-pressed="true"] { color: var(--ink); }
.v5f-sw svg { width: 17px; height: 17px; }
.v5f-fade { animation: v5ffade .45s cubic-bezier(.2,.9,.3,1) both; display: flex; flex-direction: column; gap: 10px; }
.v5f-wait { height: 300px; border-radius: 16px; background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--ink) 5%, transparent), transparent); background-size: 200% 100%; animation: klwait 1.4s linear infinite; }
.v5f-map { position: relative; width: 326px; max-width: 100%; margin: 0 auto; height: 212px; flex: none; }
.v5f-map > svg { position: absolute; left: 0; top: 0; overflow: visible; }
.v5f-bg { position: absolute; left: 30px; top: 4px; width: 292px; height: 184px; border-radius: 14px; background: var(--surface-2); }
.v5f-grid { fill: none; stroke: var(--line); stroke-width: 1; }
.v5f-yt { position: absolute; left: 0; width: 24px; text-align: right; font-size: 11px; line-height: 16px; font-weight: 600; color: var(--muted); }
.v5f-xt { position: absolute; top: 194px; font-size: 11px; line-height: 16px; font-weight: 600; color: var(--muted); white-space: nowrap; }
.v5f-zone { position: absolute; border-radius: 18px; background: rgba(47,181,122,.16); box-shadow: inset 0 0 0 1.5px rgba(28,122,79,.35); transition: top .8s cubic-bezier(.4,0,.2,1), height .8s cubic-bezier(.4,0,.2,1); }
.v5f-zone span { position: absolute; right: 9px; top: 6px; font-size: 11px; line-height: 14px; font-weight: 700; color: color-mix(in srgb, #14563A 75%, var(--ink)); }
.v5f-draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: v5fdraw 1.8s cubic-bezier(.4,0,.2,1) .15s forwards; }
.v5f-area { animation: v5ffadein 1.2s ease .9s both; }
.v5f-tdot { position: absolute; width: 6px; height: 6px; border-radius: 50%; background: #8B6CFF; opacity: .7; }
.v5f-tlbl { position: absolute; font-size: 11px; line-height: 14px; font-weight: 700; color: var(--muted); white-space: nowrap; }
.v5f-conn { position: absolute; width: 0; border-left: 2px dashed; transition: top .8s, height .8s; }
.v5f-ring { position: absolute; box-sizing: border-box; width: 24px; height: 24px; border-radius: 50%; border: 2.5px dashed; background: color-mix(in srgb, var(--surface) 70%, transparent); transition: top .8s cubic-bezier(.4,0,.2,1); }
.v5f-tl, .v5f-nl { position: absolute; padding: 2px 8px; border-radius: 10px; background: var(--surface); box-shadow: 0 1px 4px rgba(27,23,48,.16); font-size: 12px; line-height: 16px; font-weight: 700; white-space: nowrap; transition: top .8s cubic-bezier(.4,0,.2,1); }
.v5f-nl { color: var(--ink); }
.v5f-halo { position: absolute; width: 40px; height: 40px; border-radius: 50%; background: rgba(47,181,122,.22); }
.v5f-halo.warm { background: rgba(255,181,71,.55); animation: v5fwarm 3.6s ease-in-out infinite; }
.v5f-good { position: absolute; box-sizing: border-box; width: 30px; height: 30px; border-radius: 50%; border: 3px solid #2FB57A; }
.v5f-good.ok { border-color: #F0A93A; } .v5f-good.bad { border-color: #EE6F5B; }
.v5f-dot { position: absolute; box-sizing: border-box; width: 18px; height: 18px; border-radius: 50%; background: #6250D6; border: 3px solid var(--surface); box-shadow: 0 2px 6px rgba(27,23,48,.3); }
.v5f-tap { position: absolute; left: 30px; top: 4px; width: 292px; height: 184px; border: 0; padding: 0; margin: 0; background: transparent; border-radius: 14px; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.v5f-tap.wide { left: 0; top: 0; width: 100%; }
.v5f-step { display: flex; align-items: center; gap: 10px; min-height: 48px; }
.v5f-btn { width: 48px; height: 48px; flex: none; border: 0; border-radius: 14px; display: grid; place-items: center; padding: 0; cursor: pointer; transition: transform .15s; }
.v5f-btn:active { transform: scale(.96); }
.v5f-btn svg { width: 22px; height: 22px; }
.v5f-btn.cold { background: color-mix(in srgb, #2A78D6 13%, var(--surface)); color: color-mix(in srgb, #1F64B8 85%, var(--ink)); }
.v5f-btn.warm { background: color-mix(in srgb, #FF8A3D 15%, var(--surface)); color: color-mix(in srgb, #C2410C 85%, var(--ink)); }
.v5f-btn.nav { background: var(--surface-2); color: var(--ink); } .v5f-btn.nav:disabled { color: var(--line); cursor: default; }
.v5f-tgt { flex: 1; min-width: 0; text-align: center; }
.v5f-tgt b { display: block; font: 800 26px/30px var(--font-display); }
.v5f-tgt b span { font: 600 13px var(--font-body, inherit); color: var(--muted); }
.v5f-tgt small { display: block; font-size: 12px; line-height: 16px; font-weight: 700; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5f-tgt small.warm { color: color-mix(in srgb, #9A3412 80%, var(--ink)); } .v5f-tgt small.ok { color: color-mix(in srgb, #1C7A4F 80%, var(--ink)); }
.v5f-tiles .kl-tile { padding: 8px 4px; min-height: 60px; }
.v5f-chart { position: relative; width: 326px; max-width: 100%; margin: 0 auto; }
.v5f-chart > svg { position: absolute; left: 0; top: 0; overflow: visible; }
.v5f-lane { position: absolute; left: 0; right: 0; height: 76px; border-radius: 14px; background: var(--surface-2); }
.v5f-band { position: absolute; left: 12px; right: 12px; background: rgba(47,181,122,.14); }
.v5f-ref { fill: none; stroke: var(--muted); stroke-width: 1; stroke-dasharray: 3 4; opacity: .7; }
.v5f-lh { position: absolute; left: 10px; right: 10px; height: 22px; display: flex; align-items: center; gap: 6px; white-space: nowrap; pointer-events: none; }
.v5f-lh b { font-size: 12.5px; font-weight: 800; } .v5f-lh small { font-size: 11px; font-weight: 700; color: var(--muted); } .v5f-lh span { flex: 1; }
.v5f-lh i.r { width: 14px; height: 0; border-top: 1.5px dashed var(--muted); margin-left: 4px; } .v5f-lh i.b { width: 12px; height: 9px; border-radius: 2px; background: rgba(47,181,122,.3); margin-left: 4px; }
.v5f-lh em { font: 800 17px/22px var(--font-display); font-style: normal; }
.v5f-cl { position: absolute; top: 0; width: 0; border-left: 2px solid color-mix(in srgb, var(--ink) 28%, transparent); transition: left .6s cubic-bezier(.4,0,.2,1); pointer-events: none; }
.v5f-cd { position: absolute; box-sizing: border-box; width: 12px; height: 12px; border-radius: 50%; background: var(--surface); border: 3px solid; box-shadow: 0 1px 4px rgba(27,23,48,.25); transition: left .6s cubic-bezier(.4,0,.2,1), top .6s cubic-bezier(.4,0,.2,1); pointer-events: none; }
.v5f-hr { position: absolute; font-size: 11px; line-height: 16px; font-weight: 600; color: var(--muted); transform: translateX(-50%); }
.v5f-sec { font-size: 11.5px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; color: var(--muted); margin-top: 2px; }
.v5f-things { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.v5f-thing { border: 0; border-radius: 18px; padding: 10px; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; font: inherit; color: var(--ink); background: var(--surface-2); cursor: pointer; min-height: 68px; min-width: 0; transition: transform .15s, background .4s; }
.v5f-thing:active { transform: scale(.97); }
.v5f-thing.on.climate { background: color-mix(in srgb, #E4572E 10%, var(--surface)); } .v5f-thing.on:not(.climate) { background: color-mix(in srgb, #1F64B8 10%, var(--surface)); }
.v5f-ti { width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center; background: var(--muted); color: #fff; }
.v5f-thing.on.climate .v5f-ti { background: #E4572E; } .v5f-thing.on:not(.climate) .v5f-ti { background: #1F64B8; }
.v5f-ti svg, .v5f-ti .ic { width: 17px; height: 17px; }
.v5f-thing b { font-size: 14px; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5f-thing small { font-size: 12px; color: var(--muted); max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5f.wide .v5f-things { grid-template-columns: repeat(3, minmax(0, 1fr)); }
@keyframes v5ffade { from { opacity: 0; transform: translateY(6px); } }
@keyframes v5ffadein { from { opacity: 0; } }
@keyframes v5fdraw { to { stroke-dashoffset: 0; } }
@keyframes v5fwarm { 0%, 100% { transform: scale(1); opacity: .55; } 50% { transform: scale(1.4); opacity: .1; } }
@media (prefers-reduced-motion: reduce) { .v5f-fade, .v5f-area, .v5f-halo.warm, .v5f-wait { animation: none; } .v5f-draw { animation: none; stroke-dashoffset: 0; } .v5f-knob, .v5f-zone, .v5f-conn, .v5f-ring, .v5f-cl, .v5f-cd { transition: none; } }
`;

const en = {
  Luft: "Air",
  Rart: "Comfy",
  tørt: "dry",
  fugtigt: "humid",
  nu: "now",
  "kl. {h}": "{h}:00",
  "Nu {t}": "Now {t}",
  "over rart-zonen": "above the comfy zone",
  "under rart-zonen": "below the comfy zone",
  "inde i rart-zonen": "inside the comfy zone",
  "Komfortkort: {t} og {h}.": "Comfort map: {t} and {h}.",
  "Koldere: sænk målet": "Cooler: lower the target",
  "Varmere: hæv målet": "Warmer: raise the target",
  ønsket: "wanted",
  "{name} varmer op": "{name} is heating up",
  "Nu {w}": "Now {w}",
  "WHO-grænse 15": "WHO limit 15",
  "100 = normalt": "100 = normal",
  "1000 = luft ud": "1000 = air out",
  "rart 40–60 %": "comfy 40–60 %",
  "PM2,5": "PM2.5",
  "VOC-indeks": "VOC index",
  Fugt: "Humidity",
  "Luftkvaliteten i dag. {when}: {what}": "Air quality today. {when}: {what}",
  Nu: "Now",
  "Kl. {t}": "At {t}",
  "kl. {t}": "at {t}",
  "Tidligere i dag": "Earlier today",
  "Senere i dag": "Later today",
  "{g} luft": "{g} air",
  "lige nu": "right now",
  fugt: "humidity",
  "Grafen viser": "The chart shows",
  Temperatur: "Temperature",
  Luftkvalitet: "Air quality",
  Tændt: "On",
  Slukket: "Off",
  "Mere om luft og varme i {room}": "More about air and heat in {room}",
  Mere: "More",
  "I rummet": "In the room",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
layer = own("r5-luft", layer);

export default { id: "r5-luft", views: {}, acts, inputs: {}, css, en };
