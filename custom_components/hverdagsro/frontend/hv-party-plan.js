/* Hverdagsro – Selskab in Planlægger (0.86.0): the party block, the one place a party is set up.

   The block holds what Home Assistant carries out on the day (party.py) and what the screens show (hv-party.js):
   the start and whether it starts by itself, the tidsplan (time, title, line, scene, ✦ the AI says it, the courses
   served, pause, Godnat), the five scenes (a Home Assistant scene, a Spotify playlist, the volume), the menu (a picture
   or a drawn plate per dish; made by the AI from a link, a picture or a PDF), the AI's settings (tone, length, voice,
   where it is said, Hør den), the party's speakers and lamps, and the guests' wifi as a picture of its QR code.
   A new block starts from a template (Nytårsaften, Juleaften, Julefrokost, Middag med venner, Fest, Fødselsdag).
   Every change sends the whole party as one block op. CSS prefix pp-. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import * as L from "./hv-plan-live.js";
import { IMAGES, loadImage } from "./hv-plan-blocks.js";
import { plateUri, plateFor, PLATES } from "./hv-party-art.js";
import { SCN, SCENES, KINDS, KIND_ORDER, COURSES, TONES, LENGTHS, newParty, dot } from "./hv-party.js";

const T = (ctx, s, v) => ctx.t(s, v);
const nid = (p) => `${p}${Math.random().toString(36).slice(2, 10)}`;
const PP = { open: {}, pl: null, plQ: "", plHits: [], menuBusy: false, voices: {} };

function plansOf(ctx) {
  return ctx.data?.planner?.plans || [];
}
function find(ctx, pid, bid) {
  const p = plansOf(ctx).find((x) => x.id === pid);
  return { p, b: p?.blocks?.find((x) => x.id === bid) };
}
function save(ctx, pid, bid, fn, { quiet = false } = {}) {
  const { b } = find(ctx, pid, bid);
  if (!b) return;
  const party = JSON.parse(JSON.stringify(b.party || newParty()));
  fn(party);
  L.op(ctx, pid, [{ op: "block", block: { id: bid, party } }], { quiet, group: `py:${bid}` });
}
const mins = (t) => (t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : 0);
const at = (el) => [el.closest("[data-plan]")?.dataset.plan || el.dataset.plan, el.closest("[data-pblk]")?.dataset.pblk];

/* ---------------------------------------------------------------- drawing */
const chip = (on, act, attrs, label) => `<button class="pp-chip${on ? " on" : ""}" data-act="${act}" ${attrs} aria-pressed="${!!on}">${label}</button>`;
function sceneOpts(ctx, cur) {
  return SCENES.map((k) => `<option value="${k}"${k === cur ? " selected" : ""}>${esc(T(ctx, SCN[k].n))}</option>`).join("");
}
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

export function partyPlanHtml(ctx, p, b, edit) {
  const P = b.party;
  const t = (s, v) => T(ctx, s, v);
  if (!P) {
    if (!edit) return "";
    return `<div class="pp" data-pblk="${esc(b.id)}" data-plan="${esc(p.id)}"><div class="pp-h"><span class="pp-ic">${svg("party")}</span><b>${esc(t("Selskab"))}</b><small>${esc(t("Vælg en skabelon at starte fra"))}</small></div>
      <div class="pp-tpls">${[...KIND_ORDER, "egen"].map((k) => `<button class="pp-tpl" data-act="pp-tpl" data-k="${k}" style="--a:${KINDS[k].c1};--b:${KINDS[k].c2}"><span>${svg(KINDS[k].ic)}</span><b>${esc(t(KINDS[k].n))}</b><small>${esc(KINDS[k].sub ? `${dot(KINDS[k].start)} · ${t(KINDS[k].sub)}` : t("Tom tidsplan"))}</small></button>`).join("")}</div></div>`;
  }
  const k = KINDS[P.kind] || KINDS.egen;
  const ro = edit ? "" : " disabled";
  const day = (p.days || []).find((d) => d.id === b.day) || ((p.days || []).length === 1 ? p.days[0] : null);
  const head = `<div class="pp-h" style="--a:${k.c1};--b:${k.c2}"><span class="pp-ic">${svg(k.ic)}</span><b>${esc(t(k.n))}</b>
    <label class="pp-start">${esc(t("Start"))}<input type="time" value="${esc(P.start)}" data-in="pp-f" data-f="start"${ro}></label>
    ${chip(P.auto, "pp-tog", 'data-f="auto"', `${svg("clock")}${esc(t("Starter af sig selv"))}`)}
    ${day?.date ? "" : `<small class="pp-warn">${esc(t("Giv dagen en dato, så starter selskabet af sig selv"))}</small>`}
    ${day?.date ? `<button class="pp-go" data-act="py-start" data-plan="${esc(p.id)}" data-blk="${esc(b.id)}">${svg("play")}${esc(t("Start nu"))}</button>` : ""}</div>`;
  // Tidsplan
  // in time order; a time before the start is after midnight
  const s0 = mins(P.start || "18:00"), key = (s) => (mins(s.t) < s0 - 60 ? mins(s.t) + 1440 : mins(s.t));
  const ordered = [...(P.steps || [])].sort((a, c) => key(a) - key(c));
  const row = (s) => `<div class="pp-step" data-sid="${esc(s.id)}" style="--a:${SCN[s.scene]?.c1};--b:${SCN[s.scene]?.c2}">
      <input class="num" type="time" value="${esc(s.t)}" data-in="pp-s" data-f="t" aria-label="${esc(t("Tidspunkt"))}"${ro}>
      <input value="${esc(s.title)}" data-in="pp-s" data-f="title" placeholder="${esc(t("Punkt"))}" maxlength="60"${ro}>
      <select data-in="pp-s" data-f="scene" aria-label="${esc(t("Scene"))}"${ro}>${sceneOpts(ctx, s.scene)}</select>
      <input class="pp-line" value="${esc(s.line || "")}" data-in="pp-s" data-f="line" placeholder="${esc(t("En linje om punktet"))}" maxlength="200"${ro}>
      <div class="pp-flags">${chip(s.say, "pp-stog", 'data-f="say"', `✦ ${esc(t("AI siger det"))}`)}${chip(s.pause, "pp-stog", 'data-f="pause"', `${svg("pause")}${esc(t("Pause"))}`)}${chip(s.check, "pp-stog", 'data-f="check"', `${svg("moon")}${esc(t("Godnat"))}`)}
        <span class="pp-food">${svg("food")}${COURSES.map((c) => chip((s.courses || []).includes(c), "pp-course", `data-c="${c}"`, esc(t(c)))).join("")}</span>
        ${edit ? `<button class="pp-x" data-act="pp-sdel" aria-label="${esc(t("Fjern punktet"))}">${svg("trash")}</button>` : ""}</div></div>`;
  const tid = `<section class="pp-sec"><h4>${svg("clock")}${esc(t("Tidsplan"))}<small>${esc(t("✦ = AI'en siger noget, når punktet starter"))}</small></h4>${ordered.map(row).join("")}${edit ? `<button class="pp-add" data-act="pp-sadd">${svg("plus")}${esc(t("Nyt punkt"))}</button>` : ""}</section>`;
  // Scener
  const haScenes = ctx.entities("scene");
  const used = SCENES.filter((x) => (P.steps || []).some((s) => s.scene === x));
  const scRow = (name) => {
    const c = P.scenes?.[name] || {};
    const open = PP.pl === `${b.id}:${name}`;
    return `<div class="pp-scene" data-scn="${name}" style="--a:${SCN[name].c1};--b:${SCN[name].c2}"><span class="pp-sci">${svg(SCN[name].ic)}</span><b>${esc(t(SCN[name].n))}</b>
      <select data-in="pp-sc" data-f="scene" aria-label="${esc(t("Lysscene"))}"${ro}><option value="">${esc(t("Ingen lysscene"))}</option>${haScenes.map((id) => `<option value="${esc(id)}"${c.scene === id ? " selected" : ""}>${esc(ctx.name(id))}</option>`).join("")}</select>
      <button class="pp-pl${c.uri ? " on" : ""}" data-act="pp-plopen"${ro}>${svg("music")}<span>${esc(c.name || t("Vælg playlist"))}</span></button>
      <label class="pp-vol">${svg("speaker")}<input type="range" min="0" max="100" value="${c.vol ?? 20}" data-in="pp-sc" data-f="vol" aria-label="${esc(t("Lydstyrke"))}"${ro}><b class="num">${c.vol ?? "–"}</b></label>
      ${open ? `<div class="pp-plq"><label>${svg("search")}<input type="search" value="${esc(PP.plQ)}" data-in="pp-plq" placeholder="${esc(t("Søg i Spotify …"))}" enterkeyhint="search"></label>${PP.plHits.map((h) => `<button class="pp-hit" data-act="pp-plpick" data-uri="${esc(h.uri)}" data-name="${esc(h.name)}" data-acc="${esc(h.account)}">${h.image ? `<img src="${esc(h.image)}" alt="">` : svg("music")}<b>${esc(h.name)}</b><small>${esc(h.sub || "")}</small></button>`).join("")}${c.uri ? `<button class="pp-chip" data-act="pp-plpick" data-uri="">${esc(t("Ingen playlist"))}</button>` : ""}</div>` : ""}</div>`;
  };
  const sce = `<section class="pp-sec"><h4>${svg("sparkle")}${esc(t("Scener"))}<small>${esc(t("Lys og musik, når et punkt med scenen starter"))}</small></h4>${(used.length ? used : SCENES).map(scRow).join("")}</section>`;
  // Menu
  const dish = (d) => {
    const url = d.img && IMAGES[d.img] && !["loading", "error"].includes(IMAGES[d.img]) ? IMAGES[d.img] : plateUri(plateFor(d));
    if (d.img && !IMAGES[d.img]) loadImage(ctx, d.img).then(() => ctx.render(true));
    return `<div class="pp-dish" data-did="${esc(d.id)}"><button class="pp-dimg" data-act="pp-dart" aria-label="${esc(t("Skift tegning"))}"${ro}><img src="${esc(url)}" alt=""></button>
      <div class="pp-dcol"><select data-in="pp-d" data-f="course"${ro}>${COURSES.map((c) => `<option${d.course === c ? " selected" : ""}>${esc(t(c))}</option>`).join("")}</select>
      <input value="${esc(d.name)}" data-in="pp-d" data-f="name" placeholder="${esc(t("Retten"))}" maxlength="80"${ro}><input value="${esc(d.desc || "")}" data-in="pp-d" data-f="desc" placeholder="${esc(t("Kort beskrivelse"))}" maxlength="240"${ro}></div>
      ${edit ? `<div class="pp-dbtn"><button data-act="pp-dpic" aria-label="${esc(t("Eget billede"))}">${svg("camera")}</button><button data-act="pp-ddel" aria-label="${esc(t("Fjern retten"))}">${svg("trash")}</button></div>` : ""}</div>`;
  };
  const ai = edit
    ? `<div class="pp-mai"><b>✦ ${esc(t("Lav menuen med AI"))}</b><label>${svg("link")}<input type="url" data-in="pp-murl" placeholder="${esc(t("Link til menuen"))}" value="${esc(PP.murl || "")}"></label><button class="pp-chip" data-act="pp-mlink"${PP.menuBusy ? " disabled" : ""}>${esc(PP.menuBusy ? t("Læser menuen …") : t("Hent"))}</button><button class="pp-chip" data-act="pp-mfile"${PP.menuBusy ? " disabled" : ""}>${svg("image")}${esc(t("Billede eller PDF"))}</button></div>`
    : "";
  const menu = `<section class="pp-sec"><h4>${svg("food")}${esc(t("Menu"))}<small>${esc(t("Tryk på tallerkenen for en anden tegning"))}</small></h4>${(P.menu || []).map(dish).join("")}${edit ? `<button class="pp-add" data-act="pp-dadd">${svg("plus")}${esc(t("Ny ret"))}</button>` : ""}${ai}</section>`;
  // AI
  const A = P.ai || {};
  const ttsList = ctx.entities("tts");
  const eng = A.tts || ttsList.find((x) => /cloud/.test(x)) || ttsList[0] || "";
  const vs = voicesFor(ctx, eng);
  const aiSec = `<section class="pp-sec"><h4>✦ ${esc(t("AI"))}<small>${esc(t("Indstilles én gang. Præsentér og ✦-punkter siger resten selv"))}</small></h4>
    <div class="pp-row"><span>${esc(t("Tone"))}</span>${TONES.map(([v, n]) => chip(A.tone === v, "pp-ai", `data-f="tone" data-v="${v}"`, esc(t(n)))).join("")}</div>
    <div class="pp-row"><span>${esc(t("Længde"))}</span>${LENGTHS.map(([v, n, d]) => chip(A.len === v, "pp-ai", `data-f="len" data-v="${v}" title="${esc(t(d))}"`, esc(t(n)))).join("")}</div>
    <div class="pp-row"><span>${esc(t("Stemme"))}</span><select data-in="pp-ai" data-f="tts"${ro}>${ttsList.map((id) => `<option value="${esc(id)}"${id === eng ? " selected" : ""}>${esc(ctx.name(id))}</option>`).join("") || `<option value="">${esc(t("Ingen tekst-til-tale"))}</option>`}</select>${vs.length ? `<select data-in="pp-ai" data-f="voice"${ro}><option value="">${esc(t("Standardstemme"))}</option>${vs.map((v) => `<option value="${esc(v.id)}"${A.voice === v.id ? " selected" : ""}>${esc(v.name)}</option>`).join("")}</select>` : ""}</div>
    <div class="pp-row"><span>${esc(t("Hvor"))}</span>${[["kok", "Køkken"], ["stue", "Stue + køkken"], ["alle", "Hele huset"]].map(([v, n]) => chip(A.where === v, "pp-where", `data-v="${v}"`, esc(t(n)))).join("")}${edit ? `<button class="pp-hear" data-act="pp-hear">${svg("play")}${esc(t("Hør den"))}</button>` : ""}</div></section>`;
  // Musik og lys
  const sp = speakers(ctx);
  const lights = ctx.entities("light").filter((id) => !/_group$|^light\.all/.test(id)).slice(0, 60);
  const isCol = (id) => (ctx.attr(id, "supported_color_modes") || []).some((m) => ["hs", "xy", "rgb", "rgbw", "rgbww"].includes(m));
  const ml = `<section class="pp-sec"><h4>${svg("speaker")}${esc(t("Højttalere og lys"))}<small>${esc(t("Partylyset bruger lamperne, mens party mode er tændt"))}</small></h4>
    <div class="pp-row wrap"><span>${esc(t("Musik"))}</span>${sp.map((id) => chip((P.music || []).includes(id), "pp-list", `data-f="music" data-id="${esc(id)}"`, esc(ctx.name(id)))).join("")}</div>
    <div class="pp-row wrap"><span>${esc(t("Lamper"))}</span>${[...lights.filter(isCol), ...lights.filter((x) => !isCol(x))].map((id) => chip((P.lights || []).includes(id), "pp-list", `data-f="lights" data-id="${esc(id)}"`, `${isCol(id) ? '<i class="pp-col"></i>' : ""}${esc(ctx.name(id))}`)).join("")}</div></section>`;
  // Gæste-wifi
  const wf = P.wifi && IMAGES[P.wifi] && !["loading", "error"].includes(IMAGES[P.wifi]) ? IMAGES[P.wifi] : null;
  if (P.wifi && !IMAGES[P.wifi]) loadImage(ctx, P.wifi).then(() => ctx.render(true));
  const wifi = `<section class="pp-sec"><h4>${svg("wifi")}${esc(t("Gæste-wifi"))}<small>${esc(t("Et billede af QR-koden, som gæsterne kan scanne"))}</small></h4><div class="pp-row">${wf ? `<img class="pp-qr" src="${esc(wf)}" alt="">` : ""}${edit ? `<button class="pp-chip" data-act="pp-wifi">${svg("image")}${esc(t(wf ? "Skift billedet" : "Læg et billede ind"))}</button>${P.wifi ? `<button class="pp-chip" data-act="pp-wifix">${esc(t("Fjern"))}</button>` : ""}` : ""}</div></section>`;
  return `<div class="pp" data-pblk="${esc(b.id)}" data-plan="${esc(p.id)}">${head}${tid}${sce}${menu}${aiSec}${ml}${wifi}</div>`;
}

function voicesFor(ctx, engine) {
  if (!engine) return [];
  const lang = "da-DK";
  return (
    ctx.load(
      `pp-voices:${engine}`,
      () =>
        ctx.hass
          .callWS({ type: "tts/engine/voices", engine_id: engine, language: lang })
          .then((r) => (r?.voices || []).map((v) => ({ id: v.voice_id, name: v.name })))
          .catch(() => []),
      3600e3
    ) || []
  );
}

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
  "pp-stog": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => {
      const s = stepOf(P, el);
      if (s) s[el.dataset.f] = !s[el.dataset.f];
    });
  },
  "pp-course": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => {
      const s = stepOf(P, el);
      if (!s) return;
      const c = el.dataset.c, cs = new Set(s.courses || []);
      cs.has(c) ? cs.delete(c) : cs.add(c);
      s.courses = COURSES.filter((x) => cs.has(x));
    });
  },
  "pp-sdel": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => (P.steps = P.steps.filter((s) => s.id !== el.closest("[data-sid]")?.dataset.sid)));
  },
  "pp-sadd": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => {
      const last = [...P.steps].pop();
      const m = last ? (+last.t.slice(0, 2) * 60 + +last.t.slice(3, 5) + 30) % 1440 : 18 * 60;
      P.steps.push({ id: nid("s"), t: `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`, title: "", line: "", scene: last?.scene || "Hygge", say: false, courses: [], pause: false, check: false });
    });
  },
  "pp-plopen": (el, ev, ctx) => {
    const [, bid] = at(el);
    const k = `${bid}:${el.closest("[data-scn]").dataset.scn}`;
    PP.pl = PP.pl === k ? null : k;
    PP.plHits = [];
    PP.plQ = "";
    ctx.render(true);
  },
  "pp-plpick": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    const name = el.closest("[data-scn]").dataset.scn;
    save(ctx, pid, bid, (P) => {
      P.scenes = P.scenes || {};
      const c = { ...(P.scenes[name] || {}) };
      if (el.dataset.uri) Object.assign(c, { uri: el.dataset.uri, name: el.dataset.name, account: el.dataset.acc || null });
      else Object.assign(c, { uri: null, name: "", account: null });
      P.scenes[name] = c;
    });
    PP.pl = null;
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
        ctx.toast(T(ctx, "Billedet kom ikke med: {e}", { e: e?.message || e }));
      }
    });
  },
  "pp-ddel": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => (P.menu = P.menu.filter((d) => d.id !== el.closest("[data-did]")?.dataset.did)));
  },
  "pp-dadd": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => P.menu.push({ id: nid("m"), course: "Hovedret", name: "", desc: "", img: null, art: 1 }));
  },
  "pp-mlink": async (el, ev, ctx) => {
    const [pid, bid] = at(el);
    const url = (PP.murl || "").trim();
    if (!/^https?:\/\//.test(url)) return ctx.toast(T(ctx, "Skriv et link, der starter med https://"));
    PP.menuBusy = true;
    ctx.render(true);
    try {
      const r = await ctx.ws("party/menu", { plan: pid, url });
      addDishes(ctx, pid, bid, r?.dishes);
    } catch (e) {
      ctx.toast(T(ctx, "Menuen kunne ikke læses: {e}", { e: e?.message || e }));
    } finally {
      PP.menuBusy = false;
      ctx.render(true);
    }
  },
  "pp-mfile": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    pick(ctx, "image/*,application/pdf", async (f) => {
      PP.menuBusy = true;
      ctx.render(true);
      try {
        const pdf = f.type === "application/pdf";
        const blob = pdf ? f : await shrink(f, 2000);
        if (blob.size > 6e6) throw new Error(T(ctx, "Filen er for stor"));
        const r = await ctx.ws("party/menu", { plan: pid, data: await b64(blob), mime: pdf ? "application/pdf" : "image/jpeg" });
        addDishes(ctx, pid, bid, r?.dishes);
      } catch (e) {
        ctx.toast(T(ctx, "Menuen kunne ikke læses: {e}", { e: e?.message || e }));
      } finally {
        PP.menuBusy = false;
        ctx.render(true);
      }
    });
  },
  "pp-ai": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => (P.ai = { ...P.ai, [el.dataset.f]: el.dataset.v }));
  },
  "pp-where": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => (P.ai = { ...P.ai, where: el.dataset.v, speakers: where(ctx, el.dataset.v) }));
  },
  "pp-hear": async (el, ev, ctx) => {
    const [pid, bid] = at(el);
    await L.flush(ctx);
    try {
      const r = await ctx.ws("party/say", { kind: "velkomst", plan: pid, block: bid });
      if (r?.text) ctx.toast(`✦ ${r.text}`);
    } catch (e) {
      ctx.toast(T(ctx, "Det lykkedes ikke: {e}", { e: e?.message || e }));
    }
  },
  "pp-list": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => {
      const s = new Set(P[el.dataset.f] || []);
      s.has(el.dataset.id) ? s.delete(el.dataset.id) : s.add(el.dataset.id);
      P[el.dataset.f] = [...s];
    });
  },
  "pp-wifi": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    pick(ctx, "image/*", async (f) => {
      try {
        const id = await upload(ctx, f);
        save(ctx, pid, bid, (P) => (P.wifi = id));
      } catch (e) {
        ctx.toast(T(ctx, "Billedet kom ikke med: {e}", { e: e?.message || e }));
      }
    });
  },
  "pp-wifix": (el, ev, ctx) => {
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => (P.wifi = null));
  },
};
export const inputs = {
  "pp-f": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => (P[el.dataset.f] = el.value || P[el.dataset.f]));
  },
  "pp-s": (el, ev, ctx) => {
    const f = el.dataset.f;
    if (ev.type !== "change" && f !== "scene") return;
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => {
      const s = stepOf(P, el);
      if (s && (f !== "t" || el.value)) s[f] = el.value;
    });
  },
  "pp-sc": (el, ev, ctx) => {
    if (ev.type !== "change") {
      if (el.dataset.f === "vol") el.nextElementSibling.textContent = el.value;
      return;
    }
    const [pid, bid] = at(el);
    const name = el.closest("[data-scn]").dataset.scn;
    save(ctx, pid, bid, (P) => {
      P.scenes = P.scenes || {};
      P.scenes[name] = { ...(P.scenes[name] || {}), [el.dataset.f]: el.dataset.f === "vol" ? +el.value : el.value || null };
    });
  },
  "pp-d": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => {
      const d = dishOf(P, el);
      if (d) d[el.dataset.f] = el.dataset.f === "course" ? COURSES.find((c) => T(ctx, c) === el.value) || el.value : el.value;
    });
  },
  "pp-ai": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    const [pid, bid] = at(el);
    save(ctx, pid, bid, (P) => (P.ai = { ...P.ai, [el.dataset.f]: el.value || null, ...(el.dataset.f === "tts" ? { voice: null } : {}) }));
  },
  "pp-murl": (el) => {
    PP.murl = el.value;
  },
  "pp-plq": (el, ev, ctx) => {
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
        ctx.render(true);
      } catch (e) {
        /* no Spotify */
      }
    }, 400);
  },
};
