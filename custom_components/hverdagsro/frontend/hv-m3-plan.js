/* Hverdagsro – what is in a 3D model of a house: its walls, rooms, doors and windows, lamps and furniture. Plain arithmetic (worker and tests).

     analyse(G, house) → { floor, h, walls, lines, areas, rooms, ops, things, lamps }
       G: parseGlb's model; house: Husbyggeren's house ({ rooms, items }) or null
       floor, h      the floor's height in the model and the rooms' height (metres)
       walls         Float32Array of the walls' upright triangles
       lines         the walls cut just under the ceiling: [x0, z0, x1, z1] (the plan the family sees)
       areas         closed rooms found in the model: [{ pts, area }]
       rooms         [{ id, pts, how: "found" | "split" | "new", area, map }]  id: Husbyggeren's room
                     map: Husbyggeren's drawing → the model for things in the room
       ops           doors and windows: { node, kind, lo, hi }
       things        furniture and fixtures: { id, node(s), kind, name, lo, hi, tris }
       lamps         { id, node, name, kind, lo, hi, p }
   Coordinates are the model's metres: x right, z down the plan, y up. Nothing is guessed about one family's house: a thing is known
   by the group it lies in (Walls, Lighting Fixtures …), by its name in the languages people use, or by its shape. */
import { trisOf } from "./hv-m3-glb.js";

/* The groups drawing programs put things in. */
const GROUPS = {
  walls: "walls wall vægge vaegge mure wände waende väggar vegger murs curtain walls curtain panels curtain wall mullions",
  flat: "floors floor gulve gulv böden golv gulver ceilings ceiling lofter decken tak roofs roof tage tag dächer slabs stairs railings",
  windows: "windows vinduer fenster fönster vinduer",
  doors: "doors døre doere türen dörrar dører",
  lamps: "lighting fixtures lighting devices lighting lights lamps lamper belysning lys leuchten lampor",
  bath: "plumbing fixtures plumbing bathroom badeværelse bad sanitet sanitær sanitär",
  case: "casework cabinets skabe køkken kitchen kitchen cabinets inventar schränke",
  furn: "furniture furniture systems møbler moebler möbel møbler generic models specialty equipment electrical equipment mechanical equipment equipment",
  out: "planting site topography terrain terræn landscape trees træer vegetation parking roads entourage",
};
const GROUP = new Map(Object.entries(GROUPS).flatMap(([k, v]) => {
  const out = [], w = v.split(" ");
  for (let n = 1; n <= 3; n++) for (let i = 0; i + n <= w.length; i++) out.push([w.slice(i, i + n).join(" "), k]);
  return out;
}));
const RX = {
  lamps: /lampe?r?\b|lampa|luminaire|leuchte|belysning|pendant|pendel|downlight|spot ?light|indbygningsspot|loftspot|\bldr ?\d|whitecroft|recessed ?(light|spot)|spots?\b|chandelier|lysekrone|sconce|plafond|light ?strip|led ?strip|\blights?\b|\bph ?\d|panthella|artichoke|\bkogle\b|\bvl ?\d|\bvl ?stud|enigma ?\d|\bpatera\b|\bripls\b|\bnjp\b|\baj ?(floor|table|wall|royal|eklipta)|tolomeo|caravaggio|flowerpot|semi pendant|hue (play|ensis|go|signe|iris|bloom)/i,
  windows: /window|vindue|fenster|fönster|\bvelux\b/i,
  doors: /\bdoors?\b|\bdøre?\b|\bdoere?\b|\btür|dörr|door-?set/i,
  walls: /(^|[^a-zæøåäö])(walls?|mur|væg|vaeg|vægge|wand|vägg|vegg|skillevæg|partition)([^a-zæøåäö]|$)/i,
  out: /\btree\b|\btræ\b|\bbush\b|\bhedge\b|\bhæk\b|grass|\bgræs|pavement|\bsoil\b|terrain|\bfence\b|\bhegn\b/i,
};
/* What a piece of furniture is, in Danish. */
const KINDS = [
  ["sofa", "Sofa", /sofa|couch|settee|\bmags\b|chaise|soffa/i],
  ["bed", "Seng", /\bbeds?\b|\bseng|\bbett\b|\bsäng|madras|mattress|\bcrib\b|tremmeseng/i],
  ["office", "Kontorstol", /(task|office|desk|kontor)[ -]?(chair|stol)|chair[ -]?task|gaming chair/i],
  ["arm", "Lænestol", /armchair|lounge ?chair|lænestol|laenestol|easy chair|sessel/i],
  ["stool", "Skammel", /\bstool|skammel|taburet|hocker|pouf|\bpuf\b/i],
  ["chair", "Stol", /\bchairs?\b|\bstole?\b|stuhl|\bsæde/i],
  ["desk", "Skrivebord", /\bdesk\b|skrivebord|schreibtisch|workstation/i],
  ["coffee", "Sofabord", /coffee ?table|sofabord|couchtisch|rebar/i],
  ["tv", "Tv", /\btv\b|television|fjernsyn/i],
  ["screen", "Skærm", /monitor|skærm|bildschirm/i],
  ["pc", "Pc", /\bpc\b|computer|beelink|\bimac\b|laptop/i],
  ["table", "Bord", /table|\bbord\b|tisch|\bt12\b/i],
  ["shelf", "Reol", /shelf|shelves|\breol|bookcase|regal|hylde/i],
  ["rug", "Tæppe", /\brug\b|carpet|tæppe|taeppe|teppich/i],
  ["curtain", "Gardin", /curtain|gardin|vorhang|\bblind\b/i],
  ["tub", "Badekar", /bath-?spa|bath ?tub|badekar|badewanne|\btub\b/i],
  ["shower", "Bruser", /shower|bruse|rainsho|dusch|kerdi/i],
  ["toilet", "Toilet", /\bwc\b|toilet|water closet/i],
  ["tap", "Håndbruser", /hand ?shower|\bsena\b|\btaps?\b|faucet|\barmatur/i],
  ["sink", "Vask", /\bsink|basin|håndvask|waschbecken|lavabo/i],
  ["oven", "Ovn", /\bovn\b|\boven|backofen/i],
  ["fridge", "Køleskab", /fridge|refrigerator|køleskab|fryser|freezer/i],
  ["washer", "Vaskemaskine", /washing|vaskemaskine|tumble|dryer|tørretumbler/i],
  ["plant", "Plante", /\bplant\b|plante|monstera|potted/i],
  ["cabinet", "Skab", /cabinet|\bskabe?\b|schrank|wardrobe|garderobe|cupboard|dresser|kommode|sideboard/i],
];
const clean = (s) => String(s || "").replace(/[_-]+/g, " ").replace(/#\d+/g, "").replace(/<[^>]*>/g, "").replace(/\b(3d|dwg|skp|fbx|obj|dxf|revit|rfa)\b\.?/gi, "").replace(/[�]/g, "").replace(/\s+/g, " ").trim();
const exact = (s) => GROUP.get(clean(s).toLowerCase()) || null;

/* Which group a node lies in: its nearest ancestor that is a group, else what its own (or a parent's) name says. */
function groupOf(G, i) {
  let word = null;
  for (let k = i, d = 0; k >= 0; k = G.nodes[k].parent, d++) {
    const nm = G.nodes[k].name;
    const g = exact(nm);
    if (g) return g;
    if (!word && d < 6) for (const x of ["lamps", "windows", "doors", "walls", "out"]) if (RX[x].test(clean(nm))) {
      word = x;
      break;
    }
  }
  return word;
}
function kindOf(G, i, group) {
  for (let k = i, d = 0; k >= 0 && d < 5; k = G.nodes[k].parent, d++) {
    const nm = clean(G.nodes[k].name);
    if (exact(nm)) break;
    for (const [id, da, rx] of KINDS) if (rx.test(nm)) return [id, da];
  }
  return group === "case" ? ["cabinet", "Skab"] : group === "bath" ? ["sink", "Vask"] : ["thing", ""];
}

export const inPts = (x, z, pts) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
export const areaOf = (p) => p.reduce((a, q, i) => a + q[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * q[1], 0) / 2;
const boxOf = (p) => [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
const iou = (a, b) => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - w * h);
};
export function distSeg(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}

/* ------------------------------------------------------------------ the things in the model */
function objects(G) {
  const objOf = new Map();
  for (const n of G.nodes) {
    if (!n.parts.length) continue;
    let k = n.i;
    for (;;) {
      const p = G.nodes[k].parent;
      if (p < 0) break;
      const q = G.nodes[p];
      if (Math.max(q.hi[0] - q.lo[0], q.hi[2] - q.lo[2]) > 4.2 || q.hi[1] - q.lo[1] > 3.4 || exact(q.name)) break;
      k = p;
    }
    objOf.set(k, true);
  }
  return [...objOf.keys()].map((i) => {
    const n = G.nodes[i], group = groupOf(G, i);
    return { i, name: clean(n.name), group, lo: n.lo, hi: n.hi, tris: n.tris, w: n.hi[0] - n.lo[0], d: n.hi[2] - n.lo[2], h: n.hi[1] - n.lo[1] };
  });
}

/* ------------------------------------------------------------------ the walls, the floor and the ceiling */
function wallTris(G, objs) {
  const out = [], flat = [], mats = [], fmats = [];
  let n = 0;
  const take = (i) =>
    trisOf(G, i, (t, mat) => {
      const keep = new Float32Array(t.length);
      let m = 0;
      for (let k = 0; k < t.length; k += 9) {
        const ux = t[k + 3] - t[k], uy = t[k + 4] - t[k + 1], uz = t[k + 5] - t[k + 2], vx = t[k + 6] - t[k], vy = t[k + 7] - t[k + 1], vz = t[k + 8] - t[k + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
        if (l < 1e-7) continue;
        if (Math.abs(ny) / l > 0.2) {
          if (Math.abs(ny) / l > 0.9) flat.push(t.slice(k, k + 9)), fmats.push(mat);
          continue;
        }
        mats.push(mat);
        keep.set(t.subarray(k, k + 9), m);
        m += 9;
      }
      out.push(keep.subarray(0, m));
      n += m;
    });
  const named = objs.filter((o) => o.group === "walls");
  named.forEach((o) => take(o.i));
  // walls nobody called walls: what is as large as a room and stands up
  if (n < 9 * 40) objs.filter((o) => !o.group && Math.max(o.w, o.d) > 4.2 && o.h > 1.9).forEach((o) => take(o.i));
  if (n < 9 * 40) objs.filter((o) => !["lamps", "windows", "doors", "out", "bath", "case", "flat"].includes(o.group) && o.h > 1.9 && o.h < 7 && Math.max(o.w, o.d) > 1 && Math.min(o.w, o.d) < 0.6).forEach((o) => take(o.i));
  const all = new Float32Array(n);
  let at = 0;
  for (const t of out) {
    all.set(t, at);
    at += t.length;
  }
  const fl = new Float32Array(flat.length * 9);
  flat.forEach((t, i) => fl.set(t, i * 9));
  fl.mats = fmats;
  all.flat = fl;
  all.mats = mats;
  return all;
}
function peak(list, step) {
  const H = new Map();
  for (const [v, w] of list) {
    const k = Math.round(v / step);
    H.set(k, (H.get(k) || 0) + w);
  }
  let best = null;
  for (const [k, w] of H) if (!best || w + (H.get(k - 1) || 0) * 0.5 + (H.get(k + 1) || 0) * 0.5 > best[1]) best = [k, w + (H.get(k - 1) || 0) * 0.5 + (H.get(k + 1) || 0) * 0.5];
  if (!best) return null;
  const near = list.filter(([v]) => Math.abs(v / step - best[0]) <= 1);
  const W = near.reduce((a, q) => a + q[1], 0);
  return near.reduce((a, q) => a + q[0] * q[1], 0) / W;
}
function levels(T) {
  const low = [], high = [];
  for (let k = 0; k < T.length; k += 9) {
    const ux = T[k + 3] - T[k], uy = T[k + 4] - T[k + 1], uz = T[k + 5] - T[k + 2], vx = T[k + 6] - T[k], vy = T[k + 7] - T[k + 1], vz = T[k + 8] - T[k + 2];
    const len = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    low.push([Math.min(T[k + 1], T[k + 4], T[k + 7]), len]);
    high.push([Math.max(T[k + 1], T[k + 4], T[k + 7]), len]);
  }
  const floor = peak(low, 0.03) ?? 0;
  const top = peak(high.filter(([v]) => v > floor + 2 && v < floor + 3.6), 0.03);
  return { floor, h: top != null ? Math.max(2, top - floor) : 2.4 };
}
/* Where a level cuts the walls: [x0, z0, x1, z1] */
export function cut(T, y) {
  const out = [];
  for (let k = 0; k < T.length; k += 9) {
    const p = [];
    for (let a = 0; a < 3; a++) {
      const i = k + a * 3, j = k + ((a + 1) % 3) * 3, d0 = T[i + 1] - y, d1 = T[j + 1] - y;
      if (d0 < 0 !== d1 < 0) {
        const t = d0 / (d0 - d1);
        p.push(T[i] + (T[j] - T[i]) * t, T[i + 2] + (T[j + 2] - T[i + 2]) * t);
      }
    }
    if (p.length === 4 && Math.hypot(p[2] - p[0], p[3] - p[1]) > 0.004) out.push(p);
  }
  return out;
}

/* ------------------------------------------------------------------ closed rooms */
const CELL = 0.05;
function closedAreas(lines) {
  if (!lines.length) return { list: [], free: () => true };
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of lines) for (let i = 0; i < 4; i += 2) {
    b[0] = Math.min(b[0], l[i]);
    b[1] = Math.min(b[1], l[i + 1]);
    b[2] = Math.max(b[2], l[i]);
    b[3] = Math.max(b[3], l[i + 1]);
  }
  const x0 = b[0] - 0.5, z0 = b[1] - 0.5, W = Math.ceil((b[2] - b[0] + 1) / CELL), H = Math.ceil((b[3] - b[1] + 1) / CELL);
  if (W * H > 12e6) return { list: [], free: () => true };
  const g = new Int32Array(W * H);
  for (const [ax, az, bx, bz] of lines) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL * 0.4)) + 1;
    for (let i = 0; i <= n; i++) {
      const cx = Math.floor((ax + ((bx - ax) * i) / n - x0) / CELL), cz = Math.floor((az + ((bz - az) * i) / n - z0) / CELL);
      if (cx >= 0 && cz >= 0 && cx < W && cz < H) g[cz * W + cx] = -1;
    }
  }
  const out = [], open = new Set(); // open: patches one can stand in (not the inside of a wall)
  let id = 0;
  const stack = new Int32Array(W * H);
  for (let s = 0; s < g.length; s++) {
    if (g[s] !== 0) continue;
    id++;
    let top = 0, cnt = 0, edge = false;
    stack[top++] = s;
    g[s] = id;
    const bb = [W, H, 0, 0];
    while (top) {
      const c = stack[--top], x = c % W, z = (c / W) | 0;
      cnt++;
      if (x < bb[0]) bb[0] = x;
      if (x > bb[2]) bb[2] = x;
      if (z < bb[1]) bb[1] = z;
      if (z > bb[3]) bb[3] = z;
      if (x === 0 || z === 0 || x === W - 1 || z === H - 1) edge = true;
      if (x > 0 && g[c - 1] === 0) (g[c - 1] = id), (stack[top++] = c - 1);
      if (x < W - 1 && g[c + 1] === 0) (g[c + 1] = id), (stack[top++] = c + 1);
      if (z > 0 && g[c - W] === 0) (g[c - W] = id), (stack[top++] = c - W);
      if (z < H - 1 && g[c + W] === 0) (g[c + W] = id), (stack[top++] = c + W);
    }
    const m2 = cnt * CELL * CELL;
    // how wide it is: its area over half its rim
    let rim = 0;
    for (let z = bb[1]; z <= bb[3]; z++) for (let x = bb[0]; x <= bb[2]; x++) if (g[z * W + x] === id) rim += (x === 0 || g[z * W + x - 1] !== id) + (z === 0 || g[(z - 1) * W + x] !== id) + (x === W - 1 || g[z * W + x + 1] !== id) + (z === H - 1 || g[(z + 1) * W + x] !== id);
    if (edge || cnt / (rim / 2 || 1) > 0.5 / CELL) open.add(id);
    else continue;
    if (edge || m2 < 0.7 || bb[2] - bb[0] < 0.6 / CELL || bb[3] - bb[1] < 0.6 / CELL) continue;
    out.push({ pts: outline(g, W, H, id, bb).map(([x, z]) => [x0 + x * CELL, z0 + z * CELL]), area: m2 });
  }
  const free = (x, z) => {
    const cx = Math.floor((x - x0) / CELL), cz = Math.floor((z - z0) / CELL);
    return cx < 0 || cz < 0 || cx >= W || cz >= H || open.has(g[cz * W + cx]);
  };
  return { list: out, free };
}
/* The outline of a patch of cells, as a list of corners (the outermost one). */
function outline(g, W, H, id, bb) {
  let sx = -1, sz = bb[1];
  for (let x = bb[0]; x <= bb[2]; x++) if (g[sz * W + x] === id) {
    sx = x;
    break;
  }
  const is = (x, z) => x >= 0 && z >= 0 && x < W && z < H && g[z * W + x] === id;
  const pts = [[sx, sz]];
  let x = sx, z = sz, d = 0; // along the corners, the patch on the right: 0 →, 1 ↓, 2 ←, 3 ↑
  const D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const right = (d) => (d === 0 ? is(x, z) : d === 1 ? is(x - 1, z) : d === 2 ? is(x - 1, z - 1) : is(x, z - 1));
  const left = (d) => (d === 0 ? is(x, z - 1) : d === 1 ? is(x, z) : d === 2 ? is(x - 1, z) : is(x - 1, z - 1));
  for (let n = 0; n < 400000; n++) {
    x += D[d][0];
    z += D[d][1];
    if (x === sx && z === sz) break;
    if (left(d)) pts.push([x, z]), (d = (d + 3) % 4);
    else if (!right(d)) pts.push([x, z]), (d = (d + 1) % 4);
  }
  return pts;
}
/* Straight walls: the corners of a stepped outline, without jogs smaller than a hand. */
export function straighten(pts, min = 0.14) {
  let p = pts.slice();
  const same = (a, b) => Math.abs(a - b) < 1e-6;
  for (let guard = 0; guard < 400; guard++) {
    // corners on a straight line
    p = p.filter((q, i) => {
      const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length];
      return !((same(a[0], q[0]) && same(q[0], b[0])) || (same(a[1], q[1]) && same(q[1], b[1])) || (same(a[0], q[0]) && same(a[1], q[1])));
    });
    if (p.length <= 4) break;
    let si = -1, sl = min;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < sl) [si, sl] = [i, l];
    }
    if (si < 0) break;
    // the short side goes: its two neighbours become one, where the longer of them is
    const n = p.length, i0 = (si + n - 1) % n, i1 = si, i2 = (si + 1) % n, i3 = (si + 2) % n;
    const la = Math.hypot(p[i1][0] - p[i0][0], p[i1][1] - p[i0][1]), lb = Math.hypot(p[i3][0] - p[i2][0], p[i3][1] - p[i2][1]);
    const hor = Math.abs(p[i2][0] - p[i1][0]) > Math.abs(p[i2][1] - p[i1][1]); // the short side runs along x
    const ax = hor ? 0 : 1;
    const v = la >= lb ? p[i1][ax] : p[i2][ax];
    p = p.map((q, k) => {
      if (k === i0 || k === i1 || k === i2 || k === i3) {
        const c = q.slice();
        if ((k === i0 && same(q[ax], p[i1][ax])) || k === i1 || k === i2 || (k === i3 && same(q[ax], p[i2][ax]))) c[ax] = v;
        return c;
      }
      return q;
    });
  }
  return p;
}
/* Each side goes to the wall's face it lies beside. */
function wallFaces(T, floor, h) {
  // the faces of the walls, as straight lines: { ax: 0 (x = v) | 1 (z = v), v, a, b }
  const F = new Map();
  for (let k = 0; k < T.length; k += 9) {
    for (const ax of [0, 1]) {
      const o = ax * 2, v = [T[k + o], T[k + 3 + o], T[k + 6 + o]];
      if (Math.max(...v) - Math.min(...v) > 0.02) continue;
      const u = [T[k + 2 - o], T[k + 5 - o], T[k + 8 - o]], y = [T[k + 1], T[k + 4], T[k + 7]];
      if (Math.max(...y) < floor + 1 || Math.min(...y) > floor + h) continue;
      const key = ax + ":" + Math.round(v[0] * 100);
      if (!F.has(key)) F.set(key, { ax, v: v[0], s: [] });
      F.get(key).s.push([Math.min(...u), Math.max(...u)]);
    }
  }
  return [...F.values()].flatMap((f) => {
    const s = f.s.sort((a, b) => a[0] - b[0]), out = [];
    for (const [a, b] of s) {
      const l = out[out.length - 1];
      if (l && a <= l.b + 0.05) l.b = Math.max(l.b, b);
      else out.push({ ax: f.ax, v: f.v, a, b });
    }
    return out.filter((q) => q.b - q.a > 0.15);
  });
}
/* Put a room's sides on the walls: each side moves to the nearest wall face beside it (at most `reach` away). */
function snapSides(pts, faces, reach, need = 0.35, free = null) {
  const n = pts.length, sides = [], turn = areaOf(pts) > 0 ? 1 : -1;
  let hits = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], dx = Math.abs(b[0] - a[0]), dz = Math.abs(b[1] - a[1]);
    if (Math.min(dx, dz) > 0.25 * Math.max(dx, dz)) return null; // a slanted wall: left as it is
    const ax = dx < dz ? 0 : 1; // the side lies at x = v (0) or z = v (1)
    const v = (a[ax] + b[ax]) / 2, u0 = Math.min(a[1 - ax], b[1 - ax]), u1 = Math.max(a[1 - ax], b[1 - ax]);
    let best = null;
    for (const f of faces) {
      if (f.ax !== ax || Math.abs(f.v - v) > reach) continue;
      const o = Math.min(u1, f.b) - Math.max(u0, f.a);
      if (o < Math.min(0.25, (u1 - u0) * need)) continue;
      let cost = Math.abs(f.v - v) - 0.12 * Math.min(1, o / (u1 - u0 || 1));
      if (free) {
        // the face that looks into the room: one can stand on the room's side of it
        const um = (Math.max(u0, f.a) + Math.min(u1, f.b)) / 2, s = (ax === 0 ? (b[1] > a[1] ? -1 : 1) : b[0] > a[0] ? 1 : -1) * turn * 0.09;
        const into = ax === 0 ? free(f.v + s, um) : free(um, f.v + s), behind = ax === 0 ? free(f.v - s, um) : free(um, f.v - s);
        if (!into) cost += 0.6;
        else if (!behind) cost -= 0.15;
      }
      if (!best || cost < best.cost) best = { cost, v: f.v };
    }
    if (best) hits++;
    sides.push({ ax, v: best ? best.v : v, hit: !!best });
  }
  // neighbouring sides must turn a corner
  for (let i = 0; i < n; i++) if (sides[i].ax === sides[(i + 1) % n].ax) return null;
  const out = pts.map((_, i) => {
    const p = sides[(i + n - 1) % n], q = sides[i];
    return p.ax === 0 ? [p.v, q.v] : [q.v, p.v];
  });
  out.hits = hits;
  return out;
}

/* ------------------------------------------------------------------ the family's own rooms, in the model */
/* Husbyggeren's drawing and the model's rooms: which is which, and how one is laid on the other. */
function match(hbRooms, areas) {
  const A = areas.map((a) => ({ ...a, box: boxOf(a.pts) })), n = hbRooms.length;
  const turn = (p, k) => (k === 0 ? p : k === 1 ? [p[1], -p[0]] : k === 2 ? [-p[0], -p[1]] : [-p[1], p[0]]);
  let best = null;
  for (let k = 0; k < 4; k++) {
    const R = hbRooms.map((r) => boxOf(r.pts.map((p) => turn(p, k))));
    for (let i = 0; i < n; i++) for (const a of A) {
      const ax = (a.box[2] - a.box[0]) / (R[i][2] - R[i][0] || 1), az = (a.box[3] - a.box[1]) / (R[i][3] - R[i][1] || 1);
      if (ax / az > 1.6 || az / ax > 1.6) continue;
      const bx = a.box[0] - R[i][0] * ax, bz = a.box[1] - R[i][1] * az;
      let sc = k === 0 ? 0.05 : 0;
      for (const r of R) {
        const q = [r[0] * ax + bx, r[1] * az + bz, r[2] * ax + bx, r[3] * az + bz];
        let m = 0;
        for (const b of A) m = Math.max(m, iou(q, b.box));
        sc += m > 0.35 ? m : 0;
      }
      if (!best || sc > best.sc) best = { sc, k, ax, bx, az, bz };
    }
  }
  if (!best) return null;
  const to0 = (p) => {
    const q = turn(p, best.k);
    return [q[0] * best.ax + best.bx, q[1] * best.az + best.bz];
  };
  // room by room: the closest pairs first; then the plan is bent so the rooms that are sure lie right
  let pair = new Map();
  let wx = (v) => v, wz = (v) => v;
  for (let round = 0; round < 3; round++) {
    const cand = [];
    hbRooms.forEach((r, i) => {
      const q = boxOf(r.pts.map(to0).map(([x, z]) => [wx(x), wz(z)]));
      A.forEach((a, j) => {
        const s = iou(q, a.box);
        if (s > 0.3) cand.push([s, i, j]);
      });
    });
    pair = new Map();
    const taken = new Set();
    for (const [s, i, j] of cand.sort((p, q) => q[0] - p[0])) if (!pair.has(i) && !taken.has(j)) {
      pair.set(i, [j, s]);
      taken.add(j);
    }
    const ctl = (ax) => {
      const list = [];
      for (const [i, [j, s]] of pair) {
        if (s < 0.5) continue;
        const q = boxOf(hbRooms[i].pts.map(to0));
        list.push([q[ax], A[j].box[ax]], [q[ax + 2], A[j].box[ax + 2]]);
      }
      list.sort((p, q) => p[0] - q[0]);
      const out = [];
      for (const [u, v] of list) {
        const l = out[out.length - 1];
        if (l && u - l.u / l.n < 0.35) {
          l.u += u;
          l.v += v;
          l.n++;
        } else out.push({ u, v, n: 1 });
      }
      const C = out.map((o) => [o.u / o.n, o.v / o.n]).filter((c, i, all) => !i || c[1] > all[i - 1][1] + 0.05);
      return (x) => {
        if (!C.length) return x;
        if (x <= C[0][0]) return x - C[0][0] + C[0][1];
        for (let i = 1; i < C.length; i++) if (x <= C[i][0]) return C[i - 1][1] + ((x - C[i - 1][0]) / (C[i][0] - C[i - 1][0] || 1)) * (C[i][1] - C[i - 1][1]);
        const e = C[C.length - 1];
        return x - e[0] + e[1];
      };
    };
    wx = ctl(0);
    wz = ctl(1);
  }
  return { turn: best.k, pair, to: (p) => { const q = to0(p); return [wx(q[0]), wz(q[1])]; } };
}

/* A plain room's outline from the drawing, made of straight sides. */
function squared(pts) {
  let p = pts.map((q) => q.slice());
  // nearly straight sides become straight: average each run
  for (let r = 0; r < 4; r++)
    for (let i = 0; i < p.length; i++) {
      const j = (i + 1) % p.length, dx = Math.abs(p[i][0] - p[j][0]), dz = Math.abs(p[i][1] - p[j][1]);
      if (dx < dz * 0.3) p[i][0] = p[j][0] = (p[i][0] + p[j][0]) / 2;
      else if (dz < dx * 0.3) p[i][1] = p[j][1] = (p[i][1] + p[j][1]) / 2;
    }
  return straighten(p, 0.2);
}

/* The straight map from a room on the drawing to the room in the model (its box onto the other's box). */
export function mapOf(hbPts, pts, k = 0) {
  const turn = (p) => (k === 0 ? p : k === 1 ? [p[1], -p[0]] : k === 2 ? [-p[0], -p[1]] : [-p[1], p[0]]);
  const a = boxOf(hbPts.map(turn)), b = boxOf(pts);
  const sx = (b[2] - b[0]) / (a[2] - a[0] || 1), sz = (b[3] - b[1]) / (a[3] - a[1] || 1);
  return { k, sx, ox: b[0] - a[0] * sx, sz, oz: b[1] - a[1] * sz };
}
export function applyMap(m, x, y) {
  const q = m.k === 0 ? [x, y] : m.k === 1 ? [y, -x] : m.k === 2 ? [-x, -y] : [-y, x];
  return [q[0] * m.sx + m.ox, q[1] * m.sz + m.oz];
}
export function backMap(m, X, Z) {
  const a = (X - m.ox) / m.sx, b = (Z - m.oz) / m.sz;
  return m.k === 0 ? [a, b] : m.k === 1 ? [-b, a] : m.k === 2 ? [-a, -b] : [b, -a];
}

export function analyse(G, house = null) {
  const objs = objects(G);
  const T = wallTris(G, objs);
  if (T.length < 9 * 8) {
    const e = new Error("nowalls");
    e.code = "nowalls";
    throw e;
  }
  const { floor, h } = levels(T);
  const faces = wallFaces(T, floor, h);
  // the level that closes the most rooms: above the doors when the walls go that high; doors and windows close theirs
  // (across the opening, along both faces of the wall it sits in)
  const shut = [];
  for (const o of objs) {
    if ((o.group !== "doors" && o.group !== "windows") || Math.max(o.w, o.d) > 6) continue;
    const ax = o.w > o.d ? 1 : 0, v = (o.lo[ax * 2] + o.hi[ax * 2]) / 2, u0 = o.lo[2 - ax * 2] - 0.06, u1 = o.hi[2 - ax * 2] + 0.06;
    const put = (c) => shut.push(ax ? [u0, c, u1, c] : [c, u0, c, u1]);
    put(v);
    for (const f of faces) if (f.ax === ax && Math.abs(f.v - v) < 0.55 && f.b > u0 - 0.35 && f.a < u1 + 0.35) put(f.v);
  }
  let lines = [], found = null;
  for (const y of [h - 0.06, h - 0.16, 2.1, 1.9, 1.5]) {
    if (y > h - 0.02) continue;
    const l = cut(T, floor + y), a = closedAreas([...l, ...shut]);
    if (!found || a.list.length > found.list.length) [lines, found] = [l, a];
  }
  const free = found ? found.free : null;
  const areas = (found?.list || []).map((a) => {
    const p = straighten(a.pts.map((q) => q.slice()), 0.16), s = snapSides(p, faces, 0.12, 0.2) || p;
    return { pts: s, area: Math.abs(areaOf(s)) };
  }).filter((a) => a.pts.length >= 4).sort((p, q) => q.area - p.area);

  const hb = (house?.rooms || []).filter((r) => r && r.id && Array.isArray(r.pts) && r.pts.length >= 3);
  let rooms = [];
  const M = hb.length ? match(hb, areas) : null;
  if (M) {
    const used = new Set();
    hb.forEach((r, i) => {
      const pr = M.pair.get(i);
      const own = r.pts.map(M.to);
      let pts = null, how = "found";
      if (pr && pr[1] > 0.45) {
        const a = areas[pr[0]];
        // an area that holds several of the drawing's rooms is cut up after the drawing
        const inside = hb.filter((q, k) => k !== i && (!M.pair.has(k) || M.pair.get(k)[1] < 0.45) && (() => { const c = own_c(q.pts.map(M.to)); return inPts(c[0], c[1], a.pts); })()).length;
        if (!inside) {
          pts = a.pts;
          used.add(pr[0]);
        }
      }
      if (!pts) {
        how = "split";
        const sq = squared(own);
        const sn = snapSides(sq, faces, 0.6, 0.35, free);
        if (sn && sn.hits < 2) how = "none";
        pts = sn ? snapSides(sn, faces, 0.25, 0.3, free) || sn : sq;
        pts = straighten(pts.map((q) => q.slice()), 0.12);
        if (pts.length < 4) pts = sq;
      }
      rooms.push({ id: r.id, name: r.name || "", pts, how, area: Math.abs(areaOf(pts)), map: mapOf(r.pts, pts, M.turn) });
    });
  } else {
    rooms = areas.map((a, i) => ({ id: "m" + (i + 1), name: "", pts: a.pts, how: "new", area: a.area, map: null }));
  }

  /* ---- doors, windows, lamps and furniture */
  const top = floor + h + 0.7;
  const ops = [], lamps = [], things = [];
  for (const o of objs) {
    if (o.hi[1] < floor + 0.03 || o.lo[1] > top) continue;
    if (o.group === "walls" || o.group === "flat" || o.group === "out") continue;
    if (o.group === "windows" || o.group === "doors") {
      if (Math.max(o.w, o.d) < 6 && o.h > 0.3) ops.push({ node: o.i, kind: o.group === "windows" || o.lo[1] > floor + 0.4 ? "window" : "door", glass: glassOf(G, o.i), lo: o.lo, hi: o.hi });
      continue;
    }
    if (Math.max(o.w, o.d) > 4.6 || o.h > 3.4) continue;
    if (o.group === "lamps") {
      lamps.push({ id: "l" + o.i, node: o.i, name: o.name || "Lampe", lo: o.lo, hi: o.hi, tris: o.tris, ...lampKind(o, floor, h) });
      continue;
    }
    if (Math.max(o.w, o.d, o.h) < 0.06) continue;
    const [kind, da] = kindOf(G, o.i, o.group);
    things.push({ id: "t" + o.i, nodes: [o.i], kind, name: da || o.name.slice(0, 40), raw: o.name, lo: o.lo, hi: o.hi, tris: o.tris });
  }
  // a lamp standing on something (a cupboard, a shelf) is a table lamp, however high
  const solid = objs.filter((o) => !["lamps", "walls", "flat", "out", "windows", "doors"].includes(o.group) && o.h > 0.3 && Math.max(o.w, o.d) < 4.6);
  for (const L of lamps) {
    if (L.kind !== "pendant" && L.kind !== "ceiling") continue;
    const cx = (L.lo[0] + L.hi[0]) / 2, cz = (L.lo[2] + L.hi[2]) / 2;
    if (solid.some((o) => cx > o.lo[0] && cx < o.hi[0] && cz > o.lo[2] && cz < o.hi[2] && Math.abs(o.hi[1] - L.lo[1]) < 0.06)) {
      L.kind = "table";
      L.p = [cx, L.hi[1] - Math.min(0.09, (L.hi[1] - L.lo[1]) * 0.3), cz];
    }
  }
  // the smallest room a thing stands in (an alcove before the kitchen around it)
  const byRoom = (o) => {
    const cx = (o.lo[0] + o.hi[0]) / 2, cz = (o.lo[2] + o.hi[2]) / 2;
    return rooms.filter((r) => inPts(cx, cz, r.pts)).sort((p, q) => p.area - q.area)[0] || null;
  };
  const near = (o) => {
    const r = byRoom(o);
    if (r) return r;
    // in a niche: just behind a wall of the room it opens to
    const cx = (o.lo[0] + o.hi[0]) / 2, cz = (o.lo[2] + o.hi[2]) / 2;
    let best = null;
    for (const q of rooms) for (let i = 0; i < q.pts.length; i++) {
      const d = distSeg(cx, cz, q.pts[i], q.pts[(i + 1) % q.pts.length]);
      if (d < 0.75 && (!best || d < best[0])) best = [d, q];
    }
    return best ? best[1] : null;
  };
  // a lamp beside the room in the wall (on a window sill) belongs to it; one outside the house does not
  for (const o of lamps) o.room = (byRoom(o) || (free && !free((o.lo[0] + o.hi[0]) / 2, (o.lo[2] + o.hi[2]) / 2) ? near(o) : null))?.id || "";
  for (const o of things) o.room = (byRoom(o) || near(o))?.id || "";
  return { floor, h, walls: T, wallsH: T.flat, cuts: { top: cut(T, floor + h - 0.02), low: cut(T, floor + 0.3) }, faces, lines, areas, rooms, ops, things: grouped(things.filter((o) => o.room)), lamps, turn: M ? M.turn : 0, outside: things.length };
}
const own_c = (p) => [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];
function glassOf(G, i) {
  let yes = false;
  trisOf(G, i, (t, m) => {
    if (G.mats[m] && (G.mats[m].clear > 0.5 || /glass|glas\b/i.test(G.mats[m].name))) yes = true;
  });
  return yes;
}

/* How a lamp hangs or stands, and where its light comes from. */
export function lampKind(o, floor, h) {
  const bot = o.lo[1] - floor, top = o.hi[1] - floor, H = o.hi[1] - o.lo[1], w = Math.max(o.hi[0] - o.lo[0], o.hi[2] - o.lo[2]);
  const c = [(o.lo[0] + o.hi[0]) / 2, (o.lo[2] + o.hi[2]) / 2];
  let kind, y;
  if (top > h - 0.35) {
    if (w < 0.16 && H < 0.2) (kind = "spot"), (y = o.lo[1] - 0.01);
    else if (H < 0.2) (kind = "ceiling"), (y = o.lo[1] - 0.05);
    else (kind = "pendant"), (y = o.lo[1] + Math.min(0.25, w * 0.35));
  } else if (bot < 0.15 && H > 0.8) (kind = "floor"), (y = o.hi[1] - 0.16);
  else if (Math.min(o.hi[0] - o.lo[0], o.hi[2] - o.lo[2]) < 0.32 && bot > 0.6 && H < 0.6 && /wall|væg|sconce/i.test(o.name)) (kind = "wall"), (y = (o.lo[1] + o.hi[1]) / 2);
  else if (bot < 1.5) (kind = "table"), (y = o.hi[1] - Math.min(0.09, H * 0.3));
  else (kind = "wall"), (y = (o.lo[1] + o.hi[1]) / 2);
  return { kind, p: [c[0], y, c[1]] };
}

/* Pieces that stand together are one thing: a kitchen's cupboards, a sofa's modules. */
const TOGETHER = new Set(["sofa", "cabinet", "oven", "screen", "pc", "desk"]);
function grouped(list) {
  // one piece in the file is one thing: a copy on top of itself is drawn once, and the parts of a piece (a chair's
  // seat inside its frame, with the same name) go with it
  const base = (o) => String(o.raw || o.name).replace(/[\s._-]*\d+$/, "");
  const vol = (o) => (o.hi[0] - o.lo[0]) * (o.hi[1] - o.lo[1]) * (o.hi[2] - o.lo[2]);
  const same = (a, b) => [0, 1, 2].every((i) => Math.abs(a.lo[i] - b.lo[i]) < 0.03 && Math.abs(a.hi[i] - b.hi[i]) < 0.03);
  const within = (o, q) => [0, 1, 2].every((i) => o.lo[i] >= q.lo[i] - 0.02 && o.hi[i] <= q.hi[i] + 0.02);
  const once = [];
  for (const o of [...list].sort((a, b) => vol(b) - vol(a))) {
    const q = once.find((q) => q.room === o.room && base(q) === base(o) && (same(q, o) || within(o, q)));
    if (!q) once.push({ ...o, nodes: o.nodes.slice() });
    else if (!same(q, o)) (q.nodes.push(...o.nodes), (q.tris += o.tris));
  }
  list = list.map((o) => once.find((q) => q.id === o.id)).filter(Boolean);
  const out = [];
  for (const o of list) {
    if (!TOGETHER.has(o.kind)) {
      out.push(o);
      continue;
    }
    const tall = o.hi[1] - o.lo[1] > 1.5;
    const touch = (q) => q.kind === o.kind && q.room === o.room && (o.kind !== "cabinet" || q.tall === tall) && q.boxes.some((b) => o.lo[0] < b[2] + 0.06 && o.hi[0] > b[0] - 0.06 && o.lo[2] < b[3] + 0.06 && o.hi[2] > b[1] - 0.06);
    const hits = out.filter((q) => q.boxes && touch(q));
    const me = hits[0] || { ...o, nodes: [], boxes: [], tall, lo: o.lo.slice(), hi: o.hi.slice(), tris: 0 };
    if (!hits[0]) out.push(me);
    const join = (q) => {
      me.nodes.push(...q.nodes);
      me.boxes.push(...(q.boxes || [[q.lo[0], q.lo[2], q.hi[0], q.hi[2]]]));
      me.tris += q.tris;
      for (let a = 0; a < 3; a++) {
        me.lo[a] = Math.min(me.lo[a], q.lo[a]);
        me.hi[a] = Math.max(me.hi[a], q.hi[a]);
      }
    };
    join(o);
    for (const q of hits.slice(1)) {
      join(q);
      out.splice(out.indexOf(q), 1);
    }
  }
  // what is hidden in or stands on something else and is tiny goes with it
  const names = new Map();
  for (const o of out) {
    delete o.boxes;
    if (o.kind === "cabinet") o.name = o.tall ? "Højskabe" : "Skabe";
    const k = o.room + "|" + o.name, n = (names.get(k) || 0) + 1;
    names.set(k, n);
    if (n > 1) o.name += " " + n;
  }
  return out;
}

/* Two or more rooms drawn as one (a garage with the office built into it, a kitchen with its alcove): the outline of
   all of them together, as a list of points like a room's own. */
export function unionPts(polys) {
  const C = 0.05, all = polys.flat();
  const x0 = Math.min(...all.map((p) => p[0])) - 5 * C, z0 = Math.min(...all.map((p) => p[1])) - 5 * C;
  const nx = Math.ceil((Math.max(...all.map((p) => p[0])) - x0) / C) + 10, nz = Math.ceil((Math.max(...all.map((p) => p[1])) - z0) / C) + 10;
  const on = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C;
    if (polys.some((P) => inPts(x, z, P))) on[j * nx + i] = 1;
  }
  // the walls between them belong to the whole: close gaps up to a wall's thickness
  const grow = (src, v) => {
    const o = src.slice();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      if (src[j * nx + i] === v) continue;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const i2 = i + a, j2 = j + b;
        if (i2 >= 0 && j2 >= 0 && i2 < nx && j2 < nz && src[j2 * nx + i2] === v) {
          o[j * nx + i] = v;
          break;
        }
      }
    }
    return o;
  };
  let g = on;
  if (polys.length > 1) {
    for (let r = 0; r < 4; r++) g = grow(g, 1);
    for (let r = 0; r < 4; r++) g = grow(g, 0);
  }
  const at = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && g[j * nx + i];
  // the cells' outer edges, each going round its cell the same way, joined into loops
  const next = new Map(), key = (i, j) => i * 100003 + j;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (!at(i, j)) continue;
    if (!at(i, j - 1)) next.set(key(i, j), [i + 1, j]);
    if (!at(i + 1, j)) next.set(key(i + 1, j), [i + 1, j + 1]);
    if (!at(i, j + 1)) next.set(key(i + 1, j + 1), [i, j + 1]);
    if (!at(i - 1, j)) next.set(key(i, j + 1), [i, j]);
  }
  let best = [];
  const used = new Set();
  for (const k0 of next.keys()) {
    if (used.has(k0)) continue;
    const loop = [];
    let k = k0, i = Math.floor(k0 / 100003), j = k0 % 100003;
    while (!used.has(k) && next.has(k)) {
      used.add(k);
      loop.push([x0 + i * C, z0 + j * C]);
      [i, j] = next.get(k);
      k = key(i, j);
    }
    if (loop.length > best.length) best = loop;
  }
  // stairs back into straight (and slanting) sides, corners back onto the rooms' own corners
  const rdp = (P, a, b, eps, out) => {
    let m = -1, dm = 0;
    for (let i = a + 1; i < b; i++) {
      const d = distSeg(P[i][0], P[i][1], P[a], P[b]);
      if (d > dm) [dm, m] = [d, i];
    }
    if (dm > eps) {
      rdp(P, a, m, eps, out);
      rdp(P, m, b, eps, out);
    } else out.push(P[a]);
  };
  const out = [];
  rdp([...best, best[0]], 0, best.length, C * 1.3, out);
  return out.map((p) => {
    let q = p, d = C * 1.8;
    for (const c of all) {
      const e = Math.hypot(c[0] - p[0], c[1] - p[1]);
      if (e < d) [d, q] = [e, c];
    }
    return [q[0], q[1]];
  }).reduce((a, p) => (a.length && Math.hypot(p[0] - a[a.length - 1][0], p[1] - a[a.length - 1][1]) < 0.1 ? a : [...a, p]), []);
}
