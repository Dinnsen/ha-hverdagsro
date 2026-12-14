/* Hverdagsro – Rum, version 5: the room page shell (0.32.0, owner: Agent 1).
   The room is the top of the page: the room's own drawing (its type, hand-drawn art or photo from hv-rooms.js) runs
   full-bleed under the page's logo, menu and profile; on it the name and a status line, the Ting alert icon, search,
   a pull cord (Sluk alt, with a real undo), and the five layers as animated icons (Lys · Lyd · Tryghed · Luft ·
   Apparater, only those the room has). Swipe on the room = next layer; the first 24 px from an edge = the previous or
   next room; pull down from the top = back to the rooms. Under the top the chosen layer's panel. Wide (tablet, PC):
   the top on the left (sticky), the panel on the right.

   THE LAYER CONTRACT (binding for hv-r5-*.js)
   - Each layer file (hv-r5-lys, -lyd, -tryg, -luft, -app) exports
       LAYER = { key, name, icon, colorVar, has(ctx, room) }   key ∈ lys | lyd | tryg | luft | app; colorVar is
                                                               --ly-lys … --ly-app (hv-style2.js); has() false → the
                                                               layer's icon is hidden in the room's top
       layer(ctx, room, { layout: "narrow" | "wide", open: (key, arg) => void }) → { html, after?(rootEl) }
     hv-r5-nu.js exports nuStrip(ctx, room, opts) with the same opts and result.
   - room is a room from hv-roomkit.js allRooms()/findRoom(): a Husbyggeren room or an area pseudo-room
     { id: "area:<area_id>", name, area, rtype } (both after meta()).
   - open(key, arg) asks the shell to open a popup. Keys: stov | klima | elpris | dag | ting | rest | app:<applId> |
     apparater (and a layer's key switches to that layer). In html a button does the same with data-act="r5-open"
     data-k="<key>" (the shell owns that act).
   - Popups are ctx.sheet(html, { cls: "r5-sheet" }), opened through openKey().
   - The rum view is full-bleed while a room is open (views.rum.bleed): the page's own top (logo, menu, profile) lies
     over the room's top; --hv-top is its height.
   - CSS prefixes: shell r5-; Nu/Lys/Lyd/Tryg/Luft/App v5n-/v5l-/v5y-/v5t-/v5f-/v5a-; Ting/Rest/Dag rtg-/rr-/rd-;
     boards/house apb-/ap2-; Elpriser/StartBilligst/Klima ep-/sb-/kl-; Hjem picker hr-. Each module's CSS in its own
     `css`, English texts in its own `en`. Panels use var(--surface)/var(--ink) and --r5-page/--r5-card-shadow.
   - Room data comes from hv-roomkit.js, prices and starting from hv-cheap.js. Cross-module calls are imports only. */
import * as Lys from "./hv-r5-lys.js";
import * as Lyd from "./hv-r5-lyd.js";
import * as Tryg from "./hv-r5-tryg.js";
import * as Luft from "./hv-r5-luft.js";
import * as App from "./hv-r5-app.js";
import { nuStrip } from "./hv-r5-nu.js";
import * as Ting from "./hv-r5-ting.js";
import * as Rest from "./hv-r5-rest.js";
import * as Dag from "./hv-r5-dag.js";
import * as Klima from "./hv-klima.js";
import * as Elpris from "./hv-elpris.js";
import * as Board from "./hv-appboard.js";
import { roomOrder } from "./hv-hjemrum.js";
import { allRooms, findRoom, meta, roomLights, roomMedia, roomAir, roomClimate, roomSafety, careItems, alertLevel, personsHome, undoScene, roomEnts, roomToday } from "./hv-roomkit.js";
import { scene, setLight, repaint, typeName, placing, dedupePlayers, tvLike, tvShow, playerName, paintPics } from "./hv-rooms.js";
import { isoRoom, isoHas } from "./hv-iso.js";
import { has3d, stage3, mebCard, room3, retry3 } from "./hv-m3.js";
import { appliancesInRoom, status as applStatus } from "./hv-appliances.js";
import { own } from "./hv-text.js";
import { playPause } from "./hv-music.js";

/* The layers in their order: Lys · Lyd · Tryghed · Luft · Apparater, each with its module ({ LAYER, layer }). */
export const R5_LAYERS = [Lys, Lyd, Tryg, Luft, App].map((m) => ({ ...m.LAYER, layer: (...args) => m.layer(...args) }));
const MODS = { lys: Lys, lyd: Lyd, tryg: Tryg, luft: Luft, app: App };
const ORDER = ["lys", "lyd", "tryg", "luft", "app"];

/* What the page remembers while it is open: the layer per room, the flash line, the last Sluk alt, the hooks. */
const UI = { layer: {}, flash: null, flashT: 0, undo: {}, after: [], wide: null, n: 0, cordSkip: false, box: {} };

const BAD = new Set(["unavailable", "unknown"]);
const isWide = (ctx) => (ctx.host?.clientWidth || window.innerWidth || 0) >= 860;
const moreInfo = (ctx, id) => id && ctx.host.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: id }, bubbles: true, composed: true }));
const fmtT = (ctx, v) => (v == null ? "" : ctx.fmt.num(v, Math.abs(v - Math.round(v)) > 0.05 ? 1 : 0));
const roomOf = (ctx, id) => {
  const raw = findRoom(ctx, id);
  return raw ? meta(ctx, raw) : null;
};

/* ------------------------------------------------------------------ the five layer icons (from RumV5) */
const ICON = {
  lys: `<circle class="r5-glow" cx="12" cy="9.5" r="7.5" fill="currentColor" stroke="none"/><path class="r5-ray" d="M12 -1.6v1.8M3.6 2.1l1.3 1.3M20.4 2.1l-1.3 1.3M.7 10h1.8M23.3 10h-1.8" pathLength="10"/><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.5 1 2.5h6c0-1 .4-1.9 1-2.5A6 6 0 0 0 12 3z"/>`,
  lyd: `<path d="M3.5 10v4h4l5 4V6l-5 4z"/><path class="r5-arc1" d="M16 9a4 4 0 0 1 0 6"/><path class="r5-arc2" d="M19 6a8 8 0 0 1 0 12"/>`,
  tryg: `<circle class="r5-ring" cx="12" cy="12" r="10.5"/><path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path class="r5-chk" d="M8.5 12l2.5 2.5 4.5-5" pathLength="10"/>`,
  luft: `<path class="r5-w" d="M3 8h11a3 3 0 1 0-3-3" pathLength="10"/><path class="r5-w r5-w2" d="M3 12h15a3 3 0 1 1-3 3" pathLength="10"/><path class="r5-w r5-w3" d="M3 16h8" pathLength="10"/>`,
  app: `<rect x="4" y="2.5" width="16" height="19" rx="2.5"/><path d="M4 7h16"/><circle class="r5-led" cx="7.5" cy="4.8" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="14.2" r="4.6"/><path class="r5-drum" d="M9.6 14.6q1.2-1.6 2.4 0t2.4 0"/>`,
};
const NAMES = { lys: "Lys", lyd: "Lyd", tryg: "Tryghed", luft: "Luft", app: "Apparater" };
const ico = (paths, sz = 24, cls = "", sw = 2) => `<svg class="${cls}" width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="overflow:visible">${paths}</svg>`;
const BELL = `<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.6 2.2H4.4z"/><path d="M10 20.6a2.1 2.1 0 0 0 4 0"/>`;
const SEARCH = `<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>`;
const BACK = `<path d="M15 6l-6 6 6 6"/>`;
const FWD = `<path d="M9 6l6 6-6 6"/>`;
const CHECK = `<path d="M5 12.5l4.5 4.5L19 7"/>`;
const PLAY = `<path d="M7 5l12 7-12 7z" fill="currentColor" stroke="none"/>`;
const PAUSE = `<path d="M8 5v14M16 5v14"/>`;
const TV = `<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>`;
const HEAT = `<path d="M8 4c-2 3 2 5 0 8s2 5 0 8M13 4c-2 3 2 5 0 8s2 5 0 8M18 4c-2 3 2 5 0 8s2 5 0 8"/>`;
const AIRI = `<path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h8"/>`;
const DOOR = `<path d="M6 3h12v18H6z M14 12h.01"/>`;
const WALK = `<circle cx="13" cy="4.5" r="1.8"/><path d="M10 21l2-6 3 3v4M9 12l2-4 4 2 2 3M11 8l-3 1-1 3"/>`;
const SHIELD = `<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>`;
const EDIT = `<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>`;
const TURN = `<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>`;
const APPI = `<rect x="4" y="2.5" width="16" height="19" rx="2.5"/><path d="M4 7h16"/><circle cx="12" cy="14.2" r="4.6"/>`;

/* ------------------------------------------------------------------ the layers this room has */
function layersOf(ctx, room) {
  return ORDER.filter((k) => {
    try {
      return !!MODS[k].LAYER?.has?.(ctx, room);
    } catch (err) {
      console.error("Hverdagsro:", err);
      return false;
    }
  });
}
function curLayer(ctx, room, list) {
  const want = UI.layer[room.id];
  return list.includes(want) ? want : list[0] || "lys";
}

/* The status line on the room, for the chosen layer. */
function statusLine(ctx, room, layer, lights) {
  const { t } = ctx;
  const real = lights.filter((l) => !l.noent), on = real.filter((l) => l.on).length;
  const air = roomAir(ctx, room);
  const temp = air.temp != null ? `${fmtT(ctx, air.temp)}°` : "";
  if (layer === "lyd") {
    const all = dedupePlayers(ctx, roomMedia(ctx, room)).list.filter((id) => !BAD.has(ctx.hass.states[id]?.state));
    const tvs = all.filter((id) => tvLike(ctx, id)), spk = all.find((id) => !tvs.includes(id));
    const show = tvs.length ? tvShow(ctx, tvs) : null;
    if (show?.on && (!spk || ctx.hass.states[spk].state !== "playing" || /tv|hdmi|optical/i.test(String(ctx.hass.states[spk].attributes.source || "")))) return [t("Tv"), show.title || show.app].filter(Boolean).join(" · ");
    const mp = spk || all[0], s = mp && ctx.hass.states[mp];
    if (!s || BAD.has(s.state)) return t("Ingen lyd");
    const vol = s.attributes.volume_level != null ? Math.round(s.attributes.volume_level * 100) : null;
    if (s.state === "playing") return [s.attributes.media_title || t("Spiller"), vol != null ? vol : ""].filter((x) => x !== "").join(" · ");
    return s.state === "paused" ? t("Pause") : s.state === "off" || s.state === "standby" ? t("Slukket") : t("Stille");
  }
  if (layer === "tryg") {
    const sf = roomSafety(ctx, room);
    const open = sf.filter((x) => x.on && ["door", "window", "opening", "garage_door", "lock"].includes(x.kind));
    const alarm = sf.filter((x) => x.on && ["smoke", "moisture", "gas", "carbon_monoxide"].includes(x.kind));
    if (alarm.length) return t("Alarm · {name}", { name: alarm[0].name });
    if (open.length) return open.length === 1 ? t("{name} er åben", { name: open[0].name }) : t("{n} er åbne", { n: open.length });
    return sf.some((x) => ["door", "window", "opening"].includes(x.kind)) ? t("Roligt · alt lukket") : t("Roligt");
  }
  if (layer === "luft") {
    const c = roomClimate(ctx, room);
    const tg = c?.target != null ? ` → ${fmtT(ctx, c.target)}°` : "";
    const hum = air.hum != null ? `${Math.round(air.hum)} %` : "";
    return [temp ? temp + tg : "", hum].filter(Boolean).join(" · ") || t("Ingen målere");
  }
  if (layer === "app") {
    const list = appliancesInRoom(ctx, room);
    if (!list.length) return t("Ingen apparater");
    const a = list[0];
    let st = "";
    try {
      st = applStatus(ctx, a)?.txt || "";
    } catch (err) {
      st = "";
    }
    return [a.name, st].filter(Boolean).join(" · ") + (list.length > 1 ? ` +${list.length - 1}` : "");
  }
  const lit = real.length ? (on ? t("{n} af {total} tændt", { n: on, total: real.length }) : t("Alt slukket")) : t("Ingen lamper");
  return [lit, temp].filter(Boolean).join(" · ");
}

/* What sits on the drawing for each layer (the room's own things as small chips). */
const SPOTS = [[5, 60], [50, 38], [28, 76], [58, 66], [8, 36]];
function chip(ctx, i, html, act, aria, extra = "") {
  const [x, y] = SPOTS[i % SPOTS.length];
  return `<button class="r5-chip" style="left:${x}%;top:${y}%" ${act} aria-label="${ctx.esc(aria)}"${extra}><span>${html}</span></button>`;
}
function overlay(ctx, room, layer) {
  const { t, esc } = ctx;
  const out = [];
  if (layer === "lyd") {
    const media = dedupePlayers(ctx, roomMedia(ctx, room)).list.filter((id) => !BAD.has(ctx.hass.states[id]?.state));
    const tvs = media.filter((id) => tvLike(ctx, id));
    const show = tvs.length ? tvShow(ctx, tvs) : null;
    const tv = show?.screen || null;
    const spk = media.find((id) => !tvs.includes(id));
    const playing = media.some((id) => ctx.hass.states[id].state === "playing");
    out.push(`<div class="r5-waves${playing ? "" : " still"}" aria-hidden="true"><i></i><i></i><i></i></div>`);
    if (spk) {
      const s = ctx.hass.states[spk], p = s.state === "playing";
      const vol = s.attributes.volume_level != null ? Math.round(s.attributes.volume_level * 100) : "";
      const nm = playerName(ctx, spk);
      out.push(chip(ctx, 1, `${ico(p ? PAUSE : PLAY, 14)}${esc(nm)}${p && vol !== "" ? ` · ${vol}` : ""}`, `data-act="r5-media" data-id="${esc(spk)}"`, p ? t("{name} spiller. Tryk for pause", { name: nm }) : t("{name} er stille. Tryk for at spille", { name: nm }), ` aria-pressed="${p}"`));
    }
    if (tv) {
      const on = !!show?.on;
      out.push(chip(ctx, 0, `${ico(TV, 14)}${esc(t("Tv"))} · ${esc(on ? show.app || t("tændt") : t("slukket"))}`, `data-act="r5-tv" data-id="${esc(tv)}"`, on ? t("Fjernsynet er tændt. Tryk for at slukke") : t("Fjernsynet er slukket. Tryk for at tænde"), ` aria-pressed="${on}"`));
    }
  } else if (layer === "tryg") {
    const sf = roomSafety(ctx, room).filter((x) => x.kind !== "camera").slice(0, 3);
    sf.forEach((x, i) => {
      const txt = ["door", "window", "opening", "garage_door"].includes(x.kind) ? (x.on ? t("åben") : t("lukket")) : ["motion", "occupancy", "presence"].includes(x.kind) ? (x.on ? t("bevægelse nu") : t("rolig")) : x.kind === "lock" ? (x.on ? t("ulåst") : t("låst")) : x.on ? t("alarm") : t("ok");
      const icon = ["motion", "occupancy", "presence"].includes(x.kind) ? WALK : ["door", "window", "opening", "garage_door"].includes(x.kind) ? DOOR : SHIELD;
      out.push(chip(ctx, i, `${ico(icon, 14)}${esc(x.name)} · ${esc(txt)}`, `data-act="r5-more" data-id="${esc(x.id)}"`, `${x.name}: ${txt}`, x.on && x.kind !== "motion" ? ' data-warn="1"' : ""));
    });
  } else if (layer === "luft") {
    const c = roomClimate(ctx, room), air = roomAir(ctx, room);
    out.push(`<div class="r5-heat${c?.mode === "heat" || (c?.target != null && c?.current != null && c.target > c.current) ? " on" : ""}" aria-hidden="true"></div>`);
    if (c?.main) out.push(chip(ctx, 2, `${ico(HEAT, 14)}${esc(ctx.name(c.main))}${c.current != null ? ` · ${fmtT(ctx, c.current)}°` : ""}${c.target != null ? ` → ${fmtT(ctx, c.target)}°` : ""}`, `data-act="r5-open" data-k="klima"`, t("Åbn luften i rummet")));
    if (air.hum != null || air.pm25 != null || air.voc != null) {
      const good = (air.pm25 == null || air.pm25 < 12) && (air.voc == null || air.voc < 150) && (air.hum == null || (air.hum >= 40 && air.hum <= 60));
      out.push(chip(ctx, 1, `${ico(AIRI, 14)}${esc(good ? t("God luft") : t("Luften kan blive bedre"))}${air.hum != null ? ` · ${Math.round(air.hum)} %` : ""}`, `data-act="r5-open" data-k="klima"`, t("Åbn luften i rummet")));
    }
  } else if (layer === "app") {
    appliancesInRoom(ctx, room).slice(0, 3).forEach((a, i) => {
      let st = "";
      try {
        st = applStatus(ctx, a)?.txt || "";
      } catch (err) {
        st = "";
      }
      out.push(chip(ctx, i + 2, `${ico(APPI, 14)}${esc(a.name)}${st ? ` · ${esc(st)}` : ""}`, `data-act="r5-open" data-k="app:${esc(a.id)}"`, `${a.name}${st ? ": " + st : ""}. ${t("Åbn")}`));
    });
  }
  return out.join("");
}

/* ------------------------------------------------------------------ the page */
export function roomShell(ctx, roomId) {
  const { t, esc } = ctx;
  const room = roomOf(ctx, roomId);
  if (!room) return `<section class="card hv-empty r5-gone"><h2>${esc(t("Rummet findes ikke længere"))}</h2><button class="btn soft" data-go="rum">${esc(t("Til rummene"))}</button></section>`;
  UI.wide = isWide(ctx);
  const wide = UI.wide;
  const list = layersOf(ctx, room);
  const layer = curLayer(ctx, room, list);
  const lights = roomLights(ctx, room);
  const real = lights.filter((l) => !l.noent && l.ent);
  const anyOn = real.some((l) => l.on);
  // 0.33.0: the room as a doll's house (hv-iso.js), drawn from Husbyggeren; a family photo or hand-drawn picture
  // that the family keeps (Tilpas) is drawn as before.
  // 0.38.0: a room with the family's own 3D file is drawn in 3D (hv-m3.js); else the doll's house
  const d3 = has3d(ctx, room.id);
  const iso = d3 || isoHas(ctx, room);
  const hostW = ctx.host?.clientWidth || window.innerWidth || 390, hostH = ctx.host?.clientHeight || window.innerHeight || 800;
  const rh = Math.round(Math.max(300, Math.min(460, hostW * 0.84)));
  // the drawing's size: the room box as measured after the last render (afterShell), else an estimate
  const seen = UI.box[wide ? "wide" : "narrow"];
  const isoW = seen ? seen[0] : wide ? Math.max(360, hostW - Math.max(420, Math.min(620, hostW * 0.42)) - 160) : hostW;
  const isoH = seen ? seen[1] : wide ? Math.max(340, hostH - 82 - 58 - 12 - 150) : rh;
  const placingLamp = placing(ctx, room);
  let isoAfter = null, svg = "";
  if (d3) {
    const r = stage3(ctx, room, layer, isoW, isoH);
    svg = r.html;
    isoAfter = r.after;
  } else if (iso) {
    const r = isoRoom(ctx, room, { layer, w: isoW, h: isoH, prefix: "t", interactive: !placingLamp });
    svg = r.svg;
    isoAfter = r.after || null;
  } else {
    const sc = scene(ctx, room, lights, "t", { split: true });
    // the room, and over it (not greyed by the other layers) what shines in it: a TV that is on, a speaker that plays
    svg = (sc.svg + (sc.lit || "")).replace(/<svg class="rm-svg/g, `<svg preserveAspectRatio="xMidYMid ${wide ? "meet" : "slice"}" class="rm-svg`);
  }
  const xray = layer !== "lys";
  const open = (key, arg) => openKey(ctx, room, arg != null && arg !== "" ? (key === "app" ? `app:${arg}` : `${key}:${arg}`) : key);
  const opts = { layout: wide ? "wide" : "narrow", open };

  // The chosen layer's panel and the Nu strip; every part keeps its own after().
  UI.after = isoAfter ? [isoAfter] : [];
  const part = (mod, fn, ...args) => {
    try {
      const r = fn(...args) || { html: "" };
      if (typeof r.after === "function") UI.after.push(own(mod, r.after));
      return r.html || "";
    } catch (err) {
      console.error("Hverdagsro:", err);
      return "";
    }
  };
  const panel = list.includes(layer) ? part(MODS[layer].default.id, MODS[layer].layer, ctx, room, opts) : "";
  const nu = part("r5-nu", nuStrip, ctx, room, opts);

  // Ting: how alarming, and how many.
  let level = "calm", care = [];
  try {
    care = careItems(ctx, room);
    level = alertLevel(ctx, room);
  } catch (err) {
    level = "calm";
  }
  const badge = level === "alarm" ? "!" : care.length ? String(care.length) : "";
  const tingAria = level === "calm" ? t("Ting i rummet: alt er i orden. Åbn") : level === "alarm" ? t("Ting i rummet: alarm. Åbn") : t("Ting i rummet: {n} trænger til noget. Åbn", { n: care.length });

  // People at home (house level), as initials.
  const home = personsHome(ctx);
  const people = home.length ? `<span class="r5-people" role="img" aria-label="${esc(t("{names} er hjemme", { names: home.map((m) => m.name).join(", ") }))}">${home.slice(0, 4).map((m) => `<i style="background:${esc(m.color || "#6E4AFF")}">${esc(ctx.initials(m))}</i>`).join("")}</span>` : "";

  // Previous / next room (the picker's order, else the house's).
  let order = [];
  try {
    order = roomOrder(ctx) || [];
  } catch (err) {
    order = [];
  }
  if (!order.length) order = allRooms(ctx).map((r) => r.id);
  const at = order.indexOf(room.id);
  const nav = order.length > 1 && at >= 0
    ? `<div class="r5-nav" role="group" aria-label="${esc(t("Andre rum"))}"><button class="r5-nb" data-act="r5-room" data-d="-1" aria-label="${esc(t("Forrige rum"))}">${ico(BACK, 16, "", 2.4)}</button>${order.length <= 9 ? `<span class="r5-dots" aria-hidden="true">${order.map((id, i) => `<i${i === at ? ' class="on"' : ""}></i>`).join("")}</span>` : `<span class="r5-dotn" aria-hidden="true">${at + 1}/${order.length}</span>`}<button class="r5-nb" data-act="r5-room" data-d="1" aria-label="${esc(t("Næste rum"))}">${ico(FWD, 16, "", 2.4)}</button></div>`
    : "";

  // The pull cord: Sluk alt when something is lit, else Tænd igen (the snapshot), else nothing to pull.
  const undoId = "scene." + undoScene(room);
  const canUndo = !!ctx.hass.states[undoId];
  const cordTxt = anyOn ? t("Sluk alt") : canUndo ? t("Tænd igen") : t("Tænd");
  const cord = real.length
    ? `<button class="r5-cord" data-act="r5-cord" aria-label="${esc(anyOn ? t("Træk i snoren: sluk alt lys i rummet (Hverdagsro)") : t("Træk i snoren: tænd lyset igen"))}"><span class="r5-cl"></span><span class="r5-cb"></span><span class="r5-ct">${esc(cordTxt)}</span></button>`
    : "";

  const fl = UI.flash && UI.flash.room === room.id && UI.flash.until > Date.now() ? UI.flash : null;
  const flash = fl ? `<div class="r5-flash" role="status"><span>${esc(fl.text)}</span>${fl.undo ? `<button data-act="r5-undo" data-id="${esc(room.id)}">${esc(t("Fortryd"))}</button>` : ""}</div>` : "";

  const rail = list.length
    ? `<div class="r5-rail" role="group" aria-label="${esc(t("Lag i rummet"))}">${list
        .map((k) => {
          const on = k === layer;
          return `<button class="r5-ly${on ? " on" : ""}" data-act="r5-layer" data-k="${k}" aria-pressed="${on}" aria-label="${esc(t("Lag {name}", { name: t(NAMES[k]) }))}" style="--c:var(--ly-${k});--clt:var(--ly-${k}-lt)"><span class="r5-lc">${ico(ICON[k], wide ? 28 : 26, on ? "r5-go" : "")}</span><span class="r5-ll">${esc(t(NAMES[k]))}</span></button>`;
        })
        .join("")}</div>`
    : "";

  const color = (room.kid && ctx.member(room.kid)?.color) || "var(--violet)";
  var placer = placingLamp ? `<div class="r5-placer" data-act="room-place-at" data-id="${esc(room.id)}" role="button" aria-label="${esc(t("Tryk der, hvor {name} skal sidde", { name: placingLamp.name }))}"><span>${esc(t("Tryk der, hvor {name} skal sidde", { name: placingLamp.name }))}</span><button class="r5-pd" data-act="room-place-stop">${esc(t("Færdig"))}</button></div>` : "";
  return `<div class="r5${wide ? " wide" : ""}${iso ? " iso3" : ""} ly-${layer}" data-room="${esc(room.id)}" style="--pc:${color};--c:var(--ly-${layer});--clt:var(--ly-${layer}-lt)${iso && !wide ? `;--r5-rh:${rh}px` : ""}">
  <section class="r5-top${xray ? " xray" : ""}" aria-label="${esc(room.name)}">
    <div class="r5-stage">
      <div class="r5-room${layer === "lys" ? " lys" : ""}${placer ? " placing" : ""}" role="group" aria-label="${esc(t("{name}, lag {layer}. Stryg til siden for at skifte lag.", { name: room.name, layer: t(NAMES[layer]) }))}">${svg}${iso ? "" : `<span class="r5-fade" aria-hidden="true"></span>`}${placer || iso ? "" : overlay(ctx, room, layer)}<span class="r5-scan" data-n="${UI.n}" aria-hidden="true"></span>${placer}${!d3 && room3(ctx, room.id) ? `<button class="r5-3d" data-act="r5-3d">${esc(t("Vis i 3D"))}</button>` : ""}</div>
      <div class="r5-bar">
        <div class="r5-tt" aria-live="polite"><h1>${esc(room.name)}</h1><div class="r5-st">${esc(statusLine(ctx, room, layer, lights))}${people}</div></div>
        <button class="r5-ib r5-ting ${level}" data-act="r5-open" data-k="ting" aria-label="${esc(tingAria)}"><span class="r5-halo"></span>${ico(BELL, 22, "r5-bell", 2.1)}${level === "calm" ? `<span class="r5-ok">${ico(CHECK, 10, "", 3.4)}</span>` : `<span class="r5-badge">${esc(badge)}</span>`}</button>
        <button class="r5-ib" data-act="r5-open" data-k="rest" aria-label="${esc(t("Find i rummet: søg i alt det sjældne"))}">${ico(SEARCH, 21, "", 2.3)}</button>${ctx.isParent ? `
        ${d3 ? `<button class="r5-ib r5-tune" data-act="m3-ed" data-id="${esc(room.id)}" aria-label="${esc(t("Rediger rummet: flyt, fjern, tilføj og kobl ting"))}">${ico(EDIT, 19, "", 2.2)}</button>` : `<button class="r5-ib r5-tune" data-act="room-tune" data-id="${esc(room.id)}" aria-label="${esc(t("Tilpas rummet: navne, skjulte lamper, forsiden, billede og lampernes pladser"))}">${ico(EDIT, 19, "", 2.2)}</button>`}` : ""}
      </div>
      ${cord}${nav}${flash}${rail}${d3 ? `<button class="m3-turn" data-act="m3-turn" data-id="${esc(room.id)}" aria-label="${esc(t("Vend rummet"))}"><span>${ico(TURN, 16, "", 2.4)}${esc(t("Vend"))}</span></button>${mebCard(ctx, room)}` : ""}
    </div>
    <div class="r5-nu">${nu}</div>
  </section>
  <div class="r5-col"><div class="r5-panel" data-layer="${layer}">${panel || (list.length ? "" : `<p class="r5-none">${esc(room.pseudo ? t("Der er ikke noget i området i Home Assistant endnu.") : t("Der er ikke koblet noget til rummet endnu. Vælg rummets område, eller sæt ting i rummet i Husbyggeren."))}</p>`)}</div></div>
</div>`;
}

/* After a render: the layers' own hooks. */
export function afterShell(ctx) {
  const root = ctx.root.querySelector(".r5");
  if (!root) return;
  // Wide: the left column sticks under the tabs when they stick at the top.
  const tabs = ctx.root.querySelector(".tabs");
  // 0.58.1: on a big screen the tabs lie in the top row over the page (hv-style2.js), so the column runs from the top
  const inRow = ctx.$?.("app")?.classList.contains("bleed") && matchMedia("(min-width: 861px)").matches;
  const th = tabs && !inRow && getComputedStyle(tabs).position === "sticky" ? tabs.offsetHeight : 0;
  ctx.host.style.setProperty("--r5-tabs", th + "px");
  // A new layer: the scan line runs down the room again and the panel comes in (the page is patched, not replaced).
  const key = root.dataset.room + ":" + UI.n;
  if (UI.shown !== key) {
    const again = UI.shown && UI.shown.split(":").slice(0, -1).join(":") === root.dataset.room;
    UI.shown = key;
    if (again)
      for (const el of root.querySelectorAll(".r5-scan, .r5-panel")) {
        el.style.animation = "none";
        void el.offsetWidth;
        el.style.animation = "";
      }
  }
  // The doll's house is drawn at the room box's real size: measure it, and draw again when it differs.
  const box = root.querySelector(".r5-room"), isoEl = box?.querySelector("svg.iso:not(.iso3d)");
  const cv3 = box?.querySelector("canvas.m3-cv");
  if (box && cv3) {
    const bw = Math.round(box.clientWidth), bh = Math.round(box.clientHeight), key = root.classList.contains("wide") ? "wide" : "narrow";
    const was = UI.box[key];
    if (bw > 100 && bh > 100 && (!was || Math.abs(was[0] - bw) > 6 || Math.abs(was[1] - bh) > 6)) {
      UI.box[key] = [bw, bh];
      setTimeout(() => ctx.render(true), 0);
    }
  }
  if (box && isoEl) {
    const bw = Math.round(box.clientWidth), bh = Math.round(box.clientHeight), vb = isoEl.viewBox?.baseVal;
    const key = root.classList.contains("wide") ? "wide" : "narrow";
    if (bw > 100 && bh > 100 && vb && (Math.abs(vb.width - bw) > 6 || Math.abs(vb.height - bh) > 6)) {
      UI.box[key] = [bw, bh];
      setTimeout(() => ctx.render(true), 0);
    }
  }
  // TVs that are on get the colours of what they show (read once per picture)
  try {
    paintPics(ctx);
  } catch (err) {
    console.error("Hverdagsro:", err);
  }
  for (const fn of UI.after) {
    try {
      fn(root);
    } catch (err) {
      console.error("Hverdagsro:", err);
    }
  }
}

/* ------------------------------------------------------------------ popups */
function sheetHead(ctx, eyebrow, title) {
  return `<div class="r5-sh-h"><span class="r5-grab" aria-hidden="true"></span><div><span class="eyebrow">${ctx.esc(eyebrow)}</span><h2>${ctx.esc(title)}</h2></div><button class="r5-x" data-close aria-label="${ctx.esc(ctx.t("Luk"))}">${ico(`<path d="M6 6l12 12M18 6L6 18"/>`, 18, "", 2.4)}</button></div>`;
}
/* Plain stand-ins while a popup's own module isn't built: what is there, honestly, from Home Assistant. */
function fallback(ctx, room, key) {
  const { t, esc } = ctx;
  const row = (id, sub) => `<button class="r5-row" data-act="r5-more" data-id="${esc(id)}"><b>${esc(ctx.name(id))}</b><small>${esc(sub)}</small></button>`;
  const state = (id) => {
    const s = ctx.hass.states[id];
    return s ? (ctx.hass.formatEntityState ? ctx.hass.formatEntityState(s) : s.state) : "";
  };
  if (key === "ting") {
    const items = careItems(ctx, room);
    const body = items.length ? items.map((i) => row(i.entity, i.kind === "battery" ? t("Batteri {v} %", { v: i.value ?? "?" }) : i.kind === "unavailable" ? t("Svarer ikke") : state(i.entity))).join("") : `<p class="r5-none">${esc(t("Alt er i orden."))}</p>`;
    return ctx.sheet(sheetHead(ctx, t("Ting i {room}", { room: room.name }), t("Vedligehold")) + `<div class="r5-list">${body}</div>`, { cls: "r5-sheet" });
  }
  if (key === "rest") {
    const ids = roomEnts(ctx, room, { hidden: true }).sort((a, b) => ctx.name(a).localeCompare(ctx.name(b), ctx.locale()));
    return ctx.sheet(sheetHead(ctx, room.name, t("Find i rummet")) + `<div class="r5-list">${ids.map((id) => row(id, state(id))).join("") || `<p class="r5-none">${esc(t("Der er ikke noget i rummet i Home Assistant."))}</p>`}</div>`, { cls: "r5-sheet" });
  }
  if (key === "dag") {
    const ids = roomEnts(ctx, room, { domains: ["light", "media_player", "binary_sensor", "scene", "cover", "vacuum"] });
    const evs = roomToday(ctx, ids) || [];
    return ctx.sheet(sheetHead(ctx, room.name, t("Dagen i rummet")) + `<div class="r5-list">${evs.slice(-40).reverse().map((e) => `<div class="r5-row"><b>${esc(e.name || ctx.name(e.id))}</b><small>${esc(ctx.fmt.time(e.when))}${e.state ? " · " + esc(e.state) : ""}</small></div>`).join("") || `<p class="r5-none">${esc(t("Intet endnu i dag."))}</p>`}</div>`, { cls: "r5-sheet" });
  }
  return null;
}

/* Open one of the popups (see the keys above) for the room; null when there is nothing to open. */
export function openKey(ctx, room, key) {
  const r = room && typeof room === "object" ? room : roomOf(ctx, room);
  if (!r) return null;
  const k = String(key || "");
  if (ORDER.includes(k)) {
    UI.layer[r.id] = k;
    UI.n++;
    ctx.render(true);
    return null;
  }
  const tryOpen = (fn) => {
    try {
      return fn() || null;
    } catch (err) {
      console.error("Hverdagsro:", err);
      return null;
    }
  };
  if (k.startsWith("app:")) {
    const [, id, initial] = k.split(":");
    return tryOpen(() => Board.openBoard(ctx, id, initial ? { initial } : {})) || (ctx.acts["ap-open"] ? (ctx.acts["ap-open"]({ dataset: { id } }, null, ctx), true) : null);
  }
  if (k === "stov") {
    const vac = appliancesInRoom(ctx, r).find((a) => a.kind === "vacuum" || String(a.entity || "").startsWith("vacuum.")) || (ctx.data?.appliances || []).find((a) => String(a.entity || "").startsWith("vacuum."));
    if (vac) return openKey(ctx, r, `app:${vac.id}:dock`);
    const id = roomEnts(ctx, r, { domains: ["vacuum"] })[0];
    return id ? (moreInfo(ctx, id), true) : null;
  }
  if (k === "apparater") {
    ctx.go("apparater");
    return null;
  }
  if (k === "klima") return tryOpen(() => Klima.openKlima(ctx, r)) || (moreInfo(ctx, roomClimate(ctx, r)?.main || roomAir(ctx, r).ids.temp), true);
  if (k === "elpris") return tryOpen(() => Elpris.openElpriser(ctx, { room: r })) || (ctx.acts["en-price"] ? (ctx.acts["en-price"](null, null, ctx), true) : null);
  if (k === "ting") return tryOpen(() => Ting.open(ctx, r)) || fallback(ctx, r, "ting");
  if (k === "rest") return tryOpen(() => Rest.open(ctx, r)) || fallback(ctx, r, "rest");
  if (k === "dag") return tryOpen(() => Dag.open(ctx, r)) || fallback(ctx, r, "dag");
  return null;
}

/* 0.60.0: the room's layers outside the room page (Hjem's room card, hv-rumkort.js): the same panels in the same
   narrow layout, with the shell's names, icons and status line. open() switches the popup's layer for a layer key and
   opens everything else as the room page does. */
export function roomLayers(ctx, roomId) {
  const room = roomOf(ctx, roomId);
  if (!room) return null;
  const list = layersOf(ctx, room);
  return {
    room,
    list,
    name: (k) => ctx.t(NAMES[k] || k),
    icon: (k, size = 26, on = false) => ico(ICON[k] || "", size, on ? "r5-go" : ""),
    status: (k) => statusLine(ctx, room, k, roomLights(ctx, room)),
  };
}
export function layerPart(ctx, room, key, open) {
  if (!MODS[key]) return { html: "" };
  try {
    const r = MODS[key].layer(ctx, room, { layout: "narrow", open }) || { html: "" };
    return { html: r.html || "", after: typeof r.after === "function" ? own(MODS[key].default.id, r.after) : null };
  } catch (err) {
    console.error("Hverdagsro:", err);
    return { html: "" };
  }
}

/* ------------------------------------------------------------------ Sluk alt and Tænd igen */
function say(ctx, room, text, undo = false, ms = 4000) {
  UI.flash = { room: room.id, text, undo, until: Date.now() + ms };
  clearTimeout(UI.flashT);
  UI.flashT = setTimeout(() => {
    UI.flash = null;
    ctx.render();
  }, ms + 50);
}
/* The pull cord, and Hele rummet's power button: Sluk alt (with a snapshot to undo), or Tænd igen. */
export function roomToggle(ctx, roomId) {
  return cordPull(ctx, roomId);
}
async function cordPull(ctx, roomId) {
  const room = roomOf(ctx, roomId);
  if (!room) return;
  const lights = roomLights(ctx, room).filter((l) => l.ent && !l.off);
  if (lights.some((l) => l.on)) return slukAlt(ctx, room.id);
  return lightsBack(ctx, room);
}
/* Sluk alt – one meaning everywhere (the pull cord, Lys's dashed chip, Hele rummet's power button): Home Assistant's
   own snapshot of the room's lamps (scene hv_undo_<room>), then every lamp in the room off; Fortryd and Tænd igen turn
   the snapshot back on. */
export async function slukAlt(ctx, roomId) {
  const room = roomOf(ctx, roomId);
  if (!room) return;
  const { t } = ctx;
  const lights = roomLights(ctx, room).filter((l) => l.ent && !l.off);
  const lit = lights.filter((l) => l.on);
  const sid = undoScene(room);
  try {
    Lys.forget?.(room, lights.map((l) => l.ent));
  } catch (err) {
    /* the Lys layer keeps nothing */
  }
  if (lit.length) {
    // Remember how the lamps are (Home Assistant's own snapshot scene), then switch them off.
    await ctx.call("scene", "create", { scene_id: sid, snapshot_entities: lights.map((l) => l.ent) });
    lit.forEach((l) => setLight(l, { on: false }));
    repaint(ctx, room);
    UI.undo[room.id] = Date.now();
    say(ctx, room, t("Sluk alt · Hverdagsro"), true);
    ctx.render(true);
    const ls = lit.filter((l) => l.dom === "light").map((l) => l.ent), other = lit.filter((l) => l.dom !== "light").map((l) => l.ent);
    if (ls.length) await ctx.call("light", "turn_off", { entity_id: ls });
    if (other.length) await ctx.call("homeassistant", "turn_off", { entity_id: other });
    return;
  }
  return lightsBack(ctx, room);
}
async function lightsBack(ctx, room) {
  const { t } = ctx;
  const undoId = "scene." + undoScene(room);
  const lights = roomLights(ctx, room).filter((l) => l.ent && !l.off);
  try {
    Lys.forget?.(room, lights.map((l) => l.ent));
  } catch (err) {
    /* the Lys layer keeps nothing */
  }
  if (ctx.hass.states[undoId]) {
    const snap = ctx.hass.states[undoId].attributes?.entity_id;
    lights.filter((l) => !Array.isArray(snap) || snap.includes(l.ent)).forEach((l) => setLight(l, { on: true }));
    repaint(ctx, room);
    say(ctx, room, t("Tændt igen"));
    ctx.render(true);
    return ctx.call("scene", "turn_on", { entity_id: undoId });
  }
  // Nothing remembered: the lamps come back as Home Assistant last had them.
  lights.forEach((l) => setLight(l, { on: true }));
  repaint(ctx, room);
  say(ctx, room, t("Tændt"));
  ctx.render(true);
  const ls = lights.filter((l) => l.dom === "light").map((l) => l.ent), other = lights.filter((l) => l.dom !== "light").map((l) => l.ent);
  if (ls.length) await ctx.call("light", "turn_on", { entity_id: ls });
  if (other.length) await ctx.call("homeassistant", "turn_on", { entity_id: other });
}

/* ------------------------------------------------------------------ moving between layers and rooms */
function stepLayer(ctx, d) {
  const el = ctx.root.querySelector(".r5");
  const room = el && roomOf(ctx, el.dataset.room);
  if (!room) return;
  const list = layersOf(ctx, room);
  if (list.length < 2) return;
  const i = list.indexOf(curLayer(ctx, room, list));
  UI.layer[room.id] = list[(i + d + list.length) % list.length];
  UI.n++;
  ctx.render(true);
}
function stepRoom(ctx, d) {
  const el = ctx.root.querySelector(".r5");
  if (!el) return;
  let order = [];
  try {
    order = roomOrder(ctx) || [];
  } catch (err) {
    order = [];
  }
  if (!order.length) order = allRooms(ctx).map((r) => r.id);
  const i = order.indexOf(el.dataset.room);
  if (i < 0 || order.length < 2) return;
  ctx.go("rum:" + order[(i + d + order.length) % order.length]);
}

/* Gestures, once for the panel: swipe on the room (layer), from an edge (room), down from the top (back), and the
   pull cord. Sliders, the lamps' own handles and the chips keep their gestures. */
function bindGestures(ctx) {
  const root = ctx.root;
  if (root.__r5) return;
  root.__r5 = true;
  let g = null, cord = null;
  const SKIP = "input, select, textarea, .r5-placer, .r5-chip, .r5-cord, .r5-rail, .r5-bar, .r5-nav, .r5-flash, .v5n-root, [data-drag]";
  root.addEventListener("pointerdown", (e) => {
    const page = e.target.closest?.(".r5");
    if (!page || e.button > 0) return;
    const c = e.target.closest(".r5-cord");
    if (c) {
      cord = { y: e.clientY, el: c, pull: 0, moved: false, id: e.pointerId };
      try {
        c.setPointerCapture(e.pointerId);
      } catch (err) {
        /* not capturable */
      }
      c.classList.add("drag");
      return;
    }
    if (e.target.closest(SKIP) || e.target.closest(".sheet")) return (g = null);
    const r = page.getBoundingClientRect();
    const edge = e.pointerType !== "mouse" && (e.clientX - r.left < 24 || r.right - e.clientX < 24);
    const onRoom = !!e.target.closest(".r5-room");
    // the room in 3D turns when dragged: that is not a swipe to the next layer
    if (!onRoom && !edge) return (g = null);
    if (!edge && e.target.closest(".m3-cv, .m3-ov")) return (g = null);
    g = { x: e.clientX, y: e.clientY, edge: edge ? (e.clientX - r.left < 24 ? 1 : -1) : 0, id: e.pointerId };
  });
  root.addEventListener("pointermove", (e) => {
    if (!cord || e.pointerId !== cord.id) return;
    const dy = Math.max(0, Math.min(70, e.clientY - cord.y));
    if (dy > 5) cord.moved = true;
    if (cord.moved) {
      cord.pull = dy;
      cord.el.style.setProperty("--pull", dy + "px");
      cord.el.classList.toggle("ready", dy >= 34);
    }
  });
  const up = (e) => {
    if (cord && e.pointerId === cord.id) {
      const c = cord;
      cord = null;
      c.el.classList.remove("drag", "ready");
      c.el.style.removeProperty("--pull");
      if (c.moved) {
        UI.cordSkip = true;
        setTimeout(() => (UI.cordSkip = false), 400);
        if (c.pull >= 34 && e.type === "pointerup") cordPull(ctx, c.el.closest(".r5")?.dataset.room).catch((err) => ctx.toast(String(err?.message || err)));
      }
      return;
    }
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y, x = g;
    g = null;
    if (e.type !== "pointerup") return;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      root.__r5swiped = Date.now();
      if (x.edge && Math.sign(dx) === x.edge) stepRoom(ctx, -x.edge);
      else stepLayer(ctx, dx < 0 ? 1 : -1);
    }
  };
  root.addEventListener("pointerup", up);
  root.addEventListener("pointercancel", up);
  // A tap that ended a swipe is not a tap on a lamp.
  root.addEventListener("click", (e) => {
    if (root.__r5swiped && Date.now() - root.__r5swiped < 300 && e.target.closest?.(".r5-room")) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
  // Down from the top of the page: back to the rooms (touch, so the page's own scroll keeps working).
  let pd = null;
  root.addEventListener("touchstart", (e) => {
    const page = e.target.closest?.(".r5");
    if (!page || e.touches.length !== 1 || e.target.closest(SKIP + ", .r5-col")) return (pd = null);
    const t0 = e.touches[0];
    pd = { y: t0.clientY, x: t0.clientX, top: (ctx.host?.scrollTop || 0) <= 2, page };
  }, { passive: true });
  root.addEventListener("touchmove", (e) => {
    if (!pd || !pd.top) return;
    const t0 = e.touches[0], dy = t0.clientY - pd.y, dx = t0.clientX - pd.x;
    if (dy > 16 && Math.abs(dx) < dy * 0.6) {
      pd.on = true;
      pd.dy = dy;
      pd.page.style.transform = `translateY(${Math.min(160, dy * 0.5)}px)`;
      pd.page.style.opacity = String(1 - Math.min(0.4, dy / 600));
    }
  }, { passive: true });
  const pend = () => {
    if (!pd?.on) return (pd = null);
    const p = pd;
    pd = null;
    p.page.style.transition = "transform .25s ease, opacity .25s ease";
    if (p.dy > 130) {
      p.page.style.transform = "translateY(40%)";
      p.page.style.opacity = "0";
      setTimeout(() => ctx.go("rum"), 200);
    } else {
      p.page.style.transform = "";
      p.page.style.opacity = "";
      setTimeout(() => p.page && (p.page.style.transition = ""), 300);
    }
  };
  root.addEventListener("touchend", pend);
  root.addEventListener("touchcancel", pend);
  // Narrow ↔ wide: draw again when the page crosses the line.
  let rsT = 0;
  window.addEventListener("resize", () => {
    if (UI.wide == null || !ctx.root.querySelector(".r5")) return;
    if (isWide(ctx) !== UI.wide) return ctx.render(true);
    // the doll's house follows the room box's size
    clearTimeout(rsT);
    rsT = setTimeout(() => {
      const box = ctx.root.querySelector(".r5-room"), vb = box?.querySelector("svg.iso")?.viewBox?.baseVal;
      if (!box || !vb) return;
      const bw = Math.round(box.clientWidth), bh = Math.round(box.clientHeight);
      if (Math.abs(vb.width - bw) > 6 || Math.abs(vb.height - bh) > 6) {
        UI.box[UI.wide ? "wide" : "narrow"] = [bw, bh];
        ctx.render(true);
      }
    }, 200);
  });
}

/* ------------------------------------------------------------------ acts */
const acts = {
  "r5-layer": (el, ev, ctx) => {
    const room = roomOf(ctx, el.closest(".r5")?.dataset.room);
    if (!room) return;
    if (UI.layer[room.id] === el.dataset.k) return;
    UI.layer[room.id] = el.dataset.k;
    UI.n++;
    ctx.render(true);
  },
  "r5-open": (el, ev, ctx) => {
    const id = el.closest("[data-room]")?.dataset.room || ctx.root.querySelector(".r5")?.dataset.room;
    const room = roomOf(ctx, id);
    if (!room) return;
    const k = el.dataset.k + (el.dataset.arg ? ":" + el.dataset.arg : "");
    if (!openKey(ctx, room, k) && !ORDER.includes(el.dataset.k) && el.dataset.k !== "apparater") ctx.toast(ctx.t("Det kan ikke åbnes endnu"));
  },
  "r5-cord": (el, ev, ctx) => {
    if (UI.cordSkip) return;
    // A tap: a small tug, then the same as a pull.
    el.style.setProperty("--pull", "30px");
    setTimeout(() => {
      el.style.removeProperty("--pull");
      cordPull(ctx, el.closest(".r5")?.dataset.room).catch((err) => ctx.toast(String(err?.message || err)));
    }, 320);
  },
  "r5-undo": (el, ev, ctx) => {
    const room = roomOf(ctx, el.dataset.id);
    if (!room) return;
    UI.flash = null;
    return lightsBack(ctx, room);
  },
  "r5-room": (el, ev, ctx) => stepRoom(ctx, +el.dataset.d || 1),
  // a room with a 3D house drawn as the doll's house (the device was busy or had no WebGL to spare): try 3D again
  "r5-3d": (el, ev, ctx) => (retry3(), ctx.render(true)),
  "r5-more": (el, ev, ctx) => moreInfo(ctx, el.dataset.id),
  "r5-media": (el, ev, ctx) => playPause(ctx, el.dataset.id),
  // the doll's house's curtain chip: open or close the room's curtains
  "r5-cover": (el, ev, ctx) => {
    const ids = String(el.dataset.ids || "").split(",").filter((id) => ctx.hass.states[id]);
    if (!ids.length) return;
    return ctx.call("cover", el.dataset.v === "close" ? "close_cover" : "open_cover", { entity_id: ids });
  },
  "r5-tv": (el, ev, ctx) => {
    const id = el.dataset.id, on = !["off", "standby"].includes(ctx.hass.states[id]?.state);
    return ctx.call("media_player", on ? "turn_off" : "turn_on", { entity_id: id });
  },
};

const css = `
.r5 { position: relative; display: flex; flex-direction: column; min-height: 100%; background: var(--r5-page); color: var(--ink); font-family: Inter, var(--font-body); }
.r5-top { position: relative; flex: none; overflow: hidden; padding-bottom: 10px; border-radius: 0 0 32px 32px; color: #fff; background-color: #1C1730; background-image: radial-gradient(130% 78% at 50% 44%, #3A2C4A 0%, #1C1730 72%); transition: background-color .6s ease; }
.r5-top.xray { background-color: #111A2E; background-image: linear-gradient(rgba(140,170,255,.07) 1px, transparent 1px), linear-gradient(90deg, rgba(140,170,255,.07) 1px, transparent 1px); background-size: 22px 22px; }
.r5 { --r5-rh: clamp(240px, 62vw, 440px); --r5-rt: calc(var(--hv-top, 82px) + 22px); }
.r5-stage { position: relative; height: calc(var(--r5-rt) + var(--r5-rh) + 82px); }
.r5-room { position: absolute; left: 0; right: 0; top: var(--r5-rt); height: var(--r5-rh); touch-action: pan-y; isolation: isolate; }
.r5-3d { position: absolute; left: 12px; bottom: 12px; z-index: 3; height: 44px; padding: 0 16px; border: 0; border-radius: 22px; background: rgba(20,17,38,.82); color: #F1EFFA; font: inherit; font-size: 14px; font-weight: 800; cursor: pointer; }
.r5-room .rm-svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; transition: filter .8s ease; }
.r5.iso3 { --r5-rt: calc(var(--hv-top, 82px) + 44px); }
.r5-room svg.iso { position: absolute; inset: 0; width: 100%; height: 100%; }
.r5.wide.iso3 .r5-room { top: calc(var(--hv-top, 82px) + 62px); }
.r5-top.xray .r5-room .rm-svg:not(.rm-lit) { filter: grayscale(.85) brightness(.56) contrast(.95); }
.r5-room .rm-svg [data-act="room-lamp"] { cursor: pointer; }
.r5-room:not(.lys) .rm-svg [data-act="room-lamp"] { pointer-events: none; }
.r5-room.lys .rm-lamp.is-off > circle:first-child { stroke: rgba(255,255,255,.62); stroke-width: 1.6; stroke-dasharray: 4 3; }
.r5-fade { position: absolute; inset: 0; pointer-events: none; background: linear-gradient(180deg, #2A2140 0%, rgba(42,33,64,0) 22%, rgba(28,23,48,0) 72%, #1C1730 100%); }
.r5-top.xray .r5-fade { background: linear-gradient(180deg, #111A2E 0%, rgba(17,26,46,0) 22%, rgba(17,26,46,0) 72%, rgba(17,26,46,.95) 100%); }
.r5-scan { position: absolute; left: 0; right: 0; top: 0; height: 2px; pointer-events: none; background: linear-gradient(90deg, transparent, var(--clt), transparent); box-shadow: 0 0 12px var(--clt); opacity: 0; animation: r5scan .9s cubic-bezier(.4,0,.2,1) both; }
@keyframes r5scan { from { transform: translateY(0); opacity: .95 } 85% { opacity: .7 } to { transform: translateY(var(--r5-rh, 270px)); opacity: 0 } }
.r5-bar { position: absolute; left: 16px; right: 52px; top: var(--hv-top, 82px); height: 48px; display: flex; align-items: center; gap: 8px; z-index: 3; }
.r5-tt { flex: 1; min-width: 0; color: #fff; }
.r5-tt h1 { margin: 0; font-family: var(--font-display); font-size: 26px; font-weight: 800; line-height: 28px; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-shadow: 0 1px 8px rgba(0,0,0,.35); }
.r5-st { display: flex; align-items: center; gap: 8px; font-size: 12.5px; line-height: 17px; font-weight: 700; color: var(--clt); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: color .4s ease; }
.r5-people { display: inline-flex; flex: none; }
.r5-people i { width: 18px; height: 18px; margin-left: -4px; border-radius: 9px; display: grid; place-items: center; font-style: normal; font-size: 10px; font-weight: 800; color: #fff; box-shadow: 0 0 0 1.5px #1C1730; }
.r5-people i:first-child { margin-left: 0; }
.r5-ib { position: relative; width: 44px; height: 44px; flex: none; border: 0; border-radius: 22px; background: rgba(255,255,255,.14); color: #fff; display: grid; place-items: center; cursor: pointer; -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); transition: transform .18s ease-out, background .3s ease; }
.r5-ib:active { transform: scale(.94); }
.r5-ib:focus-visible, .r5-ly:focus-visible, .r5-chip:focus-visible, .r5-cord:focus-visible, .r5-nb:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
.r5-ting.attention { color: #FFD58A; } .r5-ting.alarm { color: #FFB4B4; }
.r5-halo { position: absolute; left: 4px; top: 4px; width: 36px; height: 36px; border-radius: 18px; opacity: 0; pointer-events: none; }
.r5-ting.attention .r5-halo { background: rgba(245,158,11,.55); animation: r5breath 2.6s ease-in-out 3 both; }
.r5-ting.alarm .r5-halo { background: rgba(229,72,77,.6); animation: r5breath 1.6s ease-in-out infinite; }
@keyframes r5breath { 0% { opacity: 0; transform: scale(.85) } 50% { opacity: .75; transform: scale(1.2) } 100% { opacity: 0; transform: scale(1.32) } }
.r5-ting.alarm .r5-bell { transform-origin: 50% 12%; animation: r5shake 3s ease-in-out infinite; }
@keyframes r5shake { 0%, 32%, 100% { transform: rotate(0) } 6% { transform: rotate(-14deg) } 12% { transform: rotate(12deg) } 18% { transform: rotate(-8deg) } 24% { transform: rotate(5deg) } }
.r5-ib .r5-bell { position: relative; }
.r5-ok { position: absolute; right: 3px; top: 3px; width: 16px; height: 16px; border-radius: 8px; background: #2FB57A; color: #06331F; box-shadow: 0 0 0 2px #1C1730; display: grid; place-items: center; }
.r5-badge { position: absolute; right: 1px; top: 1px; min-width: 18px; height: 18px; padding: 0 4px; box-sizing: border-box; border-radius: 9px; font-size: 11px; font-weight: 800; line-height: 18px; text-align: center; box-shadow: 0 0 0 2px #1C1730; background: #F59E0B; color: #1B1730; }
.r5-ting.alarm .r5-badge { background: #C62828; color: #fff; }
.r5-cord { position: absolute; right: 0; top: 0; width: 44px; height: calc(var(--hv-top, 82px) + 116px); border: 0; padding: 0; background: transparent; touch-action: none; z-index: 4; cursor: grab; --pull: 0px; }
.r5-cl { position: absolute; left: 21px; top: 0; width: 2px; border-radius: 1px; background: rgba(255,255,255,.5); height: calc(var(--hv-top, 82px) + 58px + var(--pull)); transition: height .55s cubic-bezier(.34,1.3,.5,1); }
.r5-cb { position: absolute; left: 12px; top: calc(var(--hv-top, 82px) + 54px); width: 20px; height: 30px; border-radius: 10px; background: linear-gradient(180deg, #F0D3A8, #B9895A); transform: translateY(var(--pull)); transition: transform .55s cubic-bezier(.34,1.3,.5,1), box-shadow .3s ease-out; box-shadow: 0 4px 10px -4px rgba(0,0,0,.5); }
.r5-ct { position: absolute; right: 4px; top: calc(var(--hv-top, 82px) + 90px); white-space: nowrap; padding: 3px 8px; border-radius: 10px; font-size: 11.5px; font-weight: 800; line-height: 15px; background: rgba(18,15,42,.82); color: #fff; transform: translateY(var(--pull)); transition: transform .55s cubic-bezier(.34,1.3,.5,1); }
.r5-cord.drag .r5-cl, .r5-cord.drag .r5-cb, .r5-cord.drag .r5-ct { transition: none; }
.r5-cord.ready .r5-cb { box-shadow: 0 0 0 4px rgba(255,213,138,.45), 0 0 22px 6px rgba(255,190,110,.55); }
.r5-nav { position: absolute; right: 10px; top: calc(var(--r5-rt) + var(--r5-rh) - 40px); height: 32px; display: flex; align-items: center; gap: 2px; padding: 0 2px; border-radius: 16px; background: rgba(18,14,34,.6); z-index: 3; }
.r5-nb { width: 44px; height: 44px; margin: -6px -6px; border: 0; background: none; color: #fff; display: grid; place-items: center; cursor: pointer; }
.r5-dots { display: flex; gap: 4px; padding: 0 2px; }
.r5-dots i { width: 5px; height: 5px; border-radius: 3px; background: rgba(255,255,255,.4); }
.r5-dots i.on { width: 12px; background: #fff; }
.r5-dotn { font-size: 11.5px; font-weight: 800; padding: 0 4px; }
.r5-flash { position: absolute; left: 12px; top: calc(var(--r5-rt) + var(--r5-rh) - 42px); max-width: calc(100% - 170px); height: 36px; padding: 0 4px 0 14px; border-radius: 18px; background: rgba(18,14,34,.86); color: #fff; font-size: 12.5px; font-weight: 700; display: flex; align-items: center; gap: 8px; z-index: 3; animation: r5fade .35s ease both; }
.r5-flash span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.r5-flash button { height: 28px; padding: 0 12px; border: 0; border-radius: 14px; background: #fff; color: #1B1730; font: inherit; font-weight: 800; cursor: pointer; flex: none; }
@keyframes r5fade { from { opacity: 0 } }
.r5-rail { position: absolute; left: 12px; right: 12px; top: calc(var(--r5-rt) + var(--r5-rh) + 4px); height: 74px; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 2px; z-index: 3; }
.r5-rail:has(> :nth-child(4):last-child) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.r5-ly { height: 74px; min-width: 0; border: 0; background: transparent; padding: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 4px; color: #fff; cursor: pointer; font: inherit; }
.r5-lc { width: 48px; height: 48px; border-radius: 24px; display: grid; place-items: center; background: rgba(255,255,255,.08); color: rgba(255,255,255,.82); box-shadow: inset 0 0 0 1px rgba(255,255,255,.18); transition: background .35s ease, box-shadow .35s ease, color .35s ease, transform .2s ease; }
.r5-ly:active .r5-lc { transform: scale(.94); }
.r5-ly.on .r5-lc { background: color-mix(in srgb, var(--c) 30%, transparent); color: var(--clt); box-shadow: inset 0 0 0 2px var(--clt), 0 0 22px -6px var(--c); }
.r5-ll { font-size: 12px; line-height: 16px; white-space: nowrap; font-weight: 600; color: rgba(255,255,255,.78); }
.r5-ly.on .r5-ll { font-weight: 800; color: #fff; }
.r5-glow, .r5-ring { transform-box: fill-box; transform-origin: center; opacity: 0; }
.r5-ray { opacity: 0; stroke-dasharray: 10; }
.r5-go .r5-glow { animation: r5glow 1.8s ease-out both; }
@keyframes r5glow { 0% { opacity: 0; transform: scale(.5) } 45% { opacity: .55; transform: scale(1.15) } 100% { opacity: .3; transform: scale(1) } }
.r5-go .r5-ray { animation: r5ray .9s ease-out .35s both; }
@keyframes r5ray { 0% { opacity: 1; stroke-dashoffset: 10 } 100% { opacity: 1; stroke-dashoffset: 0 } }
.r5-go .r5-arc1 { animation: r5arc 1.2s ease-out 2 both; } .r5-go .r5-arc2 { animation: r5arc 1.2s ease-out .25s 2 both; }
@keyframes r5arc { 0% { opacity: 0; transform: translateX(-3px) } 50% { opacity: 1 } 100% { opacity: 1; transform: none } }
.r5-go .r5-ring { animation: r5ring 1.6s ease-out both; }
@keyframes r5ring { 0% { opacity: .9; transform: scale(.7) } 100% { opacity: 0; transform: scale(1.4) } }
.r5-chk, .r5-w { stroke-dasharray: 10; }
.r5-go .r5-chk { animation: r5draw .7s ease-out .4s both; }
@keyframes r5draw { 0% { stroke-dashoffset: 10 } 100% { stroke-dashoffset: 0 } }
.r5-go .r5-w { animation: r5draw 1.4s cubic-bezier(.45,0,.3,1) both; } .r5-go .r5-w2 { animation-delay: .2s; } .r5-go .r5-w3 { animation-delay: .4s; }
.r5-go .r5-led { animation: r5blink 1s ease-in-out 3 both; }
@keyframes r5blink { 0%, 100% { opacity: 1 } 50% { opacity: .12 } }
.r5-drum { transform-box: fill-box; transform-origin: center; }
.r5-go .r5-drum { animation: r5drum 2.6s cubic-bezier(.45,0,.55,1) both; }
@keyframes r5drum { to { transform: rotate(360deg) } }
.r5-chip { position: absolute; height: 44px; margin-top: -22px; padding: 0; border: 0; background: transparent; display: flex; align-items: center; cursor: pointer; z-index: 2; font: inherit; max-width: 70%; }
.r5-chip > span { height: 28px; padding: 0 10px 0 8px; border-radius: 14px; background: rgba(18,14,34,.78); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--clt) 80%, transparent); color: #fff; font-size: 11.5px; font-weight: 700; display: flex; align-items: center; gap: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: transform .2s ease; }
.r5-chip[data-warn] > span { box-shadow: inset 0 0 0 1.5px #FFB547; }
.r5-chip:active > span { transform: scale(.95); }
.r5-chip svg { flex: none; }
.r5-waves { position: absolute; left: 50%; top: 58%; width: 0; height: 0; pointer-events: none; }
.r5-waves i { position: absolute; left: -130px; top: -70px; width: 260px; height: 140px; border-radius: 50%; border: 1.5px solid var(--clt); opacity: 0; transform: scale(.08); animation: r5wave 4.8s cubic-bezier(.25,.6,.4,1) infinite; }
.r5-waves i:nth-child(2) { animation-delay: 1.6s; } .r5-waves i:nth-child(3) { animation-delay: 3.2s; }
.r5-waves.still i { animation: none; opacity: 0; }
@keyframes r5wave { 0% { transform: scale(.08); opacity: 0 } 14% { opacity: .85 } 100% { transform: scale(1); opacity: 0 } }
.r5-heat { position: absolute; left: 10%; right: 10%; bottom: 8%; height: 34%; border-radius: 50%; pointer-events: none; background: radial-gradient(closest-side, rgba(255,155,115,.5), rgba(255,155,115,0)); opacity: .25; transition: opacity 1.2s ease; filter: blur(6px); }
.r5-heat.on { opacity: .75; animation: r5rise 6s ease-in-out infinite; }
@keyframes r5rise { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(-6px) } }
.r5-nu { position: relative; }
.r5-col { min-width: 0; margin-top: 16px; }
.r5-panel { animation: r5panel .5s cubic-bezier(.2,.9,.3,1) both; }
@keyframes r5panel { from { opacity: 0; transform: translateY(10px) } }
.r5-placer { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 8px; padding: 14px; background: rgba(27,21,48,.22); box-shadow: inset 0 0 0 2px var(--ly-lys); cursor: crosshair; color: #fff; font-size: 13.5px; font-weight: 800; text-align: center; text-shadow: 0 1px 4px rgba(0,0,0,.6); }
.r5-pd { min-height: 44px; padding: 0 18px; border: 0; border-radius: 22px; background: #fff; color: #1B1730; font: inherit; font-weight: 800; cursor: pointer; text-shadow: none; }
.r5-room.placing .rm-svg [data-act] { pointer-events: none; }
.r5-room.placing .rm-svg { filter: none !important; }
.r5-none { margin: 8px 16px; color: var(--muted); font-size: 14px; }
.r5-gone { margin: calc(var(--hv-top, 82px) + 16px) 16px 16px; }
/* wide: the top on the left (sticky), the panel on the right */
.r5.wide { flex-direction: row; align-items: flex-start; min-height: 100vh; }
.r5.wide .r5-top { position: sticky; top: var(--r5-tabs, 0px); flex: 1 1 0; min-width: 0; height: calc(100vh - var(--r5-tabs, 0px)); min-height: 600px; display: flex; flex-direction: column; border-radius: 0 32px 32px 0; padding-bottom: 0; }
.r5.wide .r5-stage { flex: 1 1 auto; height: auto; min-height: 0; }
.r5.wide .r5-room { left: 24px; right: 136px; top: calc(var(--hv-top, 82px) + 58px); bottom: 12px; height: auto; }
.r5.wide .r5-room .rm-svg { -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 9%, #000 91%, transparent 100%), linear-gradient(180deg, transparent 0, #000 12%, #000 88%, transparent 100%); -webkit-mask-composite: source-in; mask-image: linear-gradient(90deg, transparent 0, #000 9%, #000 91%, transparent 100%), linear-gradient(180deg, transparent 0, #000 12%, #000 88%, transparent 100%); mask-composite: intersect; }
.r5.wide .r5-fade { display: none; }
.r5.wide .r5-bar { left: 24px; right: 76px; top: var(--hv-top, 82px); height: 56px; gap: 12px; }
.r5.wide .r5-tt h1 { font-size: 34px; line-height: 36px; }
.r5.wide .r5-st { font-size: 15px; line-height: 20px; }
.r5.wide .r5-ib { width: 56px; height: 56px; border-radius: 28px; }
.r5.wide .r5-halo { left: 8px; top: 8px; width: 40px; height: 40px; border-radius: 20px; }
.r5.wide .r5-cord { right: 16px; width: 56px; }
.r5.wide .r5-cl { left: 27px; } .r5.wide .r5-cb { left: 18px; }
.r5.wide .r5-rail { left: auto; right: 20px; top: calc(var(--hv-top, 82px) + 118px); bottom: 12px; width: 96px; height: auto; display: flex; flex-direction: column; justify-content: center; gap: 4px; overflow: hidden; }
.r5.wide .r5-ly { flex: 0 1 84px; min-height: 64px; width: 100%; justify-content: center; gap: 4px; border-radius: 20px; }
@media (max-height: 760px) { .r5.wide .r5-lc { width: 52px; height: 52px; } }
.r5.wide .r5-lc { width: 60px; height: 60px; border-radius: 30px; }
.r5.wide .r5-ll { font-size: 13px; }
.r5.wide .r5-nav { top: auto; bottom: 16px; right: auto; left: 24px; }
.r5.wide .r5-flash { top: auto; bottom: 60px; left: 24px; }
.r5.wide .r5-nu { flex: none; padding-bottom: 8px; }
.r5.wide .r5-col { flex: 0 0 clamp(420px, 42%, 620px); margin: 0; box-sizing: border-box; padding: calc(var(--hv-top, 82px) + 6px) 14px 28px; position: relative; }
.r5.wide .r5-col::before { content: ""; position: sticky; z-index: 20; display: block; top: var(--r5-tabs, 0px); margin: calc(-6px - var(--hv-top, 82px)) -14px 6px; height: var(--hv-top, 82px); background: #1C1730; border-radius: 0 0 0 28px; }
@media (min-width: 1180px) { .r5.wide .r5-panel { zoom: 1.12; } }
/* popups (the stand-ins while a popup's own module isn't built) */
.r5-sheet { background: var(--r5-page); }
.r5-sh-h { position: relative; display: flex; align-items: flex-start; gap: 12px; padding-top: 10px; }
.r5-sh-h > div { flex: 1; min-width: 0; }
.r5-sh-h h2 { margin: 2px 0 0; font-family: var(--font-display); font-size: 24px; font-weight: 800; }
.r5-grab { position: absolute; left: 50%; top: -6px; width: 42px; height: 5px; margin-left: -21px; border-radius: 3px; background: var(--line); }
.r5-x { width: 44px; height: 44px; flex: none; border: 0; border-radius: 22px; background: var(--surface); color: var(--ink); display: grid; place-items: center; box-shadow: inset 0 0 0 1px var(--line); cursor: pointer; }
.r5-list { display: grid; gap: 6px; margin-top: 14px; }
.r5-row { display: grid; gap: 2px; min-height: 52px; padding: 8px 14px; border: 0; border-radius: 16px; background: var(--surface); color: var(--ink); font: inherit; text-align: left; box-shadow: var(--r5-card-shadow); cursor: pointer; }
.r5-row b { font-size: 14.5px; } .r5-row small { color: var(--muted); font-size: 12.5px; }
@media (prefers-reduced-motion: reduce) {
  .r5-scan { display: none; } .r5-panel, .r5-flash { animation: none; }
  .r5-go .r5-glow { animation: none; opacity: .3; } .r5-go .r5-ray { animation: none; opacity: 1; stroke-dashoffset: 0; }
  .r5-go .r5-arc1, .r5-go .r5-arc2, .r5-go .r5-ring, .r5-go .r5-chk, .r5-go .r5-w, .r5-go .r5-led, .r5-go .r5-drum { animation: none; }
  .r5-ting .r5-halo, .r5-ting.alarm .r5-bell { animation: none; } .r5-ting.attention .r5-halo, .r5-ting.alarm .r5-halo { opacity: .45; }
  .r5-waves i { animation: none; opacity: 0; } .r5-heat.on { animation: none; }
  .r5-cl, .r5-cb, .r5-ct, .r5-lc, .r5-room .rm-svg { transition: none !important; }
}
`;

const en = {
  "Ingen lyd": "No sound", Spiller: "Playing", Pause: "Paused", Slukket: "Off", Stille: "Quiet",
  "Alarm · {name}": "Alarm · {name}", "{name} er åben": "{name} is open", "{n} er åbne": "{n} are open", "Roligt · alt lukket": "Calm · all closed", Roligt: "Calm",
  "Ingen målere": "No sensors", "Ingen apparater": "No appliances", "{n} af {total} tændt": "{n} of {total} on", "Alt slukket": "All off", "Ingen lamper": "No lamps",
  "{name} spiller. Tryk for pause": "{name} is playing. Tap to pause", "{name} er stille. Tryk for at spille": "{name} is quiet. Tap to play", Tv: "TV", tændt: "on", slukket: "off",
  "Fjernsynet er tændt. Tryk for at slukke": "The TV is on. Tap to turn it off", "Fjernsynet er slukket. Tryk for at tænde": "The TV is off. Tap to turn it on",
  åben: "open", lukket: "closed", "bevægelse nu": "motion now", rolig: "quiet", ulåst: "unlocked", låst: "locked", alarm: "alarm", ok: "OK",
  "Åbn luften i rummet": "Open the room's air", "God luft": "Good air", "Luften kan blive bedre": "The air could be better", Åbn: "Open",
  "Ting i rummet: alt er i orden. Åbn": "Things in the room: all is well. Open", "Ting i rummet: alarm. Åbn": "Things in the room: alarm. Open", "Ting i rummet: {n} trænger til noget. Åbn": "Things in the room: {n} need something. Open",
  "Vis i 3D": "Show in 3D", "{names} er hjemme": "{names} are home", "Andre rum": "Other rooms", "Forrige rum": "Previous room", "Næste rum": "Next room",
  "Sluk alt": "All off", "Tænd igen": "On again", Tænd: "On", "Træk i snoren: sluk alt lys i rummet (Hverdagsro)": "Pull the cord: turn off every light in the room (Hverdagsro)", "Træk i snoren: tænd lyset igen": "Pull the cord: turn the lights back on",
  Fortryd: "Undo", "Lag i rummet": "Layers in the room", "Lag {name}": "Layer {name}", Lys: "Light", Lyd: "Sound", Tryghed: "Safety", Luft: "Air", Apparater: "Appliances",
  "{name}, lag {layer}. Stryg til siden for at skifte lag.": "{name}, layer {layer}. Swipe sideways to change layer.", "Find i rummet: søg i alt det sjældne": "Find in the room: search everything rarely used",
  "Der er ikke noget i området i Home Assistant endnu.": "There is nothing in the area in Home Assistant yet.", "Der er ikke koblet noget til rummet endnu. Vælg rummets område, eller sæt ting i rummet i Husbyggeren.": "Nothing is linked to the room yet. Choose the room's area, or place things in the room in the House builder.",
  Luk: "Close", "Batteri {v} %": "Battery {v} %", "Svarer ikke": "Not responding", "Ting i {room}": "Things in {room}", Vedligehold: "Upkeep", "Alt er i orden.": "All is well.",
  "Find i rummet": "Find in the room", "Der er ikke noget i rummet i Home Assistant.": "There is nothing in the room in Home Assistant.", "Dagen i rummet": "The day in the room", "Intet endnu i dag.": "Nothing yet today.",
  "Tilpas rummet: navne, skjulte lamper, forsiden, billede og lampernes pladser": "Customise the room: names, hidden lamps, front page, picture and where the lamps sit", "Tryk der, hvor {name} skal sidde": "Tap where {name} should go", Færdig: "Done", Vend: "Turn", "Vend rummet": "Turn the room", "Rediger rummet: flyt, fjern, tilføj og kobl ting": "Edit the room: move, remove, add and link things",
  "Sluk alt · Hverdagsro": "All off · Hverdagsro", "Rummet findes ikke længere": "The room no longer exists", "Til rummene": "To the rooms", "Tændt igen": "On again", Tændt: "On", "Det kan ikke åbnes endnu": "That can't be opened yet",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
roomShell = own("room5", roomShell);
openKey = own("room5", openKey);

export default { id: "room5", views: {}, acts, inputs: {}, css, en, init: bindGestures };
