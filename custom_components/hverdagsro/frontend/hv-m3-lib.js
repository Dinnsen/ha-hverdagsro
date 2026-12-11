/* Hverdagsro – the furniture and lamps of Husbyggeren's library in 3D: plain shapes made from numbers (no files),
   in the size the family gave them. Used for what the family adds to a room that came from a 3D model.

     libraryMesh({ fk | lk, x, z, w, d, h, turn, col }, floor) → [{ tris: [[x, y, z] …], col: [r, g, b], glow }]
       fk: Husbyggeren's furniture kind (sofa, chair …); lk: a lamp's kind (floor, table, pendant …) or "tv";
       x, z the middle in the model's metres, w × d its size, turn: the angle its back turns to (0: back to −z). */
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

/* ------------------------------------------------------------------ the pieces */
function piece(x) {
  const w = x.w, d = x.d, k = x.fk || "", c = hex(x.col);
  const P = [];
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
    case "wall": case "updown": case "swing": case "cloud": add(box(-0.06, -0.08, 0, 0.06, 0.08, 0.12, 0.02), SHADE, true); break;
    case "tv": {
      const w = Math.max(0.6, x.w), h = w * 0.58;
      add(box(-w / 2, 0.08, -0.03, w / 2, 0.08 + h, 0.01, 0.006), lin([0.05, 0.05, 0.06]));
      add(box(-0.2, 0, -0.1, 0.2, 0.02, 0.1, 0.004), lin([0.08, 0.08, 0.09]));
      break;
    }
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
