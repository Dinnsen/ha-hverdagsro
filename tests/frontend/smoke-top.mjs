/* Smoke runs for the top of the pages on a big screen (0.58.1): a page with its own top (Rum, Apparater, a room)
   has the logo, the tabs and the profile in one row on it, also after Hjem with the house; scrolled past it, the
   tabs are a bar of their own; in a room the row stays on its dark band. Madplan with Middagsro: the street is the
   page's top, with "Madplan" on it and no house over it. Run alone: node tests/frontend/smoke.mjs --only top */
const H = "const wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 80 && !(window.__panel && window.__panel.ctx && window.__panel.ctx.data); i++) await wait(50); const P = window.__panel, R = P.shadowRoot, $ = (s) => R.querySelector(s), $$ = (s) => [...R.querySelectorAll(s)]; const must = (c, m) => { if (!c) throw new Error(m); }; const until = async (f, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = f(); if (v) return v; await wait(60); } return f(); };";
const ev = (body) => `(async () => { ${H} ${body} })()`;

/* one row: the tabs between the logo and the clock, white on the page's dark top, none of them under the logo */
const ROW = `
  const row = async (name) => {
    await until(() => $('#app').classList.contains('bleed'));
    await wait(400);
    const app = $('#app').classList;
    must(!app.contains('hf-wide') && !app.contains('hf-home') && !app.contains('hf-sub'), name + ': the house look stayed: ' + app);
    const tabs = $('#tabs') || $('.tabs'), brand = $('#brand').getBoundingClientRect(), me = $('#me').getBoundingClientRect();
    const on = tabs.querySelector('.tab[aria-selected="true"]'), t = on.getBoundingClientRect();
    must(Math.abs((t.top + t.bottom) / 2 - (brand.top + brand.bottom) / 2) < 6, name + ': the tabs are not in the logo row');
    must(t.left >= brand.right, name + ': a tab lies over the logo');
    for (const b of tabs.querySelectorAll('.tab')) { const r = b.getBoundingClientRect(); if (r.width && r.right > me.left) throw new Error(name + ': a tab under the profile'); }
    must(getComputedStyle(on).color === 'rgb(255, 255, 255)', name + ': the tab is not white on the dark top');
    must(P.scrollWidth <= P.clientWidth + 1, name + ': too wide');
  };
`;
const AFTER_HOME = ev(`${ROW}
  must(await until(() => $('#app').classList.contains('hf-wide')), 'no house on Hjem');
  for (const v of ['rum', 'apparater', 'rum:kokken']) { P.ctx.go(v); await row(v); P.ctx.go('hjem'); await until(() => $('#app').classList.contains('hf-wide')); }
  return 'one row after Hjem';
`);
const SCROLL = ev(`${ROW}
  await row('apparater');
  P.scrollTop = 600; P.dispatchEvent(new Event('scroll')); await wait(300);
  must($('#app').classList.contains('bl-scrolled'), 'no bar when scrolled');
  const on = $('.tabs .tab[aria-selected="true"]');
  must(on.getBoundingClientRect().top >= 0 && on.getBoundingClientRect().bottom <= 64, 'the bar is not at the top');
  must(getComputedStyle(on).color !== 'rgb(255, 255, 255)', 'the tabs are still white on the bar');
  return 'the bar';
`);
const ROOM = ev(`${ROW}
  await row('rum:kokken');
  P.scrollTop = 5000; P.dispatchEvent(new Event('scroll')); await wait(400);
  must(!$('#app').classList.contains('bl-scrolled'), 'a bar in a room');
  must(Math.abs($('.r5-top').getBoundingClientRect().top) < 2, 'the room moved: ' + $('.r5-top').getBoundingClientRect().top);
  const bt = $('#brand').getBoundingClientRect().top; must(bt >= 0 && bt < 40, 'the logo row scrolled away: ' + bt);
  return 'the room';
`);
const MEALS = ev(`
  let el; for (let i = 0; i < 60 && !(el = $('hv-middagsro'))?.shadowRoot?.querySelector('.hv-copy'); i++) await wait(100);
  must(el && el.shadowRoot.querySelector('.hv-copy'), 'no title on the street');
  must(el.shadowRoot.querySelector('.hv-copy .hello').textContent === P.ctx.t('Madplan'), 'not Madplan');
  must($('#app').classList.contains('bleed'), 'Madplan is not a page with its own top');
  must($('#hf').hidden, 'the house is over the street');
  const host = el.shadowRoot.querySelector('.hdr-host').getBoundingClientRect();
  must(Math.abs(host.top) < 2 && Math.abs(host.left) < 2 && Math.abs(host.right - P.clientWidth) < 2, 'the street is not from edge to edge: ' + [host.top, host.left, host.right]);
  const h1 = el.shadowRoot.querySelector('.hv-copy .hello').getBoundingClientRect(), me = $('#me').getBoundingClientRect();
  must(h1.top >= me.bottom, 'the title is under the top row');
  return 'Madplan on the street';
`);

const pc = ["--width", "1536", "--height", "864"], tablet = ["--width", "1280", "--height", "800"];
export const runs = [
  ["--mock", "husfront", "--view", "hjem", ...pc, "--eval", AFTER_HOME],
  ["--mock", "husfront", "--view", "hjem", ...tablet, "--dark", "--eval", AFTER_HOME],
  ["--view", "apparater", ...pc, "--eval", SCROLL],
  ["--view", "rum:kokken", ...tablet, "--eval", ROOM],
  ["--view", "madplan", "--mock", "middagsro", "--wait", "1500", ...pc, "--eval", MEALS],
  ["--view", "madplan", "--mock", "middagsro", "--wait", "1500", "--narrow", "--width", "390", "--height", "844", "--eval", MEALS],
];
