# Hverdagsro — handoff (status and next steps)

Last updated: 2026-12-09. Read `CLAUDE.md` first. Write to the owner in Danish.

## Released
- 0.36.0: page changes (`hv-flow.js`: FLIP of the house at the top, the page before is kept in the DOM as `.hv-old`
  until it has faded; `_render` doesn't patch the page meanwhile), rooms with their real outline (`shapeOf` in
  `hv-iso.js`; the outline traced on the house picture wins), doors and windows in front in Tryghed, cooker hood, lamp /
  speaker kinds (`LIGHTK`, `SPKK` in `hv-house.js`), furniture colours, `room.bare`, `heal` in `hv-appliances.js`.
  Smoke part `form`.
- 0.35.1 (installed on the owner's HA; 0.35.1 keeps the fit of the house picture in full precision).
- 0.35.0: the house from the front (`hv-husfront.js`, `hv-husfront-deco.js`): home page "Levende foto" (design variant C)
  and the pages' top D. Setting `husfront` (`validation.py` `_husfront`); without a picture the painted sky stays.
- 0.34.0: room picker "Kamera" on the house picture (`hv-husbillede.js`, the Kamera part of `hv-hjemrum.js`,
  `validation.py` `_husbillede`). Without a picture the 0.33 Hurtighjul stays.
- 0.33.0: isometric doll's-house room tops (`hv-iso.js`), Hurtighjul room picker, Stemninger "rummet oplyst" with scene
  look capture (`looks.py`), appliance popups with hero animations (`hv-appboard.js`), routines ask the script's fields.

Notes for both house pictures:
- Every lamp/layer that is on is drawn once per change into one `<canvas>` (lamps with `lighten`). Never stack big
  layers as images: plain stacking hides the others, and many big layers are what crashed Safari.
- Room pages and Apparater keep their own tops (`bleed`); the day's timeline is not in the house top (as in the design).

## Next
- Check with the owner on his phone with his real images: light layers and cut-outs in Kamera, name plates that overlap,
  the car buttons and windows on the house front.
- Flaky: two Luft smoke runs fail in the first minutes after a full hour ("cursor did not move", `hv-r5-luft.js`).

## Earlier open items
- "Hele appen" design (shared tablet with profiles/codes, night mode, kids' view): the owner will come back to it.

## Where things are
- Design canvases are artifacts owned by the owner; read their files with the artifacts tools (`list_files`,
  `read_file`). Uploaded images are assets of each canvas.
- Private household data (house drawing, dashboard mapping, his settings JSON) is never committed. It is kept in the
  canvases' `project/notes/` files (owner-only).
