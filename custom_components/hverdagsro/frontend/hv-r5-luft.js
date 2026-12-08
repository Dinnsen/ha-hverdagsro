/* Hverdagsro – Rum, the Luft layer (0.32.0, owner: Agent 3). Stub from agent F: the contract is in hv-room5.js. */

/* The layer's icon in the room's top: hidden while has() is false. */
export const LAYER = { key: "luft", name: "Luft", icon: "air", colorVar: "--ly-luft", has: (ctx, room) => false };

/* layer(ctx, room, { layout: "narrow" | "wide", open: (key, arg) => void }) → { html, after?(rootEl) } */
export function layer(ctx, room, opts = {}) {
  return { html: "" };
}

export default { id: "r5-luft", views: {}, acts: {}, inputs: {}, css: "", en: {} };
