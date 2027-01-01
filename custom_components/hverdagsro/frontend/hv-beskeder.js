/* Hverdagsro – Beskedcentralen (0.93.0): the house's messages in the panel.

   The server (messages.py, msgkinds.py) decides who gets a message, when and how. Here:
   • Familieindstillinger › Beskeder (hv-settings.js calls settingsHtml): the evening message (learned time or fixed,
     the night routine), the morning message, the day's limit, escalation, doors and windows, cars and speakers;
   • Beskedlog (logHtml, on Mig under Beskeder til mig): what was sent, held, dropped, pressed and cleared;
   • Køkkenskærmen (kitchenCard, first in hv-kokken.js): the open house messages with their buttons.
   panel_state.msgs = { house: [{id, kind, title, message, icon, color, level, at, actions: [{i, t}]}], log: [{at, k, t,
   m, st, to?, by?, lv?}], learned: {member: {sleep, wake}}, night_at }. CSS prefix bk-. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { own } from "./hv-text.js";

const pad = (n) => String(n).padStart(2, "0");
const hhmm = (iso) => {
  const d = new Date(iso);
  return isNaN(d) ? "" : `${pad(d.getHours())}.${pad(d.getMinutes())}`;
};
const dayOf = (ctx, iso) => {
  const d = new Date(iso), today = new Date();
  if (isNaN(d)) return "";
  const diff = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  return diff === 0 ? ctx.t("I dag") : diff === 1 ? ctx.t("I går") : ctx.fmt.date(d, { day: "numeric", month: "short" });
};
/* Each kind's icon (hv-icons) and colour in the panel – as on the phone. */
export const KIND = {
  shop: ["cart", "#E4568C"], mission: ["flag", "#6E4AFF"], goal: ["gift", "#F2B01E"], points: ["star", "#6E4AFF"], pin: ["pin", "#11A39A"],
  pickup: ["pickup", "#3B6BF5"], pickup_ask: ["transfer", "#3B6BF5"], waste: ["trash", "#2E9E55"], appliance: ["bell", "#F08A3A"],
  appliance_run: ["washer", "#1C7A4F"], appliance_done: ["check", "#1C7A4F"], plan: ["note", "#8C6CFF"], morning: ["sun", "#F2B01E"],
  night: ["moon", "#5B5BD6"], openings: ["window", "#F08A3A"], filter: ["air", "#11A39A"], garage_left: ["garage", "#F08A3A"],
  last_left: ["homeout", "#3B6BF5"], alarm_armed: ["shield", "#2E9E55"], alarm_night: ["moon", "#5B5BD6"], alarm_triggered: ["shieldf", "#D9473B"],
  door_away: ["door", "#D9473B"], camera: ["camera", "#D9473B"], garage_nobody: ["garage", "#D9473B"], custom: ["bell", "#6E4AFF"],
  digest: ["list", "#5B5BD6"], test: ["bell", "#6E4AFF"],
};
const ST = {
  sendt: ["Sendt", "ok"], holdt: ["Holdt tilbage", "wait"], venter: ["Venter", "wait"], "venter på hjemkomst": ["Venter på, at nogen kommer hjem", "wait"],
  samlet: ["Samlet i én", "ok"], trykket: ["Trykket", "act"], ryddet: ["Ryddet", "off"], løst: ["Løst", "off"], "løst før tid": ["Løst, før den blev sendt", "off"],
  klaret: ["Klaret", "off"], afvist: ["Afvist", "off"], udsat: ["Udsat", "wait"], lukket: ["Lukket", "off"], færdig: ["Færdig", "off"], tømt: ["Tømt", "off"],
  byttes: ["Byttes", "wait"], byttet: ["Byttet", "off"], eskaleret: ["Sendt videre", "hot"], "sagt i højttalerne": ["Sagt i højttalerne", "hot"],
  "kun-log": ["Kun i loggen", "off"], "ingen modtager": ["Ingen modtager", "off"], "intet at gøre": ["Intet at gøre", "off"], "smidt (for gammel)": ["Smidt (for gammel)", "off"], fejl: ["Fejl", "hot"],
};

// ---------------------------------------------------------------- Familieindstillinger › Beskeder
const S = { help: "" };
const cfgOf = (ctx) => ctx.data.settings.msg || {};
async function saveCfg(ctx, patch) {
  const msg = { ...cfgOf(ctx), ...patch };
  await ctx.save("settings", { ...ctx.data.settings, msg });
}
const help = (ctx, key, text) =>
  `<button class="bk-q" data-act="bk-help" data-id="${key}" aria-expanded="${S.help === key}" aria-label="${esc(ctx.t("Hvad betyder det?"))}">?</button>${S.help === key ? `<p class="bk-help">${esc(ctx.t(text))}</p>` : ""}`;
const row = (ctx, label, right, key, text) => `<div class="bk-row"><span class="bk-l">${esc(ctx.t(label))}${key ? help(ctx, key, text) : ""}</span><span class="bk-rt">${right}</span></div>`;
const toggle = (on, act, id, label) => `<button class="toggle" data-act="${act}" data-id="${id}" aria-pressed="${!!on}" aria-label="${esc(label)}"></button>`;

/* Same list as messages.py APPLIANCE_PLATFORMS. */
const APPLIANCE_PLATFORMS = ["home_connect", "miele", "lg_thinq", "electrolux", "electrolux_status", "whirlpool", "hon", "gorenje", "smartthinq_sensors"];
const applDevices = (ctx) => new Set((ctx.data.appliances || []).map((a) => ctx.hass?.entities?.[a.entity]?.device_id).filter(Boolean));
function openingCandidates(ctx) {
  const S2 = ctx.hass?.states || {};
  return Object.keys(S2)
    .filter((id) => (id.startsWith("binary_sensor.") && ["door", "window", "garage_door", "opening"].includes(S2[id].attributes?.device_class)) || (id.startsWith("cover.") && ["garage", "gate"].includes(S2[id].attributes?.device_class)))
    .filter((id) => !ctx.hass?.entities?.[id]?.hidden && !ctx.hass?.entities?.[id]?.entity_category)
    // an appliance's own door (the dishwasher, the fridge) is not one of the house's doors
    .filter((id) => !APPLIANCE_PLATFORMS.includes(ctx.hass?.entities?.[id]?.platform) && !applDevices(ctx).has(ctx.hass?.entities?.[id]?.device_id))
    .sort((a, b) => ctx.name(a).localeCompare(ctx.name(b)));
}
function carCandidates(ctx) {
  const S2 = ctx.hass?.states || {};
  return Object.keys(S2).filter((id) => id.startsWith("sensor.") && S2[id].attributes?.unit_of_measurement === "%" && (S2[id].attributes?.device_class === "battery" || /soc|state_of_charge|battery_level|batteri/.test(id)));
}

function settingsRaw(ctx) {
  const t = ctx.t, c = cfgOf(ctx), night = { on: true, at: "auto", script: null, ...(c.night || {}) }, M = ctx.data.msgs || {};
  const scripts = ctx.entities("script");
  const learned = M.night_at ? t("kl. {t} i aften", { t: M.night_at.replace(":", ".") }) : "";
  const cands = openingCandidates(ctx), chosen = c.openings || [];
  const onOpen = (id) => !chosen.length || chosen.includes(id);
  const cars = c.cars || [];
  const speakers = ctx.entities("media_player");
  const sp = c.speakers || [];
  const parents = ctx.parents().filter((p) => p.notify);
  const phones = parents.length
    ? parents.map((p) => `<span class="bk-ph">${ctx.avatar(p.id)}<b>${esc(p.name)}</b>${lrn(ctx, M, p.id)}<button class="btn soft sm" data-act="bk-test" data-id="${esc(p.id)}">${svg("send")}${esc(t("Prøv"))}</button></span>`).join("")
    : `<p class="t-sub">${esc(t("Ingen har valgt en telefon endnu. Det gøres under Familien."))}</p>`;
  return `<section class="card bkc" data-st="beskeder"><div class="card-head"><h2>${esc(t("Beskeder"))}</h2>${help(ctx, "all", "Hverdagsro sender husets beskeder: hvem der får dem, hvornår, hvor vigtige de er, ikonet og knapperne. Hver enkelt slår beskeder fra og til og sætter stille timer under Mig › Beskeder til mig. Automationer sender med handlingen hverdagsro.send.")}</div>
    <div class="bk-phones">${phones}</div>
    <h3 class="bk-h">${svg("moon")}${esc(t("Huset til natten"))}</h3>
    ${row(ctx, "Aftenbesked", toggle(night.on, "bk-set", "night.on", t("Aftenbesked")), "night", "Kun når noget står åbent, eller alarmen er fra. Den går til den, der er vågen. Tidspunktet lærer Hverdagsro af, hvornår I plejer at lægge telefonen til opladning.")}
    ${night.on ? `${row(ctx, "Hvornår", `<div class="seg"><button data-act="bk-set" data-id="night.at" data-v="auto" aria-pressed="${night.at === "auto"}">${esc(t("Lærer selv"))}</button><button data-act="bk-set" data-id="night.at" data-v="21:00" aria-pressed="${night.at !== "auto"}">${esc(t("Fast tid"))}</button></div>${night.at !== "auto" ? `<input type="time" class="bk-time" data-in="bk-time" value="${esc(night.at)}" aria-label="${esc(t("Tid"))}">` : learned ? `<small class="bk-note">${esc(learned)}</small>` : ""}`)}
    ${row(ctx, "Knappen kører", `<select class="bk-sel" data-in="bk-script" aria-label="${esc(t("Knappen kører"))}"><option value="">${esc(t("Slå alarmen til (nat)"))}</option>${scripts.map((id) => `<option value="${esc(id)}" ${id === night.script ? "selected" : ""}>${esc(ctx.name(id))}</option>`).join("")}</select>`)}
    <div class="bk-try"><button class="btn soft sm" data-act="bk-try" data-id="night">${svg("send")}${esc(t("Send aftenbeskeden nu"))}</button></div>` : ""}
    <h3 class="bk-h">${svg("sun")}${esc(t("God morgen"))}</h3>
    ${row(ctx, "Morgenbesked", toggle((c.morning || {}).on !== false, "bk-set", "morning.on", t("Morgenbesked")), "morning", "Når du tager telefonen af opladeren om morgenen: vejret og kun det, der er anderledes i dag (første aftale, affald, en bil, der mangler strøm). Én gang om dagen.")}
    ${(c.morning || {}).on !== false ? `<div class="bk-try"><button class="btn soft sm" data-act="bk-try" data-id="morning">${svg("send")}${esc(t("Send min morgenbesked nu"))}</button></div>` : ""}
    <h3 class="bk-h">${svg("bell")}${esc(t("Færre beskeder"))}</h3>
    ${row(ctx, "Højst om dagen", `<div class="seg">${[0, 2, 3, 5].map((n) => `<button data-act="bk-set" data-id="cap" data-v="${n}" aria-pressed="${(c.cap ?? 3) === n}">${esc(n ? String(n) : t("Alle"))}</button>`).join("")}</div>`, "cap", "Beskeder, der kun er gode at vide (missioner, alarmen slået til, færdige apparater). Resten kommer samlet kl. 20. Det, I skal gøre noget ved, tæller ikke med.")}
    ${row(ctx, "Send videre, hvis ingen svarer", toggle(c.escalate !== false, "bk-set", "escalate", t("Send videre")), "esc", "En tidsfølsom besked, som ingen trykker på inden for 10 minutter, går til den anden forælder og derefter til højttalerne derhjemme.")}
    ${c.escalate !== false ? `<div class="bk-chips" role="group" aria-label="${esc(t("Højttalere"))}">${speakers.slice(0, 24).map((id) => `<button class="fchip" data-act="bk-speaker" data-id="${esc(id)}" aria-pressed="${sp.includes(id)}">${svg("speaker")}${esc(ctx.name(id))}</button>`).join("")}</div>${sp.length ? "" : `<small class="bk-note">${esc(t("Ingen valgt: Selskabs stemmes højttalere."))}</small>`}` : ""}
    <h3 class="bk-h">${svg("door")}${esc(t("Døre, vinduer og garager"))}${help(ctx, "open", "Dem, aftenbeskeden og Står åben kigger på. Er ingen valgt fra, er det alle døre, vinduer og garager i Home Assistant.")}</h3>
    <div class="bk-chips">${cands.slice(0, 40).map((id) => `<button class="fchip" data-act="bk-open" data-id="${esc(id)}" aria-pressed="${onOpen(id)}">${svg(id.startsWith("cover.") ? "garage" : ctx.hass.states[id].attributes.device_class === "window" ? "window" : "door")}${esc(ctx.name(id))}</button>`).join("") || `<p class="t-sub">${esc(t("Ingen døre eller vinduer i Home Assistant."))}</p>`}</div>
    <h3 class="bk-h">${svg("car")}${esc(t("Biler i morgenbeskeden"))}${help(ctx, "cars", "En bil nævnes om morgenen, når batteriet er under grænsen.")}</h3>
    ${cars.map((car, i) => `<div class="bk-car"><b>${esc(car.name || ctx.name(car.entity))}</b><small>${esc(ctx.val(car.entity) ?? "")} %</small><label>${esc(t("Under"))} <input type="number" min="1" max="100" data-in="bk-carmin" data-id="${i}" value="${car.min ?? 50}"> %</label><button class="iconbtn" data-act="bk-cardel" data-id="${i}" aria-label="${esc(t("Fjern"))}">${svg("x")}</button></div>`).join("")}
    <div class="bk-addcar"><select class="bk-sel" data-in="bk-caradd" aria-label="${esc(t("Tilføj bil"))}"><option value="">${esc(t("Tilføj bil …"))}</option>${carCandidates(ctx).filter((id) => !cars.some((x) => x.entity === id)).map((id) => `<option value="${esc(id)}">${esc(ctx.name(id))}</option>`).join("")}</select></div>
  </section>${logRaw(ctx)}`;
}
function lrn(ctx, M, id) {
  const L = (M.learned || {})[id] || {};
  if (!L.sleep && !L.wake) return `<small>${esc(ctx.t("Lærer jeres tider"))}</small>`;
  return `<small>${esc([L.sleep ? ctx.t("seng ca. {t}", { t: L.sleep.replace(":", ".") }) : "", L.wake ? ctx.t("op ca. {t}", { t: L.wake.replace(":", ".") }) : ""].filter(Boolean).join(" · "))}</small>`;
}

// ---------------------------------------------------------------- Beskedlog
function logRaw(ctx) {
  const log = (ctx.data.msgs || {}).log || [];
  return `<section class="card bk-logc"><div class="card-head"><h2>${esc(ctx.t("Beskedlog"))}</h2>${log.length ? `<button class="btn soft sm" data-act="bk-clearlog">${esc(ctx.t("Tøm"))}</button>` : ""}</div>${logHtml(ctx, log)}</section>`;
}
export function logHtml(ctx, log, most = 60) {
  const rows = [];
  let day = "";
  for (const e of [...(log || [])].reverse().slice(0, most)) {
    const d = dayOf(ctx, e.at);
    if (d !== day) {
      day = d;
      rows.push(`<li class="bk-day">${esc(d)}</li>`);
    }
    const [ic, col] = KIND[e.k] || KIND.custom;
    const [st, tone] = ST[e.st] || [e.st, "off"];
    const who = e.by ? ctx.t("af {name}", { name: e.by }) : (e.to || []).join(", ");
    rows.push(`<li class="bk-r" style="--kc:${col}"><time class="num">${esc(hhmm(e.at))}</time><span class="bk-i">${svg(ic)}</span><span class="bk-t"><b>${esc(e.t || "")}</b>${e.m ? `<span>${esc(e.m)}</span>` : ""}</span><span class="bk-st ${tone}">${esc(ctx.t(st))}${who ? `<small>${esc(who)}</small>` : ""}</span></li>`);
  }
  return rows.length ? `<ol class="bk-log">${rows.join("")}</ol>` : `<p class="t-sub">${esc(ctx.t("Intet i loggen endnu."))}</p>`;
}

// ---------------------------------------------------------------- Køkkenskærmen
/* The kitchen's card (hv-kokken.js): the open house messages, the most important first. */
const RANK = { critical: 0, "time-sensitive": 1, active: 2, passive: 3 };
function kitchenRaw(ctx, lf, lShield) {
  const list = [...((ctx.data.msgs || {}).house || [])].sort((a, b) => (RANK[a.level] ?? 4) - (RANK[b.level] ?? 4) || (a.at < b.at ? 1 : -1));
  if (!list.length) return null;
  const top = list[0], hot = (RANK[top.level] ?? 4) <= 1;
  const [ic] = KIND[top.kind] || KIND.custom;
  const item = (m) => {
    const [i, c] = KIND[m.kind] || KIND.custom;
    return `<div class="bk-kk" style="--kc:${c}"><span class="bk-i">${svg(i)}</span><div><b>${esc(m.title)}</b><span>${esc(m.message)}</span>
      ${m.actions.length ? `<p>${m.actions.map((a) => `<button class="kk-go${a.i ? " soft" : ""}" data-act="bk-act" data-id="${esc(m.id)}" data-i="${a.i}">${esc(a.t)}</button>`).join("")}</p>` : ""}</div></div>`;
  };
  return {
    k: "besked",
    label: ctx.t("Beskeder"),
    icon: "bell",
    lc: hot ? "#FF6B5B" : null,
    let: lf ? () => lf(lShield(ic, list.length > 1 ? list.length : 0), esc(top.title), top.message, hot) : null,
    small: `<span class="kk-shield${hot ? " warn" : ""}">${svg(ic)}</span><b class="kk-v t">${esc(top.title)}</b>`,
    big: `<div class="bk-kkl">${list.slice(0, 4).map(item).join("")}</div>`,
  };
}

// ---------------------------------------------------------------- actions
/* Drawn inside other modules' pages with their own texts (hv-text.js own). */
export const settingsHtml = own("beskeder", settingsRaw);
export const logCard = own("beskeder", logRaw);
export const kitchenCard = own("beskeder", kitchenRaw);

const acts = {
  "bk-help"(el, ev, ctx) {
    S.help = S.help === el.dataset.id ? "" : el.dataset.id;
    ctx.render();
  },
  async "bk-set"(el, ev, ctx) {
    const c = cfgOf(ctx), [a, b] = el.dataset.id.split(".");
    const v = el.dataset.v;
    if (a === "night" || a === "morning") {
      const part = { ...(c[a] || {}) };
      if (b === "on") part.on = part.on === false;
      else part[b] = v;
      await saveCfg(ctx, { [a]: part });
    } else if (a === "cap") await saveCfg(ctx, { cap: Number(v) });
    else if (a === "escalate") await saveCfg(ctx, { escalate: c.escalate === false });
  },
  async "bk-open"(el, ev, ctx) {
    const all = openingCandidates(ctx), c = cfgOf(ctx);
    const chosen = new Set(c.openings?.length ? c.openings : all);
    if (chosen.has(el.dataset.id)) chosen.delete(el.dataset.id);
    else chosen.add(el.dataset.id);
    const list = [...chosen];
    await saveCfg(ctx, { openings: list.length === all.length ? [] : list });
  },
  async "bk-speaker"(el, ev, ctx) {
    const sp = new Set(cfgOf(ctx).speakers || []);
    if (sp.has(el.dataset.id)) sp.delete(el.dataset.id);
    else sp.add(el.dataset.id);
    await saveCfg(ctx, { speakers: [...sp] });
  },
  async "bk-cardel"(el, ev, ctx) {
    const cars = [...(cfgOf(ctx).cars || [])];
    cars.splice(Number(el.dataset.id), 1);
    await saveCfg(ctx, { cars });
  },
  async "bk-test"(el, ev, ctx) {
    try {
      const r = await ctx.ws("msgs/test", { member: el.dataset.id });
      ctx.toast(r?.status === "sent" ? ctx.t("Prøvebeskeden er sendt") : ctx.t("Beskeden blev ikke sendt ({s})", { s: r?.status || "?" }));
    } catch (e) {
      ctx.toast(ctx.t("Beskeden blev ikke sendt"));
    }
  },
  async "bk-try"(el, ev, ctx) {
    try {
      const r = await ctx.ws("msgs/try", { kind: el.dataset.id });
      const s = r?.status;
      ctx.toast(s === "sent" ? ctx.t("Sendt") : s === "nothing" ? ctx.t("Intet at sige: alt er lukket, og alarmen er slået til") : ctx.t("Ikke sendt ({s})", { s: s || "?" }));
    } catch (e) {
      ctx.toast(ctx.t("Ikke sendt"));
    }
  },
  async "bk-clearlog"(el, ev, ctx) {
    await ctx.ws("msgs/clearlog");
  },
  async "bk-act"(el, ev, ctx) {
    el.disabled = true;
    try {
      await ctx.ws("msgs/act", { msg: el.dataset.id, i: Number(el.dataset.i) });
    } catch (e) {
      el.disabled = false;
      ctx.toast(ctx.t("Det lykkedes ikke"));
    }
  },
};
const inputs = {
  async "bk-time"(el, ev, ctx) {
    if (ev.type !== "change" || !el.value) return;
    await saveCfg(ctx, { night: { ...(cfgOf(ctx).night || {}), at: el.value } });
  },
  async "bk-script"(el, ev, ctx) {
    if (ev.type !== "change") return;
    await saveCfg(ctx, { night: { ...(cfgOf(ctx).night || {}), script: el.value || null } });
  },
  async "bk-caradd"(el, ev, ctx) {
    if (ev.type !== "change" || !el.value) return;
    await saveCfg(ctx, { cars: [...(cfgOf(ctx).cars || []), { entity: el.value, name: ctx.name(el.value).slice(0, 20), min: 50 }] });
  },
  async "bk-carmin"(el, ev, ctx) {
    if (ev.type !== "change") return;
    const cars = [...(cfgOf(ctx).cars || [])], i = Number(el.dataset.id);
    if (!cars[i]) return;
    cars[i] = { ...cars[i], min: Math.max(1, Math.min(100, Number(el.value) || 50)) };
    await saveCfg(ctx, { cars });
  },
};

const css = `
.bkc .card-head{align-items:center}
.bk-q{width:22px;height:22px;border-radius:50%;border:1px solid var(--line);background:var(--surface);color:var(--muted);font-weight:800;font-size:12px;cursor:pointer;margin-left:6px;flex:none}
.bk-help{flex-basis:100%;margin:6px 0 2px;font-size:13px;color:var(--muted);line-height:1.45}
.bk-phones{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 6px}
.bk-ph{display:flex;align-items:center;gap:8px;padding:6px 8px 6px 6px;border:1px solid var(--line);border-radius:14px;background:var(--surface)}
.bk-ph .av{width:30px;height:30px}
.bk-ph small{color:var(--muted);font-size:12px}
.bk-h{display:flex;align-items:center;gap:8px;margin:18px 0 6px;font-size:15px;flex-wrap:wrap}
.bk-h .ic{width:18px;height:18px;color:var(--violet)}
.bk-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-bottom:1px solid var(--line);flex-wrap:wrap}
.bk-l{display:flex;align-items:center;flex-wrap:wrap;flex:1 1 180px;min-width:0}
.bk-rt{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.bk-rt select{max-width:260px}
.bk-rt .seg button{white-space:nowrap}
.bk-sel{height:36px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--ink);padding:0 10px;font:inherit;font-size:14px;max-width:100%}
.bk-time{height:36px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--ink);padding:0 8px;font:inherit}
.bk-car input{height:32px;border-radius:8px;border:1px solid var(--line);background:var(--surface);color:var(--ink);padding:0 6px;font:inherit}
.bk-time{width:110px}
.bk-note{color:var(--muted);font-size:12.5px}
.bk-try{margin:8px 0 0}
.bk-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
.bk-chips .fchip .ic{width:15px;height:15px}
.bk-car{display:flex;align-items:center;gap:10px;padding:6px 0;flex-wrap:wrap}
.bk-car small{color:var(--muted)}
.bk-car input{width:64px}
.bk-car .iconbtn{margin-left:auto}
.bk-addcar select{max-width:100%}
.bk-log{list-style:none;margin:0;padding:0;max-height:560px;overflow:auto}
.bk-day{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);padding:12px 0 4px}
.bk-r{display:grid;grid-template-columns:44px 30px minmax(0,1fr) auto;gap:10px;align-items:center;padding:7px 0;border-bottom:1px solid var(--line)}
.bk-r time{font-size:13px;color:var(--muted)}
.bk-i{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:color-mix(in srgb,var(--kc) 16%,transparent);color:var(--kc)}
.bk-i .ic{width:17px;height:17px}
.bk-t{min-width:0;display:flex;flex-direction:column}
.bk-t b{font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bk-t span{font-size:12.5px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bk-st{font-size:12px;font-weight:700;text-align:right;display:flex;flex-direction:column;align-items:flex-end;max-width:150px}
.bk-st small{font-weight:500;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px}
.bk-st.ok{color:#1C8A52}.bk-st.wait{color:#B7791F}.bk-st.act{color:var(--violet)}.bk-st.hot{color:#D9473B}.bk-st.off{color:var(--muted)}
@media (max-width:520px){.bk-r{grid-template-columns:38px 28px minmax(0,1fr)}.bk-st{grid-column:3;align-items:flex-start;text-align:left;flex-direction:row;gap:6px;max-width:none}.bk-st small{max-width:180px}}
.bk-kkl{display:flex;flex-direction:column;gap:12px;width:100%}
.bk-kk{display:flex;gap:12px;align-items:flex-start;text-align:left}
.bk-kk .bk-i{width:42px;height:42px;border-radius:12px;flex:none}
.bk-kk .bk-i .ic{width:24px;height:24px}
.bk-kk b{display:block;font-size:18px}
.bk-kk span{display:block;font-size:14px;opacity:.82;margin-top:2px}
.bk-kk p{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 0}
`;

const en = {
  "Beskeder": "Messages",
  "Hvad betyder det?": "What does it mean?",
  "Hverdagsro sender husets beskeder: hvem der får dem, hvornår, hvor vigtige de er, ikonet og knapperne. Hver enkelt slår beskeder fra og til og sætter stille timer under Mig › Beskeder til mig. Automationer sender med handlingen hverdagsro.send.": "Hverdagsro sends the house's messages: who gets them, when, how important they are, the icon and the buttons. Everyone turns messages on and off and sets quiet hours under Me › Messages to me. Automations send with the action hverdagsro.send.",
  "Ingen har valgt en telefon endnu. Det gøres under Familien.": "Nobody has chosen a phone yet. That is done under The family.",
  "Prøv": "Try",
  "Huset til natten": "The house for the night",
  "Aftenbesked": "Evening message",
  "Kun når noget står åbent, eller alarmen er fra. Den går til den, der er vågen. Tidspunktet lærer Hverdagsro af, hvornår I plejer at lægge telefonen til opladning.": "Only when something is open or the alarm is off. It goes to whoever is awake. Hverdagsro learns the time from when you usually put your phone on the charger.",
  "Hvornår": "When",
  "Lærer selv": "Learns by itself",
  "Fast tid": "Fixed time",
  "Tid": "Time",
  "kl. {t} i aften": "at {t} tonight",
  "Knappen kører": "The button runs",
  "Slå alarmen til (nat)": "Arm the alarm (night)",
  "Send aftenbeskeden nu": "Send the evening message now",
  "God morgen": "Good morning",
  "Morgenbesked": "Morning message",
  "Når du tager telefonen af opladeren om morgenen: vejret og kun det, der er anderledes i dag (første aftale, affald, en bil, der mangler strøm). Én gang om dagen.": "When you take your phone off the charger in the morning: the weather and only what is different today (the first appointment, the bins, a car low on battery). Once a day.",
  "Send min morgenbesked nu": "Send my morning message now",
  "Færre beskeder": "Fewer messages",
  "Højst om dagen": "At most a day",
  "Alle": "All",
  "Beskeder, der kun er gode at vide (missioner, alarmen slået til, færdige apparater). Resten kommer samlet kl. 20. Det, I skal gøre noget ved, tæller ikke med.": "Messages that are only good to know (missions, the alarm armed, appliances done). The rest come together at 20:00. What you have to act on does not count.",
  "Send videre, hvis ingen svarer": "Pass on if nobody answers",
  "Send videre": "Pass on",
  "En tidsfølsom besked, som ingen trykker på inden for 10 minutter, går til den anden forælder og derefter til højttalerne derhjemme.": "A time-sensitive message nobody presses within 10 minutes goes to the other parent and then to the speakers at home.",
  "Højttalere": "Speakers",
  "Ingen valgt: Selskabs stemmes højttalere.": "None chosen: the party voice's speakers.",
  "Døre, vinduer og garager": "Doors, windows and garages",
  "Dem, aftenbeskeden og Står åben kigger på. Er ingen valgt fra, er det alle døre, vinduer og garager i Home Assistant.": "The ones the evening message and Left open look at. If none are turned off, it is every door, window and garage in Home Assistant.",
  "Ingen døre eller vinduer i Home Assistant.": "No doors or windows in Home Assistant.",
  "Biler i morgenbeskeden": "Cars in the morning message",
  "En bil nævnes om morgenen, når batteriet er under grænsen.": "A car is mentioned in the morning when its battery is below the limit.",
  "Under": "Below",
  "Fjern": "Remove",
  "Tilføj bil": "Add car",
  "Tilføj bil …": "Add a car …",
  "Lærer jeres tider": "Learning your times",
  "seng ca. {t}": "bed about {t}",
  "op ca. {t}": "up about {t}",
  "Beskedlog": "Message log",
  "Tøm": "Clear",
  "I dag": "Today",
  "I går": "Yesterday",
  "af {name}": "by {name}",
  "Intet i loggen endnu.": "Nothing in the log yet.",
  "Sendt": "Sent",
  "Holdt tilbage": "Held back",
  "Venter": "Waiting",
  "Venter på, at nogen kommer hjem": "Waiting for someone to come home",
  "Samlet i én": "Collected in one",
  "Trykket": "Pressed",
  "Ryddet": "Cleared",
  "Løst": "Solved",
  "Løst, før den blev sendt": "Solved before it was sent",
  "Klaret": "Done",
  "Afvist": "Dismissed",
  "Udsat": "Snoozed",
  "Lukket": "Closed",
  "Færdig": "Done",
  "Tømt": "Emptied",
  "Byttes": "Being swapped",
  "Byttet": "Swapped",
  "Sendt videre": "Passed on",
  "Sagt i højttalerne": "Said on the speakers",
  "Kun i loggen": "Only in the log",
  "Ingen modtager": "Nobody to send to",
  "Intet at gøre": "Nothing to do",
  "Smidt (for gammel)": "Dropped (too old)",
  "Fejl": "Error",
  "Prøvebeskeden er sendt": "The test message was sent",
  "Beskeden blev ikke sendt ({s})": "The message was not sent ({s})",
  "Beskeden blev ikke sendt": "The message was not sent",
  "Intet at sige: alt er lukket, og alarmen er slået til": "Nothing to say: everything is closed, and the alarm is on",
  "Ikke sendt ({s})": "Not sent ({s})",
  "Ikke sendt": "Not sent",
  "Det lykkedes ikke": "That did not work",
};

export default { id: "beskeder", acts, inputs, css, en };
