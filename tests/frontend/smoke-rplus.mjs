/* 0.66.0/0.67.0 smoke runs: a Roomba+ robot (roomba_plus) on the house's own map. The demo robot is made a Roomba+ robot here:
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
    'button.robot_locate': S('button.robot_locate', 'unknown'),
    'sensor.robot_battery': S('sensor.robot_battery', '64', { unit_of_measurement: '%' }),
    'binary_sensor.robot_bin_full': S('binary_sensor.robot_bin_full', 'on'),
    'sensor.robot_next_clean': S('sensor.robot_next_clean', new Date(Date.now() + 86400e3).toISOString()),
    'sensor.robot_area_cleaned_today': S('sensor.robot_area_cleaned_today', '9.7'),
    'sensor.robot_clean_streak': S('sensor.robot_clean_streak', '3'),
    'sensor.robot_last_mission_summary': S('sensor.robot_last_mission_summary', 'completed', { result: 'completed', duration_min: 25, cleaned_rooms: ['Soveværelse'], started_at: new Date(Date.now() - 7200e3).toISOString() }),
    'sensor.robot_filter_remaining_hours': S('sensor.robot_filter_remaining_hours', '0', { threshold_hours: 60, level: 'due' }),
    'sensor.robot_brush_remaining_hours': S('sensor.robot_brush_remaining_hours', '244', { threshold_hours: 312, level: 'ok' }),
    'switch.robot_edge_clean': S('switch.robot_edge_clean', 'on', { friendly_name: 'Robot Setting – Edge cleaning' }),
    'switch.robot_child_lock': S('switch.robot_child_lock', 'off', { friendly_name: 'Robot Setting – Child lock' }),
    'switch.robot_schedule_hold': S('switch.robot_schedule_hold', 'off', { friendly_name: 'Robot Setting – Schedule hold' }),
    'select.robot_cleaning_passes': S('select.robot_cleaning_passes', 'one_pass', { options: ['auto', 'one_pass', 'two_passes'], friendly_name: 'Robot Setting – Cleaning passes' }),
  };
  const ents = {};
  for (const id of [ent, ...Object.keys(add)]) ents[id] = { ...(P.hass.entities[id] || { entity_id: id }), device_id: dev, platform: 'roomba_plus', ...(/^(switch|select)\./.test(id) ? { entity_category: 'config' } : {}) };
  window.__q = {};
  const ws = P.hass.callWS.bind(P.hass), cs = P.hass.callService.bind(P.hass);
  window.__rp = [];
  P.hass = { ...P.hass, states: { ...P.hass.states, ...add, [ent]: { ...P.hass.states[ent], state: 'cleaning' } }, entities: { ...P.hass.entities, ...ents },
    callWS: async (m) => {
      if (m.type === 'call_service' && m.domain === 'roomba_plus' && m.service === 'get_rooms') return { response: { rooms: info } };
      if (m.type === 'hverdagsro/roomba/queue') { if (m.rooms) window.__q[m.entity_id] = m.rooms; return { queue: window.__q }; }
      return ws(m);
    },
    callService: async (d, s, data, target) => { window.__rp.push({ d, s, data, target }); return /^(roomba_plus|button|switch|select)$/.test(d) ? {} : cs(d, s, data, target); } };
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

// The board (0.67.0): the robot in its state at the top, the control centre, the route, the map with the robot driving
// in its room; Næste rum; a room tapped on the map while it runs waits for after the trip.
const TAP = `const tap = async (id) => { const sv = root.querySelector('.rp-plan svg.sec-plan'); sv.scrollIntoView({ block: 'center' }); await wait(150); const H2 = (await import('${FE}/hv-house.js')).houseModel(ctx); const r = H2.rooms.find((x) => x.id === id); const xs = r.pts.map((p) => p[0]), ys = r.pts.map((p) => p[1]); const pt = sv.createSVGPoint(); pt.x = (Math.min(...xs) + Math.max(...xs)) / 2; pt.y = (Math.min(...ys) + Math.max(...ys)) / 2; const q = pt.matrixTransform(sv.getScreenCTM()); const el = root.elementFromPoint(q.x, q.y) || sv; el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: q.x, clientY: q.y })); await wait(400); };`;
const BOARD = `(async () => { ${SETUP} ${TAP}
  await until(() => RP.roomsOf(ctx, RP.plusOf(ctx, ent)).some((r) => r.est));
  ctx.go('apparater'); await wait(500);
  root.querySelector('[data-act="ap-open"][data-id="robot"]').click();
  must(await until(() => root.querySelector('.rp-stage.s-clean .rph-bot')), 'the robot is not cleaning at the top');
  must(root.querySelector('.rp-stage.binfull'), 'the full bin is not shown');
  must(/64/.test(root.querySelector('.rp-hcs')?.textContent || ""), 'no battery');
  const plan = await until(() => root.querySelector('.rp-plan svg.sec-plan')); must(plan, 'no house plan on the board');
  must(root.querySelector('.rp-room.rp-now'), 'the room being cleaned is not lit');
  must(root.querySelector('.rp-room.rp-done') && root.querySelector('.rp-room.rp-due'), 'done or due rooms missing');
  must(root.querySelector('.rp-bot'), 'no robot on the plan');
  must(!plan.querySelector('[data-go]'), 'rooms on the robot map open the room');
  must(/Stue/.test(root.querySelector('.rp-chip.now')?.textContent || ""), 'no chip over the room');
  must(/\\d[.:]\\d\\d/.test(root.querySelector('.rp-cc small')?.textContent || ""), 'no end time');
  must(root.querySelector('.rp-rt.done') && root.querySelector('.rp-rt.now') && root.querySelector('.rp-rt.next'), 'no route');
  for (const b of root.querySelectorAll('.rp-rb, .rp-tabs button, .rp-seg button, .rp-q-help')) if (b.getBoundingClientRect().height && b.getBoundingClientRect().height < 43.5) throw new Error('a small target: ' + (b.getAttribute('aria-label') || b.textContent.trim()));
  const bot = root.querySelector('.rp-bot').getBoundingClientRect(), room = root.querySelector('.rp-room.rp-now').getBoundingClientRect();
  must(bot.left + bot.width / 2 > room.left - 2 && bot.left + bot.width / 2 < room.right + 2 && bot.top + bot.height / 2 > room.top - 2 && bot.top + bot.height / 2 < room.bottom + 2, 'the robot is not in its room');
  root.querySelector('.rp-rb[data-s="press"]').click(); await wait(300);
  must(window.__rp.some((c) => c.d === 'button' && c.s === 'press'), 'Næste rum did not press: ' + JSON.stringify(window.__rp));
  await tap('kokken');
  must(root.querySelector('.rp-bar2.after'), 'no bar for after the trip');
  must(root.querySelector('.apb'), 'a tap on the map left the board');
  root.querySelector('[data-act="rp-queue"]').click(); await wait(500);
  must((window.__q[ent] || []).join() === 'Køkken', 'not queued: ' + JSON.stringify(window.__q));
  must(/Køkken/.test((await until(() => root.querySelector('.rp-q')))?.textContent || ""), 'the queue is not shown');
  return 'the board: robot, control centre, route, map, queue'; })()`;

// Docked: tap two rooms on the map (numbered), Start cleans both in that order; "Inden kl." plans it; the settings,
// care and numbers tabs.
const PICK = `(async () => { ${SETUP} ${TAP}
  P.hass = { ...P.hass, states: { ...P.hass.states, [ent]: { ...P.hass.states[ent], state: 'docked' }, 'sensor.robot_current_room': { ...P.hass.states['sensor.robot_current_room'], state: 'unknown' } } };
  await until(() => RP.roomsOf(ctx, RP.plusOf(ctx, ent)).some((r) => r.est));
  ctx.go('apparater'); await wait(500);
  root.querySelector('[data-act="ap-open"][data-id="robot"]').click(); await until(() => root.querySelector('.rp-plan'));
  must(root.querySelector('.rp-stage.s-charge .rph-ring'), 'not charging at the top');
  must(root.querySelector('.rp-sug .rp-go'), 'no "rooms that need it"');
  await tap('kokken'); await tap('stue');
  must(root.querySelectorAll('.rp-room.rp-sel').length === 2, 'two rooms not picked: ' + root.querySelectorAll('.rp-room.rp-sel').length);
  must([...root.querySelectorAll('.rp-chip.num')].map((x) => x.textContent).join() === '1,2', 'no numbers on the rooms');
  must(/1\\s*Køkken\\s*2\\s*Stue/.test(root.querySelector('.rp-bar2 .rp-b2h b').textContent), 'the order: ' + root.querySelector('.rp-bar2').textContent);
  root.querySelector('[data-act="rp-pick-go"]').click(); await wait(400);
  const c = window.__rp.find((x) => x.s === 'clean_room'); must(c && c.data.room_name.join() === 'Køkken,Stue', 'clean_room: ' + JSON.stringify(c));
  await tap('bad');
  const by = root.querySelector('input[data-in="rp-by"]'); by.value = '17:30'; by.dispatchEvent(new Event('input', { bubbles: true })); await wait(200);
  must(/17.30/.test(root.querySelector('.rp-gobig').textContent), 'the button does not say the time');
  root.querySelector('[data-act="rp-pick-go"]').click(); await wait(400);
  const pc = window.__rp.find((x) => x.s === 'plan_clean'); must(pc && pc.data.end_by === '17:30:00' && pc.data.room_name.join() === 'Badeværelse', 'plan_clean: ' + JSON.stringify(pc));
  root.querySelector('[data-act="rp-tab"][data-id="ind"]').click(); await wait(400);
  const tiles = root.querySelectorAll('.rp-tile'); must(tiles.length === 3, 'settings tiles: ' + tiles.length);
  const edge = [...tiles].find((x) => x.dataset.e === 'switch.robot_edge_clean'); must(edge && edge.getAttribute('aria-checked') === 'true', 'edge clean not on');
  edge.click(); await wait(300);
  must(window.__rp.some((x) => x.d === 'switch' && x.s === 'turn_off' && x.data.entity_id === 'switch.robot_edge_clean'), 'switch: ' + JSON.stringify(window.__rp.slice(-2)));
  [...root.querySelectorAll('.rp-seg.big button')].find((x) => /2/.test(x.textContent)).click(); await wait(300);
  must(window.__rp.some((x) => x.d === 'select' && x.data.option === 'two_passes'), 'passes: ' + JSON.stringify(window.__rp.slice(-2)));
  for (const b of root.querySelectorAll('.rp-tile, .rp-seg.big button')) if (b.getBoundingClientRect().height < 43.5) throw new Error('a small target: ' + b.textContent.trim());
  root.querySelector('[data-act="rp-tab"][data-id="pleje"]').click(); await wait(400);
  must(/beholderen/i.test(root.querySelector('.rp-care').textContent) && root.querySelectorAll('.rp-part').length === 2, 'care: ' + root.querySelector('.rp-tp').textContent);
  root.querySelector('[data-act="rp-tab"][data-id="tal"]').click(); await wait(400);
  must(root.querySelectorAll('.rp-stat').length >= 2 && root.querySelector('.rp-last'), 'numbers: ' + root.querySelector('.rp-tp').textContent);
  root.querySelector('[data-act="rp-tab"][data-id="kort"]').click(); await wait(200);
  return 'picked, planned, settings, care, numbers'; })()`;

// Hjem: the robot is stuck → a note with Find den.
const HOME = `(async () => { ${SETUP}
  P.hass = { ...P.hass, states: { ...P.hass.states, [ent]: { ...P.hass.states[ent], state: 'error' } } };
  ctx.go('hjem'); await wait(700);
  const n = await until(() => root.querySelector('[data-home="robo"] .rp-note.err')); must(n, 'no note on Hjem');
  must(/Stue/.test(n.textContent), 'not where it is stuck: ' + n.textContent);
  n.querySelector('[data-s="press"]').click(); await wait(300);
  must(window.__rp.some((x) => x.d === 'button' && x.data.entity_id === 'button.robot_locate'), 'Find den did not press');
  return 'Hjem: the robot is stuck'; })()`;

// Rum's Kort: the house map over the list, with the robot in its room; a room on it opens the room.
const RUM = `(async () => { ${SETUP}
  await until(() => RP.roomsOf(ctx, RP.plusOf(ctx, ent)).some((r) => r.est));
  try { localStorage.removeItem('hv-rum-kort'); } catch (e) {}
  ctx.go('rum'); await wait(600);
  const b = await until(() => root.querySelector('[data-act="hj-map"]')); must(b, 'no map button'); b.click();
  const map = await until(() => root.querySelector('.hj-map svg.sec-plan')); must(map, 'no map');
  must(root.querySelector('.hj-map .rp-bot'), 'no robot on the map');
  must(root.querySelector('.hj-map .rp-room.rp-now'), 'the room being cleaned is not lit');
  const room = root.querySelector('.hj-map .sec-room[data-act="rk-more"][data-id="kokken"]'); must(room, 'rooms do not open their popup');
  room.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })); await wait(600);
  const here = await until(() => root.querySelector('.rk-sh .rp-here[data-n="Køkken"]')); must(here, 'no robot button in the room popup');
  here.click(); await wait(500);
  must((window.__q[ent] || []).join() === 'Køkken', 'the room was not queued: ' + JSON.stringify(window.__q));
  return 'Rum: the map with the robot, a room opens its popup'; })()`;

// The + field: "støvsug køkken og stue" starts the robot on the two rooms, in that order.
const FIELD = `(async () => { ${SETUP}
  await until(() => RP.roomsOf(ctx, RP.plusOf(ctx, ent)).some((r) => r.est));
  root.querySelector('.fab-btn').click(); const i = await until(() => root.querySelector('#qs-q')); must(i, 'no + field');
  i.value = 'støvsug køkkenet og stuen'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(400);
  const row = [...root.querySelectorAll('.qs-r')].find((r) => /Støvsug Køkken og Stue/.test(r.textContent)); must(row, 'no row: ' + [...root.querySelectorAll('.qs-r')].map((r) => r.textContent.trim()).join(' | '));
  row.querySelector('.qs-rb').click(); await wait(400);
  const c = window.__rp.find((x) => x.s === 'clean_room'); must(c && c.data.room_name.join() === 'Køkken,Stue', 'clean_room: ' + JSON.stringify(window.__rp));
  return 'the + field cleaned two rooms'; })()`;

// 0.74.0: a robot that tells where it is (Roomba+'s device tracker in the rooms map's millimetres): one robot, where it
// really is, the trail of the trip (from the history when opened mid-trip), moved without drawing the map again;
// on Sikkerhed only once (Husbyggeren's robot drives there, the plan's own is not drawn); in the room's picture.
const LIVE = `(async () => { ${SETUP}
  const st0 = Object.values(P.hass.states['image.robot_rooms_map'].attributes.rooms).find((r) => r.room_id === 'stue'); const cx = st0.x, cy = st0.y;
  const hist = [[cx - 300, cy - 200], [cx - 100, cy - 200], [cx + 100, cy - 100]];
  const T = (x, y, at) => ({ entity_id: 'device_tracker.robot', state: 'Stue', attributes: { x_mm: x, y_mm: y, frame: 'cloud_map' }, last_updated: at, last_changed: at });
  const ws2 = P.hass.callWS;
  window.__hist = 0;
  P.hass = { ...P.hass, callWS: async (m) => { if (m.type === 'history/history_during_period') { window.__hist++; return { [m.entity_ids[0]]: hist.map(([x, y]) => ({ s: 'Stue', a: { x_mm: x, y_mm: y, frame: 'cloud_map' }, lu: Date.now() / 1000 })) }; } return ws2(m); },
    states: { ...P.hass.states, 'device_tracker.robot': T(cx, cy, new Date().toISOString()), [ent]: { ...P.hass.states[ent], attributes: { ...P.hass.states[ent].attributes, mission_id: 'M1' } } },
    entities: { ...P.hass.entities, 'device_tracker.robot': { entity_id: 'device_tracker.robot', device_id: dev, platform: 'roomba_plus' } } };
  await until(() => RP.roomsOf(ctx, RP.plusOf(ctx, ent)).some((r) => r.est));
  must(RP.plusOf(ctx, ent).ents.pos === 'device_tracker.robot', 'no tracker');
  must(!RP.plusIds(ctx, ent).includes('device_tracker.robot'), 'the board would be drawn again every second');
  ctx.go('apparater'); await wait(500);
  root.querySelector('[data-act="ap-open"][data-id="robot"]').click();
  const hb = await until(() => root.querySelector('.rph-bot'));
  const kids = [...hb.children].map((c) => c.getAttribute('class') || '');
  must(kids.findIndex((c) => /rph-brush/.test(c)) >= 0 && kids.findIndex((c) => /rph-brush/.test(c)) < kids.findIndex((c) => /rph-shell/.test(c)), 'the brush is over the robot: ' + kids.join(','));
  const plan = await until(() => root.querySelector('.rp-plan svg.sec-plan')); must(plan, 'no map');
  const bot = await until(() => root.querySelector('.rp-plan .rp-live .rp-lbot')); must(bot, 'no live robot on the board');
  must(!root.querySelector('.rp-plan .rp-lanes, .rp-plan .rp-mbot, .rp-plan .rp-bot'), 'the made-up robot is still drawn');
  must(root.querySelectorAll('.rp-plan .rp-lbot').length === 1, 'two robots on the board');
  await wait(1300);
  const room = root.querySelector('.rp-room.rp-now').getBoundingClientRect(), b = bot.querySelector('.rb-v').getBoundingClientRect();
  must(b.left + b.width / 2 > room.left && b.left + b.width / 2 < room.right && b.top + b.height / 2 > room.top && b.top + b.height / 2 < room.bottom, 'the robot is not in Stue');
  const d = await until(() => (root.querySelector('.rp-plan .rp-ltrail')?.getAttribute('d') || '').split('L').length >= 3 && root.querySelector('.rp-plan .rp-ltrail').getAttribute('d'));
  must(d && window.__hist === 1, 'no trail from the history: ' + root.querySelector('.rp-plan .rp-ltrail')?.getAttribute('d') + ' / ' + window.__hist);
  const t0 = bot.style.transform;
  P.hass = { ...P.hass, states: { ...P.hass.states, 'device_tracker.robot': T(cx + 400, cy + 300, new Date(Date.now() + 1000).toISOString()) } };
  await until(() => bot.isConnected && bot.style.transform !== t0, 30);
  must(bot.isConnected && bot.style.transform !== t0, 'the robot did not move: ' + t0);
  must(root.querySelector('.rp-plan svg.sec-plan') === plan, 'the map was drawn again');
  must((root.querySelector('.rp-plan .rp-ltrail').getAttribute('d') || '').split('L').length > d.split('L').length, 'the trail did not grow');
  // 0.74.1: no 3D on the board's map; new numbers patch the board, the map stays the very same drawing
  must(!root.querySelector('.rp-map [data-act="rp-view"]'), 'the board can still show the 3D house');
  P.hass = { ...P.hass, states: { ...P.hass.states, 'sensor.robot_mission_progress': { ...P.hass.states['sensor.robot_mission_progress'], state: '41', last_updated: new Date(Date.now() + 2000).toISOString() } } };
  await until(() => /41/.test(root.querySelector('.rp-chip.now')?.textContent || ''), 40);
  must(/41/.test(root.querySelector('.rp-chip.now')?.textContent || ''), 'the board did not show the new numbers');
  must(root.querySelector('.rp-plan svg.sec-plan') === plan && bot.isConnected, 'the map was drawn again for new numbers');
  root.querySelector('.apb-x[data-close]')?.click(); await wait(500);
  // Sikkerhed with Apparater: one robot (Husbyggeren's, also when its item still names an older entity), driving
  const item = ctx.data.house.items.find((x) => x.type === 'vacuum'); item.ent = 'vacuum.gammel_robot';
  ctx.go('sikkerhed'); await wait(800);
  const lay = await until(() => root.querySelector('[data-act="sec-layer"][data-id="apparater"]'));
  if (lay && lay.getAttribute('aria-pressed') !== 'true') { lay.click(); await wait(600); }
  const sb = await until(() => root.querySelector('.sx-plan .rp-live .rp-lbot'), 30); must(sb, 'no live robot on Sikkerhed');
  must(root.querySelectorAll('.sx-plan .rp-lbot').length === 1, 'robots on Sikkerhed: ' + root.querySelectorAll('.sx-plan .rp-lbot').length);
  must(!root.querySelector('.sx-plan .rb-vacuum, .sx-plan .rp-bot'), 'a made-up robot on Sikkerhed too');
  must(sb.closest('.rp-live').dataset.src === 'item', "not Husbyggeren's robot");
  // the room's picture: the robot on Stue's floor
  ctx.go('rum:stue'); await wait(1200);
  const ib = await until(() => root.querySelector('.r5-room svg .rp-live .rp-lbot'), 30); must(ib, 'no robot in the room picture');
  // another layer and back: still the robot and its trail, and nothing else moved by it
  for (const k of ['lyd', 'app']) { root.querySelector('.r5-ly[data-k=' + k + ']')?.click(); await wait(1600); }
  const lg = await until(() => { const g = root.querySelector('.r5-room svg .rp-live'); return g && g.children.length === 2 && g.querySelector(':scope > .rp-ltrail') && g.querySelector(':scope > .rp-lbot') && g; }, 30);
  must(lg, 'the robot in the room is broken after another layer: ' + root.querySelector('.r5-room svg .rp-live')?.innerHTML.slice(0, 200));
  const stray = [...root.querySelectorAll('.r5-room svg [style*="translate"]')].filter((x) => !x.closest('.rp-live'));
  must(!stray.length, 'something else is moved by the robot: ' + stray.map((x) => x.outerHTML.slice(0, 80)).join(' | '));
  return 'live: one robot where it is, trail ' + d.split('L').length + ' → more points, Sikkerhed once, in the room'; })()`;

export const runs = [
  ["--view", "apparater", "--narrow", "--width", "390", "--eval", FIELD],
  ["--view", "rum", "--narrow", "--width", "390", "--eval", RUM],
  ["--view", "apparater", "--eval", FIT],
  ["--view", "apparater", "--narrow", "--width", "390", "--eval", BOARD],
  ["--view", "apparater", "--narrow", "--width", "390", "--dark", "--eval", PICK],
  ["--view", "apparater", "--width", "1280", "--lang", "en", "--eval", BOARD],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", HOME],
  ["--view", "apparater", "--narrow", "--width", "390", "--eval", LIVE],
];
