/* Hverdagsro – the robot vacuum on the house's own map (0.66.0, design round 10 "husets eget kort").
   For robots from the Roomba+ integration (HACS: roomba_plus): it knows each room's name, outline, Home Assistant area,
   how long it takes and when it was last cleaned, which room the robot is in and what is next.

   The robot's map is laid on Hverdagsro's drawing of the house: its rooms are matched with the house's rooms (by area,
   else by name), and an affine map from the robot's millimetres to the drawing's units is fitted to the rooms' centres
   (least squares). Room states are drawn in the house's own room shapes; the robot sits at its room's label point (the
   robot does not tell where in the room it is).

     plusOf(ctx, entity)        → P (the robot and its sibling entities) | null
     plusIds(ctx, entity)       → the sibling entity ids (a board is drawn again when one changes)
     heroHtml(ctx, a)           → the board's hero: the plan (2D) or the 3D house, with the robot on it
     liveHtml(ctx, a)           → the board's sections: the trip, buttons, rooms that need it, rooms, favourites, care
     mapHtml(ctx)               → the house map with the robot on it
     planExtras(ctx), robotMarks(ctx) → the robot on other plans (Sikkerhed's Huset 2D, the 3D house)
     cleanNames(ctx, P, names)  → starts the robot on rooms by the robot's room names
     after(ctx)                 → after a render: the 3D house's robot mark */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { own } from "./hv-text.js";
import * as House from "./hv-house.js";
import { has3dHouse, houseHtml, houseAfter, planFromModel } from "./hv-m3-house.js";

const T = (ctx, s, v) => ctx.t(s, v);
let view3 = false; // the board's 2D | 3D
let pick = null; // { entity, names: [] } while choosing rooms on the map

/* ---------------------------------------------------------------- the robot and its entities */
const SIBS = {
  map: /^image\..*rooms_map$/, cur: /^sensor\..*current_room$/, prog: /^sensor\..*mission_progress$/, end: /^sensor\..*estimated_end_time$/,
  overdue: /^sensor\..*rooms_overdue$/, hist: /^sensor\..*room_cleaning_history$/, maint: /^sensor\..*_maintenance$/, phase: /^sensor\..*_phase$/,
  skip: /^button\..*skip_room$/, evac: /^button\..*_evac$/,
};
export function plusOf(ctx, entity) {
  const reg = ctx.hass?.entities?.[entity];
  if (!reg || reg.platform !== "roomba_plus" || !reg.device_id) return null;
  const ents = {}, favs = [];
  for (const [id, e] of Object.entries(ctx.hass.entities)) {
    if (e.device_id !== reg.device_id || e.hidden || !ctx.hass.states[id]) continue;
    if (/^button\..*_fav_/.test(id)) favs.push(id);
    for (const [k, re] of Object.entries(SIBS)) if (!ents[k] && re.test(id)) ents[k] = id;
  }
  return { entity, ents, favs };
}
export function plusIds(ctx, entity) {
  const P = plusOf(ctx, entity);
  return P ? Object.values(P.ents) : [];
}
const st = (ctx, id) => (id ? ctx.hass.states[id] : null);
const attr = (ctx, id, k) => st(ctx, id)?.attributes?.[k];

/* the robot's rooms: outline and label point (image entity), area and time (get_rooms), last cleaned, overdue */
const roomsInfo = (ctx, P) =>
  ctx.load(`apb-rplus:${P.entity}`, async () => {
    const r = await ctx.hass.callWS({ type: "call_service", domain: "roomba_plus", service: "get_rooms", service_data: {}, target: { entity_id: P.entity }, return_response: true });
    return r?.response?.rooms || [];
  }, 600000);
const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9æøå]/g, "");
export function roomsOf(ctx, P) {
  const shapes = attr(ctx, P.ents.map, "rooms") || {};
  const info = roomsInfo(ctx, P) || [];
  const hist = attr(ctx, P.ents.hist, "rooms") || {};
  const due = new Set(attr(ctx, P.ents.overdue, "overdue_rooms") || []);
  const names = new Set([...Object.keys(shapes), ...info.filter((r) => r.type !== "zid").map((r) => r.name)]);
  return [...names].map((name) => {
    const s = shapes[name] || {}, i = info.find((r) => norm(r.name) === norm(name)) || {};
    return { name, outline: Array.isArray(s.outline) ? s.outline : null, x: s.x, y: s.y, area: i.area_id || null, est: i.estimate_sec || null, last: hist[name] || null, due: due.has(name) };
  });
}

/* ---------------------------------------------------------------- the fit: the robot's millimetres → the drawing */
function centroid(pts) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length], c = x0 * y1 - x1 * y0;
    a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
  }
  if (Math.abs(a) < 1e-9) return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  return [cx / (3 * a), cy / (3 * a)];
}
function solve3(A, b) {
  // Gaussian elimination on a 3x3 system
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; }
  }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}
export function fitAffine(pairs) {
  if (pairs.length < 3) return null;
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bu = [0, 0, 0], bv = [0, 0, 0];
  for (const [[x, y], [u, v]] of pairs) {
    const r = [x, y, 1];
    for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j]; bu[i] += r[i] * u; bv[i] += r[i] * v; }
  }
  const a = solve3(A, bu), b = solve3(A, bv);
  if (!a || !b) return null;
  const f = (x, y) => [a[0] * x + a[1] * y + a[2], b[0] * x + b[1] * y + b[2]];
  const err = Math.sqrt(pairs.reduce((s, [p, q]) => { const [u, v] = f(...p); return s + (u - q[0]) ** 2 + (v - q[1]) ** 2; }, 0) / pairs.length);
  return { f, err };
}
/* the robot's rooms with the house's room each is, and the fit; null when the house is not drawn or too few match */
export function fitOf(ctx, P) {
  let H;
  try {
    H = House.houseModel(ctx);
  } catch (e) {
    return null;
  }
  // a room with a 3D room is drawn with its real outline (the same as the plan draws it)
  let R3 = null;
  try {
    R3 = planFromModel(ctx);
  } catch (e) {
    R3 = null;
  }
  const hv = (H.rooms || []).filter((r) => Array.isArray(r.pts) && r.pts.length >= 3).map((r) => (R3?.[r.id]?.pts?.length >= 3 ? { ...r, pts: R3[r.id].pts } : r));
  if (!hv.length) return null;
  const R = roomsOf(ctx, P).map((r) => {
    const h = (r.area && hv.find((x) => x.area === r.area)) || hv.find((x) => norm(x.name) === norm(r.name)) || hv.find((x) => norm(r.name).includes(norm(x.name)) && norm(x.name).length >= 4);
    return { ...r, hv: h || null };
  });
  const pairs = R.filter((r) => r.hv && r.outline && r.outline.length >= 3).map((r) => [centroid(r.outline), centroid(r.hv.pts)]);
  const F = fitAffine(pairs);
  if (!F) return { rooms: R, f: null };
  // a fit worse than a tenth of the house is no fit (the maps do not match)
  const xs = hv.flatMap((r) => r.pts.map((p) => p[0])), ys = hv.flatMap((r) => r.pts.map((p) => p[1]));
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  return { rooms: R, f: F.err < size / 10 ? F.f : null, err: F.err, pairs: pairs.length };
}

/* ---------------------------------------------------------------- the trip */
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function tripOf(ctx, P) {
  const v = st(ctx, P.entity)?.state || "";
  const cur = st(ctx, P.ents.cur), prog = st(ctx, P.ents.prog), end = st(ctx, P.ents.end);
  const run = v === "cleaning";
  const room = run && cur && !/^(unknown|unavailable|)$/.test(cur.state) ? cur.state : null;
  const seq = prog?.attributes?.room_sequence || [];
  const today = isoDay(new Date());
  const hist = attr(ctx, P.ents.hist, "rooms") || {};
  const doneToday = Object.entries(hist).filter(([, t]) => t && isoDay(new Date(t)) === today).map(([n]) => n);
  const i = room ? seq.indexOf(room) : -1;
  const next = run ? (i >= 0 ? seq.slice(i + 1) : seq.filter((n) => n !== room && !doneToday.includes(n))) : [];
  const pct = prog && Number.isFinite(+prog.state) ? Math.round(+prog.state) : null;
  const endAt = end && !/^(unknown|unavailable)$/.test(end.state) ? new Date(end.state) : null;
  return { v, run, room, next, done: doneToday, pct, end: endAt && !isNaN(endAt) ? endAt : null, docked: v === "docked", back: v === "returning", paused: v === "paused" };
}
const mins = (s) => (s ? Math.max(1, Math.round(s / 60)) : null);
function ago(ctx, iso) {
  if (!iso) return T(ctx, "ikke endnu");
  const d = new Date(iso), days = Math.round((new Date(isoDay(new Date())) - new Date(isoDay(d))) / 864e5);
  return days <= 0 ? T(ctx, "i dag {t}", { t: ctx.fmt.time(d) }) : days === 1 ? T(ctx, "i går") : T(ctx, "for {n} dage siden", { n: days });
}

/* ---------------------------------------------------------------- the plan with the robot on it */
const FILL = { now: ["#9B83FF", 0.24, 7], done: ["#3CCB83", 0.18, 6], next: ["#9B83FF", 0.07, 4], due: ["#FF8E70", 0.2, 6], sel: ["#F6C243", 0.26, 7] };
function overlay(ctx, P, Fit, states) {
  return (vb) => {
    const u = vb[2] / 1000; // a unit that follows the drawing's size
    const poly = (pts) => pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    let out = "";
    for (const r of Fit.rooms) {
      const s = states[r.name];
      if (!s || !r.hv) continue;
      const [c, o, w] = FILL[s];
      out += `<polygon class="rp-room rp-${s}" points="${poly(r.hv.pts)}" fill="${c}" fill-opacity="${o}" stroke="${c}" stroke-width="${(w * u).toFixed(1)}" stroke-linejoin="round"${s === "next" ? ` stroke-dasharray="${(10 * u).toFixed(1)} ${(8 * u).toFixed(1)}"` : ""}/>`;
      if (s === "now") out += `<polygon class="rp-glow" points="${poly(r.hv.pts)}" fill="none" stroke="#B9A6FF" stroke-width="${(18 * u).toFixed(1)}" stroke-opacity=".35" stroke-linejoin="round"/>`;
    }
    const at = robotAt(ctx, P, Fit);
    if (at) {
      const [x, y] = at, live = tripOf(ctx, P).run;
      out += `<g class="rp-bot${live ? " live" : ""}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle class="rp-halo" r="${(64 * u).toFixed(1)}" fill="#9B83FF" fill-opacity=".24"/><circle r="${(30 * u).toFixed(1)}" fill="#F1EFFA" stroke="#7C5CFF" stroke-width="${(9 * u).toFixed(1)}"/><circle cy="${(-10 * u).toFixed(1)}" r="${(6 * u).toFixed(1)}" fill="#7C5CFF"/></g>`;
    }
    return `<g class="rp-ov" pointer-events="none">${out}</g>`;
  };
}
/* where to draw the robot: its room's label point; docked or unknown: not drawn (the dock is not known) */
function robotAt(ctx, P, Fit) {
  if (!Fit.f) return null;
  const t = tripOf(ctx, P);
  const r = t.room && Fit.rooms.find((x) => x.name === t.room);
  if (!r || !Number.isFinite(r.x)) return null;
  return Fit.f(r.x, r.y);
}
function statesOf(ctx, P, Fit, mode) {
  const s = {};
  const t = tripOf(ctx, P);
  if (mode === "pick" && pick?.entity === P.entity) {
    for (const n of pick.names) s[n] = "sel";
    return s;
  }
  for (const r of Fit.rooms) if (r.due) s[r.name] = "due";
  for (const n of t.done) s[n] = "done";
  for (const n of t.next) s[n] = "next";
  if (t.room) s[t.room] = "now";
  return s;
}
/* the plan's chips over a room: its name and a line (percent of the drawing's box) */
function chipsOver(Fit, items) {
  return (vb) =>
    items
      .map(([name, txt, cls]) => {
        const r = Fit.rooms.find((x) => x.name === name);
        let p = null;
        if (r?.hv) p = centroid(r.hv.pts);
        if (!p) return "";
        const lx = ((p[0] - vb[0]) / vb[2]) * 100, ly = ((p[1] - vb[1]) / vb[3]) * 100;
        return `<span class="rp-chip ${cls || ""}" style="left:${lx.toFixed(1)}%;top:${ly.toFixed(1)}%">${txt}</span>`;
      })
      .join("");
}
function plan2d(ctx, P, Fit, mode = "board") {
  const states = statesOf(ctx, P, Fit, mode);
  const t = tripOf(ctx, P);
  const chips = [];
  if (mode === "pick") for (const n of pick?.names || []) { const r = Fit.rooms.find((x) => x.name === n); chips.push([n, `${esc(n)}${r?.est ? `<small>${esc(T(ctx, "{n} min", { n: mins(r.est) }))}</small>` : ""}`, "sel"]); }
  else if (t.room) chips.push([t.room, `${esc(t.room)}${t.pct != null ? ` · ${t.pct} %` : ""}`, "now"]);
  const plan = House.housePlan(ctx, { layers: ["indretning"], rooms3d: planFromModel(ctx), fit: "rooms", extra: overlay(ctx, P, Fit, states), after: chipsOver(Fit, chips) });
  // in pick mode a tap on a room picks it (the rooms are buttons under the plan for keyboards and screen readers too)
  return `<div class="rp-plan${mode === "pick" ? " pick" : ""}" data-e="${esc(P.entity)}">${plan}</div>`;
}

/* ---------------------------------------------------------------- the board */
const seg = (ctx, on) => `<div class="rp-seg" role="group" aria-label="${esc(T(ctx, "Kort"))}">${["2D", "3D"].map((k) => `<button type="button" data-act="rp-view" data-id="${k}" aria-pressed="${(on ? "3D" : "2D") === k}">${k}</button>`).join("")}</div>`;
function status(ctx, t) {
  if (t.run && t.room) return [T(ctx, "Støvsuger {room}", { room: t.room }), "run"];
  if (t.run) return [T(ctx, "Støvsuger"), "run"];
  if (t.paused) return [T(ctx, "På pause"), "pause"];
  if (t.back) return [T(ctx, "På vej hjem"), "back"];
  if (t.docked) return [T(ctx, "I stationen"), "dock"];
  return [T(ctx, "Klar"), "dock"];
}
export const heroHtml = own("rplus", (ctx, a) => {
  const P = plusOf(ctx, a.entity);
  if (!P) return "";
  const Fit = fitOf(ctx, P);
  if (!Fit || !Fit.f) return "";
  const t = tripOf(ctx, P), [txt, cls] = status(ctx, t);
  const can3 = has3dHouse(ctx), in3 = can3 && view3 && !pick;
  const head = `<div class="rp-head"><span class="rp-st ${cls}"><i></i>${esc(txt)}</span>${can3 && !pick ? seg(ctx, in3) : ""}</div>`;
  if (in3) return `<div class="rp-hero">${head}<div class="rp-3d" data-e="${esc(P.entity)}">${houseHtml(ctx)}</div></div>`;
  return `<div class="rp-hero">${head}${plan2d(ctx, P, Fit, pick?.entity === P.entity ? "pick" : "board")}</div>`;
});
export function after(ctx) {
  const box = ctx.root?.querySelector(".rp-3d");
  if (!box) return;
  const P = plusOf(ctx, box.dataset.e);
  const Fit = P && fitOf(ctx, P);
  const at = Fit && robotAt(ctx, P, Fit);
  const t = P && tripOf(ctx, P);
  houseAfter(ctx, at ? [{ kind: "robot", ent: P.entity, x: at[0], y: at[1], live: t.run, name: ctx.name(P.entity), txt: t.room ? `${t.room}${t.pct != null ? ` · ${t.pct} %` : ""}` : "", act: "rp-noop" }] : []);

}

const btn = (label, icon, act, extra = "", cls = "") => `<button type="button" class="rp-b ${cls}" data-act="${act}" ${extra}>${svg(icon)}<span>${esc(label)}</span></button>`;
export const liveHtml = own("rplus", (ctx, a) => {
  const P = plusOf(ctx, a.entity);
  if (!P) return "";
  const Fit = fitOf(ctx, P) || { rooms: roomsOf(ctx, P).map((r) => ({ ...r, hv: null })), f: null };
  const t = tripOf(ctx, P), e = esc(P.entity), parent = ctx.isParent;
  let out = "";
  if (pick?.entity === P.entity) {
    const sum = pick.names.reduce((s, n) => s + (Fit.rooms.find((r) => r.name === n)?.est || 0), 0);
    const end = sum ? new Date(Date.now() + sum * 1000) : null;
    out += `<section class="rp-card rp-pick"><b>${esc(pick.names.length ? pick.names.join(" → ") : T(ctx, "Tryk på rummene på kortet"))}</b>${pick.names.length ? `<small>${esc(sum ? T(ctx, "ca. {d} · færdig ca. {t}", { d: dur(ctx, sum), t: ctx.fmt.time(end) }) : "")}</small>` : ""}
      <div class="rp-row">${btn(T(ctx, "Annullér"), "x", "rp-pick-x", `data-e="${e}"`)}${btn(T(ctx, "Start"), "play", "rp-pick-go", `data-e="${e}"${pick.names.length ? "" : " disabled"}`, "main")}</div>
      <div class="rp-list">${Fit.rooms.map((r) => `<button type="button" class="rp-r${pick.names.includes(r.name) ? " on" : ""}" data-act="rp-pick-room" data-e="${e}" data-n="${esc(r.name)}" aria-pressed="${pick.names.includes(r.name)}"><b>${esc(r.name)}</b><small>${esc(r.est ? T(ctx, "ca. {n} min", { n: mins(r.est) }) : "")}</small></button>`).join("")}</div></section>`;
    return out;
  }
  // the trip
  if (t.run || t.paused || t.back) {
    const order = [...t.done.map((n) => `<span class="ok">✓ ${esc(n)}</span>`), t.room ? `<b>${esc(t.room)}</b>` : "", ...t.next.map((n) => `<span>${esc(n)}</span>`)].filter(Boolean);
    out += `<section class="rp-card"><div class="rp-trip"><b class="rp-big">${esc(t.end ? T(ctx, "Færdig ca. {t}", { t: ctx.fmt.time(t.end) }) : status(ctx, t)[0])}</b>${t.pct != null ? `<span>${t.pct} %</span>` : ""}</div>
      ${t.pct != null ? `<div class="rp-bar"><i style="width:${Math.max(2, Math.min(100, t.pct))}%"></i></div>` : ""}${order.length ? `<div class="rp-order">${order.join('<i aria-hidden="true">→</i>')}</div>` : ""}</section>`;
  }
  // buttons
  if (parent) {
    const B = [];
    if (t.run) B.push(btn(T(ctx, "Pause"), "pause", "apb-call", `data-d="vacuum" data-s="pause" data-e="${e}"`));
    else B.push(btn(t.paused ? T(ctx, "Fortsæt") : T(ctx, "Start"), "play", "apb-call", `data-d="vacuum" data-s="start" data-e="${e}"`, "main"));
    if (t.run && P.ents.skip) B.push(btn(T(ctx, "Næste rum"), "next", "apb-call", `data-d="button" data-s="press" data-e="${esc(P.ents.skip)}"`));
    if (!t.docked) B.push(btn(T(ctx, "Hjem"), "home", "apb-call", `data-d="vacuum" data-s="return_to_base" data-e="${e}"`));
    if (!t.run && Fit.f) B.push(btn(T(ctx, "Vælg rum"), "house", "rp-pick", `data-e="${e}"`));
    out += `<div class="rp-row">${B.join("")}</div>`;
  }
  // rooms that need it
  const due = Fit.rooms.filter((r) => r.due);
  if (due.length && !t.run && parent) {
    const sum = due.reduce((s, r) => s + (r.est || 0), 0);
    out += `<section class="rp-card rp-due"><div><b>${esc(T(ctx, "{n} rum trænger", { n: due.length }))}</b><small>${esc(due.map((r) => r.name).join(", "))}${sum ? ` · ${esc(T(ctx, "ca. {d}", { d: dur(ctx, sum) }))}` : ""}</small></div><button type="button" class="btn rp-go" data-act="rp-due" data-e="${e}">${esc(T(ctx, "Støvsug dem nu"))}</button></section>`;
  }
  // rooms
  const rooms = Fit.rooms.slice().sort((x, y) => (y.due ? 1 : 0) - (x.due ? 1 : 0) || String(x.last || "").localeCompare(String(y.last || "")));
  if (rooms.length) {
    out += `<section class="rp-sec"><div class="rp-h"><h3>${esc(T(ctx, "Rum"))}</h3>${Fit.f && parent ? `<span>${esc(T(ctx, "Eller tryk Vælg rum"))}</span>` : ""}</div><div class="rp-list">${rooms
      .map((r) => `<button type="button" class="rp-r${r.due ? " due" : ""}${t.room === r.name ? " now" : ""}" data-act="rp-clean" data-e="${e}" data-n="${esc(r.name)}"${parent ? "" : " disabled"}><b>${esc(r.name)}</b><small>${esc([r.est ? T(ctx, "ca. {n} min", { n: mins(r.est) }) : "", ago(ctx, r.last)].filter(Boolean).join(" · "))}</small></button>`)
      .join("")}</div></section>`;
  }
  // favourites
  if (P.favs.length && parent) out += `<section class="rp-sec"><div class="rp-h"><h3>${esc(T(ctx, "Favoritter"))}</h3></div><div class="rp-favs">${P.favs.map((id) => `<button type="button" class="rp-fav" data-act="apb-call" data-d="button" data-s="press" data-e="${esc(id)}">${svg("star")}<span>${esc(favName(ctx, id))}</span></button>`).join("")}</div></section>`;
  // care
  const items = (attr(ctx, P.ents.maint, "items") || []).filter((i) => i && i.level && i.level !== "ok");
  if (items.length) {
    out += `<section class="rp-card rp-care"><div class="rp-h"><h3>${esc(T(ctx, "Pleje"))}</h3><span class="rp-n">${esc(T(ctx, "{n} nu", { n: items.length }))}</span></div>${items
      .map((i) => `<div class="rp-ci"><div><b>${esc(careName(ctx, i))}</b>${i.guide_url ? `<a href="${esc(i.guide_url)}" target="_blank" rel="noopener">${esc(T(ctx, "Sådan gør du"))}</a>` : ""}</div>${parent ? `<button type="button" class="btn soft sm" data-act="rp-care" data-e="${e}" data-id="${esc(i.id)}">${esc(T(ctx, "Gjort"))}</button>` : ""}</div>`)
      .join("")}</section>`;
  }
  return out;
});
function dur(ctx, s) {
  const m = Math.round(s / 60);
  return m >= 60 ? T(ctx, "{h} t {m} min", { h: Math.floor(m / 60), m: m % 60 }) : T(ctx, "{n} min", { n: m });
}
function favName(ctx, id) {
  const n = ctx.name(id) || id;
  return n.replace(/^(roomba|robot)\s*/i, "").replace(/^(fav(orit(e|t)?)?)[\s:–-]*/i, "") || n;
}
function careName(ctx, i) {
  const part = { filter: "filteret", main_brush: "børsterne", brush: "børsterne", side_brush: "sidebørsten", edge_brush: "sidebørsten", battery: "batteriet", wheel: "hjulene", bin: "beholderen", contacts: "kontakterne", pad: "moppen" }[i.part] || i.part || "";
  const verb = i.action === "replace" ? "Skift {part}" : i.action === "clean" ? "Rens {part}" : "Tjek {part}";
  return T(ctx, verb, { part: T(ctx, part) });
}

/* ---------------------------------------------------------------- Rum's map: every Roomba+ robot on the house */
export const mapHtml = own("rplus", (ctx) => {
  const P = plusRobots(ctx)[0];
  const Fit = P && fitOf(ctx, P);
  if (!P || !Fit?.f) return "";
  return plan2d(ctx, P, Fit, "board");
});

/* Other house plans (Sikkerhed's Huset, Rum's Kort): the Roomba+ robots' rooms and the robot on top.
   planExtras(ctx) → { extra, after } for housePlan, or {} ; robotMarks(ctx) → marks for the 3D house */
const plusRobots = (ctx) => Object.keys(ctx.hass?.states || {}).filter((id) => id.startsWith("vacuum.")).map((id) => plusOf(ctx, id)).filter(Boolean);
export function planExtras(ctx, { quiet = false } = {}) {
  const P = plusRobots(ctx).find((x) => fitOf(ctx, x)?.f);
  if (!P) return {};
  const Fit = fitOf(ctx, P), t = tripOf(ctx, P);
  // quiet: only the robot and the room it is in (a plan with much else on it)
  const states = quiet ? (t.room ? { [t.room]: "now" } : {}) : statesOf(ctx, P, Fit, "board");
  return { extra: overlay(ctx, P, Fit, states), after: chipsOver(Fit, t.room ? [[t.room, `${esc(t.room)}${t.pct != null ? ` · ${t.pct} %` : ""}`, "now"]] : []) };
}
export function robotMarks(ctx) {
  return plusRobots(ctx)
    .map((P) => {
      const Fit = fitOf(ctx, P), at = Fit && robotAt(ctx, P, Fit), t = tripOf(ctx, P);
      return at ? { kind: "robot", ent: P.entity, x: at[0], y: at[1], live: t.run, name: ctx.name(P.entity), txt: t.room ? `${t.room}${t.pct != null ? ` · ${t.pct} %` : ""}` : "", act: "rp-noop" } : null;
    })
    .filter(Boolean);
}

/* ---------------------------------------------------------------- acting */
export async function cleanNames(ctx, P, names) {
  if (!names.length) return false;
  const msg = T(ctx, "{robot} støvsuger {rooms}", { robot: ctx.name(P.entity), rooms: names.join(", ") });
  try {
    await ctx.hass.callService("roomba_plus", "clean_room", { room_name: names, ordered: true }, { entity_id: P.entity });
    ctx.toast(msg);
    return true;
  } catch (err) {
    console.error("Hverdagsro:", err);
    ctx.toast(T(ctx, "Robotten kunne ikke startes"));
    return false;
  }
}
let repaintHook = null; // the robot's board draws itself again (set by hv-appboard.js)
export const setRepaint = (fn) => (repaintHook = fn);
const repaint = (ctx) => (repaintHook ? repaintHook(ctx) : ctx.render(true));
const acts = {
  "rp-view"(el, ev, ctx) {
    view3 = el.dataset.id === "3D";
    repaint(ctx);
  },
  "rp-noop"() {},
  "rp-pick"(el, ev, ctx) {
    pick = { entity: el.dataset.e, names: [] };
    repaint(ctx);
  },
  "rp-pick-x"(el, ev, ctx) {
    pick = null;
    repaint(ctx);
  },
  "rp-pick-room"(el, ev, ctx) {
    if (!pick) return;
    const n = el.dataset.n;
    pick.names = pick.names.includes(n) ? pick.names.filter((x) => x !== n) : [...pick.names, n];
    repaint(ctx);
  },
  async "rp-pick-go"(el, ev, ctx) {
    const P = pick && plusOf(ctx, pick.entity);
    if (!P || !ctx.isParent) return;
    const names = [...pick.names];
    pick = null;
    await cleanNames(ctx, P, names);
    repaint(ctx);
  },
  async "rp-clean"(el, ev, ctx) {
    const P = plusOf(ctx, el.dataset.e);
    if (P && ctx.isParent) await cleanNames(ctx, P, [el.dataset.n]);
  },
  async "rp-due"(el, ev, ctx) {
    const P = plusOf(ctx, el.dataset.e);
    if (!P || !ctx.isParent) return;
    const msg = T(ctx, "Robotten støvsuger de rum, der trænger");
    try {
      await ctx.hass.callService("roomba_plus", "clean_overdue_rooms", {}, { entity_id: P.entity });
      ctx.toast(msg);
    } catch (err) {
      console.error("Hverdagsro:", err);
    }
  },
  async "rp-care"(el, ev, ctx) {
    if (!ctx.isParent) return;
    try {
      await ctx.hass.callService("roomba_plus", "maintenance_done", { item: el.dataset.id }, { entity_id: el.dataset.e });
    } catch (err) {
      console.error("Hverdagsro:", err);
    }
  },
};
/* A robot moved to Roomba+ gets a new entity (vacuum.x_2) and the old one is gone: an appliance (and the house's
   drawing) still on the old one is moved to the new one, once, when there is exactly one Roomba+ robot to move to. */
let moved = false;
async function moveToPlus(ctx) {
  if (moved || !ctx.isParent || !ctx.data?.appliances || !ctx.hass?.entities) return;
  moved = true;
  const S = ctx.hass.states, E = ctx.hass.entities || {};
  const gone = (id) => !S[id] || S[id].state === "unavailable" || E[id]?.disabled_by;
  const used = new Set(ctx.data.appliances.map((a) => a.entity));
  const free = plusRobots(ctx).map((P) => P.entity).filter((id) => !used.has(id));
  const old = ctx.data.appliances.filter((a) => a.kind === "vacuum" && a.entity?.startsWith("vacuum.") && gone(a.entity) && E[a.entity]?.platform !== "roomba_plus");
  if (free.length !== 1 || old.length !== 1) return;
  const from = old[0].entity, to = free[0];
  await ctx.save("appliances", ctx.data.appliances.map((a) => (a.entity === from ? { ...a, entity: to } : a)));
  const H = ctx.data.house;
  if (H?.items?.some((i) => i.ent === from)) await ctx.save("house", { ...H, items: H.items.map((i) => (i.ent === from ? { ...i, ent: to } : i)) });
  console.info("Hverdagsro: the robot vacuum moved to Roomba+");
}

/* a tap on a room of the plan while choosing: the room under the finger (the overlay itself takes no taps) */
function init(ctx) {
  const tryMove = (n = 0) => (ctx.data && ctx.hass?.entities && ctx.me ? moveToPlus(ctx).catch((e) => console.error("Hverdagsro:", e)) : n < 60 && setTimeout(() => tryMove(n + 1), 500));
  tryMove();
  const root = ctx.root;
  if (!root || root.__rpTap) return;
  root.__rpTap = true;
  root.addEventListener("click", (e) => {
    const wrap = e.composedPath?.().find((n) => n?.classList?.contains?.("rp-plan") && n.classList.contains("pick"));
    if (!wrap || !pick) return;
    const svgEl = wrap.querySelector("svg.sec-plan");
    const P = plusOf(ctx, wrap.dataset.e);
    const Fit = P && fitOf(ctx, P);
    if (!svgEl || !Fit) return;
    const pt = svgEl.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svgEl.getScreenCTM();
    if (!m) return;
    const q = pt.matrixTransform(m.inverse());
    const r = Fit.rooms.find((x) => x.hv && inPoly(q.x, q.y, x.hv.pts));
    if (!r) return;
    e.stopPropagation();
    pick.names = pick.names.includes(r.name) ? pick.names.filter((x) => x !== r.name) : [...pick.names, r.name];
    repaint(ctx);
  }, true);
}
function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const css = `
.rp-hero { display: flex; flex-direction: column; gap: 10px; }
.rp-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.rp-st { display: inline-flex; align-items: center; gap: 8px; font-weight: 800; }
.rp-st i { width: 10px; height: 10px; border-radius: 5px; background: var(--good); }
.rp-st.run i { background: var(--violet); animation: rpPulse 2s ease-in-out infinite; } .rp-st.back i, .rp-st.pause i { background: var(--warn); }
.rp-seg { display: flex; padding: 4px; border-radius: 14px; background: var(--surface); }
.rp-seg button { min-height: 40px; min-width: 52px; border: 0; border-radius: 10px; background: transparent; color: var(--muted); font: inherit; font-weight: 800; cursor: pointer; }
.rp-seg button[aria-pressed="true"] { background: var(--surface-2); color: var(--ink); }
.rp-plan { border-radius: 20px; overflow: hidden; background: var(--surface); }
.rp-plan .hp-plan, .rp-plan .sec-scroll { margin: 0 !important; padding: 0 !important; overflow: hidden !important; scroll-snap-type: none !important; }
.rp-plan .sx-stage { position: relative; width: 100% !important; }
.rp-plan .sec-plan { width: 100%; min-width: 0 !important; height: auto; display: block; max-height: 64vh; }
.rp-plan.pick .sec-plan { cursor: pointer; }
.rp-chip { position: absolute; transform: translate(-50%, -50%); padding: 4px 10px; border-radius: 12px; background: rgba(15,14,25,.86); color: #F1EFFA; font-size: 12.5px; font-weight: 800; white-space: nowrap; text-align: center; line-height: 1.2; pointer-events: none; }
.rp-chip small { display: block; color: #C9C5DD; font-weight: 700; }
.rp-chip.now { background: #2D2950; box-shadow: 0 6px 18px rgba(0,0,0,.35); transform: translate(-50%, calc(-100% - 22px)); }
.rp-chip.sel { background: rgba(58,47,18,.92); color: #F6C243; }
.rp-glow, .rp-halo { animation: rpPulse 2.2s ease-in-out infinite; }
@keyframes rpPulse { 0%, 100% { opacity: .35; } 50% { opacity: .85; } }
.rp-3d .m3h { min-height: 280px; }
.m3h-rb { position: absolute; transform: translate(-50%, -50%); width: 44px; height: 44px; border: 0; padding: 0; background: transparent; cursor: default; }
.m3h-rb i { position: absolute; left: 50%; top: 50%; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%; background: #F1EFFA; box-shadow: 0 0 0 5px #7C5CFF, 0 0 0 14px rgba(155,131,255,.28); }
.m3h-rb.live i { animation: rpPulse 2s ease-in-out infinite; }
.m3h-rb span { position: absolute; left: 50%; bottom: 40px; transform: translateX(-50%); padding: 5px 11px; border-radius: 12px; background: #2D2950; color: #F1EFFA; font-size: 12.5px; font-weight: 800; white-space: nowrap; box-shadow: 0 6px 18px rgba(0,0,0,.4); }
.rp-card { padding: 14px; border-radius: 20px; background: var(--surface); display: flex; flex-direction: column; gap: 10px; }
.rp-trip { display: flex; justify-content: space-between; align-items: baseline; } .rp-big { font-family: var(--display, inherit); font-size: 22px; } .rp-trip span { color: var(--muted); font-weight: 700; }
.rp-bar { height: 8px; border-radius: 4px; background: var(--line); overflow: hidden; } .rp-bar i { display: block; height: 100%; border-radius: 4px; background: var(--violet); }
.rp-order { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 14px; color: var(--muted); } .rp-order b { color: var(--ink); } .rp-order .ok { color: var(--good); font-weight: 700; } .rp-order > i { font-style: normal; opacity: .6; }
.rp-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 8px; }
.rp-b { min-height: 52px; border: 0; border-radius: 16px; background: var(--surface-2); color: var(--ink); font: inherit; font-weight: 800; display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; }
.rp-b svg { width: 18px; height: 18px; } .rp-b.main { background: var(--violet); color: #fff; } .rp-b:disabled { opacity: .5; cursor: default; }
.rp-due { background: color-mix(in srgb, var(--coral) 16%, var(--surface)); } .rp-due small { display: block; color: var(--muted); font-size: 13.5px; }
.rp-go { background: var(--coral); color: #1B1530; min-height: 52px; }
.rp-sec { display: flex; flex-direction: column; gap: 8px; } .rp-h { display: flex; justify-content: space-between; align-items: center; } .rp-h h3 { margin: 0; font-size: 18px; } .rp-h > span { color: var(--muted); font-size: 13px; font-weight: 700; }
.rp-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.rp-r { min-height: 52px; padding: 6px 12px; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; display: flex; flex-direction: column; justify-content: center; cursor: pointer; }
.rp-r b { font-size: 14.5px; } .rp-r small { color: var(--muted); font-size: 12.5px; }
.rp-r.due { box-shadow: inset 0 0 0 2px var(--coral); } .rp-r.now { box-shadow: inset 0 0 0 2px var(--violet); } .rp-r.on { box-shadow: inset 0 0 0 2px var(--gold); background: color-mix(in srgb, var(--gold) 16%, var(--surface-2)); }
.rp-r:disabled { cursor: default; }
.rp-favs { display: flex; flex-wrap: wrap; gap: 8px; }
.rp-fav { min-height: 44px; padding: 0 14px; border: 0; border-radius: 22px; background: var(--surface-2); color: var(--ink); font: inherit; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; } .rp-fav svg { width: 16px; height: 16px; color: var(--gold); }
.rp-care .rp-n { padding: 3px 10px; border-radius: 12px; background: color-mix(in srgb, var(--coral) 20%, var(--surface)); color: var(--coral); font-size: 12.5px; font-weight: 800; }
.rp-ci { display: flex; justify-content: space-between; align-items: center; gap: 10px; min-height: 52px; } .rp-ci a { display: block; font-size: 13px; color: var(--muted); }
.rp-pick b { font-size: 16px; } .rp-pick small { color: var(--muted); }
@media (prefers-reduced-motion: reduce) { .rp-glow, .rp-halo, .rp-st.run i, .m3h-rb.live i { animation: none; } }
`;
const en = {
  Kort: "Map", "Støvsuger {room}": "Cleaning {room}", Støvsuger: "Cleaning", "På pause": "Paused", "På vej hjem": "Going home", "I stationen": "Docked", Klar: "Ready",
  "ikke endnu": "not yet", "i dag {t}": "today {t}", "i går": "yesterday", "for {n} dage siden": "{n} days ago", "{n} min": "{n} min", "ca. {n} min": "about {n} min", "{h} t {m} min": "{h} h {m} min",
  "Tryk på rummene på kortet": "Tap the rooms on the map", "ca. {d} · færdig ca. {t}": "about {d} · done about {t}", Annullér: "Cancel", Start: "Start", "Færdig ca. {t}": "Done about {t}",
  Pause: "Pause", Fortsæt: "Resume", "Næste rum": "Next room", Hjem: "Home", "Vælg rum": "Pick rooms", "{n} rum trænger": "{n} rooms need it", "ca. {d}": "about {d}", "Støvsug dem nu": "Clean them now",
  Rum: "Rooms", "Eller tryk Vælg rum": "Or tap Pick rooms", Favoritter: "Favourites", Pleje: "Care", "{n} nu": "{n} now", "Sådan gør du": "How to", Gjort: "Done",
  "Skift {part}": "Replace {part}", "Rens {part}": "Clean {part}", "Tjek {part}": "Check {part}", filteret: "the filter", børsterne: "the brushes", sidebørsten: "the side brush", batteriet: "the battery", hjulene: "the wheels", beholderen: "the bin", kontakterne: "the contacts", moppen: "the pad",
  "{robot} støvsuger {rooms}": "{robot} is cleaning {rooms}", "Robotten kunne ikke startes": "The robot could not be started", "Robotten støvsuger de rum, der trænger": "The robot is cleaning the rooms that need it",
};
export default { id: "rplus", views: {}, acts, init, css, en };
