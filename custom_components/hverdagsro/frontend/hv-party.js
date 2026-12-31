/* Hverdagsro – Selskab (0.86.0, the approved canvas "Selskab", prototype 5).

   A party is a Selskab block in a plan (Planlægger, hv-party-plan.js): a tidsplan whose steps each have a scene (a
   light scene and a playlist), the menu, the AI's settings, the speakers and the lamps. Home Assistant carries out the
   evening (party.py): at a step's time its scene goes on, ✦ steps are spoken by the AI, Godnat ends it. This module draws
   the party on the screens, from panel_state.party and the plan:
     Hjem (phone, PC)   homeCard (hv-party-phone.js): the step now, the scenes, the timeline, the step chosen in it
     Køkkenskærmen      kitchenCard (small and big card), kitchenLine (under the date), the countdown, the popup with
                        the timeline and the DJ desk, and the house's light (disco ball, spots, lasers, fireworks)
     Musik              deskHtml: the DJ desk instead of the record player while party mode is on
   CSS prefix py-. Everything is generic: the family's own words live in its plans. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { withModule } from "./hv-text.js";
import { plateUri, plateFor } from "./hv-party-art.js";
import { IMAGES, loadImage } from "./hv-plan-blocks.js";
import { openPop } from "./hv-party-pop.js";
import * as KK from "./hv-party-kk.js";
import { deskHtml, musicHero, musicPop, partyButton } from "./hv-party-dj.js";

/* ---------------------------------------------------------------- what a party is made of */
export const SCN = {
  Middag: { n: "Middag", c1: "#F6A04D", c2: "#C2415F", ic: "food" },
  Hygge: { n: "Hygge", c1: "#8B6CFF", c2: "#C2415F", ic: "sofa" },
  Fest: { n: "Fest", c1: "#FF4FD8", c2: "#6E4AFF", ic: "disco" },
  Nytar: { n: "Nytår", c1: "#F2B01E", c2: "#1F2A6B", ic: "fw" },
  Jul: { n: "Jul", c1: "#E0484E", c2: "#1F6B45", ic: "tree" },
};
export const SCENES = Object.keys(SCN);
export const KINDS = {
  nytar: { n: "Nytårsaften", start: "17:30", c1: "#F2B01E", c2: "#1F2A6B", ic: "fw", sub: "Velkomst, tre retter og tolvslag", tone: "hjertelig" },
  jul: { n: "Juleaften", start: "18:00", c1: "#E0484E", c2: "#1F6B45", ic: "tree", sub: "Julemiddag, dans og gaver", tone: "hjertelig" },
  julefrokost: { n: "Julefrokost", start: "18:30", c1: "#E0484E", c2: "#6E4AFF", ic: "tree", sub: "Sild, lune retter og pakkeleg", tone: "sjov" },
  middag: { n: "Middag med venner", start: "18:30", c1: "#F6A04D", c2: "#C2415F", ic: "food", sub: "Velkomst, middag og kaffe", tone: "hjertelig" },
  fest: { n: "Fest", start: "19:00", c1: "#FF4FD8", c2: "#6E4AFF", ic: "disco", sub: "Maden og så festen", tone: "sjov" },
  fodselsdag: { n: "Fødselsdag", start: "14:00", c1: "#8B6CFF", c2: "#FF6FA8", ic: "gift", sub: "Sang, lagkage og gaver", tone: "sjov" },
  egen: { n: "Selskab", start: "18:00", c1: "#8B6CFF", c2: "#C2415F", ic: "party", sub: "", tone: "hjertelig" },
};
export const KIND_ORDER = ["nytar", "jul", "julefrokost", "middag", "fest", "fodselsdag"];
export const COURSES = ["Snacks", "Appetizer", "Forret", "Mellemret", "Hovedret", "Dessert", "Kaffe og kage", "Natmad"];
/* 0.88.1: the courses of a party: Hverdagsro's and the party's own */
export const coursesOf = (P) => [...COURSES, ...(P?.courses || []).filter((c) => !COURSES.includes(c))];
export const LIGHTS = [["fra", "Fra"], ["glod", "Glød"], ["bolge", "Bølge"], ["puls", "Puls"], ["takt", "Takt"], ["beat", "Beat"]];
export const TONES = [["sjov", "Sjov"], ["hjertelig", "Hjertelig"], ["formel", "Formel"], ["rim", "På rim"]];
export const LENGTHS = [["kort", "Kort", "1–2 sætninger"], ["mellem", "Mellem", "Et par sætninger"], ["lang", "Lang", "En lille tale"]];
export const SAYS = [["velkomst", "Velkomst"], ["plan", "Aftenens plan"], ["ret", "Retten"], ["skaal", "Skål"], ["nedtaelling", "Nedtælling"], ["tak", "Tak for i aften"]];

const nid = (p) => `${p}${Math.random().toString(36).slice(2, 10)}`;
const pad = (n) => String(n).padStart(2, "0");
const toMin = (t) => (t ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : 0);
const toHm = (m) => `${pad(Math.floor((((m % 1440) + 1440) % 1440) / 60))}:${pad(((m % 60) + 60) % 60)}`;
export const dot = (t) => String(t || "").replace(":", ".");

/* The steps of a template (rel = minutes after the start, abs = minutes after midnight on the day). The lines say what
   the step is; Hverdagsro does what the step's scene says. */
const S = (at, title, line, scene, more = {}) => ({ at, title, line, scene, ...more });
const TPL = {
  nytar: [
    S(0, "Velkomst", "Velkommen, og et glas i hånden.", "Hygge", { say: true }),
    S({ abs: 1080 }, "Nytårstalen", "Musikken holder pause under talen.", "Hygge", { pause: true }),
    S({ abs: 1100 }, "Nytårsmiddag", "Forret og hovedret.", "Middag", { courses: ["Forret", "Hovedret"], say: true }),
    S({ abs: 1260 }, "Dessert og hygge", "Dessert, kaffe og hygge.", "Hygge", { courses: ["Dessert"], say: true }),
    S({ abs: 1410 }, "Klar til nytår", "Champagnen frem, og tøj på til raketterne.", "Hygge"),
    S({ abs: 1439 }, "Nedtælling", "De sidste ti sekunder tælles ned.", "Hygge", { pause: true, say: true }),
    S({ abs: 1440 }, "Godt nytår", "Skål og godt nytår!", "Nytar"),
    S({ abs: 1455 }, "Nytårsfest", "Fest i hele huset.", "Fest"),
    S({ abs: 1530 }, "Afrunding", "Godnat-tjekket er klar.", "Hygge", { check: true }),
  ],
  jul: [
    S(0, "Velkomst", "Glædelig jul, og velkommen.", "Jul"),
    S(30, "Julemiddag", "Julemiddagen er klar.", "Middag", { courses: ["Hovedret"], say: true }),
    S(150, "Dans om juletræet", "Alle rundt om træet.", "Jul"),
    S(180, "Gaverne", "Gaverne pakkes op.", "Jul"),
    S(270, "Kaffe og hygge", "Kaffe, konfekt og ro.", "Hygge", { courses: ["Dessert"] }),
    S(390, "Afrunding", "Godnat-tjekket er klar.", "Hygge", { check: true }),
  ],
  julefrokost: [
    S(0, "Velkomst", "En snaps står klar.", "Jul", { say: true }),
    S(30, "Sild og snaps", "Første ret.", "Middag", { courses: ["Forret"], say: true }),
    S(90, "Lune retter", "Det lune bord.", "Middag", { courses: ["Hovedret"] }),
    S(150, "Pakkeleg", "Terningerne frem.", "Jul", { say: true }),
    S(200, "Risalamande", "Hvem finder mandlen?", "Hygge", { courses: ["Dessert"], say: true }),
    S(240, "Julefesten", "Fest i hele huset.", "Fest"),
    S(420, "Afrunding", "Godnat-tjekket er klar.", "Hygge", { check: true }),
  ],
  middag: [
    S(0, "Velkomst", "Velkommen, og et glas i hånden.", "Hygge", { say: true }),
    S(30, "Middag", "Til bords.", "Middag", { courses: ["Forret", "Hovedret"] }),
    S(150, "Kaffe og dessert", "Dessert og kaffe.", "Hygge", { courses: ["Dessert"] }),
    S(240, "Hyggen", "Lyset slukker ikke af sig selv.", "Hygge"),
    S(330, "Afrunding", "Godnat-tjekket er klar.", "Hygge", { check: true }),
  ],
  fest: [
    S(0, "Velkomst", "Velkommen til festen.", "Hygge", { say: true }),
    S(30, "Maden", "Til bords.", "Middag", { courses: ["Hovedret"] }),
    S(150, "Festen", "Fest i hele huset.", "Fest"),
    S(360, "Afrunding", "Godnat-tjekket er klar.", "Hygge", { check: true }),
  ],
  fodselsdag: [
    S(0, "Velkomst", "Tillykke, og velkommen.", "Hygge", { say: true }),
    S(20, "Fødselsdagssang og kage", "Alle synger.", "Hygge", { courses: ["Dessert"], say: true }),
    S(60, "Gaverne", "Gaverne pakkes op.", "Hygge"),
    S(150, "Maden", "Til bords.", "Middag", { courses: ["Hovedret"] }),
    S(240, "Afrunding", "Godnat-tjekket er klar.", "Hygge", { check: true }),
  ],
};
const D = (course, name, desc, art) => ({ id: nid("m"), course, name, desc, img: null, art });
const MENU = {
  nytar: () => [D("Forret", "Hjemmelavet ravioli", "Med skaldyrssauce", 6), D("Hovedret", "Oksemørbrad", "Med kartoffelpuré og glaserede grøntsager", 7), D("Dessert", "Chokoladefondant", "Med bær og vaniljeis", 8)],
  jul: () => [D("Hovedret", "Flæskesteg og and", "Med rødkål, brunede kartofler og sovs", 11), D("Dessert", "Risalamande", "Med kirsebærsauce og en mandel", 10)],
  julefrokost: () => [D("Forret", "Marinerede sild", "Med karrysalat, rødløg og rugbrød", 9), D("Hovedret", "Flæskesteg", "Med rødkål og lun leverpostej", 11), D("Dessert", "Risalamande", "Med kirsebærsauce og en mandel", 10)],
  middag: () => [D("Forret", "Laks på rugbrød", "Røget laks med citroncreme og dild", 0), D("Hovedret", "Kalvesteg", "Med waldorfsalat og flødekartofler", 1), D("Dessert", "Is med bær", "Vaniljeis og friske bær", 10)],
  fest: () => [D("Hovedret", "Lasagne", "Med salat", 5)],
  fodselsdag: () => [D("Dessert", "Lagkage", "Med jordbær og flødeskum", 2), D("Hovedret", "Lasagne", "Med salat", 5)],
};

/* A new party of a kind, starting at its usual time (or start): what Planlægger's templates and "Selskab" make. */
export function newParty(kind = "egen", start = null) {
  const k = KINDS[kind] || KINDS.egen;
  const st = start || k.start, s0 = toMin(st);
  const steps = (TPL[kind] || TPL.middag).map((x) => {
    const m = typeof x.at === "object" ? x.at.abs : s0 + x.at;
    return { id: nid("s"), t: toHm(m), title: x.title, line: x.line, scene: x.scene, say: !!x.say, courses: x.courses || [], pause: !!x.pause, check: !!x.check };
  });
  return {
    kind,
    start: st,
    auto: true,
    guests: kind === "nytar",
    steps,
    scenes: {},
    menu: (MENU[kind] || (() => []))(),
    courses: [],
    ai: { tone: k.tone, len: "mellem", tts: null, voice: null, task: null, where: "stue", speakers: [] },
    music: [],
    lights: [],
    wifi: null,
  };
}

/* Planlægger › Selskab (0.87.0): the scenes, speakers, lamps, AI and guest wifi that every party uses. What has been
   set there wins; a party made before 0.87.0 keeps its own for the rest (the same as party.py's merged). */
export function cfgOf(ctx, P) {
  const c = ctx.data?.settings?.party || {};
  const out = { ...P, scenes: { ...(P?.scenes || {}), ...(c.scenes || {}) } };
  for (const k of ["music", "lights", "ai", "wifi"]) if (k in c) out[k] = c[k];
  out.white_off = c.white_off !== false;
  return out;
}
/* The wifi picture's address: a picture in the www folder, or a private plan picture (loaded on first use). */
export function wifiUrl(ctx, w) {
  if (!w) return "";
  if (String(w).startsWith("/local/")) return w;
  if (!IMAGES[w]) loadImage(ctx, w).then(() => ctx.render(true));
  return IMAGES[w] && !["loading", "error"].includes(IMAGES[w]) ? IMAGES[w] : "";
}

/* ---------------------------------------------------------------- the party now */
const dayDate = (iso) => (iso ? new Date(`${iso}T00:00:00`) : null);
export function blockDay(p, b) {
  const days = p.days || [];
  const d = days.find((x) => x.id === b.day) || (days.length === 1 ? days[0] : null);
  return d?.date || null;
}
/* The steps with their times as dates: a time before the start is after midnight. */
export function timed(party, iso) {
  const d0 = dayDate(iso) || new Date(new Date().setHours(0, 0, 0, 0));
  const s0 = toMin(party.start || "18:00");
  return (party.steps || [])
    .map((s) => {
      let m = toMin(s.t);
      if (m < s0 - 60) m += 1440;
      return { ...s, at: new Date(d0.getTime() + m * 60000) };
    })
    .sort((a, b) => a.at - b.at);
}
/* The party to show: the running one, or one today that has not ended (or starts within 12 hours). */
export function model(ctx) {
  const ps = ctx.data?.party || {};
  const plans = ctx.data?.planner?.plans || [];
  const now = Date.now();
  let p = null, b = null;
  if (ps.active) {
    p = plans.find((x) => x.id === ps.plan);
    b = p?.blocks?.find((x) => x.id === ps.block && x.type === "party");
  }
  if (!b) {
    let best = null;
    for (const pl of plans) {
      if (pl.kind === "template" || pl.archived) continue;
      for (const bl of pl.blocks || []) {
        if (bl.type !== "party" || !bl.party?.steps?.length) continue;
        const iso = blockDay(pl, bl);
        if (!iso) continue;
        const st = timed(bl.party, iso), first = st[0].at.getTime(), last = st[st.length - 1].at.getTime();
        if (first - 12 * 3600e3 <= now && now < last + 3 * 3600e3 && (!best || first < best[0])) best = [first, pl, bl];
      }
    }
    if (best) [, p, b] = best;
    if (b && ps.ended && ps.plan === p.id && ps.block === b.id) return null; // it has ended (Godnat)
  }
  if (!b) return null;
  const P = cfgOf(ctx, b.party);
  const iso = blockDay(p, b) || (ps.since ? ps.since.slice(0, 10) : null);
  const steps = timed(P, iso);
  const live = !!(ps.active && ps.plan === p.id && ps.block === b.id);
  let idx = -1;
  if (live && ps.step) idx = steps.findIndex((s) => s.id === ps.step);
  if (idx < 0) steps.forEach((s, i) => s.at.getTime() <= now && (idx = i));
  const step = steps[idx] || null;
  const scene = live ? ps.scene || step?.scene : null;
  return { p, b, P, iso, steps, idx, step, next: steps[idx + 1] || null, live, ps, scene, kind: P.kind, ny: P.kind === "nytar", k: KINDS[P.kind] || KINDS.egen };
}
/* 0.91.7: when the party starts. The server starts it at its start time (a step before the start is after midnight),
   so the cards say that and not the first step's time. */
export const startT = (M) => M?.P?.start || M?.steps?.[0]?.t;
/* 0.91.8: the party's name on the cards is its kind's, as in the plan ("Nytårsaften"), not the plan's ("Jul og
   nytår"); an own party (Selskab) keeps the plan's title */
export const partyName = (T, ctx, M) => (M.P.kind && M.P.kind !== "egen" ? T(ctx, M.k.n) : M.p.title || T(ctx, M.k.n));
/* 0.91.5: an error in words. The websocket library rejects with a bare number when the connection is gone (1: cannot
   connect, 3: connection lost, as while Home Assistant restarts); that was shown as "Det lykkedes ikke: 3". */
export function errText(ctx, e) {
  const code = typeof e === "number" ? e : null;
  if (code === 1 || code === 3) return ctx.t("Ingen forbindelse til Home Assistant lige nu. Prøv igen om lidt.");
  if (code === 2) return ctx.t("Du er ikke logget ind i Home Assistant.");
  return String(e?.message || e || ctx.t("ukendt fejl"));
}
export const dishes = (M, step) => (step ? (M.P.menu || []).filter((d) => (step.courses || []).includes(d.course)) : []);
/* 0.91.4: the food shown for a chosen step: its own dishes ("Serveres nu"); for a step without food, what is still to
   be served later in the evening ("Senere i aften"); after the last food nothing. A menu that no step serves is shown
   whole ("Menuen i aften"). */
export function foodFor(M, step) {
  const own = dishes(M, step);
  if (own.length) return { list: own, kind: "own" };
  const i = M.steps.indexOf(step);
  const later = [];
  for (const x of M.steps.slice(i + 1)) for (const d of dishes(M, x)) if (!later.includes(d)) later.push(d);
  if (later.length) return { list: later, kind: "later" };
  const served = M.steps.some((x) => dishes(M, x).length);
  return served ? { list: [], kind: "none" } : { list: M.P.menu || [], kind: "menu" };
}
export const isOn = (ctx) => !!model(ctx)?.live;
export const partyMode = (ctx) => !!(ctx.data?.party?.active && ctx.data.party.party);

/* The New Year's countdown: to midnight after the party's day, shown from three hours before. */
export function countdown(M) {
  if (!M?.ny || !M.iso) return null;
  const to = new Date(dayDate(M.iso).getTime() + 864e5), left = to - Date.now();
  if (left <= 0 || left > 3 * 3600e3) return null;
  return { to, left, year: to.getFullYear() };
}

/* ---------------------------------------------------------------- UI state (per screen) */
export const UI = { sel: null, notYet: null, q: "", hits: [], hitsQ: "", undoUntil: 0, wifi: false };
const selStep = (M) => M.steps.find((s) => s.id === UI.sel) || M.step || M.steps[0];
const stateOf = (M, s) => {
  const i = M.steps.indexOf(s);
  return i === M.idx ? "nu" : i < M.idx ? "færdig" : i === M.idx + 1 ? "næste" : "senere";
};
const sceneStyle = (name) => {
  const s = SCN[name] || SCN.Hygge;
  return `--a:${s.c1};--b:${s.c2}`;
};
/* A dish's own picture (fetched with the user's sign-in), else its drawn plate. */
export function imgUrl(ctx, d) {
  if (d.img && !IMAGES[d.img]) loadImage(ctx, d.img).then(() => ctx.render(true));
  return d.img && IMAGES[d.img] && !["loading", "error"].includes(IMAGES[d.img]) ? IMAGES[d.img] : plateUri(plateFor(d));
}

/* ---------------------------------------------------------------- shared pieces */
const T = (ctx, s, v) => ctx.t(s, v);
function sceneChip(ctx, name) {
  const s = SCN[name] || SCN.Hygge;
  return `<span class="py-sc" style="${sceneStyle(name)}">${svg(s.ic)}${esc(T(ctx, s.n))}</span>`;
}
export function timeline(ctx, M, { max = 0 } = {}) {
  const sel = selStep(M);
  const rows = M.steps.map((s, i) => {
    const st = i === M.idx ? " now" : i < M.idx ? " done" : "";
    return `<button class="py-st${st}${s === sel ? " sel" : ""}" data-act="py-sel" data-id="${esc(s.id)}" style="${sceneStyle(s.scene)}" aria-pressed="${s === sel}">
      <time class="num">${esc(dot(s.t))}</time><i class="py-dot"></i><span>${esc(s.title)}${s.say ? ' <em class="py-say" title="AI">✦</em>' : ""}</span><u>${esc(T(ctx, (SCN[s.scene] || SCN.Hygge).n))}</u></button>`;
  });
  return `<div class="py-tl"${max ? ` style="max-height:${max}px"` : ""}>${rows.join("")}</div>`;
}
function dishGrid(ctx, M, list, big = false) {
  if (!list.length) return "";
  return `<div class="py-dishes${big ? " big" : ""}">${list.map((d) => `<figure class="py-dish"><img src="${esc(imgUrl(ctx, d))}" alt="" loading="lazy"><figcaption><small>${esc(T(ctx, d.course))}</small><b>${esc(d.name)}</b>${d.desc ? `<span>${esc(d.desc)}</span>` : ""}</figcaption>${M.live ? `<button class="py-ai sm" data-act="py-say" data-k="ret" data-dish="${esc(d.id)}" aria-label="${esc(T(ctx, "Præsentér {n}", { n: d.name }))}">✦</button>` : ""}</figure>`).join("")}</div>`;
}
/* The step chosen in the timeline (the current one until another is chosen). */
export function stepPanel(ctx, M, { big = false } = {}) {
  const s = selStep(M);
  if (!s) return "";
  const st = stateOf(M, s), here = M.steps.indexOf(s) === M.idx;
  const btns = [];
  if (M.live && !here) btns.push(`<button class="py-btn" data-act="py-step" data-id="${esc(s.id)}">${svg("play")}${esc(T(ctx, "Start nu"))}</button>`);
  if (M.live && M.ps.manual && here) btns.push(`<button class="py-btn ghost" data-act="py-step" data-id="">${svg("undo")}${esc(T(ctx, "Tilbage til nu"))}</button>`);
  if (M.live) btns.push(`<button class="py-btn ai" data-act="py-say" data-k="${esc(sayKind(M, s))}">✦ ${esc(T(ctx, "Præsentér"))}</button>`);
  return `<div class="py-sel" style="${sceneStyle(s.scene)}"><div class="py-selh"><time class="num">${esc(dot(s.t))}</time><span class="py-state ${st === "nu" ? "on" : ""}">${esc(T(ctx, st === "nu" ? "Nu" : st === "næste" ? "Næste" : st === "færdig" ? "Færdig" : "Senere"))}</span>${sceneChip(ctx, s.scene)}${s.pause ? `<span class="py-tag">${svg("pause")}${esc(T(ctx, "Musikken holder pause"))}</span>` : ""}</div>
    <b class="py-selt">${esc(s.title)}</b>${s.line ? `<span class="py-sell">${esc(s.line)}</span>` : ""}
    ${dishGrid(ctx, M, dishes(M, s), big)}${btns.length ? `<div class="py-acts">${btns.join("")}</div>` : ""}</div>`;
}
export function sayKind(M, s) {
  const t = (s?.title || "").toLowerCase();
  if (dishes(M, s).length) return "ret";
  if (t.includes("velkomst")) return "velkomst";
  if (t.includes("nedtælling")) return "nedtaelling";
  if (t.includes("nytår") || t.includes("skål")) return "skaal";
  if (s?.check) return "tak";
  return "plan";
}
/* What the AI says now (the banner on every screen). */
export function speaking(ctx) {
  const sp = ctx.data?.party?.speak;
  if (!sp?.text || (sp.until && new Date(sp.until) < new Date())) return "";
  return `<div class="py-speak" role="status"><span class="py-mic">${svg("mic")}<i></i><i></i><i></i></span><p>${esc(sp.text)}</p><div class="py-spb"><button data-act="py-again">${svg("repeat")}${esc(T(ctx, "Ny tekst"))}</button><button data-act="py-hush">${svg("x")}${esc(T(ctx, "Stop"))}</button></div></div>`;
}
/* Stars and slow fireworks for New Year (CSS only, a few elements, no filters). */
export function nyFx(n = 14) {
  let h = "";
  for (let i = 0; i < n; i++) h += `<i style="left:${(i * 37) % 100}%;top:${(i * 53) % 70}%;animation-delay:${((i * 0.7) % 5).toFixed(1)}s"></i>`;
  const bursts = [[18, 22, 0, "#FFD66B"], [72, 16, 2.2, "#FF8FD8"], [48, 30, 4.1, "#8FD8FF"], [86, 34, 5.6, "#FFD66B"]]
    .map(([x, y, d, c]) => `<b style="left:${x}%;top:${y}%;--c:${c};animation-delay:${d}s">${"<s></s>".repeat(10)}</b>`)
    .join("");
  return `<div class="py-ny" aria-hidden="true"><div class="py-stars">${h}</div>${bursts}</div>`;
}
export function countdownHtml(ctx, M, cls = "") {
  const cd = countdown(M);
  if (!cd) return "";
  const near = cd.left <= 600e3, last = cd.left <= 60e3;
  const s = Math.floor(cd.left / 1000);
  const parts = [[Math.floor(s / 3600), "timer"], [Math.floor(s / 60) % 60, "min"], [s % 60, "sek"]];
  const eve = Math.max(0, Math.min(100, (1 - cd.left / (3 * 3600e3)) * 100));
  return `<div class="py-cd ${cls}${near ? " near" : ""}${last ? " last" : ""}" data-py-cd="${cd.to.getTime()}" role="timer"><small>${esc(T(ctx, "Til {y}", { y: cd.year }))}</small>
    ${last ? `<b class="py-cdbig num" data-u="s">${s}</b>` : `<div class="py-cdt">${parts.map(([v, u], i) => (i === 0 && !v ? "" : `<span><b class="num" data-u="${u}">${pad(v)}</b><em>${esc(T(ctx, u))}</em></span>`)).join("")}</div>`}
    <i class="py-cdbar"><i style="width:${eve.toFixed(1)}%"></i></i><span class="py-spk"><i></i><i></i><i></i></span></div>`;
}

/* ---------------------------------------------------------------- the countdown step (0.91.8)
   The step that counts down (New Year's "Nedtælling" at 23.59): a step with that word in its title, or at New Year the
   short step right before midnight. While it is the step now, the cards show a big countdown to the next step (to
   midnight); the last ten seconds one number at a time, at 0 "Godt nytår". In the preview midnight is hours away, so
   the countdown runs the step's own length in the plan (23.59 → 00.00 = 60 s) from when the preview reached it. */
export function isCdStep(M, s) {
  if (!M || !s) return false;
  const t = String(s.title || "").toLowerCase();
  if (t.includes("nedtælling") || t.includes("countdown")) return true;
  if (!M.ny || !M.iso) return false;
  const n = M.steps[M.steps.indexOf(s) + 1], mid = dayDate(M.iso).getTime() + 864e5;
  return !!n && n.at.getTime() === mid && mid - s.at.getTime() <= 5 * 60e3;
}
/* when the preview reached the countdown step (panel_state does not say), kept per step on this screen */
const CDM = { key: "", at: 0 };
export function stepCd(M) {
  const s = M?.live ? M.step : null;
  if (!s || !isCdStep(M, s)) return null;
  const n = M.next, pv = !!M.ps?.preview, mid = M.ny && M.iso ? dayDate(M.iso).getTime() + 864e5 : 0;
  let to;
  if (pv) {
    const key = `${M.b.id}|${s.id}`;
    if (CDM.key !== key) Object.assign(CDM, { key, at: Date.now() });
    const len = n ? n.at - s.at : 60e3;
    to = CDM.at + Math.max(10e3, Math.min(30 * 60e3, len));
  } else {
    CDM.key = "";
    to = n ? n.at.getTime() : mid || s.at.getTime() + 60e3;
  }
  const year = mid ? new Date(mid).getFullYear() : 0;
  return { to, pv, year, next: n, end: M.ny ? "Godt nytår" : n?.title || "" };
}
const scdState = (to, now = Date.now()) => {
  const s = Math.ceil((to - now) / 1000);
  if (s <= 0) return { st: "done", v: "" };
  if (s <= 10) return { st: "last", v: String(s) };
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return { st: "", v: h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}` };
};
/* the countdown (cls: scd-kk the kitchen's big card, scd-pop the popup, scd-ph the phone's card) */
export function stepCdHtml(ctx, M, C, cls = "") {
  if (!C) return "";
  const T = (c, x, v) => withModule("party", () => c.t(x, v));
  const end = C.end ? T(ctx, C.end) : "", S0 = scdState(C.to);
  // the kitchen's card says the next step on its bottom line already: there only the year (or the next step's name)
  const nx = C.next ? (cls === "scd-kk" ? C.next.title : `${dot(C.next.t)} · ${C.next.title}`) : "";
  const sub = (cls === "scd-kk" && C.year ? [T(ctx, "til {y}", { y: C.year })] : [C.year ? T(ctx, "til {y}", { y: C.year }) : "", nx]).filter(Boolean).join(" · ");
  scdTick(ctx.root);
  return `<div class="py-scd ${cls}${C.pv ? " pv" : ""}${S0.st ? ` ${S0.st}` : ""}${S0.st === "last" ? " t0" : ""}" data-py-scd="${C.to}" data-end="${esc(end)}" role="timer">
    <small class="py-scd-e">${esc(T(ctx, "Nedtælling"))}${C.pv ? ` · ${esc(T(ctx, "Forhåndsvisning"))}` : ""}</small>
    <b class="py-scd-v num">${esc(S0.st === "done" ? end : S0.v)}</b>${sub ? `<span class="py-scd-u">${esc(sub)}</span>` : ""}</div>`;
}
/* one wake a second, at the second's turn of the first countdown; only text and two classes change */
const SCD = { roots: new Set(), t: 0 };
function scdTick(root) {
  if (root) SCD.roots.add(root);
  if (SCD.t) return;
  const step = () => {
    SCD.t = 0;
    const now = Date.now();
    let first = 0;
    for (const r of SCD.roots) {
      const els = r.isConnected === false ? [] : r.querySelectorAll("[data-py-scd]");
      if (!els.length) {
        SCD.roots.delete(r);
        continue;
      }
      for (const el of els) {
        const to = +el.dataset.pyScd, S1 = scdState(to, now), b = el.querySelector(".py-scd-v");
        const v = S1.st === "done" ? el.dataset.end || "" : S1.v;
        if (b && b.textContent !== v) {
          b.textContent = v;
          if (S1.st === "last") {
            const a = el.classList.contains("t0");
            el.classList.toggle("t0", !a);
            el.classList.toggle("t1", a);
          }
        }
        el.classList.toggle("last", S1.st === "last");
        el.classList.toggle("done", S1.st === "done");
        if (S1.st !== "done" && !first) first = to;
      }
    }
    if (!SCD.roots.size) return;
    const ms = first ? ((((first - now) % 1000) + 1000) % 1000) + 15 : 1000;
    SCD.t = setTimeout(step, ms);
  };
  SCD.t = setTimeout(step, 1000 - (Date.now() % 1000) + 15);
}

/* ---------------------------------------------------------------- the DJ desk (hv-party-dj.js) */
const deskPlayer = (ctx, M, fallback) => {
  const ids = (M?.P.music || []).filter((id) => ctx.hass?.states[id]);
  return ids[0] || fallback || null;
};
export { deskHtml, musicHero, musicPop, partyButton };

/* ---------------------------------------------------------------- Hjem: the Selskab card (hv-party-phone.js) */
export { homeCard } from "./hv-party-phone.js";

/* ---------------------------------------------------------------- Køkkenskærmen */
/* The card in the kitchen's row (hv-kokken.js MAKERS) and the line under the date: drawn by hv-party-kk.js
   (prototype 5's small and big card and the line). */
export function kitchenCard(ctx) {
  const M = model(ctx);
  if (!M) return null;
  return { k: "selskab", label: T(ctx, "Selskab"), icon: "party", lc: KK.cardColour(ctx, M), style: KK.cardStyle(ctx, M), small: KK.small(ctx, M), big: () => KK.big(ctx, M), open: (c) => openPopup(c) };
}
export function kitchenLine(ctx) {
  const M = model(ctx);
  return M ? KK.line(ctx, M) : "";
}
export function kitchenTop(ctx) {
  const M = model(ctx);
  return M ? countdownHtml(ctx, M, "kk") : "";
}
/* The house's light while the party runs: lasers and the disco ball in party mode, stars and fireworks at New Year. */
export function houseFxKey(ctx) {
  const M = model(ctx);
  if (!M) return "";
  return [M.ny ? "ny" : "", M.live && M.ps.party ? "party" : ""].filter(Boolean).join(" ");
}
export function houseFx(key) {
  if (!key) return "";
  let h = "";
  if (key.includes("ny")) h += nyFx(24);
  if (key.includes("party")) {
    // the ball: rows of facets (latitudes) moving left, each row as fast as it is wide, so it turns like a ball
    const rows = [];
    for (let r = 0; r < 9; r++) {
      const lat = -80 + r * 20, w = Math.cos((lat * Math.PI) / 180);
      rows.push(`<i style="top:${(50 + 50 * Math.sin((lat * Math.PI) / 180)).toFixed(1)}%;width:${(w * 100).toFixed(1)}%;animation-duration:${(6 * w + 0.6).toFixed(2)}s"></i>`);
    }
    const spots = Array.from({ length: 10 }, (_, i) => `<i style="top:${8 + ((i * 29) % 70)}%;animation-delay:-${(i * 1.3).toFixed(1)}s;--c:${["#FF4FD8", "#6AD1FF", "#FFD66B", "#9B83FF", "#5CE1A6"][i % 5]}"></i>`).join("");
    const lasers = [12, 32, 68, 88].map((x, i) => `<i style="left:${x}%;--c:${["#FF4FD8", "#6AD1FF", "#5CE1A6", "#FFD66B"][i]};animation-delay:-${i * 1.7}s"></i>`).join("");
    h += `<div class="py-lasers">${lasers}</div><div class="py-spots">${spots}</div><div class="py-ball"><span class="py-bstr"></span><span class="py-bg">${rows.join("")}</span></div>`;
  }
  return h;
}

/* The popup (hv-party-pop.js): the evening on the left, the desk, the playlist and the scenes on the right. */
let POP = null;
export function setPopup(fn) {
  POP = fn;
}
function openPopup(ctx) {
  const M = model(ctx);
  if (!M || !POP) return;
  openPop(ctx, POP, partyName(T, ctx, M), popSub); // 0.91.0: hv-party-pop.js
}
function popSub(ctx) {
  const M = model(ctx);
  if (!M) return "";
  if (M.live && ctx.data?.party?.preview) return T(ctx, "Forhåndsvisning · {n}", { n: M.step?.title || "" });
  return M.live ? T(ctx, "Nu: {n}", { n: M.step?.title || "" }) : T(ctx, "Starter kl. {t}", { t: dot(startT(M)) });
}

/* ---------------------------------------------------------------- actions */
const busy = new Set();
async function call(ctx, type, payload = {}, ok = "") {
  try {
    const r = await ctx.ws(`party/${type}`, payload);
    if (ok) ctx.toast(ok);
    return r;
  } catch (e) {
    ctx.toast(T(ctx, "Det lykkedes ikke: {e}", { e: errText(ctx, e) }));
    return null;
  }
}
function undoToast(ctx) {
  const el = document.createElement("div");
  el.className = "py-toast";
  el.innerHTML = `<span>${esc(T(ctx, "Godnat – selskabet er slut"))}</span><button>${svg("undo")}${esc(T(ctx, "Fortryd"))}</button>`;
  el.querySelector("button").addEventListener("click", async () => {
    el.remove();
    await call(ctx, "resume");
  });
  ctx.root.appendChild(el);
  setTimeout(() => el.remove(), 9000);
}
let searchT = 0;
export const acts = {
  "py-sel": (el, ev, ctx) => {
    UI.sel = el.dataset.id;
    ctx.render(true);
  },
  "py-step": (el, ev, ctx) => {
    UI.sel = null;
    return call(ctx, "set", { step: el.dataset.id || null });
  },
  "py-scene": (el, ev, ctx) => call(ctx, "set", { scene: el.dataset.v }),
  "py-light": (el, ev, ctx) => call(ctx, "set", { light: el.dataset.v }),
  "py-mode": (el, ev, ctx) => call(ctx, "set", { mode: ctx.data?.party?.party ? "off" : "on" }),
  "py-start": (el, ev, ctx) => call(ctx, "start", { plan: el.dataset.plan, block: el.dataset.blk }, T(ctx, "Selskabet er startet")),
  "py-stop": async (el, ev, ctx) => {
    const r = await call(ctx, "stop", { sleep: !!el.dataset.sleep });
    if (r) undoToast(ctx);
  },
  "py-notyet": (el, ev, ctx) => {
    UI.notYet = el.dataset.id;
    ctx.render(true);
  },
  "py-say": async (el, ev, ctx) => {
    if (busy.has("say")) return;
    busy.add("say");
    try {
      await call(ctx, "say", { kind: el.dataset.k || "velkomst", ...(el.dataset.dish ? { dish: el.dataset.dish } : {}) });
    } finally {
      busy.delete("say");
    }
  },
  "py-again": (el, ev, ctx) => call(ctx, "say", { again: true }),
  "py-hush": (el, ev, ctx) => call(ctx, "hush"),
  "py-open": (el, ev, ctx) => openPopup(ctx),
  "py-wifi": (el, ev, ctx) => {
    UI.wifi = !UI.wifi;
    if (UI.wifi) UI.menu = false;
    ctx.render(true);
  },
  "py-media": (el, ev, ctx) => ctx.call("media_player", el.dataset.s, { entity_id: el.dataset.id }),
  "py-play": async (el, ev, ctx) => {
    const M = model(ctx), id = deskPlayer(ctx, M, null);
    if (!id) return ctx.toast(T(ctx, "Vælg højttalere til selskabet i planen"));
    let acc = el.dataset.acc;
    if (!acc) acc = (await ctx.ws("spotify/accounts").catch(() => null))?.accounts?.[0]?.id || "";
    if (!acc) return ctx.toast(T(ctx, "Spotify er ikke sat op"));
    await ctx.ws("music/play", { account: acc, entity_id: id, uri: el.dataset.uri, mode: "stop" }).catch((e) => ctx.toast(String(e?.message || e)));
  },
};
export const inputs = {
  "py-vol": (el, ev, ctx) => {
    el.style.setProperty("--v", `${el.value}%`);
    if (ev.type === "change") ctx.call("media_player", "volume_set", { entity_id: el.dataset.id, volume_level: el.value / 100 });
  },
  "py-q": (el, ev, ctx) => {
    UI.q = el.value;
    clearTimeout(searchT);
    if (UI.q.trim().length < 2) {
      UI.hits = [];
      return ctx.render(true);
    }
    searchT = setTimeout(async () => {
      const q = UI.q.trim();
      try {
        const accs = (await ctx.ws("spotify/accounts"))?.accounts || [];
        const acc = accs[0]?.id;
        if (!acc) return;
        const r = await ctx.ws("spotify/search", { account: acc, query: q });
        if (UI.q.trim() !== q) return;
        const all = [...(r?.playlists || []), ...(r?.tracks || []), ...(r?.albums || [])].filter((x) => x?.uri).slice(0, 8);
        UI.hits = all.map((x) => ({ uri: x.uri, name: x.name || x.title, sub: x.owner || x.artist || x.sub || "", image: x.image || x.images?.[0] || null, account: acc }));
        ctx.render(true);
      } catch (e) {
        /* no Spotify: nothing to show */
      }
    }, 400);
  },
};

/* The countdown's numbers change every second without drawing the page again. */
let CDT = null;
export function startTicker(root) {
  if (CDT) return;
  CDT = setInterval(() => {
    for (const el of root.querySelectorAll("[data-py-cd]")) {
      const left = Math.max(0, +el.dataset.pyCd - Date.now()), s = Math.floor(left / 1000);
      const set = (u, v) => {
        const b = el.querySelector(`[data-u="${u}"]`);
        if (b && b.textContent !== v) b.textContent = v;
      };
      if (el.classList.contains("last")) set("s", String(s));
      else {
        set("timer", pad(Math.floor(s / 3600)));
        set("min", pad(Math.floor(s / 60) % 60));
        set("sek", pad(s % 60));
      }
    }
  }, 1000);
}
