# Hverdagsro — handoff (status and next steps)

Last updated: 2026-12-09. Read `CLAUDE.md` first. Write to the owner in Danish.

## Released
- 0.33.0 (installed on the owner's HA): isometric doll's-house room tops (`hv-iso.js`), Hurtighjul room picker
  (`hv-hjemrum.js`, tap Rum = list, hold = wheel), Stemninger "rummet oplyst" with scene look capture (`looks.py`),
  appliance popups with the design's hero animations (`hv-appboard.js`), routines ask the script's own fields and open
  as a bottom sheet on phones (`hv-quick.js`).

## In progress
### 0.34.0 — room picker "Kamera" (branch `feat/0.34.0`, WORK IN PROGRESS, stopped 2026-12-09 18:18)
State when stopped (pushed as-is, NOT tested end-to-end, NOT released):
- Done (syntax-checked, not run through smoke/pytest):
  - Backend: `validation.py` `_husbillede()` schema (day/night picture URLs, size, affine cm→px, anchors, rooms
    {poly, pin, cut}, lights [{entity, url, x, y, tints:[{hue,url}]}]) with caps in `const.py`
    (MAX_HUSBILLEDE_*), stored via `family.py`, counted in `diagnostics.py`; tests added in
    `tests/test_validation.py`, `test_websocket.py`, `test_diagnostics.py` (never run — CI will tell).
  - Frontend: new `hv-husbillede.js` (config reader `cfgOf`, affine fit from anchor pairs `fitAffine`, room model
    `model()`, hit-testing `roomAtPx`, light stage `stageHtml`, neighbour order `spatialOrder`, the calibration UI
    `openCalibrate` and the settings `card`); `hv-settings.js` shows the card; `hverdagsro-panel.js` hook touched.
- Half done: the Kamera picker itself inside `hv-hjemrum.js` (≈750 new lines: the agent had just started wiring
  the hooks into the existing Hurtighjul functions). Finish: page with the picture (pan, momentum, minimap, name
  plates, lit lamps), tap = fly in to the 0.33 room page, sideways to neighbours, hold Rum = recede + lift + loupe,
  release = fly in; fallback to Hurtighjul when no picture is set.
- To do after that: `tests/frontend/smoke-kamera.mjs` (generic fixture image, not the owner's), keep
  `smoke --only hjem,core` green, unit tests, ruff; screenshots vs. the prototype boards `Kamera*` / `Proev` on the
  canvas; CHANGELOG + manifest 0.34.0; release flow (CLAUDE.md); then configure the owner's install (his settings
  JSON draft is in the private canvas notes `project/notes/kamera/K-his-settings.json`).
- The full build brief is in the private canvas notes `project/notes/kamera/K.md` (owner's paths and names).
The owner chose proposal 3 "Kameraet og linsen" from the design canvas "Hverdagsro – runde 4: Rumvælger på
husbilledet" (https://claude.ai/artifact/4HNrKxYGSPosNh4RkstXko — boards `Proev`, `Kamera*`, `Kortlaegning`).
- Rum tab opens the household's own top-down house picture (upright, never rotated: the render's perspective is baked
  in), live name plates, lit lamps in real colour/brightness, drag to look around, minimap.
- Tap a room = camera flies in, then the existing room page (0.33, unchanged); sideways to the neighbouring room.
- Hold Rum = house recedes, rooms lift, a loupe follows the finger, release = fly in.
- Generic setup: a "Husbillede" setting with image URLs (base day/night, optional per-lamp light layers, optional room
  cut-outs), rooms mapped by an affine from 3 anchor points between Husbyggeren and the picture, per-room nudging.
  No picture → the 0.33 Hurtighjul stays.
- After release: configure the owner's install with his dashboard's images (they live in his HA under
  `/local/Planner_iPhone/` and `/local/house-front/`; the layer→entity mapping is in his Lovelace "iphone-dashboard").
- iPhone performance is critical (an early prototype crashed Safari): see CLAUDE.md gotchas.

### Forside / undersider with the house front (design only so far)
Design canvas "Hverdagsro – runde 4: Forside med husfront" (https://claude.ai/artifact/E94JotDEYyM42YpjRTSgvj).
- Chosen direction: variant C "Levende foto" (board `HusC_Proev`): the owner's real house-front layers stacked (day/
  dusk/night/winter backgrounds, cars, charge cables, garage doors, bins, outdoor lights with `mix-blend-mode:lighten`
  like his dashboard), animated weather only (no still rain/snow images), sun arc edge to edge, windows lit from inside
  in the rooms' real lamp colours, cars only "home in the drive" or "away" (never in the garage), charge badge only on
  the forside, all holidays from `hv-decor.js` drawn on the house (holidays never change the weather).
- Open question: underside header. Boards `HusC_UnderA/B/C` (small house) were shown; the owner then asked for three
  more where the whole house lies behind the page content and fades out (`HusC_UnderD/E/F`). Waiting for his choice.
- Not approved for building yet.

## Earlier open items
- "Hele appen" design (shared tablet with profiles/codes, night mode, kids' view): the owner will come back to it.
- The owner's oven appliance points to a stale entity; the device's `operation_state` fallback covers it, but a
  re-pick in the appliance settings is cleaner.

## Where things are
- Design canvases are artifacts owned by the owner; read their files with the artifacts tools (`list_files`,
  `read_file`). Uploaded images are assets of each canvas.
- Private household data (house drawing, dashboard mapping, his settings JSON) is never committed. It is kept in the
  canvases' `project/notes/` files (owner-only).
