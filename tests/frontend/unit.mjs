/* Unit tests for the pure helpers of the panel (no browser): prices in quarter hours, the cheapest window, starting
   appliances (hv-cheap.js) and the room kit's counting (hv-roomkit.js). Run: node tests/frontend/unit.mjs
   The clock is Copenhagen's (summer time on 29 March and 25 October 2026). */
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

if (process.env.TZ !== "Europe/Copenhagen") {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: "inherit", env: { ...process.env, TZ: "Europe/Copenhagen" } });
  process.exit(r.status ?? 1);
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FE = (f) => pathToFileURL(path.join(ROOT, "custom_components/hverdagsro/frontend", f)).href;
const C = await import(FE("hv-cheap.js"));
const Kit = await import(FE("hv-roomkit.js"));
const Mock = await import(pathToFileURL(path.join(ROOT, "tests/frontend/mock-hass.js")).href);

let failed = 0, passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`ok   ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL ${name}\n     ${String(err?.stack || err).split("\n").slice(0, 4).join("\n     ")}`);
  }
}

const Q = 15 * 60e3;
const L = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi); // local time
const hm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
/* A fake ctx with one price sensor. */
const ctxWith = (attrs, extra = {}) => ({
  data: { settings: { price: "sensor.p", ...(extra.settings || {}) } },
  hass: { states: { "sensor.p": { entity_id: "sensor.p", state: "1", attributes: attrs }, ...(extra.states || {}) }, entities: extra.entities || {} },
});
/* Hourly {hour, price} for the local day `day` (Date at midnight), price = f(hour index). */
const hourly = (day, f) => {
  const out = [];
  const end = +new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  for (let t = +day, i = 0; t < end; t += 3600e3, i++) out.push({ hour: new Date(t).toISOString(), price: f(i, new Date(t)) });
  return out;
};
const quarterly = (day, f) => {
  const out = [];
  const end = +new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  for (let t = +day; t < end; t += Q) out.push({ price: f(new Date(t)), start: new Date(t).toISOString(), end: new Date(t + Q).toISOString() });
  return out;
};

/* ------------------------------------------------------------------ priceSlots */
test("priceSlots: hourly prices become four quarters each", () => {
  const now = L(2026, 12, 8, 14, 7);
  const ctx = ctxWith({ raw_today: hourly(L(2026, 12, 8), (i) => i / 10), raw_tomorrow: hourly(L(2026, 12, 9), (i) => 3 + i / 10) });
  const s = C.priceSlots(ctx, { now, evp: null });
  assert.equal(s.length, 192);
  assert.ok(s.every((x) => x.kind === "day" && x.end - x.at === Q));
  assert.deepEqual(s.slice(4, 8).map((x) => x.p), [0.1, 0.1, 0.1, 0.1]);
  assert.equal(hm(s[5].at), "01:15");
  assert.equal(s[96].p, 3);
});
test("priceSlots: Strømligning's 15-minute prices are kept as they are", () => {
  const now = L(2026, 12, 8, 9);
  const ctx = ctxWith({ prices: [...quarterly(L(2026, 12, 8), (d) => d.getHours() + d.getMinutes() / 100), ...quarterly(L(2026, 12, 9), () => 9)] });
  const s = C.priceSlots(ctx, { now, evp: null });
  assert.equal(s.length, 192);
  const at = s.find((x) => hm(x.at) === "13:45" && x.at.getDate() === 8);
  assert.equal(at.p, 13.45);
});
test("priceSlots: a price list of plain numbers, and quarters without an end", () => {
  const now = L(2026, 12, 8, 9);
  const nums = C.priceSlots(ctxWith({ today: Array.from({ length: 24 }, (_, i) => i), tomorrow: Array.from({ length: 96 }, (_, i) => 100 + i) }), { now, evp: null });
  assert.equal(nums.length, 192);
  assert.equal(nums[95].p, 23);
  assert.equal(nums[97].p, 101);
  const noEnd = C.priceSlots(ctxWith({ prices: quarterly(L(2026, 12, 8), (d) => d.getMinutes()).map(({ price, start }) => ({ price, start })) }), { now, evp: null });
  assert.equal(noEnd.length, 96);
  assert.deepEqual(noEnd.slice(0, 4).map((x) => x.p), [0, 15, 30, 45]);
});
test("priceSlots: a known price beats the forecast, and the forecast fills in after it", () => {
  const now = L(2026, 12, 8, 14);
  const fc = [...hourly(L(2026, 12, 8), () => 50), ...hourly(L(2026, 12, 9), () => 60)];
  const s = C.priceSlots(ctxWith({ raw_today: hourly(L(2026, 12, 8), () => 1), forecast: fc }), { now, evp: null });
  assert.equal(s.length, 192);
  assert.ok(s.slice(0, 96).every((x) => x.kind === "day" && x.p === 1));
  assert.ok(s.slice(96).every((x) => x.kind === "fc" && x.p === 60));
});
test("priceSlots: a forecast sensor of the same integration", () => {
  const now = L(2026, 12, 8, 14);
  const ctx = ctxWith({ prices: quarterly(L(2026, 12, 8), () => 2) }, { states: { "sensor.p_forecast": { entity_id: "sensor.p_forecast", state: "1", attributes: { prices: quarterly(L(2026, 12, 9), () => 4) } } }, entities: { "sensor.p": { platform: "stromligning" }, "sensor.p_forecast": { platform: "stromligning" } } });
  const s = C.priceSlots(ctx, { now, evp: null });
  assert.equal(s.length, 192);
  assert.equal(s[100].kind, "fc");
  assert.equal(s[100].p, 4);
});
test("priceSlots: EV Planner's prices when there is no price sensor", () => {
  const now = L(2026, 12, 8, 14);
  const evp = { prices: Array.from({ length: 10 }, (_, i) => ({ start: new Date(+L(2026, 12, 8, 14) + i * 3600e3).toISOString(), price: i })) };
  const s = C.priceSlots({ data: { settings: {} }, hass: { states: {} } }, { now, evp });
  assert.equal(s.length, 40);
  assert.equal(s[39].p, 9);
  assert.deepEqual(C.priceSlots({ data: { settings: {} }, hass: { states: {} } }, { now, evp: null }), []);
});
test("priceSlots: summer time – 23 and 25 hours in a day", () => {
  const spring = C.priceSlots(ctxWith({ today: Array.from({ length: 23 }, (_, i) => i) }), { now: L(2026, 3, 29, 12), evp: null });
  assert.equal(spring.length, 92);
  assert.equal(hm(spring[8].at), "03:00"); // 02:00 does not exist
  assert.equal(spring[8].p, 2);
  const autumn = C.priceSlots(ctxWith({ raw_today: hourly(L(2026, 10, 25), (i) => i) }), { now: L(2026, 10, 25, 12), evp: null });
  assert.equal(autumn.length, 100);
  assert.deepEqual([autumn[8], autumn[12]].map((x) => hm(x.at)), ["02:00", "02:00"]); // 02:00 comes twice
  assert.deepEqual([autumn[8].p, autumn[12].p], [2, 3]);
});

/* ------------------------------------------------------------------ deadlines */
test("nextDeadline: today before 06:00, tomorrow after it, and the family's own time", () => {
  assert.equal(+C.nextDeadline(L(2026, 12, 8, 2), "06:00"), +L(2026, 12, 8, 6));
  assert.equal(+C.nextDeadline(L(2026, 12, 8, 6), "06:00"), +L(2026, 12, 9, 6));
  assert.equal(+C.nextDeadline(L(2026, 12, 8, 19, 40)), +L(2026, 12, 9, 6));
  assert.equal(+C.nextDeadline(L(2026, 12, 8, 19, 40), "07.30"), +L(2026, 12, 9, 7, 30));
  assert.equal(+C.nextDeadline(L(2026, 12, 8, 19, 40), { data: { settings: { cheap_until: "05:15" } } }), +L(2026, 12, 9, 5, 15));
  assert.equal(C.cheapUntil({ data: { settings: {} } }), "06:00");
  assert.equal(+C.nextDeadline(L(2026, 3, 28, 22), "06:00"), +L(2026, 3, 29, 6)); // a night of 7 hours
});

/* ------------------------------------------------------------------ cheapestWindow */
// Tonight and tomorrow: dear in the evening, cheapest 02:00–04:00.
const night = (d) => {
  const h = d.getHours() + d.getMinutes() / 60;
  return h >= 2 && h < 4 ? 0.5 : h >= 17 && h < 21 ? 3 : 1.5;
};
const nightSlots = (day) => C.priceSlots(ctxWith({ prices: [...quarterly(day, night), ...quarterly(new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1), night)] }), { now: day, evp: null });
test("cheapestWindow: across midnight to the cheapest hours before 06:00", () => {
  const slots = nightSlots(L(2026, 12, 8));
  const now = L(2026, 12, 8, 19, 40);
  const w = C.cheapestWindow(slots, 120, { now, until: C.nextDeadline(now) });
  assert.equal(w.fits, true);
  assert.equal(+w.start, +L(2026, 12, 9, 2));
  assert.equal(+w.end, +L(2026, 12, 9, 4));
  assert.equal(w.avg, 0.5);
  assert.equal(w.known, true);
  assert.equal(w.nowAvg, (80 * 3 + 40 * 1.5) / 120); // 19:40–21:00 dear, then 40 minutes at 1.5
  assert.equal(C.cost(w.avg, 1.1), 0.55);
});
test("cheapestWindow: after 06:00 the deadline is tomorrow morning", () => {
  const slots = nightSlots(L(2026, 12, 8));
  const now = L(2026, 12, 8, 7, 3);
  const w = C.cheapestWindow(slots, 60, { now, until: C.nextDeadline(now) });
  assert.equal(+w.start, +L(2026, 12, 9, 2));
});
test("cheapestWindow: quarter-hour boundaries and a run that is not whole quarters", () => {
  const slots = nightSlots(L(2026, 12, 8));
  const now = L(2026, 12, 9, 1, 7);
  const w = C.cheapestWindow(slots, 50, { now, until: L(2026, 12, 9, 6) });
  assert.equal(w.start.getMinutes() % 15, 0);
  assert.equal(+w.start, +L(2026, 12, 9, 2));
  assert.equal(+w.end - +w.start, 50 * 60e3);
  const part = C.windowAvg(slots, L(2026, 12, 9, 1, 50), 20); // 10 min at 1.5, 10 min at 0.5
  assert.equal(part.avg, 1);
  assert.equal(part.covered, true);
});
test("cheapestWindow: doesn't fit → start now", () => {
  const slots = nightSlots(L(2026, 12, 8));
  const now = L(2026, 12, 9, 4, 30);
  const w = C.cheapestWindow(slots, 180, { now, until: C.nextDeadline(now) });
  assert.equal(w.fits, false);
  assert.equal(w.why, "long");
  assert.equal(+w.start, +now);
  assert.equal(+w.end, +now + 180 * 60e3);
  const none = C.cheapestWindow([], 60, { now, until: C.nextDeadline(now) });
  assert.equal(none.fits, false);
  assert.equal(none.why, "prices");
  assert.equal(none.avg, null);
});
test("cheapestWindow: only as far as there are prices, and a forecast is not known", () => {
  const today = L(2026, 12, 8);
  const slots = C.priceSlots(ctxWith({ raw_today: hourly(today, (i) => (i === 23 ? 0.1 : 2)), forecast: hourly(L(2026, 12, 9), (i) => (i === 3 ? 0.01 : 2)) }), { now: today, evp: null });
  const now = L(2026, 12, 8, 20);
  const w = C.cheapestWindow(slots, 60, { now, until: C.nextDeadline(now) });
  assert.equal(+w.start, +L(2026, 12, 9, 3));
  assert.equal(w.known, false);
  const known = C.cheapestWindow(slots.filter((s) => s.kind === "day"), 60, { now, until: C.nextDeadline(now) });
  assert.equal(+known.start, +L(2026, 12, 8, 23));
  assert.equal(known.known, true);
});
test("cheapestWindow: summer time nights (23 and 25 hours)", () => {
  // Spring: the clock jumps from 02:00 to 03:00; a 60-minute run from 01:30 ends at 03:30.
  const sp = C.priceSlots(ctxWith({ prices: quarterly(L(2026, 3, 29), (d) => (d.getHours() === 1 && d.getMinutes() >= 30) || (d.getHours() === 3 && d.getMinutes() < 30) ? 0.2 : 2) }), { now: L(2026, 3, 29), evp: null });
  const w1 = C.cheapestWindow(sp, 60, { now: L(2026, 3, 29, 0, 5), until: L(2026, 3, 29, 6) });
  assert.equal(hm(w1.start), "01:30");
  assert.equal(hm(w1.end), "03:30");
  assert.equal(w1.avg, 0.2);
  // Autumn: 02:00–03:00 comes twice; the second time is cheapest.
  const au = C.priceSlots(ctxWith({ raw_today: hourly(L(2026, 10, 25), (i) => (i === 3 ? 0.3 : 2)) }), { now: L(2026, 10, 25), evp: null });
  const w2 = C.cheapestWindow(au, 60, { now: L(2026, 10, 25, 0, 5), until: L(2026, 10, 25, 6) });
  assert.equal(hm(w2.start), "02:00");
  assert.equal(w2.avg, 0.3);
  assert.equal(+w2.start, +L(2026, 10, 25, 1) + 2 * 3600e3);
  // From 00:05 to 06:00 is 7 hours on that night: a 6.5-hour run still fits.
  assert.equal(C.cheapestWindow(au, 390, { now: L(2026, 10, 25, 0, 5), until: L(2026, 10, 25, 6) }).fits, true);
});
test("peakTomorrow: tomorrow at 17, null without prices", () => {
  const slots = nightSlots(L(2026, 12, 8));
  const p = C.peakTomorrow(slots, 120, "17:00", L(2026, 12, 8, 19, 40));
  assert.equal(+p.start, +L(2026, 12, 9, 17));
  assert.equal(p.avg, 3);
  assert.equal(C.peakTomorrow(slots, 120, "17:00", L(2026, 12, 9, 10)), null);
  assert.equal(C.cost(null, 1), null);
});

/* ------------------------------------------------------------------ programmes */
test("progDefaults and progInfo: estimates until the family knows better", () => {
  assert.deepEqual(C.progDefaults("dish", "dishcare_dishwasher_program_eco_50"), { min: 220, kwh: 0.85, est: true });
  assert.equal(C.progDefaults("dish", "dishcare_dishwasher_program_quick_45").min, 45);
  assert.equal(C.progDefaults("washer", "laundry_care_washer_program_cotton_eco_4060").min, 210);
  assert.equal(C.progDefaults("dryer", "").est, true);
  assert.deepEqual(C.progDefaults("spaceship", "x"), { min: 60, kwh: 1, est: true });
  assert.deepEqual(C.progInfo({ kind: "dish", progs: { eco: { min: 200, kwh: 0.7 } } }, "eco"), { min: 200, kwh: 0.7, est: false });
  assert.equal(C.progInfo({ kind: "dish", progs: {} }, "eco").est, true);
  assert.equal(C.progLabel({ hass: {} }, "dishcare_dishwasher_program_eco_50"), "Eco 50");
});

/* ------------------------------------------------------------------ startCapability on the fake home */
const S = Mock.demoStates();
const R = Mock.demoRegistry(S);
const D = Mock.demoData(true);
const home = { data: D, hass: { states: S, entities: R.entities, devices: R.devices } };
test("startCapability: the Home Connect dishwasher (remote start on)", () => {
  const a = D.appliances.find((x) => x.id === "opvask");
  const cap = C.startCapability(home, a);
  assert.equal(cap.mode, "hc");
  assert.equal(cap.device_id, "dev_opvask");
  assert.equal(cap.remote, true);
  assert.equal(cap.power, true);
  assert.equal(cap.option, "start_in");
  assert.equal(cap.step, 60);
  assert.equal(cap.selected, "dishcare_dishwasher_program_eco_50");
  assert.equal(cap.active, null);
  assert.equal(cap.stop, "button.opvaskemaskine_stop_program");
  assert.equal(cap.state, "ready");
  assert.equal(cap.programs.length, 5);
  assert.deepEqual(cap.programs[0], { key: "dishcare_dishwasher_program_eco_50", label: "Eco 50" });
  assert.equal(C.startCapability(home, { ...a, start: "off" }).mode, "none");
  assert.equal(C.startCapability(home, { ...a, start: "remind" }).mode, "remind");
  assert.equal(C.startCapability(home, { ...a, start: "plug" }).mode, "plug");
  assert.equal(C.startCapability(home, { ...a, start: "plug" }).ents.plug, "switch.opvaskemaskine_power");
});
test("startCapability: the Home Connect washer (remote start off, finish in)", () => {
  const cap = C.startCapability(home, { id: "w", entity: "sensor.vaskemaskine_operation_state", kind: "washer" });
  assert.equal(cap.mode, "hc");
  assert.equal(cap.remote, false);
  assert.equal(cap.option, "finish_in");
});
test("startCapability: by entity id when there is no translation_key, and the others", () => {
  const ents = JSON.parse(JSON.stringify(R.entities));
  for (const e of Object.values(ents)) delete e.translation_key;
  const cap = C.startCapability({ ...home, hass: { ...home.hass, entities: ents } }, D.appliances.find((x) => x.id === "opvask"));
  assert.equal(cap.ents.remote, "binary_sensor.opvaskemaskine_remote_start");
  assert.equal(cap.ents.startIn, "number.opvaskemaskine_start_in_relative");
  assert.equal(cap.ents.selected, "select.opvaskemaskine_selected_program");
  assert.equal(cap.stop, "button.opvaskemaskine_stop_program");
  assert.equal(C.startCapability(home, D.appliances.find((x) => x.id === "robot")).mode, "none");
  const own = { ...home, hass: { ...home.hass, states: { ...S, "script.opvask_billigst": { entity_id: "script.opvask_billigst", state: "off", attributes: {} } } } };
  assert.equal(C.startCapability(own, { id: "d", entity: "sensor.opvasker_status", kind: "dish" }).mode, "own");
  assert.equal(C.startCapability(home, null).mode, "none");
});

/* ------------------------------------------------------------------ the room kit */
test("usageFrom: a scene's activation is a state change, a light's is off → on", () => {
  const start = L(2026, 12, 1);
  const t = (d, h, m = 0) => +L(2026, 12, d, h, m) / 1000;
  const raw = {
    "scene.hygge": [{ s: "2026-11-30T17:00:00", lu: +start / 1000 }, { s: "2026-12-01T17:02:00", lu: t(1, 17, 2) }, { s: "2026-12-02T17:10:00", lu: t(2, 17, 10) }, { s: "2026-12-03T16:55:00", lu: t(3, 16, 55) }],
    "light.stue": [{ s: "off", lu: +start / 1000 }, { s: "on", lu: t(1, 7) }, { s: "on", lu: t(1, 7, 5) }, { s: "off", lu: t(1, 9) }, { s: "unavailable", lu: t(1, 10) }, { s: "on", lu: t(1, 11) }, { s: "off", lu: t(2, 1) }, { s: "on", lu: t(2, 18) }],
  };
  const u = Kit.usageFrom(raw, ["scene.hygge", "light.stue", "script.x"], start);
  assert.deepEqual(u["scene.hygge"], { n: 3, days: 3, evenings: 2, typical: "17:02" });
  assert.deepEqual(u["light.stue"], { n: 2, days: 2, evenings: 1, typical: "07:00" });
  assert.deepEqual(u["script.x"], { n: 0, days: 0, evenings: 0, typical: null });
});

console.log(failed ? `${failed} of ${failed + passed} failed` : `all ${passed} passed`);
process.exit(failed ? 1 : 0);
