/* Fixture for the fake Home Assistant (mock-hass.js): appliances (0.32.0, owners: Agent 2 and Agent 3).
   Started by agent F with what startCapability needs: a Home Connect dishwasher (the family's "Opvasker": remote start
   on, start in relative, programmes, ready, stop, power) and a Home Connect washing machine with remote start off and
   finish in relative (not one of the family's appliances yet). Entities are found by device, platform and
   translation_key, as in Home Assistant. Starting changes the dishwasher to delayedstart, like the real one.
   Agent 2 added the rest of a realistic house, one appliance of every kind: the Home Connect dryer running (62 %, done
   in 65 min, remote start off), the coffee machine (just switched on: rinsing, options unavailable, drip tray full – Christian's, 0.32.1), the oven (off, 23 °C, with pyrolysis; its main entity the programme progress), the hob, the fridge
   and freezer (door sensors and setpoints), the cooker hood (not responding for three days), the ventilation unit (a
   fan at step 1 of 4 with its four air temperatures, no area → "Rundt i huset"), the air-to-air heat pump (heating to
   18°), the robot vacuum docked at 100 % (it ran 10:00–10:47 today, in the history) and the lawn mower in its station. */

const DISH = "dev_opvask";
const WASH = "dev_vask_hc";
const DISH_PROGRAMS = ["dishcare_dishwasher_program_eco_50", "dishcare_dishwasher_program_auto_2", "dishcare_dishwasher_program_intensiv_70", "dishcare_dishwasher_program_quick_45", "dishcare_dishwasher_program_night_wash"];
const WASH_PROGRAMS = ["laundry_care_washer_program_cotton", "laundry_care_washer_program_cotton_eco_4060", "laundry_care_washer_program_easy_care", "laundry_care_washer_program_mix", "laundry_care_washer_program_wool"];
const OP_STATES = ["inactive", "ready", "delayedstart", "run", "pause", "actionrequired", "finished", "error", "aborting"];
const DRY = "dev_tumbler", COFFEE = "dev_kaffe", OVEN = "dev_ovn", HOB = "dev_kogeplade", FRIDGE = "dev_koleskab", FREEZER = "dev_fryser", HOOD = "dev_emhaette", VENT = "dev_ventilation", HP = "dev_varmepumpe", VAC = "dev_roomba", MOW = "dev_sileno";
const DRY_PROGRAMS = ["laundry_care_dryer_program_cotton", "laundry_care_dryer_program_synthetic", "laundry_care_dryer_program_mix", "laundry_care_dryer_program_wool_finish", "laundry_care_dryer_program_time_cold"];
const OVEN_PROGRAMS = ["cooking_oven_program_heating_mode_hot_air", "cooking_oven_program_heating_mode_top_bottom_heating", "cooking_oven_program_heating_mode_pizza_setting", "cooking_oven_program_cleaning_pyrolysis"];
const COFFEE_PROGRAMS = ["consumer_products_coffee_maker_program_beverage_ristretto", "consumer_products_coffee_maker_program_beverage_espresso", "consumer_products_coffee_maker_program_beverage_coffee", "consumer_products_coffee_maker_program_beverage_cappuccino", "consumer_products_coffee_maker_program_beverage_latte_macchiato", "consumer_products_coffee_maker_program_beverage_milk_froth", "consumer_products_coffee_maker_program_beverage_hot_water", "consumer_products_coffee_maker_program_coffee_world_cortado", "consumer_products_coffee_maker_program_coffee_world_flat_white"];
const EVENT = ["confirmed", "off", "present"];
const T = (min) => new Date(Date.now() + min * 60000).toISOString();

/* [entity_id, state, attributes, translation_key, entity_category] per device */
const ENTS = {
  [DISH]: [
    ["sensor.opvaskemaskine_operation_state", "ready", { friendly_name: "Opvaskemaskine Operation state", device_class: "enum", options: OP_STATES }, "operation_state"],
    ["binary_sensor.opvaskemaskine_remote_start", "on", { friendly_name: "Opvaskemaskine Remote start" }, "remote_start"],
    ["binary_sensor.opvaskemaskine_door", "off", { friendly_name: "Opvaskemaskine Door", device_class: "door" }, "door"],
    ["switch.opvaskemaskine_power", "on", { friendly_name: "Opvaskemaskine Power" }, "power"],
    ["number.opvaskemaskine_start_in_relative", "0", { friendly_name: "Opvaskemaskine Start in relative", min: 0, max: 86400, step: 60, mode: "box", unit_of_measurement: "s" }, "start_in_relative", "config"],
    ["select.opvaskemaskine_selected_program", DISH_PROGRAMS[0], { friendly_name: "Opvaskemaskine Selected program", options: DISH_PROGRAMS }, "selected_program"],
    ["select.opvaskemaskine_active_program", "unknown", { friendly_name: "Opvaskemaskine Active program", options: DISH_PROGRAMS }, "active_program"],
    ["sensor.opvaskemaskine_program_progress", "unknown", { friendly_name: "Opvaskemaskine Program progress", unit_of_measurement: "%" }, "program_progress"],
    ["sensor.opvaskemaskine_finish_time", "unknown", { friendly_name: "Opvaskemaskine Finish time", device_class: "timestamp" }, "finish_time"],
    ["button.opvaskemaskine_stop_program", "unknown", { friendly_name: "Opvaskemaskine Stop program" }, "stop_program"],
    ["button.opvaskemaskine_pause_program", "unknown", { friendly_name: "Opvaskemaskine Pause program" }, "pause_program"],
    ["button.opvaskemaskine_resume_program", "unknown", { friendly_name: "Opvaskemaskine Resume program" }, "resume_program"],
    ["binary_sensor.opvaskemaskine_salt_nearly_empty", "off", { friendly_name: "Opvaskemaskine Salt nearly empty", device_class: "problem" }, "salt_nearly_empty"],
    ["binary_sensor.opvaskemaskine_rinse_aid_nearly_empty", "on", { friendly_name: "Opvaskemaskine Rinse aid nearly empty", device_class: "problem" }, "rinse_aid_nearly_empty"],
    ["sensor.opvaskemaskine_energy_forecast", "38", { friendly_name: "Opvaskemaskine Energy forecast", unit_of_measurement: "%" }, "energy_forecast"],
    ["sensor.opvaskemaskine_water_forecast", "30", { friendly_name: "Opvaskemaskine Water forecast", unit_of_measurement: "%" }, "water_forecast"],
    ["switch.opvaskemaskine_child_lock", "off", { friendly_name: "Opvaskemaskine Child lock" }, "child_lock", "config"],
  ],
  [WASH]: [
    // Before the operation state, as in Home Assistant's registry: 0.32.0's suggestion picked it (unavailable when idle).
    ["sensor.vaskemaskine_program_progress", "unavailable", { friendly_name: "Vaskemaskine Program progress", unit_of_measurement: "%" }, "program_progress"],
    ["sensor.vaskemaskine_operation_state", "ready", { friendly_name: "Vaskemaskine Operation state", device_class: "enum", options: OP_STATES }, "operation_state"],
    ["binary_sensor.vaskemaskine_remote_start", "off", { friendly_name: "Vaskemaskine Remote start" }, "remote_start"],
    ["switch.vaskemaskine_power", "on", { friendly_name: "Vaskemaskine Power" }, "power"],
    ["number.vaskemaskine_finish_in_relative", "0", { friendly_name: "Vaskemaskine Finish in relative", min: 0, max: 86400, step: 60, mode: "box", unit_of_measurement: "s" }, "finish_in_relative", "config"],
    ["select.vaskemaskine_selected_program", WASH_PROGRAMS[0], { friendly_name: "Vaskemaskine Selected program", options: WASH_PROGRAMS }, "selected_program"],
    ["select.vaskemaskine_active_program", "unknown", { friendly_name: "Vaskemaskine Active program", options: WASH_PROGRAMS }, "active_program"],
    ["button.vaskemaskine_stop_program", "unknown", { friendly_name: "Vaskemaskine Stop program" }, "stop_program"],
  ],
  [DRY]: [
    ["sensor.torretumbler_operation_state", "run", { friendly_name: "Tørretumbler Operation state", device_class: "enum", options: OP_STATES }, "operation_state"],
    ["switch.torretumbler_power", "on", { friendly_name: "Tørretumbler Power" }, "power"],
    ["binary_sensor.torretumbler_remote_start", "off", { friendly_name: "Tørretumbler Remote start" }, "remote_start"],
    ["binary_sensor.torretumbler_door", "off", { friendly_name: "Tørretumbler Door", device_class: "door" }, "door"],
    ["number.torretumbler_finish_in_relative", "0", { friendly_name: "Tørretumbler Finish in relative", min: 0, max: 86400, step: 60, unit_of_measurement: "s" }, "finish_in_relative", "config"],
    ["select.torretumbler_selected_program", DRY_PROGRAMS[0], { friendly_name: "Tørretumbler Selected program", options: DRY_PROGRAMS }, "selected_program"],
    ["select.torretumbler_active_program", DRY_PROGRAMS[0], { friendly_name: "Tørretumbler Active program", options: DRY_PROGRAMS }, "active_program"],
    ["sensor.torretumbler_program_progress", "62", { friendly_name: "Tørretumbler Program progress", unit_of_measurement: "%" }, "program_progress"],
    ["sensor.torretumbler_finish_time", "@65", { friendly_name: "Tørretumbler Finish time", device_class: "timestamp" }, "finish_time"],
    ["select.torretumbler_drying_target", "laundry_care_dryer_enum_type_drying_target_cupboard_dry", { friendly_name: "Tørretumbler Drying target", options: ["laundry_care_dryer_enum_type_drying_target_iron_dry", "laundry_care_dryer_enum_type_drying_target_cupboard_dry", "laundry_care_dryer_enum_type_drying_target_cupboard_dry_plus"] }, "drying_target", "config"],
    ["button.torretumbler_stop_program", "unknown", { friendly_name: "Tørretumbler Stop program" }, "stop_program"],
    ["button.torretumbler_pause_program", "unknown", { friendly_name: "Tørretumbler Pause program" }, "pause_program"],
    ["button.torretumbler_resume_program", "unknown", { friendly_name: "Tørretumbler Resume program" }, "resume_program"],
    ["switch.torretumbler_child_lock", "off", { friendly_name: "Tørretumbler Child lock" }, "child_lock", "config"],
  ],
  // Christian's Bosch CTL836EC6 a minute after it was switched on (0.32.1): Home Connect says "run" while it rinses and
  // heats up, with no active programme; the options are unavailable until a drink is chosen; the drip tray is full.
  [COFFEE]: [
    ["sensor.kaffemaskine_operation_state", "run", { friendly_name: "Kaffemaskine Operation state", device_class: "enum", options: OP_STATES }, "operation_state"],
    ["switch.kaffemaskine_power", "on", { friendly_name: "Kaffemaskine Kaffe" }, "power"],
    ["binary_sensor.kaffemaskine_connectivity", "on", { friendly_name: "Kaffemaskine Connectivity", device_class: "connectivity" }, null, "diagnostic"],
    ["binary_sensor.kaffemaskine_remote_start", "on", { friendly_name: "Kaffemaskine Remote start" }, "remote_start"],
    ["binary_sensor.kaffemaskine_local_control", "off", { friendly_name: "Kaffemaskine Local control" }, "local_control"],
    ["binary_sensor.kaffemaskine_interior_illumination_active", "off", { friendly_name: "Kaffemaskine Interior illumination active" }, "interior_illumination_active"],
    ["button.kaffemaskine_stop_program", "unknown", { friendly_name: "Kaffemaskine Stop program" }, "stop_program"],
    ["select.kaffemaskine_active_program", "unknown", { friendly_name: "Kaffemaskine Active program", options: COFFEE_PROGRAMS }, "active_program"],
    ["select.kaffemaskine_selected_program", "unknown", { friendly_name: "Kaffemaskine Selected program", options: COFFEE_PROGRAMS }, "selected_program"],
    ["select.kaffemaskine_bean_amount", "unavailable", { friendly_name: "Kaffemaskine Bean amount", options: ["consumer_products_coffee_maker_enum_type_bean_amount_mild", "consumer_products_coffee_maker_enum_type_bean_amount_normal", "consumer_products_coffee_maker_enum_type_bean_amount_strong", "consumer_products_coffee_maker_enum_type_bean_amount_very_strong"] }, "bean_amount"],
    ["select.kaffemaskine_coffee_temperature", "unavailable", { friendly_name: "Kaffemaskine Coffee Temperature", options: ["consumer_products_coffee_maker_enum_type_coffee_temperature_90_c", "consumer_products_coffee_maker_enum_type_coffee_temperature_94_c", "consumer_products_coffee_maker_enum_type_coffee_temperature_95_c"] }, "coffee_temperature"],
    ["sensor.kaffemaskine_program_progress", "0", { friendly_name: "Kaffemaskine Program progress", unit_of_measurement: "%" }, "program_progress"],
    ["sensor.kaffemaskine_bean_container_empty", "off", { friendly_name: "Kaffemaskine Bean container empty", device_class: "enum", options: EVENT }, "bean_container_empty"],
    ["sensor.kaffemaskine_water_tank_empty", "off", { friendly_name: "Kaffemaskine Water tank empty", device_class: "enum", options: EVENT }, "water_tank_empty"],
    ["sensor.kaffemaskine_drip_tray_full", "present", { friendly_name: "Kaffemaskine Drip tray full", device_class: "enum", options: EVENT }, "drip_tray_full"],
    ["sensor.kaffemaskine_device_should_be_descaled", "off", { friendly_name: "Kaffemaskine Device should be descaled", device_class: "enum", options: EVENT }, "device_should_be_descaled"],
    ["sensor.kaffemaskine_door", "closed", { friendly_name: "Kaffemaskine Door", device_class: "enum", options: ["closed", "locked", "open"] }, "door"],
    ["sensor.kaffemaskine_coffee_counter", "2990", { friendly_name: "Kaffemaskine Coffees", state_class: "total_increasing" }, "coffee_counter", "diagnostic"],
    ["switch.kaffemaskine_childlock", "off", { friendly_name: "Kaffemaskine Child lock" }, "child_lock"],
    ["switch.kaffemaskine_multiple_beverages", "off", { friendly_name: "Kaffemaskine Multiple beverages" }, "multiple_beverages"],
    ["number.kaffemaskine_fill_quantity", "200", { friendly_name: "Kaffemaskine Fill quantity", min: 60, max: 250, step: 10, unit_of_measurement: "ml" }, "fill_quantity"],
  ],
  // The oven's main entity is its programme progress (as 0.32.0's suggestion picked it): unavailable while it is off.
  [OVEN]: [
    ["sensor.ovn_program_progress", "unavailable", { friendly_name: "Ovn Program progress", unit_of_measurement: "%" }, "program_progress"],
    ["sensor.ovn_operation_state", "inactive", { friendly_name: "Ovn Operation state", device_class: "enum", options: OP_STATES }, "operation_state"],
    ["binary_sensor.ovn_connectivity", "on", { friendly_name: "Ovn Connectivity", device_class: "connectivity" }, null, "diagnostic"],
    ["select.ovn_active_program", "unknown", { friendly_name: "Ovn Active program", options: OVEN_PROGRAMS }, "active_program"],
    ["switch.ovn_power", "off", { friendly_name: "Ovn Power" }, "power"],
    ["binary_sensor.ovn_remote_start", "off", { friendly_name: "Ovn Remote start" }, "remote_start"],
    ["binary_sensor.ovn_door", "off", { friendly_name: "Ovn Door", device_class: "door" }, "door"],
    ["select.ovn_selected_program", OVEN_PROGRAMS[0], { friendly_name: "Ovn Selected program", options: OVEN_PROGRAMS }, "selected_program"],
    ["sensor.ovn_current_oven_cavity_temperature", "23", { friendly_name: "Ovn Current oven cavity temperature", device_class: "temperature", unit_of_measurement: "°C" }, "current_oven_cavity_temperature"],
    ["switch.ovn_child_lock", "off", { friendly_name: "Ovn Child lock" }, "child_lock", "config"],
  ],
  [HOB]: [
    ["sensor.kogeplade_operation_state", "inactive", { friendly_name: "Kogeplade Operation state", device_class: "enum", options: OP_STATES }, "operation_state"],
    ["switch.kogeplade_child_lock", "off", { friendly_name: "Kogeplade Child lock" }, "child_lock", "config"],
  ],
  [FRIDGE]: [
    ["binary_sensor.koleskab_door", "off", { friendly_name: "Køleskab Door", device_class: "door" }, "door"],
    ["number.koleskab_setpoint_temperature", "4", { friendly_name: "Køleskab Setpoint temperature", device_class: "temperature", unit_of_measurement: "°C", min: 2, max: 8, step: 1 }, "refrigerator_setpoint_temperature"],
    ["switch.koleskab_super_mode", "off", { friendly_name: "Køleskab Super mode" }, "refrigerator_super_mode"],
  ],
  [FREEZER]: [
    ["binary_sensor.fryser_door", "off", { friendly_name: "Fryser Door", device_class: "door" }, "door"],
    ["number.fryser_setpoint_temperature", "-18", { friendly_name: "Fryser Setpoint temperature", device_class: "temperature", unit_of_measurement: "°C", min: -24, max: -16, step: 1 }, "freezer_setpoint_temperature"],
    ["switch.fryser_super_mode", "off", { friendly_name: "Fryser Super mode" }, "freezer_super_mode"],
  ],
  [HOOD]: [
    ["fan.emhaette", "unavailable", { friendly_name: "Emhætte" }, null],
    ["light.emhaette", "unavailable", { friendly_name: "Emhætte lys" }, null],
    ["sensor.emhaette_luftkvalitet", "unavailable", { friendly_name: "Emhætte luftkvalitet", device_class: "aqi" }, null],
  ],
  [VENT]: [
    ["fan.ventilation", "on", { friendly_name: "Ventilation", percentage: 25, percentage_step: 25, preset_modes: null, supported_features: 1 }, null],
    ["sensor.ventilation_udeluft", "8.2", { friendly_name: "Ventilation Udeluft", device_class: "temperature", unit_of_measurement: "°C" }, "outdoor_temperature"],
    ["sensor.ventilation_indblaesning", "18.9", { friendly_name: "Ventilation Indblæsning", device_class: "temperature", unit_of_measurement: "°C" }, "supply_temperature"],
    ["sensor.ventilation_udsugning", "20.6", { friendly_name: "Ventilation Udsugning", device_class: "temperature", unit_of_measurement: "°C" }, "extract_temperature"],
    ["sensor.ventilation_afkast", "10.6", { friendly_name: "Ventilation Afkast", device_class: "temperature", unit_of_measurement: "°C" }, "exhaust_temperature"],
    ["sensor.ventilation_genvinding", "86", { friendly_name: "Ventilation Genvinding", unit_of_measurement: "%" }, "heat_recovery_efficiency"],
    ["sensor.ventilation_fugt", "51.8", { friendly_name: "Ventilation Fugt", device_class: "humidity", unit_of_measurement: "%" }, "humidity"],
    ["sensor.ventilation_filter", "151", { friendly_name: "Ventilation Dage til filterskift", unit_of_measurement: "d" }, "filter_days"],
    ["binary_sensor.ventilation_bypass", "off", { friendly_name: "Ventilation Bypass" }, "bypass"],
  ],
  [HP]: [
    ["climate.varmepumpe", "heat", { friendly_name: "Varmepumpe", hvac_modes: ["off", "heat", "cool", "dry", "fan_only", "heat_cool"], hvac_action: "heating", current_temperature: 17.6, temperature: 18, min_temp: 10, max_temp: 31, target_temp_step: 0.5, fan_modes: ["auto", "quiet", "low", "medium", "high"], fan_mode: "auto", swing_modes: ["off", "vertical", "horizontal", "both"], swing_mode: "vertical", supported_features: 425 }, null],
    ["sensor.varmepumpe_kompressor", "24", { friendly_name: "Varmepumpe Kompressor", unit_of_measurement: "Hz", device_class: "frequency" }, null],
    ["sensor.varmepumpe_udetemperatur", "8", { friendly_name: "Varmepumpe Udetemperatur", device_class: "temperature", unit_of_measurement: "°C" }, null],
  ],
  [VAC]: [
    ["binary_sensor.robotstovsuger_bin_full", "off", { friendly_name: "Robotstøvsuger Beholder fuld", device_class: "problem" }, "bin_full"],
  ],
  [MOW]: [
    ["sensor.plaeneklipper_batteri", "100", { friendly_name: "Plæneklipper Batteri", device_class: "battery", unit_of_measurement: "%" }, null, "diagnostic"],
  ],
};
const DEVICES = {
  [DRY]: ["Tørretumbler", "Siemens", "WT4HXEP9DN", "bryggers", "home_connect"],
  [COFFEE]: ["Kaffemaskine", "Bosch", "CTL836EC6", "kokken", "home_connect"],
  [OVEN]: ["Ovn", "Bosch", "HRG8769C7", "kokken", "home_connect"],
  [HOB]: ["Kogeplade", "Bosch", "PXY898DX6E", "kokken", "home_connect"],
  [FRIDGE]: ["Køleskab", "Bosch", "KIF81HDD0", "kokken", "home_connect"],
  [FREEZER]: ["Fryser", "Bosch", "GIN81HCE0", "kokken", "home_connect"],
  [HOOD]: ["Emhætte", "Røros", "Hetta", "kokken", "hetta"],
  [VENT]: ["Ventilation", "Nilan", "CTS 400", null, "nilan"],
  [HP]: ["Varmepumpe", "Mitsubishi", "MSZ-LN", "kontor", "esphome"],
  [VAC]: ["Robotstøvsuger", "iRobot", "Roomba j7", "stue", "roomba"],
  [MOW]: ["Plæneklipper", "Gardena", "SILENO", "have", "gardena_bluetooth"],
};
/* The family's appliances besides 0.31.0's four (one of every kind). */
const MORE = [
  { id: "torre", entity: "sensor.torretumbler_operation_state", name: "Tørretumbler", kind: "dryer", controls: [] },
  { id: "kaffe", entity: "switch.kaffemaskine_power", name: "Kaffemaskine", kind: "coffee", controls: [] },
  { id: "ovn", entity: "sensor.ovn_program_progress", name: "Ovn", kind: "oven", controls: ["sensor.ovn_current_oven_cavity_temperature", "binary_sensor.ovn_door"] },
  { id: "kogeplade", entity: "sensor.kogeplade_operation_state", name: "Kogeplade", kind: "hob", controls: [] },
  { id: "koleskab", entity: "binary_sensor.koleskab_door", name: "Køleskab", kind: "fridge", controls: ["number.koleskab_setpoint_temperature"] },
  { id: "fryser", entity: "binary_sensor.fryser_door", name: "Fryser", kind: "freezer", controls: ["number.fryser_setpoint_temperature"] },
  { id: "emhaette", entity: "fan.emhaette", name: "Emhætte", kind: "hood", controls: [] },
  { id: "ventilation", entity: "fan.ventilation", name: "Ventilation", kind: "vent", controls: [] },
  { id: "varmepumpe", entity: "climate.varmepumpe", name: "Varmepumpe", kind: "heatpump", controls: [] },
];

export function states(S, h) {
  for (const list of Object.values(ENTS)) for (const [id, state, attrs] of list) S[id] = h.st(id, state === "@65" ? T(65) : state, attrs);
  // The hood hasn't answered for three days.
  for (const [id] of ENTS[HOOD]) S[id] = { ...S[id], last_changed: new Date(Date.now() - 3 * 864e5).toISOString() };
  // The robot vacuum is home, fully charged (it ran 10:00–10:47); the mower sleeps in its station.
  S["vacuum.robotstovsuger"] = h.st("vacuum.robotstovsuger", "docked", { friendly_name: "Robotstøvsuger", battery_level: 100, supported_features: 12892 });
  S["lawn_mower.plaeneklipper"] = h.st("lawn_mower.plaeneklipper", "docked", { friendly_name: "Plæneklipper", supported_features: 7 });
}

export function registry(reg) {
  reg.devices[DISH] = { id: DISH, name: "Opvaskemaskine", manufacturer: "Bosch", model: "SMV6ZCX", area_id: "kokken" };
  reg.devices[WASH] = { id: WASH, name: "Vaskemaskine", manufacturer: "Siemens", model: "WM14", area_id: "bryggers" };
  const plat = {};
  for (const [dev, [name, manufacturer, model, area_id, platform]] of Object.entries(DEVICES)) {
    reg.devices[dev] = { ...(reg.devices[dev] || {}), id: dev, name, manufacturer, model, area_id };
    plat[dev] = platform;
  }
  for (const [dev, list] of Object.entries(ENTS))
    for (const [id, , , tk, cat] of list)
      if (reg.entities[id]) Object.assign(reg.entities[id], { device_id: dev, platform: plat[dev] || "home_connect", ...(tk ? { translation_key: tk } : {}), area_id: null, ...(cat ? { entity_category: cat } : {}) });
  if (reg.entities["vacuum.robotstovsuger"]) Object.assign(reg.entities["vacuum.robotstovsuger"], { device_id: VAC, platform: "roomba" });
  if (reg.entities["lawn_mower.plaeneklipper"]) Object.assign(reg.entities["lawn_mower.plaeneklipper"], { device_id: MOW, platform: "gardena_bluetooth" });
}

export function data(D) {
  // The family's dishwasher is the Home Connect one.
  const dish = D.appliances.find((a) => a.id === "opvask");
  if (dish) Object.assign(dish, { entity: "sensor.opvaskemaskine_operation_state", controls: ["button.opvaskemaskine_stop_program", "sensor.opvaskemaskine_program_progress"] });
  if (D.appliances.length) for (const a of MORE) if (!D.appliances.some((x) => x.id === a.id)) D.appliances.push({ ...a });
}

/* The recorder: the robot vacuum's run this morning (10:00–10:47). */
export function ws(msg) {
  if (msg.type !== "history/history_during_period" || !(msg.entity_ids || []).includes("vacuum.robotstovsuger")) return undefined;
  const at = (hh, mm) => {
    const d = new Date();
    d.setHours(hh, mm, 0, 0);
    return d.getTime() / 1000;
  };
  const rows = [["docked", 0, 0], ["cleaning", 10, 0], ["returning", 10, 47], ["docked", 10, 49]].filter(([, hh, mm]) => at(hh, mm) * 1000 <= Date.now());
  return { "vacuum.robotstovsuger": rows.map(([s, hh, mm]) => ({ s, lu: at(hh, mm) })) };
}

/* The dishwasher answers a programme with a delayed start (or runs at once), and stops on Stop. The coffee machine
   refuses Stop as Home Connect does while it rinses (Christian's toast, 0.32.1). */
export function service({ domain, service, data }, env) {
  const S = env.states;
  if (domain === "button" && service === "press" && [].concat(data?.entity_id || []).includes("button.kaffemaskine_stop_program")) throw new Error("Error stopping program: Program cannot be aborted (SDK.Error.WrongProgramState)");
  const set = (id, state, extra = {}) => S[id] && (S[id] = { ...S[id], state, attributes: { ...S[id].attributes, ...extra }, last_changed: new Date().toISOString() });
  if (domain === "home_connect" && service === "set_program_and_options" && data?.device_id === DISH) {
    const later = (data.b_s_h_common_option_start_in_relative || 0) > 0;
    set("sensor.opvaskemaskine_operation_state", later ? "delayedstart" : "run");
    set("select.opvaskemaskine_active_program", data.program);
  }
  if (domain === "button" && service === "press" && [].concat(data?.entity_id || []).includes("button.opvaskemaskine_stop_program")) {
    set("sensor.opvaskemaskine_operation_state", "ready");
    set("select.opvaskemaskine_active_program", "unknown");
  }
}
