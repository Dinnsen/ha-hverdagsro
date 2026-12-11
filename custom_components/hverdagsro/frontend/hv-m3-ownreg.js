/* Hverdagsro – the family's own models in the library (0.42): the small stored form ("HVLB") and the models read so
   far. Imported by the page (Husbyggeren, the pool) and by the 3D workers, so it holds no file readers (hv-m3-own.js).

     HVLB v1: "HVLB", u32 version, u32 parts, f32 × 3 the model's own size in metres (w, d, h); then per part:
              u8 × 3 its colour (sRGB), u8 0, u32 vertices, u16 × 3 per vertex (three a triangle) in the unit box
              x −0.5…0.5, y 0…1, z −0.5…0.5 (front +z, back −z).
     encodeOwn({ s, parts: [{ col: linear rgb, P: Float32Array unit box }] }) → ArrayBuffer
     decodeOwn(buf) → { s, parts: [{ col: linear rgb, tris: [[x, y, z] …] }] }
     setOwn(id, buf) keeps it (decoded and as it came, for the workers); ownOf(id) the decoded model or null. */
const MAGIC = 0x424c5648; // "HVLB" little endian

export function encodeOwn(m) {
  let size = 24;
  for (const p of m.parts) size += 8 + (p.P.length / 3) * 6 + ((p.P.length / 3) * 6) % 4;
  const buf = new ArrayBuffer(size), dv = new DataView(buf);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, 1, true);
  dv.setUint32(8, m.parts.length, true);
  for (let a = 0; a < 3; a++) dv.setFloat32(12 + a * 4, m.s[a], true);
  let at = 24;
  const q = (v, lo) => Math.max(0, Math.min(65535, Math.round((v - lo) * 65535)));
  for (const p of m.parts) {
    for (let a = 0; a < 3; a++) dv.setUint8(at + a, Math.max(0, Math.min(255, Math.round(Math.max(0, p.col[a]) ** (1 / 2.2) * 255))));
    const n = p.P.length / 3;
    dv.setUint32(at + 4, n, true);
    at += 8;
    for (let k = 0; k < n; k++) {
      dv.setUint16(at, q(p.P[k * 3], -0.5), true);
      dv.setUint16(at + 2, q(p.P[k * 3 + 1], 0), true);
      dv.setUint16(at + 4, q(p.P[k * 3 + 2], -0.5), true);
      at += 6;
    }
    at += (n * 6) % 4;
  }
  return buf;
}

export function decodeOwn(buf) {
  const dv = new DataView(buf);
  if (buf.byteLength < 24 || dv.getUint32(0, true) !== MAGIC || dv.getUint32(4, true) !== 1) throw new Error("not a model");
  const n = dv.getUint32(8, true), s = [0, 1, 2].map((a) => dv.getFloat32(12 + a * 4, true)), parts = [];
  let at = 24;
  for (let i = 0; i < n; i++) {
    if (at + 8 > buf.byteLength) throw new Error("broken model");
    const col = [0, 1, 2].map((a) => (dv.getUint8(at + a) / 255) ** 2.2), cnt = dv.getUint32(at + 4, true);
    at += 8;
    if (at + cnt * 6 > buf.byteLength) throw new Error("broken model");
    const tris = new Array(cnt);
    for (let k = 0; k < cnt; k++, at += 6) tris[k] = [dv.getUint16(at, true) / 65535 - 0.5, dv.getUint16(at + 2, true) / 65535, dv.getUint16(at + 4, true) / 65535 - 0.5];
    at += (cnt * 6) % 4;
    parts.push({ col, tris });
  }
  return { s, parts };
}

export const OWN = new Map(), RAW = new Map();
export function setOwn(id, buf) {
  if (OWN.has(id)) return OWN.get(id);
  const m = decodeOwn(buf);
  OWN.set(id, m);
  RAW.set(id, buf);
  return m;
}
export const ownOf = (id) => OWN.get(id) || null;
