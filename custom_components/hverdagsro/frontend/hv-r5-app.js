/* Hverdagsro – Rum, the Apparater layer (0.32.0; the prototype V5App with `rum`): only the room's own appliances
   (appliancesInRoom), drawn big and alive. A robot (vacuum, mower) – or every appliance when the room has two or
   fewer – gets a living card: its scene from the board, what it says, and its main controls; the rest are large tiles.
   A quiet "Alle husets apparater" link leads to the house overview. Tap → the appliance's board (open key app:<id>).
   The contract is in hv-room5.js. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import * as AP from "./hv-appliances.js";
import * as Board from "./hv-appboard.js";
import { roomsFor } from "./hv-roomba.js";
import { own } from "./hv-text.js";

/* The layer's icon in the room's top: hidden while the room has no appliances. */
export const LAYER = {
  key: "app",
  name: "Apparater",
  icon: "plug",
  colorVar: "--ly-app",
  has: (ctx, room) => {
    try {
      return AP.appliancesInRoom(ctx, room).length > 0;
    } catch (e) {
      return false;
    }
  },
};

const roomName = (room) => (room && typeof room === "object" ? room.name : "") || "";

/* The robot vacuum in its room, as the prototype draws it (V5App with rum): the room's wall and floor, the window
   (day or evening sky), the base, and the robot big in front of it – it backs out, cleans in calm lanes, reverses into
   its base. When it doesn't answer it rests in its base, calm: the colours muted, its lights grey, "Svarer ikke". */
function robotScene(ctx, a, m) {
  const vs = m.offline ? "off" : m.mode === "run" ? "run" : m.mode === "back" ? "home" : m.mode === "paused" ? "pause" : m.mode === "idle" ? "idle" : "dock";
  const id = "v5r" + String(a.id).replace(/[^a-z0-9]/gi, "");
  const h = new Date().getHours(), day = h >= 8 && h < 16, dusk = !day && h >= 7 && h < 18;
  const sky = day ? ["#BFE1F7", "#E8F4FC"] : dusk ? ["#F6B98A", "#7C6FB3"] : ["#18204A", "#34437E"];
  const led = vs === "dock" ? "#3CCB83" : vs === "pause" ? "#F2B01E" : vs === "off" ? "#6E6A7E" : "#7FD1FF";
  const botCls = "v5a-bot" + (vs === "run" || vs === "pause" ? " v5a-run" : vs === "home" ? " v5a-home" : vs === "idle" ? " v5a-idle" : "") + (vs === "pause" ? " v5a-paused" : "");
  const lamp = !day && vs !== "off" ? `<ellipse cx="120" cy="150" rx="120" ry="34" fill="url(#${id}-pool)"/>` : "";
  const sun = day ? `<circle cx="186" cy="34" r="8" fill="#FFE7A3"/>` : `<circle cx="186" cy="32" r="5" fill="#F6E7B8" opacity=".9"/>`;
  const svgHtml = `<svg class="v5r-svg" viewBox="0 0 330 190" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${id}-wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F5EDE2"/><stop offset="1" stop-color="#EBDDCB"/></linearGradient><linearGradient id="${id}-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D9BC95"/><stop offset="1" stop-color="#C9A579"/></linearGradient><linearGradient id="${id}-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient><radialGradient id="${id}-pool" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFD9A0" stop-opacity=".55"/><stop offset="1" stop-color="#FFD9A0" stop-opacity="0"/></radialGradient></defs>
<rect x="0" y="0" width="330" height="114" fill="url(#${id}-wall)"/><rect x="0" y="114" width="330" height="76" fill="url(#${id}-floor)"/><path d="M0 130H330M0 150H330M0 174H330M58 114V130M176 114V130M292 114V130M18 130V150M128 130V150M236 130V150M84 150V174M206 150V174M316 150V174M36 174V190M156 174V190M272 174V190" stroke="#BF9B70" stroke-width="1" opacity=".55"/><rect x="0" y="110" width="330" height="5" fill="#E2D3BE"/>
<rect x="120" y="14" width="86" height="78" rx="3" fill="#F8F4EC"/><rect x="124" y="18" width="78" height="70" rx="2" fill="url(#${id}-sky)"/>${sun}<path d="M163 18V88M124 53H202" stroke="#F8F4EC" stroke-width="2.4"/>${lamp}
<g transform="translate(300 140) scale(1.2) translate(-300 -140)"><path d="M226 146L232 126H292L298 146Z" fill="#23212A"/><rect x="236" y="34" width="52" height="96" rx="12" fill="#2A2731"/><rect x="236" y="34" width="52" height="22" rx="12" fill="#34313D"/><path d="M242 62H282" stroke="#3E3B48" stroke-width="2" stroke-linecap="round"/><circle class="${vs === "dock" ? "v5a-breathe" : ""}" cx="262" cy="45" r="2.6" fill="${vs === "dock" ? "#3CCB83" : "#5C5970"}"/>
<g class="${botCls}"><ellipse cx="262" cy="161" rx="48" ry="7" fill="#1B1730" opacity=".2"/><path d="M218 140V150A44 12 0 0 0 306 150V140Z" fill="#23212A"/><path d="M219 147A44 12 0 0 0 305 147" fill="none" stroke="#4A4756" stroke-width="2"/><ellipse cx="262" cy="140" rx="44" ry="12" fill="#3A3745"/><ellipse cx="262" cy="139" rx="27" ry="7" fill="#4A4E57"/><ellipse cx="262" cy="139" rx="27" ry="7" fill="none" stroke="#5C6070" stroke-width="1"/><ellipse class="${vs === "dock" ? "v5a-hello" : ""}" cx="262" cy="139" rx="6" ry="2" fill="${led}"/><rect x="252" y="128.5" width="20" height="3" rx="1.5" fill="#2B2838"/><g transform="translate(232 156) scale(1 .32)"><g class="v5a-brush${vs === "run" || vs === "home" ? " v5a-brushing" : ""}"><path d="M0 0L9 3M0 0L-6 7M0 0L-3 -9" stroke="#C9CFE0" stroke-width="2.2" stroke-linecap="round"/></g></g></g></g>${vs === "off" ? `<rect x="0" y="0" width="330" height="190" fill="#2B2650" opacity=".16"/>` : ""}</svg>`;
  const DOT = { dock: "#2FB57A", run: "#1F64B8", home: "#1F64B8", pause: "#F59E0B", idle: "#8C87A3", off: "#D98A12" };
  const bat = m.battery != null && !m.offline ? Math.max(0, Math.min(100, Math.round(m.battery))) : null;
  const batPill = bat != null ? `<span class="v5r-pill v5r-bat${bat <= 20 ? " low" : ""}"><svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true"><rect x=".75" y=".75" width="18" height="10.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="19.5" y="4" width="2" height="4" rx="1" fill="currentColor"/><rect x="2.5" y="2.5" width="${((15 * bat) / 100).toFixed(1)}" height="7" rx="1.2" fill="currentColor" opacity=".85"/></svg>${bat} %</span>` : "";
  return `<span class="v5r v5r-${vs}">${svgHtml}<span class="v5r-pill"><i style="background:${DOT[vs]}"></i>${esc(Board.pillText(ctx, a, m))}</span>${batPill}</span>`;
}

function livingCard(ctx, a, m, w) {
  const nm = a.name || ctx.name(a.entity);
  const model = AP.modelOf(ctx, a.entity);
  const btns = Board.primaryButtons(ctx, a, m);
  const robot = a.kind === "vacuum" && m.dom === "vacuum";
  const facts = ["vacuum", "mower"].includes(a.kind) ? Board.robotFacts(ctx, a, m) : [];
  const factsHtml = facts.length ? `<div class="v5a-facts" style="grid-template-columns:repeat(${Math.max(2, facts.length)},minmax(0,1fr))">${facts.map((f) => `<div class="v5a-f" role="group" aria-label="${esc(`${f.k}: ${f.v}${f.sub ? ", " + f.sub : ""}`)}"><span aria-hidden="true">${esc(f.k)}</span><b aria-hidden="true">${esc(f.v)}</b>${f.sub ? `<small aria-hidden="true">${esc(f.sub)}</small>` : ""}</div>`).join("")}</div>` : "";
  // Not answering: one calm line instead of a grey card (when it was last seen, and what usually helps).
  const hint = m.offline
    ? `<div class="v5a-hint" role="status"><span class="v5a-hi">${svg("wifi")}</span><span><b>${esc(Board.seenText(ctx, m.seen).replace(/^./, (c) => c.toUpperCase()))}</b><small>${esc(ctx.t("Tjek at den har strøm og wifi – den melder sig selv, når den er tilbage."))}</small></span></div>`
    : "";
  const sub = m.offline ? model || w.sub : [model, w.extra].filter(Boolean).join(" · ") || w.sub;
  const scene = robot ? robotScene(ctx, a, m) : Board.heroHtml(ctx, a, m, { card: true });
  return `<div class="v5a-live${m.offline ? " v5a-offline" : ""}" data-appl="${esc(a.id)}" style="--acc:${Board.ACCENT[a.kind] || Board.ACCENT.other}"><button class="v5a-open" data-act="r5-open" data-k="app:${esc(a.id)}" aria-label="${esc(ctx.t("Åbn {what}", { what: `${nm}: ${w.sub}` }))}">${scene}<span class="v5a-lh"><span><b>${esc(nm)}</b><small>${esc(sub)}</small></span><span class="v5a-chev">${svg("go")}</span></span></button>${factsHtml}${hint}${Board.buttonsHtml(ctx, btns, { offline: m.offline, cls: "v5a-ctl" })}</div>`;
}
function tile(ctx, a, m, w, full) {
  const nm = a.name || ctx.name(a.entity);
  const alert = w.tone === "alert";
  return `<button class="v5a-t t-${w.tone}${full || alert ? " full" : ""}${alert ? " v5a-row" : ""}" data-act="r5-open" data-k="app:${esc(a.id)}" aria-label="${esc(ctx.t("Åbn {what}", { what: `${nm}: ${w.sub}${w.extra ? ", " + w.extra : ""}` }))}"><span class="v5a-box${m.offline ? " dim" : ""}">${AP.apArt(a.kind, { run: w.tone === "run", temp: m.temp, door: m.door, battery: m.battery, key: m.st.key, warn: m.x.filter, light: m.lightOn, cool: /cool/.test(String(m.cs?.attributes?.hvac_action || "")) })}${
    w.tone === "plan" ? `<span class="v5a-moon">${svg("moon")}</span>` : ""
  }</span><span class="v5a-tt"><b>${esc(nm)}</b><span class="v5a-sub">${esc(w.sub)}</span>${w.extra && (full || alert) ? `<small>${esc(w.extra)}</small>` : ""}${
    w.pct != null && w.tone === "run" ? `<span class="v5a-pb"><i style="width:${Math.max(2, w.pct)}%"></i></span>` : ""
  }</span>${alert ? `<span class="v5a-chev">${svg("go")}</span>` : ""}</button>`;
}

/* layer(ctx, room, { layout: "narrow" | "wide", open: (key, arg) => void }) → { html, after?(rootEl) } */
export function layer(ctx, room, opts = {}) {
  let list = [];
  try {
    list = AP.appliancesInRoom(ctx, room);
  } catch (e) {
    list = [];
  }
  const wide = opts.layout === "wide";
  const rn = roomName(room);
  const rows = list.map((a) => {
    const m = Board.boardModel(ctx, a, { watch: false });
    return { a, m, w: Board.summary(ctx, a, m) };
  });
  const all = (ctx.data?.appliances || []).filter((a) => a && a.entity && !a.hidden);
  let running = 0;
  for (const a of all) if (AP.status(ctx, a).key === "run") running++;
  const few = rows.length <= 2;
  const living = rows.filter((r) => few || ["vacuum", "mower"].includes(r.a.kind));
  const rest = rows.filter((r) => !living.includes(r));
  const order = { alert: 0, run: 1, plan: 2, idle: 3 };
  rest.sort((p, q) => order[p.w.tone] - order[q.w.tone]);
  const eye = `<div class="v5a-eye"><span>${esc(rn ? ctx.t("I {room}", { room: rn.toLowerCase() }) : ctx.t("Apparater"))}</span><span>${esc(rows.length === 1 ? ctx.t("1 apparat") : ctx.t("{n} apparater", { n: rows.length }))}</span></div>`;
  const body = rows.length
    ? `${living.length ? `<div class="v5a-lives${wide && living.length > 1 ? " two" : ""}">${living.map((r) => livingCard(ctx, r.a, r.m, r.w)).join("")}</div>` : ""}${
        rest.length ? `<div class="v5a-grid${wide ? " wide" : ""}">${rest.map((r) => tile(ctx, r.a, r.m, r.w, rest.length === 1)).join("")}</div>` : ""
      }`
    : `<div class="v5a-none">${esc(rn ? ctx.t("Ingen apparater i {room}", { room: rn.toLowerCase() }) : ctx.t("Ingen apparater her"))}</div>`;
  const link = all.length
    ? `<div class="v5a-allw"><button class="v5a-all" data-act="r5-open" data-k="apparater" aria-label="${esc(ctx.t("Alle husets apparater: {n} kører. Åbn", { n: running }))}">${esc(ctx.t("Alle husets apparater"))}<span>· ${esc(ctx.t("{n} kører", { n: running }))}</span>${svg("go")}</button></div>`
    : "";
  // A robot vacuum that knows this room (0.64.0): one tap sends it here, wherever it stands.
  const vac = ctx.isParent
    ? roomsFor(ctx, room.id)
        .map((v) => `<button class="v5a-vac" data-act="rb-clean" data-e="${esc(v.entity)}" data-room="${esc(room.id)}"><span class="v5a-vi">${svg("play")}</span><span><b>${esc(ctx.t("Støvsug {room}", { room: rn || ctx.t("rummet") }))}</b><small>${esc(ctx.name(v.entity))}</small></span></button>`)
        .join("")
    : "";
  return { html: `<div class="v5a${wide ? " wide" : ""}">${eye}${vac}${body}${link}</div>` };
}

const css = `
.v5a { display: flex; flex-direction: column; gap: 10px; color: var(--ink); min-width: 0; }
/* On the phone the layer keeps the page's 16 px edges, as Lys, Lyd and Tryghed (the wide column has its own). */
.r5:not(.wide) .v5a { padding: 0 16px; box-sizing: border-box; }
.v5a-eye { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 11.5px; font-weight: 800; letter-spacing: .09em; line-height: 16px; text-transform: uppercase; color: var(--muted); }
.v5a-eye span:last-child { font-size: 12px; font-weight: 700; letter-spacing: 0; text-transform: none; white-space: nowrap; }
.v5a-vac { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 8px 14px 8px 8px; border: 0; border-radius: 18px; background: var(--surface); box-shadow: var(--r5-card-shadow); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.v5a-vac > span:last-child { display: flex; flex-direction: column; min-width: 0; } .v5a-vac b { font-size: 15px; } .v5a-vac small { font-size: 12.5px; color: var(--muted); }
.v5a-vi { width: 40px; height: 40px; flex: none; border-radius: 14px; display: grid; place-items: center; background: #1F65B8; color: #fff; } .v5a-vi .ic { width: 18px; height: 18px; }
.v5a-lives { display: grid; gap: 10px; } .v5a-lives.two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.v5a-live { background: var(--surface); border-radius: 24px; padding: 12px 12px 14px; box-shadow: var(--r5-card-shadow); display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.v5a-open { display: block; width: 100%; border: 0; padding: 0; background: transparent; color: inherit; text-align: left; border-radius: 18px; cursor: pointer; font: inherit; transition: transform .18s ease-out; }
.v5a-open:active { transform: scale(.98); } .v5a-open:focus-visible { outline: 3px solid var(--violet); outline-offset: 2px; }
.v5a-lh { display: flex; align-items: center; gap: 10px; padding: 12px 4px 0; }
.v5a-lh > span:first-child { flex: 1; min-width: 0; } .v5a-lh b { display: block; font: 800 22px/26px var(--font-display); }
.v5a-lh small { display: block; font-size: 12.5px; font-weight: 600; line-height: 17px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5a-chev { width: 36px; height: 36px; flex: none; border-radius: 18px; background: var(--surface-2); display: grid; place-items: center; color: var(--muted); } .v5a-chev .ic { width: 18px; height: 18px; }
.v5a-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.v5a-f { min-width: 0; border-radius: 16px; background: var(--surface-2); padding: 10px 10px 9px; display: flex; flex-direction: column; gap: 2px; }
.v5a-f span { font-size: 11px; font-weight: 800; letter-spacing: .08em; line-height: 14px; text-transform: uppercase; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5a-f b { font: 800 21px/26px var(--font-display); white-space: nowrap; } .v5a-f small { font-size: 12px; font-weight: 700; line-height: 16px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5a-ctl .apb-b { height: 52px; border-radius: 16px; font-size: 14px; }
/* The robot in its room (V5App's living vacuum card). */
.v5r { position: relative; display: block; border-radius: 18px; overflow: hidden; background: #EFE4D5; aspect-ratio: 330 / 190; }
.v5r-svg { display: block; width: 100%; height: 100%; }
.v5r-off .v5r-svg { filter: saturate(.55); }
.v5r-pill { position: absolute; left: 10px; top: 10px; height: 28px; padding: 0 11px 0 9px; border-radius: 14px; background: rgba(255,255,255,.88); box-shadow: 0 4px 14px -8px rgba(27,23,48,.5); display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 800; color: #1B1730; white-space: nowrap; }
.v5r-pill i { width: 8px; height: 8px; border-radius: 4px; flex: none; }
.v5r-bat { top: 44px; padding: 0 10px; color: #1C7A4F; } .v5r-bat.low { color: #A3460F; }
.v5a-bot { transform-box: view-box; transform-origin: 262px 144px; }
.v5a-run { animation: v5a-out 1.8s cubic-bezier(.45,0,.55,1) both, v5a-lanes 16s cubic-bezier(.45,0,.55,1) 1.8s infinite; }
@keyframes v5a-out { from { transform: translate(0,0) scale(1); } to { transform: translate(-50px,5px) scale(1.02); } }
@keyframes v5a-lanes { 0% { transform: translate(-50px,5px) scale(1.02); } 20%, 26% { transform: translate(-150px,2px) scale(1); } 45%, 51% { transform: translate(-64px,11px) scale(1.04); } 70%, 76% { transform: translate(-140px,14px) scale(1.06); } 94%, 100% { transform: translate(-50px,5px) scale(1.02); } }
.v5a-home { animation: v5a-home 4.6s cubic-bezier(.45,0,.55,1) both; }
@keyframes v5a-home { from { transform: translate(-100px,8px) scale(1.03); } 78% { transform: translate(-36px,3px) scale(1.01); } to { transform: translate(0,0) scale(1); } }
.v5a-idle { transform: translate(-100px,8px) scale(1.03); }
.v5a-paused, .v5a-paused .v5a-brushing { animation-play-state: paused; }
.v5a-brush { transform-box: view-box; transform-origin: 0 0; } .v5a-brushing { animation: v5a-rot 1.4s linear infinite; }
@keyframes v5a-rot { to { transform: rotate(360deg); } }
.v5a-hello { animation: v5a-hello 2.4s ease-in-out 2 both; } .v5a-breathe { animation: v5a-hello 3.2s ease-in-out infinite; }
@keyframes v5a-hello { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
.v5a-hint { display: flex; align-items: center; gap: 10px; padding: 0 2px 0 4px; }
.v5a-hi { width: 36px; height: 36px; flex: none; border-radius: 12px; background: color-mix(in srgb, #F59E0B 16%, var(--surface)); color: #9A5B00; display: grid; place-items: center; } .v5a-hi .ic { width: 18px; height: 18px; }
.v5a-hint > span:last-child { flex: 1; min-width: 0; display: block; } .v5a-hint b { display: block; font-size: 13.5px; font-weight: 800; line-height: 18px; }
.v5a-hint small { display: block; font-size: 12.5px; font-weight: 600; line-height: 17px; color: var(--muted); }
.v5a-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.v5a-grid.wide { grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); }
.v5a-t { min-height: 44px; border: 0; border-radius: 20px; padding: 8px; background: var(--surface); color: var(--ink); box-shadow: var(--r5-card-shadow); display: flex; flex-direction: column; align-items: stretch; gap: 6px; text-align: left; cursor: pointer; font: inherit; min-width: 0; transition: transform .18s ease-out; }
.v5a-t:active { transform: scale(.97); } .v5a-t:focus-visible { outline: 3px solid var(--violet); outline-offset: 2px; }
.v5a-t.full { grid-column: 1 / -1; }
.v5a-t.v5a-row { flex-direction: row; align-items: center; gap: 12px; padding-right: 14px; min-height: 60px; background: color-mix(in srgb, #F59E0B 8%, var(--surface)); }
.v5a-box { position: relative; height: 104px; border-radius: 14px; display: grid; place-items: center; background: var(--surface-2); overflow: hidden; }
.v5a-box .ap-svg { width: 88px; height: 88px; } .v5a-box.dim .ap-svg { opacity: .6; filter: saturate(.4); }
.t-run .v5a-box { background: color-mix(in srgb, #F59E0B 10%, var(--surface-2)); } .t-plan .v5a-box { background: color-mix(in srgb, #6250D6 10%, var(--surface-2)); }
.v5a-t.v5a-row .v5a-box { width: 48px; height: 48px; flex: none; } .v5a-t.v5a-row .v5a-box .ap-svg { width: 40px; height: 40px; }
.v5a-moon { position: absolute; right: 6px; top: 6px; width: 22px; height: 22px; border-radius: 11px; background: #2B2650; color: #F7E7B0; display: grid; place-items: center; } .v5a-moon .ic { width: 13px; height: 13px; }
.v5a-tt { display: block; min-width: 0; padding: 0 4px 2px; } .v5a-t.v5a-row .v5a-tt { flex: 1; padding: 0; }
.v5a-tt b { display: block; font-size: 13px; font-weight: 800; line-height: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5a-sub { display: block; font-size: 12px; font-weight: 700; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--muted); }
.t-run .v5a-sub { color: #1C7A4F; } .t-plan .v5a-sub { color: #4B3AA8; } .t-alert .v5a-sub { color: #8A3B12; }
.v5a-tt small { display: block; font-size: 12px; font-weight: 600; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5a-pb { display: block; height: 5px; border-radius: 3px; background: color-mix(in srgb, var(--ink) 8%, var(--surface)); margin-top: 5px; overflow: hidden; } .v5a-pb i { display: block; height: 100%; border-radius: 3px; background: linear-gradient(90deg, #3B82F6, #7FD1FF); }
.v5a-none { background: var(--surface); border-radius: 24px; padding: 22px 16px; box-shadow: var(--r5-card-shadow); text-align: center; font-size: 14px; font-weight: 700; color: var(--muted); }
.v5a-allw { display: flex; justify-content: center; }
.v5a-all { height: 44px; border: 0; border-radius: 14px; background: transparent; padding: 0 12px; display: flex; align-items: center; gap: 6px; font: 800 13.5px/1 inherit; color: #4B3AA8; cursor: pointer; }
.v5a-all span { font-weight: 600; color: var(--muted); } .v5a-all .ic { width: 16px; height: 16px; }
:host([data-theme="dark"]) .v5a-all, :host([data-theme="dark"]) .t-run .v5a-sub, :host([data-theme="dark"]) .t-plan .v5a-sub, :host([data-theme="dark"]) .t-alert .v5a-sub { filter: brightness(1.9) saturate(.8); }
@media (prefers-color-scheme: dark) { :host(:not([data-theme="light"])) .v5a-all, :host(:not([data-theme="light"])) .t-run .v5a-sub, :host(:not([data-theme="light"])) .t-plan .v5a-sub, :host(:not([data-theme="light"])) .t-alert .v5a-sub { filter: brightness(1.9) saturate(.8); } }
@media (prefers-reduced-motion: reduce) { .v5a-open, .v5a-t { transition: none; } .v5a-run, .v5a-home, .v5a-brushing, .v5a-hello, .v5a-breathe { animation: none !important; } .v5a-run { transform: translate(-100px,6px) scale(1.03); } }
`;

const en = {
  "Åbn {what}": "Open {what}",
  "I {room}": "In the {room}",
  Apparater: "Appliances",
  "1 apparat": "1 appliance",
  "{n} apparater": "{n} appliances",
  "Ingen apparater i {room}": "No appliances in the {room}",
  "Ingen apparater her": "No appliances here", "Støvsug {room}": "Clean {room}", rummet: "the room",
  "Alle husets apparater: {n} kører. Åbn": "All the house's appliances: {n} running. Open",
  "Alle husets apparater": "All the house's appliances",
  "{n} kører": "{n} running",
  "Tjek at den har strøm og wifi – den melder sig selv, når den er tilbage.": "Check that it has power and Wi-Fi – it reports back by itself.",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
layer = own("r5-app", layer);

export default { id: "r5-app", views: {}, acts: {}, inputs: {}, css, en };
