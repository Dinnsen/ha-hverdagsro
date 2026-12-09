# Hverdagsro — handoff (status and next steps)

Last updated: 2026-12-09. Read `CLAUDE.md` first. Write to the owner in Danish.

## Released
- 0.33.0 (installed on the owner's HA): isometric doll's-house room tops (`hv-iso.js`), Hurtighjul room picker
  (`hv-hjemrum.js`, tap Rum = list, hold = wheel), Stemninger "rummet oplyst" with scene look capture (`looks.py`),
  appliance popups with the design's hero animations (`hv-appboard.js`), routines ask the script's own fields and open
  as a bottom sheet on phones (`hv-quick.js`).

## In progress
### 0.34.0 — room picker "Kamera" (branch `feat/0.34.0`, READY, not merged)
Built and tested (unit, all smoke runs incl. the new `--only kamera`, ruff); compared with the prototype boards `Kamera*`.
Waiting for the owner's go to merge and release.
- Where: `hv-husbillede.js` (the setting, the fit, the light stage, calibration), the Kamera part of `hv-hjemrum.js`
  (page, lens, fly-in), `validation.py` `_husbillede()`. Without a picture the 0.33 Hurtighjul stays.
- Lights: the base is one `<img>`; every lamp that is on is drawn once per change into one `<canvas>` over it with
  `lighten` (`paintStage`). Never stack the layers as images: a layer is often the whole room lit by that lamp, so plain
  stacking hides the others, and many big layers are what crashed Safari.
- After release: save the owner's settings JSON (private canvas notes, `notes/kamera/K-his-settings.json`; all its
  entities exist on his HA as of 2026-12-09) in Indstillinger › Hjemmet › Husbillede › JSON, then CHECK ON HIS PHONE
  with his real images: light layers and cut-outs (only the night picture could be tried locally), name plates that
  overlap, drag and lens on iPhone.
- Squash-merge through the API with your own `commit_title` and `commit_message` (a clean message, no trailers).

### Forside / undersider with the house front (design only so far)
Design canvas "Hverdagsro – runde 4: Forside med husfront" (https://claude.ai/artifact/E94JotDEYyM42YpjRTSgvj).
- Chosen direction: variant C "Levende foto" (board `HusC_Proev`): the owner's real house-front layers stacked (day/
  dusk/night/winter backgrounds, cars, charge cables, garage doors, bins, outdoor lights with `mix-blend-mode:lighten`
  like his dashboard), animated weather only (no still rain/snow images), sun arc edge to edge, windows lit from inside
  in the rooms' real lamp colours, cars only "home in the drive" or "away" (never in the garage), charge badge only on
  the forside, all holidays from `hv-decor.js` drawn on the house (holidays never change the weather).
- **Underside header: the owner chose D (2026-12-09)** — board `HusC_UnderD`: the header is part of the page, not a card.
  The whole house in full width at the top behind logo row, title and status pills, fading out from the roof down
  under the first card, tinted in the page's colour; no battery badge; ready-made images, no filters.
- Not approved for building yet: ask whether forside C + undersider D are the next release (0.35.0).

## Earlier open items
- "Hele appen" design (shared tablet with profiles/codes, night mode, kids' view): the owner will come back to it.
- The owner's oven appliance points to a stale entity; the device's `operation_state` fallback covers it, but a
  re-pick in the appliance settings is cleaner.

## Where things are
- Design canvases are artifacts owned by the owner; read their files with the artifacts tools (`list_files`,
  `read_file`). Uploaded images are assets of each canvas.
- Private household data (house drawing, dashboard mapping, his settings JSON) is never committed. It is kept in the
  canvases' `project/notes/` files (owner-only).
