/* Smoke runs for Hjem and the room picker (0.33.0 Hurtighjul: the list and the wheel on the Rum tab), and the room's
   Tryghed layer and its Ting, Find and Dag sheets (0.32.0). Run alone: node tests/frontend/smoke.mjs --only hjem
   Calls to Home Assistant are checked in window.__panel.hass.__calls (the fake one records them). */
const H = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !(window.__panel && window.__panel.ctx && window.__panel.ctx.data && window.__panel.shadowRoot.querySelector('.view')); i++) await wait(100); const P = window.__panel; const root = P.shadowRoot; const calls = () => P.hass.__calls || []; const must = (c, m) => { if (!c) throw new Error(m); }; const until = async (fn, ms = 3000) => { for (let i = 0; i < ms / 100; i++) { const v = fn(); if (v) return v; await wait(100); } return fn(); };";
const ev = (body) => `(async () => { ${H} ${body} })()`;

/* Pointer helpers for the hold on the Rum tab: down on the tab, then move/up on the window (as a finger would). */
const HOLD = "const tabEl = () => root.querySelector('#tabs [data-tab=rum]'); const po = (x, y) => ({ bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y, pointerId: 9, isPrimary: true, button: 0, pointerType: 'touch' }); const centre = (el) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }; const down = () => { const [x, y] = centre(tabEl().querySelector('.hj-tabic') || tabEl()); tabEl().dispatchEvent(new PointerEvent('pointerdown', po(x, y))); return [x, y]; }; const move = (x, y) => window.dispatchEvent(new PointerEvent('pointermove', po(x, y))); const up = (x, y) => window.dispatchEvent(new PointerEvent('pointerup', po(x, y))); const bub = (id) => root.querySelector('.hj-b[data-id=\"' + id + '\"]');";
const evh = (body) => ev(HOLD + body);

const TAB = ev("await until(() => root.querySelector('[data-tab=rum]')); const tabs = [...root.querySelectorAll('[data-tab]')].map((b) => b.dataset.tab); must(tabs[1] === 'rum', 'the Rum tab is not after Hjem: ' + tabs.join(',')); const t = root.querySelector('[data-tab=rum]'); must(t.dataset.hold === '1' && /hold/i.test(t.getAttribute('aria-label')), 'the Rum tab does not tell about the hold'); must(t.querySelector('.hj-dots'), 'no wheel dots on the Rum tab'); t.click(); await wait(500); must(P.ctx.view === 'rum', 'did not open Rum'); must(root.querySelector('.hj'), 'no room list'); return 'tabs ' + tabs.join(',');");
const NO_TAB = ev("await until(() => root.querySelector('[data-tab]')); await wait(300); must(!root.querySelector('[data-tab=rum]'), 'a child has the Rum tab'); must(!root.querySelector('[data-hold]'), 'a child has a hold tab'); return 'no Rum tab for a child';");
/* The list: full-bleed, "Her nu" (motion in the living room now), then Nu i brug / Stille / Slukket, a strip per room. */
const PICKER = ev(`
  const hj = await until(() => root.querySelector('.hj')); must(hj, 'no room list');
  must(root.querySelector('#app, .hv-app').classList.contains('bleed'), 'the list is not full-bleed');
  const here = root.querySelector('[data-hj-here]'); must(here && here.dataset.hjHere === 'stue', 'Her nu is not the living room: ' + (here && here.dataset.hjHere));
  must(here.querySelector('.hj-why .hj-q'), 'no ? behind Her nu');
  const ids = (k) => [...root.querySelectorAll('[data-hj-sec=' + k + '] [data-hj-room]')].map((r) => r.dataset.hjRoom);
  const nu = ids('nu'), st = ids('st'), av = ids('av');
  must(nu[0] === 'kokken' && nu.includes('ida'), 'Nu i brug: ' + nu); must(st.includes('bad'), 'Stille: ' + st); must(av.includes('oskar') && av.includes('sovevaerelse'), 'Slukket: ' + av);
  must(!nu.concat(st, av).includes('stue'), 'the Her nu room is also in a section');
  must(root.querySelectorAll('[data-hj-sec=av] .hj-tile').length === av.length, 'Slukket is not tiles');
  const k = root.querySelector('[data-hj-sec=nu] [data-hj-room=kokken]');
  must(k.querySelectorAll('.hj-seg').length >= 1 && k.querySelector('.hj-seg.on'), 'no light strip in the kitchen');
  must(k.classList.contains('lit') && /\\d/.test(k.style.getPropertyValue('--c')), 'the kitchen row is not tinted by its lamps');
  must(k.querySelector('.hj-st.mus'), 'no music in the kitchen'); must(k.querySelector('.hj-st.mot'), 'no motion in the kitchen');
  must(root.querySelector('[data-hj-room=bad] .hj-st.door'), 'no open door in the bathroom');
  must(root.querySelector('[data-hj-room=oskar] .hj-seg.off'), 'an off lamp is not flat');
  must(root.querySelector('.hj-help'), 'no ? for the wheel');
  // the area's own icon in Home Assistant, when the frontend can draw it (ha-icon)
  if (!customElements.get('ha-icon')) customElements.define('ha-icon', class extends HTMLElement {});
  P.ctx.render(true); await wait(300);
  must(root.querySelector('[data-hj-here] .hj-ic ha-icon[icon="mdi:sofa"]'), 'the area icon is not used');
  must(root.querySelector('[data-hj-room=kokken] .hj-ic svg'), 'a room without an area icon has no type icon');
  return 'list ' + [nu, st, av].map((x) => x.join(',')).join(' | ');`);
/* One tap for a room's light: off (the lamps that were on), and on again (the same ones). */
const LIGHT = ev(`
  const b = await until(() => root.querySelector('[data-hj-room=kokken] .hj-bulb')); must(b.getAttribute('aria-pressed') === 'true', 'the kitchen light is not on');
  b.click(); await wait(300);
  const off = calls().find((c) => c.type === 'call_service' && c.domain === 'light' && c.service === 'turn_off'); must(off, 'the lights were not turned off');
  const ents = [].concat(off.service_data?.entity_id || off.data?.entity_id || []); must(ents.includes('light.kokken'), 'turned off: ' + ents);
  must(root.querySelector('[data-hj-room=kokken] .hj-bulb').getAttribute('aria-pressed') === 'false', 'the button did not show it at once');
  must(root.querySelector('[data-hj-sec=nu] [data-hj-room=kokken]'), 'the row jumped under the finger');
  root.querySelector('[data-hj-room=kokken] .hj-bulb').click(); await wait(300);
  const on = calls().find((c) => c.type === 'call_service' && c.domain === 'light' && c.service === 'turn_on'); must(on, 'the lights were not turned on again');
  return 'light off ' + ents.join(',') + ' and on again';`);
/* Open "Her nu": the room page, the list's order kept for previous/next, the habit counted on this device. */
const OPEN = ev(`
  const row = await until(() => root.querySelector('[data-hj-here] .hj-main')); row.click(); await wait(600);
  must(P.ctx.view === 'rum' && P.ctx.arg === 'stue', 'did not open the living room: ' + P.ctx.arg);
  const order = JSON.parse(sessionStorage.getItem('hverdagsro-room-order') || '[]'); must(order[0] === 'stue' && order.length >= 5, 'order not kept: ' + order);
  const habit = JSON.parse(localStorage.getItem('hverdagsro-room-habit') || '{}'); must(habit.rooms && habit.rooms.stue, 'the habit was not counted');
  const m = await import('/custom_components/hverdagsro/frontend/hv-hjemrum.js'); must(m.roomOrder(P.ctx)[0] === 'stue', 'roomOrder: ' + m.roomOrder(P.ctx));
  return 'opened stue, order ' + order.join(',');`);
/* Hold the Rum tab: the wheel; slide to a room (the banner shows it), release: the room opens and is counted. */
const WHEEL = evh(`
  await until(() => tabEl()); const from = P.ctx.view; const [x0, y0] = down(); await wait(450);
  const wh = root.querySelector('.hj-wh'); must(wh, 'no wheel after holding the Rum tab'); must(P.ctx._busy, 'the page may redraw under the finger');
  must(root.querySelectorAll('.hj-b').length === 6, 'bubbles: ' + root.querySelectorAll('.hj-b').length);
  const near = root.querySelector('.hj-b').dataset.id; must(near === 'stue' || near === 'kokken', 'the likeliest room is not nearest: ' + near);
  const b = bub('oskar'); const [x, y] = centre(b); move((x0 + x) / 2, (y0 + y) / 2); await wait(60); move(x, y); await wait(150);
  must(b.classList.contains('on'), 'sliding to the room did not highlight it');
  must(/Oskar/.test(root.querySelector('.hj-banner').textContent), 'no banner: ' + root.querySelector('.hj-banner').textContent);
  up(x, y); tabEl()?.click(); await wait(600);
  must(!root.querySelector('.hj-wh'), 'the wheel stayed'); must(!P.ctx._busy, 'still busy');
  must(P.ctx.view === 'rum' && P.ctx.arg === 'oskar', 'did not open the room: ' + P.ctx.view + ':' + P.ctx.arg);
  const habit = JSON.parse(localStorage.getItem('hverdagsro-room-habit') || '{}'); must(habit.rooms && habit.rooms.oskar, 'the habit was not counted');
  return 'wheel from ' + from + ' opened oskar';`);
/* Released in the middle without sliding: the wheel stays for taps; a tap opens; Escape/the veil closes. */
const STICKY = evh(`
  await until(() => tabEl()); const [x0, y0] = down(); await wait(450); up(x0, y0); tabEl()?.click(); await wait(200);
  const wh = root.querySelector('.hj-wh.sticky'); must(wh, 'the wheel did not stay open'); must(P.ctx.view === 'hjem', 'the release navigated: ' + P.ctx.view);
  root.querySelector('.hj-dim').click(); await wait(200); must(!root.querySelector('.hj-wh'), 'the veil did not close it');
  down(); await wait(450); up(x0, y0); await wait(200);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(200); must(!root.querySelector('.hj-wh'), 'Escape did not close it');
  down(); await wait(450); up(x0, y0); await wait(200);
  root.querySelector('.hj-b[data-id=bad] button').click(); await wait(600);
  must(P.ctx.view === 'rum' && P.ctx.arg === 'bad', 'the tap did not open the room: ' + P.ctx.arg);
  return 'sticky wheel ok';`);
/* Slide away and release on nothing: closed, nothing opened. A quick tap is still a tap (the list). */
const CANCEL = evh(`
  await until(() => tabEl()); const [x0, y0] = down(); await wait(80); move(x0 + 40, y0 - 30); await wait(100);
  must(root.querySelector('.hj-wh'), 'press-and-slide did not open the wheel at once');
  const W = innerWidth, H = innerHeight; const fx = x0 < W / 2 ? W - 4 : 4, fy = y0 < H / 2 ? H - 4 : 4; move(fx, fy); await wait(100); up(fx, fy); await wait(300);
  must(!root.querySelector('.hj-wh'), 'the wheel stayed'); must(P.ctx.view === 'hjem', 'something opened: ' + P.ctx.view);
  down(); await wait(60); up(x0, y0); tabEl().click(); await wait(500);
  must(!root.querySelector('.hj-wh'), 'a tap opened the wheel'); must(P.ctx.view === 'rum' && !P.ctx.arg, 'a tap did not open the list: ' + P.ctx.view);
  return 'cancel and tap ok';`);
/* The wheel's "?": the steps and "Vis mig", which plays the hold and opens nothing. */
const HELP = ev(`
  (await until(() => root.querySelector('.hj-help'))).click(); await wait(300);
  const demo = root.querySelector('.hj-sheet [data-act=hj-demo]'); must(demo, 'no Vis mig'); must(root.querySelectorAll('.hj-hsteps > div').length === 3, 'not three steps');
  demo.click(); await wait(900); must(root.querySelector('.hj-wh .hj-finger'), 'the demo did not show a finger');
  await wait(2000); must(root.querySelector('.hj-b.on'), 'the demo highlighted no room');
  await wait(2400); must(!root.querySelector('.hj-wh'), 'the demo did not end'); must(P.ctx.view === 'rum' && !P.ctx.arg, 'the demo opened a room');
  return 'help and demo ok';`);
/* This screen's room: Browser Mod's browser placed in the kitchen wins over motion. */
const BROWSER_MOD = ev(`
  localStorage.setItem('browser_mod-browser-id', 'kokken-tablet'); (await until(() => root.querySelector('[data-tab=rum]'))).click(); await wait(500);
  const here = root.querySelector('[data-hj-here]'); must(here && here.dataset.hjHere === 'kokken', 'Browser Mod did not win: ' + (here && here.dataset.hjHere));
  const m = await import('/custom_components/hverdagsro/frontend/hv-hjemrum.js'); const h = m.hereNow(P.ctx); must(h.why === 'screen' && h.via === 'browser_mod', JSON.stringify({ why: h.why, via: h.via }));
  localStorage.removeItem('browser_mod-browser-id'); return 'browser mod: kitchen';`);
/* Hverdagsro's own choice for this screen, set in the "Sådan ved den det" sheet behind Her nu's "?". */
const OWN_SCREEN = ev(`
  (await until(() => root.querySelector('[data-hj-here] .hj-why'))).click(); await wait(400);
  const sel = root.querySelector('.hj-sheet select[data-in=hj-screen]'); must(sel, 'no room choice for this screen');
  must(root.querySelector('.hj-sheet .hj-how-l li.on[data-k=motion]'), 'motion is not the source in use');
  must(root.querySelector('.hj-sheet .hj-up'), 'no upgrade card for a parent without Bermuda');
  sel.value = 'sovevaerelse'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(400);
  root.querySelector('.hj-sheet [data-close]').click(); await wait(400);
  const here = root.querySelector('[data-hj-here]'); must(here && here.dataset.hjHere === 'sovevaerelse', 'the screen choice did not win: ' + (here && here.dataset.hjHere));
  localStorage.removeItem('hverdagsro-screen-room'); return 'own screen choice ok';`);
/* A shared screen (an administrator without a member): the list and the wheel. */
const TABLET = evh(`
  const hj = await until(() => root.querySelector('.hj')); must(hj, 'no list on the shared screen'); must(!P.ctx.me, 'the screen has a member');
  const [x0, y0] = down(); await wait(450); must(root.querySelector('.hj-wh'), 'no wheel on the shared screen'); up(x0, y0); await wait(200);
  root.querySelector('.hj-dim').click(); await wait(200);
  return 'shared screen ok';`);
/* A household that hasn't drawn its house: the areas are the rooms (area:<id>), and opening one works. */
const AREAS = ev(`
  for (let i = 0; i < 30 && !P.ctx.data; i++) await wait(100);
  P.ctx.data.house = { ...P.ctx.data.house, rooms: [], items: [] }; P.ctx.render(true); await wait(500);
  (await until(() => root.querySelector('[data-tab=rum]'))).click(); await wait(500);
  const here = root.querySelector('[data-hj-here]'); must(here && here.dataset.hjHere === 'area:stue', 'Her nu is not the living room area: ' + (here && here.dataset.hjHere));
  const ids = [...root.querySelectorAll('[data-hj-sec] [data-hj-room]')].map((t) => t.dataset.hjRoom); must(ids.length >= 6 && ids.every((x) => x.startsWith('area:')), 'rooms: ' + ids.join(','));
  root.querySelector('[data-hj-room="area:bad"] .hj-main').click(); await wait(600);
  must(P.ctx.view === 'rum' && P.ctx.arg === 'area:bad', 'did not open the area: ' + P.ctx.arg);
  return 'areas: ' + ids.length + ' rooms';`);
/* Hjem's room card (0.60.0): the rooms as a carousel, Her nu first; power, brightness, swipe and dots; ••• opens the
   room in a popup with the room page's layers, and Hele siden opens the room page on the chosen layer. */
const HOME_CARD = ev(`
  const card = await until(() => root.querySelector('.rk')); must(card, 'no room card on Hjem');
  // a network access point's status light in the kitchen (entity_category config) is not one of its lamps (0.61.1)
  const K = await import('/custom_components/hverdagsro/frontend/hv-roomkit.js'); const kit = K.allRooms(P.ctx).find((r) => r.id === 'kokken');
  must(!K.roomLights(P.ctx, kit).some((l) => l.ent === 'light.adgangspunkt_led'), 'the access point LED is a lamp');
  must(root.querySelector('.rk-slide .rk-art svg, .rk-slide .rk-art img'), 'no room picture on the cards');
  const slides = () => [...root.querySelectorAll('.rk-slide')];
  must(slides().length >= 5, 'slides: ' + slides().length); must(slides()[0].dataset.id === 'stue' && slides()[0].classList.contains('cur'), 'the first slide is not the living room');
  must(/her nu/i.test(slides()[0].querySelector('.rk-eye').textContent), 'no Her nu on the first slide');
  must(slides()[0].querySelector('.rk-art svg'), 'no room picture');
  // the brightness slider dims the lamps that are on
  const inp = slides()[0].querySelector('[data-in=rk-lvl]'); must(inp, 'no brightness slider');
  const n0 = calls().length; inp.value = '30'; inp.dispatchEvent(new Event('change', { bubbles: true, composed: true })); await wait(300);
  must(calls().slice(n0).some((c) => c.domain === 'light' && c.service === 'turn_on' && (c.service_data || c.data || {}).brightness_pct === 30), 'the slider did not dim the lamps');
  // the row scrolls sideways (a finger swipes it natively): the room shown follows; then a dot brings the first back
  const v = root.querySelector('[data-rk-view]'); must(getComputedStyle(v).scrollSnapType.startsWith('x'), 'the row has no snap points');
  v.scrollLeft = slides()[1].offsetLeft - slides()[0].offsetLeft; await wait(700);
  must(root.querySelector('.rk-slide.cur') === slides()[1], 'the scroll did not change room');
  must(root.querySelector('.rk-dots [aria-current=true]').dataset.id === slides()[1].dataset.id, 'the dot did not follow');
  root.querySelector('.rk-dots [data-act=rk-pick]').click(); await wait(900); must(root.querySelector('.rk-slide.cur') === slides()[0] && v.scrollLeft < 4, 'the dot did not pick the room');
  // the power button: Sluk alt
  const n1 = calls().length; slides()[0].querySelector('[data-act=rk-power]').click(); await wait(400);
  must(calls().slice(n1).some((c) => c.domain === 'light' && c.service === 'turn_off'), 'the power button did not turn the room off');
  // a tap on the card itself opens the popup too (0.62.2), then × closes it
  slides()[0].dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })); await wait(500);
  must(root.querySelector('.rk-sheet'), 'a tap on the card did not open the popup'); root.querySelector('.rk-sheet [data-close]').click(); await wait(300);
  // ••• : the popup with the layers
  slides()[0].querySelector('[data-act=rk-more]').click(); await wait(500);
  const sh = await until(() => root.querySelector('.rk-sheet')); must(sh, 'no popup');
  const keys = [...sh.querySelectorAll('.rk-rail [data-act=rk-layer]')].map((b) => b.dataset.k); must(keys.length >= 4 && keys[0] === 'lys', 'layers: ' + keys);
  must(sh.querySelector('.rk-panel .v5l, .rk-panel [class^=v5l]'), 'no Lys panel in the popup');
  sh.querySelector('[data-act=rk-layer][data-k=tryg]').click(); await wait(400);
  must(root.querySelector('.rk-sheet .rk-panel .v5t'), 'no Tryghed panel after the tap');
  must(root.querySelector('.rk-sheet [data-act=rk-layer][data-k=tryg]').getAttribute('aria-selected') === 'true', 'the layer is not marked');
  // the popup is drawn again with the page
  P.ctx.render(true); await wait(300); must(root.querySelector('.rk-sheet .rk-panel .v5t'), 'the popup lost its layer on a redraw');
  root.querySelector('.rk-sheet [data-act=rk-full]').click(); await wait(700);
  must(!root.querySelector('.rk-sheet'), 'the popup stayed open');
  must(P.ctx.view === 'rum' && P.ctx.arg === 'stue', 'Hele siden did not open the room: ' + P.ctx.view + ':' + P.ctx.arg);
  must(root.querySelector('.r5-ly.on[data-k=tryg]'), 'the room page is not on the layer from the popup');
  return 'room card ok: ' + keys.length + ' layers: ' + keys.join(',');`);
/* Ret forsiden (0.61.0): the family's order of Hjem's cards, saved in settings; ≡ moves (here with the keys), the eye
   hides, Som fra start resets; below 1024 px the family band is one of the cards; a long press opens the list. */
const FRONT = ev(`
  await until(() => root.querySelector('[data-home]')); await wait(300);
  const keys = () => [...root.querySelectorAll('[data-home]')].map((e) => e.dataset.home).join(',');
  const saved = () => calls().filter((c) => c.type === 'hverdagsro/save' && c.section === 'settings').pop()?.value || {};
  must(keys().startsWith('rum,') && keys().includes('dag'), 'cards: ' + keys());
  // a long press on a card opens the list with that card marked
  const card = root.querySelector('[data-home=dag]'); const r = card.getBoundingClientRect();
  const po = { bubbles: true, composed: true, clientX: r.x + 40, clientY: r.y + 30, pointerId: 5, isPrimary: true, button: 0, pointerType: 'touch' };
  card.querySelector('h2').dispatchEvent(new PointerEvent('pointerdown', po)); await wait(750); card.querySelector('h2').dispatchEvent(new PointerEvent('pointerup', po));
  must(root.querySelector('.fe-sheet'), 'a long press did not open Ret forsiden'); must(root.querySelector('.fe-row.flash[data-k=dag]'), 'the pressed card is not marked');
  must(root.querySelector('[data-home=dag][data-fe-flash]'), 'the card is not marked on the page');
  const rows = () => [...root.querySelectorAll('.fe-row')].map((e) => e.dataset.k).join(',');
  must(rows().startsWith('fam,rum'), 'rows: ' + rows());
  // the family band three places down (the keys on ≡)
  for (let i = 0; i < 3; i++) { const g = root.querySelectorAll('.fe-grip')[rows().split(',').indexOf('fam')]; g.focus(); g.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true })); await wait(150); }
  must(rows().split(',').indexOf('fam') === 3, 'the family did not move: ' + rows());
  const kids = [...root.querySelector('.homegrid').children].map((c) => c.className);
  if (innerWidth < 1024) must(kids[0].includes('fe-a') && kids[1].includes('home-fam'), 'the family band is not between the cards: ' + kids);
  else must(root.querySelector('.homegrid > .home-fam') && getComputedStyle(root.querySelector('.homegrid > .home-fam')).gridArea.startsWith('fam'), 'the family band left its column');
  root.querySelector('.fe-row[data-k=godk] [data-act=fe-hide]').click(); await wait(200);
  must(!keys().includes('godk'), 'hidden card still shown: ' + keys());
  await wait(900); const s1 = saved(); must(s1.home_order && s1.home_order.indexOf('fam') === 3 && (s1.home_hidden || []).includes('godk'), 'not saved: ' + JSON.stringify(s1));
  root.querySelector('[data-act=fe-reset]').click(); await wait(900);
  must(rows().startsWith('fam,rum,godk,dag') && keys().includes('godk'), 'not reset: ' + rows());
  must(!(saved().home_order || []).length && !(saved().home_hidden || []).length, 'the reset was not saved');
  root.querySelector('.fe-done').click(); await wait(300); must(!root.querySelector('.fe-sheet') && !root.querySelector('[data-fe-flash]'), 'Færdig did not close the list');
  must(root.querySelector('[data-act=fe-open]'), 'no Ret forsiden under the cards');
  return 'Ret forsiden ok';`);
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
  // just after midnight nothing has happened yet today: nothing to step back to
  const back = root.querySelector('[data-act=rd-step][data-dir="-1"]'); if (back.disabled) return 'dag ok: nothing yet today';
  back.click(); await wait(900);
  must(!root.querySelector('.rd-badge.rd-live'), 'stepping back did not rewind');
  const cap = root.querySelector('.rd-cap b').textContent; must(/·/.test(cap), 'no moment shown: ' + cap);
  const ring = root.querySelector('.rd-ring'); const r = ring.getBoundingClientRect(); const o = (x, y) => ({ bubbles: true, composed: true, clientX: x, clientY: y, pointerId: 3, isPrimary: true, button: 0, pointerType: 'mouse' });
  ring.dispatchEvent(new PointerEvent('pointerdown', o(r.x + r.width / 2 + 60, r.y + r.height / 2 - 20))); await wait(200); ring.dispatchEvent(new PointerEvent('pointerup', o(r.x + r.width / 2 + 60, r.y + r.height / 2 - 20))); await wait(900);
  const hour = parseFloat(root.querySelector('.rd-ring').getAttribute('aria-valuenow')); must(hour > 3 && hour < 8, 'dragging to the morning gave ' + hour);
  root.querySelector('.rd-sky').click(); await wait(900); must(root.querySelector('.rd-badge.rd-live'), 'did not come back to now');
  return 'dag ok: ' + cap;`);

/* 0.91.3: a dinner named as the day's occasion ("Nytårsaften" on New Year's Eve) is one chip: the occasion's, with the
   dinner's name; another dinner keeps its own chip. */
const OCCDIN = `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !window.__panel?.ctx?.data; i++) await wait(100);
  const p = window.__panel; const D = await import('/custom_components/hverdagsro/frontend/hv-decor.js');
  const occ = D.occasions(p.ctx.data.settings, p.ctx.data.family).find((o) => /nyt/i.test(o[1])); if (!occ) throw new Error('no New Year occasion');
  p._decor = () => [{ key: occ[0], d0: 1 }];
  p._dinner = () => ({ ev: { title: 'Nytårsaften', start: new Date() }, late: true, d0: 1, short: 'Nytårsaften' });
  if (p._dinnerChip() !== '' || !/Nytårsaften/.test(p._decorChip())) throw new Error('not merged: ' + p._decorChip() + ' | ' + p._dinnerChip());
  p._dinner = () => ({ ev: { title: 'Lasagne', start: new Date() }, late: true, d0: 1, short: 'Lasagne' });
  if (!/Lasagne/.test(p._dinnerChip()) || /Lasagne/.test(p._decorChip())) throw new Error('an ordinary dinner was merged');
  return 'occasion and dinner chips';
})()`;

export const runs = [
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", OCCDIN],
  ["--view", "hjem", "--eval", TAB],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", TAB],
  // children don't get the list or the wheel (no tab, and the rum view without a room sends them home)
  ["--user", "ida", "--view", "dag", "--eval", NO_TAB],
  ["--user", "ida", "--view", "rum"],
  ["--user", "anna", "--as", "ida", "--view", "rum", "--eval", NO_TAB],
  // the list at 390 and 1280, dark, English
  ["--view", "rum", "--narrow", "--width", "390", "--eval", PICKER],
  ["--view", "rum", "--width", "1280", "--eval", PICKER],
  ["--view", "rum", "--narrow", "--width", "390", "--dark", "--lang", "en", "--eval", PICKER],
  ["--view", "rum", "--width", "1280", "--dark", "--lang", "en", "--eval", PICKER],
  ["--view", "rum", "--narrow", "--width", "390", "--eval", LIGHT],
  ["--view", "rum", "--narrow", "--width", "390", "--eval", OPEN],
  // the wheel: from the bottom tab (phone) and the top tab (tablet/PC), light and dark, English
  ["--view", "hjem", "--narrow", "--width", "390", "--height", "844", "--eval", WHEEL],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--dark", "--lang", "en", "--eval", WHEEL],
  ["--view", "hjem", "--narrow", "--width", "390", "--height", "844", "--dark", "--eval", STICKY],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--eval", STICKY],
  ["--view", "hjem", "--narrow", "--width", "390", "--height", "844", "--eval", CANCEL],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--lang", "en", "--eval", CANCEL],
  ["--view", "rum", "--narrow", "--width", "390", "--height", "844", "--motion", "--eval", HELP],
  ["--view", "rum", "--width", "1280", "--eval", BROWSER_MOD],
  ["--view", "rum", "--narrow", "--width", "390", "--eval", OWN_SCREEN],
  ["--user", "admin", "--view", "rum", "--narrow", "--width", "390", "--eval", TABLET],
  ["--view", "rum", "--narrow", "--width", "390", "--wait", "1200", "--eval", AREAS],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", HOME_CARD],
  ["--view", "hjem", "--width", "1280", "--eval", HOME_CARD],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", FRONT],
  ["--view", "hjem", "--width", "1280", "--eval", FRONT],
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
