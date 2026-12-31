/* Hverdagsro – Selskab's styles (0.86.0): the cards (py-), the DJ desk, the house's light and the plan's block (pp-).
   No filter or backdrop-filter on large layers (iPhone); the light is gradients and transforms. */
export const css = `
/* ------------------------------------------------ the Selskab card (Hjem) */
.py-card { position: relative; overflow: clip; color: #fff; background: linear-gradient(135deg, color-mix(in srgb, var(--k1) 82%, #1B1530), color-mix(in srgb, var(--k2) 88%, #1B1530)); box-shadow: 0 16px 40px color-mix(in srgb, var(--k2) 28%, transparent); }
.py-card.ny { background: linear-gradient(140deg, #141A46, #1F2A6B 45%, #6B4A0E); box-shadow: inset 0 0 0 1.5px rgba(255,214,107,.55), 0 16px 40px rgba(242,176,30,.22); }
.py-card > *:not(.py-ny) { position: relative; z-index: 1; }
.py-hd { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.py-ic { flex: none; width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: rgba(255,255,255,.2); box-shadow: inset 0 0 0 1px rgba(255,255,255,.3); }
.py-card.ny .py-ic { background: linear-gradient(135deg, #FFE6A8, #F2B01E); color: #1F2A6B; }
.py-ic .ic { width: 24px; height: 24px; }
.py-hdt { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 1px; }
.py-hdt small { font-size: 11.5px; font-weight: 800; letter-spacing: .07em; text-transform: uppercase; opacity: .85; }
.py-hdt b { font-family: var(--font-display, inherit); font-size: 22px; font-weight: 800; letter-spacing: -.4px; line-height: 1.15; }
.py-hdt span { font-size: 13px; font-weight: 600; opacity: .9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.py-scs { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; padding: 5px; border-radius: 18px; background: rgba(0,0,0,.18); margin-bottom: 10px; }
.py-scb { border: 0; border-radius: 14px; min-height: 64px; padding: 6px 2px; background: transparent; color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; font: 800 12px var(--font-body, inherit); cursor: pointer; }
.py-scb span { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: linear-gradient(150deg, var(--a), var(--b)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.4); }
.py-scb span .ic { width: 18px; height: 18px; }
.py-scb.on { background: #fff; color: var(--b); box-shadow: 0 6px 16px rgba(0,0,0,.2); }
.py-scs.sm .py-scb { min-height: 52px; font-size: 11px; }
.py-tl { display: flex; flex-direction: column; padding: 6px 8px; border-radius: 16px; background: rgba(0,0,0,.2); overflow: auto; overscroll-behavior: contain; }
.py-st { display: grid; grid-template-columns: 44px 14px minmax(0,1fr) auto; align-items: center; gap: 8px; min-height: 38px; padding: 0 6px; border: 0; border-radius: 11px; background: none; color: #fff; font: 700 13.5px var(--font-body, inherit); text-align: left; cursor: pointer; }
.py-st time { font-weight: 800; opacity: .85; }
.py-st span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.py-st u { text-decoration: none; font-size: 10.5px; font-weight: 800; padding: 3px 7px; border-radius: 8px; background: linear-gradient(135deg, var(--a), var(--b)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.3); }
.py-dot { width: 10px; height: 10px; border-radius: 50%; background: rgba(255,255,255,.35); justify-self: center; }
.py-st.done { opacity: .55; }
.py-st.now { background: rgba(255,255,255,.16); }
.py-st.now .py-dot { background: #fff; box-shadow: 0 0 0 4px rgba(255,255,255,.25); }
.py-st.sel:not(.now) { background: rgba(255,255,255,.1); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.35); }
.py-say { font-style: normal; color: #FFE6A8; }
.py-sel { margin-top: 10px; padding: 12px; border-radius: 18px; background: rgba(0,0,0,.22); display: flex; flex-direction: column; gap: 6px; }
.py-selh { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.py-selh time { font-family: var(--font-display, inherit); font-size: 19px; font-weight: 800; }
.py-state { font-size: 11px; font-weight: 900; letter-spacing: .08em; text-transform: uppercase; padding: 4px 8px; border-radius: 8px; background: rgba(255,255,255,.16); }
.py-state.on { background: #fff; color: #1B1530; }
.py-sc { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 800; padding: 3px 9px 3px 5px; border-radius: 9px; background: linear-gradient(135deg, var(--a), var(--b)); }
.py-sc .ic { width: 14px; height: 14px; }
.py-tag { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 700; opacity: .9; }
.py-tag .ic { width: 13px; height: 13px; }
.py-selt { font-family: var(--font-display, inherit); font-size: 18px; font-weight: 800; letter-spacing: -.3px; }
.py-sell { font-size: 13.5px; line-height: 1.4; opacity: .9; }
.py-dishes { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; margin-top: 4px; }
.py-dishes.big { grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }
.py-dish { position: relative; margin: 0; border-radius: 14px; overflow: hidden; background: rgba(255,255,255,.1); }
.py-dish img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; background: #F3EEE6; }
.py-dish figcaption { padding: 7px 9px 9px; display: flex; flex-direction: column; gap: 1px; }
.py-dish small { font-size: 10px; font-weight: 900; letter-spacing: .1em; text-transform: uppercase; opacity: .75; }
.py-dish b { font-size: 13.5px; font-weight: 800; }
.py-dish span { font-size: 11.5px; line-height: 1.35; opacity: .85; }
.py-ai.sm { position: absolute; right: 6px; top: 6px; width: 30px; height: 30px; border: 0; border-radius: 10px; background: rgba(27,21,48,.7); color: #FFE6A8; font-size: 14px; cursor: pointer; }
.py-acts, .py-foot { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.py-foot { margin-top: 12px; }
.py-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 14px; border: 0; border-radius: 12px; background: #fff; color: #1B1530; font: 800 13.5px var(--font-body, inherit); cursor: pointer; }
.py-btn .ic { width: 16px; height: 16px; }
.py-btn.ghost { background: rgba(255,255,255,.16); color: #fff; box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); }
.py-btn.ghost.on { background: rgba(255,255,255,.95); color: #6E4AFF; }
.py-btn.ai { background: linear-gradient(135deg, #FFE6A8, #FFB54D); color: #3A2206; }
.py-gn { display: grid; grid-template-columns: 40px minmax(0,1fr) auto auto; align-items: center; gap: 10px; padding: 10px 12px; margin-bottom: 10px; border-radius: 16px; background: rgba(255,255,255,.14); }
.py-gn > span { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: rgba(0,0,0,.2); }
.py-gn div { display: flex; flex-direction: column; min-width: 0; }
.py-gn small { font-size: 12px; opacity: .85; }
@media (max-width: 520px) { .py-gn { grid-template-columns: 40px minmax(0,1fr); } .py-gn .py-btn { grid-column: span 1; justify-content: center; } }
.py-speak { display: grid; grid-template-columns: 44px minmax(0,1fr); gap: 4px 12px; align-items: start; padding: 12px; margin-bottom: 10px; border-radius: 16px; background: rgba(27,21,48,.55); color: #fff; box-shadow: inset 0 0 0 1px rgba(255,230,168,.35); }
.py-speak p { margin: 0; font-size: 14px; line-height: 1.45; }
.py-mic { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; position: relative; background: linear-gradient(135deg, #FFE6A8, #FFB54D); color: #3A2206; }
.py-mic i { position: absolute; inset: -4px; border-radius: 17px; border: 2px solid rgba(255,214,107,.6); animation: pyRing 1.8s ease-out infinite; }
.py-mic i:nth-child(3) { animation-delay: .6s; } .py-mic i:nth-child(4) { animation-delay: 1.2s; }
@keyframes pyRing { from { transform: scale(.9); opacity: .9; } to { transform: scale(1.35); opacity: 0; } }
.py-spb { grid-column: 2; display: flex; gap: 6px; }
.py-spb button { display: inline-flex; align-items: center; gap: 5px; height: 32px; padding: 0 11px; border: 0; border-radius: 10px; background: rgba(255,255,255,.14); color: #fff; font: 800 12.5px var(--font-body, inherit); cursor: pointer; }
.py-spb .ic { width: 14px; height: 14px; }
.py-toast { position: fixed; left: 50%; bottom: calc(96px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 60; display: flex; align-items: center; gap: 12px; padding: 10px 10px 10px 16px; border-radius: 16px; background: #1B1530; color: #fff; font: 700 14px var(--font-body, inherit); box-shadow: 0 14px 34px rgba(0,0,0,.35); }
.py-toast button { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border: 0; border-radius: 10px; background: #EEEAFF; color: #3B2A9E; font: 800 13px var(--font-body, inherit); cursor: pointer; }
.py-toast .ic { width: 15px; height: 15px; }
/* New Year: stars and slow fireworks */
.py-ny { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 0; }
.py-stars i { position: absolute; width: 3px; height: 3px; border-radius: 50%; background: #FFF3D6; box-shadow: 0 0 6px 1px rgba(255,214,107,.8); opacity: .25; animation: pyTw 5s ease-in-out infinite; }
@keyframes pyTw { 0%,100% { opacity: .2; } 50% { opacity: 1; } }
.py-ny > b { position: absolute; width: 0; height: 0; animation: pyBurst 7.4s ease-out infinite; opacity: 0; }
.py-ny > b s { position: absolute; left: -2px; top: -2px; width: 4px; height: 4px; border-radius: 50%; background: var(--c); box-shadow: 0 0 8px 2px var(--c); text-decoration: none; }
.py-ny > b s:nth-child(1) { --r: 0deg; } .py-ny > b s:nth-child(2) { --r: 36deg; } .py-ny > b s:nth-child(3) { --r: 72deg; } .py-ny > b s:nth-child(4) { --r: 108deg; } .py-ny > b s:nth-child(5) { --r: 144deg; }
.py-ny > b s:nth-child(6) { --r: 180deg; } .py-ny > b s:nth-child(7) { --r: 216deg; } .py-ny > b s:nth-child(8) { --r: 252deg; } .py-ny > b s:nth-child(9) { --r: 288deg; } .py-ny > b s:nth-child(10) { --r: 324deg; }
.py-ny > b s { transform: rotate(var(--r)) translateY(calc(var(--k, 0) * -46px)); animation: pyRay 7.4s ease-out infinite; animation-delay: inherit; }
@keyframes pyBurst { 0%, 4% { opacity: 0; } 6% { opacity: 1; } 22% { opacity: 1; } 32%, 100% { opacity: 0; } }
@keyframes pyRay { 0%, 5% { transform: rotate(var(--r)) translateY(0) scale(.4); } 26% { transform: rotate(var(--r)) translateY(-46px) scale(1); } 32%, 100% { transform: rotate(var(--r)) translateY(-52px) scale(.3); } }
/* the countdown */
.py-cd { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 10px 18px 12px; border-radius: 22px; background: linear-gradient(160deg, rgba(31,42,107,.92), rgba(107,74,14,.9)); color: #fff; box-shadow: inset 0 0 0 1.5px rgba(255,214,107,.55), 0 0 40px rgba(255,190,80,.22); position: relative; overflow: hidden; }
.py-cd small { font-size: 11px; font-weight: 900; letter-spacing: .22em; text-transform: uppercase; color: #FFE6A8; }
.py-cdt { display: flex; gap: 8px; }
.py-cdt span { display: flex; flex-direction: column; align-items: center; min-width: 54px; padding: 6px 4px 4px; border-radius: 12px; background: rgba(0,0,0,.28); box-shadow: inset 0 0 0 1px rgba(255,214,107,.28); }
.py-cdt b { font-family: var(--font-display, inherit); font-size: 30px; font-weight: 800; line-height: 1; }
.py-cdt em { font-style: normal; font-size: 10px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; opacity: .8; }
.py-cdbig { font-family: var(--font-display, inherit); font-size: 88px; font-weight: 800; line-height: 1; color: #FFE6A8; text-shadow: 0 0 30px rgba(255,190,80,.6); animation: pyPop 1s ease-out infinite; }
@keyframes pyPop { from { transform: scale(1.15); } to { transform: scale(1); } }
.py-cdbar { display: block; width: 100%; height: 4px; border-radius: 2px; background: rgba(255,255,255,.2); overflow: hidden; }
.py-cdbar i { display: block; height: 100%; background: linear-gradient(90deg, #FFD66B, #FF8FD8); }
.py-spk i { position: absolute; width: 4px; height: 4px; border-radius: 50%; background: #FFE6A8; animation: pyTw 2.4s ease-in-out infinite; }
.py-spk i:nth-child(1) { left: 10%; top: 20%; } .py-spk i:nth-child(2) { right: 12%; top: 30%; animation-delay: .8s; } .py-spk i:nth-child(3) { left: 50%; bottom: 14%; animation-delay: 1.6s; }
.py-cd.sm { padding: 6px 10px 8px; border-radius: 16px; gap: 4px; flex: none; }
.py-cd.sm .py-cdt span { min-width: 38px; padding: 4px 2px 3px; }
.py-cd.sm .py-cdt b { font-size: 20px; }
.py-cd.sm .py-cdbig { font-size: 40px; }
.py-hd .py-cd.sm { margin-left: auto; }
@media (max-width: 520px) { .py-hd { flex-wrap: wrap; } .py-hd .py-cd.sm { margin-left: 0; width: 100%; } }
/* ------------------------------------------------ the DJ desk */
.py-desk { --deck: #15141B; color: #F2F0FA; }
.py-desk.page, .py-desk.card { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 22px; background: linear-gradient(180deg, #1B1A22, #0E0E13); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07), inset 0 1px 0 rgba(255,255,255,.08), 0 18px 38px rgba(0,0,0,.4); }
.py-dks { display: grid; grid-template-columns: minmax(0,1fr) 92px minmax(0,1fr); gap: 10px; align-items: start; }
.py-dk { display: flex; flex-direction: column; align-items: center; gap: 8px; min-width: 0; }
.py-scr { width: 100%; display: flex; flex-direction: column; gap: 2px; padding: 7px 8px; border-radius: 8px; background: #04050A; box-shadow: inset 0 0 0 1.5px #2E2D35; }
.py-scr b { font-size: 12.5px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.py-scr small { font-size: 10.5px; font-weight: 700; color: #8F89B0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.py-scr em { font-style: normal; font-size: 12px; font-weight: 800; }
.py-tag2 { align-self: flex-start; font-size: 9px; font-weight: 900; letter-spacing: .08em; padding: 2px 6px; border-radius: 4px; background: #2ED47A; color: #05120A; }
.py-tag2.in { background: #FFC53D; color: #1F1600; }
.py-wv { display: block; height: 18px; margin-top: 3px; border-radius: 3px; background: repeating-linear-gradient(90deg, #6AD1FF 0 2px, transparent 2px 4px) 0 50% / 200% 60% no-repeat, #090A10; }
.py-wv.run { animation: pyWv 6s linear infinite; }
@keyframes pyWv { to { background-position: -100% 50%, 0 0; } }
.py-jog { position: relative; width: 100%; max-width: 132px; aspect-ratio: 1; border-radius: 50%; background: radial-gradient(circle, #2A2934 0 58%, #0B0B10 59% 100%); box-shadow: 0 6px 14px rgba(0,0,0,.6), inset 0 0 0 2px #34333D; }
.py-ring { position: absolute; inset: 4%; border-radius: 50%; background: repeating-conic-gradient(#3B3946 0 3deg, transparent 3deg 9deg); }
.py-jog.spin .py-ring { background: repeating-conic-gradient(#FFB020 0 3deg, transparent 3deg 9deg); }
.py-plat { position: absolute; inset: 18%; border-radius: 50%; background: conic-gradient(from 0deg, #1C1B24, #3A3846, #1C1B24, #3A3846, #1C1B24); }
.py-plat::after { content: ""; position: absolute; left: 48%; top: 4%; width: 4%; height: 22%; border-radius: 2px; background: #F0EEF6; }
.py-jog.spin .py-plat { animation: pySpin 1.8s linear infinite; }
.py-desk.paused .py-plat, .py-desk.paused .py-wv { animation-play-state: paused !important; }
@keyframes pySpin { to { transform: rotate(360deg); } }
.py-hub { position: absolute; inset: 44%; border-radius: 50%; background: #0B0B10; box-shadow: inset 0 0 0 2px #4A4856; }
.py-mx { display: flex; flex-direction: column; align-items: center; gap: 10px; padding-top: 6px; }
.py-vu { display: flex; gap: 4px; height: 86px; }
.py-vu > i { width: 8px; height: 100%; border-radius: 3px; background: #08080B; box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); position: relative; overflow: hidden; }
.py-vu b { position: absolute; left: 0; right: 0; bottom: 0; height: 12%; background: linear-gradient(0deg, #2ED47A 0 60%, #FFC53D 60% 82%, #FF4F4F 82%); background-size: 100% 86px; background-position: bottom; }
.py-vu.on b { animation: pyVu .42s ease-in-out infinite alternate; }
.py-vu.on > i:nth-child(2) b { animation-duration: .37s; animation-delay: -.2s; }
@keyframes pyVu { from { height: 28%; } to { height: 88%; } }
.py-pp { display: flex; gap: 4px; }
.py-pp button { width: 32px; height: 32px; border: 0; border-radius: 10px; display: grid; place-items: center; background: #1A1920; color: #fff; cursor: pointer; padding: 0; box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
.py-pp button.pp { background: #2ED47A; color: #05120A; }
.py-pp .ic { width: 15px; height: 15px; }
.py-fader { display: grid; grid-template-columns: auto minmax(0,1fr) 30px; align-items: center; gap: 10px; padding: 0 4px; }
.py-fader small { font-size: 10px; font-weight: 900; letter-spacing: .1em; text-transform: uppercase; color: #B9A6FF; }
.py-fader input { -webkit-appearance: none; appearance: none; height: 8px; border-radius: 4px; background: linear-gradient(90deg, #B9A6FF var(--v), #08080B var(--v)); box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); }
.py-fader input::-webkit-slider-thumb { -webkit-appearance: none; width: 18px; height: 26px; border-radius: 4px; background: linear-gradient(#F0EEF6, #8F8C9C); }
.py-fader input::-moz-range-thumb { width: 18px; height: 26px; border: 0; border-radius: 4px; background: linear-gradient(#F0EEF6, #8F8C9C); }
.py-fader b { font-size: 12px; text-align: right; }
.py-lights { display: flex; flex-direction: column; gap: 6px; }
.py-lights small { font-size: 10px; font-weight: 900; letter-spacing: .1em; text-transform: uppercase; color: #B9A6FF; text-align: center; }
.py-lights div { display: grid; grid-template-columns: repeat(6, minmax(0,1fr)); gap: 5px; }
.py-lights button { height: 32px; border: 0; border-radius: 9px; background: #1A1920; color: #D9D5EA; font: 800 12px var(--font-body, inherit); cursor: pointer; box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
.py-lights button.on { background: linear-gradient(135deg, #FF4FD8, #6E4AFF); color: #fff; }
.py-desk.mini { position: relative; display: flex; align-items: center; justify-content: center; gap: 3px; width: 100%; padding: 4px 4px 14px; }
.py-desk.mini .py-jog { max-width: 52px; flex: 1; }
.py-desk.mini .py-vu { height: 40px; gap: 2px; } .py-desk.mini .py-vu > i { width: 5px; } .py-desk.mini .py-vu b { background-size: 100% 40px; }
.py-xf { position: absolute; left: 30%; right: 30%; bottom: 4px; height: 4px; border-radius: 2px; background: #08080B; box-shadow: inset 0 0 0 1px rgba(255,255,255,.12); }
.py-xf b { position: absolute; top: -4px; width: 10px; height: 12px; margin-left: -5px; border-radius: 2px; background: linear-gradient(#F0EEF6, #8F8C9C); }
.py-desk.card { height: 100%; box-sizing: border-box; }
.py-desk.card .py-jog { max-width: 112px; }
.py-mucard { padding: 0; background: none; box-shadow: none; }
@media (max-width: 520px) { .py-dks { grid-template-columns: minmax(0,1fr) 62px minmax(0,1fr); gap: 6px; } .py-vu { height: 70px; } .py-lights div { grid-template-columns: repeat(3, minmax(0,1fr)); } .py-pp { flex-direction: column; } }
/* ------------------------------------------------ Køkkenskærmen */
.py-kimg { width: 72px; height: 54px; border-radius: 12px; object-fit: cover; background: #F3EEE6; }
.py-kic { width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; background: linear-gradient(150deg, var(--a), var(--b)); color: #fff; }
.py-kic .ic { width: 28px; height: 28px; }
.py-kart { width: 84px; height: 84px; border-radius: 50%; object-fit: cover; background: #F3EEE6; box-shadow: 0 6px 16px rgba(0,0,0,.35); }
.py-kic.big { width: 76px; height: 76px; border-radius: 22px; }
.py-kic.big .ic { width: 40px; height: 40px; }
.kl-art .py-desk.mini { padding-bottom: 16px; }
.kl-art .py-desk.mini .py-jog { max-width: 56px; }
.py-ksub { font-size: 12px; font-weight: 700; opacity: .8; }
.py-kbig { position: absolute; inset: 52px 14px 14px; overflow: auto; color: #fff; display: flex; flex-direction: column; gap: 10px; }
.py-kbig .py-sel { margin-top: 0; }
.py-kmore { display: flex; flex-direction: column; gap: 10px; }
.py-knext { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 0 10px; padding: 10px 12px; border-radius: 14px; background: rgba(255,255,255,.1); }
.py-knext small { grid-column: 1 / -1; font-size: 10.5px; font-weight: 900; letter-spacing: .1em; text-transform: uppercase; opacity: .7; }
.py-knext b { font-size: 16px; }
.py-kl { position: relative; display: grid; grid-template-columns: 44px minmax(0,1fr); gap: 2px 12px; align-items: center; width: 330px; max-width: 100%; margin-top: 12px; padding: 11px 14px 13px 11px; border: 0; border-radius: 20px; text-align: left; color: #fff; font: inherit; cursor: pointer; background: linear-gradient(135deg, color-mix(in srgb, var(--k1) 85%, #141026), color-mix(in srgb, var(--k2) 85%, #141026)); box-shadow: 0 14px 34px rgba(0,0,0,.35), inset 0 0 0 1.5px rgba(255,255,255,.22); }
.py-kl.ny { background: linear-gradient(135deg, rgba(31,42,107,.92), rgba(122,84,14,.9)); box-shadow: 0 14px 34px rgba(0,0,0,.4), inset 0 0 0 1.5px rgba(255,214,107,.55); }
.kk-clock .py-kl span, .kk-clock .py-kl b, .kk-clock .py-kl small { all: unset; }
.kk-clock .py-kl .py-kli { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; background: rgba(255,255,255,.2); color: #fff; }
.kk-clock .py-kl.ny .py-kli { background: linear-gradient(135deg, #FFE6A8, #F2B01E); color: #1F2A6B; }
.py-kli .ic { width: 24px; height: 24px; }
.kk-clock .py-kl .py-klt { display: flex; flex-direction: column; min-width: 0; }
.kk-clock .py-kl .py-klt small { font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: rgba(255,255,255,.8); }
.kk-clock .py-kl .py-klt b { font-family: var(--font-display, inherit); font-size: 22px; font-weight: 800; letter-spacing: -.4px; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kk-clock .py-kl .py-klt span { font-size: 12.5px; font-weight: 700; color: rgba(255,255,255,.85); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.py-klp { grid-column: 1 / -1; display: block; height: 4px; border-radius: 2px; margin-top: 6px; background: rgba(255,255,255,.2); overflow: hidden; }
.py-klp i { display: block; height: 100%; background: #fff; }
.py-kl.ny .py-klp i { background: linear-gradient(90deg, #FFD66B, #FF8FD8); }
.py-cd.kk { position: absolute; left: 50%; top: 6px; transform: translateX(-50%); z-index: 2; transition: transform .6s, top .6s; }
.py-cd.kk.near { top: 60px; transform: translateX(-50%) scale(1.3); }
.py-cd.kk.last { top: 120px; transform: translateX(-50%) scale(1.2); }
/* the house's light: behind the cards (kk-ui is above) */
.py-kfx { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 0; }
.kk:has(.py-kfx.party, .py-kfx.ny) .kk-ui { position: absolute; z-index: 2; }
.py-kfx.ny { background: radial-gradient(ellipse at 50% 0%, rgba(31,42,107,.35), transparent 60%); }
.py-kfx .py-ny { z-index: 0; }
.py-kfx .py-ny > b s { width: 6px; height: 6px; }
.py-lasers i { position: absolute; bottom: -10%; width: 3px; height: 120%; transform-origin: 50% 100%; transform: rotate(var(--r, 0deg)); background: linear-gradient(0deg, var(--c), transparent 90%); opacity: .5; animation: pyLaser 7s ease-in-out infinite alternate; }
.py-lasers i:nth-child(1) { --r: 24deg; } .py-lasers i:nth-child(2) { --r: 10deg; } .py-lasers i:nth-child(3) { --r: -10deg; } .py-lasers i:nth-child(4) { --r: -24deg; }
@keyframes pyLaser { from { transform: rotate(-28deg); } to { transform: rotate(28deg); } }
.py-ball { position: absolute; left: 50%; top: 18px; width: 96px; height: 96px; margin-left: -48px; }
.py-bstr { position: absolute; left: 50%; top: -40px; width: 2px; height: 40px; background: rgba(255,255,255,.5); }
.py-bg { position: absolute; inset: 0; border-radius: 50%; overflow: hidden; background: radial-gradient(circle at 35% 30%, #F6F4FF, #A9A3C4 45%, #3B3755 100%); box-shadow: 0 0 40px rgba(255,255,255,.35); }
.py-bg::after { content: ""; position: absolute; inset: 0; border-radius: 50%; background: radial-gradient(circle at 34% 28%, rgba(255,255,255,.55), transparent 32%), radial-gradient(circle at 50% 50%, transparent 55%, rgba(20,16,40,.65) 100%); }
.py-bg i { position: absolute; left: 50%; height: 12%; margin-top: -6%; transform: translateX(-50%); border-radius: 2px; background: repeating-linear-gradient(90deg, rgba(255,255,255,.85) 0 6px, rgba(60,55,90,.6) 6px 8px, rgba(200,196,230,.7) 8px 14px, rgba(60,55,90,.6) 14px 16px) 0 0 / 32px 100%; animation: pyFacets linear infinite; }
@keyframes pyFacets { to { background-position: -32px 0; } }
.py-spots i { position: absolute; left: 0; width: 26px; height: 26px; border-radius: 50%; background: radial-gradient(circle, var(--c), transparent 70%); opacity: .7; animation: pySpot 9s linear infinite; }
@keyframes pySpot { from { transform: translateX(105vw); } to { transform: translateX(-10vw); } }
/* the countdown step (0.91.8): big tabular digits in the card's own colours; the last ten seconds one number at a
   time with a gentle scale (two keyframes taken in turn, so only a class changes), at 0 the year's greeting */
.py-scd { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-width: 0; padding: 12px 14px; border-radius: 18px; background: rgba(0,0,0,.22); box-shadow: inset 0 0 0 1px rgba(255,255,255,.14); color: #fff; text-align: center; overflow: hidden; }
.py-scd-e { font-size: 11px; font-weight: 900; line-height: 16px; letter-spacing: .1em; text-transform: uppercase; color: rgba(255,255,255,.75); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.py-scd-v { display: block; font-family: var(--font-display, inherit); font-size: 44px; font-weight: 800; line-height: 1.05; letter-spacing: -.02em; font-variant-numeric: tabular-nums; color: #FFE6A8; white-space: nowrap; }
.py-scd-u { font-size: 13px; font-weight: 700; line-height: 18px; color: rgba(255,255,255,.82); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.py-scd.last .py-scd-v { font-size: 1.7em; }
.py-scd.last.t0 .py-scd-v { animation: pyScdA .9s ease-out both; }
.py-scd.last.t1 .py-scd-v { animation: pyScdB .9s ease-out both; }
.py-scd.done .py-scd-v { white-space: normal; font-size: 34px; letter-spacing: -.01em; }
.py-scd.done .py-scd-u { visibility: hidden; }
.py-scd.done .py-scd-e { display: none; }
@keyframes pyScdA { from { transform: scale(1.35); opacity: .35; } 40% { opacity: 1; } to { transform: scale(1); opacity: 1; } }
@keyframes pyScdB { from { transform: scale(1.35); opacity: .35; } 40% { opacity: 1; } to { transform: scale(1); opacity: 1; } }
/* the kitchen's big card: the countdown fills the body between the head and the line at the bottom */
.kkp-b > .py-scd.scd-kk { flex: 1; min-height: 0; gap: 6px; background: rgba(0,0,0,.2); }
.py-scd.scd-kk { padding: 8px 12px; gap: 2px; }
.py-scd.scd-kk:not(.pv) .py-scd-e { display: none; }
.py-scd.scd-kk .py-scd-e { font-size: 12px; letter-spacing: .14em; }
.py-scd.scd-kk .py-scd-v { font-size: clamp(48px, min(9vw, 13vh), 128px); color: #fff; text-shadow: 0 4px 24px color-mix(in srgb, var(--c1, #FFD66B) 55%, transparent); }
.py-scd.scd-kk.last .py-scd-v { font-size: clamp(64px, min(13vw, 17vh), 170px); line-height: .9; }
.py-scd.scd-kk.done .py-scd-v { font-size: clamp(34px, min(5vw, 8vh), 72px); line-height: 1.05; }
.py-scd.scd-kk .py-scd-u { font-size: 16px; }
/* the popup's step box and the phone's card */
.py-scd.scd-pop { margin-top: 12px; }
.py-scd.scd-pop .py-scd-v { font-size: 64px; }
.py-scd.scd-ph { margin-top: 12px; }
.py-scd.scd-ph .py-scd-v { font-size: 52px; }
@media (prefers-reduced-motion: reduce) { .py-spots { display: none; } .py-ny > b, .py-lasers i, .py-bg i, .py-spots i, .py-jog.spin .py-plat, .py-vu.on b, .py-cdbig, .py-scd-v { animation: none !important; } }
/* the popup */
.py-pop { display: grid; grid-template-columns: minmax(0, 420px) minmax(0, 1fr); gap: 16px; color: #F3F1FA; position: relative; }
.py-pl, .py-pr { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.py-plh { display: flex; gap: 8px; }
.py-wifi { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 12px; border: 0; border-radius: 11px; background: rgba(255,255,255,.12); color: #fff; font: 800 13px var(--font-body, inherit); cursor: pointer; }
.py-wifi .ic { width: 16px; height: 16px; }
.py-qr { position: absolute; right: 0; top: 0; z-index: 3; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 12px; border-radius: 18px; background: #fff; color: #1B1530; box-shadow: 0 20px 40px rgba(0,0,0,.4); }
.py-qr img { width: 220px; height: 220px; object-fit: contain; }
.py-q { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 12px; border-radius: 14px; background: rgba(255,255,255,.1); }
.py-q input { flex: 1; min-width: 0; border: 0; background: none; color: inherit; font: 700 15px var(--font-body, inherit); outline: none; }
.py-hits { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 6px; }
.py-hit { display: grid; grid-template-columns: 40px minmax(0,1fr) 20px; grid-template-rows: auto auto; gap: 0 10px; align-items: center; padding: 6px; border: 0; border-radius: 12px; background: rgba(255,255,255,.08); color: #fff; text-align: left; font: inherit; cursor: pointer; }
.py-hit img, .py-hit > span { grid-row: span 2; width: 40px; height: 40px; border-radius: 8px; object-fit: cover; display: grid; place-items: center; background: rgba(255,255,255,.1); }
.py-hit b { font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.py-hit small { font-size: 11px; opacity: .7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.py-hit > .ic { grid-row: 1 / span 2; grid-column: 3; width: 16px; height: 16px; }
.py-pop .py-tl, .py-pop .py-sel { background: rgba(255,255,255,.07); }
@media (max-width: 900px) { .py-pop { grid-template-columns: 1fr; } }
/* ------------------------------------------------ Planlægger: the Selskab block (0.87.0) */
.pn-blk.pn-b-party { padding: 0; background: transparent; }
.pn-party .pp { display: flex; flex-direction: column; gap: 0; overflow: hidden; border-radius: 22px; background: var(--surface); box-shadow: 0 1px 2px rgba(27,21,48,.06), 0 8px 24px rgba(27,21,48,.06); }
.pp-h { display: grid; grid-template-columns: 44px minmax(0,1fr) auto; gap: 2px 12px; align-items: center; padding: 14px; color: #fff; background: linear-gradient(135deg, var(--a, #8B6CFF), var(--b, #C2415F)); }
.pp-h .pp-ic { grid-row: span 2; width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; background: rgba(255,255,255,.22); }
.pp-h .pp-ic .ic { width: 24px; height: 24px; }
.pp-h > b { font-family: var(--font-display, inherit); font-size: 20px; font-weight: 800; letter-spacing: -.3px; }
.pp-h > small { grid-column: 2; font-size: 12.5px; font-weight: 700; opacity: .92; }
.pp-go { grid-row: 1 / span 2; grid-column: 3; display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 14px; border: 0; border-radius: 12px; background: #fff; color: #1B1530; font: 800 13.5px var(--font-body, inherit); cursor: pointer; }
.pp-go .ic { width: 15px; height: 15px; }
.pp-meta { display: flex; flex-wrap: wrap; gap: 6px; padding: 10px 14px 0; }
.pp-mt, .pp-meta .pp-chip { display: inline-flex; align-items: center; gap: 5px; height: 32px; padding: 0 10px; border: 0; border-radius: 16px; background: var(--surface-2); color: var(--ink); font: 800 12.5px var(--font-body, inherit); box-shadow: none; cursor: pointer; }
.pp-mt .ic { width: 14px; height: 14px; }
.pp-mt input { width: 4.4em; height: 28px; border: 0; background: none; color: var(--ink); font: 800 13px var(--font-body, inherit); color-scheme: light dark; padding: 0; }
.pp-mt input::-webkit-calendar-picker-indicator { display: none; }
.pp-mt.on, .pp-meta .pp-chip.on { background: color-mix(in srgb, var(--violet, #6E4AFF) 16%, transparent); color: var(--violet, #6E4AFF); }
span.pp-mt { cursor: default; }
.pp-lab { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 14px 14px 4px; font-size: 12px; font-weight: 900; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.pp-lab small, .pp-lk { font-size: 12.5px; letter-spacing: 0; text-transform: none; font-weight: 800; color: var(--violet, #6E4AFF); }
.pp-lk { border: 0; background: none; padding: 4px 0; cursor: pointer; font-family: inherit; }
.pp-tl { display: flex; flex-direction: column; padding: 0 8px 4px; }
.pp-st { display: grid; grid-template-columns: 46px 10px minmax(0,1fr) auto auto; gap: 10px; align-items: center; min-height: 46px; padding: 4px 8px; border: 0; border-radius: 12px; background: none; color: var(--ink); font: 700 14.5px var(--font-body, inherit); text-align: left; }
button.pp-st { cursor: pointer; }
button.pp-st:hover { background: var(--surface-2); }
.pp-st + .pp-st { box-shadow: 0 -1px 0 var(--line); }
.pp-st time { font-weight: 800; color: var(--muted); }
.pp-d { width: 10px; height: 10px; border-radius: 50%; background: linear-gradient(135deg, var(--a), var(--b)); }
.pp-sn { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pp-sn small { display: block; font-size: 12px; font-weight: 600; color: var(--muted); overflow: hidden; text-overflow: ellipsis; }
.pp-fl { display: flex; align-items: center; gap: 5px; color: var(--muted); }
.pp-fl .ic { width: 15px; height: 15px; }
.pp-fl em { font-style: normal; color: #C8941A; font-size: 14px; }
.pp-st u { text-decoration: none; font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 8px; color: #fff; background: linear-gradient(135deg, var(--a), var(--b)); }
.pp-add { display: flex; align-items: center; gap: 8px; margin: 2px 14px 4px; height: 42px; padding: 0 12px; border: 0; border-radius: 12px; background: var(--surface-2); color: var(--muted); font: 700 14px var(--font-body, inherit); cursor: pointer; }
.pp-add .ic { width: 16px; height: 16px; }
.pp-menu { display: flex; gap: 10px; padding: 4px 14px 14px; overflow-x: auto; scrollbar-width: none; }
.pp-dc { flex: 0 0 132px; display: flex; flex-direction: column; padding: 0; border: 0; border-radius: 14px; overflow: hidden; background: var(--surface-2); color: var(--ink); text-align: left; font: inherit; }
button.pp-dc { cursor: pointer; }
.pp-dc img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; background: #F3EEE6; }
.pp-dc span { padding: 7px 9px 9px; min-width: 0; }
.pp-dc small { display: block; font-size: 10px; font-weight: 900; letter-spacing: .1em; text-transform: uppercase; color: var(--muted); }
.pp-dc b { display: block; font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pp-dc.new { align-items: center; justify-content: center; gap: 6px; min-height: 140px; background: none; box-shadow: inset 0 0 0 1.5px var(--line); color: var(--muted); font-weight: 800; font-size: 13px; }
.pp-dc.new .ic { width: 18px; height: 18px; }
.pp-set { display: flex; align-items: center; gap: 12px; margin: 0 14px 14px; padding: 12px; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); text-align: left; font: 600 14px var(--font-body, inherit); cursor: pointer; }
.pp-set > .ic { width: 20px; height: 20px; flex: none; }
.pp-set > .ic:last-child, .pp-srow > .ic { width: 16px; height: 16px; transform: rotate(-90deg); color: var(--muted); }
.pp-set span { flex: 1; min-width: 0; } .pp-set b { display: block; font-weight: 800; } .pp-set small { color: var(--muted); font-size: 12.5px; }
.pp-pick { display: grid; grid-template-columns: 40px minmax(0,1fr); gap: 0 10px; align-items: center; padding: 14px 14px 10px; }
.pp-pick .pp-ic { grid-row: span 2; width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: var(--surface-2); }
.pp-pick small { color: var(--muted); font-weight: 600; font-size: 12.5px; }
.pp-tpls { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; padding: 0 14px 14px; }
.pp-tpl { display: grid; grid-template-columns: 40px minmax(0,1fr); gap: 2px 10px; align-items: center; padding: 12px; border: 0; border-radius: 16px; color: #fff; text-align: left; font: inherit; cursor: pointer; background: linear-gradient(135deg, var(--a), var(--b)); }
.pp-tpl span { grid-row: span 2; width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: rgba(255,255,255,.22); }
.pp-tpl b { font-size: 15px; } .pp-tpl small { font-size: 11.5px; opacity: .9; }
/* chips (also in the sheets and Planlægger › Selskab) */
.pp-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.pp-chip { display: inline-flex; align-items: center; gap: 5px; height: 32px; padding: 0 12px; border: 0; border-radius: 16px; background: var(--surface-2); color: var(--muted); font: 800 13px var(--font-body, inherit); cursor: pointer; }
.pp-chip.on { background: color-mix(in srgb, var(--violet, #6E4AFF) 16%, transparent); color: var(--violet, #6E4AFF); }
.pp-chip .ic { width: 14px; height: 14px; }
.pp-cplus { width: 36px; padding: 0; justify-content: center; }
.pp-cin { width: 150px; height: 32px; border: 0; border-radius: 16px; padding: 0 12px; background: var(--surface-2); color: var(--ink); font: 800 13px var(--font-body, inherit); box-shadow: inset 0 0 0 1.5px var(--violet, #6E4AFF); outline: none; }
.pp-col { width: 10px; height: 10px; border-radius: 50%; background: conic-gradient(#FF4F4F, #FFD66B, #5CE1A6, #6AD1FF, #9B83FF, #FF4FD8, #FF4F4F); }
.pp-none { color: var(--muted); font-size: 13px; font-weight: 600; margin: 0; }
/* the sheets */
.sheet.pp-sh { padding-top: 14px; }
.pp-shh { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.pp-shh h2 { margin: 0 !important; font-size: 21px !important; }
.pp-shx { width: 36px; height: 36px; border: 0; border-radius: 50%; display: grid; place-items: center; background: var(--surface-2); color: var(--ink); cursor: pointer; }
.pp-shx .ic { width: 16px; height: 16px; }
.pp-f2 { display: grid; grid-template-columns: 124px minmax(0,1fr); gap: 8px; margin-bottom: 8px; }
.pp-in { width: 100%; min-width: 0; height: 46px; border: 0; border-radius: 12px; padding: 0 12px; background: var(--surface-2); color: var(--ink); font: 700 15.5px var(--font-body, inherit); color-scheme: light dark; box-sizing: border-box; }
.pp-in::placeholder, .pp-url input::placeholder { color: var(--muted); font-weight: 600; }
.pp-in.pp-line { font-weight: 600; }
.pp-k { margin: 14px 0 6px; font-size: 12px; font-weight: 900; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.pp-scs { display: grid; grid-template-columns: repeat(5, minmax(0,1fr)); gap: 6px; }
.pp-sc { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 8px 2px; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); font: 800 12px var(--font-body, inherit); cursor: pointer; }
.pp-sc span { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; color: #fff; background: linear-gradient(150deg, var(--a), var(--b)); }
.pp-sc span .ic { width: 17px; height: 17px; }
.pp-sc.on { box-shadow: inset 0 0 0 2px var(--violet, #6E4AFF); background: color-mix(in srgb, var(--violet, #6E4AFF) 10%, var(--surface)); }
.pp-tgs { margin-top: 10px; }
.pp-tg { display: grid; grid-template-columns: minmax(0,1fr) auto; align-items: center; gap: 10px; width: 100%; padding: 10px 0; border: 0; border-top: 1px solid var(--line); background: none; color: var(--ink); text-align: left; font: 700 14.5px var(--font-body, inherit); cursor: pointer; }
.pp-tg small { display: block; color: var(--muted); font-weight: 600; font-size: 12.5px; }
.pp-tog { width: 46px; height: 28px; border-radius: 14px; background: var(--line); position: relative; transition: background .2s; }
.pp-tog::after { content: ""; position: absolute; left: 3px; top: 3px; width: 22px; height: 22px; border-radius: 50%; background: #fff; transition: left .2s; box-shadow: 0 1px 3px rgba(0,0,0,.2); }
.pp-tog.on { background: var(--violet, #6E4AFF); }
.pp-tog.on::after { left: 21px; }
.pp-save { display: flex; gap: 8px; margin-top: 16px; }
.pp-save button { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 46px; border: 0; border-radius: 14px; font: 800 15px var(--font-body, inherit); cursor: pointer; }
.pp-save .ic { width: 16px; height: 16px; }
.pp-b1 { background: var(--violet, #6E4AFF); color: #fff; }
.pp-b2 { background: var(--surface-2); color: var(--ink); }
.pp-save button:disabled { opacity: .6; }
.pp-dish { display: grid; grid-template-columns: 112px minmax(0,1fr); gap: 10px; align-items: center; }
.pp-dimg { padding: 0; border: 0; border-radius: 14px; overflow: hidden; cursor: pointer; background: #F3EEE6; }
.pp-dimg img { display: block; width: 112px; height: 84px; object-fit: cover; }
.pp-dcol { display: grid; gap: 8px; }
.pp-more { margin-top: 10px; }
.pp-p { margin: 0 0 10px; color: var(--muted); font-size: 13.5px; }
.pp-url { display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 12px; border-radius: 12px; background: var(--surface-2); color: var(--muted); }
.pp-url .ic { width: 16px; height: 16px; flex: none; }
.pp-url input { flex: 1; min-width: 0; border: 0; background: none; outline: none; color: var(--ink); font: 700 15px var(--font-body, inherit); }
.pp-sel { display: flex; gap: 8px; flex-wrap: wrap; }
.pp-sel select { flex: 1; min-width: 140px; height: 44px; border: 0; border-radius: 12px; padding: 0 10px; background: var(--surface-2); color: var(--ink); font: 700 14.5px var(--font-body, inherit); color-scheme: light dark; }
.pp-hits { display: flex; flex-direction: column; gap: 4px; margin-top: 6px; }
.pp-hit { display: grid; grid-template-columns: 38px minmax(0,1fr); grid-template-rows: auto auto; gap: 0 10px; align-items: center; padding: 6px; border: 0; border-radius: 12px; background: var(--surface-2); color: var(--ink); text-align: left; font: inherit; cursor: pointer; }
.pp-hit img, .pp-hit > .ic { grid-row: span 2; width: 38px; height: 38px; border-radius: 8px; object-fit: cover; }
.pp-hit b { font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .pp-hit small { font-size: 11.5px; color: var(--muted); }
.pp-plc { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; padding: 8px 10px; border-radius: 12px; background: color-mix(in srgb, #1DB954 14%, var(--surface)); }
.pp-plc .ic { width: 16px; height: 16px; color: #1DB954; }
.pp-plc b { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pp-vol { display: grid; grid-template-columns: 18px minmax(0,1fr) 30px; gap: 8px; align-items: center; }
.pp-vol .ic { width: 16px; height: 16px; }
.pp-vol input { width: 100%; accent-color: var(--violet, #6E4AFF); }
/* on a PC the sheet stands beside the plan */
@media (min-width: 1100px) {
  .sheet-bg:has(.pp-sh) { place-items: center end !important; padding-right: 28px; background: rgba(15,14,25,.22); }
  .sheet.pp-sh { width: 420px; margin-top: 0 !important; border-radius: 22px !important; }
}
/* Planlægger › Selskab */
.pp-setp { display: flex; flex-direction: column; gap: 12px; }
.pp-card { padding: 14px 16px; border-radius: 20px; background: var(--surface); box-shadow: 0 1px 2px rgba(27,21,48,.06), 0 8px 24px rgba(27,21,48,.06); }
.pp-card h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 6px; font-size: 16px; font-weight: 800; }
.pp-card .pp-k:first-of-type { margin-top: 4px; }
.pp-q { margin-left: auto; position: relative; }
.pp-q summary { list-style: none; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: var(--surface-2); color: var(--muted); font-size: 12px; font-weight: 800; cursor: pointer; }
.pp-q summary::-webkit-details-marker { display: none; }
.pp-q p { position: absolute; right: 0; top: 30px; z-index: 5; width: min(280px, 70vw); margin: 0; padding: 10px 12px; border-radius: 12px; background: var(--ink); color: var(--bg, #fff); font-size: 13px; font-weight: 600; line-height: 1.4; box-shadow: 0 8px 24px rgba(0,0,0,.2); }
.pp-srow { display: grid; grid-template-columns: 34px minmax(0,1fr) 16px; gap: 10px; align-items: center; width: 100%; padding: 10px 0; border: 0; border-top: 1px solid var(--line); background: none; color: var(--ink); text-align: left; font: inherit; cursor: pointer; }
.pp-srow:first-of-type { border-top: 0; }
.pp-si { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; color: #fff; background: linear-gradient(150deg, var(--a), var(--b)); }
.pp-si .ic { width: 17px; height: 17px; }
.pp-srow b { font-size: 14.5px; } .pp-srow small { display: block; color: var(--muted); font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pp-srow > .ic { width: 16px; height: 16px; color: var(--muted); }
.pp-card .pp-tg { margin-top: 10px; }
.pp-hear { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border: 0; border-radius: 11px; background: linear-gradient(135deg, #FFE6A8, #FFB54D); color: #3A2206; font: 800 13px var(--font-body, inherit); cursor: pointer; }
.pp-hear .ic { width: 14px; height: 14px; }
.pp-card > .pp-hear { align-self: flex-start; margin-top: 10px; }
.pp-card > .pp-none { display: block; margin-top: 6px; }
/* Forhåndsvisning (0.89.0) */
.pn-party .pp { overflow: clip; }
.pp-gos { grid-row: 1 / span 2; grid-column: 3; display: inline-flex; gap: 6px; }
.pp-gos .pp-go { grid-row: auto; grid-column: auto; }
.pp-pvgo { background: rgba(255,255,255,.22); color: #fff; }
.pp-pv { position: sticky; top: calc(env(safe-area-inset-top, 0px) + 64px); z-index: 3; display: flex; flex-direction: column; gap: 8px; margin: 10px 10px 0; padding: 10px; border-radius: 16px; background: var(--surface-2); box-shadow: 0 0 0 2px color-mix(in srgb, var(--a) 55%, transparent), 0 8px 22px rgba(27,21,48,.16); }
.pp-pvh { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.pp-pvh > b { font-size: 13px; font-weight: 900; margin-right: auto; }
.pp-pvdot { width: 9px; height: 9px; border-radius: 50%; background: #FF4D6D; box-shadow: 0 0 0 4px rgba(255,77,109,.2); animation: pp-pvb 1.4s ease-in-out infinite; }
@keyframes pp-pvb { 50% { box-shadow: 0 0 0 7px rgba(255,77,109,0); } }
@media (prefers-reduced-motion: reduce) { .pp-pvdot { animation: none; } }
.pp-pvh .pp-chip, .pp-pva .pp-chip { height: 30px; padding: 0 10px; gap: 5px; font-size: 12.5px; }
.pp-pvh .pp-chip .ic, .pp-pva .pp-chip .ic { width: 14px; height: 14px; }
.pp-pvend { height: 30px; padding: 0 12px; border: 0; border-radius: 15px; background: var(--ink); color: var(--surface); font: 800 12.5px var(--font-body, inherit); cursor: pointer; }
.pp-pvs { display: grid; grid-template-columns: 44px minmax(0,1fr) 44px; gap: 8px; align-items: center; }
.pp-pvb { width: 44px; height: 44px; border: 0; border-radius: 14px; display: grid; place-items: center; background: var(--surface); color: var(--ink); cursor: pointer; }
.pp-pvb .ic { width: 20px; height: 20px; }
.pp-pvb:disabled { opacity: .35; cursor: default; }
.pp-pvc { display: grid; grid-template-columns: auto minmax(0,1fr) auto; grid-template-rows: auto auto; gap: 0 10px; align-items: center; min-height: 52px; padding: 6px 12px; border-radius: 14px; color: #fff; background: linear-gradient(135deg, var(--a), var(--b)); }
.pp-pvc time { grid-row: span 2; font-size: 18px; font-weight: 900; }
.pp-pvc b { font-size: 15.5px; font-weight: 900; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pp-pvc u { grid-column: 2; text-decoration: none; font-size: 12px; font-weight: 800; opacity: .9; }
.pp-pvc small { grid-column: 3; grid-row: 1 / span 2; font-size: 12px; font-weight: 800; opacity: .85; }
.pp-pvw { display: flex; flex-wrap: wrap; gap: 4px 12px; padding: 0 4px; color: var(--muted); font-size: 12.5px; font-weight: 700; }
.pp-pvw span { display: inline-flex; align-items: center; gap: 5px; }
.pp-pvw .ic { width: 14px; height: 14px; }
.pp-pvw em { font-style: normal; color: #E0A82E; }
.pp-pva { display: flex; flex-wrap: wrap; gap: 6px; }
.pp-st.pv-on { background: color-mix(in srgb, var(--a) 18%, transparent); box-shadow: inset 3px 0 0 var(--a); }
.pp-st.pv-on + .pp-st { box-shadow: none; }
@media (max-width: 480px) { .pp-pvgo { width: 38px; padding: 0; justify-content: center; } .pp-pvgo span { display: none; } .pp-pvh .pp-chip { width: 30px; padding: 0; justify-content: center; font-size: 0; gap: 0; } }
.pp-qr { display: flex; align-items: center; gap: 12px; padding-top: 6px; }
.pp-qr img { width: 76px; height: 76px; border-radius: 10px; object-fit: contain; background: #fff; box-shadow: 0 0 0 1px var(--line); }
.pp-qr b { display: block; } .pp-qr small { color: var(--muted); font-size: 12.5px; font-weight: 600; word-break: break-all; }
@media (max-width: 420px) {
  .pn-tabs { grid-auto-columns: auto; }
  .pn-tabs button { font-size: 13px; padding: 0 8px; white-space: nowrap; }
  .pp-st { grid-template-columns: 42px 8px minmax(0,1fr) auto auto; gap: 8px; }
}
`;