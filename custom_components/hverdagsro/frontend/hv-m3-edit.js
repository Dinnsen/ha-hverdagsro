/* Hverdagsro – Husbyggeren med 3D (0.38.0, 0.39.0): move and turn the furniture and lamps of a 3D room, make them
   see-through or hide them, furnish it from Hverdagsro's own library (hv-m3-cat.js), change a piece's size, its wall
   and frame, the cabinets along a wall, and how the room is made (walls closed, tiles, rooms drawn with it, the floor).
   Prototypes: "Husbygger3D" (runde 6), "runde 7: Møblér i 3D" (Bibliotek, Billede, Skabe, Rum, Stykke).
   On Gem the room's light is worked out again in a worker (hv-m3-work.js "rebake"); a change to how the room is made
   builds it again from the house's 3D file (kept on Home Assistant, "read" + "build" + "bake"). The corrections are
   also kept in ctx.data.model3d (things, extra, opts), so a new file of the house keeps them (hv-m3-import.js).

   The family's own models (0.42) are the library's last category, Mine: a model file is read on the page
   (hv-m3-own.js, loaded when needed), shown, sized and stored privately (hv-m3-ownreg.js "HVLB", model3d.py lib/).

   Exports: openEdit(ctx, roomId, { lib, sel }) */
import { esc } from "./hv-core.js";
import { addTexts } from "./hv-text.js";
import { houseModel } from "./hv-house.js";
import { BUILD_V, cfg3, room3, roomBin, put3, Pool, lampStates, forgetBin, fixedYaw, syncDrawing, loadMine, mineOf, libUrl, sha, keptGlb } from "./hv-m3.js";
import { funcOf, pieceEnt, entChoices, groupOf, GROUPS, nameOf, srcOf, samePlace, applyMap, inPoly, nearOf } from "./hv-m3.js";
import { ownOf, setOwn, encodeOwn } from "./hv-m3-ownreg.js";
import { view3d, dragTurn } from "./hv-m3-view.js";
import { pack, unpack, roomMesh, editMesh, ONWALL } from "./hv-m3-bake.js";
import { libraryMesh, libraryLamps } from "./hv-m3-lib.js";
import { CAT, CELL_W, CELL_H, COLS, footOf, EN as CAT_EN } from "./hv-m3-cat.js";

const E = {};
let C = null;
const t = (s, v) => C.t(s, v);
const SPRITE = new URL("./hv-m3-lib.webp", import.meta.url).href;
const ico = (d, sz = 20, sw = 2.2) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TURNI = `<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>`, BACK = `<path d="M15 6l-6 6 6 6"/>`, FWD = `<path d="M9 6l6 6-6 6"/>`;
const RULERI = `<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>`;
const MAGI = `<path d="M6 3v8a6 6 0 0 0 12 0V3"/><path d="M6 7h4M14 7h4"/>`, UPI = `<path d="M6 15l6-6 6 6"/>`, DNI = `<path d="M6 9l6 6 6-6"/>`;
const UNDO = `<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-4"/>`, PLUS = `<path d="M12 5v14M5 12h14"/>`, X = `<path d="M6 6l12 12M18 6L6 18"/>`;
const SEARCH = `<path d="M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM20 20l-4-4"/>`, TRASH = `<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>`, CHECK = `<path d="M5 12l5 5 9-10"/>`;
const LIST = `<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>`, EYE = `<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>`;
const Q = `<path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/>`, HOME = `<path d="M4 11l8-7 8 7v9H4z"/>`;
// what hangs on a wall (the picture panel for pictures and mirrors); cabinet modules (the cabinet panel)
const PICS = new Set(["pic", "canvas", "mirror"]);
const MODS = new Set(["modo", "modc", "modd", "tallc", "wallc", "kbase", "ksink", "washer", "dryer", "dish", "fridge", "frfr", "freezer", "winec"]);
// the groups an own model can go in (Møbler on the room page sorts by them)
const OWNG = [["mob", "Møbler"], ["app", "Apparater"], ["skab", "Skabe og bad"], ["pynt", "Pynt"]];
const OWNPL = ["Gulv", "Væg", "På møbel", "Loft"];
let OWNMOD = null;
const ownMod = () => (OWNMOD = OWNMOD || import("./hv-m3-own.js"));
const PICT = new Map();
/* the library with the family's own models last (Mine) */
function cats() {
  const mine = mineOf(C).map((m) => ({ n: m.n || "Model", k: "fk", v: "own", own: m.id, s: m.s, pl: m.pl, opts: OWNPL, th: -1 }));
  const cs = [...CAT, { c: "Mine", mine: true, items: mine }];
  // the house's own and Home Assistant's first (worked out again only when the room's pieces change)
  const key = `${E.room}|${E.n}|${E.add.length}|${Object.keys(E.ents).length}`;
  if (!E.cats || E.cats.key !== key) E.cats = { key, house: houseItems(), ha: haItems() };
  return [{ c: "I huset", house: true, items: E.cats.house }, { c: "Fra Home Assistant", ha: true, items: E.cats.ha }, ...cs];
}
/* the library piece a kind of thing is drawn with */
const LIBK = { airfryer: "airfryer", speaker: "spk", tv: "tvw", washer: "washer", dryer: "dryer", dish: "dish", oven: "oven", hob: "hob", hood: "hood", coffee: "coffeem2", micro: "micro", fridge: "fridge", freezer: "freezer", light: "ceiling" };
function libItem(k, v) {
  for (const c of CAT) for (const item of c.items) if (item.k === k && item.v === v) return item;
  return null;
}
/* what the room's pieces already follow (this session's choices too) */
function followed() {
  const out = new Set();
  for (const it of E.P.items) {
    if (it.gone) continue;
    const e = entOfIt(it);
    if (e) out.add(e);
  }
  for (const x of E.add) if (x.ent) out.add(x.ent);
  return out;
}
/* Fra Home Assistant: the room's players and machines (its area, Apparater's room) that no piece follows yet; put in
   with a piece of their kind and coupled from the start */
function haItems() {
  const S = C.hass.states, Ent = C.hass.entities || {}, Dev = C.hass.devices || {}, have = followed(), seen = new Set(), out = [];
  const area = (e) => Ent[e]?.area_id || Dev[Ent[e]?.device_id]?.area_id || "";
  const add = (ent, kind, name) => {
    if (!ent || have.has(ent) || seen.has(ent) || !S[ent]) return;
    const base = libItem("fk", LIBK[kind]);
    if (!base) return;
    seen.add(ent);
    out.push({ ...base, n: name || C.name(ent) || ent, ent, raw: true, kind });
  };
  for (const a of C.data?.appliances || []) if (!a.hidden && LIBK[a.kind] && (a.room === E.room || (!a.room && area(a.entity) === E.room))) add(a.entity, a.kind, a.name);
  for (const e of Object.keys(S)) {
    if (!e.startsWith("media_player.") || area(e) !== E.room) continue;
    const st = S[e], tvish = /tv|fjernsyn|apple_tv|chromecast|android_tv|webos|bravia/i.test(e + " " + (st.attributes?.device_class || "")) || st.attributes?.device_class === "tv";
    add(e, tvish ? "tv" : "speaker");
  }
  return out;
}
/* I huset: what Husbyggeren's drawing has in this room with an entity but no piece in 3D (speakers, TVs, machines), at
   its place; and the library pieces of the other rooms, to copy */
const TYPE2K = { airfryer: "airfryer", speaker: "speaker", tv: "tv", washer: "washer", dryer: "dryer", dish: "dish", oven: "oven", hob: "hob", coffee: "coffee", fridge: "fridge", freezer: "freezer" };
function houseItems() {
  const H = C.data?.house || {}, room = (H.rooms || []).find((r) => r.id === E.room), have = followed(), out = [];
  if (room?.pts && E.R.map)
    for (const i of H.items || []) {
      const kind = TYPE2K[i.type];
      if (!kind || !i.ent || have.has(i.ent) || !inPoly(i.x, i.y, room.pts)) continue;
      const base = libItem("fk", i.type === "speaker" && (i.sk === "wall" || i.sk === "inwall") ? "spkw" : i.type === "speaker" && i.sk === "ceil" ? "spkc" : i.type === "speaker" && i.sk === "sub" ? "sub" : i.type === "speaker" && i.sk === "bar" ? "bar" : LIBK[kind]);
      if (base) out.push({ ...base, n: i.name || C.name(i.ent) || base.n, ent: i.ent, raw: true, at: applyMap(E.R.map, i.x, i.y), kind });
    }
  const names = Object.fromEntries((H.rooms || []).map((r) => [r.id, r.name]));
  for (const [rid, list] of Object.entries(cfg3(C).extra || {})) {
    if (rid === E.room) continue;
    for (const x of list) {
      if (x.fk === "own" || !(x.fk || x.lk)) continue;
      const base = libItem(x.fk ? "fk" : "lk", x.fk || x.lk);
      if (!base) continue;
      out.push({ ...base, n: x.name || base.n, raw: !!x.name, s: [x.w, x.d, x.h], vars: null, copy: x, from: names[rid] || rid });
    }
  }
  return out;
}
const WALLY = ONWALL;

export async function openEdit(ctx, roomId, o = {}) {
  C = ctx;
  const r3 = room3(ctx, roomId);
  if (!r3) return;
  let R;
  try {
    R = await roomBin(ctx, r3.rev);
  } catch (err) {
    ctx.toast(t("Rummet i 3D kunne ikke hentes."));
    return;
  }
  close(true);
  const room = houseModel(ctx).rooms.find((r) => r.id === roomId);
  Object.assign(E, {
    room: roomId, name: room?.name || "", rev: r3.rev, R, P: R, sel: null, move: {}, show: {}, add: [], edits: {}, del: new Set(), opts: null, saving: null, view: null, n: 0, yaw: null,
    mode: o.lib ? "lib" : "plan", lib: { cat: 0, item: -1, v: 0, pl: null, q: "" }, put: null, help: {}, mod: null, glb: null, near: null,
    ents: {}, pick: null, nearv: null, list: "all", pxu: 0,
  });
  // Flyt from the room's Møbler: that piece chosen on the plan
  if (o.sel) {
    const i = R.items.findIndex((it) => it.id === o.sel);
    if (i >= 0) select(i);
  }
  const el = document.createElement("div");
  el.className = "m3e";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", t("Husbyggeren · {name}", { name: E.name }));
  (ctx.root.querySelector("#app") || ctx.root).appendChild(el);
  E.el = el;
  ctx._busy = true;
  el.addEventListener("click", onClick);
  el.addEventListener("input", onInput);
  el.addEventListener("change", onChange);
  el.addEventListener("pointerdown", onDown);
  addEventListener("keydown", onKey, true);
  draw();
  // the family's own models: read, then drawn as they are (a box until then)
  if (mineOf(ctx).length)
    Promise.all([loadMine(ctx), ownMod()]).then(() => {
      if (!E.el) return;
      if (E.add.some((x) => x.fk === "own")) rebuild();
      draw();
    });
}
function close(quiet = false) {
  if (!E.el) return;
  E.view?.dispose();
  E.pool?.stop();
  E.el.remove();
  E.el = null;
  removeEventListener("keydown", onKey, true);
  if (C) {
    C._busy = false;
    if (!quiet) C.render(true);
  }
}
function onKey(e) {
  if (!E.el) return;
  if (e.key === "Escape" && !E.saving) {
    e.stopPropagation();
    if (E.mode !== "plan") {
      E.mode = "plan";
      return draw();
    }
    close();
  }
}
/* 0.62.2: the angle the room is turned to here (Vend, dragging) is the room's fixed angle: it opens so on its page
   and on Hjem's room card. In quarter turns, 0–4. */
const QT = Math.PI / 2;
const quarter = (y) => (Math.round(((((y || 0) / QT) % 4) + 4) % 4 * 1000) / 1000) % 4;
const yawMoved = () => E.yaw != null && quarter(E.yaw) !== quarter(E.yaw0);
const dirty = () => yawMoved() || Object.keys(E.move).length || Object.keys(E.show).length || E.add.length || Object.keys(E.edits).length || E.del.size || !!E.opts || Object.keys(E.ents).length || !!E.nearv;
const items = () => E.P.items.map((it, i) => ({ ...it, i })).filter((it) => !it.gone && !E.del.has(it.i));
const showOf = (it) => (E.show[it.id] != null ? E.show[it.id] : cfg3(C).things?.[`${E.room}:${it.id}`]?.show || 0);
const T = (s) => (C.lang === "en" ? CAT_EN[s] || s : s);
/* the key an item's entity is chosen under: a lamp of the file by its lamp, a library piece, a thing of the file */
function entKey(it) {
  if (it.lamp != null && !pieceOf(it)) return "l:" + (E.P.lamps[it.lamp]?.id ?? it.lamp);
  return (pieceOf(it) ? "x:" : "f:") + it.id;
}
function entOfIt(it) {
  const k = entKey(it);
  if (E.ents[k] != null) return E.ents[k];
  const a = E.add.find((x) => x.id === it.id);
  if (a) return a.ent || "";
  return pieceEnt(C, E.room, E.P, it);
}
/* the item as funcOf sees it (a library piece's kind from its saved list) */
const kindOf = (it) => {
  const x = pieceOf(it);
  return funcOf(x ? { ...it, fk: x.fk, lk: x.lk } : it);
};
const roomOpts = () => E.opts || cfg3(C).opts?.[E.room] || {};

/* a library piece as it is now: from what was added in this session, or the room's saved list, with this session's
   changes; null for a thing of the file */
function pieceOf(it) {
  if (!it) return null;
  const a = E.add.find((x) => x.id === it.id);
  if (a) return a;
  const ex = (cfg3(C).extra?.[E.room] || []).find((x) => x.id === it.id);
  return ex ? { ...ex, ...(E.edits[it.id] || {}) } : null;
}
function catOf(x) {
  if (x.fk === "own") return cats().at(-1).items.find((i) => i.own === x.own) || { n: x.name || "Model", pl: "Gulv", th: -1, own: x.own };
  for (const c of CAT) for (const item of c.items) if (item.v === (x.fk || x.lk) && item.k === (x.fk ? "fk" : "lk")) return item;
  return null;
}

/* ------------------------------------------------------------------ drawing */
const thumb = (i, sz) => {
  const h = (sz * CELL_H) / CELL_W;
  return `<span class="m3e-th" aria-hidden="true" style="width:${sz}px;height:${h.toFixed(0)}px;background-image:url(${SPRITE});background-size:${COLS * sz}px auto;background-position:${-(i % COLS) * sz}px ${(-Math.floor(i / COLS) * h).toFixed(1)}px"></span>`;
};
/* a library card's picture: the sprite's, or an own model drawn on the page */
function thumbIt(it, sz) {
  if (!it.own) return thumb(it.th, sz);
  const h = ((sz * CELL_H) / CELL_W).toFixed(0);
  let url = PICT.get(it.own);
  if (url == null && ownOf(it.own) && OWNMOD) {
    OWNMOD.then((M) => {
      if (PICT.has(it.own)) return;
      PICT.set(it.own, M.thumbOf(ownOf(it.own), CELL_W, CELL_H) || "");
      E.el && draw();
    });
    url = "";
  }
  return `<span class="m3e-th own" aria-hidden="true" style="width:${sz}px;height:${h}px${url ? `;background-image:url(${url})` : ""}"></span>`;
}
const seg = (list, label, act) =>
  `<div class="m3e-seg" role="group" aria-label="${esc(label)}">${list.map(([v, lab, on]) => `<button data-a="${act}" data-v="${esc(v)}" aria-pressed="${!!on}" class="${on ? "on" : ""}">${esc(lab)}</button>`).join("")}</div>`;
const sw = (on, act, label) => `<button class="m3e-sw${on ? " on" : ""}" role="switch" aria-checked="${!!on}" aria-label="${esc(label)}" data-a="${act}"><span></span></button>`;
const qb = (k, label) => `<button class="m3e-q" data-a="help" data-v="${k}" aria-pressed="${!!E.help[k]}" aria-label="${esc(label)}">${ico(Q, 17)}</button>`;
const tip = (k, text) => (E.help[k] ? `<p class="m3e-tip">${esc(text)}</p>` : "");

function draw() {
  if (!E.el) return;
  const wide = (C.host?.clientWidth || innerWidth) >= 900;
  E.el.classList.toggle("wide", wide);
  E.el.classList.toggle("rum", E.mode === "rum");
  E.el.classList.toggle("libm", E.mode === "lib" || E.mode === "own");
  E.el.classList.toggle("tallp", E.mode === "list" || E.mode === "rum");
  // a computer: the chosen thing's controls stand to the right of the room, as an inspector (0.49)
  const chosen = E.sel != null && E.P.items[E.sel] && !E.del.has(E.sel) && !E.pick;
  E.el.classList.toggle("insp", wide && chosen && E.mode !== "lib" && E.mode !== "own");
  const save = E.saving ? (E.saving.pct != null ? t("Lyset regnes ud … {n} %", { n: Math.round(E.saving.pct * 100) }) : E.saving.txt || t("Gemmer …")) : t("Gem");
  const left = E.mode === "own" ? ownPanel() : E.mode === "lib" ? libPanel() : E.mode === "pic" ? picPanel() : E.mode === "mod" ? modPanel() : E.mode === "rum" ? rumPanel() : E.mode === "list" ? listPanel() : `<div class="m3e-plan${wide ? " tabs" : ""}">${wide ? `<div class="m3e-ltabs" role="group" aria-label="${esc(t("Vis"))}"><button class="on" aria-pressed="true" data-a="plan">${esc(t("Plan"))}</button><button aria-pressed="false" data-a="list">${esc(t("Ting i rummet"))}</button></div>` : ""}${planSvg()}</div>`;
  const put = E.put ? `<div class="m3e-put" role="status">${ico(CHECK, 18, 2.8)}<span>${esc(t("{name} står i rummet. Gem lyser det op.", { name: E.put }))}</span></div>` : "";
  E.el.innerHTML = `<header class="m3e-h"><button class="m3e-x" data-a="close" aria-label="${esc(t("Tilbage"))}">${ico(BACK)}</button><h2>${esc(t("Husbyggeren"))} <span>· ${esc(E.name)}</span></h2><button class="m3e-btn soft" data-a="reset" ${dirty() && !E.saving ? "" : "disabled"}>${ico(UNDO, 18)}<span>${esc(t("Fortryd alt"))}</span></button><button class="m3e-btn go" data-a="save" ${dirty() && !E.saving ? "" : "disabled"}>${esc(save)}</button></header>
<main class="m3e-b"><div class="m3e-left">${left}</div><div class="m3e-3d"><canvas class="m3e-cv" role="img" aria-label="${esc(t("Rummet i 3D"))}"></canvas>${put}<button class="m3e-turn" data-a="vend" aria-label="${esc(t("Vend rummet"))}"><span>${ico(TURNI, 16, 2.4)}${esc(t("Vend"))}</span></button><button class="m3e-turn m3e-snapb${E.snap === false ? "" : " on"}" data-a="snap" aria-pressed="${E.snap !== false}" aria-label="${esc(t("Snap til vægge og ting"))}"><span>${ico(MAGI, 16, 2.4)}${esc(t("Snap"))}</span></button><button class="m3e-turn m3e-measb${E.meas ? " on" : ""}" data-a="meas" aria-pressed="${!!E.meas}" aria-label="${esc(t("Vis afstande til væggene"))}"><span>${ico(RULERI, 16, 2.4)}${esc(t("Mål"))}</span></button><p class="m3e-snapt" role="status" hidden></p></div></main>
<footer class="m3e-f">${bar()}</footer>`;
  setTimeout(view, 0);
  requestAnimationFrame(fitHits);
  requestAnimationFrame(() => snapSay(""));
}
/* Gem and Fortryd alt follow a turn without drawing the editor again */
function gemOn() {
  for (const b of E.el?.querySelectorAll(".m3e-h [data-a=save], .m3e-h [data-a=reset]") || []) b.disabled = !dirty() || !!E.saving;
}
/* every thing on the plan can be hit with a finger: at least 44 px across, whatever its size */
function fitHits() {
  const svg = E.el?.querySelector(".m3e-svg");
  if (!svg) return;
  const vb = svg.viewBox.baseVal, r = svg.getBoundingClientRect();
  if (!vb?.width || !r.width) return;
  const pxu = Math.min(r.width / vb.width, r.height / vb.height);
  E.hitR = 22 / pxu;
  for (const c of svg.querySelectorAll(".m3e-hit")) c.setAttribute("r", Math.max(+c.dataset.b || 0, E.hitR).toFixed(0));
}

/* the bar at the bottom: what is chosen in the library, the chosen piece, or the way to the library and the room */
function bar() {
  if (E.mode === "own") {
    const O = E.own || {};
    const ok = O.m && !O.busy && !O.saving;
    return `<div class="m3e-sel"><div class="m3e-sn wide"><b>${esc(O.n || t("Ny model"))}</b><span>${esc(O.s ? `${Math.round(O.s[0] * 100)} × ${Math.round(O.s[1] * 100)} × ${Math.round(O.s[2] * 100)} cm` : "")}</span></div><span class="m3e-sp"></span><button class="m3e-btn go big" data-a="ownsave" ${ok ? "" : "disabled"}>${esc(t(O.saving ? "Gemmer …" : "Gem i biblioteket"))}</button></div>`;
  }
  if (E.mode === "lib") {
    const L = E.lib, c = cats()[L.cat], it = c && L.item >= 0 ? c.items[L.item] : null;
    if (!it) return `<p class="m3e-none">${esc(t("Vælg noget i biblioteket"))}</p>`;
    const v = it.vars ? it.vars[Math.min(L.v, it.vars.length - 1)] : null, s = v ? v.s : it.s, pl = L.pl || it.pl;
    const vars = it.vars ? `<div class="m3e-vars" role="group" aria-label="${esc(t("Størrelse"))}">${it.vars.map((x, i) => `<button data-a="var" data-v="${i}" aria-pressed="${i === L.v}" class="${i === L.v ? "on" : ""}">${esc(T(x.l))}</button>`).join("")}</div>` : "";
    const pls = it.opts ? seg(it.opts.map((p) => [p, T(p), p === pl]), t("Placering"), "pl") : "";
    const del = it.own ? `<button class="m3e-tb sm red" data-a="owndel">${esc(t("Slet"))}</button>` : "";
    const fol = it.ent ? ` · ${C.name(it.ent) || it.ent}` : "";
    return `<div class="m3e-sel">${thumbIt(it, 110)}<div class="m3e-sn"><b>${esc(it.raw ? it.n : T(it.n))}</b><span>${esc(sizeTxt(s))} · ${esc(T(pl))}${esc(fol)}</span></div>${vars}${pls}${del}<span class="m3e-sp"></span><button class="m3e-btn go big" data-a="put">${esc(t("Sæt i rummet"))}</button></div>`;
  }
  if (E.pick) {
    const btn = (i) => `<button class="m3e-btn soft" data-a="pick" data-v="${i}">${esc(itName(E.P.items[i]))}</button>`;
    return `<div class="m3e-links pick"><span class="m3e-hint">${esc(t("Flere ting her – vælg en"))}</span>${E.pick.map(btn).join("")}<button class="m3e-btn soft" data-a="pick" data-v="-1">${esc(t("Annullér"))}</button></div>`;
  }
  const it = E.sel != null ? E.P.items[E.sel] : null;
  if (it && !E.del.has(E.sel)) return pieceBar(it);
  return `<div class="m3e-links"><button class="m3e-btn soft big" data-a="lib">${ico(PLUS, 18, 2.6)}${esc(t("Tilføj"))}</button><button class="m3e-btn soft big" data-a="list">${ico(LIST, 18, 2.2)}${esc(t("Ting i rummet"))}</button><button class="m3e-btn soft big" data-a="rum">${ico(HOME, 18, 2.2)}${esc(t("Rummet"))}</button><span class="m3e-hint">${esc(t("Tryk på en ting i rummet eller på planen"))}</span></div>`;
}
const sizeTxt = (s) => (s[0] && s[2] ? `${Math.round(s[0] * 100)} × ${Math.round((s[1] > 0.1 ? s[1] : s[2]) * 100)} cm` : "");

/* a chosen piece: its name, Drej and Fjern; a library piece's size and Vis altid; a lamp's or machine's entities */
function pieceBar(it) {
  const x = pieceOf(it), sh = showOf(it);
  const name = esc(it.n || (x ? T(catOf(x)?.n || "") : "") || t("Møbel"));
  if (!x) {
    const kind = kindOf(it), fol = kind ? `<div class="m3e-ents">${follow(kind, entOfIt(it), entKey(it))}</div>` : "";
    return `<div class="m3e-sel"><div class="m3e-sn wide"><b>${name}</b><span>${esc(t(it.lamp != null ? "Lampe fra 3D-filen" : "Fra 3D-filen"))}</span></div><div class="m3e-tools"><button class="m3e-tb" data-a="turn">${esc(t("Drej"))}</button><button class="m3e-tb${sh === 1 ? " on" : ""}" data-a="see" aria-pressed="${sh === 1}">${esc(t("Gennemsigtig"))}</button><button class="m3e-tb${sh === 2 ? " on" : ""}" data-a="hide" aria-pressed="${sh === 2}">${esc(t(sh === 2 ? "Vis" : "Skjul"))}</button></div>${nudgeHtml()}${fol}${UNSEL()}</div>`;
  }
  const cat = catOf(x), wall = WALLY.has(x.fk) || x.lk === "mirrorl" || x.lk === "wall";
  const dims = [["w", t("Bredde")], ["d", t("Dybde")], ["h", t("Højde")], ["y", t(wall ? "Højde til midten" : "Over gulvet")]]
    .map(([k, lab]) => {
      const v = Math.round(((x[k] ?? (k === "y" ? 0 : 0.5)) + (k === "y" && wall ? (x.h || 0) / 2 : 0)) * 100);
      return `<div class="m3e-dim"><span>${esc(lab)}</span><div><button data-a="dim" data-k="${k}" data-v="-5" aria-label="${esc(t("Mindre"))}">−</button><b>${v} cm</b><button data-a="dim" data-k="${k}" data-v="5" aria-label="${esc(t("Større"))}">+</button></div></div>`;
    })
    .join("");
  const kind = kindOf(it), ents = x.lk ? entRows(x) : kind ? `<div class="m3e-ents">${follow(kind, entOfIt(it), entKey(it))}</div>` : "";
  const pin = wall || x.hung ? `<div class="m3e-pin"><div class="m3e-pinh"><b>${esc(t("Vis altid"))}</b>${qb("pin", t("Hvad betyder Vis altid?"))}${sw(!!x.pin, "pin", t("Vis altid"))}</div>${tip("pin", t("Vises, selv når væggen bag den er skjult, så du kan se den fra denne side."))}</div>` : "";
  // Sidder på: a piece that can stand on the floor, on furniture (or hang on a wall) – the top it stands on is found
  const opts = cat?.opts || (cat?.pl === "På møbel" ? ["Gulv", "På møbel"] : null);
  let onSeg = "";
  if (opts && !wall) {
    const cur = (x.y || 0) > 0.05 ? "På møbel" : "Gulv";
    onSeg = `<div class="m3e-on"><span>${esc(t("Sidder på"))}</span>${seg(opts.map((o) => [o, T(o), o === cur]), t("Sidder på"), "on")}</div>`;
  }
  // on the wall: which wall and where on it; against a wall: Fyld ud (to the next wall or neighbour)
  let place = onSeg;
  if (wall && it.lo) {
    const xm = movedOf(x, E.sel), sd = wallsOf()[sideAt(xm)], u = (xm.x - sd.p[0]) * sd.d[0] + (xm.z - sd.p[1]) * sd.d[1], w = x.w || 0.6;
    const at = Math.abs(u - sd.len / 2) < 0.03 ? "m" : Math.abs(u - w / 2) < 0.03 ? "l" : Math.abs(u - (sd.len - w / 2)) < 0.03 ? "r" : "";
    place += `<div class="m3e-place"><div class="m3e-step"><button data-a="wall" data-v="-1" aria-label="${esc(t("Forrige væg"))}">${ico(BACK, 18)}</button><b>${esc(sd.name)}</b><button data-a="wall" data-v="1" aria-label="${esc(t("Næste væg"))}">${ico(FWD, 18)}</button></div>${seg([["l", t("Venstre"), at === "l"], ["m", t("Midt"), at === "m"], ["r", t("Højre"), at === "r"]], t("På væggen"), "wpos")}</div>`;
  } else if (it.lo && !isWally(x)) {
    // against a wall, or a piece that belongs against one (Fyld ud puts it there first)
    const sd = wallsOf()[sideAt(movedOf(x, E.sel))], g = wallGap(sd, boxOf(E.sel));
    if ((g != null && Math.abs(g) < 0.06) || BACKWALL.has(x.fk)) place += `<button class="m3e-tb fill" data-a="fill">${esc(t("Fyld ud"))}</button>`;
  }
  // a phone: the controls in three tabs (Flyt, Størrelse, Følger); a computer shows them all
  const tabs = [["flyt", "Flyt"], ["str", "Størrelse"], ...(ents || pin ? [["fol", "Følger"]] : [])];
  if (!tabs.some(([k]) => k === E.ptab)) E.ptab = "flyt";
  const pg = (k, html) => `<div class="m3e-pg${E.ptab === k ? " on" : ""}">${html}</div>`;
  const tabBar = `<div class="m3e-ptabs" role="tablist" aria-label="${esc(name)}">${tabs.map(([k, lab]) => `<button role="tab" data-a="ptab" data-v="${k}" aria-selected="${E.ptab === k}" class="${E.ptab === k ? "on" : ""}">${esc(t(lab))}</button>`).join("")}</div>`;
  return `<div class="m3e-sel piece"><div class="m3e-sn"><b>${name}</b><span>${esc(t(wall ? "Hænger på væggen" : cat?.pl === "Loft" ? "I loftet" : "Står på gulvet"))}</span><div class="m3e-tools"><button class="m3e-tb sm" data-a="turn">${esc(t("Drej"))}</button><button class="m3e-tb sm red" data-a="remove">${esc(t("Fjern"))}</button></div></div>${tabBar}${pg("flyt", place + nudgeHtml())}${pg("str", `<div class="m3e-dims">${dims}</div>`)}${pg("fol", ents + pin)}${UNSEL()}</div>`;
}
/* a library piece where it is now (this session's move put on it) */
function movedOf(x, i) {
  const m = E.move[i];
  return m && x ? { ...x, x: (x.x || 0) + m[0], z: (x.z || 0) + m[1], turn: (x.turn || 0) + (m[2] || 0) } : x;
}
/* Flyt: small steps with the arrows, the way they point on the screen (1 or 10 cm) */
function nudgeHtml() {
  const st = E.nstep || 0.01, b = (v, lab, d) => `<button data-a="nudge" data-v="${v}" aria-label="${esc(t(lab))}">${ico(d, 20, 2.6)}</button>`;
  return `<div class="m3e-nudge" role="group" aria-label="${esc(t("Flyt"))}"><div class="m3e-pad">${b("u", "Op", UPI)}${b("l", "Til venstre", BACK)}${b("d", "Ned", DNI)}${b("r", "Til højre", FWD)}</div>${seg([["0.01", "1 cm", st === 0.01], ["0.1", "10 cm", st === 0.1]], t("Skridt"), "nstep")}</div>`;
}
/* the entity a piece follows (0.44): lamps, TVs, speakers and every appliance, the file's built-in ones too */
const FOLLOW = { light: "Lyset følger", tv: "TV'et følger", speaker: "Højttaleren følger" };
function follow(kind, cur, key) {
  const groups = entChoices(C, kind, E.room), apps = C.data?.appliances || [];
  const label = (e) => apps.find((a) => a.entity === e)?.name || C.name(e) || e;
  const opt = (e) => `<option value="${esc(e)}"${e === cur ? " selected" : ""}>${esc(label(e))}</option>`;
  const known = groups.some((g) => g.ids.includes(cur));
  const body = groups.map((g) => (g.g ? `<optgroup label="${esc(t(g.g))}">${g.ids.map(opt).join("")}</optgroup>` : g.ids.map(opt).join(""))).join("");
  return `<label class="m3e-ent"><span>${esc(t(FOLLOW[kind] || "Følger"))}</span><select data-a="follow" data-k="${esc(key)}"><option value="">${esc(t("Ingen"))}</option>${cur && !known ? opt(cur) : ""}${body}</select></label>`;
}
/* which lamp (or machine) of Home Assistant a library piece follows; an Ensis has one for its light down and one up */
function entRows(x, machine = false) {
  const hass = C.hass, ids = Object.keys(hass.states);
  const pick = machine ? ids.filter((e) => /^(sensor|binary_sensor|switch|select)\./.test(e) && /wash|vask|dry|tørre|tumble|operation|program/i.test(e)) : ids.filter((e) => e.startsWith("light."));
  pick.sort((a, b) => C.name(a).localeCompare(C.name(b)));
  const one = (k, lab, cur) => `<label class="m3e-ent"><span>${esc(lab)}</span><select data-a="ent" data-k="${k}"><option value="">${esc(t("Ingen"))}</option>${pick.map((e) => `<option value="${esc(e)}"${e === cur ? " selected" : ""}>${esc(C.name(e))}</option>`).join("")}</select></label>`;
  return `<div class="m3e-ents">${x.lk === "ensis" ? one("ent", t("Ned"), x.ent) + one("ent2", t("Op"), x.ent2) : one("ent", t(machine ? "Følger" : "Lyset følger"), x.ent)}</div>`;
}

/* ---- the library (left: search, categories, the pieces) */
function libPanel() {
  const all0 = cats();
  if (!all0[E.lib.cat]?.items.length && !all0[E.lib.cat]?.mine) E.lib = { ...E.lib, cat: Math.max(0, all0.findIndex((c) => c.items.length)), item: -1 };
  const L = E.lib, q = L.q.trim().toLowerCase(), all = all0, mine = !q && all[L.cat]?.mine;
  const list = q ? all.flatMap((c, ci) => c.items.map((it, ii) => ({ it, ci, ii }))).filter((x) => T(x.it.n).toLowerCase().includes(q) || x.it.n.toLowerCase().includes(q) || (x.it.from || "").toLowerCase().includes(q)) : (all[L.cat] || all[0]).items.map((it, ii) => ({ it, ci: L.cat, ii }));
  // the house's own and Home Assistant's only when there is anything in them
  const chips = all.map((c, i) => (c.items.length || c.mine ? `<button class="m3e-chip${!q && i === L.cat ? " on" : ""}" data-a="cat" data-v="${i}" aria-pressed="${!q && i === L.cat}">${esc(c.ha || c.house ? t(c.c) : T(c.c))}</button>` : "")).join("");
  const cats_ = chips + (mine ? qb("own", t("Hvilke filer kan jeg bruge?")) : "");
  const add = mine ? `<button class="m3e-card add" data-a="ownnew"><span class="m3e-th plus" aria-hidden="true">${ico(PLUS, 30, 2.4)}</span><b>${esc(t("Importér model"))}</b></button>` : "";
  const grid =
    add +
    list
      .map(({ it, ci, ii }) => {
        const on = ci === L.cat && ii === L.item;
        const sub = it.from ? t("Fra {room}", { room: it.from }) : it.ent ? t(it.at ? "Fra tegningen" : "Kobles til") : it.vars ? t("{n} størrelser", { n: it.vars.length }) : sizeTxt(it.s);
        return `<button class="m3e-card${on ? " on" : ""}" data-a="item" data-c="${ci}" data-v="${ii}" aria-pressed="${on}">${thumbIt(it, 96)}<b>${esc(it.raw ? it.n : T(it.n))}</b><span>${esc(sub)}</span></button>`;
      })
      .join("");
  return `<section class="m3e-pane lib" aria-label="${esc(t("Bibliotek"))}"><div class="m3e-ph"><h2>${esc(t("Bibliotek"))}</h2><button class="m3e-ix" data-a="plan" aria-label="${esc(t("Luk biblioteket"))}">${ico(X)}</button></div><label class="m3e-search">${ico(SEARCH, 18)}<input type="search" data-a="q" value="${esc(L.q)}" placeholder="${esc(t("Søg, fx TV eller plante"))}" aria-label="${esc(t("Søg i biblioteket"))}"></label><div class="m3e-chips">${cats_}</div>${mine ? tip("own", t("GLB, glTF, OBJ (med MTL), FBX og DXF med 3D-flader. En Revit-fil (.rvt) gemmes som FBX først.")) : ""}<div class="m3e-grid">${grid || `<p class="m3e-empty">${esc(t("Intet fundet"))}</p>`}</div><input class="m3e-file" type="file" data-a="ownfile" multiple accept=".glb,.gltf,.bin,.obj,.mtl,.fbx,.dxf" hidden></section>`;
}

/* ---- a model of one's own (0.42): read, shown, named, grouped, sized and turned before it goes in the library */
const ERRS = {
  kind: "Den filtype kan ikke læses. Brug GLB, glTF, OBJ, FBX eller DXF.",
  empty: "Der er ingen 3D-flader i filen.",
  flat: "Filen har kun 2D-streger. Gem den med 3D-flader (3DFACE, polyface eller MESH).",
  acis: "Filen har solide 3D-objekter, som ikke kan læses. Gem dem som flader (polyface eller MESH).",
  dxfbin: "Det er en binær DXF. Gem den som tekst-DXF (ASCII).",
  fbxtext: "Det er en tekst-FBX. Gem den som binær FBX.",
  fbxold: "FBX-filen er for gammel. Gem den som FBX 2011 eller nyere.",
  inflate: "Din browser kan ikke pakke FBX-filen ud. Prøv en nyere browser eller GLB.",
  gltfbin: "glTF-filens data mangler. Vælg .gltf og .bin sammen, eller brug GLB.",
  packed: "Filen er komprimeret (Draco/meshopt). Gem den uden komprimering.",
  big: "Modellen er for stor. Gem kun det ene møbel.",
  broken: "Filen kunne ikke læses.",
};
function ownPanel() {
  const O = E.own || {};
  const head = `<div class="m3e-ph"><h2>${esc(t("Ny model"))}</h2>${qb("ownturn", t("Står modellen forkert?"))}<button class="m3e-ix" data-a="ownback" aria-label="${esc(t("Tilbage til biblioteket"))}">${ico(X)}</button></div>`;
  if (O.busy) return `<section class="m3e-pane" aria-label="${esc(t("Ny model"))}">${head}<p class="m3e-wait" role="status">${esc(t("Læser filen …"))}</p></section>`;
  if (O.err || !O.m)
    return `<section class="m3e-pane" aria-label="${esc(t("Ny model"))}">${head}<p class="m3e-err" role="alert">${esc(t(ERRS[O.err] || ERRS.broken))}</p><button class="m3e-btn soft big" data-a="ownnew">${esc(t("Vælg en anden fil"))}</button><input class="m3e-file" type="file" data-a="ownfile" multiple accept=".glb,.gltf,.bin,.obj,.mtl,.fbx,.dxf" hidden></section>`;
  const dims = [[0, t("Bredde")], [1, t("Dybde")], [2, t("Højde")]]
    .map(([k, lab]) => `<div class="m3e-dim"><span>${esc(lab)}</span><div><button data-a="ownd" data-k="${k}" data-v="-5" aria-label="${esc(t("Mindre"))}">−</button><b>${Math.round(O.s[k] * 100)} cm</b><button data-a="ownd" data-k="${k}" data-v="5" aria-label="${esc(t("Større"))}">+</button></div></div>`)
    .join("");
  return `<section class="m3e-pane own" aria-label="${esc(t("Ny model"))}">${head}${tip("ownturn", t("Ligger den ned, så tryk Vend op, til den står. Drej vender forsiden frem."))}
<div class="m3e-ownpic">${O.pic ? `<img src="${O.pic}" alt="${esc(O.n || "")}">` : ""}<div class="m3e-owntools"><button class="m3e-tb sm" data-a="ownup">${esc(t("Vend op"))}</button><button class="m3e-tb sm" data-a="ownturn">${esc(t("Drej"))}</button></div></div>
<label class="m3e-fld"><b>${esc(t("Navn"))}</b><input class="m3e-in" data-a="ownname" value="${esc(O.n || "")}" maxlength="60"></label>
<div class="m3e-fld"><b>${esc(t("Gruppe"))}</b>${seg(OWNG.map(([v, l]) => [v, t(l), v === O.g]), t("Gruppe"), "owng")}</div>
<div class="m3e-fld"><b>${esc(t("Placering"))}</b>${seg(OWNPL.map((v) => [v, T(v), v === O.pl]), t("Placering"), "ownpl")}</div>
<div class="m3e-fld"><div class="m3e-pinh"><b>${esc(t("Størrelse"))}</b>${sw(O.lock, "ownlock", t("Samme forhold"))}<span class="m3e-dim2">${esc(t("Samme forhold"))}</span></div><div class="m3e-dims">${dims}</div></div></section>`;
}
async function ownRead(files) {
  if (!files || !files.length) return;
  E.mode = "own";
  E.own = { busy: true };
  draw();
  try {
    const M = await ownMod(), raw = await M.readModel(files);
    E.own = { raw, up: raw.up, turn: 0, n: raw.name || "", g: "mob", pl: "Gulv", lock: true };
    ownShape(M, true);
  } catch (err) {
    // a file refused for a known reason is said on the page; anything else is worth a line in the console
    if (!err?.code) console.warn("Hverdagsro: model file", err?.message);
    E.own = { err: err?.code || "broken" };
  }
  if (E.mode === "own") draw();
}
function ownShape(M, fresh) {
  const O = E.own;
  O.m = M.shape(O.raw, { up: O.up, turn: O.turn });
  if (fresh || !O.s) O.s = O.m.s.slice();
  else if (O.turn % 2 !== O.lastTurn % 2) O.s = [O.s[1], O.s[0], O.s[2]];
  O.lastTurn = O.turn;
  O.pic = M.thumbOf({ ...O.m, s: O.s }, 260, 200);
}
async function ownSave() {
  const O = E.own;
  if (!O?.m || O.saving) return;
  O.saving = true;
  draw();
  try {
    const buf = encodeOwn({ s: O.s, parts: O.m.parts }), id = await sha(buf);
    const res = await C.hass.fetchWithAuth(libUrl(id), { method: "PUT", body: buf, headers: { "Content-Type": "application/octet-stream" } });
    if (!res.ok) throw new Error("upload " + res.status);
    setOwn(id, buf.slice(0));
    PICT.delete(id);
    const m = JSON.parse(JSON.stringify(cfg3(C)));
    const name = String(O.n || "").trim().slice(0, 60) || t("Min model");
    m.mine = [...(m.mine || []).filter((x) => x.id !== id), { id, n: name, g: O.g, s: O.s.map((v) => +v.toFixed(3)), pl: O.pl }];
    await C.save("model3d", m);
    const all = cats(), ci = all.length - 1;
    E.lib = { cat: ci, item: all[ci].items.findIndex((x) => x.own === id), v: 0, pl: null, q: "" };
    E.own = null;
    E.mode = "lib";
    draw();
    C.toast(t("{name} er i biblioteket.", { name }));
  } catch (err) {
    console.error("Hverdagsro:", err);
    O.saving = false;
    draw();
    C.toast(t("Modellen kunne ikke gemmes. Prøv igen."));
  }
}
async function ownDelete(it) {
  const used = Object.values(cfg3(C).extra || {}).some((list) => list.some((x) => x.own === it.own)) || E.add.some((x) => x.own === it.own);
  if (used) return C.toast(t("{name} står i et rum. Fjern den fra rummet først.", { name: it.n }));
  if (!confirm(t("Slet {name} fra biblioteket?", { name: it.n }))) return;
  try {
    await C.hass.fetchWithAuth(libUrl(it.own), { method: "DELETE" });
    const m = JSON.parse(JSON.stringify(cfg3(C)));
    m.mine = (m.mine || []).filter((x) => x.id !== it.own);
    await C.save("model3d", m);
    E.lib.item = -1;
    draw();
  } catch (err) {
    C.toast(t("Modellen kunne ikke slettes. Prøv igen."));
  }
}

/* ---- a picture on the wall: its wall, height, size and frame */
const PIC_H = [1.25, 1.5, 1.75], PIC_S = [[0.5, 0.7], [0.7, 1.0], [1.0, 0.7]], FRAMES = [["Sort", "#141414"], ["Eg", "#b8895b"], ["Hvid", "#edebe6"], ["Ingen", ""]];
function picPanel() {
  const it = E.P.items[E.sel], x = pieceOf(it);
  if (!x) return `<div class="m3e-plan">${planSvg()}</div>`;
  const mid = (x.y || 0) + (x.h || 0.7) / 2;
  const hi = PIC_H.findIndex((h) => Math.abs(h - mid) < 0.06), si = PIC_S.findIndex(([w, h]) => Math.abs(w - x.w) < 0.02 && Math.abs(h - (x.h || 0)) < 0.02);
  const fi = FRAMES.findIndex(([, c]) => (c || "") === (x.col || (x.fk === "pic" ? "#141414" : "")));
  const sides = wallsOf(), si2 = sideAt(x);
  const name = T(catOf(x)?.n || "Plakat");
  return `<section class="m3e-pane" aria-label="${esc(name)}"><div class="m3e-ph">${thumb(catOf(x)?.th || 0, 72)}<div class="m3e-pt"><h2>${esc(name)}</h2><span>${esc(sizeTxt([x.w, 0, x.h || 0.7]))} · ${esc(t("på væggen"))}</span></div><button class="m3e-ib" data-a="remove" aria-label="${esc(t("Fjern"))}">${ico(TRASH, 18)}</button><button class="m3e-ib" data-a="plan" aria-label="${esc(t("Færdig"))}">${ico(X, 18)}</button></div>
<div class="m3e-fld"><b>${esc(t("Væg"))}</b><div class="m3e-step"><button data-a="wall" data-v="-1" aria-label="${esc(t("Forrige væg"))}">${ico(BACK, 18)}</button><b>${esc(sides[si2]?.name || "")}</b><button data-a="wall" data-v="1" aria-label="${esc(t("Næste væg"))}">${ico(FWD, 18)}</button></div></div>
<div class="m3e-fld"><b>${esc(t("Højde til midten"))}</b>${seg(PIC_H.map((h, i) => [i, `${String(h.toFixed(2)).replace(".", ",")} m`, i === hi]), t("Højde til midten"), "pich")}</div>
<div class="m3e-fld"><b>${esc(t("Størrelse"))}</b>${seg(PIC_S.map(([w, h], i) => [i, `${Math.round(w * 100)} × ${Math.round(h * 100)}`, i === si]), t("Størrelse"), "pics")}</div>
<div class="m3e-fld"><b>${esc(t("Ramme"))}</b><div class="m3e-frames" role="group" aria-label="${esc(t("Ramme"))}">${FRAMES.map(([n, c], i) => `<button data-a="frame" data-v="${i}" aria-pressed="${i === fi}" class="${i === fi ? "on" : ""}"><span style="background:${c || "transparent"}"></span>${esc(t(n))}</button>`).join("")}</div></div>
<span class="m3e-sp"></span><p class="m3e-foot">${esc(t("Træk {name} i 3D for at flytte den langs væggen.", { name: name.toLowerCase() }))}</p></section>`;
}

/* ---- cabinets along a wall: the modules in a row, wall cabinets over them */
const MT = ["Åben", "Låger", "Skuffer", "Hvidevare"], MW = [40, 50, 60, 80, 100], MH = ["Under", "Over", "Høj"];
const typeOf = (x) => (x.fk === "modo" ? "Åben" : x.fk === "modd" ? "Skuffer" : ["washer", "dryer", "dish", "fridge", "frfr", "freezer", "winec"].includes(x.fk) ? "Hvidevare" : "Låger");
const heightOf = (x) => (x.fk === "wallc" ? "Over" : (x.h || 0.88) > 1.5 ? "Høj" : "Under");
function modRow(x0) {
  // the modules on the same wall as x0, in order along it
  const s = wallsOf()[sideAt(x0)];
  if (!s) return { s: null, row: [] };
  const all = [...(cfg3(C).extra?.[E.room] || []).map((x) => ({ ...x, ...(E.edits[x.id] || {}) })), ...E.add].filter((x) => MODS.has(x.fk) && !delId(x.id) && sideAt(x) === s.i);
  const u = (x) => (x.x - s.p[0]) * s.d[0] + (x.z - s.p[1]) * s.d[1];
  all.sort((a, b) => u(a) - u(b));
  return { s, row: all, u };
}
const delId = (id) => [...E.del].some((i) => E.P.items[i]?.id === id);
function modPanel() {
  const it = E.P.items[E.sel], x = pieceOf(it);
  if (!x) return `<div class="m3e-plan">${planSvg()}</div>`;
  const { s, row } = modRow(x);
  const len = s ? s.len : 3, k = 300 / Math.max(len * 100, 300);
  const box = (m) => {
    const on = m.id === x.id, ty = typeOf(m), hh = heightOf(m), app = ty === "Hvidevare";
    return `<button class="m3e-mod${on ? " on" : ""}${app ? " app" : ty === "Åben" ? " open" : ""}" data-a="modsel" data-id="${esc(m.id)}" aria-pressed="${on}" aria-label="${esc(T(catOf(m)?.n || ty))}, ${Math.round(m.w * 100)} cm" style="width:${Math.max(18, Math.round(m.w * 100 * k) - 3)}px;height:${hh === "Høj" ? 80 : hh === "Over" ? 28 : 44}px">${esc(app ? "" : t(ty))}</button>`;
  };
  const low = row.filter((m) => heightOf(m) !== "Over"), top = row.filter((m) => heightOf(m) === "Over");
  const used = Math.round(low.reduce((a, m) => a + m.w * 100, 0));
  const ty = typeOf(x), wd = Math.round(x.w * 100), hh = heightOf(x);
  return `<section class="m3e-pane" aria-label="${esc(t("Skabe på væggen"))}"><div class="m3e-ph"><h2>${esc(s?.name || t("Væggen"))}</h2><span class="m3e-used">${esc(t("{a} af {b} cm", { a: used, b: Math.round(len * 100) }))}</span><button class="m3e-ix" data-a="plan" aria-label="${esc(t("Færdig"))}">${ico(X)}</button></div>
<div class="m3e-strip">${top.length ? `<div class="m3e-row top">${top.map(box).join("")}</div>` : ""}<div class="m3e-row">${low.map(box).join("")}<button class="m3e-modadd" data-a="modadd" aria-label="${esc(t("Tilføj modul"))}">${ico(PLUS, 16, 2.6)}</button></div></div>
<div class="m3e-fld"><b>${esc(t("Modul"))}</b>${seg(MT.map((m) => [m, t(m), m === ty]), t("Modul"), "mtype")}</div>
<div class="m3e-fld"><b>${esc(t("Bredde"))}</b>${seg(MW.map((w) => [w, String(w), w === wd]), t("Bredde"), "mwidth")}</div>
<div class="m3e-fld"><b>${esc(t("Højde"))}</b>${seg(MH.map((m) => [m, t(m), m === hh]), t("Højde"), "mheight")}</div>
<span class="m3e-sp"></span><div class="m3e-mrow"><button class="m3e-btn soft" data-a="mcol">${esc(t("Farve"))}</button><button class="m3e-btn soft" data-a="mtop">${esc(t("Bordplade"))}</button><button class="m3e-ib" data-a="remove" aria-label="${esc(t("Fjern modul"))}">${ico(TRASH, 18)}</button></div></section>`;
}

/* ---- the room: walls closed, tiles, rooms drawn with it, the floor */
const itName = (it) => {
  const x = pieceOf(it);
  return it.n || x?.name || (x ? T(catOf(x)?.n || "") : "") || nameOf(C, E.room, it) || t("Møbel");
};
/* Ting i rummet (0.44, what Møbler on the room page was): every thing by its group, on or off with its switch, a tap
   chooses it; things that stand in the same place first, so the family picks one */
function listPanel() {
  const all = items().filter((it) => it.lo && it.lo[0] < 1e8).map((it) => ({ it, g: groupOf(pieceOf(it) ? { ...it, lib: true, fk: pieceOf(it).fk } : it), show: showOf(it) }));
  const same = samePlace(all.map((e) => ({ ...e, cat: e.g }))).filter((g) => g.filter((e) => e.show !== 2).length > 1);
  const groups = [["all", "Alle"], ...(same.length ? [["same", "Samme sted"]] : []), ...GROUPS.filter(([g]) => g !== "wall" && all.some((e) => e.g === g))];
  if (!groups.some(([g]) => g === E.list)) E.list = "all";
  const chips = groups.map(([g, lab]) => `<button class="m3e-chip${E.list === g ? " on" : ""}${g === "same" ? " warn" : ""}" data-a="lcat" data-v="${g}" aria-pressed="${E.list === g}">${esc(t(lab))}</button>`).join("");
  const row = (e) => {
    const on = e.show !== 2, sel = E.sel === e.it.i, ent = kindOf(e.it) ? entOfIt(e.it) : "";
    const sub = [t(srcOf(pieceOf(e.it) ? { ...e.it, lib: true } : e.it)), ent ? C.name(ent) || ent : "", e.show === 1 ? t("Gennemsigtig") : ""].filter(Boolean).join(" · ");
    return `<div class="m3e-row${sel ? " sel" : ""}${on ? "" : " off"}"><button class="m3e-rn" data-a="lsel" data-v="${e.it.i}" aria-pressed="${sel}"><b>${esc(itName(e.it))}</b><span>${esc(sub)}</span></button>${sw(on, `lvis" data-v="${e.it.i}`, t("Vis {name}", { name: itName(e.it) }))}</div>`;
  };
  const body =
    E.list === "same"
      ? same.map((g) => `<p class="m3e-dim2">${esc(t("Står samme sted – slå dem fra, der ikke skal vises"))}</p>${g.map(row).join("")}`).join("")
      : all.filter((e) => E.list === "all" || e.g === E.list).map(row).join("");
  return `<section class="m3e-pane list" aria-label="${esc(t("Ting i rummet"))}"><div class="m3e-ph"><h2>${esc(t("Ting i rummet"))}</h2><button class="m3e-link" data-a="plan">${esc(t("Færdig"))}</button></div><div class="m3e-chips">${chips}</div><div class="m3e-rows">${body || `<p class="m3e-empty">${esc(t("Ingen ting i rummet."))}</p>`}</div></section>`;
}
function rumPanel() {
  const o = roomOpts(), sides = wallsOf(), kept = E.glb?.kept;
  const shut = new Set(o.shut || []), tiles = new Set((o.tiles || []).filter((x) => !Array.isArray(x)));
  const walls = sides
    .map((s) => `<div class="m3e-wall"><div><b>${esc(s.name)}</b><span>${esc(s.open && !shut.has(s.i) ? t("Åben i 3D-filen") : " ")}</span></div><em>${esc(t("Lukket"))}</em>${sw(!s.open || shut.has(s.i), `shut" data-v="${s.i}`, t("{name} lukket", { name: s.name }))}</div>`)
    .join("");
  const tch = sides.map((s) => `<button class="m3e-chip${tiles.has(s.i) ? " on" : ""}" data-a="tile" data-v="${s.i}" aria-pressed="${tiles.has(s.i)}">${esc(s.name)}</button>`).join("");
  const near = (E.near || []).map((r) => `<button class="m3e-chip${(o.with || []).includes(r.id) ? " on" : ""}" data-a="with" data-v="${esc(r.id)}" aria-pressed="${(o.with || []).includes(r.id)}">${esc(r.name)}</button>`).join("") || `<span class="m3e-dim2">${esc(t(E.near ? "Ingen rum ved siden af" : "Finder rummene ved siden af …"))}</span>`;
  const fl = o.floor || "";
  const note = kept === false ? `<p class="m3e-tip warn">${esc(t("Det kræver 3D-filen. Indlæs den igen under Indstillinger › Hjemmet › 3D-hus."))}</p>` : "";
  return `<section class="m3e-pane rum" aria-label="${esc(E.name)}"><div class="m3e-ph"><h2>${esc(E.name)}</h2><button class="m3e-link" data-a="plan">${esc(t("Færdig"))}</button></div>${note}
<div class="m3e-sh"><b>${esc(t("Vægge"))}</b>${qb("w", t("Hvad betyder Lukket?"))}</div>${tip("w", t("En væg, der er åben i 3D-filen, kan lukkes her. Døre og vinduer bliver, hvor de er."))}${walls}
<div class="m3e-sh"><b>${esc(t("Fliser på væggen"))}</b></div><div class="m3e-chips">${tch}</div>
<div class="m3e-sh"><b>${esc(t("Vis sammen med"))}</b>${qb("s", t("Hvad betyder Vis sammen med?"))}</div>${tip("s", t("Et rum, der ligger i dette rum eller åbner sig mod det, vises i samme billede."))}<div class="m3e-chips">${near}</div>
<div class="m3e-sh"><b>${esc(t("Gulv"))}</b></div>${seg([["boards", t("Planker"), fl === "boards"], ["tiles", t("Fliser"), fl === "tiles"], ["epoxy", t("Glat"), fl === "epoxy"]], t("Gulv"), "floor")}
<div class="m3e-sh"><b>${esc(t("Indret rummet"))}</b>${qb("p", t("Hvad gør Indret rummet?"))}</div>${tip("p", t("Lægger et sæt ting ind langs væggene, ud fra rummets mål og døre. Det kommer oven i det, der står i rummet, og kan flyttes og fjernes bagefter."))}<div class="m3e-chips">${PRESETS.map(([k, lab]) => `<button class="m3e-chip" data-a="preset" data-v="${k}">${esc(t(lab))}</button>`).join("")}</div>
<div class="m3e-sh"><b>${esc(t("Væg mod dig"))}</b>${qb("n", t("Hvad er Væg mod dig?"))}</div>${tip("n", t("Væggen mellem dig og rummet, når du ser det. Gennemsigtig eller skjult giver frit udsyn."))}${seg(VIS3.map((lab, k) => [`0:${k}`, t(lab), nearNow()[0] === k]), t("Væg mod dig"), "near")}
<div class="m3e-sh"><b>${esc(t("Vinduer og døre mod dig"))}</b></div>${seg(VIS3.map((lab, k) => [`1:${k}`, t(lab), nearNow()[1] === k]), t("Vinduer og døre mod dig"), "near")}</section>`;
}

const VIS3 = ["Vis", "Gennemsigtig", "Skjul"];
/* ---- Indret rummet (0.45): a set of things laid along the walls from the room's own size and doors */
const PRESETS = [["pantry", "Viktualierum"]];
function doorSides() {
  const sides = wallsOf(), out = new Set();
  const nearest = (x, z) => {
    let best = null;
    for (const sd of sides) {
      const rx = x - sd.p[0], rz = z - sd.p[1], u = rx * sd.d[0] + rz * sd.d[1], off = Math.abs(rx * sd.inn[0] + rz * sd.inn[1]) + Math.max(0, -u, u - sd.len);
      if (!best || off < best.off) best = { sd, off };
    }
    return best?.off < 0.6 ? best.sd : null;
  };
  // openings that reach the floor (the file's), else the doors of Husbyggeren's drawing
  for (const o of E.R.ops || []) if (o.y0 - (E.R.floor || 0) < 0.3) out.add(nearest((o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2)?.i);
  const H = C.data?.house || {}, room = (H.rooms || []).find((r) => r.id === E.room);
  if (!out.size && E.R.map && room?.pts)
    for (const i of H.items || [])
      if ((i.type === "door" || i.type === "port") && Math.min(...room.pts.map((p) => Math.hypot(p[0] - i.x, p[1] - i.y))) < 400) {
        const [x, z] = applyMap(E.R.map, i.x, i.y);
        out.add(nearest(x, z)?.i);
      }
  out.delete(undefined);
  return out;
}
function preset(kind) {
  if (kind !== "pantry") return;
  const sides = wallsOf(), H = E.R.H || 2.4, doors = doorSides(), id = () => `x${Date.now().toString(36)}${E.n++}`;
  // what an earlier tap put in goes first: this session's, and a saved set (its pieces carry set; one saved before
  // they did is known by the worktop's id, the set's pieces having been put in together)
  E.add = E.add.filter((x) => !x.pre);
  const saved = cfg3(C).extra?.[E.room] || [], top0 = saved.find((x) => x.fk === "wtop"), stem = top0 ? top0.id.replace(/\d+$/, "") : null;
  for (const x of saved) if (x.set === kind || (stem && !x.set && x.id.replace(/\d+$/, "") === stem)) E.del.add(E.P.items.findIndex((it) => it.id === x.id));
  E.del.delete(-1);
  const free = sides.filter((sd) => !doors.has(sd.i) && sd.len >= 0.5), walls = free.length ? free : sides;
  const main = walls.reduce((a, b) => (b.len > a.len ? b : a));
  const touch = (a, b) => Math.hypot(a.p[0] - b.q[0], a.p[1] - b.q[1]) < 0.05 || Math.hypot(a.q[0] - b.p[0], a.q[1] - b.p[1]) < 0.05;
  const tw = +Math.min(main.len - 0.04, 2.0).toFixed(2), u0 = (main.len - tw) / 2, end = u0 + tw;
  // the worktop turns the corner onto a wall beside it (an L), when there is one without a door
  const side = walls.find((sd) => sd !== main && touch(sd, main) && sd.len >= 0.9);
  const appl = (C.data?.appliances || []).find((a) => a.kind === "airfryer" && (a.room === E.room || !a.room));
  const light = (C.data?.house?.rooms || []).find((r) => r.id === E.room)?.light || "";
  const out = [
    { fk: "wtop", w: tw, d: 0.6, h: 0.9, ...onWall(main, tw, 0.6) },
    { fk: "fridge", w: 0.55, d: 0.57, h: 0.84, col: "#F2F2F0", ...onWall(main, 0.55, 0.57, u0 + 0.3) },
    { fk: "micro", w: 0.45, d: 0.35, h: 0.26, y: 0.9, ...onWall(main, 0.45, 0.35, u0 + 0.27) },
    { fk: "airfryer", w: 0.3, d: 0.38, h: 0.33, y: 0.9, ...(appl ? { ent: appl.entity } : {}), ...onWall(main, 0.3, 0.38, Math.min(end - 0.17, u0 + 0.72)) },
    { fk: "pshelf", fill: "pantry", seed: 3, w: tw, d: 0.3, h: +Math.max(0.5, Math.min(1.1, H - 1.6)).toFixed(2), y: 1.3, ...onWall(main, tw, 0.3) },
  ];
  if (side) {
    // from the corner (where the main worktop's depth ends) to near the far end
    const atEnd = Math.hypot(side.q[0] - main.p[0], side.q[1] - main.p[1]) < 0.05 || Math.hypot(side.q[0] - main.q[0], side.q[1] - main.q[1]) < 0.05;
    const w2 = +Math.min(side.len - 0.62, 1.6).toFixed(2), u = atEnd ? side.len - 0.6 - w2 / 2 : 0.6 + w2 / 2;
    if (w2 >= 0.3) out.push({ fk: "wtop", w: w2, d: 0.6, h: 0.9, ...onWall(side, w2, 0.6, u) });
  }
  let seed = 4;
  for (const sd of walls) {
    if (sd === main) continue;
    // beside the worktop: above it; elsewhere from low down (bottles and crates at the bottom too)
    const hi = touch(sd, main), y = hi ? 1.3 : 0.35, w = +(sd.len - 0.04).toFixed(2), h = +Math.max(0.5, Math.min(hi ? 1.1 : 1.8, H - 0.3 - y)).toFixed(2);
    if (w >= 0.4) out.push({ fk: "pshelf", fill: "pantry", seed: seed++, w, d: 0.3, h, y, ...onWall(sd, w, 0.3) });
  }
  const pts = E.R.pts, lamp = libItem("lk", "ceiling");
  out.push({ lk: "ceiling", w: 0.32, d: 0.32, h: 0.1, x: +(pts.reduce((a, p) => a + p[0], 0) / pts.length).toFixed(3), z: +(pts.reduce((a, p) => a + p[1], 0) / pts.length).toFixed(3), y: +footOf(lamp, "Loft", H).toFixed(3), ...(light ? { ent: light } : {}) });
  for (const x of out) E.add.push({ id: id(), name: T(libItem(x.fk ? "fk" : "lk", x.fk || x.lk)?.n || ""), turn: 0, ...x, set: kind, pre: 1 });
  rebuild();
  E.sel = E.selId = null;
  E.mode = "plan";
  E.put = t("Viktualierum");
  clearTimeout(E.putT);
  E.putT = setTimeout(() => ((E.put = null), draw()), 4000);
  draw();
}
const UNSEL = () => `<button class="m3e-ix unsel" data-a="unsel" aria-label="${esc(t("Fravælg"))}">${ico(X)}</button>`;
const nearNow = () => E.nearv || nearOf(C, E.room);
/* the room's walls (its sides on the floor): where they are, which way they look, a name, and whether the file leaves
   most of it open */
function wallsOf() {
  if (E._walls && E._walls.R === E.R) return E._walls.list;
  const pts = E.R.pts, n = pts.length;
  let a2 = 0;
  for (let i = 0; i < n; i++) a2 += pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1];
  const ccw = a2 > 0 ? 1 : -1, count = {};
  const list = pts.map((p, i) => {
    const q = pts[(i + 1) % n], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, d = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    const inn = [-d[1] * ccw, d[0] * ccw];
    const nm = Math.abs(inn[0]) > Math.abs(inn[1]) ? (inn[0] > 0 ? "Vest" : "Øst") : inn[1] > 0 ? "Nord" : "Syd";
    count[nm] = (count[nm] || 0) + 1;
    return { i, p, q, d, len, inn, nm };
  });
  // how much of each side has wall in the stored room (its wall groups' area against the side's)
  const area = list.map(() => 0);
  for (const g of E.R.gr) {
    if (g[4] !== 0 || !(g[2] || g[3])) continue;
    const s = list.findIndex((s) => Math.abs(s.inn[0] - g[2]) < 0.05 && Math.abs(s.inn[1] - g[3]) < 0.05);
    if (s < 0) continue;
    for (let k = g[0]; k < g[0] + g[1]; k += 3) {
      const P = [0, 1, 2].map((j) => posOf(E.R, E.R.ix[k + j]));
      const u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], v = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
      area[s] += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    }
  }
  const seen = {};
  for (const s of list) {
    seen[s.nm] = (seen[s.nm] || 0) + 1;
    s.name = t(s.nm) + (count[s.nm] > 1 ? " " + seen[s.nm] : "");
    // several sides can look the same way: their wall area is shared out by length
    const same = list.filter((o) => o.nm === s.nm && Math.abs(o.inn[0] - s.inn[0]) < 0.05), tot = same.reduce((a, o) => a + o.len, 0);
    s.open = s.len > 0.8 && area[s.i] / Math.max(0.01, (s.len / tot) * tot * (E.R.H || 2.4)) < 0.35;
  }
  E._walls = { R: E.R, list };
  return list;
}
const posOf = (R, v) => [0, 1, 2].map((a) => R.lo[a] + (R.pos[v * 4 + a] / 65535) * R.sc);
/* the side a piece stands with its back to (or the nearest) */
function sideAt(x) {
  const sides = wallsOf(), ca = Math.cos(x.turn || 0), sa = Math.sin(x.turn || 0), bx = x.x + sa * ((x.d || 0.3) / 2), bz = x.z - ca * ((x.d || 0.3) / 2);
  let best = 0, bd = 1e9;
  for (const s of sides) {
    const rx = bx - s.p[0], rz = bz - s.p[1], along = rx * s.d[0] + rz * s.d[1], off = Math.abs(rx * s.inn[0] + rz * s.inn[1]);
    const d = off + Math.max(0, -along, along - s.len) + (Math.abs(-sa * s.inn[0] + ca * s.inn[1]) > 0.9 ? 0 : 0.5);
    if (d < bd) [bd, best] = [d, s.i];
  }
  return best;
}
/* a place against side s: its middle (or u along it), turned with its back to the wall */
function onWall(s, w, d, u = null) {
  const at = u == null ? s.len / 2 : Math.max(w / 2, Math.min(s.len - w / 2, u));
  return { x: +(s.p[0] + s.d[0] * at + s.inn[0] * (d / 2)).toFixed(3), z: +(s.p[1] + s.d[1] * at + s.inn[1] * (d / 2)).toFixed(3), turn: +Math.atan2(-s.inn[0], s.inn[1]).toFixed(4) };
}

/* ---- snapping (0.49): a thing let go near a wall settles against it, and against its neighbours; a piece for the
   wall finds the nearest wall and hangs on it facing the room (a TV with its screen out). Alt (or Snap off): free. */
const SNAP = 0.12;
const isWally = (x) => !!x && (WALLY.has(x.fk) || x.lk === "mirrorl" || x.lk === "wall");
// pieces that stand with their back to a wall: turned round when they are let go facing it
const BACKWALL = new Set([...MODS, "wtop", "pshelf", "shelf", "wallunit", "wardp", "wardl", "sofa", "sofabed", "bench", "dresser", "sideboard", "tvbench", "bedh", "bed2", "jbed", "cot", "toyshelf", "montana", "locker", "vitrine", "trolley", "bar"]);
const normA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function boxOf(i, m) {
  const it = E.P.items[i];
  m = m || E.move[i] || [0, 0, 0];
  const swp = Math.abs(Math.sin(m[2] || 0)) > 0.7, hx = (it.hi[0] - it.lo[0]) / 2, hz = (it.hi[2] - it.lo[2]) / 2;
  return { c: [(it.lo[0] + it.hi[0]) / 2 + m[0], (it.lo[2] + it.hi[2]) / 2 + m[1]], h: swp ? [hz, hx] : [hx, hz], y: [it.lo[1], it.hi[1]] };
}
// what a thing can settle against: furniture that stands (not rugs, lamps, hidden or huge things)
const solids = (i) => items().filter((it) => it.i !== i && it.lo && it.hi && it.lo[0] < 1e8 && it.lamp == null && showOf(it) !== 2 && it.hi[1] - it.lo[1] > 0.06 && it.hi[0] - it.lo[0] < 6 && it.hi[2] - it.lo[2] < 6);
const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
function wallGap(s, b) {
  const e = b.h[0] * Math.abs(s.inn[0]) + b.h[1] * Math.abs(s.inn[1]), ea = b.h[0] * Math.abs(s.d[0]) + b.h[1] * Math.abs(s.d[1]);
  const u = (b.c[0] - s.p[0]) * s.d[0] + (b.c[1] - s.p[1]) * s.d[1];
  if (u < -ea || u > s.len + ea) return null;
  return (b.c[0] - s.p[0]) * s.inn[0] + (b.c[1] - s.p[1]) * s.inn[1] - e;
}
/* a thing on the floor (or on furniture): m is where the finger put it → where it settles, and what it settled to */
function snapFloor(i, m) {
  const it = E.P.items[i], x = pieceOf(it), say = [];
  let dt = m[2] || 0, b = boxOf(i, [m[0], m[1], dt]);
  const fixed = [false, false];
  const sides = wallsOf().filter((s) => !s.open);
  let best = null;
  for (const s of sides) {
    const g = wallGap(s, b);
    if (g != null && Math.abs(g) < SNAP && (!best || Math.abs(g) < Math.abs(best.g))) best = { s, g };
  }
  if (best) {
    if (x && BACKWALL.has(x.fk)) {
      // its front to the room: a piece let go facing the wall turns round
      const cur = (x.turn || 0) + dt, f = [-Math.sin(cur), Math.cos(cur)];
      if (f[0] * best.s.inn[0] + f[1] * best.s.inn[1] < -0.7) {
        dt = normA(dt + Math.PI);
        b = boxOf(i, [m[0], m[1], dt]);
        best.g = wallGap(best.s, b) ?? best.g;
      }
    }
    b.c[0] -= best.g * best.s.inn[0];
    b.c[1] -= best.g * best.s.inn[1];
    if (Math.abs(best.s.inn[0]) > 0.95) fixed[0] = true;
    if (Math.abs(best.s.inn[1]) > 0.95) fixed[1] = true;
    say.push(t("Mod væggen"));
    // and into the corner
    for (const s of sides) {
      if (s === best.s || Math.abs(s.d[0] * best.s.d[0] + s.d[1] * best.s.d[1]) > 0.3) continue;
      const g = wallGap(s, b);
      if (g == null || Math.abs(g) >= SNAP) continue;
      b.c[0] -= g * s.inn[0];
      b.c[1] -= g * s.inn[1];
      if (Math.abs(s.inn[0]) > 0.95) fixed[0] = true;
      if (Math.abs(s.inn[1]) > 0.95) fixed[1] = true;
      say[say.length - 1] = t("I hjørnet");
      break;
    }
  }
  // neighbours, along each way of the room: flush against them, or in line with their middle
  for (const ax of [0, 1]) {
    if (fixed[ax]) continue;
    const o = 1 - ax;
    let pick = null;
    for (const n of solids(i)) {
      const nb = boxOf(n.i);
      if (overlap(b.y[0], b.y[1], nb.y[0], nb.y[1]) < 0.02 && Math.abs(b.c[o] - nb.c[o]) > b.h[o] + nb.h[o] + 0.6) continue;
      const side = overlap(b.c[o] - b.h[o], b.c[o] + b.h[o], nb.c[o] - nb.h[o], nb.c[o] + nb.h[o]);
      const cands = [];
      if (side > 0.05 && overlap(b.y[0], b.y[1], nb.y[0], nb.y[1]) > 0.02) {
        cands.push([nb.c[ax] - nb.h[ax] - (b.c[ax] + b.h[ax]), t("Op ad {name}", { name: itName(n) }), SNAP]);
        cands.push([nb.c[ax] + nb.h[ax] - (b.c[ax] - b.h[ax]), t("Op ad {name}", { name: itName(n) }), SNAP]);
      }
      if (side > -0.6) cands.push([nb.c[ax] - b.c[ax], t("Midt for {name}", { name: itName(n) }), 0.07]);
      for (const [d, w, tol] of cands) if (Math.abs(d) < tol && (!pick || Math.abs(d) < Math.abs(pick.d))) pick = { d, w };
    }
    if (pick) {
      b.c[ax] += pick.d;
      say.push(pick.w);
    }
  }
  // nothing to settle to: how far it is to the nearest wall
  if (!say.length) {
    let g = null;
    for (const s of sides) {
      const v = wallGap(s, b);
      if (v != null && v > 0 && (g == null || v < g)) g = v;
    }
    if (g != null && g < 3) say.push(t("{n} cm til væggen", { n: Math.round(g * 100) }));
  }
  const c0 = boxOf(i, [0, 0, dt]).c;
  return { m: [+(b.c[0] - c0[0]).toFixed(3), +(b.c[1] - c0[1]).toFixed(3), +dt.toFixed(4)], say: say.join(" · ") };
}
/* a piece for the wall: on the nearest wall, its back to it and its front (a TV's screen) to the room; in the middle
   of what stands under it, or of the wall, when it is near */
function snapWall(i, m) {
  const it = E.P.items[i], x = pieceOf(it);
  const c0 = [(it.lo[0] + it.hi[0]) / 2, (it.lo[2] + it.hi[2]) / 2], p = [c0[0] + m[0], c0[1] + m[1]];
  let best = null;
  for (const s of wallsOf()) {
    if (s.open) continue;
    const u = Math.max(0, Math.min(s.len, (p[0] - s.p[0]) * s.d[0] + (p[1] - s.p[1]) * s.d[1]));
    const dist = Math.hypot(p[0] - s.p[0] - s.d[0] * u, p[1] - s.p[1] - s.d[1] * u);
    if (!best || dist < best.dist) best = { s, dist };
  }
  if (!best) return { m, say: "" };
  const s = best.s, w = x.w || 0.6, dd = x.d || 0.05;
  let u = (p[0] - s.p[0]) * s.d[0] + (p[1] - s.p[1]) * s.d[1];
  u = s.len <= w ? s.len / 2 : Math.max(w / 2, Math.min(s.len - w / 2, u));
  let say = t("På væggen · skærmen ud mod rummet");
  if (!x.fk || !/^tv/.test(x.fk)) say = t("På væggen");
  let pick = null;
  for (const n of solids(i)) {
    const nb = boxOf(n.i), off = (nb.c[0] - s.p[0]) * s.inn[0] + (nb.c[1] - s.p[1]) * s.inn[1];
    if (off > 1.0 || isWally(pieceOf(n))) continue;
    const un = (nb.c[0] - s.p[0]) * s.d[0] + (nb.c[1] - s.p[1]) * s.d[1];
    if (Math.abs(u - un) < 0.12 && (!pick || Math.abs(u - un) < Math.abs(u - pick.u))) pick = { u: un, n };
  }
  if (pick) {
    u = pick.u;
    say += " · " + t("Midt over {name}", { name: itName(pick.n) });
  } else if (Math.abs(u - s.len / 2) < 0.1) {
    u = s.len / 2;
    say += " · " + t("Midt på væggen");
  }
  if (!pick && !say.includes(t("Midt på væggen"))) say += " · " + t("{a} cm · {b} cm", { a: Math.round((u - w / 2) * 100), b: Math.round((s.len - u - w / 2) * 100) });
  const turn = Math.atan2(-s.inn[0], s.inn[1]), dt = normA(turn - (x.turn || 0));
  const tx = s.p[0] + s.d[0] * u + s.inn[0] * (dd / 2), tz = s.p[1] + s.d[1] * u + s.inn[1] * (dd / 2);
  return { m: [+(tx - x.x).toFixed(3), +(tz - x.z).toFixed(3), +dt.toFixed(4)], say };
}
const snapOn = (ev) => E.snap !== false && !ev?.altKey;
function snapped(i, m, ev) {
  if (!snapOn(ev)) return { m, say: "" };
  const x = pieceOf(E.P.items[i]);
  return isWally(x) ? snapWall(i, m) : snapFloor(i, m);
}
function snapSay(txt) {
  const el = E.el?.querySelector(".m3e-snapt");
  if (!el) return;
  txt = txt || measure();
  el.textContent = txt || "";
  el.hidden = !txt;
}
/* Mål (0.50): how far the chosen thing is from the walls on each side of it */
function measure() {
  if (!E.meas || E.sel == null || E.drag3) return "";
  const it = E.P.items[E.sel];
  if (!it?.lo || it.lo[0] > 1e8) return "";
  const b = boxOf(E.sel), out = [];
  const by = {};
  for (const s of wallsOf()) {
    if (s.open) continue;
    const g = wallGap(s, b);
    if (g == null || g < -0.02) continue;
    const k = s.nm;
    if (by[k] == null || g < by[k].g) by[k] = { g, s };
  }
  for (const v of Object.values(by).sort((p, q) => p.g - q.g).slice(0, 3)) out.push(`${t(v.s.nm)} ${Math.max(0, Math.round(v.g * 100))} cm`);
  return out.join(" · ");
}
/* Fyld ud: a piece against a wall grows along it to the next wall or neighbour (a worktop to the fridge) */
function fillGap(i) {
  const it = E.P.items[i], x = pieceOf(it);
  if (!x || !it?.lo) return null;
  const s = wallsOf()[sideAt(movedOf(x, i))], b = boxOf(i);
  const u0 = (b.c[0] - s.p[0]) * s.d[0] + (b.c[1] - s.p[1]) * s.d[1];
  let lo = 0, hi = s.len;
  const depth = (x.d || 0.6) + 0.1;
  for (const n of solids(i)) {
    const nb = boxOf(n.i);
    if (overlap(b.y[0], b.y[1], nb.y[0], nb.y[1]) < 0.01) continue;
    const off = (nb.c[0] - s.p[0]) * s.inn[0] + (nb.c[1] - s.p[1]) * s.inn[1], e = nb.h[0] * Math.abs(s.inn[0]) + nb.h[1] * Math.abs(s.inn[1]);
    if (off - e > depth) continue;
    const un = (nb.c[0] - s.p[0]) * s.d[0] + (nb.c[1] - s.p[1]) * s.d[1], ea = nb.h[0] * Math.abs(s.d[0]) + nb.h[1] * Math.abs(s.d[1]);
    if (un + ea <= u0) lo = Math.max(lo, un + ea);
    else if (un - ea >= u0) hi = Math.min(hi, un - ea);
  }
  const w = Math.min(4, hi - lo - 0.004);
  if (w < 0.1) return null;
  const at = onWall(s, w, x.d || 0.6, (lo + hi) / 2);
  return { w: +w.toFixed(3), ...at };
}
/* the way on the floor that moves a thing one way on the screen (Flyt's arrows) */
function screenStep(i, sx, sy) {
  const it = E.P.items[i];
  if (!E.view || !it?.lo) return null;
  const m = E.move[i] || [0, 0, 0], c = [(it.lo[0] + it.hi[0]) / 2 + m[0], (it.lo[1] + it.hi[1]) / 2, (it.lo[2] + it.hi[2]) / 2 + m[1]];
  const p0 = E.view.px(c), ax = E.view.px([c[0] + 1, c[1], c[2]]), az = E.view.px([c[0], c[1], c[2] + 1]);
  if (!p0 || !ax || !az) return null;
  const a = [ax[0] - p0[0], ax[1] - p0[1]], b = [az[0] - p0[0], az[1] - p0[1]], det = a[0] * b[1] - a[1] * b[0];
  if (Math.abs(det) < 1e-6) return null;
  const mx = (sx * b[1] - sy * b[0]) / det, mz = (a[0] * sy - a[1] * sx) / det;
  // to the nearest way of the room, so a nudge keeps a thing square
  return Math.abs(mx) >= Math.abs(mz) ? [Math.sign(mx), 0] : [0, Math.sign(mz)];
}

/* the room from above: its floor, its walls and the things in it (metres of the file × 100) */
function planSvg() {
  const R = E.P, pts = R.pts, out = R.out || pts;
  const xs = out.map((p) => p[0]), zs = out.map((p) => p[1]);
  const x0 = Math.min(...xs) - 0.15, z0 = Math.min(...zs) - 0.15, W = Math.max(...xs) - x0 + 0.15, D = Math.max(...zs) - z0 + 0.15;
  E.box = [x0, z0, W, D];
  const P = (p) => `${((p[0] - x0) * 100).toFixed(0)},${((p[1] - z0) * 100).toFixed(0)}`;
  const its = items()
    .filter((it) => it.lo && it.hi && it.lamp == null)
    .map((it) => {
      const m = E.move[it.i] || [0, 0, 0];
      const cx = (it.lo[0] + it.hi[0]) / 2 + m[0], cz = (it.lo[2] + it.hi[2]) / 2 + m[1];
      const w = (it.hi[0] - it.lo[0]) * 100, d = (it.hi[2] - it.lo[2]) * 100;
      const sh = showOf(it), b = Math.hypot(w, d) / 2;
      return `<g class="m3e-it${it.i === E.sel ? " sel" : ""}${sh === 2 ? " hid" : ""}" data-i="${it.i}" transform="translate(${((cx - x0) * 100).toFixed(0)} ${((cz - z0) * 100).toFixed(0)}) rotate(${(((m[2] || 0) * 180) / Math.PI).toFixed(0)})"><circle class="m3e-hit" data-b="${b.toFixed(0)}" r="${Math.max(b, E.hitR || 30).toFixed(0)}"/><rect x="${(-w / 2).toFixed(0)}" y="${(-d / 2).toFixed(0)}" width="${w.toFixed(0)}" height="${d.toFixed(0)}" rx="6"/>${w > 70 && d > 30 ? `<text y="5">${esc(it.n || "")}</text>` : ""}</g>`;
    })
    .join("");
  const lamps = items()
    .filter((it) => it.lamp != null && it.lo)
    .map((it) => {
      const m = E.move[it.i] || [0, 0, 0];
      const cx = (it.lo[0] + it.hi[0]) / 2 + m[0], cz = (it.lo[2] + it.hi[2]) / 2 + m[1];
      return `<g class="m3e-it lamp${it.i === E.sel ? " sel" : ""}" data-i="${it.i}" transform="translate(${((cx - x0) * 100).toFixed(0)} ${((cz - z0) * 100).toFixed(0)})"><circle class="m3e-hit" data-b="16" r="${Math.max(16, E.hitR || 30).toFixed(0)}"/><circle r="16"/></g>`;
    })
    .join("");
  return `<svg class="m3e-svg" viewBox="0 0 ${(W * 100).toFixed(0)} ${(D * 100).toFixed(0)}" preserveAspectRatio="xMidYMid meet" aria-label="${esc(t("Rummet set oppefra. Træk i et møbel for at flytte det."))}"><defs><pattern id="m3e-wood" width="16" height="200" patternUnits="userSpaceOnUse"><rect width="16" height="200" fill="#6B4A31"/><rect width="1.2" height="200" fill="#5A3C27"/></pattern></defs><polygon class="m3e-wall" points="${out.map(P).join(" ")}"/><polygon class="m3e-floor" points="${pts.map(P).join(" ")}" fill="url(#m3e-wood)"/>${its}${lamps}</svg>`;
}

/* the 3D view: the stored room, with what is added (lit by the panel) and what is moved (moved on the screen) */
async function view() {
  const cv = E.el?.querySelector(".m3e-cv");
  if (!cv) return;
  if (!E.view || E.view.cv !== cv || E.view.R !== E.P) {
    E.view?.dispose();
    E.view = view3d(cv, E.P, { pad: 1.05, dpr: 2, gain: 1.55 });
    if (E.view) E.view.cv = cv;
  }
  if (!E.view) return;
  const S = E.view.S;
  if (E.yaw == null) E.yaw = E.yaw0 = fixedYaw(C, E.room) * QT;
  S.yaw = E.yaw;
  dragTurn(cv, () => (E.drag3 ? null : E.view), {
    onEnd: (y) => {
      E.yaw = y;
      gemOn();
    },
  });
  S.lamps = lampStates(C, E.P).map((s) => ({ on: 1, b: Math.max(0.7, s.b), c: s.c, col: s.col }));
  S.amb = [0.24, 0.24, 0.28];
  S.item = E.P.items.map((it, i) => (E.del.has(i) ? 0 : showOf(it) === 2 ? 0.12 : showOf(it) === 1 ? 0.32 : 1));
  const o = roomOpts();
  const nv = E.nearv || [o.near ?? 2, o.nearOp ?? o.near ?? 2];
  S.near = 2 - nv[0];
  S.nearOp = 2 - nv[1];
  S.off = {};
  for (const [i, m] of Object.entries(E.move)) S.off[i] = m;
  E.view.draw();
}

/* what is added or changed is put into the room's preview (its light from before is kept; the new things are lit by
   the panel): pieces changed in this session are taken out and put in again as they are now */
function rebuild() {
  const changed = Object.keys(E.edits);
  const remove = E.R.items.map((it, i) => (changed.includes(it.id) ? i : -1)).filter((i) => i >= 0);
  const again = changed.map((id) => pieceOf({ id })).filter(Boolean);
  const mesh = editMesh(roomMesh(E.R), { remove, add: [...again, ...E.add] }, libraryMesh, libraryLamps);
  E.P = unpack(pack(mesh, null, E.R));
  // the same piece is chosen again (its index can have changed)
  if (E.selId) E.sel = E.P.items.findIndex((it) => it.id === E.selId && !it.gone);
}
function select(i) {
  E.sel = i;
  E.selId = i != null ? E.P.items[i]?.id : null;
  const x = i != null ? pieceOf(E.P.items[i]) : null;
  if (E.mode !== "rum" && E.mode !== "lib" && E.mode !== "list") E.mode = x && PICS.has(x.fk) ? "pic" : x && MODS.has(x.fk) ? "mod" : "plan";
}
/* change a library piece (in this session's additions, or as an edit of a saved one) */
function change(x, patch) {
  const k = E.P.items.findIndex((it) => it.id === x.id && !it.gone), m = k >= 0 ? E.move[k] : null;
  if (m) {
    patch = { x: +((x.x || 0) + m[0]).toFixed(3), z: +((x.z || 0) + m[1]).toFixed(3), turn: +((x.turn || 0) + (m[2] || 0)).toFixed(4), ...patch };
    delete E.move[k];
    if (E.view?.S.off) delete E.view.S.off[k];
  }
  const a = E.add.find((y) => y.id === x.id);
  if (a) Object.assign(a, patch);
  else E.edits[x.id] = { ...(E.edits[x.id] || {}), ...patch };
  rebuild();
}

/* ---- the library: put the chosen piece in the room */
function put() {
  const L = E.lib, it = cats()[L.cat]?.items[L.item];
  if (!it) return;
  const v = it.vars ? it.vars[Math.min(L.v, it.vars.length - 1)] : null, s = v ? v.s : it.s, pl = L.pl || it.pl;
  const id = `x${Date.now().toString(36)}${E.n++}`;
  const R = E.R, H = R.H || 2.4;
  const x = it.copy
    ? { ...it.copy, id, ent: undefined, ent2: undefined }
    : { id, name: it.raw ? it.n : T(it.n), [it.k]: it.v, w: s[0], d: s[1], h: s[2], turn: 0, ...(it.x || {}), ...(v?.x || {}), ...(it.own ? { own: it.own } : {}), ...(it.ent ? { ent: it.ent } : {}) };
  if (it.copy) {
    // a copy from another room: in the middle of this one, as it stood there
    const pts = R.pts;
    Object.assign(x, { x: +(pts.reduce((a, p) => a + p[0], 0) / pts.length).toFixed(3), z: +(pts.reduce((a, p) => a + p[1], 0) / pts.length).toFixed(3) });
    if (WALLY.has(x.fk) || x.lk === "mirrorl" || x.lk === "wall") {
      const sd = wallsOf().reduce((a, b) => (b.len > a.len ? b : a));
      Object.assign(x, onWall(sd, x.w, x.d));
    }
  } else if (it.at && pl === "Væg") {
    // where Husbyggeren's drawing has it: on the nearest wall, at that place along it
    const [ax, az] = it.at;
    let best = null;
    for (const sd of wallsOf()) {
      const rx = ax - sd.p[0], rz = az - sd.p[1], u = rx * sd.d[0] + rz * sd.d[1], off = Math.abs(rx * sd.inn[0] + rz * sd.inn[1]) + Math.max(0, -u, u - sd.len);
      if (!best || off < best.off) best = { sd, u, off };
    }
    Object.assign(x, onWall(best.sd, x.w, x.d, best.u), { y: footOf(it, pl, H) });
  } else if (it.at) {
    Object.assign(x, { x: +it.at[0].toFixed(3), z: +it.at[1].toFixed(3) });
    const y = footOf(it, pl, H);
    if (y) x.y = +y.toFixed(3);
  } else if (pl === "Væg" || (pl === "Gulv" && BACKWALL.has(x.fk))) {
    // on (or, a cabinet, a worktop or a sofa: against) the wall the viewer sees best (it looks most towards the viewer), the longest of those
    const ya = Math.PI * 0.75 + (E.yaw || 0), vx = Math.sin(ya), vz = Math.cos(ya);
    const sides = wallsOf().filter((w) => w.inn[0] * vx + w.inn[1] * vz > 0.2);
    const sd = (sides.length ? sides : wallsOf()).reduce((a, b) => (b.len > a.len ? b : a));
    // a picture or a mirror: its middle at 1,50 m
    Object.assign(x, onWall(sd, x.w, x.d), { y: PICS.has(x.fk) ? +(1.5 - x.h / 2).toFixed(3) : footOf(it, pl, H) });
  } else {
    const pts = R.pts, cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    Object.assign(x, { x: +(cx + 0.3 * (E.add.length % 3)).toFixed(3), z: +(cz + 0.25 * (E.add.length % 2)).toFixed(3) });
    // an own model in the ceiling hangs below it
    const y = it.own && pl === "Loft" ? Math.max(0, H - s[2]) : footOf(it, pl, H);
    if (y) x.y = +y.toFixed(3);
  }
  const fromHouse = cats()[L.cat]?.ha || cats()[L.cat]?.house;
  E.add.push(x);
  // the house's own and Home Assistant's lists lose what was put in: nothing is chosen there then
  if (fromHouse) E.lib.item = -1;
  rebuild();
  // the new piece is the chosen one (for the bar when the library is closed)
  E.sel = E.P.items.findIndex((y) => y.id === id);
  E.selId = id;
  E.put = it.raw ? it.n : T(it.n);
  clearTimeout(E.putT);
  E.putT = setTimeout(() => {
    E.put = null;
    draw();
  }, 4000);
  draw();
}

/* ---- Gem: the light worked out again (a worker), the room file replaced, the corrections kept */
async function save() {
  if (!dirty() || E.saving) return;
  E.saving = { pct: 0 };
  draw();
  try {
    await loadMine(C);
    const nOld = E.R.items.length;
    const move = {}, added = E.add.map((x) => ({ ...x }));
    for (const [i, m] of Object.entries(E.move)) {
      if (+i < nOld && !E.edits[E.R.items[+i]?.id]) move[i] = m;
      else {
        // something new or changed: its own place moves
        const it = E.P.items[+i], a = added.find((x) => x.id === it?.id) || (it && E.edits[it.id] ? (E.edits[it.id] = { ...E.edits[it.id] }) : null);
        const base = a && (added.includes(a) ? a : pieceOf(it));
        if (a && base) Object.assign(a, { x: +(base.x + m[0]).toFixed(3), z: +(base.z + m[1]).toFixed(3), turn: +((base.turn || 0) + (m[2] || 0)).toFixed(4) });
      }
    }
    const gone = new Set([...E.del].map((i) => E.P.items[i]?.id).filter(Boolean));
    // the saved list of library pieces after this session
    const m = JSON.parse(JSON.stringify(cfg3(C)));
    m.things = m.things || {};
    m.extra = m.extra || {};
    m.rooms = m.rooms || {};
    const extra = (m.extra[E.room] || []).filter((x) => !gone.has(x.id)).map((x) => ({ ...x, ...(E.edits[x.id] || {}) }));
    for (const a of added) if (!gone.has(a.id)) extra.push(a);
    const clean = (x) => {
      const o = { ...x };
      delete o.pre;
      for (const k of ["x", "z", "turn", "w", "d", "h", "y"]) if (o[k] != null) o[k] = +(+o[k]).toFixed(3);
      return o;
    };
    m.extra[E.room] = extra.map(clean);
    for (const [id, v] of Object.entries(E.show)) m.things[`${E.room}:${id}`] = { ...(m.things[`${E.room}:${id}`] || {}), show: v };
    for (const [i, mv] of Object.entries(move)) {
      const it = E.R.items[+i];
      if (!it || extra.some((x) => x.id === it.id)) continue;
      const k = `${E.room}:${it.id}`, cur = m.things[k] || { show: 0 };
      m.things[k] = { ...cur, dx: +((cur.dx || 0) + mv[0]).toFixed(3), dz: +((cur.dz || 0) + mv[1]).toFixed(3), turn: +((cur.turn || 0) + (mv[2] || 0)).toFixed(3) };
    }
    // moved library pieces keep their new place in the list
    for (const [i, mv] of Object.entries(move)) {
      const it = E.R.items[+i], ex = it && m.extra[E.room].find((x) => x.id === it.id);
      if (ex) Object.assign(ex, { x: +(ex.x + mv[0]).toFixed(3), z: +(ex.z + mv[1]).toFixed(3), turn: +((ex.turn || 0) + (mv[2] || 0)).toFixed(4) });
    }
    if (E.opts) {
      m.opts = m.opts || {};
      m.opts[E.room] = { ...(m.opts[E.room] || {}), ...E.opts };
    }
    if (E.nearv) {
      m.opts = m.opts || {};
      m.opts[E.room] = { ...(m.opts[E.room] || {}), near: E.nearv[0], nearOp: E.nearv[1] };
    }
    // the entities chosen (0.44): a thing of the file, a lamp of the file, a library piece
    for (const [k, v] of Object.entries(E.ents)) {
      const id = k.slice(2);
      if (k.startsWith("f:")) {
        const key = `${E.room}:${id}`, cur = { show: 0, ...(m.things[key] || {}) };
        if (v) cur.ent = v;
        else delete cur.ent;
        m.things[key] = cur;
      } else if (k.startsWith("l:")) {
        m.lamps = m.lamps || {};
        m.lamps[id] = { ...(m.lamps[id] || {}), ent: v || "" };
      } else {
        const ex = m.extra[E.room].find((x) => x.id === id);
        if (ex && v) ex.ent = v;
        else if (ex) delete ex.ent;
      }
    }
    E.pool = E.pool || new Pool(1);
    let buf = null;
    if (E.opts) {
      // how the room is made changed: it is made again from the house's 3D file
      buf = await remake(m);
    } else {
      const changed = Object.keys(E.edits).filter((id) => !gone.has(id));
      const remove = E.R.items.map((it, i) => (gone.has(it.id) || changed.includes(it.id) ? i : -1)).filter((i) => i >= 0);
      const add = [...m.extra[E.room].filter((x) => changed.includes(x.id)), ...added.filter((x) => !gone.has(x.id))];
      if (Object.keys(move).length || add.length || remove.length) {
        const res = await fetchBuf();
        const out = await E.pool.run({ op: "rebake", buf: res, edits: { move, add, remove }, quality: 0.35 }, { transfer: [res], progress: progress });
        buf = out.buf;
      }
    }
    E.saving = { pct: null };
    draw();
    if (buf) {
      const { rev, bytes } = await put3(C, buf);
      m.rooms[E.room] = { ...(m.rooms[E.room] || {}), rev, bytes, ...(E.opts ? { bv: BUILD_V } : {}) };
      forgetBin(E.rev);
    }
    // the room's fixed angle
    if (yawMoved()) m.rooms[E.room] = { ...(m.rooms[E.room] || room3(C, E.room) || {}), yaw: quarter(E.yaw) };
    await C.save("model3d", m);
    // Husbyggeren's drawing follows the room
    try {
      await syncDrawing(C, E.room, buf ? unpack(buf.slice(0)) : E.R);
    } catch (err) {
      console.warn("Hverdagsro:", err?.message);
    }
    close();
    C.toast(t("Rummet er gemt."));
  } catch (err) {
    console.error("Hverdagsro:", err);
    E.saving = null;
    draw();
    C.toast(t(err?.code === "nofile" ? "Det kræver 3D-filen. Indlæs den igen under Indstillinger › Hjemmet › 3D-hus." : "Rummet kunne ikke gemmes. Prøv igen."));
  }
}
function progress(p) {
  if (!E.saving) return;
  E.saving.pct = p;
  const b = E.el?.querySelector('[data-a="save"]');
  if (b) b.textContent = t("Lyset regnes ud … {n} %", { n: Math.round(p * 100) });
}
/* the room made again from the house's 3D file (kept on Home Assistant), with everything the family set up */
async function remake(m) {
  const glb = await keptFile();
  E.saving = { txt: t("Læser 3D-filen …") };
  draw();
  await E.pool.run({ op: "read", buf: glb, house: houseModel(C) }, { on: 0, transfer: [glb] });
  E.saving = { pct: 0 };
  return makeRoom(C, E.pool, m, E.room, progress);
}
const keptFile = () => keptGlb(C.hass);
/* one room built and lit from the file already read in the worker, with the corrections kept in m (model3d) */
async function makeRoom(ctx, pool, m, roomId, onPct = null) {
  const H = houseModel(ctx), o = m.opts?.[roomId] || {}, ents = {}, skip = [], things = {}, move = {};
  for (const [id, v] of Object.entries(m.lamps || {})) v.skip ? skip.push(id) : (ents[id] = v.ent || "");
  for (const [k, v] of Object.entries(m.things || {})) {
    const [rid, id] = k.split(":");
    if (rid !== roomId) continue;
    if (v.show === 2) things[id] = { show: 2 };
    if (v.dx || v.dz || v.turn || v.dy) move[id] = [v.dx || 0, v.dz || 0, v.turn || 0, v.dy || 0];
  }
  const opts = { rtype: H.rooms.find((r) => r.id === roomId)?.rtype || "", ents, skipLamps: skip, things, extra: m.extra?.[roomId] || [], shut: o.shut || [], tiles: o.tiles || [], with: o.with || [], floor: o.floor || null, move };
  const built = await pool.run({ op: "build", room: roomId, opts }, { on: 0 });
  const baked = await pool.run({ op: "bake", mesh: built.mesh, quality: 0.4 }, { on: 0, progress: onPct || undefined });
  return baked.buf;
}
/* Byg rummene igen (0.47): every 3D room made again from the kept file by today's builder (walls cut away towards the
   viewer, corners), with everything the family set up; one room at a time, each saved as it is done */
/* One rebuild at a time (0.56.2): the button and the automatic rebuild must not run side by side.
   0.58: how far it is, for this page (BUILD, and a "hv-build" event on window) and for every other open Hverdagsro
   (hverdagsro/build_progress → build_subscribe): the rooms, the ones done, the one being built, the phase and its
   share (fetch: of the file; room: of the rooms). */
let REBUILD = null;
export const BUILD = { on: false, ids: [], done: [], now: null, phase: "", pct: 0 };
let sentAt = 0, sentKey = "";
function tell(ctx, patch, force = false) {
  Object.assign(BUILD, patch);
  window.dispatchEvent(new CustomEvent("hv-build", { detail: { ...BUILD } }));
  // to the others: each change of phase or room, and the fetch every few seconds
  const key = `${BUILD.phase}|${BUILD.now}|${BUILD.done.length}`, now = Date.now();
  if (!force && key === sentKey && now - sentAt < 3000) return;
  sentKey = key;
  sentAt = now;
  const progress = BUILD.on || ["done", "failed", "stopped"].includes(BUILD.phase) ? { ids: BUILD.ids, done: BUILD.done, now: BUILD.now, phase: BUILD.phase, pct: Math.max(0, Math.min(1, BUILD.pct || 0)) } : null;
  ctx.ws?.("build_progress", { progress })?.catch?.(() => null);
}
export function rebuildRooms(ctx, ids, step = () => {}) {
  if (!REBUILD) {
    tell(ctx, { on: true, ids: [...ids], done: [], now: null, phase: "fetch", pct: 0 }, true);
    REBUILD = rebuildAll(ctx, ids, (s) => {
      if (s.phase) tell(ctx, { phase: s.phase, now: s.now ?? BUILD.now, done: s.done ?? BUILD.done, pct: s.pct ?? BUILD.pct });
      step(s);
    })
      .then((n) => {
        tell(ctx, { on: false, phase: "done", now: null, pct: 1 }, true);
        return n;
      })
      .catch((err) => {
        tell(ctx, { on: false, phase: "failed", now: null }, true);
        throw err;
      })
      .finally(() => (REBUILD = null));
  }
  return REBUILD;
}
async function rebuildAll(ctx, ids, step) {
  // the editor's words (and houseModel) through this page's ctx, also when the editor has not been opened
  C = ctx;
  await loadMine(ctx);
  const pool = new Pool(1);
  try {
    step({ txt: t("Henter 3D-filen …"), phase: "fetch", pct: 0 });
    const glb = await keptGlb(ctx.hass, (p) => step({ txt: `${t("Henter 3D-filen …")} ${Math.round(p * 100)} %`, phase: "fetch", pct: p }));
    step({ txt: t("Læser 3D-filen …"), phase: "read", pct: 0 });
    await pool.run({ op: "read", buf: glb, house: houseModel(ctx) }, { on: 0, transfer: [glb] });
    let done = 0;
    // the rooms built in this run: the page's copy of the settings can lag behind the last save, so they are laid
    // over it each time (0.56.2: two rooms went back to their old build)
    const made = {};
    const built = [];
    for (const id of ids) {
      step({ txt: t("Bygger rum {n} af {m} …", { n: done + 1, m: ids.length }), phase: "room", now: id, done: [...built], pct: done / ids.length });
      const m = JSON.parse(JSON.stringify(cfg3(ctx)));
      if (!m.rooms?.[id]) continue;
      for (const [k, r] of Object.entries(made)) if (m.rooms[k]) m.rooms[k] = r;
      const buf = await makeRoom(ctx, pool, m, id);
      const { rev, bytes } = await put3(ctx, buf);
      const old = m.rooms[id].rev;
      m.rooms[id] = made[id] = { ...m.rooms[id], rev, bytes, bv: BUILD_V };
      await ctx.save("model3d", m);
      forgetBin(old);
      done++;
      built.push(id);
    }
    return done;
  } finally {
    pool.stop();
  }
}

async function fetchBuf() {
  const res = await C.hass.fetchWithAuth(`/api/hverdagsro/model3d/room/${E.rev}`);
  if (!res.ok) throw new Error("room " + res.status);
  return res.arrayBuffer();
}

/* the rooms next to this one (their outlines in the file touch or overlap this one's), for Vis sammen med */
async function neighbours() {
  if (E.near) return;
  const me = E.R.pts, out = [];
  const near = (P, Q) => P.some((p) => Q.some((q, i) => {
    const r = Q[(i + 1) % Q.length], dx = r[0] - q[0], dz = r[1] - q[1], L = dx * dx + dz * dz || 1;
    const k = Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dz) / L));
    return Math.hypot(p[0] - q[0] - k * dx, p[1] - q[1] - k * dz) < 0.45;
  }));
  const rooms = houseModel(C).rooms;
  for (const [id, r] of Object.entries(cfg3(C).rooms || {})) {
    if (id === E.room) continue;
    try {
      const R = await roomBin(C, r.rev);
      if (near(me, R.pts) || near(R.pts, me)) out.push({ id, name: rooms.find((x) => x.id === id)?.name || id });
    } catch (err) {
      /* a room that cannot be fetched is left out */
    }
  }
  E.near = out;
  if (E.mode === "rum") draw();
}

/* ---- events */
function onInput(e) {
  const el = e.target;
  if (el.dataset.a === "ownname" && E.own) {
    E.own.n = el.value;
    const b = E.el.querySelector(".m3e-f .m3e-sn b");
    if (b) b.textContent = el.value || t("Ny model");
    return;
  }
  if (el.dataset.a === "q") {
    E.lib.q = el.value;
    const pos = el.selectionStart;
    draw();
    const n = E.el.querySelector('[data-a="q"]');
    if (n) {
      n.focus();
      n.setSelectionRange(pos, pos);
    }
  }
}
function onChange(e) {
  const el = e.target;
  if (el.dataset.a === "ownfile") {
    const files = [...(el.files || [])];
    el.value = "";
    return ownRead(files);
  }
  if (el.dataset.a === "follow") {
    const k = el.dataset.k, a = k.startsWith("x:") && E.add.find((x) => x.id === k.slice(2));
    if (a) a.ent = el.value || undefined;
    else E.ents[k] = el.value || "";
    return draw();
  }
  if (el.dataset.a === "ent" && E.sel != null) {
    const x = pieceOf(E.P.items[E.sel]);
    if (x) change(x, { [el.dataset.k]: el.value || "" });
    draw();
  }
}
function onClick(e) {
  const b = e.target.closest("[data-a]");
  if (!b || b.disabled || b.tagName === "SELECT" || b.tagName === "INPUT") return;
  const a = b.dataset.a, v = b.dataset.v;
  if (a === "close") {
    if (E.saving) return;
    if (dirty() && !confirm(t("Luk uden at gemme?"))) return;
    return close();
  }
  if (a === "reset") {
    Object.assign(E, { move: {}, show: {}, add: [], edits: {}, del: new Set(), opts: null, ents: {}, nearv: null, pick: null, P: E.R, sel: null, selId: null, mode: "plan", yaw: E.yaw0 });
    return draw();
  }
  if (a === "save") return save();
  if (a === "help") {
    E.help[v] = !E.help[v];
    return draw();
  }
  if (a === "vend") {
    E.yaw = ((Math.round((E.yaw || 0) / QT) + 1) % 4) * QT;
    if (E.view) {
      E.view.S.yaw = E.yaw;
      E.view.draw();
    }
    return gemOn();
  }
  // the things in the room (a list), a choice where several stand, Væg mod dig
  if (a === "list") return ((E.mode = "list"), draw());
  if (a === "lcat") return ((E.list = v), draw());
  if (a === "lsel") {
    const i = +v;
    select(E.sel === i ? null : i);
    return draw();
  }
  if (a === "lvis") {
    const it = E.P.items[+v];
    if (it) E.show[it.id] = showOf(it) === 2 ? 0 : 2;
    return draw();
  }
  if (a === "preset") return preset(v);
  if (a === "unsel") {
    select(null);
    if (E.mode === "pic" || E.mode === "mod") E.mode = "plan";
    return draw();
  }
  if (a === "pick") {
    E.pick = null;
    if (+v >= 0) select(+v);
    return draw();
  }
  if (a === "near") {
    const [w, k] = v.split(":").map(Number), cur = nearNow();
    // the openings follow the wall until they are set on their own
    E.nearv = w === 0 ? [k, cur[1] === cur[0] ? k : cur[1]] : [cur[0], k];
    draw();
    return;
  }
  if (a === "lib" || a === "plan" || a === "rum") {
    const from = E.mode;
    E.mode = a;
    if (a === "rum") {
      if (!E.glb) C.ws("model3d_file").then((r) => ((E.glb = r || {}), E.mode === "rum" && draw())).catch(() => (E.glb = { kept: false }));
      neighbours();
    }
    if (a === "plan" && from !== "lib") E.sel = E.selId = null;
    return draw();
  }
  // the library
  if (a === "cat") return ((E.lib = { ...E.lib, cat: +v, item: -1, v: 0, pl: null, q: "" }), draw());
  if (a === "item") return ((E.lib = { ...E.lib, cat: +b.dataset.c, item: +v, v: 0, pl: null }), draw());
  if (a === "var") return ((E.lib.v = +v), draw());
  if (a === "pl") return ((E.lib.pl = v), draw());
  if (a === "put") return put();
  // a model of one's own
  if (a === "ownnew") return E.el.querySelector(".m3e-file")?.click();
  if (a === "ownback") return ((E.own = null), (E.mode = "lib"), draw());
  if (a === "ownsave") return ownSave();
  if (a === "owndel") {
    const it = cats()[E.lib.cat]?.items[E.lib.item];
    return it?.own && ownDelete(it);
  }
  if (E.own && (a === "owng" || a === "ownpl")) return ((E.own[a === "owng" ? "g" : "pl"] = v), draw());
  if (E.own && a === "ownlock") return ((E.own.lock = !E.own.lock), draw());
  if (E.own?.m && (a === "ownup" || a === "ownturn" || a === "ownd")) {
    const O = E.own;
    return ownMod().then((M) => {
      if (a === "ownup") {
        const order = ["y", "z", "x"];
        O.up = order[(order.indexOf(O.up) + 1) % 3];
        ownShape(M, true);
      } else if (a === "ownturn") {
        O.turn = (O.turn + 1) % 4;
        ownShape(M, false);
      } else {
        const k = +b.dataset.k, nv = Math.max(0.02, Math.min(20, Math.round((O.s[k] + +v / 100) * 100) / 100)), f = nv / O.s[k];
        O.s = O.lock ? O.s.map((x, i) => (i === k ? nv : Math.max(0.02, Math.min(20, +(x * f).toFixed(3))))) : O.s.map((x, i) => (i === k ? nv : x));
        O.pic = M.thumbOf({ ...O.m, s: O.s }, 260, 200);
      }
      draw();
    });
  }
  // the room
  if (a === "shut" || a === "tile" || a === "with" || a === "floor") {
    const o = JSON.parse(JSON.stringify(roomOpts()));
    if (a === "shut") {
      const s = new Set(o.shut || []);
      s.has(+v) ? s.delete(+v) : s.add(+v);
      o.shut = [...s].sort((p, q) => p - q);
    } else if (a === "tile") {
      const s = new Set((o.tiles || []).filter((x) => !Array.isArray(x)));
      s.has(+v) ? s.delete(+v) : s.add(+v);
      o.tiles = [...(o.tiles || []).filter((x) => Array.isArray(x) && !s.has(x[0])), ...[...s].sort((p, q) => p - q)];
    } else if (a === "with") {
      const s = new Set(o.with || []);
      s.has(v) ? s.delete(v) : s.add(v);
      o.with = [...s];
    } else o.floor = o.floor === v ? undefined : v;
    E.opts = o;
    return draw();
  }
  if (a === "snap") return ((E.snap = E.snap === false), draw());
  if (a === "ptab") return ((E.ptab = v), draw());
  if (a === "meas") return ((E.meas = !E.meas), draw());
  if (a === "nstep") return ((E.nstep = +v), draw());
  if (E.sel == null) return;
  const it = E.P.items[E.sel], x = pieceOf(it);
  if (a === "nudge") {
    const dir = screenStep(E.sel, v === "l" ? -1 : v === "r" ? 1 : 0, v === "u" ? -1 : v === "d" ? 1 : 0);
    if (!dir) return;
    const st = E.nstep || 0.01, m = E.move[E.sel] || [0, 0, 0];
    E.move[E.sel] = [+(m[0] + dir[0] * st).toFixed(3), +(m[1] + dir[1] * st).toFixed(3), m[2] || 0];
    if (E.view) {
      E.view.S.off = { ...E.view.S.off, [E.sel]: E.move[E.sel] };
      E.view.draw();
    }
    return draw();
  }
  if (a === "fill" && x) {
    const f = fillGap(E.sel);
    if (!f) return C.toast(t("Der er ikke mere plads her."));
    delete E.move[E.sel];
    if (E.view?.S.off) delete E.view.S.off[E.sel];
    change(x, f);
    C.toast(t("Fylder ud: {n} cm", { n: Math.round(f.w * 100) }));
    return draw();
  }
  if (a === "on" && x) {
    if (v === "Gulv") return (change(x, { y: 0 }), draw());
    if (v === "Væg") {
      const sd = wallsOf()[sideAt(movedOf(x, E.sel))];
      return (change(x, { ...onWall(sd, x.w || 0.3, x.d || 0.2), y: 1.2 }), draw());
    }
    // on the furniture under it: the highest top below a man's height under its middle
    const b = boxOf(E.sel);
    let top = null;
    for (const n of solids(E.sel)) {
      const nb = boxOf(n.i);
      if (Math.abs(b.c[0] - nb.c[0]) > nb.h[0] || Math.abs(b.c[1] - nb.c[1]) > nb.h[1] || nb.y[1] > 1.6) continue;
      if (top == null || nb.y[1] > top) top = nb.y[1];
    }
    if (top == null) return C.toast(t("Der står ikke noget under den."));
    return (change(x, { y: +top.toFixed(3) }), draw());
  }
  if (a === "wpos" && x) {
    const sd = wallsOf()[sideAt(movedOf(x, E.sel))], w = x.w || 0.6;
    const u = v === "l" ? w / 2 : v === "r" ? sd.len - w / 2 : sd.len / 2;
    delete E.move[E.sel];
    if (E.view?.S.off) delete E.view.S.off[E.sel];
    change(x, onWall(sd, w, x.d || 0.04, u));
    return draw();
  }
  if (a === "turn") {
    if (x && !E.move[E.sel]) {
      change(x, { turn: +((x.turn || 0) + Math.PI / 2).toFixed(4) });
      return draw();
    }
    const m = E.move[E.sel] || [0, 0, 0];
    E.move[E.sel] = [m[0], m[1], (m[2] || 0) + Math.PI / 2];
    return draw();
  }
  if (a === "see") return ((E.show[it.id] = showOf(it) === 1 ? 0 : 1), draw());
  if (a === "hide") return ((E.show[it.id] = showOf(it) === 2 ? 0 : 2), draw());
  if (a === "remove") {
    if (x && E.add.includes(x)) {
      E.add.splice(E.add.indexOf(x), 1);
      rebuild();
    } else if (x) E.del.add(E.sel);
    else E.show[it.id] = 2;
    E.sel = E.selId = null;
    E.mode = "plan";
    return draw();
  }
  if (!x) return;
  if (a === "dim") {
    const k = b.dataset.k, cur = x[k] ?? (k === "y" ? 0 : 0.5), nv = Math.max(k === "y" ? 0 : 0.02, Math.round((cur + +v / 100) * 100) / 100);
    change(x, { [k]: nv });
    return draw();
  }
  if (a === "pin") return (change(x, { pin: !x.pin }), draw());
  if (a === "pich") {
    const mid = PIC_H[+v];
    return (change(x, { y: +(mid - (x.h || 0.7) / 2).toFixed(3) }), draw());
  }
  if (a === "pics") {
    const [w, h] = PIC_S[+v], mid = (x.y || 0) + (x.h || 0.7) / 2;
    return (change(x, { w, h, y: +(mid - h / 2).toFixed(3) }), draw());
  }
  if (a === "frame") return (change(x, { col: FRAMES[+v][1] || undefined }), draw());
  if (a === "wall") {
    const sides = wallsOf(), i = (sideAt(movedOf(x, E.sel)) + +v + sides.length) % sides.length;
    return (change(x, onWall(sides[i], x.w, x.d || 0.04)), draw());
  }
  // cabinets along a wall
  if (a === "modsel") {
    const i = E.P.items.findIndex((y) => y.id === b.dataset.id && !y.gone);
    if (i >= 0) select(i);
    return draw();
  }
  if (a === "mtype" || a === "mwidth" || a === "mheight") {
    const hh = a === "mheight" ? v : heightOf(x), ty = a === "mtype" ? v : typeOf(x);
    const fk = ty === "Åben" ? "modo" : ty === "Skuffer" ? "modd" : ty === "Hvidevare" ? (["washer", "dryer", "dish", "fridge", "frfr", "freezer", "winec"].includes(x.fk) ? x.fk : "washer") : hh === "Over" ? "wallc" : hh === "Høj" ? "tallc" : "kbase";
    const p = { fk, ...(a === "mwidth" ? { w: +v / 100 } : {}) };
    if (hh === "Over") Object.assign(p, { y: 1.45, h: 0.7, d: 0.35 });
    else if (hh === "Høj") Object.assign(p, { y: undefined, h: fk === "modo" || fk === "modd" ? 2.0 : 2.2, d: 0.6 });
    else Object.assign(p, { y: undefined, h: fk === "modd" || fk === "modo" ? 0.8 : 0.88, d: 0.6 });
    change(x, p);
    relay(x);
    return draw();
  }
  if (a === "modadd") {
    const { s, row, u } = modRow(x);
    if (!s) return;
    const low = row.filter((m) => heightOf(m) !== "Over"), last = low[low.length - 1] || x;
    const id = `x${Date.now().toString(36)}${E.n++}`, w = 0.6;
    const nx = { id, name: T("Modul med låger"), fk: last.fk === "kbase" || last.fk === "ksink" ? "kbase" : "modc", w, d: last.d || 0.6, h: last.h || 2.0, col: last.col, top: last.top, ...onWall(s, w, last.d || 0.6, u(last) + last.w / 2 + w / 2) };
    E.add.push(nx);
    rebuild();
    select(E.P.items.findIndex((y) => y.id === id));
    return draw();
  }
  if (a === "mcol") {
    const cols = ["#ecebe7", "#8b8c8e", "#3a3d44", "#6e7178", "#c9b79c"], i = (cols.indexOf(x.col || "#ecebe7") + 1) % cols.length;
    for (const m of modRow(x).row) change(m, { col: cols[i] });
    return draw();
  }
  if (a === "mtop") {
    const tops = ["#2a2b2d", "#ecebe7", "#8a6a4a", "#9a9a98"], i = (tops.indexOf(x.top || "#2a2b2d") + 1) % tops.length;
    for (const m of modRow(x).row) if (["kbase", "ksink", "kisland"].includes(m.fk)) change(m, { top: tops[i] });
    return draw();
  }
}
/* the modules of a wall after a width changed: side by side again from where the row starts */
function relay(x) {
  const { s, row, u } = modRow(x);
  if (!s) return;
  for (const part of [row.filter((m) => heightOf(m) !== "Over"), row.filter((m) => heightOf(m) === "Over")]) {
    if (!part.length) continue;
    let at = u(part[0]) - part[0].w / 2;
    for (const m of part) {
      const p = onWall(s, m.w, m.d || 0.6, at + m.w / 2);
      if (Math.abs(p.x - m.x) > 0.002 || Math.abs(p.z - m.z) > 0.002) change(m, { x: p.x, z: p.z, turn: p.turn });
      at += m.w;
    }
  }
}

/* drag a thing on the plan; in 3D, a chosen thing on a wall is dragged along its wall */
function onDown(e) {
  const cv = e.target.closest?.(".m3e-cv");
  if (cv) {
    if (E.saving) return;
    if (E.sel != null && drag3(e, cv)) return;
    return tap3(e, cv);
  }
  const g = e.target.closest?.(".m3e-it");
  const svg = E.el?.querySelector(".m3e-svg");
  if (svg && !g && !E.saving && e.target.closest?.(".m3e-svg") && (E.sel != null || E.pick)) {
    E.pick = null;
    select(null);
    return draw();
  }
  if (!g || !svg || E.saving) return;
  e.preventDefault();
  const M = svg.getScreenCTM();
  if (!M) return;
  const at = (ev) => {
    const p = svg.createSVGPoint();
    p.x = ev.clientX;
    p.y = ev.clientY;
    const q = p.matrixTransform(M.inverse());
    return [q.x / 100, q.y / 100];
  };
  // several things under the finger: the chosen one is dragged, else the family picks one
  const start = at(e), hr = (E.hitR || 30) / 100, near = [], inside = [];
  for (const it of items()) {
    if (!it.lo || !it.hi || it.lo[0] > 1e8) continue;
    const m = E.move[it.i] || [0, 0, 0], cx = (it.lo[0] + it.hi[0]) / 2 + m[0] - E.box[0], cz = (it.lo[2] + it.hi[2]) / 2 + m[1] - E.box[1];
    const dx = start[0] - cx, dz = start[1] - cz, w = it.hi[0] - it.lo[0], d = it.hi[2] - it.lo[2];
    // aimed at: its middle within a finger's reach (small things, lamps); else under the finger (a sofa, a rug)
    if (Math.hypot(dx, dz) <= Math.max(hr, it.lamp != null ? 0.16 : Math.min(w, d) / 2)) near.push(it);
    else if (it.lamp == null && Math.abs(dx) <= w / 2 && Math.abs(dz) <= d / 2) inside.push({ it, a: w * d });
  }
  const small = (it) => (it.lamp != null ? 0 : (it.hi[0] - it.lo[0]) * (it.hi[2] - it.lo[2]));
  const under = [...near.sort((a, b) => small(a) - small(b)), ...inside.sort((a, b) => a.a - b.a).map((x) => x.it)].map((it) => it.i);
  let i = under.length ? under[0] : +g.dataset.i;
  if (under.includes(E.sel)) i = E.sel;
  else if (near.length > 1) {
    E.pick = near.map((it) => it.i).slice(0, 6);
    return draw();
  }
  E.pick = null;
  select(i);
  const m0 = E.move[i] || [0, 0, 0];
  let moved = false;
  const mv = (ev) => {
    const p = at(ev);
    const dx = p[0] - start[0], dz = p[1] - start[1];
    if (!moved && Math.hypot(dx, dz) < 0.03) return;
    moved = true;
    const r2 = snapped(i, [+(m0[0] + dx).toFixed(3), +(m0[1] + dz).toFixed(3), m0[2] || 0], ev);
    E.move[i] = r2.m;
    snapSay(r2.say);
    const el = E.el.querySelector(`.m3e-it[data-i="${i}"]`);
    if (el) {
      const it = E.P.items[i], cx = (it.lo[0] + it.hi[0]) / 2 + E.move[i][0], cz = (it.lo[2] + it.hi[2]) / 2 + E.move[i][1];
      el.setAttribute("transform", `translate(${((cx - E.box[0]) * 100).toFixed(0)} ${((cz - E.box[1]) * 100).toFixed(0)}) rotate(${(((E.move[i][2] || 0) * 180) / Math.PI).toFixed(0)})`);
    }
    if (E.view) {
      E.view.S.off = { ...E.view.S.off, [i]: E.move[i] };
      E.view.draw();
    }
  };
  const up = () => {
    snapSay("");
    removeEventListener("pointermove", mv);
    removeEventListener("pointerup", up);
    draw();
  };
  addEventListener("pointermove", mv);
  addEventListener("pointerup", up);
  draw();
}
function drag3(e, cv) {
  const it = E.P.items[E.sel], x = pieceOf(it);
  if (!it?.lo || !E.view) return false;
  const r = cv.getBoundingClientRect(), i = E.sel, m0 = E.move[i] || [0, 0, 0];
  const c = [(it.lo[0] + it.hi[0]) / 2 + m0[0], (it.lo[1] + it.hi[1]) / 2, (it.lo[2] + it.hi[2]) / 2 + m0[1]];
  const p0 = E.view.px(c);
  // only from on (or near) the piece
  if (!p0 || Math.hypot(e.clientX - r.left - p0[0], e.clientY - r.top - p0[1]) > 60) return false;
  e.preventDefault();
  e.stopPropagation();
  E.drag3 = true;
  const x0 = e.clientX, y0 = e.clientY;
  // over the floor at its own height (the screen's move turned back into metres on that plane); then it settles
  // (snapped): against walls and neighbours, a wall piece on the nearest wall facing the room
  const ax = E.view.px([c[0] + 1, c[1], c[2]]), az = E.view.px([c[0], c[1], c[2] + 1]);
  const a = [ax[0] - p0[0], ax[1] - p0[1]], b = [az[0] - p0[0], az[1] - p0[1]], det = a[0] * b[1] - a[1] * b[0];
  if (Math.abs(det) < 1e-6) {
    E.drag3 = false;
    return false;
  }
  const mv = (ev) => {
    const dx = ev.clientX - x0, dy = ev.clientY - y0;
    const mx = (dx * b[1] - dy * b[0]) / det, mz = (a[0] * dy - a[1] * dx) / det;
    const r2 = snapped(i, [+(m0[0] + mx).toFixed(3), +(m0[1] + mz).toFixed(3), m0[2] || 0], ev);
    E.move[i] = r2.m;
    snapSay(r2.say);
    E.view.S.off = { ...E.view.S.off, [i]: E.move[i] };
    E.view.draw();
  };
  const up = () => {
    snapSay("");
    E.drag3 = false;
    removeEventListener("pointermove", mv);
    removeEventListener("pointerup", up);
    // kept as a move, as on the plan: Gem puts it in its new place
    draw();
  };
  addEventListener("pointermove", mv);
  addEventListener("pointerup", up);
  return true;
}
/* a tap in the 3D room chooses what is there (the nearest on the screen); several close together: the family picks */
function tap3(e, cv) {
  const x0 = e.clientX, y0 = e.clientY, t0 = Date.now();
  const up = (ev) => {
    removeEventListener("pointerup", up);
    if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8 || Date.now() - t0 > 600 || !E.view) return;
    const r = cv.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
    const hits = [];
    for (const it of items()) {
      if (!it.lo || it.lo[0] > 1e8 || showOf(it) === 2) continue;
      const m = E.move[it.i] || [0, 0, 0];
      // its box on the screen (its eight corners), at least a finger across
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const cx of [it.lo[0], it.hi[0]])
        for (const cy of [it.lo[1], it.hi[1]])
          for (const cz of [it.lo[2], it.hi[2]]) {
            const p = E.view.px([cx + m[0], cy, cz + m[1]]);
            if (!p) continue;
            [x0, y0, x1, y1] = [Math.min(x0, p[0]), Math.min(y0, p[1]), Math.max(x1, p[0]), Math.max(y1, p[1])];
          }
      if (x1 < x0) continue;
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, hw = Math.max(22, (x1 - x0) / 2), hh = Math.max(22, (y1 - y0) / 2);
      if (Math.abs(px - mx) > hw || Math.abs(py - my) > hh) continue;
      hits.push({ i: it.i, d: Math.hypot(px - mx, py - my), a: hw * hh, small: hw <= 22 && hh <= 22 });
    }
    // the smallest box first: a speaker on a sideboard before the sideboard
    hits.sort((a, b) => a.a - b.a || a.d - b.d);
    if (!hits.length) {
      E.pick = null;
      select(null);
      return draw();
    }
    const close = hits.filter((h) => h.small);
    if (close.length > 1 && !close.some((h) => h.i === E.sel)) {
      E.pick = close.map((h) => h.i).slice(0, 6);
      return draw();
    }
    E.pick = null;
    select((close[0] || hits[0]).i);
    draw();
  };
  addEventListener("pointerup", up);
}

export const css = `
.m3e { position: fixed; inset: 0; z-index: 70; display: flex; flex-direction: column; background: #0F0E19; color: #F1EFFA; font-family: var(--font-body, Inter, system-ui, sans-serif); }
.m3e-h { flex: none; height: 72px; padding: env(safe-area-inset-top, 0px) 24px 0; display: flex; align-items: center; gap: 12px; border-bottom: 1px solid rgba(255,255,255,.08); box-sizing: content-box; }
.m3e-h h2 { flex: 1; min-width: 0; margin: 0; font-size: 21px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3e-h h2 span { color: #A7A3BD; }
.m3e-x { width: 44px; height: 44px; flex: none; border: 0; border-radius: 50%; background: #1C1A2B; color: #F1EFFA; display: grid; place-items: center; cursor: pointer; }
.m3e-btn { height: 48px; padding: 0 20px; border: 0; border-radius: 16px; font: inherit; font-size: 15px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; color: #F1EFFA; background: #24213A; flex: none; }
.m3e-btn.go { background: #6E4AFF; }
.m3e-btn.big { height: 52px; border-radius: 18px; }
.m3e-btn[disabled] { opacity: .45; cursor: default; }
.m3e-b { flex: 1; min-height: 0; display: grid; grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr) minmax(0, 1.1fr); gap: 12px; padding: 12px; }
.m3e-b > .m3e-3d { order: -1; }
.m3e.wide .m3e-b { grid-template-columns: 380px 1fr; grid-template-rows: none; padding: 18px 24px 8px; gap: 20px; }
.m3e.wide .m3e-b > .m3e-3d { order: 0; }
.m3e.wide.rum .m3e-b { grid-template-columns: 1fr 478px; }
.m3e.wide.rum .m3e-b > .m3e-3d { order: -1; }
.m3e-left { min-height: 0; display: grid; }
.m3e-plan { border-radius: 24px; background: #15223A; padding: 12px; min-height: 0; display: grid; }
.m3e-svg { width: 100%; height: 100%; touch-action: pan-y; }
.m3e-it { touch-action: none; }
.m3e-wall { fill: #F4F1EA; }
.m3e-floor { stroke: none; }
.m3e-it rect { fill: #2A2740; stroke: #6B6690; stroke-width: 3; }
.m3e-it circle { fill: #FBBF24; stroke: #2A2740; stroke-width: 4; }
.m3e-it { cursor: grab; }
.m3e-it.sel rect { fill: #6E4AFF; stroke: #fff; stroke-width: 5; }
.m3e-it.sel circle { stroke: #fff; stroke-width: 6; }
.m3e-it.hid { opacity: .4; }
.m3e-it text { fill: #fff; font-size: 26px; font-weight: 800; text-anchor: middle; pointer-events: none; }
.m3e-3d { position: relative; border-radius: 24px; background: #221C3E; overflow: hidden; min-height: 0; }
.m3e-cv { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: pan-y; }
.m3e-turn { position: absolute; left: 12px; bottom: 12px; height: 44px; padding: 0; border: 0; background: transparent; color: #fff; cursor: pointer; }
.m3e-turn > span { height: 34px; padding: 0 14px 0 11px; border-radius: 17px; background: rgba(15,12,32,.72); display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 800; }
.m3e.wide.insp { display: grid; grid-template-columns: minmax(0, 1fr) 340px; grid-template-rows: auto minmax(0, 1fr); }
.m3e.wide.insp .m3e-h { grid-column: 1 / -1; }
.m3e.wide.insp .m3e-b { grid-row: 2; grid-column: 1; padding-right: 0; }
.m3e.wide.insp .m3e-f { grid-row: 2; grid-column: 2; align-items: stretch; padding: 18px 24px 14px 20px; overflow-y: auto; min-height: 0; scrollbar-width: none; }
.m3e.wide.insp .m3e-sel { flex-direction: column; align-items: stretch; gap: 16px; padding: 16px; align-self: flex-start; }
.m3e.wide.insp .m3e-sn { width: auto; padding-right: 44px; }
.m3e.wide.insp .m3e-dims { display: grid; grid-template-columns: 1fr 1fr; flex: none; }
.m3e.wide.insp .m3e-dim button { width: 36px; }
.m3e.wide.insp .m3e-place, .m3e.wide.insp .m3e-ents { width: auto; }
.m3e.wide.insp .m3e-pin { width: auto; border-left: 0; padding-left: 0; }
.m3e.wide.insp .m3e-tb.fill { align-self: stretch; }
.m3e.wide.insp .m3e-nudge { flex-direction: row; justify-content: center; gap: 14px; }
.m3e-on { display: flex; flex-direction: column; gap: 6px; flex: none; } .m3e-on > span { color: #A7A3BD; font-size: 12px; font-weight: 700; }
.m3e-pg { display: contents; }
.m3e-ptabs { display: none; }
.m3e:not(.wide) .m3e-ptabs { display: flex; flex: 1 1 100%; gap: 4px; padding: 4px; border-radius: 16px; background: #221F33; }
.m3e:not(.wide) .m3e-ptabs button { flex: 1; height: 44px; border: 0; border-radius: 12px; background: transparent; color: #C9C5DD; font: inherit; font-size: 14px; font-weight: 800; cursor: pointer; }
.m3e:not(.wide) .m3e-ptabs button.on { background: #6E4AFF; color: #fff; }
.m3e:not(.wide) .m3e-pg:not(.on) { display: none; }
.m3e-plan.tabs { grid-template-rows: auto minmax(0, 1fr); gap: 10px; }
.m3e-ltabs { display: flex; gap: 4px; padding: 4px; border-radius: 16px; background: rgba(15,12,32,.5); }
.m3e-ltabs button { flex: 1; height: 44px; border: 0; border-radius: 12px; background: transparent; color: #C9C5DD; font: inherit; font-size: 14px; font-weight: 800; cursor: pointer; }
.m3e-ltabs button.on { background: #6E4AFF; color: #fff; }
.m3e-snapb { left: 112px; } .m3e-measb { left: 212px; } .m3e-measb.on > span { background: #6E4AFF; } .m3e-snapb.on > span { background: #6E4AFF; }
.m3e-snapt { position: absolute; left: 50%; top: 14px; transform: translateX(-50%); max-width: calc(100% - 24px); box-sizing: border-box; margin: 0; padding: 7px 14px; border-radius: 18px; background: #2CC4B8; color: #06201e; font-size: 13px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
.m3e-snapt[hidden] { display: none; }
.m3e-place { display: flex; flex-direction: column; gap: 8px; flex: none; width: 240px; }
.m3e-tb.fill { flex: none; align-self: center; background: #2CC4B8; color: #06201e; }
.m3e-nudge { display: flex; flex-direction: column; gap: 6px; flex: none; align-items: center; }
.m3e-pad { display: grid; grid-template-columns: repeat(3, 44px); grid-template-rows: repeat(2, 44px); gap: 4px; }
.m3e-pad button { width: 44px; height: 44px; border: 0; border-radius: 12px; background: #2E2A45; color: #F1EFFA; display: grid; place-items: center; cursor: pointer; }
.m3e-pad button:nth-child(1) { grid-area: 1 / 2; } .m3e-pad button:nth-child(2) { grid-area: 2 / 1; } .m3e-pad button:nth-child(3) { grid-area: 2 / 2; } .m3e-pad button:nth-child(4) { grid-area: 2 / 3; }
.m3e-nudge .m3e-seg button { padding: 0 10px; font-size: 12px; }
.m3e-put { position: absolute; left: 50%; top: 16px; transform: translateX(-50%); max-width: calc(100% - 32px); box-sizing: border-box; min-height: 48px; padding: 8px 16px; border-radius: 26px; background: #F1EFFA; color: #15122A; font-size: 14px; font-weight: 800; display: flex; align-items: center; gap: 10px; box-shadow: 0 12px 30px -8px rgba(0,0,0,.6); }
.m3e-put svg { color: #1F9D6B; flex: none; }
.m3e-pane { border-radius: 24px; background: #191726; padding: 14px 16px; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; scrollbar-width: none; }
.m3e-pane.lib { padding: 14px 14px 0; gap: 10px; overflow: hidden; }
.m3e-ph { display: flex; align-items: center; gap: 12px; }
.m3e-ph h2 { margin: 0; flex: 1; font-size: 18px; font-weight: 800; min-width: 0; }
.m3e-pt { flex: 1; min-width: 0; } .m3e-pt h2 { flex: none; } .m3e-pt span { color: #A7A3BD; font-size: 13px; font-weight: 600; }
.m3e-ix { width: 44px; height: 44px; margin: -6px -6px -6px 0; border: 0; border-radius: 22px; background: transparent; color: #A7A3BD; display: grid; place-items: center; cursor: pointer; }
.m3e-ib { width: 46px; height: 46px; flex: none; border: 0; border-radius: 14px; background: #221F33; color: #A7A3BD; display: grid; place-items: center; cursor: pointer; }
.m3e-link { height: 44px; padding: 0 4px; border: 0; background: transparent; color: #9B83FF; font: inherit; font-size: 15px; font-weight: 800; cursor: pointer; }
.m3e-search { height: 44px; flex: none; border-radius: 14px; background: #221F33; padding: 0 12px; display: flex; align-items: center; gap: 8px; color: #A7A3BD; }
.m3e-search input { flex: 1; min-width: 0; height: 40px; border: 0; background: transparent; color: #F1EFFA; font: inherit; font-size: 15px; outline: none; }
.m3e-chips { display: flex; flex-wrap: wrap; gap: 6px 2px; flex: none; padding: 4px 2px; }
.m3e-chip { height: 44px; padding: 0 12px; border: 4px solid transparent; background-clip: padding-box; border-radius: 22px; background-color: #221F33; margin: -4px -2px; color: #F1EFFA; font: inherit; font-size: 13px; font-weight: 800; cursor: pointer; }
.m3e-chip.on { background-color: #F1EFFA; color: #15122A; }
.m3e-grid { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: none; margin: 0 -4px; padding: 0 4px 14px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; align-content: start; }
.m3e-card { height: 128px; border: 2px solid transparent; border-radius: 16px; background: #221F33; color: #F1EFFA; padding: 6px 4px; display: flex; flex-direction: column; align-items: center; gap: 2px; overflow: hidden; font: inherit; cursor: pointer; }
.m3e-card.on { border-color: #9B83FF; background: #2E2A45; }
.m3e-card b { max-width: 100%; font-size: 12px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3e-card span:not(.m3e-th) { max-width: 100%; color: #A7A3BD; font-size: 11px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3e-th { display: block; flex: none; background-repeat: no-repeat; border-radius: 10px; }
.m3e-empty { grid-column: 1 / -1; margin: 20px 0; color: #A7A3BD; font-size: 14px; text-align: center; }
.m3e-f { flex: none; min-height: 100px; padding: 8px 24px calc(14px + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; }
.m3e-none { margin: 0; color: #A7A3BD; font-size: 15px; font-weight: 700; }
.m3e-links { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; width: 100%; }
.m3e-hint { color: #A7A3BD; font-size: 14px; font-weight: 700; }
.m3e-sel { flex: 1; min-width: 0; border-radius: 22px; background: #191726; padding: 8px 14px 8px 8px; display: flex; align-items: center; gap: 14px; }
.m3e-sel.piece { padding: 12px 18px; gap: 22px; }
.m3e-sn { width: 190px; flex: none; min-width: 0; }
.m3e-sn.wide { width: auto; flex: 1; }
.m3e-sn b { display: block; font-size: 17px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3e-sn span { color: #A7A3BD; font-size: 13px; font-weight: 600; }
.m3e-sp { flex: 1; }
.m3e-vars { display: flex; gap: 6px; flex: none; overflow-x: auto; scrollbar-width: none; }
.m3e-vars button { height: 44px; min-width: 52px; padding: 0 10px; border: 0; border-radius: 14px; background: #221F33; color: #fff; font: inherit; font-size: 14px; font-weight: 800; cursor: pointer; flex: none; }
.m3e-vars button.on { background: #6E4AFF; }
.m3e-seg { display: flex; border-radius: 14px; background: #221F33; padding: 2px; flex: none; }
.m3e-seg button { flex: 1; height: 44px; padding: 0 12px; border: 0; border-radius: 11px; background: transparent; color: #A7A3BD; font: inherit; font-size: 14px; font-weight: 800; cursor: pointer; white-space: nowrap; }
.m3e-seg button.on { background: #6E4AFF; color: #fff; }
.m3e-tools { display: flex; gap: 8px; margin-top: 8px; }
.m3e-tb { height: 44px; padding: 0 16px; border: 0; border-radius: 14px; background: #2E2A45; color: #F1EFFA; font: inherit; font-size: 14px; font-weight: 800; cursor: pointer; }
.m3e-tb.sm { height: 44px; padding: 0 12px; border: 4px solid transparent; background-clip: padding-box; border-radius: 22px; font-size: 13px; margin: -4px 0; }
.m3e-tb.red { color: #FCA5A5; }
.m3e-tb.on { background: #6E4AFF; }
.m3e-dims { display: flex; gap: 10px; flex: 1; min-width: 0; }
.m3e-dim { flex: 1; min-width: 0; }
.m3e-dim > span { display: block; color: #A7A3BD; font-size: 12px; font-weight: 700; margin-bottom: 6px; }
.m3e-dim > div { height: 46px; display: flex; align-items: center; border-radius: 14px; background: #221F33; }
.m3e-dim button { width: 44px; height: 46px; border: 0; background: transparent; color: #F1EFFA; font: inherit; font-size: 22px; font-weight: 700; cursor: pointer; flex: none; }
.m3e-dim b { flex: 1; text-align: center; font-size: 15px; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; }
.m3e-pin { width: 236px; flex: none; border-left: 1px solid #2D2A42; padding-left: 18px; }
.m3e-pinh { display: flex; align-items: center; gap: 8px; } .m3e-pinh b { flex: 1; font-size: 15px; font-weight: 800; }
.m3e-q { width: 32px; height: 44px; border: 0; padding: 0; background: transparent; color: #A7A3BD; display: grid; place-items: center; cursor: pointer; flex: none; }
.m3e-tip { margin: 0; padding: 8px 10px; border-radius: 12px; background: #221F33; color: #A7A3BD; font-size: 12px; line-height: 1.4; }
.m3e-tip.warn { color: #FCD34D; }
.m3e-sw { width: 52px; height: 44px; flex: none; border: 6px solid transparent; border-left: 0; border-right: 0; background-clip: padding-box; border-radius: 22px; padding: 3px; background-color: #3A3654; display: flex; justify-content: flex-start; cursor: pointer; }
.m3e-sw.on { background-color: #6E4AFF; justify-content: flex-end; }
.m3e-sw span { width: 26px; height: 26px; border-radius: 13px; background: #fff; display: block; }
.m3e-ents { display: flex; flex-direction: column; gap: 6px; flex: none; width: 220px; }
.m3e-ent { display: flex; flex-direction: column; gap: 4px; } .m3e-ent > span { color: #A7A3BD; font-size: 12px; font-weight: 700; }
.m3e-ent select { height: 40px; border: 0; border-radius: 12px; background: #221F33; color: #F1EFFA; font: inherit; font-size: 14px; padding: 0 10px; }
.m3e-fld { display: flex; flex-direction: column; gap: 6px; } .m3e-fld > b { font-size: 13px; font-weight: 800; color: #A7A3BD; }
.m3e-step { height: 46px; border-radius: 14px; background: #221F33; display: flex; align-items: center; }
.m3e-step button { width: 46px; height: 46px; border: 0; background: transparent; color: #F1EFFA; display: grid; place-items: center; cursor: pointer; }
.m3e-step b { flex: 1; text-align: center; font-size: 14px; font-weight: 800; }
.m3e-frames { display: flex; gap: 8px; }
.m3e-frames button { flex: 1; height: 56px; border: 2px solid transparent; border-radius: 14px; background: #221F33; color: #F1EFFA; font: inherit; font-size: 12px; font-weight: 800; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; cursor: pointer; }
.m3e-frames button.on { border-color: #9B83FF; }
.m3e-frames span { width: 18px; height: 18px; border-radius: 4px; box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); }
.m3e-foot { margin: 0; color: #A7A3BD; font-size: 12px; line-height: 1.4; }
.m3e-used { color: #A7A3BD; font-size: 13px; font-weight: 700; }
.m3e-strip { display: flex; flex-direction: column; gap: 4px; padding: 10px; border-radius: 16px; background: #120F22; }
.m3e-row { display: flex; gap: 3px; align-items: flex-end; min-height: 44px; overflow-x: auto; scrollbar-width: none; }
.m3e-row.top { min-height: 28px; align-items: flex-start; }
.m3e-mod { flex: none; min-width: 18px; border: 2px solid transparent; border-radius: 6px; background: #ECEAF2; padding: 0; color: #15122A; font: inherit; font-size: 10px; font-weight: 800; display: flex; align-items: center; justify-content: center; overflow: hidden; cursor: pointer; }
.m3e-mod.open { background: #3A3554; color: #F1EFFA; } .m3e-mod.app { background: #D9D7DE; } .m3e-mod.on { border-color: #9B83FF; }
.m3e-modadd { width: 30px; height: 44px; flex: none; border: 2px dashed #2E2A45; border-radius: 6px; background: transparent; color: #9B83FF; padding: 0; display: grid; place-items: center; cursor: pointer; }
.m3e-mrow { display: flex; gap: 8px; } .m3e-mrow .m3e-btn { flex: 1; height: 46px; border-radius: 14px; }
.m3e-sh { display: flex; align-items: center; height: 36px; margin-top: 4px; } .m3e-sh b { flex: 1; font-size: 13px; font-weight: 800; color: #A7A3BD; text-transform: uppercase; letter-spacing: .04em; }
.m3e-pane.rum { gap: 6px; }
.m3e-wall { min-height: 52px; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid #2D2A42; }
.m3e-wall > div { flex: 1; min-width: 0; } .m3e-wall > div b { display: block; font-size: 15px; font-weight: 700; } .m3e-wall > div span { display: block; color: #A7A3BD; font-size: 12px; font-weight: 600; }
.m3e-wall em { font-style: normal; color: #A7A3BD; font-size: 13px; font-weight: 700; }
.m3e-dim2 { color: #A7A3BD; font-size: 13px; }
.m3e-hit { fill: transparent; stroke: none; }
.m3e-it circle.m3e-hit { fill: transparent; stroke: none; }
.m3e-chip.warn { box-shadow: inset 0 0 0 2px #F5A524; }
.m3e-rows { display: flex; flex-direction: column; min-height: 0; }
.m3e-row { min-height: 56px; display: flex; align-items: center; gap: 8px; border-bottom: 1px solid #2D2A42; }
.m3e-row.sel { background: #24203A; border-radius: 14px; }
.m3e-row.off .m3e-rn b { color: #8F8AA8; }
.m3e-rn { flex: 1; min-width: 0; min-height: 52px; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; padding: 4px 6px; cursor: pointer; }
.m3e-rn b { display: block; font-size: 15px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3e-rn span { display: block; color: #A7A3BD; font-size: 12px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3e-links.pick { gap: 8px; }
.m3e-sel { position: relative; }
.m3e-ix.unsel { position: absolute; top: 6px; right: 6px; margin: 0; }
.m3e-sel:has(.unsel) { padding-right: 52px; }
.m3e:not(.wide) .m3e-sel { flex-wrap: wrap; row-gap: 8px; }
.m3e:not(.wide) .m3e-sn.wide { flex: 1 1 100%; }
.m3e-links.pick .m3e-btn { height: 44px; padding: 0 14px; font-size: 14px; }
.m3e button:focus-visible, .m3e input:focus-visible, .m3e select:focus-visible { outline: 2px solid #2CC4B8; outline-offset: 2px; }
.m3e:not(.wide) .m3e-h { padding: env(safe-area-inset-top, 0px) 12px 0; gap: 8px; height: 60px; }
.m3e:not(.wide) .m3e-h h2 { font-size: 17px; }
.m3e:not(.wide) .m3e-h .m3e-btn.soft span { display: none; }
.m3e:not(.wide) .m3e-btn { padding: 0 12px; font-size: 14px; }
.m3e:not(.wide) .m3e-f { padding: 8px 12px calc(10px + env(safe-area-inset-bottom, 0px)); min-height: 0; }
.m3e:not(.wide) .m3e-sel { flex-wrap: wrap; gap: 10px; padding: 10px 12px; }
.m3e:not(.wide) .m3e-sel .m3e-th { display: none; }
.m3e:not(.wide) .m3e-sn { width: auto; flex: 1; }
.m3e:not(.wide) .m3e-dims { flex: 1 1 100%; display: grid; grid-template-columns: 1fr 1fr; }
.m3e:not(.wide) .m3e-place { width: 100%; flex: 1 1 100%; }
.m3e:not(.wide) .m3e-nudge { flex: 1 1 100%; flex-direction: row; justify-content: center; gap: 14px; }
.m3e:not(.wide) .m3e-pin, .m3e:not(.wide) .m3e-ents { width: 100%; border: 0; padding: 0; }
.m3e:not(.wide) .m3e-vars { flex: 1 1 100%; order: 3; }
.m3e:not(.wide) .m3e-links .m3e-hint { display: none; }
.m3e:not(.wide) .m3e-links .m3e-btn { flex: 1; }
.m3e:not(.wide).libm .m3e-b { grid-template-rows: 26vh minmax(0, 1fr); }
/* the phone: the editor is one page that scrolls (the room, the plan, then the bar), the header and the bar stay */
.m3e:not(.wide) { overflow-y: auto; overscroll-behavior: contain; }
.m3e:not(.wide) .m3e-h { position: sticky; top: 0; z-index: 3; background: #0F0E19; flex: none; }
.m3e:not(.wide) .m3e-b { flex: none; grid-template-rows: 42vh minmax(280px, 40vh); }
.m3e:not(.wide).libm .m3e-b, .m3e:not(.wide).tallp .m3e-b { grid-template-rows: 26vh 64vh; }
.m3e:not(.wide) .m3e-f { position: sticky; bottom: 0; z-index: 3; background: #0F0E19; max-height: 58vh; overflow-y: auto; overscroll-behavior: contain; }
.m3e:not(.wide) .m3e-pane.lib .m3e-chips { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin: 0 -14px; padding: 4px 14px; }
.m3e:not(.wide) .m3e-pane.lib .m3e-chip { flex: none; }
.m3e:not(.wide).libm .m3e-sel { padding: 8px 4px; background: transparent; }
.m3e:not(.wide).libm .m3e-sel .m3e-seg, .m3e:not(.wide).libm .m3e-sel .m3e-sp { display: none; }
.m3e:not(.wide).libm .m3e-sel .m3e-sn b { font-size: 16px; }
.m3e:not(.wide).libm .m3e-sel .m3e-btn.big { height: 48px; border-radius: 16px; padding: 0 18px; }
/* own models (0.42) */
.m3e-th.own { background-color: #2E2A45; background-size: contain; background-position: center; }
.m3e-th.plus { width: 96px; height: 80px; display: flex; align-items: center; justify-content: center; color: #9B83FF; background: #2E2A45; border: 2px dashed #4A4466; box-sizing: border-box; }
.m3e-card.add b { color: #C9BCFF; }
.m3e-pane.own { gap: 12px; }
.m3e-ownpic { position: relative; border-radius: 16px; background: #221F33; min-height: 160px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.m3e-ownpic img { display: block; width: 100%; max-width: 300px; height: auto; }
.m3e-owntools { position: absolute; left: 8px; right: 8px; bottom: 8px; display: flex; gap: 8px; justify-content: flex-end; }
.m3e-in { height: 44px; border: 0; border-radius: 12px; background: #221F33; color: #F1EFFA; font: inherit; font-size: 15px; padding: 0 12px; outline: none; }
.m3e-in:focus-visible { box-shadow: 0 0 0 2px #9B83FF; }
.m3e-wait { margin: 24px 0; color: #A7A3BD; font-size: 14px; text-align: center; }
.m3e-err { margin: 8px 0; padding: 10px 12px; border-radius: 12px; background: #3A2230; color: #FCA5A5; font-size: 13px; line-height: 1.4; }
`;

const en = {
  "TV'et følger": "The TV follows", Fravælg: "Deselect", "Indret rummet": "Furnish the room", "Hvad gør Indret rummet?": "What does Furnish the room do?", Viktualierum: "Pantry",
  "Lægger et sæt ting ind langs væggene, ud fra rummets mål og døre. Det kommer oven i det, der står i rummet, og kan flyttes og fjernes bagefter.": "Puts a set of things along the walls, from the room's size and doors. It comes on top of what is in the room and can be moved and removed afterwards.", "Højttaleren følger": "The speaker follows", "Flere ting her – vælg en": "Several things here – pick one", Annullér: "Cancel",
  "Ting i rummet": "Things in the room", "Tryk på en ting i rummet eller på planen": "Tap a thing in the room or on the plan", Alle: "All", "Samme sted": "Same place",
  "Står samme sted – slå dem fra, der ikke skal vises": "In the same place – switch off the ones not to show", "Ingen ting i rummet.": "Nothing in the room.", "Vis {name}": "Show {name}",
  "Væg mod dig": "Wall towards you", "Hvad er Væg mod dig?": "What is Wall towards you?", "Væggen mellem dig og rummet, når du ser det. Gennemsigtig eller skjult giver frit udsyn.": "The wall between you and the room as you look at it. See-through or hidden gives a clear view.",
  "Vinduer og døre mod dig": "Windows and doors towards you", "I huset": "In the house", "Fra Home Assistant": "From Home Assistant", "Fra {room}": "From {room}", "Fra tegningen": "From the drawing",
  "Kobles til": "Coupled", "Andre apparater": "Other appliances", Entiteter: "Entities", TV: "TV", Højttalere: "Speakers", "Andre afspillere": "Other players", Møbler: "Furniture", Lamper: "Lamps",
  "3D-filen": "The 3D file",
  "Husbyggeren · {name}": "Husbyggeren · {name}", Husbyggeren: "Husbyggeren", Tilbage: "Back", "Fortryd alt": "Undo all", Gem: "Save", "Gemmer …": "Saving …",
  "Lyset regnes ud … {n} %": "Working out the light … {n} %", Drej: "Turn", Gennemsigtig: "See-through", Skjul: "Hide", Vis: "Show", Møbel: "Furniture",
  "Vælg et møbel eller en lampe": "Choose a piece of furniture or a lamp", "Rummet i 3D": "The room in 3D", Tilføj: "Add", "Rummet set oppefra. Træk i et møbel for at flytte det.": "The room from above. Drag a piece of furniture to move it.",
  "Rummet er gemt.": "The room is saved.", "Rummet kunne ikke gemmes. Prøv igen.": "The room could not be saved. Try again.", "Luk uden at gemme?": "Close without saving?",
  "Rummet i 3D kunne ikke hentes.": "The room in 3D could not be fetched.", Vend: "Turn", "Vend rummet": "Turn the room", Lampe: "Lamp",
  "{name} står i rummet. Gem lyser det op.": "{name} is in the room. Save lights it up.", "Vælg noget i biblioteket": "Choose something in the library", Størrelse: "Size", Placering: "Placement",
  "Sæt i rummet": "Put in the room", "Tilføj fra biblioteket": "Add from the library", Rummet: "The room", "Lampe fra 3D-filen": "Lamp from the 3D file", "Fra 3D-filen": "From the 3D file",
  Bredde: "Width", Dybde: "Depth", Højde: "Height", "Over gulvet": "Above the floor", Mindre: "Smaller", Større: "Larger", "Vis altid": "Always show", "Hvad betyder Vis altid?": "What does Always show mean?",
  "Vises, selv når væggen bag den er skjult, så du kan se den fra denne side.": "Shown even when the wall behind it is hidden, so you can see it from this side.",
  "Hænger på væggen": "Hangs on the wall", "I loftet": "In the ceiling", "Står på gulvet": "Stands on the floor", Fjern: "Remove", Ingen: "None", Ned: "Down", Op: "Up", Følger: "Follows", "Lyset følger": "The light follows",
  Bibliotek: "Library", "Luk biblioteket": "Close the library", "Søg, fx TV eller plante": "Search, e.g. TV or plant", "Søg i biblioteket": "Search the library", "Intet fundet": "Nothing found", "{n} størrelser": "{n} sizes",
  "på væggen": "on the wall", Væg: "Wall", "Forrige væg": "Previous wall", "Næste væg": "Next wall", "Højde til midten": "Height to the middle", Ramme: "Frame", Sort: "Black", Eg: "Oak", Hvid: "White",
  Plan: "Plan",
  "{n} cm til væggen": "{n} cm to the wall", "{a} cm · {b} cm": "{a} cm · {b} cm",
  "Sidder på": "Sits on", "Der står ikke noget under den.": "There is nothing under it.",
  Mål: "Measure", "Vis afstande til væggene": "Show the distances to the walls",
  "Mod væggen": "Against the wall", "I hjørnet": "In the corner", "Op ad {name}": "Against the {name}", "Midt for {name}": "Centred on the {name}",
  "På væggen · skærmen ud mod rummet": "On the wall · screen facing the room", "På væggen": "On the wall", "Midt over {name}": "Centred over the {name}", "Midt på væggen": "Centre of the wall",
  "Snap til vægge og ting": "Snap to walls and things", Snap: "Snap", Venstre: "Left", Midt: "Centre", Højre: "Right",
  "Fyld ud": "Fill the gap", "Der er ikke mere plads her.": "There is no more room here.", "Fylder ud: {n} cm": "Fills the gap: {n} cm",
  "Til venstre": "Left", "Til højre": "Right", Skridt: "Step",
  "Bygger rum {n} af {m} …": "Building room {n} of {m} …", "Henter 3D-filen …": "Fetching the 3D file …", "Træk {name} i 3D for at flytte den langs væggen.": "Drag the {name} in 3D to move it along the wall.", Åben: "Open", Låger: "Doors", Skuffer: "Drawers", Hvidevare: "Appliance", Under: "Base", Over: "Wall", Høj: "Tall",
  "Skabe på væggen": "Cabinets on the wall", Væggen: "The wall", "{a} af {b} cm": "{a} of {b} cm", "Tilføj modul": "Add module", Modul: "Module", Farve: "Colour", Bordplade: "Worktop", "Fjern modul": "Remove module",
  Nord: "North", Øst: "East", Syd: "South", Vest: "West", "Åben i 3D-filen": "Open in the 3D file", Lukket: "Closed", "{name} lukket": "{name} closed", Vægge: "Walls", "Hvad betyder Lukket?": "What does Closed mean?",
  "En væg, der er åben i 3D-filen, kan lukkes her. Døre og vinduer bliver, hvor de er.": "A wall that is open in the 3D file can be closed here. Doors and windows stay where they are.",
  "Fliser på væggen": "Tiles on the wall", "Vis sammen med": "Show together with", "Hvad betyder Vis sammen med?": "What does Show together with mean?",
  "Et rum, der ligger i dette rum eller åbner sig mod det, vises i samme billede.": "A room inside this room, or open to it, is shown in the same picture.",
  "Ingen rum ved siden af": "No rooms next to it", "Finder rummene ved siden af …": "Finding the rooms next to it …", Gulv: "Floor", Planker: "Boards", Fliser: "Tiles", Glat: "Smooth", Færdig: "Done",
  "Det kræver 3D-filen. Indlæs den igen under Indstillinger › Hjemmet › 3D-hus.": "This needs the 3D file. Load it again under Settings › Home › 3D house.", "Læser 3D-filen …": "Reading the 3D file …",
  "Modul med låger": "Module with doors",
  Mine: "Mine", "Importér model": "Import model", "Hvilke filer kan jeg bruge?": "Which files can I use?", Slet: "Delete", "Ny model": "New model", "Min model": "My model",
  "GLB, glTF, OBJ (med MTL), FBX og DXF med 3D-flader. En Revit-fil (.rvt) gemmes som FBX først.": "GLB, glTF, OBJ (with MTL), FBX and DXF with 3D faces. Save a Revit file (.rvt) as FBX first.",
  "Står modellen forkert?": "Is the model the wrong way round?", "Tilbage til biblioteket": "Back to the library", "Læser filen …": "Reading the file …", "Vælg en anden fil": "Choose another file",
  "Ligger den ned, så tryk Vend op, til den står. Drej vender forsiden frem.": "If it lies down, tap Stand up until it stands. Turn brings the front forward.",
  "Vend op": "Stand up", Navn: "Name", Gruppe: "Group", Apparater: "Appliances", "Skabe og bad": "Cabinets and bath", Pynt: "Decoration", "Samme forhold": "Keep proportions",
  "Gem i biblioteket": "Save in the library", "{name} er i biblioteket.": "{name} is in the library.", "Modellen kunne ikke gemmes. Prøv igen.": "The model could not be saved. Try again.",
  "{name} står i et rum. Fjern den fra rummet først.": "{name} is in a room. Remove it from the room first.", "Slet {name} fra biblioteket?": "Delete {name} from the library?", "Modellen kunne ikke slettes. Prøv igen.": "The model could not be deleted. Try again.",
  "Den filtype kan ikke læses. Brug GLB, glTF, OBJ, FBX eller DXF.": "That file type can't be read. Use GLB, glTF, OBJ, FBX or DXF.", "Der er ingen 3D-flader i filen.": "There are no 3D faces in the file.",
  "Filen har kun 2D-streger. Gem den med 3D-flader (3DFACE, polyface eller MESH).": "The file only has 2D lines. Save it with 3D faces (3DFACE, polyface or MESH).",
  "Filen har solide 3D-objekter, som ikke kan læses. Gem dem som flader (polyface eller MESH).": "The file has 3D solids, which can't be read. Save them as faces (polyface or MESH).",
  "Det er en binær DXF. Gem den som tekst-DXF (ASCII).": "That is a binary DXF. Save it as a text DXF (ASCII).", "Det er en tekst-FBX. Gem den som binær FBX.": "That is a text FBX. Save it as a binary FBX.",
  "FBX-filen er for gammel. Gem den som FBX 2011 eller nyere.": "The FBX file is too old. Save it as FBX 2011 or newer.", "Din browser kan ikke pakke FBX-filen ud. Prøv en nyere browser eller GLB.": "Your browser can't unpack the FBX file. Try a newer browser or GLB.",
  "glTF-filens data mangler. Vælg .gltf og .bin sammen, eller brug GLB.": "The glTF file's data is missing. Choose the .gltf and .bin together, or use GLB.", "Filen er komprimeret (Draco/meshopt). Gem den uden komprimering.": "The file is compressed (Draco/meshopt). Save it without compression.",
  "Modellen er for stor. Gem kun det ene møbel.": "The model is too large. Save just the one piece.", "Filen kunne ikke læses.": "The file could not be read.",
};
addTexts(en, "m3edit");

const acts = {
  "m3-edit": (el, ev, ctx) => openEdit(ctx, el.dataset.id),
};
export default { id: "m3edit", views: {}, acts, inputs: {}, css, en };
