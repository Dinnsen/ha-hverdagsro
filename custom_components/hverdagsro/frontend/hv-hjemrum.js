/* Hverdagsro – Hjem: the room picker ("Rum" tab, the rum view without a room) and "Her nu" (0.32.0, owner: Agent 4).
   Prototype: HjemRum (+ layout="wide": HjemRumTablet/HjemRumPC). Everything comes from the household's own Home
   Assistant: the rooms (Husbyggeren, else the areas), their lights, music and motion sensors.

   roomPicker(ctx)  → html of the full-bleed picker ("" for a child, or when there are no rooms)
   pickerOn(ctx)    → true when the rum view without a room shows the picker (for views.rum.bleed)
   hereNow(ctx)     → { room, why: "screen" | "bermuda" | "motion" | "habit", ago?, via?, chain } | null
   roomOrder(ctx)   → [room id] in the picker's order (the order stored when a room was opened), for previous/next
   hereCard(ctx)    → html of the compact "Her nu" card for Hjem's front page ("" when there is nothing to show)

   "Her nu", in this order ("Sådan ved den det"):
   1. this screen's room: Browser Mod (localStorage "browser_mod-browser-id" → that browser's device → its area) or
      Hverdagsro's own choice for this device (localStorage "hverdagsro-screen-room", set in the "?" sheet);
   (Bermuda, when installed: the area sensor of my person's phone)
   2. motion within 2 minutes (motionAgo);
   3. habit: the rooms opened on this device per hour (localStorage "hverdagsro-room-habit") – "Hverdagsros gæt". */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import * as K from "./hv-roomkit.js";
import { own } from "./hv-text.js";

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
const K_SCREEN = "hverdagsro-screen-room", K_HABIT = "hverdagsro-room-habit", K_PINS = "hverdagsro-room-pins", K_ORDER = "hverdagsro-room-order";
const reduced = () => {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) {
    return false;
  }
};

/* ------------------------------------------------------------------ what is going on in a room */
const BAD = new Set(["unavailable", "unknown"]);
function info(ctx, r) {
  let lights = [];
  try {
    lights = K.roomLights(ctx, r).filter((l) => !l.noent);
  } catch (e) {
    lights = [];
  }
  const on = lights.filter((l) => l.on).length;
  const media = K.roomMedia(ctx, r);
  const playing = media.find((id) => ctx.hass.states[id]?.state === "playing");
  const pa = playing ? ctx.hass.states[playing].attributes || {} : null;
  const music = pa ? pa.media_title || pa.media_series_title || ctx.name(playing) : "";
  const mot = K.motionAgo(ctx, r);
  const pinned = !!(K.roomCfg(ctx, r).pin || LS.json(K_PINS, {})[r.id]);
  return { r, lights, on, total: lights.length, lit: on > 0, music, playing, mot, pinned, habit: habitScore(r.id) };
}
function score(x) {
  let v = x.habit;
  if (x.mot != null) v += x.mot <= 2 ? 60 : x.mot <= 10 ? 35 : x.mot <= 30 ? 8 : 0;
  if (x.lit) v += 22;
  if (x.music) v += 18;
  if (x.pinned) v += 1000;
  return v;
}
function status(ctx, x) {
  if (x.music && x.lit) return x.music;
  if (x.mot != null && x.mot <= 2) return ctx.t("Bevægelse nu");
  if (x.mot != null && x.mot <= 30) return ctx.t("{n} min siden", { n: x.mot });
  if (x.music) return x.music;
  if (x.lit) return ctx.t("Lys tændt");
  return ctx.t("Slukket");
}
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

/* ------------------------------------------------------------------ the sources */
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
function screenSource(ctx, rooms) {
  const bm = browserModArea(ctx);
  const viaBm = bm && roomForArea(rooms, bm.area);
  if (viaBm) return { room: viaBm, via: "browser_mod" };
  const own = LS.get(K_SCREEN);
  const r = own && rooms.find((x) => x.id === own);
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
export function hereNow(ctx) {
  if (!ctx?.hass) return null;
  const rooms = K.allRooms(ctx);
  if (!rooms.length) return null;
  const xs = rooms.map((r) => info(ctx, r));
  return pickHere(ctx, rooms, xs);
}
function pickHere(ctx, rooms, xs) {
  const screen = screenSource(ctx, rooms);
  const bermuda = bermudaSource(ctx, rooms);
  const withMot = xs.filter((x) => x.mot != null);
  const moving = withMot.filter((x) => x.mot <= 2).sort((a, b) => a.mot - b.mot || score(b) - score(a))[0] || null;
  const quiet = withMot.length ? Math.min(...withMot.map((x) => x.mot)) : null;
  const byHabit = xs.filter((x) => x.habit > 0 || x.lit || x.music).sort((a, b) => score(b) - score(a))[0] || null;
  const chain = { screen, bermuda, motion: moving ? { room: moving.r, ago: moving.mot } : null, quiet, hasMotion: withMot.length > 0, habit: byHabit ? { room: byHabit.r } : null };
  if (screen) return { room: screen.room, why: "screen", via: screen.via, chain };
  if (bermuda) return { room: bermuda.room, why: "bermuda", chain };
  if (moving) return { room: moving.r, why: "motion", ago: moving.mot, chain };
  if (byHabit) return { room: byHabit.r, why: "habit", chain };
  return { room: null, why: null, chain };
}

/* The picker's order: the one stored when a room was opened from the picker, else as the picker shows it now. */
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

/* Everything the picker shows. */
function model(ctx) {
  const rooms = K.allRooms(ctx);
  if (!rooms.length) return null;
  const xs = rooms.map((r) => info(ctx, r));
  const here = pickHere(ctx, rooms, xs);
  const hx = here.room ? xs.find((x) => x.r.id === here.room.id) : null;
  const tiles = xs.filter((x) => x !== hx).sort((a, b) => score(b) - score(a) || String(a.r.name).localeCompare(String(b.r.name), "da"));
  return { rooms, xs, here, hx, tiles, order: [hx, ...tiles].filter(Boolean).map((x) => x.r.id) };
}

/* ------------------------------------------------------------------ the picture of a room */
/* Drawn again only when its lamps change (or every other minute, for the light of the day outside). */
const PICS = new Map();
function pic(ctx, x, prefix) {
  const key = `${prefix}|${x.r.id}|${x.r.rtype}|${x.lights.map((l) => `${l.id}:${l.on ? 1 : 0}:${l.bri}:${l.col}`).join(";")}|${Math.floor(Date.now() / 120000)}`;
  const hit = PICS.get(key);
  if (hit) return hit;
  const html = drawPic(ctx, x, prefix);
  if (PICS.size > 120) PICS.clear();
  PICS.set(key, html);
  return html;
}
function drawPic(ctx, x, prefix) {
  try {
    const sc = K.scene(ctx, x.r, x.lights, prefix);
    return sc.svg.replace('<svg class="rm-svg"', '<svg class="rm-svg" preserveAspectRatio="xMidYMid slice" focusable="false"').replace(/ data-act="room-lamp"/g, "").replace(/role="img"/, 'aria-hidden="true"');
  } catch (e) {
    return "";
  }
}

/* ------------------------------------------------------------------ the picker */
const S = { quick: null, lpT: 0, lpAt: 0, lpUp: 0, bound: null, x: 0, y: 0 };
export function pickerOn(ctx) {
  return !!ctx && !ctx.arg && !ctx.isKid && K.allRooms(ctx).length > 0;
}
const avatars = (ctx) => {
  const home = ctx.members().filter((m) => ctx.home(m) === true);
  if (!home.length) return "";
  const who = home.map((m) => m.name).join(", ");
  return `<div class="hr-home" role="img" aria-label="${esc(ctx.t("Hjemme: {who}", { who }))}"><span>${esc(ctx.t("Hjemme"))}</span><span class="hr-avs">${home
    .slice(0, 5)
    .map((m) => ctx.avatar(m.id, "hr-av"))
    .join("")}</span></div>`;
};
const SRC_COL = { screen: "#B9A8FF", bermuda: "#8DB8F2", motion: "#6EE7B7", habit: "#FFC46B" };
function whyText(ctx, here) {
  if (!here?.room) return "";
  const n = fullName(ctx, here.room);
  if (here.why === "screen") return here.via === "browser_mod" ? ctx.t("Denne skærm hører til {room} (Browser Mod)", { room: n }) : ctx.t("Denne skærm hører til {room}", { room: n });
  if (here.why === "bermuda") return ctx.t("Din telefon er i {room} (Bermuda)", { room: n });
  if (here.why === "motion") return here.ago ? ctx.t("Bevægelse for {n} min siden", { n: here.ago }) : ctx.t("Bevægelse lige nu");
  return ctx.t("Hverdagsros gæt");
}
function chainItems(ctx, here) {
  const c = here.chain, nm = (r) => fullName(ctx, r);
  const items = [{ k: "screen", lbl: ctx.t("Skærm"), ic: "tablet", sub: c.screen ? nm(c.screen.room) : ctx.t("Intet rum") }];
  if (bermudaOn(ctx)) items.push({ k: "bermuda", lbl: "Bermuda", ic: "wifi", sub: c.bermuda ? nm(c.bermuda.room) : ctx.t("Ikke fundet") });
  items.push({ k: "motion", lbl: ctx.t("Bevægelse"), ic: "motion", sub: c.motion ? `${nm(c.motion.room)} · ${c.motion.ago ? ctx.t("{n} min", { n: c.motion.ago }) : ctx.t("nu")}` : c.hasMotion ? (c.quiet != null ? ctx.t("Stille {n} min", { n: c.quiet }) : ctx.t("Stille")) : ctx.t("Ingen sensor") });
  items.push({ k: "habit", lbl: ctx.t("Vane"), ic: "habit", sub: c.habit ? (here.why === "habit" ? `${nm(c.habit.room)} · ${ctx.t("gæt")}` : nm(c.habit.room)) : ctx.t("Ikke brugt") });
  return items.map((it, i) => ({ ...it, num: i + 1, on: here.why === it.k }));
}
function facts(ctx, x) {
  const out = [];
  if (x.total) out.push(["bulb", "#FFC46B", x.on ? ctx.t("{n} af {total} lys", { n: x.on, total: x.total }) : ctx.t("Lys slukket")]);
  if (x.music) out.push(["music", "#B9A8FF", x.music]);
  if (x.mot != null && x.mot <= 30) out.push(["motion", "#6EE7B7", x.mot <= 2 ? ctx.t("Bevægelse nu") : ctx.t("{n} min siden", { n: x.mot })]);
  const air = K.roomAir(ctx, x.r);
  if (air.temp != null && out.length < 3) out.push(["heat", "#FF9B73", `${ctx.fmt.num(air.temp, 1)}°`]);
  return out.slice(0, 3);
}
function tileHtml(ctx, x, i) {
  const { t } = ctx;
  const m = x.mot, ind = [];
  if (x.lit) ind.push(`<span class="hr-i hr-i-lys">${svg("bulb")}</span>`);
  if (m != null && m <= 10) ind.push(`<span class="hr-i hr-i-mot">${svg("motion")}</span>`);
  if (x.music && x.playing) ind.push(`<span class="hr-i hr-eq" aria-hidden="true"><span></span><span></span><span></span></span>`);
  const bits = [fullName(ctx, x.r)];
  if (x.music) bits.push(t("musik: {title}", { title: x.music }));
  if (x.total) bits.push(x.lit ? t("lys tændt") : t("lys slukket"));
  if (m != null && m <= 30) bits.push(t("bevægelse for {n} min siden", { n: m }));
  const aria = `${bits.join(", ")}. ${t("Tryk for at åbne. Hold for genveje")}`;
  return `<button class="hr-tile${x.lit ? " lit" : ""}" data-act="hr-open" data-id="${esc(x.r.id)}" data-hr-tile style="--i:${Math.min(i, 12)}" aria-label="${esc(aria)}">
    <span class="hr-thumb${x.lit ? "" : " off"}">${pic(ctx, x, "h")}${m != null && m <= 2 ? `<span class="hr-rip" aria-hidden="true"></span>` : ""}</span>
    ${ind.length ? `<span class="hr-ind">${ind.join("")}</span>` : ""}${x.pinned ? `<span class="hr-pinb" aria-hidden="true">${svg("pin")}</span>` : ""}
    <span class="hr-tn">${esc(x.r.name)}</span><span class="hr-ts${m != null && m <= 10 ? " mot" : ""}">${esc(status(ctx, x))}</span></button>`;
}
function quickHtml(ctx, m) {
  const q = S.quick;
  const x = q && m.xs.find((y) => y.r.id === q.id);
  if (!x) return "";
  const { t } = ctx;
  const n = fullName(ctx, x.r);
  return `<div class="hr-qbg" data-act="hr-qclose" aria-hidden="true"></div>
  <div class="hr-q" role="dialog" aria-label="${esc(t("Genveje for {room}", { room: n }))}" style="top:${Math.round(q.top)}px;${q.left != null ? `left:${Math.round(q.left)}px` : ""}">
    <div class="hr-q-head"><span class="hr-q-pic${x.lit ? "" : " off"}">${pic(ctx, x, "hq")}</span><div class="hr-q-t"><b>${esc(n)}</b><small>${esc(status(ctx, x))}</small></div>
      <button class="hr-q-x" data-act="hr-qclose" aria-label="${esc(t("Luk"))}">${svg("x")}</button></div>
    <div class="hr-q-row">
      <button class="hr-q-b${x.lit ? " lit" : ""}" data-act="hr-light" data-id="${esc(x.r.id)}" aria-pressed="${x.lit}" ${x.total ? "" : "disabled"}>${svg("bulb")}${esc(x.lit ? t("Sluk lys") : t("Tænd lys"))}</button>
      <button class="hr-q-b go" data-act="hr-open" data-id="${esc(x.r.id)}" data-q="1">${svg("go")}${esc(t("Åbn"))}</button>
      <button class="hr-q-b${x.pinned ? " pin" : ""}" data-act="hr-pin" data-id="${esc(x.r.id)}" aria-pressed="${x.pinned}">${svg("pin")}${esc(x.pinned ? t("Fastgjort") : t("Fastgør"))}</button>
    </div></div>`;
}

export function roomPicker(ctx) {
  if (!ctx?.hass || ctx.isKid || ctx.arg) return "";
  const m = model(ctx);
  if (!m) return "";
  bind(ctx);
  // views.rum.bleed is Agent 1's; until it knows the picker, the picker makes its own page full-bleed (the panel set
  // the class just before this render).
  ctx.$?.("app")?.classList.add("bleed");
  const { t } = ctx;
  const now = new Date();
  const when = `${cap(ctx.fmt.day(now))} ${ctx.fmt.date(now, { day: "numeric", month: "short" })} · ${ctx.fmt.time(now)}`;
  const here = m.here, hx = m.hx;
  const col = SRC_COL[here.why] || "#B8B1D9";
  const heroName = hx ? fullName(ctx, hx.r) : t("Hvor er du?");
  const hero = hx
    ? `<button class="hr-hero" data-act="hr-open" data-id="${esc(hx.r.id)}" data-from="hero" aria-label="${esc(`${t("Her nu")}: ${heroName}. ${whyText(ctx, here)}. ${t("Tryk for at åbne")}`)}">
        <span class="hr-hero-pic${hx.lit ? "" : " off"}" aria-hidden="true">${pic(ctx, hx, "hh")}</span>
        <span class="hr-hero-txt">
          <span class="hr-eyebrow"><span class="hr-dot${here.why === "habit" ? "" : " hr-live"}" style="background:${col}"></span>${esc(t("Her nu"))}</span>
          <span class="hr-hero-name"><span>${esc(heroName)}</span>${here.why === "habit" ? `<span class="hr-guess">${esc(t("gæt"))}</span>` : ""}</span>
          <span class="hr-facts">${facts(ctx, hx).map(([ic, c, txt]) => `<span class="hr-fact"><span style="color:${c}">${svg(ic)}</span>${esc(txt)}</span>`).join("")}</span>
        </span>
        <span class="hr-go"><span class="hr-go-dot">${svg("go")}</span><span class="hr-go-l">${esc(t("Åbn"))}</span><span class="hr-go-w">${esc(t("Åbn {room}", { room: hx.r.name }))}</span></span>
      </button>`
    : `<button class="hr-hero none" data-act="hr-how" aria-label="${esc(t("Hvor er du? Vælg denne skærms rum"))}">
        <span class="hr-hero-txt"><span class="hr-eyebrow"><span class="hr-dot" style="background:#B8B1D9"></span>${esc(t("Her nu"))}</span>
        <span class="hr-hero-name"><span>${esc(heroName)}</span></span><span class="hr-hero-sub">${esc(t("Hverdagsro har ikke set bevægelse eller lys endnu."))}</span></span>
        <span class="hr-go"><span class="hr-go-dot">${svg("tablet")}</span><span class="hr-go-l">${esc(t("Vælg rum"))}</span><span class="hr-go-w">${esc(t("Vælg denne skærms rum"))}</span></span>
      </button>`;
  const chain = chainItems(ctx, here)
    .map(
      (c) => `<button class="hr-src${c.on ? " on" : ""}${c.on && c.k === "habit" ? " guess" : ""}" data-act="hr-how" data-k="${c.k}" style="--c:${SRC_COL[c.k]}" aria-pressed="${c.on}" aria-label="${esc(`${c.num}. ${c.lbl}: ${c.sub}${c.on ? `. ${t("Bruges nu")}` : ""}`)}">
        <span class="hr-src-n">${c.num}</span><span class="hr-src-ic">${svg(c.ic)}</span><span class="hr-src-t"><b>${esc(c.lbl)}</b><small>${esc(c.sub)}</small></span></button>`
    )
    .join("");
  const help = ctx.isParent && !bermudaOn(ctx) ? `<button class="hr-help" data-act="hr-how" data-k="up" aria-label="${esc(t("Sådan ved den det, og hvordan den kan vide mere"))}">?</button>` : "";
  return `<div class="hr" data-hr>
    <section class="hr-top" aria-label="${esc(t("Her nu"))}">
      <span class="hr-warm${hx?.lit ? " on" : ""}" aria-hidden="true"></span>
      <div class="hr-top-in">
        <div class="hr-head"><div class="hr-head-t"><div class="hr-when">${esc(when)}</div><h1>${esc(t("Rum"))}</h1></div>${avatars(ctx)}</div>
        <div class="hr-herorow">${hero}
          <div class="hr-chain" role="group" aria-label="${esc(t("Sådan ved den det"))}"><span class="hr-chain-h">${esc(t("Sådan ved den det"))}${help}</span><div class="hr-chain-l">${chain}</div></div>
        </div>
      </div>
    </section>
    <section class="hr-sec" aria-label="${esc(t("Rum"))}">
      <div class="hr-sec-h"><h2>${esc(t("Rum"))}</h2><span>${esc(t("Mest sandsynlige først · hold for genveje"))}</span></div>
      <div class="hr-grid">${m.tiles.map((x, i) => tileHtml(ctx, x, i)).join("")}</div>
    </section>
    ${S.quick ? quickHtml(ctx, m) : ""}
  </div>`;
}
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/* ------------------------------------------------------------------ the compact card on Hjem's front page */
export function hereCard(ctx) {
  if (!ctx?.hass || ctx.isKid || !ctx.on("house")) return "";
  const m = model(ctx);
  if (!m?.hx) return "";
  const { t } = ctx, x = m.hx, here = m.here;
  const n = fullName(ctx, x.r);
  const fx = facts(ctx, x).slice(0, 2);
  return `<button class="card s12 hr-card" data-act="hr-open" data-id="${esc(x.r.id)}" data-from="card" aria-label="${esc(`${t("Her nu")}: ${n}. ${whyText(ctx, here)}. ${t("Tryk for at åbne")}`)}">
    <span class="hr-card-pic${x.lit ? "" : " off"}" aria-hidden="true">${pic(ctx, x, "hc")}</span>
    <span class="hr-card-t"><span class="hr-eyebrow"><span class="hr-dot${here.why === "habit" ? "" : " hr-live"}" style="background:${SRC_COL[here.why] || "#B8B1D9"}"></span>${esc(t("Her nu"))}</span>
      <b>${esc(n)}${here.why === "habit" ? `<span class="hr-guess">${esc(t("gæt"))}</span>` : ""}</b>
      <span class="hr-card-f">${fx.map(([ic, c, txt]) => `<span><span style="color:${c}">${svg(ic)}</span>${esc(txt)}</span>`).join("")}</span></span>
    <span class="hr-card-go">${svg("go")}</span></button>`;
}

/* ------------------------------------------------------------------ the "Sådan ved den det" sheet */
function howHtml(ctx) {
  const { t } = ctx;
  const rooms = K.allRooms(ctx);
  const here = hereNow(ctx) || { chain: { screen: null, motion: null, habit: null, hasMotion: false, quiet: null }, why: null };
  const own = LS.get(K_SCREEN) || "";
  const bm = browserModArea(ctx);
  const items = chainItems(ctx, here);
  const TXT = {
    screen: bm ? t("Browser Mod siger, at denne skærm står i et område. Det vinder over alt andet.") : t("Hvis skærmen hænger fast i ét rum, så vælg det her. Det gælder kun denne skærm."),
    bermuda: t("Bermuda finder din telefon via Bluetooth og ved, hvilket område den er i."),
    motion: t("Et rum med bevægelse inden for 2 minutter."),
    habit: t("De rum, I plejer at åbne på denne skærm på denne tid af dagen. Det er et gæt."),
  };
  const opts = [`<option value="">${esc(t("Intet rum – brug bevægelse og vaner"))}</option>`, ...rooms.map((r) => `<option value="${esc(r.id)}" ${own === r.id ? "selected" : ""}>${esc(fullName(ctx, r))}</option>`)].join("");
  const up =
    ctx.isParent && !bermudaOn(ctx)
      ? `<div class="hr-up"><div class="hr-up-h"><span class="hr-up-k">${esc(t("Opgradering"))}</span><span class="hr-up-chip">${esc(t("Ikke installeret"))}</span></div>
      <h3>${esc(t("Hvem er i hvilket rum"))}</h3><p class="t-sub">${esc(t("Med en lille Bluetooth-lytter i hvert rum kan Hverdagsro se, hvilket rum hver telefon er i."))}</p>
      <ol class="hr-steps"><li><span>1</span>${svg("wifi")}<b>${esc(t("ESP32 i hvert rum"))}</b></li><li><span>2</span>${svg("wave")}<b>Bermuda</b></li><li><span>3</span>${svg("user")}<b>Private BLE Device</b></li></ol></div>`
      : "";
  return `<div class="hr-how"><h2>${esc(t("Sådan ved den det"))}</h2><p class="t-sub">${esc(t("Hverdagsro bruger den første kilde, der ved noget."))}</p>
    <ol class="hr-how-l">${items.map((c) => `<li class="${c.on ? "on" : ""}" style="--c:${SRC_COL[c.k]}"><span class="hr-src-n">${c.num}</span><div><b>${esc(c.lbl)} · ${esc(c.sub)}</b><small>${esc(TXT[c.k])}</small>${
      c.k === "screen" && !bm ? `<label class="hr-how-sel"><span>${esc(t("Denne skærm hører til"))}</span><select data-in="hr-screen">${opts}</select></label>` : ""
    }</div></li>`).join("")}</ol>${up}
    <div class="sheet-actions"><button class="btn soft" data-close>${esc(t("Luk"))}</button></div></div>`;
}
let howSheet = null;
function openHow(ctx) {
  howSheet = ctx.sheet(howHtml(ctx), { cls: "hr-sheet" });
}

/* ------------------------------------------------------------------ gestures: long-press for the quick actions */
function bind(ctx) {
  const root = ctx.root;
  if (!root || S.bound === root) return;
  S.bound = root;
  const clear = () => clearTimeout(S.lpT);
  root.addEventListener("pointerdown", (e) => {
    const tile = e.target.closest?.("[data-hr-tile]");
    if (!tile || (e.pointerType === "mouse" && e.button !== 0)) return;
    S.x = e.clientX;
    S.y = e.clientY;
    S.lpAt = 0;
    clear();
    S.lpT = setTimeout(() => {
      S.lpAt = Date.now();
      openQuick(ctx, tile);
    }, 480);
  });
  root.addEventListener("pointermove", (e) => {
    if (Math.abs(e.clientX - S.x) > 10 || Math.abs(e.clientY - S.y) > 10) clear();
  });
  const up = () => {
    clear();
    if (S.lpAt) S.lpUp = Date.now();
  };
  root.addEventListener("pointerup", up);
  root.addEventListener("pointercancel", up);
  root.addEventListener("contextmenu", (e) => {
    const tile = e.target.closest?.("[data-hr-tile]");
    if (!tile) return;
    e.preventDefault();
    clear();
    if (!S.quick || S.quick.id !== tile.dataset.id) openQuick(ctx, tile);
  });
}
function openQuick(ctx, tile) {
  const hr = tile.closest("[data-hr]");
  if (!hr) return;
  const R = hr.getBoundingClientRect(), r = tile.getBoundingClientRect();
  const wide = R.width >= 820, pw = wide ? 400 : Math.min(362, R.width - 28), ph = 170;
  const below = r.bottom + 8 + ph < (window.innerHeight || 800);
  const top = below ? r.bottom - R.top + 8 : Math.max(8, r.top - R.top - ph - 8);
  const left = wide ? Math.max(32, Math.min(r.left - R.left, R.width - pw - 32)) : null;
  S.quick = { id: tile.dataset.id, top, left };
  try {
    navigator.vibrate?.(12);
  } catch (e) {
    /* no vibration */
  }
  ctx.render(true);
}

/* ------------------------------------------------------------------ opening a room: it grows out of the tile */
function animateOpen(ctx, rect) {
  if (!rect || reduced()) return;
  const sc = ctx.host?.scroller || ctx.host;
  try {
    sc?.scrollTo?.({ top: 0 });
  } catch (e) {
    /* old browser */
  }
  const v = ctx.$("main")?.querySelector(":scope > .view");
  if (!v?.animate) return;
  const R = v.getBoundingClientRect();
  const vh = window.innerHeight || R.height;
  const tp = Math.max(0, Math.min(rect.top - R.top, vh)), l = Math.max(0, rect.left - R.left), r = Math.max(0, R.right - rect.right), b = Math.max(0, R.height - (tp + rect.height));
  v.animate([{ clipPath: `inset(${tp}px ${r}px ${b}px ${l}px round 24px)` }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }], { duration: 600, easing: "cubic-bezier(.3,.75,.2,1)" });
}
function openRoom(ctx, id, el) {
  const rect = el?.getBoundingClientRect?.();
  const m = model(ctx);
  if (m) storeOrder(m.order);
  countOpen(id);
  S.quick = null;
  ctx.go("rum:" + id);
  animateOpen(ctx, rect);
}

/* ------------------------------------------------------------------ saving a pin */
async function setPin(ctx, room, v) {
  if (ctx.me) {
    const all = { ...(ctx.me.room_prefs || {}) };
    all[room.id] = { ...(all[room.id] || {}), pin: v };
    ctx.me.room_prefs = all;
    ctx.render();
    try {
      await ctx.ws("prefs", { member: ctx.me.id, prefs: { room_prefs: all } });
    } catch (err) {
      ctx.toast(String(err?.message || err));
    }
    return;
  }
  // A shared tablet: on this device only.
  const pins = LS.json(K_PINS, {});
  if (v) pins[room.id] = 1;
  else delete pins[room.id];
  LS.set(K_PINS, pins);
  ctx.render();
}

const acts = {
  "hr-open": (el, ev, ctx) => {
    // The click that ends a long-press only opens the quick actions.
    if (S.lpAt && !el.dataset.q && Date.now() - (S.lpUp || Date.now()) < 450) {
      S.lpAt = 0;
      return;
    }
    S.lpAt = 0;
    const id = el.dataset.id;
    if (!id) return;
    const tile = el.dataset.q ? ctx.root.querySelector(`[data-hr-tile][data-id="${CSS.escape(id)}"]`) : el;
    openRoom(ctx, id, tile || el);
  },
  "hr-qclose": (el, ev, ctx) => {
    S.quick = null;
    S.lpAt = 0;
    ctx.render(true);
  },
  "hr-light": (el, ev, ctx) => {
    const r = K.allRooms(ctx).find((x) => x.id === el.dataset.id);
    if (!r) return;
    const ls = K.roomLights(ctx, r).filter((l) => !l.noent && !l.off);
    const on = !ls.some((l) => l.on);
    for (const l of ls) K.lightCall(ctx, l, on);
    el.setAttribute("aria-pressed", String(on));
    el.classList.toggle("lit", on);
  },
  "hr-pin": (el, ev, ctx) => {
    const r = K.allRooms(ctx).find((x) => x.id === el.dataset.id);
    if (!r) return;
    const x = info(ctx, r);
    return setPin(ctx, r, !x.pinned);
  },
  "hr-how": (el, ev, ctx) => openHow(ctx),
};
const inputs = {
  "hr-screen": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    LS.set(K_SCREEN, el.value || null);
    if (howSheet?.el?.isConnected) howSheet.el.innerHTML = howHtml(ctx);
    ctx.render();
  },
};

const css = `
/* main.wrap has margin: 0 auto, so in the bleed grid it shrinks to its content; the picker is a size container. */
.hv-app.bleed > main:has(> .view > .hr) { margin: 0; width: 100%; box-sizing: border-box; }
.hr { container-type: inline-size; position: relative; min-height: 100%; background: var(--r5-page); color: var(--ink); padding-bottom: 28px; }
.hr-top { position: relative; overflow: hidden; border-radius: 0 0 32px 32px; color: #fff; background-color: #1C1730; background-image: radial-gradient(130% 78% at 62% 44%, #3A2C4A 0%, #1C1730 72%); animation: hrup .6s cubic-bezier(.2,.9,.3,1) backwards; }
.hr-warm { position: absolute; right: -50px; top: 40px; width: 300px; height: 260px; border-radius: 50%; background: radial-gradient(closest-side, rgba(255,181,71,.30), rgba(255,181,71,0)); pointer-events: none; opacity: .25; transition: opacity .8s ease; }
.hr-warm.on { opacity: 1; }
.hr-top-in { position: relative; padding: calc(var(--hv-top, 82px) - 12px) 16px 18px; display: flex; flex-direction: column; gap: 8px; }
.hr-head { min-height: 48px; display: flex; align-items: center; gap: 10px; }
.hr-head-t { flex: 1; min-width: 0; }
.hr-when, .hr-eyebrow, .hr-chain-h { font-size: 11.5px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; line-height: 16px; color: #D9D3F5; }
.hr-head h1 { margin: 0; font-family: var(--font-display); font-size: 28px; line-height: 30px; font-weight: 800; color: #fff; }
.hr-home { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; color: #D9D3F5; }
.hr-avs { display: flex; } .hr-avs .av { width: 32px; height: 32px; font-size: 13px; box-shadow: 0 0 0 2px #1C1730; } .hr-avs .av + .av { margin-left: -8px; }
.hr-herorow { margin-top: 8px; display: flex; flex-direction: column; gap: 12px; }
.hr-hero { position: relative; display: block; width: 100%; height: 188px; padding: 0; border: 0; background: transparent; text-align: left; color: #fff; font: inherit; cursor: pointer; transition: transform .25s cubic-bezier(.3,.7,.4,1); -webkit-tap-highlight-color: transparent; }
.hr-hero:active { transform: scale(.985); }
.hr-hero:focus-visible, .hr-src:focus-visible, .hr-help:focus-visible { outline: 2.5px solid #fff; outline-offset: 2px; }
.hr-hero-pic { position: absolute; right: -16px; top: -4px; width: 64%; height: 150px; border-radius: 24px; overflow: hidden; -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 34%); mask-image: linear-gradient(90deg, transparent 0, #000 34%); animation: hrx .6s cubic-bezier(.2,.8,.3,1) both; }
.hr-hero-pic svg, .hr-thumb svg, .hr-q-pic svg, .hr-card-pic svg { display: block; width: 100%; height: 100%; }
.hr-hero-pic.off, .hr-thumb.off, .hr-q-pic.off, .hr-card-pic.off { filter: saturate(.8); }
.hr-hero-txt { position: absolute; left: 0; top: 0; width: 60%; max-width: 230px; display: flex; flex-direction: column; gap: 6px; }
.hr-eyebrow { display: flex; align-items: center; gap: 8px; }
.hr-dot { width: 8px; height: 8px; border-radius: 4px; flex: none; }
.hr-dot.hr-live { animation: hrdot 2.4s ease-out 3; }
.hr-hero-name { display: flex; align-items: center; gap: 10px; min-width: 0; }
.hr-hero-name > span:first-child { font-family: var(--font-display); font-size: 36px; line-height: 40px; font-weight: 800; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-shadow: 0 2px 12px rgba(20,16,40,.55); }
.hr-hero-sub { font-size: 13px; font-weight: 600; line-height: 18px; color: #D9D3F5; }
.hr-guess { height: 24px; padding: 0 9px; border-radius: 12px; border: 1.5px dashed #FFC46B; color: #FFD58A; font-size: 12px; font-weight: 800; display: inline-flex; align-items: center; flex: none; font-family: var(--font-body); letter-spacing: 0; }
.hr-facts { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; margin-top: 2px; }
.hr-fact { height: 26px; max-width: 100%; box-sizing: border-box; padding: 0 10px 0 8px; border-radius: 13px; background: rgba(27,23,48,.55); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hr-fact:nth-child(n+3) { display: none; }
.hr-fact .ic { width: 15px; height: 15px; display: block; stroke-width: 2.2; }
.hr-go { position: absolute; left: 0; bottom: 0; height: 44px; padding: 0 16px 0 6px; border-radius: 22px; background: #fff; color: #1B1730; display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 800; box-shadow: 0 8px 20px -10px rgba(0,0,0,.6); }
.hr-go-dot { width: 32px; height: 32px; border-radius: 16px; background: #6250d6; color: #fff; display: grid; place-items: center; transition: transform .25s cubic-bezier(.3,.7,.4,1); }
.hr-go-dot .ic { width: 18px; height: 18px; stroke-width: 2.6; }
.hr-go-w { display: none; }
@media (hover: hover) { .hr-hero:hover .hr-go-dot { transform: translateX(3px); } .hr-tile:hover { transform: translateY(-2px); } }
.hr-chain { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.hr-chain-h { display: flex; align-items: center; gap: 8px; color: #B8B1D9; }
.hr-help { margin-left: auto; width: 28px; height: 28px; border-radius: 14px; border: 0; background: rgba(255,255,255,.14); color: #fff; font: 800 14px var(--font-body); cursor: pointer; display: grid; place-items: center; letter-spacing: 0; }
.hr-chain-l { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 6px; }
.hr-src { height: 56px; min-width: 0; padding: 7px 9px; display: grid; grid-template-columns: 18px minmax(0, 1fr); column-gap: 6px; row-gap: 3px; align-content: center; align-items: center; border: 0; border-radius: 16px; text-align: left; color: #fff; font: inherit; cursor: pointer; background: rgba(255,255,255,.05); box-shadow: inset 0 0 0 1px rgba(255,255,255,.10); transition: background .3s ease, box-shadow .3s ease; }
.hr-src.on { background: rgba(255,255,255,.16); box-shadow: inset 0 0 0 1.5px var(--c); }
.hr-src.on.guess { background: rgba(255,255,255,.14); box-shadow: none; outline: 1.5px dashed var(--c); outline-offset: -1.5px; }
.hr-src-n { width: 18px; height: 18px; border-radius: 9px; background: rgba(255,255,255,.14); color: #fff; font-size: 11px; font-weight: 800; display: grid; place-items: center; flex: none; }
.hr-src.on .hr-src-n { background: var(--c); color: #1B1730; }
.hr-src-ic { display: none; }
.hr-src-t { display: contents; }
.hr-src-t b { display: block; font-size: 12.5px; font-weight: 800; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hr-src-t small { grid-column: 1 / -1; display: block; font-size: 11.5px; font-weight: 600; line-height: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #B8B1D9; }
.hr-src.on .hr-src-t small { color: #fff; }
.hr-sec { display: flex; flex-direction: column; gap: 10px; padding: 14px 14px 0; animation: hrup .6s cubic-bezier(.2,.9,.3,1) .08s backwards; }
.hr-sec-h { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; padding: 0 2px; }
.hr-sec-h h2 { margin: 0; font-family: var(--font-display); font-size: 22px; line-height: 28px; font-weight: 800; }
.hr-sec-h span { font-size: 12px; font-weight: 700; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.hr-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.hr-tile { position: relative; display: block; min-width: 0; height: 130px; padding: 4px 4px 8px; border: 0; border-radius: 20px; text-align: left; color: var(--ink); font: inherit; cursor: pointer; background: var(--surface); box-shadow: var(--r5-card-shadow); transition: transform .2s cubic-bezier(.3,.7,.4,1); -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; touch-action: manipulation; -webkit-tap-highlight-color: transparent; animation: hrup .5s cubic-bezier(.2,.9,.3,1) backwards; animation-delay: calc(var(--i, 0) * 25ms + .1s); }
.hr-tile.lit { background: linear-gradient(165deg, color-mix(in srgb, #FFB547 20%, var(--surface)) 0%, var(--surface) 62%); }
.hr-tile:active { transform: scale(.96); }
.hr-tile:focus-visible, .hr-q button:focus-visible, .hr-card:focus-visible { outline: 2.5px solid var(--violet); outline-offset: 2px; }
.hr-thumb { position: relative; display: block; height: 76px; border-radius: 16px; overflow: hidden; }
.hr-rip { position: absolute; left: 50%; top: 50%; width: 70%; height: 80%; margin: -40% 0 0 -35%; border-radius: 50%; border: 5px solid #2FB57A; animation: hrrip 2.6s cubic-bezier(.25,.6,.4,1) 3 both; pointer-events: none; }
.hr-ind { position: absolute; top: 8px; right: 8px; display: flex; flex-direction: column; gap: 4px; }
.hr-i { width: 22px; height: 22px; border-radius: 11px; display: grid; place-items: center; box-shadow: 0 2px 6px rgba(0,0,0,.18); }
.hr-i .ic { width: 13px; height: 13px; stroke-width: 2.4; }
.hr-i-lys { background: #FFF0D6; color: #8A5300; } .hr-i-mot { background: #E6F6EE; color: #1C7A4F; }
.hr-eq { background: #6250d6; display: flex; align-items: flex-end; justify-content: center; gap: 2px; padding-bottom: 6px; box-sizing: border-box; }
.hr-eq span { display: block; width: 2.5px; height: 9px; border-radius: 2px; background: #fff; transform-origin: bottom; animation: hreq 1.6s ease-in-out infinite; }
.hr-eq span:nth-child(2) { height: 11px; animation-delay: .4s; } .hr-eq span:nth-child(3) { height: 7px; animation-delay: .8s; }
.hr-pinb { position: absolute; top: 8px; left: 8px; width: 22px; height: 22px; border-radius: 11px; background: #6250d6; color: #fff; display: grid; place-items: center; }
.hr-pinb .ic { width: 12px; height: 12px; stroke-width: 2.6; }
.hr-tn { display: block; margin: 6px 4px 0; font-size: 13px; font-weight: 800; line-height: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hr-ts { display: block; margin: 0 4px; font-size: 11.5px; font-weight: 600; line-height: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--muted); }
.hr-ts.mot { color: var(--good); }
.hr-qbg { position: absolute; inset: 0; z-index: 20; background: rgba(27,23,48,.30); animation: hrfade .3s ease both; }
.hr-q { position: absolute; z-index: 21; left: 14px; right: 14px; box-sizing: border-box; background: var(--surface); color: var(--ink); border-radius: 24px; padding: 12px 12px 12px 14px; box-shadow: 0 24px 50px -20px rgba(27,23,48,.55); animation: hrpop .32s cubic-bezier(.2,.9,.3,1.1) both; transform-origin: 50% 0; }
.hr-q-head { display: flex; align-items: center; gap: 10px; }
.hr-q-pic { width: 74px; height: 50px; border-radius: 12px; overflow: hidden; flex: none; }
.hr-q-t { flex: 1; min-width: 0; } .hr-q-t b { display: block; font-family: var(--font-display); font-size: 20px; line-height: 24px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hr-q-t small { display: block; font-size: 12.5px; font-weight: 600; color: var(--muted); line-height: 17px; }
.hr-q-x { width: 44px; height: 44px; flex: none; border: 0; border-radius: 22px; background: var(--surface-2); color: var(--ink); display: grid; place-items: center; cursor: pointer; }
.hr-q-x .ic { width: 18px; height: 18px; }
.hr-q-row { margin-top: 12px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.hr-q-b { height: 64px; border: 0; border-radius: 18px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; font: 800 12.5px var(--font-body); background: var(--surface-2); color: var(--ink); cursor: pointer; }
.hr-q-b .ic { width: 20px; height: 20px; stroke-width: 2.2; }
.hr-q-b.lit { background: #FFF0D6; color: #8A5300; } .hr-q-b.go { background: #6250d6; color: #fff; } .hr-q-b.pin { background: #EFEBFF; color: #4B3FB0; }
.hr-q-b:disabled { opacity: .45; cursor: default; }
/* Tablet and PC (HjemRum layout="wide") */
@container (min-width: 820px) {
  .hr-warm { right: 300px; top: 0; width: 520px; height: 360px; }
  .hr-top-in { padding: calc(var(--hv-top, 82px) - 14px) 32px 22px; }
  .hr-head { min-height: 50px; gap: 12px; }
  .hr-head h1 { font-size: 32px; line-height: 34px; }
  .hr-avs .av { width: 36px; height: 36px; font-size: 14px; }
  .hr-herorow { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 24px; align-items: stretch; }
  .hr-hero { height: 220px; }
  .hr-hero-pic { right: 0; top: -10px; width: 58%; height: 230px; border-radius: 28px; }
  .hr-hero-txt { top: 2px; width: 52%; max-width: none; gap: 8px; }
  .hr-hero-name > span:first-child { font-size: 60px; line-height: 64px; letter-spacing: -.015em; }
  .hr-facts { flex-direction: row; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
  .hr-fact:nth-child(n+3) { display: flex; }
  .hr-fact { height: 32px; padding: 0 12px 0 10px; border-radius: 16px; gap: 7px; font-size: 14px; }
  .hr-go { height: 56px; padding: 0 22px 0 8px; border-radius: 28px; gap: 10px; font-size: 16px; }
  .hr-go-dot { width: 40px; height: 40px; border-radius: 20px; }
  .hr-go-l { display: none; } .hr-go-w { display: inline; }
  .hr-chain { gap: 8px; }
  .hr-chain-l { display: flex; flex-direction: column; gap: 8px; }
  .hr-src { height: 60px; width: 100%; padding: 0 14px; display: flex; align-items: center; gap: 10px; }
  .hr-src-n { width: 22px; height: 22px; border-radius: 11px; font-size: 12px; }
  .hr-src-ic { display: grid; color: #B8B1D9; } .hr-src.on .hr-src-ic { color: var(--c); }
  .hr-src-ic .ic { width: 20px; height: 20px; stroke-width: 2.2; }
  .hr-src-t { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .hr-src-t b { font-size: 15px; line-height: 19px; } .hr-src-t small { font-size: 12.5px; line-height: 16px; }
  .hr-sec { padding: 14px 32px 0; }
  .hr-sec-h h2 { font-size: 24px; }
  .hr-grid { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
  .hr-tile { height: auto; min-height: 56px; padding: 6px 6px 12px; border-radius: 22px; }
  .hr-thumb { height: auto; aspect-ratio: 16 / 10; }
  .hr-i { width: 26px; height: 26px; border-radius: 13px; }
  .hr-tn { font-size: 15px; line-height: 20px; margin: 6px 6px 0; } .hr-ts { font-size: 12.5px; line-height: 17px; margin: 0 6px; }
  .hr-q { right: auto; width: 400px; }
}
@container (min-width: 820px) and (max-width: 1100px) {
  .hr-fact:nth-child(n+3) { display: none; }
  .hr-hero-name > span:first-child { font-size: 48px; line-height: 52px; }
}
/* The "Her nu" card on Hjem */
.hr-card { display: flex; align-items: center; gap: 14px; width: 100%; padding: 10px 14px 10px 10px; border: 0; text-align: left; font: inherit; color: #fff; cursor: pointer; background-color: #1C1730; background-image: radial-gradient(130% 120% at 20% 40%, #3A2C4A 0%, #1C1730 72%); }
.hr-card-pic { width: 112px; height: 72px; border-radius: 16px; overflow: hidden; flex: none; }
.hr-card-t { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.hr-card-t .hr-eyebrow { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; } .hr-card-t .hr-dot { display: inline-block; margin-right: 8px; vertical-align: 1px; }
.hr-card-t b { font-family: var(--font-display); font-size: 24px; line-height: 28px; font-weight: 800; display: flex; align-items: center; gap: 8px; white-space: nowrap; overflow: hidden; }
.hr-card-f { display: flex; gap: 10px; font-size: 12.5px; font-weight: 700; color: #E9E4FF; min-width: 0; overflow: hidden; }
.hr-card-f > span { display: flex; align-items: center; gap: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hr-card-f .ic { width: 14px; height: 14px; display: block; stroke-width: 2.2; }
.hr-card-go { width: 40px; height: 40px; border-radius: 20px; background: #fff; color: #1B1730; display: grid; place-items: center; flex: none; }
.hr-card-go .ic { width: 18px; height: 18px; stroke-width: 2.6; }
/* The "Sådan ved den det" sheet */
.hr-how-l { list-style: none; margin: 14px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.hr-how-l li { display: flex; gap: 10px; padding: 12px; border-radius: 16px; background: var(--surface-2); }
.hr-how-l li.on { box-shadow: inset 0 0 0 1.5px var(--c); }
.hr-how-l .hr-src-n { background: var(--line); color: var(--ink); margin-top: 1px; }
.hr-how-l li.on .hr-src-n { background: var(--c); color: #1B1730; }
.hr-how-l b { display: block; font-size: 14px; line-height: 19px; } .hr-how-l small { display: block; font-size: 12.5px; line-height: 17px; color: var(--muted); margin-top: 2px; }
.hr-how-sel { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; font-size: 12.5px; font-weight: 700; }
.hr-how-sel select { height: 44px; border-radius: 12px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: inherit; padding: 0 10px; }
.hr-up { margin-top: 14px; border-radius: 20px; border: 1.5px dashed #C3BBE3; padding: 14px; display: flex; flex-direction: column; gap: 6px; }
.hr-up-h { display: flex; align-items: center; gap: 8px; } .hr-up-k { font-size: 11.5px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; color: var(--muted); }
.hr-up-chip { height: 22px; padding: 0 9px; border-radius: 11px; background: var(--surface-2); color: var(--muted); font-size: 11.5px; font-weight: 800; display: flex; align-items: center; }
.hr-up h3 { margin: 0; font-family: var(--font-display); font-size: 19px; line-height: 24px; }
.hr-steps { list-style: none; margin: 4px 0 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.hr-steps li { background: var(--surface-2); border-radius: 14px; padding: 10px 9px; display: flex; flex-direction: column; gap: 6px; }
.hr-steps span { width: 18px; height: 18px; border-radius: 9px; background: var(--line); font-size: 11px; font-weight: 800; display: grid; place-items: center; }
.hr-steps .ic { width: 18px; height: 18px; color: var(--violet); } .hr-steps b { font-size: 12.5px; line-height: 16px; }
@keyframes hrup { from { opacity: 0; transform: translateY(10px); } }
@keyframes hrx { from { opacity: 0; transform: translateY(8px) scale(.97); } }
@keyframes hrdot { 0% { box-shadow: 0 0 0 0 rgba(110,231,183,.7); } 80%, 100% { box-shadow: 0 0 0 9px rgba(110,231,183,0); } }
@keyframes hrrip { 0% { transform: scale(.2); opacity: 0; } 15% { opacity: .9; } 100% { transform: scale(1.25); opacity: 0; } }
@keyframes hreq { 50% { transform: scaleY(.4); } }
@keyframes hrfade { from { opacity: 0; } }
@keyframes hrpop { from { opacity: 0; transform: scale(.94) translateY(-6px); } }
@media (prefers-reduced-motion: reduce) {
  .hr-top, .hr-sec, .hr-tile, .hr-hero-pic, .hr-dot.hr-live, .hr-rip, .hr-eq span, .hr-qbg, .hr-q { animation: none; }
  .hr-rip { opacity: 0; }
  .hr-tile, .hr-hero, .hr-go-dot, .hr-warm { transition: none; }
}
`;

const en = {
  "Bevægelse nu": "Motion now",
  "{n} min siden": "{n} min ago",
  "Lys tændt": "Lights on",
  Slukket: "Off",
  "Hjemme: {who}": "Home: {who}",
  Hjemme: "Home",
  "Denne skærm hører til {room} (Browser Mod)": "This screen belongs to {room} (Browser Mod)",
  "Denne skærm hører til {room}": "This screen belongs to {room}",
  "Din telefon er i {room} (Bermuda)": "Your phone is in {room} (Bermuda)",
  "Bevægelse for {n} min siden": "Motion {n} min ago",
  "Bevægelse lige nu": "Motion right now",
  "Hverdagsros gæt": "Hverdagsro's guess",
  Skærm: "Screen",
  "Intet rum": "No room",
  "Ikke fundet": "Not found",
  Bevægelse: "Motion",
  "{n} min": "{n} min",
  nu: "now",
  "Stille {n} min": "Quiet {n} min",
  Stille: "Quiet",
  "Ingen sensor": "No sensor",
  Vane: "Habit",
  gæt: "guess",
  "Ikke brugt": "Not used",
  "{n} af {total} lys": "{n} of {total} lights",
  "Lys slukket": "Lights off",
  "musik: {title}": "music: {title}",
  "lys tændt": "lights on",
  "lys slukket": "lights off",
  "bevægelse for {n} min siden": "motion {n} min ago",
  "Tryk for at åbne. Hold for genveje": "Tap to open. Hold for shortcuts",
  "Genveje for {room}": "Shortcuts for {room}",
  "Sluk lys": "Lights off",
  "Tænd lys": "Lights on",
  Åbn: "Open",
  Fastgjort: "Pinned",
  Fastgør: "Pin",
  "Hvor er du?": "Where are you?",
  "Her nu": "Here now",
  "Tryk for at åbne": "Tap to open",
  "Åbn {room}": "Open {room}",
  "Hvor er du? Vælg denne skærms rum": "Where are you? Choose this screen's room",
  "Hverdagsro har ikke set bevægelse eller lys endnu.": "Hverdagsro hasn't seen motion or lights yet.",
  "Vælg rum": "Choose room",
  "Vælg denne skærms rum": "Choose this screen's room",
  "Bruges nu": "In use now",
  "Sådan ved den det, og hvordan den kan vide mere": "How it knows, and how it could know more",
  "Sådan ved den det": "How it knows",
  "Mest sandsynlige først · hold for genveje": "Most likely first · hold for shortcuts",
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
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
roomPicker = own("hjemrum", roomPicker);
hereCard = own("hjemrum", hereCard);

export default { id: "hjemrum", views: {}, acts, inputs, css, en };
