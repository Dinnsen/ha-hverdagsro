/* Hverdagsro – the furniture and lamps of Husbyggeren's library in 3D: plain shapes made from numbers (no files),
   in the size the family gave them. Used for what the family adds to a room that came from a 3D model.

     libraryMesh({ fk | lk, x, z, w, d, h, turn, col }, floor) → [{ tris: [[x, y, z] …], col: [r, g, b], glow }]
       fk: Husbyggeren's furniture kind (sofa, chair …); lk: a lamp's kind (floor, table, pendant …) or "tv";
       x, z the middle in the model's metres, w × d its size, turn: the angle its back turns to (0: back to −z).
       fk "own" with own: id is one of the family's own models (hv-m3-ownreg.js), read before the mesh is made. */
import { ownOf } from "./hv-m3-ownreg.js";

const hex = (h) => {
  const s = /^#[0-9a-f]{6}$/i.test(h || "") ? h : null;
  return s ? [1, 3, 5].map((i) => (parseInt(s.slice(i, i + 2), 16) / 255) ** 2.2) : null;
};
const lin = (c) => c.map((v) => v ** 2.2);
const BLACK = lin([0.11, 0.11, 0.12]), OAK = lin([0.69, 0.55, 0.38]), WHITE = lin([0.94, 0.93, 0.9]), GREY = lin([0.55, 0.55, 0.57]), FABRIC = lin([0.52, 0.5, 0.47]), STEEL = lin([0.6, 0.62, 0.65]), GREEN = lin([0.22, 0.42, 0.2]), LINEN = lin([0.9, 0.88, 0.84]), SHADE = lin([0.96, 0.93, 0.86]);

/* shapes in the piece's own frame: x across, y up, z front (+) to back (−) */
function orient(t, c) {
  for (let k = 0; k < t.length; k += 3) {
    const a = t[k], b = t[k + 1], d = t[k + 2];
    const n = [(b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]), (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]), (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])];
    const m = [(a[0] + b[0] + d[0]) / 3 - c[0], (a[1] + b[1] + d[1]) / 3 - c[1], (a[2] + b[2] + d[2]) / 3 - c[2]];
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) [t[k + 1], t[k + 2]] = [t[k + 2], t[k + 1]];
  }
  return t;
}
function box(x0, y0, z0, x1, y1, z1, r = 0.012) {
  r = Math.max(0, Math.min(r, (x1 - x0) / 3, (y1 - y0) / 3, (z1 - z0) / 3));
  const X = [x0 + r, x1 - r], Y = [y0, y1 - r], Z = [z0 + r, z1 - r], o = [];
  const q = (a, b, c, d) => o.push(a, b, c, a, c, d);
  q([X[0], y1, Z[0]], [X[1], y1, Z[0]], [X[1], y1, Z[1]], [X[0], y1, Z[1]]);
  q([X[0], y0, Z[0]], [X[1], y0, Z[0]], [X[1], y0, Z[1]], [X[0], y0, Z[1]]);
  for (const [x, i] of [[x0, 0], [x1, 1]]) {
    q([x, Y[0], Z[0]], [x, Y[0], Z[1]], [x, Y[1], Z[1]], [x, Y[1], Z[0]]);
    q([x, Y[1], Z[0]], [x, Y[1], Z[1]], [X[i], y1, Z[1]], [X[i], y1, Z[0]]);
  }
  for (const [z, i] of [[z0, 0], [z1, 1]]) {
    q([X[0], Y[0], z], [X[1], Y[0], z], [X[1], Y[1], z], [X[0], Y[1], z]);
    q([X[0], Y[1], z], [X[1], Y[1], z], [X[1], y1, Z[i]], [X[0], y1, Z[i]]);
  }
  for (const [x, a] of [[x0, 0], [x1, 1]])
    for (const [z, b] of [[z0, 0], [z1, 1]]) {
      q([x, Y[0], Z[b]], [X[a], Y[0], z], [X[a], Y[1], z], [x, Y[1], Z[b]]);
      o.push([x, Y[1], Z[b]], [X[a], Y[1], z], [X[a], y1, Z[b]]);
    }
  return orient(o, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]);
}
function lathe(prof, cx = 0, cz = 0, n = 18, sx = 1) {
  const o = [];
  for (let j = 0; j + 1 < prof.length; j++) {
    const [r0, y0] = prof[j], [r1, y1] = prof[j + 1];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
      const P = (r, y, t) => [cx + r * Math.cos(t) * sx, y, cz + r * Math.sin(t)];
      const p = [P(r0, y0, a), P(r0, y0, b), P(r1, y1, b), P(r1, y1, a)];
      if (r0 > 1e-6) o.push(p[0], p[1], p[2]);
      if (r1 > 1e-6) o.push(p[0], p[2], p[3]);
    }
  }
  const my = prof.reduce((s, p) => s + p[1], 0) / prof.length;
  return orient(o, [cx, my, cz]);
}
function tube(a, b, r0, r1 = r0, n = 8) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d);
  const dn = d.map((v) => v / l), ref = Math.abs(dn[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u = [dn[1] * ref[2] - dn[2] * ref[1], dn[2] * ref[0] - dn[0] * ref[2], dn[0] * ref[1] - dn[1] * ref[0]];
  const ul = Math.hypot(...u);
  u = u.map((v) => v / ul);
  const w = [dn[1] * u[2] - dn[2] * u[1], dn[2] * u[0] - dn[0] * u[2], dn[0] * u[1] - dn[1] * u[0]], o = [];
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * Math.PI * 2, t1 = ((i + 1) / n) * Math.PI * 2;
    const P = (c, r, t) => [c[0] + (u[0] * Math.cos(t) + w[0] * Math.sin(t)) * r, c[1] + (u[1] * Math.cos(t) + w[1] * Math.sin(t)) * r, c[2] + (u[2] * Math.cos(t) + w[2] * Math.sin(t)) * r];
    const p = [P(a, r0, t0), P(a, r0, t1), P(b, r1, t1), P(b, r1, t0)];
    o.push(p[0], p[1], p[2], p[0], p[2], p[3]);
  }
  return tubeFix(o, a, b);
}
function tubeFix(o, a, b) {
  // outward from the tube's axis (not its middle)
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1;
  for (let k = 0; k < o.length; k += 3) {
    const p = o[k], q = o[k + 1], r = o[k + 2], m = [(p[0] + q[0] + r[0]) / 3, (p[1] + q[1] + r[1]) / 3, (p[2] + q[2] + r[2]) / 3];
    const t = ((m[0] - a[0]) * d[0] + (m[1] - a[1]) * d[1] + (m[2] - a[2]) * d[2]) / dd, c = [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
    const n = [(q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]), (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]), (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])];
    if (n[0] * (m[0] - c[0]) + n[1] * (m[1] - c[1]) + n[2] * (m[2] - c[2]) < 0) [o[k + 1], o[k + 2]] = [o[k + 2], o[k + 1]];
  }
  return o;
}
const legs4 = (w, d, h, r = 0.016, inset = 0.04, out = 0) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].flatMap(([sx, sz]) => tube([sx * (w / 2 - inset), h, sz * (d / 2 - inset)], [sx * (w / 2 - inset + out), 0, sz * (d / 2 - inset + out)], r, r * 0.8, 6));


const cyl = (cx, cz, r, y0, y1, n = 14) => lathe([[0, y0], [r, y0], [r, y1], [0, y1]], cx, cz, n);
const ball = (cx, cy, cz, r, n = 10, sy = 1) => {
  const prof = [];
  for (let i = 0; i <= 6; i++) {
    const a = -Math.PI / 2 + (i / 6) * Math.PI;
    prof.push([Math.max(1e-4, Math.cos(a) * r), cy + Math.sin(a) * r * sy]);
  }
  prof[0][0] = 0;
  prof[6][0] = 0;
  return lathe(prof, cx, cz, n);
};
// a disc standing in the x-y plane, looking to +z (a washing machine's door, a mirror)
const discZ = (prof, cx, cy, cz, n = 24) => lathe(prof, 0, 0, n).map(([a, y, b]) => [cx + a, cy + b, cz + y]);
// a tap: a pillar, a spout reaching forward over the basin, a lever; black by default
function tap(px, y, pz, reach = 0.16, tall = 0.26, col = lin([0.06, 0.06, 0.065])) {
  const t = [
    ...cyl(px, pz, 0.022, y, y + 0.04, 10),
    ...tube([px, y, pz], [px, y + tall, pz], 0.014),
    ...tube([px, y + tall, pz], [px, y + tall + 0.03, pz + reach * 0.35], 0.013),
    ...tube([px, y + tall + 0.03, pz + reach * 0.35], [px, y + tall - 0.01, pz + reach], 0.012),
    ...tube([px, y + tall * 0.55, pz - 0.005], [px + 0.06, y + tall * 0.62, pz - 0.01], 0.008),
  ];
  return { tris: t, col };
}
// little things to dress a shelf, a sill or a table: vases, candles, bowls, books, a figure – the same every time
const DECO = [lin([0.86, 0.84, 0.8]), lin([0.2, 0.2, 0.21]), lin([0.55, 0.62, 0.55]), lin([0.72, 0.6, 0.45]), lin([0.62, 0.42, 0.36]), lin([0.4, 0.5, 0.58]), lin([0.83, 0.78, 0.64])];
function deco(x0, x1, y, z0, z1, seed = 1, kind = "mix") {
  const out = [];
  let r = seed * 9301 + 49297;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const zc = (z0 + z1) / 2, dz = Math.max(0.02, (z1 - z0) / 2 - 0.04);
  for (let px = x0 + 0.05 + rnd() * 0.05; px < x1 - 0.05; px += 0.09 + rnd() * 0.12) {
    const t = kind === "books" ? 4 : Math.floor(rnd() * 6), c = DECO[Math.floor(rnd() * DECO.length)], pz = zc + (rnd() - 0.5) * dz;
    if (t === 0) out.push({ tris: lathe([[0, y], [0.04, y], [0.055, y + 0.08], [0.025, y + 0.16], [0.03, y + 0.2], [0, y + 0.2]], px, pz, 12), col: c });
    else if (t === 1) out.push({ tris: cyl(px, pz, 0.03, y, y + 0.07, 12), col: WHITE }, { tris: cyl(px, pz, 0.008, y + 0.07, y + 0.18, 6), col: lin([0.93, 0.9, 0.82]) });
    else if (t === 2) out.push({ tris: lathe([[0, y], [0.05, y], [0.09, y + 0.06], [0.085, y + 0.065], [0, y + 0.02]], px + 0.03, pz, 16), col: c }), (px += 0.06);
    else if (t === 3) out.push({ tris: lathe([[0, y], [0.035, y], [0.04, y + 0.12], [0.02, y + 0.13], [0.03, y + 0.24], [0, y + 0.24]], px, pz, 12), col: c }, { tris: tube([px, y + 0.24, pz], [px + 0.03, y + 0.42, pz], 0.004, 0.003, 4), col: lin([0.45, 0.36, 0.25]) });
    else if (t === 4) {
      const n = 3 + Math.floor(rnd() * 5);
      for (let i = 0; i < n; i++) out.push({ tris: box(px + i * 0.03, y, z0 + 0.03, px + i * 0.03 + 0.026, y + 0.16 + rnd() * 0.08, z1 - 0.03, 0.002), col: DECO[Math.floor(rnd() * DECO.length)].map((v) => v * 0.8) });
      px += n * 0.03;
    } else out.push({ tris: [...ball(px, y + 0.05, pz, 0.04, 8), ...ball(px, y + 0.11, pz, 0.028, 8)], col: c });
  }
  return out;
}

/* ------------------------------------------------------------------ the pieces */
function piece(x) {
  const w = x.w, d = x.d, k = x.fk || "", c = hex(x.col);
  const P = [];
  if (k === "own") {
    // the family's own model (0.42), stretched to its size; a plain box until it is read
    const m = ownOf(x.own), H = x.h || 0.7;
    if (!m) return [{ tris: box(-w / 2, 0, -d / 2, w / 2, H, d / 2, 0.02), col: GREY }];
    return m.parts.map((p) => ({ tris: p.tris.map(([a, y, b]) => [a * w, y * H, b * d]), col: c || p.col }));
  }
  const add = (tris, col, glow = false) => P.push({ tris, col, glow });
  const W2 = w / 2, D2 = d / 2;
  const sofa = (arms = true, back = true) => {
    const col = c || FABRIC, ar = Math.min(0.18, w * 0.12), bk = Math.min(0.22, d * 0.25);
    add(box(-W2, 0.06, -D2, W2, 0.42, D2, 0.03), col);
    if (back) add(box(-W2, 0.42, -D2, W2, x.h || 0.82, -D2 + bk, 0.05), col.map((v) => v * 1.08));
    if (arms) {
      add(box(-W2, 0.42, -D2, -W2 + ar, 0.62, D2, 0.04), col);
      add(box(W2 - ar, 0.42, -D2, W2, 0.62, D2, 0.04), col);
    }
    const n = Math.max(1, Math.round((w - 2 * ar) / 0.75)), sw = (w - 2 * (arms ? ar : 0)) / n;
    for (let i = 0; i < n; i++) add(box(-W2 + (arms ? ar : 0) + i * sw + 0.01, 0.42, -D2 + bk + 0.01, -W2 + (arms ? ar : 0) + (i + 1) * sw - 0.01, 0.52, D2 - 0.02, 0.05), col.map((v) => v * 1.15));
    add(legs4(w, d, 0.07, 0.018, 0.08), BLACK);
  };
  const cabinet = (h, col, legs = 0.08, doors = true) => {
    add(box(-W2, legs, -D2, W2, h, D2, 0.01), col);
    if (legs) add(legs4(w, d, legs, 0.015, 0.05), BLACK);
    if (doors) {
      const n = Math.max(1, Math.round(w / 0.55));
      for (let i = 1; i < n; i++) add(box(-W2 + (w * i) / n - 0.003, legs + 0.03, D2, -W2 + (w * i) / n + 0.003, h - 0.03, D2 + 0.004, 0), col.map((v) => v * 0.6));
    }
  };
  const table = (h, round = false) => {
    const col = c || OAK;
    if (round) {
      add(lathe([[0, h - 0.035], [W2, h - 0.035], [W2, h], [0, h]], 0, 0, 28), col);
      add(tube([0, h - 0.04, 0], [0, 0.02, 0], 0.035), BLACK);
      add(lathe([[0, 0], [Math.min(0.25, W2 * 0.6), 0], [Math.min(0.25, W2 * 0.6), 0.02], [0, 0.02]], 0, 0, 20), BLACK);
    } else {
      add(box(-W2, h - 0.035, -D2, W2, h, D2, 0.006), col);
      add(legs4(w, d, h - 0.035, 0.018, 0.05), c ? col.map((v) => v * 0.7) : BLACK);
    }
  };
  switch (k) {
    case "sofa": case "corner": case "chaise": case "usofa":
      sofa();
      if (k !== "sofa") add(box(-W2 + 0.05, 0.42, -D2 + 0.25, -W2 + 0.9, 0.52, D2 - 0.02, 0.05), (c || FABRIC).map((v) => v * 1.15));
      break;
    case "arm": sofa(true, true); break;
    case "pouf": add(lathe([[0, 0], [W2, 0], [W2, 0.4], [W2 * 0.9, 0.42], [0, 0.42]], 0, 0, 20), c || FABRIC); break;
    case "beanbag": add(lathe([[0, 0], [W2, 0.05], [W2, 0.3], [W2 * 0.6, 0.55], [0, 0.6]], 0, 0, 20), c || lin([0.75, 0.4, 0.55])); break;
    case "chair": {
      const col = c || BLACK, sh = 0.45;
      add(box(-0.22, sh - 0.025, -0.2, 0.22, sh, 0.22, 0.02), col);
      add(box(-0.2, sh + 0.02, -0.24, 0.2, 0.84, -0.21, 0.012), col);
      for (const sx of [-1, 1]) {
        add(tube([sx * 0.18, sh - 0.02, 0.18], [sx * 0.2, 0, 0.21], 0.016, 0.011, 6), col);
        add(tube([sx * 0.18, sh - 0.02, -0.17], [sx * 0.2, 0, -0.21], 0.016, 0.011, 6), col);
        add(tube([sx * 0.18, sh, -0.2], [sx * 0.19, 0.84, -0.225], 0.012, 0.011, 6), col);
      }
      break;
    }
    case "stool": add(lathe([[0, 0.72], [0.19, 0.72], [0.19, 0.76], [0, 0.76]], 0, 0, 18), c || OAK); add(legs4(0.3, 0.3, 0.72, 0.014, 0.0, 0.04), BLACK); break;
    case "ochair": {
      const col = c || lin([0.2, 0.21, 0.24]);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        add(tube([0, 0.08, 0], [Math.cos(a) * 0.3, 0.04, Math.sin(a) * 0.3], 0.018), BLACK);
      }
      add(tube([0, 0.08, 0], [0, 0.45, 0], 0.025), STEEL);
      add(box(-0.24, 0.45, -0.22, 0.24, 0.52, 0.24, 0.03), col);
      add(box(-0.22, 0.55, -0.27, 0.22, 1.0, -0.22, 0.04), col);
      break;
    }
    case "table": case "desk": case "standd": case "vanity": case "work": table(x.h || 0.75); break;
    case "coffee": table(x.h || 0.42); break;
    case "tround": table(x.h || 0.75, true); break;
    case "sidet": table(x.h || 0.52, true); break;
    case "bed2": case "bed1": case "crib": case "bunk": {
      const col = c || OAK;
      add(box(-W2, 0, -D2, W2, 0.3, D2, 0.02), col);
      add(box(-W2 + 0.03, 0.3, -D2 + 0.03, W2 - 0.03, 0.52, D2 - 0.03, 0.04), LINEN);
      add(box(-W2 + 0.02, 0.46, -D2 + 0.5, W2 - 0.02, 0.58, D2 - 0.02, 0.05), lin([0.62, 0.66, 0.74]));
      const n = w > 1.2 ? 2 : 1;
      for (let i = 0; i < n; i++) add(box(-W2 + 0.08 + (i * (w - 0.16)) / n, 0.52, -D2 + 0.06, -W2 + 0.08 + ((i + 1) * (w - 0.16)) / n - 0.06, 0.66, -D2 + 0.45, 0.06), WHITE);
      add(box(-W2, 0, -D2 - 0.06, W2, 1.0, -D2, 0.02), col);
      if (k === "bunk") add(box(-W2, 1.0, -D2, W2, 1.2, D2, 0.02), col), add(box(-W2 + 0.03, 1.2, -D2 + 0.03, W2 - 0.03, 1.32, D2 - 0.03, 0.04), LINEN);
      break;
    }
    case "rug": add(box(-W2, 0, -D2, W2, 0.012, D2, 0), c || lin([0.72, 0.69, 0.64])); break;
    case "plant": {
      add(lathe([[0, 0], [w * 0.24, 0], [w * 0.32, 0.3], [w * 0.3, 0.3], [0, 0.27]], 0, 0, 16), lin([0.85, 0.83, 0.79]));
      const L = [];
      for (let i = 0; i < 14; i++) {
        const a = i * 2.399, len = 0.35 + (i % 4) * 0.08, up = 0.6 + (i % 5) * 0.12;
        L.push(...tube([0, 0.28, 0], [Math.cos(a) * len, 0.28 + up, Math.sin(a) * len], 0.06, 0.01, 4));
      }
      add(L, GREEN);
      break;
    }
    case "shelf": case "gshelf": case "rack": case "wshelf": case "shoes": {
      const h = x.h || (k === "wshelf" ? 0.35 : k === "shoes" ? 0.9 : 1.8), y0 = k === "wshelf" ? 1.25 : 0, col = c || (k === "gshelf" || k === "rack" ? STEEL : OAK);
      for (const sx of [-1, 1]) add(box(sx * W2 - (sx > 0 ? 0.025 : 0), y0, -D2, sx * W2 + (sx < 0 ? 0.025 : 0), y0 + h, D2, 0.004), col);
      const n = Math.max(2, Math.round(h / 0.36));
      for (let i = 0; i <= n; i++) add(box(-W2, y0 + (h * i) / n, -D2, W2, y0 + (h * i) / n + 0.022, D2, 0.003), col);
      break;
    }
    case "tub": case "tubo": add(lathe([[0, 0], [0.9, 0.02], [1, 0.5], [0.94, 0.55], [0.86, 0.12], [0, 0.1]], 0, 0, 26, 1).map(([a, y, b]) => [a * W2, y, b * D2]), WHITE); break;
    case "toilet": add(box(-0.18, 0, -D2, 0.18, 0.42, -D2 + 0.2, 0.05), WHITE); add(lathe([[0, 0.25], [0.19, 0.25], [0.2, 0.42], [0, 0.42]], 0, D2 * 0.2, 18), WHITE); break;
    case "sink": add(box(-W2, 0.8, -D2, W2, 0.86, D2, 0.02), WHITE); add(tube([0, 0.8, -D2 + 0.08], [0, 0, -D2 + 0.08], 0.03), STEEL); break;
    case "shower": add(box(-W2, 0, -D2, W2, 0.04, D2, 0.01), WHITE); add(tube([W2 - 0.08, 0.04, -D2 + 0.05], [W2 - 0.08, 2.0, -D2 + 0.05], 0.014), STEEL); break;
    case "fridgec": case "tall": case "ovenc": case "clean": case "wardrobe": case "tower": cabinet(x.h || 2.0, c || WHITE, 0.0); break;
    case "base": case "sinkc": case "hobc": case "dishc": case "counter": case "island": case "usink": case "wm": case "td": cabinet(x.h || 0.9, c || WHITE, 0.0); add(box(-W2, (x.h || 0.9) - 0.03, -D2, W2, x.h || 0.9, D2 + 0.02, 0.004), lin([0.3, 0.3, 0.32])); break;
    case "sideboard": case "highb": case "tvbench": case "dresser": case "nightstand": case "cabinet": case "vanityb": case "toybox": case "playk":
      cabinet(x.h || 0.8, c || (k === "tvbench" || k === "sideboard" ? OAK : WHITE), 0.08); break;
    case "bench": case "bbench": add(box(-W2, 0.4, -D2, W2, 0.45, D2, 0.01), c || OAK); add(legs4(w, d, 0.4, 0.016, 0.06), BLACK); break;
    case "piano": cabinet(1.2, BLACK, 0.0, false); break;
    case "stove": add(box(-W2, 0, -D2, W2, 1.0, D2, 0.03), BLACK); break;
    // ---- Hverdagsro's library (0.39): plants, pictures, TVs, speakers, white goods, cabinet modules, kitchens
    case "plants": case "cactus": {
      add(lathe([[0, 0], [w * 0.36, 0], [w * 0.42, 0.18], [0, 0.17]], 0, 0, 14), c || lin([0.82, 0.55, 0.4]));
      if (k === "cactus") add(lathe([[0, 0.17], [w * 0.2, 0.2], [w * 0.22, 0.45], [w * 0.1, 0.55], [0, 0.56]], 0, 0, 10), GREEN);
      else for (let i = 0; i < 9; i++) add(tube([0, 0.17, 0], [Math.cos(i * 2.4) * w * 0.4, 0.3 + (i % 3) * 0.05, Math.sin(i * 2.4) * w * 0.4], 0.035, 0.008, 4), GREEN);
      break;
    }
    case "monstera": case "palm": case "ficus": case "olive": {
      const pot = c || (k === "olive" ? lin([0.6, 0.55, 0.5]) : lin([0.85, 0.83, 0.79])), H = x.h || (k === "monstera" ? 1.1 : 1.7);
      add(lathe([[0, 0], [w * 0.22, 0], [w * 0.27, 0.36], [0, 0.34]], 0, 0, 16), pot);
      if (k === "ficus" || k === "olive") {
        add(tube([0, 0.34, 0], [0, H * 0.55, 0], 0.025), lin([0.35, 0.26, 0.18]));
        const L = [];
        for (let i = 0; i < 26; i++) {
          const a = i * 2.399, r = w * (0.1 + 0.32 * ((i * 7) % 10) / 10), y = H * (0.5 + 0.48 * ((i * 3) % 10) / 10);
          L.push(...box(Math.cos(a) * r - 0.07, y, Math.sin(a) * r - 0.07, Math.cos(a) * r + 0.07, y + (k === "olive" ? 0.03 : 0.05), Math.sin(a) * r + 0.07, 0.01));
        }
        add(L, k === "olive" ? lin([0.45, 0.52, 0.38]) : lin([0.16, 0.33, 0.16]));
      } else {
        const L = [];
        for (let i = 0; i < (k === "palm" ? 10 : 9); i++) {
          const a = i * 2.399, len = w * (0.35 + (i % 3) * 0.08), up = H * (0.45 + (i % 4) * 0.13);
          L.push(...tube([0, 0.34, 0], [Math.cos(a) * len, up, Math.sin(a) * len], 0.012, 0.008, 4));
          L.push(...lathe([[0, 0], [k === "palm" ? 0.05 : 0.14, 0.02], [0, 0.04]], 0, 0, 8).map(([p, q, r]) => [Math.cos(a) * len + p, up + q - 0.02, Math.sin(a) * len + r]));
        }
        add(L, k === "palm" ? lin([0.3, 0.48, 0.22]) : GREEN);
      }
      break;
    }
    case "hang": {
      add(lathe([[0, 0], [w * 0.3, 0], [w * 0.36, 0.16], [0, 0.15]], 0, 0, 14), c || WHITE);
      for (let i = 0; i < 8; i++) add(tube([Math.cos(i * 0.8) * w * 0.3, 0.12, Math.sin(i * 0.8) * w * 0.3], [Math.cos(i * 0.8) * w * 0.45, -0.35 - (i % 3) * 0.12, Math.sin(i * 0.8) * w * 0.45], 0.02, 0.006, 4), GREEN);
      break;
    }
    case "pic": case "canvas": case "mirror": {
      // on the wall: back at −z, w × h, the frame's colour from col (sort, eg, hvid)
      const H = x.h || 0.7, fr = k === "canvas" ? 0 : 0.025, depth = k === "canvas" ? 0.035 : 0.025;
      if (k === "mirror" && x.round) {
        add(lathe([[0, 0], [W2, 0], [W2, depth], [0, depth]], 0, 0, 32).map(([a, y, b]) => [a, b + W2, y - D2]), c || BLACK);
        add(lathe([[0, 0], [W2 - 0.02, 0]], 0, 0, 32).map(([a, y, b]) => [a, b + W2, depth + 0.002 - D2]), lin([0.72, 0.78, 0.82]));
        break;
      }
      add(box(-W2, 0, -D2, W2, H, -D2 + depth, 0.003), c || (k === "canvas" ? lin([0.85, 0.82, 0.76]) : BLACK));
      const art = k === "mirror" ? lin([0.72, 0.78, 0.82]) : hex(x.art) || lin([0.62, 0.5, 0.4]);
      if (fr) add(box(-W2 + fr, fr, -D2 + depth, W2 - fr, H - fr, -D2 + depth + 0.002, 0), k === "mirror" ? art : WHITE);
      if (k !== "mirror") add(box(-W2 + fr + 0.05, fr + 0.05, -D2 + depth + 0.002, W2 - fr - 0.05, H - fr - 0.05, -D2 + depth + 0.004, 0), art);
      break;
    }
    case "tvw": case "tvf": {
      // the size is the TV's width; on the wall (back at −z) or on its foot
      const H = w * 0.575, y0 = k === "tvf" ? 0.1 : 0, back = k === "tvf" ? -0.03 : -D2;
      add(box(-W2, y0, back, W2, y0 + H, back + 0.035, 0.006), lin([0.04, 0.04, 0.05]));
      add(box(-W2 + 0.012, y0 + 0.012, back + 0.035, W2 - 0.012, y0 + H - 0.012, back + 0.037, 0), lin([0.09, 0.1, 0.13]));
      if (k === "tvf") add(box(-Math.min(0.3, W2 * 0.5), 0, -0.12, Math.min(0.3, W2 * 0.5), 0.02, 0.12, 0.004), lin([0.08, 0.08, 0.09])), add(box(-0.03, 0.02, -0.04, 0.03, 0.12, -0.01, 0.004), lin([0.08, 0.08, 0.09]));
      break;
    }
    case "spk": case "spkl": case "spkf": case "spkw": {
      const H = x.h || (k === "spkf" ? 1.0 : k === "spkl" ? 0.3 : 0.18), col = c || BLACK;
      add(box(-W2, 0, -D2, W2, H, D2, Math.min(W2, D2) * 0.5), col);
      add(box(-W2 + 0.01, H * 0.1, D2, W2 - 0.01, H * 0.92, D2 + 0.003, 0.01), col.map((v) => v * 0.7));
      break;
    }
    case "bar": add(box(-W2, 0, -D2, W2, x.h || 0.07, D2, 0.03), c || BLACK); break;
    case "sub": add(box(-W2, 0, -D2, W2, x.h || 0.38, D2, 0.03), c || BLACK); add(lathe([[0, 0], [W2 * 0.6, 0]], 0, 0, 20).map(([a, y, b]) => [a, b + (x.h || 0.38) / 2, D2 + 0.003]), lin([0.06, 0.06, 0.06])); break;
    case "spkc": add(lathe([[0, 0], [W2, 0], [W2 * 0.95, -0.01], [0, -0.012]], 0, 0, 22), c || WHITE); break;
    case "fridge": case "freezer": case "frfr": {
      const H = x.h || 1.85, col = c || lin([0.82, 0.83, 0.84]);
      add(box(-W2, 0, -D2, W2, H, D2, 0.01), col);
      const split = k === "frfr" ? H * 0.38 : null;
      if (split) add(box(-W2 + 0.01, split - 0.004, D2, W2 - 0.01, split + 0.004, D2 + 0.004, 0), col.map((v) => v * 0.55));
      add(box(W2 - 0.07, H * 0.45, D2, W2 - 0.05, H * 0.75, D2 + 0.03, 0.005), STEEL);
      break;
    }
    case "oven": case "micro": {
      const H = x.h || (k === "oven" ? 0.6 : 0.4), y0 = x.y == null ? 0 : 0;
      add(box(-W2, y0, -D2, W2, y0 + H, D2, 0.006), lin([0.08, 0.08, 0.09]));
      add(box(-W2 + 0.04, y0 + 0.06, D2, W2 - 0.04, y0 + H - 0.12, D2 + 0.003, 0), lin([0.03, 0.03, 0.04]));
      add(box(-W2 + 0.05, y0 + H - 0.09, D2, W2 - 0.05, y0 + H - 0.07, D2 + 0.03, 0.004), STEEL);
      break;
    }
    case "dish": cabinet(x.h || 0.88, c || WHITE, 0.0, false); add(box(-W2 + 0.05, 0.78, D2, W2 - 0.05, 0.8, D2 + 0.02, 0.003), STEEL); break;
    case "washer": case "dryer": {
      // a front loader: a round door (a chrome ring, dark glass, the drum's paddles), a panel with a display and a
      // knob, the soap drawer (washer) or the filter (dryer); x.spin: the drum turns while it runs (drawn by the view)
      const H = x.h || 0.85, col = c || WHITE, cy0 = H * 0.45, R = Math.min(w, H) * 0.31;
      add(box(-W2, 0, -D2, W2, H, D2, 0.02), col);
      add(box(-W2 + 0.01, H - 0.13, D2, W2 - 0.01, H - 0.01, D2 + 0.006, 0.004), col.map((v) => v * 0.94));
      add(box(-W2 + 0.03, H - 0.11, D2 + 0.006, -W2 + 0.2, H - 0.03, D2 + 0.008, 0.004), col.map((v) => v * 0.86));
      add(box(-0.02, H - 0.1, D2 + 0.006, 0.12, H - 0.05, D2 + 0.009, 0), lin([0.04, 0.05, 0.07]));
      add(discZ([[0, 0], [0.03, 0], [0.03, 0.02], [0, 0.022]], W2 - 0.1, H - 0.07, D2 + 0.006, 14), lin([0.7, 0.71, 0.73]));
      add(discZ([[R * 0.78, 0], [R, 0], [R, 0.03], [R * 0.9, 0.045], [R * 0.78, 0.04]], 0, cy0, D2, 32), lin([0.72, 0.74, 0.76]));
      add(discZ([[0, 0], [R * 0.79, 0]], 0, cy0, D2 + 0.03, 32), lin([0.06, 0.07, 0.09]));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.3;
        add(box(-0.012, -R * 0.62, 0, 0.012, -R * 0.3, 0.004, 0).map(([px, py, pz]) => [px * Math.cos(a) - py * Math.sin(a), cy0 + px * Math.sin(a) + py * Math.cos(a), D2 + 0.031 + pz]), lin([0.22, 0.24, 0.27]));
      }
      add(box(R * 0.75, cy0 - 0.05, D2 + 0.02, R * 0.85, cy0 + 0.05, D2 + 0.045, 0.01), lin([0.6, 0.62, 0.64]));
      if (k === "dryer") add(box(-W2 + 0.04, 0.03, D2, -W2 + 0.2, 0.1, D2 + 0.004, 0.01), col.map((v) => v * 0.85));
      break;
    }
    case "hob": add(box(-W2, 0, -D2, W2, 0.006, D2, 0.002), lin([0.04, 0.04, 0.05])); break;
    case "hood": add(box(-W2, 0, -D2, W2, 0.08, D2, 0.01), c || STEEL); add(box(-0.14, 0.08, -D2, 0.14, x.h || 0.6, -D2 + 0.25, 0.01), c || STEEL); break;
    case "modo": case "modc": case "modd": case "tallc": case "wallc": case "kbase": case "ksink": case "kisland": {
      // cabinet modules: open (shelves and a rail, as in a walk-in), closed (doors), drawers; kitchen bases with a
      // worktop; wall cabinets hang at x.y
      const H = x.h || (k === "wallc" ? 0.7 : k === "kbase" || k === "ksink" || k === "kisland" ? 0.88 : k === "tallc" ? 2.2 : 2.0), col = c || WHITE, plinth = k === "wallc" ? 0 : 0.1;
      if (k === "modo") {
        for (const sx of [-1, 1]) add(box(sx * W2 - (sx > 0 ? 0.018 : 0), 0, -D2, sx * W2 + (sx < 0 ? 0.018 : 0), H, D2, 0.003), col);
        add(box(-W2, H - 0.018, -D2, W2, H, D2, 0.003), col);
        for (const y of [0.05, 0.35, H * 0.42]) add(box(-W2, y, -D2, W2, y + 0.018, D2, 0.003), col);
        add(tube([-W2 + 0.02, H - 0.08, 0], [W2 - 0.02, H - 0.08, 0], 0.01), STEEL);
        // what it holds (x.fill): "hang" clothes on hangers, "shelf" folded piles, "shoes"
        const fill = x.fill || "hang", cl = [lin([0.18, 0.2, 0.25]), lin([0.55, 0.52, 0.48]), lin([0.82, 0.8, 0.76]), lin([0.35, 0.3, 0.28]), lin([0.62, 0.66, 0.72]), lin([0.72, 0.55, 0.5]), lin([0.25, 0.3, 0.26])];
        if (fill === "hang") for (let px = -W2 + 0.05, i = (x.seed || 0); px < W2 - 0.04; px += 0.045 + ((i * 7) % 3) * 0.012, i++) {
          const L = 0.55 + ((i * 5) % 4) * 0.12;
          add(box(px - 0.012, H - 0.12 - L, -D2 + 0.08, px + 0.012, H - 0.1, D2 - 0.06, 0.008), cl[i % cl.length]);
        }
        else if (fill === "shelf") for (const y of [0.05, 0.35, H * 0.42, H * 0.7]) for (let px = -W2 + 0.04, i = 0; px < W2 - 0.2; px += 0.23, i++) for (let q = 0; q < 3 + (i % 2); q++) add(box(px, y + 0.018 + q * 0.045, -D2 + 0.06, px + 0.2, y + 0.018 + (q + 1) * 0.045 - 0.004, D2 - 0.05, 0.01), cl[(i * 3 + q) % cl.length]);
        else if (fill === "shoes") for (const y of [0.05, 0.35]) for (let px = -W2 + 0.05, i = 0; px < W2 - 0.12; px += 0.13, i++) add(box(px, y + 0.018, -D2 + 0.1, px + 0.1, y + 0.1, D2 - 0.04, 0.03), cl[i % cl.length].map((v) => v * 0.7));
        break;
      }
      add(box(-W2, plinth, -D2, W2, H, D2, 0.004), col);
      if (plinth) add(box(-W2 + 0.02, 0, -D2, W2 - 0.02, plinth, D2 - 0.05, 0), lin([0.15, 0.15, 0.16]));
      const nd = k === "modd" ? 4 : 1, doors = Math.max(1, Math.round(w / 0.6));
      for (let i = 1; i < doors; i++) add(box(-W2 + (w * i) / doors - 0.002, plinth + 0.01, D2, -W2 + (w * i) / doors + 0.002, H - 0.01, D2 + 0.003, 0), col.map((v) => v * 0.6));
      for (let i = 1; i < nd; i++) add(box(-W2 + 0.01, plinth + ((H - plinth) * i) / nd - 0.002, D2, W2 - 0.01, plinth + ((H - plinth) * i) / nd + 0.002, D2 + 0.003, 0), col.map((v) => v * 0.6));
      if (k === "modd") for (let i = 0; i < nd; i++) add(box(-0.1, plinth + ((H - plinth) * (i + 1)) / nd - 0.05, D2, 0.1, plinth + ((H - plinth) * (i + 1)) / nd - 0.035, D2 + 0.018, 0.004), lin([0.7, 0.7, 0.72]));
      if (k === "kbase" || k === "ksink" || k === "kisland") {
        add(box(-W2, H, -D2, W2, H + 0.03, D2 + 0.02, 0.003), hex(x.top) || lin([0.18, 0.18, 0.19]));
        // a sink: an undermounted basin (dark, x.basin) and a tap; on an island at x.sink along it
        const sk = k === "ksink" ? 0 : x.sink;
        if (sk != null) {
          const bc = hex(x.basin) || lin([0.05, 0.05, 0.055]), bx = sk, bw = Math.min(0.25, W2 - 0.05);
          add(box(bx - bw, H + 0.03, -0.2, bx + bw, H + 0.0315, 0.18, 0), bc);
          add(box(bx - bw + 0.02, H - 0.17, -0.18, bx + bw - 0.02, H + 0.031, 0.16, 0.02), bc.map((v) => v * 0.6));
          add(cyl(bx + bw - 0.06, 0.12, 0.022, H + 0.0315, H + 0.034, 10), STEEL);
          P.push(tap(bx, H + 0.03, -D2 + 0.07, 0.2, 0.3, hex(x.tap) || lin([0.06, 0.06, 0.065])));
        }
      }
      break;
    }
    case "vitrine": {
      // a glass cabinet: a thin frame, shelves and a few white things on them (no glass drawn, so the shelves show)
      const H = x.h || 1.8, col = c || BLACK, t = 0.022, legs = 0.06, n = Math.max(2, Math.round(w / 0.6));
      for (let i = 0; i <= n; i++) {
        const px = -W2 + (w * i) / n;
        for (const pz of [-D2, D2 - t]) add(box(px - (i === n ? t : 0), 0, pz, px + (i === 0 ? t : i === n ? 0 : t / 2), H, pz + t, 0.002), col);
      }
      add(box(-W2, H - t, -D2, W2, H, D2, 0.002), col);
      add(box(-W2, H * 0.1, -D2, W2, H * 0.1 + 0.015, D2, 0.002), col);
      add(box(-W2 + t, legs, -D2, W2 - t, H - t, -D2 + 0.008, 0), col.map((v) => v * 1.3));
      // plates on edge, stacks of bowls, glasses, jugs and a few coloured things, different on each shelf
      const shelves = 4, wh = [WHITE, lin([0.88, 0.86, 0.8]), lin([0.8, 0.82, 0.84])], glassC = lin([0.62, 0.68, 0.7]);
      for (let i = 1; i < shelves; i++) {
        const y = H * 0.1 + ((H * 0.9 - t) * i) / shelves + 0.012;
        add(box(-W2 + t, y - 0.012, -D2 + t, W2 - t, y, D2 - t, 0.002), col);
        let px = -W2 + t + 0.06;
        for (let j = 0; px < W2 - 0.08; j++) {
          const kind = (i * 3 + j * 5) % 6, cc = wh[(i + j) % 3];
          if (kind === 0) for (let q = 0; q < 4; q++) add(discZ([[0, 0], [0.11, 0], [0.11, 0.012], [0, 0.012]], px + 0.11, y + 0.11, -D2 + t + 0.01 + q * 0.016, 18), cc), q === 3 && (px += 0.22);
          else if (kind === 1) for (let q = 0; q < 3; q++) add(lathe([[0, y + q * 0.035], [0.04, y + q * 0.035], [0.075, y + q * 0.035 + 0.05], [0.072, y + q * 0.035 + 0.052], [0, y + q * 0.035 + 0.02]], px + 0.08, 0.0, 14), cc), (q === 2 && (px += 0.12));
          else if (kind === 2) for (let q = 0; q < 3; q++) add(lathe([[0, y], [0.025, y], [0.03, y + 0.11], [0.027, y + 0.11], [0, y + 0.01]], px + q * 0.065, (q % 2 ? 0.05 : -0.04), 10), glassC), (q === 2 && (px += 0.15));
          else if (kind === 3) add(lathe([[0, y], [0.05, y], [0.06, y + 0.12], [0.035, y + 0.2], [0.045, y + 0.26], [0, y + 0.26]], px + 0.05, 0, 14), [lin([0.35, 0.45, 0.5]), lin([0.7, 0.55, 0.4]), cc][(i + j) % 3]), (px += 0.07);
          else if (kind === 4) add(lathe([[0, y], [0.13, y], [0.13, y + 0.012], [0, y + 0.012]], px + 0.13, 0, 18), cc), add(lathe([[0, y + 0.012], [0.1, y + 0.012], [0.1, y + 0.024], [0, y + 0.024]], px + 0.13, 0, 18), cc), (px += 0.22);
          else add(lathe([[0, y], [0.04, y], [0.045, y + 0.14], [0.05, y + 0.15], [0, y + 0.15]], px + 0.04, 0.03, 12), cc), add(tube([px + 0.085, y + 0.12, 0.03], [px + 0.1, y + 0.05, 0.03], 0.008), cc), (px += 0.09);
          px += 0.03;
        }
      }
      break;
    }
    case "wallunit": {
      // a wall system: rails, shelves, a low cabinet with a ribbed glass front and an open book shelf beside it
      const H = x.h || 2.0, col = c || lin([0.45, 0.24, 0.13]), rails = Math.max(2, Math.round(w / 0.8) + 1);
      for (let i = 0; i < rails; i++) {
        const px = -W2 + 0.03 + ((w - 0.06) * i) / (rails - 1);
        add(box(px - 0.025, Math.max(0.12, (x.ctop || 0.68) - 0.45), -D2, px + 0.025, H, -D2 + 0.025, 0.003), col);
      }
      const ct = x.ctop || 0.68, cb = Math.max(0.12, ct - 0.42);
      const shelves = [[H - 0.02, -W2, W2], [H - 0.55, -W2, 0], [H - 0.65, 0.05, W2], [H - 1.1, -W2, W2], [ct - 0.06, -W2, -0.02]];
      for (const [y, a, b] of shelves) add(box(a, y - 0.022, -D2, b, y, D2, 0.003), col);
      add(box(0.02, cb, -D2, W2, ct, D2, 0.006), col);
      for (let gx = 0.06; gx < W2 - 0.05; gx += 0.018) add(box(gx, cb + 0.04, D2, gx + 0.012, ct - 0.04, D2 + 0.006, 0.003), lin([0.68, 0.7, 0.7]));
      P.push(...deco(-W2 + 0.03, -0.04, H - 0.55, -D2, D2, 2), ...deco(0.07, W2 - 0.03, H - 0.65, -D2, D2, 4), ...deco(-W2 + 0.03, W2 - 0.03, H - 1.1, -D2, D2, 6), ...deco(-W2 + 0.03, W2 - 0.03, H - 0.02, -D2, D2, 8));
      add(box(-W2, cb, -D2, -0.02, cb + 0.02, D2, 0.003), col);
      P.push(...deco(-W2 + 0.02, -0.04, cb + 0.02, -D2, D2, 1, "books"));
      break;
    }
    case "bedh": {
      // a box-spring bed with a tall upholstered headboard
      const col = c || lin([0.33, 0.35, 0.38]), H = x.h || 1.25;
      add(box(-W2, 0.12, -D2, W2, 0.5, D2, 0.03), col);
      add(legs4(w, d, 0.12, 0.022, 0.08), BLACK);
      add(box(-W2 + 0.02, 0.5, -D2 + 0.02, W2 - 0.02, 0.62, D2 - 0.02, 0.04), lin([0.58, 0.56, 0.55]));
      add(box(-W2 + 0.02, 0.58, -D2 + 0.6, W2 - 0.02, 0.68, D2 - 0.02, 0.05), lin([0.72, 0.68, 0.64]));
      for (const sx of [-1, 1]) add(box(sx > 0 ? 0.06 : -W2 + 0.12, 0.62, -D2 + 0.12, sx > 0 ? W2 - 0.12 : -0.06, 0.74, -D2 + 0.48, 0.06), lin([0.82, 0.8, 0.78]));
      add(box(-W2 - 0.04, 0.12, -D2 - 0.12, W2 + 0.04, H, -D2, 0.03), col);
      for (let i = 1; i < Math.round(w / 0.22); i++) add(box(-W2 + i * 0.22 - 0.004, 0.55, -D2, -W2 + i * 0.22 + 0.004, H - 0.04, -D2 + 0.004, 0), col.map((v) => v * 0.7));
      break;
    }
    case "nsw": add(box(-W2, 0, -D2, W2, x.h || 0.28, D2, 0.01), c || BLACK); break;
    case "pad": add(box(-W2, 0, -D2, W2, x.h || 0.12, D2, 0.04), c || lin([0.3, 0.31, 0.33])); break;
    case "winec": {
      // a wine cooler: a dark frame, the glass front (not drawn) and the bottles lying inside, necks to the back
      const H = x.h || 0.88;
      // a hollow body (back, sides, bottom, top), lit a little inside
      add(box(-W2, 0, -D2, W2, H, -D2 + 0.02, 0.002), lin([0.2, 0.17, 0.14]));
      for (const sx of [-1, 1]) add(box(sx < 0 ? -W2 : W2 - 0.02, 0, -D2, sx < 0 ? -W2 + 0.02 : W2, H, D2 - 0.02, 0.002), c || BLACK);
      add(box(-W2, 0, -D2, W2, 0.08, D2 - 0.02, 0.002), c || BLACK);
      add(box(-W2, H - 0.03, -D2, W2, H, D2 + 0.02, 0.004), lin([0.12, 0.12, 0.13]));
      for (const sx of [-1, 1]) add(box(sx * W2 - (sx > 0 ? 0.03 : 0), 0, D2 - 0.03, sx * W2 + (sx < 0 ? 0.03 : 0), H, D2, 0.002), c || BLACK);
      add(box(-W2, 0, D2 - 0.03, W2, 0.08, D2, 0.002), c || BLACK), add(box(-W2, H - 0.06, D2 - 0.03, W2, H, D2, 0.002), c || BLACK);
      const bc = [lin([0.08, 0.16, 0.08]), lin([0.2, 0.06, 0.05]), lin([0.1, 0.1, 0.08]), lin([0.55, 0.5, 0.3])];
      const rows = Math.max(3, Math.round((H - 0.16) / 0.09)), per = Math.max(2, Math.round((w - 0.08) / 0.085));
      for (let r = 0; r < rows; r++) for (let q = 0; q < per; q++) {
        const px = -W2 + 0.05 + ((w - 0.1) * (q + 0.5)) / per, py = 0.12 + r * ((H - 0.2) / rows) + 0.035;
        add(tube([px, py, D2 - 0.07], [px, py, -D2 + 0.12], 0.034, 0.034, 8), bc[(r + q) % 4]);
        add(tube([px, py, -D2 + 0.12], [px, py, -D2 + 0.04], 0.014, 0.012, 6), bc[(r + q) % 4]);
        add(box(-W2 + 0.03, py - 0.04, -D2 + 0.03, W2 - 0.03, py - 0.035, D2 - 0.06, 0), lin([0.45, 0.32, 0.2]));
      }
      break;
    }
    case "locker": {
      // open lockers with a shelf on top, hooks and a bench in front
      const H = x.h || 1.8, col = c || lin([0.36, 0.42, 0.37]), n = Math.max(1, Math.round(w / 0.4));
      for (let i = 0; i <= n; i++) add(box(-W2 + (w * i) / n - 0.012, 0, -D2, -W2 + (w * i) / n + 0.012, H, D2, 0.003), col);
      for (const y of [H - 0.25, H - 0.02, H - 0.65]) add(box(-W2, y - 0.02, -D2, W2, y, D2, 0.003), col);
      add(box(-W2, 0.38, D2 - 0.02, W2, 0.42, D2 + 0.32, 0.004), col);
      add(box(-W2, 0, D2 + 0.28, W2, 0.4, D2 + 0.32, 0.004), col);
      break;
    }
    case "toyshelf": {
      // low open cubbies with bins
      const H = x.h || 0.9, col = c || lin([0.2, 0.21, 0.24]), n = Math.max(1, Math.round(w / 0.45)), rows = Math.max(1, Math.round(H / 0.3));
      add(box(-W2, 0, -D2, W2, H, -D2 + 0.015, 0), col);
      for (let i = 0; i <= n; i++) add(box(-W2 + (w * i) / n - 0.01, 0, -D2, -W2 + (w * i) / n + 0.01, H, D2, 0.002), col);
      for (let j = 0; j <= rows; j++) add(box(-W2, (H * j) / rows - (j === rows ? 0.02 : 0), -D2, W2, (H * j) / rows + (j === 0 ? 0.02 : 0), D2, 0.002), col);
      const bins = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) if ((i + j) % 2 === 0) bins.push(...box(-W2 + (w * i) / n + 0.03, (H * j) / rows + 0.03, -D2 + 0.05, -W2 + (w * (i + 1)) / n - 0.03, (H * (j + 1)) / rows - 0.06, D2 - 0.01, 0.01));
      add(bins, lin([0.62, 0.64, 0.66]));
      break;
    }
    case "vanityw": {
      // a wall-hung vanity: a slatted front, a white top with a basin and a tap
      const y0 = x.y == null ? 0.35 : 0, H = x.h || 0.5, col = c || lin([0.07, 0.07, 0.08]);
      add(box(-W2, y0, -D2, W2, y0 + H, D2 - 0.02, 0.005), col);
      for (let i = 0; i < Math.round(H / 0.06); i++) add(box(-W2, y0 + i * 0.06 + 0.005, D2 - 0.02, W2, y0 + i * 0.06 + 0.045, D2, 0.008), col.map((v) => v * 1.4));
      add(box(-W2 - 0.01, y0 + H, -D2, W2 + 0.01, y0 + H + 0.04, D2 + 0.01, 0.006), WHITE);
      // the basin: a hollow in the white top, a drain, and a tall black tap behind it
      const bw = Math.min(0.24, W2 - 0.08), bx = x.basin || 0;
      add(box(bx - bw, y0 + H + 0.0405, -D2 + 0.12, bx + bw, y0 + H + 0.0415, D2 - 0.07, 0), lin([0.78, 0.78, 0.77]));
      add(box(bx - bw + 0.03, y0 + H + 0.0415, -D2 + 0.15, bx + bw - 0.03, y0 + H + 0.0425, D2 - 0.1, 0.01), lin([0.7, 0.7, 0.69]));
      add(cyl(bx, (D2 - 0.07 - D2 + 0.12) / 2 - 0.0, 0.02, y0 + H + 0.0425, y0 + H + 0.044, 10), lin([0.25, 0.25, 0.26]));
      P.push(tap(bx, y0 + H + 0.04, -D2 + 0.05, 0.14, 0.2));
      break;
    }
    // ---- 0.39, from a family's own rooms: shelves with things, cabinets with doors, wet rooms, children's rooms, a garage
    case "montana": {
      // a box shelf standing up, n rooms over each other; books in the lowest, a few things in the top
      const H = x.h || 0.76, col = c || WHITE, t = 0.018, n = x.rooms || 2;
      add(box(-W2, 0, -D2, W2, H, -D2 + t, 0.002), col);
      for (const sx of [-1, 1]) add(box(sx < 0 ? -W2 : W2 - t, 0, -D2, sx < 0 ? -W2 + t : W2, H, D2, 0.002), col);
      for (let i = 0; i <= n; i++) add(box(-W2, i === n ? H - t : (H * i) / n, -D2, W2, i === n ? H : (H * i) / n + t, D2, 0.002), col);
      P.push(...deco(-W2 + t, W2 - t, t, -D2 + t, D2, 3, "books"));
      if (n > 1) P.push(...deco(-W2 + t, W2 - t, (H * (n - 1)) / n + t, -D2 + t, D2, 7));
      break;
    }
    case "hoodc": {
      // a hood built into the ceiling: a flat panel (x.y is the ceiling), a grille and a light strip
      add(box(-W2, -0.035, -D2, W2, 0, D2, 0.004), c || WHITE);
      for (let i = 1; i < 10; i++) add(box(-W2 + 0.06, -0.037, -D2 + (d * i) / 10 - 0.004, W2 - 0.06, -0.035, -D2 + (d * i) / 10 + 0.004, 0), lin([0.5, 0.5, 0.52]));
      break;
    }
    case "kdoor": {
      // a door in a row of kitchen fronts (to a pantry): a front like the cabinets', a dark gap round it
      const H = x.h || 2.2, col = c || WHITE;
      add(box(-W2, 0, -D2, W2, H, D2, 0.002), lin([0.08, 0.08, 0.09]));
      add(box(-W2 + 0.004, 0.004, D2, W2 - 0.004, H - 0.004, D2 + 0.018, 0.002), col);
      break;
    }
    case "lounge": {
      // a lounge chair: a teak frame with arms, cushions in fabric
      const col = c || lin([0.5, 0.52, 0.54]), wood = hex(x.frame) || lin([0.42, 0.22, 0.11]);
      for (const sx of [-1, 1]) {
        add(tube([sx * (W2 - 0.04), 0, D2 - 0.06], [sx * (W2 - 0.04), 0.6, D2 - 0.1], 0.02), wood);
        add(tube([sx * (W2 - 0.04), 0, -D2 + 0.08], [sx * (W2 - 0.04), 0.55, -D2 + 0.05], 0.02), wood);
        add(box(sx * (W2 - 0.04) - 0.03, 0.58, -D2 + 0.05, sx * (W2 - 0.04) + 0.03, 0.62, D2 - 0.06, 0.012), wood);
        add(tube([sx * (W2 - 0.04), 0.3, -D2 + 0.12], [sx * (W2 - 0.08), 0.95, -D2 + 0.0], 0.018), wood);
      }
      add(box(-W2 + 0.08, 0.3, -D2 + 0.12, W2 - 0.08, 0.42, D2 - 0.08, 0.04), col);
      add(box(-W2 + 0.08, 0.42, -D2 + 0.05, W2 - 0.08, x.h || 1.0, -D2 + 0.18, 0.05), col.map((v) => v * 1.06));
      break;
    }
    case "trolley": {
      // a round trolley table on wheels: a tray on top with things, bottles on the shelf under it
      const r = W2, wood = c || lin([0.42, 0.22, 0.11]), H = x.h || 0.62;
      add(lathe([[0, H - 0.02], [r, H - 0.02], [r, H + 0.03], [r - 0.012, H + 0.03], [r - 0.012, H], [0, H]], 0, 0, 24), wood);
      add(lathe([[0, 0.2], [r * 0.92, 0.2], [r * 0.92, 0.24], [r * 0.9, 0.24], [r * 0.9, 0.22], [0, 0.22]], 0, 0, 24), wood);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        add(tube([Math.cos(a) * r * 0.9, 0.04, Math.sin(a) * r * 0.9], [Math.cos(a) * r * 0.95, H, Math.sin(a) * r * 0.95], 0.012), wood);
        add(ball(Math.cos(a) * r * 0.9, 0.03, Math.sin(a) * r * 0.9, 0.03, 8), BLACK);
      }
      const glass = [lin([0.55, 0.38, 0.2]), lin([0.75, 0.7, 0.62]), lin([0.3, 0.4, 0.32]), lin([0.62, 0.3, 0.2])];
      for (let i = 0; i < 5; i++) {
        const a = i * 1.3, rr = r * 0.5;
        add(lathe([[0, 0.24], [0.045, 0.24], [0.05, 0.36], [0.02, 0.42], [0.012, 0.47], [0, 0.47]], Math.cos(a) * rr, Math.sin(a) * rr, 12), glass[i % 4]);
      }
      P.push(...deco(-r * 0.6, r * 0.6, H + 0.03, -r * 0.4, r * 0.4, 5));
      break;
    }
    case "coffeem": {
      // a low table: a top of black marble (light veins) on a thin black steel frame
      const H = x.h || 0.42, top = c || lin([0.05, 0.05, 0.055]);
      add(box(-W2, H - 0.02, -D2, W2, H, D2, 0.004), top);
      for (let i = 0; i < 5; i++) add(box(-W2 + 0.1 + i * w * 0.17, H + 0.0005, -D2 + 0.05 + (i % 2) * 0.1, -W2 + 0.13 + i * w * 0.17 + 0.25, H + 0.001, -D2 + 0.055 + (i % 2) * 0.1, 0), lin([0.3, 0.3, 0.3]));
      for (const sx of [-1, 1]) {
        add(box(sx * W2 - (sx > 0 ? 0.02 : 0), 0, -D2, sx * W2 + (sx < 0 ? 0.02 : 0), H - 0.02, -D2 + 0.02, 0), BLACK);
        add(box(sx * W2 - (sx > 0 ? 0.02 : 0), 0, D2 - 0.02, sx * W2 + (sx < 0 ? 0.02 : 0), H - 0.02, D2, 0), BLACK);
        add(box(sx * W2 - (sx > 0 ? 0.02 : 0), 0, -D2, sx * W2 + (sx < 0 ? 0.02 : 0), 0.02, D2, 0), BLACK);
        add(box(-W2, H - 0.04, sx * D2 - (sx > 0 ? 0.02 : 0), W2, H - 0.02, sx * D2 + (sx < 0 ? 0.02 : 0), 0), BLACK);
      }
      break;
    }
    case "wardp": case "wardl": {
      // a wardrobe with framed doors (two panels and a knob each); "wardl" turns the corner: x.ret metres of it run
      // forward along the wall at x.side (1: right end, -1: left end)
      const H = x.h || 2.3, col = c || lin([0.38, 0.4, 0.43]), runs = [[-W2, W2, -D2, D2, 0]];
      if (k === "wardl" && x.ret) {
        const sd = x.side || 1, rd = x.rd || d;
        runs.push(sd > 0 ? [W2 - rd, W2, D2, D2 + x.ret, 1] : [-W2, -W2 + rd, D2, D2 + x.ret, -1]);
      }
      for (const [a0, a1, b0, b1, side] of runs) {
        add(box(a0, 0, b0, a1, H, b1, 0.004), col);
        add(box(a0 + 0.02, 0, side ? (side > 0 ? b0 : b0) : b1 - 0.06, a1 - 0.02, 0.08, side ? b1 - 0.02 : b1 - 0.04, 0), col.map((v) => v * 0.55));
        // the doors on the front: along x for the main run, along z (looking sideways) for the return
        const L = side ? b1 - b0 : a1 - a0, n = Math.max(1, Math.round(L / 0.5)), dw = L / n;
        for (let i = 0; i < n; i++) {
          const s0 = (side ? b0 : a0) + i * dw, s1 = s0 + dw;
          const fr = (u0, u1, y0, y1, dd) => (side ? box(side > 0 ? a0 - dd : a1, y0, u0, side > 0 ? a0 : a1 + dd, y1, u1, 0) : box(u0, y0, b1, u1, y1, b1 + dd, 0));
          const dk = col.map((v) => v * 0.82);
          add(fr(s0 + 0.002, s0 + 0.006, 0.1, H - 0.01, 0.004), lin([0.08, 0.08, 0.09]));
          for (const [y0, y1] of [[0.18, 0.62], [0.72, H - 0.1]]) {
            add(fr(s0 + 0.07, s1 - 0.07, y0, y0 + 0.012, 0.012), dk);
            add(fr(s0 + 0.07, s1 - 0.07, y1 - 0.012, y1, 0.012), dk);
            add(fr(s0 + 0.07, s0 + 0.082, y0, y1, 0.012), dk);
            add(fr(s1 - 0.082, s1 - 0.07, y0, y1, 0.012), dk);
          }
          const kx = i % 2 ? s0 + 0.045 : s1 - 0.045;
          add(side ? ball(side > 0 ? a0 - 0.025 : a1 + 0.025, 1.0, kx, 0.017, 8) : ball(kx, 1.0, b1 + 0.025, 0.017, 8), lin([0.15, 0.15, 0.16]));
        }
      }
      break;
    }
    case "hooks": {
      // a row of hooks on the wall (x.y its height), with coats or jackets on it (x.coats)
      add(box(-W2, 0, -D2, W2, 0.03, -D2 + 0.015, 0.003), c || BLACK);
      const n = Math.max(2, Math.round(w / 0.16));
      for (let i = 0; i < n; i++) add(tube([-W2 + 0.06 + ((w - 0.12) * i) / (n - 1), 0.015, -D2 + 0.015], [-W2 + 0.06 + ((w - 0.12) * i) / (n - 1), 0.04, -D2 + 0.07], 0.007), c || BLACK);
      const cols = [lin([0.45, 0.36, 0.28]), lin([0.18, 0.2, 0.25]), lin([0.55, 0.52, 0.48]), lin([0.3, 0.32, 0.3]), lin([0.62, 0.35, 0.4]), lin([0.25, 0.35, 0.5])];
      const L = x.long || 0.95;
      for (let i = 0; i < (x.coats || 0); i++) {
        const px = -W2 + 0.12 + ((w - 0.24) * i) / Math.max(1, (x.coats || 1) - 1), cw = 0.18 + ((i * 7) % 3) * 0.03;
        add(box(px - cw, -L, -D2 + 0.02, px + cw, 0.02, -D2 + 0.16 + (i % 2) * 0.03, 0.05), cols[(i + (x.seed || 0)) % cols.length]);
      }
      break;
    }
    case "dryw": {
      // a drying rack on the wall: a frame and bars, folded down (x.down) or up against the wall
      const col = c || BLACK, down = x.down !== false;
      add(box(-W2, -0.02, -D2, W2, 0.02, -D2 + 0.02, 0.003), col);
      if (down) {
        for (const sx of [-1, 1]) add(box(sx * W2 - (sx > 0 ? 0.015 : 0), -0.02, -D2, sx * W2 + (sx < 0 ? 0.015 : 0), 0.0, D2, 0.002), col), add(tube([sx * (W2 - 0.01), -0.3, -D2 + 0.01], [sx * (W2 - 0.01), -0.01, D2 - 0.1], 0.006), col);
        for (let i = 1; i < 7; i++) add(tube([-W2, -0.01, -D2 + (d * i) / 7], [W2, -0.01, -D2 + (d * i) / 7], 0.005), col);
        if (x.clothes) for (let i = 0; i < 4; i++) add(box(-W2 + 0.1 + i * (w - 0.2) / 4, -0.42 + (i % 2) * 0.1, -D2 + 0.12 + i * 0.08, -W2 + 0.1 + (i + 0.8) * (w - 0.2) / 4, 0.0, -D2 + 0.14 + i * 0.08, 0.004), DECO[(i + 3) % DECO.length]);
      } else {
        for (const sx of [-1, 1]) add(box(sx * W2 - (sx > 0 ? 0.015 : 0), 0, -D2, sx * W2 + (sx < 0 ? 0.015 : 0), d, -D2 + 0.02, 0.002), col);
        add(box(-W2, d - 0.015, -D2, W2, d, -D2 + 0.02, 0.002), col);
      }
      break;
    }
    case "soap": {
      // bottles and a candle in a niche or on a shelf (black and white)
      const cols = [lin([0.05, 0.05, 0.06]), WHITE, lin([0.82, 0.76, 0.66])];
      for (let i = 0, px = -W2 + 0.04; px < W2 - 0.04; i++, px += 0.075) {
        const hb = 0.14 + ((i * 5) % 3) * 0.04;
        add(lathe([[0, 0], [0.028, 0], [0.03, hb - 0.03], [0.012, hb], [0, hb]], px, 0, 10), cols[i % 3]);
        add(cyl(px, 0, 0.006, hb, hb + 0.03, 6), lin([0.1, 0.1, 0.1]));
      }
      break;
    }
    case "tubtap": {
      // a bath's tap on the wall: a mixer and a long spout reaching over the tub (x.y its height)
      const col = c || lin([0.06, 0.06, 0.065]);
      add(box(-0.14, -0.03, -D2, 0.14, 0.03, -D2 + 0.05, 0.02), col);
      for (const sx of [-1, 1]) add(ball(sx * 0.12, 0, -D2 + 0.07, 0.03, 10), col);
      add(tube([0, 0.0, -D2 + 0.04], [0, 0.0, -D2 + 0.22], 0.016), col);
      add(tube([0, 0.0, -D2 + 0.22], [0, -0.06, -D2 + 0.26], 0.014), col);
      break;
    }
    case "sonos": {
      // a small speaker on a bracket high in a corner
      add(box(-0.06, 0, -0.06, 0.06, 0.16, 0.06, 0.03), c || WHITE);
      add(box(-0.02, 0.06, -D2, 0.02, 0.1, -0.06, 0.005), c || WHITE);
      add(box(-0.055, 0.02, 0.058, 0.055, 0.14, 0.062, 0.02), (c || WHITE).map((v) => v * 0.85));
      break;
    }
    case "deco": P.push(...deco(-W2, W2, 0, -D2, D2, x.seed || 1, x.kind || "mix")); break;
    case "pshelf": {
      // shelves on wall rails (a pantry, a utility room): two rails on the wall, brackets, the shelves; x.fill "pantry"
      // puts a few things on them (crates, bottles, tins), not every shelf full
      const H = x.h || 1.2, col = c || WHITE, n = Math.max(1, Math.round(H / 0.36)), sd = x.seed || 1;
      const rx = [-W2 + Math.min(0.12, W2 * 0.3), W2 - Math.min(0.12, W2 * 0.3)];
      for (const r of rx) add(box(r - 0.012, 0, -D2, r + 0.012, H + 0.04, -D2 + 0.012, 0.002), col.map((v) => v * 0.9));
      let rnd = sd * 9301 + 49297;
      const R = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280);
      for (let i = 0; i <= n; i++) {
        const y = (H * i) / n;
        add(box(-W2, y, -D2, W2, y + 0.02, D2, 0.003), col);
        for (const r of rx) add(box(r - 0.006, y - 0.08, -D2, r + 0.006, y, -D2 + d * 0.8, 0.002), col.map((v) => v * 0.85));
        if (x.fill !== "pantry" || (i === n && H > 1.6) || R() < 0.45) continue;
        // a crate or two, a few bottles or tins, room left between them (not every shelf full)
        let px = -W2 + 0.03 + R() * 0.25, groups = 1 + Math.floor(R() * 2);
        while (px < W2 - 0.2 && groups-- > 0) {
          const kind = R();
          if (kind < 0.4) {
            const cw = 0.26 + R() * 0.08;
            if (px + cw > W2 - 0.02) break;
            add(box(px, y + 0.02, -D2 + 0.02, px + cw, y + 0.16, D2 - 0.03, 0.01), [lin([0.86, 0.86, 0.84]), lin([0.78, 0.8, 0.84]), lin([0.9, 0.88, 0.8])][Math.floor(R() * 3)]);
            px += cw + 0.15 + R() * 0.3;
          } else if (kind < 0.75) {
            const m = 2 + Math.floor(R() * 2);
            for (let j = 0; j < m && px < W2 - 0.06; j++, px += 0.085)
              add(lathe([[0, 0], [0.035, 0], [0.036, 0.2], [0.014, 0.27], [0.013, 0.3], [0, 0.3]], px + 0.04, -D2 + d * 0.45, 10).map(([a, b, cc]) => [a, b + y + 0.02, cc]), [lin([0.18, 0.35, 0.2]), lin([0.45, 0.2, 0.12]), lin([0.85, 0.82, 0.7]), lin([0.3, 0.22, 0.12])][Math.floor(R() * 4)]);
            px += 0.15 + R() * 0.3;
          } else {
            const m = 2 + Math.floor(R() * 2);
            for (let j = 0; j < m && px < W2 - 0.06; j++, px += 0.08) add(cyl(px + 0.04, -D2 + d * 0.5, 0.036, y + 0.02, y + 0.13, 12), [lin([0.85, 0.3, 0.25]), lin([0.9, 0.85, 0.75]), lin([0.75, 0.75, 0.78])][Math.floor(R() * 3)]);
            px += 0.15 + R() * 0.3;
          }
        }
      }
      break;
    }
    case "wtop": {
      // a worktop on the wall: a slab at its height on two brackets, open under it
      const H = x.h || 0.9, col = c || WHITE;
      add(box(-W2, H - 0.03, -D2, W2, H, D2, 0.004), col);
      for (const sx of [-1, 1]) add(box(sx * (W2 - 0.08) - 0.012, H - 0.22, -D2, sx * (W2 - 0.08) + 0.012, H - 0.03, -D2 + d * 0.7, 0.002), col.map((v) => v * 0.85));
      break;
    }
    case "airfryer": {
      // an air fryer: a dark box with rounded corners, the drawer with its handle at the front, a display on top
      const H = x.h || 0.33, col = c || lin([0.07, 0.07, 0.08]);
      add(box(-W2, 0.01, -D2, W2, H, D2, Math.min(0.05, W2 * 0.4)), col);
      add(box(-W2 + 0.02, 0.03, D2 - 0.01, W2 - 0.02, H * 0.55, D2 + 0.006, 0.02), col.map((v) => v * 1.6));
      add(box(-W2 * 0.45, H * 0.28, D2 + 0.006, W2 * 0.45, H * 0.36, D2 + 0.045, 0.012), lin([0.6, 0.6, 0.62]));
      add(box(-W2 * 0.5, H - 0.003, -D2 * 0.2, W2 * 0.5, H + 0.002, D2 * 0.7, 0.01), lin([0.02, 0.02, 0.025]));
      add(box(-W2 * 0.3, H + 0.002, D2 * 0.15, W2 * 0.3, H + 0.004, D2 * 0.55, 0), lin([0.95, 0.55, 0.2]), true);
      break;
    }
    case "kdeco": {
      // a kitchen worktop's things: a board, a kettle, a coffee machine or a bread box, bottles, a bowl of fruit
      const sd = x.seed || 1;
      add(box(-W2 + 0.02, 0, -D2 + 0.03, -W2 + 0.4, 0.02, -D2 + 0.06 + 0.25, 0.004), lin([0.62, 0.45, 0.28]));
      add(lathe([[0, 0], [0.08, 0], [0.085, 0.16], [0.05, 0.22], [0, 0.22]], -W2 + 0.55, -D2 + 0.15, 14), sd % 2 ? lin([0.85, 0.84, 0.8]) : BLACK);
      if (w > 0.9) add(box(-W2 + 0.72, 0, -D2 + 0.04, -W2 + 0.95, 0.34, -D2 + 0.34, 0.03), sd % 2 ? BLACK : lin([0.7, 0.7, 0.72]));
      for (let i = 0; i < 3; i++) add(lathe([[0, 0], [0.03, 0], [0.032, 0.18], [0.012, 0.25], [0, 0.26]], W2 - 0.3 + i * 0.07, -D2 + 0.08, 10), [lin([0.2, 0.3, 0.2]), lin([0.55, 0.45, 0.2]), lin([0.85, 0.85, 0.82])][i]);
      add(lathe([[0, 0], [0.06, 0], [0.13, 0.08], [0.125, 0.085], [0, 0.03]], W2 - 0.12, D2 - 0.2, 18), WHITE);
      for (let i = 0; i < 4; i++) add(ball(W2 - 0.12 + Math.cos(i * 1.6) * 0.05, 0.08, D2 - 0.2 + Math.sin(i * 1.6) * 0.05, 0.035, 8), [lin([0.85, 0.6, 0.15]), lin([0.55, 0.15, 0.1]), lin([0.5, 0.65, 0.25])][i % 3]);
      break;
    }
    case "tdeco": {
      // a dining table's middle: a tray with candles and a vase
      add(box(-0.3, 0, -0.12, 0.3, 0.015, 0.12, 0.005), c || BLACK);
      for (let i = 0; i < 3; i++) add(cyl(-0.18 + i * 0.16, 0, 0.025, 0.015, 0.1 + (i % 2) * 0.06, 10), lin([0.15, 0.15, 0.16])), add(cyl(-0.18 + i * 0.16, 0, 0.01, 0.1 + (i % 2) * 0.06, 0.2 + (i % 2) * 0.06, 6), lin([0.93, 0.91, 0.85]));
      add(lathe([[0, 0.015], [0.05, 0.015], [0.07, 0.12], [0.03, 0.22], [0.035, 0.26], [0, 0.26]], 0.3, 0.02, 14), lin([0.8, 0.78, 0.74]));
      for (let i = 0; i < 5; i++) add(tube([0.3, 0.25, 0.02], [0.3 + Math.cos(i * 1.3) * 0.12, 0.5 + (i % 2) * 0.08, 0.02 + Math.sin(i * 1.3) * 0.08], 0.004, 0.003, 4), lin([0.55, 0.42, 0.3]));
      break;
    }
    case "cot": case "jbed": {
      // a child's bed: a white frame with bars on the sides (a cot) or low rails (a junior bed), bedding, a soft toy
      const col = c || WHITE, H = x.h || (k === "cot" ? 0.9 : 0.6), mt = k === "cot" ? 0.35 : 0.28;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(box(sx * W2 - (sx > 0 ? 0.04 : 0), 0, sz * D2 - (sz > 0 ? 0.04 : 0), sx * W2 + (sx < 0 ? 0.04 : 0), H, sz * D2 + (sz < 0 ? 0.04 : 0), 0.006), col);
      add(box(-W2 + 0.03, mt - 0.12, -D2 + 0.03, W2 - 0.03, mt - 0.1, D2 - 0.03, 0), col);
      add(box(-W2 + 0.04, mt - 0.1, -D2 + 0.04, W2 - 0.04, mt, D2 - 0.04, 0.02), lin([0.9, 0.9, 0.88]));
      add(box(-W2 + 0.05, mt, -D2 + 0.25, W2 - 0.05, mt + 0.06, D2 - 0.05, 0.03), hex(x.bed) || lin([0.62, 0.7, 0.78]));
      add(box(-W2 + 0.1, mt, -D2 + 0.06, W2 - 0.1, mt + 0.08, -D2 + 0.24, 0.035), WHITE);
      for (const sz of [-1, 1]) {
        add(box(-W2, H - 0.04, sz * D2 - (sz > 0 ? 0.035 : 0), W2, H, sz * D2 + (sz < 0 ? 0.035 : 0), 0.004), col);
        add(box(-W2, mt - 0.12, sz * D2 - (sz > 0 ? 0.035 : 0), W2, mt - 0.08, sz * D2 + (sz < 0 ? 0.035 : 0), 0.004), col);
      }
      for (const sx of [-1, 1]) {
        add(box(sx * W2 - (sx > 0 ? 0.035 : 0), H - 0.04, -D2, sx * W2 + (sx < 0 ? 0.035 : 0), H, D2, 0.004), col);
        if (k === "cot" || sx < 0) for (let z = -D2 + 0.1; z < D2 - 0.06; z += 0.075) add(box(sx * W2 - (sx > 0 ? 0.03 : 0) + (sx < 0 ? 0.005 : 0), mt - 0.1, z - 0.012, sx * W2 + (sx < 0 ? 0.03 : 0) - (sx > 0 ? 0.005 : 0), H - 0.04, z + 0.012, 0.004), col);
      }
      for (let xx = -W2 + 0.1; xx < W2 - 0.06; xx += 0.075) for (const sz of k === "cot" ? [-1, 1] : [-1]) add(box(xx - 0.012, mt - 0.1, sz * D2 - (sz > 0 ? 0.03 : 0) + (sz < 0 ? 0.005 : 0), xx + 0.012, H - 0.04, sz * D2 + (sz < 0 ? 0.03 : 0) - (sz > 0 ? 0.005 : 0), 0.004), col);
      add([...ball(W2 * 0.3, mt + 0.15, D2 * 0.4, 0.07, 8), ...ball(W2 * 0.3, mt + 0.27, D2 * 0.4, 0.055, 8)], lin([0.62, 0.48, 0.35]));
      if (x.canopy) add(lathe([[0, H + 0.9], [0.05, H + 0.88], [0.35, H - 0.1], [0.34, H - 0.1]], -W2 + 0.2, -D2 + 0.25, 16, 1), lin([0.86, 0.82, 0.76]));
      break;
    }
    case "toys": {
      // toys on the floor for the child's age (x.kind): "cars" a garage, cars and a truck; "baby" rings, blocks and a
      // ride-on; "plush" soft toys and a doll's house
      const kd = x.kind || "cars";
      if (kd === "cars") {
        add(box(-W2, 0, -D2, -W2 + 0.35, 0.55, -D2 + 0.3, 0.01), lin([0.82, 0.2, 0.15]));
        for (let i = 1; i < 4; i++) add(box(-W2 - 0.02, i * 0.14, -D2 - 0.02, -W2 + 0.37, i * 0.14 + 0.02, -D2 + 0.32, 0.004), lin([0.25, 0.45, 0.75]));
        for (let i = 0; i < 6; i++) add(box(-W2 + 0.45 + (i % 3) * 0.18, 0, -D2 + 0.1 + Math.floor(i / 3) * 0.2, -W2 + 0.57 + (i % 3) * 0.18, 0.06, -D2 + 0.16 + Math.floor(i / 3) * 0.2, 0.015), [lin([0.85, 0.15, 0.1]), lin([0.1, 0.35, 0.8]), lin([0.95, 0.75, 0.1]), lin([0.2, 0.6, 0.25])][i % 4]);
        add(box(W2 - 0.45, 0, D2 - 0.25, W2 - 0.05, 0.22, D2 - 0.05, 0.02), lin([0.9, 0.7, 0.1])), add(box(W2 - 0.2, 0.22, D2 - 0.24, W2 - 0.05, 0.34, D2 - 0.06, 0.02), lin([0.9, 0.7, 0.1]));
      } else if (kd === "baby") {
        for (let i = 0; i < 5; i++) add(lathe([[0, i * 0.035], [0.08 - i * 0.012, i * 0.035], [0.08 - i * 0.012, i * 0.035 + 0.03], [0, i * 0.035 + 0.03]], -W2 + 0.15, -D2 + 0.15, 14), [lin([0.85, 0.3, 0.25]), lin([0.95, 0.65, 0.2]), lin([0.95, 0.85, 0.3]), lin([0.4, 0.7, 0.4]), lin([0.3, 0.5, 0.8])][i]);
        for (let i = 0; i < 6; i++) add(box(-0.2 + (i % 3) * 0.09, Math.floor(i / 3) * 0.08, -0.05, -0.12 + (i % 3) * 0.09, Math.floor(i / 3) * 0.08 + 0.08, 0.03, 0.01), DECO[i % DECO.length].map((v) => v * 1.1));
        add(box(W2 - 0.55, 0.08, D2 - 0.32, W2 - 0.05, 0.28, D2 - 0.06, 0.06), lin([0.08, 0.08, 0.09]));
        for (const [a, b] of [[W2 - 0.48, D2 - 0.32], [W2 - 0.12, D2 - 0.32], [W2 - 0.48, D2 - 0.06], [W2 - 0.12, D2 - 0.06]]) add(cyl(a, b, 0.06, 0, 0.012, 10).map(([p, q, r]) => [p, q, r]), BLACK);
      } else {
        add(box(-W2, 0, -D2, -W2 + 0.5, 0.5, -D2 + 0.28, 0.01), lin([0.92, 0.82, 0.86])), add(box(-W2 - 0.02, 0.5, -D2 - 0.02, -W2 + 0.52, 0.53, -D2 + 0.3, 0.01), lin([0.8, 0.45, 0.6]));
        add(box(-W2 + 0.02, 0.25, -D2 + 0.28, -W2 + 0.48, 0.26, -D2 + 0.285, 0), lin([0.6, 0.4, 0.5]));
        const pl = [lin([0.95, 0.95, 0.96]), lin([0.92, 0.6, 0.75]), lin([0.75, 0.62, 0.48])];
        for (let i = 0; i < 3; i++) add([...ball(W2 - 0.15 - i * 0.22, 0.1, D2 - 0.15, 0.1, 8), ...ball(W2 - 0.15 - i * 0.22, 0.25, D2 - 0.15, 0.075, 8)], pl[i]);
      }
      break;
    }
    case "rugroad": {
      // a play rug with roads
      add(box(-W2, 0, -D2, W2, 0.01, D2, 0), c || lin([0.72, 0.72, 0.7]));
      const rd = lin([0.42, 0.42, 0.42]);
      for (const f of [-0.25, 0.25]) add(box(-W2 + 0.1, 0.01, f * d - 0.06, W2 - 0.1, 0.012, f * d + 0.06, 0), rd);
      for (const f of [-0.2, 0.15]) add(box(f * w - 0.06, 0.01, -D2 + 0.1, f * w + 0.06, 0.0125, D2 - 0.1, 0), rd);
      break;
    }
    case "sofabed": {
      // a sofa bed with a chaise at one end (x.side: 1 the right end seen from the front)
      sofa();
      const sd = x.side || -1, col = (c || FABRIC).map((v) => v * 1.12);
      add(box(sd > 0 ? W2 - 0.85 : -W2, 0.06, D2 - 0.02, sd > 0 ? W2 : -W2 + 0.85, 0.42, D2 + (x.chaise || 0.75), 0.03), c || FABRIC);
      add(box(sd > 0 ? W2 - 0.83 : -W2 + 0.02, 0.42, D2 - 0.02, sd > 0 ? W2 - 0.02 : -W2 + 0.83, 0.52, D2 + (x.chaise || 0.75) - 0.02, 0.05), col);
      for (let i = 0; i < 3; i++) add(box(-W2 + 0.25 + i * (w - 0.5) / 3, 0.5, -D2 + 0.2, -W2 + 0.25 + (i + 0.7) * (w - 0.5) / 3, 0.82, -D2 + 0.32, 0.06), [lin([0.9, 0.88, 0.85]), lin([0.62, 0.55, 0.7]), lin([0.9, 0.6, 0.7])][i]);
      break;
    }
    case "screen": {
      // a projector screen on the wall, pulled down (x.y the case's height, x.h how far it is down)
      add(box(-W2 - 0.05, -0.08, -D2, W2 + 0.05, 0, -D2 + 0.09, 0.02), c || lin([0.85, 0.85, 0.86]));
      if ((x.h || 0) > 0) add(box(-W2, -0.08 - x.h, -D2 + 0.05, W2, -0.08, -D2 + 0.055, 0), lin([0.95, 0.95, 0.95])), add(box(-W2, -0.1 - x.h, -D2 + 0.04, W2, -0.08 - x.h, -D2 + 0.065, 0.005), BLACK);
      break;
    }
    case "proj": {
      // a projector in the ceiling (x.y is the ceiling)
      add(box(-0.03, -0.25, -0.03, 0.03, 0, 0.03, 0.005), BLACK);
      add(box(-W2, -0.36, -D2, W2, -0.25, D2, 0.02), c || BLACK);
      add(discZ([[0, 0], [0.035, 0]], 0, -0.305, D2 + 0.002, 14), lin([0.2, 0.25, 0.35]));
      break;
    }
    case "gym": {
      // a bench and a rack with a bar and weight plates
      const col = c || BLACK;
      for (const sx of [-1, 1]) {
        add(box(sx * W2 - 0.03, 0, -D2, sx * W2 + 0.03, 1.2, -D2 + 0.06, 0.004), col);
        add(box(sx * W2 - 0.03, 0, -D2, sx * W2 + 0.03, 0.04, -D2 + 0.5, 0.004), col);
        add(tube([sx * W2, 1.05, -D2 + 0.03], [sx * W2, 1.05, -D2 + 0.12], 0.015), col);
      }
      add(tube([-W2 - 0.35, 1.12, -D2 + 0.1], [W2 + 0.35, 1.12, -D2 + 0.1], 0.014), STEEL);
      for (const sx of [-1, 1]) for (let i = 0; i < 2; i++) add(lathe([[0.02, 0], [0.22 - i * 0.05, 0], [0.22 - i * 0.05, 0.035], [0.02, 0.035]], 0, 0, 18).map(([a, y, b]) => [sx * (W2 + 0.12 + i * 0.04), 1.12 + b, -D2 + 0.1 + a]), BLACK);
      add(box(-0.14, 0.42, -D2 + 0.25, 0.14, 0.48, D2, 0.02), lin([0.6, 0.12, 0.1]));
      add(box(-0.03, 0, -D2 + 0.35, 0.03, 0.42, -D2 + 0.4, 0), col), add(box(-0.03, 0, D2 - 0.1, 0.03, 0.42, D2 - 0.05, 0), col);
      break;
    }
    case "pad2": {
      // a walking pad on a mat
      add(box(-W2 - 0.05, 0, -D2 - 0.05, W2 + 0.05, 0.008, D2 + 0.05, 0), lin([0.1, 0.1, 0.11]));
      add(box(-W2, 0.008, -D2, W2, 0.09, D2, 0.02), lin([0.12, 0.12, 0.13]));
      add(box(-W2 + 0.04, 0.09, -D2 + 0.1, W2 - 0.04, 0.095, D2 - 0.03, 0), lin([0.05, 0.05, 0.05]));
      break;
    }
    case "exball": add(ball(0, W2, 0, W2, 16), c || lin([0.35, 0.5, 0.75])); break;
    case "pc": {
      // a screen on a foot, a keyboard; with x.tower a tower beside it
      const sw = Math.min(w, 0.7);
      add(box(-sw / 2, 0.12, -0.03, sw / 2, 0.12 + sw * 0.56, 0.0, 0.006), lin([0.05, 0.05, 0.06]));
      add(box(-sw / 2 + 0.01, 0.13, 0.0, sw / 2 - 0.01, 0.11 + sw * 0.56, 0.002, 0), lin([0.12, 0.16, 0.24]));
      add(box(-0.03, 0, -0.06, 0.03, 0.14, -0.03, 0.004), lin([0.15, 0.15, 0.16])), add(box(-0.1, 0, -0.1, 0.1, 0.01, 0.0, 0.003), lin([0.15, 0.15, 0.16]));
      add(box(-0.22, 0, 0.12, 0.22, 0.015, 0.27, 0.004), lin([0.2, 0.2, 0.21]));
      if (x.tower) add(box(sw / 2 + 0.08, 0, -0.2, sw / 2 + 0.3, 0.45, 0.25, 0.01), BLACK);
      break;
    }
    case "panel": add(box(-W2, 0, -D2, W2, x.h || 2.0, D2, 0), c || GREY); break;
    case "niche": {
      // a niche in a tiled wall, shown as its edges and a darker back (x.y its floor, x.h its height)
      const H = x.h || 0.3, col = c || lin([0.6, 0.585, 0.56]), back = col.map((v) => v * 0.8), dd = 0.035;
      add(box(-W2, 0, -D2, W2, H, -D2 + 0.004, 0), back);
      add(box(-W2, -0.012, -D2, W2, 0, -D2 + dd, 0), col.map((v) => v * 1.05));
      add(box(-W2, H, -D2, W2, H + 0.012, -D2 + dd, 0), col.map((v) => v * 0.8));
      for (const sx of [-1, 1]) add(box(sx < 0 ? -W2 - 0.012 : W2, -0.012, -D2, sx < 0 ? -W2 : W2 + 0.012, H + 0.012, -D2 + dd, 0), col.map((v) => v * 0.9));
      break;
    }
    default: add(box(-W2, 0, -D2, W2, x.h || 0.7, D2, 0.02), c || GREY);
  }
  return P;
}
function lamp(x) {
  const k = x.lk || "", c = hex(x.col), P = [], add = (tris, col, glow = false) => P.push({ tris, col, glow });
  const metal = c || BLACK;
  switch (k) {
    case "floor": case "domefl":
      add(lathe([[0, 0], [0.15, 0], [0.14, 0.02], [0, 0.025]], 0, 0, 20), metal);
      add(tube([0, 0.02, 0], [0, 1.42, 0], 0.011), metal);
      add(lathe([[0.1, 1.52], [0.19, 1.24]], 0, 0, 24), SHADE, true);
      break;
    case "table": case "mush": case "ball":
      add(lathe([[0, 0], [0.08, 0], [0.07, 0.015], [0, 0.02]], 0, 0, 16), metal);
      add(tube([0, 0.02, 0], [0, 0.3, 0], 0.008), metal);
      add(lathe([[0.04, 0.42], [0.13, 0.28]], 0, 0, 20), SHADE, true);
      break;
    case "spot": add(lathe([[0, 0], [0.05, 0], [0, 0.005]], 0, 0, 14), SHADE, true); break;
    case "ceiling": case "flat": add(lathe([[0, 0], [0.2, 0.0], [0.18, -0.08], [0, -0.09]], 0, 0, 24), SHADE, true); break;
    case "wall": case "updown": case "swing": add(box(-0.06, -0.08, 0, 0.06, 0.08, 0.12, 0.02), SHADE, true); break;
    case "tv": {
      const w = Math.max(0.6, x.w), h = w * 0.58;
      add(box(-w / 2, 0.08, -0.03, w / 2, 0.08 + h, 0.01, 0.006), lin([0.05, 0.05, 0.06]));
      add(box(-0.2, 0, -0.1, 0.2, 0.02, 0.1, 0.004), lin([0.08, 0.08, 0.09]));
      break;
    }
    case "ensis": {
      // a long pendant on two wires: light down and light up, each its own lamp (glow 1 and 2); x.y the ceiling,
      // x.h how far below it hangs
      const L = Math.max(0.6, x.w || 1.2) / 2, yb = -(x.h || 0.75), col = c || WHITE;
      add(box(-0.12, -0.03, -0.025, 0.12, 0, 0.025, 0.01), col);
      for (const sx of [-1, 1]) add(tube([sx * L * 0.6, 0, 0], [sx * L * 0.6, yb + 0.03, 0], 0.002), STEEL);
      add(box(-L, yb, -0.03, L, yb + 0.03, 0.03, 0.006), col);
      add(box(-L + 0.01, yb - 0.004, -0.022, L - 0.01, yb, 0.022, 0), SHADE, true);
      P.push({ tris: box(-L + 0.01, yb + 0.03, -0.022, L - 0.01, yb + 0.034, 0.022, 0), col: SHADE, glow: 2 });
      break;
    }
    case "panthella": {
      // a mushroom lamp: a round foot, a stem widening to the dome (x.h its height, 0.34 the mini)
      const H = x.h || 0.34, r = H * 0.47, col = c || WHITE;
      add(lathe([[0, 0], [r * 0.55, 0], [r * 0.5, 0.012], [0.012, 0.03], [0.011, H * 0.6], [0.05, H * 0.72], [0, H * 0.72]], 0, 0, 18), col);
      add(lathe([[0, H], [r * 0.4, H * 0.97], [r * 0.8, H * 0.85], [r, H * 0.7], [r * 0.98, H * 0.69], [0, H * 0.74]], 0, 0, 24), col, true);
      break;
    }
    case "ph80": {
      // a floor lamp with a large white shade of overlapping leaves
      add(lathe([[0, 0], [0.18, 0], [0.17, 0.03], [0, 0.04]], 0, 0, 20), WHITE);
      add(tube([0, 0.03, 0], [0, 1.05, 0], 0.012), STEEL);
      add(lathe([[0.06, 1.36], [0.2, 1.3], [0.32, 1.22], [0.3, 1.2], [0.18, 1.26], [0.06, 1.3]], 0, 0, 26), WHITE, true);
      add(lathe([[0.05, 1.19], [0.24, 1.12], [0.28, 1.06], [0.26, 1.05], [0.2, 1.1], [0.05, 1.14]], 0, 0, 26), WHITE, true);
      break;
    }
    case "cloud": {
      // a sky lamp: soft white balls together, high in a corner or on the ceiling (x.y its height)
      const sc = (x.w || 0.6) / 0.6, B = [[0, 0, 0, 0.16], [0.17, -0.02, 0.02, 0.12], [-0.18, -0.03, 0, 0.11], [0.08, 0.07, -0.02, 0.12], [-0.08, 0.06, 0.03, 0.11], [0.27, -0.06, 0, 0.08], [-0.27, -0.06, 0.01, 0.07]];
      for (const [bx, by, bz, r] of B) add(ball(bx * sc, -0.18 + by * sc, bz * sc, r * sc, 10, 0.85), lin([0.97, 0.97, 0.98]), true);
      break;
    }
    case "balloon": {
      // a hot air balloon pendant: a striped envelope, ropes, a basket (x.y the ceiling)
      const drop = x.h || 0.7, yb = -drop, R = (x.w || 0.4) / 2, cols = [lin([0.95, 0.94, 0.9]), hex(x.col) || lin([0.75, 0.55, 0.5])];
      add(tube([0, 0, 0], [0, yb + R * 1.9, 0], 0.002), STEEL);
      const prof = [[0, yb + R * 1.9], [R * 0.55, yb + R * 1.8], [R * 0.92, yb + R * 1.45], [R, yb + R], [R * 0.85, yb + R * 0.5], [R * 0.45, yb + R * 0.08], [R * 0.25, yb], [0, yb]];
      const env = lathe(prof, 0, 0, 24), st = [[], []];
      for (let q = 0; q < env.length; q += 3) {
        const mx = env[q][0] + env[q + 1][0] + env[q + 2][0], mz = env[q][2] + env[q + 1][2] + env[q + 2][2];
        st[Math.floor(((Math.atan2(mz, mx) + Math.PI) / (2 * Math.PI)) * 8) % 2].push(env[q], env[q + 1], env[q + 2]);
      }
      add(st[0], cols[0], true);
      add(st[1], cols[1]);
      for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(tube([a * R * 0.22, yb, b * R * 0.22], [a * R * 0.18, yb - 0.12, b * R * 0.18], 0.002), STEEL);
      add(box(-R * 0.22, yb - 0.2, -R * 0.22, R * 0.22, yb - 0.12, R * 0.22, 0.01), lin([0.62, 0.48, 0.3]));
      break;
    }
    case "ripls": {
      // a flat ceiling lamp with rings in it (x.w its width; x.y the ceiling)
      const R = (x.w || 0.31) / 2;
      add(lathe([[0, -0.05], [R * 0.25, -0.052], [R * 0.3, -0.045], [R * 0.45, -0.05], [R * 0.55, -0.043], [R * 0.7, -0.047], [R * 0.8, -0.04], [R * 0.95, -0.035], [R, -0.01], [R, 0], [0, 0]], 0, 0, 28), SHADE, true);
      break;
    }
    case "mirrorl": {
      // a round mirror with light behind it (on the wall: back at −z, x.y its foot)
      const R = (x.w || 0.9) / 2, D2 = (x.d || 0.04) / 2;
      add(discZ([[0, 0], [R * 0.98, 0]], 0, R, -D2 + 0.003, 32), lin([1, 0.92, 0.78]), true);
      add(discZ([[R * 0.93, 0], [R * 0.93, 0.03], [R, 0.03], [R, 0.025]], 0, R, -D2 + 0.012, 32), BLACK);
      add(discZ([[0, 0], [R * 0.95, 0]], 0, R, -D2 + 0.04, 32), lin([0.72, 0.78, 0.82]));
      break;
    }
    case "drum": {
      // a pendant with a white drum shade (x.y the ceiling, x.h how far down)
      const yb = -(x.h || 0.6), R = (x.w || 0.4) / 2;
      add(tube([0, 0, 0], [0, yb + 0.12, 0], 0.003), STEEL);
      add(lathe([[0, yb + 0.12], [R, yb + 0.12], [R, yb], [R - 0.01, yb], [R - 0.01, yb + 0.11], [0, yb + 0.11]], 0, 0, 28), WHITE);
      add(lathe([[0, yb + 0.005], [R - 0.012, yb + 0.005]], 0, 0, 28), SHADE, true);
      break;
    }
    case "strip": add(box(-(x.w || 1) / 2, -0.008, -0.008, (x.w || 1) / 2, 0, 0.008, 0), SHADE, true); break;
    default: // pendants
      add(tube([0, 0, 0], [0, -0.9, 0], 0.003), metal);
      add(lathe([[0.03, -0.9], [0.2, -1.12], [0.22, -1.13]], 0, 0, 24), SHADE, true);
  }
  return P;
}

export function libraryMesh(x, floor = 0) {
  if (!x || !Number.isFinite(x.x) || !Number.isFinite(x.z)) return null;
  const parts = x.lk ? lamp(x) : piece({ ...x, w: Math.max(0.1, x.w || 0.5), d: Math.max(0.05, x.d || 0.5) });
  const t = x.turn || 0, ca = Math.cos(t), sa = Math.sin(t);
  // pendants and ceiling lamps hang from their height (x.y), the rest stand on the floor (or at x.y on a wall)
  const y0 = floor + (x.y != null ? x.y : 0);
  return parts.map((p) => ({ ...p, tris: p.tris.map(([a, y, b]) => [x.x + a * ca - b * sa, y0 + y, x.z + a * sa + b * ca]) }));
}

/* One piece alone, as a mesh pack() takes (for a picture of it: the library's cards). */
export function pieceMesh(x) {
  const parts = libraryMesh({ ...x, x: 0, z: 0, turn: x.turn ?? 0 }, 0) || [];
  const mesh = { pos: [], nrm: [], col: [], emi: [], own: [], groups: [], items: [], lamps: [], floor: 0, h: 2.5, map: null };
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  const ix = [];
  for (const p of parts)
    for (let k = 0; k + 2 < p.tris.length; k += 3) {
      const a = p.tris[k], b = p.tris[k + 1], c = p.tris[k + 2];
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], l = Math.hypot(...n);
      if (l < 1e-12) continue;
      for (const q of [a, b, c]) {
        ix.push(mesh.pos.length);
        mesh.pos.push(q);
        mesh.nrm.push(n.map((v) => v / l));
        mesh.col.push(p.col);
        mesh.emi.push(p.glow ? [99, 0.6] : [0, 0]);
        mesh.own.push(-1);
        for (let j = 0; j < 3; j++) (lo[j] = Math.min(lo[j], q[j])), (hi[j] = Math.max(hi[j], q[j]));
      }
    }
  mesh.F = new Uint32Array(ix);
  mesh.groups = [[0, ix.length, 0, 0, 2, 0]];
  mesh.items = [{ id: x.id || "x", n: x.name || "", lo, hi }];
  const m = 0.05;
  mesh.pts = [[lo[0] - m, lo[2] - m], [hi[0] + m, lo[2] - m], [hi[0] + m, hi[2] + m], [lo[0] - m, hi[2] + m]];
  mesh.out = mesh.pts;
  mesh.tris = [];
  return mesh;
}

/* Where a lamp from the library gives its light, and what kind of light (the bake's lamp kinds). An Ensis gives two:
   down (its first) and up. */
export function libraryLamps(x, floor = 0, h = 2.5) {
  const k = x.lk || "", top = floor + (x.y != null ? x.y : h), at = (y) => [x.x, y, x.z];
  const t = x.turn || 0, fwd = (d) => [x.x - Math.sin(t) * d, 0, x.z + Math.cos(t) * d];
  switch (k) {
    case "spot": return [{ kind: "spot", p: at(top - 0.02) }];
    case "ceiling": case "flat": case "ripls": return [{ kind: "ceiling", p: at(top - 0.08) }];
    case "floor": case "domefl": return [{ kind: "floor", p: at(floor + 1.35) }];
    case "ph80": return [{ kind: "floor", p: at(floor + 1.15) }];
    case "table": case "mush": case "ball": return [{ kind: "table", p: at(floor + (x.y || 0) + 0.3) }];
    case "panthella": return [{ kind: "table", p: at(floor + (x.y || 0) + (x.h || 0.34) * 0.6) }];
    case "wall": case "updown": case "swing": return [{ kind: "wall", p: at(floor + (x.y != null ? x.y : 1.6)) }];
    case "mirrorl": {
      const f = fwd(0.12);
      return [{ kind: "wall", p: [f[0], floor + (x.y || 1) + (x.w || 0.9) / 2, f[2]] }];
    }
    case "cloud": return [{ kind: "cloud", p: at(top - 0.2) }];
    case "strip": return [{ kind: "strip", p: at(floor + (x.y || 0.7) - 0.03) }];
    case "ensis": return [{ kind: "ensis", p: at(top - (x.h || 0.75) - 0.04) }, { kind: "up", p: at(top - (x.h || 0.75) + 0.06) }];
    case "balloon": return [{ kind: "pendant", p: at(top - (x.h || 0.7) + (x.w || 0.4) * 0.5) }];
    case "drum": return [{ kind: "pendant", p: at(top - (x.h || 0.6) - 0.02) }];
    case "tv": return [];
    default: return [{ kind: "pendant", p: at(top - 1.0) }];
  }
}
