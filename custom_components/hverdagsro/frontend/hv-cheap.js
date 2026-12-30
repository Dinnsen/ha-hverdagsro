/* Hverdagsro – prices in quarter hours and starting appliances at the cheapest time (0.32.0).
   Pure helpers (no DOM): they read ctx.hass / ctx.data and can be tested in node (tests/frontend/unit.mjs).

   priceSlots(ctx, {now})                     → [{ at, end, p, kind: "day" | "fc" }] quarter-hour slots, sorted
   nextDeadline(now, hhmm | ctx)              → Date: the next hh:mm after now (settings.cheap_until, default 06:00)
   cheapUntil(ctx)                            → "HH:MM"
   windowAvg(slots, start, minutes)           → { avg, known, covered } for a run starting at start
   cheapestWindow(slots, minutes, {from, until, now}) → { start, end, avg, fits, nowAvg, known, why }
   cost(avg, kwh)                             → kr (2 decimals) or null
   peakTomorrow(slots, minutes, "17:00", now) → { start, end, avg, known } or null when there are no prices for it
   progDefaults(kind, key)                    → { min, kwh, est: true } ("ca." until the family edits them)
   progInfo(a, key, ctx?)                     → the family's own { min, kwh, est: false } from a.progs, else the length
                                                learned from the machine (data.appl_learn), else progDefaults
   startCapability(ctx, a)                    → how Hverdagsro can start appliance a (see below)
   planStart(ctx, a, {program, start, minutes}) / cancelPlan(ctx, a) → Promise<{ ok, mode, reason? }>
   planOf(ctx, a)                             → the stored plan (data.plans[a.id]) while it has not ended, or null
   machineState(ctx, a, cap?)                 → { run, later, finish, progress } from the machine's own entities
   hourly(slots, from, hours)                 → [{ at, end, p, kind, n }] hourly averages (p null when unknown)
   priceSource(ctx) / priceUnit(ctx) / levelOf(p, list) → "Strømligning" / { unit, cur } / "cheap" | "mid" | "dear"

   Times are Dates (or ms); windows start on quarter-hour boundaries and step by absolute time, so a 23- or 25-hour
   day (summer time) needs no special case. */
import { evpState } from "./hv-energy.js";

export const Q = 15 * 60e3;
const HOUR = 3600e3;

const num = (v) => {
  if (v == null || v === "") return NaN;
  const n = typeof v === "number" ? v : parseFloat(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
};
const ms = (v) => {
  if (v == null || v === "") return NaN;
  if (v instanceof Date) return +v;
  if (typeof v === "number") return v < 1e11 ? v * 1000 : v; // epoch seconds or ms
  return Date.parse(v);
};
const dayStart = (d, off = 0) => {
  const x = new Date(d);
  return new Date(x.getFullYear(), x.getMonth(), x.getDate() + off);
};
const platformOf = (ctx, id) => (typeof ctx.platform === "function" ? ctx.platform(id) : ctx.hass?.entities?.[id]?.platform);
const nowOf = (o) => (o && o.now != null ? new Date(o.now) : new Date());
/* The next quarter-hour boundary at or after t (local time, so it is right in any time zone). */
export function ceilQuarter(t) {
  const d = new Date(t);
  if (d.getSeconds() || d.getMilliseconds() || d.getMinutes() % 15) {
    d.setSeconds(0, 0);
    d.setMinutes(Math.floor(d.getMinutes() / 15) * 15 + 15);
  }
  return d;
}
export function floorQuarter(t) {
  const d = new Date(t);
  d.setSeconds(0, 0);
  d.setMinutes(Math.floor(d.getMinutes() / 15) * 15);
  return d;
}

/* ------------------------------------------------------------------ prices */
/* Every price the household's price sensor (settings.price) knows, as quarter hours. Hourly prices become four
   quarters with the same price; a price Home Assistant knows beats a forecast for the same quarter. Sources:
   prices (Strømligning, 15 min {price,start,end}), raw_today/raw_tomorrow (Energi Data Service, Nord Pool),
   today/tomorrow (lists of numbers over the day), prices_today/prices_tomorrow, forecast/forecast_data, a forecast
   sensor of the same integration, and else EV Planner's prices. */
export function priceSlots(ctx, opts = {}) {
  const now = nowOf(opts);
  const t0 = dayStart(now);
  const map = new Map();
  const put = (start, len, p, kind) => {
    if (!Number.isFinite(start) || !Number.isFinite(p) || !(len > 0)) return;
    // A slot shorter than a quarter (never seen) counts as a quarter; longer ones are cut into quarters.
    const n = Math.max(1, Math.round(len / Q));
    for (let i = 0; i < n; i++) {
      const at = start + i * Q;
      const cur = map.get(at);
      if (cur && (cur.kind === "day" || kind === "fc")) continue;
      map.set(at, { at, p, kind });
    }
  };
  /* A list of {start/hour/…, price/value/…} objects, or of plain numbers over one day (dayOff from today). */
  const parse = (list, kind, dayOff = null) => {
    if (!Array.isArray(list) || !list.length) return;
    if (list.every((x) => typeof x === "number" || x == null || (typeof x === "string" && !Number.isNaN(num(x))))) {
      if (dayOff == null) return;
      const a = +dayStart(now, dayOff), b = +dayStart(now, dayOff + 1), len = (b - a) / list.length;
      list.forEach((x, i) => put(a + i * len, len, num(x), kind));
      return;
    }
    const rows = list
      .filter((x) => x && typeof x === "object")
      .map((x) => ({ s: ms(x.start ?? x.hour ?? x.time ?? x.startsAt ?? x.from ?? x.datetime), e: ms(x.end ?? x.till ?? x.endsAt), p: num(x.price ?? x.value ?? x.total ?? x.cost) }))
      .filter((x) => Number.isFinite(x.s) && Number.isFinite(x.p))
      .sort((a, b) => a.s - b.s);
    // Without an end, a slot lasts until the next one (15 or 60 minutes).
    let step = Infinity;
    for (let i = 1; i < rows.length; i++) if (rows[i].s > rows[i - 1].s) step = Math.min(step, rows[i].s - rows[i - 1].s);
    step = step === Infinity ? HOUR : Math.max(Q, Math.min(HOUR, step));
    rows.forEach((x) => put(x.s, Number.isFinite(x.e) && x.e > x.s ? x.e - x.s : step, x.p, kind));
  };
  const id = ctx?.data?.settings?.price;
  const states = ctx?.hass?.states || {};
  const st = id && states[id];
  if (st) {
    const a = st.attributes || {};
    parse(a.prices, "day");
    parse(a.raw_today, "day", 0);
    parse(a.raw_tomorrow, "day", 1);
    parse(a.today, "day", 0);
    parse(a.tomorrow, "day", 1);
    parse(a.prices_today, "day", 0);
    parse(a.prices_tomorrow, "day", 1);
    const fc = Array.isArray(a.forecast) ? a.forecast : Array.isArray(a.forecast_data) ? a.forecast_data : null;
    if (fc) parse(fc, "fc");
    else {
      // A forecast sensor of its own, from the same integration (Strømligning has one), as in the price popup.
      const plat = platformOf(ctx, id), pre = id.split("_")[0];
      const other = Object.keys(states).find((x) => x.startsWith("sensor.") && x !== id && /forecast/.test(x) && (plat ? platformOf(ctx, x) === plat : x.startsWith(pre)) && !/spotprice/.test(x) && Array.isArray(states[x].attributes?.prices));
      if (other) parse(states[other].attributes.prices, "fc");
    }
  }
  if (!map.size) {
    let evp = null;
    try {
      evp = opts.evp !== undefined ? opts.evp : evpState();
    } catch (e) {
      evp = null;
    }
    const list = Array.isArray(evp?.prices) ? evp.prices : [];
    parse(list.filter((x) => !x?.forecast), "day");
    parse(list.filter((x) => x?.forecast), "fc");
  }
  const from = +t0;
  return [...map.values()]
    .filter((x) => x.at + Q > from)
    .sort((a, b) => a.at - b.at)
    .map((x) => ({ at: new Date(x.at), end: new Date(x.at + Q), p: x.p, kind: x.kind }));
}

/* Hourly averages of the quarters from `from` (floored to the hour) for `hours` hours: [{ at, end, p, kind, n }].
   p is null for an hour without any price; kind is "fc" when any of its quarters is a forecast. Steps by absolute
   time, so a summer-time night simply has one hour less or more. */
export function hourly(slots, from, hours = 24) {
  const ix = index(slots);
  const a = new Date(from);
  a.setMinutes(0, 0, 0);
  const out = [];
  for (let i = 0; i < hours; i++) {
    const at = +a + i * HOUR;
    let sum = 0, n = 0, fc = false;
    for (let q = at; q < at + HOUR; q += Q) {
      const s = ix.get(q);
      if (!s) continue;
      sum += s.p;
      n++;
      if (s.kind !== "day") fc = true;
    }
    out.push({ at: new Date(at), end: new Date(at + HOUR), p: n ? sum / n : null, kind: fc ? "fc" : "day", n });
  }
  return out;
}
/* Where the prices come from, in words: the integration's name (Strømligning, Energi Data Service, Nord Pool, Tibber),
   else the sensor's own name. */
const SOURCES = { stromligning: "Strømligning", energidataservice: "Energi Data Service", nordpool: "Nord Pool", nordpool_planner: "Nord Pool", tibber: "Tibber", eloverblik: "Eloverblik", carnot: "Carnot", ev_household_planner: "EV Planner", ev_planner: "EV Planner" };
export function priceSource(ctx) {
  const id = ctx?.data?.settings?.price;
  if (!id) return "";
  const plat = platformOf(ctx, id);
  if (plat && SOURCES[plat]) return SOURCES[plat];
  const name = ctx.hass?.states?.[id]?.attributes?.friendly_name || "";
  const hit = Object.entries({ stromligning: /str(ø|o)mligning/i, energidataservice: /energi ?data ?service/i, nordpool: /nord ?pool/i, tibber: /tibber/i }).find(([, re]) => re.test(name + " " + id));
  return hit ? SOURCES[hit[0]] : name || id;
}
/* The unit of the price sensor ("kr/kWh"), and the currency alone ("kr"). */
export function priceUnit(ctx) {
  const id = ctx?.data?.settings?.price;
  const u = String(ctx?.hass?.states?.[id]?.attributes?.unit_of_measurement || "kr/kWh").replace(/^DKK/i, "kr").replace(/^SEK|^NOK/i, "kr");
  return { unit: u, cur: u.split("/")[0].trim() || "kr" };
}
/* Cheap, ordinary or dear: where p lies among the prices of the coming day (thirds). */
export function levelOf(p, list) {
  const vals = (list || []).filter((v) => v != null && Number.isFinite(v));
  if (p == null || vals.length < 2) return "mid";
  const rank = vals.filter((v) => v < p).length / (vals.length - 1);
  return rank < 1 / 3 ? "cheap" : rank < 2 / 3 ? "mid" : "dear";
}

/* ------------------------------------------------------------------ deadlines */
export const cheapUntil = (ctx) => {
  const v = String(ctx?.data?.settings?.cheap_until || "").replace(".", ":");
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : "06:00";
};
/* The next time it is hh:mm after now: before 06:00 that is today, after it tomorrow. */
export function nextDeadline(now = new Date(), hhmm = "06:00") {
  const s = hhmm && typeof hhmm === "object" ? cheapUntil(hhmm) : String(hhmm || "06:00").replace(".", ":");
  const [H, M] = s.split(":").map(Number);
  const n = new Date(now);
  let d = new Date(n.getFullYear(), n.getMonth(), n.getDate(), H || 0, M || 0);
  if (+d <= +n) d = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, H || 0, M || 0);
  return d;
}

/* ------------------------------------------------------------------ windows */
const index = (slots) => {
  if (slots._ix) return slots._ix;
  const m = new Map();
  for (const s of slots) m.set(+s.at, s);
  Object.defineProperty(slots, "_ix", { value: m, enumerable: false });
  return m;
};
/* The time-weighted average price of a run from start for minutes. covered: every minute of it has a price;
   known: none of them is a forecast. */
export function windowAvg(slots, start, minutes) {
  const ix = index(slots);
  const a = +new Date(start), b = a + Math.max(1, minutes) * 60e3;
  let q = +floorQuarter(a), sum = 0, w = 0, covered = true, known = true;
  for (; q < b; q += Q) {
    const s = ix.get(q);
    const lo = Math.max(a, q), hi = Math.min(b, q + Q);
    if (hi <= lo) continue;
    if (!s) {
      covered = false;
      continue;
    }
    sum += s.p * (hi - lo);
    w += hi - lo;
    if (s.kind !== "day") known = false;
  }
  return { avg: w ? sum / w : null, known: covered && known, covered };
}
/* The cheapest start on a quarter-hour boundary from `from` (default now) so that the run is done by `until`.
   Doesn't fit (too long, or no prices that far) → fits: false and start = from. */
export function cheapestWindow(slots, minutes, opts = {}) {
  const now = nowOf(opts);
  const from = opts.from != null ? new Date(opts.from) : now;
  const until = opts.until != null ? +new Date(opts.until) : null;
  const len = Math.max(1, Math.round(minutes || 0)) * 60e3;
  const here = windowAvg(slots, from, minutes);
  const nowAvg = here.covered ? here.avg : null;
  const last = slots.length ? +slots[slots.length - 1].end : -Infinity;
  const limit = Math.min(until ?? Infinity, last);
  let best = null;
  for (let s = +ceilQuarter(from); s + len <= limit; s += Q) {
    const w = windowAvg(slots, s, minutes);
    if (!w.covered) continue;
    if (!best || w.avg < best.avg - 1e-9) best = { start: s, avg: w.avg, known: w.known };
  }
  if (!best) {
    const why = slots.length && until != null && +from + len > until ? "long" : "prices";
    return { start: new Date(from), end: new Date(+from + len), avg: nowAvg, fits: false, nowAvg, known: here.known, why };
  }
  return { start: new Date(best.start), end: new Date(best.start + len), avg: best.avg, fits: true, nowAvg, known: best.known, why: null };
}
export const cost = (avg, kwh) => (avg == null || kwh == null || !Number.isFinite(+avg) || !Number.isFinite(+kwh) ? null : Math.round(avg * kwh * 100) / 100);
/* The same run started tomorrow at hh:mm (the dearest time of day for most): null when there are no prices for it. */
export function peakTomorrow(slots, minutes, hhmm = "17:00", now = new Date()) {
  const [H, M] = String(hhmm).replace(".", ":").split(":").map(Number);
  const n = new Date(now);
  const start = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, H || 0, M || 0);
  const w = windowAvg(slots, start, minutes);
  if (!w.covered) return null;
  return { start, end: new Date(+start + Math.max(1, minutes) * 60e3), avg: w.avg, known: w.known };
}

/* ------------------------------------------------------------------ programmes */
/* Rough lengths and energy of the usual programmes, marked as estimates ("ca.") until the family edits them. */
const PROG = {
  dish: [[/eco/, 220, 0.85], [/intensi|pots|pan/, 135, 1.5], [/auto/, 150, 1.1], [/night|nat|silence|quiet/, 210, 0.95], [/glas|delicate|skån|skaan/, 110, 0.8], [/quick|kurz|kort|express|speed|short|hurtig/, 60, 0.9], [/pre_?rinse|forskyl/, 15, 0.05], [null, 180, 1.0]],
  washer: [[/eco.*40.*60|4060/, 210, 0.75], [/eco/, 200, 0.7], [/cotton|bomuld|koge|90/, 150, 1.3], [/super|quick|kort|speed|express|hurtig|15|30/, 45, 0.4], [/wool|uld|silk|silke|delicate|fin/, 50, 0.3], [/mix|easy|synth|stryg/, 90, 0.7], [/rinse|skyl|spin|centrif/, 25, 0.1], [null, 120, 0.9]],
  dryer: [[/cotton|bomuld|cupboard|skab/, 150, 2.2], [/synth|mix|easy|stryg/, 90, 1.2], [/time|tid|refresh|opfrisk|cold|kold/, 40, 0.6], [/wool|uld|delicate|fin/, 60, 0.5], [null, 140, 2.0]],
  oven: [[/pyro|clean|rens/, 120, 3.0], [null, 60, 1.0]],
  hob: [[null, 30, 0.8]],
  coffee: [[null, 2, 0.05]],
  vacuum: [[null, 60, 0.05]],
  mower: [[null, 90, 0.1]],
  heatpump: [[null, 60, 1.0]],
  hood: [[null, 30, 0.05]],
  vent: [[null, 60, 0.03]],
};
export function progDefaults(kind, key = "") {
  const k = String(key || "").toLowerCase();
  const list = PROG[kind] || [[null, 60, 1.0]];
  const hit = list.find(([re]) => re && re.test(k)) || list[list.length - 1];
  let min = hit[1];
  // Home Connect writes the length into some keys: …_quick_45, …_super_15.
  const m = k.match(/(?:quick|kurz|kort|express|speed|super|short|hurtig)_?(\d{2,3})(?!\d)/);
  if (m && +m[1] >= 10 && +m[1] <= 240) min = +m[1];
  return { min, kwh: hit[2], est: true };
}
/* The family's own length and energy for a programme (a.progs), else what Hverdagsro learned from the machine's own
   runs (ctx.data.appl_learn, minutes only), else the estimate. learned: true when the length was learned. */
export function progInfo(a, key = "", ctx = null) {
  const own = a?.progs && key && a.progs[key];
  if (own && own.min > 0) return { min: +own.min, kwh: own.kwh != null ? +own.kwh : progDefaults(a.kind, key).kwh, est: own.kwh == null };
  const def = progDefaults(a?.kind, key);
  const got = key && ctx?.data?.appl_learn?.[a?.id]?.[key];
  if (got && got.min > 0) return { min: +got.min, kwh: def.kwh, est: true, learned: true };
  return def;
}
/* Home Assistant's own words for a value of an entity (a select's option, an enum sensor's state), or null.
   The value is formatted as if it were the entity's state – a copy of the state object with that state – because some
   Home Assistant versions ignore formatEntityState's second argument and format the current state instead (0.32.1:
   every programme chip said "Unknown", every option "Unavailable"). Untranslated keys and the words for unknown/
   unavailable are refused, so the caller falls back to its own words. */
export function formatAs(ctx, st, value) {
  const f = ctx?.hass?.formatEntityState;
  if (!st || typeof f !== "function" || value == null) return null;
  const v = String(value);
  try {
    const out = f({ ...st, state: v });
    const s = out == null ? "" : String(out).trim();
    if (!s || s === v || /^[a-z0-9_.+-]+$/.test(s)) return null;
    if (!/^(unknown|unavailable)$/.test(v) && /^(unknown|unavailable|ukendt|utilgængelig|ikke tilgængelig|none|ingen)$/i.test(s)) return null;
    return s;
  } catch (e) {
    return null;
  }
}
const isEn = (ctx) => (typeof ctx?.lang === "function" ? ctx.lang() : "da") === "en";
/* Home Connect's programmes in plain words [da, en] (the part after the group words). */
const PW = {
  ristretto: ["Ristretto"], espresso: ["Espresso"], espresso_macchiato: ["Espresso macchiato"], coffee: ["Kaffe", "Coffee"], x_l_coffee: ["Stor kaffe", "XL coffee"], caffe_grande: ["Caffè grande"],
  cappuccino: ["Cappuccino"], latte_macchiato: ["Latte macchiato"], caffe_latte: ["Caffè latte"], milk_froth: ["Mælkeskum", "Milk froth"], warm_milk: ["Varm mælk", "Warm milk"], hot_water: ["Varmt vand", "Hot water"],
  espresso_doppio: ["Espresso doppio"], kleiner_brauner: ["Kleiner Brauner"], grosser_brauner: ["Großer Brauner"], verlaengerter: ["Verlängerter"], verlaengerter_braun: ["Verlängerter braun"], wiener_melange: ["Wiener Melange"],
  flat_white: ["Flat white"], cortado: ["Cortado"], cafe_cortado: ["Café cortado"], cafe_con_leche: ["Café con leche"], cafe_au_lait: ["Café au lait"], doppio: ["Doppio"], kaapi: ["Kaapi"], koffie_verkeerd: ["Koffie verkeerd"],
  galao: ["Galão"], garoto: ["Garoto"], americano: ["Americano"], red_eye: ["Red eye"], black_eye: ["Black eye"], dead_eye: ["Dead eye"],
  eco_50: ["Eco 50°"], auto_1: ["Auto 35–45°"], auto_2: ["Auto 45–65°"], auto_3: ["Auto 65–75°"], intensiv_70: ["Intensiv 70°", "Intensive 70°"], intensiv_45: ["Intensiv 45°", "Intensive 45°"], intensiv_power: ["Intensiv", "Intensive"],
  glas_40: ["Glas 40°", "Glass 40°"], glass_care: ["Glas", "Glass"], quick_45: ["Hurtig 45°", "Quick 45°"], quick_65: ["Hurtig 65°", "Quick 65°"], kurz_60: ["Kort 60°", "Short 60°"], pre_rinse: ["Forskyl", "Pre-rinse"],
  night_wash: ["Nat", "Night"], machine_care: ["Maskinpleje", "Machine care"], express_sparkle_65: ["Express 65°"], steam_fresh: ["Damp", "Steam fresh"], maximum_cleaning: ["Maks. rengøring", "Maximum cleaning"], mixed_load: ["Blandet", "Mixed load"],
  hot_air: ["Varmluft", "Hot air"], hot_air_eco: ["Varmluft eco", "Hot air eco"], top_bottom_heating: ["Over-/undervarme", "Top/bottom heat"], top_bottom_heating_eco: ["Over-/undervarme eco", "Top/bottom heat eco"], pizza_setting: ["Pizza"],
  slow_cook: ["Langtidsstegning", "Slow cook"], hot_air_grilling: ["Varmluftgrill", "Hot air grill"], intensive_heat: ["Intensiv varme", "Intensive heat"], grill_large_area: ["Grill, stor", "Grill, large"], grill_small_area: ["Grill, lille", "Grill, small"],
  bottom_heating: ["Undervarme", "Bottom heat"], defrost: ["Optøning", "Defrost"], preheat_ovenware: ["Forvarm service", "Warm dishes"], sabbath_programme: ["Sabbat", "Sabbath"], desiccation: ["Tørring", "Drying"], keep_warm: ["Hold varm", "Keep warm"],
  pyrolysis: ["Pyrolyse", "Pyrolysis"], cleaning_pyrolysis: ["Pyrolyse", "Pyrolysis"], hot_air_30_steam: ["Varmluft + damp", "Hot air + steam"], microwave: ["Mikroovn", "Microwave"],
  cotton: ["Bomuld", "Cotton"], cotton_eco_4060: ["Eco 40-60"], cotton_cotton_eco: ["Bomuld eco", "Cotton eco"], easy_care: ["Strygelet", "Easy care"], mix: ["Mix"], wool: ["Uld", "Wool"], wool_finish: ["Uld", "Wool"],
  delicates_silk: ["Fint/silke", "Delicates/silk"], sensitive: ["Skånsom", "Sensitive"], synthetic: ["Syntetisk", "Synthetics"], time_cold: ["Tid, kold", "Time, cold"], time_warm: ["Tid, varm", "Time, warm"], shirts_blouses: ["Skjorter", "Shirts"],
  super_153045_super_15: ["Super 15"], super_153045_super_1530: ["Super 15/30"], drum_clean: ["Tromlerens", "Drum clean"], rinse: ["Skyl", "Rinse"], spin_spin_drain: ["Centrifugering", "Spin"], towels: ["Håndklæder", "Towels"],
};
function progTail(key) {
  let tail = String(key).split(/_program_/).pop().replace(/^(dishcare|laundry_care|cooking|consumer_products)_\w+?_/, "");
  // Home Connect's group words: beverage_espresso → espresso, coffee_world_cortado → cortado, heating_mode_hot_air → hot_air.
  const GROUP = /^(beverage|coffee_world|dishcare|dishwasher|laundry|care|washer|dryer|washer_dryer|cooking|oven|heating|mode|common|coffee_maker|consumer_products)_/;
  while (GROUP.test(tail) && tail.replace(GROUP, "")) tail = tail.replace(GROUP, "");
  return tail;
}
const pretty = (s) => {
  const w = String(s || "").replace(/_/g, " ").trim();
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : "";
};
/* A programme key in words: dishcare_dishwasher_program_eco_50 → "Eco 50°", …_beverage_coffee → "Kaffe". Hverdagsro's
   own words first (in the panel's language), then Home Assistant's translation, else the key in words. Never "Unknown". */
export function progLabel(ctx, key, selectId = null) {
  if (!key || /^(unknown|unavailable|none)$/.test(String(key))) return "";
  const tail = progTail(key);
  const w = PW[tail];
  if (w) return isEn(ctx) ? w[1] || w[0] : w[0];
  const st = selectId && ctx?.hass?.states?.[selectId];
  const ha = formatAs(ctx, st, key);
  if (ha) return ha;
  const words = pretty(tail);
  return words ? (/dishcare|laundry_care/.test(key) && /\d{2}$/.test(words) ? words + "°" : words) : String(key);
}
/* Home Connect's option values in words [da, en] (the part after enum_type_). */
const OW = {
  bean_amount_very_mild: ["Meget mild", "Very mild"], bean_amount_mild: ["Mild"], bean_amount_mild_plus: ["Mild+"], bean_amount_normal: ["Normal"], bean_amount_normal_plus: ["Normal+"], bean_amount_strong: ["Stærk", "Strong"],
  bean_amount_strong_plus: ["Stærk+", "Strong+"], bean_amount_very_strong: ["Meget stærk", "Very strong"], bean_amount_very_strong_plus: ["Meget stærk+", "Very strong+"], bean_amount_extra_strong: ["Ekstra stærk", "Extra strong"],
  bean_amount_double_shot: ["Dobbelt shot", "Double shot"], bean_amount_double_shot_plus: ["Dobbelt shot+", "Double shot+"], bean_amount_double_shot_plus_plus: ["Dobbelt shot++", "Double shot++"], bean_amount_triple_shot: ["Tredobbelt shot", "Triple shot"],
  bean_amount_triple_shot_plus: ["Tredobbelt shot+", "Triple shot+"], bean_amount_coffee_ground: ["Formalet kaffe", "Ground coffee"],
  drying_target_iron_dry: ["Strygetørt", "Iron dry"], drying_target_gentle_dry: ["Skånsomt tørt", "Gentle dry"], drying_target_cupboard_dry: ["Skabstørt", "Cupboard dry"], drying_target_cupboard_dry_plus: ["Skabstørt+", "Cupboard dry+"], drying_target_extra_dry: ["Ekstra tørt", "Extra dry"],
  spin_speed_off: ["Ingen", "None"], temperature_cold: ["Koldt", "Cold"], temperature_ul_cold: ["Koldt", "Cold"], temperature_ul_warm: ["Varmt", "Warm"], temperature_ul_hot: ["Hedt", "Hot"], temperature_ul_extra_hot: ["Meget hedt", "Extra hot"],
};
/* A Home Connect option value (consumer_products_coffee_maker_enum_type_bean_amount_strong) in words, or null when it
   isn't one Hverdagsro knows. */
export function optWord(ctx, key) {
  const k = String(key || "");
  if (!/enum_type_/.test(k)) return null;
  const tail = k.replace(/^.*?enum_type_/, "");
  const w = OW[tail];
  if (w) return isEn(ctx) ? w[1] || w[0] : w[0];
  let m = tail.match(/(?:^|_)(?:g_c_)?(\d{2,3})_?c$/) || tail.match(/_g_c_(\d{2,3})$/);
  if (m) return `${m[1]}°`;
  m = tail.match(/_r_p_m_(\d{3,4})$/);
  if (m) return isEn(ctx) ? `${m[1]} rpm` : `${m[1]} omdr.`;
  return null;
}

/* ------------------------------------------------------------------ what can start the appliance
   startCapability(ctx, a) → {
     mode: "hc" (Home Connect, start or finish in …) | "own" (the family's own "start cheapest" button/script)
         | "plug" (Hverdagsro switches a.entity's plug on at the start) | "remind" (a message at the start) | "none",
     device_id, remote (Remote start allowed: true/false, null when unknown), power (true/false/null),
     option: "start_in" | "finish_in" | null, step (seconds, ≥ 60), programs: [{ key, label }], selected, active,
     stop (the stop button), state (operation state value), ents: { remote, power, startIn, finishIn, selected, active,
     state, finish, progress, stop, pause, resume, plug, own } }
   Entities are matched on the same device and platform by translation_key, and by the end of the entity id only as a
   fallback. a.start: "auto" (default) | "plug" | "remind" | "off". */
const TK = {
  remote: [["remote_start", "remote_start_allowance", "remote_start_allowed", "remote_control_start_allowed"], /_remote_start(_allow(ed|ance))?(_state)?$/],
  power: [["power", "power_state"], /_power(_state)?$/],
  startIn: [["start_in_relative", "start_in"], /_start_in(_relative)?$/],
  finishIn: [["finish_in_relative", "finish_in"], /_finish_in(_relative)?$/],
  selected: [["selected_program"], /_selected_program$/],
  active: [["active_program"], /_active_program$/],
  state: [["operation_state"], /_operation_state$/],
  finish: [["finish_time", "program_finish_time"], /_(program_)?finish_time$/],
  progress: [["program_progress"], /_program_progress$/],
  stop: [["stop_program"], /_stop(_program)?$/],
  pause: [["pause_program"], /_pause(_program)?$/],
  resume: [["resume_program"], /_resume(_program)?$/],
  // 0.90.0: the oven's temperature and the timer (oven, hob)
  setpoint: [["setpoint_temperature"], /_setpoint_temperature$/],
  alarm: [["alarm_clock"], /_alarm_clock$/],
};
const DOM = { remote: "binary_sensor", power: "switch", startIn: "number", finishIn: "number", selected: "select", active: "select", state: "sensor", finish: "sensor", progress: "sensor", stop: "button", pause: "button", resume: "button", setpoint: "number", alarm: "number" };
const OWN_RE = { dish: /opvask|dish/i, washer: /vaske|washer|washing/i, dryer: /tørre|torre|dryer|tumbler/i };

function deviceEntities(ctx, a) {
  const reg = ctx.hass?.entities || {};
  const dev = reg[a.entity]?.device_id || null;
  if (!dev) return { dev: null, list: [] };
  const plat = reg[a.entity]?.platform;
  const list = Object.values(reg).filter((e) => e && e.device_id === dev && (!plat || !e.platform || e.platform === plat) && ctx.hass.states?.[e.entity_id]);
  return { dev, list };
}
function pick(list, key) {
  const [keys, re] = TK[key], dom = DOM[key] + ".";
  const ofDom = list.filter((e) => e.entity_id.startsWith(dom));
  return (ofDom.find((e) => keys.includes(e.translation_key)) || ofDom.find((e) => re.test(e.entity_id)))?.entity_id || null;
}
function ownStart(ctx, a) {
  const re = OWN_RE[a.kind];
  if (!re) return null;
  const ids = Object.keys(ctx.hass?.states || {});
  const nm = (id) => id + " " + (ctx.hass.states[id]?.attributes?.friendly_name || "");
  return ids.find((id) => /^(input_button|button|script)\./.test(id) && re.test(nm(id)) && /billig|cheap/i.test(nm(id))) || null;
}
const onOff = (ctx, id) => {
  const v = id && ctx.hass.states[id]?.state;
  return v === "on" ? true : v === "off" ? false : null;
};

export function startCapability(ctx, a) {
  const cap = { mode: "none", device_id: null, remote: null, power: null, option: null, step: 60, programs: [], selected: null, active: null, stop: null, state: null, ents: {} };
  if (!a || !ctx?.hass) return cap;
  const want = a.start || "auto";
  const { dev, list } = deviceEntities(ctx, a);
  cap.device_id = dev;
  const e = {};
  for (const k of Object.keys(TK)) e[k] = pick(list, k);
  cap.ents = e;
  const hc = !!dev && ctx.hass.entities?.[a.entity]?.platform === "home_connect";
  if (hc) {
    cap.remote = onOff(ctx, e.remote);
    cap.power = onOff(ctx, e.power);
    const startIn = e.startIn && ctx.hass.states[e.startIn], finishIn = e.finishIn && ctx.hass.states[e.finishIn];
    const laundry = a.kind === "washer" || a.kind === "dryer";
    cap.option = startIn && finishIn ? (laundry ? "finish_in" : "start_in") : startIn ? "start_in" : finishIn ? "finish_in" : laundry ? "finish_in" : "start_in";
    const num_ = cap.option === "start_in" ? startIn || finishIn : finishIn || startIn;
    const step = num(num_?.attributes?.step);
    cap.step = Math.max(60, Number.isFinite(step) ? step : 60);
    const sel = e.selected || e.active;
    const valid = (v) => v && !["unknown", "unavailable", "none", ""].includes(String(v));
    cap.selected = valid(ctx.hass.states[e.selected]?.state) ? ctx.hass.states[e.selected].state : null;
    cap.active = valid(ctx.hass.states[e.active]?.state) ? ctx.hass.states[e.active].state : null;
    const opts = (sel && ctx.hass.states[sel]?.attributes?.options) || [];
    cap.programs = opts.filter(valid).map((key) => ({ key, label: progLabel(ctx, key, sel) }));
    cap.stop = e.stop;
    cap.state = e.state ? ctx.hass.states[e.state]?.state ?? null : null;
    // Home Connect keeps the last programme in "active program" after it ended or a delayed start was stopped: it only
    // counts while the machine runs, waits for its delayed start or is paused (0.74.2: the stale one won over the
    // programme the family picked, and Start nu started it).
    const op = String(cap.state ?? "").toLowerCase().replace(/\s+/g, "_");
    if (cap.active && op && !["unknown", "unavailable"].includes(op) && !RUN_STATES.has(op) && !/^(delayed_?start|aborting|finishing)$/.test(op)) cap.active = null;
  }
  const own = ownStart(ctx, a);
  if (own) e.own = own;
  // Only a real power switch or outlet: never just the device's first switch (a hob's child lock, a fridge's super mode).
  const outlet = list.find((x) => x.entity_id.startsWith("switch.") && ctx.hass.states[x.entity_id]?.attributes?.device_class === "outlet")?.entity_id;
  const plug = /^switch\./.test(a.entity) ? a.entity : e.power || outlet || null;
  if (plug) e.plug = plug;
  if (want === "off") cap.mode = "none";
  else if (want === "plug") cap.mode = plug ? "plug" : "none";
  else if (want === "remind") cap.mode = "remind";
  else cap.mode = hc ? "hc" : own ? "own" : "none";
  return cap;
}

/* The stored plan of a, while it has not ended. */
export const planOf = (ctx, a, now = Date.now()) => {
  const p = a && ctx?.data?.plans?.[a.id];
  if (!p || !(Date.parse(p.end) > +new Date(now))) return null;
  // 0.90.0: "Når I går" (the robot vacuum) is no planned time; it is shown on the robot's own card only
  if (p.mode === "leave") return null;
  // A Home Connect plan lives on the machine: when the machine neither runs nor waits for its delayed start (stopped,
  // started and finished, or the start never took), the stored plan is over – a short grace for the machine to answer.
  if (p.mode === "hc" && +new Date(now) - Date.parse(p.created || p.start) > PLAN_GRACE) {
    const cap = startCapability(ctx, a);
    if (cap.mode === "hc" && cap.state != null && !["unknown", "unavailable"].includes(String(cap.state))) {
      const ms = machineState(ctx, a, cap);
      if (!ms.run && !ms.later) return null;
    }
  }
  return p;
};
const PLAN_GRACE = 3 * 60e3;
let STOP_WAIT = 1500;
/* Tests only: how long a start waits after stopping a delayed start. */
export const _setStopWait = (ms) => (STOP_WAIT = ms);
/* What the machine is doing, from its own entities: { run (running or paused), later (a delayed start is set),
   finish (Date or null), progress (0–100 or null) }. */
const RUN_STATES = new Set(["run", "running", "pause", "paused", "actionrequired", "action_required"]);
export function machineState(ctx, a, cap = startCapability(ctx, a)) {
  const S = ctx?.hass?.states || {};
  const op = String(cap.state ?? S[a?.entity]?.state ?? "").toLowerCase().replace(/\s+/g, "_");
  const run = RUN_STATES.has(op) || (a?.entity?.startsWith("sensor.") && /^(run|running|kører|washing|drying|wash|dry|rinse|spin)$/.test(op));
  const later = op === "delayedstart" || op === "delayed_start";
  const fs = cap.ents?.finish && S[cap.ents.finish], f = fs?.state;
  let t = f && !["unknown", "unavailable", ""].includes(f) ? Date.parse(f) : NaN;
  let start = null;
  // a delayed start: Home Connect's finish is "now + the programme" (without the wait); the wait is in its options
  // (start in / finish in, seconds from when they were last told), so the real start and finish follow from those
  if (later) {
    const at = (id) => {
      const st = id && S[id], v = num(st?.state);
      return Number.isFinite(v) && v > 0 ? Date.parse(st.last_updated || st.last_changed || "") + v * 1000 : NaN;
    };
    const fin = at(cap.ents?.finishIn), beg = at(cap.ents?.startIn);
    const dur = Number.isFinite(t) && fs ? t - Date.parse(fs.last_updated || fs.last_changed || "") : NaN;
    if (Number.isFinite(fin)) {
      t = fin;
      if (Number.isFinite(dur) && dur > 0) start = new Date(fin - dur);
    } else if (Number.isFinite(beg)) {
      start = new Date(beg);
      t = Number.isFinite(dur) && dur > 0 ? beg + dur : NaN;
    }
  }
  const pr = num(cap.ents?.progress && S[cap.ents.progress]?.state);
  return { run, later, start, finish: Number.isFinite(t) ? new Date(t) : null, progress: Number.isFinite(pr) ? pr : null };
}

/* ------------------------------------------------------------------ starting (Agent 3 builds the UI on these) */
async function svc(ctx, domain, service, data) {
  try {
    await ctx.hass.callService(domain, service, data);
    return { ok: true };
  } catch (err) {
    return { ok: false, err: err?.message || String(err) };
  }
}
async function remember(ctx, a, start, end, program, mode, label = "") {
  try {
    await ctx.hass.callWS({ type: "hverdagsro/appliance/plan", appliance: a.id, start: new Date(start).toISOString(), end: new Date(end).toISOString(), program: program || "", label: String(label || "").slice(0, 80), mode });
    // Shown at once; the backend's next state says the same.
    if (ctx.data) ctx.data.plans = { ...(ctx.data.plans || {}), [a.id]: { start: new Date(start).toISOString(), end: new Date(end).toISOString(), program: program || "", label: String(label || ""), mode, by: ctx.me?.id || null, created: new Date().toISOString() } };
    return true;
  } catch (err) {
    return false;
  }
}
/* Home Connect's answer when the door is not closed (SDK.Error.WrongDoorState). */
export { svc as callSvc, remember as rememberPlan };
export const doorRefused = (err) => /WrongDoorState|door is not closed/i.test(String(err || ""));
export const DOOR_TEXT = "Lågen er ikke lukket ordentligt. Luk den, og prøv igen.";
/* Start a at `start` (Date/ms; now or earlier = start now) with `program` for about `minutes`.
   → { ok, mode, reason?: "remote" | "program" | "none" | "door" | "failed", err?, sent?: the Home Connect data } */
export async function planStart(ctx, a, { program = null, start = Date.now(), minutes = null, label = "", options = null } = {}) {
  const cap = startCapability(ctx, a);
  const now = Date.now();
  const prog = program || cap.selected || cap.active || null;
  const min = minutes || progInfo(a, prog || "", ctx).min;
  const at = Math.max(now, +new Date(start));
  const end = at + min * 60e3;
  if (cap.mode === "none") return { ok: false, mode: cap.mode, reason: "none" };
  if (cap.mode === "hc") {
    // Remote start off: nothing is sent; the family presses Fjernstart on the machine first.
    if (cap.remote === false) return { ok: false, mode: "hc", reason: "remote" };
    if (!prog) return { ok: false, mode: "hc", reason: "program" };
    if (cap.power === false && cap.ents.power) await svc(ctx, "switch", "turn_on", { entity_id: cap.ents.power });
    // A delayed start already waiting on the machine: stop it first, or the machine keeps its own (0.74.2).
    if (cap.stop && machineState(ctx, a, cap).later) {
      await svc(ctx, "button", "press", { entity_id: cap.stop });
      await new Promise((r) => setTimeout(r, STOP_WAIT));
    }
    const step = cap.step || 60;
    // 0.90.0: the programme's own options (the washer's temperature, the dryer's target, the oven's temperature)
    const data = { device_id: cap.device_id, affects_to: "active_program", program: prog, ...(options || {}) };
    let opt = null, secs = 0;
    if (cap.option === "finish_in") {
      secs = Math.ceil((end - now) / 1000 / step) * step;
      opt = "b_s_h_common_option_finish_in_relative";
    } else {
      secs = Math.round((at - now) / 1000 / step) * step;
      opt = "b_s_h_common_option_start_in_relative";
    }
    // Start now sends "start in 0": without it the machine keeps the delay it was last given (0.74.2: "Start nu" at
    // 14.11 waited eight hours). A machine that refuses the option starts without it.
    if (secs > 0 || opt === "b_s_h_common_option_start_in_relative") data[opt] = Math.max(0, secs);
    let r = await svc(ctx, "home_connect", "set_program_and_options", data);
    // 0.86.1: the machine refuses while its door is open; trying again in other ways would not help
    if (!r.ok && doorRefused(r.err)) return { ok: false, mode: "hc", reason: "door", err: r.err, sent: data };
    if (!r.ok && secs === 0 && opt in data) {
      delete data[opt];
      r = await svc(ctx, "home_connect", "set_program_and_options", data);
    }
    // a machine that refuses one of the options starts the programme with its own
    if (!r.ok && options && Object.keys(options).length) {
      for (const k of Object.keys(options)) delete data[k];
      r = await svc(ctx, "home_connect", "set_program_and_options", data);
    }
    if (!r.ok && cap.option === "finish_in" && secs > 0) {
      const alt = { ...data };
      delete alt[opt];
      alt.laundry_care_washer_option_finish_in_relative = secs;
      r = await svc(ctx, "home_connect", "set_program_and_options", alt);
      if (r.ok) Object.assign(data, alt);
    }
    if (!r.ok && secs > 0) {
      // Last resort: the option number and the active programme by hand.
      const n = cap.option === "finish_in" ? cap.ents.finishIn : cap.ents.startIn;
      if (n && cap.ents.active) {
        const r1 = await svc(ctx, "number", "set_value", { entity_id: n, value: secs });
        const r2 = r1.ok ? await svc(ctx, "select", "select_option", { entity_id: cap.ents.active, option: prog }) : r1;
        r = r2;
      }
    }
    if (!r.ok) return { ok: false, mode: "hc", reason: "failed", err: r.err, sent: data };
    await remember(ctx, a, at, end, prog, "hc", label || progLabel(ctx, prog));
    return { ok: true, mode: "hc", sent: data, start: new Date(at), end: new Date(end) };
  }
  if (cap.mode === "own") {
    const id = cap.ents.own, d = id.split(".")[0];
    const r = await svc(ctx, d === "script" ? "script" : d, d === "script" ? "turn_on" : "press", { entity_id: id });
    return r.ok ? { ok: true, mode: "own" } : { ok: false, mode: "own", reason: "failed", err: r.err };
  }
  // plug / remind: the backend switches on or sends the message at the start.
  const ok = await remember(ctx, a, at, end, prog, cap.mode, label || (prog ? progLabel(ctx, prog) : ""));
  return ok ? { ok: true, mode: cap.mode, start: new Date(at), end: new Date(end) } : { ok: false, mode: cap.mode, reason: "failed" };
}
/* Cancel a planned start: Home Connect's Stop button, and the stored plan. */
export async function cancelPlan(ctx, a) {
  const cap = startCapability(ctx, a);
  let ok = true, err;
  if (cap.mode === "hc" && cap.stop) {
    const r = await svc(ctx, "button", "press", { entity_id: cap.stop });
    ok = r.ok;
    err = r.err;
  }
  try {
    await ctx.hass.callWS({ type: "hverdagsro/appliance/plan_cancel", appliance: a.id });
  } catch (e) {
    /* nothing stored (or an older backend) */
  }
  if (ctx.data?.plans?.[a.id]) {
    const { [a.id]: _gone, ...rest } = ctx.data.plans;
    ctx.data.plans = rest;
  }
  return ok ? { ok: true, mode: cap.mode } : { ok: false, mode: cap.mode, reason: "failed", err };
}

/* The module itself: nothing on screen (Agent 3's hv-elpris.js draws the sheets). */
export default { id: "cheap", views: {}, acts: {}, inputs: {}, css: "", en: {} };
