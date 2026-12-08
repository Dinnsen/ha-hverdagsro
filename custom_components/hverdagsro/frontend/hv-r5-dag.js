/* Hverdagsro – Rum, Dagen i rummet: the 24-hour dial (0.32.0, owner: Agent 4). Prototype: ElDagA. The contract is in
   hv-room5.js. Today in the room from Home Assistant's logbook (roomToday): rings for the light, the sound and the
   motion, dots for the doors and windows opening; drag the hand (or step) through the day, the centre shows the sky
   and what was on at that moment. Cut: snapshots and "Gendan stuen som kl. …" (nothing stores the room's moments). */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import * as K from "./hv-roomkit.js";
import { liveSheet, sheetHead, roomOf, spansToday } from "./hv-r5-tryg.js";

const DOORS = ["door", "window", "opening", "garage_door"], MOVES = ["motion", "occupancy", "presence"];
const hOf = (d) => {
  const x = new Date(d);
  return x.getHours() + x.getMinutes() / 60 + x.getSeconds() / 3600;
};
const nowH = () => hOf(Date.now());
const P = (r, h) => {
  const a = (h / 24) * 2 * Math.PI;
  return [165 + r * Math.sin(a), 155 - r * Math.cos(a)];
};
const arc = (r, a, b) => {
  if (b - a < 0.02) b = a + 0.02;
  const [x1, y1] = P(r, a), [x2, y2] = P(r, b);
  return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${r} ${r} 0 ${b - a > 12 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
};
const hmH = (ctx, h) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return ctx.fmt.time(new Date(+d + h * 3600e3));
};
/* Merge overlapping intervals (hours). */
function union(list) {
  const s = list.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]), out = [];
  for (const [a, b] of s) {
    const l = out[out.length - 1];
    if (l && a <= l[1] + 0.01) l[1] = Math.max(l[1], b);
    else out.push([a, b]);
  }
  return out;
}

const UI = {}; // room id → { t: hour or null (now), drag }
function dayModel(ctx, room) {
  const lights = K.roomLights(ctx, room).filter((l) => !l.noent && l.ent).map((l) => ({ id: l.ent, name: l.name }));
  const media = K.roomMedia(ctx, room);
  const moves = K.roomEnts(ctx, room, { domains: ["binary_sensor"], dcs: MOVES });
  const doors = K.roomEnts(ctx, room, { domains: ["binary_sensor"], dcs: DOORS });
  const ids = [...lights.map((l) => l.id), ...media, ...moves, ...doors];
  const events = K.roomToday(ctx, ids);
  const H = (ms) => hOf(ms);
  const sp = (id, isOn) => (events ? spansToday(ctx, events, id, isOn) : []).map(([a, b]) => [H(a), H(b)]);
  const on = (s) => s === "on";
  const lightSp = lights.map((l) => ({ ...l, spans: sp(l.id, on) }));
  const mediaSp = media.map((id) => ({ id, name: ctx.name(id), spans: sp(id, (s) => s === "playing") }));
  const moveSp = moves.map((id) => ({ id, spans: sp(id, on) }));
  const doorSp = doors.map((id) => ({ id, name: ctx.name(id), spans: sp(id, on) }));
  // The moments to step between: a lamp turned on, music started, a door opened, motion after a quiet spell.
  const ev = [];
  for (const l of lightSp) for (const [a] of l.spans) if (a > 0.01) ev.push({ h: a, kind: "lys", t: ctx.t("{name} tændt", { name: l.name }) });
  for (const m of mediaSp) for (const [a, b] of m.spans) if (a > 0.01) ev.push({ h: a, kind: "lyd", t: ctx.t("Musikken startede"), s: `${m.name} · ${Math.max(1, Math.round((b - a) * 60))} min` });
  for (const d of doorSp) for (const [a, b] of d.spans) ev.push({ h: a, kind: "dor", t: ctx.t("{name} åbnet", { name: d.name }), s: ctx.t("Lukket igen {t}", { t: hmH(ctx, b) }) });
  let lastMove = -1;
  for (const [a] of union(moveSp.flatMap((m) => m.spans))) {
    if (a - lastMove > 0.25) ev.push({ h: a, kind: "mot", t: ctx.t("Bevægelse") });
    lastMove = a;
  }
  ev.sort((a, b) => a.h - b.h);
  // Events within a minute of each other are one moment.
  const moments = [];
  for (const e of ev) {
    const last = moments[moments.length - 1];
    if (last && e.h - last.h < 1 / 60) last.more = (last.more || 0) + 1;
    else moments.push({ ...e });
  }
  return { lights: lightSp, media: mediaSp, moves: moveSp, doors: doorSp, events, moments, has: { lys: lights.length > 0, lyd: media.length > 0, mot: moves.length > 0, dor: doors.length > 0 } };
}
/* Today's sunrise and sunset from sun.sun (its next rising/setting, a day back when it is already tomorrow). */
function sunHours(ctx) {
  const a = ctx.hass.states["sun.sun"]?.attributes || {};
  const today = (iso) => {
    if (!iso) return null;
    let d = new Date(iso);
    if (Number.isNaN(+d)) return null;
    while (d.getDate() !== new Date().getDate() && +d > Date.now()) d = new Date(+d - 864e5);
    return hOf(d);
  };
  return { rise: today(a.next_rising) ?? 7.5, set: today(a.next_setting) ?? 16.5 };
}

function body(ctx, room) {
  const t = ctx.t, st = (UI[room.id] ||= { t: null, drag: false });
  const N = nowH();
  const live = st.t == null || st.t >= N - 0.01;
  const h = live ? N : st.t;
  const m = dayModel(ctx, room);
  const inS = (sp) => sp.some(([a, b]) => h >= a - 0.01 && h <= b + 0.01);
  const segs = (r, w, list, col, delay) =>
    union(list)
      .map(([a, b], i) => `<path class="rd-arc rd-draw" pathLength="1" d="${arc(r, a, b)}" stroke="${col}" stroke-width="${w}" style="opacity:${live || (h >= a - 0.01 && h <= b + 0.01) ? 1 : 0.42};animation-delay:${(delay + i * 0.05).toFixed(2)}s"/>`)
      .join("");
  const lightsAt = m.lights.filter((l) => inS(l.spans));
  const musicAt = m.media.filter((x) => inS(x.spans));
  const moveAt = m.moves.some((x) => inS(x.spans));
  const dots = m.doors
    .flatMap((d) => d.spans.map(([a]) => a))
    .map((a) => {
      const [x, y] = P(134, a);
      return `<circle class="rd-arc" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="#C2410C" stroke="var(--surface)" stroke-width="2.5" style="opacity:${live || Math.abs(h - a) < 0.05 ? 1 : 0.5}"/>`;
    })
    .join("");
  let ticks = "";
  for (let i = 0; i < 24; i++) {
    const [x1, y1] = P(i % 6 ? 133 : 131, i), [x2, y2] = P(137, i);
    ticks += `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  const lab = (hh) => {
    const [x, y] = P(148, hh);
    return `left:${((x - 12) / 330) * 100}%;top:${((y - 8) / 310) * 100}%`;
  };
  const sun = sunHours(ctx);
  const phase = h < sun.rise - 0.9 || h >= sun.set + 0.7 ? "night" : h < sun.rise + 0.7 ? "dawn" : h < sun.set - 0.4 ? "day" : "dusk";
  const snap = [lightsAt.length ? (lightsAt.length === 1 ? t("1 lampe") : t("{n} lamper", { n: lightsAt.length })) : m.has.lys ? t("Lyset slukket") : "", musicAt.length ? t("musik") : "", moveAt ? t("bevægelse") : ""].filter(Boolean).join(" · ");
  const ev = m.moments.find((x) => Math.abs(x.h - h) < 0.02);
  const prev = [...m.moments].reverse().find((x) => x.h < h - 0.02);
  const next = m.moments.find((x) => x.h > h + 0.02 && x.h <= N);
  let capT, capS;
  if (live) {
    capT = t("Nu, kl. {t}", { t: hmH(ctx, N) });
    const on = m.lights.filter((l) => ctx.hass.states[l.id]?.state === "on").length;
    capS = [m.has.lys ? t("{n} af {total} lamper", { n: on, total: m.lights.length }) : "", m.media.some((x) => ctx.hass.states[x.id]?.state === "playing") ? t("musik spiller") : ""].filter(Boolean).join(" · ") || t("Stille");
  } else if (ev) {
    capT = `${hmH(ctx, ev.h)} · ${ev.t}`;
    capS = ev.s || (lightsAt.length ? lightsAt.map((l) => l.name).join(", ") : snap);
  } else {
    capT = t("Kl. {t}", { t: hmH(ctx, h) });
    capS = snap || t("Intet tændt");
  }
  const legend = [m.has.lys && ["#F5A623", t("Lys")], m.has.lyd && ["var(--ly-lyd)", t("Lyd")], m.has.mot && ["#2FB57A", t("Bevægelse")], m.has.dor && ["#C2410C", t("Døre"), 1]].filter(Boolean);
  const loading = m.events == null;
  const tTxt = `${t("Klokken {t}", { t: hmH(ctx, h) })}, ${snap || t("intet tændt")}`;
  return `${sheetHead(ctx, t("I dag · døgnur"), t("Dagen i {room}", { room: room.name }), `<span class="rd-badge${live ? " rd-live" : ""}"><span></span>${esc(live ? t("Nu {t}", { t: hmH(ctx, N) }) : t("Spoler"))}</span>`)}
  <div class="rd" data-room="${esc(room.id)}">
    <div class="rd-dial">
      <svg viewBox="0 0 330 310" aria-hidden="true">
        <path d="${ticks}" fill="none" class="rd-tick" stroke-width="1.6" stroke-linecap="round"/>
        <circle cx="165" cy="155" r="121" class="rd-track" stroke-width="14"/><circle cx="165" cy="155" r="104" class="rd-track" stroke-width="10"/><circle cx="165" cy="155" r="90" class="rd-track" stroke-width="8"/>
        ${segs(121, 11, m.lights.flatMap((l) => l.spans), "#F5A623", 0.1)}${segs(104, 10, m.media.flatMap((x) => x.spans), "var(--ly-lyd)", 0.3)}${segs(90, 8, m.moves.flatMap((x) => x.spans), "#2FB57A", 0.5)}
        ${N < 23.95 ? `<path d="${arc(103, N + 0.08, 23.98)}" fill="none" class="rd-future" stroke-width="64"/>` : ""}
        ${dots}
        <g class="rd-hand${st.drag ? " drag" : ""}" style="transform:rotate(${((h / 24) * 360).toFixed(2)}deg)"><path d="M165 88 V22" class="rd-hl" stroke-width="3" stroke-linecap="round"/><circle cx="165" cy="19" r="9" class="rd-knob" stroke-width="3.5"/></g>
      </svg>
      ${[0, 6, 12, 18].map((hh) => `<span class="rd-lbl" style="${lab(hh)}" aria-hidden="true">${String(hh).padStart(2, "0")}</span>`).join("")}
      <div class="rd-ring" role="slider" tabindex="0" aria-label="${esc(t("Døgnur: træk viseren rundt for at spole gennem dagen i {room}", { room: room.name }))}" aria-valuemin="0" aria-valuemax="${N.toFixed(2)}" aria-valuenow="${h.toFixed(2)}" aria-valuetext="${esc(tTxt)}"></div>
      <button class="rd-sky ${phase}" data-act="rd-now" data-room="${esc(room.id)}" aria-label="${esc(live ? t("{room} nu, kl. {t}", { room: room.name, t: hmH(ctx, N) }) : t("Tilbage til nu"))}">${svg(phase === "day" || phase === "dawn" ? "sun" : "moon")}<b>${esc(hmH(ctx, h))}</b><small>${esc(loading ? t("Henter …") : snap || t("Intet tændt"))}</small></button>
    </div>
    <div class="rd-step">
      <button class="rd-sb" data-act="rd-step" data-room="${esc(room.id)}" data-dir="-1" aria-label="${esc(t("Forrige hændelse"))}" ${prev ? "" : "disabled"}>${svg("back")}</button>
      <div class="rd-cap" aria-live="polite"><b>${esc(capT)}</b><span>${esc(capS)}</span></div>
      <button class="rd-sb" data-act="rd-step" data-room="${esc(room.id)}" data-dir="1" aria-label="${esc(t("Næste hændelse"))}" ${next || !live ? "" : "disabled"}>${svg("go")}</button>
    </div>
    <div class="rd-leg">${legend.map(([c, n, dot]) => `<span><i style="background:${c}${dot ? ";width:9px;height:9px;border-radius:5px" : ""}"></i>${esc(n)}</span>`).join("")}</div>
    <div class="rd-act">${live ? `<div class="rd-hint">${svg("clock")}${esc(m.moments.length ? t("Træk viseren tilbage for at se dagen i rummet.") : loading ? t("Henter dagen fra logbogen …") : t("Intet er sket i rummet i dag endnu."))}</div>` : `<button class="rd-now" data-act="rd-now" data-room="${esc(room.id)}">${esc(t("Tilbage til nu"))}</button>`}</div>
    <p class="rd-foot">${esc(t("Fra Home Assistants logbog."))}</p>
  </div>`;
}

const open_ = {};
/* open(ctx, room): opens the sheet (ctx.sheet(html, { cls: "r5-sheet" })); null while there is nothing to show. */
export function open(ctx, room) {
  const r = roomOf(ctx, room);
  if (!r) return null;
  (UI[r.id] ||= { t: null, drag: false }).t = null;
  const s = liveSheet(ctx, "r5-dag", () => body(ctx, r), "rd-sheet");
  open_[r.id] = s;
  bindDial(ctx, s, r);
  return s;
}
const refresh = (id) => open_[id]?.refresh?.();

/* Dragging the hand: pointer on the ring, the hour follows the angle (never past now), snapping to a moment near by. */
function bindDial(ctx, s, room) {
  const st = UI[room.id];
  const hourAt = (e, el) => {
    const r = el.getBoundingClientRect();
    const x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    let h = (((Math.atan2(x, -y) / (2 * Math.PI)) * 24) + 24) % 24;
    const N = nowH();
    if (h > N) h = h > N + (24 - N) / 2 ? 0 : N;
    const moments = dayModel(ctx, room).moments;
    const near = moments.reduce((b, ev) => (Math.abs(ev.h - h) < 0.2 && (b == null || Math.abs(ev.h - h) < Math.abs(b - h)) ? ev.h : b), null);
    return near != null ? near : Math.round(h * 12) / 12;
  };
  let raf = 0;
  const later = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      refresh(room.id);
    });
  };
  s.el.addEventListener("pointerdown", (e) => {
    const ring = e.target.closest?.(".rd-ring");
    if (!ring) return;
    try {
      ring.setPointerCapture(e.pointerId);
    } catch (err) {
      /* old browser */
    }
    st.drag = true;
    st.t = hourAt(e, ring);
    later();
  });
  s.el.addEventListener("pointermove", (e) => {
    if (!st.drag) return;
    const ring = s.el.querySelector(".rd-ring");
    const v = hourAt(e, ring);
    if (v !== st.t) {
      st.t = v;
      later();
    }
  });
  const up = () => {
    if (!st.drag) return;
    st.drag = false;
    later();
  };
  s.el.addEventListener("pointerup", up);
  s.el.addEventListener("pointercancel", up);
  s.el.addEventListener("keydown", (e) => {
    if (!e.target.closest?.(".rd-ring")) return;
    if (["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp", "End"].includes(e.key)) {
      e.preventDefault();
      if (e.key === "End") st.t = null;
      else step(ctx, room, e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 1);
      refresh(room.id);
    }
  });
}
function step(ctx, room, dir) {
  const st = UI[room.id], N = nowH();
  const h = st.t == null ? N : st.t;
  const ms = dayModel(ctx, room).moments.filter((x) => x.h <= N);
  const to = dir < 0 ? [...ms].reverse().find((x) => x.h < h - 0.02) : ms.find((x) => x.h > h + 0.02);
  st.t = to ? to.h : dir > 0 ? null : st.t;
}

const acts = {
  "rd-now": (el, ev, ctx) => {
    if (UI[el.dataset.room]) UI[el.dataset.room].t = null;
    refresh(el.dataset.room);
  },
  "rd-step": (el, ev, ctx) => {
    const r = roomOf(ctx, el.dataset.room);
    if (!r) return;
    step(ctx, r, +el.dataset.dir);
    refresh(r.id);
  },
};

const css = `
.rd { margin-top: 8px; display: flex; flex-direction: column; align-items: stretch; gap: 10px; color: var(--ink); --rd-track: var(--surface-2); }
.rd-sheet .r5-sh-h { align-items: center; }
.rd-badge { flex: none; height: 30px; padding: 0 11px; border-radius: 15px; display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 800; background: color-mix(in srgb, var(--violet) 14%, var(--surface)); color: var(--violet); }
.rd-badge span { width: 8px; height: 8px; border-radius: 4px; background: currentColor; }
.rd-badge.rd-live { background: color-mix(in srgb, #2FB57A 16%, var(--surface)); color: var(--good); } .rd-badge.rd-live span { animation: rdlive 2.4s ease-in-out 3; }
.rd-dial { position: relative; width: 100%; max-width: 330px; aspect-ratio: 330 / 310; margin: 4px auto 0; }
.rd-dial > svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.rd-tick { stroke: var(--muted); opacity: .5; }
.rd-track { fill: none; stroke: var(--surface); }
.rd-arc { fill: none; stroke-linecap: round; transition: opacity .5s ease-in-out; }
.rd-draw { stroke-dasharray: 1 1; animation: rddraw 1.5s cubic-bezier(.25,.8,.25,1) both; }
.rd-future { stroke: var(--r5-page); opacity: .62; }
.rd-hand { transform-origin: 165px 155px; transition: transform .8s cubic-bezier(.45,0,.25,1); } .rd-hand.drag { transition: none; }
.rd-hl { stroke: var(--ink); } .rd-knob { fill: var(--surface); stroke: var(--ink); }
.rd-lbl { position: absolute; width: 7.3%; text-align: center; font-size: 11px; font-weight: 800; line-height: 16px; color: var(--muted); pointer-events: none; }
.rd-ring { position: absolute; left: 5.76%; top: 2.9%; width: 88.5%; height: 94.2%; border-radius: 50%; touch-action: none; cursor: grab; outline: none; }
.rd-ring:focus-visible { box-shadow: 0 0 0 3px var(--ly-lyd); }
.rd-sky { position: absolute; left: 30%; top: 28.7%; width: 40%; height: 42.6%; border: 0; border-radius: 50%; padding: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; color: #fff; cursor: pointer; font: inherit; box-shadow: inset 0 0 0 1px rgba(255,255,255,.12), 0 10px 24px -12px rgba(0,0,0,.5); transition: background .8s ease-in-out, color .5s, transform .15s ease-out; }
.rd-sky:active { transform: scale(.95); }
.rd-sky.night { background: radial-gradient(120% 90% at 50% 110%, #3A3470 0%, #141A3E 70%); }
.rd-sky.dawn { background: radial-gradient(120% 80% at 50% 115%, #C65F6B 0%, #3A3778 55%, #1D2352 100%); }
.rd-sky.day { background: radial-gradient(120% 90% at 50% 0%, #FFFFFF 0%, #D8ECFF 60%, #BFDDFB 100%); color: #1B1730; }
.rd-sky.dusk { background: radial-gradient(120% 80% at 50% 115%, #B5522F 0%, #47306E 55%, #221B4A 100%); }
.rd-sky .ic { width: 18px; height: 18px; stroke-width: 2.2; }
.rd-sky b { font-family: var(--font-display); font-size: 30px; font-weight: 800; line-height: 32px; letter-spacing: -.01em; }
.rd-sky small { max-width: 86%; font-size: 11.5px; font-weight: 700; line-height: 15px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rd-step { display: flex; align-items: center; gap: 8px; min-height: 52px; }
.rd-sb { width: 44px; height: 44px; flex: none; border: 0; border-radius: 22px; background: var(--surface); color: var(--ink); display: grid; place-items: center; cursor: pointer; transition: transform .15s ease-out, opacity .3s; }
.rd-sb:active { transform: scale(.95); } .rd-sb:disabled { opacity: .35; cursor: default; } .rd-sb .ic { width: 18px; height: 18px; stroke-width: 2.6; }
.rd-cap { flex: 1; min-width: 0; text-align: center; font-size: 13px; line-height: 17px; }
.rd-cap b { display: block; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rd-cap span { display: block; font-weight: 600; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rd-leg { display: flex; justify-content: center; flex-wrap: wrap; gap: 6px 12px; font-size: 11.5px; font-weight: 700; line-height: 16px; color: var(--muted); }
.rd-leg span { display: flex; align-items: center; gap: 5px; } .rd-leg i { display: block; width: 14px; height: 6px; border-radius: 4px; }
.rd-act { display: flex; gap: 8px; min-height: 44px; }
.rd-hint { flex: 1; min-height: 44px; box-sizing: border-box; border-radius: 14px; padding: 0 12px; display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 700; color: var(--muted); background: var(--surface); }
.rd-hint .ic { width: 16px; height: 16px; flex: none; }
.rd-now { flex: 1; height: 44px; border: 0; border-radius: 14px; background: #6250d6; color: #fff; font: 800 14px var(--font-body); cursor: pointer; }
.rd-foot { margin: 0; font-size: 11.5px; font-weight: 600; line-height: 15px; color: var(--muted); text-align: center; }
.rd-sb:focus-visible, .rd-sky:focus-visible, .rd-now:focus-visible { outline: 2px solid var(--violet); outline-offset: 2px; }
@keyframes rddraw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes rdlive { 0% { box-shadow: 0 0 0 0 rgba(61,210,143,.55); } 70%, 100% { box-shadow: 0 0 0 7px rgba(61,210,143,0); } }
@media (prefers-reduced-motion: reduce) { .rd-draw, .rd-badge span { animation: none; } .rd-arc, .rd-sky, .rd-sb, .rd-hand { transition: none; } }
`;

const en = {
  "{name} tændt": "{name} turned on",
  "Musikken startede": "The music started",
  "{name} åbnet": "{name} opened",
  "Lukket igen {t}": "Closed again {t}",
  Bevægelse: "Motion",
  "1 lampe": "1 lamp",
  "{n} lamper": "{n} lamps",
  "Lyset slukket": "Lights off",
  musik: "music",
  bevægelse: "motion",
  "Nu, kl. {t}": "Now, {t}",
  "{n} af {total} lamper": "{n} of {total} lamps",
  "musik spiller": "music playing",
  Stille: "Quiet",
  "Kl. {t}": "At {t}",
  "Intet tændt": "Nothing on",
  "intet tændt": "nothing on",
  Lys: "Light",
  Lyd: "Sound",
  Døre: "Doors",
  "Klokken {t}": "At {t}",
  "I dag · døgnur": "Today · 24-hour dial",
  "Dagen i {room}": "The day in {room}",
  "Nu {t}": "Now {t}",
  Spoler: "Rewinding",
  "Døgnur: træk viseren rundt for at spole gennem dagen i {room}": "24-hour dial: drag the hand to move through the day in {room}",
  "{room} nu, kl. {t}": "{room} now, {t}",
  "Tilbage til nu": "Back to now",
  "Henter …": "Loading …",
  "Forrige hændelse": "Previous moment",
  "Næste hændelse": "Next moment",
  "Træk viseren tilbage for at se dagen i rummet.": "Drag the hand back to see the day in the room.",
  "Henter dagen fra logbogen …": "Loading the day from the logbook …",
  "Intet er sket i rummet i dag endnu.": "Nothing has happened in the room today yet.",
  "Fra Home Assistants logbog.": "From Home Assistant's logbook.",
};

export default { id: "r5-dag", views: {}, acts, inputs: {}, css, en };
