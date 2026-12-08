/* Hverdagsro – Klima: the room's climate sheet (0.32.0, owner: Agent 3), the prototype Klima.dc.html.
   A dial with the thermostat's target (− / +, climate.set_temperature) and its hvac_modes as chips, "Nu {current}°",
   today's temperature and humidity curves (recorder history) and the air quality tiles. Without a thermostat the sheet
   shows the air alone. Everything from the room's own entities (hv-roomkit.js roomClimate / roomAir).

   openKlima(ctx, room)                 → the sheet ({ el, bg, close }), or null when the room has neither
   Shared with the Luft layer (hv-r5-luft.js):
   airGrade(ctx, air)                   → "good" | "ok" | "bad" | null (PM2.5 < 12, VOC < 150, CO2 < 1000, humidity 40–60)
   airHistory(ctx, ids, from)           → { id: [{ t (ms), v }] } since from (5 min cache), undefined while loading
   valueAt(series, t)                   → the value at t (straight between samples)
   targetOf(ctx, id) / setTarget(ctx, id, t, after) → the thermostat's target, at once while a change is on its way
   deg(ctx, v)                          → "21,4°" */
import { esc, morph } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { roomAir, roomClimate, findRoom, meta } from "./hv-roomkit.js";
import { swipeToClose } from "./hv-energy.js";
import { own } from "./hv-text.js";

const BAD = new Set(["unavailable", "unknown", ""]);
const num = (v) => {
  const n = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const roomOf = (ctx, room) => {
  const r = room && typeof room === "object" ? room : findRoom(ctx, room);
  return r ? meta(ctx, r) : null;
};
export const deg = (ctx, v) => (v == null ? "–" : `${ctx.fmt.num(v, Math.abs(v % 1) > 0.04 ? 1 : 0)}°`);

/* ------------------------------------------------------------------ the air */
export function airGrade(ctx, air) {
  const w = [];
  const unit = (k) => String(ctx.hass?.states?.[air.ids?.[k]]?.attributes?.unit_of_measurement || "");
  if (air.pm25 != null) w.push(air.pm25 < 12 ? 0 : air.pm25 < 35 ? 1 : 2);
  if (air.voc != null) {
    const u = unit("voc");
    // An index (Sensirion, IKEA: 100 = normal), µg/m³ or ppb.
    const [a, b] = /µg|ug/i.test(u) ? [300, 1000] : /ppb/i.test(u) ? [220, 660] : /ppm/i.test(u) ? [0.22, 0.66] : [150, 250];
    w.push(air.voc < a ? 0 : air.voc < b ? 1 : 2);
  }
  if (air.co2 != null) w.push(air.co2 < 1000 ? 0 : air.co2 < 1400 ? 1 : 2);
  if (air.hum != null) w.push(air.hum >= 40 && air.hum <= 60 ? 0 : air.hum >= 30 && air.hum <= 70 ? 1 : 2);
  return w.length ? ["good", "ok", "bad"][Math.max(...w)] : null;
}
export const gradeTxt = (ctx, g) => ({ good: ctx.t("God"), ok: ctx.t("Okay"), bad: ctx.t("Dårlig") })[g] || "";

/* Today's history of a few entities. Sensors as plain values; a thermostat as its current_temperature. */
export function airHistory(ctx, ids, from) {
  const list = [...new Set((ids || []).filter(Boolean))].sort();
  if (!list.length) return {};
  const start = new Date(from);
  const key = `kl-hist:${list.join(",")}:${start.toISOString().slice(0, 13)}`;
  const raw = ctx.load(
    key,
    async () => {
      const sensors = list.filter((id) => !id.startsWith("climate.")), climates = list.filter((id) => id.startsWith("climate."));
      const ask = (entity_ids, attrs) =>
        entity_ids.length
          ? ctx.hass.callWS({ type: "history/history_during_period", start_time: start.toISOString(), end_time: new Date().toISOString(), entity_ids, minimal_response: !attrs, no_attributes: !attrs, significant_changes_only: false }).catch(() => ({}))
          : {};
      const [a, b] = await Promise.all([ask(sensors, false), ask(climates, true)]);
      return { ...(a || {}), ...(b || {}) };
    },
    300000
  );
  if (raw === undefined) return undefined;
  const out = {};
  for (const id of list) {
    const rows = Array.isArray(raw?.[id]) ? raw[id] : [];
    let last = null;
    out[id] = rows
      .map((x) => {
        const when = x.lu ?? x.lc ?? x.last_updated ?? x.last_changed;
        const t = typeof when === "number" ? (when < 1e11 ? when * 1000 : when) : Date.parse(when);
        let v;
        if (id.startsWith("climate.")) {
          const a = x.a ?? x.attributes;
          v = a ? num(a.current_temperature) : last;
          if (v != null) last = v;
        } else v = BAD.has(String(x.s ?? x.state)) ? null : num(x.s ?? x.state);
        return { t, v };
      })
      .filter((p) => Number.isFinite(p.t) && p.v != null);
  }
  return out;
}
export function valueAt(series, t) {
  if (!series || !series.length) return null;
  if (t <= series[0].t) return series[0].v;
  for (let i = 1; i < series.length; i++) {
    if (t <= series[i].t) {
      const p = series[i - 1], q = series[i];
      return q.t === p.t ? q.v : p.v + ((q.v - p.v) * (t - p.t)) / (q.t - p.t);
    }
  }
  return series[series.length - 1].v;
}

/* ------------------------------------------------------------------ the thermostat */
const KL = { pending: {}, timers: {}, sel: {} };
export function targetOf(ctx, id) {
  const p = KL.pending[id];
  if (p && Date.now() - p.at < 8000) return p.t;
  return num(ctx.hass?.states?.[id]?.attributes?.temperature);
}
export function stepOf(ctx, id) {
  const s = num(ctx.hass?.states?.[id]?.attributes?.target_temp_step);
  return s && s > 0 ? s : 0.5;
}
/* Change the target at once on screen; the call goes after a short pause (several taps are one call). */
export function setTarget(ctx, id, t, after) {
  const a = ctx.hass?.states?.[id]?.attributes || {};
  const lo = num(a.min_temp) ?? 5, hi = num(a.max_temp) ?? 35, step = stepOf(ctx, id);
  const v = Math.max(lo, Math.min(hi, Math.round(t / step) * step));
  KL.pending[id] = { t: v, at: Date.now() };
  clearTimeout(KL.timers[id]);
  KL.timers[id] = setTimeout(() => {
    ctx.call("climate", "set_temperature", { entity_id: id, temperature: v }).then(() => after?.());
  }, 500);
  return v;
}
export const isHeating = (ctx, id) => {
  const s = ctx.hass?.states?.[id];
  if (!s || s.state === "off") return false;
  const act = s.attributes?.hvac_action;
  if (act) return act === "heating" || act === "preheating";
  const cur = num(s.attributes?.current_temperature), t = targetOf(ctx, id);
  return s.state === "heat" && cur != null && t != null && t > cur + 0.1;
};
export function climateWord(ctx, id) {
  const s = ctx.hass?.states?.[id];
  if (!s || s.state === "off") return ctx.t("Slukket");
  const act = s.attributes?.hvac_action;
  if (act === "cooling") return ctx.t("Køler");
  if (act === "drying") return ctx.t("Affugter");
  if (isHeating(ctx, id)) return ctx.t("Varmer op");
  return ctx.t("Holder");
}
const MODE_NAME = { heat: "Varme", cool: "Køl", heat_cool: "Auto", auto: "Auto", dry: "Affugt", fan_only: "Blæser", off: "Slukket" };

/* ------------------------------------------------------------------ the sheet */
function curves(ctx, room, air) {
  const now = Date.now();
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const tid = air.ids.temp, hid = air.ids.hum;
  const hist = airHistory(ctx, [tid, hid], from);
  if (hist === undefined) return `<div class="kl-today"><div class="kl-th"><b>${esc(ctx.t("I dag"))}</b></div><div class="kl-wait"></div></div>`;
  const T = (hist[tid] || []).concat(air.temp != null ? [{ t: now, v: air.temp }] : []);
  const H = hid && hid !== tid ? (hist[hid] || []).concat(air.hum != null ? [{ t: now, v: air.hum }] : []) : [];
  if (T.length < 2 && H.length < 2) return "";
  const W = 326, HT = 90, x = (t) => ((t - +from) / (now - +from)) * W;
  const path = (s, lo, hi) =>
    s
      .map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${(84 - ((p.v - lo) / (hi - lo || 1)) * 74).toFixed(1)}`)
      .join(" ");
  const tv = T.map((p) => p.v), hv = H.map((p) => p.v);
  const tLo = Math.min(...tv) - 0.3, tHi = Math.max(...tv) + 0.3, hLo = Math.min(...hv) - 2, hHi = Math.max(...hv) + 2;
  const lastT = T[T.length - 1];
  const ticks = [0, 6, 12, 18].map((h) => {
    const t = +from + h * 3600e3;
    return t < now - 3600e3 ? `<span style="left:${((x(t) / W) * 100).toFixed(1)}%">${String(h).padStart(2, "0")}</span>` : "";
  });
  return `<div class="kl-today">
    <div class="kl-th"><b>${esc(ctx.t("I dag"))}</b><span>${esc(H.length > 1 ? ctx.t("temperatur og fugt") : ctx.t("temperatur"))}</span></div>
    <svg viewBox="0 0 ${W} ${HT}" preserveAspectRatio="none" aria-label="${esc(ctx.t("Temperaturen i dag"))}" role="img">
      <path d="M0 89 H${W}" class="kl-base"/>
      ${T.length > 1 ? `<path class="kl-line" pathLength="1" d="${path(T, tLo, tHi)}" fill="none" stroke="#E4572E" stroke-width="3" stroke-linecap="round" vector-effect="non-scaling-stroke"/>` : ""}
      ${H.length > 1 ? `<path class="kl-line" pathLength="1" d="${path(H, hLo, hHi)}" fill="none" stroke="#2A78D6" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="4 5" vector-effect="non-scaling-stroke" style="animation-delay:.3s"/>` : ""}
      ${lastT ? `<circle cx="${x(lastT.t).toFixed(1)}" cy="${(84 - ((lastT.v - tLo) / (tHi - tLo || 1)) * 74).toFixed(1)}" r="4" fill="#E4572E"/>` : ""}
    </svg>
    <div class="kl-ax">${ticks.join("")}<span style="right:0">${esc(ctx.t("nu"))}</span></div>
  </div>`;
}

export function airTiles(ctx, air, cls = "kl-tiles", act = "") {
  const g = airGrade(ctx, air);
  const tiles = [];
  if (air.hum != null) tiles.push(["blue", `${ctx.fmt.num(air.hum, 0)} %`, ctx.t("Fugt")]);
  if (g) tiles.push([g === "good" ? "green" : g === "ok" ? "amber" : "red", gradeTxt(ctx, g), ctx.t("Luftkvalitet"), true]);
  if (air.pm25 != null) tiles.push([air.pm25 < 12 ? "green" : air.pm25 < 35 ? "amber" : "red", `${ctx.fmt.num(air.pm25, 0)}`, ctx.t("PM2,5")]);
  else if (air.co2 != null) tiles.push([air.co2 < 1000 ? "green" : "amber", `${ctx.fmt.num(air.co2, 0)}`, "CO₂ ppm"]);
  else if (air.voc != null) tiles.push(["green", `${ctx.fmt.num(air.voc, 0)}`, ctx.t("VOC")]);
  if (!tiles.length) return "";
  const tag = act ? "button" : "div";
  return `<div class="${cls}">${tiles
    .slice(0, 3)
    .map(([c, v, l, dot]) => `<${tag} class="kl-tile ${c}"${act ? ` data-act="${act}" data-v="kval" aria-label="${esc(`${l}: ${v}`)}"` : ""}><b>${dot ? '<i class="kl-dot"></i>' : ""}${esc(v)}</b><span>${esc(l)}</span></${tag}>`)
    .join("")}</div>`;
}

function dialHtml(ctx, id) {
  const s = ctx.hass.states[id];
  const a = s.attributes || {};
  const t = targetOf(ctx, id), cur = num(a.current_temperature);
  const on = s.state !== "off";
  const lo = Math.max(num(a.min_temp) ?? 7, Math.min(15, (t ?? 20) - 5)), hi = Math.min(num(a.max_temp) ?? 30, Math.max(28, (t ?? 20) + 5));
  const len = t == null || !on ? 0 : Math.round(((t - lo) / (hi - lo)) * 434);
  const heat = isHeating(ctx, id);
  const wave = (x, y, d) => `<path class="kl-heat" d="M${x} ${y} q-6 -8 0 -16 q6 -8 0 -16" fill="none" stroke="#E4572E" stroke-width="3" stroke-linecap="round" style="animation-delay:${d}s"/>`;
  return `<div class="kl-dial${heat ? "" : " still"}">
    <svg viewBox="0 0 230 230" aria-hidden="true">
      <circle cx="115" cy="115" r="92" fill="none" class="kl-track" stroke-width="16" stroke-linecap="round" stroke-dasharray="434 578" transform="rotate(135 115 115)"/>
      <circle class="kl-arc" cx="115" cy="115" r="92" fill="none" stroke="url(#klg)" stroke-width="16" stroke-linecap="round" stroke-dasharray="${len} 578" transform="rotate(135 115 115)"/>
      <defs><linearGradient id="klg" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#F59E0B"/><stop offset="1" stop-color="#E4572E"/></linearGradient></defs>
      ${wave(95, 190, 0)}${wave(115, 194, 0.8)}${wave(135, 190, 1.6)}
    </svg>
    <div class="kl-mid" aria-live="polite"><span class="kl-mode">${esc(climateWord(ctx, id))}</span><b>${t == null ? "–" : esc(deg(ctx, t))}</b><span>${esc(ctx.t("Nu {t}", { t: deg(ctx, cur) }))}</span></div>
    ${t != null && on ? `<button class="kl-pm minus" data-act="kl-step" data-id="${esc(id)}" data-d="-1" aria-label="${esc(ctx.t("Koldere"))}">−</button><button class="kl-pm plus" data-act="kl-step" data-id="${esc(id)}" data-d="1" aria-label="${esc(ctx.t("Varmere"))}">+</button>` : ""}
  </div>`;
}

function klimaHtml(ctx, room) {
  const r = roomOf(ctx, room);
  if (!r) return "";
  const c = roomClimate(ctx, r);
  const air = roomAir(ctx, r);
  const ids = (c?.ids || []).filter((id) => ctx.hass.states[id]);
  const id = ids.includes(KL.sel[r.id]) ? KL.sel[r.id] : c?.main && ctx.hass.states[c.main] ? c.main : ids[0] || null;
  const s = id && ctx.hass.states[id];
  const pick = ids.length > 1 ? `<div class="kl-seg kl-pick" role="group">${ids.map((x) => `<button data-act="kl-pick" data-room="${esc(r.id)}" data-id="${esc(x)}" aria-pressed="${x === id}">${esc(ctx.name(x))}</button>`).join("")}</div>` : "";
  const modes = s ? (s.attributes?.hvac_modes || []).filter((m) => MODE_NAME[m]) : [];
  const seg = modes.length > 1 ? `<div class="kl-seg" role="group" aria-label="${esc(ctx.t("Tilstand"))}" style="--n:${modes.length}">${modes.map((m) => `<button data-act="kl-mode" data-id="${esc(id)}" data-v="${esc(m)}" aria-pressed="${s.state === m}">${esc(ctx.t(MODE_NAME[m]))}</button>`).join("")}</div>` : "";
  const unavailable = s && BAD.has(s.state);
  const nowOnly = !s || unavailable ? `<div class="kl-now"><span>${esc(ctx.t("Nu"))}</span><b>${esc(deg(ctx, air.temp))}</b>${unavailable ? `<em>${esc(ctx.t("{name} svarer ikke", { name: ctx.name(id) }))}</em>` : ""}</div>` : "";
  // "Soveværelse · radiator", not "Soveværelse · Soveværelse radiator".
  let dn = s ? ctx.name(id) : "";
  if (dn && r.name && dn.toLowerCase().startsWith(r.name.toLowerCase()) && dn.length > r.name.length + 1) dn = dn.slice(r.name.length).trim();
  const eye = [r.name, dn].filter(Boolean).join(" · ");
  return `<div class="ep-grab kl-grab"><span aria-hidden="true"></span></div>
    <div class="kl-head"><div><div class="kl-eye">${esc(eye)}</div><h2>${esc(ctx.t("Luften"))}</h2></div><button class="ep-x" data-close aria-label="${esc(ctx.t("Luk"))}">${svg("x")}</button></div>
    ${pick}
    ${s && !unavailable ? dialHtml(ctx, id) + seg : nowOnly}
    ${curves(ctx, r, air)}
    ${airTiles(ctx, air)}`;
}

/* The room's climate sheet; null when the room has neither a thermostat nor air sensors. */
export function openKlima(ctx, room) {
  const r = roomOf(ctx, room);
  if (!r) return null;
  const c = roomClimate(ctx, r), air = roomAir(ctx, r);
  if (!c?.ids?.length && air.temp == null && air.hum == null && air.pm25 == null && air.voc == null && air.co2 == null) return null;
  const s = ctx.sheet(`<div class="kl" data-room="${esc(r.id)}">${klimaHtml(ctx, r)}</div>`, { cls: "kl-sheet" });
  const root = s.el.querySelector(".kl");
  swipeToClose(s, root.querySelector(".kl-grab"));
  // The thermostat answers and the history arrives: draw again while the sheet is open.
  const timer = setInterval(() => (root.isConnected ? morph(root, klimaHtml(ctx, r)) : clearInterval(timer)), 3000);
  return s;
}
const repaint = (ctx, el) => {
  const root = el.closest(".kl");
  if (root?.isConnected) morph(root, klimaHtml(ctx, root.dataset.room));
};

const acts = {
  "kl-step": (el, e, ctx) => {
    const id = el.dataset.id, cur = targetOf(ctx, id);
    if (cur == null) return;
    setTarget(ctx, id, cur + Number(el.dataset.d) * stepOf(ctx, id), () => repaint(ctx, el));
    repaint(ctx, el);
  },
  "kl-mode": async (el, e, ctx) => {
    await ctx.call("climate", "set_hvac_mode", { entity_id: el.dataset.id, hvac_mode: el.dataset.v });
    repaint(ctx, el);
  },
  "kl-pick": (el, e, ctx) => {
    KL.sel[el.dataset.room] = el.dataset.id;
    repaint(ctx, el);
  },
};

const css = `
.sheet.kl-sheet { width: min(520px, 100%); padding-top: 8px; }
.kl { display: flex; flex-direction: column; gap: 14px; color: var(--ink); }
.kl-head { display: flex; align-items: center; gap: 12px; }
.kl-head > div { flex: 1; min-width: 0; }
.kl-eye { font-size: 12px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: color-mix(in srgb, #E4572E 80%, var(--ink)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kl-head h2 { margin: 2px 0 0; font: 800 26px/1.1 var(--font-display); }
.kl-dial { position: relative; height: 250px; border-radius: 24px; background: radial-gradient(90% 80% at 50% 90%, color-mix(in srgb, #FFB38A 45%, var(--surface)), color-mix(in srgb, #FFE9DC 35%, var(--surface)) 70%); display: grid; place-items: center; }
.kl-dial svg { width: 230px; height: 230px; }
.kl-track { stroke: color-mix(in srgb, #F6D6BF 70%, var(--surface)); }
.kl-arc { transition: stroke-dasharray .4s cubic-bezier(.2,.9,.3,1); }
.kl-heat { animation: klheat 2.4s ease-in-out infinite; transform-box: fill-box; }
.kl-dial.still .kl-heat { animation: none; opacity: 0; }
.kl-mid { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding-bottom: 26px; pointer-events: none; }
.kl-mid span { font-size: 13px; font-weight: 700; color: color-mix(in srgb, #8A4B2A 75%, var(--ink)); }
.kl-mid .kl-mode { font-size: 12px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; }
.kl-mid b { font: 800 58px/1 var(--font-display); }
.kl-pm { position: absolute; bottom: 14px; width: 52px; height: 52px; border: 0; border-radius: 26px; background: var(--surface); color: var(--ink); font: 700 26px/1 var(--font-body, inherit); box-shadow: 0 6px 16px -8px rgba(138,75,42,.5); cursor: pointer; transition: transform .15s; }
.kl-pm:active { transform: scale(.94); }
.kl-pm.minus { left: 14px; } .kl-pm.plus { right: 14px; }
.kl-seg { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 4px; padding: 4px; border-radius: 16px; background: var(--surface-2); }
.kl-pick { display: flex; overflow-x: auto; }
.kl-seg button { min-height: 40px; border: 0; border-radius: 12px; font: inherit; font-weight: 800; font-size: 14px; background: transparent; color: var(--muted); cursor: pointer; transition: all .2s; padding: 0 12px; }
.kl-seg button[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 2px 8px rgba(27,23,48,.12); }
.kl-now { display: flex; flex-direction: column; align-items: center; padding: 18px; border-radius: 24px; background: var(--surface-2); }
.kl-now span { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
.kl-now b { font: 800 52px/1 var(--font-display); } .kl-now em { font-style: normal; font-size: 12.5px; color: var(--muted); margin-top: 4px; }
.kl-today { border-radius: 22px; background: var(--surface-2); padding: 14px; display: flex; flex-direction: column; gap: 8px; }
.kl-th { display: flex; justify-content: space-between; align-items: baseline; } .kl-th b { font-size: 15px; } .kl-th span { font-size: 12px; font-weight: 700; color: var(--muted); }
.kl-today svg { width: 100%; height: 90px; overflow: visible; }
.kl-base { stroke: var(--line); }
.kl-wait { height: 90px; border-radius: 12px; background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--ink) 5%, transparent), transparent); background-size: 200% 100%; animation: klwait 1.4s linear infinite; }
.kl-line { stroke-dasharray: 1; stroke-dashoffset: 1; animation: klline 1.4s ease-out forwards; }
.kl-ax { position: relative; height: 14px; font-size: 11px; font-weight: 700; color: var(--muted); }
.kl-ax span { position: absolute; top: 0; }
.kl-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); grid-auto-flow: column; gap: 8px; }
.kl-tile { border: 0; border-radius: 18px; padding: 12px 6px; text-align: center; font: inherit; color: var(--ink); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; }
.kl-tile b { font-size: 18px; display: flex; align-items: center; gap: 5px; } .kl-tile span { font-size: 11.5px; font-weight: 700; }
.kl-tile.blue { background: color-mix(in srgb, #2A78D6 12%, var(--surface)); } .kl-tile.blue span { color: color-mix(in srgb, #22508F 70%, var(--ink)); }
.kl-tile.green { background: color-mix(in srgb, #2FB57A 13%, var(--surface)); } .kl-tile.green span { color: color-mix(in srgb, #1C6B48 70%, var(--ink)); }
.kl-tile.amber { background: color-mix(in srgb, #F0A93A 16%, var(--surface)); } .kl-tile.amber span { color: color-mix(in srgb, #7A4A00 70%, var(--ink)); }
.kl-tile.red { background: color-mix(in srgb, #EE6F5B 16%, var(--surface)); } .kl-tile.red span { color: color-mix(in srgb, #9A3412 70%, var(--ink)); }
button.kl-tile { cursor: pointer; transition: transform .15s; } button.kl-tile:active { transform: scale(.96); }
.kl-dot { width: 11px; height: 11px; flex: none; border-radius: 50%; box-sizing: border-box; border: 3px solid #2FB57A; }
.kl-tile.amber .kl-dot { border-color: #F0A93A; } .kl-tile.red .kl-dot { border-color: #EE6F5B; }
@keyframes klheat { 0% { opacity: 0; transform: translateY(6px); } 50% { opacity: .9; } 100% { opacity: 0; transform: translateY(-14px); } }
@keyframes klline { to { stroke-dashoffset: 0; } }
@keyframes klwait { to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) { .kl-heat { animation: none; opacity: .6; } .kl-dial.still .kl-heat { opacity: 0; } .kl-line { animation: none; stroke-dashoffset: 0; } .kl-arc { transition: none; } .kl-wait { animation: none; } }
`;

const en = {
  God: "Good",
  Okay: "Fair",
  Dårlig: "Poor",
  Slukket: "Off",
  Køler: "Cooling",
  Affugter: "Drying",
  "Varmer op": "Heating up",
  Holder: "Holding",
  Varme: "Heat",
  Køl: "Cool",
  Auto: "Auto",
  Affugt: "Dry",
  Blæser: "Fan",
  "I dag": "Today",
  "temperatur og fugt": "temperature and humidity",
  temperatur: "temperature",
  "Temperaturen i dag": "The temperature today",
  nu: "now",
  Fugt: "Humidity",
  Luftkvalitet: "Air quality",
  VOC: "VOC",
  "Nu {t}": "Now {t}",
  Koldere: "Cooler",
  Varmere: "Warmer",
  Tilstand: "Mode",
  Nu: "Now",
  "{name} svarer ikke": "{name} does not answer",
  Luften: "The air",
  Luk: "Close",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
klimaHtml = own("klima", klimaHtml);
airTiles = own("klima", airTiles);
climateWord = own("klima", climateWord);

export default { id: "klima", views: {}, acts, inputs: {}, css, en };
