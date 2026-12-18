/* Hverdagsro – a robot vacuum to single rooms (0.64.0): iRobot robots with a map (Home Assistant's roomba integration).
   The robot knows its rooms only by number; Hverdagsro reads the numbers it has shown (roomba.py: its map, its
   schedules and its last start, e.g. a room started in the iRobot app) and the family links each number to a room of
   Hverdagsro (settings.roomba: robot → room id → numbers). Then a room can be cleaned from the robot's board, the
   room's Apparater layer and the + field ("støvsug køkkenet").

     robotOf(ctx, entity)          → { entity_id, rooms, pmaps, regions } | null | undefined (loading)
     linkedRooms(ctx, entity)      → [{ room, regions }] the rooms linked to the robot's numbers
     roomsFor(ctx, roomId)         → [{ entity, regions }] the robots that can clean this room
     cleanRooms(ctx, entity, ids)  → starts the robot on the rooms (Hverdagsro room ids), in that order
     roomsCard(ctx, a)             → the board's section: rooms to clean, and linking the numbers (grown-ups) */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { allRooms } from "./hv-roomkit.js";
import { own } from "./hv-text.js";

const KEY = "apb-roomba";
const info = (ctx) => ctx.load(KEY, () => ctx.hass.callWS({ type: "hverdagsro/roomba/info" }), 60000);
const refresh = (ctx) => {
  if (ctx.cache) delete ctx.cache[KEY];
  info(ctx);
};
let edit = null; // the robot whose numbers are being linked
let busy = null;

export function robotOf(ctx, entity) {
  const r = info(ctx);
  if (r === undefined) return undefined;
  return (r?.robots || []).find((x) => x.entity_id === entity) || null;
}
const links = (ctx, entity) => ctx.data?.settings?.roomba?.[entity] || {};
const roomName = (ctx, id) => allRooms(ctx).find((r) => r.id === id)?.name || "";
export function linkedRooms(ctx, entity) {
  const L = links(ctx, entity);
  const rooms = allRooms(ctx);
  return Object.entries(L)
    .filter(([, regs]) => regs && regs.length)
    .map(([id, regions]) => ({ room: rooms.find((r) => r.id === id), regions }))
    .filter((x) => x.room);
}
export function roomsFor(ctx, roomId) {
  const all = ctx.data?.settings?.roomba || {};
  return Object.entries(all)
    .filter(([entity, L]) => ctx.hass.states[entity] && (L[roomId] || []).length)
    .map(([entity, L]) => ({ entity, regions: L[roomId] }));
}
export async function cleanRooms(ctx, entity, roomIds) {
  const L = links(ctx, entity);
  const regions = [...new Set(roomIds.flatMap((id) => L[id] || []))];
  if (!regions.length) return false;
  try {
    await ctx.hass.callWS({ type: "hverdagsro/roomba/clean", entity_id: entity, regions, ordered: true });
    const names = roomIds.map((id) => roomName(ctx, id)).filter(Boolean);
    ctx.toast(ctx.t("{robot} støvsuger {rooms}", { robot: ctx.name(entity), rooms: names.join(", ") || ctx.t("rummet") }));
    return true;
  } catch (err) {
    console.error("Hverdagsro:", err);
    ctx.toast(err?.code === "no_map" ? ctx.t("Robotten har intet kort over huset endnu") : ctx.t("Robotten kunne ikke startes"));
    return false;
  }
}
async function saveLink(ctx, entity, regionId, roomId) {
  const all = { ...(ctx.data.settings.roomba || {}) };
  const L = {};
  // one number belongs to one room; a room may have several numbers
  for (const [id, regs] of Object.entries(all[entity] || {})) {
    const keep = (regs || []).filter((r) => r !== regionId);
    if (keep.length) L[id] = keep;
  }
  if (roomId) L[roomId] = [...(L[roomId] || []), regionId];
  all[entity] = L;
  await ctx.save("settings", { ...ctx.data.settings, roomba: all });
}

const roomOf = (ctx, entity, regionId) => Object.entries(links(ctx, entity)).find(([, regs]) => (regs || []).includes(regionId))?.[0] || "";
const seenText = (ctx, g) => {
  const bits = [];
  if (g.zone) bits.push(ctx.t("Zone"));
  if (g.last) bits.push(ctx.t("sidste start"));
  if (g.schedule) bits.push(ctx.t("tidsplan"));
  if (g.seen) bits.push(ctx.t("set {when}", { when: ctx.fmt.rel(new Date(g.seen * 1000)) }));
  return bits.join(" · ");
};

/* The board's section for a robot with a map: the rooms to clean (one tap), and – for the grown-ups – the robot's
   room numbers with a room to pick for each and a test run. */
export function roomsCard(ctx, a) {
  const R = robotOf(ctx, a.entity);
  if (R === undefined) return `<section class="rb-card" data-e="${esc(a.entity)}"><div class="rb-h"><b>${esc(ctx.t("Rum"))}</b><span class="t-sub">${esc(ctx.t("Henter robottens kort …"))}</span></div></section>`;
  if (!R || !R.rooms) return `<section class="rb-card" data-e="${esc(a.entity)}" hidden></section>`;
  const linked = linkedRooms(ctx, a.entity);
  const off = ["unavailable", "unknown"].includes(ctx.hass.states[a.entity]?.state);
  const chips = linked.length
    ? `<div class="rb-chips">${linked.map((x) => `<button class="rb-chip" data-act="rb-clean" data-e="${esc(a.entity)}" data-room="${esc(x.room.id)}" ${off || busy ? "disabled" : ""}>${svg("play")}${esc(x.room.name)}</button>`).join("")}</div>`
    : `<p class="t-sub">${esc(ctx.t("Ingen rum endnu. Giv robottens rum et navn herunder."))}</p>`;
  let body = "";
  if (ctx.isParent && (edit === a.entity || !linked.length)) {
    const rooms = allRooms(ctx);
    // the number the app started last first, then the newest seen: that is the room just started in the app
    const order = [...R.regions].sort((x, y) => (y.last ? 1 : 0) - (x.last ? 1 : 0) || (y.seen || 0) - (x.seen || 0) || (parseInt(x.id.replace(/\D/g, ""), 10) || 0) - (parseInt(y.id.replace(/\D/g, ""), 10) || 0));
    const rows = order.map((g) => {
      const cur = roomOf(ctx, a.entity, g.id);
      const shown = g.zone ? "Z" + g.id.slice(1) : g.id;
      return `<div class="rb-row"><span class="rb-n num" ${g.zone ? `title="${esc(ctx.t("Zone"))}"` : ""}>${esc(shown)}</span><div class="rb-m"><select data-in="rb-link" data-e="${esc(a.entity)}" data-r="${esc(g.id)}" aria-label="${esc(ctx.t("Robottens rum {n}", { n: g.id }))}"><option value="">${esc(ctx.t("Vælg rum"))}</option>${rooms.map((r) => `<option value="${esc(r.id)}" ${r.id === cur ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select><small>${esc(seenText(ctx, g))}</small></div><button class="btn soft sm" data-act="rb-try" data-e="${esc(a.entity)}" data-r="${esc(g.id)}" ${off ? "disabled" : ""}>${esc(ctx.t("Prøv"))}</button></div>`;
    }).join("");
    body = `<div class="rb-edit">${rows || `<p class="t-sub">${esc(ctx.t("Robotten har ikke vist sine rum endnu. Start ét rum fra iRobot-appen, så dukker det op her."))}</p>`}</div>`;
  }
  const tools = ctx.isParent ? `<span class="rb-tools"><button class="rb-q" data-act="rb-help" aria-label="${esc(ctx.t("Hvordan?"))}">?</button>${linked.length ? `<button class="btn soft sm" data-act="rb-edit" data-e="${esc(a.entity)}">${esc(edit === a.entity ? ctx.t("Færdig") : ctx.t("Ret rum"))}</button>` : ""}</span>` : "";
  return `<section class="rb-card" data-e="${esc(a.entity)}"><div class="rb-h"><b>${esc(ctx.t("Støvsug et rum"))}</b>${tools}</div>${chips}${body}</section>`;
}

/* The board's section drawn again in place (the board itself only redraws when the robot's state changes). */
function repaint(ctx) {
  const roots = [ctx.root, document];
  for (const root of roots)
    root?.querySelectorAll?.(".rb-card[data-e]").forEach((el) => {
      const tmp = document.createElement("div");
      tmp.innerHTML = roomsCard(ctx, { entity: el.dataset.e });
      if (tmp.firstElementChild) el.replaceWith(tmp.firstElementChild);
    });
}

const acts = {
  "rb-clean": async (el, e, ctx) => {
    if (busy) return;
    busy = el.dataset.room;
    repaint(ctx);
    await cleanRooms(ctx, el.dataset.e, [el.dataset.room]);
    busy = null;
    repaint(ctx);
  },
  "rb-edit": (el, e, ctx) => {
    edit = edit === el.dataset.e ? null : el.dataset.e;
    refresh(ctx);
    repaint(ctx);
  },
  "rb-help": (el, e, ctx) =>
    ctx.toast(ctx.t("Robotten kender kun sine rum som numre. Start hvert rum én gang fra iRobot-appen; det nyeste nummer står øverst her. Vælg så rummet.")),
  // a test run on one of the robot's numbers asks once more: the robot drives off
  "rb-try": async (el, e, ctx) => {
    if (el.dataset.armed !== "1") {
      el.dataset.armed = "1";
      el.textContent = ctx.t("Kør nu?");
      setTimeout(() => {
        if (el.isConnected) {
          el.dataset.armed = "";
          el.textContent = ctx.t("Prøv");
        }
      }, 3500);
      return;
    }
    try {
      await ctx.hass.callWS({ type: "hverdagsro/roomba/clean", entity_id: el.dataset.e, regions: [el.dataset.r] });
      ctx.toast(ctx.t("Robotten kører til rum {n}. Se hvor den kører hen.", { n: el.dataset.r }));
    } catch (err) {
      ctx.toast(ctx.t("Robotten kunne ikke startes"));
    }
  },
};
const inputs = {
  "rb-link": async (el, e, ctx) => {
    if (e.type !== "change") return;
    await saveLink(ctx, el.dataset.e, el.dataset.r, el.value);
    edit = el.dataset.e; // keep the list open while the rooms are being named
    repaint(ctx);
  },
};

const css = `
.rb-card { margin: 14px 0 4px; padding: 14px; border-radius: 18px; background: var(--surface-2); }
.rb-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; } .rb-h b { font-size: 15px; }
.rb-tools { display: flex; align-items: center; gap: 6px; }
.rb-q { width: 44px; height: 44px; border: 0; border-radius: 50%; background: color-mix(in srgb, var(--violet) 14%, transparent); color: inherit; font: inherit; font-weight: 800; cursor: pointer; }
.rb-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.rb-chip { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 14px; border: 0; border-radius: 22px; background: var(--acc, var(--violet)); color: #fff; font: inherit; font-weight: 800; cursor: pointer; }
.rb-chip svg { width: 16px; height: 16px; } .rb-chip:disabled { opacity: .5; cursor: default; }
.rb-edit { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
.rb-row { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 10px; align-items: center; }
.rb-n { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; font-weight: 800; background: var(--surface); }
.rb-m { display: flex; flex-direction: column; gap: 2px; min-width: 0; } .rb-m select { min-height: 44px; } .rb-m small { font-size: 12px; color: var(--muted); }
`;
const en = {
  "{robot} støvsuger {rooms}": "{robot} is cleaning {rooms}", rummet: "the room", "Robotten har intet kort over huset endnu": "The robot has no map of the house yet", "Robotten kunne ikke startes": "The robot could not be started",
  "sidste start": "last start", Zone: "Zone", tidsplan: "schedule", "set {when}": "seen {when}", Rum: "Rooms", "Henter robottens kort …": "Reading the robot's map …",
  "Ingen rum endnu. Giv robottens rum et navn herunder.": "No rooms yet. Give the robot's rooms a name below.", "Robottens rum {n}": "The robot's room {n}", "Vælg rum": "Choose room", Prøv: "Try",
  "Robotten har ikke vist sine rum endnu. Start ét rum fra iRobot-appen, så dukker det op her.": "The robot has not shown its rooms yet. Start one room from the iRobot app and it shows up here.",
  "Hvordan?": "How?", Færdig: "Done", "Ret rum": "Edit rooms", "Støvsug et rum": "Clean a room",
  "Robotten kender kun sine rum som numre. Start hvert rum én gang fra iRobot-appen; det nyeste nummer står øverst her. Vælg så rummet.": "The robot only knows its rooms as numbers. Start each room once from the iRobot app; the newest number is at the top here. Then choose the room.",
  "Kør nu?": "Go now?", "Robotten kører til rum {n}. Se hvor den kører hen.": "The robot is going to room {n}. See where it goes.",
};

roomsCard = own("roomba", roomsCard); // eslint-disable-line no-func-assign

export default { id: "roomba", views: {}, acts, inputs, css, en };
