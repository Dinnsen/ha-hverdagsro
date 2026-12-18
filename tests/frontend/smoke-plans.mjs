/* 0.68.0 smoke runs: Planlæggeren. A plan made from a pasted note (days, to-dos, shopping, who brings what, a time
   plan, counts), the plan and a day, ticking and adding, the item sheet, Skriv, the + field, Opgaver, Lister and Hjem,
   a drive with charging stops, a packing list per person, templates. Generic test data only. */
const FE = "/custom_components/hverdagsro/frontend";
const NOTE = `Sommer og fødselsdag

Todos:
- [ ] Købe gave til Ida
- [ ] Rydde haven
- [x] Sende invitationer

Fødselsdag
Voksne: 10
Børn: 6

Kage: Anna
Pølser og brød: os
Salat: Mormor og morfar
Saftevand: ?

12:00: Gæsterne kommer
13:00: Frokost

Indkøb fødselsdag:
- [ ] Pølser 3x25 = 75
- [ ] Fløde 1 liter: 2x13,95
- [ ] Saft 20kr
- [x] Servietter

Sommerfest
Grill: Oskar og Mads
Is: ?

Pakkelegsgaver:
1. Slik
2. ?
`;
const SETUP = `
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 80 && !(window.__panel && window.__panel.ctx && window.__panel.ctx.data); i++) await wait(100);
  const P = window.__panel, root = P.shadowRoot, ctx = P.ctx;
  const must = (c, m) => { if (!c) throw new Error(m); };
  const until = async (f, n = 40) => { for (let i = 0; i < n; i++) { const v = f(); if (v) return v; await wait(100); } return f(); };
  const PL = await import('${FE}/hv-plans.js');
  const d0 = new Date(); const iso = (n) => { const d = new Date(d0.getTime() + n * 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const plan = PL.parseNote(ctx, ${JSON.stringify(NOTE)});
  plan.days[0].date = iso(5); plan.days[0].from = '12:00'; plan.days[1].date = iso(9);
  await ctx.save('planner', { plans: [plan], products: {} });
  const find = (type, day) => ctx.data.planner.plans[0].blocks.find((b) => b.type === type && (day === undefined || b.day === day));
`;

// The note becomes a plan: two days, the blocks in the right places, prices read.
const NOTE_RUN = `(async () => { ${SETUP}
  must(plan.title === 'Sommer og fødselsdag' && plan.days.map((d) => d.name).join() === 'Fødselsdag,Sommerfest', 'days: ' + JSON.stringify(plan.days));
  const types = plan.blocks.map((b) => b.type + (b.day ? '@' + plan.days.findIndex((d) => d.id === b.day) : '')).join();
  must(types === 'todo,counts@0,bring@0,time@0,shop@0,bring@1,num@1', 'blocks: ' + types);
  const shop = find('shop').items;
  must(shop[0].text === 'Pølser' && shop[0].qty === 3 && shop[0].price === 25, 'pølser: ' + JSON.stringify(shop[0]));
  must(shop[1].text === 'Fløde 1 liter' && shop[1].qty === 2 && shop[1].price === 13.95, 'fløde: ' + JSON.stringify(shop[1]));
  must(shop[2].price === 20 && shop[3].done, 'saft/servietter: ' + JSON.stringify(shop.slice(2)));
  const bring = find('bring', plan.days[0].id).items;
  must(bring[0].who.join() === 'anna' && bring[1].who.join() === 'Os' && bring[3].who.length === 0, 'who: ' + JSON.stringify(bring));
  must(find('bring', plan.days[1].id).items[0].who.join() === 'oskar,mads', 'two members');
  must(find('num').items[1].text === '' && find('counts').items[0].value === '10', 'num/counts');
  return 'the note became a plan'; })()`;

// The overview, the plan, a day; ticking, adding with a field, the item sheet.
const PLAN_RUN = `(async () => { ${SETUP}
  ctx.go('planer'); await wait(400);
  const card = await until(() => root.querySelector('.pn-card')); must(card, 'no plan card');
  must(/Om 5 dage/.test(card.textContent) && /1\\/3/.test(card.textContent), 'card: ' + card.textContent);
  card.click(); await wait(500);
  must(/Sommer og fødselsdag/.test(root.querySelector('.pn-title')?.textContent || ''), 'no title');
  must(root.querySelectorAll('.pn-day').length === 2, 'day cards');
  // tick the first to-do
  const cb = root.querySelector('.pn-todo .pn-cb'); cb.click(); await wait(400);
  must(ctx.data.planner.plans[0].blocks[0].items[0].done, 'not ticked');
  // add a to-do with a person and a day
  const add = root.querySelector('.pn-todo input[data-pn-add]'); add.value = 'Hente stole @Mads i morgen'; add.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true })); await wait(600);
  const t = find('todo').items.at(-1); must(t.text === 'Hente stole' && t.who.join() === 'mads' && t.due === iso(1), 'added: ' + JSON.stringify(t));
  // the day
  root.querySelector('.pn-dhead').click(); await wait(500);
  must(ctx.view === 'plan' && /\\//.test(ctx.arg), 'not on the day: ' + ctx.arg);
  must(root.querySelector('.pn-shop') && root.querySelector('.pn-time') && root.querySelector('.pn-bring') && root.querySelector('.pn-counts'), 'day blocks');
  must(/Mangler en/.test(root.querySelector('.pn-bring').textContent), 'no missing');
  const sum = root.querySelector('.pn-shop .pn-sum b').textContent; must(/122,90/.test(sum), 'sum: ' + sum);
  // add shopping with a quantity
  const sa = root.querySelector('.pn-shop input[data-pn-add]'); sa.value = 'chips 3'; sa.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true })); await wait(600);
  const ch = find('shop').items.at(-1); must(ch.text === 'Chips' && ch.qty === 3, 'chips: ' + JSON.stringify(ch));
  // who brings the saft: the item sheet
  [...root.querySelectorAll('.pn-bring .pn-it')].find((b) => /Saftevand/.test(b.textContent)).click(); await wait(400);
  const sh = root.querySelector('.sheet'); must(sh, 'no item sheet');
  sh.querySelector('[data-m="ida"]').click(); sh.querySelector('form').requestSubmit(); await wait(500);
  must(find('bring', plan.days[0].id).items[3].who.join() === 'ida', 'who not set');
  for (const b of root.querySelectorAll('.pn-cb, .pn-nav button, .pn-ib')) { const r = b.getBoundingClientRect(); if (r.height && r.height < 27.5) throw new Error('a small target: ' + b.outerHTML.slice(0, 80)); }
  return 'plan, day, tick, add, who'; })()`;

// Skriv: a heading, moving a block; a new day; the more menu copies and archives.
const EDIT_RUN = `(async () => { ${SETUP}
  ctx.go('plan:' + plan.id); await wait(500);
  root.querySelector('[data-act="pn-edit"]').click(); await wait(400);
  must(root.querySelector('.pn-ebar'), 'no edit bar');
  root.querySelector('.pn-ebar [data-kind="h1"]').click(); await wait(500);
  const ta = await until(() => root.querySelector('textarea[data-pn-text]')); must(ta, 'no heading field');
  ta.value = 'Husk'; ta.dispatchEvent(new Event('change', { bubbles: true })); await wait(500);
  must(ctx.data.planner.plans[0].blocks.some((b) => b.type === 'h1' && b.text === 'Husk'), 'heading not saved');
  root.querySelector('[data-act="pn-edit"]').click(); await wait(300);
  must(/Husk/.test(root.querySelector('.pn-h1')?.textContent || ''), 'heading not shown');
  // a new day (no calendar in the test: no event)
  root.querySelector('.pn-nav .add').click(); await wait(400);
  const f = root.querySelector('.sheet form'); f.querySelector('[name=name]').value = 'Oprydning'; f.querySelector('[name=date]').value = iso(10);
  const cal = f.querySelector('[name=incal]'); if (cal) cal.checked = false;
  f.requestSubmit(); await wait(700);
  must(ctx.data.planner.plans[0].days.some((d) => d.name === 'Oprydning' && d.date === iso(10)), 'day not added');
  // copy, save as template, archive
  root.querySelector('[data-act="pn-more"]').click(); await wait(300);
  root.querySelector('.sheet [data-a="temp"]').click(); await wait(500);
  must(ctx.data.planner.plans.some((p) => p.kind === 'template' && p.days.every((d) => !d.date) && p.blocks.every((b) => b.items.every((i) => !i.done))), 'no template');
  ctx.go('plan:' + plan.id); await wait(300);
  root.querySelector('[data-act="pn-more"]').click(); await wait(300);
  root.querySelector('.sheet [data-a="arch"]').click(); await wait(500);
  ctx.go('planer'); await wait(300);
  must(!root.querySelector('.pn-card'), 'archived plan still active');
  root.querySelector('[data-act="pn-tab"][data-id="arkiv"]').click(); await wait(300);
  must(/Sommer og fødselsdag/.test(root.querySelector('.pn-grid')?.textContent || ''), 'not in Arkiv');
  root.querySelector('[data-act="pn-tab"][data-id="skabeloner"]').click(); await wait(300);
  must(root.querySelectorAll('.pn-temp').length >= 4, 'templates: ' + root.querySelectorAll('.pn-temp').length);
  root.querySelector('[data-act="pn-tab"][data-id="aktive"]').click(); await wait(200);
  return 'Skriv, a day, template, archive'; })()`;

// The + field: "fødselsdag pølser 2" goes to the day's shopping; "sommerfest Ida tager is" to who brings what.
const QUICK_RUN = `(async () => { ${SETUP}
  ctx.go('hjem'); await wait(500);
  const open = async (text) => {
    if (!root.querySelector('#qs-q')) root.querySelector('.fab-btn').click();
    const i = await until(() => root.querySelector('#qs-q')); must(i, 'no + field');
    i.value = text; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(500);
    return [...root.querySelectorAll('.qs-r')];
  };
  let rows = await open('fødselsdag pølser 2');
  let row = rows.find((r) => /Pølser/.test(r.textContent) && /Indkøb · Fødselsdag/.test(r.textContent)); must(row, 'no row: ' + rows.map((r) => r.textContent.trim()).join(' | '));
  row.querySelector('.qs-rb').click(); await wait(700);
  must(find('shop').items.at(-1).text === 'Pølser' && find('shop').items.at(-1).qty === 2, 'not added: ' + JSON.stringify(find('shop').items.at(-1)));
  rows = await open('sommerfest Ida tager is');
  row = rows.find((r) => /Is: Ida/.test(r.textContent)); must(row, 'no bring row: ' + rows.map((r) => r.textContent.trim()).join(' | '));
  row.querySelector('.qs-rb').click(); await wait(700);
  must(find('bring', plan.days[1].id).items.at(-1).who.join() === 'ida', 'bring: ' + JSON.stringify(find('bring', plan.days[1].id).items.at(-1)));
  return 'the + field adds to the plan'; })()`;

// Opgaver, Lister and Hjem show the plan.
const OTHER_RUN = `(async () => { ${SETUP}
  ctx.go('opgaver'); await wait(600);
  const card = await until(() => root.querySelector('.pn-tasks')); must(card && /Købe gave til Ida/.test(card.textContent), 'not in Opgaver');
  card.querySelector('.pn-cb').click(); await wait(400);
  must(ctx.data.planner.plans[0].blocks[0].items[0].done, 'not ticked from Opgaver');
  ctx.go('lister'); await wait(600);
  root.querySelector('[data-act="lists-pick"]')?.click(); await wait(400);
  const pick = [...root.querySelectorAll('[data-pick]')].find((b) => /Indkøb/.test(b.textContent) && /Sommer/.test(b.textContent)); must(pick, 'no plan list in Lister');
  pick.click(); await wait(500);
  must(root.querySelector('.pn-lcard .pn-srow'), 'no shopping in Lister');
  ctx.go('hjem'); await wait(700);
  const home = await until(() => root.querySelector('[data-home="plan"] .pn-hb')); must(home && /Om 5 dage/.test(home.textContent), 'no plan on Hjem');
  return 'Opgaver, Lister and Hjem'; })()`;

// A drive: the route (made-up in the test), the cars, a charging stop, the way home, and EV Planner.
const DRIVE_RUN = `(async () => { ${SETUP}
  window.__ev = [];
  const cws = P.hass.callWS; P.hass = { ...P.hass, callWS: async (m) => { if (/vehicle_trip/.test(m.type)) { window.__ev.push(m); return {}; } return cws(m); } };
  await ctx.save('planner', { plans: [{ ...ctx.data.planner.plans[0], blocks: [...ctx.data.planner.plans[0].blocks, { id: 'bdrive', type: 'drive', day: plan.days[1].id, title: '', text: '', items: [], lists: [], drive: { to: 'Legoland', date: iso(9), arrive: '10:00', depart: null, car: '', back: null, route: null } }] }], products: {} });
  ctx.go('plan:' + plan.id + '/' + plan.days[1].id); await wait(600);
  root.querySelector('[data-act="pn-route"]').click(); await wait(900);
  const blk = await until(() => root.querySelector('.pn-drive .pn-map')); must(blk, 'no route drawn');
  const txt = root.querySelector('.pn-drive').textContent;
  must(/420 km/.test(txt) && /afgang/.test(txt), 'stats: ' + txt.slice(0, 200));
  must(root.querySelectorAll('.pn-car').length >= 1, 'no cars');
  must(root.querySelector('.pn-stop'), 'no charging stop: ' + txt.slice(0, 400));
  must(root.querySelector('.pn-backw'), 'no way home');
  const ev = root.querySelector('[data-act="pn-evtrip"]'); must(ev, 'no EV Planner button');
  ev.click(); await wait(400);
  must(window.__ev.length === 1 && window.__ev[0].kind === 'once' && window.__ev[0].date === iso(9), 'EV Planner: ' + JSON.stringify(window.__ev));
  return 'a drive with charging stops'; })()`;

// A packing list: a list per person, ticking in one, adding to it.
const PACK_RUN = `(async () => { ${SETUP}
  const pk = PL.parseNote(ctx, 'Pakkeliste Strand\\n\\nFælles:\\n- [ ] Parasol\\n- [x] Håndklæder\\n\\nIda:\\n- [ ] Badetøj\\n- [ ] Spand');
  await ctx.save('planner', { plans: [...ctx.data.planner.plans, pk], products: {} });
  must(pk.blocks.length === 1 && pk.blocks[0].lists.length === 2 && pk.blocks[0].lists[1].member === 'ida', 'pack parse: ' + JSON.stringify(pk.blocks[0].lists));
  ctx.go('plan:' + pk.id); await wait(500);
  must(root.querySelectorAll('.pn-pt').length >= 2, 'no rings');
  [...root.querySelectorAll('.pn-pt')].find((b) => /Ida/.test(b.textContent)).click(); await wait(300);
  must(/Badetøj/.test(root.querySelector('.pn-pack').textContent), 'not Ida\\'s list');
  const a = root.querySelector('.pn-pack input[data-pn-add]'); a.value = 'Solcreme'; a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true })); await wait(600);
  const items = ctx.data.planner.plans.at(-1).blocks[0].items; must(items.at(-1).text === 'Solcreme' && items.at(-1).list === pk.blocks[0].lists[1].id, 'added: ' + JSON.stringify(items.at(-1)));
  return 'a packing list per person'; })()`;

export const runs = [
  ["--view", "hjem", "--eval", NOTE_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", PLAN_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--dark", "--eval", EDIT_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", QUICK_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", OTHER_RUN],
  ["--view", "hjem", "--width", "1280", "--eval", DRIVE_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--lang", "en", "--eval", PACK_RUN],
];
