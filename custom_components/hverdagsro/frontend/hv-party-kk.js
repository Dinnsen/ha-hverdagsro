/* Hverdagsro – Selskab on Køkkenskærmen's front (the approved prototype 5, "Selskab5Kokken"): the small card
   in the row, the big card (the step now, the dish being served, the scenes, what comes next) and the line under the
   date. hv-party.js's kitchenCard and kitchenLine draw with these; the popup and the DJ desk live elsewhere.
   Everything is drawn from the party's model (hv-party.js model): its steps, scenes and menu. CSS prefix kkp-. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { withModule } from "./hv-text.js";
import { SCN, KINDS, dot, startT, partyName, dishes, imgUrl, sayKind, countdown } from "./hv-party.js";

/* the party's own words win (its "Middag" is Dinner) also when the kitchen draws the card */
const T = (ctx, s, v) => withModule("party", () => ctx.t(s, v));
const pad = (n) => String(n).padStart(2, "0");

/* The prototype's icons: the Selskab mark and one per scene (stroke icons, 24 × 24). */
const P = {
  mark: '<path d="M12 12V3M12 12l6.4-6.4M12 12h9M12 12l6.4 6.4M12 12v9M12 12l-6.4 6.4M12 12H3M12 12L5.6 5.6"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>',
  candle: '<path d="M12 2.5c1.6 2 2.2 3.2 2.2 4.3A2.2 2.2 0 0 1 12 9a2.2 2.2 0 0 1-2.2-2.2c0-1.1.6-2.3 2.2-4.3z"/><path d="M9 11.5h6V21H9z"/>',
  sofa: '<path d="M5 11V8.5A2.5 2.5 0 0 1 7.5 6h9A2.5 2.5 0 0 1 19 8.5V11"/><path d="M3 12.5a2 2 0 0 1 4 0V15h10v-2.5a2 2 0 0 1 4 0V18H3z"/><path d="M6 18v2M18 18v2"/>',
  disco: '<path d="M12 2v3"/><circle cx="12" cy="13" r="7.5"/><path d="M4.8 10.5h14.4M4.8 15.5h14.4M12 5.5c-2.6 2.6-2.6 12.4 0 15M12 5.5c2.6 2.6 2.6 12.4 0 15"/>',
  tree: '<path d="M12 2.5l6 8.5h-3.2l4.2 6H5l4.2-6H6z"/><path d="M12 17v4"/>',
  spark: '<path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8z"/><path d="M19 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
};
const ic = (k, n = 24) =>
  `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[k]}</svg>`;
const SCN_IC = { Middag: "candle", Hygge: "sofa", Fest: "disco", Nytar: "mark", Jul: "tree" };
const KIND_IC = { nytar: "mark", jul: "tree", julefrokost: "tree", middag: "candle", fest: "disco" };
const sceneIc = (name, n) => ic(SCN_IC[name] || "sofa", n);
const kindIc = (M, n) => (KIND_IC[M.kind] ? ic(KIND_IC[M.kind], n) : svg(M.k.ic));
const scn = (name) => SCN[name] || SCN.Hygge;

/* The party now, in the prototype's words: the step, its scene's colours, what comes next and when. */
function facts(ctx, M) {
  const now = Date.now(), live = M.live, s = live ? M.step : null;
  const sceneName = live ? M.scene || s?.scene || "Hygge" : M.steps[0]?.scene || "Hygge";
  const S = scn(sceneName);
  const next = live ? M.next : M.steps[0] || null;
  // 0.91.8: before the start, the time left to the party's own start (15.30), not to its first step (16.00)
  const begin = !live && next && M.iso && startT(M) ? new Date(`${M.iso}T${startT(M)}:00`).getTime() : null;
  const mins = next ? Math.max(0, ((begin != null && begin <= next.at.getTime() ? begin : next.at) - now) / 60000) : 0;
  const nextIn = !next ? "" : mins >= 60 ? T(ctx, "om {h} t {m} min", { h: Math.floor(mins / 60), m: Math.floor(mins % 60) }) : mins >= 1 ? T(ctx, "om {m} min", { m: Math.floor(mins) }) : T(ctx, "om lidt");
  const prog = live && s && next ? Math.max(0, Math.min(100, ((now - s.at) / Math.max(1, next.at - s.at)) * 100)) : live ? 100 : 0;
  const dl = live && s ? dishes(M, s) : [];
  // New Year: the time left to midnight after the party's day (the prototype's "Til 2027")
  // (the party's clock: in the preview it runs from the previewed step's time, hv-party.js countdown)
  const nc = countdown(M);
  const cd = nc && nc.left > 60e3 && nc.left < 864e5 ? { to: nc.to.getTime(), year: nc.year } : null;
  return {
    live, s, S, sceneName, next, nextIn, prog, dl, cd,
    name: partyName(T, ctx, M),
    since: dot(M.P.start || M.steps[0]?.t),
    state: M.ps?.manual ? T(ctx, "Valgt") : T(ctx, "Nu"),
    nextText: next ? `${dot(next.t)} · ${next.title}` : T(ctx, "Sidste punkt i aften"),
  };
}
const cdText = (to) => {
  const s = Math.max(0, Math.floor((to - Date.now()) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
};
/* "Næste om 2 t 30 min: 23.30 · Klar til nytår" (the last step: only its words) */
const nextLine = (ctx, F, b = true) =>
  F.next ? `${esc(T(ctx, F.live ? "Næste {i}" : "Starter {i}", { i: F.nextIn }))}: ${b ? "<b>" : ""}${esc(F.nextText)}${b ? "</b>" : ""}` : esc(F.nextText);

/* the big card's countdown ticks by itself (the card is drawn again only when Home Assistant changes) */
let TICK = null;
function ticker(root) {
  if (TICK || !root) return;
  TICK = setInterval(() => {
    for (const el of root.querySelectorAll("[data-kkp-cd]")) {
      const v = cdText(+el.dataset.kkpCd);
      if (el.textContent !== v) el.textContent = v;
    }
  }, 1000);
}

/* ---------------------------------------------------------------- the small card */
/* a long word ("Nytårsmiddag") gets a smaller size, so it is never cut on a narrow card */
const longCls = (txt) => {
  const w = Math.max(0, ...String(txt || "").split(/\s+/).map((x) => x.length));
  return w > 13 ? " l2" : w > 10 ? " l1" : "";
};
export function small(ctx, M) {
  const F = facts(ctx, M);
  const pic = F.dl[0]
    ? `<span class="kkp-img"><img src="${esc(imgUrl(ctx, F.dl[0]))}" alt=""></span>`
    : `<span class="kkp-ic">${F.live ? sceneIc(F.sceneName, 26) : kindIc(M, 26)}</span>`;
  const foot = F.live && F.s
    ? `<small><i>${esc(dot(F.s.t))}</i> · <i>${esc(F.state)}</i></small><b class="${longCls(F.s.title)}">${esc(F.s.title)}</b>`
    : `<small><i>${esc(T(ctx, "I dag"))}</i> · <i>${esc(dot(startT(M)))}</i></small><b class="${longCls(F.name)}">${esc(F.name)}</b>`;
  return `<span class="kkp-sm"><span class="kkp-eb">${ic("mark", 13)}${esc(T(ctx, "SELSKAB"))}</span>${pic}<span class="kkp-f">${foot}</span></span>`;
}

/* ---------------------------------------------------------------- the big card */
const holidayOf = (M) => (["jul", "julefrokost"].includes(M.kind) ? "Jul" : "Nytar");
export function big(ctx, M) {
  ticker(ctx.root);
  const F = facts(ctx, M), s = F.s;
  const scChip = `<span class="kkp-sc" style="--a:${F.S.c1};--b:${F.S.c2}">${esc(T(ctx, F.S.n))}</span>`;
  let head;
  if (F.live && s) {
    head = `<div class="kkp-h"><em>${esc(dot(s.t))}</em><div class="kkp-t"><small>${esc(F.state)}</small><b>${esc(s.title)}</b>${s.line ? `<span>${esc(s.line)}</span>` : ""}</div>${scChip}<button class="kkp-ai" data-act="py-say" data-k="${esc(sayKind(M, s))}">${ic("spark", 14)}${esc(T(ctx, "Præsentér"))}</button></div>`;
  } else if (M.steps[0]) {
    // before the start: the first step as a running step shows it (its time, title and line), with when it starts
    const first = M.steps[0], when = T(ctx, "Starter kl. {t}", { t: dot(startT(M)) });
    const how = M.P.auto ? T(ctx, "Starter af sig selv") : T(ctx, "Starter, når I trykker Start nu");
    head = `<div class="kkp-h"><em>${esc(dot(first.t))}</em><div class="kkp-t"><small title="${esc(how)}">${esc(when)}</small><b>${esc(first.title)}</b><span>${esc(first.line || how)}</span></div>${scChip}${M.live ? "" : `<button class="kkp-ai" data-act="py-start" data-plan="${esc(M.p.id)}" data-blk="${esc(M.b.id)}">${ic("play", 14)}${esc(T(ctx, "Start nu"))}</button>`}</div>`;
  } else {
    head = `<div class="kkp-h"><em>${esc(dot(startT(M)))}</em><div class="kkp-t"><small>${esc(T(ctx, "I dag"))}</small><b>${esc(F.name)}</b><span>${esc(M.P.auto ? T(ctx, "Starter af sig selv") : T(ctx, "Starter, når I trykker Start nu"))}</span></div>${scChip}${M.live ? "" : `<button class="kkp-ai" data-act="py-start" data-plan="${esc(M.p.id)}" data-blk="${esc(M.b.id)}">${ic("play", 14)}${esc(T(ctx, "Start nu"))}</button>`}</div>`;
  }
  let mid;
  const fd = F.dl.length ? F.dl : !F.live && M.steps[0] ? dishes(M, M.steps[0]) : [];
  if (fd.length) {
    mid = `<h4>${esc(T(ctx, F.live ? "Serveres nu" : "Serveres"))}</h4><div class="kkp-d">${fd
      .map((d) => `<div class="kkp-dish"><span class="kkp-di"><img src="${esc(imgUrl(ctx, d))}" alt=""></span><span class="kkp-dt"><small>${esc(T(ctx, d.course))}</small><b>${esc(d.name)}</b></span><button class="kkp-aib" data-act="py-say" data-k="ret" data-dish="${esc(d.id)}" aria-label="${esc(T(ctx, "Præsentér {n}", { n: d.name }))}">${ic("spark", 14)}</button></div>`)
      .join("")}</div>`;
  } else {
    const nx = F.next ? `<div class="kkp-next"><small>${esc(T(ctx, F.live ? "Næste {i}" : "Starter {i}", { i: F.nextIn }))}</small><b>${esc(F.nextText)}</b></div>` : "";
    const cd = F.cd ? `<div class="kkp-cd"><small>${esc(T(ctx, "Til {y}", { y: F.cd.year }))}</small><b class="num" data-kkp-cd="${F.cd.to}">${esc(cdText(F.cd.to))}</b></div>` : "";
    let keys = ["Middag", "Hygge", "Fest", holidayOf(M)];
    if (F.live && !keys.includes(F.sceneName) && SCN[F.sceneName]) keys[3] = F.sceneName;
    const scenes = F.live
      ? `<div class="kkp-scs">${keys.map((k) => `<button class="kkp-s${F.sceneName === k ? " on" : ""}" data-act="py-scene" data-v="${k}" style="--a:${SCN[k].c1};--b:${SCN[k].c2}" aria-pressed="${F.sceneName === k}"><span class="kkp-si">${sceneIc(k, 18)}</span>${esc(T(ctx, SCN[k].n))}</button>`).join("")}</div>`
      : "";
    mid = `${nx || cd ? `<div class="kkp-mid">${nx}${cd}</div>` : ""}${scenes}`;
  }
  const ft = `<div class="kkp-ft"><span>${nextLine(ctx, F)}</span>${F.live ? `<span class="kkp-pr"><i style="width:${F.prog.toFixed(1)}%"></i></span>` : ""}</div>`;
  return `<div class="kkp-big"><span class="kkp-ebb">${ic("mark", 18)}${esc(T(ctx, "SELSKAB"))} · <i>${esc(F.name)}</i></span><div class="kkp-b">${head}${mid}${ft}</div></div>`;
}

/* ---------------------------------------------------------------- the New Year's countdown (prototype 5)
   kk-cd5: the pill at the top centre of the kitchen screen while the New Year party runs, "Til 2027" with boxes for
   hours (while there are any), minutes and seconds and the evening's bar (from the party's start to midnight); in the
   last ten minutes it comes down and grows (near). sx-ov: the last minute's big number over the house, then from 00.00
   to 00.03 "Godt nytår" and the year (the occasion's fireworks are the house's own). The numbers change once a second
   without drawing the page again; the page is drawn again only when the countdown changes its form. */
const nyLeft = (to, now = Date.now()) => (to - now) / 1000;
/* the form the countdown has now: p1/p0 the pill (with or without hours), c the last minute, g Godt nytår */
const nyForm = (r) => (r > 60 ? (r >= 3600 ? "p1" : "p0") : r > 0 ? "c" : r > -180 ? "g" : "");
const nyBits = (r) => {
  const x = Math.max(0, Math.floor(r));
  return { h: Math.floor(x / 3600), m: pad(Math.floor((x % 3600) / 60)), s: pad(x % 60) };
};
const nyEve = (C, now = Date.now()) => Math.max(0, Math.min(100, ((now - C.start) / Math.max(1, C.to.getTime() - C.start)) * 100));
export function top(ctx, M) {
  const C = countdown(M);
  if (!C) return "";
  const r = nyLeft(C.to.getTime()), f = nyForm(r);
  if (f !== "p0" && f !== "p1") return "";
  nyTick(ctx);
  const b = nyBits(r), y = T(ctx, "Til {y}", { y: C.year });
  const u = (k, v, n, cls = "") => `<span class="cd5-u${cls}"><b class="num" data-u="${k}">${v}</b><i>${esc(T(ctx, n))}</i></span>`;
  return `<div class="kk-cd5 ${r <= 600 ? "near" : "far"}" role="timer" aria-label="${esc(y)}" data-ny-to="${C.to.getTime()}" data-ny-s0="${C.start}" data-ny-f="${f}">
<span class="cd5-glow"></span><span class="cd5-sp"><i></i><i></i><i></i><i></i><i></i><i></i></span>
<small>${esc(y)}</small>
<div class="cd5-t">${b.h > 0 ? `${u("h", b.h, "timer")}<em>:</em>` : ""}${u("m", b.m, "min")}<em>:</em>${u("s", b.s, "sek", " s")}</div>
<span class="cd5-bar"><i style="width:${nyEve(C).toFixed(1)}%"></i></span></div>`;
}
export function over(ctx, M) {
  const C = countdown(M);
  if (!C) return "";
  const r = nyLeft(C.to.getTime()), f = nyForm(r);
  if (f === "c") {
    nyTick(ctx);
    return `<div class="sx-ov kkp-ov t0" aria-live="off" data-ny-to="${C.to.getTime()}" data-ny-f="c"><div class="n num">${Math.ceil(r)}</div><div class="l">${esc(T(ctx, "til {y}", { y: C.year }))}</div></div>`;
  }
  if (f === "g") {
    nyTick(ctx);
    return `<div class="sx-ov kkp-ov" data-ny-to="${C.to.getTime()}" data-ny-f="g"><div class="g">${esc(T(ctx, "Godt nytår"))}</div><div class="y num">${C.year}</div></div>`;
  }
  return "";
}
/* one wake a second, at the turn of the party's second */
const NYT = { t: 0, ctx: null, asked: "" };
function nyTick(ctx) {
  NYT.ctx = ctx;
  if (NYT.t) return;
  const step = () => {
    NYT.t = 0;
    const root = NYT.ctx?.root, els = root ? root.querySelectorAll("[data-ny-to]") : [];
    if (!els.length) return;
    const now = Date.now();
    let to = 0, redraw = "";
    for (const el of els) {
      to = +el.dataset.nyTo;
      const r = nyLeft(to, now), f = nyForm(r);
      if (f !== el.dataset.nyF) {
        redraw = `${to}|${f}`;
        continue;
      }
      if (f === "c") {
        const n = el.querySelector(".n"), v = String(Math.ceil(r));
        if (n && n.textContent !== v) {
          n.textContent = v;
          const a = el.classList.contains("t0");
          el.classList.toggle("t0", !a);
          el.classList.toggle("t1", a);
        }
      } else if (f === "p0" || f === "p1") {
        const b = nyBits(r);
        for (const [k, v] of [["h", String(b.h)], ["m", b.m], ["s", b.s]]) {
          const x = el.querySelector(`[data-u="${k}"]`);
          if (x && x.textContent !== v) x.textContent = v;
        }
        el.classList.toggle("near", r <= 600);
        el.classList.toggle("far", r > 600);
        const bar = el.querySelector(".cd5-bar i");
        if (bar && b.s.endsWith("0")) bar.style.width = `${nyEve({ start: +el.dataset.nyS0, to: new Date(to) }, now).toFixed(1)}%`;
      }
    }
    // the countdown changes its form (no hours, the last minute, Godt nytår, gone): the kitchen is drawn again
    if (redraw && redraw !== NYT.asked) {
      NYT.asked = redraw;
      NYT.ctx.render(true);
    }
    const ms = ((((to - Date.now()) % 1000) + 1000) % 1000) + 20;
    NYT.t = setTimeout(step, ms);
  };
  NYT.t = setTimeout(step, 250);
}

/* The card's own colours on the card (hv-kokken.js puts c.style on it): the scene's, as in the prototype. */
export function cardStyle(ctx, M) {
  const S = facts(ctx, M).S;
  return `--c1:${S.c1};--c2:${S.c2}`;
}
export const cardColour = (ctx, M) => facts(ctx, M).S.c1;

/* ---------------------------------------------------------------- the line under the date */
export function line(ctx, M) {
  const F = facts(ctx, M);
  const t = F.live && F.s
    ? `<small><i>${esc(F.name)}</i> · ${esc(T(ctx, "siden"))} <i>${esc(F.since)}</i></small><b><i>${esc(F.s.title)}</i></b><span>${nextLine(ctx, F, false)}</span>`
    : `<small><i>${esc(F.name)}</i> · ${esc(T(ctx, "i dag"))}</small><b><i>${esc(T(ctx, "Starter kl. {t}", { t: dot(startT(M)) }))}</i></b><span>${esc(M.P.auto ? T(ctx, "Starter af sig selv") : T(ctx, "Starter, når I trykker Start nu"))}</span>`;
  return `<button class="kkp-l${M.ny ? " ny" : ""}" data-act="kk-focus" data-k="selskab" style="--c1:${F.S.c1};--c2:${F.S.c2}" aria-label="${esc(T(ctx, "Selskab: {n}", { n: F.s ? F.s.title : F.name }))}"><span class="kkp-li">${F.live ? sceneIc(F.sceneName, 24) : kindIc(M, 24)}</span><span class="kkp-lt">${t}</span>${F.live ? `<span class="kkp-lp"><i style="width:${F.prog.toFixed(1)}%"></i></span>` : ""}</button>`;
}

export const en = {
  "SELSKAB": "PARTY",
  "Valgt": "Chosen",
  "Nu": "Now",
  "I dag": "Today",
  "i dag": "today",
  "siden": "since",
  "Serveres nu": "Served now",
  "Serveres": "Served",
  "Næste {i}": "Next {i}",
  "Starter {i}": "Starts {i}",
  "om {h} t {m} min": "in {h} h {m} min",
  "om {m} min": "in {m} min",
  "om lidt": "soon",
  "Sidste punkt i aften": "Tonight's last step",
  "Til {y}": "To {y}",
  "til {y}": "to {y}",
  "Godt nytår": "Happy New Year",
  "timer": "hours",
  "min": "min",
  "sek": "sec",
  "Starter af sig selv": "Starts by itself",
  "Starter, når I trykker Start nu": "Starts when you press Start now",
  "Starter kl. {t}": "Starts at {t}",
  "Selskab: {n}": "Party: {n}",
  "Præsentér {n}": "Present {n}",
};

/* ---------------------------------------------------------------- styles (the prototype's kks5, sxb5 and kk-sxh) */
export const css = `
/* the card itself: the scene's colours (small), the big card's dark gradient, no row eyebrow (the card draws its own) */
.kk .kk-c[data-kk][data-kk=selskab] > .kk-h { display: none; }
.kk .kk-c[data-kk][data-kk=selskab]:not(.big) { border-radius: 18px; background: linear-gradient(155deg, var(--c1), var(--c2)); box-shadow: 0 10px 26px color-mix(in srgb, var(--c2) 45%, transparent), inset 0 0 0 1px rgba(255,255,255,.18); }
.kk .kk-c[data-kk][data-kk=selskab]:not(.big)::before { display: none; }
.kk .kk-c[data-kk][data-kk=selskab]:not(.big)::after { content: ""; position: absolute; inset: auto; width: 120px; height: 120px; right: -50px; top: -60px; border-radius: 50%; background: rgba(255,255,255,.16); pointer-events: none; }
.kk .kk-c[data-kk][data-kk=selskab].big { background: linear-gradient(160deg, color-mix(in srgb, var(--c1) 55%, #1C182E), color-mix(in srgb, var(--c2) 40%, #120F22)); color: #fff; }
.kk .kk-c[data-kk][data-kk=selskab].big::before { background: var(--c1); }
.kk .kk-c[data-kk][data-kk=selskab] > .kk-s { width: 100%; height: 100%; }
.kk .kk-c[data-kk][data-kk=selskab] > .kk-b { top: 0; padding: 0; }
/* the small card */
.kkp-sm { position: absolute; inset: 0; box-sizing: border-box; display: flex; flex-direction: column; align-items: stretch; gap: 6px; padding: 12px; color: #fff; text-align: left; z-index: 1; }
.kkp-eb { flex: none; display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 800; line-height: 16px; letter-spacing: .06em; color: #F3F1FA; white-space: nowrap; overflow: hidden; }
.kkp-eb svg { flex: none; }
.kkp-img { display: block; flex: 1; min-height: 0; border-radius: 12px; overflow: hidden; background: #F3EEE6; box-shadow: 0 6px 14px rgba(0,0,0,.25); }
.kkp-img img { width: 100%; height: 100%; object-fit: cover; display: block; }
.kkp-ic { flex: 1; min-height: 0; display: grid; place-items: center; border-radius: 12px; background: rgba(255,255,255,.16); color: #fff; }
.kkp-f { flex: none; display: flex; flex-direction: column; min-width: 0; }
.kkp-f small { display: block; font-size: 10px; font-weight: 800; line-height: 14.5px; letter-spacing: .06em; text-transform: uppercase; color: rgba(255,255,255,.8); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kkp-f small i, .kkp-ebb i, .kkp-l i { font-style: normal; }
.kkp-f b.l1 { font-size: 12px; }
.kkp-f b.l2 { font-size: 11px; overflow-wrap: anywhere; }
.kkp-f b { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 13.5px; font-weight: 800; line-height: 1.15; color: #fff; }
/* the big card */
.kkp-big { position: absolute; inset: 0; color: #fff; }
.kkp-ebb { position: absolute; left: 20px; top: 18px; max-width: 300px; display: flex; align-items: center; gap: 5px; font-size: 14px; font-weight: 800; line-height: 20px; letter-spacing: .07em; color: var(--c1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kkp-ebb svg { flex: none; }
.kkp-ebb i { overflow: hidden; text-overflow: ellipsis; }
.kkp-b { position: absolute; left: 20px; right: 20px; top: 62px; bottom: 16px; display: flex; flex-direction: column; gap: 8px; }
.kkp-h { flex: none; display: flex; align-items: center; gap: 10px; }
.kkp-h > em { flex: none; font-style: normal; font-family: var(--font-display, inherit); font-size: 24px; font-weight: 800; line-height: 1.45; font-variant-numeric: tabular-nums; color: #fff; }
.kkp-t { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.kkp-t small, .kkp-t b, .kkp-t span { display: block; font-size: 12.5px; font-weight: 600; line-height: 18px; color: #C8C2E6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kkp-t small { letter-spacing: .06em; text-transform: uppercase; }
.kkp-t b { font-family: var(--font-display, inherit); letter-spacing: -.3px; }
.kkp-sc { flex: none; font-size: 11.5px; font-weight: 800; line-height: 17px; padding: 4px 9px; border-radius: 9px; color: #fff; background: linear-gradient(135deg, var(--a), var(--b)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); }
.kkp-big .kkp-ai { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border: 0; border-radius: 11px; font: 400 15px var(--font-body, inherit); color: #16132B; background: linear-gradient(135deg, #FFE7A8, #FFB3E6); cursor: pointer; }
.kkp-b h4 { flex: none; margin: 0; font-size: 11px; font-weight: 900; line-height: 16px; letter-spacing: .08em; text-transform: uppercase; color: rgba(255,255,255,.75); }
.kkp-d { flex: 1; min-height: 0; min-width: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(110px, 100%), 1fr)); justify-items: stretch; gap: 10px; overflow: hidden; }
.kkp-dish { position: relative; box-sizing: border-box; width: 100%; min-width: 0; min-height: 0; display: flex; flex-direction: column; border-radius: 16px; overflow: hidden; background: rgba(0,0,0,.22); box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
/* the picture fills its block from the block's own box (absolute), so a big photo never widens the dish or pushes it off
   centre (WebKit sizes a percentage-wide picture by its own width); the picture and the caption share the dish's width */
.kkp-di { position: relative; display: block; flex: 1; width: 100%; min-width: 0; min-height: 0; background: #F3EEE6; overflow: hidden; }
.kkp-di img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center; display: block; }
.kkp-dt { flex: none; box-sizing: border-box; width: 100%; display: flex; flex-direction: column; gap: 1px; padding: 8px 10px 10px; min-width: 0; }
.kkp-dt small { font-size: 10.5px; font-weight: 900; line-height: 15px; letter-spacing: .06em; text-transform: uppercase; color: #FFD66B; }
.kkp-dt b { font-size: 14px; font-weight: 800; line-height: 1.2; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kkp-big .kkp-aib { position: absolute; top: 8px; right: 8px; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 11px; display: grid; place-items: center; cursor: pointer; color: #fff; background: rgba(22,19,43,.7); box-shadow: inset 0 0 0 1px rgba(255,255,255,.28); }
.kkp-mid { flex: none; display: flex; gap: 10px; }
.kkp-next, .kkp-cd { padding: 8px 12px; border-radius: 14px; background: rgba(0,0,0,.2); }
.kkp-next { flex: 1; min-width: 0; }
.kkp-next small, .kkp-cd small { display: block; font-size: 10.5px; font-weight: 800; line-height: 15px; letter-spacing: .06em; text-transform: uppercase; color: rgba(255,255,255,.7); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kkp-next b { display: block; font-size: 14px; font-weight: 800; line-height: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kkp-cd { flex: none; text-align: right; }
.kkp-cd b { display: block; font-family: var(--font-display, inherit); font-size: 22px; font-weight: 800; line-height: 1.2; font-variant-numeric: tabular-nums; color: #FFE6A8; }
.kkp-scs { margin-top: auto; flex: none; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.kkp-big .kkp-s { display: flex; align-items: center; justify-content: center; gap: 6px; height: 40px; min-width: 0; padding: 0 6px; border: 0; border-radius: 12px; font: 400 15px var(--font-body, inherit); color: #fff; background: rgba(0,0,0,.22); cursor: pointer; white-space: nowrap; overflow: hidden; }
.kkp-si { flex: none; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 7px; color: #fff; background: linear-gradient(135deg, var(--a), var(--b)); }
.kkp-big .kkp-s.on { background: #fff; color: #16132B; }
.kkp-ft { margin-top: auto; flex: none; display: flex; flex-direction: column; gap: 5px; font-size: 12.5px; font-weight: 700; line-height: 18px; color: rgba(255,255,255,.8); }
.kkp-ft > span:first-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kkp-ft b { font-weight: 900; color: #fff; }
.kkp-pr { display: block; height: 5px; border-radius: 3px; background: rgba(255,255,255,.18); overflow: hidden; }
.kkp-pr i { display: block; height: 100%; border-radius: 3px; background: #fff; }
.kkp-scs + .kkp-ft { margin-top: 0; }
/* the New Year's countdown (the prototype's kk-cd5 and sx-ov); kk-cd5 sits in .kk-top, centred over the house */
.kk-cd5{position:absolute;left:50%;top:4px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 22px 14px;border-radius:26px;background:linear-gradient(160deg,rgba(40,30,80,.72),rgba(14,10,32,.72));box-shadow:inset 0 0 0 1px rgba(255,230,168,.35),0 18px 40px rgba(0,0,0,.35);color:#fff;overflow:hidden;transition:transform .8s cubic-bezier(.2,.8,.2,1),top .8s;text-shadow:none;font-family:var(--font-body, inherit)}
.kk-cd5 small{position:relative;font-size:12px;font-weight:900;letter-spacing:.22em;text-transform:uppercase;color:#FFE6A8}
.cd5-t{position:relative;display:flex;align-items:flex-start;gap:6px}
.cd5-t em{font-style:normal;font-family:var(--font-display, inherit);font-size:38px;font-weight:800;line-height:58px;color:rgba(255,230,168,.7)}
.cd5-u{display:flex;flex-direction:column;align-items:center;gap:3px}
.cd5-u b{min-width:64px;height:58px;box-sizing:border-box;display:grid;place-items:center;padding:0 8px;border-radius:14px;font-family:var(--font-display, inherit);font-size:42px;font-weight:800;font-variant-numeric:tabular-nums;letter-spacing:-1px;background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,.04));box-shadow:inset 0 1px 0 rgba(255,255,255,.25),inset 0 -14px 20px rgba(0,0,0,.18);background-clip:padding-box;color:#FFF3D6;text-shadow:0 0 18px rgba(255,200,90,.55)}
.cd5-u i{font-style:normal;font-size:10px;font-weight:900;letter-spacing:.14em;text-transform:uppercase;color:rgba(255,255,255,.6)}
.cd5-u.s b{color:#FFD66B}
.cd5-bar{position:relative;width:100%;height:4px;border-radius:2px;background:rgba(255,255,255,.14);overflow:hidden}
.cd5-bar i{display:block;height:100%;border-radius:2px;background:linear-gradient(90deg,#FFD66B,#FF8FD8)}
.cd5-glow{position:absolute;inset:-40%;background:conic-gradient(from 0deg,transparent 0 70%,rgba(255,214,107,.35) 80%,transparent 90%);opacity:.7}
.cd5-sp{position:absolute;inset:0;pointer-events:none}
.cd5-sp i{position:absolute;width:4px;height:4px;border-radius:50%;background:#FFE6A8;box-shadow:0 0 8px 2px rgba(255,214,107,.8);opacity:0}
.cd5-sp i:nth-child(1){left:8%;top:30%}.cd5-sp i:nth-child(2){left:92%;top:24%}.cd5-sp i:nth-child(3){left:16%;top:82%}
.cd5-sp i:nth-child(4){left:84%;top:80%}.cd5-sp i:nth-child(5){left:50%;top:8%}.cd5-sp i:nth-child(6){left:66%;top:92%}
.kk-cd5.near{top:70px;transform:translateX(-50%) scale(var(--cd5-k,1.35));box-shadow:inset 0 0 0 1.5px rgba(255,214,107,.7),0 0 60px rgba(255,190,80,.35),0 18px 40px rgba(0,0,0,.4)}
@media (prefers-reduced-motion: no-preference){
  .cd5-glow{animation:cd5Spin 6s linear infinite}
  .cd5-u.s b{animation:cd5Tick 1s ease-out infinite}
  .cd5-sp i{animation:cd5Tw 2.4s ease-in-out infinite}
  .cd5-sp i:nth-child(2){animation-delay:-.6s}.cd5-sp i:nth-child(3){animation-delay:-1.1s}.cd5-sp i:nth-child(4){animation-delay:-1.7s}.cd5-sp i:nth-child(5){animation-delay:-.3s}.cd5-sp i:nth-child(6){animation-delay:-1.4s}
  .kk-cd5.near .cd5-glow{animation-duration:2.5s;opacity:1}
  .kk-cd5.near .cd5-u b{animation:cd5Tick 1s ease-out infinite}
  .sx-ov.t0 .n{animation:sxBeat 1s ease-out both}
  .sx-ov.t1 .n{animation:sxBeat2 1s ease-out both}
}
@media (prefers-reduced-motion: reduce){ .kk-cd5{transition:none} }
/* a tablet's 1280 px: the near pill stays clear of the weather's hours on the right */
@media (max-width: 1440px){ .kk-cd5{--cd5-k:1.1;top:0;padding:10px 22px 12px} .kk-cd5.near{top:70px} }
@media (max-width: 900px){ .kk-cd5{--cd5-k:1} .kk-cd5.near{top:4px} }
@keyframes cd5Spin{to{transform:rotate(360deg)}}
@keyframes cd5Tick{0%{transform:scale(1.08);text-shadow:0 0 26px rgba(255,214,107,.9)}35%{transform:scale(1)}100%{transform:scale(1)}}
@keyframes cd5Tw{0%,100%{opacity:0;transform:scale(.4)}50%{opacity:1;transform:scale(1)}}
/* the last minute and Godt nytår over the house (no filter on the big text: its glow is a text-shadow) */
.sx-ov{position:absolute;inset:0 0 40% 0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#fff;z-index:3;pointer-events:none}
.sx-ov .n{font-family:var(--font-display, inherit);font-weight:900;font-size:300px;line-height:.85;letter-spacing:-10px;color:#FFF4D6;font-variant-numeric:tabular-nums;text-shadow:0 0 60px rgba(242,176,30,.75),0 0 140px rgba(255,79,216,.35)}
.sx-ov .l{font-size:30px;font-weight:800;letter-spacing:.04em;margin-top:12px;color:#FFE6A8;text-shadow:0 2px 16px rgba(0,0,0,.45)}
.sx-ov .g{font-family:var(--font-display, inherit);font-weight:900;font-size:120px;line-height:.9;letter-spacing:-4px;color:#FFF4D6;text-shadow:0 0 50px rgba(242,176,30,.7)}
.sx-ov .y{font-family:var(--font-display, inherit);font-weight:900;font-size:200px;line-height:.9;letter-spacing:-8px;color:#F6C445;text-shadow:0 2px 0 #C98A0A,0 0 30px rgba(242,176,30,.55)}
@keyframes sxBeat{0%{transform:scale(1.12);opacity:.6}25%{transform:scale(1);opacity:1}100%{transform:scale(.98);opacity:.92}}
@keyframes sxBeat2{0%{transform:scale(1.12);opacity:.6}25%{transform:scale(1);opacity:1}100%{transform:scale(.98);opacity:.92}}
@media (max-width: 700px){ .sx-ov .n{font-size:180px;letter-spacing:-6px} .sx-ov .g{font-size:72px} .sx-ov .y{font-size:120px} }
/* the line under the date (the clock's column) */
.kk-clock .kkp-l { all: unset; box-sizing: border-box; position: relative; display: grid; grid-template-columns: 48px minmax(0, 1fr); gap: 4px 12px; align-items: center; width: 340px; max-width: 100%; margin-top: 16px; padding: 12px 14px 12px 12px; border-radius: 20px; text-align: left; color: #F3F1FA; cursor: pointer; pointer-events: auto; text-shadow: none; font-family: var(--font-body, inherit); background: linear-gradient(135deg, color-mix(in srgb, var(--c1) 70%, rgba(20,16,40,.6)), color-mix(in srgb, var(--c2) 55%, rgba(20,16,40,.6))); box-shadow: 0 14px 34px rgba(0,0,0,.35), inset 0 0 0 1px rgba(255,255,255,.18); transition: opacity .3s; }
.kk-clock .kkp-l.ny { background: linear-gradient(135deg, rgba(31,42,107,.88), rgba(122,84,14,.85)); box-shadow: 0 14px 34px rgba(0,0,0,.4), inset 0 0 0 1.5px rgba(255,214,107,.55); }
.kk.has .kk-clock .kkp-l { opacity: .35; }
.kk-clock .kkp-l span, .kk-clock .kkp-l b, .kk-clock .kkp-l small { margin: 0; letter-spacing: normal; }
.kk-clock .kkp-l .kkp-li { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 14px; background: rgba(255,255,255,.2); color: #fff; }
.kk-clock .kkp-l.ny .kkp-li { background: linear-gradient(135deg, #FFE6A8, #F2B01E); color: #1F2A6B; }
.kk-clock .kkp-l .kkp-lt { display: flex; flex-direction: column; min-width: 0; }
.kk-clock .kkp-l .kkp-lt small { display: block; font-size: 11px; font-weight: 800; line-height: 19px; letter-spacing: .06em; text-transform: uppercase; color: rgba(255,255,255,.82); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kk-clock .kkp-l .kkp-lt small i { font-size: 13px; font-weight: 700; }
.kk-clock .kkp-l .kkp-lt b { display: block; height: 28px; box-sizing: border-box; padding-top: 8px; font-family: var(--font-display, inherit); font-size: 13px; font-weight: 700; line-height: 16px; letter-spacing: -.4px; color: #F3F1FA; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kk-clock .kkp-l .kkp-lt > span { display: block; font-size: 13px; font-weight: 700; line-height: 19px; color: rgba(255,255,255,.88); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kk-clock .kkp-l .kkp-lp { display: block; grid-column: 1 / -1; height: 4px; margin-top: 6px; border-radius: 2px; background: rgba(255,255,255,.2); overflow: hidden; }
.kk-clock .kkp-l .kkp-lp i { display: block; height: 100%; border-radius: 2px; background: #fff; }
.kk-clock .kkp-l.ny .kkp-lp i { background: linear-gradient(90deg, #FFD66B, #FF8FD8); }
@media (max-width: 700px) { .kk-clock .kkp-l { width: 100%; } }
`;
