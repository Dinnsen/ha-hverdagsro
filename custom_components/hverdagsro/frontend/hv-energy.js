/* Hverdagsro – electricity and cars: the strip under the sky (the prototype's buildStatus) and the car popup
   (carSheet with the price clock and EV Planner's charging box).
   Prices come from the price sensor in the settings (Energi Data Service, Nord Pool …) or from EV Planner.
   The cars come from EV Planner: its websocket (ev_planner/subscribe, vehicle_set) when it is installed, otherwise
   its entities (sensor.<car>_status with soc/target_soc, select.<car>_mode …). */
import { esc, startOfDay } from "./hv-core.js";
import { svg } from "./hv-icons.js";

const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
const pad = (n) => String(n).padStart(2, "0");
const kr = (v) => Number(v).toFixed(2).replace(".", ",");
export const priceColor = (p) => (p < 0.4 ? "#3CCB83" : p < 0.8 ? "#F0C04A" : p < 1.1 ? "#F08A3A" : "#F0564A");
const CAR_COLORS = ["#3CCB83", "#11A39A", "#3B6BF5", "#E39A1C", "#8B5CF6"];
const EV_MODES = [["smart", "Smart", "clock"], ["charge_now", "Lad nu", "bolt"], ["pause", "Pause", "pause"], ["off", "Fra", "power"]];
const EV_DAYS = [["mon", "Man", "mandagen"], ["tue", "Tir", "tirsdagen"], ["wed", "Ons", "onsdagen"], ["thu", "Tor", "torsdagen"], ["fri", "Fre", "fredagen"], ["sat", "Lør", "lørdagen"], ["sun", "Søn", "søndagen"]];
const STATUS = {
  off: "Fra",
  paused: "Sat på pause",
  unplugged: "Ikke sat til",
  planned: "Planlagt",
  charging: "Lader",
  charging_now: "Lader nu",
  charging_low_soc: "Lavt batteri: lader",
  charging_low_price: "Billig strøm: lader",
  keeping_on: "Holder laderen tændt",
  completed: "Opladet",
  no_plan: "Ingen plan",
  charger_busy: "Laderen er optaget",
  no_soc: "Batteriniveau mangler",
  no_price_data: "Ingen prisdata",
  not_enough_prices: "Venter på priser",
  no_window: "Intet ladevindue",
  connected: "Sat til",
};
const DAY_LONG = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];

let EVP = null; // EV Planner's own state, when its websocket is there
let evpTried = false;

/* ------------------------------------------------------------------ prices */
/* Hourly prices from now and 24 hours ahead: [{ at, h (hours from today's midnight), p }]. */
export function dayAhead(ctx) {
  const t0 = startOfDay(new Date());
  const byHour = new Map();
  const put = (at, p) => {
    if (at == null || Number.isNaN(p)) return;
    const k = new Date(at);
    k.setMinutes(0, 0, 0);
    if (!byHour.has(+k)) byHour.set(+k, []);
    byHour.get(+k).push(p);
  };
  const id = ctx.data?.settings?.price;
  const st = id && ctx.hass?.states?.[id];
  if (st) {
    const a = st.attributes || {};
    const parse = (list, off) => {
      if (!Array.isArray(list)) return;
      list.forEach((x, i) => {
        if (typeof x === "number") return put(+t0 + off * 864e5 + (i * 24 * 3600e3) / list.length, x);
        put(x.hour || x.start || x.time || x.startsAt, Number(x.price ?? x.value ?? x.total));
      });
    };
    parse(a.raw_today || a.today || a.prices_today, 0);
    parse(a.raw_tomorrow || a.tomorrow || a.prices_tomorrow, 1);
  }
  if (!byHour.size && EVP?.prices) EVP.prices.forEach((x) => put(x.start, Number(x.price)));
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const out = [];
  for (let k = 0; k < 24; k++) {
    const at = new Date(+now + k * 3600e3);
    const list = byHour.get(+at);
    if (!list) break;
    out.push({ at, h: (at - t0) / 3600e3, p: list.reduce((s, v) => s + v, 0) / list.length });
  }
  if (!out.length && st && !Number.isNaN(Number(st.state))) out.push({ at: now, h: (now - t0) / 3600e3, p: Number(st.state) });
  return out;
}
const realNow = () => {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
};
const hhOf = (iso) => {
  const d = new Date(iso);
  return (d - startOfDay(new Date())) / 3600e3;
};
const hm = (ctx, d) => ctx.fmt.time(d);
/* "00" for a whole hour, "00.30" otherwise, as the prototype writes "sæt stikket i inden kl. 00". */
const hShort = (d) => pad(d.getHours()) + (d.getMinutes() ? `.${pad(d.getMinutes())}` : "");

/* ------------------------------------------------------------------ cars */
/* EV Planner's integration is called ev_household_planner (it was ev_planner before 2.0); both are read. */
export const EV_PLATFORMS = new Set(["ev_household_planner", "ev_planner"]);
export const evDomain = (ctx) => {
  const comps = ctx.hass?.config?.components || [];
  return ["ev_household_planner", "ev_planner"].find((d) => comps.includes(d)) || null;
};
let evpUnsub = null;
export async function subscribeEvp(ctx) {
  if (evpTried) return;
  evpTried = true;
  const dom = evDomain(ctx);
  if (!dom) return;
  try {
    evpUnsub = await ctx.hass.connection.subscribeMessage(
      (msg) => {
        if (msg?.reload) {
          // EV Planner was reloaded (a car added, options changed): subscribe again.
          try {
            evpUnsub?.();
          } catch (err) {
            /* already gone */
          }
          evpTried = false;
          setTimeout(() => subscribeEvp(ctx), 1500);
          return;
        }
        if (!msg?.vehicles) return;
        EVP = msg;
        ctx.panel?.refreshStatus?.();
        carLive?.();
      },
      { type: `${dom}/subscribe` }
    );
    ctx.panel?._unsubs?.push(() => evpUnsub?.());
  } catch (err) {
    EVP = null; // an older EV Planner without the websocket: the entities are used
  }
}
export const evpState = () => EVP;

/* The cars, in one shape whether they come from EV Planner's websocket or its entities. */
export function evCars(ctx) {
  const ents = ctx.hass?.entities || {};
  const sib = (dev, suffix) => Object.values(ents).find((x) => x.device_id === dev && EV_PLATFORMS.has(x.platform) && x.entity_id.endsWith(suffix))?.entity_id;
  const fromEntities = [];
  for (const [id, e] of Object.entries(ents)) {
    if (!EV_PLATFORMS.has(e.platform) || !/^sensor\..+_status$/.test(id) || id.startsWith("sensor.guest")) continue;
    const s = ctx.st(id);
    if (!s || !("soc" in (s.attributes || {}))) continue;
    const dev = e.device_id && ctx.hass.devices?.[e.device_id];
    fromEntities.push({ id, device: e.device_id, name: dev?.name_by_user || dev?.name || String(s.attributes.friendly_name || id).replace(/\s*status$/i, ""), statusEntity: id, state: s });
  }
  const byName = (n) => fromEntities.find((c) => c.name.toLowerCase() === String(n).toLowerCase());
  if (EVP?.vehicles?.length) {
    return EVP.vehicles.map((v, i) => {
      const ent = byName(v.name);
      return {
        key: v.id,
        statusEntity: ent?.statusEntity,
        vehicleId: v.id,
        name: v.name,
        color: CAR_COLORS[i % CAR_COLORS.length],
        soc: v.soc == null ? null : Math.round(v.soc),
        target: v.target ?? v.settings?.target_soc,
        min: v.settings?.min_soc,
        capacity: v.capacity,
        status: v.status,
        home: v.home,
        connected: v.connected,
        charging: v.charging,
        charger: v.charger?.name || "",
        deadline: v.deadline,
        settings: v.settings || {},
        plan: v.plan,
        month: v.month,
        device: ent?.device,
        image: v.image,
        raw: v,
        week: EVP.week?.cars?.[v.id] || null,
      };
    });
  }
  return fromEntities.map((c, i) => {
    const a = c.state.attributes;
    const start = sib(c.device, "_plan_start"), end = sib(c.device, "_plan_end"), cost = sib(c.device, "_plan_cost");
    const val = (eid) => (eid ? ctx.st(eid)?.state : undefined);
    const ok = (v) => v != null && !["unknown", "unavailable", ""].includes(v);
    const ready = val(sib(c.device, "_ready_by"));
    return {
      key: c.id,
      statusEntity: c.statusEntity,
      vehicleId: null,
      name: c.name,
      color: CAR_COLORS[i % CAR_COLORS.length],
      soc: a.soc == null ? null : Math.round(Number(a.soc)),
      target: a.target_soc,
      min: Number(val(sib(c.device, "_minimum_level"))) || null,
      capacity: null,
      status: c.state.state,
      home: a.connected ? true : null,
      connected: !!a.connected,
      charging: c.state.state.startsWith("charging"),
      charger: "",
      deadline: a.deadline || null,
      settings: { mode: val(sib(c.device, "_mode")), use_ready_by: val(Object.values(ents).find((x) => x.device_id === c.device && x.entity_id.startsWith("switch.") && x.entity_id.endsWith("_ready_by"))?.entity_id) === "on", ready_by: ok(ready) ? String(ready).slice(0, 5) : "07:00", continuous: val(sib(c.device, "_one_period")) === "on" },
      plan: ok(val(start)) ? { start: val(start), end: ok(val(end)) ? val(end) : null, cost: Number(val(cost)) || null, segments: [{ start: val(start), end: val(end) }] } : null,
      month: { energy: Number(val(sib(c.device, "_energy_this_month"))) || 0 },
      device: c.device,
      entities: (suffix) => sib(c.device, suffix),
      summary: val(sib(c.device, "_summary")),
    };
  });
}

function dayWord(ctx, d) {
  const n = Math.round((startOfDay(d) - startOfDay(new Date())) / 864e5);
  return n === 0 ? ctx.t("i dag") : n === 1 ? ctx.t("i morgen") : ctx.t(DAY_LONG[d.getDay()]);
}
/* The plan as the prototype writes it: window, price and when. */
function planOf(ctx, c) {
  const p = c.plan;
  if (!p?.start) return null;
  const s = new Date(p.start), e = p.end ? new Date(p.end) : null;
  const night = s.getHours() < 6 && Math.round((startOfDay(s) - startOfDay(new Date())) / 864e5) === 1 && new Date().getHours() >= 12;
  const when = night ? ctx.t("i nat") : dayWord(ctx, s);
  return { s, e, when, win: `${hm(ctx, s)}–${e ? hm(ctx, e) : ""}`, cost: p.cost != null ? `${kr(p.cost)} kr` : "–" };
}
function statusText(ctx, c) {
  return ctx.t(STATUS[c.status] || c.status || "");
}
function carLines(ctx, c) {
  const pl = planOf(ctx, c);
  let l1;
  // Home or away is shown as an icon on the ring, so the lines are free for what matters now.
  if (c.status === "unplugged" || (!c.connected && c.status !== "charging")) l1 = cap(ctx.t("ikke sat til"));
  else l1 = statusText(ctx, c);
  let l2 = "";
  if (pl) l2 = ctx.t("Plan {when} {win} · {cost}", { when: pl.when, win: pl.win, cost: pl.cost });
  else if (c.deadline) {
    const d = new Date(c.deadline);
    l2 = ctx.t("Klar {day} kl. {time}", { day: dayWord(ctx, d), time: hm(ctx, d) });
  } else if (c.summary) l2 = c.summary;
  return [l1, l2];
}
function longStatus(ctx, c) {
  const pl = planOf(ctx, c);
  const base = statusText(ctx, c);
  if (c.status === "unplugged" && pl) return ctx.t("Ikke sat til · sæt stikket i inden kl. {time}", { time: hShort(new Date(pl.s)) });
  if (c.deadline) {
    const d = new Date(c.deadline);
    return `${base} · ${ctx.t("klar {day} kl. {time}", { day: dayWord(ctx, d), time: hm(ctx, d) })}`;
  }
  return base;
}

function ring(soc, color) {
  // The filled part is the charge, in a colour that says how full it is; the rest is a faint track.
  color = soc == null ? color : soc < 20 ? "#E5484D" : soc < 50 ? "#F59E0B" : "#22C55E";
  const n = 12, gap = 6, R = 16, segs = [];
  for (let i = 0; i < n; i++) {
    const a0 = ((i * 30 + gap / 2 - 90) * Math.PI) / 180, a1 = (((i + 1) * 30 - gap / 2 - 90) * Math.PI) / 180;
    const on = soc != null && (i + 1) * (100 / n) <= soc + 4;
    segs.push(`<path d="M${(20 + R * Math.cos(a0)).toFixed(2)} ${(20 + R * Math.sin(a0)).toFixed(2)} A${R} ${R} 0 0 1 ${(20 + R * Math.cos(a1)).toFixed(2)} ${(20 + R * Math.sin(a1)).toFixed(2)}" stroke="${on ? color : "color-mix(in srgb, var(--ink) 9%, transparent)"}" stroke-width="5" fill="none" stroke-linecap="round"/>`);
  }
  return `<svg class="ring" viewBox="0 0 40 40" aria-hidden="true">${segs.join("")}<text x="20" y="24" text-anchor="middle">${soc == null ? "?" : soc}</text></svg>`;
}

export function hasStatus(ctx) {
  subscribeEvp(ctx);
  if (!ctx.on("energy") || ctx.isKid) return false;
  return dayAhead(ctx).length > 0 || evCars(ctx).length > 0;
}

/* buildStatus: price now with the next 24 hours, and one tile per car. */
export function statusHtml(ctx) {
  const hrs = dayAhead(ctx);
  const cars = evCars(ctx);
  let h = "";
  if (hrs.length) {
    const max = Math.max(...hrs.map((x) => x.p), 0.01), nowP = hrs[0].p;
    const low = hrs.reduce((a, b) => (b.p < a.p ? b : a)), high = hrs.reduce((a, b) => (b.p > a.p ? b : a));
    const hh = (h) => pad(Math.floor(h) % 24);
    const unit = (ctx.hass.states[ctx.data.settings.price]?.attributes?.unit_of_measurement || "kr/kWh").replace(/^DKK/, "kr");
    const bars = hrs
      .map((x, i) => `<span class="${i === 0 ? "now" : ""}${x.h >= 24 && hrs[i - 1]?.h < 24 ? " midnight" : ""}" style="height:${Math.max(3, (x.p / max) * 30)}px;background:${priceColor(x.p)};animation-delay:${i * 18}ms" title="${esc(`${x.h >= 24 ? ctx.t("i morgen") + " " : ""}${ctx.t("kl.")} ${hh(x.h)}: ${kr(x.p)} kr`)}"></span>`)
      .join("");
    const ticks = [0, 6, 12, 18, 23].filter((k) => k < hrs.length);
    h += `<button class="st el" data-act="en-price" aria-label="${esc(ctx.t("Åbn elprisen"))}">
      <div class="el-now"><small>${esc(ctx.t("El nu"))}</small><b class="num" style="color:${priceColor(nowP)}">${kr(nowP)}</b><span>${esc(unit)}</span></div>
      <div class="spark-box"><div class="spark" aria-label="${esc(ctx.t("Elpris de næste 24 timer"))}">${bars}</div><div class="spark-ax">${ticks.map((k) => `<span>${k === 0 ? esc(ctx.t("nu")) : hh(hrs[k].h)}</span>`).join("")}</div></div>
      <div class="spark-notes"><span class="spark-note">${esc(ctx.t("Billigst"))} <b>${esc(ctx.t("kl."))} ${hh(low.h)}</b> · ${kr(low.p)}</span><span class="spark-note">${esc(ctx.t("Dyrest"))} <b>${esc(ctx.t("kl."))} ${hh(high.h)}</b> · ${kr(high.p)}</span></div>
    </button>`;
  }
  cars.forEach((c, i) => {
    const [l1, l2] = carLines(ctx, c);
    const away = c.home === false;
    const cl = climateOf(c);
    const clim = cl?.on ? `<span class="en-clim ${cl.mode}" title="${esc(ctx.t("Klimaet kører"))}">${svg("fan")}</span>` : "";
    h += `<button class="st car car${i + 1}${l2 ? " has-l2" : ""}" data-act="en-car" data-id="${esc(c.key)}" aria-label="${esc(ctx.t("Åbn {name}", { name: c.name }))}"><span class="en-ringw">${ring(c.soc, c.color)}${c.home == null ? "" : `<span class="en-where ${away ? "away" : "home"}" title="${esc(away ? ctx.t("Ude") : ctx.t("Hjemme"))}">${svg(away ? "walk" : "home")}</span>`}${clim}</span><div class="st-text"><div class="st-main">${esc(c.name)}</div><div class="st-sub">${esc(l1)}</div>${l2 ? `<div class="st-sub l2">${esc(l2)}</div>` : ""}</div>${svg("go", "ic go")}</button>`;
  });
  return h;
}

/* ------------------------------------------------------------------ the price popup (0.31.0)
   Tapping the price on Hjem: the price now on a meter between the coming day's lowest and highest, today, tomorrow
   and the forecast as one animated chart to scrub with a finger, the cheapest hours, what everyday things cost now
   against then, and the cars' charging from EV Planner. Only from the price sensor chosen in Hverdagsro (and its
   forecast, or a forecast sensor of the same integration). */
function priceSeries(ctx) {
  const t0 = startOfDay(new Date());
  const map = new Map();
  const put = (at, p, kind) => {
    if (at == null || p == null || Number.isNaN(Number(p))) return;
    const k = new Date(at);
    if (Number.isNaN(+k)) return;
    k.setMinutes(0, 0, 0);
    const cur = map.get(+k);
    if (cur && cur.kind !== "fc" && kind === "fc") return;
    if (!cur || (cur.kind === "fc" && kind !== "fc")) map.set(+k, { at: k, sum: Number(p), n: 1, kind });
    else {
      cur.sum += Number(p);
      cur.n += 1;
    }
  };
  const parse = (list, kind, day = null) => {
    if (!Array.isArray(list)) return;
    list.forEach((x, i) => {
      if (typeof x === "number") return day != null && put(+t0 + day * 864e5 + (i * 864e5) / list.length, x, kind);
      put(x.hour || x.start || x.time || x.startsAt || x.from, x.price ?? x.value ?? x.total, kind);
    });
  };
  const id = ctx.data?.settings?.price, st = id && ctx.hass.states[id];
  if (st) {
    const a = st.attributes || {};
    parse(a.raw_today || a.today || a.prices_today, "day", 0);
    parse(a.raw_tomorrow || a.tomorrow || a.prices_tomorrow, "day", 1);
    parse(a.prices, "day");
    parse(Array.isArray(a.forecast) ? a.forecast : Array.isArray(a.forecast_data) ? a.forecast_data : null, "fc");
    // A forecast of its own, from the same integration (Strømligning has one): only when the sensor has none.
    if (!Array.isArray(a.forecast) && !Array.isArray(a.forecast_data)) {
      const plat = ctx.platform(id), pre = id.split("_")[0];
      const fc = Object.keys(ctx.hass.states).find((x) => x.startsWith("sensor.") && x !== id && /forecast/.test(x) && (plat ? ctx.platform(x) === plat : x.startsWith(pre)) && !/spotprice/.test(x) && Array.isArray(ctx.hass.states[x].attributes?.prices));
      if (fc) parse(ctx.hass.states[fc].attributes.prices, "fc");
    }
  }
  if (!map.size && EVP?.prices) EVP.prices.forEach((x) => put(x.start, x.price, x.forecast ? "fc" : "day"));
  const end = +t0 + 4 * 864e5;
  return [...map.values()].filter((x) => +x.at >= +t0 && +x.at < end).sort((a, b) => a.at - b.at).map((x) => ({ at: x.at, p: x.sum / x.n, kind: x.kind }));
}

const PZ_USE = [["dish", "Opvask", 1.1], ["washer", "Vask", 1.0], ["dryer", "Tørretumbler", 2.5], ["car", "Elbil 40 kWh", 40]];
const pzNum = (v) => Number(v).toFixed(2).replace(".", ",");

function priceSheet(ctx) {
  const t = ctx.t;
  const all = priceSeries(ctx);
  const nowH = new Date();
  nowH.setMinutes(0, 0, 0);
  const iNow = all.findIndex((x) => +x.at === +nowH);
  if (!all.length || iNow < 0) return ctx.toast(t("Ingen prisdata"));
  const ahead = all.slice(iNow, iNow + 24).filter((x) => x.kind === "day");
  const span = ahead.length ? ahead : all.slice(iNow, iNow + 24);
  const now = all[iNow].p;
  const vals = all.map((x) => x.p), mn = Math.min(...vals), mx = Math.max(...vals);
  const lo = Math.min(...span.map((x) => x.p)), hi = Math.max(...span.map((x) => x.p));
  const avg = span.reduce((s, x) => s + x.p, 0) / span.length;
  const rank = span.filter((x) => x.p < now).length / Math.max(1, span.length - 1);
  const level = rank < 0.34 ? ["cheap", t("Billig lige nu")] : rank < 0.67 ? ["mid", t("Almindelig pris")] : ["dear", t("Dyr lige nu")];
  const k = (p) => (mx > mn ? (p - mn) / (mx - mn) : 0.5);
  const col = (p) => evColor(k(p));
  const diff = avg ? Math.round(((now - avg) / avg) * 100) : 0;
  const unit = (ctx.hass.states[ctx.data.settings.price]?.attributes?.unit_of_measurement || "kr/kWh").replace(/^DKK/, "kr");
  const day = (d) => {
    const n = Math.round((startOfDay(d) - startOfDay(new Date())) / 864e5);
    return n === 0 ? t("i dag") : n === 1 ? t("i morgen") : ctx.fmt?.weekday ? ctx.fmt.weekday(d) : ["søn", "man", "tir", "ons", "tor", "fre", "lør"][d.getDay()];
  };
  const hh = (d) => pad(d.getHours());
  const cheapest = span.reduce((a, b) => (b.p < a.p ? b : a)), dearest = span.reduce((a, b) => (b.p > a.p ? b : a));
  // The cheapest three hours in a row within the coming day (all known prices).
  let best = null;
  for (let i = 0; i + 3 <= span.length; i++) {
    if (+span[i + 2].at - +span[i].at !== 2 * 3600e3) continue;
    const m = (span[i].p + span[i + 1].p + span[i + 2].p) / 3;
    if (!best || m < best.m) best = { i, m, at: span[i].at };
  }
  const todayAvg = (() => {
    const d = all.filter((x) => x.kind === "day" && startOfDay(x.at) - startOfDay(new Date()) === 0);
    return d.length ? d.reduce((s, x) => s + x.p, 0) / d.length : null;
  })();
  const tmr = all.filter((x) => Math.round((startOfDay(x.at) - startOfDay(new Date())) / 864e5) === 1);
  const tmrDay = tmr.filter((x) => x.kind === "day"), tmrAvg = tmr.length ? tmr.reduce((s, x) => s + x.p, 0) / tmr.length : null;
  const hasFc = all.some((x) => x.kind === "fc");
  const inH = (d) => {
    const h = Math.round((+d - Date.now()) / 3600e3);
    return h <= 0 ? t("nu") : t("om {n} t", { n: h });
  };

  // The meter: half a circle from the day's lowest to its highest price, the needle at now.
  const ang = Math.max(0, Math.min(1, hi > lo ? (now - lo) / (hi - lo) : 0.5));
  const arc = (a0, a1, r) => {
    const p = (a) => [100 + r * Math.cos(Math.PI * (1 - a)), 100 - r * Math.sin(Math.PI * (1 - a))].map((v) => v.toFixed(1)).join(" ");
    return `M${p(a0)} A${r} ${r} 0 0 1 ${p(a1)}`;
  };
  const meter = `<svg class="pz-meter" viewBox="0 0 200 112" aria-hidden="true"><defs><linearGradient id="pz-g" x1="0" x2="1"><stop offset="0" stop-color="#00B894"/><stop offset=".5" stop-color="#E9B949"/><stop offset="1" stop-color="#E4572E"/></linearGradient></defs>
    <path d="${arc(0, 1, 80)}" class="trk"/><path d="${arc(0, 1, 80)}" class="lvl" pathLength="1"/>
    <g class="needle" style="--a:${(ang * 180 - 90).toFixed(1)}deg"><path d="M100 100 L100 32"/><circle cx="100" cy="100" r="7"/></g>
    <text x="22" y="110">${pzNum(lo)}</text><text x="178" y="110" text-anchor="end">${pzNum(hi)}</text></svg>`;

  // The chart: every hour from midnight today to the end of the forecast.
  const n = all.length, W = n * 10;
  const bars = all.map((x, i) => {
    const h = Math.max(4, (x.p / (mx * 1.04)) * 100);
    return `<rect x="${i * 10 + 1}" y="${(100 - h).toFixed(1)}" width="8" height="${h.toFixed(1)}" rx="2" class="${x.kind === "fc" ? "fc" : ""}${i < iNow ? " past" : ""}${i === iNow ? " now" : ""}" style="fill:${col(x.p)};--d:${Math.min(i, 80) * 12}ms" data-i="${i}"/>`;
  }).join("");
  const days = [];
  all.forEach((x, i) => {
    if (i === 0 || x.at.getHours() === 0) days.push(`<span style="left:${((i / n) * 100).toFixed(2)}%">${esc(cap(day(x.at)))}</span>`);
  });
  const fcFrom = all.findIndex((x) => x.kind === "fc");
  const band = best ? `<i class="pz-band" style="left:${(((iNow + best.i) / n) * 100).toFixed(2)}%;width:${((3 / n) * 100).toFixed(2)}%"><b>${esc(t("Billigst"))}</b></i>` : "";
  const chart = `<div class="pz-chart" style="--n:${n}">
      <div class="pz-days">${days.join("")}</div>
      <div class="pz-plot">${band}${fcFrom >= 0 ? `<i class="pz-fc" style="left:${((fcFrom / n) * 100).toFixed(2)}%"><b>${esc(t("Prognose"))}</b></i>` : ""}
        <svg viewBox="0 0 ${W} 100" preserveAspectRatio="none" aria-label="${esc(t("Elpris time for time"))}">${bars}</svg>
        <i class="pz-nowline" style="left:${(((iNow + 0.5) / n) * 100).toFixed(2)}%"></i>
        <div class="pz-tip" hidden></div></div>
      <div class="pz-ax">${all.map((x, i) => (x.at.getHours() % 6 === 0 ? `<span style="left:${(((i + 0.5) / n) * 100).toFixed(2)}%">${hh(x.at)}</span>` : "")).join("")}</div>
    </div>`;

  const tiles = [
    ["down", t("Billigste time"), `${t("kl.")} ${hh(cheapest.at)}`, `${pzNum(cheapest.p)} · ${inH(cheapest.at)}`, col(cheapest.p)],
    ["up", t("Dyreste time"), `${t("kl.")} ${hh(dearest.at)}`, `${pzNum(dearest.p)} · ${inH(dearest.at)}`, col(dearest.p)],
    best ? ["clock", t("Bedste 3 timer"), `${hh(best.at)}–${pad((best.at.getHours() + 3) % 24)}`, `${t("snit")} ${pzNum(best.m)}${now > best.m ? ` · −${Math.round((1 - best.m / now) * 100)} %` : ""}`, col(best.m)] : null,
    tmrDay.length && todayAvg ? ["cal", t("I morgen"), `${t("snit")} ${pzNum(tmrAvg)}`, `${tmrAvg < todayAvg ? "−" : "+"}${Math.abs(Math.round((tmrAvg / todayAvg - 1) * 100))} % ${t("mod i dag")}`, col(tmrAvg)]
      : ["cal", t("I morgen"), hasFc && tmrAvg ? `≈ ${pzNum(tmrAvg)}` : t("Kommer ca. kl. 13"), hasFc && tmrAvg ? t("efter prognosen") : t("Priserne er ikke ude endnu"), tmrAvg ? col(tmrAvg) : "var(--muted)"],
  ].filter(Boolean).map(([ic, a, b, c, cc], i) => `<div class="pz-tile" style="--tc:${cc};--d:${200 + i * 70}ms"><span class="pz-ti">${svg(ic === "down" ? "down" : ic === "up" ? "up" : ic === "clock" ? "clock" : "cal")}</span><small>${esc(a)}</small><b>${esc(b)}</b><em>${esc(c)}</em></div>`).join("");

  const then = best ? best.m : cheapest.p, thenAt = best ? best.at : cheapest.at;
  const use = PZ_USE.map(([ic, name, kwh], i) => {
    const a = now * kwh, b = then * kwh, w = Math.max(a, b) || 1;
    return `<div class="pz-use" style="--d:${420 + i * 60}ms"><span class="pz-ui">${svg(ic === "car" ? "car" : ic === "dish" ? "dish" : "plug")}</span><div class="pz-ut"><b>${esc(name)}</b><small>${esc(kwh >= 10 ? `${kwh} kWh` : `ca. ${String(kwh).replace(".", ",")} kWh`)}</small></div>
      <div class="pz-ub"><i style="--w:${((a / w) * 100).toFixed(1)}%;--c:${col(now)}"><span>${t("nu")} ${pzNum(a)}</span></i><i style="--w:${((b / w) * 100).toFixed(1)}%;--c:${col(then)}"><span>${t("kl.")} ${hh(thenAt)} ${pzNum(b)}</span></i></div></div>`;
  }).join("");

  const cars = evCars(ctx).map((c) => {
    const pl = planOf(ctx, c);
    return pl ? `<div class="pz-car" style="--cc:${esc(c.color)}"><i></i><b>${esc(c.name)}</b><span>${esc(pl.win)}</span><em>${esc(pl.cost)}</em></div>` : "";
  }).join("");

  const s = ctx.sheet(`<div class="pz" style="--pc:${col(now)}">
    <div class="cp-dragzone"><span class="cp-grab" aria-hidden="true"></span></div>
    <div class="pz-hero">
      <div class="pz-now"><small>${esc(t("Elpris nu"))} · ${esc(t("kl."))} ${hh(all[iNow].at)}</small><b class="pz-big num" data-v="${now}">${pzNum(0)}</b><span>${esc(unit)}</span>
        <span class="pz-lvl ${level[0]}">${esc(level[1])}</span>
        <p>${esc(diff === 0 ? t("Som døgnets snit") : t(diff < 0 ? "{n} % under døgnets snit" : "{n} % over døgnets snit", { n: Math.abs(diff) }))} · ${pzNum(avg)}</p></div>
      ${meter}
    </div>
    ${chart}
    <div class="pz-legend"><span><i class="d"></i>${esc(t("Kendte priser"))}</span>${hasFc ? `<span><i class="f"></i>${esc(t("Prognose"))}</span>` : ""}<span><i class="b"></i>${esc(t("Billigste 3 timer"))}</span></div>
    <div class="pz-tiles">${tiles}</div>
    <h3 class="pz-h">${esc(t("Hvad koster det?"))}</h3>
    <div class="pz-uses">${use}</div>
    ${cars ? `<h3 class="pz-h">${esc(t("Bilerne lader"))}</h3><div class="pz-cars">${cars}</div>` : ""}
    <div class="sheet-actions">${evDomain(ctx) ? `<button class="btn soft" data-evp>${svg("bolt")}${esc(t("Åbn EV Planner"))}</button>` : ""}<button class="btn" data-close>${esc(t("Luk"))}</button></div>
  </div>`, { cls: "pz-sheet" });
  const el = s.el;
  // The number counts up, the needle swings in.
  const big = el.querySelector(".pz-big");
  const t1 = performance.now();
  const step = (tm) => {
    const q = Math.min(1, (tm - t1) / 900), e = 1 - Math.pow(1 - q, 3);
    big.textContent = pzNum(now * e);
    if (q < 1) requestAnimationFrame(step);
  };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) big.textContent = pzNum(now);
  else requestAnimationFrame(step);
  requestAnimationFrame(() => el.querySelector(".pz-meter")?.classList.add("in"));
  // Scrub the chart with a finger: the hour and its price.
  const plot = el.querySelector(".pz-plot"), tip = el.querySelector(".pz-tip");
  const show = (e) => {
    const r = plot.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))), x = all[i];
    tip.hidden = false;
    tip.style.left = `${(((i + 0.5) / n) * 100).toFixed(2)}%`;
    tip.innerHTML = `<b>${esc(cap(day(x.at)))} ${esc(t("kl."))} ${hh(x.at)}</b><span style="color:${col(x.p)}">${pzNum(x.p)}</span>${x.kind === "fc" ? `<em>${esc(t("prognose"))}</em>` : ""}`;
    el.querySelectorAll(".pz-plot rect.on").forEach((b) => b.classList.remove("on"));
    el.querySelector(`.pz-plot rect[data-i="${i}"]`)?.classList.add("on");
  };
  plot.addEventListener("pointerdown", (e) => {
    try { plot.setPointerCapture(e.pointerId); } catch (err) { /* no pointer */ }
    show(e);
  });
  plot.addEventListener("pointermove", (e) => (e.buttons || e.pointerType !== "mouse" ? show(e) : show(e)));
  plot.addEventListener("pointerleave", () => {
    tip.hidden = true;
    el.querySelectorAll(".pz-plot rect.on").forEach((b) => b.classList.remove("on"));
  });
  el.querySelector("[data-evp]")?.addEventListener("click", () => {
    s.close();
    const url = Object.keys(ctx.hass.panels || {}).find((p) => /ev[-_]?planner/.test(p)) || "ev-planner";
    navigateHa(`/${url}`);
  });
  swipeToClose(s, el.querySelector(".cp-dragzone"));
}

/* Swipe the top of a sheet down to close it (the car sheet, the price sheet). */
export function swipeToClose(s, zone) {
  if (!zone) return;
  let drag = null;
  zone.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button, a, input")) return;
    drag = { y: e.clientY };
    try { zone.setPointerCapture(e.pointerId); } catch (err) { /* no pointer */ }
  });
  zone.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const d = Math.max(0, e.clientY - drag.y);
    s.el.style.transition = "none";
    s.el.style.transform = `translateY(${d}px)`;
    if (d > 4) s.el.style.opacity = `${Math.max(0.4, 1 - d / 600)}`;
  });
  const end = (e) => {
    if (!drag) return;
    const d = Math.max(0, e.clientY - drag.y);
    drag = null;
    s.el.style.transition = "";
    s.el.style.transform = "";
    s.el.style.opacity = "";
    if (d > 110) s.close();
  };
  zone.addEventListener("pointerup", end);
  zone.addEventListener("pointercancel", end);
}

/* ------------------------------------------------------------------ the car popup */
const evColor = (t) => {
  const stops = [[0, [0, 184, 148]], [0.5, [233, 185, 73]], [1, [228, 87, 46]]];
  t = Math.max(0, Math.min(1, t));
  const n = t <= 0.5 ? 0 : 1, [t0, c0] = stops[n], [t1, c1] = stops[n + 1], k = (t - t0) / (t1 - t0);
  return `rgb(${c0.map((v, j) => Math.round(v + (c1[j] - v) * k)).join(",")})`;
};
const polar = (r, h) => {
  const a = (((h / 24) * 360 - 90) * Math.PI) / 180;
  return `${(200 + r * Math.cos(a)).toFixed(2)} ${(200 + r * Math.sin(a)).toFixed(2)}`;
};
const arcD = (r, f, t) => {
  const span = Math.max(0, Math.min(23.999, t - f));
  return `M${polar(r, f)} A${r} ${r} 0 ${span > 12 ? 1 : 0} 1 ${polar(r, f + span)}`;
};
function windowOf(c) {
  const segs = c.plan?.segments?.filter((s) => s.start) || [];
  if (!segs.length) return null;
  return [hhOf(segs[0].start), hhOf(segs[segs.length - 1].end || segs[0].start)];
}
function priceClock(ctx, c) {
  const nowH = realNow(), hrs = dayAhead(ctx), vals = hrs.map((x) => x.p), mn = Math.min(...vals), mx = Math.max(...vals);
  let s = `<defs><linearGradient id="evp-win" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#00B894"/><stop offset="1" stop-color="#A3E635"/></linearGradient><filter id="evp-glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter></defs><circle cx="200" cy="200" r="118" class="face"/>`;
  for (let h = 0; h < 24; h++) s += `<path d="M${polar(196, h)} L${polar(h % 6 ? 192 : 188, h)}" class="tick${h % 6 ? "" : " major"}"/>`;
  [0, 6, 12, 18].forEach((h) => {
    const [x, y] = polar(106, h).split(" ");
    s += `<text x="${x}" y="${y}" class="hour" dominant-baseline="central" text-anchor="middle">${pad(h)}</text>`;
  });
  hrs.forEach((x, i) => {
    const f = Math.max(x.h, nowH), t = x.h + 1, k = mx > mn ? (x.p - mn) / (mx - mn) : 0.5, r = 150 + k * 34, g = Math.min(0.04, (t - f) * 0.12);
    s += `<path class="bar" style="fill:${evColor(k)};animation-delay:${i * 22}ms" d="M${polar(142, f + g)} L${polar(r, f + g)} A${r} ${r} 0 0 1 ${polar(r, t - g)} L${polar(142, t - g)} A142 142 0 0 0 ${polar(142, f + g)}Z"><title>${esc(ctx.t("kl."))} ${pad(Math.floor(x.h) % 24)}: ${kr(x.p)} kr</title></path>`;
  });
  const win = windowOf(c);
  if (win) {
    const past = win[1] < nowH, d = arcD(128, win[0], win[1]);
    if (!past) s += `<path d="${d}" class="window-glow" filter="url(#evp-glow)"/>`;
    s += `<path d="${d}" class="window${past ? " past" : ""}" pathLength="1"/>`;
  }
  const [nx, ny] = polar(196, nowH).split(" ");
  s += `<path d="M${polar(112, nowH)} L${polar(196, nowH)}" class="needle"/><circle cx="${nx}" cy="${ny}" r="4.5" class="needle-dot"/>`;
  return s;
}
function clockCenter(ctx, c) {
  const pl = planOf(ctx, c), win = windowOf(c);
  if (pl && win) return `<strong>${esc(pl.cost)}</strong><span>${esc(pl.win)}</span>${win[1] < realNow() ? `<em>${esc(ctx.t("Planen er slut"))}</em>` : ""}`;
  const hrs = dayAhead(ctx);
  if (!hrs.length) return `<strong>–</strong><span>${esc(ctx.t("Pris nu"))}</span>`;
  const low = hrs.reduce((a, b) => (b.p < a.p ? b : a), hrs[0]);
  return `<strong>${kr(hrs[0].p)} kr</strong><span>${esc(ctx.t("Pris nu"))}</span><em>${esc(ctx.t("Billigst kl. {t}", { t: `${pad(Math.floor(low.h) % 24)}.00` }))}</em>`;
}

/* Writes a change to EV Planner: its websocket, or the car's entities. */
export async function setCar(ctx, c, settings) {
  if (c.vehicleId) {
    try {
      await ctx.hass.callWS({ type: `${evDomain(ctx) || "ev_household_planner"}/vehicle_set`, vehicle_id: c.vehicleId, settings });
      return true;
    } catch (err) {
      ctx.toast(String(err?.message || err));
      return false;
    }
  }
  const e = c.entities;
  if (!e) return false;
  const jobs = [];
  if ("mode" in settings && e("_mode")) jobs.push(ctx.call("select", "select_option", { entity_id: e("_mode"), option: settings.mode }));
  if ("target_soc" in settings && e("_target")) jobs.push(ctx.call("number", "set_value", { entity_id: e("_target"), value: settings.target_soc }));
  if ("continuous" in settings && e("_one_period")) jobs.push(ctx.call("switch", settings.continuous ? "turn_on" : "turn_off", { entity_id: e("_one_period") }));
  const sw = Object.values(ctx.hass.entities).find((x) => x.device_id === c.device && x.entity_id.startsWith("switch.") && x.entity_id.endsWith("_ready_by"))?.entity_id;
  const tm = Object.values(ctx.hass.entities).find((x) => x.device_id === c.device && x.entity_id.startsWith("time.") && x.entity_id.endsWith("_ready_by"))?.entity_id;
  if ("use_ready_by" in settings && sw) jobs.push(ctx.call("switch", settings.use_ready_by ? "turn_on" : "turn_off", { entity_id: sw }));
  if ("ready_by" in settings && tm) jobs.push(ctx.call("time", "set_value", { entity_id: tm, time: `${settings.ready_by}:00` }));
  return (await Promise.all(jobs)).every(Boolean);
}

/* ------------------------------------------------------------------ the car's own card
   Opened from a car on Hjem: the car itself (EV Planner's 3D car, with its climate and cable), what EV Planner's
   quick menu on a car has (Lad nu to a level, the climate, Klar kl. for one departure or one of the household's
   departures), the next charge on the price clock, the modes and the target, and the car's week: each day's departure,
   its target and the charges EV Planner has laid out. Everything is written straight to EV Planner. */
let carLive = null; // draws the open car card again when EV Planner's state changes
let C3D = null, C3DWait = null;
function loadCar3d(ctx, done) {
  if (C3D !== null) return C3D;
  if (evDomain(ctx) !== "ev_household_planner" || typeof WebGL2RenderingContext === "undefined" || globalThis.HV_NO_3D) {
    C3D = false;
    return false;
  }
  if (!C3DWait)
    C3DWait = import("/ev_household_planner_static/ev-planner-car3d.js")
      .then((m) => {
        C3D = m.Car3D || false;
      })
      .catch(() => {
        C3D = false;
      })
      .finally(() => done?.());
  return null;
}
const WD = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const WD_SHORT = ["Man", "Tir", "Ons", "Tor", "Fre", "Lør", "Søn"];
const wdOf = (d) => WD[(d.getDay() + 6) % 7];
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dec1 = (ctx, v) => (Math.round(v * 10) / 10).toFixed(1).replace(".", ctx.lang() === "da" ? "," : ".");
const hhmmOf = (ctx, t) => String(t || "").slice(0, 5).replace(":", ctx.lang() === "da" ? "." : ":");
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
const isNum = (x) => x != null && x !== "" && !Number.isNaN(Number(x));

/* The car's climate as EV Planner reports it: on, the temperature it is set to, inside and outside, warming or cooling. */
export function climateOf(c) {
  const v = c.raw || {}, cl = v.climate;
  if (!cl) return null;
  const num = (x) => (x == null || x === "" || Number.isNaN(Number(x)) ? null : Number(x));
  const temp = num(v.settings?.climate_temperature) ?? 21;
  const inside = num(cl.inside), outside = num(cl.outside);
  const cooling = inside != null && temp < inside - 0.2;
  return { on: cl.on === true, temp, inside, outside, mode: cooling ? "cool" : "heat", reached: inside != null && Math.abs(temp - inside) < 0.5 };
}

/* The next charge: the week plan's (when Insight steers) or the plan's. */
function nextCharge(c) {
  const now = Date.now();
  const wk = (c.week?.charges || []).filter((x) => new Date(x.end) > now);
  if (wk.length) {
    // The charges that follow on from each other are one stay.
    const first = wk[0], run = wk.filter((x) => x.run === first.run);
    return { start: first.start, end: run[run.length - 1].end, kwh: run.reduce((s, x) => s + (Number(x.kwh) || 0), 0), cost: run.reduce((s, x) => s + (Number(x.cost) || 0), 0) };
  }
  const p = c.plan;
  if (p?.start && new Date(p.end || p.start) > now) return { start: p.start, end: p.end, kwh: Number(p.energy) || null, cost: p.cost };
  return null;
}

/* The car's next seven days, from today: the departure, its target, and the charges laid out on that day. */
function weekDays(ctx, c) {
  const v = c.raw || {}, s = v.settings || {};
  const charges = c.week?.charges || [];
  const steer = !!c.week?.steer;
  const t0 = startOfDay(new Date());
  const out = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + i);
    const end = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + i + 1);
    const wd = wdOf(d), iso = isoDay(d);
    const once = s.day_once?.[iso] || null;
    const sched = s.schedule?.[wd] ?? "default";
    const off = (s.day_off || []).includes(iso) || (s.day_off || []).includes(wd);
    let time;
    if (once && once.time !== undefined && once.time !== null) time = once.time === "none" ? null : once.time;
    else if (off || sched === "none") time = null;
    else if (sched === "default") time = s.use_ready_by === false ? null : s.ready_by || "07:00";
    else time = sched;
    const fixed = once && once.target != null ? Number(once.target) : (s.day_fixed || []).includes(wd) && s.day_targets?.[wd] != null ? Number(s.day_targets[wd]) : null;
    const segs = [];
    let kwh = 0, cost = 0;
    for (const x of charges) {
      const a = new Date(x.start), b = new Date(x.end);
      if (b <= d || a >= end) continue;
      const from = Math.max(0, (a - d) / 3600e3), to = Math.min(24, (b - d) / 3600e3);
      const part = (to - from) / Math.max(0.01, (b - a) / 3600e3);
      kwh += (Number(x.kwh) || 0) * part;
      cost += (Number(x.cost) || 0) * part;
      segs.push([from, to, x.guess]);
    }
    out.push({ i, d, wd, iso, once: !!once, sched, time, fixed, steer, segs, kwh, cost });
  }
  return out;
}

function weekHtml(ctx, c, openDay) {
  const days = weekDays(ctx, c);
  const s = c.raw?.settings || {};
  const nowH = realNow();
  const rows = days
    .map((x) => {
      const date = `${x.d.getDate()}/${x.d.getMonth() + 1}`;
      const dep = x.time ? hhmmOf(ctx, x.time) : "–";
      const tgt = !x.time ? ctx.t("Ingen afgang") : x.fixed != null ? `${Math.round(x.fixed)} %` : x.steer ? `✦ ${ctx.t("Auto")}` : `${Math.round(Number(s.target_soc) || Number(c.target) || 80)} %`;
      const bars = x.segs.map(([f, t, g]) => `<i class="cw-seg${g ? " guess" : ""}" style="left:${((f / 24) * 100).toFixed(2)}%;width:${Math.max(1.2, ((t - f) / 24) * 100).toFixed(2)}%"></i>`).join("");
      const depMark = x.time ? (() => { const [h, m] = String(x.time).split(":").map(Number); return `<i class="cw-dep" style="left:${(((h + (m || 0) / 60) / 24) * 100).toFixed(2)}%"></i>`; })() : "";
      const nowMark = x.i === 0 ? `<i class="cw-now" style="left:${((nowH / 24) * 100).toFixed(2)}%"></i>` : "";
      return `<button class="cw-row${x.i === 0 ? " today" : ""}${openDay === x.iso ? " open" : ""}${x.time ? "" : " off"}" data-cw="${x.iso}" aria-expanded="${openDay === x.iso}">
        <span class="cw-d"><b>${esc(x.i === 0 ? ctx.t("I dag") : ctx.t(WD_SHORT[(x.d.getDay() + 6) % 7]))}</b><small>${date}</small></span>
        <span class="cw-t"><b class="num">${esc(dep)}</b><small>${esc(tgt)}${x.once ? " ·1" : ""}</small></span>
        <span class="cw-bar">${bars}${depMark}${nowMark}</span>
        <span class="cw-k num">${x.kwh >= 0.05 ? `${dec1(ctx, x.kwh)} kWh` : ""}</span></button>${openDay === x.iso ? dayEditor(ctx, c, x) : ""}`;
    })
    .join("");
  return `<div class="cw-axis"><span></span><span></span><span class="cw-ticks">${["00", "06", "12", "18", "24"].map((h) => `<i>${h}</i>`).join("")}</span><span></span></div>${rows}`;
}

/* One day of the week opened: its departure every week (none, the usual time or its own) and its target (EV Planner
   decides, or a fixed level). A day with its own choice for this date only can go back to the week plan. */
function dayEditor(ctx, c, x) {
  const s = c.raw?.settings || {};
  const std = s.ready_by || "07:00";
  const own = x.sched !== "none" && x.sched !== "default";
  const fixedEvery = (s.day_fixed || []).includes(x.wd) && s.day_targets?.[x.wd] != null;
  const pct = Math.round(fixedEvery ? Number(s.day_targets[x.wd]) : Number(s.target_soc) || 80);
  const name = ctx.t(DAY_LONG[x.d.getDay()]);
  const climOn = isNum(s.day_climate?.[x.wd]);
  const climT = climOn ? Number(s.day_climate[x.wd]) : Number(s.climate_temperature) || 21;
  const hasClim = !!c.raw?.climate;
  return `<div class="cw-ed" data-wd="${x.wd}" data-iso="${x.iso}">
    ${x.once ? `<p class="cw-note">${esc(ctx.t("Denne dag har sin egen afgang."))} <button class="lnk" data-cwe="once-off">${esc(ctx.t("Brug ugeplanen"))}</button></p>` : ""}
    <span class="lbl">${esc(ctx.t("Afgang hver {day}", { day: name }))}</span>
    <div class="cb-chips"><button data-cwe="none" aria-pressed="${x.sched === "none"}" class="none">${esc(ctx.t("Ingen afgang"))}</button><button data-cwe="default" aria-pressed="${x.sched === "default"}">${esc(ctx.t("Standard ({t})", { t: hhmmOf(ctx, std) }))}</button><label class="cb-time${own ? " on" : ""}"><input type="time" step="900" value="${esc(own ? x.sched : std)}" data-cwe="time" aria-label="${esc(ctx.t("Andet tidspunkt"))}"></label></div>
    <span class="lbl">${esc(ctx.t("Mål"))}</span>
    <div class="cw-tg"><div class="seg">${[[false, x.steer ? "✦ Auto" : ctx.t("Bilens mål")], [true, ctx.t("Fast")]].map(([f, l]) => `<button data-cwe="fixed" data-v="${f}" aria-pressed="${fixedEvery === f}">${esc(l)}</button>`).join("")}</div>
      ${fixedEvery ? `<div class="cw-step"><button class="iconbtn" data-cwe="step" data-d="-5" aria-label="${esc(ctx.t("Mindre"))}">−</button><b class="num">${pct} %</b><button class="iconbtn" data-cwe="step" data-d="5" aria-label="${esc(ctx.t("Mere"))}">+</button></div>` : ""}</div>
    ${hasClim && x.time ? `<button class="cq-sw cw-clim" data-cwe="clim" aria-pressed="${climOn}"><span>${svg("fan")}<b>${esc(ctx.t("Varm op til afgang"))}</b>${climOn ? `<small class="num">${dec1(ctx, climT)}°</small>` : ""}</span><i class="toggle" aria-hidden="true"></i></button>` : ""}
  </div>`;
}

/* The car seen from above (as EV Planner's climate), with warm or cold air streaming when the climate runs. */
function climateCar(mode, on) {
  const streams = [];
  for (let i = 0; i < 6; i++) {
    const x = 58 + i * 17, delay = (i % 3) * 0.5 + (i > 2 ? 0.25 : 0);
    const bow = i % 2 ? 6 : -6;
    streams.push(`<path d="M${x} 206 q${bow} -26 0 -52 q${-bow} -26 0 -52" style="--d:${(2.4 + (i % 3) * 0.4).toFixed(1)}s;animation-delay:${delay}s"/>`);
  }
  return `<svg class="cpc ${mode}${on ? " on" : ""}" viewBox="0 0 200 300" aria-hidden="true">
    <defs><linearGradient id="cpc-body" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#dfe4ea"/><stop offset=".25" stop-color="#fbfcfd"/><stop offset=".7" stop-color="#eef1f5"/><stop offset="1" stop-color="#d4dae1"/></linearGradient></defs>
    <ellipse class="cpc-cast" cx="104" cy="158" rx="80" ry="142"/>
    <rect class="cpc-paint" x="26" y="16" width="148" height="268" rx="48"/>
    <path class="cpc-crease" d="M36 90 Q100 80 164 90 M36 220 Q100 230 164 220"/>
    <path class="cpc-glass" d="M44 96 Q100 80 156 96 L148 122 Q100 112 52 122 Z"/>
    <rect class="cpc-roof" x="52" y="122" width="96" height="80" rx="12"/>
    <path class="cpc-glass" d="M52 202 Q100 212 148 202 L156 226 Q100 236 44 226 Z"/>
    <ellipse class="cpc-mirror" cx="24" cy="112" rx="9" ry="6"/><ellipse class="cpc-mirror" cx="176" cy="112" rx="9" ry="6"/>
    <g class="cpc-air">${streams.join("")}</g>
  </svg>`;
}

/* The car's quick menu, as EV Planner's: Ladning (modes + target), Klima (car from above) and Klar kl. */
function quickHtml(ctx, c, Q, S) {
  const v = c.raw || {}, s = v.settings || {};
  const cl = climateOf(c);
  const soc = clampN(Number(c.soc) || 0, 0, 100);
  const cap = Number(c.capacity) || 0;
  const gain = () => Math.max(0, (cap * (S.target - soc)) / 100);
  const modeName = { smart: "Smart", charge_now: "Lad nu", pause: "Pause", off: "Fra" }[S.mode] || "Smart";
  const trip = v.trip;
  const tile = (k, label, sub, active, icon) => `<button role="tab" data-cq="tab" data-v="${k}" aria-selected="${Q.tab === k}" class="cq-tile ${k}${Q.tab === k ? " sel" : ""}${active ? " active" : ""}">${icon}<b>${esc(label)}</b><small>${esc(sub)}</small></button>`;
  const tiles = `<div class="cq-tiles" role="tablist">${tile("now", ctx.t("Ladning"), ctx.t(modeName), S.mode === "charge_now", svg("bolt"))}${tile(
    "climate",
    ctx.t("Klima"),
    cl ? (cl.on ? `${dec1(ctx, cl.temp)}°` : ctx.t("Fra")) : "–",
    cl?.on,
    `<span class="cq-fan${cl?.on ? " spin" : ""}">${svg("fan")}</span>`
  )}${tile("ready", ctx.t("Klar kl."), c.deadline ? `${dayWord(ctx, new Date(c.deadline))} ${hm(ctx, new Date(c.deadline))}` : ctx.t("Ingen"), !!trip, svg("timer"))}</div>`;
  let panel = "";
  if (Q.tab === "now") {
    // Ladning: the modes and the target, straight to the charger (the old Opladning card).
    const kwh = (val) => `${val.toFixed(1).replace(".", ",")} kWh`;
    const steered = c.target != null && Number(c.target) !== S.target && S.mode !== "charge_now";
    const bat = `<div class="cb-bat${S.mode === "off" || S.mode === "pause" ? " dim" : ""}"><div class="cb-cells" id="cb-cells"><i class="cb-now" style="width:${soc}%"></i><i class="cb-tgt" style="left:${soc}%;width:${Math.max(0, S.target - soc)}%"></i><i class="cb-flow${c.charging ? " on" : ""}" style="left:${soc}%;width:${Math.max(0, S.target - soc)}%"></i>
      <span class="cb-ticks">${[20, 40, 60, 80].map((val) => `<i style="left:${val}%"></i>`).join("")}</span><i class="cb-min" style="left:${Math.round(c.settings.min_soc ?? c.min ?? 0)}%"></i>
      <span class="cb-h now" style="left:${soc}%" data-l="${soc} %"></span><button class="cb-h tgt" role="slider" aria-label="${esc(ctx.t("Mål"))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${S.target}" style="left:${S.target}%" data-l="${S.target} %"></button></div><span class="cb-nub"></span></div>`;
    panel = `<div class="cq-charge">
      <div class="cb-modes" role="radiogroup" aria-label="${esc(ctx.t("Tilstand"))}">${EV_MODES.map(([k, n, ic]) => `<button role="radio" data-cq="mode2" data-v="${k}" aria-checked="${S.mode === k}" class="m-${k}">${svg(ic)}<span>${esc(ctx.t(n))}</span></button>`).join("")}</div>
      ${bat}
      <div class="cb-leg"><span>${esc(ctx.t("Nu"))} <b>${soc} %</b></span><span class="cb-gain">${cap && gain() > 0 ? esc(ctx.t("+{kwh} i batteriet", { kwh: kwh(gain()) })) : ""}</span><span>${esc(S.mode === "charge_now" ? ctx.t("Lad til") : ctx.t("Mål"))} <b id="cb-tl">${S.target} %</b></span></div>
      ${steered ? `<p class="cq-steer">${svg("cal")}${esc(ctx.t("Ugeplanen lader til {n} % ved næste afgang.", { n: Math.round(Number(c.target)) }))} <button class="lnk" data-cq="seeweek">${esc(ctx.t("Se ugen"))}</button></p>` : `<p class="cb-hint">${esc(ctx.t("Nu-niveauet kommer fra bilen. Træk i målet."))}</p>`}
    </div>`;
  } else if (Q.tab === "climate") {
    if (!cl) panel = `<p class="t-sub">${esc(ctx.t("Bilen har ingen klima i EV Planner. Vælg den under bilen i EV Planner."))}</p>`;
    else {
      const t = Q.temp ?? cl.temp;
      const state = !cl.on ? ctx.t("Slukket") : cl.reached ? ctx.t("Klar · {t}°", { t: dec1(ctx, t) }) : cl.mode === "cool" ? ctx.t("Køler til {t}°", { t: dec1(ctx, t) }) : ctx.t("Varmer op til {t}°", { t: dec1(ctx, t) });
      panel = `<div class="cq-clim ${cl.mode}${cl.on ? " on" : ""}">
        <div class="cq-cabin">${climateCar(cl.mode, cl.on)}<span class="cq-cstate">${esc(state)}</span></div>
        <div class="cq-temp"><button class="iconbtn cold" data-cq="temp" data-d="-0.5" aria-label="${esc(ctx.t("Koldere"))}">−</button><b class="num">${dec1(ctx, t)}°</b><button class="iconbtn warm" data-cq="temp" data-d="0.5" aria-label="${esc(ctx.t("Varmere"))}">+</button></div>
        <div class="cq-temps num">${cl.inside != null ? `<span><b>${dec1(ctx, cl.inside)}°</b> ${esc(ctx.t("inde"))}</span>` : ""}${cl.outside != null ? `<span><b>${dec1(ctx, cl.outside)}°</b> ${esc(ctx.t("ude"))}</span>` : ""}</div>
        <button class="btn${cl.on ? " soft" : ""}" data-cq="clim">${svg(cl.on ? "power" : "fan")}${esc(cl.on ? ctx.t("Stop klima") : ctx.t("Start klima nu"))}</button>
      </div>`;
    }
  } else {
    // Klar kl.: one departure, cleaned up. The custom time is hidden behind "Andet" until chosen.
    const today = new Date();
    const day = Q.day || "tomorrow";
    const opts = day === "today" ? [1, 2, 3, 4].map((n) => (today.getHours() + n) % 24) : [6, 7, 8, 9];
    const preset = opts.map((h) => `${pad(h)}:00`);
    const time = Q.time || preset[1];
    const custom = Q.custom || !preset.includes(time);
    const mode = Q.mode || "auto";
    const pct = Q.pct || 90;
    const deps = (EVP?.settings?.departures || []).filter((d) => d.id !== "holiday");
    const depName = (d) => d.name || ctx.t({ morning: "Morgen", midday: "Middag", afternoon: "Eftermiddag", evening: "Aften", tomorrow_afternoon: "I morgen eftermiddag", weekend: "Weekend" }[d.id] || d.id);
    const tripLine = trip
      ? `<div class="cq-trip">${svg("timer")}<span>${esc(trip.kind === "once" || !trip.kind ? ctx.t("Klar {when} (kun denne gang)", { when: c.deadline ? `${dayWord(ctx, new Date(c.deadline))} ${hm(ctx, new Date(c.deadline))}` : "" }) : ctx.t("Afgang: {name}", { name: depName(deps.find((d) => d.id === trip.kind) || { id: trip.kind }) }))}</span><button class="lnk" data-cq="week">${esc(ctx.t("Tilbage til ugeplanen"))}</button></div>`
      : "";
    panel = `<div class="cq-ready">${tripLine}
      <div class="seg cq-day">${[["today", ctx.t("I dag")], ["tomorrow", ctx.t("I morgen")]].map(([k, l]) => `<button data-cq="day" data-v="${k}" aria-pressed="${day === k}">${esc(l)}</button>`).join("")}</div>
      <span class="lbl">${esc(ctx.t("Klar kl."))}</span>
      <div class="cb-chips cq-times">${preset.map((t) => `<button data-cq="time" data-v="${t}" aria-pressed="${!custom && time === t}">${esc(hhmmOf(ctx, t))}</button>`).join("")}${custom ? `<label class="cb-time on"><input type="time" step="900" value="${esc(time)}" data-cqin="time" aria-label="${esc(ctx.t("Andet tidspunkt"))}"></label>` : `<button data-cq="custom" class="cq-other">${esc(ctx.t("Andet"))}</button>`}</div>
      <span class="lbl">${esc(ctx.t("Mål"))}</span>
      <div class="cw-tg"><div class="seg">${[["auto", c.week?.steer ? "✦ Auto" : ctx.t("Bilens mål")], ["fast", ctx.t("Fast")]].map(([k, l]) => `<button data-cq="mode" data-v="${k}" aria-pressed="${mode === k}">${esc(l)}</button>`).join("")}</div>${mode === "fast" ? `<div class="cw-step"><button class="iconbtn" data-cq="pct" data-d="-5" aria-label="${esc(ctx.t("Mindre"))}">−</button><b class="num">${pct} %</b><button class="iconbtn" data-cq="pct" data-d="5" aria-label="${esc(ctx.t("Mere"))}">+</button></div>` : ""}</div>
      ${cl ? `<button class="cq-sw" data-cq="rclim" aria-pressed="${!!Q.clim}"><span>${svg("fan")}<b>${esc(ctx.t("Varm bilen op til afgang"))}</b></span><i class="toggle" aria-hidden="true"></i></button>` : ""}
      <button class="btn cq-save" data-cq="save">${svg("check")}${esc(ctx.t("Gem: klar {when}", { when: `${day === "today" ? ctx.t("i dag") : ctx.t("i morgen")} ${hhmmOf(ctx, time)}${mode === "fast" ? ` · ${pct} %` : ""}` }))}</button>
      ${deps.length ? `<span class="lbl">${esc(ctx.t("Eller en af jeres afgange"))}</span><div class="cb-chips cq-deps">${deps.map((d) => `<button data-cq="dep" data-v="${esc(d.id)}" aria-pressed="${trip?.kind === d.id}">${esc(depName(d))} · ${esc(hhmmOf(ctx, d.time))}</button>`).join("")}</div>` : ""}
    </div>`;
  }
  return `${tiles}<div class="cq-panel" data-tab="${Q.tab}">${panel}</div>`;
}

function stageInfo(ctx, c) {
  const cl = climateOf(c);
  const plugged = c.connected === true && !c.raw?.elsewhere;
  const bits = [];
  if (cl?.on) bits.push(`<span class="cp-chip clim ${cl.mode}"><span class="cq-fan spin">${svg("fan")}</span>${esc(cl.reached ? ctx.t("Klar · {t}°", { t: dec1(ctx, cl.temp) }) : cl.mode === "cool" ? ctx.t("Køler til {t}°", { t: dec1(ctx, cl.temp) }) : ctx.t("Varmer op til {t}°", { t: dec1(ctx, cl.temp) }))}</span>`);
  if (c.charging) bits.push(`<span class="cp-chip chg">${svg("bolt")}${esc(ctx.t("Lader"))}</span>`);
  else if (plugged) bits.push(`<span class="cp-chip plug">${svg("plug")}${esc(ctx.t("Sat til"))}</span>`);
  else if (c.home === false) bits.push(`<span class="cp-chip away">${svg("walk")}${esc(ctx.t("Ude"))}</span>`);
  const temps = cl && (cl.inside != null || cl.outside != null) ? `<span class="cp-temps num">${cl.inside != null ? `${dec1(ctx, cl.inside)}° ${esc(ctx.t("inde"))}` : ""}${cl.inside != null && cl.outside != null ? " · " : ""}${cl.outside != null ? `${dec1(ctx, cl.outside)}° ${esc(ctx.t("ude"))}` : ""}</span>` : "";
  return `<div class="cp-chips">${bits.join("")}</div>${temps}`;
}

export function carSheet(ctx, key, tab = "now") {
  const find = () => evCars(ctx).find((x) => x.key === key || x.statusEntity === key);
  let c = find();
  if (!c) return;
  const Q = { tab };
  let openDay = null, car3d = null, c3dKey = "", dragging = false;
  const s = ctx.sheet(
    `<div class="cp" style="--cc:${c.color}">
    <div class="cp-dragzone"><span class="cp-grab" aria-hidden="true"></span>
      <div class="evp-brand">${svg("bolt")}EV PLANNER</div>
      <div class="evp-head"><div style="min-width:0"><h2>${esc(c.name)}</h2><div class="t-sub" id="cp-sub"></div></div><span class="batt" id="cp-soc"></span></div></div>
    <div class="cp-grid"><div class="cp-left">
      <div class="cp-stage" id="cp-stage"><div class="cp-car" id="cp-car"></div><div class="cp-info" id="cp-info"></div></div>
      <div class="cp-quick" id="cp-quick"></div>
    </div><div class="cp-right">
      <section class="cp-card"><div class="cp-h"><h3>${svg("clock")}<span>${esc(ctx.t("Næste opladning"))}</span></h3></div>
        <div class="cp-next"><div class="dial-wrap"><svg class="dial" viewBox="0 0 400 400" role="img" aria-label="${esc(ctx.t("Prisur for det næste døgn"))}" id="cp-dial"></svg><div class="dial-center" id="cp-dc"></div></div>
        <div class="cp-facts" id="cp-facts"></div></div>
        <div class="status-pill" id="cb-status"><i></i><span></span></div></section>
      <section class="cp-card"><div class="cp-h"><h3>${svg("cal")}<span>${esc(ctx.t("Ugen"))}</span></h3><span class="meta" id="cp-wk-meta"></span></div><div class="cw" id="cp-week"></div></section>
    </div></div>
    <div class="sheet-actions"><button class="btn soft" data-close>${esc(ctx.t("Luk"))}</button><button class="btn" id="evp-open">${esc(ctx.t("Åbn i EV Planner ›"))}</button></div></div>`,
    { wide: true, cls: "car-sheet cp-sheet" }
  );
  const $ = (sel) => s.el.querySelector(sel);
  const busy = () => {
    const a = ctx.root.activeElement;
    return a && s.el.contains(a) && (a.tagName === "INPUT" || dragging);
  };
  const ws = async (type, data, msg) => {
    try {
      await ctx.hass.callWS({ type: `${evDomain(ctx) || "ev_household_planner"}/${type}`, ...data });
      if (msg) ctx.toast(`${c.name}: ${msg}`);
      return true;
    } catch (err) {
      ctx.toast(String(err?.message || err));
      return false;
    }
  };

  // The target the card shows and edits: the active target (now-target while "Lad nu", else the base).
  const baseTarget = () => (S.mode === "charge_now" && isNum(c.settings?.now_target) ? Number(c.settings.now_target) : c.settings?.target_soc ?? c.target ?? 80);
  const S = { soc: c.soc ?? 0, target: 80, mode: c.settings.mode || "smart", cap: c.capacity || 0 };
  S.target = Math.round(baseTarget());

  /* -- the car itself (EV Planner's 3D car) */
  const night = () => (ctx.hass.states["sun.sun"]?.state === "below_horizon" ? 1 : 0);
  const carState = () => {
    const cl = climateOf(c);
    const plugged = c.connected === true && !c.raw?.elsewhere;
    const full = plugged && !c.charging && c.soc != null && c.target != null && Number(c.soc) >= Number(c.target) - 0.5;
    return { night: night(), lights: night(), clim: cl?.on ? (cl.mode === "cool" ? -1 : 1) : 0, plug: !plugged ? 0 : c.charging ? 1 : full ? 2 : 3, soc: c.soc == null ? 0.5 : clampN(Number(c.soc) / 100, 0, 1) };
  };
  const st3 = c.raw?.settings || {};
  const kind = ["mini", "sedan", "suv", "estate", "van"].includes(st3.body) ? st3.body : "sedan";
  const paint = st3.paint === "black" ? "black" : "white";
  const picture = () => {
    const box = $("#cp-car");
    if (!box || box.dataset.pic) return;
    box.dataset.pic = "1";
    box.innerHTML = c.image ? `<img class="cp-photo" src="${esc(ctx.hass.hassUrl ? ctx.hass.hassUrl(c.image) : c.image)}" alt="">` : `<span class="cp-ico">${svg("car")}</span>`;
  };
  const mountCar = () => {
    const box = $("#cp-car");
    if (!box) return;
    if (st3.body === "photo" && c.image) return picture();
    const Car = loadCar3d(ctx, mountCar);
    if (!Car) return picture();
    if (car3d) return;
    box.innerHTML = "";
    delete box.dataset.pic;
    const canvas = document.createElement("canvas");
    canvas.className = "cp-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", c.name);
    box.appendChild(canvas);
    try {
      car3d = new Car(canvas, { kind, paint, touch: "pan-y", view: { dist: 7.4, pitch: 0.42 }, onFail: () => (car3d = null) });
      if (car3d.failed) {
        car3d = null;
        box.innerHTML = "";
        return picture();
      }
      car3d.spinning = !(typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
      c3dKey = "";
      paintCar();
    } catch (err) {
      car3d = null;
      picture();
    }
  };
  const paintCar = () => {
    if (!car3d) return;
    const st = carState(), k = JSON.stringify(st);
    if (k === c3dKey) return;
    const was = c3dKey ? JSON.parse(c3dKey) : {};
    const next = { ...st };
    if (was.clim === st.clim) delete next.clim;
    c3dKey = k;
    car3d.state(next);
  };

  /* -- the parts that follow EV Planner's state */
  const paintHead = () => {
    $("#cp-sub").textContent = [c.charger, longStatus(ctx, c)].filter(Boolean).join(" · ");
    $("#cp-soc").innerHTML = `${svg("battery")}${c.soc == null ? esc(ctx.t("Ukendt")) : `${c.soc} %`}`;
    const stage = $("#cp-stage"), cl = climateOf(c);
    stage.className = `cp-stage${cl?.on ? ` clim ${cl.mode}` : ""}${night() ? " night" : ""}`;
    $("#cp-info").innerHTML = stageInfo(ctx, c);
  };
  const paintNext = () => {
    $("#cp-dial").innerHTML = priceClock(ctx, c);
    const n = nextCharge(c);
    $("#cp-dc").innerHTML = n
      ? `<strong>${n.cost != null ? `${kr(n.cost)} kr` : "–"}</strong><span>${esc(`${hm(ctx, new Date(n.start))}–${n.end ? hm(ctx, new Date(n.end)) : ""}`)}</span><em>${esc(dayWord(ctx, new Date(n.start)))}</em>`
      : clockCenter(ctx, c);
    const pl = c.plan || {};
    const facts = [
      [ctx.t("Hvornår"), n ? `${cap(dayWord(ctx, new Date(n.start)))} ${hm(ctx, new Date(n.start))}–${n.end ? hm(ctx, new Date(n.end)) : ""}` : ctx.t("Ingen planlagt")],
      [ctx.t("Strøm"), n?.kwh ? `${dec1(ctx, n.kwh)} kWh` : "–"],
      [ctx.t("Pris"), n?.cost != null ? `${kr(n.cost)} kr` : "–"],
      [ctx.t("Klar til"), c.deadline ? `${dayWord(ctx, new Date(c.deadline))} ${hm(ctx, new Date(c.deadline))}${pl.end_soc != null ? ` · ${Math.round(pl.end_soc)} %` : ""}` : ctx.t("Ingen afgang")],
    ];
    $("#cp-facts").innerHTML = facts.map(([k, val]) => `<div><small>${esc(k)}</small><b>${esc(val)}</b></div>`).join("");
    const pill = $("#cb-status");
    pill.classList.toggle("on", !!(c.charging || c.status === "keeping_on"));
    if (!pill.classList.contains("replan")) pill.querySelector("span").textContent = longStatus(ctx, c);
  };
  const paintQuick = () => {
    $("#cp-quick").innerHTML = quickHtml(ctx, c, Q, S);
  };
  const paintWeek = () => {
    $("#cp-week").innerHTML = weekHtml(ctx, c, openDay);
    const tot = weekDays(ctx, c).reduce((a, x) => [a[0] + x.kwh, a[1] + x.cost], [0, 0]);
    $("#cp-wk-meta").textContent = tot[0] > 0.05 ? `${dec1(ctx, tot[0])} kWh · ${kr(tot[1])} kr` : "";
  };

  let saveT;
  const saved = (msg) => {
    const st = $("#cb-status");
    st.classList.add("replan");
    st.querySelector("span").textContent = ctx.t("EV Planner lægger en ny plan …");
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      st.classList.remove("replan");
      st.querySelector("span").textContent = longStatus(ctx, c);
    }, 1600);
    ctx.toast(`${c.name}: ${msg}`);
  };
  const write = (settings, msg) => setCar(ctx, c, settings).then((ok) => ok && saved(msg));

  const paintAll = () => {
    paintHead();
    paintNext();
    if (!busy()) {
      paintQuick();
      paintWeek();
    }
    paintCar();
  };
  paintAll();
  mountCar();

  // Live: EV Planner's state, and the price clock's needle, while the card is open.
  const tick = setInterval(() => carLive?.(), 60000);
  carLive = () => {
    if (!s.bg.isConnected) {
      clearInterval(tick);
      carLive = null;
      car3d?.destroy?.();
      car3d = null;
      return;
    }
    const fresh = find();
    if (!fresh) return;
    c = fresh;
    S.soc = c.soc ?? S.soc;
    if (!dragging) {
      S.mode = c.settings.mode || S.mode;
      S.target = Math.round(baseTarget());
    }
    paintAll();
  };

  /* -- the quick menu */
  const quickClick = async (el) => {
    const act = el.dataset.cq;
    if (act === "tab") {
      Q.tab = el.dataset.v;
      return paintQuick();
    }
    if (act === "mode2") {
      S.mode = el.dataset.v;
      S.target = Math.round(baseTarget());
      paintQuick();
      return write({ mode: S.mode }, ctx.t(EV_MODES.find((x) => x[0] === S.mode)[1]));
    }
    if (act === "seeweek") return $("#cp-week")?.closest(".cp-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (act === "temp") {
      const cl = climateOf(c);
      if (!cl) return;
      Q.temp = clampN(Math.round(((Q.temp ?? cl.temp) + Number(el.dataset.d)) * 2) / 2, 16, 30);
      paintQuick();
      clearTimeout(Q._tt);
      Q._tt = setTimeout(async () => {
        const t = Q.temp;
        await ws("vehicle_set", { vehicle_id: c.vehicleId, settings: { climate_temperature: t } });
        if (climateOf(c)?.on) await ws("vehicle_climate", { vehicle_id: c.vehicleId, on: true, temperature: t });
        ctx.toast(`${c.name}: ${dec1(ctx, t)}°`);
        Q.temp = undefined;
      }, 700);
      return;
    }
    if (act === "clim") {
      const on = !climateOf(c)?.on;
      await ws("vehicle_climate", { vehicle_id: c.vehicleId, on, ...(on ? { temperature: Q.temp ?? climateOf(c)?.temp ?? 21 } : {}) }, on ? ctx.t("klimaet starter") : ctx.t("klimaet stopper"));
      return;
    }
    if (act === "day") {
      Q.day = el.dataset.v;
      Q.time = null;
      Q.custom = false;
      return paintQuick();
    }
    if (act === "custom") {
      Q.custom = true;
      paintQuick();
      return $("#cp-quick").querySelector('[data-cqin="time"]')?.focus();
    }
    if (act === "time") {
      Q.time = el.dataset.v;
      Q.custom = false;
      return paintQuick();
    }
    if (act === "mode") {
      Q.mode = el.dataset.v;
      return paintQuick();
    }
    if (act === "pct") {
      Q.pct = clampN((Q.pct || 90) + Number(el.dataset.d), 50, 100);
      return paintQuick();
    }
    if (act === "rclim") {
      Q.clim = !Q.clim;
      return paintQuick();
    }
    if (act === "save") {
      const today = new Date();
      const base = (Q.day || "tomorrow") === "today" ? today : new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
      const opts = (Q.day || "tomorrow") === "today" ? [1, 2, 3, 4].map((n) => (today.getHours() + n) % 24) : [6, 7, 8, 9];
      const time = Q.time || `${pad(opts[1])}:00`;
      const target = (Q.mode || "auto") === "fast" ? Q.pct || 90 : null;
      const climate = Q.clim && climateOf(c) ? Number(c.settings?.climate_temperature) || 21 : null;
      await ws("vehicle_trip", { vehicle_id: c.vehicleId, kind: "once", date: isoDay(base), time, target, climate }, ctx.t("klar {when}", { when: `${dayWord(ctx, base)} ${hhmmOf(ctx, time)}` }));
      return;
    }
    if (act === "dep") {
      await ws("vehicle_trip", { vehicle_id: c.vehicleId, kind: el.dataset.v, date: null }, el.textContent.trim());
      return;
    }
    if (act === "week") {
      await ws("vehicle_trip", { vehicle_id: c.vehicleId, kind: null }, ctx.t("tilbage til ugeplanen"));
    }
  };

  /* -- the week */
  const weekClick = async (el) => {
    const ed = el.closest(".cw-ed");
    const sv = c.raw?.settings || {};
    if (!ed) {
      openDay = openDay === el.dataset.cw ? null : el.dataset.cw;
      return paintWeek();
    }
    const wd = ed.dataset.wd, iso = ed.dataset.iso, act = el.dataset.cwe;
    const schedule = { ...(sv.schedule || {}) };
    const targets = { ...(sv.day_targets || {}) };
    const fixed = new Set(sv.day_fixed || []);
    const dayName = ctx.t(EV_DAYS.find((x) => x[0] === wd)[2]);
    if (act === "none" || act === "default") {
      schedule[wd] = act;
      (await setCar(ctx, c, { use_ready_by: true, schedule })) && saved(`${dayName}: ${act === "none" ? ctx.t("ingen afgang") : ctx.t("standard")}`);
    } else if (act === "fixed") {
      if (el.dataset.v === "true") {
        targets[wd] = clampN(Math.round((Number(sv.target_soc) || Number(c.target) || 80) / 5) * 5, 10, 100);
        fixed.add(wd);
      } else {
        delete targets[wd];
        fixed.delete(wd);
      }
      (await setCar(ctx, c, { day_targets: targets, day_fixed: WD.filter((d) => fixed.has(d)) })) && saved(`${dayName}: ${el.dataset.v === "true" ? ctx.t("fast mål") : ctx.t("bilens mål")}`);
    } else if (act === "step") {
      targets[wd] = clampN((Number(targets[wd]) || 80) + Number(el.dataset.d), 10, 100);
      fixed.add(wd);
      (await setCar(ctx, c, { day_targets: targets, day_fixed: WD.filter((d) => fixed.has(d)) })) && saved(`${dayName}: ${targets[wd]} %`);
    } else if (act === "clim") {
      const dayClim = { ...(sv.day_climate || {}) };
      const on = !isNum(dayClim[wd]);
      if (on) dayClim[wd] = Number(sv.climate_temperature) || 21;
      else delete dayClim[wd];
      (await setCar(ctx, c, { day_climate: dayClim })) && saved(`${dayName}: ${on ? ctx.t("varmer op til afgang") : ctx.t("ingen opvarmning")}`);
    } else if (act === "once-off") {
      const once = { ...(sv.day_once || {}) };
      delete once[iso];
      (await setCar(ctx, c, { day_once: once })) && saved(ctx.t("tilbage til ugeplanen"));
    }
  };

  s.el.addEventListener("click", (e) => {
    const q = e.target.closest("[data-cq]");
    if (q) return quickClick(q);
    const w = e.target.closest("[data-cwe], [data-cw]");
    if (w && w.dataset.cwe !== "time") return weekClick(w);
  });
  s.el.addEventListener("change", async (e) => {
    const t = e.target;
    if (t.dataset.cqin === "time" && t.value) {
      Q.time = t.value;
      return paintQuick();
    }
    if (t.dataset.cwe === "time" && t.value) {
      const ed = t.closest(".cw-ed");
      const schedule = { ...(c.raw?.settings?.schedule || {}), [ed.dataset.wd]: t.value };
      (await setCar(ctx, c, { use_ready_by: true, schedule })) && saved(`${ctx.t(EV_DAYS.find((x) => x[0] === ed.dataset.wd)[2])}: ${ctx.t("klar kl. {t}", { t: hhmmOf(ctx, t.value) })}`);
    }
  });

  // Drag the Ladning target (mouse, finger and arrow keys). The slider lives in the quick panel.
  const kwh = (val) => `${val.toFixed(1).replace(".", ",")} kWh`;
  const gain = () => Math.max(0, (S.cap * (S.target - (c.soc ?? 0))) / 100);
  const setT = (v, final) => {
    S.target = Math.max(10, Math.min(100, Math.round(v)));
    const cells = $("#cb-cells");
    if (!cells) return;
    const w = `${Math.max(0, S.target - (c.soc ?? 0))}%`;
    cells.querySelector(".cb-tgt").style.width = w;
    cells.querySelector(".cb-flow").style.width = w;
    const h = cells.querySelector(".cb-h.tgt");
    h.style.left = `${S.target}%`;
    h.dataset.l = `${S.target} %`;
    h.setAttribute("aria-valuenow", S.target);
    const tl = $("#cb-tl");
    if (tl) tl.textContent = `${S.target} %`;
    const g = $("#cp-quick .cb-gain");
    if (g) g.textContent = S.cap && gain() > 0 ? ctx.t("+{kwh} i batteriet", { kwh: kwh(gain()) }) : "";
    if (final) write(S.mode === "charge_now" ? { now_target: S.target } : { target_soc: S.target }, ctx.t("mål {n} %", { n: S.target }));
  };
  const fromX = (x) => {
    const cells = $("#cb-cells");
    const r = cells.getBoundingClientRect();
    return ((x - r.left) / r.width) * 100;
  };
  s.el.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("#cb-cells")) return;
    dragging = true;
    e.preventDefault();
    try { $("#cb-cells").setPointerCapture(e.pointerId); } catch (err) { /* no pointer */ }
    setT(fromX(e.clientX));
  });
  s.el.addEventListener("pointermove", (e) => dragging && setT(fromX(e.clientX)));
  const end = () => {
    if (!dragging) return;
    dragging = false;
    setT(S.target, true);
  };
  s.el.addEventListener("pointerup", end);
  s.el.addEventListener("pointercancel", end);
  s.el.addEventListener("keydown", (e) => {
    if (!e.target.classList.contains("tgt")) return;
    const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (!k) return;
    e.preventDefault();
    setT(S.target + k);
    clearTimeout(S._kt);
    S._kt = setTimeout(() => setT(S.target, true), 600);
    $("#cb-cells .cb-h.tgt")?.focus({ preventScroll: true });
  });

  // Swipe the top of the sheet down to close it.
  const zone = $(".cp-dragzone");
  let drag = null;
  zone.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button, a, input")) return;
    drag = { y: e.clientY };
    try { zone.setPointerCapture(e.pointerId); } catch (err) { /* no pointer */ }
  });
  zone.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const d = Math.max(0, e.clientY - drag.y);
    s.el.style.transition = "none";
    s.el.style.transform = `translateY(${d}px)`;
    if (d > 4) s.el.style.opacity = `${Math.max(0.4, 1 - d / 600)}`;
  });
  const dragEnd = (e) => {
    if (!drag) return;
    const d = Math.max(0, e.clientY - drag.y);
    drag = null;
    s.el.style.transition = "";
    s.el.style.transform = "";
    s.el.style.opacity = "";
    if (d > 110) s.close();
  };
  zone.addEventListener("pointerup", dragEnd);
  zone.addEventListener("pointercancel", dragEnd);

  $("#evp-open").addEventListener("click", () => {
    s.close();
    const panels = ctx.hass.panels || {};
    const url = Object.keys(panels).find((p) => /ev[-_]?planner/.test(p)) || "ev-planner";
    navigateHa(`/${url}`);
  });
}

/* Opens a page of Home Assistant's frontend, e.g. EV Planner. */
export function navigateHa(path) {
  history.pushState(null, "", path);
  window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
}

/* For the timeline and "Næste": today's (and tonight's) charging plans, [{ s (hours from today 00), t, c }]. */
export function evTimeline(ctx) {
  const out = [];
  evCars(ctx).forEach((c) => {
    const w = windowOf(c);
    if (!w || w[0] > 30 || w[1] < realNow()) return;
    const s = new Date(c.plan.segments[0].start);
    out.push({ s: Math.min(w[0], 23.75), t: ctx.t("{name} lader fra kl. {t}", { name: c.name.split(" ")[0], t: pad(s.getHours()) + (s.getMinutes() ? `.${pad(s.getMinutes())}` : "") }), c: c.color, adult: true });
  });
  return out;
}

const acts = {
  "en-car": (el, e, ctx) => carSheet(ctx, el.dataset.id),
  "en-price": (el, e, ctx) => priceSheet(ctx),
};

const css = `
/* the price popup */
button.st.el { border: 0; background: none; font: inherit; color: inherit; text-align: left; cursor: pointer; width: 100%; border-radius: 14px; transition: background .2s; }
button.st.el:hover { background: color-mix(in srgb, var(--ink) 4%, transparent); }
button.st.el:active { transform: scale(.99); }
.sheet.pz-sheet { max-width: 560px; }
.pz { display: flex; flex-direction: column; gap: 14px; }
.pz-hero { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 16px; border-radius: 22px; overflow: hidden; background: radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, var(--pc) 26%, transparent), transparent 60%), color-mix(in srgb, var(--ink) 4%, var(--surface)); }
.pz-hero::after { content: ""; position: absolute; right: -40px; bottom: -60px; width: 200px; height: 200px; border-radius: 50%; background: radial-gradient(circle, color-mix(in srgb, var(--pc) 30%, transparent), transparent 70%); animation: pzglow 4s ease-in-out infinite; pointer-events: none; }
@keyframes pzglow { 0%, 100% { opacity: .55; transform: scale(.95); } 50% { opacity: 1; transform: scale(1.05); } }
.pz-now { display: flex; flex-direction: column; gap: 2px; min-width: 0; position: relative; z-index: 1; }
.pz-now small { font-size: 11px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); }
.pz-big { font: 800 46px/1 var(--font-display); letter-spacing: -.02em; color: var(--pc); }
.pz-now > span:not(.pz-lvl) { font-size: 12px; font-weight: 700; color: var(--muted); }
.pz-lvl { align-self: flex-start; margin-top: 6px; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 800; color: #fff; background: var(--pc); animation: pop .45s .3s both; }
.pz-now p { margin: 6px 0 0; font-size: 12.5px; color: var(--muted); font-weight: 600; }
.pz-meter { width: 168px; flex: none; position: relative; z-index: 1; }
.pz-meter .trk { fill: none; stroke: color-mix(in srgb, var(--ink) 10%, transparent); stroke-width: 14; stroke-linecap: round; }
.pz-meter .lvl { fill: none; stroke: url(#pz-g); stroke-width: 14; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; transition: stroke-dashoffset 1s cubic-bezier(.2,.8,.2,1); }
.pz-meter.in .lvl { stroke-dashoffset: 0; }
.pz-meter .needle { transform-origin: 100px 100px; transform: rotate(-90deg); transition: transform 1.2s cubic-bezier(.2,1.4,.4,1) .2s; }
.pz-meter.in .needle { transform: rotate(var(--a)); }
.pz-meter .needle path { stroke: var(--ink); stroke-width: 4; stroke-linecap: round; }
.pz-meter .needle circle { fill: var(--ink); }
.pz-meter text { font: 700 10px var(--font-body, inherit); fill: var(--muted); }
.pz-chart { display: flex; flex-direction: column; gap: 4px; }
.pz-days { position: relative; height: 16px; font-size: 11px; font-weight: 800; color: var(--muted); }
.pz-days span { position: absolute; top: 0; padding-left: 4px; border-left: 1.5px solid var(--line); white-space: nowrap; }
.pz-plot { position: relative; height: 150px; touch-action: pan-y; cursor: crosshair; }
.pz-plot svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.pz-plot rect { transform-box: fill-box; transform-origin: bottom; animation: pzgrow .7s cubic-bezier(.2,.8,.2,1) both; animation-delay: var(--d); transition: opacity .15s, filter .15s; }
.pz-plot rect.past { opacity: .32; }
.pz-plot rect.fc { opacity: .5; }
.pz-plot rect.now { filter: drop-shadow(0 0 6px var(--pc)); }
.pz-plot rect.on { opacity: 1; filter: brightness(1.15); }
@keyframes pzgrow { from { transform: scaleY(0); } to { transform: scaleY(1); } }
.pz-nowline { position: absolute; top: -4px; bottom: 0; width: 2px; margin-left: -1px; background: var(--ink); border-radius: 2px; }
.pz-nowline::before { content: ""; position: absolute; top: -4px; left: -4px; width: 10px; height: 10px; border-radius: 50%; background: var(--ink); animation: sxlping 2s ease-out infinite; }
.pz-band { position: absolute; top: 0; bottom: 0; border-radius: 10px; background: color-mix(in srgb, #00B894 14%, transparent); border: 1.5px dashed color-mix(in srgb, #00B894 70%, transparent); animation: pop .5s .5s both; }
.pz-band b { position: absolute; top: 4px; left: 50%; transform: translateX(-50%); font-size: 10px; font-weight: 800; color: #0E8A6B; white-space: nowrap; }
.pz-fc { position: absolute; top: 0; bottom: 0; right: 0; border-left: 1.5px dashed var(--line); background: repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in srgb, var(--ink) 4%, transparent) 6px 12px); }
.pz-fc b { position: absolute; top: 4px; left: 6px; font-size: 10px; font-weight: 800; color: var(--muted); }
.pz-tip { position: absolute; bottom: calc(100% + 6px); transform: translateX(-50%); padding: 6px 10px; border-radius: 12px; background: var(--ink); color: var(--surface); display: flex; flex-direction: column; align-items: center; font-size: 11px; white-space: nowrap; pointer-events: none; box-shadow: 0 8px 20px rgba(0,0,0,.2); z-index: 2; }
.pz-tip span { font: 800 16px var(--font-display); filter: brightness(1.3); }
.pz-tip em { font-style: normal; opacity: .7; }
.pz-ax { position: relative; height: 14px; font-size: 10px; font-weight: 700; color: var(--muted); font-variant-numeric: tabular-nums; }
.pz-ax span { position: absolute; transform: translateX(-50%); }
.pz-legend { display: flex; gap: 14px; flex-wrap: wrap; font-size: 11.5px; font-weight: 700; color: var(--muted); }
.pz-legend span { display: inline-flex; align-items: center; gap: 6px; }
.pz-legend i { width: 12px; height: 12px; border-radius: 4px; background: linear-gradient(90deg, #00B894, #E9B949, #E4572E); }
.pz-legend i.f { opacity: .5; } .pz-legend i.b { background: color-mix(in srgb, #00B894 14%, transparent); border: 1.5px dashed #00B894; }
.pz-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.pz-tile { position: relative; display: flex; flex-direction: column; gap: 2px; padding: 12px; border-radius: 18px; background: color-mix(in srgb, var(--tc) 10%, var(--surface)); border: 1px solid color-mix(in srgb, var(--tc) 26%, transparent); animation: pop .45s both; animation-delay: var(--d); overflow: hidden; }
.pz-ti { position: absolute; top: 10px; right: 10px; width: 28px; height: 28px; border-radius: 10px; display: grid; place-items: center; background: var(--tc); color: #fff; }
.pz-ti .ic { width: 16px; height: 16px; }
.pz-tile small { font-size: 11px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
.pz-tile b { font: 800 20px var(--font-display); }
.pz-tile em { font-style: normal; font-size: 12px; font-weight: 600; color: var(--muted); }
.pz-h { margin: 4px 0 -4px; font: 800 15px var(--font-display); }
.pz-uses { display: flex; flex-direction: column; gap: 8px; }
.pz-use { display: grid; grid-template-columns: 36px minmax(0, 110px) minmax(0, 1fr); gap: 10px; align-items: center; animation: pop .45s both; animation-delay: var(--d); }
.pz-ui { width: 36px; height: 36px; border-radius: 12px; display: grid; place-items: center; background: color-mix(in srgb, var(--ink) 6%, transparent); }
.pz-ut { display: flex; flex-direction: column; min-width: 0; }
.pz-ut b { font-size: 13.5px; } .pz-ut small { font-size: 11.5px; color: var(--muted); }
.pz-ub { display: flex; flex-direction: column; gap: 4px; }
.pz-ub i { display: block; position: relative; height: 18px; width: var(--w); min-width: 74px; border-radius: 6px; background: color-mix(in srgb, var(--c) 85%, transparent); transform-origin: left; animation: pzbar .8s cubic-bezier(.2,.8,.2,1) both; animation-delay: var(--d); }
.pz-ub i span { position: absolute; left: 7px; top: 50%; transform: translateY(-50%); font-size: 10.5px; font-weight: 800; color: #fff; white-space: nowrap; text-shadow: 0 1px 2px rgba(0,0,0,.3); }
@keyframes pzbar { from { transform: scaleX(0); } to { transform: scaleX(1); } }
.pz-cars { display: flex; flex-direction: column; gap: 6px; }
.pz-car { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; background: color-mix(in srgb, var(--cc) 10%, var(--surface)); font-size: 13px; }
.pz-car i { width: 10px; height: 10px; border-radius: 50%; background: var(--cc); box-shadow: 0 0 10px var(--cc); }
.pz-car span { color: var(--muted); font-weight: 600; } .pz-car em { margin-left: auto; font-style: normal; font-weight: 800; }
@media (max-width: 480px) { .pz-hero { flex-direction: column; align-items: stretch; } .pz-meter { align-self: center; width: 200px; } .pz-big { font-size: 52px; } }
@media (prefers-reduced-motion: reduce) { .pz *, .pz-hero::after { animation: none !important; transition: none !important; } }

.en-ringw { position: relative; flex: none; display: inline-grid; }
.en-where { position: absolute; right: -3px; bottom: -3px; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; color: #fff; border: 2px solid var(--surface); }
.en-where.home { background: var(--good); }
.en-where.away { background: var(--warn); }
.en-where .ic { width: 10px; height: 10px; stroke-width: 2.6; }
@media (max-width: 640px) {
  .status .st.car.has-l2 .st-sub:not(.l2) { display: none; }
  .status .st.car .st-sub.l2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; white-space: normal; font-size: 11.5px; line-height: 1.25; color: var(--ink); font-weight: 600; }
  .status .st.car .st-sub { font-size: 11.5px; }
}

.en-clim { position: absolute; left: -4px; top: -4px; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; color: #fff; border: 2px solid var(--surface); background: #F0703A; }
.en-clim.cool { background: #3BA7F0; }
.en-clim .ic { width: 12px; height: 12px; stroke-width: 2.4; animation: cpspin 1.6s linear infinite; }
@keyframes cpspin { to { transform: rotate(360deg); } }

/* The car's own card */
@media (min-width: 900px) { .sheet.cp-sheet { width: min(1040px, calc(100% - 48px)); } }
.cp-grid { display: grid; gap: 14px; margin-top: 12px; }
@media (min-width: 900px) { .cp-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr); align-items: start; } }
.cp-left, .cp-right { display: grid; gap: 14px; min-width: 0; }
.cp-card { padding: 14px 16px; border-radius: 20px; background: var(--surface-2); min-width: 0; }
.cp-card.cb { margin-top: 0; }
.cp-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.cp-h h3 { display: flex; align-items: center; gap: 8px; margin: 0; font-family: var(--font-display); font-size: 18px; }
.cp-h h3 .ic { width: 20px; height: 20px; color: var(--cc); }
.cp-h .meta { font-size: 12.5px; color: var(--muted); font-weight: 700; font-variant-numeric: tabular-nums; }
.cp-stage { position: relative; height: 250px; border-radius: 22px; overflow: hidden; background: radial-gradient(120% 90% at 50% 0%, color-mix(in srgb, var(--cc) 16%, var(--surface-2)), var(--surface-2) 70%); }
.cp-stage.night { background: radial-gradient(120% 90% at 50% 0%, #2A3358, #151a2e 75%); }
.cp-stage.clim.heat::before, .cp-stage.clim.cool::before { content: ""; position: absolute; inset: 0; pointer-events: none; animation: cpglow 3s ease-in-out infinite; }
.cp-stage.clim.heat::before { background: radial-gradient(60% 50% at 50% 62%, rgba(240,112,58,.32), transparent 70%); }
.cp-stage.clim.cool::before { background: radial-gradient(60% 50% at 50% 62%, rgba(59,167,240,.32), transparent 70%); }
@keyframes cpglow { 50% { opacity: .45; } }
.cp-car { position: absolute; inset: 0; display: grid; place-items: center; }
.cp-canvas { width: 100%; height: 100%; display: block; touch-action: pan-y; cursor: grab; }
.cp-photo { max-width: 86%; max-height: 86%; object-fit: contain; border-radius: 16px; }
.cp-ico .ic { width: 96px; height: 96px; color: var(--cc); opacity: .7; }
.cp-info { position: absolute; left: 10px; right: 10px; top: 10px; bottom: 10px; display: flex; flex-direction: column; justify-content: space-between; pointer-events: none; }
.cp-chips { display: flex; gap: 6px; flex-wrap: wrap; }
.cp-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 999px; font-weight: 800; font-size: 12.5px; background: color-mix(in srgb, var(--surface) 88%, transparent); color: var(--ink); box-shadow: 0 2px 8px rgba(0,0,0,.08); backdrop-filter: blur(6px); }
.cp-chip .ic { width: 15px; height: 15px; }
.cp-chip.clim.heat { background: #F0703A; color: #fff; }
.cp-chip.clim.cool { background: #3BA7F0; color: #fff; }
.cp-chip.chg { background: var(--good); color: #fff; }
.cp-chip.chg .ic { animation: cpbolt 1.2s ease-in-out infinite; }
@keyframes cpbolt { 50% { opacity: .35; } }
.cp-temps { align-self: flex-start; font-size: 12.5px; font-weight: 700; padding: 4px 10px; border-radius: 999px; background: color-mix(in srgb, var(--surface) 80%, transparent); }
.cp-stage.night .cp-temps { color: #fff; background: rgba(255,255,255,.12); }
.cq-fan { display: inline-grid; }
.cq-fan.spin .ic { animation: cpspin 1.4s linear infinite; }
.cp-quick { display: grid; gap: 10px; }
.cq-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.cq-tile { border: 1.5px solid var(--line); background: var(--surface); border-radius: 16px; padding: 10px 6px; display: flex; flex-direction: column; align-items: center; gap: 3px; color: var(--ink); min-width: 0; transition: border-color .2s, background .2s, transform .15s; }
.cq-tile:active { transform: scale(.96); }
.cq-tile .ic { width: 22px; height: 22px; color: var(--muted); }
.cq-tile b { font-size: 13.5px; }
.cq-tile small { font-size: 11.5px; color: var(--muted); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; font-variant-numeric: tabular-nums; }
.cq-tile.sel { border-color: var(--cc); background: color-mix(in srgb, var(--cc) 10%, var(--surface)); }
.cq-tile.active .ic { color: var(--cc); }
.cq-tile.now.active .ic { color: #F2B01E; }
.cq-tile.climate.active .ic { color: #F0703A; }
.cq-panel { padding: 14px; border-radius: 18px; background: var(--surface-2); animation: pop .25s both; display: grid; gap: 10px; }
.cq-panel .lbl { font-size: 11px; font-weight: 800; letter-spacing: .5px; text-transform: uppercase; color: var(--muted); }
.cq-now, .cq-ready, .cq-clim { display: grid; gap: 10px; }
.cq-row { display: flex; flex-direction: column; gap: 2px; }
.cq-row b { font-family: var(--font-display); font-size: 17px; }
.cq-row small { color: var(--muted); font-weight: 600; font-variant-numeric: tabular-nums; }
.cq-bar { position: relative; height: 34px; border-radius: 12px; background: var(--surface); border: 2px solid var(--line); overflow: hidden; }
.cq-bar .soc { position: absolute; left: 0; top: 0; bottom: 0; width: var(--soc); background: var(--cc); }
.cq-bar .add { position: absolute; top: 0; bottom: 0; left: var(--soc); width: max(0px, calc(var(--to) - var(--soc))); background: repeating-linear-gradient(135deg, rgba(242,176,30,.55) 0 7px, rgba(242,176,30,.28) 7px 14px); }
.cq-bar input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.cq-go { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.cq-go .btn .ic, .cq-clim .btn .ic, .cq-ready > .btn .ic { width: 18px; height: 18px; }
.cq-temp { display: flex; align-items: center; justify-content: center; gap: 18px; }
.cq-temp b { font-family: var(--font-display); font-size: 40px; font-weight: 800; min-width: 3.5ch; text-align: center; }
.cq-temp .iconbtn { width: 44px; height: 44px; font-size: 22px; font-weight: 800; border-radius: 50%; background: var(--surface); box-shadow: var(--shadow); }
.cq-temp .cold { color: #3BA7F0; } .cq-temp .warm { color: #F0703A; }
.cq-temps { display: flex; justify-content: center; gap: 16px; color: var(--muted); font-size: 13px; }
.cq-temps b { color: var(--ink); }
.cq-clim.on.heat .cq-temp b { color: #F0703A; } .cq-clim.on.cool .cq-temp b { color: #3BA7F0; }
.cq-trip { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border-radius: 12px; background: var(--surface); font-weight: 700; font-size: 13.5px; }
.cq-trip .ic { width: 18px; height: 18px; color: var(--cc); }
.cq-sw { display: flex; align-items: center; justify-content: space-between; gap: 10px; border: 0; background: var(--surface); border-radius: 14px; padding: 10px 12px; color: var(--ink); }
.cq-sw span { display: inline-flex; align-items: center; gap: 8px; }
.cq-sw .ic { width: 18px; height: 18px; color: #F0703A; }
.cq-sw[aria-pressed="true"] .toggle { background: var(--good); }
.cq-sw[aria-pressed="true"] .toggle::after { transform: translateX(16px); }
.cp-next { display: grid; gap: 10px; align-items: center; }
@media (min-width: 520px) { .cp-next { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
.cp-next .dial-wrap { width: min(100%, 230px); margin: 0 auto; }
.cp-next .dial-center strong { font-size: 22px; white-space: nowrap; }
.cp-facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.cp-facts small { display: block; font-size: 11px; font-weight: 800; color: var(--muted); letter-spacing: .5px; text-transform: uppercase; }
.cp-facts b { font-family: var(--font-display); font-size: 15px; font-variant-numeric: tabular-nums; }
.cw { display: grid; gap: 4px; }
.cw-axis, .cw-row { display: grid; grid-template-columns: 52px 74px minmax(0, 1fr) 62px; gap: 8px; align-items: center; }
.cw-ticks { display: flex; justify-content: space-between; font-size: 10px; color: var(--muted); font-weight: 700; }
.cw-ticks i { font-style: normal; }
.cw-row { border: 0; background: var(--surface); border-radius: 12px; padding: 8px 8px; text-align: left; color: var(--ink); transition: box-shadow .2s; }
.cw-row.today { box-shadow: inset 3px 0 0 var(--cc); }
.cw-row.open { box-shadow: 0 0 0 2px var(--cc); }
.cw-row.off .cw-t b { color: var(--muted); }
.cw-d b, .cw-t b { display: block; font-size: 13.5px; }
.cw-d small, .cw-t small { display: block; font-size: 11px; color: var(--muted); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cw-bar { position: relative; height: 18px; border-radius: 6px; background: repeating-linear-gradient(90deg, color-mix(in srgb, var(--ink) 6%, transparent) 0 calc(25% - 1px), color-mix(in srgb, var(--ink) 14%, transparent) calc(25% - 1px) 25%); }
.cw-seg { position: absolute; top: 2px; bottom: 2px; border-radius: 4px; background: var(--good); }
.cw-seg.guess { background: repeating-linear-gradient(135deg, var(--good) 0 4px, color-mix(in srgb, var(--good) 45%, transparent) 4px 8px); }
.cw-dep { position: absolute; top: -3px; bottom: -3px; width: 3px; margin-left: -1.5px; border-radius: 2px; background: var(--cc); }
.cw-now { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; background: var(--ink); opacity: .55; }
.cw-k { font-size: 11.5px; color: var(--muted); font-weight: 700; text-align: right; }
.cw-ed { margin: 2px 0 6px; padding: 12px; border-radius: 14px; background: var(--surface); display: grid; gap: 8px; animation: pop .25s both; }
.cw-ed .lbl { font-size: 11px; font-weight: 800; letter-spacing: .5px; text-transform: uppercase; color: var(--muted); }
.cw-note { margin: 0; font-size: 13px; font-weight: 600; }
.cw-tg { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.cw-tg .seg { flex: 1 1 180px; }
.cw-step { display: flex; align-items: center; gap: 8px; }
.cw-step b { min-width: 52px; text-align: center; font-family: var(--font-display); font-size: 17px; }
@media (max-width: 420px) { .cw-axis, .cw-row { grid-template-columns: 44px 64px minmax(0, 1fr) 48px; gap: 6px; } }
@media (prefers-reduced-motion: reduce) { .en-clim .ic, .cq-fan.spin .ic, .cp-stage.clim::before, .cp-chip.chg .ic { animation: none; } }

/* Ladning panel: the modes + target slider inside the quick menu */
.cq-charge { display: grid; gap: 12px; }
.cq-charge .cb-modes { margin: 0; }
.cq-charge .cb-bat { margin: 24px 0 2px; }
.cq-steer { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 0; font-size: 12.5px; color: var(--muted); font-weight: 600; }
.cq-steer .ic { width: 15px; height: 15px; color: var(--cc); }
/* Klima: the car seen from above */
.cq-cabin { position: relative; display: grid; place-items: center; padding: 4px 0 2px; }
.cpc { width: min(62%, 190px); height: auto; }
.cpc-cast { fill: rgba(0,0,0,.14); filter: blur(10px); }
.cpc-paint { fill: url(#cpc-body); }
.cpc-roof { fill: #e9edf2; }
.cpc-glass { fill: #c9d2dc; }
.cpc-mirror { fill: #e3e8ee; }
.cpc-crease { fill: none; stroke: rgba(0,0,0,.06); stroke-width: 2; }
.cpc.on.heat .cpc-roof { fill: color-mix(in srgb, #F0703A 16%, #e9edf2); }
.cpc.on.cool .cpc-roof { fill: color-mix(in srgb, #3BA7F0 16%, #e9edf2); }
.cpc-air path { fill: none; stroke-width: 5; stroke-linecap: round; opacity: 0; }
.cpc.on.heat .cpc-air path { stroke: #F0703A; animation: cpc-rise var(--d, 2.6s) ease-in-out infinite; }
.cpc.on.cool .cpc-air path { stroke: #3BA7F0; animation: cpc-fall var(--d, 2.6s) ease-in-out infinite; }
@keyframes cpc-rise { 0% { opacity: 0; transform: translateY(14px); } 40% { opacity: .8; } 100% { opacity: 0; transform: translateY(-30px); } }
@keyframes cpc-fall { 0% { opacity: 0; transform: translateY(-14px); } 40% { opacity: .8; } 100% { opacity: 0; transform: translateY(30px); } }
.cq-cstate { position: absolute; bottom: 2px; font-weight: 800; font-size: 13px; padding: 4px 12px; border-radius: 999px; background: color-mix(in srgb, var(--surface) 86%, transparent); box-shadow: 0 2px 8px rgba(0,0,0,.08); }
.cq-clim.on.heat .cq-cstate { color: #F0703A; } .cq-clim.on.cool .cq-cstate { color: #3BA7F0; }
.cq-clim { display: grid; gap: 10px; }
/* Klar kl. tidy */
.cq-day { max-width: 100%; }
.cq-times { gap: 6px; }
.cq-other { color: var(--muted); }
.cq-save .ic { width: 18px; height: 18px; }
.cw-clim { margin-top: 2px; }
.cw-clim small { color: var(--muted); margin-left: 6px; }
/* Swipe-down-to-close */
.cp-dragzone { touch-action: none; cursor: grab; margin: -4px 0 0; }
.cp-dragzone:active { cursor: grabbing; }
.cp-grab { display: block; width: 40px; height: 5px; border-radius: 3px; background: var(--line); margin: 2px auto 10px; }
.cp-sheet { transition: transform .25s cubic-bezier(.2,.9,.3,1), opacity .25s; }
@media (prefers-reduced-motion: reduce) { .cpc-air path { animation: none !important; } }

.st.car .ring { width: 46px; height: 46px; flex: none; }
.st.car .ring text { font: 800 11px var(--font-display); fill: var(--ink); }
`;

const en = {
  "El nu": "Power now",
  "Åbn elprisen": "Open the electricity price",
  "Billig lige nu": "Cheap right now",
  "Almindelig pris": "Ordinary price",
  "Dyr lige nu": "Expensive right now",
  "Elpris nu": "Price now",
  "Som døgnets snit": "Like the day's average",
  "{n} % under døgnets snit": "{n} % below the day's average",
  "{n} % over døgnets snit": "{n} % above the day's average",
  "om {n} t": "in {n} h",
  "Billigste time": "Cheapest hour",
  "Dyreste time": "Most expensive hour",
  "Bedste 3 timer": "Best 3 hours",
  "snit": "avg",
  "mod i dag": "vs today",
  "Kommer ca. kl. 13": "Out around 13.00",
  "efter prognosen": "by the forecast",
  "Priserne er ikke ude endnu": "The prices are not out yet",
  Prognose: "Forecast",
  prognose: "forecast",
  "Elpris time for time": "Price hour by hour",
  "Kendte priser": "Known prices",
  "Billigste 3 timer": "Cheapest 3 hours",
  "Hvad koster det?": "What does it cost?",
  "Bilerne lader": "The cars charge",
  "Elpris de næste 24 timer": "Electricity price for the next 24 hours",
  nu: "now",
  Billigst: "Cheapest",
  Dyrest: "Most expensive",
  "Åbn {name} i EV Planner": "Open {name} in EV Planner",
  "i nat": "tonight",
  søndag: "Sunday",
  mandag: "Monday",
  tirsdag: "Tuesday",
  onsdag: "Wednesday",
  torsdag: "Thursday",
  fredag: "Friday",
  lørdag: "Saturday",
  Ude: "Away",
  Hjemme: "Home",
  "ikke sat til": "not plugged in",
  "Plan {when} {win} · {cost}": "Plan {when} {win} · {cost}",
  "Klar {day} kl. {time}": "Ready {day} at {time}",
  "klar {day} kl. {time}": "ready {day} at {time}",
  "Ikke sat til · sæt stikket i inden kl. {time}": "Not plugged in · plug in before {time}",
  Fra: "Off",
  "Sat på pause": "Paused",
  "Ikke sat til": "Not plugged in",
  Planlagt: "Planned",
  Lader: "Charging",
  "Lader nu": "Charging now",
  "Lavt batteri: lader": "Low battery: charging",
  "Billig strøm: lader": "Cheap power: charging",
  "Holder laderen tændt": "Keeping the charger on",
  Opladet: "Charged",
  "Ingen plan": "No plan",
  "Laderen er optaget": "The charger is busy",
  "Batteriniveau mangler": "Battery level missing",
  "Ingen prisdata": "No price data",
  "Venter på priser": "Waiting for prices",
  "Intet ladevindue": "No charging window",
  "Sat til": "Plugged in",
  Ukendt: "Unknown",
  "Prisur for det næste døgn": "Price clock for the next 24 hours",
  Plan: "Plan",
  Venter: "Waiting",
  Pris: "Price",
  Behov: "Needed",
  "Åbn i EV Planner ›": "Open in EV Planner ›",
  "Ændringer her skrives direkte til EV Planner, som lægger en ny plan. Regler og beskeder findes i EV Planner.": "Changes here go straight to EV Planner, which makes a new plan. Rules and messages are in EV Planner.",
  "EV Planner lægger en ny plan …": "EV Planner is making a new plan …",
  "Slået fra": "Turned off",
  "Lader, så snart stikket er i": "Charges as soon as it's plugged in",
  "Minimum {n} %": "Minimum {n} %",
  Mål: "Target",
  Opladning: "Charging",
  Tilstand: "Mode",
  Smart: "Smart",
  "Lad nu": "Charge now",
  Pause: "Pause",
  Nu: "Now",
  "+{kwh} i batteriet": "+{kwh} in the battery",
  "Nu-niveauet kommer fra bilen. Træk i målet.": "The level now comes from the car. Drag the target.",
  "Klar kl.": "Ready by",
  Andet: "Other",
  "Ingen frist": "No deadline",
  Ugeplan: "Week plan",
  "Vælg et klar-tidspunkt for at bruge ugeplanen.": "Choose a ready-by time to use the week plan.",
  "Klar kl. om {day}": "Ready by on {day}",
  "Standard ({t})": "Default ({t})",
  "Andet tidspunkt": "Other time",
  "Én periode": "One period",
  "Billigste perioder": "Cheapest periods",
  "ingen frist": "no deadline",
  "klar kl. {t}": "ready by {t}",
  standard: "default",
  "én periode": "one period",
  "billigste perioder": "cheapest periods",
  "mål {n} %": "target {n} %",
  "Planen er slut": "The plan is over",
  "Pris nu": "Price now",
  "Billigst kl. {t}": "Cheapest at {t}",
  mandagen: "Monday",
  tirsdagen: "Tuesday",
  onsdagen: "Wednesday",
  torsdagen: "Thursday",
  fredagen: "Friday",
  lørdagen: "Saturday",
  søndagen: "Sunday",
  Man: "Mon",
  Tir: "Tue",
  Ons: "Wed",
  Tor: "Thu",
  Fre: "Fri",
  Lør: "Sat",
  Søn: "Sun",
  "{name} lader fra kl. {t}": "{name} charges from {t}",
  "Åbn {name}": "Open {name}",
  "Klimaet kører": "The climate is on",
  "Ingen afgang": "No departure",
  Auto: "Auto",
  "I dag": "Today",
  "Denne dag har sin egen afgang.": "This day has its own departure.",
  "Brug ugeplanen": "Use the week plan",
  "Afgang hver {day}": "Departure every {day}",
  "Bilens mål": "The car's target",
  Fast: "Fixed",
  Mindre: "Less",
  Mere: "More",
  Klima: "Climate",
  Ingen: "None",
  "Opdatér EV Planner for at bruge lynmenuen her.": "Update EV Planner to use the quick menu here.",
  "Plan {n} %": "Plan {n} %",
  "Lader nu til {n} %": "Charging now to {n} %",
  "Lad nu til {n} %": "Charge now to {n} %",
  "+{kwh} · klar ca. kl. {t}": "+{kwh} · ready around {t}",
  "Bilen har nok": "The car has enough",
  "Stop · tilbage til planen": "Stop · back to the plan",
  "Bilen har ingen klima i EV Planner. Vælg den under bilen i EV Planner.": "The car has no climate in EV Planner. Choose it under the car in EV Planner.",
  Koldere: "Colder",
  Varmere: "Warmer",
  inde: "inside",
  ude: "outside",
  "Stop klima": "Stop climate",
  "Start klima nu": "Start climate now",
  Morgen: "Morning",
  Middag: "Midday",
  Eftermiddag: "Afternoon",
  Aften: "Evening",
  "I morgen eftermiddag": "Tomorrow afternoon",
  Weekend: "Weekend",
  "Klar {when} (kun denne gang)": "Ready {when} (this time only)",
  "Afgang: {name}": "Departure: {name}",
  "Tilbage til ugeplanen": "Back to the week plan",
  "I morgen": "Tomorrow",
  "Varm bilen op til afgang": "Warm the car up for departure",
  "Gem: klar {when}": "Save: ready {when}",
  "Eller en af jeres afgange": "Or one of your departures",
  "i morgen": "tomorrow",
  "i dag": "today",
  "Klar · {t}°": "Ready · {t}°",
  "Køler til {t}°": "Cooling to {t}°",
  "Varmer op til {t}°": "Warming to {t}°",
  "Næste opladning": "Next charge",
  Ugen: "The week",
  Luk: "Close",
  Hvornår: "When",
  "Ingen planlagt": "None planned",
  Strøm: "Energy",
  "Klar til": "Ready for",
  "lader nu til {n} %": "charging now to {n} %",
  "tilbage til planen": "back to the plan",
  "klimaet starter": "the climate starts",
  "klimaet stopper": "the climate stops",
  "klar {when}": "ready {when}",
  "tilbage til ugeplanen": "back to the week plan",
  "ingen afgang": "no departure",
  "fast mål": "fixed target",
  "bilens mål": "the car's target",
  Ladning: "Charging",
  Slukket: "Off",
  "Ugeplanen lader til {n} % ved næste afgang.": "The week plan charges to {n} % for the next departure.",
  "Se ugen": "See the week",
  "Lad til": "Charge to",
  "Varm op til afgang": "Warm up for departure",
  "varmer op til afgang": "warms up for departure",
  "ingen opvarmning": "no warm-up",
};

export default { id: "energy", views: {}, acts, inputs: {}, css, en };
