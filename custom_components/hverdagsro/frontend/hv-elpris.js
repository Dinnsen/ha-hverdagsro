/* Hverdagsro – Elpriser ("Kør billigst i nat") and StartBilligst (0.32.0, owner: Agent 3).
   The prototypes Elpriser.dc.html and StartBilligst.dc.html built on the household's own price sensor
   (settings.price) and appliances (data.appliances). Prices and starting come from hv-cheap.js.

   openElpriser(ctx, { appliance?, room? }) → the sheet ({ el, bg, close }); replaces 0.31.0's price popup (act en-price).
     A dark hero with the price now (counts up), the level, the next 30 hours as bars to scrub with a finger (forecast
     striped, NAT 00–06 marked), the cheapest hour tonight and the dearest tomorrow; the accordion "Kør billigst i nat
     · færdig før {cheap_until}" with the dishwasher, washer, dryer and those with a plug or reminder; one open
     at a time with programme chips and StartBilligst; what the plans save; EV Planner's cars only as a link.
   startBilligst(ctx, a, { program }) → html of the "start cheapest" block for appliance a (the boards embed it).
     Acts sb-plan / sb-cancel plan or cancel the start (planStart / cancelPlan); afterwards the block (or the whole
     Elpriser sheet) is drawn again in place. */
import { esc, morph, startOfDay } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { priceSlots, hourly, nextDeadline, cheapUntil, cheapestWindow, windowAvg, peakTomorrow, cost, progInfo, progLabel, startCapability, planStart, cancelPlan, planOf, machineState, priceSource, priceUnit, levelOf, Q, DOOR_TEXT } from "./hv-cheap.js";
import { evDomain, swipeToClose, navigateHa } from "./hv-energy.js";
import { own } from "./hv-text.js";

const HOUR = 3600e3;
const pad = (n) => String(n).padStart(2, "0");
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const KIND_ICON = { dish: "dish", washer: "washer", dryer: "dryer", oven: "oven", hob: "hob", coffee: "coffee", vacuum: "vacuum", mower: "tree", heatpump: "heatpump", hood: "hood", vent: "fan", fridge: "fridge", freezer: "freezer" };
const KIND_TINT = { dish: "#1F64B8", washer: "#6250D6", dryer: "#C2410C", oven: "#B45309", heatpump: "#E4572E", coffee: "#8B5E34" };
const STARTABLE = new Set(["dish", "washer", "dryer"]);
const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>';
const CHEV = '<svg class="ep-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const OK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/></svg>';
const CAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="15" height="10" rx="3"/><path d="M21 11v2M10 10l-1.5 3h3L10 16"/></svg>';

/* What the sheet remembers while it is open: the open row, the chosen programmes, "Flere" opened. */
const EP = { open: null, prog: {}, more: {}, pick: {} };

/* ------------------------------------------------------------------ small helpers */
const money = (ctx, v) => (v == null || !Number.isFinite(v) ? "–" : ctx.fmt.num(v, 2));
const clock = (ctx, d) => ctx.fmt.time(d);
const durTxt = (ctx, min) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h && m ? ctx.t("{h} t {m} min", { h, m }) : h ? ctx.t("{h} t", { h }) : ctx.t("{m} min", { m });
};
const mean = (list) => (list.length ? list.reduce((s, v) => s + v, 0) / list.length : null);
/* Green → yellow → orange → red by where p lies between the lowest and highest price shown. */
const relColor = (p, lo, hi, pal = ["#58C98E", "#E8C25A", "#F09A6A", "#EE6F5B"]) => {
  const f = hi > lo ? (p - lo) / (hi - lo) : 0.3;
  return f < 0.25 ? pal[0] : f < 0.5 ? pal[1] : f < 0.8 ? pal[2] : pal[3];
};
const findAppl = (ctx, id) => (ctx.data?.appliances || []).find((a) => a.id === id) || null;
const dev = (ctx, a, cap) => {
  const id = cap?.device_id || ctx.hass?.entities?.[a.entity]?.device_id;
  const d = id && ctx.hass?.devices?.[id];
  return d ? [d.manufacturer, d.model].filter(Boolean).join(" · ") : "";
};
const canPlan = (ctx) => !ctx.isKid;

/* The appliances of "Kør billigst i nat": dishwasher, washer and dryer, and the others the family has chosen a plug
   or a reminder for. A Home Connect coffee machine or oven is never offered a start in the night by itself. */
export function cheapAppliances(ctx) {
  if (ctx.on && !ctx.on("appliances")) return [];
  return (ctx.data?.appliances || [])
    .filter((a) => !a.hidden && ctx.hass?.states?.[a.entity])
    .map((a) => ({ a, cap: startCapability(ctx, a) }))
    .filter(({ a, cap }) => STARTABLE.has(a.kind) || cap.mode === "plug" || cap.mode === "remind");
}

/* The programmes to choose from: the machine's selected one first, then the family's own (a.progs), then the rest
   the machine offers. Without any: one "Standard" with the estimates for the kind. */
function programsOf(ctx, a, cap) {
  const sel = cap.ents?.selected || cap.ents?.active || null;
  const out = [];
  const add = (key, label) => {
    if (key == null || out.some((p) => p.key === key)) return;
    out.push({ key, label: label || progLabel(ctx, key, sel) });
  };
  if (cap.selected) add(cap.selected);
  for (const k of Object.keys(a.progs || {})) add(k);
  for (const p of cap.programs || []) add(p.key, p.label);
  if (!out.length) add("", ctx.t("Standard"));
  return out;
}
const chosenProg = (ctx, a, cap, progs) => {
  const want = EP.prog[a.id];
  if (want != null && progs.some((p) => p.key === want)) return want;
  return cap.active && progs.some((p) => p.key === cap.active) ? cap.active : progs[0].key;
};

/* Everything about one appliance tonight, shared by the row and StartBilligst. */
function plan(ctx, a, opts = {}) {
  const now = opts.now ? new Date(opts.now) : new Date();
  const cap = opts.cap || startCapability(ctx, a);
  const progs = programsOf(ctx, a, cap);
  const key = opts.program != null && progs.some((p) => p.key === opts.program) ? opts.program : chosenProg(ctx, a, cap, progs);
  const label = progs.find((p) => p.key === key)?.label || "";
  const info = progInfo(a, key, ctx);
  const slots = opts.slots || priceSlots(ctx, { now });
  const until = nextDeadline(now, ctx);
  const w = cheapestWindow(slots, info.min, { now, until });
  const peak = peakTomorrow(slots, info.min, "17:00", now);
  const ms = machineState(ctx, a, cap);
  const p = planOf(ctx, a, now);
  const ahead = slots.some((s) => +s.end > +now + HOUR);
  const best = cost(w.avg, info.kwh), nowCost = cost(w.nowAvg, info.kwh), peakCost = peak ? cost(peak.avg, info.kwh) : null;
  const save = best != null && nowCost != null ? nowCost - best : null;
  const startNow = !w.fits || !ahead || save == null || save < 0.1 || +w.start - +now < 60e3;
  return { now, cap, progs, key, label, info, slots, until, w, peak, ms, plan: p, ahead, best, nowCost, peakCost, save, startNow };
}

/* ------------------------------------------------------------------ StartBilligst */
function sbBars(ctx, P) {
  const { now, slots, until, w } = P;
  const from = new Date(now);
  from.setMinutes(0, 0, 0);
  const pl = P.plan;
  const a = Math.min(+from, pl ? +new Date(pl.start) - (+new Date(pl.start) % HOUR) : Infinity);
  const b = Math.max(+until, pl ? Date.parse(pl.end) : 0);
  const n = Math.max(1, Math.round((b - a) / Q));
  const g = Math.max(1, Math.ceil(n / 48));
  const ix = new Map(slots.map((s) => [+s.at, s]));
  const bars = [];
  for (let i = 0; i < n; i += g) {
    const at = a + i * Q;
    const got = [];
    let fc = false;
    for (let j = 0; j < g && i + j < n; j++) {
      const s = ix.get(at + j * Q);
      if (s) {
        got.push(s.p);
        if (s.kind !== "day") fc = true;
      }
    }
    bars.push({ at, end: at + g * Q, p: got.length ? mean(got) : null, fc });
  }
  const vals = bars.filter((x) => x.p != null).map((x) => x.p);
  if (!vals.length) return { html: "", ticks: "" };
  const lo = Math.min(...vals), hi = Math.max(...vals), span = b - a;
  const pct = (t) => (((t - a) / span) * 100).toFixed(2) + "%";
  const ws = pl ? Date.parse(pl.start) : P.view ? P.view[0] : +w.start, we = pl ? Date.parse(pl.end) : P.view ? P.view[1] : +w.end;
  const showWin = (pl || P.view || (w.fits && P.ahead)) && !P.ms.run;
  const html =
    bars
      .map((x, i) => {
        if (x.p == null) return `<span class="sb-bar none" style="animation-delay:${i * 14}ms"></span>`;
        const inWin = showWin && x.end > ws && x.at < we;
        const f = hi > lo ? (x.p - lo) / (hi - lo) : 0.4;
        return `<span class="sb-bar${x.fc ? " fc" : ""}${x.end <= +now ? " past" : inWin ? " in" : ""}" style="height:${Math.round(6 + f * 54)}px;--c:${relColor(x.p, lo, hi, ["#3FB27A", "#8CCB6E", "#E2B54A", "#E58A5C"])};animation-delay:${i * 14}ms"></span>`;
      })
      .join("") +
    (showWin ? `<span class="sb-win${!pl && !w.fits ? " long" : ""}" style="left:${pct(ws)};width:${(((Math.min(we, b) - Math.max(ws, a)) / span) * 100).toFixed(2)}%"></span>` : "") +
    (+now >= a && +now <= b ? `<span class="sb-now" style="left:${pct(+now)}"></span>` : "");
  const step = span > 13 * HOUR ? 4 : 2;
  const marks = [];
  for (let t = a; t <= b; t += HOUR) {
    const d = new Date(t);
    if (d.getMinutes() === 0 && d.getHours() % step === 0) marks.push(t);
  }
  const ticks = marks.map((t, k) => `<span style="left:${pct(t)};transform:translateX(${k === 0 && t === a ? "0" : t >= b ? "-100%" : "-50%"})">${pad(new Date(t).getHours())}</span>`).join("");
  return { html, ticks };
}

/* The "start cheapest" block for appliance a: the night as bars with the cheapest window, three prices (cheapest,
   now, tomorrow at 17), a verdict and one button. */
export function startBilligst(ctx, a, opts = {}) {
  if (!a) return "";
  const t = ctx.t;
  const P = plan(ctx, a, opts);
  const { cap, info, w, ms, now } = P;
  const until = cheapUntil(ctx).replace(":", ctx.lang() === "da" ? "." : ":");
  const ca = info.est ? t("ca.") + " " : "";
  const { cur } = priceUnit(ctx);
  const krs = (v) => `${money(ctx, v)} ${cur}`;
  const pl = P.plan;
  // how it starts (0.44): Billigst, Start nu or a time the family picks; the button does what is chosen
  const HALF = 30 * 60e3, lastEnd = Math.max(0, ...P.slots.map((x) => +x.end)), times = [];
  for (let t0 = Math.ceil((+now + 60e3) / HALF) * HALF; t0 + info.min * 60e3 <= lastEnd && times.length < 96; t0 += HALF) times.push(t0);
  const pk = EP.pick[a.id] || {};
  let mode = pk.v || (P.startNow ? "now" : "best");
  if (mode === "best" && (!w.fits || !P.ahead)) mode = "now";
  const atT = mode === "time" ? (times.includes(pk.at) ? pk.at : times[0] ?? null) : null;
  if (mode === "time" && atT == null) mode = P.startNow ? "now" : "best";
  const tCost = atT != null ? cost(windowAvg(P.slots, new Date(atT), info.min).avg, info.kwh) : null;
  if (mode === "now") P.view = [+now, +now + info.min * 60e3];
  else if (mode === "time") P.view = [atT, atT + info.min * 60e3];
  const bars = sbBars(ctx, P);
  const planned = !!pl || ms.later;
  // the machine's own delayed start wins over the stored plan (0.74.2)
  const plStart = ms.later && ms.start ? ms.start : pl ? new Date(pl.start) : ms.later ? ms.start : null, plEnd = ms.later && ms.finish ? ms.finish : pl ? new Date(pl.end) : ms.finish;
  const run = ms.run;
  const fcNote = P.ahead && !w.known ? `<em class="sb-fc">${esc(t("efter prognosen"))}</em>` : "";

  let verdict;
  if (run) verdict = t("Maskinen kører allerede.") + (w.fits ? " " + t("Næste gang kan den vente til {t}.", { t: clock(ctx, w.start) }) : "");
  else if (planned) verdict = plStart ? t("Starter {a} og er færdig {b}.", { a: clock(ctx, plStart), b: clock(ctx, plEnd) }) : plEnd ? t("Starter senere og er færdig {b}.", { b: clock(ctx, plEnd) }) : t("Starter senere.");
  else if (!P.ahead) verdict = t("Priserne for i nat kommer ca. kl. 13.");
  else if (!w.fits) verdict = t("Programmet er for langt til at nå {u}. Starter du nu, er det færdigt {t}.", { u: until, t: clock(ctx, new Date(+now + info.min * 60e3)) });
  else if (P.save != null && P.save < 0.1) verdict = t("Det er billigt allerede nu – start bare.") + (P.peakCost != null ? " " + t("I morgen kl. 17 ville det koste {kr}.", { kr: krs(P.peakCost) }) : "");
  else if (mode !== "best" && P.best != null && (mode === "now" ? P.nowCost : tCost) != null) {
    const d = (mode === "now" ? P.nowCost : tCost) - P.best;
    verdict = d < 0.1 ? t("Lige så billigt som det billigste.") : t("Koster {ca}{a} mere end det billigste.", { ca, a: krs(d) });
  } else verdict = (P.peakCost != null ? t("Sparer {ca}{a} mod at starte nu, og {b} mod kl. 17 i morgen.", { ca, a: krs(P.save), b: krs(P.peakCost - P.best) }) : t("Sparer {ca}{a} mod at starte nu.", { ca, a: krs(P.save) }));

  // The one button.
  const startNow = mode === "now";
  const at = startNow ? "now" : mode === "time" ? String(atT) : String(+w.start);
  const startAt = startNow ? now : mode === "time" ? new Date(atT) : w.start;
  const doneAt = new Date(+startAt + info.min * 60e3);
  let btn = "";
  const kid = !canPlan(ctx);
  if (run) btn = `<button class="sb-btn off" disabled>${esc(t("Kører allerede"))}<small>${esc(t("Stop den først, hvis den skal vente"))}</small></button>`;
  else if (planned && !kid && (pl || cap.stop)) btn = `<button class="sb-btn planned" data-act="sb-cancel" data-id="${esc(a.id)}">${esc(plStart && +plStart > +now ? t("Planlagt · starter {t}", { t: clock(ctx, plStart) }) : t("Planlagt"))}<small>${esc((plEnd ? t("Færdig {t}", { t: clock(ctx, plEnd) }) + " · " : "") + t("tryk for at fortryde"))}</small></button>`;
  else if (kid || cap.mode === "none") btn = "";
  else if (cap.mode === "hc" && cap.remote === false) btn = `<button class="sb-btn off" disabled>${esc(t("Tryk Fjernstart på maskinen først"))}<small>${esc(t("Så kan den starte selv"))}</small></button>`;
  else if (cap.mode === "remind" && startNow) btn = "";
  else {
    const price = startNow ? P.nowCost : mode === "time" ? tCost : P.best;
    btn = `<button class="sb-btn go" data-act="sb-plan" data-id="${esc(a.id)}" data-prog="${esc(P.key)}" data-at="${at}">${esc(startNow ? t("Start nu") : t("Planlæg · start {t}", { t: clock(ctx, startAt) }))}<small>${esc(t("Færdig {t}", { t: clock(ctx, doneAt) }) + (price != null ? ` · ${krs(price)}` : ""))}</small></button>`;
  }
  const when = startNow ? null : startAt;
  const how =
    cap.mode === "hc" ? (cap.remote === false ? t("Tryk Fjernstart på maskinen først – ellers kan den ikke starte selv.") : cap.remote ? t("Fjernstart er slået til, så den starter selv.") : "")
    : cap.mode === "plug" ? t("Hverdagsro tænder stikket, når det er billigst.")
    : cap.mode === "remind" ? (ctx.me?.notify ? t("Du får en besked, når den skal startes.") : when ? t("Start den selv kl. {t}.", { t: clock(ctx, when) }) : "")
    : cap.mode === "own" ? t("Jeres egen knap starter den.")
    : a.start === "off" ? "" : when && P.ahead ? t("Start den selv kl. {t}.", { t: clock(ctx, when) }) : "";

  // the three ways to start, chosen with a tap (not while it runs or is planned); Vælg tid opens the times
  const lock = run || planned ? " disabled" : "";
  const tile = (v, cls, label, b, span, extra = "") =>
    `<button class="sb-tile ${cls}${mode === v && !lock ? " on" : ""}" data-act="sb-pick" data-id="${esc(a.id)}" data-v="${v}" aria-pressed="${mode === v}"${lock}><small>${esc(label)}</small><b>${esc(b)}</b><span>${esc(span)}</span>${extra}</button>`;
  const tiles = P.ahead
    ? `<div class="sb-tiles">
        ${tile("best", "best", t("BILLIGST"), krs(planned && pl ? cost(windowAvg(P.slots, pl.start, info.min).avg, info.kwh) : P.best), pl ? `${clock(ctx, plStart)}–${clock(ctx, plEnd)}` : `${clock(ctx, w.start)}–${clock(ctx, w.end)}`, fcNote)}
        ${tile("now", "now", t("START NU"), krs(P.nowCost), `${clock(ctx, now)}–${clock(ctx, new Date(+now + info.min * 60e3))}`)}
        ${times.length ? tile("time", "time", t("VÆLG TID"), tCost != null ? krs(tCost) : "–", atT != null ? `${clock(ctx, new Date(atT))}–${clock(ctx, new Date(atT + info.min * 60e3))}` : t("tryk for at vælge")) : ""}
      </div>${mode === "time" && !lock ? `<label class="sb-time"><span>${esc(t("Start kl."))}</span><select data-in="sb-time" data-id="${esc(a.id)}">${times.map((x) => `<option value="${x}"${x === atT ? " selected" : ""}>${esc(clock(ctx, new Date(x)) + (new Date(x).getDate() !== now.getDate() ? " " + t("i morgen") : ""))}</option>`).join("")}</select></label>` : ""}`
    : "";
  const progLine = [P.label, info.kwh != null ? `${ca}${ctx.fmt.num(info.kwh, info.kwh < 1 ? 2 : 1)} kWh` : "", `${ca}${durTxt(ctx, info.min)}`].filter(Boolean).join(" · ");
  return `<section class="sb" data-sb="${esc(a.id)}" data-prog="${esc(P.key)}" aria-label="${esc(t("Start billigst, færdig før {u}", { u: until }))}">
    <div class="sb-head"><span class="sb-moon">${MOON}</span><span class="sb-ht"><b>${esc(t("Start billigst · færdig før {u}", { u: until }))}</b><span>${esc(progLine)}</span></span></div>
    ${bars.html ? `<div class="sb-plot">${bars.html}</div><div class="sb-ax">${bars.ticks}</div>` : ""}
    ${tiles}
    <div class="sb-verdict" aria-live="polite">${esc(verdict)}</div>
    ${btn}
    ${how ? `<div class="sb-how">${esc(how)}</div>` : ""}
  </section>`;
}

/* ------------------------------------------------------------------ the Elpriser sheet */
/* 0.81.0: the kitchen screen's big Strøm card shows the same as the top of this popup. */
export function elprisHero(ctx, now = new Date()) {
  let slots = [];
  try {
    slots = priceSlots(ctx);
  } catch (e) {
    slots = [];
  }
  return heroHtml(ctx, slots, now);
}
function heroHtml(ctx, slots, now) {
  const t = ctx.t;
  const { unit, cur } = priceUnit(ctx);
  const H = 30;
  const start = new Date(now);
  start.setMinutes(0, 0, 0);
  const hrs = hourly(slots, start, H);
  const here = slots.find((s) => +s.at <= +now && +now < +s.end);
  const id = ctx.data?.settings?.price;
  const stv = parseFloat(ctx.hass?.states?.[id]?.state);
  const nowP = here?.p ?? hrs[0]?.p ?? (Number.isFinite(stv) ? stv : null);
  if (nowP == null) return `<div class="ep-hero empty"><b>${esc(t("Ingen prisdata"))}</b><span>${esc(id ? t("Prissensoren har ingen priser lige nu.") : t("Vælg en prissensor under Familieindstillinger → Hjemmet."))}</span></div>`;
  const known = hrs.filter((x) => x.p != null);
  const vals = known.map((x) => x.p).concat(nowP);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const day = hrs.slice(0, 24).filter((x) => x.p != null).map((x) => x.p);
  const avg = mean(day);
  const level = levelOf(nowP, day);
  const until = nextDeadline(now, ctx);
  // Tonight: from 22 the evening before the deadline (or now) until it.
  const eve = new Date(until);
  eve.setHours(-2, 0, 0, 0);
  const night = hrs.filter((x) => x.p != null && +x.end > Math.max(+now, +eve) && +x.end <= +until);
  const cheap = night.length ? night.reduce((m, x) => (x.p < m.p ? x : m)) : null;
  const t1 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const t2 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
  const tomorrow = hourly(slots, t1, Math.round((t2 - t1) / HOUR)).filter((x) => x.p != null);
  const dear = tomorrow.length ? tomorrow.reduce((m, x) => (x.p > m.p ? x : m)) : null;
  const diff = avg ? Math.round(((nowP - avg) / avg) * 100) : 0;
  const k = (v) => money(ctx, v);
  const sub = [diff === 0 ? t("Som snittet for det næste døgn") : t(diff < 0 ? "{n} % under snittet for det næste døgn" : "{n} % over snittet for det næste døgn", { n: Math.abs(diff) })];
  if (cheap && cheap.p < nowP - 0.005) sub.push(t("falder til {p} {cur} i nat", { p: k(cheap.p), cur }));
  const pct = (ms) => ((ms / (H * HOUR)) * 100).toFixed(2) + "%";
  const bars = hrs
    .map((x, i) => {
      if (x.p == null) return `<span class="ep-bar none" data-i="${i}" style="animation-delay:${i * 25}ms"></span>`;
      const h = Math.round(10 + ((x.p - lo) / (hi - lo || 1)) * 84);
      return `<span class="ep-bar${x.kind === "fc" ? " fc" : ""}${i === 0 ? " cur" : ""}" data-i="${i}" style="height:${h}px;--c:${relColor(x.p, lo, hi)};animation-delay:${i * 25}ms"></span>`;
    })
    .join("");
  // NAT: the coming night from 00 to 06 (tonight's, or this one if it is night now).
  const n0 = now.getHours() < 6 ? startOfDay(now) : t1;
  const nA = Math.max(+n0, +start), nB = Math.min(+n0 + 6 * HOUR, +start + H * HOUR);
  const nat = nB > nA ? `<span class="ep-nat" style="left:${pct(nA - start)};width:${pct(nB - nA)}"><b>${esc(t("NAT"))}</b></span>` : "";
  const fcFrom = hrs.findIndex((x) => x.p != null && x.kind === "fc");
  const ticks = hrs
    .map((x, i) => (x.at.getHours() % 6 === 0 ? `<span style="left:${pct(i * HOUR)};transform:translateX(${i === 0 ? "0" : "-50%"})">${pad(x.at.getHours())}</span>` : ""))
    .join("");
  const hourTxt = (x) => `${pad(x.at.getHours())}–${pad(x.end.getHours())}`;
  const lvlTxt = { cheap: t("Billig"), mid: t("Almindelig"), dear: t("Dyr") }[level];
  return `<div class="ep-hero">
    <div class="ep-top"><div><div class="ep-at">${esc(t("Lige nu, kl. {t}", { t: clock(ctx, now) }))}</div><div class="ep-big"><b class="ep-num" data-v="${nowP}">${k(nowP)}</b> <span>${esc(unit)}</span></div></div><span class="ep-lvl ${level}">${esc(lvlTxt)}</span></div>
    <div class="ep-vs">${esc(sub.join(" · "))}</div>
    <div class="ep-plot" role="img" aria-label="${esc(t("Elprisen de næste 30 timer, time for time"))}">${nat}${fcFrom > 0 ? `<span class="ep-fcline" style="left:${pct(fcFrom * HOUR)}"><b>${esc(t("Prognose"))}</b></span>` : ""}${bars}<span class="ep-nowl" style="left:${pct(now - start)}"></span><div class="ep-tip" hidden></div></div>
    <div class="ep-ax">${ticks}</div>
    <div class="ep-pair">
      <span>${esc(t("Billigste time i nat"))}<b class="g">${esc(cheap ? `${k(cheap.p)} ${cur} · ${hourTxt(cheap)}` : "–")}</b></span>
      <span>${esc(t("Dyreste time i morgen"))}<b class="r">${esc(dear ? `${dear.kind === "fc" ? "≈ " : ""}${k(dear.p)} ${cur} · ${hourTxt(dear)}` : t("Kommer ca. kl. 13"))}</b></span>
    </div>
  </div>`;
}

function rowHtml(ctx, a, cap, slots, now) {
  const t = ctx.t;
  const P = plan(ctx, a, { cap, slots, now });
  const open = EP.open === a.id;
  const until = cheapUntil(ctx).replace(":", ctx.lang() === "da" ? "." : ":");
  let sub, cls = "";
  if (P.ms.run) {
    const verb = { dish: "Vasker op nu", washer: "Vasker nu", dryer: "Tørrer nu" }[a.kind] || "Kører nu";
    sub = t(verb) + (P.ms.finish && +P.ms.finish > +now ? " · " + t("færdig {t}", { t: clock(ctx, P.ms.finish) }) : "");
    cls = "run";
  } else if (P.plan) {
    const ml = P.ms?.later ? P.ms : null;
    sub = t("Planlagt · {a}–{b}", { a: clock(ctx, ml?.start || new Date(P.plan.start)), b: clock(ctx, ml?.finish || new Date(P.plan.end)) });
    cls = "plan";
  } else if (P.ms.later) {
    sub = P.ms.finish ? t("Starter senere · færdig {t}", { t: clock(ctx, P.ms.finish) }) : t("Starter senere");
    cls = "plan";
  } else if (!P.ahead) sub = t("Priserne for i nat kommer ca. kl. 13");
  else if (!P.w.fits) sub = `${P.label} · ${t("når ikke {u}", { u: until })}`;
  else sub = `${t("Billigst {a}–{b}", { a: clock(ctx, P.w.start), b: clock(ctx, P.w.end) })} · ${P.label}`;
  const name = a.name || ctx.name(a.entity);
  const tint = KIND_TINT[a.kind] || "#11A39A";
  let body = "";
  if (open) {
    const all = P.progs;
    const own = Object.keys(a.progs || {});
    // The selected programme first, then up to two more the family knows (a.progs), else the next ones.
    const first = [P.key, ...own.filter((k) => k !== P.key), ...all.map((p) => p.key).filter((k) => k !== P.key && !own.includes(k))];
    const shown = EP.more[a.id] ? all.map((p) => p.key) : [...new Set(first)].slice(0, 3);
    const chips = shown
      .map((k) => all.find((p) => p.key === k))
      .filter(Boolean)
      .map((p) => `<button class="ep-chip" data-act="ep-prog" data-id="${esc(a.id)}" data-k="${esc(p.key)}" aria-pressed="${p.key === P.key}">${esc(p.label)}</button>`)
      .join("");
    const more = all.length > 3 ? `<button class="ep-chip more" data-act="ep-more" data-id="${esc(a.id)}" aria-expanded="${!!EP.more[a.id]}">${esc(EP.more[a.id] ? t("Færre") : t("Flere"))} ${EP.more[a.id] ? "▴" : "▾"}</button>` : "";
    const model = dev(ctx, a, cap);
    body = `<div class="ep-open">${model ? `<span class="ep-model">${esc(model)}</span>` : ""}${all.length > 1 || all[0].key ? `<div class="ep-chips" role="group" aria-label="${esc(t("Program"))}">${chips}${more}</div>` : ""}${startBilligst(ctx, a, { program: P.key, now })}</div>`;
  }
  return `<section class="ep-app${open ? " open" : ""}" data-id="${esc(a.id)}">
    <button class="ep-row" data-act="ep-row" data-id="${esc(a.id)}" aria-expanded="${open}" aria-label="${esc(`${name}: ${sub}. ${open ? t("Klap sammen") : t("Fold ud")}`)}">
      <span class="ep-ico" style="--tint:${tint}">${svg(KIND_ICON[a.kind] || "plug")}</span>
      <span class="ep-rt"><b>${esc(name)}</b><span class="ep-sub ${cls}">${cls === "run" ? '<i class="ep-live"></i>' : ""}${esc(sub)}</span></span>${CHEV}
    </button>${body}
  </section>`;
}

function saveHtml(ctx, list, slots, now) {
  const t = ctx.t;
  const { cur } = priceUnit(ctx);
  let n = 0, save = 0, peak = 0, havePeak = true, est = false;
  for (const { a } of list) {
    const p = planOf(ctx, a, now);
    if (!p || Date.parse(p.start) <= +now) continue;
    const min = Math.max(1, Math.round((Date.parse(p.end) - Date.parse(p.start)) / 60e3));
    const info = progInfo(a, p.program, ctx);
    const at = windowAvg(slots, p.start, min), here = windowAvg(slots, now, min), pk = peakTomorrow(slots, min, "17:00", now);
    if (at.avg == null || here.avg == null || info.kwh == null) continue;
    n++;
    est = est || info.est;
    save += (here.avg - at.avg) * info.kwh;
    if (pk) peak += (pk.avg - at.avg) * info.kwh;
    else havePeak = false;
  }
  const ca = est ? t("ca.") + " " : "";
  const txt = n
    ? t(n === 1 ? "1 maskine planlagt i nat." : "{n} maskiner planlagt i nat.", { n }) + " " + (havePeak ? t("I sparer {ca}{a} {cur} mod at starte nu og {b} {cur} mod kl. 17 i morgen.", { ca, a: money(ctx, save), b: money(ctx, peak), cur }) : t("I sparer {ca}{a} {cur} mod at starte nu.", { ca, a: money(ctx, save), cur }))
    : t("Vælg program og tryk Planlæg: maskinen starter selv, når strømmen er billigst.");
  return `<div class="ep-save${n ? " on" : ""}">${OK}<span>${esc(txt)}</span></div>`;
}

function elpriserHtml(ctx) {
  const t = ctx.t;
  const now = new Date();
  const slots = priceSlots(ctx, { now });
  const src = priceSource(ctx);
  const list = cheapAppliances(ctx);
  if (EP.open && !list.some((x) => x.a.id === EP.open)) EP.open = null;
  const until = cheapUntil(ctx).replace(":", ctx.lang() === "da" ? "." : ":");
  const apps = list.length
    ? `<div class="ep-h3"><h3>${esc(t("Kør billigst i nat"))}</h3><span>${esc(t("færdig før {u}", { u: until }))}</span></div>
      <div class="ep-apps">${list.map(({ a, cap }) => rowHtml(ctx, a, cap, slots, now)).join("")}</div>
      ${saveHtml(ctx, list, slots, now)}`
    : "";
  const ev = evDomain(ctx) ? `<button class="ep-ev" data-act="ep-evp">${CAR}<span>${esc(t("Bilerne planlægges i EV Planner."))}</span>${svg("go")}</button>` : "";
  return `<div class="ep-grab cp-dragzone"><span aria-hidden="true"></span></div>
    <div class="ep-head"><div><div class="ep-eye">${esc(src ? t("Din pris · {src}", { src }) : t("Din pris"))}</div><h2>${esc(t("Elpriser"))}</h2></div><button class="ep-x" data-close aria-label="${esc(t("Luk"))}">${svg("x")}</button></div>
    <div class="ep-cols"><div class="ep-c1">${heroHtml(ctx, slots, now)}</div><div class="ep-c2">${apps}${ev}</div></div>`;
}

/* Draw the sheet again in place (open rows, chosen programmes, a new plan). */
function repaint(ctx, root) {
  if (root?.isConnected) morph(root, elpriserHtml(ctx));
}

/* The price sheet. opts.appliance: an appliance id to open in the accordion; opts.room: open the first of the room's. */
export function openElpriser(ctx, opts = {}) {
  if (opts.appliance) EP.open = opts.appliance;
  else if (opts.room) {
    const rid = typeof opts.room === "object" ? opts.room.id : opts.room;
    const hit = cheapAppliances(ctx).find(({ a }) => a.room === rid || (typeof opts.room === "object" && opts.room.area && ctx.area(a.entity) === opts.room.area));
    if (hit) EP.open = hit.a.id;
  }
  const s = ctx.sheet(`<div class="ep">${elpriserHtml(ctx)}</div>`, { cls: "ep-sheet" });
  const root = s.el.querySelector(".ep");
  // The price counts up once.
  const big = root.querySelector(".ep-num");
  const v = big ? Number(big.dataset.v) : NaN;
  if (big && Number.isFinite(v) && !reduced()) {
    const t0 = performance.now();
    const step = (tm) => {
      const q = Math.min(1, (tm - t0) / 900), e = 1 - Math.pow(1 - q, 3);
      if (big.isConnected) big.textContent = money(ctx, v * e);
      if (q < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  // Scrub the bars with a finger: the hour and its price.
  const show = (e) => {
    const plot = root.querySelector(".ep-plot");
    const tip = plot?.querySelector(".ep-tip");
    if (!plot || !tip) return;
    const now = new Date();
    const start = new Date(now);
    start.setMinutes(0, 0, 0);
    const r = plot.getBoundingClientRect();
    const i = Math.max(0, Math.min(29, Math.floor(((e.clientX - r.left) / r.width) * 30)));
    const x = hourly(priceSlots(ctx, { now }), start, 30)[i];
    plot.querySelectorAll(".ep-bar.on").forEach((b) => b.classList.remove("on"));
    plot.querySelector(`.ep-bar[data-i="${i}"]`)?.classList.add("on");
    tip.hidden = false;
    tip.style.left = `${(((i + 0.5) / 30) * 100).toFixed(2)}%`;
    const dayTxt = x.at.getDate() !== now.getDate() ? ctx.t("i morgen") + " " : "";
    tip.innerHTML = `<b>${esc(dayTxt + ctx.t("kl.") + " " + pad(x.at.getHours()))}</b><span>${x.p == null ? "–" : esc(money(ctx, x.p))}</span>${x.kind === "fc" && x.p != null ? `<em>${esc(ctx.t("prognose"))}</em>` : ""}`;
  };
  const hide = () => {
    const plot = root.querySelector(".ep-plot");
    plot?.querySelector(".ep-tip")?.setAttribute("hidden", "");
    plot?.querySelectorAll(".ep-bar.on").forEach((b) => b.classList.remove("on"));
  };
  root.addEventListener("pointerdown", (e) => {
    const plot = e.target.closest(".ep-plot");
    if (!plot) return;
    try {
      plot.setPointerCapture(e.pointerId);
    } catch (err) {
      /* no pointer */
    }
    show(e);
  });
  root.addEventListener("pointermove", (e) => e.target.closest?.(".ep-plot") && show(e));
  root.addEventListener("pointerleave", hide, true);
  root.addEventListener("pointerup", (e) => e.pointerType !== "mouse" && setTimeout(hide, 1200));
  swipeToClose(s, root.querySelector(".ep-grab"));
  // The clock moves on: draw again every half minute while the sheet is open.
  const timer = setInterval(() => (root.isConnected ? repaint(ctx, root) : clearInterval(timer)), 30000);
  return s;
}

/* ------------------------------------------------------------------ acts */
/* After a change: the Elpriser sheet again, or the StartBilligst block where it stands (a board), and the page. */
function redraw(ctx, el) {
  const ep = el?.closest?.(".ep");
  if (ep) return repaint(ctx, ep);
  const box = el?.closest?.("[data-sb]");
  if (box?.isConnected) {
    const a = findAppl(ctx, box.dataset.sb);
    if (a) {
      const tpl = document.createElement("template");
      tpl.innerHTML = startBilligst(ctx, a, { program: box.dataset.prog }).trim();
      box.replaceWith(tpl.content.firstElementChild);
    }
  }
  ctx.render();
}

const acts = {
  "ep-row": (el, e, ctx) => {
    EP.open = EP.open === el.dataset.id ? null : el.dataset.id;
    redraw(ctx, el);
  },
  "ep-prog": (el, e, ctx) => {
    EP.prog[el.dataset.id] = el.dataset.k;
    redraw(ctx, el);
  },
  "ep-more": (el, e, ctx) => {
    EP.more[el.dataset.id] = !EP.more[el.dataset.id];
    redraw(ctx, el);
  },
  "ep-evp": (el, e, ctx) => {
    el.closest(".sheet-bg")?.close?.();
    const url = Object.keys(ctx.hass.panels || {}).find((p) => /ev[-_]?planner/.test(p)) || "ev-planner";
    navigateHa(`/${url}`);
  },
  // Billigst, Start nu or Vælg tid
  "sb-pick": (el, e, ctx) => {
    const id = el.dataset.id;
    EP.pick[id] = { ...(EP.pick[id] || {}), v: el.dataset.v };
    redraw(ctx, el);
  },
  "sb-plan": async (el, e, ctx) => {
    const a = findAppl(ctx, el.dataset.id);
    if (!a || el.disabled) return;
    el.disabled = true;
    el.classList.add("busy");
    const prog = el.dataset.prog || null;
    const info = progInfo(a, prog || "", ctx);
    const start = el.dataset.at === "now" ? Date.now() : Number(el.dataset.at);
    const cap = startCapability(ctx, a);
    const label = prog ? programsOf(ctx, a, cap).find((p) => p.key === prog)?.label || "" : "";
    const r = await planStart(ctx, a, { program: prog, start, minutes: info.min, label });
    const name = a.name || ctx.name(a.entity);
    if (r.ok) {
      const soon = !r.start || +r.start - Date.now() < 60e3;
      ctx.toast(r.mode === "own" ? ctx.t("{name}: jeres egen knap er trykket", { name }) : soon ? ctx.t("{name} starter nu", { name }) : ctx.t("{name} starter kl. {t}", { name, t: clock(ctx, r.start) }));
      // Home Connect: the machine should say "delayed start" (or run) within 10 seconds.
      if (r.mode === "hc")
        setTimeout(() => {
          const ms = machineState(ctx, a);
          if (!ms.later && !ms.run) ctx.toast(ctx.t("{name} svarede ikke – tjek at den er tændt og klar", { name }));
        }, 10000);
    } else if (r.reason === "door") ctx.toast(ctx.t(DOOR_TEXT));
    else if (r.reason === "remote") ctx.toast(ctx.t("Tryk Fjernstart på maskinen først"));
    else if (r.reason === "program") ctx.toast(ctx.t("Vælg et program på maskinen først"));
    else if (r.reason === "none") ctx.toast(ctx.t("Hverdagsro kan ikke starte {name}", { name }));
    else ctx.toast(ctx.t("{name} kunne ikke planlægges: {err}", { name, err: r.err || "?" }));
    redraw(ctx, el);
  },
  "sb-cancel": async (el, e, ctx) => {
    const a = findAppl(ctx, el.dataset.id);
    if (!a || el.disabled) return;
    el.disabled = true;
    const r = await cancelPlan(ctx, a);
    if (!r.ok) ctx.toast(ctx.t("Det blev ikke fortrudt: {err}", { err: r.err || "?" }));
    redraw(ctx, el);
  },
};

/* ------------------------------------------------------------------ look */
const css = `
.sheet.ep-sheet { width: min(560px, 100%); padding-top: 8px; }
.ep { --ep-g: color-mix(in srgb, #1C7A4F 72%, var(--ink)); display: flex; flex-direction: column; gap: 14px; color: var(--ink); }
.ep-cols, .ep-c2 { display: flex; flex-direction: column; gap: 14px; }
@media (min-width: 900px) { .sheet.ep-sheet { width: min(1000px, calc(100% - 48px)); } .ep-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 18px; align-items: start; } .ep-c1 { position: sticky; top: 0; } }
.ep-grab { display: grid; place-items: center; height: 18px; margin: -2px 0 -8px; touch-action: none; cursor: grab; }
.ep-grab span { width: 42px; height: 5px; border-radius: 3px; background: var(--line); }
.ep-head { display: flex; align-items: center; gap: 12px; }
.ep-head > div { flex: 1; min-width: 0; }
.ep-eye { font-size: 12px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--ep-g); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ep-head h2 { margin: 2px 0 0; font: 800 26px/1.1 var(--font-display); }
.ep-x { width: 44px; height: 44px; border: 0; border-radius: 22px; background: var(--surface-2); color: var(--ink); display: grid; place-items: center; flex: none; cursor: pointer; }
.ep-x .ic { width: 18px; height: 18px; }
.ep-hero { border-radius: 24px; background: linear-gradient(180deg, #1B1730, #262150); color: #fff; padding: 16px 14px 12px; display: flex; flex-direction: column; gap: 10px; }
.ep-hero.empty { gap: 4px; } .ep-hero.empty span { font-size: 13px; opacity: .8; }
.ep-top { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; }
.ep-at { font-size: 12px; font-weight: 700; opacity: .8; }
.ep-big { font: 800 44px/1 var(--font-display); font-variant-numeric: tabular-nums; animation: epcount .6s cubic-bezier(.2,.9,.3,1.2) both; }
.ep-big span { font: 700 16px var(--font-body, inherit); opacity: .85; }
.ep-lvl { padding: 6px 11px; border-radius: 12px; font-size: 13px; font-weight: 800; flex: none; }
.ep-lvl.cheap { background: rgba(88,201,142,.22); color: #8EE3B5; } .ep-lvl.mid { background: rgba(255,196,80,.2); color: #FFD98A; } .ep-lvl.dear { background: rgba(238,111,91,.25); color: #FFB4A0; }
.ep-vs { font-size: 12.5px; font-weight: 600; opacity: .85; }
.ep-plot { position: relative; height: 100px; display: flex; align-items: flex-end; gap: 2px; margin-top: 6px; touch-action: pan-y; cursor: crosshair; }
.ep-bar { flex: 1; min-width: 0; border-radius: 3px 3px 1px 1px; background: var(--c); transform-origin: bottom; animation: epbar .9s cubic-bezier(.2,.9,.3,1) both; transition: filter .15s, opacity .15s; }
.ep-bar.fc { background: repeating-linear-gradient(135deg, var(--c) 0 4px, color-mix(in srgb, var(--c) 45%, transparent) 4px 7px); opacity: .85; }
.ep-bar.none { height: 3px; background: rgba(255,255,255,.18); }
.ep-bar.on { filter: brightness(1.25); box-shadow: 0 0 0 2px rgba(255,255,255,.6); }
.ep-nat { position: absolute; top: -8px; bottom: 0; border-radius: 10px; background: rgba(127,180,255,.2); box-shadow: inset 0 0 0 1px rgba(127,180,255,.35); pointer-events: none; }
.ep-nat b { position: absolute; top: 2px; right: 0; padding: 2px 8px; font-size: 10.5px; font-weight: 800; color: #CFE0FF; }
.ep-fcline { position: absolute; top: -8px; bottom: 0; border-left: 1.5px dashed rgba(255,255,255,.35); pointer-events: none; }
.ep-fcline b { position: absolute; top: 2px; left: 5px; font-size: 10px; font-weight: 800; opacity: .7; white-space: nowrap; }
.ep-nowl { position: absolute; top: -8px; bottom: 0; width: 2px; margin-left: -1px; background: #fff; border-radius: 1px; pointer-events: none; animation: epnow 2.4s ease-in-out 3; }
.ep-tip { position: absolute; bottom: calc(100% + 10px); transform: translateX(-50%); padding: 6px 10px; border-radius: 12px; background: #fff; color: #1B1730; display: flex; flex-direction: column; align-items: center; font-size: 11px; white-space: nowrap; pointer-events: none; box-shadow: 0 8px 20px rgba(0,0,0,.3); z-index: 2; }
.ep-tip span { font: 800 16px var(--font-display); } .ep-tip em { font-style: normal; opacity: .7; }
.ep-ax { position: relative; height: 14px; font-size: 11px; font-weight: 700; opacity: .8; font-variant-numeric: tabular-nums; }
.ep-ax span { position: absolute; top: 0; }
.ep-pair { display: flex; gap: 8px; font-size: 12px; font-weight: 700; }
.ep-pair > span { flex: 1; min-width: 0; padding: 8px 10px; border-radius: 12px; background: rgba(255,255,255,.08); }
.ep-pair b { display: block; font-size: 15px; } .ep-pair b.g { color: #8EE3B5; } .ep-pair b.r { color: #FFB4A0; }
.ep-h3 { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-top: 2px; }
.ep-h3 h3 { margin: 0; font: 800 21px var(--font-display); }
.ep-h3 span { font-size: 12px; font-weight: 800; color: var(--ep-g); white-space: nowrap; }
.ep-apps { display: flex; flex-direction: column; gap: 8px; }
.ep-app { border-radius: 20px; background: var(--surface-2); transition: background .25s, box-shadow .25s; }
.ep-app.open { background: var(--surface); box-shadow: inset 0 0 0 1.5px var(--line); }
.ep-row { width: 100%; min-height: 64px; border: 0; background: none; padding: 10px 12px; display: flex; align-items: center; gap: 12px; text-align: left; border-radius: 18px; font: inherit; color: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; transition: background .2s; }
.ep-row:active { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.ep-ico { width: 44px; height: 44px; border-radius: 14px; background: color-mix(in srgb, var(--tint) 12%, transparent); color: color-mix(in srgb, var(--tint) 80%, var(--ink)); display: grid; place-items: center; flex: none; }
.ep-ico .ic { width: 22px; height: 22px; }
.ep-rt { flex: 1; min-width: 0; }
.ep-rt b { font-size: 15.5px; display: block; line-height: 20px; }
.ep-sub { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; line-height: 17px; color: color-mix(in srgb, #3D5C4C 70%, var(--ink)); }
.ep-sub.run { color: var(--ep-g); } .ep-sub.plan { color: color-mix(in srgb, #4B3AA8 70%, var(--ink)); }
.ep-live { width: 8px; height: 8px; border-radius: 4px; background: #2FB57A; flex: none; animation: eplive 2.6s ease-out infinite; }
.ep-chev { width: 20px; height: 20px; flex: none; color: var(--muted); transition: transform .3s cubic-bezier(.2,.9,.3,1); }
.ep-app.open .ep-chev { transform: rotate(180deg); }
.ep-open { padding: 0 12px 12px; display: flex; flex-direction: column; gap: 10px; animation: epopen .35s cubic-bezier(.2,.9,.3,1) both; }
.ep-model { font-size: 12px; color: var(--muted); font-weight: 600; }
.ep-chips { display: flex; gap: 6px; flex-wrap: wrap; }
.ep-chip { min-height: 44px; padding: 0 14px; border: 0; border-radius: 14px; font: inherit; font-size: 13.5px; font-weight: 700; background: var(--surface-2); color: var(--ink); cursor: pointer; transition: all .2s; }
.ep-chip[aria-pressed="true"] { background: var(--ink); color: var(--surface); }
.ep-chip.more { background: transparent; box-shadow: inset 0 0 0 1px var(--line); }
.ep-save { display: flex; align-items: center; gap: 12px; padding: 14px; border-radius: 18px; background: var(--surface-2); color: var(--ink); font-size: 13.5px; font-weight: 700; line-height: 1.35; animation: epcount .6s cubic-bezier(.2,.9,.3,1.2) both; }
.ep-save.on { background: #1C7A4F; color: #fff; }
.ep-save svg { width: 30px; height: 30px; flex: none; }
.ep-ev { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border: 0; border-radius: 16px; background: var(--surface-2); font: inherit; font-size: 13px; font-weight: 600; color: var(--muted); text-align: left; cursor: pointer; }
.ep-ev > svg:first-child { width: 20px; height: 20px; flex: none; } .ep-ev span { flex: 1; } .ep-ev .ic { width: 16px; height: 16px; }
@keyframes epbar { from { transform: scaleY(0); } }
@keyframes epnow { 50% { opacity: .45; } }
@keyframes epcount { from { opacity: 0; transform: translateY(8px); } }
@keyframes epopen { from { opacity: 0; transform: translateY(-6px); } }
@keyframes eplive { 0% { box-shadow: 0 0 0 0 rgba(47,181,122,.45); } 100% { box-shadow: 0 0 0 7px rgba(47,181,122,0); } }

/* StartBilligst */
.sb { --sb-g: color-mix(in srgb, #1C7A4F 72%, var(--ink)); --sb-s: color-mix(in srgb, #3D5C4C 65%, var(--ink)); box-sizing: border-box; width: 100%; border-radius: 22px; background: color-mix(in srgb, #2FB57A 11%, var(--surface)); box-shadow: inset 0 0 0 1px color-mix(in srgb, #2FB57A 28%, transparent); padding: 14px; display: flex; flex-direction: column; gap: 12px; color: var(--ink); text-align: left; }
.sb-head { display: flex; align-items: center; gap: 10px; }
.sb-moon { width: 40px; height: 40px; border-radius: 13px; background: #1C7A4F; color: #fff; display: grid; place-items: center; flex: none; }
.sb-moon svg { width: 20px; height: 20px; }
.sb-ht { flex: 1; min-width: 0; } .sb-ht b { font-size: 15.5px; display: block; } .sb-ht span { font-size: 12px; color: var(--sb-s); font-weight: 600; }
.sb-plot { position: relative; height: 66px; display: flex; align-items: flex-end; gap: 2px; }
.sb-bar { flex: 1; min-width: 0; border-radius: 3px 3px 1px 1px; background: var(--c); opacity: .55; transform-origin: bottom; animation: sbbar .8s cubic-bezier(.2,.9,.3,1) both; }
.sb-bar.in { opacity: 1; } .sb-bar.past { opacity: .3; }
.sb-bar.fc { background: repeating-linear-gradient(135deg, var(--c) 0 4px, color-mix(in srgb, var(--c) 40%, transparent) 4px 7px); }
.sb-bar.none { height: 3px; background: var(--line); opacity: 1; }
.sb-win { position: absolute; top: -4px; bottom: 0; border-radius: 8px; box-shadow: inset 0 0 0 2.5px var(--sb-g); background: rgba(28,122,79,.08); transition: left .5s cubic-bezier(.2,.9,.3,1), width .5s cubic-bezier(.2,.9,.3,1); pointer-events: none; }
.sb-win.long { box-shadow: inset 0 0 0 2.5px #9A3412; }
.sb-now { position: absolute; top: -6px; bottom: 0; width: 2px; margin-left: -1px; border-radius: 1px; background: var(--ink); pointer-events: none; }
.sb-ax { position: relative; height: 14px; margin-top: -6px; font-size: 11px; font-weight: 700; color: var(--sb-s); font-variant-numeric: tabular-nums; }
.sb-ax span { position: absolute; top: 0; }
.sb-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); grid-auto-flow: column; gap: 6px; }
.sb-tile { position: relative; border-radius: 14px; background: var(--surface); padding: 9px 10px; min-width: 0; }
button.sb-tile { border: 0; font: inherit; color: inherit; text-align: left; cursor: pointer; min-height: 44px; }
button.sb-tile[disabled] { cursor: default; }
.sb-tile.on { box-shadow: inset 0 0 0 2px var(--sb-g); }
.sb-tile.on small { color: var(--sb-g); }
.sb-tile:focus-visible { outline: 2px solid var(--sb-g); outline-offset: 2px; }
.sb-time { display: flex; align-items: center; gap: 10px; font-size: 13px; font-weight: 700; color: var(--muted); }
.sb-time select { flex: 1; min-width: 0; height: 44px; border-radius: 12px; border: 0; background: var(--surface); color: var(--ink); font: inherit; font-size: 15px; padding: 0 10px; }
.sb-tile small { display: block; font-size: 11px; font-weight: 800; color: var(--muted); letter-spacing: .04em; }
.sb-tile.peak small { color: color-mix(in srgb, #9A3412 75%, var(--ink)); }
.sb-tile b { display: block; font: 800 21px/1.15 var(--font-display); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sb-tile span { font-size: 11.5px; font-weight: 700; color: var(--muted); }
.sb-fc { display: block; font-style: normal; font-size: 10.5px; font-weight: 700; color: var(--muted); }
.sb-verdict { font-size: 13px; font-weight: 700; color: var(--sb-g); line-height: 1.4; }
.sb-btn { min-height: 56px; border: 0; border-radius: 16px; font: inherit; font-weight: 800; font-size: 15px; cursor: pointer; padding: 8px 12px; transition: background .2s, transform .15s; }
.sb-btn:active { transform: scale(.97); }
.sb-btn small { display: block; font-size: 12px; font-weight: 600; opacity: .85; }
.sb-btn.go { background: #1C7A4F; color: #fff; box-shadow: 0 10px 22px -12px #1C7A4F; }
.sb-btn.planned { background: var(--surface); color: var(--sb-g); box-shadow: inset 0 0 0 2px #1C7A4F; }
.sb-btn.off { background: color-mix(in srgb, #2FB57A 16%, var(--surface)); color: var(--sb-s); cursor: default; }
.sb-btn.busy { opacity: .6; }
.sb-how { font-size: 12px; color: var(--sb-s); line-height: 1.4; }
@keyframes sbbar { from { transform: scaleY(0); } }
@media (prefers-reduced-motion: reduce) { .ep *, .sb * { animation: none !important; transition: none !important; } }
`;

const en = {
  "{h} t {m} min": "{h} h {m} min",
  "{h} t": "{h} h",
  "{m} min": "{m} min",
  Standard: "Standard",
  "ca.": "approx.",
  "efter prognosen": "from the forecast",
  "Maskinen kører allerede.": "The machine is already running.",
  "Næste gang kan den vente til {t}.": "Next time it can wait until {t}.",
  "Starter {a} og er færdig {b}.": "Starts at {a} and is done at {b}.",
  "Starter senere og er færdig {b}.": "Starts later and is done at {b}.",
  "Starter senere.": "Starts later.",
  "Priserne for i nat kommer ca. kl. 13.": "Tonight's prices come out at about 1 pm.",
  "Priserne for i nat kommer ca. kl. 13": "Tonight's prices come out at about 1 pm",
  "Programmet er for langt til at nå {u}. Starter du nu, er det færdigt {t}.": "The programme is too long to be done by {u}. Start it now and it is done at {t}.",
  "Det er billigt allerede nu – start bare.": "It is cheap already – just start it.",
  "I morgen kl. 17 ville det koste {kr}.": "Tomorrow at 5 pm it would cost {kr}.",
  "Sparer {ca}{a} mod at starte nu, og {b} mod kl. 17 i morgen.": "Saves {ca}{a} against starting now, and {b} against 5 pm tomorrow.",
  "Sparer {ca}{a} mod at starte nu.": "Saves {ca}{a} against starting now.", "Lige så billigt som det billigste.": "As cheap as the cheapest.",
  "Koster {ca}{a} mere end det billigste.": "Costs {ca}{a} more than the cheapest.", "VÆLG TID": "PICK A TIME", "tryk for at vælge": "tap to pick", "Start kl.": "Start at",
  "Kører allerede": "Already running",
  "Stop den først, hvis den skal vente": "Stop it first if it should wait",
  "Planlagt · starter {t}": "Planned · starts {t}",
  Planlagt: "Planned",
  "Færdig {t}": "Done {t}",
  "tryk for at fortryde": "tap to undo",
  "Tryk Fjernstart på maskinen først": "Press Remote start on the machine first",
  "Så kan den starte selv": "Then it can start by itself",
  "Start nu": "Start now",
  "Planlæg · start {t}": "Plan · start {t}",
  "Tryk Fjernstart på maskinen først – ellers kan den ikke starte selv.": "Press Remote start on the machine first – otherwise it cannot start by itself.",
  "Fjernstart er slået til, så den starter selv.": "Remote start is on, so it starts by itself.",
  "Hverdagsro tænder stikket, når det er billigst.": "Hverdagsro switches the plug on when it is cheapest.",
  "Du får en besked, når den skal startes.": "You get a message when it is time to start it.",
  "Start den selv kl. {t}.": "Start it yourself at {t}.",
  "Jeres egen knap starter den.": "Your own button starts it.",
  BILLIGST: "CHEAPEST",
  "START NU": "START NOW",
  "KL. 17": "AT 5 PM",
  "i morgen": "tomorrow",
  "Start billigst, færdig før {u}": "Start cheapest, done before {u}",
  "Start billigst · færdig før {u}": "Start cheapest · done before {u}",
  "Ingen prisdata": "No price data",
  "Prissensoren har ingen priser lige nu.": "The price sensor has no prices right now.",
  "Vælg en prissensor under Familieindstillinger → Hjemmet.": "Choose a price sensor under Family settings → Home.",
  "Som snittet for det næste døgn": "Same as the average for the next 24 hours",
  "{n} % under snittet for det næste døgn": "{n} % below the average for the next 24 hours",
  "{n} % over snittet for det næste døgn": "{n} % above the average for the next 24 hours",
  "falder til {p} {cur} i nat": "drops to {p} {cur} tonight",
  NAT: "NIGHT",
  Prognose: "Forecast",
  prognose: "forecast",
  Billig: "Cheap",
  Almindelig: "Ordinary",
  Dyr: "Dear",
  "Lige nu, kl. {t}": "Right now, {t}",
  "Elprisen de næste 30 timer, time for time": "The electricity price for the next 30 hours, hour by hour",
  "Billigste time i nat": "Cheapest hour tonight",
  "Dyreste time i morgen": "Dearest hour tomorrow",
  "Kommer ca. kl. 13": "Out at about 1 pm",
  "Vasker op nu": "Washing up now",
  "Vasker nu": "Washing now",
  "Tørrer nu": "Drying now",
  "Kører nu": "Running now",
  "færdig {t}": "done {t}",
  "Planlagt · {a}–{b}": "Planned · {a}–{b}",
  "Starter senere · færdig {t}": "Starts later · done {t}",
  "Starter senere": "Starts later",
  "når ikke {u}": "not done by {u}",
  "Billigst {a}–{b}": "Cheapest {a}–{b}",
  Færre: "Fewer",
  Flere: "More",
  Program: "Programme",
  "Klap sammen": "Collapse",
  "Fold ud": "Expand",
  "1 maskine planlagt i nat.": "1 machine planned tonight.",
  "{n} maskiner planlagt i nat.": "{n} machines planned tonight.",
  "I sparer {ca}{a} {cur} mod at starte nu og {b} {cur} mod kl. 17 i morgen.": "You save {ca}{a} {cur} against starting now and {b} {cur} against 5 pm tomorrow.",
  "I sparer {ca}{a} {cur} mod at starte nu.": "You save {ca}{a} {cur} against starting now.",
  "Vælg program og tryk Planlæg: maskinen starter selv, når strømmen er billigst.": "Pick a programme and tap Plan: the machine starts by itself when power is cheapest.",
  "Kør billigst i nat": "Run cheapest tonight",
  "færdig før {u}": "done before {u}",
  "Bilerne planlægges i EV Planner.": "The cars are planned in EV Planner.",
  "Din pris · {src}": "Your price · {src}",
  "Din pris": "Your price",
  Elpriser: "Electricity prices",
  Luk: "Close",
  "kl.": "at",
  "{name}: jeres egen knap er trykket": "{name}: your own button was pressed",
  "{name} starter nu": "{name} starts now",
  "{name} starter kl. {t}": "{name} starts at {t}",
  "{name} svarede ikke – tjek at den er tændt og klar": "{name} did not answer – check that it is on and ready",
  "Vælg et program på maskinen først": "Choose a programme on the machine first",
  "Hverdagsro kan ikke starte {name}": "Hverdagsro cannot start {name}",
  "{name} kunne ikke planlægges: {err}": "{name} could not be planned: {err}",
  "Det blev ikke fortrudt: {err}": "It was not undone: {err}",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
elpriserHtml = own("elpris", elpriserHtml);
startBilligst = own("elpris", startBilligst);

const inputs = {
  "sb-time": (el, e, ctx) => {
    if (e.type !== "change") return;
    EP.pick[el.dataset.id] = { v: "time", at: Number(el.value) };
    redraw(ctx, el);
  },
};
export default { id: "elpris", views: {}, acts, inputs, css, en };
