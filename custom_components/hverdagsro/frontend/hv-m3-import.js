/* Hverdagsro – Importér 3D-hus (0.38.0): the family's own 3D file (.glb) becomes the rooms in 3D, Husbyggeren's
   furniture and lamps, and the couplings to Home Assistant. Prototype: "Hverdagsro – runde 6: 3D-hus" (Import 1–5,
   ImportFejl, ImportNyFil). Nothing in here knows a household: what is found comes from the family's own file.

   Five steps on one full-screen page (nothing changes before Færdig):
     1 Fil         the file is read in workers (hv-m3-work.js) while the original goes privately to Home Assistant
     2 Rum         the rooms found, matched with Husbyggeren's (found / split / not found / new), and their areas
     3 Lamper      each lamp (spots of a room together) and the light in Home Assistant it follows; Blink
     4 Indretning  per room: the furniture from the file and Husbyggeren's own, on or off, with a 3D preview
     5 Færdig      what it comes to, and whether the original is deleted; Færdig makes and lights every room
   A new file of a house that is already imported: only the changes (new, moved, gone) to accept; couplings and the
   family's own corrections stay. The house before is kept, so it can be undone (Indstillinger › 3D-hus).

   Exports: openImport(ctx, mode), card(ctx) (Indstillinger › Hjemmet) */
import { esc } from "./hv-core.js";
import { addTexts, own } from "./hv-text.js";
import { houseModel, guessType, LIGHTK } from "./hv-house.js";
import { Pool, cfg3, put3, webglOk, forgetBin, drawingOf, loadMine, BUILD_V, stale3, keptGlb } from "./hv-m3.js";
import { rebuildRooms } from "./hv-m3-edit.js";
import { view3d, dragTurn } from "./hv-m3-view.js";
import { pack, unpack, editMesh } from "./hv-m3-bake.js";
import { libraryMesh } from "./hv-m3-lib.js";
import { inPts, backMap } from "./hv-m3-plan.js";
import { drawnGlb } from "./hv-m3-drawn.js";

const MAX_GLB = 400 * 1024 * 1024;
const QUALITY = 0.4;
const I = {}; // the import's state while the page is open
let C = null;
const t = (s, v) => C.t(s, v);

/* ------------------------------------------------------------------ small helpers */
const ico = (d, sz = 20, sw = 2.2) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const BACK = `<path d="M15 6l-6 6 6 6"/>`, HOUSE = `<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-5h4v5"/>`, UP = `<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>`;
const OK = `<path d="M5 12.5l4.5 4.5L19 7.5"/>`, WARN = `<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>`, LOCK = `<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>`;
const BULB = `<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>`, X = `<path d="M6 6l12 12M18 6L6 18"/>`;
const CHAIR = `<path d="M7 3v10h10V3M7 13v8M17 13v8M7 9h10"/>`, PLANT = `<path d="M12 21v-9M12 12c-4 0-6-3-6-7 4 0 6 3 6 7zM12 12c4 0 6-3 6-7-4 0-6 3-6 7z"/><path d="M8 21h8"/>`, FLOORL = `<path d="M8 3h8l-2 6h-4zM12 9v11M8 21h8"/>`;
const m2 = (a) => Math.max(1, Math.round(Math.abs(a)));
const mb = (b) => Math.max(1, Math.round(b / 1048576));
const fmtMB = (b) => C.t("{n} MB", { n: mb(b) });
const areaName = (id) => C.hass.areas?.[id]?.name || id;
const wide = () => (C.host?.clientWidth || innerWidth) >= 900;

/* where a point of the file lands in Husbyggeren (plan px, 60 per metre) */
function toPlan(room, x, z) {
  if (room?.map) return backMap(room.map, x, z);
  return [(x - I.org[0]) * 60, (z - I.org[1]) * 60];
}
const cen = (o) => [(o.lo[0] + o.hi[0]) / 2, (o.lo[2] + o.hi[2]) / 2];
/* the family's corrections from before, under the new file's names for the same things (a new file renames them) */
function thingsBefore() {
  const out = {};
  for (const [k, v] of Object.entries(cfg3(C).things || {})) {
    const i = k.indexOf(":"), rid = k.slice(0, i), id = k.slice(i + 1);
    out[`${rid}:${I.renamed?.[id] || id}`] = v;
  }
  return out;
}

/* ------------------------------------------------------------------ the page */
export function openImport(ctx, mode = "new") {
  C = ctx;
  closeImport(true);
  Object.assign(I, {
    mode, step: 1, file: null, size: 0, err: "", doing: "", pct: 0, busy: false, sum: null, rooms: [], sel: null,
    lamps: [], ltab: "todo", furn: {}, keep: {}, froom: null, del: false, uploaded: false, drawn: {}, saving: null, diff: null, view: null, prev: null, pool: null,
  });
  const el = document.createElement("div");
  el.className = "m3i";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", t(mode === "update" ? "Opdatér 3D-hus" : "Importér 3D-hus"));
  (ctx.root.querySelector("#app") || ctx.root).appendChild(el);
  I.el = el;
  ctx._busy = true;
  el.addEventListener("click", onClick);
  el.addEventListener("change", onChange);
  el.addEventListener("dragover", (e) => (e.preventDefault(), el.querySelector(".m3i-drop")?.classList.add("over")));
  el.addEventListener("dragleave", () => el.querySelector(".m3i-drop")?.classList.remove("over"));
  el.addEventListener("drop", (e) => {
    e.preventDefault();
    const f = e.dataTransfer?.files?.[0];
    if (f) pick(f);
  });
  addEventListener("keydown", onKey, true);
  draw();
  // Ret 3D-huset: the file kept on Home Assistant, read again with everything set up before
  if (mode === "edit") openKept();
}
/* 0.53: the house drawn in Husbyggeren made into a 3D file and imported like the family's own */
export async function openDrawn(ctx) {
  openImport(ctx, "new");
  const kinds = Object.fromEntries(Object.entries(LIGHTK).map(([k, v]) => [k, v[2]]));
  const buf = drawnGlb(houseModel(ctx), kinds);
  if (!buf) return fail("nowalls");
  await pick(new File([buf], "tegningen.glb", { type: "model/gltf-binary" }), { drawn: true });
}
async function openKept() {
  I.mode = "new";
  Object.assign(I, { busy: true, doing: t("Henter 3D-filen …"), pct: 0.01 });
  draw();
  try {
    const buf = await keptGlb(C.hass, (p) => {
      I.pct = Math.max(0.01, p * 0.9);
      draw();
    });
    await pick(new File([buf], "3d.glb", { type: "model/gltf-binary" }), { kept: true });
  } catch (err) {
    Object.assign(I, { busy: false });
    fail("nofile");
  }
}
export function closeImport(quiet = false) {
  if (!I.el) return;
  I.pool?.stop();
  I.view?.dispose();
  I.el.remove();
  I.el = null;
  removeEventListener("keydown", onKey, true);
  if (C) {
    C._busy = false;
    if (!quiet) C.render(true);
  }
}
function onKey(e) {
  if (e.key === "Escape" && I.el && !I.saving) {
    e.stopPropagation();
    closeImport();
  }
}

const STEPS = ["Fil", "Rum", "Lamper", "Indretning", "Færdig"];
function head() {
  const update = I.mode === "update";
  const steps = update
    ? `<button class="m3i-btn soft m3i-new" data-a="choose">${ico(UP, 16)}${esc(t("Hent ny fil"))}</button>`
    : `<ol class="m3i-steps">${STEPS.map((s, i) => {
        const n = i + 1, st = I.step === "err" ? 1 : I.step;
        return `<li class="${n < st ? "done" : n === st ? "on" : ""}"><span>${n < st ? ico(OK, 12, 3) : n}</span><b>${esc(t(s))}</b></li>`;
      }).join("")}</ol>`;
  return `<header class="m3i-h"><button class="m3i-x" data-a="close" aria-label="${esc(t("Tilbage"))}">${ico(BACK)}</button><h2>${esc(t(update ? "Opdatér 3D-hus" : "Importér 3D-hus"))}</h2>${steps}${update ? "" : `<button class="m3i-q" data-a="help" aria-label="${esc(t("Hjælp"))}">?</button>`}</header>`;
}
function foot() {
  if (I.mode === "update")
    return `<footer class="m3i-f"><p>${esc(t("Resten er uændret. Koblinger og egne rettelser bliver."))}</p><button class="m3i-btn soft" data-a="close">${esc(t("Annullér"))}</button><button class="m3i-btn go" data-a="update" ${I.diff && !I.saving ? "" : "disabled"}>${esc(I.saving ? savingText() : t("Opdatér huset"))}</button></footer>`;
  const last = I.step === 5;
  const can = I.step === "err" ? false : I.step === 1 ? !!I.sum : !I.saving;
  return `<footer class="m3i-f"><p>${esc(I.saving ? savingText() : t("Intet ændres, før I trykker Færdig."))}</p><button class="m3i-btn soft" data-a="back" ${I.step === 1 || I.saving ? "disabled" : ""}>${esc(t("Tilbage"))}</button><button class="m3i-btn go" data-a="${last ? "finish" : "next"}" ${can ? "" : "disabled"}>${esc(t(last ? "Færdig" : "Næste"))}</button></footer>`;
}
const savingText = () => (I.saving.room ? t("Lyset regnes ud: {n} af {m} rum …", { n: I.saving.done, m: I.saving.total }) : t("Gemmer …"));

function draw() {
  if (!I.el) return;
  const body = I.step === "err" ? pErr() : I.mode === "update" && I.step !== 1 ? pDiff() : [pFile, pRooms, pLamps, pFurn, pDone][I.step - 1]();
  I.el.classList.toggle("wide", wide());
  I.el.innerHTML = head() + `<main class="m3i-b s${I.step}">${body}</main>` + foot();
  if (I.step === 4 || I.step === 5) setTimeout(preview, 0);
}

/* ---- 1 Fil */
function pFile() {
  let inner;
  if (I.busy) inner = `<div class="m3i-ico">${ico(HOUSE, 34, 2)}</div><b class="m3i-big">${esc(I.doing)}</b><div class="m3i-bar"><i style="width:${Math.round(I.pct * 100)}%"></i></div><span class="m3i-pct num">${Math.round(I.pct * 100)} %</span><button class="m3i-btn soft" data-a="stop">${esc(t("Stop"))}</button>`;
  else if (I.sum)
    inner = `<div class="m3i-ico ok">${ico(OK, 34, 2.4)}</div><b class="m3i-big">${esc(t("Huset er læst"))}</b><ul class="m3i-facts"><li>${esc(t("{n} rum", { n: I.rooms.filter((r) => r.how !== "none").length }))}</li><li>${esc(t("{n} døre og vinduer", { n: I.sum.ops }))}</li><li>${esc(t("{n} lamper", { n: I.sum.lamps.filter((L) => L.room).length }))}</li></ul><button class="m3i-btn soft" data-a="choose">${esc(t("Vælg en anden"))}</button>`;
  else inner = `<div class="m3i-ico">${ico(HOUSE, 34, 2)}</div><b class="m3i-big">${esc(t("Slip jeres 3D-fil her"))}</b><button class="m3i-btn go" data-a="choose">${ico(UP, 18)}${esc(t("Vælg .glb-fil"))}</button>`;
  return `<div class="m3i-one"><div class="m3i-drop${I.busy ? " busy" : ""}">${inner}</div><p class="m3i-lock">${ico(LOCK, 16)}${esc(t("Kun på jeres egen Home Assistant. Kun voksne kan se den."))}</p><input type="file" class="m3i-file" accept=".glb,model/gltf-binary" hidden></div>`;
}
const ERR = {
  notglb: "Det er ikke en 3D-fil. Vælg en .glb.",
  version: "Filen er en ældre slags 3D-fil. Eksportér den som glTF 2 (.glb).",
  large: "Filen er større end 400 MB. Skru ned for detaljerne i eksporten, og prøv igen.",
  packed: "Filen er pakket på en måde, Hverdagsro ikke kan åbne. Eksportér den uden komprimering.",
  empty: "Der er ingen former i filen.",
  nowalls: "Der er ingen vægge i filen. Eksportér hele huset med vægge.",
  memory: "Filen er for stor til denne enhed. Prøv på en computer.",
  broken: "Filen kunne ikke læses. Eksportér den igen, og prøv igen.",
  nofile: "Den gemte 3D-fil kunne ikke hentes. Vælg filen igen.",
};
function pErr() {
  return `<div class="m3i-one"><div class="m3i-drop bad"><div class="m3i-ico bad">${ico(WARN, 34, 2)}</div><b class="m3i-big">${esc(t("Filen kunne ikke læses"))}</b><p class="m3i-why">${esc(t(ERR[I.err] || ERR.broken))}</p><button class="m3i-btn go" data-a="choose">${ico(UP, 18)}${esc(t("Vælg en anden"))}</button></div><p class="m3i-lock">${ico(LOCK, 16)}${esc(t("Kun på jeres egen Home Assistant. Kun voksne kan se den."))}</p><input type="file" class="m3i-file" accept=".glb,model/gltf-binary" hidden></div>`;
}
async function pick(file, o = {}) {
  if (!file) return;
  I.pool?.stop();
  Object.assign(I, { file, size: file.size, err: "", sum: null, step: 1, busy: true, doing: t("Læser filen …"), pct: 0.02, uploaded: false });
  draw();
  if (file.size > MAX_GLB) return fail("large");
  let buf;
  try {
    buf = await file.arrayBuffer();
  } catch (err) {
    return fail("memory");
  }
  const dv = new DataView(buf);
  if (buf.byteLength < 12 || dv.getUint32(0, true) !== 0x46546c67) return fail("notglb");
  if (dv.getUint32(4, true) !== 2) return fail("version");
  // the original goes privately to Home Assistant (administrators), while it is read here (already there: kept)
  I.fromDrawing = !!o.drawn;
  if (o.kept) I.uploaded = true;
  else if (C.hass.user?.is_admin)
    C.hass
      .fetchWithAuth("/api/hverdagsro/model3d/glb", { method: "PUT", body: file, headers: { "Content-Type": "model/gltf-binary" } })
      .then((r) => (I.uploaded = r.ok))
      .catch(() => (I.uploaded = false));
  I.pool = new Pool();
  try {
    const house = houseModel(C);
    const res = await I.pool.run({ op: "read", buf, house }, { on: 0, transfer: [buf], progress: (p) => {
      I.pct = 0.05 + p * 0.95;
      I.doing = p < 0.3 ? t("Læser filen …") : p < 0.6 ? t("Finder farverne …") : t("Finder rum og lamper …");
      if (I.step === 1) draw();
    } });
    I.busy = false;
    setup(res.summary);
    draw();
  } catch (err) {
    if (err.code === "stopped") return;
    fail(err.code || "broken");
  }
}
function fail(code) {
  I.pool?.stop();
  Object.assign(I, { busy: false, err: code, step: "err", sum: null });
  draw();
}

/* What was found → the import's choices, with sensible defaults. */
function setup(sum) {
  I.sum = sum;
  const H = houseModel(C);
  const hbRoom = (id) => H.rooms.find((r) => r.id === id);
  // rooms new to Husbyggeren are placed from the file's metres
  const all = sum.rooms.flatMap((r) => r.pts);
  I.org = [Math.min(...all.map((p) => p[0])) - 1, Math.min(...all.map((p) => p[1])) - 1];
  let n = 0;
  I.rooms = sum.rooms.map((r) => {
    const hb = hbRoom(r.id);
    return { id: r.id, how: r.how, pts: r.pts, map: r.map, area: hb?.area || "", name: hb?.name || r.name || t("Rum {n}", { n: ++n }), m2: r.area, hb: !!hb };
  });
  I.sel = (I.rooms.find((r) => r.how !== "found") || I.rooms[0])?.id || null;
  // lamps: a room's spots together; each follows the light Husbyggeren had near it, else none
  const lights = H.items.filter((i) => i.type === "light" && i.ent);
  const byRoom = new Map(I.rooms.map((r) => [r.id, r]));
  const rows = [], spots = new Map();
  for (const L of sum.lamps) {
    if (!L.room) continue;
    const room = byRoom.get(L.room);
    if (L.kind === "spot") {
      if (!spots.has(L.room)) spots.set(L.room, { key: "s:" + L.room, ids: [], kind: "spot", room: L.room, p: L.p });
      spots.get(L.room).ids.push(L.id);
      continue;
    }
    rows.push({ key: L.id, ids: [L.id], kind: L.kind, name: L.name, room: L.room, p: L.p, planP: toPlan(room, L.p[0], L.p[2]) });
  }
  for (const s of spots.values()) {
    s.name = t("{n} spots", { n: s.ids.length });
    s.planP = toPlan(byRoom.get(s.room), s.p[0], s.p[2]);
    rows.push(s);
  }
  const old = cfg3(C).lamps || {};
  const used = new Set();
  const words = (s) => new Set(String(s || "").toLowerCase().split(/[^a-z0-9æøå]+/).filter((w) => w.length >= 3 && !/^\d+$/.test(w)));
  for (const r of rows) {
    // a coupling from before (a new file) wins; then the nearest of Husbyggeren's lights in the room
    const before = r.ids.map((id) => old[id]?.ent).find((e) => e != null);
    let ent = before ?? null;
    // spots that had a light each keep them
    const own = r.ids.map((id) => old[id]?.ent);
    if (r.ids.length > 1 && own.every((e) => e != null) && new Set(own).size > 1) r.each = own;
    if (ent == null) {
      const hb = hbRoom(r.room);
      let best = null;
      for (const it of lights) {
        if (used.has(it.ent) && r.kind !== "spot") continue;
        if (hb && hb.pts && !inPlan(it.x, it.y, hb.pts)) continue;
        const d = Math.hypot(it.x - r.planP[0], it.y - r.planP[1]);
        if (d < (r.kind === "spot" ? 200 : 150) && (!best || d < best[0])) best = [d, it];
      }
      if (best) {
        ent = best[1].ent;
        used.add(ent);
      }
    }
    r.ent = ent || "";
    r.found = !!ent;
  }
  // then by name and area: a light in the room's area whose name shares a word with the lamp's (PH, Ripls …),
  // or the only light left in the area for the only lamp left in the room
  const areaLights = (room) => (room?.area ? C.entities("light").filter((id) => C.area(id) === room.area && !Array.isArray(C.hass.states[id]?.attributes?.entity_id) && !C.hass.entities?.[id]?.entity_category && !C.hass.entities?.[id]?.hidden) : []);
  for (const pass of [0, 1])
    for (const r of rows) {
      if (r.ent) continue;
      const room = byRoom.get(r.room);
      const free = areaLights(room).filter((id) => !used.has(id));
      let pickId = null;
      if (pass === 0) {
        const w = words(r.name);
        const scored = free.map((id) => [[...words(C.name(id))].filter((x) => w.has(x)).length, id]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]);
        if (scored.length && (scored.length === 1 || scored[0][0] > scored[1][0])) pickId = scored[0][1];
      } else if (free.length === 1 && rows.filter((q) => q.room === r.room && !q.ent).length === 1) pickId = free[0];
      if (pickId) {
        r.ent = pickId;
        r.found = true;
        used.add(pickId);
      }
    }
  I.lamps = rows;
  // furniture: everything from the file on; Husbyggeren's own on where the file has nothing like it near
  I.furn = {};
  I.keep = {};
  for (const th of sum.things) {
    if (!th.room) continue;
    // a thing hidden before (Husbyggeren, or prepared before the import) starts off
    (I.furn[th.room] = I.furn[th.room] || {})[th.id] = thingsBefore()[`${th.room}:${th.id}`]?.show !== 2;
  }
  for (const r of I.rooms) {
    const hb = hbRoom(r.id);
    if (!hb || !hb.pts) continue;
    const mine = H.items.filter((i) => i.type === "furn" && !i.m3 && inPlan(i.x, i.y, hb.pts));
    for (const it of mine) {
      const near = sum.things.some((th) => th.room === r.id && Math.hypot(...toPlan(r, ...cen(th)).map((v, k) => v - [it.x, it.y][k])) < 70);
      (I.keep[r.id] = I.keep[r.id] || {})[it.id] = !near;
    }
  }
  I.froom = Object.keys(I.furn)[0] || Object.keys(I.keep)[0] || null;
}
const inPlan = (x, y, pts) => inPts(x, y, pts);

/* ---- the plan (rooms from above, in the file's metres) */
function plan(opts = {}) {
  const rooms = I.rooms.filter((r) => r.pts?.length >= 3);
  const xs = rooms.flatMap((r) => r.pts.map((p) => p[0])), zs = rooms.flatMap((r) => r.pts.map((p) => p[1]));
  const x0 = Math.min(...xs) - 0.3, z0 = Math.min(...zs) - 0.3, W = Math.max(...xs) - x0 + 0.3, D = Math.max(...zs) - z0 + 0.3;
  const P = (x, z) => `${((x - x0) * 10).toFixed(1)},${((z - z0) * 10).toFixed(1)}`;
  const polys = rooms
    .map((r) => {
      const cls = opts.sel && r.id === I.sel ? "sel" : opts.warn && r.how !== "found" ? "warn" : "";
      const [cx, cz] = [r.pts.reduce((a, p) => a + p[0], 0) / r.pts.length, r.pts.reduce((a, p) => a + p[1], 0) / r.pts.length];
      const label = opts.names && Math.sqrt(r.m2) > 1.6 ? `<text x="${((cx - x0) * 10).toFixed(1)}" y="${((cz - z0) * 10 + 3).toFixed(1)}">${esc(r.name)}</text>` : "";
      return `<g class="m3i-pr ${cls}"${opts.pick ? ` data-a="room" data-id="${esc(r.id)}"` : ""}><polygon points="${r.pts.map((p) => P(p[0], p[1])).join(" ")}"/>${label}</g>`;
    })
    .join("");
  return `<svg class="m3i-plan" viewBox="0 0 ${(W * 10).toFixed(0)} ${(D * 10).toFixed(0)}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(t("Huset set oppefra"))}">${polys}${opts.extra ? opts.extra((x, z) => [(x - x0) * 10, (z - z0) * 10]) : ""}</svg>`;
}

/* ---- 2 Rum */
const WHY = { found: "Fundet i filen.", split: "Ét stort rum i filen. Delt efter Husbyggerens rum.", none: "Ikke fundet i filen. Rummet tegnes som dukkehus.", new: "Fundet i filen, men ikke i Husbyggeren. Tilføjes." };
function pRooms() {
  const list = I.rooms
    .map((r) => `<button class="m3i-room${r.id === I.sel ? " on" : ""}" data-a="room" data-id="${esc(r.id)}" aria-pressed="${r.id === I.sel}"><span class="${r.how === "found" ? "ok" : "warn"}">${ico(r.how === "found" ? OK : WARN, 16, 2.4)}</span><b>${esc(r.name)}</b><span class="num">${m2(r.m2)} m²</span></button>`)
    .join("");
  const r = I.rooms.find((x) => x.id === I.sel);
  const areas = Object.values(C.hass.areas || {}).sort((a, b) => String(a.name).localeCompare(String(b.name), C.locale()));
  const det = r
    ? `<div class="m3i-det"><div class="m3i-dh"><b>${esc(r.name)}</b><label>${esc(t("Område"))}<select data-c="area" data-id="${esc(r.id)}"><option value="">${esc(t("Intet område"))}</option>${areas.map((a) => `<option value="${esc(a.area_id)}"${a.area_id === r.area ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label></div><p class="${r.how === "found" ? "" : "warn"}">${esc(t(WHY[r.how] || WHY.found))}</p></div>`
    : "";
  return `<div class="m3i-two"><div class="m3i-pane plan">${plan({ sel: true, warn: true, names: true, pick: true })}</div><div class="m3i-pane"><div class="m3i-rooms">${list}</div>${det}</div></div>`;
}

/* ---- 3 Lamper */
/* the light one lamp of a row follows: a room's spots can each have their own (r.each), else the row's */
const entAt = (r, k) => (r.each ? r.each[k] ?? r.ent : r.ent);
/* a light like "Bad Spot 3" picked for a room's spots: the spots get "Bad Spot 1 … n" each, when the area has them */
function spread(r) {
  r.each = null;
  if (r.kind !== "spot" || r.ids.length < 2 || !r.ent || r.ent === "skip") return;
  const m = String(C.name(r.ent)).match(/^(.*?spot)\s*(\d+)\s*$/i);
  if (!m) return;
  const stem = m[1].toLowerCase(), area = C.area(r.ent);
  const same = C.entities("light")
    .filter((id) => C.area(id) === area && !Array.isArray(C.hass.states[id]?.attributes?.entity_id))
    .map((id) => [id, String(C.name(id)).match(/^(.*?spot)\s*(\d+)\s*$/i)])
    .filter(([, x]) => x && x[1].toLowerCase() === stem)
    .sort((a, b) => +a[1][2] - +b[1][2])
    .map(([id]) => id);
  if (same.length >= r.ids.length) r.each = r.ids.map((_, k) => same[k]);
}
function lampOptions(r) {
  const room = I.rooms.find((x) => x.id === r.room);
  const all = C.entities("light", (s) => !Array.isArray(s.attributes?.entity_id) || true);
  const inArea = room?.area ? all.filter((id) => C.area(id) === room.area) : [];
  const rest = all.filter((id) => !inArea.includes(id));
  const opt = (id) => `<option value="${esc(id)}"${id === r.ent ? " selected" : ""}>${esc(C.name(id))}</option>`;
  return `<option value=""${r.ent === "" ? " selected" : ""}>${esc(t("Ingen"))}</option><option value="skip"${r.ent === "skip" ? " selected" : ""}>${esc(t("Spring over"))}</option>${inArea.map(opt).join("")}${inArea.length && rest.length ? `<option disabled>──────</option>` : ""}${rest.map(opt).join("")}`;
}
function pLamps() {
  const todo = I.lamps.filter((r) => !r.found), found = I.lamps.filter((r) => r.found);
  const show = I.ltab === "todo" ? todo : found;
  const rname = (id) => I.rooms.find((x) => x.id === id)?.name || "";
  const rows = show
    .map((r) => {
      const sub = r.each ? t("Spot 1–{n} følger hver sit lys", { n: r.ids.length }) : r.found && r.ent && r.ent !== "skip" ? t("I Home Assistant: {name}", { name: C.name(r.ent) }) : r.kind === "spot" && r.ids.length > 1 ? t("Spot 1–{n} følger det samme lys", { n: r.ids.length }) : "";
      return `<div class="m3i-lamp"><span class="m3i-li">${ico(BULB, 20)}</span><div class="m3i-lt"><b>${esc(r.name)} <span>· ${esc(rname(r.room))}</span></b>${sub ? `<small>${esc(sub)}</small>` : ""}</div><select data-c="lamp" data-id="${esc(r.key)}" aria-label="${esc(t("Lyset i Home Assistant for {name}", { name: r.name }))}">${lampOptions(r)}</select><button class="m3i-btn soft sm" data-a="blink" data-id="${esc(r.key)}" ${r.ent && r.ent !== "skip" ? "" : "disabled"}>${esc(t("Blink"))}</button></div>`;
    })
    .join("");
  const dots = (to) =>
    I.lamps
      .map((r) => {
        const L = I.sum.lamps.find((x) => x.id === r.ids[0]);
        if (!L) return "";
        const [x, y] = to(L.p[0], L.p[2]);
        const c = r.ent === "skip" || (r.found === false && r.ent === "" && r.touched) ? "#8A86A0" : r.found || r.ent ? "#34D399" : "#FBBF24";
        return r.ids
          .map((id) => {
            const q = I.sum.lamps.find((x) => x.id === id);
            const [qx, qy] = q ? to(q.p[0], q.p[2]) : [x, y];
            return `<circle cx="${qx.toFixed(1)}" cy="${qy.toFixed(1)}" r="4.5" fill="${c}" stroke="#14122A" stroke-width="1.5"/>`;
          })
          .join("");
      })
      .join("");
  return `<div class="m3i-two"><div class="m3i-pane"><div class="m3i-tabs" role="tablist"><button role="tab" data-a="ltab" data-v="todo" aria-selected="${I.ltab === "todo"}">${esc(t("Skal afklares · {n}", { n: todo.length }))}</button><button role="tab" data-a="ltab" data-v="found" aria-selected="${I.ltab === "found"}">${esc(t("Fundet · {n}", { n: found.length }))}</button></div><div class="m3i-lamps">${rows || `<p class="m3i-empty">${esc(t(I.ltab === "todo" ? "Alle lamper er koblet." : "Ingen lamper er koblet endnu."))}</p>`}</div></div><div class="m3i-pane plan">${plan({ extra: dots })}<p class="m3i-key"><i style="background:#34D399"></i>${esc(t("Fundet"))}<i style="background:#FBBF24"></i>${esc(t("Afklares"))}<i style="background:#8A86A0"></i>${esc(t("Ikke smart"))}</p></div></div>`;
}

/* ---- 4 Indretning */
function pFurn() {
  const H = houseModel(C);
  const ids = [...new Set([...Object.keys(I.furn), ...Object.keys(I.keep)])].filter((id) => I.rooms.some((r) => r.id === id && r.how !== "none"));
  if (!ids.includes(I.froom)) I.froom = ids[0] || null;
  const chips = ids.map((id) => `<button class="m3i-chip${id === I.froom ? " on" : ""}" data-a="froom" data-id="${esc(id)}" aria-pressed="${id === I.froom}">${esc(I.rooms.find((r) => r.id === id)?.name || id)}</button>`).join("");
  const sw = (on, a, id) => `<button class="m3i-sw${on ? " on" : ""}" role="switch" aria-checked="${on}" data-a="${a}" data-id="${esc(id)}"><span></span></button>`;
  const file = Object.entries(I.furn[I.froom] || {})
    .map(([id, on]) => `<div class="m3i-tg"><b>${esc(I.sum.things.find((x) => x.id === id)?.name || id)}</b>${sw(on, "furn", id)}</div>`)
    .join("");
  const hb = Object.entries(I.keep[I.froom] || {})
    .map(([id, on]) => `<div class="m3i-tg"><b>${esc(H.items.find((x) => x.id === id)?.name || id)}</b>${sw(on, "keep", id)}</div>`)
    .join("");
  return `<div class="m3i-two f"><div class="m3i-pane list"><div class="m3i-chips">${chips}</div>${file ? `<h3>${esc(t("Fra filen"))}</h3>${file}` : ""}${hb ? `<h3>${esc(t("Fra Husbyggeren"))}</h3>${hb}` : ""}${file || hb ? "" : `<p class="m3i-empty">${esc(t("Ingen møbler i rummet."))}</p>`}</div><div class="m3i-pane view"><canvas class="m3i-cv" aria-label="${esc(t("Rummet i 3D"))}"></canvas>${turnBtn()}${webglOk() ? "" : `<p class="m3i-empty">${esc(t("Denne enhed kan ikke vise 3D. Rummene tegnes som dukkehus."))}</p>`}</div></div>`;
}

/* ---- 5 Færdig */
function pDone() {
  const rooms = I.rooms.filter((r) => r.how !== "none").length;
  const lamps = I.lamps.filter((r) => r.ent !== "skip").reduce((a, r) => a + r.ids.length, 0);
  const est = rooms * 2.6 * 1048576;
  const admin = !!C.hass.user?.is_admin;
  return `<div class="m3i-two d"><div class="m3i-pane view"><canvas class="m3i-cv" aria-label="${esc(t("Rummet i 3D"))}"></canvas>${turnBtn()}</div><div class="m3i-sum"><div class="m3i-ico ok">${ico(OK, 30, 2.4)}</div><h3 class="m3i-big">${esc(t("Klar til at tage i brug"))}</h3><dl><div><dt>${esc(t("Rum"))}</dt><dd class="num">${rooms}</dd></div><div><dt>${esc(t("Lamper"))}</dt><dd class="num">${lamps}</dd></div><div><dt>${esc(t("Fylder"))}</dt><dd class="num">${esc(t("ca. {n}", { n: fmtMB(est) }))}</dd></div></dl>${admin && I.uploaded ? `<div class="m3i-tg big"><b>${esc(t("Slet originalfilen · {n}", { n: fmtMB(I.size) }))}</b><button class="m3i-sw${I.del ? " on" : ""}" role="switch" aria-checked="${I.del}" data-a="del"><span></span></button></div>` : ""}<p class="m3i-note">${esc(t("Det gamle hus gemmes, så I kan fortryde."))}</p></div></div>`;
}

const TURN = `<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>`;
const turnBtn = () => (webglOk() ? `<button class="m3i-turn" data-a="turn" aria-label="${esc(t("Vend rummet"))}"><span>${ico(TURN, 16, 2.4)}${esc(t("Vend"))}</span></button>` : "");
const previewRoom = () => (I.step === 4 ? I.froom : I.froom || I.rooms.find((r) => r.how !== "none")?.id);

/* ---- the 3D preview (steps 4 and 5): the room built quickly, lit by the panel itself until Færdig */
async function preview() {
  const cv = I.el?.querySelector(".m3i-cv");
  if (!cv || !webglOk() || !I.pool) return;
  const id = previewRoom();
  if (!id) return;
  const key = id + "|" + JSON.stringify(I.keep[id] || {});
  try {
    if (!I.prev || I.prev.key !== key) {
      await loadMine(C);
      const res = await I.pool.run({ op: "build", room: id, opts: buildOpts(id) }, { on: 0 });
      const buf = pack(res.mesh, null);
      I.prev = { key, R: unpack(buf), yaw: bestYaw(res.mesh) };
    }
    if (!I.el || !cv.isConnected) return;
    I.view?.dispose();
    I.view = view3d(cv, I.prev.R, { pad: 1.04, dpr: 2, gain: 1.5 });
    if (!I.view) return;
    const S = I.view.S;
    I.yaw = I.yaw || {};
    S.yaw = I.yaw[id] != null ? I.yaw[id] : (I.prev.yaw * Math.PI) / 2;
    dragTurn(cv, () => I.view, { onEnd: (y) => (I.yaw[id] = y) });
    S.lamps = I.prev.R.lamps.map(() => ({ on: 1, b: 0.85, c: [1, 0.72, 0.46] }));
    S.amb = [0.24, 0.24, 0.28];
    S.item = I.prev.R.items.map((it) => (it.lib ? 1 : I.furn[id]?.[it.id] === false ? 0 : 1));
    I.view.draw();
  } catch (err) {
    console.warn("Hverdagsro: the 3D preview could not be made", err?.message);
  }
}
function buildOpts(roomId) {
  const H = houseModel(C), room = I.rooms.find((r) => r.id === roomId);
  const ents = {}, skip = [];
  for (const r of I.lamps) r.ids.forEach((id, k) => (entAt(r, k) === "skip" ? skip.push(id) : (ents[id] = entAt(r, k))));
  const things = {};
  for (const [id, on] of Object.entries(I.furn[roomId] || {})) if (!on) things[id] = { show: 2 };
  // what the family set up for the room before (Husbyggeren, or prepared before the import): its library pieces,
  // how the room is made (closed sides, tiles, rooms drawn with it, the floor) and the lamps and things moved
  const before = cfg3(C), op = before.opts?.[roomId] || {}, move = {};
  for (const [k, v] of Object.entries(thingsBefore())) {
    const [rid, id] = k.split(":");
    if (rid === roomId && (v.dx || v.dz || v.turn || v.dy)) move[id] = [v.dx || 0, v.dz || 0, v.turn || 0, v.dy || 0];
  }
  for (const [id, v] of Object.entries(before.lamps || {})) if (v.skip && !skip.includes(id)) skip.push(id);
  return {
    rtype: H.rooms.find((r) => r.id === roomId)?.rtype || guessType(room?.name || ""), ents, skipLamps: skip, things, extra: [...extraOf(roomId), ...ownExtra(roomId)],
    shut: op.shut || [], tiles: op.tiles || [], with: op.with || [], floor: op.floor || null, move,
  };
}
/* the library pieces kept from before (Hverdagsro's own, not Husbyggeren's drawing) */
const ownExtra = (roomId) => (cfg3(C).extra?.[roomId] || []).filter((x) => !String(x.id).startsWith("hb-"));
/* Husbyggeren's own furniture kept in a room → library pieces in the 3D room (metres in the file) */
function extraOf(roomId) {
  const H = houseModel(C), room = I.rooms.find((r) => r.id === roomId);
  if (!room?.map) return [];
  const out = [];
  for (const [id, on] of Object.entries(I.keep[roomId] || {})) {
    if (!on) continue;
    const it = H.items.find((x) => x.id === id);
    if (!it) continue;
    const [x, z] = applyMap(room.map, it.x, it.y), sx = Math.abs(room.map.sx), sz = Math.abs(room.map.sz);
    const rot = ((it.rot || 0) * Math.PI) / 180;
    const w = (it.w || 60) * sx, d = (it.h || 60) * sz;
    out.push({ id: "hb-" + it.id, name: it.name || "", fk: it.fk || "chair", x, z, w, d, h: 0.8, turn: rot });
  }
  return out;
}
function applyMap(m, x, y) {
  const q = m.k === 0 ? [x, y] : m.k === 1 ? [y, -x] : m.k === 2 ? [-x, -y] : [-y, x];
  return [q[0] * m.sx + m.ox, q[1] * m.sz + m.oz];
}

/* ---- Færdig: every room made and lit, stored privately, then the house and the 3D house saved together */
async function finish(apply = null) {
  if (I.saving) return;
  const rooms = I.rooms.filter((r) => r.how !== "none");
  I.saving = { room: true, done: 0, total: rooms.length };
  draw();
  const out = {};
  try {
    // the family's own models in the library, for the rooms that hold them (0.42)
    await loadMine(C);
    // a few rooms at a time (one per worker baking): every room at once held all their meshes in memory together,
    // more than a browser tab has for a large house
    const one = async (r) => {
      const opts = buildOpts(r.id);
      const res = await I.pool.run({ op: "build", room: r.id, opts }, { on: 0 });
      const mesh = apply ? apply(r.id, res.mesh) : res.mesh;
      I.drawn[r.id] = { items: mesh.items.map(({ id, n, k, lib, lamp, lo, hi }) => ({ id, n, k, lib, lamp, lo, hi })), map: mesh.map || null };
      // the way round the family left it in the preview, else the best guess
      const mine = I.yaw?.[r.id];
      const yaw = mine != null ? (Math.round(((((mine / (Math.PI / 2)) % 4) + 4) % 4) * 1000) / 1000) % 4 : bestYaw(mesh);
      const baked = await I.pool.run({ op: "bake", mesh, quality: globalThis.__hvM3Quality || QUALITY }, { off: 0 });
      const { rev, bytes } = await put3(C, baked.buf);
      out[r.id] = { rev, yaw, bytes, bv: BUILD_V };
      I.saving.done++;
      draw();
    };
    const todo = [...rooms];
    const lane = async () => {
      while (todo.length) await one(todo.shift());
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(I.pool.n - 1, 2)) }, lane));
    I.saving = { room: false };
    draw();
    const { house, model } = result(out);
    await C.ws("model3d_commit", { house, model3d: model });
    if (I.del && I.uploaded && C.hass.user?.is_admin) await C.hass.fetchWithAuth("/api/hverdagsro/model3d/glb", { method: "DELETE" }).catch(() => null);
    for (const r of Object.values(out)) forgetBin(r.rev);
    const n = Object.keys(out).length;
    closeImport();
    C.toast(t("3D-huset er klar: {n} rum", { n }));
  } catch (err) {
    console.error("Hverdagsro:", err);
    I.saving = null;
    draw();
    C.toast(t("3D-huset kunne ikke gemmes. Prøv igen."));
  }
}
/* the way round a room is first shown: the one with the most windows and tall furniture on the far walls */
function bestYaw(mesh) {
  let best = 0, score = -1;
  for (let y = 0; y < 4; y++) {
    const a = Math.PI * 0.75 + (y * Math.PI) / 2, vx = Math.sin(a), vz = Math.cos(a);
    let s = 0;
    for (const q of mesh.groups) if ((q[2] || q[3]) && q[2] * vx + q[3] * vz >= 0.04) s += q[4] === 1 ? q[1] * 3 : q[4] === 0 ? q[1] * 0.2 : q[1];
    if (s > score) [score, best] = [s, y];
  }
  return best;
}

/* The house as Husbyggeren keeps it after the import: rooms (areas, new rooms, drawn as they are: bare), the
   furniture and lamps of the file (m3: 1, so they are known again) and what the family kept; and the 3D house. */
function result(out) {
  const H = houseModel(C);
  const house = JSON.parse(JSON.stringify(H));
  const done = new Set(Object.keys(out));
  const ents = {};
  for (const r of I.lamps) r.ids.forEach((id, k) => entAt(r, k) !== "skip" && (ents[id] = entAt(r, k)));
  const coupled = new Set(Object.values(ents).filter(Boolean));
  // rooms: areas chosen, new ones added; the imported ones are drawn as they are (not filled in)
  for (const r of I.rooms) {
    let hr = house.rooms.find((x) => x.id === r.id);
    if (!hr && r.how === "new" && done.has(r.id)) {
      hr = { id: r.id, name: r.name, rtype: guessType(r.name), pts: r.pts.map((p) => toPlan(r, p[0], p[1]).map((v) => Math.round(v))), m3: 1 };
      house.rooms.push(hr);
    }
    if (!hr) continue;
    if (r.area) hr.area = r.area;
    if (done.has(r.id)) hr.bare = true;
  }
  const roomPts = (id) => house.rooms.find((x) => x.id === id)?.pts;
  // what was there from an earlier import goes; Husbyggeren's own furniture stays where the family kept it
  house.items = house.items.filter((it) => {
    if (it.m3) return false;
    if (it.type === "furn") {
      for (const id of done) if (I.keep[id] && id in I.keep[id] && it.id in I.keep[id]) return I.keep[id][it.id];
      return true;
    }
    // a lamp of Husbyggeren now in the file (its light follows a lamp of the file) goes
    if (it.type === "light" && it.ent && coupled.has(it.ent)) {
      const at = [...done].find((id) => roomPts(id) && inPlan(it.x, it.y, roomPts(id)));
      return !at;
    }
    return true;
  });
  const byId = new Map(I.rooms.map((r) => [r.id, r]));
  const before0 = cfg3(C);
  const shown = { things: thingsBefore(), extra: before0.extra || {} };
  for (const [rid, set] of Object.entries(I.furn)) for (const [id, on] of Object.entries(set)) if (!on) shown.things[`${rid}:${id}`] = { show: 2 };
  for (const id of done) {
    // the room as it was made: the file's furniture and the library's pieces, as Husbyggeren furniture
    const d = I.drawn[id] && drawingOf(id, I.drawn[id], shown);
    if (d) {
      house.items.push(...d.furn);
      continue;
    }
    for (const th of I.sum.things) {
      if (th.room !== id || I.furn[th.room]?.[th.id] === false) continue;
      const r = byId.get(th.room), [x, y] = toPlan(r, ...cen(th));
      const sx = r.map ? Math.abs(1 / r.map.sx) : 60, sz = r.map ? Math.abs(1 / r.map.sz) : 60;
      const w = Math.max(8, (th.hi[0] - th.lo[0]) * sx), d2 = Math.max(8, (th.hi[2] - th.lo[2]) * sz);
      const turned = r.map && r.map.k % 2;
      house.items.push({ type: "furn", fk: FK[th.kind] || "sideboard", id: "m3-" + th.id, name: th.name, x: Math.round(x), y: Math.round(y), w: Math.round(turned ? d2 : w), h: Math.round(turned ? w : d2), rot: 0, ent: "", m3: 1, m3r: id });
    }
  }
  for (const L of I.sum.lamps) {
    if (!done.has(L.room) || ents[L.id] === undefined) continue;
    const r = byId.get(L.room), [x, y] = toPlan(r, L.p[0], L.p[2]);
    const lk = LIGHTK[L.kind] ? L.kind : "pendant";
    house.items.push({ type: "light", lk, id: "m3-" + L.id, name: L.name, x: Math.round(x), y: Math.round(y), w: 27, h: 27, rot: 0, ent: ents[L.id] || "", m3: 1 });
  }
  const before = cfg3(C);
  const model = { file: { size: I.size, at: new Date().toISOString().slice(0, 19), kept: !!(I.uploaded && !I.del), ...(I.fromDrawing ? { drawn: true } : {}) }, rooms: out, things: {}, extra: {}, lamps: {} };
  for (const [id, e] of Object.entries(ents)) model.lamps[id] = { ent: e || "" };
  // hidden here; what else the family set for it (an entity it follows) stays
  for (const [rid, set] of Object.entries(I.furn)) for (const [id, on] of Object.entries(set)) if (!on && done.has(rid)) model.things[`${rid}:${id}`] = { ...(thingsBefore()[`${rid}:${id}`] || {}), show: 2 };
  for (const id of done) {
    const ex = [...extraOf(id), ...ownExtra(id)];
    if (ex.length) model.extra[id] = ex.map((x) => ({ ...x, h: x.h || 0.8 }));
  }
  if (before.opts) model.opts = JSON.parse(JSON.stringify(before.opts));
  if (before.mine) model.mine = JSON.parse(JSON.stringify(before.mine));
  for (const [id, v] of Object.entries(before.lamps || {})) if (v.skip && !(id in model.lamps)) model.lamps[id] = { ent: "", skip: true };
  // the family's own corrections from before (a new file): kept where the thing is still there
  for (const [k, v] of Object.entries(thingsBefore())) if (!(k in model.things) && done.has(k.split(":")[0])) model.things[k] = v;
  return { house, model };
}
/* the file's kinds → Husbyggeren's furniture (the SVG doll's house draws these) */
const FK = { sofa: "sofa", bed: "bed2", office: "ochair", arm: "arm", stool: "stool", chair: "chair", desk: "desk", coffee: "coffee", tv: "tvbench", screen: "desk", pc: "desk", table: "table", shelf: "shelf", rug: "rug", curtain: "wshelf", tub: "tub", shower: "shower", toilet: "toilet", tap: "sink", sink: "sink", oven: "ovenc", fridge: "fridgec", washer: "wm", plant: "plant", cabinet: "sideboard", thing: "sideboard" };

/* ------------------------------------------------------------------ a new file: only the changes */
function diffOf() {
  const H = houseModel(C);
  const old = H.items.filter((i) => i.m3);
  const byRoom = new Map(I.rooms.map((r) => [r.id, r]));
  const fresh = [
    ...I.sum.things.filter((x) => x.room).map((x) => ({ kind: "furn", id: x.id, name: x.name, room: x.room, p: toPlan(byRoom.get(x.room), ...cen(x)) })),
    ...I.sum.lamps.filter((x) => x.room).map((x) => ({ kind: "light", id: x.id, name: x.name, room: x.room, p: toPlan(byRoom.get(x.room), x.p[0], x.p[2]) })),
  ];
  const roomOf = (x, y) => H.rooms.find((r) => r.pts && inPlan(x, y, r.pts))?.id || "";
  const used = new Set(), out = [];
  for (const f of fresh) {
    let best = null;
    for (const o of old) {
      if (used.has(o.id) || o.type !== f.kind || o.name !== f.name) continue;
      const d = Math.hypot(o.x - f.p[0], o.y - f.p[1]);
      if (d < 360 && (!best || d < best[0])) best = [d, o];
    }
    if (!best) out.push({ ch: "new", ...f, on: true, ent: "" });
    else {
      used.add(best[1].id);
      const from = roomOf(best[1].x, best[1].y);
      if (best[0] > 15 || from !== f.room) out.push({ ch: "moved", ...f, from, at: [best[1].x, best[1].y], old: best[1].id, on: true });
      f.old = best[1].id;
    }
  }
  for (const o of old) if (!used.has(o.id)) out.push({ ch: "gone", kind: o.type, id: o.id, name: o.name, room: roomOf(o.x, o.y), p: [o.x, o.y], on: true });
  I.fresh = fresh;
  return out;
}
function pDiff() {
  const rname = (id) => I.rooms.find((r) => r.id === id)?.name || houseModel(C).rooms.find((r) => r.id === id)?.name || "";
  const sw = (d, i) => `<button class="m3i-sw${d.on ? " on" : ""}" role="switch" aria-checked="${d.on}" data-a="dtg" data-i="${i}"><span></span></button>`;
  const group = (ch, label, col) => {
    const rows = I.diff.map((d, i) => [d, i]).filter(([d]) => d.ch === ch);
    if (!rows.length) return "";
    return `<h3>${esc(t(label))}</h3>${rows
      .map(([d, i]) => {
        const sub = ch === "moved" && d.from && d.from !== d.room ? t("Fra {a} til {b}", { a: rname(d.from), b: rname(d.room) }) : rname(d.room);
        const sel = ch === "new" && d.kind === "light" ? `<select data-c="dent" data-i="${i}" aria-label="${esc(t("Lyset i Home Assistant for {name}", { name: d.name }))}">${lampOptions({ room: d.room, ent: d.ent })}</select>` : "";
        return `<div class="m3i-dr"><i style="background:${col}"></i><div class="m3i-lt"><b>${esc(d.name)}</b><small>${esc(sub)}</small></div>${sel}${sw(d, i)}</div>`;
      })
      .join("")}`;
  };
  const n = I.diff.length;
  const dots = (to) =>
    I.diff
      .map((d) => {
        const r = I.rooms.find((x) => x.id === d.room);
        const pt = (p) => {
          // plan px → the file's metres for the drawing
          const m = r?.map;
          return m ? applyMap(m, p[0], p[1]) : [p[0] / 60 + I.org[0], p[1] / 60 + I.org[1]];
        };
        const [x, y] = to(...pt(d.p)), col = d.ch === "new" ? "#34D399" : d.ch === "moved" ? "#7FB2FF" : "#F87171";
        const line = d.ch === "moved" && d.at ? (() => {
          const [ax, ay] = to(...pt(d.at));
          return `<path d="M${ax.toFixed(1)} ${ay.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}" stroke="${col}" stroke-width="1.6" stroke-dasharray="4 3" fill="none"/><circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="4" fill="none" stroke="${col}" stroke-dasharray="2 2"/>`;
        })() : "";
        return `${line}<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${col}" stroke="#14122A" stroke-width="1.5"/>`;
      })
      .join("");
  return `<div class="m3i-two u"><div class="m3i-pane list"><h2 class="m3i-big">${esc(n ? t("{n} ændringer i den nye fil", { n }) : t("Ingen ændringer i den nye fil"))}</h2>${group("new", "Nyt", "#34D399")}${group("moved", "Flyttet", "#7FB2FF")}${group("gone", "Væk", "#F87171")}</div><div class="m3i-pane plan">${plan({ names: true, extra: dots })}</div></div>`;
}
async function update() {
  // the family's choices: a new thing not wanted is hidden, a move not wanted is moved back, a lamp gets its light
  const H = houseModel(C), before = cfg3(C);
  const want = new Map(I.diff.map((d) => [d.id, d]));
  // the old id → the new: couplings and corrections follow the thing
  const renamed = {};
  for (const f of I.fresh) if (f.old) renamed[f.old.replace(/^m3-/, "")] = f.id;
  I.renamed = renamed;
  for (const r of I.lamps) {
    const got = r.ids.map((id) => {
      const oldId = Object.keys(renamed).find((k) => renamed[k] === id);
      return oldId != null ? before.lamps?.[oldId]?.ent : want.get(id)?.ent;
    });
    const e = got.find((x) => x != null);
    if (e != null) (r.ent = e), (r.found = true);
    // spots that had a light each keep them
    if (r.ids.length > 1 && got.every((x) => x != null) && new Set(got).size > 1) r.each = got;
  }
  for (const d of I.diff) if (d.ch === "new" && !d.on && d.kind === "furn") (I.furn[d.room] = I.furn[d.room] || {})[d.id] = false;
  const back = {};
  for (const d of I.diff)
    if (d.ch === "moved" && !d.on && d.at && d.room === d.from) {
      const r = I.rooms.find((x) => x.id === d.room);
      if (!r?.map) continue;
      const a = applyMap(r.map, d.at[0], d.at[1]), b = applyMap(r.map, d.p[0], d.p[1]);
      (back[d.room] = back[d.room] || {})[d.id] = [a[0] - b[0], a[1] - b[1], 0];
    }
  // what the family kept of Husbyggeren's own (extra) stays as it was
  I.keep = {};
  const ex = before.extra || {};
  await finish((roomId, mesh) => {
    const mv = {};
    mesh.items.forEach((it, i) => {
      const b = back[roomId]?.[it.id];
      if (b) mv[i] = b;
      // (the family's own moves are made with the room: buildOpts)
    });
    // (the library's pieces are already in the room: buildOpts)
    void ex;
    return Object.keys(mv).length ? editMesh(mesh, { move: mv }, libraryMesh) : mesh;
  });
  void H;
}

/* ------------------------------------------------------------------ events */
function onClick(e) {
  const b = e.target.closest("[data-a]");
  if (!b || b.disabled) return;
  const a = b.dataset.a, id = b.dataset.id;
  if (a === "close") return I.saving ? null : closeImport();
  if (a === "choose") return I.el.querySelector(".m3i-file")?.click() || chooser();
  if (a === "stop") {
    I.pool?.stop();
    Object.assign(I, { busy: false, sum: null });
    return draw();
  }
  if (a === "help") return help();
  if (a === "next") {
    if (I.step < 5) I.step++;
    return draw();
  }
  if (a === "back") {
    if (I.step > 1) I.step--;
    return draw();
  }
  if (a === "finish") return finish();
  if (a === "update") return update();
  if (a === "room") {
    I.sel = id;
    return draw();
  }
  if (a === "ltab") {
    I.ltab = b.dataset.v;
    return draw();
  }
  if (a === "blink") {
    const r = I.lamps.find((x) => x.key === id);
    if (r?.ent && r.ent !== "skip") C.call("light", "turn_on", { entity_id: r.ent, flash: "short" });
    return;
  }
  if (a === "turn") {
    const id = previewRoom();
    if (!I.view || !id) return;
    I.yaw = I.yaw || {};
    // a quarter round from where it is
    const q = Math.round(I.view.S.yaw / (Math.PI / 2)) + 1;
    I.yaw[id] = (q * Math.PI) / 2;
    I.view.S.yaw = I.yaw[id];
    I.view.draw();
    return;
  }
  if (a === "froom") {
    I.froom = id;
    I.prev = null;
    return draw();
  }
  if (a === "furn") {
    I.furn[I.froom][id] = !I.furn[I.froom][id];
    return draw();
  }
  if (a === "keep") {
    I.keep[I.froom][id] = !I.keep[I.froom][id];
    return draw();
  }
  if (a === "del") {
    I.del = !I.del;
    return draw();
  }
  if (a === "dtg") {
    const d = I.diff[+b.dataset.i];
    d.on = !d.on;
    return draw();
  }
}
function chooser() {
  const inp = document.createElement("input");
  inp.type = "file";
  inp.accept = ".glb,model/gltf-binary";
  inp.onchange = () => inp.files?.[0] && pickFor(inp.files[0]);
  inp.click();
}
async function pickFor(file) {
  await pick(file);
  if (I.mode === "update" && I.sum) {
    I.diff = diffOf();
    I.step = 2;
    draw();
  }
}
function onChange(e) {
  const el = e.target;
  if (el.classList.contains("m3i-file")) {
    if (el.files?.[0]) pickFor(el.files[0]);
    return;
  }
  const c = el.dataset.c;
  if (c === "area") {
    const r = I.rooms.find((x) => x.id === el.dataset.id);
    if (r) {
      r.area = el.value;
      if (!r.hb && el.value) r.name = areaName(el.value);
    }
    return draw();
  }
  if (c === "lamp") {
    const r = I.lamps.find((x) => x.key === el.dataset.id);
    if (r) {
      r.ent = el.value;
      r.touched = true;
      spread(r);
    }
    return draw();
  }
  if (c === "dent") {
    I.diff[+el.dataset.i].ent = el.value;
    return;
  }
}
function help() {
  C.sheet(
    `<div class="sheet-h"><h2>${esc(t("Importér 3D-hus"))}</h2><button class="btn soft" data-close>${esc(t("Luk"))}</button></div><div class="m3i-help"><p>${esc(t("Eksportér huset fra jeres 3D-program som .glb (glTF 2) med vægge, døre, vinduer, møbler og lamper. Navne på lamper og møbler hjælper Hverdagsro med at finde dem."))}</p><p>${esc(t("Filen bliver på jeres egen Home Assistant og kan kun hentes af voksne, der er logget ind. Rummene laves her i browseren; det tager et par minutter."))}</p><p>${esc(t("I kan altid rette møbler og lamper bagefter i Husbyggeren, og hente en ny fil, når huset ændrer sig."))}</p></div>`,
  );
}

/* The import reads the whole 3D file in the browser: too much for a phone or tablet (it crashes the tab), so it is a
   computer's job – one with a mouse or trackpad, not a phone's browser. */
export const onComputer = () => {
  try {
    return matchMedia("(any-pointer: fine)").matches && !/iPhone|iPod|Android.+Mobile/i.test(navigator.userAgent || "");
  } catch (err) {
    return true;
  }
};

/* ------------------------------------------------------------------ Indstillinger › Hjemmet */
const RB = { busy: false, txt: "" };
export const card = own("m3import", (ctx) => {
  if (!ctx.isParent || !ctx.on("house")) return "";
  C = ctx;
  const c = cfg3(ctx), n = Object.keys(c.rooms || {}).length;
  const redo = onComputer() && c.file?.kept && (RB.busy || stale3(ctx).length > 0);
  const drawnRooms = (houseModel(ctx).rooms || []).filter((r) => Array.isArray(r.pts) && r.pts.length >= 3).length;
  const fromDrawing = !!c.file?.drawn;
  const status = n ? t("{n} rum i 3D", { n }) + (fromDrawing ? " · " + t("bygget fra tegningen") : c.file?.kept ? " · " + t("originalen gemt ({n})", { n: fmtMB(c.file.size || 0) }) : "") : t("Intet 3D-hus – rummene tegnes som dukkehus");
  // 0.53: a house drawn in Husbyggeren can be made into 3D without a file of its own
  const drawBtn = onComputer() && drawnRooms && (!n || fromDrawing) ? `<button class="btn${n ? " soft" : ""}" data-act="m3-drawn">${esc(t(n ? "Byg igen fra tegningen" : "Byg 3D fra tegningen"))}</button>` : "";
  return `<section class="card m3-card" data-st="hjemmet" id="hus3d"><div class="card-head"><h2>${esc(t("3D-hus"))}</h2><span class="meta">.glb</span></div>
    <p class="t-sub" style="margin:-6px 0 12px">${esc(t("Jeres eget 3D-hus: hvert rum i 3D med jeres møbler og lamper."))}</p>
    <p class="hb-stat num">${esc(status)}</p>
    ${onComputer() ? "" : `<p class="m3-pc" role="note">${esc(t("Import og ret 3D-huset på en computer – filen er for stor til en telefon."))}</p>`}
    ${redo ? `<p class="m3-redo" role="status">${esc(RB.txt || t("Rummene kan bygges bedre: væggene mod jer fjernes helt."))}</p>` : ""}
    <div class="hb-acts">
      ${drawBtn}
      ${redo ? `<button class="btn" data-act="m3-rebuild" ${RB.busy ? "disabled" : ""}>${esc(t(RB.busy ? "Bygger …" : "Byg rummene igen"))}</button>` : ""}
      ${onComputer() && n && c.file?.kept ? `<button class="btn${redo ? " soft" : ""}" data-act="m3-import" data-k="edit">${esc(t("Ret 3D-huset"))}</button>` : ""}
      ${onComputer() ? `<button class="btn${(n && c.file?.kept) || drawBtn ? " soft" : ""}" data-act="m3-import" data-k="${n && !fromDrawing ? "update" : "new"}">${esc(t(n && !fromDrawing ? "Hent ny fil" : "Importér 3D-hus"))}</button>` : ""}
      ${onComputer() && n ? `<button class="btn soft" data-act="m3-import" data-k="new">${esc(t("Importér forfra"))}</button>` : ""}
      ${ctx.data?.model3d_undo ? `<button class="btn soft" data-act="m3-undo">${esc(t("Fortryd sidste import"))}</button>` : ""}
      ${n ? `<button class="btn soft" data-act="m3-clear">${esc(t("Fjern 3D-huset"))}</button>` : ""}
    </div></section>`;
});

const acts = {
  "m3-rebuild": async (el, ev, ctx) => {
    if (RB.busy) return;
    const ids = stale3(ctx);
    if (!ids.length) return;
    Object.assign(RB, { busy: true, txt: "" });
    ctx._busy = true;
    ctx.render(true);
    const step = (s) => {
      RB.txt = s.txt;
      const p = ctx.root.querySelector(".m3-redo");
      if (p) p.textContent = s.txt;
    };
    try {
      const n = await rebuildRooms(ctx, ids, step);
      ctx.toast(t("{n} rum er bygget igen.", { n }));
    } catch (err) {
      console.error("Hverdagsro:", err);
      ctx.toast(t(err?.code === "nofile" ? "Den gemte 3D-fil kunne ikke hentes. Vælg filen igen." : "Rummene kunne ikke bygges. Prøv igen."));
    }
    Object.assign(RB, { busy: false, txt: "" });
    ctx._busy = false;
    ctx.render(true);
  },
  "m3-import": (el, ev, ctx) => (onComputer() ? openImport(ctx, ["update", "edit"].includes(el.dataset.k) ? el.dataset.k : "new") : ctx.toast(t("Import og ret 3D-huset på en computer – filen er for stor til en telefon."))),
  "m3-drawn": (el, ev, ctx) => (onComputer() ? openDrawn(ctx) : ctx.toast(t("Import og ret 3D-huset på en computer – filen er for stor til en telefon."))),
  "m3-undo": async (el, ev, ctx) => {
    try {
      await ctx.ws("model3d_undo", {});
      ctx.toast(ctx.t("Huset er som før sidste import."));
    } catch (err) {
      ctx.toast(ctx.t("Det kunne ikke fortrydes."));
    }
  },
  "m3-clear": async (el, ev, ctx) => {
    if (!confirm(ctx.t("Fjern 3D-huset? Rummene tegnes som dukkehus igen. Møbler og lamper i Husbyggeren bliver."))) return;
    try {
      await ctx.ws("model3d_undo", { clear: true });
      ctx.toast(ctx.t("3D-huset er fjernet."));
    } catch (err) {
      ctx.toast(ctx.t("Det kunne ikke fjernes."));
    }
  },
};

const css = `
.m3-rbpill { position: fixed; z-index: 60; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); max-width: calc(100% - 32px); box-sizing: border-box; padding: 10px 16px; border-radius: 22px; background: #221F33; color: #F1EFFA; font-size: 13px; font-weight: 700; box-shadow: 0 10px 30px -10px rgba(0,0,0,.6); pointer-events: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3-redo { margin: 0 0 12px; padding: 10px 12px; border-radius: 12px; background: rgba(124,108,255,.14); border: 1px solid rgba(124,108,255,.45); font-size: 13px; font-weight: 600; line-height: 1.4; }
.m3-pc { margin: 0 0 12px; padding: 10px 12px; border-radius: 12px; background: rgba(251,191,36,.14); border: 1px solid rgba(251,191,36,.45); color: inherit; font-size: 13px; font-weight: 600; line-height: 1.4; }
.m3i { position: fixed; inset: 0; z-index: 70; display: flex; flex-direction: column; background: #0F0E19; color: #F1EFFA; font-family: var(--font-body, Inter, system-ui, sans-serif); }
.m3i-h { flex: none; height: 72px; padding: env(safe-area-inset-top, 0px) 24px 0; display: flex; align-items: center; gap: 14px; border-bottom: 1px solid rgba(255,255,255,.08); box-sizing: content-box; }
.m3i-h h2 { margin: 0; font-size: 21px; font-weight: 800; white-space: nowrap; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.m3i-x, .m3i-q { width: 44px; height: 44px; flex: none; border: 0; border-radius: 50%; background: #1C1A2B; color: #F1EFFA; display: grid; place-items: center; font: inherit; font-weight: 800; font-size: 16px; cursor: pointer; }
.m3i-steps { display: flex; align-items: center; gap: 10px; list-style: none; margin: 0; padding: 0; }
.m3i-steps li { display: flex; align-items: center; gap: 8px; color: #A7A3BD; font-size: 14px; }
.m3i-steps li + li::before { content: ""; width: 20px; height: 2px; border-radius: 1px; background: #3A3553; margin-right: 2px; }
.m3i-steps li span { width: 24px; height: 24px; border-radius: 12px; display: grid; place-items: center; background: #2A2740; color: #F1EFFA; font-size: 12px; font-weight: 800; }
.m3i-steps li.on span { background: #6E4AFF; }
.m3i-steps li.done span { background: #34D399; color: #0F0E19; }
.m3i-steps li.on b { color: #F1EFFA; }
.m3i:not(.wide) .m3i-steps li:not(.on) b { display: none; }
.m3i:not(.wide) .m3i-steps li + li::before { width: 8px; }
.m3i:not(.wide) .m3i-h { padding: env(safe-area-inset-top, 0px) 12px 0; gap: 8px; }
.m3i:not(.wide) .m3i-h h2 { font-size: 18px; }
.m3i-b { flex: 1; min-height: 0; overflow: auto; padding: 20px 24px; box-sizing: border-box; }
.m3i-f { flex: none; padding: 12px 24px calc(12px + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; gap: 12px; border-top: 1px solid rgba(255,255,255,.08); }
.m3i-f p { flex: 1; margin: 0; color: #A7A3BD; font-size: 14px; font-weight: 600; min-width: 0; }
.m3i-btn { height: 48px; padding: 0 20px; border: 0; border-radius: 16px; font: inherit; font-size: 15px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; color: #F1EFFA; background: #24213A; }
.m3i-btn.go { background: #6E4AFF; }
.m3i-btn.sm { height: 44px; padding: 0 14px; border-radius: 14px; font-size: 14px; }
.m3i-btn[disabled] { opacity: .45; cursor: default; }
.m3i-btn:focus-visible, .m3i-x:focus-visible, .m3i-q:focus-visible, .m3i-room:focus-visible, .m3i-sw:focus-visible, .m3i-chip:focus-visible, .m3i-tabs button:focus-visible { outline: 2px solid #2CC4B8; outline-offset: 2px; }
.m3i-one { max-width: 640px; margin: 0 auto; padding-top: min(14vh, 110px); }
.m3i-drop { border: 2px dashed #3A3553; border-radius: 24px; min-height: 340px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 28px; box-sizing: border-box; text-align: center; background: #15131F; }
.m3i-drop.over { border-color: #9B83FF; background: #1C1838; }
.m3i-drop.bad { border-color: #6B3A44; }
.m3i-ico { width: 92px; height: 92px; border-radius: 24px; display: grid; place-items: center; background: #2B2550; color: #9B83FF; }
.m3i-ico.ok { background: #183A33; color: #34D399; width: 64px; height: 64px; border-radius: 32px; }
.m3i-ico.bad { background: #3A1E26; color: #F87171; }
.m3i-big { font-size: 22px; font-weight: 800; margin: 0; }
.m3i-bar { width: min(420px, 80%); height: 10px; border-radius: 5px; background: #2A2740; overflow: hidden; }
.m3i-bar i { display: block; height: 100%; border-radius: 5px; background: linear-gradient(90deg, #6E4AFF, #2CC4B8); }
.m3i-pct { color: #A7A3BD; font-weight: 700; }
.m3i-facts { list-style: none; margin: 0; padding: 0; display: flex; gap: 18px; flex-wrap: wrap; justify-content: center; color: #C9C5DC; font-weight: 700; }
.m3i-why { margin: 0; color: #FCA5A5; font-weight: 600; max-width: 420px; }
.m3i-lock { display: flex; align-items: center; justify-content: center; gap: 8px; color: #C9C5DC; font-size: 15px; font-weight: 600; margin: 18px 0 0; }
.m3i-lock svg { color: #34D399; }
.m3i-two { display: grid; grid-template-columns: 1fr; gap: 20px; height: 100%; }
.m3i.wide .m3i-two { grid-template-columns: 1fr 1fr; }
.m3i.wide .m3i-two.f { grid-template-columns: 380px 1fr; }
.m3i.wide .m3i-two.d { grid-template-columns: 1fr 420px; }
.m3i-pane { min-height: 0; display: flex; flex-direction: column; gap: 10px; }
.m3i-pane.plan, .m3i-pane.view { border-radius: 24px; background: #15223A; padding: 12px; box-sizing: border-box; min-height: 300px; position: relative; }
.m3i-pane.view { background: #121A33; padding: 0; overflow: hidden; }
.m3i-two.d .m3i-pane.view { background: #221C3E; }
.m3i-pane.list { overflow: auto; }
.m3i-plan { width: 100%; height: 100%; flex: 1; min-height: 260px; }
.m3i-pr polygon { fill: #1E2B4D; stroke: #E9EEF8; stroke-width: 1.6; vector-effect: non-scaling-stroke; }
.m3i-pr.warn polygon { fill: #4A4024; }
.m3i-pr.sel polygon { fill: #6E4AFF; }
.m3i-pr[data-a] { cursor: pointer; }
.m3i-pr text { fill: #F1EFFA; font-size: 4.2px; font-weight: 700; text-anchor: middle; }
.m3i-rooms { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; }
.m3i-room { height: 52px; padding: 0 14px; border: 0; border-radius: 14px; background: transparent; color: #F1EFFA; display: flex; align-items: center; gap: 12px; font: inherit; font-size: 15px; text-align: left; cursor: pointer; }
.m3i-room b { flex: 1; min-width: 0; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3i-room .num { color: #A7A3BD; font-size: 13px; }
.m3i-room.on { background: #2B2550; }
.m3i-room .ok { color: #34D399; display: grid; }
.m3i-room .warn { color: #FBBF24; display: grid; }
.m3i-det { margin-top: auto; border-radius: 20px; background: #1C1A2B; padding: 14px 16px; }
.m3i-dh { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.m3i-dh b { flex: 1; font-size: 18px; font-weight: 800; }
.m3i-dh label { display: flex; align-items: center; gap: 12px; color: #A7A3BD; font-weight: 600; }
.m3i select { height: 44px; min-width: 150px; max-width: 220px; border-radius: 12px; border: 1px solid rgba(255,255,255,.1); background: #24213A; color: #F1EFFA; font: inherit; font-weight: 700; padding: 0 12px; }
.m3i-det p { margin: 10px 0 0; font-weight: 600; color: #C9C5DC; }
.m3i-det p.warn { color: #FBBF24; }
.m3i-tabs { display: grid; grid-template-columns: 1fr 1fr; border-radius: 18px; background: #1C1A2B; padding: 4px; }
.m3i-tabs button { height: 44px; border: 0; border-radius: 14px; background: transparent; color: #A7A3BD; font: inherit; font-weight: 800; cursor: pointer; }
.m3i-tabs button[aria-selected="true"] { background: #0F0E19; color: #F1EFFA; }
.m3i-lamps { overflow: auto; display: flex; flex-direction: column; gap: 6px; }
.m3i-lamp, .m3i-dr { min-height: 56px; border-radius: 14px; background: #1C1A2B; padding: 6px 8px 6px 14px; display: flex; align-items: center; gap: 12px; }
.m3i-li { color: #FBBF24; display: grid; }
.m3i-lt { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.m3i-lt b { font-size: 15px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3i-lt b span { color: #C9C5DC; font-weight: 600; }
.m3i-lt small { color: #A7A3BD; font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3i-key { margin: 0; display: flex; align-items: center; gap: 6px 14px; flex-wrap: wrap; font-size: 13px; font-weight: 700; }
.m3i-key i { width: 9px; height: 9px; border-radius: 5px; display: inline-block; margin-right: -8px; }
.m3i-chips { display: flex; gap: 8px; flex-wrap: wrap; }
.m3i-chip { height: 44px; padding: 0 16px; border: 0; border-radius: 22px; background: #24213A; color: #F1EFFA; font: inherit; font-weight: 800; cursor: pointer; }
.m3i-chip.on { background: #6E4AFF; }
.m3i h3 { margin: 10px 0 2px; font-size: 15px; color: #C9C5DC; }
.m3i h3.m3i-big, .m3i h2.m3i-big { font-size: 30px; line-height: 1.15; color: #F1EFFA; margin: 6px 0 4px; letter-spacing: -.01em; }
.m3i-two.u h2.m3i-big { font-size: 24px; margin: 0 0 6px; }
.m3i-tg { min-height: 48px; border-radius: 12px; background: #1C1A2B; padding: 0 8px 0 14px; display: flex; align-items: center; gap: 10px; }
.m3i-tg b { flex: 1; min-width: 0; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3i-tg.big { margin-top: 14px; }
.m3i-sw { width: 52px; height: 44px; border: 0; padding: 0; background: transparent; display: grid; place-items: center; cursor: pointer; flex: none; }
.m3i-sw span { width: 44px; height: 26px; border-radius: 13px; background: #3A3553; position: relative; transition: background .15s; }
.m3i-sw span::after { content: ""; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 10px; background: #fff; transition: transform .15s; }
.m3i-sw.on span { background: #6E4AFF; }
.m3i-sw.on span::after { transform: translateX(18px); }
.m3i-cv { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: pan-y; }
.m3i-turn { position: absolute; left: 12px; bottom: 12px; height: 44px; padding: 0; border: 0; background: transparent; color: #fff; cursor: pointer; z-index: 2; }
.m3i-turn > span { height: 34px; padding: 0 14px 0 11px; border-radius: 17px; background: rgba(15,12,32,.72); display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 800; }
.m3i-turn:focus-visible > span { outline: 2px solid #2CC4B8; outline-offset: 1px; }
.m3i-sum { display: flex; flex-direction: column; justify-content: center; gap: 12px; }
.m3i-sum dl { margin: 6px 0 0; border-radius: 18px; background: #1C1A2B; padding: 4px 16px; }
.m3i-sum dl div { display: flex; justify-content: space-between; padding: 14px 0; font-weight: 700; }
.m3i-sum dl div + div { border-top: 1px solid rgba(255,255,255,.07); }
.m3i-sum dd { margin: 0; color: #C9C5DC; }
.m3i-note { margin: 0; color: #C9C5DC; font-weight: 600; }
.m3i-empty { color: #A7A3BD; font-weight: 600; }
.m3i-pane.view .m3i-empty { position: absolute; inset: auto 16px 16px; }
.m3i-dr i { width: 10px; height: 10px; border-radius: 5px; flex: none; }
.m3i-help p { line-height: 1.5; }
.m3i:not(.wide) .m3i-b { padding: 14px 12px; }
.m3i:not(.wide) .m3i-h { flex-wrap: wrap; height: auto; min-height: 60px; row-gap: 6px; padding-bottom: 10px; }
.m3i:not(.wide) .m3i-steps { order: 3; width: 100%; justify-content: center; }
.m3i:not(.wide) .m3i-two { height: auto; }
.m3i:not(.wide) .m3i-lamps, .m3i:not(.wide) .m3i-pane.list { overflow: visible; }
.m3i:not(.wide) .m3i-lt { flex-basis: calc(100% - 44px); }
.m3i:not(.wide) .m3i-two.d .m3i-pane.view { min-height: 300px; }
.m3i:not(.wide) .m3i-rooms { grid-template-columns: 1fr; }
.m3i:not(.wide) .m3i-pane.plan, .m3i:not(.wide) .m3i-pane.view { min-height: 260px; }
.m3i:not(.wide) .m3i-f { padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px)); gap: 8px; }
.m3i:not(.wide) .m3i-f p { font-size: 12.5px; }
.m3i:not(.wide) .m3i-btn { padding: 0 14px; }
.m3i:not(.wide) .m3i-lamp { flex-wrap: wrap; }
.m3i:not(.wide) .m3i-lamp select { flex: 1; }
`;

const en = {
  "Ret 3D-huset": "Change the 3D house",
  "Spot 1–{n} følger hver sit lys": "Spot 1–{n} each follow their own light",
  "Import og ret 3D-huset på en computer – filen er for stor til en telefon.": "Import and change the 3D house on a computer – the file is too big for a phone.",
  "Henter 3D-filen …": "Fetching the 3D file …",
  "Rummene kan bygges bedre: væggene mod jer fjernes helt.": "The rooms can be built better: the walls towards you are removed completely.",
  "Byg rummene igen": "Build the rooms again", "Bygger …": "Building …", "{n} rum er bygget igen.": "{n} rooms built again.",
  "Rummene kunne ikke bygges. Prøv igen.": "The rooms could not be built. Try again.", "3D-huset bygges om": "The 3D house is being rebuilt",
  "Den gemte 3D-fil kunne ikke hentes. Vælg filen igen.": "The kept 3D file could not be fetched. Choose the file again.",
  "Byg 3D fra tegningen": "Build 3D from the drawing", "Byg igen fra tegningen": "Build again from the drawing", "bygget fra tegningen": "built from the drawing",
  "Importér 3D-hus": "Import 3D house", "Opdatér 3D-hus": "Update 3D house", "Hent ny fil": "Get a new file", Tilbage: "Back", Hjælp: "Help",
  Fil: "File", Rum: "Rooms", Lamper: "Lamps", Indretning: "Furnishing", Færdig: "Done", Næste: "Next", Annullér: "Cancel", "Opdatér huset": "Update the house",
  "Resten er uændret. Koblinger og egne rettelser bliver.": "The rest is unchanged. Couplings and your own corrections stay.",
  "Intet ændres, før I trykker Færdig.": "Nothing changes until you press Done.",
  "Lyset regnes ud: {n} af {m} rum …": "Working out the light: {n} of {m} rooms …", "Gemmer …": "Saving …",
  Stop: "Stop", "Huset er læst": "The house is read", "{n} rum": "{n} rooms", "{n} døre og vinduer": "{n} doors and windows", "{n} lamper": "{n} lamps",
  "Vælg en anden": "Choose another", "Slip jeres 3D-fil her": "Drop your 3D file here", "Vælg .glb-fil": "Choose .glb file",
  "Kun på jeres egen Home Assistant. Kun voksne kan se den.": "Only on your own Home Assistant. Only adults can see it.",
  "Det er ikke en 3D-fil. Vælg en .glb.": "It is not a 3D file. Choose a .glb.",
  "Filen er en ældre slags 3D-fil. Eksportér den som glTF 2 (.glb).": "The file is an older kind of 3D file. Export it as glTF 2 (.glb).",
  "Filen er større end 400 MB. Skru ned for detaljerne i eksporten, og prøv igen.": "The file is larger than 400 MB. Turn down the detail in the export and try again.",
  "Filen er pakket på en måde, Hverdagsro ikke kan åbne. Eksportér den uden komprimering.": "The file is packed in a way Hverdagsro can't open. Export it without compression.",
  "Der er ingen former i filen.": "There are no shapes in the file.", "Der er ingen vægge i filen. Eksportér hele huset med vægge.": "There are no walls in the file. Export the whole house with walls.",
  "Filen er for stor til denne enhed. Prøv på en computer.": "The file is too big for this device. Try on a computer.",
  "Filen kunne ikke læses. Eksportér den igen, og prøv igen.": "The file could not be read. Export it again and try again.", "Filen kunne ikke læses": "The file could not be read",
  "Læser filen …": "Reading the file …", "Finder farverne …": "Finding the colours …", "Finder rum og lamper …": "Finding rooms and lamps …",
  "Rum {n}": "Room {n}", "{n} spots": "{n} spots", "Huset set oppefra": "The house from above", "Fundet i filen.": "Found in the file.",
  "Ét stort rum i filen. Delt efter Husbyggerens rum.": "One big room in the file. Split by Husbyggeren's rooms.",
  "Ikke fundet i filen. Rummet tegnes som dukkehus.": "Not found in the file. The room is drawn as a doll's house.",
  "Fundet i filen, men ikke i Husbyggeren. Tilføjes.": "Found in the file but not in Husbyggeren. It is added.",
  Område: "Area", "Intet område": "No area", Ingen: "None", "Spring over": "Skip", "I Home Assistant: {name}": "In Home Assistant: {name}",
  "Spot 1–{n} følger det samme lys": "Spots 1–{n} follow the same light", "Lyset i Home Assistant for {name}": "The light in Home Assistant for {name}", Blink: "Blink",
  "Skal afklares · {n}": "To settle · {n}", "Fundet · {n}": "Found · {n}", "Alle lamper er koblet.": "Every lamp is coupled.", "Ingen lamper er koblet endnu.": "No lamps are coupled yet.",
  Fundet: "Found", Afklares: "To settle", "Ikke smart": "Not smart", "Fra filen": "From the file", "Fra Husbyggeren": "From Husbyggeren", "Ingen møbler i rummet.": "No furniture in the room.",
  "Rummet i 3D": "The room in 3D", "Denne enhed kan ikke vise 3D. Rummene tegnes som dukkehus.": "This device can't show 3D. The rooms are drawn as doll's houses.",
  "Klar til at tage i brug": "Ready to use", Fylder: "Takes up", "ca. {n}": "about {n}", "{n} MB": "{n} MB", "Slet originalfilen · {n}": "Delete the original file · {n}",
  "Det gamle hus gemmes, så I kan fortryde.": "The old house is kept, so you can undo.", "3D-huset er klar: {n} rum": "The 3D house is ready: {n} rooms",
  "3D-huset kunne ikke gemmes. Prøv igen.": "The 3D house could not be saved. Try again.", "{n} ændringer i den nye fil": "{n} changes in the new file",
  "Ingen ændringer i den nye fil": "No changes in the new file", Nyt: "New", Flyttet: "Moved", Væk: "Gone", "Fra {a} til {b}": "From {a} to {b}", Luk: "Close",
  "Eksportér huset fra jeres 3D-program som .glb (glTF 2) med vægge, døre, vinduer, møbler og lamper. Navne på lamper og møbler hjælper Hverdagsro med at finde dem.": "Export the house from your 3D program as .glb (glTF 2) with walls, doors, windows, furniture and lamps. Names on lamps and furniture help Hverdagsro find them.",
  "Filen bliver på jeres egen Home Assistant og kan kun hentes af voksne, der er logget ind. Rummene laves her i browseren; det tager et par minutter.": "The file stays on your own Home Assistant and can only be fetched by signed-in adults. The rooms are made here in the browser; it takes a few minutes.",
  "I kan altid rette møbler og lamper bagefter i Husbyggeren, og hente en ny fil, når huset ændrer sig.": "You can always correct furniture and lamps afterwards in Husbyggeren, and get a new file when the house changes.",
  "3D-hus": "3D house", Vend: "Turn", "Vend rummet": "Turn the room", "{n} rum i 3D": "{n} rooms in 3D", "originalen gemt ({n})": "original kept ({n})", "Intet 3D-hus – rummene tegnes som dukkehus": "No 3D house – the rooms are drawn as doll's houses",
  "Jeres eget 3D-hus: hvert rum i 3D med jeres møbler og lamper.": "Your own 3D house: every room in 3D with your furniture and lamps.",
  "Importér forfra": "Import from scratch", "Fortryd sidste import": "Undo the last import", "Fjern 3D-huset": "Remove the 3D house",
  "Huset er som før sidste import.": "The house is as before the last import.", "Det kunne ikke fortrydes.": "It could not be undone.",
  "Fjern 3D-huset? Rummene tegnes som dukkehus igen. Møbler og lamper i Husbyggeren bliver.": "Remove the 3D house? The rooms are drawn as doll's houses again. Furniture and lamps in Husbyggeren stay.",
  "3D-huset er fjernet.": "The 3D house is removed.", "Det kunne ikke fjernes.": "It could not be removed.",
};
addTexts(en, "m3import");

/* 0.50: rooms made by an older builder are built again by themselves, once, on a computer of an administrator, when
   the panel has been open a little while (the kept file is read in the background; a pill shows how far it is) */
function autoRebuild(ctx) {
  const KEY = "hv-m3-autorebuild";
  setTimeout(async function tryIt() {
    try {
      if (!C) C = ctx;
      if (RB.busy || !onComputer() || !ctx.hass?.user?.is_admin || !cfg3(ctx).file?.kept || document.hidden) return setTimeout(tryIt, 60000);
      const ids = stale3(ctx);
      if (!ids.length) return;
      const last = +localStorage.getItem(KEY) || 0;
      if (Date.now() - last < 6 * 3600e3) return;
      localStorage.setItem(KEY, String(Date.now()));
      Object.assign(RB, { busy: true, txt: "" });
      const pill = document.createElement("div");
      pill.className = "m3-rbpill";
      pill.setAttribute("role", "status");
      (ctx.root.querySelector("#app") || ctx.root).appendChild(pill);
      const step = (st) => {
        RB.txt = st.txt;
        pill.textContent = t("3D-huset bygges om") + " · " + st.txt;
      };
      try {
        const n = await rebuildRooms(ctx, ids, step);
        ctx.toast(t("{n} rum er bygget igen.", { n }));
        localStorage.removeItem(KEY);
      } catch (err) {
        console.warn("Hverdagsro: the rooms could not be built again", err?.message);
      }
      pill.remove();
      Object.assign(RB, { busy: false, txt: "" });
      ctx.render(true);
    } catch (err) {
      /* a nicety: the button in Indstillinger does the same */
    }
  }, 20000);
}
export default { id: "m3import", views: {}, acts, inputs: {}, css, en, init: autoRebuild };
