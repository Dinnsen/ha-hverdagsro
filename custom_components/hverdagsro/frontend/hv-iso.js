/* Hverdagsro – the room as an isometric doll's house (0.33.0, owner: Agent R).

   ONE generic renderer for every room of every household: the room comes from Husbyggeren (its polygon gives the box
   W×D, the house's door, window and port items on its edges give the openings, its rtype the materials) and its items
   (furniture by fk with their real size and rotation; light sources by lk at x,y; TV, speakers, soundbar, smoke,
   motion, camera and appliance items), all mapped into iso space. A room made from a Home Assistant area (no drawing)
   gets a box of its type's usual size. A sparsely furnished room is FILLED IN from its type's set (kid rooms by age)
   so it looks complete: never on top of what the family placed, wall pieces against walls, beds headboard to the
   wall, nothing in front of doors, nothing tall in front of windows. Lamps are generic lamp types (pendant, ceiling,
   spot, floor, table, wall, strip, garland, bulb, garden) – never drawings of designer products.

   The box is turned (4 rotations) so the two drawn back walls carry the most windows, the TV and the kitchen counter;
   the front walls are cut away like a doll's house. Iso: x → (cos30, sin30), y → (-cos30, sin30), z up.

   Live state only changes fills, opacities and transforms (CSS variables on the svg, slots in a cached drawing):
   light pools and halos in the lamp's real colour and brightness, off lamps dim with a dashed ring, unavailable ones
   dashed red; a TV that is on shows what it plays (0.32.1's picture helpers); speakers ring while they play. The
   layers transform the same room: lys (pools), lyd (sound waves from the real speakers, TV glow), tryg (x-ray:
   doors, windows and sensors outlined, pinging; doors drawn open/closed from their sensors), luft (heat map from the
   floor heating / thermostat, cold at windows, haze from humidity, specks from PM2.5), app (the appliances lit).

   API (other modules rely on it – keep exactly):
     isoRoom(ctx, room, { layer = "lys", L = null, w, h, prefix, interactive = true, still = false, fit = "meet" })
       → { svg: string, after?(el) }
       L: { entity_id: { on, bri (1–100), ct (kelvin), rgb: [r, g, b] } } overrides a lamp's state (previews).
       w, h: the size it is drawn at (svg units = px when it fills that box); prefix: unique ids on a page with several;
       interactive: lamp buttons (data-act="room-lamp") and the layer's chips (r5-* acts); still: no animation;
       fit: "meet" (the whole room in the box) | "cover" (the room fills the box, its edges may be cut: prints, tiles).
       Stable hooks for other modules: <g class="iso-base" …> (the room) and <g class="iso-fx" …> (the layer over it).
     isoHas(ctx, room) → bool: the room is drawn as a doll's house (false when the family keeps its own photo or
       hand-drawn picture: room.page.look === "own").
     isoPick(svgEl, clientX, clientY, kind) → { x, y } fractions of the room's plan box (Placér i billedet), or null.
   Geometry is cached per room + house revision (+ the room's lamp placements and its entities); the drawing per size. */
import * as House from "./hv-house.js";
import { roomLights, roomCfg, hasArt, dedupePlayers, tvLike, isScreen, tvShow, playerName, picInfo } from "./hv-rooms.js";
import { roomEnts, roomClimate, roomAir, roomSafety } from "./hv-roomkit.js";
import { appliancesInRoom, status as applStatus } from "./hv-appliances.js";
import { addTexts, own } from "./hv-text.js";

const C = 0.8660254, HW = 2.5, SLAB = 0.22, TK = 0.14, PXM = 60;
const BAD = new Set(["unavailable", "unknown"]);
const COLOR_MODES = new Set(["hs", "xy", "rgb", "rgbw", "rgbww"]);
const OPEN = new Set(["door", "window", "port"]);
const APK = new Set(["washer", "dryer", "dish", "oven", "hob", "coffee", "fridge", "freezer", "vent", "vacuum", "mower"]);

/* ------------------------------------------------------------------ small helpers */
const hx = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
const rgbOf = (h) => {
  let s = String(h || "#000000");
  if (s.length === 4) s = "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
  return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) || 0);
};
const toHex = (a) => "#" + a.map(hx).join("");
const mix = (a, b, t) => {
  const A = rgbOf(a), B = rgbOf(b);
  return "#" + A.map((v, i) => hx(v + (B[i] - v) * t)).join("");
};
const dark = (h, k) => mix(h, "#000000", k);
const lite = (h, k) => mix(h, "#FFFFFF", k);
const kel = (K) => {
  const t = Math.max(10, Math.min(400, K / 100));
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.47 * Math.log(t) - 161.12;
    b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  } else {
    r = 329.7 * Math.pow(t - 60, -0.1332);
    g = 288.12 * Math.pow(t - 60, -0.0755);
    b = 255;
  }
  return "#" + hx(r) + hx(g) + hx(b);
};
const f1 = (v) => String(Math.round(v * 10) / 10);
const fm = (v) => String(Math.round(v * 1000) / 1000);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const escA = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const hashS = (s) => {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
};
/* one svg path; o: s stroke, w width, da dash, o opacity, c class, st style, ve non-scaling stroke, id, x extra attrs */
const pth = (d, fill, o = {}) =>
  `<path d="${d}" fill="${fill}"${o.s ? ` stroke="${o.s}" stroke-width="${o.w ?? 1}" stroke-linecap="round" stroke-linejoin="round"` : ""}${o.da ? ` stroke-dasharray="${o.da}"` : ""}${o.ve ? ` vector-effect="non-scaling-stroke"` : ""}${o.o != null && o.o !== 1 ? ` opacity="${o.o}"` : ""}${o.c ? ` class="${o.c}"` : ""}${o.st ? ` style="${o.st}"` : ""}${o.x || ""}/>`;
const lnM = (d, col, w, o = {}) => pth(d, "none", { s: col, w, ve: 1, ...o });
const rectM = (x0, y0, x1, y1) => `M${fm(x0)} ${fm(y0)}H${fm(x1)}V${fm(y1)}H${fm(x0)}Z`;
const ellM = (cx, cy, rx, ry) => `M${fm(cx - rx)} ${fm(cy)}a${fm(rx)} ${fm(ry)} 0 1 0 ${fm(2 * rx)} 0a${fm(rx)} ${fm(ry)} 0 1 0 ${fm(-2 * rx)} 0Z`;
const circM = (cx, cy, r) => ellM(cx, cy, r, r);
const poly = (pts) => "M" + pts.map((p) => f1(p[0]) + " " + f1(p[1])).join("L") + "Z";
const ell = (cx, cy, rx, ry) => `M${f1(cx - rx)} ${f1(cy)}a${f1(rx)} ${f1(ry)} 0 1 0 ${f1(2 * rx)} 0a${f1(rx)} ${f1(ry)} 0 1 0 ${f1(-2 * rx)} 0Z`;
const circ = (cx, cy, r) => ell(cx, cy, r, r);
const seg = (a, b) => `M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}`;
function pip(x, y, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function distSeg(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
  const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / L, 0, 1);
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}

/* ------------------------------------------------------------------ texts */
const EN = {
  "Gardiner · åbne": "Curtains · open", "Gardiner · for": "Curtains · closed", "Gardiner · {v} %": "Curtains · {v} %",
  "Gardinerne er {v} procent åbne. Tryk for at trække for": "The curtains are {v} percent open. Tap to close them", "Gardinerne er {v} procent åbne. Tryk for at trække fra": "The curtains are {v} percent open. Tap to open them",
  spiller: "playing", stille: "quiet", tændt: "on", slukket: "off", "ikke forbundet": "not connected", åben: "open", lukket: "closed",
  "{name} spiller, lydstyrke {v}. Tryk for pause": "{name} is playing, volume {v}. Tap to pause", "{name} er stille. Tryk for at spille": "{name} is quiet. Tap to play",
  "{name} svarer ikke": "{name} is not responding", "{name} er tændt. Tryk for at slukke": "{name} is on. Tap to turn it off", "{name} er slukket. Tryk for at tænde": "{name} is off. Tap to turn it on",
  Vindue: "Window", Dør: "Door", Port: "Door", "Røg · OK": "Smoke · OK", "Røg!": "Smoke!", "Vand!": "Water!", "Bevægelse · nu": "Motion · now", Bevægelse: "Motion", Kamera: "Camera", "Bevægelse · {n} min": "Motion · {n} min", roligt: "calm",
  "{name} er {state}. Vis den": "{name} is {state}. Show it", "Gulv {t}°": "Floor {t}°", "mål {t}°": "target {t}°", "varmer": "heating",
  "Luft · god": "Air · good", "Luft · {h} %": "Air · {h} %", "Luften kan blive bedre": "The air could be better", "Ved vinduet {t}°": "At the window {t}°", "Åbn luften i rummet": "Open the room's air",
  "{name}: {state}. Åbn": "{name}: {state}. Open", "{name}, tændt {v} procent. Tryk for at slukke": "{name}, on {v} percent. Tap to turn it off", "{name}, tændt. Tryk for at slukke": "{name}, on. Tap to turn it off",
  "{name}, slukket. Tryk for at tænde": "{name}, off. Tap to turn it on", "{name}: svarer ikke i Home Assistant": "{name}: not responding in Home Assistant",
  "{name} som dukkehus": "{name} as a doll's house",
};
addTexts(EN, "iso");

/* ------------------------------------------------------------------ materials (per room type; kid rooms by style and age) */
const MAT = {
  living: { fl0: "#D6AA7B", fl1: "#BC8D5E", plank: "#A87A50", wl0: "#E9DCC9", wl1: "#F3E9DB", wr0: "#E6D7C3", wr1: "#D8C6AF", cap: "#FBF7F0", capR: "#F5EEE3", endL: "#D8C8B2", endR: "#CDBBA3", skirt: "#F6EFE4", sofa: "#6E9A92", arm: "#C97A5B", wood: "#A6744F", rug: "#E9E0D0", rugB: "#CBB596", bed: "#E8DCC8", acc: "#C97A5B", acc2: "#6E9A92" },
  kitchen: { fl0: "#DDBC93", fl1: "#C7A072", plank: "#A9825A", wl0: "#EEE9E1", wl1: "#F6F2EC", wr0: "#ECE6DC", wr1: "#DED6CA", cap: "#FBF8F3", capR: "#F4EFE7", endL: "#D9CFC1", endR: "#CEC2B2", skirt: "#F8F4EE", sofa: "#6E9A92", arm: "#C97A5B", wood: "#B98B5E", rug: "#E9E0D0", rugB: "#CBB596", front: "#F4F1EC", topc: "#3C3A42", bed: "#E8DCC8", acc: "#C97A5B", acc2: "#6E9A92" },
  bed: { fl0: "#D3AE86", fl1: "#BD9268", plank: "#A5794F", wl0: "#E3DCE4", wl1: "#EEE9EF", wr0: "#DED6E0", wr1: "#CFC5D2", cap: "#FAF7FB", capR: "#F2EEF3", endL: "#D2C8D6", endR: "#C6BACB", skirt: "#F5F1F6", sofa: "#8A9BC4", arm: "#B97F8F", wood: "#A6744F", rug: "#E4DCE6", rugB: "#C3B5CA", bed: "#C9D3EA", acc: "#8A9BC4", acc2: "#B97F8F" },
  office: { fl0: "#D3AE86", fl1: "#BD9268", plank: "#A5794F", wl0: "#DFE6DC", wl1: "#E9EFE6", wr0: "#DAE2D6", wr1: "#C9D3C5", cap: "#F7FAF6", capR: "#EEF3EC", endL: "#CBD5C7", endR: "#BFCABB", skirt: "#F3F6F1", sofa: "#6E8A9A", arm: "#C9A15B", wood: "#9C6E4A", rug: "#DDE3D6", rugB: "#B7C2AE", bed: "#E8DCC8", acc: "#3E7C6A", acc2: "#C9A15B" },
  bath: { fl0: "#A9B4BD", fl1: "#95A1AB", plank: "#C3CCD3", tile: 0.3, wl0: "#EDF1F3", wl1: "#F6F8F9", wr0: "#E8EDF0", wr1: "#DAE1E5", cap: "#FAFBFC", capR: "#F1F4F6", endL: "#D3DADF", endR: "#C7CFD5", skirt: "#E9EEF1", sofa: "#6E9A92", arm: "#C97A5B", wood: "#B98B5E", rug: "#BFD3DD", rugB: "#94AFBD", bed: "#E8DCC8", acc: "#4C9BB5", acc2: "#E9A23B" },
  utility: { fl0: "#CFCCC6", fl1: "#BBB7B0", plank: "#A39F98", tile: 0.4, wl0: "#ECEAE5", wl1: "#F4F2EE", wr0: "#E8E5DF", wr1: "#DAD6CE", cap: "#FAF9F6", capR: "#F2F0EB", endL: "#D6D2CA", endR: "#CAC5BC", skirt: "#EEECE7", sofa: "#6E9A92", arm: "#C97A5B", wood: "#B98B5E", rug: "#C9C3B8", rugB: "#A79F92", front: "#F2F1EE", topc: "#8C8A86", bed: "#E8DCC8", acc: "#4C9BB5", acc2: "#E9A23B" },
  hall: { fl0: "#CFA982", fl1: "#B98F66", plank: "#A07750", wl0: "#ECE6DE", wl1: "#F4EFE9", wr0: "#E8E1D7", wr1: "#D9D0C4", cap: "#FBF8F4", capR: "#F3EEE8", endL: "#D7CEC1", endR: "#CBC1B3", skirt: "#F6F1EB", sofa: "#6E9A92", arm: "#C97A5B", wood: "#A6744F", rug: "#7C8B9C", rugB: "#5E6C7C", bed: "#E8DCC8", acc: "#C97A5B", acc2: "#6E9A92" },
  garage: { fl0: "#A9A7A2", fl1: "#96948F", plank: "#86847F", tile: 1.2, wl0: "#DEDCD7", wl1: "#E7E5E1", wr0: "#DAD7D1", wr1: "#CBC8C1", cap: "#F2F1EE", capR: "#E8E6E2", endL: "#C7C4BD", endR: "#BAB7B0", skirt: "#D6D3CD", sofa: "#6E9A92", arm: "#C97A5B", wood: "#9A7A58", rug: "#8E8C88", rugB: "#6F6D69", bed: "#E8DCC8", acc: "#E9A23B", acc2: "#4C9BB5" },
};
MAT.guest = MAT.bed;
MAT.walkin = MAT.bed;
MAT.smallbath = MAT.bath;
MAT.toilet = MAT.bath;
MAT.other = MAT.living;
const KIDPAL = {
  pige: { wall: "#F4E1E6", side: "#ECD3DB", acc: "#E4568C", acc2: "#B98BE0", bed: "#F7C6D6", rug: "#F2CFDC" },
  dreng: { wall: "#DCE7F2", side: "#CFDCEA", acc: "#2F6FED", acc2: "#22A06B", bed: "#A9C8EC", rug: "#C3D8EE" },
  neutral: { wall: "#E6ECDF", side: "#D8E0CF", acc: "#E9A23B", acc2: "#5BA58C", bed: "#CFE3D6", rug: "#E8DFC8" },
};
function matOf(room) {
  const t = room.rtype || "other";
  if (t !== "kid") return MAT[t] || MAT.other;
  const p = KIDPAL[room.style] || KIDPAL.neutral, age = room.age || "child";
  const soft = age === "baby" ? 0.45 : age === "toddler" ? 0.12 : 0;
  const teen = age === "teen" || age === "young" ? 0.22 : age === "preteen" ? 0.1 : 0;
  const w = teen ? mix(p.wall, "#5A6275", teen) : soft ? lite(p.wall, soft * 0.3) : p.wall;
  const s = teen ? mix(p.side, "#525A6C", teen) : p.side;
  const acc = soft ? lite(p.acc, soft) : teen ? mix(p.acc, "#4A4F5E", 0.25) : p.acc;
  const acc2 = soft ? lite(p.acc2, soft) : p.acc2;
  return {
    fl0: "#D9B289", fl1: "#C29466", plank: "#A9825A", wl0: w, wl1: lite(w, 0.25), wr0: s, wr1: dark(s, 0.06), cap: lite(w, 0.6), capR: lite(s, 0.5), endL: dark(w, 0.1), endR: dark(s, 0.14),
    skirt: lite(w, 0.55), sofa: acc2, arm: acc, wood: age === "baby" ? "#D8B58C" : "#C9A27A", rug: soft ? lite(p.rug, 0.3) : p.rug, rugB: dark(p.rug, 0.15), bed: soft ? lite(p.bed, 0.2) : p.bed, acc, acc2, kid: age,
  };
}

/* ------------------------------------------------------------------ furniture: sizes (cm), heights (m) and the sets */
// [width cm, depth cm] like Husbyggeren's FURN; the back of a piece is its top edge (-y) at rot 0
const SZ = {
  sofa: [230, 95], corner: [280, 200], chaise: [270, 160], arm: [85, 85], pouf: [55, 55], coffee: [120, 60], sidet: [45, 45], tvbench: [180, 40], sideboard: [160, 45], shelf: [120, 35],
  piano: [150, 60], stove: [55, 50], rug: [240, 170], plant: [50, 50], base: [60, 60], sinkc: [80, 60], hobc: [60, 60], dishc: [60, 60], ovenc: [60, 60], fridgec: [60, 65], tall: [60, 60],
  wallc: [60, 35], counter: [300, 62], island: [200, 100], table: [200, 95], tround: [110, 110], chair: [48, 50], stool: [40, 40], bench: [140, 40], bed2: [180, 200], bed1: [90, 200],
  nightstand: [45, 40], wardrobe: [120, 60], dresser: [100, 50], vanity: [100, 45], bbench: [140, 40], bunk: [95, 205], crib: [70, 140], desk: [120, 60], toybox: [70, 40], playk: [80, 35],
  tipi: [120, 120], beanbag: [80, 80], tub: [170, 75], shower: [90, 90], toilet: [40, 65], sink: [60, 45], vanityb: [80, 46], mirror: [80, 15], towel: [50, 10], wm: [60, 60], td: [60, 60],
  tower: [60, 65], usink: [60, 50], rack: [180, 55], clean: [60, 60], hooks: [100, 12], shoes: [80, 30], mirrorw: [60, 5], standd: [160, 80], ochair: [62, 62], cabinet: [45, 60], work: [180, 70],
  gshelf: [120, 45], bike: [180, 60], bins: [150, 75], tools: [200, 12],
};
const FH = {
  sofa: 0.82, corner: 0.82, chaise: 0.82, arm: 0.8, pouf: 0.42, coffee: 0.42, sidet: 0.52, tvbench: 0.46, sideboard: 0.8, shelf: 1.8, piano: 1.2, stove: 1.05, rug: 0, plant: 0.9,
  base: 0.9, sinkc: 0.9, hobc: 0.9, dishc: 0.9, ovenc: 2.05, fridgec: 2.0, tall: 2.1, counter: 0.9, island: 0.92, table: 0.76, tround: 0.76, chair: 0.88, stool: 0.75, bench: 0.45,
  bed2: 0.6, bed1: 0.6, nightstand: 0.5, wardrobe: 2.0, dresser: 0.8, vanity: 0.75, bbench: 0.45, bunk: 1.6, crib: 0.9, desk: 0.76, toybox: 0.45, playk: 0.9, tipi: 1.3, beanbag: 0.6,
  tub: 0.55, shower: 2.0, toilet: 0.75, sink: 0.85, vanityb: 0.85, wm: 0.85, td: 0.85, tower: 1.75, usink: 0.9, rack: 1.1, clean: 1.9, shoes: 0.9, standd: 0.75, ochair: 1.0, cabinet: 1.0,
  work: 0.9, gshelf: 1.8, bike: 1.0, bins: 1.1,
};
// hung on the wall: [bottom, top] in m
const MOUNT = { wallc: [1.45, 2.15], mirror: [1.1, 1.85], towel: [0.4, 1.2], hooks: [1.55, 1.7], mirrorw: [0.45, 1.9], tools: [1.0, 2.0] };
const WALLF = new Set(["sofa", "corner", "chaise", "tvbench", "sideboard", "shelf", "piano", "base", "sinkc", "hobc", "dishc", "ovenc", "fridgec", "tall", "wallc", "counter", "bed2", "bed1", "nightstand", "wardrobe", "dresser", "vanity", "bunk", "crib", "desk", "toybox", "playk", "tub", "toilet", "sink", "vanityb", "mirror", "towel", "wm", "td", "tower", "usink", "rack", "clean", "hooks", "shoes", "mirrorw", "standd", "cabinet", "work", "gshelf", "bins", "tools", "bench"]);
const ROUND = new Set(["tround", "plant", "pouf", "sidet", "stool", "beanbag", "ochair", "tipi"]);
const KITCHEN = new Set(["counter", "base", "sinkc", "hobc", "dishc", "island", "usink"]);
const SURF = ["nightstand", "tvbench", "desk", "dresser", "sideboard", "sidet", "shelf", "counter", "standd", "vanity", "cabinet", "base", "toybox"];
const ROLE = (k) => (["bed1", "bed2", "bunk", "crib"].includes(k) ? "bed" : ["sofa", "corner", "chaise"].includes(k) ? "sofa" : ["table", "tround"].includes(k) ? "table" : ["counter", "base", "sinkc", "hobc", "dishc"].includes(k) ? "counter" : ["desk", "standd"].includes(k) ? "desk" : ["shelf", "gshelf"].includes(k) ? "shelf" : ["chair", "stool", "ochair"].includes(k) ? "chair" : ["vanityb", "sink"].includes(k) ? "sink" : k);
/* What a complete room of a type has: [fk, fx, fy] in the drawn room (y = 0 the right back wall, x = 0 the left). */
const SETS = {
  living: [["sofa", 0.5, 0.92], ["tvbench", 0.5, 0.04], ["coffee", 0.5, 0.62], ["rug", 0.5, 0.6], ["arm", 0.1, 0.6], ["plant", 0.94, 0.08], ["shelf", 0.04, 0.3]],
  kitchen: [["counter", 0.45, 0.04], ["island", 0.5, 0.42], ["table", 0.5, 0.8]],
  bed: [["bed2", 0.5, 0.04], ["nightstand", 0.2, 0.04], ["nightstand", 0.8, 0.04], ["wardrobe", 0.04, 0.6], ["dresser", 0.5, 0.96], ["rug", 0.5, 0.55]],
  guest: [["bed2", 0.5, 0.04], ["nightstand", 0.2, 0.04], ["dresser", 0.04, 0.6], ["rug", 0.5, 0.55]],
  office: [["desk", 0.5, 0.04], ["shelf", 0.04, 0.5], ["arm", 0.85, 0.75], ["plant", 0.94, 0.08], ["rug", 0.5, 0.55]],
  bath: [["tub", 0.5, 0.04], ["vanityb", 0.04, 0.5], ["toilet", 0.04, 0.85], ["shower", 0.9, 0.12], ["towel", 0.7, 0.04]],
  smallbath: [["vanityb", 0.5, 0.04], ["toilet", 0.04, 0.5], ["shower", 0.85, 0.15], ["mirror", 0.5, 0.02]],
  toilet: [["toilet", 0.5, 0.04], ["sink", 0.04, 0.5], ["mirror", 0.04, 0.5]],
  utility: [["counter", 0.5, 0.04], ["shelf", 0.04, 0.5], ["clean", 0.96, 0.5], ["rack", 0.5, 0.9]],
  hall: [["rug", 0.5, 0.5], ["shoes", 0.5, 0.04], ["hooks", 0.5, 0.02], ["mirrorw", 0.04, 0.5], ["plant", 0.94, 0.1]],
  walkin: [["wardrobe", 0.3, 0.04], ["wardrobe", 0.75, 0.04], ["wardrobe", 0.04, 0.5], ["pouf", 0.5, 0.55], ["mirrorw", 0.96, 0.5]],
  garage: [["gshelf", 0.5, 0.04], ["work", 0.04, 0.5], ["bins", 0.9, 0.9]],
  other: [["rug", 0.5, 0.55], ["shelf", 0.5, 0.04], ["arm", 0.12, 0.6], ["plant", 0.94, 0.08]],
};
const KIDSETS = {
  baby: [["crib", 0.15, 0.04], ["dresser", 0.6, 0.04], ["arm", 0.85, 0.7], ["rug", 0.5, 0.55], ["shelf", 0.04, 0.6], ["toybox", 0.5, 0.96]],
  toddler: [["bed1", 0.12, 0.04], ["toybox", 0.6, 0.04], ["rug", 0.5, 0.55], ["shelf", 0.04, 0.7], ["tipi", 0.8, 0.75], ["playk", 0.96, 0.4]],
  child: [["bed1", 0.12, 0.04], ["desk", 0.7, 0.04], ["shelf", 0.04, 0.7], ["rug", 0.5, 0.55], ["toybox", 0.5, 0.96], ["beanbag", 0.85, 0.75]],
  teen: [["bed1", 0.12, 0.04], ["desk", 0.7, 0.04], ["shelf", 0.04, 0.7], ["rug", 0.5, 0.55], ["beanbag", 0.85, 0.75], ["dresser", 0.5, 0.96]],
};
const setOf = (room) => {
  if (room.rtype !== "kid") return SETS[room.rtype] || SETS.other;
  const a = room.age || "child";
  return a === "baby" ? KIDSETS.baby : a === "toddler" ? KIDSETS.toddler : ["preteen", "teen", "young"].includes(a) ? KIDSETS.teen : KIDSETS.child;
};
// a room type's usual size when it is only a Home Assistant area (no drawing): [W, D] m
const PSEUDO = { living: [5.6, 4.4], kitchen: [4.8, 3.8], kid: [3.6, 3.2], bed: [4.2, 3.6], guest: [3.6, 3.2], office: [3.2, 2.8], bath: [2.8, 2.4], smallbath: [2.2, 1.8], toilet: [1.6, 1.3], utility: [3, 2.4], hall: [3, 1.6], walkin: [2.6, 2], garage: [6, 5.5], other: [3.6, 3] };

/* ------------------------------------------------------------------ the house, the room's plan and the turn */
const HMEMO = new WeakMap();
function houseOf(ctx) {
  const raw = ctx?.data?.house;
  if (!raw || typeof raw !== "object") return { rooms: [], walls: [], items: [], raw: null };
  let H = HMEMO.get(raw);
  if (!H) {
    try {
      H = House.houseModel(ctx);
    } catch (err) {
      H = { rooms: [], walls: [], items: [] };
    }
    H.raw = raw;
    HMEMO.set(raw, H);
  }
  return H;
}
function planOf(ctx, room) {
  const H = houseOf(ctx);
  const r = !room.pseudo && (H.rooms || []).find((x) => x.id === room.id);
  if (r && Array.isArray(r.pts) && r.pts.length >= 3) {
    const xs = r.pts.map((p) => p[0]), ys = r.pts.map((p) => p[1]);
    return { H, pts: r.pts, b: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  }
  const d = PSEUDO[room.rtype] || PSEUDO.other;
  return { H, pts: null, b: [0, 0, d[0] * PXM, d[1] * PXM] };
}
/* The four turns of the plan: to(px, py) → room metres, vec → direction, from(x, y) → plan. */
function turnOf(k, b) {
  const bw = (b[2] - b[0]) / PXM, bh = (b[3] - b[1]) / PXM;
  const T = [
    { to: (px, py) => [(px - b[0]) / PXM, (py - b[1]) / PXM], vec: (x, y) => [x, y], from: (x, y) => [b[0] + x * PXM, b[1] + y * PXM] },
    { to: (px, py) => [(py - b[1]) / PXM, (b[2] - px) / PXM], vec: (x, y) => [y, -x], from: (x, y) => [b[2] - y * PXM, b[1] + x * PXM] },
    { to: (px, py) => [(b[2] - px) / PXM, (b[3] - py) / PXM], vec: (x, y) => [-x, -y], from: (x, y) => [b[2] - x * PXM, b[3] - y * PXM] },
    { to: (px, py) => [(b[3] - py) / PXM, (px - b[0]) / PXM], vec: (x, y) => [-y, x], from: (x, y) => [b[0] + y * PXM, b[3] - x * PXM] },
  ][k];
  return { ...T, k, W: k % 2 ? bh : bw, D: k % 2 ? bw : bh };
}
const dirOf = (v) => (Math.abs(v[0]) > Math.abs(v[1]) + 1e-6 ? (v[0] > 0 ? "e" : "w") : v[1] > 0 ? "s" : "n");
const isBack = (side) => side === "n" || side === "w";
const nearSide = (x, y, W, D) => [["n", y], ["w", x], ["s", D - y], ["e", W - x]].sort((a, b) => a[1] - b[1])[0];

/* ------------------------------------------------------------------ the room's model (metres, turned), cached */
const MODELS = new Map();
const LIVE = new WeakMap(); // model → the room's lights as they are now (with a tap's override)
function inRoomPt(it, pts) {
  if (pip(it.x, it.y, pts)) return true;
  let d = Infinity;
  for (let i = 0; i < pts.length; i++) d = Math.min(d, distSeg(it.x, it.y, pts[i], pts[(i + 1) % pts.length]));
  return d <= 6;
}
function onEdge(it, pts) {
  const ang = ((((it.ang || 0) % 180) + 180) % 180) * (Math.PI / 180);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (distSeg(it.x, it.y, a, b) > 13) continue;
    const ea = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const diff = Math.abs(((ea - ang) % Math.PI) + Math.PI) % Math.PI;
    if (diff < 0.35 || diff > Math.PI - 0.35) return true;
  }
  return false;
}
/* A light's kind: Husbyggeren's lamp kind, else from its name and its device's model. */
function kindOfLight(ctx, l) {
  if (l.lk) return l.lk === "lamp" ? "table" : l.lk;
  const dev = ctx.hass?.devices?.[ctx.hass?.entities?.[l.ent]?.device_id];
  const t = `${l.name || ""} ${l.base || ""} ${dev?.model || ""} ${dev?.name || ""} ${l.ent || ""}`.toLowerCase();
  if (/jul|lyskæde|lyskaede|string|fairy|garland|guirlande/.test(t)) return "garland";
  if (/access ?point|ualr|\bled\b.*(depot|indicator)/.test(t)) return "ind";
  if (/strip|gradient|bånd|baand|lightstrip/.test(t)) return "strip";
  if (/spot|gu10|downlight|indbyg/.test(t)) return "spot";
  if (/gulv|floor|signe|stander/.test(t)) return "floor";
  if (/ripls|outdoor|pedestal|bed\b|have|garden|udendørs|udendors/.test(t)) return "wall";
  if (/væg|vaeg|wall|sconce|lampet/.test(t)) return "wall";
  if (/loft|ceiling|plafond|being|enrave|surimu|flush/.test(t)) return "ceiling";
  if (/bord|table|portable|\bgo\b|bloom|iris|play\b|natlampe|night|e14|candle|kerte/.test(t)) return "table";
  if (/pendel|pendant/.test(t)) return "pendant";
  if (l.dom && l.dom !== "light") return "table";
  if (l.type === "onoff") return "table";
  return "pendant";
}
function lightSig(lights) {
  return lights.map((l) => `${l.id}:${l.lk || ""}`).join(",");
}

function modelOf(ctx, room) {
  const P0 = planOf(ctx, room);
  const cfg = roomCfg(ctx, room);
  let lights = [];
  try {
    lights = roomLights(ctx, room);
  } catch (err) {
    lights = [];
  }
  let media = [], covers = [], safety = [];
  try {
    media = roomEnts(ctx, room, { domains: ["media_player"] }).filter((id) => {
      const a = ctx.hass.states[id]?.attributes || {};
      return !Array.isArray(a.entity_id) && a.mass_player_type !== "group";
    });
    covers = roomEnts(ctx, room, { domains: ["cover"] }).filter((id) => !/garage|gate|door/.test(ctx.hass.states[id]?.attributes?.device_class || ""));
    safety = roomSafety(ctx, room).filter((x) => ["motion", "occupancy", "presence", "smoke", "moisture", "door", "window", "opening", "camera"].includes(x.kind)).map((x) => x.id + ":" + x.kind);
  } catch (err) {
    /* nothing more to draw */
  }
  let appl = [];
  try {
    appl = appliancesInRoom(ctx, room) || [];
  } catch (err) {
    appl = [];
  }
  const air = roomEnts(ctx, room, { domains: ["sensor"] }).some((id) => ["pm25", "volatile_organic_compounds", "volatile_organic_compounds_parts", "carbon_dioxide", "aqi"].includes(ctx.hass.states[id]?.attributes?.device_class));
  const key = [room.id, room.rtype, room.age || "", room.style || "", P0.H.raw ? "" : "x", JSON.stringify(cfg.pos || {}), lightSig(lights), media.join(","), covers.join(","), safety.join(","), appl.map((a) => a.id + ":" + a.kind).join(","), air ? 1 : 0].join("|");
  const memo = P0.H.raw ? HMEMO.get(P0.H.raw) : null;
  const store = memo ? (memo.__iso = memo.__iso || new Map()) : MODELS;
  let M = store.get(key);
  if (!M) {
    M = buildModel(ctx, room, P0, cfg, lights, media, covers, appl, air);
    if (store.size > 60) store.clear();
    store.set(key, M);
  }
  LIVE.set(M, lights);
  return M;
}

function buildModel(ctx, room, P0, cfg, lights, mediaIds, coverIds, applList, hasAir) {
  const { H, pts, b } = P0;
  const items = pts ? H.items.filter((it) => Number.isFinite(it.x) && Number.isFinite(it.y) && (OPEN.has(it.type) ? onEdge(it, pts) : inRoomPt(it, pts))) : [];
  const extAt = (x, y) => (H.walls || []).some((w) => w.k === "ext" && distSeg(x, y, w.a, w.b) <= 10);
  const { list: mlist, canon } = dedupePlayers(ctx, mediaIds);

  /* ---- pick the turn: the most windows, the TV and the kitchen on the two drawn back walls */
  const score = (k) => {
    const T = turnOf(k, b);
    let sc = k === 0 ? 0.05 : 0;
    for (const it of items) {
      const [x, y] = T.to(it.x, it.y);
      if (OPEN.has(it.type)) {
        const side = nearSide(x, y, T.W, T.D)[0];
        if (isBack(side)) sc += it.type === "window" ? 3 : it.ent ? 1.5 : 1;
      } else if (it.type === "tv") {
        if (isBack(nearSide(x, y, T.W, T.D)[0])) sc += 5;
      } else if (it.type === "furn" && (WALLF.has(it.fk) || KITCHEN.has(it.fk))) {
        const r = ((it.rot || 0) * Math.PI) / 180, back = dirOf(T.vec(Math.sin(r), -Math.cos(r)));
        const tall = (FH[it.fk] || 0.6) > 1.2;
        if (isBack(back)) sc += KITCHEN.has(it.fk) ? 3 : it.fk === "tvbench" ? 3 : 1;
        else if (tall) sc -= 1;
      } else if (["fridge", "freezer", "washer", "dryer"].includes(it.type)) {
        if (isBack(nearSide(x, y, T.W, T.D)[0])) sc += 1;
      }
    }
    return sc;
  };
  let k = 0;
  if (pts) {
    let best = -1e9;
    for (let i = 0; i < 4; i++) {
      const s = score(i);
      if (s > best + 1e-9) [best, k] = [s, i];
    }
  }
  const T = turnOf(k, b), W = T.W, D = T.D;
  const inR = (x, y, m = 0) => [clamp(x, m, W - m), clamp(y, m, D - m)];

  /* ---- openings on the room's edges */
  const ops = [];
  for (const it of items.filter((i) => OPEN.has(i.type))) {
    const [cx, cy] = T.to(it.x, it.y);
    const ang = ((((it.ang || 0) % 180) + 180) % 180);
    const hor = ang < 45 || ang > 135;
    const v = T.vec(hor ? 1 : 0, hor ? 0 : 1);
    const alongX = Math.abs(v[0]) > Math.abs(v[1]);
    const side = alongX ? (cy < D / 2 ? "n" : "s") : cx < W / 2 ? "w" : "e";
    const dist = side === "n" ? cy : side === "s" ? D - cy : side === "w" ? cx : W - cx;
    if (dist > 1.4) continue;
    const len = alongX ? W : D, a = alongX ? cx : cy, half = Math.min(len / 2 - 0.05, (it.w || 60) / PXM / 2);
    const ext = extAt(it.x, it.y);
    const a0 = clamp(a - half, 0.05, len - 0.1 - 2 * half), a1 = a0 + 2 * half;
    const op = { id: it.id, kind: it.type, side, a0, a1, ent: it.ent || "", lock: it.lockOn !== 0 ? it.lock || "" : "", name: it.name || "", hinge: it.hinge || "l", dbl: !!it.dbl, ext };
    if (it.type === "window") {
      const wd = a1 - a0;
      op.z0 = wd < 0.7 ? 1.1 : wd > 1.9 && ext ? 0.35 : 0.85;
      op.z1 = 2.15;
      op.glass = true;
    } else if (it.type === "port") {
      op.z0 = 0;
      op.z1 = 2.2;
    } else {
      op.z0 = 0;
      op.z1 = 2.05;
      op.glass = ext || op.dbl || /terr|glas|altan|have|patio|garden/i.test(op.name);
    }
    ops.push(op);
  }
  // the room's door and window sensors that aren't drawn in Husbyggeren: on the first opening of their kind without one
  const usedEnt = new Set(ops.map((o) => o.ent).filter(Boolean));

  /* ---- furniture placed in Husbyggeren */
  const furn = [];
  const piece = (fk, cx, cy, fx, fy, back, placed, id) => {
    const f = { k: fk, x0: cx - fx / 2, y0: cy - fy / 2, x1: cx + fx / 2, y1: cy + fy / 2, back, h: FH[fk] ?? 0.6, placed, id: id || fk + furn.length };
    // inside the room
    const dx = f.x0 < 0 ? -f.x0 : f.x1 > W ? W - f.x1 : 0, dy = f.y0 < 0 ? -f.y0 : f.y1 > D ? D - f.y1 : 0;
    f.x0 += dx; f.x1 += dx; f.y0 += dy; f.y1 += dy;
    // wall pieces stand flush against the wall they turn their back to
    if (back && (WALLF.has(fk) || KITCHEN.has(fk)) && fk !== "island") {
      const g = 0.02;
      if (back === "n" && f.y0 < 0.45) [f.y0, f.y1] = [g, g + (f.y1 - f.y0)];
      if (back === "s" && D - f.y1 < 0.45) [f.y0, f.y1] = [D - g - (f.y1 - f.y0), D - g];
      if (back === "w" && f.x0 < 0.45) [f.x0, f.x1] = [g, g + (f.x1 - f.x0)];
      if (back === "e" && W - f.x1 < 0.45) [f.x0, f.x1] = [W - g - (f.x1 - f.x0), W - g];
    }
    f.cx = (f.x0 + f.x1) / 2;
    f.cy = (f.y0 + f.y1) / 2;
    f.wall = back && ((back === "n" && f.y0 < 0.05) || (back === "s" && f.y1 > D - 0.05) || (back === "w" && f.x0 < 0.05) || (back === "e" && f.x1 > W - 0.05)) ? back : null;
    furn.push(f);
    return f;
  };
  for (const it of items.filter((i) => i.type === "furn" && i.fk)) {
    const [cx, cy] = T.to(it.x, it.y);
    const r = ((it.rot || 0) * Math.PI) / 180;
    const back = ROUND.has(it.fk) ? null : dirOf(T.vec(Math.sin(r), -Math.cos(r)));
    const sz = SZ[it.fk] || [80, 60];
    const w = (it.w || (sz[0] * PXM) / 100) / PXM, d = (it.h || (sz[1] * PXM) / 100) / PXM;
    const ns = !back || back === "n" || back === "s";
    piece(it.fk, cx, cy, ns ? w : d, ns ? d : w, back, true, it.id);
  }

  /* ---- fill in what a complete room of its type has (never on top of what is there) */
  const keep = [];
  for (const op of ops) {
    const depth = op.kind === "window" ? 0.42 : 0.95;
    const z = op.kind === "window" ? op.z0 : 0;
    const r = op.side === "n" ? [op.a0 - 0.08, 0, op.a1 + 0.08, depth] : op.side === "s" ? [op.a0 - 0.08, D - depth, op.a1 + 0.08, D] : op.side === "w" ? [0, op.a0 - 0.08, depth, op.a1 + 0.08] : [W - depth, op.a0 - 0.08, W, op.a1 + 0.08];
    keep.push({ r, z, win: op.kind === "window" });
  }
  const overlaps = (a, f) => a[0] < f.x1 - 0.01 && a[2] > f.x0 + 0.01 && a[1] < f.y1 - 0.01 && a[3] > f.y0 + 0.01;
  const free = (r, h, rug) => {
    if (r[0] < 0 || r[1] < 0 || r[2] > W + 1e-6 || r[3] > D + 1e-6) return false;
    for (const f of furn) {
      if (MOUNT[f.k]) continue;
      if (rug ? f.k === "rug" : f.k !== "rug") if (overlaps(r, f)) return false;
    }
    if (!rug) for (const z of keep) if ((!z.win || h > z.z - 0.05) && overlaps(r, { x0: z.r[0], y0: z.r[1], x1: z.r[2], y1: z.r[3] })) return false;
    return true;
  };
  // a wall-hung piece only needs its stretch of wall free (no opening, nothing tall, nothing else hung there)
  const freeWall = (side, a0, a1, zz) => {
    if (ops.some((o) => o.side === side && o.a0 - 0.1 < a1 && o.a1 + 0.1 > a0 && o.z0 < zz[1] && o.z1 > zz[0])) return false;
    return !furn.some((f) => f.wall === side && (side === "n" || side === "s" ? f.x0 < a1 && f.x1 > a0 : f.y0 < a1 && f.y1 > a0) && (MOUNT[f.k] ? MOUNT[f.k][0] < zz[1] && MOUNT[f.k][1] > zz[0] : f.h > zz[0]));
  };
  const roles = new Set(furn.map((f) => ROLE(f.k)));
  const area = W * D;
  const lyingOn = (side, a, len, dep) => (side === "n" ? [a - len / 2, 0.02, a + len / 2, 0.02 + dep] : side === "s" ? [a - len / 2, D - 0.02 - dep, a + len / 2, D - 0.02] : side === "w" ? [0.02, a - len / 2, 0.02 + dep, a + len / 2] : [W - 0.02 - dep, a - len / 2, W - 0.02, a + len / 2]);
  const placeWall = (fk, fx, fy, len, dep) => {
    const nomSide = fy < 0.2 ? "n" : fx < 0.2 ? "w" : fy > 0.8 ? "s" : fx > 0.8 ? "e" : "n";
    // tall pieces only on the drawn back walls (a front wall is cut away)
    const order = [nomSide, ...["n", "w", "s", "e"].filter((s) => s !== nomSide)].filter((s) => isBack(s) || ((FH[fk] ?? 0.6) <= 1.0 && !MOUNT[fk]));
    for (const side of order) {
      const L = side === "n" || side === "s" ? W : D;
      // a run of shelves or cupboards shrinks to the wall it gets
      if (len > L - 0.1 && ["shelf", "gshelf", "wardrobe", "counter", "sideboard", "dresser", "shoes", "hooks", "clean", "rack", "work"].includes(fk) && L - 0.3 >= 0.5) len = L - 0.3;
      if (len > L - 0.1) continue;
      const nom = (side === "n" || side === "s" ? fx * W : fy * D);
      const steps = [];
      for (let d = 0; d <= L; d += 0.1) steps.push(nom + d, nom - d);
      for (const a of steps) {
        if (a - len / 2 < 0.03 || a + len / 2 > L - 0.03) continue;
        const r = lyingOn(side, a, len, dep);
        if (MOUNT[fk] ? freeWall(side, a - len / 2, a + len / 2, MOUNT[fk]) : free(r, FH[fk] ?? 0.6, false)) return { r, side };
      }
    }
    return null;
  };
  const placeFree = (fk, fx, fy, w, d, rug) => {
    const cx0 = fx * W, cy0 = fy * D;
    for (let rad = 0; rad <= Math.max(W, D); rad += 0.15)
      for (let ang = 0; ang < (rad ? 12 : 1); ang++) {
        const cx = cx0 + rad * Math.cos((ang * Math.PI) / 6), cy = cy0 + rad * Math.sin((ang * Math.PI) / 6);
        const r = [cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2];
        if (free(r, FH[fk] ?? 0.6, rug)) return r;
      }
    return null;
  };
  const fill = (fk, fx, fy) => {
    const sz = SZ[fk] || [80, 60];
    let len = sz[0] / 100, dep = sz[1] / 100;
    if (fk === "rug") {
      if (area < (room.rtype === "hall" ? 1.8 : 3.2)) return null;
      const anchor = furn.find((f) => f.k === "coffee") || furn.find((f) => ROLE(f.k) === "table") || furn.find((f) => f.k === "bed2" || f.k === "bed1");
      len = Math.min(len, W * 0.62);
      dep = Math.min(dep, D * 0.55);
      if (room.rtype === "hall") {
        const along = W >= D;
        [len, dep] = along ? [Math.min(W - 0.6, 2.4), Math.min(0.8, D - 0.5)] : [Math.min(0.8, W - 0.5), Math.min(D - 0.6, 2.4)];
      }
      const cx = anchor ? anchor.cx : fx * W, cy = anchor ? anchor.cy : fy * D;
      const r = placeFree(fk, cx / W, cy / D, len, dep, true);
      return r ? piece(fk, (r[0] + r[2]) / 2, (r[1] + r[3]) / 2, r[2] - r[0], r[3] - r[1], null, false) : null;
    }
    // too big for the room: a smaller one, or none
    if (fk === "bed2" && Math.min(W, D) < 2.6) [len, dep] = [1.4, 2.0];
    if (fk === "sofa" && W < 3) len = Math.max(1.6, W - 0.9);
    if (fk === "counter") len = Math.min(len, Math.max(W, D) - 1.0);
    if (fk === "island" && (Math.min(W, D) < 3.4 || area < 12)) return null;
    if (fk === "table" && area < 8) [len, dep] = [1.2, 0.8];
    if (len < 0.3) return null;
    if (WALLF.has(fk) || MOUNT[fk]) {
      const p = placeWall(fk, fx, fy, len, MOUNT[fk] ? 0.04 : dep);
      if (!p) return null;
      const r = p.r;
      return piece(fk, (r[0] + r[2]) / 2, (r[1] + r[3]) / 2, r[2] - r[0], r[3] - r[1], p.side, false);
    }
    const r = placeFree(fk, fx, fy, len, dep, false);
    return r ? piece(fk, (r[0] + r[2]) / 2, (r[1] + r[3]) / 2, r[2] - r[0], r[3] - r[1], fk === "island" || ROUND.has(fk) ? null : "n", false) : null;
  };
  const placedN = furn.filter((f) => f.k !== "rug" && f.k !== "plant").length;
  if (room.rtype !== "garage" || placedN === 0)
    for (const [fk, fx, fy] of setOf(room)) {
      const role = ROLE(fk);
      if (fk === "nightstand" || fk === "wardrobe") {
        if (furn.filter((f) => f.k === fk).length >= setOf(room).filter((e) => e[0] === fk).length) continue;
      } else if (roles.has(role)) continue;
      if (fk === "nightstand") {
        // beside the bed's head
        const bed = furn.find((f) => ROLE(f.k) === "bed");
        if (bed && bed.wall) {
          const n = furn.filter((f) => f.k === "nightstand").length;
          const s = bed.wall, along = s === "n" || s === "s";
          const [p0, p1] = along ? [bed.x0, bed.x1] : [bed.y0, bed.y1];
          const tries = n ? [p1 + 0.25, p0 - 0.25] : [p0 - 0.25, p1 + 0.25];
          let done = false;
          for (const c of tries) {
            const r = lyingOn(s, c, 0.45, 0.4);
            if (free(r, 0.5, false)) {
              piece("nightstand", (r[0] + r[2]) / 2, (r[1] + r[3]) / 2, r[2] - r[0], r[3] - r[1], s, false);
              done = true;
              break;
            }
          }
          if (done) continue;
        }
        continue;
      }
      const f = fill(fk, fx, fy);
      if (f) roles.add(role);
    }
  // chairs at a table, and one at a desk
  for (const t of furn.filter((f) => ROLE(f.k) === "table" || f.k === "island")) {
    const isl = t.k === "island";
    if (furn.some((c) => ROLE(c.k) === "chair" && Math.abs(c.cx - t.cx) < (t.x1 - t.x0) / 2 + 0.8 && Math.abs(c.cy - t.cy) < (t.y1 - t.y0) / 2 + 0.8)) continue;
    if (isl && room.rtype !== "kitchen") continue;
    const along = t.x1 - t.x0 >= t.y1 - t.y0, L = along ? t.x1 - t.x0 : t.y1 - t.y0;
    const n = Math.max(1, Math.min(3, Math.floor(L / 0.62)));
    const cw = isl ? 0.4 : 0.48, cd = isl ? 0.4 : 0.5;
    for (const sideSign of isl ? [1] : [-1, 1])
      for (let i = 0; i < n; i++) {
        const u = (along ? t.x0 : t.y0) + (L * (i + 0.5)) / n;
        const out = sideSign < 0 ? (along ? t.y0 - cd / 2 + 0.1 : t.x0 - cd / 2 + 0.1) : along ? t.y1 + cd / 2 - 0.1 : t.x1 + cd / 2 - 0.1;
        const cx = along ? u : out, cy = along ? out : u;
        const r = [cx - cw / 2, cy - cd / 2, cx + cw / 2, cy + cd / 2];
        const tmp = furn.indexOf(t);
        furn.splice(tmp, 1);
        const ok = free(r, 0.88, false);
        furn.splice(tmp, 0, t);
        if (ok) piece(isl ? "stool" : "chair", cx, cy, cw, cd, along ? (sideSign < 0 ? "n" : "s") : sideSign < 0 ? "w" : "e", false);
      }
  }
  for (const d of furn.filter((f) => ROLE(f.k) === "desk" && f.wall)) {
    if (furn.some((c) => ROLE(c.k) === "chair" && Math.abs(c.cx - d.cx) < 1 && Math.abs(c.cy - d.cy) < 1)) continue;
    const s = d.wall, cw = 0.5;
    const cx = s === "n" || s === "s" ? d.cx : s === "w" ? d.x1 + 0.12 : d.x0 - 0.12, cy = s === "w" || s === "e" ? d.cy : s === "n" ? d.y1 + 0.12 : d.y0 - 0.12;
    const r = [cx - cw / 2, cy - cw / 2, cx + cw / 2, cy + cw / 2];
    const tmp = furn.indexOf(d);
    furn.splice(tmp, 1);
    const ok = free(r, 0.9, false);
    furn.splice(tmp, 0, d);
    if (ok) piece(room.rtype === "office" ? "ochair" : "chair", cx, cy, cw, cw, s === "n" ? "s" : s === "s" ? "n" : s === "w" ? "e" : "w", false);
  }
  const byK = (fk) => furn.filter((f) => f.k === fk);
  const findSurf = (x, y, pad = 0.08) => furn.find((f) => SURF.includes(f.k) || KITCHEN.has(f.k) || ["table", "coffee", "tround", "island", "sidet", "nightstand"].includes(f.k) ? x > f.x0 - pad && x < f.x1 + pad && y > f.y0 - pad && y < f.y1 + pad && !MOUNT[f.k] : false);

  /* ---- what hangs on the back walls: openings, TV, tall furniture, cabinets (to keep the walls tidy) */
  const spans = { n: [], w: [] };
  const span = (side, a0, a1, z0, z1, tag) => isBack(side) && spans[side].push({ a0, a1, z0, z1, tag });
  for (const o of ops) span(o.side, o.a0 - 0.08, o.a1 + 0.08, o.z0 - 0.1, o.z1 + 0.25, o.kind);
  for (const f of furn) if (f.wall && isBack(f.wall)) span(f.wall, f.wall === "n" ? f.x0 : f.y0, f.wall === "n" ? f.x1 : f.y1, MOUNT[f.k] ? MOUNT[f.k][0] : 0, MOUNT[f.k] ? MOUNT[f.k][1] : f.h, f.k);
  const freeOn = (side, z0, z1, min = 0.3) => {
    const L = side === "n" ? W : D;
    const res = spans[side].filter((s) => s.z0 < z1 && s.z1 > z0).sort((p, q) => p.a0 - q.a0);
    const segs = [];
    let a = 0.15;
    for (const r of res) {
      if (r.a0 > a) segs.push([a, Math.min(r.a0, L - 0.15)]);
      a = Math.max(a, r.a1);
    }
    if (a < L - 0.15) segs.push([a, L - 0.15]);
    return segs.filter((g) => g[1] - g[0] >= min);
  };

  /* ---- media: the TV (placed, else over the TV bench, else the biggest free stretch) and the speakers */
  const tvs = [], spk = [];
  const tvIds = mlist.filter((id) => tvLike(ctx, id));
  const tvItems = items.filter((i) => i.type === "tv");
  const seenTv = new Set();
  const inchOf = (id) => {
    const dev = ctx.hass?.devices?.[ctx.hass?.entities?.[id]?.device_id];
    const m = /(?:^|[^\d])(\d{2})(?:["”]|\s?(?:in|tommer)|[A-Z]{2,}\d)/.exec(`${dev?.model || ""} ${dev?.name || ""}`) || /(?:QE|UE|OLED|KD|XR|TX)(\d{2})/i.exec(`${dev?.model || ""}`);
    const n = m ? +m[1] : 0;
    return n >= 19 && n <= 98 ? n : 0;
  };
  const addTv = (ent, side, a, wdt, zc, it) => {
    const L = side === "n" ? W : D;
    wdt = clamp(wdt, 0.5, L - 0.3);
    const ht = wdt * 0.5625;
    const a0 = clamp(a - wdt / 2, 0.1, L - 0.1 - wdt);
    const t = { ent, side, a0, a1: a0 + wdt, z0: zc - ht / 2, z1: zc + ht / 2, item: it?.id || "" };
    tvs.push(t);
    span(side, t.a0 - 0.1, t.a1 + 0.1, t.z0 - 0.1, t.z1 + 0.1, "tv");
    return t;
  };
  for (const it of tvItems) {
    const ent = it.ent && ctx.hass.states[it.ent] ? canon[it.ent] || it.ent : "";
    if (ent && seenTv.has(ent)) continue;
    const [x, y] = T.to(it.x, it.y);
    const [side, dist] = nearSide(x, y, W, D);
    if (dist > 0.6) continue;
    if (ent) seenTv.add(ent);
    const bench = furn.find((f) => (f.k === "tvbench" || f.k === "sideboard" || f.k === "dresser") && f.wall === side && Math.abs((side === "n" || side === "s" ? f.cx - x : f.cy - y)) < 0.8);
    const wdt = it.w ? it.w / PXM : inchOf(ent) ? inchOf(ent) * 0.0221 : 1.2;
    const t = addTv(ent, side, side === "n" || side === "s" ? x : y, wdt, bench ? bench.h + 0.25 + (wdt * 0.5625) / 2 : 1.35, it);
    t.bench = bench || null;
  }
  for (const id of tvIds) {
    if (seenTv.has(id) || !isScreen(ctx, id)) continue;
    seenTv.add(id);
    const bench = byK("tvbench").find((f) => f.wall) || byK("sideboard").find((f) => f.wall && isBack(f.wall));
    const wdt = inchOf(id) ? inchOf(id) * 0.0221 : 1.2;
    if (bench) {
      const side = bench.wall, a = side === "n" || side === "s" ? bench.cx : bench.cy;
      addTv(id, side, a, Math.min(wdt, (side === "n" || side === "s" ? bench.x1 - bench.x0 : bench.y1 - bench.y0) + 0.3), bench.h + 0.25 + (wdt * 0.5625) / 2).bench = bench;
    } else {
      const g = [...freeOn("n", 0.9, 1.9, wdt + 0.2).map((x) => ["n", x]), ...freeOn("w", 0.9, 1.9, wdt + 0.2).map((x) => ["w", x])].sort((p, q) => q[1][1] - q[1][0] - (p[1][1] - p[1][0]))[0];
      if (g) addTv(id, g[0], (g[1][0] + g[1][1]) / 2, wdt, 1.4);
    }
  }
  // boxes that feed a screen (Apple TV, Chromecast …) sit on its bench
  const boxes = tvIds.filter((id) => !isScreen(ctx, id) && !seenTv.has(id));
  const surfTop = (f) => (f.k === "counter" || KITCHEN.has(f.k) ? 0.92 : f.h);
  const onSurf = (f, u, v = 0.5) => {
    const x = f.x0 + (f.x1 - f.x0) * (f.back === "w" || f.back === "e" ? v : u), y = f.y0 + (f.y1 - f.y0) * (f.back === "w" || f.back === "e" ? u : v);
    return [x, y, surfTop(f)];
  };
  boxes.slice(0, 2).forEach((id, i) => {
    const t = tvs[0], bench = t?.bench;
    if (!bench) return;
    spk.push({ ent: id, kind: "box", ...xyz(onSurf(bench, i ? 0.18 : 0.82, 0.55)) });
  });
  function xyz(p) {
    return { x: p[0], y: p[1], z: p[2] };
  }
  const barLike = (id) => /\b(arc|beam|ray|bar|playbar|playbase|soundbar|sound bar)\b/i.test(`${ctx.hass?.devices?.[ctx.hass?.entities?.[id]?.device_id]?.model || ""} ${ctx.hass.states[id]?.attributes?.friendly_name || ""}`);
  const ampLike = (id) => /\b(amp|port|connect|receiver|avr)\b/i.test(`${ctx.hass?.devices?.[ctx.hass?.entities?.[id]?.device_id]?.model || ""}`);
  const tabletLike = (id) => /tab|ipad|tablet|fire hd|echo show|nest hub/i.test(`${id} ${ctx.hass?.devices?.[ctx.hass?.entities?.[id]?.device_id]?.model || ""} ${ctx.hass.states[id]?.attributes?.friendly_name || ""}`);
  const placedSpk = new Set();
  for (const it of items.filter((i) => i.type === "speaker")) {
    const ent = it.ent && ctx.hass.states[it.ent] ? canon[it.ent] || it.ent : "";
    if (ent) placedSpk.add(ent);
    const [x, y] = T.to(it.x, it.y);
    if (it.w && it.w > (it.h || it.w) * 2.5) {
      // a soundbar: under the TV when it is near one, else on the surface under it
      const t = tvs.find((q) => Math.hypot((q.side === "n" ? (q.a0 + q.a1) / 2 : 0.1) - x, (q.side === "w" ? (q.a0 + q.a1) / 2 : 0.1) - y) < 1.4) || null;
      spk.push({ ent, kind: "bar", tv: t, x, y, len: it.w / PXM, z: findSurf(x, y) ? surfTop(findSurf(x, y)) : 0 });
      continue;
    }
    const f = findSurf(x, y);
    if (f) spk.push({ ent, kind: "box", x, y, z: surfTop(f) });
    else {
      const [x2, y2] = inR(x, y, 0.14);
      spk.push({ ent, kind: "floor", x: x2, y: y2, z: 0 });
    }
  }
  for (const id of mlist) {
    if (tvIds.includes(id) || placedSpk.has(id)) continue;
    if (tabletLike(id)) {
      const g = freeOn("w", 1.2, 1.6, 0.4)[0] || freeOn("n", 1.2, 1.6, 0.4)[0];
      if (g) {
        const side = freeOn("w", 1.2, 1.6, 0.4)[0] ? "w" : "n";
        spk.push({ ent: id, kind: "tablet", side, a: g[1] - 0.3, z: 1.4 });
        span(side, g[1] - 0.5, g[1] - 0.1, 1.2, 1.6, "tab");
      }
      continue;
    }
    const t = tvs[0];
    if (t && t.bench && barLike(id) && !spk.some((s) => s.kind === "bar")) {
      spk.push({ ent: id, kind: "bar", tv: t, len: Math.min(1.1, t.a1 - t.a0), z: t.bench.h });
      continue;
    }
    const host = ampLike(id) ? furn.find((f) => f.k === "counter" || f.k === "shelf" || f.k === "tvbench" || f.k === "sideboard") : furn.find((f) => ["shelf", "sideboard", "tvbench", "dresser", "nightstand", "desk", "counter"].includes(f.k) && f.wall);
    if (host) spk.push({ ent: id, kind: ampLike(id) ? "amp" : "box", ...xyz(onSurf(host, 0.85, 0.45)) });
    else spk.push({ ent: id, kind: "floor", x: W - 0.25, y: 0.25, z: 0 });
  }

  /* ---- appliances: in the counter (front or top), tall units, or standing by a wall */
  const recs = applList.slice();
  const apps = [];
  const recFor = (it) => {
    let i = recs.findIndex((a) => (it.appl && a.id === it.appl) || (it.ent && (a.entity === it.ent || (a.controls || []).includes(it.ent))));
    if (i < 0) i = recs.findIndex((a) => a.kind === it.type || (it.type === "dish" && a.kind === "dishwasher"));
    return i >= 0 ? recs.splice(i, 1)[0] : null;
  };
  const kitchenHost = (x, y) => furn.find((f) => KITCHEN.has(f.k) && x > f.x0 - 0.4 && x < f.x1 + 0.4 && y > f.y0 - 0.4 && y < f.y1 + 0.4);
  const along = (f) => (f.back === "w" || f.back === "e" || (!f.back && f.y1 - f.y0 > f.x1 - f.x0) ? "y" : "x");
  const addApp = (kind, x, y, it, rec) => {
    const a = { kind, rec, ent: rec?.entity || it?.ent || "", id: rec?.id || "", name: rec?.name || it?.name || "" };
    const host = ["dish", "oven", "hob", "coffee", "vent"].includes(kind) ? kitchenHost(x, y) || (it ? null : furn.find((f) => KITCHEN.has(f.k) && f.k !== "island")) : null;
    if (host) {
      const ax = along(host);
      const L0 = ax === "x" ? host.x0 : host.y0, L1 = ax === "x" ? host.x1 : host.y1;
      let u = clamp(ax === "x" ? x : y, L0 + 0.32, L1 - 0.32);
      if (!it) {
        const taken = apps.filter((p) => p.host === host).map((p) => p.u);
        const cands = [];
        for (let c = L0 + 0.32; c <= L1 - 0.32; c += 0.62) cands.push(c);
        u = cands.find((c) => !taken.some((q) => Math.abs(q - c) < 0.55)) ?? u;
      }
      Object.assign(a, { mode: kind === "hob" ? "top" : kind === "coffee" ? "on" : kind === "vent" ? "hood" : "front", host, ax, u });
      if (kind === "vent") {
        const hob = apps.find((p) => p.kind === "hob" && p.host === host);
        if (hob) a.u = hob.u;
      }
      apps.push(a);
      return a;
    }
    if (kind === "vent") return null;
    // standing: by the nearest wall, its back to the wall
    const [side] = nearSide(x, y, W, D);
    const tall = kind === "fridge" || kind === "freezer";
    const w = kind === "vacuum" ? 0.36 : kind === "mower" ? 0.6 : 0.6, d = kind === "vacuum" ? 0.3 : kind === "mower" ? 0.75 : tall ? 0.66 : 0.62;
    let cx = clamp(x, w / 2 + 0.02, W - w / 2 - 0.02), cy = clamp(y, w / 2 + 0.02, D - w / 2 - 0.02);
    if (side === "n") cy = 0.02 + d / 2;
    if (side === "s") cy = D - 0.02 - d / 2;
    if (side === "w") cx = 0.02 + d / 2;
    if (side === "e") cx = W - 0.02 - d / 2;
    const ns = side === "n" || side === "s";
    // not on top of another standing appliance
    for (const p of apps) if (p.box && p.side === side && Math.abs(ns ? p.box[0] + 0.3 - cx : p.box[1] + 0.3 - cy) < 0.6) ns ? (cx = p.box[2] + w / 2 + 0.02) : (cy = p.box[3] + w / 2 + 0.02);
    const bx = ns ? [cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2] : [cx - d / 2, cy - w / 2, cx + d / 2, cy + w / 2];
    Object.assign(a, { mode: "stand", side, box: [...bx, 0, kind === "vacuum" ? 0.42 : kind === "mower" ? 0.3 : tall ? 2.0 : 0.86] });
    if (isBack(side) && tall) span(side, ns ? bx[0] : bx[1], ns ? bx[2] : bx[3], 0, 2.0, kind);
    apps.push(a);
    return a;
  };
  for (const it of items.filter((i) => APK.has(i.type) && i.type !== "mower")) {
    const [x, y] = T.to(it.x, it.y);
    addApp(it.type, x, y, it, recFor(it));
  }
  for (const rec of recs) {
    const kind = rec.kind === "dishwasher" ? "dish" : rec.kind;
    if (!APK.has(kind) || kind === "mower") continue;
    const x = kind === "vacuum" ? W * 0.75 : W * 0.5, y = kind === "vacuum" ? 0.3 : 0.3;
    addApp(kind, x, y, null, rec);
  }
  // a kitchen counter on a back wall gets wall cabinets (not over windows or a TV)
  const cabs = [];
  for (const f of furn.filter((q) => (q.k === "counter" || q.k === "base" || q.k === "sinkc" || q.k === "hobc" || q.k === "dishc") && q.wall && isBack(q.wall) && ["kitchen", "utility"].includes(room.rtype))) {
    const side = f.wall, a0 = side === "n" ? f.x0 : f.y0, a1 = side === "n" ? f.x1 : f.y1;
    const res = spans[side].filter((s) => s.z1 > 1.45 && s.z0 < 2.15 && s.tag !== f.k && s.a1 > a0 && s.a0 < a1).sort((p, q) => p.a0 - q.a0);
    let a = a0;
    for (const r of [...res, { a0: a1, a1: a1 }]) {
      if (r.a0 - a >= 0.55) cabs.push({ side, a0: a, a1: Math.min(r.a0, a1), hood: apps.find((p) => p.kind === "vent" && p.host === f) || null });
      a = Math.max(a, r.a1);
    }
    span(side, a0, a1, 0.9, 1.45, "splash");
  }
  for (const c of cabs) span(c.side, c.a0, c.a1, 1.45, 2.15, "cab");

  /* ---- lamps: Placér i billedet, Husbyggeren's place, else by kind */
  const litems = typeof House.roomLightItems === "function" && pts ? House.roomLightItems(ctx, room.id) : [];
  const lamps = lights.map((l, i) => {
    const it = litems.find((x) => (l.ent && x.ent === l.ent) || "i-" + x.id === l.id);
    const lk = kindOfLight(ctx, { ...l, lk: l.lk || it?.lk || "" });
    const L = { i, id: l.id, ent: l.ent, name: l.name, lk, k: lk === "rgb" ? "bulb" : lk === "garden" ? "floor" : lk, noent: !!l.noent };
    const pos = cfg.pos?.[l.id];
    let px = null, py = null;
    if (pos && typeof pos === "object" && !Array.isArray(pos) && Number.isFinite(pos.x) && Number.isFinite(pos.y)) [px, py] = [b[0] + pos.x * (b[2] - b[0]), b[1] + pos.y * (b[3] - b[1])];
    else if (it) [px, py] = [it.x, it.y];
    if (px != null) {
      const [x, y] = T.to(px, py);
      [L.x, L.y] = inR(x, y, 0.12);
      L.fixed = true;
      if (it && (it.lk === "strip" || lk === "strip") && it.w) {
        const r = ((it.rot || 0) * Math.PI) / 180, v = T.vec(Math.cos(r), Math.sin(r));
        L.len = it.w / PXM;
        L.dirX = Math.abs(v[0]) >= Math.abs(v[1]);
      }
    }
    return L;
  });
  const tbl = byK("table")[0] || byK("tround")[0], isl = byK("island")[0], cof = byK("coffee")[0];
  const groupOf = (ent) => Object.entries(ctx.hass?.states || {}).find(([id, s]) => id.startsWith("light.") && Array.isArray(s.attributes?.entity_id) && s.attributes.entity_id.includes(ent) && String(s.attributes.friendly_name || "").toLowerCase() !== String(room.name || "").toLowerCase());
  const pend = new Map(), spotsL = [], ceilL = [];
  for (const L of lamps) {
    if (L.x != null) continue;
    if (L.k === "pendant") {
      const g = L.ent ? groupOf(L.ent) : null, gn = `${g ? g[1].attributes.friendly_name : ""} ${L.name}`.toLowerCase();
      const t = /ø\b|ø$|island|øen/.test(gn) && isl ? isl : /spise|bord|table|dining/.test(gn) && tbl ? tbl : room.rtype === "kitchen" ? tbl || isl : cof || tbl || null;
      const key = t ? furn.indexOf(t) : "c";
      if (!pend.has(key)) pend.set(key, { t, list: [] });
      pend.get(key).list.push(L);
    } else if (L.k === "spot") spotsL.push(L);
    else if (L.k === "ceiling") ceilL.push(L);
  }
  for (const { t, list } of pend.values()) {
    const n = list.length;
    list.sort((p, q) => String(p.name).localeCompare(String(q.name), "da"));
    list.forEach((L, j) => {
      if (!t) {
        L.x = W / 2 + (j - (n - 1) / 2) * 0.8;
        L.y = D / 2;
        return;
      }
      const ax = t.x1 - t.x0 >= t.y1 - t.y0, Lt = ax ? t.x1 - t.x0 : t.y1 - t.y0, step = Math.min(0.7, Lt / (n + 0.4));
      L.x = ax ? t.cx + (j - (n - 1) / 2) * step : t.cx;
      L.y = ax ? t.cy : t.cy + (j - (n - 1) / 2) * step;
      L.zb = t.h + 0.85;
    });
  }
  // a pendant hangs over the table under it
  for (const L of lamps) if (L.k === "pendant" && L.zb == null) {
    const t = furn.find((f) => ["table", "tround", "island", "coffee", "desk"].includes(f.k) && L.x > f.x0 - 0.1 && L.x < f.x1 + 0.1 && L.y > f.y0 - 0.1 && L.y < f.y1 + 0.1);
    L.zb = t ? Math.max(1.55, t.h + 0.85) : 1.95;
  }
  ceilL.forEach((L, j) => {
    const n = ceilL.length;
    L.x = (W * (j + 1)) / (n + 1);
    L.y = D / 2;
  });
  const ctrs = furn.filter((f) => f.k === "counter" && f.wall);
  spotsL.forEach((L, j) => {
    const n = spotsL.length, c = ctrs[0];
    if (c) {
      const ax = along(c);
      L.x = ax === "x" ? c.x0 + ((c.x1 - c.x0) * (j + 0.5)) / n : c.wall === "w" ? c.x1 + 0.3 : c.x0 - 0.3;
      L.y = ax === "y" ? c.y0 + ((c.y1 - c.y0) * (j + 0.5)) / n : c.wall === "n" ? c.y1 + 0.3 : c.y0 - 0.3;
    } else {
      const cols = Math.ceil(Math.sqrt(n)), r = Math.floor(j / cols), cc = j % cols;
      L.x = (W * (cc + 1)) / (cols + 1);
      L.y = (D * (r + 1)) / (Math.ceil(n / cols) + 1);
    }
  });
  const blocked = (x, y, r = 0.25) => furn.some((f) => f.k !== "rug" && !MOUNT[f.k] && x > f.x0 - r && x < f.x1 + r && y > f.y0 - r && y < f.y1 + r) || keep.some((z) => !z.win && x > z.r[0] && x < z.r[2] && y > z.r[1] && y < z.r[3]);
  const seat = furn.find((f) => ROLE(f.k) === "sofa") || furn.find((f) => f.k === "arm") || furn.find((f) => ROLE(f.k) === "bed") || furn.find((f) => ROLE(f.k) === "desk");
  const spotsFloor = () => {
    const out = [];
    if (seat) for (const [x, y] of [[seat.x0 - 0.25, seat.y0 + 0.2], [seat.x1 + 0.25, seat.y0 + 0.2], [seat.x0 + 0.2, seat.y0 - 0.25], [seat.x1 - 0.2, seat.y1 + 0.25], [seat.x0 - 0.25, seat.y1 - 0.2], [seat.x1 + 0.25, seat.y1 - 0.2]]) out.push([x, y]);
    out.push([0.3, 0.3], [W - 0.3, 0.3], [0.3, D - 0.3], [W - 0.3, D - 0.3]);
    return out.filter(([x, y]) => x > 0.15 && y > 0.15 && x < W - 0.15 && y < D - 0.15 && !blocked(x, y, 0.12));
  };
  const usedFloor = [];
  for (const L of lamps.filter((q) => q.x == null && q.k === "floor")) {
    const c = spotsFloor().find(([x, y]) => !usedFloor.some((u) => Math.hypot(u[0] - x, u[1] - y) < 0.6)) || [0.35, D - 0.35];
    usedFloor.push(c);
    [L.x, L.y] = c;
  }
  const tops = SURF.map((k2) => furn.filter((f) => f.k === k2 && f.h >= 0.4 && f.h <= 1.0)).flat();
  const usedTop = new Map();
  for (const L of lamps.filter((q) => q.x == null && (q.k === "table" || q.k === "bulb"))) {
    const t = tops.find((f) => (usedTop.get(f) || 0) < (f.x1 - f.x0 > 1.2 || f.y1 - f.y0 > 1.2 ? 2 : 1));
    if (t) {
      const n = usedTop.get(t) || 0;
      usedTop.set(t, n + 1);
      const [x, y] = onSurf(t, n ? 0.82 : 0.18, 0.55);
      [L.x, L.y, L.z0] = [x, y, surfTop(t)];
    } else {
      const c = spotsFloor().find(([x, y]) => !usedFloor.some((u) => Math.hypot(u[0] - x, u[1] - y) < 0.6)) || [W - 0.35, D - 0.35];
      usedFloor.push(c);
      [L.x, L.y] = c;
      L.side = true; // on its own small side table
    }
  }
  // wall lamps: the back wall without windows (over a bed's head when there is one)
  const bedW = furn.find((f) => ROLE(f.k) === "bed" && f.wall && isBack(f.wall));
  let wj = 0;
  for (const L of lamps.filter((q) => q.x == null && q.k === "wall")) {
    const side = bedW ? bedW.wall : freeOn("w", 1.4, 1.8, 0.5).length >= freeOn("n", 1.4, 1.8, 0.5).length ? "w" : "n";
    const g = bedW ? [side === "n" ? bedW.x0 : bedW.y0, side === "n" ? bedW.x1 : bedW.y1] : freeOn(side, 1.4, 1.8, 0.4).sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0] || [0.4, 1.2];
    L.wall = side;
    L.a = clamp(bedW ? (wj % 2 ? g[1] - 0.15 : g[0] + 0.15) : (g[0] + g[1]) / 2 + (wj - 0) * 0.7, 0.2, (side === "n" ? W : D) - 0.2);
    L.za = bedW ? 1.15 : 1.65;
    span(side, L.a - 0.15, L.a + 0.15, L.za - 0.2, L.za + 0.2, "lamp");
    wj++;
  }
  for (const L of lamps.filter((q) => q.x == null && q.k === "garland")) {
    const w = ops.find((o) => o.kind === "window" && isBack(o.side)) || ops.find((o) => isBack(o.side));
    if (w) Object.assign(L, { wall: w.side, a0: w.a0, a1: w.a1, za: w.z1 + 0.04 });
    else Object.assign(L, { wall: "n", a0: W * 0.25, a1: W * 0.75, za: 2.2 });
  }
  for (const L of lamps.filter((q) => q.x == null && q.k === "ind")) Object.assign(L, { wall: "n", a: Math.min(W - 0.3, 0.45), za: HW - 0.15 });
  // strips: behind the TV, under the wall cabinets, else along the top of a back wall
  for (const L of lamps.filter((q) => q.k === "strip")) {
    const nearTv = tvs.find((t) => isBack(t.side) && (L.x == null || Math.hypot((t.side === "n" ? (t.a0 + t.a1) / 2 : 0.05) - L.x, (t.side === "w" ? (t.a0 + t.a1) / 2 : 0.05) - L.y) < 1.2));
    if (nearTv && !tvs.some((t) => t.strip)) {
      nearTv.strip = L.id;
      Object.assign(L, { wall: nearTv.side, tv: nearTv, a0: nearTv.a0 - 0.06, a1: nearTv.a1 + 0.06, za: (nearTv.z0 + nearTv.z1) / 2 });
      continue;
    }
    if (L.x != null) {
      const [side, dist] = nearSide(L.x, L.y, W, D);
      if (dist < 0.5 && isBack(side)) {
        const a = side === "n" ? L.x : L.y, len = clamp(L.len || 1.2, 0.4, (side === "n" ? W : D) - 0.2);
        Object.assign(L, { wall: side, a0: clamp(a - len / 2, 0.1, (side === "n" ? W : D) - 0.1 - len), za: HW - 0.12 });
        L.a1 = L.a0 + len;
        continue;
      }
      L.floorStrip = true; // a strip on the floor plane (under a bed, along a shelf)
      continue;
    }
    const cab = cabs[0];
    if (cab) Object.assign(L, { wall: cab.side, a0: cab.a0 + 0.05, a1: cab.a1 - 0.05, za: 1.43 });
    else {
      const side = W >= D ? "n" : "w", Lw = side === "n" ? W : D;
      Object.assign(L, { wall: side, a0: 0.25, a1: Lw - 0.25, za: HW - 0.12 });
    }
  }
  for (const L of lamps) if (L.x == null && !L.wall) [L.x, L.y] = [W / 2, D / 2];
  // everything hangs and stands inside the room
  for (const L of lamps) if (L.x != null) [L.x, L.y] = inR(L.x, L.y, 0.12);
  // a placed wall lamp is on its wall
  for (const L of lamps.filter((q) => q.k === "wall" && q.x != null && !q.wall)) {
    const [side] = nearSide(L.x, L.y, W, D);
    if (isBack(side)) Object.assign(L, { wall: side, a: side === "n" ? L.x : L.y, za: 1.65 });
  }
  for (const L of lamps.filter((q) => (q.k === "table" || q.k === "bulb") && q.x != null && q.z0 == null && !q.side)) {
    const f = findSurf(L.x, L.y, 0.12);
    if (f && !["sofa", "arm", "bed1", "bed2", "crib", "bunk"].includes(f.k)) L.z0 = surfTop(f);
    else {
      const sill = ops.find((o) => o.kind === "window" && ((o.side === "w" && L.x < 0.3 && L.y > o.a0 && L.y < o.a1) || (o.side === "n" && L.y < 0.3 && L.x > o.a0 && L.x < o.a1)));
      if (sill) L.z0 = sill.z0;
      else L.side = true;
    }
  }

  /* ---- sensors, smoke alarms and cameras */
  const devs = [];
  const sfx = roomSafety(ctx, room);
  const usedDev = new Set();
  for (const it of items.filter((i) => ["smoke", "motion", "camera", "leak"].includes(i.type))) {
    const [x, y] = inR(...T.to(it.x, it.y), 0.1);
    devs.push({ kind: it.type, ent: it.ent || "", x, y, name: it.name || "" });
    if (it.ent) usedDev.add(it.ent);
  }
  // door and window sensors without a drawn opening: on the first opening of that kind without a sensor
  for (const s of sfx.filter((q) => ["door", "window", "opening", "garage_door"].includes(q.kind) && !usedEnt.has(q.id))) {
    const o = ops.find((p) => !p.ent && (s.kind === "window" ? p.kind === "window" : s.kind === "door" ? p.kind === "door" : true) && isBack(p.side)) || ops.find((p) => !p.ent && (s.kind === "window" ? p.kind === "window" : p.kind !== "window"));
    if (o) {
      o.ent = s.id;
      usedEnt.add(s.id);
    }
  }
  let ci = 0;
  for (const s of sfx) {
    if (usedDev.has(s.id) || usedEnt.has(s.id)) continue;
    if (["motion", "occupancy", "presence"].includes(s.kind)) {
      const zone = /motionaware|bevægelsesområde|bevaegelsesomrade|motion area|zone/i.test(`${s.name} ${s.id}`);
      if (zone) devs.push({ kind: "zone", ent: s.id, name: s.name });
      else {
        const c = [[0.12, 0.12], [W - 0.12, 0.12], [0.12, D - 0.12]][ci++ % 3];
        devs.push({ kind: "motion", ent: s.id, x: c[0], y: c[1], name: s.name });
      }
    } else if (s.kind === "smoke" && !devs.some((d) => d.kind === "smoke")) devs.push({ kind: "smoke", ent: s.id, x: W / 2 + 0.6, y: D / 2 - 0.4, name: s.name });
    else if (s.kind === "camera" && !devs.some((d) => d.kind === "camera") && !/tab|ipad|phone|pixel|galaxy|tablet|doorbell/i.test(`${s.id} ${s.name}`)) devs.push({ kind: "camera", ent: s.id, x: 0.1, y: 0.1, name: s.name });
  }
  // the air sensor stands on a surface
  if (hasAir) {
    const f = furn.find((q) => ["tvbench", "sideboard", "desk", "shelf", "dresser", "nightstand"].includes(q.k) && q.h < 1.2) || null;
    const p = f ? onSurf(f, 0.9, 0.5) : [0.3, D - 0.3, 0];
    devs.push({ kind: "air", x: p[0], y: p[1], z: p[2] });
  }

  /* ---- pictures on a free stretch of the back walls (not kitchens, baths, utility) */
  const pics = [];
  if (!["kitchen", "bath", "smallbath", "toilet", "utility", "garage"].includes(room.rtype)) {
    const cand = [...freeOn("n", 1.3, 1.95, 0.85).map((g) => ["n", g]), ...freeOn("w", 1.3, 1.95, 0.85).map((g) => ["w", g])].sort((p, q) => q[1][1] - q[1][0] - (p[1][1] - p[1][0]));
    for (const [side, g] of cand.slice(0, room.rtype === "kid" ? 2 : 1)) {
      const a = (g[0] + g[1]) / 2, wdt = Math.min(0.78, g[1] - g[0] - 0.2);
      pics.push({ side, a, wdt, seed: hashS(room.id + side) });
      span(side, a - wdt / 2, a + wdt / 2, 1.3, 1.95, "pic");
    }
  }
  // curtains for the room's covers (the windows on the back walls, widest first)
  const wins = ops.filter((o) => o.kind === "window" && isBack(o.side)).sort((p, q) => q.a1 - q.a0 - (p.a1 - p.a0));
  coverIds.forEach((id, i) => {
    const w = wins[i % Math.max(1, wins.length)];
    if (w) (w.covers = w.covers || []).push(id);
  });

  return { k, b, W, D, T, ops, furn, lamps, tvs, spk, apps, cabs, devs, pics, mat: matOf(room), rtype: room.rtype, kid: room.rtype === "kid" ? room.age || "child" : "", seed: hashS(room.id), canon };
}

/* ------------------------------------------------------------------ projection */
function viewOf(M, w, h, cover = false) {
  const W = M.W, D = M.D;
  const padX = cover ? 0 : 8, padT = cover ? 0 : 6, padB = cover ? 0 : 10;
  const sx = (w - 2 * padX) / ((W + D + 2 * TK) * C), sy = (h - padT - padB) / ((W + D) * 0.5 + HW + SLAB + TK);
  // cover: the room fills the box (its far corners and the slab may be cut), for prints and tiles
  const s = cover ? Math.max(8, Math.min(Math.max(sx, sy), Math.min(sx, sy) * 1.3, 140)) : Math.max(8, Math.min(sx, sy, 92));
  const tot = ((W + D) * 0.5 + HW + SLAB + TK) * s;
  const ox = w / 2 + ((D - W) * C * s) / 2, oy = padT + (h - padT - padB - tot) / 2 + (HW + TK) * s;
  const P = (x, y, z = 0) => [ox + (x - y) * C * s, oy + (x + y) * 0.5 * s - z * s];
  const mt = (a) => "matrix(" + a.map((v) => Math.round(v * 1000) / 1000).join(" ") + ")";
  return { s, ox, oy, P, w, h, mF: mt([C * s, 0.5 * s, -C * s, 0.5 * s, ox, oy]), mL: mt([-C * s, 0.5 * s, 0, -s, ox, oy]), mR: mt([C * s, 0.5 * s, 0, -s, ox, oy]) };
}
/* a box: the faces you see (x1 side, y1 front, top) */
function box(V, x0, y0, x1, y1, z0, z1, top, front, side, o = {}) {
  const P = V.P;
  return (
    pth(poly([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)]), side || dark(top, 0.3), o) +
    pth(poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)]), front || dark(top, 0.18), o) +
    pth(poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)]), top, o)
  );
}
function cyl(V, cx, cy, r, z0, z1, top, side) {
  const e0 = V.P(cx, cy, z0), e1 = V.P(cx, cy, z1), rx = 1.2247 * r * V.s, ry = 0.7071 * r * V.s;
  return pth(`M${f1(e1[0] - rx)} ${f1(e1[1])}L${f1(e0[0] - rx)} ${f1(e0[1])}A${f1(rx)} ${f1(ry)} 0 0 0 ${f1(e0[0] + rx)} ${f1(e0[1])}L${f1(e1[0] + rx)} ${f1(e1[1])}Z`, side || dark(top, 0.25)) + pth(ell(e1[0], e1[1], rx, ry), top);
}
/* a piece's own frame: u along its length, v from its front (0) to its back (dep) */
function loc(f, u0, u1, v0, v1) {
  if (f.back === "n") return [f.x0 + u0, f.y1 - v1, f.x0 + u1, f.y1 - v0];
  if (f.back === "s") return [f.x0 + u0, f.y0 + v0, f.x0 + u1, f.y0 + v1];
  if (f.back === "w") return [f.x1 - v1, f.y0 + u0, f.x1 - v0, f.y0 + u1];
  if (f.back === "e") return [f.x0 + v0, f.y0 + u0, f.x0 + v1, f.y0 + u1];
  return [f.x0 + u0, f.y1 - v1, f.x0 + u1, f.y1 - v0];
}
const dims = (f) => (f.back === "w" || f.back === "e" ? [f.y1 - f.y0, f.x1 - f.x0] : [f.x1 - f.x0, f.y1 - f.y0]);
/* parts [x0, y0, x1, y1, z0, z1, top, front?, side?] drawn back to front */
function parts(V, list) {
  return list
    .map((p) => ({ p, d: (p[0] + p[2]) / 2 + (p[1] + p[3]) / 2 }))
    .sort((a, b) => a.d - b.d || a.p[4] - b.p[4])
    .map((q) => box(V, ...q.p.slice(0, 6), q.p[6], q.p[7], q.p[8]))
    .join("");
}
const legs = (f, z, col, t = 0.05) => {
  const i = 0.05;
  return [[f.x0 + i, f.y0 + i], [f.x1 - i - t, f.y0 + i], [f.x0 + i, f.y1 - i - t], [f.x1 - i - t, f.y1 - i - t]].map((q) => [q[0], q[1], q[0] + t, q[1] + t, 0, z, col]);
};
/* the visible front of a wall piece: [x0, y0, x1, y1] of the face plane and whether it is the x-face; null = it faces away */
function front(f, u0, u1) {
  if (f.back === "n" || (!f.back && f.x1 - f.x0 >= f.y1 - f.y0)) return { x: false, y: f.y1, a0: u0, a1: u1 };
  if (f.back === "w" || (!f.back && f.y1 - f.y0 > f.x1 - f.x0)) return { x: true, x1: f.x1, a0: u0, a1: u1 };
  return null;
}
function faceQuad(V, fr, a0, a1, z0, z1, eps = 0.004) {
  const P = V.P;
  return fr.x ? [P(fr.x1 + eps, a0, z0), P(fr.x1 + eps, a1, z0), P(fr.x1 + eps, a1, z1), P(fr.x1 + eps, a0, z1)] : [P(a0, fr.y + eps, z0), P(a1, fr.y + eps, z0), P(a1, fr.y + eps, z1), P(a0, fr.y + eps, z1)];
}

/* ------------------------------------------------------------------ the drawing that doesn't change with the state (cached per size) */
function drawFurn(V, M, f, k) {
  const m = M.mat, P = V.P, s = V.s, [len, dep] = dims(f);
  const wood = m.wood;
  if (MOUNT[f.k]) return "";
  if (f.k === "sofa" || f.k === "arm" || f.k === "corner" || f.k === "chaise") {
    const c = f.k === "arm" ? m.arm : m.sofa, ar = f.k === "arm" ? 0.14 : 0.18, bk = 0.22;
    const dp = f.k === "corner" || f.k === "chaise" ? Math.min(0.95, dep) : dep;
    const out = [[...loc(f, 0, len, 0, dep).slice(0, 4), 0.04, 0.26, dark(c, 0.12)]];
    const pcs = [[...loc(f, 0, len, dep - bk, dep), 0.26, f.h, lite(c, 0.12)], [...loc(f, 0, ar, f.k === "chaise" || f.k === "corner" ? 0 : dep - dp, dep - bk), 0.26, 0.58, lite(c, 0.06)], [...loc(f, len - ar, len, dep - dp, dep - bk), 0.26, 0.58, lite(c, 0.06)]];
    const n = f.k === "arm" ? 1 : Math.max(2, Math.round((len - 2 * ar) / 0.75)), seat = len - 2 * ar;
    for (let i = 0; i < n; i++) pcs.push([...loc(f, ar + (i * seat) / n + 0.01, ar + ((i + 1) * seat) / n - 0.01, dep - dp + 0.02, dep - bk), 0.26, 0.42, lite(c, 0.22)]);
    if (f.k === "chaise" || f.k === "corner") pcs.push([...loc(f, ar + 0.01, ar + 0.85, 0.02, dep - dp), 0.26, 0.42, lite(c, 0.18)]);
    // a cushion or two
    pcs.push([...loc(f, ar + 0.08, ar + 0.42, dep - bk - 0.14, dep - bk), 0.42, 0.64, f.k === "arm" ? lite(c, 0.35) : m.acc === c ? m.acc2 : m.acc]);
    return parts(V, out) + parts(V, pcs);
  }
  if (["table", "desk", "coffee", "standd", "vanity", "work"].includes(f.k)) {
    const z = f.h, c = M.rtype === "kid" || f.k === "standd" ? "#F4F1EC" : f.k === "work" ? "#B98B5E" : wood;
    let o = parts(V, legs(f, z - 0.04, dark(c, 0.35)).concat([[f.x0, f.y0, f.x1, f.y1, z - 0.04, z, c]]));
    if (f.k === "desk" || f.k === "standd") {
      // a screen or a lamp, books
      const [x0, y0, x1, y1] = loc(f, len * 0.35, len * 0.65, dep - 0.12, dep - 0.06);
      o += M.kid && ["baby", "toddler", "child"].includes(M.kid) ? box(V, ...loc(f, 0.15, 0.4, dep - 0.35, dep - 0.08), z, z + 0.06, m.acc) : box(V, x0, y0, x1, y1, z + 0.02, z + 0.36, "#24252C", "#1B1C22", "#2E3038");
    }
    if (f.k === "coffee") o += box(V, ...loc(f, len * 0.6, len * 0.82, dep * 0.3, dep * 0.7), z, z + 0.04, m.acc2) + cyl(V, ...(() => { const r = loc(f, len * 0.25, len * 0.25, dep * 0.5, dep * 0.5); return [r[0], r[1]]; })(), 0.06, z, z + 0.1, "#F2EEE6", "#D9D2C6");
    if (f.k === "table" && M.rtype !== "kitchen") o += cyl(V, f.cx, f.cy, 0.09, z, z + 0.08, "#F2EEE6", "#D9D2C6");
    return o;
  }
  if (f.k === "tround") return cyl(V, f.cx, f.cy, 0.05, 0, f.h - 0.04, dark(wood, 0.3)) + cyl(V, f.cx, f.cy, (f.x1 - f.x0) / 2, f.h - 0.04, f.h, wood, dark(wood, 0.2));
  if (f.k === "chair" || f.k === "stool" || f.k === "ochair") {
    const c = M.rtype === "kid" ? m.acc : f.k === "ochair" ? "#3A3D46" : M.rtype === "kitchen" ? "#2F2D35" : wood;
    if (f.k === "stool") return parts(V, legs(f, 0.72, dark(c, 0.3), 0.035).concat([[f.x0, f.y0, f.x1, f.y1, 0.72, 0.76, c]]));
    if (f.k === "ochair") return cyl(V, f.cx, f.cy, 0.22, 0, 0.06, "#2A2C33") + cyl(V, f.cx, f.cy, 0.03, 0.06, 0.45, "#555") + parts(V, [[f.x0 + 0.06, f.y0 + 0.06, f.x1 - 0.06, f.y1 - 0.06, 0.45, 0.52, c], [...loc(f, 0.08, len - 0.08, dep - 0.1, dep - 0.04), 0.52, 1.0, dark(c, 0.1)]]);
    return parts(V, legs(f, 0.44, dark(c, 0.35), 0.035).concat([[f.x0, f.y0, f.x1, f.y1, 0.44, 0.48, c], [...loc(f, 0, len, dep - 0.05, dep), 0.48, 0.88, dark(c, 0.06)]]));
  }
  if (["tvbench", "sideboard", "dresser", "nightstand", "cabinet", "toybox", "shoes", "bench", "bbench"].includes(f.k)) {
    const c = f.k === "toybox" ? m.acc : f.k === "shoes" || (M.rtype === "kid" && f.k !== "dresser") ? "#F4F1EC" : M.rtype === "kid" ? lite(m.wood, 0.25) : wood;
    const z0 = f.k === "bench" || f.k === "bbench" ? 0.36 : 0.08;
    let o = parts(V, legs(f, z0, dark(c, 0.45), 0.04)) + box(V, f.x0, f.y0, f.x1, f.y1, z0, f.h, c, dark(c, 0.12), dark(c, 0.24));
    const fr = front(f, 0, 0);
    if (fr && z0 < 0.2) {
      const n = Math.max(1, Math.round(len / 0.6)), A0 = fr.x ? f.y0 : f.x0, A1 = fr.x ? f.y1 : f.x1;
      for (let i = 1; i < n; i++) {
        const a = A0 + ((A1 - A0) * i) / n, q = faceQuad(V, fr, a, a, z0 + 0.04, f.h - 0.04);
        o += pth(seg(q[0], q[3]), "none", { s: dark(c, 0.35), w: 1 });
      }
      if (["dresser", "nightstand", "cabinet"].includes(f.k)) for (const zz of [0.38, 0.6]) if (zz < f.h - 0.06) {
        const q = faceQuad(V, fr, A0 + 0.04, A1 - 0.04, zz, zz);
        o += pth(seg(q[0], q[1]), "none", { s: dark(c, 0.3), w: 0.8 });
      }
    }
    if (f.k === "toybox") o += cyl(V, ...loc(f, len * 0.3, len * 0.3, dep * 0.5, dep * 0.5).slice(0, 2), 0.08, f.h, f.h + 0.16, m.acc2) + box(V, ...loc(f, len * 0.6, len * 0.85, dep * 0.25, dep * 0.7), f.h, f.h + 0.12, "#F2B01E");
    if (f.k === "dresser" && M.kid === "baby") o += box(V, ...loc(f, 0.06, len - 0.06, 0.06, dep - 0.04), f.h, f.h + 0.08, lite(m.acc2, 0.3)); // a changing mat
    if (f.k === "shoes") for (let i = 0; i < 3; i++) o += box(V, ...loc(f, 0.1 + i * 0.22, 0.26 + i * 0.22, 0.05, dep - 0.08), f.h, f.h + 0.06, ["#3A3D46", "#C97A5B", "#6E9A92"][i]);
    return o;
  }
  if (["shelf", "gshelf", "wardrobe", "clean", "tall", "ovenc", "fridgec", "rack"].includes(f.k)) {
    const cut = f.wall && !isBack(f.wall) && f.h > 1.0;
    const hh = cut ? 0.62 : f.h;
    const metal = f.k === "gshelf" || f.k === "rack";
    const c = metal ? "#B8BCC3" : ["tall", "ovenc", "fridgec", "clean"].includes(f.k) ? (m.front || "#F4F1EC") : M.rtype === "kid" ? "#F7F5F2" : lite(wood, 0.35);
    let o = box(V, f.x0, f.y0, f.x1, f.y1, 0, hh, c, dark(c, 0.06), dark(c, 0.16));
    const fr = front(f, 0, 0);
    if (f.k === "shelf" || f.k === "gshelf") {
      if (fr && !cut) {
        const A0 = fr.x ? f.y0 : f.x0, A1 = fr.x ? f.y1 : f.x1;
        const q = faceQuad(V, fr, A0 + 0.03, A1 - 0.03, 0.06, hh - 0.04);
        o += pth(poly(q), dark(c, 0.32));
        const n = Math.max(2, Math.round(hh / 0.36));
        const cols = M.kid ? [m.acc, m.acc2, "#F2B01E", "#3B82F6", "#E5484D"] : ["#8E7F70", "#C9B8A6", "#5E6A75", "#D9CBB8", "#A0524A"];
        let rr = M.seed + hashS(f.id);
        const rnd = () => ((rr = Math.imul(rr ^ (rr >>> 15), 2246822507) >>> 0) % 1000) / 1000;
        for (let i = 0; i < n; i++) {
          const z = 0.06 + ((hh - 0.1) * i) / n;
          const sq = faceQuad(V, fr, A0 + 0.03, A1 - 0.03, z, z + 0.02);
          o += pth(poly(sq), c);
          for (let a = A0 + 0.06; a < A1 - 0.08;) {
            const bw = 0.03 + rnd() * 0.05, bh = 0.16 + rnd() * ((hh - 0.1) / n - 0.22);
            if (rnd() < 0.2) {
              a += 0.1;
              continue;
            }
            o += pth(poly(faceQuad(V, fr, a, a + bw, z + 0.02, z + 0.02 + Math.max(0.08, bh), 0.006)), cols[Math.floor(rnd() * cols.length)]);
            a += bw + 0.005;
          }
        }
      }
      if (cut) {
        const a = V.P(f.x0, f.y0, hh), b2 = V.P(f.x1, f.y0, hh);
        o += pth(seg(a, b2), "none", { s: "#fff", w: 1, da: "2 3", o: 0.6 });
      }
      return o;
    }
    if (fr && !cut) {
      const A0 = fr.x ? f.y0 : f.x0, A1 = fr.x ? f.y1 : f.x1, n = Math.max(1, Math.round((A1 - A0) / 0.6));
      for (let i = 1; i < n; i++) {
        const a = A0 + ((A1 - A0) * i) / n, q = faceQuad(V, fr, a, a, 0.05, hh - 0.04);
        o += pth(seg(q[0], q[3]), "none", { s: dark(c, 0.2), w: 1 });
      }
      for (let i = 0; i < n; i++) {
        const a = A0 + ((A1 - A0) * (i + 0.5)) / n + (i % 2 ? -0.08 : 0.08) * ((A1 - A0) / n > 0.4 ? 1 : 0), q = faceQuad(V, fr, a, a, hh * 0.45, hh * 0.55);
        o += pth(seg(q[0], q[3]), "none", { s: dark(c, 0.4), w: 1.4 });
      }
    }
    return o;
  }
  if (KITCHEN.has(f.k)) {
    const fc = m.front || "#F4F1EC", top = f.k === "island" ? "#F7F5F1" : m.topc || "#3C3A42";
    const zt = f.k === "island" ? 0.88 : 0.86;
    let o = f.k === "island" ? box(V, f.x0 + 0.05, f.y0 + 0.05, f.x1 - 0.05, f.y1 - 0.05, 0, zt, fc, dark(fc, 0.05), dark(fc, 0.12)) : box(V, f.x0 + 0.03, f.y0 + 0.03, f.x1 - 0.03, f.y1 - 0.03, 0, 0.1, "#2A2830", "#2A2830", "#232129") + box(V, f.x0, f.y0, f.x1, f.y1, 0.1, zt, fc, dark(fc, 0.04), dark(fc, 0.12));
    const fr = front(f, 0, 0);
    if (fr) {
      const A0 = fr.x ? f.y0 : f.x0, A1 = fr.x ? f.y1 : f.x1;
      for (let a = A0 + 0.6; a < A1 - 0.05; a += 0.6) {
        const q = faceQuad(V, fr, a, a, 0.13, zt - 0.03);
        o += pth(seg(q[0], q[3]), "none", { s: "#CFC8BC", w: 1 });
      }
      for (let a = A0 + 0.3; a < A1; a += 0.6) {
        const q = faceQuad(V, fr, a - 0.12, a + 0.12, zt - 0.08, zt - 0.08);
        o += pth(seg(q[0], q[1]), "none", { s: "#A8A196", w: 1.2 });
      }
    }
    o += box(V, f.x0 - 0.02, f.y0 - 0.01, f.x1 + 0.02, f.y1 + 0.03, zt, zt + 0.04, top, dark(top, 0.1), dark(top, 0.2));
    if (f.k === "sinkc" || f.k === "usink" || (f.k === "counter" && len > 1.6)) {
      // the sink, a tap
      const [x0, y0, x1, y1] = f.k === "counter" ? loc(f, len * 0.62, len * 0.62 + 0.55, 0.1, dep - 0.12) : loc(f, 0.1, len - 0.1, 0.1, dep - 0.1);
      o += pth(poly([P(x0, y0, zt + 0.041), P(x1, y0, zt + 0.041), P(x1, y1, zt + 0.041), P(x0, y1, zt + 0.041)]), "#C9CDD2", { s: "#9EA4AB", w: 0.8 });
      const t0 = P(...(() => { const r = loc(f, f.k === "counter" ? len * 0.62 + 0.27 : len / 2, 0, dep - 0.06, 0); return [r[0], r[1]]; })(), zt + 0.04), t1 = [t0[0], t0[1] - 0.26 * s];
      o += pth(seg(t0, t1), "none", { s: "#8A9099", w: Math.max(1.4, 0.03 * s) });
    }
    if (f.k === "hobc") {
      const [x0, y0, x1, y1] = loc(f, 0.05, len - 0.05, 0.08, dep - 0.08);
      o += pth(poly([P(x0, y0, zt + 0.042), P(x1, y0, zt + 0.042), P(x1, y1, zt + 0.042), P(x0, y1, zt + 0.042)]), "#121117");
    }
    if (f.k === "island" && M.rtype === "kitchen") o += cyl(V, ...loc(f, len * 0.75, 0, dep * 0.5, 0).slice(0, 2), 0.13, zt + 0.04, zt + 0.1, "#E8E2D6", "#CFC6B8");
    return o;
  }
  if (["bed1", "bed2", "bunk", "crib"].includes(f.k)) {
    const bc = M.kid ? m.bed : m.bed || "#E8DCC8", fw = M.kid ? (M.kid === "baby" ? "#F4F1EC" : lite(wood, 0.15)) : wood;
    const [l, d] = dims(f);
    if (f.k === "crib") {
      let o = parts(V, [[f.x0, f.y0, f.x1, f.y1, 0.08, 0.34, fw]]) + parts(V, [[...loc(f, 0.04, l - 0.04, 0.04, d - 0.04), 0.34, 0.46, "#FFFFFF"], [...loc(f, 0.06, l - 0.06, 0.06, d * 0.62), 0.44, 0.52, bc]]);
      // slats all round
      for (const [a, b2] of [[[f.x0, f.y1], [f.x1, f.y1]], [[f.x1, f.y0], [f.x1, f.y1]]]) {
        const n = Math.round(Math.hypot(b2[0] - a[0], b2[1] - a[1]) / 0.08);
        for (let i = 0; i <= n; i++) {
          const x = a[0] + ((b2[0] - a[0]) * i) / n, y = a[1] + ((b2[1] - a[1]) * i) / n;
          o += pth(seg(P(x, y, 0.34), P(x, y, 0.9)), "none", { s: fw, w: Math.max(1, 0.025 * s) });
        }
        o += pth(seg(P(a[0], a[1], 0.9), P(b2[0], b2[1], 0.9)), "none", { s: dark(fw, 0.08), w: Math.max(1.5, 0.04 * s) });
      }
      // a mobile over it
      const mc = V.P(f.cx, f.cy, 1.35);
      o += pth(seg([mc[0], mc[1] - 0.5 * s], mc), "none", { s: "#B8B0A4", w: 1 });
      [-1, 0, 1].forEach((d2, i) => (o += pth(circ(mc[0] + d2 * 0.16 * s, mc[1] + 0.1 * s, 0.045 * s), [m.acc, "#F2B01E", m.acc2][i])));
      return o;
    }
    const h = f.k === "bunk" ? 0.3 : 0.3;
    let o = parts(V, [[f.x0, f.y0, f.x1, f.y1, 0.05, h, fw], [...loc(f, 0, l, d - 0.06, d), 0, M.kid ? 0.82 : 1.0, dark(fw, 0.05)]]);
    o += parts(V, [[f.x0 + 0.03, f.y0 + 0.03, f.x1 - 0.03, f.y1 - 0.03, h, h + 0.18, "#F7F4EE"]]);
    const pillows = f.k === "bed2" ? 2 : 1;
    const pl = [];
    for (let i = 0; i < pillows; i++) pl.push([...loc(f, 0.08 + (i * (l - 0.08)) / pillows, ((i + 1) * (l - 0.08)) / pillows, d - 0.52, d - 0.12), h + 0.18, h + 0.3, "#FFFFFF"]);
    o += parts(V, [[...loc(f, 0.02, l - 0.02, 0.0, d - 0.6), h + 0.16, h + 0.27, bc], ...pl]);
    if (M.kid && M.kid !== "teen") o += box(V, ...loc(f, l * 0.55, l * 0.8, d * 0.15, d * 0.3), h + 0.27, h + 0.36, m.acc);
    if (f.k === "bunk") o += parts(V, [[f.x0, f.y0, f.x1, f.y1, 1.15, 1.25, fw], [f.x0 + 0.03, f.y0 + 0.03, f.x1 - 0.03, f.y1 - 0.03, 1.25, 1.38, "#F7F4EE"], [...loc(f, 0.02, l - 0.02, 0, d - 0.6), 1.36, 1.44, m.acc2]]) + box(V, f.x0, f.y0, f.x0 + 0.05, f.y0 + 0.05, 0, 1.6, dark(fw, 0.1)) + box(V, f.x1 - 0.05, f.y1 - 0.05, f.x1, f.y1, 0, 1.6, dark(fw, 0.1));
    return o;
  }
  if (f.k === "plant") {
    let o = cyl(V, f.cx, f.cy, 0.15, 0, 0.32, "#3E2E22", "#B8674A");
    const b0 = V.P(f.cx, f.cy, 0.32), Lf = 0.5 * s;
    [-62, -35, -12, 10, 32, 58, -80, 78].forEach((ang, i) => {
      const a = ((ang - 90) * Math.PI) / 180, L = Lf * (i > 5 ? 0.7 : 1), tx = b0[0] + Math.cos(a) * L, ty = b0[1] + Math.sin(a) * L * 0.95, nx = -Math.sin(a) * L * 0.22, ny = Math.cos(a) * L * 0.22;
      const mx = (b0[0] + tx) / 2, my = (b0[1] + ty) / 2;
      o += pth(`M${f1(b0[0])} ${f1(b0[1])}Q${f1(mx + nx)} ${f1(my + ny)} ${f1(tx)} ${f1(ty)}Q${f1(mx - nx)} ${f1(my - ny)} ${f1(b0[0])} ${f1(b0[1])}Z`, i % 2 ? "#5E9C64" : "#4E8B5A");
    });
    return o;
  }
  if (f.k === "pouf" || f.k === "sidet") return f.k === "pouf" ? cyl(V, f.cx, f.cy, (f.x1 - f.x0) / 2, 0, f.h, m.acc2) : cyl(V, f.cx, f.cy, 0.05, 0, f.h, dark(wood, 0.2)) + cyl(V, f.cx, f.cy, (f.x1 - f.x0) / 2, f.h - 0.03, f.h, wood);
  if (f.k === "beanbag") {
    const c = V.P(f.cx, f.cy, 0.22), rx = 0.5 * s, ry = 0.36 * s;
    return pth(ell(c[0], c[1] + 0.1 * s, rx, ry * 0.8), dark(m.acc2, 0.15)) + pth(`M${f1(c[0] - rx)} ${f1(c[1] + 0.1 * s)}Q${f1(c[0] - rx * 0.8)} ${f1(c[1] - ry * 1.4)} ${f1(c[0] + 0.1 * rx)} ${f1(c[1] - ry * 1.2)}Q${f1(c[0] + rx * 1.1)} ${f1(c[1] - ry)} ${f1(c[0] + rx)} ${f1(c[1] + 0.1 * s)}Z`, m.acc2);
  }
  if (f.k === "tipi") {
    const a = V.P(f.x0, f.y1, 0), b2 = V.P(f.x1, f.y1, 0), c2 = V.P(f.x1, f.y0, 0), t = V.P(f.cx, f.cy, f.h);
    return pth(poly([c2, b2, t]), dark(lite(m.acc2, 0.4), 0.1)) + pth(poly([a, b2, t]), lite(m.acc2, 0.4)) + pth(poly([V.P((f.x0 + f.x1) / 2, f.y1, 0), V.P(f.x0 + (f.x1 - f.x0) * 0.65, f.y1, 0), t]), dark(m.acc2, 0.25)) + pth(seg(t, [t[0], t[1] - 0.2 * s]), "none", { s: dark(wood, 0.2), w: 1.5 });
  }
  if (f.k === "playk") return box(V, f.x0, f.y0, f.x1, f.y1, 0, f.h, "#F4F1EC", lite(m.acc, 0.5), "#DCD6CC") + cyl(V, ...loc(f, len * 0.3, 0, dep * 0.5, 0).slice(0, 2), 0.08, f.h, f.h + 0.01, "#2B2830");
  if (f.k === "tub") {
    const [x0, y0, x1, y1] = [f.x0 + 0.07, f.y0 + 0.07, f.x1 - 0.07, f.y1 - 0.07];
    return box(V, f.x0, f.y0, f.x1, f.y1, 0, f.h, "#FBFCFD", "#EEF1F3", "#DDE2E6") + pth(poly([P(x0, y0, f.h + 0.002), P(x1, y0, f.h + 0.002), P(x1, y1, f.h + 0.002), P(x0, y1, f.h + 0.002)]), "#CFE3EC");
  }
  if (f.k === "shower") {
    const tray = box(V, f.x0, f.y0, f.x1, f.y1, 0, 0.05, "#E8ECEF", "#D7DDE1", "#C9D0D5");
    const glass = { o: 0.32 };
    const g1 = pth(poly([P(f.x0, f.y1, 0.05), P(f.x1, f.y1, 0.05), P(f.x1, f.y1, 2.0), P(f.x0, f.y1, 2.0)]), "#BFE0EE", glass) + pth(poly([P(f.x1, f.y0, 0.05), P(f.x1, f.y1, 0.05), P(f.x1, f.y1, 2.0), P(f.x1, f.y0, 2.0)]), "#A9D2E4", glass);
    const head = V.P(f.cx, f.cy, 1.95);
    return tray + pth(circ(head[0], head[1], 0.06 * s), "#9EA4AB") + g1 + pth(seg(P(f.x0, f.y1, 2.0), P(f.x1, f.y1, 2.0)) + seg(P(f.x1, f.y1, 2.0), P(f.x1, f.y0, 2.0)) + seg(P(f.x1, f.y1, 0.05), P(f.x1, f.y1, 2.0)), "none", { s: "#9EA4AB", w: 1 });
  }
  if (f.k === "toilet") {
    const tank = loc(f, 0.02, len - 0.02, dep - 0.18, dep);
    return box(V, ...tank, 0.4, 0.8, "#FBFCFD", "#EEF1F3", "#DDE2E6") + cyl(V, ...loc(f, len / 2, 0, dep * 0.4, 0).slice(0, 2), Math.min(len, dep) * 0.42, 0, 0.42, "#FBFCFD", "#E6EAED");
  }
  if (["sink", "vanityb", "usink"].includes(f.k)) {
    let o = box(V, f.x0, f.y0, f.x1, f.y1, f.k === "sink" ? 0.5 : 0.05, f.h, f.k === "vanityb" ? lite(wood, 0.3) : "#FBFCFD", f.k === "vanityb" ? lite(wood, 0.15) : "#EEF1F3", f.k === "vanityb" ? wood : "#DDE2E6");
    if (f.k === "sink") o += box(V, ...loc(f, len / 2 - 0.04, len / 2 + 0.04, dep - 0.06, dep), 0, 0.5, "#D9DEE2");
    const [x0, y0, x1, y1] = loc(f, len * 0.2, len * 0.8, 0.08, dep - 0.1);
    o += pth(poly([P(x0, y0, f.h + 0.002), P(x1, y0, f.h + 0.002), P(x1, y1, f.h + 0.002), P(x0, y1, f.h + 0.002)]), "#DCE8EE", { s: "#B9C6CD", w: 0.8 });
    return o;
  }
  if (f.k === "wm" || f.k === "td" || f.k === "tower") return washerBody(V, f.x0, f.y0, f.x1, f.y1, 0, f.h, front(f, 0, 0), f.k === "tower" ? 2 : 1);
  if (f.k === "piano") return box(V, f.x0, f.y0, f.x1, f.y1, 0, f.h, "#24222A", "#2E2C35", "#1B1A20") + box(V, ...loc(f, 0.05, len - 0.05, 0, 0.18), 0.68, 0.74, "#F4F2EC");
  if (f.k === "stove") return cyl(V, f.cx, f.cy, (f.x1 - f.x0) / 2, 0, f.h, "#2B2930", "#1E1D22") + cyl(V, f.cx, f.cy, 0.04, f.h, HW, "#2B2930", "#1E1D22");
  if (f.k === "bike") {
    const a = V.P(...loc(f, 0.3, 0, dep / 2, 0).slice(0, 2), 0.32), b2 = V.P(...loc(f, len - 0.3, 0, dep / 2, 0).slice(0, 2), 0.32);
    return pth(circ(a[0], a[1], 0.3 * s), "none", { s: "#3A3D46", w: 2 }) + pth(circ(b2[0], b2[1], 0.3 * s), "none", { s: "#3A3D46", w: 2 }) + pth(`M${f1(a[0])} ${f1(a[1])}L${f1((a[0] + b2[0]) / 2)} ${f1(a[1] - 0.3 * s)}L${f1(b2[0])} ${f1(b2[1])}`, "none", { s: "#C0392B", w: 2.4 });
  }
  if (f.k === "bins") {
    let o = "";
    for (let i = 0; i < 2; i++) o += box(V, ...loc(f, 0.05 + i * (len / 2), (i + 1) * (len / 2) - 0.05, 0.05, dep - 0.05), 0, f.h, ["#3E6B48", "#4A5568"][i]);
    return o;
  }
  return box(V, f.x0, f.y0, f.x1, f.y1, 0, f.h, wood);
}
function washerBody(V, x0, y0, x1, y1, z0, z1, fr, n = 1) {
  let o = box(V, x0, y0, x1, y1, z0, z1, "#F4F3F0", "#E9E7E2", "#D6D3CC");
  if (!fr) return o;
  const A0 = fr.x ? y0 : x0, A1 = fr.x ? y1 : x1;
  for (let i = 0; i < n; i++) {
    const zz0 = z0 + ((z1 - z0) * i) / n, zz1 = z0 + ((z1 - z0) * (i + 1)) / n;
    const mid = faceQuad(V, fr, (A0 + A1) / 2, (A0 + A1) / 2, (zz0 + zz1) / 2 - 0.04, (zz0 + zz1) / 2 - 0.04)[0];
    const r = Math.min(A1 - A0, zz1 - zz0) * 0.3 * V.s;
    o += pth(ell(mid[0], mid[1], r * 0.86, r), "#B9C3CC", { s: "#9AA4AE", w: 1.2 }) + pth(ell(mid[0], mid[1], r * 0.6, r * 0.7), "#5C6B7A");
    const pnl = faceQuad(V, fr, A0 + 0.03, A1 - 0.03, zz1 - 0.1, zz1 - 0.03);
    o += pth(poly(pnl), "#E1DED8");
  }
  return o;
}

function baseOf(ctx, M, V, key, extra = "") {
  const memo = M.__base || (M.__base = new Map());
  const bk = `${Math.round(V.w)}x${Math.round(V.h)}|${key}|${extra}`;
  if (memo.has(bk)) return memo.get(bk);
  const out = buildBase(ctx, M, V, key);
  if (memo.size > 6) memo.clear();
  memo.set(bk, out);
  return out;
}
const slot = (id) => `\u0001${id}\u0001`;

function buildBase(ctx, M, V, k) {
  const { W, D, mat: m } = M, P = V.P, s = V.s;
  const wall = { n: [], w: [] }; // metric drawing on the right back wall (n) and the left one (w)
  const hits = []; // lamp buttons: [i, x, y]
  const things = {}; // where the things are in the picture (chips, waves)
  /* the shell */
  const shell = [];
  const g0 = P(-TK, D, -SLAB), g1 = P(W, D, -SLAB), g2 = P(W, -TK, -SLAB);
  shell.push(pth(ell((g0[0] + g2[0]) / 2, g1[1] - 6, (g2[0] - g0[0]) / 2 + 6, Math.max(10, 0.35 * s)), `url(#${k}-shadow)`));
  shell.push(pth(poly([P(-TK, D, 0), P(W, D, 0), P(W, D, -SLAB), P(-TK, D, -SLAB)]), "#6E4C34"));
  shell.push(pth(poly([P(W, -TK, 0), P(W, D, 0), P(W, D, -SLAB), P(W, -TK, -SLAB)]), "#5A3D2A"));
  shell.push(pth(poly([P(0, 0, 0), P(W, 0, 0), P(W, D, 0), P(0, D, 0)]), `url(#${k}-fl)`));
  shell.push(pth(poly([P(0, 0, 0), P(0, D, 0), P(0, D, HW), P(0, 0, HW)]), `url(#${k}-wl)`));
  shell.push(pth(poly([P(0, 0, 0), P(W, 0, 0), P(W, 0, HW), P(0, 0, HW)]), `url(#${k}-wr)`));
  shell.push(pth(poly([P(0, 0, 0), P(0, D, 0), P(0, D, 0.08), P(0, 0, 0.08)]), m.skirt));
  shell.push(pth(poly([P(0, 0, 0), P(W, 0, 0), P(W, 0, 0.08), P(0, 0, 0.08)]), dark(m.skirt, 0.04)));
  const caps = pth(poly([P(0, 0, HW), P(0, D, HW), P(-TK, D, HW), P(-TK, -TK, HW)]), m.cap) + pth(poly([P(0, 0, HW), P(-TK, -TK, HW), P(W, -TK, HW), P(W, 0, HW)]), m.capR) + pth(poly([P(-TK, D, -SLAB), P(0, D, -SLAB), P(0, D, HW), P(-TK, D, HW)]), m.endL) + pth(poly([P(W, -TK, -SLAB), P(W, 0, -SLAB), P(W, 0, HW), P(W, -TK, HW)]), m.endR);
  shell.push(pth(seg(P(0, D, 0), P(W, D, 0)) + seg(P(W, 0, 0), P(W, D, 0)), "none", { s: "rgba(255,255,255,.22)", w: 1 }));

  /* the floor (metres): planks or tiles, rugs */
  const floor = [];
  if (m.tile) {
    let d = "";
    for (let y = m.tile; y < D; y += m.tile) d += `M0 ${fm(y)}H${fm(W)}`;
    for (let x = m.tile; x < W; x += m.tile) d += `M${fm(x)} 0V${fm(D)}`;
    floor.push(lnM(d, m.plank, 0.6, { o: 0.45 }));
  } else {
    let pl = "", jn = "";
    const step = 0.18;
    for (let y = step; y < D; y += step) pl += `M0 ${fm(y)}H${fm(W)}`;
    for (let y = 0, r = 0; y < D; y += step, r++) for (let x = (r % 3) * 0.55 + 0.3; x < W; x += 1.65) jn += `M${fm(x)} ${fm(y)}V${fm(Math.min(D, y + step))}`;
    floor.push(lnM(pl, m.plank, 0.6, { o: 0.4 }) + lnM(jn, m.plank, 0.6, { o: 0.3 }));
  }
  for (const f of M.furn.filter((q) => q.k === "rug")) {
    const runner = M.rtype === "hall";
    floor.push(pth(rectM(f.x0, f.y0, f.x1, f.y1), m.rug));
    floor.push(lnM(rectM(f.x0 + 0.08, f.y0 + 0.08, f.x1 - 0.08, f.y1 - 0.08), m.rugB, 1.2));
    if (!runner) floor.push(lnM(rectM(f.x0 + 0.18, f.y0 + 0.18, f.x1 - 0.18, f.y1 - 0.18), m.rugB, 0.8, { da: "3 3", o: 0.7 }));
    if (M.kid && !runner) floor.push(pth(circM(f.cx, f.cy, Math.min(f.x1 - f.x0, f.y1 - f.y0) * 0.22), lite(m.acc, 0.35), { o: 0.8 }));
  }
  // a strip on the floor plane (under a bed, along a shelf): its own slot
  M.lamps.filter((L) => L.floorStrip).forEach((L) => floor.push(slot("L" + L.i)));

  /* the back walls: windows and doors, cabinets, the TV, pictures, wall lamps */
  for (const o of M.ops) {
    if (!isBack(o.side)) continue;
    const A = wall[o.side], { a0, a1, z0, z1 } = o;
    A.push(pth(rectM(a0 - 0.06, z0 - (z0 ? 0.06 : 0), a1 + 0.06, z1 + 0.06), "#F8F4EC"));
    if (o.kind === "window" || o.glass) {
      A.push(pth(rectM(a0, z0 + (z0 ? 0 : 0.06), a1, z1), `url(#${k}-sky)`));
      [[0.22, 0.45], [0.55, 0.72], [0.8, 0.35], [0.35, 0.85]].forEach((p) => A.push(pth(circM(a0 + (a1 - a0) * p[0], z0 + (z1 - z0) * p[1], 0.022), "#fff", { o: 0.7, c: "iso-star" })));
      const bars = Math.max(1, Math.round((a1 - a0) / 0.75));
      let d = "";
      for (let i = 1; i < bars; i++) d += `M${fm(a0 + ((a1 - a0) * i) / bars)} ${fm(z0)}V${fm(z1)}`;
      if (o.kind === "window") d += `M${fm(a0)} ${fm(z1 - 0.36)}H${fm(a1)}`;
      if (d) A.push(lnM(d, "#F8F4EC", 2.2));
      if (o.kind === "window") A.push(pth(rectM(a0 - 0.12, z0 - 0.07, a1 + 0.12, z0), "#FBF7F0"));
      if (o.kind === "door") A.push(pth(rectM((a0 + a1) / 2 + 0.04, 0.95, (a0 + a1) / 2 + 0.08, 1.15), "#9A9387"));
    } else if (o.kind === "port") {
      A.push(pth(rectM(a0, 0, a1, z1), "#D9D6CF"));
      let d = "";
      for (let z = 0.3; z < z1; z += 0.3) d += `M${fm(a0)} ${fm(z)}H${fm(a1)}`;
      A.push(lnM(d, "#B7B2A8", 1));
    } else {
      // an inside door: a wooden leaf with a handle
      A.push(pth(rectM(a0, 0, a1, z1), "#E2D3BC"));
      A.push(lnM(rectM(a0 + 0.08, 0.12, a1 - 0.08, z1 - 0.1), "#CDBB9E", 1));
      const hA = o.hinge === "r" ? a0 + 0.1 : a1 - 0.1;
      A.push(pth(rectM(hA - 0.04, 0.98, hA + 0.04, 1.04), "#8E8577"));
    }
    if (o.kind !== "window") A.push(slot("O" + M.ops.indexOf(o)));
    if (o.covers) A.push(slot("C" + M.ops.indexOf(o)));
  }
  for (const c of M.cabs) {
    const A = wall[c.side], fc = m.front || "#F4F1EC";
    A.push(pth(rectM(c.a0, 0.9, c.a1, 1.45), dark(fc, 0.06)));
    A.push(pth(rectM(c.a0, 1.45, c.a1, 2.15), fc));
    let d = "";
    for (let a = c.a0 + 0.6; a < c.a1 - 0.05; a += 0.6) d += `M${fm(a)} 1.47V2.13`;
    if (d) A.push(lnM(d, "#CFC8BC", 1));
    A.push(lnM(`M${fm(c.a0)} 1.45H${fm(c.a1)}`, "#BDB5A8", 1.2));
  }
  for (const p of M.pics) {
    const A = wall[p.side], a = p.a, hw = p.wdt / 2;
    const pal = M.kid ? [m.acc, m.acc2, "#F2B01E"] : [["#7A9BB8", "#4E6E8E"], ["#C9A27A", "#8E5E3C"], ["#8FB39A", "#4E7A5E"], ["#D89C8A", "#9B5A4A"]][p.seed % 4];
    A.push(pth(rectM(a - hw, 1.35, a + hw, 1.85), "#2D2A38"));
    A.push(pth(rectM(a - hw + 0.04, 1.39, a + hw - 0.04, 1.81), pal[0]));
    A.push(pth(`M${fm(a - hw + 0.04)} 1.39L${fm(a - hw * 0.1)} 1.62L${fm(a + hw * 0.3)} 1.5L${fm(a + hw - 0.04)} 1.7V1.39Z`, pal[1]));
    A.push(pth(circM(a + hw * 0.45, 1.7, 0.05), M.kid ? "#fff" : "#F3D27A"));
  }
  for (const t of M.tvs) {
    if (!isBack(t.side)) continue;
    const A = wall[t.side];
    // a strip behind the TV glows round it
    if (t.strip) A.push(slot("L" + M.lamps.find((L) => L.id === t.strip).i));
    A.push(pth(rectM(t.a0, t.z0, t.a1, t.z1), "#15141B"));
    A.push(slot("T" + M.tvs.indexOf(t)));
    const p = t.side === "w" ? P(0, (t.a0 + t.a1) / 2, (t.z0 + t.z1) / 2) : P((t.a0 + t.a1) / 2, 0, (t.z0 + t.z1) / 2);
    things["tv" + M.tvs.indexOf(t)] = { x: p[0], y: p[1] };
  }
  for (const L of M.lamps.filter((q) => q.tv)) {
    const t = L.tv, p = t.side === "w" ? P(0, t.a0 - 0.02, (t.z0 + t.z1) / 2) : P(t.a1 + 0.02, 0, (t.z0 + t.z1) / 2);
    hits.push([L.i, p[0], p[1]]);
  }
  for (const L of M.lamps.filter((q) => q.floorStrip)) {
    const p = P(L.x, L.y, 0);
    hits.push([L.i, p[0], p[1]]);
  }
  for (const L of M.lamps) {
    if (!L.wall || L.tv) continue;
    wall[L.wall].push(slot("L" + L.i));
    const a = L.a0 != null ? (L.a0 + L.a1) / 2 : L.a;
    const p = L.wall === "w" ? P(0, a, L.za) : P(a, 0, L.za);
    hits.push([L.i, p[0], p[1]]);
  }
  for (const sp of M.spk.filter((q) => q.kind === "tablet")) {
    const A = wall[sp.side];
    A.push(pth(rectM(sp.a - 0.14, sp.z - 0.1, sp.a + 0.14, sp.z + 0.1), "#1C1B23"));
    A.push(pth(rectM(sp.a - 0.12, sp.z - 0.08, sp.a + 0.12, sp.z + 0.08), "#3A4C7A"));
    const p = sp.side === "w" ? P(0, sp.a, sp.z) : P(sp.a, 0, sp.z);
    things["sp" + M.spk.indexOf(sp)] = { x: p[0], y: p[1] };
  }
  // wall-hung furniture (mirror, hooks, towel rail, tools)
  for (const f of M.furn.filter((q) => MOUNT[q.k] && q.wall && isBack(q.wall))) {
    const A = wall[f.wall], [z0, z1] = MOUNT[f.k], a0 = f.wall === "n" ? f.x0 : f.y0, a1 = f.wall === "n" ? f.x1 : f.y1;
    if (f.k === "mirror" || f.k === "mirrorw") A.push(pth(rectM(a0, z0, a1, z1), "#C9D6DF", { s: "#9AA6AE", w: 1.2, ve: 1 }) + lnM(`M${fm(a0 + (a1 - a0) * 0.2)} ${fm(z1 - 0.1)}L${fm(a0 + (a1 - a0) * 0.45)} ${fm(z1 - 0.35)}`, "#fff", 1.2, { o: 0.7 }));
    else if (f.k === "hooks") {
      A.push(pth(rectM(a0, z0, a1, z1), m.wood));
      for (let a = a0 + 0.12, i = 0; a < a1 - 0.05; a += 0.22, i++) A.push(pth(`M${fm(a - 0.09)} ${fm(z0)}L${fm(a + 0.09)} ${fm(z0)}L${fm(a + 0.11)} ${fm(z0 - 0.75)}L${fm(a - 0.11)} ${fm(z0 - 0.75)}Z`, ["#5E6C7C", "#C97A5B", "#6E9A92", "#3A3D46"][i % 4]));
    } else if (f.k === "towel") {
      A.push(pth(rectM(a0, z0, a1, z1), "#E6E9EC", { s: "#B9C0C6", w: 1, ve: 1 }));
      A.push(pth(rectM(a0 + 0.06, z0 + 0.1, a1 - 0.06, z1 - 0.25), lite(m.acc, 0.5)));
    } else if (f.k === "tools") A.push(pth(rectM(a0, z0, a1, z1), "#C9B08A") + lnM(`M${fm(a0 + 0.2)} ${fm(z0 + 0.3)}V${fm(z0 + 0.8)}M${fm(a0 + 0.5)} ${fm(z0 + 0.4)}V${fm(z0 + 0.7)}M${fm(a0 + 0.8)} ${fm(z0 + 0.35)}V${fm(z0 + 0.85)}`, "#4A4552", 2));
    else A.push(pth(rectM(a0, z0, a1, z1), m.front || "#F4F1EC"));
  }
  // motion sensors and cameras on the back walls, near their place
  for (const d of M.devs) {
    if (d.kind !== "motion" && d.kind !== "camera") continue;
    const [side, dist] = nearSide(d.x, d.y, W, D);
    const di = M.devs.indexOf(d);
    if (isBack(side) && dist < 0.8) {
      const a = clamp(side === "n" ? d.x : d.y, 0.12, (side === "n" ? W : D) - 0.12);
      wall[side].push(d.kind === "camera" ? pth(rectM(a - 0.09, 2.08, a + 0.09, 2.2), "#F7F5F0", { s: "#C9C2B6", w: 1, ve: 1 }) + pth(circM(a, 2.14, 0.035), "#2B2838") : pth(rectM(a - 0.06, 2.1, a + 0.06, 2.22), "#F7F5F0", { s: "#C9C2B6", w: 1, ve: 1 }) + pth(circM(a, 2.16, 0.03), "#D9D3C8"));
      const p = side === "w" ? P(0, a, 2.15) : P(a, 0, 2.15);
      things["d" + di] = { x: p[0], y: p[1], wall: side };
    } else d.ceil = true;
  }

  /* the things in the room, painter-sorted (back to front) */
  const objs = [];
  const add = (depth, html) => html && objs.push({ depth, html });
  for (const f of M.furn) if (f.k !== "rug" && !MOUNT[f.k]) add(f.cx + f.cy, drawFurn(V, M, f, k));
  // speakers
  M.spk.forEach((sp, i) => {
    if (sp.kind === "tablet") return;
    if (sp.kind === "bar") {
      const t = sp.tv;
      let x0, y0, x1, y1, z = sp.z || 0;
      if (t && t.bench) {
        const bn = t.bench, len = Math.min(sp.len || 1.0, 1.1), half = len / 2;
        if (t.side === "n") [x0, y0, x1, y1] = [(t.a0 + t.a1) / 2 - half, bn.y0 + 0.05, (t.a0 + t.a1) / 2 + half, bn.y0 + 0.16];
        else [x0, y0, x1, y1] = [bn.x0 + 0.05, (t.a0 + t.a1) / 2 - half, bn.x0 + 0.16, (t.a0 + t.a1) / 2 + half];
        z = bn.h;
      } else {
        const half = (sp.len || 1) / 2;
        [x0, y0, x1, y1] = [clamp(sp.x - half, 0.05, W - 0.1), clamp(sp.y - 0.06, 0.05, D - 0.1), clamp(sp.x + half, 0.1, W - 0.05), clamp(sp.y + 0.06, 0.1, D - 0.05)];
      }
      add((x0 + x1) / 2 + (y0 + y1) / 2 + 0.05, box(V, x0, y0, x1, y1, z, z + 0.08, "#3B3946", "#24222C", "#1C1B23") + pth(seg(P(x0 + 0.04, y1, z + 0.04), P(x1 - 0.04, y1, z + 0.04)), "none", { s: "#4C4959", w: 2, da: "1 2" }) + slot("S" + i));
      const p = P((x0 + x1) / 2, (y0 + y1) / 2, z + 0.06);
      things["sp" + i] = { x: p[0], y: p[1], fx: (x0 + x1) / 2, fy: (y0 + y1) / 2 + 0.2 };
      return;
    }
    const { x, y } = sp;
    let z = sp.z || 0;
    let html = "";
    if (sp.kind === "floor") {
      html = box(V, x - 0.1, y - 0.1, x + 0.1, y + 0.1, 0, 0.92, "#3B3946", "#2A2832", "#22202A");
      const c = P(x, y + 0.1, 0.7);
      html += pth(circ(c[0], c[1], 0.05 * s), "#4C4959") + pth(circ(P(x, y + 0.1, 0.35)[0], P(x, y + 0.1, 0.35)[1], 0.07 * s), "#4C4959");
      z = 0.92;
    } else if (sp.kind === "amp") {
      html = box(V, x - 0.11, y - 0.11, x + 0.11, y + 0.11, z, z + 0.07, "#3B3946", "#24222C", "#1C1B23");
      z += 0.07;
    } else {
      html = box(V, x - 0.08, y - 0.08, x + 0.08, y + 0.08, z, z + 0.24, "#3B3946", "#2A2832", "#22202A");
      const c = P(x, y + 0.08, z + 0.13);
      html += pth(circ(c[0], c[1], 0.045 * s), "#4C4959");
      z += 0.24;
    }
    add(x + y + 0.06, html + slot("S" + i));
    const p = P(x, y, z);
    things["sp" + i] = { x: p[0], y: p[1], fx: x, fy: y };
  });
  // appliances
  M.apps.forEach((a, i) => {
    let html = "";
    if (a.mode === "stand") {
      const [x0, y0, x1, y1, z0, z1] = a.box;
      const fr = a.side === "n" ? { x: false, y: y1 } : a.side === "w" ? { x: true, x1 } : a.side === "s" ? null : null;
      if (a.kind === "washer" || a.kind === "dryer") html = washerBody(V, x0, y0, x1, y1, z0, z1, fr);
      else if (a.kind === "fridge" || a.kind === "freezer") {
        html = box(V, x0, y0, x1, y1, z0, z1, "#ECEAE6", "#E2DFD9", "#CFCBC3");
        if (fr) {
          const A0 = fr.x ? y0 : x0, A1 = fr.x ? y1 : x1;
          const h = faceQuad(V, fr, A1 - 0.08, A1 - 0.08, 1.0, 1.5);
          html += pth(seg(h[0], h[3]), "none", { s: "#9A958C", w: 2 });
          const sp2 = faceQuad(V, fr, A0, A1, a.kind === "fridge" ? 0.62 : 1.3, a.kind === "fridge" ? 0.62 : 1.3);
          html += pth(seg(sp2[0], sp2[1]), "none", { s: "#BDB8AF", w: 1 });
        }
      } else if (a.kind === "vacuum") {
        html = box(V, x0, y0, x1, y1, 0, 0.12, "#34313D", "#2A2731", "#211F27");
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, ry = a.side === "n" ? y1 + 0.2 : a.side === "s" ? y0 - 0.2 : cy, rx = a.side === "w" ? x1 + 0.2 : a.side === "e" ? x0 - 0.2 : cx;
        html += cyl(V, rx, ry, 0.17, 0, 0.09, "#3A3745", "#23212A");
        a.at = [rx, ry];
      } else html = box(V, x0, y0, x1, y1, z0, z1, "#ECEAE6");
      add((x0 + x1) / 2 + (y0 + y1) / 2 - (a.kind === "fridge" || a.kind === "freezer" ? 0.2 : 0), html + slot("A" + i));
      const p = P((x0 + x1) / 2, (y0 + y1) / 2, z1);
      things["a" + i] = { x: p[0], y: p[1], box: a.box };
      return;
    }
    const f = a.host, fr = front(f, 0, 0), zt = f.k === "island" ? 0.88 : 0.86;
    const u0 = a.u - 0.3, u1 = a.u + 0.3;
    let bx;
    if (a.mode === "front") {
      if (fr) {
        const q = faceQuad(V, fr, u0, u1, a.kind === "oven" ? 0.12 : 0.1, a.kind === "oven" ? 0.8 : 0.84, 0.006);
        html = pth(poly(q), a.kind === "oven" ? "#2B2931" : "#E4E1DB", { s: "#BDB8AF", w: 1 });
        if (a.kind === "oven") html += pth(poly(faceQuad(V, fr, u0 + 0.08, u1 - 0.08, 0.24, 0.6, 0.008)), "#141319");
      }
      bx = a.ax === "x" ? [u0, f.y0, u1, f.y1, 0.1, 0.84] : [f.x0, u0, f.x1, u1, 0.1, 0.84];
    } else if (a.mode === "top") {
      const [x0, y0, x1, y1] = a.ax === "x" ? [u0, f.y0 + 0.08, u1, f.y1 - 0.08] : [f.x0 + 0.08, u0, f.x1 - 0.08, u1];
      html = pth(poly([P(x0, y0, zt + 0.045), P(x1, y0, zt + 0.045), P(x1, y1, zt + 0.045), P(x0, y1, zt + 0.045)]), "#121117");
      [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]].forEach((uv) => {
        const c = P(x0 + (x1 - x0) * uv[0], y0 + (y1 - y0) * uv[1], zt + 0.046);
        html += pth(ell(c[0], c[1], 0.09 * s, 0.055 * s), "none", { s: "#4A4652", w: 1 });
      });
      bx = [x0, y0, x1, y1, zt, zt + 0.05];
    } else if (a.mode === "on") {
      const c = a.ax === "x" ? [a.u - 0.15, f.wall === "s" ? f.y1 - 0.4 : f.y0 + 0.08, a.u + 0.15, f.wall === "s" ? f.y1 - 0.08 : f.y0 + 0.4] : [f.wall === "e" ? f.x1 - 0.4 : f.x0 + 0.08, a.u - 0.15, f.wall === "e" ? f.x1 - 0.08 : f.x0 + 0.4, a.u + 0.15];
      html = box(V, c[0], c[1], c[2], c[3], zt + 0.04, zt + 0.4, "#2F2D35", "#3A3842", "#24222A");
      bx = [...c, zt + 0.04, zt + 0.4];
    } else if (a.mode === "hood") {
      const c = a.ax === "x" ? [a.u - 0.32, f.wall === "s" ? f.y1 - 0.5 : f.y0, a.u + 0.32, f.wall === "s" ? f.y1 : f.y0 + 0.5] : [f.wall === "e" ? f.x1 - 0.5 : f.x0, a.u - 0.32, f.wall === "e" ? f.x1 : f.x0 + 0.5, a.u + 0.32];
      html = box(V, c[0], c[1], c[2], c[3], 1.6, 1.72, "#D9D6D0", "#CFCBC4", "#BDB8B0") + box(V, (c[0] + c[2]) / 2 - 0.12, (c[1] + c[3]) / 2 - 0.12, (c[0] + c[2]) / 2 + 0.12, (c[1] + c[3]) / 2 + 0.12, 1.72, HW, "#D9D6D0", "#CFCBC4", "#BDB8B0");
      bx = [...c, 1.6, 1.72];
    }
    a.bx = bx;
    add(f.cx + f.cy + 0.01 + i * 0.001, html + slot("A" + i));
    const p = P((bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2, bx[5]);
    things["a" + i] = { x: p[0], y: p[1], box: bx };
  });
  // lamps (not the wall ones)
  for (const L of M.lamps) {
    if (L.wall || L.floorStrip) continue;
    const { x, y } = L;
    let depth = x + y + 0.02;
    if (L.k === "pendant" || L.k === "ceiling" || L.k === "spot") depth = x + y + 0.5;
    if (L.k === "table" || L.k === "bulb") depth = x + y + 0.04;
    add(depth, slot("L" + L.i));
    // where to tap it
    const z = L.k === "pendant" ? (L.zb || 1.95) : L.k === "ceiling" ? HW - 0.12 : L.k === "spot" ? HW - 0.1 : L.k === "floor" ? 1.3 : (L.z0 ?? 0.52) + 0.3;
    const p = P(x, y, z);
    hits.push([L.i, p[0], p[1]]);
  }
  // ceiling things: smoke alarms; cameras and motion sensors that aren't on a back wall; the air sensor
  M.devs.forEach((d, i) => {
    if (d.kind === "smoke" || ((d.kind === "motion" || d.kind === "camera") && d.ceil)) {
      const c = P(d.x, d.y, HW - 0.02);
      add(d.x + d.y + 0.6, pth(ell(c[0], c[1], 0.12 * s, 0.07 * s), "#F7F5F0", { s: "#C9C2B6", w: 0.8 }) + pth(ell(c[0], c[1] + 0.02 * s, 0.05 * s, 0.03 * s), d.kind === "smoke" ? "#B9B2A6" : "#2B2838"));
      things["d" + i] = { x: c[0], y: c[1] };
    } else if (d.kind === "air") {
      add(d.x + d.y + 0.07, box(V, d.x - 0.05, d.y - 0.05, d.x + 0.05, d.y + 0.05, d.z, d.z + 0.16, "#F4F2EC", "#E2DED4", "#D3CEC2") + pth(circ(...P(d.x, d.y + 0.05, d.z + 0.1), 1.6), "#2FB57A"));
      const p = P(d.x, d.y, d.z + 0.16);
      things["d" + i] = { x: p[0], y: p[1] };
    } else if (d.kind === "leak") {
      const c = P(d.x, d.y, 0);
      add(d.x + d.y, pth(ell(c[0], c[1], 0.06 * s, 0.035 * s), "#F7F5F0", { s: "#C9C2B6", w: 0.8 }));
      things["d" + i] = { x: c[0], y: c[1] };
    }
  });
  objs.sort((a, b) => a.depth - b.depth);

  const body =
    shell.join("") +
    `<g transform="${V.mF}">${floor.join("")}</g>` +
    `<g transform="${V.mL}">${wall.w.join("")}</g>` +
    `<g transform="${V.mR}">${wall.n.join("")}</g>` +
    caps +
    objs.map((o) => o.html).join("");
  return { body, hits, things };
}

/* ------------------------------------------------------------------ live state */
function lampState(ctx, L, over, live) {
  const o = over && L.ent ? over[L.ent] : null;
  const s = L.ent ? ctx.hass.states[L.ent] : null;
  const una = !o && (!s || BAD.has(s.state) || L.noent);
  const a = s?.attributes || {};
  let on = o ? !!o.on : live ? !!live.on : s?.state === "on";
  if (una) on = false;
  let bri = o && o.bri != null ? o.bri : live && live.on && live.bri != null ? live.bri : a.brightness != null ? Math.max(1, Math.round((a.brightness / 255) * 100)) : 100;
  const plug = (L.ent || "").startsWith("switch.") || (Array.isArray(a.supported_color_modes) && a.supported_color_modes.length === 1 && a.supported_color_modes[0] === "onoff");
  if (plug) bri = 100;
  let col;
  if (o && Array.isArray(o.rgb)) col = toHex(o.rgb);
  else if (o && o.ct) col = kel(o.ct);
  else if (Array.isArray(a.rgb_color) && a.color_mode && COLOR_MODES.has(a.color_mode)) col = toHex(a.rgb_color);
  else if (a.color_temp_kelvin) col = kel(a.color_temp_kelvin);
  else if (a.color_temp) col = kel(1e6 / a.color_temp);
  else col = kel(2700);
  // a tap waits for Home Assistant: the room page's own override (hv-rooms setLight) shows at once
  return { on, una, bri, col, plug };
}
function dayLight(ctx) {
  const sun = ctx.hass?.states?.["sun.sun"];
  const el = +sun?.attributes?.elevation;
  if (Number.isFinite(el)) return clamp((el + 4) / 16, 0, 1);
  const h = new Date().getHours();
  return h >= 8 && h < 16 ? 1 : h >= 7 && h < 18 ? 0.5 : 0;
}
function lampSvg(V, M, L, S) {
  const P = V.P, s = V.s, k = L.k;
  const LON = "#FFF3DA", LOFF = "#E4DED2", LUN = "#CFC8BC";
  const sh = S.on ? mix(LON, S.col, 0.18) : S.una ? LUN : LOFF;
  const gl = S.on ? mix(S.col, "#FFFFFF", 0.2 + 0.4 * (S.bri / 100)) : S.una ? "#9A9387" : "#B3AA9B";
  const op = S.una ? { o: 0.8, s: "#B4474C", w: 1, da: "2 2" } : {};
  if (L.wall) {
    const A = (d, f, o2) => pth(d, f, { ve: 1, ...o2 });
    if (k === "strip") {
      if (L.tv) {
        const t = L.tv;
        return A(rectM(t.a0 - 0.05, t.z0 - 0.05, t.a1 + 0.05, t.z1 + 0.05), "none", { s: S.on ? lite(S.col, 0.3) : S.una ? "#B4474C" : "#9A9387", w: S.on ? 3 : 1.5, da: S.on ? "" : "3 3", o: S.on ? 0.95 : 0.7 });
      }
      return A(`M${fm(L.a0)} ${fm(L.za)}H${fm(L.a1)}`, "none", { s: S.on ? lite(S.col, 0.35) : S.una ? "#B4474C" : "#A39A8C", w: S.on ? 3 : 1.6, da: S.on ? "" : "3 3" });
    }
    if (k === "garland") {
      let o = A(`M${fm(L.a0 - 0.1)} ${fm(L.za + 0.05)}Q${fm((L.a0 + L.a1) / 2)} ${fm(L.za - 0.15)} ${fm(L.a1 + 0.1)} ${fm(L.za + 0.05)}`, "none", { s: "#5E5548", w: 1 });
      for (let a = L.a0; a <= L.a1 + 0.01; a += (L.a1 - L.a0) / 8) {
        const t2 = (a - L.a0) / (L.a1 - L.a0 || 1), z = L.za + 0.05 - 0.19 * 4 * t2 * (1 - t2);
        o += pth(circM(a, z, 0.035), S.on ? lite(S.col, 0.35) : S.una ? "#C9A0A0" : "#B3AA9B");
      }
      return o;
    }
    if (k === "ind") return pth(circM(L.a, L.za, 0.09), "#F4F2EC", { s: "#C9C2B6", w: 1, ve: 1 }) + pth(circM(L.a, L.za, 0.025), S.on ? "#6EE7B7" : "#8A8478");
    // a wall lamp: a plate and a cone shade
    return pth(rectM(L.a - 0.05, L.za - 0.12, L.a + 0.05, L.za + 0.06), "#3A3640") + pth(`M${fm(L.a - 0.15)} ${fm(L.za - 0.04)}L${fm(L.a + 0.15)} ${fm(L.za - 0.04)}L${fm(L.a + 0.08)} ${fm(L.za + 0.14)}L${fm(L.a - 0.08)} ${fm(L.za + 0.14)}Z`, sh, { ...op, ve: 1 }) + pth(rectM(L.a - 0.13, L.za - 0.08, L.a + 0.13, L.za - 0.04), gl);
  }
  if (L.floorStrip) {
    const len = L.len || 1, half = len / 2;
    const d = L.dirX === false ? `M${fm(L.x)} ${fm(L.y - half)}V${fm(L.y + half)}` : `M${fm(L.x - half)} ${fm(L.y)}H${fm(L.x + half)}`;
    return lnM(d, S.on ? lite(S.col, 0.35) : S.una ? "#B4474C" : "#A39A8C", S.on ? 3 : 1.6, { da: S.on ? "" : "3 3" });
  }
  const { x, y } = L;
  if (k === "pendant") {
    const zb = L.zb || 1.95, c = P(x, y, zb), t0 = P(x, y, HW + 0.5), w = 0.24 * s;
    return pth(seg(t0, [c[0], c[1] - w * 0.9]), "none", { s: "#6B6478", w: 1.1, o: 0.75 }) + pth(`M${f1(c[0] - w)} ${f1(c[1])}Q${f1(c[0])} ${f1(c[1] - 1.5 * w)} ${f1(c[0] + w)} ${f1(c[1])}Z`, sh, op) + pth(ell(c[0], c[1], w * 0.62, w * 0.2), gl, { o: S.una ? 0.8 : 1 });
  }
  if (k === "ceiling") {
    const c = P(x, y, HW - 0.04), r = 0.26 * s;
    return pth(`M${f1(c[0] - r)} ${f1(c[1])}Q${f1(c[0])} ${f1(c[1] + 0.32 * r)} ${f1(c[0] + r)} ${f1(c[1])}Z`, sh, op) + pth(ell(c[0], c[1] + 0.06 * r, r * 0.66, r * 0.16), gl);
  }
  if (k === "spot") {
    const c = P(x, y, HW - 0.08), r0 = 0.09 * s;
    return pth(seg([c[0], c[1] - 0.14 * s], [c[0], c[1] - 0.03 * s]), "none", { s: "#3A3640", w: 1.4 }) + pth(ell(c[0], c[1], r0, r0 * 0.55), "#2E2B33", op) + pth(ell(c[0], c[1] + 1, r0 * 0.7, r0 * 0.35), gl);
  }
  if (k === "floor") {
    const b = P(x, y, 0), t = P(x, y, 1.38), w0 = 0.1 * s, w1 = 0.2 * s, hh = 0.26 * s;
    return pth(ell(b[0], b[1], 0.15 * s * 1.22, 0.15 * s * 0.7), "#3A3640") + pth(seg(b, t), "none", { s: "#4A4552", w: 1.8 }) + pth(`M${f1(t[0] - w0)} ${f1(t[1] - hh)}L${f1(t[0] + w0)} ${f1(t[1] - hh)}L${f1(t[0] + w1)} ${f1(t[1])}L${f1(t[0] - w1)} ${f1(t[1])}Z`, sh, op) + pth(ell(t[0], t[1], w1, w1 * 0.28), gl);
  }
  // table lamp / bulb (night light): on its surface, else on its own small side table
  const z0 = L.z0 ?? 0.52;
  let o = "";
  if (L.side) o += cyl(V, x, y, 0.2, 0, 0.5, lite(M.mat.wood, 0.1), dark(M.mat.wood, 0.25));
  const b = P(x, y, z0);
  if (k === "bulb") {
    const c = P(x, y, z0 + 0.14);
    return o + pth(ell(b[0], b[1], 0.07 * s, 0.035 * s), "#CFC8BA") + pth(seg(b, [c[0], c[1] + 0.06 * s]), "none", { s: "#BFB6A6", w: 1.4 }) + pth(circ(c[0], c[1], 0.09 * s), S.on ? lite(S.col, 0.4) : sh, op);
  }
  const t = P(x, y, z0 + 0.3), w = 0.14 * s;
  return o + pth(ell(b[0], b[1], 0.07 * s, 0.035 * s), "#CFC8BA") + pth(seg(b, t), "none", { s: "#BFB6A6", w: 1.6 }) + pth(`M${f1(t[0] - w)} ${f1(t[1])}Q${f1(t[0])} ${f1(t[1] - 1.4 * w)} ${f1(t[0] + w)} ${f1(t[1])}Z`, sh, op) + pth(ell(t[0], t[1], w * 0.7, w * 0.22), gl);
}
/* the TV's screen (in the wall's metres): dark, or what it shows (the picture, its colours, progress) */
function tvSvg(ctx, k, t, i, show) {
  const left = t.side === "w";
  const { a0, a1, z0, z1 } = t;
  const inner = rectM(a0 + 0.03, z0 + 0.03, a1 - 0.03, z1 - 0.03);
  if (!show || !show.on) return pth(inner, "#23242F") + pth(`M${fm(a0 + 0.03)} ${fm(z1 - 0.03)}L${fm(a0 + (a1 - a0) * 0.45)} ${fm(z1 - 0.03)}L${fm(a0 + 0.03)} ${fm(z0 + (z1 - z0) * 0.4)}Z`, "#fff", { o: 0.05 });
  const [c1, c2, c3] = show.cols || ["#5B8CFF", "#8B6CFF", "#141834"];
  const pic = show.pic ? String(show.pic).replace(/"/g, "&quot;") : "";
  // the picture's own frame: 16×9 units, flipped so it stands upright on the wall
  const sw = a1 - a0 - 0.06, shh = z1 - z0 - 0.06;
  const m = left ? `matrix(${fm(-sw / 16)} 0 0 ${fm(-shh / 9)} ${fm(a1 - 0.03)} ${fm(z1 - 0.03)})` : `matrix(${fm(sw / 16)} 0 0 ${fm(-shh / 9)} ${fm(a0 + 0.03)} ${fm(z1 - 0.03)})`;
  return `<g class="rm-tv${show.logo ? " logo" : ""}" data-tvpic="${pic}" style="--tvc1:${c1};--tvc2:${c2};--tvc3:${c3}"><clipPath id="${k}-tvc${i}"><path d="${inner}"/></clipPath><g clip-path="url(#${k}-tvc${i})"><g transform="${m}"><rect width="16" height="9" style="fill:var(--tvc3)"/><circle class="rm-tvb1" cx="4" cy="3" r="4.6" style="fill:var(--tvc1)" opacity=".85"/><circle class="rm-tvb2" cx="12.5" cy="6.5" r="4.6" style="fill:var(--tvc2)" opacity=".85"/>${pic ? `<image class="rm-tvimg" href="${pic}" x="${show.logo ? 5 : 0}" y="${show.logo ? 1.5 : 0}" width="${show.logo ? 6 : 16}" height="${show.logo ? 6 : 9}" preserveAspectRatio="xMidYMid ${show.logo ? "meet" : "slice"}"/>` : ""}${show.prog ? `<rect x=".8" y="8.15" width="14.4" height=".3" rx=".15" fill="rgba(255,255,255,.3)"/><rect x=".8" y="8.15" width="${(14.4 * show.prog.at).toFixed(2)}" height=".3" rx=".15" fill="#fff"/>` : ""}</g></g></g>`;
}

/* ------------------------------------------------------------------ the layers: each transforms the same room */
const ICON = {
  cur: "M4 4h16M6 4c3 5 3 11 0 16M18 4c-3 5-3 11 0 16", tv: "M3 5h18v11H3zM8 20h8", play: "M7 5l12 7-12 7z", pause: "M8 5v14M16 5v14", door: "M6 3h12v18H6zM14 12h.01", smoke: "M4 9h16v4a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM9 12h6",
  motion: "M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4", heat: "M14 14.5V5a2 2 0 0 0-4 0v9.5a4 4 0 1 0 4 0z", air: "M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h8",
  app: "M4 2.5h16v19H4zM4 7h16M12 9.6a4.6 4.6 0 1 0 0 9.2a4.6 4.6 0 1 0 0-9.2", win: "M4 4h16v16H4zM12 4v16M4 12h16", cam: "M3 7h12v10H3zM15 10l6-3v10l-6-3", box: "M5 3h14v18H5zM5 9h14", drop: "M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z",
};
const isOpenSt = (st) => ["on", "open", "opening", "closing"].includes(String(st || "").toLowerCase());

function layerFx(ctx, M, V, B, layer, st, k) {
  const { t } = ctx;
  const { W, D } = M, P = V.P, s = V.s;
  const fxF = [], fxL = [], fxR = [], fxS = [], defs = [], chips = [];
  const fxW = { w: fxL, n: fxR };
  const rg = (id, c, a0, a1) => defs.push(`<radialGradient id="${k}-${id}"><stop offset="0" stop-color="${c}" stop-opacity="${a0}"/><stop offset=".45" stop-color="${c}" stop-opacity="${a1}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`);
  const lg = (id, c, a0) => defs.push(`<linearGradient id="${k}-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity="${a0}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient>`);
  const chip = (x, y, txt, icon, col, aria, act, extra = {}) => chips.push({ x, y, txt, icon, col, aria, act, ...extra });
  const opAt = (o) => {
    const am = (o.a0 + o.a1) / 2;
    return o.side === "w" ? P(0, am, o.z1 + 0.05) : o.side === "n" ? P(am, 0, o.z1 + 0.05) : o.side === "s" ? P(am, D, 0.05) : P(W, am, 0.05);
  };
  const num = (v) => ctx.fmt?.num ? ctx.fmt.num(v, Math.abs(v - Math.round(v)) > 0.05 ? 1 : 0) : String(Math.round(v * 10) / 10);
  let lvl = 0;

  if (layer === "lys") {
    const on = M.lamps.map((L) => ({ L, S: st.lamps[L.i] })).filter((q) => q.S.on);
    // many lamps, or a small room, mustn't burn the picture white
    const nrm = (1 / (1 + 0.09 * Math.max(0, on.length - 3))) * clamp(Math.sqrt((W * D) / 14), 0.5, 1);
    on.forEach(({ L, S }, j) => {
      const b = Math.max(0.06, S.bri / 100), c = mix(S.col, "#FFFFFF", 0.12);
      rg("p" + j, c, (0.55 + 0.4 * b).toFixed(2), (0.18 + 0.3 * b).toFixed(2));
      rg("h" + j, mix(c, "#FFFFFF", 0.35), (0.6 + 0.35 * b).toFixed(2), (0.25 + 0.3 * b).toFixed(2));
      const kf = { pendant: 1, spot: 0.8, ceiling: 1.1, floor: 0.9, table: 0.65, bulb: 0.55, wall: 0.7, garland: 0.5, strip: 0.75, ind: 0.15 }[L.k] || 0.8;
      const Rm = (0.45 + 1.9 * b) * kf, maxR = 2.6, dl = L.i * 90;
      const am = L.a0 != null ? (L.a0 + L.a1) / 2 : L.a;
      const fx0 = L.wall ? (L.wall === "w" ? 0.35 : am) : L.x, fy0 = L.wall ? (L.wall === "w" ? am : 0.35) : L.y;
      fxF.push(pth(circM(fx0, fy0, maxR), `url(#${k}-p${j})`, { c: "iso-pool", st: `transform:scale(${(Rm / maxR).toFixed(3)});opacity:${((0.55 + 0.45 * b) * nrm).toFixed(2)};transition-delay:${dl}ms` }));
      const hit = B.hits.find((h) => h[0] === L.i);
      if ((L.k === "pendant" || L.k === "spot" || L.k === "ceiling") && b > 0.2 && hit) {
        lg("b" + j, c, ((0.16 + 0.24 * b) * nrm * nrm).toFixed(2));
        const fp = P(L.x, L.y, 0), rx = 1.2247 * Rm * 0.55 * s, w1 = 0.12 * s;
        fxS.push(pth(poly([[hit[1] - w1, hit[2]], [hit[1] + w1, hit[2]], [fp[0] + rx, fp[1]], [fp[0] - rx, fp[1]]]), `url(#${k}-b${j})`));
      }
      if (L.k === "strip" && L.wall) {
        // a strip lights its wall
        const A = fxW[L.wall];
        if (A) {
          lg("sw" + j, c, (0.35 + 0.4 * b).toFixed(2));
          const t2 = L.tv;
          if (t2) A.push(pth(rectM(t2.a0 - 0.35, t2.z0 - 0.3, t2.a1 + 0.35, t2.z1 + 0.35), `url(#${k}-h${j})`, { o: (0.5 + 0.5 * b).toFixed(2) }));
          else A.push(pth(rectM(L.a0, L.za - 0.9, L.a1, L.za), `url(#${k}-sw${j})`, { st: "transform:scale(1,-1);transform-box:fill-box;transform-origin:center" }));
        }
      }
      if (hit) {
        const hr = (12 + 30 * b) * (0.55 + 0.45 * nrm) * Math.min(1.3, s / 40) * (L.k === "ind" ? 0.3 : L.k === "garland" ? 1.6 : L.k === "strip" ? 0.6 : 1);
        fxS.push(pth(circ(hit[1], hit[2], hr), `url(#${k}-h${j})`, { o: ((0.5 + 0.5 * b) * (0.5 + 0.5 * nrm)).toFixed(2) }));
      }
    });
    lvl = Math.min(1, on.reduce((a, q) => a + (q.L.k === "ind" ? 0 : Math.max(0.06, q.S.bri / 100) * (q.L.k === "strip" || q.L.k === "garland" ? 0.4 : 1)), 0) / 2.6);
    if (on.length) {
      rg("wash", "#FFB867", ".5", ".22");
      const c = P(W / 2, D / 2, 0.8);
      fxS.push(pth(ell(c[0], c[1], (W + D) * 0.55 * s, (W + D) * 0.33 * s), `url(#${k}-wash)`, { o: (0.1 + 0.18 * lvl).toFixed(2) }));
    }
    // the room's curtains: one chip
    const cov = M.ops.filter((o) => o.covers?.length);
    if (cov.length) {
      const ids = cov.flatMap((o) => o.covers), p0 = Math.round(ids.reduce((a, id) => a + (st.cover[id] ?? 100), 0) / ids.length), at = opAt(cov[0]);
      chip(at[0] - 10, at[1] - 26, p0 >= 85 ? t("Gardiner · åbne") : p0 <= 5 ? t("Gardiner · for") : t("Gardiner · {v} %", { v: p0 }), ICON.cur, "#FFC46B", p0 > 50 ? t("Gardinerne er {v} procent åbne. Tryk for at trække for", { v: p0 }) : t("Gardinerne er {v} procent åbne. Tryk for at trække fra", { v: p0 }), `data-act="r5-cover" data-ids="${escA(ids.join(","))}" data-v="${p0 > 50 ? "close" : "open"}"`, { pressed: p0 > 50 });
    }
    return { fxF, fxL, fxR, fxS, defs, chips, lvl };
  }

  if (layer === "lyd") {
    M.tvs.forEach((tv, i) => {
      const show = st.tv[i];
      const una = !tv.ent || BAD.has(ctx.hass.states[tv.ent]?.state);
      const on = !!show?.on;
      const th = B.things["tv" + i];
      if (isBack(tv.side)) fxW[tv.side].push(pth(rectM(tv.a0 - 0.05, tv.z0 - 0.05, tv.a1 + 0.05, tv.z1 + 0.05), una ? "none" : "rgba(139,108,255,.14)", { s: una ? "#8A86A0" : "#B9A8FF", w: 1.6, da: una ? "4 4" : "", ve: 1 }));
      if (on) {
        rg("tvg", show.cols?.[0] || "#9CC2FF", ".7", ".3");
        fxF.push(pth(circM(tv.side === "n" ? (tv.a0 + tv.a1) / 2 : 0.8, tv.side === "w" ? (tv.a0 + tv.a1) / 2 : 0.8, 1.8), `url(#${k}-tvg)`));
      }
      if (th && tv.ent) {
        const nm = playerName(ctx, tv.ent);
        chip(th.x - 30, th.y - 44, `${nm} · ${una ? t("ikke forbundet") : on ? show.app || show.title || t("tændt") : t("slukket")}`, ICON.tv, una ? "#A7A3BD" : "#B9A8FF", una ? t("{name} svarer ikke", { name: nm }) : on ? t("{name} er tændt. Tryk for at slukke", { name: nm }) : t("{name} er slukket. Tryk for at tænde", { name: nm }), una ? `data-act="r5-more" data-id="${escA(tv.ent)}"` : `data-act="r5-tv" data-id="${escA(tv.ent)}"`, { pressed: on, dim: una });
      }
    });
    const chipped = new Set();
    M.spk.forEach((sp, i) => {
      const th = B.things["sp" + i];
      if (!th || !sp.ent) return;
      const S = st.spk[i] || {};
      if (sp.kind === "tablet") return;
      const vol = S.vol ?? 0, playing = !!S.play, una = !!S.una;
      const Rr = 0.8 + vol * 0.03, cx = th.fx ?? W / 2, cy = th.fy ?? 0.5;
      rg("snd" + i, "#8B6CFF", ".55", ".2");
      fxF.push(pth(circM(cx, cy, Rr), `url(#${k}-snd${i})`, { o: una ? 0.2 : playing ? 1 : 0.55, st: "transition:opacity .8s ease" }));
      ["", " iso-w2", " iso-w3"].forEach((w) => fxF.push(lnM(circM(cx, cy, Rr), "#C9BBFF", 2, { c: playing ? "iso-wave" + w : "", o: playing ? 1 : 0 })));
      fxF.push(lnM(circM(cx, cy, Rr), "#B9A8FF", 1.5, { da: "4 5", o: una ? 0.4 : 1 }));
      if (!playing) [0.35, 0.65].forEach((q) => fxF.push(lnM(circM(cx, cy, Rr * q), "#B9A8FF", 1, { o: 0.45, da: "2 6" })));
      if (chipped.has(sp.ent)) return;
      chipped.add(sp.ent);
      const nm = playerName(ctx, sp.ent);
      chip(th.x - 20, th.y + 12, `${nm} · ${una ? t("ikke forbundet") : playing ? `${t("spiller")} · ${vol}` : `${t("stille")} · ${vol}`}`, playing ? ICON.pause : ICON.play, "#B9A8FF", una ? t("{name} svarer ikke", { name: nm }) : playing ? t("{name} spiller, lydstyrke {v}. Tryk for pause", { name: nm, v: vol }) : t("{name} er stille. Tryk for at spille", { name: nm }), una ? `data-act="r5-more" data-id="${escA(sp.ent)}"` : `data-act="r5-media" data-id="${escA(sp.ent)}"`, { pressed: playing, dim: una });
    });
    return { fxF, fxL, fxR, fxS, defs, chips, lvl };
  }

  if (layer === "tryg") {
    M.ops.forEach((o, i) => {
      const sens = !!o.ent && !!ctx.hass.states[o.ent], S = st.op[i] || {};
      const open = !!S.open, una = sens && S.una;
      const col = !sens ? "#8A86A0" : una ? "#A7A3BD" : open ? "#FFB547" : "#6EE7B7";
      if (isBack(o.side)) fxW[o.side].push(pth(rectM(o.a0, o.z0, o.a1, o.z1), sens && !una ? (open ? "rgba(255,181,71,.2)" : "rgba(47,181,122,.18)") : "none", { s: col, w: 2, da: sens && !una ? "" : "3 4", ve: 1, c: sens ? "iso-ping" : "" }));
      else {
        // a front wall: its opening as a line on the floor's edge
        const d = o.side === "s" ? `M${fm(o.a0)} ${fm(D - 0.03)}H${fm(o.a1)}` : `M${fm(W - 0.03)} ${fm(o.a0)}V${fm(o.a1)}`;
        fxF.push(lnM(d, col, 3, { da: sens ? "" : "3 4", c: sens ? "iso-ping" : "" }));
        if (open) fxF.push(pth(o.side === "s" ? rectM(o.a0, D - 0.9, o.a1, D) : rectM(W - 0.9, o.a0, W, o.a1), "rgba(255,181,71,.16)"));
      }
      if (sens) {
        const at = opAt(o), nm = ctx.name?.(o.ent) || o.name || t(o.kind === "window" ? "Vindue" : "Dør");
        const label = o.kind === "window" ? t("Vindue") : o.kind === "port" ? t("Port") : t("Dør");
        chip(at[0] - 34, at[1] - (isBack(o.side) ? 26 : 14), `${label} · ${una ? t("ikke forbundet") : open ? t("åben") : t("lukket")}`, o.kind === "window" ? ICON.win : ICON.door, open ? "#FFB547" : "#6EE7B7", t("{name} er {state}. Vis den", { name: nm, state: una ? t("ikke forbundet") : open ? t("åben") : t("lukket") }), `data-act="r5-more" data-id="${escA(o.ent)}"`, { warn: open });
      }
    });
    M.devs.forEach((d, i) => {
      const th = B.things["d" + i], S = st.dev[i] || {};
      if ((d.kind === "smoke" || d.kind === "leak") && th) {
        const alarm = !!S.on, col = alarm ? "#FF6B6B" : "#6EE7B7";
        fxS.push(pth(circ(th.x, th.y, 9), alarm ? "rgba(255,107,107,.25)" : "rgba(110,231,183,.16)", { s: col, w: 2, c: "iso-ping" }));
        fxS.push(pth(circ(th.x, th.y, 17), "none", { s: col, w: 1, o: 0.45, c: alarm ? "iso-rip" : "" }));
        if (d.ent) chip(th.x - 40, th.y - 38, d.kind === "smoke" ? (alarm ? t("Røg!") : t("Røg · OK")) : alarm ? t("Vand!") : "OK", d.kind === "smoke" ? ICON.smoke : ICON.drop, col, t("{name} er {state}. Vis den", { name: ctx.name?.(d.ent) || d.name, state: alarm ? "alarm" : "OK" }), `data-act="r5-more" data-id="${escA(d.ent)}"`, { warn: alarm });
      }
      if (d.kind === "camera" || d.kind === "motion") {
        const live = !!S.on;
        if (d.kind === "camera") {
          rg("cone" + i, "#2FB57A", ".45", ".18");
          const cx = clamp(d.x, 0.15, W - 0.15), cy = clamp(d.y, 0.15, D - 0.15), r = Math.min(W, D) * 1.05;
          const a0 = Math.atan2(D / 2 - cy, W / 2 - cx) - 0.6, a1 = a0 + 1.2;
          fxF.push(pth(`M${fm(cx)} ${fm(cy)}L${fm(cx + r * Math.cos(a0))} ${fm(cy + r * Math.sin(a0))}A${fm(r)} ${fm(r)} 0 0 1 ${fm(cx + r * Math.cos(a1))} ${fm(cy + r * Math.sin(a1))}Z`, `url(#${k}-cone${i})`, { s: "#6EE7B7", w: 1.2, da: "3 5", ve: 1, o: 0.8 }));
        } else {
          const zr = [clamp(d.x - 1.5, 0.1, W), clamp(d.y - 1.5, 0.1, D), clamp(d.x + 1.5, 0, W - 0.1), clamp(d.y + 1.5, 0, D - 0.1)];
          fxF.push(pth(rectM(...zr), live ? "rgba(110,231,183,.12)" : "rgba(110,231,183,.05)", { s: "#6EE7B7", w: 1.2, da: "2 5", ve: 1 }));
          if (live) {
            const cx = (zr[0] + zr[2]) / 2, cy = (zr[1] + zr[3]) / 2, rr = Math.min(zr[2] - zr[0], zr[3] - zr[1]) / 2;
            fxF.push(lnM(circM(cx, cy, rr), "#FFD58A", 2, { c: "iso-rip" }) + lnM(circM(cx, cy, rr), "#FFD58A", 2, { c: "iso-rip iso-rip2" }));
          }
        }
        if (th) fxS.push(pth(circ(th.x, th.y, 10), "none", { s: live ? "#FFD58A" : "#6EE7B7", w: 2, c: "iso-ping" }));
        if (th && d.ent) chip(th.x + 6, th.y + 10, live ? (S.ago ? t("Bevægelse · {n} min", { n: S.ago }) : t("Bevægelse · nu")) : `${d.kind === "camera" ? t("Kamera") : t("Bevægelse")} · ${t("roligt")}`, d.kind === "camera" ? ICON.cam : ICON.motion, live ? "#FFD58A" : "#6EE7B7", t("{name} er {state}. Vis den", { name: ctx.name?.(d.ent) || d.name, state: live ? t("Bevægelse · nu") : t("roligt") }), `data-act="r5-more" data-id="${escA(d.ent)}"`, { dot: live });
      }
      if (d.kind === "zone") {
        // motion sensed through the lamps: the floor round the room's table or island, else the room
        const live = !!S.on;
        const tt = /ø\b|island|kokkeno|køkkenø/i.test(`${d.name} ${d.ent}`) ? M.furn.find((f) => f.k === "island") : /spise|dining|bord/i.test(`${d.name} ${d.ent}`) ? M.furn.find((f) => f.k === "table" || f.k === "tround") : null;
        const zr = tt ? [tt.x0 - 0.5, tt.y0 - 0.5, tt.x1 + 0.5, tt.y1 + 0.5] : [0.3, 0.3, W - 0.3, D - 0.3];
        fxF.push(pth(rectM(...zr), live ? "rgba(110,231,183,.12)" : "rgba(110,231,183,.05)", { s: "#6EE7B7", w: 1.2, da: "2 5", ve: 1 }));
        const cx = (zr[0] + zr[2]) / 2, cy = (zr[1] + zr[3]) / 2, rr = Math.min(zr[2] - zr[0], zr[3] - zr[1]) / 2;
        if (live) fxF.push(lnM(circM(cx, cy, rr), "#6EE7B7", 2, { c: "iso-rip" }) + lnM(circM(cx, cy, rr), "#6EE7B7", 2, { c: "iso-rip iso-rip2" }));
        const p = P(cx, cy, 0);
        if (live) chip(p[0] - 50, p[1] - 6, S.ago ? t("Bevægelse · {n} min", { n: S.ago }) : t("Bevægelse · nu"), ICON.motion, "#FFD58A", t("{name} er {state}. Vis den", { name: ctx.name?.(d.ent) || d.name, state: t("Bevægelse · nu") }), `data-act="r5-more" data-id="${escA(d.ent)}"`, { dot: true });
      }
    });
    return { fxF, fxL, fxR, fxS, defs, chips, lvl };
  }

  if (layer === "luft") {
    const cl = st.climate, air = st.air;
    const tc = (v) => (v <= 19 ? "#4FA3FF" : v <= 21 ? mix("#4FA3FF", "#FFC46B", (v - 19) / 2) : mix("#FFC46B", "#FF6A3D", Math.min(1, (v - 21) / 3.5)));
    const cur = cl?.current ?? air?.temp;
    const heating = !!cl && (cl.mode === "heat" || cl.action === "heating") && (cl.target == null || cl.current == null || cl.target > cl.current);
    if (cur != null) {
      fxF.push(pth(rectM(0, 0, W, D), tc(cur), { o: 0.32 }));
      rg("hot", tc(cur + 0.6), ".75", ".35");
      fxF.push(pth(circM(W * 0.5, D * 0.52, Math.max(W, D) * 0.5), `url(#${k}-hot)`, { o: heating ? 0.9 : 0.6 }));
    }
    rg("cold", "#5AA9FF", ".85", ".4");
    M.ops.forEach((o, i) => {
      const S = st.op[i] || {};
      const am = (o.a0 + o.a1) / 2, kk = S.open ? 1 : o.kind === "window" ? 0.5 : o.glass ? 0.4 : 0.25;
      const cx = o.side === "w" ? 0 : o.side === "e" ? W : am, cy = o.side === "n" ? 0 : o.side === "s" ? D : am;
      fxF.push(pth(circM(cx, cy, 0.7 + (o.a1 - o.a0) * 0.6), `url(#${k}-cold)`, { o: kk.toFixed(2) }));
    });
    if (air && (air.hum != null || air.pm25 != null)) {
      rg("haze", "#DDEBFF", ".7", ".3");
      if (air.hum != null) [[0.3, 0.35, 1.3], [0.65, 0.4, 1.5], [0.5, 0.7, 1.2]].forEach((hz) => {
        const c = P(W * hz[0], D * hz[1], 1.3);
        fxS.push(pth(ell(c[0], c[1], hz[2] * 1.4 * s * Math.min(1, (W + D) / 8), hz[2] * 0.45 * s), `url(#${k}-haze)`, { o: (air.hum / 100).toFixed(2) }));
      });
      for (let i = 0; i < Math.min(14, Math.round(air.pm25 || 0)); i++) {
        const c = P(W * (0.15 + ((i * 37) % 70) / 100), D * (0.2 + ((i * 53) % 60) / 100), 0.6 + (i % 4) * 0.35);
        fxS.push(pth(circ(c[0], c[1], 1.6), "#E8F1FF", { c: "iso-rise", st: `animation-delay:${(i * 0.5).toFixed(1)}s`, o: 0.8 }));
      }
      const di = M.devs.findIndex((d) => d.kind === "air"), th = di >= 0 ? B.things["d" + di] : null;
      const good = (air.pm25 == null || air.pm25 < 12) && (air.voc == null || air.voc < 150) && (air.hum == null || (air.hum >= 35 && air.hum <= 60));
      const at = th || P(W * 0.3, D * 0.3, 1.6);
      fxS.push(pth(circ(at.x ?? at[0], (at.y ?? at[1]) - 4, 9), "none", { s: "#9CC2FF", w: 2, c: "iso-ping" }));
      chip((at.x ?? at[0]) - 40, (at.y ?? at[1]) - 46, good ? (air.hum != null ? t("Luft · {h} %", { h: Math.round(air.hum) }) : t("Luft · god")) : t("Luften kan blive bedre"), ICON.air, "#9CC2FF", t("Åbn luften i rummet"), `data-act="r5-open" data-k="klima"`);
    }
    if (heating) [[0.45, 0.5], [0.6, 0.35], [0.3, 0.65]].forEach((w2, i) => {
      const c = P(W * w2[0], D * w2[1], 0.2);
      fxS.push(pth(`M${f1(c[0])} ${f1(c[1])}q-5 -8 0 -16q5 -8 0 -16`, "none", { s: "#FFB08F", w: 2, c: "iso-rise", st: `animation-delay:${i * 1.4}s` }));
    });
    if (cur != null) {
      const c = P(W * 0.5, D * 0.8, 0);
      const txt = cl?.current != null ? `${t("Gulv {t}°", { t: num(cl.current) })}${cl.target != null ? ` · ${heating ? t("varmer") : t("mål {t}°", { t: num(cl.target) })}` : ""}` : `${num(cur)}°`;
      chip(c[0] - 60, c[1] - 14, txt, ICON.heat, "#FF9B73", t("Åbn luften i rummet"), `data-act="r5-open" data-k="klima"`);
    }
    // a window with its own thermometer
    M.ops.forEach((o, i) => {
      const S = st.op[i] || {};
      if (S.temp == null || !isBack(o.side)) return;
      const at = opAt(o);
      chip(at[0] - 26, at[1] - 26, t("Ved vinduet {t}°", { t: num(S.temp) }), ICON.win, "#9CC2FF", t("Ved vinduet {t}°", { t: num(S.temp) }), `data-act="r5-more" data-id="${escA(S.tempId)}"`);
    });
    return { fxF, fxL, fxR, fxS, defs, chips, lvl };
  }

  // app: the room's appliances light up, the rest stays in x-ray
  M.apps.forEach((a, i) => {
    const th = B.things["a" + i], S = st.app[i] || {};
    const bx = a.box || a.bx;
    if (!bx) return;
    const [x0, y0, x1, y1, z0, z1] = bx;
    const una = S.key === "offline" || !a.ent, live = ["run", "scheduled", "paused"].includes(S.key) || a.kind === "fridge" || a.kind === "freezer" ? !una : false;
    const col = una ? "#8A86A0" : S.key === "error" ? "#FF9B73" : "#8DB8F2";
    const g = P((x0 + x1) / 2, y1, 0);
    if (!una) {
      rg("ag" + i, col, live ? ".55" : ".3", ".15");
      fxS.push(pth(ell(g[0], g[1], (Math.max(x1 - x0, y1 - y0) + 0.5) * 0.9 * s, 0.35 * s), `url(#${k}-ag${i})`));
    }
    const o = { s: col, w: 1.6, da: una ? "4 4" : "", ve: 1 };
    fxS.push(pth(poly([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)]), una ? "none" : "rgba(141,184,242,.12)", o));
    fxS.push(pth(poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)]), una ? "none" : "rgba(141,184,242,.16)", o));
    fxS.push(pth(poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)]), una ? "none" : "rgba(141,184,242,.1)", o));
    if (["run", "scheduled"].includes(S.key)) {
      const l = P((x0 + x1) / 2, y1, z1 - 0.08);
      fxS.push(pth(circ(l[0], l[1], 2.6), S.key === "scheduled" ? "#8DB8F2" : "#6EE7B7", { c: "iso-led" }));
    }
    if (th) {
      const nm = a.rec?.name || a.name || "";
      const act = a.id ? `data-act="r5-open" data-k="app:${escA(a.id)}"` : a.ent ? `data-act="r5-more" data-id="${escA(a.ent)}"` : "";
      if (act && (una || live || i < 3)) chip(th.x - 30, th.y - 44, `${nm} · ${S.txt || ""}`, ICON.app, col, t("{name}: {state}. Åbn", { name: nm, state: S.txt || "" }), act, { dim: una });
    }
  });
  return { fxF, fxL, fxR, fxS, defs, chips, lvl };
}

/* The state of everything drawn: lamps, TVs, speakers, openings, sensors, curtains, appliances, climate. */
function stateOf(ctx, room, M, L, layer, lights) {
  const S = ctx.hass.states;
  const st = { lamps: [], tv: [], spk: [], op: [], dev: [], cover: {}, app: [], climate: null, air: null };
  M.lamps.forEach((Lp) => (st.lamps[Lp.i] = lampState(ctx, Lp, L, (lights || []).find((l) => l.id === Lp.id))));
  M.tvs.forEach((t, i) => {
    if (!t.ent || !S[t.ent]) return (st.tv[i] = null);
    try {
      const group = [t.ent, ...M.spk.filter((q) => q.kind === "box" && q.ent && tvLike(ctx, q.ent)).map((q) => q.ent)];
      st.tv[i] = tvShow(ctx, group);
    } catch (err) {
      st.tv[i] = null;
    }
  });
  M.spk.forEach((sp, i) => {
    const s = sp.ent && S[sp.ent];
    st.spk[i] = s ? { play: s.state === "playing", una: BAD.has(s.state), vol: s.attributes?.volume_level != null ? Math.round(s.attributes.volume_level * 100) : 0 } : { una: true, vol: 0 };
  });
  M.ops.forEach((o, i) => {
    const s = o.ent && S[o.ent];
    const lk = o.lock && S[o.lock];
    const tempId = o.ent ? Object.keys(S).find((id) => id.startsWith("sensor.") && S[id].attributes?.device_class === "temperature" && ctx.hass.entities?.[id]?.device_id && ctx.hass.entities[id].device_id === ctx.hass.entities?.[o.ent]?.device_id) : null;
    st.op[i] = { open: s ? isOpenSt(s.state) : false, una: s ? BAD.has(s.state) : false, locked: lk ? lk.state === "locked" : null, temp: tempId && Number.isFinite(+S[tempId].state) ? +S[tempId].state : null, tempId };
    for (const id of o.covers || []) {
      const c = S[id];
      st.cover[id] = c ? (c.attributes?.current_position != null ? +c.attributes.current_position : c.state === "closed" ? 0 : 100) : 100;
    }
  });
  M.devs.forEach((d, i) => {
    const s = d.ent && S[d.ent];
    const on = !!s && (d.kind === "camera" ? ["recording", "streaming"].includes(s.state) : s.state === "on");
    const ago = s && d.kind !== "smoke" ? Math.round((Date.now() - new Date(s.last_changed || 0)) / 60000) : null;
    st.dev[i] = { on, ago: on ? 0 : ago != null && ago < 60 ? ago : null };
  });
  if (layer === "app")
    M.apps.forEach((a, i) => {
      let r = null;
      try {
        r = a.rec ? applStatus(ctx, a.rec) : null;
      } catch (err) {
        r = null;
      }
      if (!r) {
        const s = a.ent && S[a.ent];
        r = !s || BAD.has(s.state) ? { txt: ctx.t("ikke forbundet"), key: "offline" } : { txt: ctx.hass.formatEntityState ? ctx.hass.formatEntityState(s) : s.state, key: /run|wash|dry|clean|brew|heat|cook|on$/i.test(s.state) ? "run" : /delay|sched/i.test(s.state) ? "scheduled" : "other" };
      }
      st.app[i] = r;
    });
  if (layer === "luft") {
    try {
      const c = roomClimate(ctx, room);
      if (c) st.climate = { ...c, action: c.main ? S[c.main]?.attributes?.hvac_action : null };
      st.air = roomAir(ctx, room);
    } catch (err) {
      st.climate = null;
    }
  }
  return st;
}

/* ------------------------------------------------------------------ chips: kept inside the picture and off each other */
function chipsSvg(chips, w, h) {
  const placed = [];
  return chips
    .slice(0, 6)
    .map((c) => {
      const cw = 34 + String(c.txt).length * 6.3 + (c.dot ? 10 : 0);
      let y = clamp(c.y, 10, h - 34), x = clamp(c.x, 8, (y < h * 0.45 ? w - 74 : w - 8) - cw);
      for (let i = 0; i < 6; i++) {
        const hit = placed.find((p) => x < p[0] + p[2] + 4 && x + cw + 4 > p[0] && Math.abs(y - p[1]) < 34);
        if (!hit) break;
        y = hit[1] + 34 > h - 34 ? hit[1] - 34 : hit[1] + 34;
      }
      placed.push([x, y, cw]);
      const ic = `<g transform="translate(${f1(x + 8)} ${f1(y + 7)}) scale(.5833)"><path d="${c.icon}" fill="none" stroke="${c.col}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></g>`;
      return `<g class="iso-chip" ${c.act} role="button" tabindex="0" aria-label="${escA(c.aria)}"${c.pressed != null ? ` aria-pressed="${!!c.pressed}"` : ""}><rect x="${f1(x)}" y="${f1(y - 8)}" width="${f1(cw)}" height="44" fill="transparent"/><g class="iso-cb"><rect x="${f1(x)}" y="${f1(y)}" width="${f1(cw)}" height="28" rx="14" fill="rgba(18,14,34,.82)" stroke="${c.warn ? "#FFB547" : c.col}" stroke-width="1.5"/>${ic}<text x="${f1(x + 27)}" y="${f1(y + 18.2)}" fill="${c.dim ? "#C9C5DA" : "#fff"}">${escA(c.txt)}</text>${c.dot ? `<circle cx="${f1(x + cw - 9)}" cy="${f1(y + 14)}" r="3.5" fill="#FFD58A"/>` : ""}</g></g>`;
    })
    .join("");
}

/* ------------------------------------------------------------------ the svg */
const CSS = `
.iso{display:block;width:100%;height:100%;overflow:visible;font-family:Inter,var(--font-body,system-ui),sans-serif;-webkit-tap-highlight-color:transparent}
.iso .iso-fx{animation:isoIn .7s cubic-bezier(.4,0,.2,1) both}@keyframes isoIn{from{opacity:0}}
.iso .iso-pool{transform-box:fill-box;transform-origin:center;transition:transform .9s cubic-bezier(.4,0,.2,1),opacity .9s ease}
.iso .iso-base,.iso .iso-dim{transition:opacity .8s ease}
.iso .iso-wave{transform-box:fill-box;transform-origin:center;animation:isoWave 4.8s cubic-bezier(.25,.6,.4,1) infinite}.iso .iso-w2{animation-delay:1.6s}.iso .iso-w3{animation-delay:3.2s}
@keyframes isoWave{0%{transform:scale(.08);opacity:0}14%{opacity:.85}100%{transform:scale(1);opacity:0}}
.iso .iso-ping{animation:isoPing 1.5s ease-in-out .5s 2 both}@keyframes isoPing{50%{opacity:.2}}
.iso .iso-rip{transform-box:fill-box;transform-origin:center;animation:isoRip 3.6s cubic-bezier(.2,.6,.35,1) infinite}.iso .iso-rip2{animation-delay:1.8s}
@keyframes isoRip{0%{opacity:0;transform:scale(.15)}18%{opacity:.8}100%{opacity:0;transform:scale(1)}}
.iso .iso-rise{animation:isoRise 7s ease-in-out 3 both}@keyframes isoRise{0%{opacity:0;transform:translateY(6px)}35%{opacity:.85}100%{opacity:0;transform:translateY(-26px)}}
.iso .iso-led{animation:isoLed 1.6s ease-in-out infinite}@keyframes isoLed{0%,100%{opacity:1}50%{opacity:.15}}
.iso .iso-cur{transform-box:fill-box;transition:transform 6s cubic-bezier(.45,0,.55,1)}
.iso .iso-hit,.iso .iso-chip{cursor:pointer;outline:none}
.iso .iso-hit:focus-visible .iso-hr,.iso .iso-chip:focus-visible .iso-cb>rect{stroke:#fff;stroke-width:2.5}
.iso .iso-cb{transform-box:fill-box;transform-origin:center;transition:transform .2s ease}.iso .iso-chip:active .iso-cb{transform:scale(.95)}
.iso .iso-chip text{font-size:11.5px;font-weight:700;letter-spacing:0}
.iso .iso-ring{transform-box:fill-box;transform-origin:center;animation:isoRing 2.4s ease-out infinite}@keyframes isoRing{0%{opacity:.9;transform:scale(.6)}100%{opacity:0;transform:scale(1.6)}}
.iso.still *,.iso.still{animation:none!important;transition:none!important}.iso.still .iso-wave,.iso.still .iso-ring{opacity:0}
@media (prefers-reduced-motion:reduce){.iso *{animation:none!important;transition:none!important}.iso .iso-wave,.iso .iso-ring,.iso .iso-rip{opacity:0}.iso .iso-rise{opacity:.6}}
`;
function fmtAria(ctx, L, S) {
  const { t } = ctx;
  if (S.una) return t("{name}: svarer ikke i Home Assistant", { name: L.name });
  if (S.on) return S.plug ? t("{name}, tændt. Tryk for at slukke", { name: L.name }) : t("{name}, tændt {v} procent. Tryk for at slukke", { name: L.name, v: S.bri });
  return t("{name}, slukket. Tryk for at tænde", { name: L.name });
}

function render(ctx, room, opts = {}) {
  const layer = ["lys", "lyd", "tryg", "luft", "app"].includes(opts.layer) ? opts.layer : "lys";
  const w = Math.max(120, Math.round(opts.w || 390)), h = Math.max(100, Math.round(opts.h || 300));
  const interactive = opts.interactive !== false, still = !!opts.still;
  const k = `iso${String(opts.prefix || "").replace(/[^a-z0-9_-]/gi, "")}-${String(room.id).replace(/[^a-z0-9]/gi, "_")}`;
  const M = modelOf(ctx, room);
  const cover = opts.fit === "cover";
  const V = viewOf(M, w, h, cover);
  const B = baseOf(ctx, M, V, k, cover ? "c" : "");
  const st = stateOf(ctx, room, M, opts.L, layer, LIVE.get(M));
  const FX = layerFx(ctx, M, V, B, layer, st, k);
  const xray = layer !== "lys";
  const m = M.mat;

  // the slots: lamps, TV screens, doors (open or shut), curtains, speakers ringing, appliances' lights
  const dyn = {};
  M.lamps.forEach((Lp) => (dyn["L" + Lp.i] = lampSvg(V, M, Lp, st.lamps[Lp.i])));
  M.tvs.forEach((t, i) => (dyn["T" + i] = tvSvg(ctx, k, t, i, st.tv[i])));
  M.ops.forEach((o, i) => {
    const S = st.op[i];
    if (o.kind !== "window" && S?.open && isBack(o.side)) {
      // the door stands open: a dark gap and its leaf turned into the room (in the wall's plane: a slim parallelogram)
      const wd = o.a1 - o.a0, hingeA = o.hinge === "r" ? o.a1 : o.a0, sg = o.hinge === "r" ? -1 : 1;
      dyn["O" + i] = pth(rectM(o.a0, 0, o.a1, o.z1), "#1B1626") + pth(`M${fm(hingeA)} 0L${fm(hingeA + sg * wd * 0.28)} -0.18L${fm(hingeA + sg * wd * 0.28)} ${fm(o.z1 - 0.18)}L${fm(hingeA)} ${fm(o.z1)}Z`, o.glass ? "#8FA8C8" : "#C9B8A0", { s: "#7D705E", w: 1, ve: 1 });
    }
    if (o.covers?.length) {
      const pos = o.covers.reduce((a, id) => a + (st.cover[id] ?? 100), 0) / o.covers.length;
      const kx = (0.24 + 0.76 * (1 - pos / 100)).toFixed(3), half = (o.a1 - o.a0) / 2 + 0.14;
      dyn["C" + i] = lnM(`M${fm(o.a0 - 0.2)} ${fm(o.z1 + 0.16)}H${fm(o.a1 + 0.2)}`, "#8E8577", 2) + pth(rectM(o.a0 - 0.16, Math.max(0.04, o.z0 - 0.25), o.a0 - 0.16 + half, o.z1 + 0.14), `url(#${k}-fold)`, { c: "iso-cur", st: `transform-origin:left;transform:scaleX(${kx})` }) + pth(rectM(o.a1 + 0.16 - half, Math.max(0.04, o.z0 - 0.25), o.a1 + 0.16, o.z1 + 0.14), `url(#${k}-fold)`, { c: "iso-cur", st: `transform-origin:right;transform:scaleX(${kx})` });
    }
  });
  M.spk.forEach((sp, i) => {
    const S = st.spk[i];
    const th = B.things["sp" + i];
    if (!th || !S) return;
    dyn["S" + i] = S.una ? "" : pth(circ(th.x + 0.06 * V.s, th.y + 0.04 * V.s, 1.4), S.play ? "#6EE7B7" : "#8A86A0") + (S.play && !xray ? `<g class="iso-ring">${pth(ell(th.x, th.y + 6, 0.4 * V.s, 0.14 * V.s), "none", { s: "#C4B5FF", w: 1.4 })}</g>` : "");
  });
  M.apps.forEach((a, i) => {
    const th = B.things["a" + i];
    if (!th) return;
    const s2 = a.ent && ctx.hass.states[a.ent];
    const run = s2 && /run|delayed|program|brew|wash|dry|clean/i.test(s2.state);
    dyn["A" + i] = run ? pth(circ(th.x, th.y + 0.08 * V.s, 1.6), /delay/i.test(s2.state) ? "#8DB8F2" : "#6EE7B7", { c: "iso-led" }) : "";
  });
  const body = B.body.replace(/\u0001(\w+)\u0001/g, (x, id) => dyn[id] || "");

  // daylight in the windows; the room's light level
  const day = dayLight(ctx);
  const sky0 = mix("#34437E", "#8EC5F0", day), sky1 = mix("#151C42", "#D8ECF8", day);
  const bright = xray ? 0.5 : clamp(0.36 + 0.3 * FX.lvl + 0.55 * day, 0.36, 1);
  const sat = xray ? 0.15 : 0.9;
  // brightness × saturation as one colour matrix
  const lr = 0.2126, lgg = 0.7152, lb = 0.0722, sv = sat;
  const mtx = [
    [lr + (1 - lr) * sv, lgg - lgg * sv, lb - lb * sv],
    [lr - lr * sv, lgg + (1 - lgg) * sv, lb - lb * sv],
    [lr - lr * sv, lgg - lgg * sv, lb + (1 - lb) * sv],
  ].map((r) => r.map((v) => (v * bright).toFixed(3)).join(" ") + " 0 0").join(" ") + " 0 0 0 1 0";
  const defs = `<defs>
<radialGradient id="${k}-shadow"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<linearGradient id="${k}-fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m.fl0}"/><stop offset="1" stop-color="${m.fl1}"/></linearGradient>
<linearGradient id="${k}-wl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${m.wl0}"/><stop offset="1" stop-color="${m.wl1}"/></linearGradient>
<linearGradient id="${k}-wr" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${m.wr0}"/><stop offset="1" stop-color="${m.wr1}"/></linearGradient>
<linearGradient id="${k}-sky" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${sky0}"/><stop offset="1" stop-color="${sky1}"/></linearGradient>
<pattern id="${k}-fold" patternUnits="userSpaceOnUse" width=".22" height="3"><rect width=".22" height="3" fill="#EEE3D2"/><rect width=".07" height="3" fill="#D6C4A8"/></pattern>
<filter id="${k}-dim" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${mtx}"/></filter>
<clipPath id="${k}-clipF"><path d="${rectM(0, 0, M.W, M.D)}"/></clipPath>
${FX.defs.join("")}</defs>`;

  // lamp buttons (Lys) and the layer's chips
  let hits = "";
  if (interactive && layer === "lys")
    hits = B.hits
      .map(([i, x, y]) => {
        const Lp = M.lamps[i], S = st.lamps[i];
        if (!Lp || Lp.noent) return "";
        const ring = S.on ? "" : `<circle class="iso-hr" r="12" fill="none" stroke="${S.una ? "rgba(255,150,150,.8)" : "rgba(255,255,255,.72)"}" stroke-width="1.5" stroke-dasharray="3.5 3"/>`;
        const badge = S.una ? `<g transform="translate(9 -10)"><circle r="5.5" fill="#9B3B40" stroke="rgba(28,23,48,.9)" stroke-width="1.5"/><path d="M-2 -2L2 2M2 -2L-2 2" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/></g>` : "";
        return `<g class="iso-hit" data-act="room-lamp" data-id="${escA(Lp.id)}" data-k="${k}" role="button" tabindex="0" aria-pressed="${S.on}" aria-label="${escA(fmtAria(ctx, Lp, S))}" transform="translate(${f1(clamp(x, 22, w - 22))} ${f1(y)})"><circle r="22" fill="transparent"/>${ring}${badge}</g>`;
      })
      .join("");
  const chips = interactive ? chipsSvg(FX.chips, w, h) : "";

  const blend = layer === "lys" ? "mix-blend-mode:screen" : "";
  const data = [V.ox, V.oy, V.s, M.k, ...M.b, M.W, M.D].map((v) => Math.round(v * 1000) / 1000).join(",");
  const tvLit = layer === "lyd" ? M.tvs.map((t, i) => (st.tv[i]?.on && isBack(t.side) ? `<g transform="${t.side === "w" ? V.mL : V.mR}">${dyn["T" + i]}</g>` : "")).join("") : "";
  const svg = `<svg class="iso iso-${layer}${still ? " still" : ""}${xray ? " xray" : ""}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid ${cover ? "slice" : "meet"}" data-room="${escA(room.id)}" data-iso="${data}" data-k="${k}" role="img" aria-label="${escA(ctx.t("{name} som dukkehus", { name: room.name }))}"><style>${CSS}</style>${defs}
<g class="iso-base" filter="url(#${k}-dim)">${body}</g>
<g class="iso-fx" style="${blend}"><g transform="${V.mF}" clip-path="url(#${k}-clipF)">${FX.fxF.join("")}</g><g transform="${V.mL}">${FX.fxL.join("")}</g><g transform="${V.mR}">${FX.fxR.join("")}</g>${FX.fxS.join("")}</g>${tvLit}
${hits ? `<g class="iso-hits">${hits}</g>` : ""}${chips ? `<g class="iso-chips">${chips}</g>` : ""}</svg>`;
  return {
    svg,
    after(el) {
      // TVs that are on get the colours of their picture (read once per picture)
      const root = el?.querySelectorAll ? el : null;
      if (!root) return;
      for (const g of root.querySelectorAll(".iso [data-tvpic]")) {
        const url = g.dataset.tvpic;
        if (!url) continue;
        const info = picInfo(ctx, url);
        if (info?.cols) ["--tvc1", "--tvc2", "--tvc3"].forEach((v, i) => g.style.setProperty(v, info.cols[i]));
        if (info) g.classList.toggle("logo", !!info.logo);
      }
    },
  };
}

/* ------------------------------------------------------------------ API */
export const isoRoom = own("iso", (ctx, room, opts = {}) => {
  try {
    return render(ctx, room, opts);
  } catch (err) {
    console.error("Hverdagsro:", err);
    return { svg: `<svg class="iso" viewBox="0 0 ${opts.w || 390} ${opts.h || 300}" aria-hidden="true"></svg>` };
  }
});
export function isoHas(ctx, room) {
  if (!room || !room.id) return false;
  let look = "";
  try {
    const f = room.page && typeof room.page === "object" ? room.page : {};
    const mine = ctx.me?.room_prefs?.[room.id] || {};
    look = mine.look || f.look || "";
  } catch (err) {
    look = "";
  }
  if (look === "own" && (room.img || hasArt(room))) return false;
  return true;
}
/* A tap on the picture → where on the floor (or at the lamp's height) in the room's plan box, as fractions. */
export function isoPick(svgEl, clientX, clientY, kind = "floor") {
  const d = String(svgEl?.dataset?.iso || "").split(",").map(Number);
  if (d.length < 10 || d.some((v) => !Number.isFinite(v))) return null;
  const [ox, oy, s, k, b0, b1, b2, b3, W, D] = d;
  let X, Y;
  const m = svgEl.getScreenCTM?.();
  if (m) {
    const p = svgEl.createSVGPoint();
    p.x = clientX;
    p.y = clientY;
    ({ x: X, y: Y } = p.matrixTransform(m.inverse()));
  } else {
    const r = svgEl.getBoundingClientRect(), vb = svgEl.viewBox.baseVal;
    X = ((clientX - r.left) / r.width) * vb.width;
    Y = ((clientY - r.top) / r.height) * vb.height;
  }
  const z = { pendant: 1.95, ceiling: HW - 0.1, spot: HW - 0.1, floor: 1.3, table: 1.05, bulb: 0.9, wall: 1.6, strip: 1.6 }[kind] ?? 0;
  const a = (X - ox) / (C * s), bsum = (Y - oy + z * s) / (0.5 * s);
  const x = clamp((a + bsum) / 2, 0.05, W - 0.05), y = clamp((bsum - a) / 2, 0.05, D - 0.05);
  const [px, py] = turnOf(k, [b0, b1, b2, b3]).from(x, y);
  return { x: Math.round(((px - b0) / (b2 - b0 || 1)) * 1000) / 1000, y: Math.round(((py - b1) / (b3 - b1 || 1)) * 1000) / 1000 };
}
/* the kind of a room's lamp as the renderer draws it (for isoPick) */
export function isoLampKind(ctx, room, lampId) {
  try {
    const M = modelOf(ctx, room);
    return M.lamps.find((L) => L.id === lampId)?.k || "floor";
  } catch (err) {
    return "floor";
  }
}

export default { id: "iso", views: {}, acts: {}, inputs: {}, css: "", en: EN };
