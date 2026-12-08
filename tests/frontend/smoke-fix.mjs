/* Smoke runs for the 0.32.1 fixes (owner: bugfix agent C). Run alone: node tests/frontend/smoke.mjs --only fix
   Lys: the room's single lamps as tiles under the wheel (a lamp that doesn't answer dashed, plugs only in the plug row,
   a light group not shown twice); tap = on/off, hold = pick it on the wheel.
   Tryghed: what you hid is only listed while Ret is on.
   The fake home has no unavailable lamp and no light group in the living room, so LYS adds them to hass while it runs. */
const H = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !(window.__panel && window.__panel.ctx && window.__panel.ctx.data && window.__panel.shadowRoot.querySelector('.r5')); i++) await wait(100); const P = window.__panel; const root = P.shadowRoot; const calls = () => P.hass.__calls || []; const svc = (d, s) => calls().filter((c) => c.type === 'call_service' && c.domain === d && c.service === s); const must = (c, m) => { if (!c) throw new Error(m); }; const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 100; i++) { const v = fn(); if (v) return v; await wait(100); } return fn(); };";
const ev = (body) => `(async () => { ${H} ${body} })()`;

const LYS = ev(`
  const now = new Date().toISOString();
  const add = {
    'light.stue_vlp': { entity_id: 'light.stue_vlp', state: 'unavailable', attributes: { friendly_name: 'VL Studio 150 Portable', supported_color_modes: ['color_temp', 'xy'] }, last_changed: now, last_updated: now },
    'light.stue_gruppe': { entity_id: 'light.stue_gruppe', state: 'on', attributes: { friendly_name: 'Stue alle', entity_id: ['light.stue_vl_studio', 'light.stue_kogle', 'light.stue_vlp'], supported_color_modes: ['color_temp', 'xy'], color_mode: 'color_temp', brightness: 120, color_temp_kelvin: 2400 }, last_changed: now, last_updated: now },
  };
  const ents = {}; for (const id of Object.keys(add)) ents[id] = { entity_id: id, area_id: 'stue', device_id: null, platform: 'hue' };
  P.hass = { ...P.hass, states: { ...P.hass.states, ...add }, entities: { ...P.hass.entities, ...ents } };
  P.ctx.render(true); await wait(300);
  const ly = root.querySelector('[data-act=r5-layer][data-k=lys]'); if (ly) { ly.click(); await wait(400); }
  const grid = await until(() => root.querySelector('.v5l-prism .v5l-tiles')); must(grid, 'no lamp tiles under the wheel');
  const tiles = [...grid.querySelectorAll('.v5l-tile')]; const ids = tiles.map((t) => t.dataset.id);
  for (const id of ['light.stue_vl_studio', 'light.stue_kogle', 'light.stue_ph32', 'light.stue_ph80', 'light.stue_ph80_table', 'light.stue_vlp']) must(ids.includes(id), 'no tile for ' + id + ': ' + ids.join(','));
  must(!ids.includes('light.stue_gruppe') && !root.querySelector('.v5l-h[data-id="light.stue_gruppe"]'), 'the light group is shown next to its own lamps');
  must(!ids.includes('light.stue_ph21'), 'the plug is a tile (it belongs in the plug row)');
  must(root.querySelector('.v5l-plug[data-id="light.stue_ph21"]'), 'no plug row for PH 2-1');
  must(root.querySelector('.v5l-prism .v5l-wheel ~ .v5l-lamps'), 'the tiles are not under the wheel');
  const na = grid.querySelector('.v5l-tile[data-id="light.stue_vlp"]'); must(na.classList.contains('na') && na.disabled && /Svarer ikke|Not responding/.test(na.textContent), 'the lamp that does not answer is not dashed "Svarer ikke"');
  must(ids[ids.length - 1] === 'light.stue_vlp', 'the lamp that does not answer is not last');
  const vs = grid.querySelector('.v5l-tile[data-id="light.stue_vl_studio"]'); must(vs.classList.contains('on') && /\\d+ %/.test(vs.textContent) && vs.querySelector('.v5l-td'), 'a lit lamp has no % and colour dot');
  const off = grid.querySelector('.v5l-tile[data-id="light.stue_ph32"]'); must(!off.classList.contains('on') && /Fra|Off/.test(off.textContent), 'an off lamp is not "Fra"');
  const n0 = svc('light', 'turn_on').length; off.click(); await wait(500);
  must(svc('light', 'turn_on').slice(n0).some((c) => c.data.entity_id === 'light.stue_ph32'), 'tapping an off tile did not turn the lamp on');
  const m0 = svc('light', 'turn_off').length; root.querySelector('.v5l-tile[data-id="light.stue_vl_studio"]').click(); await wait(500);
  must(svc('light', 'turn_off').slice(m0).some((c) => c.data.entity_id === 'light.stue_vl_studio'), 'tapping a lit tile did not turn the lamp off');
  const k = root.querySelector('.v5l-tile[data-id="light.stue_kogle"]'); k.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true })); await wait(400);
  must(/Kogle/.test(root.querySelector('.v5l-sel')?.textContent || ''), 'holding a tile did not pick the lamp on the wheel');
  must(root.querySelector('.v5l-tile[data-id="light.stue_kogle"]').classList.contains('sel') && root.querySelector('.v5l-h.sel[data-id="light.stue_kogle"]'), 'the picked lamp is not marked');
  return 'lamp tiles: ' + ids.length;`);

const TRYG = ev(`
  (await until(() => root.querySelector('[data-act=r5-layer][data-k=tryg]'))).click(); await wait(400);
  must(await until(() => root.querySelector('.v5t')), 'no Tryghed layer');
  const edit = () => root.querySelector('[data-act=v5t-edit]');
  edit().click(); await wait(300);
  root.querySelector('[data-act=v5t-hide][data-id="binary_sensor.bevaegelse_stue"]').click(); await wait(400);
  must(root.querySelector('.v5t-hid [data-act=v5t-show][data-id="binary_sensor.bevaegelse_stue"]'), 'the hidden sensor is not listed while Ret is on');
  edit().click(); await wait(300);
  must(!root.querySelector('.v5t-hid') && !/Skjult af dig|Hidden by you/.test(root.querySelector('.v5t').textContent), 'Skjult af dig is shown without Ret');
  must(!root.querySelector('.v5t-rb[data-id="binary_sensor.bevaegelse_stue"]'), 'the hidden sensor is still in the list');
  edit().click(); await wait(300);
  root.querySelector('[data-act=v5t-show][data-id="binary_sensor.bevaegelse_stue"]').click(); await wait(400);
  must(!root.querySelector('.v5t-hid'), 'Vis igen did not bring it back');
  return 'Skjult af dig only with Ret';`);

export const runs = [
  ["--view", "rum:stue", "--narrow", "--width", "390", "--eval", LYS],
  ["--view", "rum:stue", "--width", "1280", "--dark", "--lang", "en", "--eval", LYS],
  ["--view", "rum:stue", "--narrow", "--width", "390", "--eval", TRYG],
  ["--view", "rum:stue", "--width", "1280", "--dark", "--lang", "en", "--eval", TRYG],
];
