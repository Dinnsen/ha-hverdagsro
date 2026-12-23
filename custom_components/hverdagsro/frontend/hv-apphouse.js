/* Hverdagsro – Apparater, the house overview (0.32.0; the prototype ApparaterV2).
   A full-bleed integrated top (the page's own logo/menu/profile row lies over it): the date and time, "Apparater",
   what runs, waits for the night and doesn't answer; the house as a row of rooms (only rooms that have appliances,
   grouped by applianceRoom() and ordered by their place in Husbyggeren or by name), each with its appliances as live
   minis – tap a room to show only its appliances; and tonight's prices (the household's quarter hours from now to
   "færdig senest", the cheapest three hours, the plans and what is running). Below: the appliances room by room as
   living tiles; running, planned and alerting ones are wide. Tap → the appliance's board (hv-appboard.js).
   Editing (order, picking, adding) is 0.31.0's, from hv-appliances.js.

   houseOverview(ctx) → html of the page */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import * as AP from "./hv-appliances.js";
import * as Board from "./hv-appboard.js";
import * as Cheap from "./hv-cheap.js";
import * as Elpris from "./hv-elpris.js";
import * as Roomkit from "./hv-roomkit.js";
import { own } from "./hv-text.js";

let pick = null; // the room shown alone (tap in the house), null = the whole house
let woke = false; // the house wakes up room by room once per visit
const AROUND = "__rundt";

/* The rooms in reading order: Husbyggeren's rooms by their place (top to bottom, left to right), areas by name. */
function roomInfo(ctx) {
  let rooms = [];
  try {
    rooms = Roomkit.allRooms(ctx);
  } catch (e) {
    rooms = [];
  }
  const pos = (r) => {
    const pts = Array.isArray(r.pts) ? r.pts : null;
    if (!pts || !pts.length) return null;
    return [Math.min(...pts.map((p) => p[1])), Math.min(...pts.map((p) => p[0]))];
  };
  const order = rooms
    .map((r, i) => ({ r, i, p: pos(r) }))
    .sort((a, b) => (a.p && b.p ? a.p[0] - b.p[0] || a.p[1] - b.p[1] : a.p ? -1 : b.p ? 1 : String(a.r.name).localeCompare(String(b.r.name), ctx.locale())))
    .map((x) => x.r);
  const idx = new Map(order.map((r, i) => [r.id, i]));
  const name = (id) => {
    if (id === AROUND) return ctx.t("Rundt i huset");
    if (id === AP.LOFT) return ctx.t("Loftet");
    const r = order.find((x) => x.id === id) || Roomkit.findRoom(ctx, id);
    return r?.name || ctx.hass?.areas?.[String(id).replace(/^area:/, "")]?.name || String(id).replace(/^area:/, "");
  };
  return { idx, name };
}

function rows(ctx) {
  const list = (ctx.data.appliances || []).filter((a) => a && a.entity && !a.hidden);
  return list.map((a) => {
    const m = Board.boardModel(ctx, a, { watch: false });
    return { a, m, w: Board.summary(ctx, a, m), room: AP.applianceRoom(ctx, a) || AROUND };
  });
}
function groupsOf(ctx, R, info) {
  const map = new Map();
  for (const r of R) {
    if (!map.has(r.room)) map.set(r.room, []);
    map.get(r.room).push(r);
  }
  return [...map.entries()]
    .map(([id, items]) => ({ id, name: info.name(id), items }))
    .sort((a, b) => (a.id === AROUND) - (b.id === AROUND) || (info.idx.get(a.id) ?? 999) - (info.idx.get(b.id) ?? 999) || a.name.localeCompare(b.name, ctx.locale()));
}

/* ------------------------------------------------------------------ the top */
function headHtml(ctx, R, editing) {
  const now = new Date();
  const day = ctx.fmt.day(now), date = ctx.fmt.date(now, { day: "numeric", month: "short" });
  const runs = R.filter((r) => r.w.tone === "run").length, plans = R.filter((r) => r.w.tone === "plan").length, off = R.filter((r) => r.m.offline).length;
  const sum = [
    runs ? `<span><i class="ap2-dot" style="background:#58C98E"></i>${esc(ctx.t("{n} kører", { n: runs }))}</span>` : "",
    plans ? `<span>${svg("moon")}${esc(plans === 1 ? ctx.t("1 venter på natten") : ctx.t("{n} venter på natten", { n: plans }))}</span>` : "",
    off ? `<span><i class="ap2-dot" style="background:#F59E0B"></i>${esc(ctx.t("{n} svarer ikke", { n: off }))}</span>` : "",
  ].filter(Boolean);
  if (!sum.length && R.length) sum.push(`<span><i class="ap2-dot" style="background:#B9A8FF"></i>${esc(ctx.t("Alt er stille"))}</span>`);
  return `<div class="ap2-head ap2-in"><div><span class="ap2-eye">${esc(`${day.charAt(0).toUpperCase() + day.slice(1)} ${date} · ${ctx.fmt.time(now)}`)}</span><h1>${esc(ctx.t("Apparater"))}</h1></div><span class="ap2-n">${esc(R.length ? ctx.t("{n} i huset", { n: R.length }) : "")}</span>${
    ctx.isParent ? `<button class="ap2-edit" data-act="ap-editmode" aria-pressed="${editing}" aria-label="${esc(editing ? ctx.t("Færdig") : ctx.t("Tilpas"))}">${svg(editing ? "check" : "edit")}<span>${esc(editing ? ctx.t("Færdig") : ctx.t("Tilpas"))}</span></button>` : ""
  }</div>${sum.length && !editing ? `<div class="ap2-sum ap2-in" style="animation-delay:.05s">${sum.join("")}</div>` : ""}`;
}

/* The house: a roof over a facade of rooms with their appliances, alive. */
function houseHtml(ctx, G0) {
  if (!G0.length) return "";
  // the loft's appliances (ventilation) up in the roof; the rooms below
  const loft = G0.find((g) => g.id === AP.LOFT), G = G0.filter((g) => g !== loft);
  const n = G.length || 1, wide = !ctx.narrow && (ctx.host?.clientWidth || innerWidth) >= 900;
  const cols = wide ? Math.min(n, 6) : n <= 4 ? n : n <= 6 ? 3 : 4;
  const cell = (g, i, cls = "") => {
    const run = g.items.some((r) => r.w.tone === "run"), plan = g.items.some((r) => r.w.tone === "plan"), alert = g.items.some((r) => r.w.tone === "alert");
    const on = pick === g.id, other = pick && !on;
    const minis = g.items.slice(0, 4).map((r) => `<span class="ap2-mini${r.m.offline ? " dim" : ""}">${AP.apArt(r.a.kind, { run: r.w.tone === "run", temp: r.m.temp, door: r.m.door, battery: r.m.battery, key: r.m.st.key, light: r.m.lightOn, cool: /cool/.test(String(r.m.cs?.attributes?.hvac_action || "")) })}</span>`).join("");
    const more = g.items.length > 4 ? `<span class="ap2-more">+${g.items.length - 4}</span>` : "";
    const say = g.items.map((r) => `${r.a.name || ctx.name(r.a.entity)}: ${r.w.sub}`).join(", ");
    return `<button class="ap2-cell${run ? " run" : ""}${on ? " on" : ""}${other ? " other" : ""}${woke ? "" : " wake"}" style="--i:${i}" data-act="ap2-room" data-id="${esc(g.id)}" aria-pressed="${on}" aria-label="${esc(`${g.name}: ${say}. ${on ? ctx.t("Vis hele huset") : ctx.t("Vis kun {room}", { room: g.name.toLowerCase() })}`)}"><span class="ap2-cn">${esc(g.name)}</span>${plan ? `<span class="ap2-moon">${svg("moon")}</span>` : alert ? `<i class="ap2-warn"></i>` : ""}<span class="ap2-minis">${minis}${more}</span></button>`.replace('class="ap2-cell', `class="ap2-cell${cls}`);
  };
  const cells = G.map((g, i) => cell(g, i)).join("");
  const attic = loft ? cell(loft, G.length, " ap2-loft") : "";
  return `<div class="ap2-house ap2-in${loft ? " has-loft" : ""}" style="animation-delay:.08s">${attic}<svg class="ap2-roof" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true"><path d="M1 19.5 L50 1 L99 19.5 Z" fill="#2A2650" stroke="#4B4684" stroke-width=".6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg><svg class="ap2-sky" viewBox="0 0 60 40" aria-hidden="true"><circle cx="44" cy="14" r="7" fill="#F6E7B8" opacity=".9"/><g fill="#fff" opacity=".6"><circle cx="10" cy="8" r=".9"/><circle cx="26" cy="22" r=".8"/><circle cx="56" cy="34" r=".9"/></g></svg><div class="ap2-facade" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${cells}</div><div class="ap2-ground"></div></div>`;
}

/* Tonight: the quarter-hour prices from this hour to "færdig senest", the cheapest three hours, plans and runs. */
function priceHtml(ctx, R) {
  let slots = [];
  try {
    slots = Cheap.priceSlots(ctx);
  } catch (e) {
    slots = [];
  }
  if (!slots.length) return "";
  const now = Date.now(), until = +Cheap.nextDeadline(new Date(), ctx);
  const h0 = new Date(now);
  h0.setMinutes(0, 0, 0);
  const Q = slots.map((s) => ({ at: +s.at, end: +s.end || +s.at + Cheap.Q, p: s.p, kind: s.kind }));
  const win = Q.filter((s) => s.at >= +h0 && s.at < until);
  if (win.length < 8) return "";
  const from = win[0].at, to = win[win.length - 1].at + Cheap.Q, span = to - from;
  const pct = (t) => `${(((Math.max(from, Math.min(to, t)) - from) / span) * 100).toFixed(2)}%`;
  const g = Math.ceil(win.length / 40);
  const bars = [];
  for (let i = 0; i < win.length; i += g) {
    const part = win.slice(i, i + g);
    bars.push({ at: part[0].at, end: part[part.length - 1].at + Cheap.Q, p: part.reduce((t, x) => t + x.p, 0) / part.length, fc: part.some((x) => x.kind !== "day") });
  }
  const ps = bars.map((b) => b.p).sort((a, b) => a - b), lo = ps[0], hi = ps[ps.length - 1];
  const q1 = ps[Math.floor(ps.length / 3)], q2 = ps[Math.floor((ps.length * 2) / 3)];
  const cur = Q.find((s) => s.at <= now && now < s.end);
  const best = Cheap.cheapestWindow(slots, 180, { until });
  const barsHtml = bars
    .map((b) => {
      const h = hi > lo ? 6 + ((b.p - lo) / (hi - lo)) * 34 : 20;
      const col = b.p <= q1 ? "#58C98E" : b.p <= q2 ? "#E8C25A" : "#F09A6A";
      return `<i class="${b.fc ? "fc" : ""}" style="height:${h.toFixed(0)}px;background:${col};opacity:${b.end <= now ? 0.35 : 1}"></i>`;
    })
    .join("");
  // What is booked into the night: plans and running programmes with their finish.
  const blocks = [];
  for (const r of R) {
    if (r.w.tone === "plan" && r.m.planStart && r.m.planEnd) blocks.push({ a: +r.m.planStart, b: +r.m.planEnd, l: r.a.name || ctx.name(r.a.entity), c: "#C9BDFF" });
    else if (r.w.tone === "run" && (r.m.finish || r.m.left != null)) blocks.push({ a: now, b: r.m.finish ? +r.m.finish : now + r.m.left * 60000, l: r.a.name || ctx.name(r.a.entity), c: "#FFB08A" });
  }
  const lanes = blocks.filter((b) => b.b > from && b.a < to).slice(0, 3);
  const lanesHtml = lanes.map((b, j) => `<span class="ap2-blk" style="left:${pct(b.a)};width:calc(${pct(b.b)} - ${pct(b.a)});top:${j * 17}px;--c:${b.c}"><small>${esc(b.l)}</small><i></i></span>`).join("");
  const hours = span / 3600e3, stepH = hours <= 10 ? 2 : hours <= 18 ? 3 : 4;
  const ticks = [];
  const t0 = new Date(from);
  t0.setMinutes(0, 0, 0);
  for (let t = +t0; t <= to; t += 3600e3) {
    const d = new Date(t);
    if (d.getHours() % stepH === 0 && t >= from) ticks.push(`<span style="left:${pct(t)}">${String(d.getHours()).padStart(2, "0")}</span>`);
  }
  const untilTxt = ctx.fmt.time(new Date(until));
  const bestTxt = best.fits ? `${ctx.fmt.time(best.start)}–${ctx.fmt.time(best.end)}` : "–";
  const aria = [cur ? ctx.t("Strøm nu {p} kr/kWh", { p: ctx.fmt.num(cur.p, 2) }) : "", best.fits ? ctx.t("Billigste tre timer før {time}: {span}", { time: untilTxt, span: bestTxt }) : ""].filter(Boolean).join(". ");
  return `<button class="ap2-price ap2-in" style="animation-delay:.1s" data-act="ap2-price" aria-label="${esc(aria + ". " + ctx.t("Åbn elpriser"))}">
    <span class="ap2-ph"><span class="ap2-pnow"><small>${esc(ctx.t("Strøm nu"))}</small><b>${cur ? esc(ctx.fmt.num(cur.p, 2)) : "–"}</b><small> ${esc(ctx.t("kr/kWh"))}</small></span><span class="ap2-pbest"><small>${esc(ctx.t("Billigst 3 timer før {time}", { time: untilTxt }))}</small><b>${esc(bestTxt)}</b>${best.fits && best.avg != null ? `<small>${esc(ctx.t("{p} kr/kWh i snit", { p: ctx.fmt.num(best.avg, 2) }))}</small>` : ""}</span>${svg("go")}</span>
    ${lanes.length ? `<span class="ap2-lanes" style="height:${lanes.length * 17 + 2}px">${lanesHtml}</span>` : ""}
    <span class="ap2-bars">${best.fits ? `<span class="ap2-band" style="left:${pct(+best.start)};width:calc(${pct(+best.end)} - ${pct(+best.start)})"></span>` : ""}${barsHtml}<span class="ap2-nowl" style="left:${pct(now)}"></span></span>
    <span class="ap2-ticks">${ticks.join("")}</span></button>`;
}

/* ------------------------------------------------------------------ the rooms below */
function tileHtml(ctx, r, { wide, where = "" }) {
  const a = r.a, w = r.w, nm = a.name || ctx.name(a.entity);
  const say = `${nm}: ${w.sub}${w.extra ? ", " + w.extra : ""}`;
  return `<button class="ap2-tile t-${w.tone}${wide ? " wide" : ""}" data-act="ap-open" data-id="${esc(a.id)}" aria-label="${esc(ctx.t("Åbn {what}", { what: say }))}"><span class="ap2-art${r.m.offline ? " dim" : ""}">${AP.apArt(a.kind, { run: w.tone === "run", temp: r.m.temp, door: r.m.door, battery: r.m.battery, key: r.m.st.key, warn: r.m.x.filter, light: r.m.lightOn, cool: /cool/.test(String(r.m.cs?.attributes?.hvac_action || "")) })}${
    w.tone === "plan" ? `<span class="ap2-tm">${svg("moon")}</span>` : ""
  }</span><span class="ap2-tt">${where ? `<small class="ap2-where">${esc(where)}</small>` : ""}<b>${esc(nm)}</b><span class="ap2-sub">${esc(w.sub)}</span>${w.extra && wide ? `<small class="ap2-x">${esc(w.extra)}</small>` : ""}${
    w.pct != null && w.tone === "run" ? `<span class="ap2-pb"><i style="width:${Math.max(2, w.pct)}%"></i></span>` : ""
  }</span></button>`;
}
function bodyHtml(ctx, G, keepRooms = false) {
  const isWide = (r) => r.w.tone !== "idle";
  let groups = G;
  if (pick) groups = G.filter((g) => g.id === pick);
  // Rooms with a single appliance share one section ("Rundt i huset"), each tile saying where it stands.
  const singles = pick || keepRooms ? [] : groups.filter((g) => g.items.length === 1 && g.id !== AROUND);
  let merged = groups;
  if (singles.length >= 2) {
    const around = groups.find((g) => g.id === AROUND);
    const items = [...singles.map((g) => ({ ...g.items[0], where: g.name })), ...(around ? around.items : [])];
    merged = [...groups.filter((g) => !singles.includes(g) && g.id !== AROUND), { id: AROUND, name: ctx.t("Rundt i huset"), items, two: true }];
  }
  return merged
    .map((g, i) => {
      const head = pick
        ? `<button class="ap2-all" data-act="ap2-room" data-id="">${svg("house")}<span>${esc(ctx.t("Hele huset"))}</span></button>`
        : `<span class="ap2-cnt">${esc(g.items.length === 1 ? ctx.t("1 apparat") : ctx.t("{n} apparater", { n: g.items.length }))}</span>`;
      const items = g.items.slice().sort((p, q) => Number(isWide(q)) - Number(isWide(p)));
      return `<section class="ap2-group ap2-in" style="animation-delay:${(0.12 + i * 0.05).toFixed(2)}s"><div class="ap2-gh"><h2>${esc(g.name)}</h2>${head}</div><div class="ap2-grid${g.two ? " two" : ""}">${items.map((r) => tileHtml(ctx, r, { wide: !g.two && (isWide(r) || items.length === 1), where: r.where || "" })).join("")}</div></section>`;
    })
    .join("");
}

/* 0.81.0: the kitchen screen. The appliances room by room in the kitchen's order: the screen's own room first, then
   kitchen, utility room and living room by their room type, then the rest in the house's order. active = what runs,
   waits or wants a hand, in that order; tiles = the phone's tiles (as below on the Apparater page). */
const PRIO = ["kitchen", "utility", "living"];
const PANTRY = /viktualie|spisekammer|pantry|larder|speis/i;
export function kitchenAppliances(ctx, hereArea = null) {
  const R = rows(ctx), info = roomInfo(ctx);
  const G = groupsOf(ctx, R, info);
  const houseRooms = (ctx.data?.house?.rooms || []).length > 0;
  const rank = (g) => {
    if (g.id === AROUND) return 99;
    const r = Roomkit.findRoom(ctx, g.id);
    const area = r?.area || String(g.id).replace(/^area:/, "");
    if (hereArea && area === hereArea) return 0;
    // 0.82.1: a room's type only counts when the house says it; a type guessed from an area's name ("Værksted" →
    // utility room) counts only in a house without rooms of its own
    // the pantry is part of the kitchen (by its name: room types have no pantry)
    if (PANTRY.test(r?.name || g.name || "")) return 1.5;
    const typed = r && (!r.pseudo || !houseRooms);
    const i = typed ? PRIO.indexOf(r.rtype) : -1;
    return i < 0 ? 10 : i + 1;
  };
  const ranked = G.map((g, i) => ({ g, i, k: rank(g) })).sort((x, y) => x.k - y.k || x.i - y.i);
  const order = ranked.map((x) => x.g);
  // 0.82.0: the small and the big card show only the screen's room, the kitchen, the utility room and the living room
  let near = ranked.filter((x) => x.k <= PRIO.length).map((x) => x.g);
  if (!near.length) near = order.filter((g) => g.id !== AROUND); // a house without room types: all its rooms
  const nearIds = new Set(near.flatMap((g) => g.items.map((r) => r.a.id)));
  const tone = { run: 0, alert: 1, done: 1, plan: 2 };
  // in room order; inside a room the running one first
  const active = near.flatMap((g) => g.items.filter((r) => r.w.tone === "run" || r.w.tone === "plan" || (r.w.tone === "alert" && !r.m.offline)).sort((x, y) => (tone[x.w.tone] ?? 3) - (tone[y.w.tone] ?? 3))).map((r) => ({ ...r, roomName: info.name(r.room) }));
  const keep = pick;
  pick = null;
  let tiles = "";
  try {
    tiles = bodyHtml(ctx, near, true);
  } finally {
    pick = keep;
  }
  return { active, tiles, tone, nearIds, order };
}

export function houseOverview(ctx) {
  const editing = AP.isEditing(ctx);
  const R = rows(ctx);
  const info = roomInfo(ctx);
  const G = groupsOf(ctx, R, info);
  if (pick && !G.some((g) => g.id === pick)) pick = null;
  const top = `<section class="ap2-top"><div class="ap2-topin">${
    editing || !R.length ? headHtml(ctx, R, editing) : `<div class="ap2-l">${headHtml(ctx, R, editing)}${houseHtml(ctx, G)}</div><div class="ap2-r">${priceHtml(ctx, R)}</div>`
  }</div></section>`;
  const body = editing ? AP.editBody(ctx) : !R.length ? AP.emptyBody(ctx) : bodyHtml(ctx, G);
  woke = true;
  return `<div class="ap2">${top}<div class="ap2-body">${body}</div></div>`;
}

const acts = {
  "ap2-room": (el, e, ctx) => {
    const id = el.dataset.id || null;
    pick = !id || pick === id ? null : id;
    ctx.render();
  },
  "ap2-price": (el, e, ctx) => {
    let r = null;
    try {
      r = Elpris.openElpriser(ctx, { from: "apparater" });
    } catch (err) {
      console.error("Hverdagsro:", err);
    }
    // Until the Elpriser sheet is there: 0.31.0's price popup.
    if (!r && ctx.acts["en-price"]) ctx.acts["en-price"](el, e, ctx);
  },
};

const css = `
.ap2 { --ap2-ink: #1B1730; min-width: 0; }
.ap2-top { background: linear-gradient(180deg, #110F27 0%, #1B1838 50%, #27234D 100%); color: #fff; border-radius: 0 0 32px 32px; padding: calc(var(--hv-top, 82px) + 2px) 16px 18px; overflow: hidden; }
.ap2-topin { max-width: 1180px; margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
.ap2-l { display: grid; gap: 12px; min-width: 0; } .ap2-r { min-width: 0; display: grid; align-content: end; }
.ap2-head { display: flex; align-items: flex-end; gap: 10px; }
.ap2-head > div { flex: 1; min-width: 0; }
.ap2-eye { display: block; font-size: 11.5px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; line-height: 16px; color: #CFC9F2; }
.ap2-head h1 { margin: 0; font-family: var(--font-display); font-size: 30px; line-height: 34px; color: #fff; }
.ap2-n { font-size: 12.5px; font-weight: 700; color: #CFC9F2; line-height: 34px; white-space: nowrap; }
.ap2-edit { height: 40px; border: 0; border-radius: 14px; padding: 0 12px; background: rgba(255,255,255,.1); box-shadow: inset 0 0 0 1px rgba(255,255,255,.16); color: #fff; display: flex; align-items: center; gap: 6px; font: 800 13px/1 inherit; cursor: pointer; }
.ap2-edit .ic { width: 16px; height: 16px; }
@media (max-width: 480px) { .ap2-edit { width: 40px; padding: 0; justify-content: center; } .ap2-edit span { display: none; } }
.ap2-sum { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 13px; font-weight: 700; color: #ECE9FB; line-height: 18px; }
.ap2-sum span { display: flex; align-items: center; gap: 6px; } .ap2-sum .ic { width: 14px; height: 14px; color: #C9BDFF; }
.ap2-dot { width: 8px; height: 8px; border-radius: 4px; display: inline-block; }
.ap2-house { position: relative; padding-top: 40px; }
.ap2-roof { position: absolute; left: 0; right: 0; top: 0; width: 100%; height: 44px; }
.ap2-house.has-loft { padding-top: 92px; } .ap2-house.has-loft .ap2-roof { height: 96px; }
.ap2-house .ap2-cell.ap2-loft { position: absolute; z-index: 1; left: 50%; top: 46px; width: 38%; min-height: 0; height: 44px; transform: translateX(-50%); flex-direction: row; align-items: center; gap: 6px; background: #3A2C52; }
.ap2-cell.ap2-loft .ap2-cn { flex: 1; padding-right: 0; } .ap2-cell.ap2-loft .ap2-minis { flex-wrap: nowrap; } .ap2-cell.ap2-loft .ap2-mini, .ap2-cell.ap2-loft .ap2-mini .ap-svg { width: 30px; height: 30px; }
.ap2-sky { position: absolute; right: 0; top: -6px; width: 60px; height: 40px; }
.ap2-facade { position: relative; display: grid; gap: 4px; padding: 4px; background: #1C1940; border: 2px solid #4B4684; border-top: 0; border-radius: 0 0 4px 4px; margin: 0 8px; }
.ap2-ground { height: 10px; margin: 0 -16px; background: #151231; }
.ap2-cell { position: relative; min-width: 0; overflow: hidden; min-height: 72px; border: 0; border-radius: 4px; padding: 4px 5px; background: #2C2958; color: #F3F1FF; display: flex; flex-direction: column; justify-content: space-between; align-items: stretch; text-align: left; cursor: pointer; transition: background .5s ease, box-shadow .3s ease, opacity .3s; -webkit-tap-highlight-color: transparent; }
.ap2-cell:nth-child(odd) { background: #3A2C52; }
.ap2-cell.run { background: radial-gradient(80% 70% at 50% 80%, rgba(255,154,90,.38), transparent 70%), #3A2C52; }
.ap2-cell.on { box-shadow: inset 0 0 0 2px #fff; background-color: #3E3A70; animation: ap2pick 1.2s ease-out 1 both; }
.ap2-cell.other { opacity: .5; }
.ap2-cell:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
.ap2-cell.wake::after { content: ""; position: absolute; inset: 0; border-radius: 4px; background: #110F27; animation: ap2wake 1.1s ease-out both; animation-delay: calc(.15s + var(--i) * .12s); pointer-events: none; }
@keyframes ap2wake { from { opacity: 1; } to { opacity: 0; } }
@keyframes ap2pick { 0% { box-shadow: inset 0 0 0 2px #fff, 0 0 0 0 rgba(255,230,170,.55); } 100% { box-shadow: inset 0 0 0 2px #fff, 0 0 0 14px rgba(255,230,170,0); } }
.ap2-cn { font-size: 11px; font-weight: 700; line-height: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: 16px; }
.ap2-moon { position: absolute; right: 4px; top: 4px; width: 16px; height: 16px; color: #F7E7B0; } .ap2-moon .ic { width: 14px; height: 14px; }
.ap2-warn { position: absolute; right: 6px; top: 7px; width: 7px; height: 7px; border-radius: 4px; background: #F59E0B; }
.ap2-minis { display: flex; align-items: flex-end; gap: 2px; flex-wrap: wrap; }
.ap2-mini { width: 28px; height: 28px; display: block; } .ap2-mini .ap-svg { width: 28px; height: 28px; } .ap2-mini.dim { filter: grayscale(.85); opacity: .55; }
.ap2-more { font-size: 11px; font-weight: 800; color: #CFC9F2; align-self: center; }
.ap2-price { width: 100%; border: 0; border-radius: 20px; background: rgba(255,255,255,.07); box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); color: #fff; padding: 12px; display: flex; flex-direction: column; gap: 6px; text-align: left; cursor: pointer; font: inherit; transition: transform .18s ease-out; }
.ap2-price:active { transform: scale(.98); }
.ap2-ph { display: flex; align-items: flex-start; gap: 10px; } .ap2-ph > .ic { width: 18px; height: 18px; color: #CFC9F2; flex: none; margin-top: 16px; }
.ap2-pnow { flex: 1; min-width: 0; } .ap2-pnow small, .ap2-pbest small { font-size: 11.5px; font-weight: 700; color: #CFC9F2; line-height: 16px; }
.ap2-pnow small:first-child { display: block; } .ap2-pnow b { font: 800 26px/30px var(--font-display); }
.ap2-pbest { text-align: right; display: flex; flex-direction: column; } .ap2-pbest b { font: 800 19px/24px var(--font-display); color: #8EE3B5; }
.ap2-lanes { position: relative; display: block; }
.ap2-blk { position: absolute; display: flex; flex-direction: column; gap: 1px; min-width: 6px; }
.ap2-blk small { font-size: 10.5px; font-weight: 800; line-height: 9px; white-space: nowrap; color: var(--c); overflow: visible; }
.ap2-blk i { display: block; height: 4px; border-radius: 2px; background: var(--c); }
.ap2-bars { position: relative; display: flex; align-items: flex-end; gap: 2px; height: 42px; }
.ap2-bars i { flex: 1; border-radius: 3px 3px 1px 1px; min-width: 2px; }
.ap2-bars i.fc { background-image: repeating-linear-gradient(135deg, rgba(255,255,255,.28) 0 3px, transparent 3px 6px) !important; }
.ap2-band { position: absolute; top: -2px; bottom: 0; border-radius: 8px; background: rgba(88,201,142,.14); box-shadow: inset 0 0 0 1.5px rgba(142,227,181,.6); }
.ap2-nowl { position: absolute; top: -4px; bottom: 0; width: 2px; margin-left: -1px; border-radius: 1px; background: #fff; }
.ap2-ticks { position: relative; display: block; height: 14px; font-size: 11px; font-weight: 700; color: #CFC9F2; }
.ap2-ticks span { position: absolute; top: 0; transform: translateX(-50%); }
.ap2-body { max-width: 1180px; margin: 0 auto; padding: 16px 14px 0; display: flex; flex-direction: column; gap: 18px; }
.ap2-body > .card, .ap2-body > .ap-tiles, .ap2-body > .ap-edhint { margin-top: 0; }
.ap2-gh { display: flex; justify-content: space-between; align-items: center; gap: 10px; min-height: 26px; margin: 0 0 10px; }
.ap2-gh h2 { margin: 0; font-family: var(--font-display); font-size: 21px; line-height: 26px; }
.ap2-cnt { font-size: 12px; font-weight: 700; color: var(--muted); }
.ap2-all { height: 44px; margin: -9px 0; padding: 0 14px; border: 0; border-radius: 14px; background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); color: var(--ink); font: 800 13px/1 inherit; display: flex; align-items: center; gap: 6px; cursor: pointer; } .ap2-all .ic { width: 16px; height: 16px; }
.ap2-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-flow: row dense; gap: 8px; }
.ap2-grid.two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.ap2-tile { min-height: 150px; border: 0; border-radius: 20px; background: var(--surface); color: var(--ink); box-shadow: var(--r5-card-shadow); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; padding: 10px 6px; text-align: center; cursor: pointer; font: inherit; min-width: 0; transition: transform .18s ease-out; -webkit-tap-highlight-color: transparent; }
.ap2-tile:active { transform: scale(.96); } .ap2-tile:focus-visible { outline: 3px solid var(--violet); outline-offset: 2px; }
.ap2-tile.wide { grid-column: span 2; min-height: 124px; flex-direction: row; justify-content: flex-start; text-align: left; gap: 10px; padding: 10px; }
.ap2-grid.two .ap2-tile.wide { grid-column: span 1; } .ap2-grid.two .ap2-tile { min-height: 124px; }
.ap2-tile.t-run { box-shadow: inset 0 0 0 2px rgba(47,181,122,.5), var(--r5-card-shadow); }
.ap2-art { position: relative; flex: none; width: 64px; height: 64px; padding: 5px; box-sizing: border-box; border-radius: 16px; background: linear-gradient(160deg, color-mix(in srgb, #6250D6 12%, var(--surface-2)), var(--surface-2)); display: grid; place-items: center; }
.ap2-art .ap-svg { width: 100%; height: 100%; } .ap2-art.dim .ap-svg { filter: grayscale(.85); opacity: .6; }
.ap2-tm { position: absolute; right: -4px; top: -4px; width: 22px; height: 22px; border-radius: 11px; background: #2B2650; color: #F7E7B0; display: grid; place-items: center; } .ap2-tm .ic { width: 13px; height: 13px; }
.ap2-tt { display: flex; flex-direction: column; align-items: center; gap: 1px; width: 100%; min-width: 0; }
.ap2-tile.wide .ap2-tt { align-items: flex-start; flex: 1; }
.ap2-tt b { font-size: 13.5px; font-weight: 800; line-height: 18px; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ap2-tile.wide .ap2-tt b { font-size: 14.5px; }
.ap2-where { font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; line-height: 14px; color: var(--muted); }
.ap2-sub { font-size: 12px; font-weight: 700; line-height: 16px; color: var(--muted); max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.t-run .ap2-sub { color: #1C7A4F; } .t-plan .ap2-sub { color: #4B3AA8; } .t-alert .ap2-sub { color: #8A3B12; }
.ap2-x { font-size: 12px; font-weight: 600; line-height: 16px; color: var(--muted); max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ap2-pb { display: block; width: 100%; height: 6px; border-radius: 3px; background: color-mix(in srgb, var(--ink) 8%, var(--surface)); margin-top: 6px; overflow: hidden; } .ap2-pb i { display: block; height: 100%; border-radius: 3px; background: linear-gradient(90deg, #3B82F6, #7FD1FF); }
.ap2-in { animation: ap2in .55s cubic-bezier(.2,.9,.3,1) both; } @keyframes ap2in { from { opacity: 0; transform: translateY(12px); } }
:host([data-theme="dark"]) .t-run .ap2-sub, :host([data-theme="dark"]) .t-plan .ap2-sub, :host([data-theme="dark"]) .t-alert .ap2-sub { filter: brightness(1.9) saturate(.8); }
@media (prefers-color-scheme: dark) { :host(:not([data-theme="light"])) .t-run .ap2-sub, :host(:not([data-theme="light"])) .t-plan .ap2-sub, :host(:not([data-theme="light"])) .t-alert .ap2-sub { filter: brightness(1.9) saturate(.8); } }
@media (min-width: 900px) {
  .ap2-top { padding-left: 28px; padding-right: 28px; }
  .ap2-topin { grid-template-columns: minmax(0, 1.35fr) minmax(320px, 1fr); align-items: end; column-gap: 28px; }
  .ap2-topin > .ap2-head, .ap2-topin > .ap2-sum { grid-column: 1 / -1; }
  .ap2-body { padding: 22px 28px 0; }
  .ap2-grid, .ap2-grid.two { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); }
  .ap2-grid.two .ap2-tile.wide { grid-column: span 2; }
  .ap2-cell { min-height: 92px; } .ap2-mini, .ap2-mini .ap-svg { width: 34px; height: 34px; }
}
@media (prefers-reduced-motion: reduce) { .ap2-in, .ap2-cell.wake::after, .ap2-cell.on { animation: none !important; } .ap2-cell.wake::after { opacity: 0; } .ap2-tile, .ap2-price, .ap2-cell { transition: none; } }
`;

const en = {
  "Rundt i huset": "Around the house",
  "{n} kører": "{n} running",
  "1 venter på natten": "1 waiting for the night",
  "{n} venter på natten": "{n} waiting for the night",
  Loftet: "The loft", "{n} svarer ikke": "{n} not responding",
  "Alt er stille": "All quiet",
  Apparater: "Appliances",
  "{n} i huset": "{n} in the house",
  Færdig: "Done",
  Tilpas: "Customise",
  "Vis hele huset": "Show the whole house",
  "Vis kun {room}": "Show only {room}",
  "Strøm nu {p} kr/kWh": "Power now {p} kr/kWh",
  "Billigste tre timer før {time}: {span}": "Cheapest three hours before {time}: {span}",
  "Åbn elpriser": "Open electricity prices",
  "Strøm nu": "Power now",
  "kr/kWh": "kr/kWh",
  "Billigst 3 timer før {time}": "Cheapest 3 hours before {time}",
  "{p} kr/kWh i snit": "{p} kr/kWh on average",
  "Åbn {what}": "Open {what}",
  "Hele huset": "Whole house",
  "1 apparat": "1 appliance",
  "{n} apparater": "{n} appliances",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
houseOverview = own("apphouse", houseOverview);

export default { id: "apphouse", views: {}, acts, inputs: {}, css, en };
