/* Smoke runs for 0.36.0: the rooms in the shape they have, the doors and windows in front of the viewer, the cooker
   hood and a machine that got a new entity, lamps, speakers and furniture as Husbyggeren says, and the page changes
   (hv-flow.js). Run alone: node tests/frontend/smoke.mjs --only form */
const H = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !(window.__panel && window.__panel.ctx && window.__panel.ctx.data && window.__panel.shadowRoot.querySelector('.view')); i++) await wait(100); const P = window.__panel; const root = P.shadowRoot; const $ = (s) => root.querySelector(s); const $$ = (s) => [...root.querySelectorAll(s)]; const must = (c, m) => { if (!c) throw new Error(m); }; const until = async (fn, ms = 4000) => { for (let i = 0; i < ms / 50; i++) { const v = fn(); if (v) return v; await wait(50); } return fn(); };";
const G = `
  const I = await import('/custom_components/hverdagsro/frontend/hv-iso.js'), K = await import('/custom_components/hverdagsro/frontend/hv-roomkit.js'), Hs = await import('/custom_components/hverdagsro/frontend/hv-house.js');
  const draw = (id, layer = 'lys', w = 600, h = 440) => I.isoRoom(P.ctx, K.allRooms(P.ctx).find((r) => r.id === id), { layer, w, h, prefix: 't' }).svg;
  const house = (f) => { const o = JSON.parse(JSON.stringify(P.ctx.data.house)); f(o); P.ctx.data.house = o; };
  const room = (o, id) => o.rooms.find((r) => r.id === id);
  const fine = (svg, what) => { must(svg && svg.startsWith('<svg'), what + ': no drawing'); must(!/NaN|undefined|Infinity/.test(svg), what + ': broken numbers'); };
`;
const ev = (body) => `(async () => { ${H} ${G} ${body} })()`;

/* An L-shaped room is drawn as one: other walls and another floor than the box round it. All layers, no broken numbers. */
const SHAPE = ev(`
  const box = draw('stue'); fine(box, 'box');
  house((o) => { room(o, 'stue').pts = [[460, 100], [900, 100], [900, 400], [640, 400], [640, 280], [460, 280]]; });
  for (const l of ['lys', 'lyd', 'tryg', 'luft', 'app']) fine(draw('stue', l), 'L ' + l);
  const L = draw('stue'); must(L !== box, 'the L-shape is drawn as a box'); const clip = (s) => /<clipPath id="[^"]*-clipF"><path d="([^"]*)"/.exec(s)[1]; must(clip(L).split('L').length === 6, 'the floor has ' + clip(L).split('L').length + ' corners');
  house((o) => { room(o, 'stue').pts = [[460, 100], [900, 100], [900, 330], [830, 400], [460, 400]]; }); fine(draw('stue'), 'a slanted wall');
  house((o) => { room(o, 'stue').pts = [[462, 102], [899, 99], [901, 400], [459, 398]]; }); must(clip(draw('stue')).split('L').length === 4 || /^M0/.test(clip(draw('stue'))), 'a wall a little askew is another wall');
  return 'shapes ok';`);

/* Tryghed: a door and a window in the walls nearest the viewer hang in the air, with their state. */
const AIR = ev(`
  let seen = 0;
  for (const [x, y, ang] of [[560, 400, 0], [900, 250, 90], [460, 250, 90], [640, 100, 0]]) {
    house((o) => { o.items = o.items.filter((i) => !['door', 'window', 'port'].includes(i.type)); o.items.push({ type: 'door', id: 't-door', name: 'Dør', x, y, ang, w: 54, ent: 'binary_sensor.terrassedor' }); });
    const s = draw('stue', 'tryg'); fine(s, 'tryg'); if (s.includes('iso-air')) seen++;
  }
  must(seen >= 1, 'no door in the air'); must(seen <= 3, 'the back walls\\' doors are in the air too'); return 'air ok ' + seen;`);

/* Husbyggeren's lamps, speakers and furniture all have a drawing of their own. */
const KINDS = ev(`
  const seen = new Map();
  for (const lk of Object.keys(Hs.LIGHTK)) {
    house((o) => { o.items = [{ type: 'light', id: 'x', lk, ent: 'light.stue', name: 'x', x: 680, y: lk === 'strip' ? 104 : 250, w: 24, h: 24 }]; room(o, 'stue').bare = 1; });
    const s = draw('stue'); fine(s, lk); seen.set(lk, s);
  }
  const shapes = ['flat', 'spot', 'pendant', 'globe', 'bell', 'disc', 'tier', 'linear', 'floor', 'domefl', 'table', 'mush', 'ball']; for (const a of shapes) for (const b of shapes) must(a === b || seen.get(a) !== seen.get(b), a + ' is drawn like ' + b);
  const sp = new Map();
  for (const sk of Object.keys(Hs.SPKK)) { house((o) => { o.items = [{ type: 'speaker', id: 'x', sk, ent: 'media_player.stue', name: 'x', x: 500, y: 250, w: 14, h: 12 }]; }); for (const l of ['lys', 'lyd']) fine(draw('stue', l), sk); sp.set(sk, draw('stue')); }
  for (const a of ['floor', 'wall', 'ceil', 'sub', 'roam']) for (const b of ['floor', 'wall', 'ceil', 'sub', 'roam']) must(a === b || sp.get(a) !== sp.get(b), a + ' sounds like ' + b);
  for (const fk of ['usofa', 'highb', 'wshelf', 'sofa', 'island', 'counter', 'bed2', 'wardrobe', 'table']) { house((o) => { o.items = [{ type: 'furn', id: 'x', fk, name: 'x', x: 680, y: 130, w: 100, h: 50, rot: 0 }]; }); const a = draw('stue'); house((o) => { o.items[0].col = '#4F6C8C'; }); const b = draw('stue'); fine(a, fk); fine(b, fk); must(a !== b, fk + ' has no colour'); }
  return 'kinds ok';`);

/* "Vis kun vores egne møbler": nothing is made up. */
const BARE = ev(`
  house((o) => { o.items = []; }); const full = draw('stue'); house((o) => { room(o, 'stue').bare = 1; }); const bare = draw('stue'); must(bare.length < full.length * 0.8, 'the room is still furnished'); fine(bare, 'bare'); return 'bare ok';`);

/* The hood hangs in the kitchen; the oven that got a new entity is found again and stands in the kitchen. */
const HOOD = ev(`
  const S = P.ctx.hass.states; const add = (id, state, a = {}) => { S[id] = { entity_id: id, state, attributes: a, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() }; };
  add('fan.emhaette', 'on', { friendly_name: 'Emhætte', percentage: 50 }); add('sensor.ovn_operation_state', 'inactive', { friendly_name: 'Ovn' });
  const D = P.ctx.data; D.appliances = [...D.appliances, { id: 't-hood', entity: 'fan.emhaette', name: 'Emhætte', kind: 'hood', room: 'kokken', controls: [] }, { id: 't-ovn', entity: 'sensor.gone_operationstate', name: 'Ovn', kind: 'oven', controls: ['sensor.gone_time'] }];
  house((o) => { o.items.push({ type: 'oven', id: 't-ovn', name: 'Ovn', x: 150, y: 118, ent: 'sensor.ovn_operation_state' }, { type: 'hob', id: 't-hob', name: 'Kogeplade', x: 260, y: 118, ent: '' }, { type: 'hood', id: 't-hood', name: 'Emhætte', x: 260, y: 118, ent: 'fan.emhaette' }); });
  const A = await import('/custom_components/hverdagsro/frontend/hv-appliances.js'); A.heal(P.ctx); const ovn = D.appliances.find((a) => a.id === 't-ovn'); must(ovn.entity === 'sensor.ovn_operation_state', 'the oven is still ' + ovn.entity); must(!ovn.controls.length, 'a control that is gone stayed');
  const list = A.appliancesInRoom(P.ctx, K.allRooms(P.ctx).find((r) => r.id === 'kokken')).map((a) => a.kind); must(list.includes('hood') && list.includes('oven'), 'in the kitchen: ' + list);
  const s = draw('kokken', 'app'); fine(s, 'app'); must(/Emhætte|hood/i.test(s) && /Ovn|oven/i.test(s), 'no chips for the hood and the oven'); return 'hood ok';`);

/* Husbyggeren: a speaker's kind, a lamp's shape, a piece's colour, only our own furniture. */
const BUILD = ev(`
  must(await until(() => $('[data-hz=tool][data-id="spk-ceil"]')), 'no speaker kinds'); for (const id of ['spk-wall', 'spk-floor', 'spk-sub', 'spk-roam', 'spk-bar', 'spk-inwall', 'light:globe', 'light:linear', 'light:cloud', 'light:bollard', 'furn:usofa']) must($('[data-hz=tool][data-id="' + id + '"]'), 'no ' + id);
  must(!/undefined/.test($('.hz-tool').parentElement.parentElement.textContent), 'a tool without a name'); return 'tools ok';`);

/* ---- the page changes */
const still = `const calm = async () => { await until(() => !$('.hv-old') && !$('.hv-was'), 3000); };`;
const FLOW = (a, b) => ev(`${still}
  must(await until(() => $('#hf.drawn') || !$('#hf')), 'no house'); await calm(); const me = $('#me').firstElementChild; const go = async (v) => { P.ctx.go(v); must($('.view.hv-old'), v + ': the page before is gone at once'); must($$('#main > .view').length === 2 && !$('#main > .view').classList.contains('hv-old'), v + ': the new page is not first'); must(P.scrollTop === 0, v + ' does not start at its top'); const moving = [$('#hf-house'), $('#main > .view')].flatMap((e) => e.getAnimations()).length; P.ctx.render(true); must($('.view.hv-old'), v + ': a redraw cut the change short'); await calm(); must($$('#main > .view').length === 1, v + ': ' + $$('#main > .view').length + ' pages'); return moving; };
  must(await go('${b}') > 1, 'the house does not move'); must(await go('${a}') > 1, 'nothing moves on the way back'); P.ctx.go('${b}'); P.ctx.go('${a}'); P.ctx.go('${b}'); await calm(); must($$('#main > .view').length === 1 && P.ctx.view === '${b}', 'quick taps leave a page behind'); must($('#me').firstElementChild === me, 'the profile picture is drawn anew');
  P.ctx.go('rum'); await calm(); must(!$('#app').classList.contains('hf-leave') && $('#hf').hidden, 'the house stays over the rooms'); P.ctx.go('${a}'); await calm(); must(!$('#hf').hidden, 'the house did not come back'); must(document.documentElement.scrollWidth <= innerWidth, 'too wide'); return 'flow ok';`);
/* Without motion a page changes at once. */
const CUT = ev(`P.ctx.go('kalender'); must(!$('.hv-old') && $$('#main > .view').length === 1, 'an animation without motion'); return 'cut ok';`);

const phone = ["--narrow", "--width", "390", "--height", "844"], tablet = ["--width", "1280", "--height", "800"];
const F = ["--mock", "husfront", "--view", "hjem"];
export const runs = [
  ["--view", "rum:stue", ...phone, "--eval", SHAPE],
  ["--view", "rum:stue", ...tablet, "--dark", "--eval", AIR],
  ["--view", "rum:stue", ...phone, "--eval", KINDS],
  ["--view", "rum:stue", ...tablet, "--eval", BARE],
  ["--view", "rum:kokken", ...phone, "--dark", "--eval", HOOD],
  ["--view", "husbygger", ...tablet, "--eval", BUILD],
  ["--view", "husbygger", ...tablet, "--lang", "en", "--dark", "--eval", BUILD],
  [...F, ...phone, "--dark", "--motion", "--eval", FLOW("hjem", "kalender")],
  [...F, ...tablet, "--motion", "--eval", FLOW("hjem", "madplan")],
  [...F, ...phone, "--eval", CUT],
];
