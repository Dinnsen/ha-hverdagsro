/* Hverdagsro – Selskab: the DJ desk (0.91.0, prototype 5's desk, 1:1).

   Two CDJ players and a mixer. The song that plays (the party's media player: media_title, media_artist,
   entity_picture, media_position with media_position_updated_at, media_duration) is on one deck, which spins and is
   marked Spiller; the other deck shows the next song (the speaker's queue, as Musik reads it) or, when no next song
   is known, the next step's playlist, and stands still (Næste). When the player's song changes, the new song goes on
   the other deck: both decks spin while it mixes over (the crossfader and the channel faders move), then the old
   deck stops and shows the next song. So the sides change with every song, as on a real desk.

   Sizes: "page" (the Selskab popup), "pop" (the kitchen's Musik popup, a bigger desk), "card" (the kitchen's big
   Musik card), "mini" (the kitchen's small Musik card), "phone" (Musik on the phone and PC, in the player card).

   The panel draws the page again often (morph keeps the elements). The decks' state lives here (DJS), and the
   moving parts are CSS animations whose time is set from the song's position (sync), so a new drawing does not
   start them again. CSS prefix: the prototype's own class names under .dj5. */
import { esc, hashStr, prng } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { position, mmss } from "./hv-deck.js";
import { mediaPic } from "./hv-rooms.js";
import { kitchenQueue } from "./hv-music.js";
import { model, LIGHTS, SCN, dot, speakNow } from "./hv-party.js";

const MIX = 4500; // ms the two decks spin together when the song changes
const SPIN = 1800; // ms per turn of the platter
const LOOP = 240; // s: the waveform of a radio stream (no length) goes round in this time
const EPOCH = Date.now();
const T = (ctx, s, v) => ctx.t(s, v);
const LINE = {
  fra: "Lyset følger scenen",
  glod: "Varme middagsfarver, der glider helt stille, lampe for lampe",
  bolge: "Farverne går som en bølge fra lampe til lampe",
  puls: "Lyset ånder i takt med musikken",
  takt: "Hver lampe skifter farve på slaget",
  beat: "Kun farvelamperne er tændt. Hårde skift og blink, højst to i sekundet",
};
const HUES = ["#FF6FA8", "#6AD1FF", "#9B83FF", "#FFB54D", "#5CE1A6", "#FF7A59", "#F2B01E", "#7A8CFF"];
const HOT = ["#FF4D5E", "#FF9F2E", "#39B54A", "#2EC4FF", "#3D6BFF", "#B04DFF", "#FF4FD8", "#FFD43B"];
const PADS = ["#FF5A5F", "#FF9F43", "#3DA5FF", "#FFD84D", "#2ED47A", "#E68BFF", "#27E0E0", "#A29BFF"];
const other = (s) => (s === "L" ? "R" : "L");

/* ---------------------------------------------------------------- the decks' state, per media player */
const DJS = {}; // player → { key, live: "L"|"R", cur, out, mixAt }
const keyOf = (a) => (a.media_title ? `${a.media_title}|${a.media_artist || ""}` : "");
function trackNow(ctx, id) {
  const s = id ? ctx.hass?.states?.[id] : null, a = s?.attributes || {};
  if (!a.media_title) return null;
  const url = mediaPic(ctx, id);
  return { key: keyOf(a), t: a.media_title, ar: a.media_artist || a.media_album_name || a.media_channel || "", pic: url ? `<img src="${esc(url)}" alt="" loading="lazy">` : "", dur: Number(a.media_duration) || 0, p0: position(s), t0: Date.now(), run: s.state === "playing" };
}
const posOf = (tr, now = Date.now()) => (tr ? Math.min(tr.dur || Infinity, tr.p0 + (tr.run ? (now - tr.t0) / 1000 : 0)) : 0);
/* The state after this drawing: a new song starts a mix onto the other deck. */
function stateOf(ctx, id) {
  const cur = trackNow(ctx, id), now = Date.now();
  const k = id || "-";
  let D = DJS[k];
  if (!D) D = DJS[k] = { key: cur?.key || "", live: "L", cur, out: null, mixAt: 0 };
  if (D.mixAt && now - D.mixAt >= MIX) endMix(D);
  if (cur && D.key && cur.key !== D.key) {
    if (D.mixAt) endMix(D); // a song changed while mixing: the last mix is done at once
    D.out = D.cur ? { ...D.cur, p0: posOf(D.cur, now), t0: now } : null;
    D.mixAt = D.out ? now : 0;
  }
  if (cur) {
    D.key = cur.key;
    D.cur = cur;
  } else if (D.cur) D.cur = { ...D.cur, p0: posOf(D.cur, now), t0: now, run: false };
  return D;
}
function endMix(D) {
  D.live = other(D.live);
  D.mixAt = 0;
  D.out = null;
}
const mixing = (D) => !!(D.mixAt && Date.now() - D.mixAt < MIX);

/* What comes next: the speaker's queue (Sonos, Music Assistant), else the next step's playlist. */
function nextTrack(ctx, id, M) {
  let q = null;
  try {
    q = id ? kitchenQueue(ctx, id) : null;
  } catch (e) {
    q = null;
  }
  const nowT = id ? ctx.hass?.states?.[id]?.attributes?.media_title : "";
  const n = (q || []).find((x) => x.title && x.title !== nowT);
  if (n?.title) return { t: n.title, ar: n.artist || "", pic: n.cover || "", dur: 0, p0: 0, t0: Date.now(), run: false, key: `${n.title}|${n.artist}` };
  const st = M?.next;
  if (st) {
    const pl = M.P?.scenes?.[st.scene]?.name;
    return { t: pl || st.title, ar: [dot(st.t), pl ? st.title : T(ctx, (SCN[st.scene] || SCN.Hygge).n)].filter(Boolean).join(" · "), pic: "", dur: 0, p0: 0, t0: Date.now(), run: false, key: `step|${st.id}` };
  }
  return { t: T(ctx, "Musikken fortsætter"), ar: "", pic: "", dur: 0, p0: 0, t0: Date.now(), run: false, key: "" };
}

/* One deck's look: what plays on it and how. */
function deckOf(ctx, D, side, nextOf, play) {
  const mix = mixing(D), live = D.live === side, inc = !live && mix;
  const tr = live ? (mix ? D.out : D.cur) : inc ? D.cur : nextOf();
  const cls = live ? (mix ? "dlive dout" : "dlive") : inc ? "din" : "didle";
  const tag = live ? (mix ? "Mixer ud" : play ? "Spiller" : "Pause") : inc ? "Mixer ind" : "Næste";
  const on = live || inc; // spins and moves
  return { side, tr: tr || { t: T(ctx, "Intet spiller"), ar: "", pic: "", dur: 0, p0: 0, t0: Date.now(), run: false, key: "" }, cls, tag: T(ctx, tag), on, live: live && !mix ? true : inc, next: !on, low: live ? (mix ? -130 : 0) : inc ? 0 : -130 };
}

/* ---------------------------------------------------------------- drawing pieces */
const WAVES = new Map();
/* A waveform drawn from the song's name (there is no real one): 167 bars as one path. */
function wavePath(seed) {
  if (WAVES.has(seed)) return WAVES.get(seed);
  const r = prng(hashStr(seed || "x") >>> 0), ph = r() * 6.28;
  let d = "";
  for (let i = 0; i < 167; i++) {
    const env = 0.55 + 0.35 * Math.sin(i / 11 + ph) + 0.1 * Math.sin(i / 3.1);
    const h = Math.max(4, Math.min(56, (0.25 + 0.75 * r()) * 56 * env));
    d += `M${(i * 2.4).toFixed(1)} ${(30 - h / 2).toFixed(1)}h1.6v${h.toFixed(1)}h-1.6z`;
  }
  if (WAVES.size > 60) WAVES.clear();
  WAVES.set(seed, d);
  return d;
}
const wave = (seed, fill) => `<svg viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true"><path fill="${fill}" d="${wavePath(seed)}"/></svg>`;
const VU = Array.from({ length: 10 }, (_, i) => `<i style="animation-delay:-${(((i * 13) % 79) / 100).toFixed(2)}s !important;animation-duration:${[1.1, 1.34, 1.58, 1.82][i % 4]}s !important"></i>`).join("");
const vu = (on) => `<span class="vu${on ? " on" : ""}">${VU}</span>`;
const kn = (lbl, cls = "", r = null) => `<div class="djm-k"><small>${lbl}</small><span class="kn${cls ? " " + cls : ""}"${r != null ? ` style="--r:${r}deg"` : ""}><i></i></span></div>`;
const tint = (t) => {
  const h = hashStr(t || "x") >>> 0;
  return [HUES[h % 8], HUES[(h >> 3) % 8]];
};
/* The deck's time data: sync() moves the waveform, the overview and the counters from it. */
function timeAttrs(d) {
  const tr = d.tr, run = d.on && tr.run;
  const dur = tr.dur || 0, p = posOf(tr);
  const pr = dur ? p / dur : (p % LOOP) / LOOP;
  return `data-dj-p0="${p.toFixed(2)}" data-dj-t0="${Date.now()}" data-dj-run="${run ? 1 : 0}" data-dj-dur="${dur}" data-dj-on="${d.on ? 1 : 0}" style="--dj-pr:${d.on ? pr.toFixed(4) : 0}"`;
}
const elapsed = (d) => (d.on ? mmss(posOf(d.tr)) : "0:00");
const remain = (d) => (d.tr.dur ? `-${mmss(Math.max(0, d.tr.dur - (d.on ? posOf(d.tr) : 0)))}` : "");
const lab = (d) => {
  const [a, b] = tint(d.tr.t);
  return `<span class="cdj-lab" style="--a:${a};--b:${b}">${d.tr.pic}</span>`;
};
const jogIn = (d) => `<span class="cdj-ring"></span><span class="cdj-plat">${lab(d)}<i class="cdj-mark"></i></span>`;
const waveBox = (d, cls) => {
  const dur = (d.tr.dur || LOOP) * 1000;
  return `<div class="${cls}"><div class="cdj-wv" style="animation-duration:${dur}ms !important"><span class="cdj-blue">${wave(d.tr.t, "#3D8BFF")}</span><span class="cdj-gold">${wave(d.tr.t, "#FFB13B")}</span></div><i class="cdj-ph"></i></div>`;
};
/* What a tap on a deck does: the song that plays pauses or plays (CUE starts it again), the next one mixes over. */
function acts(ctx, id, d) {
  if (!id) return { cue: "", play: "", jog: "", lc: "", lp: "", lj: "" };
  const A = (s) => `data-act="py-media" data-id="${esc(id)}" data-s="${s}"`;
  if (d.next) {
    const l = esc(T(ctx, "Mix over nu"));
    return { cue: A("media_next_track"), play: A("media_next_track"), jog: A("media_next_track"), lc: l, lp: l, lj: l };
  }
  const pp = esc(T(ctx, "Pause eller afspil"));
  return { cue: A("media_previous_track"), play: A("media_play_pause"), jog: A("media_play_pause"), lc: esc(T(ctx, "Start nummeret forfra")), lp: pp, lj: pp };
}

/* ---------------------------------------------------------------- the five sizes */
function cdj(ctx, id, d) {
  const a = acts(ctx, id, d);
  return `<div class="cdj ${d.side} ${d.cls}" ${timeAttrs(d)}><div class="cdj-scr">
  <div class="cdj-hd"><span class="cdj-tag">${esc(d.tag)}</span><b>${esc(d.tr.t)}</b><span class="cdj-bpm" data-dj-el>${elapsed(d)}</span></div>
  <div class="cdj-sub"><small>${esc(d.tr.ar)}</small><span class="cdj-tm" data-dj-rem>${remain(d)}</span></div>
  ${waveBox(d, "cdj-wave")}
  <div class="cdj-ov">${wave(d.tr.t, "#8C8AA0")}<i class="cdj-ovp" style="animation-duration:${(d.tr.dur || LOOP) * 1000}ms !important"></i></div></div>
<div class="cdj-hc">${HOT.map((k) => `<i style="--k:${k}"></i>`).join("")}</div>
<div class="cdj-body"><div class="cdj-lc"><button class="cdj-cue" ${a.cue} aria-label="${a.lc}">CUE</button><button class="cdj-play" ${a.play} aria-label="${a.lp}"></button></div>
  <button class="cdj-jog" ${a.jog} aria-label="${a.lj}">${jogIn(d)}</button>
  <div class="cdj-tp"><small>TEMPO</small><span><i></i></span></div></div></div>`;
}
/* The live channel's fader is the volume; the other one stands down until its song mixes in. */
function fader(ctx, id, d, vol, mix) {
  const top = d.live || (mix && d.on) ? (vol != null ? Math.round(8 + (1 - vol / 100) * 54) : 8) : 62;
  const inp = d.live && !mix && id && vol != null ? `<input type="range" min="0" max="100" value="${vol}" data-in="dj-vol" data-id="${esc(id)}" aria-label="${esc(T(ctx, "Lydstyrke"))}">` : "";
  return `<span class="chf${inp ? " vol" : ""}"><b style="top:${top}%"></b>${inp}</span>`;
}
function lightsHtml(ctx, ps, cls) {
  return LIGHTS.map(([k, n], i) => `<button class="djm-lb m${i}${ps.light === k ? " on" : ""}" data-act="py-light" data-v="${k}" aria-pressed="${ps.light === k}"><i></i>${esc(T(ctx, n))}</button>`).join("");
}
function mixLabel(ctx, D, play, ps) {
  // 0.92.0: the speech is being made (prep), being said (say); one that could not be said changes nothing here
  const sp = speakNow(ctx);
  if (sp?.phase === "prep") return T(ctx, "Laver talen …");
  if (sp?.phase === "say") return T(ctx, "Musikken er skruet ned: {n} taler", { n: sp.who || "AI" });
  if (!play && !mixing(D)) return T(ctx, "På pause");
  if (mixing(D)) return T(ctx, "Mixer over til {t}", { t: D.cur?.t || "" });
  return T(ctx, "Mixer automatisk til næste nummer");
}

export function deskHtml(ctx, id, size = "page") {
  const M = model(ctx);
  const ids = (M?.P?.music || []).filter((x) => ctx.hass?.states?.[x]);
  id = ids[0] || id || null;
  ensure(ctx);
  const s = id ? ctx.hass.states[id] : null, a = s?.attributes || {};
  const play = s?.state === "playing";
  const vol = a.volume_level != null ? Math.round(a.volume_level * 100) : null;
  const D = stateOf(ctx, id);
  if (D.mixAt) scheduleEnd(ctx, D);
  let nx = null;
  const nextOf = () => (nx ||= nextTrack(ctx, id, M));
  const L = deckOf(ctx, D, "L", nextOf, play), R = deckOf(ctx, D, "R", nextOf, play);
  const mix = mixing(D);
  const xf = mix ? (D.live === "L" ? 100 : 0) : D.live === "L" ? 0 : 100;
  const ps = ctx.data?.party || {};
  const root = `dj5${play || mix ? "" : " paused"}${mix ? " mixing" : ""}`;
  const pa = (p) => (p ? "" : ' aria-hidden="true"');

  if (size === "mini") {
    const md = (d) => `<span class="ms5-d ${d.cls}" ${timeAttrs(d)}><span class="cdj-jog">${jogIn(d)}</span></span>`;
    return `<div class="${root} ms5" aria-hidden="true">${md(L)}<span class="ms5-vu">${vu(L.on && play)}${vu(R.on && play)}</span>${md(R)}<span class="ms5-xf"><b style="left:${xf}%"></b></span></div>`;
  }

  const lights = (six) => `<div class="djm-plb${six ? " six" : ""}">${lightsHtml(ctx, ps)}</div>`;
  const label = esc(mixLabel(ctx, D, play, ps));

  if (size === "card") {
    const dk = (d) => {
      const ac = acts(ctx, id, d);
      return `<div class="mb5-dk ${d.side} ${d.cls}" ${timeAttrs(d)}><div class="mb5-scr"><span class="cdj-tag">${esc(d.tag)}</span><b>${esc(d.tr.t)}</b><em data-dj-el>${elapsed(d)}</em>${waveBox(d, "mb5-wv")}</div><button class="cdj-jog" ${ac.jog} aria-label="${ac.lj}">${jogIn(d)}</button></div>`;
    };
    const pp = id
      ? `<span class="mb5-pp"><button data-act="py-media" data-id="${esc(id)}" data-s="media_play_pause" aria-label="${esc(T(ctx, play ? "Pause" : "Afspil"))}">${svg(play ? "pause" : "play")}</button><button data-act="py-media" data-id="${esc(id)}" data-s="media_next_track" aria-label="${esc(T(ctx, "Mix til næste nummer"))}">${svg("next")}</button></span>`
      : "";
    return `<div class="${root} mb5" role="group" aria-label="${esc(T(ctx, "DJ-pulten"))}">${dk(L)}<div class="mb5-mx"><span class="mb5-vu">${vu(L.on && play)}${vu(R.on && play)}</span><span class="mx-xf"><span class="xf-t"></span><span class="xf-k" style="left:${xf}%"></span></span>${pp}</div>${dk(R)}
      <div class="mb5-pl${ps.party ? "" : " lock"}"><small>${esc(T(ctx, "Party light"))}</small>${lights(true)}</div><div class="mb5-ft" data-dj-ft>${label}</div></div>`;
  }

  if (size === "phone") {
    const dk = (d) => {
      const ac = acts(ctx, id, d);
      return `<div class="p5-dk ${d.side} ${d.cls}" ${timeAttrs(d)}><div class="p5-scr"><div class="p5-hd"><span class="cdj-tag">${esc(d.tag)}</span><em data-dj-el>${elapsed(d)}</em></div><b>${esc(d.tr.t)}</b><small>${esc(d.tr.ar)}</small>${waveBox(d, "mb5-wv")}</div>
      <div class="cdj-hc">${HOT.slice(0, 4).map((k) => `<i style="--k:${k}"></i>`).join("")}</div><button class="cdj-jog" ${ac.jog} aria-label="${ac.lj}">${jogIn(d)}</button>
      <div class="p5-cp"><button class="cdj-cue" ${ac.cue} aria-label="${ac.lc}">CUE</button><button class="cdj-play" ${ac.play} aria-label="${ac.lp}"></button></div></div>`;
    };
    return `<div class="${root} pdj p5" role="group" aria-label="${esc(T(ctx, "DJ-pulten"))}"><div class="p5-top">${dk(L)}<div class="p5-mx">${fader(ctx, id, L, vol, mix)}${vu(L.on && play)}${vu(R.on && play)}${fader(ctx, id, R, vol, mix)}</div>${dk(R)}</div>
      <div class="mx-xf p5-xf"><span class="xf-t"></span><span class="xf-k" style="left:${xf}%"></span></div>
      <div class="pdj-pl${ps.party ? "" : " lock"}"><small>${esc(T(ctx, "Party light"))}</small>${lights(true)}</div><div class="p5-ft" data-dj-ft>${label}</div></div>`;
  }

  // "page" (the Selskab popup) and "pop" (the kitchen's Musik popup)
  const knobs = (d) => `<div class="djm-ch">${kn("TRIM")}${kn("HI")}${kn("MID")}${kn("LOW", "lowk", d.low)}${kn("FILTER", "flt")}</div>`;
  const mixer = `<div class="djm"><div class="djm-top">${knobs(L)}<div class="djm-mid">${kn("MASTER")}
      <div class="djm-pl${ps.party ? "" : " lock"}"><small>PARTY LIGHT</small>${lights(false)}</div>
      <button class="djm-party${ps.party ? " on" : ""}" data-act="py-mode" aria-pressed="${!!ps.party}" aria-label="${esc(T(ctx, "Party mode"))}">PARTY</button></div>${knobs(R)}</div>
    <div class="djm-pads"${pa(false)}>${PADS.map((k) => `<i style="--k:${k}"></i>`).join("")}</div>
    <div class="djm-fd">${fader(ctx, id, L, vol, mix)}${vu(L.on && play)}${vu(R.on && play)}${fader(ctx, id, R, vol, mix)}</div>
    <div class="mx-xf djm-xf"${pa(false)}><span class="xf-t"></span><span class="xf-k" style="left:${xf}%"></span></div></div>`;
  return `<section class="${root} dj3${size === "pop" ? " big" : ""}" aria-label="${esc(T(ctx, "DJ-pulten"))}">${cdj(ctx, id, L)}${mixer}${cdj(ctx, id, R)}
    <div class="dj3-foot"><span>${esc(T(ctx, LINE[ps.light] || LINE.fra))}</span><b data-dj-ft>${label}</b></div></section>`;
}

/* ---------------------------------------------------------------- Musik (phone and PC): the desk in the player card */
const partyLabel = (ctx, ps) => (ps.party ? (ps.mode === "auto" ? T(ctx, "Party · auto") : T(ctx, "Party til")) : T(ctx, "Party"));
/* The Party button (on a party's day): turns party mode on and off. cls: ph-party (phone card), kf-party (popup tab) */
export function partyButton(ctx, cls = "ph-party") {
  const ps = ctx.data?.party || {};
  if (!ps.active) return "";
  return `<button class="${cls}${ps.party ? " on" : ""}" data-act="py-mode" aria-pressed="${!!ps.party}">${esc(partyLabel(ctx, ps))}</button>`;
}
/* Musik's player card while a party runs: the Party button on it, and in party mode the desk where the record player
   is. card() draws Musik's own card. "" when no party runs (Musik draws as always). */
export function musicHero(ctx, lead, card) {
  const ps = ctx.data?.party || {};
  if (!ps.active) return "";
  let h = card();
  if (!h || !h.includes('class="dk-card')) return "";
  const btn = partyButton(ctx, "ph-party");
  h = h.replace(/<section class="dk-card([^"]*)"([^>]*)>/, (m0, c, rest) => `<section class="dk-card${c}${ps.party ? " sx-party" : ""}"${rest}>${btn}`);
  if (ps.party) h = h.replace(/<div class="dk-stage">[\s\S]*?<\/div><div class="dk-side">/, () => `<div class="dk-stage dj5-stage">${deskHtml(ctx, lead, "phone")}</div><div class="dk-side">`);
  return h;
}

/* ---------------------------------------------------------------- the kitchen's Musik popup in party mode */
/* The bigger desk, and the queue under it in two columns. qh: the popup's own queue rows (kf-qi buttons). */
export function musicPop(ctx, id, qh) {
  return `<div class="kfm-party dj5-pop">${deskHtml(ctx, id, "pop")}<div class="dj5-qbox"><h3 class="dj5-qh">${esc(T(ctx, "Næste i køen"))}</h3><div class="dj5-ql">${qh || `<p class="kf-pnone sm">${esc(T(ctx, "Køen er tom."))}</p>`}</div></div></div>`;
}

/* ---------------------------------------------------------------- keeping it moving */
const ROOTS = new Map(); // shadow root → ctx
let TICK = null;
const ENDS = new Set();
function ensure(ctx) {
  const root = ctx?.root;
  if (!root?.querySelectorAll) return;
  const had = ROOTS.has(root);
  ROOTS.set(root, ctx);
  if (!had && typeof MutationObserver !== "undefined") {
    // a new or changed desk gets the song's time before it is painted
    new MutationObserver((recs) => {
      for (const r of recs) {
        const t = r.target;
        if (t.nodeType === 1 && (t.closest?.(".dj5") || (r.type === "childList" && [...r.addedNodes].some((n) => n.nodeType === 1 && (n.classList?.contains("dj5") || n.querySelector?.(".dj5")))))) {
          sync(root);
          return;
        }
      }
    }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  }
  if (!TICK) TICK = setInterval(tick, 1000);
}
/* The mix is over: draw again, so the old deck stops and shows the next song. */
function scheduleEnd(ctx, D) {
  if (ENDS.has(D)) return;
  ENDS.add(D);
  setTimeout(() => {
    ENDS.delete(D);
    for (const c of ROOTS.values()) c.render?.(true);
  }, Math.max(0, MIX - (Date.now() - D.mixAt)) + 60);
}
function tick() {
  for (const [root, ctx] of ROOTS) {
    if (!root.isConnected && !root.host?.isConnected) {
      ROOTS.delete(root);
      continue;
    }
    if (ctx && root.querySelector(".dj5")) sync(root);
  }
  if (!ROOTS.size) {
    clearInterval(TICK);
    TICK = null;
  }
}
const RM = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const MOVE = new Set(["dj5Scroll", "dj5Played", "dj5Prog"]);
/* Each deck's counters and moving parts follow its song's position (and the platters one clock). */
export function sync(root) {
  const now = Date.now(), still = RM();
  for (const dk of root.querySelectorAll("[data-dj-p0]")) {
    const run = dk.dataset.djRun === "1", on = dk.dataset.djOn === "1", dur = +dk.dataset.djDur || 0;
    let p = +dk.dataset.djP0 + (run ? (now - +dk.dataset.djT0) / 1000 : 0);
    if (dur) p = Math.min(p, dur);
    const el = dk.querySelector("[data-dj-el]");
    if (el && on) {
      const v = mmss(p);
      if (el.textContent !== v) el.textContent = v;
    }
    const rem = dk.querySelector("[data-dj-rem]");
    if (rem && on && dur) {
      const v = `-${mmss(Math.max(0, dur - p))}`;
      if (rem.textContent !== v) rem.textContent = v;
    }
    if (still || typeof dk.getAnimations !== "function") continue;
    const at = (dur ? p : p % LOOP) * 1000;
    for (const an of dk.getAnimations({ subtree: true })) {
      const n = an.animationName;
      if (MOVE.has(n)) {
        if (Math.abs((an.currentTime || 0) - at) > 250) an.currentTime = at;
      } else if (n === "dj5Spin" && an.playState === "running") {
        const want = (now - EPOCH) % SPIN, cur = (an.currentTime || 0) % SPIN;
        const off = Math.abs(cur - want);
        if (Math.min(off, SPIN - off) > 80) an.currentTime = want;
      }
    }
  }
}

export const inputs = {
  /* the live channel's fader: the volume, sent when it is let go */
  "dj-vol": (el, ev, ctx) => {
    const b = el.parentElement?.querySelector("b");
    if (b) b.style.top = `${Math.round(8 + (1 - el.value / 100) * 54)}%`;
    if (ev.type === "change") ctx.call("media_player", "volume_set", { entity_id: el.dataset.id, volume_level: el.value / 100 });
  },
};

export const en = {
  "Mixer ud": "Mixing out",
  "Mixer ind": "Mixing in",
  "Intet spiller": "Nothing playing",
  "Mix over nu": "Mix over now",
  "Mix til næste nummer": "Mix to the next song",
  "Pause eller afspil": "Pause or play",
  "Start nummeret forfra": "Start the song again",
  "Musikken er skruet ned: {n} taler": "The music is turned down: {n} is speaking",
  "Laver talen …": "Making the speech …",
  "På pause": "Paused",
  "Mixer over til {t}": "Mixing over to {t}",
  "Mixer automatisk til næste nummer": "Mixes to the next song by itself",
  "Party light": "Party light",
  "DJ-pulten": "The DJ desk",
  "Party": "Party",
  "Party til": "Party on",
  "Party · auto": "Party · auto",
  "Næste i køen": "Next in the queue",
  "Køen er tom.": "The queue is empty.",
  "Afspil": "Play",
  "Lyset følger scenen": "The light follows the scene",
  "Varme middagsfarver, der glider helt stille, lampe for lampe": "Warm dinner colours gliding slowly, lamp by lamp",
  "Farverne går som en bølge fra lampe til lampe": "The colours move like a wave from lamp to lamp",
  "Lyset ånder i takt med musikken": "The light breathes with the music",
  "Hver lampe skifter farve på slaget": "Each lamp changes colour on the beat",
  "Kun farvelamperne er tændt. Hårde skift og blink, højst to i sekundet": "Only the colour lamps are on. Hard changes and flashes, at most two a second",
};

/* ---------------------------------------------------------------- the look (prototype 5's desk) */
export const css = `
.dj5, .dj5 * { box-sizing: border-box; }
.dj5 button { font: inherit; color: inherit; -webkit-tap-highlight-color: transparent; }
.dj5 .vu { display: flex; flex-direction: column-reverse; gap: 2px; width: 12px; }
.dj5 .vu i { height: 4px; border-radius: 2px; background: #2B2742; }
.dj5 .vu.on i { animation: vuBar5 1.2s ease-in-out infinite alternate; background: #5CE1A6; }
.dj5 .vu.on i:nth-child(n+6) { background: #F2B01E; } .dj5 .vu.on i:nth-child(n+9) { background: #FF5C7A; }
@keyframes vuBar5 { from { opacity: .15; } to { opacity: 1; } }
.dj5 .mx-xf { position: relative; width: 150px; height: 26px; }
.dj5 .xf-t { position: absolute; left: 0; right: 0; top: 11px; height: 4px; border-radius: 2px; background: #2B2742; }
.dj5 .xf-k { position: absolute; top: 2px; width: 20px; height: 22px; margin-left: -10px; border-radius: 6px; background: linear-gradient(#F3F1FA, #A8A2C8); box-shadow: 0 2px 6px rgba(0,0,0,.5); transition: left 4.4s cubic-bezier(.45,0,.55,1); }
.dj5 .kn { position: relative; display: block; width: 20px; height: 20px; border-radius: 50%; background: radial-gradient(circle at 40% 35%, #55505F, #1F1D25); box-shadow: 0 2px 4px rgba(0,0,0,.6), inset 0 0 0 1px rgba(255,255,255,.12); transform: rotate(var(--r, 0deg)); transition: transform 4.4s cubic-bezier(.45,0,.55,1); }
.dj5 .kn i { position: absolute; left: 50%; top: 2px; width: 2px; height: 7px; margin-left: -1px; border-radius: 1px; background: #fff; }
.dj5 .kn.flt { width: 22px; height: 22px; background: radial-gradient(circle at 40% 35%, #E9E7F1, #8E8A9C); }
.dj5 .kn.flt i { background: #16131F; }
.dj5 .chf { position: relative; display: block; width: 8px; border-radius: 4px; background: #07070A; box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
.dj5 .chf b { position: absolute; left: -7px; right: -7px; height: 12px; border-radius: 3px; background: linear-gradient(#F3F1FA, #9C98AB); box-shadow: 0 2px 5px rgba(0,0,0,.6); transition: top 4.4s cubic-bezier(.45,0,.55,1); pointer-events: none; }
.dj5 .chf.vol b { transition: top .15s; }
/* the volume: an invisible slider turned on its side over the fader */
.dj5 .chf input { position: absolute; left: 50%; top: 50%; width: var(--fh, 62px); height: 30px; margin: 0; transform: translate(-50%, -50%) rotate(-90deg); opacity: 0; cursor: ns-resize; -webkit-appearance: none; appearance: none; background: none; touch-action: none; }
.dj5 .chf input::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 30px; }
.dj5 .chf input::-moz-range-thumb { width: 14px; height: 30px; border: 0; }
.dj5 .cdj-tag { flex: none; font-size: 9px; font-weight: 900; letter-spacing: .04em; text-transform: uppercase; padding: 2px 6px; border-radius: 4px; background: rgba(255,255,255,.08); color: #B4AECB; white-space: nowrap; }
.dj5 .dlive .cdj-tag, .dj5 .dlive.cdj-tag { background: #2ED47A; color: #05120A; }
.dj5 .din .cdj-tag { background: #FFC53D; color: #1F1600; }
.dj5 .dout .cdj-tag { background: #2ED47A; color: #05120A; opacity: .75; }
/* the waveform scrolls past the red playhead in the song's time; what has played is gold */
.dj5 .cdj-wv { position: absolute; left: 0; top: 0; height: 100%; width: 300%; }
.dj5 .cdj-wv span { position: absolute; top: 0; bottom: 0; left: 16.667%; width: 66.667%; }
.dj5 .cdj-wv svg { width: 100%; height: 100%; display: block; }
.dj5 .cdj-gold { clip-path: inset(0 100% 0 0); }
.dj5 .cdj-ph { position: absolute; left: 50%; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: #FF3B4E; box-shadow: 0 0 6px #FF3B4E; }
.dj5 .dlive .cdj-wv, .dj5 .din .cdj-wv { animation-name: dj5Scroll; animation-timing-function: linear; animation-fill-mode: forwards; }
.dj5 .dlive .cdj-gold, .dj5 .din .cdj-gold { animation-name: dj5Played; animation-duration: inherit; animation-timing-function: linear; animation-fill-mode: forwards; }
.dj5 .dlive .cdj-ovp, .dj5 .din .cdj-ovp { animation-name: dj5Prog; animation-timing-function: linear; animation-fill-mode: forwards; }
@keyframes dj5Scroll { from { transform: translateX(0); } to { transform: translateX(-66.667%); } }
@keyframes dj5Played { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
@keyframes dj5Prog { from { width: 0; } to { width: 100%; } }
/* the jog wheel: the platter spins while its song plays or mixes in */
.dj5 .cdj-jog { position: relative; display: block; width: 100%; max-width: 156px; aspect-ratio: 1; margin: 0 auto; border: 0; padding: 0; border-radius: 50%; background: radial-gradient(circle, #2B2A31 57%, #121116 58%, #1F1E25 69%, #0A0A0D 70%); box-shadow: 0 8px 18px rgba(0,0,0,.6), inset 0 0 0 1px rgba(255,255,255,.06); cursor: pointer; }
.dj5 span.cdj-jog { cursor: default; }
.dj5 .cdj-ring { position: absolute; inset: 3%; border-radius: 50%; background: repeating-conic-gradient(rgba(255,255,255,.12) 0 3deg, transparent 3deg 9deg); -webkit-mask: radial-gradient(circle, transparent 63%, #000 64% 71%, transparent 72%); mask: radial-gradient(circle, transparent 63%, #000 64% 71%, transparent 72%); }
.dj5 .dlive .cdj-ring, .dj5 .din .cdj-ring { background: repeating-conic-gradient(#FFB020 0 3deg, transparent 3deg 9deg); }
.dj5 .cdj-plat { position: absolute; inset: 20%; border-radius: 50%; background: radial-gradient(circle, #0F0F14 0 42%, #1C1B22 43%); box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
.dj5 .dlive .cdj-plat, .dj5 .din .cdj-plat { animation: dj5Spin 4.5s linear infinite; }
@keyframes dj5Spin { to { transform: rotate(360deg); } }
.dj5 .cdj-lab { position: absolute; inset: 25%; overflow: hidden; border-radius: 50%; background: #0F0F14; box-shadow: 0 0 0 3px #0A0A0E, 0 0 0 5px rgba(46,120,255,.7), 0 0 16px color-mix(in srgb, var(--a) 60%, transparent); }
.dj5 .cdj-lab img, .dj5 .cdj-lab svg { display: block; width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
.dj5 .cdj-mark { position: absolute; left: 50%; top: 4%; width: 3px; height: 15%; margin-left: -1.5px; border-radius: 2px; background: #fff; opacity: .85; }
.dj5 .cdj-cue, .dj5 .cdj-play { width: 32px; height: 32px; border: 0; border-radius: 50%; display: grid; place-items: center; font: 900 8.5px var(--font-body); color: #E6E3F3; background: #16151B; cursor: pointer; padding: 0; }
.dj5 .cdj-cue { box-shadow: inset 0 0 0 2.5px #B97A0C; }
.dj5 .cdj-play { box-shadow: inset 0 0 0 2.5px #26703F; }
.dj5 .cdj-play::before { content: ""; border-left: 8px solid #E6E3F3; border-top: 5.5px solid transparent; border-bottom: 5.5px solid transparent; margin-left: 3px; }
.dj5 .dlive .cdj-play { box-shadow: inset 0 0 0 2.5px #2ED47A, 0 0 12px rgba(46,212,122,.75); }
.dj5 .din .cdj-cue, .dj5 .didle .cdj-cue { box-shadow: inset 0 0 0 2.5px #FFB020, 0 0 10px rgba(255,176,32,.6); }
.dj5 .cdj-hc { display: grid; grid-template-columns: repeat(8, 1fr); gap: 4px; }
.dj5 .cdj-hc i { height: 9px; border-radius: 2px; background: #15141A; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--k) 70%, transparent); }
.dj5 .dlive .cdj-hc i { background: color-mix(in srgb, var(--k) 35%, #15141A); }
.dj5.paused .cdj-plat, .dj5.paused .cdj-wv, .dj5.paused .cdj-gold, .dj5.paused .cdj-ovp, .dj5.paused .vu i { animation-play-state: paused !important; }
/* a deck that waits is dimmed (a shade over it, not a filter) */
.dj5 .didle { position: relative; }
.dj5 .didle::after { content: ""; position: absolute; inset: 0; border-radius: inherit; background: rgba(6,6,10,.2); pointer-events: none; }
.dj5 .didle .cdj-jog, .dj5 .didle button { position: relative; z-index: 1; }
/* ---- the big desk (the Selskab popup, the kitchen's Musik popup) */
.dj3 { position: relative; display: grid; grid-template-columns: minmax(0,1fr) 232px minmax(0,1fr); gap: 10px; padding: 12px 12px 32px; border-radius: 22px; background: linear-gradient(180deg, #1C1B21, #0D0D11); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07), inset 0 1px 0 rgba(255,255,255,.08), 0 20px 40px rgba(0,0,0,.45); color: #E9E7F2; font-family: var(--font-body); flex: none; }
.dj3 .cdj { display: flex; flex-direction: column; gap: 7px; padding: 8px; border-radius: 14px; min-width: 0; background: linear-gradient(180deg, #26252C, #18171D); box-shadow: inset 0 0 0 1px rgba(255,255,255,.06), 0 4px 10px rgba(0,0,0,.4); }
.dj3 .cdj-scr { border-radius: 8px; padding: 6px 7px 5px; background: #04050A; box-shadow: inset 0 0 0 2px #2E2D35, 0 0 0 1px #000; }
.dj3 .cdj-hd { display: flex; align-items: center; gap: 6px; min-width: 0; }
.dj3 .cdj-hd b { flex: 1; min-width: 0; font-size: 12px; font-weight: 800; color: #F2F0FA; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dj3 .cdj-bpm { flex: none; font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; color: #fff; padding: 0 5px; border-radius: 4px; box-shadow: inset 0 0 0 1px rgba(255,255,255,.35); }
.dj3 .cdj-sub { display: flex; align-items: center; gap: 6px; margin-top: 2px; font-size: 10px; font-weight: 700; color: #8F89B0; }
.dj3 .cdj-sub small { flex: 1; min-width: 0; font-size: inherit; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dj3 .cdj-tm { color: #F2F0FA; font-variant-numeric: tabular-nums; }
.dj3 .cdj-wave { position: relative; height: 40px; margin: 5px 0 4px; overflow: hidden; border-radius: 3px; background: #090A10; }
.dj3 .cdj-ov { position: relative; height: 12px; border-radius: 2px; overflow: hidden; background: #090A10; }
.dj3 .cdj-ov svg { width: 100%; height: 100%; display: block; opacity: .7; }
.dj3 .cdj-ovp { position: absolute; left: 0; top: 0; bottom: 0; width: 0; background: rgba(255,177,59,.35); border-right: 2px solid #FF3B4E; }
.dj3 .cdj-body { display: grid; grid-template-columns: 34px minmax(0,1fr) 22px; align-items: center; gap: 6px; }
.dj3 .cdj.R .cdj-body { grid-template-columns: 22px minmax(0,1fr) 34px; }
.dj3 .cdj.R .cdj-lc { order: 3; } .dj3 .cdj.R .cdj-tp { order: 1; } .dj3 .cdj.R .cdj-jog { order: 2; }
.dj3 .cdj-lc { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 10px; align-self: end; padding-bottom: 4px; }
.dj3 .cdj-tp { display: flex; flex-direction: column; align-items: center; gap: 4px; align-self: stretch; justify-content: center; }
.dj3 .cdj-tp small, .dj3 .djm-k small { font-size: 6.5px; font-weight: 900; letter-spacing: .06em; color: #77718F; }
.dj3 .cdj-tp span { position: relative; width: 8px; flex: 1; max-height: 96px; border-radius: 4px; background: #08080B; box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
.dj3 .cdj-tp i { position: absolute; left: -6px; right: -6px; top: 46%; height: 12px; border-radius: 2px; background: linear-gradient(#F0EEF6, #8F8C9C); }
.dj3 .djm { display: flex; flex-direction: column; gap: 7px; padding: 9px; border-radius: 14px; background: linear-gradient(180deg, #1E1D24, #111015); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); }
.dj3 .djm-top { display: grid; grid-template-columns: 36px minmax(0,1fr) 36px; gap: 6px; }
.dj3 .djm-ch { display: flex; flex-direction: column; align-items: center; gap: 3px; }
.dj3 .djm-k { display: flex; flex-direction: column; align-items: center; gap: 1px; }
.dj3 .djm-mid { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.dj5 .djm-pl, .dj5 .mb5-pl, .dj5 .pdj-pl { width: 100%; display: flex; flex-direction: column; gap: 4px; }
.dj3 .djm-pl { padding: 6px; border-radius: 10px; background: #0B0B0F; box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); }
.dj3 .djm-pl > small { font-size: 7.5px; font-weight: 900; letter-spacing: .12em; color: #B9A6FF; text-align: center; }
.dj5 .djm-plb { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 4px; }
.dj5 .djm-plb.six { grid-template-columns: repeat(6, minmax(0,1fr)); }
.dj5 .djm-lb { display: flex; align-items: center; gap: 4px; height: 24px; padding: 0 5px; border: 0; border-radius: 5px; font: 800 9.5px var(--font-body); color: #C8C2E6; background: #1A1920; box-shadow: inset 0 -2px 0 rgba(0,0,0,.4); cursor: pointer; white-space: nowrap; overflow: hidden; }
.dj5 .djm-lb i { flex: none; width: 7px; height: 7px; border-radius: 50%; background: #3A3848; }
.dj5 .djm-lb.m1 i { background: #FF8A3D; } .dj5 .djm-lb.m2 i { background: #00E5FF; } .dj5 .djm-lb.m3 i { background: #FF00D4; } .dj5 .djm-lb.m4 i { background: #FFE600; } .dj5 .djm-lb.m5 i { background: #FF0040; }
.dj5 .djm-lb.on { color: #fff; background: #2A2733; box-shadow: inset 0 0 0 1.5px #B9A6FF; }
.dj5 .djm-lb.on i { box-shadow: 0 0 8px currentColor, 0 0 6px #fff; }
.dj5 .djm-lb.on.m3 i, .dj5 .djm-lb.on.m4 i, .dj5 .djm-lb.on.m5 i { animation: padBeat5 calc(var(--beat, .5s) * 2) steps(1, end) infinite; }
.dj5 .lock .djm-lb { opacity: .45; }
.dj3 .djm-party { width: 100%; height: 26px; border: 0; border-radius: 6px; font: 900 10px var(--font-body); letter-spacing: .2em; color: #C8C2E6; background: #1A1920; box-shadow: inset 0 0 0 1.5px #3A3848; cursor: pointer; }
.dj3 .djm-party.on { color: #fff; background: linear-gradient(135deg, #FF4FD8, #6E4AFF); box-shadow: 0 0 14px rgba(255,79,216,.55); }
.dj3 .djm-pads { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
.dj3 .djm-pads i { height: 15px; border-radius: 3px; background: var(--k); opacity: .28; box-shadow: inset 0 -2px 0 rgba(0,0,0,.25); }
.dj3:not(.paused) .djm-pads i { animation: padBeat5 calc(var(--beat, .5s) * 8) steps(1, end) infinite; }
.dj3 .djm-pads i:nth-child(4n+2) { animation-delay: calc(var(--beat, .5s) * -2) !important; }
.dj3 .djm-pads i:nth-child(4n+3) { animation-delay: calc(var(--beat, .5s) * -4) !important; }
.dj3 .djm-pads i:nth-child(4n+4) { animation-delay: calc(var(--beat, .5s) * -6) !important; }
@keyframes padBeat5 { 0% { opacity: 1; box-shadow: 0 0 10px var(--k); } 25%, 100% { opacity: .3; box-shadow: none; } }
.dj3 .djm-fd { display: flex; align-items: stretch; justify-content: center; gap: 10px; height: 62px; }
.dj3 .djm-fd .vu { height: 62px; width: 10px; }
.dj3 .djm-xf { width: 100%; max-width: 170px; margin: 0 auto; }
.dj3 .dj3-foot { position: absolute; left: 14px; right: 14px; bottom: 9px; display: flex; justify-content: space-between; gap: 10px; font-size: 11.5px; font-weight: 700; color: #8F89B0; }
.dj3 .dj3-foot span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.dj3 .dj3-foot b { color: #C8C2E6; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: none; max-width: 60%; }
.dj3.mixing .dj3-foot b { color: #FFB020; }
/* the kitchen's Musik popup: a bigger desk (prototype 5: lower than prototype 4, more room for the queue) */
.dj3.big { grid-template-columns: minmax(0,1fr) 300px minmax(0,1fr); gap: 14px; padding: 12px 12px 30px; }
.dj3.big .cdj-scr { padding: 10px 12px 8px; }
.dj3.big .cdj-hd b { font-size: 17px; }
.dj3.big .cdj-bpm { font-size: 24px; }
.dj3.big .cdj-sub { font-size: 12px; }
.dj3.big .cdj-hc { margin: 4px 0; }
.dj3.big .cdj-body { grid-template-columns: 46px minmax(0,1fr) 28px; }
.dj3.big .cdj.R .cdj-body { grid-template-columns: 28px minmax(0,1fr) 46px; }
.dj3.big .cdj-jog { max-width: 148px; }
.dj3.big .cdj-cue, .dj3.big .cdj-play { width: 42px; height: 42px; font-size: 10px; }
.dj3.big .cdj-tp span { width: 10px; }
.dj3.big .djm-lb { height: 30px; font-size: 11.5px; }
.dj5-pop { display: flex; flex-direction: column; gap: 12px; color: #F3F1FA; }
.dj5-qbox { background: rgba(255,255,255,.05); border-radius: 20px; padding: 12px 16px; }
.dj5-qh { margin: 2px 0 8px; font-size: 13px; font-weight: 900; letter-spacing: .1em; text-transform: uppercase; }
.dj5-ql { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 4px 18px; max-height: 240px; overflow-y: auto; }
.kf-party { height: 44px; padding: 0 16px; border: 0; border-radius: 22px; font: 800 14px var(--font-body); color: #E6E2F8; background: transparent; cursor: pointer; }
.kf-party.on, .kf-party.on[aria-pressed="true"] { color: #fff !important; background: linear-gradient(135deg, #FF4FD8, #6E4AFF) !important; box-shadow: 0 0 16px rgba(255,79,216,.45) !important; }
/* ---- the kitchen's big Musik card */
.mb5 { position: relative; height: 100%; display: grid; grid-template-columns: minmax(0,1fr) 72px minmax(0,1fr); grid-template-rows: minmax(0,1fr) auto auto; gap: 8px 10px; padding: 10px; margin: 0 -4px; border-radius: 18px; background: linear-gradient(180deg, #1C1B21, #0D0D11); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); color: #E9E7F2; font-family: var(--font-body); }
.mb5-dk { display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 0; min-height: 0; }
.mb5-dk.didle { border-radius: 8px; }
.mb5-scr { width: 100%; display: grid; grid-template-columns: auto minmax(0,1fr) auto; align-items: center; gap: 4px 5px; padding: 5px 6px; border-radius: 7px; background: #04050A; box-shadow: inset 0 0 0 1.5px #2E2D35; }
.mb5-scr b { font-size: 11px; font-weight: 800; color: #F2F0FA; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mb5-scr em { font-style: normal; font-size: 12px; font-weight: 800; font-variant-numeric: tabular-nums; color: #fff; }
.mb5-scr .cdj-tag { font-size: 8px; padding: 1px 4px; }
.dj5 .mb5-wv { grid-column: 1 / -1; position: relative; height: 22px; overflow: hidden; border-radius: 3px; background: #090A10; }
.mb5 .cdj-jog { width: min(112px, 100%); max-width: 112px; flex: none; margin: auto; }
.mb5-mx { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; }
.mb5-vu { display: flex; gap: 4px; height: 78px; }
.mb5-vu .vu { width: 8px; height: 78px; }
.mb5-mx .mx-xf { width: 64px; }
.mb5-pp { display: flex; gap: 4px; }
.mb5-pp button { width: 30px; height: 30px; border: 0; border-radius: 9px; display: grid; place-items: center; background: #1A1920; color: #fff; cursor: pointer; padding: 0; }
.mb5-pp .ic { width: 14px; height: 14px; }
.mb5-pl { grid-column: 1 / -1; }
.mb5-pl > small, .pdj-pl > small { font-size: 8px; font-weight: 900; letter-spacing: .12em; text-transform: uppercase; color: #B9A6FF; }
.mb5-pl .djm-lb { justify-content: center; height: 26px; }
.mb5-ft { grid-column: 1 / -1; font-size: 10.5px; font-weight: 700; color: #8F89B0; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dj5.mixing .mb5-ft, .dj5.mixing .p5-ft { color: #FFB020; }
/* ---- the kitchen's small Musik card */
.ms5 { position: relative; display: flex; align-items: center; justify-content: center; gap: 2px; width: 100%; min-height: 70px; padding: 2px 4px 14px; flex-wrap: nowrap; }
.kl-art .ms5 { position: absolute; inset: 0; min-height: 0; }
.ms5-d { flex: 1; min-width: 0; display: grid; place-items: center; }
.ms5 .cdj-jog { max-width: 52px; width: 100%; box-shadow: 0 4px 10px rgba(0,0,0,.6); }
.ms5 .didle::after { border-radius: 50%; inset: auto; width: 52px; max-width: 100%; aspect-ratio: 1; }
.ms5-vu { display: flex; gap: 2px; height: 40px; flex: none; }
.ms5-vu .vu { width: 5px; height: 40px; }
.ms5-xf { position: absolute; left: 30%; right: 30%; bottom: 6px; height: 4px; border-radius: 2px; background: #08080B; box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); }
.ms5-xf b { position: absolute; top: -4px; width: 10px; height: 12px; margin-left: -5px; border-radius: 2px; background: linear-gradient(#F0EEF6, #8F8C9C); transition: left 4.5s linear; }
/* ---- Musik on the phone and PC: the desk in the player card */
.dk-card .ph-party { position: absolute; top: 12px; right: 12px; z-index: 5; height: 32px; padding: 0 12px; border: 0; border-radius: 16px; font: 800 12.5px var(--font-body); color: #E6E2F8; background: rgba(255,255,255,.12); cursor: pointer; }
.dk-card .ph-party.on { color: #fff; background: linear-gradient(135deg, #FF4FD8, #6E4AFF); box-shadow: 0 0 14px rgba(255,79,216,.5); }
.dk-card { position: relative; }
.dk-card.sx-party { box-shadow: 0 0 0 1.5px rgba(255,79,216,.55), 0 10px 30px rgba(110,74,255,.25) !important; }
.dk-card.sx-party .dk-stage.dj5-stage { height: auto !important; aspect-ratio: auto !important; background: none !important; padding-top: 34px; }
.pdj.p5 { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 20px; background: linear-gradient(180deg, #1C1B21, #0D0D11); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); color: #E9E7F2; font-family: var(--font-body); width: 100%; }
.p5-top { display: grid; grid-template-columns: minmax(0,1fr) 54px minmax(0,1fr); gap: 8px; }
.p5-dk { display: flex; flex-direction: column; gap: 6px; min-width: 0; align-items: center; }
.p5-dk.didle { border-radius: 8px; }
.p5-scr { width: 100%; display: flex; flex-direction: column; gap: 2px; padding: 6px 7px; border-radius: 8px; background: #04050A; box-shadow: inset 0 0 0 1.5px #2E2D35; }
.p5-hd { display: flex; align-items: center; justify-content: space-between; }
.p5-hd em { font-style: normal; font-size: 13px; font-weight: 800; color: #fff; font-variant-numeric: tabular-nums; }
.p5-scr b { font-size: 11.5px; font-weight: 800; color: #F2F0FA; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.p5-scr small { font-size: 9.5px; font-weight: 700; color: #8F89B0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.p5-scr .mb5-wv { margin-top: 3px; }
.p5-dk .cdj-hc { width: 100%; grid-template-columns: repeat(4, 1fr); }
.p5 .cdj-jog { max-width: 124px; }
.p5-cp { display: flex; gap: 10px; }
.p5-cp .cdj-cue, .p5-cp .cdj-play { width: 36px; height: 36px; }
.p5-mx { display: flex; justify-content: center; align-items: stretch; gap: 4px; padding-top: 30px; height: 150px; }
.p5-mx .chf { height: 120px; --fh: 120px; }
.p5-mx .vu { height: 120px; width: 7px; }
.p5-xf { width: 46%; align-self: center; }
.pdj .djm-lb { height: 30px; justify-content: center; flex-direction: column; gap: 2px; font-size: 9px; padding: 0 2px; }
.p5-ft { font-size: 10.5px; font-weight: 700; color: #8F89B0; text-align: center; }
@media (min-width: 900px) { .dk-card.sx-party .dk-stage.dj5-stage { padding-top: 40px; } }
/* Let's popups stand still (hv-kokken-fuld.js .kl-still), but the desk moves, as the record does */
@media (prefers-reduced-motion: no-preference) {
  .kl-still .dj5 .dlive .cdj-plat, .kl-still .dj5 .din .cdj-plat { animation-name: dj5Spin !important; animation-duration: 4.5s !important; animation-timing-function: linear !important; animation-iteration-count: infinite !important; }
  .kl-still .dj5 .dlive .cdj-wv, .kl-still .dj5 .din .cdj-wv { animation-name: dj5Scroll !important; animation-timing-function: linear !important; animation-fill-mode: forwards !important; }
  .kl-still .dj5 .dlive .cdj-gold, .kl-still .dj5 .din .cdj-gold { animation-name: dj5Played !important; animation-duration: inherit !important; animation-timing-function: linear !important; animation-fill-mode: forwards !important; }
  .kl-still .dj5 .dlive .cdj-ovp, .kl-still .dj5 .din .cdj-ovp { animation-name: dj5Prog !important; animation-timing-function: linear !important; animation-fill-mode: forwards !important; }
  .kl-still .dj5 .vu.on i { animation-name: vuBar5 !important; animation-timing-function: ease-in-out !important; animation-iteration-count: infinite !important; animation-direction: alternate !important; }
  .kl-still .dj3:not(.paused) .djm-pads i { animation-name: padBeat5 !important; animation-duration: calc(var(--beat, .5s) * 8) !important; animation-timing-function: steps(1, end) !important; animation-iteration-count: infinite !important; }
  .kl-still .dj5 .djm-lb.on.m3 i, .kl-still .dj5 .djm-lb.on.m4 i, .kl-still .dj5 .djm-lb.on.m5 i { animation-name: padBeat5 !important; animation-duration: calc(var(--beat, .5s) * 2) !important; animation-timing-function: steps(1, end) !important; animation-iteration-count: infinite !important; }
  .kl-still .dj5 .xf-k { transition: left 4.4s cubic-bezier(.45,0,.55,1) !important; }
  .kl-still .dj5 .chf b, .kl-still .dj5 .kn { transition: top 4.4s cubic-bezier(.45,0,.55,1), transform 4.4s cubic-bezier(.45,0,.55,1) !important; }
}
/* still: no motion; the waveform and the overview show where the song is */
@media (prefers-reduced-motion: reduce) {
  .dj5 .cdj-wv, .dj5 .cdj-gold, .dj5 .cdj-ovp, .dj5 .cdj-plat, .dj5 .djm-pads i, .dj5 .vu.on i, .dj5 .djm-lb.on i { animation: none !important; }
  .dj5 .xf-k, .dj5 .ms5-xf b, .dj5 .chf b, .dj5 .kn { transition: none !important; }
  .dj5 [data-dj-on="1"] .cdj-wv { transform: translateX(calc(var(--dj-pr, 0) * -66.667%)); }
  .dj5 [data-dj-on="1"] .cdj-gold { clip-path: inset(0 calc(100% - var(--dj-pr, 0) * 100%) 0 0); }
  .dj5 [data-dj-on="1"] .cdj-ovp { width: calc(var(--dj-pr, 0) * 100%); }
}
`;
