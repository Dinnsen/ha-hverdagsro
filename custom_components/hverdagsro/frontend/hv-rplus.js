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
import { esc, morph } from "./hv-core.js";
import { setRobotLive } from "./hv-robotlive.js";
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
  skip: /^button\..*skip_room$/, evac: /^button\..*_evac$/, health: /^sensor\..*health_score$/, window: /^sensor\..*next_likely_clean_window$/,
  locate: /^button\..*_locate$/, evDone: /^event\..*room_completed$/, evStuck: /^event\..*_stuck$/,
  battery: /^sensor\..*_battery(_\d+)?$/, bin: /^binary_sensor\..*bin_full(_\d+)?$/, nextClean: /^sensor\..*_next_clean$/, today: /^sensor\..*area_cleaned_today$/,
  pos: /^device_tracker\./, evStart: /^event\..*mission_started$/,
  streak: /^sensor\..*clean_streak$/, m30: /^sensor\..*missions_last_30d$/, total: /^sensor\..*total_cleaned_area(_\d+)?$/, last: /^sensor\..*last_mission_summary$/,
};
export function plusOf(ctx, entity) {
  const reg = ctx.hass?.entities?.[entity];
  if (!reg || reg.platform !== "roomba_plus" || !reg.device_id) return null;
  const ents = {}, favs = [], cfg = [], parts = [];
  for (const [id, e] of Object.entries(ctx.hass.entities)) {
    if (e.device_id !== reg.device_id || e.hidden || !ctx.hass.states[id]) continue;
    if (/^button\..*_fav_/.test(id)) favs.push(id);
    // the robot's own settings: its config switches and selects (0.67.0)
    if (e.entity_category === "config" && /^(switch|select)\./.test(id)) cfg.push(id);
    // its parts: sensors with hours left of a lifetime (filter, brushes)
    else if (/^sensor\./.test(id) && ctx.hass.states[id].attributes?.threshold_hours) parts.push(id);
    for (const [k, re] of Object.entries(SIBS)) if (!ents[k] && re.test(id)) ents[k] = id;
  }
  return { entity, ents, favs, cfg, parts };
}
export function plusIds(ctx, entity) {
  const P = plusOf(ctx, entity);
  // 0.74.0: not where it is (that moves every second and is drawn by itself, see live below)
  return P ? [...Object.entries(P.ents).filter(([k]) => k !== "pos").map(([, v]) => v), ...P.cfg, ...P.parts] : [];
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
  const links = ctx.data?.settings?.robot_links?.[P.entity] || {};
  const R = roomsOf(ctx, P).map((r) => {
    // a room the family linked by hand (Forbind rum) wins; "" = not one of the house's rooms
    if (r.name in links) return { ...r, hv: (links[r.name] && hv.find((x) => x.id === links[r.name])) || null, linked: true };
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
  const stuck = v === "error" && cur && !/^(unknown|unavailable|)$/.test(cur.state) ? cur.state : null;
  return { v, run, room, next, stuck, done: doneToday, pct, end: endAt && !isNaN(endAt) ? endAt : null, docked: v === "docked", back: v === "returning", paused: v === "paused" };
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
    // 0.74.0: a robot that tells where it is: a placeholder; the robot and the trail it drove are drawn into it (live)
    if (posOf(ctx, P)) {
      ensureTick(ctx);
      return `<g class="rp-ov" pointer-events="none">${out}<g class="rp-live" data-live="" data-e="${esc(P.entity)}"></g></g>`;
    }
    const at = robotAt(ctx, P, Fit);
    if (at) {
      const [x, y] = at, live = tripOf(ctx, P).run;
      const body = `<circle class="rp-halo" r="${(64 * u).toFixed(1)}" fill="#9B83FF" fill-opacity=".24"/><circle r="${(30 * u).toFixed(1)}" fill="#F1EFFA" stroke="#7C5CFF" stroke-width="${(9 * u).toFixed(1)}"/><circle cx="${(12 * u).toFixed(1)}" r="${(6 * u).toFixed(1)}" fill="#7C5CFF"/>`;
      // 0.67.0: cleaning, it drives lanes inside its room (the robot does not tell where it is, so this shows how)
      const room = live && Fit.rooms.find((r) => r.name === tripOf(ctx, P).room);
      const path = room?.hv && !reduced() ? lanesIn(room.hv.pts, 36 * u) : "";
      if (path) out += `<path class="rp-lanes" d="${path}" fill="none" stroke="#B9A6FF" stroke-opacity=".28" stroke-width="${(26 * u).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/><g class="rp-bot live rp-mbot">${body}<animateMotion dur="${Math.max(10, Math.round(path.split("L").length * 1.6))}s" repeatCount="indefinite" rotate="auto" path="${path}"/></g>`;
      else out += `<g class="rp-bot${live ? " live" : ""}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">${body}</g>`;
    }
    return `<g class="rp-ov" pointer-events="none">${out}</g>`;
  };
}
const reduced = () => {
  try {
    return !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  } catch (err) {
    return false;
  }
};
/* back-and-forth lanes inside a room's outline (a lane is where a horizontal line is inside it), kept a margin in */
function lanesIn(pts, step) {
  const ys = pts.map((p) => p[1]), x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0]));
  const top = Math.min(...ys), bot = Math.max(...ys), h = bot - top, m = Math.max(step, Math.min(h, x1 - x0) * 0.16);
  const n = Math.max(2, Math.min(7, Math.floor((h - 2 * m) / step) + 1));
  const pts2 = [];
  for (let i = 0; i < n; i++) {
    const y = top + m + ((h - 2 * m) * i) / (n - 1);
    const xs = [];
    for (let k = 0, j = pts.length - 1; k < pts.length; j = k++) {
      const [ax, ay] = pts[j], [bx, by] = pts[k];
      if (ay > y !== by > y) xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    // the widest inside stretch of the line
    let best = null;
    for (let k = 0; k + 1 < xs.length; k += 2) if (!best || xs[k + 1] - xs[k] > best[1] - best[0]) best = [xs[k], xs[k + 1]];
    const l = best[0] + m, r = best[1] - m;
    if (r - l < step * 0.5) continue;
    pts2.push(...(pts2.length / 2) % 2 ? [[r, y], [l, y]] : [[l, y], [r, y]]);
  }
  if (pts2.length < 4) return "";
  const back = [...pts2].reverse();
  return "M" + [...pts2, ...back.slice(1)].map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" L");
}
/* where to draw the robot: its room's label point; docked or unknown: not drawn (the dock is not known) */
function robotAt(ctx, P, Fit) {
  if (!Fit.f) return null;
  const p = posOf(ctx, P);
  if (p) return Fit.f(p[0], p[1]);
  const t = tripOf(ctx, P);
  const r = t.room && Fit.rooms.find((x) => x.name === t.room);
  if (!r || !Number.isFinite(r.x)) return null;
  return Fit.f(r.x, r.y);
}
/* ---------------------------------------------------------------- where it is, live (0.74.0)
   Roomba+ tells where the robot is (a device tracker with x_mm/y_mm in the rooms map's millimetres, about every
   second while it runs). The plans only leave a placeholder (g.rp-live); the robot, turned the way it drives, and the
   trail it has driven this trip are drawn into it here and moved every 0.7 s, so the plan is not drawn again. */
function posOf(ctx, P) {
  const a = st(ctx, P.ents.pos)?.attributes;
  if (!a || a.x_mm == null || a.y_mm == null) return null;
  const x = +a.x_mm, y = +a.y_mm;
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
}
const activeOf = (t) => t.run || t.back || t.paused || t.v === "error";
const TRAIL = {}; // entity → { key, pts: [[x_mm, y_mm]], last, asked }
function addPt(L, p) {
  const q = L.pts[L.pts.length - 1];
  if (q && Math.hypot(q[0] - p[0], q[1] - p[1]) < 30) return;
  L.pts.push(p);
  if (L.pts.length > 5000) L.pts.splice(0, L.pts.length - 5000);
}
function trailOf(ctx, P) {
  const t = tripOf(ctx, P), key = String(attr(ctx, P.entity, "mission_id") || "");
  let L = TRAIL[P.entity];
  if (!L || L.key !== key) L = TRAIL[P.entity] = { key, pts: [], last: "", asked: false };
  if (!activeOf(t)) {
    if (t.docked && !key) L.pts = [];
    return L;
  }
  const s = st(ctx, P.ents.pos), p = posOf(ctx, P);
  if (p && s.last_updated !== L.last) {
    L.last = s.last_updated;
    addPt(L, p);
  }
  // opened while it runs: the trip so far from Home Assistant's history
  if (!L.asked) {
    L.asked = true;
    backfill(ctx, P, L);
  }
  return L;
}
async function backfill(ctx, P, L) {
  const ev = st(ctx, P.ents.evStart)?.state;
  let from = ev && !/^(unknown|unavailable)$/.test(ev) ? new Date(ev) : null;
  if (!from || isNaN(from) || Date.now() - from > 6 * 3600e3) from = new Date(Date.now() - 2 * 3600e3);
  try {
    const r = await ctx.hass.callWS({ type: "history/history_during_period", start_time: from.toISOString(), entity_ids: [P.ents.pos], minimal_response: false, no_attributes: false, significant_changes_only: false });
    if (TRAIL[P.entity] !== L) return;
    const old = { pts: [] };
    for (const row of r?.[P.ents.pos] || []) {
      const a = row.a || row.attributes;
      if (a && Number.isFinite(+a.x_mm) && Number.isFinite(+a.y_mm) && a.x_mm != null && a.y_mm != null) addPt(old, [+a.x_mm, +a.y_mm]);
    }
    for (const p of L.pts) addPt(old, p);
    L.pts = old.pts;
  } catch (err) {
    /* no history: the trail starts now */
  }
}
let FITC = { key: "", data: null, val: null };
function fitCached(ctx, P) {
  const key = `${P.entity}|${st(ctx, P.ents.map)?.last_updated || ""}|${JSON.stringify(ctx.data?.settings?.robot_links?.[P.entity] || {})}`;
  if (FITC.key !== key || FITC.data !== ctx.data) FITC = { key, data: ctx.data, val: fitOf(ctx, P) };
  return FITC.val;
}
const BOT = '<circle r="14" class="rb-v"/><circle r="6.5" class="rb-v2"/><path d="M6 -10 A12 12 0 0 1 6 10" class="rb-bump"/><circle cx="9" r="2.4" class="rb-led"/>';
function drawLive(ctx, g, ent) {
  const P = plusOf(ctx, ent), Fit = P && fitCached(ctx, P), p = P && posOf(ctx, P);
  if (!Fit?.f || !p) return g.replaceChildren();
  const t = tripOf(ctx, P), L = trailOf(ctx, P), act = activeOf(t);
  // a room picture (hv-iso.js): its floor in metres, from the plan by an affine (data-a) and the room's size (data-wd)
  const A = g.dataset.a ? g.dataset.a.split(",").map(Number) : null, wd = g.dataset.wd ? g.dataset.wd.split(",").map(Number) : null;
  const conv = (q) => {
    const [x, y] = Fit.f(q[0], q[1]);
    return A ? [A[0] * x + A[1] * y + A[2], A[3] * x + A[4] * y + A[5]] : [x, y];
  };
  const inside = (q) => !wd || (q[0] > -0.05 && q[1] > -0.05 && q[0] < wd[0] + 0.05 && q[1] < wd[1] + 0.05);
  const here = conv(p);
  // in a room picture only while it drives in that room
  if (A && (!act || !inside(here))) return g.replaceChildren();
  // drawn by us, or drawn again (a page that changed under it may have left something else in it)
  if (g.children.length !== 2 || !g.firstElementChild.classList.contains("rp-ltrail") || !g.lastElementChild.classList.contains("rp-lbot")) g.innerHTML = `<path class="rp-ltrail" fill="none" stroke-linecap="round" stroke-linejoin="round"/><g class="rp-lbot"><g class="rp-lrot">${BOT}</g></g>`;
  const scale = A ? 0.22 / 14 : 1, f = (v) => (Math.round(v * 100) / 100).toString();
  // the trail of this trip (broken where it leaves a room picture)
  let d = "";
  if (act && L.pts.length > 1) {
    const step = Math.max(1, Math.ceil(L.pts.length / 800));
    let pen = false;
    for (let i = 0; i < L.pts.length; i += step) {
      const q = conv(L.pts[i]);
      if (!inside(q)) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${f(q[0])} ${f(q[1])}`;
      pen = true;
    }
    if (pen) d += `L${f(here[0])} ${f(here[1])}`;
  }
  const path = g.firstChild;
  path.setAttribute("d", d);
  path.setAttribute("stroke-width", A ? "0.3" : "24");
  // turned the way it drives
  let ang = g._ang || 0;
  const prev = L.pts.length > 1 ? conv(L.pts[L.pts.length - 2]) : null;
  if (prev && Math.hypot(here[0] - prev[0], here[1] - prev[1]) > (A ? 0.02 : 2)) {
    const want = (Math.atan2(here[1] - prev[1], here[0] - prev[0]) * 180) / Math.PI;
    ang += ((((want - ang) % 360) + 540) % 360) - 180;
    g._ang = ang;
  }
  const bot = g.lastChild;
  bot.style.transform = `translate(${f(here[0])}px, ${f(here[1])}px)`;
  bot.firstChild.setAttribute("transform", `rotate(${f(ang)}) scale(${scale})`);
  bot.classList.toggle("live", act);
}
/* fill every placeholder; in one drawing a robot is drawn once (Husbyggeren's robot first, then the plan's own) */
function fillLive(ctx) {
  const root = ctx?.root;
  if (!root?.querySelectorAll) return 0;
  const gs = [...root.querySelectorAll("g.rp-live")].sort((a, b) => (b.dataset.src === "item") - (a.dataset.src === "item"));
  const taken = new Map();
  let n = 0;
  for (const g of gs) {
    const host = g.ownerSVGElement || g.parentNode, ent = g.dataset.e;
    const seen = taken.get(host) || new Set();
    taken.set(host, seen);
    if (seen.has(ent)) {
      if (g.firstChild) g.replaceChildren();
      continue;
    }
    seen.add(ent);
    n++;
    try {
      drawLive(ctx, g, ent);
    } catch (err) {
      console.error("Hverdagsro:", err);
    }
  }
  return n;
}
let TICK = null, TCTX = null, IDLE = 0;
function ensureTick(ctx) {
  TCTX = ctx;
  if (TICK) return;
  IDLE = 0;
  TICK = setInterval(() => {
    if (fillLive(TCTX)) IDLE = 0;
    else if (++IDLE > 20) {
      clearInterval(TICK);
      TICK = null;
    }
  }, 700);
  setTimeout(() => fillLive(TCTX), 0);
}
setRobotLive({
  has(ctx, ent) {
    const P = plusOf(ctx, ent);
    if (!P || !posOf(ctx, P)) return false;
    ensureTick(ctx);
    return true;
  },
  ents: (ctx) => plusRobots(ctx).filter((P) => posOf(ctx, P)).map((P) => P.entity),
  tick: (ctx) => {
    ensureTick(ctx);
    fillLive(ctx);
  },
});
function statesOf(ctx, P, Fit, mode) {
  const s = {};
  const t = tripOf(ctx, P);
  for (const r of Fit.rooms) if (r.due) s[r.name] = "due";
  for (const n of t.done) s[n] = "done";
  for (const n of t.next) s[n] = "next";
  if (t.room) s[t.room] = "now";
  if (mode === "pick") for (const n of picked(P)) s[n] = "sel";
  return s;
}
const picked = (P) => (pick?.entity === P.entity ? pick.names : []);
/* the plan's chips over a room (percent of the drawing's box): the room being cleaned, the picked rooms' numbers */
function chipsOver(Fit, items) {
  return (vb) =>
    items
      .map(([name, txt, cls]) => {
        const r = Fit.rooms.find((x) => x.name === name);
        if (!r?.hv) return "";
        const p = centroid(r.hv.pts);
        const lx = ((p[0] - vb[0]) / vb[2]) * 100, ly = ((p[1] - vb[1]) / vb[3]) * 100;
        return `<span class="rp-chip ${cls || ""}" style="left:${lx.toFixed(1)}%;top:${ly.toFixed(1)}%">${txt}</span>`;
      })
      .join("");
}
function plan2d(ctx, P, Fit, mode = "board") {
  const states = statesOf(ctx, P, Fit, mode);
  const t = tripOf(ctx, P);
  const chips = [];
  if (t.room) chips.push([t.room, `${esc(t.room)}${t.pct != null ? ` · ${t.pct} %` : ""}`, "now"]);
  if (mode === "pick") picked(P).forEach((n, i) => chips.push([n, String(i + 1), "num"]));
  const plan = House.housePlan(ctx, { layers: ["indretning"], rooms3d: planFromModel(ctx), fit: "rooms", noGo: true, extra: overlay(ctx, P, Fit, states), after: chipsOver(Fit, chips) });
  return `<div class="rp-plan${mode === "pick" ? " pick" : ""}" data-e="${esc(P.entity)}">${plan}</div>`;
}

/* ---------------------------------------------------------------- the board (0.67.0, design round 10 page 3)
   Top: the robot alive (lanes it cleans, the floor clean behind it; at home: charging). Then the control centre (time
   left in a ring, the room now, three round buttons), the route (done › now › next), a suggestion when rooms need it,
   favourites, the house map (tap rooms: numbered in order; a bar with time, end, "Inden kl." and Start slides up;
   while it runs they wait for after the trip), care. */
function status(ctx, t) {
  if (t.run && t.room) return [T(ctx, "Støvsuger {room}", { room: t.room }), "run"];
  if (t.run) return [T(ctx, "Støvsuger"), "run"];
  if (t.v === "error") return [t.stuck ? T(ctx, "Sidder fast i {room}", { room: t.stuck }) : T(ctx, "Sidder fast"), "err"];
  if (t.paused) return [T(ctx, "På pause"), "pause"];
  if (t.back) return [T(ctx, "På vej hjem"), "back"];
  if (t.docked) return [T(ctx, "I stationen"), "dock"];
  return [T(ctx, "Klar"), "dock"];
}
const num = (ctx, id) => {
  const v = st(ctx, id)?.state;
  return v != null && v !== "" && Number.isFinite(+v) ? +v : null;
};
const batOf = (ctx, P) => num(ctx, P.ents.battery) ?? (Number.isFinite(+attr(ctx, P.entity, "battery_level")) ? +attr(ctx, P.entity, "battery_level") : null);
const binFull = (ctx, P) => st(ctx, P.ents.bin)?.state === "on" || attr(ctx, P.entity, "bin_full") === true;
function nextClean(ctx, P) {
  const v = st(ctx, P.ents.nextClean)?.state;
  const d = v && !/^(unknown|unavailable)$/.test(v) ? new Date(v) : null;
  if (!d || isNaN(d) || d < Date.now()) return "";
  const days = Math.round((new Date(isoDay(d)) - new Date(isoDay(new Date()))) / 864e5);
  const day = days === 0 ? T(ctx, "i dag") : days === 1 ? T(ctx, "i morgen") : ctx.fmt.day(d);
  return `${day} ${ctx.fmt.time(d)}`;
}
/* The hero (0.67.0): the robot itself, big, alive in its state. Charging: a ring fills to the battery and a light runs
   round it. Cleaning: the brush spins, the light swirls, dust is pulled in. Going home: the dock calls it. Paused: the
   light blinks slowly. Stuck: it shakes, red. A full bin glows at its back. Where it drives is shown on the map. */
function heroState(ctx, P, t) {
  if (t.v === "error") return "err";
  if (t.run) return "clean";
  if (t.back) return "back";
  if (t.paused) return "pause";
  const bat = batOf(ctx, P), stx = String(attr(ctx, P.entity, "status") || "");
  if (t.docked && ((bat != null && bat < 100) || /charg/i.test(stx))) return "charge";
  return t.docked ? "dock" : "ready";
}
function heroWords(ctx, P, t, s2) {
  const bat = batOf(ctx, P), b = bat != null ? `${Math.round(bat)} %` : "";
  const nx = nextClean(ctx, P);
  switch (s2) {
    case "clean":
      return [t.room ? T(ctx, "Suger i {room}", { room: t.room }) : T(ctx, "Suger"), t.end ? T(ctx, "færdig ca. {t}", { t: ctx.fmt.time(t.end) }) : t.pct != null ? `${t.pct} %` : ""];
    case "back":
      return [T(ctx, "På vej hjem"), b];
    case "pause":
      return [T(ctx, "På pause"), t.room || b];
    case "err":
      return [t.stuck ? T(ctx, "Sidder fast i {room}", { room: t.stuck }) : T(ctx, "Sidder fast"), T(ctx, "Den venter på hjælp")];
    case "charge":
      return [T(ctx, "Lader"), [b, nx ? T(ctx, "næste tur {t}", { t: nx }) : ""].filter(Boolean).join(" · ")];
    case "dock":
      return [T(ctx, "Klar i stationen"), nx ? T(ctx, "Næste tur {t}", { t: nx }) : b];
    default:
      return [T(ctx, "Klar"), b];
  }
}
const DUST = [[-150, -60], [140, -80], [-120, 70], [160, 50], [-40, -100], [60, 95], [-170, 10], [120, -10]];
function botArt(s2, bat) {
  const parts = s2 === "clean" ? `<div class="rph-parts">${DUST.map(([x, y], i) => `<i style="--dx:${x}px;--dy:${y}px;animation-delay:${(i * 0.35).toFixed(2)}s"></i>`).join("")}</div>` : "";
  const dock = /^(charge|dock|back)$/.test(s2) ? `<div class="rph-dock"><i class="rph-pins"></i>${s2 === "back" ? '<i class="rph-wave"></i><i class="rph-wave w2"></i>' : ""}</div>` : "";
  const ring = s2 === "charge" || s2 === "dock" ? `<i class="rph-ring" style="--p:${Math.max(0, Math.min(100, bat ?? 100))}"></i>` : "";
  return `${parts}${dock}<div class="rph-bot">${ring}<svg class="rph-brush" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="4"/><path d="M20 20V3M20 20l15 9M20 20 5 29"/></svg><div class="rph-shell"><i class="rph-bump"></i><i class="rph-bin"></i><i class="rph-cam"></i><i class="rph-btn"><i class="rph-led"></i>${s2 === "charge" ? `<i class="rph-bolt">${svg("bolt")}</i>` : ""}</i></div></div>`;
}
export const heroHtml = own("rplus", (ctx, a) => {
  const P = plusOf(ctx, a.entity);
  if (!P) return "";
  const t = tripOf(ctx, P), s2 = heroState(ctx, P, t), bat = batOf(ctx, P), full = binFull(ctx, P);
  const [w1, w2] = heroWords(ctx, P, t, s2);
  const chips = [
    bat != null ? `<span class="rp-hc${bat < 20 ? " low" : ""}"><i class="rp-batt"><i style="width:${Math.max(4, Math.min(100, bat))}%"></i></i>${Math.round(bat)} %</span>` : "",
    full ? `<span class="rp-hc warn">${esc(T(ctx, "Beholderen er fuld"))}</span>` : "",
  ].join("");
  return `<div class="rp-hero"><div class="rp-stage s-${s2}${full ? " binfull" : ""}"><div class="rph" aria-hidden="true">${botArt(s2, bat)}</div><div class="rp-hcs">${chips}</div><div class="rp-say"><b>${esc(w1)}</b>${w2 ? `<small>${esc(w2)}</small>` : ""}</div></div></div>`;
});

/* the map lives in its own slot: kept between redraws when it shows the same (the 3D house is not built again) */
const MAPC = { key: "", node: null, v3: false };
function mapInner(ctx, P, Fit) {
  const in3 = false;
  return { html: in3 ? `<div class="rp-3d" data-e="${esc(P.entity)}">${houseHtml(ctx)}</div>` : plan2d(ctx, P, Fit, ctx.isParent ? "pick" : "board"), in3 };
}
export function after(ctx) {
  const slot = ctx.root?.querySelector(".rp-mapslot");
  if (!slot) return;
  const P = plusOf(ctx, slot.dataset.e);
  const Fit = P && fitOf(ctx, P);
  if (!P || !Fit?.f) return;
  const { html, in3 } = mapInner(ctx, P, Fit);
  const key = in3 ? "3d" : html;
  // 0.74.1: the map is moved back only when it is not already standing there (moving it in again reloads it)
  if (MAPC.node && MAPC.key === key) {
    if (MAPC.node.parentNode !== slot || slot.childNodes.length !== 1) slot.replaceChildren(MAPC.node);
  } else if (MAPC.node && !in3 && !MAPC.v3) {
    // 0.74.0: the same map with other words on it: patched, not drawn again (it jumped and blinked)
    if (MAPC.node.parentNode !== slot || slot.childNodes.length !== 1) slot.replaceChildren(MAPC.node);
    morph(slot, html);
    MAPC.node = slot.firstElementChild;
    MAPC.key = key;
  } else {
    slot.innerHTML = html;
    MAPC.node = slot.firstElementChild;
    MAPC.key = key;
  }
  MAPC.v3 = in3;
  fillLive(ctx);
  if (in3) houseAfter(ctx, robotMarks(ctx).filter((m) => m.ent === P.entity));
}

const rbtn = (label, icon, act, extra = "", cls = "") => `<button type="button" class="rp-rb ${cls}" data-act="${act}" ${extra} aria-label="${esc(label)}" title="${esc(label)}">${svg(icon)}</button>`;
function ring(pct, big, small) {
  const C = 2 * Math.PI * 46, f = Math.max(0, Math.min(100, pct || 0)) / 100;
  return `<svg class="rp-ring" viewBox="0 0 112 112" role="img" aria-label="${esc(`${big} ${small}`)}"><circle cx="56" cy="56" r="46" class="bg"/><circle cx="56" cy="56" r="46" class="fg" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 56 56)"/><text x="56" y="56" class="big">${esc(big)}</text><text x="56" y="76" class="small">${esc(small)}</text></svg>`;
}
const queueOf = (ctx) => ctx.load("apb-rq", () => ctx.hass.callWS({ type: "hverdagsro/roomba/queue" }).catch(() => ({ queue: {} })), 30000);
export const liveHtml = own("rplus", (ctx, a) => {
  const P = plusOf(ctx, a.entity);
  if (!P) return "";
  const Fit = fitOf(ctx, P) || { rooms: roomsOf(ctx, P).map((r) => ({ ...r, hv: null })), f: null };
  const t = tripOf(ctx, P), e = esc(P.entity), parent = ctx.isParent;
  const est = (n) => Fit.rooms.find((r) => r.name === n)?.est || 0;
  const busy = t.run || t.paused || t.back, err = t.v === "error";
  let out = "";
  // the control centre: time left (or battery) in a ring, what it does, round buttons
  const bat = batOf(ctx, P);
  const left = t.end ? Math.max(0, Math.round((t.end - Date.now()) / 60000)) : null;
  const timing = t.run || t.paused;
  const big = timing ? (left != null ? dur(ctx, left * 60) : t.pct != null ? `${t.pct} %` : "…") : bat != null ? `${Math.round(bat)} %` : "–";
  const small = timing ? (left != null ? T(ctx, "tilbage") : T(ctx, "klaret")) : T(ctx, "batteri");
  const B = [];
  if (parent) {
    if (t.run) B.push(rbtn(T(ctx, "Pause"), "pause", "apb-call", `data-d="vacuum" data-s="pause" data-e="${e}"`, "main"));
    else if (busy) B.push(rbtn(T(ctx, "Fortsæt"), "play", "apb-call", `data-d="vacuum" data-s="start" data-e="${e}"`, "main"));
    if (t.run && P.ents.skip) B.push(rbtn(T(ctx, "Næste rum"), "next", "apb-call", `data-d="button" data-s="press" data-e="${esc(P.ents.skip)}"`));
    if ((busy && !t.back) || err) B.push(rbtn(T(ctx, "Send hjem"), "home", "apb-call", `data-d="vacuum" data-s="return_to_base" data-e="${e}"`));
    if (!busy && !err) B.push(rbtn(T(ctx, "Start hele huset"), "play", "apb-call", `data-d="vacuum" data-s="start" data-e="${e}"`, "main"));
    if (P.ents.locate && !t.run) B.push(rbtn(T(ctx, "Find robotten"), "search", "apb-call", `data-d="button" data-s="press" data-e="${esc(P.ents.locate)}"`, err ? "main" : ""));
  }
  const head = err ? T(ctx, "HJÆLP") : busy ? (t.room ? T(ctx, "STØVSUGER NU") : status(ctx, t)[0].toUpperCase()) : T(ctx, "KLAR");
  const title = err ? status(ctx, t)[0] : busy ? t.room || status(ctx, t)[0] : T(ctx, "Klar til en tur");
  const sub = err ? T(ctx, "Find den, ret den, og send den hjem") : t.back ? "" : busy ? (t.end ? T(ctx, "Færdig med det hele ca. {t}", { t: ctx.fmt.time(t.end) }) : "") : parent ? T(ctx, "Tryk på rum på kortet, eller start hele huset") : "";
  out += `<section class="rp-cc${err ? " err" : ""}">${ring(timing ? t.pct || 0 : bat || 0, big, small)}<div class="rp-ccm"><span class="rp-k">${esc(head)}</span><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}${B.length ? `<div class="rp-rbs">${B.join("")}</div>` : ""}</div></section>`;
  // the route: done › now › next
  if (busy && (t.done.length || t.next.length || t.room)) {
    const chip = (n, k, sub2) => `<div class="rp-rt ${k}" role="listitem"><b>${k === "done" ? "✓ " : ""}${esc(n)}</b><small>${esc(sub2)}</small></div>`;
    const items = [...t.done.map((n) => chip(n, "done", T(ctx, "klaret"))), t.room ? chip(t.room, "now", T(ctx, "nu")) : "", ...t.next.map((n) => chip(n, "next", est(n) ? T(ctx, "{n} min", { n: mins(est(n)) }) : ""))].filter(Boolean);
    out += `<div class="rp-route" role="list" aria-label="${esc(T(ctx, "Ruten"))}">${items.join('<span class="rp-sep" aria-hidden="true">›</span>')}</div>`;
  }
  // a suggestion: rooms that need it
  const due = Fit.rooms.filter((r) => r.due);
  if (due.length && !busy && !err && parent) {
    const sum = due.reduce((s2, r) => s2 + (r.est || 0), 0);
    out += `<section class="rp-sug"><span class="rp-sic">${svg("sparkle")}</span><div><b>${esc(due.length === 1 ? T(ctx, "{room} trænger", { room: due[0].name }) : T(ctx, "{n} rum trænger", { n: due.length }))}</b><small>${esc([due.length > 1 ? due.map((r) => r.name).join(", ") : "", sum ? T(ctx, "tager ca. {d}", { d: dur(ctx, sum) }) : "", winText(ctx, P)].filter(Boolean).join(" · "))}</small></div><button type="button" class="rp-go" data-act="rp-due" data-e="${e}">${esc(T(ctx, "Kør nu"))}</button></section>`;
  }
  // favourites
  if (P.favs.length && parent && !busy) out += `<div class="rp-favs">${P.favs.map((id) => `<button type="button" class="rp-fav" data-act="apb-call" data-d="button" data-s="press" data-e="${esc(id)}">${svg("star")}<span>${esc(favName(ctx, id))}</span></button>`).join("")}</div>`;
  // waiting for after the trip
  const q = (queueOf(ctx)?.queue || {})[P.entity] || [];
  if (q.length) out += `<div class="rp-q"><span>${esc(T(ctx, "Bagefter: {rooms}", { rooms: q.join(" → ") }))}</span>${parent ? `<button type="button" data-act="rp-q-clear" data-e="${e}">${esc(T(ctx, "Fjern"))}</button>` : ""}</div>`;
  // the tabs: Kort | Indstillinger | Pleje | Tal
  const careN = careItems(ctx, P).length + (binFull(ctx, P) && !careItems(ctx, P).some((i) => i.part === "bin") ? 1 : 0);
  const tabs = [["kort", T(ctx, "Kort"), "map"], ...(P.cfg.length ? [["ind", T(ctx, "Indstillinger"), "sliders"]] : []), ["pleje", T(ctx, "Pleje"), "wrench"], ["tal", T(ctx, "Tal"), "chart"]];
  const tab = tabs.some((x) => x[0] === TAB) ? TAB : "kort";
  out += `<div class="rp-tabs" role="tablist" aria-label="${esc(T(ctx, "Robotten"))}">${tabs.map(([k, l, ic]) => `<button type="button" role="tab" data-act="rp-tab" data-id="${k}" aria-selected="${k === tab}">${svg(ic)}<span>${esc(l)}</span>${k === "pleje" && careN ? `<i class="rp-dot">${careN}</i>` : ""}</button>`).join("")}</div>`;
  out += `<div class="rp-tp" role="tabpanel">${tab === "ind" ? settingsTab(ctx, P) : tab === "pleje" ? careTab(ctx, P) : tab === "tal" ? statsTab(ctx, P) : mapTab(ctx, P, Fit, busy)}</div>`;
  // the bar: picked rooms, time and end, Inden kl., Start (or: after this trip)
  const pk = picked(P);
  if (pk.length && parent && tab === "kort") {
    const sum = pk.reduce((s2, n) => s2 + est(n), 0);
    const start = busy && t.end ? t.end.getTime() : Date.now();
    const end = sum ? new Date(start + sum * 1000) : null;
    const by = pick.by || "";
    out += `<div class="rp-bar2 ${busy ? "after" : ""}" role="region" aria-label="${esc(T(ctx, "Valgte rum"))}"><div class="rp-b2h"><b>${pk.map((n, i) => `<span class="rp-num">${i + 1}</span>${esc(n)}`).join(" ")}</b><button type="button" class="rp-clr" data-act="rp-pick-x">${esc(T(ctx, "Ryd"))}</button></div>
      <div class="rp-b2m"><span>${esc([sum ? dur(ctx, sum) : "", end ? T(ctx, "færdig ca. {t}", { t: ctx.fmt.time(end) }) : ""].filter(Boolean).join(" · "))}</span>${busy ? "" : `<label class="rp-by"><span>${esc(T(ctx, "Inden kl."))}</span><input type="time" data-in="rp-by" value="${esc(by)}"></label>`}</div>
      <button type="button" class="rp-gobig" data-act="${busy ? "rp-queue" : "rp-pick-go"}" data-e="${e}">${svg(busy ? "plus" : "play")}<span>${esc(busy ? T(ctx, "Sæt i kø til bagefter") : goLabel(ctx, by))}</span></button></div>`;
  }
  return out;
});

let TAB = "kort";
/* Kort: the house map (Tegning | 3D-hus), tap rooms; or the rooms as buttons without a house drawing */
function mapTab(ctx, P, Fit, busy) {
  const e = esc(P.entity), parent = ctx.isParent;
  let out = "";
  if (Fit.f) {
    // 0.74.1: the board's map is the drawing only (the 3D house was taken out: it could not follow the robot)
    const can3 = false;
    out += `<section class="rp-map"><div class="rp-mh">${can3 ? `<div class="rp-seg" role="group" aria-label="${esc(T(ctx, "Kortet"))}">${[["2D", T(ctx, "Tegning")], ["3D", T(ctx, "3D-hus")]].map(([k, l]) => `<button type="button" data-act="rp-view" data-id="${k}" aria-pressed="${(view3 ? "3D" : "2D") === k}">${esc(l)}</button>`).join("")}</div>` : `<span class="rp-mt">${esc(T(ctx, "Huskortet"))}</span>`}<span class="rp-legend" aria-hidden="true"><i class="lg-done"></i><i class="lg-now"></i><i class="lg-due"></i></span><button type="button" class="rp-q-help" data-act="rp-help" aria-label="${esc(T(ctx, "Hvad viser kortet?"))}">?</button></div>
      <div class="rp-mapslot" data-live="" data-e="${e}"></div>
      <p class="rp-hint">${esc(view3 && can3 ? T(ctx, "Skift til Tegning for at vælge rum.") : !parent ? "" : busy ? T(ctx, "Tryk på rum for at sætte dem i kø til bagefter.") : T(ctx, "Tryk på rummene i den rækkefølge, robotten skal tage dem."))}</p></section>`;
  } else if (Fit.rooms.length) {
    out += `<section class="rp-sec"><div class="rp-list">${Fit.rooms.map((r) => `<button type="button" class="rp-r${picked(P).includes(r.name) ? " on" : ""}${r.due ? " due" : ""}" data-act="rp-pick-room" data-e="${e}" data-n="${esc(r.name)}"${parent ? "" : " disabled"}><b>${esc(r.name)}</b><small>${esc([r.est ? T(ctx, "ca. {n} min", { n: mins(r.est) }) : "", ago(ctx, r.last)].filter(Boolean).join(" · "))}</small></button>`).join("")}</div></section>`;
  }
  const lost = Fit.rooms.filter((r) => !r.hv && !r.linked);
  if (parent && lost.length && Fit.rooms.some((r) => r.hv)) out += `<button type="button" class="rp-link" data-act="rp-links" data-e="${e}">${svg("link")}<span><b>${esc(lost.length === 1 ? T(ctx, "1 rum er ikke på kortet") : T(ctx, "{n} rum er ikke på kortet", { n: lost.length }))}</b><small>${esc(lost.map((r) => r.name).join(", "))}</small></span><i>${esc(T(ctx, "Forbind"))}</i></button>`;
  return out;
}

/* Indstillinger: the robot's own settings (its config switches and selects), as big tiles */
const SET = [
  [/cleaning_passes$/, "Gennemløb", "layers"],
  [/edge_clean/, "Kanter", "border"],
  [/always_finish/, "Gør altid færdig", "flag"],
  [/eco_charge/, "Spar strøm", "leaf"],
  [/schedule_hold/, "Sæt planen på pause", "pause"],
  [/child_lock/, "Børnesikring", "lock"],
];
const PASS = { auto: "Auto", one_pass: "1×", two_passes: "2×" };
function setMeta(ctx, id) {
  const hit = SET.find(([re]) => re.test(id));
  const raw = String(ctx.name(id) || id).replace(/^.*?(setting|indstilling)\s*[–-]\s*/i, "");
  return { name: hit ? T(ctx, hit[1]) : raw, icon: hit ? hit[2] : "gear", order: hit ? SET.indexOf(hit) : 99 };
}
function settingsTab(ctx, P) {
  const parent = ctx.isParent;
  const ids = [...P.cfg].sort((a, b) => setMeta(ctx, a).order - setMeta(ctx, b).order);
  let out = `<div class="rp-th"><span>${esc(T(ctx, "Sådan arbejder robotten"))}</span><button type="button" class="rp-q-help" data-act="rp-sethelp" aria-label="${esc(T(ctx, "Hvad betyder indstillingerne?"))}">?</button></div>`;
  const sels = ids.filter((id) => id.startsWith("select.")), sws = ids.filter((id) => id.startsWith("switch."));
  for (const id of sels) {
    const s2 = st(ctx, id), m = setMeta(ctx, id), opts = s2.attributes?.options || [];
    if (opts.length > 5 || !opts.length) continue;
    out += `<section class="rp-set1"><div class="rp-s1h"><span class="rp-sic v">${svg(m.icon)}</span><b>${esc(m.name)}</b></div><div class="rp-seg big" role="radiogroup" aria-label="${esc(m.name)}">${opts
      .map((o) => `<button type="button" role="radio" aria-checked="${s2.state === o}" data-act="apb-call" data-d="select" data-s="select_option" data-e="${esc(id)}" data-x='${esc(JSON.stringify({ option: o }))}'${parent ? "" : " disabled"}>${esc(PASS[o] ? T(ctx, PASS[o]) : o.replace(/_/g, " "))}</button>`)
      .join("")}</div></section>`;
  }
  const nx = nextClean(ctx, P);
  out += `<div class="rp-tiles">${sws
    .map((id) => {
      const s2 = st(ctx, id), m = setMeta(ctx, id), on = s2.state === "on";
      const sub = /schedule_hold/.test(id) ? (on ? T(ctx, "Planen kører ikke") : nx ? T(ctx, "Næste tur {t}", { t: nx }) : T(ctx, "Planen kører")) : on ? T(ctx, "Til") : T(ctx, "Fra");
      return `<button type="button" class="rp-tile${on ? " on" : ""}" role="switch" aria-checked="${on}" data-act="apb-call" data-d="switch" data-s="${on ? "turn_off" : "turn_on"}" data-e="${esc(id)}"${parent && s2.state !== "unavailable" ? "" : " disabled"}><span class="rp-tic">${svg(m.icon)}</span><span class="rp-tt"><b>${esc(m.name)}</b><small>${esc(sub)}</small></span><i class="rp-sw" aria-hidden="true"></i></button>`;
    })
    .join("")}</div>`;
  return out;
}

/* Pleje: health, the parts' life left, the bin, what to do now */
const careItems = (ctx, P) => (attr(ctx, P.ents.maint, "items") || []).filter((i) => i && i.level && i.level !== "ok");
function careTab(ctx, P) {
  const e = esc(P.entity), parent = ctx.isParent, items = careItems(ctx, P);
  if (binFull(ctx, P) && !items.some((i) => i.part === "bin")) items.unshift({ id: "", part: "bin", action: "clean", level: "due" });
  const hs = st(ctx, P.ents.health), health = hs && Number.isFinite(+hs.state) ? Math.round(+hs.state) : null;
  let out = "";
  const C = 2 * Math.PI * 20, hf = (health ?? (items.length ? 60 : 100)) / 100, hc = items.some((i) => i.level === "overdue") || (health != null && health < 40) ? "var(--coral)" : items.length || (health != null && health < 70) ? "var(--warn)" : "var(--good)";
  const hr = `<svg class="rp-hr" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" class="bg"/><circle cx="24" cy="24" r="20" stroke="${hc}" class="fg" stroke-dasharray="${(C * hf).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 24 24)"/><text x="24" y="25">${health ?? (items.length ? items.length : "✓")}</text></svg>`;
  out += `<section class="rp-care"><div class="rp-cah">${hr}<div><b>${esc(items.length ? T(ctx, "{n} ting skal gøres", { n: items.length }) : T(ctx, "Robotten har det godt"))}</b><small>${esc(health != null ? T(ctx, "Sundhed {n} af 100", { n: health }) : items.length ? items.map((i) => careName(ctx, i)).join(" · ") : T(ctx, "Intet at gøre lige nu"))}</small></div></div>${items
    .map((i) => `<div class="rp-ci ${esc(i.level)}"><div><b>${esc(careName(ctx, i))}</b>${i.guide_url ? `<a href="${esc(i.guide_url)}" target="_blank" rel="noopener">${esc(T(ctx, "Sådan gør du"))}</a>` : ""}</div>${parent && i.id ? `<button type="button" class="btn soft sm" data-act="rp-care" data-e="${e}" data-id="${esc(i.id)}">${esc(T(ctx, "Gjort"))}</button>` : ""}</div>`)
    .join("")}</section>`;
  if (P.parts.length) {
    out += `<section class="rp-parts"><div class="rp-th"><span>${esc(T(ctx, "Delenes liv"))}</span></div>${P.parts
      .map((id) => {
        const s2 = st(ctx, id), a2 = s2.attributes || {}, left = Number.isFinite(+s2.state) ? +s2.state : null, max = +a2.threshold_hours || 0;
        const f = left != null && max ? Math.max(0, Math.min(1, left / max)) : 0;
        const nm = /edge|side/.test(id) ? "Sidebørste" : /brush/.test(id) ? "Børster" : /filter/.test(id) ? "Filter" : /pad|mop/.test(id) ? "Moppe" : String(ctx.name(id) || id).replace(/^.*?(maintenance|vedligehold)\s*[–-]\s*/i, "");
        const lvl = a2.level || (f < 0.1 ? "due" : "ok");
        return `<div class="rp-part ${esc(lvl)}"><div class="rp-ph"><b>${esc(T(ctx, nm))}</b><small>${esc(left != null ? T(ctx, "{n} t tilbage", { n: Math.round(left) }) : "")}</small></div><i class="rp-pb"><i style="width:${(f * 100).toFixed(0)}%"></i></i></div>`;
      })
      .join("")}</section>`;
  }
  return out;
}

/* Tal: what it has done */
function statsTab(ctx, P) {
  const fmt = (v, d = 0) => (v == null ? "–" : ctx.fmt?.num ? ctx.fmt.num(v, d) : String(Math.round(v)));
  const tiles = [
    [T(ctx, "I dag"), num(ctx, P.ents.today), "m²", 1],
    [T(ctx, "Dage i træk"), num(ctx, P.ents.streak), "", 0],
    [T(ctx, "Ture på 30 dage"), num(ctx, P.ents.m30), "", 0],
    [T(ctx, "I alt"), num(ctx, P.ents.total), "m²", 0],
  ].filter((x) => x[1] != null);
  const L = st(ctx, P.ents.last)?.attributes || {};
  const lastRooms = (L.cleaned_rooms || []).join(", ");
  const res = { completed: T(ctx, "gennemført"), cancelled: T(ctx, "afbrudt"), canceled: T(ctx, "afbrudt"), failed: T(ctx, "fejlede") }[L.result] || "";
  let out = tiles.length ? `<div class="rp-stats">${tiles.map(([l, v, u, d]) => `<div class="rp-stat"><b>${esc(fmt(v, d))}${u ? `<small> ${u}</small>` : ""}</b><span>${esc(l)}</span></div>`).join("")}</div>` : "";
  if (L.started_at) {
    const at = new Date(L.started_at);
    out += `<section class="rp-last"><span class="rp-sic v">${svg("clock")}</span><div><b>${esc(T(ctx, "Sidste tur"))}${isNaN(at) ? "" : ` · ${esc(ago(ctx, L.started_at))}`}</b><small>${esc([lastRooms, L.duration_min ? T(ctx, "{n} min", { n: L.duration_min }) : "", res].filter(Boolean).join(" · "))}</small></div></section>`;
  }
  return out || `<p class="rp-hint">${esc(T(ctx, "Ingen tal endnu"))}</p>`;
}
/* the robot's guess of the next good time (it learns when the house is empty) */
function winText(ctx, P) {
  const w = st(ctx, P.ents.window);
  const d = w && !/^(unknown|unavailable|)$/.test(w.state) ? new Date(w.state) : null;
  if (!d || isNaN(d) || d < Date.now()) return "";
  return isoDay(d) === isoDay(new Date()) ? T(ctx, "god tid kl. {t}", { t: ctx.fmt.time(d) }) : "";
}
const goLabel = (ctx, by) => (by ? T(ctx, "Planlæg inden {t}", { t: by.replace(":", ".") }) : T(ctx, "Start"));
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
  if (i.part === "bin") return T(ctx, "Tøm beholderen");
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
/* Hjem (0.67.0): the robot is stuck (now), or done with a trip (its last room-done event, until the family says OK).
   null: no Roomba+ robot; "": a robot with nothing to say. */
const SEEN = "hv-rp-seen";
const seenAt = () => {
  try {
    return localStorage.getItem(SEEN) || "";
  } catch (err) {
    return "";
  }
};
export const homeNote = own("rplus", (ctx) => {
  const all = plusRobots(ctx);
  if (!all.length) return null;
  const rows = [];
  for (const P of all) {
    const t = tripOf(ctx, P), name = ctx.name(P.entity), appl = (ctx.data?.appliances || []).find((a) => a.entity === P.entity);
    const open = appl ? `<button type="button" class="btn soft sm" data-act="ap-open" data-id="${esc(appl.id)}">${esc(T(ctx, "Åbn"))}</button>` : "";
    if (t.v === "error") {
      const find = P.ents.locate && ctx.isParent ? `<button type="button" class="btn sm" data-act="apb-call" data-d="button" data-s="press" data-e="${esc(P.ents.locate)}">${esc(T(ctx, "Find den"))}</button>` : "";
      rows.push(`<div class="rp-note err"><span class="rp-sic">${svg("vacuum")}</span><div><b>${esc(t.stuck ? T(ctx, "{robot} sidder fast i {room}", { robot: name, room: t.stuck }) : T(ctx, "{robot} sidder fast", { robot: name }))}</b><small>${esc(T(ctx, "Den venter på hjælp"))}</small></div><span class="rp-nb">${find}${open}</span></div>`);
      continue;
    }
    const ev = st(ctx, P.ents.evDone), at = ev && !/^(unknown|unavailable|)$/.test(ev.state) ? new Date(ev.state) : null;
    if (!at || isNaN(at) || !t.docked || Date.now() - at > 6 * 3600e3 || ev.state <= seenAt()) continue;
    const done = t.done.length ? t.done.join(", ") : ev.attributes?.room || "";
    rows.push(`<div class="rp-note"><span class="rp-sic ok">${svg("vacuum")}</span><div><b>${esc(T(ctx, "{robot} er færdig", { robot: name }))}</b><small>${esc([done ? `✓ ${done}` : "", ctx.fmt.time(at)].filter(Boolean).join(" · "))}</small></div><span class="rp-nb">${open}<button type="button" class="btn soft sm" data-act="rp-seen" data-at="${esc(ev.state)}">${esc(T(ctx, "OK"))}</button></span></div>`);
  }
  return rows.length ? `<section class="card s12 rp-notes">${rows.join("")}</section>` : "";
});
/* A room's popup (hv-rumkort.js): "Støvsug {room} · ca. N min" for each Roomba+ robot that has the room */
export const roomRobotHtml = own("rplus", (ctx, roomId) => {
  if (!ctx.isParent) return "";
  return plusRobots(ctx)
    .map((P) => {
      const Fit = fitOf(ctx, P), r = Fit?.rooms.find((x) => x.hv?.id === roomId), t = tripOf(ctx, P);
      if (!r) return "";
      if (t.room === r.name) return `<div class="rp-here on">${svg("vacuum")}<span>${esc(T(ctx, "Robotten er her nu"))}</span></div>`;
      const label = t.run || t.paused || t.back ? T(ctx, "Støvsug {room} bagefter", { room: r.name }) : T(ctx, "Støvsug {room}", { room: r.name });
      return `<button type="button" class="rp-here" data-act="${t.run || t.paused || t.back ? "rp-qone" : "rp-clean"}" data-e="${esc(P.entity)}" data-n="${esc(r.name)}">${svg("vacuum")}<span>${esc(label)}${r.est ? ` <small>${esc(T(ctx, "ca. {n} min", { n: mins(r.est) }))}</small>` : ""}</span></button>`;
    })
    .join("");
});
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
async function setQueue(ctx, entity, rooms) {
  try {
    const r = await ctx.hass.callWS({ type: "hverdagsro/roomba/queue", entity_id: entity, rooms });
    ctx.cache["apb-rq"] = { at: Date.now(), value: r };
  } catch (err) {
    console.error("Hverdagsro:", err);
    ctx.toast(T(ctx, "Det kunne ikke gemmes"));
  }
  repaint(ctx);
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
    const names = [...pick.names], by = pick.by;
    pick = null;
    if (by) {
      try {
        await ctx.hass.callService("roomba_plus", "plan_clean", { room_name: names, end_by: `${by}:00` }, { entity_id: P.entity });
        ctx.toast(T(ctx, "{robot} er færdig inden {t}", { robot: ctx.name(P.entity), t: by.replace(":", ".") }));
      } catch (err) {
        console.error("Hverdagsro:", err);
        ctx.toast(T(ctx, "Robotten kunne ikke planlægges"));
      }
    } else await cleanNames(ctx, P, names);
    repaint(ctx);
  },
  // while it runs: the picked rooms wait for after this trip (Hverdagsro starts them when the robot is home)
  async "rp-queue"(el, ev, ctx) {
    const P = pick && plusOf(ctx, pick.entity);
    if (!P || !ctx.isParent) return;
    const have = (queueOf(ctx)?.queue || {})[P.entity] || [];
    const rooms = [...have, ...pick.names.filter((n) => !have.includes(n))];
    pick = null;
    await setQueue(ctx, P.entity, rooms);
    ctx.toast(T(ctx, "Kommer bagefter: {rooms}", { rooms: rooms.join(", ") }));
  },
  "rp-seen"(el, ev, ctx) {
    try {
      localStorage.setItem(SEEN, el.dataset.at || "");
    } catch (err) {
      /* private mode: it shows again */
    }
    ctx.render(true);
  },
  async "rp-qone"(el, ev, ctx) {
    if (!ctx.isParent) return;
    const have = (queueOf(ctx)?.queue || {})[el.dataset.e] || [];
    const rooms = have.includes(el.dataset.n) ? have : [...have, el.dataset.n];
    await setQueue(ctx, el.dataset.e, rooms);
    ctx.toast(T(ctx, "Kommer bagefter: {rooms}", { rooms: rooms.join(", ") }));
  },
  async "rp-q-clear"(el, ev, ctx) {
    if (ctx.isParent) await setQueue(ctx, el.dataset.e, []);
  },
  // Forbind rum: each of the robot's rooms → one of the house's rooms (or none)
  "rp-links"(el, ev, ctx) {
    const P = plusOf(ctx, el.dataset.e);
    const Fit = P && fitOf(ctx, P);
    if (!Fit || !ctx.isParent) return;
    let H;
    try {
      H = House.houseModel(ctx);
    } catch (err) {
      return;
    }
    const hv = (H.rooms || []).filter((r) => r.name);
    const row = (r) => `<label class="rp-lk"><b>${esc(r.name)}</b><select data-n="${esc(r.name)}"><option value="?"${r.linked ? "" : " selected"}>${esc(T(ctx, "Automatisk"))}</option><option value=""${r.linked && !r.hv ? " selected" : ""}>${esc(T(ctx, "Ikke et rum i huset"))}</option>${hv.map((h) => `<option value="${esc(h.id)}"${r.linked && r.hv?.id === h.id ? " selected" : ""}>${esc(h.name)}</option>`).join("")}</select></label>`;
    const sh = ctx.sheet(`<div class="rp-links"><h2>${esc(T(ctx, "Forbind rum"))}</h2><p>${esc(T(ctx, "Hvilket rum i huset er robottens rum?"))}</p>${[...Fit.rooms].sort((a, b) => !!a.hv - !!b.hv || a.name.localeCompare(b.name)).map(row).join("")}<button type="button" class="rp-gobig" data-rp-save>${esc(T(ctx, "Gem"))}</button></div>`);
    sh.el.querySelector("[data-rp-save]")?.addEventListener("click", async () => {
      const links = {};
      sh.el.querySelectorAll("select[data-n]").forEach((x) => {
        if (x.value !== "?") links[x.dataset.n] = x.value;
      });
      const all = { ...(ctx.data.settings?.robot_links || {}), [P.entity]: links };
      await ctx.save("settings", { ...ctx.data.settings, robot_links: all });
      sh.close();
      repaint(ctx);
    });
  },
  "rp-tab"(el, ev, ctx) {
    TAB = el.dataset.id || "kort";
    repaint(ctx);
  },
  "rp-sethelp"(el, ev, ctx) {
    const row = (k, d) => `<p><b>${esc(T(ctx, k))}</b> – ${esc(T(ctx, d))}</p>`;
    ctx.sheet(`<div class="rp-help"><h2>${esc(T(ctx, "Indstillinger"))}</h2>
      ${row("Gennemløb", "hvor mange gange den kører hvert sted. Auto: den vælger selv efter, hvor beskidt der er.")}
      ${row("Kanter", "en ekstra tur langs væggene med sidebørsten.")}
      ${row("Gør altid færdig", "den gør turen færdig, selv om beholderen bliver fuld.")}
      ${row("Spar strøm", "den lader langsommere og bruger mindre strøm i stationen.")}
      ${row("Sæt planen på pause", "robottens egen plan i appen kører ikke, før du slår den til igen.")}
      ${row("Børnesikring", "knapperne på selve robotten virker ikke.")}</div>`);
  },
  "rp-help"(el, ev, ctx) {
    ctx.sheet(`<div class="rp-help"><h2>${esc(T(ctx, "Huskortet"))}</h2>
      <p><b>${esc(T(ctx, "Tegning"))}</b> – ${esc(T(ctx, "husets plan set fra oven med robottens rum lagt ind. Grøn: klaret i dag. Lilla: nu og næste. Orange: trænger. Tryk på rum for at vælge dem."))}</p>
      <p><b>${esc(T(ctx, "3D-hus"))}</b> – ${esc(T(ctx, "det samme hus i 3D med robotten, der hvor den er nu. Til at se, ikke til at vælge."))}</p>
      <p>${esc(T(ctx, "Robotten siger ikke, hvor i rummet den er – den vises midt i rummet."))}</p></div>`);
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
    if (!wrap || !ctx.isParent) return;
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
    if (pick?.entity !== P.entity) pick = { entity: P.entity, names: [], by: "" };
    pick.names = pick.names.includes(r.name) ? pick.names.filter((x) => x !== r.name) : [...pick.names, r.name];
    if (!pick.names.length) pick = null;
    try {
      navigator.vibrate?.(8);
    } catch (err) {
      /* no vibration */
    }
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
/* the hero: the robot itself, alive in its state */
.rp-hero { display: flex; flex-direction: column; }
.rp-stage { --g: 155,131,255; position: relative; height: 286px; border-radius: 26px; overflow: hidden; background: radial-gradient(70% 80% at 50% 42%, rgba(var(--g), .30) 0%, rgba(var(--g), .08) 45%, rgba(0,0,0,0) 70%), linear-gradient(160deg, #262048 0%, #17132D 55%, #100D22 100%); }
.rp-stage::before { content: ""; position: absolute; left: 50%; top: 42%; width: 420px; height: 420px; margin: -210px 0 0 -210px; border-radius: 50%; border: 1px solid rgba(255,255,255,.05); box-shadow: 0 0 0 46px rgba(255,255,255,.012), 0 0 0 92px rgba(255,255,255,.01); }
.rp-stage.s-charge, .rp-stage.s-dock { --g: 60,203,131; } .rp-stage.s-back, .rp-stage.s-pause { --g: 246,194,67; } .rp-stage.s-err { --g: 255,107,94; }
.rph { position: absolute; left: 50%; top: 45%; width: 0; height: 0; }
.rph-bot { position: absolute; left: -60px; top: -60px; width: 120px; height: 120px; }
.rp-lbot { transition: transform 1.1s linear; } .rp-ltrail { stroke: #9B83FF; stroke-opacity: .3; }
.rph-shell { position: absolute; inset: 0; border-radius: 50%; background: radial-gradient(circle at 34% 28%, #FFFFFF 0%, #ECE9F6 32%, #C9C3DE 72%, #9D96B9 100%); box-shadow: 0 22px 40px rgba(0,0,0,.55), 0 4px 10px rgba(0,0,0,.35), inset 0 -6px 14px rgba(60,52,100,.35), inset 0 0 0 4px rgba(255,255,255,.55); }
.rph-bump { position: absolute; left: 6%; right: 6%; top: 2%; height: 40%; border-radius: 50% 50% 0 0 / 100% 100% 0 0; border-top: 5px solid #2E2850; opacity: .85; }
.rph-cam { position: absolute; left: 50%; top: 13%; width: 22px; height: 8px; margin-left: -11px; border-radius: 4px; background: linear-gradient(#3B3466, #1C1834); box-shadow: inset 0 1px 0 rgba(255,255,255,.25); }
.rph-btn { position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; background: radial-gradient(circle at 40% 35%, #F8F7FC, #D6D1E8); box-shadow: 0 2px 5px rgba(0,0,0,.25), inset 0 0 0 2px rgba(45,41,80,.25); }
.rph-led { position: absolute; inset: -7px; border-radius: 50%; background: conic-gradient(from 0deg, rgba(var(--g), 0) 0deg, rgba(var(--g), 1) 120deg, rgba(var(--g), 0) 240deg); -webkit-mask: radial-gradient(circle, transparent 25px, #000 26px, #000 29px, transparent 30px); mask: radial-gradient(circle, transparent 25px, #000 26px, #000 29px, transparent 30px); }
.rph-bolt { position: absolute; inset: 0; display: grid; place-items: center; color: rgb(var(--g)); animation: rpPulse 1.6s ease-in-out infinite; } .rph-bolt svg { width: 20px; height: 20px; }
.rph-bin { position: absolute; left: 28%; right: 28%; bottom: 7%; height: 13%; border-radius: 0 0 40px 40px / 0 0 22px 22px; background: linear-gradient(#B7B0CF, #8E87AC); box-shadow: inset 0 2px 0 rgba(255,255,255,.4); }
.binfull .rph-bin { background: linear-gradient(#FFB08A, #E8663F); box-shadow: 0 0 18px rgba(255,120,80,.8), inset 0 2px 0 rgba(255,255,255,.4); animation: rpPulse 1.4s ease-in-out infinite; }
.rph-brush { position: absolute; left: -15px; top: -15px; width: 76px; height: 76px; fill: #4A4372; stroke: #6F6895; stroke-width: 2.2; stroke-linecap: round; }
.rph-ring { position: absolute; inset: -18px; border-radius: 50%; background: conic-gradient(rgb(var(--g)) calc(var(--p) * 1%), rgba(255,255,255,.08) 0); -webkit-mask: radial-gradient(circle, transparent 73px, #000 74px, #000 78px, transparent 79px); mask: radial-gradient(circle, transparent 73px, #000 74px, #000 78px, transparent 79px); }
.rph-ring::after { content: ""; position: absolute; inset: 0; border-radius: 50%; background: conic-gradient(from 0deg, rgba(255,255,255,0) 0deg, rgba(255,255,255,.9) 18deg, rgba(255,255,255,0) 40deg); animation: rpSpin 2.6s linear infinite; }
.s-dock .rph-ring::after { display: none; }
.rph-dock { position: absolute; left: -58px; top: 46px; width: 116px; height: 40px; border-radius: 12px 12px 20px 20px; background: linear-gradient(#3A3462, #221D40); box-shadow: 0 10px 24px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,255,255,.08); }
.rph-pins { position: absolute; left: 50%; top: 8px; width: 50px; height: 5px; margin-left: -25px; border-radius: 3px; background: linear-gradient(90deg, rgb(var(--g)) 0 30%, transparent 30% 70%, rgb(var(--g)) 70%); box-shadow: 0 0 10px rgba(var(--g), .9); }
.s-back .rph-dock { left: 96px; top: -28px; width: 52px; height: 56px; border-radius: 14px; } .s-back .rph-pins { width: 26px; margin-left: -13px; }
.s-back .rph-wave { top: 28px; }
.rph-wave { position: absolute; left: 50%; top: 8px; width: 40px; height: 40px; margin: -20px 0 0 -20px; border-radius: 50%; border: 2px solid rgba(var(--g), .8); animation: rpWave 2s ease-out infinite; } .rph-wave.w2 { animation-delay: 1s; }
@keyframes rpWave { from { transform: scale(.4); opacity: 1; } to { transform: scale(3.4); opacity: 0; } }
/* cleaning: the brush spins, the light swirls, the robot hums, dust is pulled in */
.s-clean .rph-brush { animation: rpSpin .35s linear infinite; }
.s-clean .rph-led { animation: rpSpin 1.4s linear infinite; }
.s-clean .rph-bot { animation: rpHum .18s ease-in-out infinite alternate; }
@keyframes rpHum { from { transform: translate(0, 0); } to { transform: translate(.6px, -.6px); } }
.rph-parts i { position: absolute; left: -3px; top: -3px; width: 6px; height: 6px; border-radius: 50%; background: #D9CFAE; opacity: 0; animation: rpSuck 2.8s cubic-bezier(.55,0,.9,.4) infinite; }
.rph-parts i:nth-child(3n) { width: 4px; height: 4px; background: #B8AE90; } .rph-parts i:nth-child(4n) { width: 8px; height: 3px; border-radius: 2px; }
@keyframes rpSuck { 0% { transform: translate(var(--dx), var(--dy)) rotate(0); opacity: 0; } 15% { opacity: .9; } 80% { opacity: .9; } 100% { transform: translate(0, 0) rotate(240deg) scale(.2); opacity: 0; } }
/* going home: it glides towards the dock */
.s-back .rph-bot { animation: rpHome 3s ease-in-out infinite; } .s-back .rph-led { animation: rpSpin 2.4s linear infinite; }
@keyframes rpHome { 0% { transform: translate(-46px, 10px) rotate(70deg); } 60% { transform: translate(-6px, 0) rotate(90deg); } 100% { transform: translate(-46px, 10px) rotate(70deg); } }
/* charging and docked: the light breathes */
.s-charge .rph-led, .s-dock .rph-led { background: rgba(var(--g), .95); animation: rpPulse 2.8s ease-in-out infinite; }
.s-dock .rph-led { opacity: .55; animation: none; }
/* paused: slow blink; stuck: shake, red blink */
.s-pause .rph-led { background: rgba(var(--g), .95); animation: rpPulse 1.3s steps(2) infinite; }
.s-err .rph-led { background: rgba(var(--g), 1); animation: rpPulse .7s steps(2) infinite; }
.s-err .rph-bot { animation: rpShake 2.4s ease-in-out infinite; transform-origin: 50% 80%; }
@keyframes rpShake { 0%, 60%, 100% { transform: rotate(-8deg); } 66% { transform: rotate(-3deg) translateX(3px); } 72% { transform: rotate(-12deg) translateX(-3px); } 78% { transform: rotate(-5deg) translateX(2px); } 84% { transform: rotate(-9deg); } }
/* the words and the chips */
.rp-say { position: absolute; left: 16px; right: 16px; bottom: 14px; display: flex; flex-direction: column; align-items: center; text-align: center; color: #F4F2FB; }
.rp-say b { font-family: var(--display, inherit); font-size: 21px; line-height: 1.15; } .rp-say small { color: #C9C4DF; font-size: 13.5px; font-weight: 700; margin-top: 2px; }
.rp-hcs { position: absolute; top: 12px; right: 12px; left: 12px; display: flex; justify-content: flex-end; gap: 6px; flex-wrap: wrap; }
.rp-hc { display: inline-flex; align-items: center; gap: 7px; padding: 6px 11px; border-radius: 14px; background: rgba(12,10,24,.6); color: #F1EFFA; font-size: 13px; font-weight: 800; box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
.rp-hc.warn { background: rgba(232,102,63,.9); color: #fff; } .rp-hc.low { color: #FFB4A6; }
.rp-batt { position: relative; width: 22px; height: 11px; border-radius: 3px; box-shadow: inset 0 0 0 1.6px currentColor; padding: 2px; display: flex; } .rp-batt::after { content: ""; position: absolute; right: -3px; top: 3px; width: 2px; height: 5px; border-radius: 1px; background: currentColor; }
.rp-batt i { display: block; height: 100%; border-radius: 1px; background: currentColor; }
@keyframes rpSpin { to { transform: rotate(360deg); } }
@media (min-width: 700px) { .rp-stage { height: 300px; } }
/* the control centre */
.rp-cc { display: grid; grid-template-columns: 112px minmax(0, 1fr); gap: 14px; align-items: center; padding: 14px; border-radius: 22px; background: var(--surface); }
.rp-cc.err { box-shadow: inset 0 0 0 2px var(--coral); }
.rp-ring { width: 112px; height: 112px; } .rp-ring circle { fill: none; stroke-width: 9; } .rp-ring .bg { stroke: var(--line); } .rp-ring .fg { stroke: var(--violet); stroke-linecap: round; }
.rp-ring text { text-anchor: middle; fill: var(--ink); } .rp-ring .big { font-size: 20px; font-weight: 800; } .rp-ring .small { font-size: 11.5px; fill: var(--muted); font-weight: 700; }
.rp-ccm { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.rp-k { font-size: 11.5px; letter-spacing: .08em; font-weight: 800; color: var(--violet); } .rp-cc.err .rp-k { color: var(--coral); }
.rp-ccm > b { font-family: var(--display, inherit); font-size: 22px; line-height: 1.15; } .rp-ccm > small { color: var(--muted); font-size: 13.5px; }
.rp-rbs { display: flex; gap: 10px; margin-top: 8px; flex-wrap: wrap; }
.rp-rb { width: 52px; height: 52px; border: 0; border-radius: 50%; background: var(--surface-2); color: var(--ink); display: grid; place-items: center; cursor: pointer; padding: 0; }
.rp-rb svg { width: 22px; height: 22px; } .rp-rb.main { background: var(--violet); color: #fff; box-shadow: 0 8px 18px color-mix(in srgb, var(--violet) 40%, transparent); }
/* the route */
.rp-route { display: flex; align-items: center; gap: 6px; overflow-x: auto; padding: 2px 2px 4px; scrollbar-width: none; }
.rp-route::-webkit-scrollbar { display: none; }
.rp-rt { flex: none; padding: 8px 12px; border-radius: 14px; background: var(--surface); display: flex; flex-direction: column; min-width: 0; }
.rp-rt b { font-size: 14px; white-space: nowrap; } .rp-rt small { font-size: 12px; color: var(--muted); }
.rp-rt.done b { color: var(--good); } .rp-rt.now { background: color-mix(in srgb, var(--violet) 22%, var(--surface)); box-shadow: inset 0 0 0 2px var(--violet); } .rp-rt.next { box-shadow: inset 0 0 0 1.5px var(--line); }
.rp-sep { color: var(--muted); opacity: .6; flex: none; }
/* suggestion, favourites, queue, link */
.rp-sug { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 12px 12px 12px 14px; border-radius: 20px; background: color-mix(in srgb, var(--coral) 14%, var(--surface)); }
.rp-sug b { display: block; } .rp-sug small { color: var(--muted); font-size: 13px; }
.rp-sic { width: 40px; height: 40px; border-radius: 14px; display: grid; place-items: center; background: color-mix(in srgb, var(--coral) 26%, transparent); color: var(--coral); } .rp-sic svg { width: 20px; height: 20px; }
.rp-go { min-height: 46px; padding: 0 16px; border: 0; border-radius: 16px; background: var(--coral); color: #1B1530; font: inherit; font-weight: 800; cursor: pointer; }
.rp-favs { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; } .rp-favs::-webkit-scrollbar { display: none; }
.rp-fav { flex: none; min-height: 44px; padding: 0 14px; border: 0; border-radius: 22px; background: var(--surface); color: var(--ink); font: inherit; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; } .rp-fav svg { width: 16px; height: 16px; color: var(--gold); }
.rp-q { display: flex; justify-content: space-between; align-items: center; gap: 10px; min-height: 48px; padding: 4px 6px 4px 14px; border-radius: 16px; background: color-mix(in srgb, var(--gold) 14%, var(--surface)); font-weight: 700; font-size: 14px; }
.rp-q button { min-height: 40px; padding: 0 12px; border: 0; border-radius: 12px; background: transparent; color: var(--muted); font: inherit; font-weight: 800; cursor: pointer; }
.rp-link { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 12px; align-items: center; min-height: 56px; padding: 8px 14px; border: 0; border-radius: 18px; background: var(--surface); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.rp-link > svg { width: 20px; height: 20px; color: var(--muted); } .rp-link b { display: block; font-size: 14.5px; } .rp-link small { color: var(--muted); font-size: 12.5px; } .rp-link i { font-style: normal; font-weight: 800; color: var(--violet); }
/* the house map */
.rp-map { display: flex; flex-direction: column; gap: 8px; }
.rp-mh { display: flex; align-items: center; gap: 8px; } .rp-mh h3 { margin: 0; font-size: 18px; flex: 1; }
.rp-q-help { width: 44px; height: 44px; border: 0; border-radius: 22px; background: var(--surface); color: var(--muted); font: inherit; font-weight: 800; font-size: 17px; cursor: pointer; }
.rp-seg { display: flex; padding: 3px; border-radius: 14px; background: var(--surface); }
.rp-seg button { min-height: 38px; padding: 0 12px; border: 0; border-radius: 11px; background: transparent; color: var(--muted); font: inherit; font-weight: 800; font-size: 13.5px; cursor: pointer; }
.rp-seg button[aria-pressed="true"] { background: var(--surface-2); color: var(--ink); }
.rp-mapslot { min-height: 160px; }
.rp-hint { margin: 0; color: var(--muted); font-size: 13px; text-align: center; }
.rp-plan { position: relative; border-radius: 20px; overflow: hidden; background: var(--surface); }
.rp-plan .hp-plan, .rp-plan .sec-scroll { margin: 0 !important; padding: 0 !important; overflow: hidden !important; scroll-snap-type: none !important; }
.rp-plan .sx-stage { position: relative; width: 100% !important; }
.rp-plan .sec-plan { width: 100%; min-width: 0 !important; height: auto; display: block; max-height: 64vh; }
.rp-plan.pick .sec-plan { cursor: pointer; -webkit-tap-highlight-color: transparent; }
.rp-chip { position: absolute; transform: translate(-50%, -50%); padding: 4px 10px; border-radius: 12px; background: rgba(15,14,25,.86); color: #F1EFFA; font-size: 12.5px; font-weight: 800; white-space: nowrap; text-align: center; line-height: 1.2; pointer-events: none; }
.rp-chip small { display: block; color: #C9C5DD; font-weight: 700; }
.rp-chip.now { background: #2D2950; box-shadow: 0 6px 18px rgba(0,0,0,.35); transform: translate(-50%, calc(-100% - 22px)); }
.rp-chip.num { width: 30px; height: 30px; padding: 0; border-radius: 15px; display: grid; place-items: center; background: #F6C243; color: #1B1530; font-size: 15px; box-shadow: 0 4px 12px rgba(0,0,0,.35); animation: rpPop .25s ease-out; }
@keyframes rpPop { from { transform: translate(-50%, -50%) scale(.4); } to { transform: translate(-50%, -50%) scale(1); } }
.rp-glow, .rp-halo { animation: rpPulse 2.2s ease-in-out infinite; }
@keyframes rpPulse { 0%, 100% { opacity: .35; } 50% { opacity: .85; } }
.rp-3d .m3h { min-height: 280px; }
.m3h-rb { position: absolute; transform: translate(-50%, -50%); width: 44px; height: 44px; border: 0; padding: 0; background: transparent; cursor: default; }
.m3h-rb i { position: absolute; left: 50%; top: 50%; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%; background: #F1EFFA; box-shadow: 0 0 0 5px #7C5CFF, 0 0 0 14px rgba(155,131,255,.28); }
.m3h-rb.live i { animation: rpPulse 2s ease-in-out infinite; }
.m3h-rb span { position: absolute; left: 50%; bottom: 40px; transform: translateX(-50%); padding: 5px 11px; border-radius: 12px; background: #2D2950; color: #F1EFFA; font-size: 12.5px; font-weight: 800; white-space: nowrap; box-shadow: 0 6px 18px rgba(0,0,0,.4); }
/* rooms as buttons (no house map) */
.rp-sec { display: flex; flex-direction: column; gap: 8px; } .rp-h { display: flex; justify-content: space-between; align-items: center; } .rp-h h3 { margin: 0; font-size: 18px; }
.rp-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.rp-r { min-height: 52px; padding: 6px 12px; border: 0; border-radius: 14px; background: var(--surface); color: var(--ink); font: inherit; text-align: left; display: flex; flex-direction: column; justify-content: center; cursor: pointer; }
.rp-r b { font-size: 14.5px; } .rp-r small { color: var(--muted); font-size: 12.5px; }
.rp-r.on { box-shadow: inset 0 0 0 2px var(--gold); background: color-mix(in srgb, var(--gold) 16%, var(--surface)); } .rp-r:disabled { cursor: default; }
/* care */
.rp-care { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 20px; background: var(--surface); }
.rp-cah { display: grid; grid-template-columns: 48px minmax(0, 1fr); gap: 12px; align-items: center; } .rp-cah b { display: block; } .rp-cah small { color: var(--muted); font-size: 13px; }
.rp-hr { width: 48px; height: 48px; } .rp-hr circle { fill: none; stroke-width: 5; } .rp-hr .bg { stroke: var(--line); } .rp-hr .fg { stroke-linecap: round; } .rp-hr text { text-anchor: middle; dominant-baseline: middle; font-size: 14px; font-weight: 800; fill: var(--ink); }
.rp-ci { display: flex; justify-content: space-between; align-items: center; gap: 10px; min-height: 52px; border-top: 1px solid var(--line); } .rp-ci a { display: block; font-size: 13px; color: var(--muted); }
/* the bar for picked rooms */
.rp-bar2 { position: sticky; bottom: 8px; z-index: 3; display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 22px; background: var(--surface-2); box-shadow: 0 -2px 0 var(--line), 0 14px 34px rgba(0,0,0,.4); animation: rpUp .22s ease-out; }
@keyframes rpUp { from { transform: translateY(24px); opacity: 0; } to { transform: none; opacity: 1; } }
.rp-b2h { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; } .rp-b2h b { font-size: 15px; line-height: 1.9; }
.rp-num { display: inline-grid; place-items: center; width: 22px; height: 22px; margin: 0 5px 0 2px; border-radius: 11px; background: #F6C243; color: #1B1530; font-size: 12.5px; }
.rp-clr { min-height: 40px; padding: 0 12px; border: 0; border-radius: 12px; background: transparent; color: var(--muted); font: inherit; font-weight: 800; cursor: pointer; }
.rp-b2m { display: flex; justify-content: space-between; align-items: center; gap: 10px; color: var(--muted); font-size: 13.5px; font-weight: 700; flex-wrap: wrap; }
.rp-by { display: inline-flex; align-items: center; gap: 6px; } .rp-by input { min-height: 40px; padding: 0 8px; border: 0; border-radius: 12px; background: var(--surface); color: var(--ink); font: inherit; }
.rp-gobig { min-height: 52px; border: 0; border-radius: 16px; background: var(--violet); color: #fff; font: inherit; font-weight: 800; font-size: 16px; display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; width: 100%; }
.rp-gobig svg { width: 18px; height: 18px; } .rp-bar2.after .rp-gobig { background: var(--gold); color: #1B1530; }
/* the tabs */
.rp-tabs { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 4px; padding: 4px; border-radius: 18px; background: var(--surface); position: sticky; top: 0; z-index: 2; }
.rp-tabs button { position: relative; min-height: 52px; border: 0; border-radius: 14px; background: transparent; color: var(--muted); font: inherit; font-weight: 800; font-size: 12.5px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; cursor: pointer; }
.rp-tabs svg { width: 20px; height: 20px; } .rp-tabs button[aria-selected="true"] { background: var(--surface-2); color: var(--ink); box-shadow: 0 2px 8px rgba(0,0,0,.18); }
.rp-tabs button[aria-selected="true"] svg { color: var(--violet); }
.rp-dot { position: absolute; top: 5px; right: calc(50% - 22px); min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--coral); color: #fff; font-style: normal; font-size: 11px; line-height: 18px; }
.rp-tp { display: flex; flex-direction: column; gap: 10px; animation: rpFade .2s ease-out; }
@keyframes rpFade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.rp-th { display: flex; justify-content: space-between; align-items: center; gap: 8px; color: var(--muted); font-weight: 800; font-size: 13px; text-transform: uppercase; letter-spacing: .06em; }
.rp-mt { flex: 1; font-weight: 800; }
.rp-legend { flex: 1; display: flex; gap: 6px; justify-content: flex-end; } .rp-legend i { width: 12px; height: 12px; border-radius: 4px; } .lg-done { background: #3CCB83; } .lg-now { background: #9B83FF; } .lg-due { background: #FF8E70; }
/* settings */
.rp-set1 { display: flex; flex-direction: column; gap: 10px; padding: 14px; border-radius: 20px; background: var(--surface); }
.rp-s1h { display: flex; align-items: center; gap: 10px; } .rp-s1h b { font-size: 16px; }
.rp-sic.v { background: color-mix(in srgb, var(--violet) 20%, transparent); color: var(--violet); }
.rp-seg.big { padding: 4px; border-radius: 16px; background: var(--surface-2); } .rp-seg.big button { flex: 1; min-height: 48px; font-size: 16px; border-radius: 12px; }
.rp-seg.big button[aria-checked="true"] { background: var(--violet); color: #fff; box-shadow: 0 6px 14px color-mix(in srgb, var(--violet) 40%, transparent); }
.rp-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.rp-tile { position: relative; min-height: 112px; padding: 14px; border: 0; border-radius: 20px; background: var(--surface); color: var(--ink); font: inherit; text-align: left; display: flex; flex-direction: column; justify-content: space-between; gap: 10px; cursor: pointer; transition: background .2s; }
.rp-tile.on { background: color-mix(in srgb, var(--violet) 18%, var(--surface)); }
.rp-tic { width: 40px; height: 40px; border-radius: 14px; display: grid; place-items: center; background: var(--surface-2); color: var(--muted); } .rp-tic svg { width: 21px; height: 21px; }
.rp-tile.on .rp-tic { background: var(--violet); color: #fff; }
.rp-tt b { display: block; font-size: 15px; line-height: 1.2; } .rp-tt small { color: var(--muted); font-size: 12.5px; font-weight: 700; }
.rp-sw { position: absolute; top: 18px; right: 14px; width: 40px; height: 24px; border-radius: 12px; background: var(--line); transition: background .2s; }
.rp-sw::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.3); transition: transform .2s; }
.rp-tile.on .rp-sw { background: var(--violet); } .rp-tile.on .rp-sw::after { transform: translateX(16px); }
.rp-tile:disabled, .rp-seg.big button:disabled { cursor: default; opacity: .75; }
.rp-tile.busy, .rp-seg.big button.busy { opacity: .6; }
/* parts */
.rp-parts { display: flex; flex-direction: column; gap: 12px; padding: 14px; border-radius: 20px; background: var(--surface); }
.rp-ph { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; } .rp-ph b { font-size: 14.5px; } .rp-ph small { color: var(--muted); font-size: 12.5px; font-weight: 700; }
.rp-pb { display: block; height: 8px; margin-top: 6px; border-radius: 4px; background: var(--line); overflow: hidden; } .rp-pb i { display: block; height: 100%; border-radius: 4px; background: var(--good); }
.rp-part.soon .rp-pb i { background: var(--warn); } .rp-part.due .rp-pb i, .rp-part.overdue .rp-pb i { background: var(--coral); } .rp-part.due small, .rp-part.overdue small { color: var(--coral); }
.rp-ci.due b, .rp-ci.overdue b { color: var(--coral); }
/* stats */
.rp-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.rp-stat { padding: 16px; border-radius: 20px; background: var(--surface); display: flex; flex-direction: column; gap: 4px; }
.rp-stat b { font-family: var(--display, inherit); font-size: 28px; line-height: 1; } .rp-stat b small { font-size: 14px; color: var(--muted); } .rp-stat span { color: var(--muted); font-size: 13px; font-weight: 700; }
.rp-last { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 12px; align-items: center; padding: 14px; border-radius: 20px; background: var(--surface); } .rp-last b { display: block; } .rp-last small { color: var(--muted); font-size: 13px; }
@media (min-width: 700px) { .rp-tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); } .rp-stats { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
/* Hjem's note */
.rp-notes { display: flex; flex-direction: column; gap: 8px; }
.rp-note { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 12px; align-items: center; }
.rp-note b { display: block; } .rp-note small { color: var(--muted); font-size: 13px; }
.rp-note .rp-sic.ok { background: color-mix(in srgb, var(--good) 22%, transparent); color: var(--good); }
.rp-nb { display: flex; gap: 6px; } .rp-nb .btn { min-height: 44px; }
@media (max-width: 420px) { .rp-note { grid-template-columns: auto minmax(0, 1fr); } .rp-nb { grid-column: 1 / -1; justify-content: flex-end; } }
/* a room's popup */
.rp-here { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; margin: 0 0 10px; padding: 0 14px; border: 0; border-radius: 16px; background: color-mix(in srgb, var(--violet) 14%, var(--surface-2)); color: var(--ink); font: inherit; font-weight: 800; text-align: left; cursor: pointer; }
.rp-here svg { width: 20px; height: 20px; color: var(--violet); flex: none; } .rp-here small { color: var(--muted); font-weight: 700; } .rp-here.on { cursor: default; }
/* sheets */
.rp-links, .rp-help { display: flex; flex-direction: column; gap: 10px; } .rp-links h2, .rp-help h2 { margin: 0; } .rp-links p, .rp-help p { margin: 0; color: var(--muted); }
.rp-lk { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 10px; align-items: center; min-height: 52px; }
.rp-lk select { min-height: 44px; border-radius: 12px; border: 0; background: var(--surface-2); color: var(--ink); font: inherit; padding: 0 8px; }
@media (prefers-reduced-motion: reduce) {
  .rp-lbot { transition: none !important; }
  .rph *, .rph-bot, .rph-ring::after, .rp-glow, .rp-halo, .m3h-rb.live i, .rp-chip.num, .rp-bar2, .rp-mbot * { animation: none !important; }
  .rph-parts { display: none; }
}
`;
const en = {
  Kort: "Map", "Støvsuger {room}": "Cleaning {room}", Støvsuger: "Cleaning", "På pause": "Paused", "På vej hjem": "Going home", "I stationen": "Docked", Klar: "Ready",
  "ikke endnu": "not yet", "i dag {t}": "today {t}", "i går": "yesterday", "for {n} dage siden": "{n} days ago", "{n} min": "{n} min", "ca. {n} min": "about {n} min", "{h} t {m} min": "{h} h {m} min",
  "Tryk på rummene på kortet": "Tap the rooms on the map", "ca. {d} · færdig ca. {t}": "about {d} · done about {t}", Annullér: "Cancel", Start: "Start", "Færdig ca. {t}": "Done about {t}",
  Pause: "Pause", Fortsæt: "Resume", "Næste rum": "Next room", Hjem: "Home", "Vælg rum": "Pick rooms", "{n} rum trænger": "{n} rooms need it", "ca. {d}": "about {d}", "Støvsug dem nu": "Clean them now",
  Rum: "Rooms", "Eller tryk Vælg rum": "Or tap Pick rooms", Favoritter: "Favourites", Pleje: "Care", "{n} nu": "{n} now", "Sådan gør du": "How to", Gjort: "Done",
  "Skift {part}": "Replace {part}", "Rens {part}": "Clean {part}", "Tjek {part}": "Check {part}", filteret: "the filter", børsterne: "the brushes", sidebørsten: "the side brush", batteriet: "the battery", hjulene: "the wheels", beholderen: "the bin", kontakterne: "the contacts", moppen: "the pad",
  "{robot} støvsuger {rooms}": "{robot} is cleaning {rooms}", "Robotten kunne ikke startes": "The robot could not be started", "Robotten støvsuger de rum, der trænger": "The robot is cleaning the rooms that need it",
  "1 rum er ikke på kortet": "1 room is not on the map", "{n} rum er ikke på kortet": "{n} rooms are not on the map", "3D-hus": "3D house", Tegning: "Drawing", Huskortet: "The house map", Kortet: "The map",
  "Bagefter: {rooms}": "Afterwards: {rooms}", "Kommer bagefter: {rooms}": "Coming afterwards: {rooms}", "Sæt i kø til bagefter": "Queue for afterwards", "Tryk på rum for at sætte dem i kø til bagefter.": "Tap rooms to queue them for afterwards.",
  "Det kunne ikke gemmes": "It could not be saved", "Find den, ret den, og send den hjem": "Find it, free it and send it home", "Find robotten": "Find the robot", Automatisk: "Automatic", Fjern: "Remove",
  Forbind: "Link", "Forbind rum": "Link rooms", "Færdig med det hele ca. {t}": "All done about {t}", Gem: "Save", HJÆLP: "HELP", KLAR: "READY", "STØVSUGER NU": "CLEANING NOW",
  "Hvad viser kortet?": "What does the map show?", "Hvilket rum i huset er robottens rum?": "Which room in the house is each of the robot's rooms?", "Ikke et rum i huset": "Not a room in the house",
  "Inden kl.": "Done by", "Kør nu": "Go now", "Planlæg inden {t}": "Plan to finish by {t}", "Pleje · {n} nu": "Care · {n} now", "Robotten har det godt": "The robot is in good shape", "Sundhed {n} af 100": "Health {n} of 100",
  "Robotten kunne ikke planlægges": "The robot could not be planned", "{robot} er færdig inden {t}": "{robot} will be done by {t}", Ruten: "The route", Ryd: "Clear", "Send hjem": "Send home",
  "Sidder fast": "Stuck", "Sidder fast i {room}": "Stuck in {room}", "Skift til Tegning for at vælge rum.": "Switch to Drawing to pick rooms.", "Start hele huset": "Clean the whole house",
  "Tryk på rum på kortet, eller start hele huset": "Tap rooms on the map, or clean the whole house", "Tryk på rummene i den rækkefølge, robotten skal tage dem.": "Tap the rooms in the order the robot should take them.",
  "Valgte rum": "Picked rooms", batteri: "battery", klaret: "done", nu: "now", tilbage: "left", "færdig ca. {t}": "done about {t}", "god tid kl. {t}": "good time {t}", "tager ca. {d}": "takes about {d}", "{room} trænger": "{room} needs it",
  "Robotten siger ikke, hvor i rummet den er – den vises midt i rummet.": "The robot does not say where in a room it is – it is shown in the middle of the room.",
  "det samme hus i 3D med robotten, der hvor den er nu. Til at se, ikke til at vælge.": "the same house in 3D with the robot where it is now. For looking, not for picking.",
  "husets plan set fra oven med robottens rum lagt ind. Grøn: klaret i dag. Lilla: nu og næste. Orange: trænger. Tryk på rum for at vælge dem.": "the house's plan from above with the robot's rooms on it. Green: done today. Purple: now and next. Orange: needs it. Tap rooms to pick them.",
  "Robotten er her nu": "The robot is here now", "Støvsug {room} bagefter": "Vacuum {room} afterwards", "Støvsug {room}": "Vacuum {room}",
  Åbn: "Open", "Find den": "Find it", OK: "OK", "Den venter på hjælp": "It is waiting for help", "{robot} sidder fast i {room}": "{robot} is stuck in {room}", "{robot} sidder fast": "{robot} is stuck", "{robot} er færdig": "{robot} is done",
  "Suger i {room}": "Cleaning {room}", Suger: "Cleaning", Lader: "Charging", "Klar i stationen": "Ready in the dock", "Næste tur {t}": "Next run {t}", "næste tur {t}": "next run {t}", "i dag": "today", "i morgen": "tomorrow",
  "Beholderen er fuld": "The bin is full", Indstillinger: "Settings", Tal: "Numbers", Robotten: "The robot", "Sådan arbejder robotten": "How the robot works", "Hvad betyder indstillingerne?": "What do the settings mean?",
  Gennemløb: "Passes", Kanter: "Edges", "Gør altid færdig": "Always finish", "Spar strøm": "Eco charge", "Sæt planen på pause": "Pause the schedule", Børnesikring: "Child lock", Auto: "Auto", "1×": "1×", "2×": "2×",
  "Planen kører ikke": "The schedule is paused", "Planen kører": "The schedule runs", Til: "On", Fra: "Off", "{n} ting skal gøres": "{n} things to do", "Intet at gøre lige nu": "Nothing to do now", "Delenes liv": "Life of the parts", "{n} t tilbage": "{n} h left",
  Filter: "Filter", Børster: "Brushes", Sidebørste: "Side brush", Moppe: "Pad", "I dag": "Today", "Dage i træk": "Days in a row", "Ture på 30 dage": "Runs in 30 days", "I alt": "In all", "Sidste tur": "Last run", gennemført: "completed", afbrudt: "cancelled", fejlede: "failed", "Ingen tal endnu": "No numbers yet",
  "hvor mange gange den kører hvert sted. Auto: den vælger selv efter, hvor beskidt der er.": "how many times it goes over each spot. Auto: it decides by how dirty it is.",
  "en ekstra tur langs væggene med sidebørsten.": "an extra round along the walls with the side brush.", "den gør turen færdig, selv om beholderen bliver fuld.": "it finishes the run even when the bin gets full.",
  "den lader langsommere og bruger mindre strøm i stationen.": "it charges slower and uses less power in the dock.", "robottens egen plan i appen kører ikke, før du slår den til igen.": "the robot's own schedule in its app does not run until you turn it back on.",
  "knapperne på selve robotten virker ikke.": "the buttons on the robot itself do not work.",
  "Tøm beholderen": "Empty the bin",
  "Klar til en tur": "Ready for a run",
};
const inputs = {
  "rp-by"(el, ev, ctx) {
    if (!pick) return;
    pick.by = el.value || "";
    const b = el.closest(".rp-bar2")?.querySelector(".rp-gobig span");
    if (b) b.textContent = goLabel(ctx, pick.by);
  },
};
export default { id: "rplus", views: {}, acts, inputs, init, css, en };
