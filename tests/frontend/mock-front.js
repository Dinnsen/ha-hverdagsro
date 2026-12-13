/* The demo home (mock-hass.js) seen from the front, for the top of the pages (hv-husfront.js, 0.35.0). In the harness:
   mock=husfront. The pictures are the fx-front-*.svg beside this file. */
const U = "/tests/frontend/fx-front-";
export function front() {
  return {
    day: `${U}day.svg`,
    night: `${U}night.svg`,
    size: [800, 320],
    eave: [[60, 130], [740, 130]],
    layers: [
      { url: `${U}garage.svg`, at: "back", when: [{ entity: "cover.garageport", not: ["closed"] }] },
      { url: `${U}lamp.svg`, at: "light", light: "light.front_lampe" },
      { url: `${U}bin.svg`, at: "mid", when: [{ entity: "sensor.front_affald", max: 1 }] },
    ],
    windows: [
      { room: "stue", box: [130, 150, 200, 210], lamp: [0.5, 0.3] },
      { room: "ida", box: [250, 150, 320, 210], path: "M250 150H320V210H250Z" },
    ],
    cars: [
      { name: "Bil", home: { entity: "device_tracker.front_bil", is: ["home"] }, plugged: { entity: "binary_sensor.front_kabel", is: ["on"] }, charging: { entity: "sensor.front_lader", is: ["charging"] }, soc: "sensor.front_batteri", lock: "lock.front_bil", garage: "cover.garageport", image: `${U}car.svg`, cable: "M470 200 C440 230 450 290 480 270", port: [470, 200], badge: [560, 220], box: [470, 230, 640, 300], garage_box: [500, 150, 670, 225] },
    ],
    spots: [
      { box: [420, 160, 480, 220], act: "toggle", entities: ["light.front_lampe"] },
      { box: [10, 220, 70, 300], act: "waste" },
    ],
    // 0.55: where the occasions stand in front of the house
    flag: [470, 300, 190],
    fire: [740, 300],
    pumpkins: [[100, 292, 18], [122, 295, 12], [380, 300, 20]],
    flowers: [[165, 252, 44], [285, 252, 44]],
  };
}
export const states = (st) => [
  st("device_tracker.front_bil", "home", { friendly_name: "Bil" }),
  st("binary_sensor.front_kabel", "on", { friendly_name: "Kabel" }),
  st("sensor.front_lader", "charging", { friendly_name: "Lader" }),
  st("sensor.front_batteri", "64", { friendly_name: "Batteri", unit_of_measurement: "%" }),
  st("lock.front_bil", "locked", { friendly_name: "Bil" }),
  st("light.front_lampe", "on", { friendly_name: "Havelampe", brightness: 200 }),
  st("sensor.front_affald", "4", { friendly_name: "Affald" }),
];
