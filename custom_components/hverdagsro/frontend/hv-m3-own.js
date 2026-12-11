/* Hverdagsro – reading a model file into the family's own library (0.42): .glb / .gltf, .obj (+ .mtl), .fbx (binary,
   as Revit, SketchUp and Blender save it) and .dxf (3D faces: 3DFACE, polyface and polygon meshes, MESH, also inside
   blocks). Plain arithmetic: it runs on the page and in the tests.

     readModel(files) → { parts: [{ col: linear rgb, P: Float32Array x,y,z × 3 a triangle }], unit, up, name }
       unit: metres per unit of the file (a guess when the file doesn't say), up: "y" | "z" (the file's up axis).
     shape(raw, { up, turn }) → { s: [w, d, h] metres, parts: [{ col, P }] in the unit box, tris }
       up: "y" | "z" | "x" which way is up, turn: quarter turns about up. Big models are made simpler (≤ BUDGET).
     thumbOf(model, w, h) → a picture of it (data URL) or "".
     OwnError.code: kind | empty | flat | acis | dxfbin | fbxtext | fbxold | inflate | gltfbin | packed | big | broken */
import { parseGlb, trisOf, textureColours } from "./hv-m3-glb.js";

export class OwnError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
export const BUDGET = 12000;
const MAX_TRIS = 4_000_000;
const GREY = [0.5, 0.5, 0.5].map((v) => v ** 2.2);
const lin = (c) => c.map((v) => Math.max(0, Math.min(1, v)) ** 2.2);
const extOf = (f) => (String(f.name || "").match(/\.([a-z0-9]+)$/i)?.[1] || "").toLowerCase();

/* parts collected by colour */
function collector() {
  const by = new Map();
  let n = 0;
  return {
    add(col, x0, y0, z0, x1, y1, z1, x2, y2, z2) {
      if (++n > MAX_TRIS) throw new OwnError("big");
      const k = col.map((v) => Math.round(v * 255)).join(",");
      let p = by.get(k);
      if (!p) by.set(k, (p = { col, a: [] }));
      p.a.push(x0, y0, z0, x1, y1, z1, x2, y2, z2);
    },
    parts: () => [...by.values()].map((p) => ({ col: p.col, P: Float32Array.from(p.a) })),
    count: () => n,
  };
}

export async function readModel(files) {
  files = [...(files || [])];
  const main = files.find((f) => ["glb", "gltf", "obj", "fbx", "dxf"].includes(extOf(f)));
  if (!main) throw new OwnError("kind");
  const ext = extOf(main), name = String(main.name || "").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 60);
  let out;
  if (ext === "glb") out = await fromGlb(await main.arrayBuffer());
  else if (ext === "gltf") out = await fromGltf(await main.text(), files);
  else if (ext === "obj") out = fromObj(await main.text(), await mtlOf(files));
  else if (ext === "fbx") out = await fromFbx(await main.arrayBuffer());
  else out = fromDxf(await main.arrayBuffer());
  if (!out.parts.length || !out.parts.some((p) => p.P.length)) throw new OwnError("empty");
  return { ...out, name };
}

/* ------------------------------------------------------------------ glTF */
async function fromGlb(buf) {
  let G;
  try {
    G = parseGlb(buf);
  } catch (err) {
    throw new OwnError(err?.code === "packed" ? "packed" : err?.code === "empty" ? "empty" : "broken");
  }
  try {
    await textureColours(G);
  } catch (err) {
    /* colours from the materials only */
  }
  const C = collector();
  for (const r of G.roots)
    trisOf(G, r, (P, mat) => {
      const m = G.mats[mat], col = m ? m.avg || m.c : GREY;
      for (let k = 0; k + 8 < P.length; k += 9) C.add(col, P[k], P[k + 1], P[k + 2], P[k + 3], P[k + 4], P[k + 5], P[k + 6], P[k + 7], P[k + 8]);
    });
  return { parts: C.parts(), unit: 1, up: "y" };
}
/* a .gltf with its buffer inside (data:) or picked with it (.bin): made into a .glb and read as one */
async function fromGltf(text, files) {
  let J;
  try {
    J = JSON.parse(text);
  } catch (err) {
    throw new OwnError("broken");
  }
  if ((J.buffers || []).length !== 1) throw new OwnError("gltfbin");
  const uri = String(J.buffers[0].uri || "");
  let bin;
  if (uri.startsWith("data:")) {
    const b64 = uri.slice(uri.indexOf(",") + 1), s = atob(b64);
    bin = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bin[i] = s.charCodeAt(i);
  } else {
    const want = decodeURIComponent(uri.split("/").pop() || "").toLowerCase();
    const f = files.find((x) => String(x.name || "").toLowerCase() === want) || files.find((x) => extOf(x) === "bin");
    if (!f) throw new OwnError("gltfbin");
    bin = new Uint8Array(await f.arrayBuffer());
  }
  delete J.buffers[0].uri;
  J.buffers[0].byteLength = bin.length;
  // pictures outside the file are left out (the colours of the materials are used)
  for (const img of J.images || []) if (img.uri) delete img.uri;
  const js = new TextEncoder().encode(JSON.stringify(J)), jl = Math.ceil(js.length / 4) * 4, bl = Math.ceil(bin.length / 4) * 4;
  const glb = new Uint8Array(12 + 8 + jl + 8 + bl), dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, glb.length, true);
  dv.setUint32(12, jl, true);
  dv.setUint32(16, 0x4e4f534a, true);
  glb.fill(0x20, 20, 20 + jl);
  glb.set(js, 20);
  dv.setUint32(20 + jl, bl, true);
  dv.setUint32(24 + jl, 0x004e4942, true);
  glb.set(bin, 28 + jl);
  return fromGlb(glb.buffer);
}

/* ------------------------------------------------------------------ OBJ (+ MTL) */
async function mtlOf(files) {
  const out = {};
  for (const f of files.filter((x) => extOf(x) === "mtl")) {
    let cur = null;
    for (const line of (await f.text()).split(/\r?\n/)) {
      const w = line.trim().split(/\s+/);
      if (w[0] === "newmtl") cur = out[w.slice(1).join(" ")] = { c: null };
      else if (cur && w[0] === "Kd" && w.length >= 4) cur.c = lin(w.slice(1, 4).map(Number));
      else if (cur && w[0] === "d" && +w[1] < 0.3) cur.clear = true;
    }
  }
  return out;
}
function fromObj(text, mtl) {
  const V = [], C = collector();
  let col = GREY;
  const at = (s) => {
    const i = parseInt(s, 10);
    return i < 0 ? V.length / 3 + i : i - 1;
  };
  for (const line of text.split(/\r?\n/)) {
    const c0 = line.charCodeAt(0);
    if (c0 === 118 && line.charCodeAt(1) === 32) {
      const w = line.trim().split(/\s+/);
      V.push(+w[1] || 0, +w[2] || 0, +w[3] || 0);
    } else if (c0 === 102 && line.charCodeAt(1) === 32) {
      const w = line.trim().split(/\s+/).slice(1).map(at);
      for (let k = 1; k + 1 < w.length; k++) {
        const a = w[0] * 3, b = w[k] * 3, d = w[k + 1] * 3;
        if (a < 0 || b < 0 || d < 0 || a >= V.length || b >= V.length || d >= V.length) continue;
        C.add(col, V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2], V[d], V[d + 1], V[d + 2]);
      }
    } else if (line.startsWith("usemtl")) col = mtl[line.slice(6).trim()]?.c || GREY;
  }
  return { parts: C.parts(), unit: 0, up: "y" };
}

/* ------------------------------------------------------------------ FBX (binary) */
async function inflate(bytes) {
  if (typeof DecompressionStream !== "function") throw new OwnError("inflate");
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
function fbxTree(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  const head = new TextDecoder().decode(u8.subarray(0, 20));
  if (!head.startsWith("Kaydara FBX Binary")) {
    if (/^\s*;\s*FBX|FBXHeaderExtension/.test(new TextDecoder().decode(u8.subarray(0, 400)))) throw new OwnError("fbxtext");
    throw new OwnError("broken");
  }
  const ver = dv.getUint32(23, true), big = ver >= 7500, hl = big ? 25 : 13;
  if (ver < 7000) throw new OwnError("fbxold");
  const td = new TextDecoder();
  const u64 = (o) => dv.getUint32(o, true) + dv.getUint32(o + 4, true) * 4294967296;
  const node = (o) => {
    const end = big ? u64(o) : dv.getUint32(o, true), np = big ? u64(o + 8) : dv.getUint32(o + 4, true);
    if (end === 0) return [null, o + hl];
    if (end > buf.byteLength || end <= o) throw new OwnError("broken");
    const nl = u8[o + (big ? 24 : 12)];
    let p = o + hl;
    const name = td.decode(u8.subarray(p, p + nl));
    p += nl;
    const props = [];
    for (let i = 0; i < np; i++) {
      const t = String.fromCharCode(u8[p++]);
      if (t === "Y") (props.push(dv.getInt16(p, true)), (p += 2));
      else if (t === "C") (props.push(!!u8[p]), (p += 1));
      else if (t === "I") (props.push(dv.getInt32(p, true)), (p += 4));
      else if (t === "F") (props.push(dv.getFloat32(p, true)), (p += 4));
      else if (t === "D") (props.push(dv.getFloat64(p, true)), (p += 8));
      else if (t === "L") (props.push(`${dv.getInt32(p + 4, true)}:${dv.getUint32(p, true)}`), (p += 8)); // ids: exact, as text
      else if ("fdlib".includes(t)) {
        const len = dv.getUint32(p, true), enc = dv.getUint32(p + 4, true), cl = dv.getUint32(p + 8, true);
        p += 12;
        props.push({ arr: t, len, enc, data: u8.subarray(p, p + cl) });
        p += cl;
      } else if (t === "S" || t === "R") {
        const len = dv.getUint32(p, true);
        p += 4;
        props.push(t === "S" ? td.decode(u8.subarray(p, p + len)) : null);
        p += len;
      } else throw new OwnError("broken");
    }
    const kids = [];
    while (p < end) {
      const [k, q] = node(p);
      p = q;
      if (!k) break;
      kids.push(k);
    }
    return [{ name, props, kids }, end];
  };
  const top = [];
  for (let p = 27; p + hl <= buf.byteLength; ) {
    const [k, q] = node(p);
    if (!k) break;
    top.push(k);
    p = q;
  }
  return top;
}
async function fbxArr(prop) {
  if (!prop || typeof prop !== "object" || !prop.arr) return [];
  const bytes = prop.enc === 1 ? await inflate(prop.data) : prop.data;
  const T = { f: Float32Array, d: Float64Array, i: Int32Array, l: Float64Array, b: Uint8Array }[prop.arr];
  const copy = bytes.slice(0, prop.len * (prop.arr === "l" || prop.arr === "d" ? 8 : prop.arr === "b" ? 1 : 4));
  if (prop.arr === "l") {
    const dv = new DataView(copy.buffer), o = new Float64Array(prop.len);
    for (let i = 0; i < prop.len; i++) o[i] = dv.getInt32(i * 8 + 4, true) * 4294967296 + dv.getUint32(i * 8, true);
    return o;
  }
  return new T(copy.buffer);
}
const kid = (n, name) => n?.kids.find((k) => k.name === name);
function p70(n) {
  const o = {};
  for (const p of kid(n, "Properties70")?.kids || []) if (p.name === "P") o[p.props[0]] = p.props.slice(4);
  return o;
}
const mat4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function trs(t, r, s) {
  // rotation in degrees, X then Y then Z (FBX's default order)
  const [x, y, z] = (r || [0, 0, 0]).map((v) => (v * Math.PI) / 180), cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  const R = [cy * cz, cy * sz, -sy, 0, sx * sy * cz - cx * sz, sx * sy * sz + cx * cz, sx * cy, 0, cx * sy * cz + sx * sz, cx * sy * sz - sx * cz, cx * cy, 0, 0, 0, 0, 1];
  const S = s || [1, 1, 1];
  for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) R[c * 4 + k] *= S[c];
  const T = t || [0, 0, 0];
  R[12] = T[0];
  R[13] = T[1];
  R[14] = T[2];
  return R;
}
async function fromFbx(buf) {
  const top = fbxTree(buf), G = p70(top.find((n) => n.name === "GlobalSettings"));
  const objs = top.find((n) => n.name === "Objects")?.kids || [], links = top.find((n) => n.name === "Connections")?.kids || [];
  const byId = new Map(objs.map((o) => [o.props[0], o]));
  const parent = new Map(), mats = new Map(), geos = new Map();
  for (const c of links) {
    if (c.name !== "C" || c.props[0] !== "OO") continue;
    const ch = byId.get(c.props[1]), pa = byId.get(c.props[2]);
    if (!ch) continue;
    if (ch.name === "Model" && pa?.name === "Model") parent.set(ch, pa);
    else if (ch.name === "Material" && pa?.name === "Model") (mats.get(pa) || mats.set(pa, []).get(pa)).push(ch);
    else if (ch.name === "Geometry" && pa?.name === "Model") (geos.get(pa) || geos.set(pa, []).get(pa)).push(ch);
  }
  const local = new Map();
  const loc = (m) => {
    if (!local.has(m)) {
      const P = p70(m);
      // T · Rpre · R · S (pivots and offsets left out: exporters for buildings leave them at 0)
      local.set(m, mul(trs(P["Lcl Translation"], P.PreRotation, null), trs(null, P["Lcl Rotation"], P["Lcl Scaling"])));
    }
    return local.get(m);
  };
  const world = (m) => {
    let M = loc(m), q = parent.get(m), d = 0;
    while (q && d++ < 64) ((M = mul(loc(q), M)), (q = parent.get(q)));
    return M;
  };
  const colOf = (mt) => {
    const P = p70(mt), c = P.DiffuseColor || P.Diffuse || null;
    return c && c.length >= 3 ? lin(c.slice(0, 3)) : GREY;
  };
  const C = collector();
  for (const [model, gs] of geos) {
    const P = p70(model);
    const M = mul(world(model), trs(P.GeometricTranslation, P.GeometricRotation, P.GeometricScaling)), ms = mats.get(model) || [];
    for (const g of gs) {
      const V = await fbxArr(kid(g, "Vertices")?.props[0]), I = await fbxArr(kid(g, "PolygonVertexIndex")?.props[0]);
      if (!V.length || !I.length) continue;
      const lm = kid(g, "LayerElementMaterial"), all = !lm || kid(lm, "MappingInformationType")?.props[0] === "AllSame";
      const per = lm ? await fbxArr(kid(lm, "Materials")?.props[0]) : [];
      const W = new Float64Array(V.length);
      for (let k = 0; k + 2 < V.length; k += 3) for (let a = 0; a < 3; a++) W[k + a] = M[a] * V[k] + M[4 + a] * V[k + 1] + M[8 + a] * V[k + 2] + M[12 + a];
      let poly = [], pi = 0;
      for (let k = 0; k < I.length; k++) {
        const v = I[k] < 0 ? ~I[k] : I[k];
        poly.push(v * 3);
        if (I[k] < 0) {
          const mi = all ? per[0] || 0 : per[pi] || 0, col = ms[mi] ? colOf(ms[mi]) : GREY;
          for (let j = 1; j + 1 < poly.length; j++) {
            const a = poly[0], b = poly[j], c = poly[j + 1];
            if (c + 2 >= W.length || b + 2 >= W.length || a + 2 >= W.length) continue;
            C.add(col, W[a], W[a + 1], W[a + 2], W[b], W[b + 1], W[b + 2], W[c], W[c + 1], W[c + 2]);
          }
          poly = [];
          pi++;
        }
      }
    }
  }
  const usf = +(G.UnitScaleFactor?.[0] || 1);
  return { parts: C.parts(), unit: usf / 100, up: G.UpAxis?.[0] === 2 ? "z" : "y" };
}

/* ------------------------------------------------------------------ DXF (text) */
/* AutoCAD's colour index: 1–9 named, 10–249 hues in steps of 15° (odd: lighter), 250–255 greys */
export function aci(i) {
  const base = [null, [255, 0, 0], [255, 255, 0], [0, 255, 0], [0, 255, 255], [0, 0, 255], [255, 0, 255], [235, 235, 235], [128, 128, 128], [192, 192, 192]];
  if (i >= 1 && i <= 9) return base[i];
  if (i >= 250 && i <= 255) {
    const g = [51, 91, 132, 173, 214, 255][i - 250];
    return [g, g, g];
  }
  if (i >= 10 && i <= 249) {
    const h = ((Math.floor(i / 10) - 1) * 15) / 60, v = [1, 1, 0.8, 0.8, 0.6, 0.6, 0.5, 0.5, 0.3, 0.3][i % 10], s = i % 2 ? 0.5 : 1;
    const f = (n) => {
      const k = (n + h) % 6;
      return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))));
    };
    return [f(5), f(3), f(1)];
  }
  return [235, 235, 235];
}
const rgbLin = (c) => lin(c.map((v) => v / 255));
function fromDxf(buf) {
  const u8 = new Uint8Array(buf);
  if (new TextDecoder().decode(u8.subarray(0, 22)).startsWith("AutoCAD Binary DXF")) throw new OwnError("dxfbin");
  const lines = new TextDecoder("latin1").decode(u8).split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const c = parseInt(lines[i], 10);
    if (Number.isNaN(c)) {
      i--;
      continue;
    }
    pairs.push([c, lines[i + 1].trim()]);
  }
  // sections → entities (each a type and its codes; repeated codes kept in order)
  const layers = {}, blocks = {}, ents = [];
  let unit = 0, sec = "", cur = null, blk = null, inLayer = false, lay = null;
  const flush = () => {
    if (!cur) return;
    if (sec === "BLOCKS" && blk && cur.t !== "BLOCK" && cur.t !== "ENDBLK") blk.ents.push(cur);
    else if (sec === "ENTITIES") ents.push(cur);
    cur = null;
  };
  for (let i = 0; i < pairs.length; i++) {
    const [c, v] = pairs[i];
    if (c === 0) {
      flush();
      if (lay) (layers[lay.name] = lay), (lay = null);
      if (v === "SECTION") {
        sec = pairs[i + 1]?.[1] || "";
        i++;
        continue;
      }
      if (v === "ENDSEC") {
        sec = "";
        continue;
      }
      if (sec === "TABLES") {
        if (v === "TABLE") inLayer = pairs[i + 1]?.[1] === "LAYER";
        else if (v === "LAYER" && inLayer) lay = { name: "", col: 7, tc: null };
        continue;
      }
      if (sec === "BLOCKS" && v === "BLOCK") blk = { name: "", base: [0, 0, 0], ents: [] };
      if (sec === "BLOCKS" && v === "ENDBLK") {
        if (blk?.name) blocks[blk.name] = blk;
        blk = null;
      }
      if (sec === "ENTITIES" || sec === "BLOCKS") cur = { t: v, c: [] };
      continue;
    }
    if (sec === "HEADER" && v === "$INSUNITS") {
      const n = parseInt(pairs[i + 1]?.[1], 10);
      unit = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 14: 0.1 }[n] || 0;
      continue;
    }
    if (lay) {
      if (c === 2) lay.name = v;
      else if (c === 62) lay.col = Math.abs(parseInt(v, 10)) || 7;
      else if (c === 420) lay.tc = parseInt(v, 10);
      continue;
    }
    if (cur) {
      cur.c.push([c, v]);
      if (cur.t === "BLOCK" && blk) {
        if (c === 2) blk.name = v;
        else if (c === 10) blk.base[0] = +v;
        else if (c === 20) blk.base[1] = +v;
        else if (c === 30) blk.base[2] = +v;
      }
    }
  }
  flush();

  const C = collector();
  let faces = 0, flat = 0, acis = 0;
  const get = (e, code, d = 0) => {
    const p = e.c.find((x) => x[0] === code);
    return p ? +p[1] : d;
  };
  const colourOf = (e, inherit) => {
    const tc = e.c.find((x) => x[0] === 420);
    if (tc) {
      const n = parseInt(tc[1], 10);
      return rgbLin([(n >> 16) & 255, (n >> 8) & 255, n & 255]);
    }
    const ci = e.c.find((x) => x[0] === 62), L = layers[e.c.find((x) => x[0] === 8)?.[1] || "0"];
    const idx = ci ? parseInt(ci[1], 10) : 256;
    if (idx === 0 && inherit) return inherit;
    if (idx === 256 || idx === 0 || !ci) {
      if (L?.tc != null) return rgbLin([(L.tc >> 16) & 255, (L.tc >> 8) & 255, L.tc & 255]);
      return rgbLin(aci(L ? L.col : 7));
    }
    return rgbLin(aci(Math.abs(idx)));
  };
  const tri = (M, col, a, b, d) => {
    const P = (p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
    const A = P(a), B = P(b), D = P(d);
    C.add(col, ...A, ...B, ...D);
    faces++;
  };
  const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9 && Math.abs(a[2] - b[2]) < 1e-9;
  const walk = (list, M, inherit, depth) => {
    for (let k = 0; k < list.length; k++) {
      const e = list[k], col = () => colourOf(e, inherit);
      if (e.t === "3DFACE") {
        const p = [0, 1, 2, 3].map((j) => [get(e, 10 + j), get(e, 20 + j), get(e, 30 + j)]);
        const c = col();
        tri(M, c, p[0], p[1], p[2]);
        if (!same(p[2], p[3])) tri(M, c, p[0], p[2], p[3]);
      } else if (e.t === "POLYLINE") {
        const fl = get(e, 70), verts = [];
        let j = k + 1;
        for (; j < list.length && list[j].t === "VERTEX"; j++) verts.push(list[j]);
        if (list[j]?.t === "SEQEND") k = j;
        else k = j - 1;
        const c = col();
        if (fl & 64) {
          const pos = verts.filter((v) => (get(v, 70) & 192) === 192).map((v) => [get(v, 10), get(v, 20), get(v, 30)]);
          for (const v of verts) {
            if ((get(v, 70) & 192) !== 128) continue;
            const ix = [71, 72, 73, 74].map((q) => Math.abs(get(v, q))).filter((q) => q > 0).map((q) => pos[q - 1]).filter(Boolean);
            for (let t = 1; t + 1 < ix.length; t++) tri(M, c, ix[0], ix[t], ix[t + 1]);
          }
        } else if (fl & 16) {
          const m = get(e, 71), n = get(e, 72), pos = verts.map((v) => [get(v, 10), get(v, 20), get(v, 30)]);
          const cm = fl & 1, cn = fl & 32;
          for (let a = 0; a < (cm ? m : m - 1); a++)
            for (let b = 0; b < (cn ? n : n - 1); b++) {
              const P = (i, q) => pos[(i % m) * n + (q % n)];
              if (P(a, b) && P(a + 1, b) && P(a + 1, b + 1) && P(a, b + 1)) (tri(M, c, P(a, b), P(a + 1, b), P(a + 1, b + 1)), tri(M, c, P(a, b), P(a + 1, b + 1), P(a, b + 1)));
            }
        } else flat++;
      } else if (e.t === "MESH") {
        const pos = [], fl = [];
        let mode = "", left = 0, v = null;
        for (const [code, val] of e.c) {
          if (code === 92 && !mode) ((mode = "v"), (left = +val));
          else if (mode === "v" && left > 0 && code === 10) v = [+val, 0, 0];
          else if (mode === "v" && v && code === 20) v[1] = +val;
          else if (mode === "v" && v && code === 30) {
            v[2] = +val;
            pos.push(v);
            v = null;
            if (--left === 0) mode = "vdone";
          } else if (code === 93 && mode === "vdone") ((mode = "f"), (left = +val));
          else if (mode === "f" && code === 90 && left > 0) (fl.push(+val), left--);
          else if (mode === "f" && left === 0) break;
        }
        const c = col();
        for (let i = 0; i < fl.length; ) {
          const n = fl[i], ix = fl.slice(i + 1, i + 1 + n).map((q) => pos[q]).filter(Boolean);
          for (let t = 1; t + 1 < ix.length; t++) tri(M, c, ix[0], ix[t], ix[t + 1]);
          i += n + 1;
        }
      } else if (e.t === "INSERT") {
        const b = blocks[e.c.find((x) => x[0] === 2)?.[1]];
        if (!b || depth > 8) continue;
        const r = (get(e, 50) * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r), sx = get(e, 41, 1), sy = get(e, 42, 1), sz = get(e, 43, 1);
        const ins = [get(e, 10), get(e, 20), get(e, 30)];
        // P' = ins + Rz · S · (P − base)
        const L = [cs * sx, sn * sx, 0, 0, -sn * sy, cs * sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1];
        L[12] = ins[0] - (L[0] * b.base[0] + L[4] * b.base[1]);
        L[13] = ins[1] - (L[1] * b.base[0] + L[5] * b.base[1]);
        L[14] = ins[2] - sz * b.base[2];
        walk(b.ents, mul(M, L), col(), depth + 1);
      } else if (e.t === "3DSOLID" || e.t === "BODY" || e.t === "REGION" || e.t === "SURFACE") acis++;
      else if (["LINE", "LWPOLYLINE", "ARC", "CIRCLE", "SPLINE", "ELLIPSE", "HATCH", "SOLID", "TEXT", "MTEXT"].includes(e.t)) flat++;
    }
  };
  walk(ents, mat4(), null, 0);
  if (!faces) throw new OwnError(acis ? "acis" : flat ? "flat" : "empty");
  return { parts: C.parts(), unit, up: "z" };
}

/* ------------------------------------------------------------------ into the unit box */
const AXES = { y: (x, y, z) => [x, y, z], z: (x, y, z) => [x, z, -y], x: (x, y, z) => [-y, x, z] };
export function shape(raw, o = {}) {
  const up = AXES[o.up || raw.up || "y"] || AXES.y, turn = (((o.turn || 0) % 4) + 4) % 4;
  const rot = (p) => {
    let [x, y, z] = up(p[0], p[1], p[2]);
    for (let i = 0; i < turn; i++) [x, z] = [-z, x];
    return [x, y, z];
  };
  const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30];
  const parts = raw.parts.map((p) => {
    const Q = new Float32Array(p.P.length);
    for (let k = 0; k < p.P.length; k += 3) {
      const q = rot([p.P[k], p.P[k + 1], p.P[k + 2]]);
      for (let a = 0; a < 3; a++) {
        Q[k + a] = q[a];
        if (q[a] < lo[a]) lo[a] = q[a];
        if (q[a] > hi[a]) hi[a] = q[a];
      }
    }
    return { col: p.col, P: Q };
  });
  const ext = [0, 1, 2].map((a) => Math.max(1e-9, hi[a] - lo[a]));
  // metres: what the file says, else a guess from the size (a piece of furniture is 0,1–5 m)
  const big = Math.max(...ext);
  const unit = raw.unit || (big > 2000 ? 0.001 : big > 20 ? 0.01 : 1);
  const s = [ext[0] * unit, ext[2] * unit, ext[1] * unit].map((v) => +Math.max(0.02, Math.min(20, v)).toFixed(3));
  for (const p of parts)
    for (let k = 0; k < p.P.length; k += 3) {
      p.P[k] = (p.P[k] - lo[0]) / ext[0] - 0.5;
      p.P[k + 1] = (p.P[k + 1] - lo[1]) / ext[1];
      p.P[k + 2] = (p.P[k + 2] - lo[2]) / ext[2] - 0.5;
    }
  const total = parts.reduce((a, p) => a + p.P.length / 9, 0);
  const out = total > BUDGET ? simpler(parts, BUDGET) : parts.map((p) => ({ col: p.col, P: clean(p.P) }));
  return { s, parts: out.filter((p) => p.P.length), tris: out.reduce((a, p) => a + p.P.length / 9, 0) };
}
/* without triangles that have no area */
function clean(P) {
  const o = [];
  for (let k = 0; k + 8 < P.length; k += 9) {
    const ux = P[k + 3] - P[k], uy = P[k + 4] - P[k + 1], uz = P[k + 5] - P[k + 2], vx = P[k + 6] - P[k], vy = P[k + 7] - P[k + 1], vz = P[k + 8] - P[k + 2];
    const n = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (n > 1e-10) for (let j = 0; j < 9; j++) o.push(P[k + j]);
  }
  return Float32Array.from(o);
}
/* fewer triangles: corners in the same little cell become one (each cell's average), flat and twice-drawn ones go */
function simpler(parts, budget) {
  let g = 256, best = null;
  for (let tries = 0; tries < 12; tries++) {
    const res = cluster(parts, g);
    const n = res.reduce((a, p) => a + p.P.length / 9, 0);
    best = res;
    if (n <= budget) break;
    g = Math.max(8, Math.floor(g * Math.sqrt(budget / n) * 0.95));
  }
  return best;
}
function cluster(parts, g) {
  const cell = (v, lo) => Math.max(0, Math.min(g - 1, Math.floor((v - lo) * g)));
  const sum = new Map();
  const key = (x, y, z) => (cell(x, -0.5) * g + cell(y, 0)) * g + cell(z, -0.5);
  for (const p of parts)
    for (let k = 0; k < p.P.length; k += 3) {
      const id = key(p.P[k], p.P[k + 1], p.P[k + 2]);
      let s = sum.get(id);
      if (!s) sum.set(id, (s = [0, 0, 0, 0]));
      s[0] += p.P[k];
      s[1] += p.P[k + 1];
      s[2] += p.P[k + 2];
      s[3]++;
    }
  return parts.map((p) => {
    const seen = new Set(), o = [];
    for (let k = 0; k + 8 < p.P.length; k += 9) {
      const a = key(p.P[k], p.P[k + 1], p.P[k + 2]), b = key(p.P[k + 3], p.P[k + 4], p.P[k + 5]), c = key(p.P[k + 6], p.P[k + 7], p.P[k + 8]);
      if (a === b || b === c || a === c) continue;
      const tk = [a, b, c].sort((x, y) => x - y).join(",");
      if (seen.has(tk)) continue;
      seen.add(tk);
      for (const id of [a, b, c]) {
        const s = sum.get(id);
        o.push(s[0] / s[3], s[1] / s[3], s[2] / s[3]);
      }
    }
    return { col: p.col, P: clean(o) };
  });
}

/* ------------------------------------------------------------------ a picture */
/* the model seen from the front, a little from the right and above; triangles painted back to front, lit from above */
export function thumbOf(m, W = 120, H = 100) {
  if (typeof document === "undefined") return "";
  const cv = document.createElement("canvas");
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  const cx = cv.getContext("2d");
  if (!cx) return "";
  const s = m.s || [1, 1, 1], ya = -0.6, pa = 0.5, cy = Math.cos(ya), sy = Math.sin(ya), cp = Math.cos(pa), sp = Math.sin(pa);
  const L = [0.35, 0.85, 0.4], ll = Math.hypot(...L);
  const list = [];
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const p of m.parts) {
    const T = p.tris || null, P = p.P || null, n = T ? T.length : P.length / 3;
    const at = (i) => (T ? T[i] : [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
    for (let i = 0; i + 2 < n; i += 3) {
      const q = [at(i), at(i + 1), at(i + 2)].map(([x, y, z]) => [x * s[0], y * s[2], z * s[1]]);
      const u = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], v = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]];
      const nr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], nl = Math.hypot(...nr) || 1;
      const lit = 0.45 + 0.55 * Math.abs((nr[0] * L[0] + nr[1] * L[1] + nr[2] * L[2]) / nl / ll);
      const sc = q.map(([x, y, z]) => {
        const rx = x * cy - z * sy, rz = x * sy + z * cy;
        return [rx, -(y * cp - rz * sp), y * sp + rz * cp];
      });
      for (const [a, b] of sc) ((x0 = Math.min(x0, a)), (x1 = Math.max(x1, a)), (y0 = Math.min(y0, b)), (y1 = Math.max(y1, b)));
      list.push([sc, (sc[0][2] + sc[1][2] + sc[2][2]) / 3, p.col.map((c) => Math.round(255 * Math.min(1, c * lit) ** (1 / 2.2)))]);
    }
  }
  if (!list.length) return "";
  list.sort((a, b) => a[1] - b[1]);
  const k = Math.min((cv.width * 0.86) / Math.max(1e-6, x1 - x0), (cv.height * 0.86) / Math.max(1e-6, y1 - y0));
  const ox = cv.width / 2 - ((x0 + x1) / 2) * k, oy = cv.height / 2 - ((y0 + y1) / 2) * k;
  for (const [sc, , c] of list) {
    cx.fillStyle = cx.strokeStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
    cx.lineWidth = 0.6;
    cx.beginPath();
    cx.moveTo(ox + sc[0][0] * k, oy + sc[0][1] * k);
    cx.lineTo(ox + sc[1][0] * k, oy + sc[1][1] * k);
    cx.lineTo(ox + sc[2][0] * k, oy + sc[2][1] * k);
    cx.closePath();
    cx.fill();
    cx.stroke();
  }
  return cv.toDataURL("image/png");
}
