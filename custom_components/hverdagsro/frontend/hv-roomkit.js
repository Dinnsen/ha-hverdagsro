/* Hverdagsro – the room kit (0.32.0): what a room is and what is in it, for the room page (Rum v5), the room picker and
   the appliances. Everything comes from the household's own Home Assistant: Husbyggeren's rooms (ctx.data.house) or,
   when nothing is drawn, the areas; the entities of the area and its devices; the recorder's history, logbook and
   statistics. Nothing is made up.

   From hv-rooms.js (unchanged): meta, roomLights, areaEntities, roomEntities, scene, lightCall, PRESETS, roomCfg,
   findRoom (accepts "area:<area_id>"), areaRoom.

   allRooms(ctx)                       → [room] Husbyggeren's rooms, or the areas as { id: "area:<id>", name, area, rtype }
   roomEnts(ctx, room, { domains, dcs, hidden }) → [entity_id] in the room (its area, its devices, things drawn in it)
   roomScenes(ctx, room)               → [{ id, kind: "ha" | "preset" | "mood", name, entity?, scope?, mood? }]
   roomMedia(ctx, room)                → [entity_id] media players, playing first
   roomClimate(ctx, room)              → { main, ids, current, target, mode, modes, hum, fans, humidifiers } | null
   roomAir(ctx, room)                  → { temp, hum, pm25, voc, co2, aqi, ids: { temp, hum, pm25, voc, co2, aqi } }
   roomSafety(ctx, room)               → [{ id, kind, on, state, at, name }] most recent first
   roomBatteries(ctx, room)            → [{ id, level, low, name, device }] lowest first (diagnostic ones too)
   motionAgo(ctx, room)                → minutes since the last motion (0 = now), null without a motion sensor
   roomToday(ctx, ids)                 → [{ when, id, state, name }] since midnight (logbook, 60 s cache), null loading
   usage(ctx, ids, days = 30)          → { [id]: { n, days, evenings, typical: "HH:MM" | null } } (history, 1 h cache),
                                         null while loading. A scene's activation is a state change; a light's is off→on.
   stats(ctx, id, days = 7)            → [{ at, mean, min, max, state }] (recorder statistics, 1 h cache), null loading
   careItems(ctx, room)                → [{ id, kind, level: "alarm" | "attention", entity, value?, appl? }]
   alertLevel(ctx, room)               → "calm" | "attention" | "alarm"
   roomRoutines(ctx, room)             → [{ id, name, at: "HH:MM", on, last, weekdays }] the area's time-triggered
                                         automations (admins), null while loading
   personsHome(ctx)                    → [member] home now (house level)
   undoScene(room)                     → "hv_undo_<room>": the scene Sluk alt snapshots the lamps into */
import * as House from "./hv-house.js";
import { meta, roomLights, areaEntities, roomEntities, scene, lightCall, PRESETS, roomCfg, findRoom, areaRoom, dedupePlayers } from "./hv-rooms.js";
import { appliancesInRoom, details } from "./hv-appliances.js";

export { meta, roomLights, areaEntities, roomEntities, scene, lightCall, PRESETS, roomCfg, findRoom, areaRoom };

const BAD = new Set(["unavailable", "unknown"]);
const num = (v) => {
  const n = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const dcOf = (ctx, id) => ctx.hass?.states?.[id]?.attributes?.device_class || null;
const reg = (ctx, id) => ctx.hass?.entities?.[id] || null;
const isHidden = (ctx, id) => {
  const e = reg(ctx, id);
  return !!(e && (e.hidden || e.hidden_by || e.entity_category));
};
const roomObj = (ctx, room) => (room && typeof room === "object" ? room : findRoom(ctx, room));
const sinceMidnight = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};
const pad = (n) => String(n).padStart(2, "0");

/* ------------------------------------------------------------------ rooms */
export function allRooms(ctx) {
  let rooms = [];
  try {
    rooms = House.houseModel(ctx).rooms || [];
  } catch (e) {
    rooms = ctx.data?.house?.rooms || [];
  }
  if (rooms.length) return rooms.map((r) => meta(ctx, r));
  return Object.values(ctx.hass?.areas || {})
    .slice()
    .sort((a, b) => String(a.name).localeCompare(String(b.name), "da"))
    .map((a) => areaRoom(ctx, "area:" + a.area_id))
    .filter(Boolean)
    .map((r) => meta(ctx, r));
}

/* Every entity in the room: the room's area (the entity's own area or its device's), the things drawn in it in
   Husbyggeren (incl. their appliances) and its own light. domains/dcs narrow it; hidden: also hidden and
   diagnostic/config entities. */
export function roomEnts(ctx, room, { domains = null, dcs = null, hidden = false } = {}) {
  const r = roomObj(ctx, room);
  if (!r) return [];
  const m = meta(ctx, r);
  const states = ctx.hass?.states || {};
  const ids = new Set();
  if (m.area) for (const id of Object.keys(states)) if (ctx.area(id) === m.area) ids.add(id);
  if (!m.pseudo && typeof House.roomItemEntities === "function") for (const id of House.roomItemEntities(ctx, m.id)) if (states[id]) ids.add(id);
  if (m.light && states[m.light]) ids.add(m.light);
  const dom = domains ? new Set([].concat(domains)) : null, dc = dcs ? new Set([].concat(dcs)) : null;
  return [...ids].filter((id) => (!dom || dom.has(id.split(".")[0])) && (!dc || dc.has(dcOf(ctx, id))) && (hidden || !isHidden(ctx, id)));
}

/* The room's moods: the area's scenes and scripts in Home Assistant, Hverdagsro's own presets, and the moods the
   family (house.rooms[i].page.moods) or I (room_prefs[roomId].moods) saved. */
export function roomScenes(ctx, room) {
  const r = roomObj(ctx, room);
  if (!r) return [];
  const m = meta(ctx, r);
  const out = [];
  for (const id of roomEnts(ctx, m, { domains: ["scene", "script"] })) out.push({ id, kind: "ha", name: ctx.name(id), entity: id });
  const lights = roomLights(ctx, m);
  if (lights.length) {
    const slots = m.rtype === "kid" ? scene(ctx, m, lights).slots : [];
    for (const p of PRESETS(m, lights, slots)) out.push({ id: p[0], kind: "preset", name: ctx.t(p[1]), preset: p });
  }
  const fam = Array.isArray(m.page?.moods) ? m.page.moods : [];
  const mine = Array.isArray(ctx.me?.room_prefs?.[m.id]?.moods) ? ctx.me.room_prefs[m.id].moods : [];
  for (const [list, scope] of [[mine, "me"], [fam, "family"]]) for (const md of list) if (md && md.id) out.push({ id: md.id, kind: "mood", name: md.name || "", scope, mood: md });
  return out;
}

export function roomMedia(ctx, room) {
  const rank = (id) => ({ playing: 0, paused: 1, on: 2, idle: 3 })[ctx.hass.states[id]?.state] ?? 4;
  return dedupePlayers(ctx, roomEnts(ctx, room, { domains: ["media_player"] })).list.sort((a, b) => rank(a) - rank(b));
}

export function roomClimate(ctx, room) {
  const ids = roomEnts(ctx, room, { domains: ["climate"] });
  const fans = roomEnts(ctx, room, { domains: ["fan"] }), humidifiers = roomEnts(ctx, room, { domains: ["humidifier"] });
  if (!ids.length && !fans.length && !humidifiers.length) return null;
  const ok = ids.filter((id) => !BAD.has(ctx.hass.states[id]?.state));
  const main = ok.find((id) => ctx.hass.states[id].attributes?.temperature != null) || ok[0] || ids[0] || null;
  const a = (main && ctx.hass.states[main]?.attributes) || {};
  return { main, ids, current: num(a.current_temperature), target: num(a.temperature), mode: main ? ctx.hass.states[main].state : null, modes: a.hvac_modes || [], hum: num(a.current_humidity), fans, humidifiers };
}

/* The air in the room now: the first working sensor of each kind; a thermostat's own reading as a fallback. */
const AIR = {
  temp: (dc, id) => dc === "temperature",
  hum: (dc, id) => dc === "humidity",
  pm25: (dc, id) => dc === "pm25",
  voc: (dc, id) => dc === "volatile_organic_compounds" || dc === "volatile_organic_compounds_parts" || /voc/i.test(id),
  co2: (dc, id) => dc === "carbon_dioxide",
  aqi: (dc, id) => dc === "aqi",
};
export function roomAir(ctx, room) {
  const out = { temp: null, hum: null, pm25: null, voc: null, co2: null, aqi: null, ids: {} };
  // not the appliances' own probes (a fridge's or freezer's temperature is not the room's)
  const applDev = new Set((ctx.data?.appliances || []).flatMap((a) => [a.entity, ...(a.controls || [])]).map((id) => reg(ctx, id)?.device_id).filter(Boolean));
  for (const id of roomEnts(ctx, room, { domains: ["sensor"] })) {
    if (applDev.has(reg(ctx, id)?.device_id)) continue;
    const s = ctx.hass.states[id], v = num(s?.state);
    if (v == null) continue;
    const dc = s.attributes?.device_class || "";
    for (const [k, test] of Object.entries(AIR))
      if (out[k] == null && test(dc, id)) {
        out[k] = v;
        out.ids[k] = id;
        break;
      }
  }
  if (out.temp == null || out.hum == null) {
    const c = roomClimate(ctx, room);
    if (out.temp == null && c?.current != null) {
      out.temp = c.current;
      out.ids.temp = c.main;
    }
    if (out.hum == null && c?.hum != null) {
      out.hum = c.hum;
      out.ids.hum = c.main;
    }
  }
  return out;
}

/* Doors, windows, motion, smoke and water, locks and cameras. */
const SAFE_DC = new Set(["door", "window", "opening", "garage_door", "motion", "occupancy", "presence", "smoke", "moisture", "gas", "carbon_monoxide", "safety", "tamper", "vibration", "sound"]);
export function roomSafety(ctx, room) {
  const ids = roomEnts(ctx, room, { domains: ["binary_sensor", "lock", "camera"] }).filter((id) => !id.startsWith("binary_sensor.") || SAFE_DC.has(dcOf(ctx, id)));
  return ids
    .map((id) => {
      const s = ctx.hass.states[id], d = id.split(".")[0];
      const kind = d === "lock" ? "lock" : d === "camera" ? "camera" : dcOf(ctx, id);
      const on = d === "lock" ? s.state !== "locked" : d === "camera" ? ["recording", "streaming"].includes(s.state) : s.state === "on";
      return { id, kind, on, state: s.state, at: new Date(s.last_changed || s.last_updated || 0), name: ctx.name(id) };
    })
    .sort((a, b) => b.at - a.at);
}

/* The batteries of the room's devices (diagnostic ones too), the lowest first. */
export function roomBatteries(ctx, room) {
  const out = [];
  const devName = (id) => {
    const dev = reg(ctx, id)?.device_id;
    const d = dev && ctx.hass.devices?.[dev];
    return d ? d.name_by_user || d.name || "" : "";
  };
  for (const id of roomEnts(ctx, room, { hidden: true })) {
    const s = ctx.hass.states[id];
    if (!s || BAD.has(s.state)) continue;
    const dc = s.attributes?.device_class;
    if (id.startsWith("sensor.") && dc === "battery") {
      const v = num(s.state);
      if (v != null) out.push({ id, level: v, low: v <= 20, name: ctx.name(id), device: devName(id) });
    } else if (id.startsWith("binary_sensor.") && dc === "battery") out.push({ id, level: null, low: s.state === "on", name: ctx.name(id), device: devName(id) });
    else if (s.attributes?.battery_level != null && num(s.attributes.battery_level) != null) {
      const v = num(s.attributes.battery_level);
      out.push({ id, level: v, low: v <= 20, name: ctx.name(id), device: devName(id) });
    }
  }
  // One per device: a device's level sensor beats its low/ok flag.
  const seen = new Map();
  for (const b of out) {
    const key = reg(ctx, b.id)?.device_id || b.id, had = seen.get(key);
    if (!had || (had.level == null && b.level != null)) seen.set(key, b);
  }
  return [...seen.values()].sort((a, b) => (a.level ?? (a.low ? 0 : 101)) - (b.level ?? (b.low ? 0 : 101)));
}

export function motionAgo(ctx, room) {
  const ids = roomEnts(ctx, room, { domains: ["binary_sensor"], dcs: ["motion", "occupancy", "presence"] });
  if (!ids.length) return null;
  let best = null;
  for (const id of ids) {
    const s = ctx.st(id);
    if (!s || BAD.has(s.state)) continue;
    const m = s.state === "on" ? 0 : Math.max(0, (Date.now() - new Date(s.last_changed || s.last_updated)) / 60000);
    if (best == null || m < best) best = m;
  }
  return best == null ? null : Math.round(best);
}

/* ------------------------------------------------------------------ the recorder */
const whenOf = (x) => {
  const v = x?.when ?? x?.lc ?? x?.lu ?? x?.last_changed ?? x?.last_updated;
  if (v == null) return null;
  const d = typeof v === "number" ? new Date(v < 1e11 ? v * 1000 : v) : new Date(v);
  return Number.isNaN(+d) ? null : d;
};
/* Today in the room from the logbook (since midnight, at most 80 entities, kept 60 s). */
export function roomToday(ctx, ids) {
  const list = [...new Set((ids || []).filter(Boolean))].slice(0, 80);
  if (!list.length) return [];
  const start = sinceMidnight();
  const latest = list.map((id) => ctx.hass.states[id]?.last_changed || "").sort().pop();
  const raw = ctx.load(`rk-today:${start.toISOString().slice(0, 10)}:${list.join(",")}:${latest}`, () => ctx.hass.callWS({ type: "logbook/get_events", start_time: start.toISOString(), end_time: new Date().toISOString(), entity_ids: list }), 60000);
  if (raw === undefined) return null;
  return (Array.isArray(raw) ? raw : [])
    .filter((e) => e && e.entity_id)
    .map((e) => ({ when: whenOf(e), id: e.entity_id, state: e.state ?? null, name: e.name || ctx.name(e.entity_id), message: e.message || "" }))
    .filter((e) => e.when)
    .sort((a, b) => a.when - b.when);
}

/* How a room's scenes, scripts and lights are used: activations over the last days, on how many days and evenings
   (17–24), and the typical time (the median of the activations' time of day). */
export function usage(ctx, ids, days = 30) {
  const list = [...new Set((ids || []).filter(Boolean))].sort().slice(0, 60);
  if (!list.length) return {};
  const start = new Date(sinceMidnight() - (days - 1) * 864e5);
  const raw = ctx.load(`rk-usage:${days}:${list.join(",")}`, () => ctx.hass.callWS({ type: "history/history_during_period", start_time: start.toISOString(), end_time: new Date().toISOString(), entity_ids: list, minimal_response: true, no_attributes: true, significant_changes_only: true }), 3600e3);
  if (raw === undefined) return null;
  return usageFrom(raw && typeof raw === "object" ? raw : {}, list, start);
}
/* The counting itself (separate, so it can be tested): raw = { entity_id: [{ s | state, lu | lc | last_changed }] }. */
export function usageFrom(raw, list, start) {
  const out = {};
  for (const id of list) {
    const rows = (Array.isArray(raw[id]) ? raw[id] : []).map((x) => ({ s: x.s ?? x.state, at: whenOf(x) })).filter((x) => x.at);
    const d = id.split(".")[0], hits = [];
    for (let i = 0; i < rows.length; i++) {
      const cur = rows[i], prev = rows[i - 1];
      if (BAD.has(cur.s) || +cur.at < +start + 1000) continue;
      const hit = d === "scene" ? !prev || cur.s !== prev.s : d === "script" ? cur.s === "on" && prev?.s !== "on" : cur.s === "on" && (!prev || prev.s === "off");
      if (hit) hits.push(cur.at);
    }
    const dayKey = (t) => `${t.getFullYear()}-${t.getMonth()}-${t.getDate()}`;
    const mins = hits.map((t) => t.getHours() * 60 + t.getMinutes()).sort((a, b) => a - b);
    const mid = mins.length ? mins[Math.floor((mins.length - 1) / 2)] : null;
    out[id] = {
      n: hits.length,
      days: new Set(hits.map(dayKey)).size,
      evenings: new Set(hits.filter((t) => t.getHours() >= 17).map(dayKey)).size,
      typical: mid == null ? null : `${pad(Math.floor(mid / 60))}:${pad(mid % 60)}`,
    };
  }
  return out;
}

/* Long-term statistics of one entity (temperature, battery …): hourly for a week or less, else daily. */
export function stats(ctx, id, days = 7) {
  if (!id) return [];
  const period = days > 7 ? "day" : "hour";
  const start = new Date(Date.now() - days * 864e5);
  const raw = ctx.load(`rk-stats:${id}:${days}`, () => ctx.hass.callWS({ type: "recorder/statistics_during_period", start_time: start.toISOString(), statistic_ids: [id], period, types: ["mean", "min", "max", "state"] }), 3600e3);
  if (raw === undefined) return null;
  return (Array.isArray(raw?.[id]) ? raw[id] : [])
    .map((x) => ({ at: whenOf({ when: x.start }), mean: num(x.mean), min: num(x.min), max: num(x.max), state: num(x.state) }))
    .filter((x) => x.at);
}

/* ------------------------------------------------------------------ care and alerts */
const ALARM_DC = new Set(["smoke", "moisture", "gas", "carbon_monoxide", "problem"]);
export function careItems(ctx, room) {
  const r = roomObj(ctx, room);
  if (!r) return [];
  const items = [];
  for (const id of roomEnts(ctx, r, { domains: ["binary_sensor"], dcs: [...ALARM_DC], hidden: true }))
    if (ctx.hass.states[id]?.state === "on") items.push({ id: "on:" + id, kind: dcOf(ctx, id), level: "alarm", entity: id });
  for (const b of roomBatteries(ctx, r))
    if (b.low || (b.level != null && b.level <= 20)) items.push({ id: "bat:" + b.id, kind: "battery", level: b.level != null && b.level <= 5 ? "alarm" : "attention", entity: b.id, value: b.level });
  const hour = Date.now() - 3600e3;
  for (const id of roomEnts(ctx, r)) {
    const s = ctx.hass.states[id];
    if (s?.state === "unavailable" && new Date(s.last_changed || 0) < hour) items.push({ id: "off:" + id, kind: "unavailable", level: "attention", entity: id });
  }
  for (const a of appliancesInRoom(ctx, r)) {
    let x = null;
    try {
      x = details(ctx, a);
    } catch (e) {
      x = null;
    }
    if (x?.filter) items.push({ id: "filter:" + a.id, kind: "filter", level: "attention", entity: a.entity, appl: a.id });
  }
  return items.sort((a, b) => (a.level === "alarm" ? 0 : 1) - (b.level === "alarm" ? 0 : 1));
}
export function alertLevel(ctx, room) {
  const items = careItems(ctx, room);
  return items.some((i) => i.level === "alarm") ? "alarm" : items.length ? "attention" : "calm";
}

/* ------------------------------------------------------------------ routines and people */
/* The area's automations that run at a time of day (Home Assistant's own, admins only: search/related and
   automation/config are admin commands): [{ id, name, at: "HH:MM", on, last, weekdays }]. null while loading. */
export function roomRoutines(ctx, room) {
  const r = roomObj(ctx, room);
  if (!r || !ctx.hass?.user?.is_admin) return [];
  const m = meta(ctx, r);
  const ids = new Set(roomEnts(ctx, m, { domains: ["automation"], hidden: true }));
  if (m.area) {
    const rel = ctx.load(`rk-rel:${m.area}`, () => ctx.hass.callWS({ type: "search/related", item_type: "area", item_id: m.area }), 3600e3);
    if (rel === undefined && !ids.size) return null;
    for (const id of rel?.automation || []) if (ctx.hass.states[id]) ids.add(id);
  }
  const out = [];
  let loading = false;
  for (const id of [...ids].slice(0, 20)) {
    const cfg = ctx.load(`rk-auto:${id}`, () => ctx.hass.callWS({ type: "automation/config", entity_id: id }), 3600e3);
    if (cfg === undefined) {
      loading = true;
      continue;
    }
    const c = cfg?.config || {};
    const trig = [].concat(c.triggers || c.trigger || []);
    const cond = [].concat(c.conditions || c.condition || []);
    const wd = cond.find((x) => x && x.condition === "time" && x.weekday)?.weekday || null;
    for (const t of trig) {
      if (!t || (t.trigger || t.platform) !== "time") continue;
      for (const at of [].concat(t.at || [])) {
        const mm = /^(\d{1,2}):(\d{2})/.exec(String(at));
        if (!mm) continue;
        const s = ctx.hass.states[id];
        out.push({ id, name: c.alias || ctx.name(id), at: `${pad(+mm[1])}:${mm[2]}`, on: s?.state === "on", last: s?.attributes?.last_triggered ? new Date(s.attributes.last_triggered) : null, weekdays: wd ? [].concat(wd) : null });
      }
    }
  }
  return loading && !out.length ? null : out.sort((a, b) => a.at.localeCompare(b.at));
}

/* The family members who are home now (their person entity), for the room's top: house level, never "in the room". */
export function personsHome(ctx) {
  return (ctx.members ? ctx.members() : []).filter((m) => m.person && ctx.hass?.states?.[m.person]?.state === "home");
}

/* The id of the room's undo scene (Sluk alt snapshots the lamps into it; Tænd igen turns it on). */
export const undoScene = (room) => "hv_undo_" + String(room?.id || room || "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

export default { id: "roomkit", views: {}, acts: {}, inputs: {}, css: "", en: {} };
