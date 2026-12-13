/* Hverdagsro – one house in 2D and 3D (0.53): what is moved, turned, added, removed or coupled in Husbyggeren (2D) in
   a room that is in 3D goes into the 3D house as well, and the room is built again.

     syncFromDrawing(ctx, before, after) → the rooms changed in 3D (ids), after saving the 3D house's settings

   Things of the 3D file (Husbyggeren items "m3-<thing>"): a move is kept as the thing's move (things[room:id] dx, dz,
   turn), an entity as the thing's entity, a removal as hidden. Library pieces ("m3-<room>-<piece>") and Husbyggeren's
   own furniture in a 3D room ("hb-<item>" pieces) are the pieces themselves (extra[room]): moved, turned, added and
   removed there. The rooms changed are marked as made by an older builder, so they are built again: at once on a
   computer with the 3D file kept, else the next time Hverdagsro is opened on one. Lamps and openings are not changed
   here (the 3D file decides where they are). */
import { cfg3, applyMap, inPoly } from "./hv-m3.js";
import { roomMaps } from "./hv-m3-house.js";

const near = (a, b, e = 0.5) => Math.abs((+a || 0) - (+b || 0)) < e;
const moved = (a, b) => !near(a.x, b.x) || !near(a.y, b.y) || !near(a.rot, b.rot);
/* a direction of the plan (degrees) → the turn in the 3D room (radians), through the room's map */
function turnOf(map, x, y, rot) {
  const a = (rot * Math.PI) / 180, p = applyMap(map, x, y), q = applyMap(map, x + Math.cos(a), y + Math.sin(a));
  return Math.atan2(q[1] - p[1], q[0] - p[0]);
}
/* the 3D room a point of the plan is in (a room drawn with another is part of that one) */
function room3At(ctx, house, x, y) {
  const c = cfg3(ctx), ids = Object.keys(c.rooms || {});
  const hit = (house.rooms || []).filter((r) => Array.isArray(r.pts) && r.pts.length > 2 && inPoly(x, y, r.pts));
  for (const r of hit) {
    if (ids.includes(r.id)) return r.id;
    const owner = ids.find((id) => (c.opts?.[id]?.with || []).includes(r.id));
    if (owner) return owner;
  }
  return null;
}

export async function syncFromDrawing(ctx, before, after) {
  const c = cfg3(ctx);
  if (!Object.keys(c.rooms || {}).length || !before || !after) return [];
  const maps = await roomMaps(ctx);
  const m = JSON.parse(JSON.stringify(c));
  m.things = m.things || {};
  m.extra = m.extra || {};
  const changed = new Set();
  const was = new Map((before.items || []).map((i) => [i.id, i]));
  const now = new Map((after.items || []).map((i) => [i.id, i]));
  const pieceOf = (room, id) => (m.extra[room] || []).find((x) => x.id === id);
  const libId = (room, id) => (id.startsWith(`m3-${room}-`) ? id.slice(`m3-${room}-`.length) : null);
  // moved, turned or coupled
  m.lamps = m.lamps || {};
  for (const it of after.items || []) {
    // a lamp of the file coupled to another light in Husbyggeren
    if (it.m3 && it.type === "light" && String(it.id).startsWith("m3-")) {
      const old = was.get(it.id), lid = it.id.slice(3);
      if (old && (old.ent || "") !== (it.ent || "") && lid in m.lamps) {
        m.lamps[lid] = { ...m.lamps[lid], ent: it.ent || "" };
        const room = it.m3r && m.rooms?.[it.m3r] ? it.m3r : room3At(ctx, after, +it.x, +it.y);
        if (room) changed.add(room);
      }
      continue;
    }
    if (it.type !== "furn" || it.off3) continue;
    const old = was.get(it.id);
    const room = it.m3r && m.rooms?.[it.m3r] ? it.m3r : room3At(ctx, after, +it.x, +it.y);
    if (!room || !maps[room]) continue;
    const map = maps[room], lib = it.m3 ? libId(room, it.id) : null;
    const piece = lib ? pieceOf(room, lib) : !it.m3 ? pieceOf(room, "hb-" + it.id) : null;
    if (piece) {
      if (old && !moved(old, it) && (old.ent || "") === (it.ent || "")) continue;
      [piece.x, piece.z] = applyMap(map, +it.x, +it.y).map((v) => Math.round(v * 1000) / 1000);
      piece.turn = Math.round(turnOf(map, +it.x, +it.y, +it.rot || 0) * 1000) / 1000;
      if (it.ent) piece.ent = it.ent;
      else delete piece.ent;
      changed.add(room);
    } else if (it.m3 && it.id.startsWith("m3-") && !lib && old) {
      // a thing of the file: its move on top of the one it had
      const key = `${room}:${it.id.slice(3)}`, v = { ...(m.things[key] || {}) };
      if (moved(old, it)) {
        const a = applyMap(map, +old.x, +old.y), b = applyMap(map, +it.x, +it.y);
        v.dx = Math.round(((v.dx || 0) + b[0] - a[0]) * 1000) / 1000;
        v.dz = Math.round(((v.dz || 0) + b[1] - a[1]) * 1000) / 1000;
        const dt = turnOf(map, +it.x, +it.y, +it.rot || 0) - turnOf(map, +old.x, +old.y, +old.rot || 0);
        if (Math.abs(dt) > 1e-3) v.turn = Math.round(((v.turn || 0) + dt) * 1000) / 1000;
      }
      if ((old.ent || "") !== (it.ent || "")) {
        if (it.ent) v.ent = it.ent;
        else delete v.ent;
      }
      if (JSON.stringify(v) !== JSON.stringify(m.things[key] || {})) {
        m.things[key] = v;
        changed.add(room);
      }
    } else if (!it.m3 && it.type === "furn" && !old) {
      // new furniture drawn in a 3D room: a library piece in its place
      const [x, z] = applyMap(map, +it.x, +it.y), k = Math.hypot(map.sx, map.sz) / Math.SQRT2;
      (m.extra[room] = m.extra[room] || []).push({
        id: "hb-" + it.id, name: it.name || "", fk: it.fk || "chair", x: Math.round(x * 1000) / 1000, z: Math.round(z * 1000) / 1000,
        w: Math.round((+it.w || 60) * k * 1000) / 1000, d: Math.round((+it.h || 60) * k * 1000) / 1000, h: 0.8, turn: Math.round(turnOf(map, +it.x, +it.y, +it.rot || 0) * 1000) / 1000,
        ...(it.ent ? { ent: it.ent } : {}),
      });
      changed.add(room);
    }
  }
  // removed (not when the room itself is gone from the drawing: a new or cleared drawing hides nothing in 3D)
  const still = new Set((after.rooms || []).map((r) => r.id));
  for (const old of before.items || []) {
    if (now.has(old.id) || old.type !== "furn") continue;
    const room = old.m3r && m.rooms?.[old.m3r] ? old.m3r : room3At(ctx, before, +old.x, +old.y);
    if (!room || !m.rooms?.[room] || !still.has(room)) continue;
    const lib = old.m3 ? libId(room, old.id) : null, pid = lib || (!old.m3 ? "hb-" + old.id : null);
    if (pid && pieceOf(room, pid)) {
      m.extra[room] = m.extra[room].filter((x) => x.id !== pid);
      changed.add(room);
    } else if (old.m3 && old.id.startsWith("m3-") && !lib && old.type === "furn") {
      const key = `${room}:${old.id.slice(3)}`;
      m.things[key] = { ...(m.things[key] || {}), show: 2 };
      changed.add(room);
    }
  }
  if (!changed.size) return [];
  for (const id of changed) if (m.rooms[id]) m.rooms[id] = { ...m.rooms[id], bv: 0 };
  for (const k of Object.keys(m.extra)) if (!m.extra[k]?.length) delete m.extra[k];
  await ctx.save("model3d", m);
  return [...changed];
}
