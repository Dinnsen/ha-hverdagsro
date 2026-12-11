/* Hverdagsro – 3D-hus (0.38.0): the household's own 3D file of the house, a true 3D doll's house per room.

   The rooms are made from the family's .glb in the browser (hv-m3-import.js: hv-m3-glb/plan/build/bake in workers)
   and kept privately on Home Assistant (model3d.py: only through signed-in requests, never in www). What is needed to
   draw them is ctx.data.model3d (validation.py):
     rooms   { room id: { rev, yaw, bytes } }   rev = the room file's name (its content's hash), yaw = the way round
     things  { "room:item": { show: 0 vis | 1 gennemsigtig | 2 skjul, dx, dz, turn } }   own corrections
     extra   { room id: [library furniture and lamps] }       lamps { lamp id: { ent } }   file { size, at, kept }
   The room page (hv-room5.js) draws a room with a 3D file here (stage3), seen at a slant from above with the near
   walls cut away; the lamps shine in their own colour and strength from Home Assistant; the layers (Lyd, Tryghed,
   Luft, Apparater) are hv-iso.js's own, drawn through this view's projection. Without WebGL, or where it is too
   slow, the room is the SVG doll's house as before (which draws the furniture and lamps the import put in
   Husbyggeren). Drawn only when something changes; one room's view at a time (the others are let go).

   Exports: cfg3, has3d, roomBin, binUrl, Pool, stage3, mebCard, lampStates, kelvinRgb, sha, put3 */
import { view3d, dragTurn } from "./hv-m3-view.js";
import { unpack } from "./hv-m3-bake.js";
import { isoRoom } from "./hv-iso.js";
import { addTexts, own } from "./hv-text.js";
import { esc } from "./hv-core.js";

/* ------------------------------------------------------------------ the settings and the room files */
export const cfg3 = (ctx) => (ctx?.data?.model3d && typeof ctx.data.model3d === "object" ? ctx.data.model3d : {});
export const room3 = (ctx, roomId) => cfg3(ctx).rooms?.[roomId] || null;
export const binUrl = (rev) => `/api/hverdagsro/model3d/room/${rev}`;

let GL_OK = null;
export function webglOk() {
  if (GL_OK != null) return GL_OK;
  try {
    const c = document.createElement("canvas");
    const g = c.getContext("webgl");
    GL_OK = !!(g && g.getExtension("OES_element_index_uint"));
    g?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch (err) {
    GL_OK = false;
  }
  return GL_OK;
}
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem("hv-m3-" + k);
      return v == null ? d : JSON.parse(v);
    } catch (err) {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem("hv-m3-" + k, JSON.stringify(v));
    } catch (err) {
      /* private mode */
    }
  },
};
export const slow = () => !!store.get("slow", false);
/* the room is drawn in 3D: it has a file, the device can, and it was not too slow here */
export function has3d(ctx, roomId) {
  const r = room3(ctx, roomId);
  if (!r || FAILED.has(r.rev)) return false;
  return webglOk() && !slow();
}

const BINS = new Map(), FAILED = new Set();
/* a room file, unpacked (kept while the page is open; the browser keeps the file itself) */
export function roomBin(ctx, rev) {
  if (BINS.has(rev)) return BINS.get(rev);
  const p = (async () => {
    const res = ctx.hass.fetchWithAuth ? await ctx.hass.fetchWithAuth(binUrl(rev)) : await fetch(binUrl(rev));
    if (!res.ok) throw new Error("room " + res.status);
    return unpack(await res.arrayBuffer());
  })();
  p.catch(() => {
    FAILED.add(rev);
    BINS.delete(rev);
  });
  BINS.set(rev, p);
  if (BINS.size > 6) BINS.delete(BINS.keys().next().value);
  return p;
}
export function forgetBin(rev) {
  BINS.delete(rev);
}
/* store a room file (parents); its name is its content's hash */
export async function put3(ctx, buf) {
  const rev = await sha(buf);
  const res = await ctx.hass.fetchWithAuth(binUrl(rev), { method: "PUT", body: buf, headers: { "Content-Type": "application/octet-stream" } });
  if (!res.ok) throw new Error("upload " + res.status);
  return { rev, bytes: buf.byteLength };
}
export async function sha(buf) {
  try {
    const d = await crypto.subtle.digest("SHA-1", buf);
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 24);
  } catch (err) {
    // no subtle crypto (plain http): a simple hash over the bytes
    const u = new Uint8Array(buf);
    let a = 0x811c9dc5, b = 0x01000193, c = u.length;
    for (let i = 0; i < u.length; i += 7) {
      a = Math.imul(a ^ u[i], 16777619) >>> 0;
      b = Math.imul(b ^ u[i], 2246822519) >>> 0;
    }
    return [a, b, c >>> 0].map((v) => v.toString(16).padStart(8, "0")).join("");
  }
}

/* ------------------------------------------------------------------ workers */
export class Pool {
  constructor(n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1))) {
    this.n = n;
    this.ws = [];
    this.busy = [];
    this.q = [];
    this.seq = 0;
    this.wait = new Map();
  }
  worker(i) {
    if (!this.ws[i]) {
      const w = new Worker(new URL("./hv-m3-work.js", import.meta.url), { type: "module" });
      w.onmessage = (ev) => {
        const m = ev.data || {}, job = this.wait.get(m.id);
        if (!job) return;
        if (m.progress != null && !("buf" in m) && !("mesh" in m) && !("summary" in m) && !m.err && !m.done) return job.progress?.(m.progress);
        this.wait.delete(m.id);
        this.busy[i] = false;
        if (m.err) {
          const e = new Error(m.msg || m.err);
          e.code = m.err;
          job.reject(e);
        } else job.resolve(m);
        this.next();
      };
      w.onerror = (ev) => {
        for (const [id, job] of this.wait) if (job.w === i) (this.wait.delete(id), job.reject(new Error(ev.message || "worker")));
        this.busy[i] = false;
      };
      this.ws[i] = w;
    }
    return this.ws[i];
  }
  /* on: a given worker (the first one holds the file) or any free one */
  run(msg, { on = null, transfer = [], progress = null } = {}) {
    return new Promise((resolve, reject) => {
      this.q.push({ msg, on, transfer, progress, resolve, reject });
      this.next();
    });
  }
  next() {
    for (let k = 0; k < this.q.length; k++) {
      const job = this.q[k];
      let i = job.on;
      if (i == null) {
        i = [...Array(this.n).keys()].find((j) => !this.busy[j]);
        if (i == null) continue;
      } else if (this.busy[i]) continue;
      this.q.splice(k--, 1);
      this.busy[i] = true;
      const id = ++this.seq;
      this.wait.set(id, { ...job, w: i });
      this.worker(i).postMessage({ ...job.msg, id }, job.transfer);
    }
  }
  stop() {
    for (const w of this.ws) w?.terminate();
    for (const job of this.wait.values()) job.reject(Object.assign(new Error("stopped"), { code: "stopped" }));
    for (const job of this.q) job.reject(Object.assign(new Error("stopped"), { code: "stopped" }));
    this.ws = [];
    this.busy = [];
    this.q = [];
    this.wait.clear();
  }
}

/* ------------------------------------------------------------------ lamps from Home Assistant */
export function kelvinRgb(k) {
  const t = Math.max(1500, Math.min(9000, k || 2700)) / 100;
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.47 * Math.log(t) - 161.12;
    b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  } else {
    r = 329.7 * (t - 60) ** -0.1332;
    g = 288.12 * (t - 60) ** -0.0755;
    b = 255;
  }
  return [r, g, b].map((v) => Math.max(0, Math.min(255, v)) / 255);
}
const COLOR = new Set(["hs", "xy", "rgb", "rgbw", "rgbww"]);
/* the entity a lamp of the 3D file follows */
export function lampEnt(ctx, L) {
  const c = cfg3(ctx).lamps?.[L.id];
  if (c && c.ent != null) return c.ent;
  return L.ent || "";
}
export function lampStates(ctx, R) {
  const ents = R.lamps.map((L) => lampEnt(ctx, L));
  const st = ents.map((e) => (e ? ctx.hass.states[e] : null));
  const anyOn = st.some((s) => s && s.state === "on");
  return R.lamps.map((L, i) => {
    const s = st[i];
    if (!s) return { on: anyOn ? 1 : 0, b: 0.6, c: kelvinRgb(2700), none: !ents[i] }; // not smart: follows the room
    const a = s.attributes || {};
    const on = s.state === "on" ? 1 : 0;
    const b = a.brightness != null ? Math.max(0.05, a.brightness / 255) : 1;
    let c = kelvinRgb(a.color_temp_kelvin || (a.color_temp ? 1e6 / a.color_temp : 2700));
    if (COLOR.has(a.color_mode) && Array.isArray(a.rgb_color)) c = a.rgb_color.map((v) => Math.max(0.04, v / 255));
    return { on, b, c, ent: ents[i], una: s.state === "unavailable" };
  });
}

/* ------------------------------------------------------------------ the room page */
const V = { room: null, rev: null, canvas: null, view: null, R: null, sig: "", aff: {}, times: [], edit: null };
const yawKey = (roomId) => "yaw:" + roomId;
export const yawOf = (ctx, roomId) => {
  const mine = store.get(yawKey(roomId), null);
  return mine != null ? mine : room3(ctx, roomId)?.yaw || 0;
};
const SHOW_A = [1, 0.32, 0];
export const showOf = (ctx, roomId, itemId) => cfg3(ctx).things?.[`${roomId}:${itemId}`]?.show || 0;

function dayOf(ctx) {
  const sun = ctx.hass.states["sun.sun"];
  const el = +(sun?.attributes?.elevation ?? (sun?.state === "above_horizon" ? 30 : -10));
  return Math.max(0, Math.min(1, (el + 4) / 22));
}

/* The room in 3D: the canvas, the layer over it, the lamp buttons and Vend. w, h: the room box (as measured). */
export const stage3 = own("m3", (ctx, room, layer, w, h) => {
  const { t } = ctx;
  const r3 = room3(ctx, room.id);
  const key = `${room.id}|${Math.round(w)}x${Math.round(h)}|${yawOf(ctx, room.id)}`;
  const A = V.aff[key];
  let over = "", hits = "";
  if (A && V.R && V.room === room.id) {
    const R = V.R, map = R.map;
    if (map) {
      try {
        const world = { aff: A, floor: R.floor, toWorld: (X, Y) => applyMap(map, X, Y) };
        over = isoRoom(ctx, room, { layer, w, h, prefix: "t3", interactive: true, world }).svg;
      } catch (err) {
        over = "";
      }
    }
    if (layer === "lys") {
      const S = lampStates(ctx, R);
      hits = R.lamps
        .map((L, i) => {
          const s = S[i];
          if (!s.ent || !ctx.hass.states[s.ent]) return "";
          const x = A[0] * L.p[0] + A[1] * L.p[1] + A[2] * L.p[2] + A[3], y = A[4] * L.p[0] + A[5] * L.p[1] + A[6] * L.p[2] + A[7];
          if (x < 0 || y < 0 || x > w || y > h) return "";
          const nm = ctx.name(s.ent);
          return `<button class="m3-hit${s.on ? " on" : ""}${s.una ? " una" : ""}" data-act="room-lamp" data-id="${esc(s.ent)}" aria-pressed="${!!s.on}" aria-label="${esc(t(s.on ? "{name}: tændt. Sluk" : "{name}: slukket. Tænd", { name: nm }))}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px"><span></span></button>`;
        })
        .join("");
    }
  }
  // the canvas keeps its drawing between patches of the page: same size attributes as it has now
  const sz = V.canvas && V.room === room.id && V.canvas.width > 0 ? ` width="${V.canvas.width}" height="${V.canvas.height}"` : "";
  const html = `<canvas class="m3-cv"${sz} data-rev="${esc(r3?.rev || "")}" data-room3="${esc(room.id)}" role="img" aria-label="${esc(t("{name} i 3D, set skråt ovenfra", { name: room.name }))}"></canvas><div class="m3-ov">${over}${hits}</div>`;
  // drawn after every render (a patched page has no after-hook): once the page is in place
  clearTimeout(V.tick);
  V.tick = setTimeout(() => after3(ctx, room, layer, key), 0);
  return { html, after: null };
});

function applyMap(m, x, y) {
  const q = m.k === 0 ? [x, y] : m.k === 1 ? [y, -x] : m.k === 2 ? [-x, -y] : [-y, x];
  return [q[0] * m.sx + m.ox, q[1] * m.sz + m.oz];
}

async function after3(ctx, room, layer, key) {
  const cv = ctx.root.querySelector(`canvas.m3-cv[data-room3="${CSS.escape(room.id)}"]`);
  if (!cv) return;
  const r3 = room3(ctx, room.id);
  if (!r3) return;
  let R;
  try {
    R = await roomBin(ctx, r3.rev);
  } catch (err) {
    console.warn("Hverdagsro: the 3D room could not be fetched; the doll's house is drawn instead");
    ctx.render(true);
    return;
  }
  if (!cv.isConnected) return;
  // a new canvas, room or file: a new view (the old one is let go)
  if (V.canvas !== cv || V.rev !== r3.rev || !V.view) {
    V.view?.dispose();
    V.view = view3d(cv, R, { pad: 1.06, dpr: 2, gain: 1.55 });
    V.canvas = cv;
    V.rev = r3.rev;
    V.room = room.id;
    V.R = R;
    V.sig = "";
    if (!V.view) {
      GL_OK = false;
      ctx.render(true);
      return;
    }
  }
  // drag sideways to turn the room any way round (kept on this device, like Vend)
  dragTurn(cv, () => (V.canvas === cv ? V.view : null), {
    onStart: () => {
      V.turning = true;
      cv.closest(".r5-room")?.classList.add("m3-turning");
    },
    onEnd: (yaw) => {
      V.turning = false;
      const q = (((yaw / (Math.PI / 2)) % 4) + 4) % 4;
      store.set(yawKey(room.id), Math.round(q * 1000) / 1000);
      cv.closest(".r5-room")?.classList.remove("m3-turning");
      V.sig = "";
      ctx.render(true);
    },
  });
  const view = V.view, S = view.S;
  if (!V.turning) S.yaw = (yawOf(ctx, room.id) * Math.PI) / 2;
  const st = lampStates(ctx, R);
  S.lamps = st.map((s) => ({ on: s.on, b: s.b, c: s.c }));
  const xray = layer !== "lys";
  const day = dayOf(ctx);
  S.gray = xray ? 0.82 : 0;
  S.tint = xray ? [0.62, 0.62, 0.68] : [1, 1, 1];
  S.amb = [0.2 + 0.5 * day, 0.2 + 0.52 * day, 0.24 + 0.5 * day];
  S.sky = [0.08 + 0.4 * day, 0.085 + 0.42 * day, 0.11 + 0.45 * day];
  S.win = day > 0.3 ? [0.42 * day, 0.6 * day, 0.75 * day] : [0.03, 0.05, 0.13];
  S.item = R.items.map((it) => SHOW_A[V.edit?.room === room.id && V.edit.show[it.id] != null ? V.edit.show[it.id] : showOf(ctx, room.id, it.id)]);
  // (the page is patched: a canvas whose size attributes were taken away is blank and must be drawn again)
  const sig = JSON.stringify([S.yaw, S.lamps, S.gray, day.toFixed(2), S.item, cv.clientWidth, cv.clientHeight, cv.width, cv.height]);
  if (sig !== V.sig) {
    V.sig = sig;
    const t0 = performance.now();
    view.draw();
    const dt = performance.now() - t0;
    V.times.push(dt);
    if (V.times.length > 4) V.times.shift();
    // too slow on this device (a draw should take a few milliseconds): the doll's house instead, from now on
    if (V.times.length >= 4 && V.times.slice(1).every((x) => x > 120)) {
      store.set("slow", true);
      V.view.dispose();
      V.view = null;
      ctx.render(true);
      return;
    }
  }
  // the layer and the lamp buttons are drawn through the view's projection: learn it, then draw the page again once
  const A = view.affine().map((v) => Math.round(v * 100) / 100);
  const k2 = `${room.id}|${Math.round(cv.clientWidth)}x${Math.round(cv.clientHeight)}|${yawOf(ctx, room.id)}`;
  const old = V.aff[k2];
  if (!old || old.some((v, i) => Math.abs(v - A[i]) > 0.6) || k2 !== key) {
    V.aff[k2] = A;
    if (Object.keys(V.aff).length > 24) V.aff = { [k2]: A };
    UIroom.box = [cv.clientWidth, cv.clientHeight];
    setTimeout(() => ctx.render(true), 0);
  }
}
/* the room box as last measured (hv-room5.js reads it) */
export const UIroom = { box: null };

/* ------------------------------------------------------------------ Møbler: show, see through, hide */
export const mebCard = own("m3", (ctx, room) => {
  const { t } = ctx;
  if (V.edit?.room !== room.id || !V.R || V.room !== room.id) return "";
  const items = V.R.items.filter((it) => it.lamp == null);
  const rows = items
    .map((it) => {
      const cur = V.edit.show[it.id] != null ? V.edit.show[it.id] : showOf(ctx, room.id, it.id);
      const opt = [t("Vis"), t("Gennemsigtig"), t("Skjul")]
        .map((lab, k) => `<button class="m3-seg${cur === k ? " on" : ""}" data-act="m3-show" data-id="${esc(it.id)}" data-v="${k}" aria-pressed="${cur === k}">${esc(lab)}</button>`)
        .join("");
      return `<div class="m3-row"><b>${esc(it.n || t("Møbel"))}</b><div class="m3-segs" role="group" aria-label="${esc(it.n || t("Møbel"))}">${opt}</div></div>`;
    })
    .join("");
  return `<section class="m3-meb" aria-label="${esc(t("Møbler"))}"><div class="m3-mh"><h2>${esc(t("Møbler"))}</h2><button class="m3-done" data-act="m3-meb" data-id="${esc(room.id)}">${esc(t("Færdig"))}</button></div><div class="m3-rows">${rows || `<p class="m3-none">${esc(t("Ingen møbler i rummet."))}</p>`}</div></section>`;
});
export const editing = (roomId) => V.edit?.room === roomId;

let saveTimer = null;
function saveShows(ctx) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const e = V.edit;
    if (!e) return;
    const m = JSON.parse(JSON.stringify(cfg3(ctx)));
    m.things = m.things || {};
    for (const [id, v] of Object.entries(e.show)) {
      const k = `${e.room}:${id}`;
      const cur = m.things[k] || {};
      if (v) m.things[k] = { ...cur, show: v };
      else if (cur.dx || cur.dz || cur.turn) m.things[k] = { ...cur, show: 0 };
      else delete m.things[k];
    }
    try {
      await ctx.save("model3d", m);
    } catch (err) {
      ctx.toast(ctx.t("Det kunne ikke gemmes."));
    }
  }, 600);
}

const acts = {
  // Vend: the room turned a quarter round; remembered on this device
  "m3-turn": (el, ev, ctx) => {
    const id = el.dataset.id;
    store.set(yawKey(id), (Math.round(yawOf(ctx, id)) + 1) % 4);
    V.sig = "";
    ctx.render(true);
  },
  "m3-meb": (el, ev, ctx) => {
    const id = el.dataset.id;
    if (V.edit?.room === id) {
      saveShows(ctx);
      V.edit = null;
    } else V.edit = { room: id, show: {} };
    ctx.render(true);
  },
  "m3-show": (el, ev, ctx) => {
    if (!V.edit) return;
    V.edit.show[el.dataset.id] = +el.dataset.v || 0;
    V.sig = "";
    saveShows(ctx);
    ctx.render(true);
  },
};

const css = `
.r5-room .m3-cv { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: pan-y; }
.r5-room .m3-ov { position: absolute; inset: 0; pointer-events: none; }
.r5-room.m3-turning .m3-ov { visibility: hidden; }
.r5-room .m3-ov svg.iso3d { position: absolute; inset: 0; width: 100%; height: 100%; }
.r5-room .m3-ov .iso-chips { pointer-events: auto; }
.m3-hit { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; border: 0; padding: 0; background: transparent; display: grid; place-items: center; pointer-events: auto; cursor: pointer; }
.m3-hit span { width: 26px; height: 26px; border-radius: 13px; box-sizing: border-box; border: 1.5px dashed rgba(255,255,255,.7); }
.m3-hit.on span { border: 0; }
.m3-hit.una span { border-color: rgba(255,150,150,.85); }
.m3-hit:focus-visible { outline: 2px solid #fff; outline-offset: -6px; border-radius: 50%; }
.m3-turn { position: absolute; left: 10px; top: calc(var(--r5-rt) + var(--r5-rh) - 46px); height: 44px; padding: 0; border: 0; background: transparent; color: #fff; z-index: 3; cursor: pointer; }
.m3-turn > span { height: 32px; padding: 0 14px 0 11px; border-radius: 16px; background: rgba(15,12,32,.72); display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 800; }
.m3-turn svg { width: 16px; height: 16px; }
.m3-turn:focus-visible > span { outline: 2px solid #fff; outline-offset: 1px; }
.r5.wide .m3-turn { top: auto; bottom: 10px; left: 148px; }
.m3-meb { position: fixed; left: 16px; right: 16px; bottom: calc(70px + env(safe-area-inset-bottom, 0px)); z-index: 60; max-height: 266px; box-sizing: border-box; border-radius: 22px; background: #191726; color: #F1EFFA; padding: 6px 12px 4px; box-shadow: 0 16px 34px -10px rgba(0,0,0,.7), inset 0 0 0 1px rgba(255,255,255,.08); display: flex; flex-direction: column; }
.r5.wide .m3-meb { bottom: 24px; left: 24px; right: auto; width: 358px; }
.m3-mh { height: 44px; display: flex; align-items: center; flex: none; }
.m3-mh h2 { margin: 0; flex: 1; font-size: 17px; font-weight: 800; }
.m3-done { height: 44px; padding: 0 8px; border: 0; background: transparent; color: #9B83FF; font: inherit; font-size: 15px; font-weight: 800; cursor: pointer; }
.m3-rows { overflow-y: auto; min-height: 0; }
.m3-row { height: 52px; display: flex; align-items: center; gap: 8px; }
.m3-row b { flex: 1; min-width: 0; font-size: 14px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3-segs { flex: none; display: flex; border-radius: 14px; background: #221F33; padding: 2px; }
.m3-seg { height: 44px; padding: 0 9px; border: 0; border-radius: 12px; background: transparent; color: #A7A3BD; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
.m3-seg.on { background: #6E4AFF; color: #fff; }
.m3-none { color: #A7A3BD; font-size: 14px; margin: 8px 0 12px; }
.r5-ib.r5-tune.m3on { box-shadow: 0 0 0 2px #9B83FF; }
`;

const en = {
  "{name} i 3D, set skråt ovenfra": "{name} in 3D, seen at a slant from above",
  "{name}: tændt. Sluk": "{name}: on. Turn off",
  "{name}: slukket. Tænd": "{name}: off. Turn on",
  Vis: "Show",
  Gennemsigtig: "See-through",
  Skjul: "Hide",
  Møbler: "Furniture",
  Møbel: "Furniture",
  Færdig: "Done",
  "Ingen møbler i rummet.": "No furniture in the room.",
  "Det kunne ikke gemmes.": "It could not be saved.",
  Vend: "Turn",
  "Vend rummet": "Turn the room",
  "Møbler: vis, gennemsigtig eller skjul": "Furniture: show, see-through or hide",
};
addTexts(en, "m3");

export default { id: "m3", views: {}, acts, inputs: {}, css, en };
