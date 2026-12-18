/* 0.66.0 smoke runs: a Roomba+ robot (roomba_plus) on the house's own map. The demo robot is made a Roomba+ robot here:
   its sibling entities on one device, an image entity with the rooms' outlines in the robot's millimetres (the demo
   house turned upside down and scaled), and get_rooms with areas and times. */
const FE = "/custom_components/hverdagsro/frontend";
const SETUP = `
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 80 && !(window.__panel && window.__panel.ctx && window.__panel.ctx.data); i++) await wait(100);
  const P = window.__panel, root = P.shadowRoot, ctx = P.ctx;
  const must = (c, m) => { if (!c) throw new Error(m); };
  const until = async (f, n = 40) => { for (let i = 0; i < n; i++) { const v = f(); if (v) return v; await wait(100); } return f(); };
  const H = (await import('${FE}/hv-house.js')).houseModel(ctx);
  const toMm = ([x, y]) => [x * 10 + 1234, 9000 - y * 10];
  const names = { kokken: 'Køkken', stue: 'Stue', ida: 'Idas Værelse', oskar: 'Oskars Værelse', bad: 'Badeværelse', sovevaerelse: 'Soveværelse' };
  const rooms = {}, info = [];
  for (const r of H.rooms.filter((r) => names[r.id])) {
    const xs = r.pts.map((p) => p[0]), ys = r.pts.map((p) => p[1]);
    const c = toMm([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]);
    rooms[names[r.id]] = { outline: r.pts.map(toMm), region_id: String(info.length + 1), room_id: r.id, x: c[0], y: c[1] };
    info.push({ id: String(info.length + 1), name: names[r.id], type: 'rid', area_id: r.id === 'oskar' ? null : r.area, estimate_sec: 600 + info.length * 300 });
  }
  const ent = 'vacuum.robotstovsuger', dev = 'dev_rplus', day = new Date().toISOString();
  const S = (id, state, attributes = {}) => ({ entity_id: id, state, attributes, last_updated: day, last_changed: day });
  const add = {
    'image.robot_rooms_map': S('image.robot_rooms_map', day, { rooms }),
    'sensor.robot_current_room': S('sensor.robot_current_room', 'Stue', { next_room: 'Køkken' }),
    'sensor.robot_mission_progress': S('sensor.robot_mission_progress', '38', { room_sequence: ['Soveværelse', 'Stue', 'Køkken'] }),
    'sensor.robot_estimated_end_time': S('sensor.robot_estimated_end_time', new Date(Date.now() + 3600e3).toISOString()),
    'sensor.robot_rooms_overdue': S('sensor.robot_rooms_overdue', '1', { overdue_rooms: ['Badeværelse'] }),
    'sensor.robot_room_cleaning_history': S('sensor.robot_room_cleaning_history', '1', { rooms: { 'Soveværelse': new Date(Date.now() - 1800e3).toISOString() } }),
    'sensor.robot_maintenance': S('sensor.robot_maintenance', 'due', { items: [{ id: 'replace.filter', action: 'replace', part: 'filter', level: 'due', guide_url: 'https://example.com/filter' }] }),
    'button.robot_skip_room': S('button.robot_skip_room', 'unknown'),
    'button.robot_fav_abc': S('button.robot_fav_abc', 'unknown', { friendly_name: 'Robot Fav Køkken og stue' }),
  };
  const ents = {};
  for (const id of [ent, ...Object.keys(add)]) ents[id] = { ...(P.hass.entities[id] || { entity_id: id }), device_id: dev, platform: 'roomba_plus' };
  const ws = P.hass.callWS.bind(P.hass), cs = P.hass.callService.bind(P.hass);
  window.__rp = [];
  P.hass = { ...P.hass, states: { ...P.hass.states, ...add, [ent]: { ...P.hass.states[ent], state: 'cleaning' } }, entities: { ...P.hass.entities, ...ents },
    callWS: async (m) => (m.type === 'call_service' && m.domain === 'roomba_plus' && m.service === 'get_rooms' ? { response: { rooms: info } } : ws(m)),
    callService: async (d, s, data, target) => { window.__rp.push({ d, s, data, target }); return d === 'roomba_plus' || d === 'button' ? {} : cs(d, s, data, target); } };
  await wait(400);
  const RP = await import('${FE}/hv-rplus.js');
`;

// The fit: the robot's millimetres back onto the drawing (upside down, scaled, moved) within a unit.
const FIT = `(async () => { ${SETUP}
  must(RP.fitAffine([[[0, 0], [5, 5]], [[10, 0], [6, 5]], [[0, 10], [5, 4]], [[10, 10], [6, 4]]]).err < 1e-6, 'a plain fit');
  const Pp = RP.plusOf(ctx, ent); must(Pp && Pp.ents.map && Pp.ents.cur && Pp.favs.length === 1, 'siblings: ' + JSON.stringify(Pp));
  await until(() => RP.roomsOf(ctx, Pp).some((r) => r.est)); const F = RP.fitOf(ctx, Pp);
  must(F && F.f, 'no fit: ' + JSON.stringify(F && { err: F.err, pairs: F.pairs }));
  must(F.err < 1, 'the fit is off by ' + F.err);
  must(F.rooms.find((r) => r.name === 'Oskars Værelse').hv?.id === 'oskar', 'a room without area is matched by name');
  return 'fit within ' + F.err.toFixed(3) + ' over ' + F.pairs + ' rooms'; })()`;

// The board: the plan with the room being cleaned, the trip, Næste rum, a room, favourites, care; then 'Vælg rum'.
const BOARD = `(async () => { ${SETUP}
  await until(() => RP.roomsOf(ctx, RP.plusOf(ctx, ent)).some((r) => r.est));
  ctx.go('apparater'); await wait(500);
  root.querySelector('[data-act="ap-open"][data-id="robot"]').click();
  const plan = await until(() => root.querySelector('.rp-plan svg.sec-plan')); must(plan, 'no house plan on the board');
  must(root.querySelector('.rp-room.rp-now'), 'the room being cleaned is not lit');
  must(root.querySelector('.rp-room.rp-done') && root.querySelector('.rp-room.rp-due'), 'done or due rooms missing');
  must(root.querySelector('.rp-bot'), 'no robot on the plan');
  must(/Stue/.test(root.querySelector('.rp-chip.now')?.textContent || ''), 'no chip over the room');
  must(/\\d[.:]\\d\\d/.test(root.querySelector('.rp-trip .rp-big')?.textContent || ''), 'no end time');
  for (const b of root.querySelectorAll('.rp-b, .rp-r, .rp-fav, .rp-seg button')) if (b.getBoundingClientRect().height && b.getBoundingClientRect().height < 43.5) throw new Error('a small target: ' + b.textContent.trim());
  // the robot sits inside the room it cleans
  const bot = root.querySelector('.rp-bot').getBoundingClientRect(), room = root.querySelector('.rp-room.rp-now').getBoundingClientRect();
  must(bot.left + bot.width / 2 > room.left && bot.left + bot.width / 2 < room.right && bot.top + bot.height / 2 > room.top && bot.top + bot.height / 2 < room.bottom, 'the robot is not in its room');
  root.querySelector('.rp-b[data-s="press"]').click(); await wait(300);
  must(window.__rp.some((c) => c.d === 'button' && c.s === 'press'), 'Næste rum did not press: ' + JSON.stringify(window.__rp));
  root.querySelector('.rp-r[data-n="Køkken"]').click(); await wait(300);
  const c = window.__rp.find((x) => x.d === 'roomba_plus' && x.s === 'clean_room'); must(c && c.data.room_name[0] === 'Køkken' && c.target.entity_id === ent, 'clean_room: ' + JSON.stringify(c));
  must(root.querySelector('.rp-care a[href]'), 'no care guide');
  return 'the board: plan, trip, buttons, rooms'; })()`;

// Docked: 'Vælg rum', two taps on the plan, Start cleans both in that order.
const PICK = `(async () => { ${SETUP}
  P.hass = { ...P.hass, states: { ...P.hass.states, [ent]: { ...P.hass.states[ent], state: 'docked' }, 'sensor.robot_current_room': { ...P.hass.states['sensor.robot_current_room'], state: 'unknown' } } };
  await until(() => RP.roomsOf(ctx, RP.plusOf(ctx, ent)).some((r) => r.est));
  ctx.go('apparater'); await wait(500);
  root.querySelector('[data-act="ap-open"][data-id="robot"]').click(); await until(() => root.querySelector('.rp-plan'));
  must(root.querySelector('.rp-due .rp-go'), 'no "rooms that need it"');
  [...root.querySelectorAll('.rp-b')].find((b) => /Vælg rum/.test(b.textContent)).click(); await wait(400);
  must(root.querySelector('.rp-plan.pick'), 'not choosing');
  const tap = async (id) => { const poly = [...root.querySelectorAll('.rp-plan svg.sec-plan')][0]; const H2 = (await import('${FE}/hv-house.js')).houseModel(ctx); const r = H2.rooms.find((x) => x.id === id); const xs = r.pts.map((p) => p[0]), ys = r.pts.map((p) => p[1]); const pt = poly.createSVGPoint(); pt.x = (Math.min(...xs) + Math.max(...xs)) / 2; pt.y = (Math.min(...ys) + Math.max(...ys)) / 2; const s = pt.matrixTransform(poly.getScreenCTM()); const el = root.elementFromPoint(s.x, s.y) || poly; el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: s.x, clientY: s.y })); await wait(400); };
  await tap('kokken'); await tap('stue');
  must(root.querySelectorAll('.rp-room.rp-sel').length === 2, 'two rooms not picked: ' + root.querySelectorAll('.rp-room.rp-sel').length);
  must(/Køkken → Stue/.test(root.querySelector('.rp-pick').textContent), 'the order: ' + root.querySelector('.rp-pick').textContent);
  root.querySelector('[data-act="rp-pick-go"]').click(); await wait(400);
  const c = window.__rp.find((x) => x.s === 'clean_room'); must(c && c.data.room_name.join() === 'Køkken,Stue', 'clean_room: ' + JSON.stringify(c));
  return 'picked two rooms on the plan and started them'; })()`;

// Rum's Kort: the house map over the list, with the robot in its room; a room on it opens the room.
const RUM = `(async () => { ${SETUP}
  await until(() => RP.roomsOf(ctx, RP.plusOf(ctx, ent)).some((r) => r.est));
  try { localStorage.removeItem('hv-rum-kort'); } catch (e) {}
  ctx.go('rum'); await wait(600);
  const b = await until(() => root.querySelector('[data-act="hj-map"]')); must(b, 'no map button'); b.click();
  const map = await until(() => root.querySelector('.hj-map svg.sec-plan')); must(map, 'no map');
  must(root.querySelector('.hj-map .rp-bot'), 'no robot on the map');
  must(root.querySelector('.hj-map .rp-room.rp-now'), 'the room being cleaned is not lit');
  const room = root.querySelector('.hj-map .sec-room[data-go]'); must(room, 'rooms are not links'); 
  return 'Rum: the map with the robot'; })()`;

// The + field: "støvsug køkken og stue" starts the robot on the two rooms, in that order.
const FIELD = `(async () => { ${SETUP}
  await until(() => RP.roomsOf(ctx, RP.plusOf(ctx, ent)).some((r) => r.est));
  root.querySelector('.fab-btn').click(); const i = await until(() => root.querySelector('#qs-q')); must(i, 'no + field');
  i.value = 'støvsug køkkenet og stuen'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(400);
  const row = [...root.querySelectorAll('.qs-r')].find((r) => /Støvsug Køkken og Stue/.test(r.textContent)); must(row, 'no row: ' + [...root.querySelectorAll('.qs-r')].map((r) => r.textContent.trim()).join(' | '));
  row.querySelector('.qs-rb').click(); await wait(400);
  const c = window.__rp.find((x) => x.s === 'clean_room'); must(c && c.data.room_name.join() === 'Køkken,Stue', 'clean_room: ' + JSON.stringify(window.__rp));
  return 'the + field cleaned two rooms'; })()`;

export const runs = [
  ["--view", "apparater", "--narrow", "--width", "390", "--eval", FIELD],
  ["--view", "rum", "--narrow", "--width", "390", "--eval", RUM],
  ["--view", "apparater", "--eval", FIT],
  ["--view", "apparater", "--narrow", "--width", "390", "--eval", BOARD],
  ["--view", "apparater", "--narrow", "--width", "390", "--dark", "--eval", PICK],
  ["--view", "apparater", "--width", "1280", "--lang", "en", "--eval", BOARD],
];
