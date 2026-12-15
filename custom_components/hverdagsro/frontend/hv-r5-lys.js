/* Hverdagsro – Rum, the Lys layer (0.32.0, owner: Agent 1). The contract is in hv-room5.js.
   [Lys | Stemninger]
   Lys: the room's moods on one line (most used first; Sluk alt dashed, Hverdagsro's), Hele rummet (on/off and dim =
   the average of the dimmable lamps that are on; plugs only on/off), and Prismet: every lamp on a colour wheel – lit
   lamps where their light is, lamps that are off parked as grey dashed circles that turn on with a tap or a drag; the
   outer ring is the brightness; Fri/Ens/Analog/Kontrast/Varm hvid let the other lamps follow the one you move.
   Stemninger: "Gem øjeblikket" – a camera that keeps the lamps as they are now as a mood (for the family on the room
   in Husbyggeren, or only for me in my prefs), and the moods as prints; the whole album only after Ret.
   Everything from the household's own Home Assistant: the lamps, the area's scenes, how often they were used. */
import { roomLights, roomScenes, usage, PRESETS, findRoom, meta, undoScene } from "./hv-roomkit.js";
import { setLight, repaint, slotsFor, CT_K, scene } from "./hv-rooms.js";
import { hexRgb, morph } from "./hv-core.js";
import { roomToggle, slukAlt } from "./hv-room5.js";
import { has3d, print3, room3 } from "./hv-m3.js";
import { own } from "./hv-text.js";

export const LAYER = { key: "lys", name: "Lys", icon: "bulb", colorVar: "--ly-lys", has: (ctx, room) => roomLights(ctx, room).some((l) => !l.noent && l.ent) };

/* ------------------------------------------------------------------ what the panel remembers */
const S = { tab: {}, sel: {}, harm: {}, hid: {}, edit: {}, shot: {}, scope: {}, local: {}, last: {}, toast: null, toastT: 0, hpos: {}, picked: {}, removed: null,
  // Stemninger: looks this panel saw itself, scenes just photographed (the print develops), the timers of those
  // pictures, hidden moods without a member, the long-press preview, the "?" text, the house the pictures are of
  seen: {}, dev: {}, capT: {}, hideLocal: {}, pvSheet: null, help: false, picHouse: null,
  // 0.62.2: the prints' order while they are used, when they were touched last, the print under a finger
  order: {}, touched: 0, pressId: null,
  // Ret en stemning (0.62.0): the mood being edited in the preview ({ room, id, draft, open, sendT, saved })
  ed: null };
const COLOR_MODES = ["hs", "xy", "rgb", "rgbw", "rgbww"];
const M0 = 1e6 / 2200, M1 = 1e6 / 6500;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const norm = (a) => ((a % 360) + 360) % 360;
const fK = (k) => clamp((M0 - 1e6 / k) / (M0 - M1), 0, 1);
const kF = (f) => Math.round(1e6 / (M0 - clamp(f, 0, 1) * (M0 - M1)) / 50) * 50;
const hx = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgbS = (a, al) => (al == null ? `rgb(${a.join(",")})` : `rgba(${a.join(",")},${(+al).toFixed(3)})`);
const toHex = (a) => "#" + a.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("");
function ctRgb(k) {
  const T = [[0, "#FF9A3C"], [0.25, "#FFBE6E"], [0.5, "#FFE0B2"], [0.7, "#FFF3E2"], [0.85, "#E2EBFF"], [1, "#B7CEFF"]];
  const f = fK(k);
  for (let i = 1; i < T.length; i++)
    if (f <= T[i][0]) {
      const a = hx(T[i - 1][1]), b = hx(T[i][1]), t = (f - T[i - 1][0]) / (T[i][0] - T[i - 1][0]);
      return a.map((v, j) => Math.round(v + (b[j] - v) * t));
    }
  return hx(T[T.length - 1][1]);
}
function hsl(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}
const hsRgb = (h, s) => hsl(h, 0.9 * s + 0.05, 0.6 + (1 - s) * 0.26);
const lampRgb = (L) => (L.kind === "plug" ? [255, 205, 140] : L.mode === "hs" ? hsRgb(L.hue, L.sat) : ctRgb(L.ct));
const hueName = (ctx, h) => {
  h = norm(h);
  return ctx.t(h < 15 || h >= 345 ? "rød" : h < 45 ? "rav" : h < 70 ? "gul" : h < 160 ? "grøn" : h < 195 ? "turkis" : h < 255 ? "blå" : h < 290 ? "lilla" : "pink");
};
/* rgb → hue/sat (for a lamp whose colour Home Assistant gives as rgb or xy only) */
function rgbHs([r, g, b]) {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { hue: norm(Math.round(h * 60)), sat: mx ? d / mx : 0 };
}

/* ------------------------------------------------------------------ the lamps, as the wheel sees them */
/* A group of lights (a light group, a Hue room/zone) next to its own lamps would be the same light twice: it goes. */
function singles(ctx, list) {
  const ents = new Set(list.map((l) => l.ent));
  const names = new Set(list.map((l) => ctx.hass.states[l.ent]?.attributes?.friendly_name).filter(Boolean));
  return list.filter((l) => {
    const a = ctx.hass.states[l.ent]?.attributes || {};
    if (Array.isArray(a.entity_id)) return !a.entity_id.some((x) => x !== l.ent && ents.has(x));
    // A Hue room names its lamps (by their names) rather than listing their entities.
    return !(a.is_hue_group && Array.isArray(a.lights) && a.lights.some((n) => n !== a.friendly_name && names.has(n)));
  });
}
function lampsOf(ctx, room) {
  const now = Date.now();
  return singles(ctx, roomLights(ctx, room).filter((l) => !l.noent && l.ent))
    .map((l) => {
      const a = ctx.hass.states[l.ent]?.attributes || {};
      const kind = l.dom !== "light" || l.type === "onoff" ? "plug" : l.type === "color" ? "color" : l.type === "ct" ? "white" : "dim";
      const min = a.min_color_temp_kelvin || 2200, max = kind === "dim" ? 2700 : a.max_color_temp_kelvin || 6500;
      let L = { id: l.ent, ent: l.ent, dom: l.dom, name: l.name, kind, min: kind === "dim" ? 2700 : min, max, on: l.on, bri: l.bri, off: l.off, mode: "ct", ct: 2700, hue: 30, sat: 0.7, model: l };
      if (l.on && kind !== "plug") {
        if (kind === "color" && a.color_mode && COLOR_MODES.includes(a.color_mode)) {
          if (Array.isArray(a.hs_color)) L = { ...L, mode: "hs", hue: Math.round(a.hs_color[0]), sat: clamp(a.hs_color[1] / 100, 0, 1) };
          else if (Array.isArray(a.rgb_color)) L = { ...L, mode: "hs", ...rgbHs(a.rgb_color) };
        } else if (a.color_temp_kelvin) L.ct = clamp(Math.round(a.color_temp_kelvin), L.min, L.max);
        else if (CT_K[l.col]) L.ct = CT_K[l.col];
        S.last[l.ent] = { mode: L.mode, ct: L.ct, hue: L.hue, sat: L.sat };
      } else if (S.last[l.ent]) L = { ...L, ...S.last[l.ent] };
      const o = S.local[l.ent];
      if (o && o.until > now) L = { ...L, ...o.v };
      return L;
    });
}
const avgOf = (lamps) => {
  const on = lamps.filter((l) => l.kind !== "plug" && l.on);
  return on.length ? Math.round(on.reduce((s, l) => s + l.bri, 0) / on.length) : 0;
};

/* The wheel: colour = angle (hue, red at the top, clockwise) and radius 78–128 (saturation); white = the inner ring
   r 61, 2200 K at 150° to 6500 K at 30°. */
function polar(L) {
  if (L.kind !== "color" || L.mode === "ct") return { th: 150 + fK(L.ct) * 240, r: 61 };
  return { th: L.hue - 90, r: 78 + ((clamp(L.sat, 0.25, 1) - 0.25) / 0.75) * 50 };
}
function fromPointer(L, r, th, harm) {
  if (harm === "varm" || L.kind !== "color" || r < 72) {
    let a = norm(th - 150);
    if (a > 240) a = a > 300 ? 0 : 240;
    const hi = harm === "varm" ? Math.min(3000, L.max) : L.max;
    return { mode: "ct", ct: clamp(kF(a / 240), L.min, hi) };
  }
  return { mode: "hs", hue: Math.round(norm(th + 90)), sat: Math.round(clamp(0.25 + ((r - 78) / 50) * 0.75, 0.25, 1) * 100) / 100 };
}
/* Harmony: the other lamps that are on follow the one you move. */
function arrange(lamps, leadId, harm, hidden) {
  if (harm === "fri" || !leadId) return lamps;
  const out = lamps.map((x) => ({ ...x }));
  const lead = out.find((x) => x.id === leadId);
  if (!lead) return lamps;
  if (harm === "varm") Object.assign(lead, { mode: "ct", ct: lead.mode === "ct" ? clamp(lead.ct, 2200, 3000) : 2700 });
  const ring = lead.mode === "ct" || lead.kind !== "color";
  const f0 = fK(lead.ct);
  out.filter((x) => x.kind !== "plug" && x.kind !== "dim" && x.id !== leadId && x.on && !hidden[x.id]).forEach((x, i) => {
    if (harm === "varm") return Object.assign(x, { mode: "ct", ct: clamp(lead.ct, x.min, x.max) });
    if (ring) {
      let f = f0;
      if (harm === "analog") {
        f = f0 + [0.12, -0.12, 0.24, -0.24, 0.36][i % 5];
        if (f < 0) f = -f;
        if (f > 1) f = 2 - f;
      }
      if (harm === "kontrast") f = [1 - f0, f0 + 0.08, 1 - f0 - 0.08, f0 - 0.08, 1 - f0 + 0.08][i % 5];
      return Object.assign(x, { mode: "ct", ct: clamp(kF(f), x.min, x.max) });
    }
    if (x.kind !== "color") return;
    const off = { ens: [0, 0, 0, 0, 0], analog: [30, -30, 60, -60, 90], kontrast: [180, 25, 205, -25, 155] }[harm][i % 5] || 0;
    Object.assign(x, { mode: "hs", hue: Math.round(norm(lead.hue + off)), sat: lead.sat });
  });
  return out;
}
function leadOf(lamps, sel, hidden) {
  const s = sel && lamps.find((l) => l.id === sel && l.on && !hidden[l.id]);
  if (s) return s.id;
  const on = lamps.filter((l) => l.kind !== "plug" && l.on && !hidden[l.id]).sort((a, b) => (a.kind === "color" ? 0 : 1) - (b.kind === "color" ? 0 : 1));
  return on[0]?.id || null;
}
/* Room level = the average of the dimmable lamps that are on; moving it keeps their balance. */
function setBri(lamps, v, one) {
  if (one) return lamps.map((l) => (l.id === one ? { ...l, on: true, bri: Math.max(1, v) } : l));
  const on0 = lamps.filter((l) => l.kind !== "plug" && l.on), a0 = avgOf(lamps);
  if (!on0.length) return v > 0 ? lamps.map((l) => (l.kind !== "plug" ? { ...l, on: true, bri: v } : l)) : lamps;
  return lamps.map((l) => {
    if (l.kind === "plug" || !l.on) return l;
    if (v === 0) return { ...l, on: false };
    return { ...l, on: true, bri: clamp(Math.round(v >= a0 ? l.bri + ((100 - l.bri) * (v - a0)) / Math.max(1, 100 - a0) : (l.bri * v) / Math.max(1, a0)), 1, 100) };
  });
}

/* Send a lamp's new state to Home Assistant, and show it at once in the room's drawing. */
function sendLamp(ctx, room, L, prev) {
  const v = { on: L.on, bri: L.bri, mode: L.mode, ct: L.ct, hue: L.hue, sat: L.sat };
  S.local[L.ent] = { v, until: Date.now() + 6000 };
  setLight(L.model, { on: L.on, bri: L.bri, col: toHex(lampRgb(L)) });
  if (!L.on) return L.dom === "light" ? ctx.call("light", "turn_off", { entity_id: L.ent }) : ctx.call("homeassistant", "turn_off", { entity_id: L.ent });
  if (L.kind === "plug") return L.dom === "light" ? ctx.call("light", "turn_on", { entity_id: L.ent }) : ctx.call("homeassistant", "turn_on", { entity_id: L.ent });
  const data = { entity_id: L.ent };
  if (!prev || prev.bri !== L.bri || !prev.on) data.brightness_pct = clamp(Math.round(L.bri), 1, 100);
  if (!prev || prev.mode !== L.mode || prev.ct !== L.ct || prev.hue !== L.hue || prev.sat !== L.sat) {
    if (L.kind === "color" && L.mode === "hs") data.hs_color = [Math.round(L.hue), Math.round(L.sat * 100)];
    else if (L.kind === "color" || L.kind === "white") data.color_temp_kelvin = clamp(L.ct, L.min, L.max);
  }
  return ctx.call("light", "turn_on", data);
}
function sendAll(ctx, room, next, before) {
  const by = Object.fromEntries(before.map((l) => [l.id, l]));
  const jobs = [];
  for (const L of next) {
    const p = by[L.id];
    if (p && p.on === L.on && (!L.on || (p.bri === L.bri && p.mode === L.mode && p.ct === L.ct && p.hue === L.hue && p.sat === L.sat))) continue;
    jobs.push(sendLamp(ctx, room, L, p && p.on ? p : null));
  }
  repaint(ctx, room);
  return Promise.all(jobs);
}

/* Turn one lamp on from its tile: in Fri (or alone) it comes back with its own last light from Home Assistant;
   with a harmony it lines up with the lamps that are already on. */
function tileOn(ctx, room, lamps, L) {
  const hidden = S.hid[room.id] || {}, harm = S.harm[room.id] || "fri";
  const ld = leadOf(lamps, S.sel[room.id], hidden);
  if (harm !== "fri" && ld && L.kind !== "plug" && !hidden[L.id]) return sendAll(ctx, room, arrange(lamps.map((l) => (l.id === L.id ? { ...l, on: true } : l)), ld, harm, hidden), lamps);
  S.local[L.ent] = { v: { on: true }, until: Date.now() + 6000 };
  setLight(L.model, { on: true, bri: L.bri, col: toHex(lampRgb(L)) });
  repaint(ctx, room);
  return L.dom === "light" ? ctx.call("light", "turn_on", { entity_id: L.ent }) : ctx.call("homeassistant", "turn_on", { entity_id: L.ent });
}

/* The room's lamps changed from outside the panel (Sluk alt, Tænd igen): forget what this panel last sent. */
export function forget(room, ents) {
  for (const e of ents || []) delete S.local[e];
  if (room) delete S.picked[room.id];
}

/* ------------------------------------------------------------------ the moods */
const roomOf = (ctx, id) => {
  const raw = findRoom(ctx, id);
  return raw ? meta(ctx, raw) : null;
};
const toL = (v) => {
  // a stored look ({on, bri, ct | rgb}) as the wheel's lamp ({on, bri, mode, ct, hue, sat, col})
  if (!v || !v.on) return { on: false };
  if (Array.isArray(v.rgb)) return { on: true, bri: v.bri ?? 100, mode: "hs", ...rgbHs(v.rgb), ct: 2700, col: toHex(v.rgb) };
  return { on: true, bri: v.bri ?? 100, mode: "ct", ct: v.ct || 2700 };
};
/* The look of a Home Assistant scene: what the integration saw when it was last activated (data.looks, looks.py),
   or what this panel saw itself (the fallback while the page is open). */
function lookOf(ctx, ent) {
  const a = ctx.data?.looks?.[ent], b = S.seen[ent];
  const x = !a ? b : !b ? a : Date.parse(b.at) > Date.parse(a.at) ? b : a;
  if (!x || !x.L || typeof x.L !== "object") return null;
  const L = {};
  for (const [id, v] of Object.entries(x.L)) L[id] = toL(v);
  return { L, at: x.at };
}
/* The lamps a scene sets: the lights it lists, the lights of its Hue room/zone (named by the group light), else the
   room's own lamps. */
function sceneMembers(ctx, ent, lamps) {
  const a = ctx.hass.states[ent]?.attributes || {};
  if (Array.isArray(a.entity_id)) return a.entity_id.filter((e) => /^(light|switch)\./.test(e));
  if (a.group_name) {
    const g = Object.values(ctx.hass.states).find((s) => s.entity_id.startsWith("light.") && s.attributes?.is_hue_group && s.attributes.friendly_name === a.group_name);
    if (Array.isArray(g?.attributes?.entity_id)) return g.attributes.entity_id;
    if (Array.isArray(g?.attributes?.lights)) {
      const names = new Set(g.attributes.lights), mine = lamps.filter((l) => names.has(ctx.hass.states[l.ent]?.attributes?.friendly_name)).map((l) => l.ent);
      if (mine.length) return mine;
    }
  }
  return lamps.map((l) => l.ent);
}
function lampNow(s) {
  if (!s || s.state === "unavailable" || s.state === "unknown") return null;
  if (s.state === "off") return { on: false };
  if (s.state !== "on") return null;
  const a = s.attributes || {}, v = { on: true };
  if (a.brightness != null) v.bri = clamp(Math.round((a.brightness / 255) * 100), 1, 100);
  if (COLOR_MODES.includes(a.color_mode) && Array.isArray(a.rgb_color)) v.rgb = a.rgb_color.map((x) => clamp(Math.round(x), 0, 255));
  else if (a.color_temp_kelvin) v.ct = Math.round(a.color_temp_kelvin);
  return v;
}
/* While the page is open: a scene of the room that was just activated (here or anywhere) is photographed 4 s later,
   unless the integration already has a newer picture. */
function watchScenes(ctx, room, moods, lamps) {
  for (const m of moods) {
    if (m.kind !== "ha") continue;
    // ctx.st: the page is drawn again when the scene is activated, wherever from
    const st = ctx.st(m.entity)?.state, t = Date.parse(st);
    if (!t || Date.now() - t > 60e3 || Date.now() < t - 5e3) continue;
    const have = lookOf(ctx, m.entity);
    if (have && Date.parse(have.at) >= t - 1000) continue;
    const key = m.entity + "@" + st;
    if (S.capT[key]) continue;
    S.capT[key] = setTimeout(() => {
      const saved = ctx.data?.looks?.[m.entity];
      if (saved && Date.parse(saved.at) >= t - 1000) return;
      const L = {};
      for (const id of sceneMembers(ctx, m.entity, lampsOf(ctx, room))) {
        const v = lampNow(ctx.hass.states[id]);
        if (v) L[id] = v;
      }
      if (!Object.keys(L).length) return;
      if (!have) S.dev[m.entity] = Date.now();
      S.seen[m.entity] = { L, at: new Date(t).toISOString() };
      ctx.render();
    }, Math.max(0, t + 4000 - Date.now()));
  }
}
/* "Stue Hygge" in the living room is "Hygge": the room's, area's or Hue group's name in front goes. */
function shortName(ctx, room, ent, name) {
  const a = (ent && ctx.hass.states[ent]?.attributes) || {};
  // a Hue scene carries its own name without the group's
  if (a.group_name && typeof a.name === "string" && a.name.trim() && name.endsWith(a.name.trim())) return a.name.trim();
  const pre = [a.group_name, room.area && ctx.hass.areas?.[room.area]?.name, room.name].filter(Boolean).sort((x, y) => y.length - x.length);
  for (const p of pre) {
    if (!name.toLowerCase().startsWith(String(p).toLowerCase())) continue;
    const rest = name.slice(p.length);
    if (!/^[\s\-–:·]/.test(rest)) continue;
    const s = rest.replace(/^[\s\-–:·]+/, "").trim();
    if (s) return s;
  }
  return name;
}
const startOfDay = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
};
const DAY = 864e5;
/* The album of the room: its own scenes (by area), Hverdagsro's moods and the family's saved ones, each with its
   look (null = not seen yet), when it was last used and its group:
   0 just used or saved · 1 used in the last 30 days · 2 Hverdagsro's · 3 used before · 4 never used. */
function moodsWithUse(ctx, room, lamps) {
  const list = roomScenes(ctx, room).filter((x) => x.kind !== "ha" || (x.entity.startsWith("scene.") && (!room.area || ctx.area(x.entity) === room.area)));
  const ha = list.filter((x) => x.kind === "ha").map((x) => x.entity);
  const use = usage(ctx, ha, 30) || {};
  const lights = roomLights(ctx, room);
  const slots = slotsFor(lights);
  const byEnt = Object.fromEntries(lamps.map((l) => [l.ent, l]));
  const now = Date.now();
  const picked = S.picked[room.id];
  const eve = new Date().getHours() >= 12;
  const HV = eve ? ["hygge", "daempet", "film", "godnat", "klar"] : ["klar", "hygge", "daempet", "film", "godnat"];
  return list
    .map((x) => {
      let L = null, at = null, est = false;
      if (x.kind === "preset") {
        // Hverdagsro's own: per lamp [on, bri, colour]
        const p = PRESETS(room, lights, slots).find((q) => q[0] === x.id);
        L = {};
        lights.forEach((l, i) => {
          const v = p?.[2]?.[i];
          if (!l.ent || !byEnt[l.ent]) return;
          L[l.ent] = v && v[0] ? { on: true, bri: v[1], mode: "ct", ct: CT_K[v[2]] || 2700, col: v[2] } : { on: false };
        });
      } else if (x.kind === "mood") {
        L = x.mood.L || {};
        at = Date.parse(x.mood.at) || null;
      } else {
        const lk = lookOf(ctx, x.entity);
        const ids = ctx.hass.states[x.entity]?.attributes?.entity_id;
        if (lk) L = lk.L;
        else if (Array.isArray(ids)) {
          // a scene that lists its lamps, not seen yet: those lamps, drawn warm
          L = {};
          for (const id of ids) if (byEnt[id]) L[id] = { on: true, bri: 60, mode: "ct", ct: 2700 };
          est = true;
          if (!Object.keys(L).length) L = null;
        }
        at = Date.parse(ctx.hass.states[x.entity]?.state) || null;
      }
      const u = x.kind === "ha" ? use[x.entity] : null;
      const name = x.kind === "ha" ? shortName(ctx, room, x.entity, x.name) : x.name;
      let grp;
      if ((picked && picked.id === x.id && picked.until > now) || (x.kind === "ha" && S.dev[x.entity] && now - S.dev[x.entity] < 30 * 60e3) || (x.kind === "mood" && at && now - at < DAY)) grp = 0;
      else if (x.kind === "preset") grp = 2;
      else if (x.kind === "mood" || u?.n || (at && now - at < 30 * DAY)) grp = 1;
      else grp = at ? 3 : 4;
      return { ...x, name, L, at, est, u, grp, known: !!L };
    })
    .sort((a, b) => a.grp - b.grp || (a.grp === 2 ? HV.indexOf(a.id) - HV.indexOf(b.id) : 0) || (b.u?.n || 0) - (a.u?.n || 0) || (b.at || 0) - (a.at || 0) || a.name.localeCompare(b.name, "da"));
}
const whenTxt = (ctx, at) => {
  if (!at) return "";
  const days = Math.round((startOfDay(Date.now()) - startOfDay(at)) / DAY);
  if (days <= 0) return ctx.t("I dag");
  if (days === 1) return ctx.t("I går");
  return ctx.fmt.date(at, { day: "numeric", month: "short" });
};
const usedTxt = (ctx, m) => {
  if (m.kind === "preset") return "Hverdagsro";
  if (m.kind === "mood") return m.scope === "me" ? [ctx.t("Kun mig"), whenTxt(ctx, m.at)].filter(Boolean).join(" · ") : whenTxt(ctx, m.at) || ctx.t("Gemt");
  if (m.grp === 4) return "";
  const n = m.u?.n || 0;
  return [n > 1 ? ctx.t("{n}× på 30 dage", { n }) : "", whenTxt(ctx, m.at)].filter(Boolean).join(" · ");
};
/* The scene that is on now: the one tapped here last, else the area's scene activated last (today, lamps lit). */
function currentMood(ctx, room, moods, lamps) {
  const p = S.picked[room.id];
  if (p && p.until > Date.now()) return p.id;
  if (!lamps.some((l) => l.on)) return null;
  let best = null, at = 0;
  for (const m of moods) {
    if (m.kind !== "ha") continue;
    const t = new Date(ctx.hass.states[m.entity]?.state || 0).getTime();
    if (t > at && Date.now() - t < 12 * 3600e3) [best, at] = [m.id, t];
  }
  const lastLamp = Math.max(0, ...lamps.map((l) => new Date(ctx.hass.states[l.ent]?.last_changed || 0).getTime()));
  return best && at >= lastLamp - 120e3 ? best : null;
}
/* A soft swatch of a mood's light for the chips on Lys: glows in its lamps' colours. */
const POS = [[50, 30], [18, 34], [82, 32], [34, 74], [68, 72], [50, 84], [10, 66], [90, 64]];
function glowOf(lamps, L, big) {
  const g = [];
  let best = null, sum = 0;
  lamps.forEach((l, i) => {
    const v = L?.[l.ent];
    if (!v || !v.on) return;
    const b = l.kind === "plug" ? 70 : v.bri ?? 60;
    const c = l.kind === "plug" ? [255, 205, 140] : v.mode === "hs" ? hsRgb(v.hue, v.sat) : v.col ? hexRgb(v.col) : ctRgb(v.ct || 2700);
    const [x, y] = POS[i % POS.length], R = (big ? 34 : 22) + b * (big ? 0.5 : 0.3), a = 0.5 + (b / 100) * 0.5;
    g.push(`radial-gradient(circle at ${x}% ${y}%, ${rgbS([255, 255, 255], Math.min(1, a + 0.3))} 0, ${rgbS(c, a)} ${big ? 5 : 3}px, ${rgbS(c, a * 0.45)} ${(R * 0.4).toFixed(0)}px, ${rgbS(c, 0)} ${R.toFixed(0)}px)`);
    sum += b;
    if (!best || b > best.b) best = { b, c };
  });
  if (!g.length) return "radial-gradient(ellipse 30% 40% at 60% 30%, rgba(120,140,220,.16), rgba(120,140,220,0))";
  const A = Math.min(0.4, 0.06 + (sum / Math.max(1, lamps.length) / 100) * 0.4);
  g.push(`linear-gradient(${rgbS(best.c, A)}, ${rgbS(best.c, A * 0.55)})`);
  return g.join(",");
}

/* ------------------------------------------------------------------ the room's own picture, relit */
/* Agent R's isometric room (hv-iso.js isoRoom) when it is there; until then the 0.32 drawing of the room with its
   lamps set to the mood. */
let ISO = null;
const isoReady = import("./hv-iso.js")
  .then((m) => {
    if (typeof m?.isoRoom === "function") ISO = m;
    return ISO;
  })
  .catch(() => null);
const PICS = new Map();
const lampHex = (l, v) => (v.col ? v.col : l.kind === "plug" || l.dom !== "light" ? "#FFC27A" : toHex(v.mode === "hs" ? hsRgb(v.hue, v.sat) : ctRgb(v.ct || 2700)));
/* L for the renderer: every form a lamp's light can take (on, bri, ct | rgb, and the wheel's mode/hue/sat/col). */
function isoL(lamps, L) {
  const out = {};
  for (const l of lamps) {
    const v = L?.[l.ent];
    // a lamp the mood doesn't name is drawn off: the print shows the mood alone
    if (!v || !v.on) {
      out[l.ent] = { on: false };
      continue;
    }
    const col = lampHex(l, v);
    out[l.ent] = { on: true, bri: v.bri ?? 70, mode: v.mode || "ct", ct: v.ct || 2700, hue: v.hue, sat: v.sat, col, rgb: hexRgb(col) };
  }
  return out;
}
/* a room in 3D: the mood drawn on the 3D room (a picture made off the page, put in when it is ready) */
const PICS3 = new Map(), WAIT3 = new Set();
function pic3(ctx, room, lamps, L, { w, h, unknown }) {
  const LL = unknown ? null : isoL(lamps, L);
  const sig = `${room.id}|${room3(ctx, room.id)?.rev}|${w}x${h}|${JSON.stringify(LL)}|${JSON.stringify(ctx.data?.model3d?.lamps || {})}|${JSON.stringify(ctx.data?.model3d?.things || {})}`;
  let hsh = 0;
  for (let i = 0; i < sig.length; i++) hsh = (Math.imul(hsh, 31) + sig.charCodeAt(i)) | 0;
  const tag = "p" + (hsh >>> 0).toString(36);
  const img = (url) => `<img class="v5l-3d${unknown ? " unk" : ""}" src="${url}" alt="" aria-hidden="true">`;
  const got = PICS3.get(sig);
  if (got?.url) return img(got.url);
  if (!WAIT3.has(sig)) {
    WAIT3.add(sig);
    const lightOf = (ent) => {
      if (unknown) return { on: 1, b: 0.6, c: [1, 0.86, 0.7] };
      const v = ent && LL[ent];
      if (!v || !v.on) return null;
      return { on: 1, b: Math.max(0.08, (v.bri ?? 70) / 100), c: (v.rgb || [255, 194, 122]).map((x) => Math.max(0.04, x / 255)) };
    };
    print3(ctx, room.id, lightOf, w, h).then((url) => {
      WAIT3.delete(sig);
      if (!url) return;
      PICS3.set(sig, { url });
      if (PICS3.size > 60) PICS3.delete(PICS3.keys().next().value);
      for (const el of ctx.root.querySelectorAll(`[data-p3="${tag}"]`)) el.outerHTML = img(url);
    });
  }
  return `<span class="v5l-3dw" data-p3="${tag}" aria-hidden="true"></span>`;
}
function pic(ctx, room, lamps, L, { w, h, key, unknown = false }) {
  // the room in 3D (0.42): the prints follow the 3D room, as the room page does
  if (has3d(ctx, room.id)) return pic3(ctx, room, lamps, L, { w, h, unknown });
  const theme = ctx.host?.getAttribute?.("data-theme") || "";
  const sig = `${room.id}|${key}|${w}x${h}|${unknown ? "u" : ""}|${theme}|${ISO ? "iso" : "v32"}|${JSON.stringify(unknown ? null : L)}`;
  if (S.picHouse !== ctx.data?.house) {
    PICS.clear();
    S.picHouse = ctx.data?.house;
  }
  if (PICS.has(sig)) return PICS.get(sig);
  let svg = "";
  // an unknown look: the room evenly lit, then made grey (a neutral print), so the room still reads
  const LL = unknown ? isoL(lamps, Object.fromEntries(lamps.map((l) => [l.ent, { on: true, bri: 60, mode: "ct", ct: 3000 }]))) : isoL(lamps, L);
  // The mood's dusk (how much light there is, multiplied over the room) and tint (its colour, soft light), laid
  // between the room and its light pools – as the prototype's prints: a dim mood is a dark room with glowing lamps.
  let sum = 0, tw = 0, tint = [0, 0, 0];
  for (const v of Object.values(LL))
    if (v.on) {
      const b = v.bri ?? 70;
      sum += b;
      tw += b + 4;
      tint = tint.map((x, i) => x + v.rgb[i] * (b + 4));
    }
  const mix = (a, b, f) => a.map((x, i) => x + (b[i] - x) * f);
  const level = Math.min(1, sum / (58 * Math.max(4, lamps.length)));
  const tc = tw ? tint.map((x) => x / tw) : [150, 145, 175];
  const dusk = unknown ? "#B4AEC6" : toHex(mix(mix([74, 68, 108], [242, 237, 246], Math.pow(level, 1.2)), mix(tc, [255, 255, 255], 0.35), 0.22));
  const tintC = unknown ? "#7F7A99" : toHex(tc), tintB = unknown ? "color" : "soft-light", tintA = unknown ? 0.55 : sum ? 0.55 : 0;
  if (ISO) {
    try {
      svg = (ISO.isoRoom(ctx, room, { layer: "lys", L: LL, w, h, prefix: key, interactive: false, still: true })?.svg || "").replace(/\srole="img"(\saria-label="[^"]*")?/, ' aria-hidden="true"');
      // only over the room itself (a mask of its own drawing), not the empty corners of the picture
      const id = `v5l-${key}-${String(room.id).replace(/[^a-z0-9_-]/gi, "")}`;
      const over = `<mask id="${id}-m" maskUnits="userSpaceOnUse" x="-50%" y="-50%" width="200%" height="200%"><use href="#${id}-b" style="filter:brightness(0) invert(1)"/></mask><g mask="url(#${id}-m)" style="mix-blend-mode:multiply"><rect class="v5l-dusk" x="-50%" y="-50%" width="200%" height="200%" fill="${dusk}"/></g><g mask="url(#${id}-m)" style="mix-blend-mode:${tintB};opacity:${tintA}"><rect class="v5l-tint" x="-50%" y="-50%" width="200%" height="200%" fill="${tintC}"/></g>`;
      const at = svg.indexOf('<g class="iso-fx"');
      if (at > 0 && svg.includes('<g class="iso-base"')) svg = svg.slice(0, at).replace('<g class="iso-base"', `<g id="${id}-b" class="iso-base"`) + over + svg.slice(at);
    } catch (err) {
      console.error("Hverdagsro:", err);
    }
  }
  if (!svg) {
    try {
      // the 0.32 drawing (until the isometric room is there), the dusk and tint over it
      const over = `<span class="v5l-dusk" style="background:${dusk}"></span><span class="v5l-tint" style="background:${tintC};mix-blend-mode:${tintB};opacity:${tintA}"></span>`;
      const lights = roomLights(ctx, room).map((l) => {
        const v = LL[l.ent];
        return v && v.on ? { ...l, on: true, bri: v.bri, col: v.col } : { ...l, on: false };
      });
      svg = scene(ctx, room, lights.map((l) => (l.on ? l : { ...l, bri: 0 })), key).svg.replace(/<svg class="rm-svg" ([^>]*?)role="img" aria-label="[^"]*"/, '<svg class="rm-svg v5l-svg" preserveAspectRatio="xMidYMid slice" aria-hidden="true" $1') + over;
    } catch (err) {
      console.error("Hverdagsro:", err);
    }
  }
  svg = svg.replace(/\sdata-act="[^"]*"/g, "");
  if (PICS.size > 80) PICS.delete(PICS.keys().next().value);
  PICS.set(sig, svg);
  return svg;
}
/* ------------------------------------------------------------------ the panel */
const BULB = `<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.5 1 2.5h6c0-1 .4-1.9 1-2.5A6 6 0 0 0 12 3z"/>`;
const CAM = `<rect x="4" y="3" width="16" height="18" rx="2"/><rect x="7" y="6" width="10" height="9" rx="1"/>`;
const POWER = `<path d="M12 3v8M6.3 7.3a8 8 0 1 0 11.4 0"/>`;
const PLUG = `<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>`;
const EYE_OFF = `<path d="M3 3l18 18M10.6 6.1A9.6 9.6 0 0 1 12 6c5 0 9 6 9 6a15 15 0 0 1-3.2 3.8M6.6 7.6A15 15 0 0 0 3 12s4 6 9 6c1.4 0 2.7-.4 3.9-1"/>`;
const SUN = `<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>`;
const SHUT = `<circle cx="12" cy="12" r="10"/><path d="M14.31 8l5.74 9.94M9.69 8h11.48M7.38 12l5.74-9.94M9.69 16L3.95 6.06M14.31 16H2.83M16.62 12l-5.74 9.94"/>`;
const ic = (p, sz = 20, sw = 2) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const HARMS = [
  ["fri", "Fri", "Fri: hver lampe flyttes for sig", [[5.6, 7.2, "#8B6CFF"], [16.6, 6.4, "#2FB57A"], [12.8, 18.2, "#FFB547"]]],
  ["ens", "Ens", "Ens: alle tændte lamper får samme lys", [[17.9, 6.9, "#8B6CFF"], [17.9, 6.9, "#8B6CFF"], [17.9, 6.9, "#8B6CFF"]]],
  ["analog", "Analog", "Analog: de andre følger med i nabofarverne", [[11, 3, "#F0603A"], [17.9, 7, "#FFB547"], [4.1, 7, "#E84393"]]],
  ["kontrast", "Kontrast", "Kontrast: hver anden lampe på den modsatte side af hjulet", [[11, 3, "#FFB547"], [9.6, 19, "#3D7BE0"], [11, 19, "#3D7BE0"]]],
  ["varm", "Varm hvid", "Varm hvid: alle på den varme del af den hvide ring", [[6.5, 13.5, "#FF9A3C"], [9, 11, "#FFBE6E"], [11, 11, "#FF9A3C"]]],
];

export function layer(ctx, room, opts = {}) {
  const tab = S.tab[room.id] === "stem" ? "stem" : "lys";
  const lamps = lampsOf(ctx, room);
  const moods = moodsWithUse(ctx, room, lamps);
  watchScenes(ctx, room, moods, lamps);
  const cur = currentMood(ctx, room, moods, lamps);
  const { t, esc } = ctx;
  const seg = `<div class="v5l-seg" role="group" aria-label="${esc(t("Vis lamper eller stemninger"))}"><span class="v5l-ind${tab === "stem" ? " r" : ""}" aria-hidden="true"></span>
    <button data-act="v5l-tab" data-k="lys" aria-pressed="${tab === "lys"}">${ic(BULB, 20)}${esc(t("Lys"))}</button>
    <button data-act="v5l-tab" data-k="stem" aria-pressed="${tab === "stem"}">${ic(CAM, 20)}${esc(t("Stemninger"))}</button></div>`;
  const body = tab === "lys" ? lysView(ctx, room, lamps, moods, cur, opts) : stemView(ctx, room, lamps, moods, cur, opts);
  const toast = S.toast && S.toast.room === room.id && S.toast.until > Date.now() ? `<div class="v5l-toast" role="status"><span>${esc(S.toast.text)}</span>${S.toast.undo ? `<button data-act="v5l-undo" data-k="${esc(S.toast.undo)}">${esc(t("Fortryd"))}</button>` : ""}</div>` : "";
  return { html: `<div class="v5l-root${opts.layout === "wide" ? " wide" : ""}" data-room="${esc(room.id)}">${seg}${body}${toast}</div>` };
}

function chipsRow(ctx, room, lamps, moods, cur) {
  const { t, esc } = ctx;
  const chip = (m) => {
    const on = m.id === cur;
    return `<button class="v5l-chip${on ? " on" : ""}" data-act="v5l-mood" data-id="${esc(m.id)}" aria-pressed="${on}" aria-label="${esc(m.name + (on ? ", " + t("tændt nu") : "") + ". " + usedTxt(ctx, m))}"><span class="v5l-sw" style="background:${glowOf(lamps, m.L, false)},#2A2440"></span>${esc(m.name)}</button>`;
  };
  const off = `<button class="v5l-chip hv" data-act="v5l-off" aria-label="${esc(t("Sluk alt, Hverdagsros handling: slukker alle lamper i rummet, og kan fortrydes"))}">${ic(POWER, 20, 2.4)}${esc(t("Sluk alt"))}</button>`;
  const list = moods.map(chip);
  list.splice(Math.min(3, list.length), 0, off);
  return `<div class="v5l-row" role="group" aria-label="${esc(t("Stemninger, mest brugt først"))}">${list.join("")}<span class="v5l-end" aria-hidden="true"></span></div>`;
}

function lysView(ctx, room, lamps, moods, cur, opts) {
  const { t, esc } = ctx;
  const harm = S.harm[room.id] || "fri";
  const hidden = S.hid[room.id] || {};
  const dims = lamps.filter((l) => l.kind !== "plug");
  const plugs = lamps.filter((l) => l.kind === "plug");
  const anyOn = lamps.some((l) => l.on);
  const litDims = dims.filter((l) => l.on);
  const avg = avgOf(lamps);
  const curName = cur ? moods.find((m) => m.id === cur)?.name : "";
  const roomWord = room.name;
  const sub = anyOn ? [t("{n} af {total} tændt", { n: lamps.filter((l) => l.on).length, total: lamps.length }), curName].filter(Boolean).join(" · ") : t("Alt slukket");
  const whole = `<div class="v5l-card v5l-whole">
    <div class="v5l-wh"><button class="v5l-pow${anyOn ? " on" : ""}" data-act="v5l-power" aria-pressed="${anyOn}" aria-label="${esc(anyOn ? t("Sluk hele rummet") : t("Tænd rummet igen"))}">${ic(POWER, 22, 2.4)}</button>
      <div class="v5l-wt"><b>${esc(t("Hele rummet"))}</b><span>${esc(sub)}</span></div><span class="v5l-wv" aria-hidden="true">${dims.length ? (litDims.length ? `${avg} %` : anyOn ? esc(t("Til")) : esc(t("Fra"))) : anyOn ? esc(t("Til")) : esc(t("Fra"))}</span></div>
    ${dims.length ? `<div class="v5l-dim"><span class="v5l-tr" aria-hidden="true"></span><span class="v5l-fill" aria-hidden="true" style="width:${avg}%"></span><input type="range" min="0" max="100" step="1" value="${avg}" data-in="v5l-dim" data-room="${esc(room.id)}" aria-label="${esc(t("Dæmp hele rummet. Gennemsnit af de tændte lamper"))}"></div>` : ""}
  </div>`;
  return `<div class="v5l-view">${chipsRow(ctx, room, lamps, moods, cur)}${whole}${dims.length ? prism(ctx, room, lamps, harm, hidden) : ""}${!dims.length && plugs.length ? `<div class="v5l-card">${plugRows(ctx, room, plugs)}</div>` : ""}</div>`;
}

/* The lamps on the wheel, one tile each (name, on/off and %, a dot in its colour), most used first. Tap = on/off;
   hold (or right-click) = pick it on the wheel. A lamp that doesn't answer is dashed, "Svarer ikke". */
function lampTiles(ctx, room, dims, hidden, sel) {
  const { t, esc } = ctx;
  const list = dims.filter((l) => !hidden[l.id]);
  if (!list.length) return "";
  const u = usage(ctx, list.map((l) => l.ent), 30);
  const eve = new Date().getHours() >= 17;
  const key = (l) => (u?.[l.ent] ? (eve ? u[l.ent].evenings * 1000 : 0) + u[l.ent].n : 0);
  const order = new Map(list.map((l, i) => [l.id, i]));
  const sorted = [...list].sort((a, b) => !!a.off - !!b.off || key(b) - key(a) || order.get(a.id) - order.get(b.id));
  const used = u && list.some((l) => u[l.ent]?.n);
  const hint = used ? (eve ? t("Hverdagsro: mest brugt om aftenen først") : t("Hverdagsro: mest brugt først")) : "";
  const tiles = sorted
    .map((l) => {
      const on = l.on && !l.off, isSel = sel?.id === l.id;
      const val = l.kind !== "color" || l.mode === "ct" ? `${l.ct} K` : `${hueName(ctx, l.hue)} ${Math.round(l.sat * 100)} %`;
      const label = l.off
        ? `${l.name}, ${t("svarer ikke")}`
        : (on ? t("Sluk {name}, nu {bri} procent, {val}", { name: l.name, bri: l.bri, val }) : t("Tænd {name}", { name: l.name })) + ". " + t("Hold for at justere den på hjulet");
      return `<button class="v5l-tile${on ? " on" : ""}${l.off ? " na" : ""}${isSel ? " sel" : ""}" data-act="v5l-tile" data-v5l-tile="1" data-id="${esc(l.id)}" aria-pressed="${on}" aria-label="${esc(label)}" style="--tc:${rgbS(lampRgb(l))}"${l.off ? " disabled" : ""}><span class="v5l-tn">${esc(l.name)}</span><span class="v5l-tv"><span class="v5l-td" aria-hidden="true"></span>${esc(l.off ? t("Svarer ikke") : on ? `${l.bri} %` : t("Fra"))}</span></button>`;
    })
    .join("");
  return `<div class="v5l-lamps"><div class="v5l-lh"><b>${esc(t("Lamperne"))}</b>${hint ? `<span>${esc(hint)}</span>` : ""}</div><div class="v5l-tiles" role="group" aria-label="${esc(t("Lamperne"))}">${tiles}</div></div>`;
}

function plugRows(ctx, room, plugs) {
  const { t, esc } = ctx;
  return plugs.map((p) => `<button class="v5l-plug${p.on && !p.off ? " on" : ""}${p.off ? " na" : ""}" data-act="v5l-lamp" data-id="${esc(p.id)}" aria-pressed="${p.on && !p.off}" aria-label="${esc(`${p.name}, ${t("stik, kun tænd og sluk")}. ${p.off ? t("Svarer ikke") : p.on ? t("Tændt") : t("Slukket")}`)}"${p.off ? " disabled" : ""}>${ic(PLUG, 20)}<span class="v5l-pt"><b>${esc(p.name)}</b><span>${esc(p.off ? t("Svarer ikke") : `${t("Stik · kun tænd/sluk")} · ${p.on ? t("Til") : t("Fra")}`)}</span></span><span class="v5l-sw2" aria-hidden="true"><i></i></span></button>`).join("");
}

function prism(ctx, room, lamps, harm, hidden) {
  const { t, esc } = ctx;
  const dims = lamps.filter((l) => l.kind !== "plug");
  const plugs = lamps.filter((l) => l.kind === "plug");
  const selId = S.sel[room.id];
  const sel = dims.find((l) => l.id === selId && l.on && !hidden[l.id]) || null;
  const anyOn = lamps.some((l) => l.on);
  const litDims = dims.filter((l) => l.on);
  const avg = avgOf(lamps);
  const lead = leadOf(lamps, sel?.id, hidden);
  // Handles: lit lamps where their light is; off lamps parked where their last light was (or the next free spot).
  const PI = Math.PI / 180;
  const hs = dims.filter((l) => !hidden[l.id]).map((l) => {
    const p = polar(l);
    return { l, th: p.th, r: p.r, x: p.r * Math.cos(p.th * PI), y: p.r * Math.sin(p.th * PI), k: 0 };
  });
  const spots = [];
  hs.filter((h) => h.l.on).forEach((h) => {
    const under = spots.filter((q) => Math.hypot(q.x - h.x, q.y - h.y) < 10).length;
    h.k = under;
    spots.push({ x: h.x + under * 7, y: h.y - under * 7 });
  });
  hs.filter((h) => !h.l.on).forEach((h) => {
    for (const d of [0, 24, -24, 48, -48, 72, -72, 96, -96, 120, -120, 150, 180]) {
      const th = h.th + d, x = h.r * Math.cos(th * PI), y = h.r * Math.sin(th * PI);
      if (spots.every((q) => Math.hypot(q.x - x, q.y - y) >= 34)) {
        Object.assign(h, { th, x, y });
        break;
      }
    }
    spots.push({ x: h.x, y: h.y });
  });
  S.hpos[room.id] = hs.map((h) => ({ id: h.l.id, x: h.x + h.k * 7, y: h.y - h.k * 7, off: !h.l.on }));
  const pc = (v) => ((v + 165) / 330 * 100).toFixed(2) + "%";
  const handles = hs
    .map((h) => {
      const L = h.l, on = L.on, c = lampRgb(L), X = h.x + h.k * 7, Y = h.y - h.k * 7, isSel = sel?.id === L.id;
      const ux = h.r ? h.x / h.r : 0, uy = h.r ? h.y / h.r : 1, tw = L.name.length * 6.2 + 14;
      const d = 20 + Math.abs(ux) * tw / 2 + Math.abs(uy) * 10;
      const tag = h.k ? "" : `<span class="v5l-tag${on ? "" : " off"}" style="left:calc(50% + ${(ux * d).toFixed(1)}px);top:calc(50% + ${(uy * d).toFixed(1)}px)">${esc(L.name)}</span>`;
      const val = L.kind !== "color" || L.mode === "ct" ? `${L.ct} K` : `${hueName(ctx, L.hue)} ${Math.round(L.sat * 100)} %`;
      const label = on ? t("{name}, {val}, {bri} procent. Træk for at flytte, tryk for kun at styre denne lampe", { name: L.name, val, bri: L.bri }) : t("{name}, slukket. Tryk for at tænde, eller træk den hen hvor den skal lyse", { name: L.name });
      return `<div class="v5l-h${on ? " on" : " off"}${isSel ? " sel" : ""}" data-id="${esc(L.id)}" style="left:${pc(X)};top:${pc(Y)};--hc:${rgbS(c)};z-index:${isSel ? 8 : on ? 7 - Math.min(6, h.k) : 2}">
        ${on && !h.k ? `<span class="v5l-halo" style="opacity:${(0.35 + L.bri / 180).toFixed(2)}"></span>` : ""}<button class="v5l-hb" data-drag="1" aria-label="${esc(label)}" aria-pressed="${isSel}"${L.off ? " disabled" : ""}><span class="v5l-disc"></span></button>${tag}</div>`;
    })
    .join("");
  // Centre and glow
  let mix = [0, 0, 0], w = 0, ks = 0, kw = 0;
  lamps.filter((l) => l.on).forEach((l) => {
    const ww = l.kind === "plug" ? 55 : l.bri, c = lampRgb(l);
    mix = mix.map((v, i) => v + c[i] * ww);
    w += ww;
    if (l.kind !== "plug" && l.mode === "ct") {
      ks += l.ct * l.bri;
      kw += l.bri;
    }
  });
  const mixRgb = w ? mix.map((v) => Math.round(v / w)) : [214, 209, 230];
  const K = kw ? Math.round(ks / kw / 50) * 50 : null;
  const hues = [...new Set(litDims.filter((l) => l.kind === "color" && l.mode === "hs").map((l) => hueName(ctx, l.hue)))];
  const cRgb = sel ? lampRgb(sel) : mixRgb;
  let cBig, cName, cSub;
  if (sel) [cBig, cName, cSub] = [`${sel.bri} %`, sel.name, sel.kind !== "color" || sel.mode === "ct" ? `${sel.ct} K` : hueName(ctx, sel.hue)];
  else if (!anyOn) [cBig, cName, cSub] = [t("Fra"), t("Hele rummet"), t("Alt slukket")];
  else if (!litDims.length) [cBig, cName, cSub] = [t("Til"), t("Kun stik"), ""];
  else [cBig, cName, cSub] = [`${avg} %`, t("Hele rummet"), hues.length ? hues.slice(0, 2).join(" · ") : K ? `${K} K` : ""];
  const tVal = sel ? sel.bri : avg;
  const glowA = sel || anyOn ? 0.1 + ((sel ? sel.bri : litDims.length ? avg : 60) / 100) * 0.35 : 0;
  const varm = harm === "varm";
  const fWarm = fK(3000) * 240;
  const tempStops = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((f) => `${rgbS(ctRgb(kF(f)))} ${(f * 240).toFixed(1)}deg`).join(",");
  const hueStops = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360].map((h) => `hsl(${h},90%,60%) ${h}deg`).join(",");
  const kTh = -75 + tVal * 3.3;
  // the brightness arc: r 150 from -75° clockwise 330°
  const arc = (a0, a1) => {
    const p = (a) => [165 + 150 * Math.cos(a * PI), 165 + 150 * Math.sin(a * PI)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)}A150 150 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  const harmRow = `<div class="v5l-harm" role="group" aria-label="${esc(t("Harmoni: hvordan lamperne følger hinanden på hjulet"))}">${HARMS.map(([k, n, label, d]) => `<button data-act="v5l-harm" data-k="${k}" aria-pressed="${harm === k}" aria-label="${esc(t(label))}"><svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="7.5" fill="none" stroke="${k === "varm" ? "#FFC98A" : "#C9C3E0"}" stroke-width="2"/>${d.map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="2.6" fill="${c}"/>`).join("")}</svg><span>${esc(t(n))}</span></button>`).join("")}</div>`;
  const selRow = sel
    ? `<div class="v5l-sel"><span class="v5l-sd" style="background:${rgbS(lampRgb(sel))}" aria-hidden="true"></span><div><b>${esc(sel.name)}</b><span>${esc(`${sel.bri} % · ${sel.kind !== "color" || sel.mode === "ct" ? `${sel.ct} K` : hueName(ctx, sel.hue)}`)}</span></div>
      <button class="v5l-sb warm" data-act="v5l-lamp" data-id="${esc(sel.id)}" aria-label="${esc(t("Sluk {name}", { name: sel.name }))}">${ic(POWER, 19, 2.4)}</button>
      <button class="v5l-sb" data-act="v5l-hide" data-id="${esc(sel.id)}" aria-label="${esc(t("Skjul {name} på hjulet", { name: sel.name }))}">${ic(EYE_OFF, 18, 2.2)}</button>
      <button class="v5l-all" data-act="v5l-sel" data-id="" aria-label="${esc(t("Tilbage til hele rummet"))}">${esc(t("Alle"))}</button></div>`
    : "";
  const hid = dims.filter((l) => hidden[l.id]);
  return `<div class="v5l-card v5l-prism">${harmRow}
    <div class="v5l-wheel" data-room="${esc(room.id)}" style="--glow:${glowA.toFixed(2)};--cg:${rgbS(cRgb, 0.9)};--cg2:${rgbS(cRgb, 0.45)};--cg0:${rgbS(cRgb, 0)}">
      <span class="v5l-glow" aria-hidden="true"></span>
      <svg class="v5l-arc" viewBox="0 0 330 330" aria-hidden="true"><defs><linearGradient id="v5l-brig-${esc(room.id).replace(/[^a-z0-9]/gi, "")}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFD58A"/><stop offset="1" stop-color="#F59E0B"/></linearGradient></defs><path d="${arc(-75, 255)}" fill="none" stroke="var(--v5l-track)" stroke-width="10" stroke-linecap="round"/>${tVal > 0 ? `<path class="v5l-bfill" d="${arc(-75, Math.max(-74.5, kTh))}" fill="none" stroke="url(#v5l-brig-${esc(room.id).replace(/[^a-z0-9]/gi, "")})" stroke-width="10" stroke-linecap="round"/>` : ""}</svg>
      <span class="v5l-sun" aria-hidden="true">${ic(SUN, 16, 2.2)}</span>
      <span class="v5l-hue" aria-hidden="true" style="background:radial-gradient(circle closest-side,#fff 60.9%,rgba(255,255,255,0) 100%),conic-gradient(${hueStops});filter:saturate(${litDims.length ? 1 : 0.35})"></span>
      <span class="v5l-veil" aria-hidden="true" style="opacity:${varm ? 1 : 0}"></span>
      <span class="v5l-temp" aria-hidden="true" style="background:conic-gradient(from 240deg,${tempStops},transparent 240deg)"></span>
      <span class="v5l-capw" aria-hidden="true" style="background:${rgbS(ctRgb(2200))}"></span><span class="v5l-capc" aria-hidden="true" style="background:${rgbS(ctRgb(6500))};opacity:${varm ? 0.25 : 1}"></span>
      <span class="v5l-rveil" aria-hidden="true" style="background:conic-gradient(from ${(240 + fWarm).toFixed(1)}deg,rgba(255,255,255,.8) 0deg ${(240 - fWarm + 0.5).toFixed(1)}deg,transparent ${(240 - fWarm + 0.5).toFixed(1)}deg);opacity:${varm ? 1 : 0}"></span>
      <span class="v5l-kw" aria-hidden="true">2200 K</span><span class="v5l-kc" aria-hidden="true" style="opacity:${varm ? 0.45 : 1}">6500 K</span>
      <div class="v5l-centre${sel || anyOn ? " lit" : ""}" style="--cc:${rgbS(cRgb)}"><b>${esc(cBig)}</b><span>${esc(cName)}</span><small>${esc(cSub)}</small></div>
      ${handles}
      <div class="v5l-knob" style="left:${pc(150 * Math.cos(kTh * PI))};top:${pc(150 * Math.sin(kTh * PI))}"><button data-drag="1" role="slider" aria-label="${esc(sel ? t("Lysstyrke for {name}", { name: sel.name }) : t("Lysstyrke for hele rummet"))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${tVal}" aria-valuetext="${esc(tVal ? t("{n} procent", { n: tVal }) : t("slukket"))}" class="${tVal > 0 ? "lit" : ""}"></button></div>
    </div>
    ${selRow}
    ${lampTiles(ctx, room, dims, hidden, sel)}
    ${plugs.length ? plugRows(ctx, room, plugs) : ""}
    ${hid.length ? `<div class="v5l-hid">${esc(t("Skjult"))} ${hid.map((l) => `<button data-act="v5l-show" data-id="${esc(l.id)}" aria-label="${esc(t("Vis {name} på hjulet igen", { name: l.name }))}">${esc(l.name)} · ${esc(t("vis"))}</button>`).join("")}</div>` : ""}
  </div>`;
}

/* ------------------------------------------------------------------ Stemninger */
function lampSnap(lamps) {
  const L = {};
  for (const l of lamps) L[l.ent] = l.on ? (l.kind === "plug" ? { on: true } : { on: true, bri: l.bri, mode: l.mode, ct: l.ct, hue: l.hue, sat: l.sat }) : { on: false };
  return L;
}
const sameL = (a, b) => {
  const ks = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const k of ks) {
    const x = a?.[k] || { on: false }, y = b?.[k] || { on: false };
    if (!!x.on !== !!y.on) return false;
    if (x.on && (Math.abs((x.bri ?? 0) - (y.bri ?? 0)) > 3 || (x.mode || "ct") !== (y.mode || "ct") || (x.mode === "hs" ? Math.abs((x.hue || 0) - (y.hue || 0)) > 6 : Math.abs((x.ct || 0) - (y.ct || 0)) > 150))) return false;
  }
  return true;
};
/* The moods hidden from Mest brugt (under Ret): the member's own choice, kept in their prefs (this panel only when
   no one is chosen). */
const ownHidden = (ctx, room) => new Set(ctx.me ? ctx.me.room_prefs?.[room.id]?.hideMoods || [] : S.hideLocal[room.id] || []);
/* 0.62.1: the family's hidden moods (a Hue scene replaced by a mood "… (egen)"), kept in the room in Husbyggeren */
const famHidden = (ctx, room) => new Set((ctx.data?.house?.rooms || []).find((r) => r.id === room.id)?.page?.hideMoods || []);
const hiddenOf = (ctx, room) => new Set([...ownHidden(ctx, room), ...famHidden(ctx, room)]);
/* hide or show a mood for the whole family (a parent; the room must be in Husbyggeren) */
async function famHide(ctx, room, id, on, extra = null) {
  const house = JSON.parse(JSON.stringify(ctx.data?.house || {}));
  const r = (house.rooms || []).find((x) => x.id === room.id);
  if (!r) return false;
  const set = new Set(r.page?.hideMoods || []);
  if (on) set.add(id);
  else set.delete(id);
  r.page = { ...(r.page || {}), hideMoods: [...set].slice(-120) };
  if (extra) extra(r);
  return !!(await ctx.save("house", house));
}
/* What a mood does to the room: the lamps it changes (from → to), the ones it leaves. A Home Assistant scene sets only
   its own lamps; Hverdagsro's and the saved moods turn the others off. */
function changesOf(ctx, lamps, m) {
  const rows = [], rest = [];
  const members = m.kind === "ha" ? new Set(m.L ? Object.keys(m.L) : sceneMembers(ctx, m.entity, lamps)) : null;
  for (const l of lamps) {
    const inIt = members ? members.has(l.ent) : true;
    if (!inIt) {
      rest.push(l.name);
      continue;
    }
    if (l.off) {
      rows.push({ l, from: l, to: null, na: true });
      continue;
    }
    const to = m.L ? m.L[l.ent] || (m.kind === "ha" ? null : { on: false }) : null;
    // a lamp that is only on or off (a plug): the same when it is on or off in both (0.61.1: "Til → Til")
    const onoff = l.kind === "plug" || l.type === "onoff";
    if (m.L && to && (onoff ? !!to.on === !!l.on : sameL({ x: lampSnap([l])[l.ent] }, { x: to }))) {
      rest.push(l.name);
      continue;
    }
    rows.push({ l, from: l, to, unknown: !m.L });
  }
  return { rows, rest };
}
const orb = (l, v, unknown) => {
  if (unknown) return `<span class="v5l-orb unk" aria-hidden="true">?</span>`;
  if (!v || !v.on) return `<span class="v5l-orb off" aria-hidden="true"></span>`;
  const c = hexRgb(lampHex(l, v)), a = 0.45 + ((v.bri ?? 70) / 100) * 0.55;
  return `<span class="v5l-orb" aria-hidden="true" style="background:${rgbS(c)};box-shadow:0 0 ${(4 + (v.bri ?? 70) / 9).toFixed(0)}px ${rgbS(c, a)}"></span>`;
};
const valTxt = (ctx, l, v) => {
  if (!v || !v.on) return ctx.t("Fra");
  if (l.kind === "plug" || v.bri == null) return ctx.t("Til");
  return `${v.bri} %`;
};
function preview(ctx, room, lamps, moods, id) {
  const m = moods.find((x) => x.id === id);
  if (!m) return "";
  const { t, esc } = ctx;
  const { rows, rest } = changesOf(ctx, lamps, m);
  const live = rows.filter((r) => !r.na).length;
  const sub = !m.L ? t("Lyset kendes ikke endnu – Hverdagsro husker det") : live ? (live === 1 ? t("Ændrer 1 lampe") : t("Ændrer {n} lamper", { n: live })) : t("Ingen ændring – sådan er lyset allerede");
  const list = rows
    .map((r) => {
      const v = r.na ? t("svarer ikke") : r.unknown ? "?" : `${valTxt(ctx, r.l, lampSnap([r.l])[r.l.ent])} → ${valTxt(ctx, r.l, r.to)}`;
      return `<div class="v5l-pvr">${orb(r.l, lampSnap([r.l])[r.l.ent])}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>${r.na ? orb(r.l, lampSnap([r.l])[r.l.ent]) : orb(r.l, r.to, r.unknown)}<b>${esc(r.l.name)}</b><span>${esc(v)}</span></div>`;
    })
    .join("");
  // 0.61.1: nothing would change (the mood is on now): show what the mood sets, lamp by lamp
  let same = "";
  if (m.L && !live) {
    const members = m.kind === "ha" ? new Set(Object.keys(m.L)) : null;
    same = lamps
      .filter((l) => !l.off && (!members || members.has(l.ent)))
      .map((l) => {
        const to = m.L[l.ent] || { on: false };
        return `<div class="v5l-pvr same">${orb(l, to)}<b>${esc(l.name)}</b><span>${esc(valTxt(ctx, l, to))}</span></div>`;
      })
      .join("");
  }
  return `<div class="v5l-pvin" data-room="${esc(room.id)}" aria-label="${esc(t("Hvad {name} ændrer", { name: m.name }))}">
    <div class="v5l-pvh"><div class="v5l-pvht"><b>${esc(m.name)}</b><span>${esc(sub)}</span></div><button class="v5l-pvret" data-act="v5l-edit-start" data-id="${esc(m.id)}">${ic(PEN, 16, 2.4)}${esc(t("Ret"))}</button></div>
    ${list ? `<div class="v5l-pvl">${list}</div>` : ""}
    ${same ? `<div class="v5l-pvl">${same}</div>` : rest.length ? `<p class="v5l-pvrest">${esc(t("Uændret: {names}", { names: rest.join(", ") }))}</p>` : ""}
    <div class="v5l-pva"><button class="v5l-pvset" data-act="v5l-mood" data-id="${esc(m.id)}">${esc(m.L ? t("Sæt {name}", { name: m.name }) : t("Sæt og husk"))}</button><button class="v5l-pvno" data-act="v5l-pvclose">${esc(t("Luk"))}</button></div></div>`;
}
/* ------------------------------------------------------------------ Ret en stemning (0.62.0, canvas round 8)
   "Ret" in the preview: every lamp of the mood with what it can do (colour lamps: white or any colour; white lamps:
   warm to cold; dimmable: brightness; plugs: on/off). The lamps show each change at once; Fortryd (or closing the
   preview) brings back the light from before (Home Assistant's snapshot, as Fortryd after a mood). Gem:
   · a scene made in Home Assistant's scene editor (platform homeassistant, with an id): saved in the scene itself
     (config/scene/config/<id>, so it changes wherever the scene is used), then turned on (its look is taken again);
   · the family's or one's own mood: saved in place;
   · a Hue scene, a script, a scene from YAML or Hverdagsro's own: saved as a new mood "<name> (egen)". */
const PEN = `<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>`;
const editable = (ctx, m) => {
  if (m.kind === "mood") return "mood";
  if (m.kind !== "ha" || !String(m.entity).startsWith("scene.")) return "new";
  const s = ctx.hass.states[m.entity], reg = ctx.hass.entities?.[m.entity];
  return s?.attributes?.id != null && (!reg || reg.platform === "homeassistant") ? "scene" : "new";
};
/* the lamps of the mood (a Home Assistant scene: its own lamps), with their light in the mood */
function edLamps(ctx, room, m) {
  const lamps = lampsOf(ctx, room).filter((l) => !l.off);
  const members = m.kind === "ha" && m.L ? new Set(Object.keys(m.L)) : null;
  return lamps.filter((l) => !members || members.has(l.ent));
}
function edStart(ctx, room, m) {
  const lamps = edLamps(ctx, room, m);
  const draft = {};
  for (const l of lamps) {
    const v = m.L ? m.L[l.ent] : { on: l.on, bri: l.bri, mode: l.mode, ct: l.ct, hue: l.hue, sat: l.sat };
    const on = !!v?.on;
    draft[l.ent] = { on, bri: clamp(Math.round(v?.bri ?? l.bri ?? 60), 1, 100), mode: l.kind === "color" && v?.mode === "hs" ? "hs" : "ct", ct: clamp(v?.ct ?? l.ct ?? 2700, l.min, l.max), hue: Math.round(v?.hue ?? l.hue ?? 30), sat: clamp(v?.sat ?? l.sat ?? 0.85, 0.2, 1) };
  }
  S.ed = { room: room.id, id: m.id, draft, open: lamps[0]?.ent || null, saved: false, sendT: 0 };
  // the light from before (Fortryd), then the mood in the room
  snapshot(ctx, room).catch(() => {});
  edSend(ctx, room, true);
  pvRender(ctx, room);
}
/* the draft in the room: at once, or (a finger on a slider) at most every 300 ms */
function edSend(ctx, room, now = false) {
  const go = () => {
    const ed = S.ed;
    if (!ed) return;
    ed.sendT = 0;
    const lamps = lampsOf(ctx, room);
    const next = lamps.filter((l) => ed.draft[l.ent]).map((l) => ({ ...l, ...ed.draft[l.ent] }));
    sendAll(ctx, room, next, lamps.filter((l) => ed.draft[l.ent]));
  };
  if (now) {
    clearTimeout(S.ed?.sendT);
    return go();
  }
  if (!S.ed.sendT) S.ed.sendT = setTimeout(go, 300);
}
async function edUndo(ctx, room) {
  const ed = S.ed;
  S.ed = null;
  if (!ed || ed.saved) return;
  clearTimeout(ed.sendT);
  forget(room, Object.keys(ed.draft));
  const id = "scene." + undoScene(room);
  if (ctx.hass.states[id]) await ctx.call("scene", "turn_on", { entity_id: id }).catch(() => {});
}
function editHtml(ctx, room, m) {
  const { t, esc } = ctx;
  const ed = S.ed, lamps = edLamps(ctx, room, m), how = editable(ctx, m);
  const CAP = { color: t("Farve og hvid"), white: t("Hvid, varm til kold"), dim: t("Kun lysstyrke"), plug: t("Kun tænd og sluk") };
  const rows = lamps
    .map((l) => {
      const v = ed.draft[l.ent];
      if (!v) return "";
      const open = ed.open === l.ent, L = { ...l, ...v };
      const val = !v.on ? t("Fra") : l.kind === "plug" ? t("Til") : `${v.bri} %${l.kind === "color" && v.mode === "hs" ? ` · ${t("farve")}` : l.kind !== "dim" ? ` · ${v.ct} K` : ""}`;
      const seg = (mode, label) => `<button data-act="v5l-ed-mode" data-k="${esc(l.ent)}" data-v="${mode}" aria-pressed="${v.mode === mode}">${esc(label)}</button>`;
      const ctrl = !open || !v.on
        ? ""
        : `<div class="v5l-edc">
          ${l.kind !== "plug" ? `<label class="v5l-edl"><span>${esc(t("Lys"))}</span><input type="range" min="1" max="100" value="${v.bri}" data-in="v5l-ed-bri" data-k="${esc(l.ent)}" aria-label="${esc(t("Lysstyrke {name}", { name: l.name }))}"></label>` : ""}
          ${l.kind === "color" ? `<div class="v5l-edseg" role="group" aria-label="${esc(t("Hvid eller farve"))}">${seg("ct", t("Hvid"))}${seg("hs", t("Farve"))}</div>` : ""}
          ${l.kind === "color" && v.mode === "hs" ? `<label class="v5l-edl col"><span>${esc(t("Farve"))}</span><input class="v5l-edhue" type="range" min="0" max="359" value="${v.hue}" data-in="v5l-ed-hue" data-k="${esc(l.ent)}" aria-label="${esc(t("Farve {name}", { name: l.name }))}"></label>
            <label class="v5l-edl"><span>${esc(t("Mætning"))}</span><input class="v5l-edsat" type="range" min="20" max="100" value="${Math.round(v.sat * 100)}" data-in="v5l-ed-sat" data-k="${esc(l.ent)}" style="--h:${v.hue}" aria-label="${esc(t("Mætning {name}", { name: l.name }))}"></label>` : ""}
          ${(l.kind === "white" || (l.kind === "color" && v.mode === "ct")) ? `<label class="v5l-edl col"><span>${esc(t("Hvid · {k} K", { k: v.ct }))}</span><input class="v5l-edct" type="range" min="${l.min}" max="${l.max}" step="50" value="${v.ct}" data-in="v5l-ed-ct" data-k="${esc(l.ent)}" aria-label="${esc(t("Hvid {name}", { name: l.name }))}"></label>` : ""}
        </div>`;
      return `<div class="v5l-edr${open ? " open" : ""}">
        <div class="v5l-edh"><button class="v5l-edon" data-act="v5l-ed-on" data-k="${esc(l.ent)}" aria-pressed="${v.on}" aria-label="${esc(v.on ? t("Sluk {name}", { name: l.name }) : t("Tænd {name}", { name: l.name }))}">${orb(L, v)}</button>
          <button class="v5l-edn" data-act="v5l-ed-open" data-k="${esc(l.ent)}" aria-expanded="${open}"><b>${esc(l.name)}</b><small>${esc(CAP[l.kind] || "")}</small></button><span>${esc(val)}</span></div>${ctrl}</div>`;
    })
    .join("");
  const where = how === "scene" ? t("Gemmes i Home Assistant-scenen \"{name}\". Den ændres alle steder, scenen bruges: automationer, kontrolpaneler og stemmestyring.", { name: m.name })
    : how === "mood" ? (m.scope === "family" ? t("Gemmes i familiens stemning.") : t("Gemmes i din stemning."))
    : m.kind === "preset" ? t("Hverdagsros egne stemninger ændres ikke. Den gemmes som en ny stemning.")
    : t("Den kan ikke ændres herfra. Den gemmes som en ny stemning i Hverdagsro.");
  const save = how === "new" ? t("Gem som ny") : t("Gem {name}", { name: m.name });
  return `<div class="v5l-pvin v5l-ed" data-room="${esc(room.id)}" aria-label="${esc(t("Ret {name}", { name: m.name }))}">
    <div class="v5l-pvh"><div class="v5l-pvht"><b>${esc(t("Ret {name}", { name: m.name }))}</b><span>${esc(t("Tryk på en lampe for at rette den"))}</span></div></div>
    <span class="v5l-edlive">${esc(t("Lamperne viser det med det samme"))}</span>
    <div class="v5l-pvl">${rows || `<p class="v5l-pvrest">${esc(t("Der er ingen lamper i stemningen."))}</p>`}</div>
    <p class="v5l-pvrest">${esc(where)}</p>
    <div class="v5l-pva"><button class="v5l-pvset" data-act="v5l-ed-save">${esc(save)}</button><button class="v5l-pvno" data-act="v5l-ed-undo">${esc(t("Fortryd"))}</button></div></div>`;
}
/* the preview (or the mood being edited) drawn again in its sheet, patched so a finger on a slider keeps it */
function pvRender(ctx, room) {
  const el = S.pvSheet?.el;
  if (!el?.isConnected || !S.pvId) return;
  const lamps = lampsOf(ctx, room), moods = moodsWithUse(ctx, room, lamps), m = moods.find((x) => x.id === S.pvId);
  if (!m) return;
  morph(el, own("r5-lys", () => (S.ed && S.ed.id === m.id ? editHtml(ctx, room, m) : preview(ctx, room, lamps, moods, m.id)))());
}
async function edSave(ctx, room) {
  const ed = S.ed;
  if (!ed) return;
  const lamps = lampsOf(ctx, room), moods = moodsWithUse(ctx, room, lamps), m = moods.find((x) => x.id === ed.id);
  if (!m) return;
  clearTimeout(ed.sendT);
  const L = {};
  for (const l of lamps) {
    const v = ed.draft[l.ent];
    if (!v) continue;
    L[l.ent] = !v.on ? { on: false } : l.kind === "plug" ? { on: true } : l.kind === "dim" ? { on: true, bri: v.bri } : v.mode === "hs" ? { on: true, bri: v.bri, mode: "hs", hue: v.hue, sat: v.sat } : { on: true, bri: v.bri, mode: "ct", ct: v.ct };
  }
  const how = editable(ctx, m), { t } = ctx;
  try {
    if (how === "scene") {
      if (!ctx.hass.user?.is_admin) return ctx.toast(t("Kun en administrator i Home Assistant kan ændre scener"));
      const id = ctx.hass.states[m.entity].attributes.id;
      const cfg = await ctx.hass.callApi("GET", `config/scene/config/${encodeURIComponent(id)}`);
      const entities = { ...(cfg?.entities || {}) };
      for (const [ent, v] of Object.entries(L)) entities[ent] = sceneState(ctx, ent, v);
      await ctx.hass.callApi("POST", `config/scene/config/${encodeURIComponent(id)}`, { ...cfg, id, entities });
      // the scene on: the lamps are like it already, and its look is taken again
      setTimeout(() => ctx.call("scene", "turn_on", { entity_id: m.entity }).catch(() => {}), 800);
    } else if (how === "mood") {
      const mood = { ...m.mood, L, at: new Date().toISOString() };
      if (!(await storeMood(ctx, room, mood, m.scope))) return;
    } else {
      const mood = { id: "m" + Date.now().toString(36), name: t("{name} (egen)", { name: m.name }).slice(0, 24), at: new Date().toISOString(), by: ctx.me?.id || null, L };
      // 0.62.1: a scene from Home Assistant (a Hue scene) it replaces is put away: for the whole family when the
      // mood is the family's, else for the member; Fortryd in the message shows it again
      const hideIt = m.kind === "ha";
      const fam = ctx.isParent && !room.pseudo && (S.scope[room.id] || "family") === "family" && (ctx.data?.house?.rooms || []).some((r) => r.id === room.id);
      if (fam && hideIt) {
        if (!(await famHide(ctx, room, m.id, true, (r) => (r.page = { ...(r.page || {}), moods: [mood, ...(r.page?.moods || []).filter((x) => x.id !== mood.id)].slice(0, 24) })))) return;
      } else {
        if (!(await storeMood(ctx, room, mood, fam ? "family" : "me"))) return;
        if (hideIt) await meHide(ctx, room, m.id, true);
      }
      S.picked[room.id] = { id: mood.id, until: Date.now() + 10 * 60e3 };
      if (hideIt) S.unhide = { room: room.id, id: m.id, fam, name: m.name };
    }
  } catch (err) {
    return ctx.toast(String(err?.body?.message || err?.message || err));
  }
  ed.saved = true;
  S.ed = null;
  closePreview();
  if (how === "new" && S.unhide?.id === m.id) toast(ctx, room, t("Gemt som ny · {name} er gemt væk", { name: m.name }), "unhide");
  else toast(ctx, room, how === "new" ? t("Gemt som ny stemning") : t("{name} er gemt", { name: m.name }));
  ctx.render(true);
}
/* hide or show a mood for the member (or this panel when no one is chosen) */
async function meHide(ctx, room, id, on) {
  const set = ownHidden(ctx, room);
  if (on) set.add(id);
  else set.delete(id);
  const list = [...set].slice(-120);
  if (!ctx.me) {
    S.hideLocal[room.id] = list;
    return;
  }
  const all = { ...(ctx.me.room_prefs || {}) };
  all[room.id] = { ...(all[room.id] || {}), hideMoods: list };
  ctx.me.room_prefs = all;
  await ctx.ws("prefs", { member: ctx.me.id, prefs: { room_prefs: all } }).catch((err) => ctx.toast(String(err?.message || err)));
}
/* a lamp's light as Home Assistant's scene editor stores it */
function sceneState(ctx, ent, v) {
  if (!v.on) return { state: "off" };
  const a = ctx.hass.states[ent]?.attributes || {};
  const out = { state: "on" };
  if (v.bri != null && (a.supported_color_modes || []).some((x) => x !== "onoff")) out.brightness = Math.round((v.bri / 100) * 255);
  if (v.mode === "hs") Object.assign(out, { color_mode: "hs", hs_color: [Math.round(v.hue), Math.round((v.sat ?? 1) * 100)] });
  else if (v.ct) Object.assign(out, { color_mode: "color_temp", color_temp_kelvin: Math.round(v.ct) });
  return out;
}
/* a mood kept in the family's room (Husbyggeren) or the member's own prefs; replaces the one with the same id */
async function storeMood(ctx, room, mood, scope) {
  const sc = scope || (ctx.isParent && !room.pseudo ? S.scope[room.id] || "family" : "me");
  const put = (list) => [mood, ...(list || []).filter((x) => x.id !== mood.id)].slice(0, 24);
  if (sc === "family") {
    const house = JSON.parse(JSON.stringify(ctx.data?.house || {}));
    const r = (house.rooms || []).find((x) => x.id === room.id);
    if (!r) {
      ctx.toast(ctx.t("Rummet findes ikke i Husbyggeren"));
      return false;
    }
    r.page = { ...(r.page || {}), moods: put(r.page?.moods) };
    return !!(await ctx.save("house", house));
  }
  if (!ctx.me) {
    ctx.toast(ctx.t("Vælg hvem du er for at gemme"));
    return false;
  }
  const all = { ...(ctx.me.room_prefs || {}) };
  all[room.id] = { ...(all[room.id] || {}), moods: put(all[room.id]?.moods) };
  ctx.me.room_prefs = all;
  await ctx.ws("prefs", { member: ctx.me.id, prefs: { room_prefs: all } });
  return true;
}

/* Hold a print: what it would change, in the panel's own sheet. */
function openPreview(ctx, room, id) {
  S.pvSheet?.close();
  const lamps = lampsOf(ctx, room);
  const html = preview(ctx, room, lamps, moodsWithUse(ctx, room, lamps), id);
  if (!html) return;
  S.pvId = id;
  // closed while a mood is being edited (the backdrop, a pull, Escape): the light from before comes back
  S.pvSheet = ctx.sheet(html, { cls: "v5l-pv", onClose: () => S.ed && !S.ed.saved && edUndo(ctx, room) });
}
const closePreview = () => {
  S.pvSheet?.close();
  S.pvSheet = null;
};
const CAMQ = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#E6E1F5" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="2.6 2.6" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7z"/></svg>`;
const HOUSE = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7v9H4zM10 20v-5h4v5"/></svg>`;
const EYE = `<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6a3 3 0 1 0 0 6z"/>`;
function steady(room, list) {
  const k = room.id, f = S.order[k], now = Date.now();
  if (f && now - S.touched < 60000) {
    const at = (m) => {
      const i = f.indexOf(m.id);
      return i < 0 ? 1e6 + list.indexOf(m) : i;
    };
    const out = list.slice().sort((a, b) => at(a) - at(b));
    S.order[k] = out.map((m) => m.id);
    return out;
  }
  S.order[k] = list.map((m) => m.id);
  return list;
}
function stemView(ctx, room, lamps, moods, cur, opts) {
  const { t, esc } = ctx;
  const now = lampSnap(lamps);
  const shot = S.shot[room.id];
  const curM = moods.find((m) => m.id === cur);
  const lit = lamps.filter((l) => l.on && !l.off);
  const na = lamps.filter((l) => l.off).length;
  const cap = curM ? curM.name : lit.length ? t("Tilpasset · {n} tændt", { n: lit.length }) : t("Alt slukket");
  const camAria = `${t("{room} lige nu", { room: room.name })}: ${cap}. ${lit.map((l) => (l.kind === "plug" ? l.name : `${l.name} ${l.bri} %`)).join(", ")}${na ? ". " + t("{n} lamper svarer ikke", { n: na }) : ""}`;
  const flash = shot && Date.now() - shot.at < 900;
  const camera = `<div class="v5l-cam">
    <span class="v5l-camp" role="img" aria-label="${esc(camAria)}">${pic(ctx, room, lamps, now, { w: 362, h: 262, key: "sc" })}</span>
    <i class="v5l-cnr c1" aria-hidden="true"></i><i class="v5l-cnr c2" aria-hidden="true"></i><i class="v5l-cnr c3" aria-hidden="true"></i>
    <span class="v5l-live"><i aria-hidden="true"></i>${esc(t("Lige nu"))}</span>
    <span class="v5l-cap" aria-live="polite">${esc(cap)}</span>
    <button class="v5l-shut" data-act="v5l-shoot" aria-label="${esc(t("Gem lyset i rummet nu som en stemning"))}"><span>${ic(SHUT, 28, 1.8)}</span></button>
    ${flash ? `<span class="v5l-flash" aria-hidden="true"></span>` : ""}</div>`;
  let print = "";
  if (shot) {
    const twin = moods.find((m) => m.kind !== "ha" && m.L && sameL(m.L, shot.L));
    const parent = ctx.isParent && !room.pseudo;
    const scope = parent ? S.scope[room.id] || "family" : "me";
    const h = new Date(shot.at).getHours();
    const sugg = [h < 10 ? t("Morgen") : h < 17 ? t("Dag") : h < 22 ? t("Aften") : t("Nat"), t("Læselys"), t("Hygge")].filter((x) => !moods.some((m) => m.name === x)).slice(0, 2);
    const ok = !!shot.name;
    print = `<div class="v5l-shot">
      <div class="v5l-shr"><span class="v5l-thumb">${pic(ctx, room, lamps, shot.L, { w: 96, h: 72, key: "ss" })}</span>
      <input class="v5l-in" type="text" maxlength="24" value="${esc(shot.name || "")}" data-in="v5l-name" data-room="${esc(room.id)}" placeholder="${esc(t("Giv billedet et navn"))}" aria-label="${esc(t("Navn på den nye stemning"))}"></div>
      ${twin ? `<p class="v5l-dup">${esc(t("Det ligner {name}", { name: twin.name }))}</p>` : ""}
      ${sugg.length ? `<div class="v5l-sugg">${sugg.map((s) => `<button data-act="v5l-sugg" data-k="${esc(s)}" aria-pressed="${shot.name === s}">${esc(s)}</button>`).join("")}</div>` : ""}
      ${parent && ctx.me ? `<div class="v5l-scope" role="group" aria-label="${esc(t("Hvem stemningen er for"))}"><button data-act="v5l-scope" data-k="family" aria-pressed="${scope === "family"}">${esc(t("Hele familien"))}</button><button data-act="v5l-scope" data-k="me" aria-pressed="${scope === "me"}">${esc(t("Kun mig"))}</button></div>` : ""}
      <div class="v5l-acts"><button class="v5l-save" data-act="v5l-save" ${ok ? "" : "disabled"}>${esc(ok ? t("Gem {name}", { name: shot.name }) : t("Giv den et navn"))}</button><button class="v5l-dis" data-act="v5l-discard">${esc(t("Kassér"))}</button></div></div>`;
  }
  const edit = !!S.edit[room.id];
  const hidden = hiddenOf(ctx, room);
  const nowT = Date.now();
  const card = (m, i) => {
    const isCur = m.id === cur, hid = hidden.has(m.id), unknown = !m.known;
    const dev = m.kind === "ha" && S.dev[m.entity] && nowT - S.dev[m.entity] < 2500;
    const mine = m.kind === "mood" && (m.scope === "me" || ctx.isParent);
    const by = m.kind === "mood" && m.scope !== "me" && m.mood?.by ? ctx.member(m.mood.by) : null;
    const metaTxt = usedTxt(ctx, m);
    const aria = [m.name, m.kind === "preset" ? t("Hverdagsros") : "", isCur ? t("tændt nu") : "", unknown ? t("lyset er ukendt indtil første brug") : "", metaTxt && m.kind !== "preset" ? metaTxt : ""].filter(Boolean).join(", ") + ". " + t("Tryk for at sætte den, hold for at se hvad den ændrer");
    return `<div class="v5l-cw${edit && hid ? " hid" : ""}"><button class="v5l-pol${isCur ? " cur" : ""}${m.kind === "preset" ? " hv" : ""}${S.pressId === m.id ? " v5l-press" : ""}" data-act="v5l-mood" data-v5l-pv="1" data-id="${esc(m.id)}" aria-pressed="${isCur}" aria-label="${esc(aria)}">
      <span class="v5l-ph${unknown ? " unk" : ""}${dev ? " dev" : ""}">${pic(ctx, room, lamps, m.L, { w: 170, h: 124, key: "s" + i, unknown })}${unknown ? `<span class="v5l-q">${CAMQ}</span>` : ""}${isCur ? `<span class="v5l-now">${esc(t("Nu"))}</span>` : ""}${m.kind === "preset" ? `<span class="v5l-hvb">${HOUSE}</span>` : ""}</span>
      <span class="v5l-pn">${esc(m.name)}</span><span class="v5l-pm">${by ? `<i style="background:${esc(by.color || "#6E4AFF")}">${esc(ctx.initials(by))}</i>` : ""}${esc(metaTxt)}</span></button>
      ${edit ? `<button class="v5l-eye" data-act="v5l-hidemood" data-id="${esc(m.id)}" aria-pressed="${hid}" aria-label="${esc((hid ? t("Vis {name} i Mest brugt", { name: m.name }) : t("Skjul {name} i Mest brugt", { name: m.name })))}"><span>${ic(hid ? EYE_OFF : EYE, 18, 2)}</span></button>` : ""}
      ${edit && mine ? `<button class="v5l-del" data-act="v5l-del" data-id="${esc(m.id)}" aria-label="${esc(t("Slet {name}", { name: m.name }))}">${ic(`<path d="M6 6l12 12M18 6L6 18"/>`, 14, 2.6)}</button>` : ""}</div>`;
  };
  // 0.62.2: the prints keep their places while they are used (a mood just set moves first only when the page has
  // been left alone for a minute, or the room or the layer is opened again)
  const known = steady(room, moods.filter((m) => m.known));
  let i = 0;
  const grid = (list) => `<div class="v5l-grid">${list.map((m) => card(m, i++)).join("")}</div>`;
  let groups = "";
  if (!edit) groups = grid(known.filter((m) => !hidden.has(m.id)).slice(0, 6));
  else {
    const old = moods.filter((m) => !m.known && m.grp !== 4), never = moods.filter((m) => !m.known && m.grp === 4);
    const help = (on) => (on ? `<button class="v5l-help" data-act="v5l-help" aria-expanded="${!!S.help}" aria-label="${esc(t("Hvorfor er nogle billeder grå?"))}"><span>?</span></button>` : "");
    const helpP = S.help ? `<p class="v5l-helpp">${esc(t("Hue fortæller ikke Home Assistant, hvordan en scene ser ud – kun hvilke lamper den hører til. Første gang I bruger den, tager Hverdagsro billedet af lyset."))}</p>` : "";
    groups = grid(known);
    if (old.length) groups += `<div class="v5l-gh"><span>${esc(t("Brugt før"))}</span>${help(true)}</div>${helpP}${grid(old)}`;
    if (never.length) groups += `<div class="v5l-gh"><span>${esc(t("Aldrig brugt · {n}", { n: never.length }))}</span>${help(!old.length)}</div>${!old.length ? helpP : ""}${grid(never)}`;
  }
  const board = moods.length
    ? `<div class="v5l-bh"><span>${esc(edit ? t("Alle {n}", { n: moods.length }) : t("Mest brugt"))}</span><button class="v5l-ret${edit ? " on" : ""}" data-act="v5l-edit" aria-pressed="${edit}">${esc(edit ? t("Færdig") : t("Ret"))}</button></div>
      <div class="v5l-board" role="group" aria-label="${esc(t("Stemningerne i rummet"))}">${groups}</div>
      ${!edit && moods.length > Math.min(6, known.filter((m) => !hidden.has(m.id)).length) ? `<button class="v5l-more" data-act="v5l-edit">${esc(t("Se alle {n}", { n: moods.length }))}</button>` : ""}`
    : `<p class="v5l-empty">${esc(t("Ingen stemninger endnu. Tag et billede af lyset, når det er som du vil have det."))}</p>`;
  return `<div class="v5l-view v5l-stem">${camera}${print}${board}</div>`;
}
/* ------------------------------------------------------------------ acts */
const roomFrom = (ctx, el) => roomOf(ctx, el.closest("[data-room]")?.dataset.room);
function toast(ctx, room, text, undo = null) {
  S.toast = { room: room.id, text, undo, until: Date.now() + 4000 };
  clearTimeout(S.toastT);
  S.toastT = setTimeout(() => {
    S.toast = null;
    ctx.render();
  }, 4050);
}
/* Before a mood: Home Assistant's own snapshot of the lamps (the room's undo scene), so Fortryd brings them back. */
async function snapshot(ctx, room) {
  const ents = lampsOf(ctx, room).filter((l) => !l.off).map((l) => l.ent);
  if (ents.length) await ctx.call("scene", "create", { scene_id: undoScene(room), snapshot_entities: ents });
}
async function applyMood(ctx, room, m) {
  const lamps = lampsOf(ctx, room);
  await snapshot(ctx, room);
  S.picked[room.id] = { id: m.id, until: Date.now() + 10 * 60e3 };
  closePreview();
  if (m.kind === "ha") {
    // A scene not seen yet: this is its first picture (the page takes it 4 s from now if the integration doesn't).
    toast(ctx, room, ctx.t(m.known && !m.est ? "{name} · sat" : "{name} · nyt billede", { name: m.name }), "undo");
    ctx.render(true);
    return ctx.call(m.entity.split(".")[0], "turn_on", { entity_id: m.entity });
  }
  const next = lamps.map((l) => {
    const v = m.L?.[l.ent];
    if (!v) return { ...l, on: false };
    if (!v.on) return { ...l, on: false };
    return { ...l, on: true, bri: v.bri ?? l.bri, mode: l.kind === "color" && v.mode === "hs" ? "hs" : "ct", ct: v.ct ? clamp(v.ct, l.min, l.max) : l.ct, hue: v.hue ?? l.hue, sat: v.sat ?? l.sat };
  });
  toast(ctx, room, ctx.t("{name} · sat", { name: m.name }), "undo");
  await sendAll(ctx, room, next, lamps.map((l) => ({ ...l, bri: -1 })));
  ctx.render(true);
}
async function saveMood(ctx, room) {
  const shot = S.shot[room.id];
  if (!shot || !shot.name) return;
  const mood = { id: "m" + Date.now().toString(36), name: shot.name.slice(0, 24), at: new Date().toISOString(), by: ctx.me?.id || null, L: shot.L };
  const scope = ctx.isParent && !room.pseudo ? S.scope[room.id] || "family" : "me";
  if (scope === "family") {
    const house = JSON.parse(JSON.stringify(ctx.data?.house || {}));
    const r = (house.rooms || []).find((x) => x.id === room.id);
    if (!r) return ctx.toast(ctx.t("Rummet findes ikke i Husbyggeren"));
    r.page = { ...(r.page || {}), moods: [mood, ...(r.page?.moods || [])].slice(0, 24) };
    if (!(await ctx.save("house", house))) return;
  } else {
    if (!ctx.me) return ctx.toast(ctx.t("Vælg hvem du er for at gemme"));
    const all = { ...(ctx.me.room_prefs || {}) };
    all[room.id] = { ...(all[room.id] || {}), moods: [mood, ...(all[room.id]?.moods || [])].slice(0, 24) };
    ctx.me.room_prefs = all;
    try {
      await ctx.ws("prefs", { member: ctx.me.id, prefs: { room_prefs: all } });
    } catch (err) {
      return ctx.toast(String(err?.message || err));
    }
  }
  delete S.shot[room.id];
  S.picked[room.id] = { id: mood.id, until: Date.now() + 10 * 60e3 };
  toast(ctx, room, ctx.t("{name} er gemt", { name: mood.name }));
  ctx.render(true);
}
async function deleteMood(ctx, room, id) {
  const fam = (room.page?.moods || []).find((m) => m.id === id);
  const mine = (ctx.me?.room_prefs?.[room.id]?.moods || []).find((m) => m.id === id);
  if (fam && ctx.isParent) {
    const house = JSON.parse(JSON.stringify(ctx.data?.house || {}));
    const r = (house.rooms || []).find((x) => x.id === room.id);
    if (!r) return;
    r.page = { ...(r.page || {}), moods: (r.page?.moods || []).filter((m) => m.id !== id) };
    S.removed = { room: room.id, scope: "family", mood: fam };
    await ctx.save("house", house);
  } else if (mine && ctx.me) {
    const all = { ...(ctx.me.room_prefs || {}) };
    all[room.id] = { ...(all[room.id] || {}), moods: (all[room.id]?.moods || []).filter((m) => m.id !== id) };
    ctx.me.room_prefs = all;
    S.removed = { room: room.id, scope: "me", mood: mine };
    await ctx.ws("prefs", { member: ctx.me.id, prefs: { room_prefs: all } }).catch((err) => ctx.toast(String(err?.message || err)));
  } else return;
  toast(ctx, room, ctx.t("{name} er slettet", { name: (fam || mine).name }), "restore");
  ctx.render(true);
}

const acts = {
  "v5l-tab": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    S.tab[room.id] = el.dataset.k;
    S.touched = 0; // the moods opened again: in their order now
    ctx.render(true);
  },
  "v5l-mood": (el, ev, ctx) => {
    // the click that ends a long press only opens the preview
    if (el.dataset.v5lPv && S.held && Date.now() - S.held < 700) {
      S.held = 0;
      return;
    }
    const room = roomFrom(ctx, el);
    if (!room) return;
    const m = moodsWithUse(ctx, room, lampsOf(ctx, room)).find((x) => x.id === el.dataset.id);
    if (m) return applyMood(ctx, room, m);
  },
  // Sluk alt: the same as the pull cord (hv-room5.js slukAlt), with its Fortryd in the room's top.
  "v5l-off": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room || !lampsOf(ctx, room).some((l) => l.on)) return;
    return slukAlt(ctx, room.id);
  },
  "v5l-undo": async (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    const k = el.dataset.k;
    S.toast = null;
    delete S.picked[room.id];
    if (k === "unhide" && S.unhide && S.unhide.room === room.id) {
      const u = S.unhide;
      S.unhide = null;
      if (u.fam) await famHide(ctx, room, u.id, false);
      else await meHide(ctx, room, u.id, false);
      return ctx.render(true);
    }
    if (k === "restore" && S.removed && S.removed.room === room.id) {
      const { scope, mood } = S.removed;
      S.removed = null;
      if (scope === "family") {
        const house = JSON.parse(JSON.stringify(ctx.data?.house || {}));
        const r = (house.rooms || []).find((x) => x.id === room.id);
        if (r) {
          r.page = { ...(r.page || {}), moods: [mood, ...(r.page?.moods || [])].slice(0, 24) };
          await ctx.save("house", house);
        }
      } else if (ctx.me) {
        const all = { ...(ctx.me.room_prefs || {}) };
        all[room.id] = { ...(all[room.id] || {}), moods: [mood, ...(all[room.id]?.moods || [])].slice(0, 24) };
        ctx.me.room_prefs = all;
        await ctx.ws("prefs", { member: ctx.me.id, prefs: { room_prefs: all } }).catch((err) => ctx.toast(String(err?.message || err)));
      }
      return ctx.render(true);
    }
    const id = "scene." + undoScene(room);
    if (!ctx.hass.states[id]) return ctx.render(true);
    for (const id2 of Object.keys(S.local)) delete S.local[id2];
    ctx.render(true);
    return ctx.call("scene", "turn_on", { entity_id: id });
  },
  "v5l-power": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (room) return roomToggle(ctx, room.id);
  },
  "v5l-harm": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    const k = el.dataset.k;
    S.harm[room.id] = k;
    const hidden = S.hid[room.id] || {};
    let lamps = lampsOf(ctx, room);
    const ld = leadOf(lamps, S.sel[room.id], hidden);
    if (ld && (k === "analog" || k === "kontrast")) {
      lamps = lamps.map((l) => {
        if (l.id !== ld || l.kind !== "color" || l.mode !== "ct") return l;
        const f = fK(l.ct);
        return { ...l, mode: "hs", ...(f <= 0.68 ? { hue: Math.round(26 + (f / 0.68) * 14), sat: Math.round((0.85 - (f / 0.68) * 0.5) * 100) / 100 } : { hue: 212, sat: Math.round((0.25 + ((f - 0.68) / 0.32) * 0.2) * 100) / 100 }) };
      });
    }
    const next = arrange(lamps, ld, k, hidden);
    ctx.render(true);
    if (next !== lamps || k === "analog" || k === "kontrast") return sendAll(ctx, room, next, lampsOf(ctx, room)).then(() => ctx.render(true));
  },
  "v5l-lamp": async (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    const lamps = lampsOf(ctx, room), L = lamps.find((l) => l.id === el.dataset.id);
    if (!L || L.off) return;
    if (S.sel[room.id] === L.id && L.on) delete S.sel[room.id];
    delete S.picked[room.id];
    await sendLamp(ctx, room, { ...L, on: !L.on }, null);
    repaint(ctx, room);
    ctx.render(true);
  },
  // A lamp's tile under the wheel: on/off (the click that ends a hold only picks it).
  "v5l-tile": async (el, ev, ctx) => {
    if (S.held && Date.now() - S.held < 700) {
      S.held = 0;
      return;
    }
    const room = roomFrom(ctx, el);
    if (!room) return;
    const lamps = lampsOf(ctx, room), L = lamps.find((l) => l.id === el.dataset.id);
    if (!L || L.off) return;
    delete S.picked[room.id];
    if (L.on) {
      if (S.sel[room.id] === L.id) delete S.sel[room.id];
      await sendAll(ctx, room, lamps.map((l) => (l.id === L.id ? { ...l, on: false } : l)), lamps);
    } else await tileOn(ctx, room, lamps, L);
    ctx.render(true);
  },
  "v5l-sel": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    if (el.dataset.id) S.sel[room.id] = el.dataset.id;
    else delete S.sel[room.id];
    ctx.render(true);
  },
  "v5l-hide": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    S.hid[room.id] = { ...(S.hid[room.id] || {}), [el.dataset.id]: true };
    delete S.sel[room.id];
    ctx.render(true);
  },
  "v5l-show": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    const h = { ...(S.hid[room.id] || {}) };
    delete h[el.dataset.id];
    S.hid[room.id] = h;
    ctx.render(true);
  },
  "v5l-shoot": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    S.shot[room.id] = { at: Date.now(), L: lampSnap(lampsOf(ctx, room)), name: "" };
    ctx.render(true);
    setTimeout(() => ctx.render(), 950);
  },
  "v5l-sugg": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room || !S.shot[room.id]) return;
    S.shot[room.id].name = el.dataset.k;
    ctx.render(true);
  },
  "v5l-scope": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    S.scope[room.id] = el.dataset.k;
    ctx.render(true);
  },
  "v5l-save": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (room) return saveMood(ctx, room);
  },
  "v5l-discard": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    delete S.shot[room.id];
    ctx.render(true);
  },
  "v5l-edit": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    S.edit[room.id] = !S.edit[room.id];
    S.help = false;
    ctx.render(true);
  },
  "v5l-help": (el, ev, ctx) => {
    S.help = !S.help;
    ctx.render(true);
  },
  "v5l-pvclose": () => closePreview(),
  // Ret en stemning (0.62.0)
  "v5l-edit-start": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    const m = moodsWithUse(ctx, room, lampsOf(ctx, room)).find((x) => x.id === el.dataset.id);
    if (m) edStart(ctx, room, m);
  },
  "v5l-ed-open": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room || !S.ed) return;
    S.ed.open = S.ed.open === el.dataset.k ? null : el.dataset.k;
    pvRender(ctx, room);
  },
  "v5l-ed-on": (el, ev, ctx) => {
    const room = roomFrom(ctx, el), v = S.ed?.draft[el.dataset.k];
    if (!room || !v) return;
    v.on = !v.on;
    if (v.on) S.ed.open = el.dataset.k;
    edSend(ctx, room, true);
    pvRender(ctx, room);
  },
  "v5l-ed-mode": (el, ev, ctx) => {
    const room = roomFrom(ctx, el), v = S.ed?.draft[el.dataset.k];
    if (!room || !v) return;
    v.mode = el.dataset.v === "hs" ? "hs" : "ct";
    edSend(ctx, room, true);
    pvRender(ctx, room);
  },
  "v5l-ed-save": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (room) return edSave(ctx, room);
  },
  "v5l-ed-undo": async (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    await edUndo(ctx, room);
    pvRender(ctx, room);
  },
  // Ret: hide a mood from Mest brugt (or show it again) – the member's own choice.
  "v5l-hidemood": async (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    const id = el.dataset.id;
    if (famHidden(ctx, room).has(id)) {
      if (!ctx.isParent) return ctx.toast(ctx.t("Den er gemt væk for hele familien. En forælder kan vise den igen."));
      await famHide(ctx, room, id, false);
      return ctx.render(true);
    }
    const set = ownHidden(ctx, room);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    const list = [...set].slice(-120);
    if (!ctx.me) {
      S.hideLocal[room.id] = list;
      return ctx.render(true);
    }
    const all = { ...(ctx.me.room_prefs || {}) };
    all[room.id] = { ...(all[room.id] || {}), hideMoods: list };
    ctx.me.room_prefs = all;
    ctx.render(true);
    await ctx.ws("prefs", { member: ctx.me.id, prefs: { room_prefs: all } }).catch((err) => ctx.toast(String(err?.message || err)));
  },
  "v5l-del": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (room) return deleteMood(ctx, room, el.dataset.id);
  },
};

/* a slider in Ret en stemning: the draft, the lamp follows while the finger moves (at most every 300 ms) */
const edInput = (key, conv) => (el, ev, ctx) => {
  const room = roomFrom(ctx, el), v = S.ed?.draft[el.dataset.k];
  if (!room || !v) return;
  Object.assign(v, conv(+el.value));
  edSend(ctx, room, ev?.type === "change");
  pvRender(ctx, room);
};
const inputs = {
  "v5l-ed-bri": edInput("bri", (x) => ({ bri: clamp(x, 1, 100) })),
  "v5l-ed-hue": edInput("hue", (x) => ({ hue: x, mode: "hs" })),
  "v5l-ed-sat": edInput("sat", (x) => ({ sat: clamp(x / 100, 0.2, 1), mode: "hs" })),
  "v5l-ed-ct": edInput("ct", (x) => ({ ct: x, mode: "ct" })),
  "v5l-name": (el, ev, ctx) => {
    const room = roomOf(ctx, el.dataset.room);
    if (!room || !S.shot[room.id]) return;
    S.shot[room.id].name = el.value.trim().slice(0, 24);
    const save = el.closest(".v5l-view")?.querySelector(".v5l-save");
    if (save) {
      save.disabled = !S.shot[room.id].name;
      save.textContent = S.shot[room.id].name ? ctx.t("Gem som {name}", { name: S.shot[room.id].name }) : ctx.t("Giv den et navn først");
    }
  },
  "v5l-dim": (el, ev, ctx) => {
    const room = roomOf(ctx, el.dataset.room);
    if (!room) return;
    const v = +el.value;
    const card = el.closest(".v5l-whole");
    card?.querySelector(".v5l-fill")?.style.setProperty("width", v + "%");
    const wv = card?.querySelector(".v5l-wv");
    if (wv) wv.textContent = v ? v + " %" : ctx.t("Fra");
    if (!S.dimStart) S.dimStart = lampsOf(ctx, room);
    ctx._busy = ev.type !== "change";
    if (ev.type !== "change") return;
    const before = S.dimStart;
    S.dimStart = null;
    ctx._busy = false;
    delete S.picked[room.id];
    return sendAll(ctx, room, setBri(before, v, null), before).then(() => ctx.render(true));
  },
};

/* ------------------------------------------------------------------ the wheel's gestures (once for the panel) */
function bindWheel(ctx) {
  const root = ctx.root;
  if (root.__v5l) return;
  root.__v5l = true;
  let g = null;
  const P = (wheel, ev) => {
    const r = wheel.getBoundingClientRect(), sc = r.width / 330 || 1;
    const x = (ev.clientX - r.left) / sc - 165, y = (ev.clientY - r.top) / sc - 165;
    return { x, y, r: Math.hypot(x, y), th: (Math.atan2(y, x) * 180) / Math.PI };
  };
  const pc = (v) => ((v + 165) / 330 * 100).toFixed(2) + "%";
  // While a finger is on the wheel only the wheel moves (no redraw of the page underneath).
  const paint = (wheel, lamps, bri) => {
    for (const L of lamps) {
      const h = wheel.querySelector(`.v5l-h[data-id="${CSS.escape(L.id)}"]`);
      if (!h || !L.on) continue;
      const p = polar(L), x = p.r * Math.cos((p.th * Math.PI) / 180), y = p.r * Math.sin((p.th * Math.PI) / 180);
      h.style.left = pc(x);
      h.style.top = pc(y);
      h.style.setProperty("--hc", rgbS(lampRgb(L)));
      h.classList.remove("off");
      h.classList.add("on");
    }
    if (bri != null) {
      const k = wheel.querySelector(".v5l-knob"), a = ((-75 + bri * 3.3) * Math.PI) / 180;
      if (k) {
        k.style.left = pc(150 * Math.cos(a));
        k.style.top = pc(150 * Math.sin(a));
      }
      const b = wheel.querySelector(".v5l-centre b");
      if (b) b.textContent = bri ? bri + " %" : ctx.t("Fra");
    }
  };
  root.addEventListener("pointerdown", (e) => {
    const wheel = e.target.closest?.(".v5l-wheel");
    if (!wheel || (e.button != null && e.button > 0)) return;
    const room = roomOf(ctx, wheel.dataset.room);
    if (!room) return;
    const p = P(wheel, e);
    const hpos = S.hpos[room.id] || [];
    let hit = null, best = 24;
    for (const h of hpos) {
      const d = Math.hypot(h.x - p.x, h.y - p.y);
      if (d < best) [best, hit] = [d, h];
    }
    const lamps = lampsOf(ctx, room);
    const base = { wheel, room, lamps, p0: p, pid: e.pointerId };
    if (hit) g = { ...base, kind: "hdl", id: hit.id, off: hit.off, moved: false };
    else if (p.r >= 138 && p.r <= 178) g = { ...base, kind: "bri", last: null };
    else if (p.r >= 48 && p.r < 138) {
      const id = leadOf(lamps, S.sel[room.id], S.hid[room.id] || {});
      g = id ? { ...base, kind: "hdl", id, moved: true } : null;
    } else g = { ...base, kind: "centre" };
    if (!g) return;
    if (g.kind !== "centre") {
      e.preventDefault();
      ctx._busy = true;
      try {
        wheel.setPointerCapture(e.pointerId);
      } catch (err) {
        /* not capturable */
      }
    }
    if (g.kind === "bri") move(e);
    else if (g.kind === "hdl" && g.moved) move(e);
  });
  const move = (e) => {
    if (!g || e.pointerId !== g.pid || g.kind === "centre") return;
    const p = P(g.wheel, e);
    if (g.kind === "bri") {
      let a = norm(p.th + 75);
      if (a > 330) a = a > 345 ? 0 : 330;
      let v = Math.round((a / 330) * 100);
      if (g.last != null && Math.abs(v - g.last) > 50) v = g.last > 50 ? 100 : 0;
      g.last = v;
      const one = S.sel[g.room.id] && g.lamps.find((l) => l.id === S.sel[g.room.id] && l.on) ? S.sel[g.room.id] : null;
      g.next = setBri(g.lamps, v, one);
      paint(g.wheel, [], v);
      return;
    }
    if (!g.moved) {
      if (Math.hypot(p.x - g.p0.x, p.y - g.p0.y) < 6) return;
      g.moved = true;
    }
    const harm = S.harm[g.room.id] || "fri";
    const L = g.lamps.find((l) => l.id === g.id);
    if (!L) return;
    const v = fromPointer(L, p.r, p.th, harm);
    g.next = arrange(g.lamps.map((l) => (l.id === g.id ? { ...l, ...v, on: true } : l)), g.id, harm, S.hid[g.room.id] || {});
    paint(g.wheel, g.next, null);
  };
  root.addEventListener("pointermove", move);
  const up = (e) => {
    if (!g || e.pointerId !== g.pid) return;
    const x = g;
    g = null;
    ctx._busy = false;
    if (e.type !== "pointerup") return ctx.render(true);
    if (x.kind === "centre") {
      if (S.sel[x.room.id]) {
        delete S.sel[x.room.id];
        ctx.render(true);
      }
      return;
    }
    if (x.kind === "hdl" && !x.moved) {
      // a tap: an off lamp turns on; a lit one is picked (or let go)
      const L = x.lamps.find((l) => l.id === x.id);
      if (!L || L.off) return;
      if (!L.on) {
        delete S.picked[x.room.id];
        const harm = S.harm[x.room.id] || "fri";
        const ld = leadOf(x.lamps, S.sel[x.room.id], S.hid[x.room.id] || {});
        const next = arrange(x.lamps.map((l) => (l.id === L.id ? { ...l, on: true } : l)), ld || L.id, harm, S.hid[x.room.id] || {});
        return sendAll(ctx, x.room, next, x.lamps).then(() => ctx.render(true));
      }
      if (S.sel[x.room.id] === L.id) delete S.sel[x.room.id];
      else S.sel[x.room.id] = L.id;
      return ctx.render(true);
    }
    if (!x.next) return ctx.render(true);
    delete S.picked[x.room.id];
    sendAll(ctx, x.room, x.next, x.lamps).then(() => ctx.render(true));
    ctx.render(true);
  };
  root.addEventListener("pointerup", up);
  root.addEventListener("pointercancel", up);
  // Hold a lamp's tile (or right-click it): pick that lamp on the wheel (an off lamp turns on first).
  let hold = null;
  const pick = (tile) => {
    const room = roomOf(ctx, tile.closest("[data-room]")?.dataset.room);
    if (!room) return;
    const lamps = lampsOf(ctx, room), L = lamps.find((l) => l.id === tile.dataset.id);
    if (!L || L.off || L.kind === "plug") return;
    S.held = Date.now();
    delete S.hid[room.id]?.[L.id];
    S.sel[room.id] = L.id;
    try {
      navigator.vibrate?.(12);
    } catch (err) {
      /* no vibration */
    }
    if (!L.on) {
      delete S.picked[room.id];
      return Promise.resolve(tileOn(ctx, room, lamps, L)).then(() => ctx.render(true));
    }
    ctx.render(true);
  };
  root.addEventListener("pointerdown", (e) => {
    const tile = e.target.closest?.("[data-v5l-tile]");
    clearTimeout(hold?.t);
    hold = null;
    if (!tile || tile.disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    hold = { x: e.clientX, y: e.clientY, t: setTimeout(() => pick(tile), 480) };
  });
  root.addEventListener("pointermove", (e) => {
    if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) {
      clearTimeout(hold.t);
      hold = null;
    }
  });
  const stop = () => {
    clearTimeout(hold?.t);
    hold = null;
  };
  root.addEventListener("pointerup", stop);
  root.addEventListener("pointercancel", stop);
  root.addEventListener("contextmenu", (e) => {
    const tile = e.target.closest?.("[data-v5l-tile]");
    if (!tile || tile.disabled) return;
    e.preventDefault();
    stop();
    pick(tile);
    S.held = 0;
  });
  // Hold a print in Stemninger (or right-click it): what the mood would change, before it is set.
  let press = null, swallow = 0;
  const unpress = () => {
    clearTimeout(press?.t);
    if (press) for (const el of root.querySelectorAll(".v5l-pol.v5l-press")) el.classList.remove("v5l-press");
    press = null;
    S.pressId = null;
  };
  // 0.61.1: the preview stays when the finger lifts: the click it makes (on the dimmed page) does not close it
  const lifted = () => {
    if (swallow === Infinity) swallow = Date.now() + 450;
  };
  root.addEventListener(
    "click",
    (e) => {
      if (Date.now() < swallow) {
        e.stopPropagation();
        e.preventDefault();
        swallow = 0;
      }
    },
    true
  );
  root.addEventListener("pointerdown", (e) => {
    if (e.target.closest?.(".v5l-stem, .v5l-pv")) S.touched = Date.now();
    const card = e.target.closest?.("[data-v5l-pv]");
    unpress();
    if (!card || (e.pointerType === "mouse" && e.button !== 0)) return;
    card.classList.add("v5l-press");
    // 0.62.2: the room and the mood are taken now (the page may be drawn again under the finger, and in the room
    // popup on Hjem it is), and the fill is part of the page's own drawing so a redraw does not take it away
    const roomId = card.closest("[data-room]")?.dataset.room, moodId = card.dataset.id;
    S.pressId = moodId;
    press = {
      el: card,
      x: e.clientX,
      y: e.clientY,
      t: setTimeout(() => {
        const room = roomOf(ctx, roomId);
        unpress();
        if (!room) return;
        S.held = Date.now();
        swallow = Infinity;
        openPreview(ctx, room, moodId);
        try {
          navigator.vibrate?.(12);
        } catch (err) {
          /* no vibration */
        }
      }, 480),
    };
  });
  root.addEventListener("pointermove", (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) unpress();
  });
  root.addEventListener("pointerup", () => (lifted(), unpress()));
  root.addEventListener("pointercancel", () => (lifted(), unpress()));
  root.addEventListener("contextmenu", (e) => {
    const card = e.target.closest?.("[data-v5l-pv]");
    if (!card) return;
    e.preventDefault();
    unpress();
    const room = roomOf(ctx, card.closest("[data-room]")?.dataset.room);
    if (room) openPreview(ctx, room, card.dataset.id);
  });
  // The isometric room arrives (hv-iso.js): draw the pictures with it.
  isoReady.then((m) => {
    if (m) {
      PICS.clear();
      ctx.render();
    }
  });
  // Keys on a lamp's handle: arrows move its colour; on the knob: brightness.
  root.addEventListener("keydown", (e) => {
    const btn = e.target.closest?.(".v5l-wheel button");
    if (!btn || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    const wheel = btn.closest(".v5l-wheel"), room = roomOf(ctx, wheel.dataset.room);
    if (!room) return;
    e.preventDefault();
    const dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : -1;
    const lamps = lampsOf(ctx, room);
    if (btn.closest(".v5l-knob")) {
      const one = S.sel[room.id] && lamps.find((l) => l.id === S.sel[room.id] && l.on) ? S.sel[room.id] : null;
      const v = clamp((one ? lamps.find((l) => l.id === one).bri : avgOf(lamps)) + dir * 5, 0, 100);
      return sendAll(ctx, room, setBri(lamps, v, one), lamps).then(() => ctx.render(true));
    }
    const id = btn.closest(".v5l-h")?.dataset.id, L = lamps.find((l) => l.id === id);
    if (!L || !L.on) return;
    const harm = S.harm[room.id] || "fri";
    let v;
    if (L.kind !== "color" || L.mode === "ct" || harm === "varm") v = { mode: "ct", ct: clamp(kF(fK(L.ct) + dir * 0.04), L.min, harm === "varm" ? Math.min(3000, L.max) : L.max) };
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") v = { sat: Math.round(clamp(L.sat + dir * 0.1, 0.25, 1) * 100) / 100 };
    else v = { hue: Math.round(norm(L.hue + dir * 10)) };
    const next = arrange(lamps.map((l) => (l.id === id ? { ...l, ...v } : l)), id, harm, S.hid[room.id] || {});
    sendAll(ctx, room, next, lamps).then(() => ctx.render(true));
  });
}

const css = `
.v5l-root { position: relative; width: 100%; box-sizing: border-box; padding: 0 16px; display: flex; flex-direction: column; gap: 14px; color: var(--ink); --v5l-track: color-mix(in srgb, var(--ink) 8%, var(--surface)); }
.v5l-view { display: flex; flex-direction: column; gap: 14px; animation: v5lfade .35s ease both; }
@keyframes v5lfade { from { opacity: 0 } }
.v5l-seg { position: relative; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); height: 52px; padding: 4px; box-sizing: border-box; border-radius: 18px; background: color-mix(in srgb, var(--ink) 8%, var(--r5-page)); }
.v5l-ind { position: absolute; left: 4px; top: 4px; bottom: 4px; width: calc(50% - 4px); border-radius: 14px; background: var(--surface); box-shadow: 0 2px 8px rgba(27,23,48,.12); transition: transform .35s cubic-bezier(.3,0,.2,1); }
.v5l-ind.r { transform: translateX(100%); }
.v5l-seg button { position: relative; z-index: 1; border: 0; background: none; font: inherit; font-size: 15px; font-weight: 800; color: var(--muted); display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; border-radius: 14px; }
.v5l-seg button[aria-pressed="true"] { color: var(--ink); }
.v5l-seg button[aria-pressed="true"] svg { color: #F59E0B; }
.v5l-row { display: flex; gap: 8px; overflow-x: auto; margin: 0 -16px; padding: 0 16px; scrollbar-width: none; scroll-snap-type: x proximity; -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 16px, #000 calc(100% - 24px), transparent); mask-image: linear-gradient(90deg, transparent 0, #000 16px, #000 calc(100% - 24px), transparent); }
.v5l-row::-webkit-scrollbar { display: none; }
.v5l-end { flex: none; width: 14px; }
.v5l-chip { flex: none; height: 44px; padding: 0 15px 0 9px; border-radius: 22px; display: flex; align-items: center; gap: 8px; font: inherit; font-size: 13.5px; font-weight: 800; white-space: nowrap; scroll-snap-align: start; border: 0; background: var(--surface); color: var(--ink); box-shadow: inset 0 0 0 1px var(--line); cursor: pointer; transition: transform .2s ease; }
.v5l-chip:active { transform: scale(.96); }
.v5l-chip.on { background: var(--ink); color: var(--surface); box-shadow: 0 6px 14px -8px rgba(27,23,48,.7); }
.v5l-chip.hv { padding-left: 12px; background: transparent; box-shadow: none; border: 1.5px dashed var(--muted); }
.v5l-sw { width: 26px; height: 26px; flex: none; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(27,23,48,.12); }
.v5l-card { border-radius: 24px; background: var(--surface); padding: 14px; display: flex; flex-direction: column; gap: 10px; box-shadow: var(--r5-card-shadow); }
.v5l-whole { padding: 12px 16px 8px; gap: 4px; }
.v5l-wh { display: flex; align-items: center; gap: 12px; min-height: 48px; }
.v5l-pow { width: 48px; height: 48px; flex: none; border: 0; border-radius: 24px; display: grid; place-items: center; cursor: pointer; background: color-mix(in srgb, var(--ink) 7%, var(--surface)); color: var(--muted); transition: background .4s ease, box-shadow .4s ease, color .4s ease; }
.v5l-pow.on { background: #FFB547; color: #3A2410; box-shadow: 0 0 0 6px rgba(255,181,71,.18), 0 6px 16px -6px rgba(245,158,11,.6); }
.v5l-wt { flex: 1; min-width: 0; }
.v5l-wt b { display: block; font-family: var(--font-display); font-size: 18px; line-height: 22px; font-weight: 800; }
.v5l-wt span { display: block; font-size: 12.5px; line-height: 17px; font-weight: 600; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5l-wv { flex: none; font-family: var(--font-display); font-size: 26px; line-height: 30px; font-weight: 800; }
.v5l-dim { position: relative; height: 44px; }
.v5l-tr { position: absolute; left: 0; right: 0; top: 18px; height: 8px; border-radius: 4px; background: var(--v5l-track); }
.v5l-fill { position: absolute; left: 0; top: 18px; height: 8px; border-radius: 4px; background: linear-gradient(90deg, #FFD58A, #F59E0B); pointer-events: none; }
.v5l-dim input { position: absolute; inset: 0; width: 100%; height: 44px; margin: 0; background: transparent; -webkit-appearance: none; appearance: none; cursor: pointer; }
.v5l-dim input::-webkit-slider-runnable-track { height: 44px; background: transparent; }
.v5l-dim input::-webkit-slider-thumb { -webkit-appearance: none; width: 32px; height: 32px; margin-top: 6px; border-radius: 50%; background: #fff; border: 3px solid #F59E0B; box-shadow: 0 3px 8px rgba(27,23,48,.3); }
.v5l-dim input::-moz-range-thumb { width: 26px; height: 26px; border-radius: 50%; background: #fff; border: 3px solid #F59E0B; }
.v5l-dim input::-moz-range-track { background: transparent; }
.v5l-harm { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 3px; padding: 3px; border-radius: 16px; background: var(--surface-2); }
.v5l-harm button { height: 56px; min-width: 0; border: 0; border-radius: 13px; padding: 0 2px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; font: inherit; font-size: 11px; line-height: 14px; font-weight: 800; white-space: nowrap; background: transparent; color: var(--muted); cursor: pointer; }
.v5l-harm button[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 2px 8px rgba(27,23,48,.12); }
.v5l-wheel { position: relative; width: min(330px, 100%); aspect-ratio: 1; margin: 0 auto; touch-action: none; user-select: none; -webkit-user-select: none; }
.v5l-wheel > * { position: absolute; }
.v5l-glow { left: 1.5%; top: 1.5%; width: 97%; height: 97%; border-radius: 50%; pointer-events: none; opacity: var(--glow); background: radial-gradient(circle closest-side, var(--cg) 0%, var(--cg2) 55%, var(--cg0) 100%); transition: opacity .6s ease; }
.v5l-arc { inset: 0; width: 100%; height: 100%; pointer-events: none; }
.v5l-sun { left: 47.6%; top: 2.1%; width: 4.8%; color: var(--muted); pointer-events: none; display: grid; }
.v5l-sun svg { width: 100%; height: auto; }
.v5l-hue { left: 11.2%; top: 11.2%; width: 77.6%; height: 77.6%; border-radius: 50%; pointer-events: none; -webkit-mask: radial-gradient(circle closest-side, transparent 60.5%, #000 61.3%); mask: radial-gradient(circle closest-side, transparent 60.5%, #000 61.3%); transition: filter .6s ease; }
.v5l-veil { left: 11.2%; top: 11.2%; width: 77.6%; height: 77.6%; border-radius: 50%; pointer-events: none; background: color-mix(in srgb, var(--surface) 78%, transparent); -webkit-mask: radial-gradient(circle closest-side, transparent 60.5%, #000 61.3%); mask: radial-gradient(circle closest-side, transparent 60.5%, #000 61.3%); transition: opacity .6s ease; }
.v5l-temp, .v5l-rveil { left: 28.8%; top: 28.8%; width: 42.4%; height: 42.4%; border-radius: 50%; pointer-events: none; -webkit-mask: radial-gradient(circle closest-side, transparent 73.6%, #000 74.4%); mask: radial-gradient(circle closest-side, transparent 73.6%, #000 74.4%); transition: opacity .6s ease; }
.v5l-capw, .v5l-capc { top: 56.5%; width: 5.45%; height: 5.45%; border-radius: 50%; pointer-events: none; }
.v5l-capw { left: 31.3%; } .v5l-capc { left: 63.3%; transition: opacity .6s ease; }
.v5l-kw, .v5l-kc { top: 72.1%; width: 13.3%; font-size: 10px; line-height: 12px; font-weight: 800; color: var(--muted); pointer-events: none; }
.v5l-kw { left: 35.2%; text-align: right; } .v5l-kc { left: 51.5%; }
.v5l-centre { left: 36.7%; top: 36.7%; width: 26.7%; height: 26.7%; border-radius: 50%; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; color: #1B1730; background: #F3F1F9; box-shadow: inset 0 0 0 1px #E4E1EE; transition: background .6s ease, box-shadow .6s ease; }
.v5l-centre.lit { background: radial-gradient(circle at 40% 35%, #fff, color-mix(in srgb, var(--cc) 55%, #fff)); box-shadow: 0 0 0 4px #fff, 0 6px 18px -6px var(--cc); }
.v5l-centre b { font-family: var(--font-display); font-size: 24px; font-weight: 800; line-height: 26px; }
.v5l-centre span { font-size: 11px; font-weight: 800; line-height: 14px; max-width: 76px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5l-centre small { font-size: 10.5px; font-weight: 700; line-height: 13px; color: #3D3856; max-width: 76px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5l-h { width: 0; height: 0; transition: left .8s cubic-bezier(.45,0,.25,1), top .8s cubic-bezier(.45,0,.25,1); }
.v5l-halo { position: absolute; left: -38px; top: -38px; width: 76px; height: 76px; border-radius: 50%; pointer-events: none; background: radial-gradient(circle, color-mix(in srgb, var(--hc) 60%, transparent) 0%, transparent 70%); }
.v5l-hb { position: absolute; left: -22px; top: -22px; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 22px; background: transparent; display: grid; place-items: center; touch-action: none; cursor: grab; }
.v5l-disc { width: 28px; height: 28px; border-radius: 50%; box-sizing: border-box; border: 3px solid #fff; background: var(--hc); box-shadow: 0 0 0 1px rgba(27,23,48,.12), 0 3px 10px rgba(27,23,48,.28); transition: background .4s ease, box-shadow .3s ease; }
.v5l-h.sel .v5l-disc { box-shadow: 0 0 0 2.5px var(--ink), 0 4px 12px rgba(27,23,48,.35); }
.v5l-h.off .v5l-disc { width: 26px; height: 26px; border: 2px dashed #8C87A3; background: rgba(243,241,249,.95); box-shadow: 0 2px 6px rgba(27,23,48,.16); }
.v5l-tag { position: absolute; transform: translate(-50%, -50%); padding: 2px 7px; border-radius: 9px; font-size: 11px; line-height: 15px; font-weight: 800; white-space: nowrap; pointer-events: none; background: rgba(255,255,255,.95); color: #1B1730; box-shadow: 0 2px 6px rgba(27,23,48,.18); }
.v5l-tag.off { background: rgba(255,255,255,.9); color: #5E5878; box-shadow: inset 0 0 0 1px #E4E1EE; }
.v5l-knob { width: 0; height: 0; z-index: 10; transition: left .5s cubic-bezier(.3,0,.2,1), top .5s cubic-bezier(.3,0,.2,1); }
.v5l-knob button { position: absolute; left: -22px; top: -22px; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 50%; cursor: grab; background: radial-gradient(circle, #fff 0 11px, #C9C3E0 11px 14px, transparent 14.6px); filter: drop-shadow(0 3px 4px rgba(27,23,48,.3)); }
.v5l-knob button.lit { background: radial-gradient(circle, #fff 0 11px, #F59E0B 11px 14px, transparent 14.6px); }
.v5l-wheel button:focus-visible { outline: 2px solid var(--violet); outline-offset: 2px; }
.v5l-plug { width: 100%; min-height: 48px; border: 0; border-radius: 14px; padding: 6px 12px; display: flex; align-items: center; gap: 10px; font: inherit; color: var(--ink); background: var(--surface-2); cursor: pointer; text-align: left; transition: background .3s ease; }
.v5l-plug.on { background: color-mix(in srgb, #FFB547 16%, var(--surface)); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, #FFB547 50%, transparent); }
.v5l-pt { flex: 1; min-width: 0; } .v5l-pt b { display: block; font-size: 13.5px; line-height: 18px; } .v5l-pt span { display: block; font-size: 11.5px; line-height: 15px; font-weight: 600; color: var(--muted); }
.v5l-sw2 { width: 40px; height: 24px; flex: none; border-radius: 12px; background: var(--line); position: relative; transition: background .3s ease; }
.v5l-sw2 i { position: absolute; left: 3px; top: 3px; width: 18px; height: 18px; border-radius: 9px; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .3s ease; }
.v5l-plug.on .v5l-sw2 { background: #F59E0B; } .v5l-plug.on .v5l-sw2 i { transform: translateX(16px); }
.v5l-plug.na, .v5l-plug:disabled { background: transparent; box-shadow: none; border: 1.5px dashed var(--muted); cursor: default; }
.v5l-plug.na .v5l-sw2 { opacity: .45; }
.v5l-lamps { display: flex; flex-direction: column; gap: 8px; }
.v5l-lh { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; min-height: 16px; font-size: 12px; line-height: 16px; }
.v5l-lh b { flex: none; font-size: 13px; color: var(--ink); }
.v5l-lh span { min-width: 0; font-weight: 600; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5l-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.v5l-root.wide .v5l-tiles { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.v5l-tile { height: 48px; min-width: 0; border: 0; border-radius: 14px; padding: 6px 10px; box-sizing: border-box; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; text-align: left; font: inherit; color: var(--ink); background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--line); cursor: pointer; -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; transition: background .35s ease, box-shadow .35s ease, transform .15s ease; }
.v5l-tile:active { transform: scale(.97); }
.v5l-tile.on { background: color-mix(in srgb, var(--tc) 30%, var(--surface)); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--tc) 75%, transparent); }
.v5l-tile.sel { box-shadow: inset 0 0 0 2.5px var(--ink); }
.v5l-tile.na { background: transparent; box-shadow: none; border: 1.5px dashed var(--muted); cursor: default; }
.v5l-tile.na .v5l-tn { color: var(--muted); }
.v5l-tile:focus-visible { outline: 2px solid var(--violet); outline-offset: 2px; }
.v5l-tn { display: block; max-width: 100%; font-size: 12px; line-height: 17px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5l-tv { display: flex; align-items: center; gap: 5px; max-width: 100%; font-size: 11.5px; line-height: 15px; font-weight: 700; color: var(--muted); white-space: nowrap; }
.v5l-tile.on .v5l-tv { color: var(--ink); }
.v5l-td { width: 9px; height: 9px; flex: none; border-radius: 50%; box-sizing: border-box; border: 1.5px solid #8C87A3; }
.v5l-tile.on .v5l-td { border: 0; background: var(--tc); box-shadow: inset 0 0 0 1px rgba(27,23,48,.25); }
.v5l-tile.na .v5l-td { border-style: dashed; }
.v5l-sel { display: flex; align-items: center; gap: 6px; min-height: 48px; }
.v5l-sd { width: 14px; height: 14px; flex: none; border-radius: 7px; margin: 0 4px; }
.v5l-sel > div { flex: 1; min-width: 0; } .v5l-sel b { display: block; font-size: 14.5px; line-height: 19px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .v5l-sel span { display: block; font-size: 11.5px; line-height: 16px; font-weight: 600; color: var(--muted); }
.v5l-sb { width: 44px; height: 44px; flex: none; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--muted); display: grid; place-items: center; cursor: pointer; }
.v5l-sb.warm { background: color-mix(in srgb, #FFB547 18%, var(--surface)); color: #8A5300; }
.v5l-all { height: 44px; flex: none; padding: 0 12px; border: 0; border-radius: 14px; background: var(--ink); color: var(--surface); font: inherit; font-size: 13px; font-weight: 800; cursor: pointer; }
.v5l-hid { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px; font-weight: 700; color: var(--muted); }
.v5l-hid button { height: 44px; padding: 0 12px; border: 0; border-radius: 14px; background: var(--surface-2); font: inherit; font-size: 13px; font-weight: 700; color: var(--ink); cursor: pointer; }
.v5l-toast { position: sticky; bottom: calc(84px + env(safe-area-inset-bottom, 0px)); align-self: stretch; z-index: 5; min-height: 60px; box-sizing: border-box; padding: 0 8px 0 16px; border-radius: 18px; background: var(--ink); color: var(--surface); display: flex; align-items: center; gap: 10px; overflow: hidden; font-size: 15px; font-weight: 700; box-shadow: 0 14px 34px -10px rgba(0,0,0,.5); animation: v5lup .4s cubic-bezier(.2,.9,.3,1) both; }
.v5l-toast > span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5l-toast::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: #6250D6; transform-origin: left; animation: v5lbar 4s linear both; }
.v5l-toast button { height: 44px; padding: 0 18px; border: 0; border-radius: 14px; background: var(--surface); color: var(--ink); font: inherit; font-size: 15px; font-weight: 800; cursor: pointer; }
@keyframes v5lup { from { transform: translateY(16px); opacity: 0 } }
@keyframes v5lbar { from { transform: scaleX(1) } to { transform: scaleX(0) } }
/* Stemninger: the room's own picture, relit by each mood */
.v5l-stem { --v5l-card: var(--surface); --v5l-cardline: var(--line); --v5l-pic: #2A2546; }
:host([data-theme="dark"]) .v5l-stem { --v5l-card: #221E3B; --v5l-cardline: #312C50; }
.v5l-svg, .v5l-camp svg, .v5l-ph svg, .v5l-thumb svg { position: absolute; inset: 0; display: block; width: 100%; height: 100%; }
.v5l-cam { position: relative; width: 100%; aspect-ratio: 362 / 262; max-height: 380px; border-radius: 24px; overflow: hidden; background: var(--v5l-pic); box-shadow: 0 18px 40px -18px rgba(0,0,0,.7); color: #fff; }
.v5l-camp { position: absolute; inset: 0; display: block; }
.v5l-cnr { position: absolute; width: 22px; height: 22px; border: 0 solid rgba(255,255,255,.6); pointer-events: none; }
.v5l-cnr.c1 { left: 10px; top: 10px; border-width: 2.5px 0 0 2.5px; border-top-left-radius: 8px; }
.v5l-cnr.c2 { right: 10px; top: 10px; border-width: 2.5px 2.5px 0 0; border-top-right-radius: 8px; }
.v5l-cnr.c3 { left: 10px; bottom: 10px; border-width: 0 0 2.5px 2.5px; border-bottom-left-radius: 8px; }
.v5l-live { position: absolute; left: 18px; top: 18px; height: 30px; padding: 0 12px 0 10px; border-radius: 15px; background: rgba(16,12,32,.66); font-size: 13.5px; font-weight: 700; display: flex; align-items: center; gap: 7px; }
.v5l-live i { width: 8px; height: 8px; border-radius: 4px; background: #3DDC97; animation: v5lpulse 2.6s ease-in-out infinite; }
@keyframes v5lpulse { 50% { opacity: .35 } }
.v5l-cap { position: absolute; left: 18px; bottom: 18px; max-width: calc(100% - 120px); height: 34px; box-sizing: border-box; padding: 0 14px; border-radius: 17px; background: rgba(16,12,32,.7); font-size: 15px; font-weight: 700; line-height: 34px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5l-shut { position: absolute; right: 12px; bottom: 12px; width: 68px; height: 68px; border: 0; padding: 0; background: transparent; display: grid; place-items: center; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.v5l-shut span { width: 62px; height: 62px; border-radius: 31px; background: #FFB547; color: #1B1730; box-shadow: 0 0 0 4px rgba(255,255,255,.85), 0 8px 20px rgba(0,0,0,.4); display: grid; place-items: center; transition: transform .2s ease; }
.v5l-shut:active span { transform: scale(.92); }
.v5l-shut:focus-visible { outline: 2.5px solid #FFD58A; outline-offset: 2px; border-radius: 34px; }
.v5l-flash { position: absolute; inset: 0; background: #fff; pointer-events: none; animation: v5lflash .8s ease-out both; }
@keyframes v5lflash { from { opacity: .95 } to { opacity: 0 } }
.v5l-shot { border-radius: 22px; background: var(--v5l-card); box-shadow: inset 0 0 0 1px var(--v5l-cardline); padding: 14px; display: flex; flex-direction: column; gap: 10px; animation: v5lin .45s cubic-bezier(.2,.9,.3,1) both; }
@keyframes v5lin { from { opacity: 0; transform: translateY(8px) } }
.v5l-shr { display: flex; gap: 12px; align-items: center; }
.v5l-thumb { position: relative; flex: none; width: 96px; height: 72px; border-radius: 12px; overflow: hidden; background: var(--v5l-pic); box-shadow: 0 0 0 3px #fff; animation: v5ldev 1.8s cubic-bezier(.3,.7,.3,1) both; }
@keyframes v5ldev { from { filter: grayscale(1) brightness(1.9); opacity: .55 } to { filter: none; opacity: 1 } }
.v5l-in { flex: 1; min-width: 0; height: 48px; box-sizing: border-box; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); box-shadow: inset 0 0 0 1.5px var(--line); padding: 0 14px; font: inherit; font-size: 16px; font-weight: 600; }
.v5l-in:focus { outline: none; box-shadow: inset 0 0 0 2px #FFB547; }
.v5l-dup { margin: 0; font-size: 13px; font-weight: 700; color: var(--muted); }
.v5l-sugg { display: flex; gap: 8px; flex-wrap: wrap; }
.v5l-sugg button { height: 44px; padding: 0 16px; border: 0; border-radius: 22px; background: var(--surface-2); color: var(--ink); box-shadow: inset 0 0 0 1px var(--line); font: inherit; font-size: 14.5px; font-weight: 700; cursor: pointer; }
.v5l-sugg button[aria-pressed="true"] { background: #FFB547; color: #1B1730; box-shadow: none; }
.v5l-scope { display: flex; gap: 6px; padding: 4px; border-radius: 16px; background: var(--surface-2); }
.v5l-scope button { flex: 1; height: 44px; border: 0; border-radius: 12px; background: transparent; color: var(--muted); font: inherit; font-size: 14.5px; font-weight: 700; cursor: pointer; }
.v5l-scope button[aria-pressed="true"] { background: var(--v5l-card); color: var(--ink); box-shadow: 0 2px 8px rgba(0,0,0,.15); }
.v5l-acts { display: flex; gap: 8px; }
.v5l-save { flex: 1; min-width: 0; height: 48px; border: 0; border-radius: 14px; background: #FFB547; color: #1B1730; font: inherit; font-size: 15px; font-weight: 800; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 12px; }
.v5l-save:disabled { background: var(--surface-2); color: var(--muted); cursor: default; }
.v5l-dis { height: 48px; flex: none; padding: 0 18px; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
.v5l-bh, .v5l-gh { display: flex; align-items: center; gap: 4px; min-height: 44px; }
.v5l-bh { justify-content: space-between; }
.v5l-gh { margin-top: 6px; }
.v5l-bh span, .v5l-gh span { min-width: 0; font-size: 12.5px; line-height: 16px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5l-ret { height: 44px; padding: 0 18px; border: 0; border-radius: 14px; background: var(--v5l-card); color: var(--ink); box-shadow: inset 0 0 0 1px var(--v5l-cardline); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
.v5l-ret.on { background: #FFB547; color: #1B1730; box-shadow: none; }
.v5l-help { width: 44px; height: 44px; border: 0; padding: 0; background: transparent; display: grid; place-items: center; cursor: pointer; }
.v5l-help span { width: 26px; height: 26px; border-radius: 13px; box-shadow: inset 0 0 0 1.5px var(--muted); color: var(--ink); font-size: 14px; font-weight: 800; line-height: 26px; text-align: center; }
.v5l-helpp { margin: 0; padding: 12px 14px; border-radius: 16px; background: var(--surface-2); font-size: 14px; line-height: 20px; color: var(--ink); animation: v5lin .45s cubic-bezier(.2,.9,.3,1) both; }
.v5l-board { display: flex; flex-direction: column; gap: 10px; }
.v5l-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.v5l-cw { position: relative; min-width: 0; transition: opacity .3s ease; }
.v5l-cw.hid { opacity: .45; }
.v5l-pol { position: relative; width: 100%; border: 0; border-radius: 20px; background: var(--v5l-card); padding: 6px 6px 10px; display: flex; flex-direction: column; gap: 7px; text-align: left; color: var(--ink); font: inherit; cursor: pointer; box-shadow: inset 0 0 0 1px var(--v5l-cardline); -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; transition: transform .2s ease, box-shadow .3s ease; }
.v5l-pol:active { transform: scale(.97); }
.v5l-pol.cur { box-shadow: inset 0 0 0 2.5px #FFB547, 0 10px 26px -12px rgba(255,181,71,.6); }
.v5l-pol:focus-visible, .v5l-eye:focus-visible, .v5l-ret:focus-visible { outline: 2.5px solid #FFD58A; outline-offset: 2px; }
.v5l-pol img, .v5l-pol svg { -webkit-touch-callout: none; -webkit-user-drag: none; user-select: none; -webkit-user-select: none; pointer-events: none; }
.v5l-pol.v5l-press .v5l-ph::after { content: ""; position: absolute; inset: 0; background: rgba(255,255,255,.18); transform-origin: left; animation: v5lfill .48s linear both; }
@keyframes v5lfill { from { transform: scaleX(0) } to { transform: scaleX(1) } }
.v5l-ph { position: relative; display: block; height: 124px; border-radius: 15px; overflow: hidden; background: var(--v5l-pic); }
.v5l-ph svg.iso { transform: scale(1.22); }
.v5l-3d { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; }
.v5l-3d.unk { opacity: .55; }
.v5l-3dw { position: absolute; inset: 0; display: block; background: radial-gradient(ellipse 60% 55% at 50% 55%, rgba(255,255,255,.06), rgba(255,255,255,0)); }
.v5l-ph.unk svg { filter: grayscale(1) contrast(.8); opacity: .85; }
span.v5l-dusk, span.v5l-tint { position: absolute; inset: 0; pointer-events: none; transition: background .9s ease, opacity .9s ease; }
span.v5l-dusk { mix-blend-mode: multiply; }
.v5l-ph.dev { animation: v5ldev 1.8s cubic-bezier(.3,.7,.3,1) both; }
.v5l-q { position: absolute; left: 50%; top: 50%; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 22px; background: rgba(21,18,42,.62); display: grid; place-items: center; }
.v5l-now { position: absolute; left: 8px; top: 8px; height: 24px; padding: 0 9px; border-radius: 12px; background: #FFB547; color: #1B1730; font-size: 12px; font-weight: 800; line-height: 24px; }
.v5l-hvb { position: absolute; right: 8px; top: 8px; width: 26px; height: 26px; border-radius: 13px; background: #6250D6; display: grid; place-items: center; box-shadow: 0 0 0 2px rgba(255,255,255,.25); }
.v5l-pn { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; padding: 0 6px; font-family: var(--font-display); font-size: 17px; font-weight: 700; line-height: 20px; }
.v5l-pm { display: flex; align-items: center; gap: 4px; padding: 0 6px; height: 16px; font-size: 12.5px; font-weight: 600; line-height: 16px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5l-pm i { width: 16px; height: 16px; flex: none; border-radius: 8px; color: #fff; font-size: 9.5px; line-height: 16px; font-style: normal; font-weight: 800; text-align: center; }
.v5l-eye { position: absolute; right: 4px; top: 4px; width: 44px; height: 44px; border: 0; padding: 0; background: transparent; display: grid; place-items: center; cursor: pointer; color: #fff; z-index: 2; }
.v5l-eye span { width: 32px; height: 32px; border-radius: 16px; background: rgba(21,18,42,.78); display: grid; place-items: center; box-shadow: 0 0 0 1.5px rgba(255,255,255,.4); }
.v5l-del { position: absolute; left: -4px; top: -4px; width: 30px; height: 30px; border: 0; border-radius: 15px; background: #C62828; color: #fff; display: grid; place-items: center; z-index: 3; cursor: pointer; box-shadow: 0 2px 6px rgba(0,0,0,.3); }
.v5l-del::before { content: ""; position: absolute; inset: -7px; }
.v5l-more { height: 52px; border: 0; border-radius: 16px; background: var(--v5l-card); color: var(--ink); box-shadow: inset 0 0 0 1px var(--v5l-cardline); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
.v5l-empty { margin: 0; color: var(--muted); font-size: 14px; }
.sheet.v5l-pv { background: #262046; color: #fff; box-shadow: inset 0 0 0 1px #423B6A, 0 24px 60px rgba(0,0,0,.6); }
.v5l-pvin { display: flex; flex-direction: column; gap: 12px; }
.v5l-pvh { display: flex; align-items: flex-start; gap: 10px; }
.v5l-pvht { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.v5l-pvret { flex: none; height: 44px; padding: 0 16px; border: 0; border-radius: 22px; background: #3A3363; color: #fff; font: inherit; font-size: 15px; font-weight: 800; display: flex; align-items: center; gap: 8px; cursor: pointer; }
.v5l-edlive { align-self: flex-start; padding: 6px 12px; border-radius: 12px; background: #3A3363; font-size: 13px; font-weight: 700; color: #FFC46B; }
.v5l-ed .v5l-pvl { max-height: 52vh; overflow-y: auto; overscroll-behavior: contain; }
.v5l-edr { border-top: 1px solid #39335A; }
.v5l-edh { min-height: 48px; display: flex; align-items: center; gap: 8px; }
.v5l-edh > span { flex: none; font-size: 14px; font-weight: 600; color: #C9C3E0; }
.v5l-edon { width: 44px; height: 44px; flex: none; border: 0; border-radius: 50%; background: transparent; display: grid; place-items: center; cursor: pointer; padding: 0; }
.v5l-edon .v5l-orb { width: 22px; height: 22px; }
.v5l-edn { flex: 1; min-width: 0; min-height: 44px; border: 0; padding: 0; background: transparent; color: #fff; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; text-align: left; font: inherit; cursor: pointer; }
.v5l-edn b { max-width: 100%; font-size: 15px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5l-edn small { font-size: 12px; color: #9C96B8; }
.v5l-edc { display: flex; flex-direction: column; gap: 10px; padding: 0 0 12px 52px; }
.v5l-edl { display: flex; align-items: center; gap: 10px; font-size: 13px; color: #C9C3E0; }
.v5l-edl.col { flex-direction: column; align-items: stretch; gap: 4px; }
.v5l-edl input { flex: 1; min-width: 0; height: 32px; margin: 0; accent-color: #FFB547; }
.v5l-edhue, .v5l-edct, .v5l-edsat { -webkit-appearance: none; appearance: none; height: 28px !important; border-radius: 14px; }
.v5l-edhue { background: linear-gradient(90deg, #ff3b3b, #ffd23b, #6bff3b, #3bffe1, #3b6bff, #c33bff, #ff3b8a, #ff3b3b); }
.v5l-edct { background: linear-gradient(90deg, #FFB347, #FFE9C2, #F4F6FF, #CFE0FF); }
.v5l-edsat { background: linear-gradient(90deg, hsl(var(--h, 30), 25%, 75%), hsl(var(--h, 30), 100%, 55%)); }
.v5l-edhue::-webkit-slider-thumb, .v5l-edct::-webkit-slider-thumb, .v5l-edsat::-webkit-slider-thumb { -webkit-appearance: none; width: 26px; height: 26px; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.45); }
.v5l-edhue::-moz-range-thumb, .v5l-edct::-moz-range-thumb, .v5l-edsat::-moz-range-thumb { width: 26px; height: 26px; border: 0; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.45); }
.v5l-edseg { display: flex; gap: 6px; }
.v5l-edseg button { height: 36px; padding: 0 14px; border: 0; border-radius: 18px; background: #3A3363; color: #fff; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
.v5l-edseg button[aria-pressed="true"] { background: #F1EFFA; color: #1B1530; }
.v5l-pvh b { font-family: var(--font-display); font-size: 26px; font-weight: 700; line-height: 30px; }
.v5l-pvh span { font-size: 14px; font-weight: 600; color: #C9C3E0; }
.v5l-pvr { min-height: 44px; display: flex; align-items: center; gap: 10px; border-top: 1px solid #39335A; color: #9C96B8; }
.v5l-pvr b { flex: 1; min-width: 0; font-size: 15px; font-weight: 700; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5l-pvr span:last-child { flex: none; font-size: 14px; font-weight: 600; color: #C9C3E0; }
.v5l-orb { width: 20px; height: 20px; flex: none; border-radius: 10px; margin: 0 2px; box-sizing: border-box; }
.v5l-orb.off { border: 2px dashed #8C87A3; }
.v5l-orb.unk { border: 2px dashed #8C87A3; color: #C9C3E0; font-size: 12px; font-weight: 800; line-height: 16px; text-align: center; }
.v5l-pvrest { margin: 0; font-size: 13.5px; line-height: 18px; color: #BDB7D8; }
.v5l-pva { display: flex; gap: 8px; }
.v5l-pvset { flex: 1; min-width: 0; height: 52px; border: 0; border-radius: 16px; background: #FFB547; color: #1B1730; font: inherit; font-size: 16px; font-weight: 800; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 12px; }
.v5l-pvno { height: 52px; padding: 0 20px; border: 0; border-radius: 16px; background: #312B55; color: #fff; font: inherit; font-size: 16px; font-weight: 700; cursor: pointer; }
.v5l-root.wide .v5l-pol .v5l-ph { height: 140px; }
@media (min-width: 860px) { .v5l-pol, .v5l-ret, .v5l-more, .v5l-sugg button, .v5l-scope button, .v5l-dis, .v5l-save { min-height: 56px; } .v5l-shut { width: 76px; height: 76px; } }
@media (prefers-reduced-motion: reduce) { .v5l-view, .v5l-toast, .v5l-toast::after, .v5l-flash, .v5l-shot, .v5l-thumb, .v5l-ph.dev, .v5l-live i, .v5l-helpp, .v5l-pol.v5l-press .v5l-ph::after { animation: none; } .v5l-toast::after { transform: scaleX(.5); } .v5l-h, .v5l-knob, .v5l-ind, .v5l-chip, .v5l-pow, .v5l-tile, .v5l-pol, .v5l-cw, .v5l-shut span { transition: none; } }
`;

const en = {
  "Vis lamper eller stemninger": "Show lamps or moods", Stemninger: "Moods", "tændt nu": "on now", "Sluk alt, Hverdagsros handling: slukker alle lamper i rummet, og kan fortrydes": "All off, Hverdagsro's action: turns off the lights in the room",
  "Stemninger, mest brugt først": "Moods, most used first", "{n} af {total} tændt": "{n} of {total} on", "Alt slukket": "All off", "Sluk hele rummet": "Turn off the whole room", "Tænd rummet igen": "Turn the room back on",
  "Hele rummet": "The whole room", Til: "On", Fra: "Off", "Dæmp hele rummet. Gennemsnit af de tændte lamper": "Dim the whole room. Average of the lamps that are on",
  "stik, kun tænd og sluk": "plug, on and off only", "Stik · kun tænd/sluk": "Plug · on/off only", Tændt: "On", Slukket: "Off", "Svarer ikke": "Not responding",
  "{name}, {val}, {bri} procent. Træk for at flytte, tryk for kun at styre denne lampe": "{name}, {val}, {bri} percent. Drag to move, tap to control only this lamp",
  "{name}, slukket. Tryk for at tænde, eller træk den hen hvor den skal lyse": "{name}, off. Tap to turn on, or drag it to where it should shine",
  "Kun stik": "Only plugs", "Harmoni: hvordan lamperne følger hinanden på hjulet": "Harmony: how the lamps follow each other on the wheel",
  Fri: "Free", Ens: "Same", Analog: "Analogous", Kontrast: "Contrast", "Varm hvid": "Warm white",
  "Fri: hver lampe flyttes for sig": "Free: each lamp moves on its own", "Ens: alle tændte lamper får samme lys": "Same: every lamp that is on gets the same light", "Analog: de andre følger med i nabofarverne": "Analogous: the others follow in the neighbouring colours", "Kontrast: hver anden lampe på den modsatte side af hjulet": "Contrast: every other lamp on the opposite side of the wheel", "Varm hvid: alle på den varme del af den hvide ring": "Warm white: all on the warm part of the white ring",
  "Sluk {name}": "Turn off {name}", "Skjul {name} på hjulet": "Hide {name} on the wheel", "Tilbage til hele rummet": "Back to the whole room", Alle: "All", "Lysstyrke for {name}": "Brightness of {name}", "Lysstyrke for hele rummet": "Brightness of the whole room", "{n} procent": "{n} percent", slukket: "off",
  Skjult: "Hidden", "Vis {name} på hjulet igen": "Show {name} on the wheel again", vis: "show",
  rød: "red", rav: "amber", gul: "yellow", grøn: "green", turkis: "turquoise", blå: "blue", lilla: "purple", pink: "pink",
  Gemt: "Saved", Hverdagsros: "Hverdagsro's", "Ikke brugt i 30 dage": "Not used in 30 days", "{n} af 30 aftener": "{n} of 30 evenings", "{n}× på 30 dage": "{n}× in 30 days",
  "Tilpasset · {n} tændt": "Adjusted · {n} on", "Lige nu": "Right now", "Gem lyset i rummet nu som en stemning": "Save the light in the room now as a mood", "Gem lyset nu": "Save the light now",
  Morgen: "Morning", Dag: "Day", Aften: "Evening", Nat: "Night", Læselys: "Reading light", Hygge: "Cosy", "Uden navn": "Untitled", "Alle lamper slukket": "All lamps off", "Det ligner {name}": "It looks like {name}",
  "Giv billedet et navn": "Name the picture", "Navn på den nye stemning": "Name of the new mood", "Hvem stemningen er for": "Who the mood is for", "For hele familien": "For the whole family", "Kun for mig": "Only for me",
  "Gem som {name}": "Save as {name}", "Giv den et navn først": "Name it first", Kassér: "Discard", Nu: "Now", "Tryk for at sætte den": "Tap to set it", "Slet {name}": "Delete {name}",
  "Ret · slet dine egne": "Edit · delete your own", "Mest brugt": "Most used", Færdig: "Done", Ret: "Edit", "Stemningerne i rummet": "The moods in the room", "Hele albummet · {n}": "The whole album · {n}",
  "Ingen stemninger endnu. Tag et billede af lyset, når det er som du vil have det.": "No moods yet. Take a picture of the light when it is just how you like it.",
  "{name} · sat": "{name} · set", Fortryd: "Undo", "Sluk alt · Hverdagsro": "All off · Hverdagsro", "Rummet findes ikke i Husbyggeren": "The room isn't in the House builder", "Vælg hvem du er for at gemme": "Choose who you are to save",
  "{name} er gemt": "{name} is saved", "{name} er slettet": "{name} is deleted",
  Lamperne: "The lamps", "Hverdagsro: mest brugt om aftenen først": "Hverdagsro: most used in the evening first", "Hverdagsro: mest brugt først": "Hverdagsro: most used first",
  "svarer ikke": "not responding", "Sluk {name}, nu {bri} procent, {val}": "Turn off {name}, now {bri} percent, {val}", "Tænd {name}": "Turn on {name}", "Hold for at justere den på hjulet": "Hold to adjust it on the wheel",
  "Lyset kendes ikke endnu – Hverdagsro husker det": "The light isn't known yet – Hverdagsro will remember it", "Ændrer 1 lampe": "Changes 1 lamp", "Ændrer {n} lamper": "Changes {n} lamps",
  "Gemt som ny · {name} er gemt væk": "Saved as new · {name} is put away", "Den er gemt væk for hele familien. En forælder kan vise den igen.": "It is put away for the whole family. A parent can show it again.", "Ret {name}": "Edit {name}", "Tryk på en lampe for at rette den": "Tap a lamp to adjust it", "Lamperne viser det med det samme": "The lamps show it at once", "Farve og hvid": "Colour and white", "Hvid, varm til kold": "White, warm to cold", "Kun lysstyrke": "Brightness only", "Kun tænd og sluk": "On and off only", farve: "colour", Lys: "Light", "Lysstyrke {name}": "Brightness {name}", "Hvid eller farve": "White or colour", Hvid: "White", Farve: "Colour", "Farve {name}": "Colour {name}", Mætning: "Saturation", "Mætning {name}": "Saturation {name}", "Hvid · {k} K": "White · {k} K", "Hvid {name}": "White {name}", "Sluk {name}": "Turn off {name}", "Tænd {name}": "Turn on {name}", "Der er ingen lamper i stemningen.": "There are no lamps in the mood.", "Gemmes i Home Assistant-scenen \"{name}\". Den ændres alle steder, scenen bruges: automationer, kontrolpaneler og stemmestyring.": "Saved in the Home Assistant scene \"{name}\". It changes wherever the scene is used: automations, dashboards and voice.", "Gemmes i familiens stemning.": "Saved in the family's mood.", "Gemmes i din stemning.": "Saved in your mood.", "Hverdagsros egne stemninger ændres ikke. Den gemmes som en ny stemning.": "Hverdagsro's own moods are not changed. It is saved as a new mood.", "Den kan ikke ændres herfra. Den gemmes som en ny stemning i Hverdagsro.": "It cannot be changed from here. It is saved as a new mood in Hverdagsro.", "Gem som ny": "Save as new", "Gem {name}": "Save {name}", Fortryd: "Undo", "Kun en administrator i Home Assistant kan ændre scener": "Only a Home Assistant administrator can change scenes", "{name} (egen)": "{name} (own)", "Gemt som ny stemning": "Saved as a new mood", "{name} er gemt": "{name} is saved", Ret: "Edit",
  "Ingen ændring – sådan er lyset allerede": "No change – the light is like this already", "Hvad {name} ændrer": "What {name} changes", "Uændret: {names}": "Unchanged: {names}", "Sæt {name}": "Set {name}", "Sæt og husk": "Set and remember", Luk: "Close",
  "{room} lige nu": "{room} right now", "{n} lamper svarer ikke": "{n} lamps not responding", "Hele familien": "The whole family", "Gem {name}": "Save {name}", "Giv den et navn": "Name it",
  "lyset er ukendt indtil første brug": "the light is unknown until first use", "Tryk for at sætte den, hold for at se hvad den ændrer": "Tap to set it, hold to see what it changes",
  "Vis {name} i Mest brugt": "Show {name} in Most used", "Skjul {name} i Mest brugt": "Hide {name} from Most used", "Hvorfor er nogle billeder grå?": "Why are some pictures grey?",
  "Hue fortæller ikke Home Assistant, hvordan en scene ser ud – kun hvilke lamper den hører til. Første gang I bruger den, tager Hverdagsro billedet af lyset.": "Hue doesn't tell Home Assistant what a scene looks like – only which lamps it belongs to. The first time you use it, Hverdagsro takes the picture of the light.",
  "Kun mig": "Only me", "Brugt før": "Used before", "Aldrig brugt · {n}": "Never used · {n}", "Alle {n}": "All {n}", "Se alle {n}": "See all {n}", "I dag": "Today", "I går": "Yesterday", "{name} · nyt billede": "{name} · new picture",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
layer = own("r5-lys", layer);

export default { id: "r5-lys", views: {}, acts, inputs, css, en, init: bindWheel };
