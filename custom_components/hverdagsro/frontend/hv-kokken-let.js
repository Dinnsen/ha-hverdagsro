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

   0.79.0 (design "Let 2: minikort"): the small cards are 144 × 176 with a drawing that fills the middle and the value
   at the bottom (lf and the l* pieces below; the makers in hv-kokken.js fill them in). Nothing on them moves except
   the bolt on a car that charges. Under the cards a dark horizon with a thin line of light (kl-hz).
   CSS prefix kl-. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { own } from "./hv-text.js";
import { evCars, setCar } from "./hv-energy.js";
import { cardRooms } from "./hv-hjemrum.js";
import { kitchenSecList } from "./hv-security.js";

const L = { pop: null, rooms: null, at: 0 };

/* ------------------------------------------------------------------ the small cards (0.79.0) */
/* A small card's face: the drawing, then the value and one short line under it. val is html (already escaped). */
export const lf = (art, val, sub, hot = false) =>
  `<div class="kl-art">${art}</div><div class="kl-foot"><b>${val}</b><span class="${hot ? "hot" : ""}">${esc(sub || "")}</span></div>`;
/* The coming hours as bars: [[value, colour], …], the first (now) outlined. */
export function lBars(list) {
  const hi = Math.max(...list.map((x) => x[0]), 0.0001);
  return `<div class="kl-bars">${list.map(([v, c], i) => `<i class="${i === 0 ? "now" : ""}" style="height:${Math.max(8, (Math.max(0, v) / hi) * 66).toFixed(0)}px;background:${esc(c)}"></i>`).join("")}</div>`;
}
/* A piece of Apparater's own art without its words, framed on cy (in the art's own units). */
export function lAppl(hero, cy) {
  const sh = +(hero.match(/--sh:(\d+)px/)?.[1] || 230), c = cy ?? sh * 0.5, k = 0.5, w = 144, h = 86;
  return `<div class="kl-appl"><div style="left:${(w / 2 - 179 * k).toFixed(1)}px;top:${(h / 2 - c * k).toFixed(1)}px;height:${sh}px">${hero}</div></div>`;
}
export const lDeck = (html) => `<div class="kl-deck">${html}</div>`;
export const lDish = (html) => `<div class="kl-dish">${html}</div>`;
/* One row per car: its name, battery and a bar; a bolt on the one that charges. */
export const lCars = (cars) =>
  `<div class="kl-cars">${cars.map((c) => `<div class="kl-car"><p class="${c.charging ? "ch" : ""}">${svg(c.charging ? "bolt" : "car")}<em>${esc(c.name)}</em><strong class="num">${c.soc ?? "–"}%</strong></p><u><i style="width:${Math.max(0, Math.min(100, c.soc ?? 0))}%;background:${esc(c.color || "#4ADE80")}"></i></u></div>`).join("")}</div>`;
export const lShield = (icon, n) => `<div class="kl-shield">${svg(icon)}${n ? `<i class="num">${n}</i>` : ""}</div>`;
/* A tile per room; a room with light on is yellow with a bulb. */
export const lRooms = (list) => `<div class="kl-rt">${list.map((on) => (on ? `<i class="on">${svg("bulb")}</i>` : "<i></i>")).join("")}</div>`;
/* The weather now and the rain the coming hours. */
export const lWx = (icon, temp, rain) =>
  `<div class="kl-wx">${svg(icon)}<b class="num">${esc(temp)}</b></div><div class="kl-rain">${rain.map((v) => (v > 0 ? `<i style="height:${Math.max(4, v).toFixed(0)}px"></i>` : '<i class="dry"></i>')).join("")}</div>`;
export const lBins = (html) => `<div class="kl-bins">${html}</div>`;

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
/* 0.79.0: the small cards (Let 2) */
.kk:not(.full) .kk-c:not(.big) { height: var(--kk-smh, 176px); border-radius: 24px; background: linear-gradient(180deg, rgba(38,32,64,.94), rgba(22,18,38,.96)); box-shadow: 0 10px 26px rgba(0,0,0,.35), inset 0 0 0 1px rgba(255,255,255,.07); }
.kk:not(.full) .kk-c:not(.big)::before { left: 22px; right: 22px; height: 4px; border-radius: 0 0 4px 4px; opacity: 1; }
.kk:not(.full) .kk-c:not(.big)::after { content: ""; position: absolute; inset: 0; pointer-events: none; background: radial-gradient(130% 70% at 50% 0%, color-mix(in srgb, var(--c) 20%, transparent), transparent 70%); }
.kk:not(.full) .kk-c:not(.big) .kk-h { left: 14px; top: 14px; }
.kk:not(.full) .kk-c:not(.big) .kk-eb { font-size: 11.5px; letter-spacing: .08em; max-width: 118px; }
/* the face is drawn at 144 × 176 and scaled with the card when the cards must be smaller to fit */
.kk-s.kl2 { width: 144px; height: 176px; transform: scale(var(--kl-k, 1)); transform-origin: 0 0; }
.kl-art { position: absolute; left: 0; right: 0; top: 34px; height: 86px; z-index: 1; }
.kl-art * { animation: none !important; transition: none !important; }
.kl-foot { position: absolute; left: 14px; right: 12px; bottom: 13px; z-index: 2; }
.kl-foot b { display: block; font-size: 23px; font-weight: 800; letter-spacing: -.02em; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #F3F1FA; }
.kl-foot b small { font-size: 13px; font-weight: 700; color: #B4AECB; letter-spacing: 0; margin-left: 3px; }
.kl-foot span { display: block; margin-top: 3px; font-size: 12.5px; font-weight: 600; color: #B4AECB; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kl-foot span.hot { color: var(--c); }
.kl-bars { position: absolute; left: 12px; right: 12px; bottom: 4px; height: 70px; display: flex; align-items: flex-end; gap: 2px; }
.kl-bars i { flex: 1; border-radius: 3px 3px 1px 1px; opacity: .55; }
.kl-bars i.now { opacity: 1; box-shadow: 0 0 0 2px rgba(255,255,255,.85); }
.kl-appl { position: absolute; inset: 0; overflow: hidden; -webkit-mask-image: linear-gradient(180deg, #000 72%, transparent); mask-image: linear-gradient(180deg, #000 72%, transparent); }
.kl-appl > div { position: absolute; width: 358px; transform: scale(.5); transform-origin: 0 0; }
.kl-appl .apb-hero { border-radius: 0; height: 100%; background: transparent !important; }
.kl-appl .apb-scene { height: 100% !important; }
.kl-appl .apb-chip, .kl-appl .apb-pill, .kl-appl .apb-bar, .kl-appl .apb-txt { display: none !important; }
.kl-deck { position: absolute; left: 50%; top: -2px; width: 168px; margin-left: -84px; transform: scale(.66); transform-origin: 50% 0; }
.kl-deck.off { opacity: .4; }
.kl-dish { position: absolute; left: 50%; top: -6px; width: 100px; height: 100px; margin-left: -50px; }
.kl-dish svg { width: 100%; height: 100%; display: block; }
.kl-cars { position: absolute; left: 12px; right: 12px; top: 6px; display: flex; flex-direction: column; gap: 9px; }
.kl-car p { margin: 0; display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; white-space: nowrap; color: #F3F1FA; }
.kl-car p svg { width: 14px; height: 14px; flex: none; color: var(--c); }
.kl-car p.ch svg { animation: klpulse 1.6s ease-in-out infinite !important; }
.kl-car p em { font-style: normal; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.kl-car p strong { font-size: 14px; font-weight: 800; }
.kl-car u { display: block; margin-top: 4px; height: 7px; border-radius: 4px; background: rgba(255,255,255,.1); overflow: hidden; text-decoration: none; }
.kl-car u i { display: block; height: 100%; border-radius: 4px; }
.kl-shield { position: absolute; left: 50%; top: 4px; width: 78px; height: 78px; margin-left: -39px; border-radius: 50%; display: grid; place-items: center; color: var(--c); background: color-mix(in srgb, var(--c) 18%, transparent); box-shadow: inset 0 0 0 2px var(--c); }
.kl-shield svg { width: 36px; height: 36px; }
.kl-shield i { position: absolute; right: 2px; top: 2px; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; background: #FF6B5A; color: #fff; font: 800 12px/22px var(--font-body, system-ui); font-style: normal; text-align: center; box-shadow: 0 0 0 3px #1C1830; }
.kl-rt { position: absolute; left: 14px; right: 14px; top: 4px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; }
.kl-rt i { height: 24px; border-radius: 7px; background: rgba(255,255,255,.07); display: grid; place-items: center; }
.kl-rt i.on { background: #F5C84B; color: #3A2E05; box-shadow: 0 0 14px rgba(245,200,75,.45); }
.kl-rt i svg { width: 14px; height: 14px; }
.kl-wx { position: absolute; left: 14px; top: 0; display: flex; align-items: center; gap: 8px; color: #F3F1FA; }
.kl-wx svg { width: 40px; height: 40px; }
.kl-wx b { font-size: 34px; font-weight: 800; letter-spacing: -.02em; }
.kl-rain { position: absolute; left: 12px; right: 12px; bottom: 2px; height: 30px; display: flex; align-items: flex-end; gap: 2px; }
.kl-rain i { flex: 1; border-radius: 2px 2px 1px 1px; background: #62B6FF; }
.kl-rain i.dry { background: rgba(255,255,255,.12); height: 3px; }
.kl-bins { position: absolute; left: 50%; top: 2px; transform: translateX(-50%); display: flex; align-items: flex-end; gap: 6px; }
.kl-bins i:not(:first-child) { opacity: .45; }
/* the horizon under the cards */
.kl-hz { position: absolute; left: 0; right: 0; bottom: 0; height: calc(var(--kk-smh, 176px) + 36px + 118px + env(safe-area-inset-bottom, 0px)); pointer-events: none; background: linear-gradient(180deg, rgba(18,15,30,0), rgba(18,15,30,.9) 92px, #120F1E 110px); }
.kl-hz::before { content: ""; position: absolute; left: 8%; right: 8%; top: 100px; height: 1px; background: linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.35), rgba(255,255,255,0)); }
.kl-hz::after { content: ""; position: absolute; left: 10%; right: 10%; top: 101px; height: 200px; background: radial-gradient(50% 70% at 50% 0%, rgba(156,140,255,.16), rgba(156,140,255,0)); }
.kk:not(.full) .kk-row { left: 24px; bottom: calc(36px + env(safe-area-inset-bottom, 0px)); }
.kk:not(.full) .kk-tip { display: none; }
@keyframes klpulse { 0%, 100% { opacity: 1 } 50% { opacity: .35 } }
@media (prefers-reduced-motion: reduce) { .kl-car p.ch svg { animation: none !important; } }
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
