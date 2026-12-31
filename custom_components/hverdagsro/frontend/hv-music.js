/* Hverdagsro – Musik.
   The family's speakers and TVs are Home Assistant media players (settings.media, or every media_player when none is chosen).
   A "zone" is one speaker, or a group of speakers that play the same (attributes.group_members, the first is the leader).
   Only Home Assistant's generic media-player features are used, read from supported_features, so it works with any
   integration. Tested against what these well-used integrations expose:
     - Sonos: grouping (join/unjoin), shuffle/repeat, sources, browse, bass/treble/loudness/night sound as number/switch entities
     - Music Assistant: grouping, queue-backed next/previous, shuffle/repeat, browse of the whole library and radio
     - Google Cast (Chromecast, Nest speakers): play/pause/volume, browse, TVs with turn on/off
     - Spotify (Spotify Connect): sources = Connect devices, shuffle/repeat, browse playlists
     - Apple TV / AirPlay: power, transport, volume, artwork
   Inspired by the Sonos card (maxi media player), Mediocre Media Player, Mini Media Player and Mushroom. */
import * as PartyPhone from "./hv-party-phone.js";
import { esc, hashStr, prng } from "./hv-core.js";
import { svg } from "./hv-icons.js";
import { deck, knob, mmss, position, speakerPic } from "./hv-deck.js";
import { dedupePlayers, mediaPic, paintPics, picInfo, tvLike } from "./hv-rooms.js";
import { tvCard } from "./hv-r5-lyd.js";
import { own } from "./hv-text.js";

// MediaPlayerEntityFeature
const F = {
  PAUSE: 1, SEEK: 2, VOLUME_SET: 4, VOLUME_MUTE: 8, PREVIOUS: 16, NEXT: 32, TURN_ON: 128, TURN_OFF: 256,
  PLAY_MEDIA: 512, SELECT_SOURCE: 2048, STOP: 4096, PLAY: 16384, SHUFFLE: 32768, SOUND_MODE: 65536,
  CLEAR: 8192, BROWSE: 131072, REPEAT: 262144, GROUPING: 524288, ENQUEUE: 2097152,
};
const LS_ZONE = "hverdagsro-music-zone";
const ACTIVE = new Set(["playing", "paused", "buffering"]);

let zone = null; // the chosen speaker (entity id)
let tab = "spiller"; // narrow screens: spiller | hojt | udforsk
let browse = []; // the browse path: [{ id, type, title }]

const has = (s, f) => ((s?.attributes?.supported_features || 0) & f) === f;
const isTv = (ctx, id) => ctx.hass.states[id]?.attributes?.device_class === "tv" || /\btv\b|fjernsyn|apple tv|chromecast|shield|google tv/i.test(ctx.name(id));

// ------------------------------------------------------------------ generated covers (when there is no artwork)
const COVER_PAL = [["#FF6B6B", "#FFD93D"], ["#6C5CE7", "#00CEC9"], ["#0F2027", "#2C9FB0"], ["#F8B195", "#6C5B7B"], ["#11998E", "#38EF7D"], ["#FC5C7D", "#6A82FB"], ["#F7971E", "#FFD200"], ["#1D2B64", "#F8CDDA"], ["#8E2DE2", "#4A00E0"], ["#00B4DB", "#0083B0"], ["#E96443", "#904E95"], ["#3A1C71", "#FFAF7B"]];
const coverCols = (seed) => COVER_PAL[hashStr(seed) % COVER_PAL.length];
let coverN = 0;
export function cover(seed, label = "") {
  const h = hashStr(seed), [a, b] = coverCols(seed), st = (h >> 5) % 5, id = "mucv" + coverN++, r = prng((h % 9973) + 1);
  let art = "";
  if (st === 0) for (let i = 6; i > 0; i--) art += `<circle cx="${30 + (h % 40)}" cy="${40 + (h % 30)}" r="${i * 11}" fill="none" stroke="rgba(255,255,255,${0.08 + i * 0.03})" stroke-width="5"/>`;
  else if (st === 1) for (let i = -4; i < 10; i++) art += `<rect x="${i * 14}" y="-20" width="7" height="160" fill="rgba(255,255,255,.14)" transform="rotate(30 50 50)"/>`;
  else if (st === 2) art += `<circle cx="64" cy="38" r="22" fill="rgba(255,255,255,.85)"/>` + [0, 1, 2].map((i) => `<path d="M0,${66 + i * 11} q25,-10 50,0 t50,0 v40 h-100z" fill="rgba(0,0,0,${0.12 + i * 0.08})"/>`).join("");
  else if (st === 3) for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) art += `<circle cx="${10 + x * 16}" cy="${10 + y * 16}" r="${2 + r() * 5}" fill="rgba(255,255,255,${0.15 + r() * 0.5})"/>`;
  else for (let i = 0; i < 4; i++) art += `<ellipse cx="${r() * 100}" cy="${r() * 100}" rx="${20 + r() * 30}" ry="${14 + r() * 24}" fill="rgba(255,255,255,${0.1 + r() * 0.22})" transform="rotate(${r() * 90} 50 50)"/>`;
  return `<svg class="cover" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="100" height="100" fill="url(#${id})"/>${art}${
    label ? `<text x="8" y="90" font-family="Bricolage Grotesque, sans-serif" font-weight="800" font-size="${label.length > 10 ? 10 : 13}" fill="#fff">${esc(label.slice(0, 16))}</text>` : ""
  }</svg>`;
}

function spkIcon(kind) {
  const m = {
    bar: `<rect x="3" y="9" width="18" height="6" rx="2"/><path d="M6 12h.01M9 12h.01M12 12h.01M15 12h.01M18 12h.01"/>`,
    one: `<rect x="7" y="3" width="10" height="18" rx="3"/><circle class="woof" cx="12" cy="14" r="3"/><circle cx="12" cy="7" r=".8"/>`,
    roam: `<path d="M9 3h6l2 18H7z"/><circle class="woof" cx="12" cy="14" r="2.4"/>`,
    nest: `<ellipse cx="12" cy="13" rx="8" ry="7"/><circle class="woof" cx="12" cy="13" r="3"/>`,
    airport: `<rect x="5" y="5" width="14" height="14" rx="3"/><circle class="woof" cx="12" cy="12" r="2"/>`,
    tv: `<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M9 20h6"/>`,
    cloud: `<path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.3 1.5A3.3 3.3 0 0 0 7 18z"/><path class="woof" d="M10 13.5v2M12 12.5v4M14 13.5v2"/>`,
  }[kind] || "";
  return `<svg viewBox="0 0 24 24" class="ic spk" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${m}</svg>`;
}

function kindOf(ctx, id) {
  const dev = ctx.hass.devices?.[ctx.hass.entities?.[id]?.device_id];
  const n = `${ctx.name(id)} ${dev?.model || ""}`.toLowerCase(), p = ctx.platform(id) || "";
  if (isTv(ctx, id)) return "tv";
  if (p === "spotify" || /spotify/.test(n)) return "cloud";
  if (/arc|beam|ray|bar|playbar|playbase/.test(n)) return "bar";
  if (/roam|move/.test(n)) return "roam";
  if (/nest|google|home mini|echo|alexa/.test(n) || p === "cast") return "nest";
  if (/airport|airplay|homepod/.test(n)) return "airport";
  return "one";
}

// ------------------------------------------------------------------ players and zones
function players(ctx) {
  const chosen = (ctx.data?.settings?.media || []).filter((id) => ctx.hass.states[id]);
  const all = ctx.entities("media_player");
  const list = chosen.length ? [...chosen] : all;
  // a TV that is on where none of the chosen players stand has its own place in the row
  if (chosen.length) {
    const areas = new Set(chosen.map((id) => ctx.area(id)).filter(Boolean));
    for (const id of all) {
      if (chosen.includes(id) || !tvLike(ctx, id)) continue;
      ctx.st(id);
      const s = ctx.hass.states[id]?.state, ar = ctx.area(id);
      if ((id === zone || !["off", "standby", "unavailable", "unknown"].includes(s)) && !(ar && areas.has(ar))) {
        list.push(id);
        if (ar) areas.add(ar);
      }
    }
  }
  list.forEach((id) => ctx.st(id)); // re-render when one changes
  return list;
}

function groupOf(ctx, id) {
  const gm = ctx.hass.states[id]?.attributes?.group_members;
  if (Array.isArray(gm) && gm.length > 1 && gm.includes(id)) return gm.filter((x) => ctx.hass.states[x]);
  return [id];
}
const leaderOf = (ctx, id) => groupOf(ctx, id)[0] || id;

function zones(ctx, list) {
  const seen = new Set(), out = [];
  for (const id of list) {
    if (seen.has(id)) continue;
    const g = groupOf(ctx, id).filter((x) => list.includes(x) || x === id);
    g.forEach((x) => seen.add(x));
    out.push({ id: g[0], members: g });
  }
  const rank = (z) => ({ playing: 3, buffering: 3, paused: 2 })[ctx.hass.states[z.id]?.state] || (ctx.unavailable(z.id) ? 0 : 1);
  return out.sort((a, b) => rank(b) - rank(a));
}

const zoneName = (ctx, members) => (members.length > 2 ? `${ctx.name(members[0])} + ${members.length - 1}` : members.map((m) => ctx.name(m)).join(" + "));

/* 0.74.3: Musik picks the speaker you most likely want when it is opened (after 5 minutes away), unless you chose
   one yourself in the last 20 minutes: one that plays already (where there is movement, if several do) › the one in a
   room with movement now or in the last 10 minutes › the one you use at this time of day (learned on this device) ›
   the last one chosen. The reason is kept for the zone bar's small mark. */
const LS_HABIT = "hverdagsro-music-habit";
const MOTION = /^(motion|occupancy|presence)$/;
let picked = 0, seen = 0, why = "";
const habitOf = () => {
  try {
    return JSON.parse(localStorage.getItem(LS_HABIT) || "{}") || {};
  } catch (e) {
    return {};
  }
};
function learn(id, at = new Date()) {
  if (!id) return;
  const H = habitOf(), h = at.getHours(), row = (H[id] ||= Array(24).fill(0));
  row[h] = Math.min(50, (row[h] || 0) + 1);
  // older habits fade a little, so a new routine wins in a week or two
  for (const k of Object.keys(H)) if (k !== id) H[k] = H[k].map((v, i) => (i === h ? Math.round(v * 0.9 * 10) / 10 : v));
  try {
    localStorage.setItem(LS_HABIT, JSON.stringify(H));
  } catch (e) {
    /* private mode */
  }
}
/* How recently there was movement in a speaker's area: 1 (now) … 0 (none in 10 minutes). */
function movement(ctx, id, now = Date.now()) {
  const area = ctx.area(id);
  if (!area) return 0;
  let best = 0;
  for (const [eid, st] of Object.entries(ctx.hass.states)) {
    if (!eid.startsWith("binary_sensor.") || !MOTION.test(st.attributes?.device_class || "") || ctx.area(eid) !== area) continue;
    if (st.state === "on") return 1;
    const ago = now - Date.parse(st.last_changed || 0);
    if (st.state === "off" && ago < 10 * 60e3) best = Math.max(best, 1 - ago / (10 * 60e3));
  }
  return best;
}
export function guessZone(ctx, list, now = new Date()) {
  const ok = list.filter((id) => !ctx.unavailable(id));
  if (!ok.length) return { id: list[0] || null, why: "" };
  const playing = ok.filter((id) => ctx.hass.states[id]?.state === "playing");
  if (playing.length) {
    const best = playing.map((id) => [id, movement(ctx, id, +now)]).sort((a, b) => b[1] - a[1])[0];
    return { id: best[0], why: best[1] > 0 && playing.length > 1 ? "motion" : "playing" };
  }
  const moving = ok.map((id) => [id, movement(ctx, id, +now)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
  if (moving.length) return { id: moving[0][0], why: "motion" };
  const H = habitOf(), h = now.getHours(), score = (id) => {
    const r = H[id] || [];
    return (r[h] || 0) + 0.5 * ((r[(h + 23) % 24] || 0) + (r[(h + 1) % 24] || 0));
  };
  const used = ok.map((id) => [id, score(id)]).filter((x) => x[1] >= 2).sort((a, b) => b[1] - a[1]);
  if (used.length) return { id: used[0][0], why: "habit" };
  return { id: null, why: "" };
}
function pickZone(ctx, list) {
  if (!zone) {
    try {
      zone = localStorage.getItem(LS_ZONE);
    } catch (e) {
      zone = null;
    }
  }
  const now = Date.now();
  if (now - seen > 5 * 60e3 && now - picked > 20 * 60e3) {
    const g = guessZone(ctx, list);
    if (g.id) (zone = g.id), (why = g.why);
    else why = "";
  }
  seen = now;
  if (!zone || !list.includes(zone)) (zone = list.find((id) => ctx.hass.states[id]?.state === "playing") || list[0] || null), (why = "");
  return zone;
}
const WHY = { playing: "Valgt fordi den spiller", motion: "Valgt fordi der er bevægelse i rummet", habit: "Valgt fordi I plejer at bruge den nu" };

// The generated cover's seed, like the prototype: the station for live radio, else the album.
function seedOf(ctx, s, id) {
  const a = s?.attributes || {};
  return (!Number(a.media_duration) ? a.media_channel || a.media_album_name : a.media_album_name || a.media_artist) || a.media_title || ctx.name(id);
}

function stateText(ctx, s) {
  if (!s || s.state === "unavailable" || s.state === "unknown") return ctx.t("Ikke forbundet");
  const a = s.attributes;
  if (s.state === "playing") return a.media_title || ctx.t("Spiller");
  if (s.state === "paused") return ctx.t("På pause · {title}", { title: a.media_title || "" }).replace(/ · $/, "");
  if (s.state === "buffering") return ctx.t("Henter …");
  if (s.state === "off") return ctx.t("Slukket");
  if (s.state === "standby") return ctx.t("Standby");
  return ctx.t("Ledig");
}


// ------------------------------------------------------------------ the queue, the sleep timer and moving the music
// Queues: Sonos (sonos.get_queue) lists the whole queue; Music Assistant (music_assistant.get_queue) gives the next item.
const queueKind = (ctx, id) => {
  const p = ctx.platform(id);
  return p === "sonos" || p === "music_assistant" ? p : null;
};
let mPanel = "koe"; // what is open under the player: koe | sov | flyt | grp
let mAll = false; // the whole queue is shown
const sleepUntil = {}; // entity → timestamp the sleep timer ends (set from here)
const sleepSet = {}; // entity → the minutes it was set to

async function respond(ctx, domain, service, entity) {
  const r = await ctx.hass.callWS({ type: "call_service", domain, service, target: { entity_id: entity }, return_response: true });
  return r?.response?.[entity];
}

/* Read again on the next draw; what is known is shown until then. */
const stale = (ctx, key) => {
  if (ctx.cache[key]) ctx.cache[key].at = 0;
};
const qSeen = {}; // player → what its queue looked like when it was last read
function queueOf(ctx, lead) {
  const kind = queueKind(ctx, lead);
  if (!kind) return null;
  const a = ctx.hass.states[lead]?.attributes || {};
  const key = `mu-q:${lead}`, sig = `${a.queue_size}|${a.media_title}`;
  if (qSeen[lead] !== sig) {
    qSeen[lead] = sig;
    stale(ctx, key);
    stale(ctx, `mu-fo:${lead}`);
  }
  const v = ctx.load(key, async () => {
    if (kind === "sonos") return ((await respond(ctx, "sonos", "get_queue", lead)) || []).map((x, pos) => ({ title: x.media_title || "", artist: x.media_artist || "", album: x.media_album_name || "", tid: trackId(x.media_content_id), dur: 0, pos }));
    const q = (await respond(ctx, "music_assistant", "get_queue", lead)) || {};
    const n = q.next_item;
    if (!n) return [];
    const mi = n.media_item || {};
    return [{ title: mi.name || n.name || "", artist: (mi.artists || []).map((x) => x.name).join(", "), dur: n.duration || mi.duration || 0, pos: null }];
  }, 30000);
  if (!v) return { kind, items: null };
  // Sonos counts the song that plays from 1: the ones after it start at that place.
  return { kind, items: kind === "sonos" ? v.slice(Number(a.queue_position) || 0) : v };
}

/* The Spotify id of a song in a speaker's media_content_id (Sonos wraps and quotes it). */
function trackId(v) {
  let t = String(v || "");
  try {
    t = decodeURIComponent(t);
  } catch (err) {
    /* not quoted */
  }
  return /spotify:track:([A-Za-z0-9]+)/.exec(t)?.[1] || "";
}
/* The pictures of a queue: the song that plays has one, and so has the rest of its album; the others are asked for
   once, one for each album. */
const COVERS = new Map(); // Spotify id → url | null
const albumOf = (x) => (x.album ? `${x.album}|${x.artist}` : "");
function wantCovers(ctx, rows, now) {
  const seen = new Set([now.album]), ids = [];
  for (const x of rows) {
    const al = albumOf(x);
    if (!x.tid || COVERS.has(x.tid) || (al && (seen.has(al) || seen.has(x.album)))) continue;
    if (al) seen.add(al);
    ids.push(x.tid);
  }
  if (!ids.length) return;
  const got = ctx.load(`mu-cv:${ids.join(",")}`, () => ctx.ws("music/covers", { ids }), 86400000);
  if (!got) return;
  for (const id of ids) COVERS.set(id, got.covers?.[id] || null);
}
function rowCover(x, rows, now) {
  let url = COVERS.get(x.tid);
  if (!url && now.url && x.album && x.album === now.album) url = now.url;
  if (!url && x.album) url = COVERS.get(rows.find((y) => albumOf(y) === albumOf(x) && COVERS.get(y.tid))?.tid);
  return url ? `<img class="cover" src="${esc(url)}" alt="" loading="lazy">` : cover(x.album || x.title);
}

function sleepLeft(id) {
  const t = sleepUntil[id];
  if (!t) return 0;
  const m = Math.ceil((t - Date.now()) / 60000);
  if (m <= 0) {
    delete sleepUntil[id];
    return 0;
  }
  return m;
}

// ------------------------------------------------------------------ the music library (media browsing)
// Udforsk: one tab per source at the top of the player's library (the prototype's Christian / Katrine / Radio),
// then the source's playlists, albums and stations. Folders open; anything playable plays in the chosen zone.
let mAcc = null; // the chosen source (its media_content_id)
let quick = []; // the idle hero's quick picks

function browseKey(lead, at) {
  return `mu-br:${lead}:${at ? at.type + "|" + at.id : ""}`;
}
function browseLoad(ctx, lead, at) {
  const key = browseKey(lead, at);
  return ctx.load(key, () => ctx.hass.callWS({ type: "media_player/browse_media", entity_id: lead, ...(at ? { media_content_id: at.id, media_content_type: at.type } : {}) }), 300000);
}
const thumbUrl = (ctx, t) => (t.startsWith("/") && ctx.hass.hassUrl ? ctx.hass.hassUrl(t) : t);

/* The sources that are not music (cameras, pictures, text-to-speech, door bells …) are hidden from Udforsk unless the
   grown-ups turn them on under Familieindstillinger › Musik; any source can be hidden there. */
const NOT_MUSIC = /^media-source:\/\/(camera|image|image_upload|ai_task|frigate|nest|tts|aegis_ajax|reolink|unifiprotect|google_photos|immich|ring|blink|onvif|ezviz|motioneye|synology_dsm|netatmo|middagsro|hverdagsro|ev_household_planner|ev_planner|go2rtc|doorbird|axis|amcrest|hikvision|foscam|tapo_control|eufy_security|arlo|wyze|xiaomi_miio|yale|abode|canary|logi_circle|uvc|zoneminder|agent_dvr|shinobi|scrypted|webrtc|local_file|generic|mjpeg|ffmpeg|homekit_controller|matter|telegram_bot|backup|recorder)\b/;
export const sourceKey = (c) => c.media_content_id || c.title || "";
export function sourceShown(ctx, c) {
  const own = ctx.data?.settings?.music_sources?.[sourceKey(c)];
  return own ?? !NOT_MUSIC.test(c.media_content_id || "");
}
function sources(ctx, lead) {
  const root = browseLoad(ctx, lead, null);
  if (!root) return null;
  // Favourites are the idle hero's quick picks; the tabs are the sources (accounts, radio, library).
  const all = (root.children || []).filter((c) => c.can_expand && sourceShown(ctx, c));
  const plain = all.filter((c) => !/favorit|favorite/i.test(`${c.title} ${c.media_content_type} ${c.media_content_id}`));
  const kids = plain.length ? plain : all;
  return kids.length ? kids : [{ title: root.title || ctx.t("Bibliotek"), media_content_id: root.media_content_id, media_content_type: root.media_content_type, root: true }];
}

function quickPicks(ctx, lead) {
  const S = ctx.hass.states[lead];
  if (!has(S, F.BROWSE) || !has(S, F.PLAY_MEDIA)) return [];
  const root = browseLoad(ctx, lead, null);
  if (!root) return [];
  const kids = root.children || [];
  const fav = kids.find((c) => c.can_expand && /favorit|favorite/i.test(`${c.title} ${c.media_content_type} ${c.media_content_id}`));
  let list = kids;
  if (fav) {
    const res = browseLoad(ctx, lead, { id: fav.media_content_id, type: fav.media_content_type });
    if (res) list = res.children || [];
  }
  return list.filter((c) => c.can_play).slice(0, 4);
}

// ------------------------------------------------------------------ the player (Musik, and a room's Nu spiller)
const isActive = (S) => ACTIVE.has(S?.state) || (!!S?.attributes?.media_title && S?.state !== "off" && S?.state !== "idle");
const spkImg = (ctx, id) => speakerPic(ctx, id) || spkIcon(kindOf(ctx, id));
export const speakerImg = spkImg;
/* Everyone who plays with this one, the leader first. */
export const speakerGroup = (ctx, id) => groupOf(ctx, id);

/* The record player with its title, volume, controls and tools – the same wherever music is shown. */
export const playerCard = own("music", (ctx, lead, { group = [lead], vols = group } = {}) => {
  const S = ctx.st(lead), a = S?.attributes || {};
  const active = isActive(S), playing = S?.state === "playing" || S?.state === "buffering", live = !Number(a.media_duration);
  const seed = seedOf(ctx, S, lead), url = active ? mediaPic(ctx, lead) : "";
  const cols = (url && picInfo(ctx, url)?.cols) || (active ? coverCols(seed) : ["#6E4AFF", "#2CC4B8"]);
  const pic = () => (!active ? "" : url ? `<img class="cover" src="${esc(url)}" alt="">` : cover(seed, live ? a.media_channel || a.media_album_name || "" : ""));
  const dur = Number(a.media_duration) || 0, pos = position(S);
  const from = live ? ctx.t("{name} direkte", { name: a.media_channel || a.media_album_name || a.media_artist || a.source || ctx.t("Radio") }) : "";
  const sub = !active ? stateText(ctx, S) : live ? a.media_artist || from : [a.media_artist, a.media_album_name].filter(Boolean).join(" · ") || a.media_series_title || a.media_channel || "";
  const L = `data-lead="${esc(lead)}"`;
  const ctl = [];
  if (has(S, F.SHUFFLE)) ctl.push(`<button class="dk-b${a.shuffle ? " sel" : ""}" data-act="mu-shuffle" ${L} aria-pressed="${!!a.shuffle}" aria-label="${esc(ctx.t("Bland"))}">${svg("shuffle")}</button>`);
  if (has(S, F.PREVIOUS)) ctl.push(`<button class="dk-b big" data-act="mu-prev" ${L} aria-label="${esc(ctx.t("Forrige"))}">${svg("prev")}</button>`);
  if (has(S, F.PAUSE) || has(S, F.PLAY)) ctl.push(`<button class="dk-pp" data-act="mu-play" ${L} aria-label="${esc(playing ? ctx.t("Pause") : ctx.t("Afspil"))}">${svg(playing ? "pause" : "play")}</button>`);
  else if (has(S, F.STOP) && playing) ctl.push(`<button class="dk-pp" data-act="mu-stop" ${L} aria-label="${esc(ctx.t("Stop"))}">${svg("x")}</button>`);
  if (has(S, F.NEXT)) ctl.push(`<button class="dk-b big" data-act="mu-next" ${L} aria-label="${esc(ctx.t("Næste"))}">${svg("next")}</button>`);
  if (has(S, F.REPEAT)) ctl.push(`<button class="dk-b${a.repeat && a.repeat !== "off" ? " sel" : ""}" data-act="mu-repeat" ${L} aria-label="${esc(ctx.t("{_}Gentag", { _: "" }))}">${svg("repeat")}${a.repeat === "one" ? "<small>1</small>" : ""}</button>`);
  const bar = !active
    ? ""
    : dur
      ? `<div class="dk-bar"><div class="dk-line"><span class="dk-fill" style="width:${((pos / dur) * 100).toFixed(2)}%"></span>${has(S, F.SEEK) ? `<input class="dk-seek" type="range" min="0" max="${Math.round(dur)}" value="${Math.round(pos)}" data-in="dk-seek" data-id="${esc(lead)}" aria-label="${esc(ctx.t("Position"))}">` : ""}</div><div class="dk-time"><span class="dk-pos">${mmss(pos)}</span><span>${mmss(dur)}</span></div></div>`
      : `<div class="dk-bar dk-live"><i></i>${esc(ctx.t("Direkte radio"))}</div>`;
  const tools = active ? toolsOf(ctx, lead) : [];
  return `<section class="dk-card${playing ? " playing" : ""}" aria-label="${esc(ctx.t("Afspiller"))}" data-tvpic="${esc(url)}" style="--tvc1:${cols[0]}"><div class="dk-in"><div class="dk-stage">${deck(ctx, lead, active ? pic : null)}</div><div class="dk-side">
    <div class="dk-row">${knob(ctx, vols)}<div class="dk-txt"><b>${esc((active && a.media_title) || ctx.name(lead))}</b><span>${esc(sub)}</span>${bar}</div></div>
    ${ctl.length ? `<div class="dk-ctl${ctl.length < 4 ? " few" : ""}">${ctl.join("")}</div>` : ""}
    ${tools.length ? `<div class="dk-tools">${tools.join("")}</div>` : ""}
  </div></div></section>`;
});

const groupable = (ctx, lead) => players(ctx).filter((id) => has(ctx.hass.states[id], F.GROUPING) && ctx.platform(id) === ctx.platform(lead));
/* Which tools this player has: the queue, the sleep timer, move and group – in one row. */
function toolKeys(ctx, lead) {
  const S = ctx.hass.states[lead], out = [];
  const canGroup = has(S, F.GROUPING) && groupable(ctx, lead).some((id) => id !== lead);
  if (queueKind(ctx, lead)) out.push("koe");
  if (ctx.platform(lead) === "sonos") out.push("sov");
  if (canGroup || queueKind(ctx, lead) === "music_assistant") out.push("flyt");
  if (canGroup) out.push("grp");
  return out;
}
const panelFor = (ctx, lead) => {
  const keys = toolKeys(ctx, lead);
  return keys.includes(mPanel) ? mPanel : keys[0] || null;
};
function toolsOf(ctx, lead) {
  const on = panelFor(ctx, lead), S = ctx.hass.states[lead], a = S?.attributes || {};
  const left = sleepLeft(lead), n = queueOf(ctx, lead)?.items?.length;
  const what = { koe: ["queue", n ? `${ctx.t("Kø")} · ${n}` : ctx.t("Kø")], sov: ["timer", left ? ctx.t("{n} min", { n: left }) : ctx.t("Sove-timer")], flyt: ["transfer", ctx.t("Flyt")], grp: ["link", ctx.t("Gruppér")] };
  const out = toolKeys(ctx, lead).map((k) => `<button class="dk-tool" data-act="mu-panel" data-id="${k}" aria-pressed="${k === on}">${svg(what[k][0])}<span>${esc(what[k][1])}</span></button>`);
  if (!has(S, F.BROWSE) && has(S, F.SELECT_SOURCE) && (a.source_list || []).length) out.push(`<button class="dk-tool" data-act="mu-source" data-lead="${esc(lead)}" aria-pressed="false">${svg("music")}<span>${esc(a.source || ctx.t("Kilde"))}</span></button>`);
  return out;
}

/* What the chosen tool opens, under the player. In a room (short) the queue is its next three songs. */
export const toolPanel = own("music", (ctx, lead, { group = groupOf(ctx, lead), short = false } = {}) => {
  if (!isActive(ctx.hass.states[lead])) return "";
  const k = panelFor(ctx, lead);
  return k === "koe" ? queuePanel(ctx, lead, short) : k === "sov" ? sleepPanel(ctx, lead) : k ? speakerPanel(ctx, lead, group, k) : "";
});

function queuePanel(ctx, lead, short) {
  const Q = queueOf(ctx, lead), S = ctx.hass.states[lead], a = S?.attributes || {};
  if (!Q) return "";
  const L = `data-lead="${esc(lead)}"`, live = !Number(a.media_duration);
  const right = short
    ? `<button class="mu-lk" data-act="mu-open" ${L}>${esc(ctx.t("Hele køen"))}</button>`
    : Q.items?.length && has(S, F.CLEAR)
      ? `<button class="mu-lk" data-act="mu-clear" ${L}>${esc(ctx.t("Ryd"))}</button>`
      : "";
  const head = `<div class="mu-qh"><h2>${esc(ctx.t("Næste i køen"))}</h2>${right}</div>`;
  if (Q.items === null) return `<section class="mu-qp">${head}<p class="t-sub">${esc(ctx.t("Henter køen …"))}</p></section>`;
  const now = { album: a.media_album_name || "", url: mediaPic(ctx, lead), tid: trackId(a.media_content_id) };
  const sonos = Q.kind === "sonos";
  const canGo = sonos && !live && !!now.tid && !!spAccounts(ctx)?.length;
  const added = new Set(canGo ? ctx.load(`mu-fo:${lead}`, () => ctx.ws("music/follow", { entity_id: lead }), 20000)?.ids || [] : []);
  const mine = Q.items.filter((x) => !added.has(x.tid)), more = Q.items.filter((x) => added.has(x.tid));
  const cut = short ? 3 : mAll ? 200 : 6;
  const first = (short ? Q.items : mine).slice(0, cut), next = short ? [] : more.slice(0, mAll ? 200 : 3);
  wantCovers(ctx, [...first, ...next], now);
  const row = (x) => `<div class="mu-qr"><button class="mu-qm" ${sonos ? `data-act="mu-qplay" data-id="${x.pos}"` : `data-act="mu-next"`} ${L} aria-label="${esc(ctx.t("Spil {title} nu", { title: x.title }))}">${rowCover(x, Q.items, now)}<span><b>${esc(x.title)}</b><small>${esc(x.artist)}</small></span>${x.dur ? `<i class="num">${mmss(x.dur)}</i>` : ""}</button>${sonos && !short ? `<button class="mu-qx" data-act="mu-qdel" data-id="${x.pos}" ${L} aria-label="${esc(ctx.t("Fjern fra køen"))}">${svg("x")}</button>` : ""}</div>`;
  const cur = short
    ? ""
    : `<div class="mu-qr now"><div class="mu-qm">${now.url ? `<img class="cover" src="${esc(now.url)}" alt="">` : cover(seedOf(ctx, S, lead))}<span><b>${esc(a.media_title || ctx.name(lead))}</b><small>${esc(a.media_artist || "")}</small></span>${a.media_duration ? `<i class="num">${mmss(a.media_duration)}</i>` : ""}</div></div>`;
  const none = !Q.items.length && !canGo ? `<p class="t-sub">${esc(live ? ctx.t("Radio har ikke en kø.") : ctx.t("Køen er tom."))}</p>` : "";
  const hidden = mine.length - (short ? mine.length : first.length) + (short ? 0 : more.length - next.length);
  const all = hidden > 0 ? `<button class="mu-lk mu-qall" data-act="mu-qall">${esc(ctx.t("Vis alle {n}", { n: Q.items.length }))}</button>` : "";
  const on = more.length > 0;
  const go = canGo && !short
    ? `<div class="mu-go"><div class="mu-goh">${INF}<b>${esc(ctx.t("Fortsætter af sig selv"))}</b><button class="toggle" data-act="mu-auto" ${L} data-id="${esc((Q.items[Q.items.length - 1] || now).tid || now.tid)}" aria-pressed="${on}" aria-label="${esc(ctx.t("Fortsætter af sig selv"))}"></button></div>${next.map(row).join("")}</div>`
    : "";
  return `<section class="mu-qp">${head}<div class="mu-qrs">${cur}${first.map(row).join("")}</div>${none}${go}${all}</section>`;
}
const INF = `<svg class="ic mu-inf" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 8.5a3.5 3.5 0 1 0 0 7c4 0 6-7 10-7a3.5 3.5 0 1 1 0 7c-4 0-6-7-10-7z"/></svg>`;

function sleepPanel(ctx, lead) {
  const left = sleepLeft(lead), set = sleepSet[lead];
  return `<section class="card mu-sl"><h2>${esc(ctx.t("Sluk musikken om"))}</h2><div>${[15, 30, 45, 60].map((n) => `<button data-act="mu-sleep" data-lead="${esc(lead)}" data-id="${n}" aria-pressed="${!!left && set === n}"><b>${n}</b><small>${esc(ctx.t("min"))}</small></button>`).join("")}</div></section>`;
}

/* Move: choose where the music goes. Group: choose who plays along, with each one's volume. */
function speakerPanel(ctx, lead, group, k) {
  const ma = queueKind(ctx, lead) === "music_assistant";
  const flyt = k === "flyt";
  const ids = flyt ? players(ctx).filter((id) => (ma ? ctx.platform(id) === "music_assistant" : groupable(ctx, lead).includes(id)) && !ctx.unavailable(id)) : groupable(ctx, lead).filter((id) => !ctx.unavailable(id));
  const rows = ids.map((id) => {
    const on = flyt ? id === lead : group.includes(id), v = Math.round((ctx.st(id)?.attributes?.volume_level ?? 0) * 100);
    return `<div class="mu-pr${on ? " on" : ""}"><button data-act="${flyt ? "mu-moveto" : "mu-with"}" data-lead="${esc(lead)}" data-id="${esc(id)}" aria-pressed="${on}"><span class="mu-pw dk-well">${spkImg(ctx, id)}</span><b>${esc(ctx.name(id))}</b>${on ? svg("check") : ""}</button>${
      !flyt && on && group.length > 1 && has(ctx.hass.states[id], F.VOLUME_SET) ? `<div class="mu-sv"><span class="mu-rw" style="--p:${v}%"><input class="mu-r" type="range" min="0" max="100" value="${v}" data-in="mu-vol" data-id="${esc(id)}" aria-label="${esc(ctx.t("Lydstyrke {name}", { name: ctx.name(id) }))}"></span><b class="num">${v}</b></div>` : ""
    }</div>`;
  }).join("");
  return `<section class="card mu-ps"><h2>${esc(flyt ? ctx.t("Flyt musikken til") : ctx.t("Spil sammen med"))}</h2>${rows}</section>`;
}

/* Nothing plays: the same record player, still, and what could be put on. */
function idleCard(ctx, { zs, cur, lead, group }) {
  const S = ctx.hass.states[lead], off = S?.state === "off" || S?.state === "standby", name = ctx.name(lead);
  const others = zs.filter((z) => !z.members.includes(cur) && ACTIVE.has(ctx.hass.states[z.id]?.state) && has(ctx.hass.states[z.id], F.GROUPING) && has(S, F.GROUPING));
  quick = quickPicks(ctx, lead);
  return `<section class="dk-card" aria-label="${esc(ctx.t("Afspiller"))}" style="--tvc1:#6E4AFF"><div class="dk-in idle"><div class="dk-stage">${deck(ctx, lead, null)}</div><div class="dk-side">
    <div class="dk-row">${off ? "" : knob(ctx, group)}<div class="dk-txt"><b>${esc(ctx.unavailable(lead) ? ctx.t("{name} svarer ikke", { name }) : off ? ctx.t("{name} er slukket", { name }) : ctx.t("{name} er ledig", { name }))}</b></div></div>
    ${off && has(S, F.TURN_ON) ? `<div class="mu-tools"><button class="mu-tool on" data-act="mu-poweron" data-id="${esc(lead)}">${svg("power")}${esc(ctx.t("Tænd"))}</button></div>` : ""}
    ${quick.length ? `<div class="mu-quick">${quick.map((c, i) => `<button class="mu-q" data-act="mu-quick" data-id="${i}">${c.thumbnail ? `<img class="cover" src="${esc(thumbUrl(ctx, c.thumbnail))}" alt="" loading="lazy">` : cover(c.title || String(i), (c.title || "").length < 12 ? c.title : "")}<span>${esc(c.title || "")}</span></button>`).join("")}</div>` : ""}
    ${others.length ? `<div class="mu-join">${others.map((z) => `<button class="mu-tool" data-act="mu-joinzone" data-id="${esc(z.id)}">${svg("link")}${esc(ctx.t("Spil med {name}", { name: zoneName(ctx, z.members) }))}</button>`).join("")}</div>` : ""}
  </div></div></section>`;
}

// ------------------------------------------------------------------ the page
function render(ctx) {
  const list = players(ctx);
  if (!list.length)
    return `<section class="card hv-empty">${svg("music", "ic big")}<h2>${esc(ctx.t("Ingen højttalere endnu"))}</h2><p class="t-sub">${esc(
      ctx.t("Når I har medieafspillere i Home Assistant, kan I styre dem her. Vælg hvilke under Familieindstillinger.")
    )}</p>${ctx.isParent ? `<button class="btn" data-go="indstillinger:musik">${svg("gear")}${esc(ctx.t("Vælg afspillere"))}</button>` : ""}</section>`;
  const cur = pickZone(ctx, list);
  const group = groupOf(ctx, cur);
  const lead = group[0];
  const S = ctx.hass.states[lead];
  const a = S?.attributes || {};
  const active = isActive(S);
  const zs = zones(ctx, list);
  const live = !Number(a.media_duration);

  const tv = tvCard(ctx, group);
  const zoneBar = `<div class="mu-zones" role="tablist" aria-label="${esc(ctx.t("Vælg afspiller"))}">${zs
    .map((z) => {
      const zs_ = ctx.hass.states[z.id], on = z.members.includes(cur), pl = zs_?.state === "playing", act = ACTIVE.has(zs_?.state);
      return `<button class="mu-z${act ? "" : " idle"}${on ? " on" : ""}${pl ? " playing" : ""}" role="tab" aria-selected="${on}" data-act="mu-zone" data-id="${esc(z.id)}"><span class="mu-zi dk-well">${spkImg(ctx, z.id)}</span><span><b>${esc(zoneName(ctx, z.members))}${on && why ? `<i class="mu-why" role="img" aria-label="${esc(ctx.t(WHY[why]))}" title="${esc(ctx.t(WHY[why]))}">${svg("sparkle")}</i>` : ""}</b><small>${esc((on && tv.tv && tv.what) || stateText(ctx, zs_))}</small></span>${
        pl ? `<span class="mu-eq on sm"><i></i><i></i><i></i></span>` : act ? `<span class="mu-zp">${svg("pause")}</span>` : ""
      }</button>`;
    })
    .join("")}</div>`;

  // Party on the player's card; in party mode the DJ desk stands where the record player is (hv-party-phone.js)
  const hero = tv.tv ? tv.html : PartyPhone.musicCard(ctx, lead, active ? playerCard(ctx, lead, { group }) : idleCard(ctx, { zs, cur, lead, group })) + tv.html;
  const under = active && !tv.tv ? toolPanel(ctx, lead, { group }) : "";

  // Speakers: presets ("Hele huset" and every area with more than one speaker), then each speaker
  const able = list.filter((id) => has(ctx.hass.states[id], F.GROUPING));
  const presets = [];
  if (has(S, F.GROUPING) && able.length > 1) {
    const same = (ids) => ids.every((id) => group.includes(id)) && group.length === ids.length;
    presets.push(`<button class="fchip" data-act="mu-all" aria-pressed="${same(able)}">${esc(ctx.t("Hele huset"))}</button>`);
    const byArea = {};
    for (const id of able) {
      const ar = ctx.area(id);
      if (ar) (byArea[ar] ||= []).push(id);
    }
    for (const [ar, ids] of Object.entries(byArea)) {
      if (ids.length < 2 || ids.length === able.length) continue;
      presets.push(`<button class="fchip" data-act="mu-area" data-id="${esc(ar)}" aria-pressed="${same(ids)}">${esc(ctx.hass.areas?.[ar]?.name || ar)}</button>`);
    }
  }
  const canJoin = has(S, F.GROUPING) ? groupable(ctx, lead) : [];
  const spks = list
    .map((id) => {
      const s = ctx.hass.states[id], inSel = group.includes(id), pl = s?.state === "playing";
      const v = Math.round((s?.attributes?.volume_level ?? 0) * 100);
      const g = groupOf(ctx, id);
      const title = s?.attributes?.media_title || "", bad = ctx.unavailable(id), off = s?.state === "off" || s?.state === "standby";
      const small = pl ? title || ctx.t("Spiller") : stateText(ctx, s);
      const btn = bad
        ? ""
        : off && has(s, F.TURN_ON)
          ? `<button class="mu-sp" data-act="mu-poweron" data-id="${esc(id)}" aria-label="${esc(ctx.t("Tænd {name}", { name: ctx.name(id) }))}">${svg("power")}</button>`
          : has(s, F.PAUSE) || has(s, F.PLAY)
            ? `<button class="mu-sp" data-act="mu-spk" data-id="${esc(id)}" aria-label="${esc(ctx.t(pl ? "Pause i {name}" : "Afspil i {name}", { name: ctx.name(id) }))}">${svg(pl ? "pause" : "play")}</button>`
            : "";
      // 0.56: play along with the open zone, or leave it
      const lk = id !== lead && !bad && !off && canJoin.includes(id)
        ? `<button class="mu-sp mu-lk" data-act="mu-link" data-id="${esc(id)}" aria-pressed="${inSel}" aria-label="${esc(ctx.t(inSel ? "{name} holder op med at spille med {zone}" : "{name} spiller med {zone}", { name: ctx.name(id), zone: zoneName(ctx, group) }))}">${svg("link")}</button>`
        : "";
      // a speaker that stands in no room has no Lydrummet: its sound settings are here
      const gear = !ctx.area(id) && settingsOf(ctx, id).length ? `<button class="iconbtn mu-gear" data-act="mu-gear" data-id="${esc(id)}" aria-label="${esc(ctx.t("Klang for {name}", { name: ctx.name(id) }))}">${svg("sliders")}</button>` : "";
      return `<article class="mu-sk${pl ? " playing" : ""}${inSel ? " sel" : ""}${bad ? " mu-off" : ""}"><button class="mu-well dk-well" data-act="mu-zone" data-id="${esc(id)}" aria-label="${esc(ctx.t("Vælg {name}", { name: ctx.name(id) }))}">${spkImg(ctx, id)}${pl ? `<span class="mu-eq on sm"><i></i><i></i><i></i></span>` : ""}</button>
        <div class="mu-sx"><div class="mu-sh"><button class="mu-sn" data-act="mu-zone" data-id="${esc(id)}"><b>${esc(ctx.name(id))}</b><small>${esc(small)}${g.length > 1 ? ` · ${esc(ctx.t("{n} sammen", { n: g.length }))}` : ""}</small></button>${gear}${lk}${btn}</div>
        ${
          has(s, F.VOLUME_SET) && !bad && s.attributes.volume_level != null
            ? `<div class="mu-sv"><span class="mu-rw" style="--p:${v}%"><input class="mu-r" type="range" min="0" max="100" value="${v}" data-in="mu-vol" data-id="${esc(id)}" aria-label="${esc(ctx.t("Lydstyrke {name}", { name: ctx.name(id) }))}"></span><b class="num">${v}</b></div>`
            : ""
        }</div></article>`;
    })
    .join("");

  return `<div class="mu" data-tab="${tab}">${zoneBar}<div class="seg mu-tabs">${[["spiller", "Afspiller"], ["hojt", "Højttalere"], ["udforsk", "Udforsk"]]
    .map(([k, l]) => `<button data-act="mu-tab" data-id="${k}" aria-pressed="${tab === k}">${esc(ctx.t(l))}</button>`)
    .join("")}</div>
  <div class="mu-layout${under ? "" : " solo"}"><div class="mu-pa" data-pane="spiller">${hero}</div>${under ? `<div class="mu-pq" data-pane="spiller">${under}</div>` : ""}
  <section class="mu-pc bare" id="mu-spk" data-pane="hojt"><div class="card-head"><h2>${esc(ctx.t("Højttalere"))}</h2>${
    ctx.isParent ? `<span class="meta"><button class="lnk" data-go="indstillinger:musik">${esc(ctx.t("Vælg hvilke"))}</button></span>` : ""
  }</div>
    ${presets.length ? `<div class="mu-pre">${presets.join("")}</div>` : ""}
    <div class="mu-spks tiles">${spks}</div></section>
  <section class="card mu-pb" data-pane="udforsk">${browsePane(ctx, lead, group)}</section>
  </div></div>`;
}

// ------------------------------------------------------------------ Udforsk
function browsePane(ctx, lead, group) {
  const S = ctx.hass.states[lead];
  const head = `<div class="card-head"><h2>${esc(ctx.t("Udforsk"))}</h2><span class="meta">${esc(ctx.t("Spiller i {name}", { name: zoneName(ctx, group) }))}</span></div>`;
  if (!has(S, F.BROWSE) || !has(S, F.PLAY_MEDIA))
    return `${head}<p class="t-sub">${esc(ctx.t("{name} kan ikke gennemse musik i Home Assistant. Vælg en anden højttaler, eller start musikken i jeres app.", { name: ctx.name(lead) }))}</p>`;
  const srcs = sources(ctx, lead);
  const rootErr = ctx.cache[browseKey(lead, null)]?.error;
  if (!srcs) {
    if (rootErr) return `${head}<p class="t-sub">${esc(ctx.t("Kunne ikke hente biblioteket: {error}", { error: rootErr }))}</p>`;
    return `${head}<div class="mu-grid">${Array.from({ length: 6 }, () => `<div class="mu-item mu-skel"><span class="cover"></span><b></b></div>`).join("")}</div>`;
  }
  if (!srcs.some((s) => s.media_content_id === mAcc)) {
    mAcc = srcs[0].media_content_id;
    browse = [];
  }
  const src = srcs.find((s) => s.media_content_id === mAcc);
  const members = ctx.members();
  const who = (title) => members.find((m) => new RegExp(`(^|[^\\p{L}])${m.name}s?([^\\p{L}]|$)`, "iu").test(title || ""));
  const spAccs = spAccounts(ctx);
  const canAdd = ctx.isParent && (ctx.hass.config?.components || []).includes("spotify");
  const seg = srcs.length > 1 || canAdd
    ? `<div class="seg mu-acc" role="tablist">${srcs
        .map((s, i) => {
          const m = who(s.title);
          const sp = spAccountOf(s);
          return `<button role="tab" data-act="mu-acc" data-id="${i}" aria-pressed="${s === src}">${m ? ctx.avatar(m.id, "sm") : sp ? `<span class="sp-dot" aria-hidden="true"></span>` : ""}${esc(m ? m.name : s.title)}</button>`;
        })
        .join("")}${canAdd ? `<button class="mu-acc-add" data-act="sp-add" aria-label="${esc(ctx.t("Tilføj en Spotify-konto"))}" title="${esc(ctx.t("Tilføj en Spotify-konto"))}">${svg("plus")}</button>` : ""}</div>`
    : "";
  // A Spotify account: Hverdagsro's own browser of the whole account and all of Spotify.
  const spAcc = spAccountOf(src);
  if (spAcc && spAccs?.some((a) => a.id === spAcc)) {
    const m = who(src.title);
    return `${spPane(ctx, spAcc, m ? m.name : src.title, head, seg)}<p class="t-sub" style="margin-top:12px">${esc(ctx.t("Fra Spotify · spiller i {name}.", { name: zoneName(ctx, group) }))}</p>`;
  }
  const at = browse.length ? browse[browse.length - 1] : src.root ? null : { id: src.media_content_id, type: src.media_content_type, title: src.title };
  const res = browseLoad(ctx, lead, at);
  const err = ctx.cache[browseKey(lead, at)]?.error;
  const crumbs = browse.length
    ? `<div class="mu-crumbs"><button class="iconbtn" data-act="mu-up" aria-label="${esc(ctx.t("Tilbage"))}">${svg("back")}</button>${[src.title, ...browse.map((b) => b.title)]
        .map((t, i) => `<button class="mu-crumb" data-act="mu-crumb" data-id="${i}">${esc(t)}</button>`)
        .join(`<span aria-hidden="true">›</span>`)}</div>`
    : "";
  const label = (browse.length ? browse[browse.length - 1].title : src.title) || "";
  const search = `<label class="mu-search">${svg("search")}<input id="mu-q" data-in="mu-query" placeholder="${esc(ctx.t("Søg i {name}", { name: label.toLowerCase() }))}" autocomplete="off"></label>`;
  let body;
  if (!res && !err) body = `<div class="mu-grid">${Array.from({ length: 6 }, () => `<div class="mu-item mu-skel"><span class="cover"></span><b></b></div>`).join("")}</div>`;
  else if (err && !res) body = `<p class="t-sub">${esc(ctx.t("Kunne ikke hente biblioteket: {error}", { error: err }))}</p>`;
  else {
    const kids = (res.children || []).slice(0, 200);
    // a TV's apps come without pictures: their icons from the App Store, by bundle id (0.56)
    const apps = kids.filter((c) => !c.thumbnail && c.media_class === "app" && /^[A-Za-z0-9-]+(\.[A-Za-z0-9_-]+)+$/.test(c.media_content_id || "")).map((c) => c.media_content_id).slice(0, 100);
    const icons = (apps.length && ctx.load(`mu-ai:${apps.join(",")}`, () => ctx.ws("music/app_icons", { ids: apps }), 86400000)?.icons) || {};
    body = kids.length
      ? `<div class="mu-grid" id="mu-br" data-none="${esc(ctx.t("Intet fundet."))}">${kids
          .map((c, i) => {
            const icon = icons[c.media_content_id];
            const thumb = icon ? `<img class="cover app" src="${esc(icon)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : c.thumbnail ? `<img class="cover" src="${esc(thumbUrl(ctx, c.thumbnail))}" alt="" loading="lazy">` : cover(String(mAcc) + (c.title || i), (c.title || "").length < 14 && !c.can_expand ? c.title : "");
            return `<button class="mu-item" data-act="mu-item" data-id="${i}" data-title="${esc((c.title || "").toLowerCase())}" style="animation-delay:${Math.min(i, 20) * 25}ms">${thumb}<b>${esc(c.title || "")}</b><small>${esc(mediaClass(ctx, c))}</small>${c.can_play ? `<span class="mu-pi">${svg("play")}</span>` : ""}</button>`;
          })
          .join("")}</div>`
      : `<p class="t-sub">${esc(ctx.t("Intet fundet."))}</p>`;
  }
  return `${head}${seg}${crumbs}${search}${body}<p class="t-sub" style="margin-top:12px">${esc(ctx.t("Fra {entity}.", { entity: lead }))}</p>`;
}

function mediaClass(ctx, c) {
  const k = c.media_class || c.children_media_class || "";
  return ctx.t({ playlist: "Playliste", album: "Album", artist: "Kunstner", track: "Nummer", music: "Musik", podcast: "Podcast", channel: "Direkte", directory: "Mappe", genre: "Genre", app: "App", episode: "Afsnit", movie: "Film", tv_show: "Serie", video: "Video" }[k] || "");
}

function browseItem(ctx, i) {
  const list = players(ctx);
  const l = leaderOf(ctx, pickZone(ctx, list));
  const srcs = sources(ctx, l) || [];
  const src = srcs.find((s) => s.media_content_id === mAcc);
  const at = browse.length ? browse[browse.length - 1] : !src || src.root ? null : { id: src.media_content_id, type: src.media_content_type };
  const res = ctx.cache[browseKey(l, at)]?.value;
  return { lead: l, item: res?.children?.[+i] };
}

// ------------------------------------------------------------------ Spotify, the whole of it
// A Spotify account among the sources (Home Assistant's Spotify integration, one entry per account) opens Hverdagsro's
// own Spotify browser: the library (playlists, liked songs, albums, artists, podcasts, recently played, most played),
// whole playlists and albums, artists and podcasts, and a search in all of Spotify and inside the account's own
// playlists. The backend asks Spotify's Web API with the integration's sign-in (hverdagsro/spotify/*).
let spPath = []; // where we are inside the account: [{ kind, id, title }]
let spQ = ""; // the text in the search field
let spQT = null;
let spMore = {}; // the extra pages asked for: base key → [offsets or cursors]
let spItems = []; // what is drawn, for the buttons (data-i)
let spWait = {}; // the searches that wait for the index of the playlists
let spFilter = "all"; // the search filter: all | track | artist | album | playlist | show
const SP_HOME = [
  ["playlists", "Playlister", "#1DB954", "#0B6E33"],
  ["liked", "Likede sange", "#5038F0", "#C4EFD9"],
  ["albums", "Albums", "#F7971E", "#FFD200"],
  ["artists", "Kunstnere", "#E96443", "#904E95"],
  ["shows", "Podcasts", "#11998E", "#38EF7D"],
  ["recent", "Senest spillet", "#3A1C71", "#FFAF7B"],
  ["top_tracks", "Mest spillet", "#FC5C7D", "#6A82FB"],
  ["top_artists", "Dine topkunstnere", "#0F2027", "#2C9FB0"],
];
const SP_KINDS = { playlists: "Playlister", liked: "Likede sange", albums: "Albums", artists: "Kunstnere", shows: "Podcasts", recent: "Senest spillet", top_tracks: "Mest spillet", top_artists: "Dine topkunstnere" };
const spAccountOf = (src) => (/^spotify:\/\//.test(src?.media_content_id || "") ? src.media_content_id.slice(10).split("/")[0] : null);
function spAccounts(ctx) {
  const v = ctx.load("mu-sp-acc", () => ctx.hass.callWS({ type: "hverdagsro/spotify/accounts" }), 600000);
  if (ctx.cache["mu-sp-acc"]?.error && !v) return [];
  return v?.accounts || null;
}
const spKey = (acc, kind, id) => `mu-sp:${acc}:${kind}:${id || ""}`;
/* ctx.load, and the page drawn as soon as the answer is there, also while the search field has the focus (the panel
   otherwise waits with drawing until the field is left). */
const spPending = new Set();
function spLoad(ctx, key, fn, ttl) {
  const v = ctx.load(key, fn, ttl);
  if (ctx._loading?.has(key) && !spPending.has(key)) {
    spPending.add(key);
    const t = setInterval(() => {
      if (ctx._loading.has(key)) return;
      clearInterval(t);
      spPending.delete(key);
      if (ctx.view === "musik") ctx.render(true);
    }, 100);
  }
  return v;
}
function spPage(ctx, acc, kind, id, offset) {
  const key = `${spKey(acc, kind, id)}:${offset ?? 0}`;
  const isCursor = typeof offset === "string";
  return {
    key,
    value: spLoad(ctx, key, () => ctx.hass.callWS({ type: "hverdagsro/spotify/browse", account: acc, kind, ...(isCursor ? { item: offset } : id ? { item: id } : {}), ...(!isCursor && offset ? { offset } : {}) }), 600000),
    error: ctx.cache[key]?.error,
  };
}
/* A list with its extra pages: the first page and every "Vis flere" after it. */
function spList(ctx, acc, kind, id) {
  const base = spKey(acc, kind, id);
  const first = spPage(ctx, acc, kind, id, 0);
  if (!first.value) return { loading: !first.error, error: first.error };
  const out = { ...first.value, items: [...(first.value.items || [])] };
  let next = kind === "artists" ? first.value.cursor : first.value.next;
  for (const off of spMore[base] || []) {
    const p = spPage(ctx, acc, kind, kind === "artists" ? null : id, off);
    if (!p.value) {
      out.loadingMore = true;
      next = null;
      break;
    }
    out.items.push(...(p.value.items || []));
    next = kind === "artists" ? p.value.cursor : p.value.next;
  }
  out.more = next ?? null;
  return out;
}
const spMs = (ms) => (ms ? mmss(ms / 1000) : "");
const spCover = (it, cls = "") => (it.image ? `<img class="cover${cls}" src="${esc(it.image)}" alt="" loading="lazy">` : cover(it.uri || it.name, !cls && (it.name || "").length < 14 ? it.name : "").replace('class="cover"', `class="cover${cls}"`));
function spCard(ctx, it, i) {
  const sub = it.kind === "playlist" ? it.sub : it.kind === "album" ? [it.sub, it.year].filter(Boolean).join(" · ") : it.kind === "artist" ? ctx.t("Kunstner") : it.kind === "show" ? it.sub || ctx.t("Podcast") : it.sub;
  return `<button class="mu-item sp-card ${it.kind}" data-act="sp-open" data-i="${i}" data-title="${esc(`${it.name} ${it.sub || ""}`.toLowerCase())}" style="animation-delay:${Math.min(i % 30, 20) * 20}ms">${spCover(it)}<b>${esc(it.name)}</b><small>${esc(sub || "")}</small></button>`;
}
function spRow(ctx, it, i, n) {
  const where = it.in?.length ? ctx.t("i {lists}", { lists: it.in.map((x) => x.name).join(", ") }) : it.album || "";
  return `<div class="sp-row" data-title="${esc(`${it.name} ${it.sub} ${it.album || ""}`.toLowerCase())}"><button class="sp-main" data-act="sp-play" data-i="${i}" aria-label="${esc(ctx.t("Spil {title}", { title: it.name }))}">${n != null ? `<span class="sp-n num">${n}</span>` : ""}${spCover(it, " sm")}<span class="sp-t"><b>${esc(it.name)}</b><small>${esc([it.sub, where].filter(Boolean).join(" · "))}</small></span><span class="sp-d num">${spMs(it.ms)}</span></button><button class="iconbtn sp-more" data-act="sp-menu" data-i="${i}" aria-label="${esc(ctx.t("Mere"))}">${svg("more")}</button></div>`;
}
const spAdd = (it) => spItems.push(it) - 1;
function spSection(ctx, title, items, rows = false, limit = 12) {
  if (!items?.length) return "";
  const body = rows ? `<div class="sp-rows">${items.slice(0, limit).map((it) => spRow(ctx, it, spAdd(it))).join("")}</div>` : `<div class="mu-grid sp-grid">${items.slice(0, limit).map((it) => spCard(ctx, it, spAdd(it))).join("")}</div>`;
  return `<section class="sp-sec"><h3>${esc(title)}</h3>${body}</section>`;
}
const spSkel = (n = 6) => `<div class="mu-grid">${Array.from({ length: n }, () => `<div class="mu-item mu-skel"><span class="cover"></span><b></b></div>`).join("")}</div>`;

function spPane(ctx, acc, accName, head, seg) {
  spItems = [];
  const here = spPath[spPath.length - 1] || null;
  const crumbs = spPath.length
    ? `<div class="mu-crumbs"><button class="iconbtn" data-act="sp-up" aria-label="${esc(ctx.t("Tilbage"))}">${svg("back")}</button>${[accName, ...spPath.map((b) => b.title)]
        .map((t, i) => `<button class="mu-crumb" data-act="sp-crumb" data-id="${i}">${esc(t)}</button>`)
        .join(`<span aria-hidden="true">›</span>`)}</div>`
    : "";
  const inList = !!here;
  const ph = inList ? ctx.t("Søg i {name}", { name: here.title }) : ctx.t("Søg i hele Spotify");
  const search = `<label class="mu-search sp-search">${svg("search")}<input id="sp-q" data-in="sp-query" value="${esc(spQ)}" placeholder="${esc(ph)}" autocomplete="off" enterkeyhint="search">${spQ ? `<button class="iconbtn sm" data-act="sp-clear" aria-label="${esc(ctx.t("Ryd"))}">${svg("x")}</button>` : ""}</label>`;
  let body = "";
  const q = spQ.trim();
  if (!inList && q.length >= 2) body = spSearch(ctx, acc, q);
  else if (!inList) {
    // The account's front page: the library as tiles, and its playlists.
    const pls = spList(ctx, acc, "playlists");
    body = `<div class="sp-tiles">${SP_HOME.map(([k, l, a, b]) => `<button class="sp-tile" data-act="sp-go" data-id="${k}" style="--a:${a};--b:${b}"><span>${esc(ctx.t(l))}</span></button>`).join("")}</div>${followCard(ctx, lead(ctx))}`;
    if (pls.items?.length) body += spSection(ctx, ctx.t("Dine playlister"), pls.items, false, 18) + (pls.items.length > 18 ? `<button class="btn soft sp-all" data-act="sp-go" data-id="playlists">${esc(ctx.t("Alle playlister"))}</button>` : "");
    else if (pls.loading) body += spSkel();
    else if (pls.error) body += `<p class="t-sub">${esc(ctx.t("Spotify svarer ikke: {error}", { error: pls.error }))}</p>`;
  } else {
    const L = spList(ctx, acc, here.kind, here.id);
    if (L.loading) body = spSkel();
    else if (L.error) body = `<p class="t-sub">${esc(ctx.t("Spotify svarer ikke: {error}", { error: L.error }))}</p>`;
    else {
      const items = L.items || [];
      // Searching inside a list: every page of it is fetched (up to 1000 items), and filtered here.
      if (q && L.more != null && items.length < 1000) spAskMore(ctx, acc, here, L.more);
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      const shown = words.length ? items.filter((it) => words.every((w) => `${it.name} ${it.sub} ${it.album || ""}`.toLowerCase().includes(w))) : items;
      let top = "";
      if (L.play) {
        const hi = { kind: here.kind, uri: L.play, name: L.title || here.title, image: L.image };
        const i = spAdd(hi);
        top = `<div class="sp-head">${L.image ? `<img class="cover" src="${esc(L.image)}" alt="">` : cover(L.play, "")}<div><span class="eyebrow">${esc(ctx.t({ playlist: "Playliste", album: "Album", artist: "Kunstner", show: "Podcast" }[here.kind] || ""))}</span><h3>${esc(L.title || here.title)}</h3>${L.sub ? `<small>${esc(L.sub)}</small>` : ""}${L.total ? `<small>${esc(ctx.t("{n} numre", { n: L.total }))}</small>` : ""}
          <div class="sp-acts"><button class="btn" data-act="sp-play" data-i="${i}">${svg("play")}${esc(ctx.t("Afspil"))}</button><button class="btn soft" data-act="sp-shuffle" data-i="${i}">${svg("shuffle")}${esc(ctx.t("Bland"))}</button></div></div></div>`;
      }
      const rows = ["playlist", "album", "liked", "recent", "top_tracks", "show"].includes(here.kind);
      const list = L.locked
        ? `<p class="t-sub sp-locked">${esc(ctx.t("Spotify viser kun indholdet af jeres egne playlister. Den kan stadig afspilles."))}</p>`
        : !shown.length
          ? `<p class="t-sub">${esc(q ? ctx.t("Intet fundet.") : ctx.t("Her er ikke noget endnu."))}</p>`
          : rows
            ? `<div class="sp-rows">${shown.map((it, n) => spRow(ctx, it, spAdd(it), here.kind === "album" || here.kind === "playlist" ? n + 1 : null)).join("")}</div>`
            : `<div class="mu-grid sp-grid">${shown.map((it) => spCard(ctx, it, spAdd(it))).join("")}</div>`;
      const more = L.loadingMore ? `<p class="t-sub">${esc(ctx.t("Henter …"))}</p>` : L.more != null && !q ? `<button class="btn soft sp-all" data-act="sp-more" data-id="${esc(String(L.more))}">${esc(ctx.t("Vis flere"))}</button>` : "";
      const whole = q ? `<button class="lnk sp-whole" data-act="sp-global">${esc(ctx.t("Søg efter “{q}” i hele Spotify", { q }))}</button>` : "";
      body = `${top}${list}${more}${whole}`;
    }
  }
  return `${head}${seg}${crumbs}${search}<div class="sp-body">${body}</div>${inList || q.length >= 2 ? followCard(ctx, lead(ctx)) : ""}`;
}
function spAskMore(ctx, acc, here, next) {
  const base = spKey(acc, here.kind, here.id);
  const list = (spMore[base] ||= []);
  if (!list.includes(next)) {
    list.push(next);
    setTimeout(() => ctx.render(true), 0);
  }
}
function spSearch(ctx, acc, q) {
  const key = `mu-spq:${acc}:${q.toLowerCase()}`;
  const R = spLoad(ctx, key, () => ctx.hass.callWS({ type: "hverdagsro/spotify/search", account: acc, query: q }), 300000);
  const err = ctx.cache[key]?.error;
  if (!R) return err ? `<p class="t-sub">${esc(ctx.t("Spotify svarer ikke: {error}", { error: err }))}</p>` : spSkel();
  if (R.indexing && !spWait[key]) {
    // The playlists are still being read: ask again in a moment.
    spWait[key] = setTimeout(() => {
      delete spWait[key];
      ctx.drop(key);
      if (spQ.trim().toLowerCase() === q.toLowerCase()) ctx.render(true);
    }, 4000);
  }
  const lib = R.library || {};
  const own = lib.playlists?.length || lib.tracks?.length;
  // The filter chips: only the kinds that have a hit, so empty kinds are not offered.
  const counts = { track: (R.tracks || []).length, artist: (R.artists || []).length, album: (R.albums || []).length, playlist: (R.playlists || []).length, show: (R.shows || []).length };
  const FILTERS = [["all", "Alt"], ["track", "Numre"], ["artist", "Kunstnere"], ["album", "Albums"], ["playlist", "Playlister"], ["show", "Podcasts"]];
  if (spFilter !== "all" && !counts[spFilter]) spFilter = "all";
  const chips = `<div class="sp-filters">${FILTERS.filter(([k]) => k === "all" || counts[k]).map(([k, l]) => `<button class="fchip" data-act="sp-filter" data-id="${k}" aria-pressed="${spFilter === k}">${esc(ctx.t(l))}</button>`).join("")}</div>`;
  const show = (k) => spFilter === "all" || spFilter === k;
  let h = "";
  if ((own || R.indexing) && spFilter !== "artist")
    h += `<section class="sp-sec sp-lib"><h3>${svg("heart")}${esc(ctx.t("I jeres bibliotek"))}${R.indexing ? `<small>${esc(ctx.t("læser stadig jeres playlister …"))}</small>` : ""}</h3>${
      show("playlist") && lib.playlists?.length ? `<div class="mu-grid sp-grid">${lib.playlists.slice(0, 6).map((it) => spCard(ctx, it, spAdd(it))).join("")}</div>` : ""
    }${show("track") && lib.tracks?.length ? `<div class="sp-rows">${lib.tracks.slice(0, 12).map((it) => spRow(ctx, it, spAdd(it))).join("")}</div>` : ""}</section>`;
  if (show("track")) h += spSection(ctx, ctx.t("Numre"), R.tracks, true, spFilter === "track" ? 50 : 20);
  if (show("artist")) h += spSection(ctx, ctx.t("Kunstnere"), R.artists, false, spFilter === "artist" ? 30 : 12);
  if (show("album")) h += spSection(ctx, ctx.t("Albums"), R.albums, false, spFilter === "album" ? 30 : 12);
  if (show("playlist")) h += spSection(ctx, ctx.t("Playlister"), R.playlists, false, spFilter === "playlist" ? 30 : 12);
  if (show("show")) h += spSection(ctx, ctx.t("Podcasts"), R.shows, false, spFilter === "show" ? 30 : 12);
  return `${chips}${h || `<p class="t-sub">${esc(ctx.t("Intet fundet."))}</p>`}`;
}

/* What follows a song that is picked: the rest of its list or album and then the artist's others, the artist's others
   alone, like music (Music Assistant's radio), or nothing. Chosen on this device. */
const LS_FOLLOW = "hverdagsro-music-follow";
const FOLLOWS = ["album", "artist", "radio", "stop"];
function followMode() {
  try {
    const v = localStorage.getItem(LS_FOLLOW);
    return FOLLOWS.includes(v) ? v : "album";
  } catch (err) {
    return "album";
  }
}
/* Music Assistant's own player for the same speaker (its radio plays songs like this one). */
function radioPlayer(ctx, l) {
  if (!(ctx.hass.config?.components || []).includes("music_assistant")) return null;
  if (ctx.platform(l) === "music_assistant") return l;
  const { canon } = dedupePlayers(ctx, Object.keys(ctx.hass.states).filter((id) => id.startsWith("media_player.")));
  return Object.keys(canon).find((id) => id !== l && ctx.platform(id) === "music_assistant" && canon[id] === (canon[l] || l) && !ctx.unavailable(id)) || null;
}
async function tell(ctx, type, data) {
  try {
    return await ctx.ws(type, data);
  } catch (err) {
    ctx.toast(ctx.t("Kunne ikke {what}: {error}", { what: "media_player.play_media", error: err?.message || err }));
    return null;
  }
}
/* The queue is read again now, and while the songs are being added. */
function refill(ctx, l) {
  for (const ms of [0, 2500, 8000, 20000])
    setTimeout(() => {
      stale(ctx, `mu-q:${l}`);
      stale(ctx, `mu-fo:${l}`);
      ctx.render();
    }, ms);
}
async function stopFollow(ctx, l) {
  if (await tell(ctx, "music/stop", { entity_id: l })) ctx.toast(ctx.t("Stopper efter nummeret"));
  refill(ctx, l);
}
let nowTimer = null;
const closeNow = (ctx) => {
  clearTimeout(nowTimer);
  ctx.qa(".mu-now").forEach((x) => x.remove());
};
/* What was put on, and that more follows – with a way out of it. */
function sayNow(ctx, l, it, text, only) {
  closeNow(ctx);
  ctx.qa(".toast").forEach((x) => x.remove());
  const el = document.createElement("div");
  el.className = "mu-now";
  el.setAttribute("role", "status");
  el.innerHTML = `${spCover(it, " sm")}<span><b>${esc(it.name)}</b><small>${esc(text)}</small></span>${only ? `<button data-act="mu-only" data-id="${esc(l)}">${esc(ctx.t("Kun dette"))}</button>` : ""}`;
  ctx.root.appendChild(el);
  nowTimer = setTimeout(() => el.remove(), only ? 9000 : 4000);
}

/* Plays a Spotify item in the zone: Spotify Connect takes the uri, Music Assistant its own kinds, and the rest (Sonos,
   Google Cast …) the Spotify integration's media ids, as Home Assistant's own media browser gives them. A song is
   played by Hverdagsro in Home Assistant, which also puts what follows in the speaker's queue. rest: the songs after
   it in the list it was picked from. */
async function spPlay(ctx, l, acc, it, enqueue, rest) {
  const p = ctx.platform(l);
  const mode = followMode();
  if (!enqueue && it.kind === "track" && ["sonos", "music_assistant", "spotify"].includes(p)) {
    const radio = mode === "radio" ? radioPlayer(ctx, l) : null;
    if (radio) {
      const ok = await ctx.call("music_assistant", "play_media", { entity_id: radio, media_id: it.uri, media_type: "track", radio_mode: true });
      if (ok) sayNow(ctx, l, it, ctx.t("Fortsætter med lignende"), false);
      return ok;
    }
    const list = mode === "stop" ? [] : (rest || []).slice(0, 50);
    const r = await tell(ctx, "music/play", { account: acc, entity_id: l, uri: it.uri, mode: mode === "radio" ? "album" : mode, ...(list.length ? { rest: list } : {}) });
    if (!r) return false;
    sayNow(ctx, l, it, r.follow ? (list.length ? ctx.t("Fortsætter med listen") : mode === "artist" ? ctx.t("Fortsætter med kunstneren") : ctx.t("Fortsætter med albummet")) : ctx.t("Spiller i {name}", { name: zoneName(ctx, groupOf(ctx, l)) }), r.follow > 0 && p === "sonos");
    refill(ctx, l);
    return true;
  }
  const data = { entity_id: l };
  if (p === "spotify") Object.assign(data, { media_content_id: it.uri, media_content_type: it.kind === "show" ? "show" : it.kind });
  else if (p === "music_assistant") Object.assign(data, { media_content_id: it.uri, media_content_type: { track: "track", album: "album", artist: "artist", playlist: "playlist", show: "podcast", episode: "podcast_episode" }[it.kind] || "music" });
  else Object.assign(data, { media_content_id: `spotify://${acc}/${it.uri}`, media_content_type: `spotify://${it.kind}` });
  if (enqueue) data.enqueue = enqueue;
  const ok = await mp(ctx, "play_media", data);
  if (ok) {
    ctx.toast(enqueue === "next" ? ctx.t("{title} spiller som det næste", { title: it.name }) : enqueue === "add" ? ctx.t("{title} er lagt i køen", { title: it.name }) : ctx.t("Spiller {title} i {name}", { title: it.name, name: zoneName(ctx, groupOf(ctx, l)) }));
    refill(ctx, l);
  }
  return ok;
}
/* The songs after this one in the list it is shown in (not in a search, where the next hit is another song). */
function restOf(i) {
  const here = spPath[spPath.length - 1];
  if (!here || spQ.trim() || !["album", "playlist", "liked", "recent", "top_tracks"].includes(here.kind)) return [];
  return spItems.slice(i + 1).filter((x) => x.kind === "track").map((x) => x.uri);
}
function followCard(ctx, l) {
  const on = followMode(), radio = radioPlayer(ctx, l);
  const opt = [["album", "Resten af albummet", "Og så mere fra kunstneren"], ["artist", "Mere fra kunstneren", "Kunstnerens mest spillede"], ...(radio ? [["radio", "Lignende musik", "Via Music Assistant"]] : []), ["stop", "Stop", "Kun det ene nummer"]];
  const cur = opt.some(([k]) => k === on) ? on : "album";
  return `<section class="mu-fol" role="radiogroup" aria-label="${esc(ctx.t("Når nummeret er slut"))}"><h3>${INF}${esc(ctx.t("Når nummeret er slut"))}</h3>${opt.map(([k, n, sub]) => `<button role="radio" aria-checked="${k === cur}" data-act="mu-follow" data-id="${k}"><i></i><span><b>${esc(ctx.t(n))}</b><small>${esc(ctx.t(sub))}</small></span></button>`).join("")}</section>`;
}
const spCur = (ctx) => {
  const l = lead(ctx);
  const src = (sources(ctx, l) || []).find((s) => s.media_content_id === mAcc);
  return { l, acc: spAccountOf(src) };
};

/* A new Spotify account: Home Assistant's own flow for the Spotify integration (one account each). */
function spAddSheet(ctx) {
  const s = ctx.sheet(`<h2>${esc(ctx.t("Tilføj en Spotify-konto"))}</h2>
    <p class="t-sub">${esc(ctx.t("Hver Spotify-konto sættes op som sin egen Spotify-integration i Home Assistant. Når den er sat op, kommer den her under Udforsk med sit eget bibliotek og sin egen søgning."))}</p>
    <ol class="sp-steps"><li>${esc(ctx.t("Log ud af Spotify i browseren først (eller brug et privat vindue), så I logger ind med den rigtige konto."))}</li><li>${esc(ctx.t("Bruger I jeres egen Spotify-app (Client ID), skal kontoen tilføjes under User Management i Spotifys udviklerside. Spotify kræver Premium."))}</li><li>${esc(ctx.t("Tryk på knappen, og log ind med den nye konto."))}</li></ol>
    <div class="sheet-actions"><button class="btn soft" data-close>${esc(ctx.t("Luk"))}</button><button class="btn" data-add>${svg("plus")}${esc(ctx.t("Tilføj Spotify-konto"))}</button></div>`);
  s.el.querySelector("[data-add]").addEventListener("click", () => {
    s.close();
    ctx.drop("mu-sp-acc");
    ctx.drop("mu-br:");
    history.pushState(null, "", "/config/integrations/dashboard/add?domain=spotify");
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  });
}

// ------------------------------------------------------------------ Klang: the speaker's own settings (bass, treble, loudness, night sound, speech …)
function settingsOf(ctx, id) {
  const ent = ctx.hass.entities?.[id];
  if (!ent?.device_id) return [];
  return Object.values(ctx.hass.entities)
    .filter((e) => e.device_id === ent.device_id && e.entity_id !== id && !e.hidden && /^(number|switch|select)\./.test(e.entity_id) && ctx.hass.states[e.entity_id])
    .map((e) => e.entity_id)
    .slice(0, 14);
}

function shortName(ctx, id, owner) {
  const n = ctx.name(id), base = ctx.name(owner);
  const s = n.toLowerCase().startsWith(base.toLowerCase()) ? n.slice(base.length).trim() : n;
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : n;
}
const signed = (v) => `${+v > 0 ? "+" : ""}${v}`;

function gearSheet(ctx, id) {
  const all = settingsOf(ctx, id);
  const nums = all.filter((e) => e.startsWith("number."));
  const sws = all.filter((e) => e.startsWith("switch."));
  const sels = all.filter((e) => e.startsWith("select."));
  const sliders = nums
    .map((e) => {
      const s = ctx.hass.states[e], a = s.attributes;
      return `<label class="mu-eqf"><span>${esc(shortName(ctx, e, id))}</span><input type="range" min="${a.min ?? 0}" max="${a.max ?? 100}" step="${a.step ?? 1}" value="${esc(s.state)}" data-in="mu-num" data-id="${esc(e)}"><b class="num">${esc(signed(s.state))}</b></label>`;
    })
    .join("");
  const toggles = sws
    .map((e) => {
      const nm = esc(shortName(ctx, e, id));
      return `<span>${nm}</span><button class="toggle" data-act="mu-sw" data-id="${esc(e)}" aria-pressed="${ctx.hass.states[e].state === "on"}" aria-label="${nm}"></button>`;
    })
    .join("");
  const selects = sels
    .map((e) => {
      const s = ctx.hass.states[e];
      return `<label class="mu-swr"><span>${esc(shortName(ctx, e, id))}</span><select data-in="mu-sel" data-id="${esc(e)}">${(s.attributes.options || []).map((o) => `<option${o === s.state ? " selected" : ""}>${esc(o)}</option>`).join("")}</select></label>`;
    })
    .join("");
  ctx.sheet(`<div class="eyebrow">${esc(id)}</div><h2>${esc(ctx.t("Klang · {name}", { name: ctx.name(id) }))}</h2>
    ${sliders ? `<div class="mu-eqs">${sliders}</div>` : ""}
    ${toggles ? `<div class="mods" style="grid-template-columns:minmax(0,1fr) 64px;margin-top:12px">${toggles}</div>` : ""}
    ${selects}
    <p class="t-sub" style="margin-top:10px">${esc(ctx.t("Indstillingerne sendes direkte til {name}.", { name: ctx.name(id) }))}</p>
    <div class="sheet-actions"><button class="btn soft" data-close>${esc(ctx.t("Luk"))}</button></div>`);
}

function pickSheet(ctx, title, options, current, onPick) {
  const s = ctx.sheet(`<h2>${esc(title)}</h2><div class="mu-pickl">${options
    .map((o, i) => `<button data-pick="${i}" aria-pressed="${o === current}">${svg(o === current ? "check" : "music")}<span><b>${esc(o)}</b></span></button>`)
    .join("")}</div><div class="sheet-actions"><button class="btn soft" data-close>${esc(ctx.t("Luk"))}</button></div>`);
  s.el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pick]");
    if (b) {
      s.close();
      onPick(options[+b.dataset.pick]);
    }
  });
}

// ------------------------------------------------------------------ actions
const cur = (ctx) => pickZone(ctx, players(ctx));
const lead = (ctx) => leaderOf(ctx, cur(ctx));
const at = (el, ctx) => el?.dataset?.lead || lead(ctx); // the player a button is for: its own, else the page's
const mp = (ctx, service, data) => ctx.call("media_player", service, data);
/* Play or pause a zone. A speaker that Music Assistant played to holds only MA's stream address, which is gone once
   MA's queue stopped: pressing play there does nothing (0.56). Then MA's own player for the speaker plays its queue
   again; anything else is sent to the speaker itself. */
export function playPause(ctx, l) {
  const S = ctx.hass.states[l], a = S?.attributes || {};
  if (S?.state !== "playing" && ctx.platform(l) !== "music_assistant" && /^https?:\/\//.test(a.media_content_id || "")) {
    const ma = radioPlayer(ctx, l), M = ma && ctx.hass.states[ma];
    if (M && M.state !== "playing" && (M.attributes.media_title || "") === (a.media_title || "")) return mp(ctx, "media_play", { entity_id: ma });
  }
  return mp(ctx, "media_play_pause", { entity_id: l });
}
const join = (ctx, leader, ids) => (ids.length ? mp(ctx, "join", { entity_id: leader, group_members: ids }) : Promise.resolve(true));
const setZone = (id) => {
  zone = id;
  why = "";
  picked = Date.now();
  learn(id);
  try {
    localStorage.setItem(LS_ZONE, zone);
  } catch (err) {
    /* private mode */
  }
};
const playItem = async (ctx, l, item) => {
  if (!item) return false;
  const ok = await mp(ctx, "play_media", { entity_id: l, media_content_id: item.media_content_id, media_content_type: item.media_content_type });
  if (ok) ctx.toast(ctx.t("Spiller {title} i {name}", { title: item.title, name: zoneName(ctx, groupOf(ctx, l)) }));
  return ok;
};

const acts = {
  "mu-zone": (el, e, ctx) => {
    setZone(el.dataset.id);
    browse = [];
    spPath = [];
    if (ctx.host.clientWidth < 900) tab = "spiller";
    ctx.render();
  },
  "mu-tab": (el, e, ctx) => {
    tab = el.dataset.id;
    ctx.render();
  },
  "mu-play": (el, e, ctx) => playPause(ctx, at(el, ctx)),
  "mu-stop": (el, e, ctx) => mp(ctx, "media_stop", { entity_id: at(el, ctx) }),
  "mu-next": (el, e, ctx) => {
    const l = at(el, ctx);
    if (!Number(ctx.hass.states[l]?.attributes?.media_duration) && !has(ctx.hass.states[l], F.NEXT)) return ctx.toast(ctx.t("Radioen har ikke et næste nummer"));
    return mp(ctx, "media_next_track", { entity_id: l });
  },
  "mu-prev": (el, e, ctx) => mp(ctx, "media_previous_track", { entity_id: at(el, ctx) }),
  "mu-shuffle": (el, e, ctx) => mp(ctx, "shuffle_set", { entity_id: at(el, ctx), shuffle: !ctx.hass.states[at(el, ctx)]?.attributes?.shuffle }),
  "mu-repeat": (el, e, ctx) => {
    const l = at(el, ctx), r = ctx.hass.states[l]?.attributes?.repeat || "off";
    return mp(ctx, "repeat_set", { entity_id: l, repeat: { off: "all", all: "one", one: "off" }[r] || "off" });
  },
  "mu-spk": async (el, e, ctx) => {
    const id = el.dataset.id, l = leaderOf(ctx, id), pl = ctx.hass.states[l]?.state === "playing";
    if (await playPause(ctx, l)) ctx.toast(`${zoneName(ctx, groupOf(ctx, l))}: ${pl ? ctx.t("på pause") : ctx.t("spiller")}`);
  },
  "mu-poweron": (el, e, ctx) => mp(ctx, "turn_on", { entity_id: el.dataset.id }),
  "mu-link": async (el, e, ctx) => {
    const id = el.dataset.id, l = leaderOf(ctx, lead(ctx)), g = groupOf(ctx, l);
    if (g.includes(id)) {
      if (await mp(ctx, "unjoin", { entity_id: id })) ctx.toast(ctx.t("{name} spiller for sig selv", { name: ctx.name(id) }));
    } else if (await join(ctx, l, [id])) ctx.toast(ctx.t("{name} spiller nu med {other}", { name: ctx.name(id), other: zoneName(ctx, g) }));
  },
  "mu-joinzone": async (el, e, ctx) => {
    const target = el.dataset.id, me = cur(ctx);
    if (await join(ctx, leaderOf(ctx, target), [me])) ctx.toast(ctx.t("{name} spiller nu med {other}", { name: ctx.name(me), other: zoneName(ctx, groupOf(ctx, target)) }));
  },
  "mu-all": async (el, e, ctx) => {
    const g = groupOf(ctx, cur(ctx)), ids = players(ctx).filter((id) => !g.includes(id) && has(ctx.hass.states[id], F.GROUPING));
    if (await join(ctx, g[0], ids)) ctx.toast(ctx.t("Hele huset spiller {title}", { title: ctx.hass.states[g[0]]?.attributes?.media_title || ctx.t("sammen") }));
  },
  "mu-area": async (el, e, ctx) => {
    const area = el.dataset.id, c = cur(ctx), g = groupOf(ctx, c);
    const ids = players(ctx).filter((id) => ctx.area(id) === area && has(ctx.hass.states[id], F.GROUPING));
    const leader = ids.includes(g[0]) ? g[0] : ids.includes(c) ? c : ids[0];
    for (const id of g) if (!ids.includes(id) && id !== leader) await mp(ctx, "unjoin", { entity_id: id });
    await join(ctx, leader, ids.filter((id) => id !== leader && !g.includes(id)));
    setZone(leader);
    ctx.toast(ctx.t("{area} spiller {title}", { area: ctx.hass.areas?.[area]?.name || area, title: ctx.hass.states[leader]?.attributes?.media_title || ctx.t("sammen") }));
  },
  "mu-panel": (el, e, ctx) => {
    mPanel = el.dataset.id;
    mAll = false;
    
    ctx.render(true);
  },
  "mu-qall": (el, e, ctx) => {
    mAll = true;
    ctx.render(true);
  },
  "mu-open": (el, e, ctx) => {
    setZone(at(el, ctx));
    tab = "spiller";
    mPanel = "koe";
    ctx.go("musik");
  },
  "mu-qplay": async (el, e, ctx) => {
    if (await ctx.call("sonos", "play_queue", { entity_id: at(el, ctx), queue_position: +el.dataset.id })) stale(ctx, `mu-q:${at(el, ctx)}`);
  },
  "mu-qdel": async (el, e, ctx) => {
    if (await ctx.call("sonos", "remove_from_queue", { entity_id: at(el, ctx), queue_position: +el.dataset.id })) {
      stale(ctx, `mu-q:${at(el, ctx)}`);
      ctx.render(true);
    }
  },
  "mu-clear": (el, e, ctx) => {
    const l = at(el, ctx);
    const s = ctx.sheet(`<h2>${esc(ctx.t("Ryd køen?"))}</h2><p class="t-sub">${esc(ctx.t("Musikken i {name} stopper.", { name: ctx.name(l) }))}</p><div class="sheet-actions"><button class="btn soft" data-close>${esc(ctx.t("Luk"))}</button><button class="btn" data-yes>${esc(ctx.t("Ryd"))}</button></div>`);
    s.el.addEventListener("click", async (ev) => {
      if (!ev.target.closest("[data-yes]")) return;
      s.close();
      if (await mp(ctx, "clear_playlist", { entity_id: l })) {
        stale(ctx, `mu-q:${l}`);
        ctx.render(true);
      }
    });
  },
  // the songs that follow by themselves: taken out of the queue, or added after its last song
  "mu-auto": async (el, e, ctx) => {
    const l = at(el, ctx), on = el.getAttribute("aria-pressed") === "true";
    el.setAttribute("aria-pressed", String(!on));
    if (on) await stopFollow(ctx, l);
    else {
      const acc = spAccounts(ctx)?.[0]?.id, mode = followMode();
      const r = await tell(ctx, "music/extend", { account: acc, entity_id: l, uri: `spotify:track:${el.dataset.id}`, mode: mode === "artist" ? "artist" : "album" });
      if (r && !r.follow) ctx.toast(ctx.t("Der er ikke mere at fortsætte med"));
      refill(ctx, l);
    }
  },
  "mu-only": async (el, e, ctx) => {
    closeNow(ctx);
    await stopFollow(ctx, el.dataset.id);
  },
  "mu-follow": (el, e, ctx) => {
    try {
      localStorage.setItem(LS_FOLLOW, el.dataset.id);
    } catch (err) {
      /* private mode */
    }
    ctx.render(true);
  },
  "mu-sleep": async (el, e, ctx) => {
    const l = at(el, ctx), n = +el.dataset.id, off = sleepLeft(l) && sleepSet[l] === n;
    const ok = off ? await ctx.call("sonos", "clear_sleep_timer", { entity_id: l }) : await ctx.call("sonos", "set_sleep_timer", { entity_id: l, sleep_time: n * 60 });
    if (!ok) return;
    if (off) delete sleepUntil[l];
    else {
      sleepUntil[l] = Date.now() + n * 60000;
      sleepSet[l] = n;
    }
    ctx.render(true);
    ctx.toast(off ? ctx.t("Sove-timeren er slået fra") : ctx.t("Musikken slukker om {n} min", { n }));
  },
  "mu-moveto": async (el, e, ctx) => {
    const l = at(el, ctx), id = el.dataset.id, g = groupOf(ctx, l), title = ctx.hass.states[l]?.attributes?.media_title || ctx.t("Musikken");
    if (id === l) return;
    let ok;
    if (queueKind(ctx, l) === "music_assistant") ok = await ctx.call("music_assistant", "transfer_queue", { entity_id: id, source_player: l });
    else {
      ok = g.includes(id) || (await join(ctx, l, [id]));
      if (ok) for (const m of g) if (m !== id) await mp(ctx, "unjoin", { entity_id: m });
    }
    if (!ok) return;
    setZone(id);
    ctx.toast(ctx.t("{title} spiller nu i {name}", { title, name: ctx.name(id) }));
    ctx.render(true);
  },
  "mu-with": async (el, e, ctx) => {
    const l = at(el, ctx), id = el.dataset.id, g = groupOf(ctx, l);
    if (g.includes(id)) {
      if (g.length < 2) return ctx.toast(ctx.t("Der skal være mindst én højttaler"));
      if (id === zone) setZone(g.find((x) => x !== id) || id);
      if (await mp(ctx, "unjoin", { entity_id: id })) ctx.toast(ctx.t("{name} er taget ud af gruppen", { name: ctx.name(id) }));
    } else if (await join(ctx, l, [id])) ctx.toast(ctx.t("{name} spiller nu med", { name: ctx.name(id) }));
  },
  "mu-quick": (el, e, ctx) => playItem(ctx, lead(ctx), quick[+el.dataset.id]),
  "mu-source": (el, e, ctx) => {
    const id = at(el, ctx), a = ctx.hass.states[id]?.attributes || {};
    pickSheet(ctx, ctx.t("Vælg kilde"), a.source_list || [], a.source, (src) => mp(ctx, "select_source", { entity_id: id, source: src }));
  },
  "mu-gear": (el, e, ctx) => gearSheet(ctx, el.dataset.id),
  "mu-sw": async (el, e, ctx) => {
    const on = el.getAttribute("aria-pressed") === "true";
    el.setAttribute("aria-pressed", String(!on));
    if (!(await ctx.call("switch", on ? "turn_off" : "turn_on", { entity_id: el.dataset.id }))) el.setAttribute("aria-pressed", String(on));
  },
  "mu-acc": (el, e, ctx) => {
    const srcs = sources(ctx, lead(ctx)) || [];
    mAcc = srcs[+el.dataset.id]?.media_content_id ?? mAcc;
    browse = [];
    spPath = [];
    spQ = "";
    ctx.render();
  },
  "sp-add": (el, e, ctx) => spAddSheet(ctx),
  "sp-go": (el, e, ctx) => {
    spPath = [{ kind: el.dataset.id, id: null, title: ctx.t(SP_KINDS[el.dataset.id] || el.dataset.id) }];
    spQ = "";
    ctx.render(true);
    ctx.q(".mu-pb")?.scrollIntoView({ behavior: "smooth", block: "start" });
  },
  "sp-open": (el, e, ctx) => {
    const it = spItems[+el.dataset.i];
    if (!it) return;
    if (!["playlist", "album", "artist", "show"].includes(it.kind) || !it.id) return spPlay(ctx, spCur(ctx).l, spCur(ctx).acc, it);
    spPath.push({ kind: it.kind, id: it.id, title: it.name });
    spQ = "";
    ctx.render(true);
    ctx.q(".mu-pb")?.scrollIntoView({ behavior: "smooth", block: "start" });
  },
  "sp-play": async (el, e, ctx) => {
    const it = spItems[+el.dataset.i], { l, acc } = spCur(ctx);
    if (!it || !acc) return;
    const ok = await spPlay(ctx, l, acc, it, null, restOf(+el.dataset.i));
    if (ok && it.kind !== "track") {
      tab = "spiller";
      ctx.render(true);
    }
  },
  "sp-shuffle": async (el, e, ctx) => {
    const it = spItems[+el.dataset.i], { l, acc } = spCur(ctx);
    if (!it || !acc) return;
    if (has(ctx.hass.states[l], F.SHUFFLE)) await mp(ctx, "shuffle_set", { entity_id: l, shuffle: true });
    if (await spPlay(ctx, l, acc, it)) {
      tab = "spiller";
      ctx.render(true);
    }
  },
  "sp-menu": (el, e, ctx) => {
    const it = spItems[+el.dataset.i], { l, acc } = spCur(ctx);
    if (!it || !acc) return;
    const q = has(ctx.hass.states[l], F.ENQUEUE);
    const web = `https://open.spotify.com/${it.uri.split(":").slice(1).join("/")}`;
    const s = ctx.sheet(`<div class="sp-mhead">${spCover(it, " sm")}<div><b>${esc(it.name)}</b><small>${esc(it.sub || "")}</small></div></div>
      <div class="mu-pickl"><button data-pick="now">${svg("play")}<span><b>${esc(ctx.t("Afspil nu"))}</b></span></button>${
        q ? `<button data-pick="next">${svg("next")}<span><b>${esc(ctx.t("Spil som det næste"))}</b></span></button><button data-pick="add">${svg("queue")}<span><b>${esc(ctx.t("Læg i køen"))}</b></span></button>` : ""
      }<a href="${esc(web)}" target="_blank" rel="noopener">${svg("link")}<span><b>${esc(ctx.t("Åbn i Spotify"))}</b></span></a></div>
      <div class="sheet-actions"><button class="btn soft" data-close>${esc(ctx.t("Luk"))}</button></div>`);
    s.el.addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-pick]");
      if (!b) return;
      s.close();
      spPlay(ctx, l, acc, it, b.dataset.pick === "now" ? null : b.dataset.pick);
    });
  },
  "sp-up": (el, e, ctx) => {
    spPath.pop();
    spQ = "";
    ctx.render(true);
  },
  "sp-crumb": (el, e, ctx) => {
    spPath = spPath.slice(0, +el.dataset.id);
    spQ = "";
    ctx.render(true);
  },
  "sp-more": (el, e, ctx) => {
    const here = spPath[spPath.length - 1], { acc } = spCur(ctx);
    if (!here || !acc) return;
    const v = el.dataset.id, off = /^\d+$/.test(v) ? +v : v;
    const base = spKey(acc, here.kind, here.id);
    (spMore[base] ||= []).push(off);
    ctx.render(true);
  },
  "sp-filter": (el, e, ctx) => {
    spFilter = el.dataset.id;
    ctx.render(true);
  },
  "sp-clear": (el, e, ctx) => {
    spQ = "";
    spFilter = "all";
    ctx.render(true);
    ctx.$("sp-q")?.focus();
  },
  "sp-global": (el, e, ctx) => {
    spPath = [];
    ctx.render(true);
  },
  "mu-item": async (el, e, ctx) => {
    const { lead: l, item } = browseItem(ctx, el.dataset.id);
    if (!item) return;
    if (!item.can_play && item.can_expand) {
      browse.push({ id: item.media_content_id, type: item.media_content_type, title: item.title });
      return ctx.render();
    }
    if (await playItem(ctx, l, item)) {
      tab = "spiller";
      ctx.render(true);
      ctx.host.scrollIntoView?.({ behavior: "smooth", block: "start" });
    }
  },
  "mu-up": (el, e, ctx) => {
    browse.pop();
    ctx.render();
  },
  "mu-crumb": (el, e, ctx) => {
    browse = browse.slice(0, +el.dataset.id);
    ctx.render();
  },
};

// Sliders: the number moves while you drag, Home Assistant is told when you let go.
const inputs = {
  "mu-vol": (el, e, ctx) => {
    const v = +el.value;
    ctx.qa(`[data-in="mu-vol"][data-id="${CSS.escape(el.dataset.id)}"]`).forEach((r) => {
      if (r !== el) r.value = v;
      r.parentElement?.style.setProperty("--p", v + "%");
      const b = r.closest(".mu-sv")?.querySelector("b");
      if (b) b.textContent = v;
    });
    if (e.type === "change") mp(ctx, "volume_set", { entity_id: el.dataset.id, volume_level: v / 100 });
  },
  "mu-num": (el, e, ctx) => {
    if (el.nextElementSibling) el.nextElementSibling.textContent = signed(el.value);
    if (e.type === "change") ctx.call("number", "set_value", { entity_id: el.dataset.id, value: +el.value });
  },
  "mu-sel": (el, e, ctx) => {
    if (e.type === "change") ctx.call("select", "select_option", { entity_id: el.dataset.id, option: el.value });
  },
  "sp-query": (el, e, ctx) => {
    clearTimeout(spQT);
    const v = el.value;
    spQT = setTimeout(() => {
      if (spQ === v) return;
      spQ = v;
      spFilter = "all";
      ctx.render(true);
    }, spPath.length ? 150 : 400);
  },
  "mu-query": (el) => {
    const q = el.value.trim().toLowerCase();
    let n = 0;
    el.closest(".mu-pb")?.querySelectorAll(".mu-item").forEach((it) => {
      it.hidden = !!q && !it.dataset.title?.includes(q);
      if (!it.hidden) n++;
    });
    const grid = el.closest(".mu-pb")?.querySelector(".mu-grid");
    if (grid) grid.dataset.empty = n ? "" : "1";
  },
};

function init(ctx) {
  // The sleep timer's minutes.
  setInterval(() => {
    if (ctx.view === "musik" && ctx.hass && Object.keys(sleepUntil).length) ctx.render();
  }, 60000);
}

const css = `
/* Musik (0.37.0): the player, what its tools open, the speakers and what follows a song */
.mu-zi { color: #E3DEF5; } .mu-zi .dk-spk { padding: 2px; box-sizing: border-box; }
.mu-qp { display: block; min-width: 0; }
.mu-qh { display: flex; align-items: center; justify-content: space-between; padding: 0 4px; min-height: 44px; }
.mu-qh h2, .mu-sl h2, .mu-ps h2 { margin: 0; font-family: var(--font-display); font-size: 18px; font-weight: 800; letter-spacing: -.2px; }
.mu-lk { min-height: 44px; border: 0; background: none; padding: 0 6px; font: inherit; font-size: 14px; font-weight: 700; color: var(--violet); cursor: pointer; }
.mu-qall { display: block; margin: 4px auto 0; }
.mu-qr { display: flex; align-items: center; border-radius: 16px; }
.mu-qr.now { background: color-mix(in srgb, var(--violet) 18%, var(--surface)); }
.mu-qm { flex: 1; min-width: 0; min-height: 60px; box-sizing: border-box; border: 0; background: none; border-radius: 16px; padding: 6px 10px 6px 6px; display: flex; align-items: center; gap: 12px; text-align: left; font: inherit; color: var(--ink); }
button.mu-qm { cursor: pointer; }
.mu-qm .cover { width: 48px; height: 48px; border-radius: 8px; flex: none; object-fit: cover; display: block; }
.mu-qm > span { flex: 1; min-width: 0; } .mu-qm b, .mu-qm small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .mu-qm b { font-size: 15px; } .mu-qm small { font-size: 13px; color: var(--muted); }
.mu-qm i { font-style: normal; font-size: 12px; font-weight: 600; color: var(--muted); font-variant-numeric: tabular-nums; }
.mu-qx { width: 44px; height: 44px; flex: none; border: 0; background: none; border-radius: 22px; color: var(--muted); display: grid; place-items: center; cursor: pointer; } .mu-qx .ic { width: 16px; height: 16px; }
.mu-go { margin-top: 8px; border-radius: 20px; background: var(--surface); padding: 4px 8px 6px; }
.mu-goh { display: flex; align-items: center; gap: 10px; padding: 0 6px; min-height: 52px; color: var(--petrol); } .mu-goh b { flex: 1; font-size: 14px; color: var(--ink); }
.mu-goh .toggle[aria-pressed="true"] { background: #6E4AFF; }
.mu-inf { width: 22px; height: 22px; flex: none; color: var(--petrol); }
.mu-sl > div { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-top: 14px; }
.mu-sl button { height: 60px; border: 0; border-radius: 16px; background: var(--surface-2); color: var(--ink); font: inherit; cursor: pointer; } .mu-sl button b { display: block; font-size: 18px; line-height: 22px; } .mu-sl button small { font-size: 12px; font-weight: 600; }
.mu-sl button[aria-pressed="true"] { background: var(--ink); color: var(--bg); }
.mu-ps h2 { margin-bottom: 8px; }
.mu-pr { border-radius: 16px; } .mu-pr.on { background: var(--surface-2); }
.mu-pr > button { width: 100%; min-height: 64px; border: 0; background: none; border-radius: 16px; padding: 6px 12px 6px 6px; display: flex; align-items: center; gap: 12px; text-align: left; font: inherit; font-size: 15px; color: var(--ink); cursor: pointer; } .mu-pr > button b { flex: 1; } .mu-pr > button > .ic { width: 22px; height: 22px; color: var(--petrol); }
.mu-pw { width: 52px; height: 52px; border-radius: 14px; flex: none; padding: 4px; box-sizing: border-box; } .mu-pw .ic { width: 26px; height: 26px; }
.mu-pr .mu-sv { padding: 0 14px 6px 12px; }
.mu-spks.tiles { grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)) !important; gap: 12px !important; }
.mu-pc.bare { background: none; box-shadow: none; padding: 0; }
.mu-sk { min-width: 0; border-radius: 26px; background: var(--surface); padding: 12px; display: flex; gap: 14px; align-items: center; box-shadow: var(--shadow); }
.mu-sk.playing { box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--violet) 70%, transparent); }
.mu-sk.mu-off { opacity: .55; }
.mu-well { position: relative; width: 112px; height: 112px; flex: none; border: 0; border-radius: 20px; padding: 12px; box-sizing: border-box; cursor: pointer; } .mu-well > .ic { width: 56px; height: 56px; }
.mu-sk.playing .mu-well { background: radial-gradient(circle at 50% 42%, #5A4A9E, #1F1C2E 74%); }
.mu-sk.playing .woof { animation: woof .45s ease-in-out infinite alternate; transform-box: fill-box; transform-origin: center; }
.mu-well .mu-eq { position: absolute; left: 12px; bottom: 10px; }
.mu-sx { flex: 1; min-width: 0; } .mu-sh { display: flex; align-items: center; gap: 8px; min-height: 46px; }
.mu-sx .mu-sn { flex: 1; min-width: 0; cursor: pointer; font: inherit; } .mu-sx .mu-sn b { font-size: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .mu-sx .mu-sn small { font-size: 13px; }
.mu-sx .mu-sp { width: 46px; height: 46px; flex: none; background: var(--surface-2); color: var(--ink); cursor: pointer; } .mu-sx .mu-sp .ic { width: 20px; height: 20px; fill: currentColor; }
.mu-sk.playing .mu-sp { background: var(--ink); color: var(--bg); }
.mu-sx .mu-lk, .mu-sk.playing .mu-lk { background: var(--surface-2); color: var(--ink-3, #8E89A8); } .mu-sx .mu-lk .ic { fill: none; stroke: currentColor; }
.mu-sx .mu-lk[aria-pressed="true"] { background: var(--accent, #7C5CFF); color: #fff; }
.mu-sx .mu-sv, .mu-pr .mu-sv { display: flex; align-items: center; gap: 10px; grid-template-columns: none; margin-top: 2px; } .mu-sx .mu-sv b, .mu-pr .mu-sv b { width: 26px; text-align: right; font-size: 15px; }
.mu-rw { flex: 1; min-width: 0; display: block; }
.mu-r { -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 44px; margin: 0; background: transparent; cursor: pointer; }
.mu-r::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: linear-gradient(90deg, var(--violet) var(--p, 50%), var(--line) 0); }
.mu-r::-webkit-slider-thumb { -webkit-appearance: none; width: 24px; height: 24px; margin-top: -9px; border-radius: 12px; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.4); }
.mu-r::-moz-range-track { height: 6px; border-radius: 3px; background: linear-gradient(90deg, var(--violet) var(--p, 50%), var(--line) 0); }
.mu-r::-moz-range-thumb { width: 24px; height: 24px; border: 0; border-radius: 12px; background: #fff; }
.mu-fol { margin: 18px 0; border-radius: 24px; background: var(--surface-2); padding: 16px 14px 14px; display: flex; flex-direction: column; gap: 8px; }
.mu-fol h3 { display: flex; align-items: center; gap: 10px; margin: 0 4px 4px; font-family: var(--font-display); font-size: 18px; font-weight: 800; }
.mu-fol button { min-height: 60px; border: 2px solid var(--line); border-radius: 18px; background: none; padding: 8px 14px; display: flex; align-items: center; gap: 12px; text-align: left; font: inherit; color: var(--ink); cursor: pointer; }
.mu-fol button i { width: 22px; height: 22px; box-sizing: border-box; flex: none; border-radius: 50%; border: 2px solid var(--muted); display: grid; place-items: center; } .mu-fol button[aria-checked="true"] i { border-color: var(--violet); } .mu-fol button[aria-checked="true"] i::after { content: ""; width: 12px; height: 12px; border-radius: 50%; background: var(--violet); }
.mu-fol button[aria-checked="true"] { border-color: var(--violet); background: color-mix(in srgb, var(--violet) 14%, var(--surface)); }
.mu-fol b, .mu-fol small { display: block; } .mu-fol b { font-size: 15px; } .mu-fol small { font-size: 13px; color: var(--muted); }
.mu-now { position: fixed; z-index: 70; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); width: calc(100% - 32px); max-width: 460px; box-sizing: border-box; border-radius: 22px; background: #F1EFFA; color: #1B1530; padding: 10px; display: flex; align-items: center; gap: 12px; box-shadow: 0 14px 34px rgba(0,0,0,.45); animation: up .3s both; }
.mu-now .cover { width: 48px; height: 48px; border-radius: 10px; flex: none; object-fit: cover; } .mu-now > span { flex: 1; min-width: 0; } .mu-now b, .mu-now small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .mu-now b { font-size: 15px; font-weight: 800; } .mu-now small { font-size: 13px; color: #544F6B; }
.mu-now button { height: 44px; flex: none; border: 0; border-radius: 14px; background: #DDD8F0; color: #1B1530; padding: 0 14px; font: inherit; font-size: 13px; font-weight: 800; cursor: pointer; }
@media (max-width: 899px) { .mu-now { bottom: calc(92px + env(safe-area-inset-bottom, 0px)); } .mu-pq { margin-top: 14px; } }
@media (min-width: 900px) {
  .mu-layout { grid-template-columns: minmax(0, 1fr) minmax(320px, 420px); grid-template-areas: "a q" "c q" "b b"; grid-template-rows: auto 1fr; }
  .mu-layout.solo { grid-template-areas: "a a" "c c" "b b"; }
  .mu-pq { grid-area: q; min-width: 0; } .mu-pb { max-height: none; }
  .mu-pq > .mu-qp { border-radius: 28px; background: var(--surface); padding: 10px 12px 12px; } .mu-pq .mu-go { background: var(--surface-2); }
  .mu-pb .mu-grid { grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); }
}
/* Udforsk: the sources in one row that scrolls sideways, never wider than the card */
.mu-pb { min-width: 0; }
.mu-acc { display: flex; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; scroll-snap-type: x proximity; max-width: 100%; }
.mu-acc::-webkit-scrollbar { display: none; }
.mu-acc button { flex: 0 0 auto; white-space: nowrap; padding: 8px 12px; scroll-snap-align: start; }
.mu-acc .mu-acc-add { flex: none; width: 38px; padding: 0; display: grid; place-items: center; color: var(--muted); border-radius: 10px; }
.mu-acc .mu-acc-add .ic { width: 18px; height: 18px; }
.sp-dot { width: 12px; height: 12px; border-radius: 50%; background: #1DB954; box-shadow: inset 0 0 0 3px #fff; flex: none; }
.sp-search { position: relative; }
.sp-filters { display: flex; gap: 6px; flex-wrap: wrap; margin: 0 0 12px; overflow-x: auto; scrollbar-width: none; }
.sp-filters::-webkit-scrollbar { display: none; }
.sp-filters .fchip { flex: 0 0 auto; border: 1.5px solid var(--line); background: var(--surface); border-radius: 999px; padding: 6px 13px; font-weight: 700; font-size: 13px; color: var(--muted); white-space: nowrap; }
.sp-filters .fchip[aria-pressed="true"] { background: #1DB954; border-color: #1DB954; color: #fff; }
.sp-search .iconbtn.sm { width: 28px; height: 28px; margin: -4px -6px -4px 0; }
.sp-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; margin-bottom: 14px; }
.sp-tile { position: relative; overflow: hidden; border: 0; border-radius: 14px; min-height: 58px; padding: 10px 12px; text-align: left; color: #fff; font-weight: 800; font-size: 14px; background: linear-gradient(135deg, var(--a), var(--b)); box-shadow: 0 6px 16px color-mix(in srgb, var(--a) 30%, transparent); transition: transform .15s; }
.sp-tile::after { content: ""; position: absolute; right: -14px; bottom: -18px; width: 58px; height: 58px; border-radius: 12px; background: rgba(255,255,255,.18); transform: rotate(24deg); }
.sp-tile:active { transform: scale(.97); }
.sp-tile span { position: relative; z-index: 1; text-shadow: 0 1px 2px rgba(0,0,0,.25); }
.sp-sec { margin: 6px 0 16px; }
.sp-sec h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; font-family: var(--font-display); font-size: 16px; }
.sp-sec h3 .ic { width: 18px; height: 18px; color: #1DB954; }
.sp-sec h3 small { font: 600 12px var(--font); color: var(--muted); }
.sp-grid { grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)) !important; }
.sp-card.artist img.cover, .sp-card.artist svg.cover { border-radius: 50% !important; }
.sp-rows { display: grid; gap: 2px; }
.sp-row { display: flex; align-items: center; gap: 4px; border-radius: 12px; }
.sp-row[hidden] { display: none; }
.sp-row:hover { background: var(--surface-2); }
.sp-main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; border: 0; background: none; padding: 6px 6px; text-align: left; color: var(--ink); border-radius: 12px; }
.sp-main .cover.sm, .sp-mhead .cover.sm { width: 42px; height: 42px; border-radius: 8px; flex: none; object-fit: cover; }
.sp-n { width: 22px; text-align: right; color: var(--muted); font-size: 12.5px; flex: none; }
.sp-t { min-width: 0; flex: 1; display: flex; flex-direction: column; }
.sp-t b, .sp-t small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sp-t b { font-size: 14px; }
.sp-t small { color: var(--muted); font-size: 12px; }
.sp-d { color: var(--muted); font-size: 12px; flex: none; }
.sp-more { flex: none; width: 34px; height: 34px; }
.sp-head { display: flex; gap: 14px; align-items: flex-end; margin: 4px 0 14px; }
.sp-head .cover { width: 112px; height: 112px; border-radius: 14px; flex: none; object-fit: cover; box-shadow: 0 10px 24px rgba(0,0,0,.18); }
.sp-head h3 { margin: 2px 0; font-family: var(--font-display); font-size: 22px; line-height: 1.15; }
.sp-head small { display: block; color: var(--muted); font-size: 12.5px; }
.sp-acts { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
.sp-acts .btn .ic { width: 16px; height: 16px; }
.sp-all { margin: 4px auto 8px; display: flex; }
.sp-whole { display: block; margin: 10px auto 0; }
.sp-locked { padding: 12px; border-radius: 12px; background: var(--surface-2); }
.sp-mhead { display: flex; gap: 12px; align-items: center; margin-bottom: 12px; }
.sp-mhead b, .sp-mhead small { display: block; }
.sp-mhead small { color: var(--muted); }
.mu-pickl a { text-decoration: none; color: inherit; }
.src-n { display: flex; align-items: center; gap: 8px; font-weight: 700; min-width: 0; }
.src-n img { width: 20px; height: 20px; object-fit: contain; border-radius: 4px; flex: none; }
.sp-steps { margin: 8px 0 0; padding-left: 20px; display: grid; gap: 6px; font-size: 14px; }
@media (max-width: 520px) { .sp-head .cover { width: 88px; height: 88px; } .sp-head h3 { font-size: 18px; } .sp-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.mu-hero { isolation: isolate; }
.mu-cover img.cover { width: 100%; height: 100%; object-fit: cover; display: block; }
.mu-why { display: inline-grid; place-items: center; width: 16px; height: 16px; margin-left: 5px; vertical-align: -2px; border-radius: 50%; color: #fff; background: linear-gradient(135deg, #8E7BFF, #FF9F5A); } .mu-why svg { width: 11px; height: 11px; stroke: currentColor; fill: none; stroke-width: 2.6; }
.mu-z img.cover { width: 42px; height: 42px; border-radius: 12px; flex: none; object-fit: cover; }
.mu-q img.cover { width: 100%; aspect-ratio: 1; border-radius: 12px; display: block; object-fit: cover; }
.mu-item[hidden] { display: none; }
.mu-item img.cover { width: 100%; aspect-ratio: 1; border-radius: 14px; display: block; object-fit: cover; box-shadow: 0 6px 16px rgba(0,0,0,.12); transition: transform .2s; background: var(--surface-2); }
.mu-item img.cover.app { border-radius: 22%; }
@media (hover: hover) { .mu-item:hover img.cover { transform: translateY(-3px); } }
.mu-item b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mu-grid[data-empty="1"]::after { content: attr(data-none); color: var(--muted); }
.mu-skel .cover { display: block; width: 100%; aspect-ratio: 1; border-radius: 14px; background: linear-gradient(90deg, var(--surface-2), var(--line), var(--surface-2)); background-size: 200% 100%; animation: muskel 1.2s linear infinite; }
.mu-skel b { display: block; height: 10px; width: 70%; margin-top: 8px; border-radius: 5px; background: var(--surface-2); }
@keyframes muskel { to { background-position: -200% 0; } }
.mu-crumbs { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; margin: 0 0 10px; color: var(--muted); font-size: 13px; }
.mu-crumb { border: 0; background: none; color: var(--violet); font-weight: 700; padding: 2px 4px; border-radius: 6px; cursor: pointer; }
.mu-crumb:last-child { color: var(--ink); }
.mu-swr { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--line); font-weight: 700; font-size: 14px; }
.mu-swr select { border: 1.5px solid var(--line); border-radius: 10px; padding: 6px 8px; background: var(--surface); color: var(--ink); font: inherit; }
.mu-spk.mu-off { opacity: .55; }
.mu-hero.idle .mu-tool.on { background: #fff; color: #1B1530; }
.mu-pickl button[aria-pressed="true"] { border-color: var(--violet); }
.mu-acc .av.sm { width: 20px; height: 20px; font-size: 10px; flex: none; }
`;
const en = {
  "Valgt fordi den spiller": "Chosen because it is playing", "Valgt fordi der er bevægelse i rummet": "Chosen because there is movement in the room", "Valgt fordi I plejer at bruge den nu": "Chosen because you usually use it now",
  "{n} min": "{n} min",
  min: "min",
  "Hele køen": "The whole queue",
  "Vis alle {n}": "Show all {n}",
  "Fortsætter af sig selv": "Goes on by itself",
  "Sluk musikken om": "Stop the music in",
  "Spil sammen med": "Play together with",
  "Ryd køen?": "Clear the queue?",
  "Musikken i {name} stopper.": "The music in {name} stops.",
  "Der er ikke mere at fortsætte med": "There is nothing more to go on with",
  "Stopper efter nummeret": "Stops after the song",
  "Kun dette": "Only this",
  "Fortsætter med lignende": "Goes on with similar music",
  "Fortsætter med listen": "Goes on with the list",
  "Fortsætter med kunstneren": "Goes on with the artist",
  "Fortsætter med albummet": "Goes on with the album",
  "Når nummeret er slut": "When the song ends",
  "Resten af albummet": "The rest of the album",
  "Og så mere fra kunstneren": "And then more from the artist",
  "Mere fra kunstneren": "More from the artist",
  "Kunstnerens mest spillede": "The artist's most played",
  "Lignende musik": "Similar music",
  "Via Music Assistant": "Through Music Assistant",
  "Kun det ene nummer": "Only the one song",
  Musik: "Music",
  "{name} direkte": "{name} live",
  Radio: "Radio",
  "Direkte radio": "Live radio",
  Kø: "Queue",
  "Slukker om {n} min": "Off in {n} min",
  "Sove-timer": "Sleep timer",
  Flyt: "Move",
  "Vælg noget i Udforsk, eller lad {name} spille med en anden højttaler.": "Pick something in Browse, or let {name} play along with another speaker.",
  "Start musikken i jeres app, eller lad {name} spille med en anden højttaler.": "Start the music in your app, or let {name} play along with another speaker.",
  "Næste i køen": "Up next",
  "Henter køen …": "Loading the queue …",
  "Spil {title} nu": "Play {title} now",
  "Flyt op": "Move up",
  "Fjern fra køen": "Remove from the queue",
  "Radio har ikke en kø.": "Radio has no queue.",
  "Køen er tom.": "The queue is empty.",
  "Hele huset": "Whole house",
  "Tag ud af gruppen": "Remove from the group",
  "Spiller: {title}": "Playing: {title}",
  "På pause: {title}": "Paused: {title}",
  "Søg i {name}": "Search {name}",
  "Intet fundet.": "Nothing found.",
  "Fra {entity}.": "From {entity}.",
  "Indstillingerne sendes direkte til {name}.": "The settings go straight to {name}.",
  "Radioen har ikke et næste nummer": "The radio has no next track",
  "på pause": "paused",
  spiller: "playing",
  "Der skal være mindst én højttaler": "There has to be at least one speaker",
  "Hele huset spiller {title}": "The whole house is playing {title}",
  sammen: "together",
  "{area} spiller {title}": "{area} is playing {title}",
  "Musikken slukker om {n} min": "The music stops in {n} min",
  "Sove-timeren er slået fra": "The sleep timer is off",
  Musikken: "The music",
  "Der er ingen andre højttalere at flytte til": "There are no other speakers to move to",
  "Flyt musikken til": "Move the music to",
  "{title} spiller nu i {name}": "{title} is now playing in {name}",
  "Ingen højttalere endnu": "No speakers yet",
  "Når I har medieafspillere i Home Assistant, kan I styre dem her. Vælg hvilke under Familieindstillinger.": "When you have media players in Home Assistant, you can control them here. Choose which in Family settings.",
  "Vælg afspillere": "Choose players",
  "Vælg afspiller": "Choose player",
  "Ikke forbundet": "Not connected",
  Spiller: "Playing",
  "På pause · {title}": "Paused · {title}",
  "Henter …": "Loading …",
  Slukket: "Off",
  Standby: "Standby",
  Ledig: "Idle",
  "Slå lyd til i {name}": "Unmute {name}",
  "Slå lyd fra i {name}": "Mute {name}",
  "Lydstyrke {name}": "Volume {name}",
  "Tag {name} ud af gruppen": "Remove {name} from the group",
  "Lydstyrke for hele gruppen": "Volume for the whole group",
  Alle: "All",
  Kilde: "Source",
  Lydtilstand: "Sound mode",
  Udforsk: "Browse",
  Gruppér: "Group",
  Klang: "Sound",
  Sluk: "Turn off",
  Bland: "Shuffle",
  Forrige: "Previous",
  Pause: "Pause",
  Afspil: "Play",
  Stop: "Stop",
  Næste: "Next",
  "{_}Gentag": "{_}Repeat",
  Position: "Position",
  Direkte: "Live",
  Tænd: "Turn on",
  "Find noget at spille": "Find something to play",
  "Vælg kilde": "Choose source",
  "{name} svarer ikke": "{name} isn't responding",
  "{name} er slukket": "{name} is off",
  "{name} er ledig": "{name} is free",
  "Start noget, eller lad {name} spille med en anden højttaler.": "Start something, or let {name} play along with another speaker.",
  "Find noget at spille, eller vælg en anden højttaler.": "Find something to play, or choose another speaker.",
  "Spil med {name}": "Play with {name}",
  "Spil overalt": "Play everywhere",
  "Kun {name}": "Only {name}",
  "Pause i {name}": "Pause in {name}",
  "Afspil i {name}": "Play in {name}",
  "Tænd {name}": "Turn on {name}",
  "Lad {name} spille med": "Let {name} play along",
  Valgt: "Selected",
  "Klang for {name}": "Sound settings for {name}",
  "{n} sammen": "{n} together",
  "Slå lyd til": "Unmute",
  "Slå lyd fra": "Mute",
  "Vælg {name}": "Choose {name}",
  Afspiller: "Player",
  Højttalere: "Speakers",
  "Vælg hvilke": "Choose which",
  "{name} kan ikke gennemse musik i Home Assistant. Vælg en anden højttaler, eller start musikken i jeres app.": "{name} can't browse music in Home Assistant. Choose another speaker, or start the music in your app.",
  Tilbage: "Back",
  Bibliotek: "Library",
  "Kunne ikke hente biblioteket: {error}": "Couldn't load the library: {error}",
  "Afspil {title}": "Play {title}",
  "Her er tomt.": "Nothing here.",
  "Søg her": "Search here",
  "Spiller i {name}": "Playing in {name}",
  Playliste: "Playlist",
  Album: "Album",
  Kunstner: "Artist",
  Nummer: "Track",
  Podcast: "Podcast",
  Kanal: "Channel",
  Mappe: "Folder",
  Genre: "Genre",
  App: "App",
  Afsnit: "Episode",
  Film: "Movie",
  Serie: "Series",
  Video: "Video",
  "Klang · {name}": "Sound · {name}",
  Luk: "Close",
  "{name} er taget ud af gruppen": "{name} has left the group",
  "{name} spiller nu med": "{name} is now playing along",
  "{name} spiller nu med {other}": "{name} is now playing with {other}",
  "{name} spiller for sig selv": "{name} plays on its own",
  "{name} spiller med {zone}": "{name} plays along with {zone}",
  "{name} holder op med at spille med {zone}": "{name} stops playing along with {zone}",
  "Musikken spiller nu overalt": "The music is now playing everywhere",
  "Kun {name} spiller nu": "Only {name} is playing now",
  "{area} spiller sammen": "{area} is playing together",
  "Spiller {title} i {name}": "Playing {title} in {name}",
  Playlister: "Playlists",
  "Likede sange": "Liked songs",
  Albums: "Albums",
  Kunstnere: "Artists",
  Podcasts: "Podcasts",
  "Senest spillet": "Recently played",
  "Mest spillet": "Most played",
  "Dine topkunstnere": "Your top artists",
  "i {lists}": "in {lists}",
  "Spil {title}": "Play {title}",
  Mere: "More",
  "Søg i hele Spotify": "Search all of Spotify",
  Ryd: "Clear",
  "Dine playlister": "Your playlists",
  "Alle playlister": "All playlists",
  "Spotify svarer ikke: {error}": "Spotify isn't answering: {error}",
  "{n} numre": "{n} songs",
  "Spotify viser kun indholdet af jeres egne playlister. Den kan stadig afspilles.": "Spotify only shows what is inside your own playlists. It can still be played.",
  "Her er ikke noget endnu.": "Nothing here yet.",
  "Vis flere": "Show more",
  "Søg efter “{q}” i hele Spotify": "Search all of Spotify for “{q}”",
  "I jeres bibliotek": "In your library",
  "læser stadig jeres playlister …": "still reading your playlists …",
  Numre: "Songs",
  Alt: "All",
  "{title} spiller som det næste": "{title} plays next",
  "{title} er lagt i køen": "{title} is in the queue",
  "Tilføj en Spotify-konto": "Add a Spotify account",
  "Hver Spotify-konto sættes op som sin egen Spotify-integration i Home Assistant. Når den er sat op, kommer den her under Udforsk med sit eget bibliotek og sin egen søgning.": "Each Spotify account is set up as its own Spotify integration in Home Assistant. Once it is set up, it appears here under Browse with its own library and its own search.",
  "Log ud af Spotify i browseren først (eller brug et privat vindue), så I logger ind med den rigtige konto.": "Sign out of Spotify in the browser first (or use a private window), so you sign in with the right account.",
  "Bruger I jeres egen Spotify-app (Client ID), skal kontoen tilføjes under User Management i Spotifys udviklerside. Spotify kræver Premium.": "If you use your own Spotify app (Client ID), add the account under User Management on Spotify's developer site. Spotify requires Premium.",
  "Tryk på knappen, og log ind med den nye konto.": "Press the button and sign in with the new account.",
  "Tilføj Spotify-konto": "Add Spotify account",
  "Fra Spotify · spiller i {name}.": "From Spotify · playing in {name}.",
  "Afspil nu": "Play now",
  "Spil som det næste": "Play next",
  "Læg i køen": "Add to the queue",
  "Åbn i Spotify": "Open in Spotify",
};

/* For the quick sheet's field: the speakers (one per zone, no TVs, no cloud players), the chosen one, and playing a
   Spotify item on a speaker the way Udforsk does. */
/* 0.91.9: every speaker on its own (not grouped), for a spoken message from the + sheet: no TV, no streaming
   account, not a screen's own browser */
export function ttsSpeakers(ctx) {
  return players(ctx)
    .filter((id) => !["tv", "cloud"].includes(kindOf(ctx, id)) && !ctx.unavailable(id) && ctx.platform(id) !== "fully_kiosk")
    .map((id) => ({ id, name: ctx.name(id), area: ctx.area(id) }));
}
export function quickSpeakers(ctx) {
  const list = players(ctx).filter((id) => !["tv", "cloud"].includes(kindOf(ctx, id)) && !ctx.unavailable(id));
  return zones(ctx, list).map((z) => {
    const s = ctx.hass.states[z.id];
    return { id: z.id, name: zoneName(ctx, z.members), area: ctx.area(z.id), state: s?.state, title: s?.attributes?.media_title || "" };
  });
}
/* 0.78.0: the speakers that stand in an area (the kitchen screen plays in its own room): no TV, no streaming account,
   not the tablet itself; one zone per group, also when it does not answer. */
export function areaSpeakers(ctx, area) {
  if (!area) return [];
  const ids = ctx.entities("media_player").filter((id) => ctx.area(id) === area && !["tv", "cloud"].includes(kindOf(ctx, id)) && ctx.platform(id) !== "fully_kiosk");
  return zones(ctx, ids).map((z) => {
    const s = ctx.hass.states[z.id];
    return { id: z.id, name: zoneName(ctx, z.members), area, state: s?.state, title: s?.attributes?.media_title || "", off: ctx.unavailable(z.id) };
  });
}
export function quickZone(ctx) {
  const list = quickSpeakers(ctx).map((z) => z.id);
  return pickZone(ctx, list);
}
export function quickPick(id) {
  setZone(id);
}
export const quickPlay = (ctx, l, acc, it) => spPlay(ctx, l, acc, it);

/* 0.76.0: the kitchen screen's Fuld look (hv-kokken-fuld.js). Højttalere: every speaker on its own, with its volume
   and whether it plays with the leader. Udforsk: the sources at the top of the leader's library and one source's
   items. */
export function kitchenSpeakers(ctx, lead) {
  const g = groupOf(ctx, lead);
  return players(ctx)
    .filter((id) => kindOf(ctx, id) !== "cloud" && !ctx.unavailable(id))
    .map((id) => {
      const s = ctx.hass.states[id], a = s?.attributes || {};
      return { id, name: ctx.name(id), tv: kindOf(ctx, id) === "tv", state: s?.state, title: a.media_title || "", artist: a.media_artist || "", vol: a.volume_level != null ? Math.round(a.volume_level * 100) : null, with: g.includes(id), lead: id === g[0], group: has(s, F.GROUPING) && ctx.platform(id) === ctx.platform(lead), pic: spkImg(ctx, id) };
    });
}
export const kitchenGroup = (ctx, lead) => groupOf(ctx, lead);
export const kitchenJoin = (ctx, lead, id, on) => (on ? join(ctx, leaderOf(ctx, lead), [id]) : mp(ctx, "unjoin", { entity_id: id }));
export function kitchenSources(ctx, lead) {
  const S = ctx.hass.states[lead];
  if (!has(S, F.BROWSE)) return [];
  return sources(ctx, lead) || null;
}
export function kitchenBrowse(ctx, lead, at) {
  const res = browseLoad(ctx, lead, at);
  return res ? (res.children || []).filter((c) => sourceShown(ctx, c)) : null;
}
export const kitchenPlay = (ctx, lead, item) => playItem(ctx, leaderOf(ctx, lead), item);
export const kitchenThumb = (ctx, t) => thumbUrl(ctx, t);
/* 0.77.0: the next songs in the queue (title, artist, cover, Sonos' place to play it from), null while loading. */
export function kitchenQueue(ctx, lead) {
  const l = leaderOf(ctx, lead), Q = queueOf(ctx, l);
  if (!Q) return [];
  if (Q.items === null) return null;
  const a = ctx.hass.states[l]?.attributes || {}, now = { url: mediaPic(ctx, l), album: a.media_album_name || "" };
  const rows = Q.items.filter((x) => x.title !== a.media_title || x.pos !== Number(a.queue_position) - 1).slice(0, 4);
  wantCovers(ctx, rows, now);
  return rows.map((x) => ({ title: x.title, artist: x.artist, pos: x.pos, sonos: Q.kind === "sonos", cover: rowCover(x, Q.items, now) }));
}
export const kitchenSetZone = (id) => setZone(id);

export default {
  id: "music",
  views: {
    musik: { module: "music", render, title: (ctx) => ctx.t("Musik"), after: (ctx) => paintPics(ctx) },
  },
  acts,
  inputs,
  init,
  css,
  en,
};
