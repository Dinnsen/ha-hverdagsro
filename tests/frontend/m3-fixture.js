/* A small made-up 3D house for the tests of the 3D house (0.38.0): two rooms side by side (a door between them), a
   window, a sofa, a table, a pendant and a floor lamp – built here as a glTF 2 binary (.glb). No real house data.
   The house: x 0–8 m, z 0–5 m, walls 0.2 m thick and 2.5 m high, the wall between the rooms at x = 4.
   Works in node and in the browser. */
const MAT = { paint: 0, glass: 1, fabric: 2, wood: 3, metal: 4 };

function box(lo, hi) {
  const [x0, y0, z0] = lo, [x1, y1, z1] = hi;
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
  // each face its own corners, wound to face out
  const faces = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  const pos = [], idx = [];
  for (const f of faces) {
    const b = pos.length / 3;
    for (const k of f) pos.push(...v[k]);
    idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  return { pos, idx };
}

export function boxHouseGlb() {
  const nodes = [], meshes = [], accessors = [], views = [];
  const bins = [];
  let off = 0;
  const addMesh = (name, parts) => {
    const prims = parts.map(([lo, hi, mat]) => {
      const { pos, idx } = box(lo, hi);
      const pb = new Float32Array(pos), ib = new Uint16Array(idx);
      const mn = [0, 1, 2].map((a) => Math.min(...pos.filter((_, i) => i % 3 === a))), mx = [0, 1, 2].map((a) => Math.max(...pos.filter((_, i) => i % 3 === a)));
      views.push({ buffer: 0, byteOffset: off, byteLength: pb.byteLength });
      bins.push(new Uint8Array(pb.buffer));
      off += pb.byteLength;
      accessors.push({ bufferView: views.length - 1, componentType: 5126, count: pos.length / 3, type: "VEC3", min: mn, max: mx });
      const pa = accessors.length - 1;
      const pad = (4 - (ib.byteLength % 4)) % 4;
      views.push({ buffer: 0, byteOffset: off, byteLength: ib.byteLength });
      bins.push(new Uint8Array(ib.buffer));
      if (pad) bins.push(new Uint8Array(pad));
      off += ib.byteLength + pad;
      accessors.push({ bufferView: views.length - 1, componentType: 5123, count: idx.length, type: "SCALAR" });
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
  const H = 2.5, T = 0.2;
  const walls = group("Walls", [
    addMesh("Basic Wall North", [[[-T, 0, -T], [8 + T, H, 0], "paint"]]),
    addMesh("Basic Wall South", [[[-T, 0, 5], [8 + T, H, 5 + T], "paint"]]),
    addMesh("Basic Wall West", [[[-T, 0, 0], [0, H, 5], "paint"]]),
    addMesh("Basic Wall East", [[[8, 0, 0], [8 + T, H, 5], "paint"]]),
    addMesh("Basic Wall Inner", [[[4, 0, 0], [4.1, H, 2], "paint"], [[4, 0, 2.9], [4.1, H, 5], "paint"], [[4, 2.1, 2], [4.1, H, 2.9], "paint"]]),
  ]);
  const floors = group("Floors", [addMesh("Floor slab", [[[-T, -0.2, -T], [8 + T, 0, 5 + T], "wood"]])]);
  const windows = group("Windows", [addMesh("Window 1200", [[[1, 0.9, -0.15], [2.2, 2.1, -0.12], "metal"], [[1.05, 0.95, -0.12], [2.15, 2.05, -0.1], "glass"]])]);
  const lamps = group("Lighting Fixtures", [
    addMesh("Pendant lamp", [[[1.99, 2.0, 2.49], [2.01, H, 2.51], "metal"], [[1.8, 1.8, 2.3], [2.2, 2.0, 2.7], "paint"]]),
    addMesh("Floor lamp", [[[6.9, 0, 3.9], [7.1, 0.05, 4.1], "metal"], [[6.98, 0, 3.98], [7.02, 1.3, 4.02], "metal"], [[6.8, 1.3, 3.8], [7.2, 1.55, 4.2], "paint"]]),
  ]);
  const furn = group("Furniture", [
    addMesh("Sofa 3 seats", [[[1, 0, 3.9], [3.2, 0.42, 4.8], "fabric"], [[1, 0.42, 4.6], [3.2, 0.85, 4.8], "fabric"]]),
    addMesh("Dining table", [[[5.4, 0.7, 1], [7, 0.75, 1.9], "wood"], [[5.45, 0, 1.05], [5.5, 0.7, 1.1], "metal"], [[6.9, 0, 1.8], [6.95, 0.7, 1.85], "metal"]]),
  ]);
  const root = group("House", [walls, floors, windows, lamps, furn]);
  const bin = new Uint8Array(off);
  let at = 0;
  for (const b of bins) {
    bin.set(b, at);
    at += b.byteLength;
  }
  const gltf = {
    asset: { version: "2.0", generator: "Hverdagsro tests" },
    scene: 0,
    scenes: [{ nodes: [root] }],
    nodes,
    meshes,
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: off }],
    materials: [
      { name: "Paint White", pbrMetallicRoughness: { baseColorFactor: [0.9, 0.9, 0.88, 1] } },
      { name: "Glass", alphaMode: "BLEND", pbrMetallicRoughness: { baseColorFactor: [0.6, 0.7, 0.8, 0.2] } },
      { name: "Fabric Grey", pbrMetallicRoughness: { baseColorFactor: [0.12, 0.12, 0.13, 1] } },
      { name: "Oak", pbrMetallicRoughness: { baseColorFactor: [0.45, 0.3, 0.18, 1] } },
      { name: "Metal Black", pbrMetallicRoughness: { baseColorFactor: [0.05, 0.05, 0.05, 1], metallicFactor: 1 } },
    ],
  };
  let js = new TextEncoder().encode(JSON.stringify(gltf));
  const jpad = (4 - (js.length % 4)) % 4;
  const total = 12 + 8 + js.length + jpad + 8 + bin.length;
  const out = new ArrayBuffer(total), u8 = new Uint8Array(out), dv = new DataView(out);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, js.length + jpad, true);
  dv.setUint32(16, 0x4e4f534a, true);
  u8.set(js, 20);
  u8.fill(0x20, 20 + js.length, 20 + js.length + jpad);
  let p = 20 + js.length + jpad;
  dv.setUint32(p, bin.length, true);
  dv.setUint32(p + 4, 0x004e4942, true);
  u8.set(bin, p + 8);
  return out;
}

/* Husbyggeren's drawing of the same house (plan px, 60 per metre): the two rooms, a sofa of its own in the living room */
export const boxHouseDrawing = () => ({
  rooms: [
    { id: "stue", name: "Stue", rtype: "living", pts: [[0, 0], [240, 0], [240, 300], [0, 300]] },
    { id: "kokken", name: "Køkken", rtype: "kitchen", pts: [[246, 0], [480, 0], [480, 300], [246, 300]] },
  ],
  walls: [],
  areas: [],
  items: [{ type: "light", lk: "pendant", id: "l-p", name: "Pendel", x: 120, y: 150, w: 27, h: 27, rot: 0, ent: "light.stue" }],
});
