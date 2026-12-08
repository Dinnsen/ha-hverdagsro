/* Fixture for the fake Home Assistant (mock-hass.js): appliances (0.32.0, owners: Agent 2 and Agent 3).
   Started by agent F with what startCapability needs: a Home Connect dishwasher (the family's "Opvasker": remote start
   on, start in relative, programmes, ready, stop, power) and a Home Connect washing machine with remote start off and
   finish in relative (not one of the family's appliances yet). Entities are found by device, platform and
   translation_key, as in Home Assistant. Starting changes the dishwasher to delayedstart, like the real one.
   Still to come (Agent 2): dryer running with finish time/progress, vacuum docked 100 %, hood, heat pump, ventilation. */

const DISH = "dev_opvask";
const WASH = "dev_vask_hc";
const DISH_PROGRAMS = ["dishcare_dishwasher_program_eco_50", "dishcare_dishwasher_program_auto_2", "dishcare_dishwasher_program_intensiv_70", "dishcare_dishwasher_program_quick_45", "dishcare_dishwasher_program_night_wash"];
const WASH_PROGRAMS = ["laundry_care_washer_program_cotton", "laundry_care_washer_program_cotton_eco_4060", "laundry_care_washer_program_easy_care", "laundry_care_washer_program_mix", "laundry_care_washer_program_wool"];
const OP_STATES = ["inactive", "ready", "delayedstart", "run", "pause", "actionrequired", "finished", "error", "aborting"];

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
  ],
  [WASH]: [
    ["sensor.vaskemaskine_operation_state", "ready", { friendly_name: "Vaskemaskine Operation state", device_class: "enum", options: OP_STATES }, "operation_state"],
    ["binary_sensor.vaskemaskine_remote_start", "off", { friendly_name: "Vaskemaskine Remote start" }, "remote_start"],
    ["switch.vaskemaskine_power", "on", { friendly_name: "Vaskemaskine Power" }, "power"],
    ["number.vaskemaskine_finish_in_relative", "0", { friendly_name: "Vaskemaskine Finish in relative", min: 0, max: 86400, step: 60, mode: "box", unit_of_measurement: "s" }, "finish_in_relative", "config"],
    ["select.vaskemaskine_selected_program", WASH_PROGRAMS[0], { friendly_name: "Vaskemaskine Selected program", options: WASH_PROGRAMS }, "selected_program"],
    ["select.vaskemaskine_active_program", "unknown", { friendly_name: "Vaskemaskine Active program", options: WASH_PROGRAMS }, "active_program"],
    ["button.vaskemaskine_stop_program", "unknown", { friendly_name: "Vaskemaskine Stop program" }, "stop_program"],
  ],
};

export function states(S, h) {
  for (const list of Object.values(ENTS)) for (const [id, state, attrs] of list) S[id] = h.st(id, state, attrs);
}

export function registry(reg) {
  reg.devices[DISH] = { id: DISH, name: "Opvaskemaskine", manufacturer: "Bosch", model: "SMV6ZCX", area_id: "kokken" };
  reg.devices[WASH] = { id: WASH, name: "Vaskemaskine", manufacturer: "Siemens", model: "WM14", area_id: "bryggers" };
  for (const [dev, list] of Object.entries(ENTS))
    for (const [id, , , tk, cat] of list)
      if (reg.entities[id]) Object.assign(reg.entities[id], { device_id: dev, platform: "home_connect", translation_key: tk, area_id: null, ...(cat ? { entity_category: cat } : {}) });
}

export function data(D) {
  // The family's dishwasher is the Home Connect one.
  const dish = D.appliances.find((a) => a.id === "opvask");
  if (dish) Object.assign(dish, { entity: "sensor.opvaskemaskine_operation_state", controls: ["button.opvaskemaskine_stop_program", "sensor.opvaskemaskine_program_progress"] });
}

/* The dishwasher answers a programme with a delayed start (or runs at once), and stops on Stop. */
export function service({ domain, service, data }, env) {
  const S = env.states;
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
