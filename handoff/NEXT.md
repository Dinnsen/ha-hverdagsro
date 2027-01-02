# Hverdagsro — handoff (status and next steps)

Last updated: 2027-01-02 (0.93.1).

## 0.93.1
- Machine cards: only `CYCLE_KINDS` (washer, dryer, dish, washerdryer) and `TIMED_KINDS` (oven, only with a finish time) get `appliance_run`/`appliance_done`. `_refresh_appliances` (with the openings every 5 min) updates progress/time left silently and clears a card when the machine left run without finishing. `_appliance_live` leaves progress out when there is no progress sensor.

## 0.93.0
- Beskedcentralen (from the notification review, Docs "Notifikationer i huset – analyse og oplæg"). messages.py `Notifier` is now the engine: `post(kind, to, data, …)` → `_prepare` (names, open ones now, who) → cool/again/camera-only-when-away → `_make` → delay (`pending`) or `_dispatch` (targets: parents/home/awake/away/list; quiet hours → `held`, daily cap (passive + `cap`) → `later` at 20:00, `until_home` → `home` until a person arrives) → `_deliver`/`_payload` (iOS: notification_icon(+_color), icon_url, push.interruption-level, url, entity_id, live_update; Android: color, clickAction, channel, priority). Phones from the mobile_app config entries (`_phones`, os_name, battery_state sensor).
- `data.msgs` (family data, not a section): open (by tag), pending, held, later, home, log (≤ 300), count, done, cool, learn, day. Panel: `msgs` = `Notifier.state(full)` (house messages for the kitchen; log/learned only for parents).
- Buttons: `HV_<msg id>_<i>` → `async_act` (dismiss, done (+again days), snooze, close, alarm, lights, script, service, swap, take); URI and raw event ids pass through. ws `msgs/act` for the kitchen screen. `until` {entity, state, not} is followed (`_retrack`) and clears on every phone.
- Catalogue msgkinds.py (KINDS, texts, EN, renderers, TITLE_MAX/BODY_MAX). msgicon.py: PNG state icons at /api/hverdagsro/msgicon/<kind>[-n]-<hex>.png (no sign-in).
- Learns bed (charger on 20–03) and wake (off 04–11) per member → evening time (`_night_due`, 20 min before the first bedtime, 20:30–23:30, default 21:00) and the morning message on wake (once a day). Settings `settings.msg` (validation MSG_SETTINGS).
- Services `hverdagsro.send` (response optional) and `hverdagsro.clear`. ws `msgs/test`, `msgs/try`, `msgs/clearlog`.
- Frontend: hv-beskeder.js (Familieindstillinger › Beskeder, Beskedlog, kitchen card `cBesked`), kinds on Mig (hv-home MSGS with a 9th field: through by default), `?hv=<view>` deep links. Tests: tests/test_msgs_093.py, tests/frontend/smoke-besked.mjs.
- His HA: automations rewritten to call hverdagsro.send (see the log in the chat of 2027-01-01).

## 0.92.0
- Built from the review of New Year's Eve 2026 (party log in the chat: TV volume cut at midnight, music not back after the 23:59 pause, Stop restarting the playlist, 15 s silence before the voice, Styr selv left on, the empty "Selskabet er slut" popup).
- party.py: `_log` (data.party.log, ≤ 300, reset at a real begin, not in previews; `who` from ws `_who(connection)`), `_on_tv` (state playing and source TV/HDMI… or `x-sonos-htastream:`) used in `apply_scene`, pause steps, `async_say`, hush, voicetest; `_volumes` (night factor `_night()` from settings.party.night, own changes kept via data.party `vset`/`vadj`); `going` no longer needs the same leader, re-joins the group and plays every stopped speaker; `_waiting` (only `wait`, set when `_due` begins the party); `_over` (block party `end` {mode tail|time|quiet, t}; quiet = no non-TV music 20 min after the last step); begin/end reset hold/mode/light (`before` kept for Fortryd).
- Speech: `async_say` sets `speak.phase` prep → say (via `ready()` from `_speak`) or fail with `why` (tts, speakers, tv, audio, busy). `_speak` returns None or why; `_prepare` makes the TTS first (`tts.async_get_media_source_audio`, 60 s). `_premake` makes the text (and audio) for the step now (when held) and the next ✦ step into `_ready` keyed (plan, block, step, kind). `_say_break` waits on `_hush`; Stop sets it (no media_stop on Sonos), restore, then media_play for heads that were playing and did not come back.
- ws: `party/voicetest`. Validation: `_party_end`, `_party_night`. Tests: tests/test_party_092.py.

## 0.91.16
- `Party._say_break` (Sonos speakers in `_speak`): `sonos.snapshot` (with_group) → pause the group heads → `volume_set` per speaker → `play_media` of the TTS (not announce) on the heads → wait while playing (≤ 300 s) → `sonos.restore`. One at a time (`self._break`). Non-Sonos speakers still get an announcement.

## 0.91.15
- Party `hold` (party/set `hold`): `_index` keeps the manual step even after its time, `_apply` skips ✦ steps. Popup `holdBtns` (act `py-hold`, Næste). `settings.party.ai.vols` (per speaker) → `_speak` groups speakers by volume, `_say_on` per group.

## 0.91.14
- `settings.party.ai.vol` (0-100, default 45) → `Party._speak(..., volume)` sends `extra: {volume}` with the announce (Sonos plays an announcement at the room's volume without it). Slider `ps-aivol` in the AI card.

## 0.91.13
- `partyAwake` in hv-kokken.js (called from the kitchen's card row while `ctx.data.party.active`): wake lock + Fully `turnScreenOn`/`stopScreensaver` every 30 s. Smoke KKAWAKE in smoke-party.mjs.
- His tablet: Fully's screen-off timer was set to 0 on 2026-12-31 as a stop-gap; set it back to 120 s after 0.91.13 is in.

## 0.91.12
- Party scenes have `vols` {media_player: 0-100} (validation `party_vols`), used before `vol` in `Party.async_scene` (volume_set grouped by value). Scene sheet: `volsHtml` (a slider per speaker in `C.music`, input `ps-vol`, act `ps-volnow`), `volText` for the summaries.

## 0.91.11
- Scene builder (hv-party-scene.js `builderHtml`): each lamp has `.ps-st` with Tændt/Slukket/Rør ikke (act `ps-lst` in hv-party-plan.js; Rør ikke = the lamp is not in the look). `Party.async_begin` sets `mode="auto"`. Smoke in smoke-party.mjs (SETTINGS run), pytest in test_party.py.
- Lighter countdown (hv-party-kk.js: `.cd5-glow` static radial, three sparkles at 4.8 s, `cd5Tick` transform only, `.sx-ov .n` one text-shadow + will-change) and a slower DJ desk (hv-party-dj.js: platter 4.5 s, VU ×2, pads ×2).
- On his HA 2026-12-31: every `on:false` lamp was removed (Rør ikke).

## 0.91.10
- `skyDeco` (hv-husfront-sky.js): nytaar bursts when `dark > 0.4 || newYearsEve()`; by day `burst(..., day)` uses `COLS_DAY` and `.hfx-fw.day`. Smoke `NYFW`/`NYFWH` in smoke-kk.mjs.

## 0.91.9
- Quick sheet "sig …": `sayRows` in hv-qsheet.js (`SAY_RE`, chips in `S.say.sel`, reset in qsClosed), speakers from `ttsSpeakers` (hv-music.js, single players). Backend `hverdagsro/say` → `Party.async_announce` (settings.party.ai tts/voice, else the first tts entity) → `_speak` (announce).

## 0.91.8
- Kitchen sky: localStorage `hv-kk-live` "0" off, "s" still (default, also when missing), "1" moving. `headerSky(..., front, still)` mounts Cielo with `quality: "still", stillQ: "cinema", auto: false`; Cielo's `stillQ` is the engine quality of the still picture (a snapshot averages eight jittered passes). Mine indstillinger has *Bevæger sig på Køkkenskærmen* (`sky-kkm`).
- `partyName(T, ctx, M)` in hv-party.js: the kind's name, the plan's title only for kind "egen".
- New Year countdown (prototype 5): `top()`/`kitchenTop()` draw the `kk-cd5` pill in `.kk-top`, `over()`/`Party.kitchenOver(ctx)` the `sx-ov` overlays (last 60 s, Godt nytår 00:00–00:03). `countdown(M)` in hv-party.js uses a preview clock: the previewed step's time + time since this screen first showed it. Not built: closing popups during the last minute.
- Kitchen big card before the start: first step's head and dishes (`fd` in `big`). Popup menu strip: `menuStrip`/`menuBig`, act `spp-menu`, `UI.menu`.
- Kitchen still sky: Cielo draws no rain/snow (weather cond → cloudy), the kitchen's CSS drops (`.kk.rain/.snow .kk-fx`) go over it.

## 0.91.7
- `startT(M)` in hv-party.js = the party's start (`P.start`), else the first step. Every "Starter kl." on the cards uses it; the server (party.py `_due`) starts at min(start, first step), and step times before the start are after midnight, so the start is the earliest.

## 0.91.6
- The kitchen no longer draws `Party.houseFx` (#py-kfx is gone). houseFx/houseFxKey in hv-party.js are now unused.

## 0.91.5
- `errText(ctx, e)` in hv-party.js: HAWS rejects with a bare number (1 cannot connect, 2 auth, 3 connection lost).

## 0.91.4
- `foodFor(M, step)` in hv-party.js (own / later / none / menu), used by hv-party-phone.js and hv-party-pop.js.

## 0.91.3
- hverdagsro-panel.js: `_dinner()`, `_dinnerIsOccasion()` (same day, one name holds the other's first word of 4+
  letters; not birthdays/weddings); `_dinnerChip()` is empty then and `_decorChip()` uses the dinner's name.

## 0.91.2
- `party/preview` takes `light` (default true); without it `apply_scene(with_light=False)` and no party light; turning
  it off mid-preview restores the preview snapshot. The preview starts from a sheet (kind "pv" in hv-party-plan.js).
- `party/set` with only `mode`/`light` works without a party; `_lamps()` then uses settings.party.lights. Party
  switched on by hand sets the light to "fra".

## 0.91.1
- `party/set` with only `mode` works without a running party (Party on Musik); anything else still needs one.
- The Party pill (`.ph-party`) is solid, 40 px, with the disco icon, top-left on the record player.

## 0.91.0
- Selskab 1:1 with prototype 5 (Design artifact "Hverdagsro – Selskab (Late Night)", Selskab5Kokken/Telefon/PC), built by
  five agents in their own files:
  - hv-party-kk.js: the kitchen cards and the line under the clock (`kkp-`);
  - hv-party-pop.js: the popup (`spp-`; pp- was taken by Planlægger);
  - hv-party-dj.js: the desk (`dj5`; sizes page/pop/card/mini/phone; state per player in DJS, CSS animations);
  - hv-party-phone.js: the Hjem card and the Party pill on Musik (`sx-card`, `ph-party`).
  - hv-party.js forwards to them.
  - Old `.py-desk`, `.py-kl`, `.py-kbig`, `.py-pop`, `.py-card` CSS in hv-style-party.js is now unused (can go).
- The kitchen's grey sky and sad-face icon: `_header()` runs every 30 s and its headerSky() disposed the kitchen's sky
  (loseContext). headerSky(…, front) now lets the kitchen keep it while shown. cielo: no loseContext while the canvas is
  in the page; a lost context hides the canvas; `cinemaLite` + HIST8 for GPUs without float colour buffers. The next
  "sky on a screen" log line tells whether the tablet has float buffers (`float`, `lost`).
- Releases: from now on, merge when pytest/ruff/validate are green and the related smoke groups pass locally; the full
  smoke run in CI follows as a safety net (it takes 40–50 min).

## 0.90.3
- 0.90.2 found no broken <img> on the kitchen tablet, but the sad-face icon stayed. `picWatch` now also hides SVG
  <image> errors and always sends one "pic" report (corner stack through shadow roots, small picture-like boxes over
  the corner, user agent) → INFO "Hverdagsro screen corner". Set the integration's log level to info to read it.

## 0.90.2
- Køkkenskærmen hides a picture that cannot be fetched (`picWatch` in hv-kokken.js: capture listener for `error` on the
  panel's root and the document) and sends `client_log` "pic {broken, corner}" once after 20 s → WARNING
  "Hverdagsro hid a broken picture on a screen". Read it to find what showed the icon in the kitchen tablet's corner.
- The tablet's grey sky: not a GPU bug. Its chip cannot run Cinema (no float colour buffer), so it runs Høj, which
  is a flat grey-lavender under a closed deck (rendered side by side in a test browser). Open: make Høj's overcast
  look more like Cinema, or let Cinema run with an 8-bit history on such chips.

## 0.90.1
- Kitchen sky: `K.skyFail` when `headerSky` returns false → no cut, the picture's sky again. `skyReport` sends
  `client_log` "sky {...}" once (failed, or running after 20 s) with `skyInfo()` and the WebGL renderer; the backend
  logs it at INFO ("Hverdagsro sky on a screen"). The owner's Lenovo tablet showed a pale sky with 0.89.1.

## 0.90.0
- `hv-applbtns.js`: `applButtons(ctx, a, status)` / `applPress(ctx, el)` (act `kk-ab` in hv-kokken.js) for vacuum,
  washer, dryer, oven, hob, charger; css and English merged into the kokken module. The owner agreed to all the
  proposals; built without a new prototype because the buttons are the approved dishwasher/coffee buttons.
- `planStart(..., {options})` adds Home Connect options and retries without them; TK has `setpoint` and `alarm`.
- "Når I går": plan mode `leave` (validation `PLAN_MODES`); `planner.async_run` starts the robot (`fav:<id>` →
  `roomba_plus.run_favorite`, else `vacuum.start`) once no `person.*` is home, then drops the plan. `planOf` ignores
  `leave` plans (they are no planned time). A plan lasts 24 hours.

## 0.89.2
- Kitchen big Apparater card, coffee machine: `coffeeKit`/`coffeeButtons`, act `kk-coffee` in hv-kokken.js. Off →
  Tænd (switch power); on → Latte (caffe_latte, else any latte), Kaffe (beverage_coffee) via `planStart`, Sluk.
  Proposals given for the other appliances (Roomba favourites incl. "Når I går", washer, dryer, oven, hob, charger);
  waiting for the owner's choice before a prototype.

## 0.89.1
- Køkkenskærmen's living sky: `#kk-live` canvas in `.kk-sky`; `paintHouse` cuts the picture's sky (`housePicture(..., {cut})`,
  which now returns `low`) and calls `headerSky` (the one sky, as Hjem) with the horizon at the picture's lowest sky
  row; `.kk.live` turns the CSS rain/snow off. Per screen: `hv-himmel.kitchenLive()` (localStorage `hv-kk-live`, on
  unless "0"), switch `sky-kk` in Mine indstillinger › Himlen på Hjem. A trial on the kitchen tablet: if it is too
  slow, turn it off by default.
- Fireworks: `.hfx-fw span i` has `animation-delay: inherit` (the sparks' ::before inherited 0s from the `i`).

## 0.89.0
- Forhåndsvisning: `party/preview {plan, block, step?, music, ai}` → `Party.async_preview`: `async_begin(..., preview)` with
  `data.preview = {music, ai, at}`; not put in `started`; `scene.create` of `_party_lamps()` as `PREVIEW_SNAP` first.
  In a preview `_index` always uses `manual`; `_apply` skips music/AI when they are off; `_step` ends it after
  `PREVIEW_IDLE` (30 min) since the last call. `async_end` restores `PREVIEW_SNAP`, pauses the music, sets no `ended`
  (no Fortryd). `state().preview` = {music, ai}. Frontend: `pvBar`/`pvCall` and acts `pv-*` in hv-party-plan.js
  (sticky bar in the block; steps become `pv-jump`); hv-party.js popup says "Forhåndsvisning · …".
- Music goes on: `data.playing = {uri, leader}` when a playlist is started; `apply_scene` does not start the same uri
  again while the leader is playing/paused/buffering (it resumes a paused one). Reset in begin/end.
- AI "Siges i": chips of the house's speakers (`settings.media`), act `ps-aisp` → `ai.speakers`; `where` stays stored.

## 0.88.3
- `BUD` values may give a list of colours: `budLook` spreads it over the colour lamps (a counter across the house);
  a lamp without colours gets the first colour's nearest white. Fest = 100 % in FEST's six colours; Jul outside
  red/green(/gold). `roomSum.mix` (two or more colours): a conic swatch, "Flere farver", stripes in the house tile.
- Colour wheel per room (`hv-party-scene.wheelHtml`, `bindWheel` once per panel root, called from `paintSheet`):
  a lamp in `look` may carry `hs` [hue 0–360, sat 0–100] or `k` (1500–9000) next to `c` (`c` = `keyOf()` the nearest
  of the nine, for summaries and the house). Backend `look_entities`: hs → `hs_color` on colour lamps, k → kelvin
  clamped to the lamp's min/max; whites clamp too now. `nowLook` keeps exact hs/kelvin.

## 0.88.2
- `hv-party-scene.roomSum`: the room's colour is the most common of its lit lamps (colours weigh 1.5, whites 1),
  not the first lamp's.

## 0.88.1
- `PARTY_COURSES` + Appetizer, Mellemret, Kaffe og kage; steps' and dishes' courses are any short name
  (`validation._course`); a party's own in `party.courses` (unique, not PARTY_COURSES); frontend `coursesOf(P)`,
  the sheets' + (`pp-cnew`: a field, added on change). The AI's menu prompt lists PARTY_COURSES.
- `houseSvg`: up to three rooms a row, wider, names cut to the tile; `ps-rbri` = a lit room's brightness for all
  its lit lamps.

## 0.88.0 (approved canvas "Selskab", Prototype 7: byg scenerne)
- A party scene can have `look` = {light: {on, bri 1–100, c}} (`validation.party_look`, `PARTY_LOOK_COLOURS`);
  `party.look_entities` turns it into `scene.apply` entities by what each lamp supports (rgb for colours, kelvin for
  whites and as the nearest white on a white lamp, only brightness on a dimmer, only on/off); unavailable lamps are
  skipped. `apply_scene` uses `look` before the old `scene`. `hverdagsro/party/try` (managers) = Prøv på lamperne.
- `hv-party-scene.js`: `rooms` (areas with lights, no groups/Hue rooms; outside by area/floor name; kind by name;
  party rooms first), `budLook` (per kind and scene; other kinds untouched), `nowLook`, `offLook`, `houseSvg` (rooms
  under a roof, outside on the ground), `builderHtml`. The scene sheet in hv-party-plan keeps a draft (`SH.look`)
  until Gem scenen. Fixed: the party light's room chips used area ids, now names.
- Kitchen (hv-kokken.js): `ACTIVE`/`restRank`: idle → the dishwasher first (small and big card). `dishButtons`
  (Home Connect only; Eco and Quick from `cap.programs`), `kk-dish` → `planStart` with the programme (cheapest:
  `cheapestWindow` of Eco's length before the deadline). Smoke kk DISH.

## 0.87.1
- `party.WIFI_NAME` matches wifi/wi-fi/qr as a word (not inside a hash like `…GeQrA.svg`); `WIFI_SKIP` leaves out
  www/community (HACS cards).

## 0.87.0 Selskab simpler and shared (approved canvas "Selskab", Prototype 6: enkel og fælles)
- `settings.party` (`validation._party_settings`, only what has been set): scenes, music, lights, ai, wifi,
  white_off. `party.merged(block_party, central)` puts it over the block's own (key present wins; scenes per scene);
  `Party._find` returns the block with the merged party, so everything in the runner uses it. Frontend `cfgOf`
  (hv-party.js) does the same for the screens (`model`), `wifiUrl` shows a `/local/` picture or a plan picture.
- Wifi: `_party_wifi` = a plan picture id or `/local/…` (png/jpg/webp/gif/svg, no `..`); `party.wifi_pictures`
  finds www pictures named wifi/qr (4 folders deep) for `hverdagsro/party/wifi`. The central wifi picture counts as
  a used plan picture (`planfiles.used_images(plans, central)`, also for showing it).
- `white_off` (Kun lamper med farver, default on): white lamps are left out of Puls/Takt and turned off in Beat; off:
  they pulse and stay on in Beat.
- `hv-party-plan.js` rewritten: the short block, sheets via `ctx.sheet` (`SH`, `paintSheet`; step, dish, the menu's
  AI, a scene), `partySettingsHtml` for Planlægger's tab `selskab` (parents; `GO.tab` lets the block's link open it;
  `cur()` shows what is set, else the first party block's own, so a first change keeps the rest as it was).
- Smoke: party PLAN (sheet) and SETTINGS; mock answers `party/wifi`. Pytest: central settings, wifi pictures, the
  runner using the settings.


## 0.86.2
- hv-style-party.js: the pp- block uses the panel's own `--surface`, `--surface-2`, `--line`, `--muted`, `--ink` (the
  fallbacks were light, so dark mode had white text on white fields).

## 0.86.1
- `hv-cheap.planStart`: Home Connect's WrongDoorState ("door is not closed") → `reason: "door"` at once (no
  retries); `doorRefused`, `DOOR_TEXT`; shown in hv-appboard, hv-appliances and hv-elpris. Unit test.

## 0.86.0 Selskab (approved canvas "Selskab", prototype 5)
- Backend `party.py` (`Party`, `family.party`): a 15 s tick starts today's party block with `auto` at its start
  (`_due`; never templates or archived plans; once per plan/block/day in `data.party.started`), follows the step by
  time (`step_times`: a time more than an hour before the start is after midnight) or a step chosen by hand
  (`manual`, dropped when the schedule passes it), and on a new step `_apply`s it: pause → `media_player.media_pause`,
  else its scene (`apply_scene`: `scene.turn_on`, the playlist with `music.play(..., "stop")` on the first speaker
  after `media_player.join`, volume); ✦ steps → `async_say` once (`said`). Speech: `ai_task.generate_data` with
  `prompt()` (tone, length, kind, the plan's steps and menu; no guest names), `template_text` without an AI Task;
  spoken with `tts.generate_media_source_id` (da-DK, da, default) as `play_media` with `announce: true`.
  Party light: `_sync_light` snapshots the lamps (`scene.create` hverdagsro_party_light) and runs `_light_loop`
  (LIGHT_PACE per mode; Beat: colour lamps only, white ones off), restores on stop. Party mode auto = Fest/Nytår.
  State in `data["party"]` (DEFAULT), shown as `panel_state.party` (`Party.state()`).
- Schema: `validation._party` (PARTY_STEP/DISH/SCENE) in PL_BLOCK `party`; `const.PARTY_*`; dishes' and the wifi
  picture's ids count as used plan pictures (`planfiles.used_images`). `planfiles.fetch_page` (shared with link cards).
- Websocket `hverdagsro/party/`: start, stop (sleep), resume (within 60 s), set (step, scene, mode, light, godnat),
  say (kind, dish, again; or plan+block for Planlægger's Hør den), hush, menu (url, or data+mime: the file lies in the
  first media folder's `hverdagsro-menu/` only while the AI reads it).
- Frontend: `hv-party.js` (model, Hjem card, kitchen card/line/countdown/house light/popup, DJ desk, acts),
  `hv-party-plan.js` (the block; `partyFor` for templates), `hv-party-art.js` (12 drawn plates from the prototype),
  `hv-party-mod.js` (module: acts, inputs, css, en), `hv-style-party.js` (py-, pp-). Hooks: hv-home (card in the
  plan's slot), hv-kokken (`cSelskab` first in MAKERS, Let face, `kitchenLine` in `.kk-clock`, `kitchenTop`,
  `#py-kfx` behind `#kk-ui`, `letPaint` now also in Fuld for the Selskab popup; `popWide` exported from
  hv-kokken-let), hv-music (desk instead of the player in party mode), hv-plans STARTERS (s-nytar, s-jul; party
  blocks in Julefrokost and Fødselsdag), hv-plan-util BLOCKS.party, hv-plan-note insert sheet and /selskab.
- Tests: `tests/test_party.py`, smoke part `party` (mock-hass answers `hverdagsro/party/*`).
- Not yet: the desk's second deck shows the next step (no real second track); BPM is not measured (Beat runs at a
  fixed tempo); voices are listed from `tts/engine/voices`.

## 0.85.1
- Musik popup › Udforsk (`popExplore`, hv-kokken-fuld.js): `.kfx-q` search field (`kf-q`, 350 ms) over the browse
  chips; ≥ 2 letters → `sqResults` (hverdagsro/spotify/search for the chosen source's account, else the first; cached
  in `SQ.res`), drawn straight into `#kfx-res` by `sqPaint` while the field has focus; `kf-qplay` = `quickPlay`.
  Smoke SPQ.

## 0.85.0
- Let's Apparater popup (`applWide`, hv-kokken-let.js): the left side is `liveHtml(ctx, a, m, { noPlus: true })` from
  hv-appboard.js (now exported: buttons, programmes, settings, StartBilligst, gauges, Ret) in `.kl-ap-live` with dark
  theme vars; `.kl-ap-l` scrolls and carries `data-appl` for `apb-start`. No `ap-open`/Mere in Let any more.
- Let's big Apparater card (`cAppl`): the small ones are sorted by `applLite().active` order, then by status rank;
  `kk-apick` sets `K.applPick` (reset by `kk-focus`); `openApplLet(ctx, id)` opens on the big one. Fuld unchanged.
- `lAppl(hero, cy, framed)`: the coffee machine keeps its scene background in a 112×88 panel (`.kl-appl.framed`).
  Smoke APPL (mock appl) covers all three.

## 0.84.1
- `#kk-occ` now lies between `#kk-sky` and `.kk-house`; on an occasion `housePicture(ctx, { cut, done })` cuts the
  picture's sky (`["m", url]`, also handled in `paintInto`) and returns `high` (the roof's top, from `skyline`'s new
  `high` in hv-himmel.js); the band's foot is the roof. The figures keep Hjem's size (a bigger Santa peeked in).

## 0.84.0
- Occasions on the kitchen screen: `housePicture` also returns `occ`; `paintHouse` puts `skyDeco(...).front` (not the
  moon: the picture has its own sky) in `#kk-occ` with the band's foot at half the screen's height; `topHtml` shows the
  panel's `_decorChip` as a `span.kk-dchip` under the date. Smoke OCC previews Halloween.

## 0.83.0
- The pin (hv-kokken.js): `K.pin` = the pinned big card's key (`.kk-pin` in `.kk-acts`, beside Åbn); popups get
  `.kk-spin` from `pinSheets` (in `paint` and the 1 s `tick`), pinned = `data-kk-pin="1"` on the `.sheet-bg`. The idle
  close in `tick` skips both. Smoke PIN moves `Date.now` on to test it.

## 0.82.1
- Musik's popup: `musicTick` (hv-kokken-fuld, called from the kitchen's 1 s `tick`) moves the time and bar and paints
  the queue when it has loaded; `.kl-still .dk.on .dk-turn` lets only the record turn in Let's still popups.
- `kitchenAppliances` rank: `areaRoom`'s pseudo rooms carry a type guessed from the name (`guessType`: "værksted" →
  utility); they count only when the house has no rooms. `PANTRY` (by name) ranks right after the kitchen. Smoke LET checks an appliance in "Værksted".

## 0.82.0 (fixes after the owner's test of 0.81.0 on the tablet; tested at 1280×800 with his house, Roboto like the tablet)
- Local check with his real house: `node tests/frontend/private/k-run.mjs --mock proto --width 1280 --height 800 ...`
  (git-ignored). Inject `*{font-family:Roboto}` into the shadow root: the tablet has no Inter, and Roboto is wider.
- Small Let cards 144 × 196 (`LSMH`); `.kl-art` 100 px; `lApplList` max 2 rows.
- Weather at the top (Let): `miniChart` in hv-kokken.js (`.kk-wxm .kkm`), the popup's `chart` in small.
- Apparater: `kitchenAppliances` → `nearIds` (the screen's room + kitchen/utility/living; all rooms if no room types);
  `bodyHtml(ctx, G, keepRooms)` doesn't merge into "Rundt i huset"; the popup's tiles get `data-act="kl-asel"`.
  `pickAppliance` (Let) uses the same rooms.
- Musik (both looks): `popPlayer` = `.kfm2` (`.kf-zs` row at the top, `.kfm-main` deck + side with the queue).
  `.kf-pop .kk-shh > div:not(.kf-ptabs)`: the title's max-width had capped the tab pill (the tablet bug).
  Højttalere: `.kfs-pick` (kf-zone), `.kfs-lock` ("Grupper"); `popLead` accepts any picked speaker.
- Biler: `.cp-photo` is absolutely placed (a percent max-height in an auto grid row did nothing).
- Rum: big card smaller (`.kl-rb` rules at the 0.82.0 block, chips max 3 + "+N"); popup `.kl-lts.d3/.d4` by lamp
  count, `trimRoom` strips the room's name from lamps and scenes. Smoke LET checks every room fits.

## 0.81.0 (kitchen screen Let 4, design "Let 4: dine rettelser" on the runde 8 canvas, boards L5_*)
- Strøm: `elprisHero` (hv-elpris) is Let's big card (`.kl-sb`); the NAT label sits right in its box.
- Apparater: hv-apphouse `kitchenAppliances(ctx, area)` (rooms: the screen's area, kitchen, utility, living, then the
  house's order; `active` = run/plan/alert that answers; `tiles` = the phone's tiles); hv-kokken-let `applLite`,
  `lApplList` (small card), `openApplLet` (left: the chosen active one with `heroHtml` and the apb-call buttons; right:
  the tiles, ap-open opens the board). The big card is unchanged (the owner's wish).
- Indkøb: `openShopLet` (Middagsro's `rema_list` from middagsro/state, else the shopping todo list; middagsro/search
  and middagsro/list/add; ticking off = todo.update_item with the line's uid; aisles guessed by `SHOP_G`). `kf-shop`
  opens it.
- Sikkerhed: `sikLeft` (big card and popup left), icon tiles `.kl-si`, cameras via hv-security `kitchenCams` (a still
  picture, one at a time, `L.cam`).
- Rum: `roomsBig` = the screen's room and the hall (rtype "hall", else a lit room); the popup is unchanged (the owner's
  message about it was cut off; ask).
- Biler: no Smart / Lad nu on the big card; `carSheet(ctx, key, tab, { no3d: true })` from the kitchen.
- Musik: the speakers as a row (`.kf-zc`) in Afspiller; the tab pill fits its tabs.

## 0.80.0 (kitchen screen Let 3, design "Let 3: store kort og popups" on the runde 8 canvas, boards L4_*)
- Let opens Fuld's popups still: `openMusic(ctx, zone)` (three tabs), `openCars`, `openMeals(ctx, H, more)`; `openPop`
  adds `kl-still` (no animation or transition) when the kitchen is not Fuld. `more` = bigger plate, people, favourite,
  a note when there is no recipe, and `mealMore` (Indkøb from Middagsro's todo list, Ugens budget from a sensor with
  "budget" in its id).
- hv-kokken-let.js: `popWide` (a Fuld-sized popup frame), Sikkerhed (`secData`, `sikWide`: alarm modes via
  `ctx.acts.alarm`, `kitchenSecEvents` from hv-security) and Rum (`rumWide`: room chips, lamps, `kl-rbri` slider via
  `letInputs`, scenes in the room's area, "Sluk alt" = every lit lamp in the house). Phone rules at max-width 720px.
- hv-kokken.js: `letBig` for Biler (`.kl-bb`) and Mad (`.kl-mb`); `html` uses it in Let (`.kk-b.kl-bigf`).
- Smoke: LET checks the big cards and the four popups; LEAVE checks Musik's tabs in Let; SHARED uses a page link.

## 0.79.0 (kitchen screen Let 2, design "Let 2: minikort" on the runde 8 canvas, board L2_Pos)
- hv-kokken.js: each maker returns `let` (a function giving the small face in Let) and `lc` (Sikkerhed's colour when
  something is open); `html` draws `.kk-s.kl2` with it, the horizon `.kl-hz`, `--kk-smh` and `--kl-k`. `smSize` aims at
  144 (`LSM`, height `LSMH` 176). `paintHouse` in Let lying down: full width, 82 px down on 800 (Christian's choice).
- hv-kokken-let.js: the face pieces `lf`, `lBars`, `lAppl`, `lDeck`, `lDish`, `lCars`, `lShield`, `lRooms`, `lWx`,
  `lBins` and their CSS (the face is drawn at 144 × 176 and scaled by `--kl-k`); the row is 24 px in and 36 px up.
- Smoke: OPENS checks the faces, the record player, the horizon, the house's place and the cards' bottom.

## 0.78.1
- Kitchen screen: `paintHouse` fits the whole picture (contain, bottom-anchored) instead of covering the screen.

## 0.78.0 (kitchen screen Let, lighter)
- hv-kokken-let.js: Let's own popups as plain rows (`openCarsLet`, `openSikLet`, `openRoomsLet`), the big Rum card
  (`roomsBig`), `roomsLite` (cardRooms at most once a second), `letPaint`, `letActs`, `letCss` (prefix kl-).
- hv-kokken.js: Let skips `LET_OFF` (Næste, Kalender, Køkkenur), hides the + (`.hv-app.kk-on:not(.kk-full) > .fab`),
  sizes the small cards to fit (`smSize`, `--kk-sm`), repaints on resize/orientationchange; the weather card is "Vejr".
- The screen's area: hv-hjemrum `screenArea` (Browser Mod, Fully's `getDeviceId` → fully_kiosk device's area,
  `?rum=` kept as localStorage `hverdagsro-screen-area`, the room chosen for the device); hv-music `areaSpeakers`.
- Smoke: `smoke-kk.mjs` LET and HERE; TIMER runs in Fuld.

## 0.77.0 (kitchen screen Fuld, part 2: popups)
- hv-kokken-fuld.js: `openPop` (one popup with tabs, `F.pop`, painted by `fullPaint`), `openMusic` (Afspiller,
  Højttalere, Udforsk), `openCars` (I aften, Bilernes uge via hv-energy `carWeek`), `openMeals` (dish, steps,
  ingredients, next days, cooking and the meal plan page).
- hv-kokken.js: `guardGo` wraps `ctx.go` while the kitchen is open ("rum:<id>" → `roomSheet`, other views → `pageOpen`);
  `.hv-app.kk-full`; pages in Fuld get `kf-pgsheet kf-pg-<view>` and the dark kitchen colours.
- hv-music: `kitchenQueue`, `kitchenSetZone`.
- Smoke: `smoke-kk.mjs` FULLPOP (`--mock middagsro`) and GUARD (shared user `tablet`).
- Open: a "Varianter" page in the design canvas; the M10 lockdown (Fully as Device Owner, owner is doing the reset).

## 0.76.0 (kitchen screen Fuld, part 1)
- `hv-kokken-fuld.js`: the Fuld look's card faces (`faces`), actions (`fullActs`, `fullInputs`) and CSS (`fullCss`, prefix
  `kf-`). hv-kokken.js uses them when `K.full` (panel attribute `udgave="fuld"`, set by app.html from `?udgave=fuld`,
  kept in localStorage `hverdagsro-kk-udgave`).
- Art: Apparater's hero (`heroHtml`, framed by `art()`), the record player (`deck`), EV Planner's `heroPicture` from
  `/ev_household_planner_static/ev-planner-insight.js` (drawn into its own shadow root by `paintEv`), `hv-dish.js`
  (Middagsro's dish drawings), `isoRoom` for the small Rum card.
- New exports: hv-music `kitchenSpeakers/kitchenJoin/kitchenSources/kitchenBrowse/kitchenPlay/kitchenThumb`,
  hv-security `kitchenSecurity`. Timers can be paused (`paused` = ms left), also respected by Let.
- Tests: `smoke-kk.mjs` FULL; `run.mjs` serves EV Planner's frontend with `EV_STATIC=<folder>`.

### The variants
| Variant | Where | Chosen by |
|---|---|---|
| Telefon | iPhone | width under 700 px |
| PC/tablet | PC, iPad | wider |
| Køkkenskærm Let | M10 in Fully | `app.html?skaerm=koekken` (Fully's start URL) |
| Køkkenskærm Fuld | faster screen | `app.html?skaerm=koekken&udgave=fuld` |

## 0.75.1 (kitchen screen fixes)
- Pages from the kitchen screen open as popups (`pageOpen`/`pagePaint` in hv-kokken.js, drawn by the page's own module).
  A real page (`leave`) is only used outside a kiosk and when the user is a member.
- `ctx.kitchen` keeps the + menu on a shared tablet (buildFab in hv-quick.js).
- Tap highlight off, swipe follows the finger (`pointermove`, `.kk-trk.drag`), shorter transitions.
- Smoke: `smoke-kk.mjs` has a run as the shared user `tablet` (popups, + menu).
- Open: a "Fuld" kitchen screen that matches the design 1:1 (glass, the design's art per card and its popups) beside
  the light one for the M10; built in 0.76.0 (cards) and 0.77.0 (popups).

## 0.75.0 – Køkkenskærmen (owner 08:10: "Byg det", the approved round-8 canvas page "Huset fylder 2")
- hv-kokken.js: a layer (`.kk`, z 50) over the panel, not a view. While open, `_render` skips the page (`.hv-app.kk-on`
  hides everything but `#fab`) and only calls `Kk.onRender` (+ buildFab). Started by the panel's `screen` attribute
  (app.html `?skaerm=koekken`, kept in localStorage `hverdagsro-screen`) or the profile menu (`data-pm="kk:open"`).
  With `screen`: no Luk, idle 2 min (IDLE) closes sheets and big cards and returns from a page (`leave` + `#kk-back`);
  app.html blocks Home Assistant navigation and more-info.
- Cards (MAKERS) are plain data { k, label, icon, small, big, open }; each comes only when the household has it. Big
  Rum = hv-rumkort roomCards (the phone's card). Biler = evCars/carSheet, Strøm = priceSlots/openElpriser, appliance =
  boardModel/heroHtml/openBoard, Mad = Middagsro's `middagsro/state` latest_plan.days[date=today] (steps,
  ingredients) → cooking sheet (`cook`, navigator.wakeLock + Fully Kiosk's `fully.turnScreenOn`).
- The house: hv-husfront `housePicture(ctx)` (the top's drawing list, sky colours, decorations) + `paintInto(canvas)`.
  No living sky canvas (CPU on the M10); rain/snow are 40 CSS drops.
- Weather popup `openWeather` (also from the panel's weather button when innerWidth ≥ 900).
- Design deviation for speed: no backdrop blur on the cards (solid rgba).
- Smoke: tests/frontend/smoke-kk.mjs (--only kk). The mock's Middagsro plan now has dates, steps and ingredients.
- The owner's tablet: Lenovo Tab M10 FHD Plus (TB-X606F) in Fully Kiosk Browser (Fully Kiosk integration in his HA:
  motion detection on, screen off after 120 s); start URL was his HA dashboard /tablet-lite/tablet.

## 0.74.3 – owner's list 22:07 (part 1)
- hv-husfront: the house's darkening (g/f scrim) is lighter and the evening picture gets a "screen" lift (op `i` with
  4th value 2); `softCable` (RDP 4 px + Catmull-Rom) for cables drawn as M/L polylines; the living sky
  (headerSky, skyline cut) now also in mode "sub".
- hv-deck: `.dk-big` level overlay while the knob turns (above the knob, under it if no room), name from data-name.
- hv-music: `guessZone` (playing › movement in the speaker's area (binary_sensor motion/occupancy/presence, ≤10 min)
  › habit per hour in localStorage hverdagsro-music-habit) when Musik is opened after 5 min, unless picked by hand in
  the last 20 min; `.mu-why` mark with the reason.
- run.mjs: `window.__shot(path)` for screenshots inside evals.
- hv-flow: the page-change glide of `.hf-house` (and the frame's zoom breath) is played on `.hf-pynt` too (the owner:
  decorations stood still while the house slid from the small top to Hjem).
  Prototypes pending: Sikkerhed with a bigger map; the kitchen tablet (Lenovo Tab M10 FHD Plus, landscape).

## 0.74.2 – Home Connect start now (owner 16:32: couldn't start the dishwasher, couldn't pick another programme)
- His HA: at 14:11 "Start nu" sent set_program_and_options without start_in; the machine kept its own remembered
  delay (number.*_start_in_relative ~27600 s, re-applied whenever a programme is selected) → delayedstart for 8 h,
  while Hverdagsro toasted "går i gang" and stored a plan. At 16:26 the programme tiles did call select_option, but
  the board showed the stale `active_program` (eco, left from 13:57) as chosen; the strip's buttons were disabled by
  the old stored plan.
- hv-cheap: startCapability drops `cap.active` unless the operation state is run/paused/delayed (RUN_STATES);
  planOf drops an hc plan older than PLAN_GRACE (3 min) when machineState is neither run nor later; planStart stops a
  waiting delayed start first (STOP_WAIT, `_setStopWait` for tests) and sends start_in_relative 0 when starting now
  (retried without it if refused).
- hv-appboard: planned mode has Start nu + Fortryd; planStart/planEnd from machineState when later; after a start,
  a toast if the machine still waits after CHECK_START (8 s). hv-elpris: strip/row times from the machine when later.
- Smoke: STALE run in smoke-appl.

## 0.74.1 – robot follow-ups (owner 12:40)
- His Husbyggeren vacuum item has `ent: vacuum.roomba` (old core) but `appl: roomba` → vacuum.roomba_2; hAppl uses
  the appliance's entity for the live robot, so the item's random route is not drawn beside the live one.
- morph's sameKind now also compares `data-live`: a live placeholder is never morphed into another element (in the
  room picture, switching layer made the robot's transform land on a Lyd-layer shape). drawLive rebuilds its two
  children if they are not its own.
- Board: `.rp-mapslot` is data-live; appboard refresh morphs `.apb-live` for robot boards; RP.after moves the kept
  map back only when it is not already there; the board map is 2D only.


## 0.74.0 – the robot where it really is (owner 11:09: two robots on Sikkerhed, none in the room picture, the board's
map jumps, the hero's brush on top)
- Roomba+ now has `device_tracker.<robot>` on the robot's device: attrs x_mm/y_mm (frame "cloud_map" while it runs,
  "pose" docked) in the SAME millimetres as image.*_rooms_map outlines; updated about every 1.5 s. SIBS.pos/evStart.
- hv-robotlive.js (registry, no import cycle): RL.has(ctx, ent), RL.ents(ctx), RL.tick(ctx), filled by hv-rplus.js.
  Plans only leave `<g class="rp-live" data-live data-e>`: the overlay (planExtras/plan2d), Husbyggeren's vacuum item
  (hv-house hAppl, data-src="item", preferred) and the room picture (hv-iso render: inside V.mF with data-a = plan →
  room metres affine and data-wd). hv-rplus drawLive fills them every 0.7 s (ensureTick): trail path + .rp-lbot
  (rb-v body, CSS transform transition). morph (hv-core) keeps the children of `data-live` elements.
- Trail: TRAIL[entity] by vacuum attr mission_id; backfilled once via history/history_during_period from
  event.*_mission_started. plusIds leaves out the tracker (the board's signature would change every second).
- Board map: RP.after morphs the kept map instead of replacing it when only words changed.
- Not done: the 3D house (m3h marks) shows the robot where it was at the last render, not moving.


## 0.73.5 – the iPhone keyboard and empty lines
- Owner (07:46): empty `p` lines still could not be deleted after leaving and coming back. The data was a plain
  empty `p` (no lv). iOS's keyboard does not call deleteBackward when the field has no text, so no keydown or
  beforeinput fires at all. It only worked right after Enter because the keyboard still thought there was text.
- Fix: a guard character (U+200B, `ZW`/`isGuard` in hv-plan-rich.js) in an empty focused line: `guardLine` on
  focusin, after setLine with empty text and on input when the line becomes empty; `unguardLine` on input (keeps the
  caret) and on focusout. `pieces` counts a guard node as 0 and `caretAt(…, 0)` puts the caret after it; readRich
  and getText strip U+200B, so it is never saved.


## 0.73.4 – empty lines met again
- The owner's note had an empty `p` with `lv: 1` (Enter on a stepped-in line copies lv). Backspace on it only
  stepped it out (invisible on an empty text line), and after a tap on an empty line iPhone can give no readable
  range, so keydown did nothing. Now keydown Backspace on an empty line calls backspace() without a range, and an
  empty text line is joined at once (non-empty text lines and all list lines still step out first).


## 0.73.3 – the real cause of the lost caret on iPhone
- Safari follows the Selection spec: `addRange` with a range whose root is a shadow root is a no-op. Every place the
  planner set the caret (setLine/Enter, applyKind/Fed, linkDone, focusLine, caretEnd) used addRange, so on iPhone the
  caret vanished after each of them. Now all go through `putSel(el, a, b)` in hv-plan-rich.js
  (setBaseAndExtent, which takes shadow-tree nodes in Safari 17 and Chrome; addRange only as fallback).
- linkDone passes the saved words to applyKind (the line has no selection of its own after the address field).
- BAR_RUN patches Selection.addRange to ignore shadow ranges like Safari; it failed on 0.73.2 and passes now.


## 0.73.2 – the bar on iPhone, second try (owner's videos 22:18–22:20, home screen app)
- Focus moved from beforeinput/keydown did not give the new line the caret on his iPhone. Now Enter (splitLine) and
  Backspace (backspace) keep the same element for text→text and list line→list line: Enter puts the words before
  the caret in a NEW line above (`blockBefore`/`itemBefore`, `lineProps` copies tick/step) and the current line keeps
  the rest; Backspace moves the line above INTO the current one and deletes the line above. `setLine` sets words and
  caret. Moves across kinds (list → text) still use focusLine.
- Enter is handled in keydown (doEnter; beforeinput stays as fallback).
- Bar: mousedown preventDefault (iPhone moves focus at its late mousedown), `.pn-kb` is skipped by morphKeyed and
  keeps its scroll (BAR.sx), link field focused in the click, list ctx shows bullet/check/num pressed; pressed = text.


## 0.73.1 – the bar on iPhone (owner's videos 20:53–21:00)
- focusLine is synchronous (iPhone only moves the keyboard to a line focused in the same key press/tap); falls back
  to the next frame if the line is not drawn yet.
- keydown Backspace at offset 0 calls backspace() (iPhone sends no beforeinput then). backspace() steps out first
  when lv > 0.
- `rangeIn` (rich.js): shadow root getSelection (Chrome) → getComposedRanges (Safari) → document selection.
  BAR.last keeps the last chosen words for 8 s (applyKind/kindsHere/linkStart take them when the tap collapsed it).
- Bar: `.pn-kbs` scrolls; Fortryd/Gendan first (data-kb undo/redo, kept in step by syncHistory).
- Lists (list/bullet/num) have no heading unless they have a title.


## 0.73.0 – the bar follows the line (design round 10, canvas "Hverdagsro – runde 6", artboards NoteBar*)
- Model: text blocks (p/h1/h2/t) and items of list/bullet/num have optional `fmt` = [[from, to, kind], …] (b i u s m,
  or [from, to, "a", href]) and `lv` 0–3 (validation `_fmt`). `collab._merge_line` and hv-plan-live `line()` drop
  `fmt` when new words come without it, and drop empty fmt / lv 0.
- `hv-plan-rich.js`: richHtml (draw), readRich (read the line back: text + ranges; <br> = "\n"), slice/join,
  offsetIn/caretAt (character places that count <br>), applyKind (toggle on the selection or the word at the caret,
  done on the ranges and drawn again – no execCommand), kindsHere (for pressed buttons).
- Lines that can be formatted carry `data-rich` (ed() in hv-plan-blocks with fmt; RICH_LISTS). sendLine/textOps send
  fmt; splitLine/backspace/convert carry it.
- The bar: `toolbar()` is an empty `.pn-kb`; `syncBar` → `paintBar` (barKind: text, sel, list, table, link, other)
  → `barHtml`; actions in `barAct` (BAR.aa = the style strip, BAR.link = the link field in the bar). "other" (smart
  blocks, titles, captions) is the old bar. Tests: BAR_RUN in smoke-plans, tests/test_plan_fmt.py.


## 0.72.1 – Enter in body text
Owner 18:37: Enter in a text closed it and opened a new field. Enter still makes a new `p` block (so "/" and the bar
work per line, as in Notes), but `.pn-note .pn-b-p + .pn-b-p` has no gap (margin-top -22px) and no placeholder.
Next (asked the same evening): a bar that follows the line you are in (bold, headings, indent, bullets) – design
round first in the Design canvas; needs inline formatting in the text model and a level on list items.


## 0.72.0 – Planlægger: map, sending and Indkøb
Owner's four points (20 Dec): the quantity was hard to hit, lines without a product were not sent, Vælg vare opened by
mistake and was hard to close, the route map showed CARTO's "API KEY REQUIRED".
- Map: `maptiles.py` (`/api/hverdagsro/planner/tile/{z}/{x}/{y}`, requires_auth) fetches OpenStreetMap tiles with
  Hverdagsro's User-Agent and keeps them in `hass.config.cache_path("hverdagsro", "tiles")` for 30 days (max 3000;
  not in backups). Frontend: `TILES`/`fillTiles` in hv-plan-blocks.js (fetchWithAuth → blob url, set straight in the
  DOM after each draw). Dark mode is a veil (`.pn-map.dk .pn-tiles::after`), no CSS filter. Same idea as Samvio's geo.py.
- Send: `pn-send` sends products as products and the rest as `{name}` with `middagsro/list/add` (Middagsro ≥ 3.2 takes
  `name`), to the same shop entry; what fails (a Bilka basket) goes to the family's todo list.
- Indkøb row: the tile on the left is the only way into the chooser (dashed search tile without a product); the line
  under the name is text. »N stk« is `pn-qopen` → big stepper `.pn-qs` (UI.qty) until a pointerdown outside it.
  The chooser has a head (Luk, Fjern vare = `pn-punset`), closes on a tap outside or Esc.
- Bug: `morphKeyed` keyed a line and its chooser by the same item id, so the line vanished and the fold doubled when
  the chooser opened. Keys now carry the attribute name.


## 0.71.2 – charger search, third try
0.71.1 on his HA at 22:13: overpass-api.de "502 … at capacity, all query workers are busy"; kumi and private.coffee
answered 200 with Overpass's XHTML error page (the text was cut off). The OVERPASS_ALL edit in 0.71.1 had not
applied (ruff had wrapped the tuple) – maps.mail.ru is in now. _why() logs the page's Error line; the main server
gets one retry after RETRY_S. If it still fails: read "Charger search at" lines at debug and decide (Overpass is
the only keyless charger source; Open Charge Map needs a key).

## 0.71.1 – charger search, second try
On his HA after 0.71.0: overpass-api.de 502/timeout, kumi and private.coffee answered 200 with something not JSON in
~0.1 s. fetch_chargers now asks only node[amenity=charging_station] per box, tries POST then GET per server, logs
status and the first 200 characters of what came back (debug), and has more servers (maps.mail.ru).

## 0.71.0 – Kørsel: chargers found, from, stops, one way, start battery
- Owner 20:56: the map showed an error (it was 0 chargers: Overpass timed out after 30 s on one big around: query,
  logged only at debug as an empty TimeoutError). trips.fetch_chargers asks small boxes (_boxes, PIECE_KM 40) with a
  socket-key filter, OVERPASS_ALL tried in turn (18 s each), ChargersUnavailable → route.nochg.
- find_route(place, dest, start, via): OSRM through all points (route_via, legs), back route when via is set;
  ws planner/route takes from/via. Drive fields: from, via, dest, round (default true), soc; route: nochg, from,
  legs, back. Frontend: route editor (.pn-rte, inputs data-pn-dto + data-role to|from|via), placePicked/findRoute
  with a patch, data-pn-viadel, data-pn-reroute, data-pn-round, soc chip (data-pn-drive="soc").

## 0.70.0 – Sikkerhed 3D with two fingers, sensor sheet, cancelable touches
- Owner 19:40: everything works after 0.69.8 (the app had run old code). The debug log showed moveCancelable=false and
  no preventDefault taking effect on iOS 18.7, also for the knob: WebKit ignores non-passive listeners on a shadow
  root. The panel host now has empty non-passive touchstart/touchmove listeners (hverdagsro-panel.js constructor).
  debug_touch was turned off again on his HA.
- zoomPan (hv-m3-view.js): two fingers by touch events – pinch zoom, move (zoomed in), twist → yaw; the touch
  pointers no longer start the pointer pinch.
- sensorSheet (hv-security.js) for sec-more (3D markers, sensor list) and sec-ev without a plan item: logbook of the
  last day for that one entity, battery from battery_level or a battery sensor on the same device, sec-ctl buttons.

## 0.69.8 – touch troubleshooting
Owner 19:02: still no swipe/hold/handle/car slide on his iPhone after closing the app (CDP touch in Chromium works).
hv-debug.js records gestures starting on .pn-row/.pn-dh/.hf-car/.dk-kw while settings.debug_touch is true and sends
them to hverdagsro/client_log (logged as WARNING "Hverdagsro touch: {...}" only while some entry has the flag).
Turn on: hverdagsro/save section=settings with debug_touch true (merge the current settings); read
ha_get_logs source=system integration=hverdagsro; turn off again afterwards.

## 0.69.7 – the home-screen app reloads on a new version
Owner 17:56 (home-screen app): "ingen swipe virker". app.html read get_panels once, so the app never saw a new version
(the panel's _newVersion only runs from hass.panels, which app.html never updates) and kept old code. app.html now
asks get_panels again on the connection's "ready" and on visibilitychange and calls element._newVersion(v). The owner
must close the app once by hand to get there. If swipes still fail on 0.69.7, it is iOS itself: test with a real phone.

## 0.69.6 – fingers on iPhone
- Owner 17:09: no hold or drag worked in the app (car slides, swipe delete, handles; the record player's knob badly);
  iOS selected text instead. :host is now user-select: none + touch-callout: none (hv-style.js); inputs, textareas and
  [contenteditable="true"] are selectable.
- Swipe/hold/handle (hv-plan-note.js initNote) and car slides (hv-husfront.js bindSlide) take a finger by touch events
  (asPointer/finger make a pointer-like object); pointer events only for mouse/pen. DRAG routes handle moves (no more
  per-handle listeners). HELD swallows the touchend after a hold; a held line is contenteditable=false for 700 ms.
- Smoke tests send TouchEvents (new Touch) for fingers, plus one mouse slide.
- Open: the knob "virker virkelig dårligt" – ask what exactly (it already uses touch events since 0.63.8).

## 0.69.5 – one tap, swipe and hold, slide on the car cards
- focusLater (hv-plans.js) focuses at once (L.op draws synchronously) so iPhone opens the keyboard inside the tap;
  the double rAF is only a fallback. .pn-ghost has the p line's type.
- Swipe/hold in hv-plan-note.js (SW, closeSwipes, rowOk, rowDelete, rowMenu, daySheet). Row classes are pn-ol/pn-or
  (open left/right), pn-swiping/pn-sl/pn-sr, pn-hold – the old "sw" clashed with the global .sw swatch (width 32px),
  which is why swipe left never worked. row() (hv-plan-blocks.js) adds data-plan and a .pn-swok (swipeOk: tick,
  Betalt in budget, Jeg tager den in bring). NOCLICK swallows the click after a swipe/hold. Hold is off while the
  caret is in that line (iOS uses the hold for the caret).
- Car cards (hv-husfront.js bindSlide): pointer slide on .hf-cl (→) / .hf-cg (←), over 85 % calls lock/cover without
  confirm; FRONT.slide stops put("info") redrawing mid-slide; NOTAP swallows the click. Smoke: husfront SLIDE,
  plans SWIPE_RUN.

## 0.69.4 – lists, sheets, tabs while writing
listPop/clipPop are sheets (choiceSheet) – the .pn-slash popover did not open on iPhone (unknown why; the / menu
still uses it). syncBar toggles #app.pn-writing (CSS hides nav.tabs and #fab under 900 px). Lists get blockHead
with the list type as placeholder. commitLine deletes an empty list/todo item on blur, and an empty list block.

## 0.69.3 – undo/redo, bar, block menu
hv-plan-live.js HISTORY (undo/redo of my own ops: before/after snapshots per step, undo = diffPlan(after, before) sent
as ops). Typing groups by line (group "t:<line>"), ungrouped ops within 250 ms are one step. hv-plan-note.js:
syncBar() decides the keyboard bar (focusin/out, selectionchange, vv resize, after render); doHistory() flushes dirty
lines first and fixes the focused line's text. .pn-mini hides with a delay and pointerdown keeps focus.

## 0.69.2 – the note look (fix to match design round 13 1:1)
CSS block "0.69.2: the plan is one note" in hv-plans.js flattens blocks (not budget/drive), hides handles/menus/who
until :focus-within. Bars only on the Opgaver tab; no day header card (active day chip opens daySheet). placeBar()
in hv-plan-note.js positions .pn-kb by top from visualViewport (+followBar rAF for 1.6 s). Empty text lines are
deleted on blur (commitLine). .pn-tiles was the map layer AND the insert grid → insert grid is .pn-tgrid.
Smoke: LOOK_RUN fakes visualViewport. Sheets in Hverdagsro open from the top (app-wide), the design drew a bottom sheet.

## 0.69.1 – which shop
Middagsro 3.1.5+ search results carry store (shop name), entry_id (account) and wanted (the chosen shop when it is not
working). Hverdagsro keeps store/entry on the product (validation._product), shows fromLine() over cards/suggestions,
the shop on the line and the send button, and sends middagsro/list/add with the product's entry_id.
Note: REMA 1000's login got a bot check on 2026-12-19 (HTTP 202 page); Middagsro 3.1.6 says so plainly.

## 0.69.0 – Planlæggeren som note, live (design round 13, canvas "Hverdagsro – runde 13: Planlæggeren som note",
slug 6d651b46-1076-47e2-99e5-c86e5bc2cac1; generator scripts were in the sandbox only)
Backend: collab.py (apply_ops pure; PlanHub: visibility owner/shared, ops, create/delete, product, presence, batched
change messages PLAN_NOTIFY_WAIT, kind "plan"), planfiles.py (plan pictures under .storage/hverdagsro/planner via auth
views; link cards with an SSRF guard), trips.places (Photon). ws: planner/subscribe|ops|create|delete|product|presence|
places|link (+ check takes client, route takes lat/lon). panel_state planner is filtered per user; ws_save merges hidden
plans. Plans without owner = family plans (as before).
Frontend: hv-plan-util.js (helpers/parsers), hv-plan-live.js (ops queue, diffPlan/commit, subscribe), hv-plan-blocks.js
(block HTML), hv-plan-note.js (the note editor: contenteditable lines, beforeinput Enter/Backspace, slash menu,
toolbar, morphKeyed keeps the focused line on remote updates, share sheet), hv-plans.js (overview, acts, css, en).
Tests: tests/test_planlaegger_live.py; smoke part plans rewritten (run.mjs got window.__type/__press and blocks map
tiles); mock-hass knows the new commands (mockApplyOps).
Not from the design: B/I/S formatting (plain text model); "Påmind ved afgang" became "Læg i kalenderen".
Ideas next: rich text, pictures for Husbillede in the same private store, comments per line.

## 0.68.0 – Planlæggeren (design round 12, canvas "Hverdagsro – runde 12: Planlæggeren")
Frontend hv-plans.js (module "plans"; views planer and plan:<id>[/<day>|/opgaver]). Data: section "planner" =
{plans: [{id, title, color, kind plan|template, archived, days[], blocks[]}], products: {word: product}}
(validation._planner, PLAN_BLOCKS in const). Everybody ticks with ws hverdagsro/planner/check; grown-ups save the
section. Kørsel: ws hverdagsro/planner/route → trips.py (Nominatim, OSRM, Overpass; no keys), stops planned in the
panel by planStops (same rules as trips.plan_stops). add_plan action. Hooks: Hjem card "plan" (hv-forside DEFAULT),
Opgaver "Fra planer" (tasksCard), Lister (shopLists/shopCard, kind "plan"), + field (quickRows in hv-qsheet).
Who is a member id or a name; names that match a member are shown as the member (memberOf).
His two plans were added with add_plan from his own notes (the files are in tests/frontend/private only).
Ideas next: drag to reorder blocks; a block's own "send to calendar" for the schedule; charging prices on the way.

## 0.67.0 – the robot's board as a control centre (owner 19:34/19:46/19:48: "meget federe … animation i toppen skal være robotten, kørslen på kortet … styre de vigtigste indstillinger")
Built in hv-rplus.js: heroHtml = the robot itself (states s-charge/s-dock/s-clean/s-back/s-pause/s-err, .binfull);
liveHtml = control centre (ring), route, suggestion, favourites, queue, tabs Kort/Indstillinger/Pleje/Tal (TAB),
picked-rooms bar (.rp-bar2; "Inden kl." → roomba_plus.plan_clean end_by; while running → queue). The map animates the
robot along lanes inside its room (lanesIn + SVG animateMotion; not with reduced motion). Map lives in .rp-mapslot,
kept between redraws (after()). Settings = the robot device's entity_category config switches/selects (P.cfg); parts =
sensors with threshold_hours (P.parts). Backend: roomba.py RobotQueue + ws hverdagsro/roomba/queue (starts the queued
rooms with clean_room when the robot goes busy → docked). settings.robot_links {robot: {robot room: hv room id|""}}
("Forbind rum"). housePlan opts.noGo / opts.roomAct (Rum's map: rk-more opens the room popup, which has roomRobotHtml).
Hjem card key "robo" (hv-forside DEFAULT) = RP.homeNote (stuck now / done, dismissed by event time in localStorage).
Design: canvas page p4 shows the built states (screenshots). Ideas next: robot health sensor is "unknown" on his HA;
the next_likely_clean_window sensor too – both are shown only when they have values.

## 0.66.0 – Roomba+ on the house map (built: hv-rplus.js; housePlan opts fit/extra/after; m3h robot mark; Rum Kort in hv-hjemrum; Sikkerhed overlay; smoke part rplus). Remaining from the design: the + field sentences ("støvsug køkken og stue", "inden 17" via plan_clean, "hvor er robotten"), Hjem notices on room_completed/stuck, a sheet on tapping a room on Rum's map (now it opens the room), 'Inden kl.' in pick mode, manual linking of rooms without area/name match.
Was: (design round 10, page 2 "Forslag 2: husets eget kort")
Canvas b0dcc888-d530-437e-bc3c-17731485c56b (https://claude.ai/artifact/NqhquY1iHJRexoeB9MpYGJ). Owner: "Gør det" to the
proposal, then "brug husets kort i Hverdagsro 2d/3d og så ligger roomba oveni … Opdater artefakt. Og fortsæt" (= build).
Facts from his HA (Roomba+ = HACS roomba_plus, core roomba disabled): vacuum.roomba_2; siblings on the same device:
image.roomba_rooms_map (attrs rooms{name:{outline[[x,y]mm], region_id, room_id, x, y}}, calibration_points),
sensor.roomba_current_room (state room, attrs next_room, area_id), sensor.roomba_mission_progress (%),
sensor.roomba_estimated_end_time, sensor.roomba_rooms_overdue (attrs overdue_rooms, rooms{status}),
sensor.roomba_room_cleaning_history (attrs rooms{name: iso}), sensor.roomba_maintenance (attrs items[{id, part, level,
guide_url}]), sensor.roomba_phase, button.roomba_skip_room / _evac / _locate / _repeat_mission / _fav_<id>.
Services: roomba_plus.clean_room(room_name list), plan_clean(room_name, end_by), clean_overdue_rooms(max_rooms),
run_favorite(favorite_id), maintenance_done(item), get_rooms → {rooms:[{id,name,type rid/zid,area_id,estimate_sec}]}.
No live x/y: the robot is drawn at its current room's label point. Plan: match Roomba rooms to Hverdagsro rooms by HA
area (fallback: name), fit an affine map from the room centroids (least squares; on his house 13 rooms fit within
~24 drawing units), draw room states in Hverdagsro's own room shapes (housePlan with an overlay; 2D) and the robot as a
mark on the real 3D house (hv-m3-house houseAfter marks; 3D). Robot board (appboard vacuum) gets that hero, the
trip (progress, end, room order), Pause / Næste rum / Hjem, rooms with estimate + last cleaned, "N rum trænger",
favourites, pleje. Rum gets a 2D/3D house map with the robot; tap a room → sheet with lys/musik/støvsug.

- 0.65.0 (design round 9, canvas d10d2e49-c7a6-4192-a288-90a7d8b3c8bf, approved "Byg det"):
  - Model: MISSION gains `once` (Opgave: `made`, `date` deadline, `done_on` set by family.async_set_mission_done) and
    `turns` (Pligt in turns; `member` = first). family.py `whose_turn`/`mission_on_day` = hv-core.js
    `whoseTurn`/`missionOnDay` (TURN_EPOCH 2024-01-01; the turn moves one on per occurrence of the Pligt's days).
    Done Opgaver are pruned 7 days later (new day). Opgaver don't count for perfect days (streak/_perfect filter).
    Points > 0 = "Ekstra job", 0 = "Familiepligt" (his old missions have points, so they show as extra jobs).
  - `hv-opret.js` (module "opret"): `quickCreate` (six kinds; Opgave/Pligt forms in-sheet, others hand off to
    lists-newev / home-reward-form / lists-newlist / rutiner:tavle), `dutyForm` (edit/delete, act op-duty),
    `parseCreate` (names, i dag/i morgen/weekday/dd/mm, kl/HH.MM/ranges, hver dag/hverdage/hver <dag>), `createRows`
    (+ field rows with kind/who/when chips; hv-qsheet results, not for house words), inline `input[data-op-add]`
    (Enter, data-member) handled in its init.
  - hv-home: pTasks tabs (TASK_TAB, act home-ttab), dutyRow, routineSummary (Kids.routineMissions now returns `n`),
    new personPage/parentPage (`.pp-*`), taskRow shows deadlines (t-late) and turns.
  - Smoke part `opret` (8 runs), tests/test_tasks.py.
  - Next: Roomba+ (HACS roomba_plus) is installed on his HA (vacuum.roomba_2; core roomba disabled). Proposal sent
    (round 10 design next): live robot on the house map (image.roomba_rooms_map attrs: rooms{outline, region_id,
    x, y}, calibration_points), board from the outlines, sensor.roomba_current_room/mission_progress/estimated_end,
    roomba_plus.clean_room/plan_clean/clean_overdue_rooms/run_favorite/get_rooms (area_id per room),
    sensor.roomba_maintenance items, events room_completed/stuck. Point the robot appliance at the new entity.
- 0.64.1: Roomba room starts were refused (robot error 224, "Smart Map localization failed"): the robot's `pmaps`
  version (here 261218T…, made by the robot) is NOT what a start must name; the iRobot app names an older
  `user_pmapv_id` (260312T…, same as the schedules). Checked on his robot: our start (localApp, pmaps version) → 224;
  the app's start (rmtApp, app version, per-region params {noAutoPasses, twoPass}) → cleaning. `roomba.py` now keeps
  `maps` {entity: {pmap: version}} from non-localApp starts and schedules (`_app_version`, schedules parsed with
  `ast.literal_eval`), per-region passes (`row["p"]`, else the robot's own noAutoPasses/twoPass), zones as "z<id>"
  (type zid). The app's starts DO echo into lastCommand on his robot (region 29 = Soveværelse), so the owner links
  rooms by starting each once from the app; "Ret rum" lists the last/newest first. He has 14 rooms + 3 zones.
  Option not taken (yet): HACS "Roomba+" (johnnyh1975/ha_roomba_plus) replaces the core roomba integration and,
  with an iRobot login, gives room names, zones, favorites and the map outlines (cloud UMF) – if he wants names and
  a drawn map later, support its entities/services instead of building cloud login ourselves.
  Task model / person pages / + field: Design canvas "Hverdagsro – runde 9: Opgaver, pligter og personsider"
  (artifact d10d2e49-c7a6-4192-a288-90a7d8b3c8bf, boards Main, HurtigOpret, NyPligt, Felt, FeltAftale, Foraelder,
  Barn, ForaelderPC). He answered "Byg det" (15:10) – build it 1:1 next (0.65.0).
- 0.64.0:
  - Roomba rooms: `roomba.py` (`RoombaRooms`, on `family.roomba`, Store `hverdagsro.roomba.<entry>`) reads the
    roomba integration's robot (`entry.runtime_data.roomba.master_state["state"]["reported"]`): `pmaps`,
    `cleanSchedule2[].cmdStr`, `lastCommand`; remembers region ids seen in starts (state listener). ws
    `hverdagsro/roomba/info` and `hverdagsro/roomba/clean` (grown-ups; `vacuum.send_command` start with pmap_id,
    regions, ordered, user_pmapv_id = the pmaps version). Links in `settings.roomba` {vacuum: {roomId: [region ids]}}.
    Frontend `hv-roomba.js` (module "roomba"): board section `roomsCard` (in hv-appboard liveHtml for vacuums),
    `roomsFor`, `cleanRooms`; room Apparater layer row (hv-r5-app.js); + field row "Støvsug <rum>" (hv-qsheet.js,
    before the light rows). The owner's robot: j7, one map, schedule regions 2, 4, 25, 26; names are cloud-only, so
    he links them himself (board › Støvsug et rum › Prøv). Smoke ROOMBA (smoke-appl), tests/test_roomba.py.
  - Volume knob (hv-deck.js): fingers via touch events (begin/turn/finish), mouse/pen via pointer events; smoke
    KNOB uses TouchEvents. The 0.63.6 fix did not help on his iPhone.
  - hverdagsro-panel.js `_newVersion`: reloads once (sessionStorage `hv-reload-<v>`) when panel config / hass.panels
    show a newer version than the loaded module's folder (`LOADED` from import.meta.url).
  - Ønskeskyen guess shared: `oskyTo(ctx, l)` in hv-core.js (settings, person pages, kids, lists) and
    `Osky.target()` in osky.py (child wish permission).
  - Skoleskema phone day view (`skemaDayList`, `.skd*` in hv-kids.js, media max-width 640px), `lessonParts`.
  - Kid greet chips over the house photo (hv-husfront.js `.kidbar > .glass` as `.hf-chip`).
  - Parent page "Ny opgave" (home-quick mission with member).
  - Open, waiting for the owner: task model (Opgave / Pligt / Rutine, points as a flag), search-to-create in the
    + field, person pages redesign – proposal sent 2026-12-18, needs a Design canvas round after his answer.
- 0.63.7: hv-appboard.js robots (vacuum, mower) no longer use CSS offset-path (his iPhone left the robot at the
  stage's 0,0): `.apb-vs-bot/.apb-pk-bot` carry `data-rt` (route) + `data-t0` (state start, ms) or `data-at` (still
  second); `botAt(rt, s)` (exported) follows the old keyframe stops with getPointAtLength on hidden measuring paths;
  one rAF loop (`kickBots` from heroHtml, roots in ROOTS) places them; reduced motion: every 4 s. Smoke SCENES checks
  route position and movement.
- 0.63.6: hv-deck.js knob: `data-drag` (room page / pull gestures leave it alone), non-passive touchstart/touchmove
  preventDefault on `.dk-kw` (iOS scrolled and sent pointercancel, so no volume_set ever reached HA – checked in his
  logbook: no knob calls from his user), relative turning (`ang`, `g.turn`, clamped; no jump to the touch angle),
  a moved turn is committed on pointercancel too. Smoke KNOB in smoke-rum. hv-cielo.js: `hvPxAspect`/`hvDiscQ` in
  the shader – the moon and sun discs scaled across by (hfov/w)/((hMax-hMin)/h) (≈1.8 on a phone; hfov is clamped to
  ≥1.1, so the moon was tall and narrow).
  Asked, not built: Roomba to single rooms (see "Roomba" below).
- 0.63.5: paintHouse draws the "f"/"g" tints with source-atop (they filled the transparent sky black at night).
  hv-himmel weatherOf: cloud_coverage × 0.8 unless rain/snow (a 100 % deck rendered flat grey).
- 0.63.4: cutFrom: a picture with >60 % of its sky columns transparent at the top → { mask: null, low } (no cut,
  horizon only). fallHtml draws rain/snow in front again with the living sky (the owner wants weather in front).
- 0.63.3: hv-cielo.js `hvOvercast(target)` after buildSkyTarget: under cover > 0.7 the direct light (lightCol) goes
  neutral grey and weaker, sunCol off, ambient from the grey sky, sunset tint off (Cielo lit a closed deck with the
  low, warm winter sun → brown). The owner now uses his own transparent-sky pictures (*_t.webp).
- 0.63.2: skylineOf counts transparent pixels as sky, so pictures with the sky already cut away get the right
  horizon. The owner made new transparent-sky house pictures (day/dusk/night/vinter + layers); converted to
  lossless WebP (pixel-identical) and handed to him to copy to /config/www/house-front/ (ha_write_file is text only).
- 0.63.1: hv-cielo.js layout(): `horizon` is now the sky's elevation 0 itself (Cielo put its horizon 18 % above
  the ground line, so its ground showed as a grey band above the roof); front 3 px under it. Sky cut analysed at
  720 px wide with a 2 px edge.
- 0.63.0: the living sky (design canvas round 9, approved). `hv-cielo.js` = Cielo Weather Card's src 20-util,
  30-astro, 40-sky-model, 50-shader, 55-cinema, 60-renderer (MIT, notice in the file head) + our driver `mount()`
  (scenery 0, `horizon` = fraction of the canvas, quality cinema/high/medium/low/still, auto step-down, still on
  software WebGL, pause when hidden/not intersecting, at night the view squeezes in the moon). `hv-himmel.js`
  (module "himmel"): `headerSky` on Hjem's top (#hf-live canvas in .hf-sky; `.hero .hf-live` z-index 0 beats
  `.hero canvas` z -1), `skyline()` cuts the house picture's own sky (column walk on the day picture, mask item "m"
  in paintHouse; horizon = the lowest sky row), weather sheet `sunMoonHtml`, Mine indstillinger card `skyCard`
  (localStorage "hv-sky" {q, auto}, per device). The arc (arcHtml/G.arc) is gone; painted stars/clouds/rain and the
  occasion moon only when there is no WebGL. Only the husfront top uses it; the old painted sky (createSky in
  hv-sky.js, tops "sky"/"ev") is unchanged. Smoke: SKYQ + live/cut checks in smoke-husfront; unit: skylineOf, almanac.
- 0.62.2: fixed room angle. hv-m3.js: `TURN` (in memory) holds Vend/drag turns; `yawOf` = TURN ?? `fixedYaw`
  (model3d.rooms[id].yaw, quarter turns, fractional allowed — validation.py `% 4`); `resetTurns()` from the panel's
  onNavigate. The fixed angle is set only in the import (dragged angle kept, not rounded) and in Husbyggeren's 3D
  editor (hv-m3-edit.js: E.yaw0/E.yaw, `yawMoved` counts as a change, Vend/drag → `gemOn`, Gem saves
  rooms[id].yaw, Fortryd alt resets). The owner did NOT want a "Gem vinkel" button on the room page.
  The old per-device localStorage `hv-m3-yaw:<id>` is no longer read. `print3(..., yaw)`: rumkort cards use
  `fixedYaw`. rumkort: a tap on the slide (not buttons/inputs, not after a drag) or the name opens the popup.
  Stemninger: `S.pressId` keeps `.v5l-press` through morph; the press captures room+mood; images
  pointer-events none / no callout; `steady()` freezes the known moods' order 60 s after a touch (S.touched,
  reset on the Stemninger tab). Smoke: STEADY in smoke-stem, card tap in smoke-hjem.
- 0.62.1: "Gem som ny" from a scene (kind ha: Hue, YAML) hides the original: the family's list `page.hideMoods` on the
  room in Husbyggeren (same house save as the new mood) when the mood is the family's, else the member's prefs
  hideMoods. `hiddenOf` = own ∪ family; the eye on a family-hidden mood shows it for the family (parents only). Toast
  "Gemt som ny · … er gemt væk" with Fortryd (k unhide, S.unhide).
- 0.62.0 (canvas round 8, approved): Ret en stemning in hv-r5-lys.js. "Ret" in the long-press preview → `editHtml`
  (morphed into the preview sheet by `pvRender`), S.ed = { room, id, draft per lamp, open, sendT, saved }. Controls by
  the Lys lamp kind: color (Hvid/Farve, hue 0–359, saturation 20–100, ct in its own min–max), white (ct), dim (bri),
  plug (on/off). `edSend` sends via sendAll (at once on change, ≤ every 300 ms while a slider moves). Start: the room's
  undo snapshot (`snapshot`) and the mood in the room; Fortryd / closing the sheet (onClose) → the snapshot back.
  `editable(ctx, m)`: "scene" = scene.* with attributes.id and platform homeassistant → GET/POST
  config/scene/config/<id> (other entities kept, lamps as state/brightness/color_mode/hs_color|color_temp_kelvin),
  then scene.turn_on after 800 ms (looks.py takes the look again); needs hass.user.is_admin. "mood" → `storeMood`
  in place (family: house room page.moods; me: prefs). Else (Hue, script, YAML scene, preset) → a new mood
  "<name> (egen)". Fake HA: scene.stue_laesning (platform homeassistant, id 1700000000001) and callApi
  config/scene/config. Smoke: EDIT in smoke-stem.mjs (phone + 1280 dark en).
- 0.61.1: rumkort pictures = the room page's: `print3` (hv-m3.js, one fixed size 340×200, own queue in hv-rumkort.js,
  the room shown first, object URLs, stale print kept until the new one) for 3D rooms; `isoRoom(fit: "cover")` for
  the rest, cached per room and drawn again only near the room shown; the picture fills the card under a scrim.
  `statusLight` (hv-rooms.js): entity_category config/diagnostic lights are never lamps (the owner's UniFi AP LEDs
  "Depot/Børneafdeling/Voksenafdeling LED"); area lights hidden in HA are skipped too (also in m3-import areaLights,
  qsheet, play). Lyd TV transport: a TV in state "on" gets the combined play/pause icon. Stemninger: the click after a
  long press is swallowed (preview stays); no-change preview lists the mood's lamps; plugs compared on/off only.
  `closePickers()` (hv-hjemrum.js) from the panel's onNavigate. rk popup body overflow-x hidden.
- 0.61.0 (canvas round 7, approved; "Skal gælde alle"): hv-forside.js `homeLayout(ctx, cards, familyHtml)`. hv-home.js
  draws its cards by key (fam rum godk dag fast mad maal opg; mad/maal hold `__SPAN__`, s6 only when next to each
  other) and every card gets `data-home`. settings.home_order / home_hidden (validation.py, max 30 keys of ≤ 20
  chars) for the whole family; `orderOf` keeps a new key at its DEFAULT place. Below 1024 px the grid is split around
  the family band (`.fe-a`, aside, `.fe-b`); from 1024 px grid areas keep it left. The list: ctx.sheet with class
  fe-sheet (bottom on a phone, a right panel from 700 px), patched with morph (a finger keeps its element), ≡ drag by
  pointer with the rows moved in place, arrow keys on ≡, eye, Som fra start; each change re-renders at once and is
  saved after 500 ms. Long press 600 ms on `[data-home]` (parents) opens it with the card marked; the click when the
  finger lifts is swallowed. ctx.sheet got `onClose`. Smoke: FRONT in smoke-hjem.mjs (phone + 1280).
- 0.60.1: the room row (hv-rumkort.js) is a native sideways scroll with snap points (the owner's iPhone could not
  swipe the pointer version); the room shown follows the scroll (captured scroll on the root, 120 ms), dots scroll to
  the slide, `keepShown` puts S.id back in view after a draw, a mouse drags it. `swipeToClose` in hv-core.js on every
  ctx.sheet: touch from anywhere when nothing above is scrolled (not fields, canvas, [data-drag], touch-action: none,
  [data-own-pull] = energy/security's own zones, [data-qs-drag]); mouse from a grab bar or the top 56 px; > 110 px or a
  flick closes. run.mjs: `--touch` gives evals `window.__swipe(x1, y1, x2, y2, ms)` (CDP touch), and every run has
  `window.__drag` (mouse).
- 0.60.0 (canvas "Hverdagsro – runde 6: Rumkort på Hjem", board 18, approved with "Byg det"): `hv-rumkort.js`
  `roomCards(ctx)` on Hjem (first card in the main grid; replaces `hereCard`, which is still exported). Slides from
  `cardRooms(ctx)` (hv-hjemrum.js: Her nu first, then the frozen list order); the doll's house (`isoRoom`, still, only
  near the shown slide), power = `roomToggle` (Sluk alt / Tænd igen), slider = `lightCall` on the lit lamps (all when
  none is lit; 0 = Sluk alt), swipe (pointer on `[data-rk-view]`) and dots; S.id keeps the room shown. Wide: 340 px
  slides, the shift clamped by the measured width. ••• = `ctx.sheet(…, {cls: "rk-sheet"})` (bottom on a phone, centred
  from 700 px) with the room page's own panels via `roomLayers`/`layerPart` (hv-room5.js) under `data-room`; the
  popup is morphed again after each Hjem render; layer keys from a panel's `open`/`r5-open` switch the popup's layer.
  "Hele siden" sets the room page's layer (`openKey`) and opens it with hj-open's animation. Smoke: HOME_CARD in
  smoke-hjem.mjs (phone + 1280).
- 0.59.0 (approved by the owner from before/after screenshots): `geometry()` wide = full width (`full: true`, class
  `hf-full`): Hjem HF = max(530, min(0.96·h, 0.7·innerHeight)), t = HF − h if the picture is lower, else 0.75·(HF − h)
  (crop mostly from the top, the cars stay); a page's top HF = min(300, h), t = 0.45·(HF − h). The sun arc is kept.
- 0.58.1: `hf-wide`/`hf-menu`/`hf-scrolled` are cleared when the house top is not used (they stayed after Hjem and broke
  the bleed pages on a PC). Wide bleed pages (hv-style2.js, min-width 861): the tabs in the logo row (grid row 2, 82 px),
  `bl-scrolled` (panel scroll > 60) makes them a bar; not in a room (`.r5.wide`): there the hero is sticky, the right
  column's dark band (`.r5-col::before`) is sticky and `--r5-tabs` is 0. Madplan: `views.madplan.bleed` when
  Middagsro's element is ready; `mrPage(view, head, {title, kicker})` → `_v3HeaderBody` draws hero copy (kicker,
  title, Middagsro's `_v3Tonight`) + budget. Smoke: `smoke-top.mjs`. The fake Middagsro now draws `_v3HeaderBody`.
- 0.58.0: one Husbygger (`hv-husbyg.js`, view `hus[:3d|forfra|oppefra|tegnet|billeder]`, parentOnly). Oversigt with
  the parts and "Hvad vises hvor" (settings.show = {top: front|ev|sky, picker: photo|plan, rooms: 3d|plan, sec: 3d|2d};
  a missing key keeps the old automatic choice). The editor (`husbygger`) shows the same tabs via `setTabs` (hv-house),
  `sceneSection` comes in via `setScene` (hv-settings) – both inverted so node unit tests never import hv-home.
  Build progress: `BUILD` + "hv-build" event in hv-m3-edit.js, sent with ws `build_progress` (throttled 3 s) and held in
  memory (`hass.data["hverdagsro_build"]`), pushed with `build_subscribe`; the plate `#bpill` in the top. Canvas
  "Hverdagsro – runde 5: Samlet Husbygger" boards A–L. Smoke: `smoke-husbyg.mjs`.
- 0.57.0: zoom in the whole house (Sikkerhed 3D): view S.zoom/panX/panY in mat(), view.zoomAt/panBy, `zoomPan()` in
  hv-m3-view.js (pinch, double tap, dblclick, ctrl-wheel; touch-action none while zoomed); dragTurn pans when zoomed and
  stops when two fingers take over. Next: the owner asked for one Husbygger page for 2D and 3D (proposal on the canvas).
- 0.56.2: rebuildRooms is single-flight (REBUILD) and lays the rooms built in the run over each fresh cfg3 copy before
  saving (the owner's elmer/elvin had gone back to bv 0 after a full rebuild).
- 0.56.1: `keptGlb(hass, onPct)` in hv-m3.js fetches the kept GLB with Range requests (8 MB, 4 tries each); used by
  openKept, rebuildRooms and the editor. The owner's 253 MB file failed in one piece over Nabu Casa.
- 0.56.0: Musik. Højttalere: `mu-link` per speaker (join/unjoin with the open zone, groupable() = same platform).
  Udforsk: apps without thumbnails get App Store icons via `hverdagsro/music/app_icons` (appicons.py, iTunes lookup by
  bundleId, then entity=tvSoftware; memory cache 7 d / misses 1 d, nothing cached when the store fails). Play:
  `playPause()` sends media_play to the Music Assistant twin (radioPlayer) when the speaker holds an http stream
  with the same title and is not playing (an MA stream URL dies with MA's queue); used by mu-play, mu-spk, r5-media.
- 0.55.0 (boards "C · Pynt i himlen" and "C · Pynt på huset, fotoversion" in the Forside canvas, approved):
  **house decor** – hv-husfront-deco.js (rewritten) `pyntHtml(key, c, { lit, flag, fire, seen })` → small photo-like
  pictures (frontend/pynt/*.webp, made offline in the session with numpy/cv2) in a layer as big as the picture
  (`#hf-deco.hfp-layer` in `.hf-pynt`, a sibling of `.hf-house` without its top fade, scaled with transform) placed
  by the windows (`box`, `sill: false` = nothing on the sill; narrow = door glass: star + candle only; cobwebs take
  turns left/right corner; sizes follow the window's height, fixed sizes scale with the median window height / 52)
  and the garden settings `flag` [x, y, h] (strips waving, drawn for a 276 px pole), `fire` [x, y, size?],
  `pumpkins` [[x, y, w, carved?]], `flowers` [[x, y, w]] (validation.py `_garden`). Flag on grundlov/fodselsdag/
  bryllup on the day from 8 to sunset, fire on sankthans day after dark, lit versions at dark ≥ 0.35; on a phone the
  flag/fire are moved into the visible part (`seen`). Occasions are the 11 shared with EV Planner/Middagsro plus
  `maj4` (4 May, candles; no day greeting). The window tint at påske/halloween, the eave garlands, confetti, sparks,
  the birthday banner and `.hf-bon` are gone. The owner's garden positions were set in his settings after install.
  **Sky** – hv-husfront-sky.js `skyDeco(key, { W, t, wide, dark })` → `{ back, front }` (moon behind the house in #hf-skyin,
  figures over it in #hf-fall) for jul (Santa team, two gallop frames, golden dust, every 75 s), halloween (witch +
  bats + orange moon), sankthans (witch), nytaar (rockets + streak sparks, dark only, 3 bursts on a phone), fodselsdag
  (balloons); silhouettes get moonlight from a light copy under them (`.rim`) and a radial glow (no CSS filters, the
  HOME smoke forbids them in #hf). The band is the free sky over the roof (phone 85 px, wide 110 px). The art (paths)
  was drawn in the prototype and lives in the module. Module CSS is joined into one <style>: an unclosed brace in one
  module nests every later module's CSS (check with CSSStyleSheet.replaceSync when CSS changes).
- 0.54.0: snow on the ground – `snow.py` (`step`: minutes of snowfall counted at ≤ 1.5 °C, sleet half; melts above
  1 °C at 0.25 min per minute and degree, twice in rain; `lies`: on from 60, off at 0) and `binary_sensor.py`
  `SnowSensor` (platform added; device "Hverdagsro"/Hjemmet; follows settings.weather or the first weather entity,
  ticks every 10 min, restores `snow_hours`). hv-husfront.js `snowLies`: the settings' `snow` switch on, else the
  sensor (found by platform + translation_key "snow"). The owner's switch is `input_boolean.sne_liggende_udenfor`
  (never turned on by anything).
- 0.53.0 (one-house plan step 3, "one model"): hv-house.js `afterHouseSave` (Set of hooks called after Husbyggeren's
  save with the house before and after); hv-m3-house.js registers `onHouseSaved` in its `init` → hv-m3-sync.js
  `syncFromDrawing(ctx, before, after)`: file things (`m3-<id>`) → `things[room:id]` dx/dz/turn added (through the
  room's map, `roomMaps` reads it from the room file header) and `ent`; library pieces (`m3-<room>-<piece>`) and
  Husbyggeren's own kept pieces (`hb-<item>`) → `extra[room]` x/z/turn/ent; new furniture in a 3D room → a new `hb-`
  piece; removed → piece gone / thing hidden; an m3 lamp's entity → `lamps[id].ent`. Changed rooms get `bv: 0` and are
  rebuilt by `rebuildRooms` 12 s after the last save (`__hvM3SyncMs` in tests) on a computer with the kept file, else
  by autoRebuild later. `BUILD_V` 2: editMesh records `it.mv` (the move made in the file) and pack keeps it;
  `drawingOf` places a file thing at lo/hi + dx − mv (before this, a move made in the editor was counted twice in 2D).
  Smoke `SYNC`.
- 0.52.0 (one-house plan steps 1 and 2): **Sikkerhed's 2D plan from the 3D house** – hv-m3-house.js `planFromModel(ctx)`
  reads only the header of each room file (`olFetch`, outlines kept in localStorage `hv-m3-ol:<rev>`, unused ones
  pruned), maps the rooms back with one map for the whole house (`houseMap`: least squares over every room's own map, so
  shared walls are drawn once) → `{ room: { pts, out, ops: [{k, a, b, c, d}] } }` in plan units; hv-house.js
  `housePlan(ctx, { rooms3d })` → `houseSvg` draws those rooms with their outline, walls as the band `out`–`pts`
  (`.hx-wall3`, evenodd) and openings cut out of the band (`.hx-op3`, clipped to all bands); drawing walls under a 3D
  band are left out (hedges/fences stay); labels by `labelAt`. **A drawn house becomes 3D** – hv-m3-drawn.js
  `drawnGlb(house, lightKinds)` makes a .glb of the drawing (`wallsOf`: room sides once, shared runs 0.1 m in the
  middle, outer runs 0.3 m outside, outer walls round the house's corners only; `opensOf`: doors/windows/ports by
  position and angle → openings with a door, gate or window+glass; a floor slab; lamps by LIGHTK kind) and
  hv-m3-import.js `openDrawn(ctx)` imports it like a file (`I.fromDrawing` → `model3d.file.drawn`, validated). Card:
  *Byg 3D fra tegningen* / *Byg igen fra tegningen* (mode new). Furniture comes in as Husbyggeren's own kept pieces
  (`extraOf`). Smoke `SEC2D`, `DRAWN`; unit test with a 3-room drawing.
- 0.51.0 (one-house plan step "Sikkerhed 3D", see the plan at the bottom): hv-m3-view.js `make(cv, Rs, o)` draws one or
  many rooms (`view3d` = one; `viewHouse` = many, `rooms: [{ R, S: { lamps, item, off } }]`, shared `S` for yaw,
  near, light). New hv-m3-house.js: `has3dHouse`, `houseHtml` (canvas + `.m3h-mk` markers), `houseAfter(ctx, marks)`
  (loads every 3D room once – rooms inside another's `opts.with` are skipped –, lamps per room, markers placed with
  `applyMap(R.map, x, y)` of the room the plan point is in). Sikkerhed (hv-security.js): `sec-view` 2D | 3D per device
  (localStorage `hv-sec-view`), `marks3()` from house items with `ent`/`lock` and `sensors()` states. Smoke `SEC3D`.
- 0.50.0: `autoRebuild` (hv-m3-import.js `init`): 20 s after start, on `onComputer()` + admin + kept file + visible
  page, `stale3` rooms are rebuilt with `rebuildRooms` and a `.m3-rbpill`; at most every 6 h (localStorage
  `hv-m3-autorebuild`, cleared on success). Editor `Mål` (`E.meas`, `measure()`: nearest gap per compass side, top 3,
  in `.m3e-snapt`). The owner had not pressed Byg rummene igen by 00:10 – his rooms had no `bv`.
- 0.49.0 (editor step 1 of the approved design "runde 8"): hv-m3-edit.js `snapped` → `snapWall` (WALLY: nearest
  non-open side, back to it, `turn` = atan2(-inn), centred over a solid within 12 cm or the wall's middle) /
  `snapFloor` (nearest side within `SNAP` 12 cm flush, corner, `BACKWALL` pieces turned round when facing the wall,
  neighbours per world axis: flush or centre within 7 cm); `E.snap` (button `.m3e-snapb`), Alt = free; words in
  `.m3e-snapt`. `fillGap` (Fyld ud, shown for BACKWALL or pieces at a wall), `wpos` (Venstre/Midt/Højre), wall
  stepper for all wall pieces, `nudgeHtml` + `screenStep` (arrows by the view's Jacobian, snapped to a room axis),
  `movedOf`, and `change()` folds a session move into the piece (its index changes on rebuild). put(): BACKWALL floor
  pieces go on the best-seen wall. Smoke `SNAP` (computer + phone). Layout: `.m3e.wide.insp` (footer becomes a right
  inspector when something is chosen), `.m3e-ltabs` Plan / Ting i rummet on the left, phone tabs `E.ptab` (`.m3e-pg`).
  *Sidder på* (`on` action, `.m3e-on`: catalogue `opts`, or Gulv/På møbel for "På møbel"
  pieces; På møbel = highest solid top under its middle). Distances while dragging in `.m3e-snapt`.
- 0.48.0: `AP.LOFT` ("loft") – an appliance room: `applianceRoom` gives it for `room: "loft"` and for kind `vent` with no
  room; Rum select has *Loftet*; hv-apphouse.js draws the loft group as a cell in a taller roof (`has-loft`,
  `.ap2-loft`); the boards name it *Loftet*. The owner meant only this by "apparater på loftet" (not the room page).
  Design canvas "Hverdagsro – runde 8: Rumeditoren" (https://claude.ai/artifact/KKkLoWET7mURHfjuZfZaWF): approved
  ("Ser fint ud") – Main (computer: list / 3D with Vend, Snap, Mål / inspector with Sidder på, væg, Venstre-Midt-Højre,
  size, Følger), Snap (tv snaps screen-out to the nearest wall and centres over what it stands by; worktops fill the gap
  to wall/neighbour, offer an L), Telefon (sheet with Flyt / Størrelse / Følger, 1/10 cm nudges). Its Loft board was a
  misunderstanding; next: build the editor from Main/Snap/Telefon. Lydrummet: rear-speaker dots used the class `sat`,
  which the global style spins (points orbit) – now `v5y-sat`. Avoid generic class names in SVG.
  Quick routines: `hass.services.script.<id>` has no fields/description on his HA – `loadScript` (hv-quick.js) reads
  `script/config` once per script before the sheet opens (1.5 s cap); the mock answers it from `__hvScriptConfig`.
- 0.47.0: `BUILD_V` / `stale3` (hv-m3.js); rooms carry `bv` (validation: int 0–1000, else dropped); import and the
  editor's remake stamp it. `rebuildRooms(ctx, ids, step)` (hv-m3-edit.js, shares `makeRoom` with `remake`) reads the
  kept GLB once in a Pool(1) and builds + bakes + saves each stale room; Indstillinger card shows *Byg rummene igen*
  (`m3-rebuild`, `RB` state, `.m3-redo`) on a computer with a kept file. Build: wall tops over own thickness only
  (no `span` to the mitred outer corner), end caps own thickness, convex outer corner quads in group `-20000 - i` →
  groups carry the next side's normal as q[6], q[7]; the view hides a group when either normal faces the viewer.
  Colours: `lampStates` linearizes `rgb_color` (pow 2.2) and sets `col`; glow uses neutral weights for `col`.
  The owner's pantry door (kitchen extra p13 `kdoor`) was moved in his data to z -6.068 (front flush with the tall
  cabinets at -6.03); it shows after *Byg rummene igen*. The mock serves the kept GLB back (`m3glb`); smoke REBUILD run.
  Open from his 19:20 message: the editor rethought (design canvas first: snapping to walls, auto widths/heights,
  TVs only screen-out, navigation/selection); appliances on the ceiling (Genvex/Nilan in the loft); the kitchen's
  alcove partition stays in front (an inner wall with a baked diagonal shadow) – look at it after his rebuild.
- 0.46.0: build: inner wall faces/tops grouped -10 - side (hide with their side); a side's own faces only up to
  min(1.2, 0.45 × the room's depth); library wall pieces carry `wall` (bake `ONWALL`, editor WALLY = ONWALL). Editor
  scrolls on a phone (sticky header/bar, svg pan-y, `tallp`). Preset: L worktop, `set` on pieces (validation word),
  replaces a saved set (legacy: same id stem as its worktop). Appliance kind `charger` (+ suggestions for climate/fan
  heat pumps and ventilation, charger states). Open: the pantry door in the kitchen (library `kdoor`) – asked the owner
  which line it should follow (the oven tower stands 60 cm out from the wall; the tall cabinets to the right are in
  the wall's line).
- 0.45.0: appliance kind `airfryer` (validation, KINDS, guessKind, `airfryerSvg`, `airfryerScene`, house/iso/3D);
  library `pshelf` (fill "pantry", seed), `wtop`, `airfryer`; sprite regenerated (tests/frontend/tools/thumbs.mjs);
  editor `PRESETS` / `preset()` / `doorSides()` (Indret rummet › Viktualierum; pieces marked `pre` in the session).
- 0.44.0 (step 1 of the one-house plan, see below): the pencil on a 3D room opens hv-m3-edit.js (`m3-ed`); the old Møbler
  panel (`mebCard`, `m3-meb` …) is no longer reachable and goes in the clean-up step. Editor: `listPanel` (Ting i
  rummet), `tap3` (pick in 3D, chooser `E.pick`), `drag3` (floor or wall), `fitHits` (44 px), `follow()` with
  `entChoices` (hv-m3.js), entities kept as `E.ents` (`f:` thing → `things[room:id].ent`, `l:` lamp → `lamps[id].ent`,
  `x:` library → `extra[].ent`), Væg mod dig `E.nearv`. Library: `houseItems()` (I huset), `haItems()` (Fra Home
  Assistant). 3D: `funcOf`, `pieceEnt`, `linkedOn`, `liveOf(..., linked)`. Start billigst: `EP.pick`, `sb-pick`,
  `sb-time`.
- 0.43.6: `slow` is a timestamp (6 h; old `true` ignored), measured over 8 draws (first 2 and Husbyggeren left out,
  > 150 ms); a failed view frees the prints' canvas and is retried (`GL_FAILS` < 3, after 5 s); `retry3()` and the
  room's *Vis i 3D* button (`r5-3d`). The owner's phone lost 3D after he added speakers in Husbyggeren.
- 0.43.5: TV screen flipped to read left-to-right on the page; speaker rings are screen circles; Husbyggeren speakers
  without a 3D piece (applyMap of the drawing, height by `sk`) join the live list. `liveSvg` exported (tests/checks).
- 0.43.4: `frontOf` (exported) picks the back as the side nearest a wall (`rayGap` to the room's outline), else the
  side towards the middle.
- 0.43.3: lamp rows of the import keep per-spot lights (`r.each`, `entAt`, `spread`); the update's per-lamp choices no
  longer collapse to the last. The owner's spots (Voksenbad 5, Køkken 2) were saved collapsed before this: he re-picks
  them in Møbler › Lamper › Lyset følger.
- 0.43.2: `onComputer()` in hv-m3-import.js (any-pointer: fine and not a phone UA) gates the 3D import buttons and act;
  the card shows a note on phones (the owner's import crashed his iPhone).
- 0.43.1: build — floor in openings in its side's group (`floorAdd` [quad, s.i]), tops only over the side's own high
  face (`s.face`); `sameTv` in Samme sted; osky keeps `refresh` (never in state) and `_renew`s once on a failed fetch;
  settings show *Log ind igen* on an account error. The owner must sign in to Ønskeskyen once more to get a renewal key.
- 0.43.0: `live`/`liveOf`/`liveSvg` in hv-m3.js (replaces `drums`): an SVG over the canvas (`.m3-live`) drawn on the
  view's projection; things found by `LIVE_KIND` (library fk, file k, name); appliances by `appliancesInRoom` +
  `status` key, TV/speakers by `roomMedia`; a library washer/dryer with its own `ent` keeps its `spin` circle.
- 0.42.0: own library (`hv-m3-own.js` readers GLB/glTF/OBJ+MTL/FBX binary/DXF 3D faces, `shape` into the unit box with
  a triangle budget, `thumbOf`; `hv-m3-ownreg.js` the "HVLB" form and the models read; model3d.py `LibView` lib/;
  model3d `mine` [{id, n, g, s, pl}], extras `fk: "own", own: id`; the pool sends each worker the models once;
  Husbyggeren library category *Mine* with import panel). Møbler lamp rows: *Lyset følger* (`m3-ent` input → model3d
  lamps). Stemninger prints in 3D (`print3` in hv-m3.js, `pic3` in hv-r5-lys.js). Build: walls clipped past their ends by
  the adjoining wall's thickness, thickness ≥ the depth of the side's openings, reveals/sills only beside openings
  (`s.ops`, `inOp`). Plan: LDR/recessed spots are lamps. Old bakes keep the old geometry until Ret 3D-huset.
- 0.41.0: `drawingOf` / `syncDrawing` (hv-m3.js): house items m3 (with `m3r`) from the room file's items and the 3D settings,
  `off3` on Husbyggeren's own and lamp items hidden in 3D (hv-house.js plan and hv-iso.js skip them); synced on Møbler save,
  Husbyggeren 3D save, import (`I.drawn`) and once a session per room. Import: `del` false by default, mode `edit` (Ret
  3D-huset, `openKept`), `thingsBefore()` with `I.renamed` in update, no second copy of extras.
- 0.40.0: Møbler (hv-m3.js `mebHtml`, drawn in `.m3-mebhost` in #app by `mebPortal`): groups (`catOf`: library catalogue,
  the file's kind `k`, names), switches (`m3-vis`), `samePlace` groups with *Kun denne*, a tap in the room (`pickAt`, the
  piece's projected box `outline`), `.m3-selbox`, *Flyt* (`openEdit(ctx, room, { sel })`). Bakes carry items' `k` and `fk`.
- 0.39.2: `grouped()` in hv-m3-plan.js merges a thing's copies and same-named parts inside it; bakes carry `ops` (the room's
  doors/windows on their wall: k, a, b, y0, y1, n) and the layer over a 3D room (hv-iso.js, `V.world`) clips the floor to
  `R.pts` and puts sensors on the nearest 3D opening of their kind; no layer swipe on `.m3-cv`; `keepRows` in hv-m3.js.
- 0.39.1: the import's *Færdig* makes the rooms a few at a time (lanes of build → bake → store; bakes kept off the
  worker that holds the file, `Pool.run({ off })`). All at once held every room's mesh together and crashed the tab.
- 0.39.0: furnishing in 3D (design canvas "runde 7: Møblér i 3D"). `hv-m3-cat.js` the library (categories, sizes, placement;
  pictures in `hv-m3-lib.webp`, made by `tests/frontend/tools/thumbs.mjs`), `hv-m3-lib.js` the pieces and lamps
  (`libraryLamps`: where a library lamp shines; an Ensis-like pendant gives two lamps, kinds `ensis`/`up`), Husbyggeren
  (`hv-m3-edit.js`: library, piece bar with size and *Vis altid*, picture panel, cabinet modules along a wall, the room
  panel), the room page's Møbler (`nearOf`: the near wall and its openings; the turning drum `drums`).
  `hv-m3-build.js`: walls inside a room (`deep`), holes in a wall filled (slivers ≤ 30 cm, enclosed holes, or whole sides
  in `opts.shut`), floor into openings, tiles (`opts.tiles`: sides or [side, u0, u1]), floor kinds, wall thickness up to
  70 cm (window reveals in outer walls), no cap over tall openings. `hv-m3-plan.js` `unionPts` (rooms drawn together,
  `opts.with`). `hv-m3-bake.js` `editMesh` `remove` and lifted moves (`dy`). model3d gains `opts` (per room: shut, tiles,
  with, floor, near, nearOp), lamps `skip`, things `dy`, library pieces' own fields (`validation.py`).
  The import (`buildOpts`) uses what was set up before (extra, opts, hidden things, moved lamps, skipped lamps).
- 0.38.1: 3D rooms turn by dragging (`dragTurn` in `hv-m3-view.js`; the room page keeps quarter turns as a float in
  localStorage `hv-m3-yaw:<room>`), Vend in the import preview and Husbyggeren 3D; `hv-m3-build.js` moves each side
  onto the file's wall face (`wallFaces`/`shiftPts`), gives each room its own height (`roomHeight`), and simplifies
  pieces by a triangle budget instead of a fixed cell.
- 0.38.0: 3D-hus. Import (`hv-m3-import.js`: 5 steps, error page, new-file diff, the card in Indstillinger › Hjemmet),
  the pipeline in workers (`hv-m3-work.js`: `hv-m3-glb.js` parse + texture colours, `hv-m3-plan.js` rooms/lamps/things
  and the match with Husbyggeren, `hv-m3-build.js` one room's mesh, `hv-m3-bake.js` light + the room file format
  "HV3D" v2 + `roomMesh`/`editMesh` for changes, `hv-m3-lib.js` library furniture and lamps), the room page in 3D
  (`hv-m3.js` `stage3`: WebGL 1 view `hv-m3-view.js`, Vend, Møbler; the layers are hv-iso's own through `opts.world`
  = the view's affine projection), Husbyggeren with 3D (`hv-m3-edit.js`). Backend `model3d.py` (private files under
  `.storage/hverdagsro/`, HTTP views with auth), section `model3d` (`validation.py` `_model3d`), websocket
  `model3d_commit` / `model3d_undo` / `model3d_file`. The import writes the file's things into Husbyggeren with `m3: 1`
  (left out of diagnostics) and marks the rooms `bare`. Tests: `tests/test_model3d.py`, unit tests with the made-up
  house `tests/frontend/m3-fixture.js`, smoke part `m3`. Design canvas "runde 6: 3D-hus".
- 0.37.1: the TV on Musik (`tvCard` in `hv-r5-lyd.js`, used by `render` in `hv-music.js`).
- 0.37.0: the shared record player (`hv-deck.js`: deck, volume knob, icon-pack pictures; `playerCard` / `toolPanel` in
  `hv-music.js`, used by Musik and by `hv-r5-lyd.js`), music that goes on by itself (`music.py`, websocket
  `hverdagsro/music/*`), queue pictures (`spotify.py` `covers`), Lydrummet with all the sound settings. Design canvas
  "runde 5". Smoke part `musik`.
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
- 0.59.0 (designed on boards J–L, not built): skel (plot boundary with edge lengths), a plan underlay from an image or
  PDF (pdf.js loaded lazily, page choice, calibrate by a known length, opacity) kept privately behind HA auth like the
  GLB, the garden tools grouped in the palette, gates/ports with sensors in Sikkerhed, pynt spots dragged on the
  Forfra picture instead of JSON. Also a Stop button for a 3D build.
- The owner's Elmer/Elvin rooms: press "Byg rummene igen" once more (Husbygger › 3D).
- The owner's furnishing is prepared in his model3d (extra/opts/things/lamps, written over the websocket save, never
  in the repo); it is built when he imports his kept 3D file (Indstillinger › Hjemmet › 3D-hus, on a PC). Then check
  each room with him (alcove in the kitchen, office in the garage, the guest bathroom's walls).
- The owner must upload his 3D file again once (it was deleted after the import) and use *Ret 3D-huset* to get the
  0.42 wall fixes and the bathrooms' and kitchen's downlights as lamps; then couple them in the update's list or
  Møbler › Lamper › Lyset følger. Check the guest bathroom's window and the bedroom's terrace door with him.
- 3D build, still open: the top of a thick wall between a window reaching the ceiling and a partition can look like a
  loose plank; the head of a window reveal is not drawn when the window reaches the ceiling.
- 3D: the owner's office has light strips drawn as thin lines/arcs ("Slukket", "Light Strip"); check after his import.
- The owner imports his own file (on a PC: Indstillinger › Hjemmet › 3D-hus). Then, in his kitchen, four black chairs on
  each side of the table (Husbyggeren › Køkken-alrum › Møbler og lamper i 3D › Stol). The chairs are not in his file;
  if a new file has them, they come in as "Nyt".
- 3D: the light is worked out at quality 0.4 on import (a few minutes on a PC for a whole house; a phone is slow);
  Husbyggeren's Gem at 0.35. Rooms whose drawing is far from the file's walls can get short wall pieces (the drawing's
  bumps); check with the owner which rooms look wrong.
- Try "Lignende musik" (Music Assistant's radio) at home with the owner: it is shown only when Music Assistant has its own
  player for the speaker, and has not been tried on real speakers.
- Offered, not answered: a "Ny version – tryk for at opdatere" note in the open app after an update.
- Check with the owner on his phone with his real images: light layers and cut-outs in Kamera, name plates that overlap,
  the car buttons and windows on the house front.
- Flaky: price smoke runs around 06:40 local ("no prices tonight", "Billigst is not chosen", the cheapest window
  "fits": false) and the narrow "car card" run under load; re-run them.
- Flaky: two Luft smoke runs fail in the first minutes after a full hour ("cursor did not move", `hv-r5-luft.js`).
  The Dagen-i-rummet runs (`smoke-hjem.mjs`) skip stepping back just after midnight (nothing has happened yet).

## Earlier open items
- "Hele appen" design (shared tablet with profiles/codes, night mode, kids' view): the owner will come back to it.

## Where things are
- Design canvases are artifacts owned by the owner; read their files with the artifacts tools (`list_files`,
  `read_file`). Uploaded images are assets of each canvas.
- Private household data (house drawing, dashboard mapping, his settings JSON) is never committed. It is kept in the
  canvases' `project/notes/` files (owner-only).

## The one-house plan – where it stands (2026-12-13, the owner: "Lav den store plan nu uden at holde pause")
Done: editor (0.44–0.50), Sikkerhed 3D (0.51), 2D plan from the 3D house and a drawn house in 3D (0.52). Next:
step 3 (one model, 0.53). Left: step 4 (clean-up). The old Møbler panel (`mebCard`, `mebHtml`, `mebPortal`,
`mebItems`, `entSel`, the `m3-meb`/`m3-cat`/`m3-sel`/`m3-show`/`m3-only`/`m3-move`/`m3-add` acts and `.m3-meb*` CSS in
hv-m3.js; `mebCard` is still called from hv-room5.js but draws nothing unless `V.edit` is set) – check what of `V.edit`
the 3D stage still uses (pickAt, outline) before removing. Drawing walls/openings changed after *Byg 3D fra tegningen*
only reach 3D through *Byg igen fra tegningen*. The earlier wording:
1. **2D plan from the 3D house** (Sikkerhed's plan when a 3D house exists): draw the plan from the rooms' outlines
   (`R.pts`/`R.out`) and openings (`R.ops`) mapped to plan units (inverse of `applyMap`), instead of the drawing's
   rooms; keep hv-house.js `housePlan` overlays (items, layers) on top. Idea: hv-m3-house.js `planFromModel(ctx)` →
   rooms polygons in plan units; hv-house.js `housePlan(ctx, { rooms3d })` uses them for floors/walls.
2. **A drawn house becomes 3D** (no GLB): build a room mesh from Husbyggeren's room polygon (plan units → metres by
   the house scale), walls extruded with door/window openings from house items, furniture as library pieces (map
   Husbyggeren `fk` → library `fk`), lamps from light items; bake with hv-m3-bake.js and store like imported rooms
   (`model3d.rooms[id] = { rev, yaw, bytes, bv, drawn: 1 }`). Then the room page shows 3D for drawn houses too.
3. **One model**: moving/adding an item in Husbyggeren (2D) for a 3D room moves it in 3D (write to
   `model3d.extra`/`things` like the editor's save; today only 3D → 2D via `syncDrawing`). Entities set in 2D on an
   `m3` item go to `model3d.things[room:id].ent`.
4. **Clean-up**: remove the unreachable Møbler panel (`mebCard`, `m3-meb*` in hv-m3.js), the old "Tilpas rummet",
   double storage. Update the Doc "Hverdagsro – hustegninger" (artifact 47979437-…) with what was built.

## The one-house plan (approved 2026-12-12)
One model for the house (rooms, walls and openings, things with an entity), one editor (the room's editor = Husbyggeren
zoomed in), 2D and 3D as views of the same house. Steps: 0.44 the room's editor (done) · 0.47 one model (merge the
drawing and the 3D corrections; full copy first, the old kept until the owner approves, a way back in Indstillinger) ·
0.48 a drawn house becomes 3D, the doll's house drawn from the model only where 3D can't run · 0.49 Sikkerhed: the plan
from the model and the whole house in 3D with the same markers and animations – the owner wants the same full model on
the iPhone, not a light one (try that first) · 0.50 clean-up (old Tilpas rummet, Møbler panel, perspective drawing,
double storage). The owner wants entities on every appliance, speaker and TV, built-in ones too.

## Roomba to single rooms (asked 2026-12-18, not built yet – proposal sent to the owner)
- His robot: vacuum.roomba, platform `roomba` (iRobot j7, sku j715840), features 13084 (no CLEAN_AREA, so HA's
  `vacuum.clean_area` does not work). It takes `vacuum.send_command` command `start` with params
  `{ pmap_id, regions: [{ region_id, type: "rid" }], ordered: 1, user_pmapv_id }` (roombapy merges params).
- The map id and region ids are in the integration's diagnostics (`reported_state.pmaps`, `lastCommand`,
  `cleanSchedule2[].cmdStr`); room NAMES are not stored locally (iRobot cloud only). One map; a schedule uses
  regions 2, 4, 26, 25. A start from the iRobot app with chosen rooms shows up in `lastCommand` (regions).
- Proposal: learn region ↔ Husbyggeren room from `lastCommand` (backend reads the roomba entry's runtime data), or
  set by hand with a test run; then "Støvsug rummet" on the room page and rooms to choose in routines.
