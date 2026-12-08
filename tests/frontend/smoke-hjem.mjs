/* Smoke runs for Hjem and the room picker, and the room's Tryghed layer and its Ting, Find and Dag sheets (0.32.0,
   owner: Agent 4). Run alone: node tests/frontend/smoke.mjs --only hjem
   Calls to Home Assistant are checked in window.__panel.hass.__calls (the fake one records them). */
const H = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !(window.__panel && window.__panel.ctx && window.__panel.ctx.data && window.__panel.shadowRoot.querySelector('.view')); i++) await wait(100); const P = window.__panel; const root = P.shadowRoot; const calls = () => P.hass.__calls || []; const must = (c, m) => { if (!c) throw new Error(m); }; const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 100; i++) { const v = fn(); if (v) return v; await wait(100); } return fn(); };";
const ev = (body) => `(async () => { ${H} ${body} })()`;

const TAB = ev("await until(() => root.querySelector('[data-tab=rum]')); const tabs = [...root.querySelectorAll('[data-tab]')].map((b) => b.dataset.tab); must(tabs[1] === 'rum', 'the Rum tab is not after Hjem: ' + tabs.join(',')); root.querySelector('[data-tab=rum]').click(); await wait(500); must(P.ctx.view === 'rum', 'did not open Rum'); must(root.querySelector('.hr'), 'no room picker'); return 'tabs ' + tabs.join(',');");
const NO_TAB = ev("await until(() => root.querySelector('[data-tab]')); await wait(300); must(!root.querySelector('[data-tab=rum]'), 'a child has the Rum tab'); return 'no Rum tab for a child';");
/* The picker: full-bleed, "Her nu" (motion in the living room a minute ago), the chain, the tiles most likely first. */
const PICKER = ev(`
  const hr = await until(() => root.querySelector('.hr')); must(hr, 'no room picker');
  must(root.querySelector('#app, .hv-app').classList.contains('bleed'), 'the picker is not full-bleed');
  const hero = root.querySelector('.hr-hero[data-act=hr-open]'); must(hero && hero.dataset.id === 'stue', 'Her nu is not the living room: ' + (hero && hero.dataset.id));
  must(root.querySelector('.hr-src.on[data-k=motion]'), 'motion is not the source in use');
  const tiles = [...root.querySelectorAll('[data-hr-tile]')].map((t) => t.dataset.id); must(tiles.length >= 4, 'tiles: ' + tiles.join(','));
  must(!tiles.includes('stue'), 'the Her nu room is also a tile');
  must(tiles[0] === 'kokken', 'the kitchen (music, lights, motion 6 min ago) is not first: ' + tiles.join(','));
  must(root.querySelector('[data-hr-tile] .hr-eq'), 'no music on a tile');
  must(root.querySelector('.hr-help'), 'no ? for a parent without Bermuda');
  return 'picker ' + tiles.join(',');`);
/* Hold a tile: the quick actions; pin it (saved in my prefs), switch its lights, open it from there. */
const LONGPRESS = ev(`
  await until(() => root.querySelector('[data-hr-tile]'));
  const tile = root.querySelector('[data-hr-tile][data-id=oskar]') || root.querySelector('[data-hr-tile]'); const id = tile.dataset.id;
  const r = tile.getBoundingClientRect(); const o = { bubbles: true, composed: true, clientX: r.x + 20, clientY: r.y + 20, pointerId: 1, isPrimary: true, button: 0, pointerType: 'touch' };
  tile.dispatchEvent(new PointerEvent('pointerdown', o)); await wait(700); tile.dispatchEvent(new PointerEvent('pointerup', o)); tile.click(); await wait(200);
  must(P.ctx.view === 'rum' && !P.ctx.arg, 'the long-press opened the room');
  must(root.querySelector('.hr-q'), 'no quick actions after a long-press');
  root.querySelector('.hr-q [data-act=hr-pin]').click(); await wait(400);
  const pin = calls().find((c) => c.type === 'hverdagsro/prefs' && c.prefs && c.prefs.room_prefs && c.prefs.room_prefs[id] && c.prefs.room_prefs[id].pin === true); must(pin, 'the pin was not saved');
  must(root.querySelector('[data-hr-tile][data-id=' + id + '] .hr-pinb'), 'the tile is not marked pinned');
  must([...root.querySelectorAll('[data-hr-tile]')][0].dataset.id === id, 'the pinned room is not first');
  root.querySelector('.hr-q [data-act=hr-light]').click(); await wait(300);
  must(calls().some((c) => c.type === 'call_service' && c.domain === 'light'), 'the lights were not switched');
  root.querySelector('.hr-q [data-act=hr-open]').click(); await wait(500);
  must(P.ctx.view === 'rum' && P.ctx.arg === id, 'did not open ' + id + ': ' + P.ctx.view + ':' + P.ctx.arg);
  return 'quick actions ok for ' + id;`);
/* Open "Her nu": the room page, the picker's order kept for previous/next, the habit counted on this device. */
const OPEN = ev(`
  const hero = await until(() => root.querySelector('.hr-hero[data-act=hr-open]')); hero.click(); await wait(600);
  must(P.ctx.view === 'rum' && P.ctx.arg === 'stue', 'did not open the living room: ' + P.ctx.arg);
  const order = JSON.parse(sessionStorage.getItem('hverdagsro-room-order') || '[]'); must(order[0] === 'stue' && order.length >= 5, 'order not kept: ' + order);
  const habit = JSON.parse(localStorage.getItem('hverdagsro-room-habit') || '{}'); must(habit.rooms && habit.rooms.stue, 'the habit was not counted');
  const m = await import('/custom_components/hverdagsro/frontend/hv-hjemrum.js'); must(m.roomOrder(P.ctx)[0] === 'stue', 'roomOrder: ' + m.roomOrder(P.ctx));
  return 'opened stue, order ' + order.join(',');`);
/* This screen's room: Browser Mod's browser placed in the kitchen wins over motion. */
const BROWSER_MOD = ev(`
  localStorage.setItem('browser_mod-browser-id', 'kokken-tablet'); P.ctx.render(true); await wait(300);
  const hero = root.querySelector('.hr-hero[data-act=hr-open]'); must(hero && hero.dataset.id === 'kokken', 'Browser Mod did not win: ' + (hero && hero.dataset.id));
  must(root.querySelector('.hr-src.on[data-k=screen]'), 'the screen is not the source in use');
  const m = await import('/custom_components/hverdagsro/frontend/hv-hjemrum.js'); const h = m.hereNow(P.ctx); must(h.why === 'screen' && h.via === 'browser_mod', JSON.stringify({ why: h.why, via: h.via }));
  localStorage.removeItem('browser_mod-browser-id'); return 'browser mod: kitchen';`);
/* Hverdagsro's own choice for this screen, set in the "Sådan ved den det" sheet. */
const OWN_SCREEN = ev(`
  (await until(() => root.querySelector('.hr-src[data-k=screen]'))).click(); await wait(400);
  const sel = root.querySelector('.hr-sheet select[data-in=hr-screen]'); must(sel, 'no room choice for this screen');
  must(root.querySelector('.hr-sheet .hr-up'), 'no upgrade card for a parent without Bermuda');
  sel.value = 'sovevaerelse'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(400);
  root.querySelector('.hr-sheet [data-close]').click(); await wait(300);
  const hero = root.querySelector('.hr-hero[data-act=hr-open]'); must(hero && hero.dataset.id === 'sovevaerelse', 'the screen choice did not win: ' + (hero && hero.dataset.id));
  localStorage.removeItem('hverdagsro-screen-room'); return 'own screen choice ok';`);
/* A shared screen (an administrator without a member): the picker; a pin stays on this device. */
const TABLET = ev(`
  const hr = await until(() => root.querySelector('.hr')); must(hr, 'no picker on the shared screen'); must(!P.ctx.me, 'the screen has a member');
  const tile = root.querySelector('[data-hr-tile]'); const id = tile.dataset.id; tile.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true })); await wait(300);
  root.querySelector('.hr-q [data-act=hr-pin]').click(); await wait(300);
  must(JSON.parse(localStorage.getItem('hverdagsro-room-pins') || '{}')[id], 'the pin was not kept on the device');
  must(!calls().some((c) => c.type === 'hverdagsro/prefs'), 'a member-less screen saved prefs');
  return 'shared screen picker, pinned ' + id;`);
/* A household that hasn't drawn its house: the areas are the rooms (area:<id>), and opening one works. */
const AREAS = ev(`
  for (let i = 0; i < 30 && !P.ctx.data; i++) await wait(100);
  P.ctx.data.house = { ...P.ctx.data.house, rooms: [], items: [] }; P.ctx.render(true); await wait(500);
  const hero = root.querySelector('.hr-hero[data-act=hr-open]'); must(hero && hero.dataset.id === 'area:stue', 'Her nu is not the living room area: ' + (hero && hero.dataset.id));
  const ids = [...root.querySelectorAll('[data-hr-tile]')].map((t) => t.dataset.id); must(ids.length >= 6 && ids.every((x) => x.startsWith('area:')), 'tiles: ' + ids.join(','));
  root.querySelector('[data-hr-tile][data-id="area:bad"]').click(); await wait(600);
  must(P.ctx.view === 'rum' && P.ctx.arg === 'area:bad', 'did not open the area: ' + P.ctx.arg);
  return 'areas: ' + ids.length + ' rooms';`);
/* Hjem's compact "Her nu" card links to the room. */
const HOME_CARD = ev(`
  const c = await until(() => root.querySelector('.hr-card')); must(c, 'no Her nu card on Hjem'); must(c.dataset.id === 'stue', 'the card is not the living room');
  c.click(); await wait(600); must(P.ctx.view === 'rum' && P.ctx.arg === 'stue', 'the card did not open the room'); return 'Her nu card ok';`);
/* The Tryghed layer: the door first (most recent after motion), a row opens today, Ret pins and hides, Tjek nu. */
const TRYG = ev(`
  (await until(() => root.querySelector('[data-act=r5-layer][data-k=tryg]'))).click(); await wait(400);
  const v = await until(() => root.querySelector('.v5t')); must(v, 'no Tryghed layer');
  const rows = [...root.querySelectorAll('.v5t-rb')].map((b) => b.dataset.id); must(rows.length >= 3, 'rows: ' + rows.join(','));
  must(root.querySelector('.v5t-bat'), 'the door sensor battery (12 %) is not shown');
  root.querySelector('.v5t-rb[data-id="binary_sensor.terrassedor"]').click(); await wait(500);
  must(await until(() => root.querySelector('.v5t-det .v5t-span')), 'no opening of the door today');
  root.querySelector('[data-act=v5t-check]').click(); await wait(300);
  must(calls().some((c) => c.type === 'call_service' && c.domain === 'homeassistant' && c.service === 'update_entity'), 'Tjek nu did not read the sensors');
  await wait(2000); must(/tjekket|checked/i.test(root.querySelector('.v5t-s2').textContent), 'no checked line');
  root.querySelector('[data-act=v5t-edit]').click(); await wait(300);
  root.querySelector('[data-act=v5t-pin][data-id="binary_sensor.rog_gang"]')?.click(); await wait(400);
  must(calls().some((c) => c.type === 'hverdagsro/prefs' && JSON.stringify(c.prefs).includes('rog_gang')), 'the pin was not saved');
  must(root.querySelector('.v5t-rb').dataset.id === 'binary_sensor.rog_gang', 'the pinned sensor is not first');
  root.querySelector('[data-act=v5t-hide][data-id="binary_sensor.bevaegelse_stue"]').click(); await wait(400);
  must(root.querySelector('[data-act=v5t-show][data-id="binary_sensor.bevaegelse_stue"]'), 'the hidden sensor is not listed under Skjult');
  root.querySelector('[data-act=v5t-show]').click(); await wait(400);
  must(!root.querySelector('[data-act=v5t-show]'), 'Vis igen did not bring it back');
  return 'tryg ok: ' + rows.length + ' sensors';`);
/* Ting: the low battery with its curve and Hverdagsro's projection; Udsæt puts it off a week (saved in my prefs). */
const TING = ev(`
  (await until(() => root.querySelector('.r5-ting'))).click(); await wait(400);
  const sh = await until(() => root.querySelector('.rtg-sheet .rtg')); must(sh, 'Ting did not open');
  must(await until(() => root.querySelector('.rtg-due .rtg-curve')), 'no battery curve');
  must(root.querySelector('.rtg-num b'), 'no projection');
  must(await until(() => root.querySelector('.rtg-year .rtg-mk')), 'no marks in Året rundt');
  root.querySelector('[data-act=rtg-snooze]').click(); await wait(900);
  must(calls().some((c) => c.type === 'hverdagsro/prefs' && JSON.stringify(c.prefs).includes('"care"')), 'Udsæt was not saved');
  must(await until(() => !root.querySelector('.rtg-due')), 'the item did not leave');
  root.querySelector('[data-act=rtg-fine]').click(); await wait(300);
  must(root.querySelector('[data-act=rtg-unsnooze]'), 'no Fortryd for the put-off item');
  return 'ting ok';`);
/* Find i rummet: every entity incl. diagnostics, the search narrows, a switch switches, tap opens more-info. */
const REST = ev(`
  (await until(() => root.querySelector('[data-act=r5-open][data-k=rest]'))).click(); await wait(400);
  must(await until(() => root.querySelector('.rr-sheet .rr')), 'Find did not open');
  must(/diagnostik|diagnostic/i.test(root.querySelector('.rr-sub').textContent), 'no count line with diagnostics');
  const q = root.querySelector('.rr input[type=search]'); q.focus(); q.value = 'natlyd'; q.dispatchEvent(new Event('input', { bubbles: true })); await wait(900);
  const rows = root.querySelectorAll('.rr-row'); must(rows.length === 1, 'search found ' + rows.length);
  must(root.querySelector('.rr input[type=search]') === root.shadowRoot?.activeElement || root.activeElement === root.querySelector('.rr input[type=search]'), 'the search lost focus');
  root.querySelector('.rr-row [data-act=rr-toggle]').click(); await wait(300);
  must(calls().some((c) => c.type === 'call_service' && c.service === 'turn_on' && JSON.stringify(c.service_data || c.data || c).includes('night_sound')), 'the switch was not switched');
  let more = null; P.addEventListener('hass-more-info', (e) => (more = e.detail.entityId), { once: true }); root.querySelector('.rr-row [data-act=rr-more]').click(); must(more === 'switch.stue_night_sound', 'more-info: ' + more);
  root.querySelector('[data-act=rr-clear]').click(); await wait(300); root.querySelector('[data-act=rr-chip][data-k=diag]').click(); await wait(900);
  must(root.querySelectorAll('.rr-row').length >= 2, 'no diagnostics');
  return 'rest ok';`);
/* Dagen i rummet: the dial with today's light and door, step back through the day and come back to now. */
const DAG = ev(`
  (await until(() => root.querySelector('[data-act=r5-layer][data-k=tryg]'))).click(); await wait(300);
  root.querySelector('.v5t [data-act=r5-open][data-k=dag]').click(); await wait(400);
  must(await until(() => root.querySelector('.rd-sheet .rd-arc')), 'no rings on the dial');
  must(root.querySelector('.rd-badge.rd-live'), 'not live at first');
  root.querySelector('[data-act=rd-step][data-dir="-1"]').click(); await wait(900);
  must(!root.querySelector('.rd-badge.rd-live'), 'stepping back did not rewind');
  const cap = root.querySelector('.rd-cap b').textContent; must(/·/.test(cap), 'no moment shown: ' + cap);
  const ring = root.querySelector('.rd-ring'); const r = ring.getBoundingClientRect(); const o = (x, y) => ({ bubbles: true, composed: true, clientX: x, clientY: y, pointerId: 3, isPrimary: true, button: 0, pointerType: 'mouse' });
  ring.dispatchEvent(new PointerEvent('pointerdown', o(r.x + r.width / 2 + 60, r.y + r.height / 2 - 20))); await wait(200); ring.dispatchEvent(new PointerEvent('pointerup', o(r.x + r.width / 2 + 60, r.y + r.height / 2 - 20))); await wait(900);
  const hour = parseFloat(root.querySelector('.rd-ring').getAttribute('aria-valuenow')); must(hour > 3 && hour < 8, 'dragging to the morning gave ' + hour);
  root.querySelector('.rd-sky').click(); await wait(900); must(root.querySelector('.rd-badge.rd-live'), 'did not come back to now');
  return 'dag ok: ' + cap;`);

export const runs = [
  ["--view", "hjem", "--eval", TAB],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", TAB],
  // children don't get the picker (no tab, and the rum view without a room sends them home)
  ["--user", "ida", "--view", "dag", "--eval", NO_TAB],
  ["--user", "ida", "--view", "rum"],
  ["--user", "anna", "--as", "ida", "--view", "rum", "--eval", NO_TAB],
  // the picker at 390 and 1280, dark, English
  ["--view", "rum", "--narrow", "--width", "390", "--eval", PICKER],
  ["--view", "rum", "--width", "1280", "--eval", PICKER],
  ["--view", "rum", "--narrow", "--width", "390", "--dark", "--lang", "en", "--eval", PICKER],
  ["--view", "rum", "--width", "1280", "--dark", "--lang", "en", "--eval", PICKER],
  ["--view", "rum", "--narrow", "--width", "390", "--eval", LONGPRESS],
  ["--view", "rum", "--width", "1280", "--eval", LONGPRESS],
  ["--view", "rum", "--narrow", "--width", "390", "--eval", OPEN],
  ["--view", "rum", "--width", "1280", "--eval", BROWSER_MOD],
  ["--view", "rum", "--narrow", "--width", "390", "--eval", OWN_SCREEN],
  ["--user", "admin", "--view", "rum", "--narrow", "--width", "390", "--eval", TABLET],
  ["--view", "rum", "--narrow", "--width", "390", "--wait", "1200", "--eval", AREAS],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", HOME_CARD],
  // the room's Tryghed layer and its sheets
  ["--view", "rum:stue", "--narrow", "--width", "390", "--eval", TRYG],
  ["--view", "rum:stue", "--width", "1280", "--dark", "--lang", "en", "--eval", TRYG],
  ["--view", "rum:stue", "--narrow", "--width", "390", "--eval", TING],
  ["--view", "rum:bad", "--width", "1280", "--dark", "--eval", TING],
  ["--view", "rum:stue", "--narrow", "--width", "390", "--eval", REST],
  ["--view", "rum:stue", "--width", "1280", "--lang", "en", "--eval", REST],
  ["--view", "rum:stue", "--narrow", "--width", "390", "--eval", DAG],
  ["--view", "rum:stue", "--width", "1280", "--dark", "--lang", "en", "--eval", DAG],
];
