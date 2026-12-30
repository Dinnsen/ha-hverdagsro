/* Smoke runs for the DJ desk (0.91.0, hv-party-dj.js): prototype 5's desk in the Selskab popup, on the kitchen's
   Musik cards and popup, and on Musik. The song that plays spins on one deck, the next song waits on the other, and a
   new song mixes over onto the other deck (both spin, then the old one stops). Generic test data only.
   Run alone: node tests/frontend/smoke.mjs --only dj */
const READY = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !window.__panel?.ctx?.data; i++) await wait(100); const p = window.__panel, root = p.shadowRoot, ctx = p.ctx, calls = p.hass.__calls;";
/* a New Year's party today, the third step running, party mode on (party: false = off) */
const SEED = (party = true) => `{
  const now = new Date(), pad = (n) => String(n).padStart(2, '0');
  const iso = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  const hm = (off) => { const d = new Date(now.getTime() + off * 60000); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const S = (id, off, title, scene) => ({ id, t: hm(off), title, line: '', scene, say: false, courses: [], pause: false, check: false });
  const steps = [S('a', -120, 'Velkomst', 'Hygge'), S('b', -10, 'Middagen', 'Middag'), S('c', 50, 'Festen', 'Fest')];
  const party = { kind: 'nytar', start: steps[0].t, auto: true, guests: true, steps, scenes: {}, menu: [], ai: { tone: 'sjov', len: 'kort', tts: null, voice: null, task: null, where: 'stue', speakers: [] }, music: ['media_player.stue'], lights: [], wifi: null };
  const plan = { id: 'pdj', title: 'Nytårsaften', color: '#B8860B', kind: 'plan', archived: false, days: [{ id: 'd1', name: 'Aftenen', date: iso }], blocks: [{ id: 'bp', type: 'party', day: 'd1', title: 'Aftenen', text: '', items: [], lists: [], party }] };
  ctx.data.planner = ctx.data.planner || { plans: [], products: {} };
  ctx.data.planner.plans = [plan, ...ctx.data.planner.plans.filter((x) => x.id !== 'pdj')];
  ctx.data.party = { active: true, plan: 'pdj', block: 'bp', since: now.toISOString(), step: 'b', manual: false, scene: 'Middag', mode: ${party} ? 'on' : 'off', party: ${party}, light: 'puls', godnat: false, speak: null, ended: null };
  ctx.render(true); await wait(500); }`;
const KK = `p.setAttribute('screen', 'koekken'); p._kkStarted = false; p.requestRender(true); await wait(1400); ${SEED()} await wait(600);`;
/* a new song on the party's player, as Home Assistant would send it */
const SONG = `const song = (t) => { const id = 'media_player.stue', s = p.hass.states[id]; p.hass.states[id] = { ...s, attributes: { ...s.attributes, media_title: t, media_position: 0, media_position_updated_at: new Date().toISOString(), media_duration: 190 } }; p.hass = { ...p.hass }; ctx.render(true); };`;
const decks = `const dk = (side) => root.querySelector('.dj3 .cdj.' + side); const spins = (el) => el.querySelector('.cdj-plat').getAnimations().some((a) => a.animationName === 'dj5Spin' && a.playState === 'running');`;

/* The Selskab popup: the desk plays the song, shows the next, moves with the song, keeps moving when the page is drawn
   again, mixes over to a new song on the other deck, and its buttons send. */
const POPUP = `(async () => { ${READY} ${KK} ${SONG} ${decks}
  const small = root.querySelector('.kk-c[data-kk=musik] .dj5.ms5'); if (!small || small.querySelectorAll('.ms5-d').length !== 2) throw new Error('no small desk on the Musik card');
  root.querySelector('.kk-clock .kkp-l').click(); await wait(1000); root.querySelector('.kk-c[data-kk=selskab] .kk-open').click(); await wait(1400);
  const d3 = root.querySelector('.spp .dj5.dj3'); if (!d3) throw new Error('no desk in the Selskab popup');
  const L = dk('L'), R = dk('R');
  if (!L.classList.contains('dlive') || !R.classList.contains('didle')) throw new Error('the decks: ' + L.className + ' / ' + R.className);
  const now = ctx.hass.states['media_player.stue'].attributes.media_title;
  if (L.querySelector('.cdj-hd b').textContent !== now) throw new Error('the playing song is not on the deck');
  const nx = R.querySelector('.cdj-hd b').textContent; if (!nx || nx === now) throw new Error('no next song: ' + nx);
  if (!spins(L) || spins(R)) throw new Error('only the playing deck spins');
  const wv = () => L.querySelector('.cdj-wv').getAnimations()[0];
  const a0 = wv(), pos = +L.dataset.djP0 * 1000; if (!a0 || Math.abs(a0.currentTime - pos) > 2500) throw new Error('the waveform is not at the song\\'s place: ' + (a0 && a0.currentTime) + ' vs ' + pos);
  ctx.render(true); await wait(600);
  if (wv() !== a0 || wv().currentTime < pos - 500) throw new Error('drawing again started the waveform again');
  // the buttons
  const n0 = calls.length;
  R.querySelector('.cdj-cue').click(); L.querySelector('.cdj-cue').click(); L.querySelector('.cdj-play').click(); await wait(300);
  const sv = calls.slice(n0).map((c) => c.service).join(',');
  if (!/media_next_track/.test(sv) || !/media_previous_track/.test(sv) || !/media_play_pause/.test(sv)) throw new Error('the decks did not send: ' + sv);
  d3.querySelector('.djm-pl [data-v=beat]').click(); await wait(300);
  if (!calls.some((c) => c.type === 'hverdagsro/party/set' && c.light === 'beat')) throw new Error('the party light did not send');
  const vol = d3.querySelector('.chf input[data-in=dj-vol]'); if (!vol) throw new Error('no volume on the live fader');
  vol.value = '55'; vol.dispatchEvent(new Event('change', { bubbles: true, composed: true })); await wait(300);
  if (!calls.some((c) => c.service === 'volume_set')) throw new Error('the volume did not send');
  // a new song: it goes on the other deck, both spin, then the old one stops and shows the next
  song('Et nyt nummer'); await wait(500);
  if (!dk('L').classList.contains('dout') || !dk('R').classList.contains('din')) throw new Error('no mix: ' + dk('L').className + ' / ' + dk('R').className);
  if (!spins(dk('L')) || !spins(dk('R'))) throw new Error('both decks do not spin while mixing');
  if (dk('R').querySelector('.cdj-hd b').textContent !== 'Et nyt nummer') throw new Error('the new song is not on the other deck');
  if (root.querySelector('.dj3 .xf-k').style.left !== '100%') throw new Error('the crossfader did not move');
  await wait(5000);
  if (!dk('R').classList.contains('dlive') || !dk('L').classList.contains('didle')) throw new Error('the sides did not change: ' + dk('L').className + ' / ' + dk('R').className);
  if (spins(dk('L')) || !spins(dk('R'))) throw new Error('the old deck still spins');
  if (dk('L').querySelector('.cdj-hd b').textContent === 'Et nyt nummer') throw new Error('the waiting deck does not show the next song');
  const r = d3.getBoundingClientRect(); if (r.right > innerWidth + 1) throw new Error('the desk sticks out');
  return 'popup desk: plays, next, mix L→R, buttons';
})()`;

/* The kitchen's Musik cards and popup in party mode: the big card's desk, the popup's bigger desk with the queue and
   Party in its tabs. */
const KMUSIK = `(async () => { ${READY} ${KK}
  root.querySelector('.kk-c[data-kk=musik] .kk-hit').click(); await wait(1300);
  const mb = root.querySelector('.kk-c[data-kk=musik].big .dj5.mb5'); if (!mb) throw new Error('no desk on the big Musik card');
  if (mb.querySelectorAll('.djm-lb').length !== 6 || !mb.querySelector('.mb5-dk.dlive') || !mb.querySelector('.mb5-dk.didle')) throw new Error('the big card desk lacks a part');
  const j = mb.querySelector('.mb5-dk .cdj-jog').getBoundingClientRect(); if (Math.abs(j.width - j.height) > 2) throw new Error('the jog wheel is not round');
  root.querySelector('.kk-c[data-kk=musik] .kk-open').click(); await wait(1600);
  const pop = root.querySelector('.dj5-pop'); if (!pop || !pop.querySelector('.dj5.dj3.big')) throw new Error('no desk in the Musik popup');
  if (!pop.querySelector('.dj5-ql .kf-qi')) throw new Error('no queue under the desk');
  const tab = root.querySelector('.kf-party.on[data-act=py-mode]'); if (!tab) throw new Error('no Party in the tabs');
  return 'kitchen Musik: big card and popup';
})()`;

/* Musik on the phone: the desk in the player card with Party; party mode off: the record player and Party. */
const MUSIK = (party) => `(async () => { ${READY} ${SEED(party)}
  ctx.go('musik'); await wait(1200);
  const card = root.querySelector('.dk-card'); if (!card) throw new Error('no player card');
  const btn = card.querySelector('.ph-party'); if (!btn) throw new Error('no Party button');
  if (${party}) { if (!card.classList.contains('sx-party') || !card.querySelector('.dk-stage .dj5.p5') || getComputedStyle(card.querySelector('.dk-stage > .dk')).display !== 'none') throw new Error('no desk in the card'); }
  else if (card.querySelector('.dj5') || getComputedStyle(card.querySelector('.dk-stage > .dk')).display === 'none') throw new Error('the desk shows without party mode');
  btn.click(); await wait(300);
  if (!calls.some((c) => c.type === 'hverdagsro/party/set' && c.mode)) throw new Error('Party did not send');
  const r = card.getBoundingClientRect(); if (r.right > innerWidth + 1) throw new Error('the card sticks out');
  return 'Musik: party ' + (${party} ? 'on' : 'off');
})()`;

/* Still (reduced motion): nothing moves, but the waveform shows where the song is. */
const STILL = `(async () => { ${READY} ${KK}
  root.querySelector('.kk-clock .kkp-l').click(); await wait(1000); root.querySelector('.kk-c[data-kk=selskab] .kk-open').click(); await wait(1400);
  const L = root.querySelector('.dj3 .cdj.dlive'); if (!L) throw new Error('no desk');
  if (L.querySelector('.cdj-plat').getAnimations().length) throw new Error('the platter moves');
  const tf = getComputedStyle(L.querySelector('.cdj-wv')).transform; if (!tf || tf === 'none') throw new Error('the waveform does not show the place');
  return 'still desk';
})()`;

const phone = ["--narrow", "--width", "390", "--height", "844"];
const tablet = ["--width", "1280", "--height", "800", "--user", "tablet"];
export const runs = [
  ["--view", "hjem", ...tablet, "--motion", "--eval", POPUP],
  ["--view", "hjem", ...tablet, "--motion", "--eval", KMUSIK],
  ["--view", "hjem", ...phone, "--motion", "--eval", MUSIK(true)],
  ["--view", "hjem", ...phone, "--dark", "--eval", MUSIK(false)],
  ["--view", "hjem", "--width", "1440", "--height", "900", "--motion", "--eval", MUSIK(true)],
  ["--view", "hjem", ...tablet, "--eval", STILL],
];
