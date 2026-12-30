/* The big Apparater card's buttons on Køkkenskærmen (0.90.0): three buttons with the essentials, for the robot vacuum,
   the washer, the dryer, the oven, the hob and the EV charger, as the dishwasher (0.88.0) and the coffee machine
   (0.89.2) have them. Each machine has its own buttons while it stands still and others while it runs. A machine that
   cannot be started from here says why instead of showing buttons that would not work.
   Everything is generic: programmes are found by Home Connect's own keys, a robot's rooms by its own favourites. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { kindName } from "./hv-appliances.js";
import { startCapability, planStart, cancelPlan, callSvc, rememberPlan, priceSlots, cheapestWindow, nextDeadline, progInfo, DOOR_TEXT } from "./hv-cheap.js";
import { evCars, setCar } from "./hv-energy.js";
import { screenArea } from "./hv-hjemrum.js";

export const KINDS = new Set(["vacuum", "washer", "dryer", "oven", "hob", "charger"]);
const RUNNING = new Set(["run", "paused", "scheduled"]);
const LEAVE_HOURS = 24;

const btn = (a, v, icon, label, sub, pri = false, extra = "") => `<button class="kk-db${pri ? " pri" : ""}" data-act="kk-ab" data-v="${v}" data-id="${esc(a.id)}"${extra}>${svg(icon)}<b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</button>`;
const note = (icon, text) => `<div class="kk-dnote">${svg(icon)}<span>${esc(text)}</span></div>`;
const row = (h) => (h ? `<div class="kk-dbtns">${h}</div>` : "");
const st = (ctx, id) => (id ? ctx.hass?.states?.[id] : null);
const num = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));

/* ------------------------------------------------------------------ what each machine can do */
function cheapAt(ctx, a, prog) {
  let slots = [];
  try {
    slots = priceSlots(ctx);
  } catch (e) {
    slots = [];
  }
  if (slots.length < 2) return null;
  const w = cheapestWindow(slots, progInfo(a, prog || "", ctx).min, { until: nextDeadline(new Date(), ctx) });
  return w.fits ? +w.start : null;
}
const findProg = (cap, ...res) => {
  for (const re of res) {
    const k = cap.programs.find((p) => re.test(p.key))?.key;
    if (k) return k;
  }
  return null;
};
// the washer: cotton at 40°, and a quick wash
function washer(cap) {
  const cotton = findProg(cap, /washer_program_cotton$/, /washer_program_cotton(?!_eco)/);
  const quick = findProg(cap, /super_?15/, /quick|speed|express|kurz|hurtig/);
  return { main: cotton, mainOpt: cotton ? { laundry_care_washer_option_temperature: "laundry_care_washer_enum_type_temperature_g_c_40" } : null, alt: quick, altOpt: null };
}
// the dryer: cotton dried for the cupboard, and dried for the iron
function dryer(cap) {
  const cotton = findProg(cap, /dryer_program_cotton$/, /dryer_program_(mix|synthetic)$/);
  const T = (t) => ({ laundry_care_dryer_option_drying_target: `laundry_care_dryer_enum_type_drying_target_${t}` });
  return { main: cotton, mainOpt: cotton ? T("cupboard_dry") : null, alt: cotton, altOpt: cotton ? T("iron_dry") : null };
}
// the robot's favourites (Roomba+), the whole home and the screen's room (the kitchen as a start)
function favourites(ctx, a) {
  const favs = st(ctx, a.entity)?.attributes?.favorites;
  if (!Array.isArray(favs) || !favs.length) return { all: null, room: null };
  const clean = favs.filter((f) => f && f.id && f.name);
  const all = clean.find((f) => /overalt|hele|whole|everywhere|alle rum/i.test(f.name)) || null;
  const aid = screenArea(ctx), area = (aid && ctx.hass?.areas?.[aid]?.name) || "";
  const room = clean.find((f) => area && f.name.toLowerCase() === area.toLowerCase()) || clean.find((f) => /^k(ø|o)kken$/i.test(f.name)) || clean.find((f) => f !== all) || null;
  return { all, room };
}
// the car on the charger (by the charger's name, or the one that is plugged in)
function carOn(ctx, a) {
  let cars = [];
  try {
    cars = evCars(ctx);
  } catch (e) {
    cars = [];
  }
  const plugged = cars.filter((c) => c.connected || c.status === "charging" || c.charging);
  const nm = String(a.name || "").toLowerCase();
  return plugged.find((c) => c.charger && nm && (nm.includes(c.charger.toLowerCase()) || c.charger.toLowerCase().includes(nm))) || plugged[0] || null;
}

/* ------------------------------------------------------------------ the buttons */
export function applButtons(ctx, a, s) {
  const t = ctx.t, key = s?.key || "";
  if (!a || !KINDS.has(a.kind) || key === "offline") return "";
  if (a.kind === "vacuum") {
    const at = st(ctx, a.entity)?.attributes || {}, F = favourites(ctx, a);
    const leave = ctx.data?.plans?.[a.id]?.mode === "leave";
    if (key === "run") return row(btn(a, "vpause", "pause", t("Pause"), "", true) + btn(a, "vhome", "home", t("Kør hjem"), ""));
    if (key === "paused") return row(btn(a, "vgo", "play", t("Fortsæt"), "", true) + btn(a, "vhome", "home", t("Kør hjem"), ""));
    const lv = leave ? btn(a, "vleave-off", "homeout", t("Når I går"), t("Venter · tryk for at annullere"), true, ' aria-pressed="true"') : btn(a, "vleave", "homeout", t("Når I går"), t("Hele huset"));
    if (at.bin_full) return note("vacuum", t("Tøm beholderen, så kan den køre igen")) + row(lv);
    return row(btn(a, "vall", "vacuum", t("Hele huset"), t("Nu"), !leave) + (F.room ? btn(a, "vroom", "room", t("{room} nu", { room: F.room.name }), "") : "") + lv);
  }
  if (a.kind === "charger") {
    const c = carOn(ctx, a);
    if (!c) return note("car", t("Ingen bil sat til"));
    if (c.status === "charging" || c.charging) return row(btn(a, "cpause", "pause", t("Pause"), c.name, true) + btn(a, "coff", "power", t("Stop"), "") + btn(a, "csmart", "bolt", t("Billigst i stedet"), ""));
    return row(btn(a, "cnow", "bolt", t("Lad nu"), c.name, true) + btn(a, "csmart", "clock", t("Lad billigst"), t("Efter planen")) + btn(a, "c80", "battery", t("Lad til 80 %"), t("Nu")));
  }
  const cap = startCapability(ctx, a);
  if (cap.mode !== "hc") return "";
  if (a.kind === "hob") {
    if (cap.power !== true) return "";
    const left = num(st(ctx, cap.ents.alarm)?.state);
    const timer = cap.ents.alarm ? (left > 0 ? btn(a, "tstop", "timer", t("Sluk minuturet"), t("{n} min tilbage", { n: Math.ceil(left / 60) })) : btn(a, "t5", "timer", t("Minutur"), t("5 min")) + btn(a, "t10", "timer", t("Minutur"), t("10 min"))) : "";
    return row(timer + (cap.ents.power ? btn(a, "hoff", "power", t("Sluk"), t("Kogepladen")) : ""));
  }
  if (a.kind === "oven") {
    if (RUNNING.has(key)) {
      const sp = num(st(ctx, cap.ents.setpoint)?.state);
      return row(btn(a, "ostop", "power", t("Sluk"), "", true) + (sp != null ? btn(a, "oplus", "up", t("+10°"), t("{n}°", { n: sp + 10 })) : "") + (cap.ents.alarm ? btn(a, "t10", "timer", t("Minutur"), t("10 min")) : ""));
    }
    if (cap.remote === false) return note("oven", t("Slå fjernstart til på ovnen"));
    const hot = findProg(cap, /heating_mode_hot_air$/, /hot_air/), pizza = findProg(cap, /pizza/);
    return row((hot ? btn(a, "o180", "oven", t("Varmluft"), "180°", true) + btn(a, "o220", "oven", t("Varmluft"), "220°") : "") + (pizza ? btn(a, "opizza", "flame", t("Pizza"), "220°") : ""));
  }
  // the washer and the dryer
  if (key === "scheduled") return row(btn(a, "cancel", "x", t("Annullér"), t("Den planlagte start")));
  if (key === "run") return row((cap.ents.pause ? btn(a, "pause", "pause", t("Pause"), "", true) : "") + (cap.stop ? btn(a, "stop", "power", t("Stop"), "") : ""));
  if (key === "paused") return row((cap.ents.resume ? btn(a, "resume", "play", t("Fortsæt"), "", true) : "") + (cap.stop ? btn(a, "stop", "power", t("Stop"), "") : ""));
  if (cap.remote === false) return note(a.kind, t("Tryk Fjernstart på maskinen først"));
  const P = a.kind === "washer" ? washer(cap) : dryer(cap);
  if (!P.main) return "";
  const c = cheapAt(ctx, a, P.main);
  const mainSub = a.kind === "washer" ? t("Bomuld 40°") : t("Skabstørt");
  return row(btn(a, "now", "play", t("Start nu"), mainSub, true) + (c ? btn(a, "cheap", "bolt", t("Start billigst"), c - Date.now() > 15 * 60e3 ? t("Færdig før {t}", { t: ctx.fmt.time(nextDeadline(new Date(), ctx)) }) : t("Nu")) : "") + (P.alt ? (a.kind === "washer" ? btn(a, "alt", "clock", t("Hurtig"), t("Nu")) : btn(a, "alt", "dryer", t("Strygetørt"), t("Nu"))) : ""));
}

/* ------------------------------------------------------------------ what a press does */
export async function applPress(ctx, el) {
  const a = (ctx.data.appliances || []).find((x) => x.id === el.dataset.id);
  if (!a) return;
  const t = ctx.t, v = el.dataset.v, nm = a.name || kindName(a.kind);
  const ok = (msg) => ctx.toast(msg);
  const failed = (r) => ctx.toast(r?.reason === "door" ? t(DOOR_TEXT) : r?.reason === "remote" ? t("Tryk Fjernstart på maskinen først") : t("{name} ville ikke starte", { name: nm }));
  const call = (d, s, data) => callSvc(ctx, d, s, data);
  el.disabled = true;
  try {
    if (a.kind === "vacuum") {
      const F = favourites(ctx, a), e = { entity_id: a.entity };
      if (v === "vpause") (await call("vacuum", "pause", e)).ok && ok(t("{name} holder pause", { name: nm }));
      else if (v === "vhome") (await call("vacuum", "return_to_base", e)).ok && ok(t("{name} kører hjem", { name: nm }));
      else if (v === "vgo") (await call("vacuum", "start", e)).ok && ok(t("{name} kører videre", { name: nm }));
      else if (v === "vall") {
        const r = F.all ? await call("roomba_plus", "run_favorite", { ...e, favorite_id: F.all.id }) : await call("vacuum", "start", e);
        r.ok ? ok(t("{name} støvsuger hele huset", { name: nm })) : failed(r);
      } else if (v === "vroom" && F.room) {
        const r = await call("roomba_plus", "run_favorite", { ...e, favorite_id: F.room.id });
        r.ok ? ok(t("{name} støvsuger {room}", { name: nm, room: F.room.name })) : failed(r);
      } else if (v === "vleave") {
        const now = Date.now();
        (await rememberPlan(ctx, a, now, now + LEAVE_HOURS * 3600e3, F.all ? `fav:${F.all.id}` : "", "leave", t("Når I går"))) ? ok(t("{name} støvsuger hele huset, når den sidste er gået", { name: nm })) : failed(null);
      } else if (v === "vleave-off") {
        await cancelPlan(ctx, a);
        if (ctx.data?.plans) {
          const p = { ...ctx.data.plans };
          delete p[a.id];
          ctx.data.plans = p;
        }
        ok(t("{name} venter ikke længere på, at I går", { name: nm }));
      }
      return;
    }
    if (a.kind === "charger") {
      const c = carOn(ctx, a);
      if (!c) return;
      const set = { cnow: { mode: "charge_now" }, csmart: { mode: "smart" }, c80: { mode: "charge_now", target_soc: 80 }, cpause: { mode: "pause" }, coff: { mode: "off" } }[v];
      const say = { cnow: "Lad nu", csmart: "Lad billigst", c80: "Lad til 80 %", cpause: "Pause", coff: "Stop" }[v];
      if (set && (await setCar(ctx, c, set))) ok(`${c.name}: ${t(say)}`);
      return;
    }
    const cap = startCapability(ctx, a);
    if (v === "pause" || v === "resume" || v === "stop" || v === "ostop") {
      const id = v === "pause" ? cap.ents.pause : v === "resume" ? cap.ents.resume : cap.stop;
      const r = id ? await call("button", "press", { entity_id: id }) : v === "ostop" && cap.ents.power ? await call("switch", "turn_off", { entity_id: cap.ents.power }) : { ok: false };
      r.ok ? ok(v === "pause" ? t("{name} holder pause", { name: nm }) : v === "resume" ? t("{name} kører videre", { name: nm }) : t("{name} er stoppet", { name: nm })) : failed(r);
      return;
    }
    if (v === "cancel") {
      await cancelPlan(ctx, a);
      ok(t("{name} starter ikke", { name: nm }));
      return;
    }
    if (v === "hoff") {
      (await call("switch", "turn_off", { entity_id: cap.ents.power })).ok ? ok(t("Kogepladen er slukket")) : failed(null);
      return;
    }
    if (v === "t5" || v === "t10" || v === "tstop") {
      const secs = v === "t5" ? 300 : v === "t10" ? 600 : 0;
      const r = await call("number", "set_value", { entity_id: cap.ents.alarm, value: secs });
      r.ok ? ok(secs ? t("Minutur på {n} min", { n: secs / 60 }) : t("Minuturet er slukket")) : ctx.toast(t("Minuturet kunne ikke sættes"));
      return;
    }
    if (v === "oplus") {
      const sp = num(st(ctx, cap.ents.setpoint)?.state);
      if (sp == null) return;
      (await call("number", "set_value", { entity_id: cap.ents.setpoint, value: sp + 10 })).ok ? ok(t("Ovnen går op på {n}°", { n: sp + 10 })) : failed(null);
      return;
    }
    if (a.kind === "oven") {
      const hot = findProg(cap, /heating_mode_hot_air$/, /hot_air/), pizza = findProg(cap, /pizza/);
      const deg = v === "o180" ? 180 : 220, prog = v === "opizza" ? pizza : hot;
      const r = await planStart(ctx, a, { program: prog, start: Date.now(), options: { cooking_oven_option_setpoint_temperature: deg } });
      r.ok ? ok(v === "opizza" ? t("Ovnen varmer op til pizza, {n}°", { n: deg }) : t("Ovnen varmer op til {n}° varmluft", { n: deg })) : failed(r);
      return;
    }
    // the washer and the dryer
    const P = a.kind === "washer" ? washer(cap) : dryer(cap);
    const prog = v === "alt" ? P.alt : P.main, options = v === "alt" ? P.altOpt : P.mainOpt;
    let at = Date.now();
    if (v === "cheap") {
      const c = cheapAt(ctx, a, prog);
      if (c && c - Date.now() > 15 * 60e3) at = c;
    }
    const r = await planStart(ctx, a, { program: prog, start: at, options });
    const what = v === "alt" ? (a.kind === "washer" ? t("Hurtig") : t("Strygetørt")) : a.kind === "washer" ? t("Bomuld 40°") : t("Skabstørt");
    r.ok ? ok(at > Date.now() + 60e3 ? t("{name} starter {what} kl. {time}, når strømmen er billigst", { name: nm, what, time: ctx.fmt.time(at) }) : t("{name} kører {what}", { name: nm, what })) : failed(r);
  } finally {
    el.disabled = false;
  }
}

export const css = `
.kk-dnote { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding: 10px 12px; border-radius: 14px; background: rgba(255,255,255,.07); color: rgba(255,255,255,.82); font-size: 13px; font-weight: 700; }
.kk-dnote .ic { width: 18px; height: 18px; flex: none; }
.kk-dnote + .kk-dbtns { margin-top: 8px; }
.kk-db[aria-pressed="true"] { box-shadow: inset 0 0 0 2px rgba(255,255,255,.6); }
`;

export const en = {
  Pause: "Pause", "Kør hjem": "Go home", Fortsæt: "Continue", "Når I går": "When you leave", "Venter · tryk for at annullere": "Waiting · tap to cancel",
  "Hele huset": "The whole house", Nu: "Now", "{room} nu": "{room} now", "Tøm beholderen, så kan den køre igen": "Empty the bin, then it can run again",
  "Ingen bil sat til": "No car plugged in", Stop: "Stop", "Billigst i stedet": "Cheapest instead", "Lad nu": "Charge now", "Lad billigst": "Charge cheapest",
  "Efter planen": "By the plan", "Lad til 80 %": "Charge to 80 %", "Sluk minuturet": "Turn the timer off", "{n} min tilbage": "{n} min left", Minutur: "Timer",
  "5 min": "5 min", "10 min": "10 min", Sluk: "Turn off", Kogepladen: "The hob", "+10°": "+10°", "{n}°": "{n}°", "Slå fjernstart til på ovnen": "Turn remote start on on the oven",
  Varmluft: "Hot air", Pizza: "Pizza", Annullér: "Cancel", "Den planlagte start": "The planned start", "Tryk Fjernstart på maskinen først": "Press Remote start on the machine first",
  "Bomuld 40°": "Cotton 40°", Skabstørt: "Cupboard dry", "Start nu": "Start now", "Start billigst": "Start cheapest", "Færdig før {t}": "Done before {t}", Hurtig: "Quick",
  Strygetørt: "Iron dry", "{name} ville ikke starte": "{name} would not start", "{name} holder pause": "{name} is paused", "{name} kører hjem": "{name} is going home",
  "{name} kører videre": "{name} carries on", "{name} støvsuger hele huset": "{name} is vacuuming the whole house", "{name} støvsuger {room}": "{name} is vacuuming {room}",
  "{name} støvsuger hele huset, når den sidste er gået": "{name} vacuums the whole house when the last one has left", "{name} venter ikke længere på, at I går": "{name} no longer waits for you to leave",
  "{name} er stoppet": "{name} has stopped", "{name} starter ikke": "{name} will not start", "Kogepladen er slukket": "The hob is off", "Minutur på {n} min": "Timer at {n} min",
  "Minuturet er slukket": "The timer is off", "Minuturet kunne ikke sættes": "The timer could not be set", "Ovnen går op på {n}°": "The oven goes up to {n}°",
  "Ovnen varmer op til pizza, {n}°": "The oven is heating up for pizza, {n}°", "Ovnen varmer op til {n}° varmluft": "The oven is heating up to {n}° hot air",
  "{name} starter {what} kl. {time}, når strømmen er billigst": "{name} starts {what} at {time}, when power is cheapest", "{name} kører {what}": "{name} is running {what}",
};
