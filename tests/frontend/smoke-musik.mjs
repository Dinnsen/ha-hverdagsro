/* Smoke runs for Musik (0.37.1): the record player, its tools in one row, the queue with pictures, what goes on by
   itself, the speakers with their icons, and a song picked from a list. Alone: node tests/frontend/smoke.mjs --only musik */
const H = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const until = async (f, ms = 6000) => { for (let i = 0; i < ms / 100; i++) { try { const v = f(); if (v) return v; } catch (e) { /* not yet */ } await wait(100); } return null; }; await until(() => window.__panel && window.__panel.ctx && window.__panel.ctx.data && window.__panel.shadowRoot.querySelector('.mu')); const root = window.__panel.shadowRoot; const must = (v, why) => { if (!v) throw new Error(why); return v; }; const calls = () => window.__panel.hass.__calls; const ws = (t) => calls().filter((c) => c.type === 'hverdagsro/' + t); const svc = (d, s) => calls().filter((c) => c.type === 'call_service' && c.domain === d && c.service === s);";
const ev = (body) => `(async () => { ${H} ${body} })()`;

const PLAYER = ev(`
  must(root.querySelector('.dk.on .dk-slv .cover') && root.querySelector('.dk.on .dk-lab .cover'), 'no album on the deck');
  const tools = [...root.querySelectorAll('.dk-tool')]; must(tools.length === 4, 'tools: ' + tools.length);
  must(new Set(tools.map((b) => Math.round(b.getBoundingClientRect().top))).size === 1, 'tools in more than one row');
  for (const b of tools) { const sp = b.querySelector('span'); must(sp.scrollWidth <= sp.clientWidth + 1, 'cut off: ' + sp.textContent); }
  const rows = must(await until(() => { const r = [...root.querySelectorAll('.mu-qp .mu-qr')]; return r.length === 9 && r; }), 'queue rows: ' + root.querySelectorAll('.mu-qp .mu-qr').length);
  must(rows[0].classList.contains('now') && /Solskin/.test(rows[0].textContent) && /Regnvejr/.test(rows[1].textContent), 'the queue does not start after the song that plays');
  must(await until(() => root.querySelectorAll('.mu-qp .mu-qr img.cover').length >= 6), 'no pictures in the queue');
  must(root.querySelectorAll('.mu-go .mu-qr').length === 3, 'the songs that follow by themselves are not apart');
  root.querySelector('[data-act=mu-auto]').click(); must(await until(() => ws('music/stop').length), 'not stopped'); must(await until(() => !root.querySelector('.mu-go .mu-qr')), 'they are still there');
  root.querySelector('[data-act=mu-auto]').click(); must(await until(() => ws('music/extend').length), 'not extended'); must(ws('music/extend')[0].uri === 'spotify:track:q5', 'extended after ' + ws('music/extend')[0].uri);
  root.querySelector('[data-act=mu-panel][data-id=sov]').click(); await wait(200); const s30 = must(root.querySelectorAll('[data-act=mu-sleep]')[1], 'no sleep choices'); s30.click(); await wait(300); must(svc('sonos', 'set_sleep_timer')[0].data.sleep_time === 1800, 'sleep timer'); must(/30 min/.test(root.querySelector('[data-act=mu-panel][data-id=sov]').textContent), 'the timer is not on the button');
  root.querySelector('[data-act=mu-panel][data-id=grp]').click(); await wait(200); const others = [...root.querySelectorAll('[data-act=mu-with]')]; must(others.length === 3, 'group: ' + others.length); others.find((b) => b.getAttribute('aria-pressed') === 'false').click(); await wait(300); must(svc('media_player', 'join')[0].data.group_members[0] === 'media_player.ida', 'not joined');
  root.querySelector('[data-act=mu-panel][data-id=flyt]').click(); await wait(200); must(root.querySelectorAll('[data-act=mu-moveto]').length === 3, 'move');
  const v = root.querySelector('[data-in=dk-vol]'); v.value = '58'; v.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); const vs = svc('media_player', 'volume_set'); must(vs.length === 2 && vs.find((c) => c.data.entity_id === 'media_player.kokken').data.volume_level === 0.5, 'the group volume: ' + JSON.stringify(vs.map((c) => c.data)));
  const root0 = root.querySelector('.hv-app') || root.host; must(document.documentElement.scrollWidth <= innerWidth + 1, 'wider than the screen'); return 'player ok';
`);
const SPEAKERS = ev(`
  root.querySelector('[data-act=mu-tab][data-id=hojt]')?.click(); await wait(300);
  const t = [...root.querySelectorAll('.mu-sk')]; must(t.length === 4, 'speakers: ' + t.length);
  const ida = must(t.find((x) => /Idas/.test(x.textContent)), 'no Ida'); must(await until(() => root.querySelector('.mu-sk img.dk-spk')), 'no icon from the pack'); must(/^blob:/.test([...root.querySelectorAll('.mu-sk')].find((x) => /Idas/.test(x.textContent)).querySelector('img.dk-spk').src), 'icon');
  must(root.querySelector('.mu-sk .mu-well svg.spk'), 'no drawn icon for the others');
  const r = root.querySelector('.mu-sk [data-in=mu-vol]'); r.value = '40'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); must(svc('media_player', 'volume_set').pop().data.volume_level === 0.4, 'volume');
  // 0.56: play along with the open zone, or leave it
  const lk = (n) => [...root.querySelectorAll('.mu-sk')].find((x) => n.test(x.textContent))?.querySelector('[data-act=mu-link]');
  must(lk(/Køkken/)?.getAttribute('aria-pressed') === 'true' && lk(/Idas/)?.getAttribute('aria-pressed') === 'false', 'the links show who plays along');
  must(!lk(/TV i stuen/), 'no link for a TV');
  lk(/Idas/).click(); await wait(300); const j = svc('media_player', 'join').pop(); must(j && j.data.entity_id === 'media_player.stue' && j.data.group_members.join() === 'media_player.ida', 'Ida joins');
  lk(/Køkken/).click(); await wait(300); must(svc('media_player', 'unjoin').pop()?.data.entity_id === 'media_player.kokken', 'Køkken leaves');
  return 'speakers ok';
`);
const FOLLOW = ev(`
  try { localStorage.removeItem('hverdagsro-music-follow'); } catch (e) {}
  root.querySelector('[data-act=mu-tab][data-id=udforsk]')?.click(); must(await until(() => root.querySelector('.sp-tiles')), 'no Spotify');
  must(root.querySelector('.mu-fol [data-id=album][aria-checked=true]'), 'not the rest of the album'); must(!root.querySelector('.mu-fol [data-id=radio]'), 'similar music without Music Assistant');
  must(await until(() => root.querySelector('.sp-card.playlist')), 'no playlists').click(); const row = must(await until(() => root.querySelectorAll('.sp-row [data-act=sp-play]')[3]), 'no songs'); row.click();
  const c = must(await until(() => ws('music/play')[0]), 'not played'); must(c.uri === 'spotify:track:t3' && c.rest[0] === 'spotify:track:t4' && c.rest.length === 26 && c.mode === 'album', 'played: ' + JSON.stringify(c).slice(0, 200));
  const n = must(await until(() => root.querySelector('.mu-now')), 'nothing said'); n.querySelector('[data-act=mu-only]').click(); must(await until(() => ws('music/stop').length), 'Kun dette'); must(!root.querySelector('.mu-now'), 'still there');
  root.querySelector('.mu-fol [data-id=stop]').click(); await wait(300); root.querySelectorAll('.sp-row [data-act=sp-play]')[3].click(); const d = must(await until(() => ws('music/play')[1]), 'not played again'); must(d.mode === 'stop' && !d.rest, 'stop: ' + JSON.stringify(d)); localStorage.removeItem('hverdagsro-music-follow'); return 'follow ok';
`);
/* 0.37.1 – the TV on Musik: only its switch while music plays; the TV itself, with knob and remote, when the speaker's
   source is the TV or the TV is the one chosen; the record player again when the TV is off. */
const TV = ev(`
  const p = window.__panel, go = async (d, s, data) => { await p.hass.callService(d, s, data); p.ctx.render(true); await wait(400); };
  must(await until(() => root.querySelector('.mu-pa .dk-card + .mu-tv .v5y-tile.tvt.on')), 'no TV switch under the record player'); must(!root.querySelector('.v5y-tvw'), 'a TV while music plays');
  await go('media_player', 'select_source', { entity_id: 'media_player.stue', source: 'TV' });
  const set = must(root.querySelector('.mu-pa .mu-tv .v5y-tvw.on'), 'no TV'); must(/fx-tv-art/.test(set.querySelector('.v5y-img').getAttribute('style')), 'no picture'); must(!root.querySelector('.mu-pa .dk-card') && !root.querySelector('.mu-pq'), 'the record player is still there');
  must(/DR TV/.test(root.querySelector('.mu-z.on small').textContent), 'the row does not say what is on');
  for (const b of root.querySelectorAll('.mu-tv .v5y-np b, .mu-tv .v5y-rrow button')) { const r = b.getBoundingClientRect(); must(r.right <= innerWidth && r.width > 0, 'outside the screen'); }
  must(document.documentElement.scrollWidth <= innerWidth + 1, 'wider than the screen');
  const h = root.querySelector('.mu-tv .v5y-hero').getBoundingClientRect(), k = root.querySelector('.mu-tv .v5y-np').getBoundingClientRect(); must(innerWidth > 800 ? k.left >= h.right : k.top >= h.bottom - 1, 'the TV and its volume are not placed right');
  root.querySelector('[data-act=v5y-src][data-k=Netflix]').click(); await wait(300); const ss = svc('media_player', 'select_source').pop(); must(ss.data.entity_id === 'media_player.tv_stue' && ss.data.source === 'Netflix', 'source');
  root.querySelector('.mu-tv .v5y-pad .v5y-pu').click(); await wait(200); must(svc('webostv', 'button').pop().data.button === 'UP', 'd-pad');
  const v = root.querySelector('.mu-tv [data-in=dk-vol]'); v.value = '41'; v.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); must(svc('media_player', 'volume_set').pop().data.entity_id === 'media_player.stue', 'the volume is not the speaker the sound comes from');
  root.querySelector('.mu-zones [data-id="media_player.tv_stue"]').click(); await wait(400); must(root.querySelector('.mu-tv .v5y-tvw.on'), 'no TV when the TV is chosen');
  root.querySelector('.mu-zones [data-id="media_player.stue"]').click(); await wait(300); root.querySelector('.mu-tv [data-act=v5y-tv]').click(); await wait(300); must(svc('media_player', 'turn_off').pop().data.entity_id === 'media_player.tv_stue', 'not turned off');
  await go('media_player', 'turn_off', { entity_id: 'media_player.tv_stue' }); must(root.querySelector('.mu-pa .dk-card') && !root.querySelector('.mu-tv'), 'the TV is still there when it is off'); return 'tv ok';
`);

const phone = ["--narrow", "--width", "390"];
/* 0.74.3: Musik picks the speaker you most likely want: one that plays (where there is movement), else one with movement
   in its room, else the one used at this hour; a speaker you picked yourself stays. */
const GUESS = `(async () => { ${H} const ctx = window.__panel.ctx; const M = await import('/custom_components/hverdagsro/frontend/hv-music.js'); const S = window.__panel.hass.states, list = Object.keys(S).filter((id) => id.startsWith('media_player.') && !ctx.unavailable(id)); const area = (id) => ctx.area(id); const sp = list.filter((id) => area(id)); if (sp.length < 2) return 'skip: too few speakers with rooms'; const put = (id, st, extra) => (S[id] = { ...S[id], state: st, last_changed: new Date().toISOString(), ...(extra || {}) }); const mot = Object.keys(S).filter((id) => id.startsWith('binary_sensor.') && /motion|occupancy|presence/.test(S[id].attributes.device_class || '')); mot.forEach((id) => put(id, 'off', { last_changed: new Date(Date.now() - 3600e3).toISOString() })); list.forEach((id) => S[id].state === 'playing' && put(id, 'paused')); const a = sp.find((id) => !sp.some((x) => x !== id && area(x) === area(id))) || sp[1]; const room = area(a); const m = mot.find((id) => area(id) === room); let g = M.guessZone(ctx, list); if (m) { put(m, 'on'); g = M.guessZone(ctx, list); if (g.id !== a || g.why !== 'motion') throw new Error('movement in ' + room + ' did not pick ' + a + ': ' + JSON.stringify(g)); } const b = list.find((id) => id !== a && !ctx.unavailable(id)); put(b, 'playing'); g = M.guessZone(ctx, list); if (g.id !== b || g.why !== 'playing') throw new Error('a playing speaker did not win: ' + JSON.stringify(g)); return 'guess ok ' + (m ? 'with movement' : 'without a motion sensor in ' + room); })()`;

export const runs = [
  ["--view", "musik", ...phone, "--eval", PLAYER],
  ["--view", "musik", ...phone, "--eval", GUESS],
  ["--view", "musik", "--width", "1280", "--dark", "--eval", PLAYER],
  ["--view", "musik", "--width", "834", "--lang", "en"],
  ["--view", "musik", ...phone, "--dark", "--eval", SPEAKERS],
  ["--view", "musik", "--width", "1280", "--eval", SPEAKERS],
  ["--view", "musik", ...phone, "--eval", FOLLOW],
  ["--view", "musik", "--width", "1280", "--eval", FOLLOW],
  ["--view", "musik", ...phone, "--eval", TV],
  ["--view", "musik", "--width", "1280", "--dark", "--eval", TV],
];
