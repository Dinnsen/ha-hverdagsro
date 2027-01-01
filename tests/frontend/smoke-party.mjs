/* Smoke runs for Selskab (0.86.0, hv-party.js, hv-party-plan.js): a party set up in Planlægger and carried out on
   the screens. A New Year's party today with a step running now; generic test data only.
   Run alone: node tests/frontend/smoke.mjs --only party */
const READY = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !window.__panel?.ctx?.data; i++) await wait(100); const p = window.__panel, root = p.shadowRoot, ctx = p.ctx, calls = p.hass.__calls;";
/* a plan today with a Selskab block: six steps around now, the third running ("c"); party: party mode on; speak: the AI talks */
const SEED = (live = true, party = false, speak = false) => `{
  const now = new Date(), pad = (n) => String(n).padStart(2, '0');
  const iso = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  const hm = (off) => { const d = new Date(now.getTime() + off * 60000); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const S = (id, off, title, scene, more) => Object.assign({ id, t: hm(off), title, line: 'En linje om ' + title.toLowerCase(), scene, say: false, courses: [], pause: false, check: false }, more || {});
  const steps = [S('a', -120, 'Velkomst', 'Hygge', { say: true }), S('b', -60, 'Talen', 'Hygge', { pause: true }), S('c', -10, 'Middagen', 'Middag', { say: true, courses: ['Forret', 'Hovedret'] }), S('d', 50, 'Dessert', 'Hygge', { courses: ['Dessert'] }), S('e', 110, 'Festen', 'Fest'), S('f', 170, 'Afrunding', 'Hygge', { check: true })];
  const party = { kind: 'nytar', start: steps[0].t, auto: true, guests: true, steps, scenes: {}, menu: [{ id: 'm1', course: 'Forret', name: 'Suppe', desc: 'Varm', img: null, art: 3 }, { id: 'm2', course: 'Hovedret', name: 'Steg', desc: 'Med kartofler', img: null, art: 1 }, { id: 'm3', course: 'Dessert', name: 'Kage', desc: '', img: null, art: 2 }], ai: { tone: 'sjov', len: 'kort', tts: null, voice: null, task: null, where: 'stue', speakers: [] }, music: ['media_player.stue'], lights: [], wifi: null };
  const plan = { id: 'pfest', title: 'Nytårsaften', color: '#B8860B', kind: 'plan', archived: false, days: [{ id: 'd1', name: 'Aftenen', date: iso }], blocks: [{ id: 'bp', type: 'party', day: 'd1', title: 'Aftenen', text: '', items: [], lists: [], party }] };
  ctx.data.planner = ctx.data.planner || { plans: [], products: {} };
  ctx.data.planner.plans = [plan, ...ctx.data.planner.plans.filter((x) => x.id !== 'pfest')];
  ctx.data.party = ${live} ? { active: true, plan: 'pfest', block: 'bp', since: now.toISOString(), step: 'c', manual: false, scene: 'Middag', mode: ${party} ? 'on' : 'auto', party: ${party}, light: 'puls', godnat: false, speak: ${speak} ? { text: 'Velkommen til aftenen.', who: '', until: new Date(now.getTime() + 60000).toISOString() } : null, ended: null } : { active: false };
  p.hass.__store.planner = p.hass.__store.planner || { plans: [], products: {} };
  p.hass.__store.planner.plans = [JSON.parse(JSON.stringify(plan)), ...p.hass.__store.planner.plans.filter((x) => x.id !== 'pfest')];
  ctx.render(true); await wait(500); }`;

/* Hjem: the Selskab card stands where the plan's card is (hv-party-phone.js, prototype 5): the step now with one
   Præsentér, the scenes, the timeline, the step tapped in it with what is served, Tilbage til nu, the music, Stop and
   Godnat; two columns on a wide screen; no Party mode button (it is on Musik). */
const HOME = (speak) => `(async () => { ${READY} ${SEED(true, false, speak)}
  const card = root.querySelector('.sx-card'); if (!card) throw new Error('no Selskab card on Hjem');
  if (!card.classList.contains('ny5')) throw new Error('no New Year look');
  if (!/Middagen/.test(card.querySelector('.sx-nowln b').textContent)) throw new Error('the step now is not shown');
  if (card.querySelectorAll('.sx-step').length !== 6 || !card.querySelector('.sx-step.now')) throw new Error('the timeline');
  if (card.querySelectorAll('.sx-sel .ppd').length !== 2) throw new Error('the dishes of the step: ' + card.querySelectorAll('.sx-sel .ppd').length);
  if (card.querySelectorAll('.ai-pill').length !== 1) throw new Error('Præsentér is not there once: ' + card.querySelectorAll('.ai-pill').length);
  if (card.querySelector('[data-act=py-mode]')) throw new Error('Party mode is still on the card');
  if (!card.querySelector('.sx-np') || !card.querySelector('.sx-acts [data-act=py-stop]') || !card.querySelector('.sx-acts [data-act=py-godnat]')) throw new Error('the music or Stop and Godnat');
  if (${speak} && !card.querySelector('.py-speak p')) throw new Error('the AI banner');
  if (innerWidth >= 900 && getComputedStyle(card).display !== 'grid') throw new Error('not two columns on a wide screen');
  card.querySelector('.sx-stp[data-id=d]').click(); await wait(400);
  const sel = () => root.querySelector('.sx-card .sx-sel');
  if (!/Dessert/.test(sel().textContent) || !sel().querySelector('[data-act=py-step][data-id=d]') || sel().querySelectorAll('.ppd').length !== 1) throw new Error('the chosen step');
  if (!root.querySelector('.sx-card .sx-step.sel .sx-stp[data-id=d]')) throw new Error('the chosen step is not marked');
  sel().querySelector('[data-act=py-sxback]').click(); await wait(400);
  if (!/Middagen/.test(sel().textContent)) throw new Error('Tilbage til nu');
  root.querySelector('.sx-card .sx-nowln [data-act=py-say]').click(); await wait(300);
  root.querySelector('.sx-card .sx-sc[data-v=Fest]').click(); await wait(300);
  const sent = calls.filter((c) => c.type && c.type.startsWith('hverdagsro/party/')).map((c) => c.type + ':' + (c.scene || c.kind || ''));
  if (!sent.some((x) => x.startsWith('hverdagsro/party/say'))) throw new Error('Præsentér did not send: ' + sent);
  if (!sent.includes('hverdagsro/party/set:Fest')) throw new Error('the scene did not send: ' + sent);
  const r = card.getBoundingClientRect(); if (r.right > innerWidth + 1) throw new Error('the card sticks out');
  for (const d of card.querySelectorAll('.ppd')) if (d.getBoundingClientRect().right > r.right + 1) throw new Error('a dish sticks out');
  return 'Selskab card: ' + sent.join(', ');
})()`;

/* Godnat: the check comes at the step that has it; Ikke endnu hides it; Godnat asks; Stop ends the party with Fortryd. */
const GODNAT = `(async () => { ${READY} ${SEED(true)}
  ctx.data.party.step = 'f'; ctx.render(true); await wait(400);
  const gn = root.querySelector('.sx-card .py-gn'); if (!gn) throw new Error('no Godnat check');
  gn.querySelector('[data-act=py-notyet]').click(); await wait(300);
  if (root.querySelector('.sx-card .py-gn')) throw new Error('Ikke endnu did not hide it');
  root.querySelector('.sx-card .sx-acts [data-act=py-godnat]').click(); await wait(300);
  if (!calls.some((c) => c.type === 'hverdagsro/party/set' && c.godnat === true)) throw new Error('Godnat did not ask');
  root.querySelector('.sx-card .sx-acts [data-act=py-stop]').click(); await wait(500);
  if (!calls.some((c) => c.type === 'hverdagsro/party/stop')) throw new Error('not stopped');
  const toast = root.querySelector('.py-toast button'); if (!toast) throw new Error('no Fortryd');
  toast.click(); await wait(300);
  if (!calls.some((c) => c.type === 'hverdagsro/party/resume')) throw new Error('Fortryd did not send');
  return 'Godnat with Fortryd';
})()`;

/* Before the start: the card says when it starts and has Start nu. */
const BEFORE = `(async () => { ${READY} ${SEED(false)}
  const card = root.querySelector('.sx-card'); if (!card) throw new Error('no card before the start');
  if (!card.querySelector('[data-act=py-start]')) throw new Error('no Start nu');
  /* 0.91.7: a party that starts half an hour before its first step says its own start time */
  const pa = ctx.data.planner.plans.find((x) => x.id === 'pfest').blocks[0].party, st0 = pa.steps[0].t;
  const m0 = +st0.slice(0, 2) * 60 + +st0.slice(3, 5) - 30, hm0 = String(Math.floor(((m0 + 1440) % 1440) / 60)).padStart(2, '0') + ':' + String((m0 + 1440) % 60).padStart(2, '0');
  pa.start = hm0; ctx.data.planner.plans.find((x) => x.id === 'pfest').title = 'Jul og fest'; ctx.render(true); await wait(500);
  if (!/Nytårsaften|New Year/.test(root.querySelector('.sx-card').textContent) || /Jul og fest/.test(root.querySelector('.sx-card').textContent)) throw new Error('the card does not say the name of the party');
  const said = root.querySelector('.sx-card .sx-nowln small')?.textContent || '';
  if (!said.includes(hm0.replace(':', '.'))) throw new Error('the card says ' + said + ', not the start ' + hm0);
  return 'before the start';
})()`;

/* Køkkenskærmen: the Selskab card first, its big card with the step, the line under the date, the popup with the
   timeline and the DJ desk, and party mode: the desk on Musik's card and the light in the house behind the cards. */
const KITCHEN = `(async () => { ${READY} ${SEED(true, true, true)}
  p.setAttribute('screen', 'koekken'); p._kkStarted = false; p.requestRender(true); await wait(1400);
  ${SEED(true, true, true)} await wait(600);
  const card = (k) => root.querySelector('.kk-c[data-kk=' + k + ']');
  if (root.querySelector('.kk-c').dataset.kk !== 'selskab') throw new Error('Selskab is not the first card');
  if (!card('selskab').querySelector('.kkp-sm .kkp-img img, .kkp-sm .kkp-ic')) throw new Error('no small Selskab face');
  if (!root.querySelector('.kk-clock .kkp-l')) throw new Error('no line under the date');
  if (!card('musik').querySelector('.dj5.ms5')) throw new Error('no desk on the music card');
  if (root.querySelector('#py-kfx, .py-ball, .py-lasers')) throw new Error('party effects over the house on the kitchen screen');
  const z = (el) => +getComputedStyle(el).zIndex || 0;
  const ui = root.querySelector('#kk-ui'); if (!ui) throw new Error('no kitchen cards');
  card('selskab').querySelector('.kk-hit').click(); await wait(1200);
  if (!card('selskab').querySelector('.kkp-big .kkp-h')) throw new Error('no big card');
  card('selskab').querySelector('.kk-open').click(); await wait(1200);
  const pop = root.querySelector('.spp'); if (!pop) throw new Error('no popup');
  if (!pop.querySelector('.stl') || !pop.querySelector('.spp-dj .dj5.dj3') || !pop.querySelector('.dj5 .djm-pl')) throw new Error('the popup lacks a part');
  pop.querySelector('.djm-pl [data-v=beat]').click(); await wait(300);
  if (!calls.some((c) => c.type === 'hverdagsro/party/set' && c.light === 'beat')) throw new Error('the party light did not send');
  return 'kitchen: card, line, popup, desk, light';
})()`;

/* Musik (prototype 5): "Party" on the record player's card switches party mode; in party mode the DJ desk stands where
   the record player is, and the card's title, controls and tools stay. Auto is kept where it gives the same. */
const MUSIK = (party) => `(async () => { ${READY} ${SEED(true, party)}
  ctx.go('musik'); await wait(900);
  const card = root.querySelector('.mu-pa .dk-card'); if (!card) throw new Error('no player card');
  const btn = card.querySelector('.ph-party'); if (!btn) throw new Error('no Party on Musik');
  if (root.querySelector('.py-mucard')) throw new Error('the old desk card is still there');
  if (${party}) {
    if (!btn.classList.contains('on') || !/til/.test(btn.textContent)) throw new Error('Party is not shown on: ' + btn.textContent);
    if (!card.classList.contains('sx-party') || !card.querySelector('.dk-stage .py-phdesk .dj5')) throw new Error('no DJ desk on the card');
    if (getComputedStyle(card.querySelector('.dk-stage > .dk')).display !== 'none') throw new Error('the record player is still shown');
    if (!card.querySelector('.dk-ctl') || !card.querySelector('.dk-txt b')) throw new Error('the rest of the card is gone');
  } else {
    if (btn.classList.contains('on') || card.querySelector('.dj5')) throw new Error('party mode shown while off');
    if (getComputedStyle(card.querySelector('.dk-stage > .dk')).display === 'none') throw new Error('no record player');
  }
  const b = btn.getBoundingClientRect(), r = card.getBoundingClientRect(); if (b.right > r.right || b.top < r.top) throw new Error('Party sits outside the card');
  btn.click(); await wait(400);
  const set = calls.filter((c) => c.type === 'hverdagsro/party/set').at(-1);
  // a party in Middag: auto is off, so on is "on", and off is auto again
  if (!set || set.mode !== (${party} ? 'auto' : 'on')) throw new Error('Party did not switch: ' + JSON.stringify(set));
  return 'Party on Musik: ' + set.mode;
})()`;

/* Planlægger: the short block (0.87.0): one line per step and the menu as cards; a tap opens a sheet that changes
   the step or the dish; a template fills a new block. */
const PLAN = `(async () => { ${READY} ${SEED(false)}
  ctx.go('plan:pfest/d1'); await wait(1200);
  const b = root.querySelector('.pn-party .pp'); if (!b) throw new Error('no Selskab block');
  if (b.querySelectorAll('.pp-st').length !== 6 || b.querySelectorAll('.pp-dc:not(.new)').length !== 3) throw new Error('the block lacks a part');
  if (b.querySelector('.pp-scene, .pp-step, select')) throw new Error('the long block is still there');
  if (!b.querySelector('[data-act=pp-set]')) throw new Error('no link to the settings');
  b.querySelector('.pp-st[data-sid=d]').click(); await wait(500);
  const sh = () => root.querySelector('.sheet.pp-sh');
  if (!sh() || !/Dessert/.test(sh().querySelector('[data-f=title]').value)) throw new Error('no sheet for the step');
  sh().querySelector('[data-act=pp-stog][data-f=say]').click(); await wait(400);
  sh().querySelector('[data-act=pp-sscene][data-v=Fest]').click(); await wait(400);
  // 0.88.1: the new courses, and + for the party's own
  if (!sh().querySelector('[data-act=pp-course][data-c="Kaffe og kage"]') || !sh().querySelector('[data-act=pp-course][data-c=Mellemret]')) throw new Error('the new courses are missing');
  sh().querySelector('[data-act=pp-cnew]').click(); await wait(300);
  const cin = sh().querySelector('.pp-cin'); if (!cin) throw new Error('no field for a new course');
  cin.value = 'Ost'; cin.dispatchEvent(new Event('change', { bubbles: true, composed: true })); await wait(400);
  const P1 = ctx.data.planner.plans.find((x) => x.id === 'pfest').blocks[0].party;
  if (!(P1.courses || []).includes('Ost') || !P1.steps.find((x) => x.id === 'd').courses.includes('Ost')) throw new Error('the new course was not added: ' + JSON.stringify(P1.courses));
  if (!sh().querySelector('[data-act=pp-course][data-c=Ost][aria-pressed=true]')) throw new Error('the new course is not shown');
  let P = ctx.data.planner.plans.find((x) => x.id === 'pfest').blocks[0].party;
  const d = P.steps.find((s) => s.id === 'd');
  if (!d.say || d.scene !== 'Fest') throw new Error('the sheet did not change the step');
  if (sh().querySelector('[data-act=pp-sscene][data-v=Fest]').getAttribute('aria-pressed') !== 'true') throw new Error('the sheet was not redrawn');
  const r = sh().getBoundingClientRect(); if (r.right > innerWidth + 1 || r.left < -1) throw new Error('the sheet sticks out');
  sh().querySelector('[data-close]').click(); await wait(400);
  if (sh()) throw new Error('the sheet did not close');
  root.querySelector('.pn-party .pp-dc[data-did=m1]').click(); await wait(500);
  sh().querySelector('[data-act=pp-dart]').click(); await wait(400);
  if (ctx.data.planner.plans.find((x) => x.id === 'pfest').blocks[0].party.menu[0].art !== 4) throw new Error('the plate did not change');
  sh().querySelector('[data-close]').click(); await wait(400);
  // 0.89.0: Forhåndsvisning: step through the party on the lamps, speakers and screens, and end it
  const pvs = () => calls.filter((c) => c.type === 'hverdagsro/party/preview');
  root.querySelector('.pn-party .pp [data-act=pv-go]').click(); await wait(500);
  // 0.91.2: a popup first: light, music and AI, each can be left out
  if (pvs().length || !sh() || sh().querySelectorAll('[data-act=pv-ch]').length !== 3) throw new Error('no choice before the preview');
  sh().querySelector('[data-act=pv-ch][data-f=light]').click(); await wait(300);
  if (sh().querySelector('[data-act=pv-ch][data-f=light]').getAttribute('aria-pressed') !== 'false') throw new Error('Lys did not turn off');
  sh().querySelector('[data-act=pv-start]').click(); await wait(500);
  const bar = () => root.querySelector('.pn-party .pp-pv');
  if (!bar() || !pvs().length) throw new Error('the preview did not start');
  if (pvs().at(-1).light !== false || pvs().at(-1).music !== true) throw new Error('the choices were not sent: ' + JSON.stringify(pvs().at(-1)));
  if (bar().querySelector('[data-act=pv-opt][data-f=light]').classList.contains('on')) throw new Error('Lys shows on in the bar');
  const first = pvs().at(-1).step; if (!first || root.querySelector('.pn-party .pp-st.pv-on')?.dataset.sid !== first) throw new Error('the first step is not shown: ' + first);
  bar().querySelector('[data-act=pv-step][data-d="1"]').click(); await wait(400);
  const second = pvs().at(-1).step; if (second === first || root.querySelector('.pn-party .pp-st.pv-on')?.dataset.sid !== second) throw new Error('Næste did not step');
  const rows = root.querySelectorAll('.pn-party .pp-st[data-act=pv-jump]'); rows[rows.length - 1].click(); await wait(400);
  if (pvs().at(-1).step !== rows[rows.length - 1].dataset.sid) throw new Error('a row did not jump');
  bar().querySelector('[data-act=pv-opt][data-f=music]').click(); await wait(400);
  if (pvs().at(-1).music !== false || bar().querySelector('[data-act=pv-opt][data-f=music]').classList.contains('on')) throw new Error('Musik did not turn off');
  if (!bar().querySelector('[data-act=ps-scene]')) throw new Error('no Ret scenen');
  const bw = bar().getBoundingClientRect(); if (bw.right > innerWidth + 1) throw new Error('the bar sticks out');
  bar().querySelector('[data-act=pv-end]').click(); await wait(400);
  if (bar() || !calls.some((c) => c.type === 'hverdagsro/party/stop')) throw new Error('the preview did not end');
  // a new, empty Selskab block offers the templates; Juleaften fills it
  const pl = ctx.data.planner.plans.find((x) => x.id === 'pfest');
  const nbq = { id: 'bq', type: 'party', day: 'd1', title: '', text: '', items: [], lists: [], party: null };
  pl.blocks.push(nbq); p.hass.__store.planner.plans.find((x) => x.id === 'pfest').blocks.push(JSON.parse(JSON.stringify(nbq))); ctx.render(true); await wait(500);
  const tpl = root.querySelector('.pp[data-pblk=bq] [data-act=pp-tpl][data-k=jul]'); if (!tpl) throw new Error('no templates');
  tpl.click(); await wait(500);
  const nb = ctx.data.planner.plans.find((x) => x.id === 'pfest').blocks.find((x) => x.id === 'bq');
  if (nb.party?.kind !== 'jul' || nb.party.steps.length < 4 || !nb.party.menu.length) throw new Error('the template did not fill the block');
  return 'plan block: ' + nb.party.steps.length + ' steps from the template';
})()`;

/* Planlægger › Selskab (0.87.0): the scenes, speakers, lamps, AI and the guest wifi, set once for every party. */
const SETTINGS = `(async () => { ${READY} ${SEED(false)}
  ctx.go('plan:pfest/d1'); await wait(1000);
  root.querySelector('.pn-party [data-act=pp-set]').click(); await wait(900);
  const tab = root.querySelector('[data-act=pn-tab][data-id=selskab]'); if (!tab || tab.getAttribute('aria-selected') !== 'true') throw new Error('the link did not open the Selskab tab');
  const page = root.querySelector('.pp-setp'); if (!page || page.querySelectorAll('.pp-card').length !== 4) throw new Error('the settings page');
  if (page.querySelectorAll('.pp-srow').length !== 5) throw new Error('the five scenes');
  if (!/wifi-gaester/.test(page.textContent)) throw new Error('the wifi picture in www was not offered');
  page.querySelector('[data-act=ps-ai][data-f=tone][data-v=formel]').click(); await wait(500);
  let s = ctx.data.settings.party; if (s?.ai?.tone !== 'formel') throw new Error('the tone was not saved: ' + JSON.stringify(s));
  // what was not touched comes from the party's own block, so nothing changes
  if (JSON.stringify(s.music) !== JSON.stringify(['media_player.stue'])) throw new Error('the speakers changed: ' + JSON.stringify(s.music));
  root.querySelector('.pp-setp [data-act=ps-wifi]').click(); await wait(500);
  if (ctx.data.settings.party.wifi !== '/local/billeder/wifi-gaester.png') throw new Error('the wifi picture was not used');
  // 0.89.0: the AI speaks on one or more of the house's speakers
  if (root.querySelector('.pp-setp [data-act=ps-where]')) throw new Error('the old Siges i choice is still there');
  const aisp = [...root.querySelectorAll('.pp-setp [data-act=ps-aisp]')]; if (aisp.length < 2) throw new Error('no speakers for the AI');
  const was = ctx.data.settings.party?.ai?.speakers || [];
  for (const x of aisp.slice(0, 2)) { root.querySelector('.pp-setp [data-act=ps-aisp][data-id="' + x.dataset.id + '"]').click(); await wait(400); }
  const now = ctx.data.settings.party.ai.speakers;
  for (const x of aisp.slice(0, 2)) if (now.includes(x.dataset.id) === was.includes(x.dataset.id)) throw new Error('the AI speakers did not change: ' + JSON.stringify(now));
  // 0.91.14: the voice's own volume
  const av = root.querySelector('.pp-setp [data-in=ps-aivol]'); if (!av) throw new Error('no volume for the voice');
  av.value = '55'; av.dispatchEvent(new Event('change', { bubbles: true })); await wait(500);
  { const A = ctx.data.settings.party.ai, id = av.dataset.id; if ((id ? A.vols?.[id] : A.vol) !== 55) throw new Error('the voice volume was not saved'); }
  root.querySelector('.pp-setp [data-act=ps-scene][data-scn=Fest]').click(); await wait(500);
  const sh = root.querySelector('.sheet.pp-sh'); if (!sh || !sh.querySelector('[data-in=ps-plq]')) throw new Error('no scene sheet');
  // 0.91.12: a volume per speaker (room)
  const vol = sh.querySelector('[data-in=ps-vol][data-id="media_player.stue"]'); if (!vol) throw new Error('no volume for the speaker');
  vol.value = '42'; vol.dispatchEvent(new Event('change', { bubbles: true })); await wait(500);
  if (ctx.data.settings.party.scenes?.Fest?.vols?.['media_player.stue'] !== 42) throw new Error('the volume was not saved: ' + JSON.stringify(ctx.data.settings.party.scenes?.Fest));
  if (!sh.querySelector('[data-act=ps-volnow]')) throw new Error('no Som lydstyrken er nu');
  // 0.88.0: the scene is built of the rooms and lamps; Hverdagsro's suggestion, all off, try it, save it
  const S = () => root.querySelector('.sheet.pp-sh');
  if (!S().querySelector('.ps-hero svg') || !S().querySelectorAll('.ps-rm').length) throw new Error('no rooms in the scene');
  if (S().querySelector('select')) throw new Error('the long list of scenes is still there');
  S().querySelector('.ps-rmb').click(); await wait(300);
  if (!S().querySelector('.ps-lamps .ps-lp')) throw new Error('the room did not fold out');
  // 0.88.1: the whole room's brightness at once
  const rb = S().querySelector('[data-in=ps-rbri]'); if (!rb) throw new Error('no brightness for the room');
  const room = rb.dataset.room; rb.value = '25'; rb.dispatchEvent(new Event('change', { bubbles: true, composed: true })); await wait(400);
  const sum = S().querySelector('[data-in=ps-rbri][data-room="' + room + '"]'); if (!sum || sum.value !== '25') throw new Error('the room did not take the brightness');
  // 0.88.3: a colour wheel as in Rum › Lys; drag a lamp to any colour
  const dot = S().querySelector('.ps-wh .ps-wh-h[data-colour="1"]') || S().querySelector('.ps-wh .ps-wh-h');
  if (!dot) throw new Error('no colour wheel in the room');
  const wb = dot.closest('.ps-wh').getBoundingClientRect(), wid = dot.dataset.wh;
  const pe = (type, x, y) => new PointerEvent(type, { bubbles: true, composed: true, clientX: x, clientY: y, pointerId: 1 });
  dot.dispatchEvent(pe('pointerdown', wb.left + wb.width / 2, wb.top + wb.height / 2));
  dot.dispatchEvent(pe('pointermove', wb.right - wb.width * 0.06, wb.top + wb.height / 2));
  dot.dispatchEvent(pe('pointerup', wb.right - wb.width * 0.06, wb.top + wb.height / 2)); await wait(300);
  const w0 = calls.length; S().querySelector('[data-act=ps-try]').click(); await wait(400);
  const tried = calls.slice(w0).find((c) => c.type === 'hverdagsro/party/try')?.look?.[wid];
  if (!tried || !(tried.hs || tried.k)) throw new Error('the wheel did not set the lamp: ' + JSON.stringify(tried));
  if (tried.hs && Math.abs(tried.hs[0] - 90) > 6) throw new Error('the wheel gave the wrong colour: ' + JSON.stringify(tried));
  // 0.91.11: each lamp Tændt, Slukket or Rør ikke (left out of the scene)
  const st = (v) => S().querySelector('[data-act=ps-lst][data-id="' + wid + '"][data-v=' + v + ']');
  if (!st('on') || !st('off') || !st('skip')) throw new Error('no Tændt/Slukket/Rør ikke for the lamp');
  st('skip').click(); await wait(300);
  if (!st('skip').classList.contains('on')) throw new Error('Rør ikke is not chosen');
  const k0 = calls.length; S().querySelector('[data-act=ps-try]').click(); await wait(400);
  if (wid in (calls.slice(k0).find((c) => c.type === 'hverdagsro/party/try')?.look || {})) throw new Error('Rør ikke still sends the lamp');
  st('off').click(); await wait(300);
  const k1 = calls.length; S().querySelector('[data-act=ps-try]').click(); await wait(400);
  if (calls.slice(k1).find((c) => c.type === 'hverdagsro/party/try')?.look?.[wid]?.on !== false) throw new Error('Slukket does not turn the lamp off');
  const sr = S().querySelector('.ps-st').getBoundingClientRect(); if (sr.right > innerWidth + 1) throw new Error('the three choices stick out');
  S().querySelector('[data-act=ps-from][data-v=off]').click(); await wait(300);
  const b0 = calls.length; S().querySelector('[data-act=ps-try]').click(); await wait(400);
  if (!calls.slice(b0).some((c) => c.type === 'hverdagsro/party/try')) throw new Error('Prøv på lamperne did not send');
  S().querySelector('[data-act=ps-save]').click(); await wait(600);
  if (S()) throw new Error('the sheet did not close');
  const look = ctx.data.settings.party.scenes?.Fest?.look; if (!look || !Object.keys(look).length || Object.values(look).some((l) => l.on)) throw new Error('the scene was not saved: ' + JSON.stringify(look));
  if (ctx.data.settings.party.scenes.Fest.vols?.['media_player.stue'] !== 42) throw new Error('the volume was lost');
  const row = root.querySelector('.pp-srow[data-scn=Fest]'); if (!row.querySelector('.ps-house') || !/42/.test(row.textContent)) throw new Error('the scene line');
  const w = root.querySelector('.pp-setp').getBoundingClientRect(); if (w.right > innerWidth + 1) throw new Error('the page sticks out');
  return 'Planlægger › Selskab: tone, wifi, scene';
})()`;

/* The templates in Planlægger: Nytårsaften and Juleaften are there, and Julefrokost has a Selskab block. */
const STARTERS = `(async () => { ${READY}
  ctx.go('planer'); await wait(800);
  root.querySelector('[data-act=pn-tab][data-id=skabeloner]').click(); await wait(500);
  const t = root.textContent; if (!/Nytårsaften/.test(t) || !/Juleaften/.test(t)) throw new Error('no Nytårsaften or Juleaften template');
  return 'templates';
})()`;

/* 0.91.0: the Selskab popup (hv-party-pop.js) as prototype 5: over the whole kitchen screen, moving (not standing still);
   the top (the scene's icon, the name, the step now, Præsentér, the guest wifi, ×), Aftenen with the step now lit, the
   chosen step with its dishes, the desk, the playlist with Spotify search, the scenes, and what the AI says. */
const POPUP = (lang = "da") => `(async () => { ${READY} ${SEED(true, true, true)}
  p.setAttribute('screen', 'koekken'); p._kkStarted = false; p.requestRender(true); await wait(1400);
  ${SEED(true, true, true)}
  ctx.data.planner.plans[0].blocks[0].party.wifi = '/local/hverdagsro-art/aeble.svg'; ctx.render(true); await wait(600);
  root.querySelector('.kk-clock .kkp-l').click(); await wait(1000);
  root.querySelector('.kk-c[data-kk=selskab] .kk-open').click(); await wait(1200);
  const sh = root.querySelector('.sheet.spp-sheet'), pop = root.querySelector('.spp'); if (!sh || !pop) throw new Error('no Selskab popup');
  if (sh.classList.contains('kl-still')) throw new Error('the popup stands still');
  const r = sh.getBoundingClientRect(); if (r.left > 1 || r.top > 1 || r.right < innerWidth - 1 || r.bottom < innerHeight - 1) throw new Error('not over the whole screen: ' + [r.left, r.top, r.right, r.bottom]);
  if (getComputedStyle(sh.querySelector('.kk-shh')).display !== 'none') throw new Error('the kitchen top of the popup shows');
  const h = pop.querySelector('.spp-h'); if (!h.querySelector('.spp-ic .ic') || !/Nytårsaften|New Year/.test(h.querySelector('h2').textContent)) throw new Error('the top');
  if (!/Middagen/.test(h.querySelector('.spp-now b').textContent) || !h.querySelector('.ai-pill[data-act=py-say]') || !h.querySelector('.spp-wq img') || !h.querySelector('.spp-x[data-close]')) throw new Error('the top lacks a part');
  /* 0.91.15: Styr selv in the top; when held, the next step is a button */
  const hb = h.querySelector('[data-act=py-hold]'); if (!hb) throw new Error('no Styr selv');
  const c0 = calls.length; hb.click(); await wait(400);
  if (calls.slice(c0).find((c) => c.type === 'hverdagsro/party/set')?.hold !== true) throw new Error('Styr selv did not hold');
  ctx.data.party = { ...ctx.data.party, hold: true }; ctx.render(true); await wait(500);
  { const h2 = root.querySelector('.spp .spp-h'); if (!h2.querySelector('[data-act=py-hold][aria-pressed=true]') || !h2.querySelector('[data-act=py-step][data-id]')) throw new Error('held without Næste');
    const r2 = h2.getBoundingClientRect(); if (r2.right > innerWidth + 1) throw new Error('the top sticks out when held'); }
  ctx.data.party = { ...ctx.data.party, hold: false }; ctx.render(true); await wait(500);
  /* 0.91.8: the menu as small pictures next to the wifi; a tap shows the whole menu */
  const mn = h.querySelector('.spp-mn'); if (!mn || mn.querySelectorAll('.spp-mp img').length !== 3) throw new Error('no menu pictures in the top');
  mn.click(); await wait(400);
  const mb = root.querySelector('.spp .spp-mbig'); if (!mb || mb.querySelectorAll('.spp-md').length !== 3 || !mb.querySelector('.spp-md.now')) throw new Error('the whole menu');
  { const r = mb.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) throw new Error('the menu sticks out'); }
  mb.click(); await wait(400); if (root.querySelector('.spp .spp-mbig')) throw new Error('the menu did not close');
  const rows = pop.querySelectorAll('.stl-r'); if (rows.length !== 6 || pop.querySelector('.stl-r.now')?.dataset.sid !== 'c' || pop.querySelectorAll('.stl-r.done').length !== 2) throw new Error('Aftenen');
  if (!pop.querySelector('.stl-r.now .stl-sc') || pop.querySelectorAll('.stl-r .ai-b').length !== 6 || !pop.querySelector('.stl-r[data-sid=a].aiauto')) throw new Error('the rows of Aftenen');
  if (pop.querySelectorAll('.spp-sel .ppd').length !== 2 || !pop.querySelector('.spp-sel .ppd-i img')) throw new Error('the dishes now');
  if (!pop.querySelector('.spp-dj .dj5') || !pop.querySelector('.spp-q .q-s input') || pop.querySelectorAll('.spp-scenes .spp-sc').length !== 4 || pop.querySelector('.spp-sc[data-v=Jul]') || !pop.querySelector('.spp-sc.on[data-v=Middag]')) throw new Error('the right side');
  if (!pop.querySelector('.ais .ais-t small')) throw new Error('what the AI says');
  // a later step: its state, Start nu, Tilbage til nu, its dish
  pop.querySelector('.stl-r[data-sid=d] .stl-b').click(); await wait(500);
  const sel = root.querySelector('.spp .spp-sel'); if (!/Dessert/.test(sel.querySelector('.pps-t b').textContent) || !sel.querySelector('[data-act=py-step][data-id=d]') || sel.querySelectorAll('.ppd').length !== 1) throw new Error('the chosen step');
  if (!root.querySelector('.spp .stl-r[data-sid=d].sel')) throw new Error('the chosen row');
  sel.querySelector('.pps-bk').click(); await wait(400);
  if (!root.querySelector('.spp .stl-r[data-sid=c].sel')) throw new Error('Tilbage til nu');
  // ✦ on a dish, a scene, the wifi
  root.querySelector('.spp .ppd .ai-b').click(); await wait(300);
  root.querySelector('.spp .spp-sc[data-v=Fest]').click(); await wait(300);
  if (!calls.some((c) => c.type === 'hverdagsro/party/say' && c.kind === 'ret' && c.dish === 'm1')) throw new Error('✦ on the dish did not send');
  if (!calls.some((c) => c.type === 'hverdagsro/party/set' && c.scene === 'Fest')) throw new Error('the scene did not send');
  root.querySelector('.spp .spp-wq').click(); await wait(400);
  if (!root.querySelector('.spp .spp-big img')) throw new Error('no big wifi code');
  root.querySelector('.spp .spp-big').click(); await wait(400);
  // Spotify: a hit, Næste
  const inp = root.querySelector('.spp [data-in=spp-q]'); inp.value = 'Abba'; inp.dispatchEvent(new Event('input', { bubbles: true, composed: true })); await wait(1200);
  const hit = root.querySelector('.spp .q-hit [data-act=spp-add][data-v=next]'); if (!hit) throw new Error('no search hit');
  hit.click(); await wait(500);
  if (!calls.some((c) => c.service === 'play_media' && c.data?.enqueue === 'next')) throw new Error('Næste did not queue: ' + JSON.stringify(calls.filter((c) => c.service).slice(-3)));
  // nothing sticks out; × closes
  for (const el of root.querySelectorAll('.spp .spp-box, .spp .spp-scenes, .spp .spp-h > *')) { const b = el.getBoundingClientRect(); if (b.right > innerWidth + 1) throw new Error('sticks out: ' + el.className); }
  root.querySelector('.spp .spp-x').click(); await wait(500);
  if (root.querySelector('.spp')) throw new Error('× did not close');
  return 'Selskab popup: top, Aftenen, chosen step, dishes, desk, playlist, scenes, AI';
})()`;

/* Selskab5Kokken: the kitchen's Selskab cards and line as in prototype 5 (hv-party-kk.js): the small card in the scene's
   colours with the dish, aligned with the other cards; the line under the date opens the big card; the big card has
   the step, the scene, Præsentér, the dishes being served big, and what comes next with its bar; a step without
   dishes shows what comes next and the scenes. Nothing overlaps and nothing sticks out of the card. */
const KK5 = `(async () => { ${READY} ${SEED(true)}
  p.setAttribute('screen', 'koekken'); p._kkStarted = false; p.requestRender(true); await wait(1400);
  ${SEED(true)} await wait(600);
  const card = () => root.querySelector('.kk-c[data-kk=selskab]');
  const R = (el) => el.getBoundingClientRect();
  const inside = (el, box) => { const r = R(el); return r.width > 0 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5; };
  const apart = (a, b) => { const x = R(a), y = R(b); return x.right <= y.left + 0.5 || y.right <= x.left + 0.5 || x.bottom <= y.top + 0.5 || y.bottom <= x.top + 0.5; };
  const sm = card().querySelector('.kkp-sm'); if (!sm) throw new Error('no small Selskab card');
  if (!/gradient/.test(getComputedStyle(card()).backgroundImage)) throw new Error('the small card is not in the scene colours');
  if (!sm.querySelector('.kkp-img img') || !/Middagen/.test(sm.querySelector('.kkp-f b').textContent)) throw new Error('the small card lacks the dish or the step');
  const cs = [...root.querySelectorAll('.kk-c')].map(R);
  if (Math.abs(cs[0].bottom - cs[1].bottom) > 1 || Math.abs(cs[0].height - cs[1].height) > 1 || Math.abs(cs[0].width - cs[1].width) > 1) throw new Error('the small card is not aligned with the others');
  for (const el of sm.querySelectorAll('.kkp-eb, .kkp-img, .kkp-f')) if (!inside(el, R(card()))) throw new Error('outside the small card: ' + el.className);
  if (!apart(sm.querySelector('.kkp-img'), sm.querySelector('.kkp-f'))) throw new Error('the small card overlaps');
  const ln = root.querySelector('.kk-clock .kkp-l'); if (!ln || !/Middagen/.test(ln.textContent) || !ln.querySelector('.kkp-lp i')) throw new Error('the line under the date');
  ln.click(); await wait(1200);
  if (!card().classList.contains('big')) throw new Error('the line did not open the big card');
  const b = card().querySelector('.kkp-big'), box = R(card());
  if (!/Nytårsaften|New Year/.test(b.querySelector('.kkp-ebb').textContent)) throw new Error('no party name on the big card');
  const h = b.querySelector('.kkp-h'); if (!/\\d\\d\\.\\d\\d/.test(h.querySelector('em').textContent) || !h.querySelector('.kkp-sc').textContent.trim() || !h.querySelector('[data-act=py-say]')) throw new Error('the big card head');
  const parts = [h.querySelector('em'), h.querySelector('.kkp-t'), h.querySelector('.kkp-sc'), h.querySelector('.kkp-ai')];
  for (let i = 0; i < parts.length; i++) { if (!inside(parts[i], box)) throw new Error('outside the big card: ' + parts[i].className); for (let j = i + 1; j < parts.length; j++) if (!apart(parts[i], parts[j])) throw new Error('the head overlaps'); }
  if (!apart(b.querySelector('.kkp-ebb'), card().querySelector('.kk-acts'))) throw new Error('the eyebrow runs into Åbn');
  const ds = [...b.querySelectorAll('.kkp-dish')]; if (ds.length !== 2) throw new Error('the dishes being served: ' + ds.length);
  for (const d of ds) { if (R(d.querySelector('.kkp-di')).height < 80) throw new Error('the dish picture is small'); if (!inside(d, box)) throw new Error('a dish sticks out'); }
  const ft = b.querySelector('.kkp-ft'); if (!/Dessert/.test(ft.textContent) || !ft.querySelector('.kkp-pr i') || !inside(ft, box) || !apart(ft, ds[0])) throw new Error('the next step at the bottom');
  b.querySelector('.kkp-ai').click(); await wait(300);
  if (!calls.some((c) => c.type === 'hverdagsro/party/say')) throw new Error('Præsentér did not send');
  ctx.data.party.step = 'e'; ctx.data.party.scene = 'Fest'; ctx.render(true); await wait(900);
  const b2 = card().querySelector('.kkp-big');
  if (b2.querySelector('.kkp-dish') || !/Afrunding/.test(b2.querySelector('.kkp-next').textContent)) throw new Error('a step without dishes: the next');
  const sc = [...b2.querySelectorAll('.kkp-s')]; if (sc.length !== 4 || b2.querySelector('.kkp-s.on')?.dataset.v !== 'Fest') throw new Error('the scenes');
  if (b2.querySelector('.kkp-cd') && !/^\\d+:\\d\\d/.test(b2.querySelector('.kkp-cd b').textContent)) throw new Error('the countdown');
  for (const s of sc) if (!inside(s, R(card()))) throw new Error('a scene sticks out');
  b2.querySelector('.kkp-s[data-v=Hygge]').click(); await wait(300);
  if (!calls.some((c) => c.type === 'hverdagsro/party/set' && c.scene === 'Hygge')) throw new Error('the scene did not send');
  root.querySelector('[data-act=kk-unfocus]').click(); await wait(900);
  if (!card().querySelector('.kkp-sm .kkp-ic svg')) throw new Error('the small card without a dish');
  return 'kitchen Selskab: small, line, big with dishes, big without';
})()`;

/* Køkkenskærmen before the start: the big card shows the first step (its time, title and line) and the food it serves
   ("Serveres", not "Serveres nu"), with Start nu; the dish picture and its caption are centred in the card, the same
   width, inside the card's padding. */
/* 0.91.13: the kitchen screen keeps the screen on while a party runs (Fully Kiosk is asked), and stops after it. */
const KKAWAKE = `(async () => { ${READY}
  let on = 0; window.fully = { turnScreenOn: () => on++, stopScreensaver: () => {}, getDeviceId: () => 'tab-x' };
  ${SEED(false)}
  p.setAttribute('screen', 'koekken'); p._kkStarted = false; p.requestRender(true); await wait(1400);
  ${SEED(false)} ctx.render(true); await wait(600);
  if (on) throw new Error('the screen was kept on without a party');
  ${SEED(true)} ctx.render(true); await wait(800);
  if (!on) throw new Error('the screen is not kept on during the party');
  const n = on; ctx.data.party = { active: false }; ctx.render(true); await wait(800);
  if (on !== n) throw new Error('still asked after the party');
  delete window.fully;
  return 'the kitchen screen stays on during a party';
})()`;

const KKBEFORE = `(async () => { ${READY} ${SEED(false)}
  const seedFirst = async () => { const pa = ctx.data.planner.plans.find((x) => x.id === 'pfest').blocks[0].party; pa.steps[0].courses = ['Forret']; ctx.render(true); await wait(400); };
  await seedFirst();
  p.setAttribute('screen', 'koekken'); p._kkStarted = false; p.requestRender(true); await wait(1400);
  ${SEED(false)} await seedFirst(); await wait(600);
  const card = () => root.querySelector('.kk-c[data-kk=selskab]');
  card().querySelector('.kk-hit').click(); await wait(1200);
  /*checks*/
  const R = (el) => el.getBoundingClientRect();
  const b = card().querySelector('.kkp-big'); if (!b) throw new Error('no big card before the start');
  const h = b.querySelector('.kkp-h');
  if (!/Velkomst/.test(h.querySelector('.kkp-t').textContent) || !/en linje om velkomst/i.test(h.querySelector('.kkp-t').textContent)) throw new Error('the first step is not in the head: ' + h.textContent);
  if (!h.querySelector('[data-act=py-start]')) throw new Error('no Start nu');
  if (!/Starter kl\\.|Starter af sig selv/.test(b.textContent)) throw new Error('no start info: ' + b.textContent);
  const h4 = b.querySelector('h4'); if (!h4 || h4.textContent.trim() !== 'Serveres') throw new Error('the food label: ' + (h4 && h4.textContent));
  const ds = [...b.querySelectorAll('.kkp-dish')]; if (ds.length !== 1 || !/Suppe/.test(ds[0].textContent)) throw new Error('the first step\\'s dish: ' + ds.length);
  const box = R(card()), inner = R(b.querySelector('.kkp-b'));
  const pic = R(ds[0].querySelector('.kkp-di')), cap = R(ds[0].querySelector('.kkp-dt'));
  if (pic.height < 80) throw new Error('the dish picture is small: ' + pic.height);
  if (inner.left <= box.left || inner.right >= box.right) throw new Error('the card has no padding');
  if (pic.left < inner.left - 0.5 || pic.right > inner.right + 0.5) throw new Error('the picture is outside the card padding: ' + [pic.left, pic.right, inner.left, inner.right]);
  const mid = (r) => (r.left + r.right) / 2;
  if (Math.abs(mid(pic) - mid(box)) > 2) throw new Error('the picture is not centred: ' + [mid(pic), mid(box)]);
  if (Math.abs(pic.left - cap.left) > 2 || Math.abs(pic.right - cap.right) > 2) throw new Error('the picture and its caption are not the same width');
  return 'kitchen before the start: first step with its dish, centred';
})()`;

/* 0.91.8: the New Year's countdown on the kitchen screen as in prototype 5. far: a live New Year party shows the pill at
   the top centre ("Til 2027", hours, minutes and seconds, the evening's bar), apart from the clock and the weather, and
   no countdown in the big card or on Hjem's card. near/count/godt: the preview runs the party's clock from the previewed
   step's time: 23.55 brings the pill down (near), Nedtælling (23.59) shows the last minute's number over the house,
   counting down from 60, and Godt nytår (00.00) shows Godt nytår and the year. */
const CDNY = (mode) => `(async () => { ${READY} ${SEED(true)}
  const mode = '${mode}';
  const setNy = async () => {
    const pa = ctx.data.planner.plans.find((x) => x.id === 'pfest').blocks[0].party, st = (id) => pa.steps.find((x) => x.id === id);
    Object.assign(st('d'), { t: '23:55', title: 'Klar til nytår', courses: [] });
    Object.assign(st('e'), { t: '23:59', title: 'Nedtælling', courses: [] });
    Object.assign(st('f'), { t: '00:00', title: 'Godt nytår', scene: 'Nytar', check: false });
    if (mode !== 'far') Object.assign(ctx.data.party, { preview: { music: true, ai: true, light: true }, step: { near: 'd', count: 'e', godt: 'f' }[mode] });
    ctx.render(true); await wait(400);
  };
  await setNy();
  if (mode === 'far' && root.querySelector('.sx-card .kk-cd5, .sx-card .py-scd, .sx-card .sx-ov')) throw new Error('a countdown on the Hjem card');
  p.setAttribute('screen', 'koekken'); p._kkStarted = false; p.requestRender(true); await wait(1400);
  ${SEED(true)} await setNy(); await wait(600);
  const R = (el) => el.getBoundingClientRect(), apart = (a, b) => { const x = R(a), y = R(b); return x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top; };
  const pill = () => root.querySelector('.kk-top .kk-cd5'), ov = () => root.querySelector('.kk .sx-ov');
  if (mode === 'far' || mode === 'near') {
    const c = pill(); if (!c) throw new Error('no countdown at the top');
    if (!/2027|20\\d\\d/.test(c.querySelector('small').textContent)) throw new Error('no year: ' + c.textContent);
    const us = [...c.querySelectorAll('.cd5-u')].map((u) => u.querySelector('i').textContent.trim());
    if (mode === 'far' && us.join() !== 'timer,min,sek') throw new Error('the boxes: ' + us);
    if (mode === 'near' && (us.join() !== 'min,sek' || !c.classList.contains('near'))) throw new Error('not near: ' + us + ' ' + c.className);
    if (!c.querySelector('.cd5-bar i')) throw new Error('no evening bar');
    if (ov()) throw new Error('an overlay before the last minute');
    await wait(1700);
    const s1 = c.querySelector('[data-u=s]').textContent; await wait(1100);
    if (c.querySelector('[data-u=s]').textContent === s1) throw new Error('the seconds do not move');
    if (mode === 'near') { const r = +c.querySelector('[data-u=m]').textContent * 60 + +c.querySelector('[data-u=s]').textContent; if (r > 300 || r < 290) throw new Error('the preview clock: ' + r); }
    await wait(900); // the near pill's move
    const ck = root.querySelector('.kk-clock > b'), wx = [...root.querySelectorAll('.kk-wx .kk-wxn, .kk-wx .kk-wxs, .kk-wx .kk-wxh')];
    if (!apart(c, ck) || wx.some((w) => !apart(c, w))) throw new Error('the countdown runs into the clock or the weather: ' + JSON.stringify([R(c), ...wx.map(R)].map((r) => [r.left, r.top, r.right, r.bottom].map(Math.round))));
    const box = R(c); if (box.left < 0 || box.right > innerWidth) throw new Error('outside the screen');
    if (mode === 'far') {
      const card = root.querySelector('.kk-c[data-kk=selskab]'); card.querySelector('.kk-hit').click(); await wait(1200);
      if (card.querySelector('.py-scd, .kk-cd5, .sx-ov') || !card.querySelector('.kkp-big .kkp-h')) throw new Error('a countdown in the big card');
    }
    return 'countdown pill ' + mode + ': ' + c.querySelector('.cd5-t').textContent.replace(/\\s+/g, ' ');
  }
  if (pill()) throw new Error('the pill in the last minute');
  const o = ov(); if (!o) throw new Error('no overlay');
  if (getComputedStyle(o).pointerEvents !== 'none') throw new Error('the overlay takes the taps');
  if (mode === 'count') {
    const n1 = +o.querySelector('.n').textContent; if (!(n1 <= 60 && n1 >= 50)) throw new Error('the last minute starts at ' + n1);
    if (!/til/i.test(o.querySelector('.l').textContent)) throw new Error('no "til 2027"');
    await wait(2200);
    const n2 = +ov().querySelector('.n').textContent; if (!(n2 < n1)) throw new Error('the number does not go down: ' + n1 + ' → ' + n2);
    return 'last minute: ' + n1 + ' → ' + n2;
  }
  if (!/Godt nytår|Happy New Year/.test(o.querySelector('.g').textContent) || !/20\\d\\d/.test(o.querySelector('.y').textContent)) throw new Error('not Godt nytår: ' + o.textContent);
  return 'Godt nytår over the house';
})()`;

/* 0.92.0: a log of the evening (party.log), a few entries of each sort */
const LOG = `[
  { at: new Date(Date.now() - 130 * 60000).toISOString(), k: 'start' },
  { at: new Date(Date.now() - 125 * 60000).toISOString(), k: 'scene', n: 'Hygge' },
  { at: new Date(Date.now() - 124 * 60000).toISOString(), k: 'play', n: 'Aftenlister' },
  { at: new Date(Date.now() - 123 * 60000).toISOString(), k: 'vol', v: { 'media_player.stue': 8 } },
  { at: new Date(Date.now() - 60 * 60000).toISOString(), k: 'tv', ids: ['media_player.stue'] },
  { at: new Date(Date.now() - 20 * 60000).toISOString(), k: 'say', n: 'velkomst', v: { 'media_player.stue': 32 } },
  { at: new Date(Date.now() - 19 * 60000).toISOString(), k: 'sayfail', why: 'tv' },
  { at: new Date(Date.now() - 12 * 60000).toISOString(), k: 'hold', on: true, who: 'Voksen' },
  { at: new Date(Date.now() - 10 * 60000).toISOString(), k: 'step', n: 'Middagen', hand: true, who: 'Voksen' },
  { at: new Date(Date.now() - 9 * 60000).toISOString(), k: 'mode', v: 'on' },
  { at: new Date(Date.now() - 8 * 60000).toISOString(), k: 'light', v: 'puls' },
  { at: new Date(Date.now() - 7 * 60000).toISOString(), k: 'weird' }
]`;
const KKOPEN = `p.setAttribute('screen', 'koekken'); p._kkStarted = false; p.requestRender(true); await wait(1400);
  ${SEED(true, true)} await wait(300);
  root.querySelector('.kk-c[data-kk=selskab] .kk-hit').click(); await wait(1000);
  root.querySelector('.kk-c[data-kk=selskab] .kk-open').click(); await wait(1200);
  if (!root.querySelector('.spp')) throw new Error('no Selskab popup');`;

/* 0.92.0: the speech's phases: prep (Laver talen … with Stop), fail (why, Luk that closes it here), in the popup, on
   the desk's label and on Hjem's card; and party.waiting: "Første punkt kl. …" with the first step. */
const SPEECH = (where) => `(async () => { ${READY} ${SEED(true, true)}
  const sp = (o) => { ctx.data.party = { ...ctx.data.party, speak: { who: '', until: new Date(Date.now() + 20000).toISOString(), ...o } }; ctx.render(true); };
  const pop = '${where}' === 'pop';
  if (pop) { ${KKOPEN} }
  const Q = (s) => root.querySelector(s);
  const B = pop ? '.spp .ais' : '.sx-card .py-speak';
  sp({ phase: 'prep', text: '' }); await wait(600);
  let b = Q(B); if (!b || !b.classList.contains('prep') || !/Laver talen|Making the speech/.test(b.textContent)) throw new Error('no prep banner: ' + (b && b.outerHTML.slice(0, 200)));
  if (!b.querySelector('[data-act=py-hush]') || b.querySelector('[data-act=py-again]')) throw new Error('prep: Stop without Ny tekst');
  if (pop && !/Laver talen|Making the speech/.test(Q('.spp [data-dj-ft]')?.textContent || '')) throw new Error('the desk does not say the speech is being made: ' + Q('.spp [data-dj-ft]')?.textContent);
  sp({ phase: 'say', text: 'Skål for aftenen.' }); await wait(500);
  b = Q(B); if (!b || b.classList.contains('prep') || !/Skål for aftenen/.test(b.textContent) || !b.querySelector('[data-act=py-again]')) throw new Error('say');
  sp({ phase: 'fail', text: '', why: 'tv' }); await wait(500);
  b = Q(B); if (!b || !b.classList.contains('fail') || !/Talen kunne ikke siges|could not be said/.test(b.textContent) || !/TV/.test(b.textContent)) throw new Error('no fail banner: ' + (b && b.textContent));
  if (b.querySelector('[data-act=py-again]')) throw new Error('fail has Ny tekst');
  if (pop && /skruet ned|turned down/.test(Q('.spp [data-dj-ft]')?.textContent || '')) throw new Error('the desk still says someone speaks');
  const r = b.getBoundingClientRect(); if (r.right > innerWidth + 1 || r.left < -1) throw new Error('the banner sticks out');
  b.querySelector('[data-act=py-spx]').click(); await wait(400);
  if (Q(B)) throw new Error('Luk did not close the fail banner');
  // waiting for the first step
  const w = new Date(Date.now() + 25 * 60000), hm = String(w.getHours()).padStart(2, '0') + '.' + String(w.getMinutes()).padStart(2, '0');
  ctx.data.party = { ...ctx.data.party, speak: null, step: null, waiting: w.toISOString() }; ctx.render(true); await wait(600);
  const line = pop ? Q('.spp .spp-now') : Q('.sx-card .sx-nowln');
  if (!line || !line.querySelector('small').textContent.includes(hm) || !/Første punkt|First step/.test(line.textContent) || !/Velkomst/.test(line.querySelector('b').textContent)) throw new Error('the waiting line: ' + (line && line.textContent));
  return 'speech phases and waiting (' + '${where}' + ')';
})()`;

/* 0.92.0: Aftenens log in the popup: a small button under the scenes, a list newest first with who, and back. */
const LOGPOP = `(async () => { ${READY} ${SEED(true, true)} ${KKOPEN}
  ctx.data.party = { ...ctx.data.party, log: ${LOG} }; ctx.render(true); await wait(500);
  const btn = root.querySelector('.spp .spp-right .spp-logb'); if (!btn) throw new Error('no Aftenens log button');
  btn.click(); await wait(500);
  const rows = [...root.querySelectorAll('.spp .spl .spl-r')]; if (rows.length !== 11) throw new Error('the log rows: ' + rows.length);
  if (!/Partylys|Party light/.test(rows[0].textContent) || !/startede|started/.test(rows.at(-1).textContent)) throw new Error('not newest first: ' + rows[0].textContent);
  const st = rows.find((r) => r.classList.contains('k-step')); if (!/valgt i hånden|chosen by hand/.test(st.textContent) || !/Voksen/.test(st.querySelector('small')?.textContent || '')) throw new Error('the step line: ' + st.textContent);
  if (!rows.some((r) => /Stue/.test(r.textContent) && /32 %/.test(r.textContent))) throw new Error('the say volumes');
  if (!rows.some((r) => r.classList.contains('k-tv') && /TV/.test(r.textContent))) throw new Error('the TV line');
  if (!/^\\d\\d\\.\\d\\d$/.test(rows[0].querySelector('time').textContent)) throw new Error('the time: ' + rows[0].querySelector('time').textContent);
  for (const r of rows) { const b = r.getBoundingClientRect(); if (b.right > innerWidth + 1) throw new Error('a row sticks out'); }
  root.querySelector('.spp .spl-bk').click(); await wait(500);
  if (root.querySelector('.spp .spl') || !root.querySelector('.spp .spp-left .stl')) throw new Error('back did not go back');
  return 'Aftenens log: ' + rows.length + ' rows';
})()`;

/* 0.92.0: the party ends while the popup is open: Tak for i aften, when, Fortryd within the minute, Aftenens log and
   Luk; it closes by itself (the wait shortened here), and the kitchen does not open it again. */
const ENDED = `(async () => { ${READY} ${SEED(true, true)} ${KKOPEN}
  const P = await import('/custom_components/hverdagsro/frontend/hv-party-pop.js');
  const endIt = (ago) => { ctx.data.party = { active: false, plan: 'pfest', block: 'bp', ended: new Date(Date.now() - ago).toISOString(), log: [...${LOG}, { at: new Date().toISOString(), k: 'end', why: 'sleep', who: 'Voksen' }] }; ctx.render(true); };
  endIt(2000); await wait(700);
  const e = () => root.querySelector('.spp.spp-end');
  if (!e() || !/Tak for i aften|Thank you for tonight/.test(e().textContent)) throw new Error('no end view');
  if (!/\\d\\d\\.\\d\\d/.test(e().querySelector('.spe-t')?.textContent || '') || !/Godnat|Good night/.test(e().querySelector('.spe-t').textContent)) throw new Error('when it ended: ' + e().querySelector('.spe-t')?.textContent);
  if (!e().querySelector('[data-act=py-resume]') || !e().querySelector('[data-close]')) throw new Error('no Fortryd or Luk');
  const c0 = calls.length; e().querySelector('[data-act=py-resume]').click(); await wait(400);
  if (!calls.slice(c0).some((c) => c.type === 'hverdagsro/party/resume')) throw new Error('Fortryd did not send');
  // the log in the end view
  e().querySelector('[data-act=spp-log]').click(); await wait(400);
  if (!root.querySelector('.spp.spp-end .spl .spl-r.k-end')) throw new Error('the log in the end view');
  root.querySelector('.spp .spl-bk').click(); await wait(400);
  // after the minute: no Fortryd
  endIt(70000); await wait(1400);
  if (!e() || e().querySelector('[data-act=py-resume]')) throw new Error('Fortryd after the minute');
  const r = e().querySelector('.spe').getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth + 1) throw new Error('the end view sticks out');
  P._setEndWait(1500); await wait(2600);
  if (root.querySelector('.spp')) throw new Error('the end view did not close by itself');
  ctx.render(true); await wait(1500);
  if (root.querySelector('.spp, .sheet.spp-sheet')) throw new Error('the kitchen opened it again');
  P._setEndWait(60000);
  return 'end view: Tak for i aften, Fortryd, log, closes by itself';
})()`;

/* 0.92.0: Planlægger › Selskab: Prøv stemmen, Dæmp om natten; the block's Slutter. */
const SET92 = `(async () => { ${READY} ${SEED(false)}
  ctx.go('plan:pfest/d1'); await wait(1000);
  // the block: Slutter
  const endC = (v) => root.querySelector('.pn-party .pp-endr [data-act=pp-end][data-v=' + v + ']');
  if (!endC('tail') || endC('tail').getAttribute('aria-pressed') !== 'true' || !endC('quiet') || !endC('time')) throw new Error('no Slutter row');
  const PA = () => ctx.data.planner.plans.find((x) => x.id === 'pfest').blocks[0].party;
  endC('quiet').click(); await wait(500);
  if (PA().end?.mode !== 'quiet' || endC('quiet').getAttribute('aria-pressed') !== 'true') throw new Error('quiet was not saved: ' + JSON.stringify(PA().end));
  endC('time').click(); await wait(500);
  if (PA().end?.mode !== 'time' || !/^\\d\\d:\\d\\d$/.test(PA().end.t || '')) throw new Error('time was not saved: ' + JSON.stringify(PA().end));
  const ti = root.querySelector('.pn-party .pp-endr [data-in=pp-endt]'); if (!ti) throw new Error('no time for the end');
  ti.value = '01:30'; ti.dispatchEvent(new Event('change', { bubbles: true })); await wait(500);
  if (PA().end.t !== '01:30') throw new Error('the end time was not saved: ' + JSON.stringify(PA().end));
  { const r = root.querySelector('.pn-party .pp-endr').getBoundingClientRect(), b = root.querySelector('.pn-party .pp').getBoundingClientRect(); if (r.right > b.right + 1) throw new Error('the Slutter row sticks out'); }
  root.querySelector('.pn-party [data-act=pp-set]').click(); await wait(900);
  const page = () => root.querySelector('.pp-setp');
  // Prøv stemmen
  const vt = page().querySelector('[data-act=ps-voicetest]'); if (!vt || !vt.parentElement.querySelector('[data-act=ps-hear]')) throw new Error('no Prøv stemmen next to Hør den');
  vt.click(); await wait(500);
  if (!calls.some((c) => c.type === 'hverdagsro/party/voicetest')) throw new Error('Prøv stemmen did not send');
  // Dæmp om natten
  page().querySelector('[data-act=ps-ai][data-f=tone][data-v=formel]').click(); await wait(400);
  if (page().querySelector('[data-in=ps-night]')) throw new Error('night fields while off');
  page().querySelector('[data-act=ps-night]').click(); await wait(500);
  let N = ctx.data.settings.party.night; if (!N?.on || N.at !== '23:00' || N.less !== 25) throw new Error('night on: ' + JSON.stringify(N));
  const at = page().querySelector('[data-in=ps-night][data-f=at]'); at.value = '22:30'; at.dispatchEvent(new Event('change', { bubbles: true })); await wait(500);
  const ls = page().querySelector('[data-in=ps-night][data-f=less]'); ls.value = '40'; ls.dispatchEvent(new Event('input', { bubbles: true }));
  if (!/40/.test(ls.parentElement.textContent)) throw new Error('the slider label');
  ls.dispatchEvent(new Event('change', { bubbles: true })); await wait(500);
  N = ctx.data.settings.party.night; if (N.at !== '22:30' || N.less !== 40 || !N.on) throw new Error('night: ' + JSON.stringify(N));
  if (ctx.data.settings.party.ai?.tone !== 'formel') throw new Error('the tone was lost');
  // another setting keeps the night
  page().querySelector('[data-act=ps-white]').click(); await wait(500);
  if (ctx.data.settings.party.night?.less !== 40) throw new Error('the night was lost by another setting');
  const w = page().getBoundingClientRect(); if (w.right > innerWidth + 1) throw new Error('the page sticks out');
  for (const el of page().querySelectorAll('.pp-night > *, .pp-hears > *')) if (el.getBoundingClientRect().right > w.right + 1) throw new Error('sticks out: ' + el.className);
  return 'Prøv stemmen, Dæmp om natten, Slutter';
})()`;

const phone = ["--narrow", "--width", "390", "--height", "844"];
export const runs = [
  ["--view", "hjem", ...phone, "--eval", HOME(true)],
  ["--view", "hjem", "--width", "1280", "--dark", "--eval", HOME(false)],
  ["--view", "hjem", ...phone, "--lang", "en", "--eval", GODNAT],
  ["--view", "hjem", "--width", "834", "--eval", BEFORE],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--user", "tablet", "--eval", KITCHEN],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--user", "tablet", "--eval", POPUP()],
  ["--view", "hjem", ...phone, "--user", "tablet", "--lang", "en", "--eval", POPUP()],
  ["--view", "hjem", ...phone, "--eval", MUSIK(true)],
  ["--view", "hjem", ...phone, "--dark", "--eval", MUSIK(false)],
  ["--view", "hjem", "--width", "1440", "--eval", MUSIK(true)],
  ["--view", "hjem", "--width", "1440", "--height", "900", "--eval", HOME(false)],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--user", "tablet", "--eval", KK5],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--user", "tablet", "--eval", KKBEFORE],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--user", "tablet", "--eval", KKAWAKE],
  ["--view", "hjem", "--width", "1366", "--height", "768", "--user", "tablet", "--lang", "en", "--eval", KK5],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--user", "tablet", "--eval", CDNY("far")],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--user", "tablet", "--eval", CDNY("near")],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--user", "tablet", "--eval", CDNY("count")],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--user", "tablet", "--lang", "en", "--eval", CDNY("godt")],
  ["--view", "hjem", ...phone, "--eval", CDNY("far").replace("p.setAttribute('screen', 'koekken')", "return 'Hjem: no countdown'; p.setAttribute('screen', 'koekken')")],
  ["--view", "planer", "--width", "1280", "--eval", PLAN],
  ["--view", "planer", ...phone, "--dark", "--eval", PLAN],
  ["--view", "planer", ...phone, "--eval", SETTINGS],
  ["--view", "planer", "--width", "1280", "--dark", "--eval", SETTINGS],
  ["--view", "planer", "--width", "1280", "--eval", STARTERS],
  ["--view", "hjem", ...phone, "--eval", SPEECH("home")],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--user", "tablet", "--eval", SPEECH("pop")],
  ["--view", "hjem", ...phone, "--user", "tablet", "--lang", "en", "--eval", SPEECH("pop")],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--user", "tablet", "--eval", LOGPOP],
  ["--view", "hjem", ...phone, "--user", "tablet", "--eval", LOGPOP],
  ["--view", "hjem", "--width", "1280", "--height", "800", "--user", "tablet", "--eval", ENDED],
  ["--view", "hjem", ...phone, "--user", "tablet", "--lang", "en", "--eval", ENDED],
  ["--view", "planer", "--width", "1280", "--eval", SET92],
  ["--view", "planer", ...phone, "--dark", "--eval", SET92],
];
