/* Hverdagsro – the kitchen screen's Let look, made lighter for a slow tablet (0.78.0).

   Let is the default look of the kitchen screen (hv-kokken.js); Fuld (hv-kokken-fuld.js) is the design 1:1 for a
   screen with power to spare. Here are Let's own simple popups, drawn as plain rows (no house plan, no camera, no
   isometric rooms, no pictures):

   openCarsLet  – each car: its battery, what it does tonight, Smart / Lad nu.
   openSikLet   – the alarm, and every door, window, gate, lock and smoke alarm (what is wrong first). A lock can be
                  locked here, not unlocked.
   openRoomsLet – every room: how many lamps are on, and one switch for the room's light.
   roomsBig     – the big Rum card: the same rows for the first rooms.

   The popup's body is drawn again on every paint of the kitchen screen (letPaint), only when its html changed.
   CSS prefix kl-. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { own } from "./hv-text.js";
import { evCars, setCar } from "./hv-energy.js";
import { cardRooms } from "./hv-hjemrum.js";
import { kitchenSecList } from "./hv-security.js";

const L = { pop: null, rooms: null, at: 0 };

/* The rooms, worked out at most once a second (the small Rum card is drawn on every paint). */
export function roomsLite(ctx) {
  if (L.rooms && Date.now() - L.at < 1000) return L.rooms;
  let m = null;
  try {
    m = cardRooms(ctx);
  } catch (e) {
    m = null;
  }
  L.rooms = m;
  L.at = Date.now();
  return m;
}

/* One popup at a time: the kitchen screen's dark sheet with a body that is drawn again while it is open. */
function pop(ctx, key, icon, col, title, draw) {
  const s = ctx.sheet(`<div class="kk-sh kl-sh"><div class="kk-shh"><span class="kk-shi" style="--c:${col}">${svg(icon)}</span><div><h2>${esc(title)}</h2></div><button class="kk-shx" data-close>${svg("x")}${esc(ctx.t("Luk"))}</button></div><div class="kk-shb kl-b" id="kl-b"></div></div>`, { cls: "kk-sheet kl-sheet", onClose: () => (L.pop = null) });
  const body = s.el.querySelector("#kl-b");
  const html = own("kokken", draw)(ctx);
  body.innerHTML = html;
  L.pop = { key, el: body, draw: own("kokken", draw), html };
  return s;
}
export function letPaint(ctx, morph) {
  const P = L.pop;
  if (!P || !P.el?.isConnected) return (L.pop = null);
  const h = P.draw(ctx);
  if (h === P.html) return;
  P.html = h;
  morph(P.el, h);
}

/* ------------------------------------------------------------------ Biler */
function ring(c, r = 26) {
  const p = Math.max(0, Math.min(100, c.soc ?? 0)), len = 2 * Math.PI * r, d = r * 2 + 10;
  return `<svg class="kl-ring" width="${d}" height="${d}" viewBox="0 0 ${d} ${d}" aria-hidden="true"><circle cx="${r + 5}" cy="${r + 5}" r="${r}" stroke-width="6" class="tr"/><circle cx="${r + 5}" cy="${r + 5}" r="${r}" stroke-width="6" stroke="${c.color || "#4ADE80"}" stroke-dasharray="${((p / 100) * len).toFixed(1)} ${len.toFixed(1)}" transform="rotate(-90 ${r + 5} ${r + 5})" stroke-linecap="round"/><text x="${r + 5}" y="${r + 10}" text-anchor="middle">${c.soc == null ? "–" : c.soc}</text></svg>`;
}
function carLine(ctx, c) {
  const t = ctx.t;
  const pl = c.plan?.start && new Date(c.plan.end || c.plan.start) > Date.now() ? c.plan : null;
  if (c.charging) return [t("Lader nu"), true];
  if (pl) return [`${t("Lader {from}–{to}", { from: ctx.fmt.time(new Date(pl.start)), to: pl.end ? ctx.fmt.time(new Date(pl.end)) : "" })}${pl.cost != null ? ` · ${ctx.fmt.num(pl.cost, 0)} kr` : ""}`, true];
  if (c.connected) return [t("Tilsluttet"), false];
  if (c.home === false) return [t("Ude"), false];
  return [t("Hjemme"), false];
}
function carsHtml(ctx) {
  const t = ctx.t;
  let cars = [];
  try {
    cars = evCars(ctx);
  } catch (e) {
    cars = [];
  }
  if (!cars.length) return `<p class="kl-none">${esc(t("Ingen biler"))}</p>`;
  return cars.map((c) => {
    const [line, live] = carLine(ctx, c), mode = c.settings?.mode || "smart";
    const seg = c.vehicleId
      ? `<div class="kl-seg">${[["smart", "Smart"], ["charge_now", "Lad nu"]].map(([k, l]) => `<button data-act="kl-evmode" data-id="${esc(c.key)}" data-v="${k}" aria-pressed="${mode === k}">${esc(t(l))}</button>`).join("")}</div>`
      : "";
    return `<div class="kl-row">${ring(c)}<span class="kl-t"><b>${esc(c.name)}</b><small class="${live ? "live" : ""}">${esc(line)}${c.target ? ` · ${esc(t("mål {n} %", { n: c.target }))}` : ""}</small></span>${seg}</div>`;
  }).join("");
}
export const openCarsLet = (ctx) => pop(ctx, "biler", "car", "#4ADE80", ctx.t("Biler"), carsHtml);

/* ------------------------------------------------------------------ Sikkerhed */
const KIND_IC = { door: "door", window: "window", port: "garage", lock: "lock", smoke: "smoke", leak: "drop" };
function sikHtml(ctx) {
  const t = ctx.t;
  let S = null;
  try {
    S = kitchenSecList(ctx);
  } catch (e) {
    S = null;
  }
  if (!S) return "";
  const al = S.look;
  const alarm = al
    ? `<div class="kl-row kl-al" style="--c:${esc(al.color)}"><span class="kl-ic">${svg(al.armed ? "lock" : "shield")}</span><span class="kl-t"><b>${esc(t("Alarm"))}</b><small style="color:${esc(al.color)}">${esc(al.label)}</small></span><button class="kl-btn${al.armed ? "" : " soft"}" data-act="kk-alarm">${esc(al.armed ? t("Frakobl") : t("Tilkobl"))}</button></div>`
    : "";
  const rows = S.rows.map((r) => {
    const lockBtn = r.kind === "lock" && r.bad && /^lock\./.test(r.id) ? `<button class="kl-btn" data-act="kl-lock" data-id="${esc(r.id)}">${esc(t("Lås"))}</button>` : "";
    return `<div class="kl-row ${r.bad ? "bad" : r.off ? "off" : ""}"><span class="kl-ic">${svg(KIND_IC[r.kind] || "shield")}</span><span class="kl-t"><b>${esc(r.name)}</b><small>${esc(r.txt)}</small></span>${lockBtn}</div>`;
  }).join("");
  return alarm + (rows || `<p class="kl-none">${esc(t("Ingen døre eller vinduer er sat op"))}</p>`);
}
export const openSikLet = (ctx) => pop(ctx, "sik", "shield", "#4ADE80", ctx.t("Sikkerhed"), sikHtml);

/* ------------------------------------------------------------------ Rum */
function roomRows(ctx, max) {
  const t = ctx.t, m = roomsLite(ctx);
  if (!m?.list?.length) return `<p class="kl-none">${esc(t("Ingen rum"))}</p>`;
  return m.list.slice(0, max).map((c) => {
    const lamps = (c.x?.L || []).filter((l) => l.s !== -1), on = lamps.filter((l) => l.s === 1).length;
    const sub = lamps.length ? (on ? t("{n} af {m} tændt", { n: on, m: lamps.length }) : t("Slukket")) : t("Ingen lamper");
    return `<div class="kl-row${on ? " on" : ""}"><span class="kl-ic">${svg("bulb")}</span><span class="kl-t"><b>${esc(c.name)}</b><small>${esc(sub)}</small></span>${lamps.length ? `<button class="kl-sw${on ? " on" : ""}" data-act="kl-room" data-id="${esc(c.id)}" role="switch" aria-checked="${on ? "true" : "false"}" aria-label="${esc(c.name)}"><i></i></button>` : ""}</div>`;
  }).join("");
}
export const roomsBig = (ctx) => `<div class="kl-rooms">${roomRows(ctx, 4)}</div>`;
export const openRoomsLet = (ctx) => pop(ctx, "rum", "room", "#F5C84B", ctx.t("Rum"), (c) => roomRows(c, 40));

/* ------------------------------------------------------------------ actions */
export const letActs = {
  "kl-evmode": async (el, ev, ctx) => {
    const c = evCars(ctx).find((x) => x.key === el.dataset.id);
    if (c && (await setCar(ctx, c, { mode: el.dataset.v }))) ctx.toast(`${c.name}: ${ctx.t(el.dataset.v === "charge_now" ? "Lad nu" : "Smart")}`);
  },
  "kl-lock": (el, ev, ctx) => ctx.call("lock", "lock", { entity_id: el.dataset.id }),
  "kl-room": (el, ev, ctx) => {
    const c = roomsLite(ctx)?.list?.find((x) => x.id === el.dataset.id);
    if (!c) return;
    const lamps = (c.x?.L || []).filter((l) => l.s !== -1), on = lamps.some((l) => l.s === 1);
    if (!lamps.length) return;
    ctx.call("homeassistant", on ? "turn_off" : "turn_on", { entity_id: lamps.map((l) => l.id) });
    L.at = 0;
  },
};

export const letCss = `
.kk-sheet.sheet.kl-sheet { width: min(680px, calc(100vw - 48px)); }
.kl-b { display: flex; flex-direction: column; gap: 8px; }
.kl-row { display: flex; align-items: center; gap: 14px; min-height: 64px; padding: 8px 14px; border-radius: 18px; background: rgba(255,255,255,.06); }
.kl-row.bad { background: rgba(255,107,107,.14); }
.kl-row.bad small { color: #FF8A8A; }
.kl-row.off { opacity: .6; }
.kl-row.on .kl-ic { color: #F5C84B; }
.kl-ic { width: 40px; height: 40px; flex: none; display: grid; place-items: center; border-radius: 12px; background: rgba(255,255,255,.08); color: #C9C3E6; }
.kl-ic svg { width: 22px; height: 22px; }
.kl-t { flex: 1; min-width: 0; min-height: 0; height: auto; display: flex; flex-direction: column; justify-content: center; gap: 2px; }
.kl-t b, .kl-t small { margin: 0; padding: 0; display: block; line-height: 1.3; height: auto; min-height: 0; }
.kl-t b { font-size: 17px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kl-t small { font-size: 14px; color: #B4AECB; }
.kl-t small.live { color: #4ADE80; }
.kl-ring { flex: none; }
.kl-ring .tr { stroke: rgba(255,255,255,.14); fill: none; }
.kl-ring circle { fill: none; }
.kl-ring text { fill: #fff; font-size: 16px; font-weight: 800; }
.kl-seg { display: flex; gap: 4px; padding: 4px; border-radius: 14px; background: rgba(255,255,255,.08); }
.kl-seg button { height: 40px; padding: 0 14px; border: 0; border-radius: 10px; background: none; color: #C9C3E6; font-weight: 800; font-size: 14px; }
.kl-seg button[aria-pressed="true"] { background: #4ADE80; color: #10251A; }
.kl-btn { height: 44px; padding: 0 18px; border: 0; border-radius: 14px; background: #7C5CFF; color: #fff; font-weight: 800; font-size: 15px; }
.kl-btn.soft { background: rgba(255,255,255,.12); }
.kl-sw { width: 58px; height: 34px; flex: none; border: 0; border-radius: 17px; background: rgba(255,255,255,.16); position: relative; }
.kl-sw i { position: absolute; left: 4px; top: 4px; width: 26px; height: 26px; border-radius: 50%; background: #fff; transition: transform .2s; }
.kl-sw.on { background: #F5C84B; }
.kl-sw.on i { transform: translateX(24px); }
.kl-none { color: #B4AECB; text-align: center; padding: 20px; }
.kl-rooms { display: flex; flex-direction: column; gap: 6px; }
.kl-rooms .kl-row { min-height: 56px; padding: 6px 10px; }
`;
