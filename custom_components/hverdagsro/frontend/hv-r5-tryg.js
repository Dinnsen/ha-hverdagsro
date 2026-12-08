/* Hverdagsro – Rum, the Tryghed layer (0.32.0, owner: Agent 4). Prototype: V5Tryg. The contract is in hv-room5.js.
   The room's doors, windows, motion, smoke and water sensors, locks and cameras (roomSafety), the most recently active
   first; a calm status with "Tjek nu" (reads every sensor again) and Historik (→ Dagen i rummet); each row opens today
   in place (a 24-hour strip from the logbook); Ret pins a sensor to the top (roomCfg.fav) or hides it (roomCfg.hide).
   Also the small helpers the room's sheets share (Ting, Rest, Dag): savePrefs, liveSheet, sheetHead, moreInfo. */
import { esc, morph } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { setModule, own } from "./hv-text.js";
import * as K from "./hv-roomkit.js";

export const CHEV_R = `<svg viewBox="0 0 24 24" class="ic" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>`;

/* The layer's icon in the room's top: hidden while has() is false. */
export const LAYER = { key: "tryg", name: "Tryghed", icon: "shield", colorVar: "--ly-tryg", has: (ctx, room) => K.roomSafety(ctx, room).length > 0 };

/* ------------------------------------------------------------------ shared helpers for the room's sheets */
export const moreInfo = (ctx, id) => id && ctx.host.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: id }, bubbles: true, composed: true }));
export function roomOf(ctx, room) {
  const r = room && typeof room === "object" ? room : room ? K.findRoom(ctx, room) : null;
  return r ? K.meta(ctx, r) : null;
}
export function sheetHead(ctx, eyebrow, title, extra = "") {
  return `<div class="r5-sh-h"><span class="r5-grab" aria-hidden="true"></span><div><span class="eyebrow">${esc(eyebrow)}</span><h2>${esc(title)}</h2></div>${extra}<button class="r5-x" data-close aria-label="${esc(ctx.t("Luk"))}">${svg("x")}</button></div>`;
}
/* A sheet that keeps itself up to date: body() is drawn again while it is open (Home Assistant's states and the
   recorder's answers arrive after it opened), patched in place so a focused field and the scroll stay. */
export function liveSheet(ctx, mod, body, cls = "") {
  setModule(mod);
  let html = body();
  const s = ctx.sheet(`<div class="r5x-in">${html}</div>`, { cls: `r5-sheet ${cls}` });
  const inner = s.el.querySelector(".r5x-in");
  const refresh = () => {
    if (!s.el.isConnected) return clearInterval(iv);
    setModule(mod);
    let next = "";
    try {
      next = body();
    } catch (err) {
      console.error("Hverdagsro:", err);
      return;
    }
    if (next !== html) {
      html = next;
      morph(inner, next);
    }
  };
  const iv = setInterval(refresh, 700);
  s.refresh = refresh;
  return s;
}
/* Save a room choice: mine (room_prefs[room id], "kun for mig") when I am a member, else the family's (the room in
   Husbyggeren) for a parent; a member-less screen can't save. change(prefs) returns the new prefs. */
export async function savePrefs(ctx, room, change) {
  if (ctx.me) {
    const all = { ...(ctx.me.room_prefs || {}) };
    const next = change({ ...(all[room.id] || {}) });
    if (next && Object.keys(next).length) all[room.id] = next;
    else delete all[room.id];
    ctx.me.room_prefs = all;
    ctx.render();
    try {
      await ctx.ws("prefs", { member: ctx.me.id, prefs: { room_prefs: all } });
    } catch (err) {
      ctx.toast(String(err?.message || err));
    }
    return true;
  }
  if (ctx.isParent && !room.pseudo) {
    const house = JSON.parse(JSON.stringify(ctx.data?.house || {}));
    const r = (house.rooms || []).find((x) => x.id === room.id);
    if (!r) return false;
    r.page = change({ ...(r.page || {}) });
    await ctx.save("house", house);
    return true;
  }
  ctx.toast(ctx.t("Det kan kun gemmes af et medlem af familien"));
  return false;
}
export const hm = (ctx, d) => ctx.fmt.time(d);
const dayStart = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};
/* The intervals today an entity was "on" (open, moving, playing …), from the logbook and its state now. */
export function spansToday(ctx, events, id, isOn) {
  const t0 = +dayStart(), now = Date.now();
  const evs = (events || []).filter((e) => e.id === id && e.state != null).sort((a, b) => a.when - b.when);
  const out = [];
  let start = null;
  // Before the day's first change it was the opposite of that change; with no change today it is as it is now,
  // since it last changed.
  const cur = ctx.hass.states[id];
  if (evs.length) {
    if (!isOn(evs[0].state) && evs[0].state !== "unavailable") start = t0;
  } else if (isOn(cur?.state)) start = Math.max(t0, +new Date(cur.last_changed || 0) || t0);
  for (const e of evs) {
    const on = isOn(e.state);
    if (on && start == null) start = +e.when;
    else if (!on && start != null) {
      out.push([start, +e.when]);
      start = null;
    }
  }
  if (start != null && isOn(ctx.hass.states[id]?.state)) out.push([start, now]);
  else if (start != null) out.push([start, Math.min(now, start + 60000)]);
  return out.map(([a, b]) => [Math.max(t0, a), Math.min(now, Math.max(b, a))]);
}

/* ------------------------------------------------------------------ the layer */
const UI = {}; // room id → { exp, edit, scan, checked, swN }
const ui = (id) => (UI[id] ||= { exp: null, edit: false, scan: 0, scanning: false, checked: null, swN: 0, bad: 0 });
const ALARM = new Set(["smoke", "moisture", "gas", "carbon_monoxide"]);
const OPENING = new Set(["door", "window", "opening", "garage_door"]);
const MOVING = new Set(["motion", "occupancy", "presence"]);
const kindOf = (k) => (MOVING.has(k) ? "motion" : OPENING.has(k) ? (k === "window" ? "window" : "door") : ALARM.has(k) ? (k === "moisture" ? "water" : "smoke") : k === "lock" ? "lock" : k === "camera" ? "camera" : "other");
const onOf = (kind) => (kind === "lock" ? (s) => s === "unlocked" || s === "open" || s === "opening" : kind === "camera" ? (s) => s === "recording" || s === "streaming" : (s) => s === "on");
const PRETTY = { zha: "ZHA", mqtt: "MQTT", zwave_js: "Z-Wave", hue: "Hue", deconz: "deCONZ", homekit_controller: "HomeKit", matter: "Matter", shelly: "Shelly", tuya: "Tuya", unifiprotect: "UniFi Protect", frigate: "Frigate", ring: "Ring", aqara: "Aqara", tado: "tado°", netatmo: "Netatmo", ajax: "Ajax", verisure: "Verisure", nest: "Nest", ecobee: "ecobee", template: "Template", group: "Group", demo: "Demo" };
const pretty = (p) => PRETTY[p] || (p ? p.charAt(0).toUpperCase() + p.slice(1).replace(/_/g, " ") : "");
const devOf = (ctx, id) => {
  const d = ctx.hass.entities?.[id]?.device_id;
  return d ? ctx.hass.devices?.[d] || null : null;
};

/* Drawings, 72 × 72, calm and played once (reduced motion: still). */
function art(kind, swCls, tags) {
  if (kind === "motion")
    return `<svg viewBox="0 0 72 72" aria-hidden="true"><path d="M14 10h44" stroke="var(--v5t-soft)" stroke-width="2" stroke-linecap="round"/>${[0.4, 1.2, 2]
      .map((d) => `<circle class="v5t-rp" cx="36" cy="33" r="9" fill="none" stroke="#2FB57A" stroke-width="2" opacity="0" style="animation-delay:${d}s"/>`)
      .join("")}<path d="M36 10v8" stroke="var(--v5t-ink)" stroke-width="2.2" stroke-linecap="round"/><rect x="26" y="18" width="20" height="30" rx="9" fill="#fff" stroke="var(--v5t-ink)" stroke-width="2.2"/><circle cx="36" cy="30" r="5" fill="#1B1730"/><circle cx="37.6" cy="28.4" r="1.4" fill="#9FE3C4"/><circle cx="36" cy="41" r="2.6" fill="none" stroke="var(--v5t-ink)" stroke-width="1.6"/><path d="M16 62h40" stroke="var(--v5t-soft)" stroke-width="2" stroke-linecap="round"/></svg>`;
  if (kind === "door" || kind === "window") {
    const win = kind === "window";
    const frame = win ? `<rect x="14" y="14" width="44" height="40" fill="url(#v5t-sky)"/><circle cx="48" cy="22" r="2.2" fill="#FFE3AE"/>` : `<rect x="20" y="10" width="32" height="52" fill="url(#v5t-sky)"/><circle cx="44" cy="20" r="2.2" fill="#FFE3AE"/><path d="M20 50c6-3 10-3 16-1s10 2 16-1v14H20z" fill="#2E4A3E"/>`;
    const leaf = win
      ? `<g class="${swCls}"><rect x="14" y="14" width="44" height="40" fill="#F6FBF8" stroke="var(--v5t-ink)" stroke-width="2"/><rect x="18.5" y="18.5" width="35" height="31" rx="1.5" fill="#D9F0E4" stroke="#7FCBA6" stroke-width="1.2"/><path d="M22 22l7 7M22 28l4 4" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></g><path d="M12 56V12h48v44z" fill="none" stroke="var(--v5t-ink)" stroke-width="2.4" stroke-linejoin="round"/>`
      : `<g class="${swCls}"><rect x="20" y="10" width="32" height="52" fill="#F6FBF8" stroke="var(--v5t-ink)" stroke-width="2"/><rect x="24.5" y="14.5" width="23" height="43" rx="1.5" fill="#D9F0E4" stroke="#7FCBA6" stroke-width="1.2"/><path d="M27 18l7 7M27 24l4 4" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><rect x="45" y="34" width="3" height="8" rx="1.5" fill="var(--v5t-ink)"/></g><path d="M18 63V8h36v55" fill="none" stroke="var(--v5t-ink)" stroke-width="2.4" stroke-linejoin="round"/><path d="M12 63h48" stroke="var(--v5t-ink)" stroke-width="2.4" stroke-linecap="round"/>`;
    return `<svg viewBox="0 0 72 72" aria-hidden="true"><defs><linearGradient id="v5t-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2B3A66"/><stop offset="1" stop-color="#4E6A8F"/></linearGradient></defs>${frame}${leaf}</svg>${tags}`;
  }
  if (kind === "smoke")
    return `<svg viewBox="0 0 72 72" aria-hidden="true"><path d="M8 16h56" stroke="var(--v5t-soft)" stroke-width="2" stroke-linecap="round"/><circle class="v5t-br" cx="36" cy="38" r="6" fill="#2FB57A" opacity=".18"/><path d="M16 18h40v4a14 14 0 0 1-14 14H30a14 14 0 0 1-14-14z" fill="#fff" stroke="var(--v5t-ink)" stroke-width="2.2" stroke-linejoin="round"/><path d="M23 24h26M25 28h22" stroke="#9FD6BB" stroke-width="1.6" stroke-linecap="round"/><circle cx="36" cy="38" r="3" fill="#2FB57A" stroke="#fff" stroke-width="1.2"/><path d="M26 52c2-2 2-4 0-6M36 56c2-2 2-4 0-6M46 52c2-2 2-4 0-6" fill="none" stroke="var(--v5t-soft)" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  if (kind === "water")
    return `<svg viewBox="0 0 72 72" aria-hidden="true"><path d="M12 58h48" stroke="var(--v5t-soft)" stroke-width="2" stroke-linecap="round"/><rect x="22" y="40" width="28" height="14" rx="5" fill="#fff" stroke="var(--v5t-ink)" stroke-width="2.2"/><circle class="v5t-br" cx="36" cy="47" r="3" fill="#2FB57A" opacity=".18"/><circle cx="36" cy="47" r="2.4" fill="#2FB57A"/><path class="v5t-drop" d="M36 12c5 7 8 11 8 15a8 8 0 0 1-16 0c0-4 3-8 8-15z" fill="#D9F0E4" stroke="var(--v5t-ink)" stroke-width="2"/></svg>`;
  if (kind === "lock")
    return `<svg viewBox="0 0 72 72" aria-hidden="true"><path class="${swCls}" d="M26 32v-8a10 10 0 0 1 20 0v8" fill="none" stroke="var(--v5t-ink)" stroke-width="3" stroke-linecap="round"/><rect x="20" y="32" width="32" height="26" rx="7" fill="#fff" stroke="var(--v5t-ink)" stroke-width="2.4"/><circle cx="36" cy="43" r="3.2" fill="var(--v5t-ink)"/><path d="M36 45v6" stroke="var(--v5t-ink)" stroke-width="2.4" stroke-linecap="round"/></svg>`;
  if (kind === "camera")
    return `<svg viewBox="0 0 72 72" aria-hidden="true"><path d="M10 14h18" stroke="var(--v5t-soft)" stroke-width="2" stroke-linecap="round"/><path d="M18 14v10" stroke="var(--v5t-ink)" stroke-width="2.4"/><rect x="14" y="24" width="36" height="20" rx="8" fill="#fff" stroke="var(--v5t-ink)" stroke-width="2.4"/><circle cx="40" cy="34" r="5" fill="#1B1730"/><circle class="v5t-br" cx="22" cy="30" r="2" fill="#2FB57A"/><path class="v5t-cone" d="M45 34l17-9v18z" fill="#2FB57A" opacity=".16"/></svg>`;
  return `<svg viewBox="0 0 72 72" aria-hidden="true"><path d="M36 14l18 7v13c0 10-7.6 17.8-18 20-10.4-2.2-18-10-18-20V21z" fill="rgba(47,181,122,.12)" stroke="var(--v5t-ink)" stroke-width="2.2" stroke-linejoin="round"/><circle class="v5t-br" cx="36" cy="34" r="4" fill="#2FB57A" opacity=".2"/></svg>`;
}

function rowsOf(ctx, room) {
  const cfg = K.roomCfg(ctx, room);
  const items = K.roomSafety(ctx, room);
  const bats = K.roomBatteries(ctx, room);
  const batOf = (id) => {
    const d = ctx.hass.entities?.[id]?.device_id;
    return d ? bats.find((b) => b.level != null && ctx.hass.entities?.[b.id]?.device_id === d) || null : null;
  };
  return {
    cfg,
    vis: items.filter((i) => !cfg.hide.includes(i.id)).map((i) => ({ ...i, k: kindOf(i.kind), pinned: cfg.fav.includes(i.id), bat: batOf(i.id) })).sort((a, b) => b.pinned - a.pinned || b.at - a.at),
    hidden: items.filter((i) => cfg.hide.includes(i.id)),
  };
}
function subOf(ctx, it) {
  const t = ctx.t, s = it.state, when = it.at && +it.at > 0 ? it.at : null;
  const since = (txt) => (when ? t(txt, { t: hm(ctx, when) }) : "");
  if (s === "unavailable" || s === "unknown") return t("Svarer ikke");
  if (it.k === "motion") {
    if (it.on) return t("Bevægelse nu");
    const min = when ? Math.round((Date.now() - when) / 60000) : null;
    return min == null ? t("Ingen bevægelse") : min < 60 ? t("Sidst for {n} min. siden", { n: min }) : since("Sidst {t}");
  }
  if (it.k === "door" || it.k === "window") return it.on ? since("Åben siden {t}") || t("Åben") : since("Lukket siden {t}") || t("Lukket");
  if (it.k === "smoke") return it.on ? t("Alarm!") : t("Ingen røg");
  if (it.k === "water") return it.on ? t("Vand!") : t("Tørt");
  if (it.k === "lock") return s === "locked" ? since("Låst siden {t}") || t("Låst") : s === "jammed" ? t("Sidder fast") : since("Låst op siden {t}") || t("Låst op");
  if (it.k === "camera") return ctx.hass.formatEntityState ? ctx.hass.formatEntityState(ctx.hass.states[it.id]) : s;
  return it.on ? t("Aktiv") : t("Rolig");
}
const isToday = (d) => d && +d >= +dayStart();
function badgeOf(ctx, it) {
  if (it.k === "smoke" || it.k === "water") return it.on ? ctx.t("Alarm") : ctx.t("Rolig");
  if (!it.at || +it.at <= 0) return "";
  return isToday(it.at) ? hm(ctx, it.at) : ctx.fmt.date(it.at, { day: "numeric", month: "short" });
}
const pc = (t) => `${Math.max(0, Math.min(100, ((t - +dayStart()) / 864e5) * 100)).toFixed(2)}%`;
function detail(ctx, room, it, events, st) {
  const t = ctx.t;
  const dev = devOf(ctx, it.id);
  const model = dev ? [dev.manufacturer, dev.model].filter(Boolean).join(" ") || dev.name_by_user || dev.name : ctx.name(it.id);
  const spans = events ? spansToday(ctx, events, it.id, onOf(it.k)) : [];
  const nowPc = pc(Date.now());
  const glow = it.k === "door" || it.k === "window" || it.k === "lock";
  const labels = glow
    ? spans.slice(-2).map(([a, b]) => {
        const min = Math.max(1, Math.round((b - a) / 60000));
        return `<span class="v5t-lbl" style="left:${pc(a)}">${esc(hm(ctx, a))} · ${esc(t("{n} min.", { n: min }))}</span>`;
      })
    : [];
  const chips = [];
  if (events == null) chips.push(t("Henter i dag …"));
  else if (it.k === "door" || it.k === "window") chips.push(spans.length === 1 ? t("Åbnet én gang i dag") : spans.length ? t("Åbnet {n} gange i dag", { n: spans.length }) : t("Ikke åbnet i dag"));
  else if (it.k === "motion") chips.push(spans.length === 1 ? t("Bevægelse én gang i dag") : spans.length ? t("Bevægelse {n} gange i dag", { n: spans.length }) : t("Ingen bevægelse i dag"));
  else if (it.k === "smoke" || it.k === "water") chips.push(spans.length === 1 ? t("Én alarm i dag") : spans.length ? t("{n} alarmer i dag", { n: spans.length }) : t("Ingen alarm i dag"));
  else if (it.k === "lock") chips.push(spans.length === 1 ? t("Låst op én gang i dag") : spans.length ? t("Låst op {n} gange i dag", { n: spans.length }) : t("Låst hele dagen"));
  if (!labels.length && events && !spans.length && (it.k === "smoke" || it.k === "water")) labels.push(`<span class="v5t-lbl" style="left:40%">${esc(it.k === "smoke" ? t("Ingen røg i dag") : t("Intet vand i dag"))}</span>`);
  return `<div class="v5t-det">
    <span class="v5t-k">${esc(model)} · ${esc(t("i dag"))}</span>
    <div class="v5t-strip" aria-hidden="true">${labels.join("")}<span class="v5t-track"></span><span class="v5t-past" style="width:${nowPc}"></span>
      ${spans.map(([a, b]) => `${glow ? `<span class="v5t-glow ${st.swN % 2 ? "b" : "a"}" style="left:${pc(a)}"></span>` : ""}<span class="v5t-span${glow ? " g" : ""}" style="left:${pc(a)};width:max(${glow ? 6 : 3}px,${(((b - a) / 864e5) * 100).toFixed(2)}%)"></span>`).join("")}
      <span class="v5t-now" style="left:${nowPc}"></span>${["00", "06", "12", "18", "24"].map((h, i) => `<span class="v5t-h" style="${i === 0 ? "left:0" : i === 4 ? "right:0" : `left:${i * 25}%;transform:translateX(-50%)`}">${h}</span>`).join("")}</div>
    <div class="v5t-chips">${chips.map((c) => `<span class="v5t-chip">${svg("check")}${esc(c)}</span>`).join("")}</div>
    ${
      glow && spans.length
        ? `<div class="v5t-acts"><button class="v5t-btn soft" data-act="v5t-replay" data-room="${esc(room.id)}">${svg("play")}${esc(t("Afspil åbningerne"))}</button>${it.bat ? `<button class="v5t-btn bat" data-act="r5-open" data-k="ting" aria-label="${esc(t("Batteri {v} procent. Åbn vedligehold", { v: Math.round(it.bat.level) }))}">${esc(t("Batteri {v} %", { v: Math.round(it.bat.level) }))}${CHEV_R}</button>` : ""}</div>`
        : it.bat && it.bat.level <= 20
          ? `<div class="v5t-acts"><button class="v5t-btn bat" data-act="r5-open" data-k="ting">${esc(t("Batteri {v} %", { v: Math.round(it.bat.level) }))}${CHEV_R}</button></div>`
          : ""
    }
    <button class="v5t-more" data-act="v5t-more" data-id="${esc(it.id)}">${esc(t("Mere i Home Assistant"))}</button>
  </div>`;
}

/* layer(ctx, room, { layout: "narrow" | "wide", open: (key, arg) => void }) → { html, after?(rootEl) } */
export function layer(ctx, room, opts = {}) {
  const r = roomOf(ctx, room);
  if (!r) return { html: "" };
  const t = ctx.t, st = ui(r.id);
  const { vis, hidden } = rowsOf(ctx, r);
  const all = [...vis, ...hidden.map((i) => ({ ...i, k: kindOf(i.kind) }))];
  const alarm = vis.filter((i) => (i.k === "smoke" || i.k === "water") && i.on);
  const open = vis.filter((i) => ((i.k === "door" || i.k === "window") && i.on) || (i.k === "lock" && i.state !== "locked" && i.state !== "unavailable"));
  const off = vis.filter((i) => i.state === "unavailable");
  const level = alarm.length ? "alarm" : open.length ? "open" : "calm";
  const events = K.roomToday(ctx, all.map((i) => i.id));
  const alarmIds = all.filter((i) => i.k === "smoke" || i.k === "water").map((i) => i.id);
  const alarmsToday = events ? alarmIds.reduce((n, id) => n + spansToday(ctx, events, id, (s) => s === "on").length, 0) : null;
  const title = level === "alarm" ? t("Alarm: {name}", { name: alarm[0].name }) : level === "open" ? (open.length === 1 ? t("{name} er åben", { name: open[0].name }) : t("{n} er åbne", { n: open.length })) : t("Alt er roligt");
  const sub1 = alarm.length ? t("Tjek rummet nu") : alarmsToday === 1 ? t("Én alarm i dag") : alarmsToday ? t("{n} alarmer i dag", { n: alarmsToday }) : t("Ingen alarmer i dag");
  const plats = [...new Set(all.map((i) => pretty(ctx.platform(i.id))).filter(Boolean))].slice(0, 2);
  const KN = { door: t("dør"), window: t("vindue"), motion: t("bevægelse"), smoke: t("røg"), water: t("vand"), lock: t("lås"), camera: t("kamera"), other: t("sensor") };
  const kinds = [...new Set(all.map((i) => KN[i.k]))];
  const kindTxt = kinds.length > 1 ? `${kinds.slice(0, -1).join(", ")} ${t("og")} ${kinds[kinds.length - 1]}` : kinds[0] || "";
  const sub2 = st.scanning ? t("Tjekker sensorerne …") : st.checked ? (st.bad ? t("{n} svarer ikke · tjekket {t}", { n: st.bad, t: hm(ctx, st.checked) }) : t("Alle svarer · tjekket {t}", { t: hm(ctx, st.checked) })) : [plats.join(", "), kindTxt].filter(Boolean).join(" · ");
  const home = K.personsHome ? K.personsHome(ctx) : [];
  const rows = vis
    .map((it, i) => {
      const exp = st.exp === it.id && !st.edit;
      const delay = st.scan ? 0.25 + ((i + 0.5) / Math.max(1, vis.length)) * 1.35 : 0.5 + i * 0.35;
      const sw = st.swN % 2 ? "b" : "a";
      const tags =
        it.k === "door" || it.k === "window"
          ? (events ? spansToday(ctx, events, it.id, onOf(it.k)).slice(-2) : []).map(([a], j) => `<span class="v5t-tag t${j + 1}${sw}" aria-hidden="true">${esc(hm(ctx, a))}</span>`).join("")
          : "";
      const bad = it.state === "unavailable" || it.state === "unknown";
      const warn = (it.k === "smoke" || it.k === "water") && it.on;
      return `<div class="v5t-row${exp ? " exp" : ""}${i ? " sep" : ""}">
        <button class="v5t-rb" data-act="v5t-row" data-room="${esc(r.id)}" data-id="${esc(it.id)}" aria-expanded="${exp}" aria-label="${esc(`${it.name}: ${subOf(ctx, it)}. ${st.edit ? "" : exp ? t("Skjul i dag") : t("Vis i dag")}`)}">
          <span class="v5t-art k-${it.k}${warn ? " warn" : ""}${bad ? " bad" : ""}">${art(it.k, `v5t-sw${sw}`, tags)}<span class="v5t-dot ${st.scan % 2 ? "pb" : "pa"}" style="animation-delay:${delay.toFixed(2)}s"></span></span>
          <span class="v5t-txt"><b>${esc(it.name)}</b><span>${esc(subOf(ctx, it))}</span>${it.bat && it.bat.level <= 20 ? `<span class="v5t-bat"><svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true"><rect x="1" y="1" width="17" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="19" y="4" width="2" height="4" rx="1" fill="currentColor"/><rect class="v5t-batf" x="3" y="3" width="${Math.max(1.5, (13 * it.bat.level) / 100).toFixed(1)}" height="6" rx="1" fill="#E58A0C"/></svg>${esc(t("Batteri {v} %", { v: Math.round(it.bat.level) }))}</span>` : ""}</span>
          <span class="v5t-end"><span class="v5t-badge${it.pinned ? " pin" : ""}${warn ? " warn" : ""}">${esc((it.pinned ? t("Fast") + " · " : "") + badgeOf(ctx, it))}</span><span class="v5t-chev${exp ? " up" : ""}${st.edit ? " gone" : ""}">${svg("down")}</span></span>
        </button>
        ${
          st.edit
            ? `<span class="v5t-edit"><button class="v5t-btn${it.pinned ? " dark" : " line"}" data-act="v5t-pin" data-room="${esc(r.id)}" data-id="${esc(it.id)}" aria-pressed="${it.pinned}" aria-label="${esc(it.pinned ? t("Fjern {name} fra toppen", { name: it.name }) : t("Fastgør {name} øverst", { name: it.name }))}">${svg("pin")}${esc(it.pinned ? t("Fastgjort") : t("Fastgør"))}</button><button class="v5t-btn line v5t-icb" data-act="v5t-hide" data-room="${esc(r.id)}" data-id="${esc(it.id)}" aria-label="${esc(t("Skjul {name} i Tryghed", { name: it.name }))}">${svg("eye")}</button></span>`
            : ""
        }
        ${exp ? detail(ctx, r, it, events, st) : ""}
      </div>`;
    })
    .join("");
  // What you hid is only shown while Ret is on (there you can show it again).
  const hid = hidden.length && st.edit
    ? `<div class="v5t-hid"><span class="v5t-k">${esc(t("Skjult af dig"))}</span>${hidden.map((i) => `<div class="v5t-hrow"><span>${esc(i.name)}</span><button class="v5t-btn soft" data-act="v5t-show" data-room="${esc(r.id)}" data-id="${esc(i.id)}" aria-label="${esc(t("Vis {name} igen", { name: i.name }))}">${esc(t("Vis igen"))}</button></div>`).join("")}</div>`
    : "";
  const html = `<div class="v5t${opts.layout === "wide" ? " wide" : ""}" data-room="${esc(r.id)}">
    <section class="v5t-card v5t-status ${level}">
      <div class="v5t-sh">
        <span class="v5t-halo ${st.scan % 2 ? "v5t-hb" : "v5t-ha"}">${level === "calm" ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="v5t-draw" pathLength="1" d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path class="v5t-draw2" pathLength="1" d="M8.5 12l2.5 2.5 4.5-5"/></svg>` : svg(level === "alarm" ? "bell" : "door")}</span>
        <span class="v5t-st" aria-live="polite"><h2>${esc(title)}</h2><span class="v5t-s1">${esc(sub1)}</span><span class="v5t-s2">${esc(sub2)}</span></span>
        ${home.length ? `<span class="v5t-avs" role="img" aria-label="${esc(t("Hjemme: {who}", { who: home.map((m) => m.name).join(", ") }))}">${home.slice(0, 3).map((m) => ctx.avatar(m.id, "v5t-av")).join("")}</span>` : ""}
      </div>
      <div class="v5t-two">
        <button class="v5t-btn go" data-act="v5t-check" data-room="${esc(r.id)}" aria-busy="${st.scanning}" aria-label="${esc(t("Tjek nu: læs alle sensorerne igen"))}">${svg("wave")}${esc(st.scanning ? t("Tjekker …") : t("Tjek nu"))}</button>
        <button class="v5t-btn soft" data-act="r5-open" data-k="dag" aria-label="${esc(t("Historik: åbn dagen i {room}", { room: r.name }))}">${svg("clock")}${esc(t("Historik"))}${CHEV_R}</button>
      </div>
    </section>
    ${off.length ? `<p class="v5t-off">${esc(t("{n} svarer ikke lige nu", { n: off.length }))}</p>` : ""}
    <div class="v5t-lh"><span>${esc(t("Senest aktiv først"))}</span><button class="v5t-btn${st.edit ? " dark" : " line"}" data-act="v5t-edit" data-room="${esc(r.id)}" aria-pressed="${st.edit}" aria-label="${esc(st.edit ? t("Færdig med at rette") : t("Ret: fastgør eller skjul sensorer"))}">${esc(st.edit ? t("Færdig") : t("Ret"))}</button></div>
    <section class="v5t-card v5t-list">${rows || `<p class="v5t-none">${esc(st.edit ? t("Alt er skjult. Vis det igen herunder.") : t("Alt er skjult. Tryk Ret for at vise det igen."))}</p>`}${st.scanning ? `<span class="v5t-scan" aria-hidden="true"></span>` : ""}</section>
    ${hid}
  </div>`;
  return { html };
}

/* ------------------------------------------------------------------ acts */
const roomFrom = (ctx, el) => roomOf(ctx, el.dataset.room || el.closest("[data-room]")?.dataset.room);
const acts = {
  "v5t-row": (el, ev, ctx) => {
    const st = ui(el.dataset.room);
    if (st.edit) return;
    st.exp = st.exp === el.dataset.id ? null : el.dataset.id;
    ctx.render(true);
  },
  "v5t-edit": (el, ev, ctx) => {
    const st = ui(el.dataset.room);
    st.edit = !st.edit;
    st.exp = null;
    ctx.render(true);
  },
  "v5t-replay": (el, ev, ctx) => {
    ui(el.dataset.room).swN++;
    ctx.render(true);
  },
  "v5t-more": (el, ev, ctx) => moreInfo(ctx, el.dataset.id),
  "v5t-check": (el, ev, ctx) => {
    const r = roomFrom(ctx, el), st = r && ui(r.id);
    if (!r || st.scanning) return;
    st.scanning = true;
    st.scan++;
    st.checked = null;
    const ids = K.roomSafety(ctx, r).map((i) => i.id).filter((id) => !id.startsWith("camera."));
    if (ids.length) ctx.call("homeassistant", "update_entity", { entity_id: ids }).catch(() => {});
    ctx.render(true);
    setTimeout(() => {
      st.scanning = false;
      st.checked = new Date();
      st.bad = K.roomSafety(ctx, r).filter((i) => i.state === "unavailable" || i.state === "unknown").length;
      ctx.render();
    }, 1900);
  },
  "v5t-pin": (el, ev, ctx) => {
    const r = roomFrom(ctx, el), id = el.dataset.id;
    if (!r) return;
    const fav = K.roomCfg(ctx, r).fav;
    return savePrefs(ctx, r, (p) => ({ ...p, fav: fav.includes(id) ? fav.filter((x) => x !== id) : [...fav, id] }));
  },
  "v5t-hide": (el, ev, ctx) => {
    const r = roomFrom(ctx, el), id = el.dataset.id;
    if (!r) return;
    const c = K.roomCfg(ctx, r);
    if (ui(r.id).exp === id) ui(r.id).exp = null;
    return savePrefs(ctx, r, (p) => ({ ...p, hide: [...new Set([...c.hide, id])], fav: c.fav.filter((x) => x !== id) }));
  },
  "v5t-show": (el, ev, ctx) => {
    const r = roomFrom(ctx, el), id = el.dataset.id;
    if (!r) return;
    const c = K.roomCfg(ctx, r);
    return savePrefs(ctx, r, (p) => ({ ...p, hide: c.hide.filter((x) => x !== id) }));
  },
};

const css = `
.v5t { --v5t-ink: #1C7A4F; --v5t-soft: #CFE7DA; --v5t-bg: color-mix(in srgb, #2FB57A 11%, var(--surface)); --v5t-chip: color-mix(in srgb, #2FB57A 16%, var(--surface)); --v5t-chipink: #14583A; --v5t-amber: #B45309; display: flex; flex-direction: column; gap: 12px; padding: 0 16px; color: var(--ink); }
@media (prefers-color-scheme: dark) { :host(:not([data-theme="light"])) .v5t { --v5t-ink: #6EE7B7; --v5t-soft: #2F5141; --v5t-chipink: #9FE3C4; --v5t-amber: #FDBA74; } }
:host([data-theme="dark"]) .v5t { --v5t-ink: #6EE7B7; --v5t-soft: #2F5141; --v5t-chipink: #9FE3C4; --v5t-amber: #FDBA74; }
.v5t-card { position: relative; overflow: hidden; background: var(--surface); border-radius: 24px; box-shadow: var(--r5-card-shadow); animation: v5tup .55s cubic-bezier(.2,.9,.3,1) both; }
.v5t-status { padding: 16px; display: flex; flex-direction: column; gap: 14px; }
.v5t-sh { min-height: 56px; display: flex; align-items: center; gap: 12px; }
.v5t-halo { width: 56px; height: 56px; flex: none; border-radius: 18px; background: var(--v5t-bg); color: var(--v5t-ink); display: grid; place-items: center; }
.v5t-halo.v5t-ha { animation: v5tha 2.2s ease-out 1.4s 1 both; } .v5t-halo.v5t-hb { animation: v5thb 2.2s ease-out 1.8s 1 both; }
.v5t-halo svg { width: 32px; height: 32px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.v5t-halo .v5t-draw { fill: rgba(47,181,122,.12); }
.v5t-status.open .v5t-halo { background: color-mix(in srgb, #E58A0C 16%, var(--surface)); color: var(--v5t-amber); }
.v5t-status.alarm .v5t-halo { background: color-mix(in srgb, #D9473B 18%, var(--surface)); color: var(--bad); animation: v5tal 1.2s ease-in-out 3; }
.v5t-st { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.v5t-st h2 { margin: 0; font-family: var(--font-display); font-size: 22px; font-weight: 800; line-height: 24px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5t-s1 { font-size: 12.5px; font-weight: 600; line-height: 16px; color: var(--v5t-ink); white-space: nowrap; }
.v5t-status.alarm .v5t-s1 { color: var(--bad); }
.v5t-s2 { font-size: 12.5px; line-height: 16px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5t-avs { display: flex; flex: none; } .v5t-avs .av { width: 30px; height: 30px; font-size: 12.5px; box-shadow: 0 0 0 2px var(--surface); } .v5t-avs .av + .av { margin-left: -6px; }
.v5t-two { display: flex; gap: 8px; }
.v5t-btn { height: 44px; min-width: 44px; border: 0; border-radius: 14px; padding: 0 14px; font: 800 14px var(--font-body); color: var(--ink); background: var(--surface-2); display: inline-flex; align-items: center; justify-content: center; gap: 7px; cursor: pointer; transition: transform .18s ease; -webkit-tap-highlight-color: transparent; }
.v5t-btn:active { transform: scale(.97); } .v5t-btn:focus-visible, .v5t-rb:focus-visible { outline: 2px solid var(--v5t-ink); outline-offset: 2px; }
.v5t-btn .ic { width: 18px; height: 18px; stroke-width: 2.2; }
.v5t-two .v5t-btn { flex: 1; min-width: 0; }
.v5t-btn.go { background: var(--v5t-chip); color: var(--v5t-chipink); }
.v5t-btn.line { background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); font-size: 13.5px; }
.v5t-btn.dark { background: var(--ink); color: var(--surface); font-size: 13.5px; }
.v5t-btn.v5t-icb { padding: 0; width: 44px; flex: none; }
.v5t-btn.bat { flex: none; padding: 0 12px; background: color-mix(in srgb, #E58A0C 16%, var(--surface)); color: var(--v5t-amber); font-size: 12.5px; }
.v5t-lh { min-height: 44px; display: flex; align-items: center; gap: 8px; }
.v5t-lh > span, .v5t-k { flex: 1; min-width: 0; font-size: 11.5px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; color: var(--muted); line-height: 15px; }
.v5t-lh .v5t-btn { min-width: 64px; }
.v5t-off { margin: -4px 4px 0; font-size: 12.5px; font-weight: 700; color: var(--warn); }
.v5t-list { padding: 8px; display: flex; flex-direction: column; animation-delay: .14s; }
.v5t-row { display: flex; flex-direction: column; } .v5t-row.sep { border-top: 1px solid var(--line); }
.v5t-rb { width: 100%; min-height: 88px; border: 0; border-radius: 18px; background: transparent; padding: 8px; display: flex; align-items: center; gap: 12px; text-align: left; color: inherit; font: inherit; cursor: pointer; }
.v5t-art { position: relative; width: 72px; height: 72px; flex: none; border-radius: 18px; background: var(--v5t-bg); overflow: hidden; }
.v5t-art svg { position: absolute; inset: 0; width: 72px; height: 72px; }
.v5t-art.warn { background: color-mix(in srgb, #D9473B 16%, var(--surface)); } .v5t-art.bad { filter: grayscale(1); opacity: .6; }
.v5t-dot { position: absolute; right: 6px; top: 6px; width: 9px; height: 9px; border-radius: 5px; background: #2FB57A; }
.v5t-art.warn .v5t-dot { background: var(--bad); } .v5t-art.bad .v5t-dot { background: var(--muted); }
.v5t-dot.pa { animation: v5tpa 1.6s ease-out 1 both; } .v5t-dot.pb { animation: v5tpb 1.6s ease-out 1 both; }
.v5t-rp { transform-box: fill-box; transform-origin: center; animation: v5trp 2.6s cubic-bezier(.2,.6,.35,1) 2 both; }
.v5t-br { transform-box: fill-box; transform-origin: center; animation: v5tbr 3.4s ease-in-out 1.6s 3 both; }
.v5t-swa { transform-box: fill-box; transform-origin: left center; animation: v5tswa 7.5s cubic-bezier(.45,0,.35,1) .9s 1 both; }
.v5t-swb { transform-box: fill-box; transform-origin: left center; animation: v5tswb 7.5s cubic-bezier(.45,0,.35,1) .2s 1 both; }
.k-lock .v5t-swa, .k-lock .v5t-swb { transform-origin: right bottom; animation-name: v5tlock; animation-duration: 2.4s; }
.v5t-tag { position: absolute; left: 8px; right: 8px; bottom: 5px; height: 18px; border-radius: 9px; background: #fff; color: #1C7A4F; font-size: 11.5px; font-weight: 800; line-height: 18px; text-align: center; opacity: 0; }
.v5t-tag.t1a { animation: v5tt1a 7.5s ease .9s 1 both; } .v5t-tag.t1b { animation: v5tt1b 7.5s ease .2s 1 both; }
.v5t-tag.t2a { animation: v5tt2a 7.5s ease .9s 1 both; } .v5t-tag.t2b { animation: v5tt2b 7.5s ease .2s 1 both; }
.v5t-txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.v5t-txt b { font-size: 15px; line-height: 19px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5t-txt > span { font-size: 13px; font-weight: 600; line-height: 17px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5t-txt > .v5t-bat { height: 20px; display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 800; color: var(--v5t-amber); }
.v5t-batf { animation: v5tbat 1.3s ease-in-out 2.4s 3 both; }
.v5t-end { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; flex: none; }
.v5t-badge { height: 24px; padding: 0 9px; border-radius: 12px; font-size: 12px; font-weight: 800; line-height: 24px; white-space: nowrap; background: var(--v5t-chip); color: var(--v5t-chipink); }
.v5t-badge:empty { display: none; }
.v5t-badge.pin { background: var(--ink); color: var(--surface); } .v5t-badge.warn { background: var(--bad); color: #fff; }
.v5t-chev { display: grid; width: 16px; height: 16px; color: var(--muted); transition: transform .35s cubic-bezier(.3,.7,.3,1); } .v5t-chev .ic { width: 16px; height: 16px; stroke-width: 2.4; }
.v5t-chev.up { transform: rotate(180deg); } .v5t-chev.gone { opacity: 0; }
.v5t-edit { display: flex; gap: 8px; padding: 0 8px 8px; animation: v5tin .45s cubic-bezier(.2,.9,.3,1) both; }
.v5t-edit .v5t-btn:first-child { flex: 1; min-width: 0; font-size: 12.5px; } .v5t-edit .ic { width: 16px; height: 16px; }
.v5t-det { padding: 2px 8px 10px; display: flex; flex-direction: column; gap: 10px; animation: v5tin .45s cubic-bezier(.2,.9,.3,1) both; }
.v5t-strip { position: relative; height: 58px; }
.v5t-lbl { position: absolute; top: 0; transform: translateX(-50%); font-size: 11.5px; font-weight: 800; line-height: 16px; color: var(--v5t-ink); white-space: nowrap; }
.v5t-lbl:first-child { transform: translateX(-20%); }
.v5t-track { position: absolute; left: 0; right: 0; top: 22px; height: 10px; border-radius: 5px; background: repeating-linear-gradient(90deg, var(--surface-2) 0 4px, var(--line) 4px 8px); }
.v5t-past { position: absolute; left: 0; top: 22px; height: 10px; border-radius: 5px 0 0 5px; background: var(--v5t-chip); }
.v5t-span { position: absolute; top: 22px; height: 10px; border-radius: 5px; background: #2FB57A; }
.v5t-span.g { top: 17px; height: 20px; margin-left: -3px; border-radius: 3px; }
.v5t-glow { position: absolute; top: 13px; width: 14px; height: 28px; margin-left: -7px; border-radius: 7px; background: rgba(47,181,122,.35); box-shadow: 0 0 12px 4px rgba(110,231,183,.6); opacity: 0; }
.v5t-glow.a { animation: v5tt1a 7.5s ease .9s 1 both; } .v5t-glow.b { animation: v5tt1b 7.5s ease .2s 1 both; }
.v5t-now { position: absolute; top: 17px; width: 2px; height: 20px; margin-left: -1px; border-radius: 1px; background: var(--ink); }
.v5t-h { position: absolute; top: 40px; font-size: 11.5px; font-weight: 700; line-height: 16px; color: var(--muted); }
.v5t-chips { display: flex; gap: 6px; flex-wrap: wrap; }
.v5t-chip { height: 32px; padding: 0 11px; border-radius: 16px; background: var(--v5t-chip); color: var(--v5t-chipink); font-size: 12.5px; font-weight: 700; display: flex; align-items: center; gap: 5px; white-space: nowrap; }
.v5t-chip .ic { width: 13px; height: 13px; stroke-width: 2.8; }
.v5t-acts { display: flex; gap: 8px; } .v5t-acts .v5t-btn.soft { flex: 1; min-width: 0; font-size: 13.5px; } .v5t-acts .ic { width: 15px; height: 15px; }
.v5t-more { align-self: flex-start; border: 0; background: none; padding: 6px 2px; min-height: 32px; color: var(--muted); font: 700 12.5px var(--font-body); text-decoration: underline; cursor: pointer; }
.v5t-scan { position: absolute; left: 0; right: 0; top: -44px; height: 44px; background: linear-gradient(180deg, rgba(110,231,183,0), rgba(110,231,183,.28)); border-bottom: 2px solid #2FB57A; box-shadow: 0 6px 14px -6px rgba(47,181,122,.7); pointer-events: none; animation: v5tscan 1.8s cubic-bezier(.45,0,.55,1) 1 both; }
.v5t-none { margin: 0; padding: 16px; color: var(--muted); font-size: 13.5px; }
.v5t-hid { display: flex; flex-direction: column; gap: 6px; }
.v5t-hrow { min-height: 52px; display: flex; align-items: center; gap: 10px; padding: 0 4px 0 14px; border-radius: 16px; background: var(--surface); }
.v5t-hrow span { flex: 1; min-width: 0; font-size: 13.5px; font-weight: 700; }
.v5t.wide { padding: 0; }
@keyframes v5tup { from { opacity: 0; transform: translateY(10px); } }
@keyframes v5tin { from { opacity: 0; transform: translateY(-6px); } }
@keyframes v5tha { 0% { box-shadow: 0 0 0 0 rgba(47,181,122,.45); } 100% { box-shadow: 0 0 0 16px rgba(47,181,122,0); } }
@keyframes v5thb { 0% { box-shadow: 0 0 0 0 rgba(47,181,122,.45); } 100% { box-shadow: 0 0 0 16px rgba(47,181,122,0); } }
@keyframes v5tal { 50% { transform: scale(1.08); } }
@keyframes v5tpa { 0% { box-shadow: 0 0 0 0 rgba(47,181,122,.65); transform: scale(1); } 25% { transform: scale(1.3); } 100% { box-shadow: 0 0 0 11px rgba(47,181,122,0); transform: scale(1); } }
@keyframes v5tpb { 0% { box-shadow: 0 0 0 0 rgba(47,181,122,.65); transform: scale(1); } 25% { transform: scale(1.3); } 100% { box-shadow: 0 0 0 11px rgba(47,181,122,0); transform: scale(1); } }
@keyframes v5tswa { 0%, 6% { transform: none; } 14%, 26% { transform: scaleX(.4) skewY(-9deg); } 34%, 46% { transform: none; } 54%, 78% { transform: scaleX(.4) skewY(-9deg); } 88%, 100% { transform: none; } }
@keyframes v5tswb { 0%, 6% { transform: none; } 14%, 26% { transform: scaleX(.4) skewY(-9deg); } 34%, 46% { transform: none; } 54%, 78% { transform: scaleX(.4) skewY(-9deg); } 88%, 100% { transform: none; } }
@keyframes v5tlock { 0%, 100% { transform: none; } 40%, 60% { transform: translateY(-4px); } }
@keyframes v5tt1a { 0%, 9% { opacity: 0; } 13%, 28% { opacity: 1; } 33%, 100% { opacity: 0; } }
@keyframes v5tt1b { 0%, 9% { opacity: 0; } 13%, 28% { opacity: 1; } 33%, 100% { opacity: 0; } }
@keyframes v5tt2a { 0%, 49% { opacity: 0; } 53%, 80% { opacity: 1; } 87%, 100% { opacity: 0; } }
@keyframes v5tt2b { 0%, 49% { opacity: 0; } 53%, 80% { opacity: 1; } 87%, 100% { opacity: 0; } }
@keyframes v5tbr { 0%, 100% { opacity: .18; transform: scale(1); } 50% { opacity: .7; transform: scale(2.8); } }
@keyframes v5trp { 0% { opacity: 0; transform: scale(.5); } 15% { opacity: .85; } 100% { opacity: 0; transform: scale(3); } }
@keyframes v5tbat { 50% { opacity: .2; } }
@keyframes v5tscan { from { top: -44px; opacity: 1; } 88% { opacity: 1; } to { top: 100%; opacity: 0; } }
.v5t-draw { stroke-dasharray: 1 1; animation: v5tdraw 1.1s cubic-bezier(.4,0,.2,1) .2s both; } .v5t-draw2 { stroke-dasharray: 1 1; animation: v5tdraw .6s cubic-bezier(.4,0,.2,1) 1.1s both; }
@keyframes v5tdraw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@media (prefers-reduced-motion: reduce) {
  .v5t-card, .v5t-halo, .v5t-dot, .v5t-rp, .v5t-br, .v5t-swa, .v5t-swb, .v5t-tag, .v5t-glow, .v5t-batf, .v5t-edit, .v5t-det, .v5t-draw, .v5t-draw2 { animation: none !important; }
  .v5t-scan { display: none; } .v5t-btn, .v5t-chev { transition: none; }
}
`;

const en = {
  "Det kan kun gemmes af et medlem af familien": "Only a member of the family can save this",
  "Svarer ikke": "Not responding",
  "Bevægelse nu": "Motion now",
  "Ingen bevægelse": "No motion",
  "Sidst for {n} min. siden": "Last {n} min ago",
  "Sidst {t}": "Last {t}",
  "Åben siden {t}": "Open since {t}",
  Åben: "Open",
  "Lukket siden {t}": "Closed since {t}",
  Lukket: "Closed",
  "Alarm!": "Alarm!",
  "Ingen røg": "No smoke",
  "Vand!": "Water!",
  Tørt: "Dry",
  "Låst siden {t}": "Locked since {t}",
  Låst: "Locked",
  "Sidder fast": "Jammed",
  "Låst op siden {t}": "Unlocked since {t}",
  "Låst op": "Unlocked",
  Aktiv: "Active",
  Rolig: "Calm",
  Alarm: "Alarm",
  "{n} min.": "{n} min",
  "Henter i dag …": "Loading today …",
  "Åbnet {n} gange i dag": "Opened {n} times today",
  "Åbnet én gang i dag": "Opened once today",
  "Bevægelse én gang i dag": "Motion once today",
  "Én alarm i dag": "One alarm today",
  "Låst op én gang i dag": "Unlocked once today",
  "Ikke åbnet i dag": "Not opened today",
  "Bevægelse {n} gange i dag": "Motion {n} times today",
  "Ingen bevægelse i dag": "No motion today",
  "{n} alarmer i dag": "{n} alarms today",
  "Ingen alarm i dag": "No alarm today",
  "Låst op {n} gange i dag": "Unlocked {n} times today",
  "Låst hele dagen": "Locked all day",
  "Ingen røg i dag": "No smoke today",
  "Intet vand i dag": "No water today",
  "i dag": "today",
  "Afspil åbningerne": "Replay the openings",
  "Batteri {v} procent. Åbn vedligehold": "Battery {v} percent. Open upkeep",
  "Batteri {v} %": "Battery {v} %",
  "Mere i Home Assistant": "More in Home Assistant",
  "Alarm: {name}": "Alarm: {name}",
  "{name} er åben": "{name} is open",
  "{n} er åbne": "{n} are open",
  "Alt er roligt": "All is calm",
  "Tjek rummet nu": "Check the room now",
  "Ingen alarmer i dag": "No alarms today",
  dør: "door",
  vindue: "window",
  bevægelse: "motion",
  røg: "smoke",
  vand: "water",
  lås: "lock",
  kamera: "camera",
  sensor: "sensor",
  og: "and",
  "Tjekker sensorerne …": "Checking the sensors …",
  "{n} svarer ikke · tjekket {t}": "{n} not responding · checked {t}",
  "Alle svarer · tjekket {t}": "All respond · checked {t}",
  "Skjul i dag": "Hide today",
  "Vis i dag": "Show today",
  Fast: "Pinned",
  "Fjern {name} fra toppen": "Unpin {name}",
  "Fastgør {name} øverst": "Pin {name} to the top",
  Fastgjort: "Pinned",
  Fastgør: "Pin",
  "Skjul {name} i Tryghed": "Hide {name} in Safety",
  "Skjult af dig": "Hidden by you",
  "Vis {name} igen": "Show {name} again",
  "Vis igen": "Show again",
  "Hjemme: {who}": "Home: {who}",
  "Tjek nu: læs alle sensorerne igen": "Check now: read every sensor again",
  "Tjekker …": "Checking …",
  "Tjek nu": "Check now",
  "Historik: åbn dagen i {room}": "History: open the day in {room}",
  Historik: "History",
  "{n} svarer ikke lige nu": "{n} not responding right now",
  "Senest aktiv først": "Most recently active first",
  "Færdig med at rette": "Done editing",
  "Ret: fastgør eller skjul sensorer": "Edit: pin or hide sensors",
  Færdig: "Done",
  Ret: "Edit",
  "Alt er skjult. Vis det igen herunder.": "Everything is hidden. Show it again below.",
  "Alt er skjult. Tryk Ret for at vise det igen.": "Everything is hidden. Tap Edit to show it again.",
  Luk: "Close",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
layer = own("r5-tryg", layer);

export default { id: "r5-tryg", views: {}, acts, inputs: {}, css, en };
