/* Hverdagsro – pynt i himlen over husfronten (0.55): the occasions' figures in the sky of the home page, drawn as
   silhouettes lit by the moon so they sit in a photo: Santa and his reindeer (jul), fireworks (nytår), the witch and
   bats before an orange full moon (halloween), the witch on her way to Bloksbjerg (sankt hans), balloons (fødselsdag).
   Design canvas "runde 4: Forside med husfront", artboard "C · Pynt i himlen".

     skyDeco(key, { W, t, wide, dark }) → { back, front }   back: behind the house (the moon); front: over it
     css                                                     the classes (hf-x*)

   Small elements and CSS movement only (no filters on big layers); the figures are made once. Nothing here knows a
   household. */
const f = (n) => +n.toFixed(1);
const url = (n) => new URL(`./pynt/${n}.webp`, import.meta.url).href;
function reindeer(x, y, s, frame, nose = false, id = 0) {
  // facing right; (x, y) body centre; frame 0 = legs stretched (flying), 1 = tucked
  const P = (dx, dy) => `${f(x + dx * s)},${f(y + dy * s)}`;
  const body = `M${P(-15, 1)} C${P(-15, -6)} ${P(-6, -8)} ${P(3, -7)} C${P(10, -7)} ${P(14, -5)} ${P(15, -1)} C${P(16, 4)} ${P(10, 7)} ${P(2, 7)} C${P(-6, 7)} ${P(-14, 6)} ${P(-15, 1)}Z`;
  const neck = `M${P(9, -5)} C${P(13, -11)} ${P(16, -15)} ${P(19, -17)} L${P(23, -14)} C${P(20, -11)} ${P(17, -6)} ${P(15, -1)}Z`;
  const head = `M${P(18, -18)} C${P(21, -21)} ${P(26, -20)} ${P(30, -17)} C${P(31.5, -16)} ${P(31, -14.2)} ${P(29.2, -14.3)} C${P(26, -14.6)} ${P(22, -13.5)} ${P(19.5, -14)}Z`;
  const ear = `M${P(20, -19.5)} L${P(17, -23)} L${P(21.5, -20.5)}Z`;
  const tail = `M${P(-14.5, -2)} L${P(-19, -5)} L${P(-15, 0)}Z`;
  const ant = [
    `M${P(21, -20)} C${P(19, -26)} ${P(15, -29)} ${P(12, -31)}`, `M${P(18.5, -25)} L${P(21, -30)}`, `M${P(15.5, -28.5)} L${P(15, -33)}`, `M${P(13.5, -30)} L${P(10, -32)}`,
    `M${P(23, -20)} C${P(23, -26)} ${P(21, -30)} ${P(19, -33)}`, `M${P(22.5, -25.5)} L${P(26, -29)}`, `M${P(21, -29)} L${P(23, -33.5)}`,
  ];
  // legs: [hip, knee, hoof] per leg
  const legs = frame === 0
    ? [[[10, 4], [16, 8], [22, 9]], [[8, 5], [13, 10], [19, 12]], [[-11, 3], [-17, 8], [-24, 9]], [[-9, 4], [-14, 9], [-21, 12]]]
    : [[[10, 4], [12, 10], [8, 14]], [[8, 5], [9, 11], [5, 15]], [[-11, 3], [-9, 10], [-13, 14]], [[-9, 4], [-6, 10], [-10, 15]]];
  const legd = legs.map(([a, b, c]) => `M${P(...a)} Q${P(...b)} ${P(...c)}`).join(" ");
  let g = `<path d="${body} ${neck} ${head} ${ear} ${tail}"/>`;
  g += `<path d="${legd}" fill="none" stroke-width="${f(1.9 * s)}" stroke-linecap="round"/>`;
  g += `<path d="${ant.join(" ")}" fill="none" stroke-width="${f(1.25 * s)}" stroke-linecap="round"/>`;
  if (nose) g += `<circle cx="${f(x + 30.6 * s)}" cy="${f(y - 15.6 * s)}" r="${f(1.6 * s)}" class="nose"/>`;
  return g;
}
function sleigh(x, y, s) {
  const P = (dx, dy) => `${f(x + dx * s)},${f(y + dy * s)}`;
  // a classic sleigh: a tall scrolled back, a low seat, the front curving up; Santa with his hat's tip falling back
  const body = `M${P(-38, -14)} C${P(-45, -16)} ${P(-47, -8)} ${P(-41, -6)} C${P(-37, -4)} ${P(-37, 3)} ${P(-31, 6)} L${P(14, 6)} C${P(22, 6)} ${P(27, 1)} ${P(27, -5)} C${P(27, -9)} ${P(23, -10)} ${P(21, -8)} C${P(19, -6)} ${P(21, -4)} ${P(23, -5)} L${P(14, -3)} C${P(6, -1)} ${P(-4, -1)} ${P(-14, -3)} C${P(-22, -5)} ${P(-28, -11)} ${P(-32, -15)} C${P(-34, -17)} ${P(-37, -17)} ${P(-38, -14)}Z`;
  const sack = `M${P(-31, -9)} C${P(-37, -17)} ${P(-32, -28)} ${P(-23, -26)} C${P(-20, -25.5)} ${P(-21, -28)} ${P(-18, -29)} C${P(-17, -27)} ${P(-18, -25)} ${P(-16, -24)} C${P(-13, -19)} ${P(-14, -11)} ${P(-17, -5)}Z`;
  const torso = `M${P(-13, -3)} C${P(-15, -12)} ${P(-10, -20)} ${P(-4, -20)} C${P(1, -20)} ${P(4, -16)} ${P(5, -11)} L${P(13, -9)} C${P(14, -8.5)} ${P(14, -7)} ${P(13, -6.6)} L${P(4, -5)} L${P(3, -2)}Z`;
  const beard = `M${P(-2, -22)} C${P(2, -22)} ${P(4, -19)} ${P(2, -15)} C${P(0, -16.5)} ${P(-1.5, -18)} ${P(-2, -22)}Z`;
  const hat = `M${P(-7.5, -23)} C${P(-6.5, -28.5)} ${P(-1, -29.5)} ${P(1, -25)} L${P(-1.5, -25.2)} C${P(-5, -26.8)} ${P(-9.5, -27.5)} ${P(-14, -24)} L${P(-12.5, -23)}Z`;
  const runner = `M${P(-36, 12)} L${P(20, 12)} C${P(32, 12)} ${P(38, 6)} ${P(34, -1)} C${P(31, -5)} ${P(26, -3)} ${P(28, 1)}`;
  const struts = `M${P(-27, 6)} L${P(-25, 12)} M${P(-6, 6)} L${P(-6, 12)} M${P(12, 6)} L${P(11, 12)}`;
  let g = `<path d="${body} ${sack} ${torso} ${beard} ${hat}"/>`;
  g += `<circle cx="${f(x - 4 * s)}" cy="${f(y - 22.5 * s)}" r="${f(3.4 * s)}"/><circle cx="${f(x - 14.8 * s)}" cy="${f(y - 23.6 * s)}" r="${f(1.7 * s)}"/>`;
  g += `<path d="${runner} ${struts}" fill="none" stroke-width="${f(1.6 * s)}" stroke-linecap="round"/>`;
  return g;
}
function santaTeam(frame) {
  // sleigh at the back (left), two pairs of reindeer, Rudolph in front
  const s = 1;
  let g = sleigh(40, 60, s);
  const deer = [[100, 48, 0], [96, 44, 1], [148, 40, 2], [144, 36, 3], [196, 32, 4]];
  let reins = "";
  for (const [dx, dy, i] of deer) {
    const fr = (frame + i) % 2;
    g += reindeer(dx, dy, i % 2 ? 0.92 : 1, fr, i === 4, i);
    reins += `M${f(dx + 10)},${f(dy - 4)} `;
  }
  // reins from Santa's hands to the front reindeer
  const rein = `M56,53 C80,48 120,40 206,26`;
  return { g, rein };
}
function bat(cx, cy, s, cls = "") {
  // wings drawn up; the flap is a movement (scaleY round the shoulders), so one shape is enough
  const P = (dx, dy) => `${f(cx + dx * s)},${f(cy + dy * s)}`;
  const wing = (k) => `M${P(k * 2, -1)} C${P(k * 7, -7.2)} ${P(k * 13, -9)} ${P(k * 20, -8)} C${P(k * 18, -4)} ${P(k * 17, -2)} ${P(k * 15, -1)} C${P(k * 13, -5)} ${P(k * 11, -4)} ${P(k * 9, -1)} C${P(k * 7, -4)} ${P(k * 5, -5)} ${P(k * 2, 2)}Z`;
  const body = `M${P(-2.2, -1)} C${P(-2.5, -4)} ${P(-1.5, -5.5)} ${P(-1.6, -7)} L${P(-0.8, -5.2)} L${P(0.8, -5.2)} L${P(1.6, -7)} C${P(1.5, -5.5)} ${P(2.5, -4)} ${P(2.2, -1)} C${P(2.5, 3)} ${P(1, 6)} ${P(0, 7)} C${P(-1, 6)} ${P(-2.5, 3)} ${P(-2.2, -1)}Z`;
  return `<g class="${cls}"><path class="wing" d="${wing(-1)} ${wing(1)}"/><path d="${body}"/></g>`;
}
function witch(x, y, s) {
  // flying left to right on a broom, cape and hair streaming back
  const P = (dx, dy) => `${f(x + dx * s)},${f(y + dy * s)}`;
  const broom = `M${P(-30, 6)} L${P(34, -2)}`;
  const bristles = `M${P(-30, 6)} C${P(-38, 1)} ${P(-46, 2)} ${P(-52, 0)} C${P(-48, 5)} ${P(-50, 9)} ${P(-55, 12)} C${P(-47, 12)} ${P(-40, 13)} ${P(-30, 8)}Z`;
  const bodyW = `M${P(-6, 4)} C${P(-8, -4)} ${P(-4, -12)} ${P(2, -13)} C${P(7, -13)} ${P(9, -8)} ${P(8, -3)} L${P(10, 3)} C${P(4, 4)} ${P(-2, 5)} ${P(-6, 4)}Z`;
  const cape = `M${P(-2, -11)} C${P(-12, -10)} ${P(-20, -6)} ${P(-28, -9)} C${P(-24, -4)} ${P(-26, 0)} ${P(-32, 2)} C${P(-22, 3)} ${P(-12, 2)} ${P(-5, 3)}Z`;
  const headW = `M${P(1, -13)} C${P(0, -18)} ${P(5, -20)} ${P(8, -17)} L${P(11, -15.5)} L${P(8, -14)} C${P(7, -12)} ${P(3, -12)} ${P(1, -13)}Z`;
  const hatW = `M${P(-4, -17)} L${P(12, -19)} L${P(6, -20)} C${P(4, -25)} ${P(0, -30)} ${P(-7, -33)} C${P(-3, -28)} ${P(-1, -24)} ${P(-1, -20)} L${P(-4, -19.5)}Z`;
  const hair = `M${P(0, -15)} C${P(-6, -14)} ${P(-10, -12)} ${P(-15, -13)} C${P(-11, -11)} ${P(-7, -10)} ${P(-1, -11)}Z`;
  const leg = `M${P(4, 3)} C${P(8, 6)} ${P(12, 8)} ${P(16, 7)} L${P(18, 9)} L${P(13, 10)} C${P(9, 10)} ${P(5, 8)} ${P(1, 5)}Z`;
  const arm = `M${P(5, -8)} C${P(10, -6)} ${P(14, -3)} ${P(18, -1)} L${P(17, 1)} C${P(12, -1)} ${P(7, -3)} ${P(4, -5)}Z`;
  return `<path d="${bristles} ${cape} ${bodyW} ${headW} ${hatW} ${hair} ${leg} ${arm}"/><path d="${broom}" fill="none" stroke-width="${f(2 * s)}" stroke-linecap="round"/>`;
}

const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const MEMO = new Map();
const once = (k, fn) => (MEMO.has(k) ? MEMO.get(k) : (MEMO.set(k, fn()), MEMO.get(k)));
const santaSvg = () => once("santa", () => {
  const t0 = santaTeam(0), t1 = santaTeam(1), r = rnd(7);
  let dust = "";
  for (let i = 0; i < 26; i++) dust += `<i style="left:${(-6 - i * 4.2 - r() * 6).toFixed(1)}px;top:${(r() * 10 - 2).toFixed(1)}px;animation-delay:-${(r() * 1.4).toFixed(2)}s;--s:${(0.5 + r() * 0.9).toFixed(2)}"></i>`;
  // moonlight round the figures: the same shapes a little wider and light, under the dark ones (no filters)
  const lit = (g) => `<g class="rim">${g}</g>${g}`;
  return `<span class="hfx-dust">${dust}</span><i class="hfx-glow"></i><svg viewBox="0 0 240 80" width="150" height="50" aria-hidden="true"><g class="hfx-sil"><path d="${t0.rein}" class="rein"/><g class="fA">${lit(t0.g)}</g><g class="fB">${lit(t1.g)}</g></g></svg>`;
});
const witchSvg = () => once("witch", () => `<i class="hfx-glow"></i><svg viewBox="-60 -40 100 60" width="92" height="55" aria-hidden="true"><g class="hfx-sil"><g class="rim">${witch(0, 0, 1)}</g>${witch(0, 0, 1)}</g></svg>`);
const batSvg = (k) => `<svg viewBox="-22 -10 44 18" width="${Math.round(46 * k)}" height="${Math.round(19 * k)}" aria-hidden="true"><g class="hfx-sil"><g class="rim">${bat(0, 0, 1)}</g>${bat(0, 0, 1)}</g></svg>`;
const COLS = ["#FFD166", "#FF5D73", "#7DD3FC", "#B8F2A0", "#E9B8FF", "#FFFFFF"];
// 0.91.10: by day (New Year's Eve shows them all day) deeper colours that stand out against a light sky
const COLS_DAY = ["#FF9F1C", "#FF2E63", "#1E7BFF", "#1FAE6B", "#A63CF0", "#FFB400"];
function burst(x, y, d, ci, seed, n, day = false) {
  const P = day ? COLS_DAY : COLS, rb = rnd(seed), c = P[ci], c2 = P[(ci + 2) % P.length], R = 44 + rb() * 18;
  let sp = "";
  for (let i = 0; i < n; i++) {
    // an outer shell and an inner one, a little uneven
    const inner = i % 4 === 0, a = (i / n) * 360 + rb() * 9, rr = R * (inner ? 0.45 + rb() * 0.15 : 0.85 + rb() * 0.25);
    sp += `<i style="--a:${a.toFixed(0)}deg;--r:${rr.toFixed(1)}px;--l:${(inner ? 6 : 8 + rb() * 6).toFixed(1)}px;color:${inner ? c2 : c}"></i>`;
  }
  return `<div class="hfx-fw${day ? " day" : ""}" style="left:${x}px;top:${y}px;animation-delay:${d}s"><b style="animation-delay:${d}s"></b><span style="animation-delay:${d}s">${sp}</span><em style="animation-delay:${d}s;background:radial-gradient(circle,${c}88,${c}00 70%)"></em></div>`;
}

const newYearsEve = () => {
  const d = new Date();
  return d.getMonth() === 11 && d.getDate() === 31;
};
export function skyDeco(key, { W, t, wide, dark }) {
  // the band of sky over the roof where the figures fly (t: the top of the house picture)
  // the free sky just over the roof, under the words and the weather (phone: 85 px, wide: 110 px)
  const band = Math.min(t, wide ? 110 : 85), top = t - band;
  const night = dark > 0.45;
  const moon = (cls = "") => `<i class="hfx-moon ${cls}" style="left:${Math.round(W * (wide ? 0.5 : 0.8) - 27)}px;top:${Math.round(top + band * 0.12)}px"></i>`;
  let back = "", front = "";
  if (key === "jul") {
    if (night) back += moon();
    front += `<div class="hfx-santa" style="top:${Math.round(top + band * 0.12)}px;--w:${W}px"><div class="hfx-bob">${santaSvg()}</div></div>`;
  } else if (key === "halloween") {
    if (night) back += moon("orange");
    front += `<div class="hfx-witch" style="top:${Math.round(top + band * 0.05)}px;--w:${W}px"><div class="hfx-bob2">${witchSvg()}</div></div>`;
    front += [[0.1, 0.18, 0, 1], [0.32, 0.1, -2.6, 0.8], [0.58, 0.22, -5.1, 1.1], [0.78, 0.08, -7.4, 0.75], [0.9, 0.3, -9.9, 0.9]]
      .filter((b, i) => wide || i < 4)
      .map(([x, y, d, k]) => `<div class="hfx-bat" style="left:${Math.round(W * x)}px;top:${Math.round(top + band * (0.15 + y * 1.6))}px;animation-delay:${d}s">${batSvg(k)}</div>`)
      .join("");
  } else if (key === "sankthans") {
    if (night) back += moon();
    front += `<div class="hfx-witch slow" style="top:${Math.round(top + band * 0.08)}px;--w:${W}px"><div class="hfx-bob2">${witchSvg()}</div></div>`;
  } else if (key === "nytaar" && (dark > 0.4 || newYearsEve())) {
    // 0.91.10: all day on New Year's Eve, else after dark
    // the bursts over the roof; on a wide screen over the house's half
    const list = [[0.22, 0.32, 0, 0], [0.72, 0.12, 1.1, 1], [0.48, 0.44, 2.2, 2], [0.86, 0.36, 3.0, 3], [0.1, 0.52, 3.8, 4]].slice(0, wide ? 5 : 3);
    const x0 = wide ? 0.45 : 0, xw = wide ? 0.55 : 1;
    const day = dark <= 0.4;
    front += list.map(([x, y, d, ci], i) => burst(Math.round(W * (x0 + xw * x)), Math.round(top + band * y), d, ci, 3 + i, wide ? 44 : 36, day)).join("");
  } else if (key === "fodselsdag") {
    front += [[0.12, 0, 0], [0.3, -4, 1], [0.62, -7, 2], [0.8, -2, 3], [0.46, -10, 4]].map(([x, d, i]) => `<div class="hfx-bal" style="left:${Math.round(W * x)}px;top:${Math.round(t + 40)}px;animation-delay:${d}s"><i class="b${i}"></i></div>`).join("");
  }
  return { back, front };
}

export const css = `
/* the moon (0.55: a photo of it, frontend/pynt), white or the orange full moon of halloween */
.hfx-moon { position: absolute; display: block; pointer-events: none; width: 58px; height: 58px; margin: -2px 0 0 -2px; border-radius: 50%; background: url("${url("moon")}") 0 0 / 100% 100%; box-shadow: 0 0 26px 6px rgba(255,246,220,.22); }
.hfx-moon.orange { width: 84px; height: 84px; margin: -15px 0 0 -15px; background-image: url("${url("moon-orange")}"); box-shadow: 0 0 34px 10px rgba(255,160,70,.25); }
.hfx-sil { fill: #070A14; stroke: #070A14; }
.hfx-santa svg, .hfx-witch svg, .hfx-bat svg { overflow: visible; position: relative; display: block; }
.hfx-sil .rim { fill: #FFE6B0; stroke: #FFE6B0; stroke-width: 2.2px; opacity: .8; }
.hfx-bat .rim { fill: #FFB877; stroke: #FFB877; stroke-width: 1.8px; opacity: .7; }
.hfx-glow { position: absolute; left: -10%; top: -30%; width: 120%; height: 160%; border-radius: 50%; background: radial-gradient(closest-side, rgba(255,222,160,.22), rgba(255,222,160,0)); pointer-events: none; }
.hfx-sil .rein { fill: none; stroke: #C9A24E; stroke-width: .7; opacity: .85; }
.hfx-sil .nose { fill: #FF4136; stroke: rgba(255,80,60,.45); stroke-width: 2.4px; }
.hfx-sil .rim .nose { fill: #FF4136; stroke: rgba(255,80,60,.25); stroke-width: 5px; }
/* Santa: across the sky every 16 s (in Hverdagsro every few minutes), bobbing, galloping, a golden trail */
.hfx-santa { position: absolute; left: 0; animation: hfxfly 75s linear -50s infinite; will-change: transform; pointer-events: none; }
.hfx-bob { animation: hfxbob 2.4s ease-in-out infinite; position: relative; }
.hfx-santa .fA { animation: hfxga .36s steps(1) infinite; } .hfx-santa .fB { animation: hfxgb .36s steps(1) infinite; }
.hfx-dust { position: absolute; left: 22px; top: 36px; }
.hfx-dust i { position: absolute; width: 2.4px; height: 2.4px; border-radius: 50%; background: #FFE6A0; box-shadow: 0 0 4px 1px rgba(255,214,120,.8); transform: scale(var(--s)); animation: hfxdust 1.4s linear infinite; }
@keyframes hfxfly { 0% { transform: translate(-190px, 30px); } 22% { transform: translate(calc(var(--w) + 40px), -26px); } 22.01%, 100% { transform: translate(-190px, 30px); } }
@keyframes hfxbob { 0%,100% { transform: translateY(0) rotate(-3deg); } 50% { transform: translateY(-5px) rotate(-5deg); } }
@keyframes hfxga { 0% { opacity: 1; } 50% { opacity: 0; } }
@keyframes hfxgb { 0% { opacity: 0; } 50% { opacity: 1; } }
@keyframes hfxdust { 0% { opacity: 0; transform: translate(0,0) scale(var(--s)); } 15% { opacity: 1; } 100% { opacity: 0; transform: translate(-10px, 9px) scale(calc(var(--s) * .3)); } }
/* the witch: over the moon */
.hfx-witch { position: absolute; left: 0; animation: hfxwitch 48s linear -36s infinite; pointer-events: none; }
.hfx-bob2 { animation: hfxbob 1.9s ease-in-out infinite; position: relative; }
@keyframes hfxwitch { 0% { transform: translate(-110px, 40px); } 28% { transform: translate(calc(var(--w) + 20px), -10px); } 28.01%, 100% { transform: translate(-110px, 40px); } }
/* bats: each its own loop, the wings beating */
.hfx-bat { position: absolute; pointer-events: none; animation: hfxbatpath 10s ease-in-out infinite; }
.hfx-bat .wing { transform-box: fill-box; transform-origin: 50% 100%; animation: hfxflap .22s ease-in-out infinite alternate; }
@keyframes hfxflap { from { transform: scaleY(1); } to { transform: scaleY(-.4); } }
@keyframes hfxbatpath { 0% { transform: translate(0,0); } 25% { transform: translate(40px,-14px); } 50% { transform: translate(10px,10px); } 75% { transform: translate(-36px,-6px); } 100% { transform: translate(0,0); } }
/* fireworks: a rocket rises, the burst falls and fades, a glow lights the sky */
.hfx-fw { position: absolute; width: 0; height: 0; pointer-events: none; }
.hfx-fw b { position: absolute; left: -1px; top: 0; width: 2px; height: 14px; border-radius: 2px; background: linear-gradient(#FFF6D0, rgba(255,200,120,0)); animation: hfxrocket 4.6s linear infinite; opacity: 0; }
.hfx-fw span { position: absolute; left: 0; top: 0; animation: hfxfall 4.6s linear infinite; }
/* 0.89.1: the sparks take the burst's delay too (they had none, so they burst out of step with the rocket and jumped up when the fall began again) */
.hfx-fw span i { position: absolute; left: 0; top: -0.8px; width: 0; height: 0; transform: rotate(var(--a)); animation-delay: inherit; }
.hfx-fw span i::before { content: ""; position: absolute; right: 0; top: 0; width: var(--l, 10px); height: 1.7px; border-radius: 2px; background: linear-gradient(90deg, rgba(255,255,255,0), currentColor 70%, #fff); box-shadow: 0 0 4px currentColor; opacity: 0; animation: hfxspark 4.6s cubic-bezier(.1,.75,.25,1) infinite; animation-delay: inherit; }
/* 0.91.10: by day, thicker sparks with a faint dark edge so they show on a light sky, and a softer glow */
.hfx-fw.day span i::before { height: 2.4px; box-shadow: 0 0 0 .6px rgba(20,16,40,.28), 0 0 3px currentColor; }
.hfx-fw.day b { background: linear-gradient(#FFB400, rgba(255,150,0,0)); }
.hfx-fw.day em { display: none; }
.hfx-fw em { position: absolute; left: -70px; top: -70px; width: 140px; height: 140px; border-radius: 50%; opacity: 0; animation: hfxglow 4.6s ease-out infinite; }
@keyframes hfxrocket { 0% { opacity: 0; transform: translateY(170px); } 4% { opacity: 1; } 22% { opacity: 1; transform: translateY(6px); } 24%,100% { opacity: 0; transform: translateY(0); } }
@keyframes hfxspark { 0%,23% { opacity: 0; transform: translateX(0) scaleX(.2); } 25% { opacity: 1; } 58% { opacity: 1; transform: translateX(var(--r)) scaleX(1); } 80% { opacity: .55; transform: translateX(calc(var(--r) * 1.06)) scaleX(.5); } 88% { opacity: .9; } 92% { opacity: .2; } 96% { opacity: .7; } 100% { opacity: 0; transform: translateX(calc(var(--r) * 1.1)) scaleX(.2); } }
@keyframes hfxfall { 0%,30% { transform: translateY(0); } 100% { transform: translateY(26px); } }
@keyframes hfxglow { 0%,23% { opacity: 0; transform: scale(.4); } 26% { opacity: .9; transform: scale(1); } 60% { opacity: .2; } 100% { opacity: 0; transform: scale(1.2); } }
/* balloons */
.hfx-bal { position: absolute; pointer-events: none; animation: hfxrise 14s linear infinite; }
.hfx-bal i { display: block; position: relative; width: 26px; height: 58px; background: 0 0 / 100% 100% no-repeat; animation: hfxsway 3s ease-in-out infinite alternate; }
.hfx-bal .b0 { background-image: url("${url("balloon0")}"); } .hfx-bal .b1 { background-image: url("${url("balloon1")}"); } .hfx-bal .b2 { background-image: url("${url("balloon2")}"); } .hfx-bal .b3 { background-image: url("${url("balloon3")}"); } .hfx-bal .b4 { background-image: url("${url("balloon4")}"); }
@keyframes hfxrise { 0% { transform: translateY(0); opacity: 0; } 8% { opacity: 1; } 85% { opacity: 1; } 100% { transform: translateY(-420px); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .hfx-santa, .hfx-witch, .hfx-bat, .hfx-fw, .hfx-bal, .hfx-dust { display: none; } }
@keyframes hfxsway { from { transform: translateX(-6px) rotate(-4deg); } to { transform: translateX(6px) rotate(4deg); } }
`;
