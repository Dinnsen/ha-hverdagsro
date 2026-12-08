/* Smoke runs for Elpriser and starting at the cheapest time (0.32.0, owner: Agent 3).
   Run alone: node tests/frontend/smoke.mjs --only price */
const CHEAP = "/custom_components/hverdagsro/frontend/hv-cheap.js";
/* Tapping the price on Hjem opens the price sheet with its chart. */
const PRICE = "(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const root = window.__panel.shadowRoot; const b = root.querySelector('[data-act=en-price]'); if (!b) throw new Error('no price button'); b.click(); await wait(900); const bars = root.querySelectorAll('.sheet .pz-bar, .sheet .pz-chart rect').length; if (!bars) throw new Error('no price chart'); return 'price popup, ' + bars + ' bars'; })()";
/* The quarter-hour prices of the Strømligning sensor, and the cheapest window before 06:00. */
const SLOTS = `(async () => { const C = await import("${CHEAP}"); const ctx = window.__panel.ctx; const slots = C.priceSlots(ctx); if (slots.length < 96) throw new Error("only " + slots.length + " quarters"); if (slots.some((s) => s.kind !== "day")) throw new Error("a forecast among known prices"); const w = C.cheapestWindow(slots, 180, { until: C.nextDeadline(new Date(), ctx) }); if (!w.fits || w.start.getMinutes() % 15) throw new Error("window " + JSON.stringify(w)); return slots.length + " quarters, cheapest " + w.start.toTimeString().slice(0, 5); })()`;
/* Planning the Home Connect dishwasher sends set_program_and_options with a start in; the washer with remote start
   off sends nothing; cancelling presses Stop. (The functions of hv-cheap.js; the sheet's buttons come with Agent 3.) */
const PLAN = `(async () => { const C = await import("${CHEAP}"); const ctx = window.__panel.ctx, calls = window.__panel.hass.__calls; const dish = ctx.data.appliances.find((a) => a.id === "opvask"); const cap = C.startCapability(ctx, dish); if (cap.mode !== "hc" || cap.option !== "start_in" || !cap.programs.length) throw new Error("capability " + JSON.stringify(cap)); const r = await C.planStart(ctx, dish, { start: Date.now() + 3 * 3600e3 }); const sent = calls.find((c) => c.domain === "home_connect" && c.service === "set_program_and_options"); if (!r.ok || !sent || !(sent.data.b_s_h_common_option_start_in_relative > 0)) throw new Error("not planned: " + JSON.stringify(r)); const washer = { id: "vaskhc", entity: "sensor.vaskemaskine_operation_state", kind: "washer" }; const n = calls.length; const w = await C.planStart(ctx, washer, { start: Date.now() + 3600e3 }); if (w.ok || w.reason !== "remote" || calls.slice(n).some((c) => c.type === "call_service")) throw new Error("the washer was started: " + JSON.stringify(w)); await C.cancelPlan(ctx, dish); if (!calls.some((c) => c.domain === "button" && c.service === "press" && c.data.entity_id === "button.opvaskemaskine_stop_program")) throw new Error("not stopped"); return "planned in " + sent.data.b_s_h_common_option_start_in_relative + " s, washer waits for remote start, stopped"; })()`;

export const runs = [
  ["--view", "hjem", "--narrow", "--width", "390", "--wait", "1500", "--eval", PRICE],
  ["--view", "hjem", "--eval", SLOTS],
  ["--view", "apparater", "--eval", PLAN],
];
