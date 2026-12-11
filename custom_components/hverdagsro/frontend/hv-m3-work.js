/* Hverdagsro – the 3D house's heavy work, off the page (a module worker): reading the file, finding rooms and lamps,
   making each room and working out its light. Several of these run side by side; only the first reads the file.

   messages in → out (each answer carries the message's own id):
     { op: "read", buf, house }      → { summary } | { err }   the file is kept here for "build"
     { op: "build", room, opts }     → { mesh }                 one room, ready to be lit ("bake"); opts: rtype, ents,
                                                                skipLamps, things, extra, shut, tiles, floor, with, move
     { op: "bake", mesh, quality }   → { buf }                  the room as it is stored (ArrayBuffer, transferred)
     { op: "rebake", buf, edits, quality } → { buf }            a stored room after moves and additions (Husbyggeren)
   Progress goes out as { id, progress: 0–1 }. Any message may carry own: { id: ArrayBuffer } — the family's own models
   (hv-m3-ownreg.js) this worker hasn't had yet; the pool sends each once. */
import { parseGlb, textureColours, GlbError } from "./hv-m3-glb.js";
import { analyse, unionPts } from "./hv-m3-plan.js";
import { buildRoom } from "./hv-m3-build.js";
import { bake, pack, unpack, roomMesh, editMesh } from "./hv-m3-bake.js";
import { libraryMesh, libraryLamps } from "./hv-m3-lib.js";
import { setOwn } from "./hv-m3-ownreg.js";

let G = null, A = null;

const summary = () => ({
  floor: A.floor,
  h: A.h,
  turn: A.turn,
  ops: (A.ops || []).length,
  rooms: A.rooms.map((r) => ({ id: r.id, name: r.name, how: r.how, area: r.area, pts: r.pts, map: r.map })),
  lamps: A.lamps.map((L) => ({ id: L.id, node: L.node, name: L.name, kind: L.kind, room: L.room, p: L.p, lo: L.lo, hi: L.hi })),
  things: (A.things || []).map((t) => ({ id: t.id, name: t.name, kind: t.kind, room: t.room, lo: t.lo, hi: t.hi })),
});

self.onmessage = async (ev) => {
  const m = ev.data || {}, id = m.id;
  const progress = (p) => self.postMessage({ id, progress: p });
  try {
    for (const [oid, buf] of Object.entries(m.own || {})) {
      try {
        setOwn(oid, buf);
      } catch (err) {
        /* a broken model is drawn as a box */
      }
    }
    if (m.op === "read") {
      G = parseGlb(m.buf);
      progress(0.3);
      await textureColours(G, (p) => progress(0.3 + p * 0.3));
      progress(0.6);
      A = analyse(G, m.house || null);
      progress(1);
      self.postMessage({ id, summary: summary() });
    } else if (m.op === "build") {
      if (!G || !A) throw new Error("not read");
      const room = A.rooms.find((r) => r.id === m.room);
      if (!room) throw new Error("no room");
      const o = m.opts || {};
      // a room drawn together with others (o.with: a garage and its office): one outline, all their lamps
      const withR = (o.with || []).map((id) => A.rooms.find((r) => r.id === id)).filter(Boolean);
      const ids = [room.id, ...withR.map((r) => r.id)];
      const lamps = A.lamps.filter((L) => ids.includes(L.room) && !(o.skipLamps || []).includes(L.id)).map((L) => ({ ...L, ent: (o.ents || {})[L.id] || "" }));
      const one = withR.length ? { ...room, pts: unionPts([room.pts, ...withR.map((r) => r.pts)]) } : room;
      let mesh = buildRoom(G, A, one, { rtype: o.rtype, lamps, things: o.things || {}, extra: o.extra || [], shut: o.shut || [], tiles: o.tiles || [], floor: o.floor || null });
      // lamps and things the family moved (o.move: { item id: [dx, dz, turn, dy] })
      if (o.move && Object.keys(o.move).length) {
        const mv = {};
        mesh.items.forEach((it, i) => o.move[it.id] && (mv[i] = o.move[it.id]));
        if (Object.keys(mv).length) mesh = editMesh(mesh, { move: mv }, libraryMesh, libraryLamps);
      }
      self.postMessage({ id, mesh });
    } else if (m.op === "bake") {
      const light = bake(m.mesh, { quality: m.quality ?? 1, progress });
      const buf = pack(m.mesh, light);
      self.postMessage({ id, buf }, [buf]);
    } else if (m.op === "rebake") {
      const mesh = editMesh(roomMesh(unpack(m.buf)), m.edits || {}, libraryMesh, libraryLamps);
      const light = bake(mesh, { quality: m.quality ?? 0.45, progress });
      const buf = pack(mesh, light);
      self.postMessage({ id, buf }, [buf]);
    } else if (m.op === "drop") {
      G = A = null;
      self.postMessage({ id, done: true });
    }
  } catch (err) {
    self.postMessage({ id, err: err instanceof GlbError || err?.code ? err.code || "broken" : "broken", msg: String(err?.message || err).slice(0, 200) });
  }
};
