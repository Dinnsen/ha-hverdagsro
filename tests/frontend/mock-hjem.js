/* Fixture for the fake Home Assistant (mock-hass.js): Hjem and the room picker (0.33.0 Hurtighjul), Tryghed and Ting
   (0.32.0). Adds to the home of mock-hass.js and mock-rum.js: motion in the kitchen 6 minutes ago, a kitchen smoke
   alarm, a water sensor in the bathroom with an almost empty battery (4 %), a battery on the living room's motion
   sensor, a Browser Mod browser placed in the kitchen (used when a test sets localStorage "browser_mod-browser-id" to
   "kokken-tablet"), an icon on the living room's area, and the recorder's answers for them (today's logbook, a battery statistic).
   Hooks (all optional, see FIXTURES in mock-hass.js): states(S, h), registry(reg, h), data(D, h), ws(msg, env),
   service(call, env). */

const MOTION_K = "binary_sensor.bevaegelse_kokken", SMOKE_K = "binary_sensor.rog_kokken", WATER = "binary_sensor.vand_bad", WATER_BAT = "sensor.vand_bad_battery";
const MOTION_S_BAT = "sensor.bevaegelse_stue_battery", BM = "sensor.kokken_tablet_browser_path";
const DEV_MK = "dev_bev_kokken", DEV_WATER = "dev_vand_bad", DEV_MS = "dev_bev_stue", DEV_BM = "dev_bm_kokken";

export function states(S, h) {
  const ago = (min) => h.iso(new Date(Date.now() - min * 60000));
  S[MOTION_K] = { ...h.st(MOTION_K, "off", { friendly_name: "Bevægelse køkken", device_class: "motion" }), last_changed: ago(6) };
  S[SMOKE_K] = { ...h.st(SMOKE_K, "off", { friendly_name: "Røgalarm køkken", device_class: "smoke" }), last_changed: h.iso(h.day(-3, 9, 0)) };
  S[WATER] = { ...h.st(WATER, "off", { friendly_name: "Vand under vasken", device_class: "moisture" }), last_changed: h.iso(h.day(-1, 22, 0)) };
  S[WATER_BAT] = h.st(WATER_BAT, "4", { friendly_name: "Vand under vasken batteri", device_class: "battery", unit_of_measurement: "%" });
  S[MOTION_S_BAT] = h.st(MOTION_S_BAT, "76", { friendly_name: "Bevægelse stue batteri", device_class: "battery", unit_of_measurement: "%" });
  S[BM] = h.st(BM, "/hverdagsro", { friendly_name: "kokken-tablet Browser path" });
}

export function registry(reg) {
  // 0.33.0: an area with its own icon (the room list uses it when the frontend has ha-icon)
  if (reg.areas.stue) reg.areas.stue.icon = "mdi:sofa";
  reg.devices[DEV_MK] = { id: DEV_MK, name: "Bevægelse køkken", manufacturer: "Aqara", model: "Motion sensor P1", area_id: "kokken" };
  reg.devices[DEV_WATER] = { id: DEV_WATER, name: "Vandsensor", manufacturer: "Aqara", model: "Water leak sensor", area_id: "bad" };
  reg.devices[DEV_MS] = { id: DEV_MS, name: "Bevægelse stue", manufacturer: "Aqara", model: "Motion sensor P1", area_id: "stue" };
  reg.devices[DEV_BM] = { id: DEV_BM, name: "kokken-tablet", identifiers: [["browser_mod", "kokken-tablet"]], manufacturer: "Browser Mod", area_id: "kokken" };
  const put = (id, patch) => reg.entities[id] && Object.assign(reg.entities[id], patch);
  put(MOTION_K, { device_id: DEV_MK, area_id: null, platform: "zha" });
  put(SMOKE_K, { area_id: "kokken", platform: "zha" });
  put(WATER, { device_id: DEV_WATER, area_id: null, platform: "zha" });
  put(WATER_BAT, { device_id: DEV_WATER, area_id: null, platform: "zha", entity_category: "diagnostic" });
  put("binary_sensor.bevaegelse_stue", { device_id: DEV_MS, area_id: null, platform: "zha" });
  put(MOTION_S_BAT, { device_id: DEV_MS, area_id: null, platform: "zha", entity_category: "diagnostic" });
  put(BM, { device_id: DEV_BM, area_id: null, platform: "browser_mod" });
}

const MINE = new Set([MOTION_K, SMOKE_K, WATER, "light.kokken", "media_player.kokken", "light.bad"]);
const at = (h, m) => {
  const x = new Date();
  x.setHours(h, m, 0, 0);
  return x;
};
function logbook(msg) {
  const ids = new Set(msg.entity_ids || []);
  if (![...ids].some((id) => MINE.has(id))) return undefined;
  const e = (h, m, entity_id, state) => ({ when: at(h, m).getTime() / 1000, entity_id, state, name: "" });
  return [
    e(6, 40, "light.kokken", "on"),
    e(6, 41, MOTION_K, "on"),
    e(6, 44, MOTION_K, "off"),
    e(7, 55, "light.kokken", "off"),
    e(11, 30, MOTION_K, "on"),
    e(11, 33, MOTION_K, "off"),
    e(12, 5, "media_player.kokken", "playing"),
    e(12, 40, "media_player.kokken", "paused"),
    e(14, 50, "light.kokken", "on"),
    e(14, 52, MOTION_K, "on"),
    e(14, 58, MOTION_K, "off"),
    e(15, 1, "media_player.kokken", "playing"),
  ].filter((x) => x.when * 1000 <= Date.now() && ids.has(x.entity_id));
}
/* The water sensor's battery: changed 70 days ago (a jump to 100 %), falling since then. */
function statistics(msg) {
  const ids = msg.statistic_ids || [];
  const out = {};
  for (const id of ids) {
    if (id !== WATER_BAT && id !== MOTION_S_BAT) continue;
    const rows = [];
    const start = new Date(msg.start_time || Date.now() - 864e5).getTime(), step = msg.period === "day" ? 864e5 : 3600e3;
    for (let t = start; t < Date.now(); t += step) {
      const daysAgo = (Date.now() - t) / 864e5;
      const v = id === MOTION_S_BAT ? 80 - (120 - daysAgo) * 0.04 : daysAgo > 70 ? Math.max(2, 30 - (180 - daysAgo) * 0.25) : 4 + (daysAgo / 70) * 92;
      rows.push({ start: t, end: t + step, mean: v, min: v - 0.5, max: v + 0.5, state: v });
    }
    out[id] = rows;
  }
  return Object.keys(out).length ? out : undefined;
}

export function ws(msg) {
  if (msg.type === "logbook/get_events") return logbook(msg);
  if (msg.type === "recorder/statistics_during_period") return statistics(msg);
  return undefined;
}
