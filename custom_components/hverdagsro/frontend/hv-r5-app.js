/* Hverdagsro – Rum, the Apparater layer (0.32.0; the prototype V5App with `rum`): only the room's own appliances
   (appliancesInRoom), drawn big and alive. A robot (vacuum, mower) – or every appliance when the room has two or
   fewer – gets a living card: its scene from the board, what it says, and its main controls; the rest are large tiles.
   A quiet "Alle husets apparater" link leads to the house overview. Tap → the appliance's board (open key app:<id>).
   The contract is in hv-room5.js. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import * as AP from "./hv-appliances.js";
import * as Board from "./hv-appboard.js";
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

function livingCard(ctx, a, m, w) {
  const nm = a.name || ctx.name(a.entity);
  const model = AP.modelOf(ctx, a.entity);
  const btns = Board.primaryButtons(ctx, a, m);
  const facts = ["vacuum", "mower"].includes(a.kind) ? Board.robotFacts(ctx, a, m) : [];
  const factsHtml = facts.length ? `<div class="v5a-facts">${facts.map((f) => `<div class="v5a-f" role="group" aria-label="${esc(`${f.k}: ${f.v}${f.sub ? ", " + f.sub : ""}`)}"><span aria-hidden="true">${esc(f.k)}</span><b aria-hidden="true">${esc(f.v)}</b>${f.sub ? `<small aria-hidden="true">${esc(f.sub)}</small>` : ""}</div>`).join("")}</div>` : "";
  return `<div class="v5a-live" data-appl="${esc(a.id)}" style="--acc:${Board.ACCENT[a.kind] || Board.ACCENT.other}"><button class="v5a-open" data-act="r5-open" data-k="app:${esc(a.id)}" aria-label="${esc(ctx.t("Åbn {what}", { what: `${nm}: ${w.sub}` }))}">${Board.heroHtml(ctx, a, m, { card: true })}<span class="v5a-lh"><span><b>${esc(nm)}</b><small>${esc([model, w.extra].filter(Boolean).join(" · ") || w.sub)}</small></span><span class="v5a-chev">${svg("go")}</span></span></button>${factsHtml}${Board.buttonsHtml(ctx, btns, { offline: m.offline, cls: "v5a-ctl" })}</div>`;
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
  return { html: `<div class="v5a${wide ? " wide" : ""}">${eye}${body}${link}</div>` };
}

const css = `
.v5a { display: flex; flex-direction: column; gap: 10px; color: var(--ink); min-width: 0; }
/* On the phone the layer keeps the page's 16 px edges, as Lys, Lyd and Tryghed (the wide column has its own). */
.r5:not(.wide) .v5a { padding: 0 16px; box-sizing: border-box; }
.v5a-eye { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 11.5px; font-weight: 800; letter-spacing: .09em; line-height: 16px; text-transform: uppercase; color: var(--muted); }
.v5a-eye span:last-child { font-size: 12px; font-weight: 700; letter-spacing: 0; text-transform: none; white-space: nowrap; }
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
@media (prefers-reduced-motion: reduce) { .v5a-open, .v5a-t { transition: none; } }
`;

const en = {
  "Åbn {what}": "Open {what}",
  "I {room}": "In the {room}",
  Apparater: "Appliances",
  "1 apparat": "1 appliance",
  "{n} apparater": "{n} appliances",
  "Ingen apparater i {room}": "No appliances in the {room}",
  "Ingen apparater her": "No appliances here",
  "Alle husets apparater: {n} kører. Åbn": "All the house's appliances: {n} running. Open",
  "Alle husets apparater": "All the house's appliances",
  "{n} kører": "{n} running",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
layer = own("r5-app", layer);

export default { id: "r5-app", views: {}, acts: {}, inputs: {}, css, en };
