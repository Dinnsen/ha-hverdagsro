/* Hverdagsro – the room card on Hjem (0.60.0, the approved "18 · 11 med rummets faner i popup").

   A carousel of the house's rooms, Her nu first, then the room list's order (hv-hjemrum.js cardRooms). Each slide:
   the room as a small doll's house (hv-iso.js) in its corner, why it is first (Her nu · Bevægelse nu) or how many lamps
   are on, the name (opens the room page), a status line, the power button (Sluk alt / Tænd igen, as the pull cord),
   ••• and a brightness slider for the room's lamps. Swipe or the dots change room.

   ••• opens the room in a popup built like the room page: the dark top with the name, the layer's status line,
   "Hele siden", × and the room's layers as the round buttons, and under it the chosen layer's own panel
   (hv-room5.js roomLayers/layerPart: the same panels as on the room page, narrow layout). The popup is drawn again
   when the page is (Home Assistant changed something or a panel asked for it). Phone: from the bottom; wide: centred.

   CSS prefix rk-. */
import { cardRooms } from "./hv-hjemrum.js";
import { roomLayers, layerPart, roomToggle, openKey } from "./hv-room5.js";
import { roomLights, lightCall, roomAir, roomClimate } from "./hv-roomkit.js";
import { setLight } from "./hv-rooms.js";
import { isoRoom, isoHas } from "./hv-iso.js";
import { esc, morph } from "./hv-core.js";
import { own } from "./hv-text.js";

const LAYER_KEYS = ["lys", "lyd", "tryg", "luft", "app"];
/* what the card remembers: the room shown, the popup, the last measured width, the swipe */
const S = { id: null, sheet: null, cw: 0, down: null, bound: null, queued: false, measuring: false };

const P = (d, size = 20, sw = 2.2) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const POWER = `<path d="M12 3v8"/><path d="M6.3 7.3a8 8 0 1 0 11.4 0"/>`;
const BULB = `<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.5 1 2.5h6c0-1 .4-1.9 1-2.5A6 6 0 0 0 12 3z"/>`;
const X = `<path d="M6 6l12 12M18 6L6 18"/>`;

const tempOf = (ctx, room) => {
  try {
    const v = roomAir(ctx, room).temp ?? roomClimate(ctx, room)?.current ?? null;
    return v == null ? "" : `${ctx.fmt.num(v, Math.abs(v - Math.round(v)) > 0.05 ? 1 : 0)}°`;
  } catch (err) {
    return "";
  }
};
const lampsOf = (ctx, room) => {
  try {
    return roomLights(ctx, room).filter((l) => l.ent && !l.noent && !l.off);
  } catch (err) {
    return [];
  }
};

/* ------------------------------------------------------------------ the room's picture */
function art(ctx, c, i, near) {
  const lit = c.x.lit;
  if (near && isoHas(ctx, c.room)) {
    try {
      const s = isoRoom(ctx, c.room, { layer: "lys", w: 240, h: 150, prefix: `rk${i}`, interactive: false, still: true })?.svg || "";
      if (s) return `<span class="rk-art${lit ? " lit" : ""}" aria-hidden="true">${s.replace(/\srole="img"(\saria-label="[^"]*")?/, "")}</span>`;
    } catch (err) {
      console.error("Hverdagsro:", err);
    }
  }
  // a plain box (a room with its own picture, or one far from the one shown)
  const g = lit ? 20 + c.bri * 0.3 : 0;
  return `<span class="rk-art${lit ? " lit" : ""}" aria-hidden="true"><svg viewBox="0 0 326 200"><path d="M20 70 L163 4 L163 54 L20 120 Z" fill="${lit ? "#E7E1F4" : "#6E6790"}"/><path d="M163 4 L306 70 L306 120 L163 54 Z" fill="${lit ? "#D3CBEA" : "#5D567D"}"/><path d="M20 120 L163 54 L306 120 L163 192 Z" fill="${lit ? "#B98A5E" : "#5E4A3A"}"/>${g ? `<circle cx="163" cy="92" r="${g.toFixed(0)}" fill="#FFD36E" opacity=".4"/>` : ""}</svg></span>`;
}

/* ------------------------------------------------------------------ the card */
function card(ctx) {
  const { t } = ctx;
  const m = cardRooms(ctx);
  if (!m || !m.list.length) return "";
  bind(ctx);
  const list = m.list, n = list.length;
  let idx = Math.max(0, list.findIndex((c) => c.id === S.id));
  if (!list.some((c) => c.id === S.id)) S.id = list[0].id;
  // wide: the slides are 340 px; the last ones are not pulled past the right edge
  const per = S.cw > 700 ? Math.max(1, Math.floor((S.cw + 12) / 352)) : 1;
  const shift = Math.min(idx, Math.max(0, n - per));
  const slides = list.map((c, i) => {
    const x = c.x, cur = i === idx, near = Math.abs(i - idx) <= 1 || (i >= shift && i < shift + per + 1);
    const col = x.col || "110,74,255";
    const eye = c.here ? `${t("Her nu")} · ${m.why}` : x.total ? (x.on ? t("{n} tændt", { n: x.on }) : t("Slukket")) : t("Ingen lys");
    const dot = c.here ? m.whyCol : x.lit ? `rgb(${col})` : "#8D84B5";
    const temp = tempOf(ctx, c.room);
    const status = [x.total ? (x.lit ? `${t("Tændt")} · ${c.bri} %` : t("Slukket")) : "", temp, x.door ? t("dør åben") : ""].filter(Boolean).join(" · ");
    const lamps = x.total > 0;
    const power = lamps
      ? `<button class="rk-pow${x.lit ? " on" : ""}" data-act="rk-power" data-id="${esc(c.id)}" aria-pressed="${x.lit}" aria-label="${esc(x.lit ? t("Sluk {room}", { room: c.name }) : t("Tænd {room}", { room: c.name }))}">${P(POWER, 20, 2.4)}</button>`
      : "";
    const slider = lamps
      ? `<label class="rk-dim">${P(BULB, 18, 2)}<input type="range" min="0" max="100" step="1" value="${x.lit ? c.bri : 0}" data-in="rk-lvl" data-id="${esc(c.id)}" aria-label="${esc(t("Lysstyrke i {room}", { room: c.name }))}"><span class="rk-v num">${x.lit ? `${c.bri}%` : esc(t("Fra"))}</span></label>`
      : "";
    return `<article class="rk-slide${cur ? " cur" : ""}${x.lit ? " lit" : ""}" data-id="${esc(c.id)}" aria-label="${esc(c.name)}" style="--c:${col}">
      ${art(ctx, c, i, near)}
      <div class="rk-row">
        <button class="rk-name" data-act="rk-open" data-id="${esc(c.id)}" aria-label="${esc(`${t("Åbn")} ${c.aria}`)}"><span class="rk-eye"><i style="background:${esc(dot)}"></i>${esc(eye)}</span><b>${esc(c.name)}</b><span class="rk-st">${esc(status)}</span></button>
        ${power}<button class="rk-more" data-act="rk-more" data-id="${esc(c.id)}" aria-label="${esc(t("Alt i {room}", { room: c.name }))}">•••</button>
      </div>${slider}
    </article>`;
  });
  const dots = n > 1
    ? n <= 12
      ? `<div class="rk-dots" role="group" aria-label="${esc(t("Vælg rum"))}">${list.map((c, i) => `<button data-act="rk-pick" data-id="${esc(c.id)}" aria-label="${esc(c.here ? t("{room} (her nu)", { room: c.name }) : c.name)}" aria-current="${i === idx}"><i></i></button>`).join("")}</div>`
      : `<div class="rk-dots rk-n num" aria-hidden="true">${idx + 1}/${n}</div>`
    : "";
  if (S.sheet) queueRefresh(ctx);
  if (!S.measuring) {
    S.measuring = true;
    requestAnimationFrame(() => {
      S.measuring = false;
      measure(ctx);
    });
  }
  return `<section class="card s12 rk" aria-label="${esc(t("Rummene, swipe mellem dem"))}">
    <div class="rk-view" data-rk-view><div class="rk-track" style="--i:${shift}">${slides.join("")}</div></div>${dots}
  </section>`;
}
export const roomCards = own("rumkort", card);

/* ------------------------------------------------------------------ the popup */
function sheetHtml(ctx) {
  const { t } = ctx;
  const L = roomLayers(ctx, S.sheet.id);
  if (!L) return null;
  const list = L.list.length ? L.list : [];
  const tab = list.includes(S.sheet.tab) ? S.sheet.tab : list[0] || "lys";
  S.sheet.tab = tab;
  const open = (key, arg) => {
    if (LAYER_KEYS.includes(key) && arg == null) return pickLayer(ctx, key);
    if (key === "apparater") closeSheet();
    return openKey(ctx, L.room, arg != null && arg !== "" ? (key === "app" ? `app:${arg}` : `${key}:${arg}`) : key);
  };
  const part = list.includes(tab) ? layerPart(ctx, L.room, tab, open) : { html: "" };
  S.sheet.after = part.after;
  const rail = list.length
    ? `<div class="rk-rail" role="tablist" aria-label="${esc(t("Rummets lag"))}">${list
        .map((k) => {
          const on = k === tab;
          return `<button class="r5-ly${on ? " on" : ""}" role="tab" data-act="rk-layer" data-k="${k}" aria-selected="${on}" style="--c:var(--ly-${k});--clt:var(--ly-${k}-lt)"><span class="r5-lc">${L.icon(k, 26, on)}</span><span class="r5-ll">${esc(L.name(k))}</span></button>`;
        })
        .join("")}</div>`
    : "";
  let status = "";
  try {
    status = L.status(tab) || "";
  } catch (err) {
    status = "";
  }
  return `<div class="rk-sh" data-room="${esc(L.room.id)}" style="--c:var(--ly-${tab});--clt:var(--ly-${tab}-lt)">
    <div class="rk-head"><span class="rk-grab" aria-hidden="true"></span>
      <div class="rk-hrow"><div class="rk-ht"><h2>${esc(L.room.name)}</h2><span class="rk-hs">${esc(status)}</span></div>
        <button class="rk-full" data-act="rk-full">${esc(t("Hele siden"))}</button><button class="rk-x" data-close aria-label="${esc(t("Luk"))}">${P(X, 20, 2.4)}</button></div>
      ${rail}</div>
    <div class="rk-body"><div class="rk-panel" data-layer="${tab}">${part.html || `<p class="rk-none">${esc(t("Der er ikke koblet noget til rummet endnu."))}</p>`}</div></div>
  </div>`;
}
const sheetOpen = () => !!S.sheet?.s?.bg?.isConnected;
function closeSheet() {
  if (sheetOpen()) S.sheet.s.close();
  S.sheet = null;
}
function runAfter() {
  const el = S.sheet?.s?.el?.querySelector(".rk-panel");
  if (el && S.sheet.after) {
    try {
      S.sheet.after(el);
    } catch (err) {
      console.error("Hverdagsro:", err);
    }
  }
}
const refresh = own("rumkort", (ctx) => {
  if (!sheetOpen()) {
    S.sheet = null;
    return;
  }
  const html = sheetHtml(ctx);
  if (!html) return closeSheet();
  morph(S.sheet.s.el, html);
  runAfter();
});
function queueRefresh(ctx) {
  if (S.queued) return;
  S.queued = true;
  setTimeout(() => {
    S.queued = false;
    refresh(ctx);
  }, 0);
}
function openSheet(ctx, id) {
  closeSheet();
  S.sheet = { id, tab: null, s: null, after: null };
  const html = sheetHtml(ctx);
  if (!html) return (S.sheet = null);
  const s = ctx.sheet(html, { cls: "rk-sheet" });
  s.bg.classList.add("rk-bg");
  S.sheet.s = s;
  runAfter();
}
function pickLayer(ctx, k) {
  if (!S.sheet) return;
  S.sheet.tab = k;
  refresh(ctx);
  const body = S.sheet?.s?.el?.querySelector(".rk-body");
  if (body) body.scrollTop = 0;
}

/* ------------------------------------------------------------------ swipe, and the width on a big screen */
function step(ctx, d) {
  const m = cardRooms(ctx);
  if (!m?.list.length) return;
  const i = Math.max(0, m.list.findIndex((c) => c.id === S.id));
  const j = Math.max(0, Math.min(m.list.length - 1, i + d));
  if (j === i) return;
  S.id = m.list[j].id;
  ctx.render();
}
function bind(ctx) {
  const root = ctx.root;
  if (!root || S.bound === root) return;
  S.bound = root;
  root.addEventListener("pointerdown", (e) => {
    const v = e.target.closest?.("[data-rk-view]");
    S.down = v && !e.target.closest("input, button, a") ? { x: e.clientX, y: e.clientY } : null;
  });
  root.addEventListener("pointerup", (e) => {
    const d = S.down;
    S.down = null;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy)) step(ctx, dx < 0 ? 1 : -1);
  });
  root.addEventListener("pointercancel", () => (S.down = null));
  // a layer key in a panel's own "open" button switches the popup's layer (not the room page's)
  root.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest?.(".rk-sheet [data-act=r5-open]");
      if (b && LAYER_KEYS.includes(b.dataset.k) && !b.dataset.arg) {
        e.stopPropagation();
        e.preventDefault();
        pickLayer(ctx, b.dataset.k);
      }
    },
    true
  );
}
function measure(ctx) {
  const v = ctx.root?.querySelector("[data-rk-view]");
  if (!v) return;
  const w = Math.round(v.clientWidth);
  if (w && Math.abs(w - S.cw) > 8) {
    const was = S.cw;
    S.cw = w;
    if ((was > 700) !== (w > 700) || w > 700) ctx.render();
  }
}

/* ------------------------------------------------------------------ the lamps */
function setLevel(ctx, id, v) {
  const L = roomLayers(ctx, id);
  if (!L) return;
  const lamps = lampsOf(ctx, L.room);
  if (!lamps.length) return;
  if (v <= 0) {
    const lit = lamps.filter((l) => l.on);
    if (lit.length) return roomToggle(ctx, id);
    return;
  }
  const lit = lamps.filter((l) => l.on), to = lit.length ? lit : lamps;
  for (const l of to) {
    setLight(l, { on: true, bri: v });
    lightCall(ctx, l, true, v, null);
  }
}

/* The room page, growing out of the slide (the room list's own opening, hv-hjemrum.js). */
function openRoom(ctx, id, slide, ev) {
  const open = ctx.acts["hj-open"];
  if (!open || !slide) return ctx.go(`rum:${id}`);
  open({ dataset: { id }, closest: () => slide, getBoundingClientRect: () => slide.getBoundingClientRect() }, ev, ctx);
}

const acts = {
  "rk-pick": (el, ev, ctx) => {
    S.id = el.dataset.id;
    ctx.render();
  },
  "rk-open": (el, ev, ctx) => {
    openRoom(ctx, el.dataset.id, el.closest(".rk-slide"), ev);
  },
  "rk-power": (el, ev, ctx) => roomToggle(ctx, el.dataset.id),
  "rk-more": (el, ev, ctx) => {
    S.id = el.dataset.id;
    openSheet(ctx, el.dataset.id);
  },
  "rk-layer": (el, ev, ctx) => pickLayer(ctx, el.dataset.k),
  "rk-full": (el, ev, ctx) => {
    const sh = S.sheet;
    if (!sh) return;
    const L = roomLayers(ctx, sh.id);
    closeSheet();
    if (L && sh.tab) openKey(ctx, L.room, sh.tab);
    openRoom(ctx, sh.id, ctx.root.querySelector(`.rk-slide[data-id="${CSS.escape(sh.id)}"]`), ev);
  },
};
const inputs = {
  "rk-lvl": (el, ev, ctx) => {
    const v = +el.value;
    const out = el.parentElement?.querySelector(".rk-v");
    if (out) out.textContent = v > 0 ? `${v}%` : ctx.t("Fra");
    if (ev.type === "change") setLevel(ctx, el.dataset.id, v);
  },
};

const css = `
.rk { padding: 0; background: transparent; box-shadow: none; border: 0; display: flex; flex-direction: column; gap: 8px; font-family: var(--font-body); }
.rk-view { overflow: hidden; touch-action: pan-y; border-radius: 26px; }
.rk-track { display: flex; gap: 3%; transition: transform .35s cubic-bezier(.2,.8,.25,1); transform: translateX(calc(var(--i, 0) * -89%)); }
.rk-slide { position: relative; flex: none; width: 86%; height: 200px; box-sizing: border-box; padding: 14px; border-radius: 26px; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; color: #fff; opacity: .72; transition: opacity .3s ease;
  background: radial-gradient(180px 120px at 0% 0%, rgba(var(--c), .12), rgba(var(--c), 0) 72%), radial-gradient(130% 120% at 20% 40%, #2E2558 0%, #16122B 72%); }
.rk-slide.lit { background: radial-gradient(180px 120px at 0% 0%, rgba(var(--c), .45), rgba(var(--c), 0) 72%), radial-gradient(130% 120% at 20% 40%, #2E2558 0%, #16122B 72%); }
.rk-slide.cur { opacity: 1; }
.rk-art { position: absolute; right: -24px; bottom: -14px; width: 74%; aspect-ratio: 326 / 200; opacity: .55; pointer-events: none; }
.rk-art.lit { opacity: 1; }
.rk-art > svg { width: 100%; height: 100%; display: block; }
.rk-row { position: relative; display: flex; align-items: flex-start; gap: 8px; }
.rk-name { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 0; border: 0; background: none; color: #fff; text-align: left; font: inherit; cursor: pointer; }
.rk-eye { font-size: 11.5px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #CFCBE6; display: flex; align-items: center; gap: 6px; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.rk-eye i { flex: none; width: 7px; height: 7px; border-radius: 50%; }
.rk-name b { font-family: var(--font-display); font-size: 24px; font-weight: 800; line-height: 1.1; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rk-st { font-size: 13px; color: #E4E0F5; }
.rk-pow, .rk-more { width: 44px; height: 44px; flex: none; border: 0; border-radius: 50%; display: grid; place-items: center; cursor: pointer; background: rgba(15,14,25,.45); color: #fff; font: inherit; }
.rk-pow.on { background: #F2B01E; color: #2A1E00; }
.rk-more { font-size: 20px; font-weight: 800; letter-spacing: 1px; }
.rk-dim { position: relative; display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 14px; border-radius: 22px; background: rgba(15,14,25,.45); color: #fff; font-size: 13px; font-weight: 700; width: 62%; box-sizing: border-box; }
.rk-dim svg { flex: none; }
.rk-dim input { flex: 1; min-width: 0; height: 28px; margin: 0; accent-color: #F2B01E; }
.rk-v { width: 36px; text-align: right; }
.rk-dots { display: flex; justify-content: center; gap: 2px; }
.rk-dots button { width: 44px; height: 28px; border: 0; background: transparent; padding: 0; display: grid; place-items: center; cursor: pointer; }
.rk-dots i { display: block; height: 8px; width: 8px; border-radius: 4px; background: color-mix(in srgb, var(--ink) 30%, transparent); transition: width .2s ease; }
.rk-dots [aria-current="true"] i { width: 24px; background: var(--ink); }
.rk-n { font-size: 13px; font-weight: 700; color: var(--muted); }
.rk-pow:focus-visible, .rk-more:focus-visible, .rk-name:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
@media (min-width: 700px) {
  .rk-track { gap: 12px; transform: translateX(calc(var(--i, 0) * -352px)); }
  .rk-slide { width: 340px; }
}
/* the popup */
.sheet-bg.rk-bg { place-items: end center !important; }
.sheet.rk-sheet { width: 100%; height: 90vh; height: 90dvh; max-height: none; margin: 0 !important; padding: 0 !important; overflow: hidden; display: flex; flex-direction: column; background: var(--r5-page); border-radius: 30px 30px 0 0 !important; box-shadow: 0 -10px 40px rgba(15,14,25,.35) !important; animation: up .35s cubic-bezier(.2,.9,.3,1) both !important; }
@media (min-width: 700px) { .sheet-bg.rk-bg { place-items: center !important; } .sheet.rk-sheet { width: min(460px, 100%); height: 86vh; height: 86dvh; border-radius: 30px !important; } }
.rk-sh { flex: 1; min-height: 0; display: flex; flex-direction: column; color: var(--ink); font-family: var(--font-body); }
.rk-head { flex: none; padding: 10px 14px 8px; color: #fff; background: radial-gradient(130% 78% at 50% 44%, #3A2C4A 0%, #1C1730 72%); }
.rk-grab { display: block; width: 40px; height: 5px; border-radius: 3px; background: rgba(255,255,255,.3); margin: 0 auto 10px; }
.rk-hrow { display: flex; align-items: center; gap: 10px; }
.rk-ht { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.rk-ht h2 { margin: 0; font-family: var(--font-display); font-size: 26px; font-weight: 800; line-height: 1.1; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rk-hs { font-size: 13px; font-weight: 700; color: var(--clt); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rk-full { height: 44px; padding: 0 14px; border: 0; border-radius: 22px; background: rgba(255,255,255,.12); color: #fff; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; white-space: nowrap; }
.rk-x { width: 44px; height: 44px; flex: none; border: 0; border-radius: 50%; background: rgba(255,255,255,.12); color: #fff; display: grid; place-items: center; cursor: pointer; }
.rk-rail { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 2px; margin-top: 10px; }
.rk-rail:has(> :nth-child(4):last-child) { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.rk-full:focus-visible, .rk-x:focus-visible, .rk-rail .r5-ly:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
.rk-body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 16px 0 calc(24px + env(safe-area-inset-bottom, 0px)); background: var(--r5-page); }
.rk-panel { animation: r5panel .5s cubic-bezier(.2,.9,.3,1) both; }
.rk-panel .v5f { margin: 0 16px; }
.rk-panel .v5a { padding: 0 16px; box-sizing: border-box; }
.rk-none { margin: 8px 16px; color: var(--muted); font-size: 14px; }
@media (prefers-reduced-motion: reduce) { .rk-track { transition: none; } .rk-panel { animation: none; } }
`;

const en = {
  "Her nu": "Here now",
  "{n} tændt": "{n} on",
  Slukket: "Off",
  Tændt: "On",
  "Ingen lys": "No lights",
  "dør åben": "door open",
  "Sluk {room}": "Turn off {room}",
  "Tænd {room}": "Turn on {room}",
  "Lysstyrke i {room}": "Brightness in {room}",
  Fra: "Off",
  Åbn: "Open",
  "Alt i {room}": "Everything in {room}",
  "Vælg rum": "Choose room",
  "{room} (her nu)": "{room} (here now)",
  "Rummene, swipe mellem dem": "The rooms, swipe between them",
  "Rummets lag": "The room's layers",
  "Hele siden": "Whole page",
  Luk: "Close",
  "Der er ikke koblet noget til rummet endnu.": "Nothing is linked to the room yet.",
};

export default { id: "rumkort", views: {}, acts, inputs, css, en };
