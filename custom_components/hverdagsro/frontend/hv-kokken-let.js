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
import { cardRooms, roomIcon, screenArea } from "./hv-hjemrum.js";
import { kitchenAppliances } from "./hv-apphouse.js";
import { boardModel, heroHtml, primaryButtons, buttonsHtml, summary, liveHtml, ACCENT } from "./hv-appboard.js";
import { kindName, apArt } from "./hv-appliances.js";
import { kitchenSecList, kitchenSecEvents, kitchenCams } from "./hv-security.js";

const L = { cam: null, pop: null, rooms: null, at: 0, room: null, shopQ: "", shopHits: [], shopHitsQ: "", shopBusy: false, shopDone: new Set() };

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
export function lAppl(hero, cy, framed = false) {
  const sh = +(hero.match(/--sh:(\d+)px/)?.[1] || 230), c = cy ?? sh * 0.5;
  // 0.85.0: a machine whose body is its scene's background (the coffee machine) keeps it, in a framed panel
  if (framed) {
    const k = 0.4, w = 112, h = 88;
    return `<div class="kl-appl framed"><div style="left:${(w / 2 - 179 * k).toFixed(1)}px;top:${(h / 2 - c * k).toFixed(1)}px;height:${sh}px;transform:scale(${k})">${hero}</div></div>`;
  }
  const k = 0.5, w = 144, h = 86;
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
/* 0.80.0: a wide popup in Fuld's frame (icon, title and a line, Luk), standing still; its line and body are drawn again. */
export function popWide(ctx, key, icon, col, title, sub, draw) {
  const s = ctx.sheet(`<div class="kk-sh kf-pop kl-wpop kl-wpop-${key}"><div class="kk-shh"><span class="kk-shi" style="--c:${col}">${svg(icon)}</span><div><h2>${esc(title)}</h2><small id="kl-sub"></small></div><button class="kk-shx" data-close>${svg("x")}${esc(ctx.t("Luk"))}</button></div><div class="kk-shb kf-pb kl-wb" id="kl-b"></div></div>`, { wide: true, cls: "kk-sheet kf-psheet kl-still", onClose: () => (L.pop = null) });
  const body = s.el.querySelector("#kl-b"), line = s.el.querySelector("#kl-sub");
  const d = own("kokken", draw), u = own("kokken", sub);
  L.pop = { key, el: body, line, draw: d, sub: u, html: d(ctx), lhtml: "" };
  body.innerHTML = L.pop.html;
  line.textContent = L.pop.lhtml = u(ctx);
  return s;
}
export function letPaint(ctx, morph) {
  const P = L.pop;
  if (!P || !P.el?.isConnected) return (L.pop = null);
  const focused = ctx.root.activeElement;
  if (focused?.matches?.("input[type=range], input[type=search], select") && P.el.contains(focused)) return;
  if (P.sub) {
    const l = P.sub(ctx);
    if (l !== P.lhtml) P.line.textContent = P.lhtml = l;
  }
  const h = P.draw(ctx);
  if (h === P.html) return;
  P.html = h;
  morph(P.el, h);
}

/* ------------------------------------------------------------------ Apparater (0.81.0) */
/* The appliances in the kitchen's order (the screen's room, kitchen, utility room, living room), at most once a second. */
export function applLite(ctx) {
  if (L.appl && Date.now() - L.applAt < 1000) return L.appl;
  let r = null;
  try {
    r = kitchenAppliances(ctx, screenArea(ctx));
  } catch (e) {
    r = null;
  }
  L.appl = r;
  L.applAt = Date.now();
  return r;
}
/* Small card: the active ones, a row each (picture, name, what it does). */
export const lApplList = (ctx, list) =>
  `<div class="kl-al">${list.slice(0, 2).map((r) => `<div class="kl-ali t-${esc(r.w.tone)}"><span class="kl-alp">${apArt(r.a.kind, { run: r.w.tone === "run" })}</span><span class="kl-alt"><b>${esc(r.a.name || kindName(r.a.kind))}</b><small>${esc(r.w.sub)}</small></span></div>`).join("")}</div>`;
function applSub(ctx) {
  const m = applLite(ctx), t = ctx.t;
  if (!m) return "";
  const run = m.active.filter((r) => r.w.tone === "run").length, help = m.active.filter((r) => r.w.tone === "alert").length;
  return [run ? t("{n} kører", { n: run }) : "", help ? t("{n} vil have hjælp", { n: help }) : ""].filter(Boolean).join(" · ") || t("Alt er stille");
}
function applWide(ctx) {
  const t = ctx.t, m = applLite(ctx);
  if (!m) return `<p class="kf-pnone">${esc(t("Ingen apparater"))}</p>`;
  const all = (ctx.data.appliances || []).filter((a) => a && a.entity && !a.hidden);
  const act = m.active.map((r) => r.a);
  const a = all.find((x) => x.id === L.applSel) || act[0] || all.find((x) => m.nearIds.has(x.id)) || all[0];
  if (!a) return `<p class="kf-pnone">${esc(t("Ingen apparater"))}</p>`;
  let mm = null, hero = "", w = null, live = "";
  try {
    mm = boardModel(ctx, a);
    hero = heroHtml(ctx, a, mm);
    w = summary(ctx, a, mm);
    // 0.85.0: all of the board (buttons, programmes, settings, the cheapest start, the numbers) right here: no Mere
    live = liveHtml(ctx, a, mm, { noPlus: true });
  } catch (e) {
    hero = hero || `<div class="kl-alh">${svg(a.kind)}</div>`;
  }
  // 0.82.0: the appliance is picked on the right (the tiles); the left shows it, no chips
  const tiles = m.tiles.replace(/data-act="ap-open" data-id="([^"]*)"/g, (x, id) => `data-act="kl-asel" data-id="${id}"${id === esc(a.id) ? ' aria-current="true"' : ""}`);
  const bar = w?.pct != null && w.tone === "run" ? `<div class="kl-apb"><i style="width:${Math.max(2, w.pct)}%"></i></div>` : "";
  return `<div class="kl-ap"><div class="kl-ap-l" data-appl="${esc(a.id)}" style="--acc:${ACCENT[a.kind] || ACCENT.other}"><div class="kl-ap-hero">${hero}</div>
      <div class="kl-ap-t"><b>${esc(a.name || kindName(a.kind))}</b><span class="t-${esc(w?.tone || "idle")}">${esc(w?.sub || "")}</span>${w?.extra ? `<small>${esc(w.extra)}</small>` : ""}</div>${bar}
      <div class="kl-ap-live">${live}</div></div>
    <div class="kl-ap-r">${tiles}</div></div>`;
}
export function openApplLet(ctx, id = null) {
  L.applSel = id;
  return popWide(ctx, "appl", "washer", "#62B6FF", ctx.t("Apparater"), applSub, applWide);
}

/* ------------------------------------------------------------------ Indkøb (0.81.0, in Middagsro's way) */
/* Middagsro's shop list (middagsro/state › rema_list) when it is there, else the shopping todo list. Search the shop
   and tap + to add; free text goes on as text. Ticking off is the todo list's own (same uid as Middagsro's line). */
const SHOP_G = [
  ["frugt", "Frugt og grønt", "leaf", "#4ADE80", /banan|æble|pære|appelsin|citron|agurk|tomat|salat|løg|kartof|gulerod|peber|kål|broccoli|svamp|champign|avocado|frugt|grønt|bær|drue|melon|squash|porre|hvidløg|ingefær|spinat|rucola|krydderurt|persille|dild|purløg|basilikum/i],
  ["mejeri", "Mejeri og æg", "drop", "#62B6FF", /mælk|ost|smør|yoghurt|skyr|fløde|creme|cremefraiche|æg\b|æg$|kvark|parmesan|mozzarella|feta|margarine/i],
  ["kod", "Kød og fisk", "food", "#FF7A6B", /kød|hakket|kylling|svin|okse|bacon|pølse|skinke|leverpostej|pålæg|fisk|laks|torsk|rejer|tun|frikadel|medister|mørbrad|filet/i],
  ["brod", "Brød", "shop", "#F5C84B", /brød|bolle|rugbrød|toast|pita|tortilla|wrap|kiks|knækbrød|kringle/i],
  ["frost", "Frost", "snow", "#7FD7FF", /frost|frossen|frosne|is\b|ærter/i],
  ["hus", "Husholdning", "home", "#C9BFFF", /vask|opvask|sæbe|toilet|køkkenrulle|bagepapir|folie|pose|pants|ble|shampoo|tandpasta|rengøring|klud|svamp|batteri|pære\b/i],
];
const shopGroup = (name) => SHOP_G.find((g) => g[4].test(name || "")) || ["andet", "Kolonial", "cart", "#FFA15C"];
function shopData(ctx) {
  const st = ctx.load("kk:mr", () => ctx.hass.callWS({ type: "middagsro/state" }).catch(() => null), 10 * 60e3);
  const ents = ctx.hass.entities || {};
  const todo = (ctx.data.settings.todo || []).find((e) => ctx.hass.states[e] && (ents[e]?.platform === "middagsro" || /middagsro/i.test(e))) ||
    (ctx.data.settings.todo || []).find((e) => ctx.hass.states[e] && /indk|shop|handle|grocer/i.test(`${e} ${ctx.name(e)}`));
  const rl = st?.rema_list;
  if (rl && Array.isArray(rl.items)) {
    const items = rl.items.filter((i) => !i.bought && !L.shopDone.has(String(i.id))).map((i) => ({ id: String(i.id), name: i.name, sub: [i.amount > 1 ? `${i.amount} stk.` : "", i.underline].filter(Boolean).join(" · "), price: i.price, image: i.image }));
    return { st, todo, mr: true, name: rl.name, items, total: rl.total, often: ((st.receipts?.items) || []).filter((i) => i.frequent).slice(0, 6).map((i) => String(i.name).split(",")[0]) };
  }
  if (!todo) return null;
  const list = ctx.load("todo:" + todo, () => ctx.hass.callWS({ type: "todo/item/list", entity_id: todo }).then((r) => r?.items || []), 30000) || [];
  const items = list.filter((x) => x.status !== "completed" && !L.shopDone.has(String(x.uid))).map((x) => ({ id: String(x.uid), name: x.summary || "", sub: x.description || "", price: null, image: null }));
  return { st, todo, mr: false, name: ctx.name(todo), items, total: null, often: [] };
}
function shopSub(ctx) {
  const d = shopData(ctx), t = ctx.t;
  if (!d) return "";
  const n = d.items.length;
  return [d.name, n === 1 ? t("1 vare") : t("{n} varer", { n }), d.total ? t("ca. {n} kr", { n: ctx.fmt.num(d.total, 0) }) : ""].filter(Boolean).join(" · ");
}
const kr2 = (ctx, v) => (v == null || Number.isNaN(Number(v)) ? "" : `${ctx.fmt.num(Number(v), 2)} kr`);
function shopHits(ctx) {
  const t = ctx.t, q = (L.shopQ || "").trim();
  if (!q) return "";
  if (L.shopBusy && L.shopHitsQ !== q) return `<p class="kl-shint">${esc(t("Søger …"))}</p>`;
  const hits = L.shopHitsQ === q ? L.shopHits || [] : [];
  const rows = hits.slice(0, 5).map((p, i) => `<button class="kl-shit" data-act="kl-shpick" data-i="${i}">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : `<span class="kl-shico">${svg(shopGroup(p.name)[2])}</span>`}<span class="kl-shn"><b>${esc(p.name)}</b>${p.underline ? `<small>${esc(p.underline)}</small>` : ""}</span>${p.price ? `<em>${esc(kr2(ctx, p.price))}</em>` : ""}<i>${svg("plus")}</i></button>`).join("");
  return `${rows}<button class="kl-shit free" data-act="kl-shtext"><span class="kl-shico">${svg("plus")}</span><span class="kl-shn"><b>${esc(t("Tilføj “{q}”", { q }))}</b><small>${esc(t("som tekst"))}</small></span></button>`;
}
function shopWide(ctx) {
  const t = ctx.t, d = shopData(ctx);
  if (!d) return `<p class="kf-pnone">${esc(t("Ingen indkøbsliste"))}</p>`;
  let bud = null;
  try {
    const ents = ctx.hass.entities || {};
    const ids = Object.keys(ctx.hass.states).filter((e) => e.startsWith("sensor.") && /budget/i.test(e) && (ents[e]?.platform === "middagsro" || /middagsro/i.test(e)));
    const id = ids.find((e) => ctx.hass.states[e].attributes.available != null) || ids[0];
    const v = id ? Number(ctx.hass.states[id].state) : NaN;
    if (!Number.isNaN(v)) bud = { left: v, unit: ctx.hass.states[id].attributes.unit_of_measurement || "kr" };
  } catch (e) {
    bud = null;
  }
  const often = !L.shopQ && d.often.length ? `<div class="kl-sheb">${esc(t("Ofte købt"))}</div><div class="kl-shchips">${d.often.map((x) => `<button class="kl-chip" data-act="kl-shfill" data-v="${esc(x)}">${esc(x)}</button>`).join("")}</div>` : "";
  const left = `<div class="kl-sh-l"><div class="kl-shk">${esc(t("Lyn-tilføj"))}</div><div class="kl-sht">${esc(t("Mangler I noget?"))}</div>
    <div class="kl-shq">${svg("search")}<input type="search" data-in="kl-shq" value="${esc(L.shopQ || "")}" placeholder="${esc(t("Tilføj vare – fx mælk, bananer"))}" autocomplete="off" enterkeyhint="done" aria-label="${esc(t("Tilføj vare"))}"><button data-act="kl-shadd" aria-label="${esc(t("Tilføj"))}">${svg("plus")}</button></div>
    <div class="kl-shhits" id="kl-shhits">${shopHits(ctx)}</div>${often}
    ${bud ? `<div class="kl-shbud">${svg("coin")}<span><small>${esc(t("Ugens budget"))}</small><b>${esc(t("{n} {u} tilbage", { n: ctx.fmt.num(bud.left, 0), u: bud.unit }))}</b></span></div>` : ""}</div>`;
  const groups = new Map();
  for (const it of d.items) {
    const g = shopGroup(it.name);
    if (!groups.has(g[0])) groups.set(g[0], { g, items: [] });
    groups.get(g[0]).items.push(it);
  }
  const order = [...SHOP_G.map((g) => g[0]), "andet"];
  const right = d.items.length
    ? [...groups.values()].sort((a, b) => order.indexOf(a.g[0]) - order.indexOf(b.g[0])).map(({ g, items }) => `<section class="kl-shg" style="--c:${g[3]}"><div class="kl-shgh"><span>${svg(g[2])}</span><b>${esc(t(g[1]))}</b><small>${items.length}</small></div>${items.map((it) => `<button class="kl-shr" data-act="kl-shtick" data-id="${esc(it.id)}" data-n="${esc(it.name)}" aria-label="${esc(t("Køb {name}", { name: it.name }))}"><i></i>${it.image ? `<img src="${esc(it.image)}" alt="" loading="lazy">` : ""}<span class="kl-shn"><b>${esc(it.name)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ""}</span>${it.price ? `<em>${esc(kr2(ctx, it.price))}</em>` : ""}</button>`).join("")}</section>`).join("")
    : `<p class="kf-pnone">${esc(t("Alt er købt."))}</p>`;
  return `<div class="kl-shop">${left}<div class="kl-sh-r">${right}</div></div>`;
}
export function openShopLet(ctx) {
  L.shopQ = "";
  L.shopHits = [];
  L.shopHitsQ = "";
  L.shopDone = new Set();
  return popWide(ctx, "shop", "cart", "#4ADE80", ctx.t("Indkøb"), shopSub, shopWide);
}
function shopRepaint(ctx, all = false) {
  const P = L.pop;
  if (P?.key !== "shop") return;
  if (all) {
    P.html = P.draw(ctx);
    const q = P.el.querySelector(".kl-shq input"), had = q && ctx.root.activeElement === q;
    P.el.innerHTML = P.html;
    if (had) P.el.querySelector(".kl-shq input")?.focus();
  } else {
    const box = P.el.querySelector("#kl-shhits");
    if (box) box.innerHTML = shopHits(ctx);
  }
}
async function shopAdd(ctx, hit) {
  const t = ctx.t, d = shopData(ctx), q = (L.shopQ || "").trim();
  if (!d || (!hit && !q)) return;
  const entry = hit?.entry_id || d.st?.entry_id;
  try {
    if (d.mr) await ctx.hass.callWS({ type: "middagsro/list/add", ...(entry ? { entry_id: entry } : {}), ...(hit ? { product_id: Number(hit.id) } : { name: q }), amount: 1 });
    else await ctx.call("todo", "add_item", { entity_id: d.todo, item: hit ? hit.name : q });
    ctx.toast(t("{name} er på listen", { name: hit ? hit.name : q }));
  } catch (err) {
    ctx.toast(String(err?.message || err));
    return;
  }
  L.shopQ = "";
  L.shopHits = [];
  ctx.drop("todo:");
  ctx.load("kk:mr", () => ctx.hass.callWS({ type: "middagsro/state" }).catch(() => null), 0);
  setTimeout(() => shopRepaint(ctx, true), 900);
  shopRepaint(ctx, true);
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
/* 0.80.0: the light Sikkerhed: the state and the alarm on the left, a tile per kind (open things first) on the right */
const GROUPS = [["door", ["door", "port"], "Døre"], ["window", ["window"], "Vinduer"], ["lock", ["lock"], "Låse"], ["smoke", ["smoke", "leak"], "Røg og vand"]];
function secData(ctx) {
  let S = null;
  try {
    S = kitchenSecList(ctx);
  } catch (e) {
    S = null;
  }
  return S;
}
function sikSub(ctx) {
  const t = ctx.t, S = secData(ctx);
  if (!S) return "";
  const bad = S.rows.filter((r) => r.bad).length;
  return [S.look?.label, bad ? t(bad === 1 ? "1 ting står åben" : "{n} ting står åbne", { n: bad }) : t("Alt er lukket")].filter(Boolean).join(" · ");
}
/* The state of the house: the ring, the words, the chips and the alarm (the big card and the popup's left side). */
export function sikLeft(ctx, { log = true, cam = false } = {}) {
  const t = ctx.t, S = secData(ctx);
  if (!S) return "";
  const bad = S.rows.filter((r) => r.bad), al = S.look, first = bad[0];
  const col = bad.length ? "#FFA15C" : "#4ADE80";
  const of = (kinds) => S.rows.filter((r) => kinds.includes(r.kind));
  const chips = GROUPS.map(([ic, kinds]) => {
    const L = of(kinds);
    if (!L.length || L.some((r) => r.bad)) return "";
    const txt = { door: t("Døre lukket"), window: t("Vinduer lukket"), lock: t("Låst"), smoke: t("Røg OK") }[ic];
    return `<span class="kl-chip ok">${svg(ic)}${esc(txt)}</span>`;
  }).join("");
  const camBtn = cam && kitchenCams(ctx).length ? `<button class="kf-btn soft kl-sec-cb" data-act="kl-cam" aria-label="${esc(t("Kameraer"))}">${svg("camera")}</button>` : "";
  const alarm = al
    ? `<div class="kl-sec-al"><h4>${esc(t("Alarm"))} · ${esc(al.label)}</h4><div class="kl-sec-ab">${
        al.armed
          ? `<button class="kf-btn white" data-act="kl-alarm" data-mode="disarm">${svg("unlock")}${esc(t("Frakobl"))}</button>`
          : `<button class="kf-btn white" data-act="kl-alarm" data-mode="armed_home">${svg("home")}${esc(t("Hjemme"))}</button><button class="kf-btn soft" data-act="kl-alarm" data-mode="armed_away">${svg("homeout")}${esc(t("Ude"))}</button>`
      }${camBtn}</div></div>`
    : camBtn ? `<div class="kl-sec-al"><div class="kl-sec-ab">${camBtn}</div></div>` : "";
  const ev = log ? kitchenSecEvents(ctx, 3) : [];
  const lg = ev.length ? `<h4>${esc(t("Seneste døgn"))}</h4><div class="kl-sec-log">${ev.map((e) => `<div><span class="num">${esc(ctx.fmt.time(e.when))}</span>${svg(e.icon)}<b>${esc(e.text)}</b></div>`).join("")}</div>` : "";
  return `<section class="kl-sec-l" style="--c:${col}"><span class="kl-sec-ring">${svg(first ? KIND_IC[first.kind] || "door" : "shield")}</span>
    <h3>${esc(bad.length ? t(bad.length === 1 ? "1 ting står åben" : "{n} ting står åbne", { n: bad.length }) : t("Alt er lukket"))}</h3>
    ${first ? `<p class="bad">${esc(`${first.name} · ${first.txt}`)}</p>` : al ? `<p>${esc(al.label)}</p>` : ""}
    ${chips ? `<div class="kl-sec-chips">${chips}</div>` : ""}${alarm}${lg}</section>`;
}
/* 0.81.0: the right side: a button per camera (one shown at a time, a still picture) and the doors, windows, locks and
   smoke as icon tiles (no lists). */
function sikWide(ctx) {
  const t = ctx.t, S = secData(ctx);
  if (!S) return "";
  const of = (kinds) => S.rows.filter((r) => kinds.includes(r.kind));
  const C = kitchenCams(ctx);
  const camRow = C.length ? `<div class="kl-sg"><span>${svg("camera")}${esc(t("Kameraer"))}</span></div><div class="kl-cams">${C.map((c) => `<button class="kl-chip${L.cam === c.id ? " on" : ""}" data-act="kl-cam" data-id="${esc(c.id)}">${svg("camera")}${esc(c.name)}</button>`).join("")}</div>` : "";
  let right = "";
  const cam = C.find((c) => c.id === L.cam);
  if (cam) {
    right = `<div class="kl-camv">${cam.src ? `<img src="${esc(cam.src)}" alt="${esc(cam.name)}" onerror="this.remove()">` : `<p class="kf-pnone">${esc(t("Kameraet svarer ikke"))}</p>`}<span class="kl-camt"><i></i>${esc(cam.name)}</span><button class="kl-camx" data-act="kl-cam">${svg("x")}${esc(t("Luk kamera"))}</button></div>`;
  } else {
    right = GROUPS.map(([ic, kinds, name]) => {
      const R = of(kinds);
      if (!R.length) return "";
      const nb = R.filter((r) => r.bad).length;
      const st = nb ? (ic === "lock" ? t("{n} ulåst", { n: nb }) : ic === "smoke" ? t("Tjek nu") : t("{n} åben", { n: nb })) : ic === "lock" ? t("Alle låst") : ic === "smoke" ? t("Alt OK") : t("Alle lukket");
      const tiles = R.slice(0, 8).map((r) => {
        const lockBtn = r.kind === "lock" && r.bad && /^lock\./.test(r.id) ? `<button class="kl-btn" data-act="kl-lock" data-id="${esc(r.id)}">${esc(t("Lås"))}</button>` : "";
        return `<div class="kl-si${r.bad ? " bad" : r.off ? " off" : ""}"><span>${svg(KIND_IC[r.kind] || ic)}</span><b>${esc(r.name)}</b><small>${esc(r.txt)}</small>${lockBtn}</div>`;
      }).join("");
      return `<div class="kl-sg${nb ? " bad" : ""}"><span>${svg(ic)}${esc(t(name))}</span><small>${esc(st)}</small></div><div class="kl-sis">${tiles}${R.length > 8 ? `<div class="kl-si more"><b>${esc(t("+ {n} mere", { n: R.length - 8 }))}</b></div>` : ""}</div>`;
    }).join("") || `<p class="kl-none">${esc(t("Ingen døre eller vinduer er sat op"))}</p>`;
  }
  return `<div class="kl-sec">${sikLeft(ctx)}<div class="kl-sec-r kl-sec-r2">${camRow}${right}</div></div>`;
}
export const openSikLet = (ctx, cam = null) => {
  L.cam = cam;
  return popWide(ctx, "sik", "shield", "#4ADE80", ctx.t("Sikkerhed"), sikSub, sikWide);
};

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
/* 0.81.0: the big Rum card: the screen's own room and the hall (by room type), each with its switch, a slider for the
   whole room and its lamps as small buttons. Other rooms in the popup. */
export function roomsBig(ctx) {
  const t = ctx.t, m = roomsLite(ctx), list = m?.list || [];
  if (!list.length) return `<p class="kl-none">${esc(t("Ingen rum"))}</p>`;
  const here = list.find((c) => c.here) || list.find((c) => c.room?.rtype === "kitchen") || list[0];
  const hall = list.find((c) => c !== here && c.room?.rtype === "hall") || list.find((c) => c !== here && c.x?.lit) || list.find((c) => c !== here);
  const one = (c) => {
    const lamps = lampsOf(c), on = lamps.filter((l) => l.s === 1), bri = on.length ? c.bri || 100 : 0;
    const sub = lamps.length ? (on.length ? `${t("{n} af {m} tændt", { n: on.length, m: lamps.length })} · ${bri} %` : t("Slukket")) : t("Ingen lamper");
    const chips = lamps.slice(0, 3).map((l) => `<button class="kl-rbl${l.s === 1 ? " on" : ""}" data-act="kl-lamp" data-id="${esc(l.id)}" aria-pressed="${l.s === 1}"><i>${svg("bulb")}</i>${esc(trimRoom(ctx, ctx.name(l.id), c))}</button>`).join("");
    return `<section class="kl-rb${on.length ? " on" : ""}"><div class="kl-rbh"><span class="kl-rbi">${c.room ? roomIcon(ctx, c.room) : svg("room")}</span><div><b>${esc(c.name)}</b><small>${esc(sub)}</small></div>${
      lamps.length ? `<button class="kl-sw${on.length ? " on" : ""}" data-act="kl-room" data-id="${esc(c.id)}" role="switch" aria-checked="${!!on.length}" aria-label="${esc(on.length ? t("Sluk {name}", { name: c.name }) : t("Tænd {name}", { name: c.name }))}"><i></i></button>` : ""
    }</div>${lamps.length ? `<label class="kl-rm-sl kl-rbs" style="--p:${bri}%"><input type="range" min="1" max="100" value="${bri || 60}" data-in="kl-rbri" data-id="${esc(c.id)}" aria-label="${esc(t("Lysstyrke i {name}", { name: c.name }))}"></label><div class="kl-rbls">${chips}${lamps.length > 3 ? `<span class="kl-rbm">+${lamps.length - 3}</span>` : ""}</div>` : ""}</section>`;
  };
  return `<div class="kl-rbig">${one(here)}${hall ? one(hall) : ""}</div>`;
}
/* 0.80.0: the light Rum: the rooms as buttons, the room on the left (the whole room, its scenes, what else is on)
   and its lamps as tiles on the right. No room picture, so it stays light. */
/* 0.82.0: a lamp's or scene's name without the room's name in front ("Køkken spot 1" in Køkken → "Spot 1") */
function trimRoom(ctx, name, c) {
  const n = String(name || "").trim();
  const area = c?.room?.area ? ctx.hass.areas?.[c.room.area]?.name : "";
  for (const r of [area, c?.name].filter(Boolean)) {
    if (n.toLowerCase().startsWith(r.toLowerCase() + " ") && n.length > r.length + 1) return cap(n.slice(r.length + 1));
  }
  const w = n.split(/\s+/), r0 = String(c?.name || "").split(/[\s-]+/)[0].toLowerCase();
  if (w.length > 1 && r0.length >= 4 && w[0].toLowerCase().startsWith(r0)) return cap(w.slice(1).join(" "));
  return n;
}
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
const lampsOf = (c) => (c?.x?.L || []).filter((l) => l.s !== -1);
function roomSel(ctx, m) {
  const list = m?.list || [];
  return list.find((c) => c.id === L.room) || list.find((c) => c.here) || list.find((c) => c.x?.lit) || list[0] || null;
}
function rumSub(ctx) {
  const m = roomsLite(ctx), list = m?.list || [];
  return list.length ? ctx.t("{n} af {m} rum med lys tændt", { n: list.filter((c) => c.x?.lit).length, m: list.length }) : "";
}
function rumWide(ctx) {
  const t = ctx.t, m = roomsLite(ctx);
  if (!m?.list?.length) return `<p class="kl-none">${esc(t("Ingen rum"))}</p>`;
  const c = roomSel(ctx, m), lamps = lampsOf(c), on = lamps.filter((l) => l.s === 1);
  const chips = m.list.map((r) => `<button class="kl-rc${r.id === c.id ? " on" : ""}" data-act="kl-rsel" data-id="${esc(r.id)}">${r.x?.lit ? "<i></i>" : ""}${esc(r.name)}</button>`).join("");
  const bri = on.length ? c.bri || 100 : 0;
  const scenes = !c.room?.area ? [] : Object.keys(ctx.hass.states).filter((e) => e.startsWith("scene.") && ctx.hass.entities?.[e] && (ctx.hass.entities[e].area_id || ctx.hass.devices?.[ctx.hass.entities[e].device_id]?.area_id) === c.room?.area).slice(0, 4);
  const SC = ["#E9B65A", "#E1764A", "#8E7BFF", "#3FD2C7"];
  const also = [c.x?.music ? `<div class="kl-sr">${svg("music")}<b>${esc(t("Musik"))}</b><small>${esc(t("spiller"))}</small></div>` : "", c.x?.door ? `<div class="kl-sr">${svg("door")}<b>${esc(t("Dør"))}</b><small>${esc(t("åben"))}</small></div>` : ""].join("");
  const left = `<section class="kl-rm-l"><div class="kl-rm-h"><span class="kl-rm-ic">${c.room ? roomIcon(ctx, c.room) : svg("room")}</span><div><h3>${esc(c.name)}</h3><small>${esc(lamps.length ? (on.length ? t("{n} af {m} tændt", { n: on.length, m: lamps.length }) : t("Slukket")) : t("Ingen lamper"))}</small></div><button class="kf-btn soft" data-act="kl-alloff">${svg("power")}${esc(t("Sluk alt"))}</button></div>
    ${lamps.length ? `<div class="kl-rm-all${on.length ? " on" : ""}"><div><button class="kl-rm-pw" data-act="kl-room" data-id="${esc(c.id)}" aria-label="${esc(on.length ? t("Sluk {name}", { name: c.name }) : t("Tænd {name}", { name: c.name }))}">${svg("power")}</button><span><b>${esc(t("Hele rummet"))}</b><small>${esc(on.length ? t("Tændt") : t("Slukket"))}</small></span><b class="num">${bri} %</b></div>
      <label class="kl-rm-sl" style="--p:${bri}%"><input type="range" min="1" max="100" value="${bri || 60}" data-in="kl-rbri" data-id="${esc(c.id)}" aria-label="${esc(t("Lysstyrke i {name}", { name: c.name }))}"></label></div>` : ""}
    ${scenes.length ? `<h4>${esc(t("Stemninger"))}</h4><div class="kl-rm-sc">${scenes.map((e, i) => `<button class="kl-chip" data-act="kl-scene" data-id="${esc(e)}"><i style="background:${SC[i % 4]}"></i><span>${esc(trimRoom(ctx, ctx.name(e), c))}</span></button>`).join("")}</div>` : ""}
    ${also ? `<h4>${esc(t("Også i rummet"))}</h4><div class="kl-rm-also">${also}</div>` : ""}</section>`;
  const tiles = lamps.map((l) => {
    const lit = l.s === 1, p = lit ? Math.round((l.b == null ? 1 : l.b) * 100) : 0;
    return `<div class="kl-lt${lit ? " on" : ""}"><div><span>${svg("bulb")}</span><b>${esc(trimRoom(ctx, ctx.name(l.id), c))}</b><small>${esc(lit ? `${p} %` : t("Slukket"))}</small><button class="kl-sw${lit ? " on" : ""}" data-act="kl-lamp" data-id="${esc(l.id)}" role="switch" aria-checked="${lit}" aria-label="${esc(ctx.name(l.id))}"><i></i></button></div><u><i style="width:${p}%"></i></u></div>`;
  }).join("");
  // 0.82.0: the lamps always fit the page: more lamps, more columns and smaller tiles
  const dens = lamps.length <= 6 ? "" : lamps.length <= 15 ? " d3" : " d4";
  return `<div class="kl-rm"><div class="kl-rcs">${chips}</div>${left}<section class="kl-rm-r"><h4>${esc(t("Lys"))}</h4><div class="kl-lts${dens}">${tiles || `<p class="kl-none">${esc(t("Ingen lamper"))}</p>`}</div></section></div>`;
}
export const openRoomsLet = (ctx) => {
  L.room = null;
  return popWide(ctx, "rum", "room", "#F5C84B", ctx.t("Rum"), rumSub, rumWide);
};

/* ------------------------------------------------------------------ actions */
export const letActs = {
  "kl-evmode": async (el, ev, ctx) => {
    const c = evCars(ctx).find((x) => x.key === el.dataset.id);
    if (c && (await setCar(ctx, c, { mode: el.dataset.v }))) ctx.toast(`${c.name}: ${ctx.t(el.dataset.v === "charge_now" ? "Lad nu" : "Smart")}`);
  },
  "kl-lock": (el, ev, ctx) => ctx.call("lock", "lock", { entity_id: el.dataset.id }),
  "kl-alarm": (el, ev, ctx) => ctx.acts.alarm?.({ dataset: { mode: el.dataset.mode } }, null, ctx),
  "kl-shadd": (el, ev, ctx) => {
    const q = (L.shopQ || "").trim();
    const hit = L.shopHitsQ === q && L.shopHits?.length ? L.shopHits[0] : null;
    shopAdd(ctx, hit);
  },
  "kl-shpick": (el, ev, ctx) => shopAdd(ctx, L.shopHits?.[+el.dataset.i] || null),
  "kl-shtext": (el, ev, ctx) => shopAdd(ctx, null),
  "kl-shfill": (el, ev, ctx) => {
    const inp = L.pop?.el?.querySelector(".kl-shq input");
    if (inp) {
      inp.value = el.dataset.v;
      inp.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      inp.focus();
    }
  },
  "kl-shtick": async (el, ev, ctx) => {
    const d = shopData(ctx);
    if (!d) return;
    L.shopDone.add(el.dataset.id);
    shopRepaint(ctx, true);
    const ent = d.todo;
    const ok = ent ? await ctx.call("todo", "update_item", { entity_id: ent, item: d.mr ? el.dataset.id : el.dataset.id, status: "completed" }) : false;
    if (!ok) {
      L.shopDone.delete(el.dataset.id);
      shopRepaint(ctx, true);
      return;
    }
    ctx.toast(ctx.t("{name} er købt", { name: el.dataset.n }));
  },
  "kl-cam": (el, ev, ctx) => {
    const id = el.dataset.id || null;
    if (L.pop?.key !== "sik") return openSikLet(ctx, id || kitchenCams(ctx)[0]?.id || null);
    L.cam = id && L.cam !== id ? id : null;
    const P = L.pop;
    P.html = P.draw(ctx);
    P.el.innerHTML = P.html;
  },
  "kl-asel": (el, ev, ctx) => {
    L.applSel = el.dataset.id;
    const P = L.pop;
    if (P?.key === "appl") {
      P.html = P.draw(ctx);
      P.el.innerHTML = P.html;
    }
  },
  "kl-rsel": (el, ev, ctx) => {
    L.room = el.dataset.id;
    if (L.pop) L.pop.html = "";
    letPaint(ctx, (a, b) => (a.innerHTML = b));
  },
  "kl-lamp": (el, ev, ctx) => {
    ctx.call("homeassistant", "toggle", { entity_id: el.dataset.id });
    L.at = 0;
  },
  "kl-scene": (el, ev, ctx) => ctx.call("scene", "turn_on", { entity_id: el.dataset.id }),
  "kl-alloff": (el, ev, ctx) => {
    const ids = (roomsLite(ctx)?.list || []).flatMap((c) => lampsOf(c).filter((l) => l.s === 1).map((l) => l.id));
    if (ids.length) ctx.call("homeassistant", "turn_off", { entity_id: ids });
    L.at = 0;
  },
  "kl-room": (el, ev, ctx) => {
    const c = roomsLite(ctx)?.list?.find((x) => x.id === el.dataset.id);
    if (!c) return;
    const lamps = (c.x?.L || []).filter((l) => l.s !== -1), on = lamps.some((l) => l.s === 1);
    if (!lamps.length) return;
    ctx.call("homeassistant", on ? "turn_off" : "turn_on", { entity_id: lamps.map((l) => l.id) });
    L.at = 0;
  },
};

/* 0.80.0: the room's brightness (all its lamps that are lights) */
export const letInputs = {
  "kl-shq": (el, ev, ctx) => {
    L.shopQ = el.value;
    const q = el.value.trim();
    if (ev.type === "change" && q) {
      const hit = L.shopHitsQ === q && L.shopHits?.length ? L.shopHits[0] : null;
      return shopAdd(ctx, hit);
    }
    clearTimeout(L.shopT);
    if (q.length < 2) {
      L.shopHits = [];
      L.shopHitsQ = q;
      return shopRepaint(ctx);
    }
    L.shopBusy = true;
    shopRepaint(ctx);
    L.shopT = setTimeout(async () => {
      const d = shopData(ctx);
      let found = [];
      if (d?.mr) {
        try {
          found = await ctx.hass.callWS({ type: "middagsro/search", ...(d.st?.entry_id ? { entry_id: d.st.entry_id } : {}), query: q });
        } catch (e) {
          found = [];
        }
      }
      if ((L.shopQ || "").trim() !== q) return;
      L.shopHits = Array.isArray(found) ? found : [];
      L.shopHitsQ = q;
      L.shopBusy = false;
      shopRepaint(ctx);
    }, 280);
  },
  "kl-rbri": (el, ev, ctx) => {
    const b = el.closest(".kl-rm-all")?.querySelector("b.num");
    if (b) b.textContent = `${el.value} %`;
    el.parentElement?.style.setProperty("--p", `${el.value}%`);
    if (ev.type !== "change") return;
    const c = roomsLite(ctx)?.list?.find((x) => x.id === el.dataset.id);
    const ids = lampsOf(c).map((l) => l.id).filter((id) => id.startsWith("light."));
    if (ids.length) ctx.call("light", "turn_on", { entity_id: ids, brightness_pct: +el.value });
    L.at = 0;
  },
};

export const letCss = `
/* 0.81.0: Apparater (small card list, popup) */
.kl-al { position: absolute; left: 12px; right: 10px; top: 2px; display: flex; flex-direction: column; gap: 6px; }
.kl-ali { display: flex; align-items: center; gap: 8px; height: 38px; min-width: 0; }
.kl-alp { width: 36px; height: 36px; flex: none; border-radius: 50%; background: #262140; display: grid; place-items: center; overflow: hidden; }
.kl-alp svg { width: 30px; height: 30px; }
.kl-alt { min-width: 0; }
.kl-alt b { display: block; font-size: 12.5px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kl-alt small { display: block; font-size: 12px; font-weight: 800; color: #7FB5FF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kl-ali.t-alert small { color: #FF9C80; } .kl-ali.t-plan small { color: #C9BFFF; }
.kl-ap { display: grid; grid-template-columns: 500px minmax(0, 1fr); gap: 24px; height: 100%; }
.kl-ap-l { border-radius: 26px; background: linear-gradient(170deg, rgba(98,182,255,.16), rgba(255,255,255,.03) 55%); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); padding: 18px 20px; display: flex; flex-direction: column; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; }
.kl-ap-l::-webkit-scrollbar { display: none; }
.kl-achips { display: flex; gap: 8px; flex-wrap: wrap; }
.kl-achips svg { width: 16px; height: 16px; }
.kl-ap-hero { flex: none; display: grid; place-items: center; overflow: hidden; border-radius: 20px; }
.kl-ap-hero .apb-hero { width: 100%; max-height: 240px; }
.kl-alh svg { width: 120px; height: 120px; color: #7FB5FF; }
.kl-ap-t { text-align: center; margin-top: 12px; }
.kl-ap-t b { display: block; font-size: 26px; font-weight: 800; letter-spacing: -.01em; }
.kl-ap-t span { display: block; font-size: 17px; font-weight: 800; color: #7BEAA4; margin-top: 2px; }
.kl-ap-t span.t-alert { color: #FF9C80; } .kl-ap-t span.t-plan { color: #C9BFFF; } .kl-ap-t span.t-idle { color: #B4AECB; }
.kl-ap-t small { display: block; font-size: 14px; font-weight: 700; color: #B4AECB; margin-top: 2px; }
.kl-apb { flex: none; height: 10px; border-radius: 5px; background: rgba(255,255,255,.1); margin: 12px 20px 0; }
.kl-apb i { display: block; height: 100%; border-radius: 5px; background: linear-gradient(90deg, #4A8CFF, #7FC8FF); }
/* the board's own controls on the popup's dark glass */
.kl-ap-live { --surface: #24203C; --surface-2: rgba(255,255,255,.08); --ink: #F3F1FA; --muted: #B4AECB; --line: rgba(255,255,255,.2); --apb-track: rgba(255,255,255,.12); color: #F3F1FA; display: flex; flex-direction: column; gap: 14px; margin-top: 14px; min-width: 0; }
.kl-ap-live:empty { display: none; }
.kl-ap-live .apb-b { height: 58px; }
.kl-ap-live .apb-b.main { color: #fff; }
.kl-ap-live .apb-c.on { background: color-mix(in srgb, var(--acc) 30%, #24203C); box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--acc) 60%, #fff); }
.kl-ap-live .apb-tg.on, .kl-ap-live .apb-b.main { background: color-mix(in srgb, var(--acc) 75%, #62B6FF); }
.kl-ap-live .apb-g { animation: none; }
.kl-ap-live .apb-gi, .kl-ap-live .apb-insi { color: #9FD3FF; background: rgba(98,182,255,.16); }
.kl-ap-live .apb-gi.ok, .kl-ap-live .apb-insi { color: #7BEAA4; background: rgba(123,234,164,.14); } .kl-ap-live .apb-gi.warn { color: #FFC56B; background: rgba(255,197,107,.16); }
.kl-ap-live .apb-ins { background: rgba(123,234,164,.08); }
.kl-ap-live .apb-notice { background: rgba(255,197,107,.14); } .kl-ap-live .apb-notice.bad { background: rgba(255,120,110,.16); }
.kl-ap-live .apb-tb { background: rgba(255,255,255,.08); color: #F3F1FA; }
.kl-ap-live .apb-foot .btn { background: rgba(255,255,255,.08); color: #F3F1FA; }
.kl-ap-r { min-width: 0; overflow-y: auto; overscroll-behavior: contain; padding-right: 4px; }
.kl-ap-r .ap2-group { animation: none !important; margin-top: 0; }
.kl-ap-r .ap2-tile[aria-current="true"] { box-shadow: inset 0 0 0 3px #62B6FF, var(--r5-card-shadow); }
.kl-ap-r .ap2-in { animation: none !important; opacity: 1 !important; transform: none !important; }
@media (max-width: 720px) { .kl-ap { grid-template-columns: minmax(0, 1fr); height: auto; } .kl-ap-r { overflow: visible; } }
/* 0.81.0: Sikkerhed: big card, icon tiles, cameras */
.kl-sec-ab .kf-btn.kl-sec-cb { flex: none; width: 56px; padding: 0; }
.kl-sbg .kl-sec-ab .kf-btn.kl-sec-cb { width: 50px; }
.kl-sbg { height: 100%; }
.kl-sbg .kl-sec-l { height: 100%; padding: 4px 0 0; background: none; box-shadow: none; border-radius: 0; display: flex; flex-direction: column; }
.kl-sbg .kl-sec-ring { width: 104px; height: 104px; box-shadow: inset 0 0 0 7px var(--c); }
.kl-sbg .kl-sec-ring svg { width: 42px; height: 42px; }
.kl-sbg .kl-sec-l h3 { font-size: 24px; margin-top: 10px; }
.kl-sbg .kl-sec-l > p { font-size: 14px; }
.kl-sbg .kl-sec-chips { margin-top: 10px; gap: 6px; }
.kl-sbg .kl-sec-chips .kl-chip { height: 30px; font-size: 12.5px; padding: 0 10px; }
.kl-sbg .kl-sec-al { margin-top: auto; }
.kl-sbg .kl-sec-al h4 { display: none; }
.kl-sbg .kl-sec-ab .kf-btn { height: 50px; font-size: 16px; }
.kl-sec-r.kl-sec-r2 { display: block; overflow-y: auto; overscroll-behavior: contain; padding-right: 4px; }
.kl-sg { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 800; letter-spacing: .07em; color: #B4AECB; text-transform: uppercase; margin: 4px 0 10px; }
.kl-sg span { display: flex; align-items: center; gap: 8px; }
.kl-sg svg { width: 16px; height: 16px; color: #7BEAA4; }
.kl-sg small { margin-left: auto; font-size: 13px; letter-spacing: .02em; color: #7BEAA4; text-transform: none; }
.kl-sg.bad svg, .kl-sg.bad small { color: #FF9C80; }
.kl-sis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 18px; }
.kl-si { min-height: 118px; border-radius: 20px; background: rgba(255,255,255,.05); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 4px; padding: 10px; min-width: 0; }
.kl-si span { width: 46px; height: 46px; border-radius: 15px; background: rgba(74,222,128,.14); color: #4ADE80; display: grid; place-items: center; margin-bottom: 4px; }
.kl-si span svg { width: 23px; height: 23px; }
.kl-si b { font-size: 14.5px; font-weight: 800; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kl-si small { font-size: 12.5px; font-weight: 700; color: #B4AECB; }
.kl-si.bad { background: rgba(255,138,107,.14); box-shadow: inset 0 0 0 2px rgba(255,138,107,.55); }
.kl-si.bad span { background: rgba(255,138,107,.2); color: #FF9C80; } .kl-si.bad small { color: #FF9C80; }
.kl-si.off { opacity: .55; } .kl-si.off span { background: rgba(255,255,255,.08); color: #8C86A6; }
.kl-si.more { color: #B4AECB; }
.kl-si .kl-btn { margin-top: 4px; }
.kl-cams { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 18px; }
.kl-cams .kl-chip { height: 50px; padding: 0 18px; }
.kl-cams .kl-chip svg { width: 18px; height: 18px; }
.kl-cams .kl-chip.on { background: #F3F1FA; color: #15121F; }
.kl-camv { position: relative; height: calc(100% - 110px); min-height: 300px; border-radius: 24px; overflow: hidden; background: #141A26; display: grid; place-items: center; }
.kl-camv img { width: 100%; height: 100%; object-fit: cover; display: block; }
.kl-camt { position: absolute; left: 16px; top: 16px; display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px; border-radius: 15px; background: rgba(0,0,0,.55); font-size: 14px; font-weight: 800; }
.kl-camt i { width: 8px; height: 8px; border-radius: 50%; background: #FF5A5A; }
.kl-camx { position: absolute; right: 14px; top: 12px; height: 42px; padding: 0 16px; border: 0; border-radius: 14px; background: rgba(0,0,0,.55); color: #F3F1FA; display: flex; align-items: center; gap: 8px; font: 800 15px var(--font-body, Inter, system-ui, sans-serif); cursor: pointer; }
.kl-camx svg { width: 16px; height: 16px; }
@media (max-width: 720px) { .kl-sis { grid-template-columns: repeat(2, minmax(0, 1fr)); } .kl-camv { height: 260px; min-height: 0; } }
/* 0.81.0: Rum's big card (the screen's room and the hall) */
.kl-rbig { display: flex; flex-direction: column; gap: 10px; height: 100%; }
.kl-rb { flex: 1; min-height: 0; border-radius: 22px; padding: 12px 14px; background: rgba(255,255,255,.05); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); display: flex; flex-direction: column; }
.kl-rb.on { background: linear-gradient(150deg, rgba(245,200,75,.22), rgba(255,255,255,.04) 70%); box-shadow: inset 0 0 0 1.5px rgba(245,200,75,.45); }
.kl-rbh { display: flex; align-items: center; gap: 12px; }
.kl-rbh > div { flex: 1; min-width: 0; }
.kl-rbh b { display: block; font-size: 19px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kl-rbh small { display: block; font-size: 13px; font-weight: 700; color: #B4AECB; }
.kl-rb.on .kl-rbh small { color: #F5C84B; }
.kl-rbi { width: 46px; height: 46px; border-radius: 15px; background: rgba(255,255,255,.08); color: #8C86A6; display: grid; place-items: center; flex: none; }
.kl-rbi svg { width: 24px; height: 24px; }
.kl-rb.on .kl-rbi { background: #F5C84B; color: #3A2E05; box-shadow: 0 0 22px rgba(245,200,75,.4); }
.kl-rbs { margin-top: 10px; }
.kl-rbls { display: flex; gap: 6px; margin-top: auto; padding-top: 8px; overflow: hidden; }
.kl-rbls .kl-rbl { display: inline-flex; align-items: center; gap: 5px; height: 32px; padding: 0 10px 0 5px; border: 0; border-radius: 16px; background: rgba(255,255,255,.07); color: #B4AECB; font: 800 12.5px var(--font-body, Inter, system-ui, sans-serif); white-space: nowrap; cursor: pointer; flex: none; }
.kl-rbl i { width: 22px; height: 22px; border-radius: 50%; background: rgba(255,255,255,.15); display: grid; place-items: center; }
.kl-rbl i svg { width: 12px; height: 12px; }
.kl-rbl.on { background: rgba(245,200,75,.22); color: #FBE7A8; } .kl-rbl.on i { background: #F5C84B; color: #3A2E05; }
/* 0.81.0: Indkøb */
.kl-shop { display: grid; grid-template-columns: 440px minmax(0, 1fr); gap: 24px; height: 100%; min-height: 0; }
.kl-sh-l { border-radius: 26px; background: rgba(255,255,255,.045); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); padding: 20px 22px; display: flex; flex-direction: column; min-height: 0; }
.kl-shk { font-size: 13px; font-weight: 800; letter-spacing: .07em; color: #7BEAA4; text-transform: uppercase; }
.kl-sht { font-size: 28px; font-weight: 800; margin-top: 2px; }
.kl-shq { display: flex; align-items: center; gap: 10px; height: 64px; border-radius: 22px; background: rgba(255,255,255,.08); box-shadow: inset 0 0 0 2px rgba(74,222,128,.5); margin-top: 16px; padding: 0 8px 0 18px; flex: none; }
.kl-shq > svg { width: 22px; height: 22px; color: #8C86A6; flex: none; }
.kl-shq input { flex: 1; min-width: 0; height: 100%; border: 0; background: transparent; color: #F3F1FA; font: 700 19px var(--font-body, Inter, system-ui, sans-serif); outline: none; }
.kl-shq input::placeholder { color: #8C86A6; font-weight: 600; }
.kl-shq button { width: 48px; height: 48px; flex: none; border: 0; border-radius: 16px; background: #4ADE80; color: #0F2A18; display: grid; place-items: center; cursor: pointer; }
.kl-shq button svg { width: 24px; height: 24px; }
.kl-shhits { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; overflow-y: auto; min-height: 0; }
.kl-shint { font-size: 15px; font-weight: 700; color: #B4AECB; margin: 6px 4px; }
.kl-shit { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 6px 12px; border: 0; border-radius: 14px; background: rgba(255,255,255,.05); color: #F3F1FA; text-align: left; cursor: pointer; font: inherit; flex: none; }
.kl-shit img, .kl-shr img { width: 40px; height: 40px; border-radius: 10px; object-fit: contain; background: #fff; flex: none; }
.kl-shico { width: 40px; height: 40px; border-radius: 12px; background: rgba(255,255,255,.08); display: grid; place-items: center; flex: none; }
.kl-shico svg { width: 20px; height: 20px; }
.kl-shn { flex: 1; min-width: 0; }
.kl-shn b { display: block; font-size: 16px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kl-shn small { display: block; font-size: 12.5px; font-weight: 700; color: #B4AECB; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kl-shit em, .kl-shr em { font-style: normal; font-size: 14px; font-weight: 800; color: #D7D2EA; white-space: nowrap; }
.kl-shit > i { display: grid; place-items: center; color: #7BEAA4; } .kl-shit > i svg { width: 18px; height: 18px; }
.kl-sheb { font-size: 13px; font-weight: 800; letter-spacing: .07em; color: #B4AECB; text-transform: uppercase; margin-top: 18px; }
.kl-shchips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.kl-shbud { margin-top: auto; display: flex; align-items: center; gap: 12px; border-radius: 18px; background: rgba(74,222,128,.12); padding: 12px 16px; flex: none; }
.kl-shbud svg { width: 22px; height: 22px; color: #F5C84B; }
.kl-shbud small { display: block; font-size: 13px; font-weight: 700; color: #B4AECB; } .kl-shbud b { font-size: 18px; font-weight: 800; }
.kl-sh-r { min-height: 0; overflow-y: auto; overscroll-behavior: contain; columns: 2; column-gap: 14px; padding-right: 4px; }
.kl-shg { break-inside: avoid; border-radius: 22px; background: rgba(255,255,255,.045); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); padding: 14px 14px 10px; margin-bottom: 14px; display: flex; flex-direction: column; gap: 6px; }
.kl-shgh { display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }
.kl-shgh span { width: 36px; height: 36px; border-radius: 12px; background: color-mix(in srgb, var(--c) 18%, transparent); display: grid; place-items: center; color: var(--c); }
.kl-shgh span svg { width: 18px; height: 18px; } .kl-shgh b { font-size: 17px; } .kl-shgh small { margin-left: auto; font-size: 13px; font-weight: 700; color: #8C86A6; }
.kl-shr { display: flex; align-items: center; gap: 10px; min-height: 52px; border: 0; border-radius: 14px; background: rgba(255,255,255,.04); padding: 4px 12px; color: #F3F1FA; text-align: left; cursor: pointer; font: inherit; }
.kl-shr > i { width: 24px; height: 24px; border-radius: 8px; box-shadow: inset 0 0 0 2px var(--c); flex: none; }
.kl-shr img { width: 34px; height: 34px; }
.kl-shr .kl-shn b { font-size: 15px; }
@media (max-width: 720px) { .kl-shop { grid-template-columns: minmax(0, 1fr); height: auto; } .kl-sh-r { columns: 1; overflow: visible; } }
/* 0.81.0: Strøm's big card = the Elpriser popup's top, still */
.kl-sb .ep-hero { margin: 0; padding: 0; background: none; box-shadow: none; }
.kl-sb .ep-bar, .kl-sb .ep-num { animation: none !important; transition: none !important; }
.kl-sb .ep-tip { display: none; }
/* 0.80.0: the big cards in Let (Biler, I aften) */
.kk-b.kl-bigf { padding: 0 18px 16px; }
.kl-bb { display: flex; flex-direction: column; gap: 10px; height: 100%; }
.kl-bbh b { display: block; font-size: 21px; font-weight: 800; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kl-bbh small { display: block; margin-top: 3px; font-size: 14px; font-weight: 600; color: #B4AECB; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kl-bcs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.kl-bc { text-align: left; border: 0; cursor: pointer; color: #F3F1FA; border-radius: 18px; padding: 10px 12px; background: rgba(255,255,255,.05); box-shadow: inset 0 3px 0 var(--c), inset 0 0 0 1px rgba(255,255,255,.08); min-width: 0; }
.kl-bcn { display: flex; align-items: center; gap: 6px; font-size: 14px; }
.kl-bcn svg { width: 14px; height: 14px; color: var(--c); flex: none; }
.kl-bcgo { margin-left: auto; font-style: normal; font-size: 20px; line-height: 1; color: #8C86A6; }
.kl-bc { padding: 12px 14px 14px; }
.kl-bpr { margin-top: auto; }
.kl-bcn b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 800; }
.kl-bcp { display: block; font-size: 28px; font-weight: 800; letter-spacing: -.02em; line-height: 1.15; }
.kl-bcb { display: block; position: relative; height: 6px; border-radius: 3px; background: rgba(255,255,255,.12); margin-top: 4px; }
.kl-bcb i { display: block; height: 100%; border-radius: 3px; background: var(--c); }
.kl-bcb u { position: absolute; top: -3px; width: 2px; height: 12px; border-radius: 1px; background: #F3F1FA; margin-left: -1px; }
.kl-bc small { display: block; margin-top: 6px; font-size: 12px; font-weight: 700; color: #B4AECB; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kl-bpr > div:first-child { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; font-weight: 700; color: #B4AECB; white-space: nowrap; }
.kl-bbars { display: flex; align-items: flex-end; gap: 2px; height: 34px; margin-top: 6px; }
.kl-bbars i { flex: 1; border-radius: 2px 2px 1px 1px; }
.kl-bbars i.now { box-shadow: 0 0 0 1.5px #F3F1FA; }
.kl-bwin { position: relative; height: 6px; margin-top: 4px; }
.kl-bwin i { position: absolute; top: 0; height: 6px; border-radius: 3px; }
.kl-bseg { margin-top: auto; display: flex; gap: 4px; padding: 4px; height: 46px; border-radius: 23px; background: rgba(255,255,255,.07); }
.kl-bseg button { flex: 1; border: 0; border-radius: 19px; background: transparent; color: #D7D2EA; font: 800 15px var(--font-body, system-ui); display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; }
.kl-bseg button svg { width: 16px; height: 16px; }
.kl-bseg button[aria-pressed="true"] { background: #F3F1FA; color: #15121F; }
.kl-mb { position: relative; height: 100%; }
.kl-mbp { position: absolute; left: -6px; top: -16px; width: 156px; height: 156px; }
.kl-mbp svg { width: 156px; height: 156px; display: block; }
.kl-mbi { position: absolute; left: 166px; top: -8px; right: 0; }
.kl-mbt { display: block; font-size: 28px; font-weight: 800; letter-spacing: -.02em; line-height: 1.1; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.kl-mbtags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.kl-mbtags span { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px; border-radius: 14px; background: rgba(255,255,255,.08); font-size: 13px; font-weight: 800; }
.kl-mbtags span.r { background: rgba(156,140,255,.2); color: #C9BFFF; }
.kl-mbtags svg { width: 13px; height: 13px; }
.kl-mbtm { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
.kl-mbtm > span svg { width: 40px; height: 40px; display: block; }
.kl-mbtm small { display: block; font-size: 11px; font-weight: 800; letter-spacing: .07em; color: #8C86A6; text-transform: uppercase; }
.kl-mbtm b { display: block; font-size: 15px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 180px; }
.kl-mbw { position: absolute; left: 0; right: 0; bottom: 60px; display: flex; gap: 6px; }
.kl-mwd { flex: 1 1 0; min-width: 0; text-align: center; }
.kl-mwd span { display: flex; justify-content: center; height: 38px; }
.kl-mwd span svg { width: 38px; height: 38px; display: block; }
.kl-mwd span i { width: 38px; height: 38px; border-radius: 50%; box-shadow: inset 0 0 0 2px rgba(255,255,255,.2); }
.kl-mwd b { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 12px; font-weight: 800; line-height: 1.2; color: #F3F1FA; margin-top: 2px; overflow-wrap: anywhere; }
.kl-mwd small { display: block; margin-top: 4px; font-size: 11px; font-weight: 800; letter-spacing: .06em; color: #B4AECB; }
.kl-mbb { position: absolute; left: 0; right: 0; bottom: 0; display: flex; gap: 8px; }
.kl-mbb button { flex: 1; height: 48px; border: 0; border-radius: 16px; background: rgba(255,255,255,.1); color: #F3F1FA; font: 800 15px var(--font-body, system-ui); display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; }
.kl-mbb button.w { flex: 1.3; background: #F3F1FA; color: #15121F; }
.kl-mbb button svg { width: 16px; height: 16px; }
/* 0.80.0: Let's wide popups (Sikkerhed, Rum) */
.kl-wb { overflow: auto; }
.kl-wb h4 { font-size: 13px; font-weight: 800; letter-spacing: .07em; color: #B4AECB; text-transform: uppercase; margin: 22px 0 10px; }
.kl-chip { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 16px; border-radius: 20px; border: 0; background: rgba(255,255,255,.08); color: #F3F1FA; font: 700 15px var(--font-body, system-ui); white-space: nowrap; cursor: pointer; }
.kl-chip svg { width: 15px; height: 15px; }
.kl-chip i { width: 26px; height: 26px; border-radius: 50%; margin-left: -8px; }
.kl-chip.ok { background: rgba(74,222,128,.12); color: #7BEAA4; height: 36px; cursor: default; }
.kl-sec { display: grid; grid-template-columns: 400px 1fr; gap: 24px; height: 100%; }
.kl-sec-l { border-radius: 26px; padding: 22px; background: linear-gradient(170deg, color-mix(in srgb, var(--c) 14%, transparent), rgba(255,255,255,.03) 55%); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); overflow: hidden; }
.kl-sec-ring { display: grid; place-items: center; width: 150px; height: 150px; margin: 0 auto; border-radius: 50%; color: var(--c); background: color-mix(in srgb, var(--c) 10%, transparent); box-shadow: inset 0 0 0 8px var(--c); }
.kl-sec-ring svg { width: 56px; height: 56px; }
.kl-sec-l h3 { text-align: center; font-size: 30px; font-weight: 800; margin: 16px 0 0; }
.kl-sec-l > p { text-align: center; margin: 4px 0 0; font-size: 16px; font-weight: 700; color: #B4AECB; }
.kl-sec-l > p.bad { color: #FF9C80; }
.kl-sec-chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 16px; }
.kl-sec-ab { display: flex; gap: 8px; }
.kl-sec-ab .kf-btn { flex: 1; height: 56px; border-radius: 18px; justify-content: center; font-size: 17px; }
.kl-sec-log div { display: flex; align-items: center; gap: 10px; margin-top: 8px; font-size: 15px; font-weight: 700; }
.kl-sec-log span { width: 44px; color: #8C86A6; flex: none; }
.kl-sec-log svg { width: 16px; height: 16px; flex: none; color: #B4AECB; }
.kl-sec-log b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kl-sec-r { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 16px; min-height: 0; }
.kl-st { border-radius: 26px; padding: 18px 20px; background: rgba(255,255,255,.045); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); display: flex; flex-direction: column; gap: 8px; min-height: 0; overflow: hidden; }
.kl-sth { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.kl-sth > span { width: 40px; height: 40px; border-radius: 13px; display: grid; place-items: center; color: #7BEAA4; background: rgba(74,222,128,.14); flex: none; }
.kl-sth svg { width: 20px; height: 20px; }
.kl-sth b { display: block; font-size: 19px; font-weight: 800; }
.kl-sth small { display: block; font-size: 13px; font-weight: 700; color: #7BEAA4; }
.kl-st.bad .kl-sth > span { color: #FF9C80; background: rgba(255,138,107,.16); }
.kl-st.bad .kl-sth small { color: #FF9C80; }
.kl-sr { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 12px; border-radius: 14px; background: rgba(255,255,255,.04); font-size: 16px; font-weight: 700; }
.kl-sr > i { width: 10px; height: 10px; border-radius: 50%; background: #4ADE80; flex: none; }
.kl-sr > svg { width: 18px; height: 18px; flex: none; color: #FFA15C; }
.kl-sr b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kl-sr small { margin-left: auto; font-size: 14px; font-weight: 700; color: #B4AECB; white-space: nowrap; }
.kl-sr.bad { background: rgba(255,138,107,.14); box-shadow: inset 0 0 0 1.5px rgba(255,138,107,.5); }
.kl-sr.bad > i { background: #FF8A6B; }
.kl-sr.bad small { color: #FF9C80; }
.kl-sr.off { opacity: .6; }
.kl-sr .kl-btn { height: 34px; }
.kl-more { font-size: 14px; font-weight: 700; color: #B4AECB; padding: 0 4px; }
.kl-rm { display: grid; grid-template-columns: 470px 1fr; grid-template-rows: auto 1fr; gap: 18px 24px; height: 100%; }
.kl-rcs { grid-column: 1 / -1; display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; }
.kl-rc { display: inline-flex; align-items: center; gap: 8px; height: 46px; padding: 0 18px; border-radius: 23px; border: 0; background: rgba(255,255,255,.08); color: #F3F1FA; font: 700 15px var(--font-body, system-ui); white-space: nowrap; cursor: pointer; flex: none; }
.kl-rc.on { background: #F3F1FA; color: #15121F; }
.kl-rc i { width: 10px; height: 10px; border-radius: 50%; background: #F5C84B; box-shadow: 0 0 8px rgba(245,200,75,.7); }
.kl-rm-l { border-radius: 26px; padding: 22px; background: linear-gradient(170deg, rgba(245,200,75,.14), rgba(255,255,255,.03) 55%); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); overflow: auto; min-height: 0; }
.kl-rm-h { display: flex; align-items: center; gap: 18px; }
.kl-rm-ic { width: 96px; height: 96px; border-radius: 30px; flex: none; display: grid; place-items: center; color: #F5C84B; background: rgba(245,200,75,.18); }
.kl-rm-ic svg { width: 50px; height: 50px; }
.kl-rm-ic ha-icon { --mdc-icon-size: 50px; }
.kl-rm-h h3 { margin: 0; font-size: 40px; font-weight: 800; letter-spacing: -.02em; line-height: 1.05; }
.kl-rm-h small { display: block; margin-top: 6px; font-size: 17px; font-weight: 700; color: #F5C84B; }
.kl-rm-h .kf-btn { margin-left: auto; align-self: flex-start; height: 46px; border-radius: 16px; font-size: 15px; }
.kl-rm-all { margin-top: 24px; border-radius: 22px; background: rgba(255,255,255,.05); padding: 18px 20px; }
.kl-rm-all > div { display: flex; align-items: center; gap: 16px; }
.kl-rm-pw { width: 64px; height: 64px; border-radius: 50%; border: 0; display: grid; place-items: center; background: rgba(255,255,255,.1); color: #F3F1FA; cursor: pointer; flex: none; }
.kl-rm-all.on .kl-rm-pw { background: #F5C84B; color: #3A2E05; }
.kl-rm-pw svg { width: 28px; height: 28px; }
.kl-rm-all span b { display: block; font-size: 22px; font-weight: 800; }
.kl-rm-all span small { font-size: 14px; font-weight: 700; color: #B4AECB; }
.kl-rm-all > div > b { margin-left: auto; font-size: 34px; font-weight: 800; }
.kl-rm-sl { display: block; position: relative; height: 32px; margin-top: 10px; }
.kl-rm-sl::before { content: ""; position: absolute; left: 0; right: 0; top: 10px; height: 12px; border-radius: 6px; background: linear-gradient(90deg, #F5C84B var(--p), rgba(255,255,255,.12) var(--p)); }
.kl-rm-sl input { position: absolute; inset: 0; width: 100%; margin: 0; opacity: 0; cursor: pointer; }
.kl-rm-sl::after { content: ""; position: absolute; top: 0; left: calc(var(--p) - 16px); width: 32px; height: 32px; border-radius: 50%; background: #F3F1FA; box-shadow: 0 3px 10px rgba(0,0,0,.4); pointer-events: none; }
.kl-rm-sc { display: flex; flex-wrap: wrap; gap: 8px; }
.kl-rm-sc .kl-chip { height: 48px; padding: 0 18px 0 16px; }
.kl-rm-also { display: flex; flex-direction: column; gap: 8px; }
.kl-rm-r { min-height: 0; overflow: auto; }
.kl-rm-r h4 { margin-top: 0; }
.kl-lts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.kl-lt { border-radius: 22px; padding: 16px 18px; background: rgba(255,255,255,.045); }
.kl-lt.on { background: linear-gradient(150deg, rgba(245,200,75,.2), rgba(255,255,255,.04) 70%); box-shadow: inset 0 0 0 1.5px rgba(245,200,75,.45); }
.kl-lt > div { display: grid; grid-template-columns: 42px 1fr auto; grid-template-rows: auto auto; column-gap: 12px; align-items: center; }
.kl-lt > div > span { grid-row: 1 / 3; width: 42px; height: 42px; border-radius: 14px; display: grid; place-items: center; background: rgba(255,255,255,.08); color: #B4AECB; }
.kl-lt.on > div > span { background: #F5C84B; color: #3A2E05; }
.kl-lt > div > span svg { width: 20px; height: 20px; }
.kl-lt b { font-size: 18px; font-weight: 800; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kl-lt small { grid-column: 2; font-size: 14px; font-weight: 700; color: #8C86A6; }
.kl-lt.on small { color: #F5C84B; }
.kl-lt .kl-sw { grid-column: 3; grid-row: 1 / 3; }
.kl-lt u { display: block; height: 6px; border-radius: 3px; background: rgba(255,255,255,.1); margin-top: 16px; text-decoration: none; overflow: hidden; }
.kl-lt u i { display: block; height: 100%; background: #F5C84B; }
.kl-lt .kl-sw.on { background: #F5C84B; }
/* 0.82.0: Rum fits the tablet: a smaller big card, and a popup that never scrolls */
.kl-rb { padding: 10px 12px; }
.kl-rbh { gap: 10px; }
.kl-rbh b { font-size: 17px; }
.kl-rbh small { font-size: 12.5px; }
.kl-rbi { width: 38px; height: 38px; border-radius: 12px; }
.kl-rbi svg { width: 20px; height: 20px; }
.kl-rb .kl-sw { width: 46px; height: 28px; border-radius: 14px; }
.kl-rb .kl-sw i { left: 3px; top: 3px; width: 22px; height: 22px; }
.kl-rb .kl-sw.on i { transform: translateX(18px); }
.kl-rbs.kl-rm-sl { height: 22px; margin: 8px 11px 0; }
.kl-rbs.kl-rm-sl::before { top: 8px; height: 6px; border-radius: 3px; }
.kl-rbs.kl-rm-sl::after { width: 22px; height: 22px; left: calc(var(--p) - 11px); }
.kl-rbls { gap: 5px; padding-top: 6px; }
.kl-rbls .kl-rbl { height: 28px; padding: 0 9px 0 4px; font-size: 12px; max-width: 128px; overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; min-width: 0; }
.kl-rbl i { width: 20px; height: 20px; flex: none; }
.kl-rbm { flex: none; height: 28px; padding: 0 9px; border-radius: 14px; background: rgba(255,255,255,.07); color: #B4AECB; font-size: 12px; font-weight: 800; display: inline-flex; align-items: center; }
.kl-rm { grid-template-columns: 410px minmax(0, 1fr); gap: 16px 22px; min-height: 0; }
.kl-rm-l { padding: 18px; overflow: hidden; display: flex; flex-direction: column; }
.kl-rm-h { gap: 14px; }
.kl-rm-ic { width: 64px; height: 64px; border-radius: 20px; }
.kl-rm-ic svg { width: 34px; height: 34px; }
.kl-rm-ic ha-icon { --mdc-icon-size: 34px; }
.kl-rm-h > div { min-width: 0; flex: 1; }
.kl-rm-h h3 { font-size: 28px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kl-rm-h small { font-size: 15px; margin-top: 3px; }
.kl-rm-h .kf-btn { height: 42px; padding: 0 14px; flex: none; }
.kl-rm-all { margin-top: 16px; padding: 14px 16px; }
.kl-rm-pw { width: 52px; height: 52px; }
.kl-rm-pw svg { width: 24px; height: 24px; }
.kl-rm-all span b { font-size: 19px; }
.kl-rm-all > div > b { font-size: 28px; }
.kl-rm-sl { height: 28px; margin: 8px 14px 0; }
.kl-rm-sl::before { top: 9px; height: 10px; }
.kl-rm-sl::after { width: 28px; height: 28px; left: calc(var(--p) - 14px); }
.kl-rm-l h4 { margin: 16px 0 8px; }
.kl-rm-sc { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.kl-rm-sc .kl-chip { height: 40px; padding: 0 12px 0 10px; font-size: 14px; min-width: 0; }
.kl-rm-sc .kl-chip span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kl-rm-sc .kl-chip i { flex: none; }
.kl-rm-also .kl-sr { min-height: 40px; }
.kl-rm-r { overflow: auto; }
.kl-lts { gap: 10px; }
.kl-lts.d3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.kl-lts.d4 { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.kl-lts.d3 .kl-lt, .kl-lts.d4 .kl-lt { padding: 10px 12px; border-radius: 18px; }
.kl-lts.d3 .kl-lt > div, .kl-lts.d4 .kl-lt > div { grid-template-columns: 34px 1fr auto; column-gap: 10px; }
.kl-lts.d3 .kl-lt > div > span, .kl-lts.d4 .kl-lt > div > span { width: 34px; height: 34px; border-radius: 11px; }
.kl-lts.d3 .kl-lt b, .kl-lts.d4 .kl-lt b { font-size: 15px; }
.kl-lts.d3 .kl-lt small, .kl-lts.d4 .kl-lt small { font-size: 12.5px; }
.kl-lts.d3 .kl-lt u, .kl-lts.d4 .kl-lt u { height: 4px; margin-top: 9px; }
.kl-lts.d3 .kl-sw, .kl-lts.d4 .kl-sw { width: 46px; height: 28px; border-radius: 14px; }
.kl-lts.d3 .kl-sw i, .kl-lts.d4 .kl-sw i { left: 3px; top: 3px; width: 22px; height: 22px; }
.kl-lts.d3 .kl-sw.on i, .kl-lts.d4 .kl-sw.on i { transform: translateX(18px); }
.kl-lts.d4 .kl-lt > div { grid-template-columns: 30px 1fr auto; column-gap: 8px; }
.kl-lts.d4 .kl-lt > div > span { width: 30px; height: 30px; }
.kl-lts.d4 .kl-lt b { font-size: 14px; }
/* 0.79.0: the small cards (Let 2) */
.kk:not(.full) .kk-c:not(.big) { height: var(--kk-smh, 196px); border-radius: 24px; background: linear-gradient(180deg, rgba(38,32,64,.94), rgba(22,18,38,.96)); box-shadow: 0 10px 26px rgba(0,0,0,.35), inset 0 0 0 1px rgba(255,255,255,.07); }
.kk:not(.full) .kk-c:not(.big)::before { left: 22px; right: 22px; height: 4px; border-radius: 0 0 4px 4px; opacity: 1; }
.kk:not(.full) .kk-c:not(.big)::after { content: ""; position: absolute; inset: 0; pointer-events: none; background: radial-gradient(130% 70% at 50% 0%, color-mix(in srgb, var(--c) 20%, transparent), transparent 70%); }
.kk:not(.full) .kk-c:not(.big) .kk-h { left: 14px; top: 14px; }
.kk:not(.full) .kk-c:not(.big) .kk-eb { font-size: 11.5px; letter-spacing: .08em; max-width: 118px; }
/* the face is drawn at 144 × 176 and scaled with the card when the cards must be smaller to fit */
.kk-s.kl2 { width: 144px; height: 196px; transform: scale(var(--kl-k, 1)); transform-origin: 0 0; }
.kl-art { position: absolute; left: 0; right: 0; top: 36px; height: 100px; z-index: 1; }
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
.kl-appl:not(.framed) .apb-hero { border-radius: 0; height: 100%; background: transparent !important; }
.kl-appl.framed { left: 50%; right: auto; width: 112px; height: 88px; margin-left: -56px; top: 0; border-radius: 16px; -webkit-mask-image: none; mask-image: none; box-shadow: 0 6px 16px rgba(0,0,0,.35), inset 0 0 0 1px rgba(255,255,255,.08); }
.kl-appl.framed .apb-hero { border-radius: 0; height: 100%; }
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
.kl-hz { position: absolute; left: 0; right: 0; bottom: 0; height: calc(var(--kk-smh, 196px) + 36px + 118px + env(safe-area-inset-bottom, 0px)); pointer-events: none; background: linear-gradient(180deg, rgba(18,15,30,0), rgba(18,15,30,.9) 92px, #120F1E 110px); }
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
/* 0.80.0: the big popups on a phone: one column that scrolls */
@media (max-width: 720px) {
  .kk-sheet.kf-psheet { height: calc(100vh - 24px); }
  .kf-pop .kk-shh { padding: 18px 16px 12px; flex-wrap: wrap; gap: 10px; }
  .kf-pop .kk-shh > div { max-width: none; flex: 1 1 0; }
  .kf-pop .kk-shh h2 { font-size: 26px; }
  .kf-pop .kk-shi { width: 44px; height: 44px; }
  .kf-pop .kk-shx { height: 44px; padding: 0 14px; }
  .kf-ptabs { position: static; transform: none; width: 100%; order: 9; height: 50px; }
  .kf-ptabs button { font-size: 14px; gap: 6px; }
  .kf-pb { padding: 0 16px 20px; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; }
  .kfm-top, .kfm-bot, .kfb, .kfd, .kfd-l, .kl-sec, .kl-rm { display: grid; grid-template-columns: minmax(0, 1fr) !important; grid-template-rows: none; height: auto; gap: 16px; }
  .kfm-bot, .kfd-x { position: static; width: auto; margin-top: 16px; }
  .kfm-title { font-size: 36px; }
  .kf-pop .kk-shh > .kf-ptabs button { flex: 1 1 0; min-width: 0; padding: 0 6px; }
  .kfm2 { height: auto; } .kfm-main { grid-template-columns: minmax(0, 1fr); gap: 16px; } .kfm-main .kfm-title { font-size: 36px; } .kfm2 .kf-zc { width: 220px; }
  .kfm-sub { font-size: 17px; }
  .kfm-bar { margin-top: 16px; }
  .kfm-ctl { gap: 10px; justify-content: center; }
  .kfm-ctl .kf-round { width: 52px; height: 52px; }
  .kfm-ctl .kf-round.main { width: 72px; height: 72px; }
  .kfm-zones, .kfm-q { grid-template-columns: minmax(0, 1fr) !important; }
  .kfx-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .kfb-tn, .kfb-wk { overflow: visible; }
  .kfb-cars { grid-template-columns: minmax(0, 1fr); }
  .kfb-tabs, .kfb-cells { gap: 4px; }
  .kfb-dt b { font-size: 13px; } .kfb-dt small { font-size: 12px; }
  .kfb-cell { height: 52px; border-radius: 12px; } .kfb-cell b { font-size: 16px; } .kfb-cell small { font-size: 11px; }
  .kfd-plate { justify-self: center; }
  .kfd-plate svg { width: 180px; height: 180px; }
  .kfd-r { overflow: visible; }
  .kfd-x { grid-template-columns: minmax(0, 1fr); }
  .kfd.xtra .kfd-b { display: none; }
  .kl-sec-r, .kl-lts { grid-template-columns: minmax(0, 1fr); grid-auto-rows: auto; }
  .kl-rm-r { overflow: visible; }
  .kl-rm-h h3 { font-size: 28px; }
  .kl-rm-ic { width: 64px; height: 64px; border-radius: 20px; }
  .kl-rm-ic svg { width: 34px; height: 34px; }
  .kl-rsel, .kl-rcs { flex-wrap: nowrap; overflow-x: auto; }
  .kf-pop .kk-shh > .kf-ptabs { position: static; transform: none; width: 100%; max-width: none; flex: 0 0 100%; order: 9; height: 50px; }
  .kfb-pr > div:first-child { flex-wrap: wrap; gap: 2px 8px; }
  .kfs { grid-template-columns: minmax(0, 1fr); }
  .kfs-c { height: auto; min-height: 120px; gap: 12px; }
  .kfs-b { position: static; margin-top: 16px; flex-wrap: wrap; }
  .kfb-th b, .kfb-np b { white-space: nowrap; }
  .kfb-th b { font-size: 22px; }
  .kfb-th > div { min-width: 0; }
  .kfb-np { padding: 6px 12px; }
  .kfb-moon { width: 44px; height: 44px; }
  .kfb-pic { height: 70px; }
  .kl-rm-all span b { font-size: 18px; white-space: nowrap; }
  .kl-rm-all > div > b { font-size: 26px; white-space: nowrap; }
  .kl-rm-pw { width: 52px; height: 52px; }
}
`;
