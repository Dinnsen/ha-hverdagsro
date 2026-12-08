/* Hverdagsro – Rum, version 5: the room page shell (0.32.0, owner: Agent 1). Stub from agent F.

   THE LAYER CONTRACT (binding for hv-r5-*.js)
   - Each layer file (hv-r5-lys, -lyd, -tryg, -luft, -app) exports
       LAYER = { key, name, icon, colorVar, has(ctx, room) }   key ∈ lys | lyd | tryg | luft | app; colorVar is
                                                               --ly-lys … --ly-app (hv-style2.js); has() false → the
                                                               layer's icon is hidden in the room's top
       layer(ctx, room, { layout: "narrow" | "wide", open: (key, arg) => void }) → { html, after?(rootEl) }
     hv-r5-nu.js exports nuStrip(ctx, room, opts) with the same opts and result.
   - room is a room from hv-roomkit.js allRooms()/findRoom(): a Husbyggeren room or an area pseudo-room
     { id: "area:<area_id>", name, area, rtype } (both after meta()).
   - open(key, arg) asks the shell to open a popup. Keys: stov | klima | elpris | dag | ting | rest | app:<applId> |
     apparater. In html a button does the same with data-act="r5-open" data-k="<key>" (the shell owns that act).
   - Popups are ctx.sheet(html, { cls: "r5-sheet" }), opened through openKey().
   - The rum view is full-bleed while a room is open (views.rum.bleed): the page's own top (logo, menu, profile) lies
     over the room's top; --hv-top is its height.
   - CSS prefixes: shell r5-; Nu/Lys/Lyd/Tryg/Luft/App v5n-/v5l-/v5y-/v5t-/v5f-/v5a-; Ting/Rest/Dag rtg-/rr-/rd-;
     boards/house apb-/ap2-; Elpriser/StartBilligst/Klima ep-/sb-/kl-; Hjem picker hr-. Each module's CSS in its own
     `css`, English texts in its own `en`. Panels use var(--surface)/var(--ink) and --r5-page/--r5-card-shadow.
   - Room data comes from hv-roomkit.js, prices and starting from hv-cheap.js. Cross-module calls are imports only. */
import * as Lys from "./hv-r5-lys.js";
import * as Lyd from "./hv-r5-lyd.js";
import * as Tryg from "./hv-r5-tryg.js";
import * as Luft from "./hv-r5-luft.js";
import * as App from "./hv-r5-app.js";

/* The layers in their order: Lys · Lyd · Tryghed · Luft · Apparater, each with its module ({ LAYER, layer }). */
export const R5_LAYERS = [Lys, Lyd, Tryg, Luft, App].map((m) => ({ ...m.LAYER, layer: m.layer }));

/* The whole room page for a room id ("" until it is built: the room page of 0.31.0 stays meanwhile). */
export function roomShell(ctx, roomId) {
  return "";
}

/* Open one of the popups (see the keys above) for the room; null while there is nothing to open. */
export function openKey(ctx, room, key) {
  return null;
}

export default { id: "room5", views: {}, acts: {}, inputs: {}, css: "", en: {} };
