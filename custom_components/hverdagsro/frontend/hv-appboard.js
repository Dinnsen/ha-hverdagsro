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
import { esc, morph } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import * as AP from "./hv-appliances.js";
import * as Cheap from "./hv-cheap.js";
import * as Elpris from "./hv-elpris.js";
import * as Roomkit from "./hv-roomkit.js";
import { roomsCard as roombaRooms } from "./hv-roomba.js";
import * as RP from "./hv-rplus.js";
import { own } from "./hv-text.js";

/* Accents that pass 4.5:1 as text on white and carry white text as a fill (SPEC.md round 2 point 6). */
export const ACCENT = { airfryer: "#B4461A", charger: "#15803D", coffee: "#A0521C", dish: "#1F64B8", oven: "#B23A12", hob: "#B23A12", hood: "#5A45C8", fridge: "#1F64B8", freezer: "#1A5F96", washer: "#1F64B8", dryer: "#B23A17", vacuum: "#1F65B8", mower: "#1C7A4E", vent: "#1F6FB8", heatpump: "#C2410C", other: "#6250D6" };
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
  // waiting for a delayed start: the real finish (Home Connect's own counts from now, without the wait)
  let msLater = null;
  try {
    const ms = Cheap.machineState(ctx, a, cap);
    if (ms.later && ms.finish) finish = ms.finish;
    if (ms.later) msLater = ms;
  } catch (e) {
    /* not a machine */
  }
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
  // The machine's own delayed start is the truth (0.74.2: a start the machine kept for later said "Starter 14.11").
  const planStart = msLater?.start || (plan ? new Date(plan.start) : null), planEnd = msLater?.finish || (msLater?.start ? new Date(+msLater.start + Cheap.progInfo(a, progKey || "", ctx).min * 60e3) : plan?.end ? new Date(plan.end) : null);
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
const RUNWORD = { airfryer: "Steger", charger: "Lader", washer: "Vasker", dryer: "Tørrer", dish: "Vasker op", oven: "Varmer", hob: "Tændt", hood: "Suger", coffee: "Brygger", vacuum: "Støvsuger", mower: "Klipper", vent: "Kører", heatpump: "Varmer", other: "Kører", fridge: "Køler", freezer: "{_}Fryser" };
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

/* ------------------------------------------------------------------ the hero scenes (0.33.0: the prototypes' own) */
/* Each appliance's hero is the scene from its board in the design (rumdesign/project/<Board>.dc.html), drawn 1:1 on a
   358 px wide stage and driven by the real state. A scene is { h, bg, tone, body, txt, over, strip, foot }:
   body  – the moving picture (the stage; kept in place while only words change, so the animations run on),
   txt   – words drawn in the picture's own coordinates (a machine's display),
   over  – the pill, the chips and the time over the picture, strip – the band under it (phases, the robot's line),
   foot  – the bar the room's small card shows instead of the strip.
   Time-dependent bits of the body (where a robot is on its route, how full the cup is) are wrapped in ⟦ ⟧: they are
   left out when the scene is compared, so a new tick doesn't restart a running scene. */
const SW = 358;
const svgO = (h, cls = "") => `<svg class="apb-svg${cls ? " " + cls : ""}" width="${SW}" height="${h}" viewBox="0 0 ${SW} ${h}" aria-hidden="true">`;
const hm = (d) => (d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : "");
const hmm = (min) => `${Math.floor(Math.max(0, min) / 60)}:${pad(Math.round(Math.max(0, min)) % 60)}`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sibBy = (ctx, m, dom, re) => m.sibs.find((id) => (!dom || domOf(id) === dom) && re.test(`${id} ${tkOf(ctx, id)}`.toLowerCase()) && !BAD.has(String(stOf(ctx, id)?.state)));
const sibNum = (ctx, m, dom, re) => {
  const id = sibBy(ctx, m, dom, re);
  return id ? num(stOf(ctx, id)?.state) : null;
};
const sibOn = (ctx, m, dom, re) => {
  const id = sibBy(ctx, m, dom, re);
  return id ? stOf(ctx, id)?.state === "on" : false;
};
/* The glass pill (dark scenes) or the white one (light scenes), with the state's colour as an inset edge. */
const pillEl = (txt, col, light, pos = "left:14px;top:12px") => `<span class="apb-pill${light ? " lt" : ""}" style="${pos};--dot:${col}">${esc(txt)}</span>`;
const sinceSec = (ctx, m) => {
  const t = m.s?.last_changed ? +new Date(m.s.last_changed) : NaN;
  return Number.isFinite(t) ? Math.max(0, (Date.now() - t) / 1000) : 0;
};
const finishOf = (m) => m.finish || (m.left != null ? new Date(Date.now() + m.left * 60000) : null);
/* The plain bottom bar (the room's card, and kinds whose design has one): words left and right, a track. */
const barEl = (l, r, pct, cls = "") => (l || r || pct != null ? `<div class="apb-bar${cls ? " " + cls : ""}"><div><span>${esc(l)}</span><span>${esc(r)}</span></div>${pct != null ? `<span class="apb-track"><i style="width:${clamp(pct, 2, 100)}%"></i></span>` : ""}</div>` : "");
function genericFoot(ctx, a, m) {
  let l = "", r = "", pct = null;
  if (m.offline) l = seenText(ctx, m.seen);
  else if (m.mode === "planned") {
    l = m.planStart ? ctx.t("Starter {time}", { time: ctx.fmt.time(m.planStart) }) : ctx.t("Starter senere");
    r = m.planEnd ? ctx.t("færdig {time}", { time: ctx.fmt.time(m.planEnd) }) : "";
  } else if (m.running || m.mode === "paused") {
    if (m.left != null) l = leftWords(ctx, m.left);
    const f = finishOf(m);
    if (f) r = ctx.t("færdig {time}", { time: ctx.fmt.time(f) });
    pct = m.progress;
  } else if (m.mode === "done") l = ctx.t("Færdig – tøm den gerne");
  if ((a.kind === "vacuum" || a.kind === "mower") && m.battery != null) r = r || ctx.t("Batteri {n} %", { n: Math.round(m.battery) });
  return barEl(l, r, pct);
}
const DOT = { prep: "#5BA8E6", run: "#2FB57A", back: "#7FB4FF", planned: "#B9A8FF", paused: "#F59E0B", done: "#2FB57A", ready: "#2FB57A", dock: "#2FB57A", on: "#2FB57A", off: "#8C87A3", idle: "#8C87A3", error: "#E5484D", offline: "#8C87A3" };
const dotOf = (m, run) => (m.mode === "run" && run ? run : DOT[m.mode] || "#8C87A3");

/* ---- Kaffemaskine: the cup under the spout; rinsing, the stream, the cup filling with crema, steam when it is done. */
function coffeeScene(ctx, a, m) {
  const key = String(m.progKey || "").toLowerCase();
  const water = /water|vand/.test(key), milk = !water && /cappu|latte|milk|flat_white|cortado|macchiato|au_lait|melange|mælk/.test(key);
  const heating = m.mode === "prep", brewing = m.mode === "run", done = m.mode === "done", off = m.mode === "off" || m.offline;
  const h = /ristretto/.test(key) ? -16 : /espresso_macchiato/.test(key) ? -24 : /espresso/.test(key) ? -20 : /latte/.test(key) ? -60 : /cappu|froth|milk/.test(key) ? -54 : water ? -56 : /flat_white/.test(key) ? -50 : /cortado/.test(key) ? -40 : -42;
  const liquid = water ? "#D9E6EF" : milk ? "#B98A62" : "#5A2F17", crema = water ? "#E8F1F7" : milk ? "#F3EBDD" : "#C8894E", stream = water ? "#CFE2EE" : "#6A3A1C";
  // How long the drink takes and how far it is: the machine's own remaining time and progress where it tells them.
  const p = m.progress != null ? m.progress / 100 : 0;
  const total = m.left != null && m.left > 0 && p < 0.98 ? Math.round((m.left * 60) / Math.max(0.05, 1 - p)) : 45;
  const off0 = Math.round(total * p);
  const t1 = `⟦--t:${total}s;animation-delay:-${off0}s⟧`, t2 = `⟦--t:${total}s;animation-delay:${(0.35 - off0).toFixed(2)}s⟧`;
  const two = sibOn(ctx, m, "switch", /multiple_beverages|two_cups|2_kopper/);
  const name = (two ? "2 × " : "") + (m.progName || "");
  const body = `${svgO(230)}<defs><clipPath id="apb-kf-cup"><path d="M145 140 H213 L207 197 Q206 205 197 205 H161 Q152 205 151 197 Z"/></clipPath><linearGradient id="apb-kf-steel" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3B3532"/><stop offset=".5" stop-color="#7A716B"/><stop offset="1" stop-color="#3B3532"/></linearGradient><radialGradient id="apb-kf-lamp" cx=".5" cy=".3" r=".6"><stop offset="0" stop-color="#FFD9A0" stop-opacity=".45"/><stop offset="1" stop-color="#FFD9A0" stop-opacity="0"/></radialGradient></defs>
<ellipse cx="179" cy="120" rx="120" ry="110" fill="url(#apb-kf-lamp)" opacity="${brewing || done ? 1 : 0}"/><rect x="-200" y="0" width="758" height="34" fill="#140D0A"/><rect x="114" y="9" width="130" height="17" rx="4" fill="#070504"/><rect x="148" y="34" width="62" height="30" rx="9" fill="url(#apb-kf-steel)"/><rect x="167" y="62" width="8" height="10" rx="2.5" fill="#24201E"/><rect x="183" y="62" width="8" height="10" rx="2.5" fill="#24201E"/>${
    heating ? `<path class="apb-kf-flow" d="M171 72 L171 214" stroke="#BFD6E8" stroke-width="2" fill="none" opacity=".7"/><path class="apb-kf-flow" d="M187 72 L187 214" stroke="#BFD6E8" stroke-width="2" fill="none" opacity=".7" style="animation-delay:.3s"/>` : ""
  }${
    brewing ? `<path class="${milk ? "apb-kf-milk" : "apb-kf-flow"}" d="M171 72 Q172 120 176 196" stroke="${stream}" stroke-width="2.6" stroke-linecap="round" fill="none" style="${t1}"/><path class="${milk ? "apb-kf-milk" : "apb-kf-flow"}" d="M187 72 Q186 120 182 196" stroke="${stream}" stroke-width="2.6" stroke-linecap="round" fill="none" style="${t2}"/>` : ""
  }<rect x="92" y="208" width="174" height="14" rx="3" fill="#3A302C"/><path d="M100 213 H258 M100 217 H258" stroke="#251E1B" stroke-width="1.5"/>${
    heating ? "" : `<ellipse cx="179" cy="207" rx="50" ry="5" fill="#E9E2DA"/><path d="M213 152 Q236 152 234 170 Q232 186 209 186" fill="none" stroke="#F4EFEA" stroke-width="6"/><path d="M145 140 H213 L207 197 Q206 205 197 205 H161 Q152 205 151 197 Z" fill="#FBF8F5"/><g clip-path="url(#apb-kf-cup)"><rect x="140" y="140" width="80" height="70" fill="#E8E1D9"/>${
      brewing ? `<g class="apb-kf-rise" style="--h:${h}px;${t1}"><rect x="140" y="204" width="80" height="80" fill="${liquid}"/><ellipse class="apb-kf-crema" cx="179" cy="205" rx="36" ry="4" fill="${crema}" style="${t1}"/></g>` : ""
    }${done ? `<g transform="translate(0 ${h})"><rect x="140" y="204" width="80" height="80" fill="${liquid}"/><ellipse cx="179" cy="205" rx="36" ry="4" fill="${crema}"/></g>` : ""}</g><path d="M145 140 H213" stroke="#fff" stroke-width="2"/>`
  }${
    done ? `<circle class="apb-kf-drip" cx="171" cy="75" r="2.2" fill="${stream}" style="--dy:${125 + h}px"/><circle class="apb-kf-drip" cx="187" cy="75" r="2.2" fill="${stream}" style="--dy:${125 + h}px;animation-delay:.9s"/><path class="apb-kf-steam" d="M168 132 q-6 -10 0 -20 q6 -10 0 -20" fill="none" stroke="#F4EFEA" stroke-width="2.5" stroke-linecap="round"/><path class="apb-kf-steam" d="M186 130 q-6 -10 0 -20 q6 -10 0 -20" fill="none" stroke="#F4EFEA" stroke-width="2.5" stroke-linecap="round" style="animation-delay:1.6s"/><path class="apb-kf-steam" d="M177 134 q-5 -8 0 -16 q5 -8 0 -16" fill="none" stroke="#F4EFEA" stroke-width="2" stroke-linecap="round" style="animation-delay:3.1s"/>` : ""
  }</svg>`;
  const disp = off ? "" : heating ? ctx.t("Skyller …") : brewing || done ? name : m.progName ? name : ctx.t("Vælg drik");
  const txt = disp ? `<span class="apb-disp" style="left:114px;top:9px;width:130px;height:17px;font-size:9.5px;font-weight:700;color:#F2C48B">${esc(disp)}</span>` : "";
  let over = pillEl(pillText(ctx, a, m), dotOf(m, "#F59E0B"), false, "left:14px;top:44px");
  if (heating || brewing) {
    const phase = heating ? ctx.t("Varmer op") : milk && p < 0.42 ? ctx.t("Mælkeskum") : name;
    const pr = m.progress != null && (brewing || m.progress > 0) ? m.progress : null;
    const left = m.left != null && m.left > 0 ? (m.left < 2 ? ctx.t("{n} s", { n: Math.max(1, Math.round(m.left * 60)) }) : ctx.t("{m} min", { m: Math.round(m.left) })) : pr != null ? `${Math.round(pr)} %` : "";
    over += `<div class="apb-kf-busy"><span>${esc(phase)}</span>${left ? `<b>${esc(left)}</b>` : ""}${pr != null ? `<span class="apb-kf-bar"><i style="width:${clamp(pr, 2, 100)}%"></i></span>` : ""}</div>`;
  }
  return { h: 230, bg: "radial-gradient(110% 90% at 50% 100%,#5A3424 0%,#2A1A14 72%)", body, txt, over };
}

/* ---- Opvaskemaskine: inside the machine; spray arms and droplets while it washes, steam while it dries, the moon
   when it waits for the night. */
const DISH_PHASES = ["Forvask", "Vask", "Skyl", "Tørring"];
function dishScene(ctx, a, m) {
  const busy = m.running || m.mode === "paused", planned = m.mode === "planned", off = m.mode === "off" || m.offline;
  const p = m.progress;
  const idx = m.mode === "done" ? 4 : busy ? (p == null ? 1 : p < 10 ? 0 : p < 55 ? 1 : p < 80 ? 2 : 3) : -1;
  const washing = m.mode === "run" && idx < 3, drying = (m.mode === "run" && idx === 3) || m.mode === "done";
  const drop = (x, y, r, dx, d) => `<circle class="apb-op-drop" cx="${x}" cy="${y}" r="${r}" style="--dx:${dx}px;animation-delay:${d}s"/>`;
  const steamP = (x, d) => `<path class="apb-op-steam" d="M${x} 60 q-6 -10 0 -20 q6 -10 0 -20" fill="none" stroke="#E6EEF8" stroke-width="3" stroke-linecap="round" style="animation-delay:${d}s"/>`;
  const body = `${svgO(230, washing ? "" : "apb-op-off")}<defs><linearGradient id="apb-op-wall" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3A4566"/><stop offset=".5" stop-color="#2C3656"/><stop offset="1" stop-color="#3A4566"/></linearGradient></defs><g transform="translate(39 6) scale(.78)">
<rect x="40" y="18" width="278" height="206" rx="10" fill="url(#apb-op-wall)"/><ellipse cx="179" cy="26" rx="90" ry="8" fill="#FFF3D6" opacity="${busy ? 0.5 : off ? 0 : 0.15}"/>${washing ? `<rect class="apb-op-mist" x="44" y="22" width="270" height="198" rx="8" fill="#9CC8F5" opacity=".14"/>` : ""}
<path d="M58 104 H300" stroke="#8C97B8" stroke-width="3"/><path d="M58 104 V96 M300 104 V96" stroke="#8C97B8" stroke-width="3"/><g fill="#C9D9EE" opacity=".85"><path d="M74 62 h22 l-4 40 h-14z"/><path d="M104 62 h22 l-4 40 h-14z"/><path d="M134 62 h22 l-4 40 h-14z"/></g><g fill="#E9E4F2"><rect x="176" y="72" width="28" height="30" rx="5"/><rect x="212" y="72" width="28" height="30" rx="5"/><rect x="248" y="72" width="28" height="30" rx="5"/></g>
<g transform="translate(179 112) scale(1 .22)"><g class="apb-op-spin" style="animation-duration:2.6s"><rect x="-92" y="-6" width="184" height="12" rx="6" fill="#8C97B8"/></g></g>
<path d="M56 196 H302" stroke="#8C97B8" stroke-width="3"/><g fill="#F4F1FA" stroke="#C9C3DA" stroke-width="1.5"><ellipse cx="80" cy="160" rx="9" ry="34"/><ellipse cx="104" cy="160" rx="9" ry="34"/><ellipse cx="128" cy="160" rx="9" ry="34"/><ellipse cx="152" cy="160" rx="9" ry="34"/><ellipse cx="176" cy="164" rx="8" ry="30"/><ellipse cx="198" cy="164" rx="8" ry="30"/></g><g fill="#DCD6E8"><rect x="226" y="146" width="56" height="44" rx="8"/></g>
<g transform="translate(179 208) scale(1 .22)"><g class="apb-op-spin"><rect x="-104" y="-7" width="208" height="14" rx="7" fill="#9AA6C8"/><circle r="11" fill="#7F8AAE"/></g></g>${
    washing ? `<g fill="#9CC8F5">${drop(96, 204, 2.2, -6, 0)}${drop(140, 204, 2, 4, 0.4)}${drop(214, 204, 2.2, -4, 0.8)}${drop(262, 204, 2, 6, 1.1)}${drop(120, 114, 1.8, -5, 0.2)}${drop(240, 114, 1.8, 5, 0.9)}</g>` : ""
  }${drying ? steamP(110, 0) + steamP(190, 1.7) + steamP(260, 3.2) : ""}${planned ? `<rect x="40" y="18" width="278" height="206" rx="10" fill="#0E1326" opacity=".55"/><path class="apb-op-moon" d="M196 98 a26 26 0 1 1 -22 -40 a20 20 0 0 0 22 40z" fill="#F7E7B0"/>` : ""}${off && !planned ? `<rect x="40" y="18" width="278" height="206" rx="10" fill="#0E1326" opacity=".6"/>` : ""}</g></svg>`;
  const stateTxt = m.mode === "run" && idx >= 0 && idx < 4 && p != null ? ctx.t(DISH_PHASES[idx]) : m.mode === "done" ? ctx.t("Færdig og tør") : pillText(ctx, a, m);
  let over = pillEl(stateTxt, dotOf(m, "#5BA8E6"), false);
  if (m.progName && !off) over += `<span class="apb-chip">${esc(m.progName)}</span>`;
  const info = Cheap.progInfo(a, m.progKey || "");
  let l = "", r = "";
  if (m.offline) l = seenText(ctx, m.seen);
  else if (busy) {
    if (m.left != null) l = leftWords(ctx, m.left);
    const f = finishOf(m);
    if (f) r = ctx.t("færdig {time}", { time: ctx.fmt.time(f) });
  } else if (planned) {
    l = m.planStart ? ctx.t("Starter {time}", { time: ctx.fmt.time(m.planStart) }) + (m.planEnd ? " · " + ctx.t("færdig {time}", { time: ctx.fmt.time(m.planEnd) }) : "") : ctx.t("Starter senere");
  } else if (m.mode === "done") l = ctx.t("Døren kan åbnes");
  else if (off) l = ctx.t("Tænd for at vælge program");
  else if (m.progKey && info?.min) {
    l = `${info.est ? ctx.t("ca.") + " " : ""}${info.min >= 60 ? ctx.t("{h} t {m} min", { h: Math.floor(info.min / 60), m: info.min % 60 }) : ctx.t("{m} min", { m: info.min })}`;
    r = ctx.t("færdig {time} ved start nu", { time: ctx.fmt.time(new Date(Date.now() + info.min * 60000)) });
  }
  const seg = (i) => `<i style="background:${m.mode === "done" || (busy && i < idx) ? "#9CC8F5" : busy && i === idx ? "#fff" : "rgba(255,255,255,.2)"}"></i>`;
  over += `<div class="apb-bar apb-op-bar"><div><span>${esc(l)}</span><span>${esc(r)}</span></div><span class="apb-op-seg">${[0, 1, 2, 3].map(seg).join("")}</span></div>`;
  return { h: 230, bg: "linear-gradient(180deg,#26314F 0%,#1A2238 100%)", body, over };
}

/* ---- Ovn: through the door glass; the cavity glows with its real temperature, the fan turns with hot air, heat and
   steam rise. */
function ovenScene(ctx, a, m) {
  const run = m.mode === "run", off = m.mode === "off" || m.offline || m.mode === "planned";
  const t = m.temp, set = sibNum(ctx, m, "number", /setpoint_temperature|target_temperature|ønsket/) ?? sibNum(ctx, m, "sensor", /setpoint_temperature/);
  const key = String(m.progKey || "").toLowerCase();
  const fan = run && !/top_bottom|bottom_heating|grill|over_?under/.test(key);
  const steam = run && /steam|damp/.test(key);
  const ready = run && t != null && set != null && t >= set - 2;
  const glow = t != null ? clamp((t - 23) / 200, 0.04, 1) : run ? 0.6 : 0.04;
  const heatP = (x, y, d) => `<path class="apb-ov-heat" d="M${x} ${y} q-4 -6 0 -12 q4 -6 0 -12" fill="none" stroke="#FFC46B" stroke-width="2" stroke-linecap="round" style="animation-delay:${d}s"/>`;
  const body = `${svgO(240, (run ? "" : "apb-ov-off") + (fan ? "" : " apb-ov-nofan"))}<defs><radialGradient id="apb-ov-int" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#FFB547"/><stop offset=".55" stop-color="#C2410C" stop-opacity=".55"/><stop offset="1" stop-color="#1A1222" stop-opacity="0"/></radialGradient></defs>
<rect x="30" y="44" width="298" height="158" rx="16" fill="#2A2740" stroke="#3D3858" stroke-width="2"/><circle cx="54" cy="57" r="7" fill="#3D3858"/><circle cx="304" cy="57" r="7" fill="#3D3858"/><rect x="136" y="49" width="86" height="16" rx="4" fill="#120F1F"/><rect x="90" y="71" width="178" height="4" rx="2" fill="#8C87A3"/><rect x="46" y="80" width="266" height="112" rx="10" fill="#1A1222"/>
<g opacity="${glow.toFixed(2)}"><rect class="apb-ov-glow" x="46" y="80" width="266" height="112" rx="10" fill="url(#apb-ov-int)"/></g>
<g class="apb-ov-fan" opacity=".35"><circle cx="179" cy="122" r="26" fill="none" stroke="#B9A8C9" stroke-width="2"/><path d="M179 122 L179 99 M179 122 L202 122 M179 122 L179 145 M179 122 L156 122" stroke="#B9A8C9" stroke-width="5" stroke-linecap="round"/></g>
<ellipse cx="179" cy="86" rx="24" ry="3" fill="#FFE2A8" opacity="${off ? 0.08 : 0.55}"/><line x1="56" y1="166" x2="302" y2="166" stroke="#6B5A7A" stroke-width="2"/><rect x="108" y="160" width="142" height="6" rx="2" fill="#7A6A80"/><ellipse cx="179" cy="153" rx="40" ry="11" fill="#8B4A2B"/><ellipse cx="172" cy="149" rx="22" ry="4" fill="#B5683D" opacity=".8"/>${
    sibBy(ctx, m, "sensor", /meat_probe|probe|stegetermometer|kernetemp/) ? `<path d="M204 147 Q 258 118 310 104" fill="none" stroke="#C9C3D6" stroke-width="2" stroke-linecap="round"/>` : ""
  }${
    run ? heatP(156, 138, 0) + heatP(180, 136, 1.1) + heatP(204, 138, 2.2) : ""
  }${steam ? `<g><circle class="apb-ov-steam" cx="140" cy="112" r="9" fill="#F3EEF8"/><circle class="apb-ov-steam" cx="222" cy="108" r="11" fill="#F3EEF8" style="animation-delay:1.8s"/><circle class="apb-ov-steam" cx="184" cy="104" r="8" fill="#F3EEF8" style="animation-delay:3.4s"/></g>` : ""}<path d="M60 186 L120 84" stroke="#fff" stroke-width="10" opacity=".05"/></svg>`;
  const txt = !off && t != null ? `<span class="apb-disp" style="left:136px;top:49px;width:86px;height:16px;font-size:11px;font-weight:700;color:#FFB547">${esc(deg(ctx, Math.round(t)))}</span>` : `<span class="apb-disp" style="left:136px;top:49px;width:86px;height:16px"></span>`;
  const stateTxt = run && set != null && t != null ? (ready ? ctx.t("Steger") : ctx.t("Forvarmer")) : pillText(ctx, a, m);
  const col = m.mode === "off" ? "#8C87A3" : m.mode === "paused" ? "#F59E0B" : run ? (ready || set == null ? "#2FB57A" : "#FFB547") : dotOf(m);
  let over = `<div class="apb-top">${pillEl(stateTxt, col, false, "position:static")}${!off && m.progName ? `<span class="apb-ov-prog">${esc(m.progName)}</span>` : ""}</div>`;
  let line = "", right = "";
  if (m.offline) line = seenText(ctx, m.seen);
  else if (t != null) line = off || !run ? (t > 25 ? ctx.t("Køler af · {t}", { t: deg(ctx, Math.round(t)) }) : ctx.t("Kold · {t}", { t: deg(ctx, Math.round(t)) })) : set != null ? ctx.t("{t} af {s}", { t: deg(ctx, Math.round(t)), s: deg(ctx, set) }) : deg(ctx, Math.round(t));
  if (m.mode === "planned") right = m.planStart ? ctx.t("Starter {time}", { time: ctx.fmt.time(m.planStart) }) : "";
  else if (run || m.mode === "paused") {
    const f = finishOf(m);
    right = f ? ctx.t("færdig {time}", { time: ctx.fmt.time(f) }) : run && set != null && !ready ? ctx.t("tiden starter, når den er varm") : "";
  }
  const pct = run || m.mode === "paused" ? (set != null && t != null ? ((t - 23) / Math.max(1, set - 23)) * 100 : m.progress) : null;
  over += `<div class="apb-ov-foot"><div><span>${esc(line)}</span><span>${esc(right)}</span></div><span class="apb-ov-track"><i style="width:${pct != null ? clamp(pct, 0, 100).toFixed(0) : 0}%"></i></span></div>`;
  return { h: 240, bg: "radial-gradient(110% 90% at 50% 100%,#3A2A3E 0%,#1B1730 70%)", body, txt, over };
}

/* ---- Airfryer (0.45): the fryer on the counter; through the drawer's window the basket with the food, the hot air
   going round and an orange glow while it cooks, steam from its back; the display shows the minutes left */
function airfryerScene(ctx, a, m) {
  const run = m.mode === "run", warm = m.mode === "done", off = m.mode === "off" || m.offline || m.mode === "planned";
  const set = sibNum(ctx, m, "number", /target_temperature|temperature|temperatur/);
  const air = (d) => `<path class="apb-af-air" d="M150 150 q-18 -16 0 -32 q18 -16 36 0 q18 16 0 32" fill="none" stroke="#FFC46B" stroke-width="2.4" stroke-linecap="round" style="animation-delay:${d}s"/>`;
  const steam = (x, d) => `<path class="apb-ov-heat" d="M${x} 46 q-5 -8 0 -16 q5 -8 0 -16" fill="none" stroke="#E9E4F2" stroke-width="2.4" stroke-linecap="round" style="animation-delay:${d}s"/>`;
  const body = `${svgO(240, run ? "" : "apb-ov-off")}<rect x="0" y="206" width="${SW}" height="34" fill="#2B2534"/><rect x="0" y="204" width="${SW}" height="4" fill="#3B3448"/>
<ellipse cx="179" cy="206" rx="92" ry="7" fill="#000" opacity=".35"/><rect x="104" y="56" width="150" height="150" rx="30" fill="#17161D" stroke="#2E2B3A" stroke-width="2"/><rect x="134" y="66" width="90" height="24" rx="8" fill="#08080B"/>
<rect x="116" y="104" width="126" height="94" rx="18" fill="#232130"/><rect x="128" y="114" width="102" height="54" rx="10" fill="#0E0D14"/>
<g opacity="${run ? 1 : warm ? 0.45 : 0.08}"><rect class="apb-ov-glow" x="128" y="114" width="102" height="54" rx="10" fill="#FF8A2B" opacity=".45"/></g>
<path d="M138 160 h82 l-6 6 h-70z" fill="#4A4553"/>${[0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="${144 + i * 10}" y="${146 - (i % 3) * 3}" width="5" height="${16 + (i % 2) * 4}" rx="2" fill="#E3A94A" transform="rotate(${(i % 3) * 14 - 14} ${146 + i * 10} 154)"/>`).join("")}
${run ? air(0) + air(1.2) : ""}<rect x="150" y="176" width="58" height="10" rx="5" fill="#8C87A3"/>${run || warm ? steam(160, 0) + steam(180, 1.1) + steam(198, 2.2) : ""}<path d="M118 196 L150 112" stroke="#fff" stroke-width="8" opacity=".04"/></svg>`;
  const shown = m.left != null && m.left > 0 && !off ? ctx.t("{m} min", { m: Math.round(m.left) }) : !off && set != null ? deg(ctx, set) : "";
  const txt = `<span class="apb-disp" style="left:134px;top:66px;width:90px;height:24px;font-size:12px;font-weight:800;color:#FFB547">${esc(shown)}</span>`;
  let over = `<div class="apb-top">${pillEl(pillText(ctx, a, m), run ? "#FF8A2B" : dotOf(m), false, "position:static")}${!off && m.progName ? `<span class="apb-ov-prog">${esc(m.progName)}</span>` : ""}</div>`;
  const f = finishOf(m);
  const line = m.offline ? seenText(ctx, m.seen) : run && set != null ? deg(ctx, set) : warm ? ctx.t("Holder varmt") : "";
  const right = run && f ? ctx.t("færdig {time}", { time: ctx.fmt.time(f) }) : "";
  over += `<div class="apb-ov-foot"><div><span>${esc(line)}</span><span>${esc(right)}</span></div><span class="apb-ov-track"><i style="width:${run && m.progress != null ? clamp(m.progress, 0, 100).toFixed(0) : 0}%"></i></span></div>`;
  return { h: 240, bg: "radial-gradient(110% 90% at 50% 100%,#3A2A30 0%,#1B1720 70%)", body, txt, over };
}

/* ---- Kogeplade: seen from above; the zones glow with their level, the pot boils, the pan sizzles, steam rises. */
function hobScene(ctx, a, m) {
  const on = m.mode === "run" || m.mode === "paused";
  // The zones' real levels where the hob tells them (power level sensors/selects), else an even glow while it is on.
  const lv = m.sibs.filter((id) => /power_?level|effekt_?trin|heat_?level/.test(`${id} ${tkOf(ctx, id)}`.toLowerCase())).map((id) => {
    const s = String(stOf(ctx, id)?.state || ""), v = num(s.replace(/^.*?(\d+)$/, "$1"));
    return v != null ? clamp(v, 0, 9) : /off|inactive/.test(s) ? 0 : null;
  }).filter((v) => v != null);
  const known = lv.length > 0;
  const L = !on ? { F: 0, M: 0, R: 0, RR: 0 } : known ? { F: lv[0] || 0, M: Math.round((lv[0] || 0) * 0.55), R: Math.round((lv[0] || 0) * 0.12), RR: lv[1] || 0 } : { F: 7, M: 4, R: 1, RR: 5 };
  const op = (l) => `opacity:${(l / 9).toFixed(2)}`;
  const bub = (x, y, r, d, f = "#BFD6F2") => `<circle class="apb-kp-bub" cx="${x}" cy="${y}" r="${r}" fill="${f}" style="animation-delay:${d}s"/>`;
  const st = (x, y, w, d) => `<path class="apb-kp-steam" d="M${x} ${y} q-6 -10 0 -20 q6 -10 0 -20" fill="none" stroke="#F3EEF8" stroke-width="${w}" stroke-linecap="round" style="animation-delay:${d}s"/>`;
  const body = `${svgO(236, on ? "" : "apb-kp-off")}<defs><radialGradient id="apb-kp-heat"><stop offset=".55" stop-color="#FF7A3D"/><stop offset=".8" stop-color="#E4572E" stop-opacity=".6"/><stop offset="1" stop-color="#E4572E" stop-opacity="0"/></radialGradient><linearGradient id="apb-kp-band" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#E4572E" stop-opacity="0"/><stop offset=".5" stop-color="#FF7A3D"/><stop offset="1" stop-color="#E4572E" stop-opacity="0"/></linearGradient></defs>
<rect x="12" y="44" width="334" height="182" rx="14" fill="#141220" stroke="#3A3550" stroke-width="2"/><rect x="30" y="58" width="120" height="154" rx="14" fill="none" stroke="#3A3550" stroke-width="2"/>
<rect class="apb-kp-z" x="34" y="160" width="112" height="48" rx="10" fill="url(#apb-kp-band)" style="${op(L.F)}"/><rect class="apb-kp-z" x="34" y="111" width="112" height="48" rx="6" fill="url(#apb-kp-band)" style="${op(L.M)}"/><rect class="apb-kp-z" x="34" y="62" width="112" height="48" rx="10" fill="url(#apb-kp-band)" style="${op(L.R)}"/>
<circle class="apb-kp-z" cx="262" cy="98" r="56" fill="url(#apb-kp-heat)" style="${op(L.RR)}"/><circle cx="262" cy="98" r="44" fill="none" stroke="#3A3550" stroke-width="2"/><circle class="apb-kp-z" cx="262" cy="98" r="44" fill="none" stroke="#FF7A3D" stroke-width="3" style="${op(L.RR)}"/><circle cx="262" cy="176" r="30" fill="none" stroke="#3A3550" stroke-width="2"/>
<circle cx="90" cy="170" r="40" fill="#9AA0B5"/><circle cx="90" cy="170" r="35" fill="#4E6E9E"/>${bub(76, 160, 5, 0)}${bub(102, 176, 4, 0.3)}${bub(92, 156, 5.5, 0.6)}${bub(72, 182, 4, 0.9)}${bub(88, 186, 4.5, 0.15)}${bub(108, 160, 3.5, 0.75)}${bub(84, 170, 6, 1.05, "#D6E6F8")}${bub(104, 190, 3, 0.45)}
<rect x="40" y="166" width="10" height="8" rx="3" fill="#7C8296"/><rect x="130" y="166" width="10" height="8" rx="3" fill="#7C8296"/><circle cx="262" cy="98" r="38" fill="#2E2A3A" stroke="#5A5470" stroke-width="4"/><rect x="298" y="93" width="44" height="10" rx="5" fill="#3D3858"/><ellipse class="apb-kp-oil" cx="254" cy="92" rx="18" ry="9" fill="#F2C46B" opacity=".45"/><circle cx="270" cy="104" r="9" fill="#8B4A2B"/><circle cx="248" cy="106" r="7" fill="#8B4A2B"/>${st(80, 128, 4, 0)}${st(98, 128, 4, 1.9)}${st(89, 132, 3, 3.7)}</svg>`;
  const lbl = (top, v, hot) => `<span class="apb-kp-lv" style="top:${top}px;color:${hot ? "#FFB08A" : "#C9B8D6"}">${v}</span>`;
  const txt = on && known ? lbl(178, L.F, true) + lbl(128, L.M, false) + lbl(78, L.R, false) : "";
  const zones = known ? lv.filter((v) => v > 0).length : 0;
  let over = `<div class="apb-top">${pillEl(on && zones > 1 ? ctx.t("{n} zoner i brug", { n: zones }) : pillText(ctx, a, m), on ? "#FF7A3D" : dotOf(m), false, "position:static")}`;
  // The cooker hood above it, when the family has one: its own state.
  const hood = (ctx.data?.appliances || []).find((x) => x && x.kind === "hood" && x.entity);
  if (hood) {
    const hm2 = boardModel(ctx, hood, { watch: false });
    const step = hm2.fanPct ? Math.max(1, Math.round(hm2.fanPct / (num(hm2.fs?.attributes?.percentage_step) || 25))) : 0;
    const w = hm2.offline ? ctx.t("Emhætte svarer ikke") : step ? ctx.t("Emhætte trin {n}", { n: step }) : ctx.t("Emhætte slukket");
    over += `<span class="apb-kp-hood"><svg class="${step && !hm2.offline ? "apb-kp-fan" : ""}" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 12c0-5 2-8 5-8 2 0 3 2 2 4-1 3-4 4-7 4zM12 12c5 0 8 2 8 5 0 2-2 3-4 2-3-1-4-4-4-7zM12 12c0 5-2 8-5 8-2 0-3-2-2-4 1-3 4-4 7-4zM12 12c-5 0-8-2-8-5 0-2 2-3 4-2 3 1 4 4 4 7z"/></svg>${esc(w)}</span>`;
  }
  over += "</div>";
  return { h: 236, bg: "#2A2638", body, txt, over };
}

/* ---- Emhætte: the hood over the hob; the fan turns with its step, steam is drawn up (or drifts when it is off), the
   light falls on the hob. */
function hoodScene(ctx, a, m) {
  const dead = m.offline;
  const stepW = num(m.fs?.attributes?.percentage_step) || 25;
  const step = m.fanPct ? clamp(Math.round(m.fanPct / stepW), 1, 4) : 0;
  const fanD = { 0: 2, 1: 2.6, 2: 1.6, 3: 1.0, 4: 0.7 }[step], rise = { 0: 7, 1: 5, 2: 4, 3: 3.2, 4: 2.6 }[step];
  const hob = (ctx.data?.appliances || []).find((x) => x && x.kind === "hob" && x.entity);
  const cooking = !!hob && AP.status(ctx, hob).key === "run";
  const steamOn = !dead && (step > 0 || cooking);
  const ls = stOf(ctx, m.light);
  const k = num(ls?.attributes?.color_temp_kelvin);
  const tt = k != null ? clamp((k - 2700) / 3800, 0, 1) : 0.3;
  const mix = (x, y) => Math.round(x + (y - x) * tt);
  const lc = `rgb(${mix(255, 207)},${mix(196, 228)},${mix(107, 255)})`;
  const sensor = m.sibs.some((id) => domOf(id) === "sensor" && catOf(ctx, id) !== "diagnostic");
  const puff = (x, y, r, dx, d) => `<circle class="apb-eh-steam" cx="${x}" cy="${y}" r="${r}" fill="url(#apb-eh-puff)" style="--dx:${dx}px;animation-delay:${d}s"/>`;
  const body = `${svgO(240, dead ? "apb-eh-dead" : step ? "" : "apb-eh-nofan")}<defs><radialGradient id="apb-eh-puff"><stop offset="0" stop-color="#F6F2FA" stop-opacity=".95"/><stop offset=".6" stop-color="#F6F2FA" stop-opacity=".45"/><stop offset="1" stop-color="#F6F2FA" stop-opacity="0"/></radialGradient><linearGradient id="apb-eh-light" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lc}" stop-opacity=".55"/><stop offset="1" stop-color="${lc}" stop-opacity="0"/></linearGradient></defs>
<g style="--f:${fanD}s;--d:${rise}s"><path d="M-200 60 H558 M-200 100 H558 M-200 140 H558 M60 40 V196 M140 40 V196 M220 40 V196 M300 40 V196" stroke="rgba(255,255,255,.04)"/><polygon points="112,88 246,88 292,198 66,198" fill="url(#apb-eh-light)" opacity="${m.lightOn ? 1 : 0}"/>
<rect x="154" y="0" width="50" height="44" fill="#9A95AE"/><path d="M100 42 H258 L284 80 H74 Z" fill="#C3BED3" stroke="#8C87A3" stroke-width="2"/><rect x="74" y="80" width="210" height="8" rx="2" fill="#6B6685"/><circle cx="179" cy="60" r="15" fill="#2E2A40"/><g class="apb-eh-fan"><path d="M179 60 l0 -12 a5 5 0 0 1 5 5z M179 60 l12 0 a5 5 0 0 1 -5 5z M179 60 l0 12 a5 5 0 0 1 -5 -5z M179 60 l-12 0 a5 5 0 0 1 5 -5z" fill="#B9B4C9"/></g>
<rect x="120" y="84" width="40" height="3" rx="1.5" fill="${lc}" opacity="${m.lightOn ? 1 : 0.15}"/><rect x="198" y="84" width="40" height="3" rx="1.5" fill="${lc}" opacity="${m.lightOn ? 1 : 0.15}"/>${
    sensor ? `<rect x="300" y="110" width="22" height="22" rx="6" fill="#E9E6F2"/><circle cx="311" cy="121" r="4" fill="${dead ? "#8C87A3" : "#2FB57A"}"/>${dead ? "" : `<circle class="apb-eh-ping" cx="311" cy="121" r="6" fill="none" stroke="#2FB57A" stroke-width="2"/><polygon points="311,121 150,150 236,186" fill="#2FB57A" opacity=".07"/>`}` : ""
  }<rect x="-200" y="198" width="758" height="42" fill="#4A3F55"/><rect x="84" y="194" width="192" height="5" rx="2" fill="#141220"/><rect x="116" y="150" width="74" height="44" rx="6" fill="#9AA0B5"/><rect x="112" y="148" width="82" height="6" rx="3" fill="#7C8296"/><rect x="210" y="184" width="58" height="10" rx="4" fill="#3D3858"/><rect x="266" y="186" width="34" height="5" rx="2.5" fill="#3D3858"/>${
    steamOn ? puff(134, 140, 15, 34, 0) + puff(152, 138, 17, 22, 0.5) + puff(170, 140, 14, 8, 1) + puff(186, 142, 13, -4, 1.5) + puff(144, 144, 12, 28, 2) + puff(164, 146, 16, 14, 2.5) + puff(232, 176, 12, -46, 1.2) + puff(246, 178, 10, -58, 3) : ""
  }</g></svg>`;
  const auto = sibOn(ctx, m, "switch", /auto/);
  const stateTxt = dead ? `${ctx.t("Svarer ikke")} · ${seenText(ctx, m.seen).replace(/^./, (c) => c.toLowerCase())}` : step ? (auto ? ctx.t("Automatik · trin {n}", { n: step }) : ctx.t("Trin {n}", { n: step })) : ctx.t("Suget er slukket");
  const panId = sibBy(ctx, m, "sensor", /pan|pande/), aqId = sibBy(ctx, m, "sensor", /air_?quality|luftkvalitet|aqi/);
  const chip = dead ? ctx.t("Ingen målinger") : panId ? ctx.t("Pande {t}", { t: deg(ctx, Math.round(num(stOf(ctx, panId).state))) }) : aqId ? ctx.t("Luft {v}", { v: AP.fmtState(ctx, stOf(ctx, aqId)) }) : "";
  const over = `<div class="apb-top">${pillEl(stateTxt, step ? "#B9A8FF" : "#8C87A3", false, "position:static")}${chip ? `<span class="apb-glass">${esc(chip)}</span>` : ""}</div>`;
  return { h: 240, bg: "linear-gradient(180deg,#2B2440,#3B2F48)", body, over, self: true };
}

/* ---- Køleskab / Fryser: calm and cold; air and mist move faster with super cooling/freezing, the light is on while
   the door is open. */
/* The door: the appliance's own door sensor (its main entity or one of its device's). */
function doorOpen(ctx, m) {
  if (m.door) return true;
  const main = stOf(ctx, m.a.entity);
  if (domOf(m.a.entity) === "binary_sensor" && /door|opening/.test(String(main?.attributes?.device_class || "")) && main.state === "on") return true;
  return sibOn(ctx, m, "binary_sensor", /door|dør/);
}
function fridgeScene(ctx, a, m) {
  const sup = sibOn(ctx, m, "switch", /super/);
  const open = doorOpen(ctx, m);
  const setId = sibBy(ctx, m, "number", /setpoint|target|ønsket/);
  const shown = setId ? num(stOf(ctx, setId).state) : m.temp;
  const d = sup ? 3.6 : 7;
  const air = (dd, x) => `<path class="apb-ks-air" d="${x}" style="--d:${d}s;animation-delay:${dd}s"/>`;
  const spark = (p, dl) => `<path class="apb-ks-spark" d="${p}"${dl ? ` style="animation-delay:${dl}s"` : ""}/>`;
  const body = `${svgO(230)}<defs><linearGradient id="apb-ks-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#E4EEF8"/></linearGradient></defs>
<rect x="22" y="14" width="212" height="206" rx="14" fill="#C2D3E6"/><rect x="30" y="22" width="196" height="190" rx="9" fill="url(#apb-ks-grad)"/><g transform="translate(128 36)"><circle r="10" fill="#E1EAF4" stroke="#B5C6DA" stroke-width="2"/><g class="apb-ks-fan" style="--f:${sup ? "1.4s" : "3.2s"}"><path d="M0 -7 L2 0 L0 7 L-2 0Z M-7 0 L0 -2 L7 0 L0 2Z" fill="#8FA6C2"/></g></g>
<g fill="none" stroke="#9CC8F5" stroke-width="2" stroke-linecap="round">${air(0, "M70 52 q6 10 0 20")}${air(d * 0.35, "M120 54 q-6 10 0 20")}${air(d * 0.7, "M176 52 q6 10 0 20")}${air(d * 0.2, "M96 104 q-5 9 0 18")}${air(d * 0.55, "M196 104 q5 9 0 18")}</g>
<path d="M32 92 H224 M32 140 H224" stroke="#B9D0E8" stroke-width="3"/><rect x="46" y="64" width="22" height="28" rx="4" fill="#F2C48B"/><rect x="46" y="60" width="22" height="6" rx="2" fill="#C88A55"/><path d="M78 92 V62 l10 -8 l10 8 V92z" fill="#FFFFFF" stroke="#C9D9EE" stroke-width="1.5"/><rect x="80" y="72" width="16" height="8" fill="#5BA8E6"/><rect x="150" y="70" width="40" height="22" rx="6" fill="#FCE7B0"/><path d="M150 76 h40" stroke="#E8C56A" stroke-width="2"/>
<ellipse cx="66" cy="128" rx="18" ry="11" fill="#FFF7E0" stroke="#E8DDC0" stroke-width="1.5"/><path d="M100 140 l26 -22 v22z" fill="#F7D774"/><rect x="146" y="104" width="12" height="36" rx="5" fill="#9DD0B6"/><rect x="164" y="110" width="12" height="30" rx="5" fill="#E89A8A"/><rect x="182" y="100" width="12" height="40" rx="5" fill="#B9D7F2"/>
<rect x="34" y="150" width="188" height="58" rx="8" fill="#DCEAF7" stroke="#B9D0E8" stroke-width="2"/><ellipse cx="72" cy="182" rx="20" ry="13" fill="#7CC38E"/><ellipse cx="104" cy="186" rx="14" ry="11" fill="#E4572E" opacity=".85"/><path d="M138 196 q24 -26 50 -8 q-20 18 -50 8z" fill="#F59E0B" opacity=".85"/><ellipse cx="196" cy="184" rx="12" ry="14" fill="#8BC34A" opacity=".9"/><rect x="34" y="150" width="188" height="20" rx="8" fill="#fff" opacity=".35"/>
<rect x="30" y="22" width="196" height="190" rx="9" fill="#1E3550" opacity="${open ? 0 : 0.22}"/><ellipse cx="128" cy="26" rx="80" ry="10" fill="#FFF6DA" opacity="${open ? 0.9 : 0}"/>
<g fill="#fff">${spark("M60 30 l1.5 4 l4 1.5 l-4 1.5 l-1.5 4 l-1.5 -4 l-4 -1.5 l4 -1.5z")}${spark("M206 96 l1.2 3 l3 1.2 l-3 1.2 l-1.2 3 l-1.2 -3 l-3 -1.2 l3 -1.2z", 2.2)}${spark("M150 158 l1.2 3 l3 1.2 l-3 1.2 l-1.2 3 l-1.2 -3 l-3 -1.2 l3 -1.2z", 3.8)}</g></svg>`;
  let over = `<div class="apb-ks-card"><span class="apb-ks-mode">${esc(sup ? ctx.t("Super-køl") : setId ? ctx.t("Indstillet") : ctx.t("Nu"))}</span><b>${esc(shown != null ? deg(ctx, shown) : "–")}</b><span class="apb-ks-sub">${esc(sup ? ctx.t("køler hårdt nu · slukker selv igen") : ctx.t("køler stille"))}</span></div>`;
  if (open) over += `<span class="apb-door">${esc(doorWords(ctx, m))}</span>`;
  if (m.offline) over += pillEl(`${ctx.t("Svarer ikke")} · ${seenText(ctx, m.seen).replace(/^./, (c) => c.toLowerCase())}`, "#8C87A3", true, "left:12px;top:12px");
  return { h: 230, bg: "linear-gradient(160deg,#EEF5FC 0%,#D3E4F5 100%)", body, over, tone: "light" };
}
function doorWords(ctx, m) {
  const id = sibBy(ctx, m, "binary_sensor", /door|dør/) || (domOf(m.a.entity) === "binary_sensor" ? m.a.entity : null);
  const lc = id ? +new Date(stOf(ctx, id)?.last_changed || "") : NaN;
  const min = Number.isFinite(lc) ? Math.floor((Date.now() - lc) / 60000) : null;
  return min != null && min >= 1 ? ctx.t("Dør åben {m} min", { m: min }) : ctx.t("Døren står åben");
}
function freezerScene(ctx, a, m) {
  const sup = sibOn(ctx, m, "switch", /super/), open = doorOpen(ctx, m);
  const setId = sibBy(ctx, m, "number", /setpoint|target|ønsket/);
  const shown = setId ? num(stOf(ctx, setId).state) : m.temp;
  const d = sup ? 5 : 9;
  const mist = (p, dl, x) => `<path class="apb-fr-mist" d="${p}" style="--d:${d}s;--x:${x}px;animation-delay:${dl}s"/>`;
  const spark = (p, dl) => `<path class="apb-fr-spark" d="${p}"${dl ? ` style="animation-delay:${dl}s"` : ""}/>`;
  const body = `${svgO(230)}<g transform="translate(-122 0)"><rect x="138" y="12" width="204" height="208" rx="14" fill="#C7D8EA"/><rect x="146" y="20" width="188" height="192" rx="9" fill="#EEF5FC"/>
<rect x="152" y="28" width="176" height="56" rx="8" fill="#D8E7F5"/><rect x="166" y="40" width="44" height="36" rx="6" fill="#F7F1E4"/><rect x="166" y="40" width="44" height="9" rx="4" fill="#E89A8A"/><path d="M222 76 q4 -28 24 -30 q20 2 22 30z" fill="#7CC38E" opacity=".9"/><path d="M276 76 l6 -32 h30 l4 32z" fill="#B9D7F2"/><rect x="152" y="28" width="176" height="56" rx="8" fill="#fff" opacity=".28"/>
<rect x="152" y="90" width="176" height="56" rx="8" fill="#D8E7F5"/><path d="M164 138 q2 -30 30 -32 q28 2 30 32z" fill="#F3C9A6"/><rect x="234" y="106" width="78" height="32" rx="6" fill="#E9E2F7"/><path d="M242 114 h62 M242 122 h50" stroke="#B9A8FF" stroke-width="3" stroke-linecap="round"/><rect x="152" y="90" width="176" height="56" rx="8" fill="#fff" opacity=".28"/>
<rect x="152" y="152" width="176" height="54" rx="8" fill="#D8E7F5"/><g fill="#9DD0B6"><circle cx="176" cy="190" r="6"/><circle cx="188" cy="186" r="6"/><circle cx="200" cy="191" r="6"/><circle cx="186" cy="196" r="6"/></g><rect x="222" y="166" width="94" height="32" rx="6" fill="#F6E3B0"/><rect x="152" y="152" width="176" height="54" rx="8" fill="#fff" opacity=".28"/>
<g stroke="#FFFFFF" stroke-width="1.6" stroke-linecap="round" opacity=".9"><path d="M156 29 l4 4 M162 29 l-2 5 M300 29 l4 4 M318 29 l-3 5 M156 91 l4 4 M314 91 l-3 5 M170 153 l3 4 M322 153 l-3 4"/></g>
<g fill="#fff">${spark("M168 30 l1.4 3.6 l3.6 1.4 l-3.6 1.4 l-1.4 3.6 l-1.4 -3.6 l-3.6 -1.4 l3.6 -1.4z")}${spark("M308 92 l1.4 3.6 l3.6 1.4 l-3.6 1.4 l-1.4 3.6 l-1.4 -3.6 l-3.6 -1.4 l3.6 -1.4z", 2.4)}${spark("M246 154 l1.2 3 l3 1.2 l-3 1.2 l-1.2 3 l-1.2 -3 l-3 -1.2 l3 -1.2z", 4.1)}</g>
<g fill="none" stroke="#DCEBFA" stroke-width="3" stroke-linecap="round">${mist("M176 84 q8 6 18 4", 0, 6)}${mist("M250 84 q8 6 18 4", d * 0.4, -5)}${mist("M206 146 q8 6 18 4", d * 0.2, 4)}${mist("M286 146 q8 6 18 4", d * 0.65, -6)}</g>${
    open ? `<rect x="146" y="20" width="188" height="192" rx="9" fill="#FFF6DA" opacity=".35"/>` : ""
  }</g></svg>`;
  let over = `<div class="apb-fr-card"><span class="apb-fr-mode">${esc(sup ? ctx.t("Super-frys") : setId ? ctx.t("Indstillet") : ctx.t("Nu"))}${sup ? `<svg class="apb-fr-flake" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#BFE0FF" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17M9 3.5l3 2 3-2M9 20.5l3-2 3 2"/></svg>` : ""}</span><b>${esc(shown != null ? deg(ctx, shown) : "–")}</b><span class="apb-fr-sub">${esc(sup ? ctx.t("fryser hårdt nu · slukker selv igen") : ctx.t("fryser roligt"))}</span></div>`;
  if (open) over += `<span class="apb-door" style="right:14px">${esc(doorWords(ctx, m))}</span>`;
  if (m.offline) over += pillEl(`${ctx.t("Svarer ikke")} · ${seenText(ctx, m.seen).replace(/^./, (c) => c.toLowerCase())}`, "#8C87A3", false, "left:12px;top:12px");
  return { h: 230, bg: "linear-gradient(170deg,#24415F 0%,#16283D 100%)", body, over };
}

/* ---- Vaskemaskine / Tørretumbler: the drum turns at ~50 rpm and reverses, the laundry is lifted and falls; water and
   suds while washing, a fast spin; warm air while drying. The phase from the machine where it tells it. */
function laundryPhase(ctx, a, m, dry) {
  if (m.mode === "done") return 3;
  if (!(m.running || m.mode === "paused")) return -1;
  const id = sibBy(ctx, m, "sensor", /process_phase|program_phase|phase|fase/);
  const s = id ? String(stOf(ctx, id).state).toLowerCase() : "";
  if (s) {
    if (dry) return /cool|køl/.test(s) ? 1 : /crease|wrinkle|knæk|anti/.test(s) ? 2 : /finish|end|færdig/.test(s) ? 3 : 0;
    return /spin|centrif|slyng/.test(s) ? 2 : /rinse|skyl/.test(s) ? 1 : /finish|end|færdig/.test(s) ? 3 : 0;
  }
  const p = m.progress;
  if (p == null) return 0;
  return dry ? (p < 92 ? 0 : 1) : p < 60 ? 0 : p < 85 ? 1 : 2;
}
const WASH_PH = ["Vask", "Skyl", "Centrifuger", "Færdig"], DRY_PH = ["Tørrer", "Køler af", "Knækbeskyttelse", "Færdig"];
function washerScene(ctx, a, m, card) {
  const running = m.running || m.mode === "paused", planned = m.mode === "planned", off = m.mode === "off" || m.offline;
  const ph = laundryPhase(ctx, a, m, false);
  const spin = m.mode === "run" && ph === 2;
  const water = running && ph < 2, suds = running && ph === 0;
  const bub = (x, y, r, d) => `<circle class="apb-vm-bub" cx="${x}" cy="${y}" r="${r}" fill="#fff"${d ? ` style="animation-delay:${d}s"` : ` opacity=".8"`}/>`;
  const body = `${svgO(230, (m.mode === "run" ? "" : "apb-vm-still") + (spin ? " apb-vm-spin" : ""))}<defs><clipPath id="apb-vm-clip"><circle cx="179" cy="140" r="64"/></clipPath><radialGradient id="apb-vm-in" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#4A5B80"/><stop offset="1" stop-color="#232C44"/></radialGradient></defs>
<rect x="69" y="12" width="220" height="240" rx="20" fill="#FBFBFD" stroke="#D7DCE6" stroke-width="1.5"/><rect x="69" y="12" width="220" height="40" rx="20" fill="#F0F2F7"/><circle cx="96" cy="32" r="11" fill="#fff" stroke="#C7CDD9" stroke-width="2"/><path d="M96 24v6" stroke="#8C93A6" stroke-width="2" stroke-linecap="round"/><rect x="140" y="21" width="110" height="22" rx="6" fill="#1B1730"/><rect x="262" y="24" width="16" height="16" rx="4" fill="#E4E8F0"/>
<circle cx="179" cy="140" r="80" fill="#E9ECF2" stroke="#C7CDD9" stroke-width="2"/><circle cx="179" cy="140" r="68" fill="#C9D2E0"/><g clip-path="url(#apb-vm-clip)"><rect x="110" y="70" width="140" height="140" fill="url(#apb-vm-in)"/>
<g class="apb-vm-drum"><circle cx="179" cy="140" r="52" fill="none" stroke="#5E6F94" stroke-width="2" stroke-dasharray="2 9"/><circle cx="179" cy="140" r="38" fill="none" stroke="#5E6F94" stroke-width="2" stroke-dasharray="2 9"/><rect x="173" y="76" width="12" height="16" rx="5" fill="#7D8DB0"/><rect x="173" y="76" width="12" height="16" rx="5" fill="#7D8DB0" transform="rotate(120 179 140)"/><rect x="173" y="76" width="12" height="16" rx="5" fill="#7D8DB0" transform="rotate(240 179 140)"/></g>
<g class="apb-vm-tumble"><path d="M150 186 q14 -20 32 -8 q12 10 -4 20 q-18 8 -28 -12z" fill="#E4568C"/><path d="M176 194 q18 -18 34 -4 q6 12 -12 16 q-16 2 -22 -12z" fill="#F5F1E6"/><path d="M160 172 q10 -12 24 -4 q8 8 -6 14 q-12 2 -18 -10z" fill="#5BA8E6"/><path d="M190 176 q12 -10 22 0 q4 10 -10 12 q-10 0 -12 -12z" fill="#F59E0B"/></g>${
    water ? `<path class="apb-vm-wave" d="M100 184 q12 -6 24 0 t24 0 t24 0 t24 0 t24 0 t24 0 t24 0 V220 H100z" fill="${ph === 1 ? "#A9D3F5" : "#6FB3EC"}" opacity=".5"/>` : ""
  }${suds ? bub(160, 196, 3, 0) + bub(196, 200, 2.4, 1.7) + bub(178, 204, 2, 3.1) : ""}</g><path d="M128 104 A64 64 0 0 1 200 78" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".45"/><rect x="256" y="128" width="10" height="26" rx="5" fill="#D7DCE6"/>${
    planned ? `<g class="apb-moon"><circle cx="322" cy="40" r="15" fill="#F5E7B8"/><circle cx="330" cy="34" r="13" fill="#1D2346"/></g><circle cx="30" cy="30" r="1.4" fill="#fff"/><circle cx="46" cy="70" r="1" fill="#fff"/><circle cx="312" cy="96" r="1.2" fill="#fff"/>` : ""
  }</svg>`;
  const info = Cheap.progInfo(a, m.progKey || "");
  const disp = running && m.left != null ? hmm(m.left) : planned && m.planStart ? ctx.t("START {time}", { time: hm(m.planStart) }) : off || running || m.mode === "done" ? "" : m.progKey && info?.min ? hmm(info.min) : "";
  const txt = `<span class="apb-disp" style="left:140px;top:21px;width:110px;height:22px;font-size:13px;color:#7FE0A8;letter-spacing:.04em">${esc(disp)}</span>`;
  const col = m.mode === "run" ? "#2FB57A" : m.mode === "paused" ? "#F59E0B" : planned ? "#B9A8FF" : dotOf(m);
  const over = pillEl(m.mode === "run" ? ctx.t("Vasker") : planned ? ctx.t("Planlagt") : pillText(ctx, a, m), col, true, "left:12px;top:12px");
  let strip = "";
  if (!card) {
    const inPh = m.progress != null ? clamp(ph === 0 ? m.progress / 60 : ph === 1 ? (m.progress - 60) / 25 : (m.progress - 85) / 15, 0.08, 1) : 0.5;
    const phs = WASH_PH.map((n, i) => `<span class="apb-ph${i === ph ? " on" : ""}"><i style="background:${i === ph && running ? `linear-gradient(90deg,#1F64B8 ${Math.round(inPh * 100)}%,#B7CFF5 ${Math.round(inPh * 100)}%)` : (running && i < ph) || m.mode === "done" ? "#1F64B8" : planned ? "rgba(255,255,255,.25)" : "#B7CFF5"}"></i><b>${esc(ctx.t(n))}</b></span>`).join("");
    let line = "";
    if (m.offline) line = seenText(ctx, m.seen);
    else if (running) line = [m.left != null ? leftWords(ctx, m.left) : "", finishOf(m) ? ctx.t("færdig {time}", { time: ctx.fmt.time(finishOf(m)) }) : ""].filter(Boolean).join(" · ");
    else if (planned) line = [m.planStart ? ctx.t("Starter {time}", { time: ctx.fmt.time(m.planStart) }) : "", m.planEnd ? ctx.t("færdig {time}", { time: ctx.fmt.time(m.planEnd) }) : ""].filter(Boolean).join(" · ");
    else if (m.mode === "done") line = ctx.t("Færdig – tøm den gerne");
    else if (m.progName) line = m.progName;
    strip = `<div class="apb-vm-ph${planned ? " dark" : ""}">${phs}</div><div class="apb-vm-line${planned ? " dark" : ""}">${esc(line)}</div>`;
  }
  const bg = planned ? "linear-gradient(180deg,#1D2346,#2B3466)" : off ? "#EEF0F4" : "linear-gradient(180deg,#E8F1FD,#D6E5F7)";
  return { h: 230, bg, body, txt, over, strip, tone: planned ? "" : "light" };
}
function dryerScene(ctx, a, m, card) {
  const running = m.running || m.mode === "paused", planned = m.mode === "planned", off = m.mode === "off" || m.offline;
  const ph = laundryPhase(ctx, a, m, true);
  const heat = (x, y, d) => `<path class="apb-tt-heat" d="M${x} ${y} q6 -8 0 -16 q-6 -8 0 -16" fill="none" stroke="#F4A56F" stroke-width="2.5" stroke-linecap="round"${d ? ` style="animation-delay:${d}s"` : ""}/>`;
  const body = `${svgO(230, m.mode === "run" ? "" : "apb-tt-still")}<defs><clipPath id="apb-tt-clip"><circle cx="179" cy="136" r="66"/></clipPath><radialGradient id="apb-tt-in" cx="50%" cy="38%" r="62%"><stop offset="0" stop-color="#E6E9EF"/><stop offset="1" stop-color="#8E96A8"/></radialGradient><radialGradient id="apb-tt-warm" cx="50%" cy="70%" r="60%"><stop offset="0" stop-color="#FFB27A" stop-opacity=".55"/><stop offset="1" stop-color="#FFB27A" stop-opacity="0"/></radialGradient></defs>
<rect x="69" y="12" width="220" height="240" rx="20" fill="#FBFBFD" stroke="#E2D6CC" stroke-width="1.5"/><rect x="69" y="12" width="220" height="40" rx="20" fill="#F4EEE9"/><circle cx="96" cy="32" r="11" fill="#fff" stroke="#D3C8BE" stroke-width="2"/><path d="M96 24v6" stroke="#8C93A6" stroke-width="2" stroke-linecap="round"/><rect x="140" y="21" width="110" height="22" rx="6" fill="#1B1730"/>
<circle cx="179" cy="136" r="82" fill="#EEE8E2" stroke="#D3C8BE" stroke-width="2"/><circle cx="179" cy="136" r="70" fill="#D9D2CB"/><g clip-path="url(#apb-tt-clip)"><rect x="110" y="66" width="140" height="140" fill="url(#apb-tt-in)"/>
<g class="apb-tt-drum"><path d="M179 72 l7 14 h-14z" fill="#B8C0CF"/><path d="M179 72 l7 14 h-14z" fill="#B8C0CF" transform="rotate(120 179 136)"/><path d="M179 72 l7 14 h-14z" fill="#B8C0CF" transform="rotate(240 179 136)"/><circle cx="179" cy="136" r="48" fill="none" stroke="#A2AABB" stroke-width="1.5" stroke-dasharray="1 7"/></g>
<g class="apb-tt-tumble"><path d="M150 182 q14 -20 32 -8 q12 10 -4 20 q-18 8 -28 -12z" fill="#7FA8D9"/><path d="M184 186 q14 -14 28 -2 q4 12 -12 14 q-12 0 -16 -12z" fill="#F7F3EA"/></g><g class="apb-tt-tumble apb-tt-tumble2"><path d="M164 192 q12 -16 28 -6 q8 10 -8 16 q-14 4 -20 -10z" fill="#E9A23B"/><path d="M146 170 q8 -10 20 -4 q6 8 -6 12 q-10 2 -14 -8z" fill="#E4568C"/></g>${heat(150, 170, 0)}${heat(206, 176, 2.1)}</g>
<circle class="apb-tt-glow" cx="179" cy="136" r="68" fill="url(#apb-tt-warm)"/><path d="M128 100 A66 66 0 0 1 200 72" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5"/>${
    planned ? `<g class="apb-moon"><circle cx="322" cy="40" r="15" fill="#F5E7B8"/><circle cx="330" cy="34" r="13" fill="#1D2346"/></g><circle cx="30" cy="30" r="1.4" fill="#fff"/><circle cx="46" cy="70" r="1" fill="#fff"/><circle cx="312" cy="96" r="1.2" fill="#fff"/>` : ""
  }</svg>`;
  const info = Cheap.progInfo(a, m.progKey || "");
  const disp = running && m.left != null ? hmm(m.left) : planned && m.planStart ? ctx.t("START {time}", { time: hm(m.planStart) }) : off || running || m.mode === "done" ? "" : m.progKey && info?.min ? hmm(info.min) : "";
  const txt = `<span class="apb-disp" style="left:140px;top:21px;width:110px;height:22px;font-size:13px;color:#FFC08A;letter-spacing:.04em">${esc(disp)}</span>`;
  const col = m.mode === "run" ? "#2FB57A" : m.mode === "paused" ? "#F59E0B" : planned ? "#B9A8FF" : dotOf(m);
  const over = pillEl(m.mode === "run" ? ctx.t("Tørrer") : planned ? ctx.t("Planlagt") : pillText(ctx, a, m), col, true, "left:12px;top:12px");
  let strip = "";
  if (!card) {
    const tid = sibBy(ctx, m, "select", /drying_target|tørremål|tørhed/);
    const target = tid ? optLabel(ctx, tid, stOf(ctx, tid).state).toLowerCase() : "";
    const name = [m.progName, target].filter(Boolean).join(" ");
    const pct = m.progress != null ? Math.round(m.progress) : null;
    let title = "", sub = "";
    if (m.offline) title = seenText(ctx, m.seen);
    else if (running) {
      title = [pct != null ? `${pct} %` : "", name].filter(Boolean).join(" · ");
      const f = finishOf(m);
      sub = [m.left != null ? leftWords(ctx, m.left) : "", f ? ctx.t("færdig {time}", { time: ctx.fmt.time(f) }) : ""].filter(Boolean).join(" · ");
    } else if (planned) {
      title = m.planStart ? ctx.t("Starter {time}", { time: ctx.fmt.time(m.planStart) }) : ctx.t("Starter senere");
      sub = m.planEnd ? ctx.t("Færdig {time}", { time: ctx.fmt.time(m.planEnd) }) : "";
    } else if (m.mode === "done") title = ctx.t("Færdig – tøm den gerne");
    else if (off) title = pillText(ctx, a, m);
    else {
      title = [m.progName, target].filter(Boolean).join(" · ");
      sub = m.progKey && info?.min ? `${info.est ? ctx.t("ca.") + " " : ""}${info.min >= 60 ? ctx.t("{h} t {m} min", { h: Math.floor(info.min / 60), m: info.min % 60 }) : ctx.t("{m} min", { m: info.min })}` : "";
    }
    const phs = DRY_PH.map((n, i) => `<span class="${i === ph ? "on" : ""}">${esc(ctx.t(n))}</span>`).join("");
    strip = `<div class="apb-tt-panel${planned ? " dark" : ""}"><div class="apb-tt-head"><b>${esc(title)}</b><span>${esc(sub)}</span></div><span class="apb-track apb-tt-track"><i style="width:${running && pct != null ? clamp(pct, 0, 100) : 0}%"></i></span><div class="apb-tt-phs">${phs}</div></div>`;
  }
  const bg = planned ? "linear-gradient(180deg,#1D2346,#2B3466)" : off ? "#F1EEEB" : "linear-gradient(180deg,#FFF3EA,#FBE3D3)";
  return { h: 230, bg, body, txt, over, strip, tone: planned ? "" : "light" };
}

/* ---- Robotstøvsuger: the living room from above; edges first, then calm lanes (~22 px/s) leaving a clean stripe,
   home along the shortest way, a turn and a slow reverse onto the contacts; the charging light breathes. */
const VS_P = "M40 170 C40 150 19 150 19 130 L19 38 A19 19 0 0 1 38 19 L320 19 A19 19 0 0 1 339 38 L339 182 A19 19 0 0 1 320 201 L70 201 A10 10 0 0 1 70 181 L318 181 A10 10 0 0 0 318 161 L40 161 A10 10 0 0 1 40 141 L318 141 A10 10 0 0 0 318 121 L40 121 A10 10 0 0 1 40 101 L318 101 A10 10 0 0 0 318 81 L40 81 A10 10 0 0 1 40 61 L318 61 A10 10 0 0 0 318 41 L40 41 A10 10 0 0 0 30 51 L30 150 C30 165 40 160 40 175 L40 192";
const VS_L = 3509.2, VS_T = 185.3;
const VS_HOME = "M200 121 L52 121 A12 12 0 0 0 40 133 L40 150 L40 192";
function vacuumScene(ctx, a, m, card) {
  const mode = m.offline ? "dock" : m.mode === "back" ? "home" : m.mode === "run" ? "clean" : m.mode === "paused" || m.mode === "idle" ? "hold" : "dock";
  const docked = mode === "dock";
  const col = m.offline ? "#8C87A3" : docked ? "#2FB57A" : mode === "hold" ? "#F59E0B" : mode === "clean" ? "#2FB57A" : "#7FB4FF";
  const el = sinceSec(ctx, m);
  const at = mode === "clean" ? el % VS_T : 80;
  const trail = mode === "dock" ? `stroke-dasharray:${VS_L} ${VS_L + 20};stroke-dashoffset:${VS_L}` : `stroke-dasharray:${VS_L} ${VS_L + 20};stroke-dashoffset:${VS_L};animation:apb-vs-trail ${VS_T}s linear infinite;⟦animation-delay:-${at.toFixed(1)}s⟧${mode === "clean" ? "" : ";animation-play-state:paused"}`;
  // the robot is driven along its route by botLoop() (not CSS motion paths, which some iPhones left in the corner)
  const t0 = Date.now() - el * 1000;
  const bot = mode === "clean" ? `data-rt="vs-clean" ⟦data-t0="${Math.round(t0)}"⟧`
    : mode === "hold" ? `data-rt="vs-clean" data-at="80"`
    : mode === "home" ? `data-rt="vs-home" ⟦data-t0="${Math.round(t0)}"⟧`
    : `data-rt="vs-dock" data-at="0"`;
  const body = `${svgO(220, mode === "clean" || mode === "home" ? "" : "apb-vs-still")}<defs><pattern id="apb-vs-dust" width="37" height="29" patternUnits="userSpaceOnUse"><circle cx="5" cy="6" r=".9" fill="#A8916F"/><circle cx="22" cy="18" r=".7" fill="#A8916F"/><circle cx="31" cy="4" r="1.1" fill="#B9A27E"/><circle cx="13" cy="25" r=".8" fill="#A8916F"/></pattern><pattern id="apb-vs-plank" width="358" height="22" patternUnits="userSpaceOnUse"><path d="M0 21.5H358M70 0V22M190 0V22M300 0V22" stroke="#D9C7A8" stroke-width="1"/></pattern><pattern id="apb-vs-plank2" width="358" height="44" patternUnits="userSpaceOnUse"><path d="M130 22V44M250 22V44M20 22V44" stroke="#D9C7A8" stroke-width="1"/></pattern></defs>
<rect x="0" y="0" width="358" height="220" fill="#E6D5B8"/><rect x="0" y="0" width="358" height="220" fill="url(#apb-vs-dust)"/><path d="${VS_P}" fill="none" stroke="#F5ECDC" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" style="${trail}"/><rect x="0" y="0" width="358" height="220" fill="url(#apb-vs-plank)"/><rect x="0" y="0" width="358" height="220" fill="url(#apb-vs-plank2)"/>
<rect x="28" y="204" width="24" height="12" rx="4" fill="#3A3552"/><rect x="34" y="202" width="12" height="3" rx="1.5" fill="#9AA6C8"/><circle class="${docked && !m.offline ? "apb-vs-led" : ""}" cx="40" cy="211" r="1.6" fill="${m.offline ? "#8C87A3" : "#2FB57A"}"/><rect x="4" y="4" width="350" height="212" fill="none" stroke="#8C7B6B" stroke-width="8"/><rect x="130" y="0" width="90" height="8" fill="#BFD8F2"/><rect x="350" y="120" width="8" height="54" fill="#E6D5B8"/></svg>
<div class="apb-vs-bot" ${bot}><svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="10" fill="#2B2838" stroke="#56506E" stroke-width="1.4"/><path d="M15.5 3.6 A9 9 0 0 1 15.5 18.4" fill="none" stroke="#8A84A3" stroke-width="2" stroke-linecap="round"/><circle cx="18.2" cy="11" r="1.2" fill="#7FB4FF"/><circle class="apb-vs-led" cx="10" cy="11" r="2.6" fill="${col}"/><g class="${mode === "clean" || mode === "home" ? "apb-vs-brush" : ""}"><path d="M16 17 l3.5 1.6 M16 17 l-1 3.7 M16 17 l-2.6 -2.6" stroke="#C9CFE0" stroke-width=".9" stroke-linecap="round"/></g></svg></div>
<svg class="apb-svg" width="358" height="220" viewBox="0 0 358 220" aria-hidden="true" style="pointer-events:none"><g opacity=".8"><rect x="70" y="8" width="160" height="40" rx="8" fill="#7C7896"/><rect x="74" y="12" width="74" height="30" rx="6" fill="#8E8AA8"/><rect x="152" y="12" width="74" height="30" rx="6" fill="#8E8AA8"/></g><g opacity=".55"><rect x="138" y="92" width="88" height="44" rx="6" fill="#C9E2F2" stroke="#9DBBD0" stroke-width="2"/></g><circle cx="142" cy="96" r="2" fill="#6B5A4A"/><circle cx="222" cy="96" r="2" fill="#6B5A4A"/><circle cx="142" cy="132" r="2" fill="#6B5A4A"/><circle cx="222" cy="132" r="2" fill="#6B5A4A"/><g opacity=".8"><rect x="296" y="56" width="46" height="46" rx="10" fill="#C98F5E"/><rect x="302" y="62" width="34" height="34" rx="7" fill="#D9A574"/></g><rect x="230" y="207" width="96" height="7" rx="2" fill="#5B4E44" opacity=".85"/></svg>`;
  const pillTxt = m.offline ? `${ctx.t("Svarer ikke")} · ${seenText(ctx, m.seen).replace(/^./, (c) => c.toLowerCase())}` : pillText(ctx, a, m);
  const over = pillEl(pillTxt, col, true, "left:12px;top:12px");
  let strip = "";
  if (!card) {
    let line = "";
    if (m.offline) line = ctx.t("Står i stationen");
    else if (docked) {
      const t = runsToday(ctx, a);
      line = m.battery != null && m.battery < 99 ? ctx.t("Lader op") : t ? runsText(ctx, a, t) : ctx.t("I stationen");
    } else line = mode === "clean" ? ctx.t("Kanterne først, derefter i baner") : mode === "home" ? ctx.t("Kører hjem til stationen") : ctx.t("Holder stille, hvor den er");
    strip = `<div class="apb-strip"><span><i style="background:${col}"></i>${esc(line)}</span><span class="apb-leg"><i class="apb-vs-leg"></i>${esc(ctx.t("Illustration"))}</span></div>`;
  }
  return { h: 220, bg: "#FBF7F0", body, over, strip, tone: "light" };
}

/* ---- Robotplæneklipper: the garden from above; random runs leaving cut stripes at ~12 px/s, home along the guide wire
   into its station. */
const PK_D = "M40 112 L55.8 201.7 Q56.5 205.6 54.4 202.2 L28.2 160.7 Q26.1 157.3 30.0 158.3 L220.3 204.9 Q224.2 205.9 220.8 203.7 L36.0 84.6 Q32.6 82.4 35.8 84.8 L190.8 203.1 Q194.0 205.5 190.3 204.1 L30.0 144.5 Q26.3 143.1 29.6 140.8 L108.6 84.7 Q111.9 82.4 108.6 84.7 L29.4 138.8 Q26.1 141.1 29.0 138.4 L87.1 84.8 Q90.0 82.1 90.5 86.1 L104.5 201.2 Q105.0 205.2 101.6 203.1 L29.9 159.3 Q26.5 157.2 30.2 158.7 L143.4 204.2 Q147.1 205.7 145.3 202.1 L86.6 86.2 Q84.8 82.6 88.7 83.7 L329.2 151.4 Q333.1 152.5 329.3 153.8 L283.1 169.9 Q279.3 171.2 283.3 171.0 L329.2 168.5 Q333.2 168.3 330.8 165.1 L299.2 122.6";
const PK_T = 209.2;
const PK_HOME = "M299.2 122.6 C299 140 300 178 300 196 L110 196 L40 128 L40 92 L40 80";
function mowerScene(ctx, a, m, card) {
  const mode = m.offline ? "dock" : m.mode === "back" ? "home" : m.mode === "run" ? "mow" : m.mode === "paused" || m.mode === "idle" ? "hold" : "dock";
  const docked = mode === "dock";
  const col = m.offline ? "#8C87A3" : docked ? "#2FB57A" : mode === "hold" ? "#F59E0B" : mode === "home" ? "#1F64B8" : "#2FB57A";
  const el = sinceSec(ctx, m);
  const at = mode === "mow" ? el % PK_T : 100;
  const trail = docked ? "stroke-dasharray:1000 1010;stroke-dashoffset:1000" : `stroke-dasharray:1000 1010;stroke-dashoffset:1000;animation:apb-pk-trail ${PK_T}s linear infinite;⟦animation-delay:-${at.toFixed(1)}s⟧${mode === "mow" ? "" : ";animation-play-state:paused"}`;
  const t0 = Date.now() - el * 1000;
  const bot = mode === "mow" ? `data-rt="pk-mow" ⟦data-t0="${Math.round(t0)}"⟧`
    : mode === "hold" ? `data-rt="pk-mow" data-at="100"`
    : mode === "home" ? `data-rt="pk-home" ⟦data-t0="${Math.round(t0)}"⟧`
    : `data-rt="pk-dock" data-at="1"`;
  const body = `${svgO(226)}<defs><pattern id="apb-pk-grass" width="14" height="12" patternUnits="userSpaceOnUse"><path d="M2 10 l1 -4 M7 6 l1 -4 M11 11 l-1 -4" stroke="#4E8834" stroke-width="1.2" stroke-linecap="round"/></pattern></defs>
<rect x="0" y="0" width="358" height="226" fill="#7A6E62"/><rect x="0" y="0" width="358" height="34" fill="#E9E3DA"/><path d="M0 34 H358" stroke="#CFC5B8" stroke-width="2"/><rect x="0" y="34" width="236" height="26" fill="#C9A27A"/><path d="M0 42 H236 M0 51 H236" stroke="#B48C63" stroke-width="1"/>
<path d="M14 66 Q14 60 22 60 H236 V60 L246 60 Q340 60 344 70 V208 Q344 218 334 218 H24 Q14 218 14 208 Z" fill="#5E9A3F"/><rect x="14" y="60" width="330" height="158" fill="url(#apb-pk-grass)" opacity=".7"/>
<path d="${PK_D}" pathLength="1000" fill="none" stroke="#9CD06F" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" opacity=".6" style="${trail}"/>
<path d="M244 60 H344 V118 Q300 128 252 120 Q244 118 244 108 Z" fill="#6B4E3A"/><circle cx="262" cy="84" r="9" fill="#E4568C"/><circle cx="290" cy="96" r="8" fill="#F59E0B"/><circle cx="318" cy="80" r="9" fill="#B9A8FF"/><circle cx="300" cy="106" r="6" fill="#E4568C"/>
<path d="M40 92 L40 128 L110 196 L300 196" fill="none" stroke="#F2D04A" stroke-width="1.6" stroke-dasharray="4 4" opacity=".9"/><rect x="27" y="60" width="26" height="22" rx="6" fill="#3E434B"/><rect x="31" y="62" width="18" height="6" rx="3" fill="#F28C00"/><circle class="${docked && !m.offline ? "apb-pk-led" : ""}" cx="40" cy="74" r="2" fill="${m.offline ? "#8C87A3" : "#7FE0A8"}"/></svg>
<div class="apb-pk-bot" ${bot}><svg width="28" height="22" viewBox="0 0 28 22" aria-hidden="true"><rect x="2" y="1" width="6" height="5" rx="2" fill="#23262B"/><rect x="2" y="16" width="6" height="5" rx="2" fill="#23262B"/><rect x="3" y="3" width="23" height="16" rx="7" fill="#5A606A"/><rect x="6" y="5" width="17" height="12" rx="5" fill="#D9DDE3"/><circle cx="17" cy="11" r="2.6" fill="#E4572E"/><circle class="apb-pk-led" cx="9" cy="11" r="1.6" fill="${col}"/></svg></div>
<svg class="apb-svg" width="358" height="226" viewBox="0 0 358 226" aria-hidden="true" style="pointer-events:none"><g class="apb-pk-sway"><circle cx="250" cy="162" r="27" fill="#3F7A2E" opacity=".92"/><circle cx="242" cy="155" r="17" fill="#4E8F38"/><circle cx="244" cy="170" r="3" fill="#D24C3C"/><circle cx="262" cy="152" r="3" fill="#D24C3C"/></g></svg>`;
  const pillTxt = m.offline ? `${ctx.t("Svarer ikke")} · ${seenText(ctx, m.seen).replace(/^./, (c) => c.toLowerCase())}` : docked ? (m.battery != null && m.battery < 99 ? ctx.t("Lader") : pillText(ctx, a, m)) : pillText(ctx, a, m);
  const over = pillEl(pillTxt, col, true, "left:12px;top:8px");
  let strip = "";
  if (!card) {
    const line = m.offline ? ctx.t("Står i stationen") : docked ? (m.battery != null && m.battery < 99 ? ctx.t("Lader op") : ctx.t("Står klar i stationen")) : mode === "home" ? ctx.t("Følger kablet hjem til stationen") : mode === "hold" ? ctx.t("Står stille på plænen") : ctx.t("Stopper ved kanten, drejer og kører videre");
    strip = `<div class="apb-strip apb-pk-strip"><span><i style="background:${col}"></i>${esc(line)}</span><span class="apb-leg"><i class="apb-pk-leg"></i>${esc(ctx.t("Kabel hjem"))}</span></div>`;
  }
  return { h: 226, bg: "#F2F7EC", body, over, strip, tone: "light", gray: m.offline ? "scene" : "", self: true };
}

/* ---- Ventilation: the counterflow exchanger; outside air in, warmed by the air leaving the house, slow; the bypass
   arc when it cools with outside air. */
function ventScene(ctx, a, m) {
  const on = m.mode === "run" && !m.offline;
  const pct = m.fanPct || 0;
  const flowD = on ? clamp(6 - ((pct - 21) / 76) * 3.8, 2.2, 6).toFixed(1) : 6, fanD = on ? clamp(2.4 - ((pct - 21) / 76) * 1.7, 0.7, 2.4) : 2.4;
  const bp = on && sibOn(ctx, m, "binary_sensor", /bypass/);
  const stepW = num(m.fs?.attributes?.percentage_step) || 25;
  const level = pct ? clamp(Math.round(pct / stepW), 1, Math.round(100 / stepW)) : 0;
  const flow = (d) => `<path class="apb-nv-flow" d="${d}" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".55" style="animation-duration:${flowD}s"/>`;
  const body = `${svgO(240, on ? "" : "apb-nv-still")}${flow("M14 82 H344")}${flow("M344 162 H14")}<path d="M110 82 C110 44 248 44 248 82" fill="none" stroke="#9CCBF2" stroke-width="12" stroke-linecap="round" opacity="${bp ? 0.85 : 0}"/><path class="apb-nv-flow" d="M110 82 C110 44 248 44 248 82" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="${bp ? 0.6 : 0}" style="animation-duration:${flowD}s"/>
<rect x="129" y="56" width="100" height="132" rx="14" fill="rgba(255,255,255,.07)" stroke="rgba(255,255,255,.3)" stroke-width="1.5"/><path d="M141 66 L217 178 M155 66 L217 158 M141 86 L203 178 M169 66 L217 138 M141 106 L189 178 M183 66 L217 118 M141 126 L175 178" stroke="rgba(255,255,255,.14)" stroke-width="1.5"/>
<g fill="none" stroke="#F59E0B" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="${bp || !on ? 0 : 1}"><path class="apb-nv-heat" d="M135 150 l6 -6 l6 6"/><path class="apb-nv-heat" d="M211 150 l6 -6 l6 6" style="animation-delay:1.8s"/></g>
<circle cx="290" cy="82" r="15" fill="#1B1730" stroke="rgba(255,255,255,.5)" stroke-width="2"/><g class="apb-nv-fan" style="transform-origin:290px 82px;animation-duration:${fanD.toFixed(2)}s"><path d="M290 82 L290 70 A5 5 0 0 1 297 75Z M290 82 L301 88 A5 5 0 0 1 294 93Z M290 82 L279 88 A5 5 0 0 1 280 77Z" fill="#fff"/></g>
<circle cx="68" cy="162" r="15" fill="#1B1730" stroke="rgba(255,255,255,.5)" stroke-width="2"/><g class="apb-nv-fan" style="transform-origin:68px 162px;animation-duration:${(fanD * 0.9).toFixed(2)}s"><path d="M68 162 L68 150 A5 5 0 0 1 75 155Z M68 162 L79 168 A5 5 0 0 1 72 173Z M68 162 L57 168 A5 5 0 0 1 58 157Z" fill="#fff"/></g></svg>`;
  // The four air temperatures where the unit has sensors for them.
  const tOf = (re) => {
    const id = m.sibs.find((x) => domOf(x) === "sensor" && stOf(ctx, x)?.attributes?.device_class === "temperature" && re.test(`${x} ${tkOf(ctx, x)} ${ctx.name(x)}`.toLowerCase()));
    return id ? num(stOf(ctx, id)?.state) : null;
  };
  const C = [
    [/outdoor|outside|ude|fresh/, "Udeluft ind", "left:14px;top:12px", "#9CCBF2", false],
    [/supply|indblæs|indblaes|tilluft/, "Til huset", "right:14px;top:12px;align-items:flex-end", "#FFC46B", false],
    [/extract|udsug|return|fraluft/, "Fra huset", "right:14px;bottom:12px;align-items:flex-end", "#FFB08A", true],
    [/exhaust|afkast/, "Afkast ud", "left:14px;bottom:12px", "#B7D6F2", true],
  ];
  let over = C.map(([re, name, pos, col, below]) => {
    const v = tOf(re);
    if (v == null) return "";
    const b = `<b style="color:${col}">${esc(deg(ctx, Math.round(v * 10) / 10))}</b>`, s = `<span>${esc(ctx.t(name))}</span>`;
    return `<div class="apb-nv-t" style="${pos}">${below ? b + s : s + b}</div>`;
  }).join("");
  const auto = /auto/i.test(String(m.fs?.attributes?.preset_mode || "")) || m.cs?.state === "auto";
  const pill = m.offline ? `${ctx.t("Svarer ikke")} · ${seenText(ctx, m.seen).replace(/^./, (c) => c.toLowerCase())}` : !on ? pillText(ctx, a, m) : bp ? ctx.t("Bypass · trin {n}", { n: level }) : auto ? ctx.t("Auto · trin {n}", { n: level }) : ctx.t("Trin {n}", { n: level });
  over += `<span class="apb-pill apb-nv-pill" style="--dot:${m.offline || !on ? "#8C87A3" : bp ? "#5BA8E6" : "#2FB57A"}">${esc(pill)}</span>`;
  const effId = m.sibs.find((x) => domOf(x) === "sensor" && /efficien|genvind|recovery/.test(`${x} ${tkOf(ctx, x)}`.toLowerCase()) && !BAD.has(String(stOf(ctx, x)?.state)));
  const eff = effId ? num(stOf(ctx, effId).state) : null;
  if (bp) over += `<div class="apb-nv-core"><b>${esc(ctx.t("Bypass"))}</b><span>${esc(ctx.t("køler med udeluft"))}</span></div>`;
  else if (eff != null && !m.offline) over += `<div class="apb-nv-core"><b>${esc(`${Math.round(eff)} %`)}</b><span>${esc(ctx.t("genvundet"))}</span></div>`;
  return { h: 240, bg: "radial-gradient(120% 100% at 50% 50%,#263257 0%,#1B1730 75%)", body, over, gray: m.offline ? "all" : "", self: true };
}

/* ---- Varmepumpe: the indoor unit from the side, its flap aims the air (swinging 7 s a sweep), warm or cool air
   waves; the outdoor unit's fan turns with the compressor. */
function heatpumpScene(ctx, a, m) {
  const cs = m.cs, mode = String(cs?.state || "off"), act = String(cs?.attributes?.hvac_action || "");
  const on = mode !== "off" && !m.offline && m.mode !== "off";
  const hzId = m.sibs.find((x) => domOf(x) === "sensor" && (stOf(ctx, x)?.attributes?.unit_of_measurement === "Hz" || /compressor|kompressor/.test(`${x} ${tkOf(ctx, x)}`.toLowerCase())) && !BAD.has(String(stOf(ctx, x)?.state)));
  const hzS = hzId ? num(stOf(ctx, hzId).state) : null;
  const idle = /idle|off/.test(act);
  const hz = !on ? 0 : hzS != null ? hzS : idle ? 0 : 30;
  const col = { heat: "#F2894B", cool: "#5BA8E6", dry: "#5FB7AE", fan_only: "#9AA6C8", auto: "#B48CE0", heat_cool: "#B48CE0", off: "#B8B2C8" }[mode] || "#F2894B";
  const blowing = on && (hz > 0 || mode === "fan_only") && !idle;
  const sw = String(cs?.attributes?.swing_mode || "").toLowerCase();
  const swing = on && /vertical|both|on|swing|^auto$/.test(sw) && !/horizontal/.test(sw);
  const eye = m.sibs.some((x) => /i_?see|eye|presence|occupancy/.test(`${x} ${tkOf(ctx, x)}`.toLowerCase()));
  const pivot = !on ? "transform:rotate(-8deg)" : swing ? "" : "transform:rotate(30deg)";
  const wave = (y, d) => `<path class="apb-hp-wave" d="M142 ${y} q6 -7 12 0 q6 7 12 0"${d ? ` style="animation-delay:${d}s"` : ""}/>`;
  const body = `${svgO(240)}<defs><clipPath id="apb-hp-in"><rect x="-200" y="0" width="758" height="148"/></clipPath></defs><rect x="-200" y="0" width="212" height="150" fill="#EAD9CC"/>
${eye && on ? `<path class="apb-hp-scan" d="M116 66 L268 42 L268 112 Z" fill="#7FD1A8" opacity=".16"/>` : ""}<path d="M12 30 H96 Q120 30 120 54 V70 Q120 88 100 92 H12 Z" fill="#fff" stroke="#E2D3C9" stroke-width="2"/><path d="M12 44 H104" stroke="#F1E6DF" stroke-width="2"/><circle cx="116" cy="66" r="5" fill="#1B1730"/><circle cx="116" cy="66" r="2" fill="${on ? "#7FD1A8" : "#55506E"}"/><circle cx="28" cy="80" r="3" fill="${on ? "#2FB57A" : "#C9C3D6"}"/>
<g clip-path="url(#apb-hp-in)"><g class="apb-hp-pivot${swing ? " apb-hp-swing" : ""}" style="${pivot}"><g fill="none" stroke-width="3" stroke-linecap="round" style="stroke:${col};opacity:${blowing ? 1 : 0}">${wave(92, 0)}${wave(104, 1.3)}${wave(80, 2.5)}</g><rect x="98" y="89" width="38" height="6" rx="3" fill="#F4ECE6" stroke="#CDBBAE" stroke-width="1.5"/></g></g>
<rect x="-200" y="150" width="758" height="90" fill="#DCE8F5"/><rect x="214" y="156" width="128" height="72" rx="10" fill="#EDEAF2" stroke="#C9C3D6" stroke-width="2"/><path d="M312 166 v52 M320 166 v52 M328 166 v52" stroke="#C9C3D6" stroke-width="2"/><circle cx="268" cy="190" r="27" fill="#fff" stroke="#C9C3D6" stroke-width="2"/>
<g class="apb-hp-fan" style="${hz > 0 ? `animation-duration:${(60 / (hz * 1.4)).toFixed(2)}s` : "animation-play-state:paused"}" fill="#6B6685"><path d="M268 190 L262 166 A12 12 0 0 1 276 168 Z"/><path d="M268 190 L262 166 A12 12 0 0 1 276 168 Z" transform="rotate(120 268 190)"/><path d="M268 190 L262 166 A12 12 0 0 1 276 168 Z" transform="rotate(240 268 190)"/><circle cx="268" cy="190" r="4" fill="#1B1730"/></g>
<path d="M244 190 H292 M268 166 V214 M251 173 L285 207 M285 173 L251 207" stroke="rgba(27,23,48,.18)" stroke-width="1.5"/><path d="M-200 228 H558" stroke="#B8CDE4" stroke-width="2"/></svg>`;
  const tgt = m.target;
  let st;
  if (m.offline) st = `${ctx.t("Svarer ikke")} · ${seenText(ctx, m.seen).replace(/^./, (c) => c.toLowerCase())}`;
  else if (!on) st = ctx.t("Slukket");
  else if (mode === "fan_only") st = ctx.t("Blæser");
  else if (idle) st = ctx.t("Venter · varmt nok");
  else if (hz > 30 || (hzS == null && /heating|cooling/.test(act))) st = /cool/.test(act) || mode === "cool" ? ctx.t("Køler ned") : mode === "dry" ? ctx.t("Affugter") : ctx.t("Varmer op");
  else st = mode === "dry" ? ctx.t("Affugter") : tgt != null ? ctx.t("Holder {t}", { t: deg(ctx, tgt) }) : pillText(ctx, a, m);
  let over = `<span class="apb-pill lt" style="left:128px;top:12px;--dot:${on ? col : "#8C87A3"}">${esc(st)}</span>`;
  const room = AP.applianceRoom(ctx, a);
  const rn = room === AP.LOFT ? ctx.t("Loftet") : room ? Roomkit.findRoom(ctx, room)?.name || ctx.hass?.areas?.[String(room).replace(/^area:/, "")]?.name || "" : "";
  if (m.temp != null) over += `<div class="apb-hp-room"><span>${esc(rn || ctx.t("Inde"))}</span><b>${esc(deg(ctx, Math.round(m.temp * 10) / 10))}</b></div>`;
  const outId = m.sibs.find((x) => domOf(x) === "sensor" && stOf(ctx, x)?.attributes?.device_class === "temperature" && /outdoor|outside|ude/.test(`${x} ${tkOf(ctx, x)} ${ctx.name(x)}`.toLowerCase()) && !BAD.has(String(stOf(ctx, x)?.state)));
  const out = outId ? num(stOf(ctx, outId).state) : null;
  const facts = [hzId ? [ctx.t("Kompressor"), m.offline ? "–" : `${Math.round(hz)} Hz`] : null, out != null ? [ctx.t("Ude"), deg(ctx, Math.round(out * 10) / 10)] : null].filter(Boolean);
  if (facts.length) over += `<div class="apb-hp-facts">${facts.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}</div>`;
  return { h: 240, bg: "linear-gradient(180deg,#FFF5EE 0%,#FCE9DD 62%,#E4EEF8 62%)", body, over, tone: "light", gray: m.offline ? "all" : "", self: true };
}

/* ---- Billader (0.46): the box on the carport wall, the cable to the car; current flows along it while it charges */
function chargerScene(ctx, a, m) {
  const run = m.mode === "run", off = m.mode === "off" || m.offline;
  const flow = run ? `<path class="apb-ch-flow" d="M118 128 C118 178 170 190 214 168" fill="none" stroke="#4ADE80" stroke-width="4" stroke-linecap="round" stroke-dasharray="6 14"/>` : "";
  const body = `${svgO(230)}<rect x="0" y="196" width="${SW}" height="34" fill="#C9C4D6"/><rect x="0" y="0" width="${SW}" height="196" fill="#E9E6F1"/>
<rect x="90" y="56" width="58" height="78" rx="14" fill="#fff" stroke="#D4D0E0" stroke-width="2"/><rect x="99" y="66" width="40" height="24" rx="6" fill="#1E1C2A"/><path d="M121 69 L113 79 H120 L116 87 L126 76 H119 Z" fill="${run ? "#22C55E" : off ? "#5C5874" : "#9F9AB6"}"/>
<path d="M118 128 C118 178 170 190 214 168" fill="none" stroke="#2A2838" stroke-width="7" stroke-linecap="round"/>${flow}
<path d="M196 168 q10 -30 46 -34 h54 q26 4 34 30 v22 h-140z" fill="#3A3650"/><circle cx="222" cy="190" r="14" fill="#1E1C2A"/><circle cx="300" cy="190" r="14" fill="#1E1C2A"/><rect x="246" y="140" width="40" height="18" rx="4" fill="#8FB3E8" opacity=".7"/></svg>`;
  const soc = sibNum(ctx, m, "sensor", /state_of_charge|battery_level|\bsoc\b|batteri/);
  const power = sibNum(ctx, m, "sensor", /charg\w*_power|power|effekt/);
  let over = `<div class="apb-top">${pillEl(pillText(ctx, a, m), run ? "#22C55E" : dotOf(m), true, "position:static")}</div>`;
  const facts = [soc != null ? [ctx.t("Batteri"), `${Math.round(soc)} %`] : null, run && power != null ? [ctx.t("Effekt"), `${power >= 100 ? (power / 1000).toFixed(1) : power.toFixed(1)} kW`] : null].filter(Boolean);
  if (facts.length) over += `<div class="apb-hp-facts">${facts.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}</div>`;
  return { h: 230, bg: "linear-gradient(180deg,#F1EEF8,#E4E0EE)", body, over, tone: "light" };
}

function otherScene(ctx, a, m) {
  const run = m.running;
  const body = `${svgO(230)}<circle cx="179" cy="115" r="62" fill="#fff"/>${run ? `<circle class="apb-ping" cx="179" cy="115" r="62" fill="none" stroke="#6250D6" stroke-width="3"/>` : ""}<g transform="translate(143 79) scale(3)" fill="none" stroke="#6250D6" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4"/></g></svg>`;
  return { h: 230, bg: "linear-gradient(180deg,#ECE8FA,#F6F4FB)", body, over: pillEl(pillText(ctx, a, m), dotOf(m), true), tone: "light" };
}

function scene(ctx, a, m, card) {
  switch (a.kind) {
    case "coffee": return coffeeScene(ctx, a, m);
    case "airfryer": return airfryerScene(ctx, a, m);
    case "charger": return chargerScene(ctx, a, m);
    case "dish": return dishScene(ctx, a, m);
    case "oven": return ovenScene(ctx, a, m);
    case "hob": return hobScene(ctx, a, m);
    case "hood": return hoodScene(ctx, a, m);
    case "fridge": return fridgeScene(ctx, a, m);
    case "freezer": return freezerScene(ctx, a, m);
    case "washer": return washerScene(ctx, a, m, card);
    case "dryer": return dryerScene(ctx, a, m, card);
    case "vacuum": return vacuumScene(ctx, a, m, card);
    case "mower": return mowerScene(ctx, a, m, card);
    case "vent": return ventScene(ctx, a, m);
    case "heatpump": return heatpumpScene(ctx, a, m);
    default: return otherScene(ctx, a, m);
  }
}

/* A short, stable key of a scene's picture without its time-dependent bits (the stage is kept while it is the same). */
const vkOf = (s) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + s.length.toString(36);
};

/* The hero: the scene, the state pill, the chips and the time/progress as the appliance's board in the design. */
export function heroHtml(ctx, a, m, { card = false } = {}) {
  const sc = scene(ctx, a, m, card);
  if (a.kind === "vacuum" || a.kind === "mower") kickBots(ctx);
  const still = !(m.mode === "run" || m.mode === "back") || m.offline;
  const vk = vkOf(`${a.kind}|${sc.body.replace(/⟦[^⟧]*⟧/g, "")}`);
  const body = sc.body.replace(/[⟦⟧]/g, "");
  const ch = card ? 190 : sc.h;
  const cls = `apb-hero apb-k-${a.kind}${card ? " apb-card" : ""}${m.offline ? " apb-off" : ""}${still ? " apb-still" : ""}${sc.gray ? ` apb-gray-${sc.gray}` : ""}${sc.self ? " apb-self" : ""}${sc.tone === "light" ? " apb-lt" : ""}`;
  const foot = card && (sc.strip || a.kind === "washer" || a.kind === "dryer") ? genericFoot(ctx, a, m) : "";
  return `<div class="${cls}" style="background:${sc.bg};--sh:${sc.h}px;--cs:${(ch / sc.h).toFixed(4)}"><div class="apb-scene"><div class="apb-stage" data-vk="${vk}">${body}</div><div class="apb-txt">${sc.txt || ""}</div>${card && sc.self && !sc.strip ? `<div class="apb-txt">${sc.over || ""}</div>` : sc.over || ""}${foot}</div>${card ? "" : sc.strip || ""}</div>`;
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
  if (m.mode === "planned") {
    // Waiting for a delayed start: start it now (the delay is stopped first) or cancel it.
    if (LAUNDRY.includes(a.kind) && m.cap.mode === "hc" && !m.offline) out.push(B(ctx.t("Start nu"), I.play, { act: "apb-start", main: true, off: m.cap.remote === false || !m.progKey, aria: m.cap.remote === false ? ctx.t("Tryk Fjernstart på maskinen først") : "" }));
    out.push(B(ctx.t("Fortryd planen"), "undo", { act: "apb-cancel", main: !out.length }));
  }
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
    out.push(B(on ? ctx.t("Sluk") : ctx.t("{_}Tænd", { _: "" }), I.power, { act: "apb-call", d: "climate", s: on ? "turn_off" : "turn_on", e: m.climate, main: a.kind !== "heatpump" }));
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
    if (at.temperature != null && a.kind !== "heatpump") out.push(stepper(ctx, ctx.t("Ønsket temperatur"), { v: num(at.temperature), min: num(at.min_temp), max: num(at.max_temp), step: num(at.target_temp_step) || 0.5, unit: "°", d: "climate", s: "set_temperature", e: m.climate, key: "temperature" }));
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
    rn = room === AP.LOFT ? ctx.t("Loftet") : r?.name || ctx.hass?.areas?.[String(room).replace(/^area:/, "")]?.name || "";
  }
  return [rn, AP.modelOf(ctx, a.entity)].filter(Boolean).join(" · ");
}
/* The heat pump's target as its board in the design: − [Mål 18°] + in the mode's colour, right under the scene. */
function targetHtml(ctx, a, m) {
  const at = m.cs?.attributes || {};
  if (a.kind !== "heatpump" || !m.climate || at.temperature == null) return "";
  const v = num(at.temperature), st = num(at.target_temp_step) || 0.5, min = num(at.min_temp) ?? -Infinity, max = num(at.max_temp) ?? Infinity;
  const mode = String(m.cs.state), on = mode !== "off" && !m.offline;
  const bg = m.offline ? "#6B6685" : { heat: "#C2410C", cool: "#1F64B8", dry: "#2F7F77", fan_only: "#55506E", auto: "#6250D6", heat_cool: "#6250D6" }[mode] || "#6B6685";
  const to = (x) => Math.min(max, Math.max(min, Math.round(x / st) * st));
  const b = (x, sign, lab) => `<button class="apb-tb" data-act="apb-num" data-d="climate" data-s="set_temperature" data-e="${esc(m.climate)}" data-k="temperature" data-v="${x}" aria-label="${esc(lab)}"${m.offline || x === v ? " disabled" : ""}>${sign}</button>`;
  const word = m.offline ? ctx.t("Svarer ikke") : !on ? ctx.t("Slukket") : mode === "fan_only" ? ctx.t("Kun blæser") : ctx.t("Mål");
  return `<div class="apb-tgt">${b(to(v - st), "−", ctx.t("Koldere"))}<div class="apb-tgtv" style="background:${bg}"><span>${esc(word)}</span><b>${esc(on && mode !== "fan_only" ? deg(ctx, v) : "–")}</b></div>${b(to(v + st), "+", ctx.t("Varmere"))}</div>`;
}
/* 0.85.0: exported for the kitchen screen's Apparater popup, which shows all of the board beside the list (noPlus: a
   Roomba+ robot gets the plain buttons there, not its map). */
export function liveHtml(ctx, a, m, { noPlus = false } = {}) {
  // 0.66/0.67: a Roomba+ robot gets its control centre, route, map and care (hv-rplus.js) in place of the buttons and numbers
  const plus = !noPlus && a.kind === "vacuum" && RP.plusOf(ctx, a.entity) ? RP.liveHtml(ctx, a) : "";
  return `${notices(ctx, a, m)}${plus ? "" : targetHtml(ctx, a, m)}${plus || buttonsHtml(ctx, primaryButtons(ctx, a, m), { offline: m.offline })}${a.kind === "vacuum" && !plus ? roombaRooms(ctx, a) : ""}${plus ? "" : `${settingsHtml(ctx, a, m)}${insightHtml(ctx, a, m)}${tilesHtml(ctx, a, m)}`}${
    ctx.isParent ? `<div class="apb-foot"><button class="btn soft sm" data-act="ap-edit" data-id="${esc(a.id)}">${svg("edit")}${esc(ctx.t("Ret"))}</button></div>` : ""
  }`;
}
/* the board's hero: a Roomba+ robot on the house's own map (2D/3D), else the appliance's scene */
const boardHero = (ctx, a, m) => (a.kind === "vacuum" && RP.heroHtml(ctx, a)) || heroHtml(ctx, a, m);
function boardHtml(ctx, a, m) {
  const acc = ACCENT[a.kind] || ACCENT.other;
  return `<div class="apb" data-apb="${esc(a.id)}" style="--acc:${acc}"><div class="apb-head"><div><div class="apb-eye">${esc(eyebrow(ctx, a) || ctx.t(AP.kindName(a.kind)))}</div><h2>${esc(a.name || ctx.name(a.entity))}</h2></div><button class="apb-x" data-close aria-label="${esc(ctx.t("Luk"))}">${svg("x")}</button></div>
    <div class="apb-heroslot">${boardHero(ctx, a, m)}</div><div class="apb-live">${liveHtml(ctx, a, m)}</div></div>`;
}

/* The appliance's states that matter to the board: when one changes, the board is drawn again (the scene only when it
   changed itself, so the animation runs on). */
function signature(ctx, a, m) {
  const ids = [a.entity, ...m.sibs, ...(a.kind === "vacuum" ? RP.plusIds(ctx, a.entity) : [])];
  return ids.map((id) => stOf(ctx, id)?.last_updated || stOf(ctx, id)?.state || "").join("|") + "|" + JSON.stringify(m.plan || null) + "|" + Math.floor(Date.now() / 60000) + "|" + (ctx.cache ? Object.keys(ctx.cache).filter((k) => k.startsWith("apb-")).map((k) => ctx.cache[k].at).join(",") : "");
}
let open = null;
export function openBoard(ctx, applId, opts = {}) {
  const a = findA(ctx, applId);
  if (!a || !a.entity) return null;
  if (open) open.close();
  const m = boardModel(ctx, a);
  const sheet = ctx.sheet(boardHtml(ctx, a, m), { cls: "apb-sheet r5-sheet" });
  const me = { id: a.id, sheet, sig: signature(ctx, a, m), hero: boardHero(ctx, a, m), timer: null, initial: opts.initial || null };
  setTimeout(() => RP.after(ctx), 0);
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
  const hero = boardHero(ctx, a, m);
  if (hero !== me.hero) {
    const slot = el.querySelector(".apb-heroslot");
    // Keep the moving picture (the stage stays in the page, so its animations run on) while it shows the same thing –
    // its key leaves out where a robot is on its route or how full the cup is – and swap only the words around it.
    const tmp = document.createElement("div");
    tmp.innerHTML = hero;
    const oldHero = slot.firstElementChild, newHero = tmp.firstElementChild;
    const oldStage = oldHero?.querySelector(".apb-stage"), newStage = newHero?.querySelector(".apb-stage");
    if (oldStage && newStage && oldStage.dataset.vk === newStage.dataset.vk && oldStage.parentElement.parentElement === oldHero) {
      oldHero.className = newHero.className;
      oldHero.setAttribute("style", newHero.getAttribute("style") || "");
      const oldScene = oldStage.parentElement, newScene = newStage.parentElement;
      [...oldScene.children].filter((c) => c !== oldStage).forEach((c) => c.remove());
      [...newScene.children].filter((c) => c !== newStage).forEach((c) => oldScene.appendChild(c));
      [...oldHero.children].filter((c) => c !== oldScene).forEach((c) => c.remove());
      [...newHero.children].filter((c) => c !== newScene).forEach((c) => oldHero.appendChild(c));
    } else {
      slot.innerHTML = hero;
      RP.after(ctx);
    }
    me.hero = hero;
  }
  const live = el.querySelector(".apb-live");
  // Don't pull a select out from under a finger.
  const act = ctx.root.activeElement;
  if (live && !(act && live.contains(act) && /^(SELECT|INPUT)$/.test(act.tagName))) {
    // 0.74.1: a robot's board is patched (its map keeps standing: data-live), not drawn again every second
    if (live.querySelector(".rp-mapslot")) morph(live, liveHtml(ctx, a, m));
    else live.innerHTML = liveHtml(ctx, a, m);
    RP.after(ctx); // 0.67: the robot's map slot gets its kept map back
  }
}
const redraw = (ctx) => {
  if (open) setTimeout(() => open && refresh(ctx, open, true), 400);
};
RP.setRepaint((ctx) => (open ? refresh(ctx, open, true) : ctx.render(true)));

/* ------------------------------------------------------------------ actions */
const CHECK_START = 8000;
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
    if (r.ok) {
      ctx.toast(ctx.t("{name} går i gang", { name: a.name || ctx.name(a.entity) }));
      // The machine has the last word: one that still waits for a delayed start says so instead of "går i gang".
      setTimeout(() => {
        try {
          if (Cheap.machineState(ctx, a).later) ctx.toast(ctx.t("{name} venter stadig med at starte – tryk Start på maskinen", { name: a.name || ctx.name(a.entity) }));
        } catch (e) {
          /* gone */
        }
      }, CHECK_START);
    }
    else if (r.reason === "door") ctx.toast(ctx.t(Cheap.DOOR_TEXT));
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

/* The robots' routes (from Stovsuger/Plaeneklipper.dc.html): stops "percent,distance,easing" (i ease-in, l linear,
   o ease-out, b ease-in-out); the clean stripe is drawn by the same stops. */
const VS_STOPS = "0,0,i 0.22,4.4,l 1.15,42.4,o 1.36,46.8,i 1.58,51.2,l 3.62,134.4,o 3.84,138.8,b 5.23,168.6,i 5.44,173,l 12.15,446.2,o 12.36,450.6,b 13.75,480.5,i 13.97,484.9,l 17.28,620.1,o 17.5,624.5,b 18.89,654.3,i 19.11,658.7,l 25.02,899.9,o 25.24,904.3,l 25.51,904.3,b 26.97,935.7,i 27.19,940.1,l 33.06,1179.3,o 33.27,1183.7,l 33.54,1183.7,b 35.01,1215.1,i 35.22,1219.5,l 41.83,1488.7,o 42.04,1493.1,l 42.31,1493.1,b 43.78,1524.6,i 43.99,1529,l 50.6,1798.2,o 50.81,1802.6,l 51.08,1802.6,b 52.55,1834,i 52.76,1838.4,l 59.37,2107.6,o 59.58,2112,l 59.85,2112,b 61.32,2143.4,i 61.53,2147.8,l 68.14,2417,o 68.35,2421.4,l 68.62,2421.4,b 70.09,2452.8,i 70.3,2457.2,l 76.91,2726.4,o 77.12,2730.8,l 77.39,2730.8,b 78.86,2762.2,i 79.07,2766.6,l 85.68,3035.8,o 85.89,3040.2,l 86.16,3040.2,b 87.63,3071.6,i 87.84,3076,l 94.45,3345.2,o 94.66,3349.6,l 94.93,3349.6,b 95.66,3365.4,i 95.88,3369.8,l 98.09,3460,o 98.31,3464.4,i 98.52,3468.8,l 98.99,3487.8,o 99.21,3492.2,b 100,3509.2,l";
const PK_STOPS = "0,0,i 0.24,0.14,l 3.63,4.07,o 3.87,4.21,l 4.15,4.21,b 4.77,4.55,i 5.01,4.69,l 6.73,6.68,o 6.97,6.82,l 7.25,6.82,b 7.88,7.16,i 8.11,7.3,l 15.68,16.09,o 15.92,16.23,l 16.21,16.23,b 16.83,16.57,i 17.07,16.71,l 25.59,26.61,o 25.83,26.75,l 26.12,26.75,b 26.74,27.09,i 26.98,27.23,l 34.5,35.97,o 34.74,36.11,l 35.03,36.11,b 35.65,36.45,i 35.89,36.59,l 42.46,44.22,o 42.7,44.36,l 42.99,44.36,b 43.61,44.7,i 43.85,44.84,l 47.47,49.04,o 47.71,49.18,l 48,49.18,b 48.62,49.52,i 48.86,49.66,l 52.44,53.82,o 52.68,53.96,l 52.96,53.96,b 53.59,54.3,i 53.83,54.44,l 56.73,57.82,o 56.97,57.96,l 57.26,57.96,b 57.88,58.3,i 58.12,58.44,l 62.5,63.53,o 62.74,63.67,l 63.03,63.67,b 63.65,64.01,i 63.89,64.15,l 66.99,67.75,o 67.23,67.89,l 67.52,67.89,b 68.14,68.23,i 68.38,68.37,l 73,73.74,o 73.24,73.88,l 73.53,73.88,b 74.15,74.22,i 74.39,74.36,l 79.32,80.09,o 79.56,80.23,l 79.85,80.23,b 80.47,80.57,i 80.71,80.71,l 90.43,92,o 90.67,92.14,l 90.95,92.14,b 91.58,92.48,i 91.81,92.62,l 93.53,94.6,o 93.76,94.74,l 94.05,94.74,b 94.67,95.08,i 94.91,95.22,l 96.5,97.07,o 96.74,97.21,l 97.03,97.21,b 97.65,97.55,i 97.89,97.69,l 99.76,99.86,o 100,100,l";
const EASE = { i: "ease-in", l: "linear", o: "ease-out", b: "ease-in-out" };

/* The robots themselves are driven here, from the same stops (0.63.7): a CSS motion path (offset-path) left the robot
   standing in the stage's corner on some iPhones. Each robot carries data-rt (its route) and data-t0 (when it set off,
   ms) or data-at (a still moment, s); one frame loop places every robot on the page, slowly (every 4 s) when the
   phone asks for less motion. botAt(rt, s) → [x, y, degrees] on the 358 px stage. */
const bez = (x1, y1, x2, y2) => (t) => {
  let lo = 0, hi = 1, u = t;
  for (let i = 0; i < 22; i++) {
    const x = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u;
    if (x < t) lo = u;
    else hi = u;
    u = (lo + hi) / 2;
  }
  return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
};
const EZ = { i: bez(0.42, 0, 1, 1), l: (t) => t, o: bez(0, 0, 0.58, 1), b: bez(0.42, 0, 0.58, 1) };
const stopsOf = (str) => str.split(" ").map((x) => {
  const [p, d, e] = x.split(",");
  return [+p, +d, EZ[e], 0];
});
let RT = null;
const routes = () =>
  (RT ||= {
    "vs-clean": { d: VS_P, T: VS_T, loop: true, st: stopsOf(VS_STOPS) },
    // home: the shortest way, a half turn, and backwards onto the contacts
    "vs-home": { d: VS_HOME, T: 14, st: [[0, 0, bez(0.45, 0, 0.55, 1), 0], [60, 183.85, EZ.b, 0], [68, 183.85, EZ.b, 180], [100, 225.85, EZ.l, 180]] },
    "vs-dock": { d: "M40 192 L40 170", T: 1, st: [[0, 0, EZ.l, 0], [100, 0, EZ.l, 0]] },
    "pk-mow": { d: PK_D, T: PK_T, loop: true, pct: true, st: stopsOf(PK_STOPS) },
    "pk-home": { d: PK_HOME, T: 32, pct: true, st: [[0, 0, bez(0.4, 0, 0.6, 1), 0], [86, (L) => L - 14, bez(0.15, 0, 0.35, 1), 0], [100, 100, EZ.l, 0]] },
    "pk-dock": { d: "M40 112 L40 80", T: 1, pct: true, st: [[0, 100, EZ.l, 0], [100, 100, EZ.l, 0]] },
  });
const NS = "http://www.w3.org/2000/svg", PATHS = new Map();
let MEASURE = null;
function pathOf(d) {
  let p = PATHS.get(d);
  if (p) return p;
  if (!MEASURE) {
    MEASURE = document.createElementNS(NS, "svg");
    MEASURE.setAttribute("aria-hidden", "true");
    MEASURE.style.cssText = "position:absolute;left:-10px;top:-10px;width:1px;height:1px;overflow:hidden;visibility:hidden;pointer-events:none";
    document.body.appendChild(MEASURE);
  }
  p = document.createElementNS(NS, "path");
  p.setAttribute("d", d);
  MEASURE.appendChild(p);
  p.L = p.getTotalLength();
  PATHS.set(d, p);
  return p;
}
export function botAt(rt, sec) {
  const r = routes()[rt];
  if (!r) return null;
  const p = pathOf(r.d), L = p.L;
  const t = r.loop ? ((sec % r.T) + r.T) % r.T : clamp(sec, 0, r.T), pc = (t / r.T) * 100, st = r.st;
  let i = 0;
  while (i < st.length - 2 && pc >= st[i + 1][0]) i++;
  const a = st[i], b = st[i + 1], f = b[0] > a[0] ? clamp((pc - a[0]) / (b[0] - a[0]), 0, 1) : 1, e = a[2](f);
  const dv = (v) => (typeof v === "function" ? v(L) : r.pct ? (v / 100) * L : v);
  const dist = clamp(dv(a[1]) + (dv(b[1]) - dv(a[1])) * e, 0, L), rot = a[3] + (b[3] - a[3]) * e;
  const q = p.getPointAtLength(dist), q1 = p.getPointAtLength(clamp(dist - 0.6, 0, L)), q2 = p.getPointAtLength(clamp(dist + 0.6, 0, L));
  return [q.x, q.y, (Math.atan2(q2.y - q1.y, q2.x - q1.x) * 180) / Math.PI + rot];
}
const ROOTS = new Set();
let LOOP = 0, slowAt = 0;
function placeBot(b) {
  const sec = b.dataset.t0 ? (Date.now() - +b.dataset.t0) / 1000 : +b.dataset.at || 0;
  const at = botAt(b.dataset.rt, sec);
  if (!at) return;
  const w = b.offsetWidth || 22, h = b.offsetHeight || 22;
  b.style.transform = `translate(${(at[0] - w / 2).toFixed(1)}px,${(at[1] - h / 2).toFixed(1)}px) rotate(${at[2].toFixed(1)}deg)`;
  b.dataset.placed = "1";
}
function botTick(now) {
  LOOP = 0;
  const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const move = !calm || now - slowAt > 4000;
  if (move) slowAt = now;
  let any = false;
  for (const root of ROOTS) {
    const bots = root.isConnected === false ? [] : root.querySelectorAll(".apb-vs-bot[data-rt], .apb-pk-bot[data-rt]");
    for (const b of bots) {
      any = true;
      // a still robot is placed once; a driving one every frame (every 4 s when the phone asks for less motion)
      if (!b.dataset.placed || (b.dataset.t0 && move)) placeBot(b);
    }
  }
  if (any) LOOP = requestAnimationFrame(botTick);
}
function kickBots(ctx) {
  if (ctx?.root) ROOTS.add(ctx.root);
  if (!LOOP && typeof requestAnimationFrame === "function") LOOP = requestAnimationFrame(botTick);
}
const kf = (name, stops, prop) => `@keyframes ${name}{${stops.split(" ").map((s) => { const [p, d, e] = s.split(","); return `${p}%{${prop(+d)};animation-timing-function:${EASE[e]}}`; }).join("")}}`;
const ROUTES = [
  kf("apb-vs-trail", VS_STOPS, (d) => `stroke-dashoffset:${(3509.2 - d).toFixed(1)}`),
  kf("apb-pk-trail", PK_STOPS, (d) => `stroke-dashoffset:${(1000 - d * 10).toFixed(1)}`),
].join("\n");

const heroCss = `
.apb-hero { position: relative; border-radius: 24px; overflow: hidden; transition: filter .6s; }
.apb-scene { position: relative; height: var(--sh); overflow: hidden; }
.apb-stage, .apb-txt { position: absolute; left: 50%; top: 0; width: 358px; height: var(--sh); margin-left: -179px; }
.apb-txt { pointer-events: none; }
.apb-hero.apb-card { border-radius: 18px; } .apb-card .apb-scene { height: 190px; }
.apb-card .apb-stage, .apb-card .apb-txt { transform: scale(var(--cs)); transform-origin: 50% 0; }
.apb-hero.apb-off:not(.apb-self) .apb-stage { filter: saturate(.35) brightness(.94); opacity: .82; }
.apb-hero.apb-gray-scene .apb-stage { filter: grayscale(.65) brightness(.95); }
.apb-hero.apb-gray-all { filter: grayscale(.85) opacity(.6); }
.apb-svg { position: absolute; left: 0; top: 0; display: block; overflow: visible; }
.apb-disp { position: absolute; display: flex; align-items: center; justify-content: center; font: 800 13px/1 var(--font-body, Inter, sans-serif); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; }
.apb-pill { position: absolute; padding: 6px 11px; border-radius: 12px; font-size: 13px; font-weight: 800; line-height: 1.25; color: #fff; background: rgba(255,255,255,.14); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); box-shadow: inset 3px 0 0 var(--dot); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: calc(100% - 28px); box-sizing: border-box; }
.apb-pill.lt { color: #1B1730; background: rgba(255,255,255,.9); box-shadow: inset 3px 0 0 var(--dot), 0 4px 12px -6px rgba(0,0,0,.3); }
.apb-top { position: absolute; left: 14px; right: 14px; top: 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px; color: #fff; }
.apb-top .apb-pill { max-width: 62%; flex: 0 1 auto; white-space: normal; }
.apb-chip { position: absolute; right: 14px; top: 12px; max-width: 44%; padding: 5px 9px; border-radius: 10px; background: rgba(14,19,38,.55); color: #fff; font-size: 12.5px; font-weight: 700; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.apb-glass { padding: 6px 10px; border-radius: 12px; background: rgba(255,255,255,.12); font-size: 12.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.apb-bar { position: absolute; left: 14px; right: 14px; bottom: 8px; padding: 5px 10px 6px; border-radius: 12px; background: rgba(14,19,38,.62); color: #fff; display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; font-weight: 700; }
.apb-bar > div { display: flex; justify-content: space-between; gap: 8px; } .apb-bar > div span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.apb-track { display: block; height: 4px; border-radius: 2px; background: rgba(255,255,255,.22); overflow: hidden; } .apb-track i { display: block; height: 100%; background: #9CC8F5; border-radius: 2px; transition: width .6s; }
.apb-op-bar { bottom: 6px; } .apb-op-seg { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; } .apb-op-seg i { height: 4px; border-radius: 2px; transition: background .4s; }
.apb-strip { height: 44px; box-sizing: border-box; padding: 0 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 12.5px; font-weight: 700; color: #1B1730; }
.apb-strip > span:first-child { display: flex; align-items: center; gap: 8px; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.apb-strip > span:first-child i { width: 8px; height: 8px; border-radius: 4px; flex: none; }
.apb-leg { display: flex; align-items: center; gap: 6px; color: #6B5A3E; font-weight: 600; white-space: nowrap; flex: none; }
.apb-vs-leg { width: 16px; height: 8px; border-radius: 4px; background: #F5ECDC; box-shadow: inset 0 0 0 1px #D9C7A8; }
.apb-pk-strip { height: 42px; color: #1F3B1A; } .apb-pk-strip .apb-leg { color: #3D5A2C; font-weight: 700; }
.apb-pk-leg { width: 16px; height: 4px; border-radius: 2px; background: repeating-linear-gradient(90deg,#C9A400 0 3px,transparent 3px 6px); }
.apb-door { position: absolute; right: 14px; bottom: 14px; width: 104px; box-sizing: border-box; padding: 7px 8px; border-radius: 12px; font-size: 12.5px; font-weight: 800; text-align: center; background: #FFF1E6; color: #9A3412; box-shadow: inset 3px 0 0 #C2410C; }
.apb-moon { animation: apb-moon 5s ease-in-out infinite; } @keyframes apb-moon { 50% { opacity: .75; } }
.apb-ping { transform-box: fill-box; transform-origin: center; animation: apb-ping 2.4s ease-out infinite; } @keyframes apb-ping { from { transform: scale(1); opacity: .8; } to { transform: scale(1.35); opacity: 0; } }
/* Kaffemaskine */
.apb-kf-flow { animation: apb-kf-wob 1.7s ease-in-out infinite; } @keyframes apb-kf-wob { 50% { stroke-width: 1.9; } }
.apb-kf-drip { opacity: 0; transform-box: fill-box; animation: apb-kf-drip 2.6s cubic-bezier(.55,0,1,.7) 3 both; } @keyframes apb-kf-drip { 0% { opacity: 0; transform: translateY(0); } 6% { opacity: 1; transform: translateY(0); } 32% { opacity: 1; transform: translateY(var(--dy)); } 33%, 100% { opacity: 0; transform: translateY(var(--dy)); } }
.apb-kf-milk { animation: apb-kf-wob 1.7s ease-in-out infinite, apb-kf-milk var(--t) linear forwards; } @keyframes apb-kf-milk { 0%, 40% { stroke: #F1E7D6; } 46%, 100% { stroke: #6A3A1C; } }
.apb-kf-rise { animation: apb-kf-rise var(--t) cubic-bezier(.3,.15,.35,1) forwards; } @keyframes apb-kf-rise { to { transform: translateY(var(--h)); } }
.apb-kf-crema { opacity: 0; animation: apb-kf-crema var(--t) ease-in forwards; } @keyframes apb-kf-crema { 0%, 25% { opacity: 0; } 100% { opacity: 1; } }
.apb-kf-steam { opacity: 0; transform-box: fill-box; animation: apb-kf-steam 4.8s ease-in-out infinite; } @keyframes apb-kf-steam { 0% { opacity: 0; transform: translateY(6px); } 40% { opacity: .5; } 100% { opacity: 0; transform: translateY(-24px); } }
.apb-kf-busy { position: absolute; left: 14px; bottom: 14px; width: 112px; color: #fff; display: flex; flex-direction: column; gap: 6px; }
.apb-kf-busy span:first-child { font-size: 12.5px; font-weight: 700; opacity: .85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.apb-kf-busy b { font: 800 28px/1 var(--font-display); white-space: nowrap; }
.apb-kf-bar { height: 5px; border-radius: 3px; background: rgba(255,255,255,.16); overflow: hidden; } .apb-kf-bar i { display: block; height: 100%; border-radius: 3px; background: linear-gradient(90deg,#E8A15A,#F2C48B); transition: width 1s linear; }
/* Opvaskemaskine */
.apb-op-spin { transform-origin: 0 0; animation: apb-op-spin 2.2s linear infinite; } @keyframes apb-op-spin { to { transform: rotate(360deg); } }
.apb-op-drop { opacity: 0; transform-box: fill-box; animation: apb-op-drop 1.6s infinite; } @keyframes apb-op-drop { 0% { opacity: 0; transform: translate(0,0); animation-timing-function: cubic-bezier(.2,.7,.4,1); } 12% { opacity: .9; } 60% { opacity: .85; transform: translate(var(--dx),-46px); animation-timing-function: cubic-bezier(.5,0,.85,.45); } 100% { opacity: 0; transform: translate(calc(var(--dx) * 1.4),-30px); } }
.apb-op-mist { animation: apb-op-mist 3.4s ease-in-out infinite; } @keyframes apb-op-mist { 50% { opacity: .28; } }
.apb-op-steam { opacity: 0; transform-box: fill-box; animation: apb-op-steam 5s ease-in-out infinite; } @keyframes apb-op-steam { 0% { opacity: 0; transform: translateY(8px); } 45% { opacity: .45; } 100% { opacity: 0; transform: translateY(-26px); } }
.apb-op-off .apb-op-spin { animation-play-state: paused; }
.apb-op-moon { animation: apb-op-moon 6s ease-in-out infinite; } @keyframes apb-op-moon { 50% { opacity: .55; } }
/* Ovn */
.apb-ov-fan { transform-box: fill-box; transform-origin: center; animation: apb-ov-spin 1.2s linear infinite; } @keyframes apb-ov-spin { to { transform: rotate(360deg); } }
.apb-ov-heat { opacity: 0; animation: apb-ov-heat 3.4s ease-in-out infinite; } @keyframes apb-ov-heat { 0% { opacity: 0; transform: translateY(6px); } 40% { opacity: .75; } 100% { opacity: 0; transform: translateY(-24px); } }
.apb-ov-steam { opacity: 0; animation: apb-ov-steam 5.5s ease-out infinite; } @keyframes apb-ov-steam { 0% { opacity: 0; transform: translate(0,6px) scale(.7); } 30% { opacity: .5; } 100% { opacity: 0; transform: translate(8px,-28px) scale(1.35); } }
.apb-ch-flow { animation: apb-ch-flow 1.2s linear infinite; } @keyframes apb-ch-flow { to { stroke-dashoffset: -40; } }
.apb-af-air { transform-box: view-box; transform-origin: 168px 134px; opacity: .7; animation: apb-af-air 2.4s linear infinite; } @keyframes apb-af-air { to { transform: rotate(360deg); } }
.apb-ov-off .apb-af-air { animation-play-state: paused; }
.apb-ov-glow { animation: apb-ov-glow 4.5s ease-in-out infinite; } @keyframes apb-ov-glow { 50% { opacity: .82; } }
.apb-ov-off .apb-ov-fan, .apb-ov-off .apb-ov-glow, .apb-ov-nofan .apb-ov-fan { animation-play-state: paused; }
.apb-ov-prog { font-size: 12.5px; font-weight: 700; opacity: .85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.apb-ov-foot { position: absolute; left: 14px; right: 14px; bottom: 10px; color: #fff; display: flex; flex-direction: column; gap: 5px; }
.apb-ov-foot > div { display: flex; justify-content: space-between; gap: 8px; font-size: 12.5px; font-weight: 700; } .apb-ov-foot > div span:last-child { opacity: .8; text-align: right; }
.apb-ov-track { height: 5px; border-radius: 3px; background: rgba(255,255,255,.15); overflow: hidden; } .apb-ov-track i { display: block; height: 100%; border-radius: 3px; background: linear-gradient(90deg,#FFB547,#E4572E); transition: width 1s cubic-bezier(.4,0,.2,1); }
/* Kogeplade */
.apb-kp-steam { opacity: 0; animation: apb-kp-steam 5.6s ease-out infinite; } @keyframes apb-kp-steam { 0% { opacity: 0; transform: translateY(8px) scaleX(.8); } 25% { opacity: .55; } 100% { opacity: 0; transform: translateY(-70px) scaleX(1.4); } }
.apb-kp-bub { opacity: 0; transform-box: fill-box; transform-origin: center; animation: apb-kp-bub 1.3s ease-in-out infinite; } @keyframes apb-kp-bub { 0% { transform: scale(.2); opacity: 0; } 45% { opacity: .95; } 100% { transform: scale(1.15); opacity: 0; } }
.apb-kp-oil { animation: apb-kp-oil 2.8s ease-in-out infinite; } @keyframes apb-kp-oil { 50% { opacity: .25; } }
.apb-kp-fan { transform-box: fill-box; transform-origin: center; animation: apb-kp-spin 1.4s linear infinite; } @keyframes apb-kp-spin { to { transform: rotate(360deg); } }
.apb-kp-off .apb-kp-steam, .apb-kp-off .apb-kp-bub, .apb-kp-off .apb-kp-oil { animation: none; opacity: 0; }
.apb-kp-z { transition: opacity 2.4s ease; }
.apb-kp-lv { position: absolute; left: 153px; font-size: 11px; font-weight: 800; }
.apb-kp-hood { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 12px; background: rgba(255,255,255,.12); font-size: 12.5px; font-weight: 700; white-space: nowrap; min-width: 0; overflow: hidden; text-overflow: ellipsis; } .apb-kp-hood svg { flex: none; }
/* Emhætte */
.apb-eh-fan { transform-box: fill-box; transform-origin: center; animation: apb-eh-spin var(--f, 1.6s) linear infinite; } @keyframes apb-eh-spin { to { transform: rotate(360deg); } }
.apb-eh-steam { opacity: 0; transform-box: fill-box; transform-origin: center; animation: apb-eh-up var(--d, 4s) cubic-bezier(.4,0,.6,1) infinite; } @keyframes apb-eh-up { 0% { opacity: 0; transform: translate(0,0) scale(.6); } 25% { opacity: .75; transform: translate(calc(var(--dx) * .2),-12px) scale(1.1,1); } 80% { opacity: .4; } 100% { opacity: 0; transform: translate(var(--dx),-56px) scale(.3,1.5); } }
.apb-eh-nofan .apb-eh-fan { animation-play-state: paused; } .apb-eh-nofan .apb-eh-steam { animation: apb-eh-drift 7s ease-out infinite; } @keyframes apb-eh-drift { 0% { opacity: 0; transform: translate(0,0) scale(.6); } 25% { opacity: .55; } 100% { opacity: 0; transform: translate(calc(var(--dx) * -1.6),-58px) scale(1.9); } }
.apb-eh-ping { transform-box: fill-box; transform-origin: center; animation: apb-eh-ping 2.8s ease-out infinite; } @keyframes apb-eh-ping { 0% { transform: scale(.6); opacity: .8; } 100% { transform: scale(2.2); opacity: 0; } }
.apb-eh-dead .apb-eh-fan { animation-play-state: paused; } .apb-eh-dead { filter: grayscale(.7); opacity: .55; }
/* Køleskab / Fryser */
.apb-ks-air { opacity: 0; transform-box: fill-box; animation: apb-ks-air var(--d, 7s) ease-in-out infinite; } @keyframes apb-ks-air { 0% { opacity: 0; transform: translateY(-6px); } 35% { opacity: .55; } 100% { opacity: 0; transform: translateY(34px); } }
.apb-ks-spark { opacity: 0; transform-box: fill-box; transform-origin: center; animation: apb-ks-spark 5.5s ease-in-out infinite; } @keyframes apb-ks-spark { 0%, 70%, 100% { opacity: 0; transform: scale(.6); } 82% { opacity: .85; transform: scale(1); } }
.apb-ks-fan { transform-box: fill-box; transform-origin: center; animation: apb-ks-fan var(--f, 3s) linear infinite; } @keyframes apb-ks-fan { to { transform: rotate(360deg); } }
.apb-ks-card, .apb-fr-card { position: absolute; right: 14px; top: 16px; box-sizing: border-box; padding: 12px 10px; border-radius: 20px; display: flex; flex-direction: column; align-items: center; gap: 2px; text-align: center; }
.apb-ks-card { width: 104px; background: rgba(255,255,255,.72); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); box-shadow: 0 10px 24px -16px rgba(31,100,184,.6); color: #1B1730; }
.apb-ks-card b, .apb-fr-card b { font: 800 46px/1 var(--font-display); white-space: nowrap; }
.apb-ks-mode { font-size: 11.5px; font-weight: 800; color: #1F64B8; letter-spacing: .06em; text-transform: uppercase; } .apb-ks-sub { font-size: 11.5px; font-weight: 600; color: #4E4868; }
.apb-fr-card { width: 116px; gap: 4px; color: #fff; background: rgba(255,255,255,.12); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); box-shadow: inset 0 0 0 1px rgba(255,255,255,.14); }
.apb-fr-mode { display: flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #BFE0FF; } .apb-fr-sub { font-size: 11.5px; font-weight: 600; color: #D6E6F5; line-height: 1.35; }
.apb-fr-mist { opacity: 0; transform-box: fill-box; animation: apb-fr-mist var(--d, 9s) ease-in-out infinite; } @keyframes apb-fr-mist { 0% { opacity: 0; transform: translate(0,-4px); } 40% { opacity: .4; } 100% { opacity: 0; transform: translate(var(--x, 6px),26px); } }
.apb-fr-spark { opacity: 0; transform-box: fill-box; transform-origin: center; animation: apb-fr-spark 6s ease-in-out infinite; } @keyframes apb-fr-spark { 0%, 72%, 100% { opacity: 0; transform: scale(.5) rotate(0); } 84% { opacity: .9; transform: scale(1) rotate(20deg); } }
.apb-fr-flake { transform-box: fill-box; transform-origin: center; animation: apb-fr-flake 14s linear infinite; } @keyframes apb-fr-flake { to { transform: rotate(360deg); } }
/* Vaskemaskine: ~50 rpm with a 1 s ramp, reverses every 10 s; the laundry is lifted and falls */
.apb-vm-drum { transform-box: view-box; transform-origin: 179px 140px; animation: apb-vm-drum 20s infinite; }
@keyframes apb-vm-drum { 0% { transform: rotate(0deg); animation-timing-function: ease-in; } 5% { transform: rotate(150deg); animation-timing-function: linear; } 35% { transform: rotate(1950deg); animation-timing-function: ease-out; } 40% { transform: rotate(2100deg); } 50% { transform: rotate(2100deg); animation-timing-function: ease-in; } 55% { transform: rotate(1950deg); animation-timing-function: linear; } 85% { transform: rotate(150deg); animation-timing-function: ease-out; } 90% { transform: rotate(0deg); } 100% { transform: rotate(0deg); } }
.apb-vm-tumble { transform-box: view-box; transform-origin: 179px 140px; animation: apb-vm-tumble 20s infinite; }
@keyframes apb-vm-tumble { 0% { transform: rotate(0deg); animation-timing-function: linear; } ${[5, 11, 17, 23, 29].map((p) => `${p}% { transform: rotate(0deg); animation-timing-function: ease-out; } ${p + 2.5}% { transform: rotate(90deg); animation-timing-function: ease-in; } ${p + 4.5}% { transform: rotate(0deg); animation-timing-function: linear; }`).join(" ")} ${[55, 61, 67, 73, 79].map((p) => `${p}% { transform: rotate(0deg); animation-timing-function: ease-out; } ${p + 2.5}% { transform: rotate(-90deg); animation-timing-function: ease-in; } ${p + 4.5}% { transform: rotate(0deg); animation-timing-function: linear; }`).join(" ")} 100% { transform: rotate(0deg); } }
.apb-vm-spin .apb-vm-drum, .apb-vm-spin .apb-vm-tumble { animation: apb-vm-fast .11s linear infinite; } @keyframes apb-vm-fast { to { transform: rotate(360deg); } }
.apb-vm-wave { animation: apb-vm-wave 4s ease-in-out infinite alternate; } @keyframes apb-vm-wave { to { transform: translateX(-36px); } }
.apb-vm-bub { opacity: 0; transform-box: fill-box; animation: apb-vm-bub 5s ease-in infinite; } @keyframes apb-vm-bub { 0% { transform: translateY(0); opacity: 0; } 20% { opacity: .9; } 100% { transform: translateY(-34px); opacity: 0; } }
.apb-vm-still .apb-vm-drum, .apb-vm-still .apb-vm-tumble, .apb-vm-still .apb-vm-wave, .apb-vm-still .apb-vm-bub { animation-play-state: paused; }
.apb-vm-ph { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; padding: 10px 10px 4px; }
.apb-ph { display: flex; flex-direction: column; align-items: center; gap: 5px; min-height: 30px; justify-content: center; }
.apb-ph i { width: 100%; height: 5px; border-radius: 3px; } .apb-ph b { font-size: 11.5px; font-weight: 600; color: #3E4E6C; white-space: nowrap; } .apb-ph.on b { font-weight: 800; color: #123A70; }
.apb-vm-ph.dark .apb-ph b { color: #D9DEF5; }
.apb-vm-line { font-size: 11.5px; font-weight: 600; color: #3E4E6C; text-align: center; padding: 0 10px 10px; min-height: 14px; } .apb-vm-line.dark { color: #D9DEF5; }
/* Tørretumbler: 2,6 s a turn, reverses every 20 s; dry laundry lifts high and falls; mild warmth */
.apb-tt-drum { transform-box: view-box; transform-origin: 179px 136px; animation: apb-tt-drum 40s infinite; }
@keyframes apb-tt-drum { 0% { transform: rotate(0deg); animation-timing-function: ease-in; } 2.5% { transform: rotate(69deg); animation-timing-function: linear; } 42.5% { transform: rotate(2284deg); animation-timing-function: ease-out; } 45% { transform: rotate(2353deg); } 50% { transform: rotate(2353deg); animation-timing-function: ease-in; } 52.5% { transform: rotate(2284deg); animation-timing-function: linear; } 92.5% { transform: rotate(69deg); animation-timing-function: ease-out; } 95% { transform: rotate(0deg); } 100% { transform: rotate(0deg); } }
.apb-tt-tumble { transform-box: view-box; transform-origin: 179px 136px; animation: apb-tt-tumble 40s infinite; } .apb-tt-tumble2 { animation-delay: -1.2s; }
@keyframes apb-tt-tumble { 0% { transform: rotate(0deg); animation-timing-function: linear; } ${[2.5, 9, 15.5, 22, 28.5, 35].map((p) => `${p}% { transform: rotate(0deg); animation-timing-function: ease-out; } ${p + 4}% { transform: rotate(100deg); animation-timing-function: ease-in; } ${p + 5.5}% { transform: rotate(0deg); animation-timing-function: linear; }`).join(" ")} ${[52.5, 59, 65.5, 72, 78.5, 85].map((p) => `${p}% { transform: rotate(0deg); animation-timing-function: ease-out; } ${p + 4}% { transform: rotate(-100deg); animation-timing-function: ease-in; } ${p + 5.5}% { transform: rotate(0deg); animation-timing-function: linear; }`).join(" ")} 100% { transform: rotate(0deg); } }
.apb-tt-heat { animation: apb-tt-heat 4.2s ease-in-out infinite; } @keyframes apb-tt-heat { 0% { transform: translateY(8px); opacity: 0; } 40% { opacity: .5; } 100% { transform: translateY(-26px); opacity: 0; } }
.apb-tt-glow { animation: apb-tt-glow 7s ease-in-out infinite; } @keyframes apb-tt-glow { 50% { opacity: .55; } }
.apb-tt-still .apb-tt-drum, .apb-tt-still .apb-tt-tumble, .apb-tt-still .apb-tt-heat, .apb-tt-still .apb-tt-glow { animation-play-state: paused; } .apb-tt-still .apb-tt-heat, .apb-tt-still .apb-tt-glow { opacity: 0; }
.apb-tt-panel { padding: 10px 14px 12px; display: flex; flex-direction: column; gap: 8px; color: #1B1730; }
.apb-tt-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; } .apb-tt-head b { font-size: 15px; } .apb-tt-head span { font-size: 12.5px; font-weight: 700; color: #7A3A1E; text-align: right; }
.apb-tt-track { height: 8px; border-radius: 4px; background: #F6C9B6; } .apb-tt-track i { background: #C2410C; border-radius: 4px; }
.apb-tt-phs { display: grid; grid-template-columns: 1fr 1fr 1.6fr 1fr; gap: 6px; } .apb-tt-phs span { text-align: center; font-size: 11px; font-weight: 600; color: #7A5A4E; white-space: nowrap; } .apb-tt-phs span.on { font-weight: 800; color: #8A2A12; }
.apb-tt-panel.dark { color: #fff; } .apb-tt-panel.dark .apb-tt-head span, .apb-tt-panel.dark .apb-tt-phs span { color: #D9DEF5; } .apb-tt-panel.dark .apb-tt-track { background: rgba(255,255,255,.2); }
/* Robotstøvsuger and Robotplæneklipper: real speeds along their routes */
.apb-vs-bot, .apb-pk-bot { position: absolute; left: 0; top: 0; transform-origin: 50% 50%; will-change: transform; }
.apb-vs-bot:not([data-placed]), .apb-pk-bot:not([data-placed]) { visibility: hidden; }
.apb-vs-bot { width: 22px; height: 22px; } .apb-pk-bot { width: 28px; height: 22px; } .apb-vs-bot svg, .apb-pk-bot svg { display: block; }
.apb-vs-brush { transform-box: fill-box; transform-origin: center; animation: apb-vs-spin .7s linear infinite; } @keyframes apb-vs-spin { to { transform: rotate(-360deg); } }
.apb-vs-led { animation: apb-vs-breathe 3.2s ease-in-out infinite; } @keyframes apb-vs-breathe { 50% { opacity: .25; } }
.apb-vs-still .apb-vs-led { animation: none; }
.apb-pk-led { animation: apb-pk-breathe 3.4s ease-in-out infinite; } @keyframes apb-pk-breathe { 50% { opacity: .25; } }
.apb-pk-sway { transform-box: fill-box; transform-origin: center; animation: apb-pk-sway 6s ease-in-out infinite alternate; } @keyframes apb-pk-sway { to { transform: rotate(4deg) scale(1.02); } }
${ROUTES}
/* Ventilation */
.apb-nv-flow { stroke-dasharray: 3 15; animation: apb-nv-flow 6s linear infinite; } @keyframes apb-nv-flow { to { stroke-dashoffset: -72; } }
.apb-nv-fan { transform-box: view-box; animation: apb-nv-fan 2.4s linear infinite; } @keyframes apb-nv-fan { to { transform: rotate(360deg); } }
.apb-nv-heat { opacity: 0; animation: apb-nv-heat 3.6s ease-in-out infinite; } @keyframes apb-nv-heat { 0% { opacity: 0; transform: translateY(0); } 30% { opacity: .9; } 100% { opacity: 0; transform: translateY(-52px); } }
.apb-nv-still, .apb-nv-still * { animation-play-state: paused !important; }
.apb-nv-t { position: absolute; display: flex; flex-direction: column; line-height: 1.15; color: #fff; } .apb-nv-t span { font-size: 11px; font-weight: 700; opacity: .75; } .apb-nv-t b { font: 800 22px/1.15 var(--font-display); }
.apb-nv-pill { left: 50%; top: 12px; transform: translateX(-50%); font-size: 12.5px; max-width: 46%; }
.apb-nv-core { position: absolute; left: 50%; top: 102px; width: 100px; margin-left: -50px; text-align: center; line-height: 1; color: #fff; } .apb-nv-core b { font: 800 26px/1 var(--font-display); } .apb-nv-core span { display: block; font-size: 10.5px; font-weight: 700; opacity: .85; margin-top: 3px; }
/* Varmepumpe */
.apb-hp-pivot { transform-box: view-box; transform-origin: 100px 92px; transition: transform 1.8s cubic-bezier(.45,0,.55,1); }
.apb-hp-swing { animation: apb-hp-swing 7s cubic-bezier(.45,0,.55,1) infinite alternate; } @keyframes apb-hp-swing { from { transform: rotate(4deg); } to { transform: rotate(58deg); } }
.apb-hp-wave { opacity: 0; animation: apb-hp-wave 3.8s ease-out infinite; } @keyframes apb-hp-wave { 0% { opacity: 0; transform: translateX(0); } 25% { opacity: .9; } 100% { opacity: 0; transform: translateX(74px); } }
.apb-hp-scan { transform-box: view-box; transform-origin: 116px 66px; animation: apb-hp-scan 6s cubic-bezier(.45,0,.55,1) infinite alternate; } @keyframes apb-hp-scan { from { transform: rotate(-14deg); } to { transform: rotate(22deg); } }
.apb-hp-fan { transform-box: view-box; transform-origin: 268px 190px; animation: apb-hp-fan 1s linear infinite; } @keyframes apb-hp-fan { to { transform: rotate(360deg); } }
.apb-hp-room { position: absolute; right: 14px; top: 100px; text-align: right; line-height: 1.1; color: #1B1730; } .apb-hp-room span { font-size: 11px; font-weight: 700; color: #7A3A12; } .apb-hp-room b { display: block; font: 800 20px/1.1 var(--font-display); }
.apb-hp-facts { position: absolute; left: 14px; bottom: 14px; display: flex; gap: 16px; color: #1B3F7A; line-height: 1.1; } .apb-hp-facts span { font-size: 11px; font-weight: 700; } .apb-hp-facts b { display: block; font: 800 22px/1.1 var(--font-display); }
/* Calm when the appliance doesn't answer; a still frame for reduced motion. */
.apb-off .apb-stage *, .apb-off .apb-stage { animation-play-state: paused !important; }
@media (prefers-reduced-motion: reduce) { .apb-stage, .apb-stage * { animation-play-state: paused !important; transition: none !important; } .apb-g { animation: none !important; } }
`;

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
.apb-ctl { display: grid; gap: 8px; }
.apb-live { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.apb-tgt { display: grid; grid-template-columns: 64px minmax(0, 1fr) 64px; gap: 8px; align-items: center; }
.apb-tb { height: 64px; border: 0; border-radius: 20px; background: color-mix(in srgb, #C2410C 10%, var(--surface)); color: color-mix(in oklab, #7A3A12 80%, var(--ink)); font: 700 30px/1 var(--font-body, inherit); cursor: pointer; } .apb-tb:disabled { opacity: .45; cursor: default; }
.apb-tgtv { height: 64px; border-radius: 20px; color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; transition: background .3s; }
.apb-tgtv span { font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; } .apb-tgtv b { font: 800 28px/1 var(--font-display); }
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
${heroCss}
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
  "Skyller …": "Rinsing …", "Vælg drik": "Choose a drink", "Varmer op": "Heating up", Mælkeskum: "Milk foam", "{n} s": "{n} s",
  Forvask: "Pre-wash", Vask: "Wash", Skyl: "Rinse", Tørring: "Drying", "Færdig og tør": "Finished and dry", "Døren kan åbnes": "The door can be opened", "Tænd for at vælge program": "Turn on to choose a programme", "{h} t {m} min": "{h} h {m} min", "færdig {time} ved start nu": "done {time} if started now",
  Steger: "Cooking", Forvarmer: "Preheating", "Holder varmt": "Keeping warm", Lader: "Charging", Effekt: "Power", "Kold · {t}": "Cold · {t}", "Køler af · {t}": "Cooling down · {t}", "{t} af {s}": "{t} of {s}", "tiden starter, når den er varm": "the timer starts when it is hot",
  "{n} zoner i brug": "{n} zones in use", "Emhætte trin {n}": "Hood step {n}", Loftet: "The loft", "Emhætte svarer ikke": "Hood not responding", "Emhætte slukket": "Hood off",
  "Suget er slukket": "Extraction is off", "Automatik · trin {n}": "Automatic · step {n}", "Trin {n}": "Step {n}", "Ingen målinger": "No readings", "Pande {t}": "Pan {t}", "Luft {v}": "Air {v}",
  "Super-køl": "Super cool", "Super-frys": "Super freeze", Indstillet: "Set to", "køler hårdt nu": "cooling hard now", "køler stille": "cooling quietly", "fryser hårdt nu": "freezing hard now", "fryser roligt": "freezing calmly", "Dør åben {m} min": "Door open {m} min",
  Centrifuger: "Spin", Planlagt: "Planned", "Køler af": "Cooling down", Knækbeskyttelse: "Wrinkle guard", "START {time}": "START {time}",
  "Kanterne først, derefter i baner": "Edges first, then in lanes", "Kører hjem til stationen": "Driving home to its base", "Holder stille, hvor den er": "Standing still where it is", "Lader op": "Charging", Illustration: "Illustration", "Står i stationen": "In its station",
  "Står klar i stationen": "Ready in its station", "Følger kablet hjem til stationen": "Following the wire home", "Står stille på plænen": "Standing still on the lawn", "Stopper ved kanten, drejer og kører videre": "Stops at the edge, turns and carries on", "Kabel hjem": "Wire home",
  "Udeluft ind": "Outdoor air in", "Til huset": "To the house", "Fra huset": "From the house", "Afkast ud": "Exhaust out", "Bypass · trin {n}": "Bypass · step {n}", "Auto · trin {n}": "Auto · step {n}", Bypass: "Bypass", "køler med udeluft": "cooling with outdoor air", genvundet: "recovered",
  Kompressor: "Compressor", Mål: "Target", "Kun blæser": "Fan only", Koldere: "Colder", Varmere: "Warmer", Ude: "Outdoor", Inde: "Indoors", "Venter · varmt nok": "Waiting · warm enough", "Køler ned": "Cooling down",
  "{name} går i gang": "{name} is starting", "{name} kører hjem": "{name} is heading home", "{name} bipper": "{name} is beeping", "{name} kunne ikke startes": "{name} couldn't be started", "{name} venter stadig med at starte – tryk Start på maskinen": "{name} is still waiting to start – press Start on the machine", "Planen er fortrudt": "The plan is cancelled",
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
