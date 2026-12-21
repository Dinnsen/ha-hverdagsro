/* Smoke runs: Planlæggeren (0.68.0), written like a note (0.69.0). A plan made from a pasted note, writing lines
   (Enter, Backspace, /commands), lists and Antal in place, a time plan with "dagen før", shopping with products while
   typing, Opgaver by day, a budget without a limit, a drive with a map and places, sharing, a change from someone
   else while typing, the + field, Opgaver, Lister and Hjem, a packing list per person. Generic test data only. */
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
  const PL = await import('${FE}/hv-plan-util.js');
  const d0 = new Date(); const iso = (n) => { const d = new Date(d0.getTime() + n * 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const plan = PL.parseNote(ctx, ${JSON.stringify(NOTE)});
  plan.days[0].date = iso(5); plan.days[0].from = '12:00'; plan.days[1].date = iso(9);
  await ctx.save('planner', { plans: [plan], products: {} });
  const key = async (k) => { await window.__press(k); await wait(160); };
  const type = async (t) => { await window.__type(t); await wait(120); };
  const focused = () => root.activeElement;
  const fresh = () => ctx.data.planner.plans.find((p) => p.id === plan.id);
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


// The plan: the bars, ticking, adding a to-do with a person and a day, a day with its blocks; big enough targets.
const PLAN_RUN = `(async () => { ${SETUP}
  ctx.go('planer'); await wait(400);
  const card = await until(() => root.querySelector('.pn-card')); must(card, 'no plan card');
  must(/Om 5 dage/.test(card.textContent) && /1\\/3/.test(card.textContent), 'card: ' + card.textContent);
  card.click(); await wait(600);
  must(/Sommer og fødselsdag/.test(root.querySelector('.pn-title')?.textContent || ''), 'no title');
  must(root.querySelectorAll('.pn-day').length === 2, 'day cards');
  const cb = root.querySelector('.pn-b-todo .pn-cb'); cb.click(); await wait(600);
  must(find('todo').items[0].done, 'not ticked');
  // a new to-do line: "Ny linje", type, Enter reads @who and the day
  root.querySelector('.pn-b-todo [data-act="pn-newline"]').click(); await wait(400);
  must(focused()?.dataset?.kind === 'item', 'no line in focus: ' + focused()?.outerHTML?.slice(0, 80));
  await type('Hente stole @Mads i morgen'); await key('Enter'); await wait(700);
  const t = find('todo').items.find((i) => /Hente stole/.test(i.text)); must(t && t.text === 'Hente stole' && t.who.join() === 'mads' && t.due === iso(1), 'added: ' + JSON.stringify(t));
  root.querySelector('.pn-dhead').click(); await wait(600);
  must(ctx.view === 'plan' && /\\//.test(ctx.arg), 'not on the day: ' + ctx.arg);
  must(root.querySelector('.pn-b-shop') && root.querySelector('.pn-b-time') && root.querySelector('.pn-b-bring') && root.querySelector('.pn-b-counts'), 'day blocks');
  must(/mangler en/.test(root.querySelector('.pn-b-bring').textContent), 'no missing');
  for (const b of root.querySelectorAll('.pn-cb, .pn-navs button, .pn-addday, .pn-top .pn-ib, .pn-step button')) { const r = b.getBoundingClientRect(); if (r.height && r.height < 27.5) throw new Error('a small target: ' + b.outerHTML.slice(0, 80)); }
  const nav = root.querySelector('.pn-navs').getBoundingClientRect(), add = root.querySelector('.pn-addday').getBoundingClientRect();
  must(Math.abs((nav.top + nav.height / 2) - (add.top + add.height / 2)) < 4, '+ Dag not in line: ' + JSON.stringify([nav.top, nav.height, add.top, add.height]));
  return 'plan, tick, a line with who and when, the day'; })()`;

// Writing: the ghost line, Enter for the next line, /tjek makes a check list, Enter between items, Backspace on an empty
// item goes back to text, Antal in place.
const WRITE_RUN = `(async () => { ${SETUP}
  ctx.go('plan:' + plan.id); await wait(600);
  root.querySelector('[data-act="pn-ghost"]').click();
  // focused during the tap itself (iPhone opens the keyboard only then)
  must(focused()?.dataset?.kind === 'text', 'ghost line not focused during the tap: ' + focused()?.outerHTML?.slice(0, 80));
  await wait(500);
  must(focused()?.dataset?.kind === 'text', 'ghost gave no line: ' + focused()?.outerHTML?.slice(0, 80));
  await type('Husk'); await key('Enter'); await wait(500);
  must(focused()?.dataset?.kind === 'text' && focused() !== null, 'no next line');
  await type('/tjek'); await wait(300);
  must(!root.querySelector('.pn-slash').hidden && /Tjekliste/.test(root.querySelector('.pn-slash').textContent), 'no slash menu');
  await key('Enter'); await wait(600);
  must(focused()?.dataset?.kind === 'item', 'no item after /tjek: ' + focused()?.outerHTML?.slice(0, 80));
  await type('Æg'); await key('Enter'); await type('Mel'); await key('Enter'); await wait(400);
  await key('Backspace'); await wait(900);
  const p = fresh();
  must(p.blocks.some((b) => b.type === 'p' && b.text === 'Husk'), 'text line: ' + JSON.stringify(p.blocks.map((b) => [b.type, b.text])));
  const l = p.blocks.find((b) => b.type === 'list' && b.items.some((i) => i.text === 'Æg'));
  must(l && l.items.map((i) => i.text).join() === 'Æg,Mel', 'list: ' + JSON.stringify(l));
  must(focused()?.dataset?.kind === 'text' || focused()?.dataset?.kind === 'item', 'focus lost after Backspace');
  // Antal: the stepper and the number field in place
  ctx.go('plan:' + plan.id + '/' + plan.days[0].id); await wait(600);
  root.querySelector('.pn-b-counts [data-act="pn-val"][data-d="1"]').click(); await wait(600);
  must(find('counts', plan.days[0].id).items[0].value === '11', 'stepper: ' + JSON.stringify(find('counts', plan.days[0].id).items[0]));
  return 'lines, /tjek, Enter, Backspace, Antal'; })()`;

// The time plan: "dagen før kl 12 lav and" goes before the day; a tap on a time opens it; +15 moves the later ones too.
const TIME_RUN = `(async () => { ${SETUP}
  ctx.go('plan:' + plan.id + '/' + plan.days[0].id); await wait(600);
  const a = root.querySelector('.pn-b-time input[data-pn-add]'); a.focus(); await type('dagen før kl 12 lav and'); await key('Enter'); await wait(700);
  const tb = find('time', plan.days[0].id);
  const and = tb.items.find((i) => /and/i.test(i.text)); must(and && and.time === '12:00' && and.offset === -1 && and.text === 'Lav and', 'and: ' + JSON.stringify(and));
  must(/Dagen før/i.test(root.querySelector('.pn-b-time').textContent), 'no Dagen før group');
  const first = tb.items.find((i) => i.time === '12:00' && !i.offset);
  root.querySelector('.pn-tchip[data-id="' + first.id + '"]').click(); await wait(400);
  root.querySelector('[data-act="pn-tstep"][data-id="' + first.id + '"][data-d="15"]').click(); await wait(800);
  const tb2 = find('time', plan.days[0].id);
  must(tb2.items.find((i) => i.id === first.id).time === '12:15', 'not moved: ' + JSON.stringify(tb2.items));
  must(tb2.items.find((i) => i.text === 'Frokost').time === '13:15', 'the next did not follow: ' + JSON.stringify(tb2.items));
  must(tb2.items.find((i) => i.id === and.id).time === '12:00', 'the day before moved');
  return 'time plan: the day before and moving'; })()`;

// Shopping: the products follow the words (no old answer on top), pick one in the list, choose in the line.
const SHOP_RUN = `(async () => { ${SETUP}
  P.hass.config.components.push('middagsro');
  ctx.go('plan:' + plan.id + '/' + plan.days[0].id); await wait(600);
  const a = root.querySelector('.pn-b-shop input[data-pn-add]'); a.focus();
  await type('ka'); await wait(150); await type('rtofler'); await wait(900);
  const box = root.querySelector('.pn-b-shop [data-sug]'); must(box && !box.hidden, 'no suggestions');
  must(/Kartofler øko/.test(box.textContent) && !/Ka øko/.test(box.textContent), 'old answer: ' + box.textContent);
  must(/Butik A svarer ikke – varerne er fra Butik B/.test(box.querySelector('.pn-from.warn')?.textContent || ''), 'no shop line: ' + box.textContent.slice(0, 120));
  box.querySelector('[data-sugpick="1"]').click(); await wait(800);
  const it = find('shop', plan.days[0].id).items.find((i) => /artofler/.test(i.text)); must(it && it.product && /Kartofler/.test(it.product.name) && it.product.store === 'Butik B' && it.product.entry === 'mr2', 'picked: ' + JSON.stringify(it));
  // the inline chooser in a line without a product
  const pol = find('shop', plan.days[0].id).items[0];
  const exp = root.querySelector('[data-act="pn-pexp"][data-id="' + pol.id + '"]'); must(exp, 'no choose button on a line');
  exp.click(); await wait(900);
  const pch = root.querySelector('[data-pch="' + pol.id + '"]'); must(pch && pch.querySelector('[data-pick]'), 'no inline chooser');
  pch.querySelector('[data-pick]').click(); await wait(800);
  must(find('shop', plan.days[0].id).items[0].product, 'not chosen inline');
  must(/kr/.test(root.querySelector('.pn-b-shop').textContent), 'no price');
  must(/· Butik B/.test(root.querySelector('.pn-b-shop .pn-prod').textContent), 'no shop on the line');
  must(/Til Butik B/.test(root.querySelector('.pn-b-shop .pn-send').textContent), 'send: ' + root.querySelector('.pn-b-shop .pn-send').textContent);
  // 0.72.0: the line stays while its chooser is open, and Luk closes it; a product chosen by mistake can be removed
  const other = find('shop', plan.days[0].id).items[1];
  root.querySelector('.pn-b-shop [data-act="pn-pexp"][data-id="' + other.id + '"]').click(); await wait(700);
  must(root.querySelector('.pn-b-shop .pn-row[data-item="' + other.id + '"]') && root.querySelector('[data-pch="' + other.id + '"]'), 'the line went away with its chooser open');
  must(root.querySelectorAll('.pn-b-shop .pn-fold').length <= 1, 'a doubled fold');
  root.querySelector('[data-pch="' + other.id + '"] .pn-pchx.close').click(); await wait(500);
  must(!root.querySelector('[data-pch]'), 'Luk did not close the chooser');
  root.querySelector('.pn-b-shop [data-act="pn-pexp"][data-id="' + other.id + '"]').click(); await wait(600);
  root.querySelector('.pn-b-shop .pn-h1, .pn-title, h1')?.click(); root.querySelector('.pn-b-shop .pn-bh')?.click(); await wait(500);
  must(!root.querySelector('[data-pch]'), 'a tap outside did not close the chooser');
  root.querySelector('.pn-b-shop [data-act="pn-pexp"][data-id="' + pol.id + '"]').click(); await wait(600);
  root.querySelector('[data-pch="' + pol.id + '"] [data-act="pn-punset"]').click(); await wait(600);
  must(!find('shop', plan.days[0].id).items[0].product, 'Fjern vare kept the product');
  root.querySelector('[data-pch] .pn-pchx.close').click(); await wait(500);
  // the number: "2 stk" opens a stepper that stays while it is used
  const q0 = find('shop', plan.days[0].id).items[0].qty || 1;
  root.querySelector('.pn-b-shop [data-act="pn-qopen"][data-id="' + pol.id + '"]').click(); await wait(400);
  const plus = root.querySelector('.pn-b-shop .pn-qs [data-d="1"]'); must(plus, 'no stepper');
  must(plus.getBoundingClientRect().width >= 40 && plus.getBoundingClientRect().height >= 40, 'small stepper: ' + plus.getBoundingClientRect().width);
  plus.click(); await wait(500); root.querySelector('.pn-b-shop .pn-qs [data-d="1"]').click(); await wait(600);
  must(find('shop', plan.days[0].id).items[0].qty === q0 + 2, 'qty: ' + find('shop', plan.days[0].id).items[0].qty);
  // every line goes to the shop: a product as the product, the rest as text
  P.hass.__calls.length = 0;
  root.querySelector('.pn-b-shop .pn-send').click(); await wait(900);
  const adds = P.hass.__calls.filter((c) => c.type === 'middagsro/list/add');
  const open = find('shop', plan.days[0].id).items.filter((i) => !i.done);
  must(adds.length === open.length, 'sent ' + adds.length + ' of ' + open.length);
  must(adds.some((c) => c.name && !c.product_id) && adds.some((c) => c.product_id), 'names and products: ' + JSON.stringify(adds));
  return 'products while typing and inline, Luk, stepper, all lines sent'; })()`;

// Opgaver by day: a section per day, each with its own field.
const TASKS_RUN = `(async () => { ${SETUP}
  ctx.go('plan:' + plan.id + '/opgaver'); await wait(600);
  const secs = root.querySelectorAll('.pn-tday'); must(secs.length === 3, 'sections: ' + secs.length);
  must(/Før fødselsdag/.test(secs[0].textContent) && /Sommerfest/.test(secs[2].textContent), 'section names: ' + [...secs].map((s) => s.querySelector('h2').textContent));
  const f = root.querySelector('input[data-pn-task="' + plan.days[1].id + '"]'); f.focus(); await type('Hente grill'); await key('Enter'); await wait(800);
  const b = fresh().blocks.find((x) => x.type === 'todo' && x.day === plan.days[1].id); must(b && b.items[0].text === 'Hente grill', 'task on the day: ' + JSON.stringify(b));
  must(/Hente grill/.test(root.querySelectorAll('.pn-tday')[2].textContent), 'not shown under the day');
  return 'Opgaver by day'; })()`;

// A budget from /budget: lines with "pp", the sum without a limit (no bar, no "tilbage"), people make pp count.
const BUDGET_RUN = `(async () => { ${SETUP}
  ctx.go('plan:' + plan.id); await wait(600);
  root.querySelector('[data-act="pn-ghost"]').click(); await wait(400);
  await type('/budget'); await wait(300); await key('Enter'); await wait(700);
  const bb = fresh().blocks.find((b) => b.type === 'budget'); must(bb, 'no budget block');
  must(focused()?.matches?.('input[data-pn-add]'), 'budget field not in focus');
  await type('Hytte 3.600'); await key('Enter'); await wait(500);
  await type('Badeland 150 pp'); await key('Enter'); await wait(800);
  let b = fresh().blocks.find((x) => x.id === bb.id);
  must(b.items.length === 2 && b.items[0].price === 3600 && b.items[1].unit === 'person' && b.items[1].price === 150, 'items: ' + JSON.stringify(b.items));
  const pe = root.querySelector('[data-block="' + bb.id + '"] input[data-pn-budget="people"]'); pe.value = '4'; pe.dispatchEvent(new Event('change', { bubbles: true })); await wait(900);
  const txt = root.querySelector('[data-block="' + bb.id + '"]').textContent;
  must(/4\\.200/.test(txt), 'sum: ' + txt.slice(0, 300));
  must(!/tilbage/i.test(txt) && !root.querySelector('[data-block="' + bb.id + '"] .pn-bbar'), 'a bar without a limit');
  return 'a budget that just sums'; })()`;

// A drive: places while typing, the route, the map, chargers, EV Planner.
const DRIVE_RUN = `(async () => { ${SETUP}
  window.__ev = [];
  const cws = P.hass.callWS; P.hass = { ...P.hass, callWS: async (m) => { if (/vehicle_trip/.test(m.type)) { window.__ev.push(m); return {}; } return cws(m); } };
  ctx.go('plan:' + plan.id + '/' + plan.days[1].id); await wait(600);
  root.querySelector('[data-act="pn-ghost"]').click(); await wait(400);
  await type('/kørsel'); await wait(300); await key('Enter'); await wait(800);
  const inp = await until(() => root.querySelector('input[data-pn-dto][data-role="to"]')); must(inp, 'no Hvorhen field');
  must(focused() === inp, 'Hvorhen does not have the caret');
  inp.focus(); await type('lego'); await wait(900);
  const sug = inp.closest('.pn-dto-w').querySelector('[data-dsug]'); must(sug && !sug.hidden && /Lego Feriepark/.test(sug.textContent), 'no places: ' + sug?.textContent);
  sug.querySelector('[data-place="0"]').click(); await wait(1200);
  const blk = await until(() => root.querySelector('.pn-drive .pn-map')); must(blk, 'no map');
  // 0.72.0: the tiles come through Home Assistant (no map service asked from the browser, no key)
  must(await until(() => root.querySelector('.pn-drive .pn-map img[data-tile][src^="blob:"]')), 'no map tiles');
  must(!root.querySelector('.pn-drive .pn-map img[src^="http"]'), 'a tile from the internet');
  must(P.hass.__calls.some((c) => c.type === 'fetch' && String(c.url).startsWith('/api/hverdagsro/planner/tile/')), 'tile not asked from Home Assistant');
  const txt = root.querySelector('.pn-drive').textContent;
  must(/420 km/.test(txt), 'stats: ' + txt.slice(0, 200));
  must(root.querySelector('.pn-node.stop'), 'no charging stop: ' + txt.slice(0, 400));
  must(root.querySelectorAll('.pn-car').length >= 1, 'no cars');
  const ar = root.querySelector('input[data-pn-drive="arrive"]'); ar.value = '10:00'; ar.dispatchEvent(new Event('change', { bubbles: true })); await wait(900);
  must(/kør \\d/.test(root.querySelector('.pn-drive').textContent), 'no departure time: ' + JSON.stringify(fresh().blocks.find((b) => b.type === 'drive').drive).slice(0, 300) + ' | ' + root.querySelector('.pn-drow')?.textContent);
  const ev = root.querySelector('[data-act="pn-evtrip"]'); must(ev, 'no EV Planner button');
  ev.click(); await wait(500);
  must(window.__ev.length === 1 && window.__ev[0].kind === 'once', 'EV Planner: ' + JSON.stringify(window.__ev));
  // 0.71.0: the battery at the start by hand, a stop on the way, another start, one way only
  const drv = () => fresh().blocks.find((b) => b.type === 'drive').drive;
  const soc = root.querySelector('input[data-pn-drive="soc"]'); must(soc, 'no battery at the start');
  soc.value = '55'; soc.dispatchEvent(new Event('change', { bubbles: true })); await wait(700);
  must(String(drv().soc) === '55' && /55 %/.test(root.querySelector('.pn-node.home')?.textContent || ''), 'the start battery was not used: ' + root.querySelector('.pn-node.home')?.textContent);
  const vin = root.querySelector('input[data-pn-dto][data-role="via"]'); must(vin, 'no stop on the way');
  vin.focus(); await type('ribe'); await wait(900);
  vin.closest('.pn-dto-w').querySelector('[data-place="0"]').click(); await wait(1200);
  must(globalThis.__routeAsked?.via?.length === 1 && root.querySelector('.pn-dvia') && root.querySelector('.pn-node.via'), 'the stop was not on the route: ' + JSON.stringify(globalThis.__routeAsked));
  const fin = root.querySelector('input[data-pn-dto][data-role="from"]'); fin.focus(); await type('sommer'); await wait(900);
  fin.closest('.pn-dto-w').querySelector('[data-place="0"]').click(); await wait(1200);
  must(globalThis.__routeAsked?.from?.name && /Sommer/.test(root.querySelector('.pn-node.home')?.textContent || ''), 'another start was not used');
  must(/380 km/.test(root.querySelector('.pn-dback')?.textContent || '') || root.querySelector('.pn-dback'), 'no way back');
  const rnd = root.querySelector('input[data-pn-round]'); rnd.click(); await wait(700);
  must(drv().round === false && !root.querySelector('.pn-dback'), 'one way still shows the way home');
  root.querySelector('[data-pn-viadel="0"]').click(); await wait(1200);
  must(!drv().via.length && !globalThis.__routeAsked.via, 'the stop was not removed');
  return 'a drive with places, a map, charging stops, a stop on the way, another start and one way'; })()`;

// Sharing: own plan, choose who sees it; out of Hverdagsro as text. Someone else editing: their face shows, and the
// line I am typing in stays as it is.
const SHARE_RUN = `(async () => { ${SETUP}
  ctx.go('plan:' + plan.id); await wait(600);
  root.querySelector('[data-act="pn-share"]').click(); await wait(400);
  let sh = root.querySelector('.pn-share'); must(sh, 'no share sheet');
  sh.querySelector('[data-who="own"]').click(); await wait(200);
  sh = root.querySelector('.pn-share'); sh.querySelector('[data-m="ida"]').click(); await wait(200);
  root.querySelector('.pn-share [data-save]').click(); await wait(900);
  const p = fresh(); must(p.owner === 'anna' && p.shared.join() === 'ida', 'shared: ' + JSON.stringify([p.owner, p.shared]));
  must(/Ida/.test(root.querySelector('.pn-meta').textContent), 'who sees: ' + root.querySelector('.pn-meta').textContent);
  // typing while someone else edits
  const line = root.querySelector('.pn-b-todo [data-kind="item"]'); line.focus();
  const r = document.createRange(); r.selectNodeContents(line); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  await type(' nu');
  const other = JSON.parse(JSON.stringify(fresh())); other.title = 'Sommer og fødselsdag 2';
  window.__planEvent({ t: 'plan', plan: other, by: 'mads', client: 'andre' });
  window.__planEvent({ t: 'presence', plan: plan.id, people: [{ member: 'mads', client: 'andre', line: null }] });
  await wait(500);
  must(root.activeElement === line && /Købe gave til Ida nu$/.test(line.textContent), 'my line changed: ' + root.activeElement?.outerHTML?.slice(0, 120));
  must(/2$/.test(root.querySelector('.pn-title').textContent), 'remote title not shown');
  must(root.querySelector('.pn-here .pn-pav'), 'no face for the other one');
  line.blur(); await wait(1200);
  must(fresh().blocks[0].items[0].text === 'Købe gave til Ida nu', 'my text: ' + fresh().blocks[0].items[0].text);
  return 'share, live and presence'; })()`;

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
  must(root.querySelector('.pn-lcard .pn-row'), 'no shopping in Lister');
  ctx.go('hjem'); await wait(700);
  const home = await until(() => root.querySelector('[data-home="plan"] .pn-hb')); must(home && /Om 5 dage/.test(home.textContent), 'no plan on Hjem');
  return 'Opgaver, Lister and Hjem'; })()`;

// A packing list: a list per person, ticking in one, adding to it.
const PACK_RUN = `(async () => { ${SETUP}
  const pk = PL.parseNote(ctx, 'Pakkeliste Strand\\n\\nFælles:\\n- [ ] Parasol\\n- [x] Håndklæder\\n\\nIda:\\n- [ ] Badetøj\\n- [ ] Spand');
  await ctx.save('planner', { plans: [...ctx.data.planner.plans, pk], products: {} });
  must(pk.blocks.length === 1 && pk.blocks[0].lists.length === 2 && pk.blocks[0].lists[1].member === 'ida', 'pack parse: ' + JSON.stringify(pk.blocks[0].lists));
  ctx.go('plan:' + pk.id); await wait(500);
  must(root.querySelectorAll('.pn-pt').length >= 2, 'no rings');
  [...root.querySelectorAll('.pn-pt')].find((b) => /Ida/.test(b.textContent)).click(); await wait(300);
  must(/Badetøj/.test(root.querySelector('.pn-b-pack').textContent), 'not Ida\\'s list');
  root.querySelector('.pn-b-pack [data-act="pn-newline"]').click(); await wait(400); await type('Solcreme'); await key('Enter'); await wait(800);
  const items = ctx.data.planner.plans.at(-1).blocks[0].items; const so = items.find((x) => x.text === 'Solcreme'); must(so && so.list === pk.blocks[0].lists[1].id, 'added: ' + JSON.stringify(items));
  return 'a packing list per person'; })()`;


// The note look (0.69.2): no boxes or status bars; the bar sits right over an iPhone keyboard (a smaller visual
// viewport); the insert sheet's tiles are a grid; an empty line that is left goes away.
const LOOK_RUN = `(async () => {
  const fake = new EventTarget(); Object.assign(fake, { height: innerHeight, width: innerWidth, offsetTop: 0, offsetLeft: 0, scale: 1 });
  Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
  ${SETUP}
  ctx.go('plan:' + plan.id); await wait(600);
  must(!root.querySelector('.pn-bars'), 'status bars on the note');
  const todo = root.querySelector('.pn-b-todo'); must(getComputedStyle(todo).backgroundColor === 'rgba(0, 0, 0, 0)', 'a box: ' + getComputedStyle(todo).backgroundColor);
  must(!root.querySelector('.pn-dayhead'), 'a day header card');
  root.querySelector('[data-act="pn-ghost"]').click(); await wait(400);
  fake.height = 480; fake.offsetTop = 120; fake.dispatchEvent(new Event('resize')); await wait(200);
  const kb = root.querySelector('.pn-kb').getBoundingClientRect();
  must(!root.querySelector('.pn-kb').hidden && Math.abs(kb.bottom - (120 + 480 - 8)) < 3, 'the bar is not over the keyboard: ' + JSON.stringify(kb));
  root.querySelector('.pn-kb [data-kb="insert"]').click(); await wait(500);
  const g = root.querySelector('.pn-ins .pn-tgrid'); must(g && getComputedStyle(g).position === 'static' && getComputedStyle(g).display === 'grid', 'insert tiles');
  root.querySelector('.sheet-bg').click(); await wait(300);
  const before = fresh().blocks.length;
  root.querySelector('[data-act="pn-ghost"]')?.click(); await wait(300);
  const empty = root.activeElement; must(empty?.dataset?.kind === 'text', 'no empty line in focus');
  empty.blur(); await wait(900);
  must(!fresh().blocks.some((b) => b.type === 'p' && !b.text), 'the empty line stayed: ' + JSON.stringify(fresh().blocks.map((b) => [b.type, b.text])));
  must(root.querySelectorAll('.pn-ghost').length === 1, 'two "Skriv noget"');
  ctx.go('plan:' + plan.id + '/' + plan.days[0].id); await wait(500);
  const chip = root.querySelector('.pn-navs [aria-current="true"]'); must(chip.dataset.act === 'pn-day', 'the day chip does not open the day');
  return 'one note, the bar over the keyboard'; })()`;

// Fortryd / Gendan (0.69.3): typing in a line is one step, a new table another; undo and redo them; the table's
// menu can be tapped (it does not vanish when the line loses focus).
const UNDO_RUN = `(async () => { ${SETUP}
  ctx.go('plan:' + plan.id); await wait(600);
  root.querySelector('[data-act="pn-ghost"]').click(); await wait(400);
  await type('Hej med dig'); await wait(500);
  // 0.73.0: in text the table is under Indsæt
  root.querySelector('.pn-kb [data-kb="insert"]').click(); await wait(500);
  root.querySelector('.pn-ins [data-k="table"]').click(); await wait(700);
  must(fresh().blocks.some((b) => b.type === 'table'), 'no table');
  const u = () => root.querySelector('[data-hist="undo"]'), r = () => root.querySelector('[data-hist="redo"]');
  must(!u().disabled && r().disabled, 'history buttons');
  u().click(); await wait(500);
  must(!fresh().blocks.some((b) => b.type === 'table'), 'undo kept the table');
  u().click(); await wait(500);
  must(!fresh().blocks.some((b) => b.type === 'p' && b.text === 'Hej med dig'), 'undo kept the text');
  r().click(); await wait(500); r().click(); await wait(500);
  must(fresh().blocks.some((b) => b.type === 'p' && b.text === 'Hej med dig') && fresh().blocks.some((b) => b.type === 'table'), 'redo: ' + JSON.stringify(fresh().blocks.map((b) => [b.type, b.text])));
  const mini = root.querySelector('.pn-b-table .pn-bh .pn-mini'); must(getComputedStyle(mini).visibility === 'visible', 'the table menu is hidden');
  mini.click(); await wait(400);
  must(root.querySelector('.sheet [data-a="del"]'), 'no delete in the table menu');
  return 'undo, redo and the table menu'; })()`;

// Lists (0.69.4): the Lists and picture buttons open their sheets; a checklist has its heading with ⋯; an empty
// checklist goes away when you leave it; the bottom tabs step aside while writing on a phone.
const LIST_RUN = `(async () => { ${SETUP}
  ctx.go('plan:' + plan.id); await wait(600);
  root.querySelector('[data-act="pn-ghost"]').click(); await wait(400);
  const tabs = root.querySelector('nav.tabs'); must(!tabs || getComputedStyle(tabs).display === 'none', 'tabs while writing');
  // 0.73.0: in text the lists, pictures and links are under Indsæt
  root.querySelector('.pn-kb [data-kb="insert"]').click(); await wait(400);
  const sh = root.querySelector('.pn-ins [data-k="list"]'); must(sh, 'no lists sheet');
  sh.click(); await wait(700);
  const lb = fresh().blocks.find((b) => b.type === 'list'); must(lb, 'no checklist');
  must(!root.querySelector('[data-block="' + lb.id + '"] .pn-bh'), 'a new list has a heading (0.73.1: none, as in Noter)');
  root.activeElement.blur(); await wait(1000);
  must(!fresh().blocks.some((b) => b.id === lb.id), 'the empty list stayed');
  must(!tabs || getComputedStyle(tabs).display !== 'none', 'tabs gone after writing');
  root.querySelector('[data-act="pn-ghost"]').click(); await wait(400);
  root.querySelector('.pn-kb [data-kb="insert"]').click(); await wait(400);
  must(root.querySelector('.pn-ins [data-k="image"]') && root.querySelector('.pn-ins [data-k="link"]'), 'no picture/link sheet');
  return 'lists, picture and link, empty lists go'; })()`;

// Swipe and hold on a line: left deletes (also started on a chip), all the way right ticks or takes it, the tap that
// ends a swipe is swallowed, a hold opens the line's sheet (Dupliker, Flyt til en anden dag).
const SWIPE_RUN = `(async () => { ${SETUP}
  ctx.go('plan:' + plan.id + '/' + plan.days[0].id); await wait(700);
  const rowOf = (t) => [...root.querySelectorAll('.pn-row')].find((r) => (r.querySelector('.pn-ed')?.textContent || '') === t);
  // a finger, as the Home Assistant app gives it: touch events (its pointer events are taken by the page)
  const TT = { pointerdown: 'touchstart', pointermove: 'touchmove', pointerup: 'touchend' };
  const ev = (el, type, x, y) => { const t = new Touch({ identifier: 7, target: el, clientX: x, clientY: y }); el.dispatchEvent(new TouchEvent(TT[type], { bubbles: true, composed: true, cancelable: true, touches: type === 'pointerup' ? [] : [t], targetTouches: type === 'pointerup' ? [] : [t], changedTouches: [t] })); };
  const swipe = async (el, dx) => { const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; ev(el, 'pointerdown', x, y); for (let k = 1; k <= 8; k++) { ev(el, 'pointermove', x + dx * k / 8, y); await wait(16); } ev(el, 'pointerup', x + dx, y); };
  const sw = rowOf('Saftevand'); must(sw, 'no bring line');
  const chip = sw.querySelector('.pn-whos'); await swipe(chip, -90); await wait(100);
  must(sw.classList.contains('pn-ol'), 'swipe left from the chip did not open Slet');
  chip.click(); await wait(300);
  must(!root.querySelector('.sheet-bg[open], .sheet-bg.open') && !root.querySelector('.pn-sh'), 'the tap after a swipe opened a sheet');
  sw.querySelector('.pn-swdel').click(); await wait(500);
  must(!find('bring', plan.days[0].id).items.some((i) => i.text === 'Saftevand'), 'Slet did not delete');
  const shop = rowOf('Pølser'); must(shop?.querySelector('.pn-swok'), 'no Færdig behind a shopping line');
  await swipe(shop, shop.offsetWidth * 0.75); await wait(500);
  must(find('shop', plan.days[0].id).items.find((i) => i.text === 'Pølser')?.done, 'a full swipe right did not tick');
  const kage = rowOf('Kage'); const me = ctx.me?.id;
  if (me && kage.querySelector('.pn-swok')) {
    const mine = (k) => find('bring', plan.days[0].id).items.find((i) => i.text === 'Kage').who.some((w) => w === me || PL.memberOf(ctx, w)?.id === me);
    const was = mine(); await swipe(kage, kage.offsetWidth * 0.75); await wait(500);
    must(mine() !== was, 'Jeg tager den / Ikke mig did not change who: ' + JSON.stringify(find('bring', plan.days[0].id).items.find((i) => i.text === 'Kage').who));
  }
  const n0 = find('bring', plan.days[0].id).items.length;
  const salat = rowOf('Salat'), r = salat.getBoundingClientRect();
  ev(salat, 'pointerdown', r.x + r.width / 2, r.y + r.height / 2); await wait(650); ev(salat, 'pointerup', r.x + r.width / 2, r.y + r.height / 2);
  const dup = await until(() => root.querySelector('.pn-sh [data-a="dup"]')); must(dup, 'a hold opened no sheet');
  must(root.querySelector('.pn-sh [data-a="day"]'), 'no Flyt til en anden dag');
  dup.click(); await wait(500);
  must(find('bring', plan.days[0].id).items.length === n0 + 1, 'Dupliker did not add a line');
  const s2 = rowOf('Salat'), r2 = s2.getBoundingClientRect();
  ev(s2, 'pointerdown', r2.x + r2.width / 2, r2.y + r2.height / 2); await wait(650); ev(s2, 'pointerup', r2.x + r2.width / 2, r2.y + r2.height / 2);
  (await until(() => root.querySelector('.pn-sh [data-a="day"]'))).click(); await wait(400);
  (await until(() => root.querySelector('.pn-sh [data-d="' + plan.days[1].id + '"]'))).click(); await wait(600);
  must(find('bring', plan.days[1].id).items.some((i) => i.text === 'Salat'), 'Flyt til en anden dag did not move it');
  ctx.go('plan:' + plan.id + '/' + plan.days[0].id); await wait(600);
  const order = () => find('time', plan.days[0].id).items.map((i) => i.text).join();
  const o0 = order(), first = [...root.querySelectorAll('.pn-b-time .pn-row')][0], h = first?.querySelector('.pn-dh');
  must(h, 'no handle on a time line'); { const hr = h.getBoundingClientRect(), x = hr.x + hr.width / 2, y = hr.y + hr.height / 2; ev(h, 'pointerdown', x, y); for (let k = 1; k <= 8; k++) { ev(h, 'pointermove', x, y + 120 * k / 8); await wait(16); } ev(h, 'pointerup', x, y + 120); await wait(600);
    must(order() !== o0, 'the handle did not move a line with a finger: ' + order()); }
  return 'swipe left from a chip, full swipe right ticks, hold: duplicate and move to a day'; })()`;

/* 0.73.0 (design round 10): the bar follows the line – bold on a chosen word, kept through Enter and Backspace, Aa's
   strip, a checklist line stepped in, a link, a table's own buttons. */
const BAR_RUN = `(async () => { ${SETUP}
  const R = await import('${FE}/hv-plan-rich.js');
  // 0.73.3: as in Safari, a range in a shadow tree given to addRange is ignored (the caret was lost on iPhone)
  const _ar = Selection.prototype.addRange;
  Selection.prototype.addRange = function (r) { if (r.startContainer.getRootNode() instanceof ShadowRoot) return; return _ar.call(this, r); };
  const setR = (r) => document.getSelection().setBaseAndExtent(r.startContainer, r.startOffset, r.endContainer, r.endOffset);
  ctx.go('plan:' + plan.id); await wait(600);
  root.querySelector('[data-act="pn-ghost"]').click(); await wait(500);
  await type('Første linje fed'); await wait(500);
  const bar = () => root.querySelector('.pn-kb');
  must(bar().dataset.ctx === 'text' && bar().querySelector('[data-kb="b"]') && bar().querySelector('[data-kb="to:list"]'), 'no text bar: ' + bar().dataset.ctx);
  let el = focused();
  const pick = (a, b) => { const r = document.createRange(); r.setStart(el.firstChild, a); r.setEnd(el.firstChild, b); setR(r); };
  pick(13, 16); await wait(300);
  must(bar().dataset.ctx === 'sel' && bar().querySelector('[data-kb="u"]') && bar().querySelector('[data-kb="m"]'), 'no bar for a chosen word: ' + bar().dataset.ctx);
  bar().querySelector('[data-kb="b"]').click(); await wait(800);
  must(focused() === el && JSON.stringify(R.selOf(el)) === '[13,16]', 'Fed lost the chosen words: ' + JSON.stringify(R.selOf(el)));
  const txt = () => fresh().blocks.find((x) => (x.text || '').startsWith('Første'));
  must(JSON.stringify(txt()?.fmt) === '[[13,16,"b"]]', 'bold not kept: ' + JSON.stringify(txt()));
  must(el.querySelector('b')?.textContent === 'fed', 'bold not drawn: ' + el.innerHTML);
  must(bar().querySelector('[data-kb="b"]').getAttribute('aria-pressed') === 'true', 'Fed not shown as on');
  // Enter before "fed": the new line is bold and has the caret at once (0.73.1: in the same key press, for iPhone);
  // Backspace joins them again with the bold in place
  setR(R.caretAt(el, 13)); await wait(100);
  await window.__press('Enter');
  // 0.73.2: the line keeps its element and the caret (the words before it went up as their own line)
  must(focused() === el && el.textContent === 'fed' && R.selOf(el)?.[0] === 0, 'the line did not keep the caret: ' + focused()?.outerHTML?.slice(0, 80));
  await wait(800);
  const two = fresh().blocks.filter((x) => x.type === 'p' && ['Første linje ', 'fed'].includes(x.text));
  must(two.length === 2 && JSON.stringify(two[1].fmt) === '[[0,3,"b"]]', 'split: ' + JSON.stringify(two));
  await key('Backspace'); await wait(800);
  must(JSON.stringify(txt()?.fmt) === '[[13,16,"b"]]' && txt().text === 'Første linje fed', 'join: ' + JSON.stringify(txt()));
  // 0.73.4: an empty line stepped in, met again later (no caret the page can read): one Backspace removes it
  setR(R.caretAt(focused(), focused().textContent.length)); await wait(100);
  await window.__press('Enter'); await wait(800);
  const empty = focused();
  must(empty && empty.textContent.replace(/\u200b/g, '') === '', 'no empty line after Enter');
  // 0.73.5: an empty line being written holds one invisible character (iPhone sends no Backspace in an empty line)
  must(empty.textContent === '\u200b' && R.selOf(empty)?.[0] === 0, 'no guard in the empty line: ' + JSON.stringify(empty.textContent));
  await type('x'); await wait(700);
  must(empty.textContent === 'x' && fresh().blocks.some((b) => b.id === empty.dataset.line && b.text === 'x'), 'the guard was not taken away: ' + JSON.stringify(empty.textContent));
  await key('Backspace'); await wait(700);
  must(empty.textContent === '\u200b', 'no guard after deleting the word: ' + JSON.stringify(empty.textContent));
  bar().querySelector('[data-kb="in"]').click(); await wait(800);
  must(fresh().blocks.some((x) => x.id === empty.dataset.line && x.lv === 1), 'the empty line was not stepped in');
  empty.blur(); document.getSelection().removeAllRanges(); await wait(200);
  empty.focus(); document.getSelection().removeAllRanges(); await wait(200);
  empty.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, composed: true, cancelable: true })); await wait(800);
  must(!fresh().blocks.some((x) => x.type === 'p' && !x.text), 'the empty line is still there: ' + JSON.stringify(fresh().blocks.map((x) => [x.type, x.text, x.lv])));
  must(txt()?.text === 'Første linje fed' && JSON.stringify(txt()?.fmt) === '[[13,16,"b"]]' && focused() === empty && empty.textContent === 'Første linje fed', 'after removing the empty line: ' + JSON.stringify(txt()));
  // Aa: the style over the bar (the keyboard stays), the line becomes a heading
  bar().querySelector('[data-kb="aa"]').click(); await wait(300);
  must(bar().querySelector('.pn-kbaa') && !document.querySelector('.sheet, [role=dialog][open]'), 'no style strip');
  bar().querySelector('[data-kb="st:h1"]').click(); await wait(600);
  must(txt()?.type === 'h1', 'not a heading: ' + txt()?.type);
  bar().querySelector('[data-kb="st:p"]')?.click(); await wait(500);
  // a checklist line, stepped in
  bar().querySelector('[data-kb="aa"]')?.getAttribute('aria-pressed') === 'true' && bar().querySelector('[data-kb="aa"]').click(); await wait(200);
  bar().querySelector('[data-kb="to:list"]').click(); await wait(700);
  must(bar().dataset.ctx === 'list' && bar().querySelector('[data-kb="in"]') && bar().querySelector('[data-kb="up"]'), 'no list bar: ' + bar().dataset.ctx);
  bar().querySelector('[data-kb="in"]').click(); await wait(600);
  const lb = () => fresh().blocks.find((x) => x.type === 'list' && x.items.some((i) => i.text.startsWith('Første')));
  const it = lb()?.items.find((i) => i.text.startsWith('Første'));
  must(it?.lv === 1 && JSON.stringify(it.fmt) === '[[13,16,"b"]]', 'list line: ' + JSON.stringify(it));
  must(root.querySelector('.pn-row.pn-lv1[data-item="' + it.id + '"]'), 'not drawn stepped in');
  must(focused()?.dataset?.line === it.id, 'the caret left the line when it was stepped in');
  // Backspace at the start steps it back out first (and the bar has Fortryd and Gendan)
  setR(R.caretAt(focused(), 0));
  focused().dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, composed: true, cancelable: true })); await wait(600);
  must(!lb()?.items.find((i) => i.id === it.id)?.lv && focused()?.dataset?.line === it.id, 'Backspace did not step out: ' + JSON.stringify(lb()?.items));
  must(bar().querySelector('[data-kb="undo"]:not([disabled])') && bar().querySelector('[data-kb="redo"]'), 'no Fortryd/Gendan in the bar');
  bar().querySelector('[data-kb="undo"]').click(); await wait(600);
  must(lb()?.items.find((i) => i.id === it.id)?.lv === 1, 'Fortryd in the bar did not undo');
  bar().querySelector('[data-kb="redo"]').click(); await wait(600);
  // 0.73.2: the three lists in the bar, the one you are in pressed; numbered and back; the pressed one makes text
  bar().querySelector('[data-kb="to:num"]').click(); await wait(600);
  must(lb() === undefined && fresh().blocks.some((x) => x.type === 'num' && x.items.some((i) => i.text.startsWith('Første'))), 'not numbered');
  must(bar().querySelector('[data-kb="to:num"]').getAttribute('aria-pressed') === 'true', 'Nummereret not shown as on');
  bar().querySelector('[data-kb="to:list"]').click(); await wait(600);
  must(lb(), 'not back to a checklist');
  // the row stays where it was scrolled to
  const row = () => bar().querySelector('.pn-kbs'); row().scrollLeft = 120; await wait(50);
  const sl = row().scrollLeft;
  bar().querySelector('[data-kb="b"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true, cancelable: true }));
  bar().querySelector('[data-kb="in"]').click(); await wait(600);
  must(!sl || row().scrollLeft === sl, 'the bar jumped back: ' + row().scrollLeft + ' / ' + sl);
  bar().querySelector('[data-kb="out"]').click(); await wait(600);
  // Enter in a list line keeps the element; Backspace on the empty line takes the line above back into it
  el = focused();
  setR(R.caretAt(el, el.textContent.length));
  await window.__press('Enter'); await wait(500);
  must(focused() === el && el.textContent.replace(/\u200b/g, '') === '', 'Enter in a list line moved the element');
  must(lb()?.items.length === 2, 'no new line in the list: ' + JSON.stringify(lb()?.items));
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, composed: true, cancelable: true })); await wait(600);
  must(lb()?.items.length === 1 && focused() === el && el.textContent.startsWith('Første'), 'Backspace did not take the line back: ' + JSON.stringify(lb()?.items));
  // a link on a word: the bar becomes a field
  el = focused();
  const r2 = document.createRange(); r2.setStart(el.firstChild, 0); r2.setEnd(el.firstChild, 6); setR(r2); await wait(300);
  bar().querySelector('[data-kb="a"]').click();
  const inp = root.querySelector('input[data-kb-link]');
  must(inp && root.activeElement === inp, 'the link field did not get the keyboard in the same tap');
  await wait(400);
  must(!bar().hidden, 'no link field');
  inp.value = 'example.com'; inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true })); await wait(900);
  const it2 = lb()?.items.find((i) => i.text.startsWith('Første'));
  must(it2?.fmt?.some((f) => f[2] === 'a' && f[3] === 'https://example.com' && f[0] === 0 && f[1] === 6), 'link: ' + JSON.stringify(it2?.fmt));
  must(focused() === el && JSON.stringify(R.selOf(el)) === '[0,6]', 'the words were not chosen again after the link: ' + JSON.stringify(R.selOf(el)));
  // 0.73.3: the same with a tap on ✓, after the line lost its selection (as on iPhone)
  { const n = el.textContent.length, x = R.caretAt(el, n - 3), y = R.caretAt(el, n); document.getSelection().setBaseAndExtent(x.startContainer, x.startOffset, y.startContainer, y.startOffset); } await wait(300);
  bar().querySelector('[data-kb="a"]').click(); await wait(300);
  document.getSelection().removeAllRanges();
  root.querySelector('input[data-kb-link]').value = 'www.example.org';
  bar().querySelector('[data-kb="link-ok"]').click(); await wait(900);
  const it3 = lb()?.items.find((i) => i.text.startsWith('Første'));
  must(it3?.fmt?.some((f) => f[2] === 'a' && f[3] === 'https://www.example.org' && f[1] === it3.text.length), 'link with ✓: ' + JSON.stringify(it3?.fmt));
  // a table has its own buttons
  root.querySelector('.pn-kb [data-kb="ok"]').click(); await wait(300);
  root.querySelector('[data-act="pn-ghost"]').click(); await wait(400);
  await type('/tabel'); await wait(300); await key('Enter'); await wait(800);
  must(bar().dataset.ctx === 'table', 'no table bar: ' + bar().dataset.ctx);
  bar().querySelector('[data-kb="col"]').click(); await wait(600);
  const tb = fresh().blocks.filter((x) => x.type === 'table').slice(-1)[0];
  must(tb?.table.rows[0].length === 3, 'column: ' + JSON.stringify(tb?.table));
  return 'bold, Enter, Backspace, Aa, stepped in, link, table'; })()`;

export const runs = [
  ["--view", "hjem", "--eval", NOTE_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", PLAN_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", WRITE_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--dark", "--eval", TIME_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", SHOP_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", TASKS_RUN],
  ["--view", "hjem", "--width", "1280", "--eval", BUDGET_RUN],
  ["--view", "hjem", "--width", "1280", "--eval", DRIVE_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", SHARE_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", QUICK_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", OTHER_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--lang", "en", "--eval", PACK_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--dark", "--eval", LOOK_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", UNDO_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", LIST_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", SWIPE_RUN],
  ["--view", "hjem", "--narrow", "--width", "390", "--dark", "--eval", BAR_RUN],
];
