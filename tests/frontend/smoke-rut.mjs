/* Smoke runs for the routine confirmation (0.33.0). Run alone: node tests/frontend/smoke.mjs --only rut
   A routine asks the script's own yes/no fields (as a dashboard's confirmation does: "Er der gæster?",
   "Start støvsugning"), skips fields that have a default and aren't yes/no, sends the answers as variables, drops the
   "Rutine - " prefix from the title, and opens from the bottom on a phone (from the top/centre on wide screens). */
const ev = (wide, cfg = false) => `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 80 && !(window.__panel && window.__panel.ctx && window.__panel.ctx.data); i++) await wait(100);
  const P = window.__panel, root = P.shadowRoot, must = (c, m) => { if (!c) throw new Error(m); };
  const calls = () => (P.hass.__calls || []).filter((c) => c.type === 'call_service' && c.domain === 'script' && c.service === 'turn_on');
  const fields = {
    gaester: { name: 'Er der gæster?', description: 'Slukker ikke lys i gæsteværelset', selector: { boolean: {} }, default: false },
    run_vacuum: { name: 'Start støvsugning', selector: { boolean: {} }, default: true },
    kilde: { name: 'Kilde', default: 'manuel', selector: { select: { options: ['manuel', 'phone'] } } },
  };
  // 0.48: Home Assistant's service list may carry no fields or description; then they come from the script's config
  if (${cfg}) globalThis.__hvScriptConfig = { 'script.godnat': { config: { alias: 'Rutine - Nat', description: 'Slukker TV og lyd og dæmper lyset. Siger godnat.', fields } } };
  P.hass = { ...P.hass, services: { ...(P.hass.services || {}), script: { ...(P.hass.services?.script || {}), godnat: ${cfg} ? { name: 'Rutine - Nat' } : { name: 'Rutine - Nat', description: 'Slukker TV og lyd og dæmper lyset. Siger godnat.', fields } } },
    states: { ...P.hass.states, 'script.godnat': { ...P.hass.states['script.godnat'], attributes: { friendly_name: 'Rutine - Nat' } } } };
  const mod = await import(new URL('../../custom_components/hverdagsro/frontend/hv-quick.js', location.href).href);
  mod.runQA(P.ctx, { id: 'nat', label: 'Rutine - Nat', entity: 'script.godnat', icon: 'moon', color: '#3E7BFA', desc: 'Kører Rutine - Nat', countdown: 0 }, null);
  await wait(500);
  const sh = root.querySelector('.sheet.qa-bot'); must(sh, 'no routine sheet');
  const h = sh.querySelector('h2').textContent; must(/Nat-rutinen|Nat routine/.test(h) && !/Rutine - /.test(h), 'title: ' + h);
  must(!sh.textContent.includes('script.godnat'), 'the entity id is shown');
  must(/Slukker TV og lyd og dæmper lyset\\./.test(sh.querySelector('.qa-desc')?.textContent || ''), 'no script description');
  const g = sh.querySelector('[data-qa-key=gaester]'), v = sh.querySelector('[data-qa-key=run_vacuum]');
  must(g && g.getAttribute('aria-pressed') === 'false', 'no "Er der gæster?" toggle (off)');
  must(v && v.getAttribute('aria-pressed') === 'true', 'no "Start støvsugning" toggle (on by default)');
  must(!sh.querySelector('[data-qa-key=kilde]'), 'a field with a default that is not yes/no is asked');
  const r = sh.getBoundingClientRect(), vh = innerHeight;
  if (${wide}) must(r.bottom < vh - 40, 'the sheet sits at the bottom on a wide screen');
  else must(Math.abs(r.bottom - vh) < 3 && r.top > vh * 0.2, 'the sheet is not at the bottom on the phone: ' + Math.round(r.top) + '-' + Math.round(r.bottom) + '/' + vh);
  g.click(); await wait(100); must(g.getAttribute('aria-pressed') === 'true', 'the toggle did not switch');
  const n0 = calls().length; sh.querySelector('#qa-run').click(); await wait(500);
  const c = calls().slice(n0)[0]; must(c, 'the script was not run');
  must(c.data.entity_id === 'script.godnat' && c.data.variables?.gaester === true && c.data.variables?.run_vacuum === true && !('kilde' in c.data.variables), 'wrong variables: ' + JSON.stringify(c.data));
  must(!root.querySelector('.sheet.qa-bot'), 'the sheet did not close');
  return 'routine asks its fields: ' + JSON.stringify(c.data.variables);
})()`;

export const runs = [
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", ev(false)],
  ["--view", "hjem", "--narrow", "--width", "390", "--dark", "--lang", "en", "--eval", ev(false)],
  ["--view", "hjem", "--width", "1280", "--eval", ev(true)],
  ["--view", "hjem", "--narrow", "--width", "390", "--eval", ev(false, true)],
];
