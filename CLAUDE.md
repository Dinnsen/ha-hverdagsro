# Hverdagsro — notes for Claude

Hverdagsro is a Home Assistant custom integration (HACS) with its own panel: a calm family app (home, rooms, calendar,
tasks, meal plan, electricity prices, appliances, security). It ships to any household, so everything must be generic
and data-driven: no family-specific names, entity ids, pictures or house data in code, tests or docs.

## Working with the owner
- Write to the owner in **Danish**. Little descriptive text in the UI; explanations go behind a "?".
- UI redesigns are prototyped first as a Design canvas artifact; a build must match the approved design 1:1.
- Don't delete earlier designs — build new versions beside them.
- Logo, menu and profile live inside the page top (no separate app bar). Must work on iPhone (390), tablet (1280,
  also a shared tablet lying flat) and PC.
- When a release is ready: merge, release, install via HACS on his HA, restart HA, check the logs.
- Current status and next steps: `handoff/NEXT.md` (keep it updated at the end of every work session).

## Layout
- `custom_components/hverdagsro/` — Python backend (`__init__.py`, `family.py` storage/panel_state, `validation.py`,
  `planner.py` appliance planning, `looks.py` scene look capture, `model3d.py` the 3D house's private files,
  `diagnostics.py`, websocket API).
- `custom_components/hverdagsro/frontend/` — vanilla JS ES modules, no build step. `hverdagsro-panel.js` is the panel
  element; modules register in its MODULES list; `hv-core.js` holds the module contract and ctx API; texts are Danish
  in code with English tables per module (`hv-text.js`, `withModule`). Key modules: `hv-home.js` (Hjem),
  `hv-hjemrum.js` (room picker), `hv-rumkort.js` (the room card on Hjem and its popup with the room's layers), `hv-forside.js` (Hjem's card order, Ret forsiden), `hv-husfront.js` (the house from the front at the top of the pages), `hv-room5.js` + `hv-r5-*.js` (room page and its layers), `hv-iso.js` (isometric room
  renderer), `hv-rooms.js`, `hv-house.js` (Husbyggeren), `hv-appboard.js` / `hv-appliances.js` (appliances),
  `hv-music.js` (Musik, and the player card rooms share) + `hv-deck.js` (record player, volume knob),
  `hv-flow.js` (page changes), `hv-kokken.js` (Køkkenskærmen: the kitchen tablet's full-screen layer and the big weather popup) + `hv-kokken-fuld.js` (its Fuld look, `?udgave=fuld`) + `hv-kokken-let.js` (Let's light popups) + `hv-dish.js` (Middagsro's dish drawings), `hv-m3.js` + `hv-m3-*.js` (3D-hus: import, workers, 3D room view, Husbyggeren with 3D), `hv-elpris.js`, `hv-quick.js` (+ menu, routines), `hv-decor.js` (holidays/occasions), `hv-style*.js`.
- `tests/` — pytest (runs in CI only; no PyPI access in the sandbox) and `tests/frontend/` Playwright smoke runs
  against a fake HA (`mock-*.js`, `harness.html`). `tests/frontend/private/` is gitignored — use it for local
  fixtures with the owner's real data; never commit them.

## Checks
```
export NODE_PATH=/tmp/pwnode/node_modules PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers   # sandbox paths; adjust
node tests/frontend/smoke.mjs                 # all (~210 runs, ~20 min); --only core,rum,hjem,appl,price,rut,stem,...
node tests/frontend/unit.mjs
ruff check . && ruff format --check .
```
Screenshots: `node tests/frontend/run.mjs --view hjem --narrow --width 390 --height 844 [--dark] [--lang en] --out x.png [--eval "..."]`.
Price smoke checks are time-of-day robust since 0.33.0.

## Release flow (gh CLI; GraphQL is blocked in the sandbox, use REST)
1. Branch `feat/<version>`; bump `manifest.json` version; CHANGELOG entry (English, user-facing).
2. Push; open PR via `gh api repos/Dinnsen/ha-hverdagsro/pulls -f title=... -f head=... -f base=main -f body=...`.
3. Wait for check-runs (validate, validate-hacs, ruff, pytest, smoke) on the head SHA; merge with
   `gh api -X PUT repos/Dinnsen/ha-hverdagsro/pulls/<n>/merge -f merge_method=squash`.
4. The release workflow tags from the manifest; confirm with `gh api repos/Dinnsen/ha-hverdagsro/releases/latest`.
5. On his HA (HA MCP tools): HACS `update_information` + `download` the version, `ha_restart`, then
   `ha_get_logs source=system integration=hverdagsro`.

## Gotchas
- Home Assistant's `formatEntityState(st, value)` ignores its second argument on his version — use `formatAs`
  (hv-cheap.js) with a copied state object.
- Home Connect delayed start: `home_connect.set_program_and_options` with start_in/finish_in relative options; the
  machine's status is its `operation_state` sensor on the same device.
- Hue scenes have no light list; Stemninger draws them from captured looks (`looks.py`).
- Safari < 16.4: no regex lookbehind anywhere in the frontend (it breaks the whole panel).
- iPhone performance: no CSS filter/backdrop-filter/blend on large image layers; render only what is on.
