/* Hverdagsro – Selskab: Aftenens log (0.92.0). What Selskab did through the evening, from panel_state.party.log (the
   server keeps at most 300 entries, oldest first): {at, k, who?, ...}. Drawn newest first, one short line each, in the
   popup (hv-party-pop.js) and in its end view. CSS prefix spl-; texts joined in hv-party-mod.js. */
import { esc } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { SCN, LIGHTS, SAYS, SPEAK_WHY } from "./hv-party.js";

const pad = (n) => String(n).padStart(2, "0");
export const hhmm = (iso) => {
  const d = new Date(iso);
  return isNaN(d) ? "" : `${pad(d.getHours())}.${pad(d.getMinutes())}`;
};
const END_WHY = { tail: "3 timer efter sidste punkt", time: "på sluttidspunktet", quiet: "musikken var slukket", hand: "i hånden", sleep: "Godnat" };
const MODE = { on: "Party: til", off: "Party: fra", auto: "Party: følger scenen" };
/* "Stue 8 %, Køkken 10 %" */
const vols = (ctx, v) =>
  Object.entries(v || {})
    .map(([id, p]) => `${ctx.name(id)} ${Math.round(+p)} %`)
    .join(", ");
const sayName = (ctx, k) => {
  if (k === "test") return ctx.t("Prøv stemmen");
  const s = SAYS.find(([v]) => v === k);
  return ctx.t("Præsentér ({k})", { k: s ? ctx.t(s[1]).toLowerCase() : k || "" });
};
/* One entry as a short line ("" for a kind this screen does not know). */
export function logLine(ctx, e) {
  const t = (s, v) => ctx.t(s, v);
  switch (e?.k) {
    case "start": return t("Selskabet startede");
    case "end": return END_WHY[e.why] ? t("Selskabet sluttede ({w})", { w: t(END_WHY[e.why]) }) : t("Selskabet sluttede");
    case "resume": return t("Taget tilbage");
    case "step": return e.hand ? t("Punkt: {n} (valgt i hånden)", { n: e.n || "" }) : t("Punkt: {n}", { n: e.n || "" });
    case "scene": return t("Scene: {s}", { s: t((SCN[e.n] || { n: e.n || "" }).n) });
    case "pause": return t("Musikken på pause");
    case "play": return t("Spiller: {n}", { n: e.n || "" });
    case "resume_music": return t("Musikken spiller igen");
    case "vol": return t("Lydstyrke: {v}", { v: vols(ctx, e.v) });
    case "tv": return t("Rørte ikke: {n} (TV)", { n: (e.ids || []).map((id) => ctx.name(id)).join(", ") });
    case "say": { const v = vols(ctx, e.v); return v ? `${sayName(ctx, e.n)}: ${v}` : sayName(ctx, e.n); }
    case "said": return t("Talen er sagt");
    case "sayfail": return SPEAK_WHY[e.why] ? t("Talen kunne ikke siges: {w}", { w: t(SPEAK_WHY[e.why]) }) : t("Talen kunne ikke siges");
    case "hush": return t("Stop på talen");
    case "hold": return t(e.on ? "Styr selv til" : "Styr selv fra");
    case "mode": return t(MODE[e.v] || MODE.auto);
    case "light": return t("Partylys: {n}", { n: t((LIGHTS.find(([k]) => k === e.v) || [e.v, e.v || ""])[1]) });
    default: return "";
  }
}
const ICON = { start: "play", end: "moon", resume: "undo", step: "clock", scene: "sun", pause: "pause", play: "music", resume_music: "music", vol: "speaker", tv: "tv", say: "mic", said: "mic", sayfail: "mute", hush: "mute", hold: "pause", mode: "disco", light: "bulb" };
/* The log box: the entries newest first, and Tilbage when the log is opened over something. */
export function logHtml(ctx, log, { back = true } = {}) {
  const rows = (Array.isArray(log) ? log : [])
    .map((e) => [e, logLine(ctx, e)])
    .filter(([, l]) => l)
    .reverse()
    .map(([e, l]) => `<li class="spl-r k-${esc(e.k)}"><time class="num">${esc(hhmm(e.at))}</time><span class="spl-i">${svg(ICON[e.k] || "note")}</span><span class="spl-t">${esc(l)}${e.who ? `<small>${esc(e.who)}</small>` : ""}</span></li>`)
    .join("");
  return `<section class="spp-box spl">
  <div class="spl-h">${back ? `<button class="spl-bk" data-act="spp-log" data-v="0" aria-label="${esc(ctx.t("Tilbage"))}">${svg("back")}</button>` : ""}<h3>${esc(ctx.t("Aftenens log"))}</h3></div>
  ${rows ? `<ol class="spl-l">${rows}</ol>` : `<p class="q-none">${esc(ctx.t("Intet i loggen endnu"))}</p>`}
</section>`;
}
export const hasLog = (log) => Array.isArray(log) && log.length > 0;

export const css = `
.spp .spl { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.spp .spl-h { display: flex; align-items: center; gap: 10px; margin: 0 0 8px; }
.spp .spl-h h3 { margin: 0; }
.spp .spl-bk { width: 38px; height: 38px; padding: 0; border: 0; border-radius: 12px; display: grid; place-items: center; background: rgba(255,255,255,.12); color: #fff; flex: none; }
.spp .spl-bk .ic { width: 18px; height: 18px; }
.spp .spl-l { flex: 1; min-height: 0; margin: 0; padding: 0; list-style: none; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.spp .spl-r { display: grid; grid-template-columns: 46px 26px minmax(0, 1fr); align-items: start; gap: 8px; padding: 7px 4px; border-top: 1px solid rgba(255,255,255,.07); }
.spp .spl-r:first-child { border-top: 0; }
.spp .spl-r time { font-size: 13px; font-weight: 800; color: #C8C2E6; line-height: 22px; font-variant-numeric: tabular-nums; }
.spp .spl-i { width: 22px; height: 22px; border-radius: 7px; display: grid; place-items: center; background: rgba(255,255,255,.08); color: #C8C2E6; }
.spp .spl-i .ic { width: 13px; height: 13px; }
.spp .spl-t { min-width: 0; font-size: 14.5px; line-height: 22px; color: #F3F1FA; overflow-wrap: anywhere; }
.spp .spl-t small { display: block; font-size: 11.5px; line-height: 1.3; color: #9A94B8; }
.spp .spl-r.k-sayfail .spl-t, .spp .spl-r.k-tv .spl-t { color: #FFD0D0; }
.spp .spl-r.k-start .spl-i, .spp .spl-r.k-end .spl-i { background: linear-gradient(135deg, #FFE7A8, #FFB3E6); color: #16132B; }
`;

export const en = {
  "Aftenens log": "Tonight's log",
  "Intet i loggen endnu": "Nothing in the log yet",
  Tilbage: "Back",
  "Selskabet startede": "The party started",
  "Selskabet sluttede": "The party ended",
  "Selskabet sluttede ({w})": "The party ended ({w})",
  "3 timer efter sidste punkt": "3 hours after the last step",
  "på sluttidspunktet": "at the end time",
  "musikken var slukket": "the music was off",
  "i hånden": "by hand",
  "Taget tilbage": "Taken back",
  "Punkt: {n}": "Step: {n}",
  "Punkt: {n} (valgt i hånden)": "Step: {n} (chosen by hand)",
  "Musikken på pause": "The music paused",
  "Spiller: {n}": "Playing: {n}",
  "Musikken spiller igen": "The music plays again",
  "Lydstyrke: {v}": "Volume: {v}",
  "Rørte ikke: {n} (TV)": "Left alone: {n} (TV)",
  "Præsentér ({k})": "Present ({k})",
  "Prøv stemmen": "Try the voice",
  "Talen er sagt": "The speech was said",
  "Talen kunne ikke siges": "The speech could not be said",
  "Talen kunne ikke siges: {w}": "The speech could not be said: {w}",
  "Stop på talen": "The speech was stopped",
  "Styr selv til": "Control it myself on",
  "Styr selv fra": "Control it myself off",
  "Party: til": "Party: on",
  "Party: fra": "Party: off",
  "Party: følger scenen": "Party: follows the scene",
  "Partylys: {n}": "Party light: {n}",
  "Aftenens plan": "Tonight's plan",
  "Skål": "Cheers",
  "Nedtælling": "Countdown",
  "Tak for i aften": "Thank you for tonight",
  Velkomst: "Welcome",
};
