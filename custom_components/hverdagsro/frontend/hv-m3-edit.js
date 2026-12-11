/* Hverdagsro – Husbyggeren med 3D (0.38.0): move and turn the furniture and lamps of a 3D room, make them
   see-through or hide them, and add furniture and lamps from Hverdagsro's own library – with the room in 3D beside
   the plan. Prototype: "Husbygger3D" (runde 6). On Gem the room's light is worked out again in a worker
   (hv-m3-work.js "rebake") and the room file replaced; until then the moved and new things are lit by the panel.
   The corrections are also kept in ctx.data.model3d (things: dx, dz, turn, show; extra: the library pieces), so a
   new file of the house keeps them (hv-m3-import.js).

   Exports: openEdit(ctx, roomId) */
import { esc } from "./hv-core.js";
import { addTexts } from "./hv-text.js";
import { FURN, LIGHTK, houseModel } from "./hv-house.js";
import { cfg3, room3, roomBin, put3, Pool, lampStates, forgetBin, yawOf } from "./hv-m3.js";
import { view3d, dragTurn } from "./hv-m3-view.js";
import { pack, unpack, roomMesh, editMesh } from "./hv-m3-bake.js";
import { libraryMesh } from "./hv-m3-lib.js";

const E = {};
let C = null;
const t = (s, v) => C.t(s, v);
const ico = (d, sz = 20, sw = 2.2) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TURNI = `<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>`;
const BACK = `<path d="M15 6l-6 6 6 6"/>`, UNDO = `<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-4"/>`;
const CHAIR = `<path d="M7 3v10h10V3M7 13v8M17 13v8M7 9h10"/>`, PLANT = `<path d="M12 21v-9M12 12c-4 0-6-3-6-7 4 0 6 3 6 7zM12 12c4 0 6-3 6-7-4 0-6 3-6 7z"/><path d="M8 21h8"/>`, FLOORL = `<path d="M8 3h8l-2 6h-4zM12 9v11M8 21h8"/>`;
const QUICK = [["fk", "chair", "Stol", CHAIR], ["fk", "plant", "Plante", PLANT], ["lk", "floor", "Gulvlampe", FLOORL]];
const SIZE_L = { floor: [0.45, 0.45, 1.5], table: [0.3, 0.3, 0.5], pendant: [0.45, 0.45, 0.3], ceiling: [0.4, 0.4, 0.1], spot: [0.12, 0.12, 0.05], wall: [0.25, 0.2, 0.3] };

export async function openEdit(ctx, roomId) {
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
  Object.assign(E, { room: roomId, name: room?.name || "", rev: r3.rev, R, P: R, sel: null, move: {}, show: {}, add: [], saving: null, drag: null, view: null, n: 0, yaw: null });
  const el = document.createElement("div");
  el.className = "m3e";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", t("Husbyggeren · {name}", { name: E.name }));
  (ctx.root.querySelector("#app") || ctx.root).appendChild(el);
  E.el = el;
  ctx._busy = true;
  el.addEventListener("click", onClick);
  el.addEventListener("pointerdown", onDown);
  addEventListener("keydown", onKey, true);
  draw();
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
    close();
  }
}
const dirty = () => Object.keys(E.move).length || Object.keys(E.show).length || E.add.length;
const items = () => E.P.items.map((it, i) => ({ ...it, i })).filter((it) => !it.gone);
const showOf = (it) => (E.show[it.id] != null ? E.show[it.id] : cfg3(C).things?.[`${E.room}:${it.id}`]?.show || 0);

function draw() {
  if (!E.el) return;
  const wide = (C.host?.clientWidth || innerWidth) >= 900;
  E.el.classList.toggle("wide", wide);
  const sel = E.sel != null ? E.P.items[E.sel] : null;
  const sh = sel ? showOf(sel) : 0;
  const tools = sel
    ? `<b class="m3e-nm">${esc(sel.n || t("Møbel"))}</b><div class="m3e-tools"><button class="m3e-tb" data-a="turn">${esc(t("Drej"))}</button><button class="m3e-tb${sh === 1 ? " on" : ""}" data-a="see" aria-pressed="${sh === 1}">${esc(t("Gennemsigtig"))}</button><button class="m3e-tb${sh === 2 ? " on" : ""}" data-a="hide" aria-pressed="${sh === 2}">${esc(t(sh === 2 ? "Vis" : "Skjul"))}</button></div>`
    : `<b class="m3e-nm dim">${esc(t("Vælg et møbel eller en lampe"))}</b>`;
  const save = E.saving ? (E.saving.pct != null ? t("Lyset regnes ud … {n} %", { n: Math.round(E.saving.pct * 100) }) : t("Gemmer …")) : t("Gem");
  E.el.innerHTML = `<header class="m3e-h"><button class="m3e-x" data-a="close" aria-label="${esc(t("Tilbage"))}">${ico(BACK)}</button><h2>${esc(t("Husbyggeren"))} <span>· ${esc(E.name)}</span></h2><button class="m3e-btn soft" data-a="reset" ${dirty() && !E.saving ? "" : "disabled"}>${ico(UNDO, 18)}${esc(t("Fortryd alt"))}</button><button class="m3e-btn go" data-a="save" ${dirty() && !E.saving ? "" : "disabled"}>${esc(save)}</button></header>
<main class="m3e-b"><div class="m3e-plan">${planSvg()}</div><div class="m3e-3d"><canvas class="m3e-cv" role="img" aria-label="${esc(t("Rummet i 3D"))}"></canvas><div class="m3e-top">${tools}</div><button class="m3e-turn" data-a="vend" aria-label="${esc(t("Vend rummet"))}"><span>${ico(TURNI, 16, 2.4)}${esc(t("Vend"))}</span></button></div></main>
<footer class="m3e-f"><b>${esc(t("Tilføj"))}</b>${QUICK.map(([k, v, lab, ic]) => `<button class="m3e-add" data-a="add" data-k="${k}" data-v="${v}">${ico(ic, 24, 2)}<span>${esc(t(lab))}</span></button>`).join("")}<button class="m3e-add all" data-a="all">${esc(t("Alle møbler og lamper"))}</button></footer>`;
  setTimeout(view, 0);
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
      const sh = showOf(it);
      return `<g class="m3e-it${it.i === E.sel ? " sel" : ""}${sh === 2 ? " hid" : ""}" data-i="${it.i}" transform="translate(${((cx - x0) * 100).toFixed(0)} ${((cz - z0) * 100).toFixed(0)}) rotate(${(((m[2] || 0) * 180) / Math.PI).toFixed(0)})"><rect x="${(-w / 2).toFixed(0)}" y="${(-d / 2).toFixed(0)}" width="${w.toFixed(0)}" height="${d.toFixed(0)}" rx="6"/>${w > 70 && d > 30 ? `<text y="5">${esc(it.n || "")}</text>` : ""}</g>`;
    })
    .join("");
  const lamps = items()
    .filter((it) => it.lamp != null && it.lo)
    .map((it) => {
      const m = E.move[it.i] || [0, 0, 0];
      const cx = (it.lo[0] + it.hi[0]) / 2 + m[0], cz = (it.lo[2] + it.hi[2]) / 2 + m[1];
      return `<g class="m3e-it lamp${it.i === E.sel ? " sel" : ""}" data-i="${it.i}" transform="translate(${((cx - x0) * 100).toFixed(0)} ${((cz - z0) * 100).toFixed(0)})"><circle r="16"/></g>`;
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
  if (E.yaw == null) E.yaw = (yawOf(C, E.room) * Math.PI) / 2;
  S.yaw = E.yaw;
  dragTurn(cv, () => E.view, { onEnd: (y) => (E.yaw = y) });
  S.lamps = lampStates(C, E.P).map((s) => ({ on: 1, b: Math.max(0.7, s.b), c: s.c }));
  S.amb = [0.24, 0.24, 0.28];
  S.item = E.P.items.map((it, i) => (showOf(it) === 2 ? 0.12 : showOf(it) === 1 ? 0.32 : i === E.sel ? 1 : 1));
  S.off = {};
  for (const [i, m] of Object.entries(E.move)) S.off[i] = m;
  E.view.draw();
}

/* what is added is put into the room's preview (its light from before is kept; the new things are lit by the panel) */
function rebuild() {
  const mesh = editMesh(roomMesh(E.R), { add: E.add }, libraryMesh);
  E.P = unpack(pack(mesh, null, E.R));
}

function add(kind, v, name) {
  const R = E.R, pts = R.pts;
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const id = `x${Date.now().toString(36)}${E.n++}`;
  let x;
  if (kind === "lk") {
    const L = LIGHTK[v], base = L?.[2] || "floor", s = SIZE_L[base] || SIZE_L.floor;
    x = { id, name: name || t(L?.[0] || "Lampe"), lk: v, x: cx + 0.6 + 0.4 * E.add.length, z: cz + 0.3, w: s[0], d: s[1], h: s[2], turn: 0, ...(base === "pendant" || base === "ceiling" || base === "spot" ? { y: R.H } : {}) };
  } else {
    const F = FURN[v] || ["Møbel", 60, 60];
    x = { id, name: name || t(F[0]), fk: v, x: cx + 0.6 + 0.4 * E.add.length, z: cz + 0.3, w: F[1] / 100, d: F[2] / 100, h: 0.8, turn: 0 };
  }
  E.add.push(x);
  rebuild();
  E.sel = E.P.items.findIndex((it) => it.id === id);
  draw();
}

/* ---- Gem: the light worked out again (a worker), the room file replaced, the corrections kept */
async function save() {
  if (!dirty() || E.saving) return;
  E.saving = { pct: 0 };
  draw();
  try {
    // moves of what was added before Gem are its own place (it is new): only the stored things are moved
    const nOld = E.R.items.length;
    const move = {}, added = E.add.map((x) => ({ ...x }));
    for (const [i, m] of Object.entries(E.move)) {
      if (+i < nOld) move[i] = m;
      else {
        const a = added[+i - nOld];
        if (a) Object.assign(a, { x: a.x + m[0], z: a.z + m[1], turn: (a.turn || 0) + (m[2] || 0) });
      }
    }
    let buf = null;
    if (Object.keys(move).length || added.length) {
      E.pool = E.pool || new Pool(1);
      const res = await fetchBuf();
      const out = await E.pool.run({ op: "rebake", buf: res, edits: { move, add: added }, quality: 0.35 }, { transfer: [res], progress: (p) => {
        E.saving.pct = p;
        const b = E.el?.querySelector('[data-a="save"]');
        if (b) b.textContent = t("Lyset regnes ud … {n} %", { n: Math.round(p * 100) });
      } });
      buf = out.buf;
    }
    E.saving = { pct: null };
    draw();
    const m = JSON.parse(JSON.stringify(cfg3(C)));
    m.things = m.things || {};
    m.extra = m.extra || {};
    m.rooms = m.rooms || {};
    if (buf) {
      const { rev, bytes } = await put3(C, buf);
      m.rooms[E.room] = { ...(m.rooms[E.room] || {}), rev, bytes };
      forgetBin(E.rev);
    }
    for (const [i, mv] of Object.entries(move)) {
      const it = E.R.items[+i];
      if (!it) continue;
      const k = `${E.room}:${it.id}`, cur = m.things[k] || { show: 0 };
      // a library piece keeps its new place in extra; a thing of the file keeps how far it was moved
      const ex = (m.extra[E.room] || []).find((x) => x.id === it.id);
      if (ex) Object.assign(ex, { x: ex.x + mv[0], z: ex.z + mv[1], turn: (ex.turn || 0) + (mv[2] || 0) });
      else m.things[k] = { ...cur, dx: +((cur.dx || 0) + mv[0]).toFixed(3), dz: +((cur.dz || 0) + mv[1]).toFixed(3), turn: +((cur.turn || 0) + (mv[2] || 0)).toFixed(3) };
    }
    for (const [id, v] of Object.entries(E.show)) {
      const k = `${E.room}:${id}`, cur = m.things[k] || {};
      m.things[k] = { ...cur, show: v };
    }
    if (added.length) m.extra[E.room] = [...(m.extra[E.room] || []), ...added.map((x) => ({ id: x.id, name: x.name, ...(x.fk ? { fk: x.fk } : { lk: x.lk }), x: +x.x.toFixed(3), z: +x.z.toFixed(3), w: x.w, d: x.d, h: x.h || 0.8, turn: +(x.turn || 0).toFixed(3) }))];
    await C.save("model3d", m);
    close();
    C.toast(t("Rummet er gemt."));
  } catch (err) {
    console.error("Hverdagsro:", err);
    E.saving = null;
    draw();
    C.toast(t("Rummet kunne ikke gemmes. Prøv igen."));
  }
}
async function fetchBuf() {
  const res = await C.hass.fetchWithAuth(`/api/hverdagsro/model3d/room/${E.rev}`);
  if (!res.ok) throw new Error("room " + res.status);
  return res.arrayBuffer();
}

/* ---- events */
function onClick(e) {
  const b = e.target.closest("[data-a]");
  if (!b || b.disabled) return;
  const a = b.dataset.a;
  if (a === "close") {
    if (E.saving) return;
    if (dirty() && !confirm(t("Luk uden at gemme?"))) return;
    return close();
  }
  if (a === "reset") {
    Object.assign(E, { move: {}, show: {}, add: [], P: E.R, sel: null });
    return draw();
  }
  if (a === "save") return save();
  if (a === "add") return add(b.dataset.k, b.dataset.v);
  if (a === "vend") {
    E.yaw = ((Math.round((E.yaw || 0) / (Math.PI / 2)) + 1) * Math.PI) / 2;
    if (E.view) {
      E.view.S.yaw = E.yaw;
      E.view.draw();
    }
    return;
  }
  if (a === "all") return all();
  if (E.sel == null) return;
  const it = E.P.items[E.sel];
  if (a === "turn") {
    const m = E.move[E.sel] || [0, 0, 0];
    E.move[E.sel] = [m[0], m[1], (m[2] || 0) + Math.PI / 2];
    return draw();
  }
  if (a === "see") {
    E.show[it.id] = showOf(it) === 1 ? 0 : 1;
    return draw();
  }
  if (a === "hide") {
    E.show[it.id] = showOf(it) === 2 ? 0 : 2;
    return draw();
  }
}
function all() {
  const f = Object.entries(FURN).map(([k, v]) => `<button class="m3e-pick" data-close data-k="fk" data-v="${esc(k)}">${esc(t(v[0]))}</button>`).join("");
  const l = Object.entries(LIGHTK).filter(([, v]) => ["ceiling", "pendant", "spot", "floor", "table", "wall"].includes(v[2])).map(([k, v]) => `<button class="m3e-pick" data-close data-k="lk" data-v="${esc(k)}">${esc(t(v[0]))}</button>`).join("");
  const sh = C.sheet(`<div class="sheet-h"><h2>${esc(t("Alle møbler og lamper"))}</h2><button class="btn soft" data-close>${esc(t("Luk"))}</button></div><h3 class="m3e-sh">${esc(t("Lamper"))}</h3><div class="m3e-picks">${l}</div><h3 class="m3e-sh">${esc(t("Møbler"))}</h3><div class="m3e-picks">${f}</div>`, { wide: true });
  sh.el.addEventListener("click", (e) => {
    const p = e.target.closest(".m3e-pick");
    if (p) add(p.dataset.k, p.dataset.v);
  });
}
/* drag a thing on the plan */
function onDown(e) {
  const g = e.target.closest?.(".m3e-it");
  const svg = E.el?.querySelector(".m3e-svg");
  if (!g || !svg || E.saving) return;
  e.preventDefault();
  const i = +g.dataset.i;
  E.sel = i;
  const M = svg.getScreenCTM();
  if (!M) return draw();
  const at = (ev) => {
    const p = svg.createSVGPoint();
    p.x = ev.clientX;
    p.y = ev.clientY;
    const q = p.matrixTransform(M.inverse());
    return [q.x / 100, q.y / 100];
  };
  const start = at(e), m0 = E.move[i] || [0, 0, 0];
  let moved = false;
  const mv = (ev) => {
    const p = at(ev);
    const dx = p[0] - start[0], dz = p[1] - start[1];
    if (!moved && Math.hypot(dx, dz) < 0.03) return;
    moved = true;
    E.move[i] = [+(m0[0] + dx).toFixed(3), +(m0[1] + dz).toFixed(3), m0[2] || 0];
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
    removeEventListener("pointermove", mv);
    removeEventListener("pointerup", up);
    draw();
  };
  addEventListener("pointermove", mv);
  addEventListener("pointerup", up);
  draw();
}

export const css = `
.m3e { position: fixed; inset: 0; z-index: 70; display: flex; flex-direction: column; background: #0F0E19; color: #F1EFFA; font-family: var(--font-body, Inter, system-ui, sans-serif); }
.m3e-h { flex: none; height: 72px; padding: env(safe-area-inset-top, 0px) 24px 0; display: flex; align-items: center; gap: 12px; border-bottom: 1px solid rgba(255,255,255,.08); box-sizing: content-box; }
.m3e-h h2 { flex: 1; min-width: 0; margin: 0; font-size: 21px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3e-h h2 span { color: #A7A3BD; }
.m3e-x { width: 44px; height: 44px; flex: none; border: 0; border-radius: 50%; background: #1C1A2B; color: #F1EFFA; display: grid; place-items: center; cursor: pointer; }
.m3e-btn { height: 48px; padding: 0 20px; border: 0; border-radius: 16px; font: inherit; font-size: 15px; font-weight: 800; display: inline-flex; align-items: center; gap: 8px; cursor: pointer; color: #F1EFFA; background: #24213A; }
.m3e-btn.go { background: #6E4AFF; }
.m3e-btn[disabled] { opacity: .45; cursor: default; }
.m3e-b { flex: 1; min-height: 0; display: grid; grid-template-columns: 1fr; grid-template-rows: 1fr 1.2fr; gap: 16px; padding: 16px 12px; }
.m3e.wide .m3e-b { grid-template-columns: 380px 1fr; grid-template-rows: none; padding: 18px 24px; gap: 20px; }
.m3e-plan { border-radius: 24px; background: #15223A; padding: 12px; min-height: 0; display: grid; }
.m3e-svg { width: 100%; height: 100%; touch-action: none; }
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
.m3e-top { position: absolute; left: 16px; right: 16px; top: 12px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.m3e-nm { flex: 1; font-size: 19px; font-weight: 800; min-width: 120px; }
.m3e-nm.dim { color: #A7A3BD; font-size: 15px; }
.m3e-tools { display: flex; gap: 8px; }
.m3e-tb { height: 44px; padding: 0 16px; border: 0; border-radius: 14px; background: rgba(36,33,58,.92); color: #F1EFFA; font: inherit; font-size: 14px; font-weight: 800; cursor: pointer; }
.m3e-tb.on { background: #6E4AFF; }
.m3e-f { flex: none; padding: 12px 24px calc(14px + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; gap: 12px; overflow-x: auto; }
.m3e-f > b { font-size: 18px; font-weight: 800; margin-right: 18px; flex: none; }
.m3e-add { width: 128px; height: 92px; flex: none; border: 1.5px solid rgba(255,255,255,.12); border-radius: 18px; background: #15131F; color: #F1EFFA; font: inherit; font-weight: 800; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; cursor: pointer; }
.m3e-add svg { color: #9B83FF; }
.m3e-add.all { width: auto; padding: 0 26px; border-style: dashed; white-space: nowrap; }
.m3e-picks { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.m3e-pick { height: 44px; padding: 0 14px; border: 0; border-radius: 14px; background: var(--surface-2, #24213A); color: inherit; font: inherit; font-weight: 700; cursor: pointer; }
.m3e-sh { margin: 12px 0 8px; font-size: 15px; }
.m3e button:focus-visible { outline: 2px solid #2CC4B8; outline-offset: 2px; }
.m3e:not(.wide) .m3e-h { padding: env(safe-area-inset-top, 0px) 12px 0; gap: 8px; }
.m3e:not(.wide) .m3e-h h2 { font-size: 17px; }
.m3e:not(.wide) .m3e-btn { padding: 0 12px; font-size: 14px; }
.m3e:not(.wide) .m3e-f { padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px)); }
.m3e:not(.wide) .m3e-f > b { display: none; }
.m3e:not(.wide) .m3e-add { width: 96px; height: 76px; }
`;

const en = {
  "Husbyggeren · {name}": "Husbyggeren · {name}", Husbyggeren: "Husbyggeren", Tilbage: "Back", "Fortryd alt": "Undo all", Gem: "Save", "Gemmer …": "Saving …",
  "Lyset regnes ud … {n} %": "Working out the light … {n} %", Drej: "Turn", Gennemsigtig: "See-through", Skjul: "Hide", Vis: "Show", Møbel: "Furniture",
  "Vælg et møbel eller en lampe": "Choose a piece of furniture or a lamp", "Rummet i 3D": "The room in 3D", Tilføj: "Add", Stol: "Chair", Plante: "Plant", Gulvlampe: "Floor lamp",
  "Alle møbler og lamper": "All furniture and lamps", "Rummet set oppefra. Træk i et møbel for at flytte det.": "The room from above. Drag a piece of furniture to move it.",
  "Rummet er gemt.": "The room is saved.", "Rummet kunne ikke gemmes. Prøv igen.": "The room could not be saved. Try again.", "Luk uden at gemme?": "Close without saving?",
  "Rummet i 3D kunne ikke hentes.": "The room in 3D could not be fetched.", Vend: "Turn", "Vend rummet": "Turn the room", Lamper: "Lamps", Møbler: "Furniture", Luk: "Close", Lampe: "Lamp",
};
addTexts(en, "m3edit");

const acts = {
  "m3-edit": (el, ev, ctx) => openEdit(ctx, el.dataset.id),
};
export default { id: "m3edit", views: {}, acts, inputs: {}, css, en };
