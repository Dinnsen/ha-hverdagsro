/* Hverdagsro – Fejlsøgning af berøring (0.69.8).

   While settings.debug_touch is on, every gesture that starts on a list line, a handle, a car card or the volume knob
   is described and sent to Home Assistant's log (hverdagsro/client_log): which events came and how many, how far the
   finger went, whether the page took it (touchcancel / pointercancel, preventDefault), and the element's classes after.
   Only element classes and numbers – no names, no texts. Off, it does nothing. */

const WATCH = ".pn-row, .pn-dh, .hf-car, .dk-kw";
const MAX = 60; // gestures per page
let ON = false;
let CTX = null;
let G = null;
let SENT = 0;
const bound = new WeakSet();

export function touchDebug(ctx, on) {
  ON = !!on;
  CTX = ctx;
  if (ON && ctx.root && !bound.has(ctx.root)) {
    bound.add(ctx.root);
    bind(ctx.root);
  }
}

const desc = (el) => (el ? `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 5).join(".")}` : "");
const pt = (e) => e.touches?.[0] || e.changedTouches?.[0] || e;

function bind(root) {
  const start = (e) => {
    if (!ON || SENT >= MAX) return;
    if (G && performance.now() - G.last < 600) return note(e); // the same finger (pointerdown and touchstart)
    const el = e.target?.closest?.(WATCH);
    if (!el) return;
    const p = pt(e);
    G = { el, on: desc(el), from: desc(e.target), t0: performance.now(), last: performance.now(), x: p.clientX, y: p.clientY, ev: {}, order: [], dx: 0, dy: 0, moveCancelable: null, prevented: [], cancel: null, n: 0 };
    note(e);
  };
  const note = (e) => {
    if (!G) return;
    G.last = performance.now();
    const k = e.type + (e.pointerType ? `:${e.pointerType}` : "");
    G.ev[k] = (G.ev[k] || 0) + 1;
    G.n++;
    if (G.order.length < 14 && G.order[G.order.length - 1] !== k) G.order.push(k);
    if (e.type === "touchmove" || e.type === "pointermove") {
      const p = pt(e);
      G.dx = Math.max(G.dx, Math.abs(Math.round(p.clientX - G.x)));
      G.dy = Math.max(G.dy, Math.abs(Math.round(p.clientY - G.y)));
      G.mx = Math.round(p.clientX - G.x);
      if (e.type === "touchmove" && G.moveCancelable === null) G.moveCancelable = e.cancelable;
    }
    if ((e.type === "touchcancel" || e.type === "pointercancel") && !G.cancel) G.cancel = `${e.type}@${G.n}`;
    if (["touchend", "touchcancel", "pointerup", "pointercancel"].includes(e.type)) {
      clearTimeout(G.timer);
      const g = G;
      g.timer = setTimeout(() => send(g), 450);
    }
  };
  // after everybody else: did someone keep the event for themselves
  const after = (e) => {
    if (G && e.defaultPrevented && !G.prevented.includes(e.type)) G.prevented.push(e.type);
  };
  for (const t of ["touchstart", "pointerdown"]) root.addEventListener(t, start, { capture: true, passive: true });
  for (const t of ["touchmove", "touchend", "touchcancel", "pointermove", "pointerup", "pointercancel", "click"]) root.addEventListener(t, note, { capture: true, passive: true });
  for (const t of ["touchstart", "touchmove", "touchend", "pointerdown", "pointermove", "click"]) window.addEventListener(t, after, { passive: true });
}

function send(g) {
  if (G !== g || !CTX) return;
  G = null;
  SENT++;
  const ua = navigator.userAgent || "";
  const out = {
    on: g.on,
    from: g.from,
    ms: Math.round(g.last - g.t0),
    ev: g.ev,
    order: g.order.join(" "),
    dx: g.mx ?? 0,
    maxdx: g.dx,
    maxdy: g.dy,
    moveCancelable: g.moveCancelable,
    prevented: g.prevented.join(","),
    cancel: g.cancel,
    after: desc(g.el),
    connected: g.el.isConnected,
    swdel: !!g.el.querySelector?.(".pn-swdel"),
    swok: !!g.el.querySelector?.(".pn-swok"),
    sel: String(getSelection?.() || "").length,
    ios: (ua.match(/OS (\d+[_\d]*)/) || [])[1] || "",
    standalone: !!navigator.standalone,
    w: innerWidth,
    ver: (String(import.meta.url).match(/\/([0-9][^/]*)\/hv-debug\.js/) || [])[1] || "",
  };
  CTX.ws("client_log", { data: JSON.stringify(out).slice(0, 2900) }).catch(() => {});
}
