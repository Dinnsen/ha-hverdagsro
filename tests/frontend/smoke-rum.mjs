/* Smoke runs for Rum (0.32.0, owner: Agent 1). Run alone: node tests/frontend/smoke.mjs --only rum */
const ROOM_LIST = "(async () => { const root = window.__panel.shadowRoot; const tab = root.querySelector('[data-tab=rum]'); if (!tab) throw new Error('no Rum tab'); if (tab.getAttribute('aria-selected') !== 'true') throw new Error('the Rum tab is not selected'); const n = root.querySelectorAll('[data-go^=\"rum:\"]').length; if (!n) throw new Error('no rooms to open'); return n + ' rooms'; })()";
const AREA_ROOM = "(async () => { const root = window.__panel.shadowRoot; if (window.__panel.ctx.view !== 'rum' || window.__panel.ctx.arg !== 'area:bryggers') throw new Error('not on the area room: ' + window.__panel.ctx.view + ':' + window.__panel.ctx.arg); if (/findes ikke/.test(root.querySelector('#main').textContent)) throw new Error('the area room was not found'); return 'area room ok'; })()";

export const runs = [
  // 0.31.0's room page (until Agent 1 switches rum:<id> to the room shell)
  ["--view", "rum:ida"],
  ["--view", "rum:stue"],
  ["--user", "anna", "--view", "rum:kokken", "--click", "[data-act=\"room-tune\"]", "--click", "[data-in=\"room-ent\"]", "--click", "[data-act=\"room-place\"]", "--click", "[data-act=\"room-place-stop\"]"],
  // the Rum tab (the rum view without a room) and a room made from a Home Assistant area
  ["--view", "rum", "--eval", ROOM_LIST],
  ["--view", "rum", "--narrow", "--width", "390", "--eval", ROOM_LIST],
  ["--view", "rum", "--dark", "--lang", "en"],
  ["--view", "rum:area:bryggers", "--eval", AREA_ROOM],
];
