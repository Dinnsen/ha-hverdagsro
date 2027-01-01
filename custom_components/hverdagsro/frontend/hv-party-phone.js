/* Hverdagsro – Selskab on the phone and the PC (0.90.x, the approved canvas "Selskab", prototype 5, Selskab5Telefon and
   Selskab5PC): the Selskab card on Hjem and the Party switch on Musik's record player.

   Hjem: the card follows the scene's colours. The step now with Præsentér, the scenes, the timeline (tap a step to see
   it), the chosen step with what is served, the music now, Stop and Godnat. On a wide screen it stands in two columns.
   Musik: "Party" on the record player's card switches party mode; in party mode the DJ desk stands where the record
   player is, and the rest of the card (volume, title, controls, tools) stays.

   Markup and CSS are ported from the prototype (sx-, ph-party). The model and the actions are hv-party.js's. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { SCN, UI, model, dishes, foodFor, imgUrl, dot, startT, partyName, sayKind, speaking, waitingT, deskHtml, errText } from "./hv-party.js";
import { litRooms } from "./hv-party-scene.js";

const T = (ctx, s, v) => ctx.t(s, v);
const pad = (n) => String(n).padStart(2, "0");
/* What the house looks like in each scene (the pill when no countdown runs) */
const DECO = { Middag: "Stearinlys i vinduerne", Hygge: "Stearinlys", Fest: "Diskokugle og lasere", Nytar: "Fyrværkeri", Jul: "Julelys" };
/* party_on in party.py: auto turns party mode on in these scenes */
const PARTY_ON = ["Fest", "Nytar"];
const AI_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8z"/><path d="M19 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg>`;
const IC = {
  candle: '<path d="M12 2.5c1.6 2 2.2 3.2 2.2 4.3A2.2 2.2 0 0 1 12 9a2.2 2.2 0 0 1-2.2-2.2c0-1.1.6-2.3 2.2-4.3z"/><path d="M9 11.5h6V21H9z"/>',
  sofa: '<path d="M5 11V8.5A2.5 2.5 0 0 1 7.5 6h9A2.5 2.5 0 0 1 19 8.5V11"/><path d="M3 12.5a2 2 0 0 1 4 0V15h10v-2.5a2 2 0 0 1 4 0V18H3z"/><path d="M6 18v2M18 18v2"/>',
  disco: '<path d="M12 2v3"/><circle cx="12" cy="13" r="7.5"/><path d="M4.8 10.5h14.4M4.8 15.5h14.4M12 5.5c-2.6 2.6-2.6 12.4 0 15M12 5.5c2.6 2.6 2.6 12.4 0 15"/>',
  fw: '<path d="M12 12V3M12 12l6.4-6.4M12 12h9M12 12l6.4 6.4M12 12v9M12 12l-6.4 6.4M12 12H3M12 12L5.6 5.6"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>',
  tree: '<path d="M12 2.5l6 8.5h-3.2l4.2 6H5l4.2-6H6z"/><path d="M12 17v4"/>',
};
const SC_IC = { Middag: "candle", Hygge: "sofa", Fest: "disco", Nytar: "fw", Jul: "tree" };
const ic = (k, n = 17) => `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k] || IC.sofa}</svg>`;
const SV = {
  pause: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>',
  play: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 5l12 7-12 7z" fill="currentColor"/></svg>',
  next: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 5l9 7-9 7z" fill="currentColor"/><path d="M18 5v14"/></svg>',
  note: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  vol: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg>',
  stop: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>',
  moon: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
};
const sc = (k) => SCN[k] || SCN.Hygge;
const abc = (k) => `--a:${sc(k).c1};--b:${sc(k).c2}`;

/* the party's speakers: the first that Home Assistant knows plays the music */
const players = (ctx, M) => (M?.P.music || []).filter((id) => ctx.hass?.states[id]);
function picOf(ctx, id) {
  const a = ctx.hass?.states?.[id]?.attributes || {};
  const p = a.entity_picture_local || a.entity_picture;
  if (!p || typeof p !== "string") return "";
  return p.startsWith("/") && typeof ctx.hass.hassUrl === "function" ? ctx.hass.hassUrl(p) : p;
}
/* "om 1 t 5 min", "om 12 min", "om lidt" */
function inText(ctx, ms) {
  const m = Math.max(0, ms / 60000);
  if (m >= 60) return T(ctx, "om {h} t {m} min", { h: Math.floor(m / 60), m: Math.floor(m % 60) });
  if (m >= 1) return T(ctx, "om {m} min", { m: Math.floor(m) });
  return T(ctx, "om lidt");
}
/* The pill by the name: New Year's time to midnight, else what the house looks like */
function pill(ctx, M) {
  if (M.ny && M.iso) {
    const left = new Date(`${M.iso}T00:00:00`).getTime() + 864e5 - Date.now(), s = Math.floor(left / 1000);
    if (left > 0) {
      if (s <= 60) return T(ctx, "Om {s} s", { s: Math.max(1, s) });
      if (s >= 3600) return T(ctx, "Om {h} t {m} min", { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60) });
      return T(ctx, "Om {m} min {s} s", { m: Math.floor(s / 60), s: s % 60 });
    }
  }
  return T(ctx, DECO[M.scene] || DECO.Hygge);
}
/* The scenes to choose: Middag, Hygge, Fest and the holiday of the party, and any other a step uses */
function sceneKeys(M) {
  const keys = ["Middag", "Hygge", "Fest", ["jul", "julefrokost"].includes(M.kind) ? "Jul" : "Nytar"];
  for (const s of M.steps) if (SCN[s.scene] && !keys.includes(s.scene)) keys.push(s.scene);
  return keys;
}
/* "Hyggelys i stue og køkken · Chiller": the scene's light and its playlist */
function sceneInfo(ctx, M) {
  const c = M.P.scenes?.[M.scene] || {};
  const light = c.look ? T(ctx, "{n} rum tændt", { n: litRooms(ctx, c.look) }) : c.scene ? ctx.name(c.scene) : "";
  return [light, c.name || ""].filter(Boolean).join(" · ");
}
const selOf = (M) => M.steps.find((s) => s.id === UI.sel) || M.step || M.steps[0];
function stateText(ctx, M, s) {
  const i = M.steps.indexOf(s);
  if (i === M.idx) return T(ctx, "Nu");
  if (i < M.idx) return T(ctx, "Har været");
  if (i === M.idx + 1) return `${T(ctx, "Næste")} · ${inText(ctx, s.at - Date.now())}`;
  return T(ctx, "Senere");
}
/* ✦ for a step: what the AI says at it (its first dish for a step with food) */
function sayAttrs(M, s) {
  const k = sayKind(M, s), d = k === "ret" ? dishes(M, s)[0] : null;
  return `data-act="py-say" data-k="${esc(k)}"${d && M.steps.indexOf(s) !== M.idx ? ` data-dish="${esc(d.id)}"` : ""}`;
}

/* ---------------------------------------------------------------- Hjem: the Selskab card */
export function homeCard(ctx) {
  const M = model(ctx);
  if (!M) return null;
  const t = (s, v) => T(ctx, s, v);
  const name = partyName(T, ctx, M);
  const scene = M.live ? M.scene || M.step?.scene : M.steps[0]?.scene;
  const S = sc(scene);
  const top = `<div class="sx-eb"><span class="dot"></span>${esc(M.live ? t("Selskab · siden {t}", { t: dot(M.P.start || M.steps[0]?.t) }) : t("I dag · Selskab"))}</div>
  <div class="sx-tt"><h3>${esc(name)}</h3>${M.live ? `<span class="sx-pill">${esc(pill(ctx, M))}</span>` : ""}</div>`;
  if (!M.live) {
    const first = M.steps[0];
    return `<section class="card s12 sx-card py-sx" style="--c1:${S.c1};--c2:${S.c2}" aria-label="${esc(t("Selskab"))}"><div class="sx-a">${top}
  <div class="sx-nowln"><small>${esc(t("Starter kl. {t}", { t: dot(startT(M)) }))}${M.P.auto ? ` · ${esc(t("af sig selv"))}` : ""}</small><b>${esc(first?.title || "")}</b>${first?.line ? `<span>${esc(first.line)}</span>` : ""}</div></div>
  <div class="sx-b">${steps(ctx, M)}<div class="sx-acts"><button class="night" data-act="py-start" data-plan="${esc(M.p.id)}" data-blk="${esc(M.b.id)}">${svg("play")}${esc(t("Start nu"))}</button><button data-go="planer:${esc(M.p.id)}">${svg("note")}${esc(t("Planen"))}</button></div></div></section>`;
  }
  // 0.92.0: started, but the first step starts later
  const wt = waitingT(M), s = wt ? M.steps[0] : M.step;
  const now = s
    ? `<div class="sx-nowln"><small>${wt ? esc(t("Første punkt kl. {t}", { t: wt })) : `${esc(t("Nu"))} · ${esc(dot(s.t))}`}</small><b>${esc(s.title)}</b><button class="ai-pill" ${sayAttrs(M, s)}>${AI_SVG}${esc(t("Præsentér"))}</button>${s.line ? `<span>${esc(s.line)}</span>` : ""}
    ${M.ps.manual ? `<button class="sx-follow" data-act="py-step" data-id="">${esc(t("Følg tidsplanen igen"))}</button>` : ""}</div>`
    : "";
  const info = sceneInfo(ctx, M);
  const scenes = `<div class="sx-lbl"><b>${esc(t("Scene"))}</b>${info ? `<span>${esc(info)}</span>` : ""}</div>
  <div class="sx-scenes">${sceneKeys(M).map((k) => `<button class="sx-sc${M.scene === k ? " on" : ""}" style="${abc(k)}" aria-pressed="${M.scene === k}" data-act="py-scene" data-v="${k}"><span class="ic">${ic(SC_IC[k])}</span><span>${esc(t(sc(k).n))}</span></button>`).join("")}</div>`;
  const gnOn = s && ((s.check && UI.notYet !== s.id) || M.ps.godnat);
  const godnat = gnOn
    ? `<div class="py-gn sx-gn"><span>${svg("moon")}</span><div><b>${esc(t("Godnat-tjek"))}</b><small>${esc(t("Musikken stopper, og selskabet slutter"))}</small></div><button class="py-btn" data-act="py-stop" data-sleep="1">${esc(t("Godnat"))}</button><button class="py-btn ghost" ${M.ps.godnat ? 'data-act="py-gnno"' : `data-act="py-notyet" data-id="${esc(s.id)}"`}>${esc(t("Ikke endnu"))}</button></div>`
    : "";
  return `<section class="card s12 sx-card py-sx${M.ny ? " ny5" : ""}" style="--c1:${S.c1};--c2:${S.c2}" aria-label="${esc(t("Selskab"))}"><div class="sx-a">${top}${now}${speaking(ctx)}${scenes}</div>
  <div class="sx-b">${godnat}${steps(ctx, M)}${selPanel(ctx, M)}${playing(ctx, M)}
  <div class="sx-acts"><button data-act="py-stop">${SV.stop}${esc(t("Stop"))}</button><button class="night" data-act="py-godnat">${SV.moon}${esc(t("Godnat"))}</button></div></div></section>`;
}
/* the timeline: tap a step to see it; ✦ says something about it now */
function steps(ctx, M) {
  const sel = selOf(M);
  return `<div class="sx-steps">${M.steps
    .map((s, i) => {
      const cls = (i === M.idx && M.live ? " now" : i < M.idx && M.live ? " done" : "") + (s === sel && M.live ? " sel" : "") + (s.say ? " aiauto" : "");
      const pick = M.live ? `data-act="py-sel" data-id="${esc(s.id)}"` : `data-act="py-sxp" data-id="${esc(s.id)}"`;
      return `<div class="sx-step${cls}"><button class="sx-stp" ${pick} aria-pressed="${s === sel}"><em class="num">${esc(dot(s.t))}</em><i></i><span>${esc(s.title)}</span><u style="${abc(s.scene)}">${esc(T(ctx, sc(s.scene).n))}</u></button>${
        M.live ? `<button class="ai-b" ${sayAttrs(M, s)} aria-label="${esc(T(ctx, "Præsentér med AI: {n}", { n: s.title }))}">${AI_SVG}</button>` : ""
      }</div>`;
    })
    .join("")}</div>`;
}
/* the step chosen in the timeline (the one now until another is tapped), with what is served */
function selPanel(ctx, M) {
  const s = selOf(M);
  if (!s) return "";
  const t = (x, v) => T(ctx, x, v);
  const here = M.steps.indexOf(s) === M.idx;
  const { list, kind } = foodFor(M, s);
  const head = kind === "own" ? (here ? t("Serveres nu") : t("Serveres")) : kind === "later" ? t("Senere i aften") : t("Menuen i aften");
  const food = list.length
    ? `<h4>${esc(head)}</h4><div class="pps-d">${list
        .map((d) => `<div class="ppd"><span class="ppd-i"><img src="${esc(imgUrl(ctx, d))}" alt="" loading="lazy"></span><span class="ppd-t"><small>${esc(t(d.course))}</small><b>${esc(d.name)}</b>${d.desc ? `<em>${esc(d.desc)}</em>` : ""}</span><button class="ai-b" data-act="py-say" data-k="ret" data-dish="${esc(d.id)}" aria-label="${esc(t("Præsentér med AI: {n}", { n: d.name }))}">${AI_SVG}</button></div>`)
        .join("")}</div>`
    : "";
  // Præsentér for the step now is at the top of the card already
  return `<div class="sx-sel" style="${abc(s.scene)}"><div class="pps-h"><em class="num">${esc(dot(s.t))}</em><div class="pps-t"><small>${esc(stateText(ctx, M, s))}</small><b>${esc(s.title)}</b>${s.line ? `<span>${esc(s.line)}</span>` : ""}</div>
  <span class="stl-sc" style="${abc(s.scene)}">${esc(t(sc(s.scene).n))}</span>${here ? "" : `<button class="ai-pill dark" ${sayAttrs(M, s)}>${AI_SVG}${esc(t("Præsentér"))}</button>`}</div>
  ${here ? "" : `<div class="pps-acts"><button class="pps-go" data-act="py-step" data-id="${esc(s.id)}">${esc(t("Start nu"))}</button><button class="pps-bk" data-act="py-sxback">${esc(t("Tilbage til nu"))}</button></div>`}
  ${food}</div>`;
}
/* the music now: the title, the playlist and the rooms, pause and next, and the volume */
function playing(ctx, M) {
  const ids = players(ctx, M);
  if (!ids.length) return "";
  const id = ids[0], st = ctx.hass.states[id], a = st.attributes || {};
  const play = st.state === "playing";
  const c = M.P.scenes?.[M.scene] || {};
  const rooms = ids.slice(0, 3).map((x) => ctx.name(x)).join(" + ");
  const sub = M.step?.pause ? T(ctx, "Musikken holder pause") : [play ? c.name || a.media_artist || "" : T(ctx, "På pause"), rooms].filter(Boolean).join(" · ");
  const pic = picOf(ctx, id);
  const vol = a.volume_level != null ? Math.round(a.volume_level * 100) : null;
  return `<div class="sx-np"><span class="sx-cov">${pic ? `<img src="${esc(pic)}" alt="">` : SV.note}</span><span><b>${esc(a.media_title || "–")}</b><small>${esc(sub)}</small></span>
    <span class="sx-pp"><button class="main" data-act="py-media" data-id="${esc(id)}" data-s="media_play_pause" aria-label="${esc(T(ctx, "Afspil eller pause"))}">${play ? SV.pause : SV.play}</button><button data-act="py-media" data-id="${esc(id)}" data-s="media_next_track" aria-label="${esc(T(ctx, "Næste nummer"))}">${SV.next}</button></span></div>
  ${vol != null ? `<label class="sx-vol">${SV.vol}<input class="sx-range" type="range" min="0" max="100" value="${vol}" data-in="py-vol" data-id="${esc(id)}" aria-label="${esc(T(ctx, "Lydstyrke"))}" style="--v:${vol}%"><span class="num">${vol}</span></label>` : ""}`;
}

/* ---------------------------------------------------------------- Musik: the Party switch on the record player */
/* party mode as Home Assistant has it (party.py party_on: on, or auto in Fest and Nytår while a party runs) */
export const deskOn = (ctx) => !!ctx.data?.party?.party;
/* The player's card (hv-music.js playerCard or idleCard) with "Party" in its corner, and in party mode the DJ desk
   where the record player is. */
export function musicCard(ctx, lead, html) {
  if (!ctx.on("lists") || !html || !html.startsWith('<section class="dk-card')) return html;
  const ps = ctx.data?.party || {}, on = deskOn(ctx);
  const label = on ? (ps.mode === "auto" ? T(ctx, "Party · auto") : T(ctx, "Party til")) : T(ctx, "Party");
  const btn = `<button class="ph-party${on ? " on" : ""}" data-act="py-phparty" aria-pressed="${on}">${svg("disco")}<span>${esc(label)}</span></button>`;
  const end = html.indexOf(">");
  let out = `<section class="dk-card py-phc${on ? " sx-party" : ""}${html.slice('<section class="dk-card'.length, end + 1)}${btn}${html.slice(end + 1)}`;
  if (on) out = out.replace('<div class="dk-stage">', `<div class="dk-stage"><div class="py-phdesk">${deskHtml(ctx, lead, "phone")}</div>`);
  return out;
}

/* ---------------------------------------------------------------- actions */
async function set(ctx, p, ok = "") {
  try {
    await ctx.ws("party/set", p);
    if (ok) ctx.toast(ok);
  } catch (e) {
    ctx.toast(T(ctx, "Det lykkedes ikke: {e}", { e: errText(ctx, e) }));
  }
}
export const acts = {
  /* Party on Musik: on ↔ off. Auto is kept where it gives the same (a party in Fest or Nytår, or none). */
  "py-phparty": (el, ev, ctx) => {
    const ps = ctx.data?.party || {};
    const want = !deskOn(ctx);
    const auto = !!(ps.active && PARTY_ON.includes(ps.scene));
    const mode = auto === want ? "auto" : want ? "on" : "off";
    return set(ctx, { mode }, T(ctx, want ? "Party mode er slået til" : "Party mode er slået fra"));
  },
  "py-sxback": (el, ev, ctx) => {
    UI.sel = null;
    ctx.render(true);
  },
  /* before the start: a tap shows the step's line in the card */
  "py-sxp": (el, ev, ctx) => {
    UI.sel = UI.sel === el.dataset.id ? null : el.dataset.id;
    ctx.render(true);
  },
  "py-godnat": (el, ev, ctx) => set(ctx, { godnat: true }),
  "py-gnno": (el, ev, ctx) => set(ctx, { godnat: false }),
};
export const inputs = {};

export const en = {
  "Første punkt kl. {t}": "First step at {t}",
  "Stearinlys i vinduerne": "Candles in the windows",
  "Stearinlys": "Candles",
  "Diskokugle og lasere": "Disco ball and lasers",
  "Fyrværkeri": "Fireworks",
  "Julelys": "Christmas lights",
  "Selskab · siden {t}": "Party · since {t}",
  "Om {s} s": "In {s} s",
  "Om {h} t {m} min": "In {h} h {m} min",
  "Om {m} min {s} s": "In {m} min {s} s",
  "om {h} t {m} min": "in {h} h {m} min",
  "om {m} min": "in {m} min",
  "om lidt": "shortly",
  "Nu": "Now",
  "Har været": "Has been",
  "Næste": "Next",
  "Senere": "Later",
  "Scene": "Scene",
  "Følg tidsplanen igen": "Follow the schedule again",
  "Præsentér med AI: {n}": "Present with AI: {n}",
  "Serveres nu": "Served now",
  "Menuen i aften": "Tonight's menu",
  "Senere i aften": "Later tonight",
  "Afspil eller pause": "Play or pause",
  "Næste nummer": "Next song",
  "På pause": "Paused",
  "Party": "Party",
  "Party til": "Party on",
  "Party · auto": "Party · auto",
  "Party mode er slået til": "Party mode is on",
  "Party mode er slået fra": "Party mode is off",
  "Stop": "Stop",
};

/* ---------------------------------------------------------------- styles (from the prototype) */
export const css = `
/* ------------------------------------------------ Hjem: the Selskab card (sx-, prototype 5) */
.sx-card { position: relative; overflow: clip; color: #fff; padding: 18px; background: linear-gradient(150deg, var(--c1), var(--c2)); border-radius: 24px; box-shadow: 0 14px 34px color-mix(in srgb, var(--c2) 35%, transparent); display: flex; flex-direction: column; gap: 0; font-family: var(--font-body); }
.sx-card::after { content: ""; position: absolute; width: 190px; height: 190px; right: -70px; top: -90px; border-radius: 50%; background: rgba(255,255,255,.14); pointer-events: none; }
.sx-card > * { position: relative; z-index: 1; }
.sx-card .sx-a, .sx-card .sx-b { display: flex; flex-direction: column; min-width: 0; }
.sx-eb { display: flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; opacity: .9; }
.sx-eb .dot { width: 8px; height: 8px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 4px rgba(255,255,255,.25); }
.sx-tt { display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; margin: 6px 0 12px; }
.sx-tt h3 { margin: 0; min-width: 0; font-family: var(--font-display); font-size: 34px; font-weight: 800; letter-spacing: -1px; line-height: 1; overflow-wrap: anywhere; }
.sx-pill { display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 10px; border-radius: 13px; font-size: 12px; font-weight: 800; background: rgba(255,255,255,.2); white-space: nowrap; }
.sx-nowln { display: flex; flex-direction: column; gap: 2px; margin: 0 0 14px; padding: 12px 14px; border-radius: 16px; background: rgba(0,0,0,.16); }
.sx-nowln small { font-size: 11.5px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; opacity: .85; }
.sx-nowln b { font-family: var(--font-display); font-size: 20px; font-weight: 800; letter-spacing: -.4px; line-height: 1.15; }
.sx-nowln > span { font-size: 13.5px; line-height: 1.4; opacity: .92; }
.sx-follow { align-self: flex-start; margin-top: 8px; height: 32px; padding: 0 12px; border: 0; border-radius: 11px; font: 800 12.5px var(--font-body); color: #fff; background: rgba(255,255,255,.18); cursor: pointer; }
.sx-lbl { display: flex; align-items: baseline; gap: 8px; margin: 0 2px 7px; min-width: 0; }
.sx-lbl b { font-size: 11.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
.sx-lbl span { font-size: 12px; font-weight: 600; opacity: .88; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sx-scenes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; padding: 5px; border-radius: 18px; background: rgba(0,0,0,.18); }
.sx-sc { border: 0; border-radius: 14px; min-height: 70px; padding: 6px 2px; background: transparent; color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font: 800 12.5px var(--font-body); cursor: pointer; }
.sx-sc .ic { width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center; color: #fff; background: linear-gradient(150deg, var(--a), var(--b)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.4), 0 3px 8px rgba(0,0,0,.18); }
.sx-sc.on { background: #fff; color: var(--c2); box-shadow: 0 6px 16px rgba(0,0,0,.2); }
.sx-steps { display: flex; flex-direction: column; gap: 0; margin-top: 12px; padding: 8px 10px; border-radius: 16px; background: rgba(0,0,0,.2); }
.sx-step { display: flex; align-items: center; gap: 6px; border-radius: 10px; }
.sx-stp { flex: 1; min-width: 0; display: grid; grid-template-columns: 44px 18px minmax(0, 1fr) auto; align-items: center; gap: 8px; min-height: 36px; border: 0; background: none; color: #fff; font: 700 13px var(--font-body); text-align: left; cursor: pointer; padding: 0 2px; border-radius: 10px; }
.sx-stp em { font-style: normal; font-weight: 800; font-variant-numeric: tabular-nums; opacity: .85; }
.sx-stp i { width: 10px; height: 10px; border-radius: 50%; margin: 0 auto; border: 2px solid rgba(255,255,255,.7); }
.sx-stp span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sx-stp u { text-decoration: none; font-size: 10.5px; font-weight: 800; padding: 3px 7px; border-radius: 8px; background: linear-gradient(135deg, var(--a), var(--b)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.3); }
.sx-step.done { opacity: .62; }
.sx-step.done .sx-stp i { background: #fff; border-color: #fff; }
.sx-step.now { font-weight: 800; }
.sx-step.now .sx-stp { background: rgba(255,255,255,.14); }
.sx-step.now .sx-stp i { background: #F2B01E; border-color: #F2B01E; box-shadow: 0 0 0 4px rgba(242,176,30,.3); }
.sx-step.sel:not(.now) { background: rgba(255,255,255,.14); border-radius: 12px; }
.sx-card .sx-step .ai-b { width: 30px; height: 30px; border-radius: 9px; opacity: .75; }
.sx-card .sx-step.aiauto .ai-b { opacity: 1; color: #FFE7A8; }
.sx-card .ai-b { flex: none; width: 34px; height: 34px; border: 0; border-radius: 11px; display: grid; place-items: center; cursor: pointer; color: #fff; background: linear-gradient(135deg, rgba(255,255,255,.22), rgba(255,255,255,.08)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.28); }
.sx-card .ai-pill { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; margin-top: 8px; height: 34px; padding: 0 12px; border: 0; border-radius: 11px; font: 800 12.5px var(--font-body); color: var(--c2, #6E4AFF); background: #fff; cursor: pointer; }
.sx-card .ai-pill.dark { margin: 0; align-self: center; height: 32px; padding: 0 10px; color: #16132B; background: linear-gradient(135deg, #FFE7A8, #FFB3E6); }
.sx-sel { margin-top: 10px; padding: 12px; border-radius: 18px; display: flex; flex-direction: column; gap: 8px; color: #fff; overflow: hidden; background: linear-gradient(160deg, color-mix(in srgb, var(--a) 26%, rgba(255,255,255,.05)), rgba(255,255,255,.04)); }
.sx-card .pps-h { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sx-card .pps-h > em { font-style: normal; font-family: var(--font-display); font-size: 19px; font-weight: 800; font-variant-numeric: tabular-nums; color: #fff; }
.sx-card .pps-t { flex: 1; min-width: 120px; }
.sx-card .pps-t small { display: block; font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #C8C2E6; }
.sx-card .pps-t b { display: block; font-family: var(--font-display); font-size: 17px; font-weight: 800; color: #fff; letter-spacing: -.3px; }
.sx-card .pps-t span { display: block; font-size: 12.5px; font-weight: 600; color: #C8C2E6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sx-sel .stl-sc { font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 8px; color: #fff; background: linear-gradient(135deg, var(--a), var(--b)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); }
.sx-card .pps-acts { display: flex; gap: 8px; }
.sx-card .pps-go, .sx-card .pps-bk { height: 34px; padding: 0 12px; border: 0; border-radius: 11px; font: 800 12.5px var(--font-body); cursor: pointer; }
.sx-card .pps-go { color: #16132B; background: #fff; }
.sx-card .pps-bk { color: #fff; background: rgba(255,255,255,.14); }
.sx-sel h4 { margin: 2px 0 0; font-size: 11.5px; font-weight: 900; letter-spacing: .08em; text-transform: uppercase; color: #C8C2E6; }
.sx-card .pps-d { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; align-content: start; }
.sx-card .ppd { position: relative; display: flex; flex-direction: column; border-radius: 16px; overflow: hidden; background: rgba(0,0,0,.22); box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
.sx-card .ppd-i { display: block; aspect-ratio: 4 / 3; background: #F3EEE6; overflow: hidden; }
.sx-card .ppd-i img { width: 100%; height: 100%; object-fit: cover; display: block; }
.sx-card .ppd-t { display: flex; flex-direction: column; gap: 1px; padding: 8px 10px 10px; }
.sx-card .ppd-t small { font-size: 10.5px; font-weight: 900; letter-spacing: .06em; text-transform: uppercase; color: #FFD66B; }
.sx-card .ppd-t b { font-size: 14px; font-weight: 800; color: #fff; line-height: 1.2; }
.sx-card .ppd-t em { font-style: normal; font-size: 11.5px; font-weight: 600; color: #C8C2E6; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.sx-card .ppd .ai-b { position: absolute; top: 8px; right: 8px; width: 32px; height: 32px; background: rgba(22,19,43,.7); color: #fff; }
.sx-np { display: grid; grid-template-columns: 52px minmax(0, 1fr) auto; align-items: center; gap: 12px; margin-top: 14px; padding: 10px; border-radius: 18px; background: rgba(255,255,255,.14); }
.sx-cov { width: 52px; height: 52px; border-radius: 12px; display: grid; place-items: center; overflow: hidden; background: linear-gradient(135deg, rgba(255,255,255,.4), rgba(255,255,255,.08)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); }
.sx-cov img { width: 100%; height: 100%; object-fit: cover; display: block; }
.sx-np b { display: block; font-size: 15px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sx-np small { display: block; font-size: 12.5px; opacity: .85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sx-pp { display: flex; gap: 6px; }
.sx-pp button { width: 38px; height: 38px; border-radius: 50%; border: 0; display: grid; place-items: center; color: #fff; background: rgba(255,255,255,.18); cursor: pointer; }
.sx-pp button.main { background: #fff; color: var(--c2); }
.sx-vol { display: flex; align-items: center; gap: 10px; margin-top: 10px; font-size: 12.5px; font-weight: 800; }
.sx-vol span { min-width: 22px; text-align: right; }
.sx-range { flex: 1; appearance: none; -webkit-appearance: none; height: 6px; border-radius: 3px; background: linear-gradient(90deg, #fff var(--v), rgba(255,255,255,.25) var(--v)); outline-offset: 6px; }
.sx-range::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 20px; height: 20px; border-radius: 50%; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.3); cursor: pointer; }
.sx-range::-moz-range-thumb { width: 20px; height: 20px; border: 0; border-radius: 50%; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.3); cursor: pointer; }
.sx-acts { display: grid; grid-template-columns: 1fr 1.4fr; gap: 8px; margin-top: 14px; }
.sx-acts button { height: 46px; border: 0; border-radius: 15px; font: 800 14.5px var(--font-body); display: flex; align-items: center; justify-content: center; gap: 7px; color: #fff; background: rgba(255,255,255,.18); cursor: pointer; }
.sx-acts button .ic { width: 17px; height: 17px; }
.sx-acts button.night { background: #14112A; color: #fff; }
.sx-card .py-speak { margin: 0 0 14px; }
.sx-gn { margin: 0 0 12px; }
/* New Year: a gold edge and slow bursts in the corner */
.sx-card.ny5 { box-shadow: inset 0 0 0 1.5px rgba(255,214,107,.6), 0 16px 40px rgba(242,176,30,.22); }
.sx-card.ny5::after { content: ""; position: absolute; right: -20px; top: -20px; width: 150px; height: 150px; border-radius: 0; pointer-events: none; background: conic-gradient(transparent 0 4%, rgba(255,214,107,.55) 4% 5%, transparent 5% 12%, rgba(255,143,216,.5) 12% 13%, transparent 13% 21%, rgba(255,214,107,.55) 21% 22%, transparent 22% 29%, rgba(127,227,255,.5) 29% 30%, transparent 30% 38%, rgba(255,214,107,.55) 38% 39%, transparent 39% 46%, rgba(255,143,216,.5) 46% 47%, transparent 47% 54%, rgba(255,214,107,.55) 54% 55%, transparent 55% 62%, rgba(127,227,255,.5) 62% 63%, transparent 63% 71%, rgba(255,214,107,.55) 71% 72%, transparent 72% 79%, rgba(255,143,216,.5) 79% 80%, transparent 80% 88%, rgba(255,214,107,.55) 88% 89%, transparent 89%); -webkit-mask: radial-gradient(circle, transparent 20%, #000 22%, #000 60%, transparent 70%); mask: radial-gradient(circle, transparent 20%, #000 22%, #000 60%, transparent 70%); opacity: .8; }
@keyframes sxBurst { 0% { transform: scale(.4) rotate(0); opacity: 0 } 25% { opacity: .9 } 100% { transform: scale(1.05) rotate(20deg); opacity: 0 } }
@media (prefers-reduced-motion: no-preference) { .sx-card.ny5::after { animation: sxBurst 3.6s ease-out infinite; } }
/* a wide screen: the evening on the left, the timeline and the step on the right */
@media (min-width: 900px) {
  .sx-card { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 0 22px; }
  .sx-card .sx-b > .sx-steps:first-child, .sx-card .sx-b > .sx-gn + .sx-steps { margin-top: 0; }
}

/* ------------------------------------------------ Musik: Party on the record player (ph-party) */
.dk-card.py-phc { position: relative; }
.ph-party { position: absolute; top: 14px; left: 14px; z-index: 20; display: inline-flex; align-items: center; gap: 7px; height: 40px; padding: 0 16px 0 12px; border: 1.5px solid rgba(255,255,255,.55); border-radius: 20px; font: 800 14px var(--font-body); color: #fff; background: rgba(17,14,32,.82); box-shadow: 0 4px 14px rgba(0,0,0,.35); cursor: pointer; }
.ph-party .ic { width: 18px; height: 18px; }
.ph-party.on { border-color: transparent; background: linear-gradient(135deg, #FF4FD8, #6E4AFF); box-shadow: 0 0 16px rgba(255,79,216,.55); }
.dk-card.sx-party { box-shadow: 0 0 0 1.5px rgba(255,79,216,.55), 0 10px 30px rgba(110,74,255,.25); }
.dk-card.sx-party .dk-stage { height: auto; aspect-ratio: auto; background: none; }
.dk-card.sx-party .dk-stage > .dk { display: none; }
.py-phdesk { margin-top: 34px; min-width: 0; }
`;
