/* Hverdagsro – Selskab's scenes built of the house's rooms and lamps (0.88.0).

   A scene is a look: { light.x: { on, bri 1–100, c } } where c is one of three whites or six colours. A lamp that is
   not in the look is left as it is. Hverdagsro proposes a look for each of the five scenes from the rooms' names
   (living room, dining room, kitchen, hall, and outside the terrace, garden and drive): the bedrooms, bathrooms and
   offices are not touched. "Som lyset er nu" takes the lamps as they are; "Alt slukket" turns them off.
   The rooms are Home Assistant's areas; outside is an area or floor whose name says so. party.look_entities turns the
   look into scene.apply's entities. CSS prefix ps- (in hv-style-party.js). */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";

export const COLS = {
  2200: { hex: "#FFB65C", n: "Stearin", white: true },
  2700: { hex: "#FFCE8F", n: "Varm", white: true },
  4000: { hex: "#FFF4DD", n: "Dagslys", white: true },
  guld: { hex: "#F2B01E", n: "Guld" },
  rod: { hex: "#E5484D", n: "Rød" },
  gron: { hex: "#2FB070", n: "Grøn" },
  lilla: { hex: "#8B6CFF", n: "Lilla" },
  pink: { hex: "#FF4FD8", n: "Pink" },
  bla: { hex: "#4C7DFF", n: "Blå" },
};
const WHITES = ["2200", "2700", "4000"], COLOURS = ["guld", "rod", "gron", "lilla", "pink", "bla"];
/* A colour on a lamp that has none: its nearest white (as party.LOOK_KELVIN). */
const WARM = { guld: "2200", rod: "2200", gron: "2700", lilla: "2700", pink: "2700", bla: "4000" };
const OUT = /have|garden|terrasse|terrace|altan|balkon|patio|indkørsel|indkoersel|carport|driveway|udenfor|\bude\b|outdoor|outside|facade|forhave|baghave|gårdhave/i;
const KIND = [
  ["dining", /spise|dining/i],
  ["kitchen", /køkken|koekken|kitchen|alrum/i],
  ["living", /stue|living|opholds|lounge|tv/i],
  ["entry", /entré|entre|gang|hall|bryggers|vindfang/i],
  ["terrace", /terrasse|terrace|altan|balkon|patio|gårdhave/i],
  ["drive", /indkørsel|indkoersel|carport|driveway|facade|forhave|garage/i],
];
const FEST = ["pink", "lilla", "bla", "rod", "guld", "gron"];
/* Hverdagsro's proposal: per kind of room, the brightness and colour (null: off). Rooms of other kinds are untouched. */
const BUD = {
  Middag: { living: [35, "2200"], dining: [80, "2700"], kitchen: [60, "2700"], entry: [30, "2200"], terrace: [30, "2200"], garden: [20, "2200"], drive: [40, "2700"] },
  Hygge: { living: [40, "2200"], dining: [30, "2200"], kitchen: [20, "2200"], entry: [15, "2200"], terrace: [20, "2200"], garden: [15, "guld"], drive: null },
  // 0.88.3: a list of colours is spread over the room's colour lamps, each lamp its own
  Fest: { living: [100, FEST], dining: [100, FEST], kitchen: [100, FEST], entry: [40, "2700"], terrace: [100, FEST], garden: [100, FEST], drive: [50, "2700"] },
  Nytar: { living: [70, "guld"], dining: [60, "2700"], kitchen: [50, "2700"], entry: [40, "2700"], terrace: [100, "4000"], garden: [100, "4000"], drive: [100, "4000"] },
  Jul: { living: [45, "2200"], dining: [60, "2700"], kitchen: [40, "2200"], entry: [30, "rod"], terrace: [60, ["rod", "gron"]], garden: [60, ["rod", "gron", "guld"]], drive: [40, "2200"] },
};
export const WHY = {
  Middag: "Lyst over bordet, lunt omkring. Ude lyser stien gæsterne ind.",
  Hygge: "Lavt og varmt overalt, som stearinlys. Indkørslen slukker.",
  Fest: "Fuldt lys i mange farver, lampe for lampe. Gangen forbliver hvid, så man kan finde vej.",
  Nytar: "Guld inde. Ude fuldt lys, så alle kan se, når raketterne tændes.",
  Jul: "Varmt inde med rødt i entréen. Ude skiftevis rødt og grønt.",
};

const T = (ctx, s, v) => ctx.t(s, v);
const lampModes = (ctx, id) => ctx.hass?.states[id]?.attributes?.supported_color_modes || [];
export const hasColour = (ctx, id) => lampModes(ctx, id).some((m) => ["hs", "xy", "rgb", "rgbw", "rgbww"].includes(m));
const hasWhite = (ctx, id) => hasColour(ctx, id) || lampModes(ctx, id).includes("color_temp");
const dims = (ctx, id) => lampModes(ctx, id).some((m) => m !== "onoff");
/* A lamp's colour as it can show it. */
export const shown = (ctx, id, c) => (COLS[c]?.white || hasColour(ctx, id) ? c : hasWhite(ctx, id) ? WARM[c] || "2700" : "2700");

/* The house's rooms with lamps: Home Assistant's areas (groups and Hue rooms are left out), inside first. */
export function rooms(ctx) {
  const lights = ctx.entities("light", (s) => !s.attributes?.entity_id && !s.attributes?.is_hue_group && !s.attributes?.lights).filter((id) => !/_group$|^light\.all/.test(id));
  const by = new Map();
  for (const id of lights) {
    const aid = ctx.area(id);
    const area = aid && ctx.hass?.areas?.[aid];
    const key = area ? aid : "_";
    if (!by.has(key)) {
      const floor = area?.floor_id && ctx.hass?.floors?.[area.floor_id]?.name;
      const name = area?.name || T(ctx, "Andre lamper");
      const out = !!area && (OUT.test(name) || (floor && OUT.test(floor)));
      const kind = out ? KIND.find(([k, re]) => ["terrace", "drive"].includes(k) && re.test(name))?.[0] || "garden" : KIND.find(([k, re]) => !["terrace", "drive"].includes(k) && re.test(name))?.[0] || "other";
      by.set(key, { key, name, out, kind, lamps: [] });
    }
    by.get(key).lamps.push(id);
  }
  // the rooms a party uses first (living room, dining room, kitchen, hall; terrace, garden, drive), then the rest
  const order = ["living", "dining", "kitchen", "entry", "terrace", "garden", "drive"];
  const rank = (r) => (order.includes(r.kind) ? order.indexOf(r.kind) : 50);
  return [...by.values()].sort((a, b) => a.out - b.out || (a.key === "_") - (b.key === "_") || rank(a) - rank(b) || a.name.localeCompare(b.name, ctx.locale())).slice(0, 40);
}

/* Hverdagsro's proposal for a scene (Nytår's key is Nytar, as in SCN). */
export function budLook(ctx, scene) {
  const P = BUD[scene] || BUD.Hygge, look = {};
  let n = 0; // across the house, so two rooms side by side don't start on the same colour
  for (const r of rooms(ctx)) {
    if (!(r.kind in P)) continue;
    const v = P[r.kind];
    for (const id of r.lamps) {
      if (!v) {
        look[id] = { on: false, bri: 50, c: "2700" };
        continue;
      }
      const list = Array.isArray(v[1]) ? v[1] : [v[1]];
      // a colour lamp takes the next colour of the list; a lamp without colours its nearest white of the first
      const c = hasColour(ctx, id) ? list[n++ % list.length] : list[0];
      look[id] = { on: true, bri: v[0], c: shown(ctx, id, c) };
    }
  }
  return look;
}
/* The lamps as they are now (the rooms' lamps). */
export function nowLook(ctx) {
  const look = {};
  for (const r of rooms(ctx))
    for (const id of r.lamps) {
      const a = ctx.hass.states[id]?.attributes || {}, on = ctx.hass.states[id]?.state === "on";
      let c = "2700";
      if (on && Array.isArray(a.rgb_color) && ["hs", "xy", "rgb", "rgbw", "rgbww"].includes(a.color_mode)) c = nearest(a.rgb_color);
      else if (on && a.color_temp_kelvin) c = a.color_temp_kelvin < 2450 ? "2200" : a.color_temp_kelvin < 3300 ? "2700" : "4000";
      look[id] = { on, bri: on ? Math.max(1, Math.round(((a.brightness ?? 255) / 255) * 100)) : 50, c };
    }
  return look;
}
function nearest(rgb) {
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  let best = "2700", d = 1e9;
  for (const k of [...WHITES, ...COLOURS]) {
    const [r, g, b] = hex(COLS[k].hex), e = (r - rgb[0]) ** 2 + (g - rgb[1]) ** 2 + (b - rgb[2]) ** 2;
    if (e < d) [best, d] = [k, e];
  }
  return best;
}
export function offLook(ctx) {
  const look = {};
  for (const r of rooms(ctx)) for (const id of r.lamps) look[id] = { on: false, bri: 50, c: "2700" };
  return look;
}

/* A room's summary: lit lamps, their brightness and colour, or off, or untouched. */
function roomSum(ctx, r, look) {
  const ls = r.lamps.map((id) => look[id]).filter(Boolean);
  if (!ls.length) return { state: "skip", c: null };
  const on = ls.filter((l) => l.on);
  if (!on.length) return { state: "off", c: null };
  const bri = Math.round(on.reduce((s, l) => s + l.bri, 0) / on.length);
  // 0.88.2: the room's colour is the one most of its lamps have, a colour before a white (a room of colour lamps
  // with one white dimmer showed the dimmer's white)
  const count = {};
  for (const l of on) count[l.c] = (count[l.c] || 0) + 1 + (COLS[l.c]?.white ? 0 : 0.5);
  const c = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
  // 0.88.3: several colours in the room
  const mix = [...new Set(on.map((l) => l.c).filter((x) => !COLS[x]?.white))];
  return { state: "on", c, bri, n: on.length, mix: mix.length > 1 ? mix : null };
}
export function litRooms(ctx, look) {
  return rooms(ctx).filter((r) => roomSum(ctx, r, look || {}).state === "on").length;
}

/* A small drawing of the house: the rooms inside under the roof, outside on the ground, lit as the look makes them.
   0.88.1: wider, up to three rooms a row, and each name shortened to its tile (they stood on top of each other). */
export function houseSvg(ctx, look, w = 330) {
  const rs = rooms(ctx), inn = rs.filter((r) => !r.out && r.key !== "_").slice(0, 9), out = rs.filter((r) => r.out).slice(0, 3);
  const cols = Math.max(1, Math.min(3, inn.length)), rows = Math.max(1, Math.ceil(inn.length / cols));
  const hx = 30, hw = 270, top = 52, rh = 22, gap = 4, cw = (hw - 8 - gap * (cols - 1)) / cols;
  const H = top + 4 + rows * (rh + gap) + (out.length ? 30 : 8) + 8;
  const fit = (name, ww) => {
    const n = Math.max(3, Math.floor((ww - 8) / 5.4));
    return name.length > n ? name.slice(0, n - 1) + "…" : name;
  };
  const tile = (x, y, ww, hh, r) => {
    const s = roomSum(ctx, r, look || {});
    const c = s.state === "on" ? COLS[s.c]?.hex || "#FFCE8F" : "#3A3552", o = s.state === "on" ? 0.35 + 0.65 * (s.bri / 100) : 0.9;
    const bands = s.mix ? s.mix.slice(0, 6).map((k, i, a) => `<rect x="${(x + (ww * i) / a.length).toFixed(1)}" y="${y}" width="${(ww / a.length + 0.5).toFixed(1)}" height="${hh}" fill="${COLS[k].hex}" opacity="${o.toFixed(2)}"/>`).join("") : "";
    const glow = s.state === "on" ? `<rect x="${x}" y="${y}" width="${ww}" height="${hh}" rx="4" fill="url(#psg)" opacity="${((s.bri / 100) * 0.55).toFixed(2)}"/>` : "";
    return `<rect x="${x}" y="${y}" width="${ww}" height="${hh}" rx="4" fill="${c}" opacity="${o.toFixed(2)}"/>${bands}${glow}<text x="${x + ww / 2}" y="${y + hh / 2 + 3}" text-anchor="middle" font-size="9" font-weight="800" fill="${s.state === "on" ? "#1B1530" : "#9A96AE"}">${esc(fit(r.name, ww))}</text>`;
  };
  let g = "";
  inn.forEach((r, i) => (g += tile(hx + 4 + (i % cols) * (cw + gap), top + 4 + Math.floor(i / cols) * (rh + gap), cw, rh, r)));
  const ground = H - 30;
  const ow = out.length ? (330 - 16 - gap * (out.length - 1)) / out.length : 0;
  out.forEach((r, i) => (g += tile(8 + i * (ow + gap), ground + 6, ow, 18, r)));
  const body = rows * (rh + gap) + 4;
  return `<svg class="ps-house" viewBox="0 0 330 ${H}" width="${w}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><radialGradient id="psg" cx=".5" cy=".35" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="330" height="${H}" rx="14" fill="#1F1B3A"/><circle cx="300" cy="18" r="6" fill="#FFF4DD" opacity=".8"/>${out.length ? `<rect y="${ground}" width="330" height="${H - ground}" fill="#1E2A22"/>` : ""}<path d="M${hx - 8} ${top + 2} L${hx + hw / 2} 14 L${hx + hw + 8} ${top + 2} Z" fill="#2E2A45"/><rect x="${hx}" y="${top}" width="${hw}" height="${body}" fill="#2E2A45"/>${g}</svg>`;
}

/* The builder in the scene's sheet. draft: the look being built; open: the room folded out. */
export function builderHtml(ctx, scene, draft, open, from) {
  const t = (s, v) => T(ctx, s, v);
  const rs = rooms(ctx);
  if (!rs.length) return `<p class="pp-none">${esc(t("Ingen lamper i Home Assistant"))}</p>`;
  const sw = (c, on) => `<span class="ps-sw${on ? " lit" : ""}" style="--c:${COLS[c]?.hex || "#9A96AE"}"></span>`;
  const room = (r) => {
    const s = roomSum(ctx, r, draft);
    const n = r.lamps.length === 1 ? t("1 lampe") : t("{n} lamper", { n: r.lamps.length });
    const sub = `${n} · ${s.state === "on" ? `${s.bri} % · ${s.mix ? t("Flere farver") : t(COLS[s.c]?.n || "")}` : s.state === "off" ? t("slukket") : t("røres ikke")}`;
    const isOpen = open === r.key;
    let html = `<div class="ps-rm${isOpen ? " open" : ""}"><button class="ps-rmb" data-act="ps-room-open" data-room="${esc(r.key)}" aria-expanded="${isOpen}">${s.state === "on" ? (s.mix ? `<span class="ps-sw lit mix" style="--c:${COLS[s.c]?.hex};background:conic-gradient(${s.mix.map((x) => COLS[x].hex).join(",")},${COLS[s.mix[0]].hex})"></span>` : sw(s.c, true)) : `<span class="ps-sw ${s.state}"></span>`}<span><b>${esc(r.name)}</b><small>${esc(sub)}</small></span></button><button class="pp-tg ps-rtg" data-act="ps-room-on" data-room="${esc(r.key)}" aria-pressed="${s.state === "on"}" aria-label="${esc(r.name)}"><i class="pp-tog${s.state === "on" ? " on" : ""}"></i></button></div>`;
    // 0.88.1: the whole room's brightness at once
    if (s.state === "on" && r.lamps.some((id) => dims(ctx, id))) html += `<label class="ps-bri ps-rbri">${svg("sun")}<input type="range" min="1" max="100" value="${s.bri}" data-in="ps-rbri" data-room="${esc(r.key)}" style="--c:${COLS[s.c]?.hex}" aria-label="${esc(t("Lysstyrke i {room}", { room: r.name }))}"><b class="num">${s.bri} %</b></label>`;
    if (isOpen) {
      html += `<div class="ps-lamps">${r.lamps
        .map((id) => {
          const l = draft[id] || { on: false, bri: 50, c: "2700" }, inLook = !!draft[id];
          const swatches = !dims(ctx, id) || !hasWhite(ctx, id) ? "" : `<div class="ps-cols">${WHITES.map((c) => `<button class="ps-c${l.c === c ? " on" : ""}" data-act="ps-lc" data-id="${esc(id)}" data-c="${c}" style="--c:${COLS[c].hex}" aria-label="${esc(t(COLS[c].n))}" aria-pressed="${l.c === c}"></button>`).join("")}${hasColour(ctx, id) ? `<i></i>${COLOURS.map((c) => `<button class="ps-c${l.c === c ? " on" : ""}" data-act="ps-lc" data-id="${esc(id)}" data-c="${c}" style="--c:${COLS[c].hex}" aria-label="${esc(t(COLS[c].n))}" aria-pressed="${l.c === c}"></button>`).join("")}` : ""}</div>`;
          return `<div class="ps-lp${inLook && l.on ? "" : " dim"}"><b>${esc(ctx.name(id).replace(new RegExp(`^${r.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*`, "i"), "") || ctx.name(id))}</b><button class="pp-tg ps-ltg" data-act="ps-lon" data-id="${esc(id)}" aria-pressed="${inLook && l.on}"><i class="pp-tog${inLook && l.on ? " on" : ""}"></i></button>
            ${dims(ctx, id) ? `<label class="ps-bri">${svg("sun")}<input type="range" min="1" max="100" value="${l.bri}" data-in="ps-bri" data-id="${esc(id)}" style="--c:${COLS[l.c]?.hex}" aria-label="${esc(t("Lysstyrke"))}"><b class="num">${l.bri} %</b></label>` : ""}${swatches}</div>`;
        })
        .join("")}${r.lamps.some((id) => draft[id]) ? `<button class="ps-skip" data-act="ps-room-skip" data-room="${esc(r.key)}">${esc(t("Rør ikke {room}", { room: r.name }))}</button>` : ""}</div>`;
    }
    return html;
  };
  const inn = rs.filter((r) => !r.out), out = rs.filter((r) => r.out);
  return `<div class="ps-hero">${houseSvg(ctx, draft, 400)}</div><p class="pp-p">✦ ${esc(t(WHY[scene] || ""))}</p>
    <div class="pp-chips ps-from">${[["bud", "Hverdagsros bud", "sparkle"], ["now", "Som lyset er nu", "eye"], ["off", "Alt slukket", "power"]].map(([v, n, ic]) => `<button class="pp-chip${from === v ? " on" : ""}" data-act="ps-from" data-v="${v}">${svg(ic)}${esc(t(n))}</button>`).join("")}</div>
    ${inn.length ? `<div class="pp-k ps-g">${svg("home")}${esc(t("Inde"))}</div><div class="ps-rooms">${inn.map(room).join("")}</div>` : ""}
    ${out.length ? `<div class="pp-k ps-g">${svg("tree")}${esc(t("Ude"))}</div><div class="ps-rooms">${out.map(room).join("")}</div>` : ""}`;
}
export const css = `
.ps-hero { border-radius: 16px; overflow: hidden; margin-bottom: 8px; }
.ps-hero svg, .ps-house { display: block; width: 100%; height: auto; }
.ps-from .ic { width: 13px; height: 13px; }
.ps-g { display: flex; align-items: center; gap: 6px; }
.ps-g .ic { width: 14px; height: 14px; }
.ps-rooms { border-radius: 16px; background: var(--surface-2); overflow: hidden; }
.ps-rm { display: grid; grid-template-columns: minmax(0,1fr) auto; align-items: center; }
.ps-rm + .ps-rm, .ps-lamps + .ps-rm, .ps-rbri + .ps-rm { border-top: 1px solid var(--line); }
.ps-rbri { padding: 0 14px 12px 58px; }
.ps-rmb { display: grid; grid-template-columns: 34px minmax(0,1fr); gap: 12px; align-items: center; padding: 10px 0 10px 12px; border: 0; background: none; color: var(--ink); text-align: left; font: inherit; cursor: pointer; min-width: 0; }
.ps-rmb b { font-size: 15px; } .ps-rmb small { display: block; color: var(--muted); font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ps-rtg, .ps-ltg { width: auto; padding: 0 12px; border-top: 0 !important; }
.ps-sw { width: 34px; height: 34px; border-radius: 50%; background: var(--c); position: relative; }
.ps-sw.lit::after { content: ""; position: absolute; inset: -5px; border-radius: 50%; background: radial-gradient(circle, var(--c) 0, transparent 70%); opacity: .55; }
.ps-sw.off { background: transparent; box-shadow: inset 0 0 0 2px var(--line); }
.ps-sw.skip { background: repeating-linear-gradient(45deg, var(--line) 0 3px, transparent 3px 7px); }
.ps-lamps { background: var(--surface); padding: 4px 12px 10px; border-top: 1px solid var(--line); }
.ps-lp { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 6px 10px; align-items: center; padding: 8px 0; }
.ps-lp + .ps-lp { border-top: 1px solid var(--line); }
.ps-lp > b { font-size: 14px; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ps-lp.dim .ps-bri, .ps-lp.dim .ps-cols { opacity: .45; }
.ps-bri { grid-column: 1 / -1; display: grid; grid-template-columns: 18px minmax(0,1fr) 44px; gap: 8px; align-items: center; color: var(--muted); font-size: 12.5px; }
.ps-bri .ic { width: 16px; height: 16px; }
.ps-bri input { width: 100%; accent-color: var(--c); }
.ps-cols { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
.ps-cols i { width: 1px; height: 20px; background: var(--line); margin: 0 2px; }
.ps-c { width: 28px; height: 28px; border: 0; border-radius: 50%; background: var(--c); box-shadow: inset 0 0 0 1px rgba(0,0,0,.1); cursor: pointer; padding: 0; }
.ps-c.on { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--violet, #6E4AFF); }
.ps-skip { margin-top: 6px; border: 0; background: none; color: var(--violet, #6E4AFF); font: 800 13px var(--font-body, inherit); cursor: pointer; padding: 6px 0; }
.ps-try { background: linear-gradient(135deg, #FFE6A8, #FFB54D) !important; color: #3A2206 !important; }
.pp-srow .ps-house { width: 96px; border-radius: 10px; }
.pp-srow.ps-r { grid-template-columns: 96px minmax(0,1fr) 16px; }
.ps-old { display: flex; align-items: center; gap: 8px; margin: 6px 0 0; font-size: 12.5px; color: var(--muted); font-weight: 600; }
`;
