/* Fixture for the fake Home Assistant (mock-hass.js): electricity prices (0.32.0, owner: Agent 3).
   The household's price sensor is Strømligning's (15-minute prices for today and tomorrow in `prices`, like
   sensor.stromligning_current_price_vat); the hourly sensor.elpris of 0.31.0 is gone. An hourly Energi Data Service
   sensor (raw_today/raw_tomorrow, today/tomorrow) is there too, for switching settings.price in a test. Prices follow
   the clock: cheap at night, dear from 17 to 21. */

const Q = 15 * 60e3;
const midnight = (now, off = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + off);
/* The price at a time of day (hours, 0–24), a little lower tomorrow. */
export const priceAt = (h, tomorrow = false) => +((tomorrow ? 0.9 : 1.2) + Math.sin((h - 6) / 3.5) * (tomorrow ? 0.7 : 0.9) + (h >= 17 && h < 21 ? (tomorrow ? 1.2 : 1.4) : 0) + Math.cos(h * 4) * 0.05).toFixed(3);
/* The quarters of one day from local midnight to the next (92 or 100 on the days summer time starts or ends). */
function quarters(now, off) {
  const a = +midnight(now, off), b = +midnight(now, off + 1), out = [];
  for (let t = a; t < b; t += Q) {
    const d = new Date(t);
    out.push({ start: d, end: new Date(t + Q), h: d.getHours() + d.getMinutes() / 60 });
  }
  return out;
}

export function states(S, h) {
  const now = h.now;
  delete S["sensor.elpris"];
  const prices = [0, 1].flatMap((off) => quarters(now, off).map((q) => ({ price: priceAt(q.h, off === 1), start: q.start.toISOString(), end: q.end.toISOString() })));
  const cur = prices.find((p) => Date.parse(p.start) <= +now && +now < Date.parse(p.end));
  S["sensor.stromligning_current_price_vat"] = h.st("sensor.stromligning_current_price_vat", String(cur ? cur.price : prices[0].price), {
    friendly_name: "Strømligning Current price VAT",
    unit_of_measurement: "kr/kWh",
    device_class: "monetary",
    state_class: "measurement",
    prices,
  });
  // Energi Data Service: hourly, as raw lists ({ hour, price }) and as plain numbers.
  const hours = (off) => {
    const a = +midnight(now, off), b = +midnight(now, off + 1), out = [];
    for (let t = a; t < b; t += 3600e3) out.push(new Date(t));
    return out;
  };
  const raw = (off) => hours(off).map((d) => ({ hour: d.toISOString(), price: priceAt(d.getHours(), off === 1) }));
  S["sensor.energi_data_service"] = h.st("sensor.energi_data_service", String(priceAt(now.getHours())), {
    friendly_name: "Energi Data Service",
    unit_of_measurement: "kr/kWh",
    raw_today: raw(0),
    raw_tomorrow: raw(1),
    today: raw(0).map((x) => x.price),
    tomorrow: raw(1).map((x) => x.price),
    tomorrow_valid: true,
  });
  // The bedroom's air (the Luft layer and Klima): a radiator thermostat heating up, and an air sensor.
  for (const [id, state, attrs] of AIR) S[id] = h.st(id, state, attrs);
}

/* The bedroom: a thermostat (heat, 19.6° → 20.5°) and an air sensor with temperature, humidity, PM2.5 and VOC index. */
const AIR = [
  ["climate.sovevaerelse_radiator", "heat", { friendly_name: "Soveværelse radiator", hvac_modes: ["heat", "off"], hvac_action: "heating", current_temperature: 19.6, temperature: 20.5, min_temp: 5, max_temp: 30, target_temp_step: 0.5, supported_features: 1 }],
  ["sensor.sovevaerelse_temperatur", "19.6", { friendly_name: "Soveværelse temperatur", device_class: "temperature", unit_of_measurement: "°C", state_class: "measurement" }],
  ["sensor.sovevaerelse_fugt", "52", { friendly_name: "Soveværelse fugt", device_class: "humidity", unit_of_measurement: "%", state_class: "measurement" }],
  ["sensor.sovevaerelse_pm25", "6", { friendly_name: "Soveværelse PM2.5", device_class: "pm25", unit_of_measurement: "µg/m³", state_class: "measurement" }],
  ["sensor.sovevaerelse_voc_index", "112", { friendly_name: "Soveværelse VOC-indeks", state_class: "measurement" }],
];
/* Today's history of the bedroom's air, as the recorder answers history/history_during_period (compressed rows). */
function airHistory(msg) {
  const ids = (msg.entity_ids || []).filter((id) => AIR.some(([x]) => x === id));
  if (!ids.length) return undefined;
  const from = Date.parse(msg.start_time), to = msg.end_time ? Date.parse(msg.end_time) : Date.now();
  const out = {};
  for (const id of ids) {
    const rows = [];
    for (let t = from, i = 0; t <= to; t += 20 * 60e3, i++) {
      const h = new Date(t).getHours() + new Date(t).getMinutes() / 60;
      const v = /temperatur/.test(id) ? 18.6 + Math.sin((h - 9) / 4) * 0.8 + (h > 17 ? (h - 17) * 0.2 : 0) : /fugt/.test(id) ? 48 + Math.sin(h / 3) * 6 : /pm25/.test(id) ? 4 + (h > 10 && h < 11 ? 9 : 0) + Math.cos(h) * 1.5 : /voc/.test(id) ? 95 + Math.sin(h / 2) * 25 : 19;
      if (id.startsWith("climate.")) rows.push({ s: "heat", a: { current_temperature: +v.toFixed(1), temperature: 20.5 }, lu: t / 1000 });
      else rows.push({ s: String(+v.toFixed(1)), lu: t / 1000 });
    }
    out[id] = rows;
  }
  return out;
}

export function registry(reg) {
  const set = (id, platform) => reg.entities[id] && Object.assign(reg.entities[id], { platform });
  set("sensor.stromligning_current_price_vat", "stromligning");
  set("sensor.energi_data_service", "energidataservice");
  reg.devices.dev_sov_luft = { id: "dev_sov_luft", name: "Luftmåler soveværelse", manufacturer: "IKEA", model: "VINDSTYRKA", area_id: "sovevaerelse" };
  reg.devices.dev_sov_radiator = { id: "dev_sov_radiator", name: "Radiator soveværelse", manufacturer: "Danfoss", model: "Ally", area_id: "sovevaerelse" };
  for (const [id] of AIR) if (reg.entities[id]) Object.assign(reg.entities[id], { area_id: null, device_id: id.startsWith("climate.") ? "dev_sov_radiator" : "dev_sov_luft", platform: id.startsWith("climate.") ? "zha" : "zha" });
}

export function data(D) {
  D.settings.price = "sensor.stromligning_current_price_vat";
  D.settings.cheap_until = "06:00";
  D.plans = {};
}

/* Hverdagsro's plans (hverdagsro/appliance/plan and plan_cancel), kept in the store like the integration does. */
export function ws(msg, env) {
  if (msg.type === "history/history_during_period") return airHistory(msg);
  if (msg.type === "hverdagsro/appliance/plan") {
    const plans = (env.store.plans ||= {});
    plans[msg.appliance] = { start: msg.start, end: msg.end, program: msg.program || "", label: msg.label || "", mode: msg.mode, by: null, created: new Date().toISOString() };
    return { plan: plans[msg.appliance] };
  }
  if (msg.type === "hverdagsro/appliance/plan_cancel") {
    if (env.store.plans) delete env.store.plans[msg.appliance];
    return null;
  }
  return undefined;
}

/* The bedroom thermostat answers like a real one. */
export function service({ domain, service, data }, env) {
  const S = env.states, id = "climate.sovevaerelse_radiator";
  if (domain !== "climate" || ![].concat(data?.entity_id || []).includes(id) || !S[id]) return;
  const a = { ...S[id].attributes };
  let st = S[id].state;
  if (service === "set_temperature") a.temperature = data.temperature;
  if (service === "set_hvac_mode") st = data.hvac_mode;
  a.hvac_action = st === "off" ? "off" : a.temperature > a.current_temperature ? "heating" : "idle";
  S[id] = { ...S[id], state: st, attributes: a, last_changed: new Date().toISOString() };
}
