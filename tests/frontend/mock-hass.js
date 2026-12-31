/* A fake Home Assistant for trying the panel in a browser without Home Assistant.
   It implements the hverdagsro/* websocket commands in memory, the way the integration does,
   and a small, made-up home: the Hansen family (two parents, two children).
   0.32.0: the fixture files mock-rum.js, mock-appl.js, mock-price.js and mock-hjem.js add to that home (see FIXTURES). */
import * as fxRum from "./mock-rum.js";
import * as fxAppl from "./mock-appl.js";
import * as fxPrice from "./mock-price.js";
import * as fxHjem from "./mock-hjem.js";

const now = new Date();
const iso = (d) => d.toISOString();
const day = (n, h = 0, m = 0) => {
  const d = new Date(now);
  d.setDate(d.getDate() + n);
  d.setHours(h, m, 0, 0);
  return d;
};
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function st(entity_id, state, attributes = {}) {
  return { entity_id, state, attributes, last_changed: iso(day(0, 7, 12)), last_updated: iso(day(0, 7, 12)), context: { id: "x" } };
}

/* The fixture files. Each may export (all optional):
     states(S, h)        add, change or delete states in S (S[id] = h.st(id, state, attributes))
     registry(reg, h)    reg = { areas, entities, devices } (entities: { entity_id, area_id, device_id, platform,
                         translation_key?, entity_category?, hidden? })
     data(D, h)          Hverdagsro's stored data of a set-up family (appliances, house, settings …)
     ws(msg, env)        the answer to a websocket command, or undefined when it is not the fixture's; when several
                         answer, arrays are joined and objects merged (logbook, history, statistics)
     service(call, env)  after a call_service ({ domain, service, data }): change env.states like the device would
   h = { st, iso, day, ymd, now }; env = { states, store, calls }. */
const FIXTURES = [fxRum, fxAppl, fxPrice, fxHjem];
const H = { st, iso, day: (n, hh, mm) => day(n, hh, mm), ymd: (d) => ymd(d), now };

/* the scenes made in Home Assistant's scene editor (callApi config/scene/config/<id>) */
const SCENE_CFG = { v: null };
export function demoStates() {
  const S = {};
  const add = (s) => (S[s.entity_id] = s);
  add(st("sun.sun", "above_horizon", { next_rising: iso(day(1, 7, 31)), next_setting: iso(day(0, 16, 42)), elevation: 14 }));
  add(st("person.anna", "home", { friendly_name: "Anna", user_id: "u-anna", device_trackers: ["device_tracker.anna_telefon"] }));
  add(st("device_tracker.anna_telefon", "home", { friendly_name: "Annas telefon", source_type: "gps" }));
  add(st("sensor.anna_telefon_battery_level", "45", { friendly_name: "Annas telefon batteri", device_class: "battery", unit_of_measurement: "%" }));
  add(st("person.mads", "not_home", { friendly_name: "Mads", user_id: "u-mads" }));
  add(st("person.ida", "home", { friendly_name: "Ida", user_id: "u-ida" }));
  add(st("person.oskar", "home", { friendly_name: "Oskar" }));
  add(st("weather.forecast_home", "rainy", { friendly_name: "Hjemme", temperature: 9.4, humidity: 88, wind_speed: 6.1, temperature_unit: "°C" }));
  for (const [id, name, on, extra] of [
    ["stue", "Stue", true, { brightness: 180, color_mode: "color_temp", color_temp_kelvin: 2700, supported_color_modes: ["color_temp"] }],
    ["kokken", "Køkken", true, { brightness: 230, color_mode: "color_temp", color_temp_kelvin: 3200, supported_color_modes: ["color_temp"] }],
    ["ida", "Idas værelse", true, { brightness: 120, color_mode: "rgbww", rgb_color: [255, 120, 200], supported_color_modes: ["rgbww"] }],
    ["oskar", "Oskars værelse", false, { supported_color_modes: ["brightness"] }],
    ["sovevaerelse", "Soveværelse", false, { supported_color_modes: ["color_temp"] }],
    ["bad", "Badeværelse", false, { supported_color_modes: ["brightness"] }],
    ["have", "Haven", false, { supported_color_modes: ["onoff"] }],
  ])
    add(st(`light.${id}`, on ? "on" : "off", { friendly_name: name, ...extra }));
  add(st("media_player.stue", "playing", { friendly_name: "Stue", volume_level: 0.32, is_volume_muted: false, media_title: "Solskin", media_artist: "Familiebåndet", media_album_name: "Hverdag", media_content_id: "x-sonos-spotify:spotify%3atrack%3aq0?sid=9", queue_position: 1, queue_size: 9, media_duration: 214, media_position: 63, media_position_updated_at: iso(now), supported_features: 4127295, group_members: ["media_player.stue", "media_player.kokken"], source_list: ["Spotify", "Radio"], source: "Spotify" }));
  add(st("media_player.kokken", "playing", { friendly_name: "Køkken", volume_level: 0.25, is_volume_muted: false, media_title: "Solskin", media_artist: "Familiebåndet", supported_features: 4127295, group_members: ["media_player.stue", "media_player.kokken"] }));
  add(st("media_player.ida", "paused", { friendly_name: "Idas højttaler", icon: "tst:speaker", volume_level: 0.18, media_title: "Godnathistorie", media_artist: "Radio", supported_features: 4127295 }));
  add(st("media_player.tv_stue", "playing", { friendly_name: "TV i stuen", supported_features: 21437, media_content_type: "tvshow", media_title: "Bamses billedbog", media_series_title: "DR Ramasjang" }));
  add(st("alarm_control_panel.huset", "disarmed", { friendly_name: "Huset", code_arm_required: false, supported_features: 63, code_format: null }));
  add(st("binary_sensor.hoveddor", "off", { friendly_name: "Hoveddør", device_class: "door" }));
  add(st("binary_sensor.terrassedor", "on", { friendly_name: "Terrassedør", device_class: "door" }));
  add(st("binary_sensor.vindue_ida", "off", { friendly_name: "Vindue Ida", device_class: "window" }));
  add(st("binary_sensor.bevaegelse_stue", "on", { friendly_name: "Bevægelse stue", device_class: "motion" }));
  add(st("binary_sensor.rog_gang", "off", { friendly_name: "Røgalarm gang", device_class: "smoke" }));
  add(st("lock.hoveddor", "locked", { friendly_name: "Lås hoveddør" }));
  add(st("cover.garageport", "closed", { friendly_name: "Garageport", device_class: "garage" }));
  add(st("cover.stue_gardin", "open", { friendly_name: "Gardin stue", device_class: "curtain", current_position: 100 }));
  add(st("camera.indkorsel", "idle", { friendly_name: "Indkørsel", entity_picture: "/api/camera_proxy/camera.indkorsel?token=x" }));
  add(st("todo.indkob", "3", { friendly_name: "Indkøb", supported_features: 15 }));
  add(st("todo.huskeliste", "1", { friendly_name: "Huskeliste", supported_features: 15 }));
  add(st("calendar.familie", "off", { friendly_name: "Familie", message: "Svømning" }));
  add(st("calendar.ida", "off", { friendly_name: "Ida" }));
  add(st("calendar.ida_skema", "off", { friendly_name: "Idas skema" }));
  add(st("calendar.madplan", "off", { friendly_name: "Madplan", message: "Lasagne" }));
  add(st("calendar.affald", "off", { friendly_name: "Affald" }));
  add(st("sensor.restaffald", ymd(day(1)), { friendly_name: "Restaffald", device_class: "date" }));
  add(st("sensor.papir", ymd(day(6)), { friendly_name: "Papir og pap", device_class: "date" }));
  const prices = Array.from({ length: 24 }, (_, h) => ({ hour: iso(day(0, h)), price: +(1.2 + Math.sin((h - 6) / 3.5) * 0.9 + (h >= 17 && h <= 20 ? 1.4 : 0)).toFixed(2) }));
  const tomorrow = Array.from({ length: 24 }, (_, h) => ({ hour: iso(day(1, h)), price: +(0.9 + Math.sin((h - 6) / 3.5) * 0.7 + (h >= 17 && h <= 20 ? 1.2 : 0)).toFixed(2) }));
  add(st("sensor.tesla_model_3_status", "unplugged", { friendly_name: "Tesla Model 3 Status", soc: 68, target_soc: 100, connected: false, options: ["unplugged", "planned", "charging", "complete"] }));
  add(st("sensor.tesla_model_3_summary", "04.00-06.28 · 14,07 kr.", { friendly_name: "Tesla Model 3 Summary" }));
  add(st("sensor.mercedes_eqb_status", "charging", { friendly_name: "Mercedes EQB Status", soc: 97, target_soc: 100, connected: true }));
  add(st("sensor.mercedes_eqb_summary", "05.00-05.23 · 2,22 kr.", { friendly_name: "Mercedes EQB Summary" }));
  add(st("sensor.kaffemaskine_operation_state", "ready", { friendly_name: "Kaffemaskine Operation state", device_class: "enum" }));
  add(st("switch.torretumbler_power", "off", { friendly_name: "Tørretumbler Power" }));
  add(st("sensor.elpris", "2.31", { friendly_name: "Elpris", unit_of_measurement: "kr/kWh", raw_today: prices, raw_tomorrow: tomorrow }));
  add(st("sensor.vaskemaskine_status", "running", { friendly_name: "Vaskemaskine" }));
  add(st("sensor.vaskemaskine_tid_tilbage", "38", { friendly_name: "Vaskemaskine tid tilbage", unit_of_measurement: "min" }));
  add(st("sensor.opvasker_status", "off", { friendly_name: "Opvasker" }));
  add(st("vacuum.robotstovsuger", "cleaning", { friendly_name: "Robotstøvsuger", battery_level: 64 }));
  add(st("lawn_mower.plaeneklipper", "docked", { friendly_name: "Plæneklipper" }));
  add(st("sensor.tesla_battery", "68", { friendly_name: "Tesla batteri", unit_of_measurement: "%", device_class: "battery" }));
  add(st("sensor.lader_status", "charging", { friendly_name: "Lader status" }));
  add(st("sensor.stue_temperatur", "21.4", { friendly_name: "Stue temperatur", unit_of_measurement: "°C", device_class: "temperature" }));
  add(st("script.godnat", "off", { friendly_name: "Godnat" }));
  // a network access point's status light in the kitchen (UniFi: entity_category config) – not a lamp
  add(st("light.adgangspunkt_led", "on", { friendly_name: "Adgangspunkt LED", color_mode: "onoff", supported_color_modes: ["onoff"] }));
  add(st("scene.film", "2026-01-01T00:00:00", { friendly_name: "Filmaften" }));
  for (const f of FIXTURES) f.states?.(S, H);
  return S;
}

export function demoRegistry(states) {
  const areas = {
    stue: { area_id: "stue", name: "Stue", floor_id: null },
    kokken: { area_id: "kokken", name: "Køkken", floor_id: null },
    ida: { area_id: "ida", name: "Idas værelse", floor_id: null },
    oskar: { area_id: "oskar", name: "Oskars værelse", floor_id: null },
    sovevaerelse: { area_id: "sovevaerelse", name: "Soveværelse", floor_id: null },
    bad: { area_id: "bad", name: "Badeværelse", floor_id: null },
    bryggers: { area_id: "bryggers", name: "Bryggers", floor_id: null },
    kontor: { area_id: "kontor", name: "Kontor", floor_id: null },
    have: { area_id: "have", name: "Have", floor_id: null },
  };
  const areaOf = { "cover.stue_gardin": "stue", "light.stue": "stue", "light.kokken": "kokken", "light.adgangspunkt_led": "kokken", "light.ida": "ida", "light.oskar": "oskar", "light.sovevaerelse": "sovevaerelse", "light.bad": "bad", "light.have": "have", "media_player.stue": "stue", "media_player.kokken": "kokken", "media_player.ida": "ida", "media_player.tv_stue": "stue", "binary_sensor.vindue_ida": "ida", "binary_sensor.terrassedor": "stue", "binary_sensor.bevaegelse_stue": "stue", "sensor.vaskemaskine_status": "bryggers", "sensor.stue_temperatur": "stue" };
  const entities = {};
  for (const id of Object.keys(states)) entities[id] = { entity_id: id, area_id: areaOf[id] || null, device_id: null, platform: id.split(".")[0] === "media_player" ? "sonos" : "demo" };
  const devices = {
    dev_tesla: { id: "dev_tesla", name: "Tesla Model 3" },
    dev_eqb: { id: "dev_eqb", name: "Mercedes EQB" },
    dev_anna: { id: "dev_anna", name: "Annas iPhone" },
    dev_kaffe: { id: "dev_kaffe", name: "Kaffemaskine" },
    dev_tumbler: { id: "dev_tumbler", name: "Tørretumbler" },
  };
  const put = (id, device_id, platform) => entities[id] && Object.assign(entities[id], { device_id, platform });
  if (entities["light.adgangspunkt_led"]) Object.assign(entities["light.adgangspunkt_led"], { platform: "unifi", entity_category: "config" });
  put("sensor.tesla_model_3_status", "dev_tesla", "ev_household_planner");
  put("sensor.tesla_model_3_summary", "dev_tesla", "ev_household_planner");
  put("sensor.mercedes_eqb_status", "dev_eqb", "ev_household_planner");
  put("sensor.mercedes_eqb_summary", "dev_eqb", "ev_household_planner");
  put("device_tracker.anna_telefon", "dev_anna", "mobile_app");
  put("sensor.anna_telefon_battery_level", "dev_anna", "mobile_app");
  put("sensor.kaffemaskine_operation_state", "dev_kaffe", "home_connect");
  put("switch.torretumbler_power", "dev_tumbler", "home_connect");
  const reg = { areas, entities, devices };
  for (const f of FIXTURES) f.registry?.(reg, H);
  return reg;
}


/* EV Planner's state (ev_household_planner/subscribe): two cars, the Tesla's climate on, a week of charges. */
export function evpState() {
  const at = (d, h, m = 0) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, h, m));
  const car = (id, name, extra) => ({
    id, name, image: null, status: "planned", mode: "smart", soc: 40, target: 80, capacity: 60, power: 11, charge_power: 11,
    connected: true, home: true, elsewhere: false, charging: false, charger: { id: "c1", name: "Carport" },
    deadline: at(1, 7), trip: null, day_target: 80,
    climate: { entity: "climate." + id, on: false, inside: 14.5, outside: 6, started_at: null },
    settings: { mode: "smart", target_soc: 80, min_soc: 20, ready_by: "07:00", use_ready_by: true, schedule: { sat: "none", sun: "10:00" }, day_targets: { wed: 100 }, day_fixed: ["wed"], day_once: {}, day_off: [], climate_temperature: 21, body: "sedan", paint: "white" },
    plan: { segments: [{ start: at(0, 23), end: at(1, 3) }], start: at(0, 23), end: at(1, 3), cost: 31.5, energy: 24, end_soc: 80 },
    month: { energy: 120 },
    ...extra,
  });
  const tesla = car("tesla", "Tesla Model 3", { soc: 68, climate: { entity: "climate.tesla", on: true, inside: 17.5, outside: 6, started_at: iso(now) } });
  const eqb = car("eqb", "Mercedes EQB", { soc: 34, charging: true, status: "charging", settings: { ...car("x", "x").settings, body: "suv", paint: "black" } });
  return {
    vehicles: [tesla, eqb],
    prices: Array.from({ length: 36 }, (_, i) => ({ start: iso(new Date(+day(0, now.getHours()) + i * 3600e3)), price: 1.2 + Math.sin(i / 4) * 0.6 })),
    settings: { departures: [{ id: "morning", day: "next", time: "07:00" }, { id: "evening", day: "next", time: "17:00" }] },
    week: {
      at: iso(now),
      cars: {
        tesla: { steer: true, charges: [{ start: at(0, 23), end: at(1, 3), kwh: 24, cost: 31.5, run: 1 }, { start: at(3, 1), end: at(3, 4), kwh: 18, cost: 20, run: 2, guess: true }] },
        eqb: { steer: true, charges: [{ start: at(0, 20), end: at(0, 22), kwh: 14, cost: 22, run: 1 }] },
      },
    },
  };
}

export function demoData(setupDone = true) {
  const family = [
    { id: "anna", name: "Anna", role: "parent", person: "person.anna", color: "#EE5E52", birthday: "1988-03-14", institution: "none", skin: "standard", mode: "auto", calendar: "calendar.familie", device_tracker: null },
    { id: "mads", name: "Mads", role: "parent", person: "person.mads", color: "#3B6BF5", birthday: "1986-11-02", institution: "none", skin: "standard", mode: "auto", calendar: null, device_tracker: null },
    { id: "ida", name: "Ida", role: "child", person: "person.ida", color: "#8B5CF6", birthday: "2017-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(Math.min(28, now.getDate() + 3)).padStart(2, "0"), institution: "skole", skin: "rosa", mode: "auto", calendar: "calendar.ida", skema: "calendar.ida_skema", features: { board: true }, pet: { name: "Bølle", kind: "hund" }, device_tracker: null },
    { id: "oskar", name: "Oskar", role: "child", person: "person.oskar", color: "#1FA36A", birthday: "2021-06-20", institution: "bornehave", skin: "skov", mode: "auto", calendar: null, device_tracker: null },
  ];
  const all = [0, 1, 2, 3, 4, 5, 6];
  const missions = [
    { id: "tandboerst", title: "Børst tænder", member: "all", points: 5, days: all, time: "07:15", emoji: "🪥", part: "morning" },
    { id: "seng", title: "Red seng", member: "ida", points: 5, days: [0, 1, 2, 3, 4], time: null, emoji: "🛏️", part: "morning" },
    { id: "taske", title: "Pak skoletaske", member: "ida", points: 10, days: [0, 1, 2, 3, 4], time: "19:00", emoji: "🎒", part: "evening" },
    { id: "opvask", title: "Tøm opvaskeren", member: "ida", points: 15, days: [1, 3, 5], time: null, emoji: "🍽️", part: "afternoon" },
    { id: "legetoj", title: "Ryd legetøj op", member: "oskar", points: 10, days: all, time: "18:30", emoji: "🧸", part: "evening" },
    { id: "pyjamas", title: "Tag nattøj på", member: "oskar", points: 5, days: all, time: "19:00", emoji: "🌙", part: "evening" },
  ];
  const rewards = [
    { id: "film", title: "Vælg aftenens film", member: "all", cost: 40, emoji: "🎬" },
    { id: "is", title: "Is efter aftensmad", member: "all", cost: 25, emoji: "🍦" },
    { id: "lego", title: "Nyt LEGO-sæt", member: "ida", cost: 300, emoji: "🧱" },
    { id: "skaerm", title: "30 min. ekstra skærmtid", member: "all", cost: 60, emoji: "📱" },
  ];
  const t = ymd(now);
  const D = {
    setup_done: setupDone,
    family: setupDone ? family : [],
    modules: { missions: true, points: true, shop: true, lists: true, calendar: true, meals: true, music: true, appliances: true, security: true, house: true, decor: true, energy: true, waste: true },
    settings: {
      weather: "weather.forecast_home",
      calendars: ["calendar.familie", "calendar.ida"],
      todo: ["todo.indkob", "todo.huskeliste"],
      meals_calendar: "calendar.madplan",
      alarm: "alarm_control_panel.huset",
      media: ["media_player.stue", "media_player.kokken", "media_player.ida", "media_player.tv_stue"],
      cameras: ["camera.indkorsel"],
      quick: ["script.godnat", "scene.film"],
      price: "sensor.elpris",
      waste: [{ entity: "sensor.restaffald", name: "Restaffald", color: "#2F7D4F" }, { entity: "sensor.papir", name: "Papir og pap", color: "#2F6FED" }],
      decor: {},
      decor_days: {},
      anniversaries: { together: "2009-05-16", wedding: "2014-08-09" },
      mission_reset: "00:00",
      language: "auto",
      home_name: "Hjemme hos Hansen",
    },
    missions: setupDone ? missions : [],
    rewards: setupDone ? rewards : [],
    house: setupDone ? demoHouse() : { name: "", rooms: [], walls: [], areas: [], items: [] },
    appliances: setupDone
      ? [
          { id: "vask", entity: "sensor.vaskemaskine_status", name: "Vaskemaskine", kind: "washer", controls: ["sensor.vaskemaskine_tid_tilbage"] },
          { id: "opvask", entity: "sensor.opvasker_status", name: "Opvasker", kind: "dish", controls: [] },
          { id: "robot", entity: "vacuum.robotstovsuger", name: "Robotstøvsuger", kind: "vacuum", controls: [] },
          { id: "klipper", entity: "lawn_mower.plaeneklipper", name: "Plæneklipper", kind: "mower", controls: [] },
        ]
      : [],
    points: { ida: 135, oskar: 48 },
    game: { ida: { coins: 140, xp: 520, owned: ["fyrtaarn", "brandbil", "p:poter", "place:by-hospital", "place:by-villa", "place:by-uni", "place:by-indkob", "place:by-familiehus"], daily: "" } },
    fun: {
      day: { date: t, kind: "wave", need: 5, count: 2, keys: [], who: ["oskar"], paid: false },
      tasks: [
        { id: "t1", title: "Find noget rødt i huset", emoji: "🔴", for: [], coins: 5, real: true, by: "anna", at: iso(day(0, 15)), done: {} },
        { id: "t2", title: "Lav en dans til aftensmaden", emoji: "💃", for: ["ida"], coins: 10, real: true, by: "anna", at: iso(day(0, 16)), done: { ida: "wait" } },
      ],
      hunt: { id: "h1", by: "anna", who: ["anna", "ida", "oskar"], stars: [{ id: "s0", space: "room:ida", x: 300, y: 470 }, { id: "s1", space: "have", x: 600, y: 520 }, { id: "s2", space: "room:oskar", x: 500, y: 500 }], found: { s2: "oskar" }, at: iso(day(0, 16)), done: false },
      hide: { id: "x1", by: "oskar", space: "room:ida", x: 820, y: 560, thing: "teddy", at: iso(day(0, 16)), found_by: null },
      party: null,
      build: { i: 0, bricks: 12, who: { ida: 7, oskar: 5 }, built: [] },
      helps: [{ id: "h1", by: "oskar", for: "ida", task: "teeth", title: "Børst tænder", at: iso(day(0, 17)), ok: false }],
      votes: {},
      played: {},
    },
    routines: { helpers: [], pickups: {}, cards: [], boards: { ida: { morgen: ["op", "tis", "taend", "toj", "morgenmad", "taske"], eftermiddag: ["haand", "vand", "taske"], aften: ["taend", "tis", "ansigt"] } } },
    board_done: { ida: ["morgen:0", "morgen:1", "morgen:2"] },
    requests: [{ id: "r1", member: "ida", reward: "film", at: iso(day(0, 8, 2)), status: "pending" }],
    ledger: [{ at: iso(day(0, 7, 20)), member: "ida", delta: 5, reason: "Børst tænder", by: null }],
    done_today: { "tandboerst:ida": { at: iso(day(0, 7, 20)), by: null } },
    done_week: { [t]: { "tandboerst:ida": { at: iso(day(0, 7, 20)), by: null } } },
    me: null,
    can_manage: false,
    is_admin: false,
    today: t,
  };
  if (setupDone) for (const f of FIXTURES) f.data?.(D, H);
  return D;
}

/* A simple bungalow: 1 m = 60 units. Rooms are polygons; walls are segments; items sit on walls or in rooms. */
/* Middagsro's state: a real answer when the test server has one (MIDDAGSRO_STATE), otherwise a small week. */
let mrState = null;
async function middagsroState() {
  if (!mrState) {
    mrState = await fetch("/middagsro_state.json")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    mrState ||= {
      entry_id: "mr1",
      budget: { week: { week: 49, budget: 1200, spent: 640 } },
      latest_plan: { id: "p1", week: 49, days: ["Lasagne", "Fiskefrikadeller", "Kylling i karry"].map((dish, i) => {
        // 0.75.0: the day's date and the recipe (the kitchen screen's cooking mode)
        const d = new Date(Date.now() + i * 864e5), date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        return { dish, date, total_minutes: 30 + i * 10, servings: 4, type: "normal",
          ingredients: [{ name: "hakket oksekød", amount: "500 g" }, { name: "løg", amount: "2 stk" }, { name: "lasagneplader", amount: "1 pk" }],
          steps: [{ text: "Steg løg og kød på en stor pande.", minutes: 0 }, { text: "Kom tomat i, og lad det simre.", minutes: 15 }, { text: "Læg lasagnen sammen og bag den i ovnen.", minutes: 40 }] };
      }), shopping: [] },
      rema_list: { name: "Indkøb", items: [{ id: 1, name: "Mælk", amount: 1, bought: false, price: 11.95 }, { id: 2, name: "Bananer", amount: 6, bought: false, price: 12 }, { id: 3, name: "Rugbrød", amount: 1, bought: false, price: 18.5 }, { id: 4, name: "Bagepapir", amount: 1, bought: false, price: 6.95 }], total: 49.4 },
      settings: {},
    };
  }
  return mrState;
}

export function demoHouse() {
  const R = (id, name, rtype, pts, extra = {}) => ({ id, name, rtype, area: extra.area ?? id, light: extra.light || "", pts, ...extra });
  const W = (a, b, k = "int") => ({ id: `w${a.join("_")}_${b.join("_")}`, a, b, k });
  const I = (type, id, name, x, y, ex = {}) => ({ type, id, name, x, y, ent: "", ...ex });
  return {
    name: "Hjemme hos Hansen",
    rooms: [
      R("kokken", "Køkken", "kitchen", [[100, 100], [460, 100], [460, 400], [100, 400]], { light: "light.kokken" }),
      R("stue", "Stue", "living", [[460, 100], [900, 100], [900, 400], [460, 400]], { light: "light.stue" }),
      R("ida", "Idas værelse", "kid", [[100, 400], [340, 400], [340, 640], [100, 640]], { light: "light.ida", kid: "ida", age: "bigchild", style: "pige" }),
      R("oskar", "Oskars værelse", "kid", [[340, 400], [580, 400], [580, 640], [340, 640]], { light: "light.oskar", kid: "oskar", age: "child", style: "dreng" }),
      R("bad", "Badeværelse", "bath", [[580, 400], [720, 400], [720, 640], [580, 640]], { light: "light.bad" }),
      R("sovevaerelse", "Soveværelse", "bed", [[720, 400], [900, 400], [900, 640], [720, 640]], { light: "light.sovevaerelse" }),
    ],
    walls: [
      W([100, 100], [900, 100], "ext"), W([900, 100], [900, 640], "ext"), W([900, 640], [100, 640], "ext"), W([100, 640], [100, 100], "ext"),
      W([460, 100], [460, 400]), W([100, 400], [900, 400]), W([340, 400], [340, 640]), W([580, 400], [580, 640]), W([720, 400], [720, 640]),
    ],
    areas: [
      { id: "have", kind: "lawn", name: "Haven", pts: [[100, 700], [900, 700], [900, 960], [100, 960]] },
      { id: "terr", kind: "deck", name: "Terrasse", pts: [[560, 650], [900, 650], [900, 700], [560, 700]] },
      { id: "indk", kind: "drive", name: "Indkørsel", pts: [[100, -60], [400, -60], [400, 90], [100, 90]] },
    ],
    items: [
      I("door", "hoveddor", "Hoveddør", 300, 100, { ent: "binary_sensor.hoveddor", lock: "lock.hoveddor", dir: "h", w: 54, side: 1, hinge: "l" }),
      I("door", "terrasse", "Terrassedør", 700, 400, { ent: "binary_sensor.terrassedor", dir: "h", w: 70, side: -1, hinge: "l" }),
      I("window", "vindue_ida", "Vindue Ida", 100, 520, { ent: "binary_sensor.vindue_ida", dir: "v", w: 90, side: -1 }),
      I("motion", "bev_stue", "Bevægelse stue", 860, 140, { ent: "binary_sensor.bevaegelse_stue" }),
      I("smoke", "rog", "Røgalarm", 520, 380, { ent: "binary_sensor.rog_gang" }),
      I("camera", "cam", "Indkørsel", 120, 80, { ent: "camera.indkorsel", a: 270, s: 50, r: 200 }),
      I("speaker", "spk_stue", "Stue", 860, 360, { ent: "media_player.stue" }),
      I("speaker", "spk_kok", "Køkken", 140, 360, { ent: "media_player.kokken" }),
      I("tv", "tv", "TV", 680, 120, { ent: "media_player.tv_stue" }),
      I("vacuum", "robot", "Robotstøvsuger", 700, 300, { ent: "vacuum.robotstovsuger", appl: "robot" }),
      I("mower", "klipper", "Plæneklipper", 200, 900, { ent: "lawn_mower.plaeneklipper", appl: "klipper" }),
      I("washer", "vask", "Vaskemaskine", 130, 130, { ent: "sensor.vaskemaskine_status", appl: "vask" }),
      // Furniture put in with Husbyggeren (it comes into the game's rooms).
      I("furn", "f_sofa", "Sofa", 640, 360, { fk: "sofa", w: 230, h: 95, rot: 180 }),
      I("furn", "f_coffee", "Sofabord", 640, 270, { fk: "coffee", w: 120, h: 60, rot: 0 }),
      I("furn", "f_arm", "Lænestol", 860, 260, { fk: "arm", w: 85, h: 85, rot: 0 }),
      I("furn", "f_plant", "Plante", 880, 130, { fk: "plant", w: 50, h: 50, rot: 0 }),
      I("furn", "f_piano", "Klaver", 500, 130, { fk: "piano", w: 150, h: 60, rot: 0 }),
      I("furn", "f_counter", "Køkkenbord", 260, 120, { fk: "counter", w: 300, h: 62, rot: 0 }),
      I("furn", "f_hob", "Kogeplade", 380, 120, { fk: "hobc", w: 60, h: 60, rot: 0 }),
      I("furn", "f_fridge", "Køleskab", 430, 130, { fk: "fridgec", w: 60, h: 65, rot: 0 }),
      I("furn", "f_table", "Spisebord", 280, 320, { fk: "table", w: 200, h: 95, rot: 0 }),
      I("furn", "f_chair1", "Stol", 200, 320, { fk: "chair", w: 48, h: 50, rot: 0 }),
      I("furn", "f_chair2", "Stol", 360, 320, { fk: "chair", w: 48, h: 50, rot: 0 }),
    ],
  };
}

const USERS = {
  anna: { id: "u-anna", name: "Anna", is_admin: true, is_owner: true },
  mads: { id: "u-mads", name: "Mads", is_admin: false },
  ida: { id: "u-ida", name: "Ida", is_admin: false },
  tablet: { id: "u-tablet", name: "Køkkenskærm", is_admin: false },
  admin: { id: "u-admin", name: "Administrator", is_admin: true },
};

export function createMockHass({ user = "anna", setup = true, lang = "da", dark = false, seed = null, xp = 0, middagsro = false, husbillede = {}, husfront = {}, extra = null, model3d = null } = {}) {
  let states = seed?.states || demoStates();
  const reg = seed?.registry || demoRegistry(states);
  // Middagsro (mock=middagsro): the meal plan and the shopping list are Middagsro's, and its panel is there.
  if (middagsro) for (const id of ["calendar.madplan", "todo.indkob"]) if (reg.entities[id]) reg.entities[id].platform = "middagsro";
  const store = seed?.store || demoData(setup);
  // the household's picture of the house for the room picker (mock=kamera, mock-kamera.js); {} = none
  if (!store.husbillede) store.husbillede = husbillede;
  // … and from the front, for the top of the pages (mock=husfront, mock-front.js)
  if (!store.husfront) store.husfront = husfront;
  // 3D-hus (0.38.0): the room files kept on Home Assistant (model3d.py), here in memory
  if (model3d) store.model3d = model3d;
  const m3files = new Map();
  let m3glb = null; // the kept 3D file itself (0.47: Byg rummene igen reads it)
  let m3undo = null;
  for (const s of extra?.(st) || []) states[s.entity_id] = s;
  // a child far enough on to enter every town (xp=… in the address of the harness)
  if (xp && store.game?.ida) store.game.ida.xp = xp;
  if (seed && !setup) Object.assign(store, { setup_done: false, family: [], missions: [], rewards: [] });
  for (const [k, v] of Object.entries({ quick: [], routines: { helpers: [], pickups: {}, boards: {}, cards: [] }, pins: {}, board_done: {}, game: {}, fun: { tasks: [], hunt: null, hide: null, party: null, day: null }, osky: { accounts: {}, lists: [] } })) if (!(k in store)) store[k] = v;
  const calls = [];
  const listeners = new Set();
  const playListeners = new Set();
  const buildListeners = new Set();
  let buildNow = null;
  const users = seed?.users || USERS;
  const u = users[user] || Object.values(users)[0];
  const todoItems = seed?.todoItems || {
    "todo.indkob": [
      { uid: "1", summary: "Mælk", status: "needs_action" },
      { uid: "2", summary: "Rugbrød", status: "needs_action" },
      { uid: "3", summary: "Rosiner", status: "needs_action", description: "250 GR. / REMA 1000 ØKOLOGISKE · 13,95 kr." },
      { uid: "4", summary: "Kaffe", status: "completed" },
    ],
    "todo.huskeliste": [{ uid: "5", summary: "Madpakke fredag", status: "needs_action", due: ymd(day(4)) }],
  };

  const memberForUser = () => store.family.find((m) => m.person && states[m.person]?.attributes?.user_id === u.id) || null;
  const canManage = () => {
    const m = memberForUser();
    return m ? m.role === "parent" : !!u.is_admin;
  };
  const panelState = () => {
    const me = memberForUser();
    return JSON.parse(JSON.stringify({ ...store, me: me ? me.id : null, can_manage: canManage(), is_admin: !!u.is_admin }));
  };
  const push = () => listeners.forEach((cb) => cb(panelState()));
  const planListeners = new Set();
  const planEvent = (e) => setTimeout(() => planListeners.forEach((cb) => cb(e)), 15);
  globalThis.__planEvent = planEvent;
  const check = (memberId) => {
    if (canManage()) return;
    const me = memberForUser();
    const target = store.family.find((m) => m.id === memberId);
    if (target && ((!me && target.role === "child") || (me && me.id === target.id))) return;
    throw { code: "not_allowed", message: "Ikke tilladt" };
  };

  const ws = async (msg) => {
    calls.push(msg);
    const t = msg.type;
    // a script's own config (its fields and description), when a test has put one there (0.48)
    if (t === "script/config") {
      const c = (globalThis.__hvScriptConfig || {})[msg.entity_id];
      if (c) return c;
      throw Object.assign(new Error("Entity not found"), { code: "not_found" });
    }
    // The fixture files first: their answers to the recorder (logbook, history, statistics) and their own commands.
    const answers = [];
    for (const f of FIXTURES) {
      const r = f.ws ? await f.ws(msg, { states, store, calls }) : undefined;
      if (r !== undefined) answers.push(r);
    }
    if (answers.length === 1) return answers[0];
    if (answers.length > 1) return answers.every(Array.isArray) ? answers.flat() : answers.every((a) => a && typeof a === "object" && !Array.isArray(a)) ? Object.assign({}, ...answers) : answers[0];
    if (t === "hverdagsro/state") return panelState();
    // Forhåndsvisning (0.89.0): the party runs by hand, step by step
    if (t === "hverdagsro/party/preview") {
      store.party = { ...(store.party || {}), active: true, plan: msg.plan, block: msg.block, step: msg.step || store.party?.step || null, scene: null, preview: { music: msg.music !== false, ai: msg.ai !== false, light: msg.light !== false } };
      return { ...store.party };
    }
    if (t === "hverdagsro/party/stop" && store.party?.preview) {
      store.party = { ...store.party, active: false, step: null, preview: null };
      return { ...store.party };
    }
    // Selskab (0.86.0): Home Assistant carries out the party; here every command just answers
    if (t.startsWith("hverdagsro/party/")) return t === "hverdagsro/party/menu" ? { dishes: [{ course: "Hovedret", name: "Lasagne", desc: "Med salat" }] } : t === "hverdagsro/party/say" ? { text: "Velkommen til aftenen." } : t === "hverdagsro/party/wifi" ? { files: ["/local/billeder/wifi-gaester.png"] } : { ok: true, ...(store.party || {}) };
    if (t === "middagsro/state") return middagsroState();
    if (t === "middagsro/baskets/compare") throw { code: "not_found", message: "Ingen sammenligning i testen" };
    if (t.startsWith("middagsro/")) return t === "middagsro/search" ? [{ id: 101, name: "Letmælk 1 l", underline: "1 L / ARLA", price: 11.95, is_advertised: true }, { id: 102, name: `${msg.query[0].toUpperCase()}${msg.query.slice(1)} øko.`, underline: "1 KG", price: 14.4 }].map((p) => ({ ...p, store: "Butik B", entry_id: "mr2", wanted: "Butik A" })) : {};
    if (t === "hverdagsro/save") {
      if (!canManage()) throw { code: "not_allowed", message: "Ikke tilladt" };
      store[msg.section] = msg.section === "modules" ? { ...store.modules, ...msg.value } : msg.value;
      setTimeout(push, 10);
      return { value: store[msg.section] };
    }
    // Planlæggeren (0.68.0): ticking an item (everybody) and a made-up route with chargers along it
    if (t === "hverdagsro/planner/check") {
      for (const pl of store.planner?.plans || []) for (const b of pl.blocks || []) for (const it of b.items || []) if (pl.id === msg.plan && it.id === msg.item) it.done = msg.done;
      const pl = (store.planner?.plans || []).find((x) => x.id === msg.plan);
      if (pl) planEvent({ t: "plan", plan: JSON.parse(JSON.stringify(pl)), by: "anna", client: msg.client || "" });
      return { done: msg.done };
    }
    // 0.69.0: plans edited together – ops, new plans, presence, places and links (collab.py)
    if (t === "hverdagsro/planner/ops") {
      store.planner = store.planner || { plans: [], products: {} };
      const i = store.planner.plans.findIndex((x) => x.id === msg.plan);
      if (i < 0) throw { code: "unknown_item", message: "Ukendt" };
      const pl = mockApplyOps(store.planner.plans[i], msg.ops);
      pl.edited = { by: "anna", at: new Date().toISOString().slice(0, 16) };
      store.planner.plans[i] = pl;
      globalThis.__planOps = [...(globalThis.__planOps || []), ...msg.ops];
      planEvent({ t: "plan", plan: JSON.parse(JSON.stringify(pl)), by: "anna", client: msg.client || "" });
      return { edited: pl.edited };
    }
    if (t === "hverdagsro/planner/create") {
      store.planner = store.planner || { plans: [], products: {} };
      const pl = { days: [], blocks: [], shared: [], owner: null, kind: "plan", ...JSON.parse(JSON.stringify(msg.plan)) };
      store.planner.plans.push(pl);
      planEvent({ t: "plan", plan: JSON.parse(JSON.stringify(pl)), by: "anna", client: msg.client || "" });
      return { id: pl.id };
    }
    if (t === "hverdagsro/planner/delete") {
      store.planner.plans = store.planner.plans.filter((x) => x.id !== msg.plan);
      planEvent({ t: "gone", plan: msg.plan });
      return null;
    }
    if (t === "hverdagsro/planner/product") {
      store.planner.products = { ...(store.planner.products || {}), [msg.word]: msg.product };
      if (!msg.product) delete store.planner.products[msg.word];
      planEvent({ t: "products", products: store.planner.products });
      return null;
    }
    if (t === "hverdagsro/planner/presence") {
      globalThis.__presence = msg;
      return null;
    }
    if (t === "hverdagsro/planner/places") return [{ name: `${msg.q[0].toUpperCase()}${msg.q.slice(1)} Feriepark`, sub: "Byen", lat: 56.8, lon: 8.8, km: 177 }, { name: `${msg.q} Strand`, sub: "Kysten", lat: 56.9, lon: 8.6, km: 190 }];
    if (t === "hverdagsro/planner/link") return { title: "Opskrift på risalamande", site: "eksempel.dk" };
    if (t === "hverdagsro/planner/route") {
      if (/ingensteds/i.test(msg.to)) throw { code: "no_route", message: "Stedet blev ikke fundet" };
      const line = Array.from({ length: 40 }, (_, i) => [9.4 + i * 0.01, 55.5 + i * 0.07]);
      globalThis.__routeAsked = msg;
      const via = msg.via || [];
      return {
        to: msg.to,
        km: 420,
        minutes: 270,
        line,
        chargers: [{ name: "Ladepark Syd", operator: "Ionity", km: 150, kw: 350, lat: 56.5, lon: 9.55 }, { name: "Rasteplads Nord", operator: "Clever", km: 260, kw: 150, lat: 57.3, lon: 9.65 }],
        nochg: false,
        ...(msg.from ? { from: msg.from.name } : {}),
        ...(via.length ? { legs: via.map((v, i) => ({ name: v.name, km: 100 * (i + 1), minutes: 60 * (i + 1) })), back: { km: 380, minutes: 250, chargers: [{ name: "Ladepark Syd", operator: "Ionity", km: 200, kw: 350, lat: 56.5, lon: 9.55 }] } } : {}),
      };
    }
    if (t === "hverdagsro/model3d_commit") {
      if (!canManage()) throw { code: "not_allowed", message: "Ikke tilladt" };
      m3undo = { house: store.house, model3d: store.model3d || {} };
      store.house = msg.house;
      store.model3d = msg.model3d;
      store.model3d_undo = true;
      setTimeout(push, 10);
      return { house: store.house, model3d: store.model3d };
    }
    if (t === "hverdagsro/model3d_undo") {
      if (msg.clear) store.model3d = {};
      else if (m3undo) Object.assign(store, m3undo);
      const done = !!(msg.clear || m3undo);
      m3undo = null;
      store.model3d_undo = false;
      setTimeout(push, 10);
      return { done };
    }
    if (t === "hverdagsro/build_progress") {
      buildNow = msg.progress ? { ...msg.progress, by: "Anna", at: Date.now() / 1000 } : null;
      setTimeout(() => buildListeners.forEach((cb) => cb({ progress: buildNow })), 5);
      return null;
    }
    if (t === "hverdagsro/model3d_file") return { kept: m3files.has("glb"), size: m3files.get("glb") || 0 };
    if (t === "hverdagsro/setup_done") {
      store.setup_done = true;
      setTimeout(push, 10);
      return null;
    }
    if (t === "hverdagsro/mission") {
      check(msg.member);
      const key = `${msg.mission}:${msg.member}`;
      const m = store.missions.find((x) => x.id === msg.mission);
      const had = key in store.done_today;
      if (msg.done !== had) {
        if (msg.done) store.done_today[key] = { at: iso(new Date()), by: memberForUser()?.id || null };
        else delete store.done_today[key];
        store.done_week[store.today] = store.done_today;
        store.points[msg.member] = Math.max(0, (store.points[msg.member] || 0) + (msg.done ? m.points : -m.points));
      }
      setTimeout(push, 10);
      return { done: msg.done, points: store.points[msg.member] || 0 };
    }
    if (t === "hverdagsro/points") {
      if (!canManage()) throw { code: "not_allowed", message: "Ikke tilladt" };
      store.points[msg.member] = Math.max(0, (store.points[msg.member] || 0) + msg.delta);
      setTimeout(push, 10);
      return { points: store.points[msg.member] };
    }
    if (t === "hverdagsro/reward/request") {
      check(msg.member);
      const r = { id: Math.random().toString(36).slice(2, 8), member: msg.member, reward: msg.reward, at: iso(new Date()), status: "pending" };
      store.requests.push(r);
      if (canManage()) {
        r.status = "approved";
        store.points[msg.member] -= store.rewards.find((x) => x.id === msg.reward).cost;
      }
      setTimeout(push, 10);
      return r;
    }
    if (t === "hverdagsro/reward/decide") {
      const r = store.requests.find((x) => x.id === msg.request);
      r.status = msg.approve ? "approved" : "declined";
      if (msg.approve) store.points[r.member] -= store.rewards.find((x) => x.id === r.reward).cost;
      setTimeout(push, 10);
      return null;
    }
    if (t === "hverdagsro/theme") {
      check(msg.member);
      const m = store.family.find((x) => x.id === msg.member);
      Object.assign(m, { skin: msg.skin, mode: msg.mode });
      setTimeout(push, 10);
      return null;
    }
    if (t === "hverdagsro/prefs") {
      check(msg.member);
      if ("msg_off" in msg.prefs && !canManage()) throw { code: "not_allowed", message: "Ikke tilladt" };
      const m = store.family.find((x) => x.id === msg.member);
      for (const k of ["quick_order", "quick_hide", "msg_off", "photo", "skin", "mode", "goal", "playroom", "room_prefs", "nav"]) if (k in msg.prefs) m[k] = msg.prefs[k];
      setTimeout(push, 10);
      return null;
    }
    if (t === "hverdagsro/pin") return { ok: !store.family.find((x) => x.id === msg.member)?.has_pin || msg.pin === "1234" };
    if (t === "hverdagsro/play") {
      check(msg.member);
      const player = msg.space ? { member: msg.member, space: msg.space, x: msg.x, y: msg.y, me: msg.me || {} } : { member: msg.member, space: "" };
      setTimeout(() => playListeners.forEach((cb) => cb({ player })), 10);
      return null;
    }
    if (t === "hverdagsro/fun") {
      const f = store.fun, a = msg.action;
      if (!["task_add", "task_approve", "task_remove", "hunt_stop", "hide_stop"].includes(a)) check(msg.member);
      if (["task_add", "task_approve", "task_remove"].includes(a) && !canManage()) {
        check(msg.approver);
        const task = f.tasks.find((x) => x.id === msg.task);
        if (a !== "task_add" && (!task?.kid || task.by !== msg.approver)) throw { code: "not_allowed", message: "Kun en voksen kan det." };
      }
      const coin = (id, n) => {
        const g = (store.game[id] ||= { coins: 0, xp: 0, owned: [] });
        g.coins += n;
        g.xp += n;
      };
      if (a === "event" && f.day.kind === msg.kind && !f.day.paid) {
        f.day.count = Math.min(f.day.need, f.day.count + 1);
        if (!f.day.who.includes(msg.member)) f.day.who.push(msg.member);
        if (f.day.count >= f.day.need) {
          f.day.paid = true;
          f.day.who.forEach((id) => coin(id, 8));
          f.party = { id: "p" + Date.now(), at: iso(new Date()), reason: "day", who: f.day.who };
        }
      } else if (a === "task_add") f.tasks.push({ id: "t" + Date.now(), title: msg.title, emoji: msg.emoji || "⭐", for: msg.for || [], coins: msg.coins ?? 5, real: msg.real !== false, by: canManage() ? memberForUser()?.id || "" : msg.approver, kid: !canManage(), at: iso(new Date()), done: {} });
      else if (a === "task_done") f.tasks.find((x) => x.id === msg.task).done[msg.member] = "wait";
      else if (a === "task_approve") {
        f.tasks.find((x) => x.id === msg.task).done[msg.member] = "ok";
        coin(msg.member, 5);
      } else if (a === "task_remove") f.tasks = f.tasks.filter((x) => x.id !== msg.task);
      else if (a === "hunt_start") f.hunt = { id: "h" + Date.now(), by: msg.member, who: msg.who || [], stars: Array.from({ length: msg.n || 8 }, (_, i) => ({ id: "s" + i, space: msg.spaces[i % msg.spaces.length], x: 150 + ((i * 97) % 700), y: 380 + ((i * 53) % 200) })), found: {}, at: iso(new Date()), done: false };
      else if (a === "hunt_find") {
        f.hunt.found[msg.star] = msg.member;
        coin(msg.member, 3);
        if (Object.keys(f.hunt.found).length >= f.hunt.stars.length) {
          f.hunt.done = true;
          f.party = { id: "p" + Date.now(), at: iso(new Date()), reason: "hunt", who: [...new Set(Object.values(f.hunt.found))] };
        }
      } else if (a === "hunt_stop") f.hunt = null;
      else if (a === "hide") f.hide = { id: "x" + Date.now(), by: msg.member, space: msg.space, x: msg.x, y: msg.y, thing: msg.thing, at: iso(new Date()), found_by: null };
      else if (a === "seek") {
        if (!f.hide || f.hide.found_by || f.hide.by === msg.member) throw { code: "no_hide", message: "Der er ikke gemt noget lige nu." };
        if (msg.space === f.hide.space && Math.hypot(msg.x - f.hide.x, msg.y - f.hide.y) <= 80) {
          f.hide.found_by = msg.member;
          coin(msg.member, 10);
          f.party = { id: "p" + Date.now(), at: iso(new Date()), reason: "hide", who: [msg.member, f.hide.by] };
        }
      } else if (a === "hide_stop") f.hide = null;
      else if (a === "help_ask") (f.helps ||= []).push({ id: "h" + Date.now(), by: msg.member, for: msg.helped, task: msg.task, title: msg.title, at: iso(new Date()), ok: false });
      else if (a === "help_ok") {
        const h = f.helps.find((x) => x.id === msg.help);
        if (h && !h.ok) {
          h.ok = true;
          coin(h.by, 3);
          coin(h.for, 3);
        }
      } else if (a === "vote") {
        const d = new Date();
        d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        const wk = ymd(d);
        ((f.votes ||= {})[wk] ||= {})[msg.member] = msg.dish;
      } else if (a === "tick") {
        const p = (f.played ||= {})[msg.member] || { date: store.today, min: 0 };
        p.min += 1;
        f.played[msg.member] = p;
      }
      setTimeout(push, 10);
      return JSON.parse(JSON.stringify(f));
    }
    if (t === "hverdagsro/game") {
      check(msg.member);
      const g = (store.game[msg.member] ||= { coins: 0, xp: 0, owned: [] });
      if (msg.action === "daily") {
        if (g.daily !== store.today) {
          g.daily = store.today;
          g.coins += 5;
          g.xp += 5;
        }
      } else {
        const fresh = (msg.items || []).filter((x) => !g.owned.includes(x));
        if (fresh.length) {
          if ((msg.cost || 0) > g.coins) throw { code: "not_enough_coins", message: "Der er ikke mønter nok." };
          g.coins -= msg.cost || 0;
          g.owned.push(...fresh);
        }
      }
      setTimeout(push, 10);
      return { ...g };
    }
    if (t === "hverdagsro/game_admin") {
      if (!canManage()) throw { code: "not_allowed", message: "not allowed" };
      if (msg.action === "config") {
        store.gamecfg = { mult: msg.config?.mult ?? 100, prices: msg.config?.prices || {}, locked: msg.config?.locked || [] };
        setTimeout(push, 10);
        return { ...store.gamecfg };
      }
      const g = (store.game[msg.member] ||= { coins: 0, xp: 0, owned: [] });
      if (msg.action === "grant") g.owned.push(...(msg.items || []).filter((x) => !g.owned.includes(x)));
      else if (msg.action === "revoke") g.owned = g.owned.filter((x) => !(msg.items || []).includes(x));
      else if (msg.action === "coins") g.coins = Math.max(0, g.coins + msg.amount);
      else if (msg.action === "xp") g.xp = Math.max(0, g.xp + msg.amount);
      setTimeout(push, 10);
      return { ...g };
    }
    if (t === "hverdagsro/board") {
      check(msg.member);
      const mine = (store.board_done[msg.member] ||= []);
      const key = `${msg.slot}:${msg.index}`;
      if (msg.done && !mine.includes(key)) mine.push(key);
      if (!msg.done && mine.includes(key)) mine.splice(mine.indexOf(key), 1);
      const cards = store.routines.boards?.[msg.member]?.[msg.slot] || [];
      if (cards.length && !mine.includes(`${msg.slot}:bonus`) && cards.every((c, i) => mine.includes(`${msg.slot}:${i}`))) {
        mine.push(`${msg.slot}:bonus`);
        store.points[msg.member] = (store.points[msg.member] || 0) + 5;
      }
      setTimeout(push, 10);
      return { done: mine };
    }
    if (t === "hverdagsro/osky/login") {
      store.osky.accounts[msg.member] = { name: msg.email.split("@")[0], at: new Date().toISOString() };
      setTimeout(push, 10);
      return null;
    }
    if (t === "hverdagsro/osky/logout") {
      delete store.osky.accounts[msg.member];
      setTimeout(push, 10);
      return null;
    }
    if (t === "hverdagsro/osky/refresh") return null;
    // Roomba rooms (0.64.0): one robot with a map and four room numbers it has shown
    if (t === "hverdagsro/roomba/info") return { robots: [{ entity_id: "vacuum.robotstovsuger", connected: true, rooms: true, pmaps: [{ id: "MAP1", v: "V1" }], regions: [{ id: "2", n: 0, schedule: true }, { id: "4", n: 2, seen: Math.floor(Date.now() / 1000) - 3600, alone: true }, { id: "25", n: 0, schedule: true }, { id: "26", n: 0, last: true }] }] };
    if (t === "hverdagsro/roomba/clean") return null;
    if (t === "hverdagsro/osky/wish") {
      const l = store.osky.lists.find((x) => x.id === msg.list);
      l?.wishes.unshift({ id: Math.random().toString(36).slice(2, 8), title: msg.title, price: msg.price ?? null, currency: "DKK", photo: null, url: msg.url || null, shop: "", reserved: 0 });
      if (l) l.count++;
      setTimeout(push, 10);
      return null;
    }
    if (t === "todo/item/list") return { items: todoItems[msg.entity_id] || [] };
    if (t === "config/area_registry/list") return Object.values(reg.areas);
    if (t === "media_player/browse_media") {
      if (msg.media_content_id === "media-source://radio_browser") return { title: "Radio Browser", children: [{ title: "DR P3", media_content_id: "p3", media_content_type: "music", can_play: true, can_expand: false, media_class: "channel" }] };
      if (msg.media_content_id) return { title: "Mappe", children: [] };
      const src = (title, id, type = "app") => ({ title, media_content_id: id, media_content_type: type, can_expand: true, can_play: false, media_class: "app", thumbnail: null });
      return { title: "Sonos", children: [{ title: "Favoritter", media_content_id: "", media_content_type: "favorites", can_expand: true, thumbnail: null }, src("Anna Hansen", "spotify://acc_anna", "spotify://library"), src("Mads", "spotify://acc_mads", "spotify://library"), src("AI generated images", "media-source://ai_task"), src("Ajax Security Photos", "media-source://aegis_ajax"), src("Camera", "media-source://camera"), src("Frigate", "media-source://frigate"), src("Image", "media-source://image"), src("My media", "media-source://media_source"), src("Radio Browser", "media-source://radio_browser"), src("Text-to-speech", "media-source://tts")] };
    }
    // a Sonos queue: the rest of an album, songs from others, and what Hverdagsro has added to go on with
    if (t === "call_service" && msg.domain === "sonos" && msg.service === "get_queue") {
      const q = [["q0", "Solskin", "Hverdag"], ["q1", "Regnvejr", "Hverdag"], ["q2", "Sommerfugl", "Haven"], ["q3", "Havet", "Haven"], ["q4", "Godnat", "Aften"], ["q5", "Månen", "Aften"], ["q6", "Stjerner", "Nat"], ["q7", "Uglen", "Nat"], ["q8", "Ræven", "Nat"]];
      return { response: { [msg.target.entity_id]: q.filter(([id]) => !store.stopped || !["q6", "q7", "q8"].includes(id)).map(([id, n, al]) => ({ media_title: n, media_artist: "Familiebåndet", media_album_name: al, media_content_id: `x-sonos-spotify:spotify%3atrack%3a${id}?sid=9` })) } };
    }
    if (t === "hverdagsro/music/follow") return { ids: store.stopped ? [] : ["q6", "q7", "q8"], busy: false };
    if (t === "hverdagsro/music/stop") {
      store.stopped = true;
      return { removed: 3 };
    }
    if (t === "hverdagsro/music/play" || t === "hverdagsro/music/extend") {
      store.stopped = false;
      return { follow: msg.mode === "stop" ? 0 : 12 };
    }
    if (t === "hverdagsro/music/covers") return { covers: Object.fromEntries(msg.ids.map((id) => [id, "/tests/frontend/fx-tv-app.png"])) };
    if (t === "lovelace/resources") return [{ type: "module", url: "/tests/frontend/fx-icons.js?v=1" }];
    if (t === "hverdagsro/say") return { speakers: msg.speakers };
    if (t === "hverdagsro/spotify/accounts") return { accounts: [{ id: "acc_anna", title: "Anna Hansen", name: "Anna", image: null }, { id: "acc_mads", title: "Mads", name: "Mads", image: null }] };
    if (t === "hverdagsro/spotify/browse") {
      const tr = (i) => ({ kind: "track", uri: `spotify:track:t${i}`, name: ["Solskin", "Regnvejr", "Godnat", "Sommerfugl", "Havet"][i % 5] + " " + i, sub: "Familiebåndet", album: "Hverdag", image: null, ms: 180000 + i * 1000 });
      const pl = (i) => ({ kind: "playlist", uri: `spotify:playlist:p${i}`, id: `p${i}`, name: ["Morgen", "Bil", "Fest", "Godnat", "Fredag"][i % 5] + " " + i, sub: "Anna", image: null, own: i % 2 === 0 });
      if (msg.kind === "playlists") return { kind: "playlists", items: Array.from({ length: 24 }, (_, i) => pl(i)), next: null };
      if (msg.kind === "playlist") return { kind: "playlist", title: "Morgen " + msg.item, sub: "Anna", play: `spotify:playlist:${msg.item}`, total: 30, items: Array.from({ length: 30 }, (_, i) => tr(i)), next: null };
      if (msg.kind === "artists" || msg.kind === "top_artists") return { kind: msg.kind, items: [{ kind: "artist", uri: "spotify:artist:a1", id: "a1", name: "Familiebåndet", image: null }], next: null };
      return { kind: msg.kind, items: Array.from({ length: 12 }, (_, i) => tr(i)), next: null };
    }
    if (t === "hverdagsro/spotify/search") return { query: msg.query, tracks: [{ kind: "track", uri: "spotify:track:s1", name: msg.query + " (sang)", sub: "Kunstner", album: "Album", image: null, ms: 200000 }], artists: [{ kind: "artist", uri: "spotify:artist:a1", id: "a1", name: msg.query, image: null }], albums: [], playlists: [], shows: [], library: { playlists: [], tracks: [{ kind: "track", uri: "spotify:track:t1", name: "Solskin 1", sub: "Familiebåndet", in: [{ id: "p0", name: "Morgen 0" }], ms: 181000 }] }, indexing: false };
    if (t === "logbook/get_events") return [];
    if (t === "history/history_during_period") return {};
    if (t === "image/list") return [];
    if (t === "search/related") return {};
    return null;
  };

  const hass = {
    states,
    entities: reg.entities,
    devices: reg.devices,
    areas: reg.areas,
    floors: {},
    user: u,
    language: lang,
    locale: { language: lang, number_format: "language", time_format: "24" },
    themes: { darkMode: dark },
    selectedTheme: null,
    panelUrl: "hverdagsro",
    panels: {
      hverdagsro: { url_path: "hverdagsro" },
      "ev-planner": { url_path: "ev-planner" },
      ...(middagsro ? { middagsro: { url_path: "middagsro", config: { static_url: "/middagsro_static", version: "test", _panel_custom: { name: "middagsro-panel", module_url: "/middagsro_static/middagsro-panel.js" } } } } : {}),
    },
    config: { components: ["hverdagsro", "ev_household_planner", "spotify", "media_player"], time_zone: "Europe/Copenhagen" },
    hassUrl: (p = "") => p,
    formatEntityState: (s) => s?.state,
    formatEntityAttributeValue: (s, a) => s?.attributes?.[a],
    callWS: ws,
    // the 3D house's private files (model3d.py): the original and the rooms, in memory; private fixtures from disk
    fetchWithAuth: async (url, init = {}) => {
      const method = (init.method || "GET").toUpperCase();
      calls.push({ type: "fetch", method, url });
      // 0.72.0: the route map's tiles through Home Assistant (maptiles.py): a small grey square
      if (/^\/api\/hverdagsro\/planner\/tile\/\d+\/\d+\/\d+$/.test(String(url))) {
        const c = Object.assign(document.createElement("canvas"), { width: 8, height: 8 });
        const g = c.getContext("2d");
        g.fillStyle = "#cfd6dc";
        g.fillRect(0, 0, 8, 8);
        return new Response(await new Promise((r) => c.toBlob(r, "image/png")), { headers: { "Content-Type": "image/png" } });
      }
      const m = String(url).match(/^\/api\/hverdagsro\/model3d\/(glb|room\/([a-f0-9]+)|lib\/([a-f0-9]+))$/);
      if (!m) return fetch(url, init);
      const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
      if (method !== "GET" && !canManage()) return json({ error: "not_allowed" }, 403);
      if (m[1] === "glb") {
        if (method === "PUT") {
          const b = await new Response(init.body).arrayBuffer();
          if (b.byteLength < 12 || new DataView(b).getUint32(0, true) !== 0x46546c67) return json({ error: "not_glb" }, 400);
          m3files.set("glb", b.byteLength);
          m3glb = b;
          return json({ size: b.byteLength });
        }
        if (method === "DELETE") {
          m3files.delete("glb");
          return json({ kept: false });
        }
        if (!m3files.has("glb")) return json({ error: "not_found" }, 404);
        const all = m3glb || new ArrayBuffer(16), rg = /^bytes=(\d+)-(\d+)$/.exec(init.headers?.Range || "");
        if (!rg) return new Response(all.slice(0));
        // a range, as Home Assistant's file answers give it (0.56.1)
        const a = +rg[1], z = Math.min(+rg[2], all.byteLength - 1);
        return new Response(all.slice(a, z + 1), { status: 206, headers: { "Content-Range": `bytes ${a}-${z}/${all.byteLength}` } });
      }
      if (m[3]) {
        // the library's own models (0.42)
        const key = "lib:" + m[3];
        if (method === "PUT") {
          const b = await new Response(init.body).arrayBuffer();
          if (new DataView(b).getUint32(0, true) !== 0x424c5648) return json({ error: "not_model" }, 400);
          m3files.set(key, b);
          return json({ rev: m[3], size: b.byteLength });
        }
        if (method === "DELETE") {
          m3files.delete(key);
          return json({ rev: m[3], gone: true });
        }
        return m3files.has(key) ? new Response(m3files.get(key).slice(0)) : json({ error: "not_found" }, 404);
      }
      const rev = m[2];
      if (method === "PUT") {
        const b = await new Response(init.body).arrayBuffer();
        m3files.set(rev, b);
        return json({ rev, size: b.byteLength });
      }
      if (m3files.has(rev)) return new Response(m3files.get(rev).slice(0));
      const r = await fetch(`./private/m3/${rev}.bin`).catch(() => null);
      return r && r.ok ? r : json({ error: "not_found" }, 404);
    },
    callService: async (domain, service, data) => {
      calls.push({ type: "call_service", domain, service, data });
      const ids = [].concat(data?.entity_id || []);
      // Like Home Assistant: a new states object, so the panel sees what changed.
      states = { ...states };
      for (const id of ids) {
        const s = states[id];
        if (!s) continue;
        let next = s.state;
        if (service === "turn_on") next = "on";
        else if (service === "turn_off") next = "off";
        else if (service === "toggle") next = s.state === "on" ? "off" : "on";
        else if (service === "media_play") next = "playing";
        else if (service === "media_pause") next = "paused";
        else if (service.startsWith("alarm_arm_")) next = "armed_" + service.slice(10);
        else if (service === "alarm_disarm") next = "disarmed";
        else if (service === "lock") next = "locked";
        else if (service === "unlock") next = "unlocked";
        const attrs = { ...s.attributes };
        if (service === "volume_set") attrs.volume_level = data.volume_level;
        if (data?.brightness != null) attrs.brightness = data.brightness;
        if (data?.brightness_pct != null) attrs.brightness = Math.round((data.brightness_pct / 100) * 255);
        states[id] = { ...s, state: next, attributes: attrs, last_changed: iso(new Date()) };
      }
      for (const f of FIXTURES) f.service?.({ domain, service, data }, { states, store, calls });
      hass.states = { ...states };
      window.__panel && (window.__panel.hass = { ...hass });
    },
    callApi: async (method, path, body) => {
      calls.push({ type: "api", method, path, body });
      // Home Assistant's scene editor (config/scene/config/<id>): the scenes made there, kept in the store
      if (path.startsWith("config/scene/config/")) {
        const id = decodeURIComponent(path.split("/").pop());
        SCENE_CFG.v = SCENE_CFG.v || { "1700000000001": { id: "1700000000001", name: "Læsning", entities: { "light.stue_kogle": { state: "on", brightness: 120, color_mode: "color_temp", color_temp_kelvin: 2700 }, "light.stue_vl_studio": { state: "on", brightness: 90, color_mode: "color_temp", color_temp_kelvin: 2700 } }, metadata: {} } };
        if (method === "POST") {
          SCENE_CFG.v[id] = body;
          return { result: "ok" };
        }
        if (!SCENE_CFG.v[id]) throw { status_code: 404, body: { message: "Resource not found" } };
        return JSON.parse(JSON.stringify(SCENE_CFG.v[id]));
      }
      if (path.startsWith("calendars/") && seed?.calendars) {
        const cal = path.split("?")[0].split("/")[1];
        const qs = new URLSearchParams(path.split("?")[1] || "");
        const from = new Date(qs.get("start") || 0), to = new Date(qs.get("end") || "2100-01-01");
        return (seed.calendars[cal] || []).filter((e) => new Date(e.start.dateTime || e.start.date + "T00:00:00") < to && new Date(e.end.dateTime || e.end.date + "T00:00:00") > from);
      }
      if (path.startsWith("calendars/")) {
        const cal = path.split("?")[0].split("/")[1];
        const qs = new URLSearchParams(path.split("?")[1] || "");
        const from = new Date(qs.get("start") || 0), to = new Date(qs.get("end") || "2100-01-01");
        const inRange = (list) => list.filter((e) => new Date(e.start.dateTime || e.start.date + "T00:00:00") < to && new Date(e.end.dateTime || e.end.date + "T00:00:00") > from);
        const ev = (title, d, h, m, dur = 60, extra = {}) => ({ summary: title, start: { dateTime: iso(day(d, h, m)) }, end: { dateTime: iso(new Date(+day(d, h, m) + dur * 60000)) }, ...extra });
        const allday = (title, d) => ({ summary: title, start: { date: ymd(day(d)) }, end: { date: ymd(day(d + 1)) } });
        if (cal === "calendar.familie") return inRange([ev("Svømning", 0, 16, 30, 60), ev("Forældremøde", 0, 19, 0, 90), ev("Fodbold", 1, 17, 0), ev("Mormor på besøg", 2, 15, 0, 180), allday("Skolefri", 4)]);
        if (cal === "calendar.ida_skema") {
          const L = [["Dansk", 8, 0], ["Matematik", 8, 50], ["Engelsk", 10, 0], ["Natur/teknologi", 10, 50], ["Idræt", 12, 15], ["Musik", 13, 5]];
          const out = [];
          for (let d = -7; d <= 14; d++) {
            const wd = day(d).getDay();
            if (wd === 0 || wd === 6) continue;
            L.slice(0, 4 + ((d + 14) % 3)).forEach(([n, h, m]) => out.push(ev(n, d, h, m, 45)));
          }
          return inRange(out);
        }
        if (cal === "calendar.ida") return inRange([ev("Spejder", 0, 18, 0, 90), ev("Klaver", 2, 15, 30, 45)]);
        if (cal === "calendar.madplan") return inRange([0, 1, 2, 3, 4, 5, 6].map((d, i) => allday(["Lasagne", "Fiskefrikadeller", "Kylling i karry", "Pasta med kødsovs", "Tarteletter", "Pizza", "Suppe"][i], d)));
        return [];
      }
      return null;
    },
    connection: {
      subscribeMessage: async (cb, msg) => {
        calls.push(msg);
        if (msg.type === "hverdagsro/subscribe") {
          listeners.add(cb);
          setTimeout(() => cb(panelState()), 30);
          return () => listeners.delete(cb);
        }
        if (msg.type === "hverdagsro/planner/subscribe") {
          planListeners.add(cb);
          setTimeout(() => cb({ t: "hello", client: msg.client, planner: JSON.parse(JSON.stringify(store.planner || { plans: [], products: {} })), presence: {} }), 40);
          return () => planListeners.delete(cb);
        }
        if (msg.type === "hverdagsro/play_subscribe") {
          // A sibling who is playing too: Oskar in the park, and he walks about.
          const oskar = { member: "oskar", space: "park-plads", x: 640, y: 590, me: { skin: "#F6C9A3", hair: "pjusk", hairc: "#A8642A", top: "#4D96FF", bottom: "#3A3A55", extra: "kasket" } };
          playListeners.add(cb);
          setTimeout(() => cb({ players: [oskar] }), 30);
          return () => playListeners.delete(cb);
        }
        if (msg.type === "hverdagsro/build_subscribe") {
          // 0.58: the 3D rooms being built, here or on another computer
          buildListeners.add(cb);
          setTimeout(() => cb({ progress: buildNow }), 20);
          return () => buildListeners.delete(cb);
        }
        if (msg.type === "middagsro/subscribe") return () => {};
        if (msg.type === "ev_household_planner/subscribe") {
          setTimeout(() => cb(evpState()), 40);
          return () => {};
        }
        if (msg.type === "weather/subscribe_forecast") {
          const f =
            msg.forecast_type === "daily"
              ? Array.from({ length: 7 }, (_, i) => ({ datetime: iso(day(i, 12)), condition: ["rainy", "partlycloudy", "sunny", "cloudy", "rainy", "sunny", "partlycloudy"][i], temperature: 9 + i, templow: 3 + (i % 3), precipitation: i % 2 ? 0 : 2.4 }))
              : Array.from({ length: 30 }, (_, i) => ({ datetime: iso(new Date(+day(0, now.getHours()) + i * 3600000)), condition: i < 4 ? "rainy" : i < 10 ? "cloudy" : "partlycloudy", temperature: 8 + Math.sin(i / 4) * 3, precipitation: i < 4 ? 0.8 : 0 }));
          setTimeout(() => cb({ type: msg.forecast_type, forecast: f }), 40);
          return () => {};
        }
        return () => {};
      },
      sendMessagePromise: ws,
    },
    __calls: calls,
    __store: store,
  };
  return hass;
}

/* The same as hv-plan-live.applyOps / collab.apply_ops, for the fake Home Assistant. */
function mockApplyOps(plan, ops) {
  const p = JSON.parse(JSON.stringify(plan));
  p.days = p.days || [];
  p.blocks = p.blocks || [];
  const at = (l, id) => l.findIndex((x) => x.id === id);
  const place = (l, o, after) => {
    if (after === "") return l.unshift(o);
    const i = after ? at(l, after) : -1;
    if (i >= 0) l.splice(i + 1, 0, o);
    else l.push(o);
  };
  for (const op of ops) {
    if (op.op === "plan") Object.assign(p, op.set || {});
    else if (op.op === "day") {
      const i = at(p.days, op.day.id);
      if (i >= 0) p.days[i] = { ...p.days[i], ...op.day };
      else p.days.push(op.day);
    } else if (op.op === "day_del") {
      p.days = p.days.filter((d) => d.id !== op.id);
      p.blocks = p.blocks.filter((b) => b.day !== op.id);
    } else if (op.op === "block") {
      const i = at(p.blocks, op.block.id);
      if (i >= 0) {
        const { items, ...rest } = op.block;
        p.blocks[i] = { ...p.blocks[i], ...rest };
      } else place(p.blocks, { items: [], ...op.block }, op.after);
    } else if (op.op === "block_del") p.blocks = p.blocks.filter((b) => b.id !== op.id);
    else if (op.op === "block_move") {
      const i = at(p.blocks, op.id);
      if (i >= 0) place(p.blocks, p.blocks.splice(i, 1)[0], op.after);
    } else if (op.op === "item" || op.op === "item_del" || op.op === "item_move") {
      const b = p.blocks[at(p.blocks, op.block)];
      if (!b) continue;
      b.items = b.items || [];
      if (op.op === "item") {
        const i = at(b.items, op.item.id);
        if (i >= 0) b.items[i] = { ...b.items[i], ...op.item };
        else place(b.items, op.item, op.after);
      } else if (op.op === "item_del") b.items = b.items.filter((x) => x.id !== op.id);
      else {
        const i = at(b.items, op.id);
        if (i >= 0) place((p.blocks[at(p.blocks, op.to || op.block)] || b).items, b.items.splice(i, 1)[0], op.after);
      }
    }
  }
  return p;
}
