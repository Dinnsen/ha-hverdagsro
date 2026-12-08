/* Hverdagsro – an appliance's own board (0.32.0): the popup of one appliance, in the shell of the prototypes'
   appliance boards (rumdesign SPEC.md): a big animated hero scene of the appliance doing what it does right now (realistic
   speeds; offline = dimmed, "Svarer ikke · sidst set …"), the primary controls the real entities allow, the settings
   that matter (the device's own selects, switches and numbers that are not diagnostic), small gauges from the device's
   sensors and an insight (start at the cheapest time from hv-elpris.js, a price hint, today's runs).
   Nothing is shown that Home Assistant doesn't expose: every control is a service call on one of the appliance's own
   entities.

   openBoard(ctx, applId, { initial })  → { el, close } (the sheet), or null when there is no such appliance
   boardModel(ctx, a)                   → what the board knows about appliance a (mode, programme, times …)
   heroHtml(ctx, a, m, { card })        → the animated hero scene (also used by the room's Apparater layer)
   primaryButtons(ctx, a, m)            → [{ t, icon, act, … }] the main controls
   buttonsHtml(ctx, list)               → html of a row of main controls
   ACCENT                               → kind → accent colour */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import * as AP from "./hv-appliances.js";
import * as Cheap from "./hv-cheap.js";
import * as Elpris from "./hv-elpris.js";
import * as Roomkit from "./hv-roomkit.js";
import { own } from "./hv-text.js";

/* Accents that pass 4.5:1 as text on white and carry white text as a fill (SPEC.md round 2 point 6). */
export const ACCENT = { coffee: "#A0521C", dish: "#1F64B8", oven: "#B23A12", hob: "#B23A12", hood: "#5A45C8", fridge: "#1F64B8", freezer: "#1A5F96", washer: "#1F64B8", dryer: "#B23A17", vacuum: "#1F65B8", mower: "#1C7A4E", vent: "#1F6FB8", heatpump: "#C2410C", other: "#6250D6" };
const BAD = new Set(["unavailable", "unknown", "", "none"]);
const LAUNDRY = ["dish", "washer", "dryer"];
const num = (v) => {
  const n = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const findA = (ctx, id) => (ctx.data?.appliances || []).find((a) => a.id === id) || null;
const stOf = (ctx, id) => (id ? ctx.hass?.states?.[id] : undefined);
const regOf = (ctx, id) => ctx.hass?.entities?.[id] || null;
const domOf = (id) => String(id || "").split(".")[0];
const pad = (n) => String(n).padStart(2, "0");

/* ------------------------------------------------------------------ the model */
/* The appliance's own device entities (and its linked controls), visible ones only. */
function devEnts(ctx, a) {
  const reg = ctx.hass?.entities || {};
  const dev = reg[a.entity]?.device_id;
  const ids = dev ? Object.values(reg).filter((e) => e && e.device_id === dev && e.entity_id !== a.entity && !e.hidden && !e.hidden_by && stOf(ctx, e.entity_id)).map((e) => e.entity_id) : [];
  for (const c of a.controls || []) if (c !== a.entity && !ids.includes(c) && stOf(ctx, c)) ids.push(c);
  return ids;
}
const catOf = (ctx, id) => regOf(ctx, id)?.entity_category || null;
const tkOf = (ctx, id) => regOf(ctx, id)?.translation_key || "";

export function boardModel(ctx, a, { watch = true } = {}) {
  const s = ctx.st(a.entity);
  const st = AP.status(ctx, a);
  const x = AP.details(ctx, a);
  let cap;
  try {
    cap = Cheap.startCapability(ctx, a);
  } catch (e) {
    cap = { mode: "none", ents: {}, programs: [] };
  }
  const E = cap.ents || {};
  const plan = Cheap.planOf(ctx, a);
  const dom = domOf(a.entity);
  const sibs = devEnts(ctx, a);
  if (watch) sibs.forEach((id) => ctx.st(id));
  const sib = (d) => (dom === d ? a.entity : sibs.find((id) => domOf(id) === d && catOf(ctx, id) !== "diagnostic") || null);
  const val = (id) => stOf(ctx, id)?.state;
  let progress = x.progress != null && !Number.isNaN(x.progress) ? x.progress : num(val(E.progress));
  let finish = x.finish || (E.finish && !BAD.has(String(val(E.finish))) ? new Date(val(E.finish)) : null);
  if (finish && Number.isNaN(+finish)) finish = null;
  let left = x.left != null ? x.left : finish ? Math.max(0, Math.round((finish - Date.now()) / 60000)) : null;
  const MODE = { offline: "offline", run: "run", scheduled: "planned", paused: "paused", done: "done", docked: "dock", error: "error", ready: "ready", off: "off", standby: "off", on: "on", value: "on", other: "on", prep: "prep", stopping: "on" };
  let mode = MODE[st.key] || "on";
  // The state that tells the status (the device's operation state when the main entity is another of its entities).
  const sid = AP.stateEntity(ctx, a) || a.entity, ss = stOf(ctx, sid) || s;
  const raw = String(ss?.state || "").toLowerCase();
  if (mode === "run" && /return/.test(raw)) mode = "back";
  if (dom === "vacuum" && /^(idle|paused)$/.test(raw)) mode = raw === "paused" ? "paused" : "idle";
  const now = Date.now();
  if (plan && !["run", "back", "offline", "paused"].includes(mode) && +new Date(plan.start) > now) mode = "planned";
  // A climate (heat pump, ventilation unit) that is off is off; heat/cool/auto run.
  const climate = sib("climate"), fan = sib("fan"), light = sibs.find((id) => domOf(id) === "light") || null;
  const cs = stOf(ctx, climate);
  if (mode !== "offline") {
    if (dom === "climate" && cs) mode = cs.state === "off" ? "off" : "run";
    if (dom === "fan" && s) mode = s.state === "on" ? "run" : "off";
    // Home Connect: "inactive" or the power switch off is off (the oven, the hob), not "ready".
    if ((mode === "ready" || mode === "on") && (raw === "inactive" || cap.power === false)) mode = "off";
  }
  if (mode === "offline") left = null;
  const progKey = cap.active || (mode === "planned" ? plan?.program : null) || cap.selected || plan?.program || null;
  const progName = progKey ? progWords(Cheap.progLabel(ctx, progKey, E.selected || E.active)) : "";
  const planStart = plan ? new Date(plan.start) : null, planEnd = plan?.end ? new Date(plan.end) : null;
  const fs = stOf(ctx, fan);
  const fanPct = fs ? (fs.state === "on" ? num(fs.attributes.percentage) ?? 50 : 0) : null;
  const ls = stOf(ctx, light);
  return {
    a, s, st, x, cap, E, plan, dom, sibs, mode,
    offline: mode === "offline",
    running: mode === "run" || mode === "back",
    progress: progress != null ? Math.max(0, Math.min(100, progress)) : null,
    finish, left, progKey, progName, planStart, planEnd,
    climate, cs, fan, fs, fanPct, light, lightOn: ls?.state === "on",
    temp: x.temp ?? num(cs?.attributes?.current_temperature),
    target: num(cs?.attributes?.temperature) ?? null,
    battery: x.battery != null && !Number.isNaN(x.battery) ? x.battery : num(s?.attributes?.battery_level),
    door: !!x.door,
    seen: ss?.last_changed ? new Date(ss.last_changed) : s?.last_changed ? new Date(s.last_changed) : null,
  };
}

/* ------------------------------------------------------------------ words */
export function seenText(ctx, d) {
  if (!d || Number.isNaN(+d)) return ctx.t("Svarer ikke");
  const days = (Date.now() - d) / 864e5;
  const when = days < 6 ? `${ctx.fmt.rel(d)} ${ctx.fmt.time(d)}` : ctx.fmt.date(d, { day: "numeric", month: "short" });
  return ctx.t("Sidst set {when}", { when });
}
const RUNWORD = { washer: "Vasker", dryer: "Tørrer", dish: "Vasker op", oven: "Varmer", hob: "Tændt", hood: "Suger", coffee: "Brygger", vacuum: "Støvsuger", mower: "Klipper", vent: "Kører", heatpump: "Varmer", other: "Kører", fridge: "Køler", freezer: "{_}Fryser" };
export function pillText(ctx, a, m) {
  switch (m.mode) {
    case "offline": return ctx.t("Svarer ikke");
    case "prep": return ctx.t("Gør klar");
    case "back": return ctx.t("Kører hjem");
    case "planned": return m.planStart ? ctx.t("Starter {time}", { time: ctx.fmt.time(m.planStart) }) : ctx.t("Starter senere");
    case "paused": return ctx.t("På pause");
    case "done": return ctx.t("Færdig");
    case "ready": return ctx.t("{_}Klar", { _: "" });
    case "idle": return ctx.t("Holder pause");
    case "dock": return a.kind === "mower" ? ctx.t("I ladestation") : ctx.t("I stationen");
    case "off": return m.st.key === "standby" ? ctx.t("Standby") : ctx.t("Slukket");
    case "error": return m.st.txt;
    case "run": {
      if (a.kind === "heatpump" || m.cs) {
        const act = String(m.cs?.attributes?.hvac_action || m.cs?.state || "");
        if (/cool/.test(act)) return ctx.t("Køler");
        if (/dry/.test(act)) return ctx.t("Affugter");
        if (/fan/.test(act)) return ctx.t("Blæser");
        if (/idle/.test(act)) return ctx.t("Holder temperaturen");
      }
      return ctx.t(RUNWORD[a.kind] || "Kører", { _: "" });
    }
    default:
      if (a.kind === "fridge" || a.kind === "freezer") return m.door ? ctx.t("Døren står åben") : ctx.t(RUNWORD[a.kind], { _: "" });
      return m.st.txt;
  }
}
export const leftWords = (ctx, min) => {
  const v = Math.max(0, Math.round(min));
  return v >= 60 ? ctx.t("{h} t {m} min tilbage", { h: Math.floor(v / 60), m: v % 60 }) : ctx.t("{m} min tilbage", { m: v });
};
const kr = (ctx, v) => (v == null ? "" : ctx.t("{v} kr", { v: ctx.fmt.num(v, 2) }));
const deg = (ctx, v) => (v == null ? "" : `${v < 0 ? "−" : ""}${ctx.fmt.num(Math.abs(v), Math.abs(v) % 1 ? 1 : 0)}°`);
/* An option in words: Home Assistant's own translation first (an attribute's value via formatEntityAttributeValue, a
   state via formatEntityState), else the key without its prefixes: laundry_care_dryer_enum_type_drying_target_iron_dry
   → "Iron dry". */
export function optLabel(ctx, entity, key, attr = null) {
  const st = stOf(ctx, entity), h = ctx.hass;
  if (/_program_/.test(key)) return progWords(Cheap.progLabel(ctx, key, entity));
  const own = Cheap.optWord(ctx, key);
  if (own) return own;
  try {
    if (st && attr && typeof h.formatEntityAttributeValue === "function") {
      const v = h.formatEntityAttributeValue({ ...st, attributes: { ...st.attributes, [attr]: key } }, attr, key);
      if (v != null && v !== "" && String(v) !== String(key) && !/^[a-z0-9_.]+$/.test(String(v))) return String(v);
    } else if (st && !attr) {
      // As if the option were the state (some Home Assistant versions ignore formatEntityState's second argument).
      const v = Cheap.formatAs(ctx, st, key);
      if (v) return v;
    }
  } catch (e) {
    /* older Home Assistant */
  }
  let tail = String(key).replace(/^.*?(enum_type_|_option_)/, "");
  const tk = tkOf(ctx, entity);
  if (tk && tail.startsWith(tk + "_")) tail = tail.slice(tk.length + 1);
  else if (tail !== key) tail = tail.split("_").slice(-2).join("_");
  const w = tail.replace(/_/g, " ").trim();
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : String(key);
}
/* A programme's words without Home Connect's group words ("Beverage espresso" → "Espresso"). */
export const progWords = (label) => {
  const w = String(label || "").replace(/^(beverage|heating mode|cleaning|dishcare|laundry care)\s+/i, "");
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : String(label || "");
};

/* A tile's words for the overview and the room: { tone: run | plan | alert | idle, sub, extra, pct }. */
export function summary(ctx, a, m) {
  const fin = m.finish || (m.left != null ? new Date(Date.now() + m.left * 60000) : null);
  if (m.offline) return { tone: "alert", sub: ctx.t("Svarer ikke"), extra: seenText(ctx, m.seen), pct: null };
  if (m.mode === "error") return { tone: "alert", sub: m.st.txt, extra: m.progName, pct: null };
  if ((a.kind === "fridge" || a.kind === "freezer") && m.door) return { tone: "alert", sub: ctx.t("Døren står åben"), extra: m.temp != null ? deg(ctx, m.temp) : "", pct: null };
  if (m.x.filter) return { tone: "alert", sub: ctx.t("Skift filter"), extra: pillText(ctx, a, m), pct: null };
  if (m.mode === "run" || m.mode === "back" || m.mode === "paused") {
    const sub = m.mode === "back" ? ctx.t("Kører hjem") : m.mode === "paused" ? ctx.t("På pause") : fin ? ctx.t("Færdig {time}", { time: ctx.fmt.time(fin) }) : m.cs && m.target != null ? ctx.t("Holder {t}", { t: deg(ctx, m.target) }) : m.fanPct ? `${pillText(ctx, a, m)} · ${Math.round(m.fanPct)} %` : pillText(ctx, a, m);
    return { tone: "run", sub, extra: [m.progName, m.left != null ? leftWords(ctx, m.left) : ""].filter(Boolean).join(" · "), pct: m.progress };
  }
  if (m.mode === "planned") return { tone: "plan", sub: m.planStart ? ctx.t("Starter {time}", { time: ctx.fmt.time(m.planStart) }) : ctx.t("Starter senere"), extra: [m.progName, m.planEnd ? ctx.t("færdig {time}", { time: ctx.fmt.time(m.planEnd) }) : ""].filter(Boolean).join(" · "), pct: null };
  let sub = pillText(ctx, a, m);
  if (a.kind === "fridge" || a.kind === "freezer") sub = [m.temp != null ? deg(ctx, m.temp) : "", ctx.t("lukket")].filter(Boolean).join(" · ");
  else if ((a.kind === "vacuum" || a.kind === "mower") && m.battery != null) sub = `${pillText(ctx, a, m)} · ${Math.round(m.battery)} %`;
  else if (m.cs && m.mode !== "off" && m.target != null) sub = ctx.t("Holder {t}", { t: deg(ctx, m.target) });
  else if (a.kind === "oven" && m.temp != null) sub = `${pillText(ctx, a, m)} · ${deg(ctx, m.temp)}`;
  return { tone: "idle", sub, extra: "", pct: null };
}

/* ------------------------------------------------------------------ the hero scenes (340 × 210 stage) */
const W = 340, H = 210;
const svgOpen = `<svg class="apb-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
const moon = (x, y, bg) => `<g class="apb-moon"><circle cx="${x}" cy="${y}" r="15" fill="#F5E7B8"/><circle cx="${x + 8}" cy="${y - 6}" r="13" fill="${bg}"/></g><g fill="#fff" opacity=".7"><circle cx="${x - 40}" cy="${y + 6}" r="1.2"/><circle cx="${x - 70}" cy="${y + 30}" r="1"/><circle cx="${x + 2}" cy="${y + 52}" r="1.1"/></g>`;
const dim = (o = 0.55) => `<rect x="0" y="0" width="${W}" height="${H}" fill="#0E1326" opacity="${o}"/>`;
const steam = (xs, y, col = "#E6EEF8", cls = "apb-steam") => xs.map((x, i) => `<path class="${cls}" style="animation-delay:${(i * 1.6).toFixed(1)}s" d="M${x} ${y} q-6 -10 0 -20 q6 -10 0 -20" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round"/>`).join("");

function drumMachine(m, dry) {
  const run = m.mode === "run", planned = m.mode === "planned";
  const cx = 170, cy = 122;
  const clothes = dry
    ? `<g class="apb-tumble"><path d="M140 168 q14 -20 32 -8 q12 10 -4 20 q-18 8 -28 -12z" fill="#7FA8D9"/><path d="M174 172 q14 -14 28 -2 q4 12 -12 14 q-12 0 -16 -12z" fill="#F7F3EA"/></g><g class="apb-tumble apb-tumble2"><path d="M154 178 q12 -16 28 -6 q8 10 -8 16 q-14 4 -20 -10z" fill="#E9A23B"/><path d="M136 156 q8 -10 20 -4 q6 8 -6 12 q-10 2 -14 -8z" fill="#E4568C"/></g>`
    : `<g class="${run ? "apb-wdrum" : ""}" style="transform-origin:${cx}px ${cy}px"><circle cx="152" cy="112" r="13" fill="#E5484D" opacity=".92"/><circle cx="186" cy="134" r="15" fill="#F2B01E" opacity=".92"/><circle cx="180" cy="104" r="11" fill="#6C8CFF" opacity=".92"/><circle cx="156" cy="140" r="10" fill="#3CCB83" opacity=".88"/></g>`;
  const water = !dry && run ? `<path class="apb-water" d="M96 142 q12 -6 24 0 t24 0 t24 0 t24 0 t24 0 t24 0 v40 h-144z" fill="#5BA8F0" opacity=".5"/><g fill="#fff" opacity=".7"><circle class="apb-bubble" cx="150" cy="150" r="3"/><circle class="apb-bubble" style="animation-delay:1.1s" cx="176" cy="154" r="2.4"/><circle class="apb-bubble" style="animation-delay:2s" cx="194" cy="148" r="2"/></g>` : "";
  const warm = dry && run ? `<circle class="apb-glowp" cx="${cx}" cy="${cy}" r="56" fill="#FFB27A" opacity=".28"/>${steam([150, 190], 172, "#F4A56F", "apb-heat")}` : "";
  const ring = m.progress != null && run ? `<circle cx="${cx}" cy="${cy}" r="72" fill="none" stroke="${dry ? "#E4572E" : "#2a78d6"}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${((2 * Math.PI * 72 * m.progress) / 100).toFixed(1)} 999" transform="rotate(-90 ${cx} ${cy})"/>` : "";
  return `${svgOpen}<rect x="76" y="6" width="188" height="230" rx="20" fill="#FBFBFD" stroke="#D9DEE7" stroke-width="1.5"/><rect x="76" y="6" width="188" height="36" rx="20" fill="#F2F4F8"/><circle cx="104" cy="24" r="10" fill="#fff" stroke="#CFD5DF" stroke-width="2"/><path d="M104 17v6" stroke="#8C93A6" stroke-width="2" stroke-linecap="round"/><rect x="134" y="14" width="96" height="20" rx="6" fill="#1B1730"/><circle cx="${cx}" cy="${cy}" r="72" fill="#EEF1F5" stroke="#D3D9E2" stroke-width="2"/>${ring}<circle cx="${cx}" cy="${cy}" r="60" fill="#C9CDD3" stroke="#AEB3BA" stroke-width="4"/><clipPath id="apb-clip-${dry ? "d" : "w"}"><circle cx="${cx}" cy="${cy}" r="54"/></clipPath><g clip-path="url(#apb-clip-${dry ? "d" : "w"})"><rect x="100" y="60" width="140" height="130" fill="${dry ? "#8E96A8" : "#2C3550"}"/>${water}<g class="${run ? (dry ? "apb-ddrum" : "") : ""}" style="transform-origin:${cx}px ${cy}px"><circle cx="${cx}" cy="${cy}" r="46" fill="none" stroke="${dry ? "#B8C0CF" : "#4A5672"}" stroke-width="1.5" stroke-dasharray="1 7"/><path d="M${cx} 70 l7 14 h-14z" fill="${dry ? "#B8C0CF" : "#56627F"}"/><path d="M${cx} 70 l7 14 h-14z" fill="${dry ? "#B8C0CF" : "#56627F"}" transform="rotate(120 ${cx} ${cy})"/><path d="M${cx} 70 l7 14 h-14z" fill="${dry ? "#B8C0CF" : "#56627F"}" transform="rotate(240 ${cx} ${cy})"/></g>${clothes}${warm}</g><path d="M128 88 A54 54 0 0 1 184 70" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".45"/>${planned ? dim(0.45) + moon(300, 40, "#232B4A") : ""}</svg>`;
}

function scene(ctx, a, m) {
  const run = m.mode === "run" || m.mode === "back", planned = m.mode === "planned", k = a.kind;
  let bg = "linear-gradient(180deg,#2B2650,#1B1730)", body = "", movers = "";
  switch (k) {
    case "washer":
    case "dryer": {
      const dry = k === "dryer";
      bg = planned ? "linear-gradient(180deg,#1D2346,#2B3466)" : dry ? (m.mode === "off" ? "#F1EEEB" : "linear-gradient(180deg,#FFF3EA,#FBE3D3)") : "linear-gradient(180deg,#EAF2FB,#D7E6F6)";
      body = drumMachine(m, dry);
      // The machine's own display: the time left while it runs, the start time when planned.
      const disp = (run || m.mode === "paused") && m.left != null ? `${Math.floor(m.left / 60)}:${pad(m.left % 60)}` : planned && m.planStart ? ctx.fmt.time(m.planStart) : m.mode === "done" ? "End" : "";
      if (disp) movers = `<span class="apb-disp" style="left:134px;top:14px;width:96px;height:20px;color:${dry ? "#FFC08A" : "#7FD1FF"}">${esc(disp)}</span>`;
      break;
    }
    case "dish": {
      bg = "linear-gradient(180deg,#26314F 0%,#1A2238 100%)";
      const wash = run && (m.progress == null || m.progress < 85), drying = (run && !wash) || m.mode === "done";
      body = `${svgOpen}<defs><linearGradient id="apb-dw" x1="0" x2="1"><stop offset="0" stop-color="#3A4566"/><stop offset=".5" stop-color="#2C3656"/><stop offset="1" stop-color="#3A4566"/></linearGradient></defs><g transform="translate(36 4) scale(.75)"><rect x="40" y="18" width="278" height="232" rx="10" fill="url(#apb-dw)"/><ellipse cx="179" cy="26" rx="90" ry="8" fill="#FFF3D6" opacity="${run ? 0.5 : m.mode === "off" ? 0 : 0.15}"/>${
        wash ? `<rect class="apb-mist" x="44" y="22" width="270" height="224" rx="8" fill="#9CC8F5" opacity=".14"/>` : ""
      }<path d="M58 104 H300 M58 104 V96 M300 104 V96" stroke="#8C97B8" stroke-width="3" fill="none"/><g fill="#C9D9EE" opacity=".85"><path d="M74 62 h22 l-4 40 h-14z"/><path d="M104 62 h22 l-4 40 h-14z"/><path d="M134 62 h22 l-4 40 h-14z"/></g><g fill="#E9E4F2"><rect x="176" y="72" width="28" height="30" rx="5"/><rect x="212" y="72" width="28" height="30" rx="5"/><rect x="248" y="72" width="28" height="30" rx="5"/></g><g transform="translate(179 112) scale(1 .22)"><g class="${wash ? "apb-spin" : ""}" style="--d:2.6s"><rect x="-92" y="-6" width="184" height="12" rx="6" fill="#8C97B8"/></g></g><path d="M56 216 H302" stroke="#8C97B8" stroke-width="3"/><g fill="#F4F1FA" stroke="#C9C3DA" stroke-width="1.5"><ellipse cx="80" cy="178" rx="9" ry="34"/><ellipse cx="104" cy="178" rx="9" ry="34"/><ellipse cx="128" cy="178" rx="9" ry="34"/><ellipse cx="152" cy="178" rx="9" ry="34"/><ellipse cx="176" cy="182" rx="8" ry="30"/><ellipse cx="198" cy="182" rx="8" ry="30"/></g><rect x="226" y="166" width="56" height="44" rx="8" fill="#DCD6E8"/><g transform="translate(179 228) scale(1 .22)"><g class="${wash ? "apb-spin" : ""}" style="--d:2.2s"><rect x="-104" y="-7" width="208" height="14" rx="7" fill="#9AA6C8"/><circle r="11" fill="#7F8AAE"/></g></g>${
        wash ? [[96, 224, -6, 0], [140, 224, 4, 0.4], [214, 224, -4, 0.8], [262, 224, 6, 1.1], [120, 114, -5, 0.2], [240, 114, 5, 0.9]].map(([x, y, dx, d]) => `<circle class="apb-drop" cx="${x}" cy="${y}" r="2.2" fill="#9CC8F5" style="--dx:${dx}px;animation-delay:${d}s"/>`).join("") : ""
      }${drying ? steam([110, 190, 260], 60) : ""}${m.mode === "off" ? `<rect x="40" y="18" width="278" height="232" rx="10" fill="#0E1326" opacity=".6"/>` : ""}</g>${planned ? dim(0.5) + `<path class="apb-moon" d="M190 92 a26 26 0 1 1 -22 -40 a20 20 0 0 0 22 40z" fill="#F7E7B0"/>` : ""}</svg>`;
      break;
    }
    case "oven": {
      bg = "radial-gradient(110% 90% at 50% 100%,#3A2A3E 0%,#1B1730 70%)";
      const hot = run;
      body = `${svgOpen}<rect x="56" y="10" width="228" height="196" rx="14" fill="#1C1E24"/><rect x="56" y="10" width="228" height="30" rx="14" fill="#26292F"/><rect x="132" y="16" width="76" height="18" rx="5" fill="#0D0F13"/><circle cx="84" cy="25" r="7" fill="#3A3E47"/><circle cx="256" cy="25" r="7" fill="#3A3E47"/><rect x="76" y="52" width="188" height="122" rx="12" fill="#0D0F13"/>${
        hot ? `<rect class="apb-glowp" x="76" y="52" width="188" height="122" rx="12" fill="#FF8A2B" opacity=".45"/>` : ""
      }<circle cx="170" cy="100" r="24" fill="none" stroke="#3A3E47" stroke-width="2"/><g class="${hot ? "apb-spin" : ""}" style="--d:1.6s">${[0, 90, 180, 270].map((r) => `<path d="M170 100 q12 -6 18 -20 q-12 0 -18 20z" fill="#5B5F68" transform="rotate(${r} 170 100)"/>`).join("")}</g><path d="M90 140 H250" stroke="#5B5F68" stroke-width="2"/><path d="M128 140 q0 -16 42 -16 q42 0 42 16z" fill="#8A4B2A"/><rect x="124" y="138" width="92" height="6" rx="3" fill="#6B3A22"/>${
        hot ? `<path d="M90 166 H250" stroke="#FF5A1F" stroke-width="3" class="apb-glowp"/>${steam([140, 200], 120, "#FFB35C", "apb-heat")}` : ""
      }<rect x="76" y="186" width="188" height="6" rx="3" fill="#4A4E57"/></svg>`;
      const t = m.temp;
      if (t != null) movers = `<span class="apb-disp" style="left:132px;top:16px;width:76px;height:18px;color:${hot ? "#FFB35C" : "#8A8F99"}">${esc(deg(ctx, t))}</span>`;
      break;
    }
    case "hob": {
      bg = "#2A2638";
      body = `${svgOpen}<rect x="22" y="18" width="296" height="176" rx="16" fill="#16181D"/>${[[96, 74, 38], [244, 74, 32], [96, 146, 32], [244, 146, 38]]
        .map(([cx, cy, r], i) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${run && i === 0 ? "rgba(255,70,40,.28)" : "none"}" stroke="${run && i === 0 ? "#FF5A3C" : "#3A3E47"}" stroke-width="${run && i === 0 ? 3 : 1.6}" class="${run && i === 0 ? "apb-glowp" : ""}"/>`)
        .join("")}${
        run ? `<circle cx="96" cy="74" r="30" fill="#8E96A3" stroke="#C9CFD8" stroke-width="3"/><circle cx="96" cy="74" r="24" fill="#5E86B5"/><g fill="#D6E6F7">${[[86, 70, 0], [102, 80, 0.7], [96, 64, 1.4], [108, 68, 2.1]].map(([x, y, d]) => `<circle class="apb-boil" cx="${x}" cy="${y}" r="2.6" style="animation-delay:${d}s"/>`).join("")}</g>${steam([84, 108], 40)}` : ""
      }<rect x="146" y="176" width="48" height="6" rx="3" fill="#2A2D34"/></svg>`;
      break;
    }
    case "hood": {
      bg = "linear-gradient(180deg,#2B2440,#3B2F48)";
      const on = (m.fanPct || 0) > 0;
      const dur = on ? Math.max(1.6, 4.2 - (m.fanPct / 100) * 2.6).toFixed(1) : 0;
      body = `${svgOpen}<rect x="150" y="0" width="40" height="54" fill="#DEDBD4"/><rect x="150" y="0" width="6" height="54" fill="#CFCBC3"/><path d="M84 54 H256 L298 96 H42 Z" fill="#EDEBE6" stroke="#D6D2CA" stroke-width="2" stroke-linejoin="round"/><rect x="42" y="96" width="256" height="8" rx="3" fill="#CFCBC3"/>${
        m.lightOn ? `<path d="M70 104 H270 L310 196 H30 Z" fill="#FFE7B0" opacity=".16"/><rect x="90" y="104" width="160" height="3" fill="#FFE7B0"/>` : ""
      }<rect x="30" y="184" width="280" height="10" rx="3" fill="#1C1E24"/><path d="M130 184 v-22 h80 v22" fill="#8E96A3"/><rect x="126" y="158" width="88" height="6" rx="3" fill="#C9CFD8"/>${
        on ? [0, 1, 2, 3, 4].map((i) => `<circle class="apb-suck" cx="${150 + (i % 3) * 20}" cy="150" r="${5 + (i % 2) * 2}" fill="#E6EEF8" style="--d:${dur}s;animation-delay:${(i * dur) / 5}s"/>`).join("") : ""
      }<g class="${on ? "apb-spin" : ""}" style="--d:${on ? (dur / 2).toFixed(1) : 2}s"><circle cx="170" cy="30" r="12" fill="#C9C5BD"/><path d="M170 30 l0 -10 M170 30 l9 5 M170 30 l-9 5" stroke="#8E8A82" stroke-width="3" stroke-linecap="round"/></g></svg>`;
      break;
    }
    case "coffee": {
      bg = "radial-gradient(110% 90% at 50% 100%,#5A3424 0%,#2A1A14 72%)";
      const ready = ["ready", "on", "run", "prep"].includes(m.mode);
      body = `${svgOpen}<rect x="92" y="8" width="156" height="200" rx="12" fill="#1C1E24"/><rect x="106" y="20" width="128" height="24" rx="6" fill="#2A2D34"/><circle cx="222" cy="32" r="3.5" fill="${ready ? "#3CCB83" : "#555B66"}" class="${ready && !run ? "apb-breathe" : ""}"/><rect x="118" y="56" width="104" height="140" rx="8" fill="#101216"/><rect x="156" y="56" width="28" height="18" rx="4" fill="#5B5F68"/>${
        run ? `<rect class="apb-pour" x="167.5" y="74" width="5" height="88" rx="2" fill="#6B3E1F"/>` : ""
      }<clipPath id="apb-cup"><path d="M146 150 h48 l-5 38 h-38z"/></clipPath><path d="M146 150 h48 l-5 38 h-38z" fill="#F4F1EC"/>${
        run ? `<g clip-path="url(#apb-cup)"><rect class="apb-fill" x="146" y="150" width="48" height="38" fill="#6B3E1F"/><rect class="apb-fill" x="146" y="150" width="48" height="5" fill="#C9955E"/></g>${steam([160, 180], 146, "#F4EDE4")}` : ""
      }<path d="M194 156 q12 3 0 16" stroke="#F4F1EC" stroke-width="4" fill="none"/><rect x="128" y="188" width="84" height="6" rx="2" fill="#3A3E47"/></svg>`;
      break;
    }
    case "fridge":
    case "freezer": {
      const fz = k === "freezer";
      bg = fz ? "linear-gradient(170deg,#24415F 0%,#16283D 100%)" : "linear-gradient(160deg,#EEF5FC 0%,#D3E4F5 100%)";
      const open = m.door;
      body = `${svgOpen}${
        open
          ? `<rect x="118" y="8" width="112" height="200" rx="6" fill="#FFF6D6"/><g stroke="#E5DCC0" stroke-width="3"><path d="M124 64 H224 M124 112 H224 M124 160 H224"/></g><g fill="${fz ? "#BFD9F2" : "#BFE6D2"}"><rect x="134" y="40" width="26" height="22" rx="4"/><rect x="176" y="88" width="34" height="22" rx="4"/><circle cx="150" cy="144" r="12"/></g><path d="M118 8 L72 22 V196 L118 208 Z" fill="#F7F8FA" stroke="#D9DEE7" stroke-width="1.5"/><rect class="apb-alarm" x="118" y="8" width="112" height="200" rx="6" fill="#FFE9A8" opacity=".35"/>`
          : `<rect x="110" y="8" width="120" height="200" rx="8" fill="${fz ? "#E9EEF4" : "#F7F8FA"}" stroke="#D9DEE7" stroke-width="1.5"/><rect x="210" y="70" width="5" height="60" rx="2.5" fill="#B9B4AC"/>${fz ? `<path d="M110 92 H230 M110 150 H230" stroke="#D3DAE4" stroke-width="2"/>` : ""}`
      }<rect x="124" y="20" width="56" height="24" rx="6" fill="#1D2027"/>${
        fz
          ? [[70, 60], [270, 46], [290, 150], [52, 170], [250, 190]].map(([x, y], i) => `<path class="apb-twinkle" style="animation-delay:${i * 0.9}s" d="M${x} ${y - 7} V${y + 7} M${x - 7} ${y} H${x + 7} M${x - 5} ${y - 5} L${x + 5} ${y + 5} M${x - 5} ${y + 5} L${x + 5} ${y - 5}" stroke="#CFE6FF" stroke-width="1.6" stroke-linecap="round"/>`).join("")
          : `<g stroke="#A9CBEA" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".7">${[0, 1, 2].map((i) => `<path class="apb-cold" style="animation-delay:${i * 2}s" d="M${130 + i * 30} 198 q6 -10 0 -20 q-6 -10 0 -20"/>`).join("")}</g>`
      }</svg>`;
      const t = m.temp;
      if (t != null) movers = `<span class="apb-disp" style="left:124px;top:20px;width:56px;height:24px;color:${fz ? "#7FC4FF" : "#7FE0B0"}">${esc(deg(ctx, t))}</span>`;
      break;
    }
    case "vacuum": {
      bg = "#EFE4D5";
      // The living room from above: the robot cleans the edge, then calm parallel lanes, and reverses into its base.
      body = `${svgOpen}<rect x="8" y="10" width="300" height="192" rx="8" fill="#E3CDAE"/><path d="M8 42 H308 M8 74 H308 M8 106 H308 M8 138 H308 M8 170 H308" stroke="#D2B994" stroke-width="1"/><ellipse cx="140" cy="112" rx="78" ry="44" fill="#D8C6E8" opacity=".75"/><rect x="40" y="14" width="140" height="22" rx="8" fill="#9C8B7A"/><rect x="104" y="96" width="70" height="34" rx="6" fill="#B79C7D" opacity=".9"/><path class="${run ? "apb-lanes" : ""}" d="${VAC_PATH}" pathLength="1" fill="none" stroke="#F3E6D2" stroke-width="16" stroke-linecap="round" stroke-linejoin="round" opacity="${run ? 0.55 : 0}"/><rect x="312" y="92" width="22" height="52" rx="6" fill="#2A2731"/><circle class="${m.mode === "dock" ? "apb-breathe" : ""}" cx="323" cy="104" r="3" fill="${m.mode === "dock" ? "#3CCB83" : "#5C5970"}"/></svg>`;
      const where = run && m.mode !== "back" ? "apb-clean" : m.mode === "back" ? "apb-home" : m.mode === "paused" ? "apb-clean apb-hold" : "apb-docked";
      movers = `<i class="apb-bot ${where}" style="offset-path:path('${m.mode === "back" ? VAC_HOME : VAC_PATH}')">${BOT}</i>`;
      break;
    }
    case "mower": {
      bg = "#A9C99A";
      body = `${svgOpen}<rect x="6" y="8" width="328" height="196" rx="14" fill="#5DAA4F"/>${Array.from({ length: 8 }, (_, i) => `<rect x="${44 + i * 36}" y="8" width="18" height="196" fill="#6BB85C" opacity=".6"/>`).join("")}<circle cx="290" cy="50" r="26" fill="#3F7E39"/><circle cx="282" cy="42" r="12" fill="#4C9444"/><path d="M40 182 V30 H300" stroke="#F2E7A6" stroke-width="1.5" stroke-dasharray="4 6" fill="none" opacity=".7"/><path d="M14 168 l22 -14 22 14 v26 h-44z" fill="#5E6B5B"/><circle class="${m.mode === "dock" ? "apb-breathe" : ""}" cx="36" cy="176" r="3" fill="${m.mode === "dock" ? "#3CCB83" : "#7C8290"}"/></svg>`;
      const where = run && m.mode !== "back" ? "apb-mow" : m.mode === "back" ? "apb-mhome" : m.mode === "paused" ? "apb-mow apb-hold" : "apb-mdock";
      movers = `<i class="apb-mower ${where}" style="offset-path:path('${m.mode === "back" ? MOW_HOME : MOW_PATH}')">${MOWER}</i>`;
      break;
    }
    case "vent": {
      bg = "radial-gradient(120% 100% at 50% 50%,#263257 0%,#1B1730 75%)";
      const sp = run ? Math.max(1.4, 4.2 - ((m.fanPct ?? 40) / 100) * 2.8).toFixed(1) : 0;
      const flow = (d, col, rev) => `<path d="${d}" stroke="${col}" stroke-width="10" stroke-linecap="round" fill="none" opacity=".35"/><path class="${run ? "apb-flow" : ""}" style="--d:${sp}s${rev ? ";animation-direction:reverse" : ""}" d="${d}" stroke="${col}" stroke-width="4" stroke-linecap="round" stroke-dasharray="6 14" fill="none"/>`;
      body = `${svgOpen}${flow("M12 58 H118", "#5BA8E6")}${flow("M222 58 H328", "#F7B267")}${flow("M328 152 H222", "#F59E0B")}${flow("M118 152 H12", "#8C97B8")}<rect x="118" y="30" width="104" height="150" rx="12" fill="#ECE9F4"/><path d="M170 50 L206 105 L170 160 L134 105 Z" fill="#D8D5E4" stroke="#B9B5CC"/><g stroke="#B9B5CC" stroke-width="1">${[0, 1, 2, 3, 4].map((i) => `<path d="M${146 + i * 6} ${86 + i * 0} L${194 - i * 0} ${124 - i * 0}"/>`).join("")}</g>${flow("M134 105 Q170 70 206 58", "#5BA8E6")}${flow("M206 152 Q170 140 134 105", "#F59E0B")}${[[140, 58], [200, 152]]
        .map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="13" fill="#D8D5E4"/><g class="${run ? "apb-spin" : ""}" style="--d:${(sp / 2 || 1).toFixed(1)}s">${[0, 90, 180, 270].map((r) => `<path d="M${cx} ${cy} q8 -9 2 -12 q-5 3 -2 12" fill="#8E95A3" transform="rotate(${r} ${cx} ${cy})"/>`).join("")}</g>`)
        .join("")}</svg>`;
      movers = ventLabels(ctx, m);
      break;
    }
    case "heatpump": {
      bg = "linear-gradient(180deg,#FFF5EE 0%,#FCE9DD 64%,#E4EEF8 64%)";
      const act = String(m.cs?.attributes?.hvac_action || m.cs?.state || "");
      const cool = /cool/.test(act), col = cool ? "#5BA8E6" : "#F59E0B";
      const blowing = run && !/idle|off/.test(act);
      body = `${svgOpen}<rect x="50" y="26" width="240" height="70" rx="18" fill="#FBFBFA" stroke="#E2DED7" stroke-width="2"/><path d="M70 44 H220" stroke="#ECE8E1" stroke-width="3" stroke-linecap="round"/><circle cx="270" cy="42" r="3.4" fill="${run ? "#3CCB83" : "#B9B4AC"}"/><rect x="62" y="80" width="216" height="10" rx="5" fill="#2A2D34"/><g class="${run ? "apb-vane" : ""}" style="transform-origin:66px 86px"><rect x="64" y="84" width="212" height="7" rx="3.5" fill="#CFCBC3"/></g>${
        blowing ? [0, 1, 2].map((i) => `<path class="apb-warm" style="animation-delay:${i * 1.6}s" d="M${90 + i * 70} 112 q10 -7 20 0 t20 0 t20 0" stroke="${col}" stroke-width="4" fill="none" stroke-linecap="round"/>`).join("") : ""
      }</svg>`;
      break;
    }
    default:
      bg = "linear-gradient(180deg,#ECE8FA,#F6F4FB)";
      body = `${svgOpen}<circle cx="170" cy="105" r="62" fill="#fff"/>${run ? `<circle class="apb-ping" cx="170" cy="105" r="62" fill="none" stroke="#6250D6" stroke-width="3"/>` : ""}<g transform="translate(134 69) scale(3)" fill="none" stroke="#6250D6" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4"/></g></svg>`;
  }
  return { bg, body, movers };
}

/* The robot's day: out of the base, along the wall, then calm lanes (U-turns of 12 px radius), and back in (reversing). */
const VAC_PATH = "M322 118 L290 118 Q266 118 266 100 L266 34 Q266 24 256 24 L44 24 A12 12 0 0 0 44 48 L236 48 A12 12 0 0 1 236 72 L44 72 A12 12 0 0 0 44 96 L236 96 A12 12 0 0 1 236 120 L44 120 A12 12 0 0 0 44 144 L236 144 A12 12 0 0 1 236 168 L44 168 A12 12 0 0 0 44 192 L250 192 Q290 192 290 150 Q290 118 322 118";
const VAC_HOME = "M150 132 L250 132 Q290 132 300 122 Q306 118 322 118";
const BOT = `<svg viewBox="0 0 30 30" width="30" height="30" aria-hidden="true"><circle cx="15" cy="15" r="14" fill="#34373F"/><circle cx="15" cy="15" r="8.5" fill="#4A4E57"/><circle cx="25" cy="15" r="2.2" fill="#7FD1FF"/><path d="M27 8 l3 -2 M27 22 l3 2" stroke="#9AA3AE" stroke-width="1.6" stroke-linecap="round"/></svg>`;
const MOW_PATH = "M36 176 L36 150 Q36 138 50 138 L300 138 A10 10 0 0 0 300 118 L60 118 A10 10 0 0 1 60 98 L300 98 A10 10 0 0 0 300 78 L60 78 A10 10 0 0 1 60 58 L250 58 Q270 58 270 80 L270 186 Q270 196 250 196 L60 196 Q36 196 36 176";
const MOW_HOME = "M200 98 L60 98 Q40 98 40 120 L40 150 Q40 168 36 176";
const MOWER = `<svg viewBox="0 0 34 26" width="34" height="26" aria-hidden="true"><rect x="1" y="2" width="32" height="22" rx="7" fill="#3E4A3C"/><rect x="5" y="5" width="24" height="16" rx="6" fill="#E3E6E0"/><rect x="12" y="8" width="11" height="10" rx="3" fill="#F28C1B"/></svg>`;

/* Ventilation: the four air streams named, with the device's own temperatures where it has sensors for them. */
function ventLabels(ctx, m) {
  const find = (re) => m.sibs.find((id) => domOf(id) === "sensor" && stOf(ctx, id)?.attributes?.device_class === "temperature" && re.test(`${id} ${tkOf(ctx, id)} ${ctx.name(id)}`.toLowerCase()));
  const L = [
    [/outdoor|outside|ude|fresh/, "Udeluft", 12, 32],
    [/supply|indblæs|indblaes|tilluft/, "Indblæsning", 232, 32],
    [/extract|udsug|return|fraluft/, "Udsugning", 232, 166],
    [/exhaust|afkast/, "Afkast", 12, 166],
  ];
  return L.map(([re, name, x, y]) => {
    const id = find(re), v = id ? num(stOf(ctx, id)?.state) : null;
    return `<span class="apb-lbl" style="left:${x}px;top:${y}px">${esc(ctx.t(name))}${v != null ? ` <b>${esc(deg(ctx, v))}</b>` : ""}</span>`;
  }).join("");
}

/* The hero: the scene, the state pill, a chip (programme, target) and the time/progress bar. */
export function heroHtml(ctx, a, m, { card = false } = {}) {
  const sc = scene(ctx, a, m);
  const still = !(m.mode === "run" || m.mode === "back") || m.offline;
  const DOT = { prep: "#7FC4FF", run: "#5BA8E6", back: "#5BA8E6", planned: "#B9A8FF", paused: "#F59E0B", done: "#2FB57A", ready: "#2FB57A", dock: "#2FB57A", on: "#2FB57A", off: "#8C87A3", idle: "#8C87A3", error: "#E5484D", offline: "#F59E0B" };
  let chip = "";
  if (m.progName && ["run", "planned", "paused", "ready", "done"].includes(m.mode)) chip = m.progName;
  else if (m.target != null && m.mode !== "off") chip = ctx.t("Mål {t}", { t: deg(ctx, m.target) });
  else if (m.fanPct != null && m.fanPct > 0 && ["hood", "vent"].includes(a.kind)) chip = `${Math.round(m.fanPct)} %`;
  let l = "", r = "", pct = null;
  if (m.offline) l = seenText(ctx, m.seen);
  else if (m.mode === "planned") {
    l = m.planStart ? ctx.t("Starter {time}", { time: ctx.fmt.time(m.planStart) }) : ctx.t("Starter senere");
    r = m.planEnd ? ctx.t("færdig {time}", { time: ctx.fmt.time(m.planEnd) }) : "";
  } else if (m.running || m.mode === "paused") {
    if (m.left != null) l = leftWords(ctx, m.left);
    const f = m.finish || (m.left != null ? new Date(Date.now() + m.left * 60000) : null);
    if (f) r = ctx.t("færdig {time}", { time: ctx.fmt.time(f) });
    pct = m.progress;
  } else if (m.mode === "done") l = ctx.t("Færdig – tøm den gerne");
  if ((a.kind === "vacuum" || a.kind === "mower") && m.battery != null) r = r || ctx.t("Batteri {n} %", { n: Math.round(m.battery) });
  if (m.cs && m.temp != null && !m.offline && !l) l = ctx.t("Nu {t}", { t: deg(ctx, m.temp) });
  const bottom = l || r || pct != null;
  return `<div class="apb-hero${card ? " apb-card" : ""}${m.offline ? " apb-off" : ""}${still ? " apb-still" : ""}" style="background:${sc.bg}"><div class="apb-stage">${sc.body}${sc.movers}</div>
    <span class="apb-pill" style="--dot:${DOT[m.mode] || "#8C87A3"}"><i></i>${esc(pillText(ctx, a, m))}</span>${chip ? `<span class="apb-chip">${esc(chip)}</span>` : ""}
    ${bottom ? `<div class="apb-bar"><div><span>${esc(l)}</span><span>${esc(r)}</span></div>${pct != null ? `<span class="apb-track"><i style="width:${Math.max(2, pct)}%"></i></span>` : ""}</div>` : ""}</div>`;
}

/* ------------------------------------------------------------------ controls */
/* Stop only when there is a programme the machine lets go of: not while it gets ready (no active programme), never a
   coffee machine's drink (Home Connect answers WrongProgramState), and not again after the machine refused (0.32.1). */
function canStop(ctx, a, m) {
  const E = m.E;
  if (!E.stop || a.kind === "coffee" || AP.noAbort(E.stop)) return false;
  if (E.active && BAD.has(String(stOf(ctx, E.active)?.state ?? "unknown")) && m.mode !== "planned") return false;
  return true;
}
const I = { play: "play", pause: "pause", stop: "x", home: "home", find: "speaker", power: "power", moon: "moon", bolt: "bolt" };
const B = (t, icon, o = {}) => ({ t, icon, ...o });
/* The main controls, from the appliance's real entities. Each is { t, icon, act, d, s, e, x, main, off, aria }. */
export function primaryButtons(ctx, a, m) {
  const out = [], s = m.s, at = s?.attributes || {}, E = m.E, run = m.running;
  const sf = at.supported_features;
  const has = (bit) => sf == null || (sf & bit) === bit;
  if (m.dom === "vacuum") {
    if (run && m.mode !== "back" && has(4)) out.push(B(ctx.t("{_}Pause", { _: "" }), I.pause, { act: "apb-call", d: "vacuum", s: "pause", e: a.entity, main: true }));
    else if (!run || m.mode === "back") out.push(B(m.mode === "paused" ? ctx.t("Fortsæt") : ctx.t("Start"), I.play, { act: "apb-call", d: "vacuum", s: "start", e: a.entity, main: true }));
    if (has(16)) out.push(B(ctx.t("Hjem"), I.home, { act: "apb-call", d: "vacuum", s: "return_to_base", e: a.entity, off: m.mode === "dock" || m.mode === "back" }));
    if (sf != null && has(512)) out.push(B(ctx.t("Find"), I.find, { act: "apb-call", d: "vacuum", s: "locate", e: a.entity }));
    return out;
  }
  if (m.dom === "lawn_mower") {
    if (run && m.mode !== "back" && has(2)) out.push(B(ctx.t("{_}Pause", { _: "" }), I.pause, { act: "apb-call", d: "lawn_mower", s: "pause", e: a.entity, main: true }));
    else if (has(1)) out.push(B(m.mode === "paused" ? ctx.t("Fortsæt") : ctx.t("Klip"), I.play, { act: "apb-call", d: "lawn_mower", s: "start_mowing", e: a.entity, main: true }));
    if (has(4)) out.push(B(ctx.t("Hjem"), I.home, { act: "apb-call", d: "lawn_mower", s: "dock", e: a.entity, off: m.mode === "dock" || m.mode === "back" }));
    return out;
  }
  const press = (id, t, icon, main) => B(t, icon, { act: "apb-call", d: "button", s: "press", e: id, main });
  const stop = canStop(ctx, a, m) ? E.stop : null;
  if (m.mode === "planned") out.push(B(ctx.t("Fortryd planen"), "undo", { act: "apb-cancel", main: true }));
  else if (m.mode === "run") {
    if (E.pause) out.push(press(E.pause, ctx.t("{_}Pause", { _: "" }), I.pause, true));
    if (stop) out.push(press(stop, ctx.t("Stop"), I.stop, !E.pause));
  } else if (m.mode === "paused") {
    if (E.resume) out.push(press(E.resume, ctx.t("Fortsæt"), I.play, true));
    if (stop) out.push(press(stop, ctx.t("Stop"), I.stop, !E.resume));
  } else if (LAUNDRY.includes(a.kind) && m.cap.mode === "hc" && !m.offline) {
    out.push(B(ctx.t("Start nu"), I.play, { act: "apb-start", main: true, off: m.cap.remote === false || !m.progKey, aria: m.cap.remote === false ? ctx.t("Tryk Fjernstart på maskinen først") : "" }));
  }
  // The power: Home Connect's power switch, or the appliance's own switch/fan/climate.
  const power = E.power || (["switch", "input_boolean"].includes(m.dom) ? a.entity : null);
  if (power && !run && m.mode !== "planned") {
    const on = stOf(ctx, power)?.state === "on";
    out.push(B(on ? ctx.t("Sluk") : ctx.t("{_}Tænd", { _: "" }), I.power, { act: "apb-call", d: "homeassistant", s: on ? "turn_off" : "turn_on", e: power, main: !out.length }));
  }
  if (m.fan && !out.length) {
    const on = m.fs?.state === "on";
    out.push(B(on ? ctx.t("Sluk") : ctx.t("{_}Tænd", { _: "" }), I.power, { act: "apb-call", d: "fan", s: on ? "turn_off" : "turn_on", e: m.fan, main: true }));
  }
  if (m.climate && !out.length) {
    const on = m.cs?.state !== "off";
    out.push(B(on ? ctx.t("Sluk") : ctx.t("{_}Tænd", { _: "" }), I.power, { act: "apb-call", d: "climate", s: on ? "turn_off" : "turn_on", e: m.climate, main: true }));
  }
  if (m.dom === "button" && !out.length) out.push(B(ctx.t("Start"), I.play, { act: "apb-call", d: "button", s: "press", e: a.entity, main: true }));
  return out.slice(0, 3);
}
export function buttonsHtml(ctx, list, { offline = false, cls = "" } = {}) {
  if (!list.length) return "";
  const cols = list.length === 1 ? "1fr" : list.length === 2 ? "1.4fr 1fr" : "1.25fr 1fr 1fr";
  return `<div class="apb-ctl ${cls}" style="grid-template-columns:${cols}">${list
    .map((b) => {
      const off = offline || b.off;
      return `<button class="apb-b${b.main ? " main" : ""}" data-act="${esc(b.act)}" data-d="${esc(b.d || "")}" data-s="${esc(b.s || "")}" data-e="${esc(b.e || "")}"${b.x ? ` data-x="${esc(JSON.stringify(b.x))}"` : ""}${off ? " disabled" : ""}${b.aria ? ` aria-label="${esc(b.aria)}" title="${esc(b.aria)}"` : ""}>${svg(b.icon)}<span>${esc(b.t)}</span></button>`;
    })
    .join("")}</div>`;
}

/* ------------------------------------------------------------------ settings */
const chips = (ctx, label, list, { locked = false, note = "" } = {}) =>
  list.length
    ? `<div class="apb-set"><b>${esc(label)}</b><div class="apb-chips${list.some((c) => c.sub) ? " big" : ""}">${list
        .map((c) => `<button class="apb-c${c.on ? " on" : ""}" aria-pressed="${!!c.on}" data-act="${c.act || "apb-call"}" data-d="${esc(c.d || "")}" data-s="${esc(c.s || "")}" data-e="${esc(c.e || "")}" data-x="${esc(JSON.stringify(c.x || {}))}"${locked && !c.on ? " disabled" : ""}${locked ? ` aria-disabled="true"` : ""}><b>${esc(c.t)}</b>${c.sub ? `<small>${esc(c.sub)}</small>` : ""}</button>`)
        .join("")}</div>${note ? `<small class="apb-note">${esc(note)}</small>` : ""}</div>`
    : "";
const stepper = (ctx, label, { v, min, max, step, unit, d, s, e, key }) => {
  const st = step || 1, dec = st < 1 ? 1 : 0;
  const clamp = (x) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, Math.round(x / st) * st));
  const show = v == null ? "–" : `${ctx.fmt.num(v, v % 1 ? dec : 0)}${unit ? (unit === "°C" || unit === "°" ? "°" : " " + unit) : ""}`;
  const b = (to, sign) => `<button class="apb-st" data-act="apb-num" data-d="${d}" data-s="${s}" data-e="${esc(e)}" data-k="${key}" data-v="${to}" aria-label="${esc(sign === "-" ? ctx.t("Ned") : ctx.t("Op"))}"${v == null || to === v ? " disabled" : ""}>${svg(sign === "-" ? "down" : "up")}</button>`;
  return `<div class="apb-set apb-row"><b>${esc(label)}</b><div class="apb-step">${b(clamp((v ?? 0) - st), "-")}<span class="num">${esc(show)}</span>${b(clamp((v ?? 0) + st), "+")}</div></div>`;
};
const toggle = (ctx, label, id, on, d = "homeassistant") =>
  `<div class="apb-set apb-row"><b>${esc(label)}</b><button class="apb-tg${on ? " on" : ""}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" data-act="apb-call" data-d="${d}" data-s="${on ? "turn_off" : "turn_on"}" data-e="${esc(id)}"><i></i></button></div>`;

function settingsHtml(ctx, a, m) {
  const out = [], E = m.E, used = new Set(Object.entries(E).filter(([k, v]) => v && k !== "plug" && k !== "own").map(([, v]) => v));
  const locked = m.running || m.mode === "planned" || m.mode === "paused";
  // Programmes (Home Connect's selected programme): chips with the length and energy ("ca." until the family edits them).
  const sel = E.selected;
  if (sel && m.cap.programs?.length && stOf(ctx, sel)?.state !== "unavailable" && !m.offline) {
    const list = m.cap.programs.slice();
    const cur = m.progKey && list.find((p) => p.key === m.progKey);
    const first = (cur ? [cur] : []).concat(list.filter((p) => p !== cur)).filter((p) => p.label).slice(0, 6);
    const info = (key) => {
      const p = Cheap.progInfo(a, key);
      const h = Math.floor(p.min / 60), mm = p.min % 60;
      // Lengths and energy only where they mean something (a coffee is not "ca. 2 min").
      if (!LAUNDRY.includes(a.kind) && a.kind !== "oven") return "";
      return `${p.est ? ctx.t("ca.") + " " : ""}${h ? `${h}:${pad(mm)}` : ctx.t("{m} min", { m: mm })} · ${ctx.fmt.num(p.kwh, 2)} kWh`;
    };
    const more = list.length > first.length ? `<label class="apb-more"><span>${esc(ctx.t("Flere programmer"))}</span><select data-in="apb-sel" data-e="${esc(sel)}"${locked ? " disabled" : ""}><option value="">…</option>${list.filter((p) => !first.includes(p)).map((p) => `<option value="${esc(p.key)}">${esc(progWords(p.label))}</option>`).join("")}</select></label>` : "";
    out.push(chips(ctx, ctx.t("Program"), first.map((p) => ({ t: progWords(p.label), sub: info(p.key), on: p.key === m.progKey, d: "select", s: "select_option", e: sel, x: { option: p.key } })), { locked, note: locked ? (m.mode === "planned" ? ctx.t("Fortryd planen for at skifte program.") : ctx.t("Programmet kan ikke skiftes, mens den kører.")) : "" }) + more);
  }
  // Climate: modes and the target.
  if (m.climate && m.cs) {
    const at = m.cs.attributes || {};
    const W = { off: "Slukket", heat: "Varme", cool: "Køl", auto: "Auto", heat_cool: "Auto", dry: "Affugt", fan_only: "Blæser" };
    const modes = (at.hvac_modes || []).filter((x) => x !== "off");
    if (modes.length > 1) out.push(chips(ctx, ctx.t("Tilstand"), modes.slice(0, 6).map((h) => ({ t: ctx.t(W[h] || h), on: m.cs.state === h, d: "climate", s: "set_hvac_mode", e: m.climate, x: { hvac_mode: h } }))));
    if (at.temperature != null) out.push(stepper(ctx, ctx.t("Ønsket temperatur"), { v: num(at.temperature), min: num(at.min_temp), max: num(at.max_temp), step: num(at.target_temp_step) || 0.5, unit: "°", d: "climate", s: "set_temperature", e: m.climate, key: "temperature" }));
    for (const [list, cur, svc, key, label] of [[at.fan_modes, at.fan_mode, "set_fan_mode", "fan_mode", "Blæser"], [at.swing_modes, at.swing_mode, "set_swing_mode", "swing_mode", "Lameller"], [at.preset_modes, at.preset_mode, "set_preset_mode", "preset_mode", "Forvalg"]])
      if (Array.isArray(list) && list.length > 1 && list.length <= 6) out.push(chips(ctx, ctx.t(label), list.map((v) => ({ t: optLabel(ctx, m.climate, v, key), on: v === cur, d: "climate", s: svc, e: m.climate, x: { [key]: v } }))));
    used.add(m.climate);
  }
  // A fan (cooker hood, ventilation): its speed steps and presets.
  if (m.fan && m.fs) {
    const at = m.fs.attributes || {};
    const step = num(at.percentage_step) || 0;
    const n = step ? Math.round(100 / step) : 0;
    if (n >= 2 && n <= 6) {
      const cur = m.fs.state === "on" ? Math.round((num(at.percentage) || 0) / step) : 0;
      out.push(chips(ctx, ctx.t("Styrke"), Array.from({ length: n }, (_, i) => ({ t: String(i + 1), on: cur === i + 1, d: "fan", s: "set_percentage", e: m.fan, x: { percentage: Math.round((i + 1) * step) } }))));
    } else if (at.percentage != null) out.push(stepper(ctx, ctx.t("Styrke"), { v: num(at.percentage), min: 0, max: 100, step: 10, unit: "%", d: "fan", s: "set_percentage", e: m.fan, key: "percentage" }));
    if (Array.isArray(at.preset_modes) && at.preset_modes.length && at.preset_modes.length <= 6) out.push(chips(ctx, ctx.t("Forvalg"), at.preset_modes.map((p) => ({ t: optLabel(ctx, m.fan, p, "preset_mode"), on: at.preset_mode === p, d: "fan", s: "set_preset_mode", e: m.fan, x: { preset_mode: p } }))));
    used.add(m.fan);
  }
  // A vacuum's suction levels, when it has them.
  const fl = m.dom === "vacuum" ? m.s?.attributes?.fan_speed_list : null;
  if (Array.isArray(fl) && fl.length > 1 && fl.length <= 6) out.push(chips(ctx, ctx.t("Sugestyrke"), fl.map((f) => ({ t: optLabel(ctx, a.entity, f, "fan_speed"), on: m.s.attributes.fan_speed === f, d: "vacuum", s: "set_fan_speed", e: a.entity, x: { fan_speed: f } }))));
  // The device's own settings: selects, switches, lights and numbers that are not diagnostic.
  let n = 0;
  for (const id of m.sibs) {
    if (n >= 8 || used.has(id) || id === m.E.power) continue;
    const d = domOf(id), s = stOf(ctx, id), c = catOf(ctx, id), tk = tkOf(ctx, id);
    // Settings that don't answer right now are left out (0.32.1: "Bean amount: Unavailable").
    if (!s || c === "diagnostic" || BAD.has(String(s.state))) continue;
    if (/(^|_)(start_in|finish_in|active_program|selected_program|program_progress|remote_start)/.test(`${tk} ${id}`)) continue;
    const label = AP.entLabel(ctx, id, a);
    if (d === "select" || d === "input_select") {
      const opts = s.attributes.options || [];
      if (opts.length < 2) continue;
      if (opts.length <= 5) out.push(chips(ctx, label, opts.map((o) => ({ t: optLabel(ctx, id, o), on: o === s.state, d, s: "select_option", e: id, x: { option: o } })), { locked: m.offline }));
      else out.push(`<div class="apb-set apb-row"><b>${esc(label)}</b><select class="apb-selx" data-in="apb-sel" data-e="${esc(id)}"${m.offline ? " disabled" : ""}>${opts.map((o) => `<option value="${esc(o)}"${o === s.state ? " selected" : ""}>${esc(optLabel(ctx, id, o))}</option>`).join("")}</select></div>`);
    } else if (d === "switch" || d === "input_boolean" || d === "light") out.push(toggle(ctx, label, id, s.state === "on", d === "light" ? "light" : "homeassistant"));
    else if (d === "number" || d === "input_number") {
      const at = s.attributes;
      out.push(stepper(ctx, label, { v: num(s.state), min: num(at.min), max: num(at.max), step: num(at.step) || 1, unit: at.unit_of_measurement || "", d, s: "set_value", e: id, key: "value" }));
    } else continue;
    n++;
  }
  return out.length ? `<section class="apb-sec${m.offline ? " apb-dis" : ""}">${out.join("")}</section>` : "";
}

/* ------------------------------------------------------------------ gauges */
function gauge(ctx, a, id) {
  const s = stOf(ctx, id);
  if (!s || BAD.has(String(s.state))) return "";
  const d = domOf(id), at = s.attributes || {}, dc = at.device_class, u = at.unit_of_measurement || "";
  const label = AP.entLabel(ctx, id, a);
  const v = num(s.state);
  let pic = "", val = "", tone = "";
  // Known Home Connect states in words: "OK" / "Fuld" for the drip tray, the door's "Lukket"; noise is left out.
  const fact = AP.entFact(ctx, id);
  if (fact?.hide) return "";
  if (fact) {
    tone = fact.tone === "warn" ? "warn" : "";
    return `<div class="apb-g ${tone}" role="group" aria-label="${esc(label + ": " + fact.val)}"><span class="apb-gi ${fact.tone || ""}">${svg(fact.icon || "more")}</span><b>${esc(fact.val)}</b><small>${esc(label)}</small></div>`;
  }
  if (d === "binary_sensor") {
    const on = s.state === "on";
    const bad = ["problem", "safety", "smoke", "moisture", "gas", "heat", "tamper"].includes(dc) || /alarm|empty|full|tom|fuld|filter|salt|rinse|afspæn|descal|afkalk|nearly/i.test(`${id} ${label}`);
    tone = on && bad ? "warn" : "ok";
    val = dc === "door" || dc === "opening" || dc === "window" ? (on ? ctx.t("Åben") : ctx.t("Lukket")) : bad ? (on ? ctx.t("Se efter") : ctx.t("OK")) : on ? ctx.t("{_}Til", { _: "" }) : ctx.t("{_}Fra", { _: "" });
    pic = `<span class="apb-gi ${tone}">${svg(dc === "door" ? "door" : bad ? (on ? "bell" : "check") : on ? "check" : "x")}</span>`;
  } else if (v != null && u === "%") {
    const p = Math.max(0, Math.min(100, v));
    tone = dc === "battery" && p <= 20 ? "warn" : "";
    pic = `<svg class="apb-ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="15" fill="none" stroke="var(--apb-track)" stroke-width="5"/><circle cx="20" cy="20" r="15" fill="none" stroke="${tone ? "#D98A12" : "var(--acc)"}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${((p / 100) * 94.2).toFixed(1)} 94.2" transform="rotate(-90 20 20)"/></svg>`;
    val = `${ctx.fmt.num(v, v % 1 && v < 10 ? 1 : 0)} %`;
  } else if (v != null && dc === "temperature") {
    const p = Math.max(6, Math.min(100, ((v + 25) / 75) * 100));
    pic = `<svg class="apb-ring" viewBox="0 0 40 40" aria-hidden="true"><rect x="16" y="4" width="8" height="26" rx="4" fill="var(--apb-track)"/><rect x="16" y="${30 - (26 * p) / 100}" width="8" height="${(26 * p) / 100}" rx="4" fill="${v < 8 ? "#5BA8E6" : "#E4572E"}"/><circle cx="20" cy="31" r="6" fill="${v < 8 ? "#5BA8E6" : "#E4572E"}"/></svg>`;
    val = deg(ctx, v);
  } else if (v != null) {
    pic = `<span class="apb-gi">${svg(dc === "energy" || dc === "power" ? "bolt" : dc === "duration" ? "timer" : dc === "battery" ? "battery" : "more")}</span>`;
    val = AP.fmtState(ctx, s);
  } else {
    pic = `<span class="apb-gi">${svg("more")}</span>`;
    val = AP.fmtState(ctx, s);
  }
  return `<div class="apb-g ${tone}" role="group" aria-label="${esc(label + ": " + val)}">${pic}<b>${esc(val)}</b><small>${esc(label)}</small></div>`;
}
function tilesHtml(ctx, a, m) {
  const E = m.E, skip = new Set([E.state, E.progress, E.finish, E.remote, E.startIn, E.finishIn, a.entity].filter(Boolean));
  const ids = m.sibs.filter((id) => {
    const d = domOf(id), c = catOf(ctx, id);
    if (skip.has(id) || !["sensor", "binary_sensor"].includes(d)) return false;
    const dc = stOf(ctx, id)?.attributes?.device_class;
    if (c === "diagnostic" && dc !== "battery" && !/filter|bin|beholder|tank/i.test(id)) return false;
    if (d === "sensor" && dc === "timestamp") return false;
    if (/connectivity|signal|rssi|wifi|link_quality|firmware|update/i.test(`${id} ${dc || ""}`)) return false;
    return true;
  });
  const list = [];
  if (m.battery != null && (a.kind === "vacuum" || a.kind === "mower") && !ids.some((id) => stOf(ctx, id)?.attributes?.device_class === "battery"))
    list.push(`<div class="apb-g" role="group" aria-label="${esc(ctx.t("Batteri") + ": " + Math.round(m.battery) + " %")}"><svg class="apb-ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="15" fill="none" stroke="var(--apb-track)" stroke-width="5"/><circle cx="20" cy="20" r="15" fill="none" stroke="var(--acc)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${((m.battery / 100) * 94.2).toFixed(1)} 94.2" transform="rotate(-90 20 20)"/></svg><b>${Math.round(m.battery)} %</b><small>${esc(ctx.t("Batteri"))}</small></div>`);
  if (m.cs && m.temp != null) list.push(`<div class="apb-g" role="group"><span class="apb-gi">${svg("heat")}</span><b>${esc(deg(ctx, m.temp))}</b><small>${esc(ctx.t("Nu"))}</small></div>`);
  for (const id of ids) {
    if (list.length >= 8) break;
    const h = gauge(ctx, a, id);
    if (h) list.push(h);
  }
  return list.length ? `<section class="apb-tiles">${list.join("")}</section>` : "";
}

/* ------------------------------------------------------------------ insight */
function priceHint(ctx, a, m, minutes, kwh, title) {
  let slots = [];
  try {
    slots = Cheap.priceSlots(ctx);
  } catch (e) {
    slots = [];
  }
  if (!slots.length) return "";
  const until = Cheap.nextDeadline(new Date(), ctx);
  const w = Cheap.cheapestWindow(slots, minutes, { until });
  if (!w.fits || w.avg == null) return "";
  const now = w.nowAvg;
  const c = kwh != null ? Cheap.cost(w.avg, kwh) : null, cNow = kwh != null && now != null ? Cheap.cost(now, kwh) : null;
  const span = `${ctx.fmt.time(w.start)}–${ctx.fmt.time(w.end)}`;
  return `<section class="apb-ins"><span class="apb-insi">${svg("bolt")}</span><div><b>${esc(title)}</b><span>${esc(
    c != null ? ctx.t("Billigst {span} · ca. {kr} (nu {now})", { span, kr: kr(ctx, c), now: kr(ctx, cNow) }) : ctx.t("Billigst {span} · {p} kr/kWh i snit", { span, p: ctx.fmt.num(w.avg, 2) })
  )}</span></div></section>`;
}
/* Today's runs of a robot (vacuum, mower) from the recorder: { cur: { from } | null, runs: [{ from, to }] }, undefined
   while loading. */
export function runsToday(ctx, a) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const raw = ctx.load(`apb-runs:${a.entity}:${start.toDateString()}`, () => ctx.hass.callWS({ type: "history/history_during_period", start_time: start.toISOString(), end_time: new Date().toISOString(), entity_ids: [a.entity], minimal_response: true, no_attributes: true }), 300000);
  if (raw === undefined) return undefined;
  const rows = (Array.isArray(raw?.[a.entity]) ? raw[a.entity] : [])
    .map((x) => {
      const t = x.lu ?? x.lc ?? x.last_changed ?? x.last_updated;
      const at = typeof t === "number" ? new Date(t < 1e11 ? t * 1000 : t) : new Date(t);
      return { s: String(x.s ?? x.state ?? ""), at };
    })
    .filter((r) => !Number.isNaN(+r.at));
  const runs = [];
  let cur = null;
  for (const r of rows) {
    if (/^(cleaning|mowing)$/.test(r.s)) cur = cur || { from: r.at };
    else if (cur) {
      runs.push({ ...cur, to: r.at });
      cur = null;
    }
  }
  return { cur, runs };
}
function runsText(ctx, a, t) {
  const verb = a.kind === "mower" ? "Klippede" : "Kørte";
  if (!t) return "";
  if (t.cur) return ctx.t("I gang siden {time}", { time: ctx.fmt.time(t.cur.from) });
  if (t.runs.length) {
    const r = t.runs[t.runs.length - 1];
    return ctx.t(`${verb} i dag {from}–{to}`, { from: ctx.fmt.time(r.from), to: ctx.fmt.time(r.to) }) + (t.runs.length > 1 ? " · " + ctx.t("{n} ture", { n: t.runs.length }) : "");
  }
  return ctx.t("Har ikke kørt i dag");
}
function vacuumToday(ctx, a, m) {
  const t = runsToday(ctx, a);
  if (t === undefined) return "";
  return `<section class="apb-ins"><span class="apb-insi">${svg("clock")}</span><div><b>${esc(ctx.t("I dag"))}</b><span>${esc(runsText(ctx, a, t))}</span></div></section>`;
}
/* Three small facts for a robot's living card in the room: battery, today's last run, the bin (only with a sensor). */
export function robotFacts(ctx, a, m) {
  const out = [];
  if (m.battery != null) out.push({ k: ctx.t("Batteri"), v: `${Math.round(m.battery)} %`, sub: m.battery >= 99 ? ctx.t("Fuldt opladet") : m.mode === "dock" ? ctx.t("Lader") : "" });
  const t = runsToday(ctx, a);
  if (t && t.runs.length && !t.cur) {
    const r = t.runs[t.runs.length - 1], min = Math.max(1, Math.round((r.to - r.from) / 60000));
    out.push({ k: ctx.t("Sidste tur"), v: ctx.t("{m} min", { m: min }), sub: ctx.t("I dag {time}", { time: ctx.fmt.time(r.from) }) });
  } else if (t && t.cur) out.push({ k: ctx.t("I gang"), v: ctx.fmt.time(t.cur.from), sub: ctx.t("I dag") });
  const bin = m.sibs.find((id) => domOf(id) === "binary_sensor" && /bin|beholder|dust|tank/i.test(`${id} ${tkOf(ctx, id)}`));
  if (bin && !BAD.has(String(stOf(ctx, bin)?.state))) {
    const full = stOf(ctx, bin).state === "on";
    out.push({ k: ctx.t("Beholder"), v: full ? ctx.t("Fuld") : ctx.t("OK"), sub: full ? ctx.t("Tøm den") : ctx.t("Ikke fuld") });
  }
  return out.slice(0, 3);
}

function insightHtml(ctx, a, m) {
  if (m.offline) return "";
  if (LAUNDRY.includes(a.kind)) {
    let sb = "";
    try {
      sb = Elpris.startBilligst(ctx, a, { program: m.progKey }) || "";
    } catch (e) {
      console.error("Hverdagsro:", e);
      sb = "";
    }
    if (sb) return `<section class="apb-sb">${sb}</section>`;
    // Until StartBilligst is there: the cheapest window for this programme, as a quiet hint.
    if (m.running) return "";
    const p = Cheap.progInfo(a, m.progKey || "");
    const hint = priceHint(ctx, a, m, p.min, p.kwh, ctx.t("Start billigst · færdig før {time}", { time: Cheap.cheapUntil(ctx).replace(":", ctx.lang() === "da" ? "." : ":") }));
    const note = m.cap.mode === "hc" && m.cap.remote === false ? `<p class="apb-note">${esc(ctx.t("Tryk Fjernstart på maskinen først"))}</p>` : "";
    return hint + note;
  }
  if (a.kind === "heatpump") return priceHint(ctx, a, m, 120, null, ctx.t("Varm op, når strømmen er billig"));
  if (a.kind === "oven") {
    const pyro = (m.cap.programs || []).find((p) => /pyro|self_?clean|rens/i.test(p.key));
    if (pyro) {
      const p = Cheap.progInfo(a, pyro.key);
      return priceHint(ctx, a, m, p.min, p.kwh, ctx.t("{prog} billigst", { prog: pyro.label }));
    }
    return "";
  }
  if (a.kind === "vacuum" || a.kind === "mower") return vacuumToday(ctx, a, m);
  return "";
}

/* ------------------------------------------------------------------ the board */
function notices(ctx, a, m) {
  const out = [];
  if (m.mode === "error") out.push([m.st.txt, "bad"]);
  if (m.x.filter) out.push([ctx.t("Filteret skal skiftes eller renses"), "warn"]);
  if ((a.kind === "fridge" || a.kind === "freezer") && m.door) out.push([ctx.t("Døren står åben"), "bad"]);
  return out.map(([t, c]) => `<div class="apb-notice ${c}">${svg(c === "bad" ? "bell" : "clock")}<span>${esc(t)}</span></div>`).join("");
}
function eyebrow(ctx, a) {
  const room = AP.applianceRoom(ctx, a);
  let rn = "";
  if (room) {
    const r = Roomkit.findRoom(ctx, room);
    rn = r?.name || ctx.hass?.areas?.[String(room).replace(/^area:/, "")]?.name || "";
  }
  return [rn, AP.modelOf(ctx, a.entity)].filter(Boolean).join(" · ");
}
function liveHtml(ctx, a, m) {
  return `${notices(ctx, a, m)}${buttonsHtml(ctx, primaryButtons(ctx, a, m), { offline: m.offline })}${settingsHtml(ctx, a, m)}${insightHtml(ctx, a, m)}${tilesHtml(ctx, a, m)}${
    ctx.isParent ? `<div class="apb-foot"><button class="btn soft sm" data-act="ap-edit" data-id="${esc(a.id)}">${svg("edit")}${esc(ctx.t("Ret"))}</button></div>` : ""
  }`;
}
function boardHtml(ctx, a, m) {
  const acc = ACCENT[a.kind] || ACCENT.other;
  return `<div class="apb" data-apb="${esc(a.id)}" style="--acc:${acc}"><div class="apb-head"><div><div class="apb-eye">${esc(eyebrow(ctx, a) || ctx.t(AP.kindName(a.kind)))}</div><h2>${esc(a.name || ctx.name(a.entity))}</h2></div><button class="apb-x" data-close aria-label="${esc(ctx.t("Luk"))}">${svg("x")}</button></div>
    <div class="apb-heroslot">${heroHtml(ctx, a, m)}</div><div class="apb-live">${liveHtml(ctx, a, m)}</div></div>`;
}

/* The appliance's states that matter to the board: when one changes, the board is drawn again (the scene only when it
   changed itself, so the animation runs on). */
function signature(ctx, a, m) {
  const ids = [a.entity, ...m.sibs];
  return ids.map((id) => stOf(ctx, id)?.last_updated || stOf(ctx, id)?.state || "").join("|") + "|" + JSON.stringify(m.plan || null) + "|" + Math.floor(Date.now() / 60000) + "|" + (ctx.cache ? Object.keys(ctx.cache).filter((k) => k.startsWith("apb-")).map((k) => ctx.cache[k].at).join(",") : "");
}
let open = null;
export function openBoard(ctx, applId, opts = {}) {
  const a = findA(ctx, applId);
  if (!a || !a.entity) return null;
  if (open) open.close();
  const m = boardModel(ctx, a);
  const sheet = ctx.sheet(boardHtml(ctx, a, m), { cls: "apb-sheet r5-sheet" });
  const me = { id: a.id, sheet, sig: signature(ctx, a, m), hero: heroHtml(ctx, a, m), timer: null, initial: opts.initial || null };
  me.close = () => {
    clearInterval(me.timer);
    if (open === me) open = null;
    sheet.close();
  };
  me.timer = setInterval(() => {
    if (!sheet.bg.isConnected) {
      clearInterval(me.timer);
      if (open === me) open = null;
      return;
    }
    refresh(ctx, me);
  }, 1000);
  open = me;
  return sheet;
}
function refresh(ctx, me, force = false) {
  const a = findA(ctx, me.id);
  if (!a) return me.close();
  const m = boardModel(ctx, a);
  const sig = signature(ctx, a, m);
  if (!force && sig === me.sig) return;
  me.sig = sig;
  const el = me.sheet.el;
  const hero = heroHtml(ctx, a, m);
  if (hero !== me.hero) {
    const slot = el.querySelector(".apb-heroslot");
    // Keep the moving scene when only the words over it changed.
    const tmp = document.createElement("div");
    tmp.innerHTML = hero;
    const oldStage = slot.querySelector(".apb-stage"), newStage = tmp.querySelector(".apb-stage");
    const oldHero = slot.firstElementChild, newHero = tmp.firstElementChild;
    if (oldStage && newStage && oldStage.innerHTML === newStage.innerHTML && oldHero && oldHero.className === newHero.className && oldHero.getAttribute("style") === newHero.getAttribute("style")) {
      [...oldHero.children].filter((c) => !c.classList.contains("apb-stage")).forEach((c) => c.remove());
      [...newHero.children].filter((c) => !c.classList.contains("apb-stage")).forEach((c) => oldHero.appendChild(c));
    } else slot.innerHTML = hero;
    me.hero = hero;
  }
  const live = el.querySelector(".apb-live");
  // Don't pull a select out from under a finger.
  const act = ctx.root.activeElement;
  if (live && !(act && live.contains(act) && /^(SELECT|INPUT)$/.test(act.tagName))) live.innerHTML = liveHtml(ctx, a, m);
}
const redraw = (ctx) => {
  if (open) setTimeout(() => open && refresh(ctx, open, true), 400);
};

/* ------------------------------------------------------------------ actions */
const appOf = (ctx, el) => findA(ctx, el.closest("[data-apb]")?.dataset.apb || el.closest("[data-appl]")?.dataset.appl || el.dataset.id);
const acts = {
  "apb-call": async (el, e, ctx) => {
    if (el.disabled || el.getAttribute("aria-disabled") === "true") return;
    const { d, s, e: ent } = el.dataset;
    let x = {};
    try {
      x = el.dataset.x ? JSON.parse(el.dataset.x) : {};
    } catch (err) {
      x = {};
    }
    if (!d || !s) return;
    el.classList.add("busy");
    const ok = await AP.callNice(ctx, d, s, ent ? { entity_id: ent, ...x } : x);
    el.classList.remove("busy");
    if (ok && /^(start|start_mowing|return_to_base|dock|locate)$/.test(s)) {
      const a = appOf(ctx, el), nm = a ? a.name || ctx.name(a.entity) : ctx.name(ent);
      ctx.toast({ start: ctx.t("{name} går i gang", { name: nm }), start_mowing: ctx.t("{name} går i gang", { name: nm }), return_to_base: ctx.t("{name} kører hjem", { name: nm }), dock: ctx.t("{name} kører hjem", { name: nm }), locate: ctx.t("{name} bipper", { name: nm }) }[s]);
    }
    redraw(ctx);
  },
  "apb-num": async (el, e, ctx) => {
    const { d, s, e: ent, k, v } = el.dataset;
    if (!d || !s || v == null) return;
    await AP.callNice(ctx, d, s, { entity_id: ent, [k || "value"]: Number(v) });
    redraw(ctx);
  },
  "apb-start": async (el, e, ctx) => {
    const a = appOf(ctx, el);
    if (!a || el.disabled) return;
    const m = boardModel(ctx, a);
    const r = await Cheap.planStart(ctx, a, { program: m.progKey, start: Date.now() });
    if (r.ok) ctx.toast(ctx.t("{name} går i gang", { name: a.name || ctx.name(a.entity) }));
    else if (r.reason === "remote") ctx.toast(ctx.t("Tryk Fjernstart på maskinen først"));
    else ctx.toast(ctx.t("{name} kunne ikke startes", { name: a.name || ctx.name(a.entity) }));
    redraw(ctx);
  },
  "apb-cancel": async (el, e, ctx) => {
    const a = appOf(ctx, el);
    if (!a) return;
    const r = await Cheap.cancelPlan(ctx, a);
    if (r.ok) ctx.toast(ctx.t("Planen er fortrudt"));
    redraw(ctx);
  },
};
const inputs = {
  "apb-sel": (el, e, ctx) => {
    if (e.type !== "change" || !el.value) return;
    const id = el.dataset.e, d = domOf(id);
    AP.callNice(ctx, d === "input_select" ? "input_select" : "select", "select_option", { entity_id: id, option: el.value }).then(() => redraw(ctx));
  },
};

const css = `
.sheet.apb-sheet { padding: 8px max(14px, env(safe-area-inset-right, 0px)) calc(22px + env(safe-area-inset-bottom, 0px)) max(14px, env(safe-area-inset-left, 0px)); width: min(520px, 100%); }
.apb { --apb-track: color-mix(in srgb, var(--acc) 16%, var(--surface-2)); display: flex; flex-direction: column; gap: 14px; color: var(--ink); }
.apb::before { content: ""; align-self: center; width: 42px; height: 5px; border-radius: 3px; background: var(--line); }
.apb-head { display: flex; align-items: center; gap: 12px; }
.apb-head > div { flex: 1; min-width: 0; }
.apb-eye { font-size: 12px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: color-mix(in oklab, var(--acc) 78%, var(--ink)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.apb-head h2 { margin: 2px 0 0; font-family: var(--font-display); font-size: 26px; line-height: 1.1; }
.apb-x { width: 44px; height: 44px; border: 0; border-radius: 22px; background: var(--surface-2); color: var(--ink); display: grid; place-items: center; flex: none; cursor: pointer; }
.apb-x .ic { width: 18px; height: 18px; }
.apb-hero { position: relative; height: 222px; border-radius: 24px; overflow: hidden; display: grid; place-items: center; transition: filter .6s; }
.apb-hero.apb-card { height: 190px; border-radius: 18px; }
.apb-hero.apb-card .apb-stage { transform: scale(.9); }
.apb-hero.apb-off .apb-stage { filter: saturate(.35) brightness(.94); opacity: .82; }
.apb-hero.apb-off .apb-pill { background: rgba(255,255,255,.94); }
.apb-stage { position: relative; width: 340px; height: 210px; flex: none; }
.apb-svg { position: absolute; inset: 0; display: block; }
.apb-disp { position: absolute; display: flex; align-items: center; justify-content: center; font: 800 13px/1 var(--font-body, Inter, sans-serif); font-variant-numeric: tabular-nums; letter-spacing: .03em; }
.apb-lbl { position: absolute; font-size: 11px; font-weight: 700; color: #DCD8F2; white-space: nowrap; } .apb-lbl b { color: #fff; }
.apb-pill { position: absolute; left: 12px; top: 12px; height: 28px; padding: 0 11px 0 9px; border-radius: 14px; background: rgba(255,255,255,.88); color: #1B1730; display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 800; box-shadow: 0 4px 14px -8px rgba(27,23,48,.5); }
.apb-pill i { width: 8px; height: 8px; border-radius: 4px; background: var(--dot); }
.apb-chip { position: absolute; right: 12px; top: 12px; max-width: 46%; height: 28px; padding: 0 10px; border-radius: 10px; background: rgba(14,19,38,.6); color: #fff; font-size: 12.5px; font-weight: 700; display: flex; align-items: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.apb-bar { position: absolute; left: 12px; right: 12px; bottom: 8px; padding: 6px 10px 7px; border-radius: 12px; background: rgba(14,19,38,.64); color: #fff; display: flex; flex-direction: column; gap: 5px; font-size: 12.5px; font-weight: 700; }
.apb-bar > div { display: flex; justify-content: space-between; gap: 8px; }
.apb-track { height: 4px; border-radius: 2px; background: rgba(255,255,255,.22); overflow: hidden; } .apb-track i { display: block; height: 100%; background: #9CC8F5; border-radius: 2px; transition: width .6s; }
.apb-ctl { display: grid; gap: 8px; }
.apb-b { height: 64px; min-width: 0; border: 0; border-radius: 20px; background: var(--surface-2); color: var(--ink); font: 800 15px/1.1 var(--font-body, inherit); display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; transition: transform .18s ease-out, opacity .2s; -webkit-tap-highlight-color: transparent; padding: 0 10px; }
.apb-b span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.apb-b .ic { width: 18px; height: 18px; flex: none; }
.apb-b.main { background: var(--acc); color: #fff; box-shadow: 0 10px 22px -12px var(--acc); }
.apb-b:active { transform: scale(.96); } .apb-b:disabled { opacity: .45; cursor: default; transform: none; }
.apb-b.busy { opacity: .6; }
.apb-sec { display: flex; flex-direction: column; gap: 12px; } .apb-dis { opacity: .55; pointer-events: none; }
.apb-set { display: flex; flex-direction: column; gap: 8px; } .apb-set > b { font-size: 14px; }
.apb-row { flex-direction: row; align-items: center; justify-content: space-between; gap: 10px; min-height: 44px; }
.apb-chips { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; } .apb-chips.big { grid-template-columns: repeat(auto-fill, minmax(136px, 1fr)); }
.apb-c { min-height: 48px; border: 0; border-radius: 16px; padding: 7px 12px; background: var(--surface-2); color: var(--ink); display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 1px; text-align: left; cursor: pointer; transition: background .2s, box-shadow .2s; }
.apb-c b { font-size: 13.5px; max-width: 100%; overflow-wrap: anywhere; line-height: 1.2; } .apb-c small { font-size: 11.5px; font-weight: 600; color: var(--muted); }
.apb-c.on { background: color-mix(in srgb, var(--acc) 12%, var(--surface)); box-shadow: inset 0 0 0 2px var(--acc); }
.apb-c:disabled { opacity: .5; cursor: default; }
.apb-note { font-size: 12px; font-weight: 600; color: var(--muted); margin: 0; }
.apb-more { display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 700; color: var(--muted); }
.apb-more select, .apb-selx { min-height: 44px; border: 1.5px solid var(--line); border-radius: 12px; padding: 0 10px; background: var(--surface); color: var(--ink); font: inherit; max-width: 60%; }
.apb-step { display: flex; align-items: center; gap: 6px; } .apb-step .num { min-width: 64px; text-align: center; font: 800 18px var(--font-display); }
.apb-st { width: 44px; height: 44px; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); display: grid; place-items: center; cursor: pointer; } .apb-st:disabled { opacity: .4; cursor: default; } .apb-st .ic { width: 18px; height: 18px; }
.apb-tg { width: 52px; height: 32px; border: 0; border-radius: 16px; background: var(--line); position: relative; cursor: pointer; flex: none; transition: background .2s; margin: 6px 0; }
.apb-tg i { position: absolute; left: 3px; top: 3px; width: 26px; height: 26px; border-radius: 13px; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.25); transition: transform .2s; }
.apb-tg.on { background: var(--acc); } .apb-tg.on i { transform: translateX(20px); }
.apb-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 8px; }
.apb-g { border-radius: 18px; background: var(--surface-2); padding: 10px 4px; display: flex; flex-direction: column; align-items: center; gap: 3px; text-align: center; min-width: 0; animation: apb-in .5s cubic-bezier(.2,.9,.3,1.1) both; }
.apb-g b { font-size: 13px; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; } .apb-g small { font-size: 11px; font-weight: 700; color: var(--muted); line-height: 1.2; max-width: 100%; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.apb-g.warn { background: color-mix(in srgb, #F59E0B 14%, var(--surface-2)); }
.apb-ring { width: 40px; height: 40px; }
.apb-gi { width: 40px; height: 40px; border-radius: 20px; display: grid; place-items: center; background: color-mix(in srgb, var(--acc) 12%, var(--surface)); color: var(--acc); } .apb-gi .ic { width: 20px; height: 20px; }
.apb-gi.ok { background: color-mix(in srgb, #2FB57A 14%, var(--surface)); color: #1C7A4F; } .apb-gi.warn { background: color-mix(in srgb, #F59E0B 18%, var(--surface)); color: #9A5B00; }
.apb-ins { display: flex; gap: 12px; align-items: center; padding: 12px; border-radius: 18px; background: color-mix(in srgb, #2FB57A 9%, var(--surface-2)); }
.apb-ins > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; } .apb-ins b { font-size: 14px; } .apb-ins span:not(.apb-insi) { font-size: 13px; font-weight: 600; color: var(--muted); }
.apb-insi { width: 40px; height: 40px; flex: none; border-radius: 14px; display: grid; place-items: center; background: color-mix(in srgb, #2FB57A 18%, var(--surface)); color: #1C7A4F; } .apb-insi .ic { width: 20px; height: 20px; }
.apb-notice { display: flex; gap: 10px; align-items: center; padding: 10px 12px; border-radius: 14px; font-size: 13.5px; font-weight: 700; background: color-mix(in srgb, #F59E0B 14%, var(--surface)); }
.apb-notice.bad { background: color-mix(in srgb, #E5484D 12%, var(--surface)); } .apb-notice .ic { width: 18px; height: 18px; flex: none; }
.apb-foot { display: flex; justify-content: flex-end; }
@keyframes apb-in { from { opacity: 0; transform: translateY(8px); } }
/* The scenes: realistic speeds, eased; paused when the appliance is (apb-still). */
.apb-spin { transform-box: fill-box; transform-origin: center; animation: apb-rot var(--d, 2.2s) linear infinite; }
@keyframes apb-rot { to { transform: rotate(360deg); } }
.apb-wdrum { transform-box: view-box; animation: apb-wtumble 10s ease-in-out infinite; }
@keyframes apb-wtumble { 0% { transform: rotate(0); } 42% { transform: rotate(1000deg); } 50% { transform: rotate(1000deg); } 92% { transform: rotate(0); } 100% { transform: rotate(0); } }
.apb-ddrum { transform-box: view-box; animation: apb-rot 2.6s linear infinite; }
.apb-tumble { transform-box: view-box; transform-origin: 170px 122px; animation: apb-tumbl 2.6s ease-in-out infinite; } .apb-tumble2 { animation-delay: -1.2s; }
@keyframes apb-tumbl { 0% { transform: rotate(0); } 45% { transform: rotate(110deg); } 60% { transform: rotate(10deg); } 100% { transform: rotate(0); } }
.apb-water { animation: apb-wave 2.4s ease-in-out infinite alternate; } @keyframes apb-wave { to { transform: translateX(-24px); } }
.apb-bubble { animation: apb-bub 3s ease-in infinite; } @keyframes apb-bub { 0% { opacity: 0; transform: translateY(6px); } 30% { opacity: .8; } 100% { opacity: 0; transform: translateY(-22px); } }
.apb-drop { opacity: 0; animation: apb-drop 1.6s infinite; transform-box: fill-box; } @keyframes apb-drop { 0% { opacity: 0; transform: translate(0,0); animation-timing-function: cubic-bezier(.2,.7,.4,1); } 12% { opacity: .9; } 60% { opacity: .85; transform: translate(var(--dx), -46px); animation-timing-function: cubic-bezier(.5,0,.85,.45); } 100% { opacity: 0; transform: translate(calc(var(--dx) * 1.4), -30px); } }
.apb-mist { animation: apb-mist 3.4s ease-in-out infinite; } @keyframes apb-mist { 50% { opacity: .28; } }
.apb-steam, .apb-heat { animation: apb-steam 5s ease-in-out infinite; transform-box: fill-box; opacity: 0; } @keyframes apb-steam { 0% { opacity: 0; transform: translateY(8px); } 45% { opacity: .5; } 100% { opacity: 0; transform: translateY(-26px); } }
.apb-glowp { animation: apb-glow 3.6s ease-in-out infinite alternate; } @keyframes apb-glow { to { opacity: .2; } }
.apb-boil { animation: apb-boil 2.4s ease-in infinite; opacity: 0; } @keyframes apb-boil { 0% { opacity: 0; transform: scale(.4); } 40% { opacity: .9; } 100% { opacity: 0; transform: scale(1.3) translateY(-3px); } }
.apb-suck { transform-box: fill-box; transform-origin: center; animation: apb-suck var(--d, 3s) ease-in infinite; opacity: 0; } @keyframes apb-suck { 0% { opacity: 0; transform: translateY(0) scale(1); } 20% { opacity: .7; } 100% { opacity: 0; transform: translateY(-62px) scale(.45); } }
.apb-pour { animation: apb-pour .9s ease-in-out infinite alternate; } @keyframes apb-pour { to { opacity: .65; } }
.apb-fill { transform-box: fill-box; transform-origin: bottom; animation: apb-fill 9s ease-out both; } @keyframes apb-fill { from { transform: scaleY(0); } }
.apb-breathe { animation: apb-breathe 3.2s ease-in-out infinite; } @keyframes apb-breathe { 50% { opacity: .25; } }
.apb-alarm { animation: apb-breathe 1.6s ease-in-out infinite; }
.apb-twinkle { animation: apb-tw 4s ease-in-out infinite; opacity: .2; } @keyframes apb-tw { 50% { opacity: .9; } }
.apb-cold { animation: apb-steam 6s ease-in-out infinite; transform-box: fill-box; opacity: 0; }
.apb-moon { animation: apb-breathe 6s ease-in-out infinite; }
.apb-flow { animation: apb-flow var(--d, 3s) linear infinite; } @keyframes apb-flow { to { stroke-dashoffset: -40; } }
.apb-vane { transform-box: view-box; animation: apb-vane 7s ease-in-out infinite alternate; } @keyframes apb-vane { from { transform: rotate(-3deg); } to { transform: rotate(9deg); } }
.apb-warm { animation: apb-warm 4.8s ease-in-out infinite both; opacity: 0; } @keyframes apb-warm { 0% { transform: translateY(-4px); opacity: 0; } 35% { opacity: .9; } 100% { transform: translateY(54px); opacity: 0; } }
.apb-ping { transform-box: fill-box; transform-origin: center; animation: apb-ping 2.4s ease-out infinite; } @keyframes apb-ping { from { transform: scale(1); opacity: .8; } to { transform: scale(1.35); opacity: 0; } }
.apb-lanes { stroke-dasharray: 1 1; animation: apb-lanes 75s linear infinite; } @keyframes apb-lanes { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
/* The robot and the mower drive along their path at real speed (~30 and ~20 px/s), turning with the path. */
.apb-bot, .apb-mower { position: absolute; left: 0; top: 0; display: block; offset-anchor: center; offset-rotate: auto; offset-distance: 100%; }
.apb-bot { width: 30px; height: 30px; } .apb-mower { width: 34px; height: 26px; }
.apb-bot svg, .apb-mower svg { display: block; }
.apb-clean { animation: apb-path 75s linear infinite; } .apb-mow { animation: apb-path 110s linear infinite; }
.apb-home, .apb-mhome { animation: apb-path 7s cubic-bezier(.45,0,.55,1) both; }
.apb-hold { animation-delay: -21s; animation-play-state: paused; }
@keyframes apb-path { from { offset-distance: 0%; } to { offset-distance: 100%; } }
.apb-docked { offset-rotate: 0deg; } .apb-mdock { offset-rotate: -90deg; }
.apb-still .apb-stage * { animation-play-state: paused !important; }
.apb-still .apb-breathe, .apb-still .apb-moon, .apb-still .apb-twinkle, .apb-still .apb-cold, .apb-still .apb-alarm, .apb-still .apb-steam { animation-play-state: running !important; }
.apb-off .apb-stage * { animation-play-state: paused !important; }
@media (prefers-reduced-motion: reduce) { .apb-stage *, .apb-g { animation: none !important; } .apb-clean, .apb-mow { offset-distance: 30%; } .apb-steam, .apb-heat, .apb-suck, .apb-warm, .apb-cold, .apb-drop, .apb-boil, .apb-bubble { opacity: .5; } }
`;

const en = {
  Vasker: "Washing", Tørrer: "Drying", "Vasker op": "Washing up", Varmer: "Heating", Suger: "Extracting", Brygger: "Brewing", Støvsuger: "Cleaning", Klipper: "Mowing", Køler: "Cooling", "{_}Fryser": "{_}Freezing", Affugter: "Drying", Blæser: "Fan", "Holder temperaturen": "Holding the temperature",
  "Svarer ikke": "Not responding", "Gør klar": "Getting ready", "Sidst set {when}": "Last seen {when}", "Svarer ikke · {seen}": "Not responding · {seen}", "Kører hjem": "Heading home", "Starter {time}": "Starts {time}", "Starter senere": "Starts later", "På pause": "Paused", Færdig: "Finished", "{_}Klar": "{_}Ready", "Holder pause": "Idle", "I ladestation": "Docked", "I stationen": "In its base", Standby: "Standby", Slukket: "Off", Kører: "Running", "Døren står åben": "The door is open",
  "{h} t {m} min tilbage": "{h} h {m} min left", "{m} min tilbage": "{m} min left", "{v} kr": "{v} kr", "Mål {t}": "Target {t}", "færdig {time}": "done {time}", "Færdig – tøm den gerne": "Finished – ready to empty", "Batteri {n} %": "Battery {n} %", "Nu {t}": "Now {t}", Nu: "Now",
  Udeluft: "Outdoor air", Indblæsning: "Supply", Udsugning: "Extract", Afkast: "Exhaust",
  "{_}Pause": "{_}Pause", Fortsæt: "Resume", Start: "Start", Hjem: "Home", Find: "Find", Klip: "Mow", "Fortryd planen": "Cancel the plan", Stop: "Stop", "Start nu": "Start now", "Tryk Fjernstart på maskinen først": "Press Remote start on the machine first", Sluk: "Turn off", "{_}Tænd": "{_}Turn on",
  Ned: "Down", Op: "Up", "ca.": "approx.", "{m} min": "{m} min", "Flere programmer": "More programmes", Program: "Programme", "Fortryd planen for at skifte program.": "Cancel the plan to change programme.", "Programmet kan ikke skiftes, mens den kører.": "The programme can't be changed while it runs.",
  Varme: "Heat", Køl: "Cool", Auto: "Auto", Affugt: "Dry", Tilstand: "Mode", "Ønsket temperatur": "Target temperature", Lameller: "Vanes", Forvalg: "Presets", Styrke: "Speed", Sugestyrke: "Suction",
  Åben: "Open", Lukket: "Closed", "Se efter": "Check", OK: "OK", "{_}Til": "{_}On", "{_}Fra": "{_}Off", Batteri: "Battery",
  "Billigst {span} · ca. {kr} (nu {now})": "Cheapest {span} · approx. {kr} (now {now})", "Billigst {span} · {p} kr/kWh i snit": "Cheapest {span} · {p} kr/kWh on average", "Start billigst · færdig før {time}": "Start cheapest · done by {time}", "Varm op, når strømmen er billig": "Warm up while power is cheap", "{prog} billigst": "{prog} at the cheapest",
  "I gang siden {time}": "Running since {time}", "Fuldt opladet": "Fully charged", Lader: "Charging", "Sidste tur": "Last run", "I dag {time}": "Today {time}", "I gang": "Running", Beholder: "Bin", Fuld: "Full", "Tøm den": "Empty it", "Ikke fuld": "Not full", "Kørte i dag {from}–{to}": "Ran today {from}–{to}", "Klippede i dag {from}–{to}": "Mowed today {from}–{to}", "{n} ture": "{n} runs", "Har ikke kørt i dag": "Hasn't run today", "I dag": "Today",
  "Filteret skal skiftes eller renses": "The filter needs changing or cleaning", "Skift filter": "Change the filter", "Færdig {time}": "Done {time}", "Holder {t}": "Holding {t}", lukket: "closed", Ret: "Edit", Luk: "Close",
  "{name} går i gang": "{name} is starting", "{name} kører hjem": "{name} is heading home", "{name} bipper": "{name} is beeping", "{name} kunne ikke startes": "{name} couldn't be started", "Planen er fortrudt": "The plan is cancelled",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
boardHtml = own("appboard", boardHtml);
liveHtml = own("appboard", liveHtml);
heroHtml = own("appboard", heroHtml);
summary = own("appboard", summary);
primaryButtons = own("appboard", primaryButtons);
buttonsHtml = own("appboard", buttonsHtml);
robotFacts = own("appboard", robotFacts);
pillText = own("appboard", pillText);
seenText = own("appboard", seenText);

export default { id: "appboard", views: {}, acts, inputs, css, en };
