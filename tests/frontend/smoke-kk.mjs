/* Smoke runs for Køkkenskærmen (0.75.0, hv-kokken.js): the layer over the panel on a tablet in the kitchen.
   Run alone: node tests/frontend/smoke.mjs --only kk */
const FE = "/custom_components/hverdagsro/frontend/";
const READY = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !window.__panel?.ctx?.data; i++) await wait(100); const p = window.__panel, root = p.shadowRoot, calls = p.hass.__calls;";
const OPEN = `${READY} p.setAttribute('screen', 'koekken'); p._kkStarted = false; p.requestRender(true); await wait(1200); const kk = root.querySelector('#kk'); if (!kk || kk.hidden) throw new Error('the kitchen screen did not open'); const card = (k) => root.querySelector('.kk-c[data-kk=' + k + ']');`;

/* It opens by itself with the screen attribute, covers the page (nothing of the page is drawn under it), shows the
   clock, the weather and a row of small cards. 0.78.0 (Let): no Næste, Kalender or Køkkenur, no + menu, and the small
   cards fit the screen without scrolling. */
const OPENS = `(async () => { ${OPEN}
  const keys = [...root.querySelectorAll('.kk-c')].map((c) => c.dataset.kk);
  for (const k of ['strom', 'appl', 'vejr', 'sik']) if (!keys.includes(k)) throw new Error('no card ' + k + ': ' + keys.join(','));
  for (const k of ['kal', 'ur', 'rut']) if (keys.includes(k)) throw new Error('Let shows ' + k);
  if (!/^(VEJR|WEATHER)$/.test(card('vejr').querySelector('.kk-eb').textContent.trim())) throw new Error('the weather card is called ' + card('vejr').querySelector('.kk-eb').textContent);
  if (!/\\d\\d[.:]\\d\\d/.test(root.querySelector('#kk-time').textContent)) throw new Error('no clock');
  if (!root.querySelector('.kk-wx .kk-wxh')) throw new Error('no weather strip');
  // 0.82.0: Let's weather strip is the popup's 24 hours in small (the temperature line and the hours)
  if (!p.hasAttribute('udgave') && !root.querySelector('.kk-wxm .kkm svg path')) throw new Error('no small 24-hour weather');
  if (getComputedStyle(root.querySelector('#main')).display !== 'none') throw new Error('the page is drawn under the kitchen screen');
  if (root.querySelector('#fab') && getComputedStyle(root.querySelector('#fab')).display !== 'none') throw new Error('a + menu in Let');
  if (root.querySelector('.kk-close')) throw new Error('a kiosk has a close button');
  const hit = root.querySelectorAll('.kk-c')[0].getBoundingClientRect(); if (hit.width < 96 || hit.width > 144 || Math.abs(hit.height - Math.round((hit.width * 196) / 144)) > 1) throw new Error('small card ' + hit.width + 'x' + hit.height);
  // 0.79.0: each small card has its drawing and its value; Musik's record player; the horizon; the house at the top
  for (const c of root.querySelectorAll('.kk-c')) if (!c.querySelector('.kk-s.kl2 .kl-art') || !c.querySelector('.kl-foot b')?.textContent.trim()) throw new Error('a small card without its face: ' + c.dataset.kk);
  if (card('musik') && !card('musik').querySelector('.kl-deck .dk')) throw new Error('Musik has no record player');
  if (!root.querySelector('.kl-hz')) throw new Error('no horizon under the cards');
  if (innerWidth > innerHeight && innerWidth > 700 && !kk.classList.contains('nohouse')) { const m = (root.querySelector('#kk-frame').style.transform.match(/translate\\(([-\\d.]+)px, ?([-\\d.]+)px\\)/) || []); if (!m[2] || Math.abs(+m[2] - Math.round(innerHeight * 82 / 800)) > 1) throw new Error('the house is not at the top: ' + m[2]); } if (innerWidth > innerHeight && innerWidth > 700) { if (Math.abs(innerHeight - 36 - hit.bottom) > 2) throw new Error('the cards do not stand 36 px from the bottom: ' + hit.bottom); }
  const cs = [...root.querySelectorAll('.kk-c')].map((c) => c.getBoundingClientRect()); if (innerWidth > 700 && (cs[0].left < 0 || cs[cs.length - 1].right > innerWidth)) throw new Error('the cards do not fit: ' + cs[0].left + '–' + cs[cs.length - 1].right);
  return keys.length + ' cards: ' + keys.join(',');
})()`;

/* A tap makes a card big (440 × 360) with its Åbn; a swipe moves to the next card; a tap on the house makes it small. */
const BIG = `(async () => { ${OPEN}
  card('strom').querySelector('.kk-hit').click(); await wait(900);
  const r = card('strom').getBoundingClientRect(); if (Math.round(r.width) !== 440 || Math.round(r.height) !== 360) throw new Error('big card ' + r.width + 'x' + r.height);
  if (!card('strom').querySelector('.kk-pb i, .kl-sb .ep-bar')) throw new Error('no price bars');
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
const TIMER = `(async () => { ${READY} p.setAttribute('udgave', 'fuld'); ${OPEN.replace(READY, "")} localStorage.removeItem('hverdagsro-kk-timer');
  card('ur').querySelector('.kk-hit').click(); await wait(900);
  card('ur').querySelector('[data-act=kf-tnew][data-m="5"]').click(); await wait(400);
  if (!JSON.parse(localStorage.getItem('hverdagsro-kk-timer') || '[]').length) throw new Error('no timer');
  localStorage.setItem('hverdagsro-kk-timer', JSON.stringify([{ id: 'x', end: Date.now() - 1000, len: 60, name: 'Æg' }])); await wait(1500);
  if (!root.querySelector('.kk-c.big[data-kk=ur]')) throw new Error('a timer that is done does not ring');
  localStorage.removeItem('hverdagsro-kk-timer');
  p.removeAttribute('udgave');
  return 'timer started, rang';
})()`;

/* 0.80.0: in Let, Åbn on Musik opens the big popup with three tabs (no card leaves the kitchen screen any more); Luk
   closes the kitchen screen outside a kiosk. */
const LEAVE = `(async () => { ${READY}
  const K = await import('${FE}hv-kokken.js'); K.open(p.ctx); await wait(900);
  if (!root.querySelector('.kk-close')) throw new Error('no Luk outside a kiosk');
  root.querySelector('.kk-c[data-kk=musik] .kk-hit').click(); await wait(900); root.querySelector('.kk-c[data-kk=musik] .kk-open').click(); await wait(1200);
  if (root.querySelector('#kk').hidden) throw new Error('the kitchen screen stepped aside');
  const s = root.querySelector('.kf-psheet.kl-still .kf-pop-musik'); if (!s) throw new Error('no still Musik popup');
  if (s.querySelectorAll('.kf-ptabs button').length !== 3) throw new Error('not three tabs');
  // 0.82.2: the song's time moves every second while the popup is open
  { const tm = () => s.querySelector('.kfm-time span')?.textContent; const t0 = tm(); if (t0) { await wait(2200); if (tm() === t0) throw new Error('the time stands still: ' + t0); } }
  // 0.82.0: the pill holds all three tabs, and the speaker to control is picked above the record player
  const pill = s.querySelector('.kf-ptabs').getBoundingClientRect(), lastTab = [...s.querySelectorAll('.kf-ptabs button')].pop().getBoundingClientRect();
  if (lastTab.right > pill.right + 1 || lastTab.left < pill.left) throw new Error('a tab outside its pill: ' + lastTab.right + ' > ' + pill.right);
  const zs = s.querySelector('.kfm2 > .kf-zs'), deckEl = s.querySelector('.kfm-main .kfm-deck'); if (!zs || !deckEl || zs.getBoundingClientRect().bottom > deckEl.getBoundingClientRect().top) throw new Error('the speakers are not above the player');
  root.querySelector('[data-act=kf-pm][data-v=hojt]').click(); await wait(700); if (!root.querySelector('.kfs .kfs-c')) throw new Error('no speakers tab');
  const pick = [...root.querySelectorAll('.kfs .kfs-c:not(.cur) .kfs-pick')][0]; if (!pick) throw new Error('a speaker card cannot be picked');
  pick.click(); await wait(700); if (root.querySelector('.kfs .kfs-c.cur .kfs-pick')?.dataset.id !== pick.dataset.id) throw new Error('the picked speaker is not controlled');
  if (root.querySelector('.kfs-g')) throw new Error('"Med i gruppen" is still there');
  root.querySelectorAll('.sheet-bg').forEach((b) => b.close()); await wait(400);
  root.querySelector('.kk-close').click(); await wait(500); if (K.isOpen()) throw new Error('not closed');
  return 'musik popup with tabs, closed';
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
  p.ctx.go('musik'); await wait(1200);
  const sh = root.querySelector('.kk-pgsheet'); if (!sh) throw new Error('no popup');
  if (root.querySelector('#kk').hidden) throw new Error('the kitchen screen stepped aside');
  if (!sh.querySelector('#kk-pg').textContent.trim()) throw new Error('an empty popup');
  root.querySelectorAll('.sheet-bg').forEach((b) => b.close()); await wait(300);
  return 'popups: ' + sh.querySelector('h2').textContent;
})()`;

/* 0.80.0: Let's big cards (Biler like EV Planner, I aften like Middagsro) and its popups: Biler and Madplan as in
   Fuld but still, Sikkerhed in groups with the alarm, Rum with a room's lamps, its moods and a slider. */
const LET = `(async () => { ${OPEN}
  const big = async (k) => { card(k).querySelector('.kk-hit').click(); await wait(900); return card(k); };
  const pop = async (k) => { await big(k); card(k).querySelector('.kk-open').click(); await wait(1200); const s = root.querySelector('.sheet.kf-psheet.kl-still'); if (!s) throw new Error(k + ': no still popup'); return s; };
  const shut = async () => { root.querySelectorAll('.sheet-bg').forEach((b) => b.close()); await wait(400); };
  let c = await big('biler'); if (!c.querySelector('.kl-bb .kl-bc') || !c.querySelector('.kl-bbars i')) throw new Error('no EV Planner big card');
  if (c.querySelector('[data-act=kl-evmode]')) throw new Error('Smart / Lad nu still on the big card');
  c.querySelector('.kl-bc[data-act=kk-car]').click(); await wait(1200);
  const cs = root.querySelector('.sheet.cp-sheet.cp-no3d'); if (!cs) throw new Error('no car popup');
  if (cs.querySelector('canvas.cp-canvas')) throw new Error('a 3D car in the kitchen');
  // 0.82.0: a car's photo fits its stage, also a tall one
  const box = cs.querySelector('#cp-car'); box.innerHTML = '<img class="cp-photo" src="data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="900"/>') + '">'; await wait(300);
  const ir = box.querySelector('img').getBoundingClientRect(), sr = cs.querySelector('.cp-stage').getBoundingClientRect();
  if (ir.top < sr.top - 1 || ir.bottom > sr.bottom + 1 || Math.abs((ir.left + ir.right) / 2 - (sr.left + sr.right) / 2) > 2) throw new Error('the car photo is outside its stage');
  await shut();
  let s = await pop('biler'); if (!s.querySelector('.kfb-tn h3') || !s.querySelector('.kfb-wk')) throw new Error('no Biler popup');
  await shut();
  c = await big('mad'); if (!c.querySelector('.kl-mb .kl-mbt')?.textContent.trim() || c.querySelectorAll('.kl-mwd').length < 2) throw new Error('no Middagsro big card');
  s = await pop('mad'); if (!s.querySelector('.kfd.more') || !s.querySelector('.kfd-x .kfd-xb')) throw new Error('no Madplan popup with shopping');
  await shut();
  // 0.81.0: Strøm's big card is the Elpriser popup's top; Apparater's popup has the active one and every appliance
  c = await big('strom'); if (!c.querySelector('.kl-sb .ep-hero .ep-bar') || !c.querySelector('.kl-sb .ep-pair')) throw new Error('no price hero on the big Strøm card');
  s = await pop('appl'); if (!s.querySelector('.kl-ap-l .kl-ap-t b') || s.querySelectorAll('.kl-ap-r .ap2-tile').length < 3) throw new Error('no Apparater popup with tiles');
  // 0.82.1: an appliance in an area the house has no room for counts as near only by the house's own room types,
  // never by a type guessed from the area's name ("Værksted" is not the utility room)
  { const A = await import('${FE}hv-apphouse.js'), h = p.hass, now = new Date().toISOString(), keep = p.ctx.data.appliances;
    h.areas.ws = { area_id: 'ws', name: 'Værksted' }; h.states['climate.ws'] = { entity_id: 'climate.ws', state: 'heat', attributes: { hvac_action: 'heating' }, last_changed: now, last_updated: now };
    h.entities['climate.ws'] = { entity_id: 'climate.ws', area_id: 'ws' }; h.areas.pt = { area_id: 'pt', name: 'Viktualierum' }; h.states['sensor.pt'] = { ...h.states['climate.ws'], entity_id: 'sensor.pt' }; h.entities['sensor.pt'] = { entity_id: 'sensor.pt', area_id: 'pt' };
    p.ctx.data.appliances = [...keep, { id: 'ws-hp', name: 'Varmepumpe', kind: 'heatpump', entity: 'climate.ws' }, { id: 'pt-af', name: 'Airfryer', kind: 'airfryer', entity: 'sensor.pt' }];
    const near = A.kitchenAppliances(p.ctx, null).nearIds; p.ctx.data.appliances = keep; for (const x of ['ws', 'pt']) delete h.areas[x]; for (const e of ['climate.ws', 'sensor.pt']) { delete h.states[e]; delete h.entities[e]; }
    if (near.has('ws-hp')) throw new Error('an appliance in Værksted counts as the utility room'); if (!near.has('pt-af')) throw new Error('the pantry is not part of the kitchen'); if (!near.size) throw new Error('no appliance near the kitchen'); }
  // 0.82.0: the appliance is picked on the right and shown on the left (no chips, no other popup)
  if (s.querySelector('.kl-achips')) throw new Error('chips on the left');
  const tile = [...s.querySelectorAll('.kl-ap-r .ap2-tile[data-act=kl-asel]')].find((x) => x.getAttribute('aria-current') !== 'true'); if (!tile) throw new Error('the tiles do not pick');
  tile.click(); await wait(500); if (root.querySelector('.apb-sheet')) throw new Error('a tile opened its own popup');
  if (root.querySelector('.kl-ap-r .ap2-tile[aria-current=true]')?.dataset.id !== tile.dataset.id) throw new Error('the picked appliance is not shown');
  await shut();
  // Indkøb in Middagsro's way: the list by aisle, search the shop and add a product
  c = await big('mad'); c.querySelector('[data-act=kf-shop]').click(); await wait(1200);
  s = root.querySelector('.sheet .kl-shop'); if (!s || !s.querySelector('.kl-shg .kl-shr')) throw new Error('no Indkøb popup');
  const inp = s.querySelector('.kl-shq input'); inp.value = 'kaf'; inp.dispatchEvent(new Event('input', { bubbles: true, composed: true })); await wait(900);
  const hit = root.querySelector('.kl-shop [data-act=kl-shpick]'); if (!hit) throw new Error('no search hits');
  hit.click(); await wait(500); if (!calls.some((x) => x.type === 'middagsro/list/add' && x.product_id)) throw new Error('the product was not added');
  await shut();
  // Sikkerhed: the big card has the alarm and the camera button; the popup has icon tiles, and a camera opens one at a time
  c = await big('sik'); if (!c.querySelector('.kl-sbg .kl-sec-ring') || !c.querySelector('.kl-sbg [data-act=kl-cam]')) throw new Error('no Sikkerhed big card');
  s = await pop('sik'); if (!s.querySelector('.kl-sec .kl-sec-ring') || !s.querySelector('.kl-sis .kl-si')) throw new Error('no Sikkerhed popup');
  if (s.querySelector('.sec-plan, svg.iso')) throw new Error('a plan in Let');
  s.querySelector('.kl-cams [data-act=kl-cam]').click(); await wait(400); if (!root.querySelector('.kl-camv')) throw new Error('the camera did not open');
  if (s.querySelector('.kl-sis')) throw new Error('the tiles and the camera at once');
  await shut();
  c = await big('rum'); if (c.querySelectorAll('.kl-rbig .kl-rb').length < 1 || !c.querySelector('.kl-rbig input[data-in=kl-rbri]')) throw new Error('no Rum big card');
  s = await pop('rum'); if (!s.querySelector('.kl-rm .kl-lt') || !s.querySelector('input[data-in=kl-rbri]')) throw new Error('no Rum popup');
  const before = calls.length; s.querySelector('[data-act=kl-lamp]').click(); await wait(400);
  if (!calls.slice(before).some((x) => x.type === 'call_service' && x.domain === 'homeassistant')) throw new Error('the lamp was not switched');
  const rs = s.querySelectorAll('[data-act=kl-rsel]'); if (rs.length > 1) { rs[1].click(); await wait(400); if (!root.querySelector('[data-act=kl-rsel].on')) throw new Error('room not chosen'); }
  // 0.82.0: every room fits the popup without scrolling
  for (let i = 0; i < root.querySelectorAll('[data-act=kl-rsel]').length; i++) {
    root.querySelectorAll('[data-act=kl-rsel]')[i].click(); await wait(250);
    const l = root.querySelector('.kl-rm-l'), r = root.querySelector('.kl-rm-r');
    if (r.scrollHeight > r.clientHeight + 1 || l.lastElementChild.getBoundingClientRect().bottom > l.getBoundingClientRect().bottom + 1) throw new Error('a room needs scrolling: ' + root.querySelector('[data-act=kl-rsel].on').textContent);
  }
  await shut();
  return 'Let: big Strøm, Biler, I aften, Sikkerhed and Rum; popups apparater, biler, mad, indkøb, sikkerhed, rum';
})()`;

/* 0.78.0: Musik plays in the screen's own room: Fully Kiosk's device id → its device's area, else ?rum= (kept on the
   device); never a TV. */
const HERE = `(async () => { ${READY}
  window.fully = { getDeviceId: () => 'tab-1' };
  p.hass.devices = { ...(p.hass.devices || {}), 'dev-tab': { id: 'dev-tab', name: 'Tablet', identifiers: [['fully_kiosk', 'tab-1']], area_id: 'ida' } };
  ${OPEN.replace(READY, "")}
  const who = () => { card('musik').querySelector('.kk-hit').click(); return wait(800).then(() => card('musik').querySelector('.kk-mut small').textContent); };
  const a = await who(); if (!a.includes(p.ctx.name('media_player.ida'))) throw new Error('Fully: ' + a);
  root.querySelector('.kk-bg').click(); await wait(500);
  delete window.fully; localStorage.setItem('hverdagsro-screen-area', 'stue'); p.requestRender(true); await wait(800);
  const b = await who(); if (b.includes(p.ctx.name('media_player.tv_stue')) && !b.includes(p.ctx.name('media_player.stue'))) throw new Error('a TV: ' + b);
  localStorage.removeItem('hverdagsro-screen-area');
  return 'speakers here: ' + a + ' | ' + b;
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

/* 0.83.0: the pin. After two minutes without a touch a kiosk makes the big card small and closes popups, unless they
   are pinned (the clock is moved on to get there). */
const PIN = `(async () => { ${OPEN}
  const real = Date.now, later = () => { const d = real() + 125e3; Date.now = () => d; }, back = () => (Date.now = real);
  card('rum').querySelector('.kk-hit').click(); await wait(900);
  const pin = card('rum').querySelector('.kk-pin'); if (!pin) throw new Error('no pin on the big card');
  if (+getComputedStyle(pin).opacity > 0.5) throw new Error('the pin is not faint');
  pin.click(); await wait(400); if (!card('rum').querySelector('.kk-pin.on')) throw new Error('the card is not pinned');
  card('rum').querySelector('.kk-open').click(); await wait(1500);
  const sp = root.querySelector('.sheet-bg .kk-spin'); if (!sp) throw new Error('no pin on the popup');
  sp.click(); await wait(200);
  later(); await wait(1600); back();
  if (!root.querySelector('.sheet-bg')) throw new Error('the pinned popup closed by itself');
  if (!root.querySelector('.kk-c.big[data-kk=rum]')) throw new Error('the pinned card went small');
  root.querySelector('.sheet-bg .kk-spin').click(); card('rum').querySelector('.kk-pin').click(); await wait(400);
  later(); await wait(1600); back();
  if (root.querySelector('.sheet-bg')) throw new Error('the popup stays without its pin');
  if (root.querySelector('.kk-c.big')) throw new Error('the card stays big without its pin');
  return 'pinned card and popup stay; unpinned they close';
})()`;

/* 0.84.0: the occasion as on Hjem: its figures over the house and its chip under the date (a preview makes it
   Halloween whatever the date). */
const OCC = `(async () => { ${READY} p._preview = 'halloween'; ${OPEN.replace(READY, '')}
  await wait(600);
  if (!root.querySelector('#kk-occ .hfx-witch')) throw new Error('no witch over the house');
  if (root.querySelector('#kk-occ .hfx-moon')) throw new Error('the moon stands in front of the house');
  if (!/alloween/.test(root.querySelector('.kk-clock .kk-dchip')?.textContent || '')) throw new Error('no occasion under the date');
  // 0.84.1: the figures fly in the sky behind the house, and wait out of sight
  if (root.querySelector('#kk-occ').nextElementSibling?.className !== 'kk-house') throw new Error('the figures are not behind the house');
  p._preview = 'jul'; p._decorKey = ''; p.requestRender(true); await wait(1500);
  const sa = root.querySelector('#kk-occ .hfx-santa'); if (!sa) throw new Error('no Santa');
  sa.style.animationDelay = '-60s'; await wait(100);
  const far = Math.max(...[...sa.querySelectorAll('svg, .hfx-glow')].map((x) => x.getBoundingClientRect().right));
  if (far > 0) throw new Error('Santa peeks in while he waits: ' + far);
  if (!/alloween|ul/.test(root.querySelector('.kk-clock .kk-dchip')?.textContent || '')) throw new Error('no occasion');

  p._preview = ''; p._decorKey = ''; p.requestRender(true); await wait(1500);
  return 'the occasion: ' + root.querySelector('.kk-clock .kk-dchip')?.textContent;
})()`;

/* 0.91.9: the New Year's fireworks after dark, on the kitchen screen (its still sky) and on Hjem; by day only on New
   Year's Eve (0.91.10; hv-husfront-sky.js, nytaar && (dark > 0.4 || newYearsEve())). Run with motion on: a device that
   asks for less motion has no fireworks. */
const NYFW = `(async () => { ${READY}
  const sun = (el) => { p.hass.states['sun.sun'] = { ...p.hass.states['sun.sun'], attributes: { ...(p.hass.states['sun.sun']?.attributes || {}), elevation: el } }; };
  sun(-20); p._preview = 'nytaar'; p._decorKey = ''; ${OPEN.replace(READY, '')}
  await wait(800);
  const fw = () => [...root.querySelectorAll('#kk-occ .hfx-fw')];
  if (fw().length < 3) throw new Error('no New Year fireworks on the kitchen screen: ' + fw().length);
  if (root.querySelector('#kk-occ').nextElementSibling?.className !== 'kk-house') throw new Error('the fireworks are not in the sky behind the house');
  if (getComputedStyle(fw()[0]).display === 'none') throw new Error('the fireworks are hidden');
  let lit = 0; for (let i = 0; i < 16 && !lit; i++) { await wait(300); lit = root.querySelectorAll('#kk-occ .hfx-fw span i').length && [...root.querySelectorAll('#kk-occ .hfx-fw span i')].filter((x) => +getComputedStyle(x, '::before').opacity > 0.3).length; }
  if (!lit) throw new Error('the fireworks never burst');
  const r = fw()[0].getBoundingClientRect(); if (r.left < 0 || r.left > innerWidth || r.top < 0 || r.top > innerHeight) throw new Error('the fireworks are off the screen');
  if (fw()[0].classList.contains('day')) throw new Error('night fireworks drawn as by day');
  sun(8); p.requestRender(true); await wait(900);
  // 0.91.10: on New Year's Eve all day, in deeper colours; on another day none by day
  const eve = new Date().getMonth() === 11 && new Date().getDate() === 31;
  if (eve ? !(fw().length >= 3 && fw()[0].classList.contains('day')) : fw().length) throw new Error('fireworks by day: ' + fw().length);
  p._preview = ''; p._decorKey = ''; p.requestRender(true);
  return 'New Year fireworks on the kitchen screen: after dark, and by day only on New Years Eve';
})()`;

/* the same fireworks on Hjem's house top */
const NYFWH = `(async () => { ${READY}
  p.hass.states['sun.sun'] = { ...p.hass.states['sun.sun'], attributes: { ...(p.hass.states['sun.sun']?.attributes || {}), elevation: -20 } };
  p._preview = 'nytaar'; p._decorKey = ''; p.requestRender(true); await wait(1500);
  const hf = root.querySelectorAll('#hf-fall .hfx-fw').length;
  if (hf < 3) throw new Error('no New Year fireworks on Hjem: ' + hf);
  return 'New Year fireworks on Hjem: ' + hf;
})()`;

// 0.88.0: the dishwasher on the big card has Start nu (Eco), Start billigst (Eco) and Quick (Hurtig 45° now)
const DISH = `(async () => { ${OPEN}
  root.querySelector('[data-act=kk-focus][data-k=appl]').click(); await wait(900);
  const pick = root.querySelector('[data-act=kk-apick][data-id=opvask]'); if (pick) { pick.click(); await wait(800); }
  const bs = [...root.querySelectorAll('.kk-dbtns .kk-db')]; if (bs.length < 2) throw new Error(bs.length + ' dishwasher buttons');
  const q = root.querySelector('.kk-dbtns [data-v=quick]'); if (!q) throw new Error('no Quick');
  const before = calls.length; q.click(); await wait(800);
  const sent = calls.slice(before).find((c) => c.domain === 'home_connect' && c.service === 'set_program_and_options');
  if (!sent || !/quick_45/.test(sent.data.program)) throw new Error('Quick did not start Hurtig 45°: ' + JSON.stringify(sent));
  const n = root.querySelector('.kk-dbtns [data-v=now]'); if (n) { const b2 = calls.length; n.click(); await wait(800); const s2 = calls.slice(b2).find((c) => c.service === 'set_program_and_options'); if (!s2 || !/eco/.test(s2.data.program)) throw new Error('Start nu did not start Eco'); }
  return 'dishwasher: ' + bs.map((b) => b.dataset.v).join(', ');
})()`;
// 0.89.2: the coffee machine's big card: on → Latte, Kaffe, Sluk; off → Tænd
const COFFEE = `(async () => { ${OPEN}
  root.querySelector('[data-act=kk-focus][data-k=appl]').click(); await wait(900);
  const pick = root.querySelector('[data-act=kk-apick][data-id=kaffe]'); if (pick) { pick.click(); await wait(800); }
  const vs = () => [...root.querySelectorAll('.kk-dbtns [data-act=kk-coffee]')].map((b) => b.dataset.v).join(',');
  if (vs() !== 'latte,coffee,off') throw new Error('coffee buttons when on: ' + vs());
  let before = calls.length; root.querySelector('.kk-dbtns [data-v=latte]').click(); await wait(800);
  const sent = calls.slice(before).find((c) => c.domain === 'home_connect' && c.service === 'set_program_and_options');
  if (!sent || !/latte/.test(sent.data.program)) throw new Error('Latte did not start: ' + JSON.stringify(sent));
  before = calls.length; root.querySelector('.kk-dbtns [data-v=off]').click(); await wait(600);
  if (!calls.slice(before).some((c) => c.domain === 'switch' && c.service === 'turn_off' && c.data.entity_id === 'switch.kaffemaskine_power')) throw new Error('Sluk did not turn it off');
  p.hass.states['switch.kaffemaskine_power'] = { ...p.hass.states['switch.kaffemaskine_power'], state: 'off' }; p.hass = { ...p.hass }; await wait(900);
  if (vs() !== 'on') throw new Error('coffee buttons when off: ' + vs());
  return 'coffee: ok';
})()`;
// 0.90.0: the other appliances' buttons on the big card (robot vacuum, washer, dryer, oven, hob, EV charger)
const ABTN = `(async () => { ${READY}
  const B = await import('${FE}hv-applbtns.js'), A = await import('${FE}hv-appliances.js'), ctx = p.ctx;
  const ap = (id) => ctx.data.appliances.find((x) => x.id === id);
  const set = (id, state, attrs) => { p.hass.states[id] = { ...(p.hass.states[id] || { entity_id: id, attributes: {} }), state, attributes: { ...(p.hass.states[id]?.attributes || {}), ...(attrs || {}) } }; p.hass = { ...p.hass }; };
  const box = document.createElement('div');
  const html = (id) => { box.innerHTML = B.applButtons(ctx, ap(id), A.status(ctx, ap(id))); return box; };
  const vs = (id) => [...html(id).querySelectorAll('[data-act=kk-ab]')].map((b) => b.dataset.v).join(',');
  const press = async (id, v) => { const b = [...html(id).querySelectorAll('[data-act=kk-ab]')].find((x) => x.dataset.v === v); if (!b) throw new Error(id + ': no ' + v); const n = calls.length; await B.applPress(ctx, b); await wait(200); return calls.slice(n); };
  // the robot vacuum: its favourites, the kitchen by default, and Når I går
  set('vacuum.robotstovsuger', 'docked', { favorites: [{ id: 'f1', name: 'Støvsug overalt' }, { id: 'f2', name: 'Køkken' }, { id: 'f3', name: 'Elmer' }] });
  if (vs('robot') !== 'vall,vroom,vleave') throw new Error('robot: ' + vs('robot'));
  if (!/Køkken nu/.test(html('robot').textContent)) throw new Error('the room is not the kitchen');
  let c = await press('robot', 'vall'); if (!c.some((x) => x.domain === 'roomba_plus' && x.service === 'run_favorite' && x.data.favorite_id === 'f1')) throw new Error('Hele huset did not run the favourite: ' + JSON.stringify(c));
  c = await press('robot', 'vleave'); if (!c.some((x) => x.type === 'hverdagsro/appliance/plan' && x.mode === 'leave' && x.program === 'fav:f1')) throw new Error('Når I går was not stored: ' + JSON.stringify(c));
  if (!/vleave-off/.test(vs('robot'))) throw new Error('Når I går is not shown as waiting');
  await press('robot', 'vleave-off'); if (/vleave-off/.test(vs('robot'))) throw new Error('Når I går was not cancelled');
  set('vacuum.robotstovsuger', 'cleaning'); if (vs('robot') !== 'vpause,vhome') throw new Error('robot running: ' + vs('robot'));
  set('vacuum.robotstovsuger', 'docked', { bin_full: true }); if (vs('robot') !== 'vleave' || !html('robot').querySelector('.kk-dnote')) throw new Error('a full bin: ' + vs('robot'));
  // the dryer runs: Pause and Stop
  if (!/^pause/.test(vs('torre')) || !/stop/.test(vs('torre'))) throw new Error('dryer running: ' + vs('torre'));
  c = await press('torre', 'pause'); if (!c.some((x) => x.domain === 'button' && x.service === 'press' && /pause/.test(x.data.entity_id))) throw new Error('Pause did nothing');
  // the dryer stands still with remote start: cupboard dry now, iron dry
  set('sensor.torretumbler_operation_state', 'ready'); set('binary_sensor.torretumbler_remote_start', 'on');
  if (!/^now/.test(vs('torre')) || !/alt$/.test(vs('torre'))) throw new Error('dryer idle: ' + vs('torre'));
  c = await press('torre', 'alt'); const d = c.find((x) => x.domain === 'home_connect');
  if (!d || !/iron_dry/.test(d.data.laundry_care_dryer_option_drying_target || '')) throw new Error('Strygetørt did not send iron dry: ' + JSON.stringify(d));
  // the oven: remote start off says so; on: hot air 180°
  if (vs('ovn') !== '' || !html('ovn').querySelector('.kk-dnote')) throw new Error('oven without remote start: ' + vs('ovn'));
  set('binary_sensor.ovn_remote_start', 'on'); if (!/o180/.test(vs('ovn'))) throw new Error('oven: ' + vs('ovn'));
  c = await press('ovn', 'o180'); const o = c.find((x) => x.domain === 'home_connect');
  if (!o || o.data.cooking_oven_option_setpoint_temperature !== 180 || !/hot_air/.test(o.data.program)) throw new Error('Varmluft 180° sent: ' + JSON.stringify(o));
  return 'buttons: ok';
})()`;

// 0.85.0: Apparater on the kitchen screen: the big card shows the one picked below (active ones first), the popup has
// all of the board on its left (no Mere, no other popup), and the coffee machine keeps its body in the small card
const APPL = `(async () => { ${OPEN}
  const L = await import('${FE}hv-kokken-let.js');
  if (!/kl-appl framed/.test(L.lAppl('<div style="--sh:230px"></div>', 120, true))) throw new Error('the coffee machine is not framed');
  root.querySelector('[data-act=kk-focus][data-k=appl]').click(); await wait(900);
  const minis = [...root.querySelectorAll('[data-act=kk-apick]')]; if (minis.length < 3) throw new Error(minis.length + ' small appliances on the big card');
  if (root.querySelector('[data-act=kk-board]')) throw new Error('a small appliance opens its own board');
  const want = minis[1].dataset.id; minis[1].click(); await wait(800);
  const after = [...root.querySelectorAll('[data-act=kk-apick]')].map((x) => x.dataset.id);
  if (after.includes(want)) throw new Error('the picked appliance is still small'); if (after.length < 3) throw new Error('the big card lost its small ones');
  root.querySelector('[data-act=kk-open][data-k=appl]').click(); await wait(1500);
  const s = root.querySelector('.sheet .kl-ap'); if (!s) throw new Error('no Apparater popup');
  if (s.querySelector('.kl-ap-r .ap2-tile[aria-current=true]')?.dataset.id !== want) throw new Error('the popup does not open on the big one');
  if (s.querySelector('.kl-amore, [data-act=ap-open]')) throw new Error('there is still a Mere');
  const dish = [...s.querySelectorAll('.kl-ap-r .ap2-tile[data-act=kl-asel]')].find((x) => /Opvask/.test(x.textContent)); if (!dish) throw new Error('no dishwasher tile');
  dish.click(); await wait(900);
  const left = root.querySelector('.sheet .kl-ap-l'); if (left.dataset.appl !== dish.dataset.id) throw new Error('the left side is not the dishwasher');
  const chips = left.querySelectorAll('.kl-ap-live .apb-set .apb-c'); if (chips.length < 3) throw new Error(chips.length + ' programme chips on the left');
  if (!left.querySelector('.kl-ap-live .apb-ctl .apb-b')) throw new Error('no buttons on the left');
  if (root.querySelector('.apb-sheet')) throw new Error('the board opened');
  const before = calls.length; [...chips].find((c) => !c.classList.contains('on'))?.click(); await wait(500);
  if (!calls.slice(before).some((c) => c.service === 'select_option')) throw new Error('a programme chip does nothing');
  if (getComputedStyle(left).overflowY !== 'auto') throw new Error('the left side does not scroll');
  return 'Apparater: big card picks, popup has ' + chips.length + ' programmes and no Mere';
})()`;

// 0.85.1: Udforsk in Musik's popup has a search in Spotify; a hit plays and goes back to Afspiller
const SPQ = `(async () => { ${OPEN}
  root.querySelector('[data-act=kk-focus][data-k=musik]').click(); await wait(700);
  root.querySelector('[data-act=kk-open][data-k=musik]').click(); await wait(900);
  root.querySelector('[data-act=kf-pm][data-v=udf]').click(); await wait(700);
  const i = root.querySelector('.sheet .kfx-q input'); if (!i) throw new Error('no search field in Udforsk');
  i.focus(); i.value = 'abba'; i.dispatchEvent(new Event('input', { bubbles: true, composed: true })); await wait(1500);
  if (root.activeElement !== root.querySelector('.sheet .kfx-q input')) throw new Error('the field lost the focus');
  const hits = root.querySelectorAll('.sheet #kfx-res [data-act=kf-qplay]'); if (!hits.length) throw new Error('no hits');
  hits[0].click(); await wait(1200);
  if (root.querySelector('[data-act=kf-pm][data-v=spil]')?.getAttribute('aria-pressed') !== 'true') throw new Error('a hit did not play: ' + JSON.stringify(calls.slice(-3)) + ' ' + (root.querySelector('.toast, .hv-toast')?.textContent || ''));
  return hits.length + ' hits in Spotify';
})()`;

/* 0.90.2: a picture that cannot be fetched is hidden on the kitchen screen (no broken-picture icon) */
const BROKEN = `(async () => { ${OPEN}
  const im = document.createElement('img'); im.src = '/nope/missing.png'; im.alt = 'x'; im.style.cssText = 'position:absolute;left:0;top:0;width:40px;height:40px';
  kk.appendChild(im); await wait(800);
  if (im.style.display !== 'none' || im.dataset.kkBroken !== '1') throw new Error('the broken picture was not hidden');
  return 'broken picture hidden';
})()`;

export const runs = [
  ["--width", "1280", "--height", "800", "--wait", "1500", "--eval", BROKEN],
  ["--width", "1280", "--height", "800", "--wait", "1500", "--eval", SPQ],
  ["--mock", "appl", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", APPL],
  ["--mock", "appl", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", DISH],
  ["--mock", "appl", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", COFFEE],
  ["--mock", "appl", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", ABTN],
  ["--mock", "husfront", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", OCC],
  ["--mock", "husfront", "--user", "tablet", "--motion", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", NYFW],
  ["--mock", "husfront", "--view", "hjem", "--motion", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", NYFWH],
  ["--width", "1280", "--height", "800", "--wait", "1500", "--eval", PIN],
  ["--mock", "middagsro", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", FULLPOP],
  ["--user", "tablet", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", GUARD],
  ["--width", "1280", "--height", "800", "--wait", "1500", "--eval", FULL],
  ["--user", "tablet", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", SHARED],
  ["--mock", "middagsro", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", LET],
  ["--width", "1280", "--height", "800", "--wait", "1500", "--eval", HERE],
  ["--mock", "middagsro", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", COOK],
  ["--mock", "husfront", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", OPENS],
  ["--mock", "husfront", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", BIG],
  ["--mock", "husfront", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", WEATHER],
  ["--width", "1280", "--height", "800", "--dark", "--lang", "en", "--wait", "1500", "--eval", OPENS.replace("/Regn/", "/Rain/")],
  ["--width", "1280", "--height", "800", "--wait", "1500", "--eval", TIMER],
  ["--width", "1280", "--height", "800", "--wait", "1500", "--eval", LEAVE],
  ["--narrow", "--width", "390", "--height", "844", "--wait", "1500", "--eval", OPENS.replace("if (hit.width !== 132", "if (false && hit.width !== 132")],
];
