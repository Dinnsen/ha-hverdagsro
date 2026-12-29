/* Hverdagsro – Planlæggeren's blocks (0.69.0, design round 13 "Planlæggeren som note").

   Every line is written right where it is (contenteditable): text blocks, list lines, the cells of a table. The note
   (hv-plan-note.js) handles typing, Enter, moving and the live edits; this file draws the blocks:
     t h1 h2 p          Titel, Overskrift, Underoverskrift, Brødtekst
     list bullet num    Tjekliste, Punktliste, Nummereret · counts  Antal (with − / +)
     todo               Opgaver (person and deadline) – also in Opgaver
     shop               Indkøb – real products from the shop while typing, chosen right in the line
     bring time pack    Hvem tager hvad, Tidsplan (the day before/after), Pakkeliste per person
     budget             Budget – name and price, per person, per day or both; with or without a limit
     drive              Kørsel – a real map, the way out and home with charging stops
     table image link   Tabel, Billede (kept privately in Home Assistant), Link (title and site)
   Data attributes the note listens to: data-line (an editable line: its id), data-kind (text, item, btitle, cell,
   cap), data-blk (the block), data-plan. */
import { esc } from "./hv-core.js";
import { partyPlanHtml } from "./hv-party-plan.js";
import { richHtml } from "./hv-plan-rich.js";
import { svg } from "./hv-icons.js";
import { evCars, evDomain } from "./hv-energy.js";
import { priceSlots, priceUnit } from "./hv-cheap.js";
import {
  T,
  BLOCKS,
  TEXTS,
  pad,
  dayOf,
  daysTo,
  kr,
  clean,
  hasMr,
  memberOf,
  myId,
  whoChips,
  unitPrice,
  lineSum,
  UNITS,
  budgetLine,
  budgetSum,
  budgetCount,
  fmtKr,
  cap,
  prodOf,
  fromLine,
  LISTS,
} from "./hv-plan-util.js";

/* ---------------------------------------------------------------- module state (what is open on screen) */
export const UI = {
  open: {}, // block id → the done lines shown
  pack: {}, // pack block id → the chosen list
  exp: null, // the shop line open for choosing a product
  timeEd: null, // the time plan line open for its time
  shift: true, // "Ryk de næste lige så meget"
};

/* ---------------------------------------------------------------- small pieces */
const ed = (ctx, p, edit, attrs, text, ph = "", cls = "", fmt = null) =>
  `<div class="pn-ed ${cls}" ${edit ? 'contenteditable="true"' : ""} spellcheck="true" lang="da" data-plan="${esc(p.id)}" ${attrs}${fmt ? ' data-rich="1"' : ""} data-ph="${esc(ph)}">${fmt ? richHtml(text, fmt) : esc(text || "")}</div>`;
const handle = (ctx, edit) => (edit ? `<span class="pn-dh" aria-hidden="true">${svg("drag")}</span>` : "");
export const checkBtn = (p, i, kind = "") =>
  `<button class="pn-cb${i.done ? " on" : ""}" data-act="pn-check" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" aria-pressed="${!!i.done}" aria-label="${esc(i.text || "")}${kind}">${i.done ? svg("check") : ""}</button>`;
const itemEd = (ctx, p, b, i, edit, ph = "", cls = "") =>
  ed(ctx, p, edit, `data-line="${esc(i.id)}" data-kind="item" data-blk="${esc(b.id)}"`, i.text, ph, cls, RICH_LISTS.includes(b.type) ? i.fmt || [] : null);
/* 0.73.0: the lines that can have fed, kursiv and the others (text and the plain lists) */
export const RICH_LISTS = ["list", "bullet", "num"];
export function dueText(ctx, iso) {
  const n = daysTo(iso);
  if (n === 0) return T(ctx, "i dag");
  if (n === 1) return T(ctx, "i morgen");
  const d = dayOf(iso);
  return `${ctx.fmt.short(d)} ${d.getDate()}/${d.getMonth() + 1}`;
}
/* What a swipe to the right does on a line: tick it (where it can be ticked) or, in Hvem tager hvad, take it. */
function swipeOk(ctx, b, i, inner, edit) {
  if (inner.includes('class="pn-cb')) {
    if (b.type === "budget") return { label: T(ctx, i.done ? "Ikke betalt" : "Betalt"), icon: i.done ? "x" : "check" };
    return { label: T(ctx, i.done ? "Ikke færdig" : "Færdig"), icon: i.done ? "x" : "check" };
  }
  if (b.type === "bring" && edit && myId(ctx)) {
    const mine = (i.who || []).some((w) => memberOf(ctx, w)?.id === myId(ctx));
    return { label: T(ctx, mine ? "Ikke mig" : "Jeg tager den"), icon: mine ? "x" : "user" };
  }
  return null;
}
function row(ctx, p, b, i, inner, { edit, cls = "" } = {}) {
  const ok = swipeOk(ctx, b, i, inner, edit);
  return `<div class="pn-row ${cls}${i.done ? " done" : ""}" data-item="${esc(i.id)}" data-blk="${esc(b.id)}" data-plan="${esc(p.id)}">${ok ? `<button class="pn-swok" tabindex="-1">${svg(ok.icon)}<span>${esc(ok.label)}</span></button>` : ""}${handle(ctx, edit)}${inner}${edit ? `<button class="pn-swdel" data-act="pn-idel" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" data-id="${esc(i.id)}" tabindex="-1">${svg("trash")}<span>${esc(T(ctx, "Slet"))}</span></button>` : ""}</div>`;
}
const newLine = (ctx, p, b, edit, extra = "") =>
  edit ? `<button class="pn-newl" data-act="pn-newline" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" ${extra}><span class="pn-newi">${svg("plus")}</span>${esc(T(ctx, "Ny linje"))}</button>` : "";
export function addField(ctx, p, b, ph, extra = "", icon = "plus") {
  return `<label class="pn-add">${svg(icon)}<input data-pn-add="${esc(b.id)}" data-plan="${esc(p.id)}" ${extra} placeholder="${esc(ph)}" aria-label="${esc(ph)}" enterkeyhint="done" autocomplete="off"></label>`;
}
function doneFold(ctx, b, done, render) {
  if (!done.length) return "";
  const open = UI.open[b.id];
  return `<button class="pn-fold" data-act="pn-fold" data-id="${esc(b.id)}" aria-expanded="${!!open}">${svg("check")}<span>${esc(T(ctx, "{n} klaret", { n: done.length }))}${open ? "" : ` · ${esc(done.slice(0, 3).map((i) => i.text).join(", "))}${done.length > 3 ? " …" : ""}`}</span>${svg(open ? "up" : "down")}</button>${open ? done.map(render).join("") : ""}`;
}
function blockHead(ctx, p, b, edit, right = "", icon = null, ph = "") {
  const name = ph || T(ctx, BLOCKS[b.type]?.[0] || "");
  const ic = icon || BLOCKS[b.type]?.[1];
  const color = BLOCKS[b.type]?.[2] || "var(--violet)";
  const title = edit
    ? ed(ctx, p, edit, `data-line="${esc(b.id)}-t" data-kind="btitle" data-blk="${esc(b.id)}"`, b.title, name, "pn-bt")
    : `<h3 class="pn-bt">${esc(b.title || name)}</h3>`;
  return `<div class="pn-bh">${ic ? `<span class="pn-bic" style="--bc:${color}">${svg(ic)}</span>` : ""}${title}<span class="pn-bhr">${right}${edit ? `<button class="pn-mini" data-act="pn-bmenu" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" aria-label="${esc(T(ctx, "Blokkens menu"))}">${svg("more")}</button>` : ""}</span></div>`;
}
const wrap = (p, b, inner, cls = "") => `<section class="pn-blk pn-b-${b.type} ${cls}" data-block="${esc(b.id)}" data-plan="${esc(p.id)}">${inner}</section>`;

/* ---------------------------------------------------------------- one block */
export function blockHtml(ctx, p, b, edit, day) {
  const k = b.type;
  const items = b.items || [];
  if (TEXTS[k]) {
    if (!edit && !b.text) return "";
    const ph = k === "p" ? T(ctx, "Skriv noget …") : T(ctx, TEXTS[k]);
    return wrap(p, b, ed(ctx, p, edit, `data-line="${esc(b.id)}" data-kind="text" data-blk="${esc(b.id)}" role="${k === "p" ? "paragraph" : "heading"}"`, b.text, ph, `pn-tx-${k}`, b.fmt || []), `pn-txt${b.lv ? ` pn-lv${b.lv}` : ""}`);
  }
  if (k === "list" || k === "bullet" || k === "num") {
    // 0.73.0: a line can be stepped in (lv 1–3); a numbered list counts each step for itself
    const nums = [];
    const r = (i) => {
      const lv = Math.max(0, Math.min(3, i.lv || 0));
      nums.length = lv + 1;
      nums[lv] = (nums[lv] || 0) + 1;
      const mark = k === "list" ? checkBtn(p, i) : k === "num" ? `<b class="pn-n">${nums[lv]}.</b>` : `<span class="pn-bul">${["•", "◦", "▪", "•"][lv]}</span>`;
      return row(ctx, p, b, i, `${mark}${itemEd(ctx, p, b, i, edit, T(ctx, "Skriv …"))}`, { edit, cls: lv ? `pn-lv${lv}` : "" });
    };
    // the heading is the list's name (the list type's name until it has one); it carries the ⋯ menu
    // 0.73.1: a list in a note needs no heading (as in Noter); one it was given before stays
    const head = !b.title ? "" : edit ? blockHead(ctx, p, b, edit, "", null, T(ctx, LISTS[k])) : `<h3 class="pn-lt">${esc(b.title)}</h3>`;
    return wrap(p, b, `${head}${items.map(r).join("")}${newLine(ctx, p, b, edit)}`, "pn-lst");
  }
  if (k === "counts") {
    const r = (i) =>
      row(ctx, p, b, i, `${itemEd(ctx, p, b, i, edit)}<span class="pn-step">${edit ? `<button data-act="pn-val" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" data-id="${esc(i.id)}" data-d="-1" aria-label="${esc(T(ctx, "Færre"))}">${svg("minus")}</button>` : ""}<input data-pn-val="${esc(i.id)}" data-blk="${esc(b.id)}" data-plan="${esc(p.id)}" value="${esc(i.value || "")}" inputmode="numeric" aria-label="${esc(T(ctx, "Antal"))}" placeholder="–"${edit ? "" : " readonly"}>${edit ? `<button data-act="pn-val" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" data-id="${esc(i.id)}" data-d="1" aria-label="${esc(T(ctx, "Flere"))}">${svg("plus")}</button>` : ""}</span>`, { edit, cls: "pn-crow" });
    // Antal always has its heading (design round 13), the block's own name when it has one
    return wrap(p, b, `${blockHead(ctx, p, b, edit)}${items.map(r).join("")}${newLine(ctx, p, b, edit)}`, "pn-lst");
  }
  if (k === "todo") return wrap(p, b, todoHtml(ctx, p, b, edit));
  if (k === "shop") return wrap(p, b, shopHtml(ctx, p, b, edit));
  if (k === "bring") {
    const miss = items.filter((i) => !i.who?.length).length;
    const r = (i) => row(ctx, p, b, i, `${itemEd(ctx, p, b, i, edit)}<button class="pn-whos" data-act="pn-who" data-plan="${esc(p.id)}" data-id="${esc(i.id)}"${edit ? "" : " disabled"}>${whoChips(ctx, i.who)}</button>`, { edit, cls: "pn-brow" });
    return wrap(p, b, `${blockHead(ctx, p, b, edit, `<span class="pn-hint">${esc(miss ? T(ctx, "{n} af {m} mangler en", { n: miss, m: items.length }) : T(ctx, "{n} i alt", { n: items.length }))}</span>`)}${items.map(r).join("")}${edit ? addField(ctx, p, b, T(ctx, "Fx »Rejer: Mormor« eller »Mormor tager rejer«")) : ""}`);
  }
  if (k === "time") return wrap(p, b, timeHtml(ctx, p, b, edit, day));
  if (k === "pack") return wrap(p, b, packHtml(ctx, p, b, edit));
  if (k === "budget") return wrap(p, b, budgetHtml(ctx, p, b, edit));
  if (k === "drive") return wrap(p, b, driveHtml(ctx, p, b, edit, day), "pn-drive");
  if (k === "table") return wrap(p, b, tableHtml(ctx, p, b, edit));
  if (k === "image") return wrap(p, b, imageHtml(ctx, p, b, edit), "pn-img");
  if (k === "link") return wrap(p, b, linkHtml(ctx, p, b, edit));
  if (k === "party") return wrap(p, b, partyPlanHtml(ctx, p, b, edit), "pn-party");
  return "";
}

/* ---------------------------------------------------------------- Opgaver */
function todoHtml(ctx, p, b, edit) {
  const items = b.items || [];
  const r = (i) =>
    row(ctx, p, b, i, `${checkBtn(p, i)}${itemEd(ctx, p, b, i, edit)}${i.due ? `<span class="pn-due${daysTo(i.due) <= 0 && !i.done ? " late" : ""}">${esc(dueText(ctx, i.due))}</span>` : ""}<button class="pn-whos av" data-act="pn-who" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" aria-label="${esc(T(ctx, "Hvem og hvornår"))}"${edit ? "" : " disabled"}>${i.who?.length ? whoChips(ctx, i.who, false) : edit ? `<span class="pn-noone">${svg("plus")}</span>` : ""}</button>`, { edit });
  const right = items.length ? `<span class="pn-hint">${svg("tasks")}${esc(T(ctx, "også i Opgaver"))}</span>` : "";
  return `${blockHead(ctx, p, b, edit, right)}${items.filter((i) => !i.done).map(r).join("")}${doneFold(ctx, b, items.filter((i) => i.done), r)}${newLine(ctx, p, b, edit)}`;
}
export function todoRowsOnly(ctx, p, b, edit) {
  const items = b.items || [];
  const r = (i) =>
    row(ctx, p, b, i, `${checkBtn(p, i)}${itemEd(ctx, p, b, i, edit)}${i.due ? `<span class="pn-due${daysTo(i.due) <= 0 && !i.done ? " late" : ""}">${esc(dueText(ctx, i.due))}</span>` : ""}<button class="pn-whos av" data-act="pn-who" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" aria-label="${esc(T(ctx, "Hvem og hvornår"))}"${edit ? "" : " disabled"}>${i.who?.length ? whoChips(ctx, i.who, false) : edit ? `<span class="pn-noone">${svg("plus")}</span>` : ""}</button>`, { edit });
  return items.map(r).join("");
}

/* ---------------------------------------------------------------- Indkøb */
export const PRODUCTS = { q: {}, seq: 0 }; // query → hits (cache)
const pic = (h, fallback) => (h?.image ? `<img src="${esc(h.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<b>${esc(String(fallback || "").slice(0, 2).toUpperCase())}</b>`);
export function productCards(ctx, hits, chosen) {
  if (!hits) return `<div class="pn-pskel"><i></i><i></i><i></i></div>`;
  if (!hits.length) return `<p class="t-sub">${esc(T(ctx, "Ingen varer fundet"))}</p>`;
  return hits
    .slice(0, 10)
    .map((h, n) => {
      const sel = chosen && String(chosen.id) === String(h.id);
      const before = h.normal_price && h.price && h.normal_price > h.price ? `<s>${esc(kr(h.normal_price))}</s>` : "";
      return `<button class="pn-pc${sel ? " on" : ""}" data-pick="${n}" aria-pressed="${sel}"><span class="pn-pic">${pic(h, h.name)}</span><b>${esc(h.name)}</b><small>${esc(h.underline || "")}</small><span class="pn-pp"><b>${h.price != null ? esc(kr(h.price)) : ""}</b>${before}</span>${h.is_advertised || h.offer ? `<span class="pn-offer">${esc(T(ctx, "Tilbud"))}</span>` : ""}</button>`;
    })
    .join("");
}
function shopHtml(ctx, p, b, edit) {
  const items = b.items || [];
  const open = items.filter((i) => !i.done), done = items.filter((i) => i.done);
  const sum = open.reduce((s, i) => s + (lineSum(i) || 0), 0);
  const linked = open.filter((i) => i.product).length;
  const mr = hasMr(ctx);
  const shop = open.find((i) => i.product?.store)?.product.store || "";
  const r = (i) => {
    const pr = i.product;
    const pick = edit && mr && !i.done;
    // 0.72.0: the product is chosen from the picture to the left (one clear place); the line under the name is only text
    const sub = pr
      ? `<span class="pn-prod">${esc(pr.name)}${pr.price != null ? ` · ${esc(kr(pr.price))}` : ""}${pr.store ? ` · ${esc(pr.store)}` : ""}</span>`
      : i.price != null
      ? `<small>${esc(kr(i.price))} kr</small>`
      : "";
    const ls = lineSum(i);
    const isExp = UI.exp === i.id && edit;
    const n = String(i.qty || 1).replace(".", ",");
    // 0.72.0: "2 stk" is a button that opens a big stepper, which stays until you tap somewhere else
    const qty = edit && !i.done
      ? UI.qty === i.id || isExp
        ? `<span class="pn-step pn-qs"><button data-act="pn-qty" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" data-d="-1" aria-label="${esc(T(ctx, "Færre"))}"${(i.qty || 1) <= 1 ? " disabled" : ""}>${svg("minus")}</button><i aria-live="polite">${esc(n)}</i><button data-act="pn-qty" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" data-d="1" aria-label="${esc(T(ctx, "Flere"))}">${svg("plus")}</button></span>`
        : `<button class="pn-qbtn" data-act="pn-qopen" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" aria-label="${esc(T(ctx, "Antal: {n}. Tryk for at ændre", { n }))}">${esc(T(ctx, "{n} stk", { n }))}</button>`
      : `<small>${esc(T(ctx, "{n} stk", { n }))}</small>`;
    const tile = pick
      ? `<button class="pn-pic sm${pr ? "" : " pick"}" data-act="pn-pexp" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" aria-label="${esc(pr ? T(ctx, "Skift vare") : T(ctx, "Vælg vare"))}" aria-expanded="${isExp}">${pr ? pic(pr, i.text) : svg("search")}</button>`
      : `<span class="pn-pic sm">${pic(pr, i.text)}</span>`;
    const line = row(ctx, p, b, i, `${checkBtn(p, i)}${tile}<span class="pn-col">${itemEd(ctx, p, b, i, edit)}${sub}</span><span class="pn-qp"><b>${ls != null ? esc(kr(ls)) : ""}</b>${qty}</span>`, { edit, cls: `pn-srow${isExp ? " exp" : ""}${UI.qty === i.id ? " qo" : ""}` });
    if (!isExp) return line;
    const q = clean(i.text).toLowerCase();
    const head = `<div class="pn-pchh"><b>${esc(T(ctx, "Vælg vare til »{w}«", { w: i.text }))}</b>${pr ? `<button class="pn-pchx" data-act="pn-punset" data-plan="${esc(p.id)}" data-id="${esc(i.id)}">${esc(T(ctx, "Fjern vare"))}</button>` : ""}<button class="pn-pchx close" data-act="pn-pexp" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" aria-label="${esc(T(ctx, "Luk"))}">${svg("x")}<span>${esc(T(ctx, "Luk"))}</span></button></div>`;
    return `${line}<div class="pn-pch" data-pch="${esc(i.id)}" data-plan="${esc(p.id)}" data-q="${esc(q)}">${head}${fromLine(ctx, PRODUCTS.q[q])}<div class="pn-pcs">${productCards(ctx, PRODUCTS.q[q], pr)}</div><label class="pn-sw sm"><input type="checkbox" data-pn-remember checked><span>${esc(T(ctx, "Brug denne næste gang der står »{w}«", { w: q }))}</span></label></div>`;
  };
  const right = `<span class="pn-sum"><b>${sum ? `ca. ${esc(fmtKr(Math.round(sum)))} kr` : ""}</b></span>`;
  const free = open.length - linked;
  const send = edit && open.length
    ? `<button class="pn-send" data-act="pn-send" data-plan="${esc(p.id)}" data-id="${esc(b.id)}">${svg("send")}<span>${esc(mr ? (shop ? T(ctx, "Til {s} · {n} varer", { s: shop, n: open.length }) : T(ctx, "Til butikkens liste · {n} varer", { n: open.length })) : T(ctx, "Til indkøbslisten · {n} varer", { n: open.length }))}</span>${mr && free ? `<small>${esc(free === 1 ? T(ctx, "1 uden vare kommer på som tekst") : T(ctx, "{n} uden vare kommer på som tekst", { n: free }))}</small>` : ""}</button>`
    : "";
  return `${blockHead(ctx, p, b, edit, right)}${open.map(r).join("")}${doneFold(ctx, b, done, r)}${edit ? `${addField(ctx, p, b, mr ? T(ctx, "Søg en vare, fx »kartofler«") : T(ctx, "Tilføj vare, fx »fløde 2«"), 'data-shop="1"', mr ? "search" : "plus")}<div class="pn-sug" data-sug="${esc(b.id)}" hidden></div>` : ""}${send}`;
}

/* ---------------------------------------------------------------- Tidsplan: grouped by the day before, the day, after */
export const hmToMin = (t) => (t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null);
export const minToHm = (x) => {
  const m = ((Math.round(x) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};
const OFFNAME = { "-2": "To dage før", "-1": "Dagen før", 0: "", 1: "Dagen efter", 2: "To dage efter" };
function timeHtml(ctx, p, b, edit, day) {
  const items = b.items || [];
  const groups = [...new Set(items.map((i) => i.offset || 0))].sort((a, c) => a - c);
  const isToday = day?.date && daysTo(day.date) === 0;
  const nowHM = `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
  const sorted = (off) => items.filter((i) => (i.offset || 0) === off).sort((a, c) => (a.time || "99").localeCompare(c.time || "99"));
  const nextT = isToday ? sorted(0).find((i) => (i.time || "") >= nowHM) : null;
  const dateOf = (off) => {
    if (!day?.date) return "";
    const d = dayOf(day.date);
    d.setDate(d.getDate() + off);
    return `${ctx.fmt.short(d)} ${d.getDate()}. ${ctx.fmt.date(d, { month: "short" })}`;
  };
  const r = (i) => {
    const open = UI.timeEd === i.id && edit;
    const line = row(ctx, p, b, i, `<button class="pn-tchip${open ? " on" : ""}${nextT === i ? " now" : ""}" data-act="pn-time" data-plan="${esc(p.id)}" data-id="${esc(i.id)}"${edit ? "" : " disabled"}>${esc((i.time || "–").replace(":", "."))}</button>${itemEd(ctx, p, b, i, edit)}${i.who?.length ? `<span class="pn-whos">${whoChips(ctx, i.who, false)}</span>` : ""}`, { edit, cls: "pn-tirow" });
    if (!open) return line;
    const off = i.offset || 0;
    return `${line}<div class="pn-ted" data-ted="${esc(i.id)}">
      <div class="pn-tedr"><button data-act="pn-tstep" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" data-d="-15">−15</button><input type="time" data-pn-time="${esc(i.id)}" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" value="${esc(i.time || "")}" aria-label="${esc(T(ctx, "Tid"))}"><button data-act="pn-tstep" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" data-d="15">+15</button></div>
      <div class="pn-seg">${[-1, 0, 1].map((o) => `<button data-act="pn-toff" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" data-o="${o}" aria-pressed="${off === o}">${esc(T(ctx, o === -1 ? "Dagen før" : o === 1 ? "Dagen efter" : "Samme dag"))}</button>`).join("")}</div>
      <label class="pn-sw sm"><input type="checkbox" data-pn-shift${UI.shift ? " checked" : ""}><span>${esc(T(ctx, "Ryk de næste lige så meget"))}</span></label></div>`;
  };
  const body = groups
    .map((off) => {
      const name = OFFNAME[off] ?? (off < 0 ? T(ctx, "{n} dage før", { n: -off }) : T(ctx, "{n} dage efter", { n: off }));
      const label = off === 0 ? day?.name || "" : T(ctx, name);
      const head = groups.length > 1 || off !== 0 ? `<div class="pn-tg"><span class="pn-k">${esc(label)}</span>${day?.date ? `<small>${esc(dateOf(off))}</small>` : ""}</div>` : "";
      return `${head}${sorted(off).map(r).join("")}`;
    })
    .join("");
  return `${blockHead(ctx, p, b, edit, edit ? `<span class="pn-hint">${esc(T(ctx, "Tryk på en tid"))}</span>` : "")}${body}${edit ? addField(ctx, p, b, T(ctx, "Fx »dagen før kl 12 lav and«")) : ""}`;
}

/* ---------------------------------------------------------------- Pakkeliste: a ring per person */
function packHtml(ctx, p, b, edit) {
  const lists = b.lists || [];
  const sel = lists.find((l) => l.id === UI.pack[b.id]) || lists[0];
  const ring = (l) => {
    const its = (b.items || []).filter((i) => i.list === l.id), d = its.filter((i) => i.done).length, f = its.length ? d / its.length : 0;
    const C = 2 * Math.PI * 20, col = l.member ? ctx.color(l.member) : "#C3B4FF";
    return `<button class="pn-pt" data-act="pn-plist" data-id="${esc(b.id)}" data-list="${esc(l.id)}" aria-pressed="${sel?.id === l.id}" style="--lc:${esc(col)}"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" class="bg"/><circle cx="24" cy="24" r="20" class="fg" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 24 24)"/><text x="24" y="28.5">${esc((l.name || "?").charAt(0).toUpperCase())}</text></svg><b>${esc(l.name)}</b><small>${d}/${its.length}</small></button>`;
  };
  const mine = sel ? (b.items || []).filter((i) => i.list === sel.id) : [];
  const r = (i) => row(ctx, p, b, i, `${checkBtn(p, i)}${itemEd(ctx, p, b, i, edit)}`, { edit });
  const all = (b.items || []).length, packed = (b.items || []).filter((i) => i.done).length;
  return `${blockHead(ctx, p, b, edit, `<span class="pn-hint">${esc(T(ctx, "{a} af {b} pakket", { a: packed, b: all }))}</span>`)}
    <div class="pn-pts">${lists.map(ring).join("")}${edit ? `<button class="pn-pt add" data-act="pn-plistnew" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" aria-label="${esc(T(ctx, "Ny liste i pakkelisten"))}">${svg("plus")}<b>${esc(T(ctx, "Person"))}</b></button>` : ""}</div>
    ${sel ? `<div class="pn-plh"><h4>${esc(sel.name)}</h4><small>${esc(T(ctx, "{n} mangler", { n: mine.filter((i) => !i.done).length }))}</small></div>${mine.filter((i) => !i.done).map(r).join("")}${doneFold(ctx, { id: `${b.id}-${sel.id}` }, mine.filter((i) => i.done), r)}${newLine(ctx, p, b, edit, `data-list="${esc(sel.id)}"`)}` : `<p class="t-sub">${esc(T(ctx, "Tilføj en person eller en fælles liste."))}</p>`}`;
}

/* ---------------------------------------------------------------- Budget */
export function kwhPrice(ctx) {
  try {
    const slots = priceSlots(ctx) || [];
    if (!slots.length) return null;
    const avg = slots.reduce((s, x) => s + x.p, 0) / slots.length;
    return /øre/i.test(priceUnit(ctx) || "") ? avg / 100 : avg;
  } catch (err) {
    return null;
  }
}
/* The plan's own drive as a budget line: the power for the way out and home (an estimate). */
export function driveCost(ctx, p) {
  const d = (p.blocks || []).find((b) => b.type === "drive" && b.drive?.route);
  if (!d) return null;
  const r = d.drive.route, km = r.km + (d.drive.round === false ? 0 : (r.back?.km ?? r.km));
  const kwh = Math.round((km * USE()) / 100);
  const price = kwhPrice(ctx);
  return { kwh, kr: price != null ? Math.round(kwh * price) : null };
}
function budgetHtml(ctx, p, b, edit) {
  const items = b.items || [];
  const cnt = budgetCount(p, b);
  const drive = driveCost(ctx, p);
  const sum = budgetSum(p, b, drive?.kr != null ? [drive.kr] : []);
  const limit = b.budget?.limit ?? null;
  const chip = (field, label, value) =>
    edit
      ? `<label class="pn-bchip">${label}<input data-pn-budget="${field}" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" inputmode="numeric" value="${esc(value ?? "")}" placeholder="–" aria-label="${esc(field)}"></label>`
      : value != null && value !== ""
      ? `<span class="pn-bchip">${label}<b>${esc(value)}</b></span>`
      : "";
  const bar = limit
    ? `<div class="pn-bbar"><i style="width:${Math.min(100, (sum.paid / limit) * 100).toFixed(1)}%"></i><i class="lt" style="width:${Math.max(0, Math.min(100, ((sum.total - sum.paid) / limit) * 100)).toFixed(1)}%"></i></div>`
    : "";
  const left = limit != null ? limit - sum.total : null;
  const r = (i) => {
    const l = budgetLine(p, b, i);
    const meta = [
      edit ? `<button class="pn-uchip" data-act="pn-unit" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" data-id="${esc(i.id)}">${esc(T(ctx, i.opt ? "valgfri" : UNITS[i.unit || "total"]))}</button>` : `<span class="pn-uchip">${esc(T(ctx, i.opt ? "valgfri" : UNITS[i.unit || "total"]))}</span>`,
      l.calc ? `<small>${esc(l.calc)}</small>` : "",
      i.link ? `<a class="pn-lchip" href="${esc(i.link)}" target="_blank" rel="noopener">${svg("link")}${esc(hostOf(i.link))}</a>` : "",
      i.alt ? `<span class="pn-ab"><button data-act="pn-pick" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" data-id="${esc(i.id)}" data-v="a" aria-pressed="${i.pick !== "b"}">A</button><button data-act="pn-pick" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" data-id="${esc(i.id)}" data-v="b" aria-pressed="${i.pick === "b"}">B${i.alt.price != null ? ` · ${esc(fmtKr(i.alt.price))}` : ""}</button></span>` : "",
    ].join("");
    const price = edit
      ? `<input class="pn-bprice" data-pn-price="${esc(i.id)}" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" inputmode="decimal" value="${esc(i.price != null ? fmtKr(i.price) : "")}" placeholder="${esc(T(ctx, "Pris"))}" aria-label="${esc(T(ctx, "Pris"))}">`
      : "";
    return row(ctx, p, b, i, `${checkBtn(p, i, ` · ${T(ctx, "betalt")}`)}<span class="pn-col">${itemEd(ctx, p, b, i, edit)}<span class="pn-bmeta">${meta}</span></span><span class="pn-bsum">${price}<b>${l.total != null ? `${i.opt ? "+ " : ""}${esc(fmtKr(l.total))}` : ""}</b></span>`, { edit, cls: `pn-budrow${i.opt ? " opt" : ""}` });
  };
  const auto = drive
    ? `<div class="pn-row pn-budrow auto"><span class="pn-cb ghost"></span><span class="pn-col"><span class="pn-ed ro">${esc(T(ctx, "Strøm til bilen"))}</span><span class="pn-bmeta"><span class="pn-achip">${svg("route")}${esc(T(ctx, "fra Kørsel"))}</span><small>${esc(T(ctx, "ca. {k} kWh ud og hjem", { k: drive.kwh }))}</small></span></span><span class="pn-bsum"><b>${drive.kr != null ? esc(fmtKr(drive.kr)) : "–"}</b></span></div>`
    : "";
  return `${blockHead(ctx, p, b, edit)}
    <div class="pn-bchips">${chip("people", `${svg("people")}`, b.budget?.people ?? (edit ? "" : null))}${edit || b.budget?.people ? `<small class="pn-bu">${esc(T(ctx, "personer"))}</small>` : ""}${chip("days", `${svg("cal")}`, b.budget?.days ?? (edit ? (p.days || []).length || "" : null))}${edit || b.budget?.days ? `<small class="pn-bu">${esc(T(ctx, "dage"))}</small>` : ""}${chip("limit", `${esc(T(ctx, "Ramme"))}`, b.budget?.limit != null ? fmtKr(b.budget.limit) : edit ? "" : null)}</div>
    <div class="pn-btot"><b>${esc(fmtKr(Math.round(sum.total)))} kr</b>${left != null ? `<span class="${left < 0 ? "over" : "ok"}">${esc(left < 0 ? T(ctx, "{n} kr over", { n: fmtKr(Math.round(-left)) }) : T(ctx, "{n} kr tilbage", { n: fmtKr(Math.round(left)) }))}</span>` : ""}</div>
    ${bar}
    ${sum.paid ? `<div class="pn-blegend"><span><i></i>${esc(T(ctx, "Betalt {n}", { n: fmtKr(Math.round(sum.paid)) }))}</span><span><i class="lt"></i>${esc(T(ctx, "Mangler {n}", { n: fmtKr(Math.round(sum.total - sum.paid)) }))}</span></div>` : ""}
    ${cnt.peopleSet || cnt.daysSet ? `<div class="pn-bstats">${cnt.peopleSet ? `<div><b>${esc(fmtKr(Math.round(sum.total / cnt.people)))} kr</b><small>${esc(T(ctx, "pr. person"))}</small></div>` : ""}${cnt.daysSet ? `<div><b>${esc(fmtKr(Math.round(sum.total / cnt.days)))} kr</b><small>${esc(T(ctx, "pr. dag"))}</small></div>` : ""}</div>` : ""}
    ${items.map(r).join("")}${auto}
    ${edit ? `${addField(ctx, p, b, T(ctx, "Fx »Badeland 150 pp« eller »Mad 400 pr dag«"), 'data-budget="1"')}<div class="pn-bprev" data-bprev="${esc(b.id)}"></div>` : ""}`;
}
const hostOf = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch (err) {
    return "link";
  }
};

/* ---------------------------------------------------------------- Tabel */
function tableHtml(ctx, p, b, edit) {
  const rows = b.table?.rows?.length ? b.table.rows : [["", ""], ["", ""]];
  const cols = Math.max(...rows.map((r) => r.length), 1);
  const cell = (v, r, c) => `<div class="pn-td${r === 0 ? " th" : ""}">${ed(ctx, p, edit, `data-line="${esc(b.id)}-${r}-${c}" data-kind="cell" data-blk="${esc(b.id)}" data-r="${r}" data-c="${c}"`, v, r === 0 ? T(ctx, "Overskrift") : "")}</div>`;
  return `${b.title || edit ? blockHead(ctx, p, b, edit, "", "table") : ""}<div class="pn-tbl" style="--cols:${cols}">${rows.map((r, ri) => Array.from({ length: cols }, (_, ci) => cell(r[ci] || "", ri, ci)).join("")).join("")}</div>${edit ? `<div class="pn-tbtn"><button class="chip" data-act="pn-trow" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" data-d="1">${svg("plus")}${esc(T(ctx, "Række"))}</button><button class="chip" data-act="pn-tcol" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" data-d="1">${svg("plus")}${esc(T(ctx, "Kolonne"))}</button>${rows.length > 1 ? `<button class="chip" data-act="pn-trow" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" data-d="-1">${svg("minus")}${esc(T(ctx, "Række"))}</button>` : ""}${cols > 1 ? `<button class="chip" data-act="pn-tcol" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" data-d="-1">${svg("minus")}${esc(T(ctx, "Kolonne"))}</button>` : ""}</div>` : ""}`;
}

/* ---------------------------------------------------------------- Billede and Link */
export const IMAGES = {}; // image id → blob url (fetched with the user's sign-in)
export async function loadImage(ctx, id) {
  if (IMAGES[id]) return IMAGES[id];
  IMAGES[id] = "loading";
  try {
    const res = await ctx.hass.fetchWithAuth(`/api/hverdagsro/planner/image/${id}`);
    if (!res.ok) throw new Error(String(res.status));
    IMAGES[id] = URL.createObjectURL(await res.blob());
  } catch (err) {
    IMAGES[id] = "error";
  }
  return IMAGES[id];
}
function imageHtml(ctx, p, b, edit) {
  const im = b.image || {};
  const url = IMAGES[im.id];
  const ratio = im.ratio || 4 / 3;
  const inner = url && url !== "loading" && url !== "error" ? `<img src="${esc(url)}" alt="${esc(im.caption || "")}">` : url === "error" ? `<span class="pn-imgx">${svg("image")}${esc(T(ctx, "Billedet kunne ikke hentes"))}</span>` : `<span class="pn-imgx">${svg("image")}</span>`;
  return `<figure class="pn-fig"><div class="pn-ph" data-img="${esc(im.id || "")}" style="aspect-ratio:${ratio}">${inner}</div>${edit || im.caption ? `<figcaption>${ed(ctx, p, edit, `data-line="${esc(b.id)}-c" data-kind="cap" data-blk="${esc(b.id)}"`, im.caption, T(ctx, "Billedtekst"))}</figcaption>` : ""}</figure>`;
}
function linkHtml(ctx, p, b, edit) {
  const l = b.link || {};
  if (!l.url) return "";
  return `<a class="pn-link" href="${esc(l.url)}" target="_blank" rel="noopener"><span class="pn-licon">${svg("link")}</span><span class="pn-col"><b>${esc(l.title || hostOf(l.url))}</b><small>${esc(l.site || hostOf(l.url))}</small></span>${svg("chev", "ic")}</a>`;
}

/* ---------------------------------------------------------------- Kørsel: route, car and charging stops */
export const USE = () => {
  const m = new Date().getMonth();
  return m >= 10 || m <= 2 ? 20 : m === 3 || m === 9 ? 17 : 16; // kWh per 100 km, a cold winter uses more
};
const RESERVE = 12, CHARGE_TO = 80;
/* The same rules as trips.py plan_stops: the fastest charger in the last 60 km before the car must stop, to at most
   80 %, so it gets there with the reserve left. */
export function planStops(kmTotal, found, capacity, soc, use, carKw = 150) {
  capacity = Math.max(10, +capacity || 60);
  use = Math.max(5, +use || 18);
  const per = use / capacity;
  let pos = 0, level = +soc, ok = true;
  const stops = [];
  let left = [...(found || [])].filter((c) => c.km > 0 && c.km < kmTotal).sort((a, b) => a.km - b.km);
  for (let n = 0; n < 8; n++) {
    if (level - (kmTotal - pos) * per >= RESERVE) break;
    const reach = pos + Math.max(0, level - RESERVE) / per;
    const inReach = left.filter((c) => c.km > pos && c.km <= reach);
    if (!inReach.length) {
      ok = false;
      break;
    }
    const late = inReach.filter((c) => c.km >= reach - 60);
    const pool = late.length ? late : inReach;
    const pick = pool.reduce((a, c) => (Math.min(c.kw, carKw) > Math.min(a.kw, carKw) || (Math.min(c.kw, carKw) === Math.min(a.kw, carKw) && c.km > a.km) ? c : a));
    const arrive = level - (pick.km - pos) * per;
    const rest = (kmTotal - pick.km) * per;
    const to = Math.min(CHARGE_TO, Math.max(arrive + 10, RESERVE + rest + 3));
    const power = Math.max(20, Math.min(pick.kw, carKw)) * 0.8;
    stops.push({ ...pick, arrive: Math.round(arrive), to: Math.round(to), minutes: Math.max(5, Math.ceil(((((to - arrive) / 100) * capacity) / power) * 60)) });
    pos = pick.km;
    level = to;
    left = left.filter((c) => c.km > pick.km);
  }
  const arriveEnd = level - (kmTotal - pos) * per;
  return { stops, arrive: Math.round(arriveEnd), ok: ok && arriveEnd >= RESERVE - 0.5 };
}
const durTxt = (ctx, min) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? T(ctx, "{h} t {m} min", { h, m: pad(m) }) : T(ctx, "{m} min", { m });
};
export function carsFor(ctx) {
  try {
    return evCars(ctx).filter((c) => c.soc != null);
  } catch (err) {
    return [];
  }
}
export function driveCalc(ctx, dr, car, startSoc) {
  const r = dr.route;
  const cap = car?.capacity || 60;
  const out = planStops(r.km, r.chargers || [], cap, startSoc, USE());
  const stopMin = out.stops.reduce((s, x) => s + x.minutes + 5, 0);
  const total = r.minutes + stopMin;
  const backStart = dr.charge ? Math.max(out.arrive, CHARGE_TO) : out.arrive;
  // the way back: found on its own when there are stops on the way out, else the same way back
  const rb = r.back || { km: r.km, minutes: r.minutes, chargers: (r.chargers || []).map((c) => ({ ...c, km: r.km - c.km })) };
  const back = planStops(rb.km, rb.chargers || [], cap, backStart, USE());
  const backTotal = rb.minutes + back.stops.reduce((s, x) => s + x.minutes + 5, 0);
  return { out, back, total, backTotal, backStart, rb };
}

/* A real map under the route: OpenStreetMap's tiles at the zoom that fits the route, fetched through Home Assistant
   (maptiles.py, 0.72.0) so the phone never asks a map service itself and no key is needed. Each tile is fetched once
   and kept as a blob url. */
export const TILES = {}; // "z/x/y" → blob url | "loading" | "error"
const tileSrc = (k) => (TILES[k] && TILES[k] !== "loading" && TILES[k] !== "error" ? ` src="${esc(TILES[k])}"` : "");
async function loadTile(ctx, k) {
  TILES[k] = "loading";
  try {
    const res = await ctx.hass.fetchWithAuth(`/api/hverdagsro/planner/tile/${k}`);
    if (!res.ok) throw new Error(String(res.status));
    TILES[k] = URL.createObjectURL(await res.blob());
  } catch (err) {
    TILES[k] = "error";
  }
  return TILES[k];
}
/* After a draw: the map's tiles that are not fetched yet are fetched and put in place (no new draw needed). */
export function fillTiles(ctx, root) {
  const put = (k, u) => {
    if (u && u !== "loading" && u !== "error") for (const x of root.querySelectorAll(`img[data-tile="${k}"]`)) x.src = u;
  };
  for (const img of root?.querySelectorAll?.("img[data-tile]:not([src])") || []) {
    const k = img.dataset.tile;
    if (TILES[k] === "error") continue;
    if (TILES[k] === "loading") setTimeout(() => put(k, TILES[k]), 800);
    else if (TILES[k]) put(k, TILES[k]);
    else loadTile(ctx, k).then((u) => put(k, u));
  }
}
const TILE = 256;
const lon2x = (lon, z) => ((lon + 180) / 360) * TILE * 2 ** z;
const lat2y = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * TILE * 2 ** z;
};
export function mapHtml(ctx, r, stops, label, via = []) {
  const pts = r.line || [];
  if (pts.length < 2) return "";
  const W = 360, H = 300, padd = 34;
  let z = 13;
  for (; z > 3; z--) {
    const xs = pts.map((q) => lon2x(q[0], z)), ys = pts.map((q) => lat2y(q[1], z));
    if (Math.max(...xs) - Math.min(...xs) <= W - 2 * padd && Math.max(...ys) - Math.min(...ys) <= H - 2 * padd) break;
  }
  const xs = pts.map((q) => lon2x(q[0], z)), ys = pts.map((q) => lat2y(q[1], z));
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const x0 = cx - W / 2, y0 = cy - H / 2;
  const dark = ctx.host?.getAttribute?.("data-theme") !== "light";
  const tiles = [];
  const n = 2 ** z;
  for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + W) / TILE); tx++)
    for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + H) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      const wx = ((tx % n) + n) % n;
      tiles.push(`<img data-tile="${z}/${wx}/${ty}"${tileSrc(`${z}/${wx}/${ty}`)} alt="" style="left:${(((tx * TILE - x0) / W) * 100).toFixed(3)}%;top:${(((ty * TILE - y0) / H) * 100).toFixed(3)}%;width:${((TILE / W) * 100).toFixed(3)}%;height:${((TILE / H) * 100).toFixed(3)}%">`);
    }
  const X = (q) => (lon2x(q[0], z) - x0).toFixed(1), Y = (q) => (lat2y(q[1], z) - y0).toFixed(1);
  const d = pts.map((q, i) => `${i ? "L" : "M"}${X(q)} ${Y(q)}`).join("");
  const chg = (r.chargers || []).filter((c) => !stops.some((s) => s.lat === c.lat && s.lon === c.lon)).slice(0, 30).map((c) => `<circle cx="${X([c.lon, c.lat])}" cy="${Y([c.lon, c.lat])}" r="4.5" class="ch"/>`).join("");
  const st = stops.map((s) => `<g transform="translate(${X([s.lon, s.lat])} ${Y([s.lon, s.lat])})"><circle r="11" class="st"/><path d="M1 -6l-5 7h4l-1 5 5-7h-4z" class="stb"/></g>`).join("");
  const a = pts[0], b = pts[pts.length - 1];
  const vs = via.map((v, i) => `<g transform="translate(${X([v.lon, v.lat])} ${Y([v.lon, v.lat])})"><circle r="9" class="vi"/><text y="3.6" class="vt">${i + 1}</text></g>`).join("");
  return `<div class="pn-map${dark ? " dk" : ""}" role="img" aria-label="${esc(label)}"><div class="pn-tiles">${tiles.join("")}</div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" class="bgl"/><path d="${d}" class="fgl"/>${chg}${st}${vs}<circle cx="${X(a)}" cy="${Y(a)}" r="8" class="a"/><g transform="translate(${X(b)} ${Y(b)})"><path d="M0 0c-8 -10 -13 -14 -13 -21a13 13 0 0 1 26 0c0 7 -5 11 -13 21z" class="b"/><circle cy="-21" r="4.5" class="bi"/></g></svg><span class="pn-attr">© OpenStreetMap</span></div>`;
}
function node(ctx, icon, cls, t, title, sub, pct, last = false) {
  if (pct != null) pct = Math.max(0, Math.round(pct));
  const col = pct >= 20 ? "ok" : "low";
  return `<div class="pn-node ${cls}${last ? " last" : ""}"><span class="pn-ni">${svg(icon)}</span><span class="pn-col"><span class="pn-nr"><b>${esc(title)}</b><b>${esc(t)}</b></span><span class="pn-nr"><small>${esc(sub)}</small>${pct != null ? `<span class="pn-soc ${col}"><span><i style="width:${Math.max(3, Math.min(100, pct))}%"></i></span>${esc(String(pct))} %</span>` : ""}</span></span></div>`;
}
/* The battery at km on the way out, from the start and the charging stops before it. */
function levelAt(stops, start, km, cap) {
  const per = USE() / cap;
  let level = start, pos = 0;
  for (const s of stops) {
    if (s.km > km) break;
    level = s.to;
    pos = s.km;
  }
  return Math.round(level - (km - pos) * per);
}
export function driveHtml(ctx, p, b, edit, day) {
  const dr = b.drive || {};
  const r = dr.route;
  const help = `<button class="pn-q" data-act="pn-drivehelp" aria-label="${esc(T(ctx, "Om kørsel"))}">?</button>`;
  // 0.71.0: from (home unless another place is chosen), stops on the way, and where to – each found while typing
  const via = dr.via || [];
  const field = (role, value, ph, icon) =>
    edit
      ? `<div class="pn-dto-w pn-dpl-${role}"><label class="pn-add pn-dto">${svg(icon)}<input data-pn-dto="${esc(b.id)}" data-role="${role}" data-plan="${esc(p.id)}" value="${esc(value || "")}" placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocomplete="off" enterkeyhint="search"></label><div class="pn-sug" data-dsug="${esc(b.id)}" hidden></div></div>`
      : value
        ? `<div class="pn-dplace">${svg(icon)}<span>${esc(value)}</span></div>`
        : "";
  const to = `<div class="pn-rte">${field("from", dr.from?.name || "", T(ctx, "Fra: Hjem"), "home")}${via
    .map((v, i) => `<div class="pn-dvia"><span class="pn-dvn">${i + 1}</span><b>${esc(v.name)}</b>${edit ? `<button class="pn-ib pn-dvx" data-pn-viadel="${i}" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" aria-label="${esc(T(ctx, "Fjern stoppet"))}">${svg("x")}</button>` : ""}</div>`)
    .join("")}${edit && via.length < 8 ? field("via", "", T(ctx, "Stop undervejs"), "plus") : ""}${field("to", dr.to || "", T(ctx, "Hvorhen?"), "search")}</div>`;
  if (!r) return `${blockHead(ctx, p, b, edit, help)}${to}<p class="t-sub pn-dnote">${esc(T(ctx, "Skriv hvorhen, så kommer ruten, hvilken bil der rækker, og ladestop ud og hjem."))}</p>`;
  const round = dr.round !== false;
  const fromName = dr.from?.name || T(ctx, "Hjem");
  const cars = carsFor(ctx);
  const car = cars.find((c) => c.key === dr.car) || cars[0] || null;
  const date = dr.date || day?.date || null;
  const soon = !date || daysTo(date) <= 0;
  const own = dr.soc != null && dr.soc !== "" && Number.isFinite(+dr.soc) ? Math.max(1, Math.min(100, +dr.soc)) : null;
  const autoOf = (c) => (soon ? c.soc : Math.max(c.soc, c.target || 80));
  const startOf = (c) => own ?? autoOf(c);
  const startSoc = car ? startOf(car) : 80;
  const calc = car ? driveCalc(ctx, dr, car, startSoc) : driveCalc(ctx, dr, { capacity: 60 }, own ?? 80);
  const arriveMin = hmToMin(dr.arrive);
  const departMin = arriveMin != null ? arriveMin - calc.total - 10 : null;
  const outNodes = [];
  let t = departMin;
  const step = (km) => (r.km ? (r.minutes * km) / r.km : 0);
  outNodes.push(node(ctx, dr.from ? "pin" : "home", "home", t != null ? minToHm(t).replace(":", ".") : "", fromName, car?.name || "", Math.round(startSoc)));
  let pos = 0;
  // the stops on the way and the charging stops, in the order they come
  const legs = (r.legs || []).map((l, i) => ({ ...l, via: true, n: i + 1 }));
  const cap = car?.capacity || 60;
  const along = [...calc.out.stops, ...legs].sort((a, b2) => a.km - b2.km);
  for (const s of along) {
    if (t != null) t += step(s.km - pos);
    if (s.via) {
      const lvl = levelAt(calc.out.stops, startSoc, s.km, cap);
      outNodes.push(node(ctx, "pin", "via", t != null ? minToHm(t).replace(":", ".") : "", s.name || T(ctx, "Stop {n}", { n: s.n }), T(ctx, "Stop {n} · {km} km", { n: s.n, km: Math.round(s.km) }), lvl));
    } else {
      outNodes.push(node(ctx, "bolt", "stop", t != null ? minToHm(t).replace(":", ".") : "", s.name || T(ctx, "Lynlader"), T(ctx, "Lad {m} min til {p} %", { m: s.minutes, p: s.to }), s.arrive));
      if (t != null) t += s.minutes + 5;
    }
    pos = s.km;
  }
  outNodes.push(node(ctx, "flag", "end", dr.arrive ? dr.arrive.replace(":", ".") : "", r.to || dr.to || "", calc.out.stops.length ? T(ctx, "{n} ladestop", { n: calc.out.stops.length }) : T(ctx, "Ingen ladestop"), calc.out.arrive, true));
  // the way home
  const rb = calc.rb;
  const stepB = (km) => (rb.km ? (rb.minutes * km) / rb.km : 0);
  const backDep = hmToMin(dr.depart) ?? 11 * 60;
  let tb = backDep;
  const backNodes = [node(ctx, "flag", "end", minToHm(tb).replace(":", "."), r.to || dr.to || "", dr.charge ? T(ctx, "Ladet op på stedet") : T(ctx, "Uden at lade derude"), Math.round(calc.backStart))];
  pos = 0;
  for (const s of calc.back.stops) {
    tb += stepB(s.km - pos);
    backNodes.push(node(ctx, "bolt", "stop", minToHm(tb).replace(":", "."), s.name || T(ctx, "Lynlader"), T(ctx, "Lad {m} min til {p} %", { m: s.minutes, p: s.to }), s.arrive));
    tb += s.minutes + 5;
    pos = s.km;
  }
  tb += stepB(rb.km - pos);
  backNodes.push(node(ctx, dr.from ? "pin" : "home", "home", minToHm(tb).replace(":", "."), fromName, dr.from ? (r.back ? T(ctx, "Direkte tilbage · {km} km", { km: Math.round(rb.km) }) : "") : T(ctx, "Lad videre hjemme"), calc.back.arrive, true));
  const carTile = (c) => {
    const x = driveCalc(ctx, dr, c, startOf(c));
    const line = x.out.stops.length ? T(ctx, "{n} ladestop · {m} min", { n: x.out.stops.length, m: x.out.stops.reduce((s, q) => s + q.minutes, 0) }) : T(ctx, "Fremme med ca. {p} %", { p: x.out.arrive });
    return `<button class="pn-car" data-act="pn-car" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" data-car="${esc(c.key)}" aria-pressed="${car?.key === c.key}"${edit ? "" : " disabled"}><b>${esc(c.name)}</b><span class="pn-bar"><i style="width:${Math.max(4, Math.min(100, x.out.stops.length ? 100 : x.out.arrive))}%;background:${x.out.ok || r.nochg ? (x.out.stops.length ? "#F6C243" : "#3CCB83") : "#FF8E70"}"></i></span><small>${esc(x.out.ok || r.nochg ? line : T(ctx, "Ingen lader inden for rækkevidde"))}</small></button>`;
  };
  const need = car ? Math.min(100, Math.max(car.target || 80, Math.round(RESERVE + (r.km * USE()) / (car.capacity || 60) + 8))) : null;
  const evOk = !!(car?.vehicleId && evDomain(ctx));
  const inp = (field, type, value, label, icon) =>
    edit
      ? `<label class="pn-dchip">${svg(icon)}<input type="${type}" data-pn-drive="${field}" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" value="${esc(value || "")}" aria-label="${esc(label)}"></label>`
      : value
      ? `<span class="pn-dchip">${svg(icon)}<b>${esc(type === "date" ? dueText(ctx, value) : value.replace(":", "."))}</b></span>`
      : "";
  const acts = [];
  if (edit && evOk && departMin != null && date && !soon) acts.push(`<button class="pn-dact" data-act="pn-evtrip" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" data-car="${esc(car.key)}" data-target="${Math.min(need, 100)}" data-time="${minToHm(departMin - 15)}" data-date="${esc(date)}">${svg("bolt")}<span>${esc(T(ctx, "Lad i EV Planner"))}</span></button>`);
  if (edit && departMin != null && date) acts.push(`<button class="pn-dact" data-act="pn-drivecal" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" data-start="${minToHm(departMin)}" data-end="${esc(dr.arrive)}" data-date="${esc(date)}">${svg("cal")}<span>${esc(T(ctx, "Læg i kalenderen"))}</span></button>`);
  const gm = new URLSearchParams({ api: "1", destination: dr.dest ? `${dr.dest.lat},${dr.dest.lon}` : r.to || dr.to || "" });
  if (dr.from) gm.set("origin", `${dr.from.lat},${dr.from.lon}`);
  if (via.length) gm.set("waypoints", via.map((v) => `${v.lat},${v.lon}`).join("|"));
  acts.push(`<a class="pn-dact" href="https://www.google.com/maps/dir/?${esc(gm.toString())}" target="_blank" rel="noopener">${svg("map")}<span>${esc(T(ctx, "Åbn i Kort"))}</span></a>`);
  const socChip = edit
    ? `<label class="pn-dchip pn-dsoc" title="${esc(T(ctx, "Batteri ved afgang"))}">${svg("battery")}<input type="number" inputmode="numeric" min="1" max="100" step="1" data-pn-drive="soc" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" value="${own != null ? Math.round(own) : ""}" placeholder="${car ? Math.round(autoOf(car)) : 80}" aria-label="${esc(T(ctx, "Batteri ved afgang"))}"><span>%</span></label>`
    : own != null
      ? `<span class="pn-dchip">${svg("battery")}<b>${Math.round(own)} %</b></span>`
      : "";
  const noChargers = r.nochg ? `<p class="pn-warn soft">${esc(T(ctx, "Ladestederne kunne ikke hentes lige nu."))} ${edit ? `<button class="lnk" data-pn-reroute="${esc(b.id)}" data-plan="${esc(p.id)}">${esc(T(ctx, "Prøv igen"))}</button>` : ""}</p>` : "";
  return `<div class="pn-dhero">${mapHtml(ctx, r, calc.out.stops, T(ctx, "Ruten til {to}", { to: r.to }), via)}<div class="pn-dtop"><span class="pn-dtag">${svg("route")}${esc(b.title || T(ctx, "Kørsel"))}</span>${edit ? `<button class="pn-mini on-map" data-act="pn-bmenu" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}" aria-label="${esc(T(ctx, "Blokkens menu"))}">${svg("more")}</button>` : ""}</div></div>
    <div class="pn-dbody">
    ${to}
    <div class="pn-dhead"><h3>${esc(r.to || dr.to || "")}</h3><small>${esc([`${Math.round(r.km)} km`, durTxt(ctx, calc.total)].join(" · "))}</small></div>
    <div class="pn-drow"><span class="pn-dl">${esc(T(ctx, "Fremme"))}</span>${inp("date", "date", dr.date || day?.date || "", T(ctx, "Dato"), "cal")}${inp("arrive", "time", dr.arrive, T(ctx, "Fremme kl."), "clock")}${departMin != null ? `<b class="pn-dgo">${esc(T(ctx, "kør {t}", { t: minToHm(departMin).replace(":", ".") }))}</b>` : ""}</div>
    <div class="pn-drow pn-dudr"><span class="pn-k">${esc(T(ctx, "Ud"))}</span>${socChip}${own == null && socChip ? `<small class="pn-dauto">${esc(T(ctx, "fra bilen"))}</small>` : ""}</div><div class="pn-tl2">${outNodes.join("")}</div>
    ${noChargers}
    ${!calc.out.ok && !r.nochg ? `<p class="pn-warn">${esc(T(ctx, "Der er ingen hurtiglader inden for rækkevidde et sted på ruten. Lad mere hjemme, eller vælg den anden bil."))}</p>` : ""}
    ${cars.length ? `<span class="pn-k">${esc(T(ctx, "Bil"))}</span><div class="pn-cars">${cars.map(carTile).join("")}</div>` : ""}
    <label class="pn-sw sm"><input type="checkbox" data-pn-round="${esc(b.id)}" data-plan="${esc(p.id)}"${round ? " checked" : ""}${edit ? "" : " disabled"}><span>${esc(T(ctx, "Tur-retur"))}</span></label>
    </div>
    ${round ? `<div class="pn-dback"><div class="pn-dbh"><h3>${esc(T(ctx, "Hjemturen"))}</h3><span class="pn-drow">${inp("back", "date", dr.back, T(ctx, "Hjem dato"), "cal")}${inp("depart", "time", dr.depart || "11:00", T(ctx, "Kør hjem kl."), "clock")}</span></div>
      <div class="pn-tl2">${backNodes.join("")}</div>
      ${!calc.back.ok && !r.nochg ? `<p class="pn-warn">${esc(T(ctx, "Lad op derude, før I kører hjem."))}</p>` : ""}
      <label class="pn-sw sm"><input type="checkbox" data-pn-charge="${esc(b.id)}" data-plan="${esc(p.id)}"${dr.charge ? " checked" : ""}${edit ? "" : " disabled"}><span>${esc(T(ctx, "Vi lader på stedet"))}</span></label></div>` : ""}
    <div class="pn-dacts">${acts.join("")}</div>`;
}
