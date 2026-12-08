/* Fixture for the fake Home Assistant (mock-hass.js): Hjem and the room picker (0.32.0, owner: Agent 4). Empty from
   agent F. To come (BUILD.md section 7): what the picker and "Her nu" need (motion, lights, music per room, a Browser
   Mod browser), and logbook answers through ws().
   Hooks (all optional, see FIXTURES in mock-hass.js): states(S, h), registry(reg, h), data(D, h), ws(msg, env),
   service(call, env). */

export function states(S, h) {}

export function registry(reg, h) {}

export function ws(msg, env) {
  return undefined;
}
