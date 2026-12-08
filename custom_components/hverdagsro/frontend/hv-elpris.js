/* Hverdagsro – Elpriser ("Kør billigst") and StartBilligst (0.32.0, owner: Agent 3). Stub from agent F.
   Prices and starting come from hv-cheap.js. */

/* openElpriser(ctx, opts): opens the price sheet; null until it is built (the price popup of 0.31.0 stays meanwhile). */
export function openElpriser(ctx, opts = {}) {
  return null;
}
/* startBilligst(ctx, a, { program }) → html of the "start cheapest" block for appliance a ("" until it is built). */
export function startBilligst(ctx, a, opts = {}) {
  return "";
}

export default { id: "elpris", views: {}, acts: {}, inputs: {}, css: "", en: {} };
