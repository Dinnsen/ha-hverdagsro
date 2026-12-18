/* Hverdagsro – the whole house in 3D (0.51): every room of the 3D house in one view, lit by its own lamps, the walls
   towards you cut away, with Sikkerhed's markers on it (doors, windows, ports, locks, motion, smoke and water) in the
   same colours as on the plan. Used by Sikkerhed (its plan card: 2D | 3D).

     has3dHouse(ctx)            → a 3D house is there and the browser can draw it
     houseHtml(ctx)             → the canvas and its overlay (drawn in after())
     houseAfter(ctx, marks)     → (re)draws: marks = [{ ent, kind, x, y (plan units), bad, off, live, name }]

   The rooms' files are fetched once and kept while the page is open (a separate cache from the room page's). A room
   drawn together with another (opts.with) is drawn as part of that one. Positions on the plan (Husbyggeren units) are
   taken to the file's metres with the map each room was imported with. */
import { cfg3, roomBin, webglOk, lampStates, applyMap, inPoly, showOf, binUrl } from "./hv-m3.js";
import { viewHouse, dragTurn, zoomPan } from "./hv-m3-view.js";
import { houseModel, afterHouseSave } from "./hv-house.js";
import { syncFromDrawing } from "./hv-m3-sync.js";
import { rebuildRooms } from "./hv-m3-edit.js";
import { onComputer } from "./hv-m3-import.js";
import { own } from "./hv-text.js";

const H3 = { cv: null, view: null, key: "", loading: null, Rs: null, ids: null, sig: "", err: false };
const YAW_KEY = "hv-m3-house-yaw";
const SHOW_A = [1, 0.32, 0];

export function has3dHouse(ctx) {
  return Object.keys(cfg3(ctx).rooms || {}).length > 0 && webglOk();
}
/* the rooms to draw: each 3D room once (a room drawn with another is part of that one) */
function roomIds(ctx) {
  const c = cfg3(ctx), ids = Object.keys(c.rooms || {});
  const inside = new Set();
  for (const id of ids) for (const w of c.opts?.[id]?.with || []) inside.add(w);
  return ids.filter((id) => !inside.has(id));
}
export const houseHtml = own("m3house", (ctx) => {
  const t = ctx.t;
  // the page is patched: the canvas keeps its size attributes, or it is blank until drawn again
  const sz = H3.cv && H3.cv.isConnected && H3.cv.width > 0 ? ` width="${H3.cv.width}" height="${H3.cv.height}"` : "";
  return `<div class="m3h"><canvas class="m3h-cv"${sz} role="img" aria-label="${ctx.esc(t("Hele huset i 3D"))}"></canvas><div class="m3h-mk"></div>${H3.view && H3.cv?.isConnected ? "" : `<p class="m3h-wait" role="status">${ctx.esc(t("Henter huset i 3D …"))}</p>`}<button class="m3h-turn" data-act="m3h-vend" aria-label="${ctx.esc(t("Vend huset"))}"><span>${ctx.svg("repeat")}${ctx.esc(t("Vend"))}</span></button></div>`;
});
function dayOf(ctx) {
  const sun = ctx.hass.states["sun.sun"];
  const el = +(sun?.attributes?.elevation ?? (sun?.state === "above_horizon" ? 30 : -10));
  return Math.max(0, Math.min(1, (el + 4) / 22));
}
async function load(ctx) {
  const c = cfg3(ctx), ids = roomIds(ctx), key = ids.map((id) => c.rooms[id].rev).join(",");
  if (H3.key === key && H3.Rs) return H3.Rs;
  if (H3.loading?.key === key) return H3.loading.p;
  const p = (async () => {
    const Rs = [];
    for (const id of ids) {
      try {
        const R = await roomBin(ctx, c.rooms[id].rev);
        R.__room = id;
        Rs.push(R);
      } catch (err) {
        /* a room that cannot be fetched is left out */
      }
    }
    H3.key = key;
    H3.Rs = Rs;
    H3.ids = ids;
    return Rs;
  })();
  H3.loading = { key, p };
  return p;
}
/* a point of the plan (Husbyggeren units) → the file's metres, by the map of the room it is in */
function toFile(ctx, x, y) {
  const H = houseModel(ctx), rooms = H.rooms || [];
  const room = rooms.find((r) => Array.isArray(r.pts) && r.pts.length > 2 && inPoly(x, y, r.pts));
  const R = (room && H3.Rs.find((q) => q.__room === room.id)) || H3.Rs.find((q) => cfg3(ctx).opts?.[q.__room]?.with?.includes(room?.id)) || H3.Rs.find((q) => q.map);
  if (!R?.map) return null;
  return applyMap(R.map, x, y);
}
const HEIGHT = { robot: 0.12, door: 1.9, port: 2.0, window: 1.6, lock: 1.1, motion: 2.1, smoke: 2.3, leak: 0.1 };

export async function houseAfter(ctx, marks = []) {
  const cv = ctx.root.querySelector("canvas.m3h-cv");
  if (!cv) return;
  const box = cv.closest(".m3h");
  let Rs;
  try {
    Rs = await load(ctx);
  } catch (err) {
    Rs = [];
  }
  if (!cv.isConnected) return;
  if (!Rs.length) {
    const w = box.querySelector(".m3h-wait");
    if (w) w.textContent = ctx.t("Huset kunne ikke tegnes i 3D.");
    return;
  }
  if (H3.cv !== cv || !H3.view || H3.view.rooms.length !== Rs.length) {
    H3.view?.dispose();
    H3.view = viewHouse(cv, Rs, { pad: 1.04, dpr: 2, gain: 1.55 });
    H3.cv = cv;
    H3.sig = "";
    if (!H3.view) {
      H3.err = true;
      const w = box.querySelector(".m3h-wait");
      if (w) w.textContent = ctx.t("Huset kunne ikke tegnes i 3D.");
      return;
    }
    H3.view.S.yaw = +(localStorage.getItem(YAW_KEY) || 0) || 0;
    const moves = {
      onStart: () => box.classList.add("turning"),
      onEnd: (yaw) => {
        box.classList.remove("turning");
        try {
          localStorage.setItem(YAW_KEY, String(yaw));
        } catch (err) {
          /* fine */
        }
        marksDraw(ctx, box, H3.marks || marks);
      },
    };
    dragTurn(cv, () => H3.view, moves);
    zoomPan(cv, () => H3.view, moves);
  }
  box.querySelector(".m3h-wait")?.remove();
  H3.marks = marks;
  const v = H3.view, S = v.S, day = dayOf(ctx);
  S.amb = [0.2 + 0.5 * day, 0.2 + 0.52 * day, 0.24 + 0.5 * day];
  S.sky = [0.08 + 0.4 * day, 0.085 + 0.42 * day, 0.11 + 0.45 * day];
  S.win = day > 0.3 ? [0.42 * day, 0.6 * day, 0.75 * day] : [0.03, 0.05, 0.13];
  for (const r of v.rooms) {
    const id = r.R.__room;
    r.S.lamps = lampStates(ctx, r.R).map((s) => ({ on: s.on, b: s.b, c: s.c, col: s.col }));
    r.S.item = r.R.items.map((it) => SHOW_A[showOf(ctx, id, it.id)]);
    r.R.items.forEach((it) => {
      if (it.lamp != null && r.S.item[r.R.items.indexOf(it)] === 0 && r.S.lamps[it.lamp]) r.S.lamps[it.lamp] = { ...r.S.lamps[it.lamp], on: 0 };
    });
  }
  const sig = JSON.stringify([S.yaw, day.toFixed(2), v.rooms.map((r) => [r.S.lamps, r.S.item]), cv.clientWidth, cv.clientHeight, cv.width, cv.height]);
  if (sig !== H3.sig) {
    H3.sig = sig;
    v.draw();
  }
  marksDraw(ctx, box, marks);
}
/* the markers over the house: where each sensor is, coloured by its state; a tap opens it */
function marksDraw(ctx, box, marks) {
  const host = box.querySelector(".m3h-mk");
  if (!host || !H3.view) return;
  const out = [];
  for (const m of marks) {
    if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) continue;
    const f = toFile(ctx, m.x, m.y);
    if (!f) continue;
    const [px, py] = H3.view.px([f[0], HEIGHT[m.kind] ?? 1.2, f[1]]);
    if (px < 0 || py < 0 || px > box.clientWidth || py > box.clientHeight) continue;
    const cls = m.off ? "off" : m.bad ? "bad" : m.live ? "live" : "ok";
    if (m.kind === "robot") {
      // 0.66: the robot vacuum (hv-roomba.js) – a puck on the floor with its room above it
      out.push(`<button class="m3h-rb${m.live ? " live" : ""}" style="left:${px.toFixed(1)}px;top:${py.toFixed(1)}px" data-act="${ctx.esc(m.act || "rp-open")}" data-id="${ctx.esc(m.ent)}" aria-label="${ctx.esc(`${m.name}: ${m.txt || ""}`)}"><i></i>${m.txt ? `<span>${ctx.esc(m.txt)}</span>` : ""}</button>`);
      continue;
    }
    out.push(`<button class="m3h-m ${cls} k-${m.kind}" style="left:${px.toFixed(1)}px;top:${py.toFixed(1)}px" data-act="sec-more" data-id="${ctx.esc(m.ent)}" aria-label="${ctx.esc(`${m.name}: ${m.txt || ""}`)}">${m.bad || m.live ? "<i></i>" : ""}<span>${ctx.svg(m.icon || "door")}</span></button>`);
  }
  host.innerHTML = out.join("");
}

/* ---- the plan drawn from the 3D house (0.52): each 3D room's real outline, its walls (inner outline to outer, as
   thick as the file's) and its doors and windows, in plan units (each room's map taken back). Only the small header
   of a room file is read; the outlines are kept on this device by the file's name, so the files are fetched once. */
const OL = new Map(), OL_KEY = "hv-m3-ol:";
let olBusy = false;
function olGet(rev) {
  if (OL.has(rev)) return OL.get(rev);
  try {
    const s = localStorage.getItem(OL_KEY + rev);
    if (s) {
      const o = JSON.parse(s);
      OL.set(rev, o);
      return o;
    }
  } catch (err) {
    /* not kept here */
  }
  return undefined;
}
async function olFetch(ctx, rev) {
  const res = ctx.hass.fetchWithAuth ? await ctx.hass.fetchWithAuth(binUrl(rev)) : await fetch(binUrl(rev));
  if (!res.ok) throw new Error("room " + res.status);
  const buf = await res.arrayBuffer(), dv = new DataView(buf);
  if (buf.byteLength < 12 || dv.getUint32(0, true) !== 0x44335648) throw new Error("not a room");
  const m = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, dv.getUint32(8, true))));
  return { pts: m.pts || null, out: m.out || null, ops: (m.ops || []).map((o) => ({ k: o.k, a: o.a, b: o.b, n: o.n })), map: m.map || null };
}
async function olLoad(ctx, revs) {
  if (olBusy) return;
  olBusy = true;
  let got = 0;
  try {
    for (const rev of revs) {
      let o = null;
      try {
        o = await olFetch(ctx, rev);
      } catch (err) {
        o = null; // a file that cannot be read: the drawing's room stays
      }
      OL.set(rev, o);
      got++;
      try {
        if (o) localStorage.setItem(OL_KEY + rev, JSON.stringify(o));
      } catch (err) {
        /* full: kept in memory only */
      }
    }
    // the outlines of files no longer in use go
    const live = new Set(Object.values(cfg3(ctx).rooms || {}).map((r) => r.rev));
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(OL_KEY) && !live.has(k.slice(OL_KEY.length))) localStorage.removeItem(k);
    }
  } catch (err) {
    /* fine */
  } finally {
    olBusy = false;
  }
  if (got && ctx.view === "sikkerhed") ctx.render(true);
}
const backMap = (m, X, Z) => {
  const a = (X - m.ox) / m.sx, b = (Z - m.oz) / m.sz;
  return m.k === 0 ? [a, b] : m.k === 1 ? [-b, a] : m.k === 2 ? [-a, -b] : [b, -a];
};
/* { roomId: { pts, out, ops: [{ k, a, b, c, d }] } } in plan units, or null (no 3D house, or not read yet: then it is
   fetched and the page drawn again) */
const TURN = [(p) => p, (p) => [p[1], -p[0]], (p) => [-p[0], -p[1]], (p) => [-p[1], p[0]]];
/* least squares over all rooms: the drawing (turned) → the file, one scale and offset per axis */
function houseMap(list) {
  const k = list[0]?.map.k ?? 0, S = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
  for (const o of list) {
    if (o.map.k !== k) continue;
    for (const p of o.pts) {
      const t = TURN[k](backMap(o.map, p[0], p[1]));
      for (const a of [0, 1]) {
        const s = S[a];
        s[0]++;
        s[1] += t[a];
        s[2] += p[a];
        s[3] += t[a] * t[a];
        s[4] += t[a] * p[a];
      }
    }
  }
  const fit = (s) => {
    const den = s[0] * s[3] - s[1] * s[1];
    if (s[0] < 3 || Math.abs(den) < 1e-9) return null;
    const m = (s[0] * s[4] - s[1] * s[2]) / den;
    return m > 0 ? [m, (s[2] - m * s[1]) / s[0]] : null;
  };
  const fx = fit(S[0]), fz = fit(S[1]);
  return fx && fz ? { k, sx: fx[0], ox: fx[1], sz: fz[0], oz: fz[1] } : null;
}
let PM = { key: "", res: null };
export function planFromModel(ctx) {
  const c = cfg3(ctx), ids = roomIds(ctx);
  if (!ids.length) return null;
  const key = ids.map((id) => id + ":" + c.rooms[id].rev + ":" + (OL.has(c.rooms[id].rev) ? 1 : 0)).join(",");
  if (PM.key === key) return PM.res;
  const res = {}, need = [], got = [];
  for (const id of ids) {
    const rev = c.rooms[id].rev, o = olGet(rev);
    if (o === undefined) {
      need.push(rev);
      continue;
    }
    if (!o?.map || !Array.isArray(o.pts) || o.pts.length < 3) continue;
    got.push([id, o]);
  }
  // one map for the whole house, fitted over every room's own (each room's own map stretches it onto its box in the
  // drawing, which would draw the wall between two rooms twice)
  const G = houseMap(got.map(([, o]) => o));
  for (const [id, o] of got) {
    const M = G && G.k === o.map.k ? G : o.map;
    const B = (p) => backMap(M, p[0], p[1]).map((v) => Math.round(v * 10) / 10);
    // a door or a window: across the wall, from a little inside the room to well outside it (cut to the walls)
    const ops = (o.ops || []).filter((q) => q.a && q.b && q.n).map((q) => {
      const n = q.n, at = (p, d) => B([p[0] + n[0] * d, p[1] + n[1] * d]);
      return { k: q.k === "window" ? "window" : "door", a: at(q.a, 0.06), b: at(q.b, 0.06), c: at(q.b, -0.9), d: at(q.a, -0.9) };
    });
    res[id] = { pts: o.pts.map(B), out: Array.isArray(o.out) && o.out.length === o.pts.length ? o.out.map(B) : null, ops };
  }
  if (need.length) setTimeout(() => olLoad(ctx, need), 0);
  const out = Object.keys(res).length ? res : null;
  if (!need.length) PM = { key, res: out };
  return out;
}

/* every 3D room's map (the drawing → the file), read from the rooms' headers; a room drawn with another has its map */
export async function roomMaps(ctx) {
  const c = cfg3(ctx), out = {};
  for (const [id, r] of Object.entries(c.rooms || {})) {
    let o = olGet(r.rev);
    if (o === undefined) {
      try {
        o = await olFetch(ctx, r.rev);
        OL.set(r.rev, o);
      } catch (err) {
        o = null;
      }
    }
    if (o?.map) out[id] = o.map;
  }
  return out;
}

/* ---- one house (0.53): a change in Husbyggeren goes into the 3D rooms; they are built again a little later (on a
   computer that has the 3D file), all changes of a while together */
const SY = { ids: new Set(), timer: null, busy: false };
async function onHouseSaved(ctx, before, after) {
  if (!ctx.isParent || !Object.keys(cfg3(ctx).rooms || {}).length) return;
  const ids = await syncFromDrawing(ctx, before, after);
  if (!ids.length) return;
  const c = cfg3(ctx);
  if (!(onComputer() && ctx.hass.user?.is_admin && c.file?.kept)) {
    ctx.toast(ctx.t("Ændringen kommer med i 3D, næste gang Hverdagsro åbnes på en computer."));
    return;
  }
  ids.forEach((id) => SY.ids.add(id));
  clearTimeout(SY.timer);
  SY.timer = setTimeout(() => syncBuild(ctx), globalThis.__hvM3SyncMs ?? 12000);
}
async function syncBuild(ctx) {
  if (SY.busy) {
    SY.timer = setTimeout(() => syncBuild(ctx), 5000);
    return;
  }
  const ids = [...SY.ids].filter((id) => cfg3(ctx).rooms?.[id]);
  SY.ids.clear();
  if (!ids.length) return;
  SY.busy = true;
  try {
    const n = await rebuildRooms(ctx, ids);
    if (n) ctx.toast(ctx.t(n === 1 ? "Rummet er opdateret i 3D." : "{n} rum er opdateret i 3D.", { n }));
  } catch (err) {
    console.error("Hverdagsro:", err);
    ctx.toast(ctx.t("Rummet kunne ikke bygges i 3D. Det prøves igen, næste gang Hverdagsro åbnes på en computer."));
  } finally {
    SY.busy = false;
  }
}

const acts = {
  "m3h-vend": (el, e, ctx) => {
    if (!H3.view) return;
    H3.view.S.yaw = (Math.round(H3.view.S.yaw / (Math.PI / 2)) + 1) * (Math.PI / 2);
    try {
      localStorage.setItem(YAW_KEY, String(H3.view.S.yaw));
    } catch (err) {
      /* fine */
    }
    H3.sig = "";
    ctx.render(true);
  },
};

const css = `
.m3h { position: relative; width: 100%; aspect-ratio: 4 / 3; max-height: 70vh; border-radius: 18px; background: radial-gradient(120% 90% at 50% 20%, #2A2550 0%, #17142C 70%); overflow: hidden; }
.m3h-cv { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: pan-y; }
.m3h-mk { position: absolute; inset: 0; pointer-events: none; }
.m3h.turning .m3h-mk { opacity: 0; }
.m3h-wait { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); margin: 0; color: #C9C5DD; font-size: 14px; font-weight: 700; }
.m3h-turn { position: absolute; left: 10px; bottom: 10px; height: 44px; padding: 0; border: 0; background: transparent; color: #fff; cursor: pointer; }
.m3h-turn > span { height: 34px; padding: 0 14px 0 11px; border-radius: 17px; background: rgba(15,12,32,.72); display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 800; }
.m3h-turn svg { width: 16px; height: 16px; }
.m3h-m { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; border: 0; padding: 0; background: transparent; display: grid; place-items: center; pointer-events: auto; cursor: pointer; }
.m3h-m > span { width: 24px; height: 24px; border-radius: 12px; display: grid; place-items: center; background: #1F9D6B; color: #fff; box-shadow: 0 0 0 2px rgba(15,12,32,.75); }
.m3h-m > span svg { width: 14px; height: 14px; }
.m3h-m.ok > span { background: rgba(31,157,107,.85); width: 18px; height: 18px; } .m3h-m.ok > span svg { width: 11px; height: 11px; }
.m3h-m.bad > span { background: #E5484D; }
.m3h-m.live > span { background: #F5A524; }
.m3h-m.off > span { background: #6B6785; }
.m3h-m > i { position: absolute; left: 50%; top: 50%; width: 24px; height: 24px; margin: -12px 0 0 -12px; border-radius: 50%; border: 2px solid #E5484D; animation: m3hping 1.8s ease-out infinite; }
.m3h-m.live > i { border-color: #F5A524; }
@keyframes m3hping { from { transform: scale(.8); opacity: .9 } to { transform: scale(2.4); opacity: 0 } }
@media (prefers-reduced-motion: reduce) { .m3h-m > i { animation: none; opacity: .5; } }
`;
const en = {
  "Ændringen kommer med i 3D, næste gang Hverdagsro åbnes på en computer.": "The change goes into 3D the next time Hverdagsro is opened on a computer.",
  "Rummet er opdateret i 3D.": "The room is updated in 3D.",
  "{n} rum er opdateret i 3D.": "{n} rooms are updated in 3D.",
  "Rummet kunne ikke bygges i 3D. Det prøves igen, næste gang Hverdagsro åbnes på en computer.": "The room could not be built in 3D. It is tried again the next time Hverdagsro is opened on a computer.",
  "Hele huset i 3D": "The whole house in 3D", "Henter huset i 3D …": "Fetching the house in 3D …", "Vend huset": "Turn the house", Vend: "Turn", "Huset kunne ikke tegnes i 3D.": "The house could not be drawn in 3D." };
export default { id: "m3house", views: {}, acts, inputs: {}, css, en, init: () => afterHouseSave.add(onHouseSaved) };
