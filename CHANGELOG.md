# Changelog

All notable changes to Hverdagsro. The version is the one in `custom_components/hverdagsro/pack.json`.

## 0.93.1

### Fixed
- Messages: only machines that run a program to its end (washing machine, dryer, dishwasher, and an oven with a timer) get a live card on the lock screen. A hob, a coffee machine or a hood no longer gets one, and the coffee machine no longer says "done" after every cup.
- Messages: a machine's card now follows its progress and time left silently every five minutes, shows no progress bar when the machine doesn't report one, and goes away when the machine is switched off mid-program.

## 0.93.0

### Added
- *Beskedcentralen*: every message the house sends goes through Hverdagsro, which decides who gets it, when, how important it is, its icon and its buttons. A source only says what happened.
- The action `hverdagsro.send` (kind + facts) for automations, with 14 kinds: morning, night, openings, filter, waste, garage left open, last one left, alarm armed, alarm still on night, alarm triggered, door opened with nobody home, camera, garage opened with nobody home and your own message. `hverdagsro.clear` clears a message on every phone.
- Short messages by design: a title of about 30 characters, one sentence of about 90, lists of three and "and 2 more". A test keeps every kind within that.
- Buttons that do the work: close the garage, disarm or arm the alarm (with Face ID), run a script, turn on the lights, snooze, mark as done (Stillet ud, Skiftet, Tømt), swap a pick-up with the other parent.
- A message is cleared on every phone when the matter is over (the garage closes, the alarm is armed, the doors are shut), when a button is pressed, or with `hverdagsro.clear`.
- Icons that show the state on the phone: a bin in the waste's colour, an open garage.
- Live Activities for appliances while they run (with the time left) and for doors and windows left open (with the time since).
- *Huset til natten*: before bedtime, only when something is open or the alarm is off, to whoever is awake. The time is learned from when you put your phone on the charger.
- *God morgen*: when you take your phone off the charger, the weather and only what is different today (the first appointment, the bins, a car low on battery).
- A daily limit of three messages that are only good to know; the rest come together at 20:00.
- Escalation: a time-sensitive message nobody answers within 10 minutes goes to the other parent and then to the speakers at home.
- The waste and the filter wait for someone to come home.
- Familieindstillinger › Beskeder: the evening and morning messages, the limit, escalation, doors and windows, cars, speakers, a test message to each phone, and the message log.
- The kitchen screen shows the house's open messages with their buttons.
- A message's link opens its page in Hverdagsro.

### Changed
- iPhones get the message's own icon instead of Home Assistant's logo (no group, `notification_icon_color`) and the right interruption level. Android gets its own channels and priority.
- What is held in the quiet hours comes as one short message when they end or when the phone leaves the charger; messages that are too old or already solved are dropped.
- The camera only sends a message when the alarm is on away; otherwise it is only logged.
- The waste reminder goes to whoever is home: "Restaffald tømmes i morgen. Stil den ud."

## 0.92.0

### Added
- *Aftenens log* in the party popup: what Selskab did and what was pressed (Styr selv, Party, Næste, Stop, Præsentér), by whom and when. It stays after the party until the next one starts.
- *Prøv stemmen* (Planlægger › Selskab › AI) says a short sentence at the voice's volume, so you hear the level before the guests come.
- *Dæmp om natten* (Planlægger › Selskab › Højttalere og lys): after a time you choose (until 06:00) the music and the voice are a share lower.
- A party's own end (*Slutter*): 3 hours after the last step (as before), at a time, or when the music has been off for 20 minutes after the last step.

### Changed
- The speech is made before the music stops, so there is no silence while it is made. The next speech is made in advance while the party goes on.
- The screens show the speech while it is made (*Laver talen …*), while it is said, and why it could not be said.
- Stop on a speech only ends the speech: the music goes on where it was, it is not started from the first song again. Music that does not come back by itself is started again.
- Selskab leaves a speaker alone while it plays from the TV: no playlist, no volume, no pause and no speech there.
- Volumes you change during a party are kept by the next steps.
- After a step that paused the music, the next step starts the music again in every room.
- The first step begins at its own time when the party starts by itself before it (*Start nu* still begins it at once).
- *Styr selv* and Party are switched off when a party starts and ends (Fortryd takes them back).
- When the party has ended, the popup shows *Tak for i aften* (with Fortryd for a minute and the log) and closes by itself after a minute.

## 0.91.16

### Fixed
- Præsentér and spoken messages are heard on Sonos: the music pauses, the voice plays at its volume, and then the music comes back where it was, at its own volume. Before, they were sent as a Sonos announcement, which a long AI text was not made in time for, so nothing was heard.

## 0.91.15

### Added
- *Styr selv* in the party popup: the party stays on its step until you choose the next one (*Næste: …*), and says nothing by itself. Præsentér is pressed by hand.
- The voice's volume can be set per speaker when it speaks in more than one room (Planlægger › Selskab › AI). An announcement does not change the music's volume.

## 0.91.14

### Fixed
- Præsentér and spoken messages are said at the voice's own volume (Planlægger › Selskab › AI › *Stemmens lydstyrke*, 45 % unless set). Before, a Sonos said them at the room's music volume, so they were hard to hear with the music low.

## 0.91.13

### Fixed
- Køkkenskærmen keeps the screen on while a party runs, as it does in cooking mode (the browser's wake lock, and Fully Kiosk Browser is asked to keep the screen on and the screensaver off).

## 0.91.12

### Added
- A party scene's volume is set per speaker (room). *Som lydstyrken er nu* copies the speakers' volume as they play now. A speaker without its own volume uses the scene's one volume, or is left as it is.

## 0.91.11

### Added
- In a party's light scene (Planlægger › Selskab), each lamp can be set to Tændt, Slukket or Rør ikke. A lamp set to Rør ikke is left as it is when the scene starts.

### Changed
- The New Year countdown on Køkkenskærmen is lighter: the glow no longer turns, there are fewer sparkles and they are slower, and the big numbers of the last minute pulse more softly with less glow. It no longer stutters on a kitchen tablet.
- The DJ desk moves more slowly: the platters, the level bars and the pads run at half speed.

### Fixed
- Starting a party resets party mode to follow the party's scenes. Before, party mode stayed on if the Party button on Musik had been left on, and disco lights started with the party.

## 0.91.10

### Changed
- New Year's fireworks over the house (Hjem and Køkkenskærmen) show all day on New Year's Eve, not only after dark. By day the sparks have deeper colours and a faint edge, so they stand out against a light sky. On other days of the occasion they still start when it gets dark.

## 0.91.9

### Added
- The + sheet's field speaks: write "sig aftensmaden er klar" (or "meddel …"), and Hverdagsro says it on the speakers you choose. A room before or after the message picks that room's speakers ("på gæstebadeværelset sig far kommer snart", "sig maden er klar i køkkenet"), "på alle" picks every speaker, and the speakers can be chosen as chips under the message. It uses the parties' text-to-speech and voice, else Home Assistant's first text-to-speech.

## 0.91.8

### Changed
- Køkkenskærmen: the sky behind the house stands still by default. It is one picture in Cinema quality, as on the phone, and a new one each minute, so the sky follows the time of day and the weather without moving. The occasion's fireworks stay. Mine indstillinger › Himlen på Hjem has *Bevæger sig på Køkkenskærmen* for a screen that can carry the moving sky.
- Selskab's cards say the party's own name (Nytårsaften), as the plan does, not the plan's title. An own party (Selskab) keeps the plan's title.
- Køkkenskærmen: before the party starts, the big Selskab card shows its first step with the food it serves, and the time left counts to the party's start.
- Køkkenskærmen at New Year, as in the approved design: a "Til 2027" countdown at the top centre all evening (hours, minutes, seconds and the evening's bar; bigger in the last 10 minutes), the last 60 seconds as a big number over the screen, and "Godt nytår 2027" for three minutes at midnight. In preview the countdown follows the previewed step's time, so Nedtælling shows the last minute.
- The Selskab popup has the menu as small pictures at the top next to the guest wifi; a tap shows the whole menu.

### Fixed
- Dish pictures on the kitchen's big card stay centred inside the card.
- The kitchen's own moving rain and snow show over the still sky.

## 0.91.7

### Fixed
- Selskab's cards (Hjem, Køkkenskærmen and the popup) said the party starts at the first step's time, while the plan and Home Assistant start it at the party's own start time. They now say the start time.

## 0.91.6

### Changed
- Køkkenskærmen: no party effects over the house any more (the disco ball, lasers, coloured spots and the party's own fireworks). They were too heavy for a kitchen tablet, and the occasion already has its fireworks.

## 0.91.5

### Fixed
- Selskab: an action that fails because the connection to Home Assistant is gone (for example while it restarts) now says so in words; it showed "Det lykkedes ikke: 3".

## 0.91.4

### Changed
- Selskab: a chosen step without food (for example "Klar til nytår") no longer shows the whole menu. Before the meal it shows what is still to be served ("Senere i aften"); after the last food nothing. A menu that no step serves is shown whole as before. On the phone's Selskab card and in the popup.

## 0.91.3

### Changed
- Hjem: a dinner named as the day's occasion (for example "Nytårsaften" on New Year's Eve) is no longer a chip of its own next to the occasion's chip. The occasion's chip takes the dinner's name ("Nytårsaften i morgen").

## 0.91.2

### Added
- Planlægger › Selskab: Forhåndsvis first asks what the preview may control: the light, the music and the AI, each on or off. Light can also be switched off in the preview bar; the lamps then go back as they were.

### Changed
- Musik: Party switched on starts with the party light off; the lamps follow the music only when a party light is chosen.

### Fixed
- Musik: choosing a party light on the desk without a running party failed with "no party". It now uses the shared party lamps from Planlægger › Selskab.

## 0.91.1

### Fixed
- Musik: Party could not be switched on without a running party ("no party"). Party mode can now be switched on and off any time; the rest of a party's controls still need a party.
- Musik: the Party button on the record player was hard to see and sat under the tonearm. It is now a solid button with an icon in the card's top-left corner.

## 0.91.0

### Changed
- Selskab as the approved prototype 5:
  - Køkkenskærmen's small and big Selskab cards and the line under the clock: the step now, the dishes being served in large pictures, Præsentér and what comes next.
  - The full-screen Selskab popup: the evening, the chosen step with its dishes, the playlist with Spotify search, and the scene bar.
  - The DJ desk is animated: the playing deck spins, the next track waits on the other deck, and at a new track both spin while the crossfader moves, then the sides swap.
  - The phone's Selskab card shows the dishes as picture cards with one Præsentér.
  - Party mode can be switched on Musik (the Party button on the player card).
- Køkkenskærmen's living sky can draw Cinema on screens without float colour buffers (a lighter Cinema with an 8-bit history).

### Fixed
- Køkkenskærmen: Hjem's sky, hidden under the kitchen screen, took the living sky every 30 seconds and killed the kitchen's sky canvas. The kitchen then showed a flat grey sky and the browser's sad-face icon in the top corner.
- The Selskab popup stood still, so the desk never moved.

## 0.90.3

### Fixed
- Køkkenskærmen: a picture in a room drawing (SVG) that cannot be fetched is hidden too. The screen tells Home Assistant's log once what lies in its top corner (element classes only, at info level), to find an icon seen there on a tablet.

## 0.90.2

### Fixed
- Køkkenskærmen: a picture that cannot be fetched no longer shows the browser's broken-picture icon (seen in the top corner of a kitchen tablet). The screen hides it and tells Home Assistant's log once which picture it was (its path without query, its place), so the cause can be found.

## 0.90.1

### Fixed
- Køkkenskærmen: on a screen where the living sky cannot draw, the house picture keeps its own sky (it was cut away and a pale grey gradient stood in its place). The screen tells Home Assistant's log once how its sky draws (quality and graphics, no names), so a tablet's sky can be looked into.

## 0.90.0

### Added
- Køkkenskærmen › Apparater, the big card: buttons with the essentials for more machines, as the dishwasher and the coffee machine have them.
  - Robot vacuum: Hele huset, the screen's room (from the robot's own favourites, the kitchen as a start) and Når I går (the whole house once the last one has left). Running: Pause and Kør hjem. With a full bin it says so.
  - Washer: Start nu (cotton 40°), Start billigst and Hurtig. Dryer: Start nu (cupboard dry), Start billigst and Strygetørt. Running: Pause and Stop; a planned start can be cancelled.
  - Oven: hot air 180° or 220° and pizza; running: Sluk, +10° and a 10-minute timer. Without remote start it says so.
  - Hob (it cannot be switched on from here): a 5 or 10-minute timer, turn the timer off, and Sluk.
  - EV charger: Lad nu, Lad billigst and Lad til 80 % for the car on it; charging: Pause, Stop and Billigst i stedet.
- A planned start can carry the programme's own options (the washer's temperature, the dryer's target, the oven's temperature).

## 0.89.2

### Added
- Køkkenskærmen › Apparater, the big card: the coffee machine has buttons. Off: Tænd. On: Latte, Kaffe and Sluk (Home Connect; the machine needs Remote start on and a cup under it).

## 0.89.1

### Added
- Køkkenskærmen: the living sky from Hjem behind the house (the weather, clouds, the sun and the moon), on a trial. It turns its quality down by itself if the screen cannot keep up. It can be turned off for the screen in Mine indstillinger › Himlen på Hjem › "Også på Køkkenskærmen".

### Fixed
- The New Year fireworks over the house: the sparks burst out of step with the rocket and jumped up when the fall began again.

## 0.89.0

### Added
- Selskab: Forhåndsvis. Run the party now, step by step by hand, on the real lamps, speakers and screens: back and forth with the arrows or by tapping a step, with or without music and the AI's speech, and "Ret punktet" / "Ret scenen" right there. It does not count as the party's start, and when it ends the lamps go back to how they were and the music pauses. It ends by itself after 30 minutes without a step.
- Planlægger › Selskab › AI: "Siges i" is now the house's speakers (the ones chosen in Hverdagsro); pick one or more. With none picked, the AI speaks where the music plays.

### Fixed
- Selskab: when the schedule moves to a step with the same playlist (the same scene, another scene with the same playlist, or the step after a pause), the music goes on where it is instead of starting the playlist from the beginning.

## 0.88.3

### Added
- Selskab's scene builder: a colour wheel in each room, as in Rum › Lys. Drag a lamp round the wheel to give it any colour (outer ring) or any white (inner ring); the scene keeps that exact colour. "Som lyset er nu" keeps the lamps' exact colours too.

### Changed
- Selskab's scene builder, Hverdagsro's suggestion: Fest puts the colour lamps at 100 % in different colours, lamp by lamp (pink, purple, blue, red, gold, green), in the living room, kitchen, dining room, terrace and garden; Jul turns the lamps outside red and green by turns. A room with several colours shows them. Press "Hverdagsros bud" to get the new suggestion in a scene you have saved.

## 0.88.2

### Fixed
- Selskab's scene builder: a room shows the colour most of its lamps get (a kitchen of colour lamps with one white dimmer showed "Varm", though its colour lamps were set to the scene's colour).

## 0.88.1

### Added
- Selskab: Appetizer, Mellemret and Kaffe og kage among what is served, and + to add the party's own (on a step and on a dish).
- Selskab's scene builder: a slider for the whole room's brightness at once.

### Fixed
- Selskab's scene builder: the rooms' names in the drawing of the house no longer stand on top of each other.

## 0.88.0

### Added
- Planlægger › Selskab: the scenes are built of your own rooms and lamps, inside and outside, instead of picked from a long list of Home Assistant scenes. Hverdagsro suggests each of the five scenes (Middag, Hygge, Fest, Nytår, Jul) from the rooms' names; start from the suggestion, the light as it is now, or all off. Tap a room for its lamps: on or off, brightness, and colour (three whites and six colours; white lamps only get whites). "Prøv på lamperne" shows the scene in the house right away; "Gem scenen" keeps it for every party. Rooms you don't touch are left as they are. Outside is an area or floor named have, terrasse, indkørsel, ude and the like.
- Kitchen screen, Apparater: the big dishwasher card has three buttons: Start nu (Eco), Start billigst (Eco at the cheapest time) and Quick (Hurtig 45° now).

### Changed
- Kitchen screen, Apparater: when no appliance is busy, the small and the big card show the dishwasher.

### Fixed
- Planlægger › Selskab: the party light's rooms are shown by their names.

## 0.87.1

### Fixed
- Planlægger › Selskab, Gæste-wifi: only pictures with wifi or qr as a word of the name are offered (not a dashboard card's files whose names happen to contain the letters).

## 0.87.0

### Changed
- Planlægger, Selskab: the block is short and clear: the start and "Starter af sig selv", one line per step in the timetable (time, title, what is served, small signs for ✦, pause and Good night, and the scene), and the menu as cards. Tap a step or a dish to change it in a sheet (on a PC it opens beside the plan).
- The scenes (light scene, playlist, volume), the speakers, the party light's lamps, the AI (tone, length, voice, where it speaks, "Hør den") and the guests' wifi are now set once in Planlægger's new Selskab tab and used by every party. Parties made before keep their own for what has not been set there.

### Added
- Gæste-wifi can use a picture already in Home Assistant's www folder: Hverdagsro offers pictures named with wifi or qr.
- "Kun lamper med farver": white lamps can be left out of the party light (and turned off in Beat), or follow it.

## 0.86.2

### Fixed
- Planlægger, Selskab: the fields (times, titles, scenes, lines and the menu) can be read in dark mode.

## 0.86.1

### Fixed
- Appliances: when a Home Connect machine refuses to start because its door is not closed, Hverdagsro says "Lågen er ikke lukket ordentligt. Luk den, og prøv igen." instead of the machine's raw error, and stops trying the other ways to start it.

## 0.86.0

### Added
- Selskab: a new block in Planlægger that sets up a party in one place: a timetable (each step with a time, a line, a scene, the courses served, a pause for the music, the Good night check, and ✦ when the AI should say something), five scenes (a Home Assistant scene, a Spotify playlist and a volume each), the menu (your own pictures or drawn plates, or let the AI read the menu from a link, a picture or a PDF), the AI's settings (tone, length, voice, where it speaks, "Hør den"), the party's speakers and lamps, and the guests' wifi as a picture of its QR code.
- Templates for Nytårsaften and Juleaften; Julefrokost and Fødselsdag now have a Selskab block. A party started from a template is a plan, so the planner and the screens show the same.
- Home Assistant carries out the evening: on the day the party starts by itself, each step puts on its scene (light and music), pauses the music where the step says so, and the AI speaks the ✦ steps with your AI Task and a Danish text-to-speech voice as an announcement on the speakers (the music is turned down meanwhile). Good night ends the party and pauses the music; it can be undone for a short while.
- Party mode (on by itself in the Fest and Nytår scenes, or by hand): a DJ desk with two decks instead of the record player on Musik and on the kitchen's music cards, and the party light, which makes the party's lamps change colour in five modes from a slow warm glow to the beat; the lamps are put back as they were afterwards.
- Hjem: on the day of a party the Selskab card shows the step now, the scenes, the timeline (tap a step to see it with its dishes, start it now or go back), Præsentér, the AI's words while it speaks (Ny tekst, Stop), and the Good night check with "Ikke endnu".
- Kitchen screen: a Selskab card (the step now with its dish; the big card with the step and its dishes, or the next step, the countdown and the scenes), a line under the date, the popup with the timeline, the DJ desk, Spotify search and the scenes, and at New Year a countdown to midnight that grows in the last minutes. In party mode a disco ball, light spots and lasers behind the cards; at New Year stars and fireworks.

## 0.85.1

### Added
- Kitchen screen, Musik popup: Udforsk has a search field again: search all of Spotify (songs, artists, albums, playlists, podcasts) and tap a hit to play it in the chosen speaker.

## 0.85.0

### Changed
- Kitchen screen, Apparater popup: everything that was behind "Mere" (the buttons, the programmes, the appliance's settings, the cheapest start and its numbers) is shown right on the left side for the appliance picked on the right. The "Mere" button and its extra popup are gone.
- Kitchen screen, Apparater big card: the small appliances at the bottom come in order of priority (the active ones first). Tap one to show it big; the popup then opens on that appliance.

### Fixed
- Kitchen screen: the coffee machine on the small card keeps its machine body (its background), in a framed panel like the record player.

## 0.84.1

### Fixed
- Kitchen screen: the occasion's figures (Santa, the witch, the bats) fly in the sky over the roof and behind the house, as on Hjem, instead of in front of the house. On an occasion the picture's own sky is cut away, as on Hjem.
- Kitchen screen: Santa's lead reindeer no longer peeks in at the edge while he waits, and the sleigh leaves the screen whole.

## 0.84.0

### Added
- Kitchen screen: the occasions as on Hjem. Their figures fly over the house (Santa and his reindeer, the witch and the bats, fireworks, balloons), and the occasion stands under the date ("Jul i morgen", "Glædelig jul").

## 0.83.0

### Added
- Kitchen screen: a small, faint pin on the big card and on every popup. Pinned, the card stays big and the popup stays open when nobody has touched the screen for two minutes; it still closes with a tap.

## 0.82.1

### Fixed
- Kitchen screen (Let): the record turns in Musik's popup as on the big card, and the song's time and bar move every second (they jumped when Home Assistant happened to send something). The queue shows as soon as it has loaded.
- Kitchen screen (Let): Apparater showed appliances from rooms that only looked like a utility room by name (a heat pump in "Værksted"). A room now counts as kitchen, utility room or living room only by the type the house gives it; a type guessed from an area's name counts only in a house without rooms of its own.
- Kitchen screen (Let): a pantry (a room named viktualierum, spisekammer or pantry) counts as part of the kitchen in Apparater.

## 0.82.0

### Changed
- Kitchen screen (Let): the small cards are a little taller, so nothing on them lies on top of anything else; the small Apparater card lists at most two appliances.
- Kitchen screen (Let): the weather at the top shows the next 24 hours in small, like its popup: the icons, the temperature as a line, rain as bars, the dark hours and the wind.
- Kitchen screen (Let): Apparater (the small card, the big card and the popup) shows only the screen's own room, the kitchen, the utility room and the living room. In the popup you pick an appliance on the right and it shows on the left; the chips at the top are gone.
- Kitchen screen: Musik's popup has the speaker to control in a row at the top, the record player below. In Højttalere a tap on a speaker controls it, and "Med i gruppen" is now "Grupper" with a lock.
- Kitchen screen (Let): the big Rum card has smaller buttons, slider and lamp buttons; its popup fits each room without scrolling (more lamps give more and smaller tiles), and lamps and moods are named without the room's name in front.

### Fixed
- Kitchen screen: Musik's tabs (Afspiller, Højttalere, Udforsk) all sit inside their pill again; a rule for the title capped the pill's width.
- Kitchen screen: a car's photo in its popup fits and is centred in its box (a tall photo was cut off).

## 0.81.0

### Changed
- Kitchen screen (Let): the big Strøm card shows the same as the top of the Elpriser popup: the price now and its level, the next 30 hours with the forecast and the night, the cheapest hour tonight and the dearest tomorrow.
- Kitchen screen (Let): the small Apparater card shows the appliances that run, wait or want a hand, in the kitchen screen's order (its own room, then kitchen, utility room and living room). The popup shows the active appliance on the left with its controls, and every appliance room by room as small tiles on the right, as on the phone.
- Kitchen screen (Let): Indkøb has its own popup in Middagsro's way: search the shop and tap + to add (or add the words as text), often bought, the list by aisle where you tick things off, and the week's budget.
- Kitchen screen (Let): the big Sikkerhed card shows the house's state, the alarm and a camera button. Its popup shows doors, windows, locks and smoke as icon tiles instead of lists, and a button per camera that shows one camera at a time.
- Kitchen screen (Let): the big Rum card controls the screen's own room and the hall: a switch, a slider for the whole room and each lamp.
- Kitchen screen (Let): the big Biler card no longer has Smart / Lad nu; tap a car to open its popup, which on the kitchen screen has no 3D car (the tablet is slow).
- Kitchen screen (Let): Musik's popup lists every speaker as on the phone, so you can pick the one to control; the tabs fit their pill.
- Kitchen screen (Let): the small Biler card speaks of all the cars when there are more than one, and the big "I aften" card shows each day's dish.

### Fixed
- Elpriser: the "Prognose" and "NAT" labels no longer lie on top of each other.

## 0.80.0

### Changed
- Kitchen screen (Let): Musik's popup has three tabs as on the phone (Afspiller, Højttalere, Udforsk) instead of one long page, and Biler's popup is the EV Planner view with tonight and the cars' week. Nothing in Let's popups moves.
- Kitchen screen (Let): the big Biler card shows which car charges and when, each car's battery against its goal, the next day's prices with the cheapest hours, and Smart / Lad nu.
- Kitchen screen (Let): the big "I aften" card shows the dish on its plate, its time and people, tomorrow's dish, the rest of the week and buttons for the recipe and the shopping list. Its popup also shows the shopping list and the week's budget (when Middagsro has one), even without a recipe.
- Kitchen screen (Let): Sikkerhed's popup shows the house's state with the alarm (Hjemme, Ude, Frakobl), the last day's events and doors, windows, locks and smoke in four boxes. Rum's popup has a chip per room, the room's lamps with a switch each, a slider for the whole room, its moods and "Sluk alt" for the whole house.
- The big popups work on a phone too: one column that scrolls.

## 0.79.0

### Changed
- Kitchen screen (Let): richer small cards. They are a little bigger (144 × 176) and each has a drawing in the middle and the value under it: the price bars, the appliance's own picture, Musik's record player, each car with its name and battery, the dish on its plate, a shield or the open door, a tile per room, the weather and the coming rain, and the bins. Nothing on them moves except the bolt on a car that charges.
- Kitchen screen (Let) on a screen lying down: the whole house in the full width near the top, and the cards stand under it on a dark horizon with a thin line of light.

## 0.78.1

### Fixed
- Kitchen screen: the whole house is shown. The picture fits the screen and stands on the bottom edge, with the screen's sky above it, instead of being zoomed in to fill the screen.

## 0.78.0

### Changed
- Kitchen screen Let (the light look for a slow tablet) is lighter and simpler:
  - Fewer cards: Næste, Kalender and Køkkenur are gone (Fuld keeps them), and the + menu is not shown.
  - The small cards fit the screen without scrolling.
  - Biler, Sikkerhed and Rum open simple popups made of rows: each car with its battery, tonight's plan and Smart / Lad nu; the alarm and every door, window, lock and smoke alarm, with what is wrong first (a lock can be locked, not unlocked); each room with one switch for its light. The big Rum card has the same switches instead of the drawn rooms.
  - The weather card is called Vejr.
- Kitchen screen: Musik plays in the screen's own room, never on a TV. The room comes from Fully Kiosk Browser (its device's area in Home Assistant), from Browser Mod, or from the app address `?rum=<area id>`.

### Fixed
- Kitchen screen: the house fills the screen again when the tablet turns (it stayed zoomed in until the next update).

## 0.77.0

### Added
- Kitchen screen Fuld: the design's popups.
  - **Musik**: Afspiller with the record player, the controls, the rooms it plays in and what comes next; Højttalere with every speaker's volume, play together and "Saml hele huset"; Udforsk with sources and covers.
  - **Biler**: I aften (the night's price, the plan and each car) and **Bilernes uge** (the week's prices, each car's target and the days it charges).
  - **Madplan**: the dish on its plate, the steps and ingredients, the next days, cooking with the screen kept on, and the meal plan.
  - Pages opened from the kitchen (Sikkerhed, Kalender and the others) show as dark popups in the design's layout; a room opens its own popup with the room's layers.
  - The quick menu "Hvad skal ske?" is centred and fills the screen.
- Kitchen screen: links inside a popup that go to another page open it as a popup too, instead of leaving the kitchen screen.

## 0.76.0

### Added
- Kitchen screen: a second look, **Fuld**, that matches the approved design 1:1. It is meant for a screen with power to spare (a PC or a newer tablet); the light look stays the default for a slow tablet. Choose it with the app address `?skaerm=koekken&udgave=fuld` (`?udgave=let` goes back).
  - Glass on the cards and the weather.
  - The real art on the small cards: the appliance's own picture, the record player, the cars by the charger from EV Planner, the dish on its plate as Middagsro draws it, and the room you are in.
  - The design's big cards: prices with the cheapest four hours marked and what is planned in them; the running appliance with its programme, time left and the other machines; Musik with Afspiller, Højttalere (volume and play together) and Udforsk; the cars with their plan and Smart / Lad nu; the dish with the next days of the meal plan; the routines of the day with the next one ready to run; Sikkerhed with the house plan, the camera and the latest event; the calendar with who it belongs to; the rain; the timer's ring with +1 min, pause and a new timer; the bins in their own colours.

## 0.75.1

### Fixed
- Kitchen screen: **Åbn** on Musik, Sikkerhed, Kalender and Madplan now opens the page as a popup over the kitchen screen. On a shared tablet without a member of its own it used to land on "Hvem er du?".
- Kitchen screen: the **+** menu is there on a shared tablet too.
- Kitchen screen: no blue highlight or text selection when a card or button is tapped (Android, Fully Kiosk).
- Kitchen screen: swiping follows the finger, and cards grow and shrink faster; no empty card while it changes.
- Kitchen screen: routines are shown by their name without "Rutine - ".

## 0.75.0

- New: the kitchen screen (Køkkenskærm), for a tablet in the kitchen. The house fills the whole screen with the clock
  and the weather over it, and one row of small cards along the bottom: Strøm, the appliance that runs, Musik, Biler,
  I aften, Næste routine, Sikkerhed, Rum, Kalender, Regn, Køkkenur and Affald (each only when you have it). Tap a card
  to make it big; swipe to the next; tap the house to make it small again. "Åbn" opens the card's popup or page.
  The + button is the quick menu, as on the phone.
- Open it from the profile menu (Køkkenskærm), or give a kiosk tablet the app's address with `?skaerm=koekken`
  (`/hverdagsro_app/app.html?skaerm=koekken`). Then it starts by itself, comes back after two minutes without a touch,
  and Home Assistant's own pages are never opened from it. `?skaerm=` alone stops it again on that tablet.
- I aften: "Lav opskriften" shows Middagsro's recipe one step at a time in big letters, with the ingredients to tick
  off and a timer for each step, and keeps the screen on while you cook.
- Køkkenur: timers of 3–30 minutes on the screen; it rings and wakes the screen when one is done.
- New weather popup: the weather now and what it feels like, when it rains and stops, what to wear, frost tonight,
  the sun's day, the next 24 hours (temperature, rain, dark hours, wind) and the week. It also opens when you tap the
  weather on a wide screen.
- Made for slow tablets: the page under the kitchen screen is not drawn, nothing is blurred, and only transforms and
  fades are animated.

## 0.74.3

- Going from a page's small top to Hjem, the decorations (stars in the windows) now move with the house instead of
  standing still while it slides in.
- The house on Hjem is a little lighter in the evening and in bad weather.
- A charging cable drawn as straight pieces now hangs as one soft curve (no small kinks).
- The pages' top has the same living sky as Hjem: clouds, rain and stars no longer disappear under the page title.
- The record player's volume knob: while you turn it, the level stands big above it (the finger covers the knob).
- Musik picks the speaker you most likely want when you open it: one that already plays (where there is movement),
  one in a room with movement, or the one you usually use at this time of day. A small mark says why; a speaker
  you pick yourself stays.

## 0.74.2

- Dishwasher, washer and dryer (Home Connect): "Start nu" now starts at once. Before, a machine that remembered an
  earlier delayed start kept that delay, so the app said it was starting while the machine waited for hours.
- While a delayed start waits, the board has "Start nu" next to "Fortryd planen"; the delay is stopped first. The
  board and Kør billigst show the start time the machine itself has, not the time it was planned.
- The programme you pick is the one shown and started: an old programme left over from an earlier run no longer
  wins, so picking another programme works again.
- A stored plan ends when the machine neither runs nor waits (stopped, finished, or the start never took), so it no
  longer blocks the start buttons. If the machine still waits after "Start nu", the app says so.

## 0.74.1

- Robot vacuum: Sikkerhed showed two robots when Husbyggeren's robot still named an older entity; it now follows
  the robot's appliance, so there is one robot, driving where it is.
- The room's picture: after another layer and back, the robot could be drawn on something else (a flat shape by the
  wall) and its trail was gone. The robot's drawing now keeps to itself.
- The robot's board: the map no longer jumps when the numbers change (the board is patched, not drawn again), and
  the map shows the drawing only (no 3D house).

## 0.74.0

- Robot vacuum (Roomba+): when the robot tells where it is (Roomba+'s device tracker with x/y), it is drawn where it
  really is, turned the way it drives, with the trail of this trip behind it (the trip so far is read from Home
  Assistant's history when you open it mid-trip). It moves without the map being drawn again, so nothing jumps.
  - The robot's board, Rum's map and Sikkerhed (Apparater) show one robot: the small one from Husbyggeren where it is
    placed, otherwise the plan's own. No more made-up lanes.
  - The room's picture (also in 3D) shows the robot driving on the floor while it is in that room.
- The robot at the top of its board has its side brush under the robot, not on top of it.

## 0.73.5

- Planlægger on iPhone: Backspace in an empty line now works also when you come back to the note. iPhone's
  keyboard sends nothing for Backspace in an empty line, so an empty line being written holds one invisible
  character with the caret after it; it is never saved and goes away when you write or leave the line.

## 0.73.4

- Planlægger: Backspace on an empty line always removes it, also when you come back to the note later. An empty
  text line that had been stepped in only stepped out (which shows nothing), and on iPhone a tap on an empty line
  can leave no caret the page can read, so nothing happened.

## 0.73.3

- Planlægger on iPhone: the caret was lost after Enter, after Fed/Kursiv/… and after a link, because Safari ignores
  a selection set with addRange inside the panel. It is now set with setBaseAndExtent, so the caret (or the chosen
  words) stays where it was. A link now lands on the words chosen when the address field opened.

## 0.73.2

- Planlægger on iPhone (also the home screen app):
  - Enter and Backspace keep the line you write in: the words before the caret go up as their own line, and
    Backspace takes the line above into yours, so the caret and the keyboard stay. Enter is handled at the key press.
  - A tap on the bar no longer drops the caret or the chosen words, and the bar stays where it was scrolled to.
  - Link: the address field gets the keyboard in the same tap.
- Lists: the bar has all three lists (bulleted, checklist, numbered) with the one you are in shown as on; a tap on it
  makes the line text again. Enter on an empty line stepped in steps it out.

## 0.73.1

- Planlægger on iPhone: Enter gives the new line the caret at once (it lost it, so you had to tap the line), and
  Backspace at the start of a line works again (iPhone sends nothing when there is nothing before the caret).
- Bold, italic and the others use the words you chose even if a tap on the bar took the selection away, and the
  selection is read the way Safari gives it.
- Indent and outdent keep the caret in the line; Backspace at the start of a line stepped in steps it back out.
- The bar starts with Fortryd and Gendan and scrolls sideways for more (underline, strikethrough, numbered list,
  outdent, table …).
- A new checklist or bulleted list has no heading (one it was given before stays).

## 0.73.0

- Planlægger: the bar over the keyboard follows the line you are in (design round 10).
  - In text: Aa, bold, italic, bulleted list, checklist, indent and Insert.
  - With words chosen: bold, italic, underline, strikethrough, link and highlight (what is already on shows as on).
  - Aa puts the line's style (heading, subheading, body text) over the bar, so the keyboard stays.
  - In a list or checklist: outdent and indent (three steps), switch between bulleted list and checklist, move the
    line up or down.
  - In a table: new row, new column, delete row.
  - In Indkøb, Tidsplan, Hvem tager hvad and Budget the bar is as before.
- Formatting is saved beside the words (the words stay plain text for everything else), comes along when a line is
  split with Enter or joined with Backspace, and is dropped if someone changes the words in an older app.

## 0.72.1

- Planlægger: lines of body text written with Enter follow each other as lines in a text, without a gap and without
  »Skriv noget …« on the new line, so Enter no longer looks like it closes the text and opens a new field.

## 0.72.0

- Kørsel: the map under the route works again. The map service started to ask for a key, so the map showed an error.
  The map is now OpenStreetMap's, fetched through Home Assistant (no key) and kept in Home Assistant's cache for a
  month, so the phone never asks a map service itself.
- Indkøb in a plan: every line is sent to the shop's list. A line without a chosen product goes on as text (to the
  family's own shopping list when the shop only takes products).
- Indkøb: the number is a button (»2 stk«) that opens a big stepper, which stays until you tap somewhere else.
- Indkøb: the product is chosen from the picture to the left, so a tap on the line no longer opens the chooser by
  mistake. The chooser has Luk and Fjern vare, and closes with a tap outside it or Esc. Its line no longer went away
  while the chooser was open.

## 0.71.2

- Kørsel: the charger search asks the main Overpass server once more after a short wait when it is full, asks one
  more server, and logs what a server answered when it was not data (debug).

## 0.71.1

- Kørsel: the charger search asks Overpass the simplest question (charging stations in small boxes; the fast ones are
  picked out in Home Assistant), tries each server by POST and by GET, and asks more servers.

## 0.71.0

- Kørsel: the chargers along the route are found again. The charger search asked one large question that the public
  Overpass server gave up on, so long routes came without chargers. It now asks in small boxes along the route and
  tries other Overpass servers when one is busy. When none answer, the drive says so (with Try again) instead of
  warning that no charger is in reach.
- Kørsel: another start than home, stops on the way (up to eight, each found while typing; the way back is found
  straight back to the start), there and back as a choice (one way leaves out the way home and halves the power in
  the budget), and the battery at the start set by hand (empty: the car's own, as before).

## 0.70.0

- Sikkerhed, the house in 3D: two fingers zoom (pinch), move and turn (twist) the house, all at once.
- A sensor on the house (3D) or in the list of doors, windows and sensors opens Hverdagsro's own sheet instead of
  Home Assistant's: name, room and state in the plan's colours, the battery when the sensor reports it, Lock / Unlock
  or Open / Close (asking first), and what it did in the last day.
- iPhone: swipes, handles, the car card slides and the volume knob can now stop the page from scrolling along
  (WebKit only lets an element, not a shadow root, stop a finger's scrolling).

## 0.69.8

- Touch troubleshooting: a setting (`debug_touch`, off by default) makes the panel describe each gesture on a list
  line, a handle, a car card or the volume knob in Home Assistant's log (which events came, how far the finger went,
  whether the page took them). Element classes and numbers only.

## 0.69.7

- The home-screen app notices a new Hverdagsro: when Home Assistant is back after a restart, or the app comes to the
  front again, it asks which version is installed and loads the page again if it is another one. Until now it ran
  the old code until it was closed for good.

## 0.69.6

- iPhone: holding a finger no longer selects words or opens the copy menu anywhere in the app (only fields you write
  in can be selected). That selection took over holds, swipes, handles and slides.
- Swipes and holds on plan lines, moving lines by their handle, and sliding the lock and garage on the car cards now
  follow the finger by its touch events, as the record player's knob does. In the Home Assistant app the page took
  the finger's pointer events before they moved anything.
- Holding a line you can write in no longer selects a word under the finger before the sheet opens.

## 0.69.5

- One tap on "Write something …" opens the keyboard on iPhone (it took two taps), and the field has the same type as
  the line it becomes.
- Lines in a plan's lists can be swiped: left for Delete (all the way deletes at once), right for Done / Not done, or
  I'll take it in Who brings what. A swipe may start on a name or a chip. Swiping left was broken (the opened line
  shrank); fixed.
- Hold a line for a sheet: Edit, Duplicate, Move up, Move down, Move to another day, Delete.
- The car cards on Home: slide the lock to the right to lock or unlock, and the garage to the left to open or close.
  The slide is the confirmation; let go early and nothing happens. A tap works as before.

## 0.69.4

- Lists and Picture or link in the bar over the keyboard open as sheets (like Aa and Insert); the small menus did not
  open on iPhone.
- While writing on a phone, the bottom tabs and the + button step aside; they rose with the keyboard over the bar.
- A list has its heading while you edit it (its name, or the list type until it has one), with the ⋯ menu to move or
  delete it.
- Empty lines in a list go away when you leave them, and an empty list goes away with them.

## 0.69.3

- Undo and Redo in plans (buttons at the top, and ⌘Z / ⇧⌘Z or Ctrl+Z / Ctrl+Y). Only your own changes are undone;
  what others change meanwhile stays. Typing in one line is one step.
- The bar over the keyboard shows more reliably on iPhone (it is checked again when the caret moves and when the
  keyboard moves).
- A block's ⋯ menu no longer disappears under the finger. Tables, pictures and links always show their ⋯ menu,
  where they can be moved or deleted.

## 0.69.2

- Plans look like a note, as designed: text, headings and lines without boxes; only Driving and Budget are cards.
  Handles, block menus and "who and when" show on the line you work on.
- Only the date under the title; the Opgaver tab shows how far the tasks are. Days are headings in the note; tap the
  chosen day's chip to rename it or change its date.
- The bar over the keyboard (Aa, Lists, Table, Picture or link, Insert) now sits right over the iPhone keyboard.
- The insert sheet's tiles show properly again.
- An empty line that is left goes away, so "Write something …" is shown only once.
- Shopping lines show "2 pcs" under the price; the stepper is on the line you work on. Count always has its heading.

## 0.69.1

- Shopping in plans shows which shop the products are from (from Middagsro), on the product cards, in the line and on
  the send button. When the shop chosen in Middagsro is not working, it says so (e.g. "Shop A is not answering – the
  products are from Shop B").
- A product is sent to the shop it was found in, not to whichever shop answers at that moment.
- Needs Middagsro 3.1.5 or newer for the shop names; with older versions nothing changes.

## 0.69.0

- Plans are written like a note: type straight into the plan – a title, headings, text, checklists, bullet and numbered
  lists, Count (was Numbers), tables, pictures and links. Enter makes the next line, Backspace on an empty line goes
  back; type "/" for a list of what can be inserted, or use the bar over the keyboard (Aa, Lists, Table, Picture or
  link, Insert). Pasting a note with several lines makes blocks of it.
- Edit together, live: several people can write in the same plan at once and see each other's changes within a
  second. Faces at the top show who else has the plan open.
- Own plans: a plan can be your own and shared with chosen people in the family (or the whole family's). Those it is
  shared with get a message, and a short message when something changes (gathered, not for every letter).
- Share out of Hverdagsro: as a note (the phone's share sheet), copy as text, or print/save as PDF.
- Budget: name, price, an optional link, per person, per day or in all, optional items and A/B choices. The total just
  sums; a limit is optional. Power for the car comes in by itself from Driving.
- Schedule: tap a time to change it (±15 min), "the day before" (e.g. "day before 12:00 cook duck"), drag to reorder,
  and later times can move along.
- Shopping: products follow what you type, can be picked right in the list, and a line without a product can choose
  one in place. The + field shows products too.
- Tasks by day: the plan's own tasks and each day's (e.g. Christmas Eve, New Year), each with its own field.
- Driving: a real map (OpenStreetMap by CARTO), places suggested while typing "Where to", the trip as a timeline out
  and home, "We charge there", and put it in the calendar.
- Pictures in plans are kept privately (not in www) and only served to signed-in users.
- Settings › Messages: "Shared plans".

## 0.68.0

- Planlæggeren (Plans): a plan is a document like a note – a title, days (each can be an event in the calendar) and
  blocks: headings and text, and smart blocks:
  - Tasks, with or without a person and a deadline – they show in Tasks too.
  - Shopping, linked to real products with price and picture (Middagsro's product search), remembered for the word,
    and sent to the REMA list (or the family's shopping list).
  - Who brings what ("Nobody yet" when nobody does), a schedule, numbered lists, counts and plain checklists.
  - A packing list with a list per person (or Shared, Food …) and a ring for each.
  - Driving: the route (OpenStreetMap), which car makes it, charging stops on the way at fast chargers, the way home,
    and a ready-by charge at home in EV Planner.
- New plans: blank, from calendar events (one day per event), from a template, or pasted from Notes – headings,
  checklists, "Dish: person", times and prices become blocks.
- A new day can put its event in the calendar; moving the day moves the event.
- Add things fast: a field at the end of each block ("cream 2", "@Anna clean fri", "17.00 dinner"), and the + field
  with the plan's or a day's name first ("christmas cream 2", "lunch Grandma brings prawns").
- Templates (three come with Hverdagsro), copy, archive (plans that are over move there by themselves).
- Plans show in Hjem (the next plan within two weeks), Tasks and Lists.
- The add_plan action adds a plan as data.
- Lists: the button to Plans.

## 0.67.1

- Lists: the note under a list of the family's own no longer speaks of Middagsro's shopping list.

## 0.67.0

- The robot vacuum's board is a control centre. At the top the robot itself, big and alive in its state: charging
  (a ring fills to the battery), ready in the dock, cleaning (the brush spins, dust is pulled in), going home, paused,
  stuck, and a glowing bin when it is full. Under it: time left in a ring, the room now, round Pause / Next room /
  Home / Find buttons, and the route (done › now › next).
- Tabs: Map, Settings, Care and Numbers. The map (Drawing or 3D house) shows the robot driving lanes in the room it
  cleans. Tap rooms straight on the map: they get numbers in the order tapped and a bar with time, end, "Done by"
  (plans the run to finish in time) and Start. While it runs, tapped rooms wait and start when it is home again.
- Settings: the robot's own settings as big tiles – passes (Auto, 1×, 2×), edges, always finish, eco charge, pause
  the schedule, child lock – with the next run.
- Care: what to do now (bin, filter …) with a guide and Done, and the parts' life left. Numbers: today, days in a
  row, runs in 30 days, in all, and the last run.
- A suggestion when rooms need it ("Go now"), favourites as chips.
- Rooms the house map can't match can be linked by hand ("Link rooms").
- Hjem shows a note when the robot is stuck (with Find it) or done. It is a card in "Ret forsiden".
- Rum's map: a room opens the room's popup, which has "Vacuum <room>" (or "afterwards" while it runs).

## 0.66.0

- Robot vacuums from the Roomba+ integration are drawn on the house's own map. Hverdagsro matches the robot's rooms
  with the house's rooms (by Home Assistant area, else by name) and fits the robot's map onto the drawing by itself.
- The robot's board: the plan (2D) or the 3D house with the robot in the room it cleans, the room lit, done rooms
  green and rooms that need it orange; the trip (end time, progress, room order); Pause, Next room and Home; rooms
  with their time and when they were last cleaned; "N rooms need it"; favourites; care (filter, bin …) with a guide.
- Pick rooms on the map: tap the rooms in the order you want, see the time and end, and start.
- Rum has a map of the house (2D or 3D) over the list, with the lights, the furniture and the robot. A room on it
  opens the room.
- Sikkerhed's plan shows the robot with the Apparater layer, in 2D and 3D.
- A robot that moved to Roomba+ (a new entity) is moved over on its appliance and in the drawing by itself.

## 0.65.0

- Tasks, chores and routines are now three clear things. A task (Opgave) is done once, maybe by a deadline, and
  disappears after it is done. A chore (Pligt) repeats on its days and can go in turns between family members.
  Routines stay the children's picture cards. Points are a choice on a task or chore: a family chore gives no points
  but counts towards a perfect day; an extra job gives points for the shop.
- "Én gang" tasks no longer come back every week.
- Opret (the + button on Opgaver and the person pages): Opgave, Pligt, Rutinekort, Aftale, Belønning and Liste, with
  quick picks for who and when, "På skift" and "Giver point".
- Opgaver has three tabs: I dag, Pligter (tap a chore to change or delete it) and Rutiner, and a field to write a new
  task straight away.
- The + field writes tasks, chores and events from one sentence: "Name: ring til tandlæge fredag", "Name tømmer
  opvaskeren hver dag", "Name tandlæge tirsdag 14.30". The preview's buttons change the kind, who and when.
- New person pages: a coloured top with the day in numbers, what is next, tasks with a field to add one, today's
  chores, appointments and wish lists. A child's page shows the routine rings, family chores and extra jobs apart.

## 0.64.1

- Roomba: starting a single room works. The robot refused a room start that named the map version it reports itself;
  Hverdagsro now uses the version the iRobot app uses (from the app's own starts and the schedules), and sends each
  room's passes the way the app does.
- Roomba: zones (Køkkenbord-style areas made in the iRobot app) are learnt too, shown as Z1, Z2 …
- Roomba: in "Edit rooms" the room you just started from the iRobot app is at the top. Start each room once from the
  app and pick its name here.

## 0.64.0

### Added
- **Send the robot vacuum to one room** (iRobot robots with a map, Home Assistant's Roomba integration). Hverdagsro reads the robot's own room numbers (from its map, its schedules and the rooms started in the iRobot app) and you give each number a room on the robot's board ("Støvsug et rum", with a test run). Then a room is cleaned with one tap on the board, from the room's Apparater layer, or by writing "støvsug køkkenet" in the + field.
- Parents' pages have "Ny opgave".

### Fixed
- The volume knob works on iPhone: a finger is now followed by its touch events (Safari took over the pointer before the knob moved).
- A phone that kept Hverdagsro open across an update loads the new version by itself (once, when nobody is in the middle of something).
- Wish lists that look chosen under Familieindstillinger › Ønskeskyen (the guess from the list's title) now show on that person's page too, and a child can add to them.
- The school schedule on a phone shows one day at a time (the days as tabs, the lessons as a list with subject first, substitutes marked); the week grid stays on wider screens.
- A child's chips over the house photo are one row of pills; they were squeezed into tall bubbles over the weather and who is home.

## 0.63.7

### Fixed
- The robot vacuum (and the robot mower) drives its route in the appliance picture on iPhone too; it stood still in the corner of the room. The robots are now moved by Hverdagsro itself instead of a CSS motion path.

## 0.63.6

### Fixed
- The volume knob on the record player works on iPhone: a finger on the knob no longer scrolls the page (which made Safari drop the turn), and a turn counts even if Safari takes the finger over.
- The knob turns from where it stands instead of jumping to the spot where the finger lands; clockwise is louder.
- The moon (and the sun's disc) in the living sky is round on a phone; it was drawn tall and narrow because a screen pixel covers more of the sky across than up.

## 0.63.5

### Fixed
- The sky is seen behind the whole house: the evening and night darkening of the house picture also filled its transparent sky, so the sky stopped in a hard line at the top of the picture.

### Changed
- A cloudy sky keeps the shapes of its clouds, with now and then a star or the moon between them, instead of one flat grey deck (rain and snow keep their full cover).

## 0.63.4

### Changed
- A house picture whose sky is already transparent is no longer cut: the living sky simply lies behind it, and the roof keeps its own edge. Only pictures with their own sky are still cut.
- Rain and snow fall in front of the house again, as well as in the sky behind it.

## 0.63.3

### Fixed
- An overcast sky is grey again. With the low winter sun, a closed cloud deck was lit by warm direct sunlight and turned brown; under a full cover the light is now diffuse, grey and without the golden-hour tint.

## 0.63.2

### Fixed
- House pictures with a transparent sky: the living sky now reaches down to the roof in them too (the transparent part counts as sky when the sky's horizon is found).

## 0.63.1

### Fixed
- The living sky now reaches all the way down to the roof: a flat grey band of the sky's own ground showed between the sky and the house.
- A cleaner cut around the roof where the house picture's own sky is taken away.

## 0.63.0

### Added
- **A living sky behind the house on Home.** The sky over your house front now moves with the weather: clouds drift with the wind, and rain, snow, fog and thunder follow your weather entity. The sun and the moon stand where they really are seen from your home, and the moon shows its real phase (and is only there when it is up). The sky in your house picture is cut away, so the living sky shows right above the roof. The sky is [Cielo Weather Card](https://github.com/fabioscarparo/cielo-weather-card) by Fabio Scarparo (MIT).
- **The sky's quality per screen**: My settings › The sky on Home: Cinema (default), High, Medium, Low or Still (one picture that changes every minute), and "Turn down by itself" when a screen can't keep up. A phone and a tablet on the wall can each have their own.
- The weather sheet shows the sun (up and down) and the moon (phase, how much is lit, whether it is in the sky now).

### Changed
- The sun's arc and its times are gone from the top of Home; they are in the weather sheet. The Christmas moon is now the real moon.
- Without WebGL the top of Home keeps the painted sky as before.

## 0.62.2

### Changed
- **Each room has a fixed angle.** It is set when the house is imported and in Husbyggeren's 3D editor (turn the room there, then Save). The room always opens at that angle, and the room card on Home shows it; turning the room on its page ("Turn" or dragging) is only for the moment.
- **A tap on a room card on Home opens its popup**, the same as •••.

### Fixed
- Moods: the fill while you hold a mood no longer disappears when the page updates, and holding a picture on iPhone no longer starts the system's image menu.
- Moods: the pictures no longer change places after you tap one; the order is kept while you use the moods and taken again the next time you open them.

## 0.62.1

### Changed
- **A Hue scene you edit is put away.** When a Hue scene (or another scene that cannot be changed) is saved as a new mood "… (own)", the original is hidden from the moods for the whole family (or only for you, when the new mood is only yours). "Undo" in the message shows it again; a parent can also show it again under Edit with the eye.

## 0.62.0

### Added
- **Edit a mood.** Hold a mood in Lights › Moods and tap "Edit": every lamp of the mood with what it can do – colour lamps white or any colour (hue and saturation), white lamps warm to cold, dimmable lamps brightness, plugs on and off. The lamps show each change at once; "Undo" (or closing the popup) brings back the light from before. Save:
  - a scene made in Home Assistant's scene editor is saved in the scene itself, so it changes wherever the scene is used (automations, dashboards, voice) – this needs a Home Assistant administrator;
  - the family's and your own moods are saved in place;
  - a Hue scene, a scene from YAML or Hverdagsro's own moods cannot be changed there and are saved as a new mood "… (own)".

## 0.61.1

### Fixed
- **The room cards on Hjem show the room as its page does**: a room in 3D is a picture of the 3D room with the lamps as they are now, and every room fills the whole card. All rooms are drawn, not only the ones near the room shown.
- **The room popup on Hjem no longer slides sideways.**
- **A device's status light is not a lamp.** Lights that Home Assistant marks as a setting of a device (such as the LED on a network access point) are left out of the rooms' lamps, and lights you have hidden in Home Assistant are no longer picked up from the area.
- **Sound: the play button on a TV** shows play and pause together when the TV does not say whether its app is playing (LG and Samsung only say "on").
- **Moods: holding a mood keeps its preview open** when you lift your finger. A mood that is on already now lists its lamps and their light instead of only "no change", and a plug no longer shows "On → On".
- **The room picker closes** when you open another tab while it is open.

## 0.61.0

### Added
- **Edit the front page.** "Edit the front page" under the cards on Hjem (or hold a finger on a card) opens a list of Hjem's cards: drag ≡ to move a card, the eye hides it, and "As at the start" brings back the original order. The front page changes at once behind the list, and the order is the same for the whole family. On a phone the family can be put anywhere among the cards; on a big screen it stays in the left column.

## 0.60.1

### Fixed
- **Swiping between the rooms on Hjem works on the iPhone.** The row of room cards is now scrolled by the phone itself, so a swipe anywhere on a card (also on its name) moves to the next room; a mouse can drag it on a PC.
- **Every popup closes when you pull it down**, as in iOS: from its top, or from anywhere in it when it is scrolled to the top. A short pull springs back.

## 0.60.0

### Added
- **A room card on Hjem.** The rooms as a row of small cards you swipe between, the room you are most likely in first (Her nu). Each card shows the room as a small doll's house, how many lamps are on, the temperature and an open door; the power button turns the room's lights off (and on again), and the slider dims the lamps that are on. Tap the name for the room's page. ••• opens the room in a popup built like the room's page: the room's layers (Lights, Sound, Safety, Air, Appliances) as round buttons on top, and under them the same panels as on the room's page. "Whole page" opens the room's page on the same layer. It replaces the small "Here now" card.

## 0.59.0

### Changed
- **The house fills the top on a PC and a tablet, as on the phone.** On Hjem the picture of the house now runs the whole width of the top, with the greeting, the weather, the family and the cars' buttons over it (on a low screen the picture stands on the bottom edge with the sky above it). The other pages show a band of the house's front across the whole width behind their title, instead of a small picture to the right.

## 0.58.1

### Fixed
- **The tabs disappeared on a PC after Hjem.** On Rum, Apparater and a room's page the tabs kept the white look from the house on Hjem and lay over the logo on a light background, so they could not be seen. On a big screen these pages now have the logo, the tabs and the profile in one row on their own dark top, like the pages with the house; scrolled down, the tabs become a bar of their own.
- **A room's page on a PC.** The room stays on the left and the top row stays on its dark band while the lamps and settings on the right scroll; the room no longer slides under the top row at the end of the page.
- On a tablet or a small PC the tabs in the top row are shown without their icons, so all of them fit.

### Changed
- **Madplan with Middagsro: the street is the page's top.** Middagsro's street with the week's budget now replaces the page's top (no picture of the house above it), with the date, "Madplan" and tonight's dinner on it, on the phone and on a PC.

## 0.58.0

### Added
- **One Husbygger for the whole house.** Everything about the house is now in one place (profile menu › Husbygger, or Mere): Oversigt, Tegning, 3D and Billeder, with the same tabs on every part. The drawing, the 3D house, the pictures from the front and from above and the drawn house from EV Planner are all there, with all their buttons; Familieindstillinger › Hjemmet keeps a card that opens it.
- **What is shown where.** On Oversigt the family chooses what is used for the top of the pages (photo from the front, drawn house, only sky), the room picker (photo from above or the drawing), the rooms (3D or drawing) and Sikkerhed (3D or plan, each person can still change it on their own screen). Nothing that is not chosen is deleted.
- **How far the 3D house is.** While the rooms are built, the 3D part shows the steps (fetching the file, reading it, building the rooms) and each room as built, being built or waiting, and every page has a small plate at the top with how many rooms are done. Another computer building the house shows the same, with who is building it.

## 0.57.0

### Added
- **Zoom in the house in 3D (Sikkerhed).** Pinch with two fingers to zoom in and out and move the house; double tap (or double click) to zoom in on a spot and again to see the whole house. Zoomed in, one finger moves the house about instead of turning it, and the page does not scroll under it. On a computer a touchpad pinch zooms too.

## 0.56.2

### Fixed
- **"The rooms can be built better" stayed after building them again.** Two rooms could go back to their old build while the others were rebuilt (the page's copy of the settings lagged behind a save, or the button and the automatic rebuild ran at the same time). The rooms built in a run are now kept through it, and only one rebuild runs at a time.

## 0.56.1

### Fixed
- **"The kept 3D file could not be fetched" over Home Assistant Cloud.** Building the rooms again or editing the 3D house fetched the whole original (often 200+ MB) in one answer, which did not get through the remote connection. It now comes in pieces of 8 MB, each tried again if it fails, with the progress shown.

## 0.56.0

### Added
- **Music › Speakers: choose who plays along.** Every speaker that can group with the open one has a link button: tap it to let the speaker play along, tap again to let it play on its own.
- **Music › Explore: real app icons.** A TV's apps (Apple TV gives only names) are shown with their icons from the App Store, looked up by bundle id. The TV's own apps that are not in the store keep their drawn tile.

### Fixed
- **Play did nothing on a speaker Music Assistant had played to.** Such a speaker only holds Music Assistant's stream address, which is gone once Music Assistant's queue stopped. Play now starts Music Assistant's own player for the speaker again (on the Music page and the room pages).

## [0.55.0] - 2026-12-13

### Added
- **Decorations in the sky over the house front.** On the home page with the house front, the occasions now fly in the free sky over the roof, as silhouettes lit by the moon: Santa and his reindeer with a golden trail (jul, after dark before a moon), fireworks with rockets and falling sparks (nytår, after dark), the witch on her broom and bats before an orange full moon (halloween), the witch on her way to Bloksbjerg (sankt hans) and balloons rising (birthdays). They pass now and then, not all the time, and are left out when the device asks for less motion. The moon and the balloons are photo-like pictures.
- **Decorations on the house itself.** The occasions now stand in the house's own windows and front garden as small photo-like pictures: advent stars and candlesticks (jul), birch rods with feathers (fastelavn), a string of hearts (valentinsdag, årsdag), Easter branches with eggs and daffodils in the beds (påske), pumpkins on the sills and in the garden and cobwebs in the corners (halloween), lit at night. Dannebrog flies on the flagpole on Grundlovsdag, birthdays and the wedding day from 8 o'clock to sunset, its cloth waving, and the bonfire burns on Sankt Hans evening. Where they go is set in the house front's JSON: `flag` [x, y, height], `fire` [x, y], `pumpkins` [[x, y, width]], `flowers` [[x, y, width]] and `"sill": false` on a window that something stands in front of. On a phone, which cuts the sides of the picture, the flag and the fire are moved onto the screen.
- **4 May.** A new occasion: two candles in every window on the evening of 4 May (Befrielsesaften).

### Changed
- The old drawn decorations on the house (flat flags, pennants along the eave, confetti, sparks) are replaced by the new ones, and the windows are no longer tinted at Easter and Halloween.

## [0.54.0] - 2026-12-13

### Added
- **Snow on the ground.** A new sensor, *Sne på jorden* (Snow on the ground), works out from the household's weather whether snow lies outside: it counts the snow that falls at or below freezing (sleet half) and melts it above freezing (faster when warmer and in rain). Snow lies after about an hour of snowfall and until it has melted. Usable in any dashboard or automation.
- The house front puts its snow picture on by itself while snow lies; the household's own switch (`snow` in the settings) still turns it on too.

## [0.53.0] - 2026-12-13

### Added
- **One house in 2D and 3D.** What is moved, turned, added, removed or coupled to an entity in Husbyggeren in a room that is in 3D now goes into the 3D room too: furniture of the 3D file keeps the move, library pieces and Husbyggeren's own furniture move with it, new furniture comes in as a library piece, and a lamp coupled to another light follows it. The room is built again by itself a few seconds later on a computer that has the 3D file; on a phone it waits for the next time Hverdagsro is opened on a computer.

### Fixed
- A thing of the 3D file moved in the room's editor was drawn twice as far away in Husbyggeren. Room files now keep the moves made in them; rooms are built again once by themselves to get this.

## [0.52.0] - 2026-12-13

### Added
- **Build 3D from the drawing.** A house drawn in Husbyggeren can become a 3D house without a 3D file of its own: *Byg 3D fra tegningen* (Settings › Hjemmet › 3D-hus, on a computer) makes the rooms' walls (thin between rooms, thick outside), the doors, windows and gates as openings, the floor, and the drawn lamps, and goes through the same import as a file. Husbyggeren's furniture is placed as library pieces. *Byg igen fra tegningen* builds it again after the drawing has changed.

### Changed
- **Sikkerhed's plan follows the 3D house.** With a 3D house, the 2D plan draws each 3D room with its real outline, its walls as thick as in 3D, and its doors and windows as openings in them; the drawing's own walls there are left out. The room outlines are read once per room and kept on the device.

## [0.51.0] - 2026-12-13

### Added
- **Sikkerhed: the whole house in 3D.** With a 3D house, the plan card has *2D | 3D*. 3D shows every room at once, each lit by its own lamps, the walls towards you cut away, with the doors, windows, ports, locks, motion, smoke and water sensors as markers in the plan's colours (open ones pulse red, movement orange). Drag sideways or tap *Vend* to turn it; tap a marker to see the sensor. The choice is kept on each device.

### Changed
- The 3D view draws one room or many (`viewHouse`); a single room is drawn as before.

## [0.50.0] - 2026-12-13

### Added
- **The 3D house rebuilds itself.** Rooms made by an older room builder are built again by themselves once, on an administrator's computer, a little while after Hverdagsro is opened (a small note shows how far it is). *Byg rummene igen* in Settings still does it at once.
- **Mål** in the room's editor: the chosen thing's distance to the walls around it, shown over the room.

## [0.49.0] - 2026-12-12

### Added
- **The room's editor settles things for you** (*Snap*, on by default; hold Alt or turn Snap off to place freely):
  - A thing let go near a wall goes flush against it, into the corner when there is one, and against or in line with its neighbours. Cabinets, worktops, shelves and sofas let go facing a wall turn round with their back to it.
  - Pieces for the wall (TVs, pictures, shelves on rails) find the nearest wall wherever you drag them, hang on it with their back to it – a TV always with its screen out to the room – and centre over what stands under them, or on the wall.
  - What it settled to is said at the top of the room while you drag (*Mod væggen*, *I hjørnet*, *Midt over tv-bænken* …).
- **Fyld ud**: a worktop, cabinet or shelf grows along its wall to the next wall or neighbour (a worktop up to the fridge).
- **A piece on the wall**: which wall (‹ ›) and *Venstre / Midt / Højre*; its height is shown to its middle.
- **Arrows to move** any thing in small steps (1 or 10 cm), the way they point on the screen.
- **Sidder på** (*Gulv / På møbel / Væg*) for lamps, plants, speakers and small appliances: *På møbel* finds the top of the furniture under it.
- While you drag, the distance to the nearest wall (or to the wall's ends) is shown.
- New cabinets, worktops and sofas from the library are put against a wall.
- **On a computer** the chosen thing's controls stand to the right of the room, and the left side switches between the plan and *Ting i rummet*. **On a phone** they are in three tabs: *Flyt*, *Størrelse* and *Følger*.

### Fixed
- Changing the size of a piece you had moved in the same session no longer moves something else.

## [0.48.0] - 2026-12-12

### Added
- **The loft on Apparater.** Appliances on the loft are drawn up in the house's roof, above the rooms; tap it to see only them. Ventilation units go there unless a room is chosen for them, and any appliance can be put there (Rum › *Loftet*).

### Fixed
- **Routines ask their questions again** (*Er der gæster?*, *Støvsuger*): Home Assistant no longer sends a script's fields and description with its list of actions, so the confirmation asked nothing; they are now read from the script itself.
- **Lydrummet: the rear speakers stay where they are.** Their dots took an animation meant for something else and flew round in circles over the room; they now sit in their corners, with the rings that show they are playing.

## [0.47.0] - 2026-12-12

### Added
- **Byg rummene igen** (Settings › Home › 3D house, on a computer): rooms made by an older room builder are made again from the kept 3D file, with everything set up for them (furniture, library pieces, lamps, closed sides, tiles). Each room is saved as it is done. Fixes in how rooms are built now reach rooms made before them; Gem in the room's editor only changed what was already built.

### Fixed
- **3D: no lids or slabs left at the corners.** A wall's top and its cut end now cover only its own thickness; the corner between two walls is there only while both walls are. Before, the top of a wall reached out over a thick neighbouring wall and stayed standing as a slanted plate when that wall was cut away towards you.
- **3D: coloured lights keep their colour.** Home Assistant's colours are now turned into light the way the room is lit (linear), so blue, red and purple lamps show as blue, red and purple instead of pale pinks running into each other; a coloured lamp's glow is in its own colour.

## [0.46.0] - 2026-12-12

### Fixed
- **3D: walls towards you go away in small rooms too.** In a narrow room (a pantry, an alcove) a face across the room was counted as the far wall's and stayed standing in front; a wall standing inside the room (a niche's side, tall cabinets drawn as a wall) and its top now go away with the side they stand along. Pieces hung on a wall (shelves, pictures, a TV) go away with their wall. Rooms take this when they are built or saved again.
- **The room's editor scrolls on a phone**: one page (the room, the plan, the bar), the header and the bar stay; a swipe on the plan scrolls, a drag on a thing moves it.

### Changed
- **Indret rummet › Viktualierum**: the worktop turns the corner (an L) where a wall beside it has no door, and a second tap replaces the set put in before instead of adding another.

### Added
- **EV chargers** as appliances (*Billader*): the charger on the wall, the cable to the car with the current flowing while it charges, the battery and the power. Apparater finds chargers, heat pumps and the house's ventilation (Nilan, Genvex) in Home Assistant; room thermostats and cars are left out. Robot mops and window robots come in as robots.

## [0.45.0] - 2026-12-12

### Added
- **Air fryers.** A new appliance kind (found from names such as "air fryer" or Xiaomi's maf models): its own drawing on Apparater, a board with the basket, the hot air going round, the minutes left and the temperature, *Holder varmt* when it keeps the food warm; on Husbyggeren's plan, in the doll's house and in 3D (the drawer glows, steam from the top). The library has an air fryer piece, and it can follow the machine.
- **Indret rummet.** Under *Rummet* in the room's editor: *Viktualierum* lays shelves on rails along the walls (a few crates, bottles and tins, not every shelf full), a worktop on the longest wall without a door with a small fridge under it, a microwave and an air fryer on it, and a ceiling lamp following the room's light. It comes on top of what is in the room and can be moved and removed afterwards.
- Library: *Hylder på skinner* (with things or empty), *Bordplade på væg*, *Airfryer* and *Lille køleskab*.

## [0.44.0] - 2026-12-12

### Added
- **The room's editor.** The pencil on a room in 3D opens the editor straight away: tap a thing in the 3D room or on the plan and drag it (over the floor in 3D too, along its wall for wall pieces), turn it, hide it or remove it. Every thing on the plan is at least 44 px to hit, and where several small things stand together you pick which one. *Ting i rummet* lists everything with a switch (and the things that stand in the same place); *Væg mod dig* moved to *Rummet*.
- **Everything can follow an entity.** Lamps, TVs, speakers and every appliance – the 3D file's built-in ones too – get a *Følger* choice with the fitting entities (Apparater's machines first). The animations in 3D use it: a coupled speaker rings only when its own player plays, a coupled TV shows what that TV shows, a coupled machine runs when it runs.
- **The library knows the house.** *I huset* has what Husbyggeren's drawing has in the room with an entity but no 3D piece (put in at its place, coupled), and the other rooms' library pieces to copy. *Fra Home Assistant* has the room's players and machines that nothing follows yet, put in coupled.

### Changed
- **Start billigst:** the three prices are choices now – *Billigst*, *Start nu* or *Vælg tid* (a start time from a list) – and the button does what is chosen. Tomorrow at 17 is still in the sentence under them.

## [0.43.6] - 2026-12-12

### Fixed
- Rooms in 3D could all turn into the doll's house for good on a phone after a busy moment (saving a room in Husbyggeren while the room was drawn): a few slow drawings marked the device as too slow for ever. Now only lasting slowness counts, outside Husbyggeren and the first drawings, and only for some hours; a view that couldn't be made is tried again; and a room with a 3D house drawn as the doll's house has a *Vis i 3D* button.

## [0.43.5] - 2026-12-12

### Fixed
- The TV's screen in a 3D room is no longer mirrored: what it shows reads from left to right.
- Playing speakers send their rings out round from the speaker itself, and the speakers drawn in Husbyggeren (on the wall, in the ceiling) that the 3D room has no piece for are shown playing too, at their height.

## [0.43.4] - 2026-12-12

### Fixed
- A running washing machine's or tumble dryer's drum is drawn on its door: the front of a machine is the side away from the wall it stands against, not the side that happens to face the middle of the room.

## [0.43.3] - 2026-12-12

### Fixed
- 3D import: when a room's spots were each given their own light in the list of new lamps, they all got the last one chosen. Each spot now keeps its own light – also through a later *Ret 3D-huset* or a new file – and picking "… Spot 3" for a room's spots gives them "… Spot 1 … n" each when the room has them.

## [0.43.2] - 2026-12-12

### Changed
- Importing and changing the 3D house is now done on a computer: the whole file is read in the browser, which is too much for a phone and could close the app there. On a phone the 3D-hus card says so; the 3D rooms themselves still show everywhere.

## [0.43.1] - 2026-12-12

### Fixed
- 3D rooms: the floor in a door or window opening goes with its wall, so a wall turned away no longer leaves its threshold sticking out, and a wall's top is only drawn over the wall itself (no loose planks where the wall below stops).
- Two TVs on the same wall, one partly over the other, are put together under *Samme sted* too.
- Ønskeskyen: a key that has run out is renewed by itself when Ønskeskyen gives a key to renew it with, and an account that can't fetch shows *Log ind igen*.

## [0.43.0] - 2026-12-11

### Added
- **The room moves.** Over a room in 3D, what runs is shown running: a washing machine's and a tumble dryer's drum turns, a dishwasher shines its light on the floor, an oven glows, a hob's rings glow, a cooker hood draws the air up, a coffee machine steams, a TV that is on lights its screen and speakers that play send out rings. They are found among the room's own things and follow the family's appliances and the room's players by themselves. Calm when the device asks for less motion.
- **The TV shows what is on.** A TV that is on shows the picture of what it plays (or the app's name and colours) with its progress, on its own screen – each TV in its own size and place.

### Fixed
- Two TVs in the same place (the file's and a bigger one from the library, say) are now put together under *Samme sted*, so one can be chosen; the screen is shown once, on the bigger.

## [0.42.0] - 2026-12-11

### Added
- **Your own library.** Husbyggeren's library has a new group, *Mine*: import a model of a piece of furniture (GLB, glTF, OBJ with MTL, binary FBX – Revit saves FBX – or DXF with 3D faces), see it, name it, give it a group, size and placement, turn it the right way up and save it. It can then be put in any room like the library's own pieces. The models are kept privately on Home Assistant, never in www.
- **Lamps coupled from the room.** In Møbler, a lamp of the 3D room can be coupled to a light of Home Assistant (*Lyset følger*), so it lights up with the light.
- **Stemninger in 3D.** For a room in 3D, the mood prints show the 3D room lit by the mood.

### Fixed
- Recessed downlights (named like *LDR* spots) in a 3D file are found as lamps.
- A room's inner wall no longer runs on past the corner into the next room, and a wall whose outer face the file doesn't show is still as thick as its windows and doors lie deep: the walls and the floor reach the glass. Ends of other walls in a corner are no longer taken for window reveals.
- Rooms made before need *Ret 3D-huset* (or a new file) to get these.

## [0.41.0] - 2026-12-11

### Added
- **One house.** Husbyggeren's drawing follows the rooms in 3D: the file's furniture and the library's pieces are drawn there, and what is hidden in a room in 3D is hidden in the drawing too (Sikkerhed's plan, the doll's house). Nothing is deleted.
- **Ret 3D-huset.** With the 3D file kept on Home Assistant, Indstillinger › Hjemmet › 3D-hus opens the house again with everything set up before – rooms, lamps, furniture, the library's pieces – to change it without starting over. The file is now kept by default.

- **The layers on the room's own things.** Over a room in 3D, *Lyd* draws the sound from the speaker itself (on the wall, under the ceiling, in the soundbar) and marks the TV where it hangs, and *Apparater* marks the 3D room's own oven, hob, washing machine and the like. The marks over the room are small, with just the state, so the room shows.

### Fixed
- A machine waiting for a delayed start (Home Connect) showed the programme's length from now as its finish; it now shows when it really starts and finishes.
- A new file of the house kept the library's pieces twice, and the family's hidden and moved things did not follow the things to their new names.

## [0.40.0] - 2026-12-11

### Added
- **Møbler, sorted.** The room's pieces in groups – Møbler, Lamper, Apparater, Skabe og bad, Pynt and Vægge – each with a switch. Everything in the room can be shown or hidden, whether it comes from the 3D file, the library or Husbyggeren; a lamp that is hidden does not light the room either.
- **Samme sted.** Pieces standing in the same place (the file's bed and the library's, say) are put together, and *Kun denne* keeps the one you want.
- **Tap in the room.** With Møbler open, a tap on something in the 3D room chooses it, marks it and opens its choices.
- **Flyt.** A chosen piece opens in Husbyggeren, ready to be moved.

### Fixed
- Møbler lies over the whole page on a tablet, instead of under the right-hand column.

## [0.39.2] - 2026-12-11

### Fixed
- A piece the 3D file has twice in the same place, or in parts (a chair's seat and frame), is one thing: drawn and listed once.
- Turning a room in 3D no longer swipes to the next layer.
- *Møbler* keeps its place in the list when something is shown or hidden.
- Over a room in 3D, *Luft* and *Tryghed* follow the room's own floor, and door and window sensors sit on the room's own doors and windows (rooms made or imported from this version).

## [0.39.1] - 2026-12-11

### Fixed
- The 3D import could make the browser tab run out of memory at *Færdig* on a large house: the rooms are now made and lit a few at a time instead of all at once.

## [0.39.0] - 2026-12-11

### Added
- **Furnish a 3D room in Hverdagsro.** Husbyggeren with 3D has a library with search and categories: furniture, lamps, plants, pictures, TVs, speakers, white goods, cabinets, kitchen, bathroom, children's rooms, garage and decoration, each with a picture, its sizes and where it goes (floor, wall, ceiling or on a piece of furniture). *Sæt i rummet* puts it in the room; *Gem* lights it up.
- **A piece's size, its wall and *Vis altid*:** change width, depth, height and height above the floor of anything from the library. Pictures and mirrors get their wall, height to the middle, size and frame. Anything on a wall can be shown even when its wall is cut away.
- **Cabinets along a wall:** the modules side by side (open, doors, drawers, appliance), their width and height, wall cabinets above, colour and worktop.
- **The room itself:** close a wall that is open in the 3D file, tiles on chosen walls, a room drawn together with the room inside it or next to it (an office in the garage, an alcove in the kitchen), and the floor (boards, tiles or smooth). These make the room again from the 3D file, when it is kept.
- **The wall towards you, and its windows and doors:** *Vis*, *Gennemsigtig* or *Skjul* in *Møbler*, with *Tilføj* straight to the library.
- Lamps from the library light the room and follow a light in Home Assistant; a long pendant with light up and down follows two. A washing machine or tumble dryer that follows its status turns its drum while it runs.
- Walls standing inside a room (a shower's walls, a partition) are drawn.

### Changed
- An import keeps what was set up before it: the library pieces, how each room is made, hidden things, moved lamps and lamps left out.

### Fixed
- Narrow gaps beside windows in thick outer walls, and the floor stopping short of doors and floor-length windows.
- A thin piece floating over windows that reach the ceiling.

## [0.38.1] - 2026-12-11

### Added
- **Turn a 3D room any way round:** drag sideways on the room (on the room page, in the import's preview and in Husbyggeren with 3D). The way round is kept on the device. *Vend* is now also in the import's preview and in Husbyggeren with 3D, and the way you leave a room in the preview is the way it is first shown.

### Fixed
- Windows and doors stood without their wall where a room in Husbyggeren is drawn a little off the walls of the 3D file. Each side of the room now follows the file's wall, and the floor reaches it.
- Rooms with a higher ceiling than the rest of the house (a garage, a room under the roof) were cut at the house's height. Each room now gets its own height.
- Thin parts of furniture (the bars of a cot, wire shelves) lost their shape. Only heavy pieces are simplified now, and only as much as needed.

## [0.38.0] - 2026-12-11

### Added
- **Your own house in 3D.** *Indstillinger › Hjemmet › 3D-hus* (or *3D-hus* in Husbyggeren) imports the house from your 3D program as a `.glb` file (glTF 2). Five steps, and nothing changes before *Færdig*: the file is read in the browser; the rooms are matched with Husbyggeren's (found, one big room split, not found, new) and get their area; every lamp gets the light in Home Assistant it follows (a room's spots together, *Blink* to find it); per room you choose the furniture from the file and which of Husbyggeren's own to keep, with the room in 3D beside it; and the original can be deleted when the rooms are made.
- **Each room as a true 3D doll's house** on the room page: seen at a slant from above with the near walls cut away, walls as thick as they are, windows and doors in the walls, the lamps shining in their own colour and strength from Home Assistant, the light worked out once with soft shadows. *Vend* turns the room (remembered on the device). Lyd, Tryghed, Luft and Apparater work as before, drawn through the 3D view. Drawn only when something changes.
- **Møbler** (the pencil in a 3D room): each piece *Vis*, *Gennemsigtig* or *Skjul*.
- **Husbyggeren with 3D:** move and turn the furniture and lamps of a 3D room, add furniture and lamps from Hverdagsro's own library (*Stol*, *Plante*, *Gulvlampe*, *Alle møbler og lamper*), see-through or hidden – with the room in 3D beside the plan. *Gem* works out the light again.
- **A new file of the house** shows only what changed (new, moved, gone) to accept. Couplings to Home Assistant and your own corrections stay. The house before an import is kept, so it can be undone (*Fortryd sidste import*); *Fjern 3D-huset* goes back to the doll's houses.

### Changed
- The import puts the file's furniture and lamps in Husbyggeren too, and draws those rooms as they are (not filled in), so the SVG doll's house shows the same furniture where 3D is not possible (no WebGL, or too slow on the device).

### Security
- The 3D file and the rooms made from it are kept privately under `.storage` (never in `www`) and are only reached through signed-in requests: uploading and deleting the original needs an administrator, fetching it a parent; the rooms need to be signed in. The upload is checked (glTF 2 binary, at most 400 MB). Diagnostics only count rooms, furniture, lamps and the file's size; logs name nothing in the house.

## [0.37.1] - 2026-12-10

### Added
- **The TV on Musik.** When the TV is on – and no music plays where it stands – Musik shows the same TV as the room does, with its volume knob, remote and switch; beside each other on a tablet or PC. While music plays, the TV's switch is under the record player. A TV that is on in a room without one of your chosen players gets its own place in the row of players.

## [0.37.0] - 2026-12-10

### Added
- **One record player, on Musik and in the rooms.** The wooden record player from *Nu spiller* is now on Musik too, and they look and work the same: the album's picture turns in the middle of the record, its sleeve lies half under it, the arm moves inwards as the song plays, and the next song slides its record out of the sleeve. The card takes the album's own colour.
- **The music goes on by itself.** A song picked in *Udforsk* used to stop after that one song. Now the rest of its list or album follows, and then more from the same artist (up to 25 songs). They are put in the speaker's own queue at once, so it also goes on when the app is closed. *Kun dette* and the switch under the queue take them out again, and *Når nummeret er slut* sets what follows: the album, the artist, similar music (through Music Assistant's radio) or nothing. On Sonos, Music Assistant and Spotify Connect.
- **Album pictures in the queue**, the song that plays on top, and *Ryd*.
- **Lydrummet has everything that shapes the sound**, and only what the speaker has: *Klang* as one curve you drag (bass and treble) with presets and balance, *Rundt om jer* (subwoofer and surround) as pillars, *Når I ser tv* (clear speech, night sound, sound in step with the picture) and *Musik*; the rest under *Flere indstillinger*. Also in rooms whose speaker isn't drawn in Husbyggeren.
- **Speakers look like themselves.** A speaker whose icon in Home Assistant comes from an icon pack (for example *Custom brand icons*, `phu:sonos-arc`) is shown with it, also in the home-screen app.

### Changed
- Queue, sleep timer, move and group are in one row and open under the player; the sleep timer is chosen (15, 30, 45 or 60 min), and the knob turns a whole group together.
- *Nu spiller* in a room has no settings any more; they are in Lydrummet.
- A song picked in Udforsk no longer leaves Udforsk.

### Fixed
- The settings of a speaker were drawn as huge black cards.
- The queue left out the next song.

## [0.36.0] - 2026-12-09

### Added
- **The page changes glide.** Going from the home page to another page – and back – the house at the top slides and zooms between its two places while the page before fades out and the new one rises into place; the greeting, the logo and the back button move along. Opening a room from the picker, the camera keeps flying in while the room page comes forward out of the room, and back again the camera flies out. No more blank flash, no second fade. With *reduce motion* pages change at once.
- **Rooms have the shape they have.** The doll's-house rooms follow the outline drawn in Husbyggeren – or the one traced on your own house picture – with corners, niches and slanted walls, instead of the box round it.
- **Tryghed shows every door and window:** those in the walls nearest you hang in the air, with their state.
- **Cooker hood:** Hverdagsro suggests it as an appliance, Husbyggeren has it, and it hangs over the hob in the kitchen.
- **Husbyggeren, speakers:** bookshelf, floor, wall (up by the ceiling), built into the ceiling or the wall, soundbar, subwoofer and portable – each drawn as it is.
- **Husbyggeren, lamps:** flat ceiling lamp, globe, glass, disc, tiered and linear pendants, mushroom lamps for floor and table, ball lamp, reading arm, cloud, round wall lamp, bollard and garden cone.
- **Husbyggeren, furniture:** a colour for every piece, new pieces (U-shaped sofa, high sideboard, wall shelf, freestanding bathtub, half wall), and *Vis kun vores egne møbler* on a room, so nothing is filled in.

### Fixed
- An appliance whose entity is gone (its integration was set up again) finds the machine again when there is no doubt, and an appliance drawn in Husbyggeren stands in that room even when it isn't linked.
- In the kitchen's Apparater layer the oven, hob and hood have name plates before the fridge and freezer.
- A room drawn inside another (an alcove in the kitchen) keeps its own lamps.
- The profile picture no longer blinks.

## [0.35.1] - 2026-12-09

### Fixed
- **Husbillede:** the fit between the drawing from Husbyggeren and the picture is saved in full precision, so rooms and lamps placed by it land where they should on a large house.

## [0.35.0] - 2026-12-09

### Added
- **Husfront – your own house at the top.** Give Hverdagsro pictures of your house from the front (day, night, dusk, snow) under *Indstillinger › Hjemmet › Husfront*, and the home page opens with it under a living sky: the light follows the sun, rain, snow and clouds move, the sun travels from edge to edge over the roof, and the windows light up in the colour and brightness of the rooms' real lamps. Garage doors, bins, outdoor lights and light chains can be layers that follow Home Assistant.
- **The cars in the drive**, or away: charge, plugged in, charging or charged with a lit cable; lock and garage door one tap away (unlocking and opening ask first). Tap a window for the room's light, the bins for the waste days, the weather for the forecast.
- **Electricity, dinner and tasks** as the first three cards under the house, and every holiday from *Pynt* on the house itself – it greets on its own day and never changes the weather.
- **The other pages have the house behind their top**, tinted in the page's colour, with the title, what matters on that page now and a back button on phones. On tablet and PC the tabs lie in the top row.
- Without a picture everything is as before.

## [0.34.0] - 2026-12-09

### Added
- **Rumvælger – your own picture of the house.** Give Hverdagsro a picture of your house seen from above (a render, a drawing, a plan) under *Indstillinger › Hjemmet › Husbillede*, and the Rum tab opens with it: a name plate on every room with its lamps, motion, music, open doors and one tap for its light; the room you are in is outlined, and every lamp that is on shines on the picture in its real colour and brightness. Drag to look around; the small map shows where you are. Tap a room and the camera flies into it; the room's arrows then walk to the room behind the wall.
- **Hold Rum for the lens** – from any page: the house comes up whole, a magnifier follows your finger and the room under it lifts out with its name and lights. Let go to fly in, let go on nothing to cancel. Pressing the picture works too.
- **Setting it up takes three taps on each:** the same three corners in the drawing from Husbyggeren and on the picture place all the rooms; each room's corners and name can then be moved. Optional: an evening picture (shown after sunset), a picture of each lamp's light, and a cut-out per room. Without a picture the Rum tab is the list and the wheel as before.

## [0.33.0] - 2026-12-08

### Changed
- **Every room is a doll's house.** The top of a room page is now a cut-away isometric room built from the room in Husbyggeren: its shape, doors and windows, furniture at its real size and its lamps where they are placed. A room that isn't fully furnished is filled in from its kind of room (a bed against the wall with nightstands, a sofa with a rug, a desk with a chair, kid rooms by age), never on top of what is placed and never in front of a door or window. Lamps are drawn as their type – pendant, ceiling, spot, floor, table, wall, strip, garland – and glow in their real colour and brightness; off lamps are dashed. The TV shows what it plays, speakers ring while playing, doors open from their sensors and curtains from their position. The layers change the same room: Lys (light pools, a curtain chip), Lyd (sound waves from the real speakers), Tryghed (x-ray with sensors and openings), Luft (heat map, cold windows, humidity haze) and Apparater (the appliances lit). Tilpas can keep the room's own photo or drawing instead.
- **Rumvælger – hurtighjul.** Tap Rum for a calm overview: *Her nu* first, then *Nu i brug*, *Stille* and *Slukket*, each room with a live strip of its lamps (colour, brightness, off, not answering), motion, music and open doors, and one tap for its light. Hold Rum (or press and slide) for the wheel: every room around your finger, the likeliest nearest; slide to one and let go to open it. "?" explains it and can show you.
- **Stemninger – rummet oplyst.** Every mood is a picture of the room itself lit by that mood. A big *Lige nu* camera saves the light as it is now as a new mood (for the whole family or just you); tap a mood to set it, with 4 s to undo; hold it to see what it changes, lamp by lamp. The whole album and hiding moods are under *Ret*.
- **Appliances open with their real animations**: coffee pouring into the cup, the dishwasher's spray arms, the oven's glow and fan, boiling pots on the hob, the hood's fan and steam, fridge and freezer, the washer's and dryer's tumbling drum, the robot vacuum driving its lanes and back into its base, the mower on the lawn, the ventilation's heat exchange and the heat pump's airflow – all following the machine's real state, calm when it is off. The heat pump gets a large target control.
- **Routines ask what the script asks.** The confirmation reads the routine's own fields from Home Assistant, so *Nat* asks "Er der gæster?" and *Gå* "Støvsuger" – the answers are sent along. On a phone the confirmation comes up from the bottom. The title drops "Rutine -" and the script's description replaces the entity id.

### Added
- **Hverdagsro remembers how each scene looks.** When a scene is set – from Hverdagsro or anywhere else – its room's lamps are captured a few seconds later, so Hue scenes (which don't list their lamps) can be drawn. Looks are rebuilt from the recorder where it keeps the lamps' colours.

## [0.32.1] - 2026-12-08

### Fixed
- **Appliances read the machine's own state.** A Home Connect appliance's status now comes from its device's operation state, so a dishwasher or oven whose main entity is "programme progress" no longer shows as unavailable while it is idle; suggestions never pick programme progress as the main entity.
- **Coffee machine:** warming up after it is switched on is *Gør klar*, not *Brygger*; there is no Stop where it can't work (a coffee drink can't be aborted), and Home Connect errors are short Danish messages instead of raw errors.
- **Programme and option names** never show "Unknown" or "Unavailable"; unavailable settings are hidden, and Home Connect's sensors read in Danish (*Vandtank OK*, *Drypbakke fuld*, *Lukket*).
- **Each speaker shows once** in Rum: Music Assistant's copy of a Sonos speaker or TV is folded into the device's own player.
- **Lys** shows the room's lamps one by one again under the colour wheel – tap to switch, hold to pick on the wheel; plugs stay on/off only, lamps that don't answer are dashed and last, and light groups are not shown next to their own lamps.
- **Tryghed:** *Skjult af dig* only shows while *Ret* is on.
- Rum's sound now updates when the speaker changes.

### Changed
- **Pladespiller is now Nu spiller**, for music and video alike: when the TV is the source a TV is drawn with what it shows inside the screen – the picture fitted, or the app's logo over its colours, with the title and progress – and a glow on the wall; off it is a dark, glossy screen.
- **A remote for the TV** (and an Apple TV, Android TV or Chromecast box), with only what the devices can: apps and sources, play/pause and skip, the arrow keys with back and home, volume and mute.
- **Lydrummet** is drawn from the room in Husbyggeren with its furniture, and the sound field follows the speaker's own settings (volume, width, bass, balance, speech, night sound); drag to set volume and balance.
- **The room's drawing** shows its TV (with its picture when it is on), soundbar, speakers, TV boxes, robot vacuum, smoke alarm, camera and motion sensor – where they are placed in Husbyggeren, otherwise where they usually stand in that kind of room.
- **The robot vacuum's card** in Apparater is a living scene of the robot in its base, also calm and clear when it doesn't answer.

### Added
- The house drawing and the appliance list are part of Hverdagsro's diagnostics download (photos left out), so a household can share its house for support.

## [0.32.0] - 2026-12-08

### Added
- **A Rum tab.** Right after Hjem (when the house is on): the room you are most likely in at the top – *Her nu*, with *Sådan ved den det* behind it (this screen's room, motion in the last two minutes, or what you usually open at this hour) – and every room as a tile, most likely first. Hold a tile for *Tænd/Sluk lys*, *Åbn* and *Fastgør*. Hjem's front page gets a small *Her nu* card that opens the room. Parents and a shared tablet; children keep Mit værelse.
- **A new page for every room**, edge to edge with the logo, menu and profile on top of it: the room's drawing (or your photo) with how many lamps are on, the temperature, what is playing and who is home. Five layers, shown only when the room has something for them – swipe on the drawing or tap the icons:
  - **Lys:** the moods on one line (the ones you use most first), *Hele rummet* on/off and dimmed, and the lamps on a colour wheel to drag; *Stemninger* saves the lamps as they are now, for the family or only for you.
  - **Lyd:** the record player while music plays, the TV when its source is the TV, the volume, and the speaker's own settings; *Lydrummet* when the speakers are placed in the house drawing.
  - **Tryghed:** doors, windows, motion, smoke and water, locks and cameras in the room, most recent first, with *Tjek nu* and *Historik*.
  - **Luft:** the air now, a comfort map of temperature and humidity with the thermostat's target, and today's temperature and air quality; *Mere* opens a climate sheet with a dial.
  - **Apparater:** the room's own appliances, big and alive.
  - Under the drawing, today from 06 to 24: what happened in the room, and the routines – an automation with a time in the room, or a mood Hverdagsro has seen you use most evenings at about the same time – with *Kør nu* and *Slå fra*.
  - **Sluk alt** is a pull cord, and *Tænd igen* brings the lamps back as they were. The bell opens *Ting i rummet* (batteries with Hverdagsro's guess of when they run out, sensors that don't answer, filters), the magnifier everything in the room, including what is hidden. Step between rooms with the arrows or a swipe from the edge; pull down from the top to go back.
  - On a tablet or a PC the drawing and the day stand on the left and the layer on the right.
  - Without a house drawing, your Home Assistant areas are the rooms.
- **Apparater, rebuilt.** The house at the top, room by room with the appliances in it (tap a room to see only its own), *Strøm nu* with the cheapest hours before morning and what is planned, and the tiles grouped by room – the busy ones wide. Each appliance opens its own board: an animated picture of what it is doing, its controls (start, pause and stop, return to base, find, mow, the fan's speed, the heat pump's mode and target), its settings and sensors, and for the dishwasher, washer and dryer *Start billigst*. New kinds: cooker hood and heat pump.
- **Kør billigst.** The dishwasher, washer and dryer can be started at the cheapest time so they are done before morning (*Færdig senest*, 06:00, in Indstillinger): what it costs then, now and at 17 tomorrow, and what it saves. Home Connect machines get their own delayed start (press *Fjernstart* on the machine first); other appliances can have their plug switched on at the start, or the one who planned it gets a message (*Kør billigst* under Beskeder til mig). A plan can be cancelled, and is shown on the appliance and in Apparater. Children cannot plan.
- **In an appliance's settings:** the room it stands in, its programmes with their length and energy (*ca.* until you set them; Hverdagsro learns a Home Connect machine's real lengths as it runs), and how *Start billigst* may start it.

### Changed
- **Elpriser** is a new sheet: the price now and the level, bars to tomorrow night with the night marked, the cheapest hour tonight and the dearest tomorrow, and *Kør billigst i nat* with the appliances as rows that open one at a time. Before tomorrow's prices are out it plans from the forecast, or says when they come.
- The price sensor may have quarter-hour prices (Strømligning); Indstillinger says so.

### Fixed
- **Strømligning's quarter-hour prices** are read everywhere: the front page's price strip and the dishwasher's cheapest start were empty with Strømligning.
- An appliance placed in the house drawing now counts as part of the room it stands in.

### Removed
- The old room page (its lamps, *Alle lamper i rummet* and the picker), replaced by the new one; *Tilpas rummet* and placing lamps are kept.
- The price popup's meter and *Hvad koster det?* rows.

## [0.31.0] - 2026-12-07

### Added
- **Elpriser as a popup.** Tapping the price chart on the front page opens the day's prices: the price now counted up with a level (Billig, Almindelig, Dyr) and how far it is from the day's average, a meter whose needle swings into place, every hour from midnight to the end of the forecast as growing bars (the past dimmed, the forecast striped, the cheapest three hours marked; drag a finger along it to read each hour), the cheapest and dearest hour, the best three hours and tomorrow, what a dishwasher, a wash, the dryer and 40 kWh in the car cost now against the cheapest hour, and when the cars charge. Swipe it down to close.
- **Sikkerhed: the chips tell you which.** "1 dør åben", "Port åben", "1 dør ulåst" and the rest are buttons: they open the doors (or windows, ports, locks, cars, smoke alarms, sensors that don't answer) with the ones that need attention first and since when. A tap shows it on the drawing; ports close and locks lock right there.
- **Double tap on the house** zooms in on the spot, and a double tap when close in shows the whole house again, both animated. Pinch and dragging work as before.
- **A room opened from the house closes with a swipe**: to the right, or down from the top of the page.

### Changed
- **Quick menu:** the battery percent sits in the middle of the ring, without the % sign, with room for 100.

## [0.30.0] - 2026-12-07

### Changed
- **The quick menu, rebuilt as the approved prototype.** It still starts from the bottom, with the field at the very bottom:
  - **The cars** are small cards: EV Planner's battery ring with the battery as a liquid that waves (faster while it charges), a mark at the target, the percent as a small badge in the ring's corner, *Klar kl.* and the three buttons *Lad nu*, *Klima* and *Klar kl.*
  - **Middagsro** is the week as a receipt: the budget, this week's purchases, how much is left (and per day), tonight's dinner and how many items are on the list. An amount booked in the field turns up on the receipt at once. No items in the menu itself.
  - **Hverdagsro's shortcuts** are animated tiles: the alarm pulses, the stars twinkle at night, the coffee steams, the sun rises.
- **A field that understands what you write.** Examples fade in and out in the empty field; what you write greys out the rest of the most likely sentence (Tab or → takes it); "Forstået" shows what it understood. Tapping the field shows what you usually do at this time of day, or what fits right now.
  - Light: a room or a lamp by name, on, off or to a level, with a slider and Fortryd ("dæmp stuen til 30 %", "sluk alt lys").
  - Garage doors, the house's and the cars' locks, the alarm, the appliances and fans (the hood), the vacuum and the coffee machine.
  - Music: Spotify (your own playlists first) on a speaker from Musik, pause, next, louder and softer ("spil jul i køkkenet").
  - The cars (charge now, climate), the routines, and Middagsro (an amount is booked, an item goes on the list).
  - Only what is set up in Hverdagsro is used: the rooms and lamps of the house drawing (and areas with lights), Apparater, Musik's speakers, EV Planner's cars. Opening a door or a lock and switching everything off ask for a second tap. Children get their routines, and their own room's light and music when the grown-ups allow it.

## [0.29.1] - 2026-12-02

### Changed
- **Madplan: the street is part of the page.** It runs the full width right under the tabs, without the date, the greeting and tonight's dinner – only the shop and the week's budget with the quick field.
- **Madplan is only shown in Hverdagsro.** The plan's heading (status, title, summary), the drag handles, the … menus, *Krav-tjekliste*, the send/shopping/cooking buttons, the *Ny madplan* and freezer cards and the line about the shop's leaflet are gone. Tapping a day opens its recipe in Middagsro, where the plan is changed.

### Fixed
- **The quick menu no longer scrolls sideways.** *Ofte købt* wraps (six items).

## [0.29.0] - 2026-12-02

### Changed
- **The quick menu is rethought, and it starts from the bottom.** The + button opens a sheet with one field at the very bottom and the rest stacked above it, so what you use most is next to your thumb (pull the top down, tap outside or press Esc to close):
  - **One field for everything.** Type an amount (*250*) to book it on the week in Middagsro, an item (*mælk*, *2 æg*) to find it and put it on the shopping list (or as free text on the meal plan's list), or a word to find a routine or a car. Enter does the first row.
  - **Hverdagsro** right above the field: the alarm and your own routines, as before only those that can be used now; *Tilpas* opens your menu settings.
  - **Middagsro**: the week's budget (left or over) and how many items are on the list, both opening their page, and *Ofte købt*, where one tap puts the item on the list.
  - **The cars** from EV Planner at the top: battery, status, and three buttons each – *Ladning* (charge now / smart again), *Klima* (start/stop at the car's temperature) and *Klar kl.* (opens the car's card on its departure).
  - Cars and Middagsro are for the parents; children get their routines.

## [0.28.0] - 2026-12-02

### Changed
- **Madplan looks and works like Middagsro.** With Middagsro installed, the page is Middagsro's own: the street with the shop, the greeting and tonight's dinner, the week's food budget (ring, days, +100/+250/+500, *Se økonomi*) and the meal plan's day cards (drag to move a dish, thumbs, heart, the … menu, *I aften* and *Skrevet selv*). It is drawn by Middagsro's code, so the two apps always look and behave the same; a link to another Middagsro page opens Middagsro.
- **One field to book an amount or add an item.** The budget's field is Middagsro's quick field: type an amount to book it on the week, or a word to find the item and put it on the shopping list.
- **The shopping list is Middagsro's.** Under *Lister*, Middagsro's shopping list is Middagsro's *Indkøb* page, with the shop's list first (*REMA-appens liste*, *Fjern købte varer*, the estimated price), then the meal plan's basket and the offers.
- Without Middagsro (or with a version too old for this), both pages are as before.

## [0.27.0] - 2026-12-01

### Changed
- **The car's card is rebuilt around its three buttons.** *Lad nu* is now **Ladning** and opens the charging controls (the modes Smart / Lad nu / Pause / Fra and the target slider) in place — the old separate Opladning card is gone. **Klima** shows the car seen from above, as in EV Planner, with the warm or cold air streaming while the climate runs; the temperature and start/stop are under it. **Klar kl.** is tidied up: the day, the time (a custom time hides behind *Andet* instead of a second, hard-to-read field), the target and the warm-up, one departure at a time.
- **The target now follows EV Planner.** The card showed the car's base target (e.g. 50 %) even when the week plan charged to something else. It now shows and edits the target EV Planner actually uses, and when the week plan sets a different target for the next departure it says so with a link to the week.
- **Swipe the top of the card down to close it.**

### Added
- **Warm-up per day in the week.** A day in *Ugen* can now be set to warm the car up for its departure (EV Planner's `day_climate`), not only its time and target.
- **Filter the Spotify search.** When you search, chips above the results (Alt, Numre, Kunstnere, Albums, Playlister, Podcasts) show only the kind you pick; only the kinds with a hit are offered, and picking one shows more of that kind.

## [0.26.0] - 2026-12-01

### Added
- **All of Spotify under Musik › Udforsk.** A Spotify account among the sources opens Hverdagsro's own Spotify browser: the library as tiles (playlists, liked songs, albums, artists, podcasts, recently played, most played, top artists), your playlists, whole playlists and albums with *Afspil* and *Bland*, artists with their albums, and podcasts with their episodes. Each song has a menu with *Afspil nu*, *Spil som det næste*, *Læg i køen* and *Åbn i Spotify*. Hverdagsro borrows the Spotify integration's sign-in and asks Spotify's Web API itself (`hverdagsro/spotify/*`), so nothing new has to be set up.
- **Search in all of Spotify and inside your own playlists.** On the account's front page the search field searches all of Spotify (songs, artists, albums, playlists, podcasts) and, at the top, *I jeres bibliotek*: your own playlists by name, and the songs inside your own playlists and your liked songs, with the playlists they are in. Inside a playlist, an album or the library the field searches what is in it (all of it, not only what is on the screen). The names and songs of your own playlists are kept in a small index in `.storage`, fetched again only when Spotify says a playlist changed. Spotify shows the songs of a playlist only to its owner and collaborators (since February 2026); other playlists are still shown and played whole.
- **Several Spotify accounts.** Each Spotify account is its own Spotify integration in Home Assistant and gets its own tab, library and search in Udforsk. The **+** after the sources (and Familieindstillinger › Musik) starts Home Assistant's flow to add one, with what to know first (sign out of Spotify in the browser, and an own Spotify app needs the account under User Management and Premium).
- **The car's own card** (tap a car on Hjem): EV Planner's 3D car with its climate (warming or cooling), its cable and its lights by night; EV Planner's quick menu – *Lad nu* to a level, *Klima* (start/stop, warmer/colder, inside and outside) and *Klar kl.* (today or tomorrow at a time, the car's target or a fixed one, warm up for the departure, or one of the household's departures, and back to the week plan); the next charge on the price clock with when, energy, price and *klar til*; the modes and the target; and **the week**: each of the next seven days with its departure, its target and the charges EV Planner has laid out on a 24-hour bar. A day opens to set its departure every week (none, the usual time or its own) and its target (EV Planner's or a fixed level). The car on Hjem shows a turning fan while its climate runs.
- **Familieindstillinger › Musik › Kilder i Udforsk:** show or hide each source.

### Fixed
- **The cars are back on Hjem.** EV Planner's integration is called `ev_household_planner` now; Hverdagsro looked for `ev_planner`, found no cars and showed none. Both are read, and EV Planner's websocket is followed again (and subscribed again when EV Planner reloads).
- **Udforsk no longer shows cameras, pictures, text-to-speech and the like** as music sources (they can be turned on under Familieindstillinger › Musik), and the row of sources scrolls sideways instead of running out of the window.
- **The house on Sikkerhed can be moved with one finger on a phone.** One finger drags the plan (it only did when zoomed in, and the wider plan could not be scrolled), two fingers pinch, and a drag does not open the room under the finger. The zoom and position are kept when the page is drawn again with new states (they were reset at every update).

## [0.25.0] - 2026-11-20

### Added
- **Hverdagsro as an app on the home screen, with its own link** (`/hverdagsro_app/app.html`), as EV Planner and Middagsro: it signs in with Home Assistant and opens straight into Hverdagsro, full screen, without Home Assistant's sidebar and top bar. Mine indstillinger › *Hverdagsro på hjemmeskærmen* has *Åbn app* and *Kopiér link* (in the Home Assistant app, where an icon can't be added, copy the link and open it in Safari or Chrome).

## [0.24.1] - 2026-11-20

### Fixed
- **The Christmas lights on the house** hang along the eave (tagfoden), in small arcs under the roof, instead of over the roof's top. On Hverdagsro's own house and on EV Planner's house in the header.

## [0.24.0] - 2026-11-17

### Added
- **Udseende:** three looks shared with EV Planner and Middagsro – Hverdag (as before), Frisk, and Theme Studio when it is installed. Each person chooses under Mine indstillinger; the colour themes still colour the accent.
- **EV Planner's house in the header** (when EV Planner is installed): the family chooses the house and up to two cars under Familieindstillinger › Hjemmet, with EV Planner's houses. Each person chooses 2D (the house from the front in Hverdagsro's own sky) or 3D (EV Planner's clay house on the hill). Without a chosen house, or without EV Planner, the header is as before.
- **The message centre** (Mine indstillinger › Beskeder til mig): a card per message and a phone beside them. Quiet hours with *Går igennem* or *Holdes tilbage* per message; afterwards one message (*Mens du sov*) or nothing. Each message has its own icon and colour on the phone.

### Changed
- **Pynt i himlen** has the same form as in EV Planner: each day with its dates and a switch; *Tilpas* opens the days before and after, the preview and the date.

## [0.23.0] - 2026-10-29

### Added
- **Indstillinger › Spillet:** the grown-ups decide what the room game may do to the real house: whether a child controls the real light of their own room from the game, whether the game shows that the real tv and speakers play, which children may control their own light, and exactly which lights the game may control. The game's shop (unlock, prices, locks, coins) opens from there too.

### Changed
- **Everybody can switch the light in every room of the game.** Only the lights in the children's rooms are real, and only the child can control their own: in the child's own room the switch works the real lights (if the grown-ups allow it); in every other room (a sibling's room, the rooms of the house, the places of the world) it switches the game's own light and the real lights are only shown. (0.21.0 had taken the switch away from those rooms.)

## [0.22.0] - 2026-10-28

### Added
- **Seven new towns in the world, under a new map page, Byerne:** Hjemmebyen, Børnebyen, Årstidsbyen, Strandbyen, Handelsbyen, Slotsbyen and Neonbyen. Each town opens at its own level and has a place for every theme pack, so there are 47 new places to visit. A place is a long room that scrolls, furnished from its pack: the furniture along the walls, things on the shelves, tables and counters, and pictures, curtains and lamps up.
- **47 theme packs with 2,284 new things** for the shop, from the family home, the nursery and the cabin to the supermarket, the bakery, the manor and the neon studio. Every thing has a Danish and an English name, its own colours and a price from the level of its pack. They are all our own drawings, made from about seventy shapes in `hv-proto.js` (a bed, a sofa, a bookcase, a fridge, a lamp …); the names and colours are in `hv-packs4-data.js`, made by `tools/homedesigner/build_packs.py`. No characters or brands from films, shows or games.
- **Things that open and work:** fridges, cupboards, wardrobes, chests and chests of drawers open when tapped, show their shelves, and keep what you put inside them out of sight when they are shut. Stoves can be turned on (flames, and a pot on a burning stove bubbles), the cooker hood turns its fan, baths fill, showers run, taps and toilets have their scenes, and the tvs and screens have channels.
- **Free things for the rooms of the house:** 50 everyday things (bookcases, open shelves, cube shelves, wall shelves, vases, books, cups, plants, pictures, clocks, baskets, a fridge, a stove, a hood, a chest …) are free for everybody.

### Changed
- **Every room of the house is fuller:** bookcases and open shelves with things on them, shelves on the wall, a fridge and a cupboard with things inside, pictures, a clock, a plant, a basket. What the family has put in a room in Husbyggeren stays where it is; the rest is added around it.
- A place of the world can be a wide room that scrolls (`width` on the place), like the rooms of the house.
- `hv-fixtures.js` can be told about more things that open or work (`registerFx`), and things have shelves inside while they are open.

## [0.21.0] - 2026-10-28

### Added
- **Grown-ups run the room game** (the 🔑 *Forældre* button in the shop, for grown-ups only): unlock a pack or a place for a child (or take it away again), unlock everything at once, give or take coins, move a child a level up or down. **Prices:** one setting for all prices in per cent (0 % is free), a price per pack (per thing) and per place. **Locks:** lock a pack or a place, and a child cannot buy it until a grown-up opens it (the server checks it too). Everything is kept by Home Assistant (`hverdagsro/game_admin`), so every device sees it.
- **The real tv and speakers of the house show that they play:** in the rooms of the house, the tv and the speakers of the game are on when the real ones play (with the title over them), and off when they do not. They cannot be switched from the game: tapping one says that it is the real one.

### Changed
- **The real lights can only be switched from the child's own room.** In a sibling's room and in the rooms of the house the game shows how the lights are, but there is no switch.
- Text next to a picture (a price beside its coin) now updates when the page is drawn again; before, only the pictures did.

## [0.20.0] - 2026-10-28

### Added
- **Carrying with two hands:** a big thing you pick up (a giant toothbrush, a guitar, a ball, a teddy, a photo booth …) is held in front of you with both arms and both hands, not in one hand. Small things stay in the right hand.
- **The hair dye machine** (in the hair salon): pick any hair colour of the original and see it on your figure. **The haircut machine:** step through every hairstyle, pick short, long or crazy hair, a bald head, or a beard.
- **Toothbrushes:** a toothbrush and a giant toothbrush (a free home thing); tap one and your figure brushes its teeth with foam, bubbles and a happy face.
- **The photo booth** (in the fashion store and the wedding venue): four pictures in a row with a count-down and a flash, shown as a photo strip and kept in the album of the mirror.
- **The other players see your expressions and dances:** what your figure is doing (laughing, sad, kissing, a dance) goes live to the others who are playing, and they see your clothes and face too (the server dropped every number of a figure before; it now keeps them).

## [0.19.0] - 2026-10-28

### Added
- **Swing and jump.** Tap a swing (the swing set, the garden swing) and your figure sits on it and swings with the ropes; tap a trampoline and your figure stands on the mat and jumps, and the mat gives under the landing. Tap again, or tap the figure, to get off. `hv-ride.js`.
- **The floors of a house are easy to find:** a lift button (🛗 *Etager*) in the toolbar of every house with more than one floor shows all the floors and where you are; the first time you walk into such a house you are told, and the map of the towns shows how many floors each building has.
- **Round the buildings, much more detail** (`hv-scenery.js`). The outdoor stretches of the packs are no longer a plain garden: every pack gets what the original's scene has round it, found by reading the original's scenes (`tools/homedesigner/extract_scenery.py`): a pool with palms, a roofed patio and loungers (pool villa, hotel); a spa pool with bubbles and steam; a beach with sea, sailboats, parasols and a porch; a café terrace with an awning, string lights and tables; a bakery garden with picket fence, vegetable beds and a rose trellis; a lotus pond with an arched bridge, bamboo and stone lanterns; a cottage garden with a stone gate with ivy, a tiered fountain and a waterfall; a city park with an iron gate, a winding path, a duck pond and lamps; an activity park with a great tree with a swing, a slide, flags and a city hanging upside down in the sky; a supermarket yard with a loading dock, a truck and crates; a rooftop with chimneys, a water tank, planters and string lights; a campsite with pines, a campfire, a tent and a saucer with its beam; a porch with rocking chairs and a mailbox; a manor with clipped hedges, topiary and columns; and a city balcony with the lit skyline and neon signs.

### Changed
- **The buildings of Byerne are much richer** (`hv-buildings.js`): each building is as tall as the original's house has floors, has a roof of its kind (gable, hip, flat with a stair house and air-conditioners), ledges between the floors, balconies, a porch with posts, an awning with stripes, chimneys with smoke, wings on the manors, and stands in a lot with what its pack has round it (a pool and palms, a pier, a terrace, a fence and beds, a lotus pond, a gate, a swing in a tree, tents and a fire, a loading dock with a truck).
- **The washing machine and the tumble dryer turn round their own centre.** The drums, the cooker hood fan and the microwave plate now rotate with SMIL about their centre, the same in every browser.
- **The curtains of the house work:** the curtains at the windows of your house draw across the window and are the real curtains of the room (the cover of the area in Home Assistant) when there is one.

## [0.18.0] - 2026-10-28

### Added
- **The avatars of the original.** The whole catalog of the character creator is in the game now, drawn with our own shapes: **548 hair styles and beards** (short, long, crazy, beards), **1,552 pieces of clothes** (dresses, sweaters, jackets, suits, swimwear, pyjamas, towels, uniforms, costumes, winter clothes … with colours and patterns: stripes, dots, plaid, flowers, camo, stars, hearts, rainbow, leopard, zebra), **647 hats**, **664 pairs of glasses and masks**, **193 ear accessories**, the parts of the face (284 eyes, 525 brows, 544 noses, 567 mouths, 233 cheeks, 127 freckles, 83 wrinkles, 12 scars) and **259 colours**. Made by `tools/homedesigner/extract_avatars.py` and `build_avatars.py`; brands, licensed characters and real people are left out.
- **544 premade figures and 761 pets** live in the places of their worlds (the hospital, the school, the farm, the stable, the mall …), as the original has them: they talk, and the pets make their sound. Their skin and hair colours are not in the original in a readable form, so they are picked from the palettes by name; the species and colour of a pet come from its name. In every place a few pets are out, and which ones changes from day to day.
- **The figure workshop** has the wardrobe of the original: pick hair, beard, clothes, hats, glasses and masks, ear accessories and the parts of the face from pages of little pictures, sorted by kind; choose colours; and a button for a random look.
- **32 expressions:** tap the head of your figure for the menu: neutral, happy, surprised, sleepy, sick, angry, furious, sad, sobbing, screaming, laughing, celebrating, super excited, confused, creepy, dead, kiss, naughty kiss, heart eyes, heartbroken, flushed, freezing, hot and tired, smug, evil smirk, grimace, pleading, rolling eyes, yummy, oops, wink.
- **Six dances** (dance 1, 2, 3, the prom dance and two pool yoga dances) from the same menu, and when a radio or a speaker plays, the people in the room dance to it.
- **Talking:** a figure moves its mouth when it speaks; **eating** makes a yummy face; **the mirror** lets you change your hair, colour, clothes, hat and face and **take pictures** that you keep.

## [0.17.0] - 2026-10-28

### Changed
- **Things are the right size.** Every thing is now sized from the original's own drawings (the bounding boxes of the meshes it is made of), measured against the furniture of the game: 38.3 pixels to a unit. A cup, a vase, a bowl and a candle are a third smaller than before and no longer look as big as the furniture beside them; furniture stays close to its shape.
- **4,575 things in the packs, up from 2,284.** The Danish dictionary of `tools/homedesigner` now covers about 5,000 names (food, animals, tools, plants, shops, toys), so far fewer are left out. Things with a proper noun or a brand are still left out.
- **396 things open (up from 51):** a thing that has doors or drawers and room inside it in the original opens here too, with the shelves of the original inside it. Open storage (a basket, a bowl, a box) can hold things, and a thing with a light in the original can be lit.
- Decorations on the floor and the wall (stains, cracks, calendars) are drawn as what they are, and a thing with no matching shape is no longer drawn as a cupboard.
- **Rooms make sense.** The places of the towns are laid out by what each one is for (`hv-layout.js`): a kitchen is a row of units with the fridge, the sink and the stove with the cooker hood over it, and a dining table with chairs in front; a bedroom has the bed between its two bedside tables, a wardrobe and a picture over the bed; a living room has a sofa with a coffee table and a rug, and the tv on a cabinet; a shop has rows of shelves with a counter in front. The little things on a shelf or a counter fit it (kitchen things on the kitchen units, books and plants on the shelves, toys on the children's), and what is inside a fridge or a cupboard is out of sight until it is opened.
- **Every building in a town is its own:** a cottage, a tall house, a shop with an awning, a mall, a tower, a manor with wings, a villa with a pool, a cabin among pines, a market pavilion, a park, a haunted house, a camper van. Which one is by what the place is.
- **The old things open and work too:** the fridge, the mini fridge, the wardrobe, the medicine cabinet, the shoe rack, the feed cupboard and the bedside table open (with shelves inside), and the bake ovens light up.
- **The worlds of the original, as towns:** Byerne now starts with 34 towns (Byen, Storbyen, Skolen, Kvarteret, Gården, Hospitalet, Kontorbyen, Feriestedet, Havnefronten, Indkøbscentret, Vinterbyen, Forlystelsesparken …) and 104 places in them (a bakery, a hospital ward, a school, a farm, a mall, a ski lodge …). Each place is laid out like the original's: the same furniture in the same order, as wide, and with the shelves where the original has them. The furniture is drawn with our own shapes at the sizes of the original and dressed with little things; the towns of the theme packs come after them. Made by `tools/homedesigner/extract_locations.py` and `build_places.py`.
- **Doors, windows, curtains and lights where the original has them,** and the two ends of each place are the two ends of the original's scene, so the places are as long. The furniture is spread over the whole depth of the floor. The houses and shops of the theme packs get the same: a door at each end, windows with curtains, lamps on the wall.
- **Curtains you can pull:** the curtains at the windows (of the places of the worlds, of the theme-pack houses and the ones in the shop) are things now: tap one and it is drawn across the window; tap it again and it opens.
- **The real world outside every window:** the windows of all the new places show the real sky of the hour and the real weather (rain or snow falls in front of it), the places are dark at night, and the map of the towns has the real sky, a night with stars, and rain or snow. The holiday decorations of the places apply as before.
- **More detail in every drawing:** every solid shape has a light edge on top and a soft shade underneath, and round shapes have a glint.
- **The house:** up to 26 of the family's own pieces of furniture from Husbyggeren come into the game (it was 16), and the fridge, wardrobes and bedside tables of the house open.

### Floors
- **Every house has the floors of the original's.** A house of the theme packs is no longer one long room: it has as many floors as the original's (the family home three, the manor four, the flat five, the hotel three, the star house four), and each floor is a row of rooms as wide as in the original: a living room, a kitchen, bedrooms, a bath, a hall, and a garden or a balcony outside, with a doorway in the wall between the rooms and a glass door out to the garden. 50 buildings, 81 floors, 354 rooms (`hv-floors-data.js`, made from the shells of the original by `tools/homedesigner/extract_shells.py` and `build_floors.py`). The packs that have no house of their own in the original are built on the shell of one that is alike, turned the other way round; the local shop pack has its two other houses (Ahornalléen, Næbgaden) and the starter pack its big house as places of their own.
- **The lift,** as in the original: every floor has a lift, in the hall between the rooms, that takes you to the other floors (a sheet asks which one); the van has a door in and out. You step out of the lift of the floor you chose.
- **The rooms are furnished by what they are for:** the biggest room of the ground floor is the living room, then the kitchen and the dining room; the floors above have bedrooms (a bed, a wardrobe, bedside tables where there is room), the bath, a children's room, a study; a hotel has rooms with a bed and a tv, a shop floor has shelves and a counter. The pack's own furniture is used first, then plain furniture in the pack's colours if it has none. Every kind of room has its own walls and floor (tiles in the kitchen and the bath, stripes in a bedroom, dots for the children), and a garden or a balcony has its own sky, the real weather, a fence or a railing.
- Places are up to twice as long (4,800 units), and a person on any floor of a building shows at that building on the map.

### Fixed
- **The pet:** tapping the pet while it was running after the ball was taken for a drag, so its menu did not open (and a tap on the pet where something was hidden found the hidden thing instead). The pet cannot be grabbed while it fetches the ball; a tap in the meantime opens its menu as soon as it is back, and a tap on a person or a pet is no longer taken for a search of the place.

## [0.16.0] - 2026-10-28

### Added
- **Husbygger, locks:** lock any element (room, wall, area, thing) so it cannot be moved, one at a time from its panel, or in one go: the drawing (rooms, walls, doors, windows), the outdoors (areas, hedges, fences, trees, bushes) or everything else (furniture, lamps, devices). A padlock shows what is locked. "Gem og luk" saves and closes.
- **Huset, zoom:** pinch with two fingers, scroll, or use the buttons to zoom the plan, and drag to move around in it.
- **The room pages:** the appliances in the room are shown as the living tiles of the Apparater page; the rest of the room's things are tiles instead of rows. In "Tilpas rummet", tick exactly which things are on the page, search Home Assistant to add more, and place each lamp in the picture by tapping where it goes.

### Changed
- The builder's palette on a phone is a grid instead of a long list.
- The curtains in the game are only play: they no longer open or close the real curtains.
- The layer buttons on the Huset page are icon chips; the "Redigér huset" button is gone (the builder is under Mere and in the settings).

## [0.15.0] - 2026-10-28

### Added
- **The art pack, part two:** the figure's parts (108: every hairstyle, top, bottom, shoes, face, hat, thing to carry, mouth and mood), the 104 characters of the world, the three pets and 45 backdrops (the rooms of the house by kind, the places of the world, the child's own rooms) are in the pack too, each as an SVG file in the figure's or the room's own frame. A redrawn file is used in the game in place of the drawing. The figure's parts and the backdrops are off in `pack.json` until they are redrawn, since a part from a file keeps the file's colours.

## [0.14.0] - 2026-10-28

### Added
- **The living house:** the grown-ups are in the living room and the kitchen only when they are really at home (their person in Home Assistant). Every room of the house has its real lights: the room is dark at night until the real light is on, and the switch in the room turns it on. The tv in a room shows what really plays on the tv there (from Husbyggeren's tv with its media player), with the title over it. When it rains or snows outside, it rains or snows on the windows.

### Changed
- **More detail in every room:** a cornice, a pendant lamp with its glow, curtains, a picture on the wall, a rug, the planks of the floor and the skirting board, and a soft shadow under every thing.

## [0.13.0] - 2026-10-28

### Added
- **The art pack:** every thing in the game (508) exported as an SVG file in `art/`, one per thing, with a manifest and an overview page, so an illustrator can redraw them. Put the folder in Home Assistant as `config/www/hverdagsro-art/`, and the game draws from the files instead of its own drawings; things without a file are drawn as before. `node tools/art-export.mjs` makes the pack again.

## [0.12.0] - 2026-10-28

### Changed
- **The house is one long row of rooms**, like a doll's house seen from the front: the rooms stand side by side in the order you would walk through them, with the garden at the end. The rooms next door are already there to the left and the right; walk out at the end of one and you are in the next, without a jump. No more doors in the back wall.
- **Walking:** hold an arrow key (or W A S D) and the figure keeps walking, with its legs swinging; drag it and it walks too, turning the way it goes.
- **The picture is not redrawn** every time you do something: only what changed is swapped, so the tv, the water, the window and the rest keep running.
- **The bath:** you sit in it, awake and happy, with the water on, instead of falling asleep in it.
- **Hair** now covers the whole head on every hairstyle.

## [0.12.0] - 2026-10-28

### Changed
- **The house is one long row of rooms**, like a doll's house seen from the front: the rooms stand side by side in the order you would walk through them, with the garden at the end. The rooms next door are already there to the left and the right; walk out at the end of one and you are in the next, without a jump. No more doors in the back wall.
- **Walking:** hold an arrow key (or W A S D) and the figure keeps walking, with its legs swinging; drag it and it walks too, turning the way it goes.
- **The picture is not redrawn** every time you do something: only what changed is swapped, so the tv, the water, the window and the rest keep running.
- **The bath:** you sit in it, awake and happy, with the water on, instead of falling asleep in it.
- **Hair** now covers the whole head on every hairstyle.

## [0.11.0] - 2026-10-27

### Added
- **Walk through the house:** the rooms of the house are as wide as they really are, and the picture scrolls along when the figure walks or when the room is dragged sideways. Rooms that share a wall have doors: at the ends of the room for the rooms beside it, and in the back wall for the rest. Walk out at the end, or tap a door, and you are in the next room, by its door.
- **The arrow keys** (or W A S D) walk the figure left and right and up and down in the room, and through the doors. In Byg they move the chosen thing.
- **The pet:** tap it for treats, ball play, cuddles and tricks (sit, paw, roll over, jump, play dead). The pet's hearts of the day show in the menu.
- **More like a doll's house:** give food to a character and it is eaten; give them something else and they hold it (and you can take it back). Food in your own hand is eaten bite by bite. Tap your figure's head for a new face: happy, surprised, tongue out, cross or sad. The figure turns the way it walks.
- **The timetable and the routine list on the wall** of the child's own room, with a tick over what is done. Tap them to see them big; the routine cards can be ticked off there.
- **Tuck the bubbles away:** a little arrow folds the day's bubbles into one button with the number on it, and back.

### Changed
- **The house in Verden** is now the family's real house: a long, low L of dark brick under a slate roof, with the double garage, the front door, the wing at the back and the covered terrace by the garden. The house used when there is no floor plan follows the same drawings, and the outside walls of the 3D house are brick.
- **Full screen:** sheets and messages now show in full screen too.

## [0.10.0] - 2026-10-27

### Added
- **Verden and Huset:** the map now has three tabs: Verden (the whole world, with Centrum and the house in it), Centrum, and Huset. In Verden the house stands closed with its roof on; tap it, and Huset opens as a big doll's house in 3D perspective, drawn from the floor plan in Husbyggeren: floors with boards and tiles, the walls cut low at the front, the windows, the furniture, the terrace, the garden and the drive. Tap a room to go into it. A family without a floor plan gets a house laid out like a real family house, with the children's rooms given to the children.
- **Things on things:** put things on tables, desks, beds, sofas, kitchen counters and on the shelves of a bookcase or a wall shelf. They stay there and go along when the table or the shelf is moved, and fall to the floor when it is taken away.
- **Something in the hand:** drag a small thing onto your own figure to hold it. It goes along everywhere; tap it to use it (eat it, play it), or drag it out to put it down.
- **Things that work:** the tap runs, the toilet flushes, the bath and the new shower fill with water, the stove burns, the washing machine and the microwave run, the kettle and the coffee maker steam, and the tv, the game screens, the computer, the tablet and the phone have five channels (cartoons, the sea, football, music and space). With sounds.
- **Everybody looks their age:** the figures follow the birthday, automatically for the whole family. Small children are small with short legs, grown-ups are taller with longer legs and wear grown-up clothes until they dress themselves.

### Changed
- **Move things without Byg:** tap a thing to use it, drag it to move it. Byg is for new things and for changing them. The fixed things (the kitchen, the stove, the fridge, the toilet, the bath, the sink, the shower, the washing machine) stay where they are while playing.
- **The signs in Verden** sit right over their own building, with the name of the part of town, NEW or explored, and who is there. Today's gift is a bubble beside the house.
- **Full screen:** the pocket opens as a small tray in the corner of the game instead of a bar under it, and the family bar lies over the bottom of the game, so the game no longer grows or slides under the buttons.

## [0.9.0] - 2026-10-27

### Added
- **Everyday life in the game:** the play world and Hverdagsro's own days hang together.
  - **The characters ask for help** with the real tasks of the day: the cook with the kitchen, the neighbour with tidying, the café cat with the pets, the scout with the garden, the owl with homework. A red "!" shows who needs help, on the map too. When the task is really done, the child says "Done!" in the game, it is ticked off in Hverdagsro, and the character says thank you. Every five thank-yous bring a present.
  - **The grown-ups at home** show a "?" when they have a task of their own: the child can offer to help.
  - **The room mirrors the day:** a little mess on the floor while tidying waits, sparkles when it is done, and a plant on the window sill that grows with every good day of the week.
  - **Tonight's dinner** from the meal plan is on the wall of the house kitchen and the café. The children vote for next week's dinners in the game, and the grown-ups see the votes on the meal plan page.
  - **Homework becomes knowledge:** a book on the shelf for every piece of homework, stamps for every five in a subject, and things to discover (telescope, microscope, globe, crystal ball, blackboard).
  - **The routines are the game's day:** before the morning routine the child wakes in bed, every routine card done shows above the avatar, pyjamas in the evening, and a bedtime story by the moon (read aloud if the device can).
  - **The family's building site** in Centrum: everything real that anyone in the family does lays a brick (counted in Home Assistant), and together you build a playground, a tree house, a zoo, an observatory and more, with coins for the builders and a party.
  - **Help each other:** say you helped a sibling or a grown-up with their task; when they say yes, you both get coins.
  - **The postman brings the day:** a letter in the room with today's and tomorrow's plans, pickups, tonight's dinner and rain or snow tomorrow.
  - **When the game may be played** (per child, under Familieindstillinger › Børnene): always, after the morning routine, after homework, when today's tasks are done, or minutes earned for each thing done. The game shows what is missing, and the time left.

## [0.8.0] - 2026-10-27

### Added
- **Centrum, a whole new town to play in** (free from the start, on its own map: the bus at the town's bus stop goes there, the map has a tab for each town):
  - The café, the hair salon, the post office, the apartments with a rooftop terrace, Somersault Park, the square and the campsite.
  - Places to open with coins (yours for good): the hospital, the mall, the university, the pool villa and the big family house.
  - 33 new characters of our own: a barista and the café cat, a hair stylist and her poodle, the postman and a parcel robot, a DJ, skaters, a scout, doctors and nurses, a professor owl, a lifeguard, grandparents and more.
  - 43 new things for the town, in 12 new packs, among them café, post office, rooftop party, hospital, mall, university, pool villa, the big family, caravan, the cuddly bears, the neon rainbow apartment, and calm and care.
- **Figure workshop:** make up to eight figures of your own with hair, face, clothes and things to carry, name them, and put them into any place.
- **The pocket:** drag a character (or, in Build, a thing) onto the bag in the corner to take it with you, then take it out somewhere else. That's how stories move between places.
- **Secrets:** 34 hidden things across the world. A little glint sometimes shows where. Five of them are doors to secret rooms: the mermaid grotto, mushroom land, the treasure vault, the secret attic and the secret library.
- **A gift at the post office every Friday** (Friday to Sunday), with a season gift around the occasions.
- **The hair salon:** sit in the chair, or tap it, for a new hairstyle and hair colour.
- **Cooking:** tap the stove or the oven, pick up to three ingredients, and see what comes out (pizza, pancakes, cakes, smoothies, soup and a surprise dish).
- **Rooftop parties:** the music player plays four party songs of our own, with disco lights, and everyone dances.
- **Paint the rooms:** the walls and floors of the house's rooms and the indoor places can be painted in Build.
- **Children make challenges for each other:** a child gives a challenge to a sibling (or everyone), pays the coins from their own, and approves it themselves.
- **Style packs:** the bookworm look, the masquerade, sporty, and rain and glitter. 16 new things to wear, including a ball gown, a tulle skirt, a feather mask, light-up sneakers, roller skates and an umbrella.
- **Season decorations in the whole world** around Halloween, Christmas and the other occasions.

## [0.7.0] - 2026-10-27

### Added
- **Familieleg, the whole family plays together:** grown-ups and children in the same world at the same time.
  - **Today's family mission:** one small shared goal a day (wave to each other, visit places, talk to characters, meet up, build, hug, find stars). Everyone who helps gets coins when the family reaches it.
  - **Star hunt:** stars get hidden around the house for the players you choose. Each star found gives coins, and all of them found gives a party.
  - **Hide and seek:** hide a thing somewhere in the house, and the others look for it with warmer and colder hints. Both the finder and the hider get coins.
  - **Fun tasks from the grown-ups:** a small task, in real life or in the game, for one child or everyone. The child says done, a grown-up approves, and the coins come.
  - **Call the family:** everyone playing gets "come here!" with a button that takes them there.
  - **Hug and high five:** tap someone, then wave, hug or high five. A sibling who is playing sees it too.
  - A party with confetti and sounds when the family reaches a goal.
- **Your own furniture in the game:** the rooms of the house have the furniture the family put in with Husbyggeren, in the same order.
- **75 everyday things for the house**, free for everyone: kitchen, food, clothes, devices, bathroom, books and toys, storage, garden and little treasures. Fridges, wardrobes, bags and chests open and show what is inside, and books open.
- **Sit in vehicles and on more furniture:** cars, tractor, bike, canoe, sledge, plane, armchairs, rocking chair, garden swing and more.
- **The map shows where you have been:** a tick on explored places and "NY" on places that are open but not visited yet.
- **More to wear:** glasses and masks on the face as well as a hat, and something to carry (bag, backpack, necklace, medal, teddy). Outfits can be named.
- **My stories:** keep a game as a story and play it again another day.
- **Everything saves by itself:** a moment after each change, at once when the app is hidden or closed, and again later if Home Assistant could not be reached. The game opens where the child left off, on any device, including the map, the outfit and the sound choice.

### Fixed
- Tapping your own avatar could stop it waving (an error in 0.6.0).
- A sibling who waved once kept jumping.

## [0.6.0] - 2026-10-27

### Added
- **The map is a little town:** a bright isometric town in the style of a toy world, with streets, zebra crossings, cars, a bus stop, trees and lamp posts. The family's house sits in the middle as a doll's house drawn from its floor plan in Husbyggeren, with low walls so you can look into every room. Each area has its own buildings, the shop has its own house, and the daily gift waits on the map.
- **38 new theme packs (58 in all) with 168 new things:** fire station, air rescue, builders, mountain rescue, robot rescue, the cosy bear, the little elephant, the worm garden, forest friends, the farm, dolls and toys, the fantasy forest, dance academy, backstage, streetwear, photo studio, music producer, fashion shop, beauty salon, festival, bake shop, sweet kingdom, miniature house, cute animal friends, gift shop, tea party, water park, ice cream stand, animal clinic, camping trip, summer house, at our home, vegetable garden, hero academy, the secret base, inventor's workshop, cosmic heroes and magic school. Everything is drawn here, our own designs.
- **Music and sounds:** every kind of place has its own little theme tune, and every place in a part of town plays its own version of it. Characters have voices by what they are (dogs, cats, owls, robots, sweet figures, people), and things make sounds when tapped: music, bouncing, engines, spinning, screens, eating. Coins, buying, the gift chest and a new level have their own sounds. All of it is made in the browser, with no sound files.
- **Mute:** the speaker button in the game goes from music and sounds, to sounds only, to quiet. It is remembered on the device. Nothing plays before the child has touched the screen, and the music stops when the game is not on screen.
- **Sit and sleep:** the avatar sits on sofas, chairs and benches, and lies down under the duvet in a bed.
- **Outfits:** more tops, trousers, shoes, hairstyles, eye colours and mouths. Save up to eight outfits, put one on with a tap, or roll a random one.
- **The game for grown-ups:** parents get a "Spillet" tab to see and play in the world too.

## [0.5.0] - 2026-10-27

### Added
- **Mit værelse grows into a whole play world:**
  - A map with the family's own house in the middle, drawn from its floor plan in Husbyggeren. Every room of the house is a place to play, the garden too, and a sibling's room can be visited.
  - Seven areas open one level at a time, each with two places: Rescue Town (station and harbour), Forest Town (clearing and farm), Pop Town (dance studio and concert stage), the Adventure Park (rides and water park), Sweet Town (bakery and sweet shop), Tech Town (lab and roof terrace) and Night Town (street and secret cave).
  - 70 characters of our own, ten per area: rescue dogs with a job each, forest creatures, the pop group Stjerneskud with dancers, a producer and a stylist, sweet little figures, park mascots, inventor heroes and heroes of the night. Tap them to hear what they say, drag them anywhere.
  - The grown-ups of the family are at home in the living room and kitchen, and a sibling is in their own room.
  - 60 new things for the house and the town: sofa, TV, kitchen, bathroom, car, swings, lamp posts, a fountain, a market stall, rides, a cake counter, a lab, and more.
  - Things do something when tapped: lamps turn on, screens switch, music plays, balls bounce, cars drive off, wheels spin, the rest wiggles.
  - Each child's own copy of every place keeps where they put things and characters.
- **Play together, live:** siblings who play at the same time see each other in the same place, walk about, and wave to each other. It runs through Home Assistant's own connection; where they are is only kept in memory and is never stored.
- **Full screen, lying down:** the game fills the screen on phones, tablets and computers, with a hint to turn a phone on its side. Building has its drawer at the side.
- **Two homes:** a child who lives with mum and dad in turns gets a plan under Familieindstillinger › Børnene: week on week off, 2-2-3, every other weekend, 9/5 or their own cycle of up to four weeks, plus single dates swapped for holidays. Fixed tasks belong to this home, the other home or both, the routine board and Hent og bring follow the plan, and the child's page says where they sleep tonight.
- **My menu:** everyone puts the tabs in their own order under Mine indstillinger and moves the ones they rarely use to "Mere". The first tab is their start page.

### Fixed
- **Lists:** a long description (like the Rema 1000 items from Middagsro) no longer squeezes the item's name into one letter per line. The name and the description are stacked.

## [0.4.0] - 2026-10-27

### Added
- **Mit værelse, the children's own room** (their start page now):
  - A little doll's house they build themselves: drag furniture, toys, lamps and wall things in from a drawer, then move, flip, resize, recolour or remove them.
  - Wallpaper patterns and floors.
  - Their own avatar to dress (skin, hair, hair colour, top, trousers and an extra like a crown or glasses). Tap the floor to walk, tap the avatar to wave and jump.
  - Their pet lives in the room, wags when the day goes well, and can be moved.
  - The routine cards for this part of the day, the day's missions and homework float as bubbles to tap when done.
  - The window shows the real sky, the switch on the wall turns the real lights in their room on and off, and the room gets dark at night when the lights are off.
- **Mit værelse is a game now:**
  - Coins for every routine card (3), a whole routine (+10), a mission (10) and homework (8), plus a treasure chest with 5 coins once a day. Ticking something off again takes its coins back.
  - The coins buy new things in the shop, one at a time or a whole pack at a discount: 20 packs with 132 new things, 11 wallpapers, 6 floors and 10 things to wear. Among them a den (pillow fort, hammock, fairy lights), a gaming setup (screens, console, arcade machine, LED lights), rescue pups (lighthouse headquarters, fire engine, helicopter), a pop stage (lights, microphone, disco ball), space, animals, jungle, sport, a creative corner, the sea bed and a fairy-tale castle. All drawn for Hverdagsro, with no characters or brands from shows or bands.
  - Party packs come to the shop around the occasions the family decorates for: Christmas, New Year, Shrovetide, Easter, Halloween, birthdays, Midsummer, Valentine's Day and Constitution Day. The first thing in each is a gift, and what is bought stays.
  - Every coin also gives experience. Ten levels open the packs and four more rooms to furnish: the den, the tree house, the space station and the big stage, plus a gold wallpaper, a rainbow floor and a gold crown.
  - A coin flies up when a bubble is tapped, and a new level or a new thing is celebrated.
- **The room page, picture first (layout A):**
  - The room's picture across the top with its name and temperature. Tap a lamp in the picture to open it in the drawer below (brightness, colour, on and off); tap it again to turn it off.
  - The moods as a row of chips, favourites first, then the room's scenes from Home Assistant.
  - "Alle N lamper i rummet" lists every lamp. Climate, music and TV, doors, windows and cameras, and the rest are small cards below.
  - "Tilpas rummet" chooses what the page shows, the favourite moods, names for the lamps, lamps to hide, and whether the room is pinned to the front page. Parents choose for the whole family; anyone can choose only for themselves.
- **Routines and homework among the missions, without points:** each part of the routine board shows as one mission (done when all its cards are), and homework from Aula (Min Uddannelse via the Aula integration) shows on its weekday.
- **Husbyggeren, much easier to build with:**
  - The keyboard works anywhere on the page: undo and redo, Delete, Esc, arrows to nudge (Shift for long steps, Alt for fine ones), `,` and `.` to turn, Ctrl/⌘ D to duplicate.
  - Choose several things with Shift-click, a Shift-drag frame or the "Markér flere" button, then move, duplicate, turn or delete them together.
  - Hold Alt to place freely.
  - Walls snap to other walls' ends and corners. Drawing back to the start closes the room and adds it.
  - Doors, windows and ports sit in their wall at any angle (also slanted walls) and move with the wall. So do TVs, wall lamps and furniture that stands against a wall, with their back to it.
  - Moving or resizing a room takes its walls, doors and furniture along. Moving a wall end stretches the walls and rooms that meet there.
  - Rooms get edge handles for resizing.
  - Many more furniture, grouped by room: kitchen cabinets, sink, hob, dishwasher, fridge and wall cupboards, bathroom vanity, mirror cabinet and towel rail, washer, dryer and laundry tower, shoe rack, office chair and standing desk, workbench, bikes and bins.
  - For the garden: hedges and fences (drawn like walls), raised beds, trampoline, garden furniture, lounge set, sun loungers, parasol, pizza oven, Weber grill, gas grill, fire pit, sandbox, swing, playhouse, and a shed/workshop.
  - A search field for entities that finds them by name, area or id, so access points (and everything else) can be picked.
  - Access points show whether they are online and how many devices are on them.
- **Husbyggeren saves by itself:** every change is saved a moment later, so nothing is lost on a reload.
- **Hent og bring:**
  - A fixed plan plus each week's own plan.
  - "Kopiér fra ugen før", "Brug den faste plan", "Gør ugen til fast plan", and "Samme som …" another child.
  - Messages to the phones follow the week's plan.
- **Hide lessons in the timetable** (e.g. Aula's "Pædagog i skolen"): tap them under Familieindstillinger › Børnene. They disappear from the timetable, the calendar and the children's pages.
- **Hverdagsro on the home screen:** its own icon, name and start page, with steps for iPhone, Android and the desktop under Mine indstillinger.
- **Appliances:** select all or none of an appliance's entities. The dishwasher always has a "Billigst" button, which uses the family's own "start at the cheapest hour" button when there is one.

### Changed
- **Room pictures are redrawn:** every room type has its own furnishing, and nothing stands in front of the window.
- **A room shows all its lights** (drawn lamps first), not just the ones drawn in Husbyggeren. Lamps drawn without a light no longer sit in the list as dead buttons.
- **Møblér rummet** only adds what the room is missing and never removes furniture.
- Windows and doors can be much narrower (from 25 cm), with the width in centimetres.
- Grass, tiles and gravel no longer carry a label (unless you have given them a name).
- The cars' battery rings show the charge in green, amber or red on a faint track.

### Fixed
- Husbyggeren no longer redraws itself in the middle of a drag when something changes in Home Assistant.

## [0.3.1] - 2026-10-26

### Added
- **Hand-drawn children's rooms:** a room can use one of three hand-drawn rooms instead of the one drawn from its type (Husbyggeren › Rum › Tegning). The room's lights take their places in the drawing by name, or as picked per lamp.
- **Locks and garage doors as living tiles** under the house plan: the padlock opens, the garage door rolls up, and every tap asks first, also to lock and close.
- **Wish lists on the child's own person page**, and the phone's battery on the person cards when the person has no phone of their own in Home Assistant.

### Changed
- **Updates patch the page in place** instead of replacing it: nothing jumps, blinks or replays its animation, and an open picker stays open.
- **The timeline only moves the time when you drag sideways,** so scrolling past it doesn't jump to the top.
- **Lists are picked from a dropdown.**
- **Cars on a phone** show the charging plan or what matters now, with a small home/away badge on the ring.
- **The + menu** no longer shows quick actions with conditions or Tilpas.

### Fixed
- Fridges and freezers showed as off. They're on unless their power switch is off, they're offline or the door is open.
- Group lights no longer show as a lamp of their own in a child's room.

## [0.3.0] - 2026-10-26

The panel is now 1:1 with the prototype, page by page, with real Home Assistant data.

### Added
- **The car popup** with the price clock and the charging controls, written straight to EV Planner.
- **Quick actions with conditions:** always, a time window or when an entity is on; who sees each one; your own order and hidden ones; a countdown with cancel; an optional question; the alarm afterwards.
- **Family settings like the prototype:** Funktioner, Børn (institution, birthday, modules per child, pet, school timetable, read-aloud speaker), Ønskeskyen, Musik, Pynt, Quick actions, Alarm and Rettigheder.
- **Ønskeskyen:** each parent logs in with their own account; Hverdagsro keeps only the key, never the password. Wish lists go to a child, the parents, both or friends and family, and wishes can be added.
- **The children's pages:** the routine board, the school timetable, wishes, pets and read-aloud.
- **Faste rutiner:** fixed chores, Hent og bring per child and weekday with helpers, and the routine board builder.
- **Messages to the phones:** purchases in the shop, missions, goals, who brings and picks up (in the morning and 30 minutes before), the waste the evening before, points and messages from a parent. Each person turns the kinds off one by one.
- **PINs** for the children on a shared tablet, checked in Home Assistant.
- **The family band** in all its styles, person pages, the child's day with a pinned message, and the chosen goal per child.
- **Lister, musik, apparater, kalender and madplan** as in the prototype, incl. the queue, sleep timer, moving the music, the cheapest dishwasher start and appliances found in Home Assistant.
- **Sikkerhed** as in the prototype, with the alarm's rights, cameras with Frigate, today's events and the house plan; rooms with their lamps and things.

### Changed
- Saving the family only restarts Hverdagsro when a child is added, renamed or removed.

## [0.2.0] - 2026-10-26

### Added
- **Electricity and cars under the sky** on the home page: the price now and the next 24 hours with the cheapest and most expensive hour, and a tile for each car in EV Planner with its charge level and plan. Tap a car to open EV Planner.
- **The + button** with the alarm and your own shortcuts: scripts, scenes and buttons, chosen under Familieindstillinger → Hjemmet.
- **The Mere menu** as in the prototype: big tiles with what is happening on each page, and links to the Husbygger and the settings.
- **Phone battery** on each family member's card, from the phone of their person.
- **Appliances found in Home Assistant** (robots, Home Connect and others) can be added with one tap.

### Changed
- The panel fills the whole screen on phones: the sky runs up under the status bar, and the tab bar sits at the bottom.
- The children's cards under Opgaver scroll sideways on phones instead of filling the page.
- *Hjemme nu* counts the people whose whereabouts are known.
- The energy module is on by default.

## [0.1.0] - 2026-10-26

The first release.

### Added
- **The Hverdagsro panel** in the sidebar, for parents and children: a living sky with today's weather, sunrise and sunset, a timeline of the day with calendar events and electricity prices, waste pickups, and decorations for birthdays, wedding days and holidays.
- **A setup guide** in the panel: the family from Home Assistant's people, the modules you want, and the home's calendars, lists, weather, alarm, speakers, cameras, prices and waste – found automatically, so you mostly confirm.
- **Missions, points and a shop** for the children, with approval by a parent. A shared family tablet can be used by the children.
- **Calendar, meal plan and lists** from your calendar and to-do integrations.
- **Music** for every media player: choose the speaker, control each one, group them, browse and play favourites.
- **Appliances** with live, animated status, in the order you choose.
- **The house:** draw it in the Husbygger – walls, rooms, gardens, doors, windows, garage doors, sensors, cameras, lights, furniture, TVs, speakers, robot vacuums and mowers, cars, chargers, solar and batteries – and see it live under Huset with the alarm, cameras and today's events. Tap a room to open it.
- **Rooms:** a drawing of each room by type, children's rooms by age and style, or your own photo; with the room's lights and devices.
- **Entities:** points (sensor) and today's missions (to-do list) for each child.
- **Actions:** `hverdagsro.add_points` and `hverdagsro.complete_mission`.
- Danish and English.
