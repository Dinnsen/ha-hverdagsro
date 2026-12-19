/* Smoke runs for the 3D house (0.38.0): a small made-up house (m3-fixture.js) imported through all five steps, the
   room page in 3D (Vend, Møbler: see-through and hidden, the layers through the 3D view), the SVG doll's house when
   3D is not possible (it draws what the import put in Husbyggeren), a new file (only the changes), Husbyggeren with 3D
   (add, move, Gem lights it again) and the settings card. Run alone: node tests/frontend/smoke.mjs --only m3 */
const H = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !(window.__panel && window.__panel.ctx && window.__panel.ctx.data && window.__panel.shadowRoot.querySelector('.view')); i++) await wait(100); const P = window.__panel; const root = P.shadowRoot; const $ = (s) => root.querySelector(s); const $$ = (s) => [...root.querySelectorAll(s)]; const must = (c, m) => { if (!c) throw new Error(m); }; const until = async (fn, ms = 6000) => { for (let i = 0; i < ms / 50; i++) { const v = fn(); if (v) return v; await wait(50); } return fn(); };";
const G = `
  globalThis.__hvM3Quality = 0.04;
  const box = (el) => el.getBoundingClientRect();
  const click = async (s) => { const el = typeof s === 'string' ? $(s) : s; must(el, 'missing ' + s); must(!el.disabled, 'disabled: ' + s); el.click(); await wait(250); };
  const words = () => must(!/undefined|NaN|\\{[a-z]+\\}/.test(($('.m3i') || $('.m3e') || $('.view')).textContent), 'broken words');
  const small = () => { for (const el of $$('.m3i button, .m3i select, .m3e button')) { const r = box(el); if (r.width && r.height) must(r.height >= 43.5, 'a small target: ' + (el.className || el.textContent)); } };
  const wide = () => { must(document.documentElement.scrollWidth <= innerWidth, 'the page is too wide'); };
  const fixture = async () => (await import('/tests/frontend/m3-fixture.js')).boxHouseGlb();
  const give = async (buf) => { const inp = $('.m3i-file'); must(inp, 'no file input'); const dt = new DataTransfer(); dt.items.add(new File([buf], 'hus.glb', { type: 'model/gltf-binary' })); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true })); };
  const openImport = async () => { P.ctx.go('hus:3d'); await wait(1200); const b = await until(() => $('[data-act="m3-import"]')); must(b, 'no 3D-hus card'); b.click(); await until(() => $('.m3i')); };
  const doImport = async () => {
    await openImport(); words(); small(); wide();
    await give(await fixture());
    must(await until(() => $('.m3i-f [data-a="next"]:not([disabled])'), 30000), 'the file was not read: ' + ($('.m3i-why') || $('.m3i-b')).textContent);
    must(/2 rum/.test($('.m3i-facts').textContent), 'not two rooms: ' + $('.m3i-facts').textContent);
    for (const step of [2, 3, 4, 5]) { await click('.m3i-f [data-a="next"]'); await wait(step >= 4 ? 1500 : 200); must($('.m3i-b.s' + step), 'not step ' + step); words(); small(); wide(); }
    must(/Klar til at tage i brug/.test($('.m3i-sum').textContent), 'no summary');
    await click('.m3i-f [data-a="finish"]');
    must(await until(() => !$('.m3i'), 90000), 'the import did not finish: ' + ($('.m3i-f p') || {}).textContent);
    const m = await until(() => { const x = P.ctx.data.model3d; return x && Object.keys(x.rooms || {}).length === 2 && x; }, 4000); must(m, 'not two rooms in 3D: ' + JSON.stringify(Object.keys(P.ctx.data.model3d?.rooms || {})));
    must(P.ctx.data.house.items.filter((i) => i.m3).length >= 3, 'no furniture and lamps in Husbyggeren');
    return m;
  };
`;
const ev = (body) => `(async () => { ${H} ${G} ${body} })()`;

/* All five steps with a made-up house, then its room in 3D: Vend, Møbler, a layer through the 3D view */
const IMPORT = ev(`
  const m = await doImport();
  const id = Object.keys(m.rooms)[0];
  P.ctx.go('rum:' + id); await wait(2500);
  // a browser without WebGL draws the doll's house instead (checked in the next runs)
  const gl = (() => { try { return !!document.createElement('canvas').getContext('webgl'); } catch (e) { return false; } })();
  if (!gl) { must($('.r5-room svg.iso'), 'no doll house without WebGL'); return 'imported; no WebGL here: the doll house'; }
  const cv = await until(() => $('canvas.m3-cv'));
  must(cv, 'the room is not drawn in 3D');
  await wait(1200); must(cv.width > 300, 'the 3D room was not drawn');
  must($('.m3-turn') && box($('.m3-turn')).height >= 43.5, 'no Vend');
  /* 0.62.2: Vend on the room page turns for now: the room opens at its fixed angle again */
  const M3 = await import('/custom_components/hverdagsro/frontend/hv-m3.js');
  const y0 = +(P.ctx.data.model3d.rooms[id].yaw || 0); await click('.m3-turn'); await wait(800);
  must(M3.yawOf(P.ctx, id) === (Math.round(y0) + 1) % 4, 'Vend did not turn'); must(P.ctx.data.model3d.rooms[id].yaw === y0 || (!P.ctx.data.model3d.rooms[id].yaw && !y0), 'Vend on the room page changed the fixed angle');
  M3.resetTurns(); must(M3.yawOf(P.ctx, id) === y0, 'the room does not open at its fixed angle'); P.ctx.render(true); await wait(600);
  // the pencil: the room's editor (0.44)
  await click('.r5-tune'); const ed = await until(() => $('.m3e')); must(ed, 'the pencil did not open the editor');
  must(await until(() => $('canvas.m3e-cv') && $('.m3e-svg')), 'no plan and 3D in the editor');
  await wait(900);
  // every thing on the plan can be hit with a finger
  const hits = $$('.m3e-hit'); must(hits.length, 'no things on the plan');
  must(hits.every((c) => { const b = c.getBoundingClientRect(); return b.width >= 43 || b.width === 0; }), 'a thing on the plan is smaller than 44 px to hit');
  // a tap in the room chooses a thing there
  const cvr = box($('canvas.m3e-cv')); let picked = false;
  const grid = []; for (let gy = 0.2; gy < 0.9; gy += 0.06) for (let gx = 0.12; gx < 0.9; gx += 0.06) grid.push([gx, gy]);
  for (const [fx, fy] of grid) {
    const x = cvr.left + cvr.width * fx, y = cvr.top + cvr.height * fy, o = { bubbles: true, composed: true, clientX: x, clientY: y, pointerId: 9 };
    $('canvas.m3e-cv').dispatchEvent(new PointerEvent('pointerdown', o)); dispatchEvent(new PointerEvent('pointerup', o)); await wait(60);
    if ($('.m3e-sel.piece, .m3e-sel .m3e-tools, .m3e-links.pick')) { picked = true; break; }
  }
  must(picked, 'a tap in the room chose nothing (canvas ' + $('canvas.m3e-cv').width + ')');
  if ($('[data-a="unsel"]')) await click('[data-a="unsel"]'); else if ($('[data-a="pick"][data-v="-1"]')) await click('[data-a="pick"][data-v="-1"]');
  // Ting i rummet: a thing off with its switch
  const h0 = JSON.stringify(P.ctx.data.house.items);
  await click('[data-a="list"]'); must(await until(() => $$('.m3e-row').length), 'no things in the list');
  const sw = $('.m3e-row .m3e-sw'); must(sw, 'no switch'); const swI = +sw.dataset.v; await click(sw); await wait(300);
  must($$('.m3e-row.off').length >= 1, 'the switch did nothing');
  // nothing chosen again (the cross, or Annullér where several stand), then Væg mod dig under Rummet
  if ($('[data-a="unsel"]')) await click('[data-a="unsel"]'); else if ($('[data-a="pick"][data-v="-1"]')) await click('[data-a="pick"][data-v="-1"]');
  await click('[data-a="rum"]'); await wait(300);
  must($('[data-a="near"][data-v="0:1"]') && $('[data-a="near"][data-v="1:2"]'), 'no Væg mod dig / Vinduer og døre');
  await click('[data-a="near"][data-v="0:1"]'); await wait(300);
  /* the fixed angle is set here: Vend in Husbyggeren, then Gem (0.62.2) */
  await click('.m3e-turn[data-a="vend"]'); await wait(200);
  await click('.m3e-btn[data-a="save"]');
  must(await until(() => !$('.m3e'), 30000), 'Gem did not finish');
  must(P.ctx.data.model3d.rooms[id].yaw === (Math.round(y0) + 1) % 4, 'Husbyggeren did not keep the angle: ' + P.ctx.data.model3d.rooms[id].yaw);
  must(await until(() => Object.entries(P.ctx.data.model3d.things || {}).some(([k, v]) => k.startsWith(id + ':') && v.show === 2), 2500), 'the switch is not kept');
  must(P.ctx.data.model3d.opts?.[id]?.near === 1, 'Væg mod dig is not kept');
  // one house: Husbyggeren's drawing follows the room in 3D
  must(await until(() => JSON.stringify(P.ctx.data.house.items) !== h0, 3000), 'the drawing did not follow the room');
  void swI;
  const lyd = $('.r5-ly[data-k="lyd"]') || $('.r5-ly:not(.on)'); if (lyd) { lyd.click(); await wait(1800); must($('canvas.m3-cv') && $('canvas.m3-cv').width > 300, 'the 3D room went with the layer'); }
  words(); wide();
  return 'imported ' + Object.keys(m.rooms).length + ' rooms; 3D, Vend, the editor, layer';
`);

/* Byg rummene igen (0.47): rooms made by an older builder are made again from the kept file, each saved with its version */
const REBUILD = ev(`
  const m = await doImport();
  const { BUILD_V } = await import('/custom_components/hverdagsro/frontend/hv-m3.js');
  must(Object.values(m.rooms).every((r) => r.bv === BUILD_V), 'the import does not keep the builder version');
  const old = JSON.parse(JSON.stringify(m));
  for (const r of Object.values(old.rooms)) delete r.bv;
  await P.ctx.save('model3d', old);
  P.ctx.go('hus:3d'); await wait(1200);
  const b = await until(() => $('[data-act="m3-rebuild"]')); must(b, 'no Byg rummene igen'); must($('.m3-redo'), 'no note why');
  const r = box(b); must(r.height >= 43.5, 'a small target: Byg rummene igen');
  b.click();
  const done = await until(() => { const x = P.ctx.data.model3d; return Object.values(x.rooms).every((q) => q.bv === BUILD_V) && x; }, 90000);
  must(done, 'the rooms were not built again');
  for (const [id, q] of Object.entries(done.rooms)) must(q.rev !== old.rooms[id].rev && q.yaw === old.rooms[id].yaw, 'room ' + id + ' not replaced, or turned');
  must(await until(() => !$('[data-act="m3-rebuild"]'), 4000), 'the button stays');
  words();
  return 'rooms of an older builder built again: ' + Object.keys(done.rooms).length;
`);

/* The editor settles things (0.49): a TV on the nearest wall with Venstre/Midt/Højre, the arrows, a worktop that fills
   the gap along its wall, and Snap that can be turned off */
const SNAP = ev(`
  const m = await doImport();
  const id = Object.keys(m.rooms)[0];
  P.ctx.go('husbygger'); await wait(300);
  const { openEdit } = await import('/custom_components/hverdagsro/frontend/hv-m3-edit.js');
  await openEdit(P.ctx, id);
  must(await until(() => $('.m3e')), 'no editor');
  must($('.m3e-snapb') && $('.m3e-snapb').getAttribute('aria-pressed') === 'true', 'no Snap (on)');
  const add = async (word) => {
    if ($('[data-a="unsel"]')) await click('[data-a="unsel"]');
    await click('.m3e-btn[data-a="lib"]'); must(await until(() => $('.m3e-pane.lib')), 'no library');
    const q = $('.m3e-search input'); q.value = word; q.dispatchEvent(new Event('input', { bubbles: true })); await wait(300);
    const card = $('.m3e-card'); must(card, 'the library has no ' + word); await click(card);
    await click('.m3e-btn[data-a="put"]'); await wait(500);
    await click('[data-a="plan"]'); await wait(400);
    must($('.m3e-it.sel'), word + ' is not chosen');
  };
  await add('tv på væg');
  must(await until(() => $('.m3e-place [data-a="wpos"]')), 'no Venstre/Midt/Højre for a TV on the wall');
  await click('.m3e-measb'); await wait(300);
  must(await until(() => $('.m3e-snapt') && !$('.m3e-snapt').hidden && /cm/.test($('.m3e-snapt').textContent)), 'Mål shows no distances');
  await click('[data-a="wpos"][data-v="r"]'); await wait(300);
  must($('[data-a="wpos"][data-v="r"]').getAttribute('aria-pressed') === 'true', 'Højre is not chosen');
  const w0 = $('.m3e-place .m3e-step b').textContent;
  await click('.m3e-place [data-a="wall"][data-v="1"]'); await wait(300);
  must($('.m3e-place .m3e-step b').textContent !== w0, 'Næste væg did not move it');
  must($$('.m3e-pad button').length === 4 && $$('.m3e-pad button').every((b) => box(b).height >= 43.5), 'no arrows (44 px)');
  await click('[data-a="nudge"][data-v="l"]'); await wait(200);
  await add('bordplade');
  const fill = await until(() => $('[data-a="fill"]')); must(fill, 'no Fyld ud for a worktop against a wall: ' + $('.m3e-f').textContent.slice(0, 200) + ' / ' + JSON.stringify((P.ctx.data.model3d.extra[id]||[])));
  await click(fill); await wait(400);
  await add('airfryer');
  must(await until(() => $('.m3e-on [data-a="on"][data-v="På møbel"]')), 'no Sidder på for an air fryer');
  await click('.m3e-on [data-a="on"][data-v="Gulv"]'); await wait(300);
  must($('.m3e-on [data-a="on"][data-v="Gulv"]').getAttribute('aria-pressed') === 'true', 'Gulv is not chosen');
  await click('.m3e-snapb'); must($('.m3e-snapb').getAttribute('aria-pressed') === 'false', 'Snap does not turn off');
  small(); words();
  await click('.m3e-btn[data-a="save"]');
  must(await until(() => !$('.m3e'), 30000), 'Gem did not finish');
  const ex = P.ctx.data.model3d.extra[id] || [];
  const tv = ex.find((x) => x.fk === 'tvw'), top = ex.find((x) => x.fk === 'wtop');
  must(tv && top, 'the TV or the worktop is not kept');
  must(top.w > 1.0, 'the worktop did not fill the wall: ' + top.w);
  const f = [-Math.sin(tv.turn), Math.cos(tv.turn)];
  return 'tv on a wall (front ' + f.map((v) => v.toFixed(2)) + '), worktop ' + top.w + ' m';
`);

/* Sikkerhed with the whole house in 3D (0.51): 2D | 3D, the rooms drawn, the sensors as markers, Vend */
const SEC3D = ev(`
  const m = await doImport();
  P.ctx.go('sikkerhed'); await wait(1500);
  const b3 = await until(() => $('[data-act="sec-view"][data-id="3d"]')); must(b3, 'no 2D | 3D in Sikkerhed');
  b3.click();
  const cv = await until(() => $('canvas.m3h-cv'), 4000); must(cv, 'no house in 3D');
  must(await until(() => !$('.m3h-wait') && cv.width > 300, 20000), 'the house was not drawn: ' + ($('.m3h-wait') || {}).textContent);
  await wait(800);
  const n = $$('.m3h-m').length;
  must($$('.m3h-m').every((b) => box(b).height >= 43.5), 'a marker is smaller than 44 px');
  // 0.57: a double click (a double tap) zooms in on the spot and out again; two fingers pinch
  const pos = () => $$('.m3h-m').map((b) => b.style.left + ',' + b.style.top).join(';');
  const r = cv.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, p0 = pos();
  cv.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: cx, clientY: cy })); await wait(900);
  must(n === 0 || pos() !== p0, 'a double click did not zoom in');
  must(cv.style.touchAction === 'none', 'zoomed in, the page still scrolls under the house');
  cv.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: cx, clientY: cy })); await wait(900);
  must(pos() === p0 && cv.style.touchAction === '', 'a second double click did not show the whole house');
  // 0.70.0: two fingers (touch events) pinch, move and twist at once
  const T = (id, x, y) => new Touch({ identifier: id, target: cv, clientX: x, clientY: y });
  const te = (type, list, changed) => cv.dispatchEvent(new TouchEvent(type, { bubbles: true, composed: true, cancelable: true, touches: list, targetTouches: list, changedTouches: changed }));
  const yaw0 = P.ctx.root.querySelector('canvas.m3h-cv') && +(localStorage.getItem('hv-m3-house-yaw') || 0);
  te('touchstart', [T(1, cx - 20, cy)], [T(1, cx - 20, cy)]); te('touchstart', [T(1, cx - 20, cy), T(2, cx + 20, cy)], [T(2, cx + 20, cy)]);
  for (let i = 1; i <= 6; i++) { const a = i * 0.08, d = 20 + i * 15; const t1 = T(1, cx - d * Math.cos(a), cy - d * Math.sin(a)), t2 = T(2, cx + d * Math.cos(a), cy + d * Math.sin(a)); te('touchmove', [t1, t2], [t1, t2]); await wait(20); }
  te('touchend', [T(1, cx - 100, cy)], [T(2, cx + 100, cy)]); te('touchend', [], [T(1, cx - 100, cy)]); await wait(500);
  must(n === 0 || pos() !== p0, 'two fingers did not zoom in');
  must(cv.style.touchAction === 'none', 'pinched in, the page still scrolls');
  must(Math.abs(+(localStorage.getItem('hv-m3-house-yaw') || 0) - yaw0) > 0.2, 'twisting two fingers did not turn the house');
  cv.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: cx, clientY: cy })); await wait(900);
  // a marker opens Hverdagsro's own sheet, not Home Assistant's
  if (n) { let more = null; P.addEventListener('hass-more-info', (e) => (more = e.detail.entityId), { once: true }); $$('.m3h-m')[0]?.click(); await wait(500);
    must(!more && $('.sxs'), 'a marker opened Home Assistant (' + more + ') or no sheet: ' + ($('.toast, .hv-toast')?.textContent || '') + ' ' + $$('.m3h-m')[0]?.outerHTML.slice(0, 160)); $('.sheet-bg')?.click(); await wait(400); }
  await click('[data-act="m3h-vend"]'); await wait(800);
  must($('canvas.m3h-cv') && $('canvas.m3h-cv').width > 300, 'Vend lost the drawing');
  words(); wide();
  $('[data-act="sec-view"][data-id="2d"]').click(); await wait(800);
  must($('.sx-zoomwrap .sec-plan'), 'no way back to the plan');
  localStorage.removeItem('hv-sec-view');
  return 'the house in 3D with ' + n + ' markers';
`);

/* Sikkerhed's plan from the 3D house (0.52): the 3D rooms' outlines, walls and openings on the 2D plan */
const SEC2D = ev(`
  await doImport();
  localStorage.removeItem('hv-sec-view');
  P.ctx.go('sikkerhed'); await wait(1500);
  must(await until(() => $('.sx-zoomwrap .sec-plan')), 'no plan in Sikkerhed');
  must(await until(() => $$('.sec-plan .hx-wall3 path').length === 2, 10000), 'the 3D rooms have no walls on the plan: ' + $$('.sec-plan .hx-wall3 path').length);
  const gaps = $$('.sec-plan .hx-op3').length; must(gaps >= 1, 'no doors or windows from the 3D house');
  must($$('.sec-plan .sec-room[data-go]').length >= 2, 'the rooms cannot be opened from the plan');
  words(); wide();
  return 'the plan from the 3D house: 2 rooms, ' + gaps + ' openings';
`);

/* A drawn house becomes 3D (0.53): Byg 3D fra tegningen makes a file of Husbyggeren's drawing and imports it */
const DRAWN = ev(`
  P.ctx.go('hus:3d'); await wait(1200);
  const b = await until(() => $('[data-act="m3-drawn"]')); must(b, 'no Byg 3D fra tegningen');
  b.click();
  must(await until(() => $('.m3i-f [data-a="next"]:not([disabled])'), 30000), 'the drawing was not read: ' + (($('.m3i-why') || $('.m3i-b') || {}).textContent || ''));
  const rooms = parseInt((($('.m3i-facts') || {}).textContent || '').trim(), 10);
  must(rooms >= 3, 'too few rooms: ' + ($('.m3i-facts') || {}).textContent);
  for (const step of [2, 3, 4, 5]) { await click('.m3i-f [data-a="next"]'); await wait(step >= 4 ? 1500 : 200); must($('.m3i-b.s' + step), 'not step ' + step); words(); wide(); }
  await click('.m3i-f [data-a="finish"]');
  must(await until(() => !$('.m3i'), 240000), 'the import did not finish: ' + ($('.m3i-f p') || {}).textContent);
  const m = await until(() => P.ctx.data.model3d?.file?.drawn && P.ctx.data.model3d, 8000); must(m, 'not marked as drawn: ' + JSON.stringify(P.ctx.data.model3d?.file));
  const n = Object.keys(m.rooms || {}).length; must(n >= 3, 'rooms in 3D: ' + n);
  await wait(600);
  must(await until(() => $('[data-act="m3-drawn"]')), 'no Byg igen fra tegningen');
  return 'the drawing in 3D: ' + n + ' rooms';
`);

/* One house (0.53): the sofa of the 3D file moved in Husbyggeren (2D) is moved in 3D, and the room is built again */
const SYNC = ev(`
  globalThis.__hvM3SyncMs = 300;
  const m = await doImport();
  const sofa = P.ctx.data.house.items.find((i) => i.m3 && i.type === 'furn' && /sofa/i.test(i.name || ''));
  must(sofa, 'no sofa from the file in Husbyggeren: ' + JSON.stringify(P.ctx.data.house.items.filter((i) => i.m3).map((i) => i.name)));
  const room = sofa.m3r || Object.keys(m.rooms).find((id) => P.ctx.data.house.rooms.find((r) => r.id === id)?.pts);
  const rev0 = m.rooms[room].rev;
  P.ctx.go('husbygger'); await wait(1500);
  const el = await until(() => $('[data-he="item:' + sofa.id + '"]')); must(el, 'the sofa is not on the drawing');
  const r = box(el), o = { bubbles: true, composed: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerId: 3, isPrimary: true, button: 0, pointerType: 'mouse' };
  el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); await wait(300);
  for (let i = 0; i < 2; i++) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true })); await wait(120); }
  const key = room + ':' + sofa.id.slice(3);
  must(await until(() => (P.ctx.data.model3d.things?.[key]?.dx || 0) > 0.3, 8000), 'the move did not go into 3D: ' + JSON.stringify(P.ctx.data.model3d.things?.[key]));
  must(await until(() => P.ctx.data.model3d.rooms[room].rev !== rev0 && P.ctx.data.model3d.rooms[room].bv >= 2, 90000), 'the room was not built again');
  const now = P.ctx.data.house.items.find((i) => i.id === sofa.id);
  must(now && Math.abs(now.x - sofa.x - 60) < 12, 'the sofa is not where it was moved to on the drawing: ' + (now && now.x) + ' vs ' + sofa.x);
  // the room page brings the drawing in line with the room built again: the sofa stays (the move is not counted twice)
  P.ctx.go('rum:' + room); await wait(3500);
  const after = P.ctx.data.house.items.find((i) => i.id === sofa.id);
  must(after && Math.abs(after.x - sofa.x - 60) < 12, 'the room page moved the sofa on the drawing: ' + (after && after.x) + ' vs ' + sofa.x);
  return 'moved 1 m in 2D: dx ' + P.ctx.data.model3d.things[key].dx + ' m in 3D, room built again';
`);

/* A new file of the same house: no changes; Husbyggeren with 3D: add a chair, move it, Gem lights it again */
const UPDATE = ev(`
  const m = await doImport();
  const id = Object.keys(m.rooms)[0], rev = m.rooms[id].rev;
  P.ctx.go('hus:3d'); await wait(1200);
  const up = await until(() => $('[data-act="m3-import"][data-k="update"]')); must(up, 'no Hent ny fil'); up.click(); await until(() => $('.m3i'));
  await give(await fixture());
  must(await until(() => $('.m3i-two.u'), 30000), 'no changes page');
  must(/Ingen ændringer|ændringer/.test($('.m3i-b').textContent), 'no count of changes'); words(); small(); wide();
  await click('.m3i-f [data-a="update"]');
  must(await until(() => !$('.m3i'), 90000), 'the update did not finish');
  P.ctx.go('husbygger'); await wait(300);
  const { openEdit } = await import('/custom_components/hverdagsro/frontend/hv-m3-edit.js');
  await openEdit(P.ctx, id);
  must(await until(() => $('.m3e')), 'no Husbyggeren with 3D'); words(); small();
  await click('.m3e-btn[data-a="lib"]'); must(await until(() => $('.m3e-pane.lib')), 'no library');
  const mob0 = $$('.m3e-chip').find((c) => /^Møbler$/.test(c.textContent.trim())); must(mob0, 'no Møbler in the library'); await click(mob0);
  must($$('.m3e-card').length > 5 && getComputedStyle($('.m3e-th')).backgroundImage.includes('hv-m3-lib'), 'no pictures in the library');
  const q = $('.m3e-search input'); q.value = 'stol'; q.dispatchEvent(new Event('input', { bubbles: true })); await wait(300);
  must($$('.m3e-card').length >= 1, 'search finds no chair');
  const mob = $$('.m3e-chip').find((c) => /^Møbler$/.test(c.textContent.trim())); must(mob, 'no Møbler in the library'); await click(mob);
  const ci = mob.dataset.v; await click('.m3e-card[data-c="' + ci + '"][data-v="5"]');
  must($('.m3e-btn[data-a="put"]'), 'no Sæt i rummet'); small();
  await click('.m3e-btn[data-a="put"]'); await wait(500);
  must($('.m3e-put'), 'no word that it is in the room');
  await click('[data-a="plan"]'); await wait(400);
  must($('.m3e-it.sel'), 'the new chair is not chosen');
  must($$('.m3e-dim').length === 4, 'no size of the chair');
  await click('.m3e-dim button[data-k="w"][data-v="5"]'); await wait(300);
  await click('.m3e-tb[data-a="turn"]');
  await click('.m3e-btn[data-a="save"]');
  must(await until(() => !$('.m3e'), 90000), 'Gem did not finish');
  const m2 = await until(() => P.ctx.data.model3d.rooms[id].rev !== rev && P.ctx.data.model3d, 4000); must(m2, 'the room was not lit again');
  must((m2.extra[id] || []).some((x) => x.fk === 'chair' && Math.abs(x.w - 0.5) < 0.011), 'the chair (and its new width) is not kept');
  return 'new file, Husbyggeren 3D: chair added and lit';
`);

/* Without 3D on the device: the SVG doll's house, drawn from what the import put in Husbyggeren (bare rooms) */
const FALLBACK = ev(`
  const m = await doImport();
  const id = Object.keys(m.rooms)[0];
  localStorage.setItem('hv-m3-slow', String(Date.now() + 3600e3));
  P.ctx.go('rum:' + id); await wait(2500);
  must(!$('canvas.m3-cv'), 'drawn in 3D where it is too slow');
  must($('.r5-room svg.iso'), 'no doll\\'s house');
  must(P.ctx.data.house.rooms.find((r) => r.id === id).bare, 'the room is filled in');
  localStorage.removeItem('hv-m3-slow');
  return 'the doll\\'s house instead';
`);

/* A file that is not a .glb: the error page with its reason */
const BAD = ev(`
  await openImport();
  await give(new TextEncoder().encode('PK not a model at all').buffer);
  must(await until(() => $('.m3i-why')), 'no error'); must(/\.glb/.test($('.m3i-why').textContent), 'the wrong reason: ' + $('.m3i-why').textContent);
  words(); small();
  return 'refused with its reason';
`);

/* 0.42: a model of one's own into the library (an OBJ with its MTL), sized, saved, put in a room and lit; a 2D DXF refused */
const OWN = ev(`
  const m = await doImport();
  const id = Object.keys(m.rooms)[0];
  P.ctx.go('husbygger'); await wait(300);
  const { openEdit } = await import('/custom_components/hverdagsro/frontend/hv-m3-edit.js');
  await openEdit(P.ctx, id);
  must(await until(() => $('.m3e')), 'no Husbyggeren with 3D');
  await click('.m3e-btn[data-a="lib"]'); must(await until(() => $('.m3e-pane.lib')), 'no library');
  const chips = $$('.m3e-chip[data-a="cat"]'); await click(chips[chips.length - 1]);
  must($('.m3e-card.add'), 'no Importér model'); words(); small();
  const pick = async (files) => { const inp = $('.m3e-file'); must(inp, 'no file input'); const dt = new DataTransfer(); for (const [n, s] of files) dt.items.add(new File([s], n)); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true })); };
  const obj = 'mtllib k.mtl\\nv 0 0 0\\nv 80 0 0\\nv 80 0 45\\nv 0 0 45\\nv 0 110 0\\nv 80 110 0\\nv 80 110 45\\nv 0 110 45\\nusemtl oak\\nf 1 2 3 4\\nf 8 7 6 5\\nf 1 5 6 2\\nf 2 6 7 3\\nf 3 7 8 4\\nf 4 8 5 1\\n';
  await pick([['Kommode.obj', obj], ['k.mtl', 'newmtl oak\\nKd 0.7 0.55 0.38\\n']]);
  must(await until(() => $('.m3e-ownpic img'), 8000), 'the model was not read: ' + ($('.m3e-err') || {}).textContent);
  must(/80 × 45 × 110 cm/.test($('.m3e-f').textContent), 'not its size in cm: ' + $('.m3e-f').textContent);
  must($('.m3e-in[data-a="ownname"]').value === 'Kommode', 'not its name');
  words(); small(); wide();
  await click('[data-a="ownup"]'); await click('[data-a="ownup"]'); await click('[data-a="ownup"]');
  await click('[data-a="ownd"][data-k="2"][data-v="5"]');
  must(/84 × 47 × 115 cm/.test($('.m3e-f').textContent), 'the height does not follow (proportions kept): ' + $('.m3e-f').textContent);
  await click('[data-a="owng"][data-v="skab"]');
  await click('[data-a="ownsave"]');
  const mine = await until(() => (P.ctx.data.model3d.mine || [])[0], 6000); must(mine, 'not in the library');
  must(mine.g === 'skab' && mine.n === 'Kommode', 'not its group and name: ' + JSON.stringify(mine));
  must(await until(() => $('.m3e-card.on .m3e-th.own[style*="data:image"]'), 4000), 'no picture of the new model');
  await click('.m3e-btn[data-a="put"]'); await wait(500);
  await click('.m3e-btn[data-a="save"]');
  must(await until(() => !$('.m3e'), 90000), 'Gem did not finish');
  const ex = await until(() => (P.ctx.data.model3d.extra[id] || []).find((x) => x.fk === 'own'), 4000);
  must(ex && ex.own === mine.id, 'the model is not in the room');
  must((P.ctx.data.model3d.mine || []).length === 1, 'the library lost the model on save');
  // a drawing with only lines is refused with its reason
  await openEdit(P.ctx, id); await until(() => $('.m3e'));
  await click('.m3e-btn[data-a="lib"]'); const c2 = $$('.m3e-chip[data-a="cat"]'); await click(c2[c2.length - 1]);
  await pick([['plan.dxf', '0\\nSECTION\\n2\\nENTITIES\\n0\\nLINE\\n8\\n0\\n10\\n0\\n20\\n0\\n30\\n0\\n11\\n1\\n21\\n1\\n31\\n0\\n0\\nENDSEC\\n0\\nEOF\\n']]);
  must(await until(() => $('.m3e-err')), 'no reason for the 2D drawing'); must(/2D/.test($('.m3e-err').textContent), 'the wrong reason: ' + $('.m3e-err').textContent);
  words();
  return 'own model: read, sized, saved, put in a room; 2D DXF refused';
`);

export const runs = [
  ["--user", "anna", "--view", "hjem", "--wait", "1500", "--eval", IMPORT],
  ["--user", "anna", "--view", "hjem", "--narrow", "--width", "390", "--height", "844", "--eval", IMPORT],
  ["--user", "anna", "--view", "hjem", "--dark", "--width", "1280", "--height", "800", "--eval", UPDATE],
  ["--user", "anna", "--view", "hjem", "--width", "1280", "--height", "800", "--eval", REBUILD],
  ["--user", "anna", "--view", "hjem", "--width", "1280", "--height", "800", "--eval", SNAP],
  ["--user", "anna", "--view", "hjem", "--width", "1280", "--height", "800", "--eval", SEC3D],
  ["--user", "anna", "--view", "hjem", "--narrow", "--width", "390", "--height", "844", "--dark", "--eval", SEC3D],
  ["--user", "anna", "--view", "hjem", "--narrow", "--width", "390", "--height", "844", "--eval", SEC2D],
  ["--user", "anna", "--view", "hjem", "--width", "1280", "--height", "800", "--eval", DRAWN],
  ["--user", "anna", "--view", "hjem", "--width", "1280", "--height", "800", "--eval", SYNC],
  ["--user", "anna", "--view", "hjem", "--narrow", "--width", "390", "--height", "844", "--eval", SNAP],
  ["--user", "anna", "--view", "hjem", "--eval", FALLBACK],
  ["--user", "anna", "--view", "hjem", "--narrow", "--width", "390", "--height", "844", "--lang", "en", "--eval", BAD],
  ["--user", "anna", "--view", "hjem", "--narrow", "--width", "390", "--height", "844", "--eval", OWN],
];
