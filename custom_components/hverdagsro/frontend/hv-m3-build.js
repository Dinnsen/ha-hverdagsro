/* Hverdagsro – one room of the house in 3D, made from the house's model (.glb): its floor, its walls with their doors,
   windows and niches as the model has them, the furniture and the lamps, simplified so a phone can draw it. Plain
   arithmetic: it runs in the import's worker and in the tests.

     buildRoom(G, A, room, opts) → a room's mesh before its light is baked (see bake in hv-m3-bake.js)
       G: parseGlb's model, A: analyse's answer, room: one of A.rooms
       opts: { rtype, things: { id → { show, off: [dx, dz, turn] } }, extra: [{ id, kind, x, z, w, d, turn, col }] }
     The mesh: { pos, nrm, col, emi, own, grp, F, lamps, groups, items, pts, out, floor, h }
       grp   per triangle: -1 floor and what always shows, a wall's side (0 …), 500 + side a window's glass, 1000 + i an item
       own   per triangle: -3 walls and floor (they get a smooth light), -2 glass, a lamp's index, -1 the rest
       emi   per triangle: [lamp index + 1, strength] for what glows; 99 = a window's glass */
import { trisOf } from "./hv-m3-glb.js";
import { areaOf, inPts, distSeg } from "./hv-m3-plan.js";
import { libraryMesh, libraryLamps } from "./hv-m3-lib.js";
const HUNG = new Set(["pic", "canvas", "mirror", "tvw", "spkw", "wallc", "hood", "nsw", "wallunit", "vanityw", "hang", "soap", "tubtap", "niche", "sonos", "hooks", "dryw", "screen", "panel"]);

const GLOW = /opal|acryl|glow|\bglass\b|\bled\b|diffus|frosted|white_?op|wht_?op|glossy_?wh|plastic_?white|hard_?shiny_?plastic_?whi|cloudy|lampshade|shade/i;
const WOODISH = /wood|oak|eg\b|teak|walnut|ash|birch|træ|trae|holz/i;

/* ------------------------------------------------------------------ small geometry */
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function quad(a, b, c, d) {
  return [a, b, c, a, c, d];
}
/* triangles (flat list of points) cut in two by a plane: keep the side where f(p) ≤ 0 */
function clipTris(list, f) {
  const out = [];
  for (let k = 0; k < list.length; k += 3) {
    const P = [list[k], list[k + 1], list[k + 2]], D = P.map(f);
    if (D.every((d) => d <= 0)) {
      out.push(...P);
      continue;
    }
    if (D.every((d) => d > 0)) continue;
    const poly = [];
    for (let i = 0; i < 3; i++) {
      const a = P[i], b = P[(i + 1) % 3], da = D[i], db = D[(i + 1) % 3];
      if (da <= 0) poly.push(a);
      if (da <= 0 !== db <= 0) {
        const t = da / (da - db);
        poly.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
      }
    }
    for (let i = 1; i + 1 < poly.length; i++) out.push(poly[0], poly[i], poly[i + 1]);
  }
  return out;
}
/* make the triangles no longer than L on a side, so light can fall softly over them */
function subdiv(list, L) {
  const out = [];
  const st = [];
  for (let k = 0; k < list.length; k += 3) st.push([list[k], list[k + 1], list[k + 2]]);
  let guard = 0;
  while (st.length && guard++ < 4e6) {
    const [a, b, c] = st.pop();
    const e = [Math.hypot(...sub3(b, a)), Math.hypot(...sub3(c, b)), Math.hypot(...sub3(a, c))];
    const m = Math.max(...e);
    if (m <= L) {
      out.push(a, b, c);
      continue;
    }
    const i = e.indexOf(m), p = [a, b, c][i], q = [a, b, c][(i + 1) % 3], r = [a, b, c][(i + 2) % 3];
    const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    st.push([p, mid, r], [mid, q, r]);
  }
  return out;
}
/* For each side of a room: where the wall's face looking into the room is (w0, metres along the side's inward
   normal, 0 when none is clear) and how high the walls standing on the floor reach (tops, with their area). */
function wallFaces(A, sides, FL) {
  const W = A.walls, out = sides.map(() => ({ ws: new Map(), tops: [] }));
  for (let k = 0; k < W.length; k += 9) {
    const a = [W[k], W[k + 1], W[k + 2]], b = [W[k + 3], W[k + 4], W[k + 5]], c = [W[k + 6], W[k + 7], W[k + 8]];
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nx = e1[1] * e2[2] - e1[2] * e2[1], nz = e1[0] * e2[1] - e1[1] * e2[0], l = Math.hypot(nx, e1[2] * e2[0] - e1[0] * e2[2], nz);
    if (l < 1e-9) continue;
    const cx = (a[0] + b[0] + c[0]) / 3, cz = (a[2] + b[2] + c[2]) / 3, area = l / 2;
    for (const s of sides) {
      if ((nx * s.inn[0] + nz * s.inn[1]) / l < 0.95) continue;
      const u = (cx - s.p[0]) * s.d[0] + (cz - s.p[1]) * s.d[1];
      if (u < 0 || u > s.len) continue;
      const w = (cx - s.p[0]) * s.inn[0] + (cz - s.p[1]) * s.inn[1];
      if (w < -0.35 || w > 0.35) continue;
      const o = out[s.i], key = Math.round(w * 50) / 50;
      o.ws.set(key, (o.ws.get(key) || 0) + area);
      const lo = Math.min(a[1], b[1], c[1]), hi = Math.max(a[1], b[1], c[1]);
      if (lo < FL + 0.3 && hi > FL + 1.8) o.tops.push([hi, area]);
    }
  }
  return out.map((o, i) => {
    let w0 = 0, best = 0;
    for (const [w, ar] of o.ws) if (ar > best) [best, w0] = [ar, w];
    // only a clear face (at least a third of the side as a metre high wall) moves the side
    if (best < Math.max(0.5, sides[i].len * 0.33)) w0 = 0;
    return { w0, tops: o.tops };
  });
}
function shiftPts(pts, sides, w0) {
  const n = pts.length;
  return sides.map((b, i) => {
    const a = sides[(i + n - 1) % n], det = a.inn[0] * b.inn[1] - a.inn[1] * b.inn[0];
    if (Math.abs(det) < 0.1) return [b.p[0] + b.inn[0] * w0[i], b.p[1] + b.inn[1] * w0[i]];
    const ra = w0[a.i] + a.inn[0] * a.p[0] + a.inn[1] * a.p[1], rb = w0[i] + b.inn[0] * b.p[0] + b.inn[1] * b.p[1];
    return [(ra * b.inn[1] - rb * a.inn[1]) / det, (a.inn[0] * rb - b.inn[0] * ra) / det];
  });
}
/* the room's height: the middle of its standing walls' tops (by area), between the house's and 1.2 m more */
function roomHeight(faces, h, FL) {
  const tops = faces.flatMap((f) => f.tops).sort((p, q) => p[0] - q[0]);
  const sum = tops.reduce((a, t) => a + t[1], 0);
  if (sum < 1) return h;
  let acc = 0;
  for (const [y, ar] of tops) {
    acc += ar;
    if (acc >= sum / 2) return Math.max(h, Math.min(h + 1.2, y - FL));
  }
  return h;
}

/* fewer triangles: points closer than `cell` become one (and the triangles that shrink to nothing go) */
function simplify(T, M, cell) {
  if (cell <= 0) return { T, M };
  const key = new Map(), sum = [];
  const idx = new Int32Array(T.length / 3);
  for (let v = 0; v < T.length / 3; v++) {
    const x = T[v * 3], y = T[v * 3 + 1], z = T[v * 3 + 2];
    const k = Math.round(x / cell) * 73856093 ^ Math.round(y / cell) * 19349663 ^ Math.round(z / cell) * 83492791;
    let id = key.get(k);
    if (id == null) {
      id = sum.length;
      key.set(k, id);
      sum.push([0, 0, 0, 0]);
    }
    const s = sum[id];
    s[0] += x;
    s[1] += y;
    s[2] += z;
    s[3]++;
    idx[v] = id;
  }
  const P = sum.map((s) => [s[0] / s[3], s[1] / s[3], s[2] / s[3]]);
  const outT = [], outM = [], seen = new Set();
  for (let t = 0; t < idx.length / 3; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    if (a === b || b === c || a === c) continue;
    const s = [a, b, c].sort((p, q) => p - q).join(",");
    if (seen.has(s)) continue;
    seen.add(s);
    outT.push(P[a], P[b], P[c]);
    outM.push(M[t]);
  }
  return { T: outT, M: outM };
}

/* ------------------------------------------------------------------ the room */
/* a thin strip (x, z) cut to the room: pieces whose middle lies inside */
function clipPoly(q, pts) {
  const out = [], L = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), n = Math.max(1, Math.ceil(L / 0.05));
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, P = (t, a, b) => [q[a][0] + (q[b][0] - q[a][0]) * t, q[a][1] + (q[b][1] - q[a][1]) * t];
    const a = P(t0, 0, 1), b = P(t1, 0, 1), c = P(t1, 3, 2), d = P(t0, 3, 2);
    if (!inPts((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, pts)) continue;
    out.push([a, b, c], [a, c, d]);
  }
  return out;
}
const TILE = 0.6;
export function buildRoom(G, A, room, opts = {}) {
  const n = room.pts.length, FL = A.floor;
  const ccw = areaOf(room.pts) > 0 ? 1 : -1;
  const sidesOf = (P) => P.map((p, i) => {
    const q = P[(i + 1) % n], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, d = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    return { i, p, q, d, len, inn: [-d[1] * ccw, d[0] * ccw] };
  });
  // The drawing's sides can lie a little off the file's walls (Husbyggeren is drawn by hand): each side is moved onto
  // the wall face that looks into the room there, and the room is as high as its walls (a garage, a gable room).
  const faceAt = wallFaces(A, sidesOf(room.pts), FL);
  const shift = (sd) => sd.map((s) => faceAt[s.i].w0);
  const pts = shiftPts(room.pts, sidesOf(room.pts), shift(sidesOf(room.pts)));
  const sides = sidesOf(pts);
  const H = roomHeight(faceAt, A.h, FL);
  // how thick each wall is: the wall's face on the other side, else 12 cm
  for (const s of sides) {
    let best = 0.7;
    for (const f of A.faces || []) {
      const ax = Math.abs(s.d[0]) > Math.abs(s.d[1]) ? 1 : 0; // the side lies along x → a face z = v
      if (f.ax !== ax) continue;
      const v0 = ax ? s.p[1] : s.p[0], dist = (f.v - v0) * -(ax ? s.inn[1] : s.inn[0]);
      const u0 = Math.min(s.p[1 - ax], s.q[1 - ax]), u1 = Math.max(s.p[1 - ax], s.q[1 - ax]);
      if (dist > 0.05 && dist < best && Math.min(u1, f.b) - Math.max(u0, f.a) > 0.2) best = dist;
    }
    s.thk = best < 0.7 ? best : 0.12;
  }
  // the doors and windows in each side, along it (u) – and the wall is at least as thick as they lie deep in it (a
  // wall whose outer face the file doesn't show still reaches its windows: no gap to the glass, the floor runs out)
  for (const s of sides) s.ops = [];
  for (const o of A.ops || []) {
    const cx = (o.lo[0] + o.hi[0]) / 2, cz = (o.lo[2] + o.hi[2]) / 2, along = o.hi[0] - o.lo[0] > o.hi[2] - o.lo[2];
    for (const s of sides) {
      if ((Math.abs(s.d[0]) > 0.5) !== along) continue;
      const w = (cx - s.p[0]) * s.inn[0] + (cz - s.p[1]) * s.inn[1], u = (cx - s.p[0]) * s.d[0] + (cz - s.p[1]) * s.d[1];
      if (w < -0.75 || w > 0.15 || u < -0.2 || u > s.len + 0.2) continue;
      const ws = [[o.lo[0], o.lo[2]], [o.hi[0], o.hi[2]]].map(([x, z]) => (x - s.p[0]) * s.inn[0] + (z - s.p[1]) * s.inn[1]);
      const us = [[o.lo[0], o.lo[2]], [o.hi[0], o.hi[2]]].map(([x, z]) => (x - s.p[0]) * s.d[0] + (z - s.p[1]) * s.d[1]);
      s.ops.push([Math.min(...us), Math.max(...us), o.lo[1], o.hi[1]]);
      const deepest = -Math.min(...ws);
      if (deepest > s.thk && deepest < 0.7) s.thk = Math.min(0.7, deepest + 0.03);
    }
  }
  // is a piece across a wall's thickness (or flat in it) part of an opening of that side – a reveal, a sill, a lintel
  const inOp = (s, t2) => {
    let u = 0;
    for (const p of t2) u += (p[0] - s.p[0]) * s.d[0] + (p[2] - s.p[1]) * s.d[1];
    u /= t2.length;
    return s.ops.some(([u0, u1]) => u > u0 - 0.06 && u < u1 + 0.06);
  };
  if (opts.dbg) opts.dbg.sides = sides;
  const offs = (th) => sides.map((s, i) => {
    const a = sides[(i + n - 1) % n], b = s, det = a.inn[0] * b.inn[1] - a.inn[1] * b.inn[0];
    if (Math.abs(det) < 0.1) return [b.p[0] - b.inn[0] * th(b), b.p[1] - b.inn[1] * th(b)];
    const ra = -th(a) + a.inn[0] * a.p[0] + a.inn[1] * a.p[1], rb = -th(b) + b.inn[0] * b.p[0] + b.inn[1] * b.p[1];
    return [(ra * b.inn[1] - rb * a.inn[1]) / det, (a.inn[0] * rb - b.inn[0] * ra) / det];
  });
  const outer = offs((s) => s.thk), low = offs(() => 0.12);
  const inside = (x, z, pad = 0) => {
    if (inPts(x, z, pts)) return true;
    if (!pad) return false;
    return sides.some((s) => distSeg(x, z, s.p, s.q) < pad);
  };
  const nearSide = (x, z, nx = 0, nz = 0) => {
    let best = null;
    for (const s of sides) {
      const d = distSeg(x, z, s.p, s.q) - 0.4 * Math.abs(nx * s.inn[0] + nz * s.inn[1]);
      if (!best || d < best[0]) best = [d, s];
    }
    return best[1];
  };

  const T = [], C = [], E = [], O = [], GR = [];
  const put = (list, col, grp, own = -1, emi = null) => {
    for (let k = 0; k < list.length; k += 3) {
      T.push(list[k], list[k + 1], list[k + 2]);
      C.push(col);
      E.push(emi || [0, 0]);
      O.push(own);
      GR.push(grp);
    }
  };
  const up = (list, nrm) => {
    // turn each triangle to face nrm
    for (let k = 0; k < list.length; k += 3) {
      const c = cross(sub3(list[k + 1], list[k]), sub3(list[k + 2], list[k]));
      if (c[0] * nrm[0] + c[1] * nrm[1] + c[2] * nrm[2] < 0) [list[k + 1], list[k + 2]] = [list[k + 2], list[k + 1]];
    }
    return list;
  };

  /* ---- the floor: boards (or tiles in a bathroom) */
  // the floor: tiles in a bathroom or utility room, a smooth floor in a garage, boards elsewhere (opts.floor: one of them)
  const kindF = opts.floor || (/bath|toilet|utility/.test(opts.rtype || "") ? "tiles" : /garage/.test(opts.rtype || "") ? "epoxy" : "boards");
  const bath = kindF === "tiles", epoxy = kindF === "epoxy";
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const long = x1 - x0 > z1 - z0;
  const base = opts.floorCol || (bath ? [0.58, 0.57, 0.55] : epoxy ? [0.6, 0.6, 0.58] : [0.4, 0.27, 0.165]);
  let seed = 4;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pw = bath ? TILE : 0.16, pl = bath ? TILE : 2;
  const fl = [];
  for (let a = long ? z0 : x0, hi = long ? z1 : x1; a < hi - 1e-6; a += pw) {
    const b = Math.min(hi, a + pw);
    for (let s = bath ? (long ? x0 : z0) : (long ? x0 : z0) - rnd() * pl; s < (long ? x1 : z1); s += pl) {
      const kk = bath ? 0.97 + 0.05 * rnd() : epoxy ? 0.99 + 0.02 * rnd() : 0.86 + 0.28 * rnd(), e = s + pl, col = base.map((v) => v * kk);
      for (let g = Math.max(s, long ? x0 : z0); g < Math.min(e, long ? x1 : z1) - 1e-6; g += 0.16) {
        const h2 = Math.min(g + 0.16, e, long ? x1 : z1);
        const q = long ? [[g, a], [h2, a], [h2, b], [g, b]] : [[a, g], [b, g], [b, h2], [a, h2]];
        const cx = (q[0][0] + q[2][0]) / 2, cz = (q[0][1] + q[2][1]) / 2;
        if (!inPts(cx, cz, pts)) continue;
        fl.push({ q, col });
      }
    }
  }
  // the joints between the tiles
  if (bath) {
    const J = 0.0035, jc = base.map((v) => v * 0.72), lines = [];
    for (let a = (long ? z0 : x0) + pw; a < (long ? z1 : x1) - 1e-3; a += pw) lines.push(long ? [[x0, a - J], [x1, a - J], [x1, a + J], [x0, a + J]] : [[a - J, z0], [a + J, z0], [a + J, z1], [a - J, z1]]);
    for (let a = (long ? x0 : z0) + pl; a < (long ? x1 : z1) - 1e-3; a += pl) lines.push(long ? [[a - J, z0], [a + J, z0], [a + J, z1], [a - J, z1]] : [[x0, a - J], [x1, a - J], [x1, a + J], [x0, a + J]]);
    for (const q of lines) {
      const t = clipPoly(q, pts);
      for (const tri of t) put(up(tri.map(([x, z]) => [x, FL + 0.0012, z]), [0, 1, 0]), jc, -1, -3);
    }
  }
  for (const { q, col } of fl) put(up(quad(...q.map(([x, z]) => [x, FL, z])), [0, 1, 0]), col, -1, -3);

  /* ---- the walls, as the model has them, the side they stand on, cut at the ceiling */
  const wallCol = opts.wallCol || [0.8, 0.79, 0.77];
  // painted walls are the room's colour; a wall of brick or stone keeps its own, with its joints
  const wallTone = (m) => {
    const M = G.mats[m], c = M ? M.avg || M.c : null;
    if (!c || (c[0] + c[1] + c[2]) / 3 > 0.45 || /^default/i.test(M.name)) return wallCol;
    return c.map((v) => Math.max(0.05, Math.min(0.8, v)));
  };
  const capCol = [0.9, 0.89, 0.87];
  const deep = (x, z) => inPts(x, z, pts) && sides.every((s) => distSeg(x, z, s.p, s.q) > 0.25);
  // tiles on a wall (opts.tiles: the sides; in a bathroom the walls standing in the room too)
  const tileOn = (opts.tiles || []).map((t) => (Array.isArray(t) ? t : [t, -1, 1e9])), tileBase = [0.6, 0.585, 0.56];
  const tiled = { size: tileOn.length, has: (i) => tileOn.some((t) => t[0] === i) };
  const tiledAt = (s, tri) => {
    const u = tri.reduce((v, p) => v + (p[0] - s.p[0]) * s.d[0] + (p[2] - s.p[1]) * s.d[1], 0) / 3;
    return tileOn.some((t) => t[0] === s.i && u >= t[1] - 0.01 && u <= t[2] + 0.01);
  };
  const tileCol = (tri, ax) => {
    const m = [(tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3, (tri[0][2] + tri[1][2] + tri[2][2]) / 3];
    const h = Math.floor(ax(m) / TILE + 1e-3) * 73856093 ^ Math.floor((m[1] - FL) / TILE + 1e-3) * 19349663;
    return tileBase.map((v) => v * (0.965 + 0.05 * (((h >>> 0) % 997) / 997)));
  };
  // tile: true for all of it, or a side (its triangles on a tiled stretch of it)
  // cut along the tiles' joints, so each tile is one colour
  const alongOf = (list) => {
    const n = cross(sub3(list[1], list[0]), sub3(list[2], list[0])), l = Math.hypot(n[0], n[2]) || 1;
    return (p) => (p[0] * -n[2] + p[2] * n[0]) / l + 1000;
  };
  const byTiles = (list, ax) => {
    let out = list;
    for (const axis of [ax, (p) => p[1] - FL]) {
      const vals = out.map(axis), lo = Math.floor(Math.min(...vals) / TILE), hi = Math.ceil(Math.max(...vals) / TILE);
      for (let k = lo + 1; k < hi; k++) {
        const cut = k * TILE;
        out = [...clipTris(out, (p) => axis(p) - cut), ...clipTris(out, (p) => cut - axis(p))];
      }
    }
    return out;
  };
  const putWall = (t3, m, grp, tile) => {
    const ax = alongOf(t3), st = tile ? subdiv(byTiles(t3, ax), 0.17) : subdiv(t3, 0.17);
    if (!tile) return put(st, wallTone(m), grp, -3);
    for (let k = 0; k < st.length; k += 3) {
      const tri = [st[k], st[k + 1], st[k + 2]];
      if (tile === true || tiledAt(tile, tri)) put(tri, tileCol(tri, ax), grp, -3);
      else put(tri, wallTone(m), grp, -3);
    }
  };
  // a face of a wall standing inside the room is whole: all its triangles in one plane go together
  // how deep the room is from a side, inwards
  const SPAN = new Map();
  const spanOf = (sd) => {
    if (!SPAN.has(sd.i)) SPAN.set(sd.i, Math.max(...pts.map((p) => (p[0] - sd.p[0]) * sd.inn[0] + (p[1] - sd.p[1]) * sd.inn[1])));
    return SPAN.get(sd.i);
  };
  const planeKey = (a, N) => [N[0], N[1], N[2], (N[0] * a[0] + N[1] * a[1] + N[2] * a[2]) / 2].map((v) => Math.round(v * 30)).join();
  const pick = (W, horiz) => {
    const inner = new Set();
    for (let k = 0; k < W.length; k += 9) {
      const a = [W[k], W[k + 1], W[k + 2]], b = [W[k + 3], W[k + 4], W[k + 5]], c = [W[k + 6], W[k + 7], W[k + 8]];
      const nn = cross(sub3(b, a), sub3(c, a)), l = Math.hypot(...nn);
      if (l < 1e-8 || Math.abs(nn[1] / l) > 0.5 || !deep((a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3)) continue;
      if ([a, b, c].every((p) => inside(p[0], p[2], 0.1))) inner.add(planeKey(a, nn.map((v) => v / l)));
    }
    for (let k = 0; k < W.length; k += 9) {
      const a = [W[k], W[k + 1], W[k + 2]], b = [W[k + 3], W[k + 4], W[k + 5]], c = [W[k + 6], W[k + 7], W[k + 8]];
      const nn = cross(sub3(b, a), sub3(c, a)), l = Math.hypot(...nn);
      if (l < 1e-8) continue;
      const N = nn.map((v) => v / l), cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
      // a wall standing inside the room (a shower's wall, a partition): always there, cut at the ceiling with a top
      const deepHere = Math.abs(N[1]) > 0.5 ? deep(cx, cz) : inner.has(planeKey(a, N));
      if (deepHere && [a, b, c].every((p) => inside(p[0], p[2], 0.1))) {
        if (horiz && N[1] < 0.5) continue;
        const wm2 = G.mats[W.mats ? W.mats[k / 9] : -1];
        if (wm2 && (wm2.clear > 0.5 || /glass|glas\b/i.test(wm2.name))) continue;
        if (horiz) {
          // its top goes with the side its wall goes with (the nearest, within a step of it)
          const yy = Math.min(cy, FL + H);
          let near = null;
          for (const sd of sides) {
            const w = (cx - sd.p[0]) * sd.inn[0] + (cz - sd.p[1]) * sd.inn[1];
            if (w < 1.2 && (!near || w < near.w)) near = { sd, w };
          }
          put(up([a, b, c].map((p) => [p[0], yy, p[2]]), [0, 1, 0]), capCol, near ? -10 - near.sd.i : -1, -3);
        } else {
          const t3 = clipTris([a, b, c], (p) => p[1] - (FL + H));
          // it goes with the side it stands along on its own half of the room (-10 - side): towards the viewer it is cut
          // away with that side, so a small room's inner faces (a niche, a run of tall cabinets drawn as a wall) don't
          // stay standing in front of it
          let near = null;
          for (const sd of sides) {
            if (Math.abs(N[0] * sd.inn[0] + N[2] * sd.inn[1]) < 0.7) continue;
            const w = (cx - sd.p[0]) * sd.inn[0] + (cz - sd.p[1]) * sd.inn[1];
            if (!near || w < near.w) near = { sd, w };
          }
          if (t3.length) putWall(t3, W.mats ? W.mats[k / 9] : -1, near ? -10 - near.sd.i : -1, bath && tiled.size > 0);
        }
        continue;
      }
      if (Math.min(a[1], b[1], c[1]) > FL + H + 0.01 || Math.max(a[1], b[1], c[1]) < FL + 0.005) continue;
      let tri = null, side = null;
      const got = [];
      const U = (s, p) => (p[0] - s.p[0]) * s.d[0] + (p[2] - s.p[1]) * s.d[1], Wd = (s, p) => (p[0] - s.p[0]) * s.inn[0] + (p[2] - s.p[1]) * s.inn[1];
      const mid = (list) => {
        let x = 0, z = 0;
        for (const p of list) (x += p[0]), (z += p[2]);
        return [x / list.length, z / list.length];
      };
      if (horiz) {
        if (cy < FL + 0.03 || cy > FL + H - 0.03) continue;
        // a sill, a lintel, a niche's floor: inside the room or inside one of its walls
        for (const s of sides) {
          const t2 = clipTris(clipTris(clipTris(clipTris([a, b, c], (p) => -U(s, p) - 0.02), (p) => U(s, p) - s.len - 0.02), (p) => Wd(s, p) - 1.2), (p) => -Wd(s, p) - s.thk - 0.02);
          if (!t2.length) continue;
          const [mx, mz] = mid(t2);
          if (inPts(mx, mz, pts) || (Wd(s, [mx, 0, mz]) < 0.01 && inOp(s, t2))) {
            tri = t2;
            side = s;
            break;
          }
        }
      } else {
        // faces along a side first; only a face that is no side's own can be a reveal
        const byPar = [...sides].sort((p, q) => Math.abs(N[0] * q.inn[0] + N[2] * q.inn[1]) - Math.abs(N[0] * p.inn[0] + N[2] * p.inn[1]));
        for (const s of byPar) {
          const par = N[0] * s.inn[0] + N[2] * s.inn[1], acr = Math.abs(N[0] * s.d[0] + N[2] * s.d[1]);
          if (acr > 0.9 && got.length) break;
          let t2 = null;
          if (Math.abs(par) > 0.9) {
            const w = Wd(s, [cx, 0, cz]);
            // the drawing's side can be a little off the wall's face, either way (in a small room not past its middle:
            // there the face belongs to the side across)
            if (w < -s.thk - 0.3 || w > Math.min(1.2, spanOf(s) * 0.45)) continue;
            // past its ends only as far as the wall it meets there is thick (its cut end), not on into the next room
            const t0 = sides[(s.i + n - 1) % n].thk, t1 = sides[(s.i + 1) % n].thk;
            t2 = clipTris(clipTris([a, b, c], (p) => -U(s, p) - (t0 + 0.02)), (p) => U(s, p) - s.len - (t1 + 0.02));
            if (!t2.length) continue;
            const [mx, mz] = mid(t2);
            // a face looking into the room (the wall, the back of a niche); one looking out only when it stands in the
            // room (the back of a partition) – not the wall's outside
            if (par > 0.9 ? w > 0.65 && !inPts(mx, mz, pts) : !inPts(mx + N[0] * 0.06, mz + N[2] * 0.06, pts) || w < 0.02) continue;
            // where this side has its own face up high (its top goes only there)
            if (par > 0.9 && Math.abs(w) < 0.15 && Math.max(...t2.map((p) => p[1])) > FL + 1.6) {
              const us = t2.map((p) => U(s, p));
              (s.face = s.face || []).push([Math.min(...us), Math.max(...us)]);
            }
          } else if (acr > 0.9) {
            // a reveal: across the wall's thickness
            t2 = clipTris(clipTris(clipTris(clipTris([a, b, c], (p) => Wd(s, p) - 0.01), (p) => -Wd(s, p) - s.thk - 0.03), (p) => -U(s, p) - 0.02), (p) => U(s, p) - s.len - 0.02);
            // only beside a door or window: another wall's end running through this one's corner is no reveal
            if (!t2.length || !inOp(s, t2)) continue;
          } else continue;
          // a big face can run along several sides of the room: each takes its own stretch
          got.push([t2, s]);
          if (acr > 0.9) break;
        }
      }
      if (tri) got.push([tri, side]);
      const wm = G.mats[W.mats ? W.mats[k / 9] : -1], glass = wm && (wm.clear > 0.5 || /glass|glas\b/i.test(wm.name));
      for (const [t0, s] of got) {
        const t3 = clipTris(t0, (p) => p[1] - (FL + H));
        if (!t3.length) continue;
        if (glass) put(subdiv(t3, 0.4), [0.1, 0.16, 0.3], 500 + s.i, -2, [99, 0.5]);
        else putWall(t3, W.mats ? W.mats[k / 9] : -1, s.i, tiled.has(s.i) ? s : false);
      }
    }
  };
  pick(A.walls, false);
  if (A.wallsH) pick(A.wallsH, true);
  // where a wall stops under the ceiling (an open strip above it), its top is where its face ends: nothing floats above
  const BIN = 0.1;
  const top = sides.map((s) => {
    const nb = Math.max(1, Math.ceil(s.len / BIN)), t = new Float32Array(nb).fill(-1e9);
    for (let k = 0; k < GR.length; k++) {
      if (GR[k] !== s.i || O[k] !== -3) continue;
      const tri = T.slice(k * 3, k * 3 + 3);
      if (!tri.every((p) => Math.abs((p[0] - s.p[0]) * s.inn[0] + (p[2] - s.p[1]) * s.inn[1]) < 0.03)) continue;
      const us = tri.map((p) => (p[0] - s.p[0]) * s.d[0] + (p[2] - s.p[1]) * s.d[1]), y = Math.max(...tri.map((p) => p[1]));
      for (let j = Math.max(0, Math.floor(Math.min(...us) / BIN)); j <= Math.min(nb - 1, Math.floor(Math.max(...us) / BIN)); j++) t[j] = Math.max(t[j], y);
    }
    for (let j = 0; j < nb; j++) t[j] = t[j] > FL + 1.6 && t[j] < FL + H - 0.04 ? Math.round(t[j] * 100) / 100 : FL + H;
    // no single bins sticking up or down
    const m = Float32Array.from(t, (v, j) => [t[j - 2], t[j - 1], v, t[j + 1], t[j + 2]].filter((x) => x !== undefined).sort((p, q) => p - q)[2] ?? v);
    return m;
  });
  const topAt = (s, u) => top[s.i][Math.max(0, Math.min(top[s.i].length - 1, Math.floor(u / BIN)))];
  for (let k = GR.length - 1; k >= 0; k--) {
    const g = GR[k];
    if (g < 0 || g >= 500 || O[k] !== -3) continue;
    const s = sides[g], tri = [T[k * 3], T[k * 3 + 1], T[k * 3 + 2]];
    const u = tri.reduce((v, p) => v + (p[0] - s.p[0]) * s.d[0] + (p[2] - s.p[1]) * s.d[1], 0) / 3, Y = topAt(s, u);
    if (Y < FL + H && Math.max(tri[0][1], tri[1][1], tri[2][1]) > Y + 0.002) {
      const keep = clipTris(tri, (p) => p[1] - Y), c = C[k], e = E[k], o = O[k];
      T.splice(k * 3, 3, ...keep);
      for (const L of [C, E, O, GR]) L.splice(k, 1);
      for (let j = 0; j < keep.length / 3; j++) {
        C.splice(k, 0, c);
        E.splice(k, 0, e);
        O.splice(k, 0, o);
        GR.splice(k, 0, g);
      }
    }
  }

  /* ---- what the model leaves open in a wall: a sliver beside a window, a hole, or a whole side the family closes
     (opts.shut: the sides to close, as the model was made open there); and the floor runs on into each opening */
  const opSide = (o) => {
    const cx = (o.lo[0] + o.hi[0]) / 2, cz = (o.lo[2] + o.hi[2]) / 2;
    const s = nearSide(cx, cz);
    const d = distSeg(cx, cz, s.p, s.q), u = (cx - s.p[0]) * s.d[0] + (cz - s.p[1]) * s.d[1];
    if (d > s.thk + 0.35 || u < -0.3 || u > s.len + 0.3) return null;
    if (Math.abs((o.hi[0] - o.lo[0]) - (o.hi[2] - o.lo[2])) > 0.05 && (Math.abs(s.d[0]) > 0.5) !== (o.hi[0] - o.lo[0] > o.hi[2] - o.lo[2])) return null;
    return s;
  };
  // the room's doors and windows, on the inside face of their wall: for the layers drawn over the room (Tryghed)
  const opsOut = () =>
    (A.ops || []).flatMap((o) => {
      const s = opSide(o);
      if (!s || shut.has(s.i)) return [];
      const us = [[o.lo[0], o.lo[2]], [o.hi[0], o.hi[2]]].map(([x, z]) => (x - s.p[0]) * s.d[0] + (z - s.p[1]) * s.d[1]);
      const u0 = Math.max(0, Math.min(...us)), u1 = Math.min(s.len, Math.max(...us));
      if (u1 - u0 < 0.2) return [];
      const at = (u) => [+(s.p[0] + s.d[0] * u).toFixed(3), +(s.p[1] + s.d[1] * u).toFixed(3)];
      return [{ k: o.kind, a: at(u0), b: at(u1), y0: +Math.max(FL, o.lo[1]).toFixed(3), y1: +Math.min(FL + H, o.hi[1]).toFixed(3), n: [+s.inn[0].toFixed(3), +s.inn[1].toFixed(3)] }];
    });
  const shut = new Set(opts.shut || []), CELL = 0.05, floorAdd = [];
  sides.forEach((s) => {
    const nu = Math.max(1, Math.round(s.len / CELL)), cu = s.len / nu, ny = Math.max(1, Math.ceil(H / CELL)), cy = H / ny;
    const g = new Uint8Array(nu * ny);
    const U = (p) => (p[0] - s.p[0]) * s.d[0] + (p[2] - s.p[1]) * s.d[1], Wd = (p) => (p[0] - s.p[0]) * s.inn[0] + (p[2] - s.p[1]) * s.inn[1];
    const mark = (tri, v) => {
      const P2 = tri.map((p) => [U(p) / cu, (p[1] - FL) / cy]);
      const [a, b, c] = P2, den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
      if (Math.abs(den) < 1e-9) return;
      const i0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), i1 = Math.min(nu - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
      const j0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), j1 = Math.min(ny - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = i + 0.5, y = j + 0.5, l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den, l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den;
        if (l1 >= -0.02 && l2 >= -0.02 && 1 - l1 - l2 >= -0.02) g[j * nu + i] = Math.max(g[j * nu + i], v);
      }
    };
    for (let k = 0; k < GR.length; k++) {
      if (GR[k] !== s.i && GR[k] !== 500 + s.i) continue;
      const tri = [T[k * 3], T[k * 3 + 1], T[k * 3 + 2]], nn = cross(sub3(tri[1], tri[0]), sub3(tri[2], tri[0])), l = Math.hypot(...nn) || 1;
      if ((nn[0] * s.inn[0] + nn[2] * s.inn[1]) / l < 0.5) continue;
      const w = Wd([(tri[0][0] + tri[1][0] + tri[2][0]) / 3, 0, (tri[0][2] + tri[1][2] + tri[2][2]) / 3]);
      if (w < -s.thk - 0.06 || w > 0.06) continue;
      mark(tri, 1);
      if (Math.abs(w) < 0.03) mark(tri, 3);
    }
    for (const o of A.ops || []) {
      if (opSide(o) !== s) continue;
      const us = [[o.lo[0], o.lo[2]], [o.hi[0], o.hi[2]], [o.lo[0], o.hi[2]], [o.hi[0], o.lo[2]]].map(([x, z]) => U([x, 0, z]));
      const u0 = Math.max(0, Math.floor(Math.min(...us) / cu + 0.3)), u1 = Math.min(nu - 1, Math.ceil(Math.max(...us) / cu - 0.3) - 1);
      const y0 = Math.max(0, Math.floor((o.lo[1] - FL) / cy + 0.3)), y1 = Math.min(ny - 1, Math.ceil((o.hi[1] - FL) / cy - 0.3) - 1);
      for (let j = y0; j <= y1; j++) for (let i = u0; i <= u1; i++) if (!g[j * nu + i]) g[j * nu + i] = 2;
    }
    // the wall reaches up to topAt; above that it is open on purpose
    const lim = Array.from({ length: nu }, (_, i) => Math.min(ny, Math.round((topAt(s, (i + 0.5) * cu) - FL) / cy)));
    const seen = new Uint8Array(nu * ny), fill = new Uint8Array(nu * ny);
    for (let st = 0; st < nu * ny; st++) {
      if (g[st] || seen[st] || Math.floor(st / nu) >= lim[st % nu]) continue;
      const comp = [st];
      seen[st] = 1;
      let floor = false, top = false, end = false, umin = 1e9, umax = -1;
      for (let h = 0; h < comp.length; h++) {
        const c = comp[h], i = c % nu, j = Math.floor(c / nu);
        umin = Math.min(umin, i);
        umax = Math.max(umax, i);
        if (j === 0) floor = true;
        if (j + 1 >= lim[i]) top = true;
        if (i === 0 || i === nu - 1) end = true;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const i2 = i + di, j2 = j + dj;
          if (i2 < 0 || i2 >= nu || j2 < 0 || j2 >= lim[i2]) continue;
          const c2 = j2 * nu + i2;
          if (g[c2] || seen[c2]) continue;
          seen[c2] = 1;
          comp.push(c2);
        }
      }
      if (shut.has(s.i) || (umax - umin + 1) * cu <= 0.3 || (!floor && !top && !end)) for (const c of comp) fill[c] = 1;
    }
    const P = (u, y, w = 0) => [s.p[0] + s.d[0] * u - s.inn[0] * w, y, s.p[1] + s.d[1] * u - s.inn[1] * w];
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nu; ) {
        if (!fill[j * nu + i]) {
          i++;
          continue;
        }
        let e = i;
        while (e < nu && fill[j * nu + e]) e++;
        const y0 = FL + j * cy, y1 = FL + (j + 1) * cy;
        const q4 = up(quad(P(i * cu, y0), P(e * cu, y0), P(e * cu, y1), P(i * cu, y1)), [s.inn[0], 0, s.inn[1]]);
        if (tiled.has(s.i)) putWall(q4, -1, s.i, s);
        else put(subdiv(q4, 0.17), wallCol, s.i, -3);
        // a closed side gets its top
        if (shut.has(s.i) && (j + 1 >= lim[i] || j === ny - 1)) put(up(quad(P(i * cu, y1), P(e * cu, y1), P(e * cu, y1, s.thk), P(i * cu, y1, s.thk)), [0, 1, 0]), capCol, s.i);
        i = e;
      }
    }
    // the joints of a tiled wall, on its face
    if (tiled.has(s.i)) {
      const J = 0.0035, jc = tileBase.map((v) => v * 0.7), onT = (i) => tileOn.some((t) => t[0] === s.i && (i + 0.5) * cu >= t[1] && (i + 0.5) * cu <= t[2]);
      const face = (c) => (g[c] === 3 || fill[c]) && onT(c % nu);
      const a0 = s.p[0] * -s.inn[1] + s.p[1] * s.inn[0] + 1000, sg = s.d[0] * -s.inn[1] + s.d[1] * s.inn[0];
      const us = [];
      for (let k = Math.ceil(Math.min(a0, a0 + sg * s.len) / TILE); k * TILE <= Math.max(a0, a0 + sg * s.len); k++) us.push((k * TILE - a0) / sg);
      for (const t of us) {
        if (t < 0.02 || t > s.len - 0.02) continue;
        const i = Math.min(nu - 1, Math.round(t / cu));
        for (let j = 0; j < ny; ) {
          if (!face(j * nu + i)) {
            j++;
            continue;
          }
          let e = j;
          while (e < ny && face(e * nu + i)) e++;
          put(up(quad(P(t - J, FL + j * cy, -0.0015), P(t + J, FL + j * cy, -0.0015), P(t + J, FL + e * cy, -0.0015), P(t - J, FL + e * cy, -0.0015)), [s.inn[0], 0, s.inn[1]]), jc, s.i, -3);
          j = e;
        }
      }
      for (let t = TILE; t < H - 0.02; t += TILE) {
        const j = Math.min(ny - 1, Math.round(t / cy));
        for (let i = 0; i < nu; ) {
          if (!face(j * nu + i)) {
            i++;
            continue;
          }
          let e = i;
          while (e < nu && face(j * nu + e)) e++;
          put(up(quad(P(i * cu, FL + t - J, -0.0015), P(e * cu, FL + t - J, -0.0015), P(e * cu, FL + t + J, -0.0015), P(i * cu, FL + t + J, -0.0015)), [s.inn[0], 0, s.inn[1]]), jc, s.i, -3);
          i = e;
        }
      }
    }
    // the floor goes on through the wall where it is open at the floor (a door, a window to the floor, a passage)
    for (let i = 0; i < nu; ) {
      const open = (q) => q < nu && g[q] !== 1 && g[q] !== 3 && !fill[q] && g[nu + q] !== 1 && g[nu + q] !== 3 && !fill[nu + q];
      if (!open(i)) {
        i++;
        continue;
      }
      let e = i;
      while (open(e)) e++;
      if ((e - i) * cu > 0.12) floorAdd.push([quad(P(i * cu, FL), P(e * cu, FL), P(e * cu, FL, s.thk), P(i * cu, FL, s.thk)), s.i]);
      i = e;
    }
  });
  // the floor in an opening goes with its wall: a wall turned away takes its threshold with it
  for (const [q, si] of floorAdd) put(up(q, [0, 1, 0]), base.map((v) => v * 0.97), si, -3);

  /* ---- the top of each wall and the low edge that is always there (where there is wall) */
  const along = (s, y, gap = 0.02) => {
    // where the side has wall at height y: from the walls cut there
    const iv = [];
    for (const l of A.cuts?.[y] || []) {
      const d0 = distSeg(l[0], l[1], s.p, s.q), d1 = distSeg(l[2], l[3], s.p, s.q);
      if (d0 > s.thk + 0.05 || d1 > s.thk + 0.05) continue;
      const u0 = (l[0] - s.p[0]) * s.d[0] + (l[1] - s.p[1]) * s.d[1], u1 = (l[2] - s.p[0]) * s.d[0] + (l[3] - s.p[1]) * s.d[1];
      const a = Math.max(0, Math.min(u0, u1)), b = Math.min(s.len, Math.max(u0, u1));
      if (b - a > 0.005) iv.push([a, b]);
    }
    iv.sort((p, q) => p[0] - q[0]);
    const out = [];
    for (const [a, b] of iv) {
      const l = out[out.length - 1];
      if (l && a <= l[1] + gap) l[1] = Math.max(l[1], b);
      else out.push([a, b]);
    }
    return out.filter(([a, b]) => b - a > 0.04);
  };
  const edgeCol = [0.62, 0.6, 0.58], rim = [0.3, 0.19, 0.11];
  sides.forEach((s, i) => {
    const o0 = outer[i], o1 = outer[(i + 1) % n], l0 = low[i], l1 = low[(i + 1) % n];
    const P = (u, y, w) => [s.p[0] + s.d[0] * u - s.inn[0] * w, y, s.p[1] + s.d[1] * u - s.inn[1] * w];
    const span = (u, y, ends, w) => (u <= 0.001 ? [ends[0][0], y, ends[0][1]] : u >= s.len - 0.001 ? [ends[1][0], y, ends[1][1]] : P(u, y, w));
    // no top over a window or door that reaches the ceiling (it would float over the opening)
    const tall = (A.ops || []).filter((o) => o.hi[1] >= FL + H - 0.05 && opSide(o) === s).map((o) => {
      const us = [[o.lo[0], o.lo[2]], [o.hi[0], o.hi[2]]].map(([x, z]) => (x - s.p[0]) * s.d[0] + (z - s.p[1]) * s.d[1]);
      return [Math.min(...us), Math.max(...us)];
    });
    // and only over the side's own face: a top without a wall under it would float
    const face = (s.face || []).sort((p, q) => p[0] - q[0]).reduce((acc, [a, b]) => {
      const l = acc[acc.length - 1];
      if (l && a <= l[1] + 0.15) l[1] = Math.max(l[1], b);
      else acc.push([a, b]);
      return acc;
    }, []);
    const tops = along(s, "top").flatMap(([a, b]) => {
      let parts = face.length ? face.map(([c, d]) => [Math.max(a, c - 0.05), Math.min(b, d + 0.05)]).filter(([x, y]) => y - x > 0.04) : [[a, b]];
      for (const [c, d] of tall) parts = parts.flatMap(([p, q]) => (d <= p || c >= q ? [[p, q]] : [[p, c], [d, q]].filter(([x, y]) => y - x > 0.04)));
      return parts;
    });
    for (const [a, b] of tops) {
      // in runs of the same height, with a step between them
      let u0 = a;
      while (u0 < b - 1e-4) {
        const Y = topAt(s, u0 + 1e-3);
        let u1 = Math.min(b, (Math.floor(u0 / BIN + 1e-6) + 1) * BIN);
        while (u1 < b - 1e-4 && topAt(s, u1 + 1e-3) === Y) u1 = Math.min(b, u1 + BIN);
        // over its own thickness only; the corner beyond goes with both walls (below)
        put(up(quad(P(u0, Y, 0), P(u1, Y, 0), P(u1, Y, s.thk), P(u0, Y, s.thk)), [0, 1, 0]), capCol, s.i);
        const Y2 = u1 < b - 1e-4 ? topAt(s, u1 + 1e-3) : Y;
        if (Y2 !== Y) put(up(quad(P(u1, Y, 0), P(u1, Y2, 0), P(u1, Y2, s.thk), P(u1, Y, s.thk)), [s.d[0] * (Y2 > Y ? -1 : 1), 0, s.d[1] * (Y2 > Y ? -1 : 1)]), capCol, s.i);
        u0 = u1;
      }
    }
    for (const [a, b] of along(s, "low", 0.05)) {
      const hh = FL + 0.07, w = 0.003;
      put(up(quad(P(a, hh, -w), P(b, hh, -w), span(b, hh, [l0, l1], 0.12), span(a, hh, [l0, l1], 0.12)), [0, 1, 0]), edgeCol, -1);
      put(up(quad(P(a, FL, -w), P(b, FL, -w), P(b, hh, -w), P(a, hh, -w)), [s.inn[0], 0, s.inn[1]]), edgeCol, -1);
      put(up(quad(span(a, FL - 0.1, [l0, l1], 0.12), span(b, FL - 0.1, [l0, l1], 0.12), span(b, hh, [l0, l1], 0.12), span(a, hh, [l0, l1], 0.12)), [-s.inn[0], 0, -s.inn[1]]), rim, -1);
      for (const [u, sg] of [[a, -1], [b, 1]]) if (u > 0.01 && u < s.len - 0.01) put(up(quad(P(u, FL - 0.1, -w), P(u, hh, -w), P(u, hh, 0.12), P(u, FL - 0.1, 0.12)), [s.d[0] * sg, 0, s.d[1] * sg]), edgeCol, -1);
    }
    // the outer corner after this wall (to the next one's outer face): there only while both walls are (a corner group),
    // so no lid is left over the corner when either wall is cut away towards the viewer
    {
      const s2 = sides[(i + 1) % n], cv = s2.d[0] * s.inn[0] + s2.d[1] * s.inn[1];
      const tp = along(s, "top"), tp2 = along(s2, "top");
      if (cv > 0.2 && tp.some(([, b]) => b >= s.len - 0.02) && tp2.some(([a]) => a <= 0.02)) {
        const Y = Math.min(topAt(s, s.len - 1e-3), topAt(s2, 1e-3));
        const Q = (u, w, S) => [S.p[0] + S.d[0] * u - S.inn[0] * w, Y, S.p[1] + S.d[1] * u - S.inn[1] * w];
        put(up(quad(Q(s.len, 0, s), Q(s.len, s.thk, s), [o1[0], Y, o1[1]], Q(0, s2.thk, s2)), [0, 1, 0]), capCol, -20000 - i);
      }
    }
    void span;
    // the wall's ends, where the room's corner is cut open
    for (const [u, end, sg] of [[0, o0, -1], [s.len, o1, 1]]) {
      const tops = along(s, "top");
      if (!tops.some(([a, b]) => u >= a - 0.02 && u <= b + 0.02)) continue;
      // across its own thickness only: the wall it meets there has its own end, and when that wall is cut away (towards
      // the viewer) no slab as thick as that wall is left standing beyond the room's corner
      const Y = topAt(s, u ? u - 1e-3 : 0);
      void end;
      put(up(quad(P(u, FL - 0.1, 0), P(u, Y, 0), P(u, Y, s.thk), P(u, FL - 0.1, s.thk)), [s.d[0] * sg, 0, s.d[1] * sg]), capCol, s.i);
    }
  });

  /* ---- doors, windows, furniture and lamps */
  const lampIx = new Map((opts.lamps || []).map((L, i) => [L.node, i]));
  const items = [], groups = new Map();
  const itemOf = (key, name) => {
    if (!groups.has(key)) {
      groups.set(key, items.length);
      items.push({ id: key, n: name, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] });
    }
    return groups.get(key);
  };
  const thingsHere = (A.things || []).filter((t) => {
    const cx = (t.lo[0] + t.hi[0]) / 2, cz = (t.lo[2] + t.hi[2]) / 2;
    return inPts(cx, cz, pts) || t.room === room.id;
  });
  const lampsHere = (opts.lamps || []).slice();
  const colOf = (m, kind) => {
    const M = G.mats[m];
    if (!M) return [0.5, 0.5, 0.5];
    let c = (M.avg || M.c).slice();
    if (/^default/i.test(M.name) || (c[0] > 0.7 && c[1] < 0.55 && c[2] < 0.55 && Math.abs(c[1] - c[2]) < 0.02)) c = kind === "op" ? [0.72, 0.71, 0.69] : [0.06, 0.055, 0.052];
    if (/noir/i.test(M.name)) c = [0.055, 0.05, 0.047];
    if (M.metal > 0.8 && Math.max(...c) < 0.35) c = c.map((v) => v * 0.5 + 0.1);
    if (WOODISH.test(M.name) && Math.max(...c) > 0.9) c = [0.52, 0.36, 0.2];
    if (kind !== "op") c = c.map((v) => v * 0.94 + 0.04);
    return c.map((v) => Math.max(0.03, Math.min(0.84, v)));
  };
  const addNode = (nodes, kind, grp, own, lampI = -1) => {
    const all = [], mats = [];
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const nd of nodes)
      trisOf(G, nd, (t, m) => {
        for (let k = 0; k < t.length; k += 9) {
          all.push([t[k], t[k + 1], t[k + 2]], [t[k + 3], t[k + 4], t[k + 5]], [t[k + 6], t[k + 7], t[k + 8]]);
          mats.push(m);
        }
      });
    if (!all.length) return null;
    for (const p of all) for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], p[a]);
      hi[a] = Math.max(hi[a], p[a]);
    }
    const dim = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    // glass goes (a window's own pane is drawn as one); lamps' cords above the ceiling go
    let flat = [], fm = [];
    for (let i = 0; i < mats.length; i++) {
      const M = G.mats[mats[i]];
      if (kind === "op" && M && (M.clear > 0.5 || /glass|glas\b/i.test(M.name))) continue;
      const tri = all.slice(i * 3, i * 3 + 3);
      if (kind === "lamp" && Math.min(tri[0][1], tri[1][1], tri[2][1]) > FL + H + 0.02) continue;
      flat.push(...tri.flat());
      fm.push(mats[i]);
    }
    // as few triangles as a phone needs, but thin parts (bars of a cot, wires of a shelf) keep their shape: the
    // points are merged only as much as the piece's triangle budget asks for
    const budget = kind === "lamp" ? 2500 : kind === "op" ? 1500 : Math.max(3000, Math.min(9000, dim * 4000));
    const most = kind === "lamp" ? Math.max(0.009, Math.min(0.022, dim * 0.028)) : kind === "op" ? 0.035 : Math.max(0.008, Math.min(0.04, dim * 0.021));
    let cell = 0.0015, s = simplify(flat, fm, cell);
    while (s.M.length > budget && cell < most) {
      cell = Math.min(most, cell * 1.6);
      s = simplify(flat, fm, cell);
    }
    let tris = s.T, tm = s.M;
    if (kind !== "lamp") {
      // long triangles are cut so the light can vary over them
      const o = [], om = [];
      for (let i = 0; i < tm.length; i++) {
        const st = subdiv([tris[i * 3], tris[i * 3 + 1], tris[i * 3 + 2]], kind === "op" ? 0.3 : 0.24);
        o.push(...st);
        for (let j = 0; j < st.length / 3; j++) om.push(tm[i]);
      }
      tris = o;
      tm = om;
    }
    for (let i = 0; i < tm.length; i++) {
      const M = G.mats[tm[i]], tri = [tris[i * 3], tris[i * 3 + 1], tris[i * 3 + 2]];
      let emi = null;
      if (lampI >= 0) {
        const glow = M && (GLOW.test(M.name) || M.emissive);
        emi = [lampI + 1, glow ? 1 : 0.12];
        const L = lampsHere[lampI];
        if (glow && (L.kind === "floor" || L.kind === "table")) {
          const cut = L.lo[1] + (L.hi[1] - L.lo[1]) * (L.kind === "floor" ? 0.62 : 0.5);
          if ((tri[0][1] + tri[1][1] + tri[2][1]) / 3 < cut) emi = null;
        }
      }
      put(tri, colOf(tm[i], kind), grp, own, emi);
    }
    return { lo, hi };
  };
  // windows and doors in the walls of the room
  for (const o of A.ops || []) {
    const s = opSide(o);
    if (!s) continue;
    addNode([o.node], "op", s.i, -4);
    if (o.glass) {
      // the pane: the model's own glass, flat in the wall
      const gl = [];
      trisOf(G, o.node, (t, m) => {
        const M = G.mats[m];
        if (!M || !(M.clear > 0.5 || /glass|glas\b/i.test(M.name))) return;
        for (let k = 0; k < t.length; k += 9) {
          const tri = [[t[k], t[k + 1], t[k + 2]], [t[k + 3], t[k + 4], t[k + 5]], [t[k + 6], t[k + 7], t[k + 8]]];
          const nn = cross(sub3(tri[1], tri[0]), sub3(tri[2], tri[0])), l = Math.hypot(...nn) || 1;
          if (Math.abs((nn[0] * s.inn[0] + nn[2] * s.inn[1]) / l) > 0.9) gl.push(tri);
        }
      });
      if (gl.length) {
        const depth = (t) => -((t[0][0] - s.p[0]) * s.inn[0] + (t[0][2] - s.p[1]) * s.inn[1]);
        const front = Math.min(...gl.map(depth));
        const pane = gl.filter((t) => depth(t) < front + 0.004).flat();
        put(subdiv(up(pane, [s.inn[0], 0, s.inn[1]]), 0.4), [0.1, 0.16, 0.3], 500 + s.i, -2, [99, 0.5]);
      }
    }
  }
  // the furniture of the room, each its own item (see through, hidden, moved)
  const tset = opts.things || {};
  for (const t of thingsHere) {
    const st = tset[t.id] || {};
    const it = itemOf(t.id, t.name);
    items[it].k = t.kind;
    const b = addNode(t.nodes, "furn", 1000 + it, -1);
    if (b) Object.assign(items[it], { lo: b.lo, hi: b.hi, show: st.show || 0 });
  }
  lampsHere.forEach((L, i) => {
    const it = itemOf(L.id, L.name);
    if (L.kind === "spot") {
      const y = L.lo[1] + 0.02, c = [(L.lo[0] + L.hi[0]) / 2, (L.lo[2] + L.hi[2]) / 2], r = 0.05, ring = [];
      for (let k = 0; k < 14; k++) {
        const a0 = (k / 14) * Math.PI * 2, a1 = ((k + 1) / 14) * Math.PI * 2;
        ring.push([c[0], y, c[1]], [c[0] + r * Math.cos(a0), y, c[1] + r * Math.sin(a0)], [c[0] + r * Math.cos(a1), y, c[1] + r * Math.sin(a1)]);
      }
      put(up(ring, [0, -1, 0]), [0.8, 0.8, 0.8], -1, i, [i + 1, 0.9]);
      Object.assign(items[it], { lo: L.lo, hi: L.hi, lamp: i });
      return;
    }
    const b = L.node != null && L.node >= 0 ? addNode([L.node], "lamp", 1000 + it, i, i) : null;
    if (b) Object.assign(items[it], { lo: b.lo, hi: b.hi, lamp: i });
  });
  // what the family added from the library (Husbyggeren)
  for (const x of opts.extra || []) {
    const it = itemOf(x.id, x.name || "");
    items[it].fk = x.fk || x.lk || "";
    const m = libraryMesh(x, FL);
    if (!m) continue;
    // a lamp from the library lights the room as the file's lamps do (an Ensis has two: down and up)
    let li = x.lamp != null ? [x.lamp] : [];
    if (x.lk && x.lamp == null) li = libraryLamps(x, FL, H).map((L, j) => {
      lampsHere.push({ id: j ? `${x.id}:${j}` : x.id, name: x.name || "", kind: L.kind, p: L.p, lo: L.p, hi: L.p, ent: (j ? x.ent2 : x.ent) || "", lib: 1 });
      return lampsHere.length - 1;
    });
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const part of m) {
      const l = li.length ? li[Math.min(li.length - 1, part.glow === 2 ? 1 : 0)] : null;
      put(part.tris, part.col, 1000 + it, l != null ? l : -1, part.glow && l != null ? [l + 1, 1] : null);
      for (const q of part.tris) for (let j = 0; j < 3; j++) (lo[j] = Math.min(lo[j], q[j])), (hi[j] = Math.max(hi[j], q[j]));
    }
    Object.assign(items[it], { lo, hi, lib: 1, ...(li.length ? { lamp: li[0] } : {}) });
    // a washing machine or tumble dryer that follows an entity: where its door is, for the turning drum
    if ((x.fk === "washer" || x.fk === "dryer") && x.ent) {
      const H2 = x.h || 0.85, R2 = Math.min(x.w || 0.6, H2) * 0.31, t = x.turn || 0, ca = Math.cos(t), sa = Math.sin(t), fz = (x.d || 0.6) / 2 + 0.031;
      items[it].spin = { c: [+(x.x - sa * fz).toFixed(3), +(FL + (x.y || 0) + H2 * 0.45).toFixed(3), +(x.z + ca * fz).toFixed(3)], u: [+(ca * R2).toFixed(3), 0, +(sa * R2).toFixed(3)], r: +R2.toFixed(3) };
      items[it].ent = x.ent;
    }
    // what hangs on a wall goes with that wall when the wall towards the viewer is cut away
    // (x.hung: a thing in a window sill or on a shelf in the wall goes with it too)
    if ((HUNG.has(x.fk) || x.hung || x.lk === "mirrorl" || x.lk === "wall") && !x.pin) {
      let best = null;
      for (const s of sides) {
        const rx = x.x - s.p[0], rz = x.z - s.p[1], along = rx * s.d[0] + rz * s.d[1], off = rx * s.inn[0] + rz * s.inn[1];
        if (along < -0.2 || along > s.len + 0.2 || off < -0.5 || off > (x.d || 0.3) / 2 + 0.2) continue;
        if (!best || off < best.off) best = { off, n: s.inn };
      }
      if (best) items[it].wall = [+best.n[0].toFixed(3), +best.n[1].toFixed(3)];
    } else if (!x.lk && !x.pin && hi[1] - FL > 1.5) {
      // a tall piece with its back to a wall (a wardrobe, a tall cabinet) would hide the room when that wall is cut away
      const ca = Math.cos(x.turn || 0), sa = Math.sin(x.turn || 0), bx = x.x + sa * ((x.d || 0.5) / 2), bz = x.z - ca * ((x.d || 0.5) / 2);
      for (const s of sides) {
        const rx = bx - s.p[0], rz = bz - s.p[1], along = rx * s.d[0] + rz * s.d[1], off = rx * s.inn[0] + rz * s.inn[1];
        if (along > 0 && along < s.len && Math.abs(off) < 0.12 && Math.abs(-sa * s.inn[0] + ca * s.inn[1]) > 0.9) {
          items[it].wall = [+s.inn[0].toFixed(3), +s.inn[1].toFixed(3)];
          break;
        }
      }
    }
  }

  /* ---- the plain triangle list: welded points, normals */
  const nt = C.length;
  const key = new Map(), pos = [], nrmSum = [], col = [], emi = [], own = [], F = new Uint32Array(nt * 3);
  const dirs = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    const a = Math.abs(x) + Math.abs(y) + Math.abs(z);
    if (a === 1 || a === 3) {
      const l = Math.hypot(x, y, z);
      dirs.push([x / l, y / l, z / l]);
    }
  }
  for (let t = 0; t < nt; t++) {
    const a = T[t * 3], b = T[t * 3 + 1], c = T[t * 3 + 2], fn = cross(sub3(b, a), sub3(c, a)), l = Math.hypot(...fn);
    if (l < 1e-10) {
      F[t * 3] = F[t * 3 + 1] = F[t * 3 + 2] = 0;
      continue;
    }
    let db = 0, bd = -2;
    dirs.forEach((d, i) => {
      const v = (fn[0] * d[0] + fn[1] * d[1] + fn[2] * d[2]) / l;
      if (v > bd) [bd, db] = [v, i];
    });
    for (let v = 0; v < 3; v++) {
      const p = [a, b, c][v];
      const k = `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)},${Math.round(p[2] * 1000)},${C[t].map((x) => Math.round(x * 255)).join(",")},${E[t][0]},${Math.round(E[t][1] * 100)},${db},${O[t]},${GR[t]}`;
      let id = key.get(k);
      if (id == null) {
        id = pos.length;
        key.set(k, id);
        pos.push(p);
        nrmSum.push([0, 0, 0]);
        col.push(C[t]);
        emi.push(E[t]);
        own.push(O[t]);
      }
      nrmSum[id][0] += fn[0];
      nrmSum[id][1] += fn[1];
      nrmSum[id][2] += fn[2];
      F[t * 3 + v] = id;
    }
  }
  const nrm = nrmSum.map((v) => {
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  });
  // a thing that hangs on a wall (a curtain, a blind, a shelf) goes when that wall is cut away
  const hugs = (it) => {
    if (!it || it.lamp != null || it.lib || !(it.lo[0] < it.hi[0])) return null;
    const cs = [[it.lo[0], it.lo[2]], [it.hi[0], it.lo[2]], [it.hi[0], it.hi[2]], [it.lo[0], it.hi[2]]];
    for (const s of sides) {
      const w = cs.map(([x, z]) => (x - s.p[0]) * s.inn[0] + (z - s.p[1]) * s.inn[1]), u = cs.map(([x, z]) => (x - s.p[0]) * s.d[0] + (z - s.p[1]) * s.d[1]);
      if (Math.min(...w) > -s.thk - 0.05 && Math.max(...w) < 0.3 && Math.max(...u) > 0 && Math.min(...u) < s.len) return s;
    }
    return null;
  };
  // the groups in order, so each can be drawn on its own
  const order = [...Array(nt).keys()].filter((t) => F[t * 3] !== F[t * 3 + 1]).sort((p, q) => GR[p] - GR[q] || p - q);
  const F2 = new Uint32Array(order.length * 3), grp = [];
  order.forEach((t, i) => {
    F2.set(F.subarray(t * 3, t * 3 + 3), i * 3);
    const g = GR[t], last = grp[grp.length - 1];
    if (last && last.g === g) last.n += 3;
    else grp.push({ g, at: i * 3, n: 3 });
  });
  const tri = new Uint32Array(order.length);
  order.forEach((t, i) => (tri[i] = t));
  return {
    pos, nrm, col, emi, own, F: F2, groups: grp.map((q) => {
      const s = q.g >= 0 && q.g < 1000 ? sides[q.g % 500] : q.g >= 1000 ? hugs(items[q.g - 1000]) : q.g <= -20000 ? sides[-20000 - q.g] : q.g <= -10 ? sides[-10 - q.g] : null;
      const s2 = q.g <= -20000 ? sides[(-20000 - q.g + 1) % sides.length] : null;
      return [q.at, q.n, s ? s.inn[0] : 0, s ? s.inn[1] : 0, q.g >= 1000 ? 2 : q.g >= 500 ? 1 : 0, q.g >= 1000 ? q.g - 1000 : 0, ...(s2 ? [s2.inn[0], s2.inn[1]] : [])];
    }),
    tris: order.map((t) => [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]]), triOwn: order.map((t) => O[t]), triCol: order.map((t) => (C[t][0] + C[t][1] + C[t][2]) / 3),
    items, pts, out: outer, floor: FL, h: H, lamps: lampsHere, map: room.map || null, ops: opsOut(),
  };
}
