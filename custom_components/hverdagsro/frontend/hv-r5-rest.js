/* Hverdagsro – Rum, Find i rummet: everything else in the room (0.32.0, owner: Agent 4). Prototype: ElRestA. The
   contract is in hv-room5.js. Every entity of the room's area and its devices, hidden and diagnostic ones too, with a
   computed count line, a search, kinds as chips, grouped by device; the most used (the recorder's history, 30 days)
   first while nothing is searched. Tap a thing → Home Assistant's own more-info; switches, scenes, scripts and buttons
   can be used right here. Cut: the "why" texts and per-row pin/hide of the prototype. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import * as K from "./hv-roomkit.js";
import { liveSheet, sheetHead, moreInfo, roomOf } from "./hv-r5-tryg.js";

const SAFE = new Set(["door", "window", "opening", "garage_door", "motion", "occupancy", "presence", "smoke", "moisture", "gas", "carbon_monoxide", "safety", "tamper", "vibration", "sound", "lock"]);
const AIRDC = new Set(["temperature", "humidity", "pm25", "pm10", "pm1", "volatile_organic_compounds", "volatile_organic_compounds_parts", "carbon_dioxide", "aqi", "pressure"]);
const CATS = [
  ["lys", "Lys", "bulb"],
  ["stem", "Stemninger", "sparkle"],
  ["lyd", "Lyd og TV", "speaker"],
  ["styr", "Styring", "power"],
  ["luft", "Luft", "air"],
  ["sikr", "Sikring", "shield"],
  ["knap", "Knapper", "cursor"],
  ["maal", "Målinger", "wave"],
  ["set", "Indstillinger", "sliders"],
  ["diag", "Diagnostik", "gear"],
  ["andet", "Andet", "more"],
];
const CTRL = new Set(["switch", "input_boolean", "light", "fan", "scene", "script", "button", "input_button"]);
function catOf(ctx, id) {
  const e = ctx.hass.entities?.[id], d = id.split(".")[0], dc = ctx.hass.states[id]?.attributes?.device_class;
  if (e?.entity_category === "diagnostic") return "diag";
  if (e?.entity_category === "config" || ["number", "select", "text", "input_number", "input_select", "input_text", "input_datetime", "time", "date", "datetime"].includes(d)) return "set";
  if (d === "light") return "lys";
  if (d === "scene" || d === "script") return "stem";
  if (d === "media_player" || d === "remote") return "lyd";
  if (["climate", "fan", "humidifier", "water_heater"].includes(d) || (d === "sensor" && AIRDC.has(dc))) return "luft";
  if (["lock", "camera", "alarm_control_panel", "siren"].includes(d) || (d === "binary_sensor" && SAFE.has(dc))) return "sikr";
  if (["button", "event", "input_button"].includes(d)) return "knap";
  if (["switch", "input_boolean", "cover", "valve", "vacuum", "lawn_mower"].includes(d)) return "styr";
  if (d === "sensor" || d === "binary_sensor") return "maal";
  return "andet";
}
const hiddenOf = (ctx, id) => {
  const e = ctx.hass.entities?.[id];
  return !!(e && (e.hidden || e.hidden_by));
};
function valueOf(ctx, id) {
  const s = ctx.hass.states[id];
  if (!s) return "";
  const d = id.split(".")[0];
  if (d === "scene" || d === "button" || d === "input_button" || d === "event") {
    const v = new Date(s.state);
    return Number.isNaN(+v) ? "" : `${ctx.fmt.rel(v)} ${ctx.fmt.time(v)}`;
  }
  if (ctx.hass.formatEntityState) return ctx.hass.formatEntityState(s);
  const u = s.attributes?.unit_of_measurement;
  return u ? `${s.state} ${u}` : s.state;
}
const devOf = (ctx, id) => {
  const d = ctx.hass.entities?.[id]?.device_id;
  return d && ctx.hass.devices?.[d] ? d : "";
};
const devName = (ctx, d) => {
  const dev = d && ctx.hass.devices?.[d];
  return dev ? dev.name_by_user || dev.name || "" : "";
};
/* The entity's name without its device's name in front ("Sonos Arc Bas" → "Bas"). */
function shortName(ctx, id, dev) {
  const n = ctx.name(id), dn = devName(ctx, dev);
  if (dn && n.toLowerCase().startsWith(dn.toLowerCase() + " ") && n.length > dn.length + 1) {
    const r = n.slice(dn.length + 1);
    return r.charAt(0).toUpperCase() + r.slice(1);
  }
  return n;
}

const UI = {}; // room id → { q, chip }
const ui = (id) => (UI[id] ||= { q: "", chip: null });

function model(ctx, room) {
  const ids = K.roomEnts(ctx, room, { hidden: true });
  const items = ids.map((id) => {
    const dev = devOf(ctx, id);
    const cat = catOf(ctx, id);
    const name = shortName(ctx, id, dev);
    return { id, dev, cat, name, hidden: hiddenOf(ctx, id), hay: `${name} ${ctx.name(id)} ${devName(ctx, dev)} ${id} ${ctx.t(CATS.find((c) => c[0] === cat)?.[1] || "")}`.toLowerCase() };
  });
  return { items, devs: new Set(items.map((i) => i.dev || "-")) };
}

function rowHtml(ctx, room, it, toks, showDev, use) {
  const t = ctx.t, s = ctx.hass.states[it.id], d = it.id.split(".")[0];
  let pre = it.name, hit = "", post = "";
  if (toks.length) {
    const ix = it.name.toLowerCase().indexOf(toks[0]);
    if (ix >= 0) {
      pre = it.name.slice(0, ix);
      hit = it.name.slice(ix, ix + toks[0].length);
      post = it.name.slice(ix + toks[0].length);
    }
  }
  const sub = [];
  if (showDev && it.dev) sub.push(devName(ctx, it.dev));
  if (use?.n) sub.push(use.typical ? t("{n}× på 30 dage · typisk {t}", { n: use.n, t: use.typical.replace(":", ctx.lang() === "da" ? "." : ":") }) : t("{n}× på 30 dage", { n: use.n }));
  else sub.push(t(CATS.find((c) => c[0] === it.cat)?.[1] || "Andet"));
  if (it.hidden) sub.push(t("skjult i Home Assistant"));
  const bad = !s || s.state === "unavailable" || s.state === "unknown";
  let ctrl = "";
  if (!bad && (d === "switch" || d === "input_boolean" || d === "light" || d === "fan")) {
    const on = s.state === "on";
    ctrl = `<button class="rr-sw${on ? " on" : ""}" role="switch" aria-checked="${on}" aria-label="${esc(it.name)}" data-act="rr-toggle" data-id="${esc(it.id)}"><span></span></button>`;
  } else if (!bad && (d === "scene" || d === "script")) ctrl = `<button class="rr-run" data-act="rr-run" data-id="${esc(it.id)}" aria-label="${esc((d === "scene" ? t("Tænd stemningen {name}") : t("Kør {name}")).replace("{name}", it.name))}">${esc(d === "scene" ? t("Tænd") : t("Kør"))}</button>`;
  else if (!bad && (d === "button" || d === "input_button")) ctrl = `<button class="rr-run blue" data-act="rr-run" data-id="${esc(it.id)}" aria-label="${esc(t("Tryk {name}", { name: it.name }))}">${esc(t("Tryk"))}</button>`;
  else ctrl = `<span class="rr-val${bad ? " bad" : ""}">${esc(bad ? t("Svarer ikke") : valueOf(ctx, it.id))}</span>`;
  return `<div class="rr-row${it.cat === "diag" || it.hidden ? " quiet" : ""}">
    <button class="rr-name" data-act="rr-more" data-id="${esc(it.id)}" aria-label="${esc(`${ctx.name(it.id)}. ${t("Åbn i Home Assistant")}`)}"><b>${esc(pre)}${hit ? `<mark>${esc(hit)}</mark>` : ""}${esc(post)}</b><small>${esc(sub.join(" · "))}</small></button>${ctrl}</div>`;
}

function body(ctx, room) {
  const t = ctx.t, st = ui(room.id);
  const { items, devs } = model(ctx, room);
  const q = st.q.trim().toLowerCase(), toks = q ? q.split(/\s+/) : [];
  const hiddenMode = st.chip === "skjult", allMode = st.chip === "alle";
  let pool = hiddenMode ? items.filter((i) => i.hidden) : allMode || !st.chip ? items : items.filter((i) => i.cat === st.chip);
  if (toks.length) pool = pool.filter((i) => toks.every((w) => i.hay.includes(w)));
  const filtering = !!(st.chip || toks.length);
  const nDiag = items.filter((i) => i.cat === "diag").length, nHidden = items.filter((i) => i.hidden).length;
  const count = [t("{n} ting fra {d} enheder", { n: items.length, d: [...devs].filter((d) => d !== "-").length }), nDiag ? t("{n} diagnostik", { n: nDiag }) : "", nHidden ? t("{n} skjult", { n: nHidden }) : ""].filter(Boolean).join(" · ");
  const chips = [["alle", t("Alle"), items.length], ...CATS.map(([k, l]) => [k, t(l), items.filter((i) => i.cat === k).length]).filter((c) => c[2]), ...(nHidden ? [["skjult", t("Skjult"), nHidden]] : [])];
  // The battery that needs a change, fetched up from diagnostics.
  const low = K.roomBatteries(ctx, room).filter((b) => b.level != null && b.level <= 20).slice(0, 1);
  const list = [];
  if (!filtering) {
    const ctrl = items.filter((i) => CTRL.has(i.id.split(".")[0]) && !i.hidden);
    const use = K.usage(ctx, ctrl.map((i) => i.id), 30);
    const top = use ? ctrl.filter((i) => use[i.id]?.n > 0).sort((a, b) => use[b.id].n - use[a.id].n).slice(0, 3) : [];
    list.push(`<div class="rr-head"><span class="rr-hic">${svg("clock")}</span><span><b>${esc(t("Mest brugt herfra"))}</b><small>${esc(use == null ? t("Henter de sidste 30 dage …") : top.length ? t("Talt af Hverdagsro ud fra de sidste 30 dage") : t("Intet brugt de sidste 30 dage"))}</small></span></div>`);
    top.forEach((it) => list.push(rowHtml(ctx, room, it, toks, true, use[it.id])));
    if (!top.length && use) items.filter((i) => !i.hidden && i.cat !== "diag").slice(0, 3).forEach((it) => list.push(rowHtml(ctx, room, it, toks, true, null)));
  } else {
    const by = new Map();
    for (const it of pool) {
      const k = it.dev || "-";
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(it);
    }
    const keys = [...by.keys()].sort((a, b) => (a === "-") - (b === "-") || by.get(b).length - by.get(a).length || devName(ctx, a).localeCompare(devName(ctx, b), ctx.locale()));
    for (const k of keys) {
      const rows = by.get(k).sort((a, b) => (a.cat === "diag") - (b.cat === "diag") || a.name.localeCompare(b.name, ctx.locale()));
      const total = items.filter((i) => (i.dev || "-") === k).length;
      const dev = k !== "-" && ctx.hass.devices?.[k];
      const cat = CATS.find((c) => c[0] === rows[0].cat);
      list.push(`<div class="rr-head"><span class="rr-hic">${svg(cat?.[2] || "more")}</span><span><b>${esc(k === "-" ? t("Uden enhed") : devName(ctx, k))}</b><small>${esc([rows.length >= total ? t("{n} ting", { n: rows.length }) : t("{n} af {total} ting", { n: rows.length, total }), dev && [dev.manufacturer, dev.model].filter(Boolean).join(" ")].filter(Boolean).join(" · "))}</small></span></div>`);
      rows.forEach((it) => list.push(rowHtml(ctx, room, it, toks, false, null)));
    }
  }
  const rowsN = filtering ? pool.length : null;
  return `${sheetHead(ctx, room.name, t("Find i {room}", { room: room.name }))}
  <div class="rr">
    <div class="rr-sub">${esc(count)}</div>
    <label class="rr-field">${svg("search")}<input type="search" data-in="rr-q" data-room="${esc(room.id)}" value="${esc(st.q)}" placeholder="${esc(t("Søg – fx batteri, knap, lyd"))}" aria-label="${esc(t("Søg i {room}", { room: room.name }))}" autocomplete="off">${st.q ? `<button class="rr-clear" data-act="rr-clear" data-room="${esc(room.id)}" aria-label="${esc(t("Ryd søgning"))}">${svg("x")}</button>` : ""}</label>
    <div class="rr-chips" role="group" aria-label="${esc(t("Vis en slags ting"))}">${chips.map(([k, l, n]) => `<button class="rr-chip${st.chip === k ? " on" : ""}" data-act="rr-chip" data-room="${esc(room.id)}" data-k="${k}" aria-pressed="${st.chip === k}">${esc(l)}<span>${n}</span></button>`).join("")}</div>
    ${low.length && !filtering ? `<button class="rr-attn" data-act="rr-more" data-id="${esc(low[0].id)}"><span class="rr-attn-ic">${svg("battery")}</span><span><b>${esc(`${low[0].device || low[0].name} · ${t("batteri {v} %", { v: Math.round(low[0].level) })}`)}</b><small>${esc(t("Batteriet løber snart tør. Hverdagsro henter det frem fra diagnostik."))}</small></span>${svg("go")}</button>` : ""}
    ${filtering ? `<div class="rr-meta" aria-live="polite">${esc(rowsN ? t("{n} ting", { n: rowsN }) : t("Intet fundet"))}</div>` : ""}
    <div class="rr-list">${list.join("")}${filtering && !rowsN ? `<div class="rr-none">${esc(hiddenMode ? t("Intet er skjult i Home Assistant.") : t("Intet i {room} matcher “{q}”.", { room: room.name, q: st.q.trim() }))}</div>` : ""}</div>
    <p class="rr-foot">${esc(t("Tryk på en ting for at åbne den i Home Assistant. Indstillinger, målinger og det sjældne bor her."))}</p>
  </div>`;
}

const open_ = {};
/* open(ctx, room): opens the sheet (ctx.sheet(html, { cls: "r5-sheet" })); null while there is nothing to show. */
export function open(ctx, room) {
  const r = roomOf(ctx, room);
  if (!r) return null;
  ui(r.id).q = "";
  ui(r.id).chip = null;
  const s = liveSheet(ctx, "r5-rest", () => body(ctx, r), "rr-sheet");
  open_[r.id] = s;
  return s;
}
const refresh = (id) => open_[id]?.refresh?.();

const acts = {
  "rr-more": (el, ev, ctx) => moreInfo(ctx, el.dataset.id),
  "rr-chip": (el, ev, ctx) => {
    const st = ui(el.dataset.room);
    st.chip = st.chip === el.dataset.k ? null : el.dataset.k;
    refresh(el.dataset.room);
  },
  "rr-clear": (el, ev, ctx) => {
    ui(el.dataset.room).q = "";
    refresh(el.dataset.room);
    el.closest(".rr")?.querySelector("input[type=search]")?.focus();
  },
  "rr-toggle": (el, ev, ctx) => {
    const on = el.getAttribute("aria-checked") !== "true";
    el.setAttribute("aria-checked", String(on));
    el.classList.toggle("on", on);
    return ctx.call("homeassistant", on ? "turn_on" : "turn_off", { entity_id: el.dataset.id });
  },
  "rr-run": (el, ev, ctx) => {
    const id = el.dataset.id, d = id.split(".")[0];
    el.classList.add("done");
    setTimeout(() => el.classList.remove("done"), 1800);
    if (d === "scene") return ctx.call("scene", "turn_on", { entity_id: id });
    if (d === "script") return ctx.call("script", "turn_on", { entity_id: id });
    if (d === "button" || d === "input_button") return ctx.call(d, "press", { entity_id: id });
  },
};
const inputs = {
  "rr-q": (el, ev, ctx) => {
    ui(el.dataset.room).q = el.value;
    refresh(el.dataset.room);
  },
};

const css = `
.rr { margin-top: 6px; display: flex; flex-direction: column; gap: 12px; color: var(--ink); }
.rr-sub { font-size: 12.5px; line-height: 18px; color: var(--muted); margin-top: -4px; }
.rr-field { height: 52px; box-sizing: border-box; border-radius: 16px; background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); display: flex; align-items: center; gap: 8px; padding: 0 4px 0 14px; transition: box-shadow .25s ease; }
.rr-field:focus-within { box-shadow: 0 0 0 2px var(--ly-lyd); }
.rr-field > .ic { width: 20px; height: 20px; color: var(--muted); flex: none; }
.rr-field input { flex: 1; min-width: 0; height: 44px; border: 0; background: transparent; font: inherit; font-size: 16px; color: var(--ink); outline: none; }
.rr-field input::placeholder { color: var(--muted); opacity: 1; } .rr-field input::-webkit-search-cancel-button { display: none; }
.rr-clear { width: 44px; height: 44px; flex: none; border: 0; border-radius: 12px; background: transparent; color: var(--muted); display: grid; place-items: center; cursor: pointer; }
.rr-clear .ic { width: 16px; height: 16px; }
.rr-chips { display: flex; gap: 8px; overflow-x: auto; margin: 0 -18px; padding: 0 18px; scrollbar-width: none; }
.rr-chips::-webkit-scrollbar { display: none; }
.rr-chip { height: 44px; flex: none; padding: 0 14px; border: 0; border-radius: 22px; font: 700 14px var(--font-body); display: flex; align-items: center; gap: 6px; white-space: nowrap; background: var(--surface); color: var(--ink); box-shadow: inset 0 0 0 1px var(--line); cursor: pointer; transition: background .25s ease, color .25s ease, transform .15s ease; }
.rr-chip:active { transform: scale(.96); } .rr-chip span { font-size: 12.5px; font-weight: 700; color: var(--muted); }
.rr-chip.on { background: var(--ink); color: var(--surface); box-shadow: none; } .rr-chip.on span { color: var(--surface); opacity: .75; }
.rr-attn { min-height: 56px; width: 100%; border: 0; border-radius: 16px; background: color-mix(in srgb, #E58A0C 14%, var(--surface)); padding: 8px 12px; display: flex; align-items: center; gap: 10px; text-align: left; color: inherit; font: inherit; cursor: pointer; }
.rr-attn > span:nth-child(2) { flex: 1; min-width: 0; } .rr-attn b { display: block; font-size: 14px; line-height: 1.3; } .rr-attn small { display: block; font-size: 12px; line-height: 1.35; color: var(--muted); }
.rr-attn-ic { width: 36px; height: 36px; flex: none; border-radius: 12px; background: var(--surface); color: #C2410C; display: grid; place-items: center; }
.rr-attn .ic { width: 20px; height: 20px; } .rr-attn > .ic { width: 18px; height: 18px; color: var(--muted); flex: none; }
.rr-meta { font-size: 12.5px; line-height: 18px; font-weight: 700; color: var(--muted); }
.rr-list { display: flex; flex-direction: column; gap: 6px; }
.rr-head { display: flex; align-items: center; gap: 10px; padding: 8px 0 2px; }
.rr-head > span:last-child { flex: 1; min-width: 0; } .rr-head b { display: block; font-size: 14px; line-height: 1.25; } .rr-head small { display: block; font-size: 12px; line-height: 1.35; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rr-hic { width: 32px; height: 32px; flex: none; border-radius: 10px; background: color-mix(in srgb, var(--ly-lyd) 16%, var(--surface)); color: var(--ly-lyd); display: grid; place-items: center; }
.rr-hic .ic { width: 18px; height: 18px; }
.rr-row { border-radius: 16px; padding: 6px 6px 6px 12px; background: var(--surface); display: flex; align-items: center; gap: 6px; min-height: 44px; animation: rrin .4s cubic-bezier(.25,.8,.3,1) both; }
.rr-row.quiet { background: color-mix(in srgb, var(--surface) 60%, transparent); }
.rr-name { flex: 1; min-width: 0; min-height: 44px; border: 0; background: none; padding: 2px 0; text-align: left; display: block; color: inherit; font: inherit; cursor: pointer; }
.rr-name b { display: block; font-size: 14px; font-weight: 700; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rr-name mark { background: color-mix(in srgb, var(--ly-lyd) 26%, transparent); color: inherit; border-radius: 4px; }
.rr-name small { display: block; font-size: 12px; line-height: 1.35; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rr-val { flex: none; max-width: 45%; text-align: right; padding-right: 8px; font-size: 13.5px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rr-val.bad { color: var(--muted); font-weight: 700; }
.rr-sw { width: 56px; height: 44px; flex: none; border: 0; background: none; padding: 0; display: grid; place-items: center; cursor: pointer; }
.rr-sw span { width: 48px; height: 28px; box-sizing: border-box; border-radius: 14px; padding: 3px; display: flex; background: #A39DB8; transition: background .25s ease; }
.rr-sw span::after { content: ""; width: 22px; height: 22px; border-radius: 11px; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .25s cubic-bezier(.3,.7,.3,1); }
.rr-sw.on span { background: #1C7A4F; } .rr-sw.on span::after { transform: translateX(20px); }
.rr-run { height: 44px; flex: none; padding: 0 14px; border: 0; border-radius: 14px; font: 800 13.5px var(--font-body); color: #fff; background: #6250d6; cursor: pointer; transition: background .3s ease; }
.rr-run.blue { background: #1F64B8; } .rr-run.done { background: #1C7A4F; }
.rr-none { padding: 18px 12px; border-radius: 16px; background: var(--surface); font-size: 13.5px; line-height: 1.45; color: var(--muted); }
.rr-foot { margin: 0; font-size: 12px; line-height: 1.45; color: var(--muted); }
.rr-sw:focus-visible, .rr-run:focus-visible, .rr-name:focus-visible, .rr-chip:focus-visible, .rr-attn:focus-visible { outline: 2px solid var(--violet); outline-offset: 2px; }
@keyframes rrin { from { opacity: 0; transform: translateY(6px); } }
@media (prefers-reduced-motion: reduce) { .rr-row { animation: none; } .rr-chip, .rr-sw span, .rr-sw span::after, .rr-run, .rr-field { transition: none; } }
`;

const en = {
  Lys: "Lights",
  Stemninger: "Moods",
  "Lyd og TV": "Sound and TV",
  Styring: "Controls",
  Luft: "Air",
  Sikring: "Safety",
  Knapper: "Buttons",
  Målinger: "Readings",
  Indstillinger: "Settings",
  Diagnostik: "Diagnostics",
  Andet: "Other",
  "{n}× på 30 dage · typisk {t}": "{n}× in 30 days · usually {t}",
  "{n}× på 30 dage": "{n}× in 30 days",
  "skjult i Home Assistant": "hidden in Home Assistant",
  "Tænd stemningen {name}": "Turn on the mood {name}",
  "Kør {name}": "Run {name}",
  Tænd: "On",
  Kør: "Run",
  "Tryk {name}": "Press {name}",
  Tryk: "Press",
  "Svarer ikke": "Not responding",
  "Åbn i Home Assistant": "Open in Home Assistant",
  "{n} ting fra {d} enheder": "{n} things from {d} devices",
  "{n} diagnostik": "{n} diagnostic",
  "{n} skjult": "{n} hidden",
  Alle: "All",
  Skjult: "Hidden",
  "Mest brugt herfra": "Most used from here",
  "Henter de sidste 30 dage …": "Loading the last 30 days …",
  "Talt af Hverdagsro ud fra de sidste 30 dage": "Counted by Hverdagsro from the last 30 days",
  "Intet brugt de sidste 30 dage": "Nothing used in the last 30 days",
  "Uden enhed": "No device",
  "{n} ting": "{n} things",
  "{n} af {total} ting": "{n} of {total} things",
  "Find i {room}": "Find in {room}",
  "Søg – fx batteri, knap, lyd": "Search – e.g. battery, button, sound",
  "Søg i {room}": "Search in {room}",
  "Ryd søgning": "Clear search",
  "Vis en slags ting": "Show one kind of thing",
  "batteri {v} %": "battery {v} %",
  "Batteriet løber snart tør. Hverdagsro henter det frem fra diagnostik.": "The battery will run out soon. Hverdagsro brings it up from diagnostics.",
  "Intet fundet": "Nothing found",
  "Intet er skjult i Home Assistant.": "Nothing is hidden in Home Assistant.",
  "Intet i {room} matcher “{q}”.": "Nothing in {room} matches “{q}”.",
  "Tryk på en ting for at åbne den i Home Assistant. Indstillinger, målinger og det sjældne bor her.": "Tap a thing to open it in Home Assistant. Settings, readings and the rarely used live here.",
};

export default { id: "r5-rest", views: {}, acts, inputs, css, en };
