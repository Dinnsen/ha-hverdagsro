/* Hverdagsro – Rum, the Lyd layer (0.32.0, 0.32.1; owner: Agent 1). The contract is in hv-room5.js.
   [Nu spiller | Lydrummet]
   Nu spiller (music and video): a record player while music plays (the record turns, the arm is on it); a TV when the
   TV is on or is the speaker's source – a generic set on its stand that glows on the wall, with what it shows inside
   the screen (the picture fitted, or the app's logo on a slow ambient light in the picture's own colours), the app,
   title and progress as a lower third, and a light that sweeps the glass; off it is a dark glossy screen. Under it
   the volume as a knob, and for a TV a small remote with only what the players support: the sources/apps, play/pause,
   previous/next, a d-pad with back and home (remote.send_command on the TV's or box's own remote entity, webostv.button
   for an LG), volume steps and mute. The TV as one switch, and the speaker's own settings (the config and diagnostic
   entities on its device) behind "Indstillinger på {device}".
   Lydrummet: only when the room's speakers or TV are placed in Husbyggeren – the room from above (its walls, doors,
   windows and furniture as drawn there), turned so the speaker is at the top, and the sound as contour lines into the
   room: their reach follows the volume, their width the surround level, the bass glows from the subwoofer, balance
   leans the field, speech enhancement and night sound show; a handle at the tip sets volume (and balance) by drag,
   chips Lydstyrke · Bredde · Bund · Balance for the numbers the speaker has. Calm pulses only while it plays.
   One physical speaker shows once (Music Assistant's second player for a Sonos is the same speaker: hv-rooms.js
   dedupePlayers). Only what the household's own players have. */
import * as House from "./hv-house.js";
import { roomMedia, findRoom, meta } from "./hv-roomkit.js";
import { dedupePlayers, tvLike, tvShow, playerName, paintPics } from "./hv-rooms.js";
import { own } from "./hv-text.js";

export const LAYER = { key: "lyd", name: "Lyd", icon: "speaker", colorVar: "--ly-lyd", has: (ctx, room) => roomMedia(ctx, room).some((id) => !BAD.has(ctx.hass.states[id]?.state)) };

const BAD = new Set(["unavailable", "unknown"]);
const S = { tab: {}, open: {}, more: {}, vol: {}, pv: {}, chip: {}, disp: {}, geo: {}, raf: null };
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
const SLID = `<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>`;
const CHEV = `<path d="M6 9l6 6 6-6"/>`;
const PAUSEI = `<rect x="6" y="5" width="4" height="14" rx="1.5"/><rect x="14" y="5" width="4" height="14" rx="1.5"/>`;
const PLAYI = `<path d="M8 5l11 7-11 7z"/>`;
const PREVI = `<path d="M18 6l-8 6 8 6zM6 6v12"/>`;
const NEXTI = `<path d="M6 6l8 6-8 6zM18 6v12"/>`;
const BACKI = `<path d="M9 14l-4-4 4-4"/><path d="M5 10h9a5 5 0 0 1 0 10h-3"/>`;
const HOMEI = `<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>`;
const MUTEI = `<path d="M4 10v4h4l5 4V6l-5 4z"/><path d="M17 9l5 6M22 9l-5 6"/>`;
const SPKI = `<path d="M4 10v4h4l5 4V6l-5 4z"/><path d="M16.5 9.5a3.5 3.5 0 0 1 0 5"/>`;
const ARR = { up: `<path d="M6 15l6-6 6 6"/>`, down: `<path d="M6 9l6 6 6-6"/>`, left: `<path d="M15 6l-6 6 6 6"/>`, right: `<path d="M9 6l6 6-6 6"/>` };

/* ------------------------------------------------------------------ the room's players */
/* The speaker (music), the TV (its screen, the boxes that feed it), which one sounds and which one the remote steers. */
function players(ctx, room) {
  const st = (id) => ctx.hass.states[id];
  const { list: all, canon } = dedupePlayers(ctx, roomMedia(ctx, room));
  const list = all.filter((id) => !BAD.has(st(id)?.state));
  const tvs = list.filter((id) => tvLike(ctx, id));
  const show = tvs.length ? tvShow(ctx, tvs) : null;
  const screen = show?.screen || null;
  const spk = list.find((id) => !tvs.includes(id)) || null;
  const sS = spk && st(spk);
  const off = (id) => !id || ["off", "standby"].includes(st(id)?.state);
  const tvOn = !!show?.on;
  // a room with only a TV shows the TV, on or off
  const tvMode = (!!sS && tvSource(sS)) || (!sS && tvs.length > 0) || (tvOn && sS.state !== "playing");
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
  const tab = plan && S.tab[room.id] === "rum" ? "rum" : "plade";
  const sw = plan
    ? `<div class="v5y-seg" role="group" aria-label="${esc(t("Visning af lyden"))}"><button data-act="v5y-tab" data-k="plade" aria-pressed="${tab === "plade"}">${ic(NOWI)}<span>${esc(t("Nu spiller"))}</span></button><button data-act="v5y-tab" data-k="rum" aria-pressed="${tab === "rum"}">${ic(ROOMI)}<span>${esc(t("Lydrummet"))}</span></button></div>`
    : "";
  const body = tab === "rum" ? lydrum(ctx, room, P, plan) : plade(ctx, room, P);
  return {
    html: `<div class="v5y-root${opts.layout === "wide" ? " wide" : ""}" data-room="${esc(room.id)}">${sw}<div class="v5y-card">${body}${shared(ctx, room, P)}</div></div>`,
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
const volOf = (ctx, id) => {
  const s = ctx.hass.states[id];
  const local = S.vol[id] && S.vol[id].until > Date.now() ? S.vol[id].v : null;
  return local ?? (s?.attributes?.volume_level != null ? Math.round(s.attributes.volume_level * 100) : null);
};

function knob(ctx, room, id) {
  const { t, esc } = ctx;
  const s = ctx.hass.states[id];
  const vol = volOf(ctx, id);
  if (vol == null || !has(s, F.VOLUME_SET)) return "";
  const a0 = 135, a1 = 405, a = a0 + (vol / 100) * 270, PI = Math.PI / 180;
  const p = (ang, r) => [50 + r * Math.cos(ang * PI), 50 + r * Math.sin(ang * PI)];
  const arc = (from, to, r) => {
    const [x0, y0] = p(from, r), [x1, y1] = p(to, r);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  return `<div class="v5y-kw" data-id="${esc(id)}" data-room="${esc(room.id)}"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="${arc(a0, a1, 44)}" fill="none" stroke="var(--v5y-track)" stroke-width="7" stroke-linecap="round"/>${vol > 0 ? `<path class="v5y-kf" d="${arc(a0, Math.max(a0 + 0.5, a), 44)}" fill="none" stroke="#8B6CFF" stroke-width="7" stroke-linecap="round"/>` : ""}</svg>
    <div class="v5y-kr"><div class="v5y-kn" style="transform:rotate(${(a - 270).toFixed(1)}deg)"><span></span></div><b>${vol}</b></div>
    <input class="v5y-sr" type="range" min="0" max="100" value="${vol}" data-in="v5y-vol" data-id="${esc(id)}" aria-label="${esc(t("Lydstyrke på {name}", { name: playerName(ctx, id) }))}" aria-valuetext="${esc(t("{n} procent", { n: vol }))}"></div>`;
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
  const { t, esc } = ctx;
  const s = ctx.hass.states[P.main];
  const playing = s?.state === "playing";
  const np = nowPlaying(ctx, P);
  const spin = playing && !P.tvMode;
  const hero = `<div class="v5y-hero${P.tvMode ? " tv" : ""}${spin ? " spin" : ""}">
      <div class="v5y-deckw" aria-hidden="true"><div class="v5y-cab"><div class="v5y-wood"></div></div>
      <div class="v5y-deck"><div class="v5y-plat"></div><div class="v5y-rec"><div class="v5y-lab"><span>${esc(String(s?.attributes?.media_artist || "").slice(0, 22).toUpperCase())}</span><b>${esc(String(s?.attributes?.media_title || "").slice(0, 26))}</b><i></i></div></div><div class="v5y-arm${playing && !P.tvMode ? " on" : ""}"><i></i></div><span class="v5y-led${playing ? " on" : ""}"></span></div></div>
      ${P.tvs.length || P.tvMode ? tvSet(ctx, P) : ""}
    </div>`;
  const controls = P.tvMode
    ? ""
    : `<div class="v5y-tr">${has(s, F.PREV) ? `<button class="v5y-rb" data-act="v5y-cmd" data-id="${esc(P.main)}" data-k="media_previous_track" aria-label="${esc(t("Forrige nummer"))}">${ic(PREVI, 18, 2.2)}</button>` : ""}<button class="v5y-pp" data-act="v5y-cmd" data-id="${esc(P.main)}" data-k="media_play_pause" aria-label="${esc(playing ? t("Pause") : t("Afspil"))}">${playing ? ic(PAUSEI, 22, 0, "currentColor") : ic(PLAYI, 22, 0, "currentColor")}</button>${has(s, F.NEXT) ? `<button class="v5y-rb" data-act="v5y-cmd" data-id="${esc(P.main)}" data-k="media_next_track" aria-label="${esc(t("Næste nummer"))}">${ic(NEXTI, 18, 2.2)}</button>` : ""}</div>`;
  const volId = volTarget(ctx, P);
  return `<div class="v5y-view">${hero}<div class="v5y-np">${knob(ctx, room, volId)}<div class="v5y-nt"><b>${esc(np.title)}</b><span>${esc(np.sub)}</span>${controls}</div></div>${P.tvMode ? remote(ctx, room, P, volId) : ""}</div>`;
}

/* The TV's remote: only what the players support. */
function remote(ctx, room, P, volId) {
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
  const playing = cS.state === "playing";
  const tr = has(cS, F.PAUSE) || has(cS, F.PLAY)
    ? `<div class="v5y-tr">${has(cS, F.PREV) ? `<button class="v5y-rb" data-act="v5y-cmd" data-id="${esc(P.ctl)}" data-k="media_previous_track" aria-label="${esc(t("Tilbage på {name}", { name }))}">${ic(PREVI, 17, 2.2)}</button>` : ""}<button class="v5y-pp" data-act="v5y-cmd" data-id="${esc(P.ctl)}" data-k="media_play_pause" aria-label="${esc(playing ? t("Pause på {name}", { name }) : t("Afspil på {name}", { name }))}">${playing ? ic(PAUSEI, 20, 0, "currentColor") : ic(PLAYI, 20, 0, "currentColor")}</button>${has(cS, F.NEXT) ? `<button class="v5y-rb" data-act="v5y-cmd" data-id="${esc(P.ctl)}" data-k="media_next_track" aria-label="${esc(t("Frem på {name}", { name }))}">${ic(NEXTI, 17, 2.2)}</button>` : ""}</div>`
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
  const rxO = d.R * d.W, cxO = d.sh;
  const gy = d.R * 0.3, hw = rxO * 0.954;
  const wide = d.R < 20 ? "M0 0" : (() => {
    const a = geo.W(cxO - hw, gy), b = geo.W(cxO + hw, gy), a1 = geo.W(cxO - hw + 7, gy - 5), a2 = geo.W(cxO - hw + 7, gy + 5), b1 = geo.W(cxO + hw - 7, gy - 5), b2 = geo.W(cxO + hw - 7, gy + 5);
    return `M${a.map(f1).join(" ")}L${b.map(f1).join(" ")}M${a1.map(f1).join(" ")}L${a.map(f1).join(" ")}L${a2.map(f1).join(" ")}M${b1.map(f1).join(" ")}L${b.map(f1).join(" ")}L${b2.map(f1).join(" ")}`;
  })();
  const tip = geo.W(cxO, d.R), start = geo.W(0, 4);
  const by = Math.max(24, d.R * 0.9);
  const bal = Math.abs(d.sh) < 1 ? "M0 0" : (() => {
    const a = geo.W(0, by), b = geo.W(cxO, by), s = Math.sign(d.sh), b1 = geo.W(cxO - s * 6, by - 5), b2 = geo.W(cxO - s * 6, by + 5);
    return `M${a.map(f1).join(" ")}L${b.map(f1).join(" ")}M${b1.map(f1).join(" ")}L${b.map(f1).join(" ")}L${b2.map(f1).join(" ")}`;
  })();
  const [sgx, sgy] = geo.W(d.sh * 0.3, d.R * 0.42);
  return {
    c: [0, 1, 2, 3, 4].map(lobe),
    sub: { cx: f1(sgx), cy: f1(sgy), rx: f1(d.sr * g * Math.min(1, 0.35 + d.R / geo.RMAX)), ry: f1(d.R * 0.55 + 26 * g), transform: `rotate(${deg} ${f1(sgx)} ${f1(sgy)})`, opacity: (d.so * (d.act ? 1 : 0.4)).toFixed(3) },
    sp: { d: P([[-12 * g, 1], [12 * g, 1], [sx + 34 * g, 116 * g], [sx - 34 * g, 116 * g]]), opacity: (d.sp * (d.act ? 0.9 : 0.35)).toFixed(3) },
    gv: `M${start.map(f1).join(" ")}L${tip.map(f1).join(" ")}`,
    gw: wide,
    gb: bal,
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

function lydrum(ctx, room, P, plan) {
  const { t, esc } = ctx;
  const music = !P.tvMode;
  const src = P.spk || P.main;
  // the sounding speaker's drawn place: a soundbar first, else the one nearest the TV, else the first
  const mine = plan.items.filter((i) => i.ent === src && i.type === "speaker");
  const tvIt = plan.items.find((i) => i.type === "tv");
  const near = (i) => (tvIt ? Math.hypot(i.x - tvIt.x, i.y - tvIt.y) : 0);
  const main = mine.find((i) => i.w && i.w > (i.h || i.w) * 2.5) || mine.slice().sort((a, b) => near(a) - near(b))[0] || plan.items.find((i) => i.ent === src) || tvIt || plan.items[0];
  const geo = planGeo(plan, main);
  const volId = volTarget(ctx, P);
  const set = soundSet(ctx, src);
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
    } else if (!isMain) dots.push(`${play ? [0.5, 1].map((f, j) => `<circle class="v5y-ring" cx="${f1(x)}" cy="${f1(y)}" r="${f1(14 + 16 * f)}" style="animation-delay:${j * 1.2}s"/>`).join("") : ""}<circle cx="${f1(x)}" cy="${f1(y)}" r="${it.ent === src ? 5.5 : 7}" class="v5y-dot${it.ent === src ? " sat" : ""}${play ? " on" : ""}"/>`);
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
  const chips = chipsOf(ctx, set, volId, music);
  const cur = chips.find((c) => c.k === S.chip[room.id]) || chips[0];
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
      <path data-f="gv" d="${sh.gv}" class="v5y-guide gv${cur?.k === "vol" ? " on" : ""}"/>
      <path data-f="gw" d="${sh.gw}" class="v5y-guide gw${cur?.k === "wide" ? " on" : ""}"/>
      <path data-f="gb" d="${sh.gb}" class="v5y-guide gb${cur?.k === "bal" ? " on" : ""}"/>
      <ellipse data-f="gs" class="v5y-guide gs${cur?.k === "sub" ? " on" : ""}" cx="${sh.sub.cx}" cy="${sh.sub.cy}" rx="${sh.sub.rx}" ry="${sh.sub.ry}" transform="${sh.sub.transform}"/>
      ${dots.join("")}
    </g>
    <polygon points="${poly}" class="v5y-walls"/>
    <g transform="matrix(${geo.m})">${plan.opens.map(openSvg).join("")}</g>
    ${mainShape}
  </svg>`;
  const legHtml = `<div class="v5y-leg" aria-live="polite"><span>${esc(leg.eye)}</span><b>${esc(leg.main)}</b></div>`;
  const hd = canDrag ? `<div class="v5y-hd" data-room="${esc(room.id)}" style="left:${((sh.hd[0] / VW) * 100).toFixed(2)}%;top:${((sh.hd[1] / geo.VH) * 100).toFixed(2)}%" aria-hidden="true"><span></span></div>` : "";
  const planHtml = `<div class="v5y-plan${act ? " act" : ""}${music ? "" : " tvm"}" data-room="${esc(room.id)}" style="aspect-ratio:${VW} / ${geo.VH}">${svg}${labels.join("")}${tags.length ? `<div class="v5y-tags">${tags.map(([n, k]) => `<span class="v5y-tag ${k}">${esc(n)}</span>`).join("")}</div>` : ""}${legHtml}<span class="v5y-sr2">${esc(leg.sr)}</span>${hd}</div>`;
  // the chips and the range for the chosen one
  let shape = "";
  if (cur) {
    const r = rangeOf(ctx, cur, set, music, volId);
    const pct = ((r.v - r.min) / (r.max - r.min || 1)) * 100, fl = r.bip ? Math.min(pct, 50) : 0, fw = r.bip ? Math.abs(pct - 50) : pct;
    const row = r.off
      ? `<div class="v5y-off"><span>${esc(r.off)}</span><button data-act="v5y-sw" data-id="${esc(r.onId)}" data-to="on">${esc(t("Slå til"))}</button></div>`
      : `<div class="v5y-rng"><div class="v5y-rt"><span class="v5y-trk"></span>${r.bip ? `<span class="v5y-mid"></span>` : ""}<span class="v5y-fill${cur.k === "sub" ? " sub" : ""}" style="left:${fl.toFixed(2)}%;width:${fw.toFixed(2)}%"></span><input type="range" min="${r.min}" max="${r.max}" step="${r.step}" value="${r.v}" data-in="v5y-fld" data-k="${cur.k}" data-id="${esc(r.id)}" data-room="${esc(room.id)}" aria-label="${esc(r.label)}" aria-valuetext="${esc(r.show)}"></div><b>${esc(r.show)}</b></div>`;
    shape = `<div class="v5y-shape">${chips.length > 1 ? `<div class="v5y-chips" role="group" aria-label="${esc(t("Hvad former du"))}">${chips.map((c) => `<button data-act="v5y-chip" data-k="${c.k}" aria-pressed="${c === cur}">${esc(t(c.n))}</button>`).join("")}</div>` : ""}${row}</div>`;
  }
  const flags = [set.speech, set.night].filter(Boolean);
  const fl = flags.length
    ? `<div class="v5y-flags">${flags.map((id) => {
        const on = isOn(ctx, id), n = id === set.speech ? t("Taleforstærkning") : t("Natlyd");
        return `<button class="v5y-flag${on ? " on" : ""}" data-act="v5y-sw" data-id="${esc(id)}" aria-pressed="${on}" aria-label="${esc(t("{name}, {state}", { name: n, state: on ? t("slået til") : t("slået fra") }))}"><span class="v5y-tg"><i></i></span><span><b>${esc(n)}</b><small>${esc(on ? t("Til") : t("Fra"))}</small></span></button>`;
      }).join("")}</div>`
    : "";
  const np = nowPlaying(ctx, P);
  const s = ctx.hass.states[P.main], playing = s?.state === "playing";
  return `<div class="v5y-view">${planHtml}${shape}${fl}
    <div class="v5y-bar">${music || has(s, F.PAUSE) ? `<button class="v5y-pp sm" data-act="v5y-cmd" data-id="${esc(P.main)}" data-k="media_play_pause" aria-label="${esc(playing ? t("Pause") : t("Afspil"))}">${playing ? ic(PAUSEI, 20, 0, "currentColor") : ic(PLAYI, 20, 0, "currentColor")}</button>` : `<span class="v5y-pp sm tvb">${ic(TVI, 20, 2)}</span>`}<span><b>${esc(np.title)}</b><small>${esc(np.sub)}</small></span></div></div>`;
}
const sgn = (v) => (v > 0 ? "+" + v : v < 0 ? "−" + Math.abs(v) : "0");
const balTxt = (ctx, v) => (v === 0 ? ctx.t("Midt") : (v < 0 ? ctx.t("V") : ctx.t("H")) + " " + Math.abs(v));
function chipsOf(ctx, set, volId, music) {
  const out = [];
  if (volId && has(ctx.hass.states[volId], F.VOLUME_SET)) out.push({ k: "vol", n: "Lydstyrke" });
  if (set.sur || set.msur || set.surOn) out.push({ k: "wide", n: "Bredde" });
  if (set.sub || set.subOn || set.bass) out.push({ k: "sub", n: "Bund" });
  if (set.bal) out.push({ k: "bal", n: "Balance" });
  return out;
}
function rangeOf(ctx, c, set, music, volId) {
  const { t } = ctx;
  const attr = (id) => ctx.hass.states[id]?.attributes || {};
  if (c.k === "vol") {
    const v = volOf(ctx, volId) ?? 0;
    return { id: volId, min: 0, max: 100, step: 1, v, show: String(v), label: t("Lydstyrke på {name}", { name: playerName(ctx, volId) }) };
  }
  if (c.k === "wide") {
    const id = music ? set.msur || set.sur : set.sur || set.msur;
    if (set.surOn && !isOn(ctx, set.surOn)) return { off: t("Surround er slået fra"), onId: set.surOn };
    if (!id) return { off: t("Surround er slået til"), onId: set.surOn };
    const v = numOf(ctx, id) ?? 0;
    return { id, min: attr(id).min ?? -15, max: attr(id).max ?? 15, step: attr(id).step ?? 1, v, bip: true, show: sgn(v), label: ctx.name(id) };
  }
  if (c.k === "sub") {
    if (set.subOn && !isOn(ctx, set.subOn)) return { off: t("Subwoofer er slået fra"), onId: set.subOn };
    const id = set.sub || set.bass;
    if (!id) return { off: t("Subwoofer er slået til"), onId: set.subOn };
    const v = numOf(ctx, id) ?? 0;
    return { id, min: attr(id).min ?? -10, max: attr(id).max ?? 10, step: attr(id).step ?? 1, v, bip: true, show: sgn(v), label: ctx.name(id) };
  }
  const id = set.bal, v = numOf(ctx, id) ?? 0;
  return { id, min: attr(id).min ?? -100, max: attr(id).max ?? 100, step: Math.max(attr(id).step ?? 1, 5), v, bip: true, show: balTxt(ctx, v), label: t("Balance, venstre og højre set fra rummet") };
}
/* The words under the field: how far the sound reaches (to the room's own sofa, bed or table, when it has one). */
function legend(ctx, room, d, tgt, set, music) {
  const { t } = ctx;
  const G = S.geo[room.id], geo = G?.geo;
  const k = S.chip[room.id] || "vol";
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
  let eye, main;
  const lvl = (music ? numOf(ctx, set.msur) ?? numOf(ctx, set.sur) : numOf(ctx, set.sur) ?? numOf(ctx, set.msur)) ?? 0;
  if (k === "wide") {
    eye = t("Bredde");
    main = set.surOn && !isOn(ctx, set.surOn) ? t("Surround fra") : `${sgn(lvl)} · ${lvl > 0 ? t("bredere") : lvl < 0 ? t("smallere") : t("normal")}`;
  } else if (k === "sub") {
    const g = numOf(ctx, set.sub) ?? numOf(ctx, set.bass) ?? 0;
    eye = t("Bund");
    main = set.subOn && !isOn(ctx, set.subOn) ? t("Subwoofer fra") : `${sgn(g)} · ${g > 0 ? t("mere bund") : g < 0 ? t("mindre bund") : t("normal")}`;
  } else if (k === "bal") {
    const b = numOf(ctx, set.bal) ?? 0;
    eye = `${t("Balance")} · ${balTxt(ctx, b)}`;
    main = b === 0 ? t("Midt i rummet") : b < 0 ? t("Mod venstre") : t("Mod højre");
  } else {
    eye = `${act ? t("Lydstyrke") : t("På pause")}${vol != null ? ` · ${vol}` : ""}`;
    main = act ? reach : t("Stille i rummet");
  }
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
    else if (f === "sub" || f === "gs") {
      for (const a of ["cx", "cy", "rx", "ry", "transform"]) el.setAttribute(a, sh.sub[a]);
      if (f === "sub") el.setAttribute("opacity", sh.sub.opacity);
    } else if (f === "sp") {
      el.setAttribute("d", sh.sp.d);
      el.setAttribute("opacity", sh.sp.opacity);
    } else if (f === "gv" || f === "gw" || f === "gb") el.setAttribute("d", sh[f]);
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

function shared(ctx, room, P) {
  const { t, esc } = ctx;
  const set = settingsOf(ctx, P.spk || P.main);
  const tvS = P.screen && ctx.hass.states[P.screen];
  const tvName = P.screen ? playerName(ctx, P.screen) : t("Tv");
  // a TV that can't be turned on from Home Assistant (webOS without its wake-up automation) is only turned off here
  const noOn = !P.tvOn && tvS && !has(tvS, F.TURN_ON);
  const tile = tvS
    ? `<button class="v5y-tile tvt${P.tvOn ? " on" : ""}" data-act="v5y-tv" data-id="${esc(P.screen)}" aria-pressed="${P.tvOn}"${noOn ? " disabled" : ""} aria-label="${esc(P.tvOn ? t("{name} er tændt. Tryk for at slukke", { name: tvName }) : t("{name} er slukket. Tryk for at tænde", { name: tvName }))}"><span class="v5y-ti">${ic(TVI, 18, 2.2)}</span><span class="v5y-tt"><b>${esc(t("Tv"))}</b><small>${esc(P.tvOn ? (P.show?.app ? P.show.app : t("Tændt")) : t("Slukket"))}</small></span><span class="v5y-tg"><i></i></span></button>`
    : "";
  const open = !!S.open[room.id];
  const setT = set.items.length
    ? `<button class="v5y-tile st${open ? " open" : ""}" data-act="v5y-open" aria-expanded="${open}" aria-label="${esc(t("Indstillinger på {device}: {n}", { device: set.dev, n: set.items.length }))}"><span class="v5y-ti v">${ic(SLID, 18, 2.2)}</span><span class="v5y-tt"><b>${esc(set.dev)}</b><small>${esc(t("{n} indstillinger", { n: set.items.length }))}</small></span><span class="v5y-chev">${ic(CHEV, 16, 2.4)}</span></button>`
    : "";
  if (!tile && !setT) return "";
  const rows = (ids) => ids.map((id) => {
    const s = ctx.hass.states[id], d = id.split(".")[0], n = short(ctx, id, set.dev);
    if (d === "switch") return `<div class="v5y-set"><span>${esc(n)}</span><button class="v5y-mini${s.state === "on" ? " on" : ""}" data-act="v5y-sw" data-id="${esc(id)}" aria-pressed="${s.state === "on"}" aria-label="${esc(n)}"${BAD.has(s.state) ? " disabled" : ""}><span class="v5y-tg"><i></i></span></button></div>`;
    if (d === "number") {
      const a = s.attributes, v = parseFloat(s.state);
      return `<div class="v5y-set"><span>${esc(n)}</span><span class="v5y-num"><button data-act="v5y-step" data-id="${esc(id)}" data-d="-1" aria-label="${esc(t("{name} ned", { name: n }))}"${!Number.isFinite(v) || v <= (a.min ?? -Infinity) ? " disabled" : ""}>−</button><b>${esc(s.state)}</b><button data-act="v5y-step" data-id="${esc(id)}" data-d="1" aria-label="${esc(t("{name} op", { name: n }))}"${!Number.isFinite(v) || v >= (a.max ?? Infinity) ? " disabled" : ""}>+</button></span></div>`;
    }
    if (d === "select") return `<div class="v5y-set"><span>${esc(n)}</span><select data-in="v5y-sel" data-id="${esc(id)}" aria-label="${esc(n)}">${(s.attributes.options || []).map((o) => `<option${o === s.state ? " selected" : ""}>${esc(o)}</option>`).join("")}</select></div>`;
    return `<div class="v5y-set"><span>${esc(n)}</span><em>${esc(ctx.hass.formatEntityState ? ctx.hass.formatEntityState(s) : s.state)}</em></div>`;
  }).join("");
  const more = !!S.more[room.id];
  const first = set.items.slice(0, 5), rest = set.items.slice(5);
  const drawer = open && set.items.length
    ? `<div class="v5y-drawer"><div class="v5y-dh"><b>${esc(t("Indstillinger på {device}", { device: set.dev }))}</b></div>${rows(first)}${rest.length ? `<button class="v5y-more" data-act="v5y-more" aria-expanded="${more}">${esc(more ? t("Færre") : t("Alle {n}", { n: set.items.length }))}</button>${more ? rows(rest) : ""}` : ""}</div>`
    : "";
  return `<div class="v5y-tiles${tile && setT ? "" : " one"}">${tile}${setT}</div>${drawer}`;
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
  "v5y-chip": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    S.chip[room.id] = el.dataset.k;
    ctx.render(true);
  },
  "v5y-open": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    S.open[room.id] = !S.open[room.id];
    ctx.render(true);
  },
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
  "v5y-step": (el, ev, ctx) => {
    const s = ctx.hass.states[el.dataset.id];
    if (!s) return;
    const a = s.attributes, step = +a.step || 1, v = Math.max(a.min ?? -Infinity, Math.min(a.max ?? Infinity, (parseFloat(s.state) || 0) + step * +el.dataset.d));
    return ctx.call("number", "set_value", { entity_id: el.dataset.id, value: Math.round(v / step) * step });
  },
};
const setVol = (ctx, id, v) => {
  S.vol[id] = { v, until: Date.now() + 5000 };
  return ctx.call("media_player", "volume_set", { entity_id: id, volume_level: Math.max(0, Math.min(1, v / 100)) });
};
const setNum = (ctx, id, v) => {
  S.pv[id] = { v, until: Date.now() + 5000 };
  return ctx.call("number", "set_value", { entity_id: id, value: v });
};
/* A finger on the field's range: the field follows at once, Home Assistant gets the value when it is let go. */
function preview(ctx, room, k, id, v) {
  const G = S.geo[room];
  if (!G) return;
  if (k === "vol") S.vol[id] = { v, until: Date.now() + 5000 };
  else S.pv[id] = { v, until: Date.now() + 5000 };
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
  "v5y-vol": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    return setVol(ctx, el.dataset.id, +el.value).then(() => ctx.render(true));
  },
  "v5y-fld": (el, ev, ctx) => {
    const k = el.dataset.k, id = el.dataset.id, v = +el.value, room = el.dataset.room;
    const b = el.closest(".v5y-rng")?.querySelector("b");
    if (b) b.textContent = k === "bal" ? balTxt(ctx, v) : k === "vol" ? String(v) : sgn(v);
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
  "v5y-sel": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    return ctx.call("select", "select_option", { entity_id: el.dataset.id, option: el.value });
  },
};

/* The volume knob and the field's handle: turned and dragged with a finger (bound once for the panel). */
function bindKnob(ctx) {
  const root = ctx.root;
  if (root.__v5y) return;
  root.__v5y = true;
  let g = null, h = null;
  const val = (kw, e) => {
    const r = kw.getBoundingClientRect(), x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    let a = (Math.atan2(y, x) * 180) / Math.PI;
    a = ((a - 135) % 360 + 360) % 360;
    if (a > 270) a = a > 315 ? 0 : 270;
    return Math.round((a / 270) * 100);
  };
  const paint = (kw, v) => {
    const b = kw.querySelector(".v5y-kr b");
    if (b) b.textContent = v;
    const kn = kw.querySelector(".v5y-kn");
    if (kn) kn.style.transform = `rotate(${(135 + v * 2.7 - 270).toFixed(1)}deg)`;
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
    const kw = e.target.closest?.(".v5y-kw");
    if (!kw) return;
    e.preventDefault();
    g = { kw, id: kw.dataset.id, pid: e.pointerId, v: val(kw, e), last: null };
    ctx._busy = true;
    try {
      kw.setPointerCapture(e.pointerId);
    } catch (err) {
      /* not capturable */
    }
    paint(kw, g.v);
  });
  root.addEventListener("pointermove", (e) => {
    if (h && e.pointerId === h.pid) {
      const v = fromHandle(e), G = S.geo[h.room];
      h.last = v;
      preview(ctx, h.room, "vol", G.volId, v.vol);
      if (v.bal != null) preview(ctx, h.room, "bal", G.set.bal, v.bal);
      return;
    }
    if (!g || e.pointerId !== g.pid) return;
    let v = val(g.kw, e);
    if (Math.abs(v - g.v) > 50) v = g.v > 50 ? 100 : 0;
    g.v = v;
    paint(g.kw, v);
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
    if (!g || e.pointerId !== g.pid) return;
    const x = g;
    g = null;
    ctx._busy = false;
    if (e.type === "pointerup") setVol(ctx, x.id, x.v).then(() => ctx.render(true));
    else ctx.render(true);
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
/* the record player and the TV share the stage: one fades into the other */
.v5y-hero { position: relative; width: 330px; max-width: 100%; aspect-ratio: 330 / 220; margin: 0 auto; }
.v5y-root.wide .v5y-hero { width: min(100%, 460px); }
.v5y-deckw { position: absolute; inset: 0; transition: opacity .6s ease, transform .6s ease; }
.v5y-hero.tv .v5y-deckw { opacity: 0; transform: scale(.94); pointer-events: none; }
.v5y-cab { position: absolute; left: 0; top: 0; width: 100%; height: 100%; border-radius: 16px; background: linear-gradient(160deg, #5A3B26, #3A2516); box-shadow: 0 10px 20px -12px rgba(27,23,48,.6); overflow: hidden; }
.v5y-wood { position: absolute; inset: 0; background: repeating-linear-gradient(172deg, rgba(255,255,255,.03) 0 2px, rgba(255,255,255,0) 2px 7px); }
.v5y-deck { position: absolute; inset: 0; }
.v5y-plat { position: absolute; left: 4.2%; top: 3.6%; width: 61.8%; aspect-ratio: 1; border-radius: 50%; background: radial-gradient(circle closest-side, #2B2733 0 94%, rgba(0,0,0,0) 94.5%), repeating-conic-gradient(#B9B4C6 0 2.5deg, #6F6A7E 2.5deg 5deg); box-shadow: 0 6px 14px rgba(0,0,0,.45); }
.v5y-rec { position: absolute; left: 7.3%; top: 8.2%; width: 55.6%; aspect-ratio: 1; border-radius: 50%; background: radial-gradient(circle closest-side, rgba(0,0,0,0) 0 37%, #121016 37.5% 39%, rgba(0,0,0,0) 39.5% 55%, rgba(0,0,0,.4) 55.5% 56.5%, rgba(0,0,0,0) 57% 76%, rgba(0,0,0,.4) 76.5% 77.5%, rgba(0,0,0,0) 78%), repeating-radial-gradient(circle, #19171E 0 1.2px, #23202A 1.2px 2.4px); box-shadow: inset 0 0 0 2px #0D0C11; }
.v5y-hero.spin .v5y-rec { animation: v5yspin 1.8s linear infinite; }
@keyframes v5yspin { to { transform: rotate(360deg) } }
.v5y-lab { position: absolute; left: 31%; top: 31%; width: 38%; height: 38%; border-radius: 50%; background: radial-gradient(circle at 40% 35%, #FFE2B0, #F2B865); color: #1B1730; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; overflow: hidden; }
.v5y-lab span { font-size: 6px; font-weight: 800; letter-spacing: .08em; max-width: 90%; white-space: nowrap; overflow: hidden; }
.v5y-lab b { font-family: var(--font-display); font-size: 10.5px; line-height: 12px; font-weight: 800; max-width: 90%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5y-lab i { width: 6px; height: 6px; border-radius: 3px; background: #1B1730; margin-top: 3px; }
.v5y-arm { position: absolute; left: 84%; top: 7%; width: 4%; height: 64%; transform-origin: 50% 6%; transform: rotate(4deg); transition: transform 1.4s cubic-bezier(.45,0,.25,1); }
.v5y-arm::before { content: ""; position: absolute; left: -110%; top: -6%; width: 320%; aspect-ratio: 1; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #F2F0F6, #A8A3B7); box-shadow: 0 2px 4px rgba(0,0,0,.4); }
.v5y-arm i { position: absolute; left: 30%; top: 0; width: 40%; height: 100%; border-radius: 2px; background: linear-gradient(90deg, #E4E1EE, #A8A3B7); }
.v5y-arm i::after { content: ""; position: absolute; left: -110%; bottom: -4%; width: 320%; height: 9%; border-radius: 2px; background: #6250d6; }
.v5y-arm.on { transform: rotate(24deg); }
.v5y-led { position: absolute; left: 3.6%; top: 4.5%; width: 7px; height: 7px; border-radius: 4px; background: #4A4458; }
.v5y-led.on { background: #2FB57A; box-shadow: 0 0 6px #2FB57A; }
/* the TV: thin bezel, slim stand, the screen's light on the wall */
.v5y-tvw { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; opacity: 0; transform: scale(.96); transition: opacity .7s ease .15s, transform .7s ease .15s; pointer-events: none; }
.v5y-hero.tv .v5y-tvw { opacity: 1; transform: none; pointer-events: auto; }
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
.v5y-kw { position: relative; width: 100px; height: 100px; flex: none; touch-action: none; cursor: grab; }
.v5y-kw svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.v5y-kr { position: absolute; left: 16px; top: 16px; width: 68px; height: 68px; border-radius: 34px; background: radial-gradient(circle at 35% 30%, #FFFFFF, #E4E1EE 55%, #C9C4D8); box-shadow: 0 6px 14px -6px rgba(27,23,48,.45), inset 0 -2px 4px rgba(27,23,48,.12); color: #1B1730; }
.v5y-kn { position: absolute; inset: 0; transition: transform .3s ease; }
.v5y-kn span { position: absolute; left: 31px; top: 5px; width: 6px; height: 13px; border-radius: 3px; background: #6250d6; }
.v5y-kr b { position: absolute; inset: 0; display: grid; place-items: center; font-family: var(--font-display); font-size: 20px; font-weight: 800; }
.v5y-sr { position: absolute; width: 1px; height: 1px; opacity: 0; overflow: hidden; }
.v5y-kw:focus-within .v5y-kr { box-shadow: 0 0 0 3px #8B6CFF; }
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
.v5y-tile { min-height: 56px; border: 0; border-radius: 16px; padding: 6px 10px; display: flex; align-items: center; gap: 10px; background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: background .3s ease, box-shadow .3s ease; }
.v5y-tile.tvt.on { background: color-mix(in srgb, #1F64B8 10%, var(--surface)); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, #1F64B8 45%, transparent); }
.v5y-ti { width: 32px; height: 32px; flex: none; border-radius: 10px; background: var(--surface); display: grid; place-items: center; color: #1F64B8; }
.v5y-tile.tvt.on .v5y-ti { background: #1F64B8; color: #fff; } .v5y-tile:disabled { cursor: default; opacity: .6; }
.v5y-ti.v { color: #5B3FD0; }
.v5y-tt { flex: 1; min-width: 0; } .v5y-tt b { display: block; font-size: 14px; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .v5y-tt small { display: block; font-size: 11.5px; line-height: 15px; font-weight: 600; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5y-tg { position: relative; width: 40px; height: 24px; flex: none; border-radius: 12px; background: var(--line); transition: background .3s ease; }
.v5y-tg i { position: absolute; left: 3px; top: 3px; width: 18px; height: 18px; border-radius: 9px; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.25); transition: transform .3s ease; }
.on > .v5y-tg, .on .v5y-tg { background: #1F64B8; } .on > .v5y-tg i, .on .v5y-tg i { transform: translateX(16px); }
.v5y-flag.on .v5y-tg, .v5y-mini.on .v5y-tg { background: #6250d6; }
.v5y-chev { display: grid; color: var(--muted); transition: transform .3s ease; } .v5y-tile.open .v5y-chev { transform: rotate(180deg); }
.v5y-drawer { border-radius: 18px; background: var(--surface-2); padding: 10px 12px; display: flex; flex-direction: column; gap: 2px; animation: v5yfade .3s ease both; }
.v5y-dh b { font-size: 11.5px; font-weight: 800; line-height: 16px; letter-spacing: .09em; text-transform: uppercase; color: var(--muted); }
.v5y-set { display: flex; align-items: center; gap: 8px; min-height: 44px; }
.v5y-set > span:first-child { flex: 1; min-width: 0; font-size: 14px; font-weight: 700; line-height: 18px; }
.v5y-set em { font-style: normal; font-size: 13px; font-weight: 700; color: var(--muted); }
.v5y-set select { font: inherit; font-size: 13px; font-weight: 700; color: var(--ink); background: var(--surface); border: 1.5px solid var(--line); border-radius: 12px; padding: 8px 10px; min-height: 40px; }
.v5y-mini { width: 56px; height: 44px; flex: none; border: 0; background: none; padding: 0; display: grid; place-items: center; cursor: pointer; }
.v5y-num { display: flex; align-items: center; flex: none; }
.v5y-num button { width: 44px; height: 44px; border: 0; border-radius: 12px; background: var(--surface); color: var(--ink); font: inherit; font-size: 18px; font-weight: 800; cursor: pointer; }
.v5y-num button:disabled { opacity: .4; }
.v5y-num b { min-width: 36px; text-align: center; font-size: 15px; }
.v5y-more { height: 44px; margin-top: 4px; border: 0; border-radius: 12px; background: var(--surface); font: inherit; font-weight: 800; font-size: 13px; color: #5B3FD0; cursor: pointer; }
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
.v5y-guide { fill: none; stroke: var(--fc); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; opacity: 0; transition: opacity .4s ease; }
.v5y-guide.gv { stroke-dasharray: 3 4; } .v5y-guide.gs { stroke: #C2410C; stroke-dasharray: 4 6; }
.v5y-guide.on { opacity: 1; }
.v5y-dot { fill: #fff; stroke: #6250d6; stroke-width: 3; } .v5y-dot.sat { stroke-width: 2.5; } .v5y-plan.tvm .v5y-dot { stroke: #1F64B8; }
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
.v5y-shape { border-radius: 18px; background: var(--surface-2); padding: 4px; display: flex; flex-direction: column; gap: 4px; }
.v5y-chips { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 2px; }
.v5y-chips button { height: 44px; min-width: 0; padding: 0 2px; border: 0; border-radius: 14px; background: transparent; color: var(--muted); font: inherit; font-size: 13px; font-weight: 800; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: background .3s ease, color .3s ease; }
.v5y-chips button[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 2px 8px rgba(27,23,48,.12); }
.v5y-rng { display: flex; align-items: center; gap: 10px; padding: 0 8px 0 10px; min-height: 44px; }
.v5y-rt { position: relative; flex: 1; min-width: 0; height: 44px; }
.v5y-trk { position: absolute; left: 0; right: 0; top: 19px; height: 6px; border-radius: 3px; background: var(--v5y-track); }
.v5y-mid { position: absolute; left: calc(50% - 1px); top: 15px; width: 2px; height: 14px; border-radius: 1px; background: var(--v5y-wall); }
.v5y-fill { position: absolute; top: 19px; height: 6px; border-radius: 3px; background: linear-gradient(90deg, #B9A8FF, #6250d6); }
.v5y-fill.sub { background: linear-gradient(90deg, #FFD58A, #FFB547); }
.v5y-rt input { -webkit-appearance: none; appearance: none; position: absolute; left: 0; top: 0; width: 100%; height: 44px; margin: 0; background: transparent; cursor: pointer; }
.v5y-rt input::-webkit-slider-runnable-track { height: 44px; background: transparent; }
.v5y-rt input::-webkit-slider-thumb { -webkit-appearance: none; width: 24px; height: 24px; margin-top: 10px; border-radius: 12px; background: #fff; box-shadow: 0 0 0 2.5px #6250d6, 0 2px 6px rgba(27,23,48,.3); }
.v5y-rt input::-moz-range-track { background: transparent; }
.v5y-rt input::-moz-range-thumb { width: 19px; height: 19px; border: 2.5px solid #6250d6; border-radius: 12px; background: #fff; }
.v5y-rng b { width: 52px; flex: none; text-align: right; font-family: var(--font-display); font-size: 18px; font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums; }
.v5y-off { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 4px 0 10px; }
.v5y-off span { flex: 1; min-width: 0; font-size: 13px; font-weight: 700; color: var(--muted); }
.v5y-off button { height: 44px; padding: 0 14px; border: 0; border-radius: 14px; background: var(--v5y-ink); color: var(--v5y-on-ink); font: inherit; font-weight: 800; font-size: 13px; cursor: pointer; }
.v5y-flags { display: flex; gap: 8px; }
.v5y-flag { flex: 1; min-width: 0; min-height: 52px; border: 0; border-radius: 16px; padding: 6px 10px; display: flex; align-items: center; gap: 10px; background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: background .3s ease, box-shadow .3s ease; }
.v5y-flag.on { background: color-mix(in srgb, #8B6CFF 14%, var(--surface)); box-shadow: inset 0 0 0 2px #8B6CFF; }
.v5y-flag b { display: block; font-size: 13px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .v5y-flag small { display: block; font-size: 11.5px; color: var(--muted); font-weight: 600; }
.v5y-bar { min-height: 56px; box-sizing: border-box; padding: 6px; border-radius: 18px; background: var(--surface-2); display: flex; align-items: center; gap: 10px; }
.v5y-bar > span { flex: 1; min-width: 0; } .v5y-bar b { display: block; font-size: 14.5px; line-height: 19px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .v5y-bar small { display: block; font-size: 12px; line-height: 16px; font-weight: 600; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5y-root button:focus-visible, .v5y-root select:focus-visible, .v5y-rt input:focus-visible { outline: 2px solid #8B6CFF; outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  .v5y-hero.spin .v5y-rec, .v5y-ring, .v5y-view, .v5y-drawer, .v5y-rem, .v5y-tag, .v5y-wall, .v5y-amb i, .v5y-scan, .v5y-tvw.logo .v5y-img, .v5y-prog i { animation: none !important; }
  .v5y-ring { opacity: .35; } .v5y-pulse { display: none; }
  .v5y-arm, .v5y-deckw, .v5y-tvw, .v5y-hd, .v5y-kn, .v5y-gloss, .v5y-wall { transition: none; }
}
`;

const en = {
  "Visning af lyden": "How to show the sound", "Nu spiller": "Now playing", Lydrummet: "The sound room", Tv: "TV", "Lyd via {name}": "Sound via {name}", "siden {time}": "since {time}", "på pause": "paused",
  Slukket: "Off", Stille: "Quiet", Tændt: "On", "Lydstyrke på {name}": "Volume on {name}", "{n} procent": "{n} percent", "Forrige nummer": "Previous track", "Næste nummer": "Next track", Pause: "Pause", Afspil: "Play",
  "Hvad former du": "What you shape", Til: "On", Fra: "Off", "Slå til": "Turn on", "{name}, {state}": "{name}, {state}", "slået til": "on", "slået fra": "off",
  "{name} er tændt. Tryk for at slukke": "{name} is on. Tap to turn it off", "{name} er slukket. Tryk for at tænde": "{name} is off. Tap to turn it on",
  "Indstillinger på {device}: {n}": "Settings on {device}: {n}", "{n} indstillinger": "{n} settings", "Indstillinger på {device}": "Settings on {device}", "{name} ned": "{name} down", "{name} op": "{name} up", Færre: "Fewer", "Alle {n}": "All {n}",
  "{tv} viser {what}": "{tv} is showing {what}", "{tv} er slukket": "{tv} is off", noget: "something",
  "Kilde på {name}": "Source on {name}", Piletaster: "Arrow keys", Op: "Up", Ned: "Down", Venstre: "Left", Højre: "Right", Vælg: "Select", Tilbage: "Back", Hjem: "Home", Lavere: "Volume down", Højere: "Volume up",
  "Lyd fra på {name}": "Mute {name}", "Fjernbetjening til {name}": "Remote for {name}", "Tilbage på {name}": "Previous on {name}", "Frem på {name}": "Next on {name}", "Pause på {name}": "Pause {name}", "Afspil på {name}": "Play {name}",
  Lydstyrke: "Volume", Bredde: "Width", Bund: "Bass", Balance: "Balance", "På pause": "Paused", Midt: "Centre", V: "L", H: "R",
  "Tale fremhævet": "Speech enhanced", Natlyd: "Night sound", Taleforstærkning: "Speech enhancement", "Surround fra": "Surround off", "Subwoofer fra": "Subwoofer off",
  "Surround er slået fra": "Surround is off", "Surround er slået til": "Surround is on", "Subwoofer er slået fra": "The subwoofer is off", "Subwoofer er slået til": "The subwoofer is on",
  "Balance, venstre og højre set fra rummet": "Balance, left and right as seen from the room",
  "Lyden når {seat}": "The sound reaches {seat}", "Lyden når næsten {seat}": "The sound almost reaches {seat}", "Lyden når ikke {seat}": "The sound doesn't reach {seat}", "Lyden bliver tæt på": "The sound stays close",
  "Lyden når midt i rummet": "The sound reaches the middle of the room", "Lyden når langt ind i rummet": "The sound reaches far into the room", "Lyden fylder hele rummet": "The sound fills the whole room",
  sofaen: "the sofa", lænestolen: "the armchair", sækkestolen: "the bean bag", sengen: "the bed", spisebordet: "the dining table", bordet: "the table", skrivebordet: "the desk",
  bredere: "wider", smallere: "narrower", normal: "normal", "mere bund": "more bass", "mindre bund": "less bass", "Midt i rummet": "Centred in the room", "Mod venstre": "Towards the left", "Mod højre": "Towards the right",
  "Stille i rummet": "Quiet in the room", "Tale er fremhævet.": "Speech is enhanced.", "Natlyd er slået til.": "Night sound is on.", "Der er stille i rummet.": "It is quiet in the room.",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
layer = own("r5-lyd", layer);

export default { id: "r5-lyd", views: {}, acts, inputs, css, en, init: bindKnob };
