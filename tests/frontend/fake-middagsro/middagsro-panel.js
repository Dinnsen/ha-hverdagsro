/* A stand-in for Middagsro's panel module in the tests: the same exports and the few methods Hverdagsro builds on.
   (Run the tests with MIDDAGSRO_STATIC=<Middagsro's frontend folder> to use the real one.) */
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

class Rema1000Panel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._tab = "home";
    this.shadowRoot.addEventListener("click", (ev) => this._onClick(ev));
  }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._load();
  }
  set narrow(v) {
    this._narrow = v;
  }
  set panel(v) {
    this._panel = v;
  }
  get _path() {
    return this._tab;
  }
  connectedCallback() {
    if (this._hass && !this._state) this._load();
  }
  disconnectedCallback() {}
  async _load() {
    this._state = await this._hass.callWS({ type: "middagsro/state" });
    this._plan = this._state.latest_plan;
    this._render();
  }
  _onClick(ev) {
    const el = ev.target.closest("[data-action]");
    if (!el) return;
    const { action, arg } = el.dataset;
    if (action === "tab") {
      this._tab = arg;
      this._render();
    } else if (action === "v3-fab") this._v3QkOpen();
  }
  _v3QkOpen() {
    this.shadowRoot.querySelector("#v3-fab").classList.add("open");
  }
  _v3QkClose() {
    this.shadowRoot.querySelector("#v3-fab").classList.remove("open");
  }
  _render() {
    const root = this.shadowRoot;
    if (!root.querySelector("#content"))
      root.innerHTML = `<style>.open{outline:1px solid}</style><div class="v3 hdr-host"><header class="hdr small" id="hdr"><div class="toolbar">Middagsro</div><div id="hdr-body"></div></header></div><div class="v3 fab" id="v3-fab"></div><main id="content"></main>`;
    root.querySelector("#content").innerHTML = this._tab === "shopping" ? this._shoppingView() : this._planView();
    this._v3Header();
  }
  _v3Header() {
    const hdr = this.shadowRoot.querySelector("#hdr");
    if (!hdr || this._embed) return;
    hdr.classList.toggle("big", this._tab === "home");
    this.shadowRoot.querySelector("#hdr-body").innerHTML = this._v3HeaderBody();
  }
  // as the real one: the street's text and the budget on the front page, the page's title elsewhere
  _v3HeaderBody() {
    return this._tab === "home" ? `<div class="glass budget-glass">${this._v3HeroBudget()}</div>` : `<h1>${esc(this._tab)}</h1>`;
  }
  _v3Tonight() {
    return "Ingen ret i aften.";
  }
  _v3HeroBudget() {
    const w = this._state?.budget?.week || {};
    return `<div class="hb-top"><b class="num">${(w.budget || 0) - (w.spent || 0)} kr.</b></div>
    <div class="hb-book"><label class="hb-amt"><input data-bind="v3amt" placeholder="Kontér et beløb"><span>kr.</span></label><button class="hb-go" data-action="v3-book" data-arg="hero">Kontér</button></div>
    <div class="hb-quick"><button class="hb-link" data-action="tab" data-arg="budget">Se økonomi ›</button></div>`;
  }
  _planView() {
    return `<div class="v3 plan">${(this._plan?.days || []).map((d) => `<article class="prow"><h3>${esc(d.dish)}</h3></article>`).join("")}</div>`;
  }
  _shoppingView() {
    return `<div class="card rema"><div class="kicker">REMA-appens liste</div>${(this._state?.rema_list?.items || []).map((i) => `<div class="ri">${esc(i.name)}</div>`).join("")}</div>`;
  }
}

if (!customElements.get("middagsro-panel")) customElements.define("middagsro-panel", Rema1000Panel);
const STYLE = "";
export { Rema1000Panel, STYLE, esc };
