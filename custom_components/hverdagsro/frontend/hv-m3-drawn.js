/* Hverdagsro – a drawn house becomes 3D (0.53): Husbyggeren's drawing made into a 3D file (glTF 2 binary) that goes
   through the same import as a family's own 3D file. The rooms' outlines and the drawn walls become walls (2.5 m),
   doors, windows and gates become openings with a door, a window or a gate in them, the floor a slab, and the light
   sources of the drawing lamps that hang, stand or sit where they are drawn. The furniture is not in the file: the
   import keeps Husbyggeren's own and puts the library's pieces in their places.

     drawnGlb(house) → ArrayBuffer (.glb) or null (no rooms drawn)

   Everything comes from the family's own drawing; nothing here knows a household. 60 plan units are a metre. */
const PX = 60;
const WALL_H = 2.5, T_IN = 0.1, T_OUT = 0.3;
const OPENS = { door: [0, 2.1], port: [0, 2.25], window: [0.9, 2.1] };
const MAT = { paint: 0, glass: 1, oak: 2, metal: 3, shade: 4 };
const LAMP = {
  pendant: (x, z) => [[[x - 0.01, WALL_H - 0.75, z - 0.01], [x + 0.01, WALL_H, z + 0.01], "metal"], [[x - 0.2, WALL_H - 0.95, z - 0.2], [x + 0.2, WALL_H - 0.75, z + 0.2], "shade"]],
  ceiling: (x, z) => [[[x - 0.2, WALL_H - 0.1, z - 0.2], [x + 0.2, WALL_H - 0.01, z + 0.2], "shade"]],
  spot: (x, z) => [[[x - 0.04, WALL_H - 0.06, z - 0.04], [x + 0.04, WALL_H - 0.005, z + 0.04], "metal"]],
  floor: (x, z) => [[[x - 0.13, 0, z - 0.13], [x + 0.13, 0.04, z + 0.13], "metal"], [[x - 0.015, 0, z - 0.015], [x + 0.015, 1.3, z + 0.015], "metal"], [[x - 0.2, 1.3, z - 0.2], [x + 0.2, 1.6, z + 0.2], "shade"]],
  table: (x, z) => [[[x - 0.08, 0.75, z - 0.08], [x + 0.08, 0.8, z + 0.08], "metal"], [[x - 0.13, 0.8, z - 0.13], [x + 0.13, 1.08, z + 0.13], "shade"]],
  wall: (x, z) => [[[x - 0.1, 1.75, z - 0.1], [x + 0.1, 1.95, z + 0.1], "shade"]],
};
// Husbyggeren's light kinds (LIGHTK's third field) → how the lamp is made here; garden lamps, strips and bulbs are left out
const LAMP_OF = { ceiling: "ceiling", spot: "spot", pendant: "pendant", floor: "floor", table: "table", wall: "wall" };

const inPoly = (x, y, p) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const area2 = (p) => p.reduce((a, q, i) => a + q[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * q[1], 0);
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);

/* the walls: every side of every room once (a side two rooms share is one wall, in the middle; an outer side is a
   thick wall outside the room), and the drawn walls that are not along a room's side */
function wallsOf(house) {
  const rooms = (house.rooms || []).filter((r) => Array.isArray(r.pts) && r.pts.length >= 3);
  const segs = [];
  // the parts of a – b no wall covers yet (two rooms share a side, or a part of one)
  const uncovered = (a, b) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    let free = [[0, L]];
    for (const s of segs) {
      const d = (q) => Math.abs((q[0] - a[0]) * uy - (q[1] - a[1]) * ux), u = (q) => (q[0] - a[0]) * ux + (q[1] - a[1]) * uy;
      if (d(s.a) > 4 || d(s.b) > 4) continue;
      const c0 = Math.min(u(s.a), u(s.b)), c1 = Math.max(u(s.a), u(s.b));
      free = free.flatMap(([f0, f1]) => (c1 <= f0 || c0 >= f1 ? [[f0, f1]] : [[f0, Math.max(f0, c0)], [Math.min(f1, c1), f1]].filter(([x, y]) => y - x > 6)));
    }
    return free.map(([f0, f1]) => [[a[0] + ux * f0, a[1] + uy * f0], [a[0] + ux * f1, a[1] + uy * f1]]);
  };
  for (const r of rooms) {
    const p = r.pts.map((q) => [num(q[0]), num(q[1])]), ccw = area2(p) > 0;
    for (let i = 0; i < p.length; i++) {
      const a0 = p[i], b0 = p[(i + 1) % p.length];
      if (Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) < 6) continue;
      for (const [a, b] of uncovered(a0, b0)) {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // the side's outward normal: the inside is to the left of a list with a positive area
        const dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L, out = ccw ? [dy, -dx] : [-dy, dx];
        // inner where another room is on the other side, outer where none is: in runs along the side
        const n = Math.max(1, Math.round(L / 6)), at = (k) => [a[0] + (dx * L * k) / n, a[1] + (dy * L * k) / n];
        const sh = Array.from({ length: n }, (_, k) => {
          const m = at(k + 0.5);
          return rooms.some((q) => q !== r && inPoly(m[0] + out[0] * 12, m[1] + out[1] * 12, q.pts));
        });
        for (let k = 0; k < n; ) {
          let j = k;
          while (j < n && sh[j] === sh[k]) j++;
          if (((j - k) * L) / n > 6) segs.push({ a: at(k), b: at(j), t: sh[k] ? T_IN : T_OUT, off: sh[k] ? 0 : T_OUT / 2, out });
          k = j;
        }
      }
    }
  }
  for (const w of house.walls || []) {
    if (!w || !Array.isArray(w.a) || !Array.isArray(w.b) || ["hedge", "fence", "open"].includes(w.k)) continue;
    const a = [num(w.a[0]), num(w.a[1])], b = [num(w.b[0]), num(w.b[1])], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 6) continue;
    // along a room's side already: that side is the wall
    const dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L;
    const along = segs.some((s) => {
      const sl = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), ux = (s.b[0] - s.a[0]) / sl, uy = (s.b[1] - s.a[1]) / sl;
      if (Math.abs(ux * dx + uy * dy) < 0.98) return false;
      const d = (q) => Math.abs((q[0] - s.a[0]) * uy - (q[1] - s.a[1]) * ux);
      const u = (q) => (q[0] - s.a[0]) * ux + (q[1] - s.a[1]) * uy;
      return d(a) < 10 && d(b) < 10 && Math.min(u(a), u(b)) > -10 && Math.max(u(a), u(b)) < sl + 10;
    });
    if (!along) segs.push({ a, b, t: w.k === "ext" ? T_OUT : T_IN, off: 0, out: [dy, -dx] });
  }
  return segs;
}

/* the openings along a wall: [u0, u1] in metres from its start, with what is in them */
function opensOf(seg, items) {
  const L = Math.hypot(seg.b[0] - seg.a[0], seg.b[1] - seg.a[1]), ux = (seg.b[0] - seg.a[0]) / L, uy = (seg.b[1] - seg.a[1]) / L;
  const out = [];
  for (const it of items) {
    if (!OPENS[it.type]) continue;
    const x = num(it.x), y = num(it.y), w = Math.max(30, num(it.w, 60)), a = (num(it.ang) * Math.PI) / 180;
    if (Math.abs(Math.cos(a) * ux + Math.sin(a) * uy) < 0.85) continue;
    const d = Math.abs((x - seg.a[0]) * uy - (y - seg.a[1]) * ux), u = (x - seg.a[0]) * ux + (y - seg.a[1]) * uy;
    if (d > 22 || u < -10 || u > L + 10) continue;
    const u0 = Math.max(0, u - w / 2) / PX, u1 = Math.min(L, u + w / 2) / PX;
    if (u1 - u0 > 0.25) out.push({ u0, u1, type: it.type, name: it.name || "" });
  }
  out.sort((p, q) => p.u0 - q.u0);
  // overlapping openings: the first keeps its place
  return out.filter((o, i) => !out.slice(0, i).some((p) => o.u0 < p.u1 - 0.05));
}

/* ---- the file */
function quadBox(c, y0, y1) {
  // c: four corners (x, z) round the box; faces wound outwards
  if (area2(c) < 0) c = [c[0], c[3], c[2], c[1]];
  const v = [...c.map(([x, z]) => [x, y0, z]), ...c.map(([x, z]) => [x, y1, z])];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const pos = [], idx = [];
  for (const f of faces) {
    const b = pos.length / 3;
    for (const k of f) pos.push(...v[k]);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return { pos, idx };
}
const aabb = (lo, hi) => quadBox([[lo[0], lo[2]], [hi[0], lo[2]], [hi[0], hi[2]], [lo[0], hi[2]]], lo[1], hi[1]);

function writer() {
  const nodes = [], meshes = [], accessors = [], views = [], bins = [];
  let off = 0;
  const mesh = (name, parts) => {
    const prims = parts.map(({ pos, idx, mat }) => {
      const pb = new Float32Array(pos), ib = new Uint32Array(idx);
      const mn = [0, 1, 2].map((a) => Math.min(...pos.filter((_, i) => i % 3 === a))), mx = [0, 1, 2].map((a) => Math.max(...pos.filter((_, i) => i % 3 === a)));
      views.push({ buffer: 0, byteOffset: off, byteLength: pb.byteLength });
      bins.push(new Uint8Array(pb.buffer));
      off += pb.byteLength;
      accessors.push({ bufferView: views.length - 1, componentType: 5126, count: pos.length / 3, type: "VEC3", min: mn, max: mx });
      const pa = accessors.length - 1;
      views.push({ buffer: 0, byteOffset: off, byteLength: ib.byteLength });
      bins.push(new Uint8Array(ib.buffer));
      off += ib.byteLength;
      accessors.push({ bufferView: views.length - 1, componentType: 5125, count: idx.length, type: "SCALAR" });
      return { attributes: { POSITION: pa }, indices: accessors.length - 1, material: MAT[mat] };
    });
    meshes.push({ name, primitives: prims });
    nodes.push({ name, mesh: meshes.length - 1 });
    return nodes.length - 1;
  };
  const group = (name, kids) => {
    nodes.push({ name, children: kids });
    return nodes.length - 1;
  };
  const glb = (root) => {
    const bin = new Uint8Array(off);
    let at = 0;
    for (const b of bins) {
      bin.set(b, at);
      at += b.byteLength;
    }
    const gltf = {
      asset: { version: "2.0", generator: "Hverdagsro Husbyggeren" },
      scene: 0,
      scenes: [{ nodes: [root] }],
      nodes,
      meshes,
      accessors,
      bufferViews: views,
      buffers: [{ byteLength: off }],
      materials: [
        { name: "Paint White", pbrMetallicRoughness: { baseColorFactor: [0.88, 0.87, 0.84, 1] } },
        { name: "Glass", alphaMode: "BLEND", pbrMetallicRoughness: { baseColorFactor: [0.6, 0.7, 0.8, 0.2] } },
        { name: "Oak", pbrMetallicRoughness: { baseColorFactor: [0.55, 0.4, 0.26, 1] } },
        { name: "Metal Black", pbrMetallicRoughness: { baseColorFactor: [0.06, 0.06, 0.06, 1], metallicFactor: 1 } },
        { name: "Lamp Shade White", pbrMetallicRoughness: { baseColorFactor: [0.93, 0.92, 0.9, 1] } },
      ],
    };
    const js = new TextEncoder().encode(JSON.stringify(gltf)), jpad = (4 - (js.length % 4)) % 4;
    const total = 12 + 8 + js.length + jpad + 8 + bin.length, out = new ArrayBuffer(total), u8 = new Uint8Array(out), dv = new DataView(out);
    dv.setUint32(0, 0x46546c67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, total, true);
    dv.setUint32(12, js.length + jpad, true);
    dv.setUint32(16, 0x4e4f534a, true);
    u8.set(js, 20);
    u8.fill(0x20, 20 + js.length, 20 + js.length + jpad);
    const p = 20 + js.length + jpad;
    dv.setUint32(p, bin.length, true);
    dv.setUint32(p + 4, 0x004e4942, true);
    u8.set(bin, p + 8);
    return out;
  };
  return { mesh, group, glb };
}

export function drawnGlb(house, lightKinds = {}) {
  const rooms = (house?.rooms || []).filter((r) => Array.isArray(r.pts) && r.pts.length >= 3);
  if (!rooms.length) return null;
  const items = (house.items || []).filter((i) => i && Number.isFinite(+i.x) && Number.isFinite(+i.y));
  const W = writer(), wallNodes = [], doorNodes = [], winNodes = [], lampNodes = [];
  let n = 0;
  for (const s of wallsOf(house)) {
    const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) / PX, ux = (s.b[0] - s.a[0]) / (L * PX), uz = (s.b[1] - s.a[1]) / (L * PX);
    const ax = s.a[0] / PX + s.out[0] * s.off, az = s.a[1] / PX + s.out[1] * s.off, h = s.t / 2;
    // a piece of the wall from u0 to u1 (metres along it), y0–y1 high; an outer wall reaches round the house's corners
    // (not into a room next to it)
    const free = (u) => !rooms.some((r) => inPoly(s.a[0] + ux * u * PX, s.a[1] + uz * u * PX, r.pts));
    const e0 = s.off && free(-s.t / 2) ? s.t : 0, e1 = s.off && free(L + s.t / 2) ? s.t : 0;
    const piece = (u0, u1, y0, y1, t = s.t) => {
      const k = t / 2, at = (u, v) => [ax + ux * u + s.out[0] * v, az + uz * u + s.out[1] * v];
      return quadBox([at(u0, -k), at(u1, -k), at(u1, k), at(u0, k)], y0, y1);
    };
    const parts = [];
    let u = -e0;
    const ops = opensOf(s, items);
    for (const o of ops) {
      if (o.u0 > u + 0.01) parts.push(piece(u, o.u0, 0, WALL_H));
      const [y0, y1] = OPENS[o.type];
      if (y0 > 0) parts.push(piece(o.u0, o.u1, 0, y0));
      if (y1 < WALL_H) parts.push(piece(o.u0, o.u1, y1, WALL_H));
      // what is in the opening
      const kids = [];
      if (o.type === "window") {
        kids.push({ ...piece(o.u0, o.u1, y0, y1, Math.min(0.08, s.t)), mat: "metal" });
        kids.push({ ...piece(o.u0 + 0.05, o.u1 - 0.05, y0 + 0.05, y1 - 0.05, 0.02), mat: "glass" });
        winNodes.push(W.mesh(`Window ${++n}`, kids));
      } else {
        kids.push({ ...piece(o.u0 + 0.01, o.u1 - 0.01, 0.01, y1 - 0.02, 0.04), mat: o.type === "port" ? "metal" : "oak" });
        doorNodes.push(W.mesh(`${o.type === "port" ? "Garage door" : "Door"} ${++n}`, kids));
      }
      u = o.u1;
    }
    if (L + e1 > u + 0.01) parts.push(piece(u, L + e1, 0, WALL_H));
    if (parts.length) wallNodes.push(W.mesh(`Basic Wall ${++n}`, parts.map((p) => ({ ...p, mat: "paint" }))));
  }
  // the floor under every room
  const xs = rooms.flatMap((r) => r.pts.map((p) => num(p[0]) / PX)), zs = rooms.flatMap((r) => r.pts.map((p) => num(p[1]) / PX));
  const lo = [Math.min(...xs) - T_OUT - 0.1, -0.2, Math.min(...zs) - T_OUT - 0.1], hi = [Math.max(...xs) + T_OUT + 0.1, 0, Math.max(...zs) + T_OUT + 0.1];
  const floor = W.mesh("Floor slab", [{ ...aabb(lo, hi), mat: "oak" }]);
  // the lamps drawn inside a room
  for (const it of items) {
    if (it.type !== "light") continue;
    const how = LAMP_OF[lightKinds[it.lk] || it.lk];
    if (!how || !rooms.some((r) => inPoly(num(it.x), num(it.y), r.pts))) continue;
    const parts = LAMP[how](num(it.x) / PX, num(it.y) / PX).map(([a, b, mat]) => ({ ...aabb(a, b), mat }));
    lampNodes.push(W.mesh(`${it.name || "Lamp"} ${++n}`, parts));
  }
  const kids = [W.group("Walls", wallNodes), W.group("Floors", [floor])];
  if (doorNodes.length) kids.push(W.group("Doors", doorNodes));
  if (winNodes.length) kids.push(W.group("Windows", winNodes));
  if (lampNodes.length) kids.push(W.group("Lighting Fixtures", lampNodes));
  return W.glb(W.group("House", kids));
}

export const _test = { wallsOf, opensOf };
