/* Hverdagsro – Køkkenskærmen, Fuld (0.76.0): the approved "Huset fylder 2" 1:1, for a screen with power to spare.

   The kitchen screen (hv-kokken.js) has two looks with the same cards, data and actions:
     Let   – kept light for a slow tablet (no blur, simple icons on the small cards); the default.
     Fuld  – the design as it was approved: glass, the real art on the cards (the appliance's own picture from
             Apparater, the record player from Musik, the cars by the charger from EV Planner, the dish on its plate as
             Middagsro draws it, the house plan from Sikkerhed) and the design's big cards (Musik with Afspiller,
             Højttalere and Udforsk, the cars with Smart and Lad nu, the routines of the day, the timer's ring …).
   Fuld is chosen with the app's address ?skaerm=koekken&udgave=fuld (kept on the device), see app.html.

   faces(ctx, card, H) gives a card its Fuld small and big face (the big one is drawn only when the card is big);
   H is the kitchen screen's own helpers (the weather, the timers, the meal plan …). CSS prefix kf-. */
import { esc, morph, startOfDay } from "./hv-core.js";
import { own } from "./hv-text.js";
import { svg } from "./hv-icons.js";
import { priceSlots, hourly, levelOf, priceUnit } from "./hv-cheap.js";
import { evCars, priceColor, setCar, carWeek, carSheet } from "./hv-energy.js";
import { status as applStatus, kindName } from "./hv-appliances.js";
import { boardModel, heroHtml, primaryButtons } from "./hv-appboard.js";
import { quickSpeakers, quickZone, kitchenSpeakers, kitchenJoin, kitchenSources, kitchenBrowse, kitchenPlay, kitchenThumb, kitchenQueue, kitchenSetZone, kitchenGroup, quickPlay, cover, speakerImg } from "./hv-music.js";
import { deck, position, mmss as dkTime } from "./hv-deck.js";
import { musicPop, partyButton } from "./hv-party-dj.js";
import { partyMode } from "./hv-party.js";
import { dinnerOn, mealsFor } from "./hv-lists.js";
import { quickFor, qaVisible, routineName } from "./hv-quick.js";
import { kitchenSecurity } from "./hv-security.js";
import { dishArt } from "./hv-dish.js";
import { cardRooms } from "./hv-hjemrum.js";
import { isoRoom } from "./hv-iso.js";

const pad = (n) => String(n).padStart(2, "0");
const cap = (s) => String(s || "").charAt(0).toUpperCase() + String(s || "").slice(1);
const F = { mt: "spil", src: null, path: [], urNew: false, ev: null, evWait: null, evCss: "", pop: null, pm: "spil", wk: 0, zone: null };

/* ------------------------------------------------------------------ pieces */
function ring(size, pct, col, sw = 10, inner = "", track = "rgba(255,255,255,.1)") {
  const r = (size - sw) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct || 0));
  return `<div class="kf-ring" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${sw}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${((c * p) / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>${inner}</div>`;
}
const btn = (label, icon, { kind = "soft", col = null, act = "", data = "", h = 48, w = 0 } = {}) =>
  `<button class="kf-btn ${kind}" style="height:${h}px;border-radius:${h / 2}px;${w ? `width:${w}px;padding:0;` : ""}${col ? `--bc:${col};` : ""}" ${act ? `data-act="${act}"` : ""} ${data}>${icon ? svg(icon) : ""}${esc(label)}</button>`;
const tag = (txt, bg, col, icon = "") => `<span class="kf-tag" style="background:${bg};color:${col}">${icon ? svg(icon) : ""}${esc(txt)}</span>`;
const at = (style, html) => `<div style="position:absolute;${style}">${html}</div>`;

/* A piece of Apparater's own art (the appliance's hero), framed on its middle, without its words. */
const CY = { washer: [128, 118], dryer: [140, 140], dish: [100, 100], oven: [132, 132] };
function art(hero, w, h, scale, cy, x, y, extra = "") {
  const sh = +(hero.match(/--sh:(\d+)px/)?.[1] || 230);
  const c = cy ?? sh * 0.55;
  return `<div class="kf-art" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;${extra}"><div style="position:absolute;left:${(w / 2 - 179 * scale).toFixed(1)}px;top:${(h / 2 - c * scale).toFixed(1)}px;width:358px;height:${sh}px;transform:scale(${scale});transform-origin:0 0">${hero}</div></div>`;
}
function applArt(ctx, a, w, h, scale, which, x, y, extra = "") {
  try {
    const m = boardModel(ctx, a);
    return art(heroHtml(ctx, a, m), w, h, scale, CY[a.kind]?.[which], x, y, extra);
  } catch (e) {
    return `<div class="kf-art kf-noart" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;${extra}">${svg(a.kind)}</div>`;
  }
}

/* The prices as Hverdagsro draws them: one bar an hour, coloured by price, the cheap hours marked, now a line. */
function priceBars(ctx, H, W, Hh, { labels = true, gap = 3, rad = 3, hi = null, lab = 12, cheap = "" } = {}) {
  const n = H.length, top = Math.max(...H.map((x) => x.p), 0.01), bw = (W - gap * (n - 1)) / n, base = labels ? 22 : 0;
  let s = `<div class="kf-bars" style="width:${W}px;height:${Hh}px">`;
  H.forEach((x, i) => {
    const h = Math.max(10, (x.p / top) * (Hh - base)), l = i * (bw + gap);
    s += `<i style="left:${l.toFixed(1)}px;bottom:${base}px;width:${bw.toFixed(1)}px;height:${h.toFixed(0)}px;border-radius:${rad}px ${rad}px 2px 2px;background:${priceColor(x.p)};animation-delay:${(i * 0.02).toFixed(2)}s"></i>`;
    if (labels && x.at.getHours() % 3 === 0) s += `<span style="left:${(l - 6).toFixed(0)}px;width:${(bw + 12).toFixed(0)}px;font-size:${lab}px">${pad(x.at.getHours())}</span>`;
  });
  if (hi) {
    const [a, b] = hi, x0 = a * (bw + gap) - 3, x1 = b * (bw + gap) - gap + 3;
    s += `<div class="kf-hi" style="left:${x0.toFixed(0)}px;width:${(x1 - x0).toFixed(0)}px;bottom:${labels ? 20 : 0}px"></div><span class="kf-hil" style="left:${(x0 + 8).toFixed(0)}px">${esc(cheap)}</span>`;
  }
  s += `<div class="kf-now" style="left:${(bw * 0.5 - 1).toFixed(0)}px;bottom:${labels ? 20 : 0}px"></div>`;
  return s + "</div>";
}
/* The cheapest run of four hours ahead. */
function cheapRun(H, len = 4) {
  let best = null;
  for (let i = 0; i + len <= H.length; i++) {
    const avg = H.slice(i, i + len).reduce((s, x) => s + x.p, 0) / len;
    if (!best || avg < best.avg) best = { i, avg };
  }
  return best;
}

/* ------------------------------------------------------------------ EV Planner's cars by the charger */
const EV_URL = "/ev_household_planner_static/ev-planner-insight.js";
function evModule(ctx, done) {
  if (F.ev) return F.ev;
  if (!(ctx.hass?.config?.components || []).includes("ev_household_planner")) return null;
  if (!F.evWait)
    F.evWait = import(/* @vite-ignore */ EV_URL)
      .then((m) => {
        if (typeof m.heroPicture === "function") F.ev = m;
        done?.();
      })
      .catch(() => (F.evWait = null));
  return null;
}
const season = (d = new Date()) => (d.getMonth() === 11 && d.getDate() <= 26 ? "xmas" : (d.getMonth() === 11 && d.getDate() === 31) || (d.getMonth() === 0 && d.getDate() === 1) ? "newyear" : null);
function evCarsHere(ctx) {
  let cars = [];
  try {
    cars = evCars(ctx);
  } catch (e) {
    cars = [];
  }
  return cars;
}
/* The picture's place on the card; the picture itself is drawn into it after the paint (paintEv), in its own
   shadow root with EV Planner's styles, as EV Planner does. */
function evBox(ctx, cars, w, x, y) {
  const list = cars.filter((c) => c.home !== false).slice(0, 2);
  const show = list.length ? list : cars.slice(0, 2);
  const key = JSON.stringify(show.map((c) => [c.key, c.raw?.settings?.body, c.raw?.settings?.paint, c.soc, c.connected === true || !!c.charging, c.color]));
  return `<div class="kf-evh" data-kf-ev="${esc(key)}" style="left:${x}px;top:${y}px;width:${w}px;height:${Math.round((w * 122) / 400)}px">${F.ev ? "" : `<span class="kf-evf">${show.map((c) => `<i style="--c:${c.color}">${svg("car")}</i>`).join("")}</span>`}</div>`;
}
export function paintEv(ctx, root, again) {
  const m = evModule(ctx, again);
  if (!m) return;
  for (const host of root.querySelectorAll("[data-kf-ev]")) {
    const key = host.dataset.kfEv;
    if (host.shadowRoot && host._kfKey === key) continue;
    let cars = [];
    try {
      cars = JSON.parse(key);
    } catch (e) {
      continue;
    }
    const sr = host.shadowRoot || host.attachShadow({ mode: "open" });
    host._kfKey = key;
    host.setAttribute("dark", "");
    const pic = m.heroPicture({
      cars: cars.map(([, body, paint, soc, plugged, color], i) => ({ body: ["mini", "sedan", "suv", "estate", "van"].includes(body) ? body : "sedan", paint: paint === "black" ? "black" : "white", level: Number(soc) || 0, floor: i, color, plugged })),
      season: season(),
      still: false,
      two: false,
    });
    sr.innerHTML = `<style>${m.INSIGHT_CSS || ""} :host { display: block; background: transparent !important; } svg { display: block; width: 100%; height: auto; }</style>${pic}`;
  }
}

/* ------------------------------------------------------------------ the cards */
const FACES = {};

FACES.strom = (ctx) => {
  const t = ctx.t;
  let slots = [];
  try {
    slots = priceSlots(ctx);
  } catch (e) {
    return null;
  }
  const H = hourly(slots, new Date(), 24).filter((x) => x.p != null);
  if (!H.length) return null;
  const { cur, unit } = priceUnit(ctx), p = H[0].p, lv = levelOf(p, H.map((x) => x.p));
  const max = H.reduce((a, b) => (b.p > a.p ? b : a)), run = cheapRun(H);
  const runTxt = run ? `${pad(H[run.i].at.getHours())}–${pad((H[run.i].at.getHours() + 4) % 24)}` : "";
  const word = { cheap: t("Billig"), mid: t("Mellem"), dear: t("Dyr") }[lv];
  const tone = { cheap: ["rgba(74,222,128,.16)", "#4ADE80"], mid: ["rgba(242,196,77,.16)", "#F2C44D"], dear: ["rgba(255,107,90,.16)", "#FF8A7A"] }[lv];
  return {
    small: `${at("left:12px;top:38px", priceBars(ctx, H, 108, 50, { labels: false, gap: 1.5, rad: 2 }))}<b class="kk-v num">${ctx.fmt.num(p, 2)}<small> ${esc(cur)}</small></b>`,
    big: () => {
      // what is planned in the cheap hours: the appliances that start later and the cars' next charge
      const plans = [];
      for (const a of ctx.data.appliances || []) {
        try {
          const m = boardModel(ctx, a);
          if (m.mode === "planned" && m.planStart) plans.push(btn(`${a.name || kindName(a.kind)} ${ctx.fmt.time(m.planStart)}`, a.kind, { kind: "tint", col: "#4ADE80", act: "kk-board", data: `data-id="${esc(a.id)}"`, h: 44 }));
        } catch (e) {
          /* no board for it */
        }
      }
      for (const c of evCarsHere(ctx)) if (c.plan?.start && new Date(c.plan.end || c.plan.start) > Date.now()) plans.push(btn(`${c.name} ${ctx.fmt.time(new Date(c.plan.start))}`, "car", { kind: "tint", col: c.color, act: "kk-car", data: `data-id="${esc(c.key)}"`, h: 44 }));
      return `${at("left:20px;top:0;display:flex;align-items:baseline;gap:8px", `<span class="kf-huge num">${ctx.fmt.num(p, 2)}</span><span class="kf-unit">${esc(unit)}</span><span class="kf-tag" style="margin-left:10px;background:${tone[0]};color:${tone[1]}">${esc(word)}</span>`)}
        ${at("left:20px;top:66px;font-size:16px;font-weight:700;color:#B4AECB;white-space:nowrap", `${run ? `<b style="color:#4ADE80">${esc(t("Billigst {from}", { from: runTxt }))}</b> · ${ctx.fmt.num(H[run.i].p, 2)} ${esc(cur)} · ` : ""}${esc(t("dyrest {from}", { from: `${pad(max.at.getHours())}–${pad((max.at.getHours() + 1) % 24)}` }))}`)}
        ${at("left:16px;top:98px", priceBars(ctx, H, 408, 132, { hi: run ? [run.i, run.i + 4] : null, cheap: t("Billigst") }))}
        ${plans.length ? at("left:16px;right:16px;bottom:14px;display:flex;gap:8px;overflow:hidden", plans.slice(0, 2).join("")) : ""}`;
    },
  };
};

function applList(ctx) {
  const list = (ctx.data.appliances || []).filter((a) => a?.entity && ["washer", "dryer", "dish", "oven", "airfryer", "coffee", "vacuum", "mower", "hob"].includes(a.kind));
  const rank = (a) => ({ run: 0, paused: 1, scheduled: 2, done: 3, ready: 4, error: 0 })[applStatus(ctx, a).key] ?? 9;
  return [...list].sort((x, y) => rank(x) - rank(y));
}
FACES.appl = (ctx) => {
  const t = ctx.t, L = applList(ctx);
  if (!L.length) return null;
  const a = L[0], s = applStatus(ctx, a);
  let m = null;
  try {
    m = boardModel(ctx, a);
  } catch (e) {
    m = null;
  }
  const fin = m?.finish || (m?.left != null ? new Date(Date.now() + m.left * 60e3) : null);
  const run = m && (m.mode === "run" || m.mode === "back" || m.mode === "paused");
  const small = run && fin ? ctx.fmt.time(fin) : m?.mode === "planned" && m.planStart ? ctx.fmt.time(m.planStart) : s.txt.length > 11 ? s.txt.split(" ").slice(-1)[0] : s.txt;
  return {
    small: `${applArt(ctx, a, 108, 60, 0.4, 0, 12, 34)}<b class="kk-v ${/^\d/.test(small) ? "num" : "t"}">${esc(small)}</b>`,
    big: () => {
      const col = "#5B9DFF";
      const eyebrow = (m?.progName || (m?.mode === "planned" ? t("Planlagt") : s.txt) || "").toUpperCase();
      const left = run && m.left != null ? `${m.left}<span class="kf-unit sm"> ${esc(t("min"))}</span>` : m?.mode === "planned" && m.planStart ? `<span class="num">${ctx.fmt.time(m.planStart)}</span>` : `<span style="font-size:34px">${esc(s.txt)}</span>`;
      const line = run && fin ? t("færdig {t}", { t: ctx.fmt.time(fin) }) : m?.mode === "planned" && m.planEnd ? t("færdig {t}", { t: ctx.fmt.time(m.planEnd) }) : "";
      let buttons = [];
      try {
        buttons = m ? primaryButtons(ctx, a, m).slice(0, 2) : [];
      } catch (e) {
        buttons = [];
      }
      const bh = buttons.map((b) => `<button class="kf-btn soft" style="height:44px;border-radius:22px" data-act="${esc(b.act)}" data-d="${esc(b.d || "")}" data-s="${esc(b.s || "")}" data-e="${esc(b.e || "")}"${b.x ? ` data-x="${esc(JSON.stringify(b.x))}"` : ""}${b.off || m?.offline ? " disabled" : ""}>${svg(b.icon)}${esc(b.t)}</button>`).join("");
      const others = L.slice(1, 4).map((x) => {
        const st = applStatus(ctx, x);
        let mm = null;
        try {
          mm = boardModel(ctx, x);
        } catch (e) {
          mm = null;
        }
        const on = mm && (mm.mode === "run" || mm.mode === "planned");
        const c = mm?.mode === "run" ? "#FFA15C" : "#B4AECB";
        const sub = mm?.mode === "planned" && mm.planStart ? ctx.fmt.time(mm.planStart) : mm?.mode === "run" && mm.finish ? ctx.fmt.time(mm.finish) : st.txt;
        return `<button class="kf-mini" data-act="kk-board" data-id="${esc(x.id)}"><span class="kf-mini-art" style="box-shadow:inset 0 0 0 3px ${c}66">${applArt(ctx, x, 52, 52, x.kind === "dish" ? 0.3 : x.kind === "oven" ? 0.25 : 0.4, 1, 0, 0)}</span><span><b>${esc(x.name || kindName(x.kind))}</b><small style="color:${on ? c : "#B4AECB"}">${esc(sub)}</small></span></button>`;
      });
      return `${applArt(ctx, a, 180, 206, 0.8, 1, 12, 0, "border-radius:20px")}
        ${at("left:208px;top:2px;width:220px", `<div class="kf-eyeb" style="color:#8FB8FF">${esc(eyebrow)}</div><div class="kf-num56">${left}</div>${line ? `<div class="kf-l">${esc(line)}</div>` : ""}${m?.progress != null ? `<div class="kf-prog"><i style="width:${m.progress}%;background:${col}"></i></div>` : ""}${bh ? `<div class="kf-brow">${bh}</div>` : ""}`)}
        ${others.length ? `<div class="kf-minis" style="grid-template-columns:repeat(${others.length},minmax(0,1fr))">${others.join("")}</div>` : ""}`;
    },
  };
};

/* Musik: the record player; big with Afspiller, Højttalere and Udforsk */
function musicLead(ctx) {
  let list = [];
  try {
    list = quickSpeakers(ctx);
  } catch (e) {
    return null;
  }
  if (!list.length) return null;
  let zone = null;
  try {
    zone = quickZone(ctx);
  } catch (e) {
    zone = null;
  }
  return list.find((x) => x.state === "playing") || list.find((x) => x.id === zone) || list[0];
}
function picOf(ctx, id) {
  const a = ctx.hass.states[id]?.attributes || {};
  const url = a.entity_picture ? (ctx.hass.hassUrl ? ctx.hass.hassUrl(a.entity_picture) : a.entity_picture) : "";
  const live = !Number(a.media_duration);
  return () => (url ? `<img class="cover" src="${esc(url)}" alt="">` : cover(`${a.media_title || ""}|${a.media_artist || ""}|${a.media_album_name || ""}`, live ? a.media_channel || "" : ""));
}
const MT = [["spil", "Afspiller", "play"], ["hojt", "Højttalere", "speaker"], ["udf", "Udforsk", "search"]];
FACES.musik = (ctx) => {
  const t = ctx.t;
  if (!ctx.on("music")) return null;
  const z = musicLead(ctx);
  if (!z) return null;
  const S = ctx.hass.states[z.id], a = S?.attributes || {}, play = S?.state === "playing";
  const active = play || S?.state === "paused";
  const dk = (w, x, y) => `<div class="kf-deck" style="left:${x}px;top:${y}px;width:${w}px">${deck(ctx, z.id, active ? picOf(ctx, z.id) : null)}</div>`;
  return {
    small: `${dk(76, 28, 34)}<b class="kk-v t">${esc(a.media_title || (play ? t("Spiller") : t("Stille")))}</b>`,
    open: (c) => openMusic(c),
    big: () => {
      const tabs = `<div class="kf-tabs">${MT.map(([k, l, i]) => `<button data-act="kf-mt" data-v="${k}" aria-pressed="${F.mt === k}">${svg(i)}${esc(t(l))}</button>`).join("")}</div>`;
      let pane = "";
      if (F.mt === "hojt") pane = speakersPane(ctx, z.id);
      else if (F.mt === "udf") pane = explorePane(ctx, z.id);
      else {
        const dur = Number(a.media_duration) || 0, pos = position(S);
        const vol = a.volume_level != null ? Math.round(a.volume_level * 100) : null;
        pane = `${dk(200, 16, 64)}${at(
          "left:232px;top:66px;width:192px",
          `<div class="kf-mtitle">${esc(a.media_title || t("Intet spiller"))}</div><div class="kf-msub">${esc([a.media_artist || a.media_channel, z.name].filter(Boolean).join(" · "))}</div>
          ${dur ? `<div class="kf-mbar"><i style="width:${((pos / dur) * 100).toFixed(1)}%"></i></div><div class="kf-mtime"><span>${dkTime(pos)}</span><span>${dkTime(dur)}</span></div>` : `<div style="height:31px"></div>`}
          <div class="kf-mctl"><button class="kf-round" data-act="kk-media" data-id="${esc(z.id)}" data-s="media_previous_track" aria-label="${esc(t("Forrige"))}">${svg("prev")}</button><button class="kf-round main" data-act="kk-media" data-id="${esc(z.id)}" data-s="media_play_pause" aria-label="${esc(play ? t("Pause") : t("Afspil"))}">${svg(play ? "pause" : "play")}</button><button class="kf-round" data-act="kk-media" data-id="${esc(z.id)}" data-s="media_next_track" aria-label="${esc(t("Næste"))}">${svg("next")}</button></div>
          ${vol != null ? `<label class="kf-vol">${svg("speaker")}<span class="kf-vt" style="--p:${vol}%"><input type="range" min="0" max="100" value="${vol}" data-in="kf-vol" data-id="${esc(z.id)}" aria-label="${esc(t("Lydstyrke"))}"></span><b class="num">${vol}</b></label>` : ""}`
        )}`;
      }
      return `${tabs}<div class="kf-pane" data-mt="${F.mt}">${pane}</div>`;
    },
  };
};
function speakersPane(ctx, lead) {
  const t = ctx.t;
  let L = [];
  try {
    L = kitchenSpeakers(ctx, lead);
  } catch (e) {
    L = [];
  }
  L.sort((a, b) => b.with - a.with || (b.state === "playing") - (a.state === "playing"));
  const rows = L.slice(0, 4).map((x) => {
    const sub = x.with && !x.lead ? t("Med i {name}", { name: ctx.name(lead) }) : x.state === "playing" ? [x.title, t("spiller")].filter(Boolean).join(" · ") : x.state === "paused" ? [t("Pause"), x.title].filter(Boolean).join(" · ") : t("Slukket");
    const on = x.with;
    return `<div class="kf-spk${on ? " on" : ""}"><span class="kf-spi">${svg(x.tv ? "tv" : "speaker")}</span><div class="kf-spn"><b>${esc(x.name)}</b><small>${esc(sub)}</small></div>
      ${x.vol != null ? `<label class="kf-vol sm">${svg("speaker")}<span class="kf-vt" style="--p:${x.vol}%"><input type="range" min="0" max="100" value="${x.vol}" data-in="kf-vol" data-id="${esc(x.id)}" aria-label="${esc(t("Lydstyrke {name}", { name: x.name }))}"></span><b class="num">${x.vol}</b></label>` : "<span></span>"}
      ${x.group && !x.lead ? `<button class="kf-sw${on ? " on" : ""}" data-act="kf-join" data-id="${esc(x.id)}" data-lead="${esc(lead)}" aria-pressed="${on}" aria-label="${esc(t("Spil med {name}", { name: ctx.name(lead) }))}"><i></i></button>` : `<span class="kf-sw${on ? " on" : ""} ro"><i></i></span>`}</div>`;
  });
  return `<div class="kf-spks">${rows.join("") || `<p class="kf-none">${esc(t("Ingen højttalere"))}</p>`}</div>`;
}
function explorePane(ctx, lead) {
  const t = ctx.t;
  let src = null;
  try {
    src = kitchenSources(ctx, lead);
  } catch (e) {
    src = [];
  }
  if (src === null) return `<p class="kf-none" style="top:110px">${esc(t("Henter …"))}</p>`;
  if (!src.length) return `<p class="kf-none" style="top:110px">${esc(t("Højttaleren kan ikke vise musik at vælge"))}</p>`;
  if (!F.src || !src.some((s) => s.media_content_id === F.src)) {
    F.src = src[0].media_content_id;
    F.path = [];
  }
  const cur = src.find((s) => s.media_content_id === F.src);
  const here = F.path.length ? F.path[F.path.length - 1] : { id: cur.media_content_id, type: cur.media_content_type };
  let kids = null;
  try {
    kids = cur.root && !F.path.length ? kitchenBrowse(ctx, lead, null) : kitchenBrowse(ctx, lead, here);
  } catch (e) {
    kids = [];
  }
  F.items = kids || [];
  const chips = `<div class="kf-chips">${F.path.length ? `<button class="kf-chip" data-act="kf-up">${svg("chev")}${esc(t("Tilbage"))}</button>` : ""}${src
    .slice(0, F.path.length ? 3 : 4)
    .map((s) => `<button class="kf-chip${s.media_content_id === F.src ? " on" : ""}" data-act="kf-src" data-id="${esc(s.media_content_id)}">${esc(s.title || "")}</button>`)
    .join("")}</div>`;
  const tiles =
    kids === null
      ? Array.from({ length: 6 }, () => `<span class="kf-tile skel"></span>`).join("")
      : kids
          .slice(0, 6)
          .map((c, i) => {
            const th = c.thumbnail ? `<img src="${esc(kitchenThumb(ctx, c.thumbnail))}" alt="" loading="lazy">` : cover(c.title || String(i), "");
            return `<button class="kf-tile" data-act="kf-item" data-i="${i}" data-lead="${esc(lead)}">${th}<b>${esc(c.title || "")}</b></button>`;
          })
          .join("");
  return `${chips}<div class="kf-tiles">${tiles || `<p class="kf-none">${esc(t("Intet her"))}</p>`}</div>`;
}

/* Biler: EV Planner's cars by the charger; big with each car's level, its plan and Smart / Lad nu */
FACES.biler = (ctx) => {
  const t = ctx.t, cars = evCarsHere(ctx);
  if (!cars.length) return null;
  const first = cars.find((c) => c.charging) || cars[0];
  return {
    small: `${evBox(ctx, cars, 108, 12, 48)}<b class="kk-v num">${first.soc ?? "–"}<small> %</small></b>`,
    open: (c) => openCars(c),
    big: () => {
      let h = evBox(ctx, cars, 408, 16, 0);
      cars.slice(0, 2).forEach((c, i) => {
        const y = 134 + i * 82, p = c.soc ?? 0;
        const pl = c.plan?.start && new Date(c.plan.end || c.plan.start) > Date.now() ? c.plan : null;
        const line = c.charging
          ? t("lader nu")
          : pl
            ? `${t("lader {from}–{to}", { from: ctx.fmt.time(new Date(pl.start)), to: pl.end ? ctx.fmt.time(new Date(pl.end)) : "" })}${pl.cost != null ? ` · ${ctx.fmt.num(pl.cost, 0)} kr` : ""}`
            : c.connected
              ? t("Tilsluttet")
              : c.home === false
                ? t("Ude")
                : t("ikke sat til");
        const mode = c.settings?.mode || "smart";
        const seg = c.vehicleId
          ? `<div class="kf-seg">${[["smart", "Smart"], ["charge_now", "Lad nu"]].map(([k, l]) => `<button data-act="kf-evmode" data-id="${esc(c.key)}" data-v="${k}" aria-pressed="${mode === k}">${esc(t(l))}</button>`).join("")}</div>`
          : "";
        h += `<div class="kf-car" style="top:${y}px"><button class="kf-carhit" data-act="kk-car" data-id="${esc(c.key)}" aria-label="${esc(c.name)}"></button>${ring(56, p, c.color, 6, `<div class="kf-rin num"><span>${c.soc ?? "–"}<small>%</small></span></div>`)}<div class="kf-carn"><b>${esc(c.name)}</b><small style="color:${c.charging || pl ? "#4ADE80" : "#B4AECB"}">${esc(line)}</small></div>${seg}</div>`;
      });
      return h;
    },
  };
};

/* I aften: the dish on its plate; big with the week's next days */
export function plate(name, size) {
  return dishArt(name || "").replace("<svg ", `<svg width="${size}" height="${size}" `);
}
export function mealDays(ctx, H) {
  const out = [];
  const st = ctx.load("kk:mr", () => ctx.hass.callWS({ type: "middagsro/state" }).catch(() => null), 10 * 60e3);
  const days = st?.latest_plan?.days || [];
  let meals = null;
  for (let i = 0; i < 5; i++) {
    const d = new Date(Date.now() + i * 864e5), iso = ctx.fmt.iso(d);
    const md = days.find((x) => x.date === iso);
    let title = md?.dish || "";
    if (!md) {
      try {
        meals ||= mealsFor(ctx);
        title = dinnerOn(meals, d)?.title || "";
      } catch (e) {
        title = "";
      }
    }
    out.push({ d, title: String(title).replace(/^\W+\s*/u, "").trim(), md });
  }
  return out;
}
FACES.mad = (ctx, card, H) => {
  const t = ctx.t;
  const days = mealDays(ctx, H), today = days[0];
  const title = today.title || card.title || "";
  if (!title) return null;
  const md = H.mrDay(ctx);
  const min = md?.total_minutes || null, rest = md?.type === "rester", steps = (md?.steps || []).length;
  return {
    small: `${at("left:38px;top:33px;width:56px;height:56px", `<div class="kf-float">${plate(title, 56)}</div>`)}<b class="kk-v t">${esc(title)}</b>`,
    open: (c) => openMeals(c, H),
    big: () => {
      const wk = days.slice(1, 5).map((x) => `<div class="kf-wk"><span>${plate(x.title, 38)}</span><small>${esc(ctx.fmt.day(x.d).slice(0, 3).toUpperCase())}</small></div>`).join("");
      return `${at("left:8px;top:-4px;width:196px;height:196px", `<div class="kf-float">${plate(title, 196)}</div>`)}
        ${at(
          "left:216px;top:2px;width:210px",
          `<div class="kf-eyeb" style="color:#FF8A80">${esc(`${t("I aften")} · ${cap(ctx.fmt.day(today.d)).slice(0, 3)} ${today.d.getDate()}.`.toUpperCase())}</div><div class="kf-dish">${esc(title)}</div>
          <div class="kf-tags">${min ? tag(t("{n} min", { n: min }), "rgba(255,255,255,.08)", "#F3F1FA", "clock") : ""}${rest ? tag(t("Rester"), "rgba(156,140,255,.18)", "#C9C0FF") : ""}${md?.servings ? tag(t("{n} pers.", { n: md.servings }), "rgba(255,255,255,.08)", "#F3F1FA") : ""}</div>
          ${steps ? `<button class="kf-btn white" style="height:46px;border-radius:23px;margin-top:14px" data-act="kk-cook">${svg("flame")}${esc(t("Lav opskriften"))}</button>` : ""}`
        )}
        <div class="kf-week">${wk}</div>`;
    },
  };
};

/* Næste: the routines of the day on a line, the next one ready to run */
function todaysRoutines(ctx) {
  const all = ctx.me ? quickFor(ctx, ctx.me) : ctx.data.quick || [];
  return all
    .filter((q) => q.cond && q.cond.kind !== "always" && Number.isFinite(+q.cond.from))
    .map((q) => ({ q, from: +q.cond.from }))
    .sort((a, b) => a.from - b.from);
}
FACES.rut = (ctx, card, H) => {
  const t = ctx.t, n = H.nextRoutine(ctx);
  if (!n) return null;
  const q = n.q, col = q.color || "#9C8CFF";
  const when = n.at != null ? `${pad(Math.floor(n.at))}.${pad(Math.round((n.at % 1) * 60))}` : t("Nu");
  return {
    small: `${at("left:38px;top:32px", ring(56, 62, col, 6, `<div class="kf-rin">${svg(q.icon || "homeout")}</div>`))}<b class="kk-v ${n.at != null ? "num" : "t"}">${esc(n.at != null ? when : routineName(q.label))}</b>`,
    big: () => {
      const day = todaysRoutines(ctx).slice(0, 4);
      const today = startOfDay(new Date());
      const L = day.length ? day : [{ q, from: n.at ?? new Date().getHours() }];
      const steps = L.map(({ q: r, from }) => {
        const lt = ctx.hass.states[r.entity]?.attributes?.last_triggered, ran = lt && new Date(lt) >= today ? new Date(lt) : null;
        const nx = r.id === q.id, c = r.color || "#9C8CFF";
        const tm = ran ? `${ctx.fmt.time(ran)} ✓` : `${pad(Math.floor(from))}.${pad(Math.round((from % 1) * 60))}`;
        return `<div class="kf-rs${nx ? " nx" : ""}${ran ? " done" : ""}" style="--c:${c}"><span>${svg(r.icon || "homeout")}</span><b>${esc(routineName(r.label))}</b><small>${esc(tm)}</small></div>`;
      }).join("");
      const mins = n.at != null ? Math.round(((n.at - (new Date().getHours() + new Date().getMinutes() / 60) + 24) % 24) * 60) : 0;
      const soon = n.at != null ? (mins >= 60 ? t("Om {h} t {m} min", { h: Math.floor(mins / 60), m: mins % 60 }) : t("Om {n} min", { n: mins })) : t("Nu");
      const desc = q.desc && !/^Kører\s/.test(q.desc) ? q.desc : "";
      return `<div class="kf-rline"></div><div class="kf-rsteps" style="grid-template-columns:repeat(${L.length},minmax(0,1fr))">${steps}</div>
        <div class="kf-rnext"><div class="kf-rnh"><div><div class="kf-eyeb" style="color:#8FB8FF">${esc(`${t("Næste")} · ${soon}`.toUpperCase())}</div><div class="kf-rnt">${esc(routineName(q.label))}${n.at != null ? ` ${esc(when)}` : ""}</div></div>${btn(t("Kør nu"), "play", { kind: "white", act: "kk-run", data: `data-id="${esc(q.id)}"`, h: 46 })}</div>${desc ? `<p class="kf-rdesc">${esc(desc)}</p>` : ""}</div>`;
    },
  };
};

/* Sikkerhed: the alarm and what is open; big with the plan, the camera and the latest event */
FACES.sik = (ctx) => {
  const t = ctx.t;
  if (!ctx.on("security")) return null;
  let S = null;
  try {
    S = own("security", kitchenSecurity)(ctx);
  } catch (e) {
    return null;
  }
  const L = S.look, open = S.n, armed = !!L?.armed, warn = open || S.unlD || S.smokeBad;
  return {
    small: `${at(
      "left:38px;top:32px;width:56px;height:56px",
      `<i class="kf-ping${warn ? " warn" : ""}"></i><span class="kf-shield${warn ? " warn" : ""}">${svg(armed ? "lock" : open ? "door" : "shield")}</span>${warn ? `<i class="kf-dot"></i>` : ""}`
    )}<b class="kk-v t">${esc(open ? t("{n} åben", { n: open }) : armed ? t("Tilkoblet") : t("Alt lukket"))}</b>`,
    big: () => {
      const head = open ? (open === 1 ? t("1 ting står åben") : t("{n} ting står åbne", { n: open })) : S.unlD ? t("{n} dør ulåst", { n: S.unlD }) : t("Alt er lukket");
      const chips = S.chips
        .slice(0, 2)
        .map((c) => `<span class="kf-chip2${c.bad ? " bad" : ""}">${svg(c.ic)}${esc(c.txt)}</span>`)
        .join("");
      const planBox = S.plan ? `<div class="kf-plan">${S.plan}</div>` : `<div class="kf-plan none">${svg("house")}</div>`;
      const cam = S.cam
        ? `<button class="kf-cam" data-act="sec-cam" data-id="${esc(S.cam.id)}">${S.cam.src ? `<img src="${esc(S.cam.src)}" alt="" loading="lazy" onerror="this.remove()">` : svg("camera")}<span><i></i>LIVE · ${esc(S.cam.name)}</span></button>`
        : "";
      const ev = S.ev ? `${esc(S.ev.text)} ${ctx.fmt.time(S.ev.when)}.` : "";
      const al = L
        ? armed
          ? btn(t("Frakobl"), "unlock", { kind: "white", act: "kk-alarm", h: 46 })
          : `${btn(t("Tilkobl hjemme"), "shield", { kind: "white", act: "kk-alarm", h: 46 })}${btn(t("Tilkobl ude"), "homeout", { act: "kk-alarm", h: 46 })}`
        : "";
      return `${at("left:16px;top:0;width:190px;height:150px", planBox)}
        ${at("left:222px;top:0;width:204px", `<div class="kf-eyeb" style="color:#B4AECB;letter-spacing:.08em">${esc((L ? L.label : t("Ingen alarm")).toUpperCase())}</div><div class="kf-shh">${esc(head)}</div><div class="kf-chips2">${chips}</div>`)}
        ${cam ? at("left:16px;top:164px;width:190px;height:70px", cam) : ""}
        ${ev || open ? at(`left:${cam ? 222 : 16}px;top:164px;width:${cam ? 204 : 410}px;font-size:13px;font-weight:700;color:#D7D2EA;line-height:1.4`, `${ev}${open && L && !armed ? ` ${esc(t("Luk den, før I tilkobler."))}` : ""}`) : ""}
        ${al ? at("left:16px;right:16px;top:246px;display:flex;gap:8px", al) : ""}`;
    },
  };
};

/* Rum: the small card shows the room you are in, drawn as on the room cards (the big card is the room cards) */
const ISO = { key: "", svg: "" };
FACES.rum = (ctx) => {
  let m = null;
  try {
    m = cardRooms(ctx);
  } catch (e) {
    m = null;
  }
  const c = m?.list?.find((x) => x.here) || m?.list?.find((x) => x.x?.lit) || m?.list?.[0];
  if (!c) return null;
  const key = `${c.id}|${c.x?.lit ? 1 : 0}|${Math.round((c.bri || 0) / 10)}|${Math.floor(Date.now() / 300e3)}`;
  if (ISO.key !== key) {
    ISO.key = key;
    try {
      ISO.svg = (isoRoom(ctx, c.room, { layer: "lys", w: 108, h: 62, prefix: "kfr", interactive: false, still: true, fit: "cover" })?.svg || "").replace(/\srole="img"(\saria-label="[^"]*")?/, "");
    } catch (e) {
      ISO.svg = "";
    }
  }
  if (!ISO.svg) return null;
  return { small: `<div class="kf-iso${c.x?.lit ? " lit" : ""}">${ISO.svg}</div><b class="kk-v num">${m.list.filter((x) => x.x?.lit).length}<small> ${esc(ctx.t("tændt"))}</small></b>` };
};

/* Kalender: today's and tomorrow's, each with the one it belongs to */
FACES.kal = (ctx) => {
  const t = ctx.t;
  if (!ctx.on("calendar")) return null;
  const cals = [...new Set([...(ctx.data.settings.calendars || []), ...ctx.members().map((m) => m.calendar)].filter(Boolean))];
  if (!cals.length) return null;
  const s = startOfDay(new Date()), ev = ctx.events(cals, s, new Date(+s + 2 * 864e5)) || [], now = Date.now();
  const list = ev.filter((e) => +e.end > now || (e.allDay && +startOfDay(e.start) === +s)).sort((a, b) => a.start - b.start);
  const who = (e) => ctx.members().find((m) => m.calendar === e.calendar) || null;
  const color = (e) => who(e)?.color || "#F98BC4";
  const first = list.find((e) => !e.allDay) || list[0];
  return {
    small: `${at("left:12px;top:36px;width:108px;display:flex;flex-direction:column;gap:5px", (list.length ? list.slice(0, 3) : [null]).map((e, i) => `<i class="kf-kb" style="width:${[92, 70, 54][i]}px;background:${e ? esc(color(e)) : "rgba(255,255,255,.12)"}"></i>`).join(""))}<b class="kk-v ${first && !first.allDay ? "num" : "t"}">${first ? esc(first.allDay ? t("I dag") : ctx.fmt.time(first.start)) : esc(t("Fri"))}</b>`,
    big: () =>
      list.length
        ? list
            .slice(0, 4)
            .map((e, i) => {
              const m = who(e), today = +startOfDay(e.start) === +s;
              const when = e.allDay ? (today ? t("Hele dagen") : t("I morgen")) : `${today ? "" : `${t("I morgen")} `}${ctx.fmt.time(e.start)}`;
              return `<div class="kf-ev" style="top:${i * 70}px"><span class="kf-evb" style="background:${esc(color(e))}"></span><div><small>${esc(when)}</small><b>${esc(e.title)}</b></div>${m ? `<span class="kf-av" style="background:${esc(m.color || "#F98BC4")}">${esc((m.name || "?").charAt(0).toUpperCase())}</span>` : ""}</div>`;
            })
            .join("")
        : `<p class="kf-none" style="top:40px">${esc(t("Intet i kalenderen i dag"))}</p>`,
  };
};

/* Regn: when it rains and how much; without rain the hours */
FACES.vejr = (ctx, card, H) => {
  const t = ctx.t, W = H.wxNow(ctx);
  if (!W) return null;
  const rw = H.rainWords(ctx, W), r = rw.r, h16 = W.hours.slice(0, 16), rain = h16.map((x) => x.precipitation || 0), hi = Math.max(1, ...rain);
  const sbars = `<div class="kf-rb" style="left:12px;top:34px;width:108px;height:52px">${h16.map((x, i) => `<i class="${rain[i] >= 0.1 ? "w" : ""}" style="height:${Math.max(3, (rain[i] / hi) * 48).toFixed(0)}px"></i>`).join("")}</div>`;
  return {
    small: `${sbars}${r ? `<b class="kk-v num">${pad(r.from.getHours())}<small>–${pad(r.to.getHours())}</small></b>` : `<b class="kk-v num">${H.deg(W.temp)}</b>`}`,
    big: () => {
      if (r) {
        const top = `${t("Regn {from}–{to}", { from: pad(r.from.getHours()), to: pad(r.to.getHours()) })}`;
        const sub = `${t("Mest kl. {h}", { h: pad(r.top.getHours()) })} · ${ctx.fmt.num(r.mm, r.mm < 10 ? 1 : 0)} mm`;
        const w = H.wear(ctx, W)[0];
        const bars = h16.map((x, i) => `<i class="${rain[i] >= 0.1 ? "w" : ""}" style="left:${18 + i * 25}px;height:${Math.max(4, (rain[i] / hi) * 120).toFixed(0)}px"></i>`).join("");
        const labs = h16
          .map((x, i) => (i % 4 === 0 ? `<span style="left:${12 + i * 25}px">${pad(new Date(x.datetime).getHours())}</span>` : ""))
          .join("");
        return `${at("left:22px;top:0;width:300px", `<div class="kf-wt">${esc(top)}</div><div class="kf-ws">${svg("drop")}${esc(sub)}</div>`)}${w ? `<span class="kf-tag" style="position:absolute;right:20px;top:6px;background:rgba(98,182,255,.16);color:#9AD0FF">${esc(w[1])}</span>` : ""}<div class="kf-wbars">${bars}${labs}</div>`;
      }
      const cols = W.hours
        .filter((x, i) => i % 2 === 0)
        .slice(0, 8)
        .map((x, i) => `<div class="kf-wh" style="left:${18 + i * 50}px"><small>${pad(new Date(x.datetime).getHours())}</small>${svg(H.icoOf(x.condition, x.datetime))}<b>${H.deg(x.temperature)}</b></div>`)
        .join("");
      const wind = W.a.wind_speed != null ? ` · ${Math.round(W.a.wind_speed)} ${esc(W.unit)}` : "";
      return `${at("left:22px;top:0;display:flex;align-items:center;gap:14px", `<span class="kf-wico">${svg(H.icoOf(W.cond, new Date()))}</span><div><div class="kf-huge sm num">${H.deg(W.temp)}</div><div class="kf-ws">${esc(t(H.WXT[W.cond] || "Vejret"))}${wind}</div></div>`)}${cols}`;
    },
  };
};

/* Køkkenur: the ring; +1 min, pause and a new timer */
FACES.ur = (ctx, card, H) => {
  const t = ctx.t, L = H.timers(), now = Date.now();
  const run = L.filter((x) => x.paused != null || x.end > now).sort((a, b) => (a.paused ?? a.end - now) - (b.paused ?? b.end - now)), done = L.filter((x) => x.paused == null && x.end <= now);
  const x = run[0];
  const leftS = (y) => (y.paused != null ? y.paused : Math.max(0, y.end - now)) / 1000;
  const pct = (y) => Math.min(100, (leftS(y) / Math.max(1, y.len)) * 100);
  const small = done.length
    ? `<span class="kk-ding" style="left:38px;top:32px">${svg("bell")}</span><b class="kk-v t">${esc(t("Færdig!"))}</b>`
    : `${at("left:38px;top:32px", ring(56, x ? pct(x) : 0, "#FFA15C", 6, `<div class="kf-rin">${svg("timer")}</div>`))}<b class="kk-v ${x ? "num" : "t"}"${x && x.paused == null ? ` data-kk-left="${x.end}"` : ""}>${x ? H.mmss(leftS(x)) : esc(t("Timer"))}</b>`;
  return {
    small,
    big: () => {
      if (done.length && !F.urNew)
        return `<div class="kf-urdone">${done.map((y) => `<button class="kk-urd" data-act="kk-tstop" data-id="${esc(y.id)}">${svg("bell")}<b>${esc(y.name || t("Timeren er færdig"))}</b><span>${esc(t("Stop"))}</span></button>`).join("")}</div>`;
      const inner = x ? `<div class="kf-urt"><b class="num"${x.paused == null ? ` data-kk-left="${x.end}"` : ""}>${H.mmss(leftS(x))}</b><small>${esc(x.name || (x.paused != null ? t("På pause") : t("Timer")))}</small></div>` : `<div class="kf-urt"><b class="num">0:00</b><small>${esc(t("Timer"))}</small></div>`;
      const side = F.urNew || !x
        ? `<div class="kf-urq">${[3, 5, 10, 15, 20, 30].map((m) => `<button class="kf-btn soft" style="height:46px;border-radius:16px" data-act="kf-tnew" data-m="${m}">${m} min</button>`).join("")}</div>`
        : `<div class="kf-urb">${btn("+ 1 min", "", { act: "kk-tadd", data: `data-id="${esc(x.id)}"`, h: 50, w: 150 })}${btn(x.paused != null ? t("Fortsæt") : t("Pause"), "", { act: "kf-tpause", data: `data-id="${esc(x.id)}"`, h: 50, w: 150 })}${btn(t("Ny timer"), "", { act: "kf-urnew", h: 50, w: 150 })}</div>`;
      return `${at("left:24px;top:0", ring(176, x ? pct(x) : 0, "#FFA15C", 12, inner))}${side}${run.length > 1 ? `<div class="kf-urmore">${run.slice(1, 3).map((y) => `<span><b class="num"${y.paused == null ? ` data-kk-left="${y.end}"` : ""}>${H.mmss(leftS(y))}</b> ${esc(y.name || t("Timer"))}</span>`).join("")}</div>` : ""}`;
    },
  };
};

/* Affald: the bins in their own colours */
const darker = (hex, f = 0.78) => {
  const m = String(hex || "").match(/^#?([0-9a-f]{6})$/i);
  if (!m) return "#3A463D";
  const n = parseInt(m[1], 16);
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map((v) => pad(Math.round(v * f).toString(16))).join("")}`;
};
function bin(col, w) {
  const c = /^#?[0-9a-f]{6}$/i.test(col || "") ? col : "#4F5D52", l = darker(c);
  return `<svg width="${w}" height="${Math.round(w * 1.2)}" viewBox="0 0 70 84" aria-hidden="true"><rect x="9" y="18" width="52" height="60" rx="8" fill="${c}"/><rect x="4" y="10" width="62" height="12" rx="5" fill="${l}"/><rect x="28" y="5" width="14" height="6" rx="3" fill="${l}"/><path d="M22 32v34M35 32v34M48 32v34" stroke="#000" stroke-opacity=".18" stroke-width="4" stroke-linecap="round"/><circle cx="18" cy="80" r="4" fill="#2A2540"/><circle cx="52" cy="80" r="4" fill="#2A2540"/></svg>`;
}
FACES.affald = (ctx) => {
  const t = ctx.t;
  let L = [];
  try {
    L = ctx.waste?.() || [];
  } catch (e) {
    L = [];
  }
  if (!L.length) return null;
  const when = (w) => (w.days === 0 ? t("i dag") : w.days === 1 ? t("i morgen") : w.days < 7 ? ctx.fmt.day(w.date) : ctx.fmt.date(w.date, { day: "numeric", month: "short" }));
  return {
    small: `${at("left:14px;top:34px;display:flex;gap:4px;align-items:flex-end", L.slice(0, 4).map((w, i) => `<span style="display:block;${i ? "opacity:.45" : ""}">${bin(w.color, i ? 18 : 22)}</span>`).join(""))}<b class="kk-v t">${esc(L[0].name)}</b>`,
    big: () =>
      `<div class="kf-bins" style="grid-template-columns:repeat(${Math.min(4, L.length)},84px)">${L.slice(0, 4)
        .map((w, i) => {
          const on = i === 0 && w.days <= 1;
          return `<div class="kf-bin${on ? " on" : ""}">${bin(w.color, on ? 72 : 58)}<b>${esc(w.name)}</b><small>${esc(when(w))}</small></div>`;
        })
        .join("")}</div>`,
  };
};


/* ------------------------------------------------------------------ the popups (0.77.0) */
/* A popup in the design's frame (the icon, the title and its line, tabs in the middle, Luk), drawn again on every paint
   of the kitchen screen while it is open. */
function openPop(ctx, key, { icon, col, title, sub, tabs = "", body }) {
  const t = ctx.t, still = !ctx.root.querySelector?.(".kk.full");
  const head = () => `<span class="kk-shi" style="--c:${col}">${svg(icon)}</span><div><h2>${esc(title())}</h2><small>${esc(sub())}</small></div>${tabs ? `<div class="kf-ptabs">${tabs()}</div>` : ""}<button class="kk-shx" data-close>${svg("x")}${esc(t("Luk"))}</button>`;
  const s = ctx.sheet(`<div class="kk-sh kf-pop kf-pop-${key}"><div class="kk-shh" id="kf-ph">${head()}</div><div class="kk-shb kf-pb" id="kf-pb">${body()}</div></div>`, {
    wide: true,
    cls: `kk-sheet kf-psheet${still ? " kl-still" : ""}`,
    onClose: () => (F.pop = null),
  });
  F.pop = { key, el: s.el, head, body, h: "", b: "" };
  paintEv(ctx, s.el);
}
export function fullPaint(ctx, morph) {
  const P = F.pop;
  if (!P || !P.el?.isConnected) return (F.pop = null);
  const pb = P.el.querySelector("#kf-pb"), ph = P.el.querySelector("#kf-ph");
  const focused = ctx.root.activeElement;
  if (focused?.matches?.("input") && P.el.contains(focused)) return;
  let h = "", b = "";
  try {
    h = P.head();
    b = P.body();
  } catch (e) {
    console.error("Hverdagsro:", e);
    return;
  }
  if (h !== P.h) morph(ph, (P.h = h));
  if (b !== P.b) morph(pb, (P.b = b));
}
/* 0.82.2: every second while Musik's popup is open: the song's time and bar move on (the popup is otherwise drawn
   only when Home Assistant changes something, so the time jumped), and the queue shows as soon as it has loaded. */
export function musicTick(ctx) {
  const P = F.pop;
  if (!P || P.key !== "musik" || !P.el?.isConnected) return;
  if (P.el.querySelector(".kf-qi.skel")) {
    const pb = P.el.querySelector("#kf-pb");
    let b = "";
    try {
      b = P.body();
    } catch (e) {
      b = "";
    }
    if (b && b !== P.b && !(ctx.root.activeElement?.matches?.("input") && P.el.contains(ctx.root.activeElement))) morph(pb, (P.b = b));
  }
  const z = popLead(ctx), S = z ? ctx.hass.states[z.id] : null, dur = Number(S?.attributes?.media_duration) || 0;
  if (!dur) return;
  const pos = position(S), bar = P.el.querySelector(".kfm-bar i"), tm = P.el.querySelector(".kfm-time span");
  if (bar) bar.style.width = `${((pos / dur) * 100).toFixed(1)}%`;
  if (tm) tm.textContent = dkTime(pos);
}
const repaint = (ctx, paint) => {
  if (F.pop) F.pop.b = F.pop.h = "";
  paint(ctx);
};

/* Musik: Afspiller (the record player, the speakers to play in and the queue), Højttalere and Udforsk */
const PM = [["spil", "Afspiller", "play"], ["hojt", "Højttalere", "speaker"], ["udf", "Udforsk", "search"]];
function popLead(ctx) {
  let list = [];
  try {
    list = quickSpeakers(ctx);
  } catch (e) {
    list = [];
  }
  // 0.82.0: any speaker picked in Højttalere can be the one controlled, also one that isn't in the row (a TV)
  const st = F.zone && !list.some((x) => x.id === F.zone) ? ctx.hass.states[F.zone] : null;
  return list.find((x) => x.id === F.zone) || (st ? { id: F.zone, name: ctx.name(F.zone) } : null) || musicLead(ctx);
}
export function openMusic(ctx, zone = null) {
  const t = ctx.t;
  F.zone = zone || musicLead(ctx)?.id || null;
  openPop(ctx, "musik", {
    icon: "music",
    col: "#FFA15C",
    title: () => t("Musik"),
    sub: () => {
      const z = popLead(ctx), a = z ? ctx.hass.states[z.id]?.attributes || {} : {};
      return [z?.name, a.media_artist || a.media_album_name || a.media_channel].filter(Boolean).join(" · ");
    },
    tabs: () => PM.map(([k, l, i]) => `<button data-act="kf-pm" data-v="${k}" aria-pressed="${F.pm === k}">${svg(i)}${esc(t(l))}</button>`).join("") + partyButton(ctx, "kf-party"),
    body: () => {
      const z = popLead(ctx);
      if (!z) return `<p class="kf-pnone">${esc(t("Ingen højttalere"))}</p>`;
      return F.pm === "hojt" ? popSpeakers(ctx, z) : F.pm === "udf" ? popExplore(ctx, z) : popPlayer(ctx, z);
    },
  });
}
function popPlayer(ctx, z) {
  const t = ctx.t, S = ctx.hass.states[z.id], a = S?.attributes || {}, play = S?.state === "playing", active = play || S?.state === "paused";
  const dur = Number(a.media_duration) || 0, pos = position(S), vol = a.volume_level != null ? Math.round(a.volume_level * 100) : null;
  const L = `data-lead="${esc(z.id)}"`;
  let zones = [];
  try {
    zones = quickSpeakers(ctx);
  } catch (e) {
    zones = [];
  }
  // 0.80.1: every speaker as on the phone (picture, name, what it plays), one picked to control; a pause on each
  const zb = zones.map((x) => {
    const st = ctx.hass.states[x.id], on = x.id === z.id, pl = st?.state === "playing", pa = st?.state === "paused";
    const what = pl ? x.title || t("spiller") : pa ? `${t("På pause")}${x.title ? " · " + x.title : ""}` : t("Klar");
    return `<div class="kf-zc${on ? " on" : ""}${pl ? " pl" : ""}"><button class="kf-zcb" data-act="kf-zone" data-id="${esc(x.id)}" aria-pressed="${on}"><span class="kf-zcp dk-well">${speakerImg(ctx, x.id)}</span><span class="kf-zct"><b>${esc(x.name)}</b><small>${esc(what)}</small></span></button>${pl || pa ? `<button class="kf-zcpp" data-act="mu-play" data-lead="${esc(x.id)}" aria-label="${esc(t(pl ? "Pause" : "Afspil"))}">${svg(pl ? "pause" : "play")}</button>` : ""}</div>`;
  }).join("");
  const all = zones.length > 1 ? `<button class="kf-zb" data-act="mu-all">${svg("speaker")}<b>${esc(t("Hele huset"))}</b></button>` : "";
  let q = [];
  try {
    q = kitchenQueue(ctx, z.id);
  } catch (e) {
    q = [];
  }
  const qh = q === null ? Array.from({ length: 4 }, () => `<span class="kf-qi skel"></span>`).join("") : (q || []).map((x) => `<button class="kf-qi" ${x.sonos && x.pos != null ? `data-act="mu-qplay" data-id="${x.pos}"` : "data-act=\"mu-next\""} ${L}><span class="kf-qc">${x.cover}</span><span><b>${esc(x.title)}</b><small>${esc(x.artist)}</small></span></button>`).join("");
  // 0.91.0: party mode: the DJ desk and the queue under it (hv-party-dj.js)
  if (partyMode(ctx)) return musicPop(ctx, z.id, qh);
  // 0.82.0: the speaker to control is picked at the top; the record player and its controls below, the queue under them
  return `<div class="kfm2"><div class="kfm-zs kf-zs" role="group" aria-label="${esc(t("Højttalere"))}">${zb}${all}</div>
    <div class="kfm-main"><div class="kfm-deck">${deck(ctx, z.id, active ? picOf(ctx, z.id) : null)}</div><div class="kfm-side">
      <div class="kfm-title">${esc(a.media_title || t("Intet spiller"))}</div><div class="kfm-sub">${esc([a.media_artist || a.media_channel, a.media_album_name].filter(Boolean).join(" · "))}</div>
      ${dur ? `<div class="kfm-bar"><i style="width:${((pos / dur) * 100).toFixed(1)}%"></i></div><div class="kfm-time"><span>${dkTime(pos)}</span><span>${dkTime(dur)}</span></div>` : ""}
      <div class="kfm-ctl"><button class="kf-round" data-act="mu-shuffle" ${L} aria-label="${esc(t("Bland"))}"${a.shuffle ? ' aria-pressed="true"' : ""}>${svg("shuffle")}</button><button class="kf-round" data-act="mu-prev" ${L} aria-label="${esc(t("Forrige"))}">${svg("prev")}</button><button class="kf-round main" data-act="mu-play" ${L} aria-label="${esc(play ? t("Pause") : t("Afspil"))}">${svg(play ? "pause" : "play")}</button><button class="kf-round" data-act="mu-next" ${L} aria-label="${esc(t("Næste"))}">${svg("next")}</button><button class="kf-round" data-act="mu-repeat" ${L} aria-label="${esc(t("Gentag"))}"${a.repeat && a.repeat !== "off" ? ' aria-pressed="true"' : ""}>${svg("repeat")}</button></div>
      ${vol != null ? `<label class="kf-vol big">${svg("speaker")}<span class="kf-vt" style="--p:${vol}%"><input type="range" min="0" max="100" value="${vol}" data-in="kf-vol" data-id="${esc(z.id)}" aria-label="${esc(t("Lydstyrke"))}"></span><b class="num">${vol}</b></label>` : ""}
      <h3 class="kfm-qh">${esc(t("Næste i køen"))}</h3><div class="kfm-q">${qh || `<p class="kf-pnone sm">${esc(t("Køen er tom."))}</p>`}</div>
    </div></div></div>`;
}
function popSpeakers(ctx, z) {
  const t = ctx.t;
  let L = [];
  try {
    L = kitchenSpeakers(ctx, z.id);
  } catch (e) {
    L = [];
  }
  L.sort((a, b) => b.with - a.with || (b.state === "playing") - (a.state === "playing"));
  const cards = L.slice(0, 6).map((x) => {
    const on = x.with, pl = x.state === "playing";
    const sub = on && !x.lead ? t("Med i {name}", { name: z.name }) : pl ? [x.title, t("spiller")].filter(Boolean).join(" · ") : x.state === "paused" ? [t("Pause"), x.title].filter(Boolean).join(" · ") : t("Slukket");
    const cur = x.id === z.id;
    return `<div class="kfs-c${on ? " on" : ""}${cur ? " cur" : ""}"><div class="kfs-h"><button class="kfs-pick" data-act="kf-zone" data-id="${esc(x.id)}" aria-pressed="${cur}" aria-label="${esc(t("Styr {name}", { name: x.name }))}"><span class="kfs-pic dk-well">${x.pic}</span><div><b>${svg(x.tv ? "tv" : "speaker")}${esc(x.name)}</b><small>${esc(cur ? t("Du styrer den") : sub)}</small></div></button><button class="kf-round${pl ? " main" : ""}" data-act="mu-spk" data-id="${esc(x.id)}" aria-label="${esc(pl ? t("Pause i {name}", { name: x.name }) : t("Afspil i {name}", { name: x.name }))}">${svg(pl ? "pause" : "play")}</button></div>
      <div class="kfs-f">${x.vol != null ? `<label class="kf-vol">${svg("speaker")}<span class="kf-vt" style="--p:${x.vol}%"><input type="range" min="0" max="100" value="${x.vol}" data-in="kf-vol" data-id="${esc(x.id)}" aria-label="${esc(t("Lydstyrke {name}", { name: x.name }))}"></span><b class="num">${x.vol}</b></label>` : "<span></span>"}
      ${x.group && !x.lead && !cur ? `<button class="kfs-lock${on ? " on" : ""}" data-act="kf-join" data-id="${esc(x.id)}" data-lead="${esc(z.id)}" aria-pressed="${on}" aria-label="${esc(t("Spil med {name}", { name: z.name }))}">${svg(on ? "lock" : "unlock")}${esc(t("Grupper"))}</button>` : ""}</div></div>`;
  });
  return `<div class="kfs">${cards.join("") || `<p class="kf-pnone">${esc(t("Ingen højttalere"))}</p>`}</div><div class="kfs-b"><button class="kf-btn white" style="height:60px;border-radius:20px;font-size:18px" data-act="mu-all">${svg("link")}${esc(t("Saml hele huset"))}</button></div>`;
}
/* 0.85.1: a search in all of Spotify at the top of Udforsk (the account of the chosen source, else the first one),
   as on the Musik page. The hits are drawn straight into #kfx-res while the field has the focus; a tap plays. */
const SQ = { q: "", kind: "track", accs: null, res: {}, T: null };
const SQ_KINDS = [["track", "Numre", "tracks"], ["artist", "Kunstnere", "artists"], ["album", "Albums", "albums"], ["playlist", "Playlister", "playlists"], ["show", "Podcasts", "shows"]];
function sqAccount(ctx) {
  const m = /^spotify:\/\/([^/]+)/.exec(F.src || "");
  if (m && (SQ.accs || []).some((a) => a.id === m[1])) return m[1];
  if (SQ.accs === null) {
    SQ.accs = [];
    ctx.hass
      .callWS({ type: "hverdagsro/spotify/accounts" })
      .then((r) => {
        SQ.accs = r?.accounts || [];
        sqPaint(ctx);
      })
      .catch(() => (SQ.accs = []));
    return undefined;
  }
  return m && SQ.accs.some((a) => a.id === m[1]) ? m[1] : SQ.accs[0]?.id || null;
}
function sqResults(ctx, z) {
  const t = ctx.t, acc = sqAccount(ctx), q = SQ.q.trim();
  if (acc === undefined) return `<p class="kf-pnone sm">${esc(t("Henter …"))}</p>`;
  if (!acc) return `<p class="kf-pnone sm">${esc(t("Der er ingen Spotify-konto at søge i"))}</p>`;
  const key = `${acc}|${q.toLowerCase()}`, R = SQ.res[key];
  if (!R) {
    SQ.res[key] = { wait: true };
    ctx.hass
      .callWS({ type: "hverdagsro/spotify/search", account: acc, query: q })
      .then((r) => (SQ.res[key] = r || {}))
      .catch((e) => (SQ.res[key] = { error: e?.message || String(e) }))
      .finally(() => sqPaint(ctx));
  }
  if (!R || R.wait) return `<div class="kfx-grid">${Array.from({ length: 6 }, () => `<span class="kfx-t skel"></span>`).join("")}</div>`;
  if (R.error) return `<p class="kf-pnone sm">${esc(t("Spotify svarer ikke: {error}", { error: R.error }))}</p>`;
  const have = SQ_KINDS.filter(([, , f]) => (R[f] || []).length);
  if (!have.length) return `<p class="kf-pnone sm">${esc(t("Intet fundet."))}</p>`;
  if (!have.some(([k]) => k === SQ.kind)) SQ.kind = have[0][0];
  const list = (R[SQ_KINDS.find(([k]) => k === SQ.kind)[2]] || []).slice(0, 12);
  SQ.items = list;
  SQ.acc = acc;
  const chips = `<div class="kfx-chips">${have.map(([k, l]) => `<button class="kf-chip${k === SQ.kind ? " on" : ""}" data-act="kf-qk" data-id="${k}" aria-pressed="${k === SQ.kind}">${esc(t(l))}</button>`).join("")}</div>`;
  const tiles = list
    .map((it, i) => {
      const pic = it.image ? `<img src="${esc(it.image)}" alt="" loading="lazy">` : cover(it.uri || it.name || String(i), "");
      const sub = it.kind === "artist" ? t("Kunstner") : it.sub || "";
      return `<button class="kfx-t${it.kind === "artist" ? " art" : ""}" data-act="kf-qplay" data-i="${i}" data-lead="${esc(z.id)}"><span class="kfx-c">${pic}</span><b>${esc(it.name || "")}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</button>`;
    })
    .join("");
  return `${chips}<div class="kfx-grid">${tiles}</div>`;
}
function sqPaint(ctx) {
  const P = F.pop;
  if (!P || P.key !== "musik" || !P.el?.isConnected) return;
  const box = P.el.querySelector("#kfx-res"), z = popLead(ctx);
  if (!box || !z || SQ.q.trim().length < 2) return;
  morph(box, sqResults(ctx, z));
}

function popExplore(ctx, z) {
  const t = ctx.t;
  const searching = SQ.q.trim().length >= 2;
  const field = `<label class="kfx-q">${svg("search")}<input type="search" data-in="kf-q" value="${esc(SQ.q)}" placeholder="${esc(t("Søg i Spotify"))}" autocomplete="off" enterkeyhint="search" aria-label="${esc(t("Søg i Spotify"))}">${
    SQ.q ? `<button data-act="kf-qx" aria-label="${esc(t("Ryd"))}">${svg("x")}</button>` : ""
  }</label>`;
  if (searching) {
    const S = ctx.hass.states[z.id], a = S?.attributes || {}, play = S?.state === "playing";
    return `${field}<div id="kfx-res">${sqResults(ctx, z)}</div>${popExploreMini(ctx, z, a, play)}`;
  }
  return field + popExploreBrowse(ctx, z);
}
function popExploreMini(ctx, z, a, play) {
  const t = ctx.t;
  return a.media_title ? `<div class="kfx-mini"><span class="kf-qc">${picOf(ctx, z.id)()}</span><div><b>${esc(a.media_title)}</b><small>${esc(t("Spiller i {name}", { name: z.name }))}</small></div><button class="kf-round main" data-act="mu-play" data-lead="${esc(z.id)}" aria-label="${esc(play ? t("Pause") : t("Afspil"))}">${svg(play ? "pause" : "play")}</button></div>` : "";
}
function popExploreBrowse(ctx, z) {
  const t = ctx.t;
  let src = null;
  try {
    src = kitchenSources(ctx, z.id);
  } catch (e) {
    src = [];
  }
  if (src === null) return `<p class="kf-pnone">${esc(t("Henter …"))}</p>`;
  if (!src.length) return `<p class="kf-pnone">${esc(t("Højttaleren kan ikke vise musik at vælge"))}</p>`;
  if (!F.src || !src.some((x) => x.media_content_id === F.src)) {
    F.src = src[0].media_content_id;
    F.path = [];
  }
  const cur = src.find((x) => x.media_content_id === F.src);
  const here = F.path.length ? F.path[F.path.length - 1] : { id: cur.media_content_id, type: cur.media_content_type };
  let kids = null;
  try {
    kids = cur.root && !F.path.length ? kitchenBrowse(ctx, z.id, null) : kitchenBrowse(ctx, z.id, here);
  } catch (e) {
    kids = [];
  }
  F.items = kids || [];
  const chips = `<div class="kfx-chips">${F.path.length ? `<button class="kf-chip" data-act="kf-up">${svg("chev")}${esc(t("Tilbage"))}</button>` : ""}${src.map((x) => `<button class="kf-chip big${x.media_content_id === F.src ? " on" : ""}" data-act="kf-src" data-id="${esc(x.media_content_id)}">${esc(x.title || "")}</button>`).join("")}</div>`;
  const tiles = kids === null ? Array.from({ length: 12 }, () => `<span class="kfx-t skel"></span>`).join("") : kids.slice(0, 12).map((c, i) => `<button class="kfx-t" data-act="kf-item" data-i="${i}" data-lead="${esc(z.id)}"><span class="kfx-c">${c.thumbnail ? `<img src="${esc(kitchenThumb(ctx, c.thumbnail))}" alt="" loading="lazy">` : cover(c.title || String(i), "")}</span><b>${esc(c.title || "")}</b></button>`).join("");
  const S = ctx.hass.states[z.id], a = S?.attributes || {}, play = S?.state === "playing";
  const mini = popExploreMini(ctx, z, a, play);
  return `${chips}<div class="kfx-grid">${tiles || `<p class="kf-pnone sm">${esc(t("Intet her"))}</p>`}</div>${mini}`;
}

/* Biler: I aften (the cars by the charger, tonight's charge, the next day's prices) and Bilernes uge */
export function openCars(ctx) {
  const t = ctx.t;
  F.wk = 0;
  openPop(ctx, "biler", {
    icon: "car",
    col: "#4ADE80",
    title: () => t("Biler"),
    sub: () => "EV Planner",
    body: () => {
      const cars = evCarsHere(ctx);
      if (!cars.length) return `<p class="kf-pnone">${esc(t("Ingen biler"))}</p>`;
      return `<div class="kfb">${carsTonight(ctx, cars)}${carsWeek(ctx, cars)}</div>`;
    },
  });
}
function carsTonight(ctx, cars) {
  const t = ctx.t, now = Date.now();
  const planOf = (c) => (c.plan?.start && new Date(c.plan.end || c.plan.start) > now ? c.plan : null);
  const first = cars.find((c) => c.charging) || cars.find(planOf);
  const hm = (d) => ctx.fmt.time(new Date(d));
  const head = first
    ? first.charging
      ? t("{name} lader nu.", { name: first.name })
      : t("{name} lader {from}–{to}.", { name: first.name, from: hm(planOf(first).start), to: planOf(first).end ? hm(planOf(first).end) : "" })
    : t("Ingen bil skal lade i aften.");
  const rest = cars.filter((c) => c !== first && !planOf(c) && !c.charging).map((c) => t("{name} skal ikke lade i nat.", { name: c.name }));
  const sub = [first?.target != null ? t("Så har den {n} %.", { n: Math.round(first.target) }) : "", ...rest].filter(Boolean).join(" ");
  let H = [];
  try {
    H = hourly(priceSlots(ctx), new Date(), 24).filter((x) => x.p != null);
  } catch (e) {
    H = [];
  }
  const { cur } = H.length ? priceUnit(ctx) : { cur: "kr" };
  const night = H.filter((x) => x.at.getHours() >= 22 || x.at.getHours() < 6);
  const nightP = night.length ? night.reduce((s, x) => s + x.p, 0) / night.length : null;
  const run = H.length >= 4 ? cheapRun(H) : null;
  const tiles = cars.slice(0, 2).map((c) => {
    const pl = planOf(c);
    const line = c.charging ? t("lader nu") : pl ? `${t("lader {from}–{to}", { from: hm(pl.start), to: pl.end ? hm(pl.end) : "" })}${pl.cost != null ? ` · ${ctx.fmt.num(pl.cost, 0)} kr.` : ""}` : c.deadline ? t("klar kl. {t}", { t: hm(c.deadline) }) : c.connected ? t("Tilsluttet") : t("ikke sat til");
    return `<button class="kfb-car" style="--c:${c.color}" data-act="kk-car" data-id="${esc(c.key)}"><span class="kfb-cn"><b>${esc(c.name)}</b>${svg("chev")}</span><b class="kfb-cp num">${c.soc ?? "–"} %</b><small class="${c.charging || pl ? "ok" : ""}">${esc(line)}</small></button>`;
  }).join("");
  const top = H.length ? Math.max(...H.map((x) => x.p), 0.01) : 1;
  const bars = H.map((x, i) => `<i style="height:${Math.max(6, (x.p / top) * 44).toFixed(0)}px;background:${priceColor(x.p)}"${i === 0 ? ' class="now"' : ""}></i>`).join("");
  return `<section class="kfb-tn"><div class="kfb-th"><span class="kfb-moon">${svg("moon")}</span><div><b>${esc(t("I aften"))}</b><small>${esc(`${ctx.fmt.day(new Date())} ${new Date().getDate()}.${new Date().getMonth() + 1}`)}</small></div>${nightP != null ? `<span class="kfb-np"><b class="num">${ctx.fmt.num(nightP, 2)} ${esc(cur)}</b><small>${esc(t("nattens pris"))}</small></span>` : ""}</div>
    <h3>${esc(head)}</h3>${sub ? `<p>${esc(sub)}</p>` : ""}
    <div class="kfb-pic">${evBox(ctx, cars, 520, 0, 0)}</div>
    <div class="kfb-cars">${tiles}</div>
    ${H.length ? `<div class="kfb-pr"><div><span>${esc(t("Det næste døgns priser"))}</span>${run ? `<span>${esc(t("billigst {from}", { from: `${pad(H[run.i].at.getHours())}–${pad((H[run.i].at.getHours() + 4) % 24)}` }))} · ${ctx.fmt.num(H[run.i].p, 2)} ${esc(cur)}</span>` : ""}</div><div class="kfb-bars">${bars}</div></div>` : ""}</section>`;
}
function carsWeek(ctx, cars) {
  const t = ctx.t;
  const W = cars.slice(0, 3).map((c) => {
    let days = [];
    try {
      days = carWeek(ctx, c);
    } catch (e) {
      days = [];
    }
    const s = c.raw?.settings || {};
    const tgt = (x) => (x.fixed != null ? Math.round(x.fixed) : Math.round(Number(s.target_soc) || Number(c.target) || 80));
    return { c, days, tgt };
  }).filter((x) => x.days.length);
  if (!W.length) return `<section class="kfb-wk"><div class="kfb-wh"><i></i><b>${esc(t("Bilernes uge"))}</b></div><p class="kf-pnone sm">${esc(t("EV Planner har ikke en uge for bilerne endnu."))}</p></section>`;
  const days = W[0].days, sel = Math.min(F.wk, days.length - 1);
  const DN = ["Søn", "Man", "Tir", "Ons", "Tor", "Fre", "Lør"];
  const tabs = days.map((x, i) => `<button class="kfb-dt${i === sel ? " on" : ""}" data-act="kf-wk" data-i="${i}"><b>${esc(t(DN[x.d.getDay()]))}</b><small>${x.d.getDate()}</small></button>`).join("");
  // the chart: the days as columns, each car's target as a line through the days, the prices as a line, now marked
  const CW = 500, CH = 160, cx = (i) => ((i + 0.5) / days.length) * CW, cy = (p) => CH - 14 - (p / 100) * (CH - 34);
  let H = [];
  try {
    H = hourly(priceSlots(ctx), startOfDay(new Date()), 48).filter((x) => x.p != null);
  } catch (e) {
    H = [];
  }
  const hx = (d) => ((d - startOfDay(new Date())) / (days.length * 864e5)) * CW;
  const top = H.length ? Math.max(...H.map((x) => x.p), 0.01) : 1;
  const price = H.length ? `<polyline class="kfb-pl" points="${H.map((x) => `${hx(x.at).toFixed(1)},${(8 + (1 - x.p / top) * 60).toFixed(1)}`).join(" ")}"/>` : "";
  const lines = W.map(({ c, days: dd, tgt }) => {
    const pts = dd.map((x, i) => [cx(i), cy(x.time ? tgt(x) : 0)]);
    return `<polyline points="${pts.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="${c.color}" stroke-width="3"/>${pts.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="#1B1730" stroke="${c.color}" stroke-width="2.5"/>`).join("")}`;
  }).join("");
  const cols = days.map((x, i) => `<rect x="${((i / days.length) * CW).toFixed(1)}" y="0" width="${(CW / days.length).toFixed(1)}" height="${CH}" fill="${i === sel ? "rgba(255,255,255,.07)" : i % 2 ? "rgba(255,255,255,.025)" : "transparent"}"/>`).join("");
  const nx = hx(new Date());
  const chart = `<svg class="kfb-ch" viewBox="0 0 ${CW} ${CH}" preserveAspectRatio="none" aria-hidden="true">${cols}<line x1="0" x2="${CW}" y1="${cy(0)}" y2="${cy(0)}" class="kfb-zero"/>${price}${lines}<line x1="${nx.toFixed(1)}" x2="${nx.toFixed(1)}" y1="0" y2="${CH}" class="kfb-now"/></svg>`;
  const legend = `<span><i class="pr"></i>${esc(t("Pris"))}</span>${W.map(({ c }) => `<span><i style="background:${c.color}"></i>${esc(c.name)}</span>`).join("")}`;
  const rows = W.map(({ c, days: dd, tgt }) => `<div class="kfb-row"><button class="kfb-rn" data-act="kk-car" data-id="${esc(c.key)}"><i style="background:${c.color}"></i><b>${esc(c.name)}</b>${svg("chev")}</button><div class="kfb-cells">${dd.map((x, i) => `<button class="kfb-cell${i === sel ? " on" : ""}${x.time ? "" : " off"}" style="--c:${c.color}" data-act="kf-wk" data-i="${i}"><small class="num">${x.time ? esc(String(x.time).slice(0, 5).replace(":", ".")) : "–"}</small><b class="num">${x.time ? tgt(x) : "–"}</b></button>`).join("")}</div></div>`).join("");
  return `<section class="kfb-wk"><div class="kfb-wh"><i></i><b>${esc(t("Bilernes uge"))}</b></div><div class="kfb-leg">${legend}</div><div class="kfb-tabs">${tabs}</div><div class="kfb-chw">${chart}<span class="kfb-nu" style="left:${((nx / CW) * 100).toFixed(1)}%">${esc(t("nu"))}</span></div>${rows}</section>`;
}

/* Madplan: tonight's dish with how and what, and the next days */
/* 0.80.0 (Let): Middagsro's shopping list (its to-do list) and the week's food budget (its sensor), when they are there */
function shopInfo(ctx) {
  const ents = ctx.hass.entities || {};
  const id = (ctx.data.settings.todo || []).find((e) => ctx.hass.states[e] && (ents[e]?.platform === "middagsro" || /middagsro/i.test(e))) ||
    (ctx.data.settings.todo || []).find((e) => ctx.hass.states[e] && /indk|shop|handle|grocer/i.test(`${e} ${ctx.name(e)}`));
  if (!id) return null;
  const n = Number(ctx.hass.states[id].state) || 0;
  const items = ctx.load("todo:" + id, () => ctx.hass.callWS({ type: "todo/item/list", entity_id: id }).then((r) => r?.items || []), 30000);
  return { id, n, items: (items || []).filter((x) => x.status !== "completed") };
}
function foodBudget(ctx) {
  const ents = ctx.hass.entities || {};
  const ids = Object.keys(ctx.hass.states).filter((e) => e.startsWith("sensor.") && /budget/i.test(e) && (ents[e]?.platform === "middagsro" || /middagsro/i.test(e)));
  const id = ids.find((e) => ctx.hass.states[e].attributes.available != null) || ids.find((e) => /week|uge/i.test(e)) || ids[0];
  const s = id && ctx.hass.states[id];
  if (!s || Number.isNaN(Number(s.state))) return null;
  const total = Number(s.attributes.available ?? s.attributes.budget ?? s.attributes.total ?? s.attributes.limit);
  return { left: Number(s.state), total: total > 0 ? total : null, unit: s.attributes.unit_of_measurement || "kr" };
}
function mealMore(ctx, md, today) {
  const t = ctx.t, shop = shopInfo(ctx), bud = foodBudget(ctx);
  if (!shop && !bud) return "";
  const box = [];
  if (shop) {
    const rows = shop.items.slice(0, 2).map((x) => `<div class="kfd-xr"><i></i><b>${esc(x.summary || "")}</b>${x.due ? `<small>${esc(cap(ctx.fmt.day(new Date(x.due))))}</small>` : ""}</div>`).join("");
    const more = shop.n > 2 ? `<small class="kfd-xm">${esc(t("+ {n} varer mere", { n: shop.n - 2 }))}</small>` : "";
    box.push(`<section class="kfd-xb"><div class="kfd-xh">${svg("cart")}<b>${esc(t("Indkøb"))}</b>${shop.n ? `<span>${esc(t("{n} mangler", { n: shop.n }))}</span>` : ""}</div>${rows || `<p class="kf-pnone sm">${esc(t("Alt er købt."))}</p>`}${more}<button class="kf-btn white" data-act="kf-shop">${svg("lists")}${esc(t("Indkøbslisten"))}</button></section>`);
  }
  if (bud) {
    const used = bud.total ? Math.max(0, Math.min(1, 1 - bud.left / bud.total)) : null;
    box.push(`<section class="kfd-xb"><div class="kfd-xh">${svg("coin")}<b>${esc(t("Ugens budget"))}</b></div><div class="kfd-xv"><b class="num">${ctx.fmt.num(bud.left, 0)}</b><small>${esc(bud.unit)} ${esc(t("tilbage"))}</small></div>${used != null ? `<div class="kfd-xbar"><i style="width:${(used * 100).toFixed(0)}%"></i></div><small class="kfd-xm">${esc(t("Brugt {a} af {b} {u}", { a: ctx.fmt.num(bud.total - bud.left, 0), b: ctx.fmt.num(bud.total, 0), u: bud.unit }))}</small>` : ""}</section>`);
  }
  return `<div class="kfd-x n${box.length}">${box.join("")}</div>`;
}
export function openMeals(ctx, H, more = false) {
  const t = ctx.t;
  openPop(ctx, "mad", {
    icon: "food",
    col: "#FF7A6B",
    title: () => t("Madplan"),
    sub: () => {
      const st = ctx.load("kk:mr", () => ctx.hass.callWS({ type: "middagsro/state" }).catch(() => null), 10 * 60e3);
      const wk = st?.latest_plan?.week;
      return [wk ? t("Uge {n}", { n: wk }) : "", st?.latest_plan?.note || ""].filter(Boolean).join(" · ");
    },
    body: () => {
      const days = mealDays(ctx, H), today = days[0], md = H.mrDay(ctx), src = md?.orig || md || {};
      const steps = (md?.steps?.length ? md.steps : src.steps || []).slice(0, 3);
      const ing = (md?.ingredients?.length ? md.ingredients : src.ingredients || []).slice(0, 8);
      const min = md?.total_minutes, rest = md?.type === "rester";
      const title = today.title || t("Ingen middag");
      const note = more ? String(md?.note || md?.description || md?.comment || src.note || src.description || "").trim() : "";
      const extra = more ? mealMore(ctx, md, today) : "";
      const right = days.map((x, i) => {
        const m = x.md, sub = i === 0 ? [t("I aften"), m?.total_minutes ? t("{n} min", { n: m.total_minutes }) : "", m?.type === "rester" ? t("Rester") : ""].filter(Boolean).join(" · ") : m?.total_minutes ? t("{n} min", { n: m.total_minutes }) : m?.type === "rester" ? t("Rester") : "";
        return `<div class="kfd-day${i === 0 ? " on" : ""}"><span class="kfd-dd"><small>${esc(ctx.fmt.day(x.d).slice(0, 3).toUpperCase())}</small><b class="num">${x.d.getDate()}</b></span><span class="kfd-pl">${plate(x.title, 60)}</span><span class="kfd-dt"><b>${esc(x.title || t("Ingen middag"))}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span></div>`;
      }).join("");
      return `<div class="kfd${more ? " more" : ""}${extra ? " xtra" : ""}"><div class="kfd-l"><div class="kfd-plate">${plate(today.title, 300)}</div><div class="kfd-info">
          <div class="kf-eyeb" style="color:#C9C0FF">${esc(`${t("I aften")} · ${cap(ctx.fmt.day(today.d)).slice(0, 3)} ${today.d.getDate()}. ${ctx.fmt.date(today.d, { month: "short" })}`.toUpperCase())}</div>
          <h3>${esc(title)}</h3><div class="kf-tags">${min ? tag(t("{n} min", { n: min }), "rgba(255,255,255,.08)", "#F3F1FA", "clock") : ""}${more && md?.servings ? tag(t("{n} personer", { n: md.servings }), "rgba(255,255,255,.08)", "#F3F1FA", "users") : ""}${rest ? tag(t("Rester"), "rgba(156,140,255,.18)", "#C9C0FF") : ""}${more && (md?.favorite || md?.is_favorite) ? tag(t("Favorit"), "rgba(255,255,255,.08)", "#F3F1FA", "heart") : ""}</div>
          ${more && steps.length ? `<button class="kf-btn white kfd-cook" data-act="kk-cook">${svg("flame")}${esc(t("Lav opskriften"))}</button>` : ""}
          ${more && !steps.length && note ? `<h4>${esc(t("Note"))}</h4><p class="kfd-note">${esc(note)}</p>` : ""}
          ${steps.length && !more ? `<h4>${esc(t("Sådan"))}</h4><ol class="kfd-steps">${steps.map((x) => `<li>${esc(x.text || x)}</li>`).join("")}</ol>` : ""}
          ${ing.length ? `<h4>${esc(t("Det skal I bruge"))}</h4><div class="kfd-ing">${ing.map((x) => `<span>${esc(x.name || x)}</span>`).join("")}</div>` : ""}
        </div></div>
        <div class="kfd-r">${right}</div>
        ${extra}<div class="kfd-b">${(md?.steps || []).length ? `<button class="kf-btn white" style="height:64px;border-radius:20px;font-size:19px" data-act="kk-cook">${svg("flame")}${esc(t("Lav opskriften"))}</button>` : ""}<button class="kf-btn soft" style="height:64px;border-radius:20px;font-size:19px" data-act="kf-mealplan">${svg("cal")}${esc(t("Hele madplanen"))}</button></div></div>`;
    },
  });
}

/* ------------------------------------------------------------------ hook */
/* The card's Fuld faces (small, and big as a function); null keeps the card as it is in Let. */
export function faces(ctx, card, H) {
  const f = FACES[card.k];
  if (!f) return card;
  try {
    const out = f(ctx, card, H);
    return out ? { ...card, ...out, full: true } : card;
  } catch (e) {
    console.error("Hverdagsro:", e);
    return card;
  }
}

/* The kitchen screen's actions for the Fuld cards (paint: the screen's own redraw). */
export const fullActs = (paint, H) => ({
  "kf-pm": (el, ev, ctx) => {
    F.pm = el.dataset.v;
    repaint(ctx, paint);
  },
  "kf-zone": (el, ev, ctx) => {
    F.zone = el.dataset.id;
    kitchenSetZone(el.dataset.id);
    repaint(ctx, paint);
  },
  "kf-wk": (el, ev, ctx) => {
    F.wk = +el.dataset.i;
    repaint(ctx, paint);
  },
  "kf-mealplan": (el, ev, ctx) => {
    for (const b of ctx.root.querySelectorAll(".sheet-bg")) b.close?.();
    H.page?.(ctx, "madplan");
  },
  "kf-shop": (el, ev, ctx) => {
    for (const b of ctx.root.querySelectorAll(".sheet-bg")) b.close?.();
    H.page?.(ctx, "lister");
  },
  "kf-mt": (el, ev, ctx) => {
    F.mt = el.dataset.v;
    paint(ctx);
  },
  "kf-join": async (el, ev, ctx) => {
    const on = el.getAttribute("aria-pressed") !== "true";
    await kitchenJoin(ctx, el.dataset.lead, el.dataset.id, on);
  },
  "kf-src": (el, ev, ctx) => {
    F.src = el.dataset.id;
    F.path = [];
    repaint(ctx, paint);
  },
  "kf-up": (el, ev, ctx) => {
    F.path.pop();
    repaint(ctx, paint);
  },
  "kf-qk": (el, ev, ctx) => {
    SQ.kind = el.dataset.id;
    sqPaint(ctx);
  },
  "kf-qx": (el, ev, ctx) => {
    SQ.q = "";
    ctx.root.activeElement?.blur?.();
    repaint(ctx, paint);
  },
  "kf-qplay": async (el, ev, ctx) => {
    const it = (SQ.items || [])[+el.dataset.i], l = kitchenGroup(ctx, el.dataset.lead)[0] || el.dataset.lead;
    if (!it || !SQ.acc) return;
    if (await quickPlay(ctx, l, SQ.acc, it)) {
      ctx.root.activeElement?.blur?.();
      F.mt = F.pm = "spil";
      repaint(ctx, paint);
    }
  },
  "kf-item": async (el, ev, ctx) => {
    const it = (F.items || [])[+el.dataset.i];
    if (!it) return;
    if (!it.can_play && it.can_expand) {
      F.path.push({ id: it.media_content_id, type: it.media_content_type });
      return repaint(ctx, paint);
    }
    if (await kitchenPlay(ctx, el.dataset.lead, it)) {
      F.mt = F.pm = "spil";
      repaint(ctx, paint);
    }
  },
  "kf-evmode": async (el, ev, ctx) => {
    const c = evCarsHere(ctx).find((x) => x.key === el.dataset.id);
    if (!c) return;
    if (await setCar(ctx, c, { mode: el.dataset.v })) ctx.toast(`${c.name}: ${ctx.t(el.dataset.v === "charge_now" ? "Lad nu" : "Smart")}`);
  },
  "kf-tnew": (el, ev, ctx) => {
    F.urNew = false;
    H.addTimer(+el.dataset.m);
    paint(ctx);
  },
  "kf-urnew": (el, ev, ctx) => {
    F.urNew = !F.urNew;
    paint(ctx);
  },
  "kf-tpause": (el, ev, ctx) => {
    const l = H.timers(), x = l.find((y) => y.id === el.dataset.id);
    if (!x) return;
    if (x.paused != null) {
      x.end = Date.now() + x.paused;
      delete x.paused;
    } else x.paused = Math.max(0, x.end - Date.now());
    H.saveTimers(l);
    paint(ctx);
  },
});
export const fullInputs = {
  "kf-q": (el, ev, ctx) => {
    clearTimeout(SQ.T);
    const v = el.value, was = SQ.q.trim().length >= 2;
    SQ.T = setTimeout(() => {
      if (SQ.q === v) return;
      SQ.q = v;
      const now = v.trim().length >= 2;
      // between browsing and searching the body changes shape: draw it again and keep the field and its caret
      if (now !== was || !F.pop?.el?.querySelector("#kfx-res")) {
        const pos = el.selectionStart;
        if (F.pop) {
          const pb = F.pop.el.querySelector("#kf-pb"), b = F.pop.body();
          morph(pb, (F.pop.b = b));
          const inp = F.pop.el.querySelector(".kfx-q input");
          if (inp) {
            inp.focus();
            try {
              inp.setSelectionRange(pos, pos);
            } catch (e) {
              /* a search field without a selection */
            }
          }
        }
      } else sqPaint(ctx);
    }, 350);
  },
  "kf-vol": (el, ev, ctx) => {
    const b = el.closest("label")?.querySelector("b");
    if (b) b.textContent = el.value;
    el.parentElement?.style.setProperty("--p", `${el.value}%`);
    if (ev.type === "change") ctx.call("media_player", "volume_set", { entity_id: el.dataset.id, volume_level: +el.value / 100 });
  },
};

/* ------------------------------------------------------------------ the look */
const E = "cubic-bezier(.2,.8,.2,1)";
export const fullCss = `
.kk.full .kk-c { background: rgba(20,16,36,.66); -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px); transition: width .6s ${E}, height .6s ${E}, background .6s; }
.kk.full .kk-c.big { background: rgba(24,20,40,.9); }
.kk.full .kk-trk { transition: transform .6s ${E}; }
.kk.full .kk-trk.drag { transition: none; }
.kk.full .kk-wxh { background: rgba(20,16,36,.55); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); }
.kk.full .kk-tip { background: rgba(14,12,28,.66); transition: bottom .6s ${E}; }
.kk.full .kk-s { transition: opacity .25s; }
.kk.full .kk-b { padding: 0; transform: translateY(14px); transition: opacity .25s, transform .4s ${E}; }
.kk.full .kk-c.big .kk-b { transform: none; transition: opacity .45s .3s, transform .6s .25s ${E}; }
.kk.full .kk-c.big .kk-open { transition: opacity .4s .35s; }
.kk.full .kk-v.t { font-size: 22px; }
.kk.full .kk-c.big .kk-b { animation: none; }
.kf-btn { border: 0; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 0 18px; font: 800 15px var(--font-body, Inter, system-ui, sans-serif); white-space: nowrap; flex: none; }
.kf-btn svg { width: 18px; height: 18px; }
.kf-btn.soft { background: rgba(255,255,255,.09); color: #F3F1FA; }
.kf-btn.white { background: #F3F1FA; color: #15121F; }
.kf-btn.tint { background: color-mix(in srgb, var(--bc) 14%, transparent); color: var(--bc); }
.kf-btn[disabled] { opacity: .45; cursor: default; }
.kf-tag { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px; border-radius: 15px; font-size: 14px; font-weight: 800; white-space: nowrap; }
.kf-tag svg { width: 14px; height: 14px; }
.kf-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.kf-ring { position: relative; display: grid; place-items: center; }
.kf-ring > svg { position: absolute; inset: 0; }
.kf-rin { position: absolute; inset: 0; display: grid; place-items: center; font-size: 19px; font-weight: 800; color: #F3F1FA; }
.kf-rin svg { width: 22px; height: 22px; color: var(--c); }
.kf-rin small { font-size: 11px; color: #B4AECB; }
.kf-huge { font-size: 58px; font-weight: 800; letter-spacing: -.03em; line-height: 1; }
.kf-huge.sm { font-size: 44px; }
.kf-unit { font-size: 20px; font-weight: 800; color: #B4AECB; }
.kf-unit.sm { font-size: 22px; font-weight: 800; }
.kf-eyeb { font-size: 13px; font-weight: 800; letter-spacing: .06em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-num56 { font-size: 56px; font-weight: 800; letter-spacing: -.03em; line-height: 1.05; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-l { font-size: 16px; font-weight: 700; color: #D7D2EA; }
.kf-prog { width: 212px; height: 8px; border-radius: 4px; background: rgba(255,255,255,.1); margin-top: 12px; overflow: hidden; }
.kf-prog i { display: block; height: 100%; border-radius: 4px; }
.kf-brow { display: flex; gap: 8px; margin-top: 16px; }
.kf-bars { position: relative; }
.kf-bars i { position: absolute; transform-origin: bottom; animation: kfbar .7s both ${E}; }
.kf-bars span { position: absolute; bottom: 0; text-align: center; font-weight: 700; color: #8C86A6; }
@keyframes kfbar { from { transform: scaleY(.2); } to { transform: scaleY(1); } }
.kf-hi { position: absolute; top: 0; border-radius: 10px; border: 1.5px dashed rgba(74,222,128,.7); background: rgba(74,222,128,.08); }
.kf-hil { position: absolute; top: 6px; font-size: 13px; font-weight: 800; color: #4ADE80; }
.kf-now { position: absolute; top: 4px; width: 2px; background: #F3F1FA; border-radius: 1px; }
.kf-art { overflow: hidden; pointer-events: none; }
.kf-art .apb-hero { border-radius: 0; height: 100%; background: transparent !important; box-shadow: none !important; }
.kf-art .apb-scene { height: 100% !important; }
.kf-art .apb-txt, .kf-art .apb-pill, .kf-art [class*="apb-foot"], .kf-art [class*="apb-chip"], .kf-art [class*="apb-lbl"], .kf-art [class*="apb-strip"] { display: none !important; }
.kf-noart { display: grid; place-items: center; color: #62B6FF; }
.kf-noart svg { width: 40%; height: 40%; }
.kf-minis { position: absolute; left: 16px; right: 16px; top: 218px; display: grid; gap: 8px; }
.kf-mini { height: 72px; border-radius: 18px; border: 0; background: rgba(255,255,255,.05); display: flex; align-items: center; gap: 8px; padding: 0 8px; cursor: pointer; text-align: left; min-width: 0; }
.kf-mini-art { position: relative; width: 52px; height: 52px; flex: none; border-radius: 50%; overflow: hidden; background: #262140; }
.kf-mini > span:last-child { min-width: 0; }
.kf-mini b, .kf-mini small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-mini b { font-size: 13px; font-weight: 800; }
.kf-mini small { font-size: 12px; font-weight: 800; }
.kf-deck { position: absolute; }
.kf-tabs { position: absolute; left: 16px; right: 16px; top: 0; height: 46px; border-radius: 23px; background: rgba(255,255,255,.07); display: flex; padding: 4px; gap: 4px; }
.kf-tabs button { flex: 1; border: 0; border-radius: 19px; background: transparent; color: #D7D2EA; font: 800 14px var(--font-body, Inter, system-ui, sans-serif); display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; }
.kf-tabs button svg { width: 16px; height: 16px; }
.kf-tabs button[aria-pressed="true"] { background: #F3F1FA; color: #15121F; }
.kf-pane { position: absolute; inset: 0; animation: kfpop .35s both; }
@keyframes kfpop { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
.kf-mtitle { font-size: 30px; font-weight: 800; letter-spacing: -.02em; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-msub { font-size: 15px; font-weight: 700; color: #B4AECB; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-mbar { height: 5px; border-radius: 3px; background: rgba(255,255,255,.12); margin-top: 14px; overflow: hidden; }
.kf-mbar i { display: block; height: 100%; border-radius: 3px; background: #F3F1FA; }
.kf-mtime { display: flex; justify-content: space-between; font-size: 12px; font-weight: 700; color: #8C86A6; margin-top: 4px; }
.kf-mctl { display: flex; align-items: center; justify-content: space-between; margin-top: 10px; }
.kf-round { width: 44px; height: 44px; border-radius: 50%; border: 0; display: grid; place-items: center; background: rgba(255,255,255,.09); cursor: pointer; flex: none; }
.kf-round svg { width: 18px; height: 18px; }
.kf-round.main { width: 60px; height: 60px; background: #F3F1FA; color: #15121F; }
.kf-round.main svg { width: 24px; height: 24px; }
.kf-vol { display: flex; align-items: center; gap: 8px; margin-top: 14px; }
.kf-vol > svg { width: 16px; height: 16px; color: #B4AECB; flex: none; }
.kf-vol b { font-size: 14px; width: 26px; flex: none; }
.kf-vt { position: relative; flex: 1; height: 6px; border-radius: 3px; background: linear-gradient(90deg, #8E7BFF, #FF9F5A) 0 0 / var(--p) 100% no-repeat, rgba(255,255,255,.12); }
.kf-vt input { position: absolute; left: -8px; right: -8px; top: -12px; width: calc(100% + 16px); height: 30px; margin: 0; opacity: 1; background: transparent; -webkit-appearance: none; appearance: none; cursor: pointer; }
.kf-vt input::-webkit-slider-runnable-track { background: transparent; height: 30px; }
.kf-vt input::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 16px; margin-top: 7px; border-radius: 50%; background: #F3F1FA; box-shadow: 0 2px 6px rgba(0,0,0,.4); }
.kf-vt input::-moz-range-thumb { width: 16px; height: 16px; border: 0; border-radius: 50%; background: #F3F1FA; }
.kf-vt input::-moz-range-track { background: transparent; }
.kf-vol.sm { margin: 0; width: 170px; flex: none; }
.kf-spks { position: absolute; left: 16px; right: 16px; top: 60px; display: flex; flex-direction: column; gap: 6px; }
.kf-spk { height: 52px; border-radius: 16px; background: rgba(255,255,255,.05); display: flex; align-items: center; gap: 10px; padding: 0 10px 0 12px; }
.kf-spk.on { background: rgba(255,161,92,.12); }
.kf-spi { width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center; background: rgba(255,255,255,.08); flex: none; }
.kf-spi svg { width: 18px; height: 18px; }
.kf-spk.on .kf-spi { background: #FF9F5A; color: #120F1E; }
.kf-spn { width: 120px; min-width: 0; flex: none; }
.kf-spn b, .kf-spn small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-spn b { font-size: 15px; font-weight: 800; }
.kf-spn small { font-size: 12px; font-weight: 700; color: #B4AECB; }
.kf-sw { margin-left: auto; width: 42px; height: 26px; border-radius: 13px; border: 0; background: rgba(255,255,255,.14); position: relative; flex: none; cursor: pointer; padding: 0; }
.kf-sw i { position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: #fff; transition: left .25s; }
.kf-sw.on { background: #FF9F5A; }
.kf-sw.on i { left: 19px; }
.kf-sw.ro { opacity: .5; cursor: default; }
.kf-chips { position: absolute; left: 16px; right: 16px; top: 60px; display: flex; gap: 6px; overflow: hidden; }
.kf-chip { height: 32px; padding: 0 12px; border-radius: 16px; border: 0; background: rgba(255,255,255,.08); color: #F3F1FA; font: 800 13px var(--font-body, Inter, system-ui, sans-serif); display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; cursor: pointer; flex: none; max-width: 140px; overflow: hidden; text-overflow: ellipsis; }
.kf-chip svg { width: 14px; height: 14px; transform: rotate(90deg); }
.kf-chip.on { background: #F3F1FA; color: #15121F; }
.kf-tiles { position: absolute; left: 16px; right: 16px; top: 102px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.kf-tile { position: relative; height: 92px; border-radius: 16px; overflow: hidden; border: 0; padding: 0; cursor: pointer; background: rgba(255,255,255,.06); }
.kf-tile img, .kf-tile svg.cover, .kf-tile .cover { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.kf-tile b { position: absolute; left: 10px; right: 8px; bottom: 8px; font-size: 13px; font-weight: 800; color: #fff; text-align: left; text-shadow: 0 1px 6px rgba(0,0,0,.6); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-tile.skel { animation: kfsk 1.2s ease-in-out infinite alternate; }
@keyframes kfsk { to { opacity: .5; } }
.kf-none { position: absolute; left: 22px; right: 22px; margin: 0; font-size: 16px; font-weight: 700; color: #B4AECB; }
.kf-evh { position: absolute; display: block; }
.kf-evf { display: flex; justify-content: space-around; align-items: flex-end; height: 100%; }
.kf-evf i { color: var(--c); }
.kf-evf svg { width: 40px; height: 40px; }
.kf-car { position: absolute; left: 16px; right: 16px; height: 72px; border-radius: 20px; background: rgba(255,255,255,.05); display: flex; align-items: center; gap: 12px; padding: 0 10px; }
.kf-carhit { position: absolute; inset: 0; border: 0; background: transparent; border-radius: 20px; cursor: pointer; }
.kf-carn { flex: 1; min-width: 0; pointer-events: none; }
.kf-carn b, .kf-carn small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-carn b { font-size: 16px; font-weight: 800; }
.kf-carn small { font-size: 13px; font-weight: 700; }
.kf-seg { position: relative; display: flex; gap: 4px; padding: 4px; border-radius: 20px; background: rgba(255,255,255,.07); flex: none; }
.kf-seg button { height: 36px; padding: 0 12px; border: 0; border-radius: 18px; background: transparent; color: #D7D2EA; font: 800 13px var(--font-body, Inter, system-ui, sans-serif); cursor: pointer; }
.kf-seg button[aria-pressed="true"] { background: #F3F1FA; color: #15121F; }
.kf-car .kf-ring { pointer-events: none; }
.kf-float { width: 100%; height: 100%; animation: kffloat 6s ease-in-out infinite; }
.kf-float svg { display: block; width: 100%; height: 100%; filter: drop-shadow(0 10px 18px rgba(0,0,0,.35)); }
@keyframes kffloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
.kf-dish { font-size: 40px; font-weight: 800; letter-spacing: -.02em; line-height: 1.1; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.kf-week { position: absolute; left: 16px; right: 16px; bottom: 14px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.kf-wk { height: 78px; border-radius: 16px; background: rgba(255,255,255,.05); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
.kf-wk span { width: 38px; height: 38px; }
.kf-wk svg { display: block; }
.kf-wk small { font-size: 11px; font-weight: 800; color: #B4AECB; }
.kf-rline { position: absolute; left: 44px; right: 44px; top: 42px; height: 3px; border-radius: 2px; background: rgba(255,255,255,.12); }
.kf-rsteps { position: absolute; left: 16px; right: 16px; top: 12px; display: grid; }
.kf-rs { text-align: center; min-width: 0; }
.kf-rs span { display: inline-grid; place-items: center; width: 46px; height: 46px; margin-top: 6px; border-radius: 50%; background: rgba(255,255,255,.07); color: var(--c); position: relative; }
.kf-rs span svg { width: 20px; height: 20px; }
.kf-rs.nx span { width: 58px; height: 58px; margin-top: 0; background: color-mix(in srgb, var(--c) 30%, #1B1830); box-shadow: 0 0 0 4px color-mix(in srgb, var(--c) 25%, transparent); }
.kf-rs.nx span svg { width: 24px; height: 24px; }
.kf-rs.done span { background: var(--c); color: #120F1E; }
.kf-rs b { display: block; font-size: 13px; font-weight: 800; margin-top: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 2px; }
.kf-rs small { display: block; font-size: 12px; font-weight: 700; color: #B4AECB; }
.kf-rs.done small { color: #4ADE80; }
.kf-rnext { position: absolute; left: 16px; right: 16px; top: 146px; height: 144px; border-radius: 22px; background: rgba(143,184,255,.08); box-shadow: inset 0 0 0 1px rgba(143,184,255,.2); padding: 14px 16px; }
.kf-rnh { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.kf-rnh > div { min-width: 0; }
.kf-rnt { font-size: 26px; font-weight: 800; letter-spacing: -.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-rdesc { margin: 12px 0 0; font-size: 14px; font-weight: 700; color: #D7D2EA; line-height: 1.35; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.kf-ping { position: absolute; inset: 0; border-radius: 50%; box-shadow: 0 0 0 2px rgba(74,222,128,.5); animation: kfping 2.4s ease-out infinite; }
.kf-ping.warn { box-shadow: 0 0 0 2px rgba(255,161,92,.55); }
@keyframes kfping { from { transform: scale(1); opacity: .9; } to { transform: scale(1.45); opacity: 0; } }
.kf-shield { position: absolute; inset: 6px; border-radius: 50%; background: rgba(74,222,128,.16); display: grid; place-items: center; color: #4ADE80; }
.kf-shield.warn { background: rgba(255,161,92,.16); color: #FFA15C; }
.kf-shield svg { width: 22px; height: 22px; }
.kf-dot { position: absolute; right: -6px; top: 0; width: 12px; height: 12px; border-radius: 50%; background: #FFA15C; box-shadow: 0 0 0 3px rgba(20,16,36,.9); }
.kf-plan { width: 100%; height: 100%; border-radius: 16px; overflow: hidden; background: #1C1830; }
.kf-plan svg { display: block; width: 100%; height: 100%; }
.kf-plan.none { display: grid; place-items: center; color: #8C86A6; }
.kf-plan.none svg { width: 48px; height: 48px; }
.kf-shh { font-size: 26px; font-weight: 800; letter-spacing: -.01em; line-height: 1.1; margin-top: 2px; }
.kf-chips2 { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.kf-chip2 { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px; border-radius: 15px; background: rgba(74,222,128,.14); color: #4ADE80; font-size: 13px; font-weight: 800; white-space: nowrap; }
.kf-chip2 svg { width: 14px; height: 14px; }
.kf-chip2.bad { background: rgba(255,107,90,.16); color: #FF8A7A; }
.kf-cam { position: relative; width: 100%; height: 100%; border: 0; padding: 0; border-radius: 14px; overflow: hidden; background: #262140; cursor: pointer; display: grid; place-items: center; color: #8C86A6; }
.kf-cam img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.kf-cam > svg { width: 28px; height: 28px; }
.kf-cam span { position: absolute; left: 8px; bottom: 6px; display: flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 800; color: #fff; text-shadow: 0 1px 4px rgba(0,0,0,.6); }
.kf-cam span i { width: 7px; height: 7px; border-radius: 50%; background: #FF5A5A; }
.kf-iso { position: absolute; left: 12px; top: 32px; width: 108px; height: 62px; border-radius: 10px; overflow: hidden; filter: brightness(.42) saturate(.6); }
.kf-iso.lit { filter: brightness(.82) saturate(.95); }
.kf-iso svg { display: block; width: 108px; height: 62px; }
.kf-kb { height: 12px; border-radius: 4px; display: block; }
.kf-ev { position: absolute; left: 22px; width: 396px; height: 60px; display: flex; align-items: center; gap: 14px; }
.kf-evb { width: 5px; height: 46px; border-radius: 3px; flex: none; }
.kf-ev > div { flex: 1; min-width: 0; }
.kf-ev small { display: block; font-size: 14px; font-weight: 800; color: #B4AECB; }
.kf-ev b { display: block; font-size: 18px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-av { width: 36px; height: 36px; border-radius: 50%; color: #120F1E; display: grid; place-items: center; font-size: 15px; font-weight: 800; flex: none; }
.kf-rb { position: absolute; display: flex; align-items: flex-end; gap: 3px; }
.kf-rb i { flex: 1; border-radius: 3px 3px 1px 1px; background: rgba(255,255,255,.15); }
.kf-rb i.w { background: #62B6FF; }
.kf-wt { font-size: 30px; font-weight: 800; line-height: 1.1; }
.kf-ws { display: flex; align-items: center; gap: 8px; margin-top: 4px; font-size: 16px; font-weight: 600; color: #B4AECB; }
.kf-ws svg { width: 18px; height: 18px; color: #62B6FF; }
.kf-wbars { position: absolute; left: 0; right: 0; bottom: 0; height: 200px; }
.kf-wbars i { position: absolute; bottom: 46px; width: 18px; border-radius: 5px 5px 2px 2px; background: rgba(255,255,255,.1); transform-origin: bottom; animation: kfbar .7s both ${E}; }
.kf-wbars i.w { background: #62B6FF; }
.kf-wbars span { position: absolute; bottom: 20px; font-size: 13px; font-weight: 800; color: #8C86A6; }
.kf-wico svg { width: 54px; height: 54px; }
.kf-wh { position: absolute; top: 150px; width: 46px; text-align: center; }
.kf-wh small { display: block; font-size: 13px; font-weight: 800; color: #B4AECB; }
.kf-wh svg { width: 24px; height: 24px; margin: 6px 0; }
.kf-wh b { display: block; font-size: 16px; font-weight: 800; }
.kf-urt { text-align: center; }
.kf-urt b { display: block; font-size: 40px; font-weight: 800; line-height: 1; }
.kf-urt small { display: block; font-size: 15px; font-weight: 700; color: #B4AECB; max-width: 130px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-urb { position: absolute; left: 222px; top: 10px; display: flex; flex-direction: column; gap: 8px; }
.kf-urb .kf-btn { border-radius: 16px !important; }
.kf-urq { position: absolute; left: 222px; right: 16px; top: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.kf-urmore { position: absolute; left: 24px; right: 16px; bottom: 14px; display: flex; gap: 14px; font-size: 14px; font-weight: 700; color: #B4AECB; }
.kf-urmore b { color: #F3F1FA; font-size: 16px; }
.kf-urdone { padding: 0 20px; }
.kf-bins { position: absolute; left: 0; right: 0; top: 0; display: grid; justify-content: center; align-items: start; gap: 6px; }
.kf-bin { text-align: center; margin-top: 16px; }
.kf-bin.on { margin-top: 0; }
.kf-bin svg { display: block; margin: 0 auto; }
.kf-bin b { display: block; font-size: 16px; font-weight: 800; margin-top: 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-bin small { display: block; font-size: 14px; font-weight: 800; color: #B4AECB; }
.kf-bin.on small { color: #8BD17C; }
.kf-bin.on { animation: kffloat 5s ease-in-out infinite; }

/* the popups */
.kk-sheet.kf-psheet { height: min(752px, calc(100vh - 48px)); }
.kf-pop { height: 100%; max-height: none; }
.kf-pop .kk-shh { position: relative; padding: 28px 28px 20px 36px; }
.kf-pop .kk-shh > div:not(.kf-ptabs) { flex: 0 1 auto; max-width: calc(50% - 360px); }
.kf-pop .kk-shh > .kk-shx { margin-left: auto; }
.kf-pop .kk-shh small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-ptabs { position: absolute; left: 50%; top: 34px; transform: translateX(-50%); width: max-content; max-width: none; height: 56px; border-radius: 28px; background: rgba(255,255,255,.07); display: flex; padding: 5px; gap: 5px; }
.kf-ptabs button { flex: 0 0 auto; padding: 0 20px; white-space: nowrap; border: 0; border-radius: 23px; background: transparent; color: #D7D2EA; font: 800 16px var(--font-body, Inter, system-ui, sans-serif); display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; }
.kf-ptabs button svg { width: 18px; height: 18px; }
.kf-ptabs button[aria-pressed="true"] { background: #F3F1FA; color: #15121F; }
.kf-pb { flex: 1; min-height: 0; position: relative; padding: 0 36px 28px; overflow: hidden; }
.kf-pnone { margin: 40px 0; font-size: 18px; font-weight: 700; color: #B4AECB; }
.kf-pnone.sm { margin: 8px 0; font-size: 15px; }
.kf-pop h3 { margin: 0; }
/* Musik */
.kfm-top { display: grid; grid-template-columns: 560px 1fr; gap: 44px; align-items: start; }
.kfm-deck .dk { border-radius: 22px; }
.kfm-side { padding-top: 6px; min-width: 0; }
.kfm-title { font-size: 64px; font-weight: 900; letter-spacing: -.03em; line-height: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kfm-sub { font-size: 22px; font-weight: 700; color: #B4AECB; margin-top: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kfm-bar { height: 8px; border-radius: 4px; background: rgba(255,255,255,.12); margin-top: 28px; overflow: hidden; }
.kfm-bar i { display: block; height: 100%; border-radius: 4px; background: #F3F1FA; }
.kfm-time { display: flex; justify-content: space-between; font-size: 15px; font-weight: 700; color: #B4AECB; margin-top: 8px; }
.kfm-ctl { display: flex; align-items: center; gap: 18px; margin-top: 18px; }
.kfm-ctl .kf-round { width: 64px; height: 64px; }
.kfm-ctl .kf-round svg { width: 24px; height: 24px; }
.kfm-ctl .kf-round.main { width: 92px; height: 92px; }
.kfm-ctl .kf-round.main svg { width: 34px; height: 34px; }
.kf-round[aria-pressed="true"] { background: rgba(255,161,92,.25); color: #FFA15C; }
.kf-vol.big { margin-top: 26px; gap: 14px; }
.kf-vol.big > svg { width: 22px; height: 22px; }
.kf-vol.big .kf-vt { height: 10px; border-radius: 5px; }
.kf-vol.big .kf-vt input::-webkit-slider-thumb { width: 30px; height: 30px; margin-top: 0; }
.kf-vol.big b { font-size: 22px; width: 34px; }
.kfm-bot { position: absolute; left: 36px; right: 36px; bottom: 28px; display: grid; grid-template-columns: 560px 1fr; gap: 44px; }
.kfm-bot h3, .kfd-info h4 { font-size: 15px; font-weight: 800; letter-spacing: .06em; color: #B4AECB; text-transform: uppercase; margin: 0 0 10px; }
.kfm-zones { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.kf-zb { height: 64px; border-radius: 18px; border: 0; background: rgba(255,255,255,.07); color: #F3F1FA; display: flex; align-items: center; gap: 12px; padding: 0 20px; font: 800 19px var(--font-body, Inter, system-ui, sans-serif); cursor: pointer; min-width: 0; }
.kf-zb svg { width: 20px; height: 20px; flex: none; }
.kf-zb b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-zb small { margin-left: auto; font-size: 14px; color: #8C86A6; }
.kf-zb.on { background: #F3F1FA; color: #15121F; }
/* 0.80.1: the speakers in a row as on the phone */
.kfm-zones.kf-zs { display: flex; gap: 10px; overflow-x: auto; scrollbar-width: none; padding: 3px; margin: -3px; }
.kf-zs::-webkit-scrollbar { display: none; }
.kf-zs .kf-zb { flex: none; }
.kf-zc { flex: none; width: 262px; height: 76px; border-radius: 20px; background: rgba(255,255,255,.06); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.07); display: flex; align-items: center; padding-right: 10px; }
.kf-zc.on { box-shadow: inset 0 0 0 2.5px #9C8CFF; background: rgba(156,140,255,.12); }
.kf-zcb { flex: 1; min-width: 0; height: 100%; border: 0; background: transparent; color: #F3F1FA; display: flex; align-items: center; gap: 12px; padding: 0 0 0 10px; text-align: left; cursor: pointer; font: inherit; }
.kf-zcp { width: 54px; height: 54px; border-radius: 14px; overflow: hidden; flex: none; display: grid; place-items: center; background: rgba(255,255,255,.06); }
.kf-zcp img, .kf-zcp svg { max-width: 100%; max-height: 100%; }
.kf-zct { min-width: 0; }
.kf-zct b { display: block; font-size: 18px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-zct small { display: block; font-size: 13px; font-weight: 700; color: #B4AECB; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
.kf-zcpp { flex: none; width: 44px; height: 44px; border-radius: 50%; border: 0; background: rgba(255,255,255,.08); color: #F3F1FA; display: grid; place-items: center; cursor: pointer; }
.kf-zcpp svg { width: 18px; height: 18px; }
.kfm-q { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.kf-qi { height: 64px; border-radius: 18px; border: 0; background: rgba(255,255,255,.05); color: #F3F1FA; display: flex; align-items: center; gap: 12px; padding: 0 10px; cursor: pointer; text-align: left; min-width: 0; }
.kf-qi.skel { animation: kfsk 1.2s ease-in-out infinite alternate; }
.kf-qc { width: 44px; height: 44px; border-radius: 12px; overflow: hidden; flex: none; display: block; }
.kf-qc img, .kf-qc svg, .kf-qc .cover { width: 100%; height: 100%; object-fit: cover; display: block; }
.kf-qi > span:last-child { min-width: 0; }
.kf-qi b, .kf-qi small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kf-qi b { font-size: 17px; font-weight: 800; }
.kf-qi small { font-size: 14px; font-weight: 700; color: #B4AECB; }
.kfs { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
/* 0.82.0: the music player: the speakers in a row at the top, the record player and its controls below */
.kfm2 { height: 100%; display: flex; flex-direction: column; gap: 22px; }
.kfm2 > .kf-zs { flex: none; display: flex; gap: 10px; overflow-x: auto; scrollbar-width: none; padding: 3px; margin: -3px; }
.kfm-main { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 520px) minmax(0, 1fr); gap: 40px; align-items: start; }
.kfm-main .kfm-side { padding-top: 0; }
.kfm-main .kfm-title { font-size: 52px; }
.kfm-main .kfm-ctl { margin-top: 16px; }
.kfm-main .kf-vol.big { margin-top: 18px; }
.kfm-qh { font-size: 15px; font-weight: 800; letter-spacing: .06em; color: #B4AECB; text-transform: uppercase; margin: 34px 0 12px; }
.kfm2 .kf-zc { width: 236px; }
.kfs-pick { flex: 1; min-width: 0; display: flex; align-items: center; gap: 14px; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; padding: 0; cursor: pointer; }
.kfs-pick > div { flex: 1; min-width: 0; }

.kfs-lock { flex: none; height: 44px; padding: 0 16px; border: 0; border-radius: 22px; background: rgba(255,255,255,.08); color: #D7D2EA; display: flex; align-items: center; gap: 8px; font: 800 15px var(--font-body, Inter, system-ui, sans-serif); cursor: pointer; }
.kfs-lock svg { width: 18px; height: 18px; }
.kfs-lock.on { background: rgba(255,161,92,.22); color: #FFB37A; }
.kfs-c { height: 150px; border-radius: 26px; padding: 18px 20px; background: rgba(255,255,255,.045); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.06); display: flex; flex-direction: column; justify-content: space-between; min-width: 0; }
.kfs-c.on { background: linear-gradient(150deg, rgba(255,161,92,.18), rgba(255,255,255,.04) 70%); box-shadow: inset 0 0 0 1.5px rgba(255,161,92,.45); }
.kfs-h { display: flex; align-items: center; gap: 14px; }
.kfs-h > div { flex: 1; min-width: 0; }
.kfs-pic { width: 64px; height: 64px; border-radius: 16px; overflow: hidden; flex: none; display: grid; place-items: center; background: rgba(255,255,255,.06); }
.kfs-pic img, .kfs-pic svg { max-width: 100%; max-height: 100%; }
.kfs-h b { display: flex; align-items: center; gap: 8px; font-size: 21px; font-weight: 800; white-space: nowrap; overflow: hidden; }
.kfs-h b svg { width: 20px; height: 20px; flex: none; }
.kfs-c.on .kfs-h b svg { color: #FF9F5A; }
.kfs-c.cur { box-shadow: inset 0 0 0 2.5px #9C8CFF; }
.kfs-h small { display: block; font-size: 15px; font-weight: 700; color: #B4AECB; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kfs-h .kf-round { width: 52px; height: 52px; }
.kfs-f { display: flex; align-items: center; gap: 14px; }
.kfs-f .kf-vol { margin: 0; flex: 1; }
.kfs-g { margin-left: auto; display: flex; align-items: center; gap: 10px; font-size: 14px; font-weight: 800; color: #B4AECB; white-space: nowrap; }
.kfs-g .kf-sw { margin: 0; }
.kfs-b { position: absolute; left: 36px; right: 36px; bottom: 28px; display: flex; gap: 12px; }
.kfx-q { display: flex; align-items: center; gap: 10px; height: 52px; border-radius: 26px; padding: 0 8px 0 18px; margin-bottom: 16px; background: rgba(255,255,255,.08); box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); color: #B4AECB; }
.kfx-q:focus-within { box-shadow: inset 0 0 0 2px rgba(98,182,255,.6); }
.kfx-q > svg { width: 20px; height: 20px; flex: none; }
.kfx-q input { flex: 1; min-width: 0; border: 0; background: none; outline: none; color: #F3F1FA; font: inherit; font-size: 17px; font-weight: 700; -webkit-appearance: none; appearance: none; }
.kfx-q input::placeholder { color: #8E87A8; }
.kfx-q input::-webkit-search-cancel-button { display: none; }
.kfx-q button { width: 38px; height: 38px; border: 0; border-radius: 19px; background: rgba(255,255,255,.1); color: #F3F1FA; display: grid; place-items: center; cursor: pointer; }
.kfx-q button svg { width: 16px; height: 16px; }
.kfx-t small { display: block; font-size: 12px; font-weight: 700; color: #B4AECB; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kfx-t.art .kfx-c { border-radius: 50%; }
.kfx-chips { display: flex; gap: 10px; overflow-x: auto; scrollbar-width: none; }
.kfx-chips::-webkit-scrollbar { display: none; }
.kf-chip.big { height: 44px; padding: 0 20px; border-radius: 22px; font-size: 16px; max-width: 220px; }
.kfx-grid { margin-top: 22px; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 16px; }
.kfx-t { border: 0; padding: 0; background: none; color: #F3F1FA; text-align: left; cursor: pointer; min-width: 0; }
.kfx-t.skel { aspect-ratio: 1; border-radius: 20px; background: rgba(255,255,255,.06); animation: kfsk 1.2s ease-in-out infinite alternate; }
.kfx-c { display: block; aspect-ratio: 1; border-radius: 20px; overflow: hidden; box-shadow: 0 10px 24px rgba(0,0,0,.35); }
.kfx-c img, .kfx-c svg, .kfx-c .cover { width: 100%; height: 100%; object-fit: cover; display: block; }
.kfx-t b { display: block; font-size: 15px; font-weight: 800; margin-top: 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kfx-mini { position: absolute; left: 36px; right: 36px; bottom: 28px; height: 64px; border-radius: 22px; background: rgba(255,255,255,.05); display: flex; align-items: center; gap: 14px; padding: 0 10px; }
.kfx-mini > div { flex: 1; min-width: 0; }
.kfx-mini b, .kfx-mini small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kfx-mini b { font-size: 17px; font-weight: 800; }
.kfx-mini small { font-size: 13px; font-weight: 700; color: #B4AECB; }
.kfx-mini .kf-round.main { width: 48px; height: 48px; }
/* Biler */
.kfb { display: grid; grid-template-columns: 580px 1fr; gap: 24px; height: 100%; }
.kfb-tn, .kfb-wk { border-radius: 28px; padding: 22px 24px; min-width: 0; overflow: hidden; display: flex; flex-direction: column; }
.kfb-tn { background: linear-gradient(170deg, rgba(110,90,200,.22), rgba(255,255,255,.03) 60%); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); }
.kfb-th { display: flex; align-items: center; gap: 16px; }
.kfb-th > div { flex: 1; }
.kfb-th b { display: block; font-size: 28px; font-weight: 800; }
.kfb-th small { font-size: 16px; font-weight: 600; color: #B4AECB; }
.kfb-moon { width: 56px; height: 56px; border-radius: 16px; background: rgba(110,90,200,.3); display: grid; place-items: center; color: #F5C84B; }
.kfb-moon svg { width: 24px; height: 24px; }
.kfb-np { padding: 8px 22px; border-radius: 14px; background: rgba(74,222,128,.14); text-align: center; }
.kfb-np b { font-size: 22px; color: #4ADE80; }
.kfb-np small { display: block; font-size: 13px; color: #8FE3AE; }
.kfb-tn h3 { font-size: 26px; font-weight: 800; letter-spacing: -.01em; margin-top: 20px; }
.kfb-tn p { margin: 6px 0 0; font-size: 16px; font-weight: 600; color: #B4AECB; }
.kfb-pic { position: relative; height: 158px; margin-top: 6px; }
.kfb-cars { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: auto; }
.kfb-car { position: relative; border: 0; border-radius: 22px; padding: 16px 18px; background: rgba(255,255,255,.05); box-shadow: inset 0 2px 0 var(--c); color: #F3F1FA; text-align: left; cursor: pointer; min-width: 0; }
.kfb-cn { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.kfb-cn b { font-size: 17px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kfb-cn svg { width: 16px; height: 16px; transform: rotate(-90deg); color: #B4AECB; flex: none; }
.kfb-cp { display: block; font-size: 36px; font-weight: 800; letter-spacing: -.02em; margin-top: 4px; }
.kfb-car small { display: block; font-size: 13px; font-weight: 700; color: #B4AECB; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kfb-car small.ok { color: #4ADE80; }
.kfb-pr { margin-top: 12px; border-radius: 18px; background: rgba(255,255,255,.05); padding: 12px 16px; }
.kfb-pr > div:first-child { display: flex; justify-content: space-between; font-size: 13px; font-weight: 700; color: #B4AECB; }
.kfb-bars { display: flex; align-items: flex-end; gap: 3px; height: 44px; margin-top: 8px; }
.kfb-bars i { flex: 1; border-radius: 3px 3px 1px 1px; }
.kfb-bars i.now { box-shadow: -2px 0 0 #F3F1FA; }
.kfb-wk { box-shadow: inset 0 0 0 1.5px rgba(74,222,128,.25); background: rgba(255,255,255,.02); }
.kfb-wh { display: flex; align-items: center; gap: 12px; }
.kfb-wh i { width: 12px; height: 12px; border-radius: 50%; background: #4ADE80; box-shadow: 0 0 0 4px rgba(74,222,128,.18); }
.kfb-wh b { font-size: 26px; font-weight: 800; }
.kfb-leg { display: flex; flex-wrap: wrap; gap: 18px; margin-top: 10px; font-size: 15px; font-weight: 700; color: #D7D2EA; }
.kfb-leg span { display: flex; align-items: center; gap: 8px; }
.kfb-leg i { width: 12px; height: 12px; border-radius: 3px; }
.kfb-leg i.pr { width: 18px; height: 3px; border-radius: 2px; background: #F3F1FA; }
.kfb-tabs { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; margin-top: 14px; }
.kfb-dt { border: 0; border-radius: 16px; background: transparent; color: #D7D2EA; padding: 8px 0; cursor: pointer; }
.kfb-dt b, .kfb-dt small { display: block; }
.kfb-dt b { font-size: 16px; font-weight: 800; }
.kfb-dt small { font-size: 14px; font-weight: 700; }
.kfb-dt.on { background: #F3F1FA; color: #15121F; }
.kfb-chw { position: relative; margin-top: 10px; height: 150px; border-radius: 18px; overflow: hidden; background: rgba(255,255,255,.03); flex: none; }
.kfb-ch { position: absolute; inset: 0; width: 100%; height: 100%; }
.kfb-pl { fill: none; stroke: #F3F1FA; stroke-width: 2; vector-effect: non-scaling-stroke; }
.kfb-ch polyline, .kfb-ch circle { vector-effect: non-scaling-stroke; }
.kfb-zero { stroke: rgba(255,255,255,.18); stroke-dasharray: 4 6; vector-effect: non-scaling-stroke; }
.kfb-now { stroke: #F3F1FA; stroke-width: 2; vector-effect: non-scaling-stroke; }
.kfb-nu { position: absolute; bottom: 6px; transform: translateX(-50%); padding: 2px 10px; border-radius: 10px; background: #F3F1FA; color: #15121F; font-size: 12px; font-weight: 800; }
.kfb-row { margin-top: 12px; }
.kfb-rn { border: 0; background: none; color: #F3F1FA; display: flex; align-items: center; gap: 10px; padding: 0; cursor: pointer; font: inherit; }
.kfb-rn i { width: 10px; height: 10px; border-radius: 50%; }
.kfb-rn b { font-size: 19px; font-weight: 800; }
.kfb-rn svg { width: 16px; height: 16px; transform: rotate(-90deg); color: #B4AECB; }
.kfb-cells { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; margin-top: 8px; }
.kfb-cell { height: 66px; border: 0; border-radius: 16px; background: rgba(255,255,255,.04); box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.12); color: #F3F1FA; cursor: pointer; }
.kfb-cell small { display: block; font-size: 13px; font-weight: 700; color: #B4AECB; }
.kfb-cell b { display: block; font-size: 22px; font-weight: 800; }
.kfb-cell.on { box-shadow: inset 0 0 0 2px var(--c); background: color-mix(in srgb, var(--c) 14%, transparent); }
.kfb-cell.off b { color: #8C86A6; }
/* Madplan */
.kfd { display: grid; grid-template-columns: 1fr 430px; gap: 36px; height: 100%; }
.kfd-l { display: grid; grid-template-columns: 300px 1fr; gap: 44px; align-items: start; min-width: 0; }
.kfd-plate svg { display: block; width: 300px; height: 300px; filter: drop-shadow(0 18px 30px rgba(0,0,0,.4)); animation: kffloat 6s ease-in-out infinite; }
.kfd-info { min-width: 0; }
.kfd-info h3 { font-size: 54px; font-weight: 900; letter-spacing: -.03em; line-height: 1.05; margin: 4px 0 0; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.kfd-info .kf-tags { margin-top: 14px; }
.kfd-info h4 { margin-top: 26px; }
.kfd-steps { margin: 0; padding: 0; list-style: none; counter-reset: s; display: flex; flex-direction: column; gap: 12px; }
.kfd-steps li { counter-increment: s; display: flex; gap: 14px; font-size: 18px; font-weight: 700; line-height: 1.3; }
.kfd-steps li::before { content: counter(s); flex: none; width: 30px; height: 30px; border-radius: 50%; background: rgba(255,122,107,.18); color: #FF8A80; display: grid; place-items: center; font-size: 14px; font-weight: 800; }
.kfd-ing { display: flex; flex-wrap: wrap; gap: 8px; }
.kfd-ing span { height: 40px; padding: 0 14px; border-radius: 14px; background: rgba(255,255,255,.07); display: inline-flex; align-items: center; font-size: 15px; font-weight: 800; }
.kfd-r { display: flex; flex-direction: column; gap: 12px; min-width: 0; overflow: hidden; }
.kfd-day { display: flex; align-items: center; gap: 18px; padding: 14px 18px; border-radius: 22px; background: rgba(255,255,255,.05); }
.kfd-day.on { background: rgba(156,140,255,.18); box-shadow: inset 0 0 0 2px #9C8CFF; }
.kfd-dd { width: 50px; text-align: center; flex: none; }
.kfd-dd small { display: block; font-size: 13px; font-weight: 800; color: #B4AECB; }
.kfd-dd b { display: block; font-size: 28px; font-weight: 800; line-height: 1; }
.kfd-pl svg { display: block; width: 60px; height: 60px; }
.kfd-dt { min-width: 0; }
.kfd-dt b, .kfd-dt small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kfd-dt b { font-size: 20px; font-weight: 800; }
.kfd-dt small { font-size: 15px; font-weight: 700; color: #B4AECB; }
.kfd-b { position: absolute; left: 36px; bottom: 28px; display: flex; gap: 12px; }
/* 0.80.0 (Let): Madplan with more, the shopping list and the budget */
.kfd.more .kfd-l { grid-template-columns: 230px 1fr; gap: 26px; }
.kfd.more .kfd-plate svg { width: 230px; height: 230px; }
.kfd-cook { height: 52px; border-radius: 18px; font-size: 17px; margin-top: 16px; }
.kfd-note { margin: 0; font-size: 17px; font-weight: 600; line-height: 1.4; color: #D7D2EA; }
.kfd-x { position: absolute; left: 36px; bottom: 28px; width: calc(100% - 72px - 466px); display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.kfd-x.n1 { grid-template-columns: 1fr; }
.kfd.xtra .kfd-b { display: none; }
.kfd-xb { position: relative; border-radius: 26px; background: rgba(255,255,255,.045); box-shadow: inset 0 0 0 1px rgba(255,255,255,.07); padding: 18px 20px; min-height: 232px; display: flex; flex-direction: column; gap: 8px; }
.kfd-xh { display: flex; align-items: center; gap: 10px; font-size: 19px; font-weight: 800; margin-bottom: 4px; }
.kfd-xh svg { width: 20px; height: 20px; color: #4ADE80; }
.kfd-xb:nth-child(2) .kfd-xh svg { color: #F5C84B; }
.kfd-xh span { margin-left: auto; height: 28px; padding: 0 12px; border-radius: 14px; background: rgba(74,222,128,.16); color: #7BEAA4; font-size: 14px; font-weight: 800; display: inline-flex; align-items: center; }
.kfd-xr { display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 12px; border-radius: 12px; background: rgba(255,255,255,.04); font-size: 15px; font-weight: 700; }
.kfd-xr i { width: 20px; height: 20px; border-radius: 6px; box-shadow: inset 0 0 0 2px rgba(255,255,255,.3); flex: none; }
.kfd-xr b { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kfd-xr small { margin-left: auto; color: #B4AECB; font-size: 14px; }
.kfd-xm { font-size: 14px; font-weight: 700; color: #B4AECB; padding: 0 2px; }
.kfd-xb .kf-btn { margin-top: auto; height: 48px; border-radius: 16px; justify-content: center; font-size: 16px; }
.kfd-xv { display: flex; align-items: baseline; gap: 8px; }
.kfd-xv b { font-size: 38px; font-weight: 800; letter-spacing: -.02em; }
.kfd-xv small { font-size: 16px; font-weight: 700; color: #B4AECB; }
.kfd-xbar { height: 10px; border-radius: 5px; background: rgba(255,255,255,.1); }
.kfd-xbar i { display: block; height: 100%; border-radius: 5px; background: #F5C84B; }
/* Let's popups stand still */
.kl-still *, .kl-still *::before, .kl-still *::after { animation: none !important; transition: none !important; }
/* 0.82.2: the record turns in Let's popup too (only the record: nothing else moves), and the song's bar glides */
.kl-still .dk.on .dk-turn { animation: dkspin 3.2s linear infinite !important; animation-play-state: running !important; }
.kl-still .kfm-bar i { transition: width 1s linear !important; }
@media (prefers-reduced-motion: reduce) { .kl-still .dk.on .dk-turn { animation: none !important; } }
/* Sikkerhed and Kalender: Hverdagsro's own pages, in the design's frame */
.kf-pg-sikkerhed .sx { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); grid-template-areas: "plan status" "plan side"; grid-template-rows: auto 1fr; gap: 18px; }
.kf-pg-sikkerhed .sx-grid { display: contents; }
.kf-pg-sikkerhed .sx-status { grid-area: status; margin: 0; }
.kf-pg-sikkerhed .sx-tabs { display: none; }
.kf-pg-sikkerhed .sx-plan { grid-area: plan; margin: 0; }
.kf-pg-sikkerhed .sx-side { grid-area: side; margin: 0; }
@media (max-width: 1100px) { .kfm-top, .kfm-bot { grid-template-columns: 1fr 1fr; } .kfb { grid-template-columns: 1fr 1fr; } .kfd { grid-template-columns: 1fr 340px; } .kfd-l { grid-template-columns: 200px 1fr; } .kfd-plate svg { width: 200px; height: 200px; } .kfx-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }

/* the quick menu (+): the design's big popup in the middle, the field at the top */
.hv-app.kk-full .qs { left: 24px; right: 24px; top: 24px; bottom: 24px; margin: auto; width: auto; height: auto; max-width: 1232px; max-height: 752px; border-radius: 34px; padding: 28px 36px; background: linear-gradient(165deg, #221D38, #15121F 60%); box-shadow: 0 40px 90px rgba(0,0,0,.55), inset 0 0 0 1px rgba(255,255,255,.07); }
.hv-app.kk-full .qs-grab { display: none; }
.hv-app.kk-full .qs-top { order: 0; cursor: default; }
.hv-app.kk-full .qs-title h2 { font-size: 34px; }
.hv-app.kk-full .qs-title small { font-size: 13px; }
.hv-app.kk-full .qs-x { width: 56px; height: 56px; border-radius: 28px; background: rgba(255,255,255,.12); }
.hv-app.kk-full .qs-bar { order: 1; margin: 12px 0 18px; min-height: 76px; border-radius: 24px; box-shadow: inset 0 0 0 2px #9C8CFF; background: rgba(255,255,255,.05); }
.hv-app.kk-full .qs-bar input, .hv-app.kk-full .qs-ghost, .hv-app.kk-full .qs-hints { font-size: 22px; }
.hv-app.kk-full .qs-body { order: 2; gap: 22px; }
.hv-app.kk-full .qs-fill { margin-top: 0; }
.hv-app.kk-full .qs-toast { order: 3; }
.hv-app.kk-full .qs-h h3 { font-size: 15px; letter-spacing: .06em; text-transform: uppercase; color: #B4AECB; }
.hv-app.kk-full .qs-cars { grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); }
.hv-app.kk-full .qs-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 14px; }
.hv-app.kk-full .qs-rows { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }
@media (prefers-reduced-motion: reduce) { .kk.full *, .kf-float, .kf-bin.on, .kf-ping { animation: none !important; } .kk.full .kk-c, .kk.full .kk-trk { transition: none !important; } }
`;
