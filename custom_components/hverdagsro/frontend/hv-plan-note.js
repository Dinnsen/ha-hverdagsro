/* Hverdagsro – a plan is a note (0.69.0, design round 13 "Planlæggeren som note").

   You open a plan and write. No Skriv button, no popups for a line: every line is written where it is. Enter makes a
   new line of the same kind (a new checklist line, a new paragraph); Enter on an empty list line goes back to text;
   Backspace at the start of a line joins it to the one above. The bar over the keyboard has Aa (Titel, Overskrift,
   Underoverskrift, Brødtekst), tjekliste, lister, tabel, billede/link and Indsæt (the smart blocks). "/" in a line
   inserts too ("/budget"). A note pasted from Notes becomes headings, checklists, times and shopping by itself.

   Several people can be in the plan at once (hv-plan-live.js): what the others write comes in within a second,
   without ever touching the line you are writing in, and you see who is where. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import * as L from "./hv-plan-live.js";
import { UI, blockHtml, todoRowsOnly, addField, productCards, PRODUCTS, loadImage, IMAGES, hmToMin, minToHm, fillTiles, RICH_LISTS } from "./hv-plan-blocks.js";
import { readRich, richHtml, sliceRich, joinRich, caretAt, offsetIn, applyKind, kindsHere, tidy, linkOk, rangeIn, selOf, putSel, ZW, isGuard } from "./hv-plan-rich.js";
import {
  T,
  BLOCKS,
  TEXTS,
  LISTS,
  nid,
  isoDay,
  dayOf,
  daysTo,
  clean,
  norm,
  hasMr,
  PLR,
  planOf,
  firstDay,
  lastDay,
  inArchive,
  blank,
  item,
  memberOf,
  memberByName,
  parseShop,
  parseBring,
  parseTodo,
  parseNote,
  parseTime,
  parseBudget,
  money,
  stats,
  dayLine,
  dateTile,
  canEdit,
  canShare,
  ownerOf,
  myId,
  planText,
  cap,
  prodOf,
  fromLine,
} from "./hv-plan-util.js";

const PLAIN = (() => {
  try {
    const d = document.createElement("div");
    d.contentEditable = "plaintext-only";
    return d.contentEditable === "plaintext-only";
  } catch (err) {
    return false;
  }
})();
const CE = PLAIN ? 'contenteditable="plaintext-only"' : 'contenteditable="true"';
let CTX = null;
let CUR = null; // the line in focus: { pid, line, kind, blk }
const TYPING = {}; // line id → timer (text sent shortly after typing)
const DIRTY = new Set(); // lines typed in and not sent yet

export function parsePath(ctx) {
  const [pid, dayId] = String(ctx.arg || "").split("/");
  return { pid, dayId: dayId || "" };
}

/* ---------------------------------------------------------------- the page */
function presenceAvatars(ctx, pid) {
  const people = L.PRESENCE[pid] || [];
  const seen = new Set();
  const av = people
    .filter((x) => x.member && !seen.has(x.member) && seen.add(x.member))
    .map((x) => `<span class="pn-pav" title="${esc(ctx.member(x.member)?.name || "")}">${ctx.avatar(x.member, "xs")}</span>`)
    .join("");
  return av ? `<span class="pn-here" aria-label="${esc(T(ctx, "Også her nu"))}">${av}</span>` : "";
}
function editedLine(ctx, p) {
  const e = p.edited;
  if (!e?.at || !e.by || e.by === myId(ctx)) return "";
  const m = ctx.member(e.by);
  if (!m) return "";
  const at = new Date(e.at);
  const mins = Math.round((Date.now() - at) / 60000);
  const when = mins < 1 ? T(ctx, "lige nu") : mins < 60 ? T(ctx, "for {n} min siden", { n: mins }) : daysTo(isoDay(at)) === 0 ? T(ctx, "kl. {t}", { t: ctx.fmt.time(at) }) : ctx.fmt.date(at, { day: "numeric", month: "short" });
  return `<span class="pn-edited">${ctx.avatar(m.id, "xs")}${esc(T(ctx, "{n} ændrede {w}", { n: m.name.split(" ")[0], w: when }))}</span>`;
}
function whoSees(ctx, p) {
  const owner = ownerOf(ctx, p);
  if (!owner) return "";
  const others = (p.shared || []).filter((id) => ctx.member(id) && id !== owner);
  const me = myId(ctx);
  const names = [owner, ...others].filter((id) => id !== me).map((id) => ctx.member(id)?.name.split(" ")[0]).filter(Boolean);
  const txt = !names.length ? T(ctx, "Kun dig") : owner === me ? T(ctx, "Delt med {n}", { n: names.join(", ") }) : T(ctx, "Delt af {n}", { n: ctx.member(owner)?.name.split(" ")[0] || "" });
  return `<button class="pn-sees" data-act="pn-share" data-id="${esc(p.id)}">${svg(names.length ? "people" : "lock")}${esc(txt)}</button>`;
}
export function planView(ctx) {
  CTX = ctx;
  const { pid, dayId } = parsePath(ctx);
  const p = planOf(ctx, pid);
  if (!p) return `<section class="card"><p>${esc(T(ctx, "Planen findes ikke længere."))}</p><button class="btn" data-go="planer">${esc(T(ctx, "Til Planer"))}</button></section>`;
  const edit = canEdit(ctx, p);
  const s = stats(p);
  const days = [...(p.days || [])].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  const day = days.find((d) => d.id === dayId);
  const filter = day ? day.id : dayId === "opgaver" ? "opgaver" : "alt";
  const range = (() => {
    const f = firstDay(p), l = lastDay(p);
    if (!f) return days.length ? T(ctx, "{n} dage", { n: days.length }) : "";
    const a = dayOf(f), b = dayOf(l);
    const txt = f === l ? `${a.getDate()}. ${ctx.fmt.date(a, { month: "long" })}` : `${a.getDate()}.–${b.getDate()}. ${ctx.fmt.date(b, { month: "long" })}`;
    return [txt, days.length > 1 ? T(ctx, "{n} dage", { n: days.length }) : ""].filter(Boolean).join(" · ");
  })();
  // the note shows only its date; the Opgaver tab shows how far the tasks are (design round 13)
  const bars = filter === "opgaver" && s.todo[1] ? [[T(ctx, "Opgaver {a}/{b}", { a: s.todo[0], b: s.todo[1] }), s.todo[0] / s.todo[1], "#8C6CFF"]] : [];
  const head = `<div class="pn-top"><button class="pn-ib" data-go="planer" aria-label="${esc(T(ctx, "Til Planer"))}">${svg("back")}</button><span class="pn-sp"></span>${presenceAvatars(ctx, p.id)}${edit ? `<button class="pn-ib pn-hist" data-hist="undo" aria-label="${esc(T(ctx, "Fortryd"))}"${L.HISTORY.undo.length ? "" : " disabled"}>${svg("undo")}</button><button class="pn-ib pn-hist" data-hist="redo" aria-label="${esc(T(ctx, "Gendan"))}"${L.HISTORY.redo.length ? "" : " disabled"}>${svg("redo")}</button>` : ""}
    <button class="pn-ib" data-act="pn-share" data-id="${esc(p.id)}" aria-label="${esc(T(ctx, "Del"))}">${svg("share")}</button><button class="pn-ib" data-act="pn-more" data-id="${esc(p.id)}" aria-label="${esc(T(ctx, "Mere"))}">${svg("more")}</button></div>
    <div class="pn-ed pn-title" ${edit ? CE : ""} data-plan="${esc(p.id)}" data-line="${esc(p.id)}-title" data-kind="ptitle" data-ph="${esc(T(ctx, "Planens navn"))}" role="heading" aria-level="1">${esc(p.title || "")}</div>
    <div class="pn-meta">${range && filter === "alt" ? `<span class="pn-range">${svg("cal")}${esc(range)}</span>` : ""}${whoSees(ctx, p)}${editedLine(ctx, p)}${p.kind === "template" ? `<span class="pn-tag">${esc(T(ctx, "Skabelon"))}</span>` : inArchive(p) ? `<span class="pn-tag">${esc(T(ctx, "Arkiveret"))}</span>` : ""}</div>
    ${bars.length ? `<div class="pn-bars one">${bars.map(([l, f, c]) => `<div><span class="pn-bar"><i style="width:${Math.round(f * 100)}%;background:${c}"></i></span><small>${esc(l)}</small></div>`).join("")}</div>` : ""}`;
  const hasTodo = (p.blocks || []).some((b) => b.type === "todo");
  const nav = `<nav class="pn-nav" aria-label="${esc(T(ctx, "Planens dele"))}"><div class="pn-navs">
      <button data-go="plan:${esc(p.id)}" aria-current="${filter === "alt"}">${esc(T(ctx, "Alt"))}</button>
      ${hasTodo || days.length ? `<button data-go="plan:${esc(p.id)}/opgaver" aria-current="${filter === "opgaver"}">${esc(T(ctx, "Opgaver"))}</button>` : ""}
      ${days.map((d) => (filter === d.id && edit ? `<button data-act="pn-day" data-id="${esc(p.id)}" data-day="${esc(d.id)}" aria-current="true" aria-label="${esc(T(ctx, "Ret dagen"))}">${esc(d.name || T(ctx, "Dag"))}</button>` : `<button data-go="plan:${esc(p.id)}/${esc(d.id)}" aria-current="${filter === d.id}">${esc(d.name || T(ctx, "Dag"))}</button>`)).join("")}</div>
      ${edit ? `<button class="pn-addday" data-act="pn-day" data-id="${esc(p.id)}" aria-label="${esc(T(ctx, "Ny dag"))}">${svg("plus")}</button>` : ""}</nav>`;
  let body = "";
  if (filter === "opgaver") body = tasksByDay(ctx, p, days, edit);
  else if (day) {
    const mine = (p.blocks || []).filter((b) => b.day === day.id);
    body = `${mine.map((b) => blockHtml(ctx, p, b, edit, day)).join("")}${edit && !endsEmpty(mine) ? ghost(ctx, p, day.id) : ""}`;
  } else {
    const general = (p.blocks || []).filter((b) => !b.day || !days.some((d) => d.id === b.day));
    body = `${general.map((b) => blockHtml(ctx, p, b, edit, null)).join("")}${edit && !endsEmpty(general) ? ghost(ctx, p, "") : ""}<div class="pn-days">${days.map((d) => dayCard(ctx, p, d)).join("")}</div>`;
  }
  return `<div class="pn pn-plan pn-note" data-plan="${esc(p.id)}" data-filter="${esc(filter)}" style="--pc:${esc(p.color)}">${head}${nav}<div class="pn-body">${body}</div>${edit ? toolbar(ctx) : ""}<div class="pn-slash" hidden></div></div>`;
}
/* An empty text line at the end already says "Skriv noget …": no second one under it. */
const endsEmpty = (blocks) => {
  const last = blocks[blocks.length - 1];
  return !!last && !!TEXTS[last.type] && !clean(last.text);
};
const ghost = (ctx, p, day) => `<button class="pn-ghost" data-act="pn-ghost" data-plan="${esc(p.id)}" data-day="${esc(day)}">${esc(T(ctx, "Skriv noget …"))}</button>`;

function dayCard(ctx, p, d) {
  const bl = (p.blocks || []).filter((b) => b.day === d.id);
  const sum = [];
  for (const b of bl) {
    const n = (b.items || []).length;
    if (b.type === "bring" && n) sum.push(T(ctx, "{n} retter", { n }) + (b.items.some((i) => !i.who?.length) ? ` · ${T(ctx, "{n} mangler en", { n: b.items.filter((i) => !i.who?.length).length })}` : ""));
    if (b.type === "shop" && n) sum.push(T(ctx, "{n} indkøb", { n: b.items.filter((i) => !i.done).length }));
    if (b.type === "time" && n) sum.push(T(ctx, "tidsplan"));
    if (b.type === "counts" && n) sum.push(b.items.map((i) => `${i.value} ${i.text.toLowerCase()}`).join(" · "));
    if (b.type === "drive" && b.drive?.route) sum.push(`${Math.round(b.drive.route.km)} km`);
  }
  return `<section class="pn-day" style="--pc:${esc(p.color)}"><button class="pn-dhead" data-go="plan:${esc(p.id)}/${esc(d.id)}">${dateTile(d, p.color)}<span><b>${esc(d.name || T(ctx, "Dag"))}</b><small>${esc([dayLine(ctx, d), sum.join(" · ")].filter(Boolean).join(" · ") || T(ctx, "Tom dag"))}</small></span>${svg("chev", "ic pn-chev")}</button></section>`;
}

/* Opgaver by day: the plan's own (before the first day) and each day's, each with its own field. */
function tasksByDay(ctx, p, days, edit) {
  const general = (p.blocks || []).filter((b) => b.type === "todo" && (!b.day || !days.some((d) => d.id === b.day)));
  const first = days.find((d) => d.date) || days[0];
  const sec = (title, badge, blocks, dayId, ph) => {
    const n = blocks.reduce((s, b) => s + (b.items || []).length, 0);
    const rows = blocks.map((b) => todoRowsOnly(ctx, p, b, edit)).join("");
    return `<section class="pn-tday"><div class="pn-tdh">${badge}<h2>${esc(title)}</h2><span class="pn-hint">${esc(T(ctx, "{n} opgaver", { n }))}</span></div>${rows}${edit ? `<label class="pn-add">${svg("plus")}<input data-pn-task="${esc(dayId)}" data-plan="${esc(p.id)}" placeholder="${esc(ph)}" aria-label="${esc(ph)}" enterkeyhint="done" autocomplete="off"></label>` : ""}</section>`;
  };
  const out = [sec(first ? T(ctx, "Før {d}", { d: (first.name || "").toLowerCase() }) : T(ctx, "Opgaver"), `<span class="pn-tdb">${svg("tasks")}</span>`, general, "", T(ctx, "Ny opgave"))];
  for (const d of days) out.push(sec(d.name || T(ctx, "Dag"), dateTile(d, p.color), (p.blocks || []).filter((b) => b.type === "todo" && b.day === d.id), d.id, T(ctx, "Ny opgave til {d}", { d: (d.name || "").toLowerCase() })));
  return out.join("");
}

/* ---------------------------------------------------------------- the bar over the keyboard */
function toolbar(ctx) {
  return `<div class="pn-kb" role="toolbar" aria-label="${esc(T(ctx, "Skriv"))}" data-ctx="" hidden></div>`;
}
/* 0.73.0 (design round 10): the bar follows the line – text, a chosen word, a list line, a table, the smart blocks
   (as before). Aa puts the line's style over the bar instead of a sheet, so the keyboard stays. */
const BAR = { aa: false, link: null, last: null }; // last: the words chosen last { line, a, b, at }
const lastSel = (line) => (BAR.last && BAR.last.line === line.dataset.line && performance.now() - BAR.last.at < 8000 ? [BAR.last.a, BAR.last.b] : null);
function barKind(line) {
  if (BAR.link) return "link";
  const kind = line.dataset.kind;
  if (kind === "cell") return "table";
  if (!line.dataset.rich) return "other";
  const r = rangeIn(line);
  if (r && !r.collapsed) return "sel";
  return kind === "item" ? "list" : "text";
}
function barHtml(ctx, kind, line) {
  const on = kind === "sel" || kind === "text" || kind === "list" ? kindsHere(line) : new Set();
  const B = (k, ic, label, pressed, word, off) =>
    `<button data-kb="${k}" aria-label="${esc(T(ctx, label))}"${pressed != null ? ` aria-pressed="${!!pressed}"` : ""}${pressed ? ' class="on"' : ""}${off ? " disabled" : ""}>${svg(ic)}${word ? `<span>${esc(T(ctx, word))}</span>` : ""}</button>`;
  const ok = `<button class="ok" data-kb="ok" aria-label="${esc(T(ctx, "Færdig"))}">${svg("check")}</button>`;
  if (kind === "other")
    return `${B("aa", "aa", "Tekst")}${B("check", "check", "Tjekliste")}${B("lists", "list", "Lister")}${B("table", "table", "Tabel")}${B("clip", "clip", "Billede eller link")}${B("insert", "insert", "Indsæt")}${ok}`;
  if (kind === "link") {
    return `<label class="pn-kblink">${svg("link")}<input data-kb-link type="url" inputmode="url" autocomplete="off" placeholder="${esc(T(ctx, "Indsæt et link"))}" aria-label="${esc(T(ctx, "Link"))}" value="${esc(BAR.link?.href || "")}"></label>${BAR.link?.href ? B("unlink", "x", "Fjern link") : ""}<button class="ok" data-kb="link-ok" aria-label="${esc(T(ctx, "Sæt link"))}">${svg("check")}</button>`;
  }
  const aa = B("aa", "aa", "Linjens stil", BAR.aa);
  const info = lineInfo(line);
  const p = plan(ctx, info.pid);
  const b = blk(p, info.blk);
  const strip = BAR.aa && (kind === "text" || kind === "list")
    ? `<div class="pn-kbaa" role="group" aria-label="${esc(T(ctx, "Linjens stil"))}">${[["h1", "Overskrift"], ["h2", "Underoverskrift"], ["p", "Brødtekst"]].map(([k, l]) => `<button data-kb="st:${k}" class="pn-kbst pn-kbst-${k}" aria-pressed="${kind === "text" && b?.type === k}">${esc(T(ctx, l))}</button>`).join("")}</div>`
    : "";
  // 0.73.1: Fortryd and Gendan first; the row scrolls sideways for more (as in Noter)
  const hist = `${B("undo", "undo", "Fortryd", null, null, !L.HISTORY.undo.length)}${B("redo", "redo", "Gendan", null, null, !L.HISTORY.redo.length)}<span class="pn-kbdiv" aria-hidden="true"></span>`;
  const fmtB = `${B("b", "fb", "Fed", on.has("b"))}${B("i", "fi", "Kursiv", on.has("i"))}${B("u", "fu", "Understreget", on.has("u"))}${B("s", "fs", "Gennemstreget", on.has("s"))}`;
  const lists = `${B("to:bullet", "bullets", "Punktliste")}${B("to:list", "checks", "Tjekliste")}${B("to:num", "num", "Nummereret")}`;
  let tools = "";
  if (kind === "sel") tools = `${fmtB}${B("a", "link", "Link", on.has("a"))}${B("m", "fmark", "Fremhæv", on.has("m"))}${aa}${lists}`;
  else if (kind === "text") tools = `${aa}${fmtB}${lists}${B("in", "indent", "Ryk ind")}${B("out", "outdent", "Ryk ud")}${B("table", "table", "Tabel")}${B("insert", "plus", "Indsæt")}`;
  else if (kind === "list") {
    // 0.73.2: the three lists, the one you are in pressed (a tap on it makes the line text again, as in Noter)
    const ls = `${B("to:bullet", "bullets", "Punktliste", b?.type === "bullet")}${B("to:list", "checks", "Tjekliste", b?.type === "list")}${B("to:num", "num", "Nummereret", b?.type === "num")}`;
    tools = `${aa}${ls}${B("out", "outdent", "Ryk ud")}${B("in", "indent", "Ryk ind")}${B("up", "mup", "Flyt op")}${B("down", "mdown", "Flyt ned")}${fmtB}${B("insert", "plus", "Indsæt")}`;
  } else if (kind === "table") tools = `${B("row", "rowadd", "Ny række", null, "Række")}${B("col", "coladd", "Ny kolonne", null, "Kolonne")}${B("delrow", "trash", "Slet række", null, "Slet")}${B("insert", "plus", "Indsæt")}`;
  return `${strip}<div class="pn-kbs">${hist}${tools}</div>${ok}`;
}
function paintBar(ctx, kb, line) {
  const kind = barKind(line);
  const html = barHtml(ctx, kind, line);
  if (kb.dataset.ctx === kind && kb._html === html) return;
  // 0.73.2: the row stays where it was scrolled to (it jumped back to the start on every tap)
  const was = kb.dataset.ctx === kind ? kb.querySelector(".pn-kbs")?.scrollLeft || BAR.sx || 0 : 0;
  kb.dataset.ctx = kind;
  kb._html = html;
  kb.classList.toggle("ctx", kind !== "other");
  kb.innerHTML = html;
  const row = kb.querySelector(".pn-kbs");
  BAR.sx = was;
  if (row) {
    if (was) row.scrollLeft = was;
    row.addEventListener("scroll", () => (BAR.sx = row.scrollLeft), { passive: true });
  }
}
const DESK = () => matchMedia("(pointer: fine) and (min-width: 900px)").matches;
function placeBar(root) {
  const kb = root?.querySelector(".pn-kb");
  if (!kb) return;
  const vv = window.visualViewport;
  if (!vv || DESK()) {
    kb.style.removeProperty("top");
    return;
  }
  // A fixed element is placed in the layout viewport; the keyboard only shrinks the visual one
  // (iPhone). So the bar goes to the bottom of what can be seen, right over the keyboard.
  const h = kb.offsetHeight || 56;
  kb.style.top = `${Math.round(vv.offsetTop + vv.height - h - 8)}px`;
}
/* Fortryd / Gendan: the buttons follow the history; typing not sent yet is sent first; the line with the caret
   gets its text from the plan (a redraw leaves that line alone). */
function syncHistory(ctx) {
  const note = noteRoot(ctx);
  if (!note) return;
  for (const b of note.querySelectorAll("[data-hist]")) b.disabled = !L.HISTORY[b.dataset.hist].length;
  for (const b of note.querySelectorAll('.pn-kb [data-kb="undo"], .pn-kb [data-kb="redo"]')) b.disabled = !L.HISTORY[b.dataset.kb].length;
}
function doHistory(ctx, which) {
  for (const id of [...DIRTY]) {
    const el = noteRoot(ctx)?.querySelector(`[data-line="${CSS.escape(id)}"]`);
    if (el) sendLine(ctx, el, { now: true });
  }
  const pid = which === "undo" ? L.undo(ctx) : L.redo(ctx);
  if (!pid) return;
  requestAnimationFrame(() => {
    const a = ctx.root.activeElement;
    const line = a?.closest?.("[data-line]");
    if (!line || !line.isContentEditable) return;
    const want = textOf(ctx, lineInfo(line));
    if (want != null && want !== getText(line)) {
      line.textContent = want;
      caretEnd(line);
    }
  });
}
function caretEnd(el) {
  putSel(el, getText(el).length);
}
/* The text a line has in the plan now. */
function textOf(ctx, info) {
  const p = plan(ctx, info.pid);
  if (!p) return null;
  if (info.kind === "ptitle") return p.title || "";
  const b = blk(p, info.blk);
  if (!b) return null;
  if (info.kind === "text") return b.text || "";
  if (info.kind === "btitle") return b.title || "";
  if (info.kind === "item") return itm(b, info.line)?.text ?? null;
  if (info.kind === "cell") return b.table?.rows?.[+info.r]?.[+info.c] ?? "";
  if (info.kind === "cap") return b.image?.caption || "";
  return null;
}

/* The bar shows while a writing line has the caret – decided in one place, and asked again on every
   focus change, caret move, redraw and keyboard move (iPhone does not always tell all of them). */
function syncBar(ctx) {
  const note = noteRoot(ctx);
  const kb = note?.querySelector(".pn-kb");
  if (!kb) return;
  const a = ctx.root.activeElement;
  let line = a && note.contains(a) ? a.closest?.("[data-line]") : null;
  // the link field in the bar has the focus: the bar stays for its line
  if (BAR.link && a && kb.contains(a)) line = note.querySelector(`[data-line="${CSS.escape(BAR.link.line)}"]`);
  else if (BAR.link?.opened && line) BAR.link = null; // back in the text: the link field goes
  const on = !!line && line.isContentEditable;
  if (on && (!CUR || CUR.line !== line.dataset.line)) {
    CUR = lineInfo(line);
    BAR.aa = false;
  }
  if (on) {
    const sel = line.dataset.rich ? selOf(line) : null;
    if (sel && sel[0] !== sel[1]) BAR.last = { line: line.dataset.line, a: sel[0], b: sel[1], at: performance.now() };
    paintBar(ctx, kb, line);
  }
  else {
    BAR.aa = false;
    BAR.link = null;
  }
  if (kb.hidden === on) kb.hidden = !on;
  ctx.$("app")?.classList.toggle("pn-writing", on);
  if (on) placeBar(note);
}
let follow = 0;
/* While the keyboard slides up (and the page scrolls to the line), keep the bar with it. */
function followBar(root) {
  const until = performance.now() + 3000;
  cancelAnimationFrame(follow);
  const step = () => {
    placeBar(root);
    if (performance.now() < until) follow = requestAnimationFrame(step);
  };
  step();
}

/* ---------------------------------------------------------------- after drawing: presence, pictures, products */
function after(ctx) {
  const root = noteRoot(ctx);
  if (!root) return;
  const pid = root.dataset.plan;
  for (const x of root.querySelectorAll(".pn-by")) {
    x.classList.remove("pn-by");
    x.removeAttribute("data-by");
    x.style.removeProperty("--by");
  }
  for (const who of L.PRESENCE[pid] || []) {
    if (!who.line || !who.member) continue;
    const el = root.querySelector(`[data-line="${CSS.escape(who.line)}"]`);
    const box = el?.closest(".pn-row, .pn-blk, .pn-td") || el;
    if (box) {
      box.classList.add("pn-by");
      box.dataset.by = ctx.member(who.member)?.name.split(" ")[0] || "";
      box.style.setProperty("--by", ctx.color(who.member));
    }
  }
  for (const ph of root.querySelectorAll("[data-img]")) {
    const id = ph.dataset.img;
    if (!id || IMAGES[id]) continue;
    loadImage(ctx, id).then(() => ctx.render(true));
  }
  fillTiles(ctx, root);
  const pch = root.querySelector("[data-pch]");
  if (pch && !PRODUCTS.q[pch.dataset.q]) searchProducts(ctx, pch.dataset.q).then(() => fillChooser(ctx));
  syncBar(ctx);
  syncHistory(ctx);
  placeBar(root);
}
const noteRoot = (ctx) => ctx.$("main")?.querySelector(".pn-note");

/* ---------------------------------------------------------------- live redraws: never under the cursor */
function morphKeyed(a, b, keep) {
  if (a.classList?.contains("pn-kb")) return; // 0.73.2: the bar is drawn by syncBar (and keeps where it is scrolled)
  if (a === keep) {
    // the line being written: its words stay; its other attributes follow
    for (const { name, value } of [...b.attributes]) if (name !== "contenteditable" && a.getAttribute(name) !== value) a.setAttribute(name, value);
    return;
  }
  if (a.nodeType === 3 || b.nodeType === 3) {
    if (a.nodeType === b.nodeType) {
      if (a.data !== b.data) a.data = b.data;
    } else a.replaceWith(b);
    return;
  }
  if (a.nodeName !== b.nodeName) {
    if (keep && a.contains(keep)) return;
    a.replaceWith(b);
    return;
  }
  const holds = keep && a.contains(keep);
  if (!holds && a.isEqualNode(b)) return;
  const focusedInput = a === a.getRootNode?.().activeElement && (a.tagName === "INPUT" || a.tagName === "TEXTAREA");
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) {
    if (a.getAttribute(name) === value) continue;
    if (focusedInput && name === "value") continue;
    a.setAttribute(name, value);
    if (name === "value" && "value" in a && !focusedInput) a.value = value;
  }
  if (focusedInput) return;
  if (a.tagName === "INPUT" && "value" in a && a.value !== (b.getAttribute("value") || "") && a.type !== "checkbox") a.value = b.getAttribute("value") || "";
  if (a.tagName === "INPUT" && a.type === "checkbox") a.checked = b.hasAttribute("checked");
  // 0.72.0: the kind is part of the key (a line and its product chooser share the item's id)
  const key = (n) => {
    if (n.nodeType !== 1) return null;
    for (const at of ["data-block", "data-item", "data-line", "data-pch", "data-ted"]) {
      const v = n.getAttribute(at);
      if (v) return `${at}:${v}`;
    }
    return null;
  };
  const want = [...b.childNodes];
  const have = [...a.childNodes];
  const byKey = new Map();
  for (const n of have) {
    const k = key(n);
    if (k) byKey.set(k, n);
  }
  let i = 0;
  for (const n of want) {
    const k = key(n);
    let o = k ? byKey.get(k) : null;
    if (!o) {
      const cand = a.childNodes[i];
      if (cand && !key(cand) && cand.nodeName === n.nodeName && cand.nodeType === n.nodeType) o = cand;
    }
    if (o) {
      if (a.childNodes[i] !== o) a.insertBefore(o, a.childNodes[i] || null);
      morphKeyed(o, n, keep);
    } else a.insertBefore(n, a.childNodes[i] || null);
    i++;
  }
  while (a.childNodes.length > want.length) {
    const last = a.childNodes[a.childNodes.length - 1];
    if (keep && last.contains(keep)) {
      // the line being written was removed by someone else: let it go
      CUR = null;
    }
    last.remove();
  }
}
export function updatePlan(ctx) {
  const root = noteRoot(ctx);
  if (!root || root.dataset.plan !== parsePath(ctx).pid) return void ctx.render(true);
  const active = ctx.root.activeElement;
  const keep = active && root.contains(active) && active.matches?.("[data-line]") ? active : null;
  const tpl = document.createElement("template");
  tpl.innerHTML = planView(ctx);
  const fresh = tpl.content.firstElementChild;
  if (!fresh) return;
  morphKeyed(root, fresh, keep);
  if (keep && ctx.root.activeElement !== keep && keep.isConnected) keep.focus({ preventScroll: true });
  after(ctx);
}

/* ---------------------------------------------------------------- editing helpers */
const getText = (el) => {
  let t = el.innerText ?? el.textContent ?? "";
  if (t === "\n") t = "";
  t = t.replace(/\u200b/g, "");
  if (t === "\n") t = "";
  return t.replace(/\u00a0/g, " ").replace(/\n$/, "");
};
/* 0.73.5: iPhone's keyboard sends no Backspace in an empty line (it thinks there is nothing to delete), so an empty
   line being written holds one invisible character with the caret after it; it goes when words are written and when
   the line is left. */
function guardLine(el) {
  if (!el?.isContentEditable || getText(el) !== "" || isGuard(el.firstChild)) return;
  el.textContent = ZW;
  try {
    document.getSelection().setBaseAndExtent(el.firstChild, 1, el.firstChild, 1);
  } catch (err) {
    /* the caret is set by whoever focused the line */
  }
}
function unguardLine(el, leaving) {
  if (!el?.textContent?.includes(ZW)) return;
  if (leaving) {
    if (getText(el) === "") el.textContent = "";
    return;
  }
  if (getText(el) === "") return;
  const r = rangeIn(el);
  const at = r?.collapsed ? r.startContainer : null;
  let pos = r?.startOffset ?? 0;
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!n.data.includes(ZW)) continue;
    if (n === at) pos -= (n.data.slice(0, pos).match(/\u200b/g) || []).length;
    n.data = n.data.replace(/\u200b/g, "");
  }
  if (at) {
    try {
      document.getSelection().setBaseAndExtent(at, Math.max(0, Math.min(pos, at.data?.length ?? 0)), at, Math.max(0, Math.min(pos, at.data?.length ?? 0)));
    } catch (err) {
      /* the caret stays where the browser put it */
    }
  }
}
function caretOffset(el, range) {
  if (el.dataset.rich) return offsetIn(el, range.startContainer, range.startOffset);
  try {
    const r = document.createRange();
    r.setStart(el, 0);
    r.setEnd(range.startContainer, range.startOffset);
    return r.toString().length;
  } catch (err) {
    return getText(el).length;
  }
}
function focusLine(ctx, lineId, at = "end") {
  // 0.73.1: at once, in the same tap or key press – iPhone only moves the keyboard to a line then (later, the line
  // gets no caret and you have to tap it). The line is drawn at once by the op; if not, after the next frame.
  const run = () => {
    const el = noteRoot(ctx)?.querySelector(`[data-line="${CSS.escape(lineId)}"]`);
    if (!el) return false;
    el.focus({ preventScroll: true });
    try {
      const len = getText(el).length;
      putSel(el, at === "start" ? 0 : typeof at === "number" ? Math.min(at, len) : len);
    } catch (err) {
      /* the browser places the caret */
    }
    el.scrollIntoView?.({ block: "nearest" });
    return true;
  };
  if (!run()) requestAnimationFrame(run);
}
const plan = (ctx, pid) => planOf(ctx, pid);
const blk = (p, bid) => (p?.blocks || []).find((b) => b.id === bid);
const itm = (b, iid) => (b?.items || []).find((i) => i.id === iid);
function lineInfo(el) {
  return { pid: el.dataset.plan, line: el.dataset.line, kind: el.dataset.kind, blk: el.dataset.blk || null, r: el.dataset.r, c: el.dataset.c };
}
/* What a line's words are saved as (an op). */
function textOps(ctx, info, text, fmt = null) {
  const p = plan(ctx, info.pid);
  if (!p) return [];
  // 0.73.0: a line with formatting sends its ranges with its words (always: none means none)
  const withFmt = (o, max) => (fmt ? { ...o, fmt: tidy(fmt, Math.min(max, text.length)) } : o);
  if (info.kind === "ptitle") return [{ op: "plan", set: { title: text.slice(0, 120) } }];
  if (info.kind === "text") return [{ op: "block", block: withFmt({ id: info.blk, text: text.slice(0, 4000) }, 4000) }];
  if (info.kind === "btitle") return [{ op: "block", block: { id: info.blk, title: clean(text).slice(0, 80) } }];
  if (info.kind === "item") return [{ op: "item", block: info.blk, item: withFmt({ id: info.line, text: text.replace(/\n/g, " ").slice(0, 300) }, 300) }];
  if (info.kind === "cap") {
    const b = blk(p, info.blk);
    return [{ op: "block", block: { id: info.blk, image: { ...(b?.image || {}), caption: text.slice(0, 200) } } }];
  }
  if (info.kind === "cell") {
    const b = blk(p, info.blk);
    const rows = JSON.parse(JSON.stringify(b?.table?.rows || [["", ""], ["", ""]]));
    const r = +info.r, c = +info.c;
    while (rows.length <= r) rows.push(Array(rows[0]?.length || 2).fill(""));
    while (rows[r].length <= c) rows[r].push("");
    rows[r][c] = text.replace(/\n/g, " ").slice(0, 200);
    return [{ op: "block", block: { id: info.blk, table: { rows } } }];
  }
  return [];
}
function sendLine(ctx, el, { now = false } = {}) {
  const info = lineInfo(el);
  clearTimeout(TYPING[info.line]);
  delete TYPING[info.line];
  if (!DIRTY.has(info.line)) return;
  DIRTY.delete(info.line);
  const r = el.dataset.rich ? readRich(el) : null;
  L.op(ctx, info.pid, textOps(ctx, info, r ? r.text : getText(el), r ? r.fmt : null), { quiet: true, now, group: `t:${info.line}` });
}
/* Leaving a line: a to-do learns its person and date ("@Anna fre"), a time plan line its time. */
function commitLine(ctx, el) {
  sendLine(ctx, el, { now: true });
  const info = lineInfo(el);
  if (info.kind === "text" && !getText(el).trim()) {
    // an empty text line that was left goes away (it would only say "Skriv noget …" again)
    setTimeout(() => {
      if (ctx.root.activeElement === el) return;
      const p = plan(ctx, info.pid), b = blk(p, info.blk);
      if (b && TEXTS[b.type] && !clean(b.text) && !getText(el).trim()) L.op(ctx, info.pid, [{ op: "block_del", id: b.id }]);
    }, 250);
    return;
  }
  if (info.kind === "item" && !getText(el).trim()) {
    setTimeout(() => {
      if (ctx.root.activeElement === el) return;
      const p = plan(ctx, info.pid), b = blk(p, info.blk);
      if (!b || !["list", "bullet", "num", "todo"].includes(b.type)) return;
      const it = itm(b, info.line);
      if (!it || clean(it.text) || getText(el).trim()) return;
      const rest = (b.items || []).filter((i) => i.id !== it.id);
      const emptyList = ["list", "bullet", "num"].includes(b.type) && !rest.some((i) => clean(i.text)) && !clean(b.title);
      L.op(ctx, info.pid, emptyList ? [{ op: "block_del", id: b.id }] : [{ op: "item_del", block: b.id, id: it.id }]);
    }, 250);
    return;
  }
  if (info.kind !== "item") return;
  const p = plan(ctx, info.pid), b = blk(p, info.blk), it = itm(b, info.line);
  if (!b || !it) return;
  const text = getText(el);
  if (b.type === "todo" && (/@\S/.test(text) || / (i dag|i morgen|man|tir|ons|tor|fre|lør|søn)[a-zæøå]*$| \d{1,2}[/.]\d{1,2}$/i.test(text))) {
    const x = parseTodo(ctx, text);
    if (x.text && (x.who.length || x.due)) L.op(ctx, info.pid, [{ op: "item", block: b.id, item: { id: it.id, text: x.text, who: x.who.length ? x.who : it.who, due: x.due || it.due } }]);
  }
  if (b.type === "time" && /^(dagen|aftenen|kl\.?\s*)?\s*\d{1,2}([.:]\d{2})?\s/i.test(text)) {
    const x = parseTime(text);
    if (x.time) L.op(ctx, info.pid, [{ op: "item", block: b.id, item: { id: it.id, text: x.text, time: x.time, offset: x.offset } }]);
  }
}

/* ---------------------------------------------------------------- the bar's buttons (0.73.0) */
const curLine = (ctx) => (CUR ? noteRoot(ctx)?.querySelector(`[data-line="${CSS.escape(CUR.line)}"]`) : null);
function sendNow(ctx, el) {
  DIRTY.add(el.dataset.line);
  sendLine(ctx, el, { now: true });
}
/* A link on the chosen words: the bar becomes a field for the address. */
function linkStart(ctx, el) {
  let [a, b] = selOf(el) || [0, 0];
  if (a === b && lastSel(el)) [a, b] = lastSel(el);
  const rich = readRich(el);
  const cur = rich.fmt.find((f) => f[2] === "a" && f[0] <= a && f[1] >= Math.max(a + 1, b));
  BAR.link = { line: el.dataset.line, a, b, href: cur?.[3] || "" };
  syncBar(ctx);
  // 0.73.2: in the same tap (iPhone gives the keyboard to a field only then)
  noteRoot(ctx)?.querySelector("input[data-kb-link]")?.focus();
  if (BAR.link) BAR.link.opened = true;
}
/* The address set (or removed: null; undefined = cancel), and back to the line with the words still chosen. */
function linkDone(ctx, href) {
  const L0 = BAR.link;
  BAR.link = null;
  const el = L0 ? noteRoot(ctx)?.querySelector(`[data-line="${CSS.escape(L0.line)}"]`) : null;
  if (!el) return syncBar(ctx);
  el.focus({ preventScroll: true });
  putSel(el, L0.a, L0.b);
  // 0.73.3: the words chosen when the field opened (on iPhone the line has no selection of its own here)
  if (href !== undefined && applyKind(el, "a", href, L0.a < L0.b ? [L0.a, L0.b] : null)) sendNow(ctx, el);
  syncBar(ctx);
}
function linkFix(v) {
  v = String(v || "").trim();
  if (!v) return "";
  if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v)) v = `mailto:${v}`;
  else if (/^\+?[\d ]{6,}$/.test(v)) v = `tel:${v.replace(/ /g, "")}`;
  else if (!/^(https?:|mailto:|tel:)/i.test(v)) v = `https://${v}`;
  return linkOk(v) ? v : "";
}
/* One of the new buttons: true when it was handled. */
function barAct(ctx, k) {
  const note = noteRoot(ctx);
  const kb = note?.querySelector(".pn-kb");
  const kind = kb?.dataset.ctx || "other";
  if (k === "link-ok") {
    const v = note?.querySelector("input[data-kb-link]")?.value;
    const href = linkFix(v);
    if (v && !href) return ctx.toast(T(ctx, "Det ligner ikke en adresse")), true;
    linkDone(ctx, href || null);
    return true;
  }
  if (k === "unlink") return linkDone(ctx, null), true;
  if (kind === "other") return false;
  const el = curLine(ctx);
  if (!el || !CUR) return false;
  const p = plan(ctx, CUR.pid);
  const b = blk(p, CUR.blk);
  if (["b", "i", "u", "s", "m"].includes(k)) {
    if (applyKind(el, k, undefined, lastSel(el))) sendNow(ctx, el);
    syncBar(ctx);
    return true;
  }
  if (k === "undo" || k === "redo") {
    doHistory(ctx, k);
    requestAnimationFrame(() => syncBar(ctx));
    return true;
  }
  if (k === "table" && kind !== "table") return insertAt(ctx, "table"), true;
  if (k === "a") return linkStart(ctx, el), true;
  if (k === "aa") {
    BAR.aa = !BAR.aa;
    syncBar(ctx);
    return true;
  }
  if (k.startsWith("st:") || k.startsWith("to:")) {
    let to = k.slice(3);
    if (CUR.kind === "text" && b?.type === to) return true;
    if (k.startsWith("to:") && CUR.kind === "item" && b?.type === to) to = "p"; // the list you are in: back to text
    convert(ctx, to);
    return true;
  }
  if (k === "in" || k === "out") {
    const pos = selOf(el)?.[0] ?? "end";
    sendNow(ctx, el);
    if (CUR.kind === "text" && b) L.op(ctx, p.id, [{ op: "block", block: { id: b.id, lv: Math.max(0, Math.min(3, (b.lv || 0) + (k === "in" ? 1 : -1))) } }]);
    else if (CUR.kind === "item" && b) {
      const it = itm(b, CUR.line);
      if (it) L.op(ctx, p.id, [{ op: "item", block: b.id, item: { id: it.id, lv: Math.max(0, Math.min(3, (it.lv || 0) + (k === "in" ? 1 : -1))) } }]);
    }
    focusLine(ctx, CUR.line, pos); // 0.73.1: the caret stays in the line
    return true;
  }
  if ((k === "up" || k === "down") && CUR.kind === "item" && b) {
    const items = b.items || [];
    const i = items.findIndex((x) => x.id === CUR.line);
    if (i < 0) return true;
    if ((k === "up" && i === 0) || (k === "down" && i === items.length - 1)) return true;
    sendNow(ctx, el);
    const pos = selOf(el)?.[0] ?? "end";
    const after = k === "up" ? (items[i - 2]?.id ?? "") : items[i + 1].id;
    L.op(ctx, p.id, [{ op: "item_move", block: b.id, id: CUR.line, after }]);
    focusLine(ctx, CUR.line, pos);
    return true;
  }
  if (kind === "table" && b?.table && ["row", "col", "delrow"].includes(k)) {
    sendNow(ctx, el);
    const rows = JSON.parse(JSON.stringify(b.table.rows || []));
    const r = +CUR.r, c = +CUR.c;
    const w = rows[0]?.length || 2;
    if (k === "row" && rows.length < 30) {
      rows.splice(r + 1, 0, Array(w).fill(""));
      L.op(ctx, p.id, [{ op: "block", block: { id: b.id, table: { rows } } }]);
      focusLine(ctx, `${b.id}-${r + 1}-${c}`, "start");
    } else if (k === "col" && w < 8) {
      for (const row of rows) row.splice(c + 1, 0, "");
      L.op(ctx, p.id, [{ op: "block", block: { id: b.id, table: { rows } } }]);
      focusLine(ctx, `${b.id}-${r}-${c + 1}`, "start");
    } else if (k === "delrow" && rows.length > 1) {
      rows.splice(r, 1);
      L.op(ctx, p.id, [{ op: "block", block: { id: b.id, table: { rows } } }]);
      focusLine(ctx, `${b.id}-${Math.min(r, rows.length - 1)}-${c}`, "end");
    }
    return true;
  }
  return false;
}

/* ---------------------------------------------------------------- Enter and Backspace */
function afterBlockId(p, bid) {
  return bid;
}
/* 0.73.2: on iPhone (the home screen app too) a line focused from a key press gets no keyboard and no caret. So for
   Enter and Backspace inside the same kind of lines, the line you are in stays the same element: the words before
   the caret become a new line above it (Enter), or the line above is taken into it (Backspace). */
function setLine(el, r, caret) {
  if (el.dataset.rich) el.innerHTML = richHtml(r.text, r.fmt || []);
  else el.textContent = r.text;
  if (!r.text && document.activeElement && el.getRootNode?.().activeElement === el) guardLine(el);
  DIRTY.delete(el.dataset.line);
  clearTimeout(TYPING[el.dataset.line]);
  try {
    putSel(el, Math.min(caret, r.text.length));
  } catch (err) {
    /* the browser keeps its caret */
  }
}
const SAME_EL_LISTS = ["list", "bullet", "num", "pack"];
const blockBefore = (p, id) => p.blocks[p.blocks.findIndex((x) => x.id === id) - 1]?.id ?? "";
const itemBefore = (b, id) => (b.items || [])[(b.items || []).findIndex((x) => x.id === id) - 1]?.id ?? "";
const lineProps = (it) => {
  const { id, text, fmt, ...rest } = it;
  return rest;
};
function splitLine(ctx, el, offset) {
  const info = lineInfo(el);
  const p = plan(ctx, info.pid);
  if (!p) return;
  const text = getText(el);
  const before = text.slice(0, offset), rest = text.slice(offset);
  // 0.73.0: a formatted line keeps its formatting on both sides of the cut
  const rich = el.dataset.rich ? readRich(el) : null;
  const rb = rich ? sliceRich(rich, 0, offset) : null, rr = rich ? sliceRich(rich, offset) : null;
  const fm = (x) => (x?.fmt?.length ? { fmt: x.fmt } : {});
  sendLine(ctx, el);
  if (info.kind === "ptitle") {
    const first = (p.blocks || []).find((b) => !b.day);
    if (first && TEXTS[first.type]) return focusLine(ctx, first.id, "start");
    const nb = blank("p", null, { text: rest });
    L.op(ctx, p.id, [{ op: "plan", set: { title: before } }, { op: "block", block: nb, after: "" }]);
    return focusLine(ctx, nb.id, "start");
  }
  if (info.kind === "btitle") {
    const b = blk(p, info.blk);
    const firstItem = (b?.items || [])[0];
    if (firstItem) return focusLine(ctx, firstItem.id, "start");
    const add = noteRoot(ctx)?.querySelector(`[data-block="${CSS.escape(info.blk)}"] input[data-pn-add]`);
    if (add) return add.focus();
    if (b && ["list", "todo", "bullet", "num", "counts", "pack"].includes(b.type)) return newItem(ctx, p, b, null);
    return;
  }
  if (info.kind === "text") {
    const b = blk(p, info.blk);
    if (!b) return;
    const lv = b.lv ? { lv: b.lv } : {};
    if (!before) {
      // Enter at the start: an empty line above, the caret stays with the words
      L.op(ctx, p.id, [{ op: "block", block: blank("p", b.day || null, lv), after: blockBefore(p, b.id) }]);
      return setLine(el, rr || { text: rest }, 0);
    }
    // the words before the caret go up as their own line (a heading stays a heading); this line goes on as text
    const nb = blank(b.type, b.day || null, { text: before, ...fm(rb), ...lv });
    L.op(ctx, p.id, [{ op: "block", block: nb, after: blockBefore(p, b.id) }, { op: "block", block: { id: b.id, type: b.type === "t" || b.type === "p" ? b.type : "p", text: rest, fmt: rr?.fmt || [] } }]);
    return setLine(el, rr || { text: rest }, 0);
  }
  if (info.kind === "cell") {
    const b = blk(p, info.blk);
    const rows = JSON.parse(JSON.stringify(b?.table?.rows || []));
    const r = +info.r + 1;
    if (r >= rows.length && rows.length < 30) {
      rows.push(Array(rows[0]?.length || 2).fill(""));
      L.op(ctx, p.id, [{ op: "block", block: { id: b.id, table: { rows } } }]);
    }
    return focusLine(ctx, `${info.blk}-${Math.min(r, 29)}-${info.c}`, "end");
  }
  if (info.kind === "cap") return el.blur();
  if (info.kind === "item") {
    const b = blk(p, info.blk), it = itm(b, info.line);
    if (!b || !it) return;
    // shop, time, bring, budget: Enter goes to the block's field, where a new line is written
    if (["shop", "time", "bring", "budget"].includes(b.type)) {
      commitLine(ctx, el);
      const add = noteRoot(ctx)?.querySelector(`[data-block="${CSS.escape(b.id)}"] input[data-pn-add]`);
      return add?.focus();
    }
    if (!text.trim() && it.lv > 0) {
      // an empty line stepped in: one step out (as in Noter)
      L.op(ctx, p.id, [{ op: "item", block: b.id, item: { id: it.id, lv: it.lv - 1 } }]);
      return setLine(el, { text: "" }, 0);
    }
    if (!text.trim()) {
      // an empty list line: out of the list, to text
      const ops = [{ op: "item_del", block: b.id, id: it.id }];
      const left = (b.items || []).filter((x) => x.id !== it.id);
      const nb = blank("p", b.day || null);
      if (!left.length && !b.title) ops.push({ op: "block_del", id: b.id });
      ops.push({ op: "block", block: nb, after: left.length || b.title ? b.id : (p.blocks[p.blocks.findIndex((x) => x.id === b.id) - 1]?.id ?? "") });
      L.op(ctx, p.id, ops);
      return focusLine(ctx, nb.id, "start");
    }
    commitLine(ctx, el);
    if (SAME_EL_LISTS.includes(b.type)) {
      // the same element goes on: the words before the caret (with the line's tick, step and person) go up as a line
      const keep = { lv: it.lv || 0, ...(b.type === "pack" ? { list: it.list } : {}) };
      const up = before ? item({ ...lineProps(it), text: before, ...fm(rb) }) : item(keep);
      L.op(ctx, p.id, [{ op: "item", block: b.id, item: up, after: itemBefore(b, it.id) }, ...(before ? [{ op: "item", block: b.id, item: { id: it.id, text: rest, fmt: rr?.fmt || [], done: false } }] : [])]);
      return setLine(el, rr || { text: rest }, 0);
    }
    if (rb) el.innerHTML = richHtml(rb.text, rb.fmt);
    else el.textContent = before;
    const ni = item({ text: rest, ...fm(rr), ...(it.lv ? { lv: it.lv } : {}), ...(b.type === "pack" ? { list: it.list } : {}) });
    L.op(ctx, p.id, [{ op: "item", block: b.id, item: { id: it.id, text: before, ...(rb ? { fmt: rb.fmt } : {}) } }, { op: "item", block: b.id, item: ni, after: it.id }]);
    return focusLine(ctx, ni.id, "start");
  }
}
function newItem(ctx, p, b, after, list = null) {
  const ni = item(list ? { list } : {});
  L.op(ctx, p.id, [{ op: "item", block: b.id, item: ni, after: after ?? (b.items || []).slice(-1)[0]?.id ?? "" }]);
  focusLine(ctx, ni.id, "start");
}
/* The line before this one, for Backspace: [line id, element] */
function prevLine(ctx, el) {
  const root = noteRoot(ctx);
  const all = [...root.querySelectorAll('.pn-body [data-line][contenteditable], .pn-title[contenteditable]')];
  const i = all.indexOf(el);
  return i > 0 ? all[i - 1] : null;
}
function backspace(ctx, el) {
  const info = lineInfo(el);
  const p = plan(ctx, info.pid);
  if (!p || info.kind === "ptitle" || info.kind === "cell" || info.kind === "cap" || info.kind === "btitle") return false;
  const text = getText(el);
  const prev = prevLine(ctx, el);
  const pinfo = prev ? lineInfo(prev) : null;
  const mine = el.dataset.rich ? readRich(el) : { text, fmt: [] };
  const theirs = () => (prev.dataset.rich ? readRich(prev) : { text: getText(prev), fmt: [] });
  if (info.kind === "item") {
    const b = blk(p, info.blk), it = itm(b, info.line);
    if (!b || !it) return false;
    // 0.73.1: a line stepped in first goes one step back out (as in Noter); the caret stays
    if (it.lv > 0) {
      sendLine(ctx, el, { now: true });
      L.op(ctx, p.id, [{ op: "item", block: b.id, item: { id: it.id, lv: it.lv - 1 } }]);
      return true;
    }
    // 0.73.2: the line above in the same list is taken into this one (the same element keeps the caret on iPhone)
    const pit = pinfo?.kind === "item" && pinfo.blk === b.id ? itm(b, pinfo.line) : null;
    if (pit && SAME_EL_LISTS.includes(b.type)) {
      sendLine(ctx, el);
      const pr = theirs();
      const j = joinRich(pr, mine);
      L.op(ctx, p.id, [{ op: "item", block: b.id, item: { ...lineProps(pit), id: it.id, text: j.text, fmt: j.fmt } }, { op: "item_del", block: b.id, id: pit.id }]);
      setLine(el, j, pr.text.length);
      return true;
    }
    if (!text) {
      L.op(ctx, p.id, [{ op: "item_del", block: b.id, id: it.id }]);
      if (prev) focusLine(ctx, pinfo.line, "end");
      return true;
    }
    if (pit) {
      const pt = getText(prev);
      sendLine(ctx, el);
      const j = el.dataset.rich && prev.dataset.rich ? joinRich(readRich(prev), readRich(el)) : null;
      L.op(ctx, p.id, [{ op: "item", block: b.id, item: { id: pinfo.line, text: pt + text, ...(j ? { fmt: j.fmt } : {}) } }, { op: "item_del", block: b.id, id: it.id }]);
      focusLine(ctx, pinfo.line, pt.length);
      return true;
    }
    // the first line of a plain list: it becomes text
    if (["list", "bullet", "num"].includes(b.type) && (b.items || [])[0]?.id === it.id) {
      const nb = blank("p", b.day || null, { text, ...(mine.fmt.length ? { fmt: mine.fmt } : {}) });
      const ops = [{ op: "item_del", block: b.id, id: it.id }, { op: "block", block: nb, after: blockBefore(p, b.id) }];
      if ((b.items || []).length === 1 && !b.title) ops.push({ op: "block_del", id: b.id });
      L.op(ctx, p.id, ops);
      focusLine(ctx, nb.id, "start");
      return true;
    }
    return false;
  }
  if (info.kind === "text") {
    const tb = blk(p, info.blk);
    // 0.73.4: an empty line goes away at once (an empty line stepped in looked like nothing happened)
    if (tb?.lv > 0 && text) {
      sendLine(ctx, el, { now: true });
      L.op(ctx, p.id, [{ op: "block", block: { id: tb.id, lv: tb.lv - 1 } }]);
      return true;
    }
    const pb = pinfo?.kind === "text" ? blk(p, pinfo.blk) : null;
    if (pb && tb) {
      // 0.73.2: the text line above is taken into this one (its kind too); this element keeps the caret
      sendLine(ctx, el);
      const pr = theirs();
      const j = joinRich(pr, mine);
      L.op(ctx, p.id, [{ op: "block", block: { id: tb.id, type: pb.type, text: j.text, fmt: j.fmt, lv: pb.lv || 0 } }, { op: "block_del", id: pb.id }]);
      setLine(el, j, pr.text.length);
      return true;
    }
    if (!text) {
      L.op(ctx, p.id, [{ op: "block_del", id: info.blk }]);
      if (prev) focusLine(ctx, pinfo.line, "end");
      return true;
    }
  }
  return false;
}

/* ---------------------------------------------------------------- turning a line into another kind */
function convert(ctx, to) {
  const c = CUR;
  if (!c) return insertAt(ctx, to);
  const p = plan(ctx, c.pid);
  if (!p) return;
  const el = noteRoot(ctx)?.querySelector(`[data-line="${CSS.escape(c.line)}"]`);
  if (el) sendLine(ctx, el, { now: true });
  const b = blk(p, c.blk);
  if (c.kind === "text" && b) {
    if (TEXTS[to]) return L.op(ctx, p.id, [{ op: "block", block: { id: b.id, type: to } }]), focusLine(ctx, b.id);
    if (LISTS[to]) {
      const ni = item({ text: b.text || "", ...(RICH_LISTS.includes(to) && b.fmt?.length ? { fmt: b.fmt } : {}) });
      L.op(ctx, p.id, [{ op: "block", block: { id: b.id, type: to, text: "" } }, { op: "item", block: b.id, item: ni }]);
      return focusLine(ctx, ni.id);
    }
  }
  if (c.kind === "item" && b && LISTS[b.type]) {
    if (LISTS[to]) return L.op(ctx, p.id, [{ op: "block", block: { id: b.id, type: to } }]), focusLine(ctx, c.line);
    if (TEXTS[to]) {
      const it = itm(b, c.line);
      const nb = blank(to, b.day || null, { text: it?.text || "", ...(it?.fmt?.length ? { fmt: it.fmt } : {}) });
      const ops = [{ op: "item_del", block: b.id, id: c.line }, { op: "block", block: nb, after: b.id }];
      if ((b.items || []).length === 1 && !b.title) ops.push({ op: "block_del", id: b.id });
      L.op(ctx, p.id, ops);
      return focusLine(ctx, nb.id);
    }
  }
  // an empty text line becomes the new block (the line is not left behind)
  const nb = insertAt(ctx, to);
  if (nb && c.kind === "text" && b && TEXTS[b.type] && el && !getText(el).trim()) L.op(ctx, p.id, [{ op: "block_del", id: b.id }]);
  return nb;
}
/* A new block after the line in focus (or at the end of what is shown). */
export function insertAt(ctx, type, opts = {}) {
  const root = noteRoot(ctx);
  const pid = CUR?.pid || root?.dataset.plan;
  const p = plan(ctx, pid);
  if (!p || !canEdit(ctx, p)) return;
  const filter = root?.dataset.filter || "alt";
  const dayId = (p.days || []).some((d) => d.id === filter) ? filter : null;
  const cur = CUR?.blk ? blk(p, CUR.blk) : null;
  const shown = (p.blocks || []).filter((b) => (dayId ? b.day === dayId : !b.day || !(p.days || []).some((d) => d.id === b.day)));
  const after = cur?.id || shown.slice(-1)[0]?.id || (p.blocks || []).slice(-1)[0]?.id || "";
  const day = cur ? cur.day || null : dayId;
  const b = blank(type, day);
  if (type === "pack") b.lists = [{ id: nid("l"), name: T(ctx, "Fælles"), member: null }, ...ctx.members().map((m) => ({ id: nid("l"), name: m.name.split(" ")[0], member: m.id }))];
  if (type === "drive") b.drive = { to: "", date: (p.days || []).find((d) => d.id === day)?.date || null, arrive: null, depart: null, car: "", back: null, charge: false, route: null };
  if (type === "budget") b.budget = { people: null, days: null, limit: null };
  if (type === "table") b.table = { rows: [["", ""], ["", ""]] };
  if (opts.image) b.image = opts.image;
  if (opts.link) b.link = opts.link;
  const first = ["list", "bullet", "num", "counts", "todo"].includes(type) ? item() : null;
  if (first) b.items = [first];
  if (TEXTS[type] && opts.text) b.text = opts.text;
  L.op(ctx, p.id, [{ op: "block", block: b, after }]);
  if (first) focusLine(ctx, first.id, "start");
  else if (TEXTS[type]) focusLine(ctx, b.id);
  else if (type === "table") focusLine(ctx, `${b.id}-0-0`);
  else if (type === "drive") requestAnimationFrame(() => noteRoot(ctx)?.querySelector(`[data-pn-dto="${CSS.escape(b.id)}"][data-role="to"]`)?.focus());
  else if (["shop", "time", "bring", "budget"].includes(type)) requestAnimationFrame(() => noteRoot(ctx)?.querySelector(`[data-block="${CSS.escape(b.id)}"] input[data-pn-add]`)?.focus());
  return b.id;
}

/* ---------------------------------------------------------------- Aa and Indsæt */
const SLASH = [
  ["t", "Titel", ["titel"]],
  ["h1", "Overskrift", ["overskrift", "h1"]],
  ["h2", "Underoverskrift", ["underoverskrift", "h2"]],
  ["p", "Brødtekst", ["tekst", "brødtekst"]],
  ["list", "Tjekliste", ["tjek", "liste", "check"]],
  ["bullet", "Punktliste", ["punkt"]],
  ["num", "Nummereret", ["nummer", "nr"]],
  ["counts", "Antal", ["antal", "tal"]],
  ["table", "Tabel", ["tabel"]],
  ["image", "Billede", ["billede", "foto"]],
  ["link", "Link", ["link"]],
  ["shop", "Indkøb", ["indkøb", "handle", "køb"]],
  ["todo", "Opgaver", ["opgave", "todo"]],
  ["bring", "Hvem tager hvad", ["hvem", "tager"]],
  ["time", "Tidsplan", ["tid", "tidsplan"]],
  ["pack", "Pakkeliste", ["pak", "pakkeliste"]],
  ["budget", "Budget", ["budget", "pris"]],
  ["drive", "Kørsel", ["kørsel", "rute", "køre"]],
  ["party", "Selskab", ["selskab", "fest", "party", "nytår", "middag"]],
];
function pick(ctx, k) {
  if (k === "image") return pickImage(ctx);
  if (k === "link") return linkSheet(ctx);
  return convert(ctx, k);
}
function insertSheet(ctx, focus = "all") {
  const tile = (k, label, ic, col) => `<button class="pn-tile" data-k="${k}"><span style="--bc:${col}">${svg(ic)}</span><b>${esc(T(ctx, label))}</b></button>`;
  const s = ctx.sheet(`<div class="pn-sh pn-ins"><h2>${esc(T(ctx, "Tekst"))}</h2>
    <div class="pn-styles">${Object.entries(TEXTS).map(([k, l]) => `<button class="pn-st pn-st-${k}" data-k="${k}">${esc(T(ctx, l))}</button>`).join("")}</div>
    <div class="pn-lsts">${Object.entries(LISTS).map(([k, l]) => `<button data-k="${k}" aria-label="${esc(T(ctx, l))}">${svg(BLOCKS[k][1])}<span>${esc(T(ctx, l))}</span></button>`).join("")}</div>
    <span class="pn-k">${esc(T(ctx, "Indsæt"))}</span>
    <div class="pn-tgrid">${tile("table", "Tabel", "table", "#C3B4FF")}${tile("image", "Billede", "image", "#C3B4FF")}${tile("link", "Link", "link", "#C3B4FF")}</div>
    <span class="pn-k">${esc(T(ctx, "Smart"))}</span>
    <div class="pn-tgrid">${["shop", "todo", "bring", "time", "pack", "budget", "drive", "party"].map((k) => tile(k, BLOCKS[k][0], BLOCKS[k][1], BLOCKS[k][2])).join("")}${tile("day", "Dag", "cal", "#FFC2A6")}</div></div>`, { cls: "pn-inssheet" });
  s.el.addEventListener("click", (e) => {
    const k = e.target.closest("[data-k]")?.dataset.k;
    if (!k) return;
    s.close();
    if (k === "day") return dayFrom(ctx);
    pick(ctx, k);
  });
}
function dayFrom(ctx) {
  const pid = noteRoot(ctx)?.dataset.plan;
  if (pid) ctx.host.dispatchEvent(new CustomEvent("pn-day", { detail: pid }));
}
function choiceSheet(ctx, title, items, run) {
  const s = ctx.sheet(`<div class="pn-sh pn-ins"><h2>${esc(title)}</h2><div class="pn-tgrid">${items.map(([k, l, ic, col]) => `<button class="pn-tile" data-k="${k}"><span style="--bc:${col || "#C3B4FF"}">${svg(ic)}</span><b>${esc(l)}</b></button>`).join("")}</div></div>`, { cls: "pn-inssheet" });
  s.el.addEventListener("click", (e) => {
    const k = e.target.closest("[data-k]")?.dataset.k;
    if (!k) return;
    s.close();
    run(k);
  });
}
function listPop(ctx) {
  choiceSheet(ctx, T(ctx, "Lister"), Object.entries(LISTS).map(([k, l]) => [k, T(ctx, l), BLOCKS[k][1]]), (k) => convert(ctx, k));
}
function clipPop(ctx) {
  choiceSheet(ctx, T(ctx, "Billede eller link"), [["image", T(ctx, "Billede"), "image"], ["link", T(ctx, "Link"), "link"]], (k) => pick(ctx, k));
}
function popover(ctx, items, run) {
  const root = noteRoot(ctx);
  const box = root?.querySelector(".pn-slash");
  if (!box) return;
  box.innerHTML = items.map(([k, l, ic]) => `<button data-slash="${k}">${svg(ic)}<span>${esc(l)}</span></button>`).join("");
  box.hidden = false;
  box.classList.add("pop");
  box._run = run;
  const kb = root.querySelector(".pn-kb");
  if (kb && !kb.hidden) {
    // right over the bar, wherever the bar is (it follows the keyboard)
    box.classList.add("fixed");
    const top = parseFloat(kb.style.top) || kb.getBoundingClientRect().top;
    box.style.bottom = "auto";
    box.style.top = `${Math.max(8, Math.round(top - box.offsetHeight - 8))}px`;
  }
}
function closeSlash(root) {
  const box = root?.querySelector(".pn-slash");
  if (!box || box.hidden) return;
  box.hidden = true;
  box.classList.remove("pop", "fixed");
  box._run = null;
  box.innerHTML = "";
}
function slashMenu(ctx, el) {
  const root = noteRoot(ctx);
  const box = root?.querySelector(".pn-slash");
  if (!box) return;
  const q = norm(getText(el).slice(1));
  const hits = SLASH.filter(([k, l, words]) => !q || norm(T(ctx, l)).startsWith(q) || words.some((w) => w.startsWith(q))).slice(0, 8);
  if (!hits.length) return closeSlash(root);
  box.innerHTML = hits.map(([k, l]) => `<button data-slash="${k}">${svg(BLOCKS[k]?.[1] || "aa")}<span>${esc(T(ctx, l))}</span></button>`).join("");
  box.hidden = false;
  box.classList.remove("fixed");
  box.classList.add("pop");
  const r = el.getBoundingClientRect(), rr = root.getBoundingClientRect();
  box.style.bottom = "";
  box.style.top = `${r.bottom - rr.top + 6}px`;
  box._run = (k) => {
    el.textContent = "";
    DIRTY.add(el.dataset.line);
    sendLine(ctx, el, { now: true });
    pick(ctx, k);
  };
}

/* ---------------------------------------------------------------- pictures and links */
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = bad;
      i.src = url;
    });
    const max = 1600, s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    cv.getContext("2d").drawImage(img, 0, 0, w, h);
    const blob = await new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.85));
    return { blob: blob || file, ratio: w && h ? +(w / h).toFixed(3) : null };
  } finally {
    URL.revokeObjectURL(url);
  }
}
function pickImage(ctx) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.style.display = "none";
  ctx.root.appendChild(input);
  input.addEventListener("change", async () => {
    const f = input.files?.[0];
    input.remove();
    if (!f) return;
    ctx.toast(T(ctx, "Billedet lægges ind …"));
    try {
      const { blob, ratio } = await shrink(f);
      const res = await ctx.hass.fetchWithAuth("/api/hverdagsro/planner/image", { method: "POST", body: blob, headers: { "Content-Type": blob.type || "image/jpeg" } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || res.status);
      const { id } = await res.json();
      IMAGES[id] = URL.createObjectURL(blob);
      insertAt(ctx, "image", { image: { id, caption: "", ratio } });
    } catch (err) {
      ctx.toast(T(ctx, "Billedet kom ikke med: {e}", { e: err?.message || err }));
    }
  });
  input.click();
}
async function linkCard(ctx, url) {
  try {
    const c = await ctx.ws("planner/link", { url });
    return { url, title: c?.title || "", site: c?.site || "" };
  } catch (err) {
    let host = "";
    try {
      host = new URL(url).hostname.replace(/^www\./, "");
    } catch (e) {
      host = "";
    }
    return { url, title: "", site: host };
  }
}
function linkSheet(ctx) {
  const s = ctx.sheet(`<form class="pn-sh"><h2>${esc(T(ctx, "Link"))}</h2><label class="pn-fl"><span>${esc(T(ctx, "Webadresse"))}</span><input name="url" type="url" inputmode="url" placeholder="https://" required></label><div class="sheet-actions"><button class="btn">${esc(T(ctx, "Indsæt"))}</button></div></form>`);
  s.el.querySelector("input").focus();
  s.el.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    let url = clean(new FormData(e.target).get("url"));
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    s.close();
    insertAt(ctx, "link", { link: await linkCard(ctx, url) });
  });
}

/* ---------------------------------------------------------------- products while typing */
let MR_ENTRY;
async function mr(ctx, type, data = {}) {
  if (MR_ENTRY === undefined) {
    try {
      MR_ENTRY = (await ctx.hass.callWS({ type: "middagsro/state" }))?.entry_id || null;
    } catch (err) {
      MR_ENTRY = null;
    }
  }
  return ctx.hass.callWS({ type, ...(MR_ENTRY ? { entry_id: MR_ENTRY } : {}), ...data });
}
/* The shop's products for a word. Answers that come late for an older word are thrown away. */
export async function searchProducts(ctx, q) {
  q = norm(q);
  if (q.length < 2 || !hasMr(ctx)) return [];
  if (PRODUCTS.q[q]) return PRODUCTS.q[q];
  try {
    const found = await mr(ctx, "middagsro/search", { query: q });
    PRODUCTS.q[q] = (Array.isArray(found) ? found : found?.results || []).map((h) => ({ ...h, offer: h.is_advertised || h.is_campaign }));
  } catch (err) {
    PRODUCTS.q[q] = [];
  }
  return PRODUCTS.q[q];
}
const shortName = prodOf;
function fillChooser(ctx) {
  const box = noteRoot(ctx)?.querySelector("[data-pch]");
  if (!box) return;
  const p = plan(ctx, box.dataset.plan);
  const b = (p?.blocks || []).find((x) => (x.items || []).some((i) => i.id === box.dataset.pch));
  const it = itm(b, box.dataset.pch);
  box.querySelector(".pn-pcs").innerHTML = productCards(ctx, PRODUCTS.q[box.dataset.q], it?.product);
}
let sugSeq = 0;
async function suggest(ctx, input) {
  const box = input.closest(".pn-blk")?.querySelector(`[data-sug]`);
  if (!box) return;
  const raw = input.value;
  const { text, qty } = parseShop(raw);
  const q = norm(text);
  const seq = ++sugSeq;
  if (q.length < 2) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  const add = `<button class="pn-sugtxt" data-sugtext="1">${svg("enter")}<span>${esc(T(ctx, "Tilføj »{t}« uden vare", { t: raw.trim() }))}</span></button>`;
  if (!hasMr(ctx)) return;
  box.hidden = false;
  if (!PRODUCTS.q[q]) box.innerHTML = `<div class="pn-sugbusy">${svg("search")}${esc(T(ctx, "Søger …"))}</div>${add}`;
  const hits = await searchProducts(ctx, q);
  if (seq !== sugSeq || !input.isConnected) return;
  box._hits = hits;
  box._qty = qty;
  box.innerHTML = `${fromLine(ctx, hits)}${hits
    .slice(0, 5)
    .map((h, n) => `<button class="pn-sugi" data-sugpick="${n}"><span class="pn-pic">${h.image ? `<img src="${esc(h.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<b>${esc(h.name.slice(0, 2).toUpperCase())}</b>`}</span><span class="pn-col"><b>${esc(h.name)}</b><small>${esc(h.underline || "")}</small></span>${h.offer ? `<span class="pn-offer">${esc(T(ctx, "Tilbud"))}</span>` : ""}<b>${h.price != null ? esc(String(h.price.toFixed(2)).replace(".", ",")) : ""}</b></button>`)
    .join("")}${add}`;
}
let placeSeq = 0;
async function places(ctx, input) {
  const box = input.closest(".pn-dto-w")?.querySelector("[data-dsug]");
  if (!box) return;
  const q = clean(input.value);
  const seq = ++placeSeq;
  if (q.length < 2) {
    box.hidden = true;
    return;
  }
  const zones = Object.values(ctx.hass.states)
    .filter((s) => s.entity_id.startsWith("zone.") && s.entity_id !== "zone.home" && norm(s.attributes.friendly_name || "").includes(norm(q)))
    .slice(0, 3)
    .map((s) => ({ name: s.attributes.friendly_name, sub: T(ctx, "Fra Home Assistant"), lat: s.attributes.latitude, lon: s.attributes.longitude, zone: true }));
  let found = [];
  try {
    found = await ctx.ws("planner/places", { q });
  } catch (err) {
    found = [];
  }
  if (seq !== placeSeq || !input.isConnected) return;
  const all = [...found.map((x) => ({ ...x, sub: [x.sub, x.km != null ? `${x.km} km` : ""].filter(Boolean).join(" · ") })), ...zones];
  box._hits = all;
  box.hidden = !all.length;
  box.innerHTML = `${found.length ? `<span class="pn-k">${esc(T(ctx, "Steder"))}</span>` : ""}${found.map((x, n) => placeRow(x, n)).join("")}${zones.length ? `<span class="pn-k">${esc(T(ctx, "Dine steder"))}</span>${zones.map((x, n) => placeRow(x, found.length + n)).join("")}` : ""}`;
}
const placeRow = (x, n) => `<button class="pn-sugi" data-place="${n}"><span class="pn-pic pl">${svg(x.zone ? "home" : "pin")}</span><span class="pn-col"><b>${esc(x.name)}</b><small>${esc(x.sub || "")}</small></span></button>`;
/* The route again with what changed (patch: to and dest, from, via): from home unless another start is chosen,
   through the stops on the way. Without a place to go yet, only what was chosen is kept. */
async function findRoute(ctx, pid, bid, patch = {}) {
  const b = blk(plan(ctx, pid), bid);
  if (!b) return;
  const d = { ...(b.drive || {}), ...patch };
  L.op(ctx, pid, [{ op: "block", block: { id: bid, drive: d } }], { now: true });
  if (!clean(d.to || "")) return;
  ctx.toast(T(ctx, "Finder ruten …"));
  const req = { to: d.to };
  if (d.dest) Object.assign(req, { lat: d.dest.lat, lon: d.dest.lon });
  if (d.from) req.from = { name: d.from.name || "", lat: d.from.lat, lon: d.from.lon };
  if ((d.via || []).length) req.via = d.via.map((v) => ({ name: v.name || "", lat: v.lat, lon: v.lon }));
  try {
    const r = await ctx.ws("planner/route", req);
    const cur = blk(plan(ctx, pid), bid);
    L.op(ctx, pid, [{ op: "block", block: { id: bid, drive: { ...(cur?.drive || {}), route: { ...r, to: r.to || d.to, at: new Date().toISOString().slice(0, 16) } } } }], { now: true });
  } catch (err) {
    ctx.toast(err?.message || T(ctx, "Ruten kunne ikke findes"));
  }
}
/* A place chosen in one of Kørsel's fields: where to, from, or a stop on the way. */
function placePicked(ctx, input, h, typed) {
  const pid = input.dataset.plan, bid = input.dataset.pnDto, role = input.dataset.role || "to";
  const b = blk(plan(ctx, pid), bid);
  if (!b) return;
  const pt = h && h.lat != null && h.lon != null ? { name: h.name, lat: +h.lat, lon: +h.lon } : null;
  if (role === "from") {
    if (!pt && clean(typed || "")) return ctx.toast(T(ctx, "Vælg et sted på listen"));
    return findRoute(ctx, pid, bid, { from: pt });
  }
  if (role === "via") {
    if (!pt) return ctx.toast(T(ctx, "Vælg et sted på listen"));
    input.value = "";
    return findRoute(ctx, pid, bid, { via: [...(b.drive?.via || []), pt].slice(0, 8) });
  }
  if (pt) return findRoute(ctx, pid, bid, { to: pt.name, dest: pt });
  if (clean(typed || "")) findRoute(ctx, pid, bid, { to: clean(typed), dest: null });
}

/* ---------------------------------------------------------------- adding from a block's field */
export async function addFromField(ctx, pid, bid, raw, extra = {}) {
  const p = plan(ctx, pid), b = blk(p, bid);
  if (!b || !clean(raw)) return false;
  let fields;
  if (b.type === "shop") fields = parseShop(raw);
  else if (b.type === "bring") fields = parseBring(ctx, raw);
  else if (b.type === "todo") fields = parseTodo(ctx, raw);
  else if (b.type === "time") fields = parseTime(raw);
  else if (b.type === "budget") fields = parseBudget(raw);
  else if (b.type === "counts") {
    const m = clean(raw).match(/^(.+?)[:\s]+(\d+)$/);
    fields = m ? { text: m[1], value: m[2] } : { text: clean(raw), value: "" };
  } else fields = { text: clean(raw) };
  if (!fields.text) return false;
  const it = item({ ...fields, ...extra });
  const known = PLR(ctx).products || {};
  if (b.type === "shop" && !it.product && known[norm(it.text)]) it.product = known[norm(it.text)];
  L.op(ctx, pid, [{ op: "item", block: bid, item: it }]);
  return true;
}
async function addTask(ctx, pid, dayId, raw) {
  const p = plan(ctx, pid);
  if (!p) return;
  let b = (p.blocks || []).find((x) => x.type === "todo" && (x.day || "") === dayId);
  const ops = [];
  if (!b) {
    b = blank("todo", dayId || null);
    const last = [...(p.blocks || [])].reverse().find((x) => (x.day || "") === dayId);
    ops.push({ op: "block", block: b, after: last?.id ?? null });
  }
  const x = parseTodo(ctx, raw);
  if (!x.text) return;
  ops.push({ op: "item", block: b.id, item: item(x) });
  L.op(ctx, pid, ops);
}

/* ---------------------------------------------------------------- pasting a note */
function pasteNote(ctx, el, text) {
  const info = lineInfo(el);
  const p = plan(ctx, info.pid);
  if (!p) return;
  const parsed = parseNote(ctx, `x\n${text}`);
  const b = blk(p, info.blk);
  let after = info.kind === "ptitle" ? "" : b?.id || null;
  const day = b?.day || null;
  const ops = [];
  for (const d of parsed.days) ops.push({ op: "day", day: d });
  const known = PLR(ctx).products || {};
  for (const nb of parsed.blocks) {
    if (!nb.day && day) nb.day = day;
    if (nb.type === "shop") for (const i of nb.items) if (!i.product && known[norm(i.text)]) i.product = known[norm(i.text)];
    ops.push({ op: "block", block: nb, after });
    after = nb.id;
  }
  if (info.kind === "text" && !getText(el).trim()) ops.push({ op: "block_del", id: info.blk });
  L.op(ctx, p.id, ops);
  ctx.toast(T(ctx, "Noten er sat ind"));
}

/* ---------------------------------------------------------------- moving and swiping lines */
let DRAG = null; // a line being moved by its handle: { id, move, end }
function startDrag(ctx, e, handleEl) {
  const rowEl = handleEl.closest(".pn-row");
  const list = rowEl?.parentElement;
  if (!rowEl || !list) return;
  e.preventDefault();
  const bid = rowEl.dataset.blk;
  const rows = () => [...list.querySelectorAll(`:scope > .pn-row[data-blk="${CSS.escape(bid)}"]`)];
  const y0 = e.clientY;
  rowEl.classList.add("lift");
  if (typeof e.pointerId === "number") {
    try {
      handleEl.setPointerCapture?.(e.pointerId);
    } catch (err) {
      /* not capturable */
    }
  }
  let target = null;
  const move = (ev) => {
    const dy = ev.clientY - y0;
    rowEl.style.transform = `translateY(${dy}px)`;
    const mid = rowEl.getBoundingClientRect().top + rowEl.offsetHeight / 2;
    target = null;
    for (const r of rows()) {
      if (r === rowEl) continue;
      const rr = r.getBoundingClientRect();
      if (mid < rr.top + rr.height / 2) {
        target = r;
        break;
      }
    }
    for (const r of rows()) r.classList.toggle("drop-before", r === target);
    if (!target) list.classList.add("drop-end");
    else list.classList.remove("drop-end");
  };
  const end = () => {
    DRAG = null;
    rowEl.classList.remove("lift");
    rowEl.style.transform = "";
    list.classList.remove("drop-end");
    for (const r of rows()) r.classList.remove("drop-before");
    const all = rows().filter((r) => r !== rowEl);
    const idx = target ? all.indexOf(target) : all.length;
    const prev = idx > 0 ? all[idx - 1] : null;
    const pid = rowEl.closest("[data-plan]")?.dataset.plan || noteRoot(ctx)?.dataset.plan;
    const p = plan(ctx, pid), b = blk(p, bid);
    if (!b) return;
    const iid = rowEl.dataset.item;
    const ops = [{ op: "item_move", block: bid, id: iid, after: prev ? prev.dataset.item : "" }];
    if (b.type === "time") {
      // a time plan is in time order: the line gets a time between its new neighbours
      const it = itm(b, iid);
      const pv = prev ? itm(b, prev.dataset.item) : null, nx = target ? itm(b, target.dataset.item) : null;
      const a = hmToMin(pv?.time), c = hmToMin(nx?.time);
      let t = a != null && c != null ? Math.round((a + c) / 2 / 5) * 5 : a != null ? a + 15 : c != null ? c - 15 : hmToMin(it?.time);
      if (t != null) ops.push({ op: "item", block: bid, item: { id: iid, time: minToHm(t), offset: pv?.offset ?? nx?.offset ?? it.offset ?? 0 } });
    }
    L.op(ctx, pid, ops);
  };
  DRAG = { id: e.pointerId, move, end };
}
/* ---------------------------------------------------------------- swipe and hold on a line (like Påmindelser)
   Left: Slet (all the way deletes at once). Right: Færdig / Jeg tager den (all the way does it at once).
   Hold: a sheet with Ret, Dupliker, Flyt op, Flyt ned, Flyt til en anden dag, Slet. A swipe may start anywhere on the
   line, also on a name or a chip; the tap that ends it is not a tap. */
let SW = null;
let NOCLICK = 0; // a swipe or a hold just ended: the click that follows is swallowed
let HELD = null; // the finger whose hold opened the sheet
const OPEN = 88, HOLD_MS = 480;
function closeSwipes(except) {
  for (const r of noteRoot(CTX)?.querySelectorAll(".pn-row.pn-ol, .pn-row.pn-or") || []) if (r !== except) r.classList.remove("pn-ol", "pn-or");
}
function swipeStart(e) {
  const rowEl = e.target.closest?.(".pn-row");
  if (!rowEl || !rowEl.closest(".pn-note")) return closeSwipes();
  if (e.target.closest(".pn-swdel, .pn-swok")) return;
  closeSwipes(rowEl);
  if (e.button > 0 || e.target.closest(".pn-dh, input, textarea, a")) return;
  const del = !!rowEl.querySelector(".pn-swdel"), ok = !!rowEl.querySelector(".pn-swok");
  if (!del && !ok) return;
  SW = { row: rowEl, x: e.clientX, y: e.clientY, on: false, id: e.pointerId, del, ok, lp: 0 };
  // hold: not while writing in this very line (there a hold moves the caret)
  const a = CTX?.root.activeElement;
  if (del && !(a && rowEl.contains(a) && a.isContentEditable)) {
    const me = SW;
    SW.lp = setTimeout(() => {
      if (SW !== me || me.on) return;
      SW = null;
      HELD = me.id;
      NOCLICK = performance.now();
      getSelection()?.removeAllRanges();
      navigator.vibrate?.(12);
      rowEl.classList.add("pn-hold");
      // the held line is no place to write for a moment, so iPhone does not select a word under the finger
      const eds = [...rowEl.querySelectorAll('[contenteditable="true"]')];
      for (const x of eds) x.setAttribute("contenteditable", "false");
      setTimeout(() => {
        rowEl.classList.remove("pn-hold");
        for (const x of eds) if (x.isConnected) x.setAttribute("contenteditable", "true");
      }, 700);
      rowMenu(CTX, rowEl);
    }, HOLD_MS);
  }
}
const swBase = (r) => (r.classList.contains("pn-ol") ? -OPEN : r.classList.contains("pn-or") ? OPEN : 0);
function swipeMove(e) {
  if (!SW || e.pointerId !== SW.id) return;
  const dx = e.clientX - SW.x, dy = e.clientY - SW.y;
  if (!SW.on) {
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clearTimeout(SW.lp);
    if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      SW.on = true;
      SW.row.classList.add("pn-swiping");
    } else if (Math.abs(dy) > 12) {
      SW = null;
      return;
    } else return;
  }
  e.preventDefault();
  const w = SW.row.offsetWidth || 320;
  const v = Math.min(SW.ok ? w : 0, Math.max(SW.del ? -w : 0, swBase(SW.row) + dx));
  SW.v = v;
  SW.row.classList.toggle("pn-sl", v < 0);
  SW.row.classList.toggle("pn-sr", v > 0);
  SW.row.style.setProperty("--sx", `${v}px`);
}
function swipeEnd(e) {
  if (!SW) return;
  clearTimeout(SW.lp);
  const r = SW.row, on = SW.on, v = SW.v ?? 0;
  SW = null;
  if (!on) return;
  NOCLICK = performance.now();
  const w = r.offsetWidth || 320;
  r.classList.remove("pn-swiping", "pn-sl", "pn-sr", "pn-ol", "pn-or");
  r.style.removeProperty("--sx");
  if (e.type === "pointercancel") return;
  if (v < -w * 0.55) return rowDelete(CTX, r);
  if (v > w * 0.55) return rowOk(CTX, r);
  if (v < -50) r.classList.add("pn-ol");
  else if (v > 50) r.classList.add("pn-or");
}
function rowRefs(ctx, r) {
  const p = plan(ctx, r.dataset.plan), b = blk(p, r.dataset.blk), it = itm(b, r.dataset.item);
  return it ? { p, b, it } : null;
}
function rowDelete(ctx, r) {
  const x = rowRefs(ctx, r);
  if (x) L.op(ctx, x.p.id, [{ op: "item_del", block: x.b.id, id: x.it.id }]);
}
/* Færdig / Ikke færdig, or (Hvem tager hvad) Jeg tager den / Ikke mig. */
function rowOk(ctx, r) {
  closeSwipes();
  const x = rowRefs(ctx, r);
  if (!x) return;
  if (r.querySelector(".pn-cb")) return L.check(ctx, x.p.id, x.it.id, !x.it.done);
  const me = myId(ctx);
  if (x.b.type !== "bring" || !me) return;
  const who = x.it.who || [];
  const mine = who.some((w) => memberOf(ctx, w)?.id === me);
  L.op(ctx, x.p.id, [{ op: "item", block: x.b.id, item: { id: x.it.id, who: mine ? who.filter((w) => memberOf(ctx, w)?.id !== me) : [...who, me] } }]);
}
function rowMenu(ctx, r) {
  const x = rowRefs(ctx, r);
  if (!x) return;
  const { p, b, it } = x;
  const list = b.items || [];
  const k = list.findIndex((i) => i.id === it.id);
  const days = (p.days || []).filter((d) => d.id !== b.day);
  const line = r.querySelector(".pn-ed[contenteditable]");
  const s = ctx.sheet(`<div class="pn-sh"><h2>${esc(it.text || T(ctx, "Linjen"))}</h2><div class="pn-more">
    ${line ? `<button data-a="edit">${svg("edit")}${esc(T(ctx, "Ret"))}</button>` : ""}
    <button data-a="dup">${svg("copy")}${esc(T(ctx, "Dupliker"))}</button>
    <button data-a="up"${k <= 0 ? " disabled" : ""}>${svg("up")}${esc(T(ctx, "Flyt op"))}</button>
    <button data-a="down"${k >= list.length - 1 ? " disabled" : ""}>${svg("down")}${esc(T(ctx, "Flyt ned"))}</button>
    ${days.length ? `<button data-a="day">${svg("cal")}${esc(T(ctx, "Flyt til en anden dag"))}</button>` : ""}
    <button data-a="del" class="danger">${svg("trash")}${esc(T(ctx, "Slet"))}</button></div></div>`);
  s.el.addEventListener("click", (e) => {
    const a = e.target.closest("[data-a]:not([disabled])")?.dataset.a;
    if (!a) return;
    s.close();
    if (a === "edit") {
      const el = noteRoot(ctx)?.querySelector(`[data-line="${CSS.escape(it.id)}"]`);
      if (el) {
        el.focus();
        caretEnd(el);
      }
    } else if (a === "dup") {
      const { id, ...rest } = it;
      L.op(ctx, p.id, [{ op: "item", block: b.id, item: { ...rest, id: nid("i"), done: false }, after: id }]);
    } else if (a === "up") L.op(ctx, p.id, [{ op: "item_move", block: b.id, id: it.id, after: k >= 2 ? list[k - 2].id : "" }]);
    else if (a === "down") L.op(ctx, p.id, [{ op: "item_move", block: b.id, id: it.id, after: list[k + 1].id }]);
    else if (a === "del") L.op(ctx, p.id, [{ op: "item_del", block: b.id, id: it.id }]);
    else if (a === "day") daySheet(ctx, p, b, it, days);
  });
}
/* Flyt til en anden dag: into the same kind of list on that day (made if the day has none). */
function daySheet(ctx, p, b, it, days) {
  const s = ctx.sheet(`<div class="pn-sh"><h2>${esc(T(ctx, "Flyt til"))}</h2><div class="pn-more">${days.map((d) => `<button data-d="${esc(d.id)}">${svg("cal")}${esc(d.name || T(ctx, "Dag"))}</button>`).join("")}</div></div>`);
  s.el.addEventListener("click", (e) => {
    const d = e.target.closest("[data-d]")?.dataset.d;
    if (!d) return;
    s.close();
    const ops = [];
    let to = (p.blocks || []).find((x) => x.type === b.type && x.day === d);
    if (!to) {
      to = blank(b.type, d, b.title ? { title: b.title } : {});
      const last = [...(p.blocks || [])].reverse().find((x) => x.day === d);
      ops.push({ op: "block", block: to, after: last?.id ?? null });
    }
    ops.push({ op: "item_move", block: b.id, id: it.id, to: to.id, after: null });
    L.op(ctx, p.id, ops);
    ctx.toast(T(ctx, "Flyttet til {d}", { d: days.find((x) => x.id === d)?.name || T(ctx, "dagen") }));
  });
}

/* ---------------------------------------------------------------- the share sheet (Del) */
export function shareSheet(ctx, pid) {
  const p = plan(ctx, pid);
  if (!p) return;
  const me = myId(ctx);
  const owner = ownerOf(ctx, p);
  const may = canShare(ctx, p);
  const people = ctx.members().filter((m) => m.id !== (owner || me));
  const chosen = new Set(owner ? p.shared || [] : []);
  let family = !owner;
  const draw = () => `<div class="pn-sh pn-share"><h2>${esc(T(ctx, "Del »{t}«", { t: p.title || T(ctx, "planen") }))}</h2>
    <span class="pn-k">${esc(T(ctx, "I Hverdagsro"))}</span>
    ${may ? `<div class="pn-seg big"><button data-who="fam" aria-pressed="${family}"${ctx.isParent ? "" : " disabled"}>${svg("home")}${esc(T(ctx, "Hele familien"))}</button><button data-who="own" aria-pressed="${!family}"${me ? "" : " disabled"}>${svg("lock")}${esc(T(ctx, "Kun dem jeg vælger"))}</button></div>
      ${family ? `<p class="t-sub">${esc(T(ctx, "Alle i familien ser planen. Far og mor kan rette, alle kan sætte kryds."))}</p>` : `<div class="pn-whopick">${people.map((m) => `<button type="button" data-m="${esc(m.id)}" aria-pressed="${chosen.has(m.id)}">${ctx.avatar(m.id, "xs")}${esc(m.name.split(" ")[0])}</button>`).join("")}</div><p class="t-sub">${esc(chosen.size ? T(ctx, "De får en besked nu, og når der ændres noget.") : T(ctx, "Kun du ser planen."))}</p>`}
      <button class="btn pn-use" data-save>${esc(T(ctx, "Gem"))}</button>` : `<p class="t-sub">${esc(owner ? T(ctx, "{n} har delt planen med dig.", { n: ctx.member(owner)?.name.split(" ")[0] || "" }) : T(ctx, "Familiens plan. Far eller mor bestemmer, hvem der ser den."))}</p>`}
    <span class="pn-k">${esc(T(ctx, "Ud af Hverdagsro"))}</span>
    <div class="pn-more">
      <button data-out="share">${svg("share")}${esc(T(ctx, "Del som note"))}</button>
      <button data-out="copy">${svg("copy")}${esc(T(ctx, "Kopiér som tekst"))}</button>
      <button data-out="print">${svg("note")}${esc(T(ctx, "Udskriv eller gem som PDF"))}</button>
    </div></div>`;
  const s = ctx.sheet(draw());
  const redraw = () => (s.el.innerHTML = draw());
  s.el.addEventListener("click", async (e) => {
    const w = e.target.closest("[data-who]")?.dataset.who;
    if (w) {
      family = w === "fam";
      return redraw();
    }
    const m = e.target.closest("[data-m]")?.dataset.m;
    if (m) {
      if (chosen.has(m)) chosen.delete(m);
      else chosen.add(m);
      return redraw();
    }
    if (e.target.closest("[data-save]")) {
      s.close();
      const set = family ? { owner: null, shared: [] } : { owner: owner || me, shared: [...chosen] };
      L.op(ctx, pid, [{ op: "plan", set }], { now: true });
      return ctx.toast(family ? T(ctx, "Hele familien ser planen") : chosen.size ? T(ctx, "Planen er delt") : T(ctx, "Kun du ser planen"));
    }
    const out = e.target.closest("[data-out]")?.dataset.out;
    if (out) {
      s.close();
      shareOut(ctx, p, null, out);
    }
  });
}
export async function shareOut(ctx, p, block, how) {
  const text = planText(ctx, p, block);
  const title = block ? `${p.title} · ${block.title || T(ctx, BLOCKS[block.type]?.[0] || "")}` : p.title;
  if (how === "share" && navigator.share) {
    try {
      await navigator.share({ title, text });
      return;
    } catch (err) {
      if (err?.name === "AbortError") return;
    }
  }
  if (how === "print") {
    const w = window.open("", "_blank");
    if (w) {
      w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:15px/1.5 -apple-system,system-ui,sans-serif;max-width:680px;margin:32px auto;padding:0 16px;white-space:pre-wrap}</style><body>${esc(text)}</body>`);
      w.document.close();
      w.focus();
      setTimeout(() => w.print(), 300);
      return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    ctx.toast(T(ctx, "Kopieret – sæt det ind i Noter eller en besked"));
  } catch (err) {
    ctx.toast(T(ctx, "Kunne ikke kopiere"));
  }
}

/* ---------------------------------------------------------------- listening */
export function initNote(ctx) {
  CTX = ctx;
  const root = ctx.root;
  L.setRemoteHook((c, pid, what) => {
    if (c.view === "plan") return c.render(true);
    if (what === "presence") return;
    c.render();
  });
  const inNote = (el) => el?.closest?.(".pn-note");
  root.addEventListener("focusin", (e) => {
    const el = e.target;
    if (!inNote(el)) return;
    const line = el.closest?.("[data-line]");
    const kb = inNote(el).querySelector(".pn-kb");
    if (line && line.isContentEditable) {
      guardLine(line);
      CUR = lineInfo(line);
      L.presence(ctx, CUR.pid, CUR.line);
      if (kb) {
        syncBar(ctx);
        followBar(inNote(el));
      }
    } else if (el.matches?.("input")) {
      const pid = inNote(el).dataset.plan;
      L.presence(ctx, pid, el.closest("[data-block]")?.dataset.block || null);
    }
  });
  root.addEventListener("focusout", (e) => {
    const el = e.target;
    if (!inNote(el)) return;
    if (el.matches?.("[data-line]") && el.isContentEditable) {
      unguardLine(el, true);
      commitLine(ctx, el);
    }
    setTimeout(() => {
      const a = ctx.root.activeElement;
      const note = noteRoot(ctx);
      if (!note?.querySelector(".pn-kb:hover")) syncBar(ctx);
      setTimeout(() => syncBar(ctx), 200);
      if (!note || !note.contains(a) || !a?.matches?.("[data-line], input")) {
        if (!note || !note.contains(a)) {
          L.presence(ctx, note?.dataset.plan || null, null);
          closeSlash(note);
          L.flush(ctx);
        }
      }
    }, 120);
  });
  root.addEventListener("input", (e) => {
    const el = e.target;
    if (!inNote(el)) return;
    if (el.matches?.("[data-line]") && el.isContentEditable) {
      if (!e.isComposing) getText(el) === "" ? guardLine(el) : unguardLine(el);
      const id = el.dataset.line;
      DIRTY.add(id);
      clearTimeout(TYPING[id]);
      TYPING[id] = setTimeout(() => sendLine(ctx, el), 400);
      if (el.dataset.kind === "text" && getText(el).startsWith("/")) slashMenu(ctx, el);
      else closeSlash(inNote(el));
      // the shop line open for choosing: the products follow the words
      if (el.dataset.kind === "item" && UI.exp === id) {
        clearTimeout(el._pq);
        el._pq = setTimeout(async () => {
          const q = norm(getText(el));
          const box = inNote(el)?.querySelector("[data-pch]");
          if (!box) return;
          box.dataset.q = q;
          await searchProducts(ctx, q);
          if (box.dataset.q === q) fillChooser(ctx);
        }, 300);
      }
      return;
    }
    if (el.matches?.("input[data-pn-add][data-shop]")) {
      clearTimeout(el._t);
      el._t = setTimeout(() => suggest(ctx, el), 250);
    } else if (el.matches?.("input[data-pn-add][data-budget]")) {
      const prev = inNote(el).querySelector(`[data-bprev="${CSS.escape(el.dataset.pnAdd)}"]`);
      const x = parseBudget(el.value);
      if (prev) prev.innerHTML = el.value.trim() && x.price != null ? `${svg("enter")}<span>${esc(x.text)} · ${esc(T(ctx, UNITS_T[x.unit]))}${x.opt ? ` · ${esc(T(ctx, "valgfri"))}` : ""} · <b>${esc(String(x.price).replace(".", ","))} kr</b></span>` : "";
    } else if (el.matches?.("input[data-pn-dto]")) {
      clearTimeout(el._t);
      el._t = setTimeout(() => places(ctx, el), 300);
    }
  });
  // Enter: the "/" menu's first choice, or a new line (from keydown when the browser sends it – a key press lets
  // iPhone move the keyboard – else from beforeinput)
  const doEnter = (el, offset) => {
    const box = inNote(el).querySelector(".pn-slash");
    if (box && !box.hidden && box._run) {
      const first = box.querySelector("[data-slash]")?.dataset.slash;
      if (first) {
        const run = box._run;
        closeSlash(inNote(el));
        return run(first);
      }
    }
    splitLine(ctx, el, offset);
  };
  root.addEventListener(
    "beforeinput",
    (e) => {
      const el = e.target?.closest?.("[data-line]");
      if (!el || !el.isContentEditable || !inNote(el)) return;
      const t = e.inputType;
      if (t === "insertParagraph" || (t === "insertLineBreak" && !(el.dataset.kind === "text" && SHIFT))) {
        e.preventDefault();
        const r = e.getTargetRanges?.()[0];
        doEnter(el, r ? caretOffset(el, r) : getText(el).length);
      } else if (t === "deleteContentBackward") {
        const r = e.getTargetRanges?.()[0];
        const off = r ? caretOffset(el, r) : null;
        const empty = !getText(el).length;
        const collapsedAtStart = r && r.collapsed !== false && off === 0 && r.startOffset === r.endOffset;
        // at the very start (the range is the character before, so an empty range or an empty line)
        if (empty || (r && r.endOffset === 0 && caretOffset(el, { startContainer: r.endContainer, startOffset: r.endOffset }) === 0) || collapsedAtStart) {
          if (backspace(ctx, el)) e.preventDefault();
        }
      }
    },
    true
  );
  let SHIFT = false;
  root.addEventListener(
    "keydown",
    (e) => {
      SHIFT = e.shiftKey;
      const el = e.target;
      if (!inNote(el)) return;
      // Fortryd / Gendan: ⌘Z / Ctrl+Z, ⇧⌘Z / Ctrl+Y
      const k = e.key?.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && !e.altKey && (k === "z" || k === "y")) {
        e.preventDefault();
        return doHistory(ctx, k === "y" || e.shiftKey ? "redo" : "undo");
      }
      // 0.73.2: Enter on a line is handled at the key press itself
      if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229 && el.matches?.("[data-line]") && el.isContentEditable && !(e.shiftKey && el.dataset.kind === "text")) {
        e.preventDefault();
        const r = rangeIn(el);
        if (r && !r.collapsed) r.deleteContents();
        return doEnter(el, r ? offsetIn(el, r.startContainer, r.startOffset) : getText(el).length);
      }
      // 0.73.1: Backspace at the very start of a line: iPhone sends no beforeinput when there is nothing to delete
      if (e.key === "Backspace" && !e.isComposing && !e.shiftKey && el.matches?.("[data-line]") && el.isContentEditable) {
        // 0.73.4: an empty line always (after a tap on an empty line iPhone may give no caret we can read)
        const r = getText(el).length ? rangeIn(el) : null;
        if ((!getText(el).length || (r && r.collapsed && offsetIn(el, r.startContainer, r.startOffset) === 0)) && backspace(ctx, el)) {
          e.preventDefault();
          return;
        }
      }
      if (e.key === "Enter" && !e.isComposing && el.matches?.("input[data-kb-link]")) {
        e.preventDefault();
        return barAct(ctx, "link-ok");
      }
      if (e.key === "Escape" && el.matches?.("input[data-kb-link]")) {
        e.preventDefault();
        return linkDone(ctx, undefined);
      }
      // the block's fields: Enter adds
      if (e.key === "Enter" && !e.isComposing && el.matches?.("input[data-pn-add]")) {
        e.preventDefault();
        const v = el.value;
        if (!clean(v)) return;
        el.value = "";
        const sug = inNote(el).querySelector(`[data-sug="${CSS.escape(el.dataset.pnAdd)}"]`);
        if (sug) {
          sug.hidden = true;
          sug.innerHTML = "";
        }
        const prev = inNote(el).querySelector(`[data-bprev="${CSS.escape(el.dataset.pnAdd)}"]`);
        if (prev) prev.innerHTML = "";
        addFromField(ctx, el.dataset.plan, el.dataset.pnAdd, v, el.dataset.list ? { list: el.dataset.list } : {});
        requestAnimationFrame(() => noteRoot(ctx)?.querySelector(`input[data-pn-add="${CSS.escape(el.dataset.pnAdd)}"]`)?.focus());
        return;
      }
      if (e.key === "Enter" && !e.isComposing && el.matches?.("input[data-pn-task]")) {
        e.preventDefault();
        const v = el.value;
        if (!clean(v)) return;
        el.value = "";
        addTask(ctx, el.dataset.plan, el.dataset.pnTask, v);
        requestAnimationFrame(() => noteRoot(ctx)?.querySelector(`input[data-pn-task="${CSS.escape(el.dataset.pnTask)}"]`)?.focus());
        return;
      }
      if (e.key === "Enter" && !e.isComposing && el.matches?.("input[data-pn-dto]")) {
        e.preventDefault();
        const box = el.closest(".pn-dto-w")?.querySelector("[data-dsug]");
        const first = clean(el.value) ? box?._hits?.[0] : null;
        if (box) box.hidden = true;
        placePicked(ctx, el, first, el.value);
        el.blur();
        return;
      }
      if (e.key === "Escape") {
        closeSlash(inNote(el));
        if (UI.exp && inNote(el)) {
          UI.exp = null;
          ctx.render(true);
        }
      }
    },
    true
  );
  root.addEventListener(
    "paste",
    (e) => {
      const el = e.target?.closest?.("[data-line]");
      if (!el || !el.isContentEditable || !inNote(el)) return;
      const text = e.clipboardData?.getData("text/plain") || "";
      if (!text) return;
      e.preventDefault();
      if (/^https?:\/\/\S+$/.test(text.trim()) && el.dataset.kind === "text" && !getText(el).trim()) {
        linkCard(ctx, text.trim()).then((link) => {
          const info = lineInfo(el);
          L.op(ctx, info.pid, [{ op: "block", block: { id: info.blk, type: "link", text: "", link } }]);
        });
        return;
      }
      if (text.includes("\n") && ["text", "item", "ptitle"].includes(el.dataset.kind)) return pasteNote(ctx, el, text);
      document.execCommand?.("insertText", false, text.replace(/\s*\n\s*/g, " "));
    },
    true
  );
  // 0.73.2: iPhone moves the focus (and drops the caret and the chosen words) at the mousedown it sends after a tap:
  // the bar's buttons keep the line
  root.addEventListener(
    "mousedown",
    (e) => {
      if (e.target.closest?.(".pn-kb button, .pn-slash button")) e.preventDefault();
    },
    true
  );
  // the toolbar keeps the line in focus
  root.addEventListener(
    "pointerdown",
    (e) => {
      if (e.target.closest?.(".pn-kb button, .pn-slash button, .pn-hist, .pn-bh .pn-mini")) e.preventDefault();
      if (e.pointerType === "touch") return; // a finger goes by its touch events below
      const h = e.target.closest?.(".pn-dh");
      if (h && inNote(h)) return startDrag(ctx, e, h);
      if (inNote(e.target)) swipeStart(e);
    },
    true
  );
  const pMove = (e) => {
    if (e.pointerType === "touch") return;
    if (DRAG && DRAG.id === e.pointerId) DRAG.move(e);
    else swipeMove(e);
  };
  const pEnd = (e) => {
    if (e.pointerType === "touch") return;
    if (DRAG && DRAG.id === e.pointerId) DRAG.end(e);
    else swipeEnd(e);
  };
  root.addEventListener("pointermove", pMove, { capture: true, passive: false });
  root.addEventListener("pointerup", pEnd, true);
  root.addEventListener("pointercancel", pEnd, true);
  /* Fingers: in the Home Assistant app the page takes a finger's pointer events (pointercancel) before a swipe, a
     hold or a handle gets them – the same as the record player's knob (0.63.8) – so a finger is followed by its touch
     events. */
  const asPointer = (e, t, type) => ({
    type,
    target: e.target,
    clientX: t.clientX,
    clientY: t.clientY,
    pointerId: `t${t.identifier}`,
    pointerType: "touch",
    button: 0,
    preventDefault: () => e.cancelable && e.preventDefault(),
  });
  root.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1) return;
      const t = e.changedTouches[0], f = asPointer(e, t, "pointerdown");
      const h = e.target.closest?.(".pn-dh");
      if (h && inNote(h)) return startDrag(ctx, f, h);
      if (inNote(e.target)) swipeStart(f);
    },
    { capture: true, passive: false }
  );
  const ours = (e) => [...e.changedTouches].find((t) => (DRAG && DRAG.id === `t${t.identifier}`) || (SW && SW.id === `t${t.identifier}`) || HELD === `t${t.identifier}`);
  root.addEventListener(
    "touchmove",
    (e) => {
      const t = ours(e);
      if (!t || HELD === `t${t.identifier}`) return;
      const f = asPointer(e, t, "pointermove");
      if (DRAG && DRAG.id === f.pointerId) {
        f.preventDefault();
        DRAG.move(f);
      } else swipeMove(f);
    },
    { capture: true, passive: false }
  );
  const tEnd = (e) => {
    const t = ours(e);
    if (!t) return;
    const f = asPointer(e, t, e.type === "touchcancel" ? "pointercancel" : "pointerup");
    if (HELD === f.pointerId) {
      HELD = null;
      return f.preventDefault(); // the hold opened the sheet: no tap on the line too
    }
    if (DRAG && DRAG.id === f.pointerId) DRAG.end(f);
    else {
      const swiped = SW?.on;
      swipeEnd(f);
      if (swiped) f.preventDefault(); // no tap after a swipe
    }
  };
  root.addEventListener("touchend", tEnd, true);
  root.addEventListener("touchcancel", tEnd, true);
  root.addEventListener(
    "click",
    (e) => {
      if (!inNote(e.target)) return;
      if (performance.now() - NOCLICK < 400) {
        NOCLICK = 0;
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      const sw = e.target.closest(".pn-swok");
      if (sw) {
        e.stopImmediatePropagation();
        rowOk(ctx, sw.closest(".pn-row"));
      }
    },
    true
  );
  root.addEventListener("click", (e) => {
    const note = inNote(e.target);
    if (!note) return;
    const hb = e.target.closest("[data-hist]");
    if (hb) return doHistory(ctx, hb.dataset.hist);
    const kbBtn = e.target.closest(".pn-kb [data-kb]");
    if (kbBtn) {
      const k = kbBtn.dataset.kb;
      if (k === "ok") return ctx.root.activeElement?.blur?.();
      if (barAct(ctx, k)) return;
      if (k === "aa" || k === "insert") return insertSheet(ctx, k);
      if (k === "check") return convert(ctx, "list");
      if (k === "lists") return listPop(ctx);
      if (k === "table") return insertAt(ctx, "table");
      if (k === "clip") return clipPop(ctx);
      return;
    }
    const sl = e.target.closest(".pn-slash [data-slash]");
    if (sl) {
      const box = note.querySelector(".pn-slash");
      const run = box._run;
      closeSlash(note);
      return run?.(sl.dataset.slash);
    }
    const sp = e.target.closest("[data-sugpick]");
    if (sp) {
      const box = sp.closest("[data-sug]");
      const h = box._hits?.[+sp.dataset.sugpick];
      const input = box.parentElement.querySelector("input[data-pn-add]");
      if (!h || !input) return;
      const bid = box.dataset.sug, pid = input.dataset.plan;
      const words = parseShop(input.value).text;
      input.value = "";
      box.hidden = true;
      box.innerHTML = "";
      addFromField(ctx, pid, bid, words || h.name, { product: shortName(h), qty: box._qty || 1 });
      if (words) L.commit(ctx, (n) => (n.products[norm(words)] = shortName(h)));
      requestAnimationFrame(() => noteRoot(ctx)?.querySelector(`input[data-pn-add="${CSS.escape(bid)}"]`)?.focus());
      return;
    }
    const st = e.target.closest("[data-sugtext]");
    if (st) {
      const box = st.closest("[data-sug]");
      const input = box.parentElement.querySelector("input[data-pn-add]");
      const v = input.value;
      input.value = "";
      box.hidden = true;
      addFromField(ctx, input.dataset.plan, box.dataset.sug, v);
      return;
    }
    const pl = e.target.closest("[data-place]");
    if (pl) {
      const box = pl.closest("[data-dsug]");
      const h = box._hits?.[+pl.dataset.place];
      const input = box.parentElement.querySelector("input[data-pn-dto]");
      box.hidden = true;
      if (h && input) {
        input.value = h.name;
        placePicked(ctx, input, h, h.name);
      }
      return;
    }
    const vx = e.target.closest("[data-pn-viadel]");
    if (vx) {
      const b = blk(plan(ctx, vx.dataset.plan), vx.dataset.id);
      const via = [...(b?.drive?.via || [])];
      via.splice(+vx.dataset.pnViadel, 1);
      return findRoute(ctx, vx.dataset.plan, vx.dataset.id, { via });
    }
    const rr = e.target.closest("[data-pn-reroute]");
    if (rr) return findRoute(ctx, rr.dataset.plan, rr.dataset.pnReroute, {});
    const pc = e.target.closest("[data-pick]");
    if (pc) {
      const box = pc.closest("[data-pch]");
      const h = PRODUCTS.q[box.dataset.q]?.[+pc.dataset.pick];
      const p = plan(ctx, box.dataset.plan);
      const b = (p?.blocks || []).find((x) => (x.items || []).some((i) => i.id === box.dataset.pch));
      const it = itm(b, box.dataset.pch);
      if (!h || !it) return;
      const remember = box.querySelector("[data-pn-remember]")?.checked;
      UI.exp = null;
      L.op(ctx, p.id, [{ op: "item", block: b.id, item: { id: it.id, product: shortName(h) } }]);
      if (remember && it.text) L.commit(ctx, (n) => (n.products[norm(it.text)] = shortName(h)));
      return;
    }
    // 0.72.0: the product chooser closes with a tap outside it and its line (and with Luk or Esc)
    if (UI.exp && !e.target.closest(`[data-pch], .pn-row[data-item="${CSS.escape(UI.exp)}"], [data-act="pn-pexp"], [data-act="pn-punset"]`)) {
      UI.exp = null;
      ctx.render(true);
    }
    if (!e.target.closest(".pn-row")) closeSwipes();
    if (!e.target.closest(".pn-slash, .pn-kb, [data-line]")) closeSlash(note);
    if (!e.target.closest(".pn-sug, input[data-pn-add], input[data-pn-dto]")) for (const s of note.querySelectorAll(".pn-sug")) s.hidden = true;
  });
  root.addEventListener("change", (e) => {
    const el = e.target;
    if (!inNote(el)) return;
    if (el.matches("input[data-pn-val]")) {
      L.op(ctx, el.dataset.plan, [{ op: "item", block: el.dataset.blk, item: { id: el.dataset.pnVal, value: clean(el.value).slice(0, 40) } }]);
    } else if (el.matches("input[data-pn-time]")) {
      timeChange(ctx, el.dataset.plan, el.dataset.pnTime, el.value || null);
    } else if (el.matches("input[data-pn-shift]")) UI.shift = el.checked;
    else if (el.matches("input[data-pn-budget]")) {
      const p = plan(ctx, el.dataset.plan), b = blk(p, el.dataset.blk);
      const v = money(el.value);
      L.op(ctx, p.id, [{ op: "block", block: { id: b.id, budget: { ...(b.budget || {}), [el.dataset.pnBudget]: v } } }]);
    } else if (el.matches("input[data-pn-price]")) {
      const p = plan(ctx, el.dataset.plan);
      L.op(ctx, p.id, [{ op: "item", block: el.dataset.blk, item: { id: el.dataset.pnPrice, price: money(el.value) } }]);
    } else if (el.matches("input[data-pn-drive]")) {
      const p = plan(ctx, el.dataset.plan), b = blk(p, el.dataset.id);
      L.op(ctx, p.id, [{ op: "block", block: { id: b.id, drive: { ...(b.drive || {}), [el.dataset.pnDrive]: el.value || null } } }]);
    } else if (el.matches("input[data-pn-charge]")) {
      const p = plan(ctx, el.dataset.plan), b = blk(p, el.dataset.pnCharge);
      L.op(ctx, p.id, [{ op: "block", block: { id: b.id, drive: { ...(b.drive || {}), charge: el.checked } } }]);
    } else if (el.matches("input[data-pn-round]")) {
      const p = plan(ctx, el.dataset.plan), b = blk(p, el.dataset.pnRound);
      L.op(ctx, p.id, [{ op: "block", block: { id: b.id, drive: { ...(b.drive || {}), round: el.checked } } }]);
    } else if (el.matches("input[data-pn-dto][data-role=from]") && !clean(el.value)) {
      // the start emptied: from home again
      const b = blk(plan(ctx, el.dataset.plan), el.dataset.pnDto);
      if (b?.drive?.from) findRoute(ctx, el.dataset.plan, el.dataset.pnDto, { from: null });
    }
  });
  document.addEventListener("selectionchange", () => {
    if (noteRoot(ctx)) syncBar(ctx);
  });
  L.setHistoryHook(() => syncHistory(ctx));
  const vv = window.visualViewport;
  if (vv) {
    const re = () => placeBar(noteRoot(ctx));
    vv.addEventListener("resize", re);
    vv.addEventListener("scroll", re);
    window.addEventListener("scroll", re, { passive: true });
    vv.addEventListener("resize", () => syncBar(ctx));
  }
}
const UNITS_T = { total: "i alt", person: "pr. person", day: "pr. dag", person_day: "pr. person pr. dag" };

/* A time changed: the line moves, and with "Ryk de næste" the later lines move as much. */
export function timeChange(ctx, pid, iid, to, offset = undefined) {
  const p = plan(ctx, pid);
  const b = (p?.blocks || []).find((x) => (x.items || []).some((i) => i.id === iid));
  const it = itm(b, iid);
  if (!it) return;
  const ops = [{ op: "item", block: b.id, item: { id: iid, time: to, ...(offset !== undefined ? { offset } : {}) } }];
  const a = hmToMin(it.time), c = hmToMin(to);
  if (UI.shift && a != null && c != null && offset === undefined && c !== a) {
    const d = c - a;
    for (const x of b.items) if (x.id !== iid && (x.offset || 0) === (it.offset || 0) && hmToMin(x.time) != null && hmToMin(x.time) > a) ops.push({ op: "item", block: b.id, item: { id: x.id, time: minToHm(hmToMin(x.time) + d) } });
  }
  L.op(ctx, pid, ops);
}

export const noteView = {
  module: "lists",
  keep: true,
  title: (ctx) => planOf(ctx, parsePath(ctx).pid)?.title || ctx.t("Plan"),
  render: (ctx) => planView(ctx),
  update: (ctx) => updatePlan(ctx),
  after: (ctx) => after(ctx),
};
export { insertSheet, CUR };
