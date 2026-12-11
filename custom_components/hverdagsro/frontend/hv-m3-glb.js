/* Hverdagsro – reading a 3D model of a house (.glb, glTF 2.0). Plain arithmetic, no page needed: it runs in the import's
   worker and in the tests.

     parseGlb(buffer) → { J, nodes: [{ i, name, parent, kids, M, lo, hi, tris, parts }], roots, mats }
       nodes: every node with its place in the house (M: 4×4, column by column, as glTF has it), its box (metres, y up)
              and how many triangles it and its children have; parts: what is drawn in the node itself.
     trisOf(G, node, each)  each(Float32Array of x,y,z × 3 per triangle, material index) for the node and its children.
     GlbError.code: notglb | version | packed | broken | empty */
export class GlbError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const PACKED = ["KHR_draco_mesh_compression", "EXT_meshopt_compression"];

const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function localOf(n) {
  if (Array.isArray(n.matrix) && n.matrix.length === 16) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

export function parseGlb(buf) {
  if (!buf || buf.byteLength < 20) throw new GlbError("notglb");
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new GlbError("notglb");
  if (dv.getUint32(4, true) !== 2) throw new GlbError("version");
  let J = null, bin = null;
  for (let at = 12; at + 8 <= buf.byteLength; ) {
    const len = dv.getUint32(at, true), kind = dv.getUint32(at + 4, true);
    if (at + 8 + len > buf.byteLength) throw new GlbError("broken");
    if (kind === 0x4e4f534a) {
      try {
        J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, at + 8, len)));
      } catch (err) {
        throw new GlbError("broken");
      }
    } else if (kind === 0x004e4942 && bin == null) bin = at + 8;
    at += 8 + len + ((4 - (len % 4)) % 4);
  }
  if (!J) throw new GlbError("broken");
  if ([...(J.extensionsRequired || []), ...(J.extensionsUsed || [])].some((x) => PACKED.includes(x))) throw new GlbError("packed");
  if (!Array.isArray(J.nodes) || !Array.isArray(J.meshes) || bin == null) throw new GlbError("empty");

  const acc = (i) => {
    const a = J.accessors?.[i], bv = a && J.bufferViews?.[a.bufferView], T = a && TYPES[a.componentType], n = a && NUM[a.type];
    if (!a || !bv || !T || !n) throw new GlbError("broken");
    const off = bin + (bv.byteOffset || 0) + (a.byteOffset || 0), size = T.BYTES_PER_ELEMENT, st = bv.byteStride || 0;
    if (off + (st || size * n) * (a.count - 1) + size * n > buf.byteLength) throw new GlbError("broken");
    let out;
    if (st && st !== size * n) {
      out = new T(a.count * n);
      const get = { 5120: "getInt8", 5121: "getUint8", 5122: "getInt16", 5123: "getUint16", 5125: "getUint32", 5126: "getFloat32" }[a.componentType];
      for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = dv[get](off + k * st + c * size, true);
    } else out = off % size ? new T(buf.slice(off, off + a.count * n * size)) : new T(buf, off, a.count * n);
    if (a.normalized && NORM[a.componentType]) out = Float32Array.from(out, (v) => Math.max(-1, v / NORM[a.componentType]));
    return out;
  };

  const nodes = J.nodes.map((n, i) => ({ i, name: String(n.name || ""), parent: -1, kids: Array.isArray(n.children) ? n.children.filter((c) => J.nodes[c]) : [], M: ID, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], tris: 0, parts: [] }));
  for (const n of nodes) for (const c of n.kids) nodes[c].parent = n.i;
  const scene = J.scenes?.[J.scene ?? 0];
  const roots = (scene?.nodes || nodes.filter((n) => n.parent < 0).map((n) => n.i)).filter((i) => nodes[i]);
  const seen = new Set();
  const visit = (i, M, depth) => {
    const n = nodes[i];
    if (seen.has(i) || depth > 200) return;
    seen.add(i);
    n.M = mul(M, localOf(J.nodes[i]));
    for (const p of J.meshes[J.nodes[i].mesh]?.primitives || []) {
      const pa = J.accessors?.[p.attributes?.POSITION];
      if ((p.mode ?? 4) !== 4 || !pa) continue;
      const tris = Math.floor((p.indices != null ? J.accessors[p.indices]?.count || 0 : pa.count) / 3);
      if (!tris) continue;
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      if (pa.min && pa.max && !pa.normalized) {
        for (let c = 0; c < 8; c++) {
          const q = [c & 1 ? pa.max[0] : pa.min[0], c & 2 ? pa.max[1] : pa.min[1], c & 4 ? pa.max[2] : pa.min[2]];
          for (let a = 0; a < 3; a++) {
            const v = n.M[a] * q[0] + n.M[4 + a] * q[1] + n.M[8 + a] * q[2] + n.M[12 + a];
            if (v < lo[a]) lo[a] = v;
            if (v > hi[a]) hi[a] = v;
          }
        }
      } else {
        const P = acc(p.attributes.POSITION);
        for (let k = 0; k < P.length; k += 3) for (let a = 0; a < 3; a++) {
          const v = n.M[a] * P[k] + n.M[4 + a] * P[k + 1] + n.M[8 + a] * P[k + 2] + n.M[12 + a];
          if (v < lo[a]) lo[a] = v;
          if (v > hi[a]) hi[a] = v;
        }
      }
      n.parts.push({ pos: p.attributes.POSITION, ix: p.indices ?? -1, mat: p.material ?? -1, tris, lo, hi });
      n.tris += tris;
      for (let a = 0; a < 3; a++) {
        n.lo[a] = Math.min(n.lo[a], lo[a]);
        n.hi[a] = Math.max(n.hi[a], hi[a]);
      }
    }
    for (const c of n.kids) {
      visit(c, n.M, depth + 1);
      n.tris += nodes[c].tris;
      for (let a = 0; a < 3; a++) {
        n.lo[a] = Math.min(n.lo[a], nodes[c].lo[a]);
        n.hi[a] = Math.max(n.hi[a], nodes[c].hi[a]);
      }
    }
  };
  for (const r of roots) visit(r, ID, 0);
  if (!nodes.some((n) => n.parts.length)) throw new GlbError("empty");

  // a material's colour (linear), how clear it is and whether it is metal; pictures are averaged in by the worker (tex)
  const mats = (J.materials || []).map((m, i) => {
    const pb = m.pbrMetallicRoughness || {}, x = m.extensions || {};
    const f = pb.baseColorFactor || [1, 1, 1, 1];
    const alpha = m.alphaMode === "BLEND" ? f[3] ?? 1 : 1;
    return { i, name: String(m.name || ""), c: [f[0], f[1], f[2]], clear: Math.max(x.KHR_materials_transmission?.transmissionFactor || 0, 1 - alpha), metal: pb.metallicFactor ?? (pb.metallicRoughnessTexture ? 0 : 0), tex: J.textures?.[pb.baseColorTexture?.index]?.source ?? -1 };
  });
  return { J, buf, bin, nodes, roots, mats, acc };
}

/* Every triangle of a node (and its children) in the house's own metres. */
export function trisOf(G, i, each, skip = null) {
  const st = [i];
  while (st.length) {
    const n = G.nodes[st.pop()];
    if (!n || (skip && skip(n))) continue;
    for (const p of n.parts) {
      const P = G.acc(p.pos), X = p.ix >= 0 ? G.acc(p.ix) : null, m = n.M, cnt = p.tris * 3, out = new Float32Array(cnt * 3);
      for (let k = 0; k < cnt; k++) {
        const v = (X ? X[k] : k) * 3, x = P[v], y = P[v + 1], z = P[v + 2];
        out[k * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
        out[k * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        out[k * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      }
      each(out, p.mat);
    }
    st.push(...n.kids);
  }
}

/* The colour of each material whose colour is a picture: the picture's average, in the browser (a worker can do it). */
export async function textureColours(G, progress = () => {}) {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") return 0;
  const cv = new OffscreenCanvas(8, 8), cx = cv.getContext("2d", { willReadFrequently: true });
  if (!cx) return 0;
  const memo = new Map(), list = G.mats.filter((m) => m.tex >= 0);
  let done = 0;
  for (const m of list) {
    const img = G.J.images?.[m.tex];
    let c = memo.get(m.tex);
    if (c === undefined && img && img.bufferView != null) {
      c = null;
      try {
        const bv = G.J.bufferViews[img.bufferView], bytes = new Uint8Array(G.buf, G.bin + (bv.byteOffset || 0), bv.byteLength);
        const bmp = await createImageBitmap(new Blob([bytes], { type: img.mimeType || "image/png" }));
        cx.clearRect(0, 0, 8, 8);
        cx.drawImage(bmp, 0, 0, 8, 8);
        bmp.close?.();
        const d = cx.getImageData(0, 0, 8, 8).data, s = [0, 0, 0];
        let n = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 8) continue;
          for (let a = 0; a < 3; a++) s[a] += (d[i + a] / 255) ** 2.2;
          n++;
        }
        if (n) c = s.map((v) => v / n);
      } catch (err) {
        c = null;
      }
      memo.set(m.tex, c);
    }
    if (c) m.avg = [c[0] * m.c[0], c[1] * m.c[1], c[2] * m.c[2]];
    if (++done % 50 === 0) progress(done / list.length);
  }
  return memo.size;
}
