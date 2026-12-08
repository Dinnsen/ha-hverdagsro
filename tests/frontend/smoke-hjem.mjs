/* Smoke runs for Hjem and the room picker (0.32.0, owner: Agent 4). Run alone: node tests/frontend/smoke.mjs --only hjem */
const TAB = "(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const root = window.__panel.shadowRoot; const tabs = [...root.querySelectorAll('[data-tab]')].map((b) => b.dataset.tab); if (tabs[1] !== 'rum') throw new Error('the Rum tab is not after Hjem: ' + tabs.join(',')); root.querySelector('[data-tab=rum]').click(); await wait(500); if (window.__panel.ctx.view !== 'rum') throw new Error('did not open Rum'); return 'tabs ' + tabs.join(','); })()";
const NO_TAB = "(async () => { const root = window.__panel.shadowRoot; if (root.querySelector('[data-tab=rum]')) throw new Error('a child has the Rum tab'); return 'no Rum tab for a child'; })()";

export const runs = [
  ["--view", "hjem", "--eval", TAB],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", TAB],
  ["--user", "ida", "--view", "dag", "--eval", NO_TAB],
  ["--user", "ida", "--view", "rum"],
];
