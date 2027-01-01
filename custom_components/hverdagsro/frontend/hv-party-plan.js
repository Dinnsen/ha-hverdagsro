/* Hverdagsro – Selskab in Planlægger (0.87.0).

   The block is short: the party's start and whether it starts by itself, a tidsplan of one line per step (time,
   title, what is served, small signs for ✦ the AI says something, pause and Godnat, and the scene), and the menu as
   cards. A tap on a step or a dish opens a sheet to change it. What every party uses is set once in Planlægger's tab
   Selskab (settings.party): the five scenes (a Home Assistant scene, a Spotify playlist, the volume), the speakers and
   lamps, the AI (tone, length, voice, where it is said, Hør den) and the guests' wifi (a picture in the www folder or
   one laid in). A party made before 0.87.0 keeps its own for what has not been set there (cfgOf, party.merged).
   A new block starts from a template (Nytårsaften, Juleaften, Julefrokost, Middag med venner, Fest, Fødselsdag).
   Every change to a party sends the whole party as one block op. CSS prefix pp-. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import * as L from "./hv-plan-live.js";
import { IMAGES, loadImage } from "./hv-plan-blocks.js";
import { plateUri, plateFor, PLATES } from "./hv-party-art.js";
import { SCN, SCENES, KINDS, KIND_ORDER, coursesOf, TONES, LENGTHS, newParty, dot, cfgOf, wifiUrl, errText } from "./hv-party.js";
import { rooms as houseRooms, budLook, nowLook, offLook, builderHtml, houseSvg, litRooms, shown, bindWheel, keyOf } from "./hv-party-scene.js";

const T = (ctx, s, v) => ctx.t(s, v);
const nid = (p) => `${p}${Math.random().toString(36).slice(2, 10)}`;
const PP = { plQ: "", plHits: [], menuBusy: false, murl: "", cnew: false };
/* Forhåndsvisning (0.89.0): with or without music and the AI's speech (the lamps always) */
const PV = { music: true, ai: true, light: true, busy: false };
/* A request from the block's link: Planlægger opens on this tab (read by hv-plans). */
export const GO = { tab: null };
/* The open sheet: a step, a dish, the menu's AI or a scene in the settings. */
let SH = null;

function plansOf(ctx) {
  return ctx.data?.planner?.plans || [];
}
function find(ctx, pid, bid) {
  const p = plansOf(ctx).find((x) => x.id === pid);
  return { p, b: p?.blocks?.find((x) => x.id === bid) };
}
function save(ctx, pid, bid, fn, { sheet = true } = {}) {
  const { b } = find(ctx, pid, bid);
  if (!b) return;
  const party = JSON.parse(JSON.stringify(b.party || newParty()));
  fn(party);
  L.op(ctx, pid, [{ op: "block", block: { id: bid, party } }], { group: `py:${bid}` });
  if (sheet) paintSheet(ctx);
}
const mins = (t) => (t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : 0);
const at = (el) => [el.closest("[data-plan]")?.dataset.plan || el.dataset.plan, el.closest("[data-pblk]")?.dataset.pblk];

/* ---------------------------------------------------------------- speakers */
function speakers(ctx) {
  const chosen = (ctx.data?.settings?.media || []).filter((id) => ctx.hass?.states[id]);
  return chosen.length ? chosen : ctx.entities("media_player");
}
function where(ctx, w) {
  const all = speakers(ctx);
  if (w === "alle") return all;
  const want = w === "kok" ? /køkken|kitchen|alrum/i : /køkken|kitchen|alrum|stue|living|opholds/i;
  const hit = all.filter((id) => want.test(String(ctx.area(id) || "")));
  return hit.length ? hit : all.slice(0, 2);
}

/* A new party for a template: it speaks and plays where most of the family listens. */
export function partyFor(ctx, kind) {
  const P = newParty(kind);
  P.ai.speakers = where(ctx, P.ai.where);
  P.music = P.ai.speakers;
  return P;
}

/* ---------------------------------------------------------------- the block */
const chip = (on, act, attrs, label) => `<button class="pp-chip${on ? " on" : ""}" data-act="${act}" ${attrs} aria-pressed="${!!on}">${label}</button>`;
const lower = (list) => list.map((s, i) => (i ? s.toLowerCase() : s)).join(", ");
function dishUrl(ctx, d) {
  if (d.img && !IMAGES[d.img]) loadImage(ctx, d.img).then(() => ctx.render(true));
  return d.img && IMAGES[d.img] && !["loading", "error"].includes(IMAGES[d.img]) ? IMAGES[d.img] : plateUri(plateFor(d));
}
function ordered(P) {
  // in time order; a time before the start is after midnight
  const s0 = mins(P.start || "18:00"), key = (s) => (mins(s.t) < s0 - 60 ? mins(s.t) + 1440 : mins(s.t));
  return [...(P.steps || [])].sort((a, c) => key(a) - key(c));
}

export function partyPlanHtml(ctx, p, b, edit) {
  const P = b.party;
  const t = (s, v) => T(ctx, s, v);
  if (!P) {
    if (!edit) return "";
    return `<div class="pp" data-pblk="${esc(b.id)}" data-plan="${esc(p.id)}"><div class="pp-pick"><span class="pp-ic">${svg("party")}</span><b>${esc(t("Selskab"))}</b><small>${esc(t("Vælg en skabelon at starte fra"))}</small></div>
      <div class="pp-tpls">${[...KIND_ORDER, "egen"].map((k) => `<button class="pp-tpl" data-act="pp-tpl" data-k="${k}" style="--a:${KINDS[k].c1};--b:${KINDS[k].c2}"><span>${svg(KINDS[k].ic)}</span><b>${esc(t(KINDS[k].n))}</b><small>${esc(KINDS[k].sub ? `${dot(KINDS[k].start)} · ${t(KINDS[k].sub)}` : t("Tom tidsplan"))}</small></button>`).join("")}</div></div>`;
  }
  const k = KINDS[P.kind] || KINDS.egen;
  const ro = edit ? "" : " disabled";
  const day = (p.days || []).find((d) => d.id === b.day) || ((p.days || []).length === 1 ? p.days[0] : null);
  const when = day?.date ? ctx.fmt.date(`${day.date}T00:00:00`) : "";
  const sub = !day?.date
    ? t("Giv dagen en dato, så kan selskabet starte")
    : P.auto
      ? t("Starter kl. {t} af sig selv · {d}", { t: dot(P.start), d: when })
      : t("Starter kl. {t}, når I trykker Start nu · {d}", { t: dot(P.start), d: when });
  const st = ctx.data?.party || {};
  const live = !!st.active && !st.preview;
  const here = !!st.active && !!st.preview && st.plan === p.id && st.block === b.id;
  const pvGo = ctx.isParent && (P.steps || []).length && !live && !here
    ? `<button class="pp-go pp-pvgo" data-act="pv-go" aria-label="${esc(t("Forhåndsvis"))}">${svg("eye")}<span>${esc(t("Forhåndsvis"))}</span></button>`
    : "";
  const head = `<div class="pp-h" style="--a:${k.c1};--b:${k.c2}"><span class="pp-ic">${svg(k.ic)}</span><b>${esc(t(k.n))}</b>
    <span class="pp-gos">${pvGo}${day?.date && !here ? `<button class="pp-go" data-act="py-start" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}">${svg("play")}${esc(t("Start nu"))}</button>` : ""}</span><small>${esc(sub)}</small></div>`;
  const A = cfgOf(ctx, P).ai || {};
  const tone = TONES.find(([v]) => v === A.tone)?.[1] || "Hjertelig", len = LENGTHS.find(([v]) => v === A.len)?.[1] || "Mellem";
  const meta = `<div class="pp-meta"><label class="pp-mt">${svg("clock")}<input type="time" value="${esc(P.start)}" data-in="pp-f" data-f="start" aria-label="${esc(t("Start"))}"${ro}></label>
    ${edit ? chip(P.auto, "pp-tog", 'data-f="auto"', esc(t("Starter af sig selv"))) : P.auto ? `<span class="pp-mt on">${esc(t("Starter af sig selv"))}</span>` : ""}
    ${ctx.isParent ? `<button class="pp-mt" data-act="pp-set">✦ ${esc(t("AI: {a} · {b}", { a: t(tone), b: t(len) }))}</button>` : `<span class="pp-mt">✦ ${esc(t("AI: {a} · {b}", { a: t(tone), b: t(len) }))}</span>`}</div>${endRow(ctx, P, edit)}`;
  // Tidsplan
  const row = (s) => {
    const sc = SCN[s.scene] || SCN.Hygge;
    const flags = `${s.say ? `<em>✦</em>` : ""}${s.pause ? svg("pause") : ""}${(s.courses || []).length ? svg("food") : ""}${s.check ? svg("moon") : ""}`;
    const inner = `<time class="num">${esc(dot(s.t))}</time><i class="pp-d"></i><span class="pp-sn">${esc(s.title || t("Punkt"))}${(s.courses || []).length ? `<small>${esc(lower((s.courses || []).map((c) => t(c))))}</small>` : ""}</span><span class="pp-fl">${flags}</span><u>${esc(t(sc.n))}</u>`;
    if (here) return `<button class="pp-st${st.step === s.id ? " pv-on" : ""}" data-act="pv-jump" data-sid="${esc(s.id)}" style="--a:${sc.c1};--b:${sc.c2}" aria-current="${st.step === s.id}">${inner}</button>`;
    return edit
      ? `<button class="pp-st" data-act="pp-step" data-sid="${esc(s.id)}" style="--a:${sc.c1};--b:${sc.c2}">${inner}</button>`
      : `<div class="pp-st" style="--a:${sc.c1};--b:${sc.c2}">${inner}</div>`;
  };
  const tid = `<div class="pp-lab">${esc(t("Tidsplan"))}${edit ? `<small>${esc(t("Tryk på et punkt for at rette det"))}</small>` : ""}</div>
    <div class="pp-tl">${ordered(P).map(row).join("")}</div>${edit ? `<button class="pp-add" data-act="pp-sadd">${svg("plus")}${esc(t("Nyt punkt"))}</button>` : ""}`;
  // Menu
  const card = (d) => {
    const inner = `<img src="${esc(dishUrl(ctx, d))}" alt=""><span><small>${esc(t(d.course))}</small><b>${esc(d.name || t("Retten"))}</b></span>`;
    return edit ? `<button class="pp-dc" data-act="pp-dish" data-did="${esc(d.id)}">${inner}</button>` : `<div class="pp-dc">${inner}</div>`;
  };
  const menu = (P.menu || []).length || edit
    ? `<div class="pp-lab">${esc(t("Menu"))}${edit ? `<button class="pp-lk" data-act="pp-mai">✦ ${esc(t("Lav menuen med AI"))}</button>` : ""}</div>
      <div class="pp-menu">${(P.menu || []).map(card).join("")}${edit ? `<button class="pp-dc new" data-act="pp-dadd">${svg("plus")}${esc(t("Ny ret"))}</button>` : ""}</div>`
    : "";
  const set = ctx.isParent
    ? `<button class="pp-set" data-act="pp-set">${svg("gear")}<span><b>${esc(t("Scener, højttalere, lys og AI"))}</b><small>${esc(t("Fælles for alle selskaber · Planlægger › Selskab"))}</small></span>${svg("chev")}</button>`
    : "";
  return `<div class="pp" data-pblk="${esc(b.id)}" data-plan="${esc(p.id)}">${head}${here ? pvBar(ctx, P, st, edit) : ""}${meta}${tid}${menu}${set}</div>`;
}

/* 0.92.0: when the party ends (party.end): tail = 3 hours after the last step (the default), quiet = when the music has
   been turned off, time = at t. */
const hmOf = (m) => `${String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, "0")}:${String(((m % 60) + 60) % 60).padStart(2, "0")}`;
function endDefault(P) {
  const last = ordered(P).at(-1);
  return last ? hmOf(Math.round((mins(last.t) + 180) / 60) * 60) : "01:00";
}
function endRow(ctx, P, edit) {
  const t = (s, v) => T(ctx, s, v), E = P.end || { mode: "tail" }, mode = ["time", "quiet"].includes(E.mode) ? E.mode : "tail";
  if (!edit) return mode === "tail" ? "" : `<div class="pp-meta pp-endr"><span class="pp-mt on">${svg("moon")}${esc(mode === "time" ? t("Slutter kl. {t}", { t: dot(E.t) }) : t("Slutter, når musikken er slukket"))}</span></div>`;
  const time = mode === "time"
    ? `<label class="pp-mt on pp-endt">${esc(t("Kl."))}<input type="time" step="60" value="${esc(E.t || endDefault(P))}" data-in="pp-endt" aria-label="${esc(t("Slutter kl."))}"></label>`
    : chip(false, "pp-end", 'data-v="time"', esc(t("Kl. …")));
  return `<div class="pp-meta pp-endr"><span class="pp-ek">${esc(t("Slutter"))}</span>${chip(mode === "tail", "pp-end", 'data-v="tail"', esc(t("3 timer efter sidste punkt")))}${chip(mode === "quiet", "pp-end", 'data-v="quiet"', esc(t("Når musikken er slukket")))}${time}</div>`;
}

/* Forhåndsvisning (0.89.0): the party runs now, step by step by hand, on the lamps, speakers and screens. */
function pvBar(ctx, P, st, edit) {
  const t = (s, v) => T(ctx, s, v);
  const steps = ordered(P), i = Math.max(0, steps.findIndex((x) => x.id === st.step)), s = steps[i] || {};
  const scene = st.scene || s.scene || "Hygge", sc = SCN[scene] || SCN.Hygge;
  const c = (cfgOf(ctx, P).scenes || {})[scene] || {};
  const pv = st.preview || {};
  const what = [
    `${svg("sun")}${esc(pv.light === false ? t("Uden lys") : c.look ? t("{n} rum tændt", { n: litRooms(ctx, c.look) }) : c.scene ? ctx.name(c.scene) : t("Lyset røres ikke"))}`,
    s.pause ? `${svg("pause")}${esc(t("Musikken holder pause"))}` : `${svg("music")}${esc(pv.music === false ? t("Uden musik") : [c.name || t("Ingen playlist"), volText(c)].filter(Boolean).join(" · "))}`,
    s.say ? `<em>✦</em>${esc(pv.ai === false ? t("AI'en er slået fra") : t("AI'en siger noget"))}` : "",
  ].filter(Boolean).map((x) => `<span>${x}</span>`).join("");
  const opt = (f, ic, n) => `<button class="pp-chip${pv[f] !== false ? " on" : ""}" data-act="pv-opt" data-f="${f}" aria-pressed="${pv[f] !== false}">${svg(ic)}${esc(t(n))}</button>`;
  return `<div class="pp-pv" style="--a:${sc.c1};--b:${sc.c2}">
    <div class="pp-pvh"><i class="pp-pvdot"></i><b>${esc(t("Forhåndsvisning"))}</b>${opt("light", "sun", "Lys")}${opt("music", "music", "Musik")}${opt("ai", "sparkle", "AI")}<button class="pp-pvend" data-act="pv-end">${esc(t("Afslut"))}</button></div>
    <div class="pp-pvs"><button class="pp-pvb" data-act="pv-step" data-d="-1" aria-label="${esc(t("Forrige punkt"))}"${i ? "" : " disabled"}>${svg("back")}</button>
      <div class="pp-pvc"><time class="num">${esc(dot(s.t))}</time><b>${esc(s.title || t("Punkt"))}</b><u>${esc(t(sc.n))}</u><small class="num">${i + 1}/${steps.length}</small></div>
      <button class="pp-pvb" data-act="pv-step" data-d="1" aria-label="${esc(t("Næste punkt"))}"${i < steps.length - 1 ? "" : " disabled"}>${svg("go")}</button></div>
    <div class="pp-pvw">${what}</div>
    ${edit || ctx.isParent ? `<div class="pp-pva">${edit ? `<button class="pp-chip" data-act="pp-step" data-sid="${esc(s.id)}">${svg("edit")}${esc(t("Ret punktet"))}</button>` : ""}${ctx.isParent ? `<button class="pp-chip" data-act="ps-scene" data-scn="${esc(scene)}">${svg("sun")}${esc(t("Ret scenen"))}</button>` : ""}</div>` : ""}
  </div>`;
}
const partyAt = (ctx, el) => {
  const [pid, bid] = at(el);
  return find(ctx, pid, bid).b?.party || null;
};
async function pvCall(ctx, el, payload) {
  if (PV.busy) return;
  const [pid, bid] = at(el);
  PV.busy = true;
  try {
    const r = await ctx.ws("party/preview", { plan: pid, block: bid, music: PV.music, ai: PV.ai, light: PV.light, ...payload });
    if (r && ctx.data) ctx.data.party = r;
  } catch (e) {
    ctx.toast(T(ctx, "Det lykkedes ikke: {e}", { e: errText(ctx, e) }));
  } finally {
    PV.busy = false;
    ctx.render(true);
  }
}

/* ---------------------------------------------------------------- the sheets */
/* + : the party's own course (0.88.1): a field that adds it when Enter is pressed or it is left */
const newCourse = (ctx) =>
  PP.cnew
    ? `<input class="pp-cin" data-in="pp-cnew" maxlength="30" placeholder="${esc(T(ctx, "Fx Ost"))}" aria-label="${esc(T(ctx, "Ny slags ret"))}" enterkeyhint="done">`
    : `<button class="pp-chip pp-cplus" data-act="pp-cnew" aria-label="${esc(T(ctx, "Ny slags ret"))}">${svg("plus")}</button>`;
function openSheet(ctx, kind, ids) {
  SH?.s?.close();
  PP.cnew = false;
  SH = { kind, ...ids };
  SH.s = ctx.sheet("", { cls: "pp-sh", onClose: () => (SH = null) });
  paintSheet(ctx);
}
const head = (ctx, title) => `<div class="pp-shh"><h2>${esc(title)}</h2><button class="pp-shx" data-close aria-label="${esc(T(ctx, "Luk"))}">${svg("x")}</button></div>`;
const tog = (on, act, attrs, title, sub) => `<button class="pp-tg" data-act="${act}" ${attrs} aria-pressed="${!!on}"><span>${title}<small>${sub}</small></span><i class="pp-tog${on ? " on" : ""}"></i></button>`;
function paintSheet(ctx) {
  if (!SH?.s) return;
  // 0.88.3: a lamp dragged on the colour wheel gets that exact colour or white
  bindWheel(ctx, (id, v) => {
    if (!SH?.look) return;
    const { hs, k, ...l } = SH.look[id] || {};
    SH.look[id] = { ...l, bri: l.bri || 60, on: true, c: keyOf(v), ...v };
    SH.from = null;
    paintSheet(ctx);
  });
  const t = (s, v) => T(ctx, s, v);
  let html = "";
  if (SH.kind === "scene") {
    html = sceneSheet(ctx);
  } else {
    const { p, b } = find(ctx, SH.pid, SH.bid);
    const P = b?.party;
    if (!P) return SH.s.close();
    const ids = `data-plan="${esc(p.id)}" data-pblk="${esc(b.id)}"`;
    if (SH.kind === "step") {
      const s = P.steps.find((x) => x.id === SH.sid);
      if (!s) return SH.s.close();
      html = `<div class="pp-shw" ${ids} data-sid="${esc(s.id)}">${head(ctx, t("Ret punktet"))}
        <div class="pp-f2"><input class="pp-in num" type="time" value="${esc(s.t)}" data-in="pp-s" data-f="t" aria-label="${esc(t("Tidspunkt"))}"><input class="pp-in" value="${esc(s.title)}" data-in="pp-s" data-f="title" placeholder="${esc(t("Punkt"))}" maxlength="60"></div>
        <input class="pp-in pp-line" value="${esc(s.line || "")}" data-in="pp-s" data-f="line" placeholder="${esc(t("En linje om punktet"))}" maxlength="200">
        <div class="pp-k">${esc(t("Scene"))}</div><div class="pp-scs">${SCENES.map((k) => `<button class="pp-sc${s.scene === k ? " on" : ""}" data-act="pp-sscene" data-v="${k}" aria-pressed="${s.scene === k}" style="--a:${SCN[k].c1};--b:${SCN[k].c2}"><span>${svg(SCN[k].ic)}</span>${esc(t(SCN[k].n))}</button>`).join("")}</div>
        <div class="pp-k">${esc(t("Serveres"))}</div><div class="pp-chips">${coursesOf(P).map((c) => chip((s.courses || []).includes(c), "pp-course", `data-c="${esc(c)}"`, esc(t(c)))).join("")}${newCourse(ctx)}</div>
        <div class="pp-tgs">${tog(s.say, "pp-stog", 'data-f="say"', `✦ ${esc(t("AI siger noget"))}`, esc(t("Når punktet starter")))}${tog(s.pause, "pp-stog", 'data-f="pause"', esc(t("Musikken holder pause")), esc(t("Fx under talen eller nedtællingen")))}${tog(s.check, "pp-stog", 'data-f="check"', esc(t("Godnat-tjek")), esc(t("Spørger, om selskabet skal slutte")))}</div>
        <div class="pp-save"><button class="pp-b2" data-act="pp-sdel">${svg("trash")}${esc(t("Slet"))}</button><button class="pp-b1" data-close>${esc(t("Gem"))}</button></div></div>`;
    } else if (SH.kind === "dish") {
      const d = P.menu.find((x) => x.id === SH.did);
      if (!d) return SH.s.close();
      html = `<div class="pp-shw" ${ids} data-did="${esc(d.id)}">${head(ctx, t("Ret retten"))}
        <div class="pp-dish"><button class="pp-dimg" data-act="pp-dart" aria-label="${esc(t("Skift tegning"))}"><img src="${esc(dishUrl(ctx, d))}" alt=""></button>
          <div class="pp-dcol"><input class="pp-in" value="${esc(d.name)}" data-in="pp-d" data-f="name" placeholder="${esc(t("Retten"))}" maxlength="80"><input class="pp-in pp-line" value="${esc(d.desc || "")}" data-in="pp-d" data-f="desc" placeholder="${esc(t("Kort beskrivelse"))}" maxlength="240"></div></div>
        <div class="pp-k">${esc(t("Serveres som"))}</div><div class="pp-chips">${coursesOf(P).map((c) => chip(d.course === c, "pp-dcourse", `data-c="${esc(c)}"`, esc(t(c)))).join("")}${newCourse(ctx)}</div>
        <div class="pp-chips pp-more"><button class="pp-chip" data-act="pp-dart">${esc(t("Anden tegning"))}</button><button class="pp-chip" data-act="pp-dpic">${svg("camera")}${esc(t("Eget billede"))}</button></div>
        <div class="pp-save"><button class="pp-b2" data-act="pp-ddel">${svg("trash")}${esc(t("Slet"))}</button><button class="pp-b1" data-close>${esc(t("Gem"))}</button></div></div>`;
    } else if (SH.kind === "pv") {
      // 0.91.2: Forhåndsvis asks first what the preview may use: the lamps, the music, the AI
      const c = (k, ic, n, sub) => tog(PV[k], "pv-ch", `data-f="${k}"`, `${svg(ic)} ${esc(t(n))}`, esc(t(sub)));
      html = `<div class="pp-shw" ${ids}>${head(ctx, t("Forhåndsvis"))}
        <p class="pp-p">${esc(t("Gå selskabet igennem nu, punkt for punkt. Vælg, hvad det må styre."))}</p>
        <div class="pp-tgs">${c("light", "sun", "Lys", "Scenernes lys på lamperne")}${c("music", "music", "Musik", "Playlisterne på højttalerne")}${c("ai", "sparkle", "AI", "Det AI'en siger")}</div>
        <div class="pp-save"><button class="pp-b2" data-close>${esc(t("Annullér"))}</button><button class="pp-b1" data-act="pv-start">${svg("eye")}${esc(t("Start forhåndsvisning"))}</button></div></div>`;
    } else if (SH.kind === "mai") {
      html = `<div class="pp-shw" ${ids}>${head(ctx, `✦ ${t("Lav menuen med AI")}`)}
        <p class="pp-p">${esc(t("Fra et link til menuen eller et billede eller en PDF af den. Den nuværende menu bliver erstattet."))}</p>
        <label class="pp-url">${svg("link")}<input type="url" data-in="pp-murl" placeholder="${esc(t("Link til menuen"))}" value="${esc(PP.murl || "")}"></label>
        <div class="pp-save"><button class="pp-b2" data-act="pp-mfile"${PP.menuBusy ? " disabled" : ""}>${svg("image")}${esc(t("Billede eller PDF"))}</button><button class="pp-b1" data-act="pp-mlink"${PP.menuBusy ? " disabled" : ""}>${esc(PP.menuBusy ? t("Læser menuen …") : t("Hent"))}</button></div></div>`;
    }
  }
  SH.s.el.innerHTML = html;
}

/* ---------------------------------------------------------------- Planlægger › Selskab */
/* The party settings shown: what has been set, and otherwise what a party made before 0.87.0 uses, so nothing changes
   the first time something is set. */
function seed(ctx) {
  for (const p of plansOf(ctx)) for (const b of p.blocks || []) if (b.type === "party" && b.party && p.kind !== "template") return { p, b };
  return null;
}
function cur(ctx) {
  const c = ctx.data?.settings?.party || {};
  const own = seed(ctx)?.b.party;
  const base = own || { scenes: {}, music: where(ctx, "stue"), lights: [], ai: { tone: "hjertelig", len: "mellem", tts: null, voice: "", task: null, where: "stue", speakers: where(ctx, "stue") }, wifi: null };
  return {
    ...c, // 0.92.0: what else is set (night) is kept
    scenes: { ...(base.scenes || {}), ...(c.scenes || {}) },
    music: "music" in c ? c.music : base.music || [],
    lights: "lights" in c ? c.lights : base.lights || [],
    ai: c.ai || base.ai,
    wifi: "wifi" in c ? c.wifi : base.wifi || null,
    white_off: c.white_off !== false,
  };
}
let SAVING = null;
function setC(ctx, fn, { sheet = true } = {}) {
  const next = JSON.parse(JSON.stringify(cur(ctx)));
  fn(next);
  SAVING = Promise.resolve(ctx.save("settings", { ...ctx.data.settings, party: next })).then(() => ctx.render(true));
  ctx.render(true);
  if (sheet) paintSheet(ctx);
}
const nightOf = (C) => ({ on: false, at: "23:00", less: 25, ...(C?.night || {}) });
function voicesFor(ctx, engine) {
  if (!engine) return [];
  return (
    ctx.load(
      `pp-voices:${engine}`,
      () =>
        ctx.hass
          .callWS({ type: "tts/engine/voices", engine_id: engine, language: "da-DK" })
          .then((r) => (r?.voices || []).map((v) => ({ id: v.voice_id, name: v.name })))
          .catch(() => []),
      3600e3
    ) || []
  );
}
const isCol = (ctx, id) => (ctx.attr(id, "supported_color_modes") || []).some((m) => ["hs", "xy", "rgb", "rgbw", "rgbww"].includes(m));
/* The lamps by room: a chip turns all of a room's lamps on or off at once. */
function lampRooms(ctx) {
  return houseRooms(ctx).map((r) => [r.name, r.lamps]);
}
function sceneLine(ctx, c) {
  const t = (s) => T(ctx, s);
  return [c.scene ? ctx.name(c.scene) : t("Byg scenen"), c.name || t("Ingen playlist"), volText(c)].filter(Boolean).join(" · ");
}
export function partySettingsHtml(ctx) {
  const t = (s, v) => T(ctx, s, v);
  const C = cur(ctx);
  const q = (k) => `<details class="pp-q"><summary aria-label="?">?</summary><p>${esc(t(k))}</p></details>`;
  const scenes = `<section class="pp-card"><h3>${esc(t("Scener"))}${q("Når et punkt i tidsplanen starter, tænder scenens lys, og dens playliste spiller på højttalerne med dens lydstyrke.")}</h3>
    ${SCENES.map((k) => {
      const c = C.scenes[k] || {};
      return c.look
        ? `<button class="pp-srow ps-r" data-act="ps-scene" data-scn="${k}" style="--a:${SCN[k].c1};--b:${SCN[k].c2}">${houseSvg(ctx, c.look, 96)}<span><b>${esc(t(SCN[k].n))}</b><small>${esc([t("{n} rum tændt", { n: litRooms(ctx, c.look) }), c.name || "", volText(c)].filter(Boolean).join(" · "))}</small></span>${svg("chev")}</button>`
        : `<button class="pp-srow" data-act="ps-scene" data-scn="${k}" style="--a:${SCN[k].c1};--b:${SCN[k].c2}"><span class="pp-si">${svg(SCN[k].ic)}</span><span><b>${esc(t(SCN[k].n))}</b><small>${esc(sceneLine(ctx, c))}</small></span>${svg("chev")}</button>`;
    }).join("")}</section>`;
  const sp = speakers(ctx);
  const rooms = lampRooms(ctx);
  const lit = new Set(C.lights);
  // 0.92.0: Dæmp om natten: after the time (until 06.00) the scenes' volumes and the voice are this much lower
  const N = nightOf(C);
  const night = `${tog(N.on, "ps-night", "", esc(t("Dæmp om natten")), esc(N.on ? t("Fra kl. {t} til kl. 6", { t: dot(N.at) }) : t("Fra")))}${
    N.on ? `<div class="pp-night"><label class="pp-mt">${svg("clock")}<input type="time" step="60" value="${esc(N.at)}" data-in="ps-night" data-f="at" aria-label="${esc(t("Fra kl."))}"></label><label class="pp-nless">${svg("moon")}<input type="range" min="0" max="80" step="5" value="${N.less}" data-in="ps-night" data-f="less" aria-label="${esc(t("Hvor meget lavere"))}"><b class="num">${esc(t("{n} % lavere", { n: N.less }))}</b></label></div>` : ""
  }`;
  const lamps = `<section class="pp-card"><h3>${esc(t("Højttalere og lys"))}${q("Musikken spiller på højttalerne. Partylyset bruger lamperne, mens party mode er tændt. Dæmp om natten: fra klokkeslættet og til kl. 6 er scenernes lydstyrke og stemmen så mange procent lavere.")}</h3>
    <div class="pp-k">${esc(t("Musikken spiller i"))}</div><div class="pp-chips">${sp.map((id) => chip(C.music.includes(id), "ps-music", `data-id="${esc(id)}"`, esc(ctx.name(id)))).join("") || `<small class="pp-none">${esc(t("Ingen højttalere"))}</small>`}</div>
    <div class="pp-k">${esc(t("Partylyset bruger"))}</div><div class="pp-chips">${rooms.map(([room, ids]) => chip(ids.every((x) => lit.has(x)), "ps-room", `data-room="${esc(room)}"`, `${ids.some((x) => isCol(ctx, x)) ? '<i class="pp-col"></i>' : ""}${esc(room)}`)).join("") || `<small class="pp-none">${esc(t("Ingen lamper"))}</small>`}</div>
    ${tog(C.white_off, "ps-white", "", esc(t("Kun lamper med farver")), esc(t("Hvide lamper slukkes i Beat")))}${night}</section>`;
  const A = C.ai || {};
  const ttsList = ctx.entities("tts");
  const eng = A.tts || ttsList.find((x) => /cloud/.test(x)) || ttsList[0] || "";
  const vs = voicesFor(ctx, eng);
  const ai = `<section class="pp-card"><h3>✦ ${esc(t("AI"))}${q("AI'en præsenterer retterne og siger noget ved punkter med ✦. Den bruger Home Assistants AI og tekst-til-tale.")}</h3>
    <div class="pp-k">${esc(t("Tone"))}</div><div class="pp-chips">${TONES.map(([v, n]) => chip(A.tone === v, "ps-ai", `data-f="tone" data-v="${v}"`, esc(t(n)))).join("")}</div>
    <div class="pp-k">${esc(t("Længde"))}</div><div class="pp-chips">${LENGTHS.map(([v, n, d]) => chip(A.len === v, "ps-ai", `data-f="len" data-v="${v}" title="${esc(t(d))}"`, esc(t(n)))).join("")}</div>
    <div class="pp-k">${esc(t("Stemme"))}</div><div class="pp-sel"><select data-in="ps-ai" data-f="tts" aria-label="${esc(t("Stemme"))}">${ttsList.map((id) => `<option value="${esc(id)}"${id === eng ? " selected" : ""}>${esc(ctx.name(id))}</option>`).join("") || `<option value="">${esc(t("Ingen tekst-til-tale"))}</option>`}</select>${vs.length ? `<select data-in="ps-ai" data-f="voice" aria-label="${esc(t("Stemme"))}"><option value="">${esc(t("Standardstemme"))}</option>${vs.map((v) => `<option value="${esc(v.id)}"${A.voice === v.id ? " selected" : ""}>${esc(v.name)}</option>`).join("")}</select>` : ""}</div>
    <div class="pp-k">${esc(t("Siges i"))}</div><div class="pp-chips">${sp.map((id) => chip((A.speakers || []).includes(id), "ps-aisp", `data-id="${esc(id)}"`, esc(ctx.name(id)))).join("") || `<small class="pp-none">${esc(t("Ingen højttalere"))}</small>`}</div>
    ${(A.speakers || []).length ? "" : `<small class="pp-none">${esc(t("Ingen valgt: siges hvor musikken spiller"))}</small>`}<div class="pp-k">${esc(t("Stemmens lydstyrke"))}</div>${(A.speakers || []).length > 1 ? (A.speakers || []).map((id) => { const v = A.vols?.[id] ?? A.vol ?? 45; return `<label class="pp-vol ps-vr"><span>${esc(ctx.name(id))}</span><input type="range" min="0" max="100" value="${v}" data-in="ps-aivol" data-id="${esc(id)}" aria-label="${esc(t("Lydstyrke i {room}", { room: ctx.name(id) }))}"><b class="num">${v}</b></label>`; }).join("") : `<label class="pp-vol">${svg("speaker")}<input type="range" min="0" max="100" value="${A.vol ?? 45}" data-in="ps-aivol" aria-label="${esc(t("Stemmens lydstyrke"))}"><b class="num">${A.vol ?? 45}</b></label>`}<div class="pp-hears"><button class="pp-hear" data-act="ps-hear">${svg("play")}${esc(t("Hør den"))}</button><button class="pp-hear alt" data-act="ps-voicetest">${svg("speaker")}${esc(t("Prøv stemmen"))}</button></div></section>`;
  const files = ctx.load("pp-wifi-files", () => ctx.ws("party/wifi").then((r) => r?.files || []).catch(() => []), 600e3) || [];
  const src = wifiUrl(ctx, C.wifi);
  const local = String(C.wifi || "").startsWith("/local/");
  const sug = !C.wifi && files[0];
  const qr = C.wifi || sug
    ? `<div class="pp-qr"><img src="${esc(C.wifi ? src : sug)}" alt=""><span><b>${esc(t(C.wifi ? (local ? "Fundet i www" : "Eget billede") : "Fundet i www"))}</b><small>${esc(C.wifi ? (local ? C.wifi : t("Lagt ind her")) : sug)}</small></span></div>`
    : `<p class="pp-none">${esc(t("Intet billede af QR-koden endnu"))}</p>`;
  const others = files.filter((f) => f !== C.wifi && f !== sug);
  const wifi = `<section class="pp-card"><h3>${esc(t("Gæste-wifi"))}${q("Gæsterne scanner QR-koden på køkkenskærmen. Hverdagsro finder billeder i www-mappen, der hedder noget med wifi eller qr.")}</h3>${qr}
    <div class="pp-chips pp-more">${sug ? `<button class="pp-chip on" data-act="ps-wifi" data-v="${esc(sug)}">${esc(t("Brug det"))}</button>` : ""}${others.map((f) => `<button class="pp-chip" data-act="ps-wifi" data-v="${esc(f)}">${esc(f.split("/").pop())}</button>`).join("")}<button class="pp-chip" data-act="ps-wifiup">${svg("image")}${esc(t(C.wifi ? "Skift billedet" : "Læg et billede ind"))}</button>${C.wifi ? `<button class="pp-chip" data-act="ps-wifi" data-v="">${esc(t("Fjern"))}</button>` : ""}</div></section>`;
  return `<div class="pp-setp">${scenes}${lamps}${ai}${wifi}</div>`;
}
function sceneSheet(ctx) {
  const t = (s, v) => T(ctx, s, v);
  const name = SH.scn;
  const c = cur(ctx).scenes[name] || {};
  return `<div class="pp-shw" data-scn="${name}">${head(ctx, t(SCN[name].n))}
    ${builderHtml(ctx, name, SH.look, SH.open, SH.from)}
    ${c.scene && !c.look ? `<p class="ps-old">${esc(t("Bruger nu Home Assistant-scenen {s}. Gem for at bruge den, du bygger her.", { s: ctx.name(c.scene) }))}</p>` : ""}
    <div class="pp-k">${esc(t("Playliste"))}</div>
    ${c.uri ? `<div class="pp-plc">${svg("music")}<b>${esc(c.name || t("Playliste"))}</b><button class="pp-chip" data-act="ps-plpick" data-uri="">${esc(t("Fjern"))}</button></div>` : ""}
    <label class="pp-url">${svg("search")}<input type="search" value="${esc(PP.plQ)}" data-in="ps-plq" placeholder="${esc(t("Søg i Spotify …"))}" enterkeyhint="search"></label>
    <div class="pp-hits">${hitsHtml()}</div>
    <div class="pp-k">${esc(t("Lydstyrke"))}</div>${volsHtml(ctx, c)}
    <div class="pp-save"><button class="pp-b2 ps-try" data-act="ps-try">${svg("play")}${esc(t("Prøv på lamperne"))}</button><button class="pp-b1" data-act="ps-save">${esc(t("Gem scenen"))}</button></div></div>`;
}
/* 0.91.12: the volume per speaker (room) in the scene; a speaker without its own uses the scene's one volume */
function volsHtml(ctx, c) {
  const t = (x, v) => T(ctx, x, v);
  const sp = cur(ctx).music || [];
  if (!sp.length) return `<label class="pp-vol">${svg("speaker")}<input type="range" min="0" max="100" value="${c.vol ?? 20}" data-in="ps-sc" data-f="vol" aria-label="${esc(t("Lydstyrke"))}"><b class="num">${c.vol ?? "–"}</b></label>`;
  return `${sp.map((id) => { const v = c.vols?.[id] ?? c.vol; return `<label class="pp-vol ps-vr"><span>${esc(ctx.name(id))}</span><input type="range" min="0" max="100" value="${v ?? 20}" data-in="ps-vol" data-id="${esc(id)}" aria-label="${esc(t("Lydstyrke i {room}", { room: ctx.name(id) }))}"><b class="num">${v ?? "–"}</b></label>`; }).join("")}<button class="pp-chip ps-vnow" data-act="ps-volnow">${svg("speaker")}${esc(t("Som lydstyrken er nu"))}</button>`;
}
export const volText = (c) => {
  const v = Object.values(c?.vols || {});
  if (!v.length) return c?.vol != null ? `${c.vol} %` : "";
  const lo = Math.min(...v), hi = Math.max(...v);
  return lo === hi ? `${lo} %` : `${lo}–${hi} %`;
};
const hitsHtml = () => PP.plHits.map((h) => `<button class="pp-hit" data-act="ps-plpick" data-uri="${esc(h.uri)}" data-name="${esc(h.name)}" data-acc="${esc(h.account)}">${h.image ? `<img src="${esc(h.image)}" alt="">` : svg("music")}<b>${esc(h.name)}</b><small>${esc(h.sub || "")}</small></button>`).join("");

/* ---------------------------------------------------------------- pictures */
async function shrink(file, max = 1400) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = bad;
      i.src = url;
    });
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement("canvas");
    cv.width = Math.round(img.naturalWidth * s);
    cv.height = Math.round(img.naturalHeight * s);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    return (await new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.85))) || file;
  } finally {
    URL.revokeObjectURL(url);
  }
}
function pick(ctx, accept, fn) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.style.display = "none";
  ctx.root.appendChild(input);
  input.addEventListener("change", () => {
    const f = input.files?.[0];
    input.remove();
    if (f) fn(f);
  });
  input.click();
}
async function upload(ctx, file) {
  const blob = await shrink(file);
  const res = await ctx.hass.fetchWithAuth("/api/hverdagsro/planner/image", { method: "POST", body: blob, headers: { "Content-Type": "image/jpeg" } });
  if (!res.ok) throw new Error(String(res.status));
  const { id } = await res.json();
  IMAGES[id] = URL.createObjectURL(blob);
  return id;
}
const b64 = (blob) =>
  new Promise((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] || "");
    r.onerror = bad;
    r.readAsDataURL(blob);
  });
function addDishes(ctx, pid, bid, list) {
  if (!list?.length) return ctx.toast(T(ctx, "AI'en fandt ingen retter"));
  save(ctx, pid, bid, (P) => {
    P.menu = list.slice(0, 20).map((d) => ({ id: nid("m"), course: d.course, name: d.name, desc: d.desc, img: null, art: plateFor(d) }));
  });
  SH?.s?.close();
  ctx.toast(T(ctx, "Menuen har {n} retter", { n: list.length }));
}

/* ---------------------------------------------------------------- actions */
function blockBefore(p, bid) {
  const i = (p.blocks || []).findIndex((x) => x.id === bid);
  return i > 0 ? p.blocks[i - 1].id : "";
}
const stepOf = (P, el) => P.steps.find((s) => s.id === el.closest("[data-sid]")?.dataset.sid);
const dishOf = (P, el) => P.menu.find((d) => d.id === el.closest("[data-did]")?.dataset.did);
let plT = 0;
export const acts = {
  "pp-tpl": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    const P = partyFor(ctx, el.dataset.k);
    const { p, b } = find(ctx, pid, bid);
    if (!b) return;
    const ops = [];
    // a plan with no day gets one, so the party has a date to start on
    if (p && !p.days?.length && !b.day) {
      const day = { id: nid("d"), name: T(ctx, KINDS[P.kind].n), date: null, from: null, to: null, place: "", cal: null, uid: null };
      ops.push({ op: "day", day });
      ops.push({ op: "block_move", id: bid, day: day.id, after: blockBefore(p, bid) });
    }
    ops.push({ op: "block", block: { id: bid, party: P, ...(b.title ? {} : { title: T(ctx, KINDS[P.kind].n) }) } });
    L.op(ctx, pid, ops);
  },
  "pp-tog": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => (P[el.dataset.f] = !P[el.dataset.f]));
  },
  "pv-go": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    PV.music = PV.ai = PV.light = true;
    openSheet(ctx, "pv", { pid, bid });
  },
  "pv-ch": (el, ev, ctx) => {
    PV[el.dataset.f] = !PV[el.dataset.f];
    paintSheet(ctx);
  },
  "pv-start": (el, ev, ctx) => {
    const P = partyAt(ctx, el);
    SH?.s?.close();
    pvCall(ctx, el, { step: P ? ordered(P)[0]?.id : null });
  },
  "pv-jump": (el, ev, ctx) => pvCall(ctx, el, { step: el.dataset.sid }),
  "pv-step": (el, ev, ctx) => {
    const P = partyAt(ctx, el), steps = P ? ordered(P) : [];
    const i = steps.findIndex((x) => x.id === ctx.data?.party?.step);
    const next = steps[Math.max(0, Math.min(steps.length - 1, i + +el.dataset.d))];
    if (next) pvCall(ctx, el, { step: next.id });
  },
  "pv-opt": (el, ev, ctx) => {
    const pv = ctx.data?.party?.preview || {};
    PV.music = pv.music !== false;
    PV.ai = pv.ai !== false;
    PV.light = pv.light !== false;
    PV[el.dataset.f] = !PV[el.dataset.f];
    pvCall(ctx, el, {});
  },
  "pv-end": async (el, ev, ctx) => {
    try {
      const r = await ctx.ws("party/stop", { sleep: false });
      if (r && ctx.data) ctx.data.party = r;
    } catch (e) {
      ctx.toast(T(ctx, "Det lykkedes ikke: {e}", { e: errText(ctx, e) }));
    }
    ctx.render(true);
  },
  "pp-step": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    openSheet(ctx, "step", { pid, bid, sid: el.dataset.sid });
  },
  "pp-stog": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => {
      const s = stepOf(P, el);
      if (s) s[el.dataset.f] = !s[el.dataset.f];
    });
  },
  "pp-sscene": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => {
      const s = stepOf(P, el);
      if (s) s.scene = el.dataset.v;
    });
  },
  "pp-course": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => {
      const s = stepOf(P, el);
      if (!s) return;
      const c = el.dataset.c, cs = new Set(s.courses || []);
      cs.has(c) ? cs.delete(c) : cs.add(c);
      s.courses = coursesOf(P).filter((x) => cs.has(x));
    });
  },
  "pp-sdel": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    const sid = el.closest("[data-sid]")?.dataset.sid;
    SH?.s?.close();
    save(ctx, pid, bid, (P) => (P.steps = P.steps.filter((s) => s.id !== sid)), { sheet: false });
  },
  "pp-sadd": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    const sid = nid("s");
    save(
      ctx,
      pid,
      bid,
      (P) => {
        const last = ordered(P).pop();
        const m = last ? (mins(last.t) + 30) % 1440 : mins(P.start || "18:00");
        P.steps.push({ id: sid, t: `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`, title: "", line: "", scene: last?.scene || "Hygge", say: false, courses: [], pause: false, check: false });
      },
      { sheet: false }
    );
    openSheet(ctx, "step", { pid, bid, sid });
  },
  "pp-dish": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    openSheet(ctx, "dish", { pid, bid, did: el.dataset.did });
  },
  "pp-cnew": (el, ev, ctx) => {
    PP.cnew = true;
    paintSheet(ctx);
    SH?.s?.el.querySelector(".pp-cin")?.focus();
  },
  "pp-dcourse": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => {
      const d = dishOf(P, el);
      if (d) d.course = el.dataset.c;
    });
  },
  "pp-dart": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => {
      const d = dishOf(P, el);
      if (d) Object.assign(d, { img: null, art: (plateFor(d) + 1) % PLATES.length });
    });
  },
  "pp-dpic": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    const did = el.closest("[data-did]").dataset.did;
    pick(ctx, "image/*", async (f) => {
      try {
        const id = await upload(ctx, f);
        save(ctx, pid, bid, (P) => {
          const d = P.menu.find((x) => x.id === did);
          if (d) d.img = id;
        });
      } catch (e) {
        ctx.toast(T(ctx, "Billedet kom ikke med: {e}", { e: errText(ctx, e) }));
      }
    });
  },
  "pp-ddel": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    const did = el.closest("[data-did]")?.dataset.did;
    SH?.s?.close();
    save(ctx, pid, bid, (P) => (P.menu = P.menu.filter((d) => d.id !== did)), { sheet: false });
  },
  "pp-dadd": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    const did = nid("m");
    save(ctx, pid, bid, (P) => P.menu.push({ id: did, course: "Hovedret", name: "", desc: "", img: null, art: 1 }), { sheet: false });
    openSheet(ctx, "dish", { pid, bid, did });
  },
  "pp-mai": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    openSheet(ctx, "mai", { pid, bid });
  },
  "pp-mlink": async (el, ev, ctx) => {
    const [pid, bid] = at(el);
    const url = (PP.murl || "").trim();
    if (!/^https?:\/\//.test(url)) return ctx.toast(T(ctx, "Skriv et link, der starter med https://"));
    PP.menuBusy = true;
    paintSheet(ctx);
    try {
      const r = await ctx.ws("party/menu", { plan: pid, url });
      addDishes(ctx, pid, bid, r?.dishes);
    } catch (e) {
      ctx.toast(T(ctx, "Menuen kunne ikke læses: {e}", { e: errText(ctx, e) }));
    } finally {
      PP.menuBusy = false;
      paintSheet(ctx);
    }
  },
  "pp-mfile": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    pick(ctx, "image/*,application/pdf", async (f) => {
      PP.menuBusy = true;
      paintSheet(ctx);
      try {
        const pdf = f.type === "application/pdf";
        const blob = pdf ? f : await shrink(f, 2000);
        if (blob.size > 6e6) throw new Error(T(ctx, "Filen er for stor"));
        const r = await ctx.ws("party/menu", { plan: pid, data: await b64(blob), mime: pdf ? "application/pdf" : "image/jpeg" });
        addDishes(ctx, pid, bid, r?.dishes);
      } catch (e) {
        ctx.toast(T(ctx, "Menuen kunne ikke læses: {e}", { e: errText(ctx, e) }));
      } finally {
        PP.menuBusy = false;
        paintSheet(ctx);
      }
    });
  },
  "pp-set": (el, ev, ctx) => {
    GO.tab = "selskab";
    ctx.go("planer");
  },
  // ---- Planlægger › Selskab
  "ps-scene": (el, ev, ctx) => {
    PP.plQ = "";
    PP.plHits = [];
    const own = cur(ctx).scenes[el.dataset.scn]?.look;
    openSheet(ctx, "scene", { scn: el.dataset.scn, look: own ? JSON.parse(JSON.stringify(own)) : budLook(ctx, el.dataset.scn), from: own ? null : "bud", open: null });
  },
  // ---- building a scene (0.88.0): the draft is kept in the sheet until Gem scenen
  "ps-from": (el, ev, ctx) => {
    const v = el.dataset.v;
    SH.look = v === "now" ? nowLook(ctx) : v === "off" ? offLook(ctx) : budLook(ctx, SH.scn);
    SH.from = v;
    paintSheet(ctx);
  },
  "ps-room-open": (el, ev, ctx) => {
    SH.open = SH.open === el.dataset.room ? null : el.dataset.room;
    paintSheet(ctx);
  },
  "ps-room-on": (el, ev, ctx) => {
    const r = houseRooms(ctx).find((x) => x.key === el.dataset.room);
    if (!r) return;
    const lit = r.lamps.some((id) => SH.look[id]?.on);
    const bud = budLook(ctx, SH.scn);
    for (const id of r.lamps) {
      const was = SH.look[id] || bud[id] || { bri: 60, c: shown(ctx, id, "2700") };
      SH.look[id] = { bri: was.bri || 60, c: was.c || "2700", on: !lit };
    }
    SH.from = null;
    paintSheet(ctx);
  },
  "ps-room-skip": (el, ev, ctx) => {
    const r = houseRooms(ctx).find((x) => x.key === el.dataset.room);
    for (const id of r?.lamps || []) delete SH.look[id];
    SH.from = null;
    paintSheet(ctx);
  },
  "ps-lon": (el, ev, ctx) => {
    const id = el.dataset.id, l = SH.look[id];
    SH.look[id] = { ...(l || {}), bri: l?.bri || 60, c: l?.c || shown(ctx, id, "2700"), on: !(l && l.on) };
    SH.from = null;
    paintSheet(ctx);
  },
  // 0.91.11: each lamp tændt, slukket or rør ikke (not in the look: the scene leaves it as it is)
  "ps-lst": (el, ev, ctx) => {
    const id = el.dataset.id, l = SH.look[id], v = el.dataset.v;
    if (v === "skip") delete SH.look[id];
    else SH.look[id] = { ...(l || {}), bri: l?.bri || 60, c: l?.c || shown(ctx, id, "2700"), on: v === "on" };
    SH.from = null;
    paintSheet(ctx);
  },
  "ps-lc": (el, ev, ctx) => {
    const id = el.dataset.id;
    SH.look[id] = { bri: SH.look[id]?.bri || 60, on: true, c: el.dataset.c };
    SH.from = null;
    paintSheet(ctx);
  },
  // 0.91.12: the scene's volume per speaker as the speakers play now
  "ps-volnow": (el, ev, ctx) => {
    const name = el.closest("[data-scn]").dataset.scn, vols = {};
    for (const inp of el.closest("[data-scn]").querySelectorAll("[data-in=ps-vol]")) {
      const lv = ctx.hass.states[inp.dataset.id]?.attributes?.volume_level;
      if (typeof lv !== "number") continue;
      vols[inp.dataset.id] = Math.round(lv * 100);
      inp.value = vols[inp.dataset.id];
      inp.nextElementSibling.textContent = vols[inp.dataset.id];
    }
    if (!Object.keys(vols).length) return ctx.toast(T(ctx, "Højttalerne siger ikke deres lydstyrke"));
    setC(ctx, (C) => (C.scenes[name] = { ...(C.scenes[name] || {}), vols: { ...(C.scenes[name]?.vols || {}), ...vols } }), { sheet: false });
  },
  "ps-try": async (el, ev, ctx) => {
    try {
      await ctx.ws("party/try", { look: SH.look });
      ctx.toast(T(ctx, "Scenen er tændt"));
    } catch (e) {
      ctx.toast(T(ctx, "Det lykkedes ikke: {e}", { e: errText(ctx, e) }));
    }
  },
  "ps-save": (el, ev, ctx) => {
    const name = SH.scn, look = SH.look;
    setC(ctx, (C) => (C.scenes[name] = { ...(C.scenes[name] || {}), look: Object.keys(look).length ? look : null, scene: null }), { sheet: false });
    SH?.s?.close();
    ctx.toast(T(ctx, "{s} er gemt", { s: T(ctx, SCN[name].n) }));
  },
  "ps-plpick": (el, ev, ctx) => {
    const name = el.closest("[data-scn]").dataset.scn;
    setC(ctx, (C) => {
      const c = { ...(C.scenes[name] || {}) };
      if (el.dataset.uri) Object.assign(c, { uri: el.dataset.uri, name: el.dataset.name, account: el.dataset.acc || null });
      else Object.assign(c, { uri: null, name: "", account: null });
      C.scenes[name] = c;
    });
    PP.plHits = [];
    PP.plQ = "";
    paintSheet(ctx);
  },
  "ps-music": (el, ev, ctx) => {
    setC(ctx, (C) => {
      const s = new Set(C.music);
      s.has(el.dataset.id) ? s.delete(el.dataset.id) : s.add(el.dataset.id);
      C.music = [...s];
    });
  },
  "ps-room": (el, ev, ctx) => {
    const ids = lampRooms(ctx).find(([room]) => room === el.dataset.room)?.[1] || [];
    setC(ctx, (C) => {
      const s = new Set(C.lights);
      const all = ids.every((x) => s.has(x));
      ids.forEach((x) => (all ? s.delete(x) : s.add(x)));
      C.lights = [...s];
    });
  },
  "ps-white": (el, ev, ctx) => setC(ctx, (C) => (C.white_off = !C.white_off)),
  "ps-ai": (el, ev, ctx) => setC(ctx, (C) => (C.ai = { ...C.ai, [el.dataset.f]: el.dataset.v })),
  // 0.89.0: the AI speaks on one or more of the house's speakers
  "ps-aisp": (el, ev, ctx) => {
    setC(ctx, (C) => {
      const s = new Set(C.ai?.speakers || []);
      s.has(el.dataset.id) ? s.delete(el.dataset.id) : s.add(el.dataset.id);
      C.ai = { ...C.ai, speakers: [...s] };
    });
  },
  "ps-where": (el, ev, ctx) => setC(ctx, (C) => (C.ai = { ...C.ai, where: el.dataset.v, speakers: where(ctx, el.dataset.v) })),
  "ps-hear": async (el, ev, ctx) => {
    const s = seed(ctx);
    if (!s) return ctx.toast(T(ctx, "Lav et selskab i en plan først"));
    await L.flush(ctx);
    try {
      const r = await ctx.ws("party/say", { kind: "velkomst", plan: s.p.id, block: s.b.id });
      if (r?.text) ctx.toast(`✦ ${r.text}`);
    } catch (e) {
      ctx.toast(T(ctx, "Det lykkedes ikke: {e}", { e: errText(ctx, e) }));
    }
  },
  /* 0.92.0: Prøv stemmen: a short sentence on the voice's speakers at the voice's volumes (and the night's) */
  "ps-voicetest": async (el, ev, ctx) => {
    if (PP.vtBusy) return;
    PP.vtBusy = true;
    try {
      await L.flush(ctx);
      await SAVING?.catch(() => null);
      await ctx.ws("party/voicetest");
    } catch (e) {
      ctx.toast(T(ctx, "Det lykkedes ikke: {e}", { e: errText(ctx, e) }));
    } finally {
      PP.vtBusy = false;
    }
  },
  "ps-night": (el, ev, ctx) => setC(ctx, (C) => (C.night = { ...nightOf(C), on: !nightOf(C).on }), { sheet: false }),
  /* 0.92.0: when the party ends: 3 hours after its last step (tail), when the music has been off (quiet), at a time */
  "pp-end": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => (P.end = el.dataset.v === "time" ? { mode: "time", t: P.end?.t || endDefault(P) } : { mode: el.dataset.v }));
  },
  "ps-wifi": (el, ev, ctx) => setC(ctx, (C) => (C.wifi = el.dataset.v || null)),
  "ps-wifiup": (el, ev, ctx) => {
    pick(ctx, "image/*", async (f) => {
      try {
        const id = await upload(ctx, f);
        setC(ctx, (C) => (C.wifi = id));
      } catch (e) {
        ctx.toast(T(ctx, "Billedet kom ikke med: {e}", { e: errText(ctx, e) }));
      }
    });
  },
};
export const inputs = {
  "pp-f": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => (P[el.dataset.f] = el.value || P[el.dataset.f]));
  },
  "pp-s": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    const f = el.dataset.f;
    const [pid, bid] = at(el);
    save(
      ctx,
      pid,
      bid,
      (P) => {
        const s = stepOf(P, el);
        if (s && (f !== "t" || el.value)) s[f] = el.value;
      },
      { sheet: false }
    );
  },
  "pp-d": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    const [pid, bid] = at(el);
    save(
      ctx,
      pid,
      bid,
      (P) => {
        const d = dishOf(P, el);
        if (d) d[el.dataset.f] = el.value;
      },
      { sheet: false }
    );
  },
  "pp-cnew": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    const name = el.value.split(/\s+/).filter(Boolean).join(" ").slice(0, 30);
    PP.cnew = false;
    const [pid, bid] = at(el);
    if (!name) return paintSheet(ctx);
    save(ctx, pid, bid, (P) => {
      const known = coursesOf(P).find((c) => c.toLowerCase() === name.toLowerCase()) || name;
      if (!coursesOf(P).includes(known)) P.courses = [...(P.courses || []), known];
      const s = stepOf(P, el), d = dishOf(P, el);
      if (s && !(s.courses || []).includes(known)) s.courses = coursesOf(P).filter((x) => x === known || (s.courses || []).includes(x));
      if (d) d.course = known;
    });
  },
  "pp-murl": (el) => {
    PP.murl = el.value;
  },
  "ps-ai": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    setC(ctx, (C) => (C.ai = { ...C.ai, [el.dataset.f]: el.value || null, ...(el.dataset.f === "tts" ? { voice: "" } : {}) }), { sheet: false });
  },
  "ps-sc": (el, ev, ctx) => {
    if (ev.type !== "change") {
      if (el.dataset.f === "vol") el.nextElementSibling.textContent = el.value;
      return;
    }
    const name = el.closest("[data-scn]").dataset.scn;
    setC(ctx, (C) => (C.scenes[name] = { ...(C.scenes[name] || {}), [el.dataset.f]: el.dataset.f === "vol" ? +el.value : el.value || null }), { sheet: false });
  },
  "ps-night": (el, ev, ctx) => {
    const f = el.dataset.f;
    if (f === "less") {
      const b = el.parentElement.querySelector("b");
      if (b) b.textContent = T(ctx, "{n} % lavere", { n: el.value });
    }
    if (ev.type !== "change" || (f === "at" && !el.value)) return;
    setC(ctx, (C) => (C.night = { ...nightOf(C), [f]: f === "less" ? +el.value : el.value }), { sheet: false });
  },
  "pp-endt": (el, ev, ctx) => {
    if (ev.type !== "change" || !el.value) return;
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => (P.end = { mode: "time", t: el.value }));
  },
  "ps-aivol": (el, ev, ctx) => {
    el.nextElementSibling.textContent = el.value;
    if (ev.type !== "change") return;
    const id = el.dataset.id;
    // 0.91.15: one volume per speaker when the voice speaks in more than one room
    setC(ctx, (C) => (C.ai = id ? { ...C.ai, vols: { ...(C.ai?.vols || {}), [id]: +el.value } } : { ...C.ai, vol: +el.value }), { sheet: false });
  },
  "ps-vol": (el, ev, ctx) => {
    el.nextElementSibling.textContent = el.value;
    if (ev.type !== "change") return;
    const name = el.closest("[data-scn]").dataset.scn, id = el.dataset.id;
    setC(ctx, (C) => (C.scenes[name] = { ...(C.scenes[name] || {}), vols: { ...(C.scenes[name]?.vols || {}), [id]: +el.value } }), { sheet: false });
  },
  "ps-rbri": (el, ev, ctx) => {
    const r = houseRooms(ctx).find((x) => x.key === el.dataset.room);
    if (!r) return;
    for (const id of r.lamps) if (SH.look[id]?.on) SH.look[id] = { ...SH.look[id], bri: +el.value };
    SH.from = null;
    el.nextElementSibling.textContent = `${el.value} %`;
    if (ev.type === "change") paintSheet(ctx);
    else {
      const h = SH.s?.el.querySelector(".ps-hero");
      if (h) h.innerHTML = houseSvg(ctx, SH.look, 400);
    }
  },
  "ps-bri": (el, ev, ctx) => {
    const id = el.dataset.id;
    SH.look[id] = { ...(SH.look[id] || {}), c: SH.look[id]?.c || shown(ctx, id, "2700"), on: true, bri: +el.value };
    SH.from = null;
    el.nextElementSibling.textContent = `${el.value} %`;
    if (ev.type === "change") paintSheet(ctx);
    else {
      const h = SH.s?.el.querySelector(".ps-hero");
      if (h) h.innerHTML = houseSvg(ctx, SH.look, 400);
    }
  },
  "ps-plq": (el, ev, ctx) => {
    PP.plQ = el.value;
    clearTimeout(plT);
    const q = PP.plQ.trim();
    if (q.length < 2) return;
    plT = setTimeout(async () => {
      try {
        const acc = (await ctx.ws("spotify/accounts"))?.accounts?.[0]?.id;
        if (!acc) return ctx.toast(T(ctx, "Spotify er ikke sat op"));
        const r = await ctx.ws("spotify/search", { account: acc, query: q });
        if (PP.plQ.trim() !== q) return;
        PP.plHits = [...(r?.playlists || []), ...(r?.albums || [])].slice(0, 8).map((x) => ({ uri: x.uri, name: x.name, sub: x.sub, image: x.image, account: acc }));
        const box = SH?.s?.el.querySelector(".pp-hits");
        if (box) box.innerHTML = hitsHtml();
      } catch (e) {
        /* no Spotify */
      }
    }, 400);
  },
};
