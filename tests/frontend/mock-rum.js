/* Fixture for the fake Home Assistant (mock-hass.js): the rooms (0.32.0, owner: Agent 1).
   The living room ("stue") gets what the room page (Rum v5) reads from a real home: more lamps (a plug, colour lamps,
   a white lamp), the area's own scenes, floor heating, an air sensor (PM2.5, VOC,
   humidity), the terrace door's sensor with its battery at 12 %, motion a minute ago, the Sonos speaker's settings
   (config/diagnostic siblings on its device), a TV, a morning automation with a time trigger, and the recorder's
   answers: today's logbook, 30 days of scene history and an hour-by-hour temperature statistic.
   Only new entities are added (and registry details of existing ones): the core fixture's states stay as they are.
   Hooks (see FIXTURES in mock-hass.js): states(S, h), registry(reg, h), ws(msg, env), service(call, env). */

const LAMPS = [
  // [id, name, on, attributes]
  ["light.stue_ph21", "PH 2-1", true, { supported_color_modes: ["onoff"], color_mode: "onoff" }],
  ["light.stue_vl_studio", "VL Studio", true, { supported_color_modes: ["color_temp", "xy"], color_mode: "color_temp", brightness: 115, color_temp_kelvin: 2400, min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500 }],
  ["light.stue_kogle", "Kogle", true, { supported_color_modes: ["color_temp", "xy"], color_mode: "color_temp", brightness: 77, color_temp_kelvin: 2200, min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500 }],
  ["light.stue_ph32", "PH 3-2", false, { supported_color_modes: ["color_temp", "xy"], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500 }],
  ["light.stue_ph80", "PH80", false, { supported_color_modes: ["color_temp", "xy"], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500 }],
  ["light.stue_ph80_table", "PH 80 Table", false, { supported_color_modes: ["color_temp"], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 4000 }],
];
const SCENES = [
  ["scene.stue_hygge", "Hygge", 17, 0, 24],
  ["scene.stue_tv_tid", "Tv tid", 20, 0, 19],
  ["scene.stue_daempet", "Dæmpet", 21, 30, 5],
];
const SONOS = "dev_sonos_stue", DOOR = "dev_terrassedor", AIR = "dev_luft_stue", MA = "dev_ma_stue", LG = "dev_lg_stue", ATV = "dev_atv_stue";
/* [entity_id, state, attributes, entity_category, translation_key] on the Sonos speaker's device */
const SONOS_SIBS = [
  ["number.stue_bass", "2", { friendly_name: "Stue Bas", min: -10, max: 10, step: 1, mode: "slider" }, "config", "bass_level"],
  ["number.stue_treble", "0", { friendly_name: "Stue Diskant", min: -10, max: 10, step: 1, mode: "slider" }, "config", "treble_level"],
  ["switch.stue_loudness", "on", { friendly_name: "Stue Loudness" }, "config", "loudness"],
  ["switch.stue_night_sound", "off", { friendly_name: "Stue Natlyd" }, "config", "night_mode"],
  ["switch.stue_speech_enhancement", "off", { friendly_name: "Stue Taleforstærkning" }, "config", "dialog_level"],
  // the sound field's own numbers, as the Sonos integration has them (translation keys from a real Arc)
  ["number.stue_balance", "0", { friendly_name: "Stue Balance", min: -100, max: 100, step: 1, mode: "auto" }, "config", "balance"],
  ["number.stue_sub_gain", "2", { friendly_name: "Stue Sub gain", min: -15, max: 15, step: 1, mode: "auto" }, "config", "sub_gain"],
  ["number.stue_surround_level", "0", { friendly_name: "Stue Surround level", min: -15, max: 15, step: 1, mode: "auto" }, "config", "surround_level"],
  ["number.stue_music_surround_level", "3", { friendly_name: "Stue Music surround level", min: -15, max: 15, step: 1, mode: "auto" }, "config", "music_surround_level"],
  ["switch.stue_subwoofer_enabled", "on", { friendly_name: "Stue Subwoofer enabled" }, "config", "sub_enabled"],
  ["switch.stue_surround_enabled", "on", { friendly_name: "Stue Surround enabled" }, "config", "surround_enabled"],
  ["switch.stue_crossfade", "off", { friendly_name: "Stue Crossfade" }, "config", "crossfade"],
  ["sensor.stue_audio_input_format", "Dolby 5.1", { friendly_name: "Stue Lydformat" }, "diagnostic", "audio_input_format"],
];

export function states(S, h) {
  const ago = (min) => h.iso(new Date(Date.now() - min * 60000));
  for (const [id, name, on, a] of LAMPS) S[id] = { ...h.st(id, on ? "on" : "off", { friendly_name: name, ...(on ? a : { supported_color_modes: a.supported_color_modes, min_color_temp_kelvin: a.min_color_temp_kelvin, max_color_temp_kelvin: a.max_color_temp_kelvin }) }), last_changed: ago(on ? 160 : 600) };
  for (const [id, name] of SCENES) S[id] = { ...h.st(id, id === "scene.stue_hygge" ? h.iso(h.day(0, 17, 0)) : h.iso(h.day(-1, 20, 2)), { friendly_name: name }) };
  // a scene made in Home Assistant's scene editor (it has an id, and lists its lamps): Ret en stemning saves in it
  S["scene.stue_laesning"] = h.st("scene.stue_laesning", h.iso(h.day(-2, 21, 0)), { friendly_name: "Læsning", id: "1700000000001", entity_id: ["light.stue_kogle", "light.stue_vl_studio"] });
  S["climate.stue_gulvvarme"] = h.st("climate.stue_gulvvarme", "heat", { friendly_name: "Gulvvarme stue", hvac_modes: ["off", "heat"], current_temperature: 21.4, temperature: 22, min_temp: 5, max_temp: 35, target_temp_step: 0.5 });
  S["sensor.stue_luft_pm25"] = h.st("sensor.stue_luft_pm25", "4", { friendly_name: "Luft stue PM2,5", device_class: "pm25", unit_of_measurement: "µg/m³" });
  S["sensor.stue_luft_voc"] = h.st("sensor.stue_luft_voc", "98", { friendly_name: "Luft stue VOC-indeks", device_class: "volatile_organic_compounds_parts" });
  S["sensor.stue_luft_fugt"] = h.st("sensor.stue_luft_fugt", "45", { friendly_name: "Luft stue fugt", device_class: "humidity", unit_of_measurement: "%" });
  S["sensor.terrassedor_battery"] = h.st("sensor.terrassedor_battery", "12", { friendly_name: "Terrassedør batteri", device_class: "battery", unit_of_measurement: "%" });
  for (const [id, state, a] of SONOS_SIBS) S[id] = h.st(id, state, a);
  // new entities only (the core fixture's own states stay as they are): motion by the sofa a minute ago
  S["binary_sensor.stue_sofa_bevaegelse"] = { ...h.st("binary_sensor.stue_sofa_bevaegelse", "off", { friendly_name: "Bevægelse ved sofaen", device_class: "motion" }), last_changed: ago(1) };
  // The living room's TV: the core fixture's TV gets what a webOS TV has (sources, the app's picture, how far it is);
  // Music Assistant's second player for the same Sonos (one physical speaker, two players); an Apple TV with its
  // remote, asleep.
  const tv = S["media_player.tv_stue"];
  if (tv) S["media_player.tv_stue"] = { ...tv, attributes: { ...tv.attributes, device_class: "tv", supported_features: 21437 | 2048 | 1024, source_list: ["Live TV", "DR TV", "Netflix", "YouTube", "HDMI 1", "Apple TV"], source: "DR TV", app_id: "dk.dr.drtv", entity_picture: "/tests/frontend/fx-tv-art.png", media_duration: 1320, media_position: 410, media_position_updated_at: h.iso(new Date()) } };
  const sonos = S["media_player.stue"];
  if (sonos) S["media_player.stue_ma"] = h.st("media_player.stue_ma", sonos.state, { friendly_name: sonos.attributes.friendly_name, volume_level: sonos.attributes.volume_level, is_volume_muted: false, media_title: sonos.attributes.media_title, source: "Music Assistant Queue", source_list: ["TV", "Music Assistant Queue"], mass_player_type: "player", device_class: "speaker", supported_features: 8322623 });
  S["media_player.stue_apple_tv"] = h.st("media_player.stue_apple_tv", "off", { friendly_name: "Stue Apple TV", supported_features: 450487, source_list: ["Netflix", "YouTube", "TV", "Disney+"], entity_picture: "/tests/frontend/fx-tv-app.png" });
  S["remote.stue_apple_tv"] = h.st("remote.stue_apple_tv", "off", { friendly_name: "Stue Apple TV", supported_features: 0 });
  S["automation.stue_morgenlys"] = h.st("automation.stue_morgenlys", "on", { friendly_name: "Morgenlys i stuen", id: "a_morgenlys", last_triggered: h.iso(h.day(0, 6, 50)), current: 0 });
}

export function registry(reg) {
  reg.devices[SONOS] = { id: SONOS, name: "Sonos Arc", name_by_user: "Arc", manufacturer: "Sonos", model: "Arc", area_id: "stue", identifiers: [["sonos", "RINCON_48A6B8TEST01400"]], connections: [["mac", "48:a6:b8:00:00:01"]] };
  // Music Assistant's device for the same Arc: the same serial, another integration (as in a real home)
  reg.devices[MA] = { id: MA, name: "Sonos Arc", manufacturer: "SONOS", model: "Arc", area_id: "stue", identifiers: [["music_assistant", "RINCON_48A6B8TEST01400"]], connections: [] };
  reg.devices[LG] = { id: LG, name: "LG Stue", manufacturer: "LG", model: "OLED65C3", area_id: "stue", identifiers: [["webostv", "8b92714f-test-lg"]], connections: [["mac", "f0:86:20:00:00:01"]] };
  reg.devices[ATV] = { id: ATV, name: "Stue Apple TV", manufacturer: "Apple", model: "Apple TV 4K", area_id: "stue", identifiers: [["apple_tv", "ATV-TEST-0001"]], connections: [] };
  reg.devices[DOOR] = { id: DOOR, name: "Terrassedør", manufacturer: "Aqara", model: "Door sensor", area_id: "stue" };
  reg.devices[AIR] = { id: AIR, name: "Luftmåler", manufacturer: "IKEA", model: "VINDSTYRKA", area_id: "stue" };
  const put = (id, patch) => reg.entities[id] && Object.assign(reg.entities[id], patch);
  for (const [id] of LAMPS) put(id, { area_id: "stue", platform: "hue" });
  for (const [id] of SCENES) put(id, { area_id: "stue", platform: "hue" });
  put("scene.stue_laesning", { area_id: "stue", platform: "homeassistant" });
  put("climate.stue_gulvvarme", { area_id: "stue", platform: "wavin" });
  put("binary_sensor.stue_sofa_bevaegelse", { area_id: "stue", platform: "zha" });
  for (const id of ["sensor.stue_luft_pm25", "sensor.stue_luft_voc", "sensor.stue_luft_fugt"]) put(id, { device_id: AIR, area_id: null, platform: "zha" });
  put("sensor.terrassedor_battery", { device_id: DOOR, area_id: null, platform: "zha", entity_category: "diagnostic" });
  put("binary_sensor.terrassedor", { device_id: DOOR, area_id: null, platform: "zha" });
  put("media_player.stue", { device_id: SONOS, area_id: null, platform: "sonos" });
  put("media_player.stue_ma", { device_id: MA, area_id: null, platform: "music_assistant" });
  put("media_player.tv_stue", { device_id: LG, area_id: null, platform: "webostv" });
  put("media_player.stue_apple_tv", { device_id: ATV, area_id: null, platform: "apple_tv" });
  put("remote.stue_apple_tv", { device_id: ATV, area_id: null, platform: "apple_tv" });
  for (const [id, , , cat, tk] of SONOS_SIBS) put(id, { device_id: SONOS, area_id: null, platform: "sonos", entity_category: cat, translation_key: tk });
  put("automation.stue_morgenlys", { area_id: "stue", platform: "automation", unique_id: "a_morgenlys" });
}

/* The recorder: today's logbook in the living room, 30 days of scene history, a day of temperatures. */
const STUE = new Set(["light.stue", ...LAMPS.map((l) => l[0]), ...SCENES.map((s) => s[0]), "binary_sensor.terrassedor", "binary_sensor.bevaegelse_stue", "media_player.stue", "media_player.tv_stue", "cover.stue_gardin", "vacuum.robotstovsuger", "person.anna", "person.mads", "person.ida", "person.oskar"]);
const at = (h, m, d = 0) => {
  const x = new Date();
  x.setDate(x.getDate() + d);
  x.setHours(h, m, 0, 0);
  return x;
};
function logbook(msg) {
  const ids = new Set(msg.entity_ids || []);
  if (![...ids].some((id) => STUE.has(id))) return undefined;
  const now = Date.now();
  const e = (h, m, entity_id, state, extra = {}) => ({ when: at(h, m).getTime() / 1000, entity_id, state, name: "", ...extra });
  return [
    e(6, 50, "light.stue_vl_studio", "on"),
    e(7, 40, "binary_sensor.terrassedor", "on"),
    e(7, 43, "binary_sensor.terrassedor", "off"),
    e(7, 45, "light.stue_vl_studio", "off"),
    e(8, 10, "person.anna", "not_home"),
    e(10, 0, "vacuum.robotstovsuger", "cleaning"),
    e(10, 47, "vacuum.robotstovsuger", "docked"),
    e(15, 30, "person.anna", "home"),
    e(16, 30, "light.stue_ph21", "on"),
    e(17, 0, "scene.stue_hygge", "x"),
    e(17, 0, "light.stue_vl_studio", "on"),
    e(17, 0, "light.stue_kogle", "on"),
    e(17, 12, "binary_sensor.terrassedor", "on"),
    e(17, 18, "binary_sensor.terrassedor", "off"),
    e(17, 30, "media_player.stue", "playing"),
  ].filter((x) => x.when * 1000 <= now && ids.has(x.entity_id));
}
function history(msg) {
  const ids = msg.entity_ids || [];
  if (!ids.some((id) => STUE.has(id))) return undefined;
  const out = {};
  for (const [id, , hh, mm, days] of SCENES) {
    if (!ids.includes(id)) continue;
    const rows = [];
    for (let d = -29; d <= 0; d++) {
      // the scene is used on `days` of the 30 days, around its usual time
      if ((d + 30) % 30 >= days) continue;
      const t = at(hh, mm + ((d * 7) % 11) - 5, d);
      if (t.getTime() <= Date.now()) rows.push({ s: t.toISOString(), lu: t.getTime() / 1000 });
    }
    out[id] = rows;
  }
  for (const [id] of LAMPS) {
    if (!ids.includes(id)) continue;
    const rows = [];
    for (let d = -29; d <= 0; d++) {
      const a = at(17, 0, d), b = at(23, 10, d);
      if (a.getTime() <= Date.now()) rows.push({ s: "on", lu: a.getTime() / 1000 });
      if (b.getTime() <= Date.now()) rows.push({ s: "off", lu: b.getTime() / 1000 });
    }
    out[id] = rows;
  }
  return out;
}
function statistics(msg) {
  const ids = msg.statistic_ids || [];
  const out = {};
  for (const id of ids) {
    if (!/^sensor\.(stue_|terrassedor)/.test(id)) continue;
    const rows = [];
    const start = new Date(msg.start_time || Date.now() - 864e5).getTime(), step = msg.period === "day" ? 864e5 : 3600e3;
    for (let t = start; t < Date.now(); t += step) {
      const k = (t - start) / step;
      const v = id === "sensor.terrassedor_battery" ? 40 - k * (msg.period === "day" ? 1 : 0.04) : id.endsWith("fugt") ? 45 + Math.sin(k / 4) * 4 : 21 + Math.sin(k / 5) * 0.6;
      rows.push({ start: t, end: t + step, mean: v, min: v - 0.3, max: v + 0.3, state: v });
    }
    out[id] = rows;
  }
  return Object.keys(out).length ? out : undefined;
}

export function ws(msg) {
  if (msg.type === "logbook/get_events") return logbook(msg);
  if (msg.type === "history/history_during_period") return history(msg);
  if (msg.type === "recorder/statistics_during_period") return statistics(msg);
  if (msg.type === "search/related" && msg.item_type === "area" && msg.item_id === "stue") return { automation: ["automation.stue_morgenlys"], scene: SCENES.map((s) => s[0]) };
  if (msg.type === "automation/config" && msg.entity_id === "automation.stue_morgenlys")
    return { config: { id: "a_morgenlys", alias: "Morgenlys i stuen", triggers: [{ trigger: "time", at: "06:50:00" }], conditions: [{ condition: "time", weekday: ["mon", "tue", "wed", "thu", "fri"] }], actions: [{ action: "light.turn_on", target: { entity_id: "light.stue_vl_studio" }, data: { brightness_pct: 80 } }] } };
  return undefined;
}

/* Husbyggeren: the Arc drawn as a soundbar under the TV, linked to Music Assistant's player for it (the room shows it
   once, as the Sonos); the core fixture's corner speaker for the same Sonos is its rear speaker. */
export function data(D) {
  const items = D?.house?.items;
  if (Array.isArray(items) && !items.some((i) => i.id === "spk_arc")) items.push({ id: "spk_arc", type: "speaker", name: "Sonos", x: 680, y: 132, w: 70, h: 9, rot: 0, ent: "media_player.stue_ma" });
  // 0.33.0 (the doll's house): the living room's window with its curtain, a TV bench, the pendant over the table and a
  // floor lamp placed in Husbyggeren; the children's rooms stay bare, so the renderer fills them in
  if (Array.isArray(items) && !items.some((i) => i.id === "vindue_stue"))
    items.push(
      { id: "vindue_stue", type: "window", name: "Vindue stue", x: 800, y: 100, w: 110, ang: 0, side: 1, ent: "" },
      { id: "f_tvbench", type: "furn", fk: "tvbench", name: "TV-bord", x: 680, y: 112, w: 108, h: 24, rot: 0, ent: "" },
      { id: "l_kogle", type: "light", lk: "pendant", name: "Kogle", x: 640, y: 270, w: 27, h: 27, rot: 0, ent: "light.stue_kogle" },
      { id: "l_vl", type: "light", lk: "floor", name: "VL Studio", x: 880, y: 380, w: 27, h: 27, rot: 0, ent: "light.stue_vl_studio" },
    );
}

/* What the devices do when they are told: scenes light their lamps, a snapshot scene appears, automations switch. */
export function service({ domain, service, data }, env) {
  const S = env.states;
  if (domain === "media_player" && service === "select_source")
    for (const id of [].concat(data?.entity_id || [])) if (S[id]) S[id] = { ...S[id], attributes: { ...S[id].attributes, source: data.source } };
  if (domain === "scene" && service === "create" && data?.scene_id) {
    const id = "scene." + data.scene_id;
    S[id] = { entity_id: id, state: new Date().toISOString(), attributes: { friendly_name: data.scene_id, entity_id: [].concat(data.snapshot_entities || []) }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString(), context: { id: "x" } };
  }
  if (domain === "scene" && service === "turn_on")
    for (const id of [].concat(data?.entity_id || [])) {
      const sc = S[id];
      if (sc) S[id] = { ...sc, state: new Date().toISOString() };
      for (const l of sc?.attributes?.entity_id || []) if (S[l]) S[l] = { ...S[l], state: "on", last_changed: new Date().toISOString() };
    }
}
