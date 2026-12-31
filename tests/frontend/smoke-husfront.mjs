/* Smoke runs for the house in the top of the pages (hv-husfront.js, 0.35.0): the home page with the house from the
   front, the pages with the house behind their top, what can be tapped, and the Husfront settings. The pictures are the
   made-up ones of mock-front.js. Run alone: node tests/frontend/smoke.mjs --only husfront */
const H = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !(window.__panel && window.__panel.ctx && window.__panel.ctx.data && window.__panel.shadowRoot.querySelector('.view')); i++) await wait(100); const P = window.__panel; const root = P.shadowRoot; const $ = (s) => root.querySelector(s); const $$ = (s) => [...root.querySelectorAll(s)]; const must = (c, m) => { if (!c) throw new Error(m); }; const until = async (fn, ms = 4000) => { for (let i = 0; i < ms / 50; i++) { const v = fn(); if (v) return v; await wait(50); } return fn(); };";
const G = `
  const app = () => $('#app').classList;
  const drawn = () => until(() => $('#hf.drawn'));
  const px = (x, y) => { const cv = $('[data-hf-cv]'); const k = document.createElement('canvas'); k.width = k.height = 1; const q = k.getContext('2d', { willReadFrequently: true }); q.drawImage(cv, x * cv.width / 800, y * cv.height / 320, 1, 1, 0, 0, 1, 1); return [...q.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = (x, y) => px(x, y).reduce((a, b) => a + b, 0);
  const alpha = (x, y) => { const cv = $('[data-hf-cv]'); const k = document.createElement('canvas'); k.width = k.height = 1; const q = k.getContext('2d', { willReadFrequently: true }); q.drawImage(cv, x * cv.width / 800, y * cv.height / 320, 1, 1, 0, 0, 1, 1); return q.getImageData(0, 0, 1, 1).data[3]; };
  const set = async (o) => { const s = { ...P.hass.states }; for (const [id, v] of Object.entries(o)) s[id] = { ...(s[id] || { entity_id: id, attributes: {} }), ...(typeof v === 'string' ? { state: v } : v) }; P.hass = { ...P.hass, states: s }; P._header(); await wait(1500); };
  const sun = (e) => set({ 'sun.sun': { attributes: { ...P.hass.states['sun.sun'].attributes, elevation: e } } });
  const box = (el) => el.getBoundingClientRect();
`;
const ev = (body) => `(async () => { ${H} ${G} ${body} })()`;

/* The home page: the house drawn, the words over the sky, everything inside the screen, nothing heavy. */
const HOME = ev(`
  if (innerWidth > 860) { const h = box($('#hf-house')), hero = box($('#hero')); must(Math.abs(h.left) < 1 && Math.abs(h.right - hero.right) < 2, 'the house does not fill the top: ' + [h.left, h.right]); }
  must(await drawn(), 'the house was not drawn'); must(app().contains('hf-home') && !app().contains('hf-sub'), 'not the home top');
  must(getComputedStyle($('#sky')).display === 'none', 'the old sky is there too'); must($('#tl-wrap').hidden, 'the old timeline is there');
  for (const s of ['.greet h1', '.hf-wx', '.hf-fam', '.hf-cars .hf-car', '.hf-card.el', '.hf-chips']) must($(s) && box($(s)).width > 0, 'missing ' + s);
  /* 0.63.0: the living sky behind the house, the picture's own sky cut away, no arc, no painted stars or rain */
  must(await until(() => $('#hf.live.cut')), 'no living sky: ' + $('#hf').className); must(!$('.hf-arc') && !$('.hf-sun') && !$('.hf-star') && !$('.hfx-moon'), 'the painted sky is there too');
  const cv = $('#hf-live'); must(box(cv).height > 300 && box(cv).width >= innerWidth - 2, 'the sky does not fill the top');
  must(await until(() => alpha(400, 12) < 20), 'the picture keeps its sky'); must(alpha(400, 200) > 240, 'the house was cut away');
  const hero = box($('#hero')); must(hero.height > 480 && hero.height <= Math.max(700, innerHeight * 0.72), 'top ' + hero.height); must(box($('#hf-first')).top >= hero.bottom - 1, 'the cards are over the house');
  must(box($('.hf-cars')).bottom <= hero.bottom + 1 && box($('.hf-cars')).right <= innerWidth, 'the cars are outside');
  const over = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1; const parts = ['.greet h1', '.hf-chips', '.hf-wx', '.hf-fam', '.hf-cars', '.hero-top'].map((s) => [s, box($(s))]);
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) must(!over(parts[i][1], parts[j][1]), parts[i][0] + ' over ' + parts[j][0]);
  must(!over(box($('#tabs')), box($('#alarm-btn'))) && !over(box($('#tabs')), box($('#brand'))), 'the tabs lie over the top row');
  must(document.documentElement.scrollWidth <= innerWidth && P.scrollWidth <= P.clientWidth, 'the page is too wide: ' + P.scrollWidth);
  for (const el of $$('#hf, #hf *')) { const s = getComputedStyle(el); must(s.filter === 'none' && s.mixBlendMode === 'normal' && (s.backdropFilter || 'none') === 'none', 'a heavy effect on ' + (el.id || el.getAttribute('class'))); }
  for (const el of $$('.hf-b, .hf-cm, .hf-wx')) must(box(el).height >= 43.5 && box(el).width >= 43.5, 'a small target: ' + el.className);
  must($('.hf-badge b').textContent === '64 %', 'no badge for the car'); must($$('#hf-cable path').length >= 3, 'no cable');
  must(!/undefined|NaN|\\{[a-z]+\\}/.test($('#hf').textContent + $('#hf-info').textContent + $('#greet').textContent + $('#hf-first').textContent), 'broken words');
  return 'home ok ' + Math.round(hero.height);`);
/* The light follows the sun, the lamps and the doors. */
const LIVE = ev(`
  must(await drawn(), 'not drawn'); await sun(30); const day = lum(720, 290); await sun(-20); const night = lum(720, 290); must(day > night + 150, 'day and night look the same: ' + day + ' / ' + night);
  await set({ 'light.stue': 'on', 'light.stue_ph32': 'on' }); const lit = lum(165, 175); const other = { }; for (const id of P.hass.entities ? Object.keys(P.hass.states) : []) if (id.startsWith('light.stue')) other[id] = 'off';
  await set(other); const off = lum(165, 175); must(lit > off + 100, 'the window did not follow the room: ' + lit + ' / ' + off);
  const a = lum(440, 180); await set({ 'light.front_lampe': 'off' }); const b = lum(440, 180); must(a > b + 40, 'the lamp layer did not go out: ' + a + ' / ' + b);
  const g0 = lum(520, 165); await set({ 'cover.garageport': 'open' }); must(lum(520, 165) > g0 + 40, 'the open garage is not shown'); must($('.hf-cg.open'), 'the garage button does not say open');
  const b0 = px(40, 260).join(); await set({ 'sensor.front_affald': '1' }); must(px(40, 260).join() !== b0, 'the bin is not out');
  const c0 = lum(555, 250); await set({ 'device_tracker.front_bil': 'not_home' }); must(lum(555, 250) < c0 - 80, 'the car is still in the drive'); must($('.hf-car.away') && !$('.hf-badge') && !$('.hf-b[data-act=hf-car]'), 'an absent car can still be tapped');
  await set({ 'device_tracker.front_bil': 'home', 'sensor.front_lader': 'stopped' }); must($('.hf-car.plugged'), 'not plugged in'); await set({ 'binary_sensor.front_kabel': 'off' }); must($('.hf-car.none') && !$$('#hf-cable path').length, 'the cable is still there');
  await set({ 'lock.front_bil': 'unavailable', 'sensor.front_batteri': 'unknown' }); must(!$('.hf-cl') && $('.hf-car') && !/unknown|NaN/.test($('.hf-cars').textContent), 'unavailable is shown as something');
  return 'live ok';`);
/* What can be tapped: a window, the lock (asks before it unlocks), the garage, the lamp, the bins, the weather, the cards. */
/* Slide the lock to the right and the garage to the left: done without asking; let go early and nothing happens;
   the tap that ends a slide does not ask too. */
const SLIDE = ev(`
  must(await drawn(), 'not drawn'); const calls = []; const real = P.hass.callService; P.hass.callService = (d, s, x) => { calls.push(d + '.' + s + ':' + [].concat((x && x.entity_id) || []).join()); return real(d, s, x); };
  let kind = 'touch'; const TT = { pointerdown: 'touchstart', pointermove: 'touchmove', pointerup: 'touchend' };
  const pe = (el, type, x, y) => { if (kind === 'mouse') return el.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y, pointerId: 9, isPrimary: true, button: 0, pointerType: 'mouse' }));
    const t = new Touch({ identifier: 9, target: el, clientX: x, clientY: y }); el.dispatchEvent(new TouchEvent(TT[type], { bubbles: true, composed: true, cancelable: true, touches: type === 'pointerup' ? [] : [t], targetTouches: type === 'pointerup' ? [] : [t], changedTouches: [t] })); };
  const slide = async (el, frac, dir) => { const r = el.getBoundingClientRect(), car = el.closest('.hf-car').getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, dx = dir * (car.width - r.width) * frac; pe(el, 'pointerdown', x, y); for (let k = 1; k <= 10; k++) { pe(el, 'pointermove', x + dx * k / 10, y); await wait(16); } pe(el, 'pointerup', x + dx, y); el.click(); };
  const locked = () => P.hass.states['lock.front_bil'].state === 'locked';
  const was = locked(); await slide($('.hf-cl'), 0.5, 1); await wait(500);
  must(!calls.some((c) => /^lock\\./.test(c)) && !$('.sheet'), 'half a slide did something: ' + calls);
  await slide($('.hf-cl'), 1, 1); must(await until(() => calls.includes((was ? 'lock.unlock' : 'lock.lock') + ':lock.front_bil')), 'a full slide did not lock/unlock: ' + calls);
  await wait(400); must(!$('.sheet'), 'the slide asked as well');
  const open = P.hass.states['cover.garageport'].state === 'open'; await slide($('.hf-cg'), 1, -1);
  must(await until(() => calls.includes((open ? 'cover.close_cover' : 'cover.open_cover') + ':cover.garageport')), 'a full slide did not move the garage: ' + calls);
  await wait(400); must(!$('.sheet'), 'the garage slide asked as well');
  kind = 'mouse'; calls.length = 0; const l2 = locked(); await slide($('.hf-cl'), 1, 1);
  must(await until(() => calls.includes((l2 ? 'lock.unlock' : 'lock.lock') + ':lock.front_bil')), 'a mouse slide did not lock/unlock: ' + calls);
  return 'slides ok';`);

const TAP = ev(`
  must(await drawn(), 'not drawn'); const calls = []; const real = P.hass.callService; const hook = () => { P.hass.callService = (d, s, x) => { calls.push(d + '.' + s + ':' + [].concat((x && x.entity_id) || []).join()); return real(d, s, x); }; }; hook();
  const n0 = P.hass.states['light.ida'].state; $('.hf-b[data-act=hf-window][data-id=ida]').click(); must(await until(() => P.hass.states['light.ida'].state !== n0), 'the window did not switch the room'); await wait(300); must(P.ctx.view === 'hjem', 'the tap left the page');
  calls.length = 0; hook(); $('.hf-cl').click(); await wait(400); must(!calls.some((c) => /unlock/.test(c)), 'unlocked without asking'); const yes = await until(() => $('.sheet [data-yes], .sheet .btn.danger, .sheet .sheet-actions .btn:last-child')); must(yes, 'no question before unlocking'); yes.click(); must(await until(() => calls.includes('lock.unlock:lock.front_bil')), 'not unlocked: ' + calls); await wait(700); must($('.hf-cl.un'), 'the button does not say unlocked');
  hook(); $('.hf-cl').click(); must(await until(() => calls.includes('lock.lock:lock.front_bil')), 'not locked'); await wait(400);
  hook(); $('.hf-cg').click(); await wait(400); must(!calls.some((c) => /open_cover/.test(c)), 'the garage opened without asking'); const y2 = await until(() => $('.sheet [data-yes], .sheet .btn.danger, .sheet .sheet-actions .btn:last-child')); y2.click(); must(await until(() => calls.includes('cover.open_cover:cover.garageport')), 'the garage was not opened: ' + calls); await wait(500);
  hook(); $('.hf-b[data-act=hf-spot]').click(); must(await until(() => calls.some((c) => /turn_off:light.front_lampe/.test(c))), 'the lamp was not switched: ' + calls); await wait(300);
  let info = null; P.addEventListener('hass-more-info', (e) => (info = e.detail.entityId), { once: true }); $('.hf-cm').click(); await wait(200); must(info === 'sensor.front_batteri', 'the car opened ' + info);
  $('.hf-wx').click(); must(await until(() => $('.hf-ws')), 'no forecast');
  must($('.hf-ws .hv-sm-sun b') && /\d/.test($('.hf-ws .hv-sm-sun b').textContent) && $('.hf-ws .hv-sm-moon small'), 'no sun and moon in the weather'); must(await until(() => $$('.hf-wd').length >= 5), 'no days'); P.ctx.closeSheet?.(); $('.scrim, .sheet-back, [data-close]')?.click(); await wait(500);
  $('.hf-card[data-go=opgaver]').click(); must(await until(() => P.ctx.view === 'opgaver'), 'the card did not open the tasks'); await wait(300); must(app().contains('hf-sub'), 'no house on the page');
  return 'taps ok';`);
/* A page: the house behind its top (D), the title and the state, the back button, the page right under it. */
const SUB = (title) => ev(`
  must(await drawn(), 'the house was not drawn'); must(app().contains('hf-sub'), 'not the page top'); const h = $('.hf-head h1'); must(h && h.textContent.trim().length > 2${title ? ` && h.textContent.includes('${title}')` : ""}, 'title: ' + (h && h.textContent));
  const hero = box($('#hero')); must(hero.height >= 200 && hero.height <= (innerWidth > 860 ? 310 : 260), 'top ' + hero.height); must(Math.abs(box($('#main')).top - hero.bottom) < 2, 'a gap under the top'); must(getComputedStyle($('.mini-title')).display === 'none', 'the title twice');
  must(!$('.hf-badge') && !$('.hf-b') && !$('.hf-cars') && !$('.hf-drop') && $('#hf-first').hidden, 'the home page things are on a page'); must(box(h).right <= innerWidth && box(h).top >= box($('.hero-top')).bottom - 2, 'the title lies over the top row');
  must(document.documentElement.scrollWidth <= innerWidth && P.scrollWidth <= P.clientWidth, 'too wide'); must(!/undefined|NaN|\\{[a-z]+\\}/.test($('#hf-info').textContent), 'broken words: ' + $('#hf-info').textContent);
  const phone = innerWidth < 860; must((box($('#hf-back')).width > 0) === phone, 'the back button'); must(!phone || box($('#menu-btn')).width === 0, 'both menu and back');
  if (phone) { $('#hf-back').click(); must(await until(() => P.ctx.view === 'hjem'), 'back did not go home'); await wait(300); must(app().contains('hf-home'), 'not the home top'); P.ctx.go('rum'); await wait(700); must(!app().contains('hf') && $('#hf').hidden, 'the house lies behind the rooms'); P.ctx.go('hjem'); await wait(500); must(app().contains('hf-home') && box($('.greet h1')).width > 0, 'home is not back'); }
  return 'page ok';`);
/* Every page in turn without an error, and the top that fits it. */
const WALK = ev(`
  must(await drawn(), 'not drawn'); const seen = []; for (const v of ['kalender', 'opgaver', 'madplan', 'lister', 'musik', 'sikkerhed', 'shop', 'person:ida', 'indstillinger', 'indstillinger:pynt', 'el', 'apparater', 'spillet', 'hjem']) { P.ctx.go(v); await wait(450); seen.push(P.ctx.view + (app().contains('hf-home') ? 'H' : app().contains('hf-sub') ? 'S' : '-')); must(P.ctx.view === 'hjem' ? app().contains('hf-home') : !app().contains('hf-home'), v + ' has the home top'); must(P.scrollWidth <= P.clientWidth, v + ' is too wide'); must(box($('#hero')).height > 60, v + ' has no top'); }
  must(seen.filter((x) => x.endsWith('S')).length >= 7, seen.join()); return seen.join(' ');`);
/* Holidays on the house; a holiday greets on its own day and never changes the weather. */
const DECOR = ev(`
  must(await drawn(), 'not drawn'); const wx = $('.hf-wxs').textContent; for (const k of ['jul', 'nytaar', 'fastelavn', 'paaske', 'maj4', 'grundlov', 'sankthans', 'halloween', 'valentin', 'fodselsdag']) { P._preview = k; P._decorKey = ''; P._render(); await wait(700); must($('.hf-wxs').textContent === wx, k + ' changed the weather'); must(!/undefined|\\{/.test($('.greet h1').textContent), k + ': ' + $('.greet h1').textContent);
    // 0.55: in the windows and the garden; the flag flies from 8 o'clock (the demo sun is up all day)
    if (['jul', 'fastelavn', 'paaske', 'halloween', 'valentin'].includes(k)) must($$('#hf-deco .hfp').length >= 2, 'nothing on the house for ' + k);
    if (['grundlov', 'fodselsdag'].includes(k)) must(!!$('#hf-deco .hfp-flag') === (new Date().getHours() >= 8), 'the flag for ' + k);
    if (k === 'nytaar' || k === 'sankthans') must(!$('#hf-deco').innerHTML, 'by day ' + k + ' is in the sky only');
    if (k === 'paaske') must($$('#hf-deco .daff').length === 2 && $$('#hf-deco .eggs').length === 2, 'Easter in the beds and the windows');
    if (k === 'halloween') must($$('#hf-deco .pumpD').length >= 3 && $$('#hf-deco .plainD').length === 1, 'pumpkins in the garden');
    // 0.55: the figures in the sky
    const fig = { jul: '.hfx-santa', halloween: '.hfx-witch', sankthans: '.hfx-witch', fodselsdag: '.hfx-bal' }[k]; if (fig) must($(fig), 'nothing in the sky for ' + k); }
  must(!$$('#hf, #hf *').some((el) => getComputedStyle(el).filter !== 'none'), 'a filter in the sky');
  P._preview = 'nytaar'; P._decorKey = ''; P._render(); await wait(500); must($('.greet h1').textContent === 'Godt nytår', 'greeting: ' + $('.greet h1').textContent); P._preview = null; P._decorKey = ''; P._render(); await wait(300); return 'decor ok';`);
/* Without a picture the panel is as before. */
const NONE = ev(`
  await wait(600); must(!app().contains('hf') && $('#hf').hidden && !$('#hf-house'), 'a house without a picture'); must(!$('#tl-wrap').hidden && getComputedStyle($('#sky')).display !== 'none', 'the sky top is gone'); must($('#hf-first').hidden && box($('#hf-back')).width === 0, 'things of the house top'); P.ctx.go('kalender'); await wait(500); must(getComputedStyle($('.mini-title')).display !== 'none' && box($('#hero')).height < 100, 'the thin top is gone'); return 'none ok';`);
/* A child sees the house, not the cars' buttons. */
const KID = ev(`
  must(await drawn(), 'not drawn'); must(app().contains('hf-home'), 'not home: ' + P.ctx.view); must(!$('.hf-cars') && !$('.hf-b') && $('#hf-first').hidden, 'a child can unlock the car'); must(/Hej|Hi/.test($('.greet h1').textContent), 'no greeting'); must($('.kidbar') && box($('.kidbar')).height > 0, 'no kid bar'); return 'kid ok';`);
/* A picture that can't be loaded: the words are there, no error. */
const BROKEN = ev(`
  await P.ctx.save('husfront', { day: '/tests/frontend/none.svg', size: [800, 320] }); await wait(1500); must(app().contains('hf-home') && !$('#hf.drawn .x') && box($('.greet h1')).width > 0, 'broken'); await P.ctx.save('husfront', {}); await wait(800); must(!app().contains('hf') && !$('#tl-wrap').hidden, 'the old top is not back'); return 'broken ok';`);
/* The settings: the fields, the JSON, remove. */
const CARD = ev(`
  const card = () => $('#husfront'); must(await until(card), 'no Husfront card'); const val = async (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true, composed: true })); await wait(700); }; const saved = () => P.ctx.data.husfront;
  const day = () => $('#husfront [data-k=day]'); await val($('#husfront [data-k=night]'), 'javascript:alert(1)'); must(!/javascript/.test(JSON.stringify(saved())), 'saved a bad address');
  await val($('#husfront [data-k=night]'), ''); must(!saved().night && saved().day, 'night was not taken away'); must(saved().layers.length === 3, 'the layers were lost');
  $('#husfront [data-act=hf-json]').click(); const ta = await until(() => $('.hb-json textarea')); must(ta, 'no JSON'); ta.value = '{'; $('[data-hfj]').click(); await wait(300); must($('.hb-json textarea'), 'closed on bad JSON'); ta.value = JSON.stringify({ ...saved(), cars: [] }); $('[data-hfj]').click(); must(await until(() => saved().cars.length === 0), 'the JSON was not saved'); await wait(600);
  $('#husfront [data-act=hf-remove]').click(); const yes = await until(() => $('.sheet [data-yes], .sheet .btn.danger, .sheet .sheet-actions .btn:last-child')); must(yes, 'no question'); yes.click(); must(await until(() => !saved().day), 'not removed'); await wait(600); must(!app().contains('hf'), 'the house is still there');
  await val(day(), '/tests/frontend/fx-front-day.svg'); must(saved().day && saved().size[0] === 800, 'not saved again: ' + JSON.stringify(saved())); return 'card ok';`);

const K = ["--mock", "husfront"];
const phone = ["--narrow", "--width", "390", "--height", "844"], tablet = ["--width", "1280", "--height", "800"];
/* 0.63.0: Mine indstillinger › Himlen på Hjem: the quality for this screen, its little sky, Skru ned af sig selv. */
const SKYQ = ev(`
  localStorage.removeItem('hv-sky'); P.ctx.go('mig'); const c = await until(() => $('.hv-skyc')); must(c, 'no sky card');
  must($('.hv-skyq.on') && $('.hv-skyq.on').dataset.q === 'cinema' && $('.hv-skyq.on em'), 'Cinema is not the default');
  const m = await import('/custom_components/hverdagsro/frontend/hv-himmel.js'); must(await until(() => m.skyInfo().preview), 'no little sky');
  $('.hv-skyq[data-q=low]').click(); must(await until(() => $('.hv-skyq.on') && $('.hv-skyq.on').dataset.q === 'low'), 'Lav was not chosen');
  must(JSON.parse(localStorage.getItem('hv-sky')).q === 'low' && m.skyInfo().preview.quality === 'low', 'Lav is not kept');
  $('.hv-skysw').click(); must(await until(() => $('.hv-skysw').getAttribute('aria-checked') === 'false'), 'the switch did nothing');
  $('.hv-skyh').click(); must(await until(() => $('.hv-skyhelp')), 'no help');
  for (const el of $$('.hv-skyq, .hv-skysw, .hv-skyh')) must(box(el).height >= 31.5, 'a small target');
  P.ctx.go('hjem'); must(await until(() => $('#hf.live')), 'no sky on Hjem'); must(m.skyInfo().quality === 'low', 'Hjem did not take Lav');
  localStorage.removeItem('hv-sky'); return 'sky quality ok';`);
/* 0.91.8: Køkkenskærmen's sky stands still by default (one Cinema picture a minute); Bevæger sig makes it move. */
const KKSKY = ev(`
  localStorage.removeItem('hv-kk-live'); const m = await import('/custom_components/hverdagsro/frontend/hv-himmel.js');
  P.setAttribute('screen', 'koekken'); P._kkStarted = false; P.requestRender(true);
  must(await until(() => m.skyInfo().ok, 8000), 'no sky on the kitchen screen: ' + JSON.stringify(m.skyInfo()));
  must(m.skyInfo().quality === 'still' && (m.skyInfo().engine === 'cinema' || !m.skyInfo().cinemaOK), 'the kitchen sky is not still in Cinema: ' + JSON.stringify(m.skyInfo()));
  P.removeAttribute('screen'); P.requestRender(true); await wait(600); P.ctx.go('mig');
  const sw = await until(() => $('[data-act=sky-kkm]')); must(sw && sw.getAttribute('aria-checked') === 'false', 'no Bevæger sig switch, off');
  sw.click(); must(await until(() => localStorage.getItem('hv-kk-live') === '1'), 'Bevæger sig was not kept');
  $('[data-act=sky-kk]').click(); must(await until(() => localStorage.getItem('hv-kk-live') === '0' && !$('[data-act=sky-kkm]')), 'the kitchen sky was not turned off');
  localStorage.removeItem('hv-kk-live'); return 'kitchen sky still';`);
/* 0.74.3: going from a page's small top to Hjem, the decorations layer moves with the house (it stood still before). */
const PYNTMOVE = `(async () => { ${H} const Q = window.__panel, r = Q.shadowRoot; Q.ctx.go('kalender'); await wait(1500); Q.ctx.go('hjem'); const d = []; for (let i = 0; i < 5; i++) { await wait(70); const h = r.querySelector('.hf-house').getBoundingClientRect(), p = r.querySelector('.hf-pynt').getBoundingClientRect(); d.push(Math.abs(h.top - p.top) + Math.abs(h.height - p.height)); } if (Math.max(...d) > 3) throw new Error('the decorations do not follow the house: ' + d.join(',')); return 'decorations follow the house'; })()`;
const CABLE = `(async () => { const m = await import('/custom_components/hverdagsro/frontend/hv-husfront.js'); const a = m.softCable('M10 10 L12 20 L11 30 L20 40 L30 41 L40 50'); if (!/C/.test(a) || /L/.test(a)) throw new Error('a drawn cable is not smoothed: ' + a); const b = 'M0 0 C10 0 20 10 30 30'; if (m.softCable(b) !== b) throw new Error('a curved cable was changed'); return 'cables soft'; })()`;

export const runs = [
  ["--view", "hjem", "--mock", "husfront", "--narrow", "--width", "390", "--motion", "--eval", PYNTMOVE],
  ["--view", "hjem", "--eval", CABLE],
  ["--view", "hjem", ...K, ...phone, "--dark", "--motion", "--eval", HOME],
  ["--view", "hjem", ...K, ...phone, "--lang", "en", "--eval", HOME],
  ["--view", "hjem", ...K, ...tablet, "--dark", "--eval", HOME],
  ["--view", "hjem", ...K, ...tablet, "--lang", "en", "--eval", HOME],
  ["--view", "hjem", ...K, "--width", "1920", "--height", "1080", "--eval", HOME],
  ["--view", "hjem", ...K, "--narrow", "--width", "820", "--height", "1180", "--eval", HOME],
  ["--view", "hjem", ...K, "--narrow", "--width", "1024", "--height", "768", "--eval", HOME],
  ["--view", "hjem", ...K, "--narrow", "--width", "360", "--height", "740", "--lang", "en", "--eval", HOME],
  ["--view", "hjem", ...K, ...phone, "--eval", LIVE],
  ["--view", "hjem", ...K, ...phone, "--eval", SKYQ],
  ["--view", "hjem", ...K, ...tablet, "--dark", "--lang", "en", "--eval", SKYQ],
  ["--view", "hjem", ...K, ...tablet, "--eval", KKSKY],
  ["--view", "hjem", ...K, ...tablet, "--eval", TAP],
  ["--view", "hjem", ...K, ...phone, "--dark", "--eval", TAP],
  ["--view", "hjem", ...K, ...phone, "--eval", SLIDE],
  ["--view", "kalender", ...K, ...phone, "--eval", SUB("Kalender")],
  ["--view", "sikkerhed", ...K, ...phone, "--dark", "--lang", "en", "--eval", SUB("")],
  ["--view", "madplan", ...K, ...tablet, "--dark", "--eval", SUB("Madplan")],
  ["--view", "hjem", ...K, ...phone, "--eval", WALK],
  ["--view", "hjem", ...K, ...tablet, "--dark", "--lang", "en", "--eval", WALK],
  ["--view", "hjem", ...K, ...phone, "--dark", "--eval", DECOR],
  ["--view", "hjem", ...phone, "--eval", NONE],
  ["--user", "ida", ...K, ...phone, "--eval", KID],
  ["--user", "ida", ...K, ...tablet, "--eval", KID],
  ["--view", "hjem", ...K, ...phone, "--eval", BROKEN],
  ["--view", "hus:forfra", ...K, ...tablet, "--eval", CARD],
  ["--view", "hus:forfra", ...K, ...phone, "--dark", "--lang", "en", "--eval", CARD],
];
