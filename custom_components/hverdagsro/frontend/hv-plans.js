/* Hverdagsro – Planlæggeren (0.68.0, design round 12).
   A plan is a document like a note in iOS Notes: a title, days (juleaften, julefrokost, nytår – each may be an event in
   the calendar) and blocks. Text blocks (overskrift, underoverskrift, brødtekst) and smart blocks:
     todo   Opgaver – with or without a person and a deadline; they show in Opgaver
     shop   Indkøb – things to buy, linked to real products from the shop (Middagsro's search), sent to the shopping list
     bring  Hvem tager hvad – a dish or a thing and who brings it ("Mangler en" when nobody does)
     time   Tidsplan – times of the day
     pack   Pakkeliste – one list per person (Fælles, Mad …)
     num    Nummereret liste (pakkelegsgaver 1–8), list (a plain checklist), counts (Voksne 10 · Børn 3)
     drive  Kørsel – the route, which car reaches, charging stops on the way and a charge at home in EV Planner
   Plans live in Hverdagsro's storage (section "planner"); grown-ups edit them, everybody may tick items off.

   Exports for other pages: homeCard (Hjem), tasksCard (Opgaver), shopLists / shopCard (Lister), quickRows (+ field). */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { own } from "./hv-text.js";
import { evCars, evDomain } from "./hv-energy.js";

const T = (ctx, s, v) => ctx.t(s, v);
const COLORS = ["#C2415F", "#1F9D74", "#7C5CFF", "#D98A0B", "#1E88C8", "#D1477A"];
const BLOCKS = {
  todo: ["Opgaver", "tasks", "#8C6CFF", "i Opgaver, med person og frist"],
  shop: ["Indkøb", "cart", "#3CCB83", "rigtige varer og pris"],
  bring: ["Hvem tager hvad", "people", "#FF8E70", "ret og person"],
  time: ["Tidsplan", "clock", "#4FB3FF", "tider på dagen"],
  pack: ["Pakkeliste", "bag", "#F6C243", "en liste pr. person"],
  drive: ["Kørsel", "car", "#4FB3FF", "rute, bil og ladestop"],
  num: ["Nummereret", "hash", "#C3B4FF", "fx pakkelegsgaver 1–8"],
  list: ["Tjekliste", "check", "#A9A3C4", "en almindelig liste"],
  counts: ["Tal", "chart", "#A9A3C4", "fx voksne og børn"],
};
const TEXTS = { h1: "Overskrift", h2: "Underoverskrift", p: "Brødtekst" };
const SMART = ["todo", "shop", "bring", "time", "pack", "drive", "num", "list", "counts"];

/* ---------------------------------------------------------------- small helpers */
const nid = (p = "x") => `${p}${Math.random().toString(36).slice(2, 10)}`;
const pad = (n) => String(n).padStart(2, "0");
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayOf = (iso) => (iso ? new Date(`${iso}T00:00:00`) : null);
const today0 = () => dayOf(isoDay(new Date()));
const daysTo = (iso) => (iso ? Math.round((dayOf(iso) - today0()) / 864e5) : null);
const kr = (v) => (v == null ? "" : Number(v).toFixed(2).replace(".", ","));
const clean = (s) => String(s ?? "").replace(/[\u200e\u200f\u200b\ufeff]/g, "").trim();
const norm = (s) => clean(s).toLowerCase();
const hasMr = (ctx) => (ctx.hass?.config?.components || []).includes("middagsro");

/* ---------------------------------------------------------------- the stored plans */
const PLR = (ctx) => ctx.data?.planner || { plans: [], products: {} };
export const allPlans = (ctx) => PLR(ctx).plans || [];
const planOf = (ctx, id) => allPlans(ctx).find((p) => p.id === id);
const lastDay = (p) => (p.days || []).map((d) => d.date).filter(Boolean).sort().pop() || null;
const firstDay = (p) => (p.days || []).map((d) => d.date).filter(Boolean).sort()[0] || null;
// Over: its last day was before yesterday. Archived by hand, or over: in Arkiv.
const isOver = (p) => {
  const last = lastDay(p);
  return !!last && daysTo(last) < -1;
};
const inArchive = (p) => p.kind === "plan" && (p.archived || isOver(p));
const activePlans = (ctx) => allPlans(ctx).filter((p) => p.kind !== "template" && !inArchive(p));

async function commit(ctx, mutate) {
  if (!ctx.isParent) return ctx.toast(T(ctx, "Det må kun far eller mor"));
  const next = JSON.parse(JSON.stringify(PLR(ctx)));
  next.plans = next.plans || [];
  next.products = next.products || {};
  mutate(next);
  await ctx.save("planner", next);
  ctx.render(true);
}
const findIn = (next, pid) => next.plans.find((p) => p.id === pid);
function blockOf(plan, bid) {
  return (plan?.blocks || []).find((b) => b.id === bid);
}
function itemOf(plan, iid) {
  for (const b of plan?.blocks || []) {
    const it = (b.items || []).find((i) => i.id === iid);
    if (it) return [b, it];
  }
  return [null, null];
}
const blank = (type, day = null, extra = {}) => ({ id: nid("b"), type, day, title: "", text: "", items: [], lists: [], drive: null, ...extra });
const item = (extra = {}) => ({ id: nid("i"), text: "", done: false, who: [], due: null, qty: 1, price: null, product: null, time: null, list: null, value: "", ...extra });

/* ---------------------------------------------------------------- people */
function memberByName(ctx, word) {
  const w = norm(word);
  if (w.length < 2) return null;
  return ctx.members().find((m) => norm(m.name) === w || norm(m.name).split(" ")[0] === w || (w.length >= 3 && norm(m.name).startsWith(w))) || null;
}
/* "Anna og Mads" → their member ids; "Mormor og morfar" → the text as it is. */
export function parseWho(ctx, text) {
  const t = clean(text).replace(/^\?+$/, "");
  if (!t) return [];
  const parts = t.split(/\s*(?:,|&|\+|\bog\b)\s*/i).filter(Boolean);
  const ids = parts.map((p) => memberByName(ctx, p)?.id);
  return ids.every(Boolean) ? [...new Set(ids)] : [(t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 60)];
}
// A member by id, or by name (a plan made elsewhere may name them)
const memberOf = (ctx, w) => ctx.member(w) || memberByName(ctx, w);
const whoName = (ctx, w) => memberOf(ctx, w)?.name || w;
function whoChips(ctx, who, missing = true) {
  if (!who?.length) return missing ? `<span class="pn-miss">${esc(T(ctx, "Mangler en"))}</span>` : "";
  return who
    .map((w) => {
      const m = memberOf(ctx, w);
      return m ? `<span class="pn-who">${ctx.avatar(m.id, "xs")}<b>${esc(m.name.split(" ")[0])}</b></span>` : `<span class="pn-who guest"><b>${esc(w)}</b></span>`;
    })
    .join("");
}

/* ---------------------------------------------------------------- reading what people write
   Dates: "i dag", "i morgen", a weekday, "23/12" or "23.12". Times: "kl 17", "17:30", "17.30". */
const WD = ["man", "tir", "ons", "tor", "fre", "lør", "søn"];
function takeDate(text) {
  let t = ` ${text} `, due = null;
  const now = today0();
  const set = (d) => (due = isoDay(d));
  t = t.replace(/\s(i dag|idag)\s/i, () => (set(now), " "));
  t = t.replace(/\s(i morgen|imorgen)\s/i, () => (set(new Date(now.getTime() + 864e5)), " "));
  t = t.replace(/\s(?:på |inden |senest )?(man|tir|ons|tor|fre|lør|søn)[a-zæøå]*\s/i, (m, w) => {
    const i = WD.indexOf(w.toLowerCase()), d = new Date(now);
    let add = (i - ((now.getDay() + 6) % 7) + 7) % 7;
    if (add === 0) add = 7;
    d.setDate(d.getDate() + add);
    set(d);
    return " ";
  });
  t = t.replace(/\s(?:d\.\s*|den\s+)?(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?\s/, (m, dd, mm, yy) => {
    const y = yy ? (yy.length === 2 ? 2000 + +yy : +yy) : now.getFullYear();
    let d = new Date(y, +mm - 1, +dd);
    if (!yy && d < now) d = new Date(y + 1, +mm - 1, +dd);
    if (+mm >= 1 && +mm <= 12 && +dd >= 1 && +dd <= 31) set(d);
    return " ";
  });
  return { text: t.trim(), due };
}
function takeTime(text) {
  const m = clean(text).match(/^(?:kl\.?\s*)?(\d{1,2})(?:[.:](\d{2}))?\s*:?\s+(.+)$/i);
  if (!m || +m[1] > 23) return null;
  return { time: `${pad(+m[1])}:${m[2] || "00"}`, text: clean(m[3]) };
}
/* Shopping: "fløde 2", "2 fløde", "Fløde 1 liter: 2x3,95 = 7,9", "Rødkål 4kr", "Fiskefilet 3x15". */
const NUM = "(\\d+(?:[.,]\\d+)?)";
export function parseShop(raw) {
  let t = clean(raw).replace(/\s*=.*$/, "").replace(/[,;:]\s*$/, "");
  let qty = 1, price = null;
  const toN = (s) => Number(String(s).replace(",", "."));
  let m = t.match(new RegExp(`^(.*?)[:\\s]+${NUM}\\s*[x×]\\s*${NUM}\\s*(?:kr\\.?|dkk)?$`, "i"));
  if (m) {
    const a = toN(m[2]), b = toN(m[3]);
    const aInt = Number.isInteger(a), bInt = Number.isInteger(b);
    if (aInt && (!bInt || a <= b)) [qty, price] = [a, b];
    else [qty, price] = [b, a];
    t = m[1];
  } else if ((m = t.match(new RegExp(`^(.*?)[:\\s]+${NUM}\\s*(?:kr\\.?|dkk)$`, "i")))) {
    price = toN(m[2]);
    t = m[1];
  } else if ((m = t.match(/^(\d{1,2})\s*(?:x|×|stk\.?)?\s+(.+)$/i))) {
    qty = +m[1];
    t = m[2];
  } else if ((m = t.match(/^(.+?)\s+(\d{1,2})\s*(?:x|×|stk\.?)?$/i))) {
    qty = +m[2];
    t = m[1];
  }
  t = clean(t).replace(/[:,]\s*$/, "");
  return { text: t.charAt(0).toUpperCase() + t.slice(1), qty: Math.max(1, Math.min(99, qty || 1)), price };
}
/* Who brings what: "Rejer: Mormor", "Mormor tager rejer", "rejer @mormor". */
function parseBring(ctx, raw) {
  const t = clean(raw);
  let m = t.match(/^(.+?)\s*:\s*(.*)$/);
  if (m) return { text: m[1], who: parseWho(ctx, m[2]) };
  m = t.match(/^(.+?)\s+(?:tager|tar|tager sig af|kommer med|medbringer)\s+(.+)$/i);
  if (m) return { text: m[2].charAt(0).toUpperCase() + m[2].slice(1), who: parseWho(ctx, m[1]) };
  m = t.match(/^(.+?)\s+@(\S+)$/);
  if (m) return { text: m[1], who: parseWho(ctx, m[2]) };
  return { text: t, who: [] };
}
/* A to-do: "gøre rent @Mads fre", "@Anna appelsinsauce". */
function parseTodo(ctx, raw) {
  let { text, due } = takeDate(raw);
  const who = [];
  text = text.replace(/@(\S+)/g, (m, n) => {
    const mm = memberByName(ctx, n);
    if (mm) who.push(mm.id);
    return mm ? "" : m;
  });
  text = clean(text.replace(/\s{2,}/g, " "));
  return { text: text.charAt(0).toUpperCase() + text.slice(1), who, due };
}
function parseFor(ctx, type, raw) {
  if (type === "shop") return parseShop(raw);
  if (type === "bring") return parseBring(ctx, raw);
  if (type === "todo") return parseTodo(ctx, raw);
  if (type === "time") return takeTime(raw) || { text: clean(raw), time: null };
  if (type === "counts") {
    const m = clean(raw).match(/^(.+?)[:\s]+(\d+)$/);
    return m ? { text: m[1], value: m[2] } : { text: clean(raw), value: "" };
  }
  return { text: clean(raw) };
}

/* ---------------------------------------------------------------- Indsæt fra Noter
   Turns a note into a plan: its first line is the title. A line on its own without a colon starts a day (Juleaften);
   a line ending in a colon starts a block in that day ("Indkøb juleaften:", "Drikkevarer:"). What follows decides the
   block: "- [ ]" lines are to-dos, things to buy (the heading says indkøb or handle) or a packing list (in a packing
   list plan); "Ret: person" lines are who brings what; "09:00: Frokost" a time plan; "1. …" a numbered list;
   "Voksne: 10" counts; the rest text. */
export function parseNote(ctx, raw) {
  const lines = String(raw || "").replace(/\r/g, "").split("\n").map((l) => l.replace(/[\u200e\u200f\u200b\ufeff]/g, "").replace(/\s+$/, ""));
  while (lines.length && !lines[0].trim()) lines.shift();
  const title = clean(lines.shift() || "") || T(ctx, "Ny plan");
  const packing = /pakke/i.test(title);
  const plan = { id: nid("p"), title, color: COLORS[0], kind: "plan", archived: false, created: isoDay(new Date()), days: [], blocks: [] };
  let day = null, head = null, cur = null, pack = null;
  const isCheck = (l) => /^\s*[-*•]\s*\[( |x|X)\]/.test(l);
  const isDash = (l) => /^\s*[-*•]\s+/.test(l);
  const isNum = (l) => /^\s*\d+[.)]\s*/.test(l);
  const isTime = (l) => /^\s*\d{1,2}[:.]\d{2}\s*:?\s+\S/.test(l);
  const isKey = (l) => /^[^:]{1,60}:\s*\S/.test(l.trim());
  const flush = () => {
    cur = null;
  };
  const start = (type, extra = {}) => {
    cur = blank(type, day, { title: head || "", ...extra });
    plan.blocks.push(cur);
    return cur;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], t = line.trim();
    if (!t) {
      flush();
      continue;
    }
    const next = (lines.slice(i + 1).find((l) => l.trim()) || "").trim();
    // A day: a short line of its own, without a colon, followed by content (not in a packing list).
    if (!packing && !t.endsWith(":") && !isCheck(t) && !isDash(t) && !isNum(t) && !isTime(t) && !isKey(t) && t.split(/\s+/).length <= 4 && next && (!lines[i - 1] || !lines[i - 1].trim())) {
      day = nid("d");
      plan.days.push({ id: day, name: t, date: null, from: null, to: null, place: "", cal: null, uid: null });
      head = null;
      flush();
      continue;
    }
    // A heading: a line ending in a colon.
    if (t.endsWith(":") && t.length <= 60) {
      head = t.slice(0, -1).trim();
      flush();
      if (packing) {
        if (!pack) {
          pack = blank("pack", null);
          plan.blocks.push(pack);
        }
        const lst = { id: nid("l"), name: head, member: memberByName(ctx, head)?.id || null };
        pack.lists.push(lst);
        cur = { packList: lst.id };
      }
      continue;
    }
    if (isCheck(t)) {
      const done = /\[(x|X)\]/.test(t);
      const text = clean(t.replace(/^\s*[-*•]\s*\[( |x|X)\]\s*/, "")).replace(/,\s*$/, "");
      if (cur?.packList) {
        pack.items.push(item({ text, done, list: cur.packList }));
        continue;
      }
      const shopping = /indk|handle|køb|shop/i.test(head || "");
      const type = shopping ? "shop" : /todo|to-do|opgave|huske/i.test(head || "") || !head ? "todo" : "list";
      if (!cur || cur.type !== type) start(type);
      cur.items.push(type === "shop" ? item({ ...parseShop(text), done }) : item({ text, done }));
      continue;
    }
    if (isTime(t)) {
      const m = t.match(/^(\d{1,2})[:.](\d{2})\s*:?\s+(.+)$/);
      if (!cur || cur.type !== "time") start("time");
      cur.items.push(item({ time: `${pad(+m[1])}:${m[2]}`, text: clean(m[3]) }));
      continue;
    }
    if (isNum(t)) {
      if (!cur || cur.type !== "num") start("num");
      cur.items.push(item({ text: clean(t.replace(/^\s*\d+[.)]\s*/, "")).replace(/^\?+$/, "") }));
      continue;
    }
    const body = isDash(t) ? t.replace(/^\s*[-*•]\s+/, "") : t;
    const kv = body.match(/^([^:]{1,60}):\s*(.*)$/);
    if (kv && /^\d+$/.test(kv[2].trim())) {
      if (!cur || cur.type !== "counts") start("counts");
      cur.items.push(item({ text: clean(kv[1]), value: kv[2].trim() }));
      continue;
    }
    if (kv && (kv[2].trim().length <= 40 || cur?.type === "bring")) {
      if (!cur || cur.type !== "bring") start("bring");
      cur.items.push(item({ text: clean(kv[1]), who: parseWho(ctx, kv[2]) }));
      continue;
    }
    // text
    if (cur && cur.type === "p") cur.text += `\n${body}`;
    else start("p", { text: body });
  }
  // "Todos" and the like are the block's own word: not repeated as its title.
  for (const b of plan.blocks) if (/^(todos?|to-?dos?|opgaver|indkøb.*|tidsplan)$/i.test(b.title) && b.title.split(" ").length === 1) b.title = "";
  return plan;
}

/* ---------------------------------------------------------------- counting */
function stats(plan) {
  const all = (type) => (plan.blocks || []).filter((b) => b.type === type).flatMap((b) => b.items || []);
  const todo = all("todo"), shop = all("shop"), bring = all("bring"), pack = all("pack");
  return {
    todo: [todo.filter((i) => i.done).length, todo.length],
    shop: [shop.filter((i) => i.done).length, shop.length],
    bring: [bring.filter((i) => i.who?.length).length, bring.length],
    pack: [pack.filter((i) => i.done).length, pack.length],
    missing: bring.filter((i) => !i.who?.length).length,
  };
}
const unitPrice = (i) => (i.product?.price != null ? i.product.price : i.price);
const lineSum = (i) => (unitPrice(i) != null ? unitPrice(i) * (i.qty || 1) : null);
function nextDay(plan) {
  const up = (plan.days || []).filter((d) => d.date && daysTo(d.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  return up[0] || null;
}
function dayLine(ctx, d) {
  if (!d) return "";
  const bits = [];
  if (d.date) {
    const n = daysTo(d.date);
    bits.push(n === 0 ? T(ctx, "I dag") : n === 1 ? T(ctx, "I morgen") : cap(ctx.fmt.day(dayOf(d.date))));
  }
  if (d.from) bits.push(d.to ? `${d.from.replace(":", ".")}–${d.to.replace(":", ".")}` : T(ctx, "kl. {t}", { t: d.from.replace(":", ".") }));
  if (d.place) bits.push(d.place);
  if (d.uid) bits.push(T(ctx, "i kalenderen"));
  return bits.join(" · ");
}
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const MON = ["JAN", "FEB", "MAR", "APR", "MAJ", "JUN", "JUL", "AUG", "SEP", "OKT", "NOV", "DEC"];
const dateTile = (d, color) => `<span class="pn-dt" style="--pc:${esc(color)}"><b>${d?.date ? dayOf(d.date).getDate() : "–"}</b><small>${d?.date ? MON[dayOf(d.date).getMonth()] : ""}</small></span>`;

/* ---------------------------------------------------------------- module state */
let TAB = "aktive"; // overview: aktive | skabeloner | arkiv
let EDIT = null; // the plan in Skriv mode
const OPEN = {}; // block id → the done items shown
const PACK = {}; // pack block id → the chosen list

/* ---------------------------------------------------------------- the overview (Planer) */
function planCard(ctx, p) {
  const s = stats(p), nd = nextDay(p), n = nd ? daysTo(nd.date) : null;
  const packOnly = !(p.days || []).length && s.pack[1];
  const eye = nd ? (n === 0 ? T(ctx, "I dag · {d}", { d: nd.name }) : n === 1 ? T(ctx, "I morgen · {d}", { d: nd.name }) : T(ctx, "Om {n} dage · {d}", { n, d: nd.name })) : packOnly ? T(ctx, "Pakkeliste") : T(ctx, "Plan");
  const chips = (p.days || []).map((d) => `<span class="pn-cchip">${esc(d.date ? `${dayOf(d.date).getDate()}/${dayOf(d.date).getMonth() + 1} ` : "")}${esc(d.name)}</span>`).join("");
  const tiles = [];
  if (s.todo[1]) tiles.push([`${s.todo[0]}/${s.todo[1]}`, T(ctx, "Opgaver")]);
  if (s.shop[1]) tiles.push([`${s.shop[0]}/${s.shop[1]}`, T(ctx, "Indkøbt")]);
  if (s.bring[1]) tiles.push([String(s.missing), T(ctx, "Mangler en")]);
  const nxt = (p.blocks || []).filter((b) => b.type === "todo").flatMap((b) => b.items).find((i) => !i.done && i.text);
  return `<button class="pn-card" style="--pc:${esc(p.color)}" data-go="plan:${esc(p.id)}">
    <span class="pn-ceye">${esc(eye)}</span><b class="pn-ctitle">${esc(p.title || T(ctx, "Uden navn"))}</b>
    ${chips ? `<span class="pn-cchips">${chips}</span>` : ""}
    ${packOnly ? `<span class="pn-bar"><i style="width:${s.pack[1] ? Math.round((s.pack[0] / s.pack[1]) * 100) : 0}%"></i></span><span class="pn-csub">${esc(T(ctx, "{a} af {b} pakket", { a: s.pack[0], b: s.pack[1] }))}</span>` : ""}
    ${tiles.length ? `<span class="pn-ctiles">${tiles.map(([v, l]) => `<span><b>${esc(v)}</b><small>${esc(l)}</small></span>`).join("")}</span>` : ""}
    ${nxt ? `<span class="pn-cnext">${svg("bell")}${esc(T(ctx, "Næste: {t}", { t: nxt.text }))}${nxt.who?.length ? ` · ${esc(whoName(ctx, nxt.who[0]))}` : ""}</span>` : ""}
  </button>`;
}
const pOverview = own("plans", (ctx) => {
  const plans = allPlans(ctx);
  const active = activePlans(ctx).sort((a, b) => (firstDay(a) || "9999").localeCompare(firstDay(b) || "9999"));
  const temps = [...plans.filter((p) => p.kind === "template"), ...STARTERS(ctx).filter((s) => !plans.some((p) => p.kind === "template" && p.title === s.title))];
  const arch = plans.filter(inArchive);
  const tabs = [["aktive", T(ctx, "I gang · {n}", { n: active.length })], ["skabeloner", T(ctx, "Skabeloner · {n}", { n: temps.length })], ["arkiv", T(ctx, "Arkiv")]];
  let body = "";
  if (TAB === "skabeloner") {
    body = `<div class="pn-grid">${temps
      .map(
        (t) => `<div class="pn-temp" style="--pc:${esc(t.color)}"><b>${esc(t.title)}</b><small>${esc(tempLine(ctx, t))}</small><span class="pn-tacts">${ctx.isParent ? `<button class="btn sm" data-act="pn-use" data-id="${esc(t.id)}">${esc(T(ctx, "Brug"))}</button>` : ""}${ctx.isParent && t.kind === "template" ? `<button class="btn soft sm" data-act="pn-open" data-id="${esc(t.id)}">${esc(T(ctx, "Ret"))}</button>` : ""}</span></div>`
      )
      .join("")}</div>`;
  } else if (TAB === "arkiv") {
    body = arch.length
      ? `<div class="pn-grid">${arch.map((p) => `<div class="pn-temp arch" style="--pc:${esc(p.color)}"><b>${esc(p.title)}</b><small>${esc(p.days?.length ? p.days.map((d) => d.name).join(" · ") : T(ctx, "Plan"))}</small><span class="pn-tacts"><button class="btn soft sm" data-go="plan:${esc(p.id)}">${esc(T(ctx, "Åbn"))}</button>${ctx.isParent ? `<button class="btn soft sm" data-act="pn-copy" data-id="${esc(p.id)}">${esc(T(ctx, "Kopiér"))}</button>` : ""}</span></div>`).join("")}</div>`
      : `<p class="t-sub pn-empty">${esc(T(ctx, "Overståede planer kommer her af sig selv."))}</p>`;
  } else {
    body = active.length ? `<div class="pn-grid">${active.map((p) => planCard(ctx, p)).join("")}</div>` : `<p class="t-sub pn-empty">${esc(T(ctx, "Ingen planer endnu. Start en herunder."))}</p>`;
  }
  const starts = ctx.isParent
    ? `<div class="pn-starts"><span class="pn-k">${esc(T(ctx, "Start en ny plan"))}</span><div class="pn-sgrid">
      <button data-act="pn-new" data-how="cal">${svg("cal")}${esc(T(ctx, "Fra kalenderen"))}</button>
      <button data-act="pn-new" data-how="temp">${svg("copy")}${esc(T(ctx, "Fra skabelon"))}</button>
      <button data-act="pn-new" data-how="note">${svg("note")}${esc(T(ctx, "Indsæt fra Noter"))}</button>
      <button data-act="pn-new" data-how="blank">${svg("plus")}${esc(T(ctx, "Tom plan"))}</button></div></div>`
    : "";
  return `<div class="pn">
    <div class="pn-tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-act="pn-tab" data-id="${k}" aria-selected="${TAB === k}">${esc(l)}</button>`).join("")}</div>
    ${body}${TAB === "aktive" ? starts : ""}
  </div>`;
});
function tempLine(ctx, t) {
  const kinds = [...new Set((t.blocks || []).filter((b) => BLOCKS[b.type]).map((b) => T(ctx, BLOCKS[b.type][0]).toLowerCase()))];
  return [t.days?.length ? T(ctx, "{n} dage", { n: t.days.length }) : "", kinds.slice(0, 3).join(", ")].filter(Boolean).join(" · ");
}

/* Starters: templates that come with Hverdagsro (generic, no family data). */
function STARTERS(ctx) {
  const m = ctx.members();
  return [
    {
      id: "s-ferie",
      kind: "starter",
      title: T(ctx, "Ferie med pakkeliste"),
      color: "#1F9D74",
      days: [],
      blocks: [
        { ...blank("pack"), lists: [{ id: "lf", name: T(ctx, "Fælles"), member: null }, { id: "lm", name: T(ctx, "Mad"), member: null }, ...m.map((x) => ({ id: `l${x.id}`.slice(0, 40), name: x.name.split(" ")[0], member: x.id }))], items: [T(ctx, "Opladere"), T(ctx, "Håndklæder"), T(ctx, "Snacks til bilen")].map((text) => item({ text, list: "lf" })) },
        blank("drive"),
        blank("todo", null, { items: [item({ text: T(ctx, "Tøm køleskabet") }), item({ text: T(ctx, "Tag affaldet") })] }),
      ],
    },
    {
      id: "s-fodselsdag",
      kind: "starter",
      title: T(ctx, "Fødselsdag"),
      color: "#D1477A",
      days: [{ id: "d1", name: T(ctx, "Fødselsdag"), date: null, from: null, to: null, place: "", cal: null, uid: null }],
      blocks: [blank("counts", "d1", { items: [item({ text: T(ctx, "Voksne"), value: "" }), item({ text: T(ctx, "Børn"), value: "" })] }), blank("time", "d1"), blank("bring", "d1"), blank("shop", "d1"), blank("todo", null, { items: [item({ text: T(ctx, "Invitationer") }), item({ text: T(ctx, "Gave") })] })],
    },
    {
      id: "s-julefrokost",
      kind: "starter",
      title: T(ctx, "Julefrokost"),
      color: "#C2415F",
      days: [{ id: "d1", name: T(ctx, "Julefrokost"), date: null, from: null, to: null, place: "", cal: null, uid: null }],
      blocks: [blank("counts", "d1", { items: [item({ text: T(ctx, "Voksne"), value: "" }), item({ text: T(ctx, "Børn"), value: "" })] }), blank("bring", "d1"), blank("shop", "d1"), blank("num", "d1", { title: T(ctx, "Pakkelegsgaver") })],
    },
  ];
}
/* A copy of a plan or template with new ids: ticks, dates and calendar links go (fresh = true), or are kept. */
function copyOf(p, fresh) {
  const dayIds = {};
  const days = (p.days || []).map((d) => {
    const id = nid("d");
    dayIds[d.id] = id;
    return { ...d, id, ...(fresh ? { date: null, cal: null, uid: null } : { cal: null, uid: null }) };
  });
  const blocks = (p.blocks || []).map((b) => {
    const listIds = {};
    const lists = (b.lists || []).map((l) => {
      const id = nid("l");
      listIds[l.id] = id;
      return { ...l, id };
    });
    return {
      ...JSON.parse(JSON.stringify(b)),
      id: nid("b"),
      day: b.day ? dayIds[b.day] || null : null,
      lists,
      items: (b.items || []).map((i) => ({ ...i, id: nid("i"), list: i.list ? listIds[i.list] || null : null, ...(fresh ? { done: false, due: null } : {}) })),
      drive: b.drive ? { ...b.drive, ...(fresh ? { date: null, back: null } : {}) } : null,
    };
  });
  return { id: nid("p"), title: p.title, color: p.color || COLORS[0], kind: "plan", archived: false, created: isoDay(new Date()), days, blocks };
}

/* ---------------------------------------------------------------- one plan */
function parsePath(ctx) {
  const [pid, dayId] = String(ctx.arg || "").split("/");
  return { pid, dayId: dayId || "" };
}
const pPlan = own("plans", (ctx) => {
  const { pid, dayId } = parsePath(ctx);
  const p = planOf(ctx, pid);
  if (!p) return `<section class="card"><p>${esc(T(ctx, "Planen findes ikke længere."))}</p><button class="btn" data-go="planer">${esc(T(ctx, "Til Planer"))}</button></section>`;
  const edit = EDIT === p.id && ctx.isParent;
  const s = stats(p);
  const days = [...(p.days || [])].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  const day = days.find((d) => d.id === dayId);
  const filter = day ? day.id : dayId === "opgaver" ? "opgaver" : "alt";
  const range = (() => {
    const f = firstDay(p), l = lastDay(p);
    if (!f) return days.length ? T(ctx, "{n} dage", { n: days.length }) : "";
    const a = dayOf(f), b = dayOf(l);
    const txt = f === l ? `${a.getDate()}. ${ctx.fmt.date(a, { month: "long" })}` : `${a.getDate()}.–${b.getDate()}. ${ctx.fmt.date(b, { month: "long" })}`;
    const inCal = days.filter((d) => d.uid).length;
    return [txt, days.length > 1 ? T(ctx, "{n} dage", { n: days.length }) : "", inCal ? T(ctx, "{n} i kalenderen", { n: inCal }) : ""].filter(Boolean).join(" · ");
  })();
  const bars = [
    s.todo[1] ? [T(ctx, "Opgaver {a}/{b}", { a: s.todo[0], b: s.todo[1] }), s.todo[0] / s.todo[1], "#8C6CFF"] : null,
    s.shop[1] ? [T(ctx, "Indkøbt {a}/{b}", { a: s.shop[0], b: s.shop[1] }), s.shop[0] / s.shop[1], "#3CCB83"] : null,
    s.bring[1] ? [T(ctx, "Hvem tager hvad {a}/{b}", { a: s.bring[0], b: s.bring[1] }), s.bring[0] / s.bring[1], "#F6C243"] : null,
    s.pack[1] ? [T(ctx, "Pakket {a}/{b}", { a: s.pack[0], b: s.pack[1] }), s.pack[0] / s.pack[1], "#3CCB83"] : null,
  ].filter(Boolean);
  const head = `<div class="pn-top"><button class="pn-ib" data-go="planer" aria-label="${esc(T(ctx, "Til Planer"))}">${svg("back")}</button><span class="pn-sp"></span>
    ${ctx.isParent ? `<button class="pn-ib${edit ? " on" : ""}" data-act="pn-edit" data-id="${esc(p.id)}" aria-pressed="${edit}" aria-label="${esc(T(ctx, "Skriv"))}">${svg("aa")}</button><button class="pn-ib" data-act="pn-more" data-id="${esc(p.id)}" aria-label="${esc(T(ctx, "Mere"))}">${svg("more")}</button>` : ""}</div>
    ${edit ? `<input class="pn-tin" data-pn-title="${esc(p.id)}" value="${esc(p.title)}" aria-label="${esc(T(ctx, "Planens navn"))}">` : `<h1 class="pn-title">${esc(p.title || T(ctx, "Uden navn"))}</h1>`}
    ${range ? `<div class="pn-range">${svg("cal")}<span>${esc(range)}</span></div>` : ""}
    ${p.kind === "template" ? `<div class="pn-tag">${esc(T(ctx, "Skabelon"))}</div>` : inArchive(p) ? `<div class="pn-tag">${esc(T(ctx, "Arkiveret"))}</div>` : ""}
    ${bars.length ? `<div class="pn-bars">${bars.map(([l, f, c]) => `<div><span class="pn-bar"><i style="width:${Math.round(f * 100)}%;background:${c}"></i></span><small>${esc(l)}</small></div>`).join("")}</div>` : ""}`;
  const hasTodo = (p.blocks || []).some((b) => b.type === "todo");
  const nav = days.length || hasTodo || ctx.isParent
    ? `<nav class="pn-nav" aria-label="${esc(T(ctx, "Planens dele"))}">
      <button data-go="plan:${esc(p.id)}" aria-current="${filter === "alt"}">${esc(T(ctx, "Alt"))}</button>
      ${hasTodo ? `<button data-go="plan:${esc(p.id)}/opgaver" aria-current="${filter === "opgaver"}">${esc(T(ctx, "Opgaver"))}</button>` : ""}
      ${days.map((d) => `<button data-go="plan:${esc(p.id)}/${esc(d.id)}" aria-current="${filter === d.id}">${esc(d.name || T(ctx, "Dag"))}</button>`).join("")}
      ${ctx.isParent ? `<button class="add" data-act="pn-day" data-id="${esc(p.id)}">${svg("plus")}${esc(T(ctx, "Dag"))}</button>` : ""}</nav>`
    : "";
  let body = "";
  if (filter === "opgaver") {
    body = (p.blocks || []).filter((b) => b.type === "todo").map((b) => blockHtml(ctx, p, b, edit, (p.days || []).find((d) => d.id === b.day))).join("");
  } else if (day) {
    body = `<section class="pn-dayhead" style="--pc:${esc(p.color)}">${dateTile(day, p.color)}<div><h2>${esc(day.name || T(ctx, "Dag"))}</h2><small>${esc(dayLine(ctx, day) || T(ctx, "Ingen dato"))}</small></div>${ctx.isParent ? `<button class="pn-ib" data-act="pn-day" data-id="${esc(p.id)}" data-day="${esc(day.id)}" aria-label="${esc(T(ctx, "Ret dagen"))}">${svg("edit")}</button>` : ""}</section>
      ${(p.blocks || []).filter((b) => b.day === day.id).map((b) => blockHtml(ctx, p, b, edit, day)).join("") || `<p class="t-sub pn-empty">${esc(T(ctx, "Tom dag. Tilføj en blok."))}</p>`}
      ${ctx.isParent ? addBar(ctx, p, day.id) : ""}`;
  } else {
    const general = (p.blocks || []).filter((b) => !b.day || !days.some((d) => d.id === b.day));
    body = `${general.map((b) => blockHtml(ctx, p, b, edit, null)).join("")}${ctx.isParent && (edit || !general.length) ? addBar(ctx, p, "") : ""}
      <div class="pn-days">${days.map((d) => dayCard(ctx, p, d)).join("")}</div>`;
  }
  return `<div class="pn pn-plan" style="--pc:${esc(p.color)}">${head}${nav}<div class="pn-body">${body}</div>${edit ? editBar(ctx, p, filter) : ""}</div>`;
});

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
  const prev = bl.find((b) => ["bring", "time", "shop", "todo"].includes(b.type) && (b.items || []).length);
  const rows = prev
    ? prev.items
        .filter((i) => !i.done)
        .slice(0, 5)
        .map((i) => `<div class="pn-prow"><span>${esc(prev.type === "time" ? `${(i.time || "").replace(":", ".")} ${i.text}` : i.text)}</span>${prev.type === "bring" ? `<span class="pn-whos">${whoChips(ctx, i.who)}</span>` : ""}</div>`)
        .join("")
    : "";
  return `<section class="pn-day" style="--pc:${esc(p.color)}"><button class="pn-dhead" data-go="plan:${esc(p.id)}/${esc(d.id)}">${dateTile(d, p.color)}<span><b>${esc(d.name || T(ctx, "Dag"))}</b><small>${esc([dayLine(ctx, d), sum.join(" · ")].filter(Boolean).join(" · ") || T(ctx, "Tom dag"))}</small></span>${svg("chev", "ic pn-chev")}</button>
    ${rows ? `<div class="pn-prev"><span class="pn-k">${esc(prev.title || T(ctx, BLOCKS[prev.type][0]))}</span>${rows}</div>` : ""}</section>`;
}

/* ---------------------------------------------------------------- blocks */
function blockHead(ctx, p, b, edit, right = "") {
  const name = b.title || T(ctx, BLOCKS[b.type]?.[0] || "");
  const ctl = edit ? blockCtl(ctx, p, b) : "";
  return `<div class="pn-bh">${edit ? `<input class="pn-btin" data-pn-btitle="${esc(b.id)}" data-plan="${esc(p.id)}" value="${esc(b.title)}" placeholder="${esc(T(ctx, BLOCKS[b.type]?.[0] || ""))}">` : `<h3>${esc(name)}</h3>`}<span class="pn-bhr">${right}${ctl}</span></div>`;
}
function blockCtl(ctx, p, b) {
  const a = (act, ic, label) => `<button class="pn-mini" data-act="${act}" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" aria-label="${esc(label)}">${svg(ic)}</button>`;
  return `<span class="pn-ctl">${a("pn-bup", "up", T(ctx, "Flyt op"))}${a("pn-bdown", "down", T(ctx, "Flyt ned"))}${a("pn-bdel", "trash", T(ctx, "Slet blokken"))}</span>`;
}
function addField(ctx, p, b, ph, extra = "") {
  if (!ctx.isParent) return "";
  return `<label class="pn-add">${svg("plus")}<input data-pn-add="${esc(b.id)}" data-plan="${esc(p.id)}" ${extra} placeholder="${esc(ph)}" aria-label="${esc(ph)}" enterkeyhint="done"></label>`;
}
const check = (p, i, kind = "") => `<button class="pn-cb${i.done ? " on" : ""}" data-act="pn-check" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" aria-pressed="${!!i.done}" aria-label="${esc(i.text)}${kind}">${i.done ? svg("check") : ""}</button>`;
function itemBtn(p, i, html, cls = "") {
  return `<button class="pn-it ${cls}" data-act="pn-item" data-plan="${esc(p.id)}" data-id="${esc(i.id)}">${html}</button>`;
}
function doneFold(ctx, p, b, done, render) {
  if (!done.length) return "";
  const open = OPEN[b.id];
  return `<button class="pn-fold" data-act="pn-fold" data-id="${esc(b.id)}" aria-expanded="${!!open}">${svg("check")}<span>${esc(T(ctx, "{n} klaret", { n: done.length }))}${open ? "" : ` · ${esc(done.slice(0, 3).map((i) => i.text).join(", "))}${done.length > 3 ? " …" : ""}`}</span>${svg(open ? "up" : "down")}</button>${open ? done.map(render).join("") : ""}`;
}

function blockHtml(ctx, p, b, edit, day) {
  const kind = b.type;
  const wrap = (inner, cls = "") => `<section class="pn-block pn-${kind} ${cls}" data-block="${esc(b.id)}">${inner}</section>`;
  if (TEXTS[kind]) {
    if (edit) return wrap(`<div class="pn-bh"><span class="pn-k">${esc(T(ctx, TEXTS[kind]))}</span><span class="pn-bhr">${blockCtl(ctx, p, b)}</span></div><textarea class="pn-ta pn-ta-${kind}" data-pn-text="${esc(b.id)}" data-plan="${esc(p.id)}" rows="${kind === "p" ? 3 : 1}">${esc(b.text)}</textarea>`, "edit");
    if (!b.text) return "";
    if (kind === "h1") return wrap(`<h2 class="pn-h1">${esc(b.text)}</h2>`);
    if (kind === "h2") return wrap(`<h3 class="pn-h2">${esc(b.text)}</h3>`);
    return wrap(`<p class="pn-p">${esc(b.text).replace(/\n/g, "<br>")}</p>`);
  }
  const items = b.items || [];
  if (kind === "todo" || kind === "list") {
    const row = (i) =>
      `<div class="pn-row${i.done ? " done" : ""}">${check(p, i)}${itemBtn(p, i, `<span class="pn-tx">${esc(i.text)}</span>`)}${i.due ? `<span class="pn-due${daysTo(i.due) <= 0 && !i.done ? " late" : ""}">${esc(dueText(ctx, i.due))}</span>` : ""}${kind === "todo" ? `<span class="pn-whos">${whoChips(ctx, i.who, false)}</span>` : ""}</div>`;
    const right = kind === "todo" && items.length ? `<span class="pn-hint">${svg("tasks")}${esc(T(ctx, "står i Opgaver"))}</span>` : "";
    return wrap(`${blockHead(ctx, p, b, edit, right)}${items.filter((i) => !i.done).map(row).join("")}${doneFold(ctx, p, b, items.filter((i) => i.done), row)}${addField(ctx, p, b, kind === "todo" ? T(ctx, "Ny opgave, fx »gøre rent @{name} fre«", { name: (ctx.parents()[0]?.name || "").split(" ")[0] }) : T(ctx, "Tilføj"))}`);
  }
  if (kind === "shop") {
    const open = items.filter((i) => !i.done), done = items.filter((i) => i.done);
    const sum = open.reduce((s, i) => s + (lineSum(i) || 0), 0);
    const linked = open.filter((i) => i.product).length;
    const row = (i) => {
      const pr = i.product;
      const pic = pr?.image ? `<img src="${esc(pr.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<b>${esc(i.text.slice(0, 2).toUpperCase())}</b>`;
      const sub = pr ? `<small class="pn-prod">${svg("tag")}${esc(pr.name)}${pr.price != null ? ` · ${kr(pr.price)} kr` : ""}</small>` : ctx.isParent && hasMr(ctx) ? `<small class="pn-pick">${esc(T(ctx, "Vælg vare ›"))}</small>` : i.price != null ? `<small>${esc(kr(i.price))} kr</small>` : "";
      const ls = lineSum(i);
      return `<div class="pn-row pn-srow${i.done ? " done" : ""}">${check(p, i)}<span class="pn-pic">${pic}</span>${itemBtn(p, i, `<span class="pn-tx">${esc(i.text)}</span>${sub}`, "col")}<span class="pn-qp"><b>${ls != null ? kr(ls) : ""}</b>${ctx.isParent && !i.done ? `<span class="pn-qty"><button data-act="pn-qty" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" data-d="-1" aria-label="${esc(T(ctx, "Færre"))}">−</button><i>${esc(String(i.qty || 1).replace(".", ","))}</i><button data-act="pn-qty" data-plan="${esc(p.id)}" data-id="${esc(i.id)}" data-d="1" aria-label="${esc(T(ctx, "Flere"))}">+</button></span>` : `<small>${esc(T(ctx, "{n} stk", { n: i.qty || 1 }))}</small>`}</span></div>`;
    };
    const right = `<span class="pn-sum"><b>${sum ? `${kr(sum)} kr` : ""}</b><small>${esc(T(ctx, "{a} tilbage · {b} købt", { a: open.length, b: done.length }))}</small></span>`;
    const send = ctx.isParent && open.length
      ? `<button class="pn-send" data-act="pn-send" data-plan="${esc(p.id)}" data-id="${esc(b.id)}">${svg("send")}<span>${esc(hasMr(ctx) ? T(ctx, "Til REMA-listen · {n} varer", { n: linked || open.length }) : T(ctx, "Til indkøbslisten · {n} varer", { n: open.length }))}</span>${hasMr(ctx) && open.length - linked ? `<small>${esc(T(ctx, "{n} mangler en vare", { n: open.length - linked }))}</small>` : ""}</button>`
      : "";
    return wrap(`${blockHead(ctx, p, b, edit, right)}${open.map(row).join("")}${doneFold(ctx, p, b, done, row)}${addField(ctx, p, b, T(ctx, "Tilføj vare, fx »fløde 2«"))}${send}`);
  }
  if (kind === "bring") {
    const miss = items.filter((i) => !i.who?.length).length;
    const row = (i) => `<div class="pn-row pn-brow">${itemBtn(p, i, `<span class="pn-tx">${esc(i.text)}</span><span class="pn-whos">${whoChips(ctx, i.who)}</span>`, "spread")}</div>`;
    return wrap(`${blockHead(ctx, p, b, edit, `<span class="pn-hint">${esc(miss ? T(ctx, "{n} af {m} mangler en", { n: miss, m: items.length }) : T(ctx, "{n} i alt", { n: items.length }))}</span>`)}${items.map(row).join("")}${addField(ctx, p, b, T(ctx, "Fx »Rejer: Mormor« eller »Mormor tager rejer«"))}`);
  }
  if (kind === "time") {
    const sorted = [...items].sort((a, c) => (a.time || "99").localeCompare(c.time || "99"));
    const isToday = day?.date && daysTo(day.date) === 0;
    const nowHM = `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
    const nextT = isToday ? sorted.find((i) => (i.time || "") >= nowHM) : null;
    const row = (i, k) => `<div class="pn-trow${nextT === i ? " now" : ""}"><b>${esc((i.time || "–").replace(":", "."))}</b><i class="pn-dot${k === sorted.length - 1 ? " last" : ""}"></i>${itemBtn(p, i, `<span class="pn-tx">${esc(i.text)}</span>`)}</div>`;
    return wrap(`${blockHead(ctx, p, b, edit)}<div class="pn-tl">${sorted.map(row).join("")}</div>${addField(ctx, p, b, T(ctx, "Fx »17.00 Spise«"))}`);
  }
  if (kind === "num") {
    const row = (i, k) => `<div class="pn-row pn-nrow"><b class="pn-n">${k + 1}.</b>${itemBtn(p, i, i.text ? `<span class="pn-tx">${esc(i.text)}</span>` : `<span class="pn-miss">${esc(T(ctx, "Mangler"))}</span>`)}</div>`;
    return wrap(`${blockHead(ctx, p, b, edit)}${items.map(row).join("")}${addField(ctx, p, b, T(ctx, "Tilføj"))}`);
  }
  if (kind === "counts") {
    return wrap(`${blockHead(ctx, p, b, edit)}<div class="pn-counts">${items.map((i) => itemBtn(p, i, `<b>${esc(i.value || "–")}</b><small>${esc(i.text)}</small>`, "pn-count")).join("")}</div>${addField(ctx, p, b, T(ctx, "Fx »Voksne 10«"))}`);
  }
  if (kind === "pack") return wrap(packHtml(ctx, p, b, edit));
  if (kind === "drive") return wrap(driveHtml(ctx, p, b, edit, day));
  return "";
}
function dueText(ctx, iso) {
  const n = daysTo(iso);
  if (n === 0) return T(ctx, "i dag");
  if (n === 1) return T(ctx, "i morgen");
  const d = dayOf(iso);
  return `${ctx.fmt.short(d)} ${d.getDate()}/${d.getMonth() + 1}`;
}

/* Pakkeliste: a ring per person (or Fælles, Mad), the chosen one's list. */
function packHtml(ctx, p, b, edit) {
  const lists = b.lists || [];
  const sel = lists.find((l) => l.id === PACK[b.id]) || lists[0];
  const ring = (l) => {
    const its = b.items.filter((i) => i.list === l.id), d = its.filter((i) => i.done).length, f = its.length ? d / its.length : 0;
    const C = 2 * Math.PI * 20, col = l.member ? ctx.color(l.member) : "#C3B4FF";
    return `<button class="pn-pt" data-act="pn-plist" data-id="${esc(b.id)}" data-list="${esc(l.id)}" aria-pressed="${sel?.id === l.id}" style="--lc:${esc(col)}"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" class="bg"/><circle cx="24" cy="24" r="20" class="fg" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 24 24)"/><text x="24" y="28.5">${esc((l.name || "?").charAt(0).toUpperCase())}</text></svg><b>${esc(l.name)}</b><small>${d}/${its.length}</small></button>`;
  };
  const mine = sel ? b.items.filter((i) => i.list === sel.id) : [];
  const row = (i) => `<div class="pn-row${i.done ? " done" : ""}">${check(p, i)}${itemBtn(p, i, `<span class="pn-tx">${esc(i.text)}</span>`)}</div>`;
  const all = b.items.length, packed = b.items.filter((i) => i.done).length;
  return `${blockHead(ctx, p, b, edit, `<span class="pn-hint">${esc(T(ctx, "{a} af {b} pakket", { a: packed, b: all }))}</span>`)}
    <div class="pn-pts">${lists.map(ring).join("")}${ctx.isParent ? `<button class="pn-pt add" data-act="pn-plistnew" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" aria-label="${esc(T(ctx, "Ny liste i pakkelisten"))}">${svg("plus")}<b>${esc(T(ctx, "Person"))}</b></button>` : ""}</div>
    ${sel ? `<div class="pn-plh"><h4>${esc(sel.name)}</h4><small>${esc(T(ctx, "{n} mangler", { n: mine.filter((i) => !i.done).length }))}</small></div>${mine.filter((i) => !i.done).map(row).join("")}${doneFold(ctx, p, { id: `${b.id}-${sel.id}` }, mine.filter((i) => i.done), row)}${addField(ctx, p, b, T(ctx, "Tilføj til {name}", { name: sel.name }), `data-list="${esc(sel.id)}"`)}` : `<p class="t-sub">${esc(T(ctx, "Tilføj en person eller en fælles liste."))}</p>`}`;
}

/* ---------------------------------------------------------------- Kørsel: route, car and charging stops */
const USE = () => {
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
    stops.push({ ...pick, arrive: Math.round(arrive), to: Math.round(to), minutes: Math.max(5, Math.ceil((((to - arrive) / 100) * capacity) / power * 60)) });
    pos = pick.km;
    level = to;
    left = left.filter((c) => c.km > pick.km);
  }
  const arriveEnd = level - (kmTotal - pos) * per;
  return { stops, arrive: Math.round(arriveEnd), ok: ok && arriveEnd >= RESERVE - 0.5 };
}
const hmToMin = (t) => (t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null);
const minToHm = (m) => `${pad(Math.floor(((m % 1440) + 1440) % 1440 / 60))}:${pad(((m % 60) + 60) % 60)}`;
const durTxt = (ctx, min) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? T(ctx, "{h} t {m} min", { h, m: pad(m) }) : T(ctx, "{m} min", { m });
};
function carsFor(ctx) {
  try {
    return evCars(ctx).filter((c) => c.soc != null);
  } catch (err) {
    return [];
  }
}
function driveCalc(ctx, dr, car, startSoc) {
  const r = dr.route;
  const cap = car?.capacity || 60;
  const out = planStops(r.km, r.chargers || [], cap, startSoc, USE());
  const stopMin = out.stops.reduce((s, x) => s + x.minutes + 5, 0);
  const total = r.minutes + stopMin;
  const back = planStops(r.km, (r.chargers || []).map((c) => ({ ...c, km: r.km - c.km })), cap, out.arrive, USE());
  return { out, back, total };
}
function driveHtml(ctx, p, b, edit, day) {
  const dr = b.drive || {};
  const r = dr.route;
  const parent = ctx.isParent;
  const form = parent
    ? `<div class="pn-dform"><label class="pn-fl wide"><span>${esc(T(ctx, "Hvorhen"))}</span><input data-pn-drive="to" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" value="${esc(dr.to || "")}" placeholder="${esc(T(ctx, "Fx Legoland"))}"></label>
      <label class="pn-fl"><span>${esc(T(ctx, "Dato"))}</span><input type="date" data-pn-drive="date" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" value="${esc(dr.date || day?.date || "")}"></label>
      <label class="pn-fl"><span>${esc(T(ctx, "Fremme kl."))}</span><input type="time" data-pn-drive="arrive" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" value="${esc(dr.arrive || "")}"></label>
      <button class="btn pn-route" data-act="pn-route" data-plan="${esc(p.id)}" data-id="${esc(b.id)}">${svg("route")}${esc(r ? T(ctx, "Find ruten igen") : T(ctx, "Find ruten"))}</button></div>`
    : "";
  const help = `<button class="pn-q" data-act="pn-drivehelp" aria-label="${esc(T(ctx, "Om kørsel"))}">?</button>`;
  if (!r) return `${blockHead(ctx, p, b, edit, help)}<p class="t-sub pn-dnote">${esc(T(ctx, "Ruten, hvilken bil der rækker, ladestop og opladning hjemme."))}</p>${form}`;
  const cars = carsFor(ctx);
  const car = cars.find((c) => c.key === dr.car) || cars[0] || null;
  const date = dr.date || day?.date || null;
  const soon = !date || daysTo(date) <= 0;
  // Before a trip some hours away the car can be charged at home to its target; on the day it starts where it is.
  const startOf = (c) => (soon ? c.soc : Math.max(c.soc, c.target || 80));
  const calc = car ? driveCalc(ctx, dr, car, startOf(car)) : driveCalc(ctx, dr, { capacity: 60 }, 80);
  const arriveMin = hmToMin(dr.arrive);
  const departMin = arriveMin != null ? arriveMin - calc.total - 10 : null;
  // the line, drawn in its own box
  const pts = r.line || [];
  const lat0 = pts.length ? pts.reduce((s, q) => s + q[1], 0) / pts.length : 56;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = pts.map((q) => q[0] * k), ys = pts.map((q) => -q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const W = 320, H = 150, padd = 16, sc = Math.min((W - 2 * padd) / Math.max(1e-6, x1 - x0), (H - 2 * padd) / Math.max(1e-6, y1 - y0));
  const X = (q) => padd + (q[0] * k - x0) * sc + (W - 2 * padd - (x1 - x0) * sc) / 2, Y = (q) => padd + (-q[1] - y0) * sc + (H - 2 * padd - (y1 - y0) * sc) / 2;
  const d = pts.map((q, i) => `${i ? "L" : "M"}${X(q).toFixed(1)} ${Y(q).toFixed(1)}`).join("");
  const stopDots = calc.out.stops.map((s) => `<circle cx="${X([s.lon, s.lat]).toFixed(1)}" cy="${Y([s.lon, s.lat]).toFixed(1)}" r="6" class="st"/>`).join("");
  const map = pts.length > 1 ? `<svg class="pn-map" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(T(ctx, "Ruten til {to}", { to: r.to }))}"><path d="${d}" class="bgl"/><path d="${d}" class="fgl"/>${stopDots}<circle cx="${X(pts[0]).toFixed(1)}" cy="${Y(pts[0]).toFixed(1)}" r="7" class="a"/><circle cx="${X(pts[pts.length - 1]).toFixed(1)}" cy="${Y(pts[pts.length - 1]).toFixed(1)}" r="7" class="b"/></svg>` : "";
  const stat = (v, l) => `<div><b>${esc(v)}</b><small>${esc(l)}</small></div>`;
  const carTile = (c) => {
    const x = driveCalc(ctx, dr, c, startOf(c));
    const line = x.out.stops.length ? T(ctx, "{n} ladestop · {m} min", { n: x.out.stops.length, m: x.out.stops.reduce((s, q) => s + q.minutes, 0) }) : T(ctx, "Fremme med ca. {p} %", { p: x.out.arrive });
    return `<button class="pn-car" data-act="pn-car" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" data-car="${esc(c.key)}" aria-pressed="${car?.key === c.key}"${parent ? "" : " disabled"}><b>${esc(c.name)}</b><span class="pn-bar"><i style="width:${Math.max(4, Math.min(100, x.out.stops.length ? 100 : x.out.arrive))}%;background:${x.out.ok ? (x.out.stops.length ? "#F6C243" : "#3CCB83") : "#FF8E70"}"></i></span><small>${esc(x.out.ok ? line : T(ctx, "Ingen lader inden for rækkevidde"))}</small></button>`;
  };
  const stopRow = (s) => `<div class="pn-stop">${svg("bolt")}<div><b>${esc(s.name)}</b><small>${esc([s.operator, T(ctx, "efter {km} km", { km: Math.round(s.km) }), `${s.kw} kW`].filter(Boolean).join(" · "))}</small></div><span><b>${s.arrive} → ${s.to} %</b><small>${esc(T(ctx, "ca. {m} min", { m: s.minutes }))}</small></span></div>`;
  const need = car ? Math.min(100, Math.max(car.target || 80, Math.round(RESERVE + (r.km * USE()) / (car.capacity || 60) + 8))) : null;
  const evOk = !!(car?.vehicleId && evDomain(ctx));
  const home = car && !soon
    ? `<section class="pn-charge">${svg("bolt")}<div><b>${esc(T(ctx, "Lad til {p} % inden afgang", { p: Math.min(need, calc.out.stops.length ? 90 : need) }))}</b><small>${esc(T(ctx, "{car} har {p} % nu", { car: car.name, p: car.soc }))}</small></div>${parent && evOk && departMin != null && date ? `<button class="btn sm" data-act="pn-evtrip" data-plan="${esc(p.id)}" data-id="${esc(b.id)}" data-car="${esc(car.key)}" data-target="${Math.min(need, 100)}" data-time="${minToHm(departMin - 15)}" data-date="${esc(date)}">${esc(T(ctx, "Sæt i EV Planner"))}</button>` : ""}</section>`
    : "";
  const backLine = !calc.back.ok
    ? `<section class="pn-backw">${svg("flag")}<div><b>${esc(T(ctx, "Hjemturen: lad op derude først"))}</b><small>${esc(T(ctx, "Bilen er fremme med ca. {p} %. Lad den op på stedet eller på en lader tæt på, før I kører hjem.", { p: Math.max(0, calc.out.arrive) }))}</small></div></section>`
    : calc.back.stops.length
    ? `<section class="pn-backw">${svg("flag")}<div><b>${esc(T(ctx, "Hjemturen: lad undervejs"))}</b><small>${esc(T(ctx, "Fremme med {p} % · {stops}", { p: calc.out.arrive, stops: calc.back.stops.map((s) => `${s.name} ${s.arrive}→${s.to} %`).join(", ") }))}</small></div></section>`
    : `<section class="pn-backw ok">${svg("check")}<div><b>${esc(T(ctx, "Hjemturen rækker"))}</b><small>${esc(T(ctx, "Hjemme igen med ca. {p} %", { p: calc.back.arrive }))}</small></div></section>`;
  return `${blockHead(ctx, p, b, edit, `<a class="pn-hint lnk" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(r.to || dr.to || "")}" target="_blank" rel="noopener">${esc(T(ctx, "Åbn i kort"))}</a>`)}
    ${map}
    <div class="pn-dstats">${stat(`${Math.round(r.km)} km`, T(ctx, "hver vej"))}${stat(durTxt(ctx, calc.total), calc.out.stops.length ? T(ctx, "med ladestop") : T(ctx, "køretid"))}${stat(departMin != null ? minToHm(departMin).replace(":", ".") : "–", T(ctx, "afgang"))}</div>
    ${arriveMin != null ? `<p class="pn-dline">${esc(T(ctx, "Kør {d} for at være fremme {a}", { d: minToHm(departMin).replace(":", "."), a: dr.arrive.replace(":", ".") }))}</p>` : ""}
    ${cars.length ? `<span class="pn-k">${esc(T(ctx, "Hvilken bil"))}</span><div class="pn-cars">${cars.map(carTile).join("")}</div>` : ""}
    ${calc.out.stops.length ? `<span class="pn-k">${esc(T(ctx, "Ladestop på vejen"))}</span>${calc.out.stops.map(stopRow).join("")}` : ""}
    ${!calc.out.ok ? `<p class="pn-warn">${esc(T(ctx, "Der er ingen hurtiglader inden for rækkevidde et sted på ruten. Lad mere hjemme, eller vælg den anden bil."))}</p>` : ""}
    ${home}${backLine}${form}`;
}

/* ---------------------------------------------------------------- the edit bar (Skriv) and adding blocks */
function addBar(ctx, p, day) {
  return `<div class="pn-addbar"><button class="pn-addb" data-act="pn-blocks" data-plan="${esc(p.id)}" data-day="${esc(day)}">${svg("plus")}${esc(T(ctx, "Tilføj blok"))}</button></div>`;
}
function editBar(ctx, p, filter) {
  const day = (p.days || []).some((d) => d.id === filter) ? filter : "";
  return `<div class="pn-ebar"><div class="pn-styles">${Object.entries(TEXTS)
    .map(([k, l]) => `<button class="pn-st pn-st-${k}" data-act="pn-addtext" data-plan="${esc(p.id)}" data-day="${esc(day)}" data-kind="${k}">${esc(T(ctx, l))}</button>`)
    .join("")}</div><div class="pn-ebtns"><button data-act="pn-blocks" data-plan="${esc(p.id)}" data-day="${esc(day)}">${svg("plus")}${esc(T(ctx, "Blok"))}</button><button data-act="pn-paste" data-plan="${esc(p.id)}">${svg("note")}${esc(T(ctx, "Fra Noter"))}</button><button class="done" data-act="pn-edit" data-id="${esc(p.id)}">${esc(T(ctx, "Færdig"))}</button></div></div>`;
}
function blocksSheet(ctx, pid, day) {
  const s = ctx.sheet(`<div class="pn-sh"><h2>${esc(T(ctx, "Tilføj blok"))}</h2>
    <div class="pn-styles">${Object.entries(TEXTS).map(([k, l]) => `<button class="pn-st pn-st-${k}" data-k="${k}">${esc(T(ctx, l))}</button>`).join("")}</div>
    <span class="pn-k">${esc(T(ctx, "Smarte blokke"))}</span>
    <div class="pn-bgrid">${SMART.map((k) => `<button data-k="${k}"><span style="--bc:${BLOCKS[k][2]}">${svg(BLOCKS[k][1])}</span><b>${esc(T(ctx, BLOCKS[k][0]))}</b><small>${esc(T(ctx, BLOCKS[k][3]))}</small></button>`).join("")}</div></div>`);
  s.el.addEventListener("click", async (e) => {
    const k = e.target.closest("[data-k]")?.dataset.k;
    if (!k) return;
    s.close();
    if (TEXTS[k]) EDIT = pid; // a text block is written in Skriv
    await addBlock(ctx, pid, day || null, k);
  });
}
async function addBlock(ctx, pid, day, k) {
  await commit(ctx, (n) => {
    const p = findIn(n, pid);
    if (!p) return;
    const b = blank(k, day || null);
    if (k === "pack") b.lists = [{ id: nid("l"), name: T(ctx, "Fælles"), member: null }, ...ctx.members().map((m) => ({ id: nid("l"), name: m.name.split(" ")[0], member: m.id }))];
    if (k === "drive") b.drive = { to: "", date: (p.days || []).find((d) => d.id === day)?.date || null, arrive: null, depart: null, car: "", back: null, route: null };
    p.blocks.push(b);
  });
}

/* ---------------------------------------------------------------- sheets: a day, an item, a product, new plans */
function calendarsFor(ctx) {
  return (ctx.data.settings.calendars || []).filter((id) => ctx.hass.states[id] && (ctx.hass.states[id].attributes?.supported_features || 0) & 1);
}
async function findUid(ctx, cal, summary, date) {
  try {
    const s = new Date(`${date}T00:00:00`), e = new Date(s.getTime() + 2 * 864e5);
    const evs = await ctx.hass.callApi("GET", `calendars/${cal}?start=${encodeURIComponent(s.toISOString())}&end=${encodeURIComponent(e.toISOString())}`);
    return (evs || []).find((x) => x.summary === summary && x.uid)?.uid || null;
  } catch (err) {
    return null;
  }
}
function eventOf(d) {
  if (!d.from) {
    const end = new Date(`${d.date}T00:00:00`);
    end.setDate(end.getDate() + 1);
    return { dtstart: d.date, dtend: isoDay(end) };
  }
  const to = d.to || minToHm(hmToMin(d.from) + 180);
  return { dtstart: `${d.date}T${d.from}:00`, dtend: `${d.date}T${to}:00` };
}
/* The day's event in the calendar follows the day: made, moved or removed with it. */
async function syncCalendar(ctx, before, d, want) {
  if (!want || !d.date) {
    if (before?.uid && before.cal) {
      try {
        await ctx.hass.callWS({ type: "calendar/event/delete", entity_id: before.cal, uid: before.uid });
      } catch (err) {
        ctx.toast(T(ctx, "Aftalen kunne ikke slettes i kalenderen"));
      }
    }
    return { cal: null, uid: null };
  }
  const ev = { summary: d.name, location: d.place || "", ...eventOf(d) };
  if (before?.uid && before.cal === d.cal) {
    try {
      await ctx.hass.callWS({ type: "calendar/event/update", entity_id: d.cal, uid: before.uid, event: { summary: ev.summary, dtstart: ev.dtstart, dtend: ev.dtend, location: ev.location } });
      return { cal: d.cal, uid: before.uid };
    } catch (err) {
      /* made again below */
    }
  }
  try {
    const data = { entity_id: d.cal, summary: ev.summary, location: ev.location };
    if (d.from) Object.assign(data, { start_date_time: ev.dtstart.replace("T", " "), end_date_time: ev.dtend.replace("T", " ") });
    else Object.assign(data, { start_date: ev.dtstart, end_date: ev.dtend });
    await ctx.hass.callService("calendar", "create_event", data);
    return { cal: d.cal, uid: await findUid(ctx, d.cal, ev.summary, d.date) };
  } catch (err) {
    ctx.toast(T(ctx, "Aftalen kom ikke i kalenderen: {e}", { e: err?.message || err }));
    return { cal: null, uid: null };
  }
}
function daySheet(ctx, pid, dayId) {
  const p = planOf(ctx, pid);
  if (!p) return;
  const d = (p.days || []).find((x) => x.id === dayId) || { id: nid("d"), name: "", date: null, from: null, to: null, place: "", cal: null, uid: null };
  const cals = calendarsFor(ctx);
  const isNew = !(p.days || []).some((x) => x.id === d.id);
  const s = ctx.sheet(`<form class="pn-sh pn-dsh"><h2>${esc(isNew ? T(ctx, "Ny dag i planen") : T(ctx, "Ret dagen"))}</h2>
    <label class="pn-fl"><span>${esc(T(ctx, "Navn"))}</span><input name="name" value="${esc(d.name)}" placeholder="${esc(T(ctx, "Fx Julefrokost"))}" required></label>
    <div class="pn-row3"><label class="pn-fl"><span>${esc(T(ctx, "Dato"))}</span><input type="date" name="date" value="${esc(d.date || "")}"></label><label class="pn-fl"><span>${esc(T(ctx, "Fra"))}</span><input type="time" name="from" value="${esc(d.from || "")}"></label><label class="pn-fl"><span>${esc(T(ctx, "Til"))}</span><input type="time" name="to" value="${esc(d.to || "")}"></label></div>
    <label class="pn-fl"><span>${esc(T(ctx, "Sted"))}</span><input name="place" value="${esc(d.place || "")}" placeholder="${esc(T(ctx, "Fx Hjemme"))}"></label>
    ${cals.length ? `<div class="pn-calrow"><label class="pn-sw"><input type="checkbox" name="incal"${d.uid || isNew ? " checked" : ""}><span><b>${esc(T(ctx, "Læg i kalenderen"))}</b><small>${esc(T(ctx, "Flytter med, når dagen flyttes"))}</small></span></label><select name="cal" aria-label="${esc(T(ctx, "Kalender"))}">${cals.map((c) => `<option value="${esc(c)}"${c === d.cal ? " selected" : ""}>${esc(ctx.name(c))}</option>`).join("")}</select></div>` : ""}
    <div class="sheet-actions">${isNew ? "" : `<button type="button" class="btn danger soft" data-del>${esc(T(ctx, "Slet dagen"))}</button>`}<button class="btn">${esc(isNew ? T(ctx, "Tilføj dagen") : T(ctx, "Gem"))}</button></div></form>`);
  s.el.querySelector("[data-del]")?.addEventListener("click", () => {
    ctx.confirm(T(ctx, "Slet dagen?"), T(ctx, "Dagens blokke slettes også."), T(ctx, "Slet"), async () => {
      s.close();
      await syncCalendar(ctx, d, d, false);
      await commit(ctx, (n) => {
        const q = findIn(n, pid);
        q.days = q.days.filter((x) => x.id !== d.id);
        q.blocks = q.blocks.filter((b) => b.day !== d.id);
      });
      ctx.go(`plan:${pid}`);
    });
  });
  s.el.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const next = { ...d, name: clean(f.get("name")), date: f.get("date") || null, from: f.get("from") || null, to: f.get("to") || null, place: clean(f.get("place")), cal: f.get("cal") || d.cal || null };
    s.close();
    const link = cals.length ? await syncCalendar(ctx, d, next, !!f.get("incal")) : { cal: d.cal, uid: d.uid };
    Object.assign(next, link);
    await commit(ctx, (n) => {
      const q = findIn(n, pid);
      const i = q.days.findIndex((x) => x.id === next.id);
      if (i >= 0) q.days[i] = next;
      else q.days.push(next);
      // a drive on that day follows its date
      for (const b of q.blocks) if (b.day === next.id && b.drive && !b.drive.date) b.drive.date = next.date;
    });
    if (isNew) ctx.go(`plan:${pid}/${next.id}`);
  });
}

function itemSheet(ctx, pid, iid) {
  const p = planOf(ctx, pid);
  const [b, it] = itemOf(p, iid);
  if (!it) return;
  const k = b.type;
  const people = ctx.members();
  const whoPick = (k === "todo" || k === "bring")
    ? `<span class="pn-k">${esc(k === "bring" ? T(ctx, "Hvem tager det") : T(ctx, "Hvem"))}</span><div class="pn-whopick">${people.map((m) => `<button type="button" data-m="${esc(m.id)}" aria-pressed="${it.who.some((w) => memberOf(ctx, w)?.id === m.id)}">${ctx.avatar(m.id, "xs")}${esc(m.name.split(" ")[0])}</button>`).join("")}</div>${k === "bring" ? `<label class="pn-fl"><span>${esc(T(ctx, "Eller andre"))}</span><input name="guest" value="${esc(it.who.filter((w) => !memberOf(ctx, w)).join(", "))}" placeholder="${esc(T(ctx, "Fx Mormor og morfar"))}"></label>` : ""}`
    : "";
  const s = ctx.sheet(`<form class="pn-sh"><h2>${esc(T(ctx, BLOCKS[k]?.[0] || ""))}</h2>
    <label class="pn-fl"><span>${esc(k === "bring" ? T(ctx, "Ret eller ting") : k === "counts" ? T(ctx, "Hvad") : T(ctx, "Tekst"))}</span><input name="text" value="${esc(it.text)}"></label>
    ${k === "todo" ? `<label class="pn-fl"><span>${esc(T(ctx, "Frist"))}</span><input type="date" name="due" value="${esc(it.due || "")}"></label>` : ""}
    ${k === "time" ? `<label class="pn-fl"><span>${esc(T(ctx, "Tid"))}</span><input type="time" name="time" value="${esc(it.time || "")}"></label>` : ""}
    ${k === "counts" ? `<label class="pn-fl"><span>${esc(T(ctx, "Antal"))}</span><input name="value" inputmode="numeric" value="${esc(it.value || "")}"></label>` : ""}
    ${k === "shop" ? `<div class="pn-row3"><label class="pn-fl"><span>${esc(T(ctx, "Antal"))}</span><input name="qty" inputmode="decimal" value="${esc(String(it.qty || 1).replace(".", ","))}"></label><label class="pn-fl"><span>${esc(T(ctx, "Pris pr. stk"))}</span><input name="price" inputmode="decimal" value="${esc(it.price != null ? kr(it.price) : "")}" placeholder="${esc(it.product?.price != null ? kr(it.product.price) : "")}"></label></div>
      <div class="pn-prodrow">${it.product ? `<span>${svg("tag")}${esc(it.product.name)}</span>` : `<span class="t-sub">${esc(T(ctx, "Ingen vare valgt"))}</span>`}${hasMr(ctx) ? `<button type="button" class="btn soft sm" data-prod>${esc(it.product ? T(ctx, "Skift vare") : T(ctx, "Vælg vare"))}</button>` : ""}${it.product ? `<button type="button" class="btn soft sm" data-noprod>${esc(T(ctx, "Fjern"))}</button>` : ""}</div>` : ""}
    ${whoPick}
    <div class="sheet-actions"><button type="button" class="btn danger soft" data-del>${esc(T(ctx, "Slet"))}</button><button class="btn">${esc(T(ctx, "Gem"))}</button></div></form>`);
  const picked = new Set(it.who.map((w) => memberOf(ctx, w)?.id).filter(Boolean));
  s.el.querySelectorAll("[data-m]").forEach((x) =>
    x.addEventListener("click", () => {
      const id = x.dataset.m;
      if (picked.has(id)) picked.delete(id);
      else picked.add(id);
      x.setAttribute("aria-pressed", String(picked.has(id)));
    })
  );
  let product = it.product;
  s.el.querySelector("[data-prod]")?.addEventListener("click", () => {
    s.close();
    productSheet(ctx, pid, iid);
  });
  s.el.querySelector("[data-noprod]")?.addEventListener("click", (e) => {
    product = null;
    e.target.closest(".pn-prodrow").firstElementChild.textContent = T(ctx, "Ingen vare valgt");
  });
  s.el.querySelector("[data-del]").addEventListener("click", async () => {
    s.close();
    await commit(ctx, (n) => {
      const q = findIn(n, pid);
      for (const bb of q.blocks) bb.items = bb.items.filter((i) => i.id !== iid);
    });
  });
  s.el.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    s.close();
    const num = (v) => (v == null || String(v).trim() === "" ? null : Number(String(v).replace(",", ".")));
    await commit(ctx, (n) => {
      const [, x] = itemOf(findIn(n, pid), iid);
      if (!x) return;
      x.text = clean(f.get("text"));
      if (k === "todo") x.due = f.get("due") || null;
      if (k === "time") x.time = f.get("time") || null;
      if (k === "counts") x.value = clean(f.get("value"));
      if (k === "shop") {
        x.qty = Math.max(0, Math.min(999, num(f.get("qty")) || 1));
        x.price = num(f.get("price"));
        x.product = product;
      }
      if (k === "todo" || k === "bring") {
        const guests = k === "bring" ? clean(f.get("guest")) : "";
        x.who = [...picked, ...(guests ? [guests] : [])].slice(0, 8);
      }
    });
  });
}

/* Vælg vare: Middagsro's search of the shop; the choice can be remembered for the word. */
let MR_ENTRY;
async function mrCall(ctx, type, data = {}) {
  if (MR_ENTRY === undefined) {
    try {
      MR_ENTRY = (await ctx.hass.callWS({ type: "middagsro/state" }))?.entry_id || null;
    } catch (err) {
      MR_ENTRY = null;
    }
  }
  return ctx.hass.callWS({ type, ...(MR_ENTRY ? { entry_id: MR_ENTRY } : {}), ...data });
}
function productSheet(ctx, pid, iid) {
  const p = planOf(ctx, pid);
  const [, it] = itemOf(p, iid);
  if (!it) return;
  let hits = [], chosen = it.product, remember = true, timer = null;
  const s = ctx.sheet(`<div class="pn-sh pn-psh"><span class="pn-k">${esc(T(ctx, "Kobl til en rigtig vare"))}</span><h2>${esc(it.text)}</h2>
    <label class="pn-search">${svg("search")}<input value="${esc(it.text)}" aria-label="${esc(T(ctx, "Søg vare"))}"></label>
    <div class="pn-hits"><div class="ls-skel"><i></i><i></i></div></div>
    <label class="pn-sw"><input type="checkbox" checked data-rem><span><b>${esc(T(ctx, "Brug denne vare næste gang der står »{w}«", { w: it.text.toLowerCase() }))}</b></span></label>
    <button class="btn pn-use" disabled>${esc(T(ctx, "Vælg en vare"))}</button></div>`);
  const box = s.el.querySelector(".pn-hits"), use = s.el.querySelector(".pn-use");
  const paint = () => {
    box.innerHTML = hits.length
      ? hits
          .slice(0, 8)
          .map((h, i) => `<button class="pn-hit" data-i="${i}" aria-pressed="${String(chosen?.id) === String(h.id)}"><span class="pn-pic">${h.image ? `<img src="${esc(h.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}</span><span><b>${esc(h.name)}</b><small>${esc([h.underline, h.offer ? T(ctx, "tilbud") : ""].filter(Boolean).join(" · "))}</small></span><b>${h.price != null ? kr(h.price) : ""}</b></button>`)
          .join("")
      : `<p class="t-sub">${esc(T(ctx, "Ingen varer fundet"))}</p>`;
    use.disabled = !chosen;
    use.textContent = chosen ? T(ctx, "Brug {n}", { n: chosen.name }) + (chosen.price != null ? ` · ${kr(chosen.price)} kr` : "") : T(ctx, "Vælg en vare");
  };
  const search = async (q) => {
    if (clean(q).length < 2) return;
    try {
      const found = await mrCall(ctx, "middagsro/search", { query: clean(q) });
      hits = Array.isArray(found) ? found : found?.results || [];
    } catch (err) {
      hits = [];
    }
    paint();
  };
  s.el.querySelector(".pn-search input").addEventListener("input", (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => search(e.target.value), 300);
  });
  box.addEventListener("click", (e) => {
    const h = hits[+e.target.closest("[data-i]")?.dataset.i];
    if (!h) return;
    chosen = { id: String(h.id), name: h.name, price: h.price ?? null, image: h.image || null };
    paint();
  });
  s.el.querySelector("[data-rem]").addEventListener("change", (e) => (remember = e.target.checked));
  use.addEventListener("click", async () => {
    if (!chosen) return;
    s.close();
    await commit(ctx, (n) => {
      const [, x] = itemOf(findIn(n, pid), iid);
      if (x) x.product = chosen;
      if (remember) n.products[norm(it.text)] = chosen;
    });
  });
  search(it.text);
}

/* Fra kalenderen: the coming events; each chosen one is a day of the new plan. */
async function fromCalendar(ctx) {
  const cals = (ctx.data.settings.calendars || []).filter((id) => ctx.hass.states[id]);
  const s = ctx.sheet(`<div class="pn-sh"><h2>${esc(T(ctx, "Ny plan fra kalenderen"))}</h2><span class="pn-k">${esc(T(ctx, "Vælg en eller flere aftaler"))}</span><div class="pn-evs"><div class="ls-skel"><i></i><i></i><i></i></div></div>
    <label class="pn-fl"><span>${esc(T(ctx, "Planens navn"))}</span><input data-name placeholder="${esc(T(ctx, "Fx Jul og nytår"))}"></label>
    <button class="btn pn-use" disabled>${esc(T(ctx, "Vælg aftaler"))}</button></div>`);
  const start = today0(), end = new Date(start.getTime() + 120 * 864e5);
  let evs = [];
  try {
    const all = await Promise.all(cals.map((c) => ctx.hass.callApi("GET", `calendars/${c}?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`).then((x) => (x || []).map((e) => ({ ...e, cal: c }))).catch(() => [])));
    evs = all.flat().filter((e) => e.summary).sort((a, b) => String(a.start?.dateTime || a.start?.date).localeCompare(String(b.start?.dateTime || b.start?.date))).slice(0, 60);
  } catch (err) {
    evs = [];
  }
  const chosen = new Set();
  const box = s.el.querySelector(".pn-evs"), btn = s.el.querySelector(".pn-use"), name = s.el.querySelector("[data-name]");
  const when = (e) => new Date(e.start?.dateTime || `${e.start?.date}T00:00:00`);
  box.innerHTML = evs.length
    ? evs.map((e, i) => `<button class="pn-ev" data-i="${i}" aria-pressed="false"><span class="pn-dt"><b>${when(e).getDate()}</b><small>${MON[when(e).getMonth()]}</small></span><span><b>${esc(e.summary)}</b><small>${esc([e.start?.dateTime ? ctx.fmt.time(when(e)) : T(ctx, "Hele dagen"), e.location || ""].filter(Boolean).join(" · "))}</small></span><i class="pn-cb"></i></button>`).join("")
    : `<p class="t-sub">${esc(T(ctx, "Ingen aftaler de næste måneder."))}</p>`;
  const sync = () => {
    btn.disabled = !chosen.size;
    btn.textContent = chosen.size ? T(ctx, "Lav planen med {n} dage", { n: chosen.size }) : T(ctx, "Vælg aftaler");
    if (!name.dataset.touched) name.value = [...chosen].map((i) => evs[i].summary).slice(0, 2).join(" og ");
  };
  name.addEventListener("input", () => (name.dataset.touched = "1"));
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-i]");
    if (!b) return;
    const i = +b.dataset.i;
    if (chosen.has(i)) chosen.delete(i);
    else chosen.add(i);
    b.setAttribute("aria-pressed", String(chosen.has(i)));
    b.querySelector(".pn-cb").classList.toggle("on", chosen.has(i));
    b.querySelector(".pn-cb").innerHTML = chosen.has(i) ? svg("check") : "";
    sync();
  });
  btn.addEventListener("click", async () => {
    const days = [...chosen].sort((a, b) => a - b).map((i) => {
      const e = evs[i], st = when(e), en = new Date(e.end?.dateTime || `${e.end?.date}T00:00:00`);
      return { id: nid("d"), name: e.summary.slice(0, 60), date: isoDay(st), from: e.start?.dateTime ? `${pad(st.getHours())}:${pad(st.getMinutes())}` : null, to: e.end?.dateTime ? `${pad(en.getHours())}:${pad(en.getMinutes())}` : null, place: (e.location || "").slice(0, 120), cal: e.cal, uid: e.uid || null };
    });
    s.close();
    await createPlan(ctx, { id: nid("p"), title: clean(name.value) || days[0]?.name || T(ctx, "Ny plan"), color: COLORS[allPlans(ctx).length % COLORS.length], kind: "plan", archived: false, created: isoDay(new Date()), days, blocks: [] });
  });
}
async function createPlan(ctx, plan) {
  await commit(ctx, (n) => n.plans.push(plan));
  EDIT = plan.blocks.length ? null : plan.id;
  ctx.go(`plan:${plan.id}`);
}
function noteSheet(ctx, pid = null) {
  const s = ctx.sheet(`<div class="pn-sh"><h2>${esc(pid ? T(ctx, "Indsæt fra Noter") : T(ctx, "Ny plan fra Noter"))}</h2><p class="t-sub">${esc(T(ctx, "Kopiér en note og sæt den ind. Overskrifter, tjeklister, »Ret: person« og tider bliver til blokke."))}</p>
    <textarea class="pn-note" rows="10" placeholder="${esc(T(ctx, "Jul og nytår\n\nTodos:\n- [ ] Handle ind\n\nJuleaften\nAnd: Mormor og morfar\n17:00: Spise"))}"></textarea>
    <p class="pn-preview t-sub"></p><button class="btn pn-use" disabled>${esc(T(ctx, "Lav planen"))}</button></div>`);
  const ta = s.el.querySelector("textarea"), pv = s.el.querySelector(".pn-preview"), btn = s.el.querySelector(".pn-use");
  let parsed = null;
  ta.addEventListener("input", () => {
    parsed = ta.value.trim() ? parseNote(ctx, ta.value) : null;
    btn.disabled = !parsed;
    if (!parsed) return (pv.textContent = "");
    const st = stats(parsed);
    pv.textContent = [parsed.title, parsed.days.length ? T(ctx, "{n} dage", { n: parsed.days.length }) : "", st.todo[1] ? T(ctx, "{n} opgaver", { n: st.todo[1] }) : "", st.shop[1] ? T(ctx, "{n} varer", { n: st.shop[1] }) : "", st.bring[1] ? T(ctx, "{n} hvem tager hvad", { n: st.bring[1] }) : "", st.pack[1] ? T(ctx, "{n} at pakke", { n: st.pack[1] }) : ""].filter(Boolean).join(" · ");
    btn.textContent = pid ? T(ctx, "Sæt ind i planen") : T(ctx, "Lav planen");
  });
  btn.addEventListener("click", async () => {
    if (!parsed) return;
    s.close();
    learnProducts(ctx, parsed);
    if (!pid) {
      parsed.color = COLORS[allPlans(ctx).length % COLORS.length];
      return createPlan(ctx, parsed);
    }
    await commit(ctx, (n) => {
      const q = findIn(n, pid);
      q.days.push(...parsed.days);
      q.blocks.push(...parsed.blocks);
    });
  });
}
/* Remembered products: a thing to buy gets the product chosen for its words before. */
function learnProducts(ctx, plan) {
  const known = PLR(ctx).products || {};
  for (const b of plan.blocks || []) if (b.type === "shop") for (const i of b.items) if (!i.product && known[norm(i.text)]) i.product = known[norm(i.text)];
}
function templateSheet(ctx) {
  const plans = allPlans(ctx);
  const temps = [...plans.filter((p) => p.kind === "template"), ...STARTERS(ctx)];
  const s = ctx.sheet(`<div class="pn-sh"><h2>${esc(T(ctx, "Fra skabelon"))}</h2><div class="pn-tlist">${temps.map((t, i) => `<button data-i="${i}" style="--pc:${esc(t.color)}"><i></i><span><b>${esc(t.title)}</b><small>${esc(tempLine(ctx, t))}</small></span>${svg("chev", "ic")}</button>`).join("")}</div></div>`);
  s.el.addEventListener("click", async (e) => {
    const t = temps[+e.target.closest("[data-i]")?.dataset.i];
    if (!t) return;
    s.close();
    await useTemplate(ctx, t);
  });
}
async function useTemplate(ctx, t) {
  const p = copyOf(t, true);
  learnProducts(ctx, p);
  await createPlan(ctx, p);
}
function moreSheet(ctx, pid) {
  const p = planOf(ctx, pid);
  if (!p) return;
  const s = ctx.sheet(`<div class="pn-sh"><h2>${esc(p.title)}</h2><div class="pn-more">
    <button data-a="copy">${svg("copy")}${esc(T(ctx, "Kopiér planen"))}</button>
    ${p.kind === "template" ? "" : `<button data-a="temp">${svg("star")}${esc(T(ctx, "Gem som skabelon"))}</button>`}
    ${p.kind === "template" ? "" : `<button data-a="arch">${svg("archive")}${esc(p.archived ? T(ctx, "Tag ud af arkivet") : T(ctx, "Arkivér"))}</button>`}
    <button data-a="note">${svg("note")}${esc(T(ctx, "Indsæt fra Noter"))}</button>
    <div class="pn-colors">${COLORS.map((c) => `<button data-c="${c}" style="background:${c}" aria-label="${esc(T(ctx, "Farve"))}" aria-pressed="${p.color === c}"></button>`).join("")}</div>
    <button data-a="del" class="danger">${svg("trash")}${esc(T(ctx, "Slet planen"))}</button></div></div>`);
  s.el.addEventListener("click", async (e) => {
    const c = e.target.closest("[data-c]")?.dataset.c;
    if (c) {
      s.close();
      return commit(ctx, (n) => (findIn(n, pid).color = c));
    }
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (!a) return;
    s.close();
    if (a === "copy") return createPlan(ctx, { ...copyOf(p, false), title: T(ctx, "{t} (kopi)", { t: p.title }) });
    if (a === "temp") {
      await commit(ctx, (n) => n.plans.push({ ...copyOf(p, true), kind: "template" }));
      return ctx.toast(T(ctx, "Gemt som skabelon"));
    }
    if (a === "arch") {
      await commit(ctx, (n) => (findIn(n, pid).archived = !p.archived));
      return ctx.toast(p.archived ? T(ctx, "Planen er tilbage") : T(ctx, "Planen er arkiveret"));
    }
    if (a === "note") return noteSheet(ctx, pid);
    if (a === "del")
      ctx.confirm(T(ctx, "Slet planen?"), T(ctx, "»{t}« slettes med alt i den. Aftaler i kalenderen bliver.", { t: p.title }), T(ctx, "Slet"), async () => {
        await commit(ctx, (n) => (n.plans = n.plans.filter((x) => x.id !== pid)));
        ctx.go("planer");
      });
  });
}

/* ---------------------------------------------------------------- adding from a field (in a block, or the + field) */
async function addTo(ctx, pid, bid, raw, listId = null) {
  const p = planOf(ctx, pid), b = blockOf(p, bid);
  if (!b || !clean(raw)) return false;
  const parsed = parseFor(ctx, b.type, raw);
  if (!parsed?.text && b.type !== "num") return false;
  const known = PLR(ctx).products || {};
  await commit(ctx, (n) => {
    const bb = blockOf(findIn(n, pid), bid);
    const it = item({ ...parsed, ...(listId ? { list: listId } : {}) });
    if (b.type === "shop" && !it.product && known[norm(it.text)]) it.product = known[norm(it.text)];
    bb.items.push(it);
  });
  return true;
}

/* The + field (hv-qsheet): "jul fløde 2", "julefrokost Mormor tager rejer", "strand Ida badetøj". */
const GENERIC = /^(pakkeliste|plan|planen|liste|listen|og|til|for|med|i|på|den|det)$/i;
function keysOf(p) {
  const out = [];
  const add = (key, day) => {
    const k = norm(key);
    if (k.length >= 3) out.push({ k, day });
  };
  add(p.title, null);
  norm(p.title).split(/\s+/).filter((w) => w.length >= 3 && !GENERIC.test(w)).forEach((w) => add(w, null));
  for (const d of p.days || []) add(d.name, d.id);
  return out.sort((a, b) => b.k.length - a.k.length);
}
export const quickRows = own("plans", (ctx, raw) => {
  if (!ctx.isParent) return [];
  const said = norm(raw);
  const rows = [];
  for (const p of activePlans(ctx)) {
    const hit = keysOf(p).find((x) => said === x.k || said.startsWith(`${x.k} `) || said.startsWith(`${x.k}:`));
    if (!hit) continue;
    const rest = clean(raw.slice(hit.k.length).replace(/^\s*:?\s*/, ""));
    if (!rest) {
      rows.push({ k: `pn-open-${p.id}`, icon: ICON.cal, color: p.color, title: `Åbn ${p.title}`, sub: hit.day ? (p.days.find((d) => d.id === hit.day)?.name || "") : "Planen", run: () => (ctx.go(hit.day ? `plan:${p.id}/${hit.day}` : `plan:${p.id}`), true) });
      continue;
    }
    const target = guessTarget(ctx, p, hit.day, rest);
    if (!target) continue;
    const dayName = target.day ? p.days.find((d) => d.id === target.day)?.name : "";
    const where = [T(ctx, BLOCKS[target.type][0]), dayName, p.title].filter(Boolean).join(" · ");
    const parsed = parseFor(ctx, target.type, target.text);
    const title = target.type === "shop" ? `${parsed.qty > 1 ? `${parsed.qty} × ` : ""}${parsed.text}` : target.type === "bring" ? `${parsed.text}: ${parsed.who.map((w) => whoName(ctx, w)).join(" og ") || "Mangler en"}` : target.type === "time" ? `${(parsed.time || "").replace(":", ".")} ${parsed.text}` : parsed.text;
    rows.push({
      k: `pn-${p.id}-${target.type}`,
      icon: ICON[target.type] || ICON.cal,
      color: BLOCKS[target.type][2],
      title,
      sub: where,
      run: async () => {
        const bid = await ensureBlock(ctx, p.id, target.day, target.type, target.list);
        const ok = await addTo(ctx, p.id, bid, target.text, target.list);
        if (ok) ctx.toast(T(ctx, "Tilføjet til {w}", { w: where }));
        return ok;
      },
    });
  }
  return rows;
});
const ICON = {
  cal: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",
  shop: "M3 4h2l2.4 11h10.2L20 8H6.2M9 20h.01M17 20h.01",
  todo: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
  bring: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16.5 11a3 3 0 1 0 0-6M21.5 20a5.5 5.5 0 0 0-4-5.3",
  time: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  pack: "M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2",
  num: "M5 9h14M5 15h14M10 4l-2 16M16 4l-2 16",
  list: "M5 12.5l4.5 4.5L19 7",
};
function guessTarget(ctx, p, day, text) {
  const blocks = (p.blocks || []).filter((b) => (day ? b.day === day : true));
  const has = (t) => blocks.find((b) => b.type === t) || (p.blocks || []).find((b) => b.type === t);
  const t = clean(text);
  // a person's packing list: "Ida badetøj"
  const pack = has("pack");
  if (pack) {
    const first = t.split(/\s+/)[0];
    const lst = (pack.lists || []).find((l) => norm(l.name) === norm(first) || (l.member && memberByName(ctx, first)?.id === l.member));
    if (lst) return { type: "pack", day: pack.day, list: lst.id, text: t.slice(first.length).trim() };
    if (!has("shop") && !/^opgave/i.test(t)) return { type: "pack", day: pack.day, list: (pack.lists || [])[0]?.id || null, text: t };
  }
  if (/^opgave:?\s+/i.test(t) || /@\S/.test(t) || takeDate(t).due) return { type: "todo", day: day && blocks.some((b) => b.type === "todo") ? day : null, text: t.replace(/^opgave:?\s+/i, "") };
  if (takeTime(t) && /^(kl\.?\s*)?\d{1,2}([.:]\d{2})?\s/i.test(t)) return { type: "time", day: day || (p.days[0]?.id ?? null), text: t };
  if (/\s(tager|tar|kommer med|medbringer)\s/i.test(t) || /^[^:]{2,40}:\s*\S/.test(t)) return { type: "bring", day: day || has("bring")?.day || null, text: t };
  return { type: "shop", day: day || has("shop")?.day || null, text: t };
}
async function ensureBlock(ctx, pid, day, type, list) {
  const p = planOf(ctx, pid);
  const found = (p.blocks || []).find((b) => b.type === type && (b.day || null) === (day || null)) || (type === "pack" && (p.blocks || []).find((b) => b.type === "pack"));
  if (found) return found.id;
  const b = blank(type, day || null);
  await commit(ctx, (n) => findIn(n, pid).blocks.push(b));
  return b.id;
}

/* ---------------------------------------------------------------- Hjem, Opgaver and Lister */
export const homeCard = own("plans", (ctx) => {
  const list = activePlans(ctx).filter((p) => {
    const nd = nextDay(p);
    return nd && daysTo(nd.date) <= 14;
  });
  if (!allPlans(ctx).length) return null;
  if (!list.length) return "";
  const p = list.sort((a, b) => nextDay(a).date.localeCompare(nextDay(b).date))[0];
  const nd = nextDay(p), n = daysTo(nd.date), s = stats(p);
  const todo = (p.blocks || []).filter((b) => b.type === "todo").flatMap((b) => b.items).filter((i) => !i.done && i.text).slice(0, 2);
  const miss = (p.blocks || []).filter((b) => b.type === "bring").flatMap((b) => b.items).filter((i) => !i.who?.length);
  return `<section class="card s12 pn-home" style="--pc:${esc(p.color)}"><button class="pn-hb" data-go="plan:${esc(p.id)}"><span class="pn-hh"><b>${esc(p.title)}</b><span class="pn-cchip">${esc(n === 0 ? T(ctx, "I dag") : n === 1 ? T(ctx, "I morgen") : T(ctx, "Om {n} dage", { n }))}</span></span>
    ${todo.map((i) => `<span class="pn-hl">${i.who?.[0] && memberOf(ctx, i.who[0]) ? ctx.avatar(memberOf(ctx, i.who[0]).id, "xs") : svg("tasks")}${esc(i.text)}${i.due ? ` · ${esc(dueText(ctx, i.due))}` : ""}</span>`).join("")}
    ${miss.length ? `<span class="pn-hl warn">${svg("people")}${esc(T(ctx, "{n} mangler en: {t}", { n: miss.length, t: miss.slice(0, 2).map((i) => i.text.toLowerCase()).join(", ") }))}</span>` : !todo.length && s.shop[1] ? `<span class="pn-hl">${svg("cart")}${esc(T(ctx, "{n} ting at købe", { n: s.shop[1] - s.shop[0] }))}</span>` : ""}</button></section>`;
});
export const tasksCard = own("plans", (ctx, member = null) => {
  const rows = [];
  for (const p of activePlans(ctx))
    for (const b of p.blocks || [])
      if (b.type === "todo")
        for (const i of b.items) if (!i.done && i.text && (!member || i.who.some((w) => memberOf(ctx, w)?.id === member))) rows.push([p, i]);
  if (!rows.length) return "";
  rows.sort((a, b) => (a[1].due || "9999").localeCompare(b[1].due || "9999"));
  return `<section class="card pn-tasks"><div class="card-head"><h2>${esc(T(ctx, "Fra planer"))}</h2><span class="meta">${esc(T(ctx, "{n} åbne", { n: rows.length }))}</span></div>${rows
    .slice(0, 12)
    .map(([p, i]) => `<div class="pn-row">${check(p, i)}<button class="pn-it col" data-go="plan:${esc(p.id)}/opgaver"><span class="pn-tx">${esc(i.text)}</span><small class="pn-ptag" style="--pc:${esc(p.color)}">${esc(p.title)}${i.due ? ` · ${esc(dueText(ctx, i.due))}` : ""}</small></button><span class="pn-whos">${whoChips(ctx, i.who, false)}</span></div>`)
    .join("")}</section>`;
});
export const shopLists = own("plans", (ctx) =>
  activePlans(ctx)
    .filter((p) => (p.blocks || []).some((b) => b.type === "shop" && b.items.length))
    .map((p) => ({ id: `plan:${p.id}`, kind: "plan", name: T(ctx, "{t} · Indkøb", { t: p.title }), color: p.color, icon: "cart", n: (p.blocks || []).filter((b) => b.type === "shop").flatMap((b) => b.items).filter((i) => !i.done).length }))
);
export const shopCard = own("plans", (ctx, id) => {
  const p = planOf(ctx, String(id).replace(/^plan:/, ""));
  if (!p) return "";
  const blocks = (p.blocks || []).filter((b) => b.type === "shop" && b.items.length);
  const days = p.days || [];
  return `<section class="card pn-lcard"><div class="card-head"><h2>${esc(T(ctx, "{t} · Indkøb", { t: p.title }))}</h2><button class="btn soft sm" data-go="plan:${esc(p.id)}">${esc(T(ctx, "Åbn planen"))}</button></div>${blocks
    .map((b) => {
      const d = days.find((x) => x.id === b.day);
      return `<div class="pn-lsec"><span class="pn-k">${esc([d?.name, b.title].filter(Boolean).join(" · ") || T(ctx, "Indkøb"))} · ${b.items.filter((i) => !i.done).length}</span>${blockHtml(ctx, p, { ...b, title: " " }, false, d).replace(/<div class="pn-bh">[\s\S]*?<\/div>/, "")}</div>`;
    })
    .join("")}</section>`;
});

/* ---------------------------------------------------------------- acts */
const acts = {
  "pn-tab"(el, e, ctx) {
    TAB = el.dataset.id;
    ctx.render(true);
  },
  "pn-new"(el, e, ctx) {
    const how = el.dataset.how;
    if (how === "cal") return fromCalendar(ctx);
    if (how === "temp") return templateSheet(ctx);
    if (how === "note") return noteSheet(ctx);
    createPlan(ctx, { id: nid("p"), title: T(ctx, "Ny plan"), color: COLORS[allPlans(ctx).length % COLORS.length], kind: "plan", archived: false, created: isoDay(new Date()), days: [], blocks: [blank("todo")] });
  },
  "pn-use"(el, e, ctx) {
    const t = [...allPlans(ctx), ...STARTERS(ctx)].find((x) => x.id === el.dataset.id);
    if (t) useTemplate(ctx, t);
  },
  "pn-open"(el, e, ctx) {
    EDIT = el.dataset.id;
    ctx.go(`plan:${el.dataset.id}`);
  },
  "pn-copy"(el, e, ctx) {
    const p = planOf(ctx, el.dataset.id);
    if (p) createPlan(ctx, { ...copyOf(p, true), title: p.title });
  },
  "pn-edit"(el, e, ctx) {
    EDIT = EDIT === el.dataset.id ? null : el.dataset.id;
    ctx.render(true);
  },
  "pn-more"(el, e, ctx) {
    moreSheet(ctx, el.dataset.id);
  },
  "pn-day"(el, e, ctx) {
    daySheet(ctx, el.dataset.id, el.dataset.day);
  },
  async "pn-check"(el, e, ctx) {
    const pid = el.dataset.plan, iid = el.dataset.id;
    const p = planOf(ctx, pid);
    const [, it] = itemOf(p, iid);
    if (!it) return;
    it.done = !it.done; // at once; the saved state follows
    ctx.render(true);
    try {
      await ctx.ws("planner/check", { plan: pid, item: iid, done: it.done });
    } catch (err) {
      it.done = !it.done;
      ctx.toast(T(ctx, "Det blev ikke gemt"));
      ctx.render(true);
    }
  },
  "pn-item"(el, e, ctx) {
    if (!ctx.isParent) return;
    const p = planOf(ctx, el.dataset.plan);
    const [b, it] = itemOf(p, el.dataset.id);
    if (b?.type === "shop" && !it.product && hasMr(ctx) && e.target.closest(".pn-pick")) return productSheet(ctx, p.id, it.id);
    itemSheet(ctx, el.dataset.plan, el.dataset.id);
  },
  "pn-qty"(el, e, ctx) {
    const d = +el.dataset.d;
    commit(ctx, (n) => {
      const [, x] = itemOf(findIn(n, el.dataset.plan), el.dataset.id);
      if (x) x.qty = Math.max(1, Math.min(99, Math.round((x.qty || 1) + d)));
    });
  },
  "pn-fold"(el, e, ctx) {
    OPEN[el.dataset.id] = !OPEN[el.dataset.id];
    ctx.render(true);
  },
  "pn-plist"(el, e, ctx) {
    PACK[el.dataset.id] = el.dataset.list;
    ctx.render(true);
  },
  "pn-plistnew"(el, e, ctx) {
    const pid = el.dataset.plan, bid = el.dataset.id;
    const b = blockOf(planOf(ctx, pid), bid);
    const free = ctx.members().filter((m) => !(b.lists || []).some((l) => l.member === m.id));
    const s = ctx.sheet(`<form class="pn-sh"><h2>${esc(T(ctx, "Ny liste i pakkelisten"))}</h2><div class="pn-whopick">${free.map((m) => `<button type="button" data-m="${esc(m.id)}">${ctx.avatar(m.id, "xs")}${esc(m.name.split(" ")[0])}</button>`).join("")}</div><label class="pn-fl"><span>${esc(T(ctx, "Eller et navn"))}</span><input name="name" placeholder="${esc(T(ctx, "Fx Fælles, Mad eller Bilen"))}"></label><div class="sheet-actions"><button class="btn">${esc(T(ctx, "Tilføj"))}</button></div></form>`);
    const add = async (name, member) => {
      s.close();
      const id = nid("l");
      await commit(ctx, (n) => blockOf(findIn(n, pid), bid).lists.push({ id, name: clean(name).slice(0, 40), member }));
      PACK[bid] = id;
    };
    s.el.querySelectorAll("[data-m]").forEach((x) => x.addEventListener("click", () => add(ctx.member(x.dataset.m).name.split(" ")[0], x.dataset.m)));
    s.el.querySelector("form").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const nm = clean(new FormData(ev.target).get("name"));
      if (nm) add(nm, memberByName(ctx, nm)?.id || null);
    });
  },
  "pn-blocks"(el, e, ctx) {
    blocksSheet(ctx, el.dataset.plan, el.dataset.day);
  },
  "pn-addtext"(el, e, ctx) {
    commit(ctx, (n) => findIn(n, el.dataset.plan).blocks.push(blank(el.dataset.kind, el.dataset.day || null)));
  },
  "pn-paste"(el, e, ctx) {
    noteSheet(ctx, el.dataset.plan);
  },
  "pn-bup"(el, e, ctx) {
    moveBlock(ctx, el.dataset.plan, el.dataset.id, -1);
  },
  "pn-bdown"(el, e, ctx) {
    moveBlock(ctx, el.dataset.plan, el.dataset.id, 1);
  },
  "pn-bdel"(el, e, ctx) {
    ctx.confirm(T(ctx, "Slet blokken?"), T(ctx, "Alt i blokken slettes."), T(ctx, "Slet"), () => commit(ctx, (n) => (findIn(n, el.dataset.plan).blocks = findIn(n, el.dataset.plan).blocks.filter((b) => b.id !== el.dataset.id))));
  },
  async "pn-send"(el, e, ctx) {
    const p = planOf(ctx, el.dataset.plan), b = blockOf(p, el.dataset.id);
    const open = (b?.items || []).filter((i) => !i.done);
    if (!open.length) return;
    let n = 0;
    if (hasMr(ctx)) {
      for (const i of open.filter((x) => x.product)) {
        try {
          await mrCall(ctx, "middagsro/list/add", { product_id: Number(i.product.id), amount: Math.max(1, Math.round(i.qty || 1)) });
          n++;
        } catch (err) {
          console.error("Hverdagsro:", err);
        }
      }
      return ctx.toast(n ? T(ctx, "{n} varer er på REMA-listen", { n }) : T(ctx, "Vælg varer først"));
    }
    const shop = (ctx.data.settings.todo || []).find((id) => /indk|shop|handle|grocer/i.test(`${id} ${ctx.name(id)}`)) || (ctx.data.settings.todo || [])[0];
    if (!shop) return ctx.toast(T(ctx, "Vælg en indkøbsliste under Lister først"));
    for (const i of open) {
      try {
        await ctx.call("todo", "add_item", { entity_id: shop, item: i.qty > 1 ? `${i.qty}× ${i.text}` : i.text });
        n++;
      } catch (err) {
        console.error("Hverdagsro:", err);
      }
    }
    ctx.toast(T(ctx, "{n} ting er på {list}", { n, list: ctx.name(shop) }));
  },
  async "pn-route"(el, e, ctx) {
    const pid = el.dataset.plan, bid = el.dataset.id;
    const box = el.closest(".pn-block");
    const to = clean(box?.querySelector('[data-pn-drive="to"]')?.value) || blockOf(planOf(ctx, pid), bid)?.drive?.to;
    if (!to) return ctx.toast(T(ctx, "Skriv hvorhen først"));
    el.disabled = true;
    el.textContent = T(ctx, "Finder ruten …");
    try {
      const r = await ctx.ws("planner/route", { to });
      await commit(ctx, (n) => {
        const b = blockOf(findIn(n, pid), bid);
        b.drive = { ...(b.drive || {}), to, route: { ...r, at: new Date().toISOString().slice(0, 16) } };
      });
    } catch (err) {
      el.disabled = false;
      ctx.toast(err?.message || T(ctx, "Ruten kunne ikke findes"));
      ctx.render(true);
    }
  },
  "pn-car"(el, e, ctx) {
    commit(ctx, (n) => {
      const b = blockOf(findIn(n, el.dataset.plan), el.dataset.id);
      b.drive = { ...(b.drive || {}), car: el.dataset.car };
    });
  },
  async "pn-evtrip"(el, e, ctx) {
    const c = carsFor(ctx).find((x) => x.key === el.dataset.car);
    if (!c?.vehicleId) return;
    try {
      await ctx.hass.callWS({ type: `${evDomain(ctx)}/vehicle_trip`, vehicle_id: c.vehicleId, kind: "once", date: el.dataset.date, time: el.dataset.time, target: +el.dataset.target, climate: false });
      ctx.toast(T(ctx, "{car} er klar med {p} % {d} kl. {t}", { car: c.name, p: el.dataset.target, d: el.dataset.date.split("-").reverse().slice(0, 2).join("/"), t: el.dataset.time.replace(":", ".") }));
    } catch (err) {
      ctx.toast(String(err?.message || err));
    }
  },
  "pn-drivehelp"(el, e, ctx) {
    ctx.sheet(`<div class="pn-sh"><h2>${esc(T(ctx, "Kørsel"))}</h2><p>${esc(T(ctx, "Ruten findes med OpenStreetMap: stedet I skriver og husets placering sendes til OpenStreetMaps tjenester, når I trykker Find ruten. Hurtigladere langs ruten findes samme sted."))}</p><p>${esc(T(ctx, "Ladestop regnes ud fra bilens batteri og et forbrug, der passer til årstiden. Bilen planlægges aldrig under 12 %, og der lades til højst 80 % på vejen."))}</p><p>${esc(T(ctx, "Med EV Planner kan bilen lades hjemme til de billigste timer, så den er klar til afgang."))}</p></div>`);
  },
};
function moveBlock(ctx, pid, bid, dir) {
  commit(ctx, (n) => {
    const p = findIn(n, pid);
    const i = p.blocks.findIndex((b) => b.id === bid);
    const b = p.blocks[i];
    // the next block in the same section (general, or the same day)
    let j = i + dir;
    while (j >= 0 && j < p.blocks.length && (p.blocks[j].day || null) !== (b.day || null)) j += dir;
    if (j < 0 || j >= p.blocks.length) return;
    [p.blocks[i], p.blocks[j]] = [p.blocks[j], p.blocks[i]];
  });
}

/* Typing: titles and text blocks are saved when the field is left (not on every key); Enter in an add field adds. */
function init(ctx) {
  const root = ctx.root;
  root.addEventListener(
    "keydown",
    (e) => {
      const el = e.target;
      if (e.key !== "Enter" || !el?.matches?.("input[data-pn-add]") || e.isComposing) return;
      e.preventDefault();
      const v = el.value;
      if (!clean(v)) return;
      el.value = "";
      withPlans(ctx, () => addTo(ctx, el.dataset.plan, el.dataset.pnAdd, v, el.dataset.list || null)).then(() => {
        // keep typing: the field is drawn again, focus the new one
        requestAnimationFrame(() => root.querySelector(`input[data-pn-add="${CSS.escape(el.dataset.pnAdd)}"]`)?.focus());
      });
    },
    true
  );
  root.addEventListener(
    "change",
    (e) => {
      const el = e.target;
      if (el?.matches?.("[data-pn-title]")) withPlans(ctx, () => commit(ctx, (n) => (findIn(n, el.dataset.pnTitle).title = clean(el.value).slice(0, 120))));
      else if (el?.matches?.("[data-pn-text]")) withPlans(ctx, () => commit(ctx, (n) => (blockOf(findIn(n, el.dataset.plan), el.dataset.pnText).text = String(el.value).slice(0, 4000))));
      else if (el?.matches?.("[data-pn-btitle]")) withPlans(ctx, () => commit(ctx, (n) => (blockOf(findIn(n, el.dataset.plan), el.dataset.pnBtitle).title = clean(el.value).slice(0, 80))));
      else if (el?.matches?.("[data-pn-drive]") && el.dataset.pnDrive !== "to")
        withPlans(ctx, () =>
          commit(ctx, (n) => {
            const b = blockOf(findIn(n, el.dataset.plan), el.dataset.id);
            b.drive = { ...(b.drive || {}), [el.dataset.pnDrive]: el.value || null };
          })
        );
      else if (el?.matches?.('[data-pn-drive="to"]'))
        withPlans(ctx, () =>
          commit(ctx, (n) => {
            const b = blockOf(findIn(n, el.dataset.plan), el.dataset.id);
            b.drive = { ...(b.drive || {}), to: clean(el.value).slice(0, 200) };
          })
        );
    },
    true
  );
}
const withPlans = (ctx, fn) => own("plans", fn)();

/* ---------------------------------------------------------------- styles */
const css = `
.pn { display: flex; flex-direction: column; gap: 14px; }
.pn-k { font-size: 11.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.pn-empty { text-align: center; padding: 18px 0; }
.pn-tabs { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 4px; padding: 4px; border-radius: 16px; background: var(--surface); }
.pn-tabs button { min-height: 44px; border: 0; border-radius: 12px; background: transparent; color: var(--muted); font: inherit; font-weight: 800; font-size: 14px; cursor: pointer; }
.pn-tabs button[aria-selected="true"] { background: var(--surface-2); color: var(--ink); }
.pn-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
@media (min-width: 760px) { .pn-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 1200px) { .pn-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.pn-card { position: relative; display: flex; flex-direction: column; gap: 10px; padding: 18px; border: 0; border-radius: 24px; text-align: left; font: inherit; color: #fff; cursor: pointer; overflow: hidden; background: color-mix(in srgb, var(--pc) 62%, #120F22); }
.pn-ceye { font-size: 11.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; opacity: .82; }
.pn-ctitle { font-family: var(--display, inherit); font-size: 26px; line-height: 1.05; font-weight: 800; }
.pn-cchips { display: flex; gap: 6px; flex-wrap: wrap; }
.pn-cchip { display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border-radius: 13px; background: rgba(255,255,255,.16); font-size: 12.5px; font-weight: 700; white-space: nowrap; }
.pn-ctiles { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 8px; }
.pn-ctiles span { display: flex; flex-direction: column; padding: 10px; border-radius: 14px; background: rgba(0,0,0,.22); }
.pn-ctiles b { font-family: var(--display, inherit); font-size: 20px; } .pn-ctiles small { font-size: 12px; font-weight: 700; opacity: .85; }
.pn-cnext { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; opacity: .9; } .pn-cnext svg { width: 16px; height: 16px; flex: none; }
.pn-csub { font-size: 13px; font-weight: 700; opacity: .85; }
.pn-bar { display: block; height: 7px; border-radius: 4px; background: rgba(127,127,127,.25); overflow: hidden; } .pn-bar i { display: block; height: 100%; border-radius: 4px; background: #3CCB83; }
.pn-starts { display: flex; flex-direction: column; gap: 8px; }
.pn-sgrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
@media (min-width: 760px) { .pn-sgrid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
.pn-sgrid button { min-height: 60px; border: 0; border-radius: 18px; background: var(--surface); color: var(--ink); display: flex; align-items: center; gap: 10px; padding: 0 14px; font: inherit; font-weight: 800; font-size: 14.5px; text-align: left; cursor: pointer; }
.pn-sgrid svg { width: 20px; height: 20px; color: var(--violet); flex: none; }
.pn-temp { display: flex; flex-direction: column; gap: 6px; padding: 16px; border-radius: 20px; background: var(--surface); box-shadow: inset 4px 0 0 var(--pc); }
.pn-temp b { font-size: 16px; } .pn-temp small { color: var(--muted); font-size: 13px; } .pn-tacts { display: flex; gap: 6px; margin-top: 6px; }
/* a plan */
.pn-top { display: flex; align-items: center; gap: 8px; } .pn-sp { flex: 1; }
.pn-ib { width: 44px; height: 44px; border: 0; border-radius: 22px; background: var(--surface); color: var(--ink); display: grid; place-items: center; cursor: pointer; flex: none; }
.pn-ib svg { width: 20px; height: 20px; } .pn-ib.on { background: var(--violet); color: #fff; }
.pn-title { margin: 0; font-family: var(--display, inherit); font-size: 34px; line-height: 1.05; }
.pn-tin { width: 100%; box-sizing: border-box; min-height: 52px; border: 0; border-radius: 14px; background: var(--surface); color: var(--ink); font: 800 26px var(--display, inherit); padding: 0 12px; }
.pn-range { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 13.5px; font-weight: 700; } .pn-range svg { width: 16px; height: 16px; }
.pn-tag { align-self: flex-start; padding: 4px 10px; border-radius: 10px; background: var(--surface-2); font-size: 12px; font-weight: 800; color: var(--muted); }
.pn-bars { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 8px; } .pn-bars small { display: block; margin-top: 4px; font-size: 11.5px; font-weight: 800; color: var(--muted); }
.pn-nav { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; position: sticky; top: 0; z-index: 3; padding: 8px 0; background: var(--bg, transparent); }
.pn-nav::-webkit-scrollbar { display: none; }
.pn-nav button { flex: none; height: 40px; padding: 0 14px; border: 0; border-radius: 20px; background: var(--surface); color: var(--ink); font: inherit; font-weight: 800; font-size: 14px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
.pn-nav button[aria-current="true"] { background: var(--ink); color: var(--bg, #12101F); }
.pn-nav button.add { background: transparent; box-shadow: inset 0 0 0 1.5px var(--line); color: var(--muted); } .pn-nav svg { width: 16px; height: 16px; }
.pn-body { display: flex; flex-direction: column; gap: 14px; padding-bottom: 8px; }
.pn-days { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
@media (min-width: 900px) { .pn-days { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.pn-day { border-radius: 22px; background: var(--surface); padding: 6px 14px 12px; }
.pn-dhead { width: 100%; min-height: 70px; border: 0; background: transparent; color: var(--ink); display: flex; align-items: center; gap: 12px; padding: 6px 0; font: inherit; text-align: left; cursor: pointer; }
.pn-dhead span:not(.pn-dt) { flex: 1; min-width: 0; } .pn-dhead b { display: block; font-family: var(--display, inherit); font-size: 21px; } .pn-dhead small { color: var(--muted); font-size: 13px; font-weight: 700; }
.pn-chev { width: 18px; height: 18px; color: var(--muted); transform: rotate(-90deg); }
.pn-dt { width: 50px; height: 54px; border-radius: 14px; background: color-mix(in srgb, var(--pc, var(--violet)) 55%, #120F22); color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; flex: none; }
.pn-dt b { font-family: var(--display, inherit); font-size: 20px; line-height: 1; } .pn-dt small { font-size: 10.5px; font-weight: 800; opacity: .85; }
.pn-prev { display: flex; flex-direction: column; border-top: 1px solid var(--line); padding-top: 8px; }
.pn-prow { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 36px; font-size: 14.5px; }
.pn-dayhead { display: flex; align-items: center; gap: 12px; } .pn-dayhead div { flex: 1; min-width: 0; } .pn-dayhead h2 { margin: 0; font-family: var(--display, inherit); font-size: 30px; line-height: 1.05; } .pn-dayhead small { color: var(--muted); font-size: 13.5px; font-weight: 700; }
/* blocks */
.pn-block { display: flex; flex-direction: column; border-radius: 22px; background: var(--surface); padding: 14px 16px; }
.pn-h1, .pn-h2, .pn-p { margin: 0; } .pn-block.pn-h1, .pn-block.pn-h2, .pn-block.pn-p { background: transparent; padding: 2px 4px; }
.pn-h1 { font-family: var(--display, inherit); font-size: 24px; } .pn-h2 { font-size: 13px; letter-spacing: .08em; text-transform: uppercase; color: var(--violet); } .pn-p { font-size: 15.5px; line-height: 1.55; }
.pn-block.edit { background: var(--surface); padding: 10px 12px; }
.pn-ta { width: 100%; box-sizing: border-box; border: 0; border-radius: 12px; background: var(--surface-2); color: var(--ink); font: inherit; padding: 10px 12px; resize: vertical; }
.pn-ta-h1 { font: 800 22px var(--display, inherit); } .pn-ta-h2 { font-weight: 800; text-transform: uppercase; letter-spacing: .06em; font-size: 13px; } .pn-ta-p { font-size: 15.5px; line-height: 1.5; }
.pn-bh { display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 36px; } .pn-bh h3 { margin: 0; font-family: var(--display, inherit); font-size: 20px; }
.pn-bhr { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.pn-btin { flex: 1; min-width: 0; height: 40px; border: 0; border-radius: 10px; background: var(--surface-2); color: var(--ink); font: 800 17px var(--display, inherit); padding: 0 10px; }
.pn-hint { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; color: var(--muted); } .pn-hint svg { width: 14px; height: 14px; color: var(--violet); } .pn-hint.lnk { color: var(--violet); text-decoration: none; }
.pn-ctl { display: inline-flex; gap: 4px; } .pn-mini { width: 36px; height: 36px; border: 0; border-radius: 10px; background: var(--surface-2); color: var(--muted); display: grid; place-items: center; cursor: pointer; } .pn-mini svg { width: 16px; height: 16px; }
.pn-row { display: flex; align-items: center; gap: 10px; min-height: 50px; border-bottom: 1px solid var(--line); }
.pn-row.done .pn-tx { color: var(--muted); text-decoration: line-through; }
.pn-cb { width: 28px; height: 28px; flex: none; border-radius: 9px; border: 2px solid var(--line); background: transparent; display: grid; place-items: center; padding: 0; color: #12101F; cursor: pointer; position: relative; }
.pn-cb::after { content: ""; position: absolute; inset: -8px; } .pn-cb.on { background: #3CCB83; border-color: #3CCB83; } .pn-cb svg { width: 16px; height: 16px; stroke-width: 3.2; }
.pn-it { flex: 1; min-width: 0; min-height: 44px; border: 0; background: transparent; color: var(--ink); font: inherit; text-align: left; display: flex; align-items: center; gap: 8px; padding: 0; cursor: pointer; }
.pn-it.col { flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; } .pn-it.spread { justify-content: space-between; }
.pn-tx { font-size: 15.5px; font-weight: 600; min-width: 0; overflow-wrap: anywhere; }
.pn-due { flex: none; padding: 4px 9px; border-radius: 10px; background: var(--surface-2); font-size: 12px; font-weight: 800; color: var(--muted); } .pn-due.late { background: color-mix(in srgb, var(--coral) 22%, transparent); color: var(--coral); }
.pn-whos { display: inline-flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; flex: none; max-width: 60%; }
.pn-who { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 9px 0 3px; border-radius: 14px; background: var(--surface-2); font-size: 12.5px; } .pn-who.guest { padding-left: 10px; color: var(--muted); }
.pn-who .av { width: 22px; height: 22px; font-size: 10px; }
.pn-miss { display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border-radius: 13px; background: color-mix(in srgb, var(--coral) 20%, transparent); color: var(--coral); font-size: 12.5px; font-weight: 800; white-space: nowrap; }
.pn-add { display: flex; align-items: center; gap: 10px; min-height: 50px; margin-top: 6px; border-radius: 14px; background: var(--surface-2); padding: 0 12px; }
.pn-add svg { width: 18px; height: 18px; color: var(--violet); flex: none; } .pn-add input { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--ink); font: 600 15.5px inherit; font-family: inherit; height: 46px; outline: none; }
.pn-fold { display: flex; align-items: center; gap: 10px; min-height: 46px; border: 0; background: transparent; color: var(--muted); font: inherit; font-weight: 700; font-size: 14px; padding: 0; cursor: pointer; text-align: left; }
.pn-fold svg { width: 16px; height: 16px; flex: none; } .pn-fold svg:first-child { color: #3CCB83; } .pn-fold span { flex: 1; min-width: 0; }
/* shop */
.pn-sum { display: flex; flex-direction: column; align-items: flex-end; } .pn-sum b { font-family: var(--display, inherit); font-size: 18px; } .pn-sum small { font-size: 12px; color: var(--muted); font-weight: 700; }
.pn-srow { min-height: 62px; }
.pn-pic { width: 44px; height: 44px; border-radius: 12px; background: var(--surface-2); flex: none; display: grid; place-items: center; overflow: hidden; } .pn-pic img { width: 100%; height: 100%; object-fit: contain; background: #fff; } .pn-pic b { font-size: 13px; color: var(--muted); }
.pn-prod { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 700; color: var(--muted); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .pn-prod svg { width: 12px; height: 12px; color: #3CCB83; flex: none; }
.pn-pick { font-size: 12px; font-weight: 800; color: var(--gold, #E0A008); }
.pn-qp { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex: none; } .pn-qp b { font-size: 13.5px; } .pn-qp small { color: var(--muted); font-size: 12px; }
.pn-qty { display: inline-flex; align-items: center; height: 32px; border-radius: 10px; background: var(--surface-2); } .pn-qty button { width: 32px; height: 32px; border: 0; background: transparent; color: var(--ink); font: 800 15px inherit; cursor: pointer; } .pn-qty i { font-style: normal; font-weight: 800; font-size: 13px; min-width: 16px; text-align: center; }
.pn-send { margin-top: 10px; min-height: 52px; border: 0; border-radius: 16px; background: var(--violet); color: #fff; font: inherit; font-weight: 800; font-size: 15px; display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; cursor: pointer; padding: 6px 12px; }
.pn-send svg { width: 18px; height: 18px; } .pn-send small { width: 100%; text-align: center; font-weight: 700; opacity: .85; font-size: 12px; }
/* time */
.pn-tl { display: flex; flex-direction: column; padding-top: 4px; }
.pn-trow { display: grid; grid-template-columns: 50px 14px minmax(0, 1fr); align-items: flex-start; gap: 10px; min-height: 46px; }
.pn-trow b { font-size: 14px; color: var(--muted); padding-top: 12px; } .pn-trow .pn-it { min-height: 44px; }
.pn-dot { position: relative; height: 100%; display: block; } .pn-dot::before { content: ""; position: absolute; left: 1px; top: 16px; width: 12px; height: 12px; border-radius: 6px; background: var(--line); }
.pn-dot::after { content: ""; position: absolute; left: 6px; top: 32px; bottom: -14px; width: 2px; background: var(--line); } .pn-dot.last::after { display: none; }
.pn-trow.now b { color: var(--ink); } .pn-trow.now .pn-dot::before { background: var(--coral); box-shadow: 0 0 0 4px color-mix(in srgb, var(--coral) 25%, transparent); } .pn-trow.now .pn-tx { font-weight: 800; }
.pn-n { width: 28px; flex: none; color: var(--muted); }
.pn-counts { display: flex; gap: 8px; flex-wrap: wrap; padding: 4px 0; } .pn-count { flex: none; min-width: 90px; padding: 10px 14px; border-radius: 14px; background: var(--surface-2); flex-direction: column; align-items: flex-start; }
.pn-count b { font-family: var(--display, inherit); font-size: 22px; } .pn-count small { color: var(--muted); font-size: 12.5px; font-weight: 700; }
/* pack */
.pn-pts { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; padding: 4px 0 8px; } .pn-pts::-webkit-scrollbar { display: none; }
.pn-pt { flex: none; width: 72px; min-height: 96px; border: 0; border-radius: 18px; background: transparent; color: var(--ink); font: inherit; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; cursor: pointer; }
.pn-pt[aria-pressed="true"] { background: var(--surface-2); box-shadow: inset 0 0 0 2px var(--lc); }
.pn-pt svg { width: 48px; height: 48px; } .pn-pt circle { fill: none; stroke-width: 4; } .pn-pt .bg { stroke: var(--line); } .pn-pt .fg { stroke: var(--lc); stroke-linecap: round; }
.pn-pt text { text-anchor: middle; font-weight: 800; font-size: 14px; fill: var(--ink); } .pn-pt b { font-size: 12.5px; } .pn-pt small { font-size: 11px; color: var(--muted); font-weight: 700; }
.pn-pt.add svg { width: 24px; height: 24px; margin: 12px; color: var(--muted); }
.pn-plh { display: flex; justify-content: space-between; align-items: baseline; } .pn-plh h4 { margin: 0; font-family: var(--display, inherit); font-size: 20px; } .pn-plh small { color: var(--muted); font-weight: 700; font-size: 13px; }
/* drive */
.pn-map { width: 100%; height: auto; border-radius: 16px; background: var(--surface-2); margin: 6px 0 10px; }
.pn-map .bgl { fill: none; stroke: color-mix(in srgb, var(--ink) 14%, transparent); stroke-width: 9; stroke-linecap: round; stroke-linejoin: round; } .pn-map .fgl { fill: none; stroke: var(--violet); stroke-width: 3.5; stroke-linecap: round; stroke-linejoin: round; }
.pn-map .a { fill: var(--ink); } .pn-map .b { fill: var(--coral); } .pn-map .st { fill: #3CCB83; stroke: var(--surface-2); stroke-width: 2; }
.pn-dstats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; } .pn-dstats b { display: block; font-family: var(--display, inherit); font-size: 19px; } .pn-dstats small { color: var(--muted); font-size: 12px; font-weight: 700; }
.pn-dline { margin: 8px 0 0; font-size: 14px; font-weight: 700; }
.pn-cars { display: flex; gap: 8px; margin: 6px 0 10px; } .pn-cars .pn-k { margin-top: 8px; }
.pn-car { flex: 1; min-width: 0; min-height: 90px; border: 0; border-radius: 16px; background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; display: flex; flex-direction: column; justify-content: center; gap: 6px; padding: 12px; cursor: pointer; }
.pn-car[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--violet); } .pn-car b { font-size: 14.5px; } .pn-car small { font-size: 12px; color: var(--muted); font-weight: 700; } .pn-car:disabled { cursor: default; }
.pn-stop { display: flex; align-items: center; gap: 10px; min-height: 58px; border-bottom: 1px solid var(--line); } .pn-stop > svg { width: 20px; height: 20px; color: #3CCB83; flex: none; }
.pn-stop div { flex: 1; min-width: 0; } .pn-stop b { display: block; font-size: 14.5px; } .pn-stop small { font-size: 12px; color: var(--muted); font-weight: 700; } .pn-stop > span { text-align: right; flex: none; }
.pn-charge, .pn-backw { display: flex; align-items: center; gap: 10px; margin-top: 10px; padding: 12px; border-radius: 16px; background: color-mix(in srgb, #3CCB83 14%, var(--surface-2)); }
.pn-charge > svg, .pn-backw > svg { width: 22px; height: 22px; flex: none; color: #3CCB83; } .pn-charge div, .pn-backw div { flex: 1; min-width: 0; } .pn-charge b, .pn-backw b { display: block; font-size: 15px; } .pn-charge small, .pn-backw small { color: var(--muted); font-size: 12.5px; font-weight: 700; }
.pn-backw { background: color-mix(in srgb, var(--gold, #E0A008) 16%, var(--surface-2)); } .pn-backw > svg { color: var(--gold, #E0A008); } .pn-backw.ok { background: var(--surface-2); } .pn-backw.ok > svg { color: #3CCB83; }
.pn-warn { margin: 8px 0 0; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--coral) 18%, transparent); color: var(--coral); font-weight: 700; font-size: 13.5px; }
.pn-dform { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 12px; } .pn-dform .wide, .pn-dform .pn-route { grid-column: 1 / -1; }
.pn-dnote { display: flex; align-items: center; gap: 8px; } .pn-q { width: 32px; height: 32px; border: 0; border-radius: 16px; background: var(--surface-2); color: var(--muted); font-weight: 800; cursor: pointer; flex: none; }
.pn-route { min-height: 48px; }
/* the edit bar, sheets */
@media (max-width: 640px) { .pn-ebar { bottom: calc(84px + env(safe-area-inset-bottom, 0px)) !important; } }
.pn-addbar { display: flex; } .pn-addb { flex: 1; min-height: 52px; border: 0; border-radius: 18px; background: transparent; box-shadow: inset 0 0 0 1.5px var(--line); color: var(--muted); font: inherit; font-weight: 800; display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; } .pn-addb svg { width: 18px; height: 18px; }
.pn-plan:has(.pn-ebar) { padding-bottom: 150px; }
.hv-app:has(.pn-ebar) #fab, .hv-app:has(.pn-ebar) .fab { display: none !important; }
.pn-ebar { position: fixed; left: max(12px, env(safe-area-inset-left, 0px)); right: max(12px, env(safe-area-inset-right, 0px)); bottom: calc(22px + env(safe-area-inset-bottom, 0px)); margin: 0 auto; max-width: 620px; z-index: 56; display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 22px; background: var(--surface-2); box-shadow: 0 12px 30px rgba(0,0,0,.35); }
.pn-styles { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; } .pn-styles::-webkit-scrollbar { display: none; }
.pn-st { flex: none; height: 48px; padding: 0 14px; border: 0; border-radius: 14px; background: var(--surface); color: var(--ink); cursor: pointer; }
.pn-st-h1 { font: 800 18px var(--display, inherit); } .pn-st-h2 { font: 800 11.5px inherit; font-family: inherit; letter-spacing: .08em; text-transform: uppercase; color: var(--violet); } .pn-st-p { font: 600 15px inherit; font-family: inherit; }
.pn-ebtns { display: flex; gap: 6px; } .pn-ebtns button { flex: 1; height: 44px; border: 0; border-radius: 14px; background: var(--surface); color: var(--ink); font: inherit; font-weight: 800; font-size: 13.5px; display: flex; align-items: center; justify-content: center; gap: 6px; cursor: pointer; }
.pn-ebtns svg { width: 16px; height: 16px; } .pn-ebtns .done { background: var(--ink); color: var(--bg, #12101F); }
.pn-sh { display: flex; flex-direction: column; gap: 12px; } .pn-sh h2 { margin: 0; }
.pn-bgrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.pn-bgrid button { min-height: 66px; border: 0; border-radius: 16px; background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; display: grid; grid-template-columns: 36px minmax(0, 1fr); grid-template-rows: auto auto; column-gap: 10px; align-items: center; padding: 8px 12px; cursor: pointer; }
.pn-bgrid span { grid-row: 1 / 3; width: 36px; height: 36px; border-radius: 11px; display: grid; place-items: center; background: color-mix(in srgb, var(--bc) 18%, transparent); color: var(--bc); } .pn-bgrid span svg { width: 19px; height: 19px; }
.pn-bgrid b { font-size: 14px; } .pn-bgrid small { font-size: 11.5px; color: var(--muted); font-weight: 700; }
.pn-fl { display: flex; flex-direction: column; gap: 6px; min-width: 0; } .pn-fl > span { font-size: 11.5px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
.pn-fl input, .pn-calrow select { min-height: 48px; border: 0; border-radius: 12px; background: var(--surface-2); color: var(--ink); font: inherit; font-size: 15.5px; padding: 0 12px; min-width: 0; width: 100%; box-sizing: border-box; }
.pn-row3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; } .pn-row3:has(> :nth-child(2):last-child) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.pn-calrow { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 16px; background: var(--surface-2); } .pn-calrow select { background: var(--surface); }
.pn-sw { display: flex; align-items: center; gap: 12px; min-height: 44px; cursor: pointer; } .pn-sw input { width: 22px; height: 22px; accent-color: var(--violet); flex: none; } .pn-sw b { display: block; font-size: 15px; } .pn-sw small { color: var(--muted); font-size: 12.5px; font-weight: 700; }
.pn-whopick { display: flex; gap: 6px; flex-wrap: wrap; } .pn-whopick button { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 12px 0 6px; border: 0; border-radius: 22px; background: var(--surface-2); color: var(--ink); font: inherit; font-weight: 700; cursor: pointer; }
.pn-whopick button[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--violet); background: color-mix(in srgb, var(--violet) 16%, var(--surface-2)); } .pn-whopick .av { width: 30px; height: 30px; }
.pn-prodrow { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; } .pn-prodrow span { flex: 1; display: inline-flex; align-items: center; gap: 6px; font-weight: 700; } .pn-prodrow svg { width: 14px; height: 14px; color: #3CCB83; }
.pn-search { display: flex; align-items: center; gap: 10px; height: 50px; border-radius: 14px; background: var(--surface-2); padding: 0 14px; } .pn-search svg { width: 18px; height: 18px; color: var(--muted); } .pn-search input { flex: 1; border: 0; background: transparent; color: var(--ink); font: 600 16px inherit; font-family: inherit; outline: none; }
.pn-hits { display: flex; flex-direction: column; gap: 6px; max-height: 46vh; overflow-y: auto; }
.pn-hit { display: flex; align-items: center; gap: 12px; min-height: 62px; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; padding: 6px 12px; cursor: pointer; }
.pn-hit > span:nth-child(2) { flex: 1; min-width: 0; } .pn-hit b { display: block; font-size: 14.5px; } .pn-hit small { font-size: 12px; color: var(--muted); font-weight: 700; } .pn-hit[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--violet); }
.pn-use { min-height: 54px; }
.pn-evs { display: flex; flex-direction: column; gap: 6px; max-height: 46vh; overflow-y: auto; }
.pn-ev { display: flex; align-items: center; gap: 12px; min-height: 62px; border: 0; border-radius: 16px; background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; padding: 6px 12px; cursor: pointer; }
.pn-ev > span:nth-child(2) { flex: 1; min-width: 0; } .pn-ev b { display: block; } .pn-ev small { color: var(--muted); font-size: 12.5px; font-weight: 700; } .pn-ev[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--violet); }
.pn-ev .pn-dt { --pc: var(--violet); width: 44px; height: 48px; }
.pn-note { width: 100%; box-sizing: border-box; min-height: 200px; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); font: 15px/1.45 ui-monospace, Menlo, monospace; padding: 12px; }
.pn-tlist { display: flex; flex-direction: column; gap: 6px; } .pn-tlist button { display: flex; align-items: center; gap: 12px; min-height: 62px; border: 0; border-radius: 16px; background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; padding: 6px 12px; cursor: pointer; }
.pn-tlist i { width: 12px; height: 12px; border-radius: 6px; background: var(--pc); flex: none; } .pn-tlist span { flex: 1; } .pn-tlist b { display: block; } .pn-tlist small { color: var(--muted); font-size: 12.5px; } .pn-tlist .ic { width: 16px; height: 16px; transform: rotate(-90deg); }
.pn-more { display: flex; flex-direction: column; gap: 6px; } .pn-more > button { display: flex; align-items: center; gap: 12px; min-height: 52px; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); font: inherit; font-weight: 700; padding: 0 14px; cursor: pointer; } .pn-more svg { width: 20px; height: 20px; }
.pn-more .danger { color: var(--coral); } .pn-colors { display: flex; gap: 8px; padding: 6px 2px; } .pn-colors button { width: 40px; height: 40px; border: 0; border-radius: 20px; cursor: pointer; } .pn-colors button[aria-pressed="true"] { box-shadow: 0 0 0 3px var(--surface), 0 0 0 5px var(--ink); }
/* Hjem, Opgaver, Lister */
@media (max-width: 480px) { .pn-lchip span { display: none; } .pn-lchip { padding: 0 12px !important; } }
.pn-home { padding: 0 !important; overflow: hidden; background: color-mix(in srgb, var(--pc) 62%, #120F22) !important; color: #fff; }
.pn-hb { width: 100%; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; display: flex; flex-direction: column; gap: 8px; padding: 16px; cursor: pointer; }
.pn-hh { display: flex; justify-content: space-between; align-items: center; gap: 8px; } .pn-hh b { font-family: var(--display, inherit); font-size: 20px; }
.pn-hl { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 700; opacity: .95; } .pn-hl svg { width: 18px; height: 18px; flex: none; } .pn-hl .av { width: 24px; height: 24px; font-size: 10px; } .pn-hl.warn { color: #FFD0C4; }
.pn-ptag { font-size: 12px; font-weight: 800; color: color-mix(in srgb, var(--pc) 60%, var(--ink)); }
.pn-lcard .pn-block { padding: 0; background: transparent; } .pn-lsec { margin-top: 10px; }
`;

const en = {
  Opgaver: "Tasks", Indkøb: "Shopping", "Hvem tager hvad": "Who brings what", Tidsplan: "Schedule", Pakkeliste: "Packing list", Kørsel: "Driving", Nummereret: "Numbered", Tjekliste: "Checklist", Tal: "Numbers",
  Overskrift: "Heading", Underoverskrift: "Subheading", Brødtekst: "Body text",
  "i Opgaver, med person og frist": "in Tasks, with a person and a deadline", "rigtige varer og pris": "real products and prices", "ret og person": "dish and person", "tider på dagen": "times of the day",
  "en liste pr. person": "a list per person", "rute, bil og ladestop": "route, car and charging stops", "fx pakkelegsgaver 1–8": "e.g. gifts 1–8", "en almindelig liste": "a plain list", "fx voksne og børn": "e.g. adults and children",
  "Mangler en": "Nobody yet", "Ny plan": "New plan", "I dag": "Today", "I morgen": "Tomorrow", "kl. {t}": "at {t}", "i kalenderen": "in the calendar",
  "I dag · {d}": "Today · {d}", "I morgen · {d}": "Tomorrow · {d}", "Om {n} dage · {d}": "In {n} days · {d}", Plan: "Plan", "Uden navn": "Untitled",
  "{a} af {b} pakket": "{a} of {b} packed", Indkøbt: "Bought", "Næste: {t}": "Next: {t}", "I gang · {n}": "Active · {n}", "Skabeloner · {n}": "Templates · {n}", Arkiv: "Archive",
  Brug: "Use", Ret: "Edit", Åbn: "Open", Kopiér: "Copy", "Overståede planer kommer her af sig selv.": "Plans that are over come here by themselves.", "Ingen planer endnu. Start en herunder.": "No plans yet. Start one below.",
  "Start en ny plan": "Start a new plan", "Fra kalenderen": "From the calendar", "Fra skabelon": "From a template", "Indsæt fra Noter": "Paste from Notes", "Tom plan": "Blank plan", "{n} dage": "{n} days",
  "Ferie med pakkeliste": "Holiday with a packing list", Fælles: "Shared", Mad: "Food", Opladere: "Chargers", Håndklæder: "Towels", "Snacks til bilen": "Snacks for the car", "Tøm køleskabet": "Empty the fridge", "Tag affaldet": "Take out the rubbish",
  Fødselsdag: "Birthday", Voksne: "Adults", Børn: "Children", Invitationer: "Invitations", Gave: "Present", Julefrokost: "Christmas lunch", Pakkelegsgaver: "Gift game presents",
  "Planen findes ikke længere.": "The plan is gone.", "Til Planer": "To Plans", "{n} i kalenderen": "{n} in the calendar", "Opgaver {a}/{b}": "Tasks {a}/{b}", "Indkøbt {a}/{b}": "Bought {a}/{b}", "Hvem tager hvad {a}/{b}": "Who brings what {a}/{b}", "Pakket {a}/{b}": "Packed {a}/{b}",
  Skriv: "Write", Mere: "More", "Planens navn": "The plan's name", Skabelon: "Template", Arkiveret: "Archived", "Planens dele": "Parts of the plan", Alt: "All", Dag: "Day",
  "Ret dagen": "Edit the day", "Ingen dato": "No date", "Tom dag. Tilføj en blok.": "Empty day. Add a block.", "{n} retter": "{n} dishes", "{n} mangler en": "{n} nobody yet", "{n} indkøb": "{n} to buy", tidsplan: "schedule", "Tom dag": "Empty day",
  "Flyt op": "Move up", "Flyt ned": "Move down", "Slet blokken": "Delete the block", "{n} klaret": "{n} done", "står i Opgaver": "shows in Tasks", "Ny opgave, fx »gøre rent @{name} fre«": "New task, e.g. »clean @{name} fri«", Tilføj: "Add",
  "Vælg vare ›": "Choose product ›", Færre: "Fewer", Flere: "More", "{n} stk": "{n} pcs", "{a} tilbage · {b} købt": "{a} left · {b} bought", "Til REMA-listen · {n} varer": "To the REMA list · {n} items", "Til indkøbslisten · {n} varer": "To the shopping list · {n} items", "{n} mangler en vare": "{n} without a product",
  "Tilføj vare, fx »fløde 2«": "Add an item, e.g. »cream 2«", "{n} af {m} mangler en": "{n} of {m} nobody yet", "{n} i alt": "{n} in all", "Fx »Rejer: Mormor« eller »Mormor tager rejer«": "E.g. »Prawns: Grandma« or »Grandma brings prawns«", "Fx »17.00 Spise«": "E.g. »17.00 Dinner«",
  Mangler: "Missing", "Fx »Voksne 10«": "E.g. »Adults 10«", "i dag": "today", "i morgen": "tomorrow", "Ny liste i pakkelisten": "New list in the packing list", Person: "Person", "{n} mangler": "{n} to go", "Tilføj til {name}": "Add for {name}", "Tilføj en person eller en fælles liste.": "Add a person or a shared list.",
  "{h} t {m} min": "{h} h {m} min", "{m} min": "{m} min", Hvorhen: "Where to", "Fx Legoland": "E.g. Legoland", Dato: "Date", "Fremme kl.": "Arrive at", "Find ruten igen": "Find the route again", "Find ruten": "Find the route",
  "Ruten, hvilken bil der rækker, ladestop og opladning hjemme.": "The route, which car makes it, charging stops and charging at home.", "Om kørsel": "About driving", "Ruten til {to}": "The route to {to}", "{n} ladestop · {m} min": "{n} charging stops · {m} min", "Fremme med ca. {p} %": "Arrives with about {p} %",
  "Ingen lader inden for rækkevidde": "No charger in reach", "efter {km} km": "after {km} km", "ca. {m} min": "about {m} min", "Lad til {p} % inden afgang": "Charge to {p} % before leaving", "{car} har {p} % nu": "{car} has {p} % now", "Sæt i EV Planner": "Set in EV Planner",
  "Hjemturen: lad undervejs": "The way home: charge on the way", "Fremme med {p} % · {stops}": "Arrives with {p} % · {stops}", "Hjemturen rækker": "The way home is fine", "Hjemme igen med ca. {p} %": "Home again with about {p} %", "Åbn i kort": "Open in maps", "hver vej": "each way", "med ladestop": "with charging", køretid: "driving", afgang: "leave",
  "Kør {d} for at være fremme {a}": "Leave at {d} to arrive at {a}", "Hvilken bil": "Which car", "Ladestop på vejen": "Charging on the way", "Der er ingen hurtiglader inden for rækkevidde et sted på ruten. Lad mere hjemme, eller vælg den anden bil.": "Somewhere on the route no fast charger is in reach. Charge more at home, or take the other car.",
  "Tilføj blok": "Add block", Blok: "Block", "Fra Noter": "From Notes", Færdig: "Done", "Smarte blokke": "Smart blocks", "Aftalen kunne ikke slettes i kalenderen": "The event could not be deleted in the calendar", "Aftalen kom ikke i kalenderen: {e}": "The event did not get into the calendar: {e}",
  "Ny dag i planen": "New day in the plan", Navn: "Name", "Fx Julefrokost": "E.g. Christmas lunch", Fra: "From", Til: "To", Sted: "Place", "Fx Hjemme": "E.g. At home", "Læg i kalenderen": "Put in the calendar", "Flytter med, når dagen flyttes": "Moves with the day", Kalender: "Calendar",
  "Slet dagen": "Delete the day", "Tilføj dagen": "Add the day", Gem: "Save", "Slet dagen?": "Delete the day?", "Dagens blokke slettes også.": "The day's blocks are deleted too.", Slet: "Delete",
  "Hvem tager det": "Who brings it", Hvem: "Who", "Eller andre": "Or others", "Fx Mormor og morfar": "E.g. Grandma and Grandpa", "Ret eller ting": "Dish or thing", Hvad: "What", Tekst: "Text", Frist: "Deadline", Tid: "Time", Antal: "Count", "Pris pr. stk": "Price each",
  "Ingen vare valgt": "No product chosen", "Skift vare": "Change product", "Vælg vare": "Choose product", Fjern: "Remove", "Kobl til en rigtig vare": "Link to a real product", "Søg vare": "Search products", "Brug denne vare næste gang der står »{w}«": "Use this product next time it says »{w}«", "Vælg en vare": "Choose a product",
  tilbud: "offer", "Ingen varer fundet": "No products found", "Brug {n}": "Use {n}", "Ny plan fra kalenderen": "New plan from the calendar", "Vælg en eller flere aftaler": "Choose one or more events", "Fx Jul og nytår": "E.g. Christmas and New Year", "Vælg aftaler": "Choose events", "Hele dagen": "All day",
  "Ingen aftaler de næste måneder.": "No events in the coming months.", "Lav planen med {n} dage": "Make the plan with {n} days", "Ny plan fra Noter": "New plan from Notes", "Kopiér en note og sæt den ind. Overskrifter, tjeklister, »Ret: person« og tider bliver til blokke.": "Copy a note and paste it. Headings, checklists, »Dish: person« and times become blocks.",
  "Lav planen": "Make the plan", "{n} opgaver": "{n} tasks", "{n} varer": "{n} items", "{n} hvem tager hvad": "{n} who brings what", "{n} at pakke": "{n} to pack", "Sæt ind i planen": "Put into the plan",
  "Kopiér planen": "Copy the plan", "Gem som skabelon": "Save as template", "Tag ud af arkivet": "Take out of the archive", Arkivér: "Archive", Farve: "Colour", "Slet planen": "Delete the plan", "{t} (kopi)": "{t} (copy)", "Gemt som skabelon": "Saved as a template", "Planen er tilbage": "The plan is back", "Planen er arkiveret": "The plan is archived",
  "Slet planen?": "Delete the plan?", "»{t}« slettes med alt i den. Aftaler i kalenderen bliver.": "»{t}« is deleted with everything in it. Events in the calendar stay.", "Tilføjet til {w}": "Added to {w}", "Om {n} dage": "In {n} days", "{n} mangler en: {t}": "{n} nobody yet: {t}", "{n} ting at købe": "{n} things to buy",
  "Fra planer": "From plans", "{n} åbne": "{n} open", "{t} · Indkøb": "{t} · Shopping", "Åbn planen": "Open the plan", "Det må kun far eller mor": "Only a parent can", "Det blev ikke gemt": "It was not saved", "Eller et navn": "Or a name", "Fx Fælles, Mad eller Bilen": "E.g. Shared, Food or The car",
  "{n} varer er på REMA-listen": "{n} items are on the REMA list", "Vælg varer først": "Choose products first", "Vælg en indkøbsliste under Lister først": "Choose a shopping list under Lists first", "{n} ting er på {list}": "{n} things are on {list}", "Skriv hvorhen først": "Write where to first", "Finder ruten …": "Finding the route …", "Ruten kunne ikke findes": "The route could not be found",
  "{car} er klar med {p} % {d} kl. {t}": "{car} is ready with {p} % {d} at {t}", Planer: "Plans", "Slet blokken?": "Delete the block?", "Alt i blokken slettes.": "Everything in the block is deleted.",
  "Ruten findes med OpenStreetMap: stedet I skriver og husets placering sendes til OpenStreetMaps tjenester, når I trykker Find ruten. Hurtigladere langs ruten findes samme sted.": "The route comes from OpenStreetMap: the place you type and the home's position are sent to OpenStreetMap's services when you press Find the route. Fast chargers along it come from the same place.",
  "Ladestop regnes ud fra bilens batteri og et forbrug, der passer til årstiden. Bilen planlægges aldrig under 12 %, og der lades til højst 80 % på vejen.": "Charging stops come from the car's battery and a use that fits the season. The car is never planned below 12 %, and it charges to at most 80 % on the way.",
  "Med EV Planner kan bilen lades hjemme til de billigste timer, så den er klar til afgang.": "With EV Planner the car charges at home in the cheapest hours, ready to leave.",
  "Hjemturen: lad op derude først": "The way home: charge there first", "Bilen er fremme med ca. {p} %. Lad den op på stedet eller på en lader tæt på, før I kører hjem.": "The car arrives with about {p} %. Charge it there or at a charger nearby before driving home.",
};

export default {
  id: "plans",
  views: {
    planer: { module: "lists", title: (ctx) => ctx.t("Planer"), render: pOverview },
    plan: { module: "lists", title: (ctx) => planOf(ctx, parsePath(ctx).pid)?.title || ctx.t("Plan"), render: pPlan },
  },
  acts,
  inputs: {},
  init,
  css,
  en,
};
