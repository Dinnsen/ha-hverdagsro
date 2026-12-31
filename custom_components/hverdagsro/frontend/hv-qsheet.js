/* Hverdagsro – the quick sheet behind the + button (0.30.0, as the approved prototype "Version 2").
   It starts from the bottom: one field at the very bottom, and above it the family's shortcuts, Middagsro's week as a
   receipt and the cars as small battery rings with their three buttons.

   The field understands what is written, in Danish, from what the family has set up in Hverdagsro – never from every
   entity in Home Assistant:
     - light: the rooms of the house drawing (the lights placed in each room, and the lights of the room's area),
       and their lamps by name: "sluk lyset i stuen", "dæmp køkkenet til 30 %", "kogle"
     - garage doors (the ports of the house drawing, or covers of the garage/gate kind): "luk garagen"
     - locks: the house's locks (on doors in the drawing) and the cars' own locks: "lås bilerne", "lås tesla op"
     - the appliances (Apparater) and the house's fans by name: "sluk emhætten", "start roomba", "tænd kaffe"
     - the alarm, the routines, the cars from EV Planner: "slå alarmen til", "godnat", "lad tesla nu", "klima"
     - music: Spotify (your own playlists first) on a speaker from Musik: "spil jul i køkkenet", "pause musikken"
     - Middagsro: an amount is booked on the week, an item goes on the shopping list: "250", "2 mælk"
   Opening a door or a lock and switching everything off ask for a second tap. Children only get their routines, and
   the light (and music) of their own room when the grown-ups allow it.

   What is written greys out the rest of the most likely sentence (Tab or → takes it); an empty field shows examples
   fading in and out. Tapping the field shows what the member most often does at this time of day (kept on the device). */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { carSheet, climateOf, evCars, evDomain, setCar, subscribeEvp } from "./hv-energy.js";
import { mrPanel } from "./hv-middagsro.js";
import { houseModel, roomLightItems } from "./hv-house.js";
import { quickPick, quickPlay, quickSpeakers, quickZone, ttsSpeakers } from "./hv-music.js";
import { rights } from "./hv-parent.js";
import { cleanRooms, roomsFor } from "./hv-roomba.js";
import { createRows } from "./hv-opret.js";
import * as RP from "./hv-rplus.js";
import { quickRows as planRows, quickShop } from "./hv-plans.js";

const REMA_ID = "11deC"; // Middagsro's id for REMA 1000 (its purchases are booked on it)
const LS_USE = "hverdagsro-qs-use";
const S = {
  q: "", focus: false, rows: [], arm: null, armT: null, hold: 0, body: "", undo: null, toastT: null,
  mr: null, mrAt: 0, mrLoading: false, fresh: null,
  sp: { acc: undefined, q: "", hits: null, busy: false }, gr: { q: "", hits: null, busy: false },
  say: { sel: null, key: "" },
};

/* ------------------------------------------------------------------ small helpers */
const f1 = (n) => Number(n).toFixed(1);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const N = (s) => String(s || "").toLowerCase().replace(/[!?.,]/g, " ").replace(/\s+/g, " ").trim();
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
const fmt = (v, d = 0) => Number(v || 0).toLocaleString("da-DK", { minimumFractionDigits: d, maximumFractionDigits: d });
const kr = (v, d = 0) => `${fmt(v, d)} kr.`;
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const hm = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(+d) ? "" : `${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
};
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
// A word that is the stem ("stuen" → "stue"), or one letter off it ("kökken").
const hitWord = (words, stem) => words.some((w) => w.length >= 3 && (w.startsWith(stem) || (w.length >= 4 && stem.startsWith(w)) || (w.length >= 5 && Math.abs(w.length - stem.length) <= 2 && lev(w.slice(0, stem.length + 1), stem) <= 1)));
const GENERIC = new Set(["værelse", "værelset", "rum", "rummet", "room", "lys", "lyset", "lampe", "light", "lights", "the", "og", "med"]);
// "Stue" → "stuen", "Køkken" → "køkkenet", "Soveværelse" → "soveværelset"; "Emmalies værelse" stays as it is.
function definite(name) {
  const n = String(name || "").trim(), l = n.toLowerCase();
  if (/ /.test(n)) return n;
  if (/værelse$/.test(l)) return `${l}t`;
  if (/é$/.test(l)) return `${l}en`;
  if (/e$/.test(l)) return `${l}n`;
  if (/(ken|tor|gers|um|ers)$/.test(l)) return `${l}et`;
  return `${l}en`;
}
const stemsOf = (name) => {
  const toks = N(name).split(" ").filter((t) => t.length >= 3 && !GENERIC.has(t)).map((t) => t.replace(/s$/, ""));
  return toks.length ? toks : [N(name)];
};
const lampe = (n) => `${n} ${n === 1 ? "lampe" : "lamper"}`;
const isGroup = (ctx, id) => Array.isArray(ctx.hass.states[id]?.attributes?.entity_id);
const IC = {
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z",
  room: "M3 11 12 4l9 7v9H3zM9 20v-6h6v6",
  garage: "M3 21V9l9-6 9 6v12M7 21v-8h10v8M7 16h10",
  lock: "M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3",
  unlock: "M6 11h12v10H6zM8 11V8a4 4 0 0 1 7.5-2",
  shield: "M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z",
  fan: "M12 12c0-4 1-8 4-8s2 5-4 8zM12 12c4 0 8 1 8 4s-5 2-8-4zM12 12c0 4-1 8-4 8s-2-5 4-8zM12 12c-4 0-8-1-8-4s5-2 8 4z",
  hood: "M4 14h16l-3-6H7zM10 8V3h4v5M8 17v2M12 17v3M16 17v2",
  vacuum: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM7 6.5l2 2",
  cup: "M5 9h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M9 3v3M13 3v3",
  plug: "M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3",
  music: "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  pause: "M8 5v14M16 5v14",
  next: "M6 5l9 7-9 7zM18 5v14",
  vol: "M4 9h4l5-4v14l-5-4H4zM17 9a4 4 0 0 1 0 6",
  coin: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9.5c0-1 1.3-1.8 3-1.8s3 .8 3 1.8-1.3 1.6-3 2-3 1-3 2 1.3 1.8 3 1.8 3-.8 3-1.8M12 6v1.7M12 16.3V18",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
  spark: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
  plus: "M12 5v14M5 12h14",
  cart: "M6 8h12l-1 12H7zM9 8a3 3 0 0 1 6 0",
  edit: "M4 20h4L19 9l-4-4L4 16z",
  routine: "M5 12a7 7 0 0 1 12-5l2 2M19 12a7 7 0 0 1-12 5l-2-2M19 4v5h-5M5 20v-5h5",
};
const ico = (d, cls = "") => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

/* ------------------------------------------------------------------ what the family has */
export function qsCars(ctx) {
  if (!ctx.isParent || !evDomain(ctx)) return [];
  subscribeEvp(ctx);
  try {
    return evCars(ctx);
  } catch (err) {
    return [];
  }
}
export const qsMiddagsro = (ctx) => !!(ctx.isParent && mrPanel(ctx.hass));

/* The rooms: the house drawing's rooms with their lights (placed in the room, or of its area), and the areas of Home
   Assistant with lights that the drawing does not cover. */
function rooms(ctx) {
  const lightsOf = (area) => (area ? ctx.entities("light").filter((id) => ctx.area(id) === area && !isGroup(ctx, id) && !ctx.hass.entities?.[id]?.entity_category) : []);
  let H = null;
  try {
    H = houseModel(ctx);
  } catch (err) {
    H = null;
  }
  const out = [], used = new Set();
  for (const r of H?.rooms || []) {
    if (!r?.name) continue;
    let placed = [];
    try {
      placed = roomLightItems(ctx, r.id).map((i) => i.ent).filter((e) => typeof e === "string" && /^(light|switch)\./.test(e) && ctx.hass.states[e]);
    } catch (err) {
      placed = [];
    }
    let lamps = [...new Set([...placed, ...lightsOf(r.area)])];
    if (!lamps.length && r.light && ctx.hass.states[r.light]) lamps = [r.light];
    if (r.area) used.add(r.area);
    out.push({ id: `h:${r.id}`, name: r.name, area: r.area, kid: r.kid, lamps, def: definite(r.name), stems: stemsOf(r.name) });
  }
  for (const a of ctx.areas()) {
    if (used.has(a.area_id) || out.some((r) => N(r.name) === N(a.name))) continue;
    const lamps = lightsOf(a.area_id);
    if (lamps.length) out.push({ id: `a:${a.area_id}`, name: a.name, area: a.area_id, lamps, def: definite(a.name), stems: stemsOf(a.name) });
  }
  return out;
}
const lampName = (ctx, id, room) => {
  const n = ctx.name(id);
  const esc2 = String(room?.name || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const cut = room ? n.replace(new RegExp(`^${esc2}\\s+|\\s+${esc2}$`, "i"), "") : n;
  return cut || n;
};

// Garage doors and gates: the ports of the house drawing, else covers of the garage or gate kind.
function ports(ctx) {
  let items = [];
  try {
    items = (houseModel(ctx).items || []).filter((i) => i.type === "port" && typeof i.ent === "string" && i.ent.startsWith("cover.") && ctx.hass.states[i.ent]).map((i) => ({ ent: i.ent, name: i.name || ctx.name(i.ent) }));
  } catch (err) {
    items = [];
  }
  if (!items.length) items = ctx.entities("cover", (s) => ["garage", "gate"].includes(s.attributes?.device_class)).map((id) => ({ ent: id, name: ctx.name(id) }));
  return items;
}

// Locks: the locks on the drawing's doors, and each car's own lock (on the device of its climate in EV Planner).
function locks(ctx, cars) {
  const out = [];
  try {
    (houseModel(ctx).items || []).forEach((i) => typeof i.lock === "string" && ctx.hass.states[i.lock] && out.push({ ent: i.lock, name: i.name || ctx.name(i.lock) }));
  } catch (err) {
    /* no drawing */
  }
  for (const c of cars) {
    const ce = c.raw?.climate?.entity, dev = ce && ctx.hass.entities?.[ce]?.device_id;
    if (!dev) continue;
    Object.values(ctx.hass.entities || {})
      .filter((e) => e.device_id === dev && e.entity_id.startsWith("lock.") && ctx.hass.states[e.entity_id] && !/cable|kabel|charge|lade/i.test(`${e.entity_id} ${ctx.name(e.entity_id)}`))
      .forEach((e) => out.push({ ent: e.entity_id, name: c.name, car: c }));
  }
  return out.filter((l, i) => out.findIndex((x) => x.ent === l.ent) === i);
}

// The appliances from Apparater (and the house's fans, found by name): what a word can switch.
const KIND_WORDS = { coffee: "kaffe|kaffemaskine|espresso", vacuum: "støvsug|støvsuger|roomba|robot", washer: "vask|vaskemaskine", dryer: "tørretumbler|tørrer", dish: "opvask|opvasker|opvaskemaskine", oven: "ovn|ovnen", vent: "ventilation|udsugning", mower: "plæneklipper|græsslåmaskine|klipper", hob: "kogeplade|induktion" };
function devices(ctx) {
  const out = [];
  for (const a of ctx.data.appliances || []) {
    if (!a?.entity || !ctx.hass.states[a.entity]) continue;
    out.push({ ent: a.entity, name: a.name || ctx.name(a.entity), kind: a.kind, words: KIND_WORDS[a.kind] || "" });
  }
  for (const id of ctx.entities("fan")) {
    if (out.some((d) => d.ent === id)) continue;
    const hood = /emhætte|hood/i.test(ctx.name(id));
    out.push({ ent: id, name: ctx.name(id), kind: hood ? "hood" : "fan", words: hood ? "emhætte|hætte|udsugning" : "" });
  }
  return out;
}

/* ------------------------------------------------------------------ what the member did before (on this device) */
function uses() {
  try {
    return JSON.parse(localStorage.getItem(LS_USE) || "[]");
  } catch (err) {
    return [];
  }
}
function remember(ctx, say) {
  if (!say) return;
  try {
    const list = uses().filter((u) => Date.now() - u.t < 60 * 864e5).slice(-399);
    list.push({ k: say, t: Date.now(), m: ctx.me?.id || "" });
    localStorage.setItem(LS_USE, JSON.stringify(list));
  } catch (err) {
    /* private mode */
  }
}
// What this member does around this time of day (±90 minutes), most on the same weekday.
function usualNow(ctx) {
  const now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
  const score = {};
  for (const u of uses()) {
    if (u.m && ctx.me?.id && u.m !== ctx.me.id) continue;
    const d = new Date(u.t), m = d.getHours() * 60 + d.getMinutes(), gap = Math.min(Math.abs(m - mins), 1440 - Math.abs(m - mins));
    if (gap > 90) continue;
    score[u.k] = (score[u.k] || 0) + (d.getDay() === now.getDay() ? 2 : 1);
  }
  return Object.entries(score).sort((a, b) => b[1] - a[1]);
}

/* ------------------------------------------------------------------ Middagsro */
async function mrLoad(ctx, repaint, force = false) {
  if (!qsMiddagsro(ctx) || S.mrLoading || (!force && S.mr && Date.now() - S.mrAt < 120000)) return;
  S.mrLoading = true;
  try {
    S.mr = await ctx.hass.callWS({ type: "middagsro/state" });
    S.mrAt = Date.now();
  } catch (err) {
    S.mr = null;
  }
  S.mrLoading = false;
  repaint();
}
const mrWs = (ctx, type, data = {}) => ctx.hass.callWS({ type, ...(S.mr?.entry_id ? { entry_id: S.mr.entry_id } : {}), ...data });
const mrRema = () => !S.mr?.shop || !!S.mr.shop.rema;
const mrStore = () => (mrRema() ? REMA_ID : S.mr.shop.id);
const mrOnList = () => (S.mr?.rema_list?.items || []).filter((i) => !i.bought).length;
function mrTonight() {
  const today = localToday();
  for (const p of [S.mr?.current_plan, S.mr?.latest_plan, ...(S.mr?.plans || [])]) {
    const d = (p?.days || []).find((x) => x.date === today);
    if (d) return d.dish || "";
  }
  return "";
}
function storeName(p) {
  const note = String(p.note || "").split("·")[0].trim();
  if (note) return note;
  const st = (S.mr?.stores || []).find((x) => x.entry_id === p.store);
  return st?.name || (p.store === REMA_ID ? "REMA 1000" : p.store ? "Butik" : "Kontant");
}

/* ------------------------------------------------------------------ the field: what it understands */
function parse(raw) {
  const s = N(raw), w = s.split(" ").filter(Boolean), has = (re) => re.test(s);
  const V = {
    off: has(/(^| )(sluk|slukke|slå fra)( |$)/), on: has(/(^| )(tænd|tænde)( |$)/), dim: has(/(^| )(dæmp|dæmpe|skru ned|svagere|hyggelys)( |$)/), up: has(/(^| )(lysere|fuld|max)( |$)/),
    open: has(/(^| )(åbn|åben|åbne)( |$)/), close: has(/(^| )(luk|lukke)( |$)/), unlock: has(/lås op|oplås|lås \S+ op$/), lock: has(/(^| )(lås|låse)( |$)/),
    start: has(/(^| )(start|kør|begynd)( |$)/), stop: has(/(^| )(stop|stands|pause|hjem)( |$)/), play: has(/(^| )(spil|afspil|play|hør)( |$)/),
  };
  if (V.unlock) V.lock = false;
  const amount = (s.match(/^(\d{1,5}(?:[.,]\d{1,2})?)\s*(kr)?$/) || [])[1];
  const pm = s.match(/(\d{1,3})\s*(%|procent)/) || s.match(/(?:til|på) (\d{1,3})$/);
  const level = pm ? clamp(+pm[1], 1, 100) : has(/(^| )halv( |$)/) ? 50 : V.dim ? 30 : V.up ? 100 : null;
  const lightWord = has(/(^| )(lys|lyset|lampe|lamper|lamperne|lamp|light)/);
  const music = V.play || has(/(^| )(musik|musikken|sang|sangen|playliste|spotify|radio|lydstyrke|højere|lavere|næste)( |$)/) || has(/skru (op|ned) for/);
  return { s, w, V, amount, level, lightWord, music, has };
}

function chipsFor(p, room) {
  if (p.amount) return ["Kontér", `${p.amount} kr.`];
  const c = [];
  const verb = p.V.off ? "Sluk" : p.V.on ? "Tænd" : p.V.dim ? "Dæmp" : p.V.up ? "Op" : p.V.open ? "Åbn" : p.V.close ? "Luk" : p.V.unlock ? "Lås op" : p.V.lock ? "Lås" : p.V.play ? "Spil" : p.V.start ? "Start" : p.V.stop ? "Stop" : null;
  if (verb) c.push(verb);
  if (p.music) c.push("Musik");
  else if (p.lightWord || ((p.V.on || p.V.off || p.V.dim) && room)) c.push("Lys");
  if (room) c.push(room.name);
  if (p.level != null && !p.music) c.push(`${p.level} %`);
  [[/garage|port/, "Garage"], [/emhætte|hætte/, "Emhætte"], [/roomba|støvsug|robot/, "Støvsuger"], [/kaffe/, "Kaffe"], [/alarm/, "Alarm"], [/(^| )bilerne( |$)/, "Bilerne"], [/(^| )(lad|lade)( |$)/, "Ladning"], [/klima/, "Klima"]].forEach(([re, t]) => p.has(re) && !c.includes(t) && c.push(t));
  return c.length > 1 ? c : [];
}

// A row that asks once more before it does it.
function guarded(key, fn) {
  return () => {
    if (S.arm !== key) {
      clearTimeout(S.armT);
      S.arm = key;
      S.armT = setTimeout(() => {
        S.arm = null;
        S.repaint?.(true);
      }, 3500);
      S.repaint?.(true);
      return false;
    }
    S.arm = null;
    return fn();
  };
}

/* Every row: { k, icon, color, title, sub, say, run, confirm, tog/on, slider, chips, info, passive, art }. The first
   row that does something is what Enter does. */
function results(ctx, raw, X) {
  const p = parse(raw), out = [], add = (r) => out.push(r);
  if (!p.s) return { rows: out, p, room: null };
  const kid = !ctx.isParent, R = rights(ctx);
  const allRooms = X.rooms;
  const myRoom = kid ? allRooms.find((r) => r.kid === ctx.me?.id) || allRooms.find((r) => new RegExp(`(^|[^a-zæøå])${(ctx.me?.name || "-").split(" ")[0]}`, "i").test(r.name)) : null;
  const roomsOk = kid ? (R.light && !(R.kids_off || []).includes(ctx.me?.id) && myRoom ? [myRoom] : []) : allRooms;
  const room = roomsOk.find((r) => r.stems.some((st) => hitWord(p.w, st)));
  // 0.91.9: a spoken message on chosen speakers: "sig aftensmaden er klar", "på gæstebadeværelset sig far kommer snart"
  const say = kid ? null : sayRows(ctx, raw, p, room, allRooms);
  if (say) return { rows: say, p, room };
  // Planlæggeren (0.68.0): "jul fløde 2", "julefrokost Mormor tager rejer" – a plan's or a day's name first.
  if (ctx.on("lists")) planRows(ctx, raw).forEach(add);
  // 0.69.0: shopping for a plan shows the shop's products too, and which day it goes on ("jul kartofler")
  const ps = ctx.on("lists") ? quickShop(ctx, raw, S.planDay) : null;
  if (ps) {
    if (ps.days.length > 1) add({ k: "pnday", icon: IC.cart, color: ps.plan.color, title: ps.where, sub: "Vælg dagen", passive: true, run: () => false, chips: ps.days.map((d) => ({ t: d.name, on: d.id === ps.day, run: () => ((S.planDay = d.id), false) })) });
    if (X.mr && ps.text.length >= 2) {
      groceries(ctx, ps.text);
      const hits = S.gr.q === ps.text ? S.gr.hits || [] : [];
      hits.slice(0, 4).forEach((h, i) => add({ k: `pg${i}`, art: h.image ? `<img src="${esc(h.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : "", icon: IC.cart, color: "#ffffff", title: `${ps.qty > 1 ? `${ps.qty}× ` : ""}${cleanItem(h.name)}`, sub: [h.price ? `${fmt(h.price, 2)} kr.` : "", h.underline, h.is_advertised ? "tilbud" : "", h.store, ps.where].filter(Boolean).join(" · "), run: () => ps.add({ id: String(h.id), name: h.name, price: h.price ?? null, image: h.image || null, store: h.store || null, entry: h.entry_id || null }) }));
      if (S.gr.busy && S.gr.q === ps.text && !hits.length) add({ k: "pgbusy", icon: IC.search, color: "rgba(255,255,255,.16)", title: "Søger i butikken …", sub: ps.text, info: true, run: () => false });
    }
  }

  // An amount is booked on Middagsro's week.
  if (p.amount && X.mr) {
    const a = Number(p.amount.replace(",", "."));
    const wk = S.mr?.budget?.week;
    const left = wk ? Number(wk.remaining ?? 0) - a : null;
    add({ k: "book", icon: IC.coin, color: "#0E9F6E", title: `Kontér ${kr(a, a % 1 ? 2 : 0)}`, sub: wk ? `Uge ${wk.week} · ${left >= 0 ? `${kr(left)} tilbage` : `${kr(-left)} over`} bagefter` : "På ugens madbudget", run: () => book(ctx, a) });
    return { rows: out, p, room };
  }

  const lightCtx = p.lightWord || p.V.on || p.V.off || p.V.dim || p.V.up || p.level != null;
  const portWord = p.has(/(^| )(port|porten|porte|portene|garageport|garageporten|garageporte|låge|lågen)/) || (p.has(/garage/) && (p.V.open || p.V.close));

  // A robot vacuum to one room (0.64.0): "støvsug køkkenet", "roomba stuen".
  if (!kid && room && p.has(/(^| )(støvsug|støvsuge|støvsuger|roomba|robot|robotten|rengør)/)) {
    const rid = room.id.startsWith("h:") ? room.id.slice(2) : `area:${room.id.slice(2)}`;
    roomsFor(ctx, rid).forEach((r) => {
      const n = ctx.name(r.entity), st = ctx.hass.states[r.entity]?.state;
      add({ k: `vac${r.entity}${rid}`, icon: IC.vacuum, color: "#22C55E", title: `Støvsug ${room.def}`, sub: `${n} · ${/cleaning/.test(st) ? "støvsuger nu – starter forfra" : "kører derhen"}`, say: `støvsug ${room.def.toLowerCase()}`, run: () => (cleanRooms(ctx, r.entity, [rid]), true) });
    });
  }
  // A Roomba+ robot (0.66.0): its own room names, several in the order said – "støvsug køkken og stue", "… inden 17".
  if (!kid && p.has(/(^| )(støvsug|støvsuge|støvsuger|roomba|robot|robotten|rengør)/)) {
    const said = raw.toLowerCase();
    for (const P of Object.keys(ctx.hass.states).filter((id) => id.startsWith("vacuum.")).map((id) => RP.plusOf(ctx, id)).filter(Boolean)) {
      const names = RP.roomsOf(ctx, P)
        .map((r) => ({ r, at: said.indexOf(r.name.toLowerCase().replace(/(et|en|e)$/, "")) }))
        .filter((x) => x.at >= 0 && x.r.name.length >= 3)
        .sort((a, b) => a.at - b.at)
        .map((x) => x.r.name);
      const by = said.match(/inden (?:kl\.? ?)?(\d{1,2})(?:[.:](\d{2}))?/);
      if (names.length) {
        const end = by ? `${String(+by[1]).padStart(2, "0")}:${by[2] || "00"}` : null;
        add({ k: `rp${P.entity}`, icon: IC.vacuum, color: "#22C55E", title: `Støvsug ${names.join(" og ")}`, sub: `${ctx.name(P.entity)}${end ? ` · færdig inden ${end.replace(":", ".")}` : " · i den rækkefølge"}`, say: `støvsug ${names.join(" og ").toLowerCase()}`, run: () => (end ? ctx.hass.callService("roomba_plus", "plan_clean", { room_name: names, end_by: end + ":00" }, { entity_id: P.entity }).then(() => ctx.toast(`${ctx.name(P.entity)} er planlagt`)).catch(() => ctx.toast("Robotten kunne ikke planlægges")) : RP.cleanNames(ctx, P, names), true) });
      }
    }
  }
  // Everything off.
  if (!kid && !portWord && !p.music && p.V.off && p.has(/(^| )(alt|alle|hele huset)( |$)/)) {
    const on = allRooms.flatMap((r) => r.lamps).filter((id) => ctx.hass.states[id]?.state === "on");
    const n = new Set(allRooms.filter((r) => r.lamps.some((id) => on.includes(id))).map((r) => r.id)).size;
    if (on.length) add({ k: "alloff", icon: IC.bulb, color: "#F59E0B", title: "Sluk alt lys", sub: `${lampe(on.length)} i ${n} rum`, confirm: "slukke alt", say: "sluk alt lys", run: guarded("alloff", () => setLights(ctx, on, false, null, `${lampe(on.length)} er slukket`)) });
  }
  // A room's light.
  if (room && lightCtx && !portWord && !p.music) {
    const on = room.lamps.filter((id) => ctx.hass.states[id]?.state === "on");
    if (p.V.off) add({ k: "roff", icon: IC.bulb, color: "#F59E0B", title: `Sluk lyset i ${room.def}`, sub: on.length ? `${on.length} af ${lampe(room.lamps.length)} tændt` : "Alt er allerede slukket", say: `sluk lyset i ${room.def.toLowerCase()}`, run: () => setLights(ctx, room.lamps, false, null, `Lyset i ${room.def} er slukket`) });
    else if (p.level != null) add({ k: "rdim", icon: IC.bulb, color: "#F59E0B", title: `${p.V.dim || p.level < 60 ? "Dæmp" : "Sæt"} ${room.def} til ${p.level} %`, sub: `${lampe(room.lamps.length)} · nu ${avgText(ctx, room.lamps)}`, say: `dæmp ${room.def.toLowerCase()} til ${p.level} %`, run: () => setLights(ctx, room.lamps, true, p.level, `${room.name} står på ${p.level} %`) });
    else if (p.V.on) add({ k: "ron", icon: IC.bulb, color: "#F59E0B", title: `Tænd lyset i ${room.def}`, sub: lampe(room.lamps.length), say: `tænd lyset i ${room.def.toLowerCase()}`, run: () => setLights(ctx, room.lamps, true, null, `Lyset i ${room.def} er tændt`) });
  }
  if (room && !portWord && !p.music && !(/garage/.test(N(room.name)) && !lightCtx) && room.lamps.length) out.push(roomRow(ctx, room, !out.length));
  // Lamps by name.
  const lamps = [];
  roomsOk.forEach((r) => r.lamps.forEach((id) => {
    const n = N(lampName(ctx, id, r));
    if (p.w.some((x) => x.length >= 4 && !r.stems.some((st) => x.startsWith(st)) && !/^(sluk|tænd|dæmp|lyset|lampe|lamper|start|spil|alle|huset)/.test(x) && n.split(" ").some((t) => t.length >= 4 && (t.startsWith(x) || x.startsWith(t))))) lamps.push([r, id]);
  }));
  lamps.slice(0, 3).forEach(([r, id]) => out.push(lampRow(ctx, r, id, p)));

  if (!kid) {
    // Garage doors: opening asks once more.
    if (portWord || (p.has(/(^| )garage/) && !lightCtx && !p.music)) {
      const all = X.ports, named = all.filter((g) => stemsOf(g.name).some((st) => !/garage|port/.test(st) && hitWord(p.w, st)));
      (named.length ? named : all).forEach((g) => {
        const st = ctx.hass.states[g.ent]?.state, open = st === "open" || st === "opening";
        const want = p.V.close ? "close" : p.V.open ? "open" : open ? "close" : "open";
        if (want === "close" && !open) return add({ k: `p${g.ent}`, icon: IC.garage, color: "#64748B", title: `${g.name} er lukket`, sub: "Lukket", info: true, run: () => false });
        if (want === "open" && open) return add({ k: `p${g.ent}`, icon: IC.garage, color: "#E4572E", title: `${g.name} står åben`, sub: "Åben", info: true, run: () => false });
        const run = () => call(ctx, "cover", want === "open" ? "open_cover" : "close_cover", { entity_id: g.ent }, `${g.name} ${want === "open" ? "åbner" : "lukker"}`);
        add({ k: `p${g.ent}`, icon: IC.garage, color: want === "open" ? "#E4572E" : "#64748B", title: `${want === "open" ? "Åbn" : "Luk"} ${g.name}`, sub: open ? "Står åben" : "Lukket", confirm: want === "open" ? "åbne" : null, say: `${want === "open" ? "åbn" : "luk"} ${N(g.name)}`, run: want === "open" ? guarded(`p${g.ent}`, run) : run });
      });
    }
    // The alarm (its own sheet: the modes and the code).
    if (p.has(/alarm/) && X.alarm) add({ k: "alarm", icon: IC.shield, color: X.alarm.state === "disarmed" ? "#E4572E" : "#2FB57A", title: X.alarm.state === "disarmed" ? "Slå alarmen til" : "Slå alarmen fra", sub: X.alarm.label, say: "slå alarmen til", run: () => (X.runRoutine("alarm"), true) });
    // Locks: unlocking asks once more.
    if (p.V.lock || p.V.unlock || p.has(/(^| )(låst|låsene|låsen)( |$)/)) {
      const named = X.locks.filter((l) => stemsOf(l.name).some((st) => hitWord(p.w, st)));
      (named.length ? named : X.locks).forEach((l) => {
        const locked = ctx.hass.states[l.ent]?.state === "locked";
        const unlock = guarded(`l${l.ent}`, () => call(ctx, "lock", "unlock", { entity_id: l.ent }, `${l.name} er låst op`));
        const lock = () => call(ctx, "lock", "lock", { entity_id: l.ent }, `${l.name} er låst`);
        if (p.V.unlock) add({ k: `l${l.ent}`, icon: IC.unlock, color: "#E4572E", title: `Lås ${l.name} op`, sub: locked ? "Låst" : "Allerede ulåst", confirm: "låse op", say: `lås ${N(l.name)} op`, run: locked ? unlock : () => false, info: !locked });
        else if (!locked) add({ k: `l${l.ent}`, icon: IC.lock, color: "#F59E0B", title: `Lås ${l.name}`, sub: "Ulåst", say: named.length ? `lås ${N(l.name)}` : "lås bilerne", run: lock });
        else add({ k: `l${l.ent}`, icon: IC.lock, color: "#2FB57A", title: `${l.name} er låst`, sub: "Tryk to gange for at låse op", confirm: "låse op", run: unlock, passive: true });
      });
    }
    // Appliances and fans: by kind words or by name.
    X.devices.forEach((d) => {
      const byKind = d.words && new RegExp(`(^| )(${d.words})`).test(p.s);
      const byName = stemsOf(d.name).some((st) => st.length >= 4 && hitWord(p.w, st));
      if (byKind || byName) devRows(ctx, d, p).forEach(add);
    });
  }

  // Music: Spotify on a speaker (children: their own room's speaker, when allowed).
  if (p.music && (!kid || (R.media && myRoom))) {
    const spks = X.speakers.filter((z) => !kid || z.area === myRoom?.area);
    const inRoom = spks.find((z) => room && z.area && z.area === room.area) || spks.find((z) => stemsOf(z.name).some((st) => hitWord(p.w, st)));
    const spk = inRoom || spks.find((z) => z.id === X.zone) || spks[0];
    if (spk) musicRows(ctx, p, spk, spks, room).forEach(add);
  }

  // The cars.
  if (!kid && !portWord && !p.V.lock && !p.V.unlock) {
    const carWord = p.has(/(^| )(bil|bilen|bilerne|lad|lade|ladning|klima)( |$)/);
    const named = X.cars.filter((c) => stemsOf(c.name).some((st) => hitWord(p.w, st)));
    if (carWord || named.length) (named.length ? named : X.cars).forEach((c) => carRows(ctx, c, p).forEach(add));
  }

  // Routines by name.
  X.routines
    .filter((r) => r.id !== "alarm" && p.w.some((x) => x.length >= 3 && N(r.label).replace(/-/g, "").split(" ").some((t) => t.startsWith(x.replace(/-/g, "")))))
    .forEach((r) => add({ k: `r${r.id}`, icon: IC.routine, color: r.color, title: r.label, sub: `Rutine · ${r.sub}`, say: N(r.label), run: () => (X.runRoutine(r.id), true) }));

  // Write a task, a chore or an event (0.65.0): "Katrine: ring til tandlæge fredag", "Elmer tandlæge tirsdag 14.30".
  // Not for what sounds like the house ("Emmalies lys", "luk porten"); first only when nothing else matched or it
  // starts with a name or the kind ("Katrine: …", "aftale …").
  const house = lightCtx || p.music || portWord || p.V.lock || p.V.unlock || p.V.open || p.V.close || p.has(/(^| )(støvsug|roomba|robot)/);
  const made = kid || house ? [] : createRows(ctx, raw);
  made.forEach((r) => (r.lead || !out.length ? out.unshift(r) : add(r)));

  // Groceries for Middagsro: the shop's items, or the word as free text on the meal plan's list.
  if (X.mr && !kid && p.s.length >= 2 && !lightCtx && !p.music && !portWord && !out.length) {
    const m = p.s.match(/^(\d{1,2})\s*(?:x|×|stk\.?)?\s+(.+)$/) || p.s.match(/^(.+?)\s+(?:x|×)?\s*(\d{1,2})(?:\s*stk\.?)?$/);
    const qty = m ? Number(/^\d/.test(m[1]) ? m[1] : m[2]) : 1, word = (m ? (/^\d/.test(m[1]) ? m[2] : m[1]) : p.s).trim();
    groceries(ctx, word);
    const hits = S.gr.q === word ? S.gr.hits || [] : [];
    hits.slice(0, 4).forEach((h, i) => add({ k: `g${i}`, art: h.image ? `<img src="${esc(h.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : "", icon: IC.cart, color: "#ffffff", title: `${qty > 1 ? `${qty}× ` : ""}${cleanItem(h.name)}`, sub: [h.price ? `${fmt(h.price, 2)} kr.` : "", h.underline, h.store ? `sæt på ${h.store}-listen` : mrRema() ? "sæt på REMA-listen" : "sæt på listen"].filter(Boolean).join(" · "), run: () => addItem(ctx, h, qty) }));
    if (S.gr.busy && S.gr.q === word && !hits.length) add({ k: "gbusy", icon: IC.search, color: "rgba(255,255,255,.16)", title: "Søger i butikken …", sub: word, info: true, run: () => false });
    if (word.length >= 2 && S.mr?.latest_plan && !S.gr.busy) add({ k: "free", icon: IC.edit, color: "rgba(255,255,255,.16)", title: `“${cap(word)}” på madplanens liste`, sub: "Som fri tekst", run: () => freeText(ctx, qty > 1 ? `${qty} ${word}` : word), passive: !!hits.length });
  }
  out.sort((a, b) => (a.info ? 1 : 0) - (b.info ? 1 : 0));
  return { rows: out, p, room };
}

const bri = (ctx, id) => {
  const s = ctx.hass.states[id];
  if (s?.state !== "on") return 0;
  const b = s.attributes?.brightness;
  return b == null ? 100 : Math.max(1, Math.round((b / 255) * 100));
};
const avgText = (ctx, ids) => {
  const on = ids.filter((id) => ctx.hass.states[id]?.state === "on");
  return on.length ? `${Math.round(on.reduce((a, id) => a + bri(ctx, id), 0) / on.length)} %` : "slukket";
};
const dimmable = (ctx, id) => id.startsWith("light.") && (ctx.hass.states[id]?.attributes?.supported_color_modes || []).some((m) => m !== "onoff");

function roomRow(ctx, r, first) {
  const on = r.lamps.filter((id) => ctx.hass.states[id]?.state === "on");
  const avg = on.length ? Math.round(on.reduce((a, id) => a + bri(ctx, id), 0) / on.length) : 0;
  return {
    k: `room${r.id}`, icon: IC.room, color: on.length ? "#F59E0B" : "rgba(255,255,255,.16)", title: r.name, sub: on.length ? `${on.length} af ${lampe(r.lamps.length)} tændt · ${avg} %` : `${lampe(r.lamps.length)} · slukket`,
    tog: true, on: on.length > 0, say: N(r.name), passive: !first,
    run: () => setLights(ctx, r.lamps, !on.length, null, on.length ? `Lyset i ${r.def} er slukket` : `Lyset i ${r.def} er tændt`),
    slider: r.lamps.some((id) => dimmable(ctx, id)) ? { ids: r.lamps, val: avg || 80, label: r.name } : null,
    chips: r.lamps.length > 1 ? r.lamps.slice(0, 10).map((id) => { const lit = ctx.hass.states[id]?.state === "on", n = lampName(ctx, id, r); return { t: `${n}${lit ? ` ${bri(ctx, id)} %` : ""}`, on: lit, run: () => setLights(ctx, [id], !lit, null, `${n} er ${lit ? "slukket" : "tændt"}`, false) }; }) : null,
  };
}
function lampRow(ctx, r, id, p) {
  const on = ctx.hass.states[id]?.state === "on", name = lampName(ctx, id, r), to = p.V.off ? false : p.V.on || p.level != null ? true : !on;
  return {
    k: `lamp${id}`, icon: IC.bulb, color: on ? "#F59E0B" : "rgba(255,255,255,.16)", title: `${name} · ${r.name}`, sub: on ? `Tændt · ${bri(ctx, id)} %` : "Slukket", tog: true, on, say: N(name),
    run: () => setLights(ctx, [id], to, p.level, `${name} er ${to ? "tændt" : "slukket"}`),
    slider: dimmable(ctx, id) ? { ids: [id], val: bri(ctx, id) || 80, label: name } : null,
  };
}
function devRows(ctx, d, p) {
  const s = ctx.hass.states[d.ent], dom = d.ent.split(".")[0], st = s?.state, n = d.name;
  const icon = d.kind === "vacuum" ? IC.vacuum : d.kind === "coffee" ? IC.cup : d.kind === "hood" ? IC.hood : dom === "fan" ? IC.fan : IC.plug;
  if (!s || st === "unavailable") return [{ k: `d${d.ent}`, icon, color: "rgba(255,255,255,.16)", title: n, sub: "Ikke forbundet lige nu", info: true, run: () => false }];
  const the = d.kind === "hood" ? "emhætten" : d.kind === "coffee" ? "kaffemaskinen" : n;
  if (dom === "vacuum") {
    const busy = /cleaning|returning/.test(st), go = !p.V.stop && !busy;
    return [{ k: `d${d.ent}`, icon, color: "#22C55E", spin: busy, title: go ? `Start ${n}` : `Send ${n} hjem`, sub: busy ? "Støvsuger" : cap(st), say: go ? `start ${N(n)}` : `send ${N(n)} hjem`, run: () => call(ctx, "vacuum", go ? "start" : "return_to_base", { entity_id: d.ent }, go ? `${n} er startet` : `${n} kører hjem`) }];
  }
  if (dom === "fan") {
    const on = st === "on", step = Number(s.attributes?.percentage_step) || 25, pct = Number(s.attributes?.percentage) || 0, steps = Math.min(6, Math.round(100 / step));
    const off = on && !p.V.on;
    return [{
      k: `d${d.ent}`, icon, color: "#0EA5E9", spin: on && d.kind !== "hood", title: `${off ? "Sluk" : "Tænd"} ${the}`, sub: on ? `Kører${pct ? ` · ${pct} %` : ""}` : "Slukket", say: `${off ? "sluk" : "tænd"} ${N(n)}`,
      run: () => call(ctx, "fan", off ? "turn_off" : "turn_on", { entity_id: d.ent }, `${cap(the)} er ${off ? "slukket" : "tændt"}`),
      chips: [{ t: "Sluk", on: !on, run: () => call(ctx, "fan", "turn_off", { entity_id: d.ent }, `${cap(the)} er slukket`, false) }, ...Array.from({ length: steps }, (_, i) => ({ t: `Trin ${i + 1}`, on: on && Math.round(pct / step) === i + 1, run: () => call(ctx, "fan", "set_percentage", { entity_id: d.ent, percentage: Math.min(100, Math.round((i + 1) * step)) }, `${cap(the)} kører på trin ${i + 1}`, false) }))],
    }];
  }
  if (dom === "button") return [{ k: `d${d.ent}`, icon, color: "#C77B3B", title: `Start ${n}`, sub: "Tryk", say: `start ${N(n)}`, run: () => call(ctx, "button", "press", { entity_id: d.ent }, `${n} er startet`) }];
  if (["switch", "input_boolean", "light"].includes(dom)) {
    const on = st === "on", to = p.V.off ? false : p.V.on || p.V.start ? true : !on;
    return [{ k: `d${d.ent}`, icon, color: d.kind === "coffee" ? "#C77B3B" : "#64748B", title: `${to ? "Tænd" : "Sluk"} ${the}`, sub: on ? "Tændt" : "Slukket", say: `${to ? "tænd" : "sluk"} ${N(n)}`, run: () => call(ctx, "homeassistant", to ? "turn_on" : "turn_off", { entity_id: d.ent }, `${cap(the)} er ${to ? "tændt" : "slukket"}`) }];
  }
  return [];
}
/* "sig …" (or "meddel …"), at the start or after where: "i køkkenet sig …", "på alle sig …"; a room said after the
   message ("sig maden er klar i køkkenet") chooses that room too. The speakers are chips; the choice is kept while the
   message is written. */
const SAY_RE = /^((?:(?:i|på|til|over)\s+\S+(?:\s+\S+)?\s+)?)(?:sig|meddel|annoncér|annoncer)\s+(.+)$/i;
function sayRows(ctx, raw, p, room, allRooms) {
  const m = String(raw || "").trim().match(SAY_RE);
  if (!m) return null;
  const spks = ttsSpeakers(ctx);
  if (!spks.length) return [{ k: "saynone", icon: IC.vol, color: "rgba(255,255,255,.16)", title: "Ingen højttalere", sub: "Vælg højttalere under Musik", info: true, run: () => false }];
  let text = m[2].trim();
  // a room at the end of the message: "… i køkkenet"
  const tail = text.match(/\s+(?:i|på)\s+(\S+(?:\s+\S+)?)$/i);
  let where = room;
  if (tail) {
    const tw = N(tail[1]).split(" "), hit = allRooms.find((r) => r.stems.some((st) => hitWord(tw, st)));
    if (hit) {
      where = hit;
      text = text.slice(0, tail.index).trim();
    } else if (/^(alle|hele huset)$/i.test(tail[1])) text = text.slice(0, tail.index).trim();
  }
  if (!text) return null;
  const all = /(^|\s)(på|i|over)\s+(alle|hele huset)(\s|$)/i.test(raw);
  const key = `${where?.id || ""}|${all}`;
  if (!S.say.sel || S.say.key !== key) {
    S.say.key = key;
    const inRoom = where ? spks.filter((z) => z.area && z.area === where.area) : [];
    const zone = quickZone(ctx);
    S.say.sel = new Set(all ? spks.map((z) => z.id) : inRoom.length ? inRoom.map((z) => z.id) : [spks.find((z) => z.id === zone)?.id || spks[0].id]);
  }
  const sel = spks.filter((z) => S.say.sel.has(z.id));
  const names = sel.length > 2 ? `${sel.slice(0, 2).map((z) => z.name).join(", ")} og ${sel.length - 2} til` : sel.map((z) => z.name).join(" og ");
  const run = async () => {
    if (!sel.length) return false;
    try {
      await ctx.hass.callWS({ type: "hverdagsro/say", text, speakers: sel.map((z) => z.id) });
      toastOnly(ctx, `Siges på ${names}`);
      return true;
    } catch (e) {
      toastOnly(ctx, /no tts/.test(e?.message || "") ? "Home Assistant har ingen tekst-til-tale" : "Beskeden kunne ikke siges");
      return false;
    }
  };
  return [
    { k: "say", icon: IC.vol, color: "#8B6CFF", title: `Sig “${cap(text)}”`, sub: sel.length ? names : "Vælg en højttaler", run },
    {
      k: "sayspk", icon: IC.vol, color: "rgba(255,255,255,.14)", title: "Sig det i", sub: `${sel.length} af ${spks.length} højttalere`, passive: true, run: () => false,
      chips: [
        { t: "Alle", on: sel.length === spks.length, run: () => ((S.say.sel = new Set(sel.length === spks.length ? [] : spks.map((z) => z.id))), false) },
        ...spks.slice(0, 16).map((z) => ({ t: z.name, on: S.say.sel.has(z.id), run: () => (S.say.sel.has(z.id) ? S.say.sel.delete(z.id) : S.say.sel.add(z.id), false) })),
      ],
    },
  ];
}

function musicRows(ctx, p, spk, spks, room) {
  const out = [];
  if (p.V.stop || p.has(/(^| )pause( |$)/)) {
    const playing = spks.find((z) => z.state === "playing") || spk;
    out.push({ k: "mpause", icon: IC.pause, color: "#1DB954", title: `Sæt ${playing.name} på pause`, sub: playing.title ? `Spiller ${playing.title}` : "Spiller ikke noget lige nu", say: "pause musikken", run: () => call(ctx, "media_player", "media_pause", { entity_id: playing.id }, `${playing.name} er sat på pause`) });
    return out;
  }
  if (p.has(/næste/)) out.push({ k: "mnext", icon: IC.next, color: "#1DB954", title: "Næste nummer", sub: spk.name, say: "næste nummer", run: () => call(ctx, "media_player", "media_next_track", { entity_id: spk.id }, "Næste nummer", false) });
  if (p.has(/højere|skru op/)) out.push({ k: "mup", icon: IC.vol, color: "#1DB954", title: `Skru op i ${spk.name}`, sub: "Lydstyrke", say: "skru op for musikken", run: () => call(ctx, "media_player", "volume_up", { entity_id: spk.id }, `Højere i ${spk.name}`, false) });
  if (p.has(/lavere|skru ned/)) out.push({ k: "mdown", icon: IC.vol, color: "#1DB954", title: `Skru ned i ${spk.name}`, sub: "Lydstyrke", say: "skru ned for musikken", run: () => call(ctx, "media_player", "volume_down", { entity_id: spk.id }, `Lavere i ${spk.name}`, false) });
  const words = p.w.filter((x) => !/^(spil|afspil|play|hør|musik|musikken|noget|i|på|med|lidt|sæt|sang|sangen|playliste|spotify|næste|nummer|højere|lavere|skru|op|ned|for)$/.test(x) && !(room && room.stems.some((st) => x.startsWith(st))) && !stemsOf(spk.name).some((st) => x.startsWith(st)));
  const text = words.join(" ");
  if (text.length >= 2) {
    spotify(ctx, text);
    const R = S.sp.q === text ? S.sp.hits : null;
    const items = R ? [...(R.library?.playlists || []), ...(R.playlists || []).slice(0, 3), ...(R.tracks || []).slice(0, 2), ...(R.artists || []).slice(0, 1), ...(R.albums || []).slice(0, 1)].slice(0, 5) : [];
    const kinds = { playlist: "Playliste", track: "Sang", album: "Album", artist: "Kunstner", show: "Podcast" };
    items.forEach((it, i) => out.push({ k: `sp${i}`, art: it.image ? `<img src="${esc(it.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : "", icon: IC.music, color: "#1DB954", title: it.name, sub: `${kinds[it.kind] || ""}${it.sub ? ` · ${it.sub}` : ""} · ${spk.name}`, say: `spil ${text}${room ? ` i ${room.def.toLowerCase()}` : ""}`, run: () => playIt(ctx, spk, it) }));
    if (S.sp.busy && S.sp.q === text && !items.length) out.push({ k: "spbusy", icon: IC.search, color: "rgba(29,185,84,.5)", title: "Søger på Spotify …", sub: text, info: true, run: () => false });
    if (S.sp.acc === null) out.push({ k: "spnone", icon: IC.music, color: "rgba(255,255,255,.16)", title: "Ingen Spotify-konto", sub: "Sæt Spotify op i Home Assistant", info: true, run: () => false });
  }
  if (spks.length > 1) out.push({ k: "spk", icon: IC.music, color: "rgba(255,255,255,.14)", title: "Afspil i", sub: `${spk.name}${spk.state === "playing" && spk.title ? ` · spiller ${spk.title}` : ""}`, passive: true, run: () => false, chips: spks.slice(0, 8).map((z) => ({ t: z.name, on: z.id === spk.id, run: () => (quickPick(z.id), false) })) });
  return out;
}
function carRows(ctx, c, p) {
  const out = [], cl = climateOf(c), now = c.settings?.mode === "charge_now";
  if (!p.has(/klima/)) out.push({ k: `cn${c.key}`, icon: IC.bolt, color: "#2CC4B8", title: now ? `${c.name} følger planen igen` : `Lad ${c.name} nu`, sub: c.charging ? "Lader nu" : c.connected ? "Sat til" : "Ikke sat til", say: `lad ${N(c.name)} nu`, run: () => setCar(ctx, c, { mode: now ? "smart" : "charge_now" }).then((ok) => ok && toastOnly(ctx, now ? `${c.name} lader smart igen` : `${c.name} lader nu`)) });
  if (cl && c.vehicleId && !p.has(/(^| )(lad|lade|ladning)( |$)/)) out.push({ k: `cc${c.key}`, icon: IC.fan, spin: cl.on, color: "#FF9F5A", title: cl.on ? `Stop klima i ${c.name}` : `Klima i ${c.name}`, sub: cl.on ? `Kører · ${cl.temp}°` : `${cl.temp}°`, say: `klima i ${N(c.name)}`, run: () => climate(ctx, c, !cl.on) });
  return out;
}
const cleanItem = (name) => {
  let s = String(name || "").replace(/\s*(?:land\/)?kl\.:?\s*(?:se varen|\d)/gi, "").replace(/\s*rema 1000/gi, "").replace(/\s+,/g, ",");
  s = s.replace(/(\d),(\d)/g, "$1\u0001$2").split(",")[0].replace(/\u0001/g, ",").trim().toLowerCase();
  return cap(s);
};

/* ------------------------------------------------------------------ searches that answer later */
function spotify(ctx, text) {
  if (S.sp.q === text && (S.sp.hits || S.sp.busy)) return;
  S.sp.q = text;
  S.sp.hits = null;
  S.sp.busy = true;
  clearTimeout(S.sp.t);
  S.sp.t = setTimeout(async () => {
    try {
      if (S.sp.acc === undefined) {
        const r = await ctx.hass.callWS({ type: "hverdagsro/spotify/accounts" });
        S.sp.acc = (r?.accounts || []).find((a) => !a.error)?.id || null;
      }
      if (S.sp.acc && S.sp.q === text) {
        const res = await ctx.hass.callWS({ type: "hverdagsro/spotify/search", account: S.sp.acc, query: text });
        if (S.sp.q === text) S.sp.hits = res;
      }
    } catch (err) {
      if (S.sp.q === text) S.sp.hits = {};
    }
    if (S.sp.q === text) S.sp.busy = false;
    S.repaint?.();
  }, 320);
}
function groceries(ctx, word) {
  if (word.length < 2 || (S.gr.q === word && (S.gr.hits || S.gr.busy))) return;
  S.gr.q = word;
  S.gr.hits = null;
  S.gr.busy = true;
  clearTimeout(S.gr.t);
  S.gr.t = setTimeout(async () => {
    try {
      const found = await mrWs(ctx, "middagsro/search", { query: word });
      if (S.gr.q === word) S.gr.hits = Array.isArray(found) ? found : [];
    } catch (err) {
      if (S.gr.q === word) S.gr.hits = [];
    }
    if (S.gr.q === word) S.gr.busy = false;
    S.repaint?.();
  }, 280);
}

/* ------------------------------------------------------------------ doing it */
function toastIn(el, text, undo) {
  const box = el?.querySelector(".qs-toast");
  if (!box) return;
  S.undo = undo || null;
  box.innerHTML = `${ico("M5 12l5 5 9-10")}<span>${esc(text)}</span>${undo ? `<button data-qs="undo">Fortryd</button>` : ""}`;
  box.classList.remove("on");
  void box.offsetWidth;
  box.classList.add("on");
  clearTimeout(S.toastT);
  S.toastT = setTimeout(() => box.classList.remove("on"), 3400);
}
function toastOnly(ctx, text, undo) {
  if (S.el?.querySelector(".qs")) toastIn(S.el, text, undo);
  else ctx.toast(text);
  return true;
}
async function call(ctx, domain, service, data, msg, close = true) {
  const ok = await ctx.call(domain, service, data);
  if (ok && msg) toastOnly(ctx, msg);
  return ok && close;
}
async function setLights(ctx, ids, on, level, msg, close = true) {
  const before = ids.map((id) => [id, ctx.hass.states[id]?.state === "on", bri(ctx, id)]);
  const lights = ids.filter((id) => id.startsWith("light.")), other = ids.filter((id) => !id.startsWith("light."));
  let ok = true;
  if (lights.length) ok = await ctx.call("light", on ? "turn_on" : "turn_off", { entity_id: lights, ...(on && level ? { brightness_pct: level } : {}) });
  if (other.length) ok = (await ctx.call("homeassistant", on ? "turn_on" : "turn_off", { entity_id: other })) && ok;
  if (ok) {
    toastOnly(ctx, msg, async () => {
      for (const [id, was, b] of before) {
        const dom = id.startsWith("light.") ? "light" : "homeassistant";
        await ctx.call(dom, was ? "turn_on" : "turn_off", { entity_id: id, ...(was && dom === "light" && b ? { brightness_pct: b } : {}) });
      }
    });
  }
  return ok && close;
}
async function climate(ctx, c, on) {
  const cl = climateOf(c);
  try {
    await ctx.hass.callWS({ type: `${evDomain(ctx)}/vehicle_climate`, vehicle_id: c.vehicleId, on, ...(on ? { temperature: cl?.temp } : {}) });
    toastOnly(ctx, on ? `Klimaet i ${c.name} starter` : `Klimaet i ${c.name} stopper`);
    return true;
  } catch (err) {
    toastOnly(ctx, String(err?.message || err));
    return false;
  }
}
async function playIt(ctx, spk, it) {
  if (!S.sp.acc) return false;
  quickPick(spk.id);
  return quickPlay(ctx, spk.id, S.sp.acc, it);
}
async function book(ctx, amount) {
  try {
    await mrWs(ctx, "middagsro/purchases/add", { amount, store: mrStore(), date: localToday() });
    // On the receipt right away; the next load has it for real.
    const b = S.mr?.budget;
    if (b) {
      b.purchases = [{ id: `new-${Date.now()}`, date: localToday(), amount, store: mrStore(), note: "Kontéret her" }, ...(b.purchases || [])];
      if (b.week) {
        b.week.spent = Number(b.week.spent || 0) + amount;
        b.week.remaining = Number(b.week.remaining || 0) - amount;
      }
      S.fresh = b.purchases[0].id;
    }
    toastOnly(ctx, `${kr(amount, amount % 1 ? 2 : 0)} er konteret på uge ${S.mr?.budget?.week?.week ?? ""}`);
    setTimeout(() => mrLoad(ctx, () => S.repaint?.(), true), 1500);
    return true;
  } catch (err) {
    toastOnly(ctx, String(err?.message || err));
    return false;
  }
}
async function addItem(ctx, h, qty) {
  const label = cleanItem(h.name);
  try {
    if (!mrRema()) {
      const shop = (ctx.data.settings.todo || []).find((id) => /indk|shop|handle|grocer/i.test(`${id} ${ctx.name(id)}`));
      if (shop) await ctx.call("todo", "add_item", { entity_id: shop, item: qty > 1 ? `${qty}× ${h.name}` : h.name });
    } else await mrWs(ctx, "middagsro/list/add", { product_id: Number(h.id), amount: qty, ...(h.entry_id ? { entry_id: h.entry_id } : {}) });
    if (S.mr?.rema_list) S.mr.rema_list.items = [...(S.mr.rema_list.items || []), { name: h.name, amount: qty, bought: false }];
    toastOnly(ctx, `${qty > 1 ? `${qty}× ` : ""}${label} er på ${mrRema() ? "REMA-listen" : "listen"}`);
    return true;
  } catch (err) {
    toastOnly(ctx, String(err?.message || err));
    return false;
  }
}
async function freeText(ctx, name) {
  try {
    await mrWs(ctx, "middagsro/plan/add", { plan_id: S.mr.latest_plan.id, name, part: "main" });
    toastOnly(ctx, `${cap(name)} er på madplanens liste`);
    return true;
  } catch (err) {
    toastOnly(ctx, String(err?.message || err));
    return false;
  }
}

/* ------------------------------------------------------------------ the sentences the field can finish */
function phrases(ctx, X) {
  const out = usualNow(ctx).map(([k]) => k);
  X.rooms.forEach((r) => out.push(`sluk lyset i ${r.def.toLowerCase()}`, `tænd lyset i ${r.def.toLowerCase()}`, `dæmp ${r.def.toLowerCase()} til 30 %`));
  X.ports.forEach((g) => out.push(`luk ${N(g.name)}`, `åbn ${N(g.name)}`));
  if (X.locks.length) out.push("lås bilerne", ...X.locks.map((l) => `lås ${N(l.name)}`));
  X.devices.forEach((d) => out.push(d.ent.startsWith("vacuum.") ? `start ${N(d.name)}` : d.ent.startsWith("fan.") ? `sluk ${N(d.name)}` : `tænd ${N(d.name)}`));
  X.speakers.slice(0, 4).forEach((z) => out.push(`spil julemusik i ${N(z.name)}`));
  out.push("pause musikken", "næste nummer", "sluk alt lys", "slå alarmen til");
  if (ctx.isParent) out.push("sig aftensmaden er klar", ...X.rooms.slice(0, 3).map((r) => `sig maden er klar i ${r.def.toLowerCase()}`));
  X.cars.forEach((c) => out.push(`lad ${N(c.name)} nu`, `klima i ${N(c.name)}`));
  X.routines.forEach((r) => r.id !== "alarm" && out.push(N(r.label)));
  return [...new Set(out)];
}
function ghostOf(ctx, X, q) {
  const ql = q.toLowerCase();
  if (ql.trim().length < 2 || ql.length > 34) return "";
  const f = phrases(ctx, X).find((x) => x.startsWith(ql) && x.length > ql.length);
  return f ? f.slice(ql.length) : "";
}
function hintsOf(ctx, X) {
  const h = [];
  const r = X.rooms.find((x) => x.lamps.some((id) => ctx.hass.states[id]?.state === "on")) || X.rooms[0];
  if (r) h.push(`Dæmp ${r.def} til 30 %`);
  if (X.ports[0]) h.push(`Luk ${X.ports[0].name.toLowerCase()}`);
  if (X.speakers[0]) h.push(`Spil julemusik i ${X.speakers[0].name}`);
  const dev = X.devices.find((d) => d.kind === "hood") || X.devices[0];
  if (dev) h.push(`${dev.ent.startsWith("vacuum.") ? "Start" : "Sluk"} ${dev.name.toLowerCase()}`);
  if (X.mr) h.push("250 kr – kontér", "2 mælk");
  if (X.cars[0]) h.push(`Lad ${X.cars[0].name} nu`);
  if (X.locks.length) h.push("Lås bilerne");
  if (!h.length) X.routines.slice(0, 3).forEach((x) => h.push(x.label));
  if (!h.length) h.push("Skriv et rum, en lampe eller en rutine");
  while (h.length < 8) h.push(...h.slice(0, 8 - h.length));
  return h.slice(0, 8);
}

/* What is on offer when the field is tapped: what the member usually does now, then what fits the moment. */
function suggestions(ctx, X) {
  const out = [], seen = new Set();
  const take = (q, why) => {
    if (out.length >= 6) return;
    const r = results(ctx, q, X).rows.find((x) => !x.info && !x.passive);
    if (!r || seen.has(r.k)) return;
    seen.add(r.k);
    out.push({ ...r, sub: why, chips: null, slider: null, tog: false, passive: false });
  };
  const usual = usualNow(ctx), h = new Date().getHours();
  usual.forEach(([k, n]) => take(k, `Ofte omkring kl. ${String(h).padStart(2, "0")} · ${n} ${n === 1 ? "gang" : "gange"}`));
  const lit = X.rooms.map((r) => [r, r.lamps.filter((id) => ctx.hass.states[id]?.state === "on").length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  if (h >= 18 || h < 2) lit.slice(0, 2).forEach(([r, n]) => take(`sluk lyset i ${r.def}`, `${n} ${n === 1 ? "lampe" : "lamper"} tændt`));
  X.ports.forEach((g) => ctx.hass.states[g.ent]?.state === "open" && take(`luk ${N(g.name)}`, "Står åben"));
  X.speakers.forEach((z) => z.state === "playing" && take("pause musikken", `Spiller ${z.title || ""} i ${z.name}`));
  X.cars.forEach((c) => c.connected && c.soc != null && c.soc < 40 && take(`lad ${N(c.name)} nu`, `${c.soc} % · sat til`));
  X.routines.filter((r) => r.id !== "alarm").slice(0, 2).forEach((r) => take(N(r.label), `Rutine · ${r.sub}`));
  return { rows: out, usual: usual.length > 0 };
}

/* ------------------------------------------------------------------ drawing */
function gauge(c) {
  if (c.soc == null) return `<span class="qs-g none">?</span>`;
  const soc = clamp(Number(c.soc), 0, 100), target = clamp(Number(c.target ?? soc), 0, 100), to = Math.max(soc, target);
  const R = 25, ring = 2 * Math.PI * R, lvl = 48 - 0.38 * soc, ty = 48 - 0.38 * target, live = !!c.charging || c.settings?.mode === "charge_now", A = live ? 2.2 : 1.4, W = 24;
  const wv = (top, a, ph) => {
    let d = `M${-W + ph} ${f1(top)}`;
    for (let x = -W + ph; x < 58 + W; x += W) d += ` q${W / 4} ${-a} ${W / 2} 0 t${W / 2} 0`;
    return d;
  };
  const ga = (target / 100) * 2 * Math.PI - Math.PI / 2, id = `qg-${String(c.key).replace(/[^a-z0-9_-]/gi, "")}`;
  return `<span class="qs-g"><svg width="56" height="56" viewBox="0 0 58 58" aria-hidden="true">
    <defs><clipPath id="${id}"><circle cx="29" cy="29" r="19"/></clipPath></defs>
    <circle cx="29" cy="29" r="25" class="trk"/>
    ${to > soc + 0.5 ? `<circle cx="29" cy="29" r="25" class="plan" stroke-dasharray="${f1((ring * (to - soc)) / 100)} ${f1(ring)}" stroke-dashoffset="${f1((-ring * soc) / 100)}" transform="rotate(-90 29 29)"/>` : ""}
    <circle cx="29" cy="29" r="25" class="now" stroke-dasharray="${f1((ring * soc) / 100)} ${f1(ring)}" transform="rotate(-90 29 29)"/>
    <line x1="${f1(29 + 21.5 * Math.cos(ga))}" y1="${f1(29 + 21.5 * Math.sin(ga))}" x2="${f1(29 + 28.5 * Math.cos(ga))}" y2="${f1(29 + 28.5 * Math.sin(ga))}" class="goal"/>
    <circle cx="29" cy="29" r="19" class="cup"/>
    <g clip-path="url(#${id})">${target > soc + 0.5 ? `<rect x="0" y="${f1(ty)}" width="58" height="58" class="ghost"/>` : ""}<g class="wb"><path d="${wv(lvl - 1, A * 0.8, 8)} V60 H${-W + 8} Z" class="back"/></g><g class="wf${live ? " live" : ""}"><path d="${wv(lvl, A, 0)} V60 H${-W} Z" class="body"/><path d="${wv(lvl, A, 0)}" class="line"/></g></g>
  </svg><b class="qs-pct${soc >= 99.5 ? " full" : ""}">${Math.round(soc)}</b></span>`;
}
function carCard(ctx, c) {
  const cl = climateOf(c), now = c.settings?.mode === "charge_now";
  const ready = c.deadline ? hm(c.deadline) : c.settings?.use_ready_by && c.settings?.ready_by ? String(c.settings.ready_by).slice(0, 5).replace(":", ".") : "";
  const status = c.charging ? "Lader nu" : cl?.on ? `Klima kører · ${cl.temp}°` : c.connected ? "Sat til" : c.home === false ? "Ude" : "Ikke sat til";
  const cls = cl?.on ? " clim" : now || c.charging ? " live" : "";
  return `<div class="qs-car${cls}" style="--cc:${esc(c.color)}">
    <button class="qs-carhead" data-qs="car" data-id="${esc(c.key)}" aria-label="${esc(`Åbn ${c.name}`)}">${gauge(c)}
      <span class="qs-ct"><b>${esc(c.name)}</b><small>${esc(status)}</small><small>${ready ? `Klar <b>${esc(ready)}</b>${c.target != null ? " · " : ""}` : ""}${c.target != null ? `${Math.round(c.target)} %` : ""}</small></span></button>
    <div class="qs-cacts" style="--n:${cl && c.vehicleId ? 3 : 2}">
      <button data-qs="charge" data-id="${esc(c.key)}" aria-pressed="${now}" class="${now ? "on chg" : ""}">${ico(IC.bolt)}<span>${esc(c.charging && !now ? "Lader" : now ? "Lader nu" : "Lad nu")}</span></button>
      ${cl && c.vehicleId ? `<button data-qs="climate" data-id="${esc(c.key)}" aria-pressed="${!!cl.on}" class="${cl.on ? "on clim" : ""}">${ico(IC.fan, cl.on ? "spin" : "")}<span>${esc(cl.on ? `${cl.temp}°` : "Klima")}</span></button>` : ""}
      <button data-qs="ready" data-id="${esc(c.key)}">${ico(IC.clock)}<span>${esc(ready || "Klar kl.")}</span></button>
    </div></div>`;
}

function receipt() {
  const st = S.mr;
  if (!st) return `<div class="qs-rcpt wait"><div class="paper"><div class="hd"><b class="brand">MIDDAGSRO</b></div><div class="ln soft"><span>Henter ugen …</span><span></span></div></div></div>`;
  const wk = st.budget?.week, tonight = mrTonight(), n = mrOnList();
  const M = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
  const span = (a, b) => {
    const x = new Date(`${a}T12:00`), y = new Date(`${b}T12:00`);
    return x.getMonth() === y.getMonth() ? `${x.getDate()}.–${y.getDate()}. ${M[y.getMonth()]}` : `${x.getDate()}. ${M[x.getMonth()]}–${y.getDate()}. ${M[y.getMonth()]}`;
  };
  const days = ["Søn", "Man", "Tir", "Ons", "Tor", "Fre", "Lør"];
  const buys = wk ? (st.budget?.purchases || []).filter((p) => p.date >= wk.start && p.date <= wk.end).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) : [];
  const shown = buys.slice(-5), older = buys.slice(0, -5);
  const avail = wk ? Number(wk.available ?? wk.budget ?? 0) : 0, spent = wk ? Number(wk.spent || 0) : 0, left = wk ? Number(wk.remaining ?? avail - spent) : 0;
  const pct = avail ? Math.min(100, (spent / avail) * 100) : 0;
  const bar = Array.from({ length: 34 }, (_, i) => `<i style="width:${[1, 2, 1, 3, 1, 1, 2, 1, 3, 2][(i * 7) % 10]}px"></i>`).join("");
  const line = (p) => {
    const d = new Date(`${p.date}T12:00`);
    return `<div class="ln${p.id === S.fresh ? " fresh" : ""}"><span>${days[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1} · ${esc(storeName(p))}</span><span>−${fmt(p.amount, 2)}</span></div>`;
  };
  return `<div class="qs-rcpt">
    <div class="paper">
      <div class="hd"><b class="brand">MIDDAGSRO</b>${wk ? `<span>UGE ${esc(wk.week)} · ${esc(span(wk.start, wk.end).toUpperCase())}</span>` : ""}</div>
      ${wk ? `<hr>
      <div class="ln"><span>Ugens budget</span><span>${fmt(avail, 2)}</span></div>
      ${older.length ? `<div class="ln soft"><span>${older.length} tidligere køb</span><span>−${fmt(older.reduce((a, p) => a + Number(p.amount || 0), 0), 2)}</span></div>` : ""}
      ${shown.map(line).join("")}
      ${!buys.length ? `<div class="ln soft"><span>Ingen køb endnu</span><span></span></div>` : ""}
      <div class="used"><i style="width:${pct.toFixed(1)}%;background:${spent > avail ? "#D63A2F" : pct > 70 ? "#E9A23B" : "#0E9F6E"}"></i></div>
      <div class="tot"><b>${left >= 0 ? "TILBAGE" : "OVER"}</b><b class="${left >= 0 ? "good" : "bad"}">${kr(Math.abs(left), 2)}</b></div>
      <div class="ln soft"><span>${left >= 0 && wk.days_left ? `≈ ${kr(left / Math.max(1, wk.days_left))} pr. dag` : left < 0 ? "Over budget" : ""}</span><span>${wk.days_left ? `${wk.days_left} ${wk.days_left === 1 ? "dag" : "dage"} tilbage` : ""}</span></div>` : ""}
      <hr>
      ${tonight ? `<button class="ln go" data-qs="mr-plan"><span>I aften</span><b>${esc(tonight)} ›</b></button>` : ""}
      <button class="ln go" data-qs="mr-list"><span>På ${mrRema() ? "REMA-listen" : "listen"}</span><b>${n} ${n === 1 ? "vare" : "varer"} ›</b></button>
      <div class="bar" aria-hidden="true">${bar}</div>
    </div>
    <svg class="zig" viewBox="0 0 360 9" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0 H360 V1${Array.from({ length: 30 }, (_, i) => ` L${354 - i * 12} 9 L${348 - i * 12} 1`).join("")} Z"/></svg>
  </div>`;
}

const TILE_ART = {
  alarm: `<span class="pulse"></span><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z" fill="rgba(255,255,255,.18)" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M9 12l2 2 4-4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  moon: `<svg viewBox="0 0 34 34" width="34" height="34" aria-hidden="true"><path d="M24 21A10 10 0 1 1 13 8a8 8 0 0 0 11 13z" fill="#FFE7A3"/><path class="tw" d="M27 6l1 2 2 1-2 1-1 2-1-2-2-1 2-1z" fill="#fff" style="transform-origin:27px 9px"/><circle class="tw t2" cx="30" cy="16" r="1.4" fill="#fff" style="transform-origin:30px 16px"/><circle class="tw t3" cx="21" cy="4" r="1.2" fill="#fff" style="transform-origin:21px 4px"/></svg>`,
  coffee: `<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><path class="steam" d="M12 10c-1.5-2 1.5-3 0-5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path class="steam s2" d="M16 10c-1.5-2 1.5-3 0-5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path class="steam s3" d="M20 10c-1.5-2 1.5-3 0-5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path d="M7 13h17v5a6 6 0 0 1-6 6h-5a6 6 0 0 1-6-6z" fill="#fff"/><path d="M24 15h1.5a3 3 0 0 1 0 6H23" fill="none" stroke="#fff" stroke-width="2"/></svg>`,
  tv: `<svg class="glow" viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><rect x="2.5" y="4.5" width="19" height="15" rx="4" fill="rgba(255,255,255,.2)" stroke="#fff" stroke-width="1.8"/><path d="M10 9v6l5-3z" fill="#fff"/></svg>`,
  sunrise: `<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><g class="rays" style="transform-origin:16px 20px"><path d="M16 6v3M7 11l2 2M25 11l-2 2M4 20h3M25 20h3" stroke="#FFE7A3" stroke-width="2" stroke-linecap="round"/></g><path d="M9 20a7 7 0 0 1 14 0z" fill="#FFD27A"/><path d="M5 24h22" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`,
  bulb: `<svg class="glow" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z" fill="#FFE7A3"/><path d="M9 18h6M10 21h4" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`,
  homeout: `<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><path d="M5 15 14 7l9 8v11H5z" fill="rgba(255,255,255,.2)" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path class="walk" d="M20 21h9m-3-3 3 3-3 3" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  homein: `<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><path d="M9 15 18 7l9 8v11H9z" fill="rgba(255,255,255,.2)" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path class="walk in" d="M3 21h10m-3-3 3 3-3 3" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};
function tileArt(r) {
  const i = r.icon || "";
  if (r.id === "alarm" || /shield|unlock/.test(i)) return TILE_ART.alarm;
  if (/moon|sleep|bed|night/.test(i)) return TILE_ART.moon;
  if (/coffee|cup/.test(i)) return TILE_ART.coffee;
  if (/tv|film|play|movie/.test(i)) return TILE_ART.tv;
  if (/sunrise|sun/.test(i)) return TILE_ART.sunrise;
  if (/bulb|light/.test(i)) return TILE_ART.bulb;
  if (i === "homeout") return TILE_ART.homeout;
  if (i === "homein") return TILE_ART.homein;
  return `<span class="float">${svg(i || "star")}</span>`;
}
const tile = (r) => `<button class="qs-tile${r.armed ? " armed" : ""}" data-qs="run" data-id="${esc(r.id)}" style="--qc:${esc(r.color)}"><span class="art">${tileArt(r)}${r.badge ? `<span class="qa-badge">${r.badge}</span>` : ""}</span><b>${esc(r.label)}</b><small>${esc(r.sub)}</small></button>`;

function rowHtml(r, i) {
  const armed = S.arm === r.k;
  return `<div class="qs-r${r.enter ? " sel" : ""}${armed ? " armed" : ""}${r.info ? " info" : ""}" style="--qc:${esc(r.color)};--d:${i * 35}ms">
    <button class="qs-rb" data-qs="row" data-i="${i}"${r.info ? " disabled" : ""}>
      <span class="qs-ri${r.art ? " pic" : ""}">${r.art || ico(r.icon || IC.plus, r.spin ? "spin" : "")}</span>
      <span class="qs-rt"><b>${esc(r.title)}</b><small>${esc(armed ? `Tryk igen for at ${r.confirm || "bekræfte"}` : r.sub || "")}</small></span>
      ${r.enter && !armed ? "<kbd>Enter</kbd>" : r.tog ? `<span class="qs-tog${r.on ? " on" : ""}"><i></i></span>` : ""}
    </button>
    ${r.slider ? `<div class="qs-sl"><input type="range" min="1" max="100" value="${Math.round(r.slider.val)}" data-qs-range="${i}" aria-label="${esc(`Lysstyrke · ${r.slider.label}`)}"><b>${Math.round(r.slider.val)} %</b></div>` : ""}
    ${r.chips ? `<div class="qs-chips">${r.chips.map((c, j) => `<button data-qs="chip" data-i="${i}" data-j="${j}" class="${c.on ? "on" : ""}">${esc(c.t)}</button>`).join("")}</div>` : ""}
  </div>`;
}

/* ------------------------------------------------------------------ the sheet */
export function qsShell(ctx) {
  const d = new Date(), days = ["SØNDAG", "MANDAG", "TIRSDAG", "ONSDAG", "TORSDAG", "FREDAG", "LØRDAG"];
  return `<div class="qs-scrim" data-fab-close></div>
    <section class="qs" role="dialog" aria-modal="true" aria-label="Hurtigt">
      <div class="qs-top" data-qs-drag><span class="qs-grab" aria-hidden="true"></span>
        <div class="qs-title"><div><small>${days[d.getDay()]} · ${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}</small><h2>${esc(ctx.me?.name ? `Hurtigt, ${ctx.me.name.split(" ")[0]}` : "Hurtigt")}</h2></div>
        <button class="qs-x" data-fab-close aria-label="Luk">${ico("M6 6l12 12M18 6L6 18")}</button></div></div>
      <div class="qs-body" id="qs-body"></div>
      <div class="qs-toast" role="status"></div>
      <form class="qs-bar" id="qs-bar" autocomplete="off">
        <span class="qs-lead">${ico(IC.spark)}</span>
        <span class="qs-in"><span class="qs-ghost" aria-hidden="true"><span class="typed"></span><span class="rest"></span></span><span class="qs-hints" aria-hidden="true"></span>
          <input id="qs-q" enterkeyhint="go" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder=" " aria-label="Lys, apparat, musik, vare eller beløb"></span>
        <button type="button" class="qs-tab" data-qs="accept" aria-label="Brug forslaget" hidden>Tab ↹</button>
        <button type="button" class="qs-clear" data-qs="clear" aria-label="Ryd" hidden>${ico("M6 6l12 12M18 6L6 18")}</button>
      </form>
    </section>`;
}

function world(ctx, routines) {
  const cars = qsCars(ctx);
  let speakers = [], zone = null;
  try {
    speakers = quickSpeakers(ctx);
    zone = quickZone(ctx);
  } catch (err) {
    speakers = [];
  }
  const al = routines.find((r) => r.id === "alarm");
  return {
    rooms: rooms(ctx), ports: ctx.isParent ? ports(ctx) : [], locks: ctx.isParent ? locks(ctx, cars) : [], devices: ctx.isParent ? devices(ctx) : [], speakers, zone, cars, routines,
    alarm: al ? { state: al.armed ? "armed" : "disarmed", label: al.sub } : null, mr: qsMiddagsro(ctx), runRoutine: S.runRoutine || (() => {}),
  };
}

export function qsPaint(ctx, el, routines, force = false) {
  const body = el.querySelector("#qs-body");
  if (!body) return;
  S.el = el;
  if (!force && Date.now() < S.hold) return;
  const X = world(ctx, routines);
  const q = S.q, typing = !!q.trim();
  let html = "";
  S.rows = [];
  if (typing) {
    const { rows, p, room } = results(ctx, q, X);
    const chips = chipsFor(p, room);
    let first = true;
    rows.forEach((r) => {
      r.enter = first && !r.passive && !r.info && !!r.run;
      if (r.enter) first = false;
    });
    S.rows = rows;
    html = `${chips.length ? `<div class="qs-got"><span>Forstået</span>${chips.map((c, i) => `<i style="--d:${i * 40}ms" class="${i === 0 ? "v" : ""}">${esc(c)}</i>`).join("")}</div>` : ""}${rows.length ? `<div class="qs-rows">${rows.map(rowHtml).join("")}</div>` : `<p class="qs-empty">Det forstod jeg ikke helt. Prøv fx “${esc(hintsOf(ctx, X)[0])}”.</p>`}`;
  } else if (S.focus) {
    const { rows, usual } = suggestions(ctx, X);
    rows.forEach((r, i) => (r.enter = i === 0));
    S.rows = rows;
    const h = new Date().getHours();
    html = rows.length ? `<div class="qs-h"><h3>${usual ? `Ofte nu · ${String(h).padStart(2, "0")}–${String((h + 2) % 24).padStart(2, "0")}` : "Forslag lige nu"}</h3><span>${usual ? "efter hvad du plejer" : "skriv, eller tryk"}</span></div><div class="qs-rows">${rows.map(rowHtml).join("")}</div>` : "";
  } else {
    const out = [];
    if (X.cars.length) out.push(`<section class="qs-sec"><div class="qs-h"><h3>Bilerne</h3><button class="qs-link" data-qs="evp">EV Planner ›</button></div><div class="qs-cars">${X.cars.map((c) => carCard(ctx, c)).join("")}</div></section>`);
    if (X.mr) out.push(`<section class="qs-sec"><div class="qs-h"><h3>Middagsro</h3><button class="qs-link" data-qs="mr-econ">Økonomi ›</button></div>${receipt()}</section>`);
    if (routines.length) out.push(`<section class="qs-sec"><div class="qs-h"><h3>Hverdagsro</h3><button class="qs-link" data-fab-edit>Tilpas ›</button></div><div class="qs-tiles">${routines.map(tile).join("")}</div></section>`);
    html = out.join("");
  }
  // The field: the rest of the likely sentence, or the examples.
  const ghost = typing ? ghostOf(ctx, X, q) : "";
  S.ghost = ghost;
  const g = el.querySelector(".qs-ghost");
  if (g) {
    g.querySelector(".typed").textContent = q;
    g.querySelector(".rest").textContent = ghost;
  }
  const hintsEl = el.querySelector(".qs-hints");
  if (hintsEl) {
    const hints = S.focus ? [] : hintsOf(ctx, X), sig = hints.join("|");
    if (hintsEl.dataset.sig !== sig) {
      hintsEl.dataset.sig = sig;
      hintsEl.innerHTML = hints.map((h, i) => `<i style="--i:${i}">${esc(h)}</i>`).join("");
    }
    hintsEl.classList.toggle("off", typing);
    el.querySelector(".qs-in")?.classList.toggle("focus", S.focus && !typing);
  }
  const tab = el.querySelector(".qs-tab"), clr = el.querySelector(".qs-clear"), lead = el.querySelector(".qs-lead");
  if (tab) tab.hidden = !ghost;
  if (clr) clr.hidden = !q;
  if (lead) lead.innerHTML = ico(!typing ? IC.spark : parse(q).amount ? IC.coin : IC.search);

  const mode = typing ? "q" : S.focus ? "f" : "r";
  if (!force && html === S.body && body.dataset.mode === mode) return;
  const atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 40;
  const fresh = body.dataset.mode !== mode;
  S.body = html;
  body.dataset.mode = mode;
  body.innerHTML = `<div class="qs-fill"></div>${html}`;
  // It starts from the bottom: what is next to the field is in view; the rest is a scroll up.
  if (fresh || atEnd) body.scrollTop = body.scrollHeight;
}

export function qsOpened(ctx, el, repaint, runRoutine) {
  Object.assign(S, { q: "", focus: false, body: "", arm: null, fresh: null, repaint, runRoutine, el });
  mrLoad(ctx, repaint);
  const vv = window.visualViewport;
  if (vv && !el._qsVV) {
    el._qsVV = () => el.style.setProperty("--kb", `${Math.max(0, innerHeight - vv.height - vv.offsetTop)}px`);
    vv.addEventListener("resize", el._qsVV);
    vv.addEventListener("scroll", el._qsVV);
  }
}
export function qsClosed(el) {
  const vv = window.visualViewport;
  if (vv && el._qsVV) {
    vv.removeEventListener("resize", el._qsVV);
    vv.removeEventListener("scroll", el._qsVV);
    el._qsVV = null;
  }
  el.style.removeProperty("--kb");
  Object.assign(S, { q: "", focus: false, arm: null, say: { sel: null, key: "" } });
}

export function qsInput(ctx, el, value, repaint) {
  S.q = value;
  S.arm = null;
  repaint();
}

/* Enter: the marked row. */
export function qsGo(ctx, el, api) {
  const r = S.rows.find((x) => x.enter) || S.rows.find((x) => x.confirm && S.arm === x.k);
  if (r) return runRow(ctx, r, el, api);
}

async function runRow(ctx, r, el, api) {
  if (!r?.run) return;
  const res = await r.run();
  if (res && r.say) remember(ctx, r.say);
  if (res === true) {
    const input = el.querySelector("#qs-q");
    if (input) {
      input.value = "";
      input.blur();
    }
    S.q = "";
    S.focus = false;
  }
  api.repaint();
}

export async function qsAct(ctx, b, el, api) {
  const k = b.dataset.qs;
  const car = () => evCars(ctx).find((c) => c.key === b.dataset.id);
  if (k === "row") return runRow(ctx, S.rows[Number(b.dataset.i)], el, api);
  if (k === "chip") {
    const c = S.rows[Number(b.dataset.i)]?.chips?.[Number(b.dataset.j)];
    if (c) await c.run();
    return api.repaint();
  }
  if (k === "undo") {
    const u = S.undo;
    S.undo = null;
    el.querySelector(".qs-toast")?.classList.remove("on");
    if (u) await u();
    return;
  }
  if (k === "accept") return acceptGhost(el, api);
  if (k === "clear") {
    const input = el.querySelector("#qs-q");
    input.value = "";
    S.q = "";
    api.repaint();
    return input.focus();
  }
  if (k === "car" || k === "ready") {
    const c = car();
    api.close();
    if (c) carSheet(ctx, c.key, k === "ready" ? "ready" : "now");
    return;
  }
  if (k === "charge") {
    const c = car();
    if (!c) return;
    const now = c.settings?.mode === "charge_now";
    b.classList.toggle("on", !now);
    b.classList.toggle("chg", !now);
    if (await setCar(ctx, c, { mode: now ? "smart" : "charge_now" })) toastIn(el, now ? `${c.name} følger planen igen` : `${c.name} lader nu`);
    return;
  }
  if (k === "climate") {
    const c = car(), cl = c && climateOf(c);
    if (!c || !cl || !c.vehicleId) return;
    b.classList.toggle("on", !cl.on);
    b.classList.toggle("clim", !cl.on);
    await climate(ctx, c, !cl.on);
    return;
  }
  if (k === "run") {
    const id = b.dataset.id;
    b.classList.add("done");
    setTimeout(() => {
      api.close();
      api.runRoutine(id);
    }, 260);
    return;
  }
  if (k === "evp") {
    api.close();
    history.pushState(null, "", `/${Object.keys(ctx.hass.panels || {}).find((x) => /ev[-_]?planner|ev_household/.test(x)) || "ev-planner"}`);
    return window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }
  if (k === "mr-plan" || k === "mr-list" || k === "mr-econ") {
    api.close();
    if (k === "mr-econ") {
      history.pushState(null, "", `/${mrPanel(ctx.hass)?.key || "middagsro"}/budget`);
      return window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
    }
    return ctx.go(k === "mr-plan" ? "madplan" : "lister");
  }
}

function acceptGhost(el, api) {
  if (!S.ghost) return;
  const input = el.querySelector("#qs-q");
  input.value = S.q + S.ghost;
  S.q = input.value;
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  api.repaint();
}

/* The sheet's own listeners: the field's focus and keys, the brightness sliders, holding still while touched. */
export function qsBind(ctx, el, api) {
  el.addEventListener("focusin", (e) => {
    if (e.target.id !== "qs-q") return;
    clearTimeout(S.blurT);
    if (!S.focus) {
      S.focus = true;
      api.repaint();
    }
  });
  el.addEventListener("focusout", (e) => {
    if (e.target.id !== "qs-q") return;
    S.blurT = setTimeout(() => {
      if (!S.q && S.focus) {
        S.focus = false;
        api.repaint();
      }
    }, 250);
  });
  el.addEventListener("keydown", (e) => {
    if (e.target.id !== "qs-q") return;
    const atEnd = e.target.selectionStart === e.target.value.length;
    if ((e.key === "Tab" || (e.key === "ArrowRight" && atEnd)) && S.ghost) {
      e.preventDefault();
      acceptGhost(el, api);
    }
  });
  el.addEventListener("input", (e) => {
    if (e.target.dataset?.qsRange == null) return;
    S.hold = Date.now() + 1500;
    const lbl = e.target.parentElement?.querySelector("b");
    if (lbl) lbl.textContent = `${e.target.value} %`;
  });
  el.addEventListener("change", (e) => {
    const i = e.target.dataset?.qsRange;
    if (i == null) return;
    const r = S.rows[Number(i)];
    if (!r?.slider) return;
    S.hold = Date.now() + 900;
    setLights(ctx, r.slider.ids, true, Number(e.target.value), `${r.slider.label} står på ${e.target.value} %`, false);
  });
  el.addEventListener("pointerdown", (e) => {
    if (e.target.closest?.("#qs-body")) S.hold = Date.now() + 1200;
  });
}

/* Pull the top of the sheet down to close it. */
export function qsDrag(el, close) {
  let y0 = null, dy = 0;
  const sheet = () => el.querySelector(".qs");
  el.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("[data-qs-drag]") || e.target.closest("button")) return;
    y0 = e.clientY;
    dy = 0;
    sheet()?.classList.add("dragging");
  });
  el.addEventListener("pointermove", (e) => {
    if (y0 == null) return;
    dy = Math.max(0, e.clientY - y0);
    const s = sheet();
    if (s) s.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (y0 == null) return;
    y0 = null;
    const s = sheet();
    s?.classList.remove("dragging");
    if (s) s.style.transform = "";
    if (dy > 90) close();
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
}

export const qsCss = `
.fab.open .fab-btn { opacity: 0; pointer-events: none; transform: scale(.6); }
.qs-scrim { position: fixed; inset: 0; background: rgba(8,10,26,.52); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); z-index: -1; animation: qsfade .25s ease both; }
.qs { position: fixed; left: 0; right: 0; bottom: var(--kb, 0px); margin: 0 auto; width: min(100%, 520px); height: min(92vh, calc(100dvh - var(--kb, 0px) - 12px)); box-sizing: border-box; display: flex; flex-direction: column; color: #fff; background: linear-gradient(180deg,#191B3A 0%,#12142B 26%,#101226 100%); border-radius: 28px 28px 0 0; box-shadow: 0 -24px 70px rgba(0,0,0,.5); padding: 8px 14px calc(14px + env(safe-area-inset-bottom, 0px)); font-family: Inter, var(--font-body, system-ui), sans-serif; animation: qsup .4s cubic-bezier(.2,.9,.3,1.1) both; pointer-events: auto; text-align: left; -webkit-tap-highlight-color: transparent; }
.qs.dragging { transition: none; } .qs:not(.dragging) { transition: transform .25s ease; }
@media (min-width: 700px) { .qs { left: auto; right: 20px; bottom: calc(20px + var(--kb, 0px)); width: 440px; height: min(86vh, 860px); border-radius: 28px; } }
@keyframes qsup { from { transform: translateY(40px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes qsfade { from { opacity: 0; } to { opacity: 1; } }
.qs button { font: inherit; color: inherit; cursor: pointer; }
.qs [hidden] { display: none !important; }
.qs .ic { width: 18px; height: 18px; flex: none; }
.qs-top { touch-action: none; cursor: grab; }
.qs-grab { display: block; width: 40px; height: 5px; border-radius: 3px; background: rgba(255,255,255,.26); margin: 2px auto 8px; }
.qs-title { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 2px 8px; }
.qs-title small { font-size: 11px; letter-spacing: .14em; font-weight: 800; color: rgba(255,255,255,.62); }
.qs-title h2 { margin: 1px 0 0; font: 800 25px/1.1 var(--font-display, inherit); letter-spacing: -.01em; color: #fff; }
.qs-x { width: 44px; height: 44px; border-radius: 22px; border: 0; background: rgba(255,255,255,.08); display: grid; place-items: center; flex: none; }
.qs-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 16px; padding: 2px 3px 12px; margin: 0 -3px; scrollbar-width: none; }
.qs-body::-webkit-scrollbar { display: none; }
.qs-fill { margin-top: auto; }
.qs-sec { display: flex; flex-direction: column; gap: 8px; animation: qsup .42s cubic-bezier(.2,.9,.3,1.15) both; }
.qs-sec:nth-child(3) { animation-delay: 60ms; } .qs-sec:nth-child(4) { animation-delay: 120ms; }
.qs-h { display: flex; justify-content: space-between; align-items: baseline; padding: 0 2px; }
.qs-h h3 { margin: 0; font: 800 15px var(--font-display, inherit); color: #fff; }
.qs-h > span { font-size: 11.5px; color: rgba(255,255,255,.62); }
.qs-link { border: 0; background: none; color: #B9A8FF !important; font-weight: 700; font-size: 12px; padding: 4px 0; }
.qs-cars { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; }
.qs-car { border-radius: 20px; padding: 10px; display: flex; flex-direction: column; gap: 9px; background: linear-gradient(180deg,rgba(255,255,255,.075),rgba(255,255,255,.035)); box-shadow: 0 0 0 1px rgba(255,255,255,.06); transition: box-shadow .4s, background .4s; }
.qs-car.live { box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--cc) 55%, transparent), 0 10px 26px -12px var(--cc); }
.qs-car.clim { background: linear-gradient(180deg,rgba(255,159,90,.20),rgba(255,255,255,.05)); box-shadow: 0 0 0 1.5px rgba(255,159,90,.55), 0 10px 26px -12px rgba(255,159,90,.6); }
.qs-carhead { display: flex; align-items: center; gap: 10px; min-width: 0; border: 0; background: none; padding: 0; text-align: left; }
.qs-g { position: relative; width: 56px; height: 56px; flex: none; display: block; }
.qs-g svg { display: block; }
.qs-g .trk { fill: none; stroke: rgba(255,255,255,.12); stroke-width: 4; }
.qs-g .plan { fill: none; stroke: var(--cc); stroke-opacity: .35; stroke-width: 4; }
.qs-g .now { fill: none; stroke: var(--cc); stroke-width: 4; stroke-linecap: round; }
.qs-g .goal { stroke: #fff; stroke-width: 2; stroke-linecap: round; }
.qs-g .cup { fill: rgba(255,255,255,.05); }
.qs-car.clim .qs-g .cup { fill: rgba(255,159,90,.18); }
.qs-g .ghost { fill: var(--cc); opacity: .14; }
.qs-g .back { fill: var(--cc); opacity: .3; }
.qs-g .body { fill: var(--cc); opacity: .6; }
.qs-g .line { fill: none; stroke: #fff; stroke-opacity: .7; stroke-width: 1.3; }
.qs-g .wf { animation: qswv 3.2s linear infinite; } .qs-g .wf.live { animation-duration: 1.3s; } .qs-g .wb { animation: qswv 4.6s linear infinite reverse; }
@keyframes qswv { to { transform: translateX(-24px); } }
.qs-pct { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font: 800 16px/1 var(--font-display, inherit); letter-spacing: -.03em; color: #fff; text-shadow: 0 1px 4px rgba(0,0,0,.55); font-variant-numeric: tabular-nums; }
.qs-pct.full { font-size: 14.5px; letter-spacing: -.05em; }
.qs-g.none { display: grid; place-items: center; border-radius: 50%; background: rgba(255,255,255,.08); font-weight: 800; }
.qs-ct { display: flex; flex-direction: column; min-width: 0; gap: 1px; line-height: 1.25; }
.qs-ct > b { font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.qs-ct small { font-size: 11px; color: rgba(255,255,255,.72); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.qs-ct small b { color: #fff; }
.qs-cacts { display: grid; grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr)); gap: 6px; }
.qs-cacts button { min-width: 0; height: 44px; border-radius: 14px; border: 0; background: rgba(255,255,255,.08); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font-size: 10px; font-weight: 800; transition: background .25s, color .25s, transform .15s; }
.qs-cacts button .ic { width: 16px; height: 16px; }
.qs-cacts button:active, .qs-tile:active, .qs-rb:active { transform: scale(.95); }
.qs-cacts button.on.chg { background: var(--cc); color: #0B0D1F !important; }
.qs-cacts button.on.clim { background: #FF9F5A; color: #0B0D1F !important; }
.qs .spin { animation: spin 1.6s linear infinite; }
.qs-rcpt { position: relative; filter: drop-shadow(0 14px 22px rgba(0,0,0,.45)); transform: rotate(-.6deg); }
.qs-rcpt .paper { background: #FBF8F1 radial-gradient(rgba(0,0,0,.035) 1px, transparent 1px) 0 0 / 6px 6px; color: #25223A; border-radius: 12px 12px 0 0; padding: 12px 14px 6px; font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; display: flex; flex-direction: column; gap: 5px; }
.qs-rcpt .hd { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.qs-rcpt .brand { font: 800 13px var(--font-display, inherit); letter-spacing: .04em; }
.qs-rcpt .hd span { font-size: 10.5px; color: #6B6880; }
.qs-rcpt hr { border: 0; border-top: 1.5px dashed #CFC9BA; margin: 2px 0; width: 100%; }
.qs-rcpt .ln { display: flex; justify-content: space-between; gap: 8px; border: 0; background: none; padding: 0; color: #25223A !important; font: inherit; text-align: left; width: 100%; }
.qs-rcpt .ln span:first-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.qs-rcpt .ln.soft { color: #6B6880 !important; font-size: 10.5px; }
.qs-rcpt .ln.go { padding: 3px 0; }
.qs-rcpt .ln.fresh { animation: qsup .5s cubic-bezier(.2,.9,.3,1.15) both; background: #FFF1B8; border-radius: 4px; }
.qs-rcpt .used { height: 6px; border-radius: 3px; background: #ECE6D8; overflow: hidden; margin: 3px 0 1px; }
.qs-rcpt .used i { display: block; height: 100%; border-radius: 3px; transition: width .6s; }
.qs-rcpt .tot { display: flex; justify-content: space-between; align-items: baseline; border-top: 1.5px dashed #CFC9BA; padding-top: 6px; }
.qs-rcpt .tot b:first-child { font-size: 12.5px; letter-spacing: .08em; }
.qs-rcpt .tot b:last-child { font: 800 21px var(--font-display, inherit); }
.qs-rcpt .good { color: #0E8A5F; } .qs-rcpt .bad { color: #D63A2F; }
.qs-rcpt .bar { display: flex; justify-content: center; gap: 1.5px; height: 20px; margin: 4px 0 2px; opacity: .75; }
.qs-rcpt .bar i { display: block; background: #25223A; }
.qs-rcpt .zig { display: block; width: 100%; height: 9px; margin-top: -1px; fill: #FBF8F1; }
.qs-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.qs-tile { position: relative; overflow: hidden; min-height: 92px; border-radius: 20px; border: 0; padding: 8px 4px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; background: linear-gradient(160deg, var(--qc), color-mix(in srgb, var(--qc) 50%, #000)); box-shadow: 0 8px 20px -10px var(--qc); transition: transform .15s; }
.qs-tile b { font-size: 12px; line-height: 1.1; text-align: center; overflow-wrap: anywhere; }
.qs-tile small { font-size: 10.5px; color: rgba(255,255,255,.85); text-align: center; line-height: 1.15; }
.qs-tile .art { position: relative; width: 38px; height: 38px; display: grid; place-items: center; }
.qs-tile .art .ic { width: 24px; height: 24px; }
.qs-tile .pulse { position: absolute; inset: 4px; border-radius: 50%; border: 2px solid rgba(255,255,255,.7); animation: qspulse 2.2s ease-out infinite; }
.qs-tile.armed .pulse { border-color: #fff; animation-duration: 1.2s; }
.qs-tile .tw { animation: qstw 2.4s ease-in-out infinite; } .qs-tile .t2 { animation-delay: .8s; } .qs-tile .t3 { animation-delay: 1.5s; }
.qs-tile .steam { animation: qssteam 2.6s ease-in infinite; } .qs-tile .s2 { animation-delay: .9s; } .qs-tile .s3 { animation-delay: 1.7s; }
.qs-tile .glow { animation: qsglow 2.8s ease-in-out infinite; }
.qs-tile .rays { animation: spin 14s linear infinite; }
.qs-tile .walk { animation: qswalk 1.8s ease-in-out infinite; } .qs-tile .walk.in { animation-direction: reverse; }
.qs-tile .float { display: grid; animation: qsfloat 3s ease-in-out infinite; }
.qs-tile.done::after { content: ""; position: absolute; inset: 0; background: rgba(0,0,0,.35) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12l5 5 9-10'/%3E%3C/svg%3E") center / 30px no-repeat; animation: qspop .3s cubic-bezier(.2,.9,.3,1.6) both; }
@keyframes qspulse { 0% { transform: scale(.7); opacity: .7; } 100% { transform: scale(1.9); opacity: 0; } }
@keyframes qstw { 0%, 100% { opacity: .25; transform: scale(.7); } 50% { opacity: 1; transform: scale(1.1); } }
@keyframes qssteam { 0% { transform: translateY(4px); opacity: 0; } 30% { opacity: .9; } 100% { transform: translateY(-9px); opacity: 0; } }
@keyframes qsglow { 0%, 100% { filter: drop-shadow(0 0 2px rgba(255,255,255,.4)); } 50% { filter: drop-shadow(0 0 9px rgba(255,255,255,.95)); } }
@keyframes qswalk { 0%, 100% { transform: translateX(-2px); } 50% { transform: translateX(3px); } }
@keyframes qsfloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
@keyframes qspop { from { transform: scale(.3); opacity: 0; } to { transform: scale(1); opacity: 1; } }
.qs-got { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; padding: 0 2px; }
.qs-got > span { font-size: 11px; font-weight: 700; color: rgba(255,255,255,.6); }
.qs-got i { font-style: normal; height: 26px; padding: 0 10px; border-radius: 13px; display: inline-flex; align-items: center; font-size: 11.5px; font-weight: 800; background: rgba(255,255,255,.12); animation: qspop .35s cubic-bezier(.2,.9,.3,1.6) both; animation-delay: var(--d); }
.qs-got i.v { background: #8B6CFF; }
.qs-rows { display: flex; flex-direction: column; gap: 8px; }
.qs-r { border-radius: 20px; overflow: hidden; background: rgba(255,255,255,.055); border: 1px solid rgba(255,255,255,.05); animation: qsup .38s cubic-bezier(.2,.9,.3,1.15) both; animation-delay: var(--d); transition: background .25s, border-color .25s; }
.qs-r.sel { background: rgba(139,108,255,.2); border-color: rgba(139,108,255,.45); }
.qs-r.armed { background: rgba(228,87,46,.22); border-color: rgba(228,87,46,.7); }
.qs-r.info { opacity: .75; }
.qs-rb { width: 100%; display: flex; align-items: center; gap: 12px; min-height: 62px; padding: 9px 12px; border: 0; background: none; text-align: left; transition: transform .15s; }
.qs-rb[disabled] { cursor: default; }
.qs-ri { position: relative; width: 42px; height: 42px; border-radius: 14px; flex: none; display: grid; place-items: center; background: var(--qc); box-shadow: 0 6px 16px -6px var(--qc); overflow: hidden; color: #fff; }
.qs-ri .ic { width: 21px; height: 21px; }
.qs-ri.pic { background: #fff; }
.qs-ri img { width: 100%; height: 100%; object-fit: cover; }
.qs-ri.pic img { object-fit: contain; padding: 3px; box-sizing: border-box; }
.qs-rt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.qs-rt b { font-size: 14.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.qs-rt small { font-size: 12px; color: rgba(255,255,255,.7); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.qs-r.armed .qs-rt small { color: #FFB4A0; }
.qs-rb kbd { font: 800 11px Inter, sans-serif; background: #8B6CFF; color: #fff; border-radius: 9px; padding: 6px 8px; }
.qs-tog { width: 46px; height: 28px; border-radius: 14px; flex: none; position: relative; background: rgba(255,255,255,.18); transition: background .2s; }
.qs-tog i { position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 11px; background: #fff; transition: left .2s; }
.qs-tog.on { background: #F59E0B; } .qs-tog.on i { left: 21px; }
.qs-sl { display: flex; align-items: center; gap: 10px; padding: 0 14px 12px 66px; }
.qs-sl input { flex: 1; accent-color: #FFC56B; }
.qs-sl b { font-size: 12.5px; width: 42px; text-align: right; }
.qs-chips { display: flex; gap: 6px; flex-wrap: wrap; padding: 0 12px 12px 66px; }
.qs-chips button { height: 32px; padding: 0 11px; border-radius: 16px; border: 0; font-size: 12px; font-weight: 700; background: rgba(255,255,255,.1); transition: background .2s, color .2s; }
.qs-chips button.on { background: #FFC56B; color: #2A1A00 !important; }
.qs-empty { margin: 0; padding: 18px 6px; text-align: center; color: rgba(255,255,255,.7); font-size: 13px; }
.qs-toast { position: absolute; left: 22px; right: 22px; bottom: calc(84px + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; gap: 10px; padding: 10px 10px 10px 14px; border-radius: 16px; background: #F5F3FF; color: #16183A; box-shadow: 0 14px 34px rgba(0,0,0,.45); z-index: 3; opacity: 0; transform: translateY(14px); pointer-events: none; transition: opacity .25s, transform .3s cubic-bezier(.2,.9,.3,1.2); }
.qs-toast.on { opacity: 1; transform: none; pointer-events: auto; }
.qs-toast .ic { color: #0E9F6E; }
.qs-toast span { flex: 1; font-size: 13px; font-weight: 700; }
.qs-toast button { border: 0; background: #E7E2FF; color: #4B2FD6 !important; border-radius: 10px; padding: 7px 10px; font-size: 12px; font-weight: 800; }
.qs-bar { position: relative; display: flex; align-items: center; gap: 10px; height: 56px; padding: 0 6px 0 14px; border-radius: 19px; background: rgba(255,255,255,.08); border: 1.5px solid rgba(160,140,255,.45); box-sizing: border-box; flex: none; transition: border-color .2s, box-shadow .2s; }
.qs-bar:focus-within { border-color: #A796FF; box-shadow: 0 0 0 4px rgba(139,108,255,.18); }
.qs-lead { display: grid; place-items: center; color: #B9A8FF; } .qs-lead .ic { width: 20px; height: 20px; }
.qs-in { position: relative; flex: 1; min-width: 0; height: 100%; }
.qs-in input, .qs-ghost, .qs-hints i { font: 500 16px Inter, var(--font-body, system-ui), sans-serif; letter-spacing: 0; }
.qs-in input { position: absolute; inset: 0; width: 100%; border: 0; outline: 0; background: transparent; color: #fff; padding: 0; margin: 0; }
.qs-ghost { position: absolute; inset: 0; display: flex; align-items: center; white-space: pre; overflow: hidden; pointer-events: none; }
.qs-ghost .typed { color: transparent; } .qs-ghost .rest { color: rgba(255,255,255,.38); }
.qs-hints { position: absolute; inset: 0; pointer-events: none; }
.qs-hints.off { display: none; }
.qs-hints i { position: absolute; left: 0; right: 0; top: 50%; font-style: normal; color: rgba(255,255,255,.5); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: 0; transform: translateY(-50%); animation: qshint 24s linear infinite; animation-delay: calc(var(--i) * 3s); }
@keyframes qshint { 0% { opacity: 0; transform: translateY(-20%); } 2% { opacity: 1; transform: translateY(-50%); } 10.5% { opacity: 1; transform: translateY(-50%); } 12.5%, 100% { opacity: 0; transform: translateY(-80%); } }
.qs-in.focus::before { content: "Skriv, eller vælg et forslag …"; position: absolute; left: 0; top: 50%; transform: translateY(-50%); font: 500 16px Inter, var(--font-body, system-ui), sans-serif; color: rgba(255,255,255,.45); pointer-events: none; white-space: nowrap; }
.qs-in.focus .qs-hints { display: none; }
.qs-tab { height: 30px; padding: 0 9px; border-radius: 9px; border: 0; background: rgba(255,255,255,.12); font-size: 11px; font-weight: 800; color: rgba(255,255,255,.85) !important; flex: none; }
.qs-clear { width: 42px; height: 42px; border-radius: 14px; border: 0; background: rgba(255,255,255,.1); display: grid; place-items: center; flex: none; }
.qs-clear .ic { width: 16px; height: 16px; }
@media (prefers-reduced-motion: reduce) { .qs, .qs-sec, .qs-scrim, .qs-r, .qs-g .wf, .qs-g .wb, .qs-tile *, .qs-hints i { animation: none !important; } .qs-hints i:first-child { opacity: 1; } }
`;

export const qsEn = {};
