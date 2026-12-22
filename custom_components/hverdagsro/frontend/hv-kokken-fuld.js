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
import { esc, startOfDay } from "./hv-core.js";
import { own } from "./hv-text.js";
import { svg } from "./hv-icons.js";
import { priceSlots, hourly, levelOf, priceUnit } from "./hv-cheap.js";
import { evCars, priceColor, setCar } from "./hv-energy.js";
import { status as applStatus, kindName } from "./hv-appliances.js";
import { boardModel, heroHtml, primaryButtons } from "./hv-appboard.js";
import { quickSpeakers, quickZone, kitchenSpeakers, kitchenJoin, kitchenSources, kitchenBrowse, kitchenPlay, kitchenThumb, cover } from "./hv-music.js";
import { deck, position, mmss as dkTime } from "./hv-deck.js";
import { dinnerOn, mealsFor } from "./hv-lists.js";
import { quickFor, qaVisible, routineName } from "./hv-quick.js";
import { kitchenSecurity } from "./hv-security.js";
import { dishArt } from "./hv-dish.js";
import { cardRooms } from "./hv-hjemrum.js";
import { isoRoom } from "./hv-iso.js";

const pad = (n) => String(n).padStart(2, "0");
const cap = (s) => String(s || "").charAt(0).toUpperCase() + String(s || "").slice(1);
const F = { mt: "spil", src: null, path: [], urNew: false, ev: null, evWait: null, evCss: "" };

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
function plate(name, size) {
  return dishArt(name || "").replace("<svg ", `<svg width="${size}" height="${size}" `);
}
function mealDays(ctx, H) {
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
    paint(ctx);
  },
  "kf-up": (el, ev, ctx) => {
    F.path.pop();
    paint(ctx);
  },
  "kf-item": async (el, ev, ctx) => {
    const it = (F.items || [])[+el.dataset.i];
    if (!it) return;
    if (!it.can_play && it.can_expand) {
      F.path.push({ id: it.media_content_id, type: it.media_content_type });
      return paint(ctx);
    }
    if (await kitchenPlay(ctx, el.dataset.lead, it)) {
      F.mt = "spil";
      paint(ctx);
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
@media (prefers-reduced-motion: reduce) { .kk.full *, .kf-float, .kf-bin.on, .kf-ping { animation: none !important; } .kk.full .kk-c, .kk.full .kk-trk { transition: none !important; } }
`;
