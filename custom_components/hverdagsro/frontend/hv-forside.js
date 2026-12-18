/* Hverdagsro – Ret forsiden (0.61.0, the approved canvas round 7): the order of Hjem's cards and the hidden ones, the
   same for the whole family (settings.home_order / settings.home_hidden, saved by a parent).

   hv-home.js draws its cards by key and hands them here: homeLayout(ctx, cards, familyHtml) puts them in the family's
   order and returns the page. Keys: fam (the family band), rum (the room card), godk (a child waiting for approval),
   robo (0.67: the robot vacuum is done or stuck; "" when it has nothing to say, so it is in the list but not shown),
   dag (I dag og i morgen), fast (pinned rooms), mad (Aftensmad), maal (Børnenes mål), opg (Opgaver i dag). A key
   that is new or missing in the saved order keeps its place from DEFAULT. Aftensmad and Børnenes mål sit side by side
   when they are next to each other (their html holds __SPAN__).

   Below 1024 px the family band is one of the cards (the grid is split around it); from 1024 px it stays in the left
   column. "Ret forsiden" (under the cards, or a long press on a card) opens a list: ≡ drags a card, the eye hides it,
   "Som fra start" goes back to DEFAULT; the page behind changes at once and the order is saved after each change.
   Phone: from the bottom; from 700 px: a panel on the right. CSS prefix fe-. */
import { esc, morph } from "./hv-core.js";
import { own } from "./hv-text.js";

export const DEFAULT = ["fam", "rum", "godk", "robo", "plan", "dag", "fast", "mad", "maal", "opg"];
const ITEMS = {
  fam: { name: "Familien", sub: "Hvem er hjemme", wideSub: "Til venstre på en stor skærm", col: "#11A39A", icon: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16.5 11a3 3 0 1 0 0-6M18.5 20h3a5.5 5.5 0 0 0-4-5.3" },
  rum: { name: "Rummene", sub: "Rumkortet", col: "#6E4AFF", icon: "M3 11l9-7 9 7v9H3zM9 20v-6h6v6" },
  godk: { name: "Godkend", sub: "Kun når et barn venter", col: "#E0A008", icon: "M5 12.5l4.5 4.5L19 7" },
  plan: { name: "Planer", sub: "Den næste plan inden for to uger", col: "#C2415F", icon: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5" },
  robo: { name: "Robotstøvsugeren", sub: "Kun når den er færdig eller sidder fast", col: "#7C5CFF", icon: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 4v2" },
  dag: { name: "I dag og i morgen", sub: "Kalenderen", col: "#5B3BEB", icon: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5" },
  fast: { name: "Fastgjorte rum", sub: "Rum du har sat fast", col: "#1F64B8", icon: "M12 17v5M8 3h8l-1 6 3 3H6l3-3z" },
  mad: { name: "Aftensmad", sub: "Madplanen", col: "#FF7A59", icon: "M4 11h16a8 8 0 0 1-16 0zM12 4v3" },
  maal: { name: "Børnenes mål", sub: "Point og ønsker", col: "#E5484D", icon: "M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z" },
  opg: { name: "Opgaver i dag", sub: "Familiens opgaver", col: "#2FB57A", icon: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" },
};
const ROW = 68;
/* what the list remembers while it is open */
const S = { sheet: null, known: [], flash: null, drag: null, saveT: 0, lp: null, swallowUntil: 0, bound: null, focusGrip: null, help: false };

const EYE = "M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z";
const EYE_OFF = "M3 3l18 18 M10.6 10.6a2 2 0 0 0 2.8 2.8 M9.9 5.1A9.9 9.9 0 0 1 12 5c5 0 9 4.5 10 7-.4 1-1.2 2.3-2.4 3.5 M6.6 6.6C4.5 8 3.1 10 2 12c1 2.5 5 7 10 7 1.7 0 3.2-.5 4.6-1.3";
const ico = (d, size = 20, sw = 2) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const wide = () => window.matchMedia?.("(min-width: 1024px)").matches;

/* The family's order: the saved keys first (those known), the others where DEFAULT has them. */
export function orderOf(settings, keys = DEFAULT) {
  const saved = (settings?.home_order || []).filter((k) => keys.includes(k));
  const out = saved.slice();
  for (const k of keys) {
    if (out.includes(k)) continue;
    // after the nearest key before it in DEFAULT that is placed, else first
    const before = DEFAULT.slice(0, DEFAULT.indexOf(k)).reverse().find((b) => out.includes(b));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, k);
  }
  return out;
}
const hiddenOf = (settings) => new Set(settings?.home_hidden || []);

/* ------------------------------------------------------------------ the page */
function layout(ctx, cards, fam) {
  bind(ctx);
  const s = ctx.data.settings || {};
  // the keys this household has: the cards drawn now, and the ones that come and go (godk)
  const known = DEFAULT.filter((k) => k === "fam" || k === "godk" || cards[k] != null);
  S.known = known;
  const order = orderOf(s, known), hid = hiddenOf(s);
  const show = order.filter((k) => !hid.has(k) && (k === "fam" || cards[k]));
  const html = (k) => {
    let h = String(cards[k] || "");
    if (k === "mad" || k === "maal") {
      const i = show.indexOf(k), other = k === "mad" ? "maal" : "mad";
      const pair = show[i - 1] === other || show[i + 1] === other;
      h = h.replace("__SPAN__", pair ? "s6" : "s12");
    }
    return h.replace(/^(\s*<[a-z]+)/i, `$1 data-home="${k}"${S.flash === k && sheetOpen() ? ' data-fe-flash=""' : ""}`);
  };
  const at = show.indexOf("fam");
  const a = (at < 0 ? show : show.slice(0, at)).filter((k) => k !== "fam").map(html).join("");
  const b = at < 0 ? "" : show.slice(at + 1).map(html).join("");
  const edit = ctx.isParent ? `<button class="fe-open" data-act="fe-open">${ico("M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4", 18, 2.2)}${esc(ctx.t("Ret forsiden"))}</button>` : "";
  if (sheetOpen()) queueRefresh(ctx);
  const cls = ["homegrid", at < 0 ? "fe-nofam" : "", a && at >= 0 ? "fe-split" : ""].filter(Boolean).join(" ");
  return `<div class="${cls}">
  ${a ? `<div class="grid home-main fe-a">${a}</div>` : ""}
  ${at < 0 ? "" : `<aside class="home-fam" aria-label="${esc(ctx.t("Familien"))}">${fam}</aside>`}
  <div class="grid home-main fe-b">${b}</div>
  ${edit ? `<div class="fe-end">${edit}</div>` : ""}</div>`;
}
export const homeLayout = own("forside", layout);

/* ------------------------------------------------------------------ the list */
const sheetOpen = () => !!S.sheet?.bg?.isConnected;
function listHtml(ctx) {
  const { t } = ctx;
  const s = ctx.data.settings || {};
  const order = orderOf(s, S.known), hid = hiddenOf(s), d = S.drag;
  const over = d ? Math.max(0, Math.min(order.length - 1, d.from + Math.round(d.dy / ROW))) : -1;
  const rows = order.map((k, i) => {
    const it = ITEMS[k], h = hid.has(k), dragging = d && d.from === i;
    let ty = 0;
    if (d && !dragging) ty = d.from < i && i <= over ? -ROW : d.from > i && i >= over ? ROW : 0;
    const sub = h ? t("Skjult") : k === "fam" && wide() ? t(it.wideSub) : t(it.sub);
    const style = dragging ? `transform:translateY(${d.dy}px) scale(1.03)` : ty ? `transform:translateY(${ty}px)` : "";
    return `<div class="fe-row${h ? " hid" : ""}${dragging ? " drag" : ""}${S.flash === k ? " flash" : ""}" role="listitem" data-k="${k}" style="--c:${it.col}${style ? ";" + style : ""}">
      <span class="fe-ic">${ico(it.icon, 20)}</span>
      <span class="fe-t"><b>${esc(t(it.name))}</b><small>${esc(sub)}</small></span>
      <button class="fe-eye" data-act="fe-hide" data-k="${k}" aria-pressed="${h}" aria-label="${esc((h ? t("Vis {name}", { name: t(it.name) }) : t("Skjul {name}", { name: t(it.name) })))}">${ico(h ? EYE_OFF : EYE, 20)}</button>
      <button class="fe-grip" data-fe-grip="${i}" aria-label="${esc(t("Flyt {name}", { name: t(it.name) }))}. ${esc(t("Brug pil op og ned"))}">${ico("M5 8h14 M5 12h14 M5 16h14", 22, 2.4)}</button>
    </div>`;
  });
  return `<div class="fe-sh">
    <span class="fe-grab" aria-hidden="true"></span>
    <div class="fe-head"><div class="fe-ht"><h2>${esc(t("Ret forsiden"))}</h2><small>${esc(t("Gælder hele familien"))}</small></div>
      <button class="fe-q" data-act="fe-help" aria-expanded="${!!S.help}" aria-label="${esc(t("Hjælp"))}">?</button>
      <button class="fe-done" data-close>${esc(t("Færdig"))}</button></div>
    ${S.help ? `<p class="fe-help">${esc(t("Træk i ≡ for at flytte. Øjet skjuler et kort. Det ændrer forsiden for hele familien. Hold fingeren på et kort på forsiden for at komme hertil."))}</p>` : ""}
    <div class="fe-list${d ? " dragging" : ""}" role="list" aria-label="${esc(t("Forsidens kort"))}">${rows.join("")}</div>
    <div class="fe-foot"><button class="fe-reset" data-act="fe-reset">${esc(t("Som fra start"))}</button></div>
  </div>`;
}
const refresh = own("forside", (ctx) => {
  if (!sheetOpen()) return;
  const body = S.sheet.el;
  const keep = body.scrollTop;
  // the keyboard's place: the ≡ that has the focus (or the one a key just moved) has it again
  const was = ctx.root.activeElement?.dataset?.feGrip;
  const focus = S.focusGrip ?? was;
  S.focusGrip = null;
  // patched, not replaced: a finger on the list (a pull, a tap) keeps its element
  morph(body, listHtml(ctx));
  body.scrollTop = keep;
  if (focus != null) body.querySelector(`[data-fe-grip="${focus}"]`)?.focus({ preventScroll: true });
});
let queued = false;
function queueRefresh(ctx) {
  if (queued || S.drag) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    refresh(ctx);
  }, 0);
}
function openList(ctx, flash = null) {
  if (!ctx.isParent) return;
  S.flash = flash;
  S.help = false;
  if (sheetOpen()) S.sheet.close();
  // the flash on the page and in the list goes when the list closes (Færdig, the backdrop, a pull, Escape)
  const s = ctx.sheet(own("forside", listHtml)(ctx), {
    cls: "fe-sheet",
    onClose: () => {
      S.sheet = null;
      S.flash = null;
      S.drag = null;
      ctx.render();
    },
  });
  s.bg.classList.add("fe-bg");
  S.sheet = s;
  ctx.render();
  if (flash) s.el.querySelector(`.fe-row[data-k="${flash}"]`)?.scrollIntoView?.({ block: "nearest" });
}

/* Save the family's order (after a short pause, so a few quick changes are one save); the page changes at once. */
function put(ctx, patch) {
  const s = { ...ctx.data.settings, ...patch };
  ctx.data.settings = s;
  ctx.render();
  refresh(ctx);
  clearTimeout(S.saveT);
  S.saveT = setTimeout(() => ctx.save("settings", { ...ctx.data.settings }), 500);
}
function moveKey(ctx, from, to) {
  const order = orderOf(ctx.data.settings, S.known);
  if (to === from || to < 0 || to >= order.length) return;
  const [k] = order.splice(from, 1);
  order.splice(to, 0, k);
  put(ctx, { home_order: order });
}

/* ------------------------------------------------------------------ dragging a row, and the long press */
function bind(ctx) {
  const root = ctx.root;
  if (!root || S.bound === root) return;
  S.bound = root;
  // ≡ in the list: the row follows the finger, the others make room
  root.addEventListener("pointerdown", (e) => {
    const g = e.target.closest?.("[data-fe-grip]");
    if (!g || !sheetOpen()) return;
    e.preventDefault();
    S.drag = { from: +g.dataset.feGrip, y0: e.clientY, dy: 0, id: e.pointerId };
    try {
      g.setPointerCapture(e.pointerId);
    } catch (err) {
      /* no capture */
    }
    // the row is lifted in place (the list is not drawn again: the finger keeps its element)
    g.closest(".fe-row")?.classList.add("drag");
    g.closest(".fe-list")?.classList.add("dragging");
  });
  root.addEventListener("pointermove", (e) => {
    const d = S.drag;
    if (d && e.pointerId === d.id) {
      d.dy = e.clientY - d.y0;
      const list = S.sheet?.el?.querySelector(".fe-list");
      const order = orderOf(ctx.data.settings, S.known);
      const over = Math.max(0, Math.min(order.length - 1, d.from + Math.round(d.dy / ROW)));
      // move the rows without drawing the list again (the finger's row keeps its element)
      list?.querySelectorAll(".fe-row").forEach((row, i) => {
        if (i === d.from) row.style.transform = `translateY(${d.dy}px) scale(1.03)`;
        else row.style.transform = d.from < i && i <= over ? `translateY(${-ROW}px)` : d.from > i && i >= over ? `translateY(${ROW}px)` : "";
      });
      return;
    }
    if (S.lp && (Math.abs(e.clientX - S.lp.x) > 10 || Math.abs(e.clientY - S.lp.y) > 10)) cancelLp();
  });
  const up = (e) => {
    if (S.swallowUntil === Infinity) S.swallowUntil = Date.now() + 400;
    const d = S.drag;
    if (d && e.pointerId === d.id) {
      S.drag = null;
      const order = orderOf(ctx.data.settings, S.known);
      const over = Math.max(0, Math.min(order.length - 1, d.from + Math.round(d.dy / ROW)));
      if (over !== d.from) moveKey(ctx, d.from, over);
      else refresh(ctx);
    }
    cancelLp();
  };
  root.addEventListener("pointerup", up);
  root.addEventListener("pointercancel", up);
  // the arrow keys move a row (≡ has the focus)
  root.addEventListener("keydown", (e) => {
    const g = e.target.closest?.("[data-fe-grip]");
    if (!g || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const i = +g.dataset.feGrip, to = i + (e.key === "ArrowUp" ? -1 : 1);
    S.focusGrip = Math.max(0, Math.min(S.known.length - 1, to));
    moveKey(ctx, i, to);
  });
  // a long press on a card on Hjem opens the list with that card marked
  root.addEventListener("pointerdown", (e) => {
    if (!ctx.isParent || ctx.view !== "hjem" || e.button > 0) return;
    const card = e.target.closest?.("[data-home]");
    if (!card || e.target.closest("input, select, textarea, [data-drag], [data-rk-view] input")) return;
    cancelLp();
    S.lp = {
      x: e.clientX,
      y: e.clientY,
      t: setTimeout(() => {
        S.lp = null;
        // the finger is still down: the click it makes when it lifts is not a tap
        S.swallowUntil = Infinity;
        navigator.vibrate?.(12);
        openList(ctx, card.dataset.home);
      }, 600),
    };
  });
  ctx.host?.addEventListener?.("scroll", cancelLp, { passive: true, capture: true });
  root.addEventListener("contextmenu", (e) => S.lp && e.target.closest?.("[data-home]") && e.preventDefault());
  // the tap that ends a long press does not also press what is under the finger
  root.addEventListener(
    "click",
    (e) => {
      if (Date.now() < S.swallowUntil) {
        e.stopPropagation();
        e.preventDefault();
        S.swallowUntil = 0;
      }
    },
    true
  );
}
function cancelLp() {
  if (S.lp) clearTimeout(S.lp.t);
  S.lp = null;
}

const acts = {
  "fe-open": (el, ev, ctx) => openList(ctx),
  "fe-hide": (el, ev, ctx) => {
    const hid = hiddenOf(ctx.data.settings), k = el.dataset.k;
    if (hid.has(k)) hid.delete(k);
    else hid.add(k);
    put(ctx, { home_hidden: [...hid] });
  },
  "fe-reset": (el, ev, ctx) => put(ctx, { home_order: [], home_hidden: [] }),
  "fe-help": (el, ev, ctx) => {
    S.help = !S.help;
    refresh(ctx);
  },
};

const css = `
.homegrid.fe-nofam { grid-template-columns: minmax(0, 1fr) !important; }
.fe-end { display: flex; justify-content: center; }
.fe-open { height: 44px; padding: 0 18px; border: 0; border-radius: 22px; background: transparent; color: var(--muted); font: inherit; font-size: 14px; font-weight: 700; display: flex; align-items: center; gap: 8px; cursor: pointer; }
.fe-open:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
[data-home] { -webkit-touch-callout: none; }
[data-fe-flash] { box-shadow: 0 0 0 3px var(--violet), var(--shadow) !important; }
@media (min-width: 1024px) {
  .homegrid { grid-template-areas: "fam b" "fam end"; }
  .homegrid.fe-split { grid-template-areas: "fam a" "fam b" "fam end"; }
  .homegrid.fe-nofam { grid-template-areas: "a" "b" "end"; }
  .homegrid > .home-fam { grid-area: fam; align-self: start; }
  .homegrid > .fe-a { grid-area: a; }
  .homegrid > .fe-b { grid-area: b; }
  .homegrid > .fe-end { grid-area: end; }
  .homegrid.fe-split { row-gap: 16px; }
}
/* the list */
.sheet-bg.fe-bg { place-items: end center !important; }
.sheet.fe-sheet { width: 100%; max-height: 82vh; max-height: 82dvh; margin: 0 !important; padding: 0 !important; overflow-y: auto; overscroll-behavior: contain; background: var(--r5-page); border-radius: 30px 30px 0 0 !important; box-shadow: 0 -10px 40px rgba(15,14,25,.3) !important; animation: up .35s cubic-bezier(.2,.9,.3,1) both !important; }
@media (min-width: 700px) {
  .sheet-bg.fe-bg { place-items: stretch end !important; background: rgba(15,14,25,.18); }
  .sheet.fe-sheet { width: 420px; height: 100%; max-height: none; border-radius: 0 !important; box-shadow: -10px 0 40px rgba(15,14,25,.25) !important; animation: feIn .3s cubic-bezier(.2,.9,.3,1) both !important; }
  .fe-grab { display: none !important; }
  .fe-sh { padding-top: calc(16px + env(safe-area-inset-top, 0px)); }
}
@keyframes feIn { from { transform: translateX(40px); opacity: 0; } }
.fe-sh { color: var(--ink); font-family: var(--font-body); padding-bottom: env(safe-area-inset-bottom, 0px); }
.fe-grab { display: block; width: 40px; height: 5px; border-radius: 3px; background: var(--line); margin: 10px auto 12px; }
.fe-head { display: flex; align-items: center; gap: 10px; padding: 0 16px 10px; }
.fe-ht { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.fe-ht h2 { margin: 0; font-family: var(--font-display); font-size: 24px; font-weight: 800; }
.fe-ht small { font-size: 13px; color: var(--muted); }
.fe-q { width: 44px; height: 44px; flex: none; border: 0; border-radius: 50%; background: var(--surface); color: var(--ink); font: inherit; font-size: 18px; font-weight: 800; cursor: pointer; }
.fe-done { height: 44px; padding: 0 18px; border: 0; border-radius: 22px; background: var(--ink); color: var(--surface); font: inherit; font-size: 15px; font-weight: 800; cursor: pointer; }
.fe-help { margin: 0 16px 10px; padding: 12px 14px; border-radius: 16px; background: var(--surface); font-size: 14px; line-height: 1.45; color: var(--muted); }
.fe-list { padding: 0 16px; user-select: none; -webkit-user-select: none; }
.fe-row { height: ${ROW - 8}px; margin-bottom: 8px; box-sizing: border-box; padding: 0 6px 0 10px; border-radius: 18px; display: flex; align-items: center; gap: 10px; background: var(--surface); position: relative; transition: transform .2s ease, box-shadow .2s ease; }
.fe-list.dragging .fe-row.drag, .fe-row.drag { z-index: 2; transition: none; box-shadow: 0 14px 30px -12px rgba(27,21,48,.45); }
.fe-row.flash { background: color-mix(in srgb, var(--violet) 12%, var(--surface)); }
.fe-ic { width: 40px; height: 40px; flex: none; border-radius: 12px; display: grid; place-items: center; background: color-mix(in srgb, var(--c) 14%, transparent); color: var(--c); }
.fe-t { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.fe-t b { font-size: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fe-t small { font-size: 13px; color: var(--muted); }
.fe-row.hid .fe-t b { color: var(--muted); text-decoration: line-through; }
.fe-row.hid .fe-ic { color: var(--muted); background: color-mix(in srgb, var(--muted) 12%, transparent); }
.fe-eye, .fe-grip { width: 44px; height: 44px; flex: none; border: 0; border-radius: 12px; background: transparent; color: var(--muted); display: grid; place-items: center; cursor: pointer; }
.fe-grip { touch-action: none; cursor: grab; }
.fe-row.drag .fe-grip { cursor: grabbing; }
.fe-foot { display: flex; justify-content: center; padding: 6px 16px 18px; }
.fe-reset { height: 44px; padding: 0 16px; border: 0; border-radius: 22px; background: transparent; color: var(--muted); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }
.fe-eye:focus-visible, .fe-grip:focus-visible, .fe-done:focus-visible, .fe-q:focus-visible, .fe-reset:focus-visible, .fe-open:focus-visible { outline: 2px solid var(--violet); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .fe-row { transition: none; } }
`;

const en = {
  "Ret forsiden": "Edit the front page",
  "Gælder hele familien": "For the whole family",
  Færdig: "Done",
  Hjælp: "Help",
  "Som fra start": "As at the start",
  Skjult: "Hidden",
  "Vis {name}": "Show {name}",
  "Skjul {name}": "Hide {name}",
  "Flyt {name}": "Move {name}",
  "Brug pil op og ned": "Use the up and down arrows",
  "Forsidens kort": "The front page's cards",
  "Træk i ≡ for at flytte. Øjet skjuler et kort. Det ændrer forsiden for hele familien. Hold fingeren på et kort på forsiden for at komme hertil.":
    "Drag ≡ to move. The eye hides a card. It changes the front page for the whole family. Hold a finger on a card on the front page to get here.",
  Familien: "The family",
  "Hvem er hjemme": "Who is home",
  "Til venstre på en stor skærm": "On the left on a big screen",
  Rummene: "The rooms",
  Rumkortet: "The room card",
  Godkend: "Approve",
  "Kun når et barn venter": "Only when a child is waiting",
  Robotstøvsugeren: "The robot vacuum", "Den næste plan inden for to uger": "The next plan within two weeks", "Kun når den er færdig eller sidder fast": "Only when it is done or stuck",
  "I dag og i morgen": "Today and tomorrow",
  Kalenderen: "The calendar",
  "Fastgjorte rum": "Pinned rooms",
  "Rum du har sat fast": "Rooms you have pinned",
  Aftensmad: "Dinner",
  Madplanen: "The meal plan",
  "Børnenes mål": "The children's goals",
  "Point og ønsker": "Points and wishes",
  "Opgaver i dag": "Tasks today",
  "Familiens opgaver": "The family's tasks",
};

export default { id: "forside", views: {}, acts, inputs: {}, css, en };
