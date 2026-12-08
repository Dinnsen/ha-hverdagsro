/* Hverdagsro – Rum, the Lyd layer (0.32.0, owner: Agent 1). The contract is in hv-room5.js.
   [Pladespiller | Lydrummet]
   Pladespiller: a record player while music plays (the record turns, the arm is on it), a TV when the TV is the
   source (the TV itself, or the speaker's source is TV/HDMI); the volume as a knob; play, pause, previous, next as the
   player supports them; the TV as one switch, and the speaker's own settings (the config and diagnostic entities on its
   device: switches, numbers, selects, readings) behind "Indstillinger på {device}".
   Lydrummet: only when the room's speakers or TV are placed in Husbyggeren – the room from above with the sound as
   rings from where they stand (their reach follows the volume), and the speaker's sound settings to shape it.
   Only what the household's own players have. */
import * as House from "./hv-house.js";
import { roomMedia, findRoom, meta } from "./hv-roomkit.js";
import { own } from "./hv-text.js";

export const LAYER = { key: "lyd", name: "Lyd", icon: "speaker", colorVar: "--ly-lyd", has: (ctx, room) => roomMedia(ctx, room).some((id) => !BAD.has(ctx.hass.states[id]?.state)) };

const BAD = new Set(["unavailable", "unknown"]);
const S = { tab: {}, open: {}, more: {}, vol: {} };
const F = { PAUSE: 1, VOLUME_SET: 4, PREV: 16, NEXT: 32, TURN_ON: 128, TURN_OFF: 256, PLAY: 16384 };
const has = (s, f) => ((s?.attributes?.supported_features || 0) & f) === f;
const isTv = (ctx, id) => ctx.hass.states[id]?.attributes?.device_class === "tv" || /(^|[._])tv([._]|$)/i.test(id);
const tvSource = (s) => /tv|hdmi|optical/i.test(String(s?.attributes?.source || ""));
const roomOf = (ctx, id) => {
  const raw = findRoom(ctx, id);
  return raw ? meta(ctx, raw) : null;
};
const ic = (p, sz = 18, sw = 2.1, fill = "none") => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="${fill}" stroke="${fill === "none" ? "currentColor" : "none"}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const DISC = `<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3v3"/>`;
const ROOMI = `<path d="M5 10a7 7 0 0 1 14 0M8 13a4 4 0 0 1 8 0M12 17h.01"/>`;
const TVI = `<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>`;
const SLID = `<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>`;
const CHEV = `<path d="M6 9l6 6 6-6"/>`;

/* The room's players: the speaker (music), the TV, and which one sounds now. */
function players(ctx, room) {
  const list = roomMedia(ctx, room).filter((id) => !BAD.has(ctx.hass.states[id]?.state));
  const tv = list.find((id) => isTv(ctx, id)) || null;
  const spk = list.find((id) => id !== tv) || null;
  const sS = spk && ctx.hass.states[spk], tS = tv && ctx.hass.states[tv];
  const tvOn = !!tS && !["off", "standby"].includes(tS.state);
  const tvMode = (!!sS && tvSource(sS)) || (!sS && tvOn) || (tvOn && (!sS || sS.state !== "playing"));
  const main = tvMode && !(sS && tvSource(sS)) ? tv : spk || tv;
  return { list, tv, spk, tvOn, tvMode, main };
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
/* Lydrummet: the room's players placed in Husbyggeren (x, y inside the room), and the room's outline. */
function placed(ctx, room, ids) {
  if (room.pseudo || !room.pts || typeof House.houseModel !== "function") return null;
  let H;
  try {
    H = House.houseModel(ctx);
  } catch (err) {
    return null;
  }
  const r = (H.rooms || []).find((x) => x.id === room.id);
  if (!r || !Array.isArray(r.pts) || r.pts.length < 3) return null;
  const inside = (x, y) => {
    let c = false;
    for (let i = 0, j = r.pts.length - 1; i < r.pts.length; j = i++) {
      const [xi, yi] = r.pts[i], [xj, yj] = r.pts[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const items = (H.items || []).filter((i) => (i.type === "speaker" || i.type === "tv") && ids.includes(i.ent) && Number.isFinite(i.x) && Number.isFinite(i.y) && inside(i.x, i.y));
  return items.length ? { pts: r.pts, items } : null;
}

export function layer(ctx, room, opts = {}) {
  const { t, esc } = ctx;
  const P = players(ctx, room);
  if (!P.main) return { html: "" };
  const plan = placed(ctx, room, P.list);
  const tab = plan && S.tab[room.id] === "rum" ? "rum" : "plade";
  const sw = plan
    ? `<div class="v5y-seg" role="group" aria-label="${esc(t("Visning af lyden"))}"><button data-act="v5y-tab" data-k="plade" aria-pressed="${tab === "plade"}">${ic(DISC)}<span>${esc(t("Pladespiller"))}</span></button><button data-act="v5y-tab" data-k="rum" aria-pressed="${tab === "rum"}">${ic(ROOMI)}<span>${esc(t("Lydrummet"))}</span></button></div>`
    : "";
  const body = tab === "rum" ? lydrum(ctx, room, P, plan) : plade(ctx, room, P);
  return { html: `<div class="v5y-root${opts.layout === "wide" ? " wide" : ""}" data-room="${esc(room.id)}">${sw}<div class="v5y-card">${body}${shared(ctx, room, P)}</div></div>` };
}

function nowPlaying(ctx, P) {
  const { t } = ctx;
  const s = ctx.hass.states[P.main];
  const a = s?.attributes || {};
  if (P.tvMode) {
    const title = P.tv ? ctx.name(P.tv) : t("Tv");
    const sub = P.spk && P.tv && tvSource(ctx.hass.states[P.spk]) ? t("Lyd via {name}", { name: ctx.name(P.spk) }) : a.media_title || a.source || "";
    return { title, sub };
  }
  if (s?.state === "playing" || s?.state === "paused") {
    const since = s.state === "playing" && s.last_changed ? t("siden {time}", { time: ctx.fmt.time(s.last_changed) }) : s.state === "paused" ? t("på pause") : "";
    return { title: a.media_title || ctx.name(P.main), sub: [a.media_artist || a.media_album_name || a.app_name, since].filter(Boolean).join(" · ") };
  }
  return { title: ctx.name(P.main), sub: s?.state === "off" || s?.state === "standby" ? t("Slukket") : t("Stille") };
}

function knob(ctx, room, id) {
  const { t, esc } = ctx;
  const s = ctx.hass.states[id];
  const local = S.vol[id] && S.vol[id].until > Date.now() ? S.vol[id].v : null;
  const vol = local ?? (s?.attributes?.volume_level != null ? Math.round(s.attributes.volume_level * 100) : null);
  if (vol == null || !has(s, F.VOLUME_SET)) return "";
  const a0 = 135, a1 = 405, a = a0 + (vol / 100) * 270, PI = Math.PI / 180;
  const p = (ang, r) => [50 + r * Math.cos(ang * PI), 50 + r * Math.sin(ang * PI)];
  const arc = (from, to, r) => {
    const [x0, y0] = p(from, r), [x1, y1] = p(to, r);
    return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  return `<div class="v5y-kw" data-id="${esc(id)}" data-room="${esc(room.id)}"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="${arc(a0, a1, 44)}" fill="none" stroke="var(--v5y-track)" stroke-width="7" stroke-linecap="round"/>${vol > 0 ? `<path class="v5y-kf" d="${arc(a0, Math.max(a0 + 0.5, a), 44)}" fill="none" stroke="#8B6CFF" stroke-width="7" stroke-linecap="round"/>` : ""}</svg>
    <div class="v5y-kr"><div class="v5y-kn" style="transform:rotate(${(a - 270).toFixed(1)}deg)"><span></span></div><b>${vol}</b></div>
    <input class="v5y-sr" type="range" min="0" max="100" value="${vol}" data-in="v5y-vol" data-id="${esc(id)}" aria-label="${esc(t("Lydstyrke på {name}", { name: ctx.name(id) }))}" aria-valuetext="${esc(t("{n} procent", { n: vol }))}"></div>`;
}

function plade(ctx, room, P) {
  const { t, esc } = ctx;
  const s = ctx.hass.states[P.main];
  const playing = s?.state === "playing";
  const np = nowPlaying(ctx, P);
  const tvPic = P.tvMode && P.tv ? ctx.hass.states[P.tv]?.attributes?.entity_picture : null;
  const hero = `<div class="v5y-hero${P.tvMode ? " tv" : ""}${playing && !P.tvMode ? " spin" : ""}" aria-hidden="true">
      <div class="v5y-cab"><div class="v5y-scr"><div class="v5y-pic"${tvPic ? ` style="background-image:url('${esc(tvPic)}')"` : ""}>${tvPic ? "" : `<svg viewBox="0 0 316 178" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="v5y-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3A2F6B"/><stop offset="1" stop-color="#8E6FB8"/></linearGradient></defs><rect width="316" height="178" fill="url(#v5y-sky)"/><circle cx="214" cy="104" r="34" fill="#FFD58A"/><path d="M0 128q60-22 120-6t110-4 86 8V178H0z" fill="#4B3A78"/><path d="M0 146q80-14 160 0t156-6V178H0z" fill="#2E2452"/></svg>`}</div></div><div class="v5y-wood"></div></div>
      <div class="v5y-feet"><i></i><i></i></div>
      <div class="v5y-deck"><div class="v5y-plat"></div><div class="v5y-rec"><div class="v5y-lab"><span>${esc(String(s?.attributes?.media_artist || "").slice(0, 22).toUpperCase())}</span><b>${esc(String(s?.attributes?.media_title || "").slice(0, 26))}</b><i></i></div></div><div class="v5y-arm${playing ? " on" : ""}"><i></i></div><span class="v5y-led${playing ? " on" : ""}"></span></div>
    </div>`;
  const tvLabel = P.tvMode && P.spk && tvSource(ctx.hass.states[P.spk]) ? String(ctx.hass.states[P.spk].attributes.source || "") : "";
  const controls = P.tvMode
    ? `<div class="v5y-src">${tvLabel ? `<span><i></i>${esc(tvLabel)}</span>` : ""}</div>`
    : `<div class="v5y-tr">${has(s, F.PREV) ? `<button class="v5y-rb" data-act="v5y-cmd" data-id="${esc(P.main)}" data-k="media_previous_track" aria-label="${esc(t("Forrige nummer"))}">${ic(`<path d="M18 6l-8 6 8 6zM6 6v12"/>`, 18, 2.2)}</button>` : ""}<button class="v5y-pp" data-act="v5y-cmd" data-id="${esc(P.main)}" data-k="media_play_pause" aria-label="${esc(playing ? t("Pause") : t("Afspil"))}">${playing ? ic(`<rect x="6" y="5" width="4" height="14" rx="1.5"/><rect x="14" y="5" width="4" height="14" rx="1.5"/>`, 22, 0, "currentColor") : ic(`<path d="M8 5l11 7-11 7z"/>`, 22, 0, "currentColor")}</button>${has(s, F.NEXT) ? `<button class="v5y-rb" data-act="v5y-cmd" data-id="${esc(P.main)}" data-k="media_next_track" aria-label="${esc(t("Næste nummer"))}">${ic(`<path d="M6 6l8 6-8 6zM18 6v12"/>`, 18, 2.2)}</button>` : ""}</div>`;
  const volId = P.tvMode && P.spk && tvSource(ctx.hass.states[P.spk]) ? P.spk : P.main;
  return `<div class="v5y-view">${hero}<div class="v5y-np">${knob(ctx, room, volId)}<div class="v5y-nt"><b>${esc(np.title)}</b><span>${esc(np.sub)}</span>${controls}</div></div></div>`;
}

function lydrum(ctx, room, P, plan) {
  const { t, esc } = ctx;
  const xs = plan.pts.map((p) => p[0]), ys = plan.pts.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 || 1, h = Math.max(...ys) - y0 || 1;
  const k = Math.min(310 / w, 244 / h), ox = (330 - w * k) / 2, oy = (264 - h * k) / 2;
  const X = (x) => ox + (x - x0) * k, Y = (y) => oy + (y - y0) * k;
  const poly = plan.pts.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(" ");
  const rings = plan.items
    .map((it, i) => {
      const s = ctx.hass.states[it.ent], on = s && (s.state === "playing" || (it.type === "tv" && !["off", "standby"].includes(s.state)));
      const vol = s?.attributes?.volume_level ?? (it.ent === P.spk && P.tvMode ? 0.3 : 0.3);
      const R = 40 + vol * 220;
      const cx = X(it.x), cy = Y(it.y);
      return `<g>${on ? [0.35, 0.6, 0.85, 1].map((f, j) => `<circle class="v5y-ring" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(R * f).toFixed(1)}" style="animation-delay:${(j * 0.6).toFixed(1)}s"/>`).join("") : ""}<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="9" fill="${it.type === "tv" ? "#1F64B8" : "#6250d6"}" stroke="#fff" stroke-width="2.5"/></g>`;
    })
    .join("");
  const tags = plan.items.map((it) => {
    const s = ctx.hass.states[it.ent];
    const vol = s?.attributes?.volume_level != null ? ` · ${Math.round(s.attributes.volume_level * 100)}` : "";
    return `<span class="v5y-tag">${esc(it.name || ctx.name(it.ent))}${esc(s?.state === "playing" ? vol : " · " + (s?.state === "off" || s?.state === "standby" ? t("slukket") : t("stille")))}</span>`;
  });
  const set = settingsOf(ctx, P.spk || P.main);
  const nums = set.items.filter((id) => id.startsWith("number.")).slice(0, 4);
  const flags = set.items.filter((id) => id.startsWith("switch.")).slice(0, 2);
  const cur = nums.includes(S.open["n:" + room.id]) ? S.open["n:" + room.id] : nums[0];
  const nS = cur && ctx.hass.states[cur], na = nS?.attributes || {};
  const shape = nums.length
    ? `<div class="v5y-shape"><div class="v5y-chips" role="group" aria-label="${esc(t("Hvad former du"))}">${nums.map((id) => `<button data-act="v5y-num-pick" data-id="${esc(id)}" aria-pressed="${id === cur}">${esc(short(ctx, id, set.dev))}</button>`).join("")}</div>
      <div class="v5y-rng"><input type="range" min="${na.min ?? 0}" max="${na.max ?? 100}" step="${na.step ?? 1}" value="${esc(nS.state)}" data-in="v5y-num" data-id="${esc(cur)}" aria-label="${esc(ctx.name(cur))}"><b>${esc(nS.state)}</b></div></div>`
    : "";
  const fl = flags.length ? `<div class="v5y-flags">${flags.map((id) => {
    const on = ctx.hass.states[id].state === "on";
    return `<button class="v5y-flag${on ? " on" : ""}" data-act="v5y-sw" data-id="${esc(id)}" aria-pressed="${on}"><span class="v5y-tg"><i></i></span><span><b>${esc(short(ctx, id, set.dev))}</b><small>${esc(on ? ctx.t("Til") : ctx.t("Fra"))}</small></span></button>`;
  }).join("")}</div>` : "";
  const np = nowPlaying(ctx, P);
  const s = ctx.hass.states[P.main], playing = s?.state === "playing";
  return `<div class="v5y-view"><div class="v5y-plan"><svg viewBox="0 0 330 264" aria-hidden="true"><defs><clipPath id="v5y-clip-${esc(String(room.id).replace(/[^a-z0-9]/gi, ""))}"><polygon points="${poly}"/></clipPath></defs><polygon points="${poly}" fill="var(--v5y-floor)" stroke="var(--v5y-wall)" stroke-width="5" stroke-linejoin="round"/><g clip-path="url(#v5y-clip-${esc(String(room.id).replace(/[^a-z0-9]/gi, ""))})">${rings}</g></svg><div class="v5y-tags">${tags.join("")}</div></div>
    ${shape}${fl}
    <div class="v5y-bar"><button class="v5y-pp sm" data-act="v5y-cmd" data-id="${esc(P.main)}" data-k="media_play_pause" aria-label="${esc(playing ? t("Pause") : t("Afspil"))}">${playing ? ic(`<rect x="6" y="5" width="4" height="14" rx="1.5"/><rect x="14" y="5" width="4" height="14" rx="1.5"/>`, 20, 0, "currentColor") : ic(`<path d="M8 5l11 7-11 7z"/>`, 20, 0, "currentColor")}</button><span><b>${esc(np.title)}</b><small>${esc(np.sub)}</small></span></div></div>`;
}
/* "Stue Bas" on the device "Stue" → "Bas" */
function short(ctx, id, dev) {
  let n = ctx.name(id);
  const devId = ctx.hass.entities?.[id]?.device_id;
  // the device's and its player's name in front of a setting's name ("Stue Bas" → "Bas")
  const player = devId ? Object.values(ctx.hass.entities || {}).find((e) => e.device_id === devId && e.entity_id.startsWith("media_player."))?.entity_id : null;
  for (const p of [dev, ctx.hass.devices?.[devId]?.name, player && ctx.name(player)].filter(Boolean)) if (n.toLowerCase().startsWith(p.toLowerCase() + " ") && n.length > p.length + 1) n = n.slice(p.length + 1);
  return n.charAt(0).toUpperCase() + n.slice(1);
}

function shared(ctx, room, P) {
  const { t, esc } = ctx;
  const set = settingsOf(ctx, P.spk || P.main);
  const tvS = P.tv && ctx.hass.states[P.tv];
  const canTv = tvS && (has(tvS, F.TURN_ON) || has(tvS, F.TURN_OFF) || true);
  const tile = canTv
    ? `<button class="v5y-tile tvt${P.tvOn ? " on" : ""}" data-act="v5y-tv" data-id="${esc(P.tv)}" aria-pressed="${P.tvOn}" aria-label="${esc(P.tvOn ? t("{name} er tændt. Tryk for at slukke", { name: ctx.name(P.tv) }) : t("{name} er slukket. Tryk for at tænde", { name: ctx.name(P.tv) }))}"><span class="v5y-ti">${ic(TVI, 18, 2.2)}</span><span class="v5y-tt"><b>${esc(t("Tv"))}</b><small>${esc(P.tvOn ? t("Tændt") : t("Slukket"))}</small></span><span class="v5y-tg"><i></i></span></button>`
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
  "v5y-sw": (el, ev, ctx) => ctx.call("switch", ctx.hass.states[el.dataset.id]?.state === "on" ? "turn_off" : "turn_on", { entity_id: el.dataset.id }),
  "v5y-step": (el, ev, ctx) => {
    const s = ctx.hass.states[el.dataset.id];
    if (!s) return;
    const a = s.attributes, step = +a.step || 1, v = Math.max(a.min ?? -Infinity, Math.min(a.max ?? Infinity, (parseFloat(s.state) || 0) + step * +el.dataset.d));
    return ctx.call("number", "set_value", { entity_id: el.dataset.id, value: Math.round(v / step) * step });
  },
  "v5y-num-pick": (el, ev, ctx) => {
    const room = roomFrom(ctx, el);
    if (!room) return;
    S.open["n:" + room.id] = el.dataset.id;
    ctx.render(true);
  },
};
const setVol = (ctx, id, v) => {
  S.vol[id] = { v, until: Date.now() + 5000 };
  return ctx.call("media_player", "volume_set", { entity_id: id, volume_level: Math.max(0, Math.min(1, v / 100)) });
};
const inputs = {
  "v5y-vol": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    return setVol(ctx, el.dataset.id, +el.value).then(() => ctx.render(true));
  },
  "v5y-num": (el, ev, ctx) => {
    el.nextElementSibling && (el.nextElementSibling.textContent = el.value);
    if (ev.type !== "change") return;
    return ctx.call("number", "set_value", { entity_id: el.dataset.id, value: +el.value });
  },
  "v5y-sel": (el, ev, ctx) => {
    if (ev.type !== "change") return;
    return ctx.call("select", "select_option", { entity_id: el.dataset.id, option: el.value });
  },
};

/* The volume knob: turn it with a finger (once for the panel). */
function bindKnob(ctx) {
  const root = ctx.root;
  if (root.__v5y) return;
  root.__v5y = true;
  let g = null;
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
  root.addEventListener("pointerdown", (e) => {
    const kw = e.target.closest?.(".v5y-kw");
    if (!kw || (e.button != null && e.button > 0)) return;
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
    if (!g || e.pointerId !== g.pid) return;
    let v = val(g.kw, e);
    if (Math.abs(v - g.v) > 50) v = g.v > 50 ? 100 : 0;
    g.v = v;
    paint(g.kw, v);
  });
  const up = (e) => {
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
.v5y-root { width: 100%; box-sizing: border-box; padding: 0 16px; display: flex; flex-direction: column; gap: 12px; color: var(--ink); --v5y-track: color-mix(in srgb, var(--ink) 9%, var(--surface)); --v5y-floor: color-mix(in srgb, var(--ink) 3%, var(--surface)); --v5y-wall: color-mix(in srgb, var(--ink) 22%, var(--surface)); }
.v5y-seg { height: 52px; box-sizing: border-box; padding: 4px; border-radius: 16px; background: color-mix(in srgb, var(--ink) 8%, var(--r5-page)); display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
.v5y-seg button { border: 0; border-radius: 12px; background: transparent; color: var(--muted); font: inherit; font-size: 15px; font-weight: 800; display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; transition: background .3s ease, color .3s ease; }
.v5y-seg button[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 2px 8px rgba(27,23,48,.12); }
.v5y-card { background: var(--surface); border-radius: 24px; padding: 16px; display: flex; flex-direction: column; gap: 14px; box-shadow: var(--r5-card-shadow); }
.v5y-view { display: flex; flex-direction: column; gap: 14px; animation: v5yfade .35s ease both; }
@keyframes v5yfade { from { opacity: 0 } }
.v5y-hero { position: relative; width: 330px; max-width: 100%; aspect-ratio: 330 / 220; margin: 0 auto; }
.v5y-cab { position: absolute; left: 0; top: 0; width: 100%; height: 100%; border-radius: 16px; background: linear-gradient(160deg, #5A3B26, #3A2516); box-shadow: 0 10px 20px -12px rgba(27,23,48,.6); transition: border-radius .6s ease, height .6s ease, background .6s ease; overflow: hidden; }
.v5y-wood { position: absolute; inset: 0; background: repeating-linear-gradient(172deg, rgba(255,255,255,.03) 0 2px, rgba(255,255,255,0) 2px 7px); transition: opacity .6s ease; }
.v5y-scr { position: absolute; left: 2.1%; top: 3.2%; width: 95.8%; height: 81%; border-radius: 5px; overflow: hidden; background: #0B0A10; opacity: 0; transition: opacity .6s ease; }
.v5y-pic { position: absolute; inset: 0; background-size: cover; background-position: center; }
.v5y-pic svg { width: 100%; height: 100%; display: block; }
.v5y-feet { position: absolute; left: 50%; bottom: -14px; width: 60px; margin-left: -30px; height: 14px; opacity: 0; transition: opacity .6s ease; }
.v5y-feet i { position: absolute; bottom: 0; width: 60px; height: 6px; border-radius: 3px; background: #2B2733; } .v5y-feet i:first-child { left: 26px; width: 8px; height: 14px; }
.v5y-hero.tv .v5y-cab { background: #1B1A22; height: 87%; border-radius: 10px; }
.v5y-hero.tv .v5y-scr, .v5y-hero.tv .v5y-feet { opacity: 1; } .v5y-hero.tv .v5y-wood { opacity: 0; }
.v5y-deck { position: absolute; inset: 0; transition: opacity .6s ease, transform .6s ease; }
.v5y-hero.tv .v5y-deck { opacity: 0; transform: scale(.94); pointer-events: none; }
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
.v5y-pp { width: 48px; height: 48px; flex: none; border: 0; border-radius: 24px; display: grid; place-items: center; color: #fff; background: #1B1730; box-shadow: 0 8px 18px -10px rgba(27,23,48,.8); cursor: pointer; transition: transform .18s ease; }
.v5y-pp:active, .v5y-rb:active { transform: scale(.94); }
.v5y-pp.sm { width: 44px; height: 44px; border-radius: 14px; }
.v5y-src span { height: 28px; display: inline-flex; align-items: center; gap: 6px; padding: 0 10px; border-radius: 14px; background: color-mix(in srgb, #1F64B8 12%, var(--surface)); color: #22508F; font-size: 12px; font-weight: 800; }
.v5y-src i { width: 6px; height: 6px; border-radius: 3px; background: #1F64B8; }
.v5y-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.v5y-tiles.one { grid-template-columns: minmax(0, 1fr); }
.v5y-tile { min-height: 56px; border: 0; border-radius: 16px; padding: 6px 10px; display: flex; align-items: center; gap: 10px; background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: background .3s ease, box-shadow .3s ease; }
.v5y-tile.tvt.on { background: color-mix(in srgb, #1F64B8 10%, var(--surface)); box-shadow: inset 0 0 0 1.5px color-mix(in srgb, #1F64B8 45%, transparent); }
.v5y-ti { width: 32px; height: 32px; flex: none; border-radius: 10px; background: var(--surface); display: grid; place-items: center; color: #1F64B8; }
.v5y-ti.v { color: #5B3FD0; }
.v5y-tt { flex: 1; min-width: 0; } .v5y-tt b { display: block; font-size: 14px; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .v5y-tt small { display: block; font-size: 11.5px; line-height: 15px; font-weight: 600; color: var(--muted); white-space: nowrap; }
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
.v5y-plan { position: relative; width: 330px; max-width: 100%; aspect-ratio: 330 / 264; margin: 0 auto; border-radius: 20px; overflow: hidden; background: color-mix(in srgb, var(--ink) 4%, var(--surface)); }
.v5y-plan svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.v5y-ring { fill: none; stroke: #8B6CFF; stroke-width: 1.6; opacity: 0; transform-box: fill-box; transform-origin: center; animation: v5yring 2.4s ease-out infinite; }
@keyframes v5yring { 0% { opacity: 0; transform: scale(.6) } 20% { opacity: .7 } 100% { opacity: 0; transform: scale(1) } }
.v5y-tags { position: absolute; right: 10px; top: 10px; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; pointer-events: none; }
.v5y-tag { padding: 3px 9px; border-radius: 10px; background: rgba(255,255,255,.92); color: #1B1730; font-size: 12px; font-weight: 800; box-shadow: 0 4px 12px -8px rgba(27,23,48,.4); }
.v5y-shape { border-radius: 18px; background: var(--surface-2); padding: 4px; display: flex; flex-direction: column; gap: 4px; }
.v5y-chips { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 2px; }
.v5y-chips button { height: 40px; border: 0; border-radius: 12px; background: transparent; color: var(--muted); font: inherit; font-size: 13px; font-weight: 800; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5y-chips button[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 2px 8px rgba(27,23,48,.1); }
.v5y-rng { display: flex; align-items: center; gap: 10px; padding: 0 8px 0 10px; min-height: 44px; }
.v5y-rng input { flex: 1; min-width: 0; accent-color: #6250d6; min-height: 32px; }
.v5y-rng b { width: 44px; text-align: right; font-family: var(--font-display); font-size: 18px; font-weight: 800; }
.v5y-flags { display: flex; gap: 8px; }
.v5y-flag { flex: 1; min-width: 0; min-height: 52px; border: 0; border-radius: 16px; padding: 6px 10px; display: flex; align-items: center; gap: 10px; background: var(--surface-2); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.v5y-flag b { display: block; font-size: 13px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .v5y-flag small { display: block; font-size: 11.5px; color: var(--muted); font-weight: 600; }
.v5y-bar { min-height: 56px; box-sizing: border-box; padding: 6px; border-radius: 18px; background: var(--surface-2); display: flex; align-items: center; gap: 10px; }
.v5y-bar > span { flex: 1; min-width: 0; } .v5y-bar b { display: block; font-size: 14.5px; line-height: 19px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .v5y-bar small { display: block; font-size: 12px; line-height: 16px; font-weight: 600; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.v5y-root button:focus-visible, .v5y-root select:focus-visible { outline: 2px solid #8B6CFF; outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .v5y-hero.spin .v5y-rec, .v5y-ring, .v5y-view, .v5y-drawer { animation: none; } .v5y-ring { opacity: .35; } .v5y-arm, .v5y-cab, .v5y-deck, .v5y-scr { transition: none; } }
`;

const en = {
  "Visning af lyden": "How to show the sound", Pladespiller: "Record player", Lydrummet: "The sound room", Tv: "TV", "Lyd via {name}": "Sound via {name}", "siden {time}": "since {time}", "på pause": "paused",
  Slukket: "Off", Stille: "Quiet", Tændt: "On", "Lydstyrke på {name}": "Volume on {name}", "{n} procent": "{n} percent", "Forrige nummer": "Previous track", "Næste nummer": "Next track", Pause: "Pause", Afspil: "Play",
  slukket: "off", stille: "quiet", "Hvad former du": "What you shape", Til: "On", Fra: "Off",
  "{name} er tændt. Tryk for at slukke": "{name} is on. Tap to turn it off", "{name} er slukket. Tryk for at tænde": "{name} is off. Tap to turn it on",
  "Indstillinger på {device}: {n}": "Settings on {device}: {n}", "{n} indstillinger": "{n} settings", "Indstillinger på {device}": "Settings on {device}", "{name} ned": "{name} down", "{name} op": "{name} up", Færre: "Fewer", "Alle {n}": "All {n}",
};

// Its own English texts also when drawn inside another module's page (hv-text.js own()).
layer = own("r5-lyd", layer);

export default { id: "r5-lyd", views: {}, acts, inputs, css, en, init: bindKnob };
