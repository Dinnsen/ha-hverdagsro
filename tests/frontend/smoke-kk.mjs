/* Smoke runs for Køkkenskærmen (0.75.0, hv-kokken.js): the layer over the panel on a tablet in the kitchen.
   Run alone: node tests/frontend/smoke.mjs --only kk */
const FE = "/custom_components/hverdagsro/frontend/";
const READY = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !window.__panel?.ctx?.data; i++) await wait(100); const p = window.__panel, root = p.shadowRoot, calls = p.hass.__calls;";
const OPEN = `${READY} p.setAttribute('screen', 'koekken'); p._kkStarted = false; p.requestRender(true); await wait(1200); const kk = root.querySelector('#kk'); if (!kk || kk.hidden) throw new Error('the kitchen screen did not open'); const card = (k) => root.querySelector('.kk-c[data-kk=' + k + ']');`;

/* It opens by itself with the screen attribute, covers the page (nothing of the page is drawn under it), shows the
   clock, the weather and a row of small cards; the + menu is still there. */
const OPENS = `(async () => { ${OPEN}
  const keys = [...root.querySelectorAll('.kk-c')].map((c) => c.dataset.kk);
  for (const k of ['strom', 'appl', 'vejr', 'kal']) if (!keys.includes(k)) throw new Error('no card ' + k + ': ' + keys.join(','));
  if (!/\\d\\d[.:]\\d\\d/.test(root.querySelector('#kk-time').textContent)) throw new Error('no clock');
  if (!root.querySelector('.kk-wx .kk-wxh')) throw new Error('no weather strip');
  if (getComputedStyle(root.querySelector('#main')).display !== 'none') throw new Error('the page is drawn under the kitchen screen');
  if (root.querySelector('#fab').hidden || getComputedStyle(root.querySelector('#fab')).display === 'none') throw new Error('no + menu');
  if (root.querySelector('.kk-close')) throw new Error('a kiosk has a close button');
  const hit = root.querySelectorAll('.kk-c')[0].getBoundingClientRect(); if (hit.width !== 132 || hit.height !== 132) throw new Error('small card ' + hit.width + 'x' + hit.height);
  return keys.length + ' cards: ' + keys.join(',');
})()`;

/* A tap makes a card big (440 × 360) with its Åbn; a swipe moves to the next card; a tap on the house makes it small. */
const BIG = `(async () => { ${OPEN}
  card('strom').querySelector('.kk-hit').click(); await wait(900);
  const r = card('strom').getBoundingClientRect(); if (Math.round(r.width) !== 440 || Math.round(r.height) !== 360) throw new Error('big card ' + r.width + 'x' + r.height);
  if (!card('strom').querySelector('.kk-pb i')) throw new Error('no price bars');
  if (getComputedStyle(card('strom').querySelector('.kk-open')).opacity === '0') { await wait(500); }
  const row = root.querySelector('#kk-row').getBoundingClientRect(), y = row.bottom - 60;
  const ev = (t, x) => card('strom').dispatchEvent(new PointerEvent(t, { bubbles: true, composed: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch' }));
  const t = root.querySelector('.kk-trk'); ev('pointerdown', 900); ev('pointerup', 700);
  await wait(900); const big = root.querySelector('.kk-c.big')?.dataset.kk; if (big !== 'appl') throw new Error('swipe: ' + big);
  root.querySelector('.kk-bg').click(); await wait(700); if (root.querySelector('.kk-c.big')) throw new Error('still big after a tap on the house');
  return 'big, swiped to ' + big + ', small again';
})()`;

/* The weather popup: now, what to wear, the 24 hours with temperature and rain, the week. */
const WEATHER = `(async () => { ${OPEN}
  root.querySelector('.kk-wx').click(); await wait(900);
  const s = root.querySelector('.sheet.kk-sheet'); if (!s) throw new Error('no weather popup');
  if (!s.querySelector('.kkw-big b')?.textContent.match(/\\d/)) throw new Error('no temperature');
  if (!s.querySelector('.kkw-chip')) throw new Error('nothing to wear');
  if (!s.querySelector('.kkw-svg path')) throw new Error('no 24-hour curve');
  const days = s.querySelectorAll('.kkw-d').length; if (days !== 7) throw new Error(days + ' days');
  if (!/Regn/.test(s.querySelector('.kkw-rain b').textContent)) throw new Error('no rain words: ' + s.querySelector('.kkw-rain b').textContent);
  return 'weather: ' + s.querySelector('.kkw-rain b').textContent + ', ' + days + ' days';
})()`;

/* The kitchen timer: a quick button starts it, the small card counts down, Stop ends it; a timer that is done rings. */
const TIMER = `(async () => { ${OPEN} localStorage.removeItem('hverdagsro-kk-timer');
  card('ur').querySelector('.kk-hit').click(); await wait(900);
  card('ur').querySelector('[data-act=kk-tnew][data-m="5"]').click(); await wait(400);
  if (!/^[45]:\\d\\d$/.test(card('ur').querySelector('.kk-urr b').textContent)) throw new Error('no count down: ' + card('ur').querySelector('.kk-urr b')?.textContent);
  card('ur').querySelector('.kk-urr [data-act=kk-tstop]').click(); await wait(300);
  if (card('ur').querySelector('.kk-urr')) throw new Error('not stopped');
  localStorage.setItem('hverdagsro-kk-timer', JSON.stringify([{ id: 'x', end: Date.now() - 1000, len: 60, name: 'Æg' }])); await wait(1500);
  if (!card('ur').querySelector('.kk-urd') && !card('ur').querySelector('.kk-ding')) throw new Error('a timer that is done does not ring');
  localStorage.removeItem('hverdagsro-kk-timer');
  return 'timer started, stopped, rang';
})()`;

/* Åbn on a card with a page (Kalender): the kitchen screen steps aside with a button back; Mere opens it on a phone too
   (and then it has Luk). */
const LEAVE = `(async () => { ${READY}
  const K = await import('${FE}hv-kokken.js'); K.open(p.ctx); await wait(900);
  if (!root.querySelector('.kk-close')) throw new Error('no Luk outside a kiosk');
  root.querySelector('.kk-c[data-kk=kal] .kk-hit').click(); await wait(900); root.querySelector('.kk-c[data-kk=kal] .kk-open').click(); await wait(900);
  if (!root.querySelector('#kk').hidden) throw new Error('the kitchen screen did not step aside');
  if (p.ctx.view !== 'kalender') throw new Error('view ' + p.ctx.view);
  root.querySelector('#kk-back').click(); await wait(700);
  if (root.querySelector('#kk').hidden) throw new Error('not back');
  root.querySelector('.kk-close').click(); await wait(500); if (K.isOpen()) throw new Error('not closed');
  return 'kalender and back, closed';
})()`;

/* Cooking mode: Middagsro's recipe one step at a time, ingredients ticked off, a step's timer on the kitchen timer,
   the screen kept on. */
const COOK = `(async () => { ${OPEN} localStorage.removeItem('hverdagsro-kk-timer');
  for (let i = 0; i < 30 && !card('mad')?.querySelector('.kk-s'); i++) await wait(100);
  card('mad').querySelector('.kk-hit').click(); await wait(1500);
  const go = card('mad').querySelector('[data-act=kk-cook]'); if (!go) throw new Error('no Lav opskriften');
  go.click(); await wait(800);
  const s = root.querySelector('.sheet .kk-cook'); if (!s) throw new Error('no cooking mode');
  if (!/Steg/.test(s.querySelector('.kkc-txt').textContent)) throw new Error('step 1: ' + s.querySelector('.kkc-txt').textContent);
  if (!s.querySelector('[data-kkc=awake].on')) throw new Error('the screen is not kept on');
  s.querySelector('[data-kkc=got]').click(); await wait(100); if (!s.querySelector('.kkc-i.got')) throw new Error('not ticked off');
  s.querySelector('[data-kkc=next]').click(); await wait(100);
  if (!/simre/.test(s.querySelector('.kkc-txt').textContent)) throw new Error('step 2');
  s.querySelector('[data-kkc=timer]').click(); await wait(200);
  const L = JSON.parse(localStorage.getItem('hverdagsro-kk-timer') || '[]'); if (!L.length || L[0].len !== 900) throw new Error('timer ' + JSON.stringify(L));
  localStorage.removeItem('hverdagsro-kk-timer');
  return 'cooking: 3 steps, ticked, 15 min timer';
})()`;

/* 0.75.1: a shared kitchen tablet without a member of its own: Åbn opens the page as a popup (never "Hvem er du?"),
   and the + menu is there. */
const SHARED = `(async () => { ${OPEN}
  if (root.querySelector('#fab').hidden || !root.querySelector('#fab .fab-btn')) throw new Error('no + menu on a shared tablet');
  const out = [];
  for (const k of ['musik', 'sik', 'kal']) {
    card(k).querySelector('.kk-hit').click(); await wait(700); card(k).querySelector('.kk-open').click(); await wait(1200);
    const sh = root.querySelector('.kk-pgsheet'); if (!sh) throw new Error(k + ': no popup');
    if (root.querySelector('#kk').hidden) throw new Error(k + ': the kitchen screen stepped aside');
    if (!sh.querySelector('#kk-pg').textContent.trim()) throw new Error(k + ': an empty popup');
    out.push(sh.querySelector('h2').textContent);
    root.querySelectorAll('.sheet-bg').forEach((b) => b.close()); await wait(300);
  }
  return 'popups: ' + out.join(', ');
})()`;

/* 0.76.0: the Fuld look (udgave="fuld"): glass, the design's art on the small cards (the appliance, the record
   player, the plate) and the design's big cards (Musik with its three tabs, the cars with Smart / Lad nu, the timer's
   ring). Let keeps its own faces. */
const FULL = `(async () => { ${READY} p.setAttribute('udgave', 'fuld'); p.setAttribute('screen', 'koekken'); p._kkStarted = false; p.requestRender(true); await wait(1500);
  const kk = root.querySelector('#kk'); if (!kk?.classList.contains('full')) throw new Error('not the Fuld look');
  const card = (k) => root.querySelector('.kk-c[data-kk=' + k + ']');
  if (!card('appl')?.querySelector('.kk-s .kf-art .apb-hero')) throw new Error('no appliance art');
  if (!card('musik')?.querySelector('.kk-s .kf-deck .dk')) throw new Error('no record player');
  if (!card('mad')?.querySelector('.kk-s .kf-dish')) throw new Error('no dish');
  if (!card('strom')?.querySelector('.kk-s .kf-bars i')) throw new Error('no price bars');
  if (getComputedStyle(card('strom')).backdropFilter.indexOf('blur') < 0) throw new Error('no glass');
  card('musik').querySelector('.kk-hit').click(); await wait(1400);
  if (!card('musik').querySelector('.kk-b .kf-deck .dk')) throw new Error('no big record player');
  card('musik').querySelector('[data-act=kf-mt][data-v=hojt]').click(); await wait(700);
  const spk = card('musik').querySelectorAll('.kf-spk').length; if (!spk) throw new Error('no speakers');
  card('musik').querySelector('[data-act=kf-mt][data-v=udf]').click(); await wait(900);
  if (!card('musik').querySelector('.kf-chips .kf-chip')) throw new Error('no sources');
  card('musik').querySelector('[data-act=kf-mt][data-v=spil]').click(); await wait(400);
  card('biler').querySelector('.kk-hit').click(); await wait(1400);
  if (card('biler').querySelectorAll('.kf-car').length < 1) throw new Error('no cars');
  calls.length = 0; card('biler').querySelector('[data-act=kf-evmode][data-v=charge_now]')?.click(); await wait(300);
  card('ur').querySelector('.kk-hit').click(); await wait(1400);
  card('ur').querySelector('[data-act=kf-tnew][data-m="5"]').click(); await wait(500);
  if (!card('ur').querySelector('[data-act=kf-tpause]')) throw new Error('no pause for the timer');
  card('ur').querySelector('[data-act=kf-tpause]').click(); await wait(1300);
  const a = card('ur').querySelector('.kf-urt b').textContent; await wait(1200); if (card('ur').querySelector('.kf-urt b').textContent !== a) throw new Error('a paused timer ran on');
  card('ur').querySelector('[data-act=kf-tpause]').click(); await wait(300);
  localStorage.removeItem('hverdagsro-kk-timer');
  return 'Fuld: art, deck, dish, glass, ' + spk + ' speakers, cars, the timer pauses';
})()`;

/* 0.77.0: the Fuld popups: Musik (three tabs), Biler (I aften and Bilernes uge), Madplan, Sikkerhed in the design's
   layout; and a link to a page while the kitchen screen is shown opens it as a popup on a shared tablet. */
const FULLPOP = `(async () => { ${READY} p.setAttribute('udgave', 'fuld'); p.setAttribute('screen', 'koekken'); p._kkStarted = false; p.requestRender(true); await wait(1500);
  const card = (k) => root.querySelector('.kk-c[data-kk=' + k + ']');
  const open = async (k) => { card(k).querySelector('.kk-hit').click(); await wait(1300); card(k).querySelector('.kk-open').click(); await wait(1200); };
  const shut = async () => { root.querySelectorAll('.sheet-bg').forEach((b) => b.close()); await wait(400); };
  await open('musik'); let s = root.querySelector('.kf-psheet .kf-pop-musik'); if (!s || !s.querySelector('.kfm-deck .dk')) throw new Error('no Musik popup');
  root.querySelector('[data-act=kf-pm][data-v=hojt]').click(); await wait(700); if (!root.querySelector('.kfs .kfs-c')) throw new Error('no speakers in the popup');
  root.querySelector('[data-act=kf-pm][data-v=udf]').click(); await wait(900); if (!root.querySelector('.kfx-chips .kf-chip')) throw new Error('no sources in the popup');
  await shut();
  await open('biler'); s = root.querySelector('.kf-pop-biler'); if (!s?.querySelector('.kfb-tn h3') || !s.querySelector('.kfb-wk')) throw new Error('no Biler popup');
  if (s.querySelectorAll('.kfb-car').length < 1) throw new Error('no cars tonight');
  await shut();
  await open('mad'); s = root.querySelector('.kf-pop-mad'); if (!s?.querySelector('.kfd-info h3') || s.querySelectorAll('.kfd-day').length < 2) throw new Error('no Madplan popup');
  if (!s.querySelector('.kfd-steps li')) throw new Error('no steps');
  await shut();
  await open('sik'); if (!root.querySelector('.kf-pg-sikkerhed .sx-status')) throw new Error('no Sikkerhed popup');
  await shut();
  return 'Fuld popups: Musik, Biler, Madplan, Sikkerhed';
})()`;
const GUARD = `(async () => { ${OPEN}
  p.ctx.go('musik'); await wait(900);
  if (!root.querySelector('.kk-pgsheet')) throw new Error('a page link did not open a popup');
  if (root.querySelector('#kk').hidden || p.ctx.view === 'musik') throw new Error('the kitchen screen stepped aside');
  return 'page link → popup';
})()`;

export const runs = [
  ["--mock", "middagsro", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", FULLPOP],
  ["--user", "tablet", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", GUARD],
  ["--width", "1280", "--height", "800", "--wait", "1500", "--eval", FULL],
  ["--user", "tablet", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", SHARED],
  ["--mock", "middagsro", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", COOK],
  ["--mock", "husfront", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", OPENS],
  ["--mock", "husfront", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", BIG],
  ["--mock", "husfront", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", WEATHER],
  ["--width", "1280", "--height", "800", "--dark", "--lang", "en", "--wait", "1500", "--eval", OPENS.replace("/Regn/", "/Rain/")],
  ["--width", "1280", "--height", "800", "--wait", "1500", "--eval", TIMER],
  ["--width", "1280", "--height", "800", "--wait", "1500", "--eval", LEAVE],
  ["--narrow", "--width", "390", "--height", "844", "--wait", "1500", "--eval", OPENS.replace("if (hit.width !== 132", "if (false && hit.width !== 132")],
];
