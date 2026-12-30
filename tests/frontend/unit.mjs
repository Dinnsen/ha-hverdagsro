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
const HB = await import(FE("hv-husbillede.js"));
const Party = await import(FE("hv-party.js"));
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

/* ------------------------------------------------------------------ 0.86.1: the door is open */
test("0.91.4 foodFor: a step without food shows what is still to come, and nothing after the last food", () => {
  const menu = [{ id: "a", course: "Forret" }, { id: "b", course: "Hovedret" }, { id: "c", course: "Dessert" }, { id: "d", course: "Snacks" }];
  const steps = [{ id: "s1" }, { id: "s2", courses: ["Forret", "Hovedret"] }, { id: "s3", courses: ["Dessert"] }, { id: "s4" }, { id: "s5" }];
  const M = { P: { menu }, steps };
  assert.deepEqual(Party.foodFor(M, steps[0]), { list: [menu[0], menu[1], menu[2]], kind: "later" });
  assert.deepEqual(Party.foodFor(M, steps[1]).kind, "own");
  assert.deepEqual(Party.foodFor(M, steps[3]), { list: [], kind: "none" });
  const M2 = { P: { menu }, steps: [{ id: "x" }, { id: "y" }] };
  assert.deepEqual(Party.foodFor(M2, M2.steps[1]), { list: menu, kind: "menu" });
});

test("doorRefused: Home Connect's answer for an open door is known, other errors are not", () => {
  const msg = "Error starting program Dishcare.Dishwasher.Program.Eco50: Request cannot be performed since door is not closed (SDK.Error.WrongDoorState)";
  if (!C.doorRefused(msg)) throw new Error("not known");
  if (C.doorRefused("Remote start not allowed") || C.doorRefused(undefined)) throw new Error("another error counted");
});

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
  assert.equal(C.progLabel({ hass: {} }, "dishcare_dishwasher_program_eco_50"), "Eco 50°");
});

test("progInfo: a length learned from the machine beats the estimate, the family's own beats both", () => {
  const ctx = { data: { appl_learn: { d: { eco: { min: 205, n: 3 } } } } };
  assert.deepEqual(C.progInfo({ id: "d", kind: "dish" }, "eco", ctx), { min: 205, kwh: 0.85, est: true, learned: true });
  assert.equal(C.progInfo({ id: "d", kind: "dish", progs: { eco: { min: 190 } } }, "eco", ctx).min, 190);
  assert.equal(C.progInfo({ id: "x", kind: "dish" }, "eco", ctx).min, 220);
});

/* ------------------------------------------------------------------ the Elpriser helpers */
test("hourly: averages of the quarters, null where nothing is known, forecast marked", () => {
  const day = L(2026, 12, 8);
  const slots = C.priceSlots(ctxWith({ prices: quarterly(day, (d) => d.getMinutes() / 15), forecast: hourly(L(2026, 12, 9), () => 7) }), { now: day, evp: null });
  const h = C.hourly(slots, L(2026, 12, 8, 22, 40), 30);
  assert.equal(h.length, 30);
  assert.equal(hm(h[0].at), "22:00");
  assert.equal(h[0].p, 1.5);
  assert.equal(h[0].kind, "day");
  assert.equal(h[2].kind, "fc");
  assert.equal(h[2].p, 7);
  assert.equal(h[29].p, null);
  // A summer-time night has one hour less from 00 to 06.
  const sp = C.hourly(C.priceSlots(ctxWith({ today: Array.from({ length: 23 }, (_, i) => i) }), { now: L(2026, 3, 29), evp: null }), L(2026, 3, 29), 6);
  assert.deepEqual(sp.map((x) => x.at.getHours()), [0, 1, 3, 4, 5, 6]);
});
test("priceSource, priceUnit and levelOf", () => {
  const ctx = ctxWith({}, { entities: { "sensor.p": { platform: "stromligning" } } });
  assert.equal(C.priceSource(ctx), "Strømligning");
  assert.equal(C.priceSource({ data: { settings: { price: "sensor.nordpool_kwh_dk2" } }, hass: { states: { "sensor.nordpool_kwh_dk2": { attributes: { friendly_name: "Elpris" } } } } }), "Nord Pool");
  assert.equal(C.priceSource({ data: { settings: { price: "sensor.x" } }, hass: { states: { "sensor.x": { attributes: { friendly_name: "Min pris" } } } } }), "Min pris");
  assert.deepEqual(C.priceUnit(ctxWith({ unit_of_measurement: "DKK/kWh" })), { unit: "kr/kWh", cur: "kr" });
  assert.deepEqual(C.priceUnit(ctxWith({ unit_of_measurement: "EUR/kWh" })), { unit: "EUR/kWh", cur: "EUR" });
  assert.equal(C.levelOf(1, [1, 2, 3, 4]), "cheap");
  assert.equal(C.levelOf(4, [1, 2, 3, 4]), "dear");
  assert.equal(C.levelOf(4, [1, 2, 3, 4, 5, 6, 7]), "mid");
  assert.equal(C.levelOf(null, [1, 2]), "mid");
});
test("planOf ends with the plan; machineState reads the machine", () => {
  const now = L(2026, 12, 8, 20);
  const ctx = { data: { plans: { a: { start: L(2026, 12, 8, 22).toISOString(), end: L(2026, 12, 9, 1).toISOString(), mode: "hc" } } } };
  assert.equal(C.planOf(ctx, { id: "a" }, now).mode, "hc");
  assert.equal(C.planOf(ctx, { id: "a" }, L(2026, 12, 9, 2)), null);
  const st = { "sensor.m": { state: "run" }, "sensor.f": { state: L(2026, 12, 8, 21, 5).toISOString() }, "sensor.p": { state: "42" } };
  const ms = C.machineState({ hass: { states: st } }, { entity: "sensor.m" }, { state: "run", ents: { finish: "sensor.f", progress: "sensor.p" } });
  assert.equal(ms.run, true);
  assert.equal(ms.later, false);
  assert.equal(hm(ms.finish), "21:05");
  assert.equal(ms.progress, 42);
  assert.equal(C.machineState({ hass: { states: { "sensor.m": { state: "DelayedStart" } } } }, { entity: "sensor.m" }, { state: null, ents: {} }).later, true);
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
  assert.deepEqual(cap.programs[0], { key: "dishcare_dishwasher_program_eco_50", label: "Eco 50°" });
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

test("progLabel drops Home Connect's group words", () => {
  assert.equal(C.progLabel({ hass: {} }, "consumer_products_coffee_maker_program_beverage_espresso"), "Espresso");
  assert.equal(C.progLabel({ hass: {} }, "dishcare_dishwasher_eco_50"), "Eco 50°");
  assert.equal(C.progLabel({ hass: {} }, "cooking_oven_program_heating_mode_pizza_setting"), "Pizza");
  assert.equal(C.progLabel({ hass: {}, lang: () => "en" }, "consumer_products_coffee_maker_program_beverage_hot_water"), "Hot water");
  assert.equal(C.progLabel({ hass: {} }, "consumer_products_coffee_maker_program_coffee_world_cortado"), "Cortado");
  assert.equal(C.progLabel({ hass: {} }, "unknown"), "");
});
/* 0.32.1: Christian's Home Assistant formats the current state ("Unknown") whatever second argument formatEntityState
   gets: every coffee programme chip said "Unknown", every bean amount "Unavailable". */
test("progLabel, formatAs and optWord never answer Unknown/Unavailable", () => {
  const st = { entity_id: "select.kaffe_selected_program", state: "unknown", attributes: {} };
  const words = { unknown: "Unknown", unavailable: "Unavailable", consumer_products_coffee_maker_program_beverage_mystery: "Mystery brew" };
  const ignoring = { lang: () => "da", hass: { states: { [st.entity_id]: st }, formatEntityState: (s) => words[s.state] ?? s.state } };
  assert.equal(C.progLabel(ignoring, "consumer_products_coffee_maker_program_beverage_espresso", st.entity_id), "Espresso");
  assert.equal(C.progLabel(ignoring, "consumer_products_coffee_maker_program_beverage_mystery", st.entity_id), "Mystery brew");
  assert.equal(C.progLabel(ignoring, "consumer_products_coffee_maker_program_beverage_other", st.entity_id), "Other");
  const stale = { lang: () => "da", hass: { states: {}, formatEntityState: () => "Unavailable" } };
  assert.equal(C.formatAs(stale, { entity_id: "select.x", state: "unavailable", attributes: {} }, "consumer_products_coffee_maker_enum_type_bean_amount_mild"), null);
  assert.equal(C.optWord({ lang: () => "da" }, "consumer_products_coffee_maker_enum_type_bean_amount_very_strong"), "Meget stærk");
  assert.equal(C.optWord({ lang: () => "en" }, "consumer_products_coffee_maker_enum_type_bean_amount_very_strong"), "Very strong");
  assert.equal(C.optWord({ lang: () => "da" }, "consumer_products_coffee_maker_enum_type_coffee_temperature_94_c"), "94°");
  assert.equal(C.optWord({ lang: () => "da" }, "laundry_care_washer_enum_type_spin_speed_r_p_m_1400"), "1400 omdr.");
  assert.equal(C.optWord({ lang: () => "da" }, "normal"), null);
});
test("startCapability: the plug is a power switch or an outlet, never just the device's first switch", () => {
  const dev = (sw) => ({
    data: {},
    hass: {
      states: { "sensor.hob": { state: "on", attributes: {} }, ...Object.fromEntries(sw.map(([id, , dc]) => [id, { state: "off", attributes: dc ? { device_class: dc } : {} }])) },
      entities: { "sensor.hob": { entity_id: "sensor.hob", device_id: "d", platform: "x" }, ...Object.fromEntries(sw.map(([id, tk]) => [id, { entity_id: id, device_id: "d", platform: "x", translation_key: tk }])) },
    },
  });
  const a = { id: "h", entity: "sensor.hob", kind: "hob", start: "plug" };
  assert.equal(C.startCapability(dev([["switch.hob_child_lock", "child_lock"]]), a).mode, "none");
  assert.equal(C.startCapability(dev([["switch.hob_child_lock", "child_lock"], ["switch.hob_x", "power_state"]]), a).ents.plug, "switch.hob_x");
  assert.equal(C.startCapability(dev([["switch.fridge_super", "super_mode"], ["switch.stik", null, "outlet"]]), a).ents.plug, "switch.stik");
  assert.equal(C.startCapability(dev([]), { ...a, entity: "switch.stik" }).ents.plug, "switch.stik");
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

/* ---- the picture of the house (hv-husbillede.js, 0.34.0) */
test("fitAffine: exact for three corners, least squares for more, nothing on a line", () => {
  const A = [1.25, 0.1, -45, -0.2, 1.1, 300];
  const pair = (cm) => ({ cm, px: HB.applyAff(A, cm) });
  const near = (B) => A.forEach((v, i) => assert.ok(Math.abs(v - B[i]) < 1e-3, `${B}`));
  near(HB.fitAffine([pair([100, 100]), pair([900, 100]), pair([100, 640])]));
  near(HB.fitAffine([pair([100, 100]), pair([900, 100]), pair([100, 640]), pair([850, 600])]));
  assert.equal(HB.fitAffine([pair([0, 0]), pair([100, 100]), pair([200, 200])]), null);
  assert.equal(HB.fitAffine([pair([0, 0]), pair([100, 100])]), null);
});
test("okUrl: a path on Home Assistant or http(s), nothing that can run", () => {
  assert.equal(HB.okUrl(" /local/hus/dag.webp "), "/local/hus/dag.webp");
  assert.equal(HB.okUrl("https://example.com/a.png"), "https://example.com/a.png");
  for (const bad of ["javascript:alert(1)", "//evil.example/a.png", "data:image/png;base64,AA", '/local/a".png', "/local/a b.png", "", null, 7]) assert.equal(HB.okUrl(bad), "");
});
test("labelPoint and roomAtPx: the name is inside its room, the smallest room wins", () => {
  const L = [[0, 0], [100, 0], [100, 20], [20, 20], [20, 100], [0, 100]];
  assert.ok(HB.inPoly(...HB.labelPoint(L), L));
  const room = (id, poly, pin) => ({ id, poly, pin, bb: poly && HB.bbox(poly), area: poly ? HB.bbox(poly).w * HB.bbox(poly).h : 0, r: { name: id } });
  const M = { W: 400, H: 300, rooms: [room("big", [[0, 0], [300, 0], [300, 300], [0, 300]]), room("small", [[100, 100], [150, 100], [150, 150], [100, 150]]), room("pin", null, [380, 280])] };
  assert.equal(HB.roomAtPx(M, 120, 120), "small");
  assert.equal(HB.roomAtPx(M, 20, 20), "big");
  assert.equal(HB.roomAtPx(M, 370, 270), null);
  assert.equal(HB.roomAtPx(M, 370, 270, 40), "pin");
});
test("spatialOrder: every room once, through shared walls, rooms without an outline last", () => {
  const sq = (id, x, y, w = 100, h = 100) => ({ id, poly: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], pin: [x + w / 2, y + h / 2], bb: HB.bbox([[x, y], [x + w, y + h]]), r: { name: id } });
  const M = { W: 400, rooms: [sq("c", 200, 0), sq("a", 0, 0), sq("d", 300, 0), sq("b", 100, 0), { id: "shed", poly: null, pin: null, r: { name: "shed" } }] };
  assert.deepEqual(HB.spatialOrder(M), ["a", "b", "c", "d", "shed"]);
});

/* ---- 3D-hus (0.38.0): a small made-up house through the whole way – read, find, build, light, store, change */
const M3 = await import(pathToFileURL(path.join(ROOT, "tests/frontend/m3-fixture.js")).href);
const Glb = await import(FE("hv-m3-glb.js"));
const Plan = await import(FE("hv-m3-plan.js"));
const Build = await import(FE("hv-m3-build.js"));
const Bake = await import(FE("hv-m3-bake.js"));
const Lib = await import(FE("hv-m3-lib.js"));
const glb = M3.boxHouseGlb();
test("3D-hus: a .glb is read; other files are refused with a reason", () => {
  const G = Glb.parseGlb(glb);
  assert.ok(G.nodes.length > 10);
  assert.ok(G.mats.some((m) => /glass/i.test(m.name)));
  const code = (buf) => {
    try {
      Glb.parseGlb(buf);
      return "ok";
    } catch (err) {
      return err.code;
    }
  };
  assert.equal(code(new TextEncoder().encode("PK\u0003\u0004 not a model").buffer), "notglb");
  const v1 = glb.slice(0);
  new DataView(v1).setUint32(4, 1, true);
  assert.equal(code(v1), "version");
});
let A3 = null, G3 = null;
test("3D-hus: rooms, lamps, furniture and the window are found (no drawing, and with Husbyggeren's)", () => {
  G3 = Glb.parseGlb(glb);
  const A = Plan.analyse(G3, null);
  assert.ok(Math.abs(A.h - 2.5) < 0.15, `height ${A.h}`);
  assert.equal(A.rooms.length, 2);
  assert.ok(A.rooms.every((r) => r.how === "new"));
  const kinds = A.lamps.map((L) => L.kind).sort();
  assert.deepEqual(kinds, ["floor", "pendant"]);
  assert.ok(A.things.some((t) => t.kind === "sofa"), JSON.stringify(A.things.map((t) => t.kind)));
  assert.ok(A.things.some((t) => t.kind === "table"));
  assert.ok(A.ops.some((o) => o.kind === "window"));
  A3 = Plan.analyse(G3, M3.boxHouseDrawing());
  const stue = A3.rooms.find((r) => r.id === "stue");
  assert.ok(stue && stue.map, JSON.stringify(A3.rooms.map((r) => [r.id, r.how])));
  assert.equal(A3.lamps.find((L) => L.kind === "pendant").room, "stue");
  assert.equal(A3.lamps.find((L) => L.kind === "floor").room, "kokken");
  // the drawing ↔ the file: the pendant in Husbyggeren is near the pendant of the file
  const [x, y] = Plan.backMap(stue.map, ...[A3.lamps[0], A3.lamps[1]].find((L) => L.kind === "pendant").p.filter((v, i) => i !== 1));
  assert.ok(Math.hypot(x - 120, y - 150) < 40, `${x},${y}`);
});
test("3D-hus: a room is built, lit, stored and read back; moved and added things are lit again", () => {
  const room = A3.rooms.find((r) => r.id === "stue");
  const lamps = A3.lamps.filter((L) => L.room === "stue").map((L) => ({ ...L, ent: "light.stue" }));
  const mesh = Build.buildRoom(G3, A3, room, { rtype: "living", lamps });
  assert.ok(mesh.F.length > 300 && mesh.groups.some((q) => q[4] === 0) && mesh.groups.some((q) => q[4] === 2));
  const light = Bake.bake(mesh, { quality: 0.08 });
  const buf = Bake.pack(mesh, light);
  const R = Bake.unpack(buf);
  assert.equal(R.lamps.length, 1);
  assert.equal(R.lamps[0].ent, "light.stue");
  assert.ok(R.items.some((it) => /sofa/i.test(it.n)));
  assert.ok(R.map && R.own && R.own.length === R.nv);
  // lit: the points near the pendant get its light
  assert.ok(R.d.some((v) => v > 100));
  const sofa = R.items.findIndex((it) => /sofa/i.test(it.n));
  const m2 = Bake.editMesh(Bake.roomMesh(R), { move: { [sofa]: [0.5, -0.3, Math.PI / 2] }, add: [{ id: "x1", name: "Stol", fk: "chair", x: 2, z: 1.5, w: 0.48, d: 0.5, h: 0.8 }, { id: "x2", name: "Gulvlampe", lk: "floor", x: 3.5, z: 4.5, w: 0.45, d: 0.45, h: 1.5 }] }, Lib.libraryMesh);
  assert.equal(m2.items.length, R.items.length + 2);
  assert.equal(m2.lamps.length, 2);
  const R2 = Bake.unpack(Bake.pack(m2, Bake.bake(m2, { quality: 0.05 })));
  const before = R.items[sofa], after = R2.items[sofa];
  assert.ok(Math.abs(after.lo[0] - before.lo[0] - 0.5) < 0.01);
  // the file keeps the move made in it (0.53), so the drawing does not count it twice
  assert.deepEqual(after.mv, [0.5, -0.3, +(Math.PI / 2).toFixed(4)]);
  // a quick preview keeps the light it had for what was there, and lights the new things itself
  const P = Bake.unpack(Bake.pack(Bake.editMesh(Bake.roomMesh(R), { add: [{ id: "x3", fk: "plant", x: 1, z: 1, w: 0.5, d: 0.5 }] }, Lib.libraryMesh), null, R));
  assert.equal(P.emi[2], R.emi[2]);
  assert.equal(P.emi[(P.nv - 1) * 4 + 2], 255);
});

test("3D-hus 0.39: a closed side, tiles, two rooms as one, library lamps (two for a pendant with light up and down), pieces taken away", () => {
  const stue = A3.rooms.find((r) => r.id === "stue"), kok = A3.rooms.find((r) => r.id === "kokken");
  const plain = Build.buildRoom(G3, A3, stue, { rtype: "living" });
  const wallTris = (m, side) => m.groups.filter((q) => q[4] === 0 && q[5] === 0 && Math.abs(q[2] - side[0]) + Math.abs(q[3] - side[1]) < 0.05).reduce((a, q) => a + q[1], 0);
  // closing every side adds wall where the file has none (the door between the rooms stays a door)
  const shut = Build.buildRoom(G3, A3, stue, { rtype: "living", shut: [0, 1, 2, 3] });
  const total = (m) => m.groups.filter((q) => q[4] === 0).reduce((a, q) => a + q[1], 0);
  assert.ok(total(shut) >= total(plain), `${total(shut)} < ${total(plain)}`);
  // a bathroom's floor and a tiled side: joints are drawn
  const bath = Build.buildRoom(G3, A3, kok, { rtype: "bath", tiles: [0] });
  assert.ok(bath.tris.length > plain.tris.length * 0.5);
  // the two rooms as one outline: its area is about both rooms'
  const both = Plan.unionPts([stue.pts, kok.pts]);
  const area = (P) => Math.abs(Plan.areaOf(P));
  assert.ok(Math.abs(area(both) - area(stue.pts) - area(kok.pts)) < 0.12 * (area(stue.pts) + area(kok.pts)), `${area(both)}`);
  // library lamps light the room; an Ensis gives two (down and up)
  const extra = [{ id: "e1", lk: "ensis", x: 2, z: 2.5, w: 1.2, d: 0.06, h: 0.7, y: 2.4 }, { id: "p1", lk: "panthella", x: 1, z: 1, w: 0.3, d: 0.3, h: 0.34 }, { id: "w1", fk: "pic", x: 2, z: plain.pts[0][1] + 0.015, w: 0.5, d: 0.03, h: 0.7, y: 1.2 }];
  const m = Build.buildRoom(G3, A3, stue, { rtype: "living", lamps: [], extra });
  assert.deepEqual(m.lamps.map((L) => L.kind), ["ensis", "up", "table"]);
  assert.ok(m.items.find((it) => it.id === "w1").wall, "a picture goes with its wall");
  // a piece taken away: its triangles and its lamps go
  const R = Bake.unpack(Bake.pack(m, Bake.bake(m, { quality: 0.05 })));
  const i = R.items.findIndex((it) => it.id === "e1");
  const m2 = Bake.editMesh(Bake.roomMesh(R), { remove: [i] }, Lib.libraryMesh, Lib.libraryLamps);
  assert.ok(!m2.groups.some((q) => q[4] === 2 && q[5] === i));
  assert.equal(m2.lamps.filter((L) => L.off).length, 2);
  // every piece of the library can be made
  for (const k of ["vitrine", "wallunit", "winec", "washer", "wardp", "wardl", "cot", "jbed", "toys", "montana", "kisland", "vanityw", "lounge", "trolley", "gym", "screen", "proj", "hooks", "dryw", "niche", "soap", "deco", "kdeco", "tdeco", "sofabed", "rugroad", "coffeem", "kdoor", "hoodc", "sonos", "pc", "pad2", "exball", "tubtap"])
    assert.ok(Lib.libraryMesh({ fk: k, x: 0, z: 0, w: 0.8, d: 0.5, h: 1 }).some((p) => p.tris.length > 0), k);
  for (const k of ["ensis", "panthella", "ph80", "cloud", "balloon", "ripls", "drum", "mirrorl", "strip"])
    assert.ok(Lib.libraryMesh({ lk: k, x: 0, z: 0, w: 0.5, d: 0.5, h: 0.5 }).some((p) => p.glow), k);
});

/* ------------------------------------------------------------------ 0.42: own models in the library */
async function atest(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`ok   ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL ${name}\n     ${String(err?.stack || err).split("\n").slice(0, 4).join("\n     ")}`);
  }
}
const Own = await import(FE("hv-m3-own.js"));
const Reg = await import(FE("hv-m3-ownreg.js"));
const { deflateSync } = await import("node:zlib");
const fileOf = (name, data) => ({
  name,
  text: async () => (typeof data === "string" ? data : new TextDecoder().decode(data)),
  arrayBuffer: async () => (typeof data === "string" ? new TextEncoder().encode(data).buffer : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)),
});
/* a small binary FBX (7.4): a box with two materials, moved 5 m along x */
function fbxBox() {
  const enc = new TextEncoder();
  const prop = (t, v) => {
    if (t === "S") {
      const b = enc.encode(v), o = new Uint8Array(5 + b.length);
      o[0] = 83;
      new DataView(o.buffer).setUint32(1, b.length, true);
      o.set(b, 5);
      return o;
    }
    if (t === "L") {
      const o = new Uint8Array(9);
      o[0] = 76;
      new DataView(o.buffer).setBigInt64(1, BigInt(v), true);
      return o;
    }
    if (t === "I") {
      const o = new Uint8Array(5);
      o[0] = 73;
      new DataView(o.buffer).setInt32(1, v, true);
      return o;
    }
    if (t === "D") {
      const o = new Uint8Array(9);
      o[0] = 68;
      new DataView(o.buffer).setFloat64(1, v, true);
      return o;
    }
    // arrays: d (doubles) or i (ints), packed
    const raw = t === "d" ? new Uint8Array(new Float64Array(v).buffer) : new Uint8Array(new Int32Array(v).buffer), z = deflateSync(raw);
    const o = new Uint8Array(13 + z.length), dv = new DataView(o.buffer);
    o[0] = t.charCodeAt(0);
    dv.setUint32(1, v.length, true);
    dv.setUint32(5, 1, true);
    dv.setUint32(9, z.length, true);
    o.set(z, 13);
    return o;
  };
  const node = (name, props = [], kids = []) => ({ name, props: props.map(([t, v]) => prop(t, v)), kids });
  const write = (n, at) => {
    const nm = enc.encode(n.name), pl = n.props.reduce((a, p) => a + p.length, 0);
    let p = at + 13 + nm.length + pl;
    const kidBytes = [];
    for (const k of n.kids) {
      const b = write(k, p);
      kidBytes.push(b);
      p += b.length;
    }
    if (n.kids.length) p += 13;
    const o = new Uint8Array(p - at), dv = new DataView(o.buffer);
    dv.setUint32(0, p, true);
    dv.setUint32(4, n.props.length, true);
    dv.setUint32(8, pl, true);
    o[12] = nm.length;
    o.set(nm, 13);
    let q = 13 + nm.length;
    for (const b of n.props) (o.set(b, q), (q += b.length));
    for (const b of kidBytes) (o.set(b, q), (q += b.length));
    return o;
  };
  const P = (name, ...vals) => node("P", [["S", name], ["S", ""], ["S", ""], ["S", "A"], ...vals]);
  const v = [0, 0, 0, 1, 0, 0, 1, 2, 0, 0, 2, 0, 0, 0, 0.5, 1, 0, 0.5, 1, 2, 0.5, 0, 2, 0.5];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const pvi = faces.flatMap((f) => [f[0], f[1], f[2], ~f[3]]);
  const top = [
    node("GlobalSettings", [], [node("Properties70", [], [P("UnitScaleFactor", ["D", 100]), P("UpAxis", ["I", 1])])]),
    node("Objects", [], [
      node("Geometry", [["L", 10], ["S", "Box\x00\x01Geometry"], ["S", "Mesh"]], [node("Vertices", [["d", v]]), node("PolygonVertexIndex", [["i", pvi]]), node("LayerElementMaterial", [["I", 0]], [node("MappingInformationType", [["S", "ByPolygon"]]), node("Materials", [["i", [0, 0, 0, 1, 1, 1]]])])]),
      node("Model", [["L", 20], ["S", "Box\x00\x01Model"], ["S", "Mesh"]], [node("Properties70", [], [P("Lcl Translation", ["D", 5], ["D", 0], ["D", 0])])]),
      node("Material", [["L", 30], ["S", "Red\x00\x01Material"], ["S", ""]], [node("Properties70", [], [P("DiffuseColor", ["D", 1], ["D", 0], ["D", 0])])]),
      node("Material", [["L", 31], ["S", "Blue\x00\x01Material"], ["S", ""]], [node("Properties70", [], [P("DiffuseColor", ["D", 0], ["D", 0], ["D", 1])])]),
    ]),
    node("Connections", [], [node("C", [["S", "OO"], ["L", 10], ["L", 20]]), node("C", [["S", "OO"], ["L", 30], ["L", 20]]), node("C", [["S", "OO"], ["L", 31], ["L", 20]]), node("C", [["S", "OO"], ["L", 20], ["L", 0]])]),
  ];
  const head = new Uint8Array(27);
  head.set(enc.encode("Kaydara FBX Binary  \x00\x1a\x00"));
  new DataView(head.buffer).setUint32(23, 7400, true);
  const chunks = [head];
  let at = 27;
  for (const n of top) {
    const b = write(n, at);
    chunks.push(b);
    at += b.length;
  }
  chunks.push(new Uint8Array(13 + 160));
  const out = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
  let q = 0;
  for (const c of chunks) (out.set(c, q), (q += c.length));
  return out;
}
const dxfOf = (pairs) => pairs.map(([c, v]) => `${c}\n${v}`).join("\n") + "\n";
const DXF3D = dxfOf([
  [0, "SECTION"], [2, "HEADER"], [9, "$INSUNITS"], [70, 5], [0, "ENDSEC"],
  [0, "SECTION"], [2, "TABLES"], [0, "TABLE"], [2, "LAYER"], [0, "LAYER"], [2, "A"], [70, 0], [62, 1], [0, "LAYER"], [2, "B"], [62, 5], [0, "ENDTAB"], [0, "ENDSEC"],
  [0, "SECTION"], [2, "BLOCKS"], [0, "BLOCK"], [8, "0"], [2, "TRI"], [10, 0], [20, 0], [30, 0],
  [0, "POLYLINE"], [8, "B"], [66, 1], [70, 64], [71, 3], [72, 1],
  [0, "VERTEX"], [8, "B"], [10, 0], [20, 0], [30, 0], [70, 192], [0, "VERTEX"], [8, "B"], [10, 100], [20, 0], [30, 0], [70, 192], [0, "VERTEX"], [8, "B"], [10, 0], [20, 100], [30, 0], [70, 192],
  [0, "VERTEX"], [8, "B"], [10, 0], [20, 0], [30, 0], [70, 128], [71, 1], [72, 2], [73, 3], [0, "SEQEND"], [0, "ENDBLK"], [0, "ENDSEC"],
  [0, "SECTION"], [2, "ENTITIES"],
  [0, "3DFACE"], [8, "A"], [10, 0], [20, 0], [30, 0], [11, 100], [21, 0], [31, 0], [12, 100], [22, 100], [32, 0], [13, 0], [23, 100], [33, 0],
  [0, "INSERT"], [8, "B"], [2, "TRI"], [10, 0], [20, 0], [30, 80],
  [0, "MESH"], [8, "A"], [62, 3], [71, 2], [72, 0], [91, 0], [92, 4], [10, 0], [20, 0], [30, 0], [10, 50], [20, 0], [30, 0], [10, 0], [20, 50], [30, 0], [10, 0], [20, 0], [30, 50],
  [93, 16], [90, 3], [90, 0], [90, 2], [90, 1], [90, 3], [90, 0], [90, 1], [90, 3], [90, 3], [90, 1], [90, 2], [90, 3], [90, 3], [90, 2], [90, 0], [90, 3], [94, 0],
  [0, "ENDSEC"], [0, "EOF"],
]);

await atest("Own models 0.42: OBJ with its MTL, the size and colours kept, the stored form read back", async () => {
  const obj = "mtllib m.mtl\nv 0 0 0\nv 0.8 0 0\nv 0.8 0 0.5\nv 0 0 0.5\nv 0 1.2 0\nv 0.8 1.2 0\nv 0.8 1.2 0.5\nv 0 1.2 0.5\nusemtl oak\nf 1 2 3 4\nf 8 7 6 5\nusemtl black\nf -8 -4 -3 -7\n";
  const mtl = "newmtl oak\nKd 0.7 0.55 0.38\nnewmtl black\nKd 0.1 0.1 0.1\n";
  const raw = await Own.readModel([fileOf("Lille kommode.obj", obj), fileOf("m.mtl", mtl)]);
  assert.equal(raw.name, "Lille kommode");
  assert.equal(raw.parts.length, 2);
  const m = Own.shape(raw);
  assert.deepEqual(m.s, [0.8, 0.5, 1.2]);
  assert.equal(m.tris, 6);
  const back = Reg.decodeOwn(Reg.encodeOwn(m));
  assert.deepEqual(back.s.map((v) => +v.toFixed(3)), [0.8, 0.5, 1.2]);
  assert.equal(back.parts.reduce((a, p) => a + p.tris.length, 0), 18);
  for (const p of back.parts) for (const q of p.tris) assert.ok(q[0] >= -0.5 && q[0] <= 0.5 && q[1] >= 0 && q[1] <= 1 && q[2] >= -0.5 && q[2] <= 0.5);
  // a cm file is read as cm; turned a quarter: width and depth change places
  const cm = Own.shape({ ...raw, parts: raw.parts.map((p) => ({ ...p, P: p.P.map((v) => v * 100) })), unit: 0 }, { turn: 1 });
  assert.deepEqual(cm.s, [0.5, 0.8, 1.2]);
});

await atest("Own models 0.42: a binary FBX (packed arrays, two materials, a moved model)", async () => {
  const raw = await Own.readModel([fileOf("box.fbx", fbxBox())]);
  assert.equal(raw.up, "y");
  assert.equal(raw.unit, 1);
  assert.equal(raw.parts.length, 2);
  const xs = raw.parts.flatMap((p) => [...p.P].filter((_, i) => i % 3 === 0));
  assert.ok(Math.min(...xs) >= 4.99 && Math.max(...xs) <= 6.01, "moved 5 m");
  const m = Own.shape(raw);
  assert.deepEqual(m.s, [1, 0.5, 2]);
  assert.equal(m.tris, 12);
  // a text FBX is refused with its own reason
  await assert.rejects(Own.readModel([fileOf("t.fbx", "; FBX 7.4.0 project file\nFBXHeaderExtension:  {\n}")]), (e) => e.code === "fbxtext");
});

await atest("Own models 0.42: DXF faces, a polyface block put in, a MESH, layer colours; 2D and binary files refused", async () => {
  const raw = await Own.readModel([fileOf("m.dxf", DXF3D)]);
  assert.equal(raw.up, "z");
  assert.equal(raw.unit, 0.01);
  const n = raw.parts.reduce((a, p) => a + p.P.length / 9, 0);
  assert.equal(n, 2 + 1 + 4);
  const cols = raw.parts.map((p) => p.col.map((v) => Math.round(v ** (1 / 2.2) * 255)).join(","));
  assert.ok(cols.includes("255,0,0"), "layer A red");
  assert.ok(cols.includes("0,0,255"), "layer B blue");
  assert.ok(cols.includes("0,255,0"), "the mesh's own green");
  const m = Own.shape(raw);
  assert.deepEqual(m.s, [1, 1, 0.8]);
  const flat = dxfOf([[0, "SECTION"], [2, "ENTITIES"], [0, "LINE"], [8, "0"], [10, 0], [20, 0], [30, 0], [11, 1], [21, 1], [31, 0], [0, "ENDSEC"], [0, "EOF"]]);
  await assert.rejects(Own.readModel([fileOf("plan.dxf", flat)]), (e) => e.code === "flat");
  await assert.rejects(Own.readModel([fileOf("b.dxf", "AutoCAD Binary DXF\r\n\x1a\x00")]), (e) => e.code === "dxfbin");
  await assert.rejects(Own.readModel([fileOf("x.rvt", "x")]), (e) => e.code === "kind");
});

await atest("Own models 0.42: a .glb, made simpler under the budget, and a library piece made from it", async () => {
  const raw = await Own.readModel([fileOf("hus.glb", new Uint8Array(M3.boxHouseGlb()))]);
  const many = { ...raw, parts: raw.parts.map((p) => {
    // each triangle cut in 64 small ones: far over the budget
    const o = [];
    for (let k = 0; k + 8 < p.P.length; k += 9) {
      const A = [p.P[k], p.P[k + 1], p.P[k + 2]], B = [p.P[k + 3], p.P[k + 4], p.P[k + 5]], C2 = [p.P[k + 6], p.P[k + 7], p.P[k + 8]], N = 8;
      const at = (i, j) => [0, 1, 2].map((a) => A[a] + ((B[a] - A[a]) * i) / N + ((C2[a] - A[a]) * j) / N);
      for (let i = 0; i < N; i++) for (let j = 0; i + j < N; j++) {
        o.push(...at(i, j), ...at(i + 1, j), ...at(i, j + 1));
        if (i + j + 1 < N) o.push(...at(i + 1, j), ...at(i + 1, j + 1), ...at(i, j + 1));
      }
    }
    return { col: p.col, P: Float32Array.from(o) };
  }) };
  const m = Own.shape(many);
  assert.ok(m.tris <= Own.BUDGET && m.tris > 100, String(m.tris));
  const id = "a1b2c3d4e5f60718293a4b5c";
  Reg.setOwn(id, Reg.encodeOwn(m));
  const piece = Lib.libraryMesh({ fk: "own", own: id, x: 1, z: 2, w: 0.8, d: 0.4, h: 1.5, turn: 0 });
  const ys = piece.flatMap((p) => p.tris.map((q) => q[1])), xs = piece.flatMap((p) => p.tris.map((q) => q[0]));
  assert.ok(Math.max(...ys) <= 1.5 + 1e-6 && Math.min(...ys) >= -1e-6);
  assert.ok(Math.abs(Math.max(...xs) - 1.4) < 0.01 && Math.abs(Math.min(...xs) - 0.6) < 0.01);
  // not read yet: a plain box in its place
  const box = Lib.libraryMesh({ fk: "own", own: "ffffffffffffffffffffffff", x: 0, z: 0, w: 0.5, d: 0.5, h: 0.5 });
  assert.equal(box.length, 1);
});

await atest("0.43: what runs in a 3D room is found among its things (library kind, file kind, name), hidden things left out", async () => {
  const M3 = await import(FE("hv-m3.js"));
  const box = (id, n, extra = {}) => ({ id, n, lo: [0, 0, 0], hi: [0.6, 0.9, 0.6], ...extra });
  const R = { items: [box("a", "Vaskemaskine"), box("b", "", { fk: "dish" }), box("c", "Ovn", { k: "oven" }), box("d", "Sonos Era", { fk: "sonos" }), box("e", "TV", { k: "tv" }), box("f", "Tørretumbler"), box("g", "Kaffemaskine")] };
  const ctx = { data: { model3d: { things: { "r1:f": { show: 2 } } } }, hass: { states: {} } };
  const apps = [{ kind: "washer", on: true }, { kind: "dish", on: false }, { kind: "oven", on: true }, { kind: "dryer", on: true }, { kind: "coffee", on: true }];
  const got = M3.liveOf(ctx, "r1", R, apps, [{ tv: true, on: true }, { tv: false, playing: true }]).map((x) => x.kind + ":" + x.it.id);
  assert.deepEqual(got.sort(), ["coffee:g", "oven:c", "speaker:d", "tv:e", "washer:a"]);
  // a 77" TV hung over the file's 55": the screen once, on the big one; one on another wall too
  const tvs = { items: [box("t55", "TV", { k: "tv", lo: [0, 1.15, 1.4], hi: [0.09, 1.9, 2.6] }), box("t77", "TV på væg", { fk: "tvw", lo: [0, 1.1, 1.0], hi: [0.05, 2.1, 2.8] }), box("t2", "TV", { fk: "tvw", lo: [3, 1, 0], hi: [3.06, 1.6, 1] })] };
  assert.deepEqual(M3.liveOf(ctx, "r1", tvs, [], [{ tv: true, on: true }]).map((x) => x.it.id), ["t77", "t2"]);
  // a washer with its back to the wall faces the room, even in a corner of an L-shaped room
  const L = [[1.94, -9.24], [5.23, -9.24], [5.23, -6.74], [3.38, -6.74], [3.38, -7.34], [1.94, -7.34]];
  assert.deepEqual(M3.frontOf({ lo: [4.06, 0.6, -7.39], hi: [4.66, 1.45, -6.76] }, L).n, [0, 0, -1]);
  assert.deepEqual(M3.frontOf({ lo: [1.95, 0, -8.5], hi: [2.55, 0.85, -7.9] }, L).n, [1, 0, 0]);
  // nothing plays: no TV, no speakers
  assert.deepEqual(M3.liveOf(ctx, "r1", R, [], [{ tv: true, on: false }]), []);
});

await atest("0.44: a piece with its own entity follows it alone; the room's players and machines drive the rest", async () => {
  const M3 = await import(FE("hv-m3.js"));
  const box = (id, n, extra = {}) => ({ id, n, lo: [0, 0, 0], hi: [0.6, 0.9, 0.6], ...extra });
  assert.equal(M3.funcOf(box("a", "Vaskemaskine")), "washer");
  assert.equal(M3.funcOf(box("b", "", { fk: "micro" })), "micro");
  assert.equal(M3.funcOf(box("c", "Sofabord", { fk: "coffee" })), null);
  assert.equal(M3.funcOf(box("d", "Indbygget ovn", { k: "oven" })), "oven");
  assert.equal(M3.funcOf(box("e", "", { lamp: 0 })), "light");
  assert.equal(M3.funcOf(box("f", "Højttaler i hjørnet", { fk: "sonos" })), "speaker");
  const R = { items: [box("s1", "", { fk: "sonos" }), box("s2", "", { fk: "sonos" }), box("o", "Ovn", { k: "oven" })], lamps: [] };
  const ctx = { data: { model3d: { things: { "r1:o": { ent: "sensor.oven" } }, extra: { r1: [{ id: "s1", fk: "sonos", ent: "media_player.a" }] } }, appliances: [] }, hass: { states: { "media_player.a": { state: "paused" }, "sensor.oven": { state: "Run" } } } };
  assert.equal(M3.pieceEnt(ctx, "r1", R, R.items[0]), "media_player.a");
  assert.equal(M3.pieceEnt(ctx, "r1", R, R.items[2]), "sensor.oven");
  const linked = R.items.filter((it) => M3.pieceEnt(ctx, "r1", R, it)).map((it) => { const kind = M3.funcOf(it), ent = M3.pieceEnt(ctx, "r1", R, it); return { kind, it, ent, on: M3.linkedOn(ctx, kind, ent) }; });
  // its own player is paused: that speaker is still; another player of the room plays: the other speaker rings
  const got = M3.liveOf(ctx, "r1", R, [{ kind: "oven", on: false, ent: "sensor.oven" }], [{ tv: false, playing: true }], linked).map((x) => x.kind + ":" + x.it.id);
  assert.deepEqual(got.sort(), ["oven:o", "speaker:s2"]);
});

await atest("0.45: an air fryer is an appliance of its own (its kind, its piece in 3D)", async () => {
  const A = await import(FE("hv-appliances.js"));
  assert.equal(A.guessKind("sensor.xiaomi_de_917403603_maf65_status_p_2_1", "Xiaomi Smart Air Fryer 6.5L Operating status"), "airfryer");
  assert.equal(A.guessKind("sensor.ovn_operation_state", "Ovn"), "oven");
  assert.ok(A.KINDS.includes("airfryer"));
  const M3 = await import(FE("hv-m3.js"));
  assert.equal(M3.funcOf({ fk: "airfryer", n: "" }), "airfryer");
  assert.equal(M3.funcOf({ k: "", n: "Mikroovn" }), "micro");
});

await atest("0.46: EV chargers, heat pumps and ventilation are found; thermostats and cars are not appliances", async () => {
  const A = await import(FE("hv-appliances.js"));
  assert.equal(A.guessKind("sensor.garage_min_ok_ladepakke_charging_state", "Min OK ladepakke Charging state"), "charger");
  assert.equal(A.guessKind("sensor.easee_home_status", "Easee Home status"), "charger");
  assert.equal(A.guessKind("climate.vaerksted_varmepumpe", "Værksted varmepumpe"), "heatpump");
  assert.equal(A.guessKind("climate.remote_lscontrol_dk_ventilation", "Nilan CTS 400"), "vent");
  assert.equal(A.guessKind("climate.genvex_optima", "Genvex"), "vent");
  assert.notEqual(A.guessKind("climate.wavin_climate_stue", "Wavin stue"), "heatpump");
  assert.notEqual(A.guessKind("climate.model3_climate", "Tesla Model 3"), "heatpump");
  assert.equal(A.guessKind("vacuum.braava", "Braava mop"), "vacuum");
  assert.ok(A.KINDS.includes("charger"));
});

await atest("0.47: rooms made by an older builder are offered a rebuild", async () => {
  const M3 = await import(FE("hv-m3.js"));
  const ctx = { data: { model3d: { rooms: { a: { rev: "x" }, b: { rev: "y", bv: M3.BUILD_V }, c: { rev: "z", bv: 0 } } } } };
  assert.deepEqual(M3.stale3(ctx).sort(), ["a", "c"]);
  assert.deepEqual(M3.stale3({ data: {} }), []);
});

await atest("0.48: ventilation is on the loft unless a room is chosen for it", async () => {
  const A = await import(FE("hv-appliances.js"));
  const ctx = { data: { house: { rooms: [], items: [] } }, hass: { states: {}, areas: {}, entities: {} }, area: () => null };
  assert.equal(A.applianceRoom(ctx, { id: "v", entity: "fan.v", kind: "vent" }), A.LOFT);
  assert.equal(A.applianceRoom(ctx, { id: "v", entity: "fan.v", kind: "vent", room: "bryggers" }), "bryggers");
  assert.equal(A.applianceRoom(ctx, { id: "w", entity: "sensor.w", kind: "washer", room: A.LOFT }), A.LOFT);
});

/* ---- a drawn house becomes 3D (0.53): Husbyggeren's drawing → a .glb → the same reading as a family's own file */
const Drawn = await import(FE("hv-m3-drawn.js"));
test("0.53: a drawn house is made into 3D: its rooms, doors, windows and lamps are found", () => {
  const house = {
    rooms: [
      { id: "a", name: "A", pts: [[0, 0], [300, 0], [300, 240], [0, 240]] },
      { id: "b", name: "B", pts: [[300, 0], [540, 0], [540, 240], [300, 240]] },
      { id: "c", name: "C", pts: [[0, 240], [180, 240], [180, 420], [0, 420]] },
    ],
    walls: [{ id: "h", k: "hedge", a: [0, 500], b: [500, 500] }],
    items: [
      { type: "door", id: "d1", x: 300, y: 120, w: 54, ang: 90 },
      { type: "door", id: "d2", x: 90, y: 240, w: 54, ang: 0 },
      { type: "window", id: "w1", x: 150, y: 0, w: 72, ang: 0 },
      { type: "light", lk: "pendant", id: "l1", name: "P", x: 150, y: 120 },
      { type: "light", lk: "spot", id: "l2", name: "S", x: 60, y: 330 },
      { type: "light", lk: "garden", id: "l3", name: "G", x: 60, y: 600 },
    ],
  };
  // each wall once: the side two rooms share is one thin wall, the rest thick outer walls; the hedge is no wall
  const W = Drawn._test.wallsOf(house);
  assert.equal(W.filter((w) => w.t < 0.2).length, 2, JSON.stringify(W.map((w) => [w.a, w.b, w.t])));
  assert.ok(W.every((w) => w.a[1] < 450 && w.b[1] < 450));
  assert.equal(Drawn.drawnGlb({ rooms: [] }), null);
  const G = Glb.parseGlb(Drawn.drawnGlb(house, { pendant: "pendant", spot: "spot", garden: "garden" }));
  const A = Plan.analyse(G, house);
  assert.deepEqual(A.rooms.map((r) => [r.id, r.how]).sort(), [["a", "found"], ["b", "found"], ["c", "found"]]);
  assert.ok(A.rooms.every((r) => r.map && Math.abs(r.map.sx - 1 / 60) < 0.002));
  assert.deepEqual(A.lamps.map((L) => [L.kind, L.room]).sort(), [["pendant", "a"], ["spot", "c"]]);
  assert.equal(A.ops.filter((o) => o.kind === "door").length, 2);
  assert.equal(A.ops.filter((o) => o.kind === "window").length, 1);
  const mesh = Build.buildRoom(G, A, A.rooms.find((r) => r.id === "a"), { rtype: "living", lamps: A.lamps.filter((L) => L.room === "a") });
  assert.ok(mesh.F.length > 300 && mesh.ops.length >= 2, `ops ${mesh.ops.length}`);
});

/* ---- the occasions on the house front (0.55): what goes in which window and in the garden */
const Pynt = await import(FE("hv-husfront-deco.js"));
const Decor = await import(FE("hv-decor.js"));
test("0.55: the occasions on the house: windows, a sill that is hidden, a door's glass, the flag kept on the screen", () => {
  const n = (h, cls) => (h.match(new RegExp(`class="hfp ${cls}"`, "g")) || []).length;
  // a wide window, a square one, one with a hedge before it, a door's glass
  const c = { size: [1000, 400], windows: [{ box: [100, 200, 180, 250] }, { box: [300, 200, 345, 250] }, { box: [500, 200, 590, 260], sill: false }, { box: [400, 200, 412, 255] }] };
  const jul = Pynt.pyntHtml("jul", c, { lit: true });
  assert.equal(n(jul, "starL"), 2 + 1 + 2 + 1);
  assert.equal(n(jul, "bridgeL"), 2, "candlesticks only where something can stand");
  assert.equal(n(Pynt.pyntHtml("jul", c), "starD"), 6, "by day the stars are not lit");
  assert.equal(n(Pynt.pyntHtml("maj4", c, { lit: true }), "candleL"), 2 + 2 + 1);
  assert.equal(Pynt.pyntHtml("maj4", c), "", "the candles are lit in the evening");
  const hw = Pynt.pyntHtml("halloween", { ...c, pumpkins: [[600, 380, 20], [620, 382, 12], [640, 380, 20, 0]] }, { lit: true });
  assert.equal(n(hw, "pumpL"), 2 + 1);
  assert.equal(n(hw, "plainN"), 2);
  assert.equal((hw.match(/<path /g) || []).length, 3, "a cobweb in each wide window");
  assert.equal(n(Pynt.pyntHtml("paaske", { ...c, flowers: [[300, 300, 50]] }), "eggs"), 3);
  assert.equal(n(Pynt.pyntHtml("fastelavn", c), "feath"), 2);
  assert.ok(!Pynt.pyntHtml("grundlov", { ...c, flag: [50, 350, 276] }).includes("hfp-flag"), "the flag waits for the morning");
  const fl = Pynt.pyntHtml("grundlov", { ...c, flag: [50, 350, 276] }, { flag: true, seen: [120, 880] });
  const x = +fl.match(/hfp-at" style="left:([\d.]+)px/)[1];
  assert.ok(x > 120 + 760 * 0.09 && x < 400, `the flag at ${x} is on the screen`);
  assert.ok(Pynt.pyntHtml("sankthans", { ...c, fire: [500, 380] }, { fire: true }).includes("hfp-logs"));
  assert.equal(Pynt.pyntHtml("sankthans", { ...c, fire: [500, 380] }), "", "the bonfire burns in the evening");
  assert.equal(Pynt.pyntHtml("nytaar", c), "", "new year is in the sky");
  // 4 May is one of the occasions, on its day
  const may = Decor.activeDecor(new Date(2027, 4, 4, 20), {}, []);
  assert.deepEqual(may.map((d) => d.key), ["maj4"]);
});

/* ---- the kept 3D file in pieces (0.56.1) */
const Sky = await import(FE("hv-himmel.js"));
const Cielo = await import(FE("hv-cielo.js"));
test("0.63: the house picture's own sky: found per column above the roof, none in a picture without sky", () => {
  // 40 × 30: blue sky, a white cloud at the top left, a dark roof rising to row 8 in the middle, a lamp post at x=5
  const w = 40, h = 30, px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const roof = 8 + Math.abs(x - 20) * 0.5, i = (y * w + x) * 4;
      let c = [110, 160, 225];
      if (y < 4 && x < 10) c = [235, 238, 240];
      if (y >= roof || (x === 5 && y > 3)) c = [70, 62, 60];
      px.set([...c, 255], i);
    }
  const rows = Sky.skylineOf(px, w, h);
  assert.ok(rows && rows.length === w);
  assert.ok(rows[20] >= 8 && rows[20] <= 9, "the roof top " + rows[20]);
  assert.equal(rows[0], 18);
  assert.ok(rows[5] >= 15, "a single lamp post column is smoothed away: " + rows[5]);
  // a picture whose sky is already transparent (0.63.2): the same line, from the transparent pixels
  const roofOnly = (clear) => {
    const q = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) q.set(y >= 8 + Math.abs(x - 20) * 0.5 ? [70, 62, 60, 255] : clear ? [0, 0, 0, 0] : [110, 160, 225, 255], (y * w + x) * 4);
    return q;
  };
  assert.deepEqual(Sky.skylineOf(roofOnly(true), w, h), Sky.skylineOf(roofOnly(false), w, h));
  // a picture of only a house (no sky): nothing to cut
  const dark = new Uint8ClampedArray(w * h * 4).map((v, i) => (i % 4 === 3 ? 255 : 60));
  assert.equal(Sky.skylineOf(dark, w, h), null);
  // all sky (not a house front): nothing to cut either
  const blue = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) blue.set([110, 160, 225, 255], i * 4);
  assert.equal(Sky.skylineOf(blue, w, h), null);
});
test("0.63: the sun and the moon from Cielo's almanac for a Danish December day", () => {
  const t = new Date(2026, 11, 15, 12).getTime(), a = Cielo.almanac(t, 55.68, 12.57);
  const rise = a.sun.find((e) => e.type === "rise"), set = a.sun.find((e) => e.type === "set");
  assert.ok(rise && set, "the sun rises and sets");
  const hr = (ms) => new Date(ms).getHours() + new Date(ms).getMinutes() / 60;
  assert.ok(hr(rise.t) > 8.3 && hr(rise.t) < 8.9, "sunrise " + hr(rise.t));
  assert.ok(hr(set.t) > 15.3 && hr(set.t) < 15.9, "sunset " + hr(set.t));
  assert.ok(a.moon.fraction >= 0 && a.moon.fraction <= 1 && a.moon.phase >= 0 && a.moon.phase < 1);
  assert.ok(Cielo.sunPosition(t, 55.68, 12.57).alt > 0, "the sun is up at noon");
});
const M3K = await import(FE("hv-m3.js"));
await (async () => {
  const name = "0.56.1: the kept 3D file comes in pieces, a piece that fails is asked again";
  try {
  const all = new Uint8Array(20 << 20).map((_, i) => i % 251);
  let calls = 0, broke = 0;
  const hass = {
    fetchWithAuth: async (url, init) => {
      calls++;
      const [, a, z] = /bytes=(\d+)-(\d+)/.exec(init.headers.Range).map(Number);
      if (a === 8 << 20 && !broke++) throw new TypeError("network");
      const e = Math.min(z, all.length - 1);
      return new Response(all.slice(a, e + 1), { status: 206, headers: { "Content-Range": `bytes ${a}-${e}/${all.length}` } });
    },
  };
  const seen = [];
  const buf = new Uint8Array(await M3K.keptGlb(hass, (p) => seen.push(p)));
  assert.equal(buf.length, all.length);
  assert.ok(buf.every((v, i) => v === all[i]), "the same bytes");
  assert.equal(calls, 4, "three pieces and one again");
  assert.equal(seen.at(-1), 1);
  await assert.rejects(M3K.keptGlb({ fetchWithAuth: async () => new Response("{}", { status: 404 }) }), (e) => e.code === "nofile");
    passed++;
    console.log(`ok   ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL ${name}\n     ${String(err?.stack || err).split("\n").slice(0, 4).join("\n     ")}`);
  }
})();

console.log(failed ? `${failed} of ${failed + passed} failed` : `all ${passed} passed`);
process.exit(failed ? 1 : 0);
