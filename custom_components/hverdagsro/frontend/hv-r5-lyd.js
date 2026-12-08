/* Hverdagsro – Rum, the Lyd layer (0.32.0, owner: Agent 1). Stub from agent F: the contract is in hv-room5.js. */

/* The layer's icon in the room's top: hidden while has() is false. */
export const LAYER = { key: "lyd", name: "Lyd", icon: "speaker", colorVar: "--ly-lyd", has: (ctx, room) => false };

/* layer(ctx, room, { layout: "narrow" | "wide", open: (key, arg) => void }) → { html, after?(rootEl) } */
export function layer(ctx, room, opts = {}) {
  return { html: "" };
}

export default { id: "r5-lyd", views: {}, acts: {}, inputs: {}, css: "", en: {} };
