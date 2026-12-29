/* Hverdagsro – Planlæggeren (0.68.0 design round 12, 0.69.0 round 13 "Planlæggeren som note").
   The overview (Planer), the sheets (a day, a person and date, a product, new plans, more) and what other pages show
   (Hjem, Opgaver, Lister, the + field). A plan itself is a note: hv-plan-note.js; its blocks: hv-plan-blocks.js; the
   live connection (several people at once, presence): hv-plan-live.js; shared helpers: hv-plan-util.js.

   A plan is the family's (grown-ups edit, everybody ticks) or a member's own, shared with whom they choose; Home
   Assistant only sends the plans the user may see, and tells those it is shared with when it changes.

   Exports for other pages: homeCard (Hjem), tasksCard (Opgaver), shopLists / shopCard (Lister), quickRows and
   quickShop (+ field). */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { own } from "./hv-text.js";
import { evDomain } from "./hv-energy.js";
import * as L from "./hv-plan-live.js";
import { noteView, initNote, shareSheet, shareOut, insertSheet, timeChange, searchProducts, addFromField } from "./hv-plan-note.js";
import { UI, blockHtml, checkBtn, carsFor, productCards, PRODUCTS, dueText, minToHm, hmToMin } from "./hv-plan-blocks.js";

import {
  T,
  COLORS,
  BLOCKS,
  TEXTS,
  SMART,
  nid,
  pad,
  isoDay,
  dayOf,
  today0,
  daysTo,
  kr,
  clean,
  norm,
  hasMr,
  PLR,
  allPlans,
  planOf,
  lastDay,
  firstDay,
  isOver,
  inArchive,
  activePlans,
  findIn,
  blockOf,
  itemOf,
  blank,
  item,
  memberByName,
  parseWho,
  memberOf,
  whoName,
  whoChips,
  WD,
  takeDate,
  takeTime,
  NUM,
  parseShop,
  parseBring,
  parseTodo,
  parseFor,
  parseNote,
  stats,
  unitPrice,
  lineSum,
  nextDay,
  dayLine,
  cap,
  MON,
  dateTile,
  canEdit,
  canShare,
  ownerOf,
  myId,
  UNITS,
  prodOf,
  fromLine,
} from "./hv-plan-util.js";
import { partyFor, partySettingsHtml, GO as PARTY_GO } from "./hv-party-plan.js";

const commit = (ctx, fn) => L.commit(ctx, fn);

/* ---------------------------------------------------------------- module state */
let TAB = "aktive"; // overview: aktive | skabeloner | arkiv | selskab (0.87.0, parents)
let MINE = null; // a new plan: the family's (false) or my own (true); null: kids their own, grown-ups the family's
const OPEN = UI.open;
const PACK = UI.pack;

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
    ${cardWho(ctx, p)}
  </button>`;
}
/* Whose plan, who it is shared with, and who changed it last. */
function cardWho(ctx, p) {
  const owner = ownerOf(ctx, p);
  const me = myId(ctx);
  const bits = [];
  if (owner) {
    const others = [owner, ...(p.shared || [])].filter((id, i, a) => ctx.member(id) && id !== me && a.indexOf(id) === i);
    bits.push(`<span class="pn-cown">${svg(others.length ? "people" : "lock")}${others.length ? others.map((id) => ctx.avatar(id, "xs")).join("") : esc(T(ctx, "Kun dig"))}</span>`);
  }
  const e = p.edited;
  if (e?.by && e.by !== me && ctx.member(e.by) && e.at) {
    const mins = Math.round((Date.now() - new Date(e.at)) / 60000);
    if (mins < 60 * 24) bits.push(`<span class="pn-cedit">${esc(T(ctx, "{n} ændrede {w}", { n: ctx.member(e.by).name.split(" ")[0], w: mins < 1 ? T(ctx, "lige nu") : mins < 60 ? T(ctx, "for {n} min siden", { n: mins }) : T(ctx, "kl. {t}", { t: ctx.fmt.time(new Date(e.at)) }) }))}</span>`);
  }
  return bits.length ? `<span class="pn-cwho">${bits.join("")}</span>` : "";
}
const mineDefault = (ctx) => (MINE == null ? !ctx.isParent : MINE);
const pOverview = own("plans", (ctx) => {
  const plans = allPlans(ctx);
  const active = activePlans(ctx).sort((a, b) => (firstDay(a) || "9999").localeCompare(firstDay(b) || "9999"));
  const temps = [...plans.filter((p) => p.kind === "template"), ...STARTERS(ctx).filter((s) => !plans.some((p) => p.kind === "template" && p.title === s.title))];
  const arch = plans.filter(inArchive);
  const tabs = [["aktive", T(ctx, "I gang · {n}", { n: active.length })], ["skabeloner", T(ctx, "Skabeloner · {n}", { n: temps.length })], ["arkiv", T(ctx, "Arkiv")]];
  // 0.87.0: what every party uses (the Selskab block's link opens it)
  if (ctx.isParent) tabs.push(["selskab", T(ctx, "Selskab")]);
  if (PARTY_GO.tab) {
    TAB = PARTY_GO.tab;
    PARTY_GO.tab = null;
  }
  if (TAB === "selskab" && !ctx.isParent) TAB = "aktive";
  let body = "";
  if (TAB === "selskab") {
    body = partySettingsHtml(ctx);
  } else if (TAB === "skabeloner") {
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
  const mine = mineDefault(ctx);
  const starts = ctx.isParent || myId(ctx)
    ? `<div class="pn-starts"><span class="pn-k">${esc(T(ctx, "Start en ny plan"))}</span>
      ${ctx.isParent && myId(ctx) ? `<div class="pn-seg pn-whose"><button data-act="pn-mine" data-v="0" aria-pressed="${!mine}">${svg("home")}${esc(T(ctx, "Familiens"))}</button><button data-act="pn-mine" data-v="1" aria-pressed="${mine}">${svg("lock")}${esc(T(ctx, "Kun min"))}</button></div>` : ""}
      <div class="pn-sgrid">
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
      blocks: [blank("party", "d1", { title: T(ctx, "Festen"), party: partyFor(ctx, "fodselsdag") }), blank("counts", "d1", { items: [item({ text: T(ctx, "Voksne"), value: "" }), item({ text: T(ctx, "Børn"), value: "" })] }), blank("bring", "d1"), blank("shop", "d1"), blank("todo", null, { items: [item({ text: T(ctx, "Invitationer") }), item({ text: T(ctx, "Gave") })] })],
    },
    {
      id: "s-julefrokost",
      kind: "starter",
      title: T(ctx, "Julefrokost"),
      color: "#C2415F",
      days: [{ id: "d1", name: T(ctx, "Julefrokost"), date: null, from: null, to: null, place: "", cal: null, uid: null }],
      blocks: [blank("party", "d1", { title: T(ctx, "Aftenen"), party: partyFor(ctx, "julefrokost") }), blank("counts", "d1", { items: [item({ text: T(ctx, "Voksne"), value: "" }), item({ text: T(ctx, "Børn"), value: "" })] }), blank("bring", "d1"), blank("shop", "d1"), blank("num", "d1", { title: T(ctx, "Pakkelegsgaver") })],
    },
    // 0.86.0: Selskab – the evening is carried out by Home Assistant (party.py)
    {
      id: "s-nytar",
      kind: "starter",
      title: T(ctx, "Nytårsaften"),
      color: "#B8860B",
      days: [{ id: "d1", name: T(ctx, "Nytårsaften"), date: null, from: null, to: null, place: "", cal: null, uid: null }],
      blocks: [blank("party", "d1", { title: T(ctx, "Aftenen"), party: partyFor(ctx, "nytar") }), blank("counts", "d1", { items: [item({ text: T(ctx, "Voksne"), value: "" }), item({ text: T(ctx, "Børn"), value: "" })] }), blank("shop", "d1"), blank("todo", null, { items: [item({ text: T(ctx, "Køb fyrværkeri") }), item({ text: T(ctx, "Champagne på køl") })] })],
    },
    {
      id: "s-jul",
      kind: "starter",
      title: T(ctx, "Juleaften"),
      color: "#C2415F",
      days: [{ id: "d1", name: T(ctx, "Juleaften"), date: null, from: null, to: null, place: "", cal: null, uid: null }],
      blocks: [blank("party", "d1", { title: T(ctx, "Aftenen"), party: partyFor(ctx, "jul") }), blank("counts", "d1", { items: [item({ text: T(ctx, "Voksne"), value: "" }), item({ text: T(ctx, "Børn"), value: "" })] }), blank("shop", "d1"), blank("bring", "d1")],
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
      ? fromLine(ctx, hits) + hits
          .slice(0, 8)
          .map((h, i) => `<button class="pn-hit" data-i="${i}" aria-pressed="${String(chosen?.id) === String(h.id)}"><span class="pn-pic">${h.image ? `<img src="${esc(h.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}</span><span><b>${esc(h.name)}</b><small>${esc([h.underline, h.offer ? T(ctx, "tilbud") : ""].filter(Boolean).join(" · "))}</small></span><b>${h.price != null ? kr(h.price) : ""}</b></button>`)
          .join("")
      : `<p class="t-sub">${esc(T(ctx, "Ingen varer fundet"))}</p>`;
    use.disabled = !chosen;
    use.textContent = chosen ? T(ctx, "Brug {n}", { n: chosen.name }) + (chosen.price != null ? ` · ${kr(chosen.price)} kr` : "") : T(ctx, "Vælg en vare");
  };
  let seq = 0;
  const search = async (q) => {
    if (clean(q).length < 2) return;
    // an answer for an older word, coming late, is thrown away (it used to overwrite the newer one)
    const mine = ++seq;
    const found = await searchProducts(ctx, q);
    if (mine !== seq) return;
    hits = found || [];
    paint();
  };
  s.el.querySelector(".pn-search input").addEventListener("input", (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => search(e.target.value), 300);
  });
  box.addEventListener("click", (e) => {
    const h = hits[+e.target.closest("[data-i]")?.dataset.i];
    if (!h) return;
    chosen = prodOf(h);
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
  const mine = mineDefault(ctx) && myId(ctx);
  plan = { ...plan, owner: plan.owner !== undefined ? plan.owner : mine ? myId(ctx) : null, shared: plan.shared || [] };
  if (!plan.owner && !ctx.isParent) plan.owner = myId(ctx);
  const id = await L.createPlan(ctx, plan);
  if (id) ctx.go(`plan:${id}`);
}
function noteSheet(ctx, pid = null) {
  const s = ctx.sheet(`<div class="pn-sh"><h2>${esc(pid ? T(ctx, "Indsæt fra Noter") : T(ctx, "Ny plan fra Noter"))}</h2><p class="t-sub">${esc(T(ctx, "Kopiér en note og sæt den ind. Overskrifter, tjeklister, »Ret: person« og tider bliver til blokke."))}</p>
    <textarea class="pn-notein" rows="10" placeholder="${esc(T(ctx, "Jul og nytår\n\nTodos:\n- [ ] Handle ind\n\nJuleaften\nAnd: Mormor og morfar\n17:00: Spise"))}"></textarea>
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
  const edit = canEdit(ctx, p);
  const s = ctx.sheet(`<div class="pn-sh"><h2>${esc(p.title)}</h2><div class="pn-more">
    <button data-a="share">${svg("share")}${esc(T(ctx, "Del"))}</button>
    <button data-a="copy">${svg("copy")}${esc(T(ctx, "Kopiér planen"))}</button>
    ${p.kind === "template" || !edit ? "" : `<button data-a="temp">${svg("star")}${esc(T(ctx, "Gem som skabelon"))}</button>`}
    ${p.kind === "template" || !edit ? "" : `<button data-a="arch">${svg("archive")}${esc(p.archived ? T(ctx, "Tag ud af arkivet") : T(ctx, "Arkivér"))}</button>`}
    ${edit ? `<div class="pn-colors">${COLORS.map((c) => `<button data-c="${c}" style="background:${c}" aria-label="${esc(T(ctx, "Farve"))}" aria-pressed="${p.color === c}"></button>`).join("")}</div>` : ""}
    ${canShare(ctx, p) ? `<button data-a="del" class="danger">${svg("trash")}${esc(T(ctx, "Slet planen"))}</button>` : ""}</div></div>`);
  s.el.addEventListener("click", async (e) => {
    const c = e.target.closest("[data-c]")?.dataset.c;
    if (c) {
      s.close();
      return commit(ctx, (n) => (findIn(n, pid).color = c));
    }
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (!a) return;
    s.close();
    if (a === "share") return shareSheet(ctx, pid);
    if (a === "copy") return createPlan(ctx, { ...copyOf(p, false), title: T(ctx, "{t} (kopi)", { t: p.title }) });
    if (a === "temp") {
      await commit(ctx, (n) => n.plans.push({ ...copyOf(p, true), kind: "template", owner: ownerOf(ctx, p), shared: p.shared || [] }));
      return ctx.toast(T(ctx, "Gemt som skabelon"));
    }
    if (a === "arch") {
      await commit(ctx, (n) => (findIn(n, pid).archived = !p.archived));
      return ctx.toast(p.archived ? T(ctx, "Planen er tilbage") : T(ctx, "Planen er arkiveret"));
    }
    if (a === "del")
      ctx.confirm(T(ctx, "Slet planen?"), T(ctx, "»{t}« slettes med alt i den. Aftaler i kalenderen bliver.", { t: p.title }), T(ctx, "Slet"), async () => {
        await L.deletePlan(ctx, pid);
        ctx.go("planer");
      });
  });
}

/* ---------------------------------------------------------------- adding from a field (in a block, or the + field) */
async function addTo(ctx, pid, bid, raw, listId = null, extra = {}) {
  return addFromField(ctx, pid, bid, raw, { ...(listId ? { list: listId } : {}), ...extra });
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
  const said = norm(raw);
  const rows = [];
  for (const p of activePlans(ctx).filter((x) => canEdit(ctx, x))) {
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
  const last = [...(p.blocks || [])].reverse().find((x) => (x.day || null) === (day || null));
  L.op(ctx, pid, [{ op: "block", block: b, after: last?.id ?? null }], { quiet: true });
  return b.id;
}

/* The + field's shopping for a plan ("jul kartofler"): where it goes, so hv-qsheet can show the shop's products. */
export const quickShop = own("plans", (ctx, raw, dayPick = null) => {
  const said = norm(raw);
  for (const p of activePlans(ctx).filter((x) => canEdit(ctx, x))) {
    const hit = keysOf(p).find((x) => said.startsWith(`${x.k} `) || said.startsWith(`${x.k}:`));
    if (!hit) continue;
    const rest = clean(raw.slice(hit.k.length).replace(/^\s*:?\s*/, ""));
    if (!rest) continue;
    const target = guessTarget(ctx, p, hit.day, rest);
    if (target?.type !== "shop") continue;
    const shopDays = (p.days || []).filter((d) => (p.blocks || []).some((b) => b.type === "shop" && b.day === d.id));
    const days = shopDays.length ? shopDays : p.days || [];
    const day = dayPick && days.some((d) => d.id === dayPick) ? dayPick : target.day || days[0]?.id || null;
    const { text, qty } = parseShop(target.text);
    return {
      plan: p,
      days,
      day,
      text,
      qty,
      where: [T(ctx, "Indkøb"), days.find((d) => d.id === day)?.name, p.title].filter(Boolean).join(" · "),
      add: async (product = null) => {
        const bid = await ensureBlock(ctx, p.id, day, "shop");
        await addTo(ctx, p.id, bid, `${qty > 1 ? `${qty} ` : ""}${text}`, null, product ? { product } : {});
        if (product) L.commit(ctx, (n) => (n.products[norm(text)] = product));
        ctx.toast(T(ctx, "Tilføjet til {w}", { w: [T(ctx, "Indkøb"), days.find((d) => d.id === day)?.name, p.title].filter(Boolean).join(" · ") }));
        return true;
      },
    };
  }
  return null;
});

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
    .map(([p, i]) => `<div class="pn-row">${checkBtn(p, i)}<button class="pn-it col" data-go="plan:${esc(p.id)}/opgaver"><span class="pn-tx">${esc(i.text)}</span><small class="pn-ptag" style="--pc:${esc(p.color)}">${esc(p.title)}${i.due ? ` · ${esc(dueText(ctx, i.due))}` : ""}</small></button><span class="pn-whos">${whoChips(ctx, i.who, false)}</span></div>`)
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
      return `<div class="pn-lsec"><span class="pn-k">${esc([d?.name, b.title].filter(Boolean).join(" · ") || T(ctx, "Indkøb"))} · ${b.items.filter((i) => !i.done).length}</span>${blockHtml(ctx, p, b, false, d).replace(/<div class="pn-bh">[\s\S]*?<\/span><\/div>/, "")}</div>`;
    })
    .join("")}</section>`;
});

/* ---------------------------------------------------------------- acts */
const P = (ctx, id) => planOf(ctx, id);
const B = (p, bid) => (p?.blocks || []).find((b) => b.id === bid);
const I = (b, iid) => (b?.items || []).find((i) => i.id === iid);
const acts = {
  "pn-tab"(el, e, ctx) {
    TAB = el.dataset.id;
    ctx.render(true);
  },
  "pn-mine"(el, e, ctx) {
    MINE = el.dataset.v === "1";
    ctx.render(true);
  },
  "pn-new"(el, e, ctx) {
    const how = el.dataset.how;
    if (how === "cal") return fromCalendar(ctx);
    if (how === "temp") return templateSheet(ctx);
    if (how === "note") return noteSheet(ctx);
    createPlan(ctx, { id: nid("p"), title: "", color: COLORS[allPlans(ctx).length % COLORS.length], kind: "plan", archived: false, created: isoDay(new Date()), days: [], blocks: [blank("p")] });
  },
  "pn-use"(el, e, ctx) {
    const t = [...allPlans(ctx), ...STARTERS(ctx)].find((x) => x.id === el.dataset.id);
    if (t) useTemplate(ctx, t);
  },
  "pn-open"(el, e, ctx) {
    ctx.go(`plan:${el.dataset.id}`);
  },
  "pn-copy"(el, e, ctx) {
    const p = planOf(ctx, el.dataset.id);
    if (p) createPlan(ctx, { ...copyOf(p, true), title: p.title });
  },
  "pn-more"(el, e, ctx) {
    moreSheet(ctx, el.dataset.id);
  },
  "pn-share"(el, e, ctx) {
    shareSheet(ctx, el.dataset.id);
  },
  "pn-day"(el, e, ctx) {
    daySheet(ctx, el.dataset.id, el.dataset.day);
  },
  "pn-check"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan);
    const [, it] = itemOf(p, el.dataset.id);
    if (it) L.check(ctx, p.id, it.id, !it.done);
  },
  "pn-who"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan);
    if (canEdit(ctx, p)) itemSheet(ctx, el.dataset.plan, el.dataset.id);
  },
  "pn-qty"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan);
    const [b, it] = itemOf(p, el.dataset.id);
    if (it) L.op(ctx, p.id, [{ op: "item", block: b.id, item: { id: it.id, qty: Math.max(1, Math.min(99, Math.round((it.qty || 1) + +el.dataset.d))) } }]);
  },
  "pn-val"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan), b = B(p, el.dataset.blk), it = I(b, el.dataset.id);
    if (!it) return;
    const n = Math.max(0, (parseInt(it.value, 10) || 0) + +el.dataset.d);
    L.op(ctx, p.id, [{ op: "item", block: b.id, item: { id: it.id, value: String(n) } }]);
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
      PACK[bid] = id;
      L.op(ctx, pid, [{ op: "block", block: { id: bid, lists: [...(b.lists || []), { id, name: clean(name).slice(0, 40), member }] } }]);
    };
    s.el.querySelectorAll("[data-m]").forEach((x) => x.addEventListener("click", () => add(ctx.member(x.dataset.m).name.split(" ")[0], x.dataset.m)));
    s.el.querySelector("form").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const nm = clean(new FormData(ev.target).get("name"));
      if (nm) add(nm, memberByName(ctx, nm)?.id || null);
    });
  },
  "pn-newline"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan), b = B(p, el.dataset.blk);
    if (!b) return;
    const ni = item(el.dataset.list ? { list: el.dataset.list } : {});
    L.op(ctx, p.id, [{ op: "item", block: b.id, item: ni }]);
    focusLater(ctx, ni.id);
  },
  "pn-ghost"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan);
    if (!p) return;
    const day = el.dataset.day || null;
    const last = [...(p.blocks || [])].reverse().find((x) => (day ? x.day === day : !x.day || !(p.days || []).some((d) => d.id === x.day)));
    if (last && TEXTS[last.type] && !clean(last.text)) return focusLater(ctx, last.id);
    const nb = blank("p", day);
    L.op(ctx, p.id, [{ op: "block", block: nb, after: last?.id ?? null }]);
    focusLater(ctx, nb.id);
  },
  "pn-idel"(el, e, ctx) {
    L.op(ctx, el.dataset.plan, [{ op: "item_del", block: el.dataset.blk, id: el.dataset.id }]);
  },
  "pn-pexp"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan);
    if (!canEdit(ctx, p) || !hasMr(ctx)) return;
    UI.exp = UI.exp === el.dataset.id ? null : el.dataset.id;
    UI.qty = null;
    ctx.render(true);
  },
  /* 0.72.0: "2 stk" opens a big stepper; a tap anywhere else closes it again */
  "pn-qopen"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan);
    if (!canEdit(ctx, p)) return;
    UI.qty = el.dataset.id;
    ctx.render(true);
    const host = ctx.host;
    if (!host || host._pnQty) return;
    const off = (ev) => {
      if (ev.composedPath().some((x) => x.classList?.contains?.("pn-qs"))) return;
      host.removeEventListener("pointerdown", off, true);
      host._pnQty = null;
      if (!UI.qty) return;
      UI.qty = null;
      setTimeout(() => ctx.render(true), 0);
    };
    host._pnQty = off;
    host.addEventListener("pointerdown", off, true);
  },
  /* 0.72.0: a product chosen by mistake is taken off again in the chooser */
  "pn-punset"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan);
    const [b, it] = itemOf(p, el.dataset.id);
    if (!it || !canEdit(ctx, p)) return;
    L.op(ctx, p.id, [{ op: "item", block: b.id, item: { id: it.id, product: null } }]);
  },
  "pn-time"(el, e, ctx) {
    UI.timeEd = UI.timeEd === el.dataset.id ? null : el.dataset.id;
    ctx.render(true);
  },
  "pn-tstep"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan);
    const [, it] = itemOf(p, el.dataset.id);
    const t = hmToMin(it?.time) ?? 12 * 60;
    timeChange(ctx, p.id, it.id, minToHm(t + +el.dataset.d));
  },
  "pn-toff"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan);
    const [, it] = itemOf(p, el.dataset.id);
    if (it) timeChange(ctx, p.id, it.id, it.time || null, +el.dataset.o);
  },
  "pn-unit"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan), b = B(p, el.dataset.blk), it = I(b, el.dataset.id);
    if (!it) return;
    const order = ["total", "person", "day", "person_day", "opt"];
    const cur = it.opt ? "opt" : it.unit || "total";
    const next = order[(order.indexOf(cur) + 1) % order.length];
    L.op(ctx, p.id, [{ op: "item", block: b.id, item: { id: it.id, ...(next === "opt" ? { opt: true } : { opt: false, unit: next }) } }]);
  },
  "pn-pick"(el, e, ctx) {
    L.op(ctx, el.dataset.plan, [{ op: "item", block: el.dataset.blk, item: { id: el.dataset.id, pick: el.dataset.v } }]);
  },
  "pn-trow"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan), b = B(p, el.dataset.blk);
    const rows = JSON.parse(JSON.stringify(b?.table?.rows || [["", ""], ["", ""]]));
    if (+el.dataset.d > 0 && rows.length < 30) rows.push(Array(rows[0]?.length || 2).fill(""));
    else if (+el.dataset.d < 0 && rows.length > 1) rows.pop();
    L.op(ctx, p.id, [{ op: "block", block: { id: b.id, table: { rows } } }]);
  },
  "pn-tcol"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan), b = B(p, el.dataset.blk);
    let rows = JSON.parse(JSON.stringify(b?.table?.rows || [["", ""], ["", ""]]));
    const cols = Math.max(...rows.map((r) => r.length));
    if (+el.dataset.d > 0 && cols < 8) rows = rows.map((r) => [...r, ""]);
    else if (+el.dataset.d < 0 && cols > 1) rows = rows.map((r) => r.slice(0, cols - 1));
    L.op(ctx, p.id, [{ op: "block", block: { id: b.id, table: { rows } } }]);
  },
  "pn-bmenu"(el, e, ctx) {
    blockMenu(ctx, el.dataset.plan, el.dataset.blk);
  },
  async "pn-send"(el, e, ctx) {
    const p = planOf(ctx, el.dataset.plan), b = blockOf(p, el.dataset.id);
    const open = (b?.items || []).filter((i) => !i.done);
    if (!open.length) return;
    const todo = (ctx.data.settings.todo || []).find((id) => /indk|shop|handle|grocer/i.test(`${id} ${ctx.name(id)}`)) || (ctx.data.settings.todo || [])[0];
    const toTodo = async (items) => {
      let k = 0;
      for (const i of items) {
        try {
          await ctx.call("todo", "add_item", { entity_id: todo, item: i.qty > 1 ? `${i.qty}× ${i.text}` : i.text });
          k++;
        } catch (err) {
          console.error("Hverdagsro:", err);
        }
      }
      return k;
    };
    if (hasMr(ctx)) {
      // 0.72.0: every line goes: a chosen product as the product, the rest as text on the same shop's list
      const shop = open.find((x) => x.product?.store)?.product.store;
      const entry = open.find((x) => x.product?.entry)?.product.entry;
      let n = 0;
      const left = [];
      for (const i of open) {
        const amount = Math.max(1, Math.round(i.qty || 1));
        try {
          if (i.product) await mrCall(ctx, "middagsro/list/add", { product_id: Number(i.product.id), amount, ...(i.product.entry ? { entry_id: i.product.entry } : {}) });
          else if (i.text.trim()) await mrCall(ctx, "middagsro/list/add", { name: i.text.trim(), amount, ...(entry ? { entry_id: entry } : {}) });
          else continue;
          n++;
        } catch (err) {
          console.error("Hverdagsro:", err);
          if (!i.product && i.text.trim()) left.push(i);
        }
      }
      // a shop that only takes products (a basket): the rest goes to the family's own shopping list
      const m = left.length && todo ? await toTodo(left) : 0;
      const where = shop ? T(ctx, "{n} varer er sendt til {s}", { n, s: shop }) : T(ctx, "{n} varer er sendt til butikken", { n });
      if (!n && !m) return ctx.toast(T(ctx, "Varerne kunne ikke sendes"));
      return ctx.toast(m ? `${n ? `${where} · ` : ""}${T(ctx, "{n} ting er på {list}", { n: m, list: ctx.name(todo) })}` : where);
    }
    if (!todo) return ctx.toast(T(ctx, "Vælg en indkøbsliste under Lister først"));
    const n = await toTodo(open);
    ctx.toast(T(ctx, "{n} ting er på {list}", { n, list: ctx.name(todo) }));
  },
  "pn-car"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan), b = B(p, el.dataset.id);
    if (b) L.op(ctx, p.id, [{ op: "block", block: { id: b.id, drive: { ...(b.drive || {}), car: el.dataset.car } } }]);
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
  async "pn-drivecal"(el, e, ctx) {
    const p = P(ctx, el.dataset.plan), b = B(p, el.dataset.id);
    const cal = (p.days || []).find((d) => d.cal)?.cal || calendarsFor(ctx)[0];
    if (!cal) return ctx.toast(T(ctx, "Vælg en kalender under Kalender først"));
    try {
      await ctx.hass.callService("calendar", "create_event", { entity_id: cal, summary: T(ctx, "Kørsel til {to}", { to: b?.drive?.route?.to || b?.drive?.to || "" }), start_date_time: `${el.dataset.date} ${el.dataset.start}:00`, end_date_time: `${el.dataset.date} ${el.dataset.end}:00` });
      ctx.toast(T(ctx, "Kørslen er i kalenderen"));
    } catch (err) {
      ctx.toast(T(ctx, "Aftalen kom ikke i kalenderen: {e}", { e: err?.message || err }));
    }
  },
  "pn-drivehelp"(el, e, ctx) {
    ctx.sheet(`<div class="pn-sh"><h2>${esc(T(ctx, "Kørsel"))}</h2><p>${esc(T(ctx, "Stederne og ruten findes med OpenStreetMap: det I skriver og husets placering sendes til OpenStreetMaps tjenester (Photon, OSRM, Overpass). Kortet er OpenStreetMaps, hentet gennem Home Assistant og gemt der en måned."))}</p><p>${esc(T(ctx, "Ladestop regnes ud fra bilens batteri og et forbrug, der passer til årstiden. Bilen planlægges aldrig under 12 %, og der lades til højst 80 % på vejen."))}</p><p>${esc(T(ctx, "Med EV Planner kan bilen lades hjemme til de billigste timer, så den er klar til afgang."))}</p></div>`);
  },
};
/* Focus a line made by a tap. The page is drawn at once, so the line is focused while the tap is still going on:
   only then does iPhone open the keyboard (a focus a moment later only shows the caret). */
function focusLater(ctx, id) {
  const find = () => ctx.$("main")?.querySelector(`[data-line="${CSS.escape(id)}"]`);
  find()?.focus();
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const el = find();
      if (el && ctx.root.activeElement !== el) el.focus();
    }),
  );
}
/* A block's menu: move it, share just it, or delete it. */
function blockMenu(ctx, pid, bid) {
  const p = planOf(ctx, pid), b = blockOf(p, bid);
  if (!b) return;
  const name = b.title || T(ctx, BLOCKS[b.type]?.[0] || TEXTS[b.type] || "");
  const s = ctx.sheet(`<div class="pn-sh"><h2>${esc(name)}</h2><div class="pn-more">
    <button data-a="up">${svg("up")}${esc(T(ctx, "Flyt op"))}</button>
    <button data-a="down">${svg("down")}${esc(T(ctx, "Flyt ned"))}</button>
    ${(b.items || []).length ? `<button data-a="share">${svg("share")}${esc(T(ctx, "Del {n} som note", { n: name.toLowerCase() }))}</button>` : ""}
    <button data-a="del" class="danger">${svg("trash")}${esc(T(ctx, "Slet blokken"))}</button></div></div>`);
  s.el.addEventListener("click", (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (!a) return;
    s.close();
    if (a === "up" || a === "down") return moveBlock(ctx, pid, bid, a === "up" ? -1 : 1);
    if (a === "share") return shareOut(ctx, p, b, "share");
    if (a === "del") ctx.confirm(T(ctx, "Slet blokken?"), T(ctx, "Alt i blokken slettes."), T(ctx, "Slet"), () => L.op(ctx, pid, [{ op: "block_del", id: bid }]));
  });
}
function moveBlock(ctx, pid, bid, dir) {
  const p = planOf(ctx, pid);
  const list = p.blocks || [];
  const i = list.findIndex((b) => b.id === bid);
  const b = list[i];
  let j = i + dir;
  while (j >= 0 && j < list.length && (list[j].day || null) !== (b.day || null)) j += dir;
  if (j < 0 || j >= list.length) return;
  // after the block before its new place
  const order = list.filter((x) => x.id !== bid);
  const at = order.findIndex((x) => x.id === list[j].id);
  const after = dir < 0 ? (at > 0 ? order[at - 1].id : "") : order[at].id;
  L.op(ctx, pid, [{ op: "block_move", id: bid, after }]);
}

function init(ctx) {
  initNote(ctx);
  ctx.host.addEventListener("pn-day", (e) => daySheet(ctx, e.detail));
  if (ctx.on?.("lists") !== false) L.startLive(ctx);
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
.pn-notein { width: 100%; box-sizing: border-box; min-height: 200px; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); font: 15px/1.45 ui-monospace, Menlo, monospace; padding: 12px; }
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
/* ===== 0.69.0 – the plan is a note (design round 13) ===== */
.pn-note { padding-bottom: 96px; }
.pn-ed { outline: none; min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; cursor: text; -webkit-user-select: text; user-select: text; }
.pn-ed:empty::before { content: attr(data-ph); color: color-mix(in srgb, var(--muted) 75%, transparent); pointer-events: none; }
.pn-bt.pn-ed:empty::before { color: var(--ink); }
.pn-ed:not([contenteditable]) { cursor: default; }
.pn-ed[contenteditable]:focus { caret-color: var(--violet); }
.pn-title { font-family: var(--display, inherit); font-size: 34px; font-weight: 800; line-height: 1.08; padding: 2px 0; }
.pn-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; color: var(--muted); font-size: 13px; font-weight: 700; }
.pn-meta .pn-range { font-size: 13px; }
.pn-edited { display: inline-flex; align-items: center; gap: 6px; } .pn-edited .av { width: 20px; height: 20px; font-size: 9px; }
.pn-sees { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border: 0; border-radius: 15px; background: var(--surface); color: var(--ink); font: inherit; font-size: 12.5px; font-weight: 800; cursor: pointer; } .pn-sees svg { width: 14px; height: 14px; color: var(--violet); }
.pn-here { display: inline-flex; align-items: center; margin-right: 2px; } .pn-pav { margin-left: -6px; border-radius: 50%; box-shadow: 0 0 0 2px var(--bg, #12101F); position: relative; } .pn-pav::after { content: ""; position: absolute; right: -1px; bottom: -1px; width: 8px; height: 8px; border-radius: 4px; background: #3CCB83; box-shadow: 0 0 0 2px var(--bg, #12101F); }
.pn-pav .av { width: 30px; height: 30px; font-size: 12px; }
.pn-nav { display: flex; align-items: center; gap: 6px; overflow: visible; }
.pn-navs { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; overflow-x: auto; scrollbar-width: none; -webkit-mask-image: linear-gradient(90deg, #000 88%, transparent); mask-image: linear-gradient(90deg, #000 88%, transparent); padding-right: 18px; }
.pn-navs::-webkit-scrollbar { display: none; }
.pn-addday { flex: none; width: 40px; height: 40px; padding: 0 !important; border: 1.5px dashed color-mix(in srgb, var(--violet) 55%, var(--line)) !important; border-radius: 20px !important; background: var(--bg, transparent) !important; color: var(--violet) !important; display: grid !important; place-items: center; }
.pn-addday svg { width: 18px; height: 18px; }
.pn-blk { position: relative; display: flex; flex-direction: column; border-radius: 22px; background: var(--surface); padding: 12px 16px 14px; }
.pn-blk.pn-txt, .pn-blk.pn-lst { background: transparent; padding: 0 2px; border-radius: 0; }
.pn-body { gap: 10px; }
.pn-tx-t { font-family: var(--display, inherit); font-size: 30px; font-weight: 800; line-height: 1.1; padding: 6px 0 2px; }
.pn-tx-h1 { font-family: var(--display, inherit); font-size: 23px; font-weight: 800; line-height: 1.2; padding: 8px 0 2px; }
.pn-tx-h2 { font-size: 12.5px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; color: var(--violet); padding: 8px 0 2px; }
.pn-tx-p { font-size: 16px; line-height: 1.55; padding: 3px 0; min-height: 26px; }
.pn-lt { margin: 6px 0 0; font-family: var(--display, inherit); font-size: 20px; }
.pn-bh { min-height: 40px; }
.pn-bic { width: 30px; height: 30px; border-radius: 10px; display: grid; place-items: center; background: color-mix(in srgb, var(--bc) 18%, transparent); color: var(--bc); flex: none; } .pn-bic svg { width: 17px; height: 17px; }
.pn-bt { flex: 1; min-width: 0; margin: 0; font-family: var(--display, inherit); font-size: 21px; font-weight: 800; }
.pn-row { position: relative; gap: 10px; min-height: 48px; touch-action: pan-y; }
.pn-row > :not(.pn-swdel, .pn-swok) { transform: translateX(var(--sx, 0)); transition: transform .18s ease; }
.pn-row.pn-swiping > :not(.pn-swdel, .pn-swok) { transition: none; }
.pn-row.pn-ol > :not(.pn-swdel, .pn-swok) { transform: translateX(var(--sx, -88px)); }
.pn-row.pn-or > :not(.pn-swdel, .pn-swok) { transform: translateX(var(--sx, 88px)); }
.pn-swdel, .pn-swok { position: absolute; right: 0; top: 1px; bottom: 1px; width: max(84px, calc(-1 * var(--sx, -84px))); border: 0; border-radius: 12px; background: #E0705F; color: #fff; font: inherit; font-weight: 800; font-size: 13px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; opacity: 0; pointer-events: none; cursor: pointer; }
.pn-swok { right: auto; left: 0; width: max(84px, var(--sx, 84px)); background: #3FA877; padding: 0 6px; text-align: center; line-height: 1.15; }
.pn-swdel svg, .pn-swok svg { width: 18px; height: 18px; }
.pn-row.pn-ol .pn-swdel, .pn-row.pn-swiping.pn-sl .pn-swdel, .pn-row.pn-or .pn-swok, .pn-row.pn-swiping.pn-sr .pn-swok { opacity: 1; pointer-events: auto; }
.pn-row.pn-hold { background: color-mix(in srgb, var(--violet) 10%, transparent); border-radius: 12px; transition: background .3s; }
.pn-dh { width: 22px; height: 40px; flex: none; display: grid; place-items: center; color: color-mix(in srgb, var(--muted) 70%, transparent); cursor: grab; touch-action: none; margin-left: -4px; }
.pn-dh svg { width: 18px; height: 18px; fill: currentColor; stroke: none; }
.pn-row.lift { z-index: 5; background: var(--surface-2); border-radius: 14px; box-shadow: 0 10px 26px rgba(0,0,0,.4); border-bottom-color: transparent; }
.pn-row.drop-before { box-shadow: 0 -2px 0 var(--violet); } .drop-end > .pn-row:last-of-type { box-shadow: 0 2px 0 var(--violet); }
.pn-row .pn-ed { flex: 1; font-size: 16px; font-weight: 600; padding: 12px 0; }
.pn-row.done > .pn-ed, .pn-row.done .pn-col > .pn-ed { color: var(--muted); text-decoration: line-through; }
.pn-bul { width: 18px; flex: none; text-align: center; font-size: 20px; color: var(--violet); }
.pn-newl, .pn-ghost { display: flex; align-items: center; gap: 12px; min-height: 46px; border: 0; background: transparent; color: color-mix(in srgb, var(--muted) 80%, transparent); font: inherit; font-size: 15.5px; font-weight: 600; text-align: left; padding: 0 0 0 26px; cursor: text; }
.pn-newi { width: 24px; height: 24px; border-radius: 8px; border: 2px dashed var(--line); display: grid; place-items: center; } .pn-newi svg { width: 12px; height: 12px; }
.pn-ghost { padding-left: 2px; min-height: 52px; font-size: 16px; font-weight: 400; color: color-mix(in srgb, var(--muted) 75%, transparent); }
.pn-noone { width: 28px; height: 28px; border-radius: 14px; box-shadow: inset 0 0 0 1.5px var(--line); display: grid; place-items: center; color: var(--muted); } .pn-noone svg { width: 13px; height: 13px; }
button.pn-whos { border: 0; background: transparent; padding: 0; color: inherit; font: inherit; cursor: pointer; min-height: 44px; align-items: center; } button.pn-whos:disabled { cursor: default; }
.pn-step { display: inline-flex; align-items: center; height: 40px; border-radius: 14px; background: var(--surface-2); flex: none; }
.pn-step button { width: 40px; height: 40px; border: 0; background: transparent; color: var(--ink); display: grid; place-items: center; cursor: pointer; } .pn-step button svg { width: 16px; height: 16px; }
.pn-step input { width: 40px; border: 0; background: transparent; text-align: center; font: 800 16px inherit; font-family: inherit; color: var(--ink); outline: none; }
.pn-step.sm { height: 32px; } .pn-step.sm button { width: 30px; height: 32px; } .pn-step.sm i { font-style: normal; font-weight: 800; font-size: 13px; min-width: 16px; text-align: center; }
.pn-col { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; } .pn-col > .pn-ed { padding: 8px 0 2px; }
.pn-pic.sm { width: 42px; height: 42px; border: 0; padding: 0; cursor: pointer; } .pn-pic.sm:disabled { cursor: default; }
button.pn-prod, button.pn-pick { border: 0; background: transparent; padding: 0 0 8px; font: inherit; text-align: left; cursor: pointer; min-height: 22px; }
button.pn-prod { font-size: 12.5px; font-weight: 700; color: var(--muted); } button.pn-pick { font-size: 12.5px; font-weight: 800; color: var(--gold, #E0A008); }
.pn-srow.exp { border-bottom-color: transparent; }
.pn-pch { margin: 0 -8px 8px; padding: 10px 8px; border-radius: 18px; background: var(--surface-2); display: flex; flex-direction: column; gap: 10px; }
.pn-pcs { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; } .pn-pcs::-webkit-scrollbar { display: none; }
.pn-pc { flex: none; width: 136px; border: 0; border-radius: 16px; background: var(--surface); color: var(--ink); font: inherit; text-align: left; padding: 10px; display: flex; flex-direction: column; gap: 5px; cursor: pointer; box-shadow: inset 0 0 0 1px var(--line); }
.pn-pc.on { box-shadow: inset 0 0 0 2px var(--violet); } .pn-pc b { font-size: 13.5px; line-height: 1.25; } .pn-pc small { color: var(--muted); font-size: 11.5px; font-weight: 700; }
.pn-pc .pn-pic { width: 44px; height: 44px; } .pn-pp { display: flex; align-items: baseline; gap: 6px; } .pn-pp b { font-size: 15px; } .pn-pp s { color: var(--muted); font-size: 12px; font-weight: 700; }
.pn-offer { display: inline-flex; align-items: center; align-self: flex-start; height: 20px; padding: 0 7px; border-radius: 10px; background: color-mix(in srgb, var(--gold, #E0A008) 24%, transparent); color: var(--gold, #E0A008); font-size: 11px; font-weight: 800; flex: none; }
.pn-pskel { display: flex; gap: 8px; } .pn-pskel i { width: 136px; height: 150px; border-radius: 16px; background: var(--surface); animation: pnpulse 1.2s ease-in-out infinite; }
@keyframes pnpulse { 50% { opacity: .5; } } @media (prefers-reduced-motion: reduce) { .pn-pskel i { animation: none; } }
.pn-sw.sm { min-height: 36px; font-size: 13.5px; font-weight: 700; } .pn-sw.sm input { width: 20px; height: 20px; }
.pn-sug { margin-top: 6px; border-radius: 18px; background: var(--surface-2); padding: 6px; display: flex; flex-direction: column; } .pn-sug[hidden] { display: none; }
.pn-sug .pn-k { padding: 8px 10px 4px; }
.pn-sugi, .pn-sugtxt { display: flex; align-items: center; gap: 10px; min-height: 56px; border: 0; border-radius: 12px; background: transparent; color: var(--ink); font: inherit; text-align: left; padding: 4px 8px; cursor: pointer; }
.pn-sugi:first-of-type { background: color-mix(in srgb, var(--ink) 6%, transparent); } .pn-sugi .pn-pic { width: 40px; height: 40px; } .pn-sugi .pn-pic.pl { background: var(--surface); color: var(--coral); } .pn-sugi .pn-pic.pl svg { width: 20px; height: 20px; }
.pn-sugi .pn-col b { font-size: 14.5px; } .pn-sugi .pn-col small { color: var(--muted); font-size: 12px; font-weight: 700; } .pn-sugi > b { font-size: 14.5px; }
.pn-sugtxt { min-height: 46px; color: var(--violet); font-weight: 800; } .pn-sugtxt svg, .pn-sugbusy svg { width: 18px; height: 18px; flex: none; }
.pn-sugbusy { display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 0 10px; color: var(--muted); font-weight: 700; }
.pn-tg { display: flex; align-items: baseline; gap: 8px; margin-top: 10px; } .pn-tg .pn-k { color: var(--violet); } .pn-tg small { color: var(--muted); font-size: 12.5px; font-weight: 700; }
.pn-tchip { flex: none; min-width: 62px; height: 34px; padding: 0 10px; border: 0; border-radius: 12px; background: var(--surface-2); color: var(--ink); font: inherit; font-weight: 800; font-size: 15px; cursor: pointer; }
.pn-tchip.on { background: color-mix(in srgb, var(--violet) 26%, var(--surface-2)); color: var(--violet); } .pn-tchip.now { box-shadow: inset 0 0 0 2px var(--coral); } .pn-tchip:disabled { cursor: default; }
.pn-ted { margin: 2px 0 8px 32px; padding: 12px; border-radius: 18px; background: var(--surface-2); display: flex; flex-direction: column; gap: 10px; }
.pn-tedr { display: flex; gap: 8px; } .pn-tedr button { height: 44px; padding: 0 12px; border: 0; border-radius: 14px; background: var(--surface); color: var(--ink); font: inherit; font-weight: 800; cursor: pointer; }
.pn-tedr input { flex: 1; min-width: 0; height: 44px; border: 0; border-radius: 14px; background: var(--bg, #12101F); color: var(--ink); text-align: center; font: 800 20px var(--display, inherit); }
.pn-seg { display: flex; gap: 3px; padding: 3px; border-radius: 14px; background: var(--surface); }
.pn-seg button { flex: 1; min-height: 38px; border: 0; border-radius: 11px; background: transparent; color: var(--ink); font: inherit; font-weight: 700; font-size: 13.5px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
.pn-seg button[aria-pressed="true"] { background: var(--ink); color: var(--bg, #12101F); font-weight: 800; } .pn-seg button svg { width: 16px; height: 16px; } .pn-seg button:disabled { opacity: .45; cursor: default; }
.pn-seg.big button { min-height: 48px; font-size: 14.5px; }
.pn-whose { background: var(--surface); margin-bottom: 4px; }
.pn-bchips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 6px 0 8px; }
.pn-bchip { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 10px; border-radius: 18px; background: var(--surface-2); font-weight: 800; font-size: 13px; color: var(--ink); } .pn-bchip svg { width: 15px; height: 15px; color: var(--violet); }
.pn-bchip input { width: 56px; border: 0; background: transparent; color: var(--ink); font: 800 14px inherit; font-family: inherit; outline: none; } .pn-bu { color: var(--muted); font-weight: 700; font-size: 12.5px; margin: 0 4px 0 -2px; }
.pn-btot { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; } .pn-btot b { font-family: var(--display, inherit); font-size: 38px; line-height: 1; } .pn-btot span { font-weight: 800; font-size: 14px; } .pn-btot .ok { color: #3CCB83; } .pn-btot .over { color: var(--coral); }
.pn-bbar { display: flex; height: 10px; border-radius: 5px; background: var(--surface-2); overflow: hidden; margin-top: 10px; } .pn-bbar i { display: block; height: 100%; background: #3CCB83; } .pn-bbar i.lt { background: #2E7A57; }
.pn-blegend { display: flex; gap: 14px; margin-top: 8px; color: var(--muted); font-size: 12.5px; font-weight: 700; } .pn-blegend span { display: inline-flex; align-items: center; gap: 6px; } .pn-blegend i { width: 10px; height: 10px; border-radius: 3px; background: #3CCB83; } .pn-blegend i.lt { background: #2E7A57; }
.pn-bstats { display: flex; gap: 8px; margin: 10px 0 4px; } .pn-bstats div { flex: 1; border-radius: 16px; background: var(--surface-2); padding: 10px 12px; } .pn-bstats b { display: block; font-family: var(--display, inherit); font-size: 19px; } .pn-bstats small { color: var(--muted); font-size: 12px; font-weight: 700; }
.pn-budrow { min-height: 62px; } .pn-budrow.opt > :not(.pn-swdel) { opacity: .75; } .pn-budrow.auto .pn-ed { padding: 8px 0 2px; font-size: 16px; font-weight: 600; }
.pn-bmeta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding-bottom: 8px; } .pn-bmeta small { color: var(--muted); font-size: 12.5px; font-weight: 700; }
.pn-uchip, .pn-lchip, .pn-achip { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 9px; border: 0; border-radius: 12px; background: var(--surface-2); color: var(--ink); font: inherit; font-size: 11.5px; font-weight: 800; cursor: pointer; text-decoration: none; }
.pn-lchip { color: var(--violet); } .pn-lchip svg, .pn-achip svg { width: 12px; height: 12px; } .pn-achip { background: color-mix(in srgb, #3CCB83 18%, transparent); color: #7FE3B0; cursor: default; }
.pn-ab { display: inline-flex; padding: 2px; border-radius: 10px; background: var(--surface-2); } .pn-ab button { height: 22px; padding: 0 9px; border: 0; border-radius: 8px; background: transparent; color: var(--ink); font: inherit; font-size: 11.5px; font-weight: 800; cursor: pointer; } .pn-ab button[aria-pressed="true"] { background: var(--ink); color: var(--bg, #12101F); }
.pn-bsum { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex: none; } .pn-bsum b { font-size: 16px; }
.pn-bprice { width: 84px; height: 30px; border: 0; border-radius: 10px; background: var(--surface-2); color: var(--ink); text-align: right; padding: 0 8px; font: 700 13px inherit; font-family: inherit; }
.pn-cb.ghost { visibility: hidden; }
.pn-bprev { display: flex; align-items: center; gap: 8px; min-height: 0; padding: 6px 4px 0; color: var(--muted); font-size: 13px; font-weight: 700; } .pn-bprev:empty { display: none; } .pn-bprev svg { width: 16px; height: 16px; color: var(--violet); } .pn-bprev b { color: var(--ink); }
.pn-tbl { display: grid; grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr)); border-radius: 14px; overflow: hidden; box-shadow: inset 0 0 0 1px var(--line); margin-top: 4px; }
.pn-td { border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); min-width: 0; } .pn-td .pn-ed { padding: 10px; font-size: 14.5px; font-weight: 600; min-height: 22px; }
.pn-td.th .pn-ed { font-size: 11.5px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--violet); }
.pn-tbtn { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; } .pn-tbtn .chip { height: 36px; border: 0; cursor: pointer; } .pn-tbtn svg { width: 14px; height: 14px; }
.pn-blk.pn-b-table { background: transparent; padding: 0 2px; }
.pn-img { background: transparent; padding: 0; } .pn-fig { margin: 0; display: flex; flex-direction: column; gap: 6px; }
.pn-ph { width: 100%; border-radius: 18px; overflow: hidden; background: var(--surface); display: grid; place-items: center; } .pn-ph img { width: 100%; height: 100%; object-fit: cover; display: block; }
.pn-imgx { display: flex; flex-direction: column; align-items: center; gap: 6px; color: var(--muted); font-weight: 700; font-size: 13px; } .pn-imgx svg { width: 30px; height: 30px; }
.pn-fig figcaption .pn-ed { color: var(--muted); font-size: 13px; font-weight: 600; }
.pn-blk.pn-b-link { background: transparent; padding: 0; }
.pn-link { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 18px; background: var(--surface); color: var(--ink); text-decoration: none; }
.pn-licon { width: 52px; height: 52px; border-radius: 14px; background: color-mix(in srgb, var(--violet) 18%, var(--surface-2)); display: grid; place-items: center; color: var(--violet); flex: none; } .pn-licon svg { width: 22px; height: 22px; }
.pn-link b { font-size: 15px; } .pn-link small { color: var(--muted); font-size: 12.5px; font-weight: 700; } .pn-link .ic { width: 16px; height: 16px; color: var(--muted); transform: rotate(-90deg); }
.pn-drive { padding: 0; overflow: hidden; }
.pn-dhero { position: relative; }
.pn-map { position: relative; width: 100%; aspect-ratio: 360 / 300; margin: 0; border-radius: 0; overflow: hidden; background: color-mix(in srgb, var(--surface-2) 80%, #1A2230); }
.pn-tiles { position: absolute; inset: 0; } .pn-tiles img { position: absolute; display: block; max-width: none; }
/* 0.72.0: OpenStreetMap's tiles (through Home Assistant); in dark mode a dark veil over them, no filter on the picture */
.pn-tiles img:not([src]) { visibility: hidden; }
.pn-map.dk .pn-tiles::after { content: ""; position: absolute; inset: 0; background: rgba(16, 14, 30, .62); }
.pn-map svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.pn-map .bgl { fill: none; stroke: rgba(10,8,20,.6); stroke-width: 9; stroke-linecap: round; stroke-linejoin: round; } .pn-map .fgl { fill: none; stroke: #8C6CFF; stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; }
.pn-map .ch { fill: #1F3A33; stroke: #3CCB83; stroke-width: 2; } .pn-map .st { fill: #3CCB83; stroke: #12101F; stroke-width: 3; } .pn-map .stb { fill: #12101F; }
.pn-map .a { fill: #F1EFFA; stroke: #12101F; stroke-width: 3; } .pn-map .b { fill: #FF8E70; stroke: #12101F; stroke-width: 2.5; } .pn-map .bi { fill: #12101F; }
.pn-attr { position: absolute; right: 8px; bottom: 6px; font-size: 9.5px; font-weight: 700; color: rgba(255,255,255,.75); text-shadow: 0 1px 2px rgba(0,0,0,.6); }
.pn-dtop { position: absolute; left: 12px; right: 12px; top: 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.pn-dtag { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px; border-radius: 20px; background: rgba(18,16,31,.88); color: #F1EFFA; font-weight: 800; font-size: 14px; } .pn-dtag svg { width: 16px; height: 16px; color: #9FD3FF; }
.pn-mini.on-map { width: 40px; height: 40px; border-radius: 20px; background: rgba(18,16,31,.88); color: #F1EFFA; }
.pn-dbody { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 10px; }
.pn-dto-w { position: relative; } .pn-dto { margin-top: 0; }
.pn-dhead h3 { margin: 0; font-family: var(--display, inherit); font-size: 24px; } .pn-dhead small { color: var(--muted); font-weight: 700; font-size: 13.5px; }
.pn-drow { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; } .pn-dl { font-weight: 700; font-size: 14px; color: var(--ink); }
.pn-dchip { display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 10px; border-radius: 20px; background: var(--surface-2); color: var(--ink); font-weight: 800; font-size: 14px; } .pn-dchip svg { width: 15px; height: 15px; color: var(--violet); flex: none; }
.pn-dchip input { border: 0; background: transparent; color: var(--ink); font: 800 14px inherit; font-family: inherit; min-width: 0; max-width: 130px; color-scheme: dark; } .pn-dgo { color: #3CCB83; font-weight: 800; font-size: 14px; }
.pn-tl2 { display: flex; flex-direction: column; }
.pn-node { position: relative; display: flex; gap: 12px; padding-bottom: 16px; } .pn-node::before { content: ""; position: absolute; left: 19px; top: 44px; bottom: 0; width: 3px; border-radius: 2px; background: color-mix(in srgb, var(--violet) 35%, var(--line)); } .pn-node.last::before { display: none; } .pn-node.last { padding-bottom: 4px; }
.pn-ni { width: 40px; height: 40px; border-radius: 20px; background: var(--bg, #12101F); display: grid; place-items: center; flex: none; box-shadow: inset 0 0 0 2px var(--lc, #C3B4FF); color: var(--lc, #C3B4FF); position: relative; } .pn-ni svg { width: 18px; height: 18px; }
.pn-node.end .pn-ni { --lc: #FF8E70; } .pn-node.stop .pn-ni { --lc: #3CCB83; } .pn-node.via .pn-ni { --lc: #8FB8FF; }
/* 0.71.0: Kørsel – from, stops on the way, where to; the battery at the start; there and back or one way */
.pn-rte { display: flex; flex-direction: column; gap: 6px; }
.pn-rte .pn-dto input { font-size: 15px; } .pn-dpl-via .pn-dto, .pn-dpl-from .pn-dto { min-height: 44px; } .pn-dpl-via .pn-dto { background: transparent; box-shadow: inset 0 0 0 1.5px var(--line); }
.pn-dvia { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 6px 0 12px; border-radius: 16px; background: var(--surface-2); font-weight: 700; }
.pn-dvia b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pn-dvn { width: 24px; height: 24px; flex: none; border-radius: 12px; display: grid; place-items: center; background: #8FB8FF; color: #12101F; font-size: 12.5px; font-weight: 800; }
.pn-dvx { width: 44px; height: 44px; } .pn-dvx svg { width: 16px; height: 16px; }
.pn-dplace { display: flex; align-items: center; gap: 8px; font-weight: 700; color: var(--muted); } .pn-dplace svg { width: 16px; height: 16px; }
.pn-dudr { align-items: center; gap: 8px; } .pn-dudr .pn-k { margin: 0; }
.pn-dsoc input { width: 3.2em; text-align: right; -moz-appearance: textfield; } .pn-dsoc input::-webkit-outer-spin-button, .pn-dsoc input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.pn-dsoc span { color: var(--muted); font-weight: 800; } .pn-dauto { color: var(--muted); font-weight: 700; font-size: 12.5px; }
.pn-warn.soft { background: color-mix(in srgb, var(--muted) 14%, transparent); color: var(--muted); } .pn-warn .lnk { font: inherit; font-weight: 800; color: var(--violet); background: none; border: 0; padding: 0 0 0 4px; cursor: pointer; min-height: 0; }
.pn-map .vi { fill: #8FB8FF; stroke: #12101F; stroke-width: 2.5; } .pn-map .vt { fill: #12101F; font: 800 10.5px system-ui, sans-serif; text-anchor: middle; }
.pn-nr { display: flex; justify-content: space-between; align-items: center; gap: 8px; } .pn-nr b { font-size: 15px; } .pn-nr small { color: var(--muted); font-size: 12.5px; font-weight: 700; } .pn-node .pn-col { padding-top: 1px; }
.pn-soc { display: inline-flex; align-items: center; gap: 6px; font-weight: 800; font-size: 12.5px; color: #3CCB83; flex: none; } .pn-soc > span { width: 38px; height: 8px; border-radius: 4px; background: var(--surface-2); overflow: hidden; } .pn-soc i { display: block; height: 100%; background: currentColor; } .pn-soc.low { color: var(--gold, #E0A008); }
.pn-dback { margin: 0 12px 12px; padding: 14px; border-radius: 20px; background: var(--surface-2); display: flex; flex-direction: column; gap: 10px; } .pn-dback .pn-ni { background: var(--surface-2); }
.pn-dbh { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; } .pn-dbh h3 { margin: 0; font-family: var(--display, inherit); font-size: 20px; } .pn-dback .pn-dchip { background: var(--surface); }
.pn-dacts { display: flex; gap: 8px; padding: 0 12px 14px; } .pn-dact { flex: 1; min-height: 64px; border: 0; border-radius: 16px; background: var(--surface-2); color: var(--ink); font: inherit; font-weight: 800; font-size: 12.5px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; cursor: pointer; text-decoration: none; text-align: center; padding: 6px; }
.pn-dact svg { width: 20px; height: 20px; color: var(--violet); } .pn-dact:first-child svg { color: #3CCB83; }
.pn-dnote { margin: 4px 0 0; }
.pn-tday { border-radius: 24px; background: var(--surface); padding: 12px 16px 14px; display: flex; flex-direction: column; }
.pn-tdh { display: flex; align-items: center; gap: 12px; margin-bottom: 4px; } .pn-tdh h2 { margin: 0; flex: 1; font-family: var(--display, inherit); font-size: 21px; } .pn-tdh .pn-dt { width: 44px; height: 48px; }
.pn-tdb { width: 44px; height: 48px; border-radius: 13px; background: var(--surface-2); display: grid; place-items: center; color: var(--violet); flex: none; } .pn-tdb svg { width: 20px; height: 20px; }
.pn-tday .pn-add { background: transparent; margin: 0; padding-left: 0; } .pn-tday .pn-add input::placeholder { color: color-mix(in srgb, var(--muted) 80%, transparent); }
.pn-kb { position: fixed; left: max(8px, env(safe-area-inset-left, 0px)); right: max(8px, env(safe-area-inset-right, 0px)); bottom: var(--kb, 8px); margin: 0 auto; max-width: 560px; z-index: 60; height: 56px; border-radius: 28px; background: color-mix(in srgb, var(--surface-2) 92%, #000); box-shadow: 0 10px 30px rgba(0,0,0,.4), inset 0 0 0 1px var(--line); display: flex; align-items: center; justify-content: space-between; padding: 0 6px; }
.pn-kb[hidden] { display: none; }
.pn-kb button { width: 46px; height: 44px; border: 0; border-radius: 14px; background: transparent; color: var(--ink); display: grid; place-items: center; cursor: pointer; } .pn-kb button svg { width: 22px; height: 22px; }
.pn-kb .ok { width: 44px; border-radius: 22px; background: var(--violet); color: #fff; } .pn-kb .ok svg { stroke-width: 2.8; }
@media (pointer: fine) and (min-width: 900px) { .pn-kb { position: sticky; bottom: 12px; left: auto; right: auto; margin: 8px auto 0; } }
/* 0.73.0 (design round 10): the bar follows the line */
.pn-kb.ctx { justify-content: flex-start; gap: 2px; padding: 0 6px 0 8px; }
.pn-kb.ctx button { width: 42px; flex: none; }
.pn-kb.ctx button:has(span) { width: auto; min-width: 64px; padding: 0 8px; display: flex; gap: 4px; align-items: center; }
.pn-kb button span { font-size: 12px; font-weight: 800; }
.pn-kb button.on { background: color-mix(in srgb, var(--violet) 26%, transparent); color: var(--violet); }
.pn-kbsp { flex: 1; }
/* 0.73.1: Fortryd and Gendan first, the row scrolls sideways for more */
.pn-kbs { flex: 1; min-width: 0; display: flex; align-items: center; gap: 2px; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 18px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 18px), transparent); padding-right: 14px; }
.pn-kbs::-webkit-scrollbar { display: none; }
.pn-kbdiv { flex: none; width: 1px; height: 24px; margin: 0 4px; background: var(--line); }
.pn-kb button:disabled { opacity: .35; cursor: default; }
.pn-kb.ctx .ok { margin-left: 6px; width: 44px; flex: none; }
.pn-kbaa { position: absolute; left: 4px; right: 4px; bottom: calc(100% + 10px); display: flex; gap: 6px; padding: 6px; border-radius: 20px; background: color-mix(in srgb, var(--surface-2) 96%, #000); box-shadow: 0 8px 24px rgba(0,0,0,.35), inset 0 0 0 1px var(--line); }
.pn-kb .pn-kbaa button { flex: 1; width: auto; height: 44px; border-radius: 14px; background: color-mix(in srgb, var(--ink) 9%, transparent); color: var(--ink); font: inherit; font-size: 14px; font-weight: 800; }
.pn-kb .pn-kbaa .pn-kbst-h2 { font-size: 11.5px; letter-spacing: .06em; text-transform: uppercase; }
.pn-kb .pn-kbaa button[aria-pressed="true"] { background: var(--violet); color: #fff; }
.pn-kblink { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 0 6px 0 8px; color: var(--muted); }
.pn-kblink svg { width: 20px; height: 20px; flex: none; }
.pn-kblink input { flex: 1; min-width: 0; height: 40px; border: 0; border-radius: 12px; padding: 0 10px; background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); font: inherit; font-size: 16px; }
/* formatting inside a line, and lines stepped in */
.pn-ed b { font-weight: 800; } .pn-ed mark { background: color-mix(in srgb, #F6C243 45%, transparent); color: inherit; border-radius: 3px; padding: 0 1px; }
.pn-ed a { color: var(--violet); text-decoration: underline; text-underline-offset: 2px; }
.pn-row.pn-lv1 { padding-left: 26px; } .pn-row.pn-lv2 { padding-left: 52px; } .pn-row.pn-lv3 { padding-left: 78px; }
.pn-txt.pn-lv1 .pn-ed { padding-left: 26px; } .pn-txt.pn-lv2 .pn-ed { padding-left: 52px; } .pn-txt.pn-lv3 .pn-ed { padding-left: 78px; }
.pn-slash { position: absolute; left: 12px; z-index: 61; min-width: 220px; max-width: calc(100% - 24px); max-height: 320px; overflow-y: auto; border-radius: 18px; background: color-mix(in srgb, var(--surface-2) 94%, #000); box-shadow: 0 14px 34px rgba(0,0,0,.45), inset 0 0 0 1px var(--line); padding: 6px; display: flex; flex-direction: column; }
.pn-slash[hidden] { display: none; } .pn-slash.fixed { position: fixed; left: 16px; top: auto; }
.pn-slash button { display: flex; align-items: center; gap: 12px; min-height: 46px; border: 0; border-radius: 12px; background: transparent; color: var(--ink); font: inherit; font-weight: 700; text-align: left; padding: 0 10px; cursor: pointer; } .pn-slash button:first-child { background: color-mix(in srgb, var(--violet) 18%, transparent); } .pn-slash svg { width: 18px; height: 18px; color: var(--violet); }
.pn-by { box-shadow: inset 3px 0 0 var(--by); } .pn-by::after { content: attr(data-by); position: absolute; right: 0; top: -9px; z-index: 2; padding: 1px 7px; border-radius: 8px; background: var(--by); color: #12101F; font-size: 10.5px; font-weight: 800; pointer-events: none; }
.pn-blk.pn-by, .pn-td.pn-by { position: relative; } .pn-td.pn-by { box-shadow: inset 0 0 0 2px var(--by); }
.pn-ins .pn-styles { background: var(--surface-2); border-radius: 18px; padding: 4px; }
.pn-ins .pn-st { background: transparent; height: 44px; } .pn-st-t { font: 800 19px var(--display, inherit); }
.pn-lsts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; } .pn-lsts button { min-height: 52px; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); font: inherit; font-size: 11.5px; font-weight: 800; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; cursor: pointer; } .pn-lsts svg { width: 20px; height: 20px; }
/* the insert sheet's tiles (.pn-tiles is the map's picture layer) */
.pn-tgrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.pn-tile { min-height: 76px; border: 0; border-radius: 18px; background: var(--surface-2); color: var(--ink); font: inherit; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; cursor: pointer; padding: 6px; } .pn-tile span { color: var(--bc); } .pn-tile svg { width: 22px; height: 22px; } .pn-tile b { font-size: 12px; text-align: center; line-height: 1.2; }
.pn-share .pn-k { margin-top: 4px; }
.pn-cwho { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 700; opacity: .92; }
.pn-cown { display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 8px; border-radius: 13px; background: rgba(0,0,0,.22); } .pn-cown svg { width: 13px; height: 13px; } .pn-cown .av { width: 20px; height: 20px; font-size: 9px; margin-left: -4px; box-shadow: 0 0 0 1.5px rgba(0,0,0,.3); }
/* 0.69.1: which shop the products are from */
.pn-from { margin: 2px 2px 8px; font-size: 12.5px; font-weight: 800; color: var(--muted); }
.pn-from.warn { color: var(--warn, #E8A33D); }
.pn-sug .pn-from { margin: 6px 12px 4px; }
/* 0.69.2: the plan is one note, as in the design (round 13): text, headings and lines, no boxes.
   Kørsel and Budget stay cards. Handles, menus and "who and when" show where you work. */
.pn-note .pn-blk:not(.pn-b-budget):not(.pn-b-drive) { background: transparent; padding: 0 2px; border-radius: 0; box-shadow: none; }
.pn-note .pn-blk:not(.pn-b-budget):not(.pn-b-drive) .pn-bic { display: none; }
.pn-note .pn-b-budget .pn-bic { background: none; width: 24px; }
.pn-note .pn-body { gap: 22px; }
/* 0.72.1: lines of body text follow each other as lines in a text (Enter is a new line, not a new field): no gap
   between them, and a new empty line has no »Skriv noget …« (that is only for a text with nothing before it) */
.pn-note .pn-b-p + .pn-b-p { margin-top: -22px; }
.pn-note :is(.pn-b-h1, .pn-b-h2, .pn-b-h3) + .pn-b-p { margin-top: -14px; }
.pn-note .pn-b-p + .pn-b-p .pn-ed:empty::before { content: none; }
.pn-note .pn-bt { font-size: 22px; }
.pn-note .pn-bh { min-height: 34px; }
.pn-note .pn-bh .pn-mini { opacity: 0; visibility: hidden; transition: opacity .15s .5s, visibility 0s .65s; }
.pn-note .pn-blk:focus-within .pn-bh .pn-mini { opacity: 1; visibility: visible; transition: none; }
/* a table, picture or link has no line to tap: its menu is always there */
.pn-note .pn-b-table .pn-bh .pn-mini, .pn-note .pn-b-image .pn-bh .pn-mini, .pn-note .pn-b-link .pn-bh .pn-mini { opacity: .75; visibility: visible; }
.pn-hist:disabled { opacity: .3; }
/* while writing on a phone the bottom tabs and the + button step aside (they rise with the keyboard) */
@media (max-width: 899px) { #app.pn-writing nav.tabs, #app.pn-writing #fab { display: none !important; } }
/* a list's name placeholder is quieter than a written name */
.pn-note .pn-lst .pn-bt.pn-ed:empty::before { color: color-mix(in srgb, var(--muted) 85%, transparent); }
.pn-note .pn-dh { display: none; }
.pn-note .pn-b-time .pn-dh, .pn-note .pn-row:focus-within .pn-dh, .pn-note .pn-row.lift .pn-dh { display: grid; }
.pn-note .pn-noone { visibility: hidden; }
.pn-note .pn-row:focus-within .pn-noone { visibility: visible; }
@media (hover: hover) and (pointer: fine) {
  .pn-note .pn-blk:hover .pn-bh .pn-mini { opacity: 1; visibility: visible; transition: none; }
  .pn-note .pn-row:hover .pn-dh { display: grid; }
  .pn-note .pn-row:hover .pn-noone { visibility: visible; }
}
.pn-note .pn-row { border-bottom-color: color-mix(in srgb, var(--line) 80%, transparent); }
/* Indkøb (0.72.0): "2 stk" under the price is a button; it opens a big stepper that stays until you tap elsewhere */
.pn-qbtn { min-height: 32px; min-width: 56px; padding: 0 12px; border: 0; border-radius: 12px; background: var(--surface-2); color: var(--ink); font: inherit; font-size: 13px; font-weight: 800; cursor: pointer; }
.pn-qs { height: 40px; border-radius: 14px; box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--violet) 55%, transparent); }
.pn-qs button { width: 44px; height: 40px; } .pn-qs button:disabled { opacity: .35; cursor: default; }
.pn-qs i { font-style: normal; font-weight: 800; font-size: 16px; min-width: 26px; text-align: center; }
.pn-srow { padding-block: 7px; } .pn-srow .pn-qp { gap: 3px; } .pn-srow .pn-qp b { line-height: 1.2; }
.pn-srow.qo { background: color-mix(in srgb, var(--violet) 6%, transparent); }
/* the product is chosen from the picture: a dashed search tile when the line has none */
.pn-pic.sm.pick { background: transparent; color: var(--gold, #E0A008); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--gold, #E0A008) 70%, transparent); border-radius: 12px; }
.pn-pic.sm.pick svg { width: 20px; height: 20px; }
.pn-srow.exp .pn-pic.sm { box-shadow: inset 0 0 0 2px var(--violet); }
span.pn-prod { display: block; padding: 0 0 8px; font-size: 12.5px; font-weight: 700; color: var(--muted); }
.pn-pchh { display: flex; align-items: center; gap: 8px; } .pn-pchh b { flex: 1; min-width: 0; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pn-pchx { display: inline-flex; align-items: center; gap: 5px; min-height: 36px; padding: 0 12px; border: 0; border-radius: 12px; background: var(--surface); color: var(--ink); font: inherit; font-size: 13px; font-weight: 800; cursor: pointer; flex: none; }
.pn-pchx svg { width: 15px; height: 15px; } .pn-pchx:not(.close) { color: var(--coral); }
/* the days in the note: headings with their date, no boxes */
.pn-note .pn-days { gap: 0; }
.pn-note .pn-day { background: transparent; border-radius: 0; padding: 0 2px; border-top: 1px solid var(--line); }
.pn-note .pn-days .pn-day:last-child { border-bottom: 1px solid var(--line); }
.pn-note .pn-dhead b { font-size: 22px; }
.pn-bars.one { grid-auto-flow: row; grid-auto-columns: auto; }
.pn-bars.one small { margin-top: 6px; }
/* the bar over the keyboard is placed from the top (JS); the bottom is only the start */
.pn-kb { bottom: auto; top: calc(100vh - 64px); top: calc(100dvh - 64px); }
@media (pointer: fine) and (min-width: 900px) { .pn-kb { top: auto; bottom: 12px; } }
@media print { .pn-kb, .pn-top, .pn-nav, .pn-ghost, .pn-newl, .pn-add, .pn-send, .pn-dacts, .pn-dh { display: none !important; } }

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
  "Antal: {n}. Tryk for at ændre": "Quantity: {n}. Tap to change", "Vælg vare til »{w}«": "Choose a product for »{w}«", "Fjern vare": "Remove product", Luk: "Close", "1 uden vare kommer på som tekst": "1 without a product goes on as text", "{n} uden vare kommer på som tekst": "{n} without a product go on as text",
  "Varerne kunne ikke sendes": "The items could not be sent",
  "Linjens stil": "Line style", Fed: "Bold", Kursiv: "Italic", Understreget: "Underline", Gennemstreget: "Strikethrough", "Fremhæv": "Highlight", "Ryk ind": "Indent", "Ryk ud": "Outdent", "Gør til punktliste": "Make it a bulleted list", "Gør til tjekliste": "Make it a checklist", "Ny række": "New row", "Ny kolonne": "New column", "Slet række": "Delete row", "Indsæt et link": "Paste a link", "Fjern link": "Remove link", "Sæt link": "Set link", "Det ligner ikke en adresse": "That does not look like an address",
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
  "{n} varer er på REMA-listen": "{n} items are on the REMA list", "{n} varer er sendt til {s}": "{n} items are sent to {s}", "{n} varer er sendt til butikken": "{n} items are sent to the shop", "Skriv …": "Write …", "Fra: Hjem": "From: Home", "Stop undervejs": "A stop on the way", "Fjern stoppet": "Remove the stop", "Stop {n}": "Stop {n}", "Stop {n} · {km} km": "Stop {n} · {km} km", "Direkte tilbage · {km} km": "Straight back · {km} km", "Batteri ved afgang": "Battery when leaving", "fra bilen": "from the car", "Ladestederne kunne ikke hentes lige nu.": "The chargers could not be fetched just now.", "Prøv igen": "Try again", "Tur-retur": "There and back", "Vælg et sted på listen": "Choose a place on the list", "Ikke betalt": "Not paid", Betalt: "Paid", "Ikke færdig": "Not done", "Ikke mig": "Not me", "Jeg tager den": "I'll take it", Linjen: "The line", Dupliker: "Duplicate", "Flyt til en anden dag": "Move to another day", "Flyt til": "Move to", "Flyttet til {d}": "Moved to {d}", dagen: "the day", Fortryd: "Undo", Gendan: "Redo", "Ret dagen": "Edit the day", "Til {s} · {n} varer": "To {s} · {n} items", "Til butikkens liste · {n} varer": "To the shop's list · {n} items", "Fra {s}": "From {s}", "{w} svarer ikke – varerne er fra {s}": "{w} is not answering – the products are from {s}", "Vælg varer først": "Choose products first", "Vælg en indkøbsliste under Lister først": "Choose a shopping list under Lists first", "{n} ting er på {list}": "{n} things are on {list}", "Skriv hvorhen først": "Write where to first", "Finder ruten …": "Finding the route …", "Ruten kunne ikke findes": "The route could not be found",
  "{car} er klar med {p} % {d} kl. {t}": "{car} is ready with {p} % {d} at {t}", Planer: "Plans", "Slet blokken?": "Delete the block?", "Alt i blokken slettes.": "Everything in the block is deleted.",
  "Ruten findes med OpenStreetMap: stedet I skriver og husets placering sendes til OpenStreetMaps tjenester, når I trykker Find ruten. Hurtigladere langs ruten findes samme sted.": "The route comes from OpenStreetMap: the place you type and the home's position are sent to OpenStreetMap's services when you press Find the route. Fast chargers along it come from the same place.",
  "Ladestop regnes ud fra bilens batteri og et forbrug, der passer til årstiden. Bilen planlægges aldrig under 12 %, og der lades til højst 80 % på vejen.": "Charging stops come from the car's battery and a use that fits the season. The car is never planned below 12 %, and it charges to at most 80 % on the way.",
  "Med EV Planner kan bilen lades hjemme til de billigste timer, så den er klar til afgang.": "With EV Planner the car charges at home in the cheapest hours, ready to leave.",
  "Hjemturen: lad op derude først": "The way home: charge there first", "Bilen er fremme med ca. {p} %. Lad den op på stedet eller på en lader tæt på, før I kører hjem.": "The car arrives with about {p} %. Charge it there or at a charger nearby before driving home.",
  "Også her nu": "Also here now",
  "lige nu": "just now",
  "for {n} min siden": "{n} min ago",
  "{n} ændrede {w}": "{n} changed {w}",
  "Kun dig": "Only you",
  "Delt med {n}": "Shared with {n}",
  "Delt af {n}": "Shared by {n}",
  "Del": "Share",
  "Ny dag": "New day",
  "Skriv noget …": "Write something …",
  "Før {d}": "Before {d}",
  "Ny opgave": "New task",
  "Ny opgave til {d}": "New task for {d}",
  "Lister": "Lists",
  "Tabel": "Table",
  "Billede eller link": "Picture or link",
  "Indsæt": "Insert",
  "Smart": "Smart",
  "Billede": "Picture",
  "Link": "Link",
  "Billedet lægges ind …": "Adding the picture …",
  "Billedet kom ikke med: {e}": "The picture was not added: {e}",
  "Webadresse": "Web address",
  "Tilføj »{t}« uden vare": "Add »{t}« without a product",
  "Søger …": "Searching …",
  "Tilbud": "Offer",
  "Fra Home Assistant": "From Home Assistant",
  "Steder": "Places",
  "Dine steder": "Your places",
  "Noten er sat ind": "The note is pasted in",
  "Del »{t}«": "Share »{t}«",
  "planen": "the plan",
  "I Hverdagsro": "In Hverdagsro",
  "Hele familien": "The whole family",
  "Kun dem jeg vælger": "Only the ones I choose",
  "Alle i familien ser planen. Far og mor kan rette, alle kan sætte kryds.": "Everyone in the family sees the plan. Parents can edit, everyone can tick.",
  "De får en besked nu, og når der ændres noget.": "They get a message now, and when something changes.",
  "Kun du ser planen.": "Only you see the plan.",
  "{n} har delt planen med dig.": "{n} shared the plan with you.",
  "Familiens plan. Far eller mor bestemmer, hvem der ser den.": "The family's plan. A parent decides who sees it.",
  "Ud af Hverdagsro": "Out of Hverdagsro",
  "Del som note": "Share as a note",
  "Kopiér som tekst": "Copy as text",
  "Udskriv eller gem som PDF": "Print or save as PDF",
  "Hele familien ser planen": "The whole family sees the plan",
  "Planen er delt": "The plan is shared",
  "Kun du ser planen": "Only you see the plan",
  "Kopieret – sæt det ind i Noter eller en besked": "Copied – paste it into Notes or a message",
  "Kunne ikke kopiere": "Could not copy",
  "valgfri": "optional",
  "Ny linje": "New line",
  "Blokkens menu": "The block's menu",
  "Hvem og hvornår": "Who and when",
  "også i Opgaver": "also in Tasks",
  "Brug denne næste gang der står »{w}«": "Use this next time it says »{w}«",
  "Søg en vare, fx »kartofler«": "Search a product, e.g. »potatoes«",
  "Ryk de næste lige så meget": "Move the next ones as much",
  "{n} dage før": "{n} days before",
  "{n} dage efter": "{n} days after",
  "Tryk på en tid": "Tap a time",
  "Fx »dagen før kl 12 lav and«": "E.g. »day before 12:00 cook duck«",
  "Pris": "Price",
  "betalt": "paid",
  "Strøm til bilen": "Power for the car",
  "fra Kørsel": "from Driving",
  "ca. {k} kWh ud og hjem": "about {k} kWh there and back",
  "personer": "people",
  "dage": "days",
  "Ramme": "Limit",
  "{n} kr over": "{n} kr over",
  "{n} kr tilbage": "{n} kr left",
  "Betalt {n}": "Paid {n}",
  "Mangler {n}": "Missing {n}",
  "pr. person": "per person",
  "pr. dag": "per day",
  "pr. person pr. dag": "per person per day",
  "i alt": "in all",
  "Fx »Badeland 150 pp« eller »Mad 400 pr dag«": "E.g. »Water park 150 pp« or »Food 400 per day«",
  "Række": "Row",
  "Kolonne": "Column",
  "Billedet kunne ikke hentes": "The picture could not be loaded",
  "Billedtekst": "Caption",
  "Hvorhen?": "Where to?",
  "Skriv hvorhen, så kommer ruten, hvilken bil der rækker, og ladestop ud og hjem.": "Write where to, and the route, which car makes it and charging stops there and back follow.",
  "Hjem": "Home",
  "Lynlader": "Fast charger",
  "Lad {m} min til {p} %": "Charge {m} min to {p} %",
  "{n} ladestop": "{n} charging stops",
  "Ingen ladestop": "No charging stops",
  "Ladet op på stedet": "Charged there",
  "Uden at lade derude": "Without charging there",
  "Lad videre hjemme": "Charge on at home",
  "Lad i EV Planner": "Charge in EV Planner",
  "Åbn i Kort": "Open in Maps",
  "Fremme": "Arrive",
  "kør {t}": "leave {t}",
  "Ud": "Out",
  "Bil": "Car",
  "Hjemturen": "The way home",
  "Hjem dato": "Home date",
  "Kør hjem kl.": "Leave for home at",
  "Lad op derude, før I kører hjem.": "Charge there before you drive home.",
  "Vi lader på stedet": "We charge there",
  "Familiens": "The family's",
  "Kun min": "Only mine",
  "Jul og nytår\n\nTodos:\n- [ ] Handle ind\n\nJuleaften\nAnd: Mormor og morfar\n17:00: Spise": "Christmas\n\nTodos:\n- [ ] Shopping\n\nChristmas Eve\nDuck: Grandma and Grandpa\n17:00: Dinner",
  "Vælg en kalender under Kalender først": "Choose a calendar under Calendar first",
  "Kørsel til {to}": "Drive to {to}",
  "Kørslen er i kalenderen": "The drive is in the calendar",
  "Stederne og ruten findes med OpenStreetMap: det I skriver og husets placering sendes til OpenStreetMaps tjenester (Photon, OSRM, Overpass). Kortet er OpenStreetMaps, hentet gennem Home Assistant og gemt der en måned.": "Places and the route come from OpenStreetMap: what you write and the home's location are sent to OpenStreetMap services (Photon, OSRM, Overpass). The map is OpenStreetMap's, fetched through Home Assistant and kept there for a month.",
  "Del {n} som note": "Share {n} as a note",
  "Det blev ikke gemt: {e}": "It was not saved: {e}",
  "Budget": "Budget",
  "navn og pris, pr. person eller dag": "name and price, per person or day",
  "Punktliste": "Bullet list",
  "punkter": "bullets",
  "rækker og kolonner": "rows and columns",
  "et billede": "a picture",
  "en side på nettet": "a page on the web",
  "Titel": "Title",
};

export default {
  id: "plans",
  views: {
    planer: { module: "lists", title: (ctx) => ctx.t("Planer"), render: pOverview },
    plan: noteView,
  },
  acts,
  inputs: {},
  init,
  css,
  en,
};
