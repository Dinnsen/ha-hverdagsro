/* Hverdagsro – page changes: the house at the top glides and zooms between the front page and the other pages, the
   page before fades out as the new one rises into place.

     before(panel)        just before a new page is drawn: where everything is now (null: change without an animation)
     keepOld(main, html)  puts the new page in front of the old one, which stays on top until it has faded out
     after(panel, snap)   the new page is in place: everything moves from where it was

   Everything is transform and opacity (FLIP), so it stays smooth on a phone. Without motion (the system's "reduce
   motion") nothing here runs. The page before never lives longer than LIFE ms; the panel doesn't patch the page
   meanwhile. */

const EASE = "cubic-bezier(.22,.76,.18,1)"; // things that arrive
const GLIDE = "cubic-bezier(.42,.02,.12,1)"; // the house, and the page that follows it
const T = 680;
const LIFE = 430;
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rectOf = (el) => {
  if (!el || el.hidden) return null;
  const r = el.getBoundingClientRect();
  return r.width && r.height ? r : null;
};
const play = (el, frames, opts) => {
  try {
    return el?.animate ? el.animate(frames, { duration: T, easing: EASE, ...opts }) : null;
  } catch (err) {
    return null;
  }
};

/* A copy of a few pieces inside a copy of their frames, so their styles still fit when the page's own classes change. */
function nest(frames, kids) {
  let el = null, inner = null;
  for (const f of frames) {
    const c = f.cloneNode(false);
    c.removeAttribute("id");
    if (inner) inner.appendChild(c);
    else el = c;
    inner = c;
  }
  for (const k of kids) inner.appendChild(k);
  for (const x of el.querySelectorAll("[id]")) if (!(x instanceof SVGElement)) x.removeAttribute("id");
  el.classList.add("hv-was");
  el.setAttribute("aria-hidden", "true");
  el.inert = true;
  return el;
}

let cur = null;
const drop = () => {
  const c = cur;
  cur = null;
  if (!c) return;
  clearTimeout(c.t);
  for (const el of c.els) el.remove();
  for (const f of c.done) f();
};
/* The page before is still fading out. */
export const busy = () => !!cur;

export function before(panel) {
  drop();
  const ctx = panel.ctx, main = ctx.$("main"), old = main?.querySelector(":scope > .view");
  if (!old || !old.animate || reduced() || document.visibilityState === "hidden") return null;
  const app = ctx.$("app"), hero = ctx.$("hero"), box = ctx.$("hf"), wrap = hero.querySelector(".wrap"), info = ctx.$("hf-info"), greet = ctx.$("greet"), first = ctx.$("hf-first");
  const mode = app.classList.contains("hf-home") ? "home" : app.classList.contains("hf-sub") ? "sub" : "";
  const s = { old, rect: old.getBoundingClientRect(), mode, house: mode && rectOf(ctx.$("hf-house")), hero: hero.getBoundingClientRect(), brand: rectOf(ctx.$("brand")), tabs: rectOf(app.querySelector(".tabs")), view: panel._shown, words: null, sky: null, first: null };
  if (mode) {
    s.words = nest([app, hero, wrap], [...(mode === "home" ? [greet.cloneNode(true)] : []), info.cloneNode(true)]);
    s.words.firstElementChild.style.height = `${hero.clientHeight}px`;
    const sky = box.querySelector(".hf-sky"), inn = box.querySelector(".hf-in"), fade = box.querySelector(".hf-fade");
    if (sky && inn) {
      const k = sky.cloneNode(true), cs = getComputedStyle(sky), kin = inn.cloneNode(false);
      k.style.height = cs.height;
      k.style.background = cs.backgroundImage;
      kin.style.height = getComputedStyle(inn).height;
      const arc = box.querySelector("#hf-arc");
      if (arc) kin.appendChild(arc.cloneNode(true));
      if (fade && mode === "home") kin.appendChild(Object.assign(fade.cloneNode(true), { style: "display:block" }));
      s.sky = nest([box], [k, kin]);
      s.skyH = parseFloat(cs.height) || 0;
      s.inH = inn.getBoundingClientRect().height;
    }
    const fr = rectOf(first);
    if (fr) s.first = { el: nest([app], [first.cloneNode(true)]), r: fr };
  }
  return s;
}

export function keepOld(main, snap, html) {
  const t = document.createElement("template");
  t.innerHTML = html;
  const old = snap.old;
  main.insertBefore(t.content, main.firstChild);
  for (const el of [...main.children]) if (el !== old && el !== main.firstElementChild) el.remove();
  if (old.contains(old.getRootNode().activeElement)) old.getRootNode().activeElement.blur?.();
  old.classList.remove("view-in");
  old.classList.add("hv-old");
  old.inert = true;
  old.setAttribute("aria-hidden", "true");
  cur = { els: [old], done: [], t: setTimeout(drop, LIFE + 400) };
}

export function after(panel, snap, done) {
  const ctx = panel.ctx, main = ctx.$("main"), app = ctx.$("app"), hero = ctx.$("hero"), box = ctx.$("hf");
  const old = snap.old, nw = main.querySelector(":scope > .view:not(.hv-old)");
  if (!cur || !nw) return drop();
  clearTimeout(cur.t);
  cur.t = setTimeout(drop, LIFE);
  if (done) cur.done.push(done);
  const mode = app.classList.contains("hf-home") ? "home" : app.classList.contains("hf-sub") ? "sub" : "";
  const M = main.getBoundingClientRect(), H = hero.getBoundingClientRect(), moved = snap.mode !== mode;
  // how far the page below the house moves (up to the front page's smaller pages, down on the way home)
  const dy = snap.mode && mode ? clamp(snap.hero.bottom - H.bottom, -360, 360) : 0;
  const lift = dy || (snap.mode !== mode ? 18 : 12);

  // the page before: where it was, following the house on its way out
  const r = snap.rect;
  Object.assign(old.style, { position: "absolute", left: `${r.left - M.left}px`, top: `${r.top - M.top}px`, width: `${r.width}px`, height: `${Math.max(0, Math.min(r.height, innerHeight - r.top))}px`, margin: 0, overflow: "hidden", animation: "none" });
  play(old, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateY(${-dy * 0.55}px)` }], { duration: dy ? 210 : LIFE * 0.8, fill: "forwards", easing: "ease-out" });
  if (snap.first) {
    const f = snap.first.el, q = snap.first.r;
    Object.assign(f.style, { position: "absolute", left: `${q.left - M.left}px`, top: `${q.top - M.top}px`, width: `${q.width}px`, height: "auto" });
    f.classList.add("hv-was1");
    main.appendChild(f);
    cur.els.push(f);
    play(f, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateY(${-dy * 0.55}px)` }], { duration: 210, fill: "forwards", easing: "ease-out" });
  }
  // the new page
  nw.style.animation = "none";
  const rise = [{ opacity: 0, transform: `translateY(${lift * (dy ? 0.8 : 1)}px)` }, { opacity: 0, offset: dy ? 0.12 : 0.02 }, { opacity: 1, offset: dy ? 0.55 : 0.7 }, { opacity: 1, transform: "none" }];
  play(nw, rise, { duration: dy ? T : 440, easing: dy ? GLIDE : EASE });
  const first = ctx.$("hf-first");
  if (mode === "home" && rectOf(first)) play(first, rise, { duration: dy ? T : 440, easing: dy ? GLIDE : EASE });
  // the house: from where it was, and the size it had
  const hs = ctx.$("hf-house"), to = mode && rectOf(hs);
  if (to && snap.house) {
    const a = snap.house, k = a.width / to.width, y0 = clamp(a.top - to.top, -420, 420);
    if (Math.abs(y0) > 1 || Math.abs(a.left - to.left) > 1 || Math.abs(k - 1) > 0.005) {
      const inn = box.querySelector(".hf-in"), hs0 = hs.style.transformOrigin;
      hs.style.transformOrigin = "0 0";
      if (snap.inH > inn.getBoundingClientRect().height) inn.style.height = `${snap.inH}px`;
      const move = [{ transform: `translate(${a.left - to.left}px,${y0}px) scale(${k})` }, { transform: "none" }];
      const an = play(hs, move, { easing: GLIDE });
      // 0.74.3: the occasion's decorations (stars in the windows …) are a layer of their own over the house: they move
      // with it, or they stood still while the house slid in under them
      const py = box.querySelector(".hf-pynt"), py0 = py?.style.transformOrigin;
      if (py) {
        py.style.transformOrigin = "0 0";
        play(py, move, { easing: GLIDE });
      }
      // a breath of zoom on the way
      if (Math.abs(y0) > 40) {
        const breath = [{ transform: "none" }, { transform: "scale(1.09)", offset: 0.4 }, { transform: "none" }];
        play(ctx.$("hf-frame"), breath, { duration: T + 60, easing: "ease-in-out" });
        const pf = py?.querySelector(".hf-frame");
        if (pf) play(pf, breath, { duration: T + 60, easing: "ease-in-out" });
      }
      const end = () => {
        inn.style.height = "";
        hs.style.transformOrigin = hs0;
        if (py) py.style.transformOrigin = py0;
      };
      if (an) an.onfinish = an.oncancel = end;
      else end();
    }
  } else if (to) play(box, [{ opacity: 0 }, { opacity: 1 }], { duration: 480 });
  else if (snap.house) {
    // the new page has no house: it lets the page shine through
    box.hidden = false;
    box._leaving = true;
    app.classList.add("hf-leave");
    play(box, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-24px)" }], { duration: LIFE, fill: "none", easing: "ease-out" });
    cur.done.push(() => {
      box._leaving = false;
      app.classList.remove("hf-leave");
      if (!app.classList.contains("hf")) box.hidden = true;
    });
  }
  if (snap.sky && mode && moved) {
    box.insertBefore(snap.sky, box.querySelector(".hf-in"));
    cur.els.push(snap.sky);
    play(snap.sky, [{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: "forwards", easing: "ease-in-out" });
  }
  // the words: the old ones out, the new ones in
  if (snap.words) {
    hero.appendChild(snap.words);
    cur.els.push(snap.words);
    play(snap.words, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateY(${-dy * 0.3}px)` }], { duration: 200, fill: "forwards", easing: "ease-out" });
  }
  if (mode) {
    const ws = [ctx.$("hf-info"), ...(mode === "home" ? [ctx.$("greet")] : [])];
    if (mode === "home" && moved) {
      // the sun's path and the cars' bars come last; the cars' row follows the page below it
      for (const id of ["hf-arc", "hf-hot"]) play(ctx.$(id), [{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 240, fill: "backwards" });
      if (dy) play(app.querySelector("#hf-info .hf-cars"), [{ transform: `translateY(${dy * 0.8}px)` }, { transform: "none" }], { easing: GLIDE });
    }
    for (const w of ws) play(w, [{ opacity: 0, transform: `translateY(${clamp(dy * 0.12, -30, 30) || 6}px)` }, { opacity: 1, transform: "none" }], { duration: 420, delay: snap.words ? 110 : 0, fill: "backwards" });
  }
  // the logo makes room for "back", and the tabs follow the house
  const b = ctx.$("brand"), br = rectOf(b);
  if (br && snap.brand && Math.abs(br.left - snap.brand.left) > 1) play(b, [{ transform: `translateX(${snap.brand.left - br.left}px)` }, { transform: "none" }], { duration: 420 });
  const bk = ctx.$("hf-back");
  if (rectOf(bk) && snap.mode !== "sub") play(bk, [{ opacity: 0, transform: "scale(.5)" }, { opacity: 1, transform: "none" }], { duration: 420 });
  const tb = app.querySelector(".tabs"), tr = rectOf(tb);
  if (tr && snap.tabs && getComputedStyle(tb).position !== "fixed" && Math.abs(tr.top - snap.tabs.top) > 1) play(tb, [{ transform: `translateY(${clamp(snap.tabs.top - tr.top, -420, 420)}px)` }, { transform: "none" }], { easing: GLIDE });
}

export const css = `
/* ---------- page changes (hv-flow.js) ---------- */
.hv-app > main { position: relative; }
.view.hv-old { z-index: 3; pointer-events: none; animation: none; }
.hv-was { pointer-events: none !important; } .hv-was * { pointer-events: none !important; animation: none !important; }
.hv-app.hv-was { position: absolute !important; inset: 0; display: block !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; background: none !important; z-index: 3; }
.hv-app.hv-was > .hero { position: absolute !important; left: 0; right: 0; top: 0; box-sizing: border-box !important; padding-top: env(safe-area-inset-top, 0px); background: none !important; overflow: visible !important; }
.hv-app.hv-was .greet { display: flex !important; } .hv-app.hv-was.hv-was1 { inset: auto; z-index: 3; }
.hv-app.hv-was1 > .hf-first { box-sizing: border-box; width: 100%; }
.hf-top.hv-was { z-index: 0; }
.hv-app.hf-leave > .hero { overflow: visible; }
`;
