/* Hverdagsro – Rum: the room picker "Hurtighjul" (0.33.0). Prototype: VaelgerHjul (+ layout="wide": VaelgerHjulTablet).
   Everything comes from the household's own Home Assistant: the rooms (Husbyggeren, else the areas), their lamps,
   music, doors and motion sensors, and the area's own icon.

   Tap the Rum tab  → the calm list of what is going on: "Her nu" first, then Nu i brug / Stille / Slukket. A row has
                      the room's icon tinted by its lamps, a live light strip (one bar per lamp: colour from its kelvin
                      or rgb, height from its brightness, flat when off, dashed when it doesn't answer), motion, music
                      and an open door, and one tap for the light. The order is frozen while you use the page, so rows
                      never jump under a finger.
   Hold the Rum tab → the wheel: every room around the finger, the likeliest nearest (the habit of this screen at this
                      time of day, then what is going on, then the name). Slide to a room (a banner shows it), release
                      to open it. Released in the middle without sliding, the wheel stays open for taps.

   roomPicker(ctx)  → html of the full-bleed list ("" for a child, or when there are no rooms)
   pickerOn(ctx)    → true when the rum view without a room shows the list (for views.rum.bleed)
   hereNow(ctx)     → { room, why: "screen" | "bermuda" | "motion" | "habit", ago?, via?, chain } | null
   roomOrder(ctx)   → [room id] in the list's order (the order stored when a room was opened), for previous/next
   hereCard(ctx)    → html of the compact "Her nu" card for Hjem's front page ("" when there is nothing to show)
   rumTab(ctx, name, icon) → { attrs, icon } for the Rum tab's button (the panel's _buildTabs), null when it can't hold
   tabHold(ctx, tabsEl)    → binds the hold on the Rum tab once (the panel's _bindHeader)
   holdSwallow()           → true for the click that ends a hold (the panel's tab click handler ignores it)

   "Her nu", in this order ("Sådan ved den det", behind its "?"):
   1. this screen's room: Browser Mod (localStorage "browser_mod-browser-id" → that browser's device → its area) or
      Hverdagsro's own choice for this device (localStorage "hverdagsro-screen-room", set in the "?" sheet);
   (Bermuda, when installed: the area sensor of my person's phone)
   2. motion within 2 minutes;
   3. habit: the rooms opened on this device per hour (localStorage "hverdagsro-room-habit") – "Hverdagsros gæt".

   Sådan bygges det: the lamps are K.roomLights (Husbyggeren's placed lamps, then the area's); colour from
   rgb_color (colour modes) or color_temp_kelvin, brightness from brightness; motion/door/music from one index of the
   binary sensors and media players per area (+ the things drawn in the room). The wheel's geometry is computed once
   when it opens (it fits the rings into the screen around the tab, wherever the tab is); while it is open only
   transform, opacity and classes change. Without lamps a row has no light button; without an area icon the room
   type's own icon is used. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import * as K from "./hv-roomkit.js";
import { roomItemEntities, housePlan } from "./hv-house.js";
import { has3dHouse, houseHtml, houseAfter, planFromModel } from "./hv-m3-house.js";
import { planExtras, robotMarks } from "./hv-rplus.js";
import { own } from "./hv-text.js";
import * as HB from "./hv-husbillede.js";

/* ------------------------------------------------------------------ storage on this device */
const LS = {
  get(k, d = null) {
    try {
      const v = localStorage.getItem(k);
      return v == null ? d : v;
    } catch (e) {
      return d;
    }
  },
  json(k, d) {
    try {
      const v = JSON.parse(localStorage.getItem(k) || "null");
      return v && typeof v === "object" ? v : d;
    } catch (e) {
      return d;
    }
  },
  set(k, v) {
    try {
      if (v == null || v === "") localStorage.removeItem(k);
      else localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
    } catch (e) {
      /* private mode */
    }
  },
};
const K_SCREEN = "hverdagsro-screen-room", K_HABIT = "hverdagsro-room-habit", K_ORDER = "hverdagsro-room-order";
const reduced = () => {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) {
    return false;
  }
};
const buzz = (ms) => {
  try {
    navigator.vibrate?.(ms);
  } catch (e) {
    /* no vibration */
  }
};

/* ------------------------------------------------------------------ icons (the prototype's) */
const P = (d, cls = "", sw = 1.9) => `<svg class="hj-i ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
const ICON = {
  living: "M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3 M3 18v-5a2 2 0 0 1 4 0v1h10v-1a2 2 0 0 1 4 0v5z M5 18v2 M19 18v2",
  kitchen: "M4 10h16v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z M2 10h2 M20 10h2 M9 4.5c0 1.2 1 1.2 1 2.5 M14 4.5c0 1.2 1 1.2 1 2.5",
  bed: "M3 19V6 M3 13h18v6 M3 16h18 M6 13v-2.5A1.5 1.5 0 0 1 7.5 9h3a1.5 1.5 0 0 1 1.5 1.5V13",
  guest: "M3 19V8 M3 14h18v5 M3 17h18 M6 14v-2a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 12 12v2 M18 4v5 M15.5 6.5h5",
  bath: "M3 12h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5z M6 12V6.5a2.5 2.5 0 0 1 5 0 M7 19l-1 2 M17 19l1 2",
  smallbath: "M12 3.5s6 6.2 6 10.5a6 6 0 0 1-12 0c0-4.3 6-10.5 6-10.5z",
  office: "M3 5h18v11H3z M8 20h8 M12 16v4",
  utility: "M5 3h14v18H5z M5 7h14 M8 5h.01 M12 10a4 4 0 1 1 0 8a4 4 0 0 1 0-8z",
  hall: "M6 21V3h12v18 M3 21h18 M14.5 12v.01",
  walkin: "M10 6.5a2 2 0 1 1 3 1.7c-.6.4-1 .9-1 1.6V10 M12 10l-9 7h18z",
  garage: "M3 17v-4.5L5.2 7h13.6l2.2 5.5V17z M3 12.5h18 M5 17v2.5 M19 17v2.5 M7 15h.01 M17 15h.01",
  kid: "M12 20a6.5 6.5 0 1 0 0-13a6.5 6.5 0 0 0 0 13z M7.2 8.6a2.3 2.3 0 1 1 2.2-3 M16.8 8.6a2.3 2.3 0 1 0-2.2-3 M10 12.5h.01 M14 12.5h.01 M10.5 16c.9.6 2.1.6 3 0",
  other: "M12 3l8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5 M12 12v9",
};
ICON.toilet = ICON.smallbath;
const SI = {
  motion: "M13.5 5.5a1.6 1.6 0 1 0 0-.01 M9 20.5l2.5-6.5 2.5 2.5v4 M6.5 12l2.6-3.4h4.4l2 3.4 3 1.4 M11.5 14l1.5-5.4",
  music: "M9 18V5l11-2v13 M9 18a3 3 0 1 1-6 0a3 3 0 0 1 6 0z M20 16a3 3 0 1 1-6 0a3 3 0 0 1 6 0z",
  tv: "M3 6h18v11H3z M8 21h8 M12 17v4",
  door: "M4 21h16 M6 21V4l9-1.5V21 M15 5h3v16 M12 12.5v.01",
  bulb: "M9 18h6 M10 21h4 M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z",
  room: "M4 4h16v16H4z M4 13h7V4 M11 17v3",
  x: "M7 7l10 10 M17 7L7 17",
  hold: "M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0",
  slide: "M5 19C5 11 11 5 19 5 M15 3l4 2-2 4",
  lift: "M12 19V7 M7 11l5-5 5 5",
  tap: "M9 11V5.5a1.5 1.5 0 0 1 3 0V11 M12 10.5a1.5 1.5 0 0 1 3 0v1 M15 11.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a5 5 0 0 1-4.2-2.3L4.5 15a1.5 1.5 0 0 1 2.4-1.8L9 15",
  list: "M4 6h16 M4 12h10 M4 18h13",
};
/* The room's icon: its area's own icon in Home Assistant (when the frontend can draw it), else the room type's. */
const haIcon = () => {
  try {
    return !!customElements.get("ha-icon");
  } catch (e) {
    return false;
  }
};
export function roomIcon(ctx, r, cls = "") {
  const ai = r.area && ctx.hass?.areas?.[r.area]?.icon;
  if (ai && haIcon()) return `<ha-icon class="hj-i hj-ha ${cls}" icon="${esc(ai)}" aria-hidden="true"></ha-icon>`;
  return P(ICON[r.rtype] || ICON.other, cls, 1.8);
}

/* ------------------------------------------------------------------ colour */
function k2rgb(k) {
  const t = Math.max(10, Math.min(400, k / 100));
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  const c = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return [c(r), c(g), c(b)];
}
const COLOR_MODES = new Set(["hs", "xy", "rgb", "rgbw", "rgbww"]);
function lampRgb(a) {
  if (Array.isArray(a.rgb_color) && a.rgb_color.length >= 3 && COLOR_MODES.has(a.color_mode)) return a.rgb_color.slice(0, 3).map((v) => Math.max(0, Math.min(255, Math.round(+v || 0))));
  if (+a.color_temp_kelvin > 0) return k2rgb(+a.color_temp_kelvin);
  if (+a.color_temp > 0) return k2rgb(1e6 / +a.color_temp);
  return k2rgb(2700);
}

/* ------------------------------------------------------------------ what is going on in a room */
const BAD = new Set(["unavailable", "unknown"]);
const MOT_DC = new Set(["motion", "occupancy", "presence"]);
const OPEN_DC = new Set(["door", "window", "garage_door", "opening"]);
const S = { pend: {}, prev: {}, frozen: null, refresh: false, touch: 0, bound: null };

/* One pass over the binary sensors and media players: area → ids (not hidden ones, not the appliances' own doors). */
const IDX = { st: null, en: null, dev: null, ap: null, by: null };
function areaIndex(ctx) {
  const h = ctx.hass;
  if (IDX.by && IDX.st === h.states && IDX.en === h.entities && IDX.dev === h.devices && IDX.ap === ctx.data?.appliances) return IDX.by;
  const applDev = new Set((ctx.data?.appliances || []).flatMap((a) => [a.entity, ...(a.controls || [])]).map((id) => h.entities?.[id]?.device_id).filter(Boolean));
  const by = new Map();
  for (const id in h.states) {
    const d = id.slice(0, id.indexOf("."));
    if (d !== "binary_sensor" && d !== "media_player") continue;
    const e = h.entities?.[id];
    if (e && (e.hidden || e.hidden_by || e.entity_category)) continue;
    if (d === "binary_sensor" && e?.device_id && applDev.has(e.device_id)) continue;
    const a = ctx.area(id);
    if (!a) continue;
    if (!by.has(a)) by.set(a, []);
    by.get(a).push(id);
  }
  Object.assign(IDX, { st: h.states, en: h.entities, dev: h.devices, ap: ctx.data?.appliances, by });
  return by;
}
function roomIds(ctx, r) {
  const ids = new Set(r.area ? areaIndex(ctx).get(r.area) || [] : []);
  if (!r.pseudo) {
    let drawn = [];
    try {
      drawn = roomItemEntities(ctx, r.id);
    } catch (e) {
      drawn = [];
    }
    for (const id of drawn) if (/^(binary_sensor|media_player)\./.test(id) && ctx.hass.states[id]) ids.add(id);
  }
  return [...ids];
}
/* A lamp now: s 1 on, 0 off, -1 doesn't answer; b brightness 0–1 (null = on/off only); c [r, g, b]. */
function lampOf(ctx, l) {
  const s = ctx.st(l.ent), a = s?.attributes || {};
  let st = !s || BAD.has(s.state) ? -1 : s.state === "on" ? 1 : 0;
  const p = S.pend[l.ent];
  if (p && st !== -1) {
    if (p.until < Date.now() || (st === 1) === p.on) delete S.pend[l.ent];
    else st = p.on ? 1 : 0;
  }
  const b = st === 1 && a.brightness != null ? Math.max(0.01, Math.min(1, +a.brightness / 255)) : null;
  return { id: l.ent, name: l.name || ctx.name(l.ent), dom: l.ent.split(".")[0], s: st, b, c: lampRgb(a) };
}
function info(ctx, r) {
  let lights = [];
  try {
    lights = K.roomLights(ctx, r).filter((l) => !l.noent && l.ent);
  } catch (e) {
    lights = [];
  }
  const L = lights.map((l) => lampOf(ctx, l));
  const onL = L.filter((l) => l.s === 1);
  let mot = null, door = null, music = null;
  for (const id of roomIds(ctx, r)) {
    const s = ctx.st(id);
    if (!s || BAD.has(s.state)) continue;
    if (id.startsWith("binary_sensor.")) {
      const dc = s.attributes?.device_class;
      if (MOT_DC.has(dc)) {
        const m = s.state === "on" ? 0 : Math.max(0, (Date.now() - new Date(s.last_changed || s.last_updated)) / 60000);
        if (Number.isFinite(m) && (mot == null || m < mot)) mot = m;
      } else if (OPEN_DC.has(dc) && s.state === "on" && !door) door = { id, name: ctx.name(id) };
    } else if (s.state === "playing" || (s.state === "paused" && s.attributes?.media_title)) {
      const a = s.attributes || {};
      const m = { id, playing: s.state === "playing", tv: a.device_class === "tv", title: a.media_title || a.media_series_title || a.app_name || "" };
      if (!music || (m.playing && !music.playing)) music = m;
    }
  }
  // the colour of the room: the lamps that are on, weighted by brightness
  let w = 0;
  const acc = [0, 0, 0];
  for (const l of onL) {
    const wt = 0.2 + (l.b == null ? 1 : l.b);
    l.c.forEach((v, i) => (acc[i] += v * wt));
    w += wt;
  }
  const col = w ? acc.map((v) => Math.round(v / w)).join(",") : null;
  return { r, L, on: onL.length, total: L.length, lit: onL.length > 0, col, mot: mot == null ? null : Math.round(mot), door, music, habit: habitScore(r.id) };
}
/* How likely a room is now (for "Her nu"): the habit, motion, lights and music. */
function score(x) {
  let v = x.habit;
  if (x.mot != null) v += x.mot <= 2 ? 60 : x.mot <= 10 ? 35 : x.mot <= 30 ? 8 : 0;
  if (x.lit) v += 22;
  if (x.music?.playing) v += 18;
  return v;
}
/* How much is going on in a room (the list's sections and the wheel's second key). */
function activity(x) {
  let v = x.on * 2 + (x.lit ? 10 : 0);
  if (x.mot != null) v += x.mot <= 10 ? 20 - x.mot : x.mot <= 30 ? (31 - x.mot) / 4 : 0;
  if (x.music) v += x.music.playing ? 6 : 3;
  if (x.door) v += 12;
  return v;
}
const byName = (a, b) => String(a.r.name || "").localeCompare(String(b.r.name || ""), "da");
/* The wheel's order: the habit of this screen at this time of day, then what is going on, then the name. */
const wheelRank = (xs) => xs.slice().sort((a, b) => b.habit - a.habit || activity(b) - activity(a) || byName(a, b));
const fullName = (ctx, r) => (r.rtype === "kid" && r.area && ctx.hass.areas?.[r.area]?.name) || r.name || "";

/* ------------------------------------------------------------------ habit: rooms opened here, per hour */
function habitOf() {
  const h = LS.json(K_HABIT, {});
  return h.rooms && typeof h.rooms === "object" ? h.rooms : {};
}
function habitScore(id, hour = new Date().getHours()) {
  const c = habitOf()[id];
  if (!c) return 0;
  let v = 0;
  for (let d = -2; d <= 2; d++) v += (+c[(hour + d + 24) % 24] || 0) * (3 - Math.abs(d));
  return Math.min(30, v);
}
function countOpen(id) {
  const rooms = habitOf(), h = String(new Date().getHours());
  const c = { ...(rooms[id] || {}) };
  c[h] = (+c[h] || 0) + 1;
  rooms[id] = c;
  // Old habits fade: when one hour has many opens, everything is halved.
  if (c[h] > 40) for (const rc of Object.values(rooms)) for (const k of Object.keys(rc)) rc[k] = Math.floor(rc[k] / 2);
  LS.set(K_HABIT, { v: 1, rooms });
}

/* ------------------------------------------------------------------ the sources of "Her nu" */
const roomForArea = (rooms, area) => (area ? rooms.find((r) => r.area === area) || null : null);
/* Browser Mod: this browser's id → its device (identifiers ["browser_mod", id], or named after the id) → its area. */
function browserModArea(ctx) {
  let id = LS.get("browser_mod-browser-id");
  if (!id) return null;
  id = String(id).replace(/^"|"$/g, "");
  const devs = ctx.hass.devices || {};
  let dev = Object.values(devs).find((d) => (Array.isArray(d.identifiers) && d.identifiers.some((x) => x?.[0] === "browser_mod" && x?.[1] === id)) || d.name === id);
  if (!dev) {
    const sl = id.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    const e = Object.values(ctx.hass.entities || {}).find((x) => x.platform === "browser_mod" && x.device_id && x.entity_id.includes(sl));
    dev = e ? devs[e.device_id] : null;
  }
  return dev?.area_id ? { area: dev.area_id, id } : null;
}
/* 0.78.0: Fully Kiosk Browser: its device id (JavaScript interface) → the fully_kiosk device in Home Assistant → its
   area. And the app's address ?rum=<area id> (kept on the device), for a kiosk without the JavaScript interface. */
function fullyArea(ctx) {
  let id = null;
  try {
    id = window.fully?.getDeviceId?.() || null;
  } catch (e) {
    id = null;
  }
  if (!id) return null;
  const dev = Object.values(ctx.hass.devices || {}).find((d) => Array.isArray(d.identifiers) && d.identifiers.some((x) => x?.[0] === "fully_kiosk" && x?.[1] === id));
  return dev?.area_id || null;
}
const K_SCREEN_AREA = "hverdagsro-screen-area";
/* The area this screen stands in (Browser Mod, Fully Kiosk, ?rum=, or the room chosen for this device), or null. */
export function screenArea(ctx) {
  if (!ctx?.hass) return null;
  const bm = browserModArea(ctx);
  if (bm?.area) return bm.area;
  const fa = fullyArea(ctx);
  if (fa) return fa;
  const own = LS.get(K_SCREEN_AREA);
  if (own && ctx.hass.areas?.[own]) return own;
  const mine = LS.get(K_SCREEN);
  const r = mine && K.allRooms(ctx).find((x) => x.id === mine);
  return r?.area || null;
}
function screenSource(ctx, rooms) {
  const bm = browserModArea(ctx);
  const viaBm = bm && roomForArea(rooms, bm.area);
  if (viaBm) return { room: viaBm, via: "browser_mod" };
  const fa = fullyArea(ctx) || LS.get(K_SCREEN_AREA);
  const viaFa = fa && roomForArea(rooms, fa);
  if (viaFa) return { room: viaFa, via: "own" };
  const mine = LS.get(K_SCREEN);
  const r = mine && rooms.find((x) => x.id === mine);
  return r ? { room: r, via: "own" } : null;
}
const bermudaOn = (ctx) => (ctx.hass?.config?.components || []).includes("bermuda");
/* Bermuda: the area sensor of a phone that belongs to my person. */
function bermudaSource(ctx, rooms) {
  if (!bermudaOn(ctx) || !ctx.me?.person) return null;
  const p = ctx.hass.states[ctx.me.person];
  const trackers = p?.attributes?.device_trackers || [];
  const devs = new Set(trackers.map((id) => ctx.hass.entities?.[id]?.device_id).filter(Boolean));
  if (!devs.size) return null;
  for (const e of Object.values(ctx.hass.entities || {})) {
    if (e.platform !== "bermuda" || !devs.has(e.device_id) || !(e.translation_key === "area" || /_area$/.test(e.entity_id))) continue;
    const s = ctx.hass.states[e.entity_id];
    if (!s || BAD.has(s.state)) continue;
    const area = s.attributes?.area_id || Object.values(ctx.hass.areas || {}).find((a) => a.name === s.state || a.area_id === s.state)?.area_id;
    const r = roomForArea(rooms, area);
    if (r) return { room: r, who: ctx.me.name };
  }
  return null;
}

/* The likely room right now, and how Hverdagsro knows. */
/* One room as the picker sees it: its lamps, whether it is lit … (null when there is no such room). */
export function roomNow(ctx, id) {
  const r = K.allRooms(ctx).find((x) => x.id === id);
  return r ? info(ctx, r) : null;
}
export function hereNow(ctx) {
  if (!ctx?.hass) return null;
  const rooms = K.allRooms(ctx);
  if (!rooms.length) return null;
  return pickHere(ctx, rooms, rooms.map((r) => info(ctx, r)));
}
function pickHere(ctx, rooms, xs) {
  const screen = screenSource(ctx, rooms);
  const bermuda = bermudaSource(ctx, rooms);
  const withMot = xs.filter((x) => x.mot != null);
  const moving = withMot.filter((x) => x.mot <= 2).sort((a, b) => a.mot - b.mot || score(b) - score(a))[0] || null;
  const quiet = withMot.length ? Math.min(...withMot.map((x) => x.mot)) : null;
  const byHabit = xs.filter((x) => x.habit > 0 || x.lit || x.music?.playing).sort((a, b) => score(b) - score(a) || byName(a, b))[0] || null;
  const chain = { screen, bermuda, motion: moving ? { room: moving.r, ago: moving.mot } : null, quiet, hasMotion: withMot.length > 0, habit: byHabit ? { room: byHabit.r } : null };
  if (screen) return { room: screen.room, why: "screen", via: screen.via, chain };
  if (bermuda) return { room: bermuda.room, why: "bermuda", chain };
  if (moving) return { room: moving.r, why: "motion", ago: moving.mot, chain };
  if (byHabit) return { room: byHabit.r, why: "habit", chain };
  return { room: null, why: null, chain };
}

/* ------------------------------------------------------------------ the list's order (frozen while it is used) */
function sections(ctx, xs, here) {
  const nu = [], st = [], av = [];
  const rank = wheelRank(xs).map((x) => x.r.id);
  for (const x of xs) {
    if (here && x.r.id === here) continue;
    const a = activity(x);
    if (x.lit) nu.push([x.r.id, a]);
    else if ((x.mot != null && x.mot <= 30) || x.door || x.music) st.push([x.r.id, a]);
    else av.push([x.r.id, -rank.indexOf(x.r.id)]);
  }
  const s = (l) => l.sort((p, q) => q[1] - p[1]).map((p) => p[0]);
  return { nu: s(nu), st: s(st), av: s(av) };
}
function model(ctx) {
  const rooms = K.allRooms(ctx);
  if (!rooms.length) return null;
  const xs = rooms.map((r) => info(ctx, r));
  const by = new Map(xs.map((x) => [x.r.id, x]));
  const key = rooms.map((r) => r.id).join("|");
  const F = S.frozen;
  // Rows don't move under a finger: the order is kept while the page is used (a minute after the last touch), and
  // made again when the Rum tab is tapped or the rooms change.
  if (!F || F.key !== key || S.refresh || Date.now() - S.touch > 60000) {
    const here = pickHere(ctx, rooms, xs);
    S.frozen = { key, here, ...sections(ctx, xs, here.room?.id) };
    S.refresh = false;
  }
  const f = S.frozen;
  const hx = f.here.room ? by.get(f.here.room.id) || null : null;
  const order = [hx?.r.id, ...f.nu, ...f.st, ...f.av].filter((id) => id && by.has(id));
  return { rooms, xs, by, here: f.here, hx, nu: f.nu.map((id) => by.get(id)).filter(Boolean), st: f.st.map((id) => by.get(id)).filter(Boolean), av: f.av.map((id) => by.get(id)).filter(Boolean), order };
}

/* The list's order: the one stored when a room was opened, else as the list shows it now. */
let lastOrder = null;
export function roomOrder(ctx) {
  const rooms = K.allRooms(ctx), ids = rooms.map((r) => r.id);
  let stored = lastOrder;
  if (!stored) {
    try {
      stored = JSON.parse(sessionStorage.getItem(K_ORDER) || "null");
    } catch (e) {
      stored = null;
    }
  }
  if (Array.isArray(stored) && stored.length) {
    const keep = stored.filter((id) => ids.includes(id));
    return keep.concat(ids.filter((id) => !keep.includes(id)));
  }
  if (kameraOn(ctx)) return HB.spatialOrder(HB.model(ctx));
  const m = model(ctx);
  return m ? m.order : ids;
}
function storeOrder(order) {
  lastOrder = order;
  try {
    sessionStorage.setItem(K_ORDER, JSON.stringify(order));
  } catch (e) {
    /* private mode */
  }
}

/* ------------------------------------------------------------------ the light strip */
/* One bar per lamp: colour from its kelvin/rgb (dimmer lamps mixed towards the background), height from brightness,
   flat when off, dashed when it doesn't answer. The width is left to CSS (flex), so it fits any number of lamps. */
function strip(L, cls = "") {
  if (!L.length) return "";
  return `<span class="hj-strip ${cls}" aria-hidden="true">${L.map((l) => {
    if (l.s === 1) {
      const b = l.b == null ? 1 : l.b, f = Math.round((0.42 + 0.58 * b) * 100);
      const h = l.b == null ? 100 : Math.round(b * 100);
      return `<i class="hj-seg on${b >= 0.5 ? " glow" : ""}" style="--c:${l.c.join(",")};--f:${f}%;--h:${h}"></i>`;
    }
    return `<i class="hj-seg ${l.s === 0 ? "off" : "na"}"></i>`;
  }).join("")}</span>`;
}
function statusBits(ctx, x, long = false) {
  const { t } = ctx, out = [];
  if (x.mot != null && x.mot <= 60) out.push(`<span class="hj-st ${x.mot <= 10 ? "mot" : "dim"}">${P(SI.motion, "", 2)}${long ? esc(x.mot ? t("Bevægelse for {n} min siden", { n: x.mot }) : t("Bevægelse nu")) : esc(x.mot ? t("{n}m", { n: x.mot }) : t("nu"))}</span>`);
  if (x.music) out.push(`<span class="hj-st ${x.music.playing ? "mus" : "dim"}">${P(x.music.tv ? SI.tv : SI.music, x.music.playing ? "hj-play" : "", 2)}${long && x.music.title ? esc(`${x.music.playing ? "" : `${t("Pause")} · `}${x.music.title}`) : ""}</span>`);
  if (x.door) out.push(`<span class="hj-st door">${P(SI.door, "", 2)}${esc(long ? t("{name} står åben", { name: x.door.name }) : t("åben"))}</span>`);
  return out.join("");
}
function aria(ctx, x) {
  const { t } = ctx, parts = [fullName(ctx, x.r)];
  if (x.total) parts.push(x.on ? t("{n} af {total} lys tændt", { n: x.on, total: x.total }) : t("lyset er slukket"));
  if (x.mot != null && x.mot <= 60) parts.push(x.mot ? t("bevægelse for {n} minutter siden", { n: x.mot }) : t("bevægelse nu"));
  if (x.music) parts.push(x.music.playing ? t("musik spiller") : t("musik på pause"));
  if (x.door) parts.push(t("{name} står åben", { name: x.door.name }));
  return parts.join(", ");
}
const canLight = (x) => x.L.some((l) => l.s !== -1);
function bulbBtn(ctx, x) {
  if (!canLight(x)) return "";
  const n = fullName(ctx, x.r);
  return `<button class="hj-bulb${x.lit ? " lit" : ""}" data-act="hj-light" data-id="${esc(x.r.id)}" aria-pressed="${x.lit}" aria-label="${esc(x.lit ? ctx.t("Sluk lyset i {room}", { room: n }) : ctx.t("Tænd lyset i {room}", { room: n }))}">${P(SI.bulb, "", 2)}</button>`;
}
const colVar = (x) => (x.col ? ` style="--c:${x.col}"` : "");

/* ------------------------------------------------------------------ the list */
function rowHtml(ctx, x, kind) {
  return `<div class="hj-row${x.lit ? " lit" : ""}" data-hj-room="${esc(x.r.id)}"${colVar(x)}>
    <button class="hj-main" data-act="hj-open" data-id="${esc(x.r.id)}" aria-label="${esc(`${ctx.t("Åbn")} ${aria(ctx, x)}`)}">
      <span class="hj-ic">${roomIcon(ctx, x.r)}</span>
      <span class="hj-txt"><span class="hj-l1"><span class="hj-nm">${esc(x.r.name)}</span><span class="hj-sp"></span>${statusBits(ctx, x)}</span>
        <span class="hj-l2">${strip(x.L)}${x.on ? `<span class="hj-n num">${x.on}/${x.total}</span>` : ""}</span></span>
    </button>${bulbBtn(ctx, x)}</div>`;
}
function tileHtml(ctx, x) {
  return `<div class="hj-tile${x.lit ? " lit" : ""}" data-hj-room="${esc(x.r.id)}"${colVar(x)}>
    <button class="hj-main" data-act="hj-open" data-id="${esc(x.r.id)}" aria-label="${esc(`${ctx.t("Åbn")} ${aria(ctx, x)}`)}"><span class="hj-nm">${esc(x.r.name)}</span>${strip(x.L, "sm")}</button>${bulbBtn(ctx, x)}</div>`;
}
const SRC_COL = { screen: "#B9A8FF", bermuda: "#8DB8F2", motion: "#4ADE9A", habit: "#FFC46B" };
function whyShort(ctx, here) {
  const { t } = ctx;
  if (here.why === "screen") return here.via === "browser_mod" ? t("Denne skærm · Browser Mod") : t("Denne skærm");
  if (here.why === "bermuda") return t("Din telefon · Bermuda");
  if (here.why === "motion") return here.ago ? t("Bevægelse for {n} min siden", { n: here.ago }) : t("Bevægelse nu");
  return t("Hverdagsros gæt");
}
function whyText(ctx, here) {
  if (!here?.room) return "";
  const n = fullName(ctx, here.room);
  if (here.why === "screen") return here.via === "browser_mod" ? ctx.t("Denne skærm hører til {room} (Browser Mod)", { room: n }) : ctx.t("Denne skærm hører til {room}", { room: n });
  if (here.why === "bermuda") return ctx.t("Din telefon er i {room} (Bermuda)", { room: n });
  if (here.why === "motion") return here.ago ? ctx.t("Bevægelse for {n} min siden", { n: here.ago }) : ctx.t("Bevægelse lige nu");
  return ctx.t("Hverdagsros gæt");
}
const homeAvatars = (ctx) => {
  const home = ctx.members().filter((m) => ctx.home(m) === true);
  if (!home.length) return "";
  return `<span class="hj-home" role="img" aria-label="${esc(ctx.t("Hjemme: {who}", { who: home.map((m) => m.name).join(", ") }))}">${home
    .slice(0, 5)
    .map((m) => ctx.avatar(m.id, "hj-av"))
    .join("")}</span>`;
};
export function pickerOn(ctx) {
  return !!ctx && !ctx.arg && !ctx.isKid && K.allRooms(ctx).length > 0;
}

export function roomPicker(ctx) {
  if (!ctx?.hass || ctx.isKid || ctx.arg) return "";
  const m = model(ctx);
  if (!m) return "";
  bind(ctx);
  // views.rum.bleed (hv-rooms.js) knows the picker; the class is set here too, as before.
  ctx.$?.("app")?.classList.add("bleed");
  // 0.34.0: with a picture of the house (Indstillinger › Hjemmet › Husbillede) the picker is the picture: "Kamera".
  if (kameraOn(ctx)) return kameraHtml(ctx, m);
  const { t } = ctx;
  const lampsOn = new Set(m.xs.flatMap((x) => x.L.filter((l) => l.s === 1).map((l) => l.id))).size; // a lamp in two rooms counts once
  const nuN = m.nu.length + (m.hx?.lit ? 1 : 0);
  const here = m.here, hx = m.hx;
  const hereHtml = hx
    ? `<div class="hj-here" data-hj-here="${esc(hx.r.id)}" style="--src:${SRC_COL[here.why] || "#B8B1D9"}">
        <button class="hj-why${here.why === "habit" ? " guess" : ""}" data-act="hj-how" aria-label="${esc(`${t("Her nu")}: ${whyText(ctx, here)}. ${t("Sådan ved den det")}`)}"><span class="hj-dot${here.why === "habit" ? "" : " hj-live"}"></span><b>${esc(t("Her nu"))}</b><span>${esc(whyShort(ctx, here))}</span><span class="hj-q" aria-hidden="true">?</span></button>
        ${rowHtml(ctx, hx, "here")}</div>`
    : "";
  const sec = (key, title, list, rows) =>
    list.length
      ? `<section class="hj-sec hj-sec-${key}" data-hj-sec="${key}" aria-label="${esc(title)}"><h2><span class="hj-sdot"></span><span>${esc(title)}</span><span class="hj-cnt num">${list.length}</span></h2>
        <div class="${rows ? "hj-rows" : "hj-tiles"}">${list.map((x) => (rows ? rowHtml(ctx, x, key) : tileHtml(ctx, x))).join("")}</div></section>`
      : `<section class="hj-sec hj-sec-${key} empty" data-hj-sec="${key}" aria-label="${esc(title)}"><h2><span class="hj-sdot"></span><span>${esc(title)}</span><span class="hj-cnt num">0</span></h2></section>`;
  return `<div class="hj" data-hj>
    <section class="hj-top">
      <div class="hj-head"><div class="hj-ht"><h1>${esc(t("Rum"))}</h1><span class="hj-sum num">${esc(t("{n} lys · {m} i brug", { n: lampsOn, m: nuN }))}</span></div>
        ${homeAvatars(ctx)}${mapBtn(ctx)}<button class="hj-help" data-act="hj-help" aria-label="${esc(t("Hjælp: sådan bruges hurtighjulet"))}">${P("M9.2 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5 M12 18h.01", "", 2.2)}</button></div>
      ${hereHtml}
    </section>
    ${mapBlock(ctx)}
    <div class="hj-cols">${sec("nu", t("Nu i brug"), m.nu, true)}${sec("st", t("Stille"), m.st, true)}${sec("av", t("Slukket"), m.av, false)}</div>
  </div>`;
}

/* ------------------------------------------------------------------ Kort (0.66): the house's own map over the list
   (2D: the plan with lights, furniture and a Roomba+ robot; 3D: the 3D house with the robot). A room on it opens it. */
let MAPV = (() => {
  try {
    return localStorage.getItem("hv-rum-kort") || "";
  } catch (e) {
    return "";
  }
})();
const hasPlan = (ctx) => (ctx.data?.house?.rooms || []).some((r) => Array.isArray(r.pts) && r.pts.length >= 3);
function mapBtn(ctx) {
  if (!hasPlan(ctx)) return "";
  return `<button class="hj-mapb${MAPV ? " on" : ""}" data-act="hj-map" aria-pressed="${!!MAPV}" aria-label="${esc(ctx.t("Kort over huset"))}">${P("M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15", "", 2)}</button>`;
}
function mapBlock(ctx) {
  if (!MAPV || !hasPlan(ctx)) return "";
  const { t } = ctx;
  const can3 = has3dHouse(ctx), v3 = can3 && MAPV === "3d";
  const seg = can3 ? `<div class="hj-mseg" role="group" aria-label="${esc(t("Kort"))}">${["2d", "3d"].map((k) => `<button data-act="hj-mapv" data-id="${k}" aria-pressed="${(v3 ? "3d" : "2d") === k}">${k.toUpperCase()}</button>`).join("")}</div>` : "";
  let body = "";
  try {
    body = v3 ? houseHtml(ctx) : housePlan(ctx, { layers: ["lys", "indretning"], rooms3d: planFromModel(ctx), fit: "rooms", roomAct: "rk-more", ...planExtras(ctx) });
  } catch (err) {
    console.error("Hverdagsro:", err);
    body = `<p class="t-sub">${esc(t("Kortet kunne ikke tegnes"))}</p>`;
  }
  if (v3) setTimeout(() => houseAfter(ctx, robotMarks(ctx)), 0);
  return `<section class="hj-map${v3 ? " v3" : ""}" aria-label="${esc(t("Kort over huset"))}"><div class="hj-mh"><span>${esc(t("Tryk på et rum"))}</span>${seg}</div>${body}</section>`;
}
const setMap = (v) => {
  MAPV = v;
  try {
    localStorage.setItem("hv-rum-kort", v);
  } catch (e) {
    /* private mode */
  }
};

/* ------------------------------------------------------------------ the compact card on Hjem's front page */
export function hereCard(ctx) {
  if (!ctx?.hass || ctx.isKid || !ctx.on("house")) return "";
  const rooms = K.allRooms(ctx);
  if (!rooms.length) return "";
  const xs = rooms.map((r) => info(ctx, r));
  const here = pickHere(ctx, rooms, xs);
  const x = here.room && xs.find((y) => y.r.id === here.room.id);
  if (!x) return "";
  const { t } = ctx;
  const n = fullName(ctx, x.r);
  return `<button class="card s12 hj-card${x.lit ? " lit" : ""}" data-act="hj-open" data-id="${esc(x.r.id)}" data-from="card" style="--src:${SRC_COL[here.why] || "#B8B1D9"}${x.col ? `;--c:${x.col}` : ""}" aria-label="${esc(`${t("Her nu")}: ${aria(ctx, x)}. ${whyText(ctx, here)}. ${t("Tryk for at åbne")}`)}">
    <span class="hj-ic">${roomIcon(ctx, x.r)}</span>
    <span class="hj-card-t"><span class="hj-card-e"><span class="hj-dot${here.why === "habit" ? "" : " hj-live"}"></span>${esc(t("Her nu"))} · ${esc(whyShort(ctx, here))}</span>
      <b>${esc(n)}</b><span class="hj-l2">${strip(x.L)}${statusBits(ctx, x)}</span></span>
    <span class="hj-card-go">${svg("go")}</span></button>`;
}

/* 0.60.0: the rooms for Hjem's room card (hv-rumkort.js): Her nu first, then the list's order (the frozen order
   above), each with what the card shows. null when there are no rooms. */
export function cardRooms(ctx) {
  if (!ctx?.hass || ctx.isKid || !ctx.on("house")) return null;
  const m = model(ctx);
  if (!m) return null;
  const here = m.here?.room ? m.here : null;
  const list = m.order.map((id) => m.by.get(id)).filter(Boolean).map((x) => {
    const lit = x.L.filter((l) => l.s === 1);
    const bri = lit.length ? Math.round((lit.reduce((a, l) => a + (l.b == null ? 1 : l.b), 0) / lit.length) * 100) : 0;
    return { id: x.r.id, room: x.r, name: fullName(ctx, x.r), x, bri, here: !!here && here.room.id === x.r.id, aria: aria(ctx, x) };
  });
  return { here, why: here ? whyShort(ctx, here) : "", whyCol: here ? SRC_COL[here.why] || "#B8B1D9" : "", list };
}

/* ------------------------------------------------------------------ the "Sådan ved den det" sheet */
function chainItems(ctx, here) {
  const c = here.chain, nm = (r) => fullName(ctx, r);
  const items = [{ k: "screen", lbl: ctx.t("Skærm"), sub: c.screen ? nm(c.screen.room) : ctx.t("Intet rum") }];
  if (bermudaOn(ctx)) items.push({ k: "bermuda", lbl: "Bermuda", sub: c.bermuda ? nm(c.bermuda.room) : ctx.t("Ikke fundet") });
  items.push({ k: "motion", lbl: ctx.t("Bevægelse"), sub: c.motion ? `${nm(c.motion.room)} · ${c.motion.ago ? ctx.t("{n} min", { n: c.motion.ago }) : ctx.t("nu")}` : c.hasMotion ? (c.quiet != null ? ctx.t("Stille {n} min", { n: c.quiet }) : ctx.t("Stille")) : ctx.t("Ingen sensor") });
  items.push({ k: "habit", lbl: ctx.t("Vane"), sub: c.habit ? (here.why === "habit" ? `${nm(c.habit.room)} · ${ctx.t("gæt")}` : nm(c.habit.room)) : ctx.t("Ikke brugt") });
  return items.map((it, i) => ({ ...it, num: i + 1, on: here.why === it.k }));
}
function howHtml(ctx) {
  const { t } = ctx;
  const rooms = K.allRooms(ctx);
  const here = hereNow(ctx) || { chain: { screen: null, motion: null, habit: null, hasMotion: false, quiet: null }, why: null };
  const mine = LS.get(K_SCREEN) || "";
  const bm = browserModArea(ctx);
  const TXT = {
    screen: bm ? t("Browser Mod siger, at denne skærm står i et område. Det vinder over alt andet.") : t("Hvis skærmen hænger fast i ét rum, så vælg det her. Det gælder kun denne skærm."),
    bermuda: t("Bermuda finder din telefon via Bluetooth og ved, hvilket område den er i."),
    motion: t("Et rum med bevægelse inden for 2 minutter."),
    habit: t("De rum, I plejer at åbne på denne skærm på denne tid af dagen. Det er et gæt."),
  };
  const opts = [`<option value="">${esc(t("Intet rum – brug bevægelse og vaner"))}</option>`, ...rooms.map((r) => `<option value="${esc(r.id)}" ${mine === r.id ? "selected" : ""}>${esc(fullName(ctx, r))}</option>`)].join("");
  const up =
    ctx.isParent && !bermudaOn(ctx)
      ? `<div class="hj-up"><div class="hj-up-h"><span class="hj-up-k">${esc(t("Opgradering"))}</span><span class="hj-up-chip">${esc(t("Ikke installeret"))}</span></div>
      <h3>${esc(t("Hvem er i hvilket rum"))}</h3><p class="t-sub">${esc(t("Med en lille Bluetooth-lytter i hvert rum kan Hverdagsro se, hvilket rum hver telefon er i."))}</p>
      <ol class="hj-steps"><li><span>1</span>${svg("wifi")}<b>${esc(t("ESP32 i hvert rum"))}</b></li><li><span>2</span>${svg("wave")}<b>Bermuda</b></li><li><span>3</span>${svg("user")}<b>Private BLE Device</b></li></ol></div>`
      : "";
  return `<div class="hj-how"><h2>${esc(t("Sådan ved den det"))}</h2><p class="t-sub">${esc(t("Hverdagsro bruger den første kilde, der ved noget."))}</p>
    <ol class="hj-how-l">${chainItems(ctx, here)
      .map(
        (c) => `<li class="${c.on ? "on" : ""}" data-k="${c.k}" style="--src:${SRC_COL[c.k]}"><span class="hj-src-n">${c.num}</span><div><b>${esc(c.lbl)} · ${esc(c.sub)}</b><small>${esc(TXT[c.k])}</small>${
          c.k === "screen" && !bm ? `<label class="hj-how-sel"><span>${esc(t("Denne skærm hører til"))}</span><select data-in="hj-screen">${opts}</select></label>` : ""
        }</div></li>`
      )
      .join("")}</ol>${up}
    <div class="sheet-actions"><button class="btn soft" data-close>${esc(t("Luk"))}</button></div></div>`;
}
let howSheet = null;
function openHow(ctx) {
  howSheet = ctx.sheet(howHtml(ctx), { cls: "hj-sheet" });
}

/* ------------------------------------------------------------------ the wheel's "?" */
function helpHtml(ctx) {
  const { t } = ctx;
  const steps = [
    [SI.hold, t("Hold"), t("Rum-knappen et øjeblik")],
    [SI.slide, t("Glid"), t("hen over rummet")],
    [SI.lift, t("Slip"), t("så åbner rummet")],
  ];
  return `<div class="hj-helpc"><h2>${esc(t("Hurtighjul"))}</h2>
    <div class="hj-hsteps">${steps.map(([d, a, b]) => `<div>${P(d, "", 1.9)}<b>${esc(a)}</b><small>${esc(b)}</small></div>`).join("")}</div>
    <div class="hj-hrow">${P(SI.list, "", 1.9)}<span>${esc(t("Tryk på Rum = overblik over hele huset"))}</span></div>
    <button class="hj-hrow hj-hlink" data-act="hj-how" data-from="help">${P("M12 3l8 4.5v9L12 21l-8-4.5v-9z", "", 1.9)}<span>${esc(t("Sådan ved den, hvor du er"))}</span></button>
    <div class="hj-hbtns"><button class="btn" data-act="hj-demo">${esc(t("Vis mig"))}</button><button class="btn soft" data-close>${esc(t("Luk"))}</button></div></div>`;
}

/* ------------------------------------------------------------------ the list's own events */
function bind(ctx) {
  const root = ctx.root;
  if (!root || S.bound === root) return;
  S.bound = root;
  // Using the list keeps its order (rows don't jump under a finger).
  const touch = (e) => {
    if (e.target.closest?.("[data-hj]")) S.touch = Date.now();
  };
  root.addEventListener("pointerdown", touch, true);
  root.addEventListener("wheel", touch, { capture: true, passive: true });
  ctx.host?.addEventListener?.("scroll", () => ctx.root.querySelector("[data-hj]") && (S.touch = Date.now()), { passive: true });
}

/* ------------------------------------------------------------------ opening a room: it grows out of where it was */
function animateOpen(ctx, rect) {
  if (!rect || reduced()) return;
  const v = ctx.$("main")?.querySelector(":scope > .view");
  if (!v?.animate) return;
  // the room itself grows out of where it was (its place on the picture, its row in the list)
  const el = v.querySelector(".r5-room");
  const R = el?.getBoundingClientRect();
  if (!R?.width) return;
  const k = Math.max(0.35, Math.min(1.05, Math.max(rect.width / R.width, rect.height / R.height)));
  const dx = rect.left + rect.width / 2 - (R.left + R.width / 2), dy = rect.top + rect.height / 2 - (R.top + R.height / 2);
  el.animate([{ transform: `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) scale(${k.toFixed(3)})` }, { transform: "none" }], { duration: 620, easing: "cubic-bezier(.22,.76,.18,1)" });
}
function openRoom(ctx, id, rect) {
  if (kameraOn(ctx)) storeOrder(HB.spatialOrder(HB.model(ctx)));
  else {
    const m = model(ctx);
    if (m) storeOrder(m.order);
  }
  countOpen(id);
  S.refresh = true;
  ctx.go("rum:" + id);
  animateOpen(ctx, rect);
}

/* ------------------------------------------------------------------ one tap for a room's light */
async function toggleLight(ctx, id) {
  const r = K.allRooms(ctx).find((x) => x.id === id);
  if (!r) return;
  const x = info(ctx, r);
  const ok = x.L.filter((l) => l.s !== -1);
  if (!ok.length) return;
  const on = !x.lit;
  S.touch = Date.now(); // the row stays where it is
  let ids;
  if (!on) {
    // Off: remember what was on, so the next tap brings back just those (Home Assistant keeps their brightness).
    ids = ok.filter((l) => l.s === 1).map((l) => l.id);
    S.prev[id] = ids;
  } else {
    const prev = (S.prev[id] || []).filter((e) => ok.some((l) => l.id === e));
    ids = prev.length ? prev : ok.map((l) => l.id);
    S.prev[id] = null;
  }
  const until = Date.now() + 5000;
  for (const e of ids) S.pend[e] = { on, until };
  ctx.render();
  const lights = ids.filter((e) => e.startsWith("light.")), other = ids.filter((e) => !e.startsWith("light."));
  if (lights.length) await ctx.call("light", on ? "turn_on" : "turn_off", { entity_id: lights });
  if (other.length) await ctx.call("homeassistant", on ? "turn_on" : "turn_off", { entity_id: other });
}

/* ------------------------------------------------------------------ the wheel */
const W = { el: null, ctx: null, g: null, rank: [], by: null, hover: null, sticky: false, demo: [], tab: null };
const rad = (d) => (d * Math.PI) / 180;
/* The rings around the tab: as many rooms as fit, the likeliest nearest and in the middle of its ring. The rings,
   their span and size are fitted to the screen once, so the wheel fits wherever the tab is (bottom on a phone, top
   on a tablet or PC). */
function wheelGeo(n, O, Wv, Hv) {
  const wide = Wv >= 860;
  const sizes = wide ? [64, 58, 52] : [54, 50, 46];
  const gap0 = wide ? 88 : 72, bases = wide ? [116, 104] : [96, 86];
  const caps = [3, 4, 5, 6, 7, 8];
  const rings = [];
  for (let i = 0, left = n; left > 0 && i < caps.length; i++) {
    const c = Math.min(caps[i], left);
    rings.push(c);
    left -= c;
  }
  const mid0 = (Math.atan2(Hv / 2 - O.y, Wv / 2 - O.x) * 180) / Math.PI;
  const spans = wide ? [128, 112, 100, 90, 80, 72] : [112, 100, 90, 80, 72, 64];
  const dms = [0, 10, -10, 20, -20, 30, -30, 40, -40, 50, -50];
  const top = 8, bot = Hv - 6;
  const build = (size, base, span, mid) => {
    const gap = Math.max(size + 16, gap0 - (sizes[0] - size));
    const radii = rings.map((_, i) => base + i * gap);
    const pos = [];
    rings.forEach((c, ri) => {
      const angs = [];
      for (let j = 0; j < c; j++) angs.push(c === 1 ? mid : mid - span / 2 + (span * j) / (c - 1));
      angs
        .map((a, j) => j)
        .sort((x, y) => Math.abs(angs[x] - mid) - Math.abs(angs[y] - mid))
        .forEach((j, q) => pos.push({ x: O.x + radii[ri] * Math.cos(rad(angs[j])), y: O.y + radii[ri] * Math.sin(rad(angs[j])), ring: ri, ang: angs[j], q, step: c > 1 ? span / (c - 1) : span }));
    });
    return { size, radii, rings, span, mid, pos, O, wide, a0: mid - span / 2, a1: mid + span / 2 };
  };
  const fits = (g) => {
    const h = g.size / 2;
    for (const p of g.pos) if (p.x - h < 6 || p.x + h > Wv - 6 || p.y - h < top || p.y + h + 18 > bot) return false;
    for (let i = 0; i < g.rings.length; i++) if (g.rings[i] > 1 && g.radii[i] * rad(g.span / (g.rings[i] - 1)) < g.size + 8) return false;
    return true;
  };
  let last = null;
  for (const size of sizes)
    for (const base of bases)
      for (const span of spans)
        for (const dm of dms) {
          const g = build(size, base, span, mid0 + dm);
          if (fits(g)) return g;
          last = g;
        }
  // Nothing fits (a very small screen or very many rooms): the smallest wheel, kept on the screen.
  for (const p of last.pos) {
    p.x = Math.max(last.size / 2 + 4, Math.min(Wv - last.size / 2 - 4, p.x));
    p.y = Math.max(last.size / 2 + 4, Math.min(Hv - last.size / 2 - 20, p.y));
  }
  return last;
}
function hitAt(x, y) {
  const g = W.g;
  if (!g) return null;
  const dx = x - g.O.x, dy = y - g.O.y, d = Math.hypot(dx, dy);
  if (d < g.radii[0] * 0.55 || d > g.radii[g.radii.length - 1] + g.size) return null;
  let ri = 0;
  g.radii.forEach((r, i) => {
    if (Math.abs(d - r) < Math.abs(d - g.radii[ri])) ri = i;
  });
  const a = (Math.atan2(dy, dx) * 180) / Math.PI;
  let best = null, bd = 1e9, thr = 34;
  W.rank.forEach((id, k) => {
    const p = g.pos[k];
    if (!p || p.ring !== ri) return;
    const da = Math.abs((((a - p.ang) % 360) + 540) % 360 - 180);
    if (da < bd) {
      bd = da;
      best = id;
      thr = Math.max(14, Math.min(34, p.step * 0.5 + 10));
    }
  });
  return bd > thr ? null : best;
}
const isOut = (x, y) => W.g && Math.hypot(x - W.g.O.x, y - W.g.O.y) > W.g.radii[0] * 0.55;
function bannerHtml(ctx) {
  const { t } = ctx;
  const x = W.hover && W.by.get(W.hover);
  if (x)
    return `<div class="hj-bn"><span class="hj-bn-n">${esc(x.r.name)}</span>${strip(x.L, "big")}<span class="hj-bn-s"><span>${esc(x.total ? (x.on ? t("{n} af {total} tændt", { n: x.on, total: x.total }) : t("Slukket")) : "")}</span>${statusBits(ctx, x)}</span></div>`;
  const steps = W.sticky ? [[SI.tap, t("Tryk et rum"), 1]] : [[SI.hold, t("Hold"), W.step === 0 ? 1 : 0.55], [SI.slide, t("Glid"), W.step === 0 ? 0.55 : W.step === 2 ? 0.55 : 1], [SI.lift, t("Slip"), W.step === 2 ? 1 : 0.55]];
  return `<div class="hj-hint">${steps.map(([d, txt, op]) => `<span style="opacity:${op}">${P(d, "", 2)}${esc(txt)}</span>`).join("")}</div>`;
}
function setHover(id) {
  if (!W.el || id === W.hover) return;
  W.hover = id;
  for (const b of W.el.querySelectorAll(".hj-b")) b.classList.toggle("on", b.dataset.id === id);
  const k = id ? W.rank.indexOf(id) : -1, p = k >= 0 ? W.g.pos[k] : null;
  const line = W.el.querySelector(".hj-wl");
  if (line) {
    line.setAttribute("d", p ? `M${W.g.O.x.toFixed(1)} ${W.g.O.y.toFixed(1)} L${p.x.toFixed(1)} ${p.y.toFixed(1)}` : "M0 0");
    const x = id && W.by.get(id);
    line.style.stroke = x?.col ? `rgb(${x.col})` : "";
  }
  const bn = W.el.querySelector(".hj-banner");
  if (bn) {
    bn.innerHTML = bannerHtml(W.ctx);
    bn.classList.toggle("hov", !!id);
  }
  if (id) buzz(6);
}
function setSticky(v) {
  W.sticky = v;
  if (!W.el) return;
  W.el.classList.toggle("sticky", v);
  const o = W.el.querySelector(".hj-o");
  if (o) o.innerHTML = P(v ? SI.x : SI.room, "", 2.2);
  const bn = W.el.querySelector(".hj-banner");
  if (bn && !W.hover) bn.innerHTML = bannerHtml(W.ctx);
  if (v) W.el.querySelector(".hj-b button")?.focus({ preventScroll: true });
}
function openWheel(ctx, tab, demo = false) {
  if (W.el) return;
  const rooms = K.allRooms(ctx);
  if (!rooms.length || !tab?.isConnected) return;
  const xs = rooms.map((r) => info(ctx, r));
  const ranked = wheelRank(xs).slice(0, 33);
  const ic = tab.querySelector(".hj-tabic") || tab.querySelector("svg") || tab;
  const tr = ic.getBoundingClientRect();
  const Wv = window.innerWidth || document.documentElement.clientWidth, Hv = window.innerHeight || document.documentElement.clientHeight;
  const O = { x: tr.left + tr.width / 2, y: tr.top + tr.height / 2 };
  const g = wheelGeo(ranked.length, O, Wv, Hv);
  Object.assign(W, { ctx, g, rank: ranked.map((x) => x.r.id), by: new Map(xs.map((x) => [x.r.id, x])), hover: null, sticky: false, tab, step: 1 });
  const { t } = ctx;
  const low = O.y > Hv / 2;
  const sz = g.size;
  const arcs = g.radii
    .map((r) => {
      const a0 = rad(g.a0 - 9), a1 = rad(g.a1 + 9);
      return `<path d="M${(O.x + r * Math.cos(a0)).toFixed(1)} ${(O.y + r * Math.sin(a0)).toFixed(1)} A${r} ${r} 0 0 1 ${(O.x + r * Math.cos(a1)).toFixed(1)} ${(O.y + r * Math.sin(a1)).toFixed(1)}" stroke-width="${sz + 4}"/>`;
    })
    .join("");
  const bubbles = ranked
    .map((x, k) => {
      const p = g.pos[k];
      if (!p) return "";
      return `<div class="hj-b${x.lit ? " lit" : ""}" data-id="${esc(x.r.id)}" style="left:${(p.x - sz / 2).toFixed(1)}px;top:${(p.y - sz / 2).toFixed(1)}px;width:${sz}px;height:${sz}px;--dx:${(O.x - p.x).toFixed(1)}px;--dy:${(O.y - p.y).toFixed(1)}px;animation-delay:${p.ring * 55 + p.q * 16}ms${x.col ? `;--c:${x.col}` : ""}">
        <button data-hj-b="${esc(x.r.id)}" aria-label="${esc(`${t("Åbn")} ${aria(ctx, x)}`)}">${roomIcon(ctx, x.r)}</button><span class="hj-bl${p.x < 58 ? " l" : p.x > Wv - 58 ? " r" : ""}">${esc(x.r.name)}</span></div>`;
    })
    .join("");
  const el = document.createElement("div");
  el.className = `hj-wh${g.wide ? " wide" : ""}${low ? " low" : " high"}`;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", t("Hurtighjul"));
  el.innerHTML = `<button class="hj-dim" data-hj-close aria-label="${esc(t("Luk hurtighjul"))}"></button>
    <svg class="hj-arcs" width="${Wv}" height="${Hv}" viewBox="0 0 ${Wv} ${Hv}" aria-hidden="true">${arcs}<path class="hj-wl" d="M0 0"/></svg>
    <div class="hj-banner" aria-live="polite">${bannerHtml(ctx)}</div>
    <span class="hj-o" aria-hidden="true" style="left:${O.x}px;top:${O.y}px">${P(SI.room, "", 2.2)}</span>
    ${bubbles}`;
  el.addEventListener("click", (e) => {
    if (W.demo.length) return stopDemo(true);
    // iOS synthesises the click that ends a hold at the finger's spot, which is now this overlay's veil: it doesn't close it.
    if (Date.now() < H.skipUntil && e.target.closest("[data-hj-close]")) return;
    const b = e.target.closest("[data-hj-b]");
    if (b) return wheelPick(b.dataset.hjB);
    if (e.target.closest("[data-hj-close]")) closeWheel();
  });
  el.addEventListener("pointerdown", () => W.demo.length && stopDemo(true));
  (ctx.root.querySelector("#app") || ctx.root).appendChild(el);
  W.el = el;
  ctx._busy = true;
  addEventListener("keydown", onKey, true);
  if (!demo) buzz(12);
}
function onKey(e) {
  if (e.key === "Escape" && W.el) {
    e.stopPropagation();
    closeWheel();
  }
}
/* 0.61.1: another page was opened (a tab, a link) while the wheel or the house stayed open: they go. */
export function closePickers() {
  if (L.el) closeLens();
  if (W.el) closeWheel();
}
function closeWheel() {
  const ctx = W.ctx;
  stopDemo(false);
  removeEventListener("keydown", onKey, true);
  W.el?.remove();
  W.el = null;
  W.hover = null;
  W.sticky = false;
  if (ctx) {
    ctx._busy = false;
    if (ctx.host?._dirty) ctx.render();
  }
}
function wheelPick(id) {
  const ctx = W.ctx;
  if (!ctx || !id) return closeWheel();
  const b = W.el?.querySelector(`.hj-b[data-id="${CSS.escape(id)}"]`);
  const rect = b?.getBoundingClientRect();
  closeWheel();
  openRoom(ctx, id, rect);
}

/* ------------------------------------------------------------------ the hold on the Rum tab */
const H = { press: null, holdT: 0, skipUntil: 0, ctx: null };
const holdable = (ctx) => !!ctx?.data && !!ctx.hass && !ctx.isKid && ctx.on("house") && K.allRooms(ctx).length > 0;
const rumTabEl = (ctx) => ctx.root?.querySelector?.('#tabs [data-tab="rum"]');
function endPress() {
  clearTimeout(H.holdT);
  removeEventListener("pointermove", onMove, true);
  removeEventListener("pointerup", onUp, true);
  removeEventListener("pointercancel", onCancel, true);
  H.press?.tab?.classList.remove("hj-pressing");
  const pr = H.press;
  H.press = null;
  return pr;
}
function wheelFromPress() {
  const pr = H.press;
  if (!pr || W.el || L.el) return;
  clearTimeout(H.holdT);
  pr.tab.classList.remove("hj-pressing");
  // With a picture of the house the hold opens the lens over the house; without, the wheel.
  if (kameraOn(H.ctx)) openLens(H.ctx, { x: pr.x, y: pr.y, from: "tab" });
  else openWheel(H.ctx, pr.tab);
  if (!W.el && !L.el) {
    endPress();
    H.ctx._busy = false;
  }
}
function onMove(e) {
  const pr = H.press;
  if (!pr || e.pointerId !== pr.id) return;
  if (!W.el && !L.el) {
    // press-and-slide: moving off the tab opens the wheel at once
    if (Math.hypot(e.clientX - pr.x, e.clientY - pr.y) > 22) wheelFromPress();
    else return;
  }
  if (L.el) {
    if (e.cancelable) e.preventDefault();
    return lensMove(e, pr);
  }
  if (!W.el) return;
  if (e.cancelable) e.preventDefault();
  if (isOut(e.clientX, e.clientY)) pr.moved = true;
  setHover(hitAt(e.clientX, e.clientY));
}
function onUp(e) {
  const pr = H.press;
  if (!pr || e.pointerId !== pr.id) return;
  endPress();
  const ctx = H.ctx;
  if (!W.el && !L.el) {
    // a tap: the click that follows opens the list
    ctx._busy = false;
    S.refresh = true;
    return;
  }
  H.skipUntil = Date.now() + 600;
  if (L.el) return lensUp(e, pr);
  const h = hitAt(e.clientX, e.clientY);
  if (h) wheelPick(h);
  else if (!pr.moved) {
    setHover(null);
    setSticky(true);
  } else closeWheel();
}
function onCancel(e) {
  const pr = H.press;
  if (!pr || e.pointerId !== pr.id) return;
  endPress();
  if (L.el) {
    if (!L.sticky) closeLens();
  } else if (W.el && !W.sticky) closeWheel();
  else if (!W.el) H.ctx._busy = false;
}
export function tabHold(ctx, tabs) {
  if (!tabs || tabs._hjHold) return;
  tabs._hjHold = true;
  H.ctx = ctx;
  tabs.addEventListener("pointerdown", (e) => {
    if (!W.el) H.skipUntil = 0; // a new press: the click that follows is its own
    const tab = e.target.closest?.('[data-tab="rum"]');
    if (!tab || H.press || W.el || L.el || (e.pointerType === "mouse" && e.button !== 0) || !holdable(ctx)) return;
    stopDemo(true);
    H.press = { id: e.pointerId, x: e.clientX, y: e.clientY, tab, moved: false };
    // No redraw of the tabs under the finger.
    ctx._busy = true;
    tab.classList.add("hj-pressing");
    clearTimeout(H.holdT);
    H.holdT = setTimeout(wheelFromPress, 320);
    addEventListener("pointermove", onMove, { capture: true, passive: false });
    addEventListener("pointerup", onUp, true);
    addEventListener("pointercancel", onCancel, true);
  });
  // A long touch would open the browser's menu.
  tabs.addEventListener("contextmenu", (e) => {
    if (e.target.closest?.('[data-tab="rum"]') && holdable(ctx)) e.preventDefault();
  });
}
/* The click that ends a hold is not a tap on Rum. */
export function holdSwallow() {
  if (Date.now() < H.skipUntil) {
    H.skipUntil = 0;
    return true;
  }
  return false;
}
/* The Rum tab's button: its label tells about the hold; the icon gets the wheel's three dots and a ring that fills
   while it is held. */
export function rumTab(ctx, name, icon) {
  if (!holdable(ctx)) return null;
  return {
    attrs: ` data-hold="1" aria-label="${esc(`${name}. ${kameraOn(ctx) ? ctx.t("Tryk for huset, hold for rumvælgeren") : ctx.t("Tryk for overblik, hold for hurtighjul")}`)}"`,
    icon: `<span class="hj-tabic">${icon}<svg class="hj-dots" viewBox="0 0 12 12" aria-hidden="true"><circle cx="2" cy="10" r="1.3"/><circle cx="3.5" cy="5" r="1.3" opacity=".75"/><circle cx="7.5" cy="2" r="1.3" opacity=".5"/></svg><svg class="hj-ring" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22"/></svg></span>`,
  };
}

/* ------------------------------------------------------------------ "Vis mig": the hold, played */
function stopDemo(close) {
  if (!W.demo.length) return;
  W.demo.forEach(clearTimeout);
  W.demo = [];
  W.el?.querySelector(".hj-finger")?.remove();
  if (close) closeWheel();
}
function runDemo(ctx) {
  const tab = rumTabEl(ctx);
  if (!tab) return;
  openWheel(ctx, tab, true);
  if (!W.el) return;
  const g = W.g, at = (ms, fn) => W.demo.push(setTimeout(fn, ms));
  const f = document.createElement("span");
  f.className = "hj-finger";
  f.setAttribute("aria-hidden", "true");
  W.el.appendChild(f);
  const fs = g.wide ? 54 : 46;
  const put = (p, down) => (f.style.transform = `translate(${(p.x - fs / 2).toFixed(1)}px,${(p.y - fs / 2).toFixed(1)}px) scale(${down ? 0.8 : 1})`);
  const step = (s) => {
    W.step = s;
    if (!W.hover && W.el) W.el.querySelector(".hj-banner").innerHTML = bannerHtml(ctx);
  };
  const a = W.rank[1] ? g.pos[1] : g.pos[0], b = g.pos[0];
  step(0);
  put(g.O, false);
  at(250, () => put(g.O, true));
  at(700, () => (step(1), put(a, true)));
  at(1250, () => setHover(W.rank[W.rank[1] ? 1 : 0]));
  at(1900, () => (setHover(null), put(b, true)));
  at(2450, () => setHover(W.rank[0]));
  at(3300, () => (step(2), put(b, false), W.el?.querySelector(`.hj-b[data-id="${CSS.escape(W.rank[0])}"]`)?.classList.add("pop")));
  at(4300, () => {
    W.demo = [];
    closeWheel();
  });
}

/* ------------------------------------------------------------------ Kamera (0.34.0): the picker on the house picture
   Prototype: "Kameraet og linsen" (Rumvælger, runde 4: Kamera + KameraTablet). The household's own picture of the house
   (hv-husbillede.js) is the Rum tab: drag to look around, a name plate per room (name, light strip, motion, music, an
   open door, one tap for the light), "Her nu" outlined, every lamp that is on lit on the picture. Tap a room → the
   camera flies into it and the room page opens out of it; the room page's arrows walk to the room behind the wall.
   Hold the Rum tab (or press the picture) → the house recedes, a lens (the same picture, ×3) follows the finger, the
   room under it lifts out with its name and light; release to fly in, release on nothing to cancel.

   Sådan bygges det: the page is drawn like any view (a re-render keeps where the camera is, KAM.g); while a finger is
   down nothing is redrawn (ctx._busy) and only transforms change (CSS transitions, no per-frame state). The lens is an
   overlay of its own (like the wheel), so it also opens over Hjem. The picture's lights are hv-husbillede.js stageHtml. */
const KAM = { g: null, size: null, ctx: null, press: null, holdT: 0, noClick: 0, last: null, flying: false, raf: 0 };
const L = { el: null, ctx: null, M: null, g: null, cam: null, hover: null, sticky: false, moved: false, demo: [], skipUntil: 0, from: "", pend: null };
/* Kamera is on when the household has a picture with rooms on it (and it has loaded once, so its size is known). */
function kameraOn(ctx) {
  if (!ctx?.data || !HB.cfgOf(ctx)) return false;
  // 0.58: the family can choose the drawing for the room picker (Husbygger › Oversigt)
  if (ctx.data.settings?.show?.picker === "plan") return false;
  try {
    const M = HB.model(ctx);
    return !!M && M.ready && M.mapped.length > 0;
  } catch (e) {
    return false;
  }
}
const TABS_H = () => {
  const t = KAM.ctx?.root?.querySelector?.(".tabs");
  const r = t?.getBoundingClientRect?.();
  if (!r || !r.height) return { top: 0, bot: 0 };
  return r.top > innerHeight / 2 ? { top: 0, bot: Math.max(0, innerHeight - r.top) } : { top: Math.max(0, r.bottom), bot: 0 };
};
/* The camera over the page: picture px → page px is p = t + k · px. Phone: the house big (about 1085 px wide, as the
   prototype's 0.9 of its 1206 px render), drag to look around; tablet and PC: the whole house. */
const HK_TOP = 118; // where the picture begins on a phone: under the logo row and the title
/* Room for the whole house and the big plates: a tablet or a PC (a phone on its side is low: it looks around instead). */
const bigScreen = (w, h) => w >= 820 && h >= 520;
function geoK(M, Wv, Hv) {
  const wide = bigScreen(Wv, Hv);
  const top = wide ? 150 : HK_TOP; // the app's logo row and the title
  let k;
  if (!wide) {
    k = Math.min(1085 / M.W, (Hv - 92) / M.H); // (big enough that it reaches both edges of the screen)
    if (M.W * k < Wv - 16) k = Hv < 520 ? Wv / M.W : Math.min((Wv - 16) / M.W, (Hv - top - 16) / M.H);
  } else k = Math.min((Wv - 64) / M.W, (Hv - top - 20) / M.H);
  const w = M.W * k, h = M.H * k, y0 = top;
  const x = w > Wv ? [Wv - w, 0] : [(Wv - w) / 2, (Wv - w) / 2];
  const y = h > Hv - y0 ? [Hv - h, y0] : [y0 + (Hv - y0 - h) / 2, y0 + (Hv - y0 - h) / 2];
  return { wide, Wv, Hv, k, w, h, x, y, pan: x[0] < x[1] || y[0] < y[1], tx: (x[0] + x[1]) / 2, ty: (y[0] + y[1]) / 2 };
}
const clampV = (v, [a, b]) => Math.max(a, Math.min(b, v));
const camT = (tx, ty, k) => `translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) scale(${k.toFixed(4)})`;
/* The camera in a room: the room big in the upper part of the screen (where the room page's top will be). */
function roomCam(M, r, Wv, wide) {
  const box = wide ? { x: Math.max(0, (Wv - 760) / 2), y: 70, w: Math.min(760, Wv), h: 560 } : { x: 0, y: 110, w: Wv, h: 360 };
  const b = r.bb || { cx: r.pin[0], cy: r.pin[1], w: 60, h: 60 };
  // in, never out: a big room is left bigger than the box rather than the camera flying backwards
  const k = Math.max(Math.min((box.w * 0.86) / Math.max(b.w, 20), (box.h * 0.8) / Math.max(b.h, 20), 2.1 * (1206 / M.W)), (KAM.g?.k || 0) * 1.12);
  return { k, tx: box.x + box.w / 2 - b.cx * k, ty: box.y + box.h / 2 - b.cy * k };
}
const ptsOf = (P) => P.map((p) => `${(+p[0]).toFixed(1)},${(+p[1]).toFixed(1)}`).join(" ");
const holePath = (M, P) => `M0 0H${M.W}V${M.H}H0Z${P ? ` M${P.map((p) => `${(+p[0]).toFixed(1)} ${(+p[1]).toFixed(1)}`).join(" L")}Z` : ""}`;
/* Every lamp of the house now (the rooms' lamps, and the lamps that only have a light layer). */
function lampsNow(ctx, m, M) {
  const out = m.xs.flatMap((x) => x.L);
  const seen = new Set(out.map((l) => l.id));
  for (const id of M.layers.keys()) if (!seen.has(id) && ctx.hass.states[id]) out.push(lampOf(ctx, { ent: id }));
  return out;
}
function chipHtml(ctx, x, R, k, here) {
  const n = fullName(ctx, x.r);
  const st = [];
  if (x.mot != null && x.mot <= 10) st.push(`<span class="hk-s mot">${P(SI.motion, "", 2.4)}</span>`);
  if (x.music) st.push(`<span class="hk-s mus${x.music.playing ? " on" : ""}">${P(x.music.tv ? SI.tv : SI.music, "", 2.4)}</span>`);
  if (x.door) st.push(`<span class="hk-s door">${P(SI.door, "", 2.4)}</span>`);
  return `<div class="hk-chip${x.lit ? " lit" : ""}${here ? " here" : ""}${canLight(x) ? " hasb" : ""}" data-hk-chip="${esc(x.r.id)}" style="left:${(R.pin[0] * k).toFixed(1)}px;top:${(R.pin[1] * k).toFixed(1)}px${x.col ? `;--c:${x.col}` : ""}${here ? `;--src:${here}` : ""}">
    <button class="hk-cm" data-act="hk-open" data-id="${esc(x.r.id)}" aria-label="${esc(`${ctx.t("Åbn")} ${aria(ctx, x)}`)}"><span class="hk-face"><b>${esc(x.r.name)}</b>${x.lit ? strip(x.L, "xs") : ""}${st.join("")}</span></button>${
      canLight(x) ? `<button class="hk-cb${x.lit ? " lit" : ""}" data-act="hj-light" data-id="${esc(x.r.id)}" aria-pressed="${x.lit}" aria-label="${esc(x.lit ? ctx.t("Sluk lyset i {room}", { room: n }) : ctx.t("Tænd lyset i {room}", { room: n }))}"><span>${P(SI.bulb, "", 2.2)}</span></button>` : ""
    }</div>`;
}
function kameraHtml(ctx, m) {
  const M = HB.model(ctx);
  KAM.ctx = ctx;
  const { t } = ctx;
  const Wv = KAM.size?.w || innerWidth, Hv = KAM.size?.h || Math.max(400, innerHeight - (ctx.narrow || innerWidth < 640 ? 70 : 54));
  const g0 = KAM.g;
  const g = geoK(M, Wv, Hv);
  // where the camera was (a redraw keeps it); the first time: "Her nu", else the middle of the house
  const here = m.here?.room?.id ? M.byId.get(m.here.room.id) : null;
  if (g0 && g0.Wv === g.Wv && g0.Hv === g.Hv && g0.k === g.k) {
    g.tx = clampV(g0.tx, g.x);
    g.ty = clampV(g0.ty, g.y);
  } else if (here?.pin) {
    g.tx = clampV(Wv / 2 - here.pin[0] * g.k, g.x);
    g.ty = clampV(Hv / 2 + 40 - here.pin[1] * g.k, g.y);
  }
  KAM.g = g;
  const base = HB.baseOf(ctx, M);
  const lamps = lampsNow(ctx, m, M);
  const by = m.by;
  // coming back from a room: the camera starts in it and flies out (after the page is drawn)
  const back = KAM.last && Date.now() - KAM.last.at < 120000 && M.byId.get(KAM.last.id)?.bb && !reduced() ? M.byId.get(KAM.last.id) : null;
  const cam = back ? roomCam(M, back, Wv, g.wide) : { tx: g.tx, ty: g.ty, k: g.k };
  if (back) KAM.back = back.id;
  KAM.last = null;
  const sw = (px) => (px / g.k).toFixed(2);
  const outlines = M.rooms
    .filter((R) => R.poly)
    .map((R) => {
      const x = by.get(R.id);
      if (!x) return "";
      if (here && R.id === here.id) return `<polygon points="${ptsOf(R.poly)}" class="hk-ol here" style="stroke:${SRC_COL[m.here.why] || "#B8B1D9"};stroke-width:${sw(2.5)}"/>`;
      if (x.mot != null && x.mot <= 10) return `<polygon points="${ptsOf(R.poly)}" class="hk-ol mot${x.mot === 0 ? " now" : ""}" style="stroke-width:${sw(x.mot === 0 ? 4 : 2.5)}"/>`;
      return "";
    })
    .join("");
  const chips = M.rooms
    .filter((R) => R.pin && by.get(R.id))
    .map((R) => chipHtml(ctx, by.get(R.id), R, g.k, here && R.id === here.id ? SRC_COL[m.here.why] || "#B8B1D9" : null))
    .join("");
  const loose = M.rooms.filter((R) => !R.pin && by.get(R.id));
  const more = loose.length
    ? `<div class="hk-more" role="group" aria-label="${esc(t("Rum uden plads på billedet"))}">${loose.map((R) => `<button class="hk-pill" data-act="hk-open" data-id="${esc(R.id)}">${esc(R.r.name)}</button>`).join("")}</div>`
    : "";
  const mini =
    g.pan && !g.wide
      ? `<button class="hk-mini" data-act="hk-mini" aria-label="${esc(t("Kort over huset: tryk for at se et andet sted"))}" style="width:92px;height:${((92 * M.H) / M.W).toFixed(1)}px"><img src="${esc(base.url)}" alt="" draggable="false"><span class="hk-mf" data-hk-mf style="${miniFrame(g, M)}"></span></button>`
      : "";
  const lampsOn = new Set(m.xs.flatMap((x) => x.L.filter((l) => l.s === 1).map((l) => l.id))).size;
  const nuN = m.nu.length + (m.hx?.lit ? 1 : 0);
  const hx = m.hx;
  const hereBtn = hx
    ? `<button class="hj-why hk-why${m.here.why === "habit" ? " guess" : ""}" data-act="hj-how" style="--src:${SRC_COL[m.here.why] || "#B8B1D9"}" aria-label="${esc(`${t("Her nu")}: ${whyText(ctx, m.here)}. ${t("Sådan ved den det")}`)}"><span class="hj-dot${m.here.why === "habit" ? "" : " hj-live"}"></span><b>${esc(t("Her nu"))}</b><span class="hk-wr">${esc(fullName(ctx, hx.r))}</span><span class="hk-ww">${esc(whyShort(ctx, m.here))}</span><span class="hj-q" aria-hidden="true">?</span></button>`
    : "";
  requestAnimationFrame?.(() => kameraAfter(ctx));
  return `<div class="hk${g.wide ? " wide" : ""}${back ? " back" : ""}" data-hk style="height:${Hv}px">
    <div class="hk-map" data-hk-map>
      <div class="hk-cam" data-hk-cam style="width:${M.W}px;height:${M.H}px;transform:${camT(cam.tx, cam.ty, cam.k)}">${HB.stageHtml(ctx, M, lamps, { base })}
        <svg class="hk-svg" viewBox="0 0 ${M.W} ${M.H}" width="${M.W}" height="${M.H}" aria-hidden="true"><path class="hk-dimp" data-hk-dim d="${back ? holePath(M, back.poly) : holePath(M, null)}" fill-rule="evenodd"/>${outlines}</svg></div>
      <div class="hk-pins" data-hk-pins style="transform:translate(${g.tx.toFixed(1)}px,${g.ty.toFixed(1)}px)">${chips}</div>
    </div>
    <div class="hk-top"><div class="hj-head"><div class="hj-ht"><h1>${esc(t("Rum"))}</h1><div class="hk-sub"><span class="hj-sum num">${esc(t("{n} lys · {m} i brug", { n: lampsOn, m: nuN }))}</span>${g.wide ? "" : hereBtn}</div></div>
      ${homeAvatars(ctx)}<button class="hj-help" data-act="hk-help" aria-label="${esc(t("Hjælp: sådan bruges huset"))}">${P("M9.2 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5 M12 18h.01", "", 2.2)}</button></div>${g.wide ? hereBtn : ""}</div>
    ${mini}${more}
  </div>`;
}
function miniFrame(g, M) {
  const s = 92 / M.W;
  const x = (-g.tx / g.k) * s, y = (-g.ty / g.k) * s, w = (g.Wv / g.k) * s, h = (g.Hv / g.k) * s;
  return `left:${Math.max(0, x).toFixed(1)}px;top:${Math.max(0, y).toFixed(1)}px;width:${Math.min(92, w).toFixed(1)}px;height:${Math.min((92 * M.H) / M.W, h).toFixed(1)}px`;
}
/* After the page is drawn: its real size (the tabs at the bottom or the top), the gestures, coming back from a room. */
function kameraAfter(ctx) {
  const hk = ctx.root?.querySelector?.("[data-hk]");
  if (!hk || !hk.isConnected) return;
  const tb = TABS_H();
  // the page's top without its entrance animation (the view slides in, so its own top is wrong for a moment)
  const top = (ctx.$?.("main") || hk).getBoundingClientRect().top + (ctx.host?.scrollTop || 0);
  const size = { w: Math.round(hk.clientWidth || innerWidth), h: Math.round(Math.max(280, innerHeight - top - tb.bot)) };
  if (!KAM.size || KAM.size.w !== size.w || KAM.size.h !== size.h) {
    KAM.size = size;
    if (!ctx._busy) return ctx.render(true);
  }
  // the screen turns, the window or Home Assistant's side bar changes: the house is fitted again
  if (!hk._ro && typeof ResizeObserver === "function") {
    hk._ro = new ResizeObserver(() => kameraAfter(ctx));
    hk._ro.observe(hk);
  }
  HB.paintStage(hk);
  const map = hk.querySelector("[data-hk-map]");
  if (map && !map._hk) {
    map._hk = true;
    map.addEventListener("pointerdown", mapDown);
    map.addEventListener("click", (e) => {
      if (Date.now() < KAM.noClick) {
        e.stopPropagation();
        e.preventDefault();
      }
    }, true);
    map.addEventListener("contextmenu", (e) => e.preventDefault());
    // The map never scrolls (a focused name plate off the screen would scroll it): the camera moves to it instead.
    map.addEventListener("scroll", () => {
      map.scrollLeft = 0;
      map.scrollTop = 0;
    });
    map.addEventListener("focusin", (e) => {
      const chip = e.target.closest?.("[data-hk-chip]"), g = KAM.g, R = chip && HB.model(ctx)?.byId.get(chip.dataset.hkChip);
      if (!R?.pin || !g?.pan) return;
      const x = g.tx + R.pin[0] * g.k, y = g.ty + R.pin[1] * g.k;
      if (x < 60 || x > g.Wv - 60 || y < 150 || y > g.Hv - 40) applyPan(g.Wv / 2 - R.pin[0] * g.k, g.Hv / 2 - R.pin[1] * g.k, !reduced());
    });
  }
  if (hk.classList.contains("back") && KAM.back) {
    KAM.back = null;
    // two frames: the room is on the screen, then the camera flies out to the house
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const g = KAM.g;
        hk.classList.remove("back");
        // the name plates come when the camera has landed
        hk.querySelector("[data-hk-pins]")?.animate?.([{ opacity: 0 }, { opacity: 0, offset: 0.65 }, { opacity: 1 }], { duration: 800 });
        hk.querySelector("[data-hk-cam]").style.transform = camT(g.tx, g.ty, g.k);
        const d = hk.querySelector("[data-hk-dim]");
        d?.setAttribute("d", holePath(HB.model(ctx), null));
      })
    );
  }
}
if (typeof addEventListener === "function") addEventListener("resize", () => KAM.ctx && kameraAfter(KAM.ctx));
function applyPan(tx, ty, glide = false) {
  const g = KAM.g, hk = KAM.ctx?.root?.querySelector("[data-hk]");
  if (!g || !hk) return;
  g.tx = clampV(tx, g.x);
  g.ty = clampV(ty, g.y);
  hk.classList.toggle("glide", glide);
  hk.classList.toggle("drag", !glide);
  hk.querySelector("[data-hk-cam]").style.transform = camT(g.tx, g.ty, g.k);
  hk.querySelector("[data-hk-pins]").style.transform = `translate(${g.tx.toFixed(1)}px,${g.ty.toFixed(1)}px)`;
  const f = hk.querySelector("[data-hk-mf]");
  if (f) f.setAttribute("style", miniFrame(g, HB.model(KAM.ctx)));
}
/* One finger on the picture: drag = look around (with a glide after it), hold = the lens, tap = fly into the room. */
function mapDown(e) {
  const ctx = KAM.ctx;
  if (!ctx || (e.pointerType === "mouse" && e.button !== 0) || KAM.press || KAM.flying || L.el || W.el) return;
  if (e.target.closest(".hk-cb")) return; // the light button keeps its tap
  const g = KAM.g;
  KAM.press = { id: e.pointerId, x: e.clientX, y: e.clientY, tx: g.tx, ty: g.ty, pan: false, chip: !!e.target.closest("[data-hk-chip]"), hist: [[e.clientX, e.clientY, performance.now()]], el: e.currentTarget };
  ctx._busy = true;
  clearTimeout(KAM.holdT);
  KAM.holdT = setTimeout(() => {
    const pr = KAM.press;
    if (!pr || pr.pan) return;
    KAM.noClick = Date.now() + 800;
    const hk = ctx.root.querySelector("[data-hk]");
    openLens(ctx, { x: pr.x, y: pr.y, from: "pic", start: { tx: g.tx, ty: g.ty, k: g.k, top: hk?.getBoundingClientRect().top || 0 } });
  }, 450);
  addEventListener("pointermove", mapMove, { capture: true, passive: false });
  addEventListener("pointerup", mapUp, true);
  addEventListener("pointercancel", mapUp, true);
}
function mapMove(e) {
  const pr = KAM.press;
  if (!pr || e.pointerId !== pr.id) return;
  if (L.el) {
    if (e.cancelable) e.preventDefault();
    return lensMove(e, pr);
  }
  const dx = e.clientX - pr.x, dy = e.clientY - pr.y;
  if (!pr.pan && Math.hypot(dx, dy) > 8) {
    clearTimeout(KAM.holdT);
    if (!KAM.g.pan) return;
    pr.pan = true;
    try {
      pr.el.setPointerCapture(pr.id);
    } catch (err) {
      /* fine */
    }
  }
  if (!pr.pan) return;
  if (e.cancelable) e.preventDefault();
  pr.hist.push([e.clientX, e.clientY, performance.now()]);
  if (pr.hist.length > 6) pr.hist.shift();
  pr.nx = pr.tx + dx;
  pr.ny = pr.ty + dy;
  if (!KAM.raf) KAM.raf = requestAnimationFrame(() => {
    KAM.raf = 0;
    if (KAM.press) applyPan(KAM.press.nx, KAM.press.ny);
  });
}
function mapUp(e) {
  const pr = KAM.press;
  if (!pr || e.pointerId !== pr.id) return;
  KAM.press = null;
  clearTimeout(KAM.holdT);
  removeEventListener("pointermove", mapMove, true);
  removeEventListener("pointerup", mapUp, true);
  removeEventListener("pointercancel", mapUp, true);
  const ctx = KAM.ctx;
  if (L.el) {
    if (e.type === "pointercancel") return L.sticky ? null : closeLens();
    L.skipUntil = Date.now() + 600;
    return lensUp(e, pr);
  }
  ctx._busy = false;
  if (pr.pan) {
    KAM.noClick = Date.now() + 400;
    // the glide: the speed of the last moment, a little further, CSS eases it out
    const a = pr.hist[0], b = pr.hist[pr.hist.length - 1], dt = Math.max(16, b[2] - a[2]);
    const vx = (b[0] - a[0]) / dt, vy = (b[1] - a[1]) / dt;
    const nx = pr.tx + (e.clientX - pr.x), ny = pr.ty + (e.clientY - pr.y);
    if (!reduced() && Math.hypot(vx, vy) > 0.25) applyPan(nx + vx * 220, ny + vy * 220, true);
    else applyPan(nx, ny);
  } else if (e.type === "pointerup" && !pr.chip) {
    // a tap on the picture: the room under the finger (a name plate opens its own room with its click)
    const g = KAM.g, hk = ctx.root.querySelector("[data-hk]"), R = hk.getBoundingClientRect();
    const id = HB.roomAtPx(HB.model(ctx), (e.clientX - R.left - g.tx) / g.k, (e.clientY - R.top - g.ty) / g.k, 40 / g.k);
    if (id) {
      KAM.noClick = Date.now() + 400;
      return flyIn(ctx, id);
    }
  }
  if (ctx.host?._dirty) ctx.render();
}
/* The camera flies into the room, then the room page opens out of it. */
function flyIn(ctx, id) {
  const M = HB.model(ctx), R = M?.byId.get(id), hk = ctx.root.querySelector("[data-hk]");
  if (!R || !hk || reduced() || !R.bb) return openRoom(ctx, id, hk?.querySelector(`[data-hk-chip="${CSS.escape(id)}"]`)?.getBoundingClientRect());
  const g = KAM.g, cam = roomCam(M, R, g.Wv, g.wide);
  KAM.flying = true;
  ctx._busy = true;
  hk.classList.remove("glide", "drag");
  hk.classList.add("flying");
  hk.querySelector("[data-hk-cam]").style.transform = camT(cam.tx, cam.ty, cam.k);
  hk.querySelector("[data-hk-dim]")?.setAttribute("d", holePath(M, R.poly));
  buzz(8);
  setTimeout(() => {
    KAM.flying = false;
    ctx._busy = false;
    const top = hk.getBoundingClientRect().top;
    const rect = { left: cam.tx + R.bb.x * cam.k, top: top + cam.ty + R.bb.y * cam.k, width: R.bb.w * cam.k, height: R.bb.h * cam.k };
    rect.right = rect.left + rect.width;
    rect.bottom = rect.top + rect.height;
    KAM.last = { id, at: Date.now() };
    openRoom(ctx, id, rect);
  }, 380); // the camera is still on its way in: the room page comes forward while it lands
}

/* ------------------------------------------------------------------ the lens: hold, glide, release */
function lensGeo(M, Wv, Ho, wide) {
  const low = !wide && Ho < 520; // a phone on its side: the house fills the height under the name
  const sFit = wide ? Math.min((Wv - 160) / M.W, (Ho - 82 - 130) / M.H) : Math.min((Wv - (low ? 430 : 16)) / M.W, (Ho - (low ? 24 : 290)) / M.H);
  const fx = (Wv - M.W * sFit) / 2;
  const fy = wide ? 82 + Math.max(30, (Ho - 82 - M.H * sFit) / 2) : low ? (Ho - M.H * sFit) / 2 : Math.min(Math.round(Ho * 0.4), Ho - M.H * sFit - 16);
  const R = wide ? 100 : 78;
  return { wide, low, Wv, Ho, k: sFit, tx: fx, ty: fy, R, sL: sFit * (wide ? 1.73 : 3) };
}
function openLens(ctx, { x, y, from, start = null, demo = false }) {
  if (L.el || W.el) return;
  const M = HB.model(ctx);
  if (!M?.ready) return;
  const m = model(ctx);
  if (!m) return;
  KAM.ctx = ctx;
  const tb = TABS_H();
  const Wv = innerWidth, Ho = innerHeight - tb.top - tb.bot;
  const g = lensGeo(M, Wv, Ho, bigScreen(Wv, Ho));
  Object.assign(L, { ctx, M, g, by: m.by, hover: null, sticky: false, moved: false, from, top: tb.top, skipUntil: 0 });
  const { t } = ctx;
  const base = HB.baseOf(ctx, M);
  const lens = { tx: g.tx, ty: g.ty, k: g.k };
  // where the house comes from: the page's camera (from the picture), else a little closer (from the tab)
  const s0 = start ? camT(start.tx, start.ty + start.top - tb.top, start.k) : camT(g.tx - (M.W * g.k * 0.04), g.ty - (M.H * g.k * 0.08), g.k * 1.08);
  const outl = M.rooms
    .filter((R) => R.poly && m.by.get(R.id))
    .map((R) => {
      const x = m.by.get(R.id);
      return `<polygon points="${ptsOf(R.poly)}" data-room="${esc(R.id)}" style="stroke:${x.lit ? `rgba(${x.col},.85)` : "rgba(255,255,255,.32)"};stroke-width:${(2.2 / g.k).toFixed(2)}"/>`;
    })
    .join("");
  // (a name at the picture's edge stays on the screen)
  const onScreen = (R) => {
    const half = (String(R.r.name).length * 7.4 + 22) / 2 + 6;
    return (clampV(g.tx + R.pin[0] * g.k, [half, Wv - half]) - g.tx) / g.k;
  };
  const pins = M.rooms
    .filter((R) => !R.poly && R.pin && m.by.get(R.id))
    .map((R) => `<span class="hk-opin" data-opin="${esc(R.id)}" style="left:${onScreen(R).toFixed(1)}px;top:${R.pin[1]}px;transform:translate(-50%,-50%) scale(${(1 / g.k).toFixed(3)})">${esc(R.r.name)}</span>`)
    .join("");
  const loose = M.rooms.filter((R) => !R.pin && m.by.get(R.id));
  const el = document.createElement("div");
  el.className = `hk-lens${g.wide ? " wide" : ""}${g.low ? " low" : ""}`;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", t("Rumvælger"));
  el.style.top = `${tb.top}px`;
  el.style.bottom = `${tb.bot}px`;
  el.innerHTML = `<button class="hk-ldim" data-hk-close aria-label="${esc(t("Luk rumvælgeren"))}"></button>
    <div class="hk-lcam${reduced() ? "" : " in"}" data-lcam style="width:${M.W}px;height:${M.H}px;--s0:${s0};--s1:${camT(lens.tx, lens.ty, lens.k)};transform:${camT(lens.tx, lens.ty, lens.k)}">${HB.stageHtml(ctx, M, lampsNow(ctx, m, M), { base })}
      <svg class="hk-lsvg" viewBox="0 0 ${M.W} ${M.H}" width="${M.W}" height="${M.H}" aria-hidden="true"><path class="hk-ldp" data-ldim d="${holePath(M, null)}" fill-rule="evenodd"/>${outl}</svg>
      <div class="hk-pop" data-pop hidden></div>${pins}</div>
    <div class="hk-bn" data-bn aria-live="polite">${lensBanner(ctx)}</div>
    <div class="hk-loupe" data-loupe hidden style="width:${2 * g.R}px;height:${2 * g.R}px"><div class="hk-lring"><div class="hk-lst" data-lst style="width:${M.W}px;height:${M.H}px"><img src="${esc(base.url)}" alt="" draggable="false" width="${M.W}" height="${M.H}"><div data-lcut></div></div><i></i></div></div>
    ${loose.length ? `<div class="hk-lmore">${loose.map((R) => `<button class="hk-pill" data-lpick="${esc(R.id)}">${esc(R.r.name)}</button>`).join("")}</div>` : ""}`;
  el.addEventListener("click", lensClick);
  el.addEventListener("pointerdown", () => L.demo.length && stopLensDemo(true));
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  (ctx.root.querySelector("#app") || ctx.root).appendChild(el);
  L.el = el;
  HB.paintStage(el);
  ctx._busy = true;
  ctx.root.querySelector("[data-hk]")?.classList.add("lensing");
  addEventListener("keydown", lensKey, true);
  if (!demo) {
    buzz(12);
    lensAt(x, y);
  }
}
function lensBanner(ctx) {
  const { t } = ctx;
  const x = L.hover && L.by.get(L.hover);
  if (x)
    return `<div class="hj-bn"><span class="hj-bn-n">${esc(x.r.name)}</span>${strip(x.L, "big")}<span class="hj-bn-s"><span>${esc(x.total ? (x.on ? t("{n} af {total} tændt", { n: x.on, total: x.total }) : t("Slukket")) : "")}</span>${statusBits(ctx, x, !!L.g?.wide)}</span></div>`;
  const steps = L.sticky ? [[SI.tap, t("Tryk et rum"), 1]] : [[SI.hold, t("Hold"), 0.55], [SI.slide, t("Glid"), 1], [SI.lift, t("Slip"), 0.55]];
  return `<div class="hj-hint">${steps.map(([d, txt, op]) => `<span style="opacity:${op}">${P(d, "", 2)}${esc(txt)}</span>`).join("")}</div>`;
}
/* The finger at a point of the screen: the room under it, the lens over it. */
function lensAt(cx, cy) {
  const g = L.g, M = L.M;
  const x = cx, y = cy - L.top;
  const nx = (x - g.tx) / g.k, ny = (y - g.ty) / g.k;
  const inside = ny > -30 / g.k && ny < M.H + 50 / g.k && nx > -30 / g.k && nx < M.W + 30 / g.k;
  setLensHover(inside ? HB.roomAtPx(M, nx, ny, 40 / g.k) : null);
  const lo = L.el.querySelector("[data-loupe]");
  if (!inside) return (lo.hidden = true);
  lo.hidden = false;
  const R = g.R;
  let lx, ly;
  if (g.wide || g.low) {
    // beside the finger on a big or low screen (the banner is above or left of the house)
    lx = x + 70 + 2 * R < g.Wv - 8 ? x + 70 : x - 70 - 2 * R;
    ly = Math.max(g.low ? 8 : 150, Math.min(g.Ho - 2 * R - 8, y - R));
  } else {
    ly = y - 2 * R - 52;
    if (ly < 70) ly = y + 52;
    lx = Math.max(8, Math.min(g.Wv - 2 * R - 8, x - R));
  }
  lo.style.transform = `translate(${lx.toFixed(1)}px,${ly.toFixed(1)}px)`;
  lo.querySelector("[data-lst]").style.transform = `translate(${(R - nx * g.sL).toFixed(1)}px,${(R - ny * g.sL).toFixed(1)}px) scale(${g.sL.toFixed(3)})`;
}
function cutHtml(M, R, sw) {
  const base = HB.baseOf(L.ctx, M).url;
  const img = R.cut
    ? `<img src="${esc(R.cut)}" alt="" draggable="false" width="${M.W}" height="${M.H}">`
    : `<img src="${esc(base)}" alt="" draggable="false" width="${M.W}" height="${M.H}" style="clip-path:polygon(${R.poly.map((p) => `${p[0]}px ${p[1]}px`).join(",")})">`;
  return `${img}<svg viewBox="0 0 ${M.W} ${M.H}" width="${M.W}" height="${M.H}"><polygon points="${ptsOf(R.poly)}" style="stroke-width:${sw}"/></svg>`;
}
function setLensHover(id) {
  if (!L.el || id === L.hover) return;
  L.hover = id;
  const M = L.M, R = id && M.byId.get(id);
  const pop = L.el.querySelector("[data-pop]"), cut = L.el.querySelector("[data-lcut]");
  if (R?.poly) {
    pop.hidden = false;
    pop.style.transformOrigin = `${R.bb.cx}px ${R.bb.cy}px`;
    pop.innerHTML = cutHtml(M, R, (8 * M.W) / 1206);
    pop.classList.remove("pop");
    void pop.offsetWidth;
    pop.classList.add("pop");
    cut.innerHTML = cutHtml(M, R, (4 * M.W) / 1206);
  } else {
    pop.hidden = true;
    pop.innerHTML = "";
    cut.innerHTML = "";
  }
  L.el.querySelector("[data-ldim]").setAttribute("d", holePath(M, R?.poly || null));
  L.el.classList.toggle("hov", !!id);
  for (const o of L.el.querySelectorAll(".hk-opin")) o.classList.toggle("on", o.dataset.opin === id);
  const bn = L.el.querySelector("[data-bn]");
  bn.innerHTML = lensBanner(L.ctx);
  if (id) buzz(6);
}
function lensMove(e, pr) {
  if (Math.hypot(e.clientX - pr.x, e.clientY - pr.y) > 18) L.moved = true;
  if (!L.pend) {
    L.pend = [e.clientX, e.clientY];
    requestAnimationFrame(() => {
      const p = L.pend;
      L.pend = null;
      if (L.el && p) lensAt(p[0], p[1]);
    });
  } else L.pend = [e.clientX, e.clientY];
}
function lensUp(e) {
  if (!L.el) return;
  lensAt(e.clientX, e.clientY);
  const id = L.hover;
  if (id) return lensPick(id);
  if (!L.moved) return setLensSticky();
  closeLens();
}
function setLensSticky() {
  L.sticky = true;
  L.el.classList.add("sticky");
  L.el.querySelector("[data-loupe]").hidden = true;
  setLensHover(null);
  L.el.querySelector("[data-bn]").innerHTML = lensBanner(L.ctx);
}
function lensClick(e) {
  if (L.demo.length) return stopLensDemo(true);
  if (Date.now() < L.skipUntil || Date.now() < H.skipUntil) return;
  const b = e.target.closest("[data-lpick]");
  if (b) return lensPick(b.dataset.lpick);
  // a tap in the house while it stays open (sticky): the room there
  const g = L.g;
  const id = HB.roomAtPx(L.M, (e.clientX - g.tx) / g.k, (e.clientY - L.top - g.ty) / g.k, 40 / g.k);
  if (id) return lensPick(id);
  if (e.target.closest("[data-hk-close]")) closeLens();
}
function lensKey(e) {
  if (e.key === "Escape" && L.el) {
    e.stopPropagation();
    closeLens();
  }
}
/* Release on a room: the lens' camera flies into it, then the room page opens out of it. */
function lensPick(id) {
  const ctx = L.ctx, M = L.M, R = M.byId.get(id);
  if (!R) return closeLens();
  if (reduced() || !R.bb) {
    closeLens();
    return openRoom(ctx, id, null);
  }
  const cam = roomCam(M, R, L.g.Wv, L.g.wide);
  const lc = L.el.querySelector("[data-lcam]");
  L.el.classList.add("flying");
  lc.classList.remove("in");
  lc.style.transform = camT(cam.tx, cam.ty, cam.k);
  L.el.querySelector("[data-ldim]").setAttribute("d", holePath(M, R.poly));
  L.el.querySelector("[data-loupe]").hidden = true;
  const top = L.top;
  setTimeout(() => {
    closeLens(true);
    const rect = { left: cam.tx + R.bb.x * cam.k, top: top + cam.ty + R.bb.y * cam.k, width: R.bb.w * cam.k, height: R.bb.h * cam.k };
    rect.right = rect.left + rect.width;
    rect.bottom = rect.top + rect.height;
    KAM.last = { id, at: Date.now() };
    openRoom(ctx, id, rect);
  }, 400);
}
function closeLens(soft = false) {
  const ctx = L.ctx;
  stopLensDemo(false);
  removeEventListener("keydown", lensKey, true);
  const el = L.el;
  if (soft && el?.animate && !reduced()) {
    el.style.pointerEvents = "none";
    const off = () => el.remove();
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: "ease-out", fill: "forwards" }).onfinish = off;
    setTimeout(off, 600);
  } else el?.remove();
  L.el = null;
  L.hover = null;
  L.sticky = false;
  ctx?.root?.querySelector("[data-hk]")?.classList.remove("lensing");
  if (ctx) {
    ctx._busy = false;
    if (ctx.host?._dirty) ctx.render();
  }
}
/* "Vis mig": the hold, played over the house. */
function stopLensDemo(close) {
  if (!L.demo.length) return;
  L.demo.forEach(clearTimeout);
  L.demo = [];
  L.el?.querySelector(".hj-finger")?.remove();
  if (close) closeLens();
}
function runLensDemo(ctx) {
  const tab = rumTabEl(ctx);
  const tr = (tab?.querySelector(".hj-tabic") || tab)?.getBoundingClientRect?.();
  const o = tr ? { x: tr.left + tr.width / 2, y: tr.top + tr.height / 2 } : { x: innerWidth / 2, y: innerHeight - 40 };
  openLens(ctx, { x: o.x, y: o.y, from: "tab", demo: true });
  if (!L.el) return;
  const g = L.g, M = L.M, at = (ms, fn) => L.demo.push(setTimeout(fn, ms));
  const f = document.createElement("span");
  f.className = "hj-finger";
  f.setAttribute("aria-hidden", "true");
  L.el.appendChild(f);
  const fs = g.wide ? 54 : 46;
  const put = (p, down) => (f.style.transform = `translate(${(p.x - fs / 2).toFixed(1)}px,${(p.y - L.top - fs / 2).toFixed(1)}px) scale(${down ? 0.8 : 1})`);
  // up to four rooms: the lit ones first, then the big ones
  const ids = M.rooms
    .filter((R) => R.poly && L.by.get(R.id))
    .sort((a, b) => (L.by.get(b.id).lit ? 1 : 0) - (L.by.get(a.id).lit ? 1 : 0) || b.area - a.area)
    .slice(0, 4)
    .map((R) => R.id);
  const pt = (id) => {
    const R = M.byId.get(id);
    return { x: g.tx + R.pin[0] * g.k, y: L.top + g.ty + R.pin[1] * g.k };
  };
  put(o, false);
  at(300, () => put(o, true));
  ids.forEach((id, i) =>
    at(900 + i * 1100, () => {
      const p = pt(id);
      put(p, true);
      lensAt(p.x, p.y);
    })
  );
  const end = 900 + ids.length * 1100 + 400;
  at(end, () => {
    if (ids.length) put(pt(ids[ids.length - 1]), false);
    L.el?.querySelector("[data-pop]")?.classList.add("pop2");
  });
  at(end + 1100, () => {
    L.demo = [];
    closeLens();
  });
}
function kameraHelpHtml(ctx) {
  const { t } = ctx;
  const steps = [
    [SI.tap, t("Tryk"), t("kameraet flyver ind i rummet")],
    ["M5 12h14 M9 8l-4 4 4 4 M15 8l4 4-4 4", t("Træk"), t("se resten af huset")],
    [SI.hold, t("Hold"), t("linsen viser rummet under fingeren")],
  ];
  return `<div class="hj-helpc"><h2>${esc(t("Huset"))}</h2>
    <div class="hj-hsteps">${steps.map(([d, a, b]) => `<div>${P(d, "", 1.9)}<b>${esc(a)}</b><small>${esc(b)}</small></div>`).join("")}</div>
    <div class="hj-hrow">${P(SI.room, "", 1.9)}<span>${esc(t("Hold Rum-knappen = linsen, hvor du er"))}</span></div>
    <button class="hj-hrow hj-hlink" data-act="hj-how" data-from="help">${P("M12 3l8 4.5v9L12 21l-8-4.5v-9z", "", 1.9)}<span>${esc(t("Sådan ved den, hvor du er"))}</span></button>
    <div class="hj-hbtns"><button class="btn" data-act="hk-demo">${esc(t("Vis mig"))}</button><button class="btn soft" data-close>${esc(t("Luk"))}</button></div></div>`;
}

const acts = {
  // Kamera: a name plate or a room without a place on the picture → the camera flies in
  "hk-open": (el, ev, ctx) => {
    if (Date.now() < KAM.noClick) return;
    const id = el.dataset.id;
    if (id) flyIn(ctx, id);
  },
  "hk-help": (el, ev, ctx) => ctx.sheet(kameraHelpHtml(ctx), { cls: "hj-sheet hj-helps" }),
  "hk-demo": (el, ev, ctx) => {
    el.closest(".sheet-bg")?.close?.();
    setTimeout(() => runLensDemo(ctx), 120);
  },
  // the small map: look at that part of the house
  "hk-mini": (el, ev, ctx) => {
    const g = KAM.g, M = HB.model(ctx), r = el.getBoundingClientRect();
    if (!g || !M) return;
    const px = ((ev.clientX - r.left) / r.width) * M.W, py = ((ev.clientY - r.top) / r.height) * M.H;
    applyPan(g.Wv / 2 - px * g.k, g.Hv / 2 - py * g.k, !reduced());
  },
  "hj-open": (el, ev, ctx) => {
    const id = el.dataset.id;
    if (!id) return;
    openRoom(ctx, id, (el.closest(".hj-row, .hj-tile") || el).getBoundingClientRect());
  },
  "hj-light": (el, ev, ctx) => toggleLight(ctx, el.dataset.id),
  "hj-how": (el, ev, ctx) => {
    if (el.dataset.from === "help") el.closest(".sheet-bg")?.close?.();
    openHow(ctx);
  },
  "hj-help": (el, ev, ctx) => ctx.sheet(helpHtml(ctx), { cls: "hj-sheet hj-helps" }),
  "hj-map": (el, ev, ctx) => {
    setMap(MAPV ? "" : "2d");
    ctx.render(true);
  },
  "hj-mapv": (el, ev, ctx) => {
    setMap(el.dataset.id === "3d" ? "3d" : "2d");
    ctx.render(true);
  },
  "hj-demo": (el, ev, ctx) => {
    el.closest(".sheet-bg")?.close?.();
    setTimeout(() => runDemo(ctx), 120);
  },
};
const inputs = {
  "hj-screen": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    LS.set(K_SCREEN, el.value || null);
    S.refresh = true;
    if (howSheet?.el?.isConnected) howSheet.el.innerHTML = howHtml(ctx);
    ctx.render();
  },
};

const css = `
/* ---------- Rum: the Hurtighjul list (hj-) ---------- */
:host { --hj-row: var(--surface); --hj-tile: color-mix(in srgb, var(--surface) 55%, var(--r5-page)); --hj-ring: rgba(27,23,48,.07); --hj-segbase: #EEEAF6; --hj-off: rgba(27,23,48,.16); --hj-na: rgba(27,23,48,.38); --hj-icbg: rgba(27,23,48,.055); --hj-icmix: #2A1E10; --hj-ink2: var(--muted); --hj-glow: .38; --hj-btn: rgba(27,23,48,.06); --hj-btnring: rgba(27,23,48,.12); --hj-tint: .22; }
:host([data-theme="dark"]) { --hj-row: color-mix(in srgb, var(--surface-2) 82%, #3B2F86); --hj-tile: color-mix(in srgb, var(--surface) 86%, #3B2F86); --hj-ring: rgba(255,255,255,.06); --hj-segbase: #221D3D; --hj-off: rgba(255,255,255,.2); --hj-na: rgba(255,255,255,.42); --hj-icbg: rgba(255,255,255,.06); --hj-icmix: #FFFFFF; --hj-ink2: #A9A3C7; --hj-glow: .55; --hj-btn: rgba(255,255,255,.07); --hj-btnring: rgba(255,255,255,.16); --hj-tint: .26; }
.hv-app.bleed > main:has(> .view > .hj) { margin: 0; width: 100%; box-sizing: border-box; }
.hj { container-type: inline-size; position: relative; min-height: 100%; background: var(--r5-page); color: var(--ink); padding-bottom: 28px; -webkit-tap-highlight-color: transparent; }
.hj button { font: inherit; color: inherit; -webkit-tap-highlight-color: transparent; }
.hj-i { display: block; width: 100%; height: 100%; }
/* the integrated top, under the page's logo, menu and profile (white ink) */
.hj-top { position: relative; padding: calc(var(--hv-top, 82px) - 10px) 16px 16px; border-radius: 0 0 28px 28px; color: #fff; background: radial-gradient(120% 90% at 85% 0%, #2E2558 0%, #16122B 70%);
  --ink: #F4F2FF; --hj-row: rgba(255,255,255,.07); --hj-segbase: #221D3D; --hj-off: rgba(255,255,255,.2); --hj-na: rgba(255,255,255,.42); --hj-icbg: rgba(255,255,255,.08); --hj-icmix: #FFFFFF; --hj-ink2: #B8B1D9; --hj-glow: .55; --hj-btn: rgba(255,255,255,.08); --hj-btnring: rgba(255,255,255,.18); --hj-ring: rgba(255,255,255,.08); --hj-tint: .3; }
:host([data-theme="dark"]) .hj-top { background: radial-gradient(120% 90% at 85% 0%, #221C44 0%, rgba(15,14,25,0) 70%); }
.hj-head { display: flex; align-items: center; gap: 10px; min-height: 48px; }
.hj-ht { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.hj-ht h1 { margin: 0; font-family: var(--font-display); font-size: 28px; line-height: 1; font-weight: 800; color: #fff; }
.hj-sum { font-size: 12px; font-weight: 600; color: #B8B1D9; white-space: nowrap; }
.hj-home { display: flex; } .hj-home .hj-av { width: 28px; height: 28px; font-size: 12px; box-shadow: 0 0 0 2px #1C1733; } .hj-home .hj-av + .hj-av { margin-left: -7px; }
.hj-help, .hj-mapb { width: 44px; height: 44px; flex: none; border: 0; border-radius: 50%; display: grid; place-items: center; background: rgba(255,255,255,.1); color: #fff !important; box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); cursor: pointer; }
.hj-help .hj-i, .hj-mapb .hj-i { width: 20px; height: 20px; }
.hj-here { margin-top: 12px; display: flex; flex-direction: column; gap: 4px; }
.hj-why { align-self: flex-start; min-height: 32px; margin: -6px 0 -6px -6px; padding: 6px; border: 0; background: none; display: inline-flex; align-items: center; gap: 7px; font-size: 11.5px; font-weight: 700; color: #CFCBE6 !important; cursor: pointer; letter-spacing: .02em; }
.hj-why b { font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #fff; }
.hj-why .hj-q { width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; background: rgba(255,255,255,.14); font-size: 11px; font-weight: 800; color: #fff; }
.hj-why.guess span:not(.hj-q):not(.hj-dot) { border-bottom: 1.5px dashed var(--src); }
.hj-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--src, #B8B1D9); }
.hj-dot.hj-live { animation: hjpulse 2.6s ease-in-out 4; }
.hj-here .hj-row { box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--src) 70%, transparent); }
/* sections */
.hj-cols { display: flex; flex-direction: column; gap: 22px; padding: 16px 16px 0; }
.hj-sec { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.hj-sec.empty { display: none; }
.hj-sec h2 { margin: 0; height: 22px; display: flex; align-items: center; gap: 8px; font: 800 12px var(--font-body); letter-spacing: .08em; text-transform: uppercase; color: color-mix(in srgb, var(--ink) 82%, transparent); }
.hj-cnt { color: var(--hj-ink2); font-weight: 700; }
.hj-sdot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.hj-sec-nu .hj-sdot { background: #4ADE9A; animation: hjpulse 2.6s ease-in-out 4; }
.hj-sec-st .hj-sdot { background: #8E88B0; }
.hj-sec-av .hj-sdot { box-shadow: inset 0 0 0 1.5px #8E88B0; }
.hj-rows { display: flex; flex-direction: column; gap: 8px; }
.hj-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
/* a row */
.hj-row, .hj-tile { position: relative; display: flex; align-items: center; gap: 8px; border-radius: 18px; background: var(--hj-row); box-shadow: inset 0 0 0 1px var(--hj-ring); transition: background .5s ease; }
:host(:not([data-theme="dark"])) .hj-cols .hj-row, :host(:not([data-theme="dark"])) .hj-cols .hj-tile { box-shadow: inset 0 0 0 1px var(--hj-ring), var(--r5-card-shadow); }
.hj-row { min-height: 64px; padding-right: 10px; }
.hj-row.lit, .hj-tile.lit { background: radial-gradient(170px 100px at 0% 0%, rgba(var(--c), var(--hj-tint)), rgba(var(--c), 0) 72%), var(--hj-row); }
.hj-tile { height: 56px; padding-right: 6px; gap: 4px; background: var(--hj-tile); border-radius: 16px; }
.hj-main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 10px 0 10px 12px; min-height: 64px; box-sizing: border-box; border: 0; background: none; text-align: left; border-radius: 18px; cursor: pointer; transition: transform .15s ease; }
.hj-main:active { transform: scale(.98); }
.hj-main:focus-visible, .hj-bulb:focus-visible, .hj-why:focus-visible, .hj-help:focus-visible { outline: 2.5px solid var(--violet); outline-offset: 2px; }
.hj-ic { width: 40px; height: 40px; flex: none; border-radius: 14px; display: grid; place-items: center; background: var(--hj-icbg); color: color-mix(in srgb, var(--ink) 78%, transparent); transition: background .5s ease, color .5s ease; }
.lit > .hj-main .hj-ic, .hj-card.lit .hj-ic { background: rgba(var(--c), .2); color: color-mix(in srgb, rgb(var(--c)) 55%, var(--hj-icmix)); }
.hj-ic > .hj-i { width: 55%; height: 55%; }
.hj-ic > ha-icon { --mdc-icon-size: 22px; display: grid; place-items: center; width: auto; height: auto; }
.hj-txt { display: flex; flex-direction: column; gap: 7px; min-width: 0; flex: 1; }
.hj-l1 { display: flex; align-items: center; gap: 8px; min-width: 0; }
.hj-nm { font-size: 15px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.hj-sp { flex: 1; }
.hj-st { display: inline-flex; align-items: center; gap: 3px; flex: none; font-size: 11.5px; font-weight: 700; white-space: nowrap; color: var(--hj-ink2); }
.hj-st .hj-i { width: 15px; height: 15px; }
.hj-st.mot { color: #1E9E62; } :host([data-theme="dark"]) .hj-st.mot, .hj-top .hj-st.mot { color: #4ADE9A; }
.hj-st.mus { color: #6E4AFF; } :host([data-theme="dark"]) .hj-st.mus, .hj-top .hj-st.mus { color: #C9BCFF; }
.hj-st.door { color: #C45F12; } :host([data-theme="dark"]) .hj-st.door, .hj-top .hj-st.door { color: #FFA25C; }
.hj-l2 { display: flex; align-items: flex-end; gap: 8px; height: 18px; min-width: 0; }
.hj-n { font-size: 11.5px; font-weight: 700; line-height: 1; color: var(--hj-ink2); }
/* the light strip */
.hj-strip { display: flex; align-items: flex-end; gap: 3px; height: 18px; width: auto; max-width: min(150px, 100%); min-width: 0; flex: 0 1 auto; }
.hj-seg { display: block; width: 14px; flex: 0 1 auto; min-width: 3px; box-sizing: border-box; border-radius: 4px; height: 4px; background: var(--hj-off); transition: height .6s cubic-bezier(.4,0,.2,1), background-color .6s ease, box-shadow .6s ease; }
.hj-seg.on { height: calc(5px + (100% - 5px) * var(--h) / 100); background: color-mix(in srgb, rgb(var(--c)) var(--f), var(--hj-segbase)); }
.hj-seg.glow { box-shadow: 0 0 10px rgba(var(--c), var(--hj-glow)); }
.hj-seg.na { height: 5px; background: transparent; border: 1px dashed var(--hj-na); }
.hj-strip.sm { height: 10px; max-width: min(110px, 100%); }
.hj-strip.sm .hj-seg { width: 10px; }
.hj-strip.big { height: 32px; max-width: 280px; gap: 4px; }
.hj-strip.big .hj-seg { width: 22px; border-radius: 5px; }
/* one tap for the light */
.hj-bulb { width: 44px; height: 44px; flex: none; border: 0; padding: 0; border-radius: 50%; display: grid; place-items: center; cursor: pointer; background: var(--hj-btn); color: var(--ink); box-shadow: inset 0 0 0 1px var(--hj-btnring); transition: background .45s ease, box-shadow .45s ease, color .45s ease, transform .15s ease; }
.hj-bulb .hj-i { width: 45%; height: 45%; }
.hj-bulb.lit { background: radial-gradient(circle at 35% 30%, #FFF6E0, rgb(var(--c, 255,196,107)) 78%); color: #1B1730 !important; box-shadow: 0 0 0 1px rgba(255,255,255,.22), 0 6px 18px -4px rgba(var(--c, 255,196,107), .75); }
.hj-bulb:active { transform: scale(.92); }
/* Slukket: compact tiles */
.hj-tile .hj-main { flex-direction: column; align-items: flex-start; justify-content: center; gap: 7px; height: 100%; min-height: 0; padding: 0 0 0 14px; border-radius: 16px; }
.hj-tile .hj-nm { font-size: 13.5px; font-weight: 600; max-width: 100%; }
/* Tablet and PC (VaelgerHjulTablet): three columns, 56 px targets */
@container (min-width: 820px) {
  .hj-top { padding: calc(var(--hv-top, 82px) - 12px) 32px 20px; }
  .hj-ht h1 { font-size: 34px; }
  .hj-here { max-width: 760px; }
  .hj-help, .hj-mapb { width: 56px; height: 56px; }
  .hj-cols { display: grid; grid-template-columns: 1.3fr 1fr 1fr; gap: 24px; padding: 18px 32px 0; align-items: start; }
  .hj-sec.empty { display: flex; }
  .hj-row { min-height: 74px; border-radius: 20px; }
  .hj-main { min-height: 74px; }
  .hj-ic { width: 48px; height: 48px; border-radius: 16px; }
  .hj-ic > ha-icon { --mdc-icon-size: 26px; }
  .hj-nm { font-size: 17px; }
  .hj-l2, .hj-strip { height: 22px; } .hj-strip { max-width: min(210px, 100%); }
  .hj-bulb { width: 56px; height: 56px; }
  .hj-tiles { display: flex; flex-direction: column; gap: 8px; }
  .hj-tile { height: 60px; padding-right: 8px; } .hj-tile .hj-nm { font-size: 15px; } .hj-strip.sm { height: 12px; }
  .hj-st { font-size: 12.5px; }
}
/* the "Her nu" card on Hjem */
.hj-card { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 84px; padding: 12px 14px 12px 12px; border: 0; text-align: left; font: inherit; color: #fff; cursor: pointer; background: radial-gradient(160px 110px at 0% 0%, rgba(var(--c, 110,74,255), .3), rgba(var(--c, 110,74,255), 0) 72%), radial-gradient(130% 120% at 20% 40%, #2E2558 0%, #16122B 72%);
  --ink: #F4F2FF; --hj-segbase: #221D3D; --hj-off: rgba(255,255,255,.2); --hj-na: rgba(255,255,255,.42); --hj-icbg: rgba(255,255,255,.08); --hj-icmix: #FFFFFF; --hj-ink2: #B8B1D9; --hj-glow: .55; }
.hj-card .hj-ic { width: 52px; height: 52px; border-radius: 18px; }
.hj-card-t { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.hj-card-e { display: flex; align-items: center; gap: 7px; font-size: 11.5px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #CFCBE6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hj-card-t b { font-family: var(--font-display); font-size: 24px; line-height: 28px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hj-card .hj-strip { max-width: 120px; }
.hj-card .hj-st.mot { color: #4ADE9A; } .hj-card .hj-st.mus { color: #C9BCFF; } .hj-card .hj-st.door { color: #FFA25C; }
.hj-card-go { width: 40px; height: 40px; border-radius: 20px; background: #fff; color: #1B1730; display: grid; place-items: center; flex: none; }
.hj-card-go .ic { width: 18px; height: 18px; stroke-width: 2.6; }
/* the Rum tab: three dots (the wheel), a ring that fills while it is held */
.tab[data-hold] { touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.hj-tabic { position: relative; display: inline-grid; place-items: center; }
.hj-dots { position: absolute; left: -9px; top: -7px; width: 12px; height: 12px; fill: var(--violet); pointer-events: none; }
.hj-ring { position: absolute; left: 50%; top: 50%; width: 44px; height: 44px; margin: -22px 0 0 -22px; opacity: 0; pointer-events: none; overflow: visible; transform: rotate(-90deg); }
.hj-ring circle { fill: none; stroke: var(--violet); stroke-width: 2.5; stroke-linecap: round; stroke-dasharray: 139; stroke-dashoffset: 139; }
.tab.hj-pressing .hj-ring { opacity: 1; }
.tab.hj-pressing .hj-ring circle { animation: hjhold .32s linear both; }
/* ---------- the wheel ---------- */
.hj-wh { position: fixed; inset: 0; z-index: 60; -webkit-user-select: none; user-select: none; touch-action: none; font-family: var(--font-body); color: #fff;
  --hj-segbase: #221D3D; --hj-off: rgba(255,255,255,.2); --hj-na: rgba(255,255,255,.42); --hj-glow: .55; --hj-ink2: #CFCBE6; --hj-icmix: #FFFFFF; }
.hj-dim { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; padding: 0; margin: 0; background: rgba(11,9,24,.84); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); cursor: default; animation: hjfade .26s ease-out both; }
.hj-arcs { position: absolute; left: 0; top: 0; pointer-events: none; animation: hjfade .26s ease-out both; }
.hj-arcs path { fill: none; stroke: rgba(255,255,255,.055); stroke-linecap: round; }
.hj-arcs .hj-wl { stroke: #B9A8FF; stroke-width: 2.5; stroke-dasharray: 2 7; opacity: .9; }
.hj-o { position: absolute; width: 60px; height: 60px; margin: -30px 0 0 -30px; border-radius: 50%; display: grid; place-items: center; pointer-events: none; color: #C9BCFF; background: rgba(255,255,255,.08); box-shadow: inset 0 0 0 1.5px rgba(201,188,255,.5), 0 0 0 8px rgba(201,188,255,.06); }
.hj-o .hj-i { width: 40%; height: 40%; }
.hj-b { position: absolute; z-index: 2; animation: hjfan .44s cubic-bezier(.2,.8,.25,1) both; }
.hj-b.on { z-index: 3; }
.hj-b button { width: 100%; height: 100%; border: 0; padding: 0; border-radius: 50%; display: grid; place-items: center; cursor: pointer; color: #DAD6EE; background: #2A2547; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.2); transition: transform .2s ease-out, background-color .2s ease, box-shadow .2s ease, color .2s ease; }
.hj-b.lit button { color: color-mix(in srgb, rgb(var(--c)) 55%, #fff); background: rgba(var(--c), .24); box-shadow: 0 0 16px rgba(var(--c), .42), inset 0 0 0 2px rgba(var(--c), .9); }
.hj-b.on button { transform: scale(1.24); color: #1B1730; background: #F4F2FF; box-shadow: 0 0 24px rgba(255,255,255,.35); }
.hj-b.lit.on button { background: rgb(var(--c)); box-shadow: 0 0 30px rgba(var(--c), .8), inset 0 0 0 2px rgba(var(--c), .9); }
.hj-b.pop button { animation: hjpop .5s ease-out; }
.hj-b button > .hj-i { width: 46%; height: 46%; }
.hj-b button > ha-icon { --mdc-icon-size: 46%; display: grid; place-items: center; }
.hj-wh:not(.wide) .hj-b button > ha-icon { --mdc-icon-size: 24px; } .hj-wh.wide .hj-b button > ha-icon { --mdc-icon-size: 28px; }
.hj-b button:focus-visible { outline: 2.5px solid #fff; outline-offset: 3px; }
.hj-bl { position: absolute; left: 50%; top: calc(100% + 4px); transform: translateX(-50%); white-space: nowrap; font-size: 11.5px; font-weight: 700; color: #fff; text-shadow: 0 1px 8px rgba(0,0,0,.95); pointer-events: none; transition: opacity .15s; }
.hj-wh.wide .hj-bl { font-size: 13px; }
.hj-bl.l { left: 0; transform: none; } .hj-bl.r { left: auto; right: 0; transform: none; }
.hj-b.on .hj-bl { opacity: 0; }
.hj-banner { position: absolute; left: 16px; right: 16px; text-align: center; pointer-events: none; }
.hj-wh.low .hj-banner { top: calc(56px + env(safe-area-inset-top, 0px)); }
.hj-wh.low:not(.wide) .hj-banner:not(.hov) { top: calc(120px + env(safe-area-inset-top, 0px)); }
.hj-wh.high .hj-banner { bottom: 64px; }
.hj-wh.wide .hj-banner { left: 50%; right: auto; width: 640px; margin-left: -320px; }
.hj-wh.wide.low .hj-banner { top: 70px; }
.hj-bn { display: flex; flex-direction: column; align-items: center; gap: 10px; }
.hj-bn-n { font-family: var(--font-display); font-size: 38px; line-height: 1; font-weight: 800; color: #fff; }
.hj-wh.wide .hj-bn-n { font-size: 48px; }
.hj-wh.wide .hj-strip.big { height: 40px; max-width: 360px; }
.hj-bn-s { display: flex; align-items: center; gap: 12px; min-height: 18px; font-size: 13px; font-weight: 700; color: #CFCBE6; }
.hj-bn-s .hj-st { font-size: 14px; } .hj-bn-s .hj-st.mot { color: #4ADE9A; } .hj-bn-s .hj-st.mus { color: #C9BCFF; } .hj-bn-s .hj-st.door { color: #FFA25C; } .hj-bn-s .hj-st.dim { color: #A9A3C7; }
.hj-hint { display: flex; align-items: center; justify-content: center; gap: 12px; color: #CFCBE6; font-size: 13px; font-weight: 700; }
.hj-hint span { display: inline-flex; align-items: center; gap: 6px; transition: opacity .25s; } .hj-hint .hj-i { width: 18px; height: 18px; }
.hj-finger { position: absolute; left: 0; top: 0; z-index: 9; width: 46px; height: 46px; border-radius: 50%; pointer-events: none; background: radial-gradient(circle at 40% 35%, rgba(255,255,255,.55), rgba(255,255,255,.18)); box-shadow: 0 0 0 2.5px #fff, 0 0 0 5px rgba(27,23,48,.55), 0 10px 26px rgba(0,0,0,.45); transition: transform .55s cubic-bezier(.45,0,.25,1); }
.hj-wh.wide .hj-finger { width: 54px; height: 54px; }
/* light mode: a light veil, white bubbles */
:host(:not([data-theme="dark"])) .hj-wh { color: var(--ink); --hj-segbase: #EEEAF6; --hj-off: rgba(27,23,48,.18); --hj-na: rgba(27,23,48,.4); --hj-glow: .35; --hj-icmix: #2A1E10; }
:host(:not([data-theme="dark"])) .hj-dim { background: rgba(243,242,247,.86); }
:host(:not([data-theme="dark"])) .hj-arcs path { stroke: rgba(27,23,48,.05); }
:host(:not([data-theme="dark"])) .hj-arcs .hj-wl { stroke: #6E4AFF; }
:host(:not([data-theme="dark"])) .hj-o { color: #6E4AFF; background: #fff; box-shadow: inset 0 0 0 1.5px rgba(110,74,255,.45), 0 0 0 8px rgba(110,74,255,.07); }
:host(:not([data-theme="dark"])) .hj-b button { color: #3B3556; background: #fff; box-shadow: 0 6px 16px -8px rgba(27,23,48,.45), inset 0 0 0 1px rgba(27,23,48,.08); }
:host(:not([data-theme="dark"])) .hj-b.lit button { color: color-mix(in srgb, rgb(var(--c)) 55%, #2A1E10); background: color-mix(in srgb, rgb(var(--c)) 26%, #fff); box-shadow: 0 0 16px rgba(var(--c), .45), inset 0 0 0 2px rgba(var(--c), .9); }
:host(:not([data-theme="dark"])) .hj-b.on button { color: #fff; background: #1B1730; box-shadow: 0 10px 24px -8px rgba(27,23,48,.6); }
:host(:not([data-theme="dark"])) .hj-b.lit.on button { color: #1B1730; background: rgb(var(--c)); }
:host(:not([data-theme="dark"])) .hj-bl { color: var(--ink); text-shadow: 0 0 6px #fff, 0 0 2px #fff; }
:host(:not([data-theme="dark"])) .hj-bn-n { color: var(--ink); }
:host(:not([data-theme="dark"])) .hj-bn-s, :host(:not([data-theme="dark"])) .hj-hint { color: var(--muted); }
:host(:not([data-theme="dark"])) .hj-bn-s .hj-st.mot { color: #1E9E62; } :host(:not([data-theme="dark"])) .hj-bn-s .hj-st.mus { color: #6E4AFF; } :host(:not([data-theme="dark"])) .hj-bn-s .hj-st.door { color: #C45F12; }
/* the sheets */
.hj-hsteps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 14px; }
.hj-hsteps > div { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 14px 6px; border-radius: 18px; background: var(--surface-2); text-align: center; }
.hj-hsteps .hj-i { width: 30px; height: 30px; color: var(--violet); }
.hj-hsteps b { font-size: 14px; } .hj-hsteps small { font-size: 12px; color: var(--muted); line-height: 1.35; }
.hj-hrow { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 44px; margin-top: 8px; padding: 10px 14px; box-sizing: border-box; border: 0; border-radius: 16px; background: var(--surface-2); font-size: 13px; font-weight: 600; text-align: left; color: var(--ink); }
.hj-hrow .hj-i { width: 20px; height: 20px; flex: none; color: var(--violet); }
.hj-hlink { cursor: pointer; } .hj-hlink span { text-decoration: underline; text-underline-offset: 3px; }
.hj-hbtns { display: flex; gap: 10px; margin-top: 14px; } .hj-hbtns .btn { flex: 1; min-height: 52px; } .hj-hbtns .btn:not(.soft) { background: #6D4AE0; color: #fff; }
.hj-how-l { list-style: none; margin: 14px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.hj-how-l li { display: flex; gap: 10px; padding: 12px; border-radius: 16px; background: var(--surface-2); }
.hj-how-l li.on { box-shadow: inset 0 0 0 1.5px var(--src); }
.hj-src-n { width: 20px; height: 20px; flex: none; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 800; background: var(--line); color: var(--ink); margin-top: 1px; }
.hj-how-l li.on .hj-src-n { background: var(--src); color: #1B1730; }
.hj-how-l b { display: block; font-size: 14px; line-height: 19px; } .hj-how-l small { display: block; font-size: 12.5px; line-height: 17px; color: var(--muted); margin-top: 2px; }
.hj-how-sel { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; font-size: 12.5px; font-weight: 700; }
.hj-how-sel select { height: 44px; border-radius: 12px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: inherit; padding: 0 10px; }
.hj-up { margin-top: 14px; border-radius: 20px; border: 1.5px dashed var(--line); padding: 14px; display: flex; flex-direction: column; gap: 6px; }
.hj-up-h { display: flex; align-items: center; gap: 8px; } .hj-up-k { font-size: 11.5px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; color: var(--muted); }
.hj-up-chip { height: 22px; padding: 0 9px; border-radius: 11px; background: var(--surface-2); color: var(--muted); font-size: 11.5px; font-weight: 800; display: flex; align-items: center; }
.hj-up h3 { margin: 0; font-family: var(--font-display); font-size: 19px; line-height: 24px; }
.hj-steps { list-style: none; margin: 4px 0 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.hj-steps li { background: var(--surface-2); border-radius: 14px; padding: 10px 9px; display: flex; flex-direction: column; gap: 6px; }
.hj-steps span { width: 18px; height: 18px; border-radius: 9px; background: var(--line); font-size: 11px; font-weight: 800; display: grid; place-items: center; }
.hj-steps .ic { width: 18px; height: 18px; color: var(--violet); } .hj-steps b { font-size: 12.5px; line-height: 16px; }
.hj-helpc h2, .hj-how h2 { margin: 0; font-family: var(--font-display); font-size: 24px; font-weight: 800; }
/* ---------- Rum: Kamera, the picker on the house picture (hk-) ---------- */
.hv-app.bleed > main:has(> .view > .hk) { padding-bottom: 0 !important; }
.hk { --hk-bg: #0D0C1C; --ink: #F5F3FF; --muted: #A9A3C7; position: relative; overflow: hidden; background: var(--hk-bg); color: var(--ink); -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
  --hj-segbase: #221D3D; --hj-off: rgba(255,255,255,.22); --hj-na: rgba(255,255,255,.45); --hj-glow: .55; }
.hk button { font-family: inherit; -webkit-tap-highlight-color: transparent; }
.hk-map { position: absolute; inset: 0; overflow: hidden; touch-action: none; cursor: grab; }
.hk-cam { position: absolute; left: 0; top: 0; transform-origin: 0 0; transition: transform .65s cubic-bezier(.45,.05,.2,1); }
.hk-pins { position: absolute; left: 0; top: 0; width: 0; height: 0; transition: transform .65s cubic-bezier(.45,.05,.2,1), opacity .3s ease; }
.hk.drag .hk-cam, .hk.drag .hk-pins, .hk.drag .hk-mf { transition: none; } .hk.drag .hk-cam, .hk.drag .hk-pins { will-change: transform; }
.hk.glide .hk-cam { transition: transform .6s cubic-bezier(.2,.8,.25,1); } .hk.glide .hk-pins { transition: transform .6s cubic-bezier(.2,.8,.25,1), opacity .3s ease; }
.hk.flying .hk-pins, .hk.back .hk-pins { opacity: 0; pointer-events: none; }
.hk.lensing .hk-cam, .hk.lensing .hk-pins { visibility: hidden; }
.hk-svg { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; }
.hk-dimp { fill: #0A0B22; fill-opacity: 0; transition: fill-opacity .45s ease; }
.hk.flying .hk-dimp, .hk.back .hk-dimp { fill-opacity: .7; }
.hk-ol { fill: none; stroke-linejoin: round; }
.hk-ol.mot { stroke: #4ADE9A; opacity: .5; } .hk-ol.mot.now { opacity: .9; animation: hkbreathe 3.2s ease-in-out 3; } .hk-ol.here { opacity: .95; }
/* the name plates */
.hk-chip { position: absolute; display: flex; align-items: center; transform: translate(-50%, -50%); }
.hk-cm, .hk-cb { min-height: 44px; border: 0; padding: 0; margin: 0; background: none; display: flex; align-items: center; cursor: pointer; color: #fff; }
.hk-face { height: 30px; box-sizing: border-box; padding: 0 10px; border-radius: 15px; display: flex; align-items: center; gap: 6px; background: rgba(16,14,34,.86); box-shadow: inset 0 0 0 1px rgba(255,255,255,.16); transition: transform .18s ease, box-shadow .4s ease; }
.hk-chip.hasb .hk-face { padding-right: 6px; border-radius: 15px 0 0 15px; }
.hk-chip.lit .hk-face { box-shadow: inset 0 0 0 1px rgba(var(--c), .6); }
.hk-chip.here .hk-face { box-shadow: inset 0 0 0 2px var(--src), 0 0 0 4px color-mix(in srgb, var(--src) 22%, transparent); }
.hk-face b { font-size: 12px; font-weight: 800; white-space: nowrap; color: #fff; }
.hk-cm:active .hk-face, .hk-cb:active > span { transform: scale(.95); }
.hk-cb { min-width: 36px; }
.hk-cb > span { width: 32px; height: 30px; box-sizing: border-box; border-radius: 0 15px 15px 0; display: grid; place-items: center; background: rgba(16,14,34,.86); color: #DAD6EE; box-shadow: inset 0 0 0 1px rgba(255,255,255,.16); transition: background .4s ease, transform .18s ease; }
.hk-cb.lit > span { background: radial-gradient(circle at 35% 30%, #FFF6E0, rgb(var(--c, 255,196,107)) 85%); color: #1B1730; box-shadow: none; }
.hk-cb .hj-i { width: 15px; height: 15px; }
.hk-cm:focus-visible .hk-face, .hk-cb:focus-visible > span, .hk-pill:focus-visible, .hk-mini:focus-visible { outline: 2.5px solid #fff; outline-offset: 2px; }
.hk-s { display: inline-flex; } .hk-s .hj-i { width: 13px; height: 13px; } .hk-s.mot { color: #4ADE9A; } .hk-s.mus { color: #C9BCFF; } .hk-s.door { color: #FFA25C; }
.hj-strip.xs { height: 11px; gap: 2px; max-width: 60px; } .hj-strip.xs .hj-seg { width: 4px; min-width: 3px; border-radius: 2px; }
.hk.wide .hk-face { height: 36px; padding: 0 13px; border-radius: 18px; gap: 7px; } .hk.wide .hk-chip.hasb .hk-face { padding-right: 7px; border-radius: 18px 0 0 18px; }
.hk.wide .hk-face b { font-size: 13.5px; } .hk.wide .hk-cm, .hk.wide .hk-cb { min-height: 56px; }
.hk.wide .hk-cb > span { width: 38px; height: 36px; border-radius: 0 18px 18px 0; } .hk.wide .hj-strip.xs { height: 13px; } .hk.wide .hj-strip.xs .hj-seg { width: 5px; }
/* the top: title, people, "?" and "Her nu" over the picture */
.hk-top { position: absolute; left: 0; right: 0; top: 0; z-index: 3; padding: calc(var(--hv-top, 82px) - 10px) 16px 14px; pointer-events: none; background: linear-gradient(180deg, var(--hk-bg) calc(100% - 16px), rgba(13,12,28,0)); }
.hk-top > * { pointer-events: auto; }
.hk .hj-ht h1 { color: var(--ink); } .hk .hj-sum { color: var(--muted); }
.hk .hj-help { color: var(--ink) !important; background: color-mix(in srgb, var(--ink) 9%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 12%, transparent); }
.hk .hj-home .hj-av { box-shadow: 0 0 0 2px var(--hk-bg); }
.hk-why { margin-top: 2px !important; color: var(--muted) !important; } .hk-why b { color: var(--ink) !important; } .hk-why .hj-q { background: color-mix(in srgb, var(--ink) 12%, transparent) !important; color: var(--ink) !important; }
.hk-sub { display: flex; align-items: center; gap: 8px; min-width: 0; } .hk-sub .hj-sum { flex: none; } .hk .hj-ht { min-width: 0; flex: 1 1 0; }
.hk .hk-why { font-size: 12.5px; letter-spacing: 0; } .hk-ww { margin-left: -3px; } .hk-ww::before { content: "· "; }
/* (a phone: the room alone beside the count, the whole line behind its "?", with a full finger of target) */
.hk:not(.wide) .hk-why { min-height: 44px; margin: -14px 0 !important; padding: 0 6px 0 0; gap: 6px; min-width: 0; font-size: 12px; }
.hk:not(.wide) .hk-why b, .hk:not(.wide) .hk-ww { display: none; } .hk:not(.wide) .hk-wr { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink); font-weight: 700; }
.hk.wide .hk-top { padding: calc(var(--hv-top, 82px) - 12px) 32px 24px; } .hk.wide .hj-ht h1 { font-size: 34px; } .hk.wide .hj-help { width: 56px; height: 56px; }
/* the small map and the rooms without a place on the picture */
.hj-mapb.on { background: color-mix(in srgb, var(--violet) 26%, var(--surface-2)); color: var(--ink); }
.hj-map { margin: 0 0 16px; padding: 12px; border-radius: 22px; background: var(--surface); }
.hj-mh { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: 0 4px 10px; color: var(--muted); font-size: 13.5px; font-weight: 700; }
.hj-mseg { display: flex; padding: 4px; border-radius: 12px; background: var(--surface-2); }
.hj-mseg button { min-height: 36px; min-width: 48px; border: 0; border-radius: 9px; background: transparent; color: var(--muted); font: inherit; font-weight: 800; cursor: pointer; }
.hj-mseg button[aria-pressed="true"] { background: var(--bg); color: var(--ink); }
.hj-map .hp-plan, .hj-map .sec-scroll { margin: 0 !important; padding: 0 !important; overflow: hidden !important; scroll-snap-type: none !important; }
.hj-map .sx-stage { width: 100% !important; } .hj-map .sec-plan { width: 100%; min-width: 0 !important; height: auto; display: block; max-height: 70vh; border-radius: 16px; }
.hj-map.v3 .m3h { min-height: 300px; }
.hk-mini { position: absolute; left: 12px; bottom: 14px; z-index: 4; padding: 0; border: 0; border-radius: 10px; overflow: hidden; background: #0E0D1C; box-shadow: 0 0 0 1px rgba(255,255,255,.3), 0 8px 20px -8px rgba(0,0,0,.65); cursor: pointer; }
.hk-mini img { display: block; width: 100%; height: 100%; pointer-events: none; }
.hk-mf { position: absolute; box-sizing: border-box; border: 2px solid #fff; border-radius: 6px; pointer-events: none; transition: left .3s ease, top .3s ease; }
.hk-more { position: absolute; left: 116px; right: 84px; bottom: 14px; z-index: 4; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }
.hk.wide .hk-more { left: 32px; right: 32px; justify-content: center; }
.hk-pill { flex: none; min-height: 44px; padding: 0 14px; border: 0; border-radius: 22px; background: rgba(16,14,34,.86); color: #fff; font-size: 12.5px; font-weight: 800; box-shadow: inset 0 0 0 1px rgba(255,255,255,.18); cursor: pointer; }
.hk.wide .hk-pill { min-height: 56px; padding: 0 18px; border-radius: 28px; font-size: 14px; }
/* the lens: the house recedes, the room under the finger lifts out, a lens follows the finger */
.hk-lens { position: fixed; left: 0; right: 0; z-index: 60; overflow: hidden; touch-action: none; -webkit-user-select: none; user-select: none; font-family: var(--font-body); color: #fff;
  --hj-segbase: #221D3D; --hj-off: rgba(255,255,255,.2); --hj-na: rgba(255,255,255,.42); --hj-glow: .55; --hj-ink2: #CFCBE6; }
.hk-ldim { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; padding: 0; margin: 0; background: rgba(11,9,24,.92); cursor: default; animation: hjfade .26s ease-out both; }
.hk-lcam { position: absolute; left: 0; top: 0; transform-origin: 0 0; pointer-events: none; transition: transform .6s cubic-bezier(.45,.05,.2,1); }
.hk-lcam.in { animation: hkstage .5s cubic-bezier(.2,.8,.25,1) both; }
.hk-lsvg { position: absolute; left: 0; top: 0; overflow: visible; }
.hk-lsvg polygon { fill: none; stroke-linejoin: round; animation: hjfade .3s .15s ease-out both; }
.hk-ldp { fill: #0A0B22; fill-opacity: .25; transition: fill-opacity .25s ease; }
.hk-lens.hov .hk-ldp { fill-opacity: .6; } .hk-lens.flying .hk-ldp { fill-opacity: .7; }
.hk-lens.flying .hk-lsvg polygon, .hk-lens.flying .hk-pop, .hk-lens.flying .hk-bn { opacity: 0; transition: opacity .25s ease; }
.hk-pop { position: absolute; left: 0; top: 0; } .hk-pop[hidden] { display: none; }
.hk-pop > img, .hk-pop > svg, .hk-lst > img, .hk-lst [data-lcut] > img, .hk-lst [data-lcut] > svg { position: absolute; left: 0; top: 0; display: block; max-width: none; }
.hk-pop polygon, .hk-lst [data-lcut] polygon { fill: none; stroke: #fff; stroke-linejoin: round; }
.hk-pop.pop { animation: hkpop .3s cubic-bezier(.2,.8,.25,1) both; } .hk-pop.pop2 { animation: hkpop2 .5s ease-out both; }
.hk-opin { position: absolute; height: 26px; padding: 0 10px; border-radius: 13px; display: flex; align-items: center; white-space: nowrap; font-size: 12px; font-weight: 800; color: #fff; background: rgba(16,14,34,.86); box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); transform-origin: 50% 50%; }
.hk-opin.on { background: #fff; color: #1B1730; }
.hk-bn { position: absolute; left: 16px; right: 16px; top: 12px; text-align: center; pointer-events: none; z-index: 2; }
.hk-bn .hj-bn-s { flex-wrap: wrap; justify-content: center; } .hk-bn .hj-hint { margin-top: 22px; } .hk-lens.wide .hk-bn { top: 18px; } .hk-lens.low .hk-bn { right: auto; width: 190px; } .hk-lens.low .hj-bn-n { font-size: 30px; } .hk-lens.low .hj-hint { flex-direction: column; align-items: center; gap: 10px; } .hk-lens.wide .hj-bn-n { font-size: 44px; }
.hk-loupe { position: absolute; left: 0; top: 0; z-index: 3; pointer-events: none; transition: transform .1s linear; }
.hk-loupe[hidden] { display: none; }
.hk-lring { position: absolute; inset: 0; border-radius: 50%; overflow: hidden; background: #0E0D1C; box-shadow: 0 0 0 3px #fff, 0 0 0 7px rgba(20,17,42,.55); }
.hk-lst { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
.hk-lring > i { position: absolute; left: 50%; top: 50%; width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 50%; box-shadow: 0 0 0 2px #fff, 0 0 0 4px rgba(20,17,42,.6); }
.hk-lmore { position: absolute; left: 12px; right: 12px; bottom: 12px; z-index: 2; display: flex; justify-content: center; flex-wrap: wrap; gap: 8px; }
.hk-lens .hj-finger { z-index: 9; transition: transform .55s cubic-bezier(.45,0,.25,1); }
:host(:not([data-theme="dark"])) .hk-ldim { background: rgba(236,234,244,.93); }
:host(:not([data-theme="dark"])) .hk-lens .hj-bn-n { color: var(--ink); }
:host(:not([data-theme="dark"])) .hk-lens .hj-bn-s, :host(:not([data-theme="dark"])) .hk-lens .hj-hint { color: var(--muted); }
:host(:not([data-theme="dark"])) .hk-lens .hj-bn-s .hj-st.mot { color: #1E9E62; } :host(:not([data-theme="dark"])) .hk-lens .hj-bn-s .hj-st.mus { color: #6E4AFF; } :host(:not([data-theme="dark"])) .hk-lens .hj-bn-s .hj-st.door { color: #C45F12; }
:host(:not([data-theme="dark"])) .hk-lens { --hj-segbase: #EEEAF6; --hj-off: rgba(27,23,48,.18); --hj-na: rgba(27,23,48,.4); --hj-glow: .35; }
@keyframes hkbreathe { 0%, 100% { opacity: .3; } 50% { opacity: .95; } }
@keyframes hkstage { from { transform: var(--s0); } to { transform: var(--s1); } }
@keyframes hkpop { from { transform: scale(1); } to { transform: scale(1.16); } }
@keyframes hkpop2 { from { transform: scale(1.16); } 40% { transform: scale(1.3); } to { transform: scale(1.16); } }
@media (prefers-reduced-motion: reduce) {
  .hk-cam, .hk-pins, .hk-mf, .hk-lcam, .hk-loupe, .hk-dimp, .hk-ldp, .hk-face { transition: none !important; }
  .hk-ol.mot.now, .hk-lcam.in, .hk-pop.pop, .hk-pop.pop2, .hk-ldim, .hk-lsvg polygon { animation: none !important; }
  .hk-pop.pop { transform: scale(1.16); }
}
@keyframes hjpulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(74,222,154,.55); } 50% { box-shadow: 0 0 0 6px rgba(74,222,154,0); } }
@keyframes hjhold { from { stroke-dashoffset: 139; } to { stroke-dashoffset: 0; } }
@keyframes hjfan { from { transform: translate(var(--dx), var(--dy)) scale(.2); opacity: 0; } 55% { opacity: 1; } to { transform: none; opacity: 1; } }
@keyframes hjfade { from { opacity: 0; } }
@keyframes hjpop { 40% { transform: scale(1.4); } }
@media (prefers-reduced-motion: reduce) {
  .hj-dot.hj-live, .hj-sec-nu .hj-sdot, .hj-b, .hj-dim, .hj-arcs, .hj-b.pop button, .tab.hj-pressing .hj-ring circle { animation: none; }
  .tab.hj-pressing .hj-ring circle { stroke-dashoffset: 0; }
  .hj-seg, .hj-row, .hj-tile, .hj-main, .hj-ic, .hj-bulb, .hj-b button, .hj-finger, .hj-bl { transition: none; }
}
`;

const en = {
  "Bevægelse nu": "Motion now",
  "Bevægelse for {n} min siden": "Motion {n} min ago",
  "Bevægelse lige nu": "Motion right now",
  "{n}m": "{n}m",
  nu: "now",
  Pause: "Paused",
  "{name} står åben": "{name} is open",
  åben: "open",
  "{n} af {total} lys tændt": "{n} of {total} lights on",
  "lyset er slukket": "the lights are off",
  "bevægelse for {n} minutter siden": "motion {n} minutes ago",
  "bevægelse nu": "motion now",
  "musik spiller": "music playing",
  "musik på pause": "music paused",
  "Sluk lyset i {room}": "Turn off the lights in {room}",
  "Tænd lyset i {room}": "Turn on the lights in {room}",
  Åbn: "Open",
  "Her nu": "Here now",
  "Denne skærm": "This screen",
  "Denne skærm · Browser Mod": "This screen · Browser Mod",
  "Din telefon · Bermuda": "Your phone · Bermuda",
  "Hverdagsros gæt": "Hverdagsro's guess",
  "Denne skærm hører til {room} (Browser Mod)": "This screen belongs to {room} (Browser Mod)",
  "Denne skærm hører til {room}": "This screen belongs to {room}",
  "Din telefon er i {room} (Bermuda)": "Your phone is in {room} (Bermuda)",
  "Hjemme: {who}": "Home: {who}",
  "{n} lys · {m} i brug": "{n} lights · {m} in use",
  "Hjælp: sådan bruges hurtighjulet": "Help: how to use the quick wheel",
  "Sådan ved den det": "How it knows",
  "Nu i brug": "In use",
  Stille: "Quiet",
  Slukket: "Off",
  "Tryk for at åbne": "Tap to open",
  Skærm: "Screen",
  "Intet rum": "No room",
  "Ikke fundet": "Not found",
  Bevægelse: "Motion",
  "{n} min": "{n} min",
  "Stille {n} min": "Quiet {n} min",
  "Ingen sensor": "No sensor",
  Vane: "Habit",
  gæt: "guess",
  "Ikke brugt": "Not used",
  "Browser Mod siger, at denne skærm står i et område. Det vinder over alt andet.": "Browser Mod says this screen is in an area. That beats everything else.",
  "Hvis skærmen hænger fast i ét rum, så vælg det her. Det gælder kun denne skærm.": "If this screen stays in one room, choose it here. It applies to this screen only.",
  "Bermuda finder din telefon via Bluetooth og ved, hvilket område den er i.": "Bermuda finds your phone over Bluetooth and knows which area it is in.",
  "Et rum med bevægelse inden for 2 minutter.": "A room with motion within 2 minutes.",
  "De rum, I plejer at åbne på denne skærm på denne tid af dagen. Det er et gæt.": "The rooms you usually open on this screen at this time of day. It's a guess.",
  "Intet rum – brug bevægelse og vaner": "No room – use motion and habits",
  Opgradering: "Upgrade",
  "Ikke installeret": "Not installed",
  "Hvem er i hvilket rum": "Who is in which room",
  "Med en lille Bluetooth-lytter i hvert rum kan Hverdagsro se, hvilket rum hver telefon er i.": "With a small Bluetooth listener in each room, Hverdagsro can see which room each phone is in.",
  "ESP32 i hvert rum": "An ESP32 in each room",
  "Hverdagsro bruger den første kilde, der ved noget.": "Hverdagsro uses the first source that knows something.",
  "Denne skærm hører til": "This screen belongs to",
  Luk: "Close",
  Hurtighjul: "Quick wheel",
  Hold: "Hold",
  Glid: "Slide",
  Slip: "Release",
  "Rum-knappen et øjeblik": "the Rooms button for a moment",
  "hen over rummet": "over the room",
  "så åbner rummet": "and the room opens",
  "Tryk på Rum = overblik over hele huset": "Tap Rooms = the whole house at a glance",
  "Sådan ved den, hvor du er": "How it knows where you are",
  "Vis mig": "Show me",
  "Tryk et rum": "Tap a room",
  "{n} af {total} tændt": "{n} of {total} on",
  "Luk hurtighjul": "Close the quick wheel",
  "Tryk for overblik, hold for hurtighjul": "Tap for the overview, hold for the quick wheel",
  "Tryk for huset, hold for rumvælgeren": "Tap for the house, hold for the room picker",
  "Rum uden plads på billedet": "Rooms without a place on the picture",
  "Kort over huset: tryk for at se et andet sted": "Map of the house: tap to look somewhere else",
  "Kort over huset": "Map of the house", Kort: "Map", "Tryk på et rum": "Tap a room", "Kortet kunne ikke tegnes": "The map could not be drawn",
  "Hjælp: sådan bruges huset": "Help: how to use the house",
  Rumvælger: "Room picker",
  "Luk rumvælgeren": "Close the room picker",
  Tryk: "Tap",
  Træk: "Drag",
  "kameraet flyver ind i rummet": "the camera flies into the room",
  "se resten af huset": "look at the rest of the house",
  "linsen viser rummet under fingeren": "the lens shows the room under your finger",
  Huset: "The house",
  "Hold Rum-knappen = linsen, hvor du er": "Hold the Rooms button = the lens, wherever you are",
  Rum: "Rooms",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
roomPicker = own("hjemrum", roomPicker);
hereCard = own("hjemrum", hereCard);

export default { id: "hjemrum", views: {}, acts, inputs, css, en };
