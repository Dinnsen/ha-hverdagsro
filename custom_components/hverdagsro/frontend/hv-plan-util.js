/* Hverdagsro – Planlæggeren's shared helpers (0.69.0): ids, dates, people, what people write (the parsers), counting.
   Used by hv-plans.js (the overview, sheets and other pages), hv-plan-note.js (the note) and hv-plan-blocks.js. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";

export const T = (ctx, s, v) => ctx.t(s, v);
export const COLORS = ["#C2415F", "#1F9D74", "#7C5CFF", "#D98A0B", "#1E88C8", "#D1477A"];
export const BLOCKS = {
  budget: ["Budget", "coin", "#3CCB83", "navn og pris, pr. person eller dag"],
  todo: ["Opgaver", "tasks", "#8C6CFF", "i Opgaver, med person og frist"],
  shop: ["Indkøb", "cart", "#3CCB83", "rigtige varer og pris"],
  bring: ["Hvem tager hvad", "people", "#FF8E70", "ret og person"],
  time: ["Tidsplan", "clock", "#4FB3FF", "tider på dagen"],
  pack: ["Pakkeliste", "bag", "#F6C243", "en liste pr. person"],
  drive: ["Kørsel", "car", "#4FB3FF", "rute, bil og ladestop"],
  num: ["Nummereret", "hash", "#C3B4FF", "fx pakkelegsgaver 1–8"],
  list: ["Tjekliste", "check", "#A9A3C4", "en almindelig liste"],
  counts: ["Antal", "hash", "#A9A3C4", "fx voksne og børn"],
  bullet: ["Punktliste", "list", "#A9A3C4", "punkter"],
  table: ["Tabel", "table", "#A9A3C4", "rækker og kolonner"],
  image: ["Billede", "image", "#A9A3C4", "et billede"],
  link: ["Link", "link", "#A9A3C4", "en side på nettet"],
  party: ["Selskab", "party", "#D1477A", "tidsplan, scener, menu og AI"],
};
export const TEXTS = { t: "Titel", h1: "Overskrift", h2: "Underoverskrift", p: "Brødtekst" };
export const LISTS = { list: "Tjekliste", bullet: "Punktliste", num: "Nummereret", counts: "Antal" };
export const SMART = ["todo", "shop", "bring", "time", "pack", "drive", "num", "list", "counts"];

/* ---------------------------------------------------------------- small helpers */
export const nid = (p = "x") => `${p}${Math.random().toString(36).slice(2, 10)}`;
export const pad = (n) => String(n).padStart(2, "0");
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dayOf = (iso) => (iso ? new Date(`${iso}T00:00:00`) : null);
export const today0 = () => dayOf(isoDay(new Date()));
export const daysTo = (iso) => (iso ? Math.round((dayOf(iso) - today0()) / 864e5) : null);
export const kr = (v) => (v == null ? "" : Number(v).toFixed(2).replace(".", ","));
export const clean = (s) => String(s ?? "").replace(/[\u200e\u200f\u200b\ufeff]/g, "").trim();
export const norm = (s) => clean(s).toLowerCase();
export const hasMr = (ctx) => (ctx.hass?.config?.components || []).includes("middagsro");

/* ---------------------------------------------------------------- the stored plans */
export const PLR = (ctx) => ctx.data?.planner || { plans: [], products: {} };
export const allPlans = (ctx) => PLR(ctx).plans || [];
export const planOf = (ctx, id) => allPlans(ctx).find((p) => p.id === id);
export const lastDay = (p) => (p.days || []).map((d) => d.date).filter(Boolean).sort().pop() || null;
export const firstDay = (p) => (p.days || []).map((d) => d.date).filter(Boolean).sort()[0] || null;
// Over: its last day was before yesterday. Archived by hand, or over: in Arkiv.
export const isOver = (p) => {
  const last = lastDay(p);
  return !!last && daysTo(last) < -1;
};
export const inArchive = (p) => p.kind === "plan" && (p.archived || isOver(p));
export const activePlans = (ctx) => allPlans(ctx).filter((p) => p.kind !== "template" && !inArchive(p));

export const findIn = (next, pid) => next.plans.find((p) => p.id === pid);
export function blockOf(plan, bid) {
  return (plan?.blocks || []).find((b) => b.id === bid);
}
export function itemOf(plan, iid) {
  for (const b of plan?.blocks || []) {
    const it = (b.items || []).find((i) => i.id === iid);
    if (it) return [b, it];
  }
  return [null, null];
}
export const blank = (type, day = null, extra = {}) => ({ id: nid("b"), type, day, title: "", text: "", items: [], lists: [], drive: null, ...extra });
export const item = (extra = {}) => ({ id: nid("i"), text: "", done: false, who: [], due: null, qty: 1, price: null, product: null, time: null, list: null, value: "", ...extra });

/* ---------------------------------------------------------------- people */
export function memberByName(ctx, word) {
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
export const memberOf = (ctx, w) => ctx.member(w) || memberByName(ctx, w);
export const whoName = (ctx, w) => memberOf(ctx, w)?.name || w;
export function whoChips(ctx, who, missing = true) {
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
export const WD = ["man", "tir", "ons", "tor", "fre", "lør", "søn"];
export function takeDate(text) {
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
export function takeTime(text) {
  const m = clean(text).match(/^(?:kl\.?\s*)?(\d{1,2})(?:[.:](\d{2}))?\s*:?\s+(.+)$/i);
  if (!m || +m[1] > 23) return null;
  return { time: `${pad(+m[1])}:${m[2] || "00"}`, text: clean(m[3]) };
}
/* Shopping: "fløde 2", "2 fløde", "Fløde 1 liter: 2x3,95 = 7,9", "Rødkål 4kr", "Fiskefilet 3x15". */
export const NUM = "(\\d+(?:[.,]\\d+)?)";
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
export function parseBring(ctx, raw) {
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
export function parseTodo(ctx, raw) {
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
export function parseFor(ctx, type, raw) {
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
export function stats(plan) {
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
export const unitPrice = (i) => (i.product?.price != null ? i.product.price : i.price);
export const lineSum = (i) => (unitPrice(i) != null ? unitPrice(i) * (i.qty || 1) : null);
export function nextDay(plan) {
  const up = (plan.days || []).filter((d) => d.date && daysTo(d.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  return up[0] || null;
}
export function dayLine(ctx, d) {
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
export const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
export const MON = ["JAN", "FEB", "MAR", "APR", "MAJ", "JUN", "JUL", "AUG", "SEP", "OKT", "NOV", "DEC"];
export const dateTile = (d, color) => `<span class="pn-dt" style="--pc:${esc(color)}"><b>${d?.date ? dayOf(d.date).getDate() : "–"}</b><small>${d?.date ? MON[dayOf(d.date).getMonth()] : ""}</small></span>`;



/* ---------------------------------------------------------------- whose plan (0.69.0)
   No owner: the family's – grown-ups edit, everybody ticks. A member's own plan: the owner and those it is shared with
   see and edit it (Home Assistant only sends the plans the user may see). */
/* A product from Middagsro's search (the shop it is from comes along). */
export const prodOf = (h) => ({ id: String(h.id), name: h.name, price: h.price ?? null, image: h.image || null, store: h.store || null, entry: h.entry_id || null });
/* Which shop the hits are from, and a warning when the chosen shop is not working. */
export function fromLine(ctx, hits) {
  const h = hits?.[0];
  if (!h?.store) return "";
  return h.wanted
    ? `<p class="pn-from warn">${esc(T(ctx, "{w} svarer ikke – varerne er fra {s}", { w: h.wanted, s: h.store }))}</p>`
    : `<p class="pn-from">${esc(T(ctx, "Fra {s}", { s: h.store }))}</p>`;
}
export const ownerOf = (ctx, p) => (p?.owner && ctx.member(p.owner) ? p.owner : null);
export function canEdit(ctx, p) {
  if (!p) return false;
  const owner = ownerOf(ctx, p);
  if (!owner) return !!ctx.isParent;
  const me = ctx.me?.id || ctx.data?.me;
  return !!me && (me === owner || (p.shared || []).includes(me));
}
export function canShare(ctx, p) {
  const owner = ownerOf(ctx, p);
  if (!owner) return !!ctx.isParent;
  return (ctx.me?.id || ctx.data?.me) === owner;
}
export const myId = (ctx) => ctx.me?.id || ctx.data?.me || null;

/* ---------------------------------------------------------------- the time plan: the day before or after */
const OFFS = [
  [/\b(?:dagen|aftenen|morgenen)\s+før\b/i, -1],
  [/\b(?:to|2)\s+dage\s+før\b/i, -2],
  [/\bdagen\s+efter\b/i, 1],
];
export function takeOffset(text) {
  for (const [re, n] of OFFS) if (re.test(text)) return { text: clean(text.replace(re, " ").replace(/\s{2,}/g, " ")), offset: n };
  return { text: clean(text), offset: 0 };
}
/* "dagen før kl 12 lav and", "17.00 Spise", "kl 9 hjem til mormor" */
export function parseTime(raw) {
  const { text, offset } = takeOffset(raw);
  const m = text.match(/^(.*?)(?:\s|^)(?:kl\.?\s*)?(\d{1,2})(?:[.:](\d{2}))?(?:\s|$)(.*)$/i);
  if (m && +m[2] <= 23 && (m[1] === "" || /kl\.?\s*$/i.test(m[1]) || !m[4])) {
    const words = clean(`${m[1].replace(/kl\.?\s*$/i, "")} ${m[4]}`);
    return { time: `${pad(+m[2])}:${m[3] || "00"}`, text: cap(words), offset };
  }
  const t = takeTime(text);
  return t ? { ...t, text: cap(t.text), offset } : { text: cap(text), time: null, offset };
}

/* ---------------------------------------------------------------- budget */
export const UNITS = { total: "i alt", person: "pr. person", day: "pr. dag", person_day: "pr. person pr. dag" };
const MONEY = /(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:kr\.?|,-|dkk)?/i;
export const money = (s) => {
  const t = String(s ?? "").trim();
  if (!t) return null;
  const n = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(",", ".");
  const v = Number(n);
  return Number.isFinite(v) ? v : null;
};
/* "Badeland 150 pp", "Mad 400 pr dag", "Liftkort 350 pp/dag", "Is 25 pp pd valgfri", "Hytte 3.600", a link anywhere */
export function parseBudget(raw) {
  let t = clean(raw), link = "", unit = "total", opt = false;
  t = t.replace(/https?:\/\/\S+/i, (m) => ((link = m), " "));
  if (/\b(valgfri|måske|evt\.?)\b|\?$/i.test(t)) {
    opt = true;
    t = t.replace(/\b(valgfri|måske|evt\.?)\b|\?$/gi, " ");
  }
  const pp = /\b(pp|pr\.?\s*(?:person|pers|mand|stk)|per\s+person|\/person)\b/i, pd = /\b(pd|pr\.?\s*dag|per\s+dag|\/dag|om dagen)\b/i;
  const hasP = pp.test(t), hasD = pd.test(t) || /pp\/dag/i.test(t);
  t = t.replace(/pp\/dag/i, " ").replace(pp, " ").replace(pd, " ");
  unit = hasP && hasD ? "person_day" : hasP ? "person" : hasD ? "day" : "total";
  let price = null;
  const m = t.match(new RegExp(`^(.*?)\\s*:?\\s*${MONEY.source}\\s*$`, "i")) || t.match(new RegExp(`^${MONEY.source}\\s+(.*)$`, "i"));
  if (m) {
    if (/^\d/.test(m[0]) && m.length === 3 && !t.match(new RegExp(`^(.*?)\\s*:?\\s*${MONEY.source}\\s*$`, "i"))) {
      price = money(m[1]);
      t = m[2];
    } else {
      price = money(m[2]);
      t = m[1];
    }
  }
  return { text: cap(clean(t.replace(/\s{2,}/g, " ").replace(/[:,-]\s*$/, ""))), price, unit, opt, link };
}
export function budgetCount(p, b) {
  const people = b.budget?.people || null;
  const daysN = b.budget?.days || (p.days || []).length || null;
  return { people: people || 1, days: daysN || 1, peopleSet: !!people, daysSet: !!(b.budget?.days || (p.days || []).length) };
}
export function budgetLine(p, b, i) {
  const { people, days } = budgetCount(p, b);
  const unit = i.pick === "b" && i.alt ? i.alt.price : i.price;
  if (unit == null) return { each: null, total: null, calc: "" };
  const mul = i.unit === "person" ? people : i.unit === "day" ? days : i.unit === "person_day" ? people * days : 1;
  const parts = i.unit === "person" ? [people] : i.unit === "day" ? [days] : i.unit === "person_day" ? [people, days] : [];
  return { each: unit, total: unit * mul, calc: parts.length ? `${fmtKr(unit)} × ${parts.join(" × ")}` : "" };
}
export function budgetSum(p, b, extra = []) {
  let total = 0, paid = 0, opt = 0;
  for (const i of b.items || []) {
    const l = budgetLine(p, b, i);
    if (l.total == null) continue;
    if (i.opt) opt += l.total;
    else {
      total += l.total;
      if (i.done) paid += l.total;
    }
  }
  for (const x of extra) total += x;
  return { total, paid, opt };
}
export const fmtKr = (v) => (v == null ? "" : Math.round(v) === v || Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("da-DK") : Number(v).toFixed(2).replace(".", ","));

/* ---------------------------------------------------------------- a plan as text (Del som note) */
export function planText(ctx, p, onlyBlock = null) {
  const out = [];
  const day = (id) => (p.days || []).find((d) => d.id === id);
  const line = (b) => {
    const items = b.items || [];
    const head = b.title || (TEXTS[b.type] ? "" : T(ctx, BLOCKS[b.type]?.[0] || ""));
    const rows = [];
    if (TEXTS[b.type]) return b.text ? [b.text] : [];
    if (b.type === "table") return (b.table?.rows || []).map((r) => r.join(" | "));
    if (b.type === "party") return (b.party?.steps || []).map((x) => `${x.t.replace(":", ".")} ${x.title}`);
    if (b.type === "link") return b.link?.url ? [[b.link.title, b.link.url].filter(Boolean).join(" – ")] : [];
    if (b.type === "image") return b.image?.caption ? [`[${b.image.caption}]`] : [];
    if (b.type === "drive") return b.drive?.to ? [`${head}: ${b.drive.to}`] : [];
    if (b.type === "pack") {
      for (const l of b.lists || []) {
        rows.push(`${l.name}:`);
        for (const i of items.filter((x) => x.list === l.id)) rows.push(`${i.done ? "☑" : "☐"} ${i.text}`);
      }
    } else
      items.forEach((i, k) => {
        if (b.type === "num") rows.push(`${k + 1}. ${i.text}`);
        else if (b.type === "bullet") rows.push(`• ${i.text}`);
        else if (b.type === "counts") rows.push(`${i.text}: ${i.value || ""}`);
        else if (b.type === "time") rows.push(`${(i.time || "").replace(":", ".")} ${i.text}`);
        else if (b.type === "bring") rows.push(`${i.text}: ${(i.who || []).map((w) => whoName(ctx, w)).join(" og ") || T(ctx, "Mangler en")}`);
        else if (b.type === "budget") {
          const l = budgetLine(p, b, i);
          rows.push(`${i.done ? "☑" : "☐"} ${i.text}${l.total != null ? `: ${fmtKr(l.total)} kr` : ""}`);
        } else rows.push(`${i.done ? "☑" : "☐"} ${i.text}${b.type === "shop" && (i.qty || 1) > 1 ? ` ×${i.qty}` : ""}`);
      });
    return [head ? `${head}:` : "", ...rows].filter((x) => x !== "");
  };
  if (onlyBlock) return [p.title, "", ...line(onlyBlock)].join("\n").trim();
  out.push(p.title || "");
  const general = (p.blocks || []).filter((b) => !b.day || !day(b.day));
  for (const b of general) out.push("", ...line(b));
  for (const d of p.days || []) {
    out.push("", "", `${d.name}${d.date ? ` (${dayOf(d.date).getDate()}/${dayOf(d.date).getMonth() + 1})` : ""}`);
    for (const b of (p.blocks || []).filter((x) => x.day === d.id)) out.push("", ...line(b));
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
