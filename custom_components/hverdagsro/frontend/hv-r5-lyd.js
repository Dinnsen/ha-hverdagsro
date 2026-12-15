/* Hverdagsro – Rum, the Lyd layer (0.32.0, 0.37.0). The contract is in hv-room5.js.
   [Nu spiller | Lydrummet]
   Nu spiller (music and video): the same record player as on Musik (hv-music.js playerCard, hv-deck.js) with its tools
   and the next songs; a TV when the TV is on or is the speaker's source – a generic set on its stand that glows on
   the wall, with what it shows inside the screen (the picture fitted, or the app's logo on a slow ambient light in the
   picture's own colours), the app, title and progress as a lower third, and a light that sweeps the glass; off it is a
   dark glossy screen. Under it the volume as a knob and a small remote with only what the players support: the
   sources/apps, play/pause, previous/next, a d-pad with back and home (remote.send_command on the TV's or box's own
   remote entity, webostv.button for an LG), volume steps and mute. The TV as one switch. No settings here.
   Lydrummet: everything that shapes the sound, and only what this speaker has. The room from above when its speakers or
   TV are placed in Husbyggeren (its walls, doors, windows and furniture as drawn there), turned so the speaker is at
   the top, and the sound as contour lines into the room: their reach follows the volume, their width the surround
   level, the bass glows from the subwoofer, balance leans the field, speech enhancement and night sound show; a handle
   at the tip sets volume (and balance) by drag. Then Klang (bass and treble as one curve you drag, with presets, and
   the balance), Rundt om jer (subwoofer and surround as pillars), Når I ser tv, Musik, and the rest under Flere.
   One physical speaker shows once (Music Assistant's second player for a Sonos is the same speaker: hv-rooms.js
   dedupePlayers). Only what the household's own players have. */
import * as House from "./hv-house.js";
import { roomMedia, findRoom, meta } from "./hv-roomkit.js";
import { dedupePlayers, tvLike, tvShow, playerName, paintPics } from "./hv-rooms.js";
import { own } from "./hv-text.js";
import { holdVol, knob, setVol, volOf } from "./hv-deck.js";
import { playerCard, speakerGroup, speakerImg, toolPanel } from "./hv-music.js";

export const LAYER = { key: "lyd", name: "Lyd", icon: "speaker", colorVar: "--ly-lyd", has: (ctx, room) => roomMedia(ctx, room).some((id) => !BAD.has(ctx.hass.states[id]?.state)) };

const BAD = new Set(["unavailable", "unknown"]);
const S = { tab: {}, more: {}, pv: {}, disp: {}, geo: {}, raf: null };
const F = { PAUSE: 1, VOLUME_SET: 4, VOLUME_MUTE: 8, PREV: 16, NEXT: 32, TURN_ON: 128, TURN_OFF: 256, VOLUME_STEP: 1024, SELECT_SOURCE: 2048, PLAY: 16384 };
const has = (s, f) => ((s?.attributes?.supported_features || 0) & f) === f;
const tvSource = (s) => /tv|hdmi|optical|spdif|arc/i.test(String(s?.attributes?.source || ""));
const normS = (v) => String(v ?? "").trim().toLowerCase();
const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const roomOf = (ctx, id) => {
  const raw = findRoom(ctx, id);
  return raw ? meta(ctx, raw) : null;
};
const ic = (p, sz = 18, sw = 2.1, fill = "none") => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="${fill}" stroke="${fill === "none" ? "currentColor" : "none"}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const NOWI = `<circle cx="12" cy="12" r="9"/><path d="M10 8.4v7.2l5.8-3.6z"/>`;
const ROOMI = `<path d="M3 5a9 9 0 0 0 18 0M7 5a5 5 0 0 0 10 0M10.5 5a1.5 1.5 0 0 0 3 0M3 20h18"/>`;
const TVI = `<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>`;
const CHEV = `<path d="M6 9l6 6 6-6"/>`;
const TALKI = `<path d="M4 5h16v11H11l-4 4v-4H4zM8 10.5h8"/>`;
const MOONI = `<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>`;
const SUBI = `<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/>`;
const SURI = `<path d="M6 8a8 8 0 0 0 0 8M3 5a13 13 0 0 0 0 14M18 8a8 8 0 0 1 0 8M21 5a13 13 0 0 1 0 14"/><circle cx="12" cy="12" r="2"/>`;
const NOTEI = `<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>`;
const MICI = `<path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4"/>`;
const BATI = `<path d="M3 8h15v8H3zM21 11v2M6 11v2M9 11v2"/>`;
const PAUSEI = `<rect x="6" y="5" width="4" height="14" rx="1.5"/><rect x="14" y="5" width="4" height="14" rx="1.5"/>`;
const PLAYI = `<path d="M8 5l11 7-11 7z"/>`;
/* play and pause in one: for a TV that only says "on" (it does not tell whether its app plays or pauses) */
const PPI = `<path d="M3.5 6.5v11l8-5.5z"/><rect x="13.5" y="6.5" width="2.8" height="11" rx="1"/><rect x="18.2" y="6.5" width="2.8" height="11" rx="1"/>`;
const PREVI = `<path d="M18 6l-8 6 8 6zM6 6v12"/>`;
const NEXTI = `<path d="M6 6l8 6-8 6zM18 6v12"/>`;
const BACKI = `<path d="M9 14l-4-4 4-4"/><path d="M5 10h9a5 5 0 0 1 0 10h-3"/>`;
const HOMEI = `<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>`;
const MUTEI = `<path d="M4 10v4h4l5 4V6l-5 4z"/><path d="M17 9l5 6M22 9l-5 6"/>`;
const SPKI = `<path d="M4 10v4h4l5 4V6l-5 4z"/><path d="M16.5 9.5a3.5 3.5 0 0 1 0 5"/>`;
const ARR = { up: `<path d="M6 15l6-6 6 6"/>`, down: `<path d="M6 9l6 6 6-6"/>`, left: `<path d="M15 6l-6 6 6 6"/>`, right: `<path d="M9 6l6 6-6 6"/>` };

/* ------------------------------------------------------------------ the room's players */
/* The speaker (music), the TV (its screen, the boxes that feed it), which one sounds and which one the remote steers. */
const players = (ctx, room) => playersOf(ctx, roomMedia(ctx, room));
function playersOf(ctx, ids, { tvFirst = false } = {}) {
  const st = (id) => ctx.hass.states[id];
  const { list: all, canon } = dedupePlayers(ctx, ids);
  const list = all.filter((id) => !BAD.has(st(id)?.state));
  const tvs = list.filter((id) => tvLike(ctx, id));
  const show = tvs.length ? tvShow(ctx, tvs) : null;
  const screen = show?.screen || null;
  const spk = list.find((id) => !tvs.includes(id)) || null;
  const sS = spk && st(spk);
  const off = (id) => !id || ["off", "standby"].includes(st(id)?.state);
  const tvOn = !!show?.on;
  // a room with only a TV shows the TV, on or off
  const tvMode = (tvFirst && tvs.length > 0) || (!!sS && tvSource(sS)) || (!sS && tvs.length > 0) || (tvOn && sS?.state !== "playing");
  const main = tvMode && !(sS && tvSource(sS)) ? show?.id || screen : spk || show?.id || screen;
  // the remote steers the box that is awake (Apple TV, Chromecast …), else the screen
  const ctl = tvs.find((id) => id !== screen && !off(id)) || (!off(screen) ? screen : null) || show?.id || null;
  return { list, canon, tvs, tv: screen, screen, spk, show, tvOn, tvMode, main, ctl };
}
const PADS = {
  apple_tv: { up: "up", down: "down", left: "left", right: "right", ok: "select", back: "menu", home: "home" },
  androidtv_remote: { up: "DPAD_UP", down: "DPAD_DOWN", left: "DPAD_LEFT", right: "DPAD_RIGHT", ok: "DPAD_CENTER", back: "BACK", home: "HOME" },
  androidtv: { up: "UP", down: "DOWN", left: "LEFT", right: "RIGHT", ok: "CENTER", back: "BACK", home: "HOME" },
  samsungtv: { up: "KEY_UP", down: "KEY_DOWN", left: "KEY_LEFT", right: "KEY_RIGHT", ok: "KEY_ENTER", back: "KEY_RETURN", home: "KEY_HOME" },
  roku: { up: "up", down: "down", left: "left", right: "right", ok: "select", back: "back", home: "home" },
  philips_js: { up: "CursorUp", down: "CursorDown", left: "CursorLeft", right: "CursorRight", ok: "Confirm", back: "Back", home: "Home" },
  webostv: { up: "UP", down: "DOWN", left: "LEFT", right: "RIGHT", ok: "ENTER", back: "BACK", home: "HOME" },
};
const platOf = (ctx, id) => ctx.hass.entities?.[id]?.platform || "";
/* The remote entity of a player: on its own device, else one in the same area with the same name. */
function remoteFor(ctx, id) {
  if (!id) return null;
  const dev = ctx.hass.entities?.[id]?.device_id;
  const rems = Object.keys(ctx.hass.states).filter((e) => e.startsWith("remote.") && !BAD.has(ctx.hass.states[e].state));
  return (dev && rems.find((e) => ctx.hass.entities?.[e]?.device_id === dev)) || rems.find((e) => normS(ctx.name(e)) === normS(ctx.name(id)) && ctx.area(e) && ctx.area(e) === ctx.area(id)) || null;
}
/* The d-pad, back and home: { svc, id, map } or null when the player has no way to send them. */
function padFor(ctx, id) {
  const rem = remoteFor(ctx, id);
  if (rem && PADS[platOf(ctx, rem)]) return { svc: "remote", id: rem, map: PADS[platOf(ctx, rem)] };
  if (platOf(ctx, id) === "webostv" && (!ctx.hass.services || ctx.hass.services.webostv?.button)) return { svc: "webostv", id, map: PADS.webostv };
  return null;
}
/* The speaker's own settings: the config/diagnostic siblings on its device. */
function settingsOf(ctx, id) {
  const dev = id && ctx.hass.entities?.[id]?.device_id;
  if (!dev) return { dev: null, items: [] };
  const d = ctx.hass.devices?.[dev];
  const order = { switch: 0, number: 1, select: 2, sensor: 3, binary_sensor: 4 };
  const items = Object.values(ctx.hass.entities || {})
    .filter((e) => e.device_id === dev && e.entity_id !== id && (e.entity_category === "config" || e.entity_category === "diagnostic") && e.entity_id.split(".")[0] in order && ctx.hass.states[e.entity_id])
    .map((e) => e.entity_id)
    .sort((a, b) => order[a.split(".")[0]] - order[b.split(".")[0]] || ctx.name(a).localeCompare(ctx.name(b)));
  return { dev: d ? d.name_by_user || d.name || "" : "", items };
}
/* The numbers and switches that shape the sound field (by translation key, else by name), from the speaker's device. */
function soundSet(ctx, id) {
  const dev = id && ctx.hass.entities?.[id]?.device_id;
  const ents = dev ? Object.values(ctx.hass.entities || {}).filter((e) => e.device_id === dev && ctx.hass.states[e.entity_id] && !BAD.has(ctx.hass.states[e.entity_id].state)) : [];
  const find = (dom, tks, re, not = null) =>
    ents.find((e) => e.entity_id.startsWith(dom + ".") && tks.includes(e.translation_key))?.entity_id || ents.find((e) => e.entity_id.startsWith(dom + ".") && re.test(e.entity_id) && !(not && not.test(e.entity_id)))?.entity_id || null;
  return {
    bal: find("number", ["balance"], /balance/i),
    sub: find("number", ["sub_gain", "subwoofer_level", "sub_level"], /sub(woofer)?_?(gain|level)/i),
    bass: find("number", ["bass_level", "bass"], /[._]bass(_level)?$/i),
    treb: find("number", ["treble_level", "treble"], /[._]treble(_level)?$/i),
    delay: find("number", ["audio_delay"], /audio_delay$/i),
    loud: find("switch", ["loudness"], /[._]loudness$/i),
    cross: find("switch", ["cross_fade", "crossfade"], /[._]cross_?fade$/i),
    auto: find("switch", ["tv_autoplay"], /tv_autoplay$/i),
    leave: find("switch", ["ungroup_on_autoplay"], /ungroup_on_autoplay$/i),
    mic: find("binary_sensor", ["microphone"], /[._]microphone$/i),
    batt: ents.find((e) => e.entity_id.startsWith("sensor.") && ctx.hass.states[e.entity_id].attributes.device_class === "battery")?.entity_id || null,
    sur: find("number", ["surround_level"], /surround_level$/i, /music/i),
    msur: find("number", ["music_surround_level"], /music_surround_level$/i),
    surOn: find("switch", ["surround_enabled"], /surround_enabled$/i),
    subOn: find("switch", ["sub_enabled", "subwoofer_enabled"], /sub(woofer)?_enabled$/i),
    full: find("switch", ["surround_mode", "surround_music_full_volume"], /surround_music_full_volume$/i),
    speech: find("switch", ["dialog_level", "speech_enhancement"], /speech_enhancement|dialog/i),
    night: find("switch", ["night_mode", "night_sound"], /night_(sound|mode)$/i),
    fmt: find("sensor", ["audio_input_format"], /audio_input_format$/i),
  };
}

/* ------------------------------------------------------------------ the layer */
export function layer(ctx, room, opts = {}) {
  const { t, esc } = ctx;
  // the page draws again when any of these change (ctx.st watches)
  const watch = (ids) => ids.forEach((id) => id && ctx.st?.(id));
  watch(roomMedia(ctx, room));
  const P = players(ctx, room);
  if (!P.main) return { html: "" };
  watch(Object.values(soundSet(ctx, P.spk || P.main)));
  watch(settingsOf(ctx, P.spk || P.main).items);
  watch([remoteFor(ctx, P.ctl)]);
  const plan = placed(ctx, room, P);
  const rum = !!plan || settingsOf(ctx, P.spk || P.main).items.length > 0;
  const tab = rum && S.tab[room.id] === "rum" ? "rum" : "plade";
  const sw = rum
    ? `<div class="v5y-seg" role="group" aria-label="${esc(t("Visning af lyden"))}"><button data-act="v5y-tab" data-k="plade" aria-pressed="${tab === "plade"}">${ic(NOWI)}<span>${esc(t("Nu spiller"))}</span></button><button data-act="v5y-tab" data-k="rum" aria-pressed="${tab === "rum"}">${ic(ROOMI)}<span>${esc(t("Lydrummet"))}</span></button></div>`
    : "";
  const body = tab === "rum" ? lydrum(ctx, room, P, plan) : plade(ctx, room, P);
  return {
    html: `<div class="v5y-root${opts.layout === "wide" ? " wide" : ""}" data-room="${esc(room.id)}">${sw}${body}</div>`,
    after: (root) => after(ctx, root),
  };
}

function nowPlaying(ctx, P) {
  const { t } = ctx;
  const s = ctx.hass.states[P.main];
  const a = s?.attributes || {};
  if (P.tvMode) {
    const title = P.screen ? playerName(ctx, P.screen) : t("Tv");
    const via = P.spk && tvSource(ctx.hass.states[P.spk]) ? t("Lyd via {name}", { name: playerName(ctx, P.spk) }) : "";
    return { title, sub: [via, P.show?.on ? P.show.app : t("Slukket")].filter(Boolean).join(" · ") };
  }
  if (s?.state === "playing" || s?.state === "paused") {
    const since = s.state === "playing" && s.last_changed ? t("siden {time}", { time: ctx.fmt.time(s.last_changed) }) : s.state === "paused" ? t("på pause") : "";
    return { title: a.media_title || playerName(ctx, P.main), sub: [a.media_artist || a.media_album_name || a.app_name, since].filter(Boolean).join(" · ") };
  }
  return { title: playerName(ctx, P.main), sub: s?.state === "off" || s?.state === "standby" ? t("Slukket") : t("Stille") };
}
/* Where the volume goes: the speaker when the TV's sound goes through it, else the player itself. */
function volTarget(ctx, P) {
  if (P.tvMode && P.spk && tvSource(ctx.hass.states[P.spk])) return P.spk;
  if (P.tvMode) return [P.ctl, P.screen, P.main].find((id) => id && has(ctx.hass.states[id], F.VOLUME_SET)) || P.main;
  return P.main;
}
/* The TV: a generic set on a slim stand; on, the screen plays what it shows and glows on the wall. */
const cssUrl = (u) => `url(&quot;${String(u).replace(/["\\]/g, (c) => "\\" + c).replace(/&/g, "&amp;")}&quot;)`;
function tvSet(ctx, P) {
  const { t, esc } = ctx;
  const sh = P.show || { on: false, cols: ["#5B8CFF", "#8B6CFF", "#141834"], app: "", title: "", sub: "", pic: "" };
  const on = sh.on, pic = on ? sh.pic : "";
  const [c1, c2, c3] = sh.cols;
  const prog = on && sh.prog ? `<span class="v5y-prog"><i class="${sh.prog.play && !reduced() ? "run" : ""}" style="width:${(sh.prog.at * 100).toFixed(1)}%${sh.prog.play ? `;animation-duration:${Math.max(1, Math.round(sh.prog.left))}s` : ""}"></i></span>` : "";
  const l3 = on && (sh.app || sh.title)
    ? `<div class="v5y-l3">${sh.app ? `<span class="v5y-app"><i></i>${esc(sh.app)}</span>` : ""}${sh.title ? `<b>${esc(sh.title)}</b>` : ""}${sh.sub ? `<small>${esc(sh.sub)}</small>` : ""}${prog}</div>`
    : "";
  const label = on ? t("{tv} viser {what}", { tv: P.screen ? playerName(ctx, P.screen) : t("Tv"), what: [sh.app, sh.title].filter(Boolean).join(", ") || t("noget") }) : t("{tv} er slukket", { tv: P.screen ? playerName(ctx, P.screen) : t("Tv") });
  return `<div class="v5y-tvw${on ? " on" : ""}${sh.logo ? " logo" : ""}${sh.play ? " play" : ""}" data-tvpic="${esc(pic)}" style="--tvc1:${c1};--tvc2:${c2};--tvc3:${c3}" role="img" aria-label="${esc(label)}">
    <div class="v5y-wall"></div>
    <div class="v5y-set"><div class="v5y-glass">
      ${on ? `<div class="v5y-amb"><i></i><i></i><i></i></div>${pic ? `<div class="v5y-bg" style="background-image:${cssUrl(pic)}"></div><div class="v5y-img" style="background-image:${cssUrl(pic)}"></div>` : `<div class="v5y-noimg">${ic(TVI, 40, 1.4)}</div>`}<div class="v5y-scan"></div>${l3}` : ""}
      <div class="v5y-gloss"></div>
    </div><span class="v5y-pled"></span></div>
    <div class="v5y-stand"><i></i><b></b></div>
  </div>`;
}

function plade(ctx, room, P) {
  const { esc } = ctx;
  const tile = tvTile(ctx, P);
  if (!P.tvMode) {
    const group = speakerGroup(ctx, P.main), lead = group[0] || P.main;
    const under = toolPanel(ctx, lead, { group, short: true });
    return `<div class="v5y-view">${playerCard(ctx, lead, { group, vols: [P.main] })}${under}${tile ? `<div class="v5y-tiles one">${tile}</div>` : ""}</div>`;
  }
  return tvPlate(ctx, P, tile);
}
/* The TV with its volume, its remote and its switch. */
function tvPlate(ctx, P, tile = tvTile(ctx, P)) {
  const { esc } = ctx;
  const np = nowPlaying(ctx, P), volId = volTarget(ctx, P);
  return `<div class="v5y-card"><div class="v5y-view"><div class="v5y-hero tv">${tvSet(ctx, P)}</div><div class="v5y-np">${knob(ctx, [volId])}<div class="v5y-nt"><b>${esc(np.title)}</b><span>${esc(np.sub)}</span></div></div>${remote(ctx, P, volId)}</div>${tile ? `<div class="v5y-tiles one">${tile}</div>` : ""}</div>`;
}
/* Musik: the TV that stands where the chosen players do. { tv, html, what (the app) }: the TV itself when it is on and no music plays
   there, when the speaker's source is the TV, or when the TV is the one chosen – else only its switch, while it is on. */
export const tvCard = own("r5-lyd", (ctx, group) => {
  const lead = group[0], st = (id) => ctx.hass.states[id];
  const areas = new Set(group.map((id) => ctx.area(id)).filter(Boolean));
  const near = ctx.entities("media_player").filter((id) => !group.includes(id) && areas.has(ctx.area(id)) && !Array.isArray(st(id)?.attributes?.entity_id));
  // the speaker the TV sounds through comes first
  near.sort((a, b) => tvSource(st(b)) - tvSource(st(a)));
  near.forEach((id) => ctx.st?.(id));
  const tvFirst = tvLike(ctx, lead);
  const P = playersOf(ctx, [lead, ...near], { tvFirst });
  if (BAD.has(st(lead)?.state) || !P.tvs.length) return { tv: false, html: "" };
  const rem = remoteFor(ctx, P.ctl);
  if (rem) ctx.st?.(rem);
  if (P.tvMode && (tvFirst || P.tvOn)) return { tv: true, what: P.tvOn ? P.show?.app || ctx.t("Tv") : "", html: `<div class="v5y-root mu-tv">${tvPlate(ctx, P)}</div>` };
  return { tv: false, html: P.tvOn ? `<div class="v5y-root mu-tv"><div class="v5y-tiles one">${tvTile(ctx, P)}</div></div>` : "" };
});
/* The TV as one switch. */
function tvTile(ctx, P) {
  const { t, esc } = ctx;
  const tvS = P.screen && ctx.hass.states[P.screen];
  if (!tvS) return "";
  const tvName = playerName(ctx, P.screen);
  // a TV that can't be turned on from Home Assistant (webOS without its wake-up automation) is only turned off here
  const noOn = !P.tvOn && !has(tvS, F.TURN_ON);
  return `<button class="v5y-tile tvt${P.tvOn ? " on" : ""}" data-act="v5y-tv" data-id="${esc(P.screen)}" aria-pressed="${P.tvOn}"${noOn ? " disabled" : ""} aria-label="${esc(P.tvOn ? t("{name} er tændt. Tryk for at slukke", { name: tvName }) : t("{name} er slukket. Tryk for at tænde", { name: tvName }))}"><span class="v5y-ti">${ic(TVI, 18, 2.2)}</span><span class="v5y-tt"><b>${esc(t("Tv"))}</b><small>${esc(P.tvOn ? (P.show?.app ? P.show.app : t("Tændt")) : t("Slukket"))}</small></span><span class="v5y-tg"><i></i></span></button>`;
}

/* The TV's remote: only what the players support. */
function remote(ctx, P, volId) {
  const { t, esc } = ctx;
  if (!P.tvOn || !P.ctl) return "";
  const cS = ctx.hass.states[P.ctl];
  if (!cS) return "";
  const name = playerName(ctx, P.ctl);
  // sources and apps: the steered player's, else the screen's
  const srcEnt = [P.ctl, P.screen].find((id) => id && has(ctx.hass.states[id], F.SELECT_SOURCE) && (ctx.hass.states[id].attributes.source_list || []).length);
  let srcs = "";
  if (srcEnt) {
    const a = ctx.hass.states[srcEnt].attributes, cur = a.source;
    const list = [cur, ...(a.source_list || []).filter((x) => x !== cur)].filter((x) => typeof x === "string" && x).slice(0, 60);
    srcs = `<div class="v5y-srcs" role="group" aria-label="${esc(t("Kilde på {name}", { name: playerName(ctx, srcEnt) }))}">${list.map((x) => `<button data-act="v5y-src" data-id="${esc(srcEnt)}" data-k="${esc(x)}" aria-pressed="${x === cur}">${x === cur ? "<i></i>" : ""}${esc(x)}</button>`).join("")}</div>`;
  }
  const pad = padFor(ctx, P.ctl);
  const pb = (k, cls, icon, label) => `<button class="${cls}" data-act="v5y-pad" data-svc="${pad.svc}" data-id="${esc(pad.id)}" data-cmd="${esc(pad.map[k])}" aria-label="${esc(label)}">${icon}</button>`;
  const dpad = pad
    ? `<div class="v5y-pad" role="group" aria-label="${esc(t("Piletaster"))}">${pb("up", "v5y-pu", ic(ARR.up, 20, 2.6), t("Op"))}${pb("left", "v5y-pl", ic(ARR.left, 20, 2.6), t("Venstre"))}${pb("ok", "v5y-po", `<span>OK</span>`, t("Vælg"))}${pb("right", "v5y-pr", ic(ARR.right, 20, 2.6), t("Højre"))}${pb("down", "v5y-pd", ic(ARR.down, 20, 2.6), t("Ned"))}</div>`
    : "";
  // 0.61.1: a TV reports "on" while an app plays or pauses (LG, Samsung): then the button shows both, not "play"
  const playing = cS.state === "playing", known = playing || cS.state === "paused";
  const tr = has(cS, F.PAUSE) || has(cS, F.PLAY)
    ? `<div class="v5y-tr">${has(cS, F.PREV) ? `<button class="v5y-rb" data-act="v5y-cmd" data-id="${esc(P.ctl)}" data-k="media_previous_track" aria-label="${esc(t("Tilbage på {name}", { name }))}">${ic(PREVI, 17, 2.2)}</button>` : ""}<button class="v5y-pp" data-act="v5y-cmd" data-id="${esc(P.ctl)}" data-k="media_play_pause" aria-label="${esc(playing ? t("Pause på {name}", { name }) : known ? t("Afspil på {name}", { name }) : t("Afspil eller pause på {name}", { name }))}">${playing ? ic(PAUSEI, 20, 0, "currentColor") : known ? ic(PLAYI, 20, 0, "currentColor") : ic(PPI, 22, 0, "currentColor")}</button>${has(cS, F.NEXT) ? `<button class="v5y-rb" data-act="v5y-cmd" data-id="${esc(P.ctl)}" data-k="media_next_track" aria-label="${esc(t("Frem på {name}", { name }))}">${ic(NEXTI, 17, 2.2)}</button>` : ""}</div>`
    : "";
  // volume steps for a player the knob doesn't turn (a TV with only up/down), mute for the one it does
  const stepId = [P.ctl, P.screen].find((id) => id && id !== volId && has(ctx.hass.states[id], F.VOLUME_STEP) && !(P.spk && tvSource(ctx.hass.states[P.spk])) && !has(ctx.hass.states[id], F.VOLUME_SET));
  const vS = ctx.hass.states[volId], muted = !!vS?.attributes?.is_volume_muted;
  const keys = [
    pad ? pb("back", "v5y-rk", ic(BACKI, 18, 2.2), t("Tilbage")) : "",
    pad ? pb("home", "v5y-rk", ic(HOMEI, 18, 2.2), t("Hjem")) : "",
    stepId ? `<button class="v5y-rk" data-act="v5y-cmd" data-id="${esc(stepId)}" data-k="volume_down" aria-label="${esc(t("Lavere"))}"><b>−</b></button><button class="v5y-rk" data-act="v5y-cmd" data-id="${esc(stepId)}" data-k="volume_up" aria-label="${esc(t("Højere"))}"><b>+</b></button>` : "",
    vS && has(vS, F.VOLUME_MUTE) ? `<button class="v5y-rk${muted ? " on" : ""}" data-act="v5y-mute" data-id="${esc(volId)}" aria-pressed="${muted}" aria-label="${esc(t("Lyd fra på {name}", { name: playerName(ctx, volId) }))}">${ic(muted ? MUTEI : SPKI, 18, 2.2)}</button>` : "",
  ].join("");
  if (!srcs && !dpad && !tr && !keys) return "";
  return `<div class="v5y-rem" role="group" aria-label="${esc(t("Fjernbetjening til {name}", { name }))}">${srcs}<div class="v5y-rrow${dpad ? "" : " nopad"}">${dpad}<div class="v5y-rcol">${tr}${keys ? `<div class="v5y-keys">${keys}</div>` : ""}</div></div></div>`;
}

/* ------------------------------------------------------------------ Lydrummet */
const SEATS = { sofa: "sofaen", corner: "sofaen", chaise: "sofaen", arm: "lænestolen", beanbag: "sækkestolen", bed2: "sengen", bed1: "sengen", table: "spisebordet", tround: "bordet", desk: "skrivebordet", standd: "skrivebordet" };
/* The room's players placed in Husbyggeren (in or on the edge of the room), its walls, openings and furniture. */
function placed(ctx, room, P) {
  if (room.pseudo || !Array.isArray(room.pts) || room.pts.length < 3 || typeof House.houseModel !== "function") return null;
  let H;
  try {
    H = House.houseModel(ctx);
  } catch (err) {
    return null;
  }
  const r = (H.rooms || []).find((x) => x.id === room.id);
  if (!r || !Array.isArray(r.pts) || r.pts.length < 3) return null;
  const pts = r.pts;
  const inside = (x, y) => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const edgeDist = (x, y) => {
    let best = Infinity;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, ay] = pts[j], [bx, by] = pts[i], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
      const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)), px = ax + k * dx - x, py = ay + k * dy - y;
      best = Math.min(best, Math.hypot(px, py));
    }
    return best;
  };
  const isIn = (x, y) => Number.isFinite(x) && Number.isFinite(y) && (inside(x, y) || edgeDist(x, y) <= 14);
  const items = (H.items || [])
    .filter((i) => (i.type === "speaker" || i.type === "tv") && i.ent && isIn(i.x, i.y))
    .map((i) => ({ ...i, ent: P.canon[i.ent] || i.ent }))
    .filter((i) => P.list.includes(i.ent));
  if (!items.length) return null;
  const furn = (H.items || []).filter((i) => i.type === "furn" && inside(i.x, i.y));
  const opens = (H.items || []).filter((i) => ["door", "window", "port"].includes(i.type) && Number.isFinite(i.x) && edgeDist(i.x, i.y) <= 12);
  return { pts, items, furn, opens, edgeDist, inside };
}

/* The plan's geometry: the room turned so the sounding speaker is at the top, scaled into the card. */
const VW = 330;
function planGeo(plan, src) {
  const pts = plan.pts, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  // which way the speaker plays: a drawn soundbar/TV faces its front (local +y), a marker faces away from its wall
  let f;
  if (src.w && src.rot != null) {
    const a = ((src.rot || 0) * Math.PI) / 180;
    f = [-Math.sin(a), Math.cos(a)];
    if (!plan.inside(src.x + f[0] * 24, src.y + f[1] * 24) && plan.inside(src.x - f[0] * 24, src.y - f[1] * 24)) f = [-f[0], -f[1]];
  } else {
    let best = null;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, ay] = pts[j], [bx, by] = pts[i], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
      const k = Math.max(0, Math.min(1, ((src.x - ax) * dx + (src.y - ay) * dy) / (L * L))), d = Math.hypot(ax + k * dx - src.x, ay + k * dy - src.y);
      if (!best || d < best.d) {
        let n = [-dy / L, dx / L];
        if (!plan.inside(ax + k * dx + n[0] * 6, ay + k * dy + n[1] * 6)) n = [-n[0], -n[1]];
        best = { d, n };
      }
    }
    const W = Math.max(...xs) - Math.min(...xs), H = Math.max(...ys) - Math.min(...ys);
    if (best && best.d < 0.3 * Math.min(W, H)) f = best.n;
    else {
      const L = Math.hypot(cx - src.x, cy - src.y) || 1;
      f = [(cx - src.x) / L, (cy - src.y) / L];
    }
  }
  const ang = Math.atan2(f[1], f[0]);
  const turn = (((Math.round((Math.PI / 2 - ang) / (Math.PI / 2)) % 4) + 4) % 4) * (Math.PI / 2);
  const co = Math.cos(turn), si = Math.sin(turn);
  const rot = (x, y) => [(x - cx) * co - (y - cy) * si, (x - cx) * si + (y - cy) * co];
  const rp = pts.map((p) => rot(p[0], p[1]));
  const rw = Math.max(...rp.map((p) => p[0])) - Math.min(...rp.map((p) => p[0])) || 1, rh = Math.max(...rp.map((p) => p[1])) - Math.min(...rp.map((p) => p[1])) || 1;
  const pad = 14;
  const VH = Math.round(Math.max(210, Math.min(300, ((VW - 2 * pad) * rh) / rw + 2 * pad)));
  const k = Math.min((VW - 2 * pad) / rw, (VH - 2 * pad) / rh);
  const T = (x, y) => {
    const [a, b] = rot(x, y);
    return [VW / 2 + a * k, VH / 2 + b * k];
  };
  const m = [k * co, k * si, -k * si, k * co, VW / 2 - (k * co * cx - k * si * cy), VH / 2 - (k * si * cx + k * co * cy)];
  const fv = [f[0] * co - f[1] * si, f[0] * si + f[1] * co];
  const th = Math.atan2(fv[1], fv[0]) - Math.PI / 2;
  let [ax, ay] = T(src.x, src.y);
  ax += fv[0] * 6;
  ay += fv[1] * 6;
  const c = Math.cos(th), s = Math.sin(th);
  const W = (lx, ly) => [ax + lx * c - ly * s, ay + lx * s + ly * c];
  const L = (x, y) => [(x - ax) * c + (y - ay) * s, -(x - ax) * s + (y - ay) * c];
  const depth = Math.max(...pts.map((p) => L(...T(p[0], p[1]))[1]));
  return { T, m: m.map((v) => v.toFixed(4)).join(" "), VH, k, A: [ax, ay], th, W, L, RMAX: Math.max(60, depth * 0.94), g: Math.max(60, depth * 0.94) / 206 };
}

/* What the field is now (or while a finger moves it): reach, width, lean, bass, speech, night. */
const numOf = (ctx, id) => {
  if (!id) return null;
  const p = S.pv[id];
  if (p && p.until > Date.now()) return p.v;
  const v = parseFloat(ctx.hass.states[id]?.state);
  return Number.isFinite(v) ? v : null;
};
const isOn = (ctx, id) => !!id && ctx.hass.states[id]?.state === "on";
function fieldTarget(ctx, P, set, geo, music, volId) {
  const vol = volOf(ctx, volId) ?? 30;
  const lvl = (music ? numOf(ctx, set.msur) ?? numOf(ctx, set.sur) : numOf(ctx, set.sur) ?? numOf(ctx, set.msur)) ?? 0;
  let W = set.surOn ? (isOn(ctx, set.surOn) ? 1.05 + lvl * 0.025 : 0.6) : set.sur || set.msur ? 1.05 + lvl * 0.025 : 0.95;
  if (music && set.full && isOn(ctx, set.surOn) && !isOn(ctx, set.full)) W *= 0.9;
  const subg = numOf(ctx, set.sub), bass = numOf(ctx, set.bass);
  const so = set.sub || set.subOn ? (!set.subOn || isOn(ctx, set.subOn) ? 0.22 + ((Math.max(-15, Math.min(15, subg ?? 0)) + 15) / 30) * 0.55 : 0) : bass != null ? 0.15 + ((Math.max(-10, Math.min(10, bass)) + 10) / 20) * 0.4 : 0;
  const bal = numOf(ctx, set.bal) ?? 0;
  return { R: geo.RMAX * Math.sqrt(Math.max(0, Math.min(100, vol)) / 100), W, sh: (bal / 100) * 0.3 * geo.RMAX, nm: isOn(ctx, set.night) ? 1 : 0, so, sr: 150 + (subg ?? (bass ?? 0) * 1.5) * 4, sp: isOn(ctx, set.speech) ? 1 : 0 };
}
const FN = [0.18, 0.36, 0.56, 0.78, 1], FNI = [0.5, 0.64, 0.77, 0.89, 1];
const f1 = (v) => (+v).toFixed(1);
/* The field's shapes for given values: one function for the first drawing and for every frame after. */
function fieldShapes(geo, d) {
  const deg = ((geo.th * 180) / Math.PI).toFixed(2);
  const lobe = (i) => {
    const f = FN[i] + (FNI[i] - FN[i]) * d.nm, ry = Math.max(0.5, d.R * f), rx = ry * d.W, cxl = d.sh * f;
    const [x0, y0] = geo.W(cxl - rx, 0), [x1, y1] = geo.W(cxl + rx, 0);
    return `M${f1(x0)} ${f1(y0)}A${f1(rx)} ${f1(ry)} ${deg} 0 0 ${f1(x1)} ${f1(y1)}Z`;
  };
  const g = geo.g;
  const P = (pts) => "M" + pts.map((p) => geo.W(p[0], p[1]).map(f1).join(" ")).join("L") + "Z";
  const sx = d.sh * 0.5;
  const tip = geo.W(d.sh, d.R);
  const [sgx, sgy] = geo.W(d.sh * 0.3, d.R * 0.42);
  return {
    c: [0, 1, 2, 3, 4].map(lobe),
    sub: { cx: f1(sgx), cy: f1(sgy), rx: f1(d.sr * g * Math.min(1, 0.35 + d.R / geo.RMAX)), ry: f1(d.R * 0.55 + 26 * g), transform: `rotate(${deg} ${f1(sgx)} ${f1(sgy)})`, opacity: (d.so * (d.act ? 1 : 0.4)).toFixed(3) },
    sp: { d: P([[-12 * g, 1], [12 * g, 1], [sx + 34 * g, 116 * g], [sx - 34 * g, 116 * g]]), opacity: (d.sp * (d.act ? 0.9 : 0.35)).toFixed(3) },
    hd: [Math.max(18, Math.min(VW - 18, tip[0])), Math.max(18, Math.min(geo.VH - 18, tip[1]))],
  };
}
/* Furniture, doors and windows from Husbyggeren, in the house's own coordinates (the plan's matrix places them). */
function furnSvg(f) {
  const w = +f.w || 60, h = +f.h || 60, fk = f.fk || "";
  const tr = `transform="translate(${f1(f.x)} ${f1(f.y)}) rotate(${+f.rot || 0})"`;
  const R = (x, y, ww, hh, cls, rx = 8) => `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(ww)}" height="${f1(hh)}" rx="${rx}" class="${cls}" vector-effect="non-scaling-stroke"/>`;
  if (fk === "rug") return `<g ${tr}>${R(-w / 2, -h / 2, w, h, "v5y-rug", 10)}</g>`;
  if (["sofa", "corner", "chaise"].includes(fk)) return `<g ${tr}>${R(-w / 2, -h / 2, w, h, "v5y-fu", 12)}${R(-w / 2 + 2, -h / 2 + 2, w - 4, h * 0.24, "v5y-fc", 6)}${R(-w / 2 + 2, -h / 2 + 2, w * 0.07, h - 4, "v5y-fc", 6)}${R(w / 2 - 2 - w * 0.07, -h / 2 + 2, w * 0.07, h - 4, "v5y-fc", 6)}</g>`;
  if (fk === "arm" || fk === "beanbag") return `<g ${tr}>${R(-w / 2, -h / 2, w, h, "v5y-fu", 14)}${R(-w / 2 + 2, -h / 2 + 2, w - 4, h * 0.26, "v5y-fc", 6)}</g>`;
  if (["tvbench", "sideboard", "shelf", "piano", "dresser", "wardrobe"].includes(fk)) return `<g ${tr}>${R(-w / 2, -h / 2, w, h, "v5y-fw", 5)}</g>`;
  if (["plant"].includes(fk)) return `<g ${tr}><circle r="${f1(Math.min(w, h) / 2)}" class="v5y-fp" vector-effect="non-scaling-stroke"/></g>`;
  if (["tround", "pouf", "sidet", "stool"].includes(fk)) return `<g ${tr}><ellipse rx="${f1(w / 2)}" ry="${f1(h / 2)}" class="v5y-fu" vector-effect="non-scaling-stroke"/></g>`;
  return `<g ${tr}>${R(-w / 2, -h / 2, w, h, "v5y-fu", 8)}</g>`;
}
function openSvg(o) {
  const w = +o.w || 60, tr = `transform="translate(${f1(o.x)} ${f1(o.y)}) rotate(${+o.ang || 0})"`;
  if (o.type === "window") return `<g ${tr}><rect x="${f1(-w / 2)}" y="-5" width="${f1(w)}" height="10" rx="2" class="v5y-win" vector-effect="non-scaling-stroke"/></g>`;
  const sd = (o.side || 1) > 0 ? 1 : -1;
  return `<g ${tr}><path d="M${f1(-w / 2)} 0H${f1(w / 2)}" class="v5y-gap" vector-effect="non-scaling-stroke"/><path d="M${f1(-w / 2)} 0L${f1(-w / 2)} ${f1(sd * w)}M${f1(w / 2)} 0A${f1(w)} ${f1(w)} 0 0 ${sd > 0 ? 1 : 0} ${f1(-w / 2)} ${f1(sd * w)}" class="v5y-door" vector-effect="non-scaling-stroke"/></g>`;
}

function planOf(ctx, room, P, plan, { music, src, volId, set }) {
  const { t, esc } = ctx;
  // the sounding speaker's drawn place: a soundbar first, else the one nearest the TV, else the first
  const mine = plan.items.filter((i) => i.ent === src && i.type === "speaker");
  const tvIt = plan.items.find((i) => i.type === "tv");
  const near = (i) => (tvIt ? Math.hypot(i.x - tvIt.x, i.y - tvIt.y) : 0);
  const main = mine.find((i) => i.w && i.w > (i.h || i.w) * 2.5) || mine.slice().sort((a, b) => near(a) - near(b))[0] || plan.items.find((i) => i.ent === src) || tvIt || plan.items[0];
  const geo = planGeo(plan, main);
  const tgt = fieldTarget(ctx, P, set, geo, music, volId);
  const sS = ctx.hass.states[src], act = music ? sS?.state === "playing" : P.tvOn || sS?.state === "playing";
  tgt.act = act ? 1 : 0;
  S.geo[room.id] = { geo, music, volId, set, src, seats: [] };
  const shown = S.disp[room.id] && !reduced() ? { ...S.disp[room.id], act: tgt.act } : reduced() ? tgt : { ...tgt, R: 0 };
  S.disp[room.id] = shown;
  S.tgt = S.tgt || {};
  S.tgt[room.id] = tgt;
  const sh = fieldShapes(geo, shown);
  const col = music ? "#6250d6" : "#1F64B8", fillc = music ? "#8B6CFF" : "#3B82D6";
  const rid = String(room.id).replace(/[^a-z0-9]/gi, "");
  const poly = plan.pts.map((p) => geo.T(p[0], p[1]).map(f1).join(",")).join(" ");
  // other things placed: the speaker's other drawn places (its rear speakers), other players, the TV
  const dots = [], labels = [], seen = new Set();
  for (const it of plan.items) {
    const [x, y] = geo.T(it.x, it.y);
    const s = ctx.hass.states[it.ent], play = s?.state === "playing", isMain = it === main;
    if (it.type === "tv") {
      const on = !!P.show?.on && (it.ent === P.screen || P.tvs.includes(it.ent));
      const w = +it.w || 60, h = +it.h || 6;
      const rotd = it.w && it.rot != null ? +it.rot || 0 : (Math.atan2(-(geo.A[0] - x), geo.A[1] - y) * 180) / Math.PI;
      dots.push(`<g transform="matrix(${geo.m})"><g transform="translate(${f1(it.x)} ${f1(it.y)}) rotate(${f1(rotd)})">${on ? `<path d="M${f1(-w / 2)} ${f1(h / 2)}L${f1(w / 2)} ${f1(h / 2)}L${f1(w * 0.8)} ${f1(h / 2 + w * 0.7)}L${f1(-w * 0.8)} ${f1(h / 2 + w * 0.7)}Z" class="v5y-beam"/>` : ""}<rect x="${f1(-w / 2)}" y="${f1(-h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="2" class="v5y-tvr${on ? " on" : ""}" vector-effect="non-scaling-stroke"/></g></g>`);
    } else if (!isMain) dots.push(`${play ? [0.5, 1].map((f, j) => `<circle class="v5y-ring" cx="${f1(x)}" cy="${f1(y)}" r="${f1(14 + 16 * f)}" style="animation-delay:${j * 1.2}s"/>`).join("") : ""}<circle cx="${f1(x)}" cy="${f1(y)}" r="${it.ent === src ? 5.5 : 7}" class="v5y-dot${it.ent === src ? " v5y-sat" : ""}${play ? " on" : ""}"/>`);
    if (!seen.has(it.ent) && (isMain || it.ent !== src)) {
      seen.add(it.ent);
      const [lx, ly] = isMain ? geo.A : [x, y];
      // a TV's name beside it (its soundbar's name sits above), other speakers' names under their dot
      const side = it.type === "tv" ? (lx + ((+it.w || 60) * geo.k) / 2 + 6 < VW - 70 ? "r" : "l") : "";
      const sx = side === "r" ? lx + ((+it.w || 60) * geo.k) / 2 + 6 : side === "l" ? lx - ((+it.w || 60) * geo.k) / 2 - 6 : lx;
      labels.push(`<span class="v5y-nm${isMain ? " main" : ""}${side ? " v5y-nm" + side : ""}" style="left:${((sx / VW) * 100).toFixed(2)}%;top:${((ly / geo.VH) * 100).toFixed(2)}%">${esc(playerName(ctx, it.ent))}</span>`);
    }
  }
  const [ax, ay] = geo.A;
  const thd = ((geo.th * 180) / Math.PI).toFixed(1);
  const mainShape = main.w && main.w > (main.h || main.w) * 2.5 ? `<rect x="${f1(ax - 26)}" y="${f1(ay - 9)}" width="52" height="8" rx="4" class="v5y-bar" transform="rotate(${thd} ${f1(ax)} ${f1(ay - 5)})"/>` : `<circle cx="${f1(ax)}" cy="${f1(ay - 4)}" r="8" class="v5y-dot main"/>`;
  // seats for the legend ("Lyden når sofaen")
  const seats = plan.furn.filter((f) => SEATS[f.fk]).map((f) => ({ n: SEATS[f.fk], p: geo.T(f.x, f.y), sofa: /sofaen|lænestolen/.test(SEATS[f.fk]) })).sort((a, b) => b.sofa - a.sofa);
  S.geo[room.id].seats = seats;
  const leg = legend(ctx, room, shown.R ? shown : tgt, tgt, set, music);
  const tags = [];
  const fmt = set.fmt && ctx.hass.states[set.fmt]?.state;
  if (!music && fmt && !/^(no|intet|none|ingen)/i.test(fmt)) tags.push([fmt, "fmt"]);
  if (isOn(ctx, set.speech)) tags.push([t("Tale fremhævet"), "sp"]);
  if (isOn(ctx, set.night)) tags.push([t("Natlyd"), "nt"]);
  if (set.surOn && !isOn(ctx, set.surOn)) tags.push([t("Surround fra"), "off"]);
  if (set.subOn && !isOn(ctx, set.subOn)) tags.push([t("Subwoofer fra"), "off"]);
  const canDrag = !!volId && has(ctx.hass.states[volId], F.VOLUME_SET);
  const svg = `<svg viewBox="0 0 ${VW} ${geo.VH}" aria-hidden="true"><defs><clipPath id="v5y-clip-${rid}"><polygon points="${poly}"/></clipPath>
      <radialGradient id="v5y-subg-${rid}" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFB547" stop-opacity=".75"/><stop offset=".55" stop-color="#FFC46B" stop-opacity=".3"/><stop offset="1" stop-color="#FFD58A" stop-opacity="0"/></radialGradient>
      <linearGradient id="v5y-speech-${rid}" gradientUnits="userSpaceOnUse" x1="${f1(ax)}" y1="${f1(ay)}" x2="${f1(geo.W(0, 116 * geo.g)[0])}" y2="${f1(geo.W(0, 116 * geo.g)[1])}"><stop offset="0" stop-color="#FFF3D6" stop-opacity=".95"/><stop offset=".55" stop-color="#FFD58A" stop-opacity=".8"/><stop offset="1" stop-color="#FFB547" stop-opacity=".15"/></linearGradient></defs>
    <polygon points="${poly}" class="v5y-floor"/>
    <g clip-path="url(#v5y-clip-${rid})"><g transform="matrix(${geo.m})">${plan.furn.map(furnSvg).join("")}</g></g>
    <g clip-path="url(#v5y-clip-${rid})" style="--fc:${col};--ff:${fillc}">
      <ellipse data-f="sub" class="v5y-sub" fill="url(#v5y-subg-${rid})" cx="${sh.sub.cx}" cy="${sh.sub.cy}" rx="${sh.sub.rx}" ry="${sh.sub.ry}" transform="${sh.sub.transform}" opacity="${sh.sub.opacity}"/>
      <g class="v5y-field">${sh.c.map((d, i) => `<path data-f="c${i}" d="${d}" class="v5y-lobe l${i}${act ? "" : " still"}"/>`).reverse().join("")}</g>
      <path data-f="sp" d="${sh.sp.d}" fill="url(#v5y-speech-${rid})" opacity="${sh.sp.opacity}"/>
      ${act ? [0, 1].map((j) => `<g class="v5y-pulse${j ? " p2" : ""}" style="transform-origin:${f1(ax)}px ${f1(ay)}px"><path data-f="c4" d="${sh.c[4]}" class="v5y-pl"/></g>`).join("") : ""}
      ${dots.join("")}
    </g>
    <polygon points="${poly}" class="v5y-walls"/>
    <g transform="matrix(${geo.m})">${plan.opens.map(openSvg).join("")}</g>
    ${mainShape}
  </svg>`;
  const legHtml = `<div class="v5y-leg" aria-live="polite"><span>${esc(leg.eye)}</span><b>${esc(leg.main)}</b></div>`;
  const hd = canDrag ? `<div class="v5y-hd" data-room="${esc(room.id)}" style="left:${((sh.hd[0] / VW) * 100).toFixed(2)}%;top:${((sh.hd[1] / geo.VH) * 100).toFixed(2)}%" aria-hidden="true"><span></span></div>` : "";
  const planHtml = `<div class="v5y-plan${act ? " act" : ""}${music ? "" : " tvm"}" data-room="${esc(room.id)}" style="aspect-ratio:${VW} / ${geo.VH}">${svg}${labels.join("")}${tags.length ? `<div class="v5y-tags">${tags.map(([n, k]) => `<span class="v5y-tag ${k}">${esc(n)}</span>`).join("")}</div>` : ""}${legHtml}<span class="v5y-sr2">${esc(leg.sr)}</span>${hd}</div>`;
  return planHtml;
}
const sgn = (v) => (v > 0 ? "+" + v : v < 0 ? "−" + Math.abs(v) : "0");
/* The words under the field: how far the sound reaches (to the room's own sofa, bed or table, when it has one). */
function legend(ctx, room, d, tgt, set, music) {
  const { t } = ctx;
  const G = S.geo[room.id], geo = G?.geo;
  const vol = G ? volOf(ctx, G.volId) : null;
  const R = tgt.R, rel = geo ? R / geo.RMAX : 0;
  let reach = "";
  const seat = (G?.seats || [])[0];
  if (seat && geo) {
    const [lx, ly] = geo.L(seat.p[0], seat.p[1]);
    const rho = ly <= 0 || R < 1 ? 99 : Math.hypot((lx - tgt.sh) / (R * tgt.W), ly / R);
    reach = rho <= 1 ? t("Lyden når {seat}", { seat: t(seat.n) }) : rho <= 1.3 ? t("Lyden når næsten {seat}", { seat: t(seat.n) }) : rel < 0.3 ? t("Lyden bliver tæt på") : t("Lyden når ikke {seat}", { seat: t(seat.n) });
    if (rho <= 1 && rel > 0.93) reach = t("Lyden fylder hele rummet");
  } else reach = rel < 0.3 ? t("Lyden bliver tæt på") : rel < 0.7 ? t("Lyden når midt i rummet") : rel < 0.93 ? t("Lyden når langt ind i rummet") : t("Lyden fylder hele rummet");
  const act = !!tgt.act;
  const eye = `${act ? t("Lydstyrke") : t("På pause")}${vol != null ? ` · ${vol}` : ""}`, main = act ? reach : t("Stille i rummet");
  return { eye, main, sr: act ? reach + "." + (isOn(ctx, set.speech) ? " " + t("Tale er fremhævet.") : "") + (isOn(ctx, set.night) ? " " + t("Natlyd er slået til.") : "") : t("Der er stille i rummet.") };
}
/* Move the field to new values in place (a frame of the animation, or a finger on the handle). */
function applyField(planEl, room, d) {
  const G = S.geo[room];
  if (!planEl || !G) return;
  const sh = fieldShapes(G.geo, d);
  for (const el of planEl.querySelectorAll("[data-f]")) {
    const f = el.dataset.f;
    if (f[0] === "c") el.setAttribute("d", sh.c[+f.slice(1)]);
    else if (f === "sub") {
      for (const a of ["cx", "cy", "rx", "ry", "transform", "opacity"]) el.setAttribute(a, sh.sub[a]);
    } else if (f === "sp") {
      el.setAttribute("d", sh.sp.d);
      el.setAttribute("opacity", sh.sp.opacity);
    }
  }
  const hd = planEl.querySelector(".v5y-hd");
  if (hd && !hd.classList.contains("drag")) {
    hd.style.left = ((sh.hd[0] / VW) * 100).toFixed(2) + "%";
    hd.style.top = ((sh.hd[1] / G.geo.VH) * 100).toFixed(2) + "%";
  }
}
const KEYS = ["R", "W", "sh", "nm", "so", "sr", "sp"];
const EPS = { R: 0.3, W: 0.002, sh: 0.3, nm: 0.004, so: 0.004, sr: 0.3, sp: 0.004 };
/* After a render: the field eases to where it should be; the TVs get their picture's colours. */
function after(ctx, root) {
  try {
    paintPics(ctx);
  } catch (err) {
    /* colours are a nicety */
  }
  const planEl = root.querySelector?.(".v5y-plan");
  if (!planEl) return;
  const room = planEl.dataset.room, tgt = S.tgt?.[room];
  if (!tgt) return;
  if (reduced()) {
    S.disp[room] = { ...tgt };
    applyField(planEl, room, tgt);
    return;
  }
  if (S.raf) cancelAnimationFrame(S.raf);
  let last = 0;
  const step = (now) => {
    const el = ctx.root.querySelector(`.v5y-plan[data-room="${CSS.escape(room)}"]`);
    if (!el) return (S.raf = null);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    const T = S.tgt[room], d = { ...(S.disp[room] || T) }, k = 1 - Math.exp(-dt / 0.2);
    let done = true;
    for (const key of KEYS) {
      const diff = T[key] - d[key];
      if (Math.abs(diff) <= EPS[key]) d[key] = T[key];
      else {
        d[key] += diff * k;
        done = false;
      }
    }
    d.act = T.act;
    S.disp[room] = d;
    applyField(el, room, d);
    S.raf = done ? null : requestAnimationFrame(step);
  };
  S.raf = requestAnimationFrame(step);
}
/* "Stue Bas" on the device "Stue" → "Bas" */
function short(ctx, id, dev) {
  let n = ctx.name(id);
  const devId = ctx.hass.entities?.[id]?.device_id;
  const player = devId ? Object.values(ctx.hass.entities || {}).find((e) => e.device_id === devId && e.entity_id.startsWith("media_player."))?.entity_id : null;
  for (const p of [dev, ctx.hass.devices?.[devId]?.name, player && ctx.name(player)].filter(Boolean)) if (n.toLowerCase().startsWith(p.toLowerCase() + " ") && n.length > p.length + 1) n = n.slice(p.length + 1);
  return n.charAt(0).toUpperCase() + n.slice(1);
}

/* ------------------------------------------------------------------ Lydrummet: what shapes the sound */
const PRESETS = [["Neutral", 0, 0], ["Varm", 4, -2], ["Klar", -2, 4], ["Aften", -4, -1]];
const CW = 326, CH = 168, CMID = 78, CAMP = 56;
const lim = (ctx, id) => {
  const a = ctx.hass.states[id]?.attributes || {};
  return { min: +(a.min ?? -10), max: +(a.max ?? 10), step: +(a.step ?? 1) || 1 };
};
const curveY = (v, l) => CMID - (v / (Math.max(Math.abs(l.min), Math.abs(l.max)) || 1)) * CAMP;
const curveD = (b, t) => `M0 ${f1(b)}C96 ${f1(b)} 96 ${CMID} 163 ${CMID}C230 ${CMID} 230 ${f1(t)} ${CW} ${f1(t)}`;

function klang(ctx, set) {
  const { t, esc } = ctx;
  if (!set.bass && !set.treb && !set.bal) return "";
  const b = numOf(ctx, set.bass) ?? 0, tr = numOf(ctx, set.treb) ?? 0;
  let curve = "";
  if (set.bass || set.treb) {
    const lb = lim(ctx, set.bass), lt = lim(ctx, set.treb), by = curveY(b, lb), ty = curveY(tr, lt), d = curveD(by, ty);
    const part = (k, id, name, v, l, y) =>
      !id
        ? ""
        : `<span class="v5s-h ${k}" style="top:${((y / CH) * 100).toFixed(2)}%"></span><span class="v5s-l ${k}">${esc(name)} <b>${sgn(v)}</b></span><input class="v5y-sr" type="range" min="${l.min}" max="${l.max}" step="${l.step}" value="${v}" data-in="v5s-num" data-id="${esc(id)}" aria-label="${esc(name)}">`;
    curve = `<div class="v5s-curve" data-b="${esc(set.bass || "")}" data-t="${esc(set.treb || "")}" data-bv="${b}" data-tv="${tr}"><svg viewBox="0 0 ${CW} ${CH}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="v5s-g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FFB547"/><stop offset=".5" stop-color="#9B83FF"/><stop offset="1" stop-color="#2CC4B8"/></linearGradient><linearGradient id="v5s-f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9B83FF" stop-opacity=".42"/><stop offset="1" stop-color="#9B83FF" stop-opacity="0"/></linearGradient></defs><path class="v5s-0" d="M0 ${CMID}H${CW}"/><path class="v5s-a" d="${d}L${CW} ${CH}L0 ${CH}Z" fill="url(#v5s-f)"/><path class="v5s-c" d="${d}" stroke="url(#v5s-g)"/></svg>${part("b", set.bass, t("Bund"), b, lb, by)}${part("t", set.treb, t("Diskant"), tr, lt, ty)}</div>`;
    if (set.bass && set.treb)
      curve += `<div class="v5s-pre">${PRESETS.map(([n, pb, pt]) => `<button data-act="v5s-pre" data-b="${esc(set.bass)}" data-t="${esc(set.treb)}" data-bv="${pb}" data-tv="${pt}" aria-pressed="${b === pb && tr === pt}">${esc(t(n))}</button>`).join("")}</div>`;
  }
  const bal = set.bal ? `<div class="v5s-bal"><span>${esc(t("Venstre"))}</span>${slider(ctx, { k: "bal", id: set.bal, v: numOf(ctx, set.bal) ?? 0, ...lim(ctx, set.bal), step: Math.max(lim(ctx, set.bal).step, 5), label: t("Balance, venstre og højre set fra rummet"), bip: true })}<span>${esc(t("Højre"))}</span></div>` : "";
  return `<section class="v5y-card v5s"><h2>${esc(t("Klang"))}</h2>${curve}${bal}</section>`;
}
/* A slider that moves the field in the plan while it is dragged. */
function slider(ctx, { k, id, v, min, max, step, label, bip }) {
  const { esc } = ctx;
  const pct = ((v - min) / (max - min || 1)) * 100, fl = bip ? Math.min(pct, 50) : 0, fw = bip ? Math.abs(pct - 50) : pct;
  return `<div class="v5y-rt"><span class="v5y-trk"></span>${bip ? `<span class="v5y-mid"></span>` : ""}<span class="v5y-fill" style="left:${fl.toFixed(2)}%;width:${fw.toFixed(2)}%"></span><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-in="v5y-fld" data-k="${k}" data-id="${esc(id)}" aria-label="${esc(label)}"></div>`;
}
/* The subwoofer and the surround speakers as pillars: dragged up and down; a tap turns one with a switch on or off. */
function around(ctx, set) {
  const { t, esc } = ctx;
  const one = (id, sw, icon, name) => {
    if (!id && !sw) return "";
    const on = !sw || isOn(ctx, sw), v = id ? numOf(ctx, id) ?? 0 : 0, l = id ? lim(ctx, id) : { min: 0, max: 1, step: 1 };
    const h = !on ? 0 : id ? ((v - l.min) / (l.max - l.min || 1)) * 100 : 100;
    return `<div class="v5s-pw"><div class="v5s-pil${on ? "" : " off"}" data-id="${esc(id || "")}" data-sw="${esc(sw || "")}" data-min="${l.min}" data-max="${l.max}" data-step="${l.step}" data-v="${v}"><span class="v5s-pf" style="height:${h.toFixed(1)}%"></span><b>${on ? (id ? sgn(v) : esc(t("Til"))) : esc(t("Fra"))}</b><span class="v5s-pi">${ic(icon, 24, 2)}</span>${id ? `<input class="v5y-sr" type="range" min="${l.min}" max="${l.max}" step="${l.step}" value="${v}" data-in="v5s-num" data-id="${esc(id)}" aria-label="${esc(name)}">` : ""}</div><span>${esc(name)}</span></div>`;
  };
  const out = [one(set.sub, set.subOn, SUBI, t("Dyb bas")), one(set.sur, set.surOn, SURI, t("Bag jer, tv")), one(set.msur, set.msur ? set.surOn : null, NOTEI, t("Bag jer, musik"))].filter(Boolean);
  return out.length ? `<section class="v5y-card v5s"><h2>${esc(t("Rundt om jer"))}</h2><div class="v5s-pils">${out.join("")}</div></section>` : "";
}
function row(ctx, id, name) {
  const { t, esc } = ctx;
  const s = ctx.hass.states[id], d = id.split(".")[0];
  if (!s) return "";
  if (d === "switch") return `<button class="v5s-r" data-act="v5y-sw" data-id="${esc(id)}" role="switch" aria-checked="${s.state === "on"}"${BAD.has(s.state) ? " disabled" : ""}><span>${esc(name)}</span><span class="v5s-tg${s.state === "on" ? " on" : ""}"><i></i></span></button>`;
  if (d === "number") {
    const a = s.attributes, v = parseFloat(s.state);
    return `<div class="v5s-r"><span>${esc(name)}</span><span class="v5s-num"><button data-act="v5y-step" data-id="${esc(id)}" data-d="-1" aria-label="${esc(t("{name} ned", { name }))}"${!Number.isFinite(v) || v <= (a.min ?? -Infinity) ? " disabled" : ""}>−</button><b>${esc(s.state)}</b><button data-act="v5y-step" data-id="${esc(id)}" data-d="1" aria-label="${esc(t("{name} op", { name }))}"${!Number.isFinite(v) || v >= (a.max ?? Infinity) ? " disabled" : ""}>+</button></span></div>`;
  }
  if (d === "select") return `<div class="v5s-r"><span>${esc(name)}</span><select data-in="v5y-sel" data-id="${esc(id)}" aria-label="${esc(name)}">${(s.attributes.options || []).map((o) => `<option${o === s.state ? " selected" : ""}>${esc(o)}</option>`).join("")}</select></div>`;
  return `<div class="v5s-r"><span>${esc(name)}</span><em>${esc(ctx.hass.formatEntityState ? ctx.hass.formatEntityState(s) : s.state)}</em></div>`;
}
function lydrum(ctx, room, P, plan) {
  const { t, esc } = ctx;
  const src = P.spk || P.main, music = !P.tvMode, volId = volTarget(ctx, P), set = soundSet(ctx, src);
  const vol = volOf(ctx, volId), used = new Set();
  const use = (...ids) => ids.filter(Boolean).forEach((id) => used.add(id));
  const tvs = P.tvs.length > 0 || !!set.speech || !!set.night;
  const fmt = set.fmt && ctx.hass.states[set.fmt]?.state;
  const hasFmt = fmt && !/^(no|intet|none|ingen)/i.test(fmt);
  const volRow = volId && vol != null && has(ctx.hass.states[volId], F.VOLUME_SET) ? `<div class="v5y-rng">${ic(SPKI, 22, 2)}${slider(ctx, { k: "vol", id: volId, v: vol, min: 0, max: 100, step: 1, label: t("Lydstyrke på {name}", { name: playerName(ctx, volId) }) })}<b>${vol}</b></div>` : "";
  const top = `<section class="v5y-card v5s top"><div class="v5s-top"><span class="v5s-ic dk-well">${speakerImg(ctx, src)}</span><b>${esc(playerName(ctx, src))}</b>${hasFmt ? `<em>${esc(fmt)}</em>` : ""}</div>${plan ? planOf(ctx, room, P, plan, { music, src, volId, set }) : ""}${volRow}</section>`;
  use(set.bass, set.treb, set.bal, set.sub, set.subOn, set.sur, set.surOn, set.msur, set.loud, set.cross, set.full, set.mic, set.batt, set.fmt);
  let tv = "";
  if (tvs) {
    use(set.speech, set.night, set.delay, set.auto, set.leave);
    const big = (id, icon, name) => (!id ? "" : `<button class="v5s-big${isOn(ctx, id) ? " on" : ""}" data-act="v5y-sw" data-id="${esc(id)}" role="switch" aria-checked="${isOn(ctx, id)}">${ic(icon, 24, 2)}<span><b>${esc(name)}</b><small>${esc(isOn(ctx, id) ? t("Til") : t("Fra"))}</small></span></button>`);
    const bigs = big(set.speech, TALKI, t("Tydelig tale")) + big(set.night, MOONI, t("Natlyd"));
    const rows = (set.delay ? row(ctx, set.delay, t("Lyd følger billedet")) : "") + (set.auto ? row(ctx, set.auto, t("Skift selv til tv-lyd")) : "") + (set.leave ? row(ctx, set.leave, t("Forlad gruppen, når tv tændes")) : "");
    if (bigs || rows) tv = `<section class="v5y-card v5s"><h2>${esc(t("Når I ser tv"))}</h2>${bigs ? `<div class="v5s-bigs">${bigs}</div>` : ""}${rows}</section>`;
  }
  const mrows = (set.loud ? row(ctx, set.loud, t("Fyldig lyd ved lav styrke")) : "") + (set.cross ? row(ctx, set.cross, t("Glidende overgang")) : "") + (set.full ? row(ctx, set.full, t("Fuld lyd bag jer til musik")) : "");
  const mus = mrows ? `<section class="v5y-card v5s"><h2>${esc(t("Musik"))}</h2>${mrows}</section>` : "";
  const own_ = settingsOf(ctx, src), rest = own_.items.filter((id) => !used.has(id));
  const known = { [set.auto]: t("Skift selv til tv-lyd"), [set.leave]: t("Forlad gruppen, når tv tændes"), [set.delay]: t("Lyd følger billedet") };
  const open = !!S.more[room.id];
  const more = rest.length ? `<section class="v5y-card v5s flat"><button class="v5s-more" data-act="v5y-more" aria-expanded="${open}"><span>${esc(t("Flere indstillinger"))}</span>${ic(CHEV, 18, 2.4)}</button>${open ? rest.map((id) => row(ctx, id, known[id] || short(ctx, id, own_.dev))).join("") : ""}</section>` : "";
  const chips = [];
  if (set.mic) chips.push(`<span>${ic(MICI, 16, 2)}${esc(isOn(ctx, set.mic) ? t("Mikrofon tændt") : t("Mikrofon slukket"))}</span>`);
  if (set.batt) chips.push(`<span>${ic(BATI, 16, 2)}${esc(Math.round(parseFloat(ctx.hass.states[set.batt].state) || 0))} %</span>`);
  return `<div class="v5y-view">${top}${klang(ctx, set)}${around(ctx, set)}${tv}${mus}${more}${chips.length ? `<div class="v5s-chips">${chips.join("")}</div>` : ""}</div>`;
}

/* ------------------------------------------------------------------ acts */
const roomFrom = (ctx, el) => roomOf(ctx, el.closest("[data-room]")?.dataset.room);
const acts = {
  "v5y-tab": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    S.tab[room.id] = el.dataset.k;
    ctx.render(true);
  },
  "v5y-cmd": (el, ev, ctx) => ctx.call("media_player", el.dataset.k, { entity_id: el.dataset.id }),
  "v5y-tv": (el, ev, ctx) => {
    const id = el.dataset.id, on = !["off", "standby"].includes(ctx.hass.states[id]?.state);
    return ctx.call("media_player", on ? "turn_off" : "turn_on", { entity_id: id });
  },
  "v5y-src": (el, ev, ctx) => ctx.call("media_player", "select_source", { entity_id: el.dataset.id, source: el.dataset.k }),
  "v5y-pad": (el, ev, ctx) =>
    el.dataset.svc === "webostv" ? ctx.call("webostv", "button", { entity_id: el.dataset.id, button: el.dataset.cmd }) : ctx.call("remote", "send_command", { entity_id: el.dataset.id, command: el.dataset.cmd }),
  "v5y-mute": (el, ev, ctx) => ctx.call("media_player", "volume_mute", { entity_id: el.dataset.id, is_volume_muted: !ctx.hass.states[el.dataset.id]?.attributes?.is_volume_muted }),
  "v5y-more": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    S.more[room.id] = !S.more[room.id];
    ctx.render(true);
  },
  "v5y-sw": (el, ev, ctx) => {
    const id = el.dataset.id;
    if (!id) return;
    const to = el.dataset.to || (ctx.hass.states[id]?.state === "on" ? "off" : "on");
    return ctx.call("switch", to === "on" ? "turn_on" : "turn_off", { entity_id: id });
  },
  "v5s-pre": (el, ev, ctx) => {
    const d = el.dataset;
    return Promise.all([setNum(ctx, d.b, +d.bv), setNum(ctx, d.t, +d.tv)]).then(() => ctx.render(true));
  },
  "v5y-step": (el, ev, ctx) => {
    const s = ctx.hass.states[el.dataset.id];
    if (!s) return;
    const a = s.attributes, step = +a.step || 1, v = Math.max(a.min ?? -Infinity, Math.min(a.max ?? Infinity, (parseFloat(s.state) || 0) + step * +el.dataset.d));
    return ctx.call("number", "set_value", { entity_id: el.dataset.id, value: Math.round(v / step) * step });
  },
};
const setNum = (ctx, id, v) => {
  S.pv[id] = { v, until: Date.now() + 5000 };
  return ctx.call("number", "set_value", { entity_id: id, value: v });
};
/* A finger on the field's range: the field follows at once, Home Assistant gets the value when it is let go. */
function preview(ctx, room, k, id, v) {
  if (k === "vol") holdVol(id, v);
  else S.pv[id] = { v, until: Date.now() + 5000 };
  const G = S.geo[room];
  if (!G || !ctx.root.querySelector(`.v5y-plan[data-room="${CSS.escape(room)}"]`)) return;
  const tgt = fieldTarget(ctx, null, G.set, G.geo, G.music, G.volId);
  tgt.act = S.tgt[room]?.act ?? 1;
  S.tgt[room] = tgt;
  S.disp[room] = { ...tgt };
  const el = ctx.root.querySelector(`.v5y-plan[data-room="${CSS.escape(room)}"]`);
  applyField(el, room, tgt);
  const leg = el?.querySelector(".v5y-leg");
  if (leg) {
    const L = legend(ctx, { id: room }, tgt, tgt, G.set, G.music);
    leg.innerHTML = `<span>${ctx.esc(L.eye)}</span><b>${ctx.esc(L.main)}</b>`;
  }
}
const inputs = {
  "v5y-fld": (el, ev, ctx) => {
    const k = el.dataset.k, id = el.dataset.id, v = +el.value, room = el.closest("[data-room]")?.dataset.room || "";
    const b = el.closest(".v5y-rng")?.querySelector("b");
    if (b) b.textContent = String(v);
    const fill = el.parentElement?.querySelector(".v5y-fill");
    if (fill) {
      const min = +el.min, max = +el.max, pct = ((v - min) / (max - min || 1)) * 100, bip = k !== "vol";
      fill.style.left = (bip ? Math.min(pct, 50) : 0).toFixed(2) + "%";
      fill.style.width = (bip ? Math.abs(pct - 50) : pct).toFixed(2) + "%";
    }
    preview(ctx, room, k, id, v);
    if (ev.type !== "change") return;
    return (k === "vol" ? setVol(ctx, id, v) : setNum(ctx, id, v)).then(() => ctx.render(true));
  },
  "v5s-num": (el, ev, ctx) => {
    if (ev.type === "change") return setNum(ctx, el.dataset.id, +el.value).then(() => ctx.render(true));
  },
  "v5y-sel": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    return ctx.call("select", "select_option", { entity_id: el.dataset.id, option: el.value });
  },
};

/* The field's handle, the sound curve and the pillars: dragged with a finger (bound once for the panel). */
function bindDrag(ctx) {
  const root = ctx.root;
  if (root.__v5y) return;
  root.__v5y = true;
  let h = null, d = null;
  /* The curve's two ends and the pillars move by how far the finger has moved, so a touch on the way past changes nothing. */
  const drag = (e) => {
    const { el, pil } = d, r = el.getBoundingClientRect(), dy = d.y0 - e.clientY;
    if (!d.moved && Math.abs(dy) < 5) return;
    d.moved = true;
    const l = pil ? { min: +el.dataset.min, max: +el.dataset.max, step: +el.dataset.step || 1 } : lim(ctx, d.id);
    const range = pil ? (dy / (r.height || 1)) * (l.max - l.min) : (dy / ((r.height || 1) * (CAMP / CH))) * Math.max(Math.abs(l.min), Math.abs(l.max));
    d.v = Math.max(l.min, Math.min(l.max, Math.round((d.v0 + range) / l.step) * l.step));
    if (pil) {
      el.querySelector(".v5s-pf").style.height = (((d.v - l.min) / (l.max - l.min || 1)) * 100).toFixed(1) + "%";
      el.querySelector("b").textContent = sgn(d.v);
      return;
    }
    const b = d.end === "b" ? d.v : +el.dataset.bv, t = d.end === "t" ? d.v : +el.dataset.tv;
    const by = curveY(b, lim(ctx, el.dataset.b)), ty = curveY(t, lim(ctx, el.dataset.t)), path = curveD(by, ty);
    el.querySelector(".v5s-c").setAttribute("d", path);
    el.querySelector(".v5s-a").setAttribute("d", `${path}L${CW} ${CH}L0 ${CH}Z`);
    const hd = el.querySelector(`.v5s-h.${d.end}`), tx = el.querySelector(`.v5s-l.${d.end} b`);
    if (hd) hd.style.top = (((d.end === "b" ? by : ty) / CH) * 100).toFixed(2) + "%";
    if (tx) tx.textContent = sgn(d.v);
  };
  // the handle at the field's tip: how far down = volume, sideways = balance (when the speaker has one)
  const fromHandle = (e) => {
    const G = S.geo[h.room];
    const r = h.plan.getBoundingClientRect();
    const x = ((e.clientX - r.left) / (r.width || 1)) * VW, y = ((e.clientY - r.top) / (r.height || 1)) * G.geo.VH;
    const [lx, ly] = G.geo.L(x, y);
    const vol = Math.max(0, Math.min(100, Math.round(Math.pow(Math.max(0, ly) / G.geo.RMAX, 2) * 100)));
    let bal = null;
    if (G.set.bal) {
      bal = (lx / (0.3 * G.geo.RMAX)) * 100;
      bal = Math.abs(bal) < 15 ? 0 : Math.max(-100, Math.min(100, Math.round(bal / 5) * 5));
    }
    h.hd.style.left = ((Math.max(18, Math.min(VW - 18, x)) / VW) * 100).toFixed(2) + "%";
    h.hd.style.top = ((Math.max(18, Math.min(G.geo.VH - 18, y)) / G.geo.VH) * 100).toFixed(2) + "%";
    return { vol, bal };
  };
  root.addEventListener("pointerdown", (e) => {
    if (e.button != null && e.button > 0) return;
    const hd = e.target.closest?.(".v5y-hd");
    if (hd) {
      const plan = hd.closest(".v5y-plan"), room = hd.dataset.room;
      if (!plan || !S.geo[room]) return;
      e.preventDefault();
      e.stopPropagation();
      h = { hd, plan, room, pid: e.pointerId, last: null };
      hd.classList.add("drag");
      ctx._busy = true;
      try {
        hd.setPointerCapture(e.pointerId);
      } catch (err) {
        /* not capturable */
      }
      return;
    }
    const el = e.target.closest?.(".v5s-curve, .v5s-pil");
    if (!el) return;
    const pil = el.classList.contains("v5s-pil"), r = el.getBoundingClientRect();
    const end = pil ? "" : el.dataset.b && (!el.dataset.t || e.clientX - r.left < r.width / 2) ? "b" : "t";
    const id = pil ? el.dataset.id : el.dataset[end];
    d = { el, pil, end, id: el.classList.contains("off") ? "" : id, pid: e.pointerId, y0: e.clientY, v0: pil ? +el.dataset.v : +el.dataset[end + "v"], v: null, moved: false };
    ctx._busy = true;
    try {
      el.setPointerCapture(e.pointerId);
    } catch (err) {
      /* not capturable */
    }
  });
  root.addEventListener("pointermove", (e) => {
    if (h && e.pointerId === h.pid) {
      const v = fromHandle(e), G = S.geo[h.room];
      h.last = v;
      preview(ctx, h.room, "vol", G.volId, v.vol);
      if (v.bal != null) preview(ctx, h.room, "bal", G.set.bal, v.bal);
      return;
    }
    if (d && e.pointerId === d.pid && d.id) drag(e);
  });
  const up = (e) => {
    if (h && e.pointerId === h.pid) {
      const x = h;
      h = null;
      ctx._busy = false;
      x.hd.classList.remove("drag");
      const G = S.geo[x.room];
      if (e.type !== "pointerup" || !x.last || !G) return ctx.render(true);
      const jobs = [setVol(ctx, G.volId, x.last.vol)];
      const b0 = parseFloat(ctx.hass.states[G.set.bal]?.state);
      if (x.last.bal != null && x.last.bal !== b0) jobs.push(setNum(ctx, G.set.bal, x.last.bal));
      return Promise.all(jobs).then(() => ctx.render(true));
    }
    if (!d || e.pointerId !== d.pid) return;
    const x = d;
    d = null;
    ctx._busy = false;
    if (e.type === "pointerup" && x.moved && x.id && x.v != null && x.v !== x.v0) return setNum(ctx, x.id, x.v).then(() => ctx.render(true));
    const sw = x.el.dataset.sw;
    if (e.type === "pointerup" && !x.moved && x.pil && sw) return ctx.call("switch", isOn(ctx, sw) ? "turn_off" : "turn_on", { entity_id: sw });
    ctx.render(true);
  };
  root.addEventListener("pointerup", up);
  root.addEventListener("pointercancel", up);
}

const css = `
.v5y-root { width: 100%; box-sizing: border-box; padding: 0 16px; display: flex; flex-direction: column; gap: 12px; color: var(--ink); --v5y-track: color-mix(in srgb, var(--ink) 9%, var(--surface)); --v5y-floor: color-mix(in srgb, var(--ink) 3%, var(--surface)); --v5y-wall: color-mix(in srgb, var(--ink) 22%, var(--surface)); --v5y-furn: var(--surface); --v5y-fline: color-mix(in srgb, var(--ink) 16%, var(--surface)); --v5y-fsoft: color-mix(in srgb, var(--ink) 7%, var(--surface)); --v5y-ink: color-mix(in srgb, var(--ink) 94%, #6250d6); --v5y-on-ink: var(--surface); }
.v5y-seg { height: 52px; box-sizing: border-box; padding: 4px; border-radius: 16px; background: color-mix(in srgb, var(--ink) 8%, var(--r5-page)); display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
.v5y-seg button { border: 0; border-radius: 12px; background: transparent; color: var(--muted); font: inherit; font-size: 15px; font-weight: 800; display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; transition: background .3s ease, color .3s ease; }
.v5y-seg button[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 2px 8px rgba(27,23,48,.12); }
.v5y-card { background: var(--surface); border-radius: 24px; padding: 16px; display: flex; flex-direction: column; gap: 14px; box-shadow: var(--r5-card-shadow); }
.v5y-view { display: flex; flex-direction: column; gap: 14px; animation: v5yfade .35s ease both; }
@keyframes v5yfade { from { opacity: 0; transform: translateY(6px) } }
.v5y-root.wide .v5y-hero { width: min(100%, 460px); }
.v5y-hero { position: relative; width: 330px; max-width: 100%; aspect-ratio: 330 / 220; margin: 0 auto; }
/* the TV: thin bezel, slim stand, the screen's light on the wall */
.v5y-tvw { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; }
.v5y-wall { position: absolute; left: -8%; right: -8%; top: -10%; bottom: 2%; border-radius: 50%; background: radial-gradient(closest-side, var(--tvc1), color-mix(in srgb, var(--tvc2) 60%, transparent) 55%, transparent); opacity: 0; filter: blur(22px); transition: opacity 1.2s ease; pointer-events: none; }
.v5y-tvw.on .v5y-wall { opacity: .72; animation: v5yglow 7s ease-in-out infinite alternate; }
@keyframes v5yglow { from { opacity: .55; transform: scale(.98) } to { opacity: .85; transform: scale(1.04) } }
.v5y-set { position: relative; width: 100%; aspect-ratio: 16 / 9; box-sizing: border-box; padding: 4px; border-radius: 12px; background: linear-gradient(180deg, #2C2E36, #121318); box-shadow: 0 18px 30px -18px rgba(0,0,0,.75), inset 0 0 0 1px rgba(255,255,255,.07); }
.v5y-glass { position: relative; width: 100%; height: 100%; border-radius: 8px; overflow: hidden; background: linear-gradient(155deg, #262934, #0B0C11 70%); isolation: isolate; }
.v5y-tvw.on .v5y-glass { background: var(--tvc3); }
.v5y-amb { position: absolute; inset: -20%; }
.v5y-amb i { position: absolute; width: 70%; height: 80%; border-radius: 50%; filter: blur(30px); opacity: .85; }
.v5y-amb i:nth-child(1) { left: 0; top: 0; background: var(--tvc1); animation: v5yamb1 18s ease-in-out infinite alternate; }
.v5y-amb i:nth-child(2) { right: 0; bottom: 0; background: var(--tvc2); animation: v5yamb2 22s ease-in-out infinite alternate; }
.v5y-amb i:nth-child(3) { left: 30%; top: 30%; width: 40%; height: 40%; background: color-mix(in srgb, var(--tvc1) 50%, #fff); opacity: .35; animation: v5yamb1 26s ease-in-out -8s infinite alternate-reverse; }
@keyframes v5yamb1 { to { transform: translate(30%, 18%) scale(1.15) } }
@keyframes v5yamb2 { to { transform: translate(-28%, -14%) scale(1.1) } }
.v5y-bg { position: absolute; inset: -12%; background: center / cover no-repeat; filter: blur(22px) saturate(1.4); opacity: .55; transform: scale(1.1); }
.v5y-tvw.logo .v5y-bg { opacity: 0; }
.v5y-img { position: absolute; inset: 0; background: center / contain no-repeat; }
.v5y-tvw.logo .v5y-img { inset: auto; left: 50%; top: 42%; width: 30%; aspect-ratio: 1; transform: translate(-50%, -50%); border-radius: 18%; background-size: contain; filter: drop-shadow(0 10px 18px rgba(0,0,0,.45)); animation: v5yfloat 6s ease-in-out infinite alternate; }
@keyframes v5yfloat { to { transform: translate(-50%, -54%) } }
.v5y-noimg { position: absolute; inset: 0; display: grid; place-items: center; color: rgba(255,255,255,.7); }
.v5y-scan { position: absolute; inset: 0; background: linear-gradient(100deg, transparent 38%, rgba(255,255,255,.13) 50%, transparent 62%); background-size: 260% 100%; background-position: 130% 0; animation: v5yscan 8s ease-in-out infinite; mix-blend-mode: screen; pointer-events: none; }
.v5y-scan::after { content: ""; position: absolute; inset: 0; background: repeating-linear-gradient(180deg, rgba(255,255,255,.025) 0 1px, transparent 1px 3px); }
@keyframes v5yscan { 0%, 45% { background-position: 130% 0 } 100% { background-position: -30% 0 } }
.v5y-l3 { position: absolute; left: 0; right: 0; bottom: 0; padding: 22px 12px 10px; display: flex; flex-direction: column; gap: 2px; color: #fff; background: linear-gradient(180deg, transparent, rgba(0,0,0,.66)); text-shadow: 0 1px 3px rgba(0,0,0,.5); }
.v5y-app { align-self: flex-start; height: 20px; display: inline-flex; align-items: center; gap: 5px; padding: 0 8px; border-radius: 10px; background: rgba(255,255,255,.18); backdrop-filter: blur(6px); font-size: 10.5px; font-weight: 800; letter-spacing: .04em; text-shadow: none; }
.v5y-app i { width: 6px; height: 6px; border-radius: 3px; background: #FF5A6E; box-shadow: 0 0 6px #FF5A6E; }
.v5y-l3 b { font-family: var(--font-display); font-size: 16px; line-height: 20px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5y-l3 small { font-size: 11.5px; line-height: 15px; font-weight: 600; opacity: .85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5y-prog { position: relative; height: 3px; margin-top: 5px; border-radius: 2px; background: rgba(255,255,255,.28); overflow: hidden; }
.v5y-prog i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 2px; background: #fff; }
.v5y-prog i.run { animation-name: v5yprog; animation-timing-function: linear; animation-fill-mode: forwards; }
@keyframes v5yprog { to { width: 100% } }
.v5y-gloss { position: absolute; inset: 0; background: linear-gradient(118deg, rgba(255,255,255,.16) 0 26%, rgba(255,255,255,0) 26.5%), linear-gradient(180deg, rgba(255,255,255,.06), transparent 40%); opacity: 1; transition: opacity .8s ease; pointer-events: none; }
.v5y-tvw.on .v5y-gloss { opacity: .18; }
.v5y-pled { position: absolute; left: 50%; bottom: 1px; width: 4px; height: 2px; margin-left: -2px; border-radius: 1px; background: #E5484D; opacity: .8; }
.v5y-tvw.on .v5y-pled { background: #fff; opacity: .5; }
.v5y-stand { position: relative; width: 100%; height: 16px; flex: none; }
.v5y-stand i { position: absolute; left: 50%; top: 0; width: 12%; height: 11px; transform: translateX(-50%); background: linear-gradient(180deg, #34363F, #1C1D23); clip-path: polygon(30% 0, 70% 0, 100% 100%, 0 100%); }
.v5y-stand b { position: absolute; left: 50%; bottom: 1px; width: 40%; height: 5px; transform: translateX(-50%); border-radius: 3px; background: linear-gradient(180deg, #3A3C45, #18191E); box-shadow: 0 6px 10px -4px rgba(0,0,0,.5); }
.v5y-np { min-height: 100px; display: flex; gap: 14px; align-items: center; }
.v5y-sr { position: absolute; width: 1px; height: 1px; opacity: 0; overflow: hidden; }
.v5y-nt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.v5y-nt > b { font-family: var(--font-display); font-size: 20px; font-weight: 800; line-height: 24px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5y-nt > span { font-size: 13px; line-height: 18px; color: var(--muted); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5y-tr { display: flex; align-items: center; gap: 8px; }
.v5y-rb { width: 44px; height: 44px; flex: none; border: 0; border-radius: 22px; display: grid; place-items: center; background: var(--surface-2); color: var(--ink); cursor: pointer; }
.v5y-pp { width: 48px; height: 48px; flex: none; border: 0; border-radius: 24px; display: grid; place-items: center; color: var(--v5y-on-ink); background: var(--v5y-ink); box-shadow: 0 8px 18px -10px rgba(27,23,48,.8); cursor: pointer; transition: transform .18s ease; }
.v5y-pp:active, .v5y-rb:active, .v5y-rk:active, .v5y-pad button:active { transform: scale(.94); }
.v5y-pp.sm { width: 44px; height: 44px; border-radius: 14px; }
.v5y-pp.tvb { background: #1F64B8; cursor: default; }
/* the remote */
.v5y-rem { border-radius: 20px; background: var(--surface-2); padding: 10px; display: flex; flex-direction: column; gap: 10px; animation: v5yfade .4s ease both; }
.v5y-srcs { display: flex; gap: 6px; overflow-x: auto; scroll-snap-type: x proximity; scrollbar-width: none; margin: 0 -10px; padding: 0 10px; -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 10px, #000 calc(100% - 18px), transparent); mask-image: linear-gradient(90deg, transparent 0, #000 10px, #000 calc(100% - 18px), transparent); }
.v5y-srcs::-webkit-scrollbar { display: none; }
.v5y-srcs button { flex: none; height: 36px; padding: 0 12px; border: 0; border-radius: 18px; background: var(--surface); color: var(--ink); font: inherit; font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; scroll-snap-align: start; cursor: pointer; white-space: nowrap; box-shadow: inset 0 0 0 1px var(--line); }
.v5y-srcs button[aria-pressed="true"] { background: #1F64B8; color: #fff; box-shadow: none; }
.v5y-srcs button i { width: 6px; height: 6px; border-radius: 3px; background: #fff; }
.v5y-rrow { display: flex; align-items: center; gap: 12px; }
.v5y-rrow.nopad { justify-content: center; }
.v5y-pad { position: relative; width: 140px; height: 140px; flex: none; border-radius: 50%; background: radial-gradient(circle at 50% 35%, var(--surface), color-mix(in srgb, var(--ink) 6%, var(--surface))); box-shadow: inset 0 0 0 1px var(--line), 0 6px 16px -10px rgba(27,23,48,.5); }
.v5y-pad button { position: absolute; width: 46px; height: 46px; border: 0; border-radius: 23px; background: transparent; color: var(--ink); display: grid; place-items: center; cursor: pointer; }
.v5y-pu { left: 47px; top: 2px; } .v5y-pd { left: 47px; bottom: 2px; } .v5y-pl { left: 2px; top: 47px; } .v5y-pr { right: 2px; top: 47px; }
.v5y-pad .v5y-po { left: 44px; top: 44px; width: 52px; height: 52px; border-radius: 26px; background: var(--v5y-ink); color: var(--v5y-on-ink); font-size: 13px; font-weight: 800; box-shadow: 0 6px 12px -6px rgba(27,23,48,.8); }
.v5y-rcol { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.v5y-keys { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.v5y-rk { width: 44px; height: 44px; border: 0; border-radius: 14px; background: var(--surface); color: var(--ink); display: grid; place-items: center; cursor: pointer; font: inherit; box-shadow: inset 0 0 0 1px var(--line); }
.v5y-rk b { font-size: 20px; font-weight: 800; line-height: 1; }
.v5y-rk.on { background: var(--v5y-ink); color: var(--v5y-on-ink); }
/* tiles, settings */
.v5y-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.v5y-tiles.one { grid-template-columns: minmax(0, 1fr); }
/* on Musik: no side padding of its own; where there is room, the TV beside its volume and remote */
.v5y-root.mu-tv { padding: 0; container-type: inline-size; }
.dk-card + .v5y-root.mu-tv { margin-top: 12px; }
@container (min-width: 640px) {
  .mu-tv .v5y-view { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); grid-template-rows: auto 1fr; column-gap: 28px; align-items: center; }
  .mu-tv .v5y-hero { grid-row: 1 / span 2; width: 100%; max-width: 520px; aspect-ratio: 520 / 312; }
  .mu-tv .v5y-rem { align-self: start; }
}
.v5y-tile { min-height: 56px; border: 0; border-radius: 16px; padding: 6px 10px; display: flex; align-items: center; gap: 10px; background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: background .3s ease, box-shadow .3s ease; }
.v5y-tile.tvt.on { background: color-mix(in srgb, #1F64B8 10%, var(--surface)); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, #1F64B8 45%, transparent); }
.v5y-ti { width: 32px; height: 32px; flex: none; border-radius: 10px; background: var(--surface); display: grid; place-items: center; color: #1F64B8; }
.v5y-tile.tvt.on .v5y-ti { background: #1F64B8; color: #fff; } .v5y-tile:disabled { cursor: default; opacity: .6; }
.v5y-ti.v { color: #5B3FD0; }
.v5y-tt { flex: 1; min-width: 0; } .v5y-tt b { display: block; font-size: 14px; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .v5y-tt small { display: block; font-size: 11.5px; line-height: 15px; font-weight: 600; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5y-tg { position: relative; width: 40px; height: 24px; flex: none; border-radius: 12px; background: var(--line); transition: background .3s ease; }
.v5y-tg i { position: absolute; left: 3px; top: 3px; width: 18px; height: 18px; border-radius: 9px; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .3s ease; }
.on > .v5y-tg, .on .v5y-tg { background: #1F64B8; } .on > .v5y-tg i, .on .v5y-tg i { transform: translateX(16px); }
/* Lydrummet */
.v5y-plan { position: relative; width: 100%; max-width: 460px; margin: 0 auto; border-radius: 20px; overflow: hidden; background: var(--v5y-floor); touch-action: pan-y; }
.v5y-plan > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.v5y-floor { fill: color-mix(in srgb, var(--ink) 2%, var(--surface)); }
.v5y-walls { fill: none; stroke: var(--v5y-wall); stroke-width: 3; stroke-linejoin: round; }
.v5y-fu { fill: var(--v5y-furn); stroke: var(--v5y-fline); stroke-width: 1.4; }
.v5y-fc { fill: var(--v5y-fsoft); stroke: none; }
.v5y-fw { fill: color-mix(in srgb, #DDCFBC 45%, var(--surface)); stroke: color-mix(in srgb, #C9B59A 70%, var(--surface)); stroke-width: 1.2; }
.v5y-fp { fill: color-mix(in srgb, #7CD3A8 35%, var(--surface)); stroke: color-mix(in srgb, #4E8F3F 45%, var(--surface)); stroke-width: 1.2; }
.v5y-rug { fill: none; stroke: var(--v5y-fline); stroke-width: 1.2; stroke-dasharray: 3 4; }
.v5y-win { fill: color-mix(in srgb, #9CC3F5 30%, var(--surface)); stroke: #9CC3F5; stroke-width: 1.2; }
.v5y-gap { stroke: var(--v5y-floor); stroke-width: 6; }
.v5y-door { fill: none; stroke: var(--v5y-wall); stroke-width: 1.2; stroke-dasharray: 3 4; }
.v5y-lobe { fill: var(--ff); fill-opacity: .07; stroke: var(--fc); stroke-width: 1.3; stroke-opacity: .6; transition: fill .8s ease, stroke .8s ease; }
.v5y-lobe.l4 { stroke-width: 2.2; stroke-opacity: 1; } .v5y-lobe.l3 { stroke-opacity: .8; stroke-width: 1.4; }
.v5y-lobe.still { stroke-dasharray: 4 5; }
.v5y-pulse { transform-box: view-box; animation: v5ypu 5.6s cubic-bezier(.25,.6,.35,1) infinite; opacity: 0; } .v5y-pulse.p2 { animation-delay: 2.8s; }
.v5y-pl { fill: none; stroke: var(--fc); stroke-width: 2; }
@keyframes v5ypu { 0% { transform: scale(.15); opacity: 0 } 12% { opacity: .55 } 100% { transform: scale(1); opacity: 0 } }
.v5y-dot { fill: #fff; stroke: #6250d6; stroke-width: 3; } .v5y-dot.v5y-sat { stroke-width: 2.5; } .v5y-plan.tvm .v5y-dot { stroke: #1F64B8; }
.v5y-dot.main { fill: #fff; }
.v5y-bar { fill: #2B2838; }
.v5y-tvr { fill: #2B2838; stroke: none; } .v5y-tvr.on { fill: #1F64B8; }
.v5y-beam { fill: var(--tvc1, #3B82D6); opacity: .14; }
.v5y-ring { fill: none; stroke: #8B6CFF; stroke-width: 1.4; opacity: 0; transform-box: fill-box; transform-origin: center; animation: v5yring 2.6s ease-out infinite; }
@keyframes v5yring { 0% { opacity: 0; transform: scale(.5) } 25% { opacity: .7 } 100% { opacity: 0; transform: scale(1) } }
.v5y-nm { position: absolute; transform: translate(-50%, 10px); padding: 1px 7px; border-radius: 9px; background: color-mix(in srgb, var(--surface) 88%, transparent); color: var(--ink); font-size: 11px; font-weight: 800; line-height: 16px; white-space: nowrap; pointer-events: none; box-shadow: 0 2px 8px -6px rgba(27,23,48,.5); }
.v5y-nm.main { transform: translate(-50%, -26px); } .v5y-nm.v5y-nmr { transform: translate(0, -50%); } .v5y-nm.v5y-nml { transform: translate(-100%, -50%); }
.v5y-tags { position: absolute; right: 10px; top: 10px; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; pointer-events: none; }
.v5y-tag { height: 22px; display: flex; align-items: center; padding: 0 8px; border-radius: 11px; font-size: 11.5px; font-weight: 700; white-space: nowrap; color: #5E5878; background: #fff; box-shadow: 0 2px 8px -6px rgba(27,23,48,.5); animation: v5yfade .45s ease both; }
.v5y-tag.fmt { color: #22508F; background: #E8F1FD; } .v5y-tag.sp { color: #8A4B00; background: #FFF1DA; } .v5y-tag.nt { color: #4B3AA8; background: #EDE9FF; }
.v5y-leg { position: absolute; right: 10px; bottom: 10px; box-sizing: border-box; max-width: calc(100% - 20px); padding: 6px 10px; border-radius: 12px; background: color-mix(in srgb, var(--surface) 92%, transparent); box-shadow: 0 4px 12px -8px rgba(27,23,48,.4); pointer-events: none; }
.v5y-leg span { display: block; font-size: 11px; font-weight: 800; line-height: 15px; letter-spacing: .09em; text-transform: uppercase; color: var(--muted); white-space: nowrap; }
.v5y-leg b { display: block; font-size: 14px; font-weight: 800; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5y-sr2 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.v5y-hd { position: absolute; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 22px; display: grid; place-items: center; touch-action: none; cursor: grab; transition: left .5s cubic-bezier(.3,.7,.3,1), top .5s cubic-bezier(.3,.7,.3,1), background .3s ease; }
.v5y-hd span { width: 16px; height: 16px; border-radius: 11px; background: #fff; box-shadow: 0 0 0 3px #6250d6, 0 4px 10px -2px rgba(27,23,48,.45); }
.v5y-plan.tvm .v5y-hd span { box-shadow: 0 0 0 3px #1F64B8, 0 4px 10px -2px rgba(27,23,48,.45); }
.v5y-hd.drag { transition: none; cursor: grabbing; background: rgba(98,80,214,.12); }
.v5y-rng { display: flex; align-items: center; gap: 12px; padding: 0 4px; min-height: 44px; color: var(--muted); } .v5y-rng b { color: var(--ink); }
.v5y-rt { position: relative; flex: 1; min-width: 0; height: 44px; }
.v5y-trk { position: absolute; left: 0; right: 0; top: 19px; height: 6px; border-radius: 3px; background: var(--v5y-track); }
.v5y-mid { position: absolute; left: calc(50% - 1px); top: 15px; width: 2px; height: 14px; border-radius: 1px; background: var(--v5y-wall); }
.v5y-fill { position: absolute; top: 19px; height: 6px; border-radius: 3px; background: linear-gradient(90deg, #B9A8FF, #6250d6); }
.v5y-rt input { -webkit-appearance: none; appearance: none; position: absolute; left: 0; top: 0; width: 100%; height: 44px; margin: 0; background: transparent; cursor: pointer; }
.v5y-rt input::-webkit-slider-runnable-track { height: 44px; background: transparent; }
.v5y-rt input::-webkit-slider-thumb { -webkit-appearance: none; width: 24px; height: 24px; margin-top: 10px; border-radius: 12px; background: #fff; box-shadow: 0 0 0 2.5px #6250d6, 0 2px 6px rgba(27,23,48,.3); }
.v5y-rt input::-moz-range-track { background: transparent; }
.v5y-rt input::-moz-range-thumb { width: 19px; height: 19px; border: 2.5px solid #6250d6; border-radius: 12px; background: #fff; }
.v5y-rng b { width: 32px; flex: none; text-align: right; font-family: var(--font-display); font-size: 18px; font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums; }
/* what shapes the sound */
.v5s { gap: 12px; padding: 18px 16px; min-width: 0; } .v5s.top { padding: 14px 16px 8px; }
.v5s h2 { margin: 0; font-family: var(--font-display); font-size: 18px; font-weight: 800; letter-spacing: -.2px; line-height: 24px; }
.v5s-top { display: flex; align-items: center; gap: 12px; } .v5s-top b { flex: 1; min-width: 0; font-size: 17px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5s-top em { font-style: normal; font-size: 13px; font-weight: 700; border-radius: 12px; padding: 6px 10px; color: var(--petrol); background: color-mix(in srgb, var(--petrol) 14%, var(--surface)); }
.v5s-ic { width: 52px; height: 52px; flex: none; border-radius: 14px; padding: 5px; box-sizing: border-box; } .v5s-ic .ic { width: 28px; height: 28px; }
.v5s-curve { position: relative; width: 100%; aspect-ratio: 326 / 168; max-height: 220px; border-radius: 20px; overflow: hidden; background: #131120; touch-action: none; cursor: ns-resize; }
.v5s-curve svg { position: absolute; inset: 0; width: 100%; height: 100%; } .v5s-0 { stroke: #4A4568; stroke-width: 1; stroke-dasharray: 3 5; } .v5s-c { fill: none; stroke-width: 4; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.v5s-h { position: absolute; width: 32px; height: 32px; margin: -16px 0 0 -16px; border-radius: 50%; background: #fff; pointer-events: none; } .v5s-h.b { left: 13.5%; box-shadow: 0 0 0 6px rgba(255,181,71,.35), 0 4px 10px rgba(0,0,0,.5); } .v5s-h.t { left: 86.5%; box-shadow: 0 0 0 6px rgba(44,196,184,.35), 0 4px 10px rgba(0,0,0,.5); }
.v5s-l { position: absolute; bottom: 10px; font-size: 13px; font-weight: 700; pointer-events: none; } .v5s-l.b { left: 14px; color: #FFCB7D; } .v5s-l.t { right: 14px; color: #6FE3D9; }
.v5s-pre { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.v5s-pre button { height: 44px; min-width: 0; padding: 0; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--ink); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; } .v5s-pre button[aria-pressed="true"] { background: var(--ink); color: var(--surface); }
.v5s-bal { display: flex; align-items: center; gap: 14px; font-size: 13px; font-weight: 700; color: var(--muted); }
.v5s-pils { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 12px; }
.v5s-pw { display: flex; flex-direction: column; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: var(--muted); text-align: center; }
.v5s-pil { position: relative; width: 100%; height: 148px; border-radius: 24px; overflow: hidden; background: color-mix(in srgb, var(--ink) 10%, var(--surface)); touch-action: none; cursor: ns-resize; color: var(--ink); }
.v5s-pf { position: absolute; left: 0; right: 0; bottom: 0; background: linear-gradient(180deg, #A48DFF, #6E4AFF); }
.v5s-pil b { position: absolute; left: 0; right: 0; top: 14px; font-size: 20px; font-weight: 800; } .v5s-pi { position: absolute; left: 0; right: 0; bottom: 14px; display: grid; place-items: center; }
.v5s-pil.off { opacity: .6; }
.v5s-bigs { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 10px; }
.v5s-big { height: 96px; min-width: 0; border: 0; border-radius: 22px; padding: 14px; background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; display: flex; flex-direction: column; justify-content: space-between; cursor: pointer; transition: background .2s, color .2s; } .v5s-big.on { background: var(--ink); color: var(--surface); }
.v5s-big span { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; } .v5s-big b { font-size: 15px; font-weight: 800; } .v5s-big small { font-size: 13px; font-weight: 600; }
.v5s-r { width: 100%; min-height: 54px; border: 0; background: none; padding: 0; display: flex; align-items: center; gap: 12px; font: inherit; color: var(--ink); text-align: left; } button.v5s-r { cursor: pointer; } .v5s-r + .v5s-r { margin-top: -12px; }
.v5s-r > span:first-child { flex: 1; min-width: 0; font-size: 15px; font-weight: 600; } .v5s-r em { font-style: normal; font-size: 14px; font-weight: 700; color: var(--muted); } .v5s-r:disabled { opacity: .5; }
.v5s-tg { position: relative; width: 50px; height: 30px; flex: none; border-radius: 15px; background: color-mix(in srgb, var(--ink) 20%, var(--surface)); transition: background .2s; } .v5s-tg i { position: absolute; left: 3px; top: 3px; width: 24px; height: 24px; border-radius: 12px; background: #fff; transition: transform .2s; } .v5s-tg.on { background: #6E4AFF; } .v5s-tg.on i { transform: translateX(20px); }
.v5s-num { display: flex; align-items: center; } .v5s-num button { width: 44px; height: 44px; border: 0; border-radius: 22px; background: var(--surface-2); color: var(--ink); font: inherit; font-size: 20px; font-weight: 700; cursor: pointer; } .v5s-num button:disabled { opacity: .4; } .v5s-num b { min-width: 40px; text-align: center; font-size: 17px; }
.v5s-r select { font: inherit; font-size: 14px; font-weight: 700; color: var(--ink); background: var(--surface-2); border: 0; border-radius: 12px; padding: 8px 10px; min-height: 44px; max-width: 55%; }
.v5s.flat { padding: 4px 16px; } .v5s-more { width: 100%; min-height: 54px; border: 0; background: none; padding: 0; display: flex; align-items: center; justify-content: space-between; font: inherit; font-size: 15px; font-weight: 700; color: var(--ink); cursor: pointer; } .v5s-more svg { transition: transform .3s; } .v5s-more[aria-expanded="true"] svg { transform: rotate(180deg); }
.v5s-chips { display: flex; flex-wrap: wrap; gap: 6px 16px; padding: 0 6px; font-size: 13px; font-weight: 600; color: var(--muted); } .v5s-chips span { display: flex; align-items: center; gap: 6px; }
.v5y-root button:focus-visible, .v5y-root select:focus-visible, .v5y-rt input:focus-visible { outline: 2px solid #8B6CFF; outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  .v5y-ring, .v5y-view, .v5y-rem, .v5y-tag, .v5y-wall, .v5y-amb i, .v5y-scan, .v5y-tvw.logo .v5y-img, .v5y-prog i { animation: none !important; }
  .v5y-ring { opacity: .35; } .v5y-pulse { display: none; }
  .v5y-hd, .v5s-c, .v5y-gloss, .v5y-wall { transition: none; }
}
`;

const en = {
  Klang: "Sound", Diskant: "Treble", Neutral: "Neutral", Varm: "Warm", Klar: "Clear", Aften: "Evening", "Rundt om jer": "Around you", "Dyb bas": "Deep bass", "Bag jer, tv": "Behind you, TV", "Bag jer, musik": "Behind you, music",
  "Når I ser tv": "When you watch TV", "Tydelig tale": "Clear speech", "Lyd følger billedet": "Sound in step with the picture", "Skift selv til tv-lyd": "Switch to TV sound by itself", "Forlad gruppen, når tv tændes": "Leave the group when the TV comes on",
  Musik: "Music", "Fyldig lyd ved lav styrke": "Full sound at low volume", "Glidende overgang": "Crossfade", "Fuld lyd bag jer til musik": "Full sound behind you for music", "Flere indstillinger": "More settings", "Mikrofon tændt": "Microphone on", "Mikrofon slukket": "Microphone off",
  "Afspil eller pause på {name}": "Play or pause on {name}", "Visning af lyden": "How to show the sound", "Nu spiller": "Now playing", Lydrummet: "The sound room", Tv: "TV", "Lyd via {name}": "Sound via {name}", "siden {time}": "since {time}", "på pause": "paused",
  Slukket: "Off", Stille: "Quiet", Tændt: "On", "Lydstyrke på {name}": "Volume on {name}", "{n} procent": "{n} percent", Pause: "Pause", Afspil: "Play",
  Til: "On", Fra: "Off",
  "{name} er tændt. Tryk for at slukke": "{name} is on. Tap to turn it off", "{name} er slukket. Tryk for at tænde": "{name} is off. Tap to turn it on",
  "{name} ned": "{name} down", "{name} op": "{name} up",
  "{tv} viser {what}": "{tv} is showing {what}", "{tv} er slukket": "{tv} is off", noget: "something",
  "Kilde på {name}": "Source on {name}", Piletaster: "Arrow keys", Op: "Up", Ned: "Down", Venstre: "Left", Højre: "Right", Vælg: "Select", Tilbage: "Back", Hjem: "Home", Lavere: "Volume down", Højere: "Volume up",
  "Lyd fra på {name}": "Mute {name}", "Fjernbetjening til {name}": "Remote for {name}", "Tilbage på {name}": "Previous on {name}", "Frem på {name}": "Next on {name}", "Pause på {name}": "Pause {name}", "Afspil på {name}": "Play {name}",
  Lydstyrke: "Volume", Bund: "Bass", "På pause": "Paused",
  "Tale fremhævet": "Speech enhanced", Natlyd: "Night sound", "Surround fra": "Surround off", "Subwoofer fra": "Subwoofer off",
  "Balance, venstre og højre set fra rummet": "Balance, left and right as seen from the room",
  "Lyden når {seat}": "The sound reaches {seat}", "Lyden når næsten {seat}": "The sound almost reaches {seat}", "Lyden når ikke {seat}": "The sound doesn't reach {seat}", "Lyden bliver tæt på": "The sound stays close",
  "Lyden når midt i rummet": "The sound reaches the middle of the room", "Lyden når langt ind i rummet": "The sound reaches far into the room", "Lyden fylder hele rummet": "The sound fills the whole room",
  sofaen: "the sofa", lænestolen: "the armchair", sækkestolen: "the bean bag", sengen: "the bed", spisebordet: "the dining table", bordet: "the table", skrivebordet: "the desk",
  "Stille i rummet": "Quiet in the room", "Tale er fremhævet.": "Speech is enhanced.", "Natlyd er slået til.": "Night sound is on.", "Der er stille i rummet.": "It is quiet in the room.",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
layer = own("r5-lyd", layer);

export default { id: "r5-lyd", views: {}, acts, inputs, css, en, init: bindDrag };
