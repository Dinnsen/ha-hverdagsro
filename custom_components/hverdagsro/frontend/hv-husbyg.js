/* Hverdagsro – Husbygger (0.58): everything about the house in one place. Design canvas "runde 5: Samlet
   Husbygger", version 2 (F–I) and the 3D build (B).

   Four parts, at the top of each:
     Oversigt  (view "hus")            what the family has made – the drawing, the 3D house, the photo from the
                                        front, the photo from above, EV Planner's drawn house – each with its status
                                        and what uses it; and "Hvad vises hvor": the family's own choice of what the
                                        top of the pages, the room picker, the rooms and Sikkerhed show
     Tegning   (view "husbygger")      the drawing (hv-house.js), with the same tabs at its top
     3D        (view "hus:3d")         the 3D house: how far a build is, room by room, and the 3D card
     Billeder  (view "hus:forfra" | "hus:oppefra" | "hus:tegnet")
                                        the photo from the front (Husfront), from above (Husbillede, the room picker)
                                        and EV Planner's drawn house and cars (Huset i toppen)
   Familieindstillinger › Hjemmet keeps one card that opens it (linkCard).

   settings.show (validation.py): { top: front|ev|sky, picker: photo|plan, rooms: 3d|plan, sec: 3d|2d }; a part left
   out keeps the old automatic choice. showOf(ctx) reads it; hv-husfront.js, the panel, hv-hjemrum.js, hv-m3.js
   (has3d) and hv-security.js follow it.

   While rooms are built (hv-m3-edit.js rebuildRooms), every open Hverdagsro follows it through
   hverdagsro/build_subscribe; buildNow(ctx) is the build to show (this page's own, or another computer's). */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { houseModel, setTabs } from "./hv-house.js";
import { cfg3, stale3 } from "./hv-m3.js";
import { BUILD } from "./hv-m3-edit.js";
import { card as m3Card } from "./hv-m3-import.js";
import { card as frontCard, on as frontOn } from "./hv-husfront.js";
import { card as aboveCard, cfgOf as aboveCfg, model as aboveModel } from "./hv-husbillede.js";

let C = null;
// EV Planner's house and cars (Huset i toppen) is drawn by hv-settings.js, which hands it over here
let sceneSection = () => "";
export const setScene = (fn) => (sceneSection = fn);
const t = (s, v) => (C ? C.t(s, v) : s);

/* ------------------------------------------------------------------ what is shown where */
export function showOf(ctx) {
  const s = ctx?.data?.settings?.show;
  return s && typeof s === "object" ? s : {};
}

/* ------------------------------------------------------------------ the build, here or on another computer */
const REMOTE = { p: null, got: 0, unsub: null, asking: false };
function watch(ctx) {
  if (REMOTE.unsub || REMOTE.asking || !ctx?.hass?.connection) return;
  REMOTE.asking = true;
  ctx.hass.connection
    .subscribeMessage(
      (msg) => {
        REMOTE.p = msg?.progress || null;
        REMOTE.got = Date.now();
        later(ctx);
      },
      { type: "hverdagsro/build_subscribe" },
    )
    .then((u) => (REMOTE.unsub = u))
    .catch(() => null)
    .finally(() => (REMOTE.asking = false));
}
let tick = 0;
function later(ctx) {
  clearTimeout(tick);
  tick = setTimeout(() => ctx.render?.(), 400);
}
/* { ids, done, now, phase, pct, by, here } while rooms are built, or a finished build for a minute; else null */
export function buildNow(ctx) {
  watch(ctx);
  if (BUILD.on) return { ...BUILD, here: true };
  const p = REMOTE.p, age = Date.now() - REMOTE.got;
  if (!p) return null;
  const running = ["fetch", "read", "room"].includes(p.phase);
  if (running && age < 5 * 60 * 1000) return { ...p, here: false };
  if (!running && age < 60 * 1000) return { ...p, here: false };
  return null;
}
let hooked = false;
function hook(ctx) {
  if (hooked) return;
  hooked = true;
  window.addEventListener("hv-build", () => later(C || ctx));
}

/* ------------------------------------------------------------------ the statuses */
function stats(ctx) {
  const H = houseModel(ctx);
  // the devices, as the drawing counts them: not doors, windows and other openings, not furniture
  const rooms = (H.rooms || []).length, items = (H.items || []).filter((i) => !OPENS.has(i.type) && i.type !== "furn").length, walls = (H.walls || []).length;
  const c3 = cfg3(ctx), n3 = Object.keys(c3.rooms || {}).length, stale = stale3(ctx).length;
  const front = frontOn(ctx), above = aboveCfg(ctx);
  let aboveOn = 0, aboveAll = 0, aboveReady = false;
  if (above && ctx.on("house")) {
    try {
      const M = aboveModel(ctx);
      aboveReady = !!M?.ready;
      aboveOn = M ? M.rooms.filter((r) => r.poly).length : 0;
      aboveAll = rooms;
    } catch (err) {
      /* the picture has not loaded */
    }
  }
  const scene = ctx.data?.settings?.scene || {};
  return { rooms, items, walls, n3, stale, kept: !!c3.file?.kept, drawn3: !!c3.file?.drawn, size3: c3.file?.size || 0, front, above, aboveOn, aboveAll, aboveReady, ev: scene.house || "", cars: (scene.cars || []).length };
}
const OPENS = new Set(["door", "window", "port"]);
const pill = (txt, kind) => `<span class="hbg-pill ${kind}">${esc(txt)}</span>`;

/* the tabs at the top of every part (also of the drawing in hv-house.js) */
export function houseTabs(ctx, cur, inDrawing = false) {
  C = ctx;
  const S = stats(ctx), b = buildNow(ctx);
  const dot = (k) => `<i class="hbg-dot ${k}" aria-hidden="true"></i>`;
  const tabs = [
    ["hus", "oversigt", t("Oversigt"), t("Hvad vises hvor"), ""],
    ctx.on("house") ? ["husbygger", "tegning", t("Tegning"), t("{n} rum · {m} enheder", { n: S.rooms, m: S.items }), S.rooms ? dot("ok") : dot("off")] : null,
    ctx.on("house") ? ["hus:3d", "3d", "3D", b ? t("Bygger {n} af {m}", { n: Math.min(b.ids.length, b.done.length + 1), m: b.ids.length }) : S.n3 ? t("{n} rum", { n: S.n3 }) : t("Intet 3D-hus"), b || S.stale ? dot("run") : S.n3 ? dot("ok") : dot("off")] : null,
    ["hus:forfra", "billeder", t("Billeder"), t("Forfra · oppefra"), S.front || S.above ? dot("ok") : dot("off")],
  ].filter(Boolean);
  return `<nav class="hbg-tabs" aria-label="${esc(t("Husets dele"))}">${tabs
    // in the drawing the tabs go through its own handler, so the drawing is saved first
    .map(([go, k, n, sub, d]) => `<button class="hbg-tab${k === cur ? " on" : ""}" ${inDrawing ? `data-hz="go" data-id="${go}"` : `data-go="${go}"`}${k === cur ? ' aria-current="page"' : ""}><span><b>${esc(n)}</b><small>${esc(sub)}</small></span>${d}</button>`)
    .join("")}</nav>`;
}
setTabs(houseTabs);

function head(ctx, cur) {
  const name = ctx.data?.settings?.home_name || houseModel(ctx).name || "";
  return `<section class="hbg-head"><div><span class="eyebrow">${esc(t("Husbygger"))}${name ? ` · ${esc(name)}` : ""}</span><h2 class="h2">${esc(t("Huset"))}</h2></div></section>${houseTabs(ctx, cur)}`;
}

/* ------------------------------------------------------------------ Oversigt */
function source({ title, facts, used, status, go, btn, off = false }) {
  return `<article class="card hbg-src${off ? " off" : ""}"><div class="hbg-src-h"><h3>${esc(title)}</h3>${status}</div>
    <p class="t-sub">${esc(facts)}</p>
    <p class="hbg-used"><b>${esc(t("Bruges af"))}:</b> ${esc(used)}</p>
    ${btn ? `<button class="btn soft sm" data-go="${go}">${esc(btn)}</button>` : ""}</article>`;
}
function overview(ctx) {
  const S = stats(ctx), show = showOf(ctx), b = buildNow(ctx);
  const topNow = show.top || (S.front ? "front" : S.ev ? "ev" : "sky");
  const pickNow = show.picker || (S.above ? "photo" : "plan");
  const roomsNow = show.rooms || "3d";
  const secNow = show.sec || "2d";
  const cards = [];
  if (ctx.on("house"))
    cards.push(
      source({
        title: t("Tegning (2D)"),
        facts: S.rooms ? t("{r} rum · {w} vægge · {i} enheder", { r: S.rooms, w: S.walls, i: S.items }) : t("Huset er ikke tegnet endnu"),
        used: t("Sikkerheds plan, enhederne i rummene, 3D-huset"),
        status: S.rooms ? pill(t("Tegnet"), "ok") : pill(t("Ikke tegnet"), "off"),
        go: "husbygger",
        btn: t("Åbn tegningen"),
      }),
      source({
        title: t("3D-hus"),
        facts: S.n3 ? (S.drawn3 ? t("{n} rum · bygget fra tegningen", { n: S.n3 }) : t("{n} rum · egen 3D-fil", { n: S.n3 })) : t("Intet 3D-hus – rummene tegnes som dukkehus"),
        used: t("Rummene, Sikkerhed i 3D"),
        status: b ? pill(t("Bygger {n} af {m}", { n: Math.min(b.ids.length, b.done.length + 1), m: b.ids.length }), "run") : S.stale ? pill(t("{n} rum skal bygges igen", { n: S.stale }), "run") : S.n3 ? pill(t("Færdig"), "ok") : pill(t("Intet"), "off"),
        go: "hus:3d",
        btn: t("Åbn 3D"),
      }),
    );
  cards.push(
    source({
      title: t("Foto forfra"),
      facts: S.front ? t("{l} lag · {w} vinduer · {c} biler", { l: (S.front.layers || []).length, w: (S.front.windows || []).length, c: (S.front.cars || []).length }) : t("Intet billede"),
      used: t("Toppen af siderne"),
      status: S.front ? (topNow === "front" ? pill(t("I brug"), "ok") : pill(t("Bruges ikke"), "off")) : pill(t("Intet"), "off"),
      go: "hus:forfra",
      btn: t("Åbn"),
      off: !!S.front && topNow !== "front",
    }),
  );
  if (ctx.on("house"))
    cards.push(
      source({
        title: t("Foto oppefra"),
        facts: S.above ? (S.aboveReady ? t("{n} af {m} rum er på billedet", { n: S.aboveOn, m: S.aboveAll }) : t("Henter billedet …")) : t("Intet billede"),
        used: t("Rumvælgeren"),
        status: S.above ? (pickNow === "photo" ? (S.aboveReady && S.aboveOn < S.aboveAll ? pill(t("{n} rum mangler", { n: S.aboveAll - S.aboveOn }), "run") : pill(t("I brug"), "ok")) : pill(t("Bruges ikke"), "off")) : pill(t("Intet"), "off"),
        go: "hus:oppefra",
        btn: t("Åbn"),
        off: !!S.above && pickNow !== "photo",
      }),
    );
  if (evThere(ctx))
    cards.push(
      source({
        title: t("Tegnet hus fra EV Planner"),
        facts: S.ev ? t("{h} · {c} biler", { h: S.ev, c: S.cars }) : t("Intet hus valgt"),
        used: t("Toppen af siderne"),
        status: S.ev ? (topNow === "ev" ? pill(t("I brug"), "ok") : pill(t("Bruges ikke"), "off")) : pill(t("Intet"), "off"),
        go: "hus:tegnet",
        btn: t("Åbn"),
        off: !!S.ev && topNow !== "ev",
      }),
    );
  const seg = (k, now, opts) =>
    `<div class="seg hbg-seg" role="group">${opts
      .map(([v, n, can]) => `<button data-act="hbg-show" data-k="${k}" data-id="${v}" aria-pressed="${now === v}"${can ? "" : " disabled"}>${esc(n)}</button>`)
      .join("")}</div>`;
  const place = (n, k, now, opts, note = "") => `<div class="hbg-place"><b>${esc(n)}</b>${seg(k, now, opts)}${note ? `<small>${esc(note)}</small>` : ""}</div>`;
  const panel = `<aside class="card hbg-show"><h3>${esc(t("Hvad vises hvor"))}</h3><p class="t-sub">${esc(t("I vælger selv. Kun det, I har lavet, kan vælges."))}</p>
    ${place(t("Toppen af siderne"), "top", topNow, [["front", t("Foto forfra"), !!S.front], ...(evThere(ctx) ? [["ev", t("Tegnet hus"), !!S.ev]] : []), ["sky", t("Kun himmel"), true]])}
    ${ctx.on("house") ? place(t("Rumvælgeren"), "picker", pickNow, [["photo", t("Foto oppefra"), !!S.above], ["plan", t("Tegningen"), true]]) : ""}
    ${ctx.on("house") ? place(t("Rummene"), "rooms", roomsNow, [["3d", "3D", !!S.n3], ["plan", t("Tegning"), true]]) : ""}
    ${ctx.on("house") ? place(t("Sikkerhed"), "sec", secNow, [["3d", "3D", !!S.n3], ["2d", t("Plan"), true]], t("Hver person kan skifte på sin egen skærm.")) : ""}
    <p class="t-sub hbg-keep">${esc(t("Det, der ikke vælges, bliver gemt og kan vælges igen."))}</p></aside>`;
  return `<div class="hbg-ov"><section class="hbg-srcs">${cards.join("")}</section>${panel}</div>`;
}
const evThere = (ctx) => (ctx.hass?.config?.components || []).some((c) => c === "ev_household_planner" || c === "ev_planner");

/* ------------------------------------------------------------------ 3D */
function build3d(ctx) {
  const b = buildNow(ctx);
  const S = stats(ctx);
  if (!b) {
    if (!S.stale) return "";
    return `<section class="card hbg-build idle"><h3>${esc(t("{n} rum skal bygges igen", { n: S.stale }))}</h3><p class="t-sub">${esc(t("Tryk på Byg rummene igen herunder, på en computer."))}</p></section>`;
  }
  const names = Object.fromEntries((houseModel(ctx).rooms || []).map((r) => [r.id, r.name]));
  const name = (id) => names[id] || id;
  const n = b.ids.length, done = b.done.length, running = ["fetch", "read", "room"].includes(b.phase);
  const pct = running ? (b.phase === "room" ? (done + 0.5) / n : 0.02) : 1;
  const phases = [
    ["fetch", t("Henter 3D-filen")],
    ["read", t("Læser filen")],
    ["room", t("Bygger rummene")],
  ];
  const at = phases.findIndex((p) => p[0] === b.phase);
  const title = b.phase === "failed" ? t("Bygningen stoppede") : running ? t("Bygger 3D-huset") : t("3D-huset er bygget");
  const sub = running
    ? b.phase === "fetch"
      ? t("Henter 3D-filen … {p} %", { p: Math.round((b.pct || 0) * 100) })
      : b.phase === "read"
        ? t("Læser 3D-filen …")
        : t("Nu: {room}", { room: name(b.now) })
    : b.phase === "failed"
      ? t("Prøv igen. De rum, der nåede at blive bygget, er gemt.")
      : t("{n} rum er bygget igen.", { n: done });
  const tiles = b.ids
    .map((id) => {
      const st = b.done.includes(id) ? "ok" : id === b.now && running ? "now" : "wait";
      const label = st === "ok" ? t("Bygget") : st === "now" ? t("Bygges nu") : t("Venter");
      return `<li class="hbg-room ${st}"><b>${esc(name(id))}</b><small>${esc(label)}</small></li>`;
    })
    .join("");
  return `<section class="card hbg-build${running ? "" : b.phase === "failed" ? " bad" : " fin"}" role="status">
    <div class="hbg-bh"><div><h3>${esc(title)}</h3><p class="t-sub">${esc(sub)}</p></div><span class="hbg-count num">${Math.min(done + (running && b.phase === "room" ? 1 : 0), n)}<small> ${esc(t("af {n} rum", { n }))}</small></span></div>
    <div class="hbg-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct * 100)}" aria-label="${esc(t("3D-huset"))}"><i style="width:${(pct * 100).toFixed(1)}%"></i></div>
    ${running ? `<ol class="hbg-phases">${phases.map(([k, l], i) => `<li class="${i < at ? "ok" : i === at ? "now" : ""}">${esc(l)}</li>`).join("")}</ol>` : ""}
    <ul class="hbg-rooms">${tiles}</ul>
    ${running ? `<p class="hbg-note">${svg("tablet")}<span>${esc(b.here ? t("Hold Hverdagsro åben på denne computer, til alle rum er bygget. Du kan bruge resten af appen imens.") : t("Bygges på en anden computer{by}. Den skal have Hverdagsro åben, til alle rum er bygget.", { by: b.by ? " (" + b.by + ")" : "" }))}</span></p>` : ""}
  </section>`;
}

/* ------------------------------------------------------------------ Billeder */
function pictures(ctx, sub) {
  const tabs = [
    ["forfra", t("Forfra")],
    ...(ctx.on("house") ? [["oppefra", t("Oppefra")]] : []),
    ...(evThere(ctx) ? [["tegnet", t("Tegnet hus")]] : []),
  ];
  if (!tabs.some((x) => x[0] === sub)) sub = "forfra";
  const body = sub === "oppefra" ? aboveCard(ctx) : sub === "tegnet" ? sceneSection(ctx) : frontCard(ctx);
  const help = {
    forfra: t("Jeres hus forfra i toppen af siderne: billeder til dag, skumring, nat og sne, lag, vinduer, biler og pynt."),
    oppefra: t("Jeres hus set oppefra i rumvælgeren: rummene og lyset lægges på billedet."),
    tegnet: t("Huset og bilerne fra EV Planner, i toppen af siderne når I ikke bruger et foto."),
  }[sub];
  return `<div class="seg hbg-sub" role="group" aria-label="${esc(t("Billede"))}">${tabs.map(([k, n]) => `<button data-go="hus:${k}" aria-pressed="${k === sub}">${esc(n)}</button>`).join("")}</div>
    <p class="t-sub hbg-help">${esc(help)}</p>${body}`;
}

/* ------------------------------------------------------------------ the page */
function page(ctx) {
  C = ctx;
  hook(ctx);
  const arg = String(ctx.arg || "");
  const part = arg === "3d" ? "3d" : ["billeder", "forfra", "oppefra", "tegnet"].includes(arg) ? "billeder" : "oversigt";
  let body;
  if (part === "3d") body = ctx.on("house") ? `${build3d(ctx)}${m3Card(ctx)}` : overview(ctx);
  else if (part === "billeder") body = pictures(ctx, arg === "billeder" ? "forfra" : arg);
  else body = overview(ctx);
  return `<div class="hbg">${head(ctx, part)}<div class="hbg-body">${body}</div></div>`;
}

/* one card in Familieindstillinger › Hjemmet that opens the Husbygger */
export function linkCard(ctx) {
  if (!ctx.isParent) return "";
  C = ctx;
  const S = stats(ctx), b = buildNow(ctx);
  const chips = [
    ctx.on("house") ? pill(S.rooms ? t("Tegning · {n} rum", { n: S.rooms }) : t("Tegning · ikke tegnet"), S.rooms ? "ok" : "off") : "",
    ctx.on("house") ? pill(b ? t("3D · bygger {n} af {m}", { n: Math.min(b.ids.length, b.done.length + 1), m: b.ids.length }) : S.n3 ? t("3D · {n} rum", { n: S.n3 }) : t("3D · intet"), b || S.stale ? "run" : S.n3 ? "ok" : "off") : "",
    pill(S.front || S.above ? t("Billeder") : t("Billeder · ingen"), S.front || S.above ? "ok" : "off"),
  ].join("");
  return `<section class="card hbg-link" data-st="hjemmet"><div class="card-head"><h2>${esc(t("Huset"))}</h2><span class="meta">${esc(t("Tegning, 3D og billeder"))}</span></div>
    <button class="hbg-linkbtn" data-go="hus"><span class="hbg-chips">${chips}</span><span class="btn">${esc(t("Åbn Husbygger"))}</span></button></section>`;
}

/* the little plate at the top of every page while rooms are built */
export function pillText(ctx) {
  const b = buildNow(ctx);
  if (!b || !["fetch", "read", "room"].includes(b.phase)) return "";
  C = ctx;
  return t("3D bygges · {n} af {m}", { n: Math.min(b.ids.length, b.done.length + 1), m: b.ids.length });
}

const acts = {
  "hbg-show": async (el, ev, ctx) => {
    const k = el.dataset.k, v = el.dataset.id, s = ctx.data.settings || {};
    const show = { ...(s.show || {}), [k]: v };
    await ctx.save("settings", { ...s, show });
    ctx.render();
  },
};

const css = `
.hbg { display: flex; flex-direction: column; gap: 14px; }
.hbg-head { display: flex; align-items: flex-end; gap: 12px; }
.hbg-tabs { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
.hbg-tab { display: flex; align-items: center; gap: 10px; min-height: 60px; padding: 10px 14px; border: 0; border-radius: 16px; background: var(--card); color: var(--ink); text-align: left; cursor: pointer; font: inherit; box-shadow: var(--sh1, none); }
.hbg-tab span { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
.hbg-tab b { font-size: 15px; } .hbg-tab small { font-size: 12px; color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.hbg-tab.on { background: var(--ink); color: var(--bg); } .hbg-tab.on small { color: inherit; opacity: .75; }
.hbg-dot { width: 10px; height: 10px; border-radius: 50%; flex: none; } .hbg-dot.ok { background: #10B981; } .hbg-dot.run { background: #F59E0B; } .hbg-dot.off { background: var(--line, #D9D7E3); }
.hbg-body { display: flex; flex-direction: column; gap: 14px; }
.hbg-ov { display: flex; gap: 14px; align-items: flex-start; flex-wrap: wrap; }
.hbg-srcs { flex: 999 1 520px; min-width: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
.hbg-src { margin: 0; display: flex; flex-direction: column; gap: 8px; } .hbg-src.off { opacity: .65; }
.hbg-src-h { display: flex; align-items: center; gap: 8px; } .hbg-src-h h3 { margin: 0; font-size: 16px; flex: 1; }
.hbg-src .t-sub { margin: 0; } .hbg-used { margin: 0; font-size: 13px; } .hbg-src .btn { align-self: flex-start; margin-top: auto; }
.hbg-pill { font-size: 12px; font-weight: 700; padding: 4px 8px; border-radius: 8px; white-space: nowrap; }
.hbg-pill.ok { color: #0E7A55; background: #DDF6EC; } .hbg-pill.run { color: #8A5A00; background: #FFF1D6; } .hbg-pill.off { color: var(--ink-2); background: var(--surface-2, #F1F0F5); }
.hbg-show { flex: 1 1 320px; margin: 0; display: flex; flex-direction: column; gap: 14px; } .hbg-show h3 { margin: 0; font-size: 18px; } .hbg-show > .t-sub { margin: -8px 0 0; }
.hbg-place { display: flex; flex-direction: column; gap: 6px; } .hbg-place small { color: var(--ink-2); font-size: 12px; }
.hbg-seg { display: flex; } .hbg-seg button { flex: 1; min-height: 44px; } .hbg-seg button[disabled] { opacity: .4; }
.hbg-keep { margin: 0; font-size: 12px; }
.hbg-build { margin: 0; display: flex; flex-direction: column; gap: 14px; } .hbg-build.idle h3 { margin: 0; font-size: 16px; } .hbg-build.idle .t-sub { margin: 0; }
.hbg-bh { display: flex; align-items: flex-start; gap: 12px; } .hbg-bh > div { flex: 1; } .hbg-bh h3 { margin: 0; font-size: 20px; } .hbg-bh .t-sub { margin: 4px 0 0; }
.hbg-count { font-size: 30px; font-weight: 800; white-space: nowrap; } .hbg-count small { font-size: 15px; font-weight: 600; color: var(--ink-2); }
.hbg-bar { height: 12px; border-radius: 6px; background: var(--surface-2, #F1F0F5); overflow: hidden; } .hbg-bar i { display: block; height: 100%; background: #F59E0B; transition: width .6s ease; }
.hbg-build.fin .hbg-bar i { background: #10B981; } .hbg-build.bad .hbg-bar i { background: #E5484D; }
.hbg-phases { list-style: none; margin: 0; padding: 0; display: flex; gap: 8px; flex-wrap: wrap; } .hbg-phases li { font-size: 13px; font-weight: 600; padding: 6px 10px; border-radius: 8px; background: var(--surface-2, #F1F0F5); color: var(--ink-2); }
.hbg-phases li.ok { background: #DDF6EC; color: #0E7A55; } .hbg-phases li.now { background: #FFF1D6; color: #8A5A00; }
.hbg-rooms { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.hbg-room { display: flex; flex-direction: column; gap: 3px; padding: 10px 12px; border-radius: 12px; border: 1.5px solid var(--line, #ECEBF2); }
.hbg-room b { font-size: 14px; } .hbg-room small { font-size: 12px; font-weight: 600; color: var(--ink-2); }
.hbg-room.ok small { color: #0E7A55; } .hbg-room.now { border-color: #F59E0B; } .hbg-room.now small { color: #8A5A00; } .hbg-room.wait { opacity: .7; }
.hbg-note { margin: 0; display: flex; gap: 10px; align-items: flex-start; font-size: 13px; padding: 12px 14px; border-radius: 12px; background: var(--surface-2, #F4F2FF); } .hbg-note .ic { flex: none; width: 18px; height: 18px; }
.hbg-sub { align-self: flex-start; } .hbg-sub button { min-height: 44px; padding: 0 16px; }
.hbg-help { margin: -4px 0 0; }
.hbg-link .hbg-linkbtn { width: 100%; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 14px; border: 0; border-radius: 14px; background: var(--surface-2, #F4F2FF); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.hbg-chips { display: flex; gap: 8px; flex-wrap: wrap; flex: 1; }
@media (prefers-reduced-motion: reduce) { .hbg-bar i { transition: none; } }
`;

const en = {
  Oversigt: "Overview",
  "Hvad vises hvor": "What is shown where",
  Tegning: "Drawing",
  "{n} rum · {m} enheder": "{n} rooms · {m} devices",
  "Bygger {n} af {m}": "Building {n} of {m}",
  "{n} rum": "{n} rooms",
  "Intet 3D-hus": "No 3D house",
  Billeder: "Pictures",
  "Forfra · oppefra": "Front · above",
  "Husets dele": "The house's parts",
  Husbygger: "House builder",
  Huset: "The house",
  "Bruges af": "Used by",
  "Tegning (2D)": "Drawing (2D)",
  "{r} rum · {w} vægge · {i} enheder": "{r} rooms · {w} walls · {i} devices",
  "Huset er ikke tegnet endnu": "The house is not drawn yet",
  "Sikkerheds plan, enhederne i rummene, 3D-huset": "Security's plan, the devices in the rooms, the 3D house",
  Tegnet: "Drawn",
  "Ikke tegnet": "Not drawn",
  "Åbn tegningen": "Open the drawing",
  "3D-hus": "3D house",
  "{n} rum · bygget fra tegningen": "{n} rooms · built from the drawing",
  "{n} rum · egen 3D-fil": "{n} rooms · own 3D file",
  "Intet 3D-hus – rummene tegnes som dukkehus": "No 3D house – the rooms are drawn as a doll's house",
  "Rummene, Sikkerhed i 3D": "The rooms, Security in 3D",
  "{n} rum skal bygges igen": "{n} rooms need building again",
  Færdig: "Done",
  Intet: "None",
  "Åbn 3D": "Open 3D",
  "Foto forfra": "Photo from the front",
  "{l} lag · {w} vinduer · {c} biler": "{l} layers · {w} windows · {c} cars",
  "Intet billede": "No picture",
  "Toppen af siderne": "The top of the pages",
  "I brug": "In use",
  "Bruges ikke": "Not used",
  Åbn: "Open",
  "Foto oppefra": "Photo from above",
  "{n} af {m} rum er på billedet": "{n} of {m} rooms are on the picture",
  "Henter billedet …": "Loading the picture …",
  Rumvælgeren: "The room picker",
  "{n} rum mangler": "{n} rooms missing",
  "Tegnet hus fra EV Planner": "Drawn house from EV Planner",
  "{h} · {c} biler": "{h} · {c} cars",
  "Intet hus valgt": "No house chosen",
  "I vælger selv. Kun det, I har lavet, kan vælges.": "You choose. Only what you have made can be chosen.",
  "Tegnet hus": "Drawn house",
  "Kun himmel": "Sky only",
  Tegningen: "The drawing",
  Rummene: "The rooms",
  Sikkerhed: "Security",
  Plan: "Plan",
  "Hver person kan skifte på sin egen skærm.": "Each person can switch on their own screen.",
  "Det, der ikke vælges, bliver gemt og kan vælges igen.": "What is not chosen is kept and can be chosen again.",
  "Tryk på Byg rummene igen herunder, på en computer.": "Press Build the rooms again below, on a computer.",
  "Henter 3D-filen": "Fetching the 3D file",
  "Læser filen": "Reading the file",
  "Bygger rummene": "Building the rooms",
  "Bygningen stoppede": "The build stopped",
  "Bygger 3D-huset": "Building the 3D house",
  "3D-huset er bygget": "The 3D house is built",
  "Henter 3D-filen … {p} %": "Fetching the 3D file … {p} %",
  "Læser 3D-filen …": "Reading the 3D file …",
  "Nu: {room}": "Now: {room}",
  "Prøv igen. De rum, der nåede at blive bygget, er gemt.": "Try again. The rooms that were built are kept.",
  "{n} rum er bygget igen.": "{n} rooms were built again.",
  Bygget: "Built",
  "Bygges nu": "Building now",
  Venter: "Waiting",
  "af {n} rum": "of {n} rooms",
  "3D-huset": "The 3D house",
  "Hold Hverdagsro åben på denne computer, til alle rum er bygget. Du kan bruge resten af appen imens.": "Keep Hverdagsro open on this computer until every room is built. You can use the rest of the app meanwhile.",
  "Bygges på en anden computer{by}. Den skal have Hverdagsro åben, til alle rum er bygget.": "Being built on another computer{by}. It needs Hverdagsro open until every room is built.",
  Forfra: "Front",
  Oppefra: "Above",
  Billede: "Picture",
  "Jeres hus forfra i toppen af siderne: billeder til dag, skumring, nat og sne, lag, vinduer, biler og pynt.": "Your house from the front at the top of the pages: pictures for day, dusk, night and snow, layers, windows, cars and decorations.",
  "Jeres hus set oppefra i rumvælgeren: rummene og lyset lægges på billedet.": "Your house from above in the room picker: the rooms and the light are laid on the picture.",
  "Huset og bilerne fra EV Planner, i toppen af siderne når I ikke bruger et foto.": "The house and cars from EV Planner, at the top of the pages when you do not use a photo.",
  "Tegning · {n} rum": "Drawing · {n} rooms",
  "Tegning · ikke tegnet": "Drawing · not drawn",
  "3D · bygger {n} af {m}": "3D · building {n} of {m}",
  "3D · {n} rum": "3D · {n} rooms",
  "3D · intet": "3D · none",
  "Billeder · ingen": "Pictures · none",
  "Tegning, 3D og billeder": "Drawing, 3D and pictures",
  "Åbn Husbygger": "Open the house builder",
  "3D bygges · {n} af {m}": "3D building · {n} of {m}",
};

export default {
  id: "husbyg",
  views: {
    hus: {
      parentOnly: true,
      module: "husbyg",
      title: () => t("Husbygger"),
      render: (ctx) => page(ctx),
    },
  },
  acts,
  css,
  en,
};
