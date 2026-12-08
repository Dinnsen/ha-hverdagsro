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
}

export function registry(reg) {
  const set = (id, platform) => reg.entities[id] && Object.assign(reg.entities[id], { platform });
  set("sensor.stromligning_current_price_vat", "stromligning");
  set("sensor.energi_data_service", "energidataservice");
}

export function data(D) {
  D.settings.price = "sensor.stromligning_current_price_vat";
}
