/* Smoke runs for Beskedcentralen (0.93.0, hv-beskeder.js): Familieindstillinger › Beskeder with the log, the kinds on
   Mig, and the house's messages on the kitchen screen. Generic test data only.
   Run alone: node tests/frontend/smoke.mjs --only besked */
const READY = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !window.__panel?.ctx?.data; i++) await wait(100); const p = window.__panel, root = p.shadowRoot, ctx = p.ctx, calls = p.hass.__calls;";
/* what the server would send: two open house messages, a log of the day and what was learned */
const SEED = `{
  const now = new Date(), ago = (m) => new Date(now.getTime() - m * 60000).toISOString();
  const msgs = {
    house: [
      { id: 'a1', kind: 'waste', title: 'Skrald i morgen', message: 'Restaffald tømmes i morgen. Stil den ud.', icon: 'mdi:delete', color: '#2E9E55', level: 'active', at: ago(20), actions: [{ i: 0, t: 'Stillet ud' }] },
      { id: 'a2', kind: 'garage_left', title: 'Garagen står åben', message: 'Bilen kørte kl. 8.12.', icon: 'mdi:garage-open-variant', color: '#F08A3A', level: 'time-sensitive', at: ago(5), actions: [{ i: 0, t: 'Luk' }, { i: 1, t: 'Lad stå' }] },
    ],
    log: [
      { at: ago(300), k: 'morning', t: 'God morgen', m: 'Let skyet, 4–9°', st: 'sendt', to: ['Anna'], lv: 'passive' },
      { at: ago(200), k: 'mission', t: 'Missioner', m: 'Ida har klaret Red seng', st: 'holdt', to: ['Anna'] },
      { at: ago(60), k: 'garage_left', t: 'Garagen står åben', m: 'Bilen kørte kl. 8.12.', st: 'sendt', to: ['Anna'], lv: 'time-sensitive' },
      { at: ago(55), k: 'garage_left', t: 'Garagen står åben', m: 'Luk', st: 'trykket', by: 'Anna' },
      { at: ago(54), k: 'garage_left', t: 'Garagen står åben', m: 'Bilen kørte kl. 8.12.', st: 'løst' },
    ],
    learned: { anna: { sleep: '22:55', wake: '06:40' } },
    night_at: '22:35',
  };
  p.hass.__store.msgs = msgs;
  p.hass.__store.family = p.hass.__store.family.map((m) => (m.id === 'anna' ? { ...m, notify: 'notify.mobile_app_anna' } : m));
  ctx.data.msgs = JSON.parse(JSON.stringify(msgs));
  ctx.data.family = JSON.parse(JSON.stringify(p.hass.__store.family));
  ctx.render(true); await wait(500); }`;

/* The tab: the phones with what was learned and Prøv, the evening message (learned time), the morning, the limit,
   escalation, doors and windows, cars, and the log newest first with its days; the ? opens its help; a toggle saves. */
const SETTINGS = `(async () => { ${READY} ${SEED}
  ctx.go('indstillinger:beskeder'); await wait(600);
  const card = root.querySelector('.bkc'); if (!card || !card.offsetHeight) throw new Error('no Beskeder card');
  if (!/seng ca\\. 22\\.55/.test(card.querySelector('.bk-ph').textContent)) throw new Error('the learned times: ' + card.querySelector('.bk-ph').textContent);
  if (!/22\\.35/.test(card.textContent)) throw new Error('the learned evening time is not shown');
  const rows = root.querySelectorAll('.bk-log .bk-r'); if (rows.length !== 5) throw new Error('log rows: ' + rows.length);
  if (!/Løst|Solved/.test(rows[0].textContent)) throw new Error('the log is not newest first: ' + rows[0].textContent);
  if (!root.querySelector('.bk-log .bk-day')) throw new Error('no day in the log');
  card.querySelector('[data-act=bk-help][data-id=night]').click(); await wait(300);
  if (!root.querySelector('.bkc .bk-help')) throw new Error('the ? does not open its help');
  root.querySelector('.bkc [data-act=bk-set][data-id=cap][data-v="5"]').click(); await wait(400);
  const saved = calls.filter((c) => c.type === 'hverdagsro/save' && c.section === 'settings').pop();
  if (!saved || saved.value.msg.cap !== 5) throw new Error('the limit was not saved');
  root.querySelector('.bkc [data-act=bk-test][data-id=anna]').click(); await wait(300);
  if (!calls.some((c) => c.type === 'hverdagsro/msgs/test' && c.member === 'anna')) throw new Error('Prøv did not ask');
  const r = card.getBoundingClientRect(); if (r.right > innerWidth + 1) throw new Error('the card sticks out');
  for (const el of card.querySelectorAll('.bk-row, .bk-chips, .bk-ph')) if (el.getBoundingClientRect().right > r.right + 1) throw new Error('something sticks out: ' + el.className);
  return 'Beskeder: ' + rows.length + ' log rows, limit saved';
})()`;

/* Mig: the house's kinds are there with their own "goes through the quiet hours", and a link to the log. */
const MIG = `(async () => { ${READY} ${SEED}
  ctx.go('mig'); await wait(700);
  const ids = [...root.querySelectorAll('.mc-card [data-act=home-msg]')].map((b) => b.dataset.id);
  for (const k of ['waste', 'night', 'garage_left', 'alarm_triggered']) if (!ids.includes(k)) throw new Error('no card for ' + k + ': ' + ids.join(','));
  root.querySelector('.mc-card [data-act=home-mcopen][data-id=alarm_triggered]').click(); await wait(400);
  const through = root.querySelector('.mc-opts [data-act=home-mcrule][data-k=through][data-v=true]');
  if (!through || through.getAttribute('aria-pressed') !== 'true') throw new Error('the alarm does not go through the quiet hours by default');
  if (!root.querySelector('[data-go="indstillinger:beskeder"]')) throw new Error('no link to the log');
  return ids.length + ' kinds';
})()`;

/* The kitchen: the messages' card first, the most important message on it, and its buttons work when it is big. */
const KITCHEN = `(async () => { ${READY} ${SEED}
  p.setAttribute('screen', 'koekken'); p._kkStarted = false; p.requestRender(true); await wait(1200);
  const card = root.querySelector('.kk-c[data-kk=besked]'); if (!card) throw new Error('no messages card on the kitchen screen');
  if (root.querySelectorAll('.kk-c')[0] !== card) throw new Error('the messages card is not first');
  if (!/Garagen står åben/.test(card.textContent)) throw new Error('the most important message is not on top: ' + card.textContent);
  card.querySelector('.kk-hit').click(); await wait(900);
  const btn = card.querySelector('.bk-kk [data-act=bk-act][data-id=a1]'); if (!btn) throw new Error('no button on the big card');
  btn.click(); await wait(300);
  if (!calls.some((c) => c.type === 'hverdagsro/msgs/act' && c.msg === 'a1' && c.i === 0)) throw new Error('the button did not send');
  return 'kitchen: ' + card.querySelectorAll('.bk-kk').length + ' messages';
})()`;

export const runs = [
  ["--user", "anna", "--view", "hjem", "--eval", SETTINGS],
  ["--user", "anna", "--view", "hjem", "--narrow", "--width", "390", "--height", "844", "--eval", SETTINGS],
  ["--user", "anna", "--view", "hjem", "--lang", "en", "--eval", SETTINGS.replace("seng ca\\. 22\\.55", "bed about 22\\.55")],
  ["--user", "anna", "--view", "hjem", "--eval", MIG],
  ["--user", "tablet", "--width", "1280", "--height", "800", "--wait", "1500", "--eval", KITCHEN],
];
