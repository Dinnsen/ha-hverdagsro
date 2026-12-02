/* Hverdagsro – the quick sheet behind the + button. It starts from the bottom: one field at the very bottom (an
   amount is booked in Middagsro, an item goes on the shopping list, a word finds a routine or a car), the family's
   routines and the alarm right above it, then Middagsro (the week's budget, the list, Ofte købt) and the cars from
   EV Planner (Ladning, Klima, Klar kl.) at the top. Cars and Middagsro are for the parents. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { carSheet, climateOf, evCars, evDomain, setCar, subscribeEvp } from "./hv-energy.js";
import { mrPanel } from "./hv-middagsro.js";

const REMA_ID = "11deC"; // Middagsro's id for REMA 1000 (its purchases are booked on it)
const AMOUNT = /^\s*(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:kr\.?|,-)?\s*$/i;
const S = { q: "", hits: [], hitsQ: "", searching: false, added: {}, mr: null, mrAt: 0, mrLoading: false, often: null, sel: 0, body: "" };

const krd = (ctx, v, dec = 0) => `${ctx.fmt?.num ? ctx.fmt.num(v, dec) : Number(v).toFixed(dec)} kr.`;
// "LETMÆLK 1,5% ARLA, ØKOLOGISK" → "Letmælk 1,5%", "SKUMVASKEKLUDE REMA 1000 HALVE" → "Skumvaskeklude halve".
const clean = (name, words = 0) => {
  let s = String(name || "").replace(/\s*(?:land\/)?kl\.:?\s*(?:se varen|\d)/gi, "").replace(/\s*rema 1000/gi, "").replace(/\s+,/g, ",");
  s = s.replace(/(\d),(\d)/g, "$1\u0001$2").split(",")[0].replace(/\u0001/g, ",").trim().toLowerCase();
  if (words) s = s.split(/\s+/).slice(0, words).join(" ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const hm = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(+d) ? "" : `${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
};

/* ------------------------------------------------------------------ what the sheet shows */
export function qsCars(ctx) {
  if (!ctx.isParent || !evDomain(ctx)) return [];
  subscribeEvp(ctx);
  try {
    return evCars(ctx);
  } catch (err) {
    return [];
  }
}
export const qsMiddagsro = (ctx) => (ctx.isParent && mrPanel(ctx.hass) ? true : false);

async function mrLoad(ctx, repaint, force = false) {
  if (!qsMiddagsro(ctx) || S.mrLoading || (!force && S.mr && Date.now() - S.mrAt < 120000)) return;
  S.mrLoading = true;
  try {
    S.mr = await ctx.hass.callWS({ type: "middagsro/state" });
    S.mrAt = Date.now();
    const items = (S.mr?.receipts?.items || []).filter((i) => i.frequent).slice(0, 10);
    if (!S.often && items.length && S.mr?.shop?.rema !== false) {
      S.often = items.map((i) => ({ name: i.name, label: clean(i.name, 2), product: undefined }));
      ctx.hass
        .callWS({ type: "middagsro/items/images", entry_id: S.mr.entry_id, names: items.map((i) => i.name), products: true })
        .then((found) => S.often?.forEach((o) => (o.product = found?.[o.name] || null)))
        .catch(() => S.often?.forEach((o) => (o.product = null)))
        .finally(repaint);
    }
  } catch (err) {
    S.mr = null;
  }
  S.mrLoading = false;
  repaint();
}

function mrWs(ctx, type, data = {}) {
  return ctx.hass.callWS({ type, ...(S.mr?.entry_id ? { entry_id: S.mr.entry_id } : {}), ...data });
}
const mrStore = () => (!S.mr?.shop || S.mr.shop.rema ? REMA_ID : S.mr.shop.id);
const mrRema = () => !S.mr?.shop || !!S.mr.shop.rema;
const mrOnList = () => (S.mr?.rema_list?.items || []).filter((i) => !i.bought).length + Object.values(S.added).reduce((a, n) => a + n, 0);
const mrListName = () => (mrRema() ? "REMA-listen" : "listen");

/* An amount, an item with an optional count ("2 mælk", "mælk x2") or nothing. */
function parse(raw) {
  const q = String(raw || "").trim();
  if (!q) return { kind: "none" };
  const m = q.match(AMOUNT);
  if (m) return { kind: "amount", amount: Math.round(Number(m[1].replace(",", ".")) * 100) / 100, name: q };
  let qty = 1, name = q;
  const a = q.match(/^(\d{1,2})\s*(?:x|×|stk\.?)?\s+(.+)$/i);
  const b = !a && q.match(/^(.+?)\s+(?:x|×)?\s*(\d{1,2})(?:\s*stk\.?)?$/i);
  if (a) [qty, name] = [Number(a[1]), a[2]];
  else if (b) [qty, name] = [Number(b[2]), b[1]];
  return { kind: "item", qty: Math.max(1, Math.min(qty, 20)), name: name.trim() };
}

/* ------------------------------------------------------------------ drawing */
function carHtml(ctx, c) {
  const cl = climateOf(c);
  const now = c.settings?.mode === "charge_now";
  const plugged = c.connected === true;
  const sub = c.charging ? ctx.t("Lader → {t} %", { t: c.target ?? "–" }) : plugged ? ctx.t("Sat til · mål {t} %", { t: c.target ?? "–" }) : c.home === false ? ctx.t("Ude") : ctx.t("Ikke sat til");
  const ready = c.deadline ? hm(c.deadline) : c.settings?.use_ready_by && c.settings?.ready_by ? String(c.settings.ready_by).slice(0, 5).replace(":", ".") : "";
  const soc = c.soc == null ? null : Math.max(0, Math.min(100, c.soc));
  const col = soc == null ? "rgba(255,255,255,.3)" : soc < 20 ? "#FF7A7A" : soc < 50 ? "#FFB84D" : "#5BE3A4";
  return `<div class="qs-car">
    <button class="qs-carhead" data-qs="car" data-id="${esc(c.key)}" aria-label="${esc(ctx.t("Åbn {name}", { name: c.name }))}">
      <span class="qs-soc" style="background:conic-gradient(${col} 0 ${soc ?? 0}%, rgba(255,255,255,.12) 0)"><span>${soc == null ? "?" : soc}</span></span>
      <span class="qs-ct"><b>${esc(c.name)}</b><small>${esc(cl?.on ? ctx.t("Klima {t}° · kører", { t: cl.temp }) : sub)}</small></span></button>
    <div class="qs-cacts">
      <button data-qs="charge" data-id="${esc(c.key)}" aria-pressed="${now}" class="${now ? "on chg" : ""}">${svg("bolt")}<span>${esc(c.charging ? ctx.t("Lader") : now ? ctx.t("Lad nu") : ctx.t("Ladning"))}</span></button>
      ${cl ? `<button data-qs="climate" data-id="${esc(c.key)}" aria-pressed="${cl.on}" class="${cl.on ? "on clim" : ""}">${svg("fan")}<span>${esc(cl.on ? `${cl.temp}°` : ctx.t("Klima"))}</span></button>` : ""}
      <button data-qs="ready" data-id="${esc(c.key)}" class="${ready ? "set" : ""}">${svg("clock")}<span>${esc(ready || ctx.t("Klar kl."))}</span></button>
    </div></div>`;
}

function mrHtml(ctx) {
  const st = S.mr;
  const wk = st?.budget?.week;
  const left = wk ? Number(wk.remaining ?? (wk.available ?? wk.budget) - wk.spent) : null;
  const budget = !st
    ? `<span class="qs-pill wait">${esc(ctx.t("Henter …"))}</span>`
    : wk
      ? `<button class="qs-pill ${left < 0 ? "bad" : "good"}" data-qs="mr-plan"><i></i>${esc(left < 0 ? ctx.t("{kr} over · uge {w}", { kr: krd(ctx, -left), w: wk.week }) : ctx.t("{kr} tilbage · uge {w}", { kr: krd(ctx, left), w: wk.week }))}</button>`
      : "";
  const list = st ? `<button class="qs-pill list" data-qs="mr-list">${svg("cart")}${esc(ctx.t("{n} på {list}", { n: mrOnList(), list: mrListName() }))}</button>` : "";
  const often = (S.often || [])
    .map((o, i) => {
      const n = S.added[o.label] || 0;
      return `<button class="qs-often${n ? " done" : ""}" data-qs="often" data-i="${i}">${o.product?.image ? `<img src="${esc(o.product.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}<span>${esc(o.label)}</span><em>${n ? svg("check") : svg("plus")}</em></button>`;
    })
    .join("");
  return `<section class="qs-sec"><h3>Middagsro</h3><div class="qs-pills">${budget}${list}</div>${often ? `<p class="qs-hint">${esc(ctx.t("Ofte købt – ét tryk sætter den på listen"))}</p><div class="qs-oftens">${often}</div>` : ""}</section>`;
}

function routineHtml(r) {
  return `<button class="qs-rt${r.armed ? " armed" : ""}" data-qs="run" data-id="${esc(r.id)}" style="--qc:${esc(r.color)}"><span class="qs-ri">${svg(r.icon)}${r.badge ? `<span class="qa-badge">${r.badge}</span>` : ""}</span><b>${esc(r.label)}</b><small>${esc(r.sub)}</small></button>`;
}

function row(kind, attrs, icon, title, sub, color, sel) {
  return `<button class="qs-row${sel ? " sel" : ""}" data-qs="${kind}" ${attrs} style="--qc:${color}"><span class="qs-ri">${icon}</span><span class="qs-rt2"><b>${title}</b>${sub ? `<small>${sub}</small>` : ""}</span>${sel ? `<kbd>Enter</kbd>` : svg("plus", "ic qs-plus")}</button>`;
}

/* What the field finds: the first row is what Enter does. */
function results(ctx, routines, cars) {
  const p = parse(S.q);
  const rows = [];
  const mr = qsMiddagsro(ctx);
  if (p.kind === "amount" && mr && S.mr?.budget?.week) {
    const wk = S.mr.budget.week;
    const after = Number(wk.remaining ?? 0) - p.amount;
    rows.push(["book", "", svg("check"), esc(ctx.t("Kontér {kr}", { kr: krd(ctx, p.amount, p.amount % 1 ? 2 : 0) })), esc(after >= 0 ? ctx.t("på uge {w} · {kr} tilbage bagefter", { w: wk.week, kr: krd(ctx, after) }) : ctx.t("på uge {w} · {kr} over budget bagefter", { w: wk.week, kr: krd(ctx, -after) })), "#2FB57A"]);
  }
  const word = (p.name || "").toLowerCase();
  if (p.kind === "item" && mr) {
    const hits = S.hitsQ === p.name ? S.hits.slice(0, 5) : [];
    hits.forEach((h, i) => rows.push(["mr-add", `data-i="${i}"`, h.image ? `<img src="${esc(h.image)}" alt="" referrerpolicy="no-referrer">` : svg("cart"), `${p.qty > 1 ? `${p.qty}× ` : ""}${esc(clean(h.name))}`, esc([h.underline, h.price ? `${ctx.fmt?.num ? ctx.fmt.num(h.price, 2) : h.price} kr.` : ""].filter(Boolean).join(" · ")), "#7CF2C8"]));
    if (S.searching && !hits.length) rows.push(["", "disabled", svg("search"), esc(ctx.t("Søger …")), "", "rgba(255,255,255,.4)"]);
    if (S.mr?.latest_plan && !S.searching) rows.push(["mr-text", "", svg("edit"), esc(ctx.t("“{q}” som fri tekst", { q: p.name })), esc(ctx.t("på madplanens liste")), "rgba(255,255,255,.5)"]);
  }
  if (word) {
    routines.filter((r) => r.label.toLowerCase().includes(word)).forEach((r) => rows.push(["run", `data-id="${esc(r.id)}"`, svg(r.icon), esc(r.label), esc(r.sub), r.color]));
  }
  if (p.kind === "item" && !mr && ctx.isParent) {
    const shop = (ctx.data.settings.todo || []).find((id) => /indk|shop|handle|grocer/i.test(`${id} ${ctx.name(id)}`));
    if (shop) rows.push(["todo-add", `data-id="${esc(shop)}"`, svg("cart"), esc(ctx.t("Sæt “{q}” på {list}", { q: p.name, list: ctx.name(shop) })), "", "#6E4AFF"]);
  }
  const carHits = word ? cars.filter((c) => c.name.toLowerCase().includes(word) || (word.length > 2 && /^(bil|car|lad|klima)/.test(word))) : [];
  const firstAct = rows.findIndex((r) => r[0]);
  const html = rows.map((r, i) => row(r[0], r[1], r[2], r[3], r[4], r[5], i === firstAct)).join("");
  const carsHtml = carHits.length ? `<section class="qs-sec"><div class="qs-cars">${carHits.map((c) => carHtml(ctx, c)).join("")}</div></section>` : "";
  return html || carsHtml ? `${carsHtml}<div class="qs-rows">${html}</div>` : `<p class="qs-empty">${esc(p.kind === "item" && p.name.length < 2 ? ctx.t("Skriv lidt mere …") : ctx.t("Intet fundet"))}</p>`;
}

/* The sheet's body: at rest the sections (cars at the top, the routines right above the field), or what the field found. */
export function qsBody(ctx, routines) {
  const cars = qsCars(ctx);
  if (S.q.trim()) return results(ctx, routines, cars);
  const out = [];
  if (cars.length) out.push(`<section class="qs-sec"><div class="qs-h"><h3>${esc(ctx.t("Bilerne"))}</h3></div><div class="qs-cars">${cars.map((c) => carHtml(ctx, c)).join("")}</div></section>`);
  if (qsMiddagsro(ctx)) out.push(mrHtml(ctx));
  if (routines.length) out.push(`<section class="qs-sec"><div class="qs-h"><h3>Hverdagsro</h3><button class="qs-link" data-fab-edit>${esc(ctx.t("Tilpas"))} ›</button></div><div class="qs-rts">${routines.map(routineHtml).join("")}</div></section>`);
  return out.join("");
}

export function qsShell(ctx) {
  const d = new Date();
  const days = ["Søndag", "Mandag", "Tirsdag", "Onsdag", "Torsdag", "Fredag", "Lørdag"];
  const ph = qsMiddagsro(ctx) ? ctx.t("Vare, beløb eller handling …") : ctx.t("Søg en rutine …");
  return `<div class="qs-scrim" data-fab-close></div>
    <section class="qs" role="dialog" aria-modal="true" aria-label="${esc(ctx.t("Hurtigt"))}">
      <div class="qs-top" data-qs-drag><span class="qs-grab" aria-hidden="true"></span>
        <div class="qs-title"><div><small>${esc(ctx.t(days[d.getDay()]).toUpperCase())} · ${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}</small><h2>${esc(ctx.me?.name ? ctx.t("Hurtigt, {name}", { name: ctx.me.name }) : ctx.t("Hurtigt"))}</h2></div>
        <button class="qs-x" data-fab-close aria-label="${esc(ctx.t("Luk"))}">${svg("x")}</button></div></div>
      <div class="qs-body" id="qs-body"></div>
      <form class="qs-bar" id="qs-bar" autocomplete="off"><span class="qs-lead">${svg("bolt")}</span>
        <input id="qs-q" enterkeyhint="go" autocapitalize="off" spellcheck="false" placeholder="${esc(ph)}" aria-label="${esc(ph)}">
        <button type="button" class="qs-clear" data-qs="clear" aria-label="${esc(ctx.t("Ryd"))}" hidden>${svg("x")}</button></form>
    </section>`;
}

export function qsPaint(ctx, el, routines, force = false) {
  const body = el.querySelector("#qs-body");
  if (!body) return;
  const html = qsBody(ctx, routines);
  if (!force && html === S.body && body.dataset.painted) return;
  const fresh = !body.dataset.painted;
  const atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 40;
  S.body = html;
  body.dataset.painted = "1";
  body.innerHTML = html;
  // The sheet starts from the bottom: what is next to the field is in view, the rest is a scroll up.
  if (fresh || atEnd || S.q) body.scrollTop = body.scrollHeight;
  const clear = el.querySelector(".qs-clear");
  if (clear) clear.hidden = !S.q;
  const lead = el.querySelector(".qs-lead");
  if (lead) lead.innerHTML = svg(parse(S.q).kind === "amount" ? "check" : S.q ? "search" : "bolt");
}

export function qsOpened(ctx, el, repaint) {
  S.q = "";
  S.body = "";
  S.added = {};
  mrLoad(ctx, repaint);
  // The keyboard pushes the sheet up (the field stays right above it).
  const vv = window.visualViewport;
  if (vv && !el._qsVV) {
    el._qsVV = () => el.style.setProperty("--kb", `${Math.max(0, innerHeight - vv.height - vv.offsetTop)}px`);
    vv.addEventListener("resize", el._qsVV);
    vv.addEventListener("scroll", el._qsVV);
  }
}
export function qsClosed(el) {
  const vv = window.visualViewport;
  if (vv && el._qsVV) {
    vv.removeEventListener("resize", el._qsVV);
    vv.removeEventListener("scroll", el._qsVV);
    el._qsVV = null;
  }
  el.style.removeProperty("--kb");
  S.q = "";
}

/* ------------------------------------------------------------------ doing */
let searchT = null;
export function qsInput(ctx, el, value, repaint) {
  S.q = value;
  const p = parse(value);
  clearTimeout(searchT);
  if (p.kind === "item" && qsMiddagsro(ctx) && p.name.length >= 2 && S.hitsQ !== p.name) {
    S.searching = true;
    searchT = setTimeout(() => {
      const q = p.name;
      mrWs(ctx, "middagsro/search", { query: q })
        .then((found) => {
          if (parse(S.q).name !== q) return;
          S.hits = Array.isArray(found) ? found : [];
          S.hitsQ = q;
        })
        .catch(() => {
          S.hits = [];
          S.hitsQ = q;
        })
        .finally(() => {
          S.searching = false;
          repaint();
        });
    }, 260);
  } else S.searching = false;
  repaint();
}

function resetField(el, repaint) {
  S.q = "";
  const input = el.querySelector("#qs-q");
  if (input) input.value = "";
  repaint();
}

async function addProduct(ctx, product, qty, label, repaint) {
  S.added[label] = (S.added[label] || 0) + qty;
  repaint();
  try {
    if (!mrRema()) {
      const shop = (ctx.data.settings.todo || []).find((id) => /indk|shop|handle|grocer/i.test(`${id} ${ctx.name(id)}`));
      if (shop) await ctx.call("todo", "add_item", { entity_id: shop, item: qty > 1 ? `${qty}× ${product.name}` : product.name });
    } else await mrWs(ctx, "middagsro/list/add", { product_id: Number(product.id), amount: qty });
    ctx.toast(ctx.t("{name} er sat på {list}", { name: qty > 1 ? `${qty}× ${label}` : label, list: mrListName() }));
  } catch (err) {
    S.added[label] = Math.max(0, (S.added[label] || 0) - qty);
    repaint();
    ctx.toast(String(err?.message || err));
  }
}

async function book(ctx, amount, close) {
  try {
    await mrWs(ctx, "middagsro/purchases/add", { amount, store: mrStore(), date: localToday() });
    close();
    ctx.toast(ctx.t("{kr} er konteret på uge {w}", { kr: krd(ctx, amount, amount % 1 ? 2 : 0), w: S.mr?.budget?.week?.week ?? "" }));
    S.mrAt = 0;
  } catch (err) {
    ctx.toast(String(err?.message || err));
  }
}

/* Enter: the first thing the field found. */
export function qsGo(ctx, el, api) {
  const first = el.querySelector(".qs-row.sel");
  if (first) return qsAct(ctx, first, el, api);
  const p = parse(S.q);
  if (p.kind === "amount" && qsMiddagsro(ctx)) return book(ctx, p.amount, api.close);
}

export async function qsAct(ctx, b, el, api) {
  const { close, repaint, runRoutine } = api;
  const k = b.dataset.qs;
  const car = () => evCars(ctx).find((c) => c.key === b.dataset.id);
  const p = parse(S.q);
  if (k === "clear") {
    resetField(el, repaint);
    return el.querySelector("#qs-q")?.focus();
  }
  if (k === "car" || k === "ready") {
    const c = car();
    close();
    if (c) carSheet(ctx, c.key, k === "ready" ? "ready" : "now");
    return;
  }
  if (k === "charge") {
    const c = car();
    if (!c) return;
    const now = c.settings?.mode === "charge_now";
    b.classList.toggle("on", !now);
    b.classList.add("busy");
    if (await setCar(ctx, c, { mode: now ? "smart" : "charge_now" })) ctx.toast(now ? ctx.t("{name} lader smart igen", { name: c.name }) : ctx.t("{name} lader nu", { name: c.name }));
    b.classList.remove("busy");
    return;
  }
  if (k === "climate") {
    const c = car();
    const cl = c && climateOf(c);
    if (!c || !cl || !c.vehicleId) return;
    b.classList.toggle("on", !cl.on);
    b.classList.add("busy");
    try {
      await ctx.hass.callWS({ type: `${evDomain(ctx)}/vehicle_climate`, vehicle_id: c.vehicleId, on: !cl.on, ...(!cl.on ? { temperature: cl.temp } : {}) });
      ctx.toast(!cl.on ? ctx.t("Klimaet i {name} starter", { name: c.name }) : ctx.t("Klimaet i {name} stopper", { name: c.name }));
    } catch (err) {
      ctx.toast(String(err?.message || err));
    }
    b.classList.remove("busy");
    return;
  }
  if (k === "mr-plan" || k === "mr-list") {
    close();
    return ctx.go(k === "mr-plan" ? "madplan" : "lister");
  }
  if (k === "often") {
    const o = (S.often || [])[Number(b.dataset.i)];
    if (!o) return;
    if (!o.product) {
      const input = el.querySelector("#qs-q");
      input.value = o.label;
      input.focus();
      return qsInput(ctx, el, o.label, repaint);
    }
    return addProduct(ctx, o.product, 1, o.label, repaint);
  }
  if (k === "mr-add") {
    const h = S.hits[Number(b.dataset.i)];
    if (!h) return;
    const label = clean(h.name);
    resetField(el, repaint);
    return addProduct(ctx, h, p.qty || 1, label, repaint);
  }
  if (k === "mr-text") {
    if (p.kind !== "item" || !S.mr?.latest_plan) return;
    const name = p.qty > 1 ? `${p.qty} ${p.name}` : p.name;
    resetField(el, repaint);
    try {
      await mrWs(ctx, "middagsro/plan/add", { plan_id: S.mr.latest_plan.id, name, part: "main" });
      ctx.toast(ctx.t("{name} er sat på madplanens liste", { name }));
    } catch (err) {
      ctx.toast(String(err?.message || err));
    }
    return;
  }
  if (k === "todo-add") {
    const name = p.qty > 1 ? `${p.qty}× ${p.name}` : p.name;
    resetField(el, repaint);
    if (await ctx.call("todo", "add_item", { entity_id: b.dataset.id, item: name })) ctx.toast(ctx.t("{name} er tilføjet", { name }));
    return;
  }
  if (k === "book") return book(ctx, p.amount, close);
  if (k === "run") {
    close();
    return runRoutine(b.dataset.id);
  }
}

/* Pull the top of the sheet down to close it. */
export function qsDrag(el, close) {
  let y0 = null, dy = 0;
  const sheet = () => el.querySelector(".qs");
  el.addEventListener("pointerdown", (e) => {
    if (!e.target.closest("[data-qs-drag]") || e.target.closest("button")) return;
    y0 = e.clientY;
    dy = 0;
    sheet()?.classList.add("dragging");
  });
  el.addEventListener("pointermove", (e) => {
    if (y0 == null) return;
    dy = Math.max(0, e.clientY - y0);
    const s = sheet();
    if (s) s.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (y0 == null) return;
    y0 = null;
    const s = sheet();
    s?.classList.remove("dragging");
    if (s) s.style.transform = "";
    if (dy > 90) close();
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
}

export const qsCss = `
.fab.open .fab-btn { opacity: 0; pointer-events: none; transform: scale(.6); }
.qs-scrim { position: fixed; inset: 0; background: rgba(8,10,26,.5); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); z-index: -1; animation: qsfade .25s ease both; }
.qs { position: fixed; left: 0; right: 0; bottom: var(--kb, 0px); margin: 0 auto; width: min(100%, 520px); max-height: min(92vh, calc(100dvh - var(--kb, 0px) - 12px)); box-sizing: border-box; display: flex; flex-direction: column; color: #fff; background: #13152E; border-radius: 28px 28px 0 0; box-shadow: 0 -24px 70px rgba(0,0,0,.45); padding: 8px 14px calc(12px + env(safe-area-inset-bottom, 0px)); font-family: var(--font, Inter, system-ui, sans-serif); animation: qsup .38s cubic-bezier(.2,.9,.3,1.1) both; pointer-events: auto; text-align: left; }
.qs.dragging { transition: none; }
.qs:not(.dragging) { transition: transform .25s ease; }
@media (min-width: 700px) { .qs { left: auto; right: 20px; bottom: calc(20px + var(--kb, 0px)); width: 440px; border-radius: 28px; } }
@keyframes qsup { from { transform: translateY(40px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes qsfade { from { opacity: 0; } to { opacity: 1; } }
.qs-top { touch-action: none; cursor: grab; }
.qs-grab { display: block; width: 40px; height: 5px; border-radius: 3px; background: rgba(255,255,255,.28); margin: 2px auto 8px; }
.qs-title { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 2px 6px; }
.qs-title small { font-size: 11px; letter-spacing: .12em; font-weight: 800; color: rgba(255,255,255,.62); }
.qs-title h2 { margin: 2px 0 0; font: 900 24px var(--font-display, inherit); color: #fff; }
.qs-x { width: 44px; height: 44px; border-radius: 22px; border: 0; background: rgba(255,255,255,.08); color: #fff; display: grid; place-items: center; cursor: pointer; flex: none; }
.qs-x .ic { width: 18px; height: 18px; }
.qs-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 16px; padding: 4px 2px 12px; scrollbar-width: none; }
.qs-body::-webkit-scrollbar { display: none; }
.qs-body > :first-child { margin-top: auto; }
.qs-sec { display: flex; flex-direction: column; gap: 8px; animation: qsup .4s cubic-bezier(.2,.9,.3,1.1) both; }
.qs-sec:nth-last-child(2) { animation-delay: 40ms; } .qs-sec:nth-last-child(3) { animation-delay: 80ms; }
.qs-sec h3 { margin: 0; font: 800 15px var(--font-display, inherit); color: #fff; }
.qs-h { display: flex; justify-content: space-between; align-items: baseline; }
.qs-link { border: 0; background: none; color: #B9A8FF; font-weight: 700; font-size: 12.5px; cursor: pointer; padding: 6px 0; }
.qs-cars { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
.qs-car { border-radius: 20px; background: rgba(255,255,255,.06); padding: 10px; display: flex; flex-direction: column; gap: 10px; }
.qs-carhead { display: flex; align-items: center; gap: 10px; border: 0; background: none; color: inherit; padding: 0; text-align: left; cursor: pointer; min-width: 0; }
.qs-soc { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; flex: none; }
.qs-soc span { width: 34px; height: 34px; border-radius: 50%; background: #1B1E3D; display: grid; place-items: center; font: 800 12.5px var(--font-display, inherit); }
.qs-ct { display: flex; flex-direction: column; min-width: 0; line-height: 1.2; }
.qs-ct b { font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.qs-ct small { font-size: 11.5px; color: rgba(255,255,255,.72); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.qs-cacts { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 6px; }
.qs-cacts button { height: 46px; border-radius: 14px; border: 0; background: rgba(255,255,255,.08); color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; cursor: pointer; font: 700 10.5px var(--font, inherit); transition: background .2s, color .2s, transform .15s; }
.qs-cacts button .ic { width: 17px; height: 17px; }
.qs-cacts button:active { transform: scale(.94); }
.qs-cacts button.on.chg { background: #4D96FF; color: #0B0D1F; }
.qs-cacts button.on.clim { background: #FFB36B; color: #0B0D1F; }
.qs-cacts button.on.clim .ic { animation: spin 2.4s linear infinite; }
.qs-cacts button.set { color: #D4C9FF; }
.qs-cacts button.busy { opacity: .6; }
.qs-pills { display: flex; gap: 8px; }
.qs-pill { flex: 1 1 0; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 12px; border-radius: 14px; border: 0; color: #fff; font: 700 12.5px var(--font, inherit); background: rgba(255,255,255,.08); cursor: pointer; text-align: left; }
.qs-pill i { width: 10px; height: 10px; border-radius: 50%; background: currentColor; flex: none; }
.qs-pill.bad { background: rgba(255,107,107,.17); } .qs-pill.bad i { background: #FF8A8A; }
.qs-pill.good { background: rgba(91,227,164,.15); } .qs-pill.good i { background: #5BE3A4; }
.qs-pill.list { background: rgba(124,242,200,.13); } .qs-pill.list .ic { width: 16px; height: 16px; color: #7CF2C8; }
.qs-pill.wait { color: rgba(255,255,255,.6); cursor: default; }
.qs-hint { margin: 0; font-size: 11.5px; color: rgba(255,255,255,.7); }
.qs-oftens { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; margin: 0 -14px; padding: 0 14px; scroll-padding: 14px; }
.qs-oftens::-webkit-scrollbar { display: none; }
.qs-often { height: 38px; padding: 0 6px 0 6px; border-radius: 19px; border: 0; background: rgba(255,255,255,.08); color: #fff; display: flex; align-items: center; gap: 6px; font: 700 12.5px var(--font, inherit); cursor: pointer; flex: none; white-space: nowrap; transition: background .2s, color .2s, transform .15s; }
.qs-often img { width: 26px; height: 26px; border-radius: 13px; object-fit: contain; background: #fff; }
.qs-often span { padding-left: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.qs-often em { width: 24px; height: 24px; border-radius: 12px; display: grid; place-items: center; background: rgba(255,255,255,.12); font-style: normal; }
.qs-often em .ic { width: 14px; height: 14px; }
.qs-often.done { background: #7CF2C8; color: #0B0D1F; } .qs-often.done em { background: rgba(11,13,31,.12); }
.qs-often:active { transform: scale(.95); }
.qs-rts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.qs-rt { min-height: 86px; border-radius: 18px; border: 0; background: rgba(255,255,255,.06); color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; padding: 8px 4px; cursor: pointer; transition: transform .15s; }
.qs-rt:active { transform: scale(.95); }
.qs-rt b { font-size: 11.5px; line-height: 1.15; text-align: center; overflow-wrap: anywhere; }
.qs-rt small { font-size: 10.5px; color: rgba(255,255,255,.7); text-align: center; line-height: 1.15; }
.qs-ri { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: var(--qc); color: #fff; position: relative; flex: none; overflow: hidden; }
.qs-ri .ic { width: 19px; height: 19px; }
.qs-ri img { width: 100%; height: 100%; object-fit: contain; background: #fff; }
.qs-rt.armed .qs-ri { animation: glow 1.8s ease-in-out infinite; }
.qs-rows { display: flex; flex-direction: column; border-radius: 20px; background: rgba(255,255,255,.05); overflow: hidden; }
.qs-row { display: flex; align-items: center; gap: 12px; min-height: 60px; padding: 8px 12px; border: 0; border-top: 1px solid rgba(255,255,255,.06); background: transparent; color: #fff; text-align: left; cursor: pointer; }
.qs-row:first-child { border-top: 0; }
.qs-row.sel { background: rgba(124,92,255,.24); }
.qs-row[disabled] { cursor: default; opacity: .7; }
.qs-rt2 { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.qs-rt2 b { font-size: 14px; } .qs-rt2 small { font-size: 12px; color: rgba(255,255,255,.72); }
.qs-row kbd { font: 800 11px var(--font, inherit); background: #7C5CFF; color: #fff; border-radius: 9px; padding: 6px 8px; }
.qs-row .qs-plus { width: 18px; height: 18px; opacity: .7; }
.qs-empty { margin: 0; padding: 18px 4px; text-align: center; color: rgba(255,255,255,.7); font-size: 13px; }
.qs-bar { display: flex; align-items: center; gap: 10px; height: 54px; padding: 0 6px 0 14px; border-radius: 18px; background: rgba(255,255,255,.08); border: 1.5px solid rgba(160,140,255,.5); box-sizing: border-box; flex: none; transition: border-color .2s, background .2s; }
.qs-bar:focus-within { border-color: #A796FF; background: rgba(255,255,255,.11); }
.qs-lead { display: grid; place-items: center; color: #B9A8FF; } .qs-lead .ic { width: 20px; height: 20px; }
.qs-bar input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: #fff; font: 600 16px var(--font, inherit); }
.qs-bar input::placeholder { color: rgba(255,255,255,.55); }
.qs-clear { width: 40px; height: 40px; border-radius: 14px; border: 0; background: rgba(255,255,255,.1); color: #fff; display: grid; place-items: center; cursor: pointer; }
.qs-clear .ic { width: 16px; height: 16px; }
@media (prefers-reduced-motion: reduce) { .qs, .qs-sec, .qs-scrim { animation: none; } }
`;

export const qsEn = {
  Bilerne: "The cars",
  "Lader → {t} %": "Charging → {t} %",
  "Sat til · mål {t} %": "Plugged in · target {t} %",
  Ude: "Away",
  "Ikke sat til": "Not plugged in",
  "Klima {t}° · kører": "Climate {t}° · on",
  Lader: "Charging",
  "Lad nu": "Charge now",
  Ladning: "Charging",
  Klima: "Climate",
  "Klar kl.": "Ready at",
  "Henter …": "Loading …",
  "{kr} over · uge {w}": "{kr} over · week {w}",
  "{kr} tilbage · uge {w}": "{kr} left · week {w}",
  "{n} på {list}": "{n} on {list}",
  "Ofte købt – ét tryk sætter den på listen": "Often bought – one tap puts it on the list",
  "Kontér {kr}": "Book {kr}",
  "på uge {w} · {kr} tilbage bagefter": "on week {w} · {kr} left after",
  "på uge {w} · {kr} over budget bagefter": "on week {w} · {kr} over budget after",
  "Søger …": "Searching …",
  "“{q}” som fri tekst": "“{q}” as free text",
  "på madplanens liste": "on the meal plan's list",
  "Sæt “{q}” på {list}": "Put “{q}” on {list}",
  "Skriv lidt mere …": "Type a little more …",
  "Intet fundet": "Nothing found",
  Tilpas: "Customise",
  "Vare, beløb eller handling …": "Item, amount or action …",
  "Søg en rutine …": "Find a routine …",
  Hurtigt: "Quick",
  "Hurtigt, {name}": "Quick, {name}",
  Ryd: "Clear",
  "{name} er sat på {list}": "{name} is on {list}",
  "{kr} er konteret på uge {w}": "{kr} is booked on week {w}",
  "{name} lader smart igen": "{name} charges smart again",
  "{name} lader nu": "{name} charges now",
  "Klimaet i {name} starter": "The climate in {name} starts",
  "Klimaet i {name} stopper": "The climate in {name} stops",
  "{name} er sat på madplanens liste": "{name} is on the meal plan's list",
  Søndag: "Sunday",
  Mandag: "Monday",
  Tirsdag: "Tuesday",
  Onsdag: "Wednesday",
  Torsdag: "Thursday",
  Fredag: "Friday",
  Lørdag: "Saturday",
};
