/* Smoke runs for the room picker "Kamera" (0.34.0): the Rum tab on the household's own picture of the house, the lens
   (hold), the fly-in, and the Husbillede settings (calibration, light layers, JSON). The picture is fx-house.svg, the
   demo house of mock-hass.js seen from above (mock-kamera.js). Run alone: node tests/frontend/smoke.mjs --only kamera */
const H = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !(window.__panel && window.__panel.ctx && window.__panel.ctx.data && window.__panel.shadowRoot.querySelector('.view')); i++) await wait(100); const P = window.__panel; const root = P.shadowRoot; const $ = (s) => root.querySelector(s); const $$ = (s) => [...root.querySelectorAll(s)]; const must = (c, m) => { if (!c) throw new Error(m); }; const until = async (fn, ms = 4000) => { for (let i = 0; i < ms / 50; i++) { const v = fn(); if (v) return v; await wait(50); } return fn(); }; const saved = () => P.ctx.data.husbillede;";
/* Where a point of the picture (its own pixels) is on the screen, through an element's transform; and a finger. */
const G = `
  const at = (el, x, y) => { const m = new DOMMatrix(getComputedStyle(el).transform); const r = (el.offsetParent || el.parentElement).getBoundingClientRect(); return [r.left + m.e + x * m.a, r.top + m.f + y * m.d]; };
  const po = (x, y, id = 9) => ({ bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y, pointerId: id, isPrimary: true, button: 0, pointerType: 'touch' });
  const fire = (el, type, p) => el.dispatchEvent(new PointerEvent(type, po(...p)));
  const win = (type, p) => fire(window, type, p);
  const centre = (el) => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const hk = () => until(() => $('[data-hk]'));
  const map = () => $('[data-hk-map]');
  const tab = () => $('#tabs [data-tab=rum]');
  const hold = async () => { const p = centre(tab()); fire(tab(), 'pointerdown', p); must(await until(() => $('.hk-lens')), 'the hold did not open the lens'); await wait(650); return p; };
  const lens = (x, y) => at($('[data-lcam]'), x, y);
`;
const ev = (body) => `(async () => { ${H} ${G} ${body} })()`;

/* The page: the picture upright, a plate per room, the lights that are on, and nothing heavy on the big images. */
const PAGE = ev(`
  must(await hk(), 'no picture on the Rum tab'); must(!$('.hj'), 'the list is there too');
  const base = $('.hk-cam .hb-base'); must(base && /fx-house\\.svg$/.test(base.getAttribute('src')), 'not the day picture: ' + (base && base.src));
  const m = new DOMMatrix(getComputedStyle($('[data-hk-cam]')).transform); must(m.b === 0 && m.c === 0 && m.a > 0 && Math.abs(m.a - m.d) < 1e-6, 'the house is turned or skewed');
  must($$('.hk-chip').length === 6, 'plates: ' + $$('.hk-chip').length);
  must($('.hk-chip[data-hk-chip=stue]').classList.contains('lit'), 'the living room is not lit');
  const cv = $('.hk-cam canvas[data-hb-cv]'); must(cv && cv.dataset.n === '1', 'light layers: ' + (cv && cv.dataset.n)); must(await until(() => cv.dataset.bound), 'the lights are not drawn');
  const lum = (x, y) => { const k = document.createElement('canvas'); k.width = k.height = 1; const q = k.getContext('2d', { willReadFrequently: true }); q.drawImage(cv, x, y, 1, 1, 0, 0, 1, 1); const d = q.getImageData(0, 0, 1, 1).data; return d[0] + d[1] + d[2]; }; must(lum(760, 320) > lum(300, 250) + 10, 'the lit room is not lighter: ' + lum(760, 320) + ' / ' + lum(300, 250)); must($$('.hk-cam > img').length === 1, 'more than one big picture');
  must($$('.hk-cam .hb-gl').length >= 1, 'no glow from a lamp without a layer');
  for (const el of $$('.hk-cam, .hk-cam *')) { const s = getComputedStyle(el); must(s.filter === 'none' && s.mixBlendMode === 'normal' && (s.backdropFilter || 'none') === 'none', 'a heavy effect on ' + el.className); }
  for (const el of $$('.hk-cm, .hk-cb')) must(el.getBoundingClientRect().height >= 44, 'a small target');
  await until(() => P.scrollHeight <= P.clientHeight + 2, 2500); const r = $('[data-hk]').getBoundingClientRect(); must(r.bottom <= innerHeight + 1 || P.scrollHeight <= P.clientHeight + 2, 'the page scrolls: ' + [r.bottom, P.scrollHeight, P.clientHeight]);
  must(document.documentElement.scrollWidth <= innerWidth, 'the page is too wide');
  return 'page ok';`);
/* The light on a plate: the room's lights go on, the plate follows, and the room does not open. */
const LIGHT = ev(`
  await hk(); const id = 'light.sovevaerelse'; const was = P.hass.states[id].state; const b = $('.hk-cb[data-id=sovevaerelse]'); must(b, 'no light button');
  fire(b, 'pointerdown', centre(b)); win('pointerup', centre(b)); b.click(); must(await until(() => P.hass.states[id].state !== was), 'the light was not switched'); await wait(400);
  must(P.ctx.view === 'rum' && !P.ctx.arg, 'the room opened'); must(!P.ctx._busy, 'left busy'); return 'light ok';`);
/* Drag: looks around, stays inside the house, the small map follows; a drag never opens a room. */
const PAN = ev(`
  await hk(); await wait(300); const cam = $('[data-hk-cam]'); const tf = () => new DOMMatrix(cam.style.transform); const a = tf(); const f0 = $('[data-hk-mf]').getAttribute('style');
  const drag = async (dx, dy) => { const p = [195, 500]; fire(map(), 'pointerdown', p); for (let i = 1; i <= 6; i++) { win('pointermove', [p[0] + dx * i / 6, p[1] + dy * i / 6]); await wait(20); } win('pointerup', [p[0] + dx, p[1] + dy]); await wait(150); };
  await drag(-120, 0); const b = tf(); must(Math.abs(a.e - b.e) > 60, 'did not pan: ' + a.e + ' > ' + b.e); must($('[data-hk-mf]').getAttribute('style') !== f0, 'the small map did not follow');
  const pins = new DOMMatrix($('[data-hk-pins]').style.transform); must(Math.abs(pins.e - tf().e) < 0.5, 'the plates left the house');
  for (let i = 0; i < 8; i++) await drag(-340, 0); const w = cam.offsetWidth * tf().a; must(Math.abs(tf().e - (innerWidth - w)) < 1, 'not clamped at the right: ' + tf().e);
  for (let i = 0; i < 8; i++) await drag(340, 0); must(Math.abs(tf().e) < 1, 'not clamped at the left: ' + tf().e);
  must(P.ctx.view === 'rum' && !P.ctx.arg, 'a drag opened a room'); must(!P.ctx._busy, 'left busy');
  const keep = tf().e; P.ctx.render(); await wait(400); must(Math.abs(tf().e - keep) < 0.5, 'a redraw moved the camera');
  const mini = $('.hk-mini').getBoundingClientRect(); $('.hk-mini').dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: mini.right - 4, clientY: mini.top + 10 })); await wait(200); must(tf().e < -50, 'the small map did not move the camera');
  return 'pan ok';`);
/* A plate opens its own room also where it lies over another room; a tap on the picture opens the room under it. */
const TAP = ev(`
  await hk(); const chip = $('.hk-chip[data-hk-chip=bad] .hk-cm'); fire(chip, 'pointerdown', centre(chip)); win('pointerup', centre(chip)); chip.click();
  must(await until(() => P.ctx.arg === 'bad'), 'the plate opened ' + P.ctx.arg); must(await until(() => $('.r5, .v5t, [data-act=r5-layer]')), 'not the room page');
  P.ctx.go('rum'); await hk(); await wait(400);
  const p = at($('[data-hk-cam]'), 690, 420); fire(map(), 'pointerdown', p); win('pointerup', p);
  must(await until(() => P.ctx.arg === 'stue'), 'the tap opened ' + P.ctx.arg); must(!P.ctx._busy, 'left busy'); return 'tap ok';`);
/* The camera flies: into the room, and out again on the way back. */
const FLY = ev(`
  await hk(); await wait(700); const cam0 = $('[data-hk-cam]').style.transform; $('.hk-chip[data-hk-chip=ida] .hk-cm').click(); await wait(120);
  must($('.hk.flying'), 'the camera does not fly'); must(/Z M/.test($('[data-hk-dim]').getAttribute('d')), 'the rest is not dimmed');
  must(await until(() => P.ctx.arg === 'ida'), 'the room did not open'); await wait(700); P.ctx.go('rum'); await hk();
  must(await until(() => !$('.hk.back') && $('[data-hk-cam]').style.transform), 'the camera stayed in the room'); await wait(900); must(!P.ctx._busy, 'left busy');
  return 'fly ok';`);
/* Hold the tab: the lens follows the finger, the room under it lifts out; release = into it. */
const LENS = ev(`
  must(await until(() => tab()), 'no Rum tab'); await wait(300); const from = P.ctx.view; await hold();
  must($('.hk-lens .hj-hint'), 'no hint'); let p = lens(250, 620); win('pointermove', p); must(await until(() => $('[data-bn] .hj-bn-n')), 'no banner');
  must(/Ida/.test($('[data-bn] .hj-bn-n').textContent), 'the banner says ' + $('[data-bn]').textContent); must(!$('[data-loupe]').hidden, 'no loupe'); must(!$('[data-pop]').hidden && $('[data-pop] polygon'), 'the room is not lifted');
  const lo = $('[data-loupe]').getBoundingClientRect(); must(lo.left >= 0 && lo.right <= innerWidth && lo.top >= 0, 'the loupe is off the screen'); must(p[0] < lo.left || p[0] > lo.right || p[1] < lo.top || p[1] > lo.bottom, 'the loupe is under the finger');
  for (const el of $$('[data-bn] *')) { const b = el.getBoundingClientRect(); must(b.left >= 0 && b.right <= innerWidth + 1, 'the banner is too wide'); }
  p = lens(800, 300); win('pointermove', p); must(await until(() => /Stue/.test($('[data-bn]').textContent)), 'the banner did not follow');
  win('pointerup', p); must(await until(() => P.ctx.view === 'rum' && P.ctx.arg === 'stue'), 'the release did not open the room (' + P.ctx.view + ':' + P.ctx.arg + ')'); must(await until(() => !$('.hk-lens')), 'the lens stayed'); must(!P.ctx._busy, 'left busy');
  return 'lens ok from ' + from;`);
/* Release on nothing cancels; Escape closes; a hold without moving stays open and a tap picks. */
const CANCEL = ev(`
  must(await until(() => tab()), 'no Rum tab'); await wait(300); const from = P.ctx.view; let p = await hold();
  p = lens(800, 300); win('pointermove', p); await until(() => $('[data-bn] .hj-bn-n')); const out = [innerWidth / 2, $('.hk-lens').getBoundingClientRect().top + 24]; win('pointermove', out); await wait(150); win('pointerup', out);
  await wait(500); must(!$('.hk-lens') && P.ctx.view === from, 'release on nothing did not cancel'); must(!P.ctx._busy, 'left busy');
  await wait(400); p = await hold(); win('pointerup', p); await wait(700); must($('.hk-lens.sticky'), 'a hold without moving did not stay'); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await wait(200); must(!$('.hk-lens'), 'Escape did not close'); await wait(400); p = await hold(); win('pointerup', p); await wait(700); must($('.hk-lens.sticky'), 'not sticky again'); $('#tabs [data-tab=kalender]').click(); await wait(500); must(!$('.hk-lens') && P.ctx.view === 'kalender', 'the room picker stayed over another page');
  await wait(500); p = await hold(); win('pointerup', p); await wait(800); p = lens(250, 620); $('.hk-ldim').dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: p[0], clientY: p[1] }));
  must(await until(() => P.ctx.arg === 'ida'), 'the tap did not pick'); must(!P.ctx._busy, 'left busy'); return 'cancel ok';`);
/* Press the picture itself: the lens too. And a tap on the tab is still a tap. */
const PRESS = ev(`
  await hk(); await wait(300); const p = [innerWidth / 2, innerHeight / 2]; fire(map(), 'pointerdown', p); must(await until(() => $('.hk-lens'), 1500), 'pressing the picture did not open the lens'); await wait(650);
  const q = lens(800, 300); win('pointermove', q); await until(() => /Stue/.test($('[data-bn]').textContent)); win('pointerup', q); must(await until(() => P.ctx.arg === 'stue'), 'did not open the room');
  const c = centre(tab()); fire(tab(), 'pointerdown', c); win('pointerup', c); tab().click(); must(await until(() => P.ctx.view === 'rum' && !P.ctx.arg && $('[data-hk]')), 'a tap on the tab did not open the house'); must(!$('.hk-lens'), 'a tap opened the lens'); return 'press ok';`);
const HELP = ev(`
  await hk(); $('[data-act=hk-help]').click(); must(await until(() => $('.hj-helps [data-act=hk-demo]')), 'no help'); $('[data-act=hk-demo]').click(); must(await until(() => $('.hk-lens .hj-finger')), 'no demo'); must(await until(() => $('[data-bn] .hj-bn-n'), 4000), 'the demo shows no room'); must(await until(() => !$('.hk-lens'), 9000), 'the demo did not end'); must(P.ctx.view === 'rum' && !P.ctx.arg, 'the demo opened a room'); must(!P.ctx._busy, 'left busy'); return 'help ok';`);
/* The room page's arrows walk through the house: to the room behind the wall, not the list's order. */
const WALK = ev(`
  await hk(); $('.hk-chip[data-hk-chip=kokken] .hk-cm').click(); must(await until(() => P.ctx.arg === 'kokken'), 'no kitchen'); await wait(400); const seen = ['kokken'];
  for (let i = 0; i < 5; i++) { (await until(() => $('[data-act=r5-room][data-d="1"]'))).click(); await wait(500); seen.push(P.ctx.arg); }
  must(new Set(seen).size === 6, 'not every room once: ' + seen); const wall = { kokken: 'stue ida oskar', stue: 'kokken oskar bad sovevaerelse', ida: 'kokken oskar', oskar: 'ida bad kokken stue', bad: 'oskar sovevaerelse stue', sovevaerelse: 'bad stue' };
  for (let i = 1; i < 6; i++) must(wall[seen[i - 1]].includes(seen[i]) || (seen[i - 1] === 'sovevaerelse' && seen[i] === 'ida'), 'no wall between ' + seen[i - 1] + ' and ' + seen[i] + ' in ' + seen);
  return 'walk ' + seen.join(' > ');`);
/* The moving home: lights that go on add a layer, nothing else is redrawn. */
const LIVE = ev(`
  await hk(); await wait(300); const base = $('.hb-base'); await P.hass.callService('light', 'turn_on', { entity_id: 'light.stue_ph32' }); P.ctx.render(); must(await until(() => $('[data-hb-cv]').dataset.n === '2'), 'the new light has no layer'); must($('.hb-base') === base, 'the picture was drawn again');
  await P.hass.callService('light', 'turn_off', { entity_id: 'light.stue_ph32' }); P.ctx.render(); must(await until(() => $('[data-hb-cv]').dataset.n === '1'), 'the layer stayed'); must($('[data-hb-cv]').dataset.bound, 'the lights blinked'); return 'live ok';`);
const NO_KID = ev("must(await until(() => $('[data-tab]')), 'no tabs'); await wait(300); must(!$('[data-tab=rum]') && !$('.hk'), 'a child has the house'); return 'no house for a child';");
/* Without a picture nothing changes: the room list and the wheel (smoke-hjem.mjs tests those). */
const NONE = ev("must(await until(() => $('.hj')), 'no room list'); must(!$('.hk'), 'a picture from nowhere'); return 'list ok';");

/* ---- the settings */
const CARD = ev(`
  const c = await until(() => $('#husbillede')); must(c, 'no Husbillede card'); must(/6/.test(c.querySelector('.hb-stat').textContent), c.querySelector('.hb-stat').textContent); must(c.querySelectorAll('.hb-prev polygon').length === 6, 'the preview shows ' + c.querySelectorAll('.hb-prev polygon').length);
  const inp = c.querySelector('[data-k=night]'); const was = JSON.stringify(saved()); inp.value = 'javascript:alert(1)'; inp.dispatchEvent(new Event('change', { bubbles: true, composed: true })); await wait(300); must(JSON.stringify(saved()) === was, 'a bad address was saved');
  const q = $('#husbillede [data-k=night]'); q.value = '/tests/frontend/fx-house.svg?aften'; q.dispatchEvent(new Event('change', { bubbles: true, composed: true })); must(await until(() => saved().night.endsWith('?aften')), 'the address was not saved'); must(saved().affine && saved().lights.length === 2, 'the rest was lost');
  await wait(400); $('#husbillede [data-act=hb-layers]').click(); must(await until(() => $$('.hb-lrow').length === 2), 'no light layers'); $('[data-hl-add]').click(); await wait(100); must($$('.hb-lrow').length === 3, 'no new row'); const row = $$('.hb-lrow')[2]; row.querySelector('select').value = 'light.kokken'; row.querySelector('[data-hl=url]').value = '/tests/frontend/fx-house-light.svg'; $('[data-hl-save]').click();
  must(await until(() => saved().lights.length === 3), 'the layer was not saved'); must(saved().lights[0].tints.length === 1, 'the coloured layer was lost'); await wait(300);
  $('#husbillede [data-act=hb-json]').click(); const ta = await until(() => $('.hb-json textarea')); must(JSON.parse(ta.value).size[0] === 1160, 'not the settings'); ta.value = '{nej'; $('[data-hbj]').click(); await wait(200); must($('.hb-json'), 'bad JSON closed it'); $('.hb-json [data-close]').click(); await wait(200);
  $('#husbillede [data-act=hb-remove]').click(); (await until(() => $('.sheet [data-yes]'))).click(); must(await until(() => !saved().day), 'not removed'); P.ctx.go('rum'); must(await until(() => $('.hj')), 'the list is not back'); return 'card ok';`);
/* Calibration: three corners in the drawing and on the picture give the fit; then a corner of a room is moved. */
const CAL = ev(`
  must(await until(() => $('#husbillede')), 'no card'); await P.ctx.save('husbillede', { day: '/tests/frontend/fx-house.svg', night: '', size: [1160, 840], rooms: {}, lights: [] }); await wait(400);
  const b = await until(() => $('#husbillede [data-act=hb-cal][data-k=fit]:not([disabled])')); b.click(); must(await until(() => $('.hb-cal [data-svg=draw]')), 'no calibration'); await wait(600);
  for (const [cm, px] of [[[100, 100], [80, 80]], [[900, 100], [1080, 80]], [[100, 640], [80, 755]]]) {
    const sv = $('[data-svg=draw]'); const m = sv.getScreenCTM(); fire(sv, 'pointerdown', [m.e + cm[0] * m.a + 3, m.f + cm[1] * m.d + 2]); await wait(120); must($('.hb-pt.pend'), 'the corner was not taken');
    const pw = $('[data-pw]'); const p = at(pw, px[0], px[1]); fire($('.hb-pic'), 'pointerdown', p); must(!$('[data-loupe]').hidden, 'no loupe'); win('pointerup', p); await wait(120);
  }
  must($$('.hb-fit').length === 6, 'the rooms are not on the picture'); $('[data-hb=savefit]').click(); must(await until(() => saved().affine), 'not saved');
  const A = saved().affine; [1.25, 0, -45, 0, 1.25, -45].forEach((v, i) => must(Math.abs(A[i] - v) < (i % 3 === 2 ? 4 : 0.02), 'the fit is off: ' + A));
  must(await until(() => $$('.hb-ep').length === 6), 'no outlines to adjust'); await wait(500); let q = at($('[data-pw]'), 800, 200); fire($('.hb-pic'), 'pointerdown', q); must(await until(() => $$('.hb-h').length === 4), 'the room was not chosen'); await wait(600);
  const h = $('.hb-h[data-corner="0"]'); const c = centre(h); fire(h, 'pointerdown', c); win('pointermove', [c[0] + 12, c[1] + 12]); win('pointerup', [c[0] + 12, c[1] + 12]); await wait(150); $('[data-hb=saveedit]').click(); must(await until(() => saved().rooms.stue && saved().rooms.stue.poly), 'the corner was not saved'); must(saved().rooms.stue.poly[0][0] > 532, 'the corner did not move: ' + saved().rooms.stue.poly[0]);
  $('[data-hb=close]').click(); await wait(300); must(!$('.hb-cal') && !P.ctx._busy, 'did not close'); P.ctx.go('rum'); must(await until(() => $('[data-hk]')), 'no house'); return 'calibration ok ' + A.join(',');`);

const K = ["--mock", "kamera"];
const phone = ["--narrow", "--width", "390", "--height", "844"], tablet = ["--width", "1280", "--height", "800"];
export const runs = [
  ["--view", "rum", ...K, ...phone, "--eval", PAGE],
  ["--view", "rum", ...K, ...tablet, "--dark", "--lang", "en", "--eval", PAGE],
  ["--view", "rum", ...K, "--width", "1680", "--height", "1000", "--eval", PAGE],
  ["--view", "rum", ...K, "--narrow", "--width", "844", "--height", "390", "--eval", PAGE],
  ["--view", "rum", ...K, "--narrow", "--width", "844", "--height", "390", "--eval", LENS],
  ["--view", "rum", ...K, ...phone, "--eval", LIGHT],
  ["--view", "rum", ...K, ...phone, "--eval", PAN],
  ["--view", "rum", ...K, ...phone, "--dark", "--motion", "--eval", FLY],
  ["--view", "rum", ...K, ...tablet, "--motion", "--eval", FLY],
  ["--view", "rum", ...K, ...phone, "--eval", TAP],
  ["--view", "rum", ...K, ...tablet, "--lang", "en", "--eval", TAP],
  ["--view", "hjem", ...K, ...phone, "--motion", "--eval", LENS],
  ["--view", "rum", ...K, ...tablet, "--dark", "--eval", LENS],
  ["--view", "hjem", ...K, ...phone, "--dark", "--lang", "en", "--eval", CANCEL],
  ["--view", "rum", ...K, ...tablet, "--eval", CANCEL],
  ["--view", "rum", ...K, ...phone, "--eval", PRESS],
  ["--view", "rum", ...K, ...phone, "--motion", "--eval", HELP],
  ["--view", "rum", ...K, ...phone, "--eval", WALK],
  ["--view", "rum", ...K, ...phone, "--eval", LIVE],
  ["--user", "ida", ...K, "--view", "dag", "--eval", NO_KID],
  ["--view", "rum", ...phone, "--eval", NONE],
  ["--view", "hus:oppefra", ...K, ...tablet, "--eval", CARD],
  ["--view", "hus:oppefra", ...K, ...phone, "--lang", "en", "--dark", "--eval", CARD],
  ["--view", "hus:oppefra", ...K, ...phone, "--eval", CAL],
  ["--view", "hus:oppefra", ...K, ...tablet, "--dark", "--eval", CAL],
];
