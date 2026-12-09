/* A picture of the demo house (mock-hass.js) for the room picker "Kamera" (0.34.0). In the harness: mock=kamera.
   fx-house.svg is the drawing of Husbyggeren by x' = 1.25x − 45, y' = 1.25y − 45, so the fit is exact. */
const U = "/tests/frontend/";
export const FIT = [1.25, 0, -45, 0, 1.25, -45];
export function picture() {
  return {
    day: `${U}fx-house.svg`,
    night: `${U}fx-house.svg?night`,
    size: [1160, 840],
    affine: FIT.slice(),
    anchors: [
      { cm: [100, 100], px: [80, 80] },
      { cm: [900, 100], px: [1080, 80] },
      { cm: [900, 640], px: [1080, 755] },
    ],
    rooms: { bad: { pin: [770, 560] } },
    lights: [
      { entity: "light.stue_kogle", url: `${U}fx-house-light.svg`, tints: [{ hue: 0, url: `${U}fx-house-light.svg?red` }] },
      { entity: "light.stue_ph32", url: `${U}fx-house-light.svg?off` },
    ],
  };
}
