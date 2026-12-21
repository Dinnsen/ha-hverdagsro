/* Hverdagsro – the record player, the same on Musik and in a room's Nu spiller (0.37.0).
   deck()       the wooden deck: the album's picture turns in the middle of the record, its sleeve lies half under it,
                the arm moves inwards as the song plays; the next song slides its record out of the sleeve.
   knob()       the volume as a knob (a group's speakers are turned together, each keeping its share).
   speakerPic() a speaker's picture: the icon the family gave it in Home Assistant when it is from an icon pack
                (phu:…, hue:… – read from the pack itself, so it also works in the home-screen app).
   The module also keeps the arm, the time and the line of every record player on the page moving, once a second. */
import { esc } from "./hv-core.js";
import { own } from "./hv-text.js";
import { playerName } from "./hv-rooms.js";

const F_VOLUME_SET = 4;
const held = {}; // entity → { v, until }: the volume just set, until Home Assistant says the same
const swaps = {}; // player → { key, n }: how many songs it has changed while the page was open

export const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export function position(s) {
  const a = s?.attributes || {};
  if (a.media_position == null) return 0;
  let p = Number(a.media_position);
  if (s.state === "playing" && a.media_position_updated_at) p += (Date.now() - new Date(a.media_position_updated_at)) / 1000;
  return Math.max(0, Math.min(Number(a.media_duration) || p, p));
}
const share = (s) => {
  const dur = Number(s?.attributes?.media_duration) || 0;
  return dur ? Math.min(1, position(s) / dur) : 0.3;
};
const armDeg = (s) => (s?.state === "playing" ? 7 + 20 * share(s) : -8).toFixed(1);

/* pic: a function that draws the album's picture ("" for none), called once for the sleeve and once for the label. */
export function deck(ctx, id, pic) {
  const s = ctx.hass.states[id], a = s?.attributes || {};
  const key = `${a.media_title || ""}|${a.media_artist || ""}`;
  const w = (swaps[id] ||= { key, n: 0 });
  if (w.key !== key) {
    w.key = key;
    w.n++;
  }
  const art = pic?.() || "";
  return `<div class="dk${s?.state === "playing" ? " on" : ""}${w.n ? (w.n % 2 ? " dk-sa" : " dk-sb") : ""}" data-dk="${esc(id)}" aria-hidden="true">${art ? `<div class="dk-slv">${art}</div>` : ""}<div class="dk-plat"></div><div class="dk-rec"><div class="dk-turn"><div class="dk-lab">${art ? pic() : ""}</div></div><div class="dk-gl"></div><i class="dk-pin"></i></div><i class="dk-base"></i><div class="dk-arm" style="transform:rotate(${armDeg(s)}deg)"><i></i><b></b><u></u></div><span class="dk-led"></span></div>`;
}

/* ------------------------------------------------------------------ the volume */
export const holdVol = (id, v) => (held[id] = { v, until: Date.now() + 5000 });
export function volOf(ctx, id) {
  const s = ctx.hass.states[id];
  const local = held[id] && held[id].until > Date.now() ? held[id].v : null;
  return local ?? (s?.attributes?.volume_level != null ? Math.round(s.attributes.volume_level * 100) : null);
}
export function setVol(ctx, id, v) {
  holdVol(id, v);
  return ctx.call("media_player", "volume_set", { entity_id: id, volume_level: Math.max(0, Math.min(1, v / 100)) });
}
const canVol = (ctx, id) => ((ctx.hass.states[id]?.attributes?.supported_features || 0) & F_VOLUME_SET) === F_VOLUME_SET && volOf(ctx, id) != null;
const together = (ctx, ids) => Math.round(ids.reduce((sum, id) => sum + (volOf(ctx, id) || 0), 0) / (ids.length || 1));
/* One knob for several speakers: each moves by the same share. */
function setVols(ctx, ids, v) {
  if (ids.length < 2) return setVol(ctx, ids[0], v);
  const avg = together(ctx, ids);
  return Promise.all(ids.map((id) => setVol(ctx, id, Math.max(0, Math.min(100, Math.round(avg < 1 ? v : ((volOf(ctx, id) || 0) * v) / avg))))));
}
export const knob = own("deck", (ctx, wanted) => {
  const ids = wanted.filter((id) => canVol(ctx, id));
  if (!ids.length) return "";
  const vol = together(ctx, ids);
  const a0 = 135, a1 = 405, a = a0 + (vol / 100) * 270, PI = Math.PI / 180;
  const p = (ang, r) => [50 + r * Math.cos(ang * PI), 50 + r * Math.sin(ang * PI)];
  const arc = (from, to, r) => {
    const [x0, y0] = p(from, r), [x1, y1] = p(to, r);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  const name = ids.map((id) => playerName(ctx, id)).join(" + ");
  return `<div class="dk-kw" data-drag data-ids="${esc(ids.join(","))}" data-name="${esc(name)}"><svg viewBox="0 0 100 100" aria-hidden="true"><path class="dk-kt" d="${arc(a0, a1, 44)}" fill="none" stroke-width="7" stroke-linecap="round"/>${vol > 0 ? `<path class="dk-kf" d="${arc(a0, Math.max(a0 + 0.5, a), 44)}" fill="none" stroke-width="7" stroke-linecap="round"/>` : ""}</svg>
    <div class="dk-kr"><div class="dk-kn" style="transform:rotate(${(a - 270).toFixed(1)}deg)"><span></span></div><b>${vol}</b></div>
    <input class="dk-sr" type="range" min="0" max="100" value="${vol}" data-in="dk-vol" data-ids="${esc(ids.join(","))}" aria-label="${esc(ctx.t("Lydstyrke på {name}", { name }))}" aria-valuetext="${esc(ctx.t("{n} procent", { n: vol }))}"></div>`;
});

/* ------------------------------------------------------------------ a speaker's picture */
const icons = new Map(); // "phu:sonos-one" → a blob url | "wait" | "" (there is none)
let looked = null;
const packOf = (set) => window.customIcons?.[set]?.getIcon || window.customIconsets?.[set] || null;
/* The icon packs are dashboard resources: Home Assistant loads them with a dashboard, so a page opened on its own
   (or the home-screen app) has to load them itself. Only files that call themselves icons. */
async function loadPacks(ctx, set) {
  looked ||= ctx.hass.callWS({ type: "lovelace/resources" }).catch(() => []);
  for (const r of (await looked) || []) {
    if (packOf(set)) return;
    const url = String(r?.url || "");
    if (!/icon[^/]*\.js(\?|$)/i.test(url) || !url.startsWith("/")) continue;
    try {
      await import(/* @vite-ignore */ url);
    } catch (err) {
      /* a pack that cannot be loaded */
    }
  }
}
async function readIcon(ctx, name) {
  const [set, ...rest] = name.split(":");
  if (!packOf(set)) await loadPacks(ctx, set);
  const got = await packOf(set)?.(rest.join(":"));
  if (!got?.path) return "";
  const attr = (v) => String(v).replace(/[^\w\s.,+\-]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${attr(got.viewBox || "0 0 24 24")}" width="240" height="240"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="4" y1="2" x2="20" y2="22"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#D9D3F2"/><stop offset="1" stop-color="#9C92C9"/></linearGradient></defs><g fill="url(#g)"><path d="${attr(got.path)}"/>${got.secondaryPath ? `<path d="${attr(got.secondaryPath)}" opacity=".5"/>` : ""}</g></svg>`;
  return URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
}
/* "" until the picture is there (the page is then drawn again), and when the speaker has none of its own. */
export function speakerPic(ctx, id) {
  const name = String(ctx.hass.states[id]?.attributes?.icon || ctx.hass.entities?.[id]?.icon || "");
  if (!/^[a-z0-9_-]+:[\w-]+$/i.test(name) || /^(mdi|hass|hassio):/.test(name)) return "";
  const have = icons.get(name);
  if (have === undefined) {
    icons.set(name, "wait");
    readIcon(ctx, name)
      .catch(() => "")
      .then((url) => {
        icons.set(name, url || "");
        if (url) ctx.render();
      });
  }
  return have && have !== "wait" ? `<img class="dk-spk" src="${esc(have)}" alt="">` : "";
}

/* ------------------------------------------------------------------ in place: the clock and the knob */
const idsOf = (el) => (el.dataset.ids || "").split(",").filter(Boolean);
const volOfKnob = (kw) => +(kw.querySelector(".dk-sr")?.value ?? -1);
const inputs = {
  "dk-vol": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    return Promise.resolve(setVols(ctx, idsOf(el), +el.value)).then(() => ctx.render(true));
  },
  "dk-seek": (el, ev, ctx) => {
    const card = el.closest(".dk-card"), t = card?.querySelector(".dk-pos"), f = card?.querySelector(".dk-fill");
    if (t) t.textContent = mmss(+el.value);
    if (f) f.style.width = ((+el.value / (+el.max || 1)) * 100).toFixed(2) + "%";
    if (ev.type === "change") return ctx.call("media_player", "media_seek", { entity_id: el.dataset.id, seek_position: +el.value });
  },
};
function tick(ctx) {
  if (!ctx.hass || (typeof document !== "undefined" && document.hidden)) return;
  for (const el of ctx.root.querySelectorAll(".dk.on")) {
    const s = ctx.hass.states[el.dataset.dk];
    if (s?.state !== "playing") continue;
    const arm = el.querySelector(".dk-arm");
    if (arm) arm.style.transform = `rotate(${armDeg(s)}deg)`;
    const card = el.closest(".dk-card"), seek = card?.querySelector(".dk-seek");
    if (!card || (seek && ctx.root.activeElement === seek)) continue;
    const at = position(s), t = card.querySelector(".dk-pos"), f = card.querySelector(".dk-fill");
    if (t) t.textContent = mmss(at);
    if (f) f.style.width = (share(s) * 100).toFixed(2) + "%";
    if (seek) seek.value = Math.round(at);
  }
}
function init(ctx) {
  const root = ctx.root;
  if (root.__dk) return;
  root.__dk = true;
  setInterval(() => tick(ctx), 1000);
  let g = null;
  const val = (kw, e) => {
    const r = kw.getBoundingClientRect(), x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    let a = (Math.atan2(y, x) * 180) / Math.PI;
    a = ((a - 135) % 360 + 360) % 360;
    if (a > 270) a = a > 315 ? 0 : 270;
    return Math.round((a / 270) * 100);
  };
  const ang = (kw, e) => {
    const r = kw.getBoundingClientRect();
    return (Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180) / Math.PI;
  };
  /* 0.74.3: while the knob is turned, the level stands big above it (the finger covers the knob's own number) */
  const big = {
    show(kw, v) {
      let el = root.querySelector(".dk-big");
      if (!el) {
        el = document.createElement("div");
        el.className = "dk-big";
        el.setAttribute("aria-hidden", "true");
        el.innerHTML = `<div class="dk-bn"><b></b><i>%</i></div><div class="dk-bb"><span></span></div><small></small>`;
        (root.querySelector(".hv-app") || root).appendChild(el);
      }
      clearTimeout(el._t);
      const r = kw.getBoundingClientRect(), H = 150, vh = window.visualViewport?.height || innerHeight;
      // above the knob (the finger is on it); under it when there is no room above
      const top = r.top - H - 22 >= 64 ? r.top - H - 22 : Math.min(vh - H - 12, r.bottom + 22);
      el.style.top = `${Math.round(Math.max(12, top))}px`;
      el.querySelector("small").textContent = kw.dataset.name || "";
      el.classList.add("on");
      big.set(el, v);
    },
    set(el, v) {
      el ||= root.querySelector(".dk-big");
      if (!el) return;
      const b = el.querySelector(".dk-bn b");
      if (b.textContent !== String(v)) {
        b.textContent = v;
        el.classList.remove("bump");
        void el.offsetWidth;
        el.classList.add("bump");
      }
      el.querySelector(".dk-bb span").style.width = `${v}%`;
      el.style.setProperty("--dk-lv", v / 100);
    },
    hide() {
      const el = root.querySelector(".dk-big");
      if (!el) return;
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove("on"), 650);
    },
  };
  const paint = (kw, v) => {
    if (g?.kw === kw) big.set(null, v);
    const b = kw.querySelector(".dk-kr b");
    if (b) b.textContent = v;
    const kn = kw.querySelector(".dk-kn");
    if (kn) kn.style.transform = `rotate(${(135 + v * 2.7 - 270).toFixed(1)}deg)`;
  };
  /* One turn of the knob, from a finger (touch events) or a mouse/pen (pointer events). A finger is followed by its
     touch events: on iPhone, pointer events inside the panel were taken over by the page (pointercancel) before the
     knob moved, so the knob never turned (0.63.8). */
  const begin = (kw, p, id) => {
    const v0 = volOfKnob(kw);
    g = { kw, ids: idsOf(kw), pid: id, v: v0 >= 0 ? v0 : val(kw, p), v0, a: ang(kw, p), turn: 0 };
    ctx._busy = true;
    big.show(kw, g.v);
  };
  const turn = (p) => {
    const a = ang(g.kw, p), r = g.kw.getBoundingClientRect();
    // too near the middle, the angle means nothing
    if (Math.hypot(p.clientX - (r.left + r.width / 2), p.clientY - (r.top + r.height / 2)) < r.width * 0.12) return;
    g.turn += ((a - g.a + 540) % 360) - 180;
    g.a = a;
    const base = g.v0 >= 0 ? g.v0 : 0, v = Math.max(0, Math.min(100, Math.round(base + g.turn / 2.7)));
    // past the ends it stops there, and turning back moves it at once
    g.turn = Math.max(-base * 2.7, Math.min((100 - base) * 2.7, g.turn));
    g.v = v;
    paint(g.kw, v);
  };
  const finish = () => {
    const x = g;
    g = null;
    ctx._busy = false;
    big.hide();
    // what was turned counts, also when the browser cancels the gesture
    if (x.v !== x.v0) Promise.resolve(setVols(ctx, x.ids, x.v)).then(() => ctx.render(true));
    else ctx.render(true);
  };
  // fingers
  root.addEventListener(
    "touchstart",
    (e) => {
      const kw = e.target.closest?.(".dk-kw");
      if (!kw) return;
      if (e.cancelable) e.preventDefault();
      if (g || e.changedTouches.length !== 1) return;
      const t = e.changedTouches[0];
      begin(kw, t, `t${t.identifier}`);
    },
    { passive: false },
  );
  const touchOf = (e) => (g ? [...e.changedTouches].find((t) => `t${t.identifier}` === g.pid) : null);
  root.addEventListener(
    "touchmove",
    (e) => {
      const t = touchOf(e);
      if (!t) return;
      if (e.cancelable) e.preventDefault();
      turn(t);
    },
    { passive: false },
  );
  const touchEnd = (e) => {
    const t = touchOf(e);
    if (!t) return;
    turn(t);
    finish();
  };
  root.addEventListener("touchend", touchEnd);
  root.addEventListener("touchcancel", touchEnd);
  // a mouse or a pen (a finger's pointer events are left to the touch events above)
  root.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" || (e.button != null && e.button > 0)) return;
    const kw = e.target.closest?.(".dk-kw");
    if (!kw || g) return;
    e.preventDefault();
    begin(kw, e, `p${e.pointerId}`);
    try {
      kw.setPointerCapture(e.pointerId);
    } catch (err) {
      /* not capturable */
    }
  });
  root.addEventListener("pointermove", (e) => {
    if (g && g.pid === `p${e.pointerId}`) turn(e);
  });
  const up = (e) => {
    if (g && g.pid === `p${e.pointerId}`) finish();
  };
  root.addEventListener("pointerup", up);
  root.addEventListener("pointercancel", up);
}

const css = `
/* the player's card: dark in both themes, tinted by the album's own colour */
.dk-card { container-type: inline-size; box-sizing: border-box; min-width: 0; border-radius: 28px; padding: 14px; color: #F1EFFA; background: #1C1A2B linear-gradient(180deg, color-mix(in srgb, var(--tvc1, #6E4AFF) 40%, #15121F), #1C1A2B 64%); box-shadow: 0 18px 40px rgba(15,10,30,.28); }
.dk-in { display: flex; flex-direction: column; gap: 16px; }
.dk-stage { min-width: 0; width: 100%; max-width: 460px; margin: 0 auto; }
.dk-side { min-width: 0; display: flex; flex-direction: column; gap: 14px; }
.dk { position: relative; width: 100%; aspect-ratio: 330 / 244; border-radius: 18px; overflow: hidden; background: repeating-linear-gradient(176deg, rgba(255,225,190,.07) 0 2px, rgba(0,0,0,0) 2px 9px), linear-gradient(160deg, #6A462D, #3A2516); box-shadow: inset 0 1px 0 rgba(255,255,255,.14), 0 10px 24px rgba(0,0,0,.4); }
.dk-slv { position: absolute; left: 4.2%; top: 14.8%; width: 43%; aspect-ratio: 1; border-radius: 4px; overflow: hidden; transform: rotate(-7deg); box-shadow: 0 8px 18px rgba(0,0,0,.55); }
.dk-slv .cover, .dk-lab .cover { width: 100%; height: 100%; display: block; object-fit: cover; border-radius: 0; }
.dk-plat { position: absolute; left: 33.9%; top: 9%; width: 60.6%; aspect-ratio: 1; border-radius: 50%; background: radial-gradient(circle closest-side, #2B2733 0 94%, rgba(0,0,0,0) 94.5%), repeating-conic-gradient(#B9B4C6 0 2.5deg, #6F6A7E 2.5deg 5deg); box-shadow: 0 8px 16px rgba(0,0,0,.5); }
.dk-rec { position: absolute; left: 37%; top: 13.1%; width: 54.5%; aspect-ratio: 1; }
.dk-turn { width: 100%; height: 100%; border-radius: 50%; background: radial-gradient(circle closest-side, rgba(0,0,0,0) 0 54%, rgba(0,0,0,.5) 54.5% 55.5%, rgba(0,0,0,0) 56% 76%, rgba(0,0,0,.5) 76.5% 77.5%, rgba(0,0,0,0) 78%), repeating-radial-gradient(circle, #17151C 0 1.2px, #24212B 1.2px 2.4px); box-shadow: inset 0 0 0 2px #0D0C11; animation: dkspin 3.2s linear infinite; animation-play-state: paused; }
.dk.on .dk-turn { animation-play-state: running; }
@keyframes dkspin { to { transform: rotate(360deg) } }
.dk-lab { position: absolute; inset: 28%; border-radius: 50%; overflow: hidden; background: radial-gradient(circle at 40% 35%, #FFE2B0, #F2B865); box-shadow: 0 0 0 3px #0D0C11; }
.dk-gl { position: absolute; inset: 0; border-radius: 50%; background: conic-gradient(from 20deg, rgba(255,255,255,0) 0 8%, rgba(255,255,255,.13) 13%, rgba(255,255,255,0) 20% 56%, rgba(255,255,255,.1) 63%, rgba(255,255,255,0) 70%); pointer-events: none; }
.dk-pin { position: absolute; left: 47.5%; top: 47.5%; width: 5%; height: 5%; border-radius: 50%; background: #E9E6F2; box-shadow: 0 1px 3px rgba(0,0,0,.7); }
.dk-base { position: absolute; left: 86.1%; top: 5.7%; width: 12.1%; aspect-ratio: 1; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #FAF9FC, #A8A3B7); box-shadow: 0 3px 6px rgba(0,0,0,.45); }
.dk-arm { position: absolute; left: 91.2%; top: 13.9%; width: 1.8%; height: 52.5%; transform-origin: 50% 0; transition: transform 1.1s cubic-bezier(.45,0,.25,1); }
.dk-arm i { position: absolute; left: -67%; top: -20%; width: 233%; height: 15.6%; border-radius: 4px; background: linear-gradient(90deg, #8E889E, #D5D1DF, #8E889E); }
.dk-arm b { position: absolute; left: 0; top: -6%; width: 100%; height: 100%; border-radius: 3px; background: linear-gradient(90deg, #F4F2F8, #A8A3B7); box-shadow: 3px 4px 4px rgba(0,0,0,.35); }
.dk-arm u { position: absolute; left: -83%; bottom: -3%; width: 267%; height: 18.7%; border-radius: 4px; background: #6E4AFF; }
.dk-led { position: absolute; left: 5.4%; bottom: 6.5%; width: 8px; height: 8px; border-radius: 50%; background: #8A5A3A; }
.dk.on .dk-led { background: #3CCB83; box-shadow: 0 0 6px #3CCB83; }
/* the next song: its sleeve is laid on the wood and the record slides out */
.dk-sa .dk-slv { animation: dkslva .7s ease-out; } .dk-sb .dk-slv { animation: dkslvb .7s ease-out; }
.dk-sa .dk-rec { animation: dkreca .9s cubic-bezier(.2,.8,.3,1); } .dk-sb .dk-rec { animation: dkrecb .9s cubic-bezier(.2,.8,.3,1); }
@keyframes dkslva { from { transform: rotate(-7deg) translateY(-46px); opacity: 0 } } @keyframes dkslvb { from { transform: rotate(-7deg) translateY(-46px); opacity: 0 } }
@keyframes dkreca { from { transform: translateX(-46%) scale(.94); opacity: 0 } 35% { opacity: 1 } } @keyframes dkrecb { from { transform: translateX(-46%) scale(.94); opacity: 0 } 35% { opacity: 1 } }
/* title, knob, time */
.dk-row { display: flex; align-items: center; gap: 14px; }
.dk-txt { flex: 1; min-width: 0; }
.dk-txt > b { display: block; font-family: var(--font-display); font-size: 22px; font-weight: 800; line-height: 1.15; letter-spacing: -.4px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.dk-txt > span { display: block; margin-top: 3px; font-size: 14px; font-weight: 500; color: #CFCBE0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dk-bar { margin-top: 8px; }
.dk-line { position: relative; height: 18px; }
.dk-line::before, .dk-fill { content: ""; position: absolute; left: 0; top: 6px; height: 6px; border-radius: 3px; background: rgba(255,255,255,.16); }
.dk-line::before { width: 100%; } .dk-fill { background: #fff; pointer-events: none; }
.dk-seek { position: absolute; left: 0; top: -13px; width: 100%; height: 44px; margin: 0; opacity: 0; cursor: pointer; }
.dk-line:focus-within { outline: 2px solid #2CC4B8; outline-offset: 2px; border-radius: 6px; }
.dk-time { display: flex; justify-content: space-between; font-size: 12px; font-weight: 600; color: #CFCBE0; font-variant-numeric: tabular-nums; }
.dk-live { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 700; } .dk-live i { width: 8px; height: 8px; border-radius: 50%; background: #FF4D4D; }
.dk-ctl { display: flex; align-items: center; justify-content: space-between; padding: 0 4px; }
.dk-ctl.few { justify-content: space-evenly; }
.dk-b { position: relative; width: 46px; height: 46px; flex: none; border: 0; border-radius: 50%; background: rgba(255,255,255,.1); color: inherit; display: grid; place-items: center; cursor: pointer; transition: background .2s, transform .15s; }
.dk-b.big { width: 50px; height: 50px; }
.dk-b .ic { width: 20px; height: 20px; } .dk-b small { position: absolute; font-size: 8px; font-weight: 800; }
.dk-b.sel { background: #F1EFFA; color: #1B1530; }
.dk-pp { width: 66px; height: 66px; flex: none; border: 0; border-radius: 50%; background: #F1EFFA; color: #1B1530; display: grid; place-items: center; box-shadow: 0 8px 18px rgba(0,0,0,.4); cursor: pointer; transition: transform .15s; }
.dk-pp .ic { width: 28px; height: 28px; fill: currentColor; }
.dk-b:active, .dk-pp:active { transform: scale(.94); }
.dk-tools { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 6px; }
.dk-tool { height: 62px; min-width: 0; border: 0; border-radius: 16px; padding: 0 2px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; background: rgba(255,255,255,.1); color: inherit; font: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer; transition: background .2s; }
.dk-tool .ic { width: 20px; height: 20px; flex: none; } .dk-tool span { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dk-tool[aria-pressed="true"] { background: #F1EFFA; color: #1B1530; }
/* 0.74.3: the level, big, while the knob is turned */
.dk-big { position: fixed; z-index: 60; left: 50%; width: min(300px, 82vw); height: 150px; box-sizing: border-box; padding: 14px 20px 16px; border-radius: 30px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; pointer-events: none; color: #fff; background: rgba(22,18,36,.88); box-shadow: 0 24px 60px rgba(10,6,24,.45), inset 0 1px 0 rgba(255,255,255,.1); opacity: 0; transform: translate(-50%, 14px) scale(.86); transition: opacity .22s ease, transform .32s cubic-bezier(.2,1.4,.4,1); }
.dk-big.on { opacity: 1; transform: translate(-50%, 0) scale(1); }
.dk-bn { display: flex; align-items: baseline; gap: 2px; line-height: .9; } .dk-bn b { font-size: 76px; font-weight: 800; letter-spacing: -3px; font-variant-numeric: tabular-nums; color: #fff; text-shadow: 0 0 calc(10px + var(--dk-lv, .5) * 26px) rgba(255,159,90,calc(.15 + var(--dk-lv, .5) * .5)); } .dk-bn i { font-style: normal; font-size: 30px; font-weight: 700; opacity: .7; }
.dk-big.bump .dk-bn b { animation: dkbump .18s ease-out; }
.dk-bb { width: 100%; height: 8px; border-radius: 4px; background: rgba(255,255,255,.14); overflow: hidden; } .dk-bb span { display: block; height: 100%; border-radius: 4px; background: linear-gradient(90deg, #8E7BFF, #FF9F5A); transition: width .12s linear; }
.dk-big small { font-size: 12px; font-weight: 600; opacity: .7; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@keyframes dkbump { from { transform: scale(1.08); } to { transform: scale(1); } }
@media (prefers-reduced-motion: reduce) { .dk-big, .dk-big.on { transition: opacity .15s; transform: translate(-50%, 0); } .dk-big.bump .dk-bn b { animation: none; } }
.dk-kw { position: relative; width: 104px; height: 104px; flex: none; touch-action: none; cursor: grab; }
.dk-kw svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.dk-kt { stroke: #3A3553; } .dk-kf { stroke: #8B6CFF; }
.dk-kr { position: absolute; inset: 15px; border-radius: 50%; background: radial-gradient(circle at 38% 28%, #FFFFFF, #E9E6F2 48%, #C9C4D8); box-shadow: 0 6px 14px rgba(0,0,0,.45); color: #1B1530; }
.dk-kn { position: absolute; inset: 0; transition: transform .3s ease; }
.dk-kn span { position: absolute; left: calc(50% - 2.5px); top: 5px; width: 5px; height: 14px; border-radius: 3px; background: #6E4AFF; }
.dk-kr b { position: absolute; inset: 0; display: grid; place-items: center; font-size: 22px; font-weight: 900; }
.dk-sr { position: absolute; width: 1px; height: 1px; opacity: 0; overflow: hidden; }
.dk-kw:focus-within .dk-kr { box-shadow: 0 0 0 3px #8B6CFF; }
.dk-card button:focus-visible { outline: 2px solid #2CC4B8; outline-offset: 2px; }
@container (min-width: 560px) {
  .dk-in { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 22px; align-items: center; padding: 10px; }
  .dk-stage { max-width: none; }
  .dk-in:not(.idle) .dk-row { flex-direction: column; align-items: stretch; gap: 0; }
  .dk-in:not(.idle) .dk-txt { display: contents; }
  .dk-in:not(.idle) .dk-txt > b { order: 1; font-size: 28px; } .dk-in:not(.idle) .dk-txt > span { order: 2; font-size: 16px; }
  .dk-in:not(.idle) .dk-kw { order: 3; align-self: center; margin: 18px 0 8px; } .dk-in:not(.idle) .dk-bar { order: 4; }
}
/* a speaker's picture on a dark well */
.dk-spk { display: block; width: 100%; height: 100%; object-fit: contain; }
.dk-well { display: grid; place-items: center; overflow: hidden; background: radial-gradient(circle at 50% 42%, #37324F, #1F1C2E 74%); color: #E3DEF5; }
@media (prefers-reduced-motion: reduce) { .dk-turn, .dk-sa .dk-slv, .dk-sb .dk-slv, .dk-sa .dk-rec, .dk-sb .dk-rec { animation: none !important; } .dk-arm, .dk-kn { transition: none; } }
`;
const en = { "Lydstyrke på {name}": "Volume on {name}", "{n} procent": "{n} percent" };

export default { id: "deck", views: {}, acts: {}, inputs, css, en, init };
