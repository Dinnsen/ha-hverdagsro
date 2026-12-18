/* 0.65.0 smoke runs: the task model (Opgave once, Pligt in turns), Opret, the + field writing a task, Opgaver's tabs. */
const FE = "/custom_components/hverdagsro/frontend";
const HEAD = `const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !(window.__panel && window.__panel.ctx && window.__panel.ctx.data); i++) await wait(100); const root = window.__panel.shadowRoot; const ctx = window.__panel.ctx; const until = async (f, n = 30) => { for (let i = 0; i < n; i++) { const v = f(); if (v) return v; await wait(100); } return null; };`;

// The sentence reader and the turns.
const PARSE = `(async () => { ${HEAD}
  const O = await import('${FE}/hv-opret.js'); const C = await import('${FE}/hv-core.js');
  const mads = ctx.members().find((m) => m.role === 'parent' && m.id !== ctx.me?.id) || ctx.parents()[0]; const first = mads.name.split(' ')[0];
  let p = O.parseCreate(ctx, first + ': ring til tandlæge fredag'); if (p.kind !== 'opgave' || p.who[0] !== mads.id || !p.date || p.title !== 'Ring til tandlæge' || !p.lead) throw new Error('opgave: ' + JSON.stringify(p));
  const fri = new Date(p.date + 'T12:00:00'); if (fri.getDay() !== 5) throw new Error('not a friday: ' + p.date);
  p = O.parseCreate(ctx, 'Ida skal tømme opvaskeren hver dag'); if (p.kind !== 'pligt' || p.days.length !== 7 || p.title !== 'Tømme opvaskeren') throw new Error('pligt: ' + JSON.stringify(p));
  p = O.parseCreate(ctx, 'Oskar tandlæge tirsdag 14.30'); if (p.kind !== 'aftale' || p.time !== '14:30' || p.title !== 'Tandlæge') throw new Error('aftale: ' + JSON.stringify(p));
  p = O.parseCreate(ctx, 'hver mandag og torsdag tag skrald ud'); if (JSON.stringify(p.days) !== '[0,3]') throw new Error('days: ' + JSON.stringify(p));
  const x = { member: 'a', turns: ['a', 'b'], days: [0, 1, 2, 3, 4, 5, 6] }; const d0 = new Date(2026, 11, 14), d1 = new Date(2026, 11, 15);
  if (C.whoseTurn(x, d0) === C.whoseTurn(x, d1)) throw new Error('the turn does not move');
  const o = { once: true, made: '2026-12-10', done_on: '2026-12-12' }; if (!C.missionOnDay(o, new Date(2026, 11, 11)) || !C.missionOnDay(o, new Date(2026, 11, 12)) || C.missionOnDay(o, new Date(2026, 11, 13)) || C.missionOnDay(o, new Date(2026, 11, 9))) throw new Error('once days');
  return 'sentences and turns'; })()`;

// The + field writes an Opgave; the kind chip turns it into a Pligt.
const FIELD = `(async () => { ${HEAD}
  const calls = window.__panel.hass.__calls;
  const mads = ctx.parents().find((m) => m.id !== ctx.me?.id) || ctx.parents()[0]; const first = mads.name.split(' ')[0];
  root.querySelector('.fab-btn').click(); const i = await until(() => root.querySelector('#qs-q')); if (!i) throw new Error('no + field');
  i.value = first + ': ring til tandlæge fredag'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(400);
  const rows = [...root.querySelectorAll('.qs-r')]; if (!rows.length || !/Ny opgave/.test(rows[0].textContent)) throw new Error('not first: ' + rows.map((r) => r.textContent.trim()).join(' | '));
  if (!rows[0].querySelector('kbd')) throw new Error('Enter is not the new task');
  const chips = rows[0].querySelectorAll('.qs-chips button'); if (chips.length !== 3) throw new Error('chips: ' + chips.length);
  const n0 = (ctx.data.missions || []).length;
  root.querySelector('#qs-bar').requestSubmit(); await until(() => (ctx.data.missions || []).length > n0);
  const t = (ctx.data.missions || []).find((m) => m.title === 'Ring til tandlæge'); if (!t || !t.once || t.member !== mads.id || !t.date || !t.made) throw new Error('not saved as an Opgave: ' + JSON.stringify(t));
  // the kind chip: Opgave → Pligt
  await wait(300); if (!root.querySelector('#qs-q') || !root.querySelector('.qs.open, .qs[open], .qs')?.getBoundingClientRect().height) root.querySelector('.fab-btn')?.click();
  const i2 = await until(() => root.querySelector('#qs-q')); if (!i2) throw new Error('no + field the second time'); i2.value = 'Ida: vand blomster lørdag'; i2.dispatchEvent(new Event('input', { bubbles: true })); await wait(400);
  let r0 = await until(() => root.querySelector('.qs-r')); if (!r0) throw new Error('no rows for the chore'); r0.querySelector('.qs-chips button').click(); await wait(300); r0 = root.querySelector('.qs-r'); if (!/Ny pligt/.test(r0.textContent)) throw new Error('the chip did not make it a chore: ' + r0.textContent);
  const n1 = (ctx.data.missions || []).length; root.querySelector('#qs-bar').requestSubmit(); await until(() => (ctx.data.missions || []).length > n1);
  const d = (ctx.data.missions || []).find((m) => m.title === 'Vand blomster'); if (!d || d.once || JSON.stringify(d.days) !== '[5]') throw new Error('not a Pligt on saturdays: ' + JSON.stringify(d));
  return 'the + field made an Opgave and a Pligt'; })()`;

// Opret: a Pligt in turns, then Opgaver's tabs, the inline field and changing a Pligt.
const SHEET = `(async () => { ${HEAD}
  const q = (s) => document.querySelector(s) || root.querySelector(s);
  root.querySelector('[data-act="home-quick"]').click(); await until(() => q('.op-kind'));
  for (const b of document.querySelectorAll('.op-kind, .op-chip, .op-go')) if (b.getBoundingClientRect().height < 43.5) throw new Error('a small target: ' + b.textContent.trim());
  q('.op-kind[data-k="pligt"]').click(); await wait(100);
  const t = q('#op-t'); t.value = 'Dæk bord';
  q('[data-rot]').click(); await wait(50); const kids = ctx.members().filter((m) => m.role === 'child');
  q('.op-chip[data-who="' + kids[1].id + '"]').click(); await wait(50);
  if (!/→/.test(q('.op-note')?.textContent || '')) throw new Error('no turn order shown');
  q('[data-often="days"]').click(); await wait(50); q('[data-job="1"]').click(); await wait(50);
  const n0 = (ctx.data.missions || []).length; q('.op-go').click(); await until(() => (ctx.data.missions || []).length > n0);
  const d = (ctx.data.missions || []).find((m) => m.title === 'Dæk bord'); if (!d || JSON.stringify(d.turns) !== JSON.stringify([kids[0].id, kids[1].id]) || JSON.stringify(d.days) !== '[0,1,2,3,4]' || !(d.points > 0)) throw new Error('the chore: ' + JSON.stringify(d));
  ctx.go('opgaver'); await wait(400);
  root.querySelector('[data-act="home-ttab"][data-tab="duties"]').click(); await wait(300);
  const row = root.querySelector('.ot-duty[data-id="' + d.id + '"]'); if (!row || !/På skift/.test(row.textContent)) throw new Error('the chore is not in Pligter: ' + (row && row.textContent));
  row.click(); await until(() => q('[data-del]')); q('#op-t').value = 'Dæk bord til aften'; q('.op-go').click(); await wait(500);
  if (!(ctx.data.missions || []).some((m) => m.id === d.id && m.title === 'Dæk bord til aften')) throw new Error('the change was not saved');
  root.querySelector('[data-act="home-ttab"][data-tab="today"]').click(); await wait(300);
  const add = root.querySelector('input[data-op-add]'); if (!add) throw new Error('no inline field');
  add.value = 'Køb mælk i morgen'; const n1 = (ctx.data.missions || []).length; add.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
  await until(() => (ctx.data.missions || []).length > n1); const m = (ctx.data.missions || []).find((x) => x.title === 'Køb mælk'); if (!m || !m.once || !m.date) throw new Error('inline: ' + JSON.stringify(m));
  return 'Opret made a chore in turns; Opgaver showed, changed it and took an inline task'; })()`;

// A child's page: rings, chores and jobs apart, an Opgave from the page's own field.
const PERSON = `(async () => { ${HEAD}
  const kid = ctx.members().find((m) => m.role === 'child'); ctx.go('person:' + kid.id); await wait(500);
  if (!root.querySelector('.pp-hero')) throw new Error('no person top');
  const add = root.querySelector('input[data-op-add][data-member="' + kid.id + '"]'); if (!add) throw new Error('no field on the page');
  add.value = 'Rydde skrivebordet'; const n = (ctx.data.missions || []).length; add.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
  await until(() => (ctx.data.missions || []).length > n); const m = (ctx.data.missions || []).find((x) => x.title === 'Rydde skrivebordet'); if (!m || m.member !== kid.id || !m.once) throw new Error('page field: ' + JSON.stringify(m));
  await wait(400); if (![...root.querySelectorAll('.task .t-ttl')].some((e) => e.textContent === 'Rydde skrivebordet')) throw new Error('the new task is not on the page');
  for (const b of root.querySelectorAll('.pp-hero button, .pp-jobs .btn')) if (b.getBoundingClientRect().height < 43.5 && !b.classList.contains('sm')) throw new Error('a small target: ' + b.textContent.trim());
  return 'the child page took a task'; })()`;

export const runs = [
  ["--view", "opgaver", "--narrow", "--width", "390", "--eval", PERSON],
  ["--view", "person:mads", "--narrow", "--width", "390", "--dark"],
  ["--view", "person:ida", "--width", "1280", "--lang", "en"],
  ["--view", "opgaver", "--narrow", "--width", "390", "--eval", PARSE],
  ["--view", "opgaver", "--narrow", "--width", "390", "--eval", FIELD],
  ["--view", "opgaver", "--narrow", "--width", "390", "--eval", SHEET],
  ["--view", "opgaver", "--narrow", "--width", "390", "--dark", "--lang", "en", "--click", '[data-act="home-ttab"][data-tab="duties"]'],
  ["--view", "opgaver", "--click", '[data-act="home-quick"]'],
];
