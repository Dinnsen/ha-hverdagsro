# Hverdagsro — handoff (status and next steps)

Last updated: 2026-12-09. Read `CLAUDE.md` first. Write to the owner in Danish.

## Released
- 0.33.0 (installed on the owner's HA): isometric doll's-house room tops (`hv-iso.js`), Hurtighjul room picker
  (`hv-hjemrum.js`, tap Rum = list, hold = wheel), Stemninger "rummet oplyst" with scene look capture (`looks.py`),
  appliance popups with the design's hero animations (`hv-appboard.js`), routines ask the script's own fields and open
  as a bottom sheet on phones (`hv-quick.js`).

## In progress
### 0.34.0 — room picker "Kamera" (branch `feat/0.34.0`)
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
