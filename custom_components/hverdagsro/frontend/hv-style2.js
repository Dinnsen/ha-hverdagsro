/* Hverdagsro – styles for the panel frame (things the prototype didn't have). */
export default `
[hidden] { display: none !important; }
:host { display: block; height: 100%; height: 100dvh; overflow: hidden auto; -webkit-overflow-scrolling: touch; overscroll-behavior-y: contain; background: var(--bg); }
/* The sky runs up under the phone's status bar, like Home Assistant's own toolbars. */
.hero { box-sizing: content-box; padding-top: env(safe-area-inset-top, 0px); }
.hv-app { min-height: 100%; background: var(--bg); color: var(--ink); }
.hv-loading { display: grid; place-items: center; gap: 12px; padding: 80px 16px; color: var(--muted); font-weight: 600; }
.hv-loading .ic { width: 40px; height: 40px; color: var(--violet); animation: hvpulse 1.4s ease-in-out infinite; }
@keyframes hvpulse { 0%,100% { transform: scale(1); opacity: .6 } 50% { transform: scale(1.12); opacity: 1 } }
.hv-empty { text-align: center; padding: 36px 20px; display: grid; justify-items: center; gap: 8px; }
.hv-empty .ic.big { width: 44px; height: 44px; color: var(--violet); }
.hv-empty h2 { margin: 0; }
.menu-btn { width: 40px; height: 40px; display: grid; place-items: center; padding: 0; }
.menu-btn[hidden] { display: none; }
@media (max-width: 480px) { .hero.compact .mini-title { font-size: 17px; } .hero-top { gap: 6px; } }
.mini-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.av.sm { width: 28px; height: 28px; font-size: 12px; }
.av img { width: 100%; height: 100%; object-fit: cover; border-radius: inherit; }
.tabs[hidden] { display: none; }
.hv-who { max-width: 640px; margin: 24px auto; text-align: center; }
.hv-who .who-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; margin-top: 18px; }
.hv-who .who-grid button { border: 0; background: var(--surface); box-shadow: var(--shadow); border-radius: 22px; padding: 22px 12px; display: grid; justify-items: center; gap: 10px; color: var(--ink); font: 800 17px var(--font-display); cursor: pointer; transition: transform .2s; }
.hv-who .who-grid button:hover { transform: translateY(-3px); }
.hv-who .who-grid .av { width: 64px; height: 64px; font-size: 26px; }
/* 0.32.0 tokens: the room pages' page colour and card shadow, and the five layers' colours (from the prototypes). */
:host { --r5-page: #F3F2F7; --r5-card-shadow: 0 12px 30px -24px rgba(27,23,48,.5);
  --ly-lys: #FFB547; --ly-lyd: #8B6CFF; --ly-tryg: #2FB57A; --ly-luft: #E4572E; --ly-app: #1F64B8;
  --ly-lys-lt: #FFC46B; --ly-lyd-lt: #B9A8FF; --ly-tryg-lt: #6EE7B7; --ly-luft-lt: #FF9B73; --ly-app-lt: #8DB8F2; }
@media (prefers-color-scheme: dark) { :host(:not([data-theme="light"])) { --r5-page: var(--bg); --r5-card-shadow: 0 12px 30px -20px rgba(0,0,0,.75); } }
:host([data-theme="dark"]) { --r5-page: var(--bg); --r5-card-shadow: 0 12px 30px -20px rgba(0,0,0,.75); }
:host([data-look="studio"]) { --r5-page: var(--bg); }
/* A full-bleed page (views.<view>.bleed): the page's own top runs from edge to edge; the logo, menu and profile row
   lies transparent over it (--hv-top is its height); the sky, greeting, timeline and status strip are hidden. The tabs
   stay where they are (at the top on a big screen, at the bottom on a phone). */
.hv-app.bleed { --hv-top: calc(82px + env(safe-area-inset-top, 0px)); display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr; background: var(--r5-page); }
.hv-app.bleed > .tabs { grid-row: 1; grid-column: 1; }
.hv-app.bleed > .hero, .hv-app.bleed > main { grid-row: 2; grid-column: 1; }
.hv-app.bleed > .hero { align-self: start; z-index: 25; height: 82px; background: transparent; overflow: visible; pointer-events: none; transition: none; }
.hv-app.bleed > .hero .hero-top > * { pointer-events: auto; }
.hv-app.bleed > .hero::after, .hv-app.bleed #sky, .hv-app.bleed #clay-top, .hv-app.bleed #waste-hit, .hv-app.bleed .greet, .hv-app.bleed .spacer, .hv-app.bleed .tl-wrap, .hv-app.bleed #status-sec, .hv-app.bleed .mini-title { display: none !important; }
.hv-app.bleed > main { padding: 0 0 40px; max-width: none; min-width: 0; margin: 0; width: 100%; }
.hv-app.bleed > main > .view { min-width: 0; }
@media (max-width: 640px) { .hv-app.bleed > main { padding: 0 0 calc(96px + env(safe-area-inset-bottom, 0px)); } }
/* 0.58.1: on a big screen the tabs lie in the logo row on the page's own top too (as over the house), and become a
   bar of their own once the page is scrolled past its top */
@media (min-width: 861px) {
  .hv-app.bleed > .tabs { grid-row: 2; align-self: start; z-index: 30; margin: 0 300px 0 84px; height: 82px; background: none; border: 0; -webkit-backdrop-filter: none; backdrop-filter: none; pointer-events: none; }
  .hv-app.bleed:has(#menu-btn:not([hidden])):not(.bl-scrolled) > .tabs { margin-left: 136px; }
  .hv-app.bleed > .tabs .wrap { max-width: none; height: 82px; padding: 0; margin: 0; align-items: center; gap: 2px; }
  .hv-app.bleed > .tabs .tab { pointer-events: auto; height: 44px; padding: 0 11px; gap: 7px; border-radius: 14px; font-size: 14px; font-weight: 700; color: rgba(255,255,255,.8); flex: none; }
  .hv-app.bleed > .tabs .tab[aria-selected="true"] { color: #fff; background: rgba(255,255,255,.16); box-shadow: none; }
  .hv-app.bleed.bl-scrolled > .tabs { margin: 0; height: 60px; pointer-events: auto; background: color-mix(in srgb, var(--bg) 92%, transparent); border-bottom: 1px solid var(--line); }
  .hv-app.bleed.bl-scrolled > .tabs .wrap { height: 60px; padding: 0 28px; }
  .hv-app.bleed.bl-scrolled > .tabs .tab { color: var(--muted); } .hv-app.bleed.bl-scrolled > .tabs .tab[aria-selected="true"] { color: var(--ink); background: var(--surface); box-shadow: var(--shadow); }
  .hv-app.bleed > .hero > .wrap { max-width: none; padding: 19px 28px; box-sizing: border-box; }
  .hv-app.bleed .brand .nm, .hv-app.bleed .me .nm { display: none; } .hv-app.bleed .me { padding: 3px; }
  /* a room: the room stays on the left and the top row stays on its dark band while the right column scrolls */
  .hv-app.bleed:has(.r5.wide) > .hero { position: sticky; top: 0; } .hv-app.bleed > main:has(.r5.wide) { padding-bottom: 0; }
}
/* a tablet or a small PC: the tabs without their icons, so all of them fit in the top row */
@media (min-width: 861px) and (max-width: 1399px) {
  .hv-app.bleed:not(.bl-scrolled) > .tabs .tab > svg, .hv-app.hf-wide:not(.hf-scrolled) > .tabs .tab > svg { display: none; }
  .hv-app.bleed:not(.bl-scrolled) > .tabs .tab, .hv-app.hf-wide:not(.hf-scrolled) > .tabs .tab { padding: 0 9px; }
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; } }
`;
