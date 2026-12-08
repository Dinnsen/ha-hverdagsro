/* Hverdagsro – Rum, the Nu strip in the room's top (0.32.0, owner: Agent 1).
   Today 06–24 on one slim line (the working day 08–16 folded small so the evening gets the room), with a now marker.
   Faint ticks are what really happened today in the room (the logbook: doors, music, the vacuum) and people coming
   home; warm bands are when the room's lamps were lit. Routine marks are only real ones: the area's scenes Hverdagsro
   learned from the last 30 days (used on 8 days or more, at their usual time, "Lært af Hverdagsro"), the area's
   automations with a time of day (for admins: Home Assistant's own), and the vacuum if it ran today. Tap a mark: it
   opens in place (Kør nu, Slå fra/til, a short Fortryd). Tap an event: "Se hele dagen". */
import { roomEnts, roomToday, usage, roomRoutines, findRoom, meta, undoScene, roomScenes } from "./hv-roomkit.js";
import { appliancesInRoom } from "./hv-appliances.js";
import { own } from "./hv-text.js";

const S = { sel: {}, conf: null, confT: 0 };
const I = {
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4",
  vac: "M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0z M5.6 9h12.8 M12 13.2a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z",
  lamp: "M9 18h6 M10 21h4 M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.5 1 2.5h6c0-1 .4-1.9 1-2.5A6 6 0 0 0 12 3z",
  clock: "M12 7v5l3 2 M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
  door: "M6 3h12v18H6z M14 12h.01",
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21a8 8 0 0 1 16 0",
  note: "M9 18V5l11-2v13 M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  tv: "M3 6h18v11H3z M8 21h8 M12 17v4",
  off: "M6 6l12 12",
  spark: "M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z",
  check: "M5 12.5l4.5 4.5L19 7",
};
const pad = (n) => String(n).padStart(2, "0");
const hm = (t) => `${pad(Math.floor(t / 60) % 24)}:${pad(t % 60)}`;
const minOf = (d) => d.getHours() * 60 + d.getMinutes();
const toMin = (s) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(s || ""));
  return m ? +m[1] * 60 + +m[2] : null;
};
/* 06–24; the working day 08–16 is folded small */
const f = (t) => (t <= 480 ? (0.14 * Math.max(0, t - 360)) / 120 : t <= 960 ? 0.14 + (0.2 * (t - 480)) / 480 : 0.34 + (0.66 * (Math.min(1440, t) - 960)) / 480);
const pc = (x) => (x * 100).toFixed(3) + "%";
const svgI = (d, sz = 15, sw = 2.3, fill = "none") => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="${fill}" stroke="${fill === "none" ? "currentColor" : "none"}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const roomOf = (ctx, id) => {
  const raw = findRoom(ctx, id);
  return raw ? meta(ctx, raw) : null;
};

/* What happened today, and the room's routines. */
function dayOf(ctx, room) {
  const { t } = ctx;
  const lights = roomEnts(ctx, room, { domains: ["light"] });
  const things = roomEnts(ctx, room, { domains: ["binary_sensor", "media_player", "vacuum", "scene", "script", "cover"] }).filter((id) => !id.startsWith("binary_sensor.") || ["door", "window", "opening", "garage_door"].includes(ctx.hass.states[id]?.attributes?.device_class));
  const vacs = [...new Set([...roomEnts(ctx, room, { domains: ["vacuum"] }), ...appliancesInRoom(ctx, room).map((a) => a.entity).filter((e) => String(e || "").startsWith("vacuum."))])];
  const persons = Object.keys(ctx.hass.states).filter((id) => id.startsWith("person."));
  const log = roomToday(ctx, [...lights, ...things, ...vacs, ...persons]) || [];
  const now = minOf(new Date());
  // lit bands: from the lamps' on/off today
  const bands = [];
  const lightSet = new Set(lights);
  let on = new Set(), from = null;
  for (const e of log.filter((x) => lightSet.has(x.id))) {
    if (e.state === "on") on.add(e.id);
    else if (e.state === "off") on.delete(e.id);
    const m = minOf(e.when);
    if (on.size && from == null) from = m;
    if (!on.size && from != null) {
      if (m > from) bands.push([from, m]);
      from = null;
    }
  }
  const litNow = lights.some((id) => ctx.hass.states[id]?.state === "on");
  if (from != null || (litNow && !bands.length && log.length)) bands.push([from ?? now, now]);
  // events: doors opened, music started, people home/away, the vacuum
  const events = [];
  const seen = new Set();
  for (const e of log) {
    const d = e.id.split(".")[0], dc = ctx.hass.states[e.id]?.attributes?.device_class, m = minOf(e.when);
    let ev = null;
    if (d === "person" && (e.state === "home" || e.state === "not_home")) ev = { ic: "person", n: e.state === "home" ? t("{name} kom hjem", { name: ctx.name(e.id) }) : t("{name} gik", { name: ctx.name(e.id) }) };
    else if (d === "binary_sensor" && e.state === "on") ev = { ic: "door", n: t("{name} åbnet", { name: ctx.name(e.id) }) };
    else if (d === "media_player" && e.state === "playing") ev = { ic: dc === "tv" ? "tv" : "note", n: t("{name} spillede", { name: ctx.name(e.id) }) };
    else if (d === "vacuum" && e.state === "cleaning") ev = { ic: "vac", n: t("{name} kørte", { name: ctx.name(e.id) }) };
    if (!ev) continue;
    const key = ev.n + Math.round(m / 10);
    if (seen.has(key)) continue;
    seen.add(key);
    events.push({ k: "e" + events.length, at: m, sub: ctx.fmt.time(e.when), ...ev });
  }
  // routines
  const R = [];
  const scenes = roomScenes(ctx, room).filter((x) => x.kind === "ha");
  const use = usage(ctx, scenes.map((x) => x.entity), 30) || {};
  for (const sc of scenes) {
    const u = use[sc.entity];
    if (!u || u.days < 8 || !u.typical) continue;
    const at = toMin(u.typical);
    const ran = log.find((e) => e.id === sc.entity);
    const late = at >= 17 * 60;
    R.push({ k: "s:" + sc.entity, id: sc.entity, kind: "scene", n: sc.name, at, ic: at >= 22 * 60 ? "moon" : "lamp", c: "#FFB547", ink: "#8A5300", learn: late ? t("{n} af 30 aftener", { n: u.evenings }) : t("{n} af 30 dage", { n: u.days }), what: t("Stemningen {name}", { name: sc.name }), when: t("Plejer {time}", { time: u.typical }), ran: ran ? minOf(ran.when) : null });
  }
  for (const a of roomRoutines(ctx, room) || []) {
    const at = toMin(a.at);
    const today = a.last && a.last.toDateString() === new Date().toDateString();
    R.push({ k: "a:" + a.id + a.at, id: a.id, kind: "auto", n: a.name, at, ic: at < 600 ? "sun" : at >= 22 * 60 ? "moon" : "clock", c: "#FFD58A", ink: "#8A5300", on: a.on, what: t("Automatisering i Home Assistant"), when: a.weekdays && a.weekdays.length < 7 ? t("Kl. {time} · {n} dage om ugen", { time: a.at, n: a.weekdays.length }) : t("Kl. {time} hver dag", { time: a.at }), ran: today ? minOf(a.last) : null });
  }
  for (const v of vacs) {
    const runs = log.filter((e) => e.id === v && e.state === "cleaning");
    if (!runs.length) continue;
    const st = minOf(runs[0].when), end = log.find((e) => e.id === v && e.state !== "cleaning" && minOf(e.when) > st);
    R.push({ k: "v:" + v, id: v, kind: "vac", n: ctx.name(v), at: st, ic: "vac", c: "#8FBDF5", ink: "#1F64B8", what: t("Kørte i dag"), when: end ? `${hm(st)}–${hm(minOf(end.when))}` : t("Fra {time}", { time: hm(st) }), ran: st });
    bands.push([st, end ? minOf(end.when) : now, "vac"]);
  }
  R.sort((a, b) => a.at - b.at);
  return { R, events, bands, now, loading: !log.length && roomToday(ctx, [...lights, ...things]) === null };
}

/* nuStrip(ctx, room, { layout: "narrow" | "wide", open: (key, arg) => void }) → { html, after?(rootEl) } */
export function nuStrip(ctx, room, opts = {}) {
  const { t, esc } = ctx;
  const { R, events, bands, now } = dayOf(ctx, room);
  if (!R.length && !events.length) return { html: "" };
  const sel = S.sel[room.id] || null;
  const rs = R.map((r) => {
    let st = r.at <= now ? (r.ran != null || r.kind === "vac" ? "done" : "missed") : "todo";
    if (r.kind === "auto" && !r.on) st = "off";
    return { ...r, st, x: f(r.at) };
  });
  const next = rs.find((r) => r.st === "todo");
  const ago = (d) => (d < 60 ? t("om {n} min", { n: d }) : t("om ca. {n} t", { n: String(Math.round(d / 30) / 2).replace(".5", "½") }));
  // marks nudged apart so every 44 px target stays free (in the strip's 346 px)
  const W = 346, gap = 44 / W;
  const mx = rs.map((r) => r.x);
  for (let i = 1; i < mx.length; i++) mx[i] = Math.max(mx[i], mx[i - 1] + gap);
  for (let i = mx.length - 1; i >= 0; i--) mx[i] = Math.min(mx[i], i === mx.length - 1 ? 1 : mx[i + 1] - gap);
  for (let i = 0; i < mx.length; i++) mx[i] = Math.max(mx[i], i ? mx[i - 1] + gap : 0);
  const nowP = f(now);
  const marks = rs
    .map((r, i) => {
      const isSel = sel === r.k, isNext = next && next.k === r.k;
      const look = r.st === "done" ? `background:${r.c};color:#1B1730;border:2px solid ${r.c}` : r.st === "off" || r.st === "missed" ? `background:transparent;color:#A39DBA;border:1.5px dashed rgba(255,255,255,.3)` : `background:#251E3B;color:${r.c};border:2px solid ${r.c}`;
      const state = r.st === "todo" ? (isNext ? ago(r.at - now) : t("senere")) : r.st === "done" ? t("kørt") : r.st === "missed" ? t("ikke i dag") : t("slået fra");
      return `<button class="v5n-mk" data-act="v5n-pick" data-k="${esc(r.k)}" aria-expanded="${isSel}" aria-label="${esc(`${r.n} ${t("kl.")} ${hm(r.at)}, ${r.learn ? t("Hverdagsros rutine") : r.kind === "auto" ? t("automatisering") : ""}, ${state}. ${t("Tryk for at åbne.")}`)}" style="left:${pc(mx[i])}"><span class="v5n-dot${isNext ? " next" : ""}${isSel ? " sel" : ""}" style="${look}">${svgI(I[r.ic])}${r.learn ? `<span class="v5n-lb">${svgI(I.spark, 8, 0, "#fff")}</span>` : ""}${r.st === "off" ? `<span class="v5n-sb">${svgI(I.off, 8, 3.4)}</span>` : ""}</span></button>`;
    })
    .join("");
  const leaders = rs.map((r, i) => `M${(mx[i] * W).toFixed(1)} 38L${(r.x * W).toFixed(1)} 53`).join(" ");
  const segs = bands.map(([a, b, k]) => `<span class="v5n-seg${k ? " " + k : ""}" style="left:${pc(f(a))};width:${pc(Math.max(0.004, f(b) - f(a)))}"></span>`).join("");
  const ticks = events.map((e) => `<span class="v5n-tick" style="left:${pc(f(e.at))}"></span>`).join("");
  const hours = [[360, "06"], [480, "08"], [720, "12"], [960, "16"], [1080, "18"], [1200, "20"], [1320, "22"], [1440, "24"]].filter((h) => Math.abs((f(h[0]) - nowP) * W) > 46).map((h) => `<span style="left:${pc(f(h[0]))}" class="${f(h[0]) < 0.01 ? "l" : f(h[0]) > 0.99 ? "r" : ""}">${h[1]}</span>`).join("");
  // the open routine or event
  let panel = "";
  const selR = rs.find((r) => r.k === sel), selE = events.find((e) => e.k === sel);
  const conf = S.conf && S.conf.room === room.id && S.conf.k === sel && S.conf.until > Date.now() ? S.conf : null;
  if (selR) {
    const r = selR, i = rs.indexOf(r);
    const btns = [];
    if (r.kind === "vac") btns.push(`<button class="v5n-b b1" data-act="r5-open" data-k="stov">${esc(t("Se støvsugeren"))}</button>`);
    else if (r.st !== "off") btns.push(`<button class="v5n-b b1" data-act="v5n-run" data-k="${esc(r.k)}">${esc(r.st === "done" ? t("Kør igen") : t("Kør nu"))}</button>`);
    if (r.kind === "auto") btns.push(r.on ? `<button class="v5n-b b3" data-act="v5n-onoff" data-k="${esc(r.k)}" data-v="off" aria-label="${esc(t("{name}: slå automatiseringen fra", { name: r.n }))}">${esc(t("Slå fra"))}</button>` : `<button class="v5n-b b1" data-act="v5n-onoff" data-k="${esc(r.k)}" data-v="on">${esc(t("Slå til"))}</button>`);
    const badge = r.st === "todo" ? (next && next.k === r.k ? [t("Om {n}", { n: ago(r.at - now).replace(/^om /, "") }), "next"] : [t("Kl. {time}", { time: hm(r.at) }), "next"]) : r.st === "done" ? [t("Kørt {time}", { time: hm(r.ran ?? r.at) }), "ok"] : r.st === "missed" ? [t("Ikke i dag"), "grey"] : [t("Slået fra"), "grey"];
    panel = `<div class="v5n-open" role="group" aria-label="${esc(r.n)}"><span class="v5n-caret" style="left:calc(4px + (100% - 24px) * ${mx[i].toFixed(4)})"></span>
      <div class="v5n-oh"><span class="v5n-tile" style="background:${r.c}">${svgI(I[r.ic], 18, 2.2)}</span><div><b>${esc(r.n)}</b><span class="${r.learn ? "learn" : ""}">${r.learn ? svgI(I.spark, 10, 0, "currentColor") : ""}${esc(r.learn ? t("Lært af Hverdagsro · {n}", { n: r.learn }) : r.kind === "auto" ? t("Home Assistant") : t("I dag"))}</span></div><button class="v5n-x" data-act="v5n-pick" data-k="" aria-label="${esc(t("Luk"))}">${svgI("M6 6l12 12 M18 6L6 18", 16, 2.4)}</button></div>
      <div class="v5n-what">${esc(r.what)}</div>
      <div class="v5n-when">${svgI(I.clock, 13, 2.4)}<span>${esc(r.when)}</span><em class="${badge[1]}">${esc(badge[0])}</em></div>
      <div class="v5n-acts">${conf ? `<div class="v5n-conf" role="status">${svgI(I.check, 15, 2.6)}<span>${esc(conf.text)}</span></div>${conf.undo ? `<button class="v5n-b b1" data-act="v5n-undo" data-k="${esc(r.k)}">${esc(t("Fortryd"))}</button>` : ""}` : btns.join("")}</div></div>`;
  } else if (selE) {
    panel = `<div class="v5n-open" role="group" aria-label="${esc(selE.n)}"><span class="v5n-caret" style="left:calc(4px + (100% - 24px) * ${f(selE.at).toFixed(4)})"></span>
      <div class="v5n-oh"><span class="v5n-tile ev">${svgI(I[selE.ic], 18, 2.2)}</span><div><b>${esc(selE.n)}</b><span>${esc(selE.sub)}</span></div><button class="v5n-x" data-act="v5n-pick" data-k="" aria-label="${esc(t("Luk"))}">${svgI("M6 6l12 12 M18 6L6 18", 16, 2.4)}</button></div>
      <div class="v5n-acts"><button class="v5n-b b2" data-act="r5-open" data-k="dag">${esc(t("Se hele dagen"))}</button></div></div>`;
  }
  const html = `<div class="v5n-root${opts.layout === "wide" ? " wide" : ""}" role="region" aria-label="${esc(t("Rutiner i rummet i dag"))}" data-room="${esc(room.id)}">
    <div class="v5n-head"><span class="v5n-eb">${esc(R.length ? t("Rutiner i dag") : t("I dag"))}</span><span class="v5n-next">${next ? `${esc(t("Næste:"))} <b>${esc(next.n)}</b> ${esc(ago(next.at - now))}` : R.length ? esc(t("Ikke mere i dag")) : ""}</span></div>
    <div class="v5n-line">
      <svg class="v5n-lead" viewBox="0 0 ${W} 88" preserveAspectRatio="none" aria-hidden="true"><path d="${leaders}" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>
      <span class="v5n-past" style="width:${pc(nowP)}"></span><span class="v5n-fut" style="left:${pc(nowP)}"></span>${segs}${ticks}
      <span class="v5n-now" style="left:${pc(nowP)}"></span>
      <div class="v5n-hours" aria-hidden="true">${hours}<span class="v5n-chip" style="left:${pc(nowP)}">${esc(t("Nu"))} ${hm(now)}</span></div>
      <button class="v5n-tap" data-act="v5n-line" aria-label="${esc(t("Dagens tidslinje 06–24. Tryk for at åbne det nærmeste."))}"></button>
      ${marks}
    </div>${panel}</div>`;
  return { html };
}

/* ------------------------------------------------------------------ acts */
const roomFrom = (ctx, el) => roomOf(ctx, el.closest(".v5n-root")?.dataset.room || el.closest("[data-room]")?.dataset.room);
function confirm(ctx, room, k, text, undo) {
  S.conf = { room: room.id, k, text, undo, until: Date.now() + 4000 };
  clearTimeout(S.confT);
  S.confT = setTimeout(() => {
    S.conf = null;
    ctx.render();
  }, 4050);
}
const acts = {
  "v5n-pick": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    const k = el.dataset.k;
    S.sel[room.id] = k && S.sel[room.id] !== k ? k : null;
    ctx.render(true);
  },
  "v5n-line": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    const r = el.getBoundingClientRect(), p = (ev.clientX - r.left - 22) / Math.max(1, r.width - 44);
    const { R, events } = dayOf(ctx, room);
    let best = null, bd = 9;
    for (const x of [...R, ...events]) {
      const d = Math.abs(f(x.at) - p);
      if (d < bd) [bd, best] = [d, x.k];
    }
    if (best) S.sel[room.id] = best;
    ctx.render(true);
  },
  "v5n-run": async (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    const r = dayOf(ctx, room).R.find((x) => x.k === el.dataset.k);
    if (!r) return;
    if (r.kind === "scene") {
      const lamps = roomEnts(ctx, room, { domains: ["light"] });
      if (lamps.length) await ctx.call("scene", "create", { scene_id: undoScene(room), snapshot_entities: lamps });
      confirm(ctx, room, r.k, ctx.t("{name} kører nu", { name: r.n }), "scene");
      ctx.render(true);
      return ctx.call(r.id.split(".")[0], "turn_on", { entity_id: r.id });
    }
    if (r.kind === "auto") {
      confirm(ctx, room, r.k, ctx.t("{name} kører nu", { name: r.n }), null);
      ctx.render(true);
      return ctx.call("automation", "trigger", { entity_id: r.id });
    }
  },
  "v5n-onoff": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    const r = dayOf(ctx, room).R.find((x) => x.k === el.dataset.k);
    if (!r || r.kind !== "auto") return;
    const on = el.dataset.v === "on";
    confirm(ctx, room, r.k, on ? ctx.t("{name} slået til", { name: r.n }) : ctx.t("{name} slået fra", { name: r.n }), on ? "on" : "off");
    ctx.render(true);
    return ctx.call("automation", on ? "turn_on" : "turn_off", { entity_id: r.id });
  },
  "v5n-undo": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room || !S.conf) return;
    const c = S.conf;
    S.conf = null;
    const r = dayOf(ctx, room).R.find((x) => x.k === el.dataset.k);
    ctx.render(true);
    if (c.undo === "scene") return ctx.call("scene", "turn_on", { entity_id: "scene." + undoScene(room) });
    if (r && c.undo === "off") return ctx.call("automation", "turn_on", { entity_id: r.id });
    if (r && c.undo === "on") return ctx.call("automation", "turn_off", { entity_id: r.id });
  },
};

const css = `
.v5n-root { position: relative; width: 100%; box-sizing: border-box; padding: 12px 0 12px; color: #fff; }
.v5n-head { height: 20px; padding: 0 20px; display: flex; align-items: center; gap: 10px; }
.v5n-eb { flex: none; font-size: 11.5px; line-height: 16px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; color: #B3ACC9; }
.v5n-next { flex: 1; min-width: 0; text-align: right; font-size: 12px; line-height: 16px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5n-next b { font-weight: 800; }
.v5n-line { position: relative; height: 88px; margin: 4px 22px 0; }
.v5n-lead { position: absolute; left: 0; top: 0; width: 100%; height: 88px; overflow: visible; pointer-events: none; }
.v5n-past { position: absolute; left: 0; top: 54px; height: 4px; border-radius: 2px; background: rgba(255,255,255,.18); }
.v5n-fut { position: absolute; right: 0; top: 55px; height: 2px; background: repeating-linear-gradient(90deg, rgba(255,255,255,.3) 0 4px, transparent 4px 9px); }
.v5n-seg { position: absolute; top: 54px; height: 4px; border-radius: 2px; background: linear-gradient(90deg, #FFB547, #FFD58A); box-shadow: 0 0 8px rgba(255,181,71,.55); transform-origin: left center; animation: v5ngrow 1.4s cubic-bezier(.45,0,.25,1) .15s both; }
.v5n-seg.vac { background: #8FBDF5; box-shadow: 0 0 6px rgba(143,189,245,.5); }
@keyframes v5ngrow { from { transform: scaleX(0) } }
.v5n-tick { position: absolute; top: 61px; width: 2px; height: 6px; margin-left: -1px; border-radius: 1px; background: rgba(255,255,255,.45); }
.v5n-now { position: absolute; top: 50px; width: 12px; height: 12px; margin-left: -6px; border-radius: 6px; box-sizing: border-box; background: #FFF4DC; border: 2px solid #FFB547; animation: v5nnow 2.6s ease-in-out 3; }
@keyframes v5nnow { 0%, 100% { box-shadow: 0 0 0 3px rgba(255,255,255,.18), 0 0 10px 2px rgba(255,213,138,.45) } 50% { box-shadow: 0 0 0 6px rgba(255,255,255,.06), 0 0 16px 4px rgba(255,213,138,.6) } }
.v5n-hours { position: absolute; left: 0; right: 0; top: 70px; height: 18px; pointer-events: none; }
.v5n-hours > span { position: absolute; top: 0; transform: translateX(-50%); font-size: 11px; line-height: 18px; font-weight: 700; white-space: nowrap; font-variant-numeric: tabular-nums; color: #A39DBA; }
.v5n-hours > span.l { transform: translateX(-4px); } .v5n-hours > span.r { transform: translateX(calc(-100% + 4px)); }
.v5n-hours > .v5n-chip { height: 18px; padding: 0 7px; border-radius: 9px; font-weight: 800; background: #fff; color: #1B1730; }
.v5n-tap { position: absolute; left: -22px; right: -22px; top: 44px; height: 44px; border: 0; padding: 0; background: none; cursor: pointer; }
.v5n-mk { position: absolute; top: 0; width: 44px; height: 44px; margin-left: -22px; border: 0; padding: 0; background: none; display: grid; place-items: center; cursor: pointer; z-index: 2; }
.v5n-dot { position: relative; width: 30px; height: 30px; border-radius: 15px; box-sizing: border-box; display: grid; place-items: center; transition: transform .25s ease-in-out, box-shadow .3s ease-in-out; }
.v5n-mk:active .v5n-dot { transform: scale(.92); }
.v5n-dot.sel { box-shadow: 0 0 0 3px #1C1730, 0 0 0 5px rgba(255,255,255,.92); }
.v5n-dot.next::after { content: ""; position: absolute; inset: -5px; border-radius: 50%; border: 2px solid currentColor; opacity: 0; animation: v5nhalo 2.4s ease-out .9s 2; }
@keyframes v5nhalo { 0% { opacity: .7; transform: scale(.82) } 100% { opacity: 0; transform: scale(1.22) } }
.v5n-lb { position: absolute; top: -4px; right: -5px; width: 13px; height: 13px; border-radius: 7px; background: #8B6CFF; display: grid; place-items: center; box-shadow: 0 0 0 2px #1C1730; }
.v5n-sb { position: absolute; bottom: -4px; right: -5px; width: 13px; height: 13px; border-radius: 7px; background: #fff; color: #1B1730; display: grid; place-items: center; box-shadow: 0 0 0 2px #1C1730; }
.v5n-open { position: relative; margin: 8px 10px 0; padding: 12px; border-radius: 20px; background: rgba(255,255,255,.08); animation: v5nopen .38s cubic-bezier(.2,.9,.3,1) both; }
@keyframes v5nopen { from { opacity: 0; transform: translateY(-6px) } }
.v5n-caret { position: absolute; top: -8px; width: 0; height: 0; border-left: 8px solid transparent; border-right: 8px solid transparent; border-bottom: 8px solid rgba(255,255,255,.08); }
.v5n-oh { min-height: 44px; display: flex; align-items: center; gap: 10px; }
.v5n-oh > div { flex: 1; min-width: 0; }
.v5n-oh b { display: block; font-family: var(--font-display); font-size: 18px; line-height: 22px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5n-oh > div > span { display: flex; align-items: center; gap: 4px; font-size: 12px; line-height: 16px; font-weight: 700; white-space: nowrap; overflow: hidden; color: #B3ACC9; }
.v5n-oh > div > span.learn { color: #CDBFFF; }
.v5n-tile { width: 36px; height: 36px; flex: none; border-radius: 12px; display: grid; place-items: center; color: #1B1730; }
.v5n-tile.ev { background: rgba(255,255,255,.12); color: #fff; }
.v5n-x { width: 44px; height: 44px; flex: none; border: 0; border-radius: 22px; display: grid; place-items: center; background: rgba(255,255,255,.1); color: #fff; cursor: pointer; }
.v5n-what { margin-top: 10px; font-size: 13px; line-height: 18px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5n-when { margin-top: 4px; min-height: 22px; display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; color: #B3ACC9; }
.v5n-when span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5n-when em { flex: none; height: 22px; padding: 0 9px; border-radius: 11px; font-size: 11.5px; line-height: 22px; font-weight: 800; font-style: normal; white-space: nowrap; }
.v5n-when em.ok { background: rgba(47,181,122,.22); color: #9BE8C4; } .v5n-when em.grey { background: rgba(255,255,255,.12); color: #D6D1E6; } .v5n-when em.next { background: rgba(139,108,255,.3); color: #E4DCFF; }
.v5n-acts { margin-top: 10px; min-height: 44px; display: flex; gap: 6px; }
.v5n-b { flex: 1 1 auto; min-width: 0; height: 44px; border: 0; border-radius: 14px; padding: 0 10px; font: inherit; font-size: 13px; font-weight: 800; white-space: nowrap; cursor: pointer; transition: transform .2s ease-in-out; }
.v5n-b:active { transform: scale(.96); }
.v5n-b.b1 { background: #fff; color: #1B1730; } .v5n-b.b2 { background: rgba(255,255,255,.12); color: #fff; } .v5n-b.b3 { background: transparent; color: #fff; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.28); }
.v5n-conf { flex: 1; min-width: 0; height: 44px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 800; white-space: nowrap; overflow: hidden; color: #9BE8C4; animation: v5nfade .3s ease both; }
@keyframes v5nfade { from { opacity: 0 } }
.v5n-mk:focus-visible, .v5n-b:focus-visible, .v5n-x:focus-visible, .v5n-tap:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
.v5n-root.wide { padding-bottom: 14px; }
.v5n-root.wide .v5n-head { padding: 0 24px; }
.v5n-root.wide .v5n-line { margin: 4px 26px 0; }
@media (prefers-reduced-motion: reduce) { .v5n-seg, .v5n-now, .v5n-open, .v5n-conf, .v5n-dot.next::after { animation: none; } .v5n-dot, .v5n-b { transition: none; } }
`;

const en = {
  "{name} kom hjem": "{name} came home", "{name} gik": "{name} left", "{name} åbnet": "{name} opened", "{name} spillede": "{name} played", "{name} kørte": "{name} ran",
  "{n} af 30 aftener": "{n} of 30 evenings", "{n} af 30 dage": "{n} of 30 days", "Stemningen {name}": "The mood {name}", "Plejer {time}": "Usually {time}",
  "Automatisering i Home Assistant": "Automation in Home Assistant", "Kl. {time} · {n} dage om ugen": "At {time} · {n} days a week", "Kl. {time} hver dag": "At {time} every day",
  "Kørte i dag": "Ran today", "Fra {time}": "From {time}", "om {n} min": "in {n} min", "om ca. {n} t": "in about {n} h", senere: "later", kørt: "ran", "ikke i dag": "not today", "slået fra": "off",
  "kl.": "at", "Hverdagsros rutine": "Hverdagsro's routine", automatisering: "automation", "Tryk for at åbne.": "Tap to open.",
  "Se støvsugeren": "See the vacuum", "Kør igen": "Run again", "Kør nu": "Run now", "{name}: slå automatiseringen fra": "{name}: turn the automation off", "Slå fra": "Turn off", "Slå til": "Turn on",
  "Om {n}": "In {n}", "Kl. {time}": "At {time}", "Kørt {time}": "Ran {time}", "Ikke i dag": "Not today", "Slået fra": "Off", "Lært af Hverdagsro · {n}": "Learned by Hverdagsro · {n}", "I dag": "Today",
  Luk: "Close", Fortryd: "Undo", "Se hele dagen": "See the whole day", "Rutiner i rummet i dag": "Routines in the room today", "Rutiner i dag": "Routines today", "Næste:": "Next:", "Ikke mere i dag": "Nothing more today",
  Nu: "Now", "Dagens tidslinje 06–24. Tryk for at åbne det nærmeste.": "Today's timeline 06–24. Tap to open the nearest.", "{name} kører nu": "{name} is running now", "{name} slået til": "{name} turned on", "{name} slået fra": "{name} turned off",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
nuStrip = own("r5-nu", nuStrip);

export default { id: "r5-nu", views: {}, acts, inputs: {}, css, en };
