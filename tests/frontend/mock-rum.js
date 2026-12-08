/* Fixture for the fake Home Assistant (mock-hass.js): the rooms (0.32.0, owner: Agent 1). Empty from agent F.
   To come (BUILD.md section 7): area scenes, floor-heating climate, air sensors, a door sensor with battery 12 %,
   motion 1 minute ago, a speaker with config siblings, and logbook/history/statistics answers through ws().
   Hooks (all optional, see FIXTURES in mock-hass.js): states(S, h), registry(reg, h), data(D, h), ws(msg, env),
   service(call, env). */

export function states(S, h) {}

export function registry(reg, h) {}

export function ws(msg, env) {
  return undefined;
}
