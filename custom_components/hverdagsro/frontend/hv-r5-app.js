/* Hverdagsro – Rum, the Apparater layer (0.32.0, owner: Agent 2). Stub from agent F: the contract is in hv-room5.js. */

/* The layer's icon in the room's top: hidden while has() is false. */
export const LAYER = { key: "app", name: "Apparater", icon: "plug", colorVar: "--ly-app", has: (ctx, room) => false };

/* layer(ctx, room, { layout: "narrow" | "wide", open: (key, arg) => void }) → { html, after?(rootEl) } */
export function layer(ctx, room, opts = {}) {
  return { html: "" };
}

export default { id: "r5-app", views: {}, acts: {}, inputs: {}, css: "", en: {} };
