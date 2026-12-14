/* Middagsro inside Hverdagsro.
   The Madplan page and the shopping list are Middagsro's own pages (the street with the shop, the week's food budget,
   the meal plan's day cards and the shopping list), drawn by Middagsro's panel code, so the two apps look and work
   the same and can never disagree. Middagsro's panel module is loaded from Middagsro itself (the address its own
   panel uses); a subclass of its panel element shows one page without Middagsro's toolbar and tabs. Anything that
   leads to another Middagsro page opens Middagsro. Without Middagsro (or with one too old) the pages fall back to
   Hverdagsro's own. */

const TAG = "hv-middagsro";
let loading = null;
let failed = false;

/* Middagsro's panel in Home Assistant: its address and config (static_url, version, the module's address). */
export function mrPanel(hass) {
  const panels = hass?.panels || {};
  const key = Object.keys(panels).find((p) => panels[p]?.config?._panel_custom?.name === "middagsro-panel") || Object.keys(panels).find((p) => /^middagsro/.test(p));
  return key ? { key, panel: panels[key] } : null;
}

/* "ready" when the element can be used, "loading" while Middagsro's module loads, "none" without Middagsro. */
export function mrStatus(ctx) {
  if (customElements.get(TAG)) return "ready";
  if (failed) return "none";
  const found = mrPanel(ctx.hass);
  if (!found) return "none";
  if (!loading) {
    const cfg = found.panel.config || {};
    const url = cfg._panel_custom?.module_url || `${cfg.static_url || "/middagsro_static"}/middagsro-panel.js${cfg.version ? `?v=${encodeURIComponent(cfg.version)}` : ""}`;
    loading = import(/* @vite-ignore */ url)
      .then((mod) => {
        if (!define(mod)) failed = true;
      })
      .catch((err) => {
        console.warn("Hverdagsro: Middagsro could not be loaded", err);
        failed = true;
      })
      .finally(() => ctx.render(true));
  }
  return "loading";
}

/* Hands Home Assistant to the Middagsro pages on the screen (after each redraw of the page). */
export function mrAttach(ctx) {
  const found = mrPanel(ctx.hass);
  for (const el of ctx.root.querySelectorAll(TAG)) {
    if (found && el.panel !== found.panel) el.panel = found.panel;
    el.narrow = innerWidth < 870;
    el.hass = ctx.hass;
    // 0.58.1: the page's padding can change without a change of size (a page with its own top): measure again
    el._hvBleed?.();
    requestAnimationFrame(() => el._hvBleed?.());
  }
}

/* The page's element: view is Middagsro's page ("plan", "shopping"); head adds the street with the budget. */
export function mrPage(view, head = false, top = null) {
  // 0.58.1: top = { title, kicker } – the street is the page's own top, with Hverdagsro's title on it
  const at = (k, v) => (v ? ` ${k}="${String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")}"` : "");
  return `<${TAG} id="mr-${view}" view="${view}"${head ? " head" : ""}${top ? at("hv-title", top.title) + at("hv-kicker", top.kicker) : ""}></${TAG}>`;
}

function openMiddagsro(path) {
  const found = mrPanel(document.querySelector("home-assistant")?.hass);
  history.pushState(null, "", `/${found?.key || "middagsro"}/${path}`);
  window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
}

// What Hverdagsro changes in Middagsro's look: no toolbar, tabs, profile or "+" button; the street runs the full width
// of the page, right under Hverdagsro's tabs; the meal plan is only shown (it is changed in Middagsro).
const EXTRA = `
:host { min-height: 0 !important; background: none !important; display: flow-root; overflow: visible !important; }
:host main { overflow-x: clip; }
:host .toolbar, :host .tabs, :host .more-scrim, :host .more-sheet, :host .credit, :host .prof-host, :host #top { display: none !important; }
:host(:not([head])) .hdr-host { display: none !important; }
:host .hdr-host { border-radius: 0; overflow: hidden; margin: var(--hv-bleed-t, 0px) var(--hv-bleed-r, 0px) 10px var(--hv-bleed-l, 0px); }
:host .v3 .hdr.big { min-height: clamp(280px, 28vw, 360px); }
:host .v3 .hero-copy:not(.hv-copy) { display: none !important; }
/* 0.58.1: the street as the page's top: room for Hverdagsro's logo, tabs and profile row over its sky */
:host([hv-title]) .v3 .hdr.big { min-height: clamp(400px, 34vw, 480px); }
:host([hv-title]) .v3 .hdr.big::after { content: ""; position: absolute; left: 0; right: 0; top: 0; height: calc(var(--hv-top, 82px) + 40px); background: linear-gradient(180deg, rgba(8,12,32,.34), rgba(8,12,32,0)); pointer-events: none; z-index: 1; }
:host .v3 .hero-copy.hv-copy { position: relative; z-index: 2; max-width: none; margin: 0; padding: calc(var(--hv-top, 82px) + 6px) 28px 0; }
:host .v3 .hv-copy .hello { font-size: clamp(34px, 4vw, 48px); }
@media (max-width: 700px) { :host .v3 .hero-copy.hv-copy { padding: calc(var(--hv-top, 82px) - 4px) 20px 0; } :host .v3 .hv-copy .hello { font-size: 34px; } :host([hv-title]) .v3 .hdr.big .budget-glass { margin-top: calc(100vw - 150px) !important; } }
:host #v3-fab:not(.open) { display: none !important; }
:host main { padding-left: 0; padding-right: 0; max-width: none; }
:host .plan-head .pill, :host .plan-head .help-q, :host .plan-head .help-text, :host .ph-grid > div:first-child, :host .plan-head > .banner,
:host .dnd-hint, :host .plan-checks, :host .vplan-actions, :host .cat-line, :host .pr-drag, :host .prow .more-b { display: none !important; }
:host .ph-grid { justify-content: end; }
:host .plan-head > .row.between:not(:has(.seg)) { display: none !important; }
@media (max-width: 700px) { :host .v3 .hdr.big .budget-glass { margin-top: calc(100vw - 5px) !important; } }
:host .hb-book .hv-qk { flex: 1; display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 16px; border: 1px solid rgba(255,255,255,.28); border-radius: 999px; background: rgba(255,255,255,.14); color: rgba(255,255,255,.86); font: inherit; font-size: 15px; text-align: left; cursor: text; }
:host .hb-book .hv-qk svg { flex: none; opacity: .9; }
:host .hb-book .hv-qk span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;

// What changes the meal plan: not from Hverdagsro.
const EDITS = /^(day-menu|day-menu-skipped|send|open-day|plan-help|mealie-sync|v3-gen|gen-|generate|surprise|swap|move|skip)/;

const SEARCH = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;

function define(mod) {
  const Base = mod?.Rema1000Panel;
  // The methods the page is built from: a Middagsro without them is too old for this.
  const needs = ["_render", "_v3Header", "_v3HeroBudget", "_planView", "_shoppingView", "_load", "_onClick", "_v3QkOpen", "_v3QkClose"];
  if (typeof Base !== "function" || needs.some((m) => typeof Base.prototype[m] !== "function")) return false;
  if (customElements.get(TAG)) return true;

  class HvMiddagsro extends Base {
    constructor() {
      super();
      // An embedded page: no zoom lock, no swipe between tabs, no address changes and no update notes.
      this._embed = { view: "plan" };
      this._noticeShown = true;
    }

    connectedCallback() {
      this._hvView = this.getAttribute("view") || "plan";
      this._tab = this._hvView;
      this._embed = { view: this._hvView };
      super.connectedCallback();
      this._hvWatch();
      // The street runs from edge to edge of Hverdagsro's page, whatever its width.
      const host = this.getRootNode()?.host;
      if (host && window.ResizeObserver && !this._hvRO) {
        this._hvRO = new ResizeObserver(() => this._hvBleed());
        this._hvRO.observe(host);
        this._hvRO.observe(this);
        // 0.58.1: the page's padding changes when it becomes a page with its own top (its content box changes)
        const main = this.closest("main");
        if (main) this._hvRO.observe(main);
      }
    }

    _hvBleed() {
      const host = this.getRootNode()?.host;
      if (!host || !this.hasAttribute("head")) return;
      const hr = host.getBoundingClientRect(), r = this.getBoundingClientRect();
      const left = Math.max(0, r.left - hr.left), right = Math.max(0, hr.left + host.clientWidth - r.right);
      // 0.58.1: up to the top of the page's main area, whatever lies between (padding, a page change's wrapper)
      const main = this.closest("main");
      const top = main ? Math.max(0, Math.round(r.top - main.getBoundingClientRect().top)) : 0;
      this.style.setProperty("--hv-bleed-l", `${-left}px`);
      this.style.setProperty("--hv-bleed-r", `${-right}px`);
      this.style.setProperty("--hv-bleed-t", `${-top}px`);
    }

    disconnectedCallback() {
      super.disconnectedCallback();
      this._hvRO?.disconnect();
      this._hvRO = null;
      clearTimeout(this._hvT);
      const unsub = this._hvUnsub;
      this._hvUnsub = null;
      unsub?.then((u) => u?.()).catch(() => {});
    }

    set hass(hass) {
      super.hass = hass;
      this._hvWatch();
    }

    get hass() {
      return this._hass;
    }

    // Changes from elsewhere (the other parent's phone, a new plan) show up here right away.
    _hvWatch() {
      if (this._hvUnsub || !this.isConnected || !this._hass?.connection) return;
      this._hvUnsub = this._hass.connection
        .subscribeMessage(() => {
          clearTimeout(this._hvT);
          this._hvT = setTimeout(() => this._state && this._load(true), 500);
        }, { type: "middagsro/subscribe" })
        .catch(() => null);
    }

    // Another Middagsro page (a recipe, the economy page …) opens Middagsro itself.
    _onClick(ev) {
      const el = ev.target.closest?.("[data-action]");
      const action = el?.dataset.action;
      if (action === "tab") {
        if (el.dataset.arg && el.dataset.arg !== this._hvView) openMiddagsro(el.dataset.arg);
        return;
      }
      // A day opens its recipe in Middagsro; the plan itself is changed there, not here.
      if (action === "hv-recipe") return openMiddagsro(`recipes/${String(el.dataset.arg || "").split("|").pop()}`);
      if (action === "hv-open") return openMiddagsro(el.dataset.arg || "plan");
      if (action === "hv-none" || (this._hvView === "plan" && EDITS.test(action || ""))) return;
      super._onClick(ev);
    }

    _render() {
      if (this._hvView && this._tab !== this._hvView) {
        const path = this._path || this._tab;
        this._tab = this._hvView;
        openMiddagsro(path);
      }
      super._render();
      const root = this.shadowRoot;
      // On Lister the shop's own list (what is on it right now) comes first; the basket and the offers follow.
      const content = root?.querySelector("#content");
      if (this._hvView === "shopping" && content) {
        const list = [...content.children].filter((el) => el.classList.contains("shopv") && el.querySelector('[data-action="clear-list"]')).at(-1);
        const first = content.querySelector("#status")?.nextElementSibling;
        if (list && first && list !== first) content.insertBefore(list, first);
      }
      this._hvBleed();
      requestAnimationFrame(() => this._hvBleed());
      if (root && !root.querySelector("style[data-hv]")) {
        const style = document.createElement("style");
        style.dataset.hv = "";
        style.textContent = EXTRA;
        root.appendChild(style);
      }
    }

    // The street as on Middagsro's front page: the greeting, tonight's dinner and the week's budget.
    _v3Header() {
      if (!this.hasAttribute("head")) return;
      this._hvAsHome(() => super._v3Header());
    }

    _v3SceneTick() {
      if (!this.hasAttribute("head")) return;
      this._hvAsHome(() => super._v3SceneTick?.());
    }

    _hvAsHome(fn) {
      const embed = this._embed, tab = this._tab;
      this._embed = null;
      this._tab = "home";
      try {
        fn();
      } finally {
        this._embed = embed;
        this._tab = tab;
      }
    }

    // While Middagsro's quick field is open, Hverdagsro's own + button steps aside (see hv-lists' css).
    _v3QkOpen() {
      this.setAttribute("qk", "");
      super._v3QkOpen();
    }

    _v3QkClose() {
      super._v3QkClose();
      this.removeAttribute("qk");
    }

    // The street without the date, the greeting and tonight's dinner: only the week's budget.
    _v3HeaderBody() {
      if (this._tab !== "home" || !this._state) return super._v3HeaderBody();
      const title = this.getAttribute("hv-title");
      if (!title) return `<div class="glass budget-glass">${this._v3HeroBudget()}</div>`;
      // the page's top: the date, "Madplan", tonight's dinner (as on Middagsro's front page) and the budget
      const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      let tonight = "";
      try {
        tonight = typeof this._v3Tonight === "function" ? this._v3Tonight() : "";
      } catch (err) {
        tonight = "";
      }
      return `<div class="hero-copy hv-copy"><div class="kicker light">${esc(this.getAttribute("hv-kicker") || "")}</div><h1 class="hello">${esc(title)}</h1>${tonight ? `<p class="hero-sub">${tonight}</p>` : ""}</div><div class="glass budget-glass">${this._v3HeroBudget()}</div>`;
    }

    // The meal plan as it is: no new plan, no freezer plan, no drag handles, no day menu.
    _planView() {
      if (!this._plan) return `<div class="card"><h2>Ingen madplan endnu</h2><p class="sub">Madplanen laves i Middagsro.</p><button class="btn" data-action="hv-open" data-arg="plan">Åbn Middagsro ›</button></div>`;
      return super._planView();
    }

    _v3GenCard() {
      return "";
    }

    _freezerCard() {
      return "";
    }

    _v3Prow(e, i) {
      return super
        ._v3Prow(e, i, false)
        .replace(/data-action="day-menu-skipped"/g, 'data-action="hv-none"')
        .replace(/data-action="day-menu"/g, 'data-action="hv-recipe"')
        .replace(/<span class="pr-meta">Tryk for at ændre<\/span>/, "");
    }

    // The amount field is Middagsro's quick field: an amount is booked, a word finds the item for the list.
    _v3HeroBudget() {
      const html = super._v3HeroBudget();
      return html.replace(
        /<div class="hb-book">[\s\S]*?<\/button><\/div>/,
        `<div class="hb-book"><button class="hv-qk" data-action="v3-fab" aria-label="Kontér et beløb eller tilføj en vare">${SEARCH}<span>Kontér beløb eller tilføj vare …</span></button></div>`
      );
    }
  }
  customElements.define(TAG, HvMiddagsro);
  return true;
}
