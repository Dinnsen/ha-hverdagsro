/* Smoke runs for the Husbygger (hv-husbyg.js, 0.58): one place for the house – Oversigt with "Hvad vises hvor", the
   drawing with the same tabs, 3D with how far a build is, the pictures from the front and from above – and the one
   card left in Familieindstillinger › Hjemmet. Run alone: node tests/frontend/smoke.mjs --only husbyg */
const H = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !(window.__panel && window.__panel.ctx && window.__panel.ctx.data); i++) await wait(50); const P = window.__panel, R = P.shadowRoot || P, $ = (s) => R.querySelector(s), $$ = (s) => [...R.querySelectorAll(s)]; const must = (c, m) => { if (!c) throw new Error(m); }; const until = async (f, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = f(); if (v) return v; await wait(60); } return f(); };";
const ev = (body) => `(async () => { ${H} ${body} })()`;
const words = `must(!/undefined|NaN|\\{[a-z]+\\}/.test($('#main').textContent), 'broken words'); must(P.scrollWidth <= P.clientWidth + 1, 'too wide: ' + P.scrollWidth);`;

/* Oversigt: the parts, what each is used by, and the family's own choice of what is shown where (saved) */
const OVER = ev(`
  must(await until(() => $('.hbg-tabs')), 'no tabs');
  const tabs = $$('.hbg-tab').map((b) => b.querySelector('b').textContent);
  must(tabs.length === 4, 'tabs: ' + tabs.join());
  must($('.hbg-tab.on') && $('.hbg-tab.on').getAttribute('aria-current') === 'page', 'the open part is not marked');
  must($$('.hbg-src').length >= 3, 'the parts the family has made are missing');
  must($$('.hbg-src .hbg-used').length === $$('.hbg-src').length, 'a part without what uses it');
  must($$('.hbg-place').length === 4, 'not four places in Hvad vises hvor');
  for (const b of $$('[data-act="hbg-show"]')) must(b.getBoundingClientRect().height >= 43.5, 'a small choice');
  const sky = $('[data-act="hbg-show"][data-k="top"][data-id="sky"]'); sky.click();
  must(await until(() => P.ctx.data.settings.show && P.ctx.data.settings.show.top === 'sky'), 'the choice was not saved');
  must(await until(() => $('[data-act="hbg-show"][data-k="top"][data-id="sky"]').getAttribute('aria-pressed') === 'true'), 'the choice is not shown');
  $('[data-act="hbg-show"][data-k="sec"][data-id="2d"]').click();
  must(await until(() => P.ctx.data.settings.show.sec === '2d'), 'Sikkerhed not saved');
  ${words}
  return 'Oversigt: ' + tabs.join(' | ');
`);

/* the drawing has the same tabs; going to another part saves it first */
const DRAW = ev(`
  must(await until(() => $('#hz-svg')), 'no drawing');
  must($('.hz .hbg-tabs') && $('.hbg-tab.on b').textContent.length, 'no tabs on the drawing');
  must(!$('.hz [data-act="m3-import"]'), 'the old 3D-hus button is still on the drawing');
  $('.hbg-tab[data-id="hus:3d"]').click();
  must(await until(() => P.ctx.view === 'hus' && P.ctx.arg === '3d'), 'the tab did not open 3D');
  must(await until(() => $('#hus3d')), 'no 3D card');
  return 'the drawing with tabs';
`);

/* 3D while another computer builds: how far, room by room; the plate at the top of every page */
const BUILD = ev(`
  must(await until(() => $('#hus3d')), 'no 3D card');
  await P.ctx.ws('build_progress', { progress: { ids: ['kokken', 'stue', 'ida', 'oskar'], done: ['kokken', 'stue'], now: 'ida', phase: 'room', pct: 0.5 } });
  must(await until(() => $('.hbg-build')), 'no build');
  must($$('.hbg-room').length === 4 && $$('.hbg-room.ok').length === 2 && $$('.hbg-room.now').length === 1, 'the rooms are wrong');
  must($('.hbg-bar[role="progressbar"]'), 'no bar');
  must(/3/.test($('.hbg-count').textContent), 'the count: ' + $('.hbg-count').textContent);
  must(await until(() => !$('#bpill').hidden), 'no plate at the top');
  P.ctx.go('hjem'); await wait(600);
  must(!$('#bpill').hidden && /3/.test($('#bpill').textContent), 'the plate is not on the other pages');
  await P.ctx.ws('build_progress', { progress: { ids: ['kokken', 'stue', 'ida', 'oskar'], done: ['kokken', 'stue', 'ida', 'oskar'], phase: 'done', pct: 1 } });
  must(await until(() => $('#bpill').hidden), 'the plate stays after the build');
  P.ctx.go('hus:3d'); must(await until(() => $('.hbg-build.fin')), 'no finished build');
  ${words}
  return 'the build: ' + $('.hbg-build h3').textContent;
`);

/* the pictures: from the front, from above, the drawn house; Familieindstillinger › Hjemmet keeps one card */
const PICS = ev(`
  must(await until(() => $('#husfront')), 'no Husfront card under Billeder');
  must($$('.hbg-sub button').length >= 2, 'no Forfra | Oppefra');
  $('.hbg-sub button[data-go="hus:oppefra"]').click();
  must(await until(() => $('#husbillede')), 'no Husbillede card under Oppefra');
  P.ctx.go('indstillinger:hjemmet'); await wait(900);
  must($('.hbg-link'), 'no Husbygger card in Hjemmet');
  must(!$('#husfront') && !$('#husbillede') && !$('#hus3d'), 'the house cards are still in Hjemmet');
  $('.hbg-linkbtn').click();
  must(await until(() => P.ctx.view === 'hus'), 'the card did not open the Husbygger');
  ${words}
  return 'the pictures and the card';
`);

const tablet = ["--width", "1280", "--height", "860"], phone = ["--narrow", "--width", "390", "--height", "844"];
export const runs = [
  ["--view", "hus", ...tablet, "--eval", OVER],
  ["--view", "hus", ...phone, "--dark", "--lang", "en", "--eval", OVER],
  ["--view", "husbygger", ...tablet, "--eval", DRAW],
  ["--view", "hus:3d", ...tablet, "--eval", BUILD],
  ["--view", "hus:3d", ...phone, "--eval", BUILD],
  ["--view", "hus:forfra", ...tablet, "--eval", PICS],
  ["--view", "hus:forfra", ...phone, "--dark", "--eval", PICS],
];
