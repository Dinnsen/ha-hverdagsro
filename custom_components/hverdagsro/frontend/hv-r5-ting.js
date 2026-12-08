/* Hverdagsro – Rum, Ting i rummet: upkeep (0.32.0, owner: Agent 4). Prototype: ElTingE. The contract is in hv-room5.js.
   What in the room needs care (careItems: alarms, low batteries, things that stopped answering, appliance filters),
   the most urgent first, each with a gauge; a battery gets its curve from the recorder's statistics and a straight-line
   projection ("Hverdagsros bud"), a battery change shows as an upward jump. Udsæt puts an item off for a week
   (room_prefs[room id].care). Everything healthy folds into one calm line. "Året rundt": half a year back and ahead.
   Cut (no data for them in Home Assistant): bag and smoke-test reminders, "Husk mig", "Gjort". */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import * as K from "./hv-roomkit.js";
import { liveSheet, sheetHead, savePrefs, moreInfo, roomOf, CHEV_R } from "./hv-r5-tryg.js";

const DAY = 864e5;
const snoozes = (ctx, room) => {
  const c = ctx.me?.room_prefs?.[room.id]?.care;
  return c && typeof c === "object" ? c : {};
};
const devName = (ctx, id) => {
  const d = ctx.hass.entities?.[id]?.device_id;
  const dev = d && ctx.hass.devices?.[d];
  return dev ? dev.name_by_user || dev.name || "" : "";
};
const fmtD = (ctx, t) => ctx.fmt.date(t, { day: "numeric", month: "short" });

/* A battery's story from the recorder: the daily means since its last change (an upward jump of 20 points or more),
   and a straight line through them to empty – Hverdagsro's projection, not a promise. */
export function batteryStory(rows, level, now = Date.now()) {
  const pts = (rows || []).filter((r) => r.mean != null || r.state != null).map((r) => ({ at: +r.at, v: r.mean ?? r.state }));
  if (!pts.length) return null;
  const jumps = [];
  for (let i = 1; i < pts.length; i++) if (pts[i].v - pts[i - 1].v >= 20) jumps.push(pts[i].at);
  const from = jumps.length ? jumps[jumps.length - 1] : pts[0].at;
  const seg = pts.filter((p) => p.at >= from && p.at >= now - 120 * DAY);
  let slope = null;
  if (seg.length >= 5) {
    const n = seg.length, xs = seg.map((p) => (p.at - now) / DAY), ys = seg.map((p) => p.v);
    const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) {
      num += (xs[i] - mx) * (ys[i] - my);
      den += (xs[i] - mx) ** 2;
    }
    slope = den ? num / den : null;
  }
  const cur = level ?? seg[seg.length - 1]?.v ?? pts[pts.length - 1].v;
  const days = slope != null && slope < -0.02 ? cur / -slope : null;
  return { seg: seg.length ? seg : pts.slice(-30), jumps, slope, days, empty: days != null ? now + days * DAY : null, cur };
}
function curveSvg(story, now = Date.now()) {
  const seg = story.seg;
  const x0 = seg[0].at, xEnd = story.empty ? Math.min(story.empty, now + 3 * (now - x0)) : now + (now - x0) * 0.35;
  const X = (t) => (((t - x0) / Math.max(1, xEnd - x0)) * 190).toFixed(1), Y = (v) => (20 - (Math.max(0, Math.min(100, v)) / 100) * 18.5).toFixed(2);
  const pts = seg.map((p) => `${X(p.at)},${Y(p.v)}`).join(" ");
  const last = seg[seg.length - 1];
  const fy2 = story.empty ? (story.empty <= xEnd ? Y(0) : Y(story.cur + story.slope * ((xEnd - now) / DAY))) : Y(story.cur);
  return `<svg viewBox="0 0 190 20" preserveAspectRatio="none" aria-hidden="true"><polygon points="${pts} ${X(last.at)},20 ${X(seg[0].at)},20" class="rtg-area"/><polyline points="${pts}" class="rtg-line" vector-effect="non-scaling-stroke"/><line x1="${X(now)}" y1="${Y(story.cur)}" x2="190" y2="${fy2}" class="rtg-proj" vector-effect="non-scaling-stroke"/><line x1="${X(now)}" y1="-4" x2="${X(now)}" y2="24" class="rtg-nowl" vector-effect="non-scaling-stroke"/></svg>`;
}
const BIG = { battery: "battery", smoke: "smoke", moisture: "drop", gas: "smoke", carbon_monoxide: "smoke", problem: "bell", unavailable: "wifi", filter: "fan" };

function dueCard(ctx, room, it, i) {
  const t = ctx.t, s = ctx.hass.states[it.entity];
  const name = devName(ctx, it.entity) || ctx.name(it.entity);
  const snz = `<button class="rtg-b rtg-icb" data-act="rtg-snooze" data-room="${esc(room.id)}" data-id="${esc(it.id)}" aria-label="${esc(t("Udsæt en uge, til {d}", { d: ctx.fmt.date(Date.now() + 7 * DAY, { day: "numeric", month: "long" }) }))}">${svg("timer")}</button>`;
  const openBtn = (label, attrs) => `<button class="rtg-b main" ${attrs}><span class="rtg-b-t">${esc(label)}</span>${CHEV_R}</button>`;
  if (it.kind === "battery") {
    const lv = it.value;
    const story = lv != null ? batteryStory(K.stats(ctx, it.entity, 180) || [], lv) : null;
    const weeks = story?.days != null ? story.days / 7 : null;
    const [num, unit] = story?.days == null ? ["", ""] : weeks >= 2 ? [String(Math.round(weeks)), t("uger")] : [String(Math.max(0, Math.round(story.days))), t("dage")];
    const fill = lv == null ? 8 : Math.max(4, lv);
    const aria = `${name}: ${lv != null ? t("batteri {v} procent", { v: Math.round(lv) }) : t("batteriet er lavt")}. ${story?.empty ? t("Hverdagsros bud: tomt omkring {d}", { d: ctx.fmt.date(story.empty, { day: "numeric", month: "long" }) }) : ""}`;
    return `<div class="rtg-due" style="--d:${i * 0.08}s">
      <button class="rtg-head" data-act="rtg-more" data-id="${esc(it.entity)}" aria-label="${esc(aria)}">
        <span class="rtg-gauge bat" aria-hidden="true"><span class="rtg-cap"></span><span class="rtg-body"><span class="rtg-grow"><span class="rtg-fill${lv != null && lv <= 5 ? " empty" : ""}" style="height:${fill}%"></span></span></span></span>
        <span class="rtg-t"><span class="rtg-k">${esc(name)}</span><b>${esc(lv != null ? t("Batteri {v} %", { v: Math.round(lv) }) : t("Batteriet er lavt"))}</b><span class="rtg-sub warn">${esc(lv != null && lv <= 5 ? t("Skift nu") : t("Skift snart"))}</span></span>
        ${num ? `<span class="rtg-num"><small>${esc(t("bud"))}</small><b>${esc(num)}</b><small>${esc(unit)}</small></span>` : ""}
      </button>
      ${story && story.seg.length > 1 ? `<div class="rtg-curve" aria-hidden="true"><span>${esc(fmtD(ctx, story.seg[0].at))}</span><span class="rtg-cv">${curveSvg(story)}</span><span>${esc(story.empty ? "~" + fmtD(ctx, story.empty) : "")}</span></div>` : ""}
      <div class="rtg-acts">${openBtn(t("Åbn i Home Assistant"), `data-act="rtg-more" data-id="${esc(it.entity)}"`)}${snz}</div>
    </div>`;
  }
  const isAlarm = it.level === "alarm";
  const title = it.kind === "unavailable" ? t("Svarer ikke") : it.kind === "filter" ? t("Filteret skal renses") : isAlarm ? t("Alarm") : ctx.hass.formatEntityState && s ? ctx.hass.formatEntityState(s) : s?.state || "";
  const sub = it.kind === "unavailable" && s ? t("Siden {d}", { d: `${ctx.fmt.rel(new Date(s.last_changed))} ${ctx.fmt.time(new Date(s.last_changed))}` }) : isAlarm ? t("Tjek det nu") : "";
  const open = it.appl ? openBtn(t("Åbn apparatet"), `data-act="r5-open" data-k="app:${esc(it.appl)}"`) : openBtn(t("Åbn i Home Assistant"), `data-act="rtg-more" data-id="${esc(it.entity)}"`);
  return `<div class="rtg-due${isAlarm ? " alarm" : ""}" style="--d:${i * 0.08}s">
    <button class="rtg-head" ${it.appl ? `data-act="r5-open" data-k="app:${esc(it.appl)}"` : `data-act="rtg-more" data-id="${esc(it.entity)}"`} aria-label="${esc(`${ctx.name(it.entity)}: ${title}`)}">
      <span class="rtg-gauge rtg-gic${isAlarm ? " alarm" : ""}" aria-hidden="true">${svg(BIG[it.kind] || "bell")}</span>
      <span class="rtg-t"><span class="rtg-k">${esc(ctx.name(it.entity))}</span><b>${esc(title)}</b>${sub ? `<span class="rtg-sub${isAlarm ? " bad" : ""}">${esc(sub)}</span>` : ""}</span>
    </button>
    <div class="rtg-acts">${open}${isAlarm ? "" : snz}</div>
  </div>`;
}

/* The year: half a year back and half a year ahead; per battery its changes (jumps) and Hverdagsro's projection. */
function year(ctx, lanes) {
  const now = Date.now(), T0 = now - 182 * DAY, T1 = now + 182 * DAY;
  const X = (t) => `${(((t - T0) / (T1 - T0)) * 100).toFixed(2)}%`;
  const months = [];
  const d = new Date(T0);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  for (d.setMonth(d.getMonth() + 1); +d < T1; d.setMonth(d.getMonth() + 1)) months.push(new Date(d));
  const cur = new Date().getMonth();
  const marks = lanes
    .map((l, i) => {
      const top = 8 + i * 16;
      const done = l.story.jumps.filter((j) => j >= T0).map((j) => `<span class="rtg-mk done" style="left:${X(j)};top:${top}px;--c:${l.col}"></span>`);
      const bud = l.story.empty && l.story.empty <= T1 ? `<span class="rtg-mk bud" style="left:${X(l.story.empty)};top:${top}px;--c:${l.col}"></span>` : "";
      return done.join("") + bud;
    })
    .join("");
  const aria = lanes.map((l) => `${l.name}: ${l.story.jumps.length ? ctx.t("skiftet {d}", { d: l.story.jumps.map((j) => fmtD(ctx, j)).join(", ") }) : ctx.t("ikke skiftet det sidste halve år")}${l.story.empty ? ", " + ctx.t("Hverdagsros bud: tomt omkring {d}", { d: fmtD(ctx, l.story.empty) }) : ""}`).join(". ");
  return `<div class="rtg-year" role="img" aria-label="${esc(ctx.t("Året rundt") + ". " + aria)}">
    <div class="rtg-yh"><span>${esc(ctx.t("Året rundt"))}</span></div>
    <div class="rtg-yb"><div class="rtg-yl">${lanes.map((l, i) => `<span style="top:${i * 16}px">${esc(l.short)}</span>`).join("")}</div>
      <div class="rtg-yt" style="height:${lanes.length * 16}px">${months.map((m) => `<span class="rtg-grid" style="left:${X(+m)}"></span>`).join("")}${lanes.map((l, i) => `<span class="rtg-lane" style="top:${7 + i * 16}px"></span>`).join("")}<span class="rtg-ynow" style="left:${X(now)}"><em>${esc(ctx.t("i dag"))}</em></span>${marks}</div></div>
    <div class="rtg-ym"><span></span><div>${months.map((m) => `<span style="left:${X(+m)}" class="${m.getMonth() === cur ? "cur" : ""}">${esc(ctx.fmt.date(m, { month: "short" }).replace(".", ""))}</span>`).join("")}</div></div>
    <div class="rtg-leg"><span><i class="done"></i>${esc(ctx.t("Skiftet"))}</span><span><i class="bud"></i>${esc(ctx.t("Hverdagsros bud"))}</span></div>
  </div>`;
}

const UI = {}; // room id → { fine: open }
function body(ctx, room) {
  const t = ctx.t, now = Date.now();
  const sn = snoozes(ctx, room);
  const items = K.careItems(ctx, room);
  const due = items.filter((i) => !(sn[i.id] && +new Date(sn[i.id]) > now));
  const later = items.filter((i) => sn[i.id] && +new Date(sn[i.id]) > now);
  const bats = K.roomBatteries(ctx, room);
  const lowIds = new Set(items.filter((i) => i.kind === "battery").map((i) => i.entity));
  const ok = bats.filter((b) => !lowIds.has(b.id));
  const st = (UI[room.id] ||= { fine: false });
  const chip = due.length === 1 ? t("Én ting snart") : due.length ? t("{n} ting snart", { n: due.length }) : later.length ? t("{n} udsat", { n: later.length }) : t("Alt passet");
  const batFill = (v, low) => `<span class="rtg-mini" aria-hidden="true"><span style="width:${Math.max(6, v ?? 50)}%;background:${low ? "#C2410C" : "#2FB57A"}"></span></span>`;
  const fine = [
    ...ok.map((b) => `<div class="rtg-fr">${batFill(b.level, false)}<span class="rtg-ft"><b>${esc(b.device || b.name)}</b><small>${esc(b.level != null ? t("Batteri {v} %", { v: Math.round(b.level) }) : t("Batteri ok"))}</small></span><button class="rtg-b sm" data-act="rtg-more" data-id="${esc(b.id)}">${esc(t("Åbn"))}</button></div>`),
    ...later.map((i) => `<div class="rtg-fr">${svg("timer", "ic rtg-wait")}<span class="rtg-ft"><b>${esc(devName(ctx, i.entity) || ctx.name(i.entity))}</b><small>${esc(t("Udsat til {d}", { d: fmtD(ctx, new Date(sn[i.id])) }))}</small></span><button class="rtg-b sm" data-act="rtg-unsnooze" data-room="${esc(room.id)}" data-id="${esc(i.id)}" aria-label="${esc(t("Fortryd udsættelsen"))}">${esc(t("Fortryd"))}</button></div>`),
  ];
  const names = [...new Set(ok.map((b) => b.device || b.name))];
  const fineTitle = due.length ? t("Alt andet er fint") : later.length ? t("Intet haster lige nu") : t("Alt er fint");
  const fineSub = later.length ? t("{n} ting · {k} udsat", { n: fine.length, k: later.length }) : names.length ? names.slice(0, 4).join(" · ") : t("Intet andet at passe i rummet");
  const dots = [...ok.map(() => "#2FB57A"), ...later.map(() => "#C2410C")].slice(0, 8);
  // Året rundt: the batteries with a history, the due ones first.
  const cols = ["#C2410C", "#8C7356", "#1C7A4F"];
  const lanes = [...items.filter((i) => i.kind === "battery").map((i) => ({ id: i.entity, level: i.value })), ...ok.filter((b) => b.level != null).map((b) => ({ id: b.id, level: b.level }))]
    .slice(0, 6)
    .map((b) => ({ ...b, story: batteryStory(K.stats(ctx, b.id, 180) || [], b.level) }))
    .filter((b) => b.story && b.story.seg.length > 4)
    .slice(0, 3)
    .map((b, i) => ({ ...b, col: cols[i], name: devName(ctx, b.id) || ctx.name(b.id), short: devName(ctx, b.id) || ctx.name(b.id) }));
  return `${sheetHead(ctx, t("Ting i {room}", { room: room.name }), t("Vedligehold"), `<span class="rtg-chip${due.length || later.length ? " warn" : ""}" aria-live="polite">${esc(chip)}</span>`)}
  <div class="rtg">
    ${due.length ? `<div class="rtg-dues">${due.map((it, i) => dueCard(ctx, room, it, i)).join("")}</div>` : ""}
    <div class="rtg-fine">
      <button class="rtg-fb" data-act="rtg-fine" data-room="${esc(room.id)}" aria-expanded="${st.fine}" ${fine.length ? "" : "disabled"}>
        <span class="rtg-ok" aria-hidden="true">${svg("check")}</span><span class="rtg-ft"><b>${esc(fineTitle)}</b><small>${esc(fineSub)}</small></span>
        <span class="rtg-dots" aria-hidden="true">${dots.map((c) => `<span style="background:${c}"></span>`).join("")}</span>${fine.length ? `<span class="rtg-chev${st.fine ? " up" : ""}">${svg("down")}</span>` : ""}
      </button>
      ${st.fine && fine.length ? `<div class="rtg-fl">${fine.join("")}</div>` : ""}
    </div>
    ${lanes.length ? year(ctx, lanes) : ""}
  </div>`;
}

const open_ = {}; // room id → the open sheet
/* open(ctx, room): opens the sheet (ctx.sheet(html, { cls: "r5-sheet" })); null while there is nothing to show. */
export function open(ctx, room) {
  const r = roomOf(ctx, room);
  if (!r) return null;
  const s = liveSheet(ctx, "r5-ting", () => body(ctx, r), "rtg-sheet");
  open_[r.id] = s;
  return s;
}
const refresh = (id) => open_[id]?.refresh?.();

const acts = {
  "rtg-more": (el, ev, ctx) => moreInfo(ctx, el.dataset.id),
  "rtg-fine": (el, ev, ctx) => {
    const st = (UI[el.dataset.room] ||= { fine: false });
    st.fine = !st.fine;
    refresh(el.dataset.room);
  },
  "rtg-snooze": async (el, ev, ctx) => {
    const r = roomOf(ctx, el.dataset.room), id = el.dataset.id;
    if (!r) return;
    const until = new Date(Date.now() + 7 * DAY).toISOString();
    el.closest(".rtg-due")?.classList.add("leave");
    await savePrefs(ctx, r, (p) => ({ ...p, care: { ...Object.fromEntries(Object.entries(p.care || {}).filter(([, v]) => +new Date(v) > Date.now())), [id]: until } }));
    setTimeout(() => refresh(r.id), 450);
  },
  "rtg-unsnooze": async (el, ev, ctx) => {
    const r = roomOf(ctx, el.dataset.room), id = el.dataset.id;
    if (!r) return;
    await savePrefs(ctx, r, (p) => {
      const care = { ...(p.care || {}) };
      delete care[id];
      const next = { ...p, care };
      if (!Object.keys(care).length) delete next.care;
      return next;
    });
    refresh(r.id);
  },
};

const css = `
.rtg-sheet .r5-sh-h { align-items: center; }
.rtg-chip { flex: none; height: 28px; padding: 0 11px; border-radius: 14px; font-size: 12px; line-height: 28px; font-weight: 800; white-space: nowrap; background: color-mix(in srgb, #2FB57A 16%, var(--surface)); color: var(--good); }
.rtg-chip.warn { background: color-mix(in srgb, #E58A0C 16%, var(--surface)); color: var(--warn); }
.rtg { margin-top: 14px; display: flex; flex-direction: column; gap: 12px; color: var(--ink); --rtg-amber: #C2410C; }
@media (prefers-color-scheme: dark) { :host(:not([data-theme="light"])) .rtg { --rtg-amber: #FDBA74; } }
:host([data-theme="dark"]) .rtg { --rtg-amber: #FDBA74; }
.rtg-dues { display: flex; flex-direction: column; gap: 10px; }
.rtg-due { border-radius: 20px; background: var(--surface); box-shadow: var(--r5-card-shadow); padding: 12px; display: flex; flex-direction: column; gap: 10px; overflow: hidden; animation: rtgin .45s cubic-bezier(.2,.9,.3,1) both; animation-delay: var(--d, 0s); }
.rtg-due.alarm { box-shadow: inset 0 0 0 2px var(--bad), var(--r5-card-shadow); }
.rtg-due.leave { animation: rtgleave .55s ease-in-out 1 both; }
.rtg-head { width: 100%; min-height: 64px; border: 0; border-radius: 14px; background: none; padding: 0; display: flex; align-items: center; gap: 10px; text-align: left; color: inherit; font: inherit; cursor: pointer; }
.rtg-head:focus-visible, .rtg-b:focus-visible, .rtg-fb:focus-visible { outline: 2px solid var(--violet); outline-offset: 2px; }
.rtg-gauge { position: relative; display: block; width: 48px; height: 64px; flex: none; }
.rtg-gauge.bat .rtg-cap { position: absolute; left: 18px; top: 2px; width: 12px; height: 6px; border-radius: 2px 2px 0 0; background: var(--ink); opacity: .8; }
.rtg-gauge.bat .rtg-body { position: absolute; left: 9px; top: 8px; width: 30px; height: 55px; box-sizing: border-box; border: 2.5px solid var(--ink); border-radius: 7px; overflow: hidden; background: var(--surface); opacity: .95; }
.rtg-grow { position: absolute; left: 2px; right: 2px; top: 2px; bottom: 2px; display: block; animation: rtggrow 1.1s cubic-bezier(.3,.7,.3,1) .15s 1 both; transform-origin: bottom; }
.rtg-fill { position: absolute; left: 0; right: 0; bottom: 0; display: block; border-radius: 3px; background: #C2410C; }
.rtg-fill.empty { animation: rtgblink 1.3s ease-in-out 1.4s 3; }
.rtg-gauge.rtg-gic { display: grid; place-items: center; border-radius: 16px; background: var(--surface-2); color: var(--warn); }
.rtg-gauge.rtg-gic.alarm { background: color-mix(in srgb, #D9473B 16%, var(--surface)); color: var(--bad); animation: rtgal 1.2s ease-in-out 3; }
.rtg-gauge.rtg-gic .ic { width: 28px; height: 28px; }
.rtg-t { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.rtg-k { font-size: 11.5px; line-height: 16px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rtg-t b { font-size: 15px; line-height: 20px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rtg-sub { font-size: 12.5px; line-height: 16px; font-weight: 700; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rtg-sub.warn { color: var(--rtg-amber); } .rtg-sub.bad { color: var(--bad); }
.rtg-num { width: 52px; flex: none; display: flex; flex-direction: column; align-items: flex-end; }
.rtg-num small:first-child { font-size: 11px; line-height: 14px; font-weight: 800; color: var(--violet); }
.rtg-num b { font-family: var(--font-display); font-size: 28px; line-height: 30px; font-weight: 800; }
.rtg-num small:last-child { font-size: 11px; line-height: 14px; font-weight: 700; color: var(--muted); }
.rtg-curve { display: flex; align-items: center; gap: 8px; height: 20px; font-size: 11.5px; line-height: 16px; font-weight: 700; color: var(--muted); white-space: nowrap; }
.rtg-curve > span:first-child { width: 48px; flex: none; } .rtg-curve > span:last-child { width: 58px; flex: none; text-align: right; }
.rtg-cv { display: block; flex: 1; min-width: 0; height: 20px; } .rtg-cv svg { display: block; width: 100%; height: 20px; overflow: visible; }
.rtg-area { fill: color-mix(in srgb, #C2410C 16%, var(--surface)); }
.rtg-line { fill: none; stroke: #C2410C; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.rtg-proj { stroke: #C2410C; stroke-width: 2; stroke-dasharray: 4 3; }
.rtg-nowl { stroke: var(--ink); stroke-width: 2; }
.rtg-acts { display: flex; gap: 6px; }
.rtg-b { height: 44px; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); font: 800 13px var(--font-body); display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 0 12px; cursor: pointer; transition: transform .18s ease-out; }
.rtg-b:active { transform: scale(.97); }
.rtg-b.main { flex: 1; min-width: 0; justify-content: space-between; border: 1.5px dashed color-mix(in srgb, var(--violet) 60%, transparent); background: var(--surface); color: var(--violet); }
.rtg-b-t { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rtg-b.rtg-icb { width: 44px; padding: 0; flex: none; box-shadow: inset 0 0 0 1px var(--line); background: var(--surface); }
.rtg-b .ic { width: 18px; height: 18px; }
.rtg-b.sm { min-width: 64px; flex: none; background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); font-size: 12.5px; }
.rtg-fine { border-radius: 20px; background: color-mix(in srgb, #2FB57A 12%, var(--surface)); overflow: hidden; }
.rtg-fb { width: 100%; min-height: 56px; border: 0; background: none; padding: 8px 14px; display: flex; align-items: center; gap: 10px; text-align: left; color: inherit; font: inherit; cursor: pointer; }
.rtg-fb:disabled { cursor: default; }
.rtg-ok { width: 28px; height: 28px; flex: none; border-radius: 14px; background: #2FB57A; color: #fff; display: grid; place-items: center; animation: rtgpop .6s cubic-bezier(.2,.9,.3,1) .2s 1 both; }
.rtg-ok .ic { width: 16px; height: 16px; stroke-width: 3; }
.rtg-ft { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.rtg-ft b { font-size: 14px; line-height: 18px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rtg-ft small { font-size: 12px; line-height: 16px; font-weight: 600; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rtg-dots { display: flex; gap: 3px; flex: none; } .rtg-dots span { width: 6px; height: 6px; border-radius: 3px; }
.rtg-chev { display: grid; color: var(--muted); transition: transform .3s ease-in-out; } .rtg-chev .ic { width: 18px; height: 18px; stroke-width: 2.4; } .rtg-chev.up { transform: rotate(180deg); }
.rtg-fl { padding: 0 14px 6px; display: flex; flex-direction: column; animation: rtgin .3s ease-out both; }
.rtg-fr { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 4px 0; border-top: 1px solid color-mix(in srgb, #2FB57A 22%, var(--surface)); }
.rtg-mini { position: relative; display: block; width: 24px; height: 13px; flex: none; box-sizing: border-box; border: 2px solid var(--muted); border-radius: 4px; padding: 1.5px; margin: 0 2px; }
.rtg-mini span { display: block; height: 100%; border-radius: 1.5px; }
.rtg-wait { width: 22px; height: 22px; color: var(--rtg-amber); flex: none; margin: 0 3px; }
.rtg-year { border-top: 1px solid var(--line); padding-top: 12px; display: flex; flex-direction: column; gap: 8px; }
.rtg-yh span { font-size: 11.5px; line-height: 16px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; color: var(--muted); }
.rtg-yb, .rtg-ym { display: flex; }
.rtg-yl, .rtg-ym > span { position: relative; width: 84px; flex: none; }
.rtg-yl span { position: absolute; left: 0; width: 80px; font-size: 11px; line-height: 16px; font-weight: 700; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rtg-yt, .rtg-ym > div { position: relative; flex: 1; min-width: 0; }
.rtg-ym > div { height: 14px; }
.rtg-grid { position: absolute; top: 0; bottom: 0; width: 1px; background: var(--surface-2); }
.rtg-lane { position: absolute; left: 0; right: 0; height: 2px; border-radius: 1px; background: var(--line); }
.rtg-ynow { position: absolute; top: -18px; bottom: -2px; width: 2px; margin-left: -1px; border-radius: 1px; background: var(--ink); }
.rtg-ynow em { position: absolute; top: 0; left: 50%; transform: translateX(-50%); font-style: normal; font-size: 11px; line-height: 14px; font-weight: 800; white-space: nowrap; background: var(--r5-page); padding: 0 4px; }
.rtg-yb { margin-top: 18px; }
.rtg-mk { position: absolute; width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 50%; box-sizing: border-box; }
.rtg-mk.done { background: var(--c); box-shadow: 0 0 0 2px var(--r5-page); }
.rtg-mk.bud { background: var(--surface); border: 2px dashed var(--c); animation: rtgpop .6s cubic-bezier(.2,.9,.3,1) .4s 1 both; }
.rtg-ym > div > span { position: absolute; top: 0; font-size: 11px; line-height: 14px; font-weight: 700; color: var(--muted); transform: translateX(-2px); }
.rtg-ym > div > span.cur { color: var(--ink); }
.rtg-leg { display: flex; align-items: center; gap: 14px; font-size: 11.5px; line-height: 16px; font-weight: 700; color: var(--muted); }
.rtg-leg span { display: flex; align-items: center; gap: 5px; } .rtg-leg i { width: 10px; height: 10px; border-radius: 5px; box-sizing: border-box; }
.rtg-leg i.done { background: var(--muted); } .rtg-leg i.bud { border: 2px dashed var(--muted); }
@keyframes rtgin { from { opacity: 0; transform: translateY(-4px); } }
@keyframes rtgleave { from { max-height: 220px; opacity: 1; } to { max-height: 0; opacity: 0; padding-top: 0; padding-bottom: 0; margin-top: -10px; } }
@keyframes rtggrow { from { transform: scaleY(0); } }
@keyframes rtgpop { from { transform: scale(0); } }
@keyframes rtgblink { 50% { opacity: .25; } }
@keyframes rtgal { 50% { transform: scale(1.08); } }
@media (prefers-reduced-motion: reduce) { .rtg-due, .rtg-grow, .rtg-ok, .rtg-fl, .rtg-mk, .rtg-fill, .rtg-gauge { animation: none !important; } .rtg-b, .rtg-chev { transition: none; } }
`;

const en = {
  "Udsæt en uge, til {d}": "Put off for a week, until {d}",
  uger: "weeks",
  dage: "days",
  "batteri {v} procent": "battery {v} percent",
  "batteriet er lavt": "the battery is low",
  "Hverdagsros bud: tomt omkring {d}": "Hverdagsro's estimate: empty around {d}",
  "Batteri {v} %": "Battery {v} %",
  "Batteriet er lavt": "The battery is low",
  "Skift nu": "Change now",
  "Skift snart": "Change soon",
  bud: "est.",
  "Åbn i Home Assistant": "Open in Home Assistant",
  "Svarer ikke": "Not responding",
  "Filteret skal renses": "The filter needs cleaning",
  Alarm: "Alarm",
  "Siden {d}": "Since {d}",
  "Tjek det nu": "Check it now",
  "Åbn apparatet": "Open the appliance",
  "skiftet {d}": "changed {d}",
  "ikke skiftet det sidste halve år": "not changed in the last six months",
  "Året rundt": "The year round",
  "i dag": "today",
  Skiftet: "Changed",
  "Hverdagsros bud": "Hverdagsro's estimate",
  "{n} ting snart": "{n} things soon",
  "Én ting snart": "One thing soon",
  "{n} udsat": "{n} put off",
  "Alt passet": "All looked after",
  "Batteri ok": "Battery ok",
  Åbn: "Open",
  "Udsat til {d}": "Put off until {d}",
  "Fortryd udsættelsen": "Undo putting it off",
  Fortryd: "Undo",
  "Alt andet er fint": "Everything else is fine",
  "Intet haster lige nu": "Nothing is urgent right now",
  "Alt er fint": "All is fine",
  "{n} ting · {k} udsat": "{n} things · {k} put off",
  "Intet andet at passe i rummet": "Nothing else to look after in the room",
  "Ting i {room}": "Things in {room}",
  Vedligehold: "Upkeep",
};

export default { id: "r5-ting", views: {}, acts, inputs: {}, css, en };
