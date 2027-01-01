/* Hverdagsro – Selskab's full-screen popup on the kitchen screen (0.91.0, the approved canvas "Selskab", prototype 5).
   Opened with Åbn on the Selskab card or the line under the date. One dark page over the whole screen:
     top     the scene's icon, the party's name, the step now and its scene, Præsentér, the New Year countdown, the
             guest wifi's QR code and ×
     left    Aftenen: every step with its time, a dot on a line, its scene and ✦; the step now is lit. Under it the step
             chosen in Aftenen with its dishes (or the whole menu)
     right   the DJ desk (deskHtml(ctx, id, "pop"), drawn by the desk's own module), the playlist with Spotify search,
             and the scenes
   The markup and styles are the prototype's (.spp); its pp- classes are spp- here, because Planlægger's Selskab block
   has pp- classes of its own. No filter or backdrop-filter on large layers. CSS and texts are exported and
   joined in hv-party-mod.js. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { own } from "./hv-text.js";
import { model, dishes, foodFor, imgUrl, SCN, SCENES, UI, dot, startT, partyName, sayKind, countdown, wifiUrl, deskHtml, speakNow, waitingT } from "./hv-party.js";
import { logHtml, hasLog, hhmm } from "./hv-party-log.js";
import { kitchenQueue } from "./hv-music.js";

/* The prototype's AI star (✦). */
const AI = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8z"/><path d="M19 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg>`;
const pad = (n) => String(n).padStart(2, "0");
const scn = (name) => SCN[name] || SCN.Hygge;
const scStyle = (name) => `--a:${scn(name).c1};--b:${scn(name).c2}`;
/* The party's speaker (the first of its speakers that Home Assistant has). */
const player = (ctx, M) => (M?.P.music || []).find((id) => ctx.hass?.states[id]) || null;

/* "om 2 t 30 min", "om 25 min", "om lidt" */
function inText(ctx, at) {
  const m = (at - Date.now()) / 60000;
  if (m >= 60) return ctx.t("om {h} t {m} min", { h: Math.floor(m / 60), m: Math.floor(m % 60) });
  return m >= 1 ? ctx.t("om {m} min", { m: Math.floor(m) }) : ctx.t("om lidt");
}
const cdText = (left) => {
  const s = Math.max(0, Math.floor(left / 1000));
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
};

/* ------------------------------------------------------------------ the parts */
/* 0.91.15: Styr selv (the party stays on its step and says nothing by itself) and, when held, Næste punkt */
function holdBtns(ctx, M) {
  const t = ctx.t, held = !!M.ps?.hold, nx = M.steps[M.idx + 1];
  return `<button class="ai-pill dark spp-hold${held ? " on" : ""}" data-act="py-hold" aria-pressed="${held}">${svg(held ? "pause" : "play")}${esc(t(held ? "Styrer selv" : "Styr selv"))}</button>${
    held && nx ? `<button class="ai-pill dark" data-act="py-step" data-id="${esc(nx.id)}">${svg("next")}${esc(t("Næste: {n}", { n: nx.title }))}</button>` : ""
  }`;
}
function head(ctx, M) {
  // 0.92.0: started, but waiting for the first step
  const wt = waitingT(M);
  const t = ctx.t, s = wt ? M.steps[0] : M.step, sc = scn(M.live ? M.scene || s?.scene : M.steps[0]?.scene);
  const since = dot(M.P.start || M.steps[0]?.t);
  // the prototype's pp-cd: the time to midnight while more than a minute is left (the kitchen shows the last minute)
  const cd0 = countdown(M), cd = cd0 && cd0.left > 60e3 ? cd0 : null;
  const wifi = M.P.wifi ? wifiUrl(ctx, M.P.wifi) : "";
  const now = M.live
    ? `<div class="spp-now"><small>${esc(wt ? t("Første punkt kl. {t}", { t: wt }) : t("Nu · {t}", { t: dot(s?.t) }))}</small><b>${esc(s?.title || "")}</b><span>${esc(t("Scene: {s}", { s: t(sc.n) }))}</span></div><button class="ai-pill dark" data-act="py-say" data-k="${esc(sayKind(M, s))}">${AI}${esc(t("Præsentér"))}</button>${holdBtns(ctx, M)}`
    : `<div class="spp-now"><small>${esc(t("Starter kl. {t}", { t: dot(startT(M)) }))}</small><b>${esc(M.steps[0]?.title || "")}</b><span>${esc(t("Scene: {s}", { s: t(sc.n) }))}</span></div><button class="ai-pill dark" data-act="py-start" data-plan="${esc(M.p.id)}" data-blk="${esc(M.b.id)}">${svg("play")}${esc(t("Start nu"))}</button>`;
  return `<header class="spp-h">
  <div class="spp-ic">${svg(M.live ? sc.ic : M.k.ic)}</div>
  <div class="spp-tt"><small>${esc(M.live ? t("Selskab · siden {t}", { t: since }) : t("Selskab i dag"))}</small><h2>${esc(partyName((c, s) => t(s), ctx, M))}</h2></div>
  ${now}
  ${cd ? `<div class="spp-cd" data-spp-cd="${cd.to.getTime()}"><small>${esc(t("Til {y}", { y: cd.year }))}</small><b class="num">${cdText(cd.left)}</b></div>` : ""}
  ${menuStrip(ctx, M)}
  ${wifi ? `<button class="spp-wq" data-act="py-wifi" aria-pressed="${!!UI.wifi}" aria-label="${esc(t("Gæste-wifi"))}"><span class="spp-qr"><img src="${esc(wifi)}" alt=""></span><small>${t("Gæste-<br>wifi")}</small></button>` : ""}<button class="spp-x" data-close aria-label="${esc(t("Luk"))}">${svg("x")}</button>
</header>`;
}

/* 0.91.8: the menu in the top next to the guest wifi, as small pictures; a tap shows the whole menu */
function menuStrip(ctx, M) {
  const menu = M.P.menu || [];
  if (!menu.length) return "";
  const pics = menu.slice(0, 4).map((d) => `<i><img src="${esc(imgUrl(ctx, d))}" alt=""></i>`).join("");
  const more = menu.length > 4 ? `<em>+${menu.length - 4}</em>` : "";
  return `<button class="spp-mn" data-act="spp-menu" aria-pressed="${!!UI.menu}" aria-label="${esc(ctx.t("Menuen"))}"><span class="spp-mp">${pics}${more}</span><small>${esc(ctx.t("Menu"))}</small></button>`;
}
function menuBig(ctx, M) {
  if (!UI.menu || !(M.P.menu || []).length) return "";
  const now = new Set((M.live && M.step ? M.step.courses : []) || []);
  const rows = M.P.menu
    .map((d) => `<div class="spp-md${now.has(d.course) ? " now" : ""}"><i><img src="${esc(imgUrl(ctx, d))}" alt=""></i><span><small>${esc(ctx.t(d.course))}</small><b>${esc(d.name)}</b>${d.desc ? `<em>${esc(d.desc)}</em>` : ""}</span></div>`)
    .join("");
  return `<button class="spp-mbig" data-act="spp-menu" aria-label="${esc(ctx.t("Luk"))}"><b class="spp-mh">${esc(ctx.t("Menuen"))}</b>${rows}</button>`;
}

function evening(ctx, M, sel) {
  const t = ctx.t;
  const rows = M.steps.map((s, i) => {
    const cls = (i === M.idx ? " now" : i < M.idx ? " done" : "") + (s.say ? " aiauto" : "") + (s === sel ? " sel" : "");
    const sc = scn(s.scene);
    return `<div class="stl-r${cls}" data-sid="${esc(s.id)}"><button class="stl-b" data-act="py-sel" data-id="${esc(i === M.idx && s === sel ? "" : s.id)}" aria-pressed="${s === sel}"><em>${esc(dot(s.t))}</em><span class="stl-dot"></span><span class="stl-t"><b>${esc(s.title)}</b><small>${esc(s.line || "")}</small></span><span class="stl-sc" style="${scStyle(s.scene)}">${esc(t(sc.n))}</span></button>${M.live ? `<button class="ai-b" data-act="py-say" data-k="${esc(sayKind(M, s))}" aria-label="${esc(t("Præsentér {n}", { n: s.title }))}">${AI}</button>` : ""}</div>`;
  });
  return `<section class="spp-box spp-tl"><h3>${esc(t("Aftenen"))}</h3><div class="stl">${rows.join("")}</div></section>`;
}

function chosen(ctx, M, sel) {
  const t = ctx.t;
  if (!sel) return "";
  const i = M.steps.indexOf(sel), here = i === M.idx;
  const state = here ? t("Nu") : i < M.idx ? t("Har været") : i === M.idx + 1 ? t("Næste · {n}", { n: inText(ctx, sel.at) }) : t("Senere");
  const { list, kind } = foodFor(M, sel);
  const menuH = kind === "own" ? (here ? t("Serveres nu") : t("Serveres")) : kind === "later" ? t("Senere i aften") : t("Menuen i aften");
  const acts = M.live && !here
    ? `<div class="pps-acts"><button class="pps-go" data-act="py-step" data-id="${esc(sel.id)}">${esc(t("Start nu"))}</button><button class="pps-bk" data-act="py-sel" data-id="">${esc(t("Tilbage til nu"))}</button></div>`
    : "";
  const dish = (d) => `<div class="ppd"><span class="ppd-i"><img src="${esc(imgUrl(ctx, d))}" alt="" loading="lazy"></span><span class="ppd-t"><small>${esc(t(d.course))}</small><b>${esc(d.name)}</b>${d.desc ? `<em>${esc(d.desc)}</em>` : ""}</span>${M.live ? `<button class="ai-b" data-act="py-say" data-k="ret" data-dish="${esc(d.id)}" aria-label="${esc(t("Præsentér {n}", { n: d.name }))}">${AI}</button>` : ""}</div>`;
  return `<section class="spp-box spp-sel" style="${scStyle(sel.scene)}"><div class="pps-h"><em class="num">${esc(dot(sel.t))}</em><div class="pps-t"><small>${esc(state)}</small><b>${esc(sel.title)}</b>${sel.line ? `<span>${esc(sel.line)}</span>` : ""}</div>
<span class="stl-sc" style="${scStyle(sel.scene)}">${esc(t(scn(sel.scene).n))}</span>${M.live ? `<button class="ai-pill dark" data-act="py-say" data-k="${esc(sayKind(M, sel))}">${AI}${esc(t("Præsentér"))}</button>` : ""}</div>
${acts}${list.length ? `<h4>${esc(menuH)}</h4><div class="pps-d">${list.map(dish).join("")}</div>` : ""}</section>`;
}

/* The playlist: the next songs in the speaker's queue (hv-music.js), or what a Spotify search found. */
export const Q = { q: "", hits: [], at: 0 };
function playlist(ctx, M) {
  const t = ctx.t, id = player(ctx, M);
  const name = (M.P.scenes?.[M.scene] || {}).name || "";
  let body = "";
  if (Q.q.trim().length >= 2) {
    body = Q.hits.length
      ? Q.hits.map((h, i) => `<div class="q-r q-hit">${h.image ? `<img class="q-c" src="${esc(h.image)}" alt="" loading="lazy">` : `<span class="q-c q-cx">${svg("music")}</span>`}<span class="q-t"><b>${esc(h.name)}</b><small>${esc(h.sub || "")}</small></span><button data-act="spp-add" data-i="${i}" data-v="next">${esc(t("Næste"))}</button><button data-act="spp-add" data-i="${i}" data-v="add">${esc(t("Bagerst"))}</button></div>`).join("")
      : Date.now() - Q.at > 1500 ? `<p class="q-none">${esc(t("Ingen sange fundet"))}</p>` : "";
  } else if (id) {
    let q = [];
    try {
      q = kitchenQueue(ctx, id);
    } catch (e) {
      q = [];
    }
    const L = `data-lead="${esc(id)}"`;
    body = q === null
      ? `<p class="q-none">${esc(t("Henter køen …"))}</p>`
      : q.length
        ? q.map((x, i) => `<button class="q-r" ${x.sonos && x.pos != null ? `data-act="mu-qplay" data-id="${x.pos}"` : 'data-act="mu-next"'} ${L}><span class="q-n num">${i + 1}</span><span class="q-c">${x.cover}</span><span class="q-t"><b>${esc(x.title)}</b><small>${esc(x.artist)}</small></span></button>`).join("")
        : `<p class="q-none">${esc(t("Køen er tom."))}</p>`;
  }
  return `<section class="spp-box spp-q">
    <div class="q-h"><h3>${esc(t("Playliste"))}${name ? ` <small>${esc(name)}</small>` : ""}</h3><label class="q-s">${svg("search")}<input type="search" placeholder="${esc(t("Søg på Spotify"))}" aria-label="${esc(t("Søg på Spotify"))}" value="${esc(Q.q)}" data-in="spp-q" enterkeyhint="search"></label></div>
    <div class="q-list">${body}</div>
  </section>`;
}

/* Middag, Hygge and Fest, the party's holiday (Nytår, Jul), and any other scene its steps use. */
function sceneKeys(M) {
  const want = new Set(["Middag", "Hygge", "Fest", M.ny ? "Nytar" : /^jul/.test(M.kind || "") ? "Jul" : "", M.scene, ...M.steps.map((s) => s.scene)]);
  return SCENES.filter((k) => want.has(k));
}
function scenes(ctx, M) {
  const t = ctx.t;
  return `<div class="spp-scenes"><span class="spp-sl">${esc(t("Scene"))}</span>${sceneKeys(M).map((k) => `<button class="spp-sc${M.scene === k ? " on" : ""}" style="${scStyle(k)}" aria-pressed="${M.scene === k}" data-act="py-scene" data-v="${k}"><span class="ic">${svg(SCN[k].ic)}</span>${esc(t(SCN[k].n))}</button>`).join("")}</div>`;
}

/* What the AI says now: the banner over the bottom of the page. 0.92.0: while the speech is being made (prep) it says
   so with Stop; a speech that could not be said says why, with Luk. */
function speaking(ctx) {
  const sp = speakNow(ctx);
  if (!sp) return "";
  const t = ctx.t, w = `<span class="ais-w"><i></i><i></i><i></i><i></i><i></i></span>`;
  if (sp.phase === "prep") return `<div class="ais prep" role="status">${w}<span class="ais-t"><b>${esc(sp.who || t("Præsentér"))}</b><small>${esc(t("Laver talen …"))}</small></span><button data-act="py-hush">${esc(t("Stop"))}</button></div>`;
  if (sp.phase === "fail") return `<div class="ais fail" role="status"><span class="ais-x">${svg("mute")}</span><span class="ais-t"><b>${esc(t("Talen kunne ikke siges"))}</b>${sp.whyText ? `<small>${esc(t(sp.whyText))}</small>` : ""}</span><button data-act="py-spx">${esc(t("Luk"))}</button></div>`;
  return `<div class="ais" role="status">${w}<span class="ais-t"><b>${esc(sp.who || t("Præsentér"))}</b><small>${esc(sp.text)}</small></span><button class="ais-again" data-act="py-again">${esc(t("Ny tekst"))}</button><button data-act="py-hush">${esc(t("Stop"))}</button></div>`;
}

/* 0.92.0: Aftenens log (hv-party-log.js), a small button under the scenes */
const logBtn = (ctx) => (hasLog(ctx.data?.party?.log) ? `<div class="spp-lg"><button class="spp-logb" data-act="spp-log" data-v="1">${svg("list")}${esc(ctx.t("Aftenens log"))}</button></div>` : "");

/* 0.92.0: the party has ended while the popup is open: Tak for i aften, when it ended, Fortryd for a minute,
   Aftenens log and Luk. The popup closes by itself a minute after it first shows this (with the log open, a minute
   after the last touch). */
let END_WAIT = 60000;
export const _setEndWait = (ms) => (END_WAIT = ms);
const END = { at: 0, last: 0, t: 0, s: null, ctx: null, undo: false };
function endReset() {
  clearInterval(END.t);
  Object.assign(END, { at: 0, last: 0, t: 0 });
}
function endTick() {
  const s = END.s, ctx = END.ctx;
  if (!s?.el?.isConnected || !ctx || model(ctx)) return endReset();
  if (Date.now() >= END.last + END_WAIT) {
    endReset();
    UI.log = false;
    return s.close();
  }
  if (undoOn(ctx) !== END.undo) ctx.render(true); // Fortryd goes away after the minute
}
const undoOn = (ctx) => {
  const e = ctx.data?.party?.ended ? new Date(ctx.data.party.ended).getTime() : NaN;
  return !isNaN(e) && Date.now() - e < 60000;
};
function ended(ctx) {
  const t = ctx.t, ps = ctx.data?.party || {}, log = ps.log;
  if (!END.at) {
    END.at = END.last = Date.now();
    UI.log = UI.menu = UI.wifi = false; // the end view first, the log from there
    clearInterval(END.t);
    END.t = setInterval(endTick, 1000);
  }
  END.ctx = ctx;
  if (UI.log) return `<div class="spp spp-end on-log">${logHtml(ctx, log)}</div>`;
  const at = ps.ended ? new Date(ps.ended) : null;
  const why = [...(Array.isArray(log) ? log : [])].reverse().find((e) => e.k === "end")?.why;
  const WHY = { tail: "3 timer efter sidste punkt", time: "på sluttidspunktet", quiet: "musikken var slukket", hand: "i hånden", sleep: "Godnat" };
  const when = at && !isNaN(at) ? [t("Sluttede kl. {t}", { t: hhmm(ps.ended) }), WHY[why] ? t(WHY[why]) : ""].filter(Boolean).join(" · ") : "";
  const undo = (END.undo = undoOn(ctx));
  return `<div class="spp spp-end"><div class="spe">
  <span class="spe-ic">${svg("moon")}</span>
  <h2>${esc(t("Tak for i aften"))}</h2>${when ? `<p class="spe-t">${esc(when)}</p>` : ""}
  <div class="spe-b">${undo ? `<button class="spe-undo" data-act="py-resume">${svg("undo")}${esc(t("Fortryd"))}</button>` : ""}${hasLog(log) ? `<button data-act="spp-log" data-v="1">${svg("list")}${esc(t("Aftenens log"))}</button>` : ""}<button data-close>${esc(t("Luk"))}</button></div>
</div></div>`;
}

/* ------------------------------------------------------------------ the page */
let LAST = "";
function body(ctx) {
  const M = model(ctx);
  if (!M) return ended(ctx);
  if (END.at) endReset(); // taken back (Fortryd)
  const sel = M.steps.find((s) => s.id === UI.sel) || M.step || M.steps[0];
  const sc = M.live ? scn(M.scene || M.step?.scene) : { c1: M.k.c1, c2: M.k.c2 };
  const id = player(ctx, M);
  const qr = UI.wifi && M.P.wifi ? `<button class="spp-big" data-act="py-wifi"><img src="${esc(wifiUrl(ctx, M.P.wifi))}" alt="${esc(ctx.t("Gæste-wifi"))}"><small>${esc(ctx.t("Scan for at komme på wifi"))}</small></button>` : "";
  // the step now stays in view in Aftenen (when the popup opens and when the evening moves on)
  const key = `${M.idx}`;
  if (key !== LAST) {
    LAST = key;
    setTimeout(() => keepNow(ctx), 0);
  }
  tickCd(ctx);
  return `<div class="spp${M.ny ? " ny" : ""}${M.live ? "" : " pre"}" style="--c1:${sc.c1};--c2:${sc.c2}">
${head(ctx, M)}
<div class="spp-body${UI.log ? " on-log" : ""}">${UI.log ? logHtml(ctx, ctx.data?.party?.log) : `
<div class="spp-left">${evening(ctx, M, sel)}${chosen(ctx, M, sel)}</div>
<div class="spp-right">${M.live ? `<div class="spp-dj">${deskHtml(ctx, id, "pop")}</div>` : ""}${playlist(ctx, M)}${M.live ? scenes(ctx, M) : ""}${logBtn(ctx)}</div>`}
</div>${qr}${menuBig(ctx, M)}${speaking(ctx)}</div>`;
}
export const popBody = (ctx) => own("party", body)(ctx);

function keepNow(ctx) {
  const list = ctx.root?.querySelector(".spp .stl"), row = list?.querySelector(".stl-r.now");
  if (!list || !row) return;
  list.scrollTop = Math.max(0, row.offsetTop - list.offsetTop - (list.clientHeight - row.offsetHeight) / 2);
}

/* The countdown in the top moves every second without drawing the page again. */
let CDT = 0;
function tickCd(ctx) {
  if (CDT) return;
  CDT = setInterval(() => {
    const els = ctx.root?.querySelectorAll("[data-spp-cd]") || [];
    if (!els.length) {
      clearInterval(CDT);
      CDT = 0;
      return;
    }
    for (const el of els) {
      const b = el.querySelector("b"), v = cdText(+el.dataset.sppCd - Date.now());
      if (b && b.textContent !== v) b.textContent = v;
    }
  }, 1000);
}

/* Opens the popup in the kitchen's wide popup (popWide): its own top, over the whole screen, and moving (the kitchen's
   other wide popups stand still). */
export function openPop(ctx, POP, title, sub) {
  UI.sel = null;
  UI.wifi = false;
  UI.log = false;
  endReset();
  Q.q = "";
  Q.hits = [];
  LAST = "";
  const s = POP(ctx, "selskab", "party", "#8B6CFF", title, sub, popBody);
  s?.el?.classList.remove("kl-still");
  s?.el?.classList.add("spp-sheet");
  END.s = s;
  END.ctx = ctx;
  // 0.92.0: a touch in the log of the end view keeps the popup open another minute
  const touch = () => {
    if (END.at && UI.log) END.last = Date.now();
  };
  for (const ev of ["pointerdown", "wheel", "keydown", "touchstart"]) s?.el?.addEventListener(ev, touch, { passive: true });
  return s;
}

/* ------------------------------------------------------------------ actions */
let searchT = 0;
export const acts = {
  /* 0.92.0: Aftenens log in the popup (data-v 1 opens, 0 goes back) */
  "spp-log": (el, ev, ctx) => {
    UI.log = el.dataset.v === "1";
    if (UI.log) UI.menu = UI.wifi = false;
    if (END.at) END.last = Date.now();
    ctx.render(true);
  },
  "spp-menu": (el, ev, ctx) => {
    UI.menu = !UI.menu;
    if (UI.menu) UI.wifi = false;
    ctx.render(true);
  },
  /* a song or list from the search: Næste (plays after this one) or Bagerst (at the end of the queue) */
  "spp-add": async (el, ev, ctx) => {
    const h = Q.hits[+el.dataset.i], M = model(ctx), id = player(ctx, M);
    if (!h) return;
    if (!id) return ctx.toast(ctx.t("Vælg højttalere til selskabet i planen"));
    const kind = h.uri.split(":")[1] || "track", p = ctx.platform(id);
    const data = { entity_id: id, enqueue: el.dataset.v === "next" ? "next" : "add" };
    if (p === "spotify" || p === "music_assistant") Object.assign(data, { media_content_id: h.uri, media_content_type: kind });
    else Object.assign(data, { media_content_id: `spotify://${h.account}/${h.uri}`, media_content_type: `spotify://${kind}` });
    if (await ctx.call("media_player", "play_media", data)) {
      ctx.toast(ctx.t(data.enqueue === "next" ? "{title} spiller som det næste" : "{title} er lagt i køen", { title: h.name }));
      Q.q = "";
      Q.hits = [];
      ctx.render(true);
    }
  },
};
export const inputs = {
  "spp-q": (el, ev, ctx) => {
    Q.q = el.value;
    Q.at = Date.now();
    clearTimeout(searchT);
    if (Q.q.trim().length < 2) {
      Q.hits = [];
      return ctx.render(true);
    }
    searchT = setTimeout(async () => {
      const q = Q.q.trim();
      try {
        const acc = ((await ctx.ws("spotify/accounts"))?.accounts || [])[0]?.id;
        if (!acc) return;
        const r = await ctx.ws("spotify/search", { account: acc, query: q });
        if (Q.q.trim() !== q) return;
        const all = [...(r?.tracks || []), ...(r?.playlists || []), ...(r?.albums || [])].filter((x) => x?.uri).slice(0, 8);
        Q.hits = all.map((x) => ({ uri: x.uri, name: x.name || x.title, sub: x.artist || x.owner || x.sub || "", image: x.image || x.images?.[0] || null, account: acc }));
        Q.at = Date.now();
        ctx.render(true);
      } catch (e) {
        /* no Spotify: nothing to show */
      }
    }, 400);
  },
};

/* ------------------------------------------------------------------ styles (the prototype's, .spp)
   The sizes are what the prototype shows (the step's title in the top and in the chosen step is small and lavender
   there, and its buttons have the page's 16 px text), not only what its rules say. */
export const css = `
/* the sheet over the whole kitchen screen; the kitchen's own top of the popup is not used */
.sheet-bg > .sheet.kk-sheet.spp-sheet { width: 100vw; height: 100vh; height: 100dvh; max-width: none; max-height: none; margin: 0 !important; padding: 0 !important; border-radius: 0 !important; background: #110E20; box-shadow: none !important; animation: fadeIn .2s both !important; }
.spp-sheet > .kk-spin { position: absolute; left: 1px; top: 1px; z-index: 8; width: 20px; height: 20px; }
.spp-sheet > .kk-spin svg { width: 13px; height: 13px; }
.spp-sheet > .kl-wpop { height: 100%; max-height: none; }
.spp-sheet > .kl-wpop > .kk-shh { display: none; }
.spp-sheet > .kl-wpop > .kk-shb { position: relative; flex: 1; min-height: 0; padding: 0; overflow: hidden; }
.spp { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 14px; padding: 34px 22px 20px; box-sizing: border-box; color: #F3F1FA; font-family: var(--font-body, inherit); background: #110E20; overflow: hidden; }
.spp * { box-sizing: border-box; }
.spp button { font: inherit; color: inherit; cursor: pointer; }
.spp > * { position: relative; }
/* the top */
.spp .spp-h { display: flex; align-items: center; gap: 16px; min-height: 64px; flex: none; }
.spp .spp-ic { flex: none; width: 60px; height: 60px; border-radius: 18px; display: grid; place-items: center; color: #fff; background: linear-gradient(150deg, var(--c1), var(--c2)); box-shadow: 0 10px 26px color-mix(in srgb, var(--c2) 50%, transparent), inset 0 0 0 1px rgba(255,255,255,.3); }
.spp .spp-ic .ic { width: 28px; height: 28px; }
.spp .spp-tt { min-width: 0; }
.spp .spp-tt small, .spp .spp-now small, .spp .spp-cd small { display: block; font-size: 12px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #C8C2E6; }
.spp .spp-tt h2 { margin: 0; font-family: var(--font-display, inherit); font-size: 34px; font-weight: 800; letter-spacing: -1px; line-height: 1; color: #F3F1FA; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.spp .spp-hold.on { background: #FFD66B; color: #1B1530; }
.spp .spp-h .ai-pill { flex: none; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.spp .spp-now { margin-left: 18px; padding-left: 18px; border-left: 1px solid rgba(255,255,255,.14); min-width: 0; }
.spp .spp-now b { display: block; font-size: 13px; font-weight: 700; line-height: 27px; color: #C8C2E6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.spp .spp-now span { font-size: 13px; color: #C8C2E6; font-weight: 700; }
.spp .spp-cd { margin-left: auto; padding: 8px 16px; border-radius: 16px; background: rgba(255,255,255,.08); box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); text-align: right; flex: none; }
.spp .spp-cd b { font-family: var(--font-display, inherit); font-size: 28px; font-weight: 800; font-variant-numeric: tabular-nums; color: #FFE6A8; }
.spp .spp-wq { display: flex; align-items: center; gap: 8px; margin-left: auto; padding: 6px 10px 6px 6px; border: 0; border-radius: 16px; background: rgba(255,255,255,.08); text-align: left; flex: none; }
.spp .spp-cd + .spp-wq, .spp .spp-mn + .spp-wq, .spp .spp-cd + .spp-mn { margin-left: 12px; }
/* 0.91.8: the menu as small pictures in the top, and the whole menu over the popup */
.spp .spp-mn { display: flex; align-items: center; gap: 8px; margin-left: auto; padding: 6px 12px 6px 6px; border: 0; border-radius: 16px; background: rgba(255,255,255,.08); color: #fff; flex: none; }
.spp .spp-mn[aria-pressed=true] { background: rgba(255,255,255,.2); }
.spp .spp-mp { display: flex; align-items: center; }
.spp .spp-mp i { width: 44px; height: 44px; border-radius: 12px; overflow: hidden; background: #F3EEE6; box-shadow: 0 0 0 2px rgba(22,19,43,.85); flex: none; }
.spp .spp-mp i + i { margin-left: -10px; }
.spp .spp-mp img { width: 100%; height: 100%; object-fit: cover; display: block; }
.spp .spp-mp em { margin-left: 6px; font: 800 12px var(--font-body, inherit); font-style: normal; color: #C8C2E6; }
.spp .spp-mn small { font-size: 11px; font-weight: 800; color: #C8C2E6; }
.spp .spp-mbig { position: absolute; right: 170px; top: 96px; z-index: 5; width: 380px; max-height: calc(100% - 120px); overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 14px; border: 0; border-radius: 22px; background: #fff; color: #16132B; text-align: left; font: inherit; box-shadow: 0 24px 50px rgba(0,0,0,.5); }
.spp .spp-mh { font-size: 13px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #6B6585; padding: 2px 4px; }
.spp .spp-md { display: flex; align-items: center; gap: 12px; padding: 6px; border-radius: 14px; }
.spp .spp-md.now { background: color-mix(in srgb, var(--c1) 16%, transparent); }
.spp .spp-md i { width: 64px; height: 64px; border-radius: 12px; overflow: hidden; background: #F3EEE6; flex: none; }
.spp .spp-md img { width: 100%; height: 100%; object-fit: cover; display: block; }
.spp .spp-md span { display: flex; flex-direction: column; min-width: 0; }
.spp .spp-md small { font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #8A84A3; }
.spp .spp-md b { font-size: 16px; font-weight: 800; }
.spp .spp-md em { font-size: 13px; font-style: normal; color: #5E587A; }
.spp .spp-qr { display: block; line-height: 0; padding: 4px; border-radius: 9px; background: #fff; }
.spp .spp-qr img { width: 50px; height: 50px; object-fit: contain; display: block; }
.spp .spp-wq small { font-size: 11px; font-weight: 800; color: #C8C2E6; line-height: 1.2; }
.spp .spp-x { margin-left: auto; width: 56px; height: 56px; border: 0; border-radius: 18px; background: rgba(255,255,255,.1); color: #fff; display: grid; place-items: center; flex: none; padding: 0; }
.spp .spp-x .ic { width: 22px; height: 22px; }
.spp .spp-cd + .spp-x, .spp .spp-wq + .spp-x { margin-left: 12px; }
.spp .ai-pill { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border: 0; border-radius: 11px; font: 400 16px var(--font-body, inherit); color: var(--c2, #6E4AFF); background: #fff; flex: none; }
.spp .ai-pill.dark { margin: 0 0 0 14px; align-self: center; color: #16132B; background: linear-gradient(135deg, #FFE7A8, #FFB3E6); }
.spp .ai-pill .ic { width: 14px; height: 14px; }
.spp .ai-b { flex: none; width: 34px; height: 34px; padding: 0; border: 0; border-radius: 11px; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, rgba(255,255,255,.22), rgba(255,255,255,.08)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.28); }
.spp .ai-b svg { filter: drop-shadow(0 0 4px rgba(255,255,255,.5)); }
/* the two columns */
.spp .spp-body { flex: 1; min-height: 0; display: grid; grid-template-columns: 440px minmax(0, 1fr); gap: 16px; }
.spp .spp-left, .spp .spp-right { display: flex; flex-direction: column; gap: 12px; min-height: 0; min-width: 0; }
.spp .spp-box { border-radius: 22px; padding: 14px 16px; background: rgba(255,255,255,.06); box-shadow: inset 0 0 0 1px rgba(255,255,255,.09); }
.spp .spp-box h3 { margin: 0 0 8px; font-size: 13px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #C8C2E6; }
/* Aftenen */
.spp .spp-tl { flex: 0 0 auto; max-height: 258px; min-height: 0; display: flex; flex-direction: column; }
.spp .stl { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; scrollbar-width: thin; overscroll-behavior: contain; }
.spp .stl-r { display: flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 4px 0 0; border-radius: 12px; position: relative; flex: none; }
.spp .stl-b { flex: 1; min-width: 0; display: grid; grid-template-columns: 46px 22px minmax(0, 1fr) auto; align-items: center; gap: 8px; min-height: 36px; border: 0; background: none; color: #F3F1FA; text-align: left; border-radius: 12px; padding: 2px 6px; }
.spp .stl-b em { font-style: normal; font-weight: 800; font-size: 13px; font-variant-numeric: tabular-nums; color: #C8C2E6; }
.spp .stl-dot { width: 12px; height: 12px; border-radius: 50%; margin: 0 auto; border: 2px solid rgba(255,255,255,.45); position: relative; }
.spp .stl-r:not(:last-child) .stl-dot::after { content: ""; position: absolute; left: 50%; top: 12px; width: 2px; height: 26px; margin-left: -1px; background: rgba(255,255,255,.14); }
.spp .stl-t { min-width: 0; }
.spp .stl-t b { display: block; font-size: 14.5px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.spp .stl-t small { display: none; font-size: 12px; color: #C8C2E6; line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.spp .stl-sc { font-size: 11px; font-weight: 800; padding: 4px 8px; border-radius: 9px; color: #fff; background: linear-gradient(135deg, var(--a), var(--b)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); white-space: nowrap; }
.spp .stl-r .ai-b { width: 32px; height: 32px; opacity: .6; }
.spp .stl-r.now .ai-b, .spp .stl-r.aiauto .ai-b { opacity: 1; }
.spp .stl-r.aiauto .ai-b { background: linear-gradient(135deg, #FFE7A8, #FFB3E6); color: #16132B; }
.spp .stl-r.done { opacity: .5; }
.spp .stl-r.done .stl-dot { background: #fff; border-color: #fff; }
.spp .stl-r.now { background: linear-gradient(90deg, color-mix(in srgb, var(--c1) 30%, transparent), transparent); box-shadow: inset 3px 0 0 var(--c1); }
.spp .stl-r.now .stl-dot { background: var(--c1); border-color: var(--c1); box-shadow: 0 0 0 5px color-mix(in srgb, var(--c1) 30%, transparent); animation: sppPulse 1.8s ease-in-out infinite; }
.spp .stl-r.now .stl-t small { display: block; }
.spp .stl-r.sel:not(.now) { background: rgba(255,255,255,.08); box-shadow: inset 3px 0 0 rgba(255,255,255,.6); }
.spp .stl-r.sel.now { box-shadow: inset 3px 0 0 var(--c1), inset 0 0 0 1.5px rgba(255,255,255,.35); }
@keyframes sppPulse { 50% { box-shadow: 0 0 0 9px color-mix(in srgb, var(--c1) 10%, transparent); } }
/* the step chosen in Aftenen and its dishes */
.spp .spp-sel { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 8px; overflow: hidden; background: linear-gradient(160deg, color-mix(in srgb, var(--a) 26%, rgba(255,255,255,.05)), rgba(255,255,255,.04)); }
.spp .pps-h { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.spp .pps-h > em { font-style: normal; font-family: var(--font-display, inherit); font-size: 22px; font-weight: 800; font-variant-numeric: tabular-nums; color: #fff; }
.spp .pps-t { flex: 1; min-width: 120px; }
.spp .pps-t small { display: block; font-size: 12.5px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: #C8C2E6; }
.spp .pps-t b { display: block; font-size: 12.5px; font-weight: 600; line-height: 23px; color: #C8C2E6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.spp .pps-t span { display: block; font-size: 12.5px; font-weight: 600; color: #C8C2E6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.spp .pps-h .ai-pill.dark { margin: 0; }
.spp .pps-acts { display: flex; gap: 8px; }
.spp .pps-go, .spp .pps-bk { height: 34px; padding: 0 12px; border: 0; border-radius: 11px; font: 400 16px var(--font-body, inherit); }
.spp .pps-go { color: #16132B; background: #fff; }
.spp .pps-bk { color: #fff; background: rgba(255,255,255,.14); }
.spp .spp-sel h4 { margin: 2px 0 0; font-size: 11.5px; font-weight: 900; letter-spacing: .08em; text-transform: uppercase; color: #C8C2E6; }
.spp .pps-d { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 10px; align-content: start; overflow-y: auto; scrollbar-width: none; }
.spp .ppd { position: relative; display: flex; flex-direction: column; border-radius: 16px; overflow: hidden; background: rgba(0,0,0,.22); box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
.spp .ppd-i { display: block; aspect-ratio: 4 / 3; background: #F3EEE6; overflow: hidden; }
.spp .ppd-i img { width: 100%; height: 100%; object-fit: cover; display: block; }
.spp .ppd-t { display: flex; flex-direction: column; gap: 1px; padding: 8px 10px 10px; }
.spp .ppd-t small { font-size: 10.5px; font-weight: 900; letter-spacing: .06em; text-transform: uppercase; color: #FFD66B; }
.spp .ppd-t b { font-size: 14px; font-weight: 800; color: #fff; line-height: 1.2; }
.spp .ppd-t em { font-style: normal; font-size: 11.5px; font-weight: 600; color: #C8C2E6; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.spp .ppd .ai-b { position: absolute; top: 8px; right: 8px; width: 32px; height: 32px; background: rgba(22,19,43,.7); color: #fff; }
/* the desk, the playlist and the scenes */
.spp .spp-dj { flex: none; min-width: 0; }
.spp .spp-dj > .py-desk.pop:has(> .py-dks) { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 22px; background: linear-gradient(180deg, #1B1A22, #0E0E13); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07), 0 18px 38px rgba(0,0,0,.4); }
.spp .spp-dj > .py-desk.pop:has(> .py-dks) .py-jog { max-width: 120px; }
.spp .spp-q { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.spp .q-h { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 6px; }
.spp .q-h h3 { margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.spp .q-h h3 small { text-transform: none; letter-spacing: 0; font-weight: 700; color: #8F89B0; margin-left: 6px; }
.spp .q-s { display: flex; align-items: center; gap: 8px; width: 300px; max-width: 55%; height: 44px; padding: 0 12px; border-radius: 14px; background: rgba(255,255,255,.08); box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); color: #B4AECB; flex: none; }
.spp .q-s .ic { width: 18px; height: 18px; }
.spp .q-s input { flex: 1; border: 0; background: none; color: #fff; font: 400 16px var(--font-body, inherit); outline: 0; min-width: 0; -webkit-appearance: none; appearance: none; }
.spp .q-s input::placeholder { color: #B4AECB; }
.spp .q-list { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: none; display: flex; flex-direction: column; }
.spp .q-r { display: grid; grid-template-columns: 22px 38px minmax(0, 1fr) auto auto; align-items: center; gap: 10px; min-height: 48px; padding: 0; border: 0; border-top: 1px solid rgba(255,255,255,.06); background: none; color: #F3F1FA; text-align: left; flex: none; }
.spp .q-hit { grid-template-columns: 38px minmax(0, 1fr) auto auto; }
.spp .q-n { color: #8F89B0; font-weight: 800; font-size: 13px; text-align: center; }
.spp .q-c { display: block; width: 38px; height: 38px; border-radius: 10px; overflow: hidden; object-fit: cover; background: rgba(255,255,255,.1); }
.spp .q-c .cover, .spp .q-c img, .spp .q-c svg { display: block; width: 100%; height: 100%; object-fit: cover; }
.spp .q-cx { display: grid; place-items: center; }
.spp .q-cx .ic { width: 18px; height: 18px; }
.spp .q-t { min-width: 0; }
.spp .q-t b { display: block; font-size: 14.5px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.spp .q-t small { display: block; font-size: 12px; color: #B4AECB; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.spp .q-hit button { height: 38px; padding: 0 14px; border: 0; border-radius: 12px; font: 400 16px var(--font-body, inherit); color: #16132B; background: #fff; }
.spp .q-hit button + button { background: rgba(255,255,255,.12); color: #fff; }
.spp .q-none { margin: 6px 0 0; color: #B4AECB; font-size: 14px; }
.spp .spp-scenes { flex: none; display: flex; align-items: center; gap: 8px; padding: 8px; border-radius: 20px; background: rgba(255,255,255,.06); box-shadow: inset 0 0 0 1px rgba(255,255,255,.09); }
.spp .spp-sl { font-size: 12px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #C8C2E6; padding: 0 8px; }
.spp .spp-sc { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 10px; border: 0; border-radius: 15px; font: 400 16px var(--font-body, inherit); color: #F3F1FA; background: rgba(255,255,255,.05); white-space: nowrap; overflow: hidden; }
.spp .spp-sc > .ic { flex: none; width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center; background: linear-gradient(150deg, var(--a), var(--b)); }
.spp .spp-sc > .ic .ic { width: 18px; height: 18px; }
.spp .spp-sc.on { background: linear-gradient(150deg, var(--a), var(--b)); box-shadow: 0 8px 20px color-mix(in srgb, var(--b) 45%, transparent); }
.spp .spp-sc.on > .ic { background: rgba(255,255,255,.22); }
/* the guest wifi big, and what the AI says */
.spp .spp-big { position: absolute; right: 90px; top: 96px; z-index: 5; display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 14px; border: 0; border-radius: 22px; background: #fff; color: #16132B; font: 800 13px var(--font-body, inherit); box-shadow: 0 24px 50px rgba(0,0,0,.5); }
.spp .spp-big img { width: 240px; height: 240px; object-fit: contain; }
.spp .ais { position: absolute; left: 50%; bottom: 24px; width: 620px; max-width: calc(100% - 24px); transform: translateX(-50%); z-index: 6; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 18px; color: #fff; background: linear-gradient(135deg, #2A1E52, #4A2A7A); box-shadow: 0 12px 30px rgba(0,0,0,.4), inset 0 0 0 1px rgba(255,255,255,.12); }
.spp .ais-w { display: flex; align-items: center; gap: 3px; height: 28px; flex: none; }
.spp .ais-w i { width: 4px; height: 60%; border-radius: 2px; background: linear-gradient(#FFE7A8, #FFB3E6); animation: sppBar .5s ease-in-out infinite alternate; }
.spp .ais-w i:nth-child(2) { animation-delay: -.15s; } .spp .ais-w i:nth-child(3) { animation-delay: -.32s; } .spp .ais-w i:nth-child(4) { animation-delay: -.08s; } .spp .ais-w i:nth-child(5) { animation-delay: -.25s; }
@keyframes sppBar { from { height: 25%; } to { height: 100%; } }
.spp .ais-t { flex: 1; min-width: 0; }
.spp .ais-t b { display: block; font-size: 13px; font-weight: 800; }
.spp .ais-t small { display: block; font-size: 12px; color: #D8D0FF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.spp .ais button { height: 38px; padding: 0 14px; border: 0; border-radius: 12px; font: 400 16px var(--font-body, inherit); color: #16132B; background: #fff; flex: none; }
.spp .ais .ais-again { background: rgba(255,255,255,.14); color: #fff; }
/* 0.92.0: the speech being made and one that could not be said; Aftenens log; the end view */
.spp .ais.prep .ais-w i { animation-duration: 1.1s; opacity: .7; }
.spp .ais.fail { background: linear-gradient(135deg, #3E1E3E, #5A2440); }
.spp .ais-x { flex: none; width: 30px; height: 30px; border-radius: 10px; display: grid; place-items: center; background: rgba(255,255,255,.14); color: #FFC9C9; }
.spp .ais-x .ic { width: 15px; height: 15px; }
.spp .spp-lg { flex: none; display: flex; justify-content: flex-end; }
.spp .spp-logb { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border: 0; border-radius: 11px; background: rgba(255,255,255,.06); box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); color: #C8C2E6; font: 700 14px var(--font-body, inherit); }
.spp .spp-logb .ic { width: 15px; height: 15px; }
.spp .spp-body.on-log { display: flex; flex-direction: column; }
.spp.spp-end { align-items: center; justify-content: center; }
.spp.spp-end.on-log { align-items: stretch; justify-content: flex-start; }
.spp .spe { display: flex; flex-direction: column; align-items: center; gap: 8px; max-width: 560px; text-align: center; }
.spp .spe-ic { width: 72px; height: 72px; border-radius: 22px; display: grid; place-items: center; color: #FFE6A8; background: linear-gradient(150deg, #8B6CFF, #1F2A6B); box-shadow: 0 12px 30px rgba(110,74,255,.35), inset 0 0 0 1px rgba(255,255,255,.25); }
.spp .spe-ic .ic { width: 32px; height: 32px; }
.spp .spe h2 { margin: 10px 0 0; font-family: var(--font-display, inherit); font-size: 40px; font-weight: 800; letter-spacing: -1px; line-height: 1.05; color: #F3F1FA; }
.spp .spe-t { margin: 0; font-size: 15px; font-weight: 700; color: #C8C2E6; }
.spp .spe-b { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 18px; }
.spp .spe-b button { display: inline-flex; align-items: center; gap: 7px; height: 48px; padding: 0 18px; border: 0; border-radius: 15px; background: rgba(255,255,255,.12); color: #fff; font: 700 16px var(--font-body, inherit); }
.spp .spe-b button .ic { width: 17px; height: 17px; }
.spp .spe-b .spe-undo { background: #fff; color: #16132B; }
/* a narrow screen (a phone or a small tablet as the kitchen screen): the columns stack and the page scrolls */
@media (max-width: 900px) {
  .spp { padding: 14px 14px calc(14px + env(safe-area-inset-bottom, 0px)); overflow-y: auto; }
  .spp .spp-h { flex-wrap: wrap; gap: 10px 12px; }
  .spp .spp-ic { width: 48px; height: 48px; border-radius: 15px; }
  .spp .spp-tt { flex: 1; }
  .spp .spp-tt h2 { font-size: 26px; }
  .spp .spp-now { order: 9; flex: 1 1 100%; margin-left: 0; padding-left: 0; border-left: 0; }
  .spp .ai-pill.dark { order: 10; margin: 0; }
  .spp .spp-cd { order: 11; margin-left: auto; }
  .spp .spp-wq small, .spp .spp-mn small { display: none; }
  .spp .spp-mn { order: 11; }
  .spp .spp-mbig { left: 50%; right: auto; top: 80px; transform: translateX(-50%); width: min(380px, calc(100% - 24px)); }
  .spp .spp-x { width: 48px; height: 48px; margin-left: 0; }
  .spp .spp-body { display: flex; flex-direction: column; flex: none; }
  .spp .spp-sel, .spp .spp-q { flex: none; }
  .spp .pps-d { overflow: visible; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); }
  .spp .q-list { max-height: 320px; }
  .spp .q-s { width: auto; flex: 1; max-width: none; }
  .spp .spp-scenes { flex-wrap: wrap; }
  .spp .spp-sl { flex: 1 1 100%; padding: 2px 6px 0; }
  .spp .spp-sc { flex: 1 1 30%; height: 46px; }
  .spp .spp-big { left: 50%; right: auto; top: 80px; transform: translateX(-50%); }
  .spp.spp-end:not(.on-log) { justify-content: center; }
  .spp .spe h2 { font-size: 30px; }
  .spp .spl-r { grid-template-columns: 42px 24px minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) { .spp .stl-r.now .stl-dot, .spp .ais-w i { animation: none !important; } }
`;

/* ------------------------------------------------------------------ texts */
export const en = {
  "Første punkt kl. {t}": "First step at {t}",
  "Laver talen …": "Making the speech …",
  "Talen kunne ikke siges": "The speech could not be said",
  "Ingen tekst-til-tale": "No text-to-speech",
  "Ingen højttalere": "No speakers",
  "Højttalerne spiller TV": "The speakers are playing TV",
  "Stemmen kunne ikke laves": "The voice could not be made",
  "En anden tale siges lige nu": "Another speech is being said right now",
  Luk: "Close",
  "Tak for i aften": "Thank you for tonight",
  "Sluttede kl. {t}": "Ended at {t}",
  Fortryd: "Undo",
  "Styr selv": "Control it myself",
  "Styrer selv": "Controlling it myself",
  "Næste: {n}": "Next: {n}",
  Menu: "Menu",
  Menuen: "The menu",
  "Selskab · siden {t}": "Party · since {t}",
  "Nu · {t}": "Now · {t}",
  "Scene: {s}": "Scene: {s}",
  "Til {y}": "To {y}",
  "Gæste-<br>wifi": "Guest<br>wifi",
  Aftenen: "The evening",
  "Har været": "Done",
  "Næste · {n}": "Next · {n}",
  Senere: "Later",
  Nu: "Now",
  "om {h} t {m} min": "in {h} h {m} min",
  "om {m} min": "in {m} min",
  "om lidt": "soon",
  "Serveres nu": "Served now",
  Serveres: "Served",
  "Menuen i aften": "Tonight's menu",
  "Senere i aften": "Later tonight",
  Playliste: "Playlist",
  "Søg på Spotify": "Search Spotify",
  Næste: "Next",
  Bagerst: "Last",
  "Ingen sange fundet": "No songs found",
  "Køen er tom.": "The queue is empty.",
  "Henter køen …": "Loading the queue …",
  Scene: "Scene",
  "Ny tekst": "New text",
  Stop: "Stop",
  "Scan for at komme på wifi": "Scan to get on the wifi",
  "{title} spiller som det næste": "{title} plays next",
  "{title} er lagt i køen": "{title} is in the queue",
  "Vælg højttalere til selskabet i planen": "Choose the party's speakers in the plan",
};
