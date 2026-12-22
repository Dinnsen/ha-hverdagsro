/* Hverdagsro – the + button (the prototype's buildFab, runQA and startGo), confetti and read aloud.
   The buttons are data.quick: each runs an entity in Home Assistant, shown when its condition holds (always,
   a time window, or while an entity is on), for the members in `who`, in each member's own order (quick_order)
   and without those they hid (quick_hide). The alarm is the first button when the family uses it. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { qsAct, qsBind, qsCars, qsClosed, qsCss, qsDrag, qsEn, qsGo, qsInput, qsMiddagsro, qsOpened, qsPaint, qsShell } from "./hv-qsheet.js";

const pad = (n) => String(n).padStart(2, "0");
export const ALARM_STATES = {
  disarmed: ["Frakoblet", "var(--good)"],
  armed_home: ["Tilkoblet · hjemme", "#3B6BF5"],
  armed_away: ["Tilkoblet · ude", "var(--bad)"],
  armed_night: ["Tilkoblet · nat", "#6E4AFF"],
  armed_vacation: ["Tilkoblet · ferie", "#11A39A"],
  armed_custom_bypass: ["Tilkoblet · egen", "#E4568C"],
  arming: ["Tilkobler …", "var(--warn)"],
  pending: ["Tilkobler …", "var(--warn)"],
  triggered: ["Alarm!", "var(--bad)"],
};
const inWin = (from, to, h) => (from < to ? h >= from && h < to : h >= from || h < to);

let fabOpen = false, fabSig = "", goTimer = null;

export function alarmState(ctx) {
  const id = ctx.data?.settings?.alarm;
  const st = id && ctx.on("alarm") ? ctx.hass.states[id] : null;
  return st && !["unavailable", "unknown"].includes(st.state) ? st : null;
}
export function alarmLabel(ctx, st) {
  const A = ALARM_STATES[st?.state] || ALARM_STATES.disarmed;
  return [ctx.t(A[0]), A[1]];
}

export function qaVisible(ctx, q, hour) {
  const c = q.cond || { kind: "always" };
  if (c.kind === "always") return true;
  if (c.kind === "entity" && c.entity && ctx.hass.states[c.entity]) return ctx.hass.states[c.entity].state === "on";
  return inWin(c.from ?? 0, c.to ?? 24, Math.floor(hour) % 24);
}
export function condText(ctx, c) {
  if (!c || c.kind === "always") return ctx.t("Altid");
  const win = ctx.t("kl. {from}–{to}", { from: pad(c.from ?? 0), to: pad(c.to ?? 0) });
  return c.kind === "entity" ? `${ctx.t("Når {name} er tændt", { name: ctx.name(c.entity || "") })} · ${win}` : win;
}

/* The member's buttons in their own order, without those they hid. */
export function quickFor(ctx, member) {
  if (!member || !ctx.on("quick")) return [];
  const order = member.quick_order || [];
  const hide = member.quick_hide || [];
  return (ctx.data.quick || [])
    .filter((q) => (q.who || []).includes(member.id) && !hide.includes(q.id))
    .map((q, i) => [q, order.includes(q.id) ? order.indexOf(q.id) : 1000 + i])
    .sort((a, b) => a[1] - b[1])
    .map(([q]) => q);
}
export function showAlarm(ctx, member) {
  if (!alarmState(ctx) || (member?.quick_hide || []).includes("alarm")) return false;
  const r = ctx.data.settings.alarm_rights || {};
  return !ctx.isKid || r.kids_arm !== false || !!r.kids_disarm;
}
function badgeOf(ctx, q) {
  const s = ctx.hass.states[q.entity];
  const members = s?.attributes?.entity_id;
  if (Array.isArray(members) && q.entity.startsWith("light.")) return members.filter((id) => ctx.hass.states[id]?.state === "on").length || 0;
  return 0;
}

/* The routines on the sheet: the alarm first (when the family uses it), then the member's own buttons that can be
   used now (routines outside their time or condition are left out). */
function routinesFor(ctx, hour) {
  const me = ctx.me;
  const out = [];
  const al = showAlarm(ctx, me) ? alarmState(ctx) : null;
  if (al) {
    const [label, color] = alarmLabel(ctx, al);
    const arming = al.state === "arming" || al.state === "pending";
    out.push({ id: "alarm", label: ctx.t("Alarm"), sub: arming ? ctx.t("tilkobler …") : label.replace(ctx.t("Tilkoblet · "), ""), color, icon: al.state === "disarmed" ? "unlock" : "shield", armed: al.state !== "disarmed" });
  }
  for (const q of quickFor(ctx, me).filter((x) => qaVisible(ctx, x, hour))) {
    const sub = q.countdown ? ctx.t("Om {n} min", { n: Math.max(1, Math.round(q.countdown / 60)) }) : (q.cond?.kind || "always") === "always" ? ctx.t("Kør") : ctx.t("til kl. {t}", { t: pad(q.cond.to) });
    out.push({ id: q.id, label: q.label, sub, color: q.color, icon: q.icon, badge: badgeOf(ctx, q) });
  }
  return out;
}

export function buildFab(ctx, el, hour) {
  if (!el) return;
  el._hour = hour;
  const me = ctx.me;
  // 0.75.1: the kitchen screen has the + menu also on a shared tablet without a member of its own
  const hide = !ctx.data || (!ctx.kitchen && (["guide", "husbygger", "ikke-klar", "hvem"].includes(ctx.view) || !me));
  const routines = hide ? [] : routinesFor(ctx, hour);
  const any = !hide && (routines.length || qsCars(ctx).length || qsMiddagsro(ctx));
  el.hidden = !any;
  if (!any) {
    if (fabOpen) closeSheet(el);
    fabOpen = false;
    fabSig = "";
    return;
  }
  const al = showAlarm(ctx, me) ? alarmState(ctx) : null;
  const armed = al && al.state !== "disarmed";
  const btn = `<button class="fab-btn" data-fab aria-expanded="${fabOpen}" aria-label="${esc(ctx.t("Quick actions"))}">${svg("plus")}${armed ? `<span class="fab-dot" style="background:${alarmLabel(ctx, al)[1]}"></span>` : ""}</button>`;
  const sig = btn + fabOpen + ctx.lang();
  if (sig !== fabSig) {
    fabSig = sig;
    el.classList.toggle("open", fabOpen);
    const btnEl = el.querySelector(".fab-btn");
    if (fabOpen && !el.querySelector(".qs")) el.innerHTML = qsShell(ctx) + btn;
    else if (!fabOpen && el.querySelector(".qs")) el.innerHTML = btn;
    else if (btnEl) btnEl.outerHTML = btn;
    else el.innerHTML = (fabOpen ? qsShell(ctx) : "") + btn;
  }
  if (fabOpen) qsPaint(ctx, el, routines);
}

function closeSheet(el) {
  qsClosed(el);
  el.querySelector(".qs")?.remove();
  el.querySelector(".qs-scrim")?.remove();
}

export function bindFab(ctx, el, hourOf) {
  const rebuild = () => {
    fabSig = "";
    buildFab(ctx, el, hourOf());
  };
  const repaint = (force = false) => fabOpen && qsPaint(ctx, el, routinesFor(ctx, hourOf()), force);
  const runRoutine = (id) => {
    if (id === "alarm") return ctx.acts.alarm?.(null, null, ctx);
    const q = (ctx.data.quick || []).find((x) => x.id === id);
    if (q) runQA(ctx, q, el);
  };
  const setOpen = (open) => {
    if (open === fabOpen) return;
    fabOpen = open;
    if (!open) closeSheet(el);
    else qsOpened(ctx, el, repaint, runRoutine);
    rebuild();
  };
  const api = { close: () => setOpen(false), repaint, runRoutine };
  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-fab]")) return setOpen(!fabOpen);
    if (e.target.closest("[data-fab-close]")) return setOpen(false);
    if (e.target.closest("[data-fab-edit]")) {
      setOpen(false);
      return ctx.go("mig");
    }
    const b = e.target.closest("[data-qs]");
    if (b && !b.disabled) qsAct(ctx, b, el, api);
  });
  el.addEventListener("input", (e) => {
    if (e.target.id === "qs-q") qsInput(ctx, el, e.target.value, repaint);
  });
  el.addEventListener("submit", (e) => {
    e.preventDefault();
    qsGo(ctx, el, api);
  });
  qsDrag(el, () => setOpen(false));
  qsBind(ctx, el, api);
  ctx.root.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && fabOpen) setOpen(false);
  });
  return rebuild;
}

async function runEntity(ctx, q, vars = {}) {
  const d = q.entity.split(".")[0];
  if (d === "script") return ctx.call("script", "turn_on", { entity_id: q.entity, ...(Object.keys(vars).length ? { variables: vars } : {}) });
  if (d === "scene") return ctx.call("scene", "turn_on", { entity_id: q.entity });
  if (d === "button" || d === "input_button") return ctx.call(d, "press", { entity_id: q.entity });
  if (d === "automation") return ctx.call("automation", "trigger", { entity_id: q.entity });
  return ctx.call("homeassistant", "toggle", { entity_id: q.entity });
}

/* The questions a routine asks before it runs (0.33.0): the script's own fields from Home Assistant (as its dashboard
   confirmation does) – every yes/no field, and other fields only when the script needs an answer (required, no
   default); fields with a default that aren't yes/no (fx "Kilde") are left to the script. Plus the routine's own
   "Spørg først" option from Hverdagsro's settings when the script doesn't already ask it. */
/* A script's fields and description from its own config (0.48): Home Assistant's service list in the browser no
   longer carries them, so they were never asked. Fetched once per script and kept for the session. */
const SCRIPT = new Map();
async function loadScript(ctx, ent) {
  if (!String(ent).startsWith("script.") || SCRIPT.has(ent)) return;
  try {
    const r = await Promise.race([ctx.hass.callWS({ type: "script/config", entity_id: ent }), new Promise((ok) => setTimeout(() => ok(null), 1500))]);
    if (r?.config) SCRIPT.set(ent, { fields: r.config.fields || {}, description: r.config.description || "" });
  } catch (err) {
    SCRIPT.set(ent, { fields: {}, description: "" });
  }
}
export function routineAsks(ctx, q) {
  const out = [];
  const [dom, obj] = String(q?.entity || "").split(".");
  const svc = dom === "script" ? ctx.hass?.services?.script?.[obj]?.fields : null;
  const fields = dom === "script" ? (svc && Object.keys(svc).length ? svc : SCRIPT.get(q.entity)?.fields || {}) : {};
  for (const [key, f] of Object.entries(fields)) {
    const sel = f?.selector || {};
    const kind = sel.boolean !== undefined ? "bool" : sel.select ? "select" : sel.number ? "number" : sel.text !== undefined ? "text" : null;
    if (!kind) continue;
    if (kind !== "bool" && f.default !== undefined && !f.required) continue;
    const opts = kind === "select" ? (sel.select.options || []).map((o) => (typeof o === "object" ? { v: o.value, l: o.label ?? o.value } : { v: o, l: o })) : null;
    out.push({ key, kind, label: f.name || key, help: f.description || "", def: f.default ?? (kind === "bool" ? false : kind === "select" ? opts?.[0]?.v : ""), opts, num: sel.number || null });
  }
  if (q?.option?.variable && !out.some((x) => x.key === q.option.variable)) out.push({ key: q.option.variable, kind: "bool", label: q.option.label, help: "", def: false });
  return out;
}
/* "Rutine - Nat" → "Nat", so the title reads "Kør Nat-rutinen?". */
export const routineName = (label) => String(label || "").replace(/^\s*rutine(n)?\s*[-–:·]?\s*/i, "").trim() || String(label || "");
function routineDesc(ctx, q) {
  const own = q.desc && !/^Kører\s/.test(q.desc) && !q.desc.includes(q.entity) ? q.desc : "";
  if (own) return own;
  const [dom, obj] = String(q.entity).split(".");
  const d = (dom === "script" && (ctx.hass?.services?.script?.[obj]?.description || SCRIPT.get(q.entity)?.description)) || ctx.hass?.states?.[q.entity]?.attributes?.description || "";
  // the first sentence (no lookbehind: Safari before 16.4 can't parse it, and the whole panel would fail to load)
  const first = String(d).match(/^[\s\S]*?\.(?=\s|$)/);
  return (first ? first[0] : String(d)).trim();
}
function askHtml(ctx, a, i) {
  const id = `qa-f${i}`;
  if (a.kind === "bool") return `<label class="optrow"><span>${esc(a.label)}</span><button type="button" class="toggle" id="${id}" data-qa-key="${esc(a.key)}" data-qa-kind="bool" aria-pressed="${a.def ? "true" : "false"}" aria-label="${esc(a.label)}"></button></label>`;
  if (a.kind === "select") return `<div class="optrow col"><span>${esc(a.label)}</span><div class="qa-seg" role="radiogroup" aria-label="${esc(a.label)}" data-qa-key="${esc(a.key)}" data-qa-kind="select">${a.opts.map((o) => `<button type="button" role="radio" aria-checked="${o.v === a.def}" data-v="${esc(o.v)}">${esc(o.l)}</button>`).join("")}</div></div>`;
  const n = a.num || {};
  return `<label class="optrow"><span>${esc(a.label)}</span><input class="qa-in" id="${id}" data-qa-key="${esc(a.key)}" data-qa-kind="${a.kind}" ${a.kind === "number" ? `type="number" inputmode="decimal"${n.min != null ? ` min="${n.min}"` : ""}${n.max != null ? ` max="${n.max}"` : ""}${n.step != null ? ` step="${n.step}"` : ""}` : 'type="text"'} value="${esc(a.def ?? "")}" aria-label="${esc(a.label)}"></label>`;
}
function readAsks(el) {
  const vars = {};
  el.querySelectorAll("[data-qa-key]").forEach((x) => {
    const k = x.dataset.qaKey, kind = x.dataset.qaKind;
    if (kind === "bool") vars[k] = x.getAttribute("aria-pressed") === "true";
    else if (kind === "select") vars[k] = x.querySelector('[aria-checked="true"]')?.dataset.v ?? "";
    else if (kind === "number") { if (x.value !== "") vars[k] = Number(x.value); }
    else if (x.value !== "") vars[k] = x.value;
  });
  return vars;
}
/* What was chosen, for the toast and the countdown pill: the yes/no questions answered yes. */
const chosen = (asks, vars) => asks.filter((a) => a.kind === "bool" && vars[a.key]).map((a) => a.label.replace(/\?$/, "").toLowerCase());

export async function runQA(ctx, q, fabEl) {
  await loadScript(ctx, q.entity);
  const name = routineName(q.label), asks = routineAsks(ctx, q), desc = routineDesc(ctx, q);
  const s = ctx.sheet(`<div class="qa-sheet" style="--qc:${esc(q.color)}"><span class="qa-grab" aria-hidden="true"></span><span class="qa-ic big">${svg(q.icon)}</span><h2>${esc(ctx.t("Kør {name}-rutinen?", { name }))}</h2>${desc ? `<p class="t-sub qa-desc">${esc(desc)}</p>` : ""}
    ${asks.map((a, i) => askHtml(ctx, a, i)).join("")}
    <div class="sheet-actions qa-acts"><button class="btn soft" data-close>${esc(ctx.t("Annuller"))}</button><button class="btn" id="qa-run" style="background:var(--qc);color:#fff">${svg(q.icon)}${esc(ctx.t("Kør"))}</button></div></div>`, { cls: "qa-bot" });
  s.bg.classList.add("qa-bot-bg");
  s.el.addEventListener("click", (e) => {
    const t = e.target.closest('[data-qa-kind="bool"]');
    if (t) return t.setAttribute("aria-pressed", String(t.getAttribute("aria-pressed") !== "true"));
    const r = e.target.closest(".qa-seg [role=radio]");
    if (r) r.parentElement.querySelectorAll("[role=radio]").forEach((x) => x.setAttribute("aria-checked", String(x === r)));
  });
  s.el.querySelector("#qa-run").addEventListener("click", async () => {
    const vars = readAsks(s.el);
    s.close();
    const tile = fabEl?.querySelector(".fab-btn");
    if (tile) {
      tile.classList.remove("fired");
      void tile.offsetWidth;
      tile.classList.add("fired");
      const r = tile.getBoundingClientRect();
      burst(ctx, r.left + r.width / 2, r.top + 30, q.color, 18);
    }
    const extra = chosen(asks, vars);
    if (q.countdown) return startGo(ctx, q, vars, extra);
    if (await runEntity(ctx, q, vars)) ctx.toast(ctx.t("{name}-rutinen kører", { name }) + (extra.length ? ` · ${extra.join(" · ")}` : ""));
  });
}

function startGo(ctx, q, vars, extra = []) {
  clearInterval(goTimer);
  const name = routineName(q.label);
  let left = q.countdown;
  ctx.qa(".gopill").forEach((x) => x.remove());
  const pill = document.createElement("div");
  pill.className = "gopill";
  pill.style.setProperty("--qc", q.color);
  const paint = () => {
    pill.innerHTML = `<span class="qa-ic">${svg(q.icon)}</span><span><b>${esc(name)}</b> ${esc(ctx.t("om"))} <b class="num">${Math.floor(left / 60)}:${pad(left % 60)}</b>${extra.length ? ` · ${esc(extra.join(" · "))}` : ""}</span><button class="btn sm" data-gocancel>${esc(ctx.t("Annuller"))}</button><i style="width:${(1 - left / q.countdown) * 100}%"></i>`;
  };
  paint();
  ctx.root.appendChild(pill);
  pill.addEventListener("click", (e) => {
    if (!e.target.closest("[data-gocancel]")) return;
    clearInterval(goTimer);
    pill.remove();
    ctx.toast(ctx.t("{name}-rutinen er annulleret", { name }));
  });
  goTimer = setInterval(async () => {
    left--;
    paint();
    if (left > 0) return;
    clearInterval(goTimer);
    pill.remove();
    if (await runEntity(ctx, q, vars)) {
      const then = q.then && q.then !== "disarm" ? ALARM_STATES[q.then] : null;
      ctx.toast(then ? ctx.t("{name}-rutinen kører · alarmen bliver {state}", { name, state: ctx.t(then[0]).toLowerCase() }) : ctx.t("{name}-rutinen kører", { name }));
    }
  }, 1000);
  ctx.toast(ctx.t("{name}-rutinen starter om {n} min", { name, n: Math.max(1, Math.round(q.countdown / 60)) }));
}

/* ------------------------------------------------------------------ confetti (the prototype's burst) */
let parts = [], cfOn = false;
export function burst(ctx, x, y, color, n = 26) {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  let cf = ctx.$("confetti");
  if (!cf) {
    cf = document.createElement("canvas");
    cf.id = "confetti";
    cf.setAttribute("aria-hidden", "true");
    ctx.root.appendChild(cf);
  }
  const DPR = Math.min(2, window.devicePixelRatio || 1);
  const cfx = cf.getContext("2d");
  if (!cfOn) {
    cf.width = innerWidth * DPR;
    cf.height = innerHeight * DPR;
    cfx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const cols = [color || "#6E4AFF", "#FFB020", "#19B6A5", "#FF7A59", "#6E4AFF"];
  for (let i = 0; i < n; i++) {
    const a = rnd(0, Math.PI * 2), v = rnd(140, 360);
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160, r: rnd(3, 6), c: cols[i % cols.length], life: 1, rot: rnd(0, 6) });
  }
  if (cfOn) return;
  cfOn = true;
  let t0 = performance.now();
  requestAnimationFrame(function step(t) {
    const dt = Math.min(0.04, (t - t0) / 1000);
    t0 = t;
    cfx.clearRect(0, 0, innerWidth, innerHeight);
    parts.forEach((p) => {
      p.vy += 620 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt * 1.1;
      p.rot += dt * 8;
      cfx.save();
      cfx.translate(p.x, p.y);
      cfx.rotate(p.rot);
      cfx.globalAlpha = Math.max(0, p.life);
      cfx.fillStyle = p.c;
      cfx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
      cfx.restore();
    });
    parts = parts.filter((p) => p.life > 0);
    if (parts.length) requestAnimationFrame(step);
    else {
      cfOn = false;
      cfx.clearRect(0, 0, innerWidth, innerHeight);
    }
  });
}

/* ------------------------------------------------------------------ read aloud (Oplæsning) */
export function readText(ctx) {
  const m = ctx.me;
  if (!m) return "";
  const mine = ctx.missionsOn(m, ctx.data.today ? new Date(`${ctx.data.today}T12:00:00`) : new Date());
  const open = mine.filter((x) => !(`${x.id}:${m.id}` in (ctx.data.done_today || {})));
  const pin = ctx.data.pins?.[m.id]?.text;
  return [
    ctx.t("Hej {name}.", { name: m.name }),
    ctx.feature(m, "points") ? ctx.t("Du har {n} point.", { n: ctx.points(m.id) }) : "",
    !ctx.feature(m, "missions") ? "" : open.length ? ctx.t("Dine missioner er: {list}.", { list: open.map((x) => x.title).join(", ") }) : ctx.t("Du har klaret alle dine missioner."),
    pin ? `${pin}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
export async function speak(ctx, text) {
  const speaker = ctx.me?.speaker;
  const tts = speaker && ctx.entities("tts")[0];
  if (tts) {
    if (await ctx.call("tts", "speak", { entity_id: tts, media_player_entity_id: speaker, message: text, language: ctx.lang() === "da" ? "da" : "en" })) ctx.toast(ctx.t("Læser op …"));
    return;
  }
  try {
    if (!("speechSynthesis" in window)) throw new Error("no speech");
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = ctx.lang() === "da" ? "da-DK" : "en-GB";
    u.rate = 0.95;
    speechSynthesis.speak(u);
    ctx.toast(ctx.t("Læser op …"));
  } catch (err) {
    ctx.toast(ctx.t("Vælg en højttaler til oplæsning under Børn i familieindstillingerne"));
  }
}

const acts = {
  read: (el, e, ctx) => speak(ctx, el?.dataset?.txt || readText(ctx)),
};

const en = {
  Frakoblet: "Disarmed",
  "Tilkoblet · hjemme": "Armed · home",
  "Tilkoblet · ude": "Armed · away",
  "Tilkoblet · nat": "Armed · night",
  "Tilkoblet · ferie": "Armed · vacation",
  "Tilkoblet · egen": "Armed · custom",
  "Tilkobler …": "Arming …",
  "Alarm!": "Alarm!",
  "Tilkoblet · ": "Armed · ",
  "tilkobler …": "arming …",
  Altid: "Always",
  "kl. {from}–{to}": "{from}–{to}",
  "Når {name} er tændt": "When {name} is on",
  "Om {n} min": "In {n} min",
  Kør: "Run",
  "til kl. {t}": "until {t}",
  "fra kl. {t}": "from {t}",
  Tilpas: "Customise",
  "Min +-menu": "My + menu",
  "Quick actions": "Quick actions",
  "Kør {name}-rutinen?": "Run the {name} routine?",
  "Kører {entity}": "Runs {entity}",
  Annuller: "Cancel",
  "{name}-rutinen kører": "The {name} routine is running",
  om: "in",
  "{name}-rutinen er annulleret": "The {name} routine was cancelled",
  "{name}-rutinen kører · alarmen bliver {state}": "The {name} routine is running · the alarm will be {state}",
  "{name}-rutinen starter om {n} min": "The {name} routine starts in {n} min",
  "Hej {name}.": "Hi {name}.",
  "Du har {n} point.": "You have {n} points.",
  "Dine missioner er: {list}.": "Your missions are: {list}.",
  "Du har klaret alle dine missioner.": "You have done all your missions.",
  "Læser op …": "Reading aloud …",
  "Vælg en højttaler til oplæsning under Børn i familieindstillingerne": "Choose a speaker for reading aloud under Children in the family settings",
};

export default { id: "quick", views: {}, acts, inputs: {}, en: { ...en, ...qsEn }, css: qsCss };
