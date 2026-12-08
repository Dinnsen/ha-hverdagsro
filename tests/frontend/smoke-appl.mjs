/* Smoke runs for Apparater (0.32.0, owner: Agent 2). Run alone: node tests/frontend/smoke.mjs --only appl */
export const runs = [
  ["--view", "apparater"],
  ["--view", "apparater", "--narrow", "--width", "390"],
];
