/* Hverdagsro – Hjem: the room picker ("Rum" tab, the rum view without a room) and "Her nu" (0.32.0, owner: Agent 4).
   Stub from agent F. Until roomPicker returns html, hv-rooms.js shows a plain list of the rooms. */

/* The full-bleed room picker: "" until it is built. */
export function roomPicker(ctx) {
  return "";
}
/* The room this screen is most likely in right now: { room, why } or null. */
export function hereNow(ctx) {
  return null;
}
/* The rooms in the picker's order (ids), for previous/next in a room. */
export function roomOrder(ctx) {
  return [];
}

export default { id: "hjemrum", views: {}, acts: {}, inputs: {}, css: "", en: {} };
