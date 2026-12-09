/* Hverdagsro – Husbillede (0.34.0): the household's own picture of the house (a top-down render or a plan), for the
   room picker "Kamera" on the Rum tab (hv-hjemrum.js). Prototype: "Kameraet og linsen" (Rumvælger, runde 4).
   Nothing in here knows a household: the picture, the fit of the rooms and the light layers are the family's settings.

   Settings: ctx.data.husbillede, saved with ctx.save("husbillede", …) and checked in validation.py:
     day, night     the picture's address (/local/... or http(s)); night is shown while the sun is down (sun.sun)
     size [w, h]    the picture's own pixels (learned when it loads); every point below is in these pixels
     affine [a..f]  Husbyggeren (cm) → picture: x' = a·x + b·y + c, y' = d·x + e·y + f, fitted from ≥ 3 anchors
     anchors        [{cm: [x, y], px: [x, y]}] the pairs it was fitted from (so the calibration can be opened again)
     rooms          {room id: {poly?: [[x, y]…], pin?: [x, y], cut?: address, hide?: true}} – a room's own outline
                    (moved by hand), where its name sits, a picture of the room alone (a cut-out, same size as the
                    picture, transparent around the room) and rooms left off the picture
     lights         [{entity, url, x?, y?, tints?: [{hue, url}]}] – a light layer per lamp: the picture of that
                    lamp's light (same size as the picture, transparent elsewhere), where the lamp is, and layers
                    already coloured for a hue (shown when the lamp's colour is near it)
   Without a picture the Rum tab is the room list (Hurtighjul) as before.

   Exports
     cfgOf(ctx) → the settings when there is a picture, else null      model(ctx) → the rooms on the picture (memo)
     baseOf(ctx, M) → { url, dim }      stageHtml(ctx, M, lamps, opts) → html, then paintStage(element) draws the lights in it
     fitAffine(pairs), applyAff(A, p), bbox, inPoly, labelPoint, spatialOrder(M), roomAtPx(M, x, y)
     card(ctx) → the "Husbillede" card in Indstillinger › Hjemmet       openCalibrate(ctx, mode)

   Sådan bygges det (performance on a phone, the first prototype crashed Safari): one <img> for the house and one
   <canvas> over it. The lamps that are on are drawn into the canvas once per change, one layer at a time (nothing is
   kept decoded): "lighten", opacity = brightness – a layer is often the whole room lit by that one lamp, so they must
   add up, not cover each other. A coloured lamp uses its coloured layer when one is near its hue, else the white layer
   times its colour. Nothing for lamps that are off; no CSS filters, blend modes or backdrop filters. Lamps without a
   layer glow (a small radial-gradient) at their place in Husbyggeren, mapped through the fit. */
import { esc } from "./hv-core.js";
import * as K from "./hv-roomkit.js";
import { houseModel } from "./hv-house.js";

/* ------------------------------------------------------------------ the settings */
const URL_OK = /^(\/(?!\/)|https?:\/\/)[^\s"'<>()\\`]{0,299}$/;
export const okUrl = (u) => (typeof u === "string" && URL_OK.test(u.trim()) ? u.trim() : "");
export function cfgOf(ctx) {
  const c = ctx?.data?.husbillede;
  if (!c || typeof c !== "object") return null;
  return okUrl(c.day) || okUrl(c.night) ? c : null;
}

/* A picture's own size, learned when it has loaded (the settings keep it, so this is only until it is saved). */
const SIZES = {};
const LOADING = {};
export function learnSize(url, done) {
  if (!url || SIZES[url] || LOADING[url] || typeof Image === "undefined") return SIZES[url] || null;
  LOADING[url] = true;
  const im = new Image();
  im.onload = () => {
    SIZES[url] = [im.naturalWidth, im.naturalHeight];
    delete LOADING[url];
    done?.(SIZES[url]);
  };
  im.onerror = () => delete LOADING[url];
  im.src = url;
  return null;
}
const sizeOf = (c, done) => {
  const s = Array.isArray(c.size) && c.size[0] > 0 && c.size[1] > 0 ? c.size : SIZES[okUrl(c.day) || okUrl(c.night)];
  if (s) return s;
  learnSize(okUrl(c.day) || okUrl(c.night), done);
  return null;
};

/* ------------------------------------------------------------------ geometry */
/* Least squares fit of an affine map cm → px from ≥ 3 pairs (exact for 3). null when the points are on a line. */
export function fitAffine(pairs) {
  const P = (pairs || []).filter((p) => Array.isArray(p?.cm) && Array.isArray(p?.px));
  if (P.length < 3) return null;
  let span = 0;
  for (let i = 0; i < P.length; i++)
    for (let j = i + 1; j < P.length; j++)
      for (let k = j + 1; k < P.length; k++) {
        const [a, b, c] = [P[i].cm, P[j].cm, P[k].cm];
        span = Math.max(span, Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2);
      }
  if (span < 1) return null;
  // centred for a well-conditioned system
  const mx = P.reduce((s, p) => s + p.cm[0], 0) / P.length, my = P.reduce((s, p) => s + p.cm[1], 0) / P.length;
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bu = [0, 0, 0], bv = [0, 0, 0];
  for (const p of P) {
    const r = [p.cm[0] - mx, p.cm[1] - my, 1];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) S[i][j] += r[i] * r[j];
      bu[i] += r[i] * p.px[0];
      bv[i] += r[i] * p.px[1];
    }
  }
  const det = (M) => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
  const D = det(S);
  if (!Number.isFinite(D) || Math.abs(D) < 1e-9) return null;
  const solve = (b) => [0, 1, 2].map((c) => det(S.map((row, i) => row.map((v, j) => (j === c ? b[i] : v)))) / D);
  const [a, b, c0] = solve(bu), [d, e, f0] = solve(bv);
  const A = [a, b, c0 - a * mx - b * my, d, e, f0 - d * mx - e * my];
  return A.every(Number.isFinite) ? A.map((v) => Math.round(v * 1e6) / 1e6) : null;
}
export const applyAff = (A, p) => [A[0] * p[0] + A[1] * p[1] + A[2], A[3] * p[0] + A[4] * p[1] + A[5]];
export function bbox(P) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of P) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}
export function inPoly(x, y, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const areaOf = (P) => Math.abs(P.reduce((s, p, i) => s + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0)) / 2;
/* Where a room's name sits: its centre of mass when that is inside, else the middle of its widest line. */
export function labelPoint(P) {
  let A = 0, cx = 0, cy = 0;
  for (let i = 0; i < P.length; i++) {
    const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % P.length], k = x0 * y1 - x1 * y0;
    A += k;
    cx += (x0 + x1) * k;
    cy += (y0 + y1) * k;
  }
  if (Math.abs(A) > 1e-6) {
    cx /= 3 * A;
    cy /= 3 * A;
    if (inPoly(cx, cy, P)) return [Math.round(cx), Math.round(cy)];
  }
  const b = bbox(P);
  let best = [b.cx, b.cy], bw = -1;
  for (let t = 0.2; t <= 0.8; t += 0.15) {
    const y = b.y + b.h * t, xs = [];
    for (let i = 0; i < P.length; i++) {
      const [xa, ya] = P[i], [xb, yb] = P[(i + 1) % P.length];
      if (ya > y !== yb > y) xs.push(xa + ((y - ya) * (xb - xa)) / (yb - ya));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2)
      if (xs[i + 1] - xs[i] > bw) {
        bw = xs[i + 1] - xs[i];
        best = [(xs[i] + xs[i + 1]) / 2, y];
      }
  }
  return best.map(Math.round);
}

/* ------------------------------------------------------------------ the rooms on the picture */
const MEMO = { c: null, house: null, key: "", M: null };
export function model(ctx) {
  const c = cfgOf(ctx);
  if (!c) return null;
  const size = sizeOf(c, () => ctx.render?.());
  const rooms = K.allRooms(ctx);
  const key = rooms.map((r) => r.id + ":" + r.name).join("|") + "#" + (size || []).join("x");
  if (MEMO.c === c && MEMO.house === ctx.data.house && MEMO.key === key && MEMO.M) return MEMO.M;
  const [W, H] = size || [0, 0];
  const A = Array.isArray(c.affine) && c.affine.length === 6 && c.affine.every(Number.isFinite) ? c.affine : null;
  const out = [];
  for (const r of rooms) {
    const rc = c.rooms?.[r.id] || {};
    if (rc.hide) continue;
    const pts = Array.isArray(r.pts) && r.pts.length >= 3 ? r.pts : null;
    let poly = Array.isArray(rc.poly) && rc.poly.length >= 3 ? rc.poly.map((p) => [+p[0], +p[1]]) : A && pts ? pts.map((p) => applyAff(A, p).map((v) => Math.round(v * 10) / 10)) : null;
    // A room the fit puts (mostly) outside the picture is not on it (a garage beside the render): only its name, if placed.
    if (poly && !rc.poly && W > 0) {
      const b = bbox(poly), iw = Math.max(0, Math.min(W, b.x + b.w) - Math.max(0, b.x)), ih = Math.max(0, Math.min(H, b.y + b.h) - Math.max(0, b.y));
      if (iw * ih < 0.6 * Math.max(1, b.w * b.h)) poly = null;
    }
    const pin = Array.isArray(rc.pin) ? [+rc.pin[0], +rc.pin[1]] : poly ? labelPoint(poly) : null;
    out.push({ id: r.id, r, poly, pin, own: !!rc.poly, cut: okUrl(rc.cut), bb: poly ? bbox(poly) : null, area: poly ? areaOf(poly) : 0 });
  }
  // Where each lamp is: its own point in the settings, else where it is drawn in Husbyggeren (through the fit).
  const lampPos = {};
  if (A) {
    let items = [];
    try {
      items = houseModel(ctx).items || [];
    } catch (e) {
      items = [];
    }
    for (const i of items) if ((i.type === "light" || i.type === "lamp") && i.ent && Number.isFinite(+i.x) && Number.isFinite(+i.y)) lampPos[i.ent] = applyAff(A, [+i.x, +i.y]);
  }
  const layers = new Map();
  for (const l of Array.isArray(c.lights) ? c.lights : []) {
    if (!l || typeof l.entity !== "string") continue;
    const tints = (Array.isArray(l.tints) ? l.tints : []).map((t) => ({ hue: +t.hue || 0, url: okUrl(t.url) })).filter((t) => t.url);
    layers.set(l.entity, { url: okUrl(l.url), tints });
    if (Number.isFinite(+l.x) && Number.isFinite(+l.y) && l.x !== null && l.y !== null) lampPos[l.entity] = [+l.x, +l.y];
  }
  const M = { c, W, H, ready: W > 0 && H > 0, day: okUrl(c.day), night: okUrl(c.night), A, rooms: out, byId: new Map(out.map((x) => [x.id, x])), lampPos, layers };
  M.mapped = out.filter((x) => x.poly || x.pin);
  Object.assign(MEMO, { c, house: ctx.data.house, key, M });
  return M;
}

/* The picture now: the night one while the sun is down (when there is one). Lights are softer on the day picture. */
export function baseOf(ctx, M) {
  const sun = ctx.st?.("sun.sun")?.state;
  const night = sun === "below_horizon";
  const url = night ? M.night || M.day : M.day || M.night;
  return { url, dim: url === M.day && !night && M.night ? 0.45 : url === M.day && !night ? 0.6 : 1, night };
}

/* The room under a point of the picture: the smallest outline around it, else a room shown only by its name. */
export function roomAtPx(M, x, y, near = 0) {
  let best = null, ba = Infinity;
  for (const r of M.rooms) if (r.poly && r.area < ba && inPoly(x, y, r.poly)) {
    best = r.id;
    ba = r.area;
  }
  if (best || !near) return best;
  let bd = near;
  for (const r of M.rooms)
    if (!r.poly && r.pin) {
      const d = Math.hypot(r.pin[0] - x, r.pin[1] - y);
      if (d < bd) {
        bd = d;
        best = r.id;
      }
    }
  return best;
}

/* ------------------------------------------------------------------ the light on the picture */
const COLOR_MODES = new Set(["hs", "xy", "rgb", "rgbw", "rgbww"]);
function hueOf([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (Math.round(h * 60) + 360) % 360;
}
const hueDist = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
/* The colour a layer's light is drawn in: a coloured lamp's own, a white lamp's warmth a little. */
const towards = (c, k) => c.map((v) => Math.round(255 + (v - 255) * k));
function tintOf(c, colour) {
  const mx = Math.max(...c, 1);
  return towards(c.map((v) => (v * 255) / mx), colour ? 1 : 0.35);
}
/* What the stage shows now (one at a time: the page and the lens over it are the same house). */
let STAGE = null;
/* lamps: [{ id, s (1 on, 0 off, -1 doesn't answer), b (0–1 or null), c: [r, g, b] }] (hv-hjemrum.js lampOf). */
export function stageHtml(ctx, M, lamps, { base = null, cap = 60, glowK = 1 } = {}) {
  const B = base || baseOf(ctx, M);
  const scale = M.W / 1206;
  const on = [];
  const seen = new Set();
  for (const l of lamps) if (l.s === 1 && !seen.has(l.id)) {
    seen.add(l.id);
    on.push(l);
  }
  const layers = [], glows = [];
  for (const l of on) {
    const colour = COLOR_MODES.has(ctx.st?.(l.id)?.attributes?.color_mode);
    const b = l.b == null ? 1 : l.b;
    const L = M.layers.get(l.id);
    if (L && (L.url || L.tints.length) && layers.length < cap) {
      let url = L.url, tint = l.b == null && !colour ? null : tintOf(l.c, colour);
      if (colour && L.tints.length) {
        const h = hueOf(l.c), t = L.tints.slice().sort((p, q) => hueDist(p.hue, h) - hueDist(q.hue, h))[0];
        if (!url || hueDist(t.hue, h) <= 30) {
          url = t.url;
          tint = null;
        }
      }
      if (url) {
        layers.push({ url, a: l.b == null ? 1 : Math.round((0.1 + 0.9 * b) * 20) / 20, tint });
        continue;
      }
    }
    const p = M.lampPos[l.id];
    if (!p) continue;
    const r = Math.round((34 + 80 * Math.sqrt(b)) * scale * glowK);
    const a = Math.min(0.85, (0.3 + 0.5 * Math.sqrt(b)) * B.dim);
    const c = l.c.join(",");
    glows.push(`<i class="hb-gl" style="left:${Math.round(p[0] - r)}px;top:${Math.round(p[1] - r)}px;width:${2 * r}px;height:${2 * r}px;background:radial-gradient(circle,rgba(255,246,226,${a.toFixed(2)}) 0,rgba(${c},${(a * 0.55).toFixed(2)}) 16%,rgba(${c},${(a * 0.16).toFixed(2)}) 45%,rgba(${c},0) 70%)"></i>`);
  }
  const k = Math.min(1, 1600 / Math.max(M.W, M.H, 1));
  STAGE = { base: B.url, layers, w: Math.round(M.W * k), h: Math.round(M.H * k) };
  STAGE.sig = JSON.stringify([STAGE.base, STAGE.w, STAGE.h, layers]);
  return `<img class="hb-base" src="${esc(B.url)}" alt="" draggable="false" width="${M.W}" height="${M.H}"><canvas class="hb-cv" data-hb-cv data-n="${layers.length}" width="${STAGE.w}" height="${STAGE.h}" style="width:${M.W}px;height:${M.H}px" aria-hidden="true"></canvas>${glows.join("")}`;
}

/* The house with its lights in one picture, made again only when a light changes. */
const COMP = { sig: "", cv: null, busy: null };
export const loadImg = (url) =>
  new Promise((done) => {
    const im = new Image();
    im.decoding = "async";
    im.onload = () => done(im);
    im.onerror = () => done(null);
    im.src = url;
  });
const sheetOf = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
async function compose(S) {
  const cv = sheetOf(S.w, S.h), g = cv.getContext("2d");
  let scratch = null;
  if (S.layers.length) {
    const b = await loadImg(S.base);
    if (!b) return null;
    g.drawImage(b, 0, 0, S.w, S.h);
  }
  for (const l of S.layers) {
    if (STAGE !== S && STAGE.sig !== S.sig) return null; // a newer picture is wanted already
    const im = await loadImg(l.url);
    if (!im) continue;
    let src = im;
    if (l.tint) {
      // the layer times the colour, inside the layer's own shape
      scratch = scratch || sheetOf(S.w, S.h);
      const q = scratch.getContext("2d");
      q.globalCompositeOperation = "source-over";
      q.clearRect(0, 0, S.w, S.h);
      q.drawImage(im, 0, 0, S.w, S.h);
      q.globalCompositeOperation = "multiply";
      q.fillStyle = `rgb(${l.tint.join(",")})`;
      q.fillRect(0, 0, S.w, S.h);
      q.globalCompositeOperation = "destination-in";
      q.drawImage(im, 0, 0, S.w, S.h);
      src = scratch;
    }
    g.globalAlpha = l.a;
    g.globalCompositeOperation = "lighten";
    g.drawImage(src, 0, 0, S.w, S.h);
  }
  return cv;
}
/* Draw the lights in every stage under `root` (called after it is drawn; cheap when nothing has changed). Until the new
   picture is ready the old one stays. data-bound (kept by morph, hv-core.js) = drawn once: it fades in. */
export async function paintStage(root) {
  if (!root || !STAGE) return;
  while (COMP.sig !== STAGE.sig) {
    if (COMP.busy) {
      await COMP.busy;
      continue;
    }
    const S = STAGE;
    let free;
    COMP.busy = new Promise((r) => (free = r));
    try {
      const cv = await compose(S);
      if (cv) Object.assign(COMP, { sig: S.sig, cv });
      else if (STAGE.sig === S.sig) Object.assign(COMP, { sig: S.sig, cv: null }); // the picture doesn't load: no lights
    } finally {
      COMP.busy = null;
      free();
    }
  }
  for (const c of root.querySelectorAll("[data-hb-cv]")) {
    if (c._sig === COMP.sig) continue;
    const g = c.getContext("2d");
    c._sig = COMP.sig;
    g.clearRect(0, 0, c.width, c.height);
    if (COMP.cv) g.drawImage(COMP.cv, 0, 0);
    c.setAttribute("data-bound", "1");
  }
}

/* ------------------------------------------------------------------ the order of the rooms: through the walls */
/* Two outlines share a wall when two of their edges lie on the same line and overlap. */
function shareWall(P, Q, tol) {
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    if (L < tol * 2) continue;
    const ux = dx / L, uy = dy / L;
    for (let j = 0; j < Q.length; j++) {
      const c = Q[j], d = Q[(j + 1) % Q.length];
      const dc = Math.abs((c[0] - a[0]) * uy - (c[1] - a[1]) * ux), dd = Math.abs((d[0] - a[0]) * uy - (d[1] - a[1]) * ux);
      if (dc > tol || dd > tol) continue;
      const tc = (c[0] - a[0]) * ux + (c[1] - a[1]) * uy, td = (d[0] - a[0]) * ux + (d[1] - a[1]) * uy;
      const ov = Math.min(L, Math.max(tc, td)) - Math.max(0, Math.min(tc, td));
      if (ov > tol * 3) return true;
    }
  }
  return false;
}
/* Left to right through the house, each step into a room behind the same wall when there is one (the room page's
   arrows and side swipe walk this order). Rooms without an outline come last, by name. */
export function spatialOrder(M) {
  const R = M.rooms.filter((r) => r.poly);
  const n = R.length;
  const tol = Math.max(4, (M.W || 1200) * 0.012);
  const adj = R.map(() => []);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (shareWall(R[i].poly, R[j].poly, tol) || shareWall(R[j].poly, R[i].poly, tol)) (adj[i].push(j), adj[j].push(i));
  const cx = (i) => R[i].pin?.[0] ?? R[i].bb.cx, cy = (i) => R[i].pin?.[1] ?? R[i].bb.cy;
  for (const a of adj) a.sort((p, q) => cx(p) - cx(q) || cy(p) - cy(q));
  const starts = [...Array(n).keys()].sort((p, q) => cx(p) - cx(q) || cy(p) - cy(q)).slice(0, 3);
  let best = [], steps = 0;
  const seen = new Array(n).fill(false), path = [];
  const dfs = (i) => {
    if (++steps > 40000 || best.length === n) return;
    seen[i] = true;
    path.push(i);
    if (path.length > best.length) best = path.slice();
    for (const j of adj[i]) if (!seen[j]) dfs(j);
    path.pop();
    seen[i] = false;
  };
  for (const s of starts) if (best.length < n) dfs(s);
  const order = best.slice();
  // what the walk missed goes next to its nearest room in it
  for (const i of [...Array(n).keys()].filter((k) => !order.includes(k)).sort((p, q) => cx(p) - cx(q))) {
    let at = order.length, bd = Infinity;
    order.forEach((k, pos) => {
      const d = Math.hypot(cx(k) - cx(i), cy(k) - cy(i)) - (adj[i].includes(k) ? 1e5 : 0);
      if (d < bd) {
        bd = d;
        at = pos + 1;
      }
    });
    order.splice(at, 0, i);
  }
  const rest = M.rooms.filter((r) => !r.poly).sort((a, b) => String(a.r.name).localeCompare(String(b.r.name), "da"));
  return [...order.map((i) => R[i].id), ...rest.map((r) => r.id)];
}

/* ------------------------------------------------------------------ calibration: "Læg rummene på billedet" */
const CAL = { el: null, ctx: null, mode: "fit", pairs: [], pend: null, rooms: {}, sel: null, drag: null, M: null, dirty: false };
const svgEl = (d, cls = "") => `<svg class="hb-i ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const I = { x: "M7 7l10 10 M17 7L7 17", undo: "M9 14L4 9l5-5 M4 9h11a5 5 0 0 1 0 10h-3", check: "M5 12.5l4.5 4.5L19 7", back: "M15 5l-7 7 7 7", reset: "M4 4v6h6 M20 12a8 8 0 0 1-14.6 4.5 M4 10a8 8 0 0 1 14.6-4.5" };

/* The drawing's rooms (cm) and the picture, with what has been placed. */
function calRooms(ctx) {
  return K.allRooms(ctx).filter((r) => Array.isArray(r.pts) && r.pts.length >= 3);
}
function calData(ctx) {
  const c = cfgOf(ctx) || {};
  const M = model(ctx);
  const rooms = {};
  for (const [id, v] of Object.entries(c.rooms || {})) rooms[id] = { ...v, poly: v.poly ? v.poly.map((p) => p.slice()) : undefined };
  return { M, rooms, pairs: (c.anchors || []).map((a) => ({ cm: a.cm.slice(), px: a.px.slice() })) };
}
export function openCalibrate(ctx, mode = "fit") {
  closeCal();
  const M = model(ctx);
  if (!M || !M.ready) {
    ctx.toast(ctx.t("Billedet er ikke hentet endnu. Prøv igen om lidt."));
    return;
  }
  const d = calData(ctx);
  Object.assign(CAL, { ctx, mode, pairs: d.pairs, pend: null, rooms: d.rooms, sel: null, drag: null, M, dirty: false, zoom: null });
  const el = document.createElement("div");
  el.className = "hb-cal";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", ctx.t("Læg rummene på billedet"));
  (ctx.root.querySelector("#app") || ctx.root).appendChild(el);
  CAL.el = el;
  ctx._busy = true;
  el.addEventListener("click", calClick);
  el.addEventListener("pointerdown", calDown);
  addEventListener("keydown", calKey, true);
  drawCal();
}
function closeCal() {
  if (!CAL.el) return;
  CAL.el.remove();
  CAL.el = null;
  removeEventListener("keydown", calKey, true);
  const ctx = CAL.ctx;
  if (ctx) {
    ctx._busy = false;
    ctx.render(true);
  }
}
function calKey(e) {
  if (e.key === "Escape" && CAL.el) {
    e.stopPropagation();
    if (CAL.mode === "edit" && CAL.sel) {
      CAL.sel = null;
      drawCal();
    } else closeCal();
  }
}
const curAffine = () => fitAffine(CAL.pairs) || CAL.M.A;
/* A room's outline while calibrating: its own (moved by hand) or the drawing through the fit so far. */
function calPoly(r) {
  const own = CAL.rooms[r.id]?.poly;
  if (own) return own;
  const A = curAffine();
  return A ? r.pts.map((p) => applyAff(A, p)) : null;
}
/* Fit a box of w × h (picture px) into the pane; returns { s, x, y } (page px = x + s · picture px). */
const fitBox = (pw, ph, w, h, pad = 10) => {
  const s = Math.min((pw - 2 * pad) / w, (ph - 2 * pad) / h);
  return { s, x: (pw - w * s) / 2, y: (ph - h * s) / 2 };
};
function drawCal() {
  const ctx = CAL.ctx, M = CAL.M, el = CAL.el;
  if (!el) return;
  const { t } = ctx;
  const rooms = calRooms(ctx);
  const wide = innerWidth >= 860;
  el.classList.toggle("wide", wide);
  const base = baseOf(ctx, M).url;
  const head = (title, sub) => `<div class="hb-ch"><button class="hb-cx" data-hb="close" aria-label="${esc(t("Luk"))}">${svgEl(I.x)}</button><div class="hb-cht"><b>${esc(title)}</b><span>${esc(sub)}</span></div></div>`;
  if (CAL.mode === "fit") {
    const n = CAL.pairs.length;
    const step = CAL.pend ? t("Tryk det samme sted på billedet") : n < 3 ? t("Tryk et hjørne på tegningen") : t("Flere punkter gør det mere præcist – eller gem");
    // the drawing: all rooms in cm (y down, as Husbyggeren draws them)
    const all = rooms.flatMap((r) => r.pts);
    const bb = all.length ? bbox(all) : { x: 0, y: 0, w: 100, h: 100 };
    const A = curAffine();
    el.innerHTML = `${head(t("Læg rummene på billedet"), `${Math.min(n, 3)}/3 · ${step}`)}
      <div class="hb-panes">
        <div class="hb-pane hb-draw" data-pane="draw"><svg data-svg="draw" preserveAspectRatio="xMidYMid meet" viewBox="${bb.x - 40} ${bb.y - 40} ${bb.w + 80} ${bb.h + 80}">
          ${rooms.map((r) => `<polygon points="${r.pts.map((p) => p.join(",")).join(" ")}" class="hb-dr"/>`).join("")}
          ${rooms.map((r) => { const lp = labelPoint(r.pts); return `<text x="${lp[0]}" y="${lp[1]}" class="hb-dt" font-size="${Math.max(18, bb.w / 40)}">${esc(r.name)}</text>`; }).join("")}
          ${CAL.pairs.map((p, i) => `<g class="hb-pt"><circle cx="${p.cm[0]}" cy="${p.cm[1]}" r="${bb.w / 70}"/><text x="${p.cm[0]}" y="${p.cm[1]}" font-size="${bb.w / 55}">${i + 1}</text></g>`).join("")}
          ${CAL.pend ? `<g class="hb-pt pend"><circle cx="${CAL.pend[0]}" cy="${CAL.pend[1]}" r="${bb.w / 60}"/><text x="${CAL.pend[0]}" y="${CAL.pend[1]}" font-size="${bb.w / 55}">${n + 1}</text></g>` : ""}
        </svg><span class="hb-tag">${esc(t("Tegningen"))}</span></div>
        <div class="hb-pane hb-pic" data-pane="pic"><div class="hb-pw" data-pw style="width:${M.W}px;height:${M.H}px"><img src="${esc(base)}" alt="" draggable="false" width="${M.W}" height="${M.H}">
          <svg viewBox="0 0 ${M.W} ${M.H}" width="${M.W}" height="${M.H}">${A ? rooms.map((r) => `<polygon points="${r.pts.map((p) => applyAff(A, p).join(",")).join(" ")}" class="hb-fit"/>`).join("") : ""}
          ${CAL.pairs.map((p, i) => `<g class="hb-pt"><circle cx="${p.px[0]}" cy="${p.px[1]}" r="${M.W / 90}"/><text x="${p.px[0]}" y="${p.px[1]}" font-size="${M.W / 70}">${i + 1}</text></g>`).join("")}</svg></div>
          <span class="hb-tag">${esc(t("Billedet"))}</span><div class="hb-loupe" data-loupe hidden><div class="hb-lw" data-lw style="width:${M.W}px;height:${M.H}px"><img src="${esc(base)}" alt="" draggable="false" width="${M.W}" height="${M.H}"></div><i></i></div></div>
      </div>
      <div class="hb-cf"><span class="hb-dots">${[0, 1, 2].map((i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</span>
        <button class="btn soft" data-hb="undo" ${n || CAL.pend ? "" : "disabled"}>${svgEl(I.undo)}${esc(t("Fortryd"))}</button>
        <button class="btn" data-hb="savefit" ${A && n >= 3 ? "" : "disabled"}>${svgEl(I.check)}${esc(t("Gem"))}</button></div>`;
  } else {
    // edit: the outlines on the picture; tap one to move its corners and its name
    const sel = CAL.sel && rooms.find((r) => r.id === CAL.sel);
    const sub = sel ? t("Træk hjørnerne og navnet på plads") : t("Tryk et rum for at rette det");
    const allR = K.allRooms(ctx);
    el.innerHTML = `${head(sel ? sel.name : t("Ret rummene på billedet"), sub)}
      <div class="hb-panes one"><div class="hb-pane hb-pic hb-edit" data-pane="edit"><div class="hb-pw" data-pw style="width:${M.W}px;height:${M.H}px"><img src="${esc(base)}" alt="" draggable="false" width="${M.W}" height="${M.H}">
        <svg viewBox="0 0 ${M.W} ${M.H}" width="${M.W}" height="${M.H}" data-esvg>${allR
          .map((r) => {
            const P = Array.isArray(r.pts) && r.pts.length >= 3 ? calPoly(r) : CAL.rooms[r.id]?.poly;
            return P ? `<polygon points="${P.map((p) => p.join(",")).join(" ")}" class="hb-ep${r.id === CAL.sel ? " sel" : ""}${CAL.rooms[r.id]?.poly ? " own" : ""}" data-room="${esc(r.id)}"/>` : "";
          })
          .join("")}</svg>
        <div class="hb-handles" data-handles></div></div>
        <div class="hb-loupe" data-loupe hidden><div class="hb-lw" data-lw style="width:${M.W}px;height:${M.H}px"><img src="${esc(base)}" alt="" draggable="false" width="${M.W}" height="${M.H}"></div><i></i></div></div></div>
      <div class="hb-cf">${
        sel
          ? `<button class="btn soft" data-hb="desel">${svgEl(I.back)}${esc(t("Alle rum"))}</button>
        <button class="btn soft" data-hb="reset" ${CAL.rooms[sel.id]?.poly || CAL.rooms[sel.id]?.pin ? "" : "disabled"}>${svgEl(I.reset)}${esc(t("Nulstil"))}</button>
        <label class="hb-cut"><span>${esc(t("Udklip"))}</span><input data-hb-cut="${esc(sel.id)}" value="${esc(CAL.rooms[sel.id]?.cut || "")}" placeholder="/local/…/${esc(sel.name)}.webp" autocomplete="off" spellcheck="false"></label>`
          : `<button class="btn soft" data-hb="tofit">${esc(t("Ankerpunkter"))}</button>`
      }
        <button class="btn" data-hb="saveedit" ${CAL.dirty ? "" : "disabled"}>${svgEl(I.check)}${esc(t("Gem"))}</button></div>`;
  }
  layoutCal();
}
/* Place the picture (and the zoom on a chosen room) in its pane; the handles in page px over it. */
function layoutCal() {
  const el = CAL.el, M = CAL.M;
  const pane = el?.querySelector(".hb-pic");
  const pw = pane?.querySelector("[data-pw]");
  if (!pane || !pw) return;
  const W = pane.clientWidth, H = pane.clientHeight;
  let f = fitBox(W, H, M.W, M.H, 8);
  if (CAL.mode === "edit" && CAL.sel) {
    const r = K.allRooms(CAL.ctx).find((x) => x.id === CAL.sel);
    const P = r && (Array.isArray(r.pts) && r.pts.length >= 3 ? calPoly(r) : CAL.rooms[r.id]?.poly);
    if (P) {
      const b = bbox(P), pad = Math.max(b.w, b.h) * 0.35 + 20;
      const s = Math.min(W / (b.w + 2 * pad), H / (b.h + 2 * pad), 4);
      f = { s, x: W / 2 - b.cx * s, y: H / 2 - b.cy * s };
    }
  }
  CAL.f = f;
  pw.style.transform = `translate(${f.x.toFixed(1)}px,${f.y.toFixed(1)}px) scale(${f.s.toFixed(4)})`;
  pw.style.setProperty("--k", (1 / f.s).toFixed(3));
  if (CAL.mode === "edit") drawHandles();
}
function drawHandles() {
  const box = CAL.el?.querySelector("[data-handles]");
  if (!box) return;
  const r = CAL.sel && K.allRooms(CAL.ctx).find((x) => x.id === CAL.sel);
  if (!r) return (box.innerHTML = "");
  const P = Array.isArray(r.pts) && r.pts.length >= 3 ? calPoly(r) : CAL.rooms[r.id]?.poly;
  if (!P) return (box.innerHTML = "");
  const pin = CAL.rooms[r.id]?.pin || labelPoint(P);
  const t = CAL.ctx.t;
  box.innerHTML =
    P.map((p, i) => `<button class="hb-h" data-corner="${i}" style="left:${p[0]}px;top:${p[1]}px" aria-label="${esc(t("Hjørne {n}", { n: i + 1 }))}"></button>`).join("") +
    `<button class="hb-hn" data-pinh style="left:${pin[0]}px;top:${pin[1]}px" aria-label="${esc(t("Navnet"))}">${esc(r.name)}</button>`;
}
function picPt(e) {
  const pane = CAL.el.querySelector(".hb-pic"), R = pane.getBoundingClientRect(), f = CAL.f;
  return [(e.clientX - R.left - f.x) / f.s, (e.clientY - R.top - f.y) / f.s];
}
function showLoupe(e, p) {
  const pane = CAL.el.querySelector(".hb-pic"), L = pane.querySelector("[data-loupe]"), lw = L?.querySelector("[data-lw]");
  if (!L) return;
  const R = pane.getBoundingClientRect(), rad = 64, k = Math.max(1, CAL.f.s * 3);
  L.hidden = false;
  let ly = e.clientY - R.top - 2 * rad - 46;
  if (ly < 4) ly = e.clientY - R.top + 46;
  L.style.left = `${Math.max(4, Math.min(R.width - 2 * rad - 4, e.clientX - R.left - rad))}px`;
  L.style.top = `${ly}px`;
  lw.style.transform = `translate(${(rad - p[0] * k).toFixed(1)}px,${(rad - p[1] * k).toFixed(1)}px) scale(${k.toFixed(3)})`;
}
function hideLoupe() {
  const L = CAL.el?.querySelector("[data-loupe]");
  if (L) L.hidden = true;
}
function calDown(e) {
  if (e.button > 0 || !CAL.el) return;
  const pane = e.target.closest?.("[data-pane]");
  if (!pane || e.target.closest("input, label, .btn")) return;
  const M = CAL.M;
  if (CAL.mode === "fit" && pane.dataset.pane === "draw") {
    // snap to the nearest corner of a room in the drawing
    const svgD = pane.querySelector("svg"), pt = svgD.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const q = pt.matrixTransform(svgD.getScreenCTM().inverse());
    const scr = svgD.getScreenCTM().a || 1;
    let best = [q.x, q.y], bd = 26 / scr;
    for (const r of calRooms(CAL.ctx))
      for (const c of r.pts) {
        const d = Math.hypot(c[0] - q.x, c[1] - q.y);
        if (d < bd) {
          bd = d;
          best = c.slice();
        }
      }
    if (CAL.pairs.length >= 6) return CAL.ctx.toast(CAL.ctx.t("Seks punkter er nok"));
    CAL.pend = best.map((v) => Math.round(v));
    drawCal();
    return;
  }
  if (CAL.mode === "fit" && pane.dataset.pane === "pic") {
    if (!CAL.pend) return CAL.ctx.toast(CAL.ctx.t("Tryk først et hjørne på tegningen"));
    e.preventDefault();
    const move = (ev) => showLoupe(ev, picPt(ev));
    const up = (ev) => {
      removeEventListener("pointermove", move, true);
      removeEventListener("pointerup", up, true);
      removeEventListener("pointercancel", up, true);
      hideLoupe();
      if (ev.type === "pointercancel") return;
      const p = picPt(ev).map((v) => Math.round(Math.max(0, Math.min(v, 1e5))));
      if (p[0] > M.W || p[1] > M.H) return;
      CAL.pairs.push({ cm: CAL.pend, px: p });
      CAL.pend = null;
      drawCal();
    };
    showLoupe(e, picPt(e));
    addEventListener("pointermove", move, true);
    addEventListener("pointerup", up, true);
    addEventListener("pointercancel", up, true);
    return;
  }
  if (CAL.mode === "edit") {
    const corner = e.target.closest("[data-corner]"), pinh = e.target.closest("[data-pinh]");
    if (corner || pinh) {
      e.preventDefault();
      const r = K.allRooms(CAL.ctx).find((x) => x.id === CAL.sel);
      const P = (Array.isArray(r.pts) && r.pts.length >= 3 ? calPoly(r) : CAL.rooms[r.id]?.poly).map((p) => p.slice());
      const i = corner ? +corner.dataset.corner : -1;
      const move = (ev) => {
        const p = picPt(ev).map((v) => Math.round(v * 10) / 10);
        const cur = (CAL.rooms[r.id] = { ...(CAL.rooms[r.id] || {}) });
        if (i >= 0) {
          P[i] = p;
          cur.poly = P.map((q) => q.slice());
          const poly = CAL.el.querySelector(`[data-room="${CSS.escape(r.id)}"]`);
          poly?.setAttribute("points", P.map((q) => q.join(",")).join(" "));
          poly?.classList.add("own");
          const h = CAL.el.querySelector(`[data-corner="${i}"]`);
          if (h) Object.assign(h.style, { left: `${p[0]}px`, top: `${p[1]}px` });
        } else {
          cur.pin = p;
          Object.assign(pinh.style, { left: `${p[0]}px`, top: `${p[1]}px` });
        }
        CAL.dirty = true;
        showLoupe(ev, p);
      };
      const up = () => {
        removeEventListener("pointermove", move, true);
        removeEventListener("pointerup", up, true);
        removeEventListener("pointercancel", up, true);
        hideLoupe();
        drawCal();
      };
      addEventListener("pointermove", move, true);
      addEventListener("pointerup", up, true);
      addEventListener("pointercancel", up, true);
      return;
    }
    // tap a room
    const p = picPt(e);
    const rooms = K.allRooms(CAL.ctx);
    let hit = null, ba = Infinity;
    for (const r of rooms) {
      const P = Array.isArray(r.pts) && r.pts.length >= 3 ? calPoly(r) : CAL.rooms[r.id]?.poly;
      if (P && inPoly(p[0], p[1], P) && areaOf(P) < ba) {
        ba = areaOf(P);
        hit = r.id;
      }
    }
    if (hit && hit !== CAL.sel) {
      CAL.sel = hit;
      drawCal();
    }
  }
}
async function calClick(e) {
  const b = e.target.closest("[data-hb]");
  if (!b || !CAL.el) return;
  const ctx = CAL.ctx, k = b.dataset.hb;
  if (k === "close") return closeCal();
  if (k === "undo") {
    if (CAL.pend) CAL.pend = null;
    else CAL.pairs.pop();
    return drawCal();
  }
  if (k === "tofit") {
    CAL.mode = "fit";
    return drawCal();
  }
  if (k === "desel") {
    CAL.sel = null;
    return drawCal();
  }
  if (k === "reset" && CAL.sel) {
    const cur = { ...(CAL.rooms[CAL.sel] || {}) };
    delete cur.poly;
    delete cur.pin;
    CAL.rooms[CAL.sel] = cur;
    CAL.dirty = true;
    return drawCal();
  }
  if (k === "savefit" || k === "saveedit") {
    const c = cfgOf(ctx) || {};
    const next = { ...c, size: [CAL.M.W, CAL.M.H], rooms: cleanRooms(CAL.rooms) };
    if (k === "savefit") {
      const A = fitAffine(CAL.pairs);
      if (!A) return ctx.toast(ctx.t("Punkterne ligger på en linje. Vælg hjørner langt fra hinanden."));
      next.affine = A;
      next.anchors = CAL.pairs.slice(0, 8);
    }
    if (await ctx.save("husbillede", next)) {
      ctx.toast(k === "savefit" ? ctx.t("Rummene er lagt på billedet") : ctx.t("Rummene er rettet"));
      CAL.M = model(ctx) || CAL.M;
      CAL.dirty = false;
      if (k === "savefit") {
        CAL.mode = "edit";
        CAL.sel = null;
      }
      drawCal();
    }
  }
}
function cleanRooms(rooms) {
  const out = {};
  for (const [id, v] of Object.entries(rooms || {})) {
    const x = {};
    if (Array.isArray(v.poly) && v.poly.length >= 3) x.poly = v.poly.map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
    if (Array.isArray(v.pin)) x.pin = v.pin.map((q) => Math.round(q));
    if (okUrl(v.cut)) x.cut = okUrl(v.cut);
    if (v.hide) x.hide = true;
    if (Object.keys(x).length) out[id] = x;
  }
  return out;
}
/* The cut-out's address is typed in the edit footer. */
if (typeof addEventListener === "function")
  addEventListener(
    "input",
    (e) => {
      const inp = e.composedPath?.()[0];
      if (!CAL.el || !inp?.dataset?.hbCut) return;
      const id = inp.dataset.hbCut;
      CAL.rooms[id] = { ...(CAL.rooms[id] || {}), cut: inp.value.trim() };
      CAL.dirty = true;
      CAL.el.querySelector('[data-hb="saveedit"]')?.removeAttribute("disabled");
    },
    true
  );
if (typeof addEventListener === "function") addEventListener("resize", () => CAL.el && layoutCal());

/* ------------------------------------------------------------------ the card in Indstillinger › Hjemmet */
export function card(ctx) {
  if (!ctx.isParent || !ctx.on("house")) return "";
  const { t } = ctx;
  const c = ctx.data.husbillede || {};
  const M = model(ctx);
  const rooms = K.allRooms(ctx);
  const on = M ? M.rooms.filter((r) => r.poly).length : 0;
  const lays = (c.lights || []).length;
  const drawn = rooms.filter((r) => Array.isArray(r.pts) && r.pts.length >= 3).length;
  const pic = M?.ready
    ? `<div class="hb-prev" style="aspect-ratio:${M.W}/${M.H}"><img src="${esc(baseOf(ctx, M).url)}" alt="" loading="lazy"><svg viewBox="0 0 ${M.W} ${M.H}" preserveAspectRatio="none">${M.rooms
        .filter((r) => r.poly)
        .map((r) => `<polygon points="${r.poly.map((p) => p.join(",")).join(" ")}"/>`)
        .join("")}</svg></div>`
    : "";
  const status = M ? (M.ready ? t("{n} af {m} rum er på billedet · {l} lyslag", { n: on, m: rooms.length, l: lays }) : t("Henter billedet …")) : t("Intet billede – Rum viser listen over rummene");
  return `<section class="card hb-card" data-st="hjemmet" id="husbillede"><div class="card-head"><h2>${esc(t("Husbillede"))}</h2><span class="meta">${esc(t("Rumvælgeren"))}</span></div>
    <p class="t-sub" style="margin:-6px 0 12px">${esc(t("Jeres hus set oppefra: vælg rummet direkte på billedet."))}</p>
    ${pic}
    <div class="hb-fields">
      <label><span>${esc(t("Billede"))}</span><input data-in="hb-url" data-k="day" value="${esc(c.day || "")}" placeholder="/local/hus/dag.webp" autocomplete="off" spellcheck="false" inputmode="url"></label>
      <label><span>${esc(t("Om aftenen (valgfrit)"))}</span><input data-in="hb-url" data-k="night" value="${esc(c.night || "")}" placeholder="/local/hus/nat.webp" autocomplete="off" spellcheck="false" inputmode="url"></label>
    </div>
    <p class="hb-stat num">${esc(status)}</p>
    <div class="hb-acts">
      <button class="btn" data-act="hb-cal" data-k="fit" ${M?.ready && drawn ? "" : "disabled"}>${esc(t("Læg rummene på"))}</button>
      <button class="btn soft" data-act="hb-cal" data-k="edit" ${M?.ready && (M.A || on) ? "" : "disabled"}>${esc(t("Ret rummene"))}</button>
      <button class="btn soft" data-act="hb-layers" ${M ? "" : "disabled"}>${esc(t("Lyslag"))}${lays ? ` <span class="num">${lays}</span>` : ""}</button>
      <button class="btn soft" data-act="hb-json">JSON</button>
      ${M ? `<button class="btn soft" data-act="hb-remove">${esc(t("Fjern"))}</button>` : ""}
    </div>
    ${M && !drawn ? `<p class="t-sub">${esc(t("Tegn rummene i Husbyggeren først, så kan de lægges på billedet."))}</p>` : ""}</section>`;
}

/* The light layers: a lamp, the picture of its light, and (optional) a coloured one with its hue. */
function layersHtml(ctx, list) {
  const { t } = ctx;
  const ents = [...ctx.entities("light"), ...ctx.entities("switch")];
  const opts = (sel) => `<option value="">${esc(t("Vælg lampe"))}</option>${ents.map((id) => `<option value="${esc(id)}" ${id === sel ? "selected" : ""}>${esc(ctx.name(id))}</option>`).join("")}`;
  return `<div class="hb-lays"><h2>${esc(t("Lyslag"))}</h2><p class="t-sub">${esc(t("Et billede pr. lampe af dens lys, samme størrelse som husbilledet og gennemsigtigt omkring lyset. Det vises, når lampen er tændt."))}</p>
    <div class="hb-lrows">${list
      .map(
        (l, i) => `<div class="hb-lrow" data-i="${i}"><select data-hl="entity" aria-label="${esc(t("Lampe"))}">${opts(l.entity)}</select>
      <input data-hl="url" value="${esc(l.url || "")}" placeholder="/local/…_lys.webp" aria-label="${esc(t("Lyslag"))}" autocomplete="off" spellcheck="false">
      <input data-hl="tint" value="${esc(l.tints?.[0]?.url || "")}" placeholder="${esc(t("Farvet lag (valgfrit)"))}" aria-label="${esc(t("Farvet lag (valgfrit)"))}" autocomplete="off" spellcheck="false">
      <input data-hl="hue" type="number" min="0" max="359" value="${l.tints?.[0] ? l.tints[0].hue : 0}" aria-label="${esc(t("Farvetone"))}">
      <button class="iconbtn" data-hl-del="${i}" aria-label="${esc(t("Fjern"))}">${svgEl(I.x)}</button></div>`
      )
      .join("")}</div>
    <button class="btn soft sm" data-hl-add>${esc(t("Tilføj lyslag"))}</button>
    <div class="sheet-actions"><button class="btn soft" data-close>${esc(t("Annullér"))}</button><button class="btn" data-hl-save>${esc(t("Gem"))}</button></div></div>`;
}
function readLayers(el) {
  return [...el.querySelectorAll(".hb-lrow")].map((row) => {
    const v = (k) => row.querySelector(`[data-hl="${k}"]`)?.value.trim() || "";
    const old = (CAL.lays || [])[+row.dataset.i] || {};
    const l = { entity: v("entity"), url: v("url") };
    if (Number.isFinite(+old.x) && old.x !== null && old.y !== null && Number.isFinite(+old.y)) Object.assign(l, { x: old.x, y: old.y });
    if (v("tint")) l.tints = [{ hue: Math.max(0, Math.min(359, Math.round(+v("hue") || 0))), url: v("tint") }, ...(old.tints || []).slice(1)];
    return l;
  });
}
function openLayers(ctx) {
  CAL.lays = ((ctx.data.husbillede || {}).lights || []).map((l) => ({ ...l }));
  const s = ctx.sheet(layersHtml(ctx, CAL.lays), { wide: true, cls: "hb-lsheet" });
  s.el.addEventListener("click", async (e) => {
    if (e.target.closest("[data-hl-add]")) {
      CAL.lays = [...readLayers(s.el), { entity: "", url: "" }];
      s.el.innerHTML = layersHtml(ctx, CAL.lays);
      s.el.querySelector(".hb-lrow:last-child select")?.focus();
    }
    const del = e.target.closest("[data-hl-del]");
    if (del) {
      CAL.lays = readLayers(s.el).filter((_, i) => i !== +del.dataset.hlDel);
      s.el.innerHTML = layersHtml(ctx, CAL.lays);
    }
    if (e.target.closest("[data-hl-save]")) {
      const lights = readLayers(s.el).filter((l) => l.entity && (l.url || l.tints));
      if (await ctx.save("husbillede", { ...(ctx.data.husbillede || {}), lights })) {
        s.close();
        ctx.toast(ctx.t("Lyslagene er gemt"));
        ctx.render(true);
      }
    }
  });
}
function openJson(ctx) {
  const { t } = ctx;
  const cur = JSON.stringify(ctx.data.husbillede || {}, null, 1);
  const s = ctx.sheet(`<div class="hb-json"><h2>${esc(t("Husbillede som JSON"))}</h2><p class="t-sub">${esc(t("Kopiér indstillingerne, eller sæt dem fra en anden Hverdagsro ind her."))}</p>
    <textarea spellcheck="false" autocomplete="off" aria-label="JSON">${esc(cur)}</textarea>
    <div class="sheet-actions"><button class="btn soft" data-close>${esc(t("Luk"))}</button><button class="btn" data-hbj>${esc(t("Gem"))}</button></div></div>`, { wide: true });
  s.el.querySelector("[data-hbj]").addEventListener("click", async () => {
    let v;
    try {
      v = JSON.parse(s.el.querySelector("textarea").value || "{}");
    } catch (err) {
      return ctx.toast(t("Det er ikke gyldig JSON"));
    }
    if (await ctx.save("husbillede", v)) {
      s.close();
      ctx.toast(t("Husbilledet er gemt"));
      ctx.render(true);
    }
  });
}

const acts = {
  "hb-cal": (el, ev, ctx) => openCalibrate(ctx, el.dataset.k || "fit"),
  "hb-layers": (el, ev, ctx) => openLayers(ctx),
  "hb-json": (el, ev, ctx) => openJson(ctx),
  "hb-remove": (el, ev, ctx) =>
    ctx.confirm(ctx.t("Fjern husbilledet?"), ctx.t("Rum viser listen over rummene igen. Billederne bliver liggende i Home Assistant."), ctx.t("Fjern"), async () => {
      if (await ctx.save("husbillede", {})) ctx.render(true);
    }),
};
const inputs = {
  "hb-url": async (el, ev, ctx) => {
    if (ev.type !== "change") return;
    const k = el.dataset.k, v = el.value.trim();
    if (v && !okUrl(v)) return ctx.toast(ctx.t("Skriv en adresse som /local/hus/billede.webp"));
    const c = { ...(ctx.data.husbillede || {}), [k]: v };
    if (!okUrl(c.day) && !okUrl(c.night)) return ctx.save("husbillede", {}).then(() => ctx.render(true));
    // the picture's own size comes with it (the outlines are in its pixels)
    const main = okUrl(c.day) || okUrl(c.night);
    const done = async (sz) => {
      if (await ctx.save("husbillede", { ...c, size: sz || c.size })) ctx.render(true);
    };
    if (SIZES[main]) return done(SIZES[main]);
    const got = learnSize(main, done);
    if (!got) await ctx.save("husbillede", c);
  },
};

const css = `
/* ---------- Husbillede: the stage (shared by the picker), the calibration, the card (hb-) ---------- */
.hb-base, .hb-cv { position: absolute; left: 0; top: 0; display: block; max-width: none; pointer-events: none; -webkit-user-drag: none; user-select: none; }
.hb-cv { transition: opacity .6s ease; } .hb-cv:not([data-bound]) { opacity: 0; }
.hb-gl { position: absolute; border-radius: 50%; pointer-events: none; }
/* the card */
.hb-prev { position: relative; width: 100%; max-height: 260px; border-radius: 16px; overflow: hidden; background: #0F0E22; margin-bottom: 12px; }
.hb-prev img, .hb-prev svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.hb-prev polygon { fill: rgba(185,168,255,.12); stroke: #B9A8FF; stroke-width: 3; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.hb-fields { display: grid; grid-template-columns: 1fr; gap: 10px; }
@media (min-width: 700px) { .hb-fields { grid-template-columns: 1fr 1fr; } }
.hb-fields label { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; font-weight: 700; color: var(--muted); }
.hb-fields input, .hb-cut input, .hb-lrow input, .hb-lrow select { height: 44px; box-sizing: border-box; border-radius: 12px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: inherit; font-size: 14px; padding: 0 12px; min-width: 0; }
.hb-stat { margin: 10px 0 0; font-size: 12.5px; font-weight: 700; color: var(--muted); }
.hb-acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; } .hb-acts .btn { min-height: 44px; }
.hb-lrows { display: flex; flex-direction: column; gap: 8px; margin: 12px 0; }
.hb-lrow { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.4fr) minmax(0, 1fr) 72px 44px; gap: 6px; align-items: center; }
@media (max-width: 700px) { .hb-lrow { grid-template-columns: minmax(0, 1fr) 72px 44px; } .hb-lrow select { grid-column: 1 / -1; } }
.hb-json textarea { width: 100%; min-height: 50vh; box-sizing: border-box; border-radius: 14px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font: 12px/1.45 ui-monospace, Menlo, monospace; padding: 12px; margin-top: 10px; }
/* the calibration: full screen */
.hb-cal { position: fixed; inset: 0; z-index: 70; display: flex; flex-direction: column; background: var(--bg); color: var(--ink); font-family: var(--font-body); touch-action: none; -webkit-user-select: none; user-select: none; }
.hb-ch { display: flex; align-items: center; gap: 10px; padding: calc(10px + env(safe-area-inset-top, 0px)) 14px 8px; }
.hb-cx { width: 44px; height: 44px; flex: none; border: 0; border-radius: 50%; display: grid; place-items: center; background: var(--surface-2); color: var(--ink); cursor: pointer; }
.hb-i { width: 20px; height: 20px; flex: none; }
.hb-cht { display: flex; flex-direction: column; gap: 2px; min-width: 0; } .hb-cht b { font-family: var(--font-display); font-size: 20px; line-height: 24px; } .hb-cht span { font-size: 13px; font-weight: 600; color: var(--muted); }
.hb-panes { flex: 1; min-height: 0; display: grid; grid-template-rows: 1fr 1.25fr; gap: 8px; padding: 0 10px; }
.hb-cal.wide .hb-panes { grid-template-rows: none; grid-template-columns: 1fr 1.4fr; }
.hb-panes.one, .hb-cal.wide .hb-panes.one { grid-template-rows: 1fr; grid-template-columns: 1fr; }
.hb-pane { position: relative; min-height: 0; border-radius: 18px; overflow: hidden; background: #0F0E22; }
.hb-draw { background: var(--surface); box-shadow: inset 0 0 0 1px var(--line); }
.hb-draw svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.hb-dr { fill: color-mix(in srgb, var(--violet) 8%, transparent); stroke: var(--ink); stroke-width: 3; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.hb-dt { fill: var(--muted); font-weight: 700; text-anchor: middle; dominant-baseline: middle; pointer-events: none; }
.hb-pt circle { fill: #FF5C8A; stroke: #fff; stroke-width: 3; vector-effect: non-scaling-stroke; } .hb-pt.pend circle { fill: #FFB547; }
.hb-pt text { fill: #fff; font-weight: 800; text-anchor: middle; dominant-baseline: central; pointer-events: none; }
.hb-tag { position: absolute; left: 10px; top: 10px; height: 24px; padding: 0 10px; border-radius: 12px; display: flex; align-items: center; font-size: 11.5px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; background: rgba(16,14,34,.8); color: #fff; pointer-events: none; }
.hb-pw { position: absolute; left: 0; top: 0; transform-origin: 0 0; transition: transform .45s cubic-bezier(.3,.75,.2,1); }
.hb-pw > img, .hb-pw > svg { position: absolute; left: 0; top: 0; display: block; max-width: none; }
.hb-fit { fill: rgba(185,168,255,.14); stroke: #B9A8FF; stroke-width: calc(2.5px * var(--k, 1)); stroke-linejoin: round; }
.hb-ep { fill: rgba(255,255,255,.04); stroke: rgba(255,255,255,.65); stroke-width: calc(2px * var(--k, 1)); stroke-linejoin: round; }
.hb-ep.own { stroke: #FFC46B; } .hb-ep.sel { fill: rgba(185,168,255,.2); stroke: #fff; stroke-width: calc(3px * var(--k, 1)); }
.hb-handles { position: absolute; left: 0; top: 0; }
.hb-h { position: absolute; width: calc(44px * var(--k, 1)); height: calc(44px * var(--k, 1)); margin: calc(-22px * var(--k, 1)) 0 0 calc(-22px * var(--k, 1)); border: 0; padding: 0; border-radius: 50%; background: transparent; cursor: grab; touch-action: none; }
.hb-h::after { content: ""; position: absolute; left: 50%; top: 50%; width: calc(14px * var(--k, 1)); height: calc(14px * var(--k, 1)); margin: calc(-7px * var(--k, 1)) 0 0 calc(-7px * var(--k, 1)); border-radius: 50%; background: #fff; box-shadow: 0 0 0 calc(3px * var(--k, 1)) #6D4AE0; }
.hb-hn { position: absolute; transform: translate(-50%, -50%) scale(var(--k, 1)); min-height: 44px; padding: 0 14px; border: 0; border-radius: 22px; background: rgba(16,14,34,.88); color: #fff; font: 800 13px var(--font-body); white-space: nowrap; cursor: grab; touch-action: none; box-shadow: inset 0 0 0 1.5px #B9A8FF; }
.hb-loupe { position: absolute; width: 128px; height: 128px; border-radius: 50%; overflow: hidden; background: #0F0E22; box-shadow: 0 0 0 3px #fff, 0 0 0 7px rgba(20,17,42,.55); pointer-events: none; z-index: 3; }
.hb-loupe[hidden] { display: none; }
.hb-lw { position: absolute; left: 0; top: 0; transform-origin: 0 0; } .hb-lw img { display: block; max-width: none; }
.hb-loupe i { position: absolute; left: 50%; top: 50%; width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 50%; box-shadow: 0 0 0 2px #fff, 0 0 0 4px rgba(20,17,42,.6); }
.hb-cf { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 14px calc(12px + env(safe-area-inset-bottom, 0px)); }
.hb-cf .btn { min-height: 48px; display: inline-flex; align-items: center; gap: 6px; } .hb-cf .btn:last-child { margin-left: auto; }
.hb-dots { display: flex; gap: 6px; margin-right: 4px; } .hb-dots i { width: 10px; height: 10px; border-radius: 50%; background: var(--line); } .hb-dots i.on { background: var(--violet); }
.hb-cut { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 200px; font-size: 12.5px; font-weight: 700; color: var(--muted); } .hb-cut input { flex: 1; }
@media (prefers-reduced-motion: reduce) { .hb-pw, .hb-cv { transition: none; } }
`;

const en = {
  "Billedet er ikke hentet endnu. Prøv igen om lidt.": "The picture hasn't loaded yet. Try again in a moment.",
  "Læg rummene på billedet": "Put the rooms on the picture",
  "Tryk det samme sted på billedet": "Tap the same spot on the picture",
  "Tryk et hjørne på tegningen": "Tap a corner in the drawing",
  "Flere punkter gør det mere præcist – eller gem": "More points make it more precise – or save",
  Tegningen: "The drawing",
  Billedet: "The picture",
  Fortryd: "Undo",
  Gem: "Save",
  Luk: "Close",
  "Træk hjørnerne og navnet på plads": "Drag the corners and the name into place",
  "Tryk et rum for at rette det": "Tap a room to adjust it",
  "Ret rummene på billedet": "Adjust the rooms on the picture",
  "Alle rum": "All rooms",
  Nulstil: "Reset",
  Udklip: "Cut-out",
  Ankerpunkter: "Anchor points",
  "Hjørne {n}": "Corner {n}",
  Navnet: "The name",
  "Seks punkter er nok": "Six points are enough",
  "Tryk først et hjørne på tegningen": "First tap a corner in the drawing",
  "Punkterne ligger på en linje. Vælg hjørner langt fra hinanden.": "The points are on a line. Pick corners far apart.",
  "Rummene er lagt på billedet": "The rooms are on the picture",
  "Rummene er rettet": "The rooms are adjusted",
  "{n} af {m} rum er på billedet · {l} lyslag": "{n} of {m} rooms are on the picture · {l} light layers",
  "Henter billedet …": "Loading the picture …",
  "Intet billede – Rum viser listen over rummene": "No picture – Rooms shows the list of rooms",
  Husbillede: "House picture",
  Rumvælgeren: "The room picker",
  "Jeres hus set oppefra: vælg rummet direkte på billedet.": "Your house from above: pick the room right on the picture.",
  Billede: "Picture",
  "Om aftenen (valgfrit)": "In the evening (optional)",
  "Læg rummene på": "Put the rooms on",
  "Ret rummene": "Adjust the rooms",
  Lyslag: "Light layers",
  Fjern: "Remove",
  "Tegn rummene i Husbyggeren først, så kan de lægges på billedet.": "Draw the rooms in the House builder first, then they can be put on the picture.",
  "Vælg lampe": "Choose a lamp",
  "Et billede pr. lampe af dens lys, samme størrelse som husbilledet og gennemsigtigt omkring lyset. Det vises, når lampen er tændt.": "One picture per lamp of its light, the same size as the house picture and transparent around the light. It shows when the lamp is on.",
  Lampe: "Lamp",
  "Farvet lag (valgfrit)": "Coloured layer (optional)",
  Farvetone: "Hue",
  "Tilføj lyslag": "Add a light layer",
  Annullér: "Cancel",
  "Lyslagene er gemt": "The light layers are saved",
  "Husbillede som JSON": "House picture as JSON",
  "Kopiér indstillingerne, eller sæt dem fra en anden Hverdagsro ind her.": "Copy the settings, or paste them from another Hverdagsro here.",
  "Det er ikke gyldig JSON": "That isn't valid JSON",
  "Husbilledet er gemt": "The house picture is saved",
  "Fjern husbilledet?": "Remove the house picture?",
  "Rum viser listen over rummene igen. Billederne bliver liggende i Home Assistant.": "Rooms shows the list of rooms again. The pictures stay in Home Assistant.",
  "Skriv en adresse som /local/hus/billede.webp": "Type an address like /local/house/picture.webp",
};

export default { id: "husbillede", views: {}, acts, inputs, css, en };
