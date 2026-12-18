/* Hverdagsro – opret (0.65.0): the task model, Hurtig opret and "write it in the + field".

   The model (design round 9):
     Opgave  – done once, maybe with a deadline (a mission with once: true, made, date; done_on when it is done).
     Pligt   – the same again and again (a mission with days), maybe in turns between members (turns).
     Rutine  – the children's picture cards (hv-kids.js); not a task.
   Points are a choice on an Opgave or a Pligt, not a kind: 0 = a family chore (counts towards a perfect day),
   more = an extra job (points for the shop).

     quickCreate(ctx, only, member)   → the Opret sheet (six kinds) or straight to one kind's form
     dutyForm(ctx, mission)           → a Pligt's form (new, or to change / delete one)
     parseCreate(ctx, text)           → { kind, title, who[], date, time, end, days } read from a sentence
     createRows(ctx, raw, first)      → rows for the + field ("Katrine: ring til tandlæge fredag")
     addTask(ctx, text, member)       → an Opgave from a sentence (the inline fields) */
import { esc, slug, whoseTurn } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { own } from "./hv-text.js";

const DAYS = ["mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag", "søndag"];
const SHORT = ["M", "T", "O", "T", "F", "L", "S"];
const day0 = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const wdOf = (d) => (d.getDay() + 6) % 7;
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
const partOf = (time) => {
  const h = time ? parseInt(time, 10) : 12;
  return h < 10 ? "morning" : h < 14 ? "day" : h < 18 ? "afternoon" : "evening";
};

/* Who can have tasks: the children with missions on, and the grown-ups. */
function owners(ctx) {
  return [...ctx.members().filter((m) => m.role === "child" && ctx.feature(m, "missions")), ...ctx.parents()];
}
function newId(title, list) {
  let id = slug(title).replace(/_/g, "-").replace(/^[^a-z0-9]+/, "").slice(0, 40);
  if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(id)) id = `m${Date.now().toString(36)}`;
  let out = id, n = 2;
  while (list.some((x) => x.id === out)) out = `${id.slice(0, 44)}-${n++}`;
  return out;
}

/* ------------------------------------------------------------------ saving */
async function saveTask(ctx, { title, who, date = null, points = 0, time = null }) {
  const list = [...(ctx.data.missions || [])];
  const m = ctx.member(who);
  list.push({ id: newId(title, list), title, member: who, once: true, made: iso(day0()), date, time, points: m?.role === "child" ? points : 0, days: [0, 1, 2, 3, 4, 5, 6], emoji: "", part: partOf(time) });
  const msg = ctx.t("Opgaven er oprettet til {name}", { name: m?.name || ctx.t("alle børn") }); // before the await: the module's texts
  if (!(await ctx.save("missions", list))) return false;
  ctx.toast(msg);
  ctx.render();
  return true;
}
async function saveDuty(ctx, d, old = null) {
  const list = [...(ctx.data.missions || [])];
  const turns = d.turns && d.turns.length > 1 ? d.turns : [];
  const row = { ...(old || {}), title: d.title, member: turns[0] || d.who, turns, days: d.days, time: d.time || null, points: d.points || 0, once: false, part: partOf(d.time) };
  if (old) list[list.findIndex((x) => x.id === old.id)] = row;
  else list.push({ ...row, id: newId(d.title, list), emoji: "" });
  const msg = old ? ctx.t("Pligten er gemt") : ctx.t("Pligten er oprettet");
  if (!(await ctx.save("missions", list))) return false;
  ctx.toast(msg);
  ctx.render();
  return true;
}
const CAL_CREATE = 1;
async function saveEvent(ctx, { title, who, date, time, end }) {
  const own_ = who.length === 1 ? ctx.member(who[0])?.calendar : null;
  const shared = (ctx.data.settings.calendars || []).filter((c) => c !== ctx.data.settings.meals_calendar);
  const ok = (c) => ((ctx.hass.states[c]?.attributes?.supported_features || 0) & CAL_CREATE) !== 0;
  const target = [own_, ...shared, ...ctx.members().map((m) => m.calendar)].find((c) => c && ok(c));
  if (!target) {
    ctx.toast(ctx.t("Ingen af kalenderne kan få nye aftaler fra Home Assistant"));
    return false;
  }
  const d = date || iso(day0());
  const desc = who.length && !own_ ? `${ctx.t("For")}: ${who.map((w) => ctx.member(w)?.name || w).join(", ")}` : "";
  const data = time
    ? { start_date_time: `${d} ${time}:00`, end_date_time: `${d} ${end && end > time ? end : addHour(time)}:00` }
    : { start_date: d, end_date: iso(plus(new Date(`${d}T12:00:00`), 1)) };
  const msg = ctx.t("Aftalen er gemt");
  const res = await ctx.call("calendar", "create_event", { entity_id: target, summary: title, ...data, ...(desc ? { description: desc } : {}) });
  if (!res) return false;
  ctx.drop?.("ev:");
  ctx.toast(msg);
  ctx.render();
  return true;
}
const addHour = (t) => `${String(Math.min(23, parseInt(t, 10) + 1)).padStart(2, "0")}:${t.slice(3, 5)}`;

/* ------------------------------------------------------------------ reading a sentence */
export function parseCreate(ctx, text) {
  let s = ` ${String(text || "").toLowerCase().replace(/\s+/g, " ").trim()} `;
  const out = { kind: null, title: "", who: [], date: null, time: null, end: null, days: null, explicit: false, lead: false };
  const take = (re, fn) => {
    const m = s.match(re);
    if (!m) return false;
    fn(m);
    s = s.replace(m[0], " ");
    return true;
  };
  // the kind, when it is said
  take(/ (aftale|aftalen)[:]? /, () => ((out.kind = "aftale"), (out.explicit = true)));
  take(/ (pligt|fast opgave)[:]? /, () => ((out.kind = "pligt"), (out.explicit = true)));
  take(/ (opgave|husk|husk at)[:]? /, () => ((out.kind = out.kind || "opgave"), (out.explicit = true)));
  // who: first names, "Katrine:" first makes it the main row
  const people = owners(ctx).map((m) => ({ m, first: m.name.split(/\s+/)[0].toLowerCase() })).filter((x) => x.first.length >= 2);
  for (const { m, first } of people) {
    const re = new RegExp(` ${first}(s)?[:,]? `);
    if (re.test(s)) {
      if (s.trimStart().startsWith(first)) out.lead = true;
      out.who.push(m.id);
      s = s.replace(re, " ");
    }
  }
  // how often
  take(/ hver (dag|eneste dag) /, () => (out.days = [0, 1, 2, 3, 4, 5, 6]));
  take(/ (alle hverdage|hver hverdag|på hverdage|hverdage) /, () => (out.days = [0, 1, 2, 3, 4]));
  take(/ (i weekenden|hver weekend|weekender) /, () => (out.days = [5, 6]));
  take(/ hver uge /, () => (out.days = [wdOf(new Date())]));
  take(/ hver ((?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?:(?:,| og) (?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag))*) /, (m) => {
    out.days = DAYS.map((d, i) => (m[1].includes(d) ? i : -1)).filter((i) => i >= 0);
  });
  // when
  const t0 = day0();
  take(/ (i dag) /, () => (out.date = iso(t0)));
  take(/ (i morgen) /, () => (out.date = iso(plus(t0, 1))));
  take(/ (i overmorgen) /, () => (out.date = iso(plus(t0, 2))));
  if (!out.days)
    take(/ (?:på |næste )?(mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag) /, (m) => {
      // "fredag" on a Friday is today; "næste fredag" then is a week on
      const n = (DAYS.indexOf(m[1]) - wdOf(t0) + 7) % 7;
      out.date = iso(plus(t0, n === 0 && /næste/.test(m[0]) ? 7 : n));
    });
  take(/ (?:d\. ?|den )?(\d{1,2})\/(\d{1,2}) /, (m) => {
    const y = t0.getFullYear(), d = new Date(y, +m[2] - 1, +m[1]);
    if (d.getMonth() === +m[2] - 1) out.date = iso(d < t0 ? new Date(y + 1, +m[2] - 1, +m[1]) : d);
  });
  const hm = (h, mi) => (+h < 24 && +(mi || 0) < 60 ? `${String(+h).padStart(2, "0")}:${String(+(mi || 0)).padStart(2, "0")}` : null);
  take(/ (?:kl\.? ?|klokken )?(\d{1,2})(?:[.:](\d{2}))? ?(?:-|–|til) ?(\d{1,2})(?:[.:](\d{2}))? /, (m) => ((out.time = hm(m[1], m[2])), (out.end = hm(m[3], m[4]))));
  if (!out.time) take(/ (?:kl\.? ?|klokken )(\d{1,2})(?:[.:](\d{2}))? /, (m) => (out.time = hm(m[1], m[2])));
  if (!out.time) take(/ (\d{1,2})[.:](\d{2}) /, (m) => (out.time = hm(m[1], m[2])));
  if (!out.time) take(/ senest (\d{1,2})(?:[.:](\d{2}))? /, (m) => (out.time = hm(m[1], m[2])));
  // what is left is the title
  let title = s.replace(/ (skal|på|til|om|at|kl\.?) (?=$| )/g, " ").replace(/^\s*(skal|at)\s+/, "").replace(/[\s:,.-]+$/, "").replace(/^[\s:,.-]+/, "").replace(/\s+/g, " ").trim();
  out.title = cap(title);
  if (!out.kind) out.kind = out.days ? "pligt" : out.time ? "aftale" : "opgave";
  return out;
}

/* ------------------------------------------------------------------ the + field */
// The choices made on the preview's chips, kept while the text is the same.
const PICK = { text: "", who: null, when: null, kind: null };
const KINDS = ["opgave", "pligt", "aftale"];
const kindName = (ctx, k) => ({ opgave: ctx.t("Opgave"), pligt: ctx.t("Pligt"), aftale: ctx.t("Aftale") })[k];
function whenWord(ctx, c) {
  if (c.kind === "pligt") {
    const d = [...(c.days || [])].sort().join(",");
    return d === "0,1,2,3,4,5,6" ? ctx.t("hver dag") : d === "0,1,2,3,4" ? ctx.t("hverdage") : d === "5,6" ? ctx.t("weekender") : (c.days || []).map((i) => DAYS[i]).join(", ");
  }
  if (!c.date) return c.kind === "aftale" ? ctx.t("i dag") : ctx.t("ingen frist");
  const n = Math.round((new Date(`${c.date}T00:00:00`) - day0()) / 864e5);
  return n === 0 ? ctx.t("i dag") : n === 1 ? ctx.t("i morgen") : n < 7 ? DAYS[wdOf(new Date(`${c.date}T12:00:00`))] : ctx.fmt.date(new Date(`${c.date}T12:00:00`), { day: "numeric", month: "short" });
}
const WHEN_STEPS = [0, 1, 2, 3, 4, 5, 6, null];
export function createRows(ctx, raw) {
  if (!ctx.isParent || !ctx.on("missions")) return [];
  const c = parseCreate(ctx, raw);
  if (c.title.length < 2) return [];
  const said = c.who.length || c.date || c.time || c.days || c.explicit;
  if (!said) return [];
  if (PICK.text !== raw) Object.assign(PICK, { text: raw, who: null, when: null, kind: null });
  const kind = PICK.kind || c.kind;
  const who = PICK.who ? [PICK.who] : c.who.length ? c.who : [ctx.me?.role === "parent" ? ctx.me.id : owners(ctx)[0]?.id].filter(Boolean);
  const date = PICK.when !== null ? (PICK.when === "none" ? null : iso(plus(day0(), PICK.when))) : c.date;
  const days = kind === "pligt" ? c.days || (date ? [wdOf(new Date(`${date}T12:00:00`))] : [0, 1, 2, 3, 4, 5, 6]) : null;
  const cand = { ...c, kind, who, date, days };
  if (kind === "aftale" && !ctx.on("calendar")) return [];
  const names = who.map((w) => ctx.member(w)?.name || w).join(", ");
  const icon = { opgave: "M9 12l2 2 4-4M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", pligt: "M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5", aftale: "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4" }[kind];
  const color = { opgave: "#9B83FF", pligt: "#2CC4B8", aftale: "#FF8E70" }[kind];
  const run = async () => {
    const ok =
      kind === "opgave"
        ? await saveTask(ctx, { title: cand.title, who: who[0], date, time: cand.time })
        : kind === "pligt"
          ? await saveDuty(ctx, { title: cand.title, who: who[0], turns: who.length > 1 ? who : [], days, time: cand.time, points: 0 })
          : await saveEvent(ctx, { title: cand.title, who, date, time: cand.time, end: cand.end });
    if (ok) Object.assign(PICK, { text: "", who: null, when: null, kind: null });
    return ok;
  };
  const people = owners(ctx);
  const stepWhen = () => {
    const now = PICK.when === null ? (date ? Math.round((new Date(`${date}T00:00:00`) - day0()) / 864e5) : null) : PICK.when === "none" ? null : PICK.when;
    const i = WHEN_STEPS.indexOf(now);
    const nx = WHEN_STEPS[(i + 1) % WHEN_STEPS.length];
    PICK.when = nx === null ? "none" : nx;
  };
  const chips = [
    { t: `${kindName(ctx, kind)} ▾`, on: true, run: () => (PICK.kind = KINDS[(KINDS.indexOf(kind) + 1) % KINDS.length]) },
    { t: names || ctx.t("Hvem?"), on: true, run: () => (PICK.who = people[(people.findIndex((p) => p.id === who[0]) + 1) % people.length]?.id || null) },
    { t: `${whenWord(ctx, cand)}${cand.time ? ` ${cand.time.replace(":", ".")}` : ""}`, on: true, run: stepWhen },
  ];
  const title = { opgave: ctx.t("Ny opgave: {what}", { what: cand.title }), pligt: ctx.t("Ny pligt: {what}", { what: cand.title }), aftale: ctx.t("Ny aftale: {what}", { what: cand.title }) }[kind];
  return [{ k: `cr-${kind}`, icon, color, title, sub: ctx.t("{who} · {when} · tryk på knapperne for at rette", { who: names, when: whenWord(ctx, cand) }), run, chips, lead: c.lead || c.explicit }];
}

/* An Opgave from one line in an inline field (a person page, Opgaver): the sentence may name who and when. */
export async function addTask(ctx, text, member = null) {
  const c = parseCreate(ctx, text);
  if (!c.title) return false;
  if (c.kind === "pligt" && c.days) return saveDuty(ctx, { title: c.title, who: c.who[0] || member, turns: c.who.length > 1 ? c.who : [], days: c.days, time: c.time, points: 0 });
  return saveTask(ctx, { title: c.title, who: c.who[0] || member || ctx.me?.id, date: c.date, time: c.time });
}

/* ------------------------------------------------------------------ Hurtig opret */
const chip = (on, attrs, inner, cls = "") => `<button type="button" class="op-chip ${cls}" aria-pressed="${on}" ${attrs}>${inner}</button>`;
const avChip = (ctx, m, on, attrs = "") => chip(on, `data-who="${esc(m.id)}" ${attrs}`, `${ctx.avatar(m.id, "sm")}<span>${esc(m.name.split(/\s+/)[0])}</span>`, "who");

export function quickCreate(ctx, only = null, member = null) {
  if (!ctx.isParent) return ctx.toast(ctx.t("Det kan kun far eller mor"));
  if (only === "reward") return ctx.acts["home-reward-form"]?.(document.createElement("button"), null, ctx, member);
  const tiles = [
    ctx.on("missions") && ["opgave", "Opgave", "M9 12l2 2 4-4M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "#C3B4FF"],
    ctx.on("missions") && ["pligt", "Pligt", "M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5", "#2CC4B8"],
    ctx.on("board") && ["rutine", "Rutinekort", "M3 5h7v7H3zM14 5h7v7h-7zM3 15h7v5H3zM14 15h7v5h-7z", "#F6C243"],
    ctx.on("calendar") && ["aftale", "Aftale", "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4", "#FF8E70"],
    ctx.on("shop") && ["belonning", "Belønning", "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z", "#F6C243"],
    ctx.on("lists") && ["liste", "Liste", "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01", "#3CCB83"],
  ].filter(Boolean);
  let kind = only === "duty" ? "pligt" : tiles.some((t) => t[0] === "opgave") ? "opgave" : null;
  const ico = (d, c) => `<svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const s = ctx.sheet(`<div class="op"><h2>${esc(ctx.t("Opret"))}</h2>
    <div class="op-kinds" role="group" aria-label="${esc(ctx.t("Hvad vil du oprette?"))}">${tiles.map(([k, n, d, c]) => `<button type="button" class="op-kind" data-k="${k}" aria-pressed="${k === kind}">${ico(d, c)}<b>${esc(ctx.t(n))}</b></button>`).join("")}</div>
    <div class="op-form"></div></div>`, { cls: "op-sheet" });
  const paint = () => {
    s.el.querySelectorAll(".op-kind").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === kind)));
    const box = s.el.querySelector(".op-form");
    if (kind === "opgave") taskForm(ctx, box, member, () => s.close());
    else if (kind === "pligt") dutyBody(ctx, box, null, member, () => s.close());
    else box.innerHTML = "";
  };
  s.el.querySelector(".op-kinds").addEventListener("click", (e) => {
    const b = e.target.closest("[data-k]");
    if (!b) return;
    const k = b.dataset.k;
    if (k === "opgave" || k === "pligt") {
      kind = k;
      return paint();
    }
    s.close();
    if (k === "aftale") return ctx.acts["lists-newev"] ? ctx.acts["lists-newev"](document.createElement("button"), null, ctx) : ctx.go("kalender");
    if (k === "belonning") return ctx.acts["home-reward-form"]?.(document.createElement("button"), null, ctx, member);
    if (k === "liste") return ctx.acts["lists-newlist"] ? ctx.acts["lists-newlist"](document.createElement("button"), null, ctx) : ctx.go("lister");
    if (k === "rutine") return ctx.go("rutiner:tavle");
  });
  paint();
}

function taskForm(ctx, box, member, done) {
  const people = owners(ctx);
  let who = member && people.some((p) => p.id === member) ? member : ctx.me?.role === "parent" ? ctx.me.id : people[0]?.id;
  let when = null, pts = false, n = 10;
  const t0 = day0();
  const whens = [[iso(t0), ctx.t("I dag")], [iso(plus(t0, 1)), ctx.t("I morgen")], [iso(plus(t0, 2)), cap(DAYS[wdOf(plus(t0, 2))])], [iso(plus(t0, 3)), cap(DAYS[wdOf(plus(t0, 3))])], [null, ctx.t("Ingen frist")]];
  const draw = () => {
    const kid = ctx.member(who)?.role === "child" && ctx.on("points") && ctx.feature(ctx.member(who), "points");
    const title = box.querySelector("#op-t")?.value || "";
    box.innerHTML = `<form class="op-f" novalidate>
      <label class="op-l"><span>${esc(ctx.t("Hvad skal gøres?"))}</span><input id="op-t" required maxlength="80" value="${esc(title)}" placeholder="${esc(ctx.t("Fx Ring til tandlægen"))}"></label>
      <div class="op-l"><span>${esc(ctx.t("Hvem"))}</span><div class="op-chips">${people.map((m) => avChip(ctx, m, m.id === who)).join("")}${people.some((m) => m.role === "child") ? chip(who === "all", `data-who="all"`, esc(ctx.t("Alle børn"))) : ""}</div></div>
      <div class="op-l"><span>${esc(ctx.t("Hvornår"))}</span><div class="op-chips">${whens.map(([v, l]) => chip(v === when, `data-when="${v || ""}"`, esc(l))).join("")}<input type="date" class="op-date" aria-label="${esc(ctx.t("Vælg dato"))}" value="${when && !whens.some(([v]) => v === when) ? when : ""}"></div></div>
      ${kid ? `<div class="op-sw"><svg viewBox="0 0 24 24" fill="none" stroke="#F6C243" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg><span><b>${esc(ctx.t("Giver point"))}</b><small>${esc(pts ? ctx.t("{n} point, når den er klaret", { n }) : ctx.t("Ellers er det en almindelig opgave"))}</small></span>${pts ? `<span class="op-step"><button type="button" data-pt="-5" aria-label="${esc(ctx.t("Færre point"))}">−</button><b>${n}</b><button type="button" data-pt="5" aria-label="${esc(ctx.t("Flere point"))}">+</button></span>` : ""}<button type="button" role="switch" class="op-tog" aria-checked="${pts}" aria-label="${esc(ctx.t("Giver point"))}" data-pts><i></i></button></div>` : ""}
      <button class="btn op-go" type="submit">${esc(ctx.t("Opret opgave"))}</button></form>`;
    const f = box.querySelector("form");
    f.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.who) (who = b.dataset.who), draw();
      else if ("when" in b.dataset) (when = b.dataset.when || null), draw();
      else if ("pts" in b.dataset) (pts = !pts), draw();
      else if (b.dataset.pt) (n = Math.max(1, Math.min(500, n + +b.dataset.pt))), draw();
    });
    f.querySelector(".op-date").addEventListener("change", (e) => {
      when = e.target.value || null;
      draw();
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const t = f.querySelector("#op-t").value.trim();
      if (!t) return f.querySelector("#op-t").focus();
      if (await saveTask(ctx, { title: t, who, date: when, points: pts ? n : 0 })) done();
    });
  };
  draw();
  setTimeout(() => box.querySelector("#op-t")?.focus(), 60);
}

/* A Pligt's form in a box: new, or an existing one to change or delete. */
function dutyBody(ctx, box, old, member, done) {
  const people = owners(ctx);
  let turns = old?.turns?.length > 1 ? [...old.turns] : [];
  let who = old?.member || (member && people.some((p) => p.id === member) ? member : people.find((p) => p.role === "child")?.id || people[0]?.id);
  let rot = turns.length > 1;
  const daysStr = (d) => [...(d || [])].sort().join(",");
  let days = old ? [...old.days] : [0, 1, 2, 3, 4, 5, 6];
  let often = daysStr(days) === "0,1,2,3,4,5,6" ? "day" : days.length === 1 ? "week" : "days";
  let time = old?.time || "", job = (old?.points || 0) > 0, n = old?.points || 20;
  const draw = () => {
    const title = box.querySelector("#op-t")?.value ?? old?.title ?? "";
    const kids = (rot ? turns : [who]).some((id) => ctx.member(id)?.role === "child") && ctx.on("points");
    const order = rot ? turns.map((id) => ctx.member(id)?.name.split(/\s+/)[0]).filter(Boolean) : [];
    box.innerHTML = `<form class="op-f" novalidate>
      <label class="op-l"><span>${esc(ctx.t("Pligt"))}</span><input id="op-t" required maxlength="80" value="${esc(title)}" placeholder="${esc(ctx.t("Fx Tøm opvaskeren"))}"></label>
      <div class="op-l"><span class="op-lh">${esc(ctx.t("Hvem"))}<button type="button" role="switch" class="op-rot" aria-checked="${rot}" data-rot>⇄ ${esc(ctx.t("På skift"))}</button></span>
        <div class="op-chips">${people.map((m) => avChip(ctx, m, rot ? turns.includes(m.id) : m.id === who)).join("")}</div>
        ${rot ? `<small class="op-note">${esc(order.length > 1 ? ctx.t("Skifter hver gang: {names}", { names: order.join(" → ") }) : ctx.t("Vælg dem, der skiftes til"))}</small>` : ""}</div>
      <div class="op-l"><span>${esc(ctx.t("Hvor tit"))}</span><div class="op-seg">${[["day", ctx.t("Hver dag")], ["days", ctx.t("Ugedage")], ["week", ctx.t("Hver uge")]].map(([k, l]) => `<button type="button" data-often="${k}" aria-pressed="${often === k}">${esc(l)}</button>`).join("")}</div>
        ${often !== "day" ? `<div class="op-days">${SHORT.map((l, i) => `<button type="button" data-day="${i}" aria-pressed="${days.includes(i)}" aria-label="${esc(cap(DAYS[i]))}">${l}</button>`).join("")}</div>` : ""}
        <label class="op-time"><span>${esc(ctx.t("Senest kl."))}</span><input type="time" id="op-tm" value="${esc(time)}"></label></div>
      ${kids ? `<div class="op-l"><span>${esc(ctx.t("Slags"))}</span><div class="op-two"><button type="button" data-job="0" aria-pressed="${!job}"><b>${esc(ctx.t("Familiepligt"))}</b><small>${esc(ctx.t("Ingen point. Tæller til perfekt dag."))}</small></button><button type="button" data-job="1" class="gold" aria-pressed="${job}"><b>${esc(ctx.t("Ekstra job"))}</b><small>${esc(ctx.t("Giver point til pointshoppen."))}</small></button></div>
        ${job ? `<div class="op-sw gold"><span><b>${esc(ctx.t("Point pr. gang"))}</b></span><span class="op-step"><button type="button" data-pt="-5" aria-label="${esc(ctx.t("Færre point"))}">−</button><b>${n}</b><button type="button" data-pt="5" aria-label="${esc(ctx.t("Flere point"))}">+</button></span></div>` : ""}</div>` : ""}
      <div class="op-acts">${old ? `<button type="button" class="btn soft" data-del>${svg("trash")}${esc(ctx.t("Slet"))}</button>` : ""}<button class="btn op-go" type="submit">${esc(old ? ctx.t("Gem") : ctx.t("Opret pligt"))}</button></div></form>`;
    const f = box.querySelector("form");
    f.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || b.type === "submit") return;
      time = f.querySelector("#op-tm").value;
      if (b.dataset.who) {
        const id = b.dataset.who;
        if (rot) turns = turns.includes(id) ? turns.filter((x) => x !== id) : [...turns, id];
        else who = id;
      } else if ("rot" in b.dataset) {
        rot = !rot;
        turns = rot ? [who] : [];
      } else if (b.dataset.often) {
        often = b.dataset.often;
        days = often === "day" ? [0, 1, 2, 3, 4, 5, 6] : often === "week" ? [days.length === 1 ? days[0] : wdOf(new Date())] : days.length === 7 ? [0, 1, 2, 3, 4] : days;
      } else if (b.dataset.day) {
        const i = +b.dataset.day;
        days = often === "week" ? [i] : days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort();
      } else if (b.dataset.job) job = b.dataset.job === "1";
      else if (b.dataset.pt) n = Math.max(1, Math.min(500, n + +b.dataset.pt));
      else if ("del" in b.dataset) {
        return ctx.confirm(ctx.t("Slet {what}?", { what: old.title }), ctx.t("Pligten forsvinder for alle."), ctx.t("Slet"), async () => {
          if (await ctx.save("missions", (ctx.data.missions || []).filter((x) => x.id !== old.id))) {
            done();
            ctx.render();
          }
        });
      } else return;
      draw();
    });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const t = f.querySelector("#op-t").value.trim();
      if (!t) return f.querySelector("#op-t").focus();
      if (!days.length) return ctx.toast(ctx.t("Vælg mindst én dag"));
      if (rot && turns.length < 2) return ctx.toast(ctx.t("Vælg mindst to, der skiftes"));
      const ok = await saveDuty(ctx, { title: t, who, turns: rot ? turns : [], days, time: f.querySelector("#op-tm").value || null, points: job ? n : 0 }, old);
      if (ok) done();
    });
  };
  draw();
}
export function dutyForm(ctx, mission = null, member = null) {
  if (!ctx.isParent) return;
  const s = ctx.sheet(`<div class="op"><h2>${esc(mission ? ctx.t("Ret pligt") : ctx.t("Ny pligt"))}</h2><div class="op-form"></div></div>`, { cls: "op-sheet" });
  dutyBody(ctx, s.el.querySelector(".op-form"), mission, member, () => s.close());
}

/* ------------------------------------------------------------------ texts, styles */
const acts = {
  "op-duty": (el, e, ctx) => dutyForm(ctx, (ctx.data.missions || []).find((x) => x.id === el.dataset.id) || null, el.dataset.member || null),
  "op-new": (el, e, ctx) => quickCreate(ctx, el.dataset.kind || null, el.dataset.member || null),
};
const inputs = {};
/* Enter in an inline "Ny opgave" field (data-op-add, data-member) makes the Opgave. */
function init(ctx) {
  const root = ctx.root;
  if (!root || root.__opAdd) return;
  root.__opAdd = true;
  root.addEventListener("keydown", async (e) => {
    const inp = e.composedPath?.()[0];
    if (e.key !== "Enter" || !inp?.matches?.("input[data-op-add]")) return;
    e.preventDefault();
    const v = inp.value.trim();
    if (!v || !ctx.isParent) return;
    inp.disabled = true;
    const ok = await addTask(ctx, v, inp.dataset.member || null);
    inp.disabled = false;
    if (ok) inp.value = "";
  });
}
const css = `
.op h2 { margin: 0 0 12px; }
.op-kinds { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-bottom: 16px; }
.op-kind { min-height: 72px; border: 0; border-radius: 16px; background: var(--surface-2); color: var(--ink); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; font: inherit; cursor: pointer; }
.op-kind svg { width: 22px; height: 22px; } .op-kind b { font-weight: 800; font-size: 14px; }
.op-kind[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--violet); background: color-mix(in srgb, var(--violet) 16%, var(--surface-2)); }
.op-f { display: flex; flex-direction: column; gap: 14px; }
.op-l { display: flex; flex-direction: column; gap: 6px; } .op-l > span, .op-lh { font-size: 13px; font-weight: 800; color: var(--muted); }
.op-lh { display: flex; justify-content: space-between; align-items: center; }
.op-l input:not([type=date]):not([type=time]) { min-height: 52px; padding: 0 14px; border-radius: 14px; font-size: 17px; font-weight: 700; }
.op-chips { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.op-chip { min-height: 44px; padding: 0 16px; border: 0; border-radius: 22px; background: var(--surface-2); color: var(--ink); font: inherit; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 8px; }
.op-chip.who { padding-left: 6px; } .op-chip.who .av { width: 32px; height: 32px; flex: none; }
.op-chip[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--violet); font-weight: 800; background: color-mix(in srgb, var(--violet) 16%, var(--surface-2)); }
.op-date { min-height: 44px; border-radius: 22px; padding: 0 12px; max-width: 150px; }
.op-rot { min-height: 36px; padding: 0 12px; border: 0; border-radius: 18px; background: var(--surface-2); color: var(--muted); font: inherit; font-size: 13.5px; font-weight: 800; cursor: pointer; }
.op-rot[aria-checked="true"] { color: var(--petrol); background: color-mix(in srgb, var(--petrol) 18%, var(--surface-2)); }
.op-note { color: var(--petrol); font-size: 13.5px; font-weight: 700; }
.op-seg { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; padding: 4px; border-radius: 14px; background: var(--bg); }
.op-seg button { min-height: 40px; border: 0; border-radius: 10px; background: transparent; color: var(--muted); font: inherit; font-weight: 700; cursor: pointer; }
.op-seg button[aria-pressed="true"] { background: var(--surface-2); color: var(--ink); font-weight: 800; }
.op-days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
.op-days button { min-height: 44px; border: 0; border-radius: 12px; background: var(--surface-2); color: var(--muted); font: inherit; font-weight: 800; cursor: pointer; }
.op-days button[aria-pressed="true"] { background: var(--violet); color: #fff; }
.op-time { display: flex; align-items: center; gap: 10px; color: var(--muted); font-size: 14px; font-weight: 700; } .op-time input { min-height: 40px; border-radius: 12px; padding: 0 10px; }
.op-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.op-two button { min-height: 84px; padding: 10px 12px; border: 0; border-radius: 16px; text-align: left; background: var(--surface-2); color: var(--ink); font: inherit; cursor: pointer; display: flex; flex-direction: column; gap: 2px; }
.op-two button small { color: var(--muted); font-size: 13px; }
.op-two button[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--violet); }
.op-two button.gold b { color: var(--gold); } .op-two button.gold[aria-pressed="true"] { box-shadow: inset 0 0 0 2px var(--gold); }
.op-sw { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 6px 6px 6px 14px; border-radius: 16px; background: var(--surface-2); }
.op-sw > svg { width: 22px; height: 22px; flex: none; } .op-sw > span:not(.op-step) { flex: 1; display: flex; flex-direction: column; } .op-sw small { color: var(--muted); font-size: 13px; }
.op-sw.gold { background: color-mix(in srgb, var(--gold) 14%, var(--surface-2)); color: var(--gold); }
.op-tog { width: 52px; height: 32px; border: 0; border-radius: 16px; background: var(--line); position: relative; cursor: pointer; flex: none; }
.op-tog i { position: absolute; left: 4px; top: 4px; width: 24px; height: 24px; border-radius: 12px; background: var(--muted); transition: transform .2s; }
.op-tog[aria-checked="true"] { background: var(--gold); } .op-tog[aria-checked="true"] i { transform: translateX(20px); background: #fff; }
.op-step { display: inline-flex; align-items: center; gap: 4px; } .op-step b { min-width: 34px; text-align: center; font-size: 17px; }
.op-step button { width: 44px; height: 44px; border: 0; border-radius: 12px; background: color-mix(in srgb, var(--gold) 22%, var(--surface)); color: var(--gold); font: inherit; font-size: 20px; font-weight: 800; cursor: pointer; }
.op-go { min-height: 54px; font-size: 17px; }
.op-acts { display: flex; gap: 8px; } .op-acts .op-go { flex: 1; }
@media (prefers-reduced-motion: reduce) { .op-tog i { transition: none; } }
`;
const en = {
  "Opgaven er oprettet til {name}": "The task is made for {name}", "alle børn": "all children", "Pligten er gemt": "The chore is saved", "Pligten er oprettet": "The chore is made",
  "Ingen af kalenderne kan få nye aftaler fra Home Assistant": "None of the calendars take new events from Home Assistant", For: "For", "Aftalen er gemt": "The event is saved",
  Opgave: "Task", Pligt: "Chore", Aftale: "Event", "hver dag": "every day", hverdage: "weekdays", weekender: "weekends", "i dag": "today", "i morgen": "tomorrow", "ingen frist": "no deadline",
  "Hvem?": "Who?", "Ny opgave: {what}": "New task: {what}", "Ny pligt: {what}": "New chore: {what}", "Ny aftale: {what}": "New event: {what}",
  "{who} · {when} · tryk på knapperne for at rette": "{who} · {when} · tap the buttons to change", "Det kan kun far eller mor": "Only a parent can do that",
  Rutinekort: "Routine card", Belønning: "Reward", Liste: "List", Opret: "Create", "Hvad vil du oprette?": "What do you want to create?",
  "I dag": "Today", "I morgen": "Tomorrow", "Ingen frist": "No deadline", "Hvad skal gøres?": "What needs doing?", "Fx Ring til tandlægen": "E.g. Call the dentist", Hvem: "Who", "Alle børn": "All children",
  Hvornår: "When", "Vælg dato": "Pick a date", "Giver point": "Gives points", "{n} point, når den er klaret": "{n} points when done", "Ellers er det en almindelig opgave": "Otherwise it is an ordinary task",
  "Færre point": "Fewer points", "Flere point": "More points", "Opret opgave": "Create task", "Fx Tøm opvaskeren": "E.g. Empty the dishwasher", "På skift": "Take turns",
  "Skifter hver gang: {names}": "Turns each time: {names}", "Vælg dem, der skiftes til": "Pick who takes turns", "Hvor tit": "How often", "Hver dag": "Every day", Ugedage: "Weekdays", "Hver uge": "Every week",
  "Senest kl.": "By", Slags: "Kind", Familiepligt: "Family chore", "Ingen point. Tæller til perfekt dag.": "No points. Counts towards a perfect day.", "Ekstra job": "Extra job",
  "Giver point til pointshoppen.": "Gives points for the point shop.", "Point pr. gang": "Points each time", Slet: "Delete", Gem: "Save", "Opret pligt": "Create chore",
  "Slet {what}?": "Delete {what}?", "Pligten forsvinder for alle.": "The chore goes for everyone.", "Vælg mindst én dag": "Pick at least one day", "Vælg mindst to, der skiftes": "Pick at least two to take turns",
  "Ret pligt": "Edit chore", "Ny pligt": "New chore",
};
quickCreate = own("opret", quickCreate); // eslint-disable-line no-func-assign
dutyForm = own("opret", dutyForm); // eslint-disable-line no-func-assign
createRows = own("opret", createRows); // eslint-disable-line no-func-assign
addTask = own("opret", addTask); // eslint-disable-line no-func-assign
export { whoseTurn };
export default { id: "opret", views: {}, acts, inputs, init, css, en };
