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
import { libraryMesh } from "./hv-m3-lib.js";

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
    let best = 0.45;
    for (const f of A.faces || []) {
      const ax = Math.abs(s.d[0]) > Math.abs(s.d[1]) ? 1 : 0; // the side lies along x → a face z = v
      if (f.ax !== ax) continue;
      const v0 = ax ? s.p[1] : s.p[0], dist = (f.v - v0) * -(ax ? s.inn[1] : s.inn[0]);
      const u0 = Math.min(s.p[1 - ax], s.q[1 - ax]), u1 = Math.max(s.p[1 - ax], s.q[1 - ax]);
      if (dist > 0.05 && dist < best && Math.min(u1, f.b) - Math.max(u0, f.a) > 0.2) best = dist;
    }
    s.thk = best < 0.45 ? best : 0.12;
  }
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
  const bath = /bath|toilet/.test(opts.rtype || "");
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const long = x1 - x0 > z1 - z0;
  const base = bath ? [0.46, 0.47, 0.48] : opts.floorCol || [0.4, 0.27, 0.165];
  let seed = 4;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pw = bath ? 0.3 : 0.16, pl = bath ? 0.3 : 2;
  const fl = [];
  for (let a = long ? z0 : x0, hi = long ? z1 : x1; a < hi - 1e-6; a += pw) {
    const b = Math.min(hi, a + pw);
    for (let s = (long ? x0 : z0) - rnd() * pl; s < (long ? x1 : z1); s += pl) {
      const kk = bath ? 0.93 + 0.12 * rnd() : 0.86 + 0.28 * rnd(), e = s + pl, col = base.map((v) => v * kk);
      for (let g = Math.max(s, long ? x0 : z0); g < Math.min(e, long ? x1 : z1) - 1e-6; g += 0.16) {
        const h2 = Math.min(g + 0.16, e, long ? x1 : z1);
        const q = long ? [[g, a], [h2, a], [h2, b], [g, b]] : [[a, g], [b, g], [b, h2], [a, h2]];
        const cx = (q[0][0] + q[2][0]) / 2, cz = (q[0][1] + q[2][1]) / 2;
        if (!inPts(cx, cz, pts)) continue;
        fl.push({ q, col });
      }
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
  const pick = (W, horiz) => {
    for (let k = 0; k < W.length; k += 9) {
      const a = [W[k], W[k + 1], W[k + 2]], b = [W[k + 3], W[k + 4], W[k + 5]], c = [W[k + 6], W[k + 7], W[k + 8]];
      const nn = cross(sub3(b, a), sub3(c, a)), l = Math.hypot(...nn);
      if (l < 1e-8) continue;
      const N = nn.map((v) => v / l), cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, cz = (a[2] + b[2] + c[2]) / 3;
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
          if (inPts(mx, mz, pts) || Wd(s, [mx, 0, mz]) < 0.01) {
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
            // the drawing's side can be a little off the wall's face, either way
            if (w < -s.thk - 0.3 || w > 1.2) continue;
            t2 = clipTris(clipTris([a, b, c], (p) => -U(s, p) - (s.thk + 0.02)), (p) => U(s, p) - s.len - (s.thk + 0.02));
            if (!t2.length) continue;
            const [mx, mz] = mid(t2);
            // a face looking into the room (the wall, the back of a niche); one looking out only when it stands in the
            // room (the back of a partition) – not the wall's outside
            if (par > 0.9 ? w > 0.65 && !inPts(mx, mz, pts) : !inPts(mx + N[0] * 0.06, mz + N[2] * 0.06, pts) || w < 0.02) continue;
          } else if (acr > 0.9) {
            // a reveal: across the wall's thickness
            t2 = clipTris(clipTris(clipTris(clipTris([a, b, c], (p) => Wd(s, p) - 0.01), (p) => -Wd(s, p) - s.thk - 0.03), (p) => -U(s, p) - 0.02), (p) => U(s, p) - s.len - 0.02);
            if (!t2.length) continue;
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
        else put(subdiv(t3, 0.17), wallTone(W.mats ? W.mats[k / 9] : -1), s.i, -3);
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
  const capCol = [0.9, 0.89, 0.87], edgeCol = [0.62, 0.6, 0.58], rim = [0.3, 0.19, 0.11];
  sides.forEach((s, i) => {
    const o0 = outer[i], o1 = outer[(i + 1) % n], l0 = low[i], l1 = low[(i + 1) % n];
    const P = (u, y, w) => [s.p[0] + s.d[0] * u - s.inn[0] * w, y, s.p[1] + s.d[1] * u - s.inn[1] * w];
    const span = (u, y, ends, w) => (u <= 0.001 ? [ends[0][0], y, ends[0][1]] : u >= s.len - 0.001 ? [ends[1][0], y, ends[1][1]] : P(u, y, w));
    for (const [a, b] of along(s, "top")) {
      // in runs of the same height, with a step between them
      let u0 = a;
      while (u0 < b - 1e-4) {
        const Y = topAt(s, u0 + 1e-3);
        let u1 = Math.min(b, (Math.floor(u0 / BIN + 1e-6) + 1) * BIN);
        while (u1 < b - 1e-4 && topAt(s, u1 + 1e-3) === Y) u1 = Math.min(b, u1 + BIN);
        put(up(quad(P(u0, Y, 0), P(u1, Y, 0), span(u1, Y, [o0, o1], s.thk), span(u0, Y, [o0, o1], s.thk)), [0, 1, 0]), capCol, s.i);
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
    // the wall's ends, where the room's corner is cut open
    for (const [u, end, sg] of [[0, o0, -1], [s.len, o1, 1]]) {
      const tops = along(s, "top");
      if (!tops.some(([a, b]) => u >= a - 0.02 && u <= b + 0.02)) continue;
      const Y = topAt(s, u ? u - 1e-3 : 0);
      put(up(quad(P(u, FL - 0.1, 0), P(u, Y, 0), [end[0], Y, end[1]], [end[0], FL - 0.1, end[1]]), [s.d[0] * sg, 0, s.d[1] * sg]), capCol, s.i);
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
  const lampsHere = opts.lamps || [];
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
    const cx = (o.lo[0] + o.hi[0]) / 2, cz = (o.lo[2] + o.hi[2]) / 2;
    const s = nearSide(cx, cz);
    const d = distSeg(cx, cz, s.p, s.q), u = (cx - s.p[0]) * s.d[0] + (cz - s.p[1]) * s.d[1];
    if (d > s.thk + 0.35 || u < -0.3 || u > s.len + 0.3) continue;
    if (Math.abs((o.hi[0] - o.lo[0]) - (o.hi[2] - o.lo[2])) > 0.05 && (Math.abs(s.d[0]) > 0.5) !== (o.hi[0] - o.lo[0] > o.hi[2] - o.lo[2])) continue;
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
    const m = libraryMesh(x, FL);
    if (!m) continue;
    for (const part of m) put(part.tris, part.col, 1000 + it, x.lamp != null ? x.lamp : -1, part.glow && x.lamp != null ? [x.lamp + 1, 1] : null);
    Object.assign(items[it], { lo: [x.x - x.w / 2, FL, x.z - x.d / 2], hi: [x.x + x.w / 2, FL + (x.h || 1), x.z + x.d / 2], lib: 1 });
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
      const s = q.g >= 0 && q.g < 1000 ? sides[q.g % 500] : q.g >= 1000 ? hugs(items[q.g - 1000]) : null;
      return [q.at, q.n, s ? s.inn[0] : 0, s ? s.inn[1] : 0, q.g >= 1000 ? 2 : q.g >= 500 ? 1 : 0, q.g >= 1000 ? q.g - 1000 : 0];
    }),
    tris: order.map((t) => [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]]), triOwn: order.map((t) => O[t]), triCol: order.map((t) => (C[t][0] + C[t][1] + C[t][2]) / 3),
    items, pts, out: outer, floor: FL, h: H, lamps: lampsHere, map: room.map || null,
  };
}
