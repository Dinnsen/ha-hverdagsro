/* Hverdagsro – the light in a 3D room, worked out once (when the room is made or changed) and kept in its points:
   for every lamp how much of its light reaches each point (soft shadows), one bounce off the walls and furniture, and
   how open the sky above each point is. Drawing it later only mixes these with the lamps' colours and strengths.

     bake(mesh, { quality = 1, progress }) → { D: Float32Array (points × lamps), A: Float32Array (points) }
     pack(mesh, light) → ArrayBuffer: the room as it is stored and sent to the panel (unpack in hv-m3-view.js)
   quality 1 is the import's (a computer); 0.4 is enough for a quick change on a phone. */

/* the lamps' light: how big the bulb is (r), how its light is cone-shaped (cc: cos of the cone, -2 = all round), how strong */
export const LAMPK = {
  pendant: { r: 0.06, cc: -0.35, k: 1.6 },
  spot: { r: 0.03, cc: 0.72, k: 1.7 },
  ceiling: { r: 0.16, cc: -2, k: 1.3 },
  floor: { r: 0.1, cc: -2, k: 0.8 },
  table: { r: 0.07, cc: -2, k: 0.42 },
  wall: { r: 0.06, cc: -2, k: 0.35 },
  ensis: { r: 0.3, cc: -0.25, k: 1.5 },
  up: { r: 0.3, cc: 0.05, k: 1.0, up: 1 },
  cloud: { r: 0.22, cc: -2, k: 0.7 },
  strip: { r: 0.25, cc: -2, k: 0.25 },
};

/* ------------------------------------------------------------------ a bounding volume tree over the triangles */
function makeBvh(T, n) {
  const cen = new Float32Array(n * 3), ord = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    ord[i] = i;
    for (let a = 0; a < 3; a++) cen[i * 3 + a] = (T[i * 9 + a] + T[i * 9 + 3 + a] + T[i * 9 + 6 + a]) / 3;
  }
  const lo = [], hi = [], left = [], right = [], start = [], cnt = [];
  const build = (s, m) => {
    const id = lo.length;
    const l = [1e9, 1e9, 1e9], h = [-1e9, -1e9, -1e9];
    for (let i = s; i < s + m; i++) {
      const t = ord[i] * 9;
      for (let v = 0; v < 9; v += 3) for (let a = 0; a < 3; a++) {
        const x = T[t + v + a];
        if (x < l[a]) l[a] = x;
        if (x > h[a]) h[a] = x;
      }
    }
    lo.push(l);
    hi.push(h);
    left.push(-1);
    right.push(-1);
    start.push(s);
    cnt.push(m);
    if (m <= 4) return id;
    let ax = 0;
    for (let a = 1; a < 3; a++) if (h[a] - l[a] > h[ax] - l[ax]) ax = a;
    const sub = Array.from(ord.subarray(s, s + m)).sort((p, q) => cen[p * 3 + ax] - cen[q * 3 + ax]);
    ord.set(sub, s);
    const half = m >> 1;
    left[id] = build(s, half);
    right[id] = build(s + half, m - half);
    cnt[id] = 0;
    return id;
  };
  build(0, n);
  const N = lo.length, B = new Float32Array(N * 6), K = new Int32Array(N * 4);
  for (let i = 0; i < N; i++) {
    B.set(lo[i], i * 6);
    B.set(hi[i], i * 6 + 3);
    K[i * 4] = left[i];
    K[i * 4 + 1] = right[i];
    K[i * 4 + 2] = start[i];
    K[i * 4 + 3] = cnt[i];
  }
  return { B, K, ord };
}
/* the nearest triangle a ray from o along d hits before tmax (skip: a lamp's own triangles), or -1; out[0] = distance */
function tracer(T, own, bvh) {
  const { B, K, ord } = bvh, stack = new Int32Array(128);
  return (ox, oy, oz, dx, dy, dz, tmax, skip, any, out) => {
    const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
    let sp = 0, best = -1, tm = tmax;
    stack[sp++] = 0;
    while (sp) {
      const nd = stack[--sp], b = nd * 6;
      let t0 = 0, t1 = tm, a = (B[b] - ox) * ix, c = (B[b + 3] - ox) * ix;
      if (a > c) [a, c] = [c, a];
      if (a > t0) t0 = a;
      if (c < t1) t1 = c;
      a = (B[b + 1] - oy) * iy;
      c = (B[b + 4] - oy) * iy;
      if (a > c) [a, c] = [c, a];
      if (a > t0) t0 = a;
      if (c < t1) t1 = c;
      a = (B[b + 2] - oz) * iz;
      c = (B[b + 5] - oz) * iz;
      if (a > c) [a, c] = [c, a];
      if (a > t0) t0 = a;
      if (c < t1) t1 = c;
      if (t0 > t1 * 1.0001 + 1e-5) continue;
      const k = nd * 4;
      if (K[k] < 0) {
        for (let i = K[k + 2]; i < K[k + 2] + K[k + 3]; i++) {
          const t = ord[i];
          if (skip >= 0 && own[t] === skip) continue;
          const p = t * 9;
          const e1x = T[p + 3] - T[p], e1y = T[p + 4] - T[p + 1], e1z = T[p + 5] - T[p + 2], e2x = T[p + 6] - T[p], e2y = T[p + 7] - T[p + 1], e2z = T[p + 8] - T[p + 2];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-12 && det < 1e-12) continue;
          const inv = 1 / det, qx = ox - T[p], qy = oy - T[p + 1], qz = oz - T[p + 2], u = (qx * px + qy * py + qz * pz) * inv;
          if (u < 0 || u > 1) continue;
          const rx = qy * e1z - qz * e1y, ry = qz * e1x - qx * e1z, rz = qx * e1y - qy * e1x, v = (dx * rx + dy * ry + dz * rz) * inv;
          if (v < 0 || u + v > 1) continue;
          const tt = (e2x * rx + e2y * ry + e2z * rz) * inv;
          if (tt > 1e-4 && tt < tm) {
            tm = tt;
            best = t;
            if (any) return t;
          }
        }
      } else {
        const l = K[k], r = K[k + 1];
        // the nearer child first
        const dl = (B[l * 6] + B[l * 6 + 3] - 2 * ox) * dx + (B[l * 6 + 1] + B[l * 6 + 4] - 2 * oy) * dy + (B[l * 6 + 2] + B[l * 6 + 5] - 2 * oz) * dz;
        const dr = (B[r * 6] + B[r * 6 + 3] - 2 * ox) * dx + (B[r * 6 + 1] + B[r * 6 + 4] - 2 * oy) * dy + (B[r * 6 + 2] + B[r * 6 + 5] - 2 * oz) * dz;
        if (dl < dr) {
          stack[sp++] = r;
          stack[sp++] = l;
        } else {
          stack[sp++] = l;
          stack[sp++] = r;
        }
      }
    }
    if (out) out[0] = tm;
    return best;
  };
}

export function bake(mesh, opts = {}) {
  const q = opts.quality ?? 1, progress = opts.progress || (() => {});
  const nv = mesh.pos.length, nt = mesh.tris.length, lamps = mesh.lamps, nl = lamps.length;
  const T = new Float32Array(nt * 9), own = new Int32Array(nt), alb = new Float32Array(nt);
  mesh.tris.forEach((t, i) => {
    T.set(t[0], i * 9);
    T.set(t[1], i * 9 + 3);
    T.set(t[2], i * 9 + 6);
    own[i] = mesh.triOwn[i];
    alb[i] = mesh.triCol[i];
  });
  const bvh = makeBvh(T, nt), trace = tracer(T, own, bvh);
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3);
  mesh.pos.forEach((p, i) => P.set(p, i * 3));
  mesh.nrm.forEach((p, i) => N.set(p, i * 3));
  let seed = 12345;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const basis = (nx, ny, nz) => {
    let ux, uy, uz;
    if (Math.abs(ny) < 0.9) [ux, uy, uz] = [-nz, 0, nx];
    else [ux, uy, uz] = [0, nz, -ny];
    const l = Math.hypot(ux, uy, uz);
    ux /= l;
    uy /= l;
    uz /= l;
    return [ux, uy, uz, ny * uz - nz * uy, nz * ux - nx * uz, nx * uy - ny * ux];
  };
  const out = [0];
  const hemi = (x, y, z, nx, ny, nz, m, each) => {
    const [ux, uy, uz, wx, wy, wz] = basis(nx, ny, nz);
    for (let s = 0; s < m; s++) {
      const a = rnd() * 6.2831853, r2 = rnd(), r = Math.sqrt(r2), h = Math.sqrt(1 - r2), ca = Math.cos(a) * r, sa = Math.sin(a) * r;
      each(ux * ca + wx * sa + nx * h, uy * ca + wy * sa + ny * h, uz * ca + wz * sa + nz * h);
    }
  };
  // furniture is drawn from both sides: its points face where there is room
  for (let i = 0; i < nv; i++) {
    if (mesh.own[i] === -3 || mesh.own[i] === -2) continue;
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    const free = (sg) => {
      let s = 0;
      const nx = N[i * 3] * sg, ny = N[i * 3 + 1] * sg, nz = N[i * 3 + 2] * sg;
      hemi(x + nx * 0.006, y + ny * 0.006, z + nz * 0.006, nx, ny, nz, 12, (dx, dy, dz) => {
        out[0] = 1;
        trace(x + nx * 0.006, y + ny * 0.006, z + nz * 0.006, dx, dy, dz, 1, -1, false, out);
        s += out[0];
      });
      return s / 12;
    };
    if (free(-1) > free(1) + 0.08) for (let a = 0; a < 3; a++) N[i * 3 + a] *= -1;
  }
  // points close together and facing the same way share their light (furniture has many)
  const rep = new Int32Array(nv), keys = new Map(), reps = [];
  const cell = opts.cell ?? 0.035;
  for (let i = 0; i < nv; i++) {
    const own0 = mesh.own[i];
    const k = own0 === -3 || own0 === -2 ? "v" + i : `${Math.round(P[i * 3] / cell)},${Math.round(P[i * 3 + 1] / cell)},${Math.round(P[i * 3 + 2] / cell)},${Math.round(N[i * 3] * 1.5)},${Math.round(N[i * 3 + 1] * 1.5)},${Math.round(N[i * 3 + 2] * 1.5)},${own0}`;
    let r = keys.get(k);
    if (r == null) {
      r = i;
      keys.set(k, i);
      reps.push(i);
    }
    rep[i] = r;
  }
  // straight from the lamps
  const D = new Float32Array(nv * nl), Ms = Math.max(8, Math.round(64 * q));
  for (let ri = 0; ri < reps.length; ri++) {
    const i = reps[ri];
    if (ri % 2000 === 0) progress((0.6 * ri) / reps.length);
    const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], ox = P[i * 3] + nx * 0.006, oy = P[i * 3 + 1] + ny * 0.006, oz = P[i * 3 + 2] + nz * 0.006;
    for (let l = 0; l < nl; l++) {
      const L = lamps[l], K = LAMPK[L.kind] || LAMPK.pendant, dir = K.up ? [0, 1, 0] : [0, -1, 0];
      if (L.off) continue;
      let sum = 0;
      for (let m = 0; m < Ms; m++) {
        let jx, jy, jz;
        do [jx, jy, jz] = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1];
        while (jx * jx + jy * jy + jz * jz > 1);
        let dx = L.p[0] + jx * K.r - ox, dy = L.p[1] + jy * K.r - oy, dz = L.p[2] + jz * K.r - oz;
        const r = Math.hypot(dx, dy, dz) + 1e-6;
        dx /= r;
        dy /= r;
        dz /= r;
        let c = nx * dx + ny * dy + nz * dz;
        c = (c + 0.08) / 1.08;
        if (c <= 0) continue;
        let g = 1;
        if (K.cc > -1.5) {
          const ca = -(dir[0] * dx + dir[1] * dy + dir[2] * dz);
          g = (ca - K.cc) / (1 - K.cc);
          if (g <= 0) continue;
          g = g * (2 - g);
        }
        if (trace(ox, oy, oz, dx, dy, dz, r - 0.01, l, true, null) < 0) sum += (g * c) / (0.12 + r * r);
      }
      D[i * nl + l] = (sum / Ms) * K.k * (L.gain || 1);
    }
  }
  for (let i = 0; i < nv; i++) if (rep[i] !== i) for (let l = 0; l < nl; l++) D[i * nl + l] = D[rep[i] * nl + l];
  // one bounce, and how open each point is
  const I = new Float32Array(nv * nl), A = new Float32Array(nv), Mb = Math.max(24, Math.round(160 * q)), F = mesh.F;
  for (let ri = 0; ri < reps.length; ri++) {
    const i = reps[ri];
    if (ri % 2000 === 0) progress(0.6 + (0.4 * ri) / reps.length);
    const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], ox = P[i * 3] + nx * 0.006, oy = P[i * 3 + 1] + ny * 0.006, oz = P[i * 3 + 2] + nz * 0.006;
    let open = 0;
    hemi(ox, oy, oz, nx, ny, nz, Mb, (dx, dy, dz) => {
      const t = trace(ox, oy, oz, dx, dy, dz, 1e9, -1, false, null);
      if (t < 0) open++;
      else if (nl) {
        const a = F[t * 3], b = F[t * 3 + 1], c = F[t * 3 + 2];
        for (let l = 0; l < nl; l++) I[i * nl + l] += ((D[a * nl + l] + D[b * nl + l] + D[c * nl + l]) / 3) * alb[t];
      }
    });
    for (let l = 0; l < nl; l++) I[i * nl + l] /= Mb;
    A[i] = open / Mb;
  }
  for (let i = 0; i < nv; i++)
    if (rep[i] !== i) {
      A[i] = A[rep[i]];
      for (let l = 0; l < nl; l++) I[i * nl + l] = I[rep[i] * nl + l];
    }
  for (let k = 0; k < D.length; k++) D[k] += I[k];
  // the walls and floor without speckles: their light is evened out over their neighbours
  const shell = (i) => mesh.own[i] === -3 || mesh.own[i] === -4;
  const edges = [];
  for (let t = 0; t < F.length; t += 3)
    for (const [a, b] of [[F[t], F[t + 1]], [F[t + 1], F[t + 2]], [F[t + 2], F[t]]]) if (shell(a) && shell(b)) edges.push(a, b);
  const smooth = (X, w) => {
    for (let r = 0; r < 8; r++) {
      const acc = new Float32Array(X.length), cnt = new Float32Array(nv);
      for (let e = 0; e < edges.length; e += 2) {
        const a = edges[e], b = edges[e + 1];
        for (let k = 0; k < w; k++) {
          acc[a * w + k] += X[b * w + k];
          acc[b * w + k] += X[a * w + k];
        }
        cnt[a]++;
        cnt[b]++;
      }
      for (let i = 0; i < nv; i++) if (cnt[i]) for (let k = 0; k < w; k++) X[i * w + k] = 0.5 * X[i * w + k] + (0.5 * acc[i * w + k]) / cnt[i];
    }
  };
  if (nl) smooth(D, nl);
  smooth(A, 1);
  progress(1);
  return { D, A, N };
}

/* ------------------------------------------------------------------ the stored room */
export const MAXL = 16;
export function pack(mesh, light, keep = null) {
  const nv = mesh.pos.length, nl = Math.min(MAXL, mesh.lamps.length);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of mesh.pos) for (let a = 0; a < 3; a++) {
    lo[a] = Math.min(lo[a], p[a]);
    hi[a] = Math.max(hi[a], p[a]);
  }
  const sc = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  const pos = new Uint16Array(nv * 4), nrm = new Int8Array(nv * 4), col = new Uint8Array(nv * 4), emi = new Uint8Array(nv * 4), d = new Uint8Array(nv * MAXL);
  const N = light?.N;
  const dm = [];
  // not lit (yet): a quick preview keeps the light of a stored room (keep = its unpack()) for the points it had
  const kept = (i) => !light && keep && i < keep.nv;
  if (!light) for (let l = 0; l < nl; l++) dm.push(keep?.dm?.[l] ?? 1);
  else for (let l = 0; l < nl; l++) {
    const v = [];
    for (let i = 0; i < nv; i++) v.push(light.D[i * mesh.lamps.length + l]);
    v.sort((p, q) => p - q);
    dm.push(Math.max(1e-6, v[Math.min(nv - 1, Math.floor(nv * 0.997))] || 0));
  }
  for (let i = 0; i < nv; i++) {
    for (let a = 0; a < 3; a++) {
      pos[i * 4 + a] = Math.round(((mesh.pos[i][a] - lo[a]) / sc) * 65535);
      nrm[i * 4 + a] = Math.round((N ? N[i * 3 + a] : mesh.nrm[i][a]) * 127);
      col[i * 4 + a] = Math.round(Math.max(0, Math.min(1, mesh.col[i][a])) ** (1 / 2.2) * 255);
    }
    col[i * 4 + 3] = kept(i) ? keep.col[i * 4 + 3] : Math.round(Math.max(0, Math.min(1, light ? light.A[i] : 0.6)) * 255);
    emi[i * 4] = mesh.emi[i][0];
    emi[i * 4 + 1] = Math.round(mesh.emi[i][1] * 255);
    emi[i * 4 + 2] = kept(i) ? keep.emi[i * 4 + 2] : light ? 0 : 255; // not baked: the panel lights it itself
    for (let l = 0; l < nl; l++) d[i * MAXL + l] = kept(i) ? keep.d[i * MAXL + l] : light ? Math.round(Math.sqrt(Math.max(0, Math.min(1, light.D[i * mesh.lamps.length + l] / dm[l]))) * 255) : 0;
  }
  // a window's glass: brighter towards the top
  for (let i = 0; i < nv; i++) if (mesh.emi[i][0] === 99) emi[i * 4 + 1] = Math.round(Math.max(0, Math.min(1, (mesh.pos[i][1] - mesh.floor) / 2.3)) * 255);
  const ix = mesh.F;
  const meta = {
    v: 2, lo, sc, nv, nt: ix.length / 3, nl, dm, pts: mesh.pts, out: mesh.out, ops: mesh.ops || [], floor: mesh.floor, H: mesh.h, gr: mesh.groups, map: mesh.map || null,
    lamps: mesh.lamps.slice(0, MAXL).map((L) => ({ id: L.id, kind: L.kind, p: L.p, n: L.name, ent: L.ent || "", ...(L.off ? { off: 1 } : {}) })),
    items: mesh.items.map((it) => ({ id: it.id, n: it.n, lo: it.lo, hi: it.hi, lamp: it.lamp, lib: it.lib || 0, show: it.show || 0, ...(it.k ? { k: it.k } : {}), ...(it.fk ? { fk: it.fk } : {}), ...(it.wall ? { wall: it.wall } : {}), ...(it.spin ? { spin: it.spin, ent: it.ent || "" } : {}), ...(it.gone ? { gone: 1 } : {}), ...(it.mv ? { mv: it.mv } : {}) })),
  };
  const js = new TextEncoder().encode(JSON.stringify(meta)), head = 12 + js.length + ((4 - (js.length % 4)) % 4);
  const ownA = new Int8Array(nv);
  for (let i = 0; i < nv; i++) ownA[i] = Math.max(-8, Math.min(127, mesh.own[i] ?? -1));
  const parts = [pos, nrm, col, emi, d, ix, ownA];
  const size = head + parts.reduce((s, p) => s + p.byteLength, 0), buf = new ArrayBuffer(size), u8 = new Uint8Array(buf), dv = new DataView(buf);
  u8.set([72, 86, 51, 68]);
  dv.setUint32(4, 1, true);
  dv.setUint32(8, js.length, true);
  u8.set(js, 12);
  let at = head;
  for (const p of parts) {
    u8.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), at);
    at += p.byteLength;
  }
  return buf;
}
export function unpack(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x44335648) throw new Error("not a room");
  const jl = dv.getUint32(8, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, jl)));
  let at = 12 + jl + ((4 - (jl % 4)) % 4);
  const take = (T, n) => {
    const a = new T(buf, at, n);
    at += n * T.BYTES_PER_ELEMENT;
    return a;
  };
  const nv = meta.nv;
  const R = { ...meta, pos: take(Uint16Array, nv * 4), nrm: take(Int8Array, nv * 4), col: take(Uint8Array, nv * 4), emi: take(Uint8Array, nv * 4), d: take(Uint8Array, nv * MAXL), ix: take(Uint32Array, meta.nt * 3) };
  R.own = meta.v >= 2 && at + nv <= buf.byteLength ? take(Int8Array, nv) : null;
  return R;
}

/* A stored room back as a mesh (to light it again after a change in Husbyggeren). */
export function roomMesh(R) {
  const nv = R.nv, pos = [], nrm = [], col = [], emi = [], own = [];
  for (let i = 0; i < nv; i++) {
    pos.push([0, 1, 2].map((a) => R.lo[a] + (R.pos[i * 4 + a] / 65535) * R.sc));
    const n = [R.nrm[i * 4] / 127, R.nrm[i * 4 + 1] / 127, R.nrm[i * 4 + 2] / 127], l = Math.hypot(...n) || 1;
    nrm.push(n.map((v) => v / l));
    col.push([0, 1, 2].map((a) => (R.col[i * 4 + a] / 255) ** 2.2));
    emi.push([R.emi[i * 4], R.emi[i * 4 + 1] / 255]);
    own.push(R.own ? R.own[i] : R.emi[i * 4] > 0 && R.emi[i * 4] < 99 ? R.emi[i * 4] - 1 : -1);
  }
  const mesh = {
    pos, nrm, col, emi, own, F: new Uint32Array(R.ix), groups: R.gr.map((q) => q.slice()), pts: R.pts, out: R.out, ops: R.ops || [], floor: R.floor, h: R.H, map: R.map || null,
    lamps: R.lamps.map((L) => ({ id: L.id, kind: L.kind, p: L.p.slice(), name: L.n, ent: L.ent || "", ...(L.off ? { off: 1 } : {}) })),
    items: R.items.map((it) => ({ ...it, lo: it.lo.slice(), hi: it.hi.slice() })),
  };
  return withTris(mesh);
}
function withTris(mesh) {
  const F = mesh.F, nt = F.length / 3;
  mesh.tris = [];
  mesh.triOwn = [];
  mesh.triCol = [];
  for (let t = 0; t < nt; t++) {
    const a = F[t * 3], b = F[t * 3 + 1], c = F[t * 3 + 2];
    mesh.tris.push([mesh.pos[a], mesh.pos[b], mesh.pos[c]]);
    mesh.triOwn.push(mesh.own[a]);
    const k = (v) => (mesh.col[v][0] + mesh.col[v][1] + mesh.col[v][2]) / 3;
    mesh.triCol.push((k(a) + k(b) + k(c)) / 3);
  }
  return mesh;
}

/* Changes from Husbyggeren: furniture and lamps moved, turned or lifted ({ move: { item: [dx, dz, turn, dy] } }), and things
   from the library ({ add: [{ id, name, fk | lk, x, z, w, d, h, turn, y?, ent? }] }, made by libraryMesh). */
/* the library's pieces that hang on a wall (the editor's WALLY) */
export const ONWALL = new Set(["pic", "canvas", "mirror", "tvw", "spkw", "wallc", "hood", "nsw", "wallunit", "vanityw", "hang", "soap", "tubtap", "niche", "sonos", "hooks", "dryw", "screen", "pshelf"]);
export function editMesh(mesh, edits = {}, libraryMesh = null, libraryLamps = null) {
  const lib = libraryMesh || editMesh.library, libL = libraryLamps || editMesh.lamps;
  for (const [key, mv] of Object.entries(edits.move || {})) {
    const it = +key, item = mesh.items[it];
    if (!item || !mv) continue;
    const [dx, dz, turn, dy] = [mv[0] || 0, mv[1] || 0, mv[2] || 0, mv[3] || 0];
    const cx = (item.lo[0] + item.hi[0]) / 2, cz = (item.lo[2] + item.hi[2]) / 2, ca = Math.cos(turn), sa = Math.sin(turn);
    const seen = new Set();
    for (const q of mesh.groups) {
      if (q[4] !== 2 || q[5] !== it) continue;
      for (let i = q[0]; i < q[0] + q[1]; i++) seen.add(mesh.F[i]);
    }
    for (const v of seen) {
      const p = mesh.pos[v], n = mesh.nrm[v], rx = p[0] - cx, rz = p[2] - cz;
      mesh.pos[v] = [cx + rx * ca - rz * sa + dx, p[1] + dy, cz + rx * sa + rz * ca + dz];
      mesh.nrm[v] = [n[0] * ca - n[2] * sa, n[1], n[0] * sa + n[2] * ca];
    }
    item.lo = [item.lo[0] + dx, item.lo[1] + dy, item.lo[2] + dz];
    item.hi = [item.hi[0] + dx, item.hi[1] + dy, item.hi[2] + dz];
    // the move made in this file (0.53): the drawing takes the family's move less what the file already has
    const was = item.mv || [0, 0, 0];
    item.mv = [+(was[0] + dx).toFixed(4), +(was[1] + dz).toFixed(4), +(was[2] + turn).toFixed(4)];
    if (item.lamp != null && mesh.lamps[item.lamp]) {
      const L = mesh.lamps[item.lamp], rx = L.p[0] - cx, rz = L.p[2] - cz;
      L.p = [cx + rx * ca - rz * sa + dx, L.p[1] + dy, cz + rx * sa + rz * ca + dz];
    }
  }
  // what is taken away (a library piece removed, or one that is made again in another size): its triangles go
  for (const it of edits.remove || []) {
    const item = mesh.items[it];
    if (!item) continue;
    mesh.groups = mesh.groups.filter((q) => !(q[4] === 2 && q[5] === it));
    item.gone = 1;
    for (const L of mesh.lamps) if (L.id === item.id || L.id.startsWith(item.id + ":")) L.off = 1;
  }
  for (const x of edits.add || []) {
    const parts = lib ? lib(x, mesh.floor) : null;
    if (!parts) continue;
    const it = mesh.items.length;
    let li = null, li2 = null;
    if (x.lk && libL) {
      libL(x, mesh.floor, mesh.h).forEach((L, j) => {
        if (mesh.lamps.length >= MAXL) return;
        mesh.lamps.push({ id: j ? `${x.id}:${j}` : x.id, kind: L.kind, p: L.p, name: x.name || "", ent: (j ? x.ent2 : x.ent) || "" });
        if (j) li2 = mesh.lamps.length - 1;
        else li = mesh.lamps.length - 1;
      });
    } else if (x.lk && mesh.lamps.length < MAXL) {
      li = mesh.lamps.length;
      const kind = { spot: "spot", ceiling: "ceiling", flat: "ceiling", floor: "floor", domefl: "floor", table: "table", mush: "table", ball: "table", wall: "wall" }[x.lk] || "pendant";
      const y = kind === "floor" ? 1.35 : kind === "table" ? 0.95 : kind === "wall" ? 1.6 : x.y != null ? x.y - 0.2 : mesh.h - 0.6;
      mesh.lamps.push({ id: x.id, kind, p: [x.x, mesh.floor + y, x.z], name: x.name || "", ent: x.ent || "" });
    }
    const at = mesh.F.length, ix = [];
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const part of parts) {
      const T = part.tris;
      for (let k = 0; k + 2 < T.length; k += 3) {
        const a = T[k], b = T[k + 1], c = T[k + 2];
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n);
        if (l < 1e-12) continue;
        for (const p of [a, b, c]) {
          ix.push(mesh.pos.length);
          mesh.pos.push(p);
          mesh.nrm.push(n.map((v) => v / l));
          mesh.col.push(part.col);
          const lp = part.glow === 2 && li2 != null ? li2 : li;
          mesh.emi.push(part.glow && lp != null ? [lp + 1, 1] : [0, 0]);
          mesh.own.push(lp != null ? lp : -1);
          for (let q = 0; q < 3; q++) {
            lo[q] = Math.min(lo[q], p[q]);
            hi[q] = Math.max(hi[q], p[q]);
          }
        }
      }
    }
    const F2 = new Uint32Array(at + ix.length);
    F2.set(mesh.F);
    F2.set(ix, at);
    mesh.F = F2;
    mesh.groups.push([at, ix.length, 0, 0, 2, it]);
    // a piece hung on a wall goes away with its wall when that wall is towards the viewer (0.46)
    const t = x.turn || 0, wall = ONWALL.has(x.fk) || x.lk === "mirrorl" ? [+(-Math.sin(t)).toFixed(4), +Math.cos(t).toFixed(4)] : null;
    mesh.items.push({ id: x.id, n: x.name || "", lo, hi, lamp: li ?? undefined, lib: 1, show: 0, ...(wall ? { wall } : {}) });
  }
  return withTris(mesh);
}
