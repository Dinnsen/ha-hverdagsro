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

   Exports: cfg3, has3d, roomBin, binUrl, Pool, stage3, mebCard, lampStates, kelvinRgb, sha, put3, drawingOf, syncDrawing */
import { view3d, dragTurn } from "./hv-m3-view.js";
import { unpack } from "./hv-m3-bake.js";
import { RAW, setOwn } from "./hv-m3-ownreg.js";
import { isoRoom } from "./hv-iso.js";
import { addTexts, own } from "./hv-text.js";
import { esc } from "./hv-core.js";
import { CAT, EN as CAT_EN } from "./hv-m3-cat.js";
import { appliancesInRoom, status } from "./hv-appliances.js";
import { roomMedia } from "./hv-roomkit.js";
import { tvShow, tvLike, isScreen } from "./hv-rooms.js";

/* ------------------------------------------------------------------ the settings and the room files */
/* the version of the room builder (hv-m3-build.js): a room made by an older one is offered Byg rummene igen.
   1 = 0.47 (walls and corners cut away towards the viewer), 2 = 0.53 (the file keeps each thing's move: it.mv) */
export const BUILD_V = 2;
/* The kept original 3D file (0.56.1), fetched in pieces of 8 MB: a file of 250 MB in one answer did not get through
   Home Assistant Cloud's remote connection. Each piece is tried four times; a server that ignores ranges sends it
   whole. Fails with code "nofile" when the file is not there or will not come. */
export async function keptGlb(hass, onPct = null) {
  const STEP = 8 << 20;
  const piece = async (a, b) => {
    for (let i = 0; ; i++) {
      try {
        const res = await hass.fetchWithAuth("/api/hverdagsro/model3d/glb", { headers: { Range: `bytes=${a}-${b}` }, cache: "no-store" });
        if (res.status === 403 || res.status === 404) throw Object.assign(new Error("glb " + res.status), { final: true });
        if (!res.ok) throw new Error("glb " + res.status);
        const buf = await res.arrayBuffer();
        if (res.status === 200) return { buf, whole: true };
        const total = +((res.headers.get("Content-Range") || "").split("/")[1] || 0);
        if (!total || buf.byteLength !== Math.min(b, total - 1) - a + 1) throw new Error("glb piece " + buf.byteLength);
        return { buf, total };
      } catch (err) {
        if (err.final || i >= 3) throw Object.assign(err, { code: "nofile" });
        await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
      }
    }
  };
  const first = await piece(0, STEP - 1);
  if (first.whole) return first.buf;
  const out = new Uint8Array(first.total);
  out.set(new Uint8Array(first.buf), 0);
  for (let a = STEP; a < first.total; a += STEP) {
    onPct?.(a / first.total);
    out.set(new Uint8Array((await piece(a, Math.min(first.total, a + STEP) - 1)).buf), a);
  }
  onPct?.(1);
  return out.buffer;
}
export const stale3 = (ctx) => Object.entries(cfg3(ctx).rooms || {}).filter(([, r]) => (r.bv || 0) < BUILD_V).map(([id]) => id);
export const cfg3 = (ctx) => (ctx?.data?.model3d && typeof ctx.data.model3d === "object" ? ctx.data.model3d : {});
export const room3 = (ctx, roomId) => cfg3(ctx).rooms?.[roomId] || null;
export const binUrl = (rev) => `/api/hverdagsro/model3d/room/${rev}`;

let GL_OK = null, GL_FAILS = 0, GL_AGAIN = 0;
/* the device draws WebGL. A view that could not be made (the browser had no context to spare just then) is tried
   again a little later; only a device that fails three times keeps the doll's house for the session. */
export function webglOk() {
  if (GL_OK === false && GL_FAILS < 3 && Date.now() > GL_AGAIN) GL_OK = null;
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
/* too slow here (0.43.6: for some hours, then tried again – a phone busy for a moment is not a slow phone) */
export const slow = () => {
  const v = store.get("slow", 0);
  return typeof v === "number" && v > Date.now();
};
/* the room in 3D again, now (the button on a room drawn as a doll's house) */
export function retry3() {
  store.set("slow", 0);
  GL_OK = null;
  GL_FAILS = 0;
  FAILED.clear();
}
/* the room is drawn in 3D: it has a file, the device can, and it was not too slow here */
export function has3d(ctx, roomId) {
  // 0.58: the family can choose the drawing for the rooms (Husbygger › Oversigt)
  if (ctx?.data?.settings?.show?.rooms === "plan") return false;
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

/* the family's own models in the library (0.42): read before a room holding them is made or changed */
export const mineOf = (ctx) => (Array.isArray(cfg3(ctx).mine) ? cfg3(ctx).mine : []);
export const libUrl = (id) => `/api/hverdagsro/model3d/lib/${id}`;
export async function loadMine(ctx) {
  await Promise.all(
    mineOf(ctx)
      .filter((m) => !RAW.has(m.id))
      .map(async (m) => {
        try {
          const res = await ctx.hass.fetchWithAuth(libUrl(m.id));
          if (res.ok) setOwn(m.id, await res.arrayBuffer());
        } catch (err) {
          console.warn("Hverdagsro: a model of the library could not be read", err?.message);
        }
      }),
  );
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
    this.sent = [];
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
  /* on: a given worker (the first one holds the file) or any free one; off: not that one (when there are others) */
  run(msg, { on = null, off = null, transfer = [], progress = null } = {}) {
    return new Promise((resolve, reject) => {
      this.q.push({ msg, on, off: this.n > 1 ? off : null, transfer, progress, resolve, reject });
      this.next();
    });
  }
  next() {
    for (let k = 0; k < this.q.length; k++) {
      const job = this.q[k];
      let i = job.on;
      if (i == null) {
        i = [...Array(this.n).keys()].find((j) => !this.busy[j] && j !== job.off);
        if (i == null) continue;
      } else if (this.busy[i]) continue;
      this.q.splice(k--, 1);
      this.busy[i] = true;
      const id = ++this.seq;
      this.wait.set(id, { ...job, w: i });
      // the family's own models this worker hasn't had yet (a room may hold them)
      const sent = (this.sent[i] = this.sent[i] || new Set()), own = {};
      for (const [oid, buf] of RAW) if (!sent.has(oid)) (sent.add(oid), (own[oid] = buf.slice(0)));
      this.worker(i).postMessage({ ...job.msg, id, ...(Object.keys(own).length ? { own } : {}) }, job.transfer);
    }
  }
  stop() {
    for (const w of this.ws) w?.terminate();
    for (const job of this.wait.values()) job.reject(Object.assign(new Error("stopped"), { code: "stopped" }));
    for (const job of this.q) job.reject(Object.assign(new Error("stopped"), { code: "stopped" }));
    this.ws = [];
    this.busy = [];
    this.sent = [];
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
    // a colour (0.47): Home Assistant's rgb is sRGB; the view adds light in linear terms, so it is made linear here –
    // used as it was, a blue or a purple came out pale and every colour ran into the next
    const col = COLOR.has(a.color_mode) && Array.isArray(a.rgb_color);
    if (col) c = a.rgb_color.map((v) => Math.max(0.004, Math.pow(Math.max(0, v) / 255, 2.2)));
    return { on, b, c, col, ent: ents[i], una: s.state === "unavailable" };
  });
}

/* ------------------------------------------------------------------ the room page */
const V = { room: null, rev: null, canvas: null, view: null, R: null, sig: "", aff: {}, times: [], edit: null };
/* 0.62.2: the room's angle. Each room has a fixed one, the same for the family (model3d.rooms[id].yaw, in quarter
   turns, also between them); Vend and dragging turn the room for now only, and it opens at its fixed angle again
   (resetTurns, when another page opens). The fixed angle is set when the room is imported and in Husbyggeren's 3D
   editor (Vend or dragging there, then Gem; hv-m3-edit.js). Hjem's room card always shows the fixed angle. */
const TURN = {};
export const fixedYaw = (ctx, roomId) => +(room3(ctx, roomId)?.yaw || 0);
export const yawOf = (ctx, roomId) => (TURN[roomId] != null ? TURN[roomId] : fixedYaw(ctx, roomId));
export function resetTurns() {
  for (const k of Object.keys(TURN)) delete TURN[k];
}
const SHOW_A = [1, 0.32, 0];
export const showOf = (ctx, roomId, itemId) => cfg3(ctx).things?.[`${roomId}:${itemId}`]?.show || 0;

function dayOf(ctx) {
  const sun = ctx.hass.states["sun.sun"];
  const el = +(sun?.attributes?.elevation ?? (sun?.state === "above_horizon" ? 30 : -10));
  return Math.max(0, Math.min(1, (el + 4) / 22));
}

/* A piece on the screen: the outline of its box as the view projects it (screen points, convex) */
function outline(it, A) {
  const P = [];
  for (const x of [it.lo[0], it.hi[0]]) for (const y of [it.lo[1], it.hi[1]]) for (const z of [it.lo[2], it.hi[2]]) P.push([A[0] * x + A[1] * y + A[2] * z + A[3], A[4] * x + A[5] * y + A[6] * z + A[7]]);
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const p of P) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
    lo.push(p);
  }
  for (const p of [...P].reverse()) {
    while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop();
    hi.push(p);
  }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}
const inside = (pt, poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const area = (poly) => Math.abs(poly.reduce((s, p, i) => s + p[0] * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * p[1], 0)) / 2;
/* the piece under a point of the canvas: the smallest box there (a lamp on a table before the table) */
function pickAt(x, y) {
  const A = V.affNow;
  if (!A || !V.R) return null;
  let best = null, ba = 1e12;
  for (const it of V.R.items) {
    if (it.gone || !it.lo || it.lo[0] > 1e8) continue;
    const poly = outline(it, A);
    if (poly.length < 3 || !inside([x, y], poly)) continue;
    const a = area(poly);
    if (a < ba) [ba, best] = [a, it.id];
  }
  return best;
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
        // the room's pieces (hidden ones left out), with the library's kind, for the layers drawn on them
        const exk = new Map((cfg3(ctx).extra?.[room.id] || []).map((x) => [x.id, x.fk || x.lk]));
        const items = R.items.filter((it) => !it.gone && it.lo && it.lo[0] < 1e8 && it.lamp == null && showOf(ctx, room.id, it.id) !== 2).map((it) => (it.fk || !exk.has(it.id) ? it : { ...it, fk: exk.get(it.id) }));
        const world = { aff: A, floor: R.floor, pts: R.pts, ops: R.ops || null, items, toWorld: (X, Y) => applyMap(map, X, Y) };
        over = isoRoom(ctx, room, { layer, w, h, prefix: "t3", interactive: true, world }).svg;
      } catch (err) {
        over = "";
      }
    }
    // Møbler: the chosen piece marked in the room
    const selIt = V.edit?.room === room.id && V.edit.sel ? R.items.find((it) => it.id === V.edit.sel) : null;
    if (selIt && selIt.lo) {
      const poly = outline(selIt, A);
      over += `<svg class="m3-selbox" viewBox="0 0 ${Math.round(w)} ${Math.round(h)}" preserveAspectRatio="none" aria-hidden="true"><path d="M${poly.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L")}Z"/></svg>`;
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
    // once a session per room: the drawing brought in line with the room (rooms made before 0.41)
    V.synced = V.synced || new Set();
    if (ctx.isParent && !V.synced.has(room.id)) {
      V.synced.add(room.id);
      setTimeout(() => syncDrawing(ctx, room.id, R), 1500);
    }
    if (!V.view) {
      // no context to spare: let the prints' canvas go and try once more before the doll's house
      P3.view?.dispose();
      P3.view = null;
      V.view = view3d(cv, R, { pad: 1.06, dpr: 2, gain: 1.55 });
    }
    if (!V.view) {
      GL_OK = false;
      GL_FAILS++;
      GL_AGAIN = Date.now() + 5000;
      setTimeout(() => ctx.render(true), 5200);
      ctx.render(true);
      return;
    }
    GL_FAILS = 0;
    V.times = [];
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
      TURN[room.id] = Math.round(q * 1000) / 1000;
      cv.closest(".r5-room")?.classList.remove("m3-turning");
      V.sig = "";
      ctx.render(true);
    },
  });
  const view = V.view, S = view.S;
  if (!V.turning) S.yaw = (yawOf(ctx, room.id) * Math.PI) / 2;
  const st = lampStates(ctx, R);
  S.lamps = st.map((s) => ({ on: s.on, b: s.b, c: s.c, col: s.col }));
  // a lamp taken out of the room (Møbler: Skjul) does not light it either
  R.items.forEach((it) => {
    if (it.lamp == null || !S.lamps[it.lamp]) return;
    const sh = V.edit?.room === room.id && V.edit.show[it.id] != null ? V.edit.show[it.id] : showOf(ctx, room.id, it.id);
    if (sh === 2) S.lamps[it.lamp] = { ...S.lamps[it.lamp], on: 0 };
  });
  // with Møbler open: a tap in the room chooses the piece under the finger
  if (cv.__tap !== room.id) {
    cv.__tap = room.id;
    let at = null;
    cv.addEventListener("pointerdown", (e) => (at = [e.clientX, e.clientY]));
    cv.addEventListener("pointerup", (e) => {
      if (!at || !V.edit || V.edit.room !== room.id || Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 8) return;
      const r = cv.getBoundingClientRect(), id = pickAt(e.clientX - r.left, e.clientY - r.top);
      if (!id) return;
      const it = V.R.items.find((x) => x.id === id);
      V.edit.sel = id;
      V.edit.cat = catOf(it);
      ctx.render(true);
      ctx.root.querySelector(`.m3-it[data-it="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
    });
  }
  const xray = layer !== "lys";
  const day = dayOf(ctx);
  S.gray = xray ? 0.82 : 0;
  S.tint = xray ? [0.62, 0.62, 0.68] : [1, 1, 1];
  S.amb = [0.2 + 0.5 * day, 0.2 + 0.52 * day, 0.24 + 0.5 * day];
  S.sky = [0.08 + 0.4 * day, 0.085 + 0.42 * day, 0.11 + 0.45 * day];
  S.win = day > 0.3 ? [0.42 * day, 0.6 * day, 0.75 * day] : [0.03, 0.05, 0.13];
  S.item = R.items.map((it) => SHOW_A[V.edit?.room === room.id && V.edit.show[it.id] != null ? V.edit.show[it.id] : showOf(ctx, room.id, it.id)]);
  // the wall towards the viewer and its windows and doors: Vis, Gennemsigtig or Skjul (Møbler)
  const nw = nearOf(ctx, room.id);
  S.near = 2 - nw[0];
  S.nearOp = 2 - nw[1];
  // (the page is patched: a canvas whose size attributes were taken away is blank and must be drawn again)
  const sig = JSON.stringify([S.yaw, S.lamps, S.gray, day.toFixed(2), S.item, S.near, S.nearOp, cv.clientWidth, cv.clientHeight, cv.width, cv.height]);
  if (sig !== V.sig) {
    V.sig = sig;
    const t0 = performance.now();
    view.draw();
    const dt = performance.now() - t0;
    // the first draws of a view (shaders being made) and draws while the page is busy elsewhere don't count
    if (document.visibilityState === "visible" && !V.edit) V.times.push(dt);
    if (V.times.length > 8) V.times.shift();
    // too slow on this device (a draw should take a few milliseconds): the doll's house instead, for some hours
    if (V.times.length >= 8 && V.times.slice(2).every((x) => x > 150)) {
      store.set("slow", Date.now() + 6 * 3600 * 1000);
      V.view.dispose();
      V.view = null;
      ctx.render(true);
      return;
    }
  }
  // the layer and the lamp buttons are drawn through the view's projection: learn it, then draw the page again once
  live(ctx, room, cv, view, R);
  const A = view.affine().map((v) => Math.round(v * 100) / 100);
  V.affNow = A;
  const k2 = `${room.id}|${Math.round(cv.clientWidth)}x${Math.round(cv.clientHeight)}|${yawOf(ctx, room.id)}`;
  const old = V.aff[k2];
  if (!old || old.some((v, i) => Math.abs(v - A[i]) > 0.6) || k2 !== key) {
    V.aff[k2] = A;
    if (Object.keys(V.aff).length > 24) V.aff = { [k2]: A };
    UIroom.box = [cv.clientWidth, cv.clientHeight];
    setTimeout(() => ctx.render(true), 0);
  }
}
/* ------------------------------------------------------------------ what runs in the room, moving (0.43) */
/* The room's appliances, TV and speakers, drawn moving over the 3D room while they run: a washing machine's or tumble
   dryer's drum turns, a dishwasher shines its light on the floor, an oven glows, a hob's rings glow, a cooker hood
   draws air up, a coffee machine steams, a TV's screen is lit and speakers send out rings. Each is found among the
   room's own things (its kind in the library, the file's kind, its name) and follows the family's appliances, the
   room's media players and a library piece's own entity. Drawn on the view's projection, under nothing interactive. */
const IS = (re, fks = [], ks = [], not = null) => (it) => fks.includes(it.fk) || ks.includes(it.k) || (re.test(String(it.n || "")) && !(not && not.test(String(it.n || ""))));
const LIVE_KIND = {
  washer: IS(/vaskemaskine|washer|washing/i, ["washer"], ["washer"], /opvask/i),
  dryer: IS(/tørretumbler|dryer/i, ["dryer"]),
  dish: IS(/opvask|dishwasher/i, ["dish"]),
  oven: IS(/^ovn|oven|komfur/i, ["oven", "ovenc"], ["oven"]),
  hob: IS(/kogeplade|induktion|\bhob\b/i, ["hob"]),
  hood: IS(/emhætte|hood/i, ["hoodc", "hood"]),
  coffee: IS(/kaffe|coffee|espresso/i, ["coffeem2"], [], /table|bord/i),
  airfryer: IS(/airfryer|air fryer|airfrier/i, ["airfryer"]),
  tv: IS(/^tv\b|\btv$|fjernsyn/i, ["tvw", "tvf", "tv"], ["tv"]),
  speaker: IS(/sonos|højttal|speaker|\bera\b|\barc\b|beam|soundbar|\bsub\b/i, ["sonos", "spkf", "spkl", "spk", "spkw", "spkc", "sub", "bar"], ["speaker"]),
};
const RUNNING = /^(on|run|running|active|drying|washing|rinsing|spinning|kører|program|inprogress|in_progress)$/i;
/* What a piece does, so it can follow an entity of its own (0.44): lamps, TVs, speakers and every appliance, the file's
   built-in ones too. null for furniture. */
const MORE_KIND = {
  micro: IS(/mikroovn|microwave/i, ["micro"]),
  fridge: IS(/køleskab|kølefryse|fridge|refrigerator/i, ["fridge", "frfr", "winec"], ["fridge"]),
  freezer: IS(/fryser|freezer/i, ["freezer"]),
};
export const FUNCS = ["light", "tv", "speaker", "washer", "dryer", "dish", "oven", "hob", "hood", "coffee", "airfryer", "micro", "fridge", "freezer"];
export function funcOf(it) {
  if (!it) return null;
  if (it.lamp != null || it.lk) return "light";
  if (LIVE_KIND.airfryer(it)) return "airfryer";
  if (MORE_KIND.micro(it)) return "micro";
  for (const k of ["tv", "washer", "dryer", "dish", "oven", "hob", "hood", "coffee"]) if (LIVE_KIND[k](it)) return k;
  if (LIVE_KIND.speaker(it)) return "speaker";
  for (const k of ["fridge", "freezer"]) if (MORE_KIND[k](it)) return k;
  return null;
}
/* the entity a piece follows: a lamp's light, a library piece's own, or the one chosen for a thing of the file */
export function pieceEnt(ctx, roomId, R, it) {
  if (!it) return "";
  if (it.lamp != null && R?.lamps?.[it.lamp]) return lampEnt(ctx, R.lamps[it.lamp]);
  const m = cfg3(ctx), x = (m.extra?.[roomId] || []).find((e) => e.id === it.id);
  if (x) return x.ent || "";
  return m.things?.[`${roomId}:${it.id}`]?.ent || "";
}
const OFFISH = new Set(["off", "standby", "unavailable", "unknown", "idle", ""]);
/* whether a piece's own entity says it runs (an appliance of Apparater by its status, else by the entity's state) */
export function linkedOn(ctx, kind, ent) {
  const st = ctx.hass.states[ent];
  if (!st) return false;
  if (kind === "speaker") return st.state === "playing";
  if (kind === "tv") return !OFFISH.has(String(st.state));
  const a = (ctx.data?.appliances || []).find((x) => x.entity === ent || (x.controls || []).includes(ent));
  if (a) {
    const k = status(ctx, a).key;
    return k === "run" || (kind === "coffee" && k === "prep") || (["hood", "hob", "oven", "airfryer"].includes(kind) && k === "on");
  }
  return RUNNING.test(String(st.state).replace(/\s+/g, ""));
}
/* the entities a piece of a kind can follow, the room's own first: [{ g, ids }] (Apparater's machines first for an
   appliance) */
const KIND_WORD = {
  washer: /vaskemaskine|washer|washing|\bvask/i, dryer: /tørre|tumble|dryer/i, dish: /opvask|dishwash/i, oven: /ovn|oven/i,
  hob: /kogeplade|induktion|\bhob\b|cooktop/i, hood: /emhætte|hood|hetta|safera/i, coffee: /kaffe|coffee|espresso/i,
  micro: /mikro|micro/i, fridge: /køl|fridge|refrig/i, freezer: /frys|freez/i, airfryer: /fryer|airfrier|maf\d/i,
};
export function entChoices(ctx, kind, roomId) {
  const S = ctx.hass.states, ids = Object.keys(S), E = ctx.hass.entities || {}, D = ctx.hass.devices || {};
  const area = (e) => E[e]?.area_id || D[E[e]?.device_id]?.area_id || "";
  const name = (e) => ctx.name(e) || e;
  const near = (e) => (area(e) && area(e) === roomId ? 0 : String(name(e)).toLowerCase().includes(String(roomId).toLowerCase()) ? 0 : 1);
  const sort = (list) => list.sort((a, b) => near(a) - near(b) || name(a).localeCompare(name(b), "da"));
  if (kind === "light") return [{ g: "", ids: sort(ids.filter((e) => e.startsWith("light.") || (e.startsWith("switch.") && /lys|lampe|light|lamp/i.test(name(e))))) }];
  if (kind === "tv" || kind === "speaker") {
    const mp = ids.filter((e) => e.startsWith("media_player."));
    const tvish = (e) => tvLike(ctx, e) || isScreen(ctx, e);
    const first = mp.filter((e) => (kind === "tv" ? tvish(e) : !tvish(e))), rest = mp.filter((e) => !first.includes(e));
    return [{ g: kind === "tv" ? "TV" : "Højttalere", ids: sort(first) }, { g: "Andre afspillere", ids: sort(rest) }].filter((x) => x.ids.length);
  }
  const apps = (ctx.data?.appliances || []).filter((a) => a.entity && S[a.entity]);
  const own = apps.filter((a) => a.kind === kind).map((a) => a.entity), other = apps.filter((a) => a.kind !== kind).map((a) => a.entity);
  const re = KIND_WORD[kind], taken = new Set([...own, ...other]);
  const loose = ids.filter((e) => !taken.has(e) && /^(sensor|binary_sensor|switch|select|fan|climate)\./.test(e) && re && (re.test(e) || re.test(name(e))) && !(kind === "washer" && /opvask|dish/i.test(e + name(e))));
  return [{ g: "Apparater", ids: sort(own) }, { g: "Andre apparater", ids: sort(other) }, { g: "Entiteter", ids: sort(loose) }].filter((x) => x.ids.length);
}
/* which things of the room run now: [{ kind, it }]. linked: [{ kind, it, on, show }] – pieces with an entity of their
   own; they follow it alone, and the room's appliances and players drive the rest */
export function liveOf(ctx, roomId, R, apps = [], media = [], linked = []) {
  const out = [], used = new Set(linked.map((l) => l.it.id));
  const visible = (it) => !it.gone && it.lo && it.lo[0] < 1e8 && showOf(ctx, roomId, it.id) !== 2;
  for (const l of linked) if (l.on && visible(l.it) && (LIVE_KIND[l.kind] || l.kind === "speaker")) out.push(l.show ? { kind: l.kind, it: l.it, show: l.show } : { kind: l.kind, it: l.it });
  const pick = (kind) => R.items.find((it) => !used.has(it.id) && visible(it) && LIVE_KIND[kind](it));
  // a library washer or dryer with its own entity
  for (const it of R.items)
    if (it.spin && it.ent && !used.has(it.id) && visible(it) && RUNNING.test(String(ctx.hass.states[it.ent]?.state || "").replace(/\s+/g, ""))) {
      used.add(it.id);
      out.push({ kind: it.fk === "dryer" ? "dryer" : "washer", it });
    }
  const mine = new Set(linked.map((l) => l.ent).filter(Boolean));
  for (const { kind, on, ent } of apps) {
    if (!LIVE_KIND[kind] || (ent && mine.has(ent))) continue;
    const it = pick(kind);
    if (!it) continue;
    used.add(it.id);
    if (on) out.push({ kind, it });
  }
  const tvOn = media.some((m) => m.tv && m.on), play = media.some((m) => !m.tv && m.playing);
  // every TV of the room (its own size and place), the biggest first; one inside another is the same TV once
  if (tvOn) {
    const face = (it) => Math.max(it.hi[0] - it.lo[0], it.hi[2] - it.lo[2]) * (it.hi[1] - it.lo[1]);
    const tvs = R.items.filter((it) => !used.has(it.id) && visible(it) && LIVE_KIND.tv(it)).sort((a, b) => face(b) - face(a));
    const over = (a, b) => [0, 1, 2].every((k) => Math.min(a.hi[k], b.hi[k]) - Math.max(a.lo[k], b.lo[k]) > -0.08);
    const kept = [];
    for (const it of tvs) if (!kept.some((k) => over(k, it))) kept.push(it);
    for (const it of kept) out.push({ kind: "tv", it });
  }
  if (play) for (const it of R.items) if (!used.has(it.id) && visible(it) && !LIVE_KIND.tv(it) && LIVE_KIND.speaker(it)) out.push({ kind: "speaker", it });
  return out;
}
/* the side of a thing that looks into the room: its middle, along it (unit), up, and its width and height. Its back is
   the side nearest a wall (a washing machine stands with its back to the wall); free-standing, the side towards the
   middle of the room */
function rayGap(pts, x, z, dx, dz) {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length], ex = bx - ax, ez = bz - az;
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((ax - x) * ez - (az - z) * ex) / den, u = ((ax - x) * dz - (az - z) * dx) / den;
    if (t >= -0.05 && u >= -0.01 && u <= 1.01) best = Math.min(best, t);
  }
  return best;
}
export function frontOf(it, pts) {
  const m = [(it.lo[0] + it.hi[0]) / 2, (it.lo[1] + it.hi[1]) / 2, (it.lo[2] + it.hi[2]) / 2];
  const sides = [
    { n: [1, 0, 0], c: [it.hi[0], m[1], m[2]], u: [0, 0, 1], w: it.hi[2] - it.lo[2] },
    { n: [-1, 0, 0], c: [it.lo[0], m[1], m[2]], u: [0, 0, 1], w: it.hi[2] - it.lo[2] },
    { n: [0, 0, 1], c: [m[0], m[1], it.hi[2]], u: [1, 0, 0], w: it.hi[0] - it.lo[0] },
    { n: [0, 0, -1], c: [m[0], m[1], it.lo[2]], u: [1, 0, 0], w: it.hi[0] - it.lo[0] },
  ];
  for (const s of sides) s.gap = rayGap(pts, s.c[0], s.c[2], s.n[0], s.n[2]);
  const back = sides.reduce((a, b) => (b.gap < a.gap ? b : a));
  let f;
  if (back.gap < 0.3) f = sides[[1, 0, 3, 2][sides.indexOf(back)]];
  else {
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    f = sides.reduce((a, b) => ((cx - m[0]) * b.n[0] + (cz - m[2]) * b.n[2] > (cx - m[0]) * a.n[0] + (cz - m[2]) * a.n[2] ? b : a));
  }
  // along it: to the right as seen from in front of it (a picture on it is not mirrored)
  return { c: f.c, u: [f.n[2], 0, -f.n[0]], n: f.n, w: f.w, h: it.hi[1] - it.lo[1] };
}
const add3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
/* an SVG matrix that draws a unit circle (or square) as the plane through c spanned by a and b (metres) */
function plane(view, c, a, b) {
  const C = view.px(c), A = view.px(add3(c, a)), B = view.px(add3(c, b));
  return `matrix(${(A[0] - C[0]).toFixed(2)},${(A[1] - C[1]).toFixed(2)},${(B[0] - C[0]).toFixed(2)},${(B[1] - C[1]).toFixed(2)},${C[0].toFixed(1)},${C[1].toFixed(1)})`;
}
const escA = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
/* what the TV shows (hv-rooms.js tvShow): its picture, else its colours and the app's or programme's name; progress */
function tvScreen(show) {
  const [c1, c2, c3] = show?.cols || ["#5B8CFF", "#8B6CFF", "#141834"];
  const pic = show?.pic ? escA(show.pic) : "";
  const name = !pic ? escA(show?.title || show?.app || "") : "";
  const prog = show?.prog ? `<rect x=".8" y="8.1" width="14.4" height=".32" rx=".16" fill="rgba(255,255,255,.3)"/><rect x=".8" y="8.1" width="${(14.4 * show.prog.at).toFixed(2)}" height=".32" rx=".16" fill="#fff"/>` : "";
  return `<rect width="16" height="9" fill="${escA(c3)}"/><g class="lv-tvb"><circle cx="4" cy="3" r="4.6" fill="${escA(c1)}" opacity=".8"/><circle cx="12.5" cy="6.5" r="4.6" fill="${escA(c2)}" opacity=".8"/></g>${pic ? `<image href="${pic}" x="${show.logo ? 5 : 0}" y="${show.logo ? 1.5 : 0}" width="${show.logo ? 6 : 16}" height="${show.logo ? 6 : 9}" preserveAspectRatio="xMidYMid ${show.logo ? "meet" : "slice"}"/>` : ""}${name ? `<text x="8" y="5.1" class="lv-tvt">${name.slice(0, 28)}</text>` : ""}${prog}<rect width="16" height="9" class="lv-tvs"/>`;
}
export function liveSvg(view, R, list, tv = null) {
  const parts = [];
  list.forEach(({ kind, it, show }, i) => {
    const f = it.spin ? null : frontOf(it, R.pts), up = [0, 1, 0];
    if (kind === "washer" || kind === "dryer") {
      const d = it.spin || { c: add3([f.c[0], it.lo[1] + f.h * 0.48, f.c[2]], f.n, 0.004), u: f.u.map((v) => v * Math.min(f.w, f.h) * 0.3), r: Math.min(f.w, f.h) * 0.3 };
      const ul = Math.hypot(...d.u) || 1, a = d.u.map((v) => (v / ul) * d.r);
      parts.push(`<g transform="${plane(view, d.c, a, [0, -d.r, 0])}"><circle r="1" class="lv-door"/><g class="lv-spin${kind === "dryer" ? " slow" : ""}"><path d="M-.62 0A.62 .62 0 0 1 .62 0" class="lv-cloth a"/><path d="M.5 .3A.58 .58 0 0 1 -.3 .5" class="lv-cloth b"/><circle r=".9" class="lv-glass"/></g></g>`);
    } else if (kind === "dish") {
      // the light it shines on the floor in front of it while it runs
      const p = add3([f.c[0], it.lo[1] + 0.002, f.c[2]], f.n, 0.2);
      parts.push(`<g transform="${plane(view, p, f.u.map((v) => v * 0.09), f.n.map((v) => v * 0.09))}"><circle r="1" class="lv-dot"/></g>`);
    } else if (kind === "oven") {
      const p = add3([f.c[0], it.lo[1] + f.h * 0.45, f.c[2]], f.n, 0.004);
      parts.push(`<g transform="${plane(view, p, f.u.map((v) => v * f.w * 0.36), [0, -f.h * 0.26, 0])}"><rect x="-1" y="-1" width="2" height="2" rx=".2" class="lv-oven"/></g>`);
    } else if (kind === "hob") {
      const y = it.hi[1] + 0.003, m = [(it.lo[0] + it.hi[0]) / 2, y, (it.lo[2] + it.hi[2]) / 2], w = (it.hi[0] - it.lo[0]) / 4, d = (it.hi[2] - it.lo[2]) / 4;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) parts.push(`<g transform="${plane(view, [m[0] + sx * w, y, m[2] + sz * d], [Math.min(w, d) * 0.7, 0, 0], [0, 0, Math.min(w, d) * 0.7])}"><circle r="1" class="lv-ring" style="animation-delay:${(((sx + 1) * 2 + sz + 1) * 0.35).toFixed(2)}s"/></g>`);
    } else if (kind === "airfryer") {
      // the drawer glows orange, steam from its top
      const p = add3([f.c[0], it.lo[1] + f.h * 0.3, f.c[2]], f.n, 0.004);
      parts.push(`<g transform="${plane(view, p, f.u.map((v) => v * f.w * 0.38), [0, -f.h * 0.2, 0])}"><rect x="-1" y="-1" width="2" height="2" rx=".3" class="lv-oven"/></g>`);
      const m = [(it.lo[0] + it.hi[0]) / 2, it.hi[1] + 0.02, (it.lo[2] + it.hi[2]) / 2];
      for (const k of [-1, 0, 1]) {
        const a = view.px(add3(m, [k * 0.05, 0, 0])), b = view.px(add3(m, [k * 0.05, 0.22, 0]));
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, wv = Math.max(3, Math.abs(b[1] - a[1]) * 0.18);
        parts.push(`<path d="M${a[0].toFixed(1)} ${a[1].toFixed(1)}Q${(mx - wv).toFixed(1)} ${((a[1] + my) / 2).toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}T${b[0].toFixed(1)} ${b[1].toFixed(1)}" class="lv-air" style="animation-delay:${((k + 1) * 0.45).toFixed(2)}s"/>`);
      }
    } else if (kind === "hood" || kind === "coffee") {
      // air drawn up into the hood, or steam from the cup
      const top = kind === "hood" ? it.lo[1] - 0.05 : it.hi[1] + 0.02, h = kind === "hood" ? 0.35 : 0.22;
      const m = [(it.lo[0] + it.hi[0]) / 2, top, (it.lo[2] + it.hi[2]) / 2], s = kind === "hood" ? 0.14 : 0.05;
      for (const k of [-1, 0, 1]) {
        const a = view.px(add3(m, [k * s, kind === "hood" ? -h : 0, 0])), b = view.px(add3(m, [k * s, kind === "hood" ? 0 : h, 0]));
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, wv = Math.max(3, Math.abs(b[1] - a[1]) * 0.18);
        parts.push(`<path d="M${a[0].toFixed(1)} ${a[1].toFixed(1)}Q${(mx - wv).toFixed(1)} ${((a[1] + my) / 2).toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}T${b[0].toFixed(1)} ${b[1].toFixed(1)}" class="lv-air" style="animation-delay:${((k + 1) * 0.45).toFixed(2)}s"/>`);
      }
    } else if (kind === "tv") {
      // the screen, from its top left corner in 16 × 9 steps (a picture keeps its shape), clipped to the screen
      const sw = f.w * 0.94, sh = Math.min(f.h * 0.9, sw * 0.5625 * 1.15);
      // the screen's left to right as it shows on the page (a picture or a name is never mirrored)
      if (view.px(add3(f.c, f.u, 0.1))[0] < view.px(f.c)[0]) f.u = f.u.map((v) => -v);
      const tl = add3(add3([f.c[0], it.lo[1] + f.h * 0.52 + sh / 2, f.c[2]], f.n, 0.006), f.u, -sw / 2);
      const C = view.px(tl), A = view.px(add3(tl, f.u, sw / 16)), B = view.px(add3(tl, [0, -sh / 9, 0]));
      const m = `matrix(${(A[0] - C[0]).toFixed(3)},${(A[1] - C[1]).toFixed(3)},${(B[0] - C[0]).toFixed(3)},${(B[1] - C[1]).toFixed(3)},${C[0].toFixed(1)},${C[1].toFixed(1)})`;
      parts.push(`<g transform="${m}"><clipPath id="lvtv${i}"><rect width="16" height="9"/></clipPath><g clip-path="url(#lvtv${i})">${tvScreen(show || tv)}</g></g>`);
    } else if (kind === "speaker") {
      // rings going out from the speaker, round on the screen whichever way it faces
      const m = [(it.lo[0] + it.hi[0]) / 2, (it.lo[1] + it.hi[1]) / 2, (it.lo[2] + it.hi[2]) / 2], c = view.px(m);
      const px = (d) => Math.hypot(...view.px(add3(m, d)).map((v, k) => v - c[k]));
      const r = Math.max(8, (px([0.25, 0, 0]) + px([0, 0, 0.25]) + px([0, 0.25, 0])) / 3);
      for (const k of [0, 1, 2]) parts.push(`<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="${r.toFixed(1)}" class="lv-wave" style="animation-delay:${(k * 0.6 + (i % 3) * 0.2).toFixed(2)}s"/>`);
    }
  });
  return parts.join("");
}
function live(ctx, room, cv, view, R) {
  const host = cv.parentElement;
  if (!host) return;
  let list = [], tv = null;
  if (!V.edit || V.edit.room !== room.id) {
    try {
      const apps = appliancesInRoom(ctx, room).map((a) => {
        const k = status(ctx, a).key;
        return { kind: a.kind, ent: a.entity, on: k === "run" || (a.kind === "coffee" && k === "prep") || (["hood", "hob", "oven", "airfryer"].includes(a.kind) && k === "on") };
      });
      // pieces with an entity of their own follow it (0.44); a player one of them follows drives no other piece
      const linked = [];
      for (const it of R.items) {
        const kind = funcOf(it);
        if (!kind || kind === "light") continue;
        const ent = pieceEnt(ctx, room.id, R, it);
        if (!ent) continue;
        const show = kind === "tv" ? tvShow(ctx, [ent]) : null;
        linked.push({ kind, it, ent, on: kind === "tv" ? !!show?.on || linkedOn(ctx, kind, ent) : linkedOn(ctx, kind, ent), show });
      }
      const taken = new Set(linked.map((l) => l.ent));
      const players = roomMedia(ctx, room).filter((id) => !taken.has(id)), tvs = players.filter((id) => tvLike(ctx, id) || isScreen(ctx, id));
      tv = tvs.length ? tvShow(ctx, tvs) : null;
      const media = players.map((id) => ({ tv: tvs.includes(id), on: tvs.includes(id) ? !!tv?.on : false, playing: ctx.hass.states[id]?.state === "playing" }));
      list = liveOf(ctx, room.id, R, apps, media, linked);
      // Husbyggeren's speakers in the room that the 3D room has no speaker for (on the wall, in the ceiling …): where
      // the drawing has them, at their kind's height; each follows its own player, else the room's
      if (R.map) {
        const hr = (ctx.data.house?.rooms || []).find((r) => r.id === room.id), fl = R.floor || 0;
        const near3 = (x, z) => list.some((l) => l.kind === "speaker" && Math.hypot((l.it.lo[0] + l.it.hi[0]) / 2 - x, (l.it.lo[2] + l.it.hi[2]) / 2 - z) < 0.6);
        const anyPlay = media.some((m) => !m.tv && m.playing);
        for (const sp of (ctx.data.house?.items || []).filter((i) => i.type === "speaker" && hr?.pts && inPoly(i.x, i.y, hr.pts))) {
          const playing = sp.ent ? ctx.hass.states[sp.ent]?.state === "playing" : anyPlay;
          if (!playing) continue;
          const [x, z] = applyMap(R.map, sp.x, sp.y);
          if (near3(x, z)) continue;
          const y = fl + ({ ceil: 2.35, sub: 0.2, bar: 0.6 }[sp.sk] ?? (sp.sk === "wall" || sp.sk === "inwall" ? sp.z || 1.9 : 0.9));
          list.push({ kind: "speaker", it: { id: sp.id, lo: [x, y, z], hi: [x, y, z] } });
        }
      }
    } catch (err) {
      list = [];
    }
  }
  let box = host.querySelector(":scope > .m3-live");
  const html = list.length ? liveSvg(view, R, list, tv) : "";
  if (!html) return box?.remove();
  if (!box) {
    box = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    box.setAttribute("class", "m3-live");
    box.setAttribute("aria-hidden", "true");
    host.appendChild(box);
  }
  const sz = `0 0 ${Math.round(cv.clientWidth)} ${Math.round(cv.clientHeight)}`;
  if (box.getAttribute("viewBox") !== sz) box.setAttribute("viewBox", sz);
  if (box.dataset.h !== html) {
    box.innerHTML = html;
    box.dataset.h = html;
  }
}
/* the wall towards the viewer and its openings: [wall, openings], 0 vis, 1 gennemsigtig, 2 skjul */
export function nearOf(ctx, roomId) {
  const o = cfg3(ctx).opts?.[roomId] || {}, e = V.edit?.room === roomId ? V.edit.near : null;
  const w = e?.[0] ?? o.near ?? 2;
  return [w, e?.[1] ?? o.nearOp ?? w];
}
/* the room box as last measured (hv-room5.js reads it) */
export const UIroom = { box: null };

/* ------------------------------------------------------------------ prints of the room in 3D (Stemninger, 0.42) */
/* The room as it is in 3D, lit as a mood would light it: lightOf(ent) → { on, b, c } | null (a lamp the mood doesn't
   name is off). One canvas off the page draws them all, one after another; each print is a picture (PNG data URL). */
const P3 = { cv: null, view: null, rev: null, q: Promise.resolve() };
export function print3(ctx, roomId, lightOf, w, h, yaw = null) {
  const r3 = room3(ctx, roomId);
  if (!r3 || !has3d(ctx, roomId)) return Promise.resolve("");
  const job = P3.q.then(async () => {
    const R = await roomBin(ctx, r3.rev);
    if (!P3.cv) P3.cv = document.createElement("canvas");
    const W = Math.round(w * 2), H = Math.round(h * 2);
    if (!P3.view || P3.rev !== r3.rev || P3.cv.width !== W || P3.cv.height !== H) {
      P3.view?.dispose();
      P3.cv = document.createElement("canvas");
      P3.cv.width = W;
      P3.cv.height = H;
      P3.view = view3d(P3.cv, R, { pad: 1.04, dpr: 2, gain: 1.55, keep: true });
      P3.rev = r3.rev;
      if (!P3.view) return "";
    }
    const S = P3.view.S;
    S.yaw = ((yaw != null ? yaw : yawOf(ctx, roomId)) * Math.PI) / 2;
    S.lamps = R.lamps.map((L) => {
      const v = lightOf(lampEnt(ctx, L));
      return v ? { on: v.on ? 1 : 0, b: v.b ?? 1, c: v.c || kelvinRgb(2700) } : { on: 0, b: 0, c: kelvinRgb(2700) };
    });
    R.items.forEach((it) => {
      if (it.lamp != null && S.lamps[it.lamp] && showOf(ctx, roomId, it.id) === 2) S.lamps[it.lamp].on = 0;
    });
    const lit = S.lamps.reduce((a, l) => a + (l.on ? l.b : 0), 0) / Math.max(3, S.lamps.length);
    // an evening print: the mood's own light is what shows
    S.gray = 0;
    S.tint = [1, 1, 1];
    S.amb = [0.17 + 0.2 * lit, 0.17 + 0.19 * lit, 0.21 + 0.15 * lit];
    S.sky = [0.05, 0.05, 0.07];
    S.win = [0.03, 0.05, 0.13];
    S.item = R.items.map((it) => SHOW_A[showOf(ctx, roomId, it.id)]);
    const nw = nearOf(ctx, roomId);
    S.near = 2 - nw[0];
    S.nearOp = 2 - nw[1];
    P3.view.draw();
    return P3.cv.toDataURL("image/png");
  });
  P3.q = job.catch(() => "");
  return job.catch(() => "");
}

/* ------------------------------------------------------------------ Møbler: show, see through, hide */
/* What a piece is, for Møbler's groups: from the library's catalogue, the file's kind of thing or its name */
const LIBCAT = new Map();
CAT.forEach((c) => c.items.forEach((x) => {
  if (!LIBCAT.has(x.v)) LIBCAT.set(x.v, { c: c.c, n: x.n });
}));
const GROUP_OF = { Møbler: "mob", Børn: "mob", Garage: "mob", Lamper: "lamp", TV: "app", Højttalere: "app", Hvidevarer: "app", Skabe: "skab", Køkken: "skab", Bad: "skab", Planter: "pynt", Billeder: "pynt", Pynt: "pynt" };
const KIND_OF = { tv: "app", screen: "app", pc: "app", oven: "app", fridge: "app", washer: "app", cabinet: "skab", shelf: "skab", tub: "skab", shower: "skab", toilet: "skab", tap: "skab", sink: "skab", plant: "pynt", rug: "pynt", curtain: "pynt" };
const LAMPISH = /lamp|lampe|lys\b|light|ldr|pendel|pendant|spot|downlight|fixture/i;
function catOf(it) {
  if (it.lamp != null && !it.lib) return "lamp";
  if (it.lib && it.fk && LIBCAT.has(it.fk)) return GROUP_OF[LIBCAT.get(it.fk).c] || "mob";
  if (it.k && KIND_OF[it.k]) return KIND_OF[it.k];
  const n = String(it.n || "");
  if (LAMPISH.test(n)) return "lamp";
  if (/^(tv|skærm|pc|ovn|køleskab|fryser|vaskemaskine|tørretumbler|opvask|mikro)/i.test(n)) return "app";
  if (/skab|reol|hylde|bruser|toilet|badekar|vask|kommode/i.test(n)) return "skab";
  if (/plante|tæppe|gardin|billede|pynt/i.test(n)) return "pynt";
  return "mob";
}
const GROUPS = [["mob", "Møbler"], ["lamp", "Lamper"], ["app", "Apparater"], ["skab", "Skabe og bad"], ["pynt", "Pynt"], ["wall", "Vægge"]];
/* a piece's name: its own, the library's, or the file's */
function nameOf(ctx, roomId, it) {
  if (it.n) return it.n;
  const fk = it.fk || (cfg3(ctx).extra?.[roomId] || []).find((x) => x.id === it.id)?.fk;
  return (fk && LIBCAT.get(fk)?.n && ctx.t(LIBCAT.get(fk).n)) || ctx.t("Møbel");
}
const srcOf = (it) => (String(it.id).startsWith("hb-") ? "Husbyggeren" : it.lib ? "Bibliotek" : "3D-filen");
/* pieces that stand in the same place (the file's and the library's bed, say): the family picks one */
/* two TVs on the same wall, one over the other (any sizes, a little apart): a third of the smaller one covered */
function sameTv(a, b) {
  if (!LIVE_KIND.tv(a) || !LIVE_KIND.tv(b)) return false;
  const ov = (k) => Math.min(a.hi[k], b.hi[k]) - Math.max(a.lo[k], b.lo[k]), len = (it, k) => it.hi[k] - it.lo[k];
  const wide = (it) => (len(it, 0) > len(it, 2) ? 0 : 2), k = wide(a), d = 2 - k;
  if (wide(b) !== k || ov(d) < -0.3) return false;
  return ov(k) > Math.min(len(a, k), len(b, k)) / 3 && ov(1) > Math.min(len(a, 1), len(b, 1)) / 3;
}
function samePlace(items) {
  // each piece as a box at least 15 cm thick in every way (a TV on the wall is only a few cm deep): two boxes that mostly
  // overlap are the same thing twice (the file's TV and the library's, say)
  const box = (it) => [0, 1, 2].map((a) => {
    const m = (it.lo[a] + it.hi[a]) / 2, h = Math.max(0.15, it.hi[a] - it.lo[a]) / 2;
    return [m - h, m + h];
  });
  const vol = (b) => b.reduce((v, [lo, hi]) => v * (hi - lo), 1);
  const groups = [];
  const cand = items.filter((e) => e.cat !== "pynt" && e.cat !== "lamp" && Math.max(e.it.hi[0] - e.it.lo[0], e.it.hi[1] - e.it.lo[1], e.it.hi[2] - e.it.lo[2]) > 0.25);
  const seen = new Set();
  for (const a of cand) {
    if (seen.has(a.it.id)) continue;
    const g = [a], A = box(a.it);
    for (const b of cand) {
      // TVs of any size in the same place are the same TV, whichever group they ended in
      if (b === a || seen.has(b.it.id) || (b.cat !== a.cat && !(LIVE_KIND.tv(a.it) && LIVE_KIND.tv(b.it)))) continue;
      const B = box(b.it), o = [0, 1, 2].reduce((v, k) => v * Math.max(0, Math.min(A[k][1], B[k][1]) - Math.max(A[k][0], B[k][0])), 1);
      if (o > 0.5 * Math.min(vol(A), vol(B)) || sameTv(a.it, b.it)) g.push(b);
    }
    if (g.length > 1) {
      g.forEach((e) => seen.add(e.it.id));
      groups.push(g);
    }
  }
  return groups;
}
function mebItems(ctx, room) {
  const cur = (it) => (V.edit.show[it.id] != null ? V.edit.show[it.id] : showOf(ctx, room.id, it.id));
  // the family's own models (0.42) go in the group they were given
  const ownCat = (it) => {
    const x = (cfg3(ctx).extra?.[room.id] || []).find((e) => e.id === it.id);
    return mineOf(ctx).find((m) => m.id === x?.own)?.g || "mob";
  };
  return V.R.items.map((it, i) => (it.gone || (!it.lo || it.lo[0] > 1e8) ? null : { it, i, cat: it.fk === "own" ? ownCat(it) : catOf(it), name: nameOf(ctx, room.id, it), src: srcOf(it), show: cur(it) })).filter(Boolean);
}

/* Møbler lies over the whole page (on a tablet over the right-hand column too): drawn in a holder of its own at the
   top of the app, kept as it is between renders so its list keeps its place */
export const mebCard = (ctx, room) => {
  const html = mebHtml(ctx, room);
  Promise.resolve().then(() => mebPortal(ctx, room.id, html));
  return "";
};
function mebPortal(ctx, roomId, html) {
  const app = ctx.root.querySelector("#app") || ctx.root;
  let host = app.querySelector(":scope > .m3-mebhost");
  if (!html) {
    host?.remove();
    return;
  }
  if (!host) {
    host = document.createElement("div");
    host.className = "m3-mebhost";
    app.appendChild(host);
    // gone with the room's page (another page, another room)
    const tick = setInterval(() => {
      if (host.isConnected && ctx.root.querySelector(`.r5[data-room="${CSS.escape(roomId)}"]`) && V.edit?.room === roomId) return;
      clearInterval(tick);
      host.remove();
      if (V.edit?.room === roomId && !ctx.root.querySelector(`.r5[data-room="${CSS.escape(roomId)}"]`)) V.edit = null;
    }, 800);
  }
  host.classList.toggle("wide", !!ctx.root.querySelector(".r5.wide"));
  if (host.dataset.h === html) return;
  const at = V.edit?.top ? 0 : host.querySelector(".m3-rows")?.scrollTop || 0;
  if (V.edit) V.edit.top = false;
  host.innerHTML = html;
  host.dataset.h = html;
  const rows = host.querySelector(".m3-rows");
  if (rows && at) rows.scrollTop = at;
}
const mebHtml = own("m3", (ctx, room) => {
  const { t } = ctx;
  if (V.edit?.room !== room.id || !V.R || V.room !== room.id) return "";
  const E = V.edit;
  const seg = (cur, act, id, label) =>
    `<div class="m3-segs" role="group" aria-label="${esc(label)}">${[t("Vis"), t("Gennemsigtig"), t("Skjul")]
      .map((lab, k) => `<button class="m3-seg${cur === k ? " on" : ""}" data-act="${act}" data-id="${esc(id)}" data-v="${k}" aria-pressed="${cur === k}">${esc(lab)}</button>`)
      .join("")}</div>`;
  const all = mebItems(ctx, room);
  const same = samePlace(all).filter((g) => g.filter((e) => e.show !== 2).length > 1);
  const count = (c) => all.filter((e) => e.cat === c).length;
  const cats = [...(same.length ? [["same", "Samme sted"]] : []), ...GROUPS.filter(([c]) => c === "wall" || count(c))];
  if (!cats.some(([c]) => c === E.cat)) E.cat = cats[0]?.[0] || "wall";
  const chip = ([c, label]) => {
    const n = c === "same" ? same.length : c === "wall" ? 0 : count(c);
    return `<button class="m3-cat${E.cat === c ? " on" : ""}${c === "same" ? " warn" : ""}" data-act="m3-cat" data-c="${c}" aria-pressed="${E.cat === c}">${esc(t(label))}${n ? `<span>${n}</span>` : ""}</button>`;
  };
  const row = (e, extra = "") => {
    const on = e.show !== 2, sel = E.sel === e.it.id;
    // a lamp: which light of Home Assistant it follows (0.42: the file's lamps too, not only at the import)
    const L = e.it.lamp != null ? V.R.lamps[e.it.lamp] : null;
    const ent = L && ctx.isParent ? entSel(ctx, L) : "";
    const more = sel
      ? `<div class="m3-more">${seg(e.show, "m3-show", e.it.id, e.name)}${ctx.isParent && e.it.lamp == null ? `<button class="m3-mv" data-act="m3-move" data-id="${esc(e.it.id)}">${esc(t("Flyt"))}</button>` : ""}</div>${ent}`
      : "";
    return `<div class="m3-it${sel ? " sel" : ""}${on ? "" : " off"}" data-it="${esc(e.it.id)}"><button class="m3-nm" data-act="m3-sel" data-id="${esc(e.it.id)}" aria-expanded="${sel}"><b>${esc(e.name)}</b><small>${esc(t(e.src))}${e.show === 1 ? " · " + esc(t("Gennemsigtig")) : ""}</small></button>${extra}<button class="m3-sw${on ? " on" : ""}" role="switch" aria-checked="${on}" data-act="m3-vis" data-id="${esc(e.it.id)}" aria-label="${esc(t("Vis {name}", { name: e.name }))}"><i></i></button></div>${more}`;
  };
  let body;
  if (E.cat === "wall") {
    const nw = nearOf(ctx, room.id);
    const help = E.help ? `<p class="m3-help">${esc(t("Væg mod dig er væggen nærmest dig. Vend rummet for at se en anden væg."))}</p>` : "";
    body = `<div class="m3-row"><b>${esc(t("Væg mod dig"))}</b><button class="m3-q" data-act="m3-help" aria-pressed="${!!E.help}" aria-label="${esc(t("Hvad er Væg mod dig?"))}">${QSVG}</button>${seg(nw[0], "m3-near", "0", t("Væg mod dig"))}</div>${help}<div class="m3-row"><b>${esc(t("Vinduer og døre"))}</b>${seg(nw[1], "m3-near", "1", t("Vinduer og døre"))}</div>`;
  } else if (E.cat === "same") {
    body = same
      .map((g) => `<div class="m3-grp"><p>${esc(t("Står samme sted – vælg hvad der skal vises"))}</p>${g.map((e) => row(e, `<button class="m3-only" data-act="m3-only" data-id="${esc(e.it.id)}" data-g="${esc(g.map((x) => x.it.id).join(","))}">${esc(t("Kun denne"))}</button>`)).join("")}</div>`)
      .join("");
  } else body = all.filter((e) => e.cat === E.cat).sort((a, b) => a.name.localeCompare(b.name, "da")).map((e) => row(e)).join("");
  const add = ctx.isParent ? `<button class="m3-add" data-act="m3-add" data-id="${esc(room.id)}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>${esc(t("Tilføj"))}</button>` : "";
  return `<section class="m3-meb" aria-label="${esc(t("Møbler"))}"><div class="m3-mh"><h2>${esc(t("Møbler"))}</h2><span class="m3-tip">${esc(t("Tryk på en ting i rummet"))}</span><span class="m3-sp"></span>${add}<button class="m3-done" data-act="m3-meb" data-id="${esc(room.id)}">${esc(t("Færdig"))}</button></div><div class="m3-cats" role="group" aria-label="${esc(t("Grupper"))}">${cats.map(chip).join("")}</div><div class="m3-rows">${body || `<p class="m3-none">${esc(t("Ingen møbler i rummet."))}</p>`}</div></section>`;
});
/* the light a lamp follows: a list of Home Assistant's lights, the room's own first */
function entSel(ctx, L) {
  const cur = lampEnt(ctx, L), area = (e) => ctx.hass.entities?.[e]?.area_id || ctx.hass.devices?.[ctx.hass.entities?.[e]?.device_id]?.area_id || "";
  const room = V.edit?.room || "", near = (e) => (area(e) && (area(e) === room || ctx.name(e).toLowerCase().includes(String(room).toLowerCase())) ? 0 : 1);
  const ids = Object.keys(ctx.hass.states).filter((e) => e.startsWith("light.")).sort((a, b) => near(a) - near(b) || ctx.name(a).localeCompare(ctx.name(b), "da"));
  return `<label class="m3-ent"><span>${esc(ctx.t("Lyset følger"))}</span><select data-in="m3-ent" data-l="${esc(L.id)}"><option value="">${esc(ctx.t("Ingen"))}</option>${ids.map((e) => `<option value="${esc(e)}"${e === cur ? " selected" : ""}>${esc(ctx.name(e))}</option>`).join("")}</select></label>`;
}
const QSVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/></svg>`;
export const editing = (roomId) => V.edit?.room === roomId;

let saveTimer = null;
function saveShows(ctx) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const e = V.edit;
    if (!e) return;
    const m = JSON.parse(JSON.stringify(cfg3(ctx)));
    m.things = m.things || {};
    if (e.near) {
      m.opts = m.opts || {};
      const o = (m.opts[e.room] = { ...(m.opts[e.room] || {}) });
      [o.near, o.nearOp] = [e.near[0], e.near[1]];
    }
    for (const [id, v] of Object.entries(e.show)) {
      const k = `${e.room}:${id}`;
      const cur = m.things[k] || {};
      if (v) m.things[k] = { ...cur, show: v };
      else if (cur.dx || cur.dz || cur.turn) m.things[k] = { ...cur, show: 0 };
      else delete m.things[k];
    }
    try {
      await ctx.save("model3d", m);
      if (V.R && V.room === e.room) await syncDrawing(ctx, e.room, V.R);
    } catch (err) {
      ctx.toast(ctx.t("Det kunne ikke gemmes."));
    }
  }, 600);
}

/* ------------------------------------------------------------------ one house: Husbyggeren's drawing follows the 3D room
   What a room in 3D shows is what the drawing (Husbyggeren, Sikkerhed's plan, the doll's house) shows: the file's
   furniture and the library's pieces as Husbyggeren furniture (m3: 1, m3r: room), Husbyggeren's own furniture and the
   lamps hidden in 3D hidden in the drawing too (off3: 1). Nothing is deleted. */
const LIB2D = { sofa: "sofa", sofabed: "sofa", arm: "arm", lounge: "lounge", table: "table", tround: "table", chair: "chair", coffee: "coffee", coffeem: "coffee", sidet: "coffee", trolley: "coffee", pouf: "stool", stool: "stool", bedh: "bed2", bed2: "bed2", bed1: "bed1", jbed: "bed1", cot: "crib", nightstand: "dresser", dresser: "dresser", desk: "desk", ochair: "ochair", wardp: "wardrobe", wardl: "wardrobe", wardrobe: "wardrobe", tallc: "wardrobe", modd: "wardrobe", kbase: "counter", ksink: "sink", kisland: "island", winec: "counter", vitrine: "shelf", shelf: "shelf", wallunit: "shelf", toyshelf: "shelf", montana: "sideboard", tvw: "tvbench", rug: "rug", rugroad: "rug", ficus: "plant", monstera: "plant", plants: "plant", plant: "plant", vanityw: "sink", tub: "tub", washer: "wm", dryer: "wm", locker: "wardrobe", gym: "sideboard", pshelf: "shelf", wtop: "counter" };
const FILE2D = { sofa: "sofa", bed: "bed2", office: "ochair", arm: "arm", stool: "stool", chair: "chair", desk: "desk", coffee: "coffee", tv: "tvbench", screen: "desk", pc: "desk", table: "table", shelf: "shelf", rug: "rug", curtain: "wshelf", tub: "tub", shower: "shower", toilet: "toilet", tap: "sink", sink: "sink", oven: "ovenc", fridge: "fridgec", washer: "wm", plant: "plant", cabinet: "sideboard", thing: "sideboard" };
const NAME2D = [[/^seng|bed/i, "bed2"], [/sofabord|coffee/i, "coffee"], [/sofa/i, "sofa"], [/kontorstol|office/i, "ochair"], [/stol|chair|ch24/i, "chair"], [/skrivebord|desk/i, "desk"], [/bord|table/i, "table"], [/reol|hylde|shelf/i, "shelf"], [/^tv\b/i, "tvbench"], [/toilet/i, "toilet"], [/badekar|tub/i, "tub"], [/bruser|shower/i, "shower"], [/højskab|garderobe|wardrobe/i, "wardrobe"], [/skab|cabinet/i, "sideboard"], [/plante|plant/i, "plant"], [/tæppe|rug/i, "rug"]];
const inPoly = (x, y, pts) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if (pts[i][1] > y !== pts[j][1] > y && x < ((pts[j][0] - pts[i][0]) * (y - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) c = !c;
  return c;
};
function back(m, X, Z) {
  const a = (X - m.ox) / m.sx, b = (Z - m.oz) / m.sz;
  return m.k === 0 ? [a, b] : m.k === 1 ? [-b, a] : m.k === 2 ? [-a, -b] : [b, -a];
}
/* the room's pieces as Husbyggeren furniture: R the room file (its items, its map), cfg the 3D settings */
export function drawingOf(roomId, R, cfg) {
  const m = R?.map;
  if (!m) return null;
  const sh = (id) => cfg.things?.[`${roomId}:${id}`] || {};
  const ex = new Map((cfg.extra?.[roomId] || []).map((x) => [x.id, x]));
  const furn = [], off = new Set(), on = new Set();
  const piece = (id, name, fk, cx, cz, w, d, turn) => {
    const c = back(m, cx, cz), a = back(m, cx + Math.cos(turn), cz + Math.sin(turn)), k = Math.hypot(a[0] - c[0], a[1] - c[1]) || 1;
    const rot = Math.round((Math.atan2(a[1] - c[1], a[0] - c[0]) * 180) / Math.PI);
    furn.push({ type: "furn", fk, id, name: name || "", x: Math.round(c[0]), y: Math.round(c[1]), w: Math.max(8, Math.round(w * k)), h: Math.max(8, Math.round(d * k)), rot, ent: "", m3: 1, m3r: roomId });
  };
  for (const it of R.items) {
    if (it.gone || !it.lo || it.lo[0] > 1e8) continue;
    const s = sh(it.id), hidden = s.show === 2;
    if (it.lamp != null && !it.lib) {
      (hidden ? off : on).add("m3-" + it.id);
      continue;
    }
    if (String(it.id).startsWith("hb-")) {
      (hidden ? off : on).add(String(it.id).slice(3));
      continue;
    }
    if (hidden) continue;
    if (it.lib) {
      const x = ex.get(it.id), fk = x && (x.fk === "own" ? "sideboard" : LIB2D[x.fk]);
      if (fk) piece(`m3-${roomId}-${it.id}`, x.fk === "own" ? x.name || "" : nameOfFk(x.fk), fk, x.x, x.z, x.w, x.d, x.turn || 0);
      continue;
    }
    // (a file without kinds: by its name; lamps and the smallest things are not furniture in the drawing)
    if (LAMPISH.test(it.n || "") || (it.hi[0] - it.lo[0]) * (it.hi[2] - it.lo[2]) < 0.03) continue;
    const fk = FILE2D[it.k] || (it.k ? null : NAME2D.find(([re]) => re.test(it.n || ""))?.[1] || "sideboard");
    if (!fk) continue;
    // the file's place, plus the family's move not yet in the file (a file made since has it: it.mv, 0.53)
    const mv = it.mv || [0, 0, 0];
    const cx = (it.lo[0] + it.hi[0]) / 2 + (s.dx || 0) - mv[0], cz = (it.lo[2] + it.hi[2]) / 2 + (s.dz || 0) - mv[1];
    piece("m3-" + it.id, it.n, fk, cx, cz, it.hi[0] - it.lo[0], it.hi[2] - it.lo[2], (s.turn || 0) - mv[2]);
  }
  return { furn, off, on };
}
const nameOfFk = (fk) => LIBCAT.get(fk)?.n || "";
/* the drawing brought in line with one room in 3D: saved with the house, if anything changed */
export async function syncDrawing(ctx, roomId, R) {
  const cfg = cfg3(ctx), d = drawingOf(roomId, R, cfg), H = ctx.data?.house;
  if (!d || !H || !Array.isArray(H.items)) return;
  const room = (H.rooms || []).find((r) => r.id === roomId), pts = room?.pts;
  const mine = (it) => it.m3 && it.type === "furn" && (it.m3r === roomId || (!it.m3r && pts && inPoly(it.x, it.y, pts)));
  const items = H.items.filter((it) => !mine(it)).map((it) => {
    const id = it.id;
    if (d.off.has(id) && !it.off3) return { ...it, off3: 1 };
    if (d.on.has(id) && it.off3) {
      const { off3, ...rest } = it;
      void off3;
      return rest;
    }
    return it;
  });
  items.push(...d.furn);
  if (JSON.stringify(items) === JSON.stringify(H.items)) return;
  try {
    await ctx.save("house", { ...H, items });
  } catch (err) {
    console.warn("Hverdagsro: the drawing could not follow the 3D room", err?.message);
  }
}

/* Drawn again with the list where it was: a tap in Møbler must not send the list back to its top */
function keepRows(ctx) {
  const at = ctx.root.querySelector(".m3-rows")?.scrollTop || 0;
  ctx.render(true);
  if (!at) return;
  const put = () => {
    const el = ctx.root.querySelector(".m3-rows");
    if (el && el.scrollTop !== at) el.scrollTop = at;
  };
  put();
  requestAnimationFrame(put);
  setTimeout(put, 120);
}

const acts = {
  // Vend: the room turned a quarter round; remembered on this device
  "m3-turn": (el, ev, ctx) => {
    const id = el.dataset.id;
    TURN[id] = (Math.round(yawOf(ctx, id)) + 1) % 4;
    V.sig = "";
    ctx.render(true);
  },
  // the pencil on a room in 3D: the room's editor (0.44), where everything in it is moved, removed, added and coupled
  "m3-ed": async (el, ev, ctx) => {
    V.edit = null;
    const { openEdit } = await import("./hv-m3-edit.js");
    openEdit(ctx, el.dataset.id, {});
  },
  "m3-meb": (el, ev, ctx) => {
    const id = el.dataset.id;
    if (V.edit?.room === id) {
      saveShows(ctx);
      V.edit = null;
    } else V.edit = { room: id, show: {}, cat: null, sel: null };
    ctx.render(true);
  },
  "m3-near": (el, ev, ctx) => {
    if (!V.edit) return;
    const cur = nearOf(ctx, V.edit.room), v = +el.dataset.v || 0;
    // the openings follow the wall until they are set on their own
    V.edit.near = el.dataset.id === "0" ? [v, cur[1] === cur[0] ? v : cur[1]] : [cur[0], v];
    V.sig = "";
    saveShows(ctx);
    keepRows(ctx);
  },
  "m3-help": (el, ev, ctx) => {
    if (!V.edit) return;
    V.edit.help = !V.edit.help;
    keepRows(ctx);
  },
  // Tilføj: Husbyggeren for this room, with the library open
  "m3-add": async (el, ev, ctx) => {
    const id = el.dataset.id;
    saveShows(ctx);
    V.edit = null;
    const { openEdit } = await import("./hv-m3-edit.js");
    openEdit(ctx, id, { lib: true });
  },
  "m3-show": (el, ev, ctx) => {
    if (!V.edit) return;
    V.edit.show[el.dataset.id] = +el.dataset.v || 0;
    V.sig = "";
    saveShows(ctx);
    keepRows(ctx);
  },
  // on or off at once (the switch): Vis or Skjul
  "m3-vis": (el, ev, ctx) => {
    if (!V.edit) return;
    const id = el.dataset.id, cur = V.edit.show[id] != null ? V.edit.show[id] : showOf(ctx, V.edit.room, id);
    V.edit.show[id] = cur === 2 ? 0 : 2;
    V.sig = "";
    saveShows(ctx);
    keepRows(ctx);
  },
  // Samme sted: this one, the others in its place hidden
  "m3-only": (el, ev, ctx) => {
    if (!V.edit) return;
    for (const id of el.dataset.g.split(",")) V.edit.show[id] = id === el.dataset.id ? 0 : 2;
    V.sig = "";
    saveShows(ctx);
    keepRows(ctx);
  },
  "m3-cat": (el, ev, ctx) => {
    if (!V.edit) return;
    V.edit.cat = el.dataset.c;
    V.edit.sel = null;
    V.edit.top = true;
    ctx.render(true);
  },
  // a piece chosen (in the list, or tapped in the room): marked in the room, its choices open
  "m3-sel": (el, ev, ctx) => {
    if (!V.edit) return;
    V.edit.sel = V.edit.sel === el.dataset.id ? null : el.dataset.id;
    keepRows(ctx);
  },
  // Flyt: Husbyggeren with the piece chosen on the plan
  "m3-move": async (el, ev, ctx) => {
    if (!V.edit) return;
    const room = V.edit.room, id = el.dataset.id;
    saveShows(ctx);
    V.edit = null;
    const { openEdit } = await import("./hv-m3-edit.js");
    openEdit(ctx, room, { sel: id });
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
.m3-meb { position: fixed; left: 16px; right: 16px; bottom: calc(70px + env(safe-area-inset-bottom, 0px)); z-index: 60; max-height: 380px; box-sizing: border-box; border-radius: 22px; background: #191726; color: #F1EFFA; padding: 6px 12px 4px; box-shadow: 0 16px 34px -10px rgba(0,0,0,.7), inset 0 0 0 1px rgba(255,255,255,.08); display: flex; flex-direction: column; }
.m3-mebhost.wide .m3-meb { bottom: 24px; left: auto; right: 24px; width: 474px; max-height: 620px; }
.m3-mh { height: 44px; display: flex; align-items: center; flex: none; }
.m3-mh h2 { margin: 0; flex: 1; font-size: 17px; font-weight: 800; }
.m3-done { height: 44px; padding: 0 8px; border: 0; background: transparent; color: #9B83FF; font: inherit; font-size: 15px; font-weight: 800; cursor: pointer; }
.m3-rows { overflow-y: auto; min-height: 0; }
.m3-row { height: 52px; display: flex; align-items: center; gap: 8px; }
.m3-row b { flex: 1; min-width: 0; font-size: 14px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3-segs { flex: none; display: flex; border-radius: 14px; background: #221F33; padding: 2px; }
.m3-seg { height: 44px; padding: 0 9px; border: 0; border-radius: 12px; background: transparent; color: #A7A3BD; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
.m3-seg.on { background: #6E4AFF; color: #fff; }
.m3-ent { display: flex; align-items: center; gap: 10px; padding: 0 0 8px 2px; }
.m3-ent span { flex: none; color: #A7A3BD; font-size: 13px; font-weight: 700; }
.m3-ent select { flex: 1; min-width: 0; height: 44px; border: 0; border-radius: 12px; background: #221F33; color: #F1EFFA; font: inherit; font-size: 14px; padding: 0 10px; }
.m3-none { color: #A7A3BD; font-size: 14px; margin: 8px 0 12px; }
.m3-q { width: 36px; height: 44px; border: 0; padding: 0; background: transparent; color: #A7A3BD; display: grid; place-items: center; cursor: pointer; }
.m3-sp { flex: 1; }
.m3-add { height: 44px; padding: 0 12px 0 9px; border: 5px solid transparent; background-clip: padding-box; border-radius: 22px; background-color: #2E2A45; color: #F1EFFA; font: inherit; font-size: 14px; font-weight: 800; display: flex; align-items: center; gap: 5px; cursor: pointer; }
.m3-mh h2 { flex: none; }
.m3-help { margin: 0 0 6px; padding: 8px 10px; border-radius: 12px; background: #221F33; color: #A7A3BD; font-size: 12px; line-height: 1.4; }
.m3-line { height: 1px; flex: none; background: #2D2A42; margin: 2px 0; }
.m3-live { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 1; overflow: visible; }
.r5-room.m3-turning .m3-live { visibility: hidden; }
.m3-live .lv-door { fill: #10141d; stroke: #8f96a3; stroke-width: .08; vector-effect: none; }
.m3-live .lv-glass { fill: rgba(150,180,220,.12); stroke: none; }
.m3-live .lv-cloth { fill: none; stroke-width: .34; stroke-linecap: round; }
.m3-live .lv-cloth.a { stroke: #6c86b4; } .m3-live .lv-cloth.b { stroke: #c9b79c; }
.m3-live .lv-spin { animation: lvspin 1.1s linear infinite; } .m3-live .lv-spin.slow { animation-duration: 2.4s; }
.m3-live .lv-dot { fill: #6fb7ff; opacity: .75; animation: lvpulse 2.4s ease-in-out infinite; }
.m3-live .lv-oven { fill: #ff9a3c; animation: lvglow 3s ease-in-out infinite; }
.m3-live .lv-ring { fill: none; stroke: #ff5a36; stroke-width: .22; animation: lvglow 2.2s ease-in-out infinite; }
.m3-live .lv-air { fill: none; stroke: rgba(225,232,245,.7); stroke-width: 1.6; stroke-linecap: round; stroke-dasharray: 6 9; animation: lvair 1.6s linear infinite; }
.m3-live .lv-tvb { animation: lvtvb 9s ease-in-out infinite alternate; }
.m3-live .lv-tvt { fill: #fff; font: 800 1.3px system-ui, sans-serif; text-anchor: middle; }
.m3-live .lv-tvs { fill: rgba(255,255,255,.08); animation: lvtv 5s ease-in-out infinite; }
.m3-live .lv-wave { fill: none; stroke: #c9bbff; stroke-width: 1.5; transform-box: fill-box; transform-origin: center; animation: lvwave 1.8s ease-out infinite; opacity: 0; }
@keyframes lvspin { to { transform: rotate(360deg); } }
@keyframes lvpulse { 0%, 100% { opacity: .35; } 50% { opacity: .85; } }
@keyframes lvglow { 0%, 100% { opacity: .45; } 50% { opacity: .85; } }
@keyframes lvair { to { stroke-dashoffset: -15; } }
@keyframes lvtv { 0%, 100% { opacity: 0; } 50% { opacity: 1; } }
@keyframes lvtvb { to { transform: translate(1.2px, -.5px); } }
@keyframes lvwave { 0% { transform: scale(.4); opacity: .8; } 100% { transform: scale(1.6); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .m3-live * { animation: none !important; } .m3-live .lv-wave { opacity: .5; } }
.r5-ib.r5-tune.m3on { box-shadow: 0 0 0 2px #9B83FF; }
.m3-mebhost:not(.wide) .m3-tip { display: none; }
.m3-tip { margin-left: 10px; color: #A7A3BD; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.m3-cats { display: flex; gap: 6px; overflow-x: auto; flex: none; padding: 2px 0 8px; scrollbar-width: none; }
.m3-cats::-webkit-scrollbar { display: none; }
.m3-cat { flex: none; height: 44px; padding: 0 12px; border: 4px solid transparent; background-clip: padding-box; border-radius: 22px; background-color: #221F33; color: #C9C5DD; font: inherit; font-size: 13px; font-weight: 800; display: flex; align-items: center; gap: 6px; cursor: pointer; }
.m3-cat span { min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 9px; background: rgba(255,255,255,.12); font-size: 11px; display: grid; place-items: center; }
.m3-cat.on { background-color: #6E4AFF; color: #fff; }
.m3-cat.warn:not(.on) { background-color: #3A2A1E; color: #FFC58A; }
.m3-it { display: flex; align-items: center; gap: 6px; min-height: 52px; border-radius: 14px; }
.m3-it.sel { background: #24203A; }
.m3-nm { flex: 1; min-width: 0; min-height: 48px; border: 0; padding: 4px 8px; background: transparent; color: inherit; font: inherit; text-align: left; display: flex; flex-direction: column; justify-content: center; cursor: pointer; }
.m3-nm b { font-size: 14px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.m3-nm small { color: #8F8AA8; font-size: 11px; font-weight: 700; }
.m3-it.off .m3-nm b { color: #8F8AA8; }
.m3-sw { flex: none; width: 60px; height: 44px; border: 0; padding: 0; background: transparent; display: grid; place-items: center; cursor: pointer; }
.m3-sw i { width: 44px; height: 26px; border-radius: 13px; background: #3A3652; position: relative; transition: background .15s; }
.m3-sw i::after { content: ""; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 10px; background: #F1EFFA; transition: transform .15s; }
.m3-sw.on i { background: #6E4AFF; }
.m3-sw.on i::after { transform: translateX(18px); }
.m3-more { display: flex; align-items: center; gap: 8px; padding: 2px 4px 10px 8px; flex-wrap: wrap; }
.m3-mv, .m3-only { height: 44px; padding: 0 14px; border: 4px solid transparent; background-clip: padding-box; border-radius: 22px; background-color: #2E2A45; color: #F1EFFA; font: inherit; font-size: 13px; font-weight: 800; cursor: pointer; }
.m3-only { flex: none; padding: 0 10px; }
.m3-grp { border-radius: 16px; background: #1F1C2E; padding: 4px 4px 6px; margin-bottom: 8px; }
.m3-grp p { margin: 6px 8px 2px; color: #FFC58A; font-size: 12px; font-weight: 700; }
.m3-selbox { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
.m3-selbox path { fill: rgba(155,131,255,.16); stroke: #C9BBFF; stroke-width: 2; stroke-dasharray: 5 4; stroke-linejoin: round; }
`;

const en = {
  
  "Lyset følger": "The light follows", Ingen: "None",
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
  "Væg mod dig": "Wall towards you",
  "Vinduer og døre": "Windows and doors",
  "Hvad er Væg mod dig?": "What is the wall towards you?",
  "Væg mod dig er væggen nærmest dig. Vend rummet for at se en anden væg.": "The wall towards you is the wall nearest you. Turn the room to see another wall.",
  Tilføj: "Add",
  Flyt: "Move",
  Lamper: "Lamps",
  Apparater: "Appliances",
  "Skabe og bad": "Cabinets and bath",
  Pynt: "Decoration",
  Vægge: "Walls",
  "Samme sted": "Same place",
  "Står samme sted – vælg hvad der skal vises": "In the same place – choose what to show",
  "Kun denne": "Only this",
  "Tryk på en ting i rummet": "Tap something in the room",
  Grupper: "Groups",
  "Vis {name}": "Show {name}",
  Bibliotek: "Library",
  "3D-filen": "3D file",
  Husbyggeren: "House builder",
};
addTexts({ ...CAT_EN, ...en }, "m3");

const inputs = {
  // a lamp coupled to a light of Home Assistant (kept with the 3D house's lamps)
  "m3-ent": async (el, ev, ctx) => {
    if (ev.type !== "change" || !el.dataset.l) return;
    const m = JSON.parse(JSON.stringify(cfg3(ctx)));
    m.lamps = m.lamps || {};
    m.lamps[el.dataset.l] = { ...(m.lamps[el.dataset.l] || {}), ent: el.value || "" };
    V.sig = "";
    await ctx.save("model3d", m);
    keepRows(ctx);
  },
};
export { catOf as groupOf, GROUPS, nameOf, srcOf, samePlace, applyMap, inPoly };
export default { id: "m3", views: {}, acts, inputs, css, en };
