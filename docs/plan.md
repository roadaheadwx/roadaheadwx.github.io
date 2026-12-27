# Road Ahead: plan

Draft of December 23, 2026. Stages 1 to 4 are built. Montana and Alaska are held back until they give a written permission (HELD in roads.js), although the text below names them. "Road Ahead" is a working name.

## Decisions by the user

- A new website of its own, not part of Snow Stake or High Route. It uses forecast features of High Route.
- You set a drive as in Google or Apple Maps, and the forecast follows along the road.
- A drive can also be a plan with any start time, as in High Route.
- Its own turn-by-turn navigation, not handed to another app.

## What it does

### Set a drive
- Start (or "where I am"), destination and stops, by search or a tap on the map. Up to two other routes to choose from, compared by time, weather and road problems.
- Leave now, or at any time the forecast reaches (about 10 days). Slider and stops with a stay, as in High Route. Saved drives.

### The forecast along the road
- For the time you are at each place: snow and rain, temperature (ice risk near freezing), wind and gusts, lightning, visibility where there is a source, and weather warnings.
- On the route line, in a list by place and time, and in plots with time and mileage.
- "Best time to leave": the same drive at other start times, side by side.

### Road conditions
- Closures, chain rules, winter conditions, incidents, construction, vehicle restrictions. On the route first, all others on the map.
- Every item has its age, its source and a link. An item on a later drive says it is how the road is now. Construction with dates is checked against the time you pass.
- States without data look different from states without problems.
- A full closure on the route offers a way around.

### Navigation
- Next turn with distance, spoken directions, arrival time, remaining distance, speed limit where known.
- Follows your location; works out a new route when you leave the line.
- Speaks up about what is ahead: "Snow starts in 20 minutes", "Chains required at the pass, 12 miles".
- The forecast moves with your real progress.
- Driver safety: large text, no typing while moving, few alerts, day and night colors.

## Where navigation runs

| | Screen on | Screen off or another app in front |
|---|---|---|
| Android app | Yes | Yes, with a notification while it runs |
| Website, Android or computer | Yes, the page keeps the screen on | No: the browser pauses it |
| Website, iPhone | Yes, the page keeps the screen on | No. It would take an iPhone app |

So the website plans and can navigate with the screen on; dependable navigation is the Android app's. As built, the location and the voice are in the app, and the turn logic stays in the page, which the app keeps running with the screen off. Whether Android really lets it go on for hours has to be seen on a phone; if not, the turn logic moves into the app.

## What it does not do

- **Little live traffic.** Arrival times are for a clear road except where a state measures traffic (see "Live traffic"), and it cannot route around a jam. Traffic data for all roads is a paid service. To be said plainly in the app.
- Not a replacement for signs, closures and officials. A notice once before the first navigation, as on High Route's Route page.
- No truck routes.

## Sources

### Routes
Valhalla with OpenStreetMap roads, on the free server of FOSSGIS. Tried on December 23, 2026:

| Tried | Result |
|---|---|
| Seattle to Spokane, 280 miles | about 1 second |
| Directions | Written and spoken forms, exit signs |
| Other routes | Seattle to Wenatchee: Snoqualmie and Blewett, or Stevens |
| Closed road | With I-90 closed at Snoqualmie it went by Stevens Pass |
| Limits found | An area to avoid is at most 10 km around: close a point of the road, not the whole stretch |
| Speed limits | Known on 98% of one stretch of I-5 and I-90; back roads not checked |

The server allows one request a second, promises nothing, and asks apps to name themselves. Good for building and a small number of users. **Before navigation is offered to the public it needs a server of our own or a paid one**: a driver who takes a wrong turn needs an answer. Costs to be worked out in stage 3.

Search for places: Photon (OpenStreetMap), free with fair use. Street addresses are less complete than Google's.

### Road conditions
| Area | What | Access |
|---|---|---|
| California | Lane closures, chain controls | Open, a page can read it |
| British Columbia | Events | Open, a page can read it |
| Montana | Conditions, events, construction, restrictions | Open, through our job. Terms not found yet |
| Washington | Construction open; passes, alerts, travel times | Free key |
| Idaho | Construction open; winter roads, events | Free key |
| Utah, Colorado, Oregon, Wyoming, Alberta | Conditions and events; to be confirmed for each | Free key |
| Nevada | Events, conditions | No new keys at present: link only |
| About 20 other states | Construction | National work zone list |

Terms of use are read for each source before it is published.

A job collects them, puts them into one form and publishes a file, as Snow Stake does for gauges. Keys stay in the job. GitHub's timer can be late, up to an hour or more: fine for construction and passes, too slow for closures during navigation. For stage 3 a small job elsewhere, every 5 minutes.

### Forecast
From High Route, whose parts for this do not touch the page and can be used as they are: forecast.js, weather.js, trip.js (time at each place along a line), hazard.js in part. High Route plans up to 200 km; drives are longer, so forecast points have to be spaced by driving time.

## Stages

Each is usable on its own.

1. **Map of road conditions**: California, British Columbia, Montana, and construction in Washington and Idaho. Age, source and gaps.
2. **Plan a drive**: search, route, any start time, forecast and road conditions along it, saved drives. Website and simple Android app.
3. **Navigation**: Android app with voice, screen off, new routes. Then the website with the screen on. Needs the route server and real test drives with a passenger.
4. **More states with keys**, best time to leave, warnings ahead by voice, offline drives.

Stage 3 is the largest by far, and the only one where a mistake reaches a person who is driving. Its turn logic is first tested on recorded and simulated drives (missed turns, tunnels, parallel roads, poor location), then on real ones.

## Stage 1 as built

- `roads.js` reads each source into one form; `collect.js` asks all of them (about 3 seconds) and writes `roads.json`; `index.html` and `page.js` show it. To try it: `node collect.js roads.json`, then serve the folder.
- `.github/workflows/site.yml` collects and publishes, asked for every 20 minutes. Not run yet.
- A source that fails keeps its last reports for a day and is then named as missing. A Montana conditions file without any road counts as failed.
- Map: MapLibre with OpenFreeMap, light and dark. A route through a state without reports says so. Wherever no report covers the road, in every state, a route and a commute estimate snow and ice: `lies.along` takes what lies there from `lies.gz` every 5 km and carries it on with the forecast of the drive (`outlook`); only beyond the file's area it asks Open-Meteo for the past weather. Hill shade and smaller roads are not told apart there.
- Chain controls of every kind, also "carry chains" (43 of 45 lay on roads reported snowy or icy), come before the estimate, on the map (`chained` in estimated.js), along a drive and in commutes: there lies snow or ice.
- Places (places.js): gas, food, groceries and hotels come from the `poi` layer of the map's own tiles at zoom 14, which has all of OpenStreetMap's, so they work without a connection where the map was kept along a route. The downloaded states were built without that layer (`--exclude-layers=…poi` in the maps repository): there the page says that it needs a connection. In view: up to 170 tiles (about zoom 11), beyond that one question to Photon. Along a drive: the tiles within 1.2 km of the road, 12 km at a time, until 10 are found, at most 3 in each 10 km. Not Photon for this: its owners allow only very occasional searches, and it was down on 2026-12-24. A name search falls back to the tiles in view.
- Android: the map lies under the status bar (`room` in Main.java gives the page `--up`, `--lt`, `--rt`); full screen (`bare`) hides the panel and the phone's bars.
- Tried on 2026-12-24 and left out: measured snowfall (NOHRSC, as in Snow Stake) in place of the Blend's past snowfall. Against the reports of 12 and 18 UTC where it exists, it marked 213 of 903 clear roads as snowy (Blend: 158) and found 1010 of 1174 snowy or icy ones (Blend: 1031). Taking only the larger amount, only scaling, and other thresholds were no better; SNODAS for the depth at the start made no real difference (164 and 1036). One storm, five states.
- Warnings while driving (`warned` in drive.js), by voice and as a notification about 15 minutes ahead: everything of level 2 or more, and at any level snow, ice, chains, estimated snow on the road, blowing snow and fog (seen less than 1200 m; without a number, where the forecast names fog). Snow with less than 800 m counts as level 2, "low visibility".
- Estimated conditions on the map (dashed, from zoom 5): `liesmake.js` makes `lies.gz` with the site, once an hour, from the hourly files of NOAA's National Blend of Models: the lower 48 with southern Canada, and Alaska, about 260 KB. If NOAA fails or takes over 4 minutes, the last file stays; the page uses it for 6 hours. `lies.js` holds the rule and reads the file. Beyond its area, and from zoom 8, `estimated.js` asks Open-Meteo. The rule (`melt.js`, also for planned routes): in steps of 3 hours over 3 days, snow piles up, melts by 0.027 inch an hour for each degree above freezing, and is worn off by plows and traffic (two thirds in 13 hours on main roads, 72 on tertiary and smaller ones). Plows leave a packed layer of up to 0.3 inch, a tenth of what fell, or all of it where 3 inches lay on the ground at the start; it wears off slowly (two thirds in 96 hours) and else only melts. Sunlight (NOAA's, clouds counted) warms a bare road up to 20 °F above the air, a white one 8 °F, packed snow 14 °F. Snow or ice: 0.06 inch of loose or 0.08 inch of packed snow left on a main road, or 4 inches that would lie there without plows, or rain that freezes; 0.5 inch on a small road, which starts with up to 4 inches of what lay on the ground. The file holds the answer for the open and for the shade of hills; from zoom 11 `shade.js` finds the shade from the terrain (below half of the day's sun), only where it makes a difference. Trees and buildings are not known. Compared with the reports of seven states and provinces on December 24, 2026: 773 of 866 covered roads and 186 of 339 with icy spots found, 247 of 1133 clear ones named too, most of them in Alberta. (Without the packed layer: 673, 63 and 53. One to three days after snow, 469 of 980 roads still had some ice.) Only the times of wear, the packed layer and the limits were fitted, on that one day; the melting numbers are common physics. The numbers for small roads were not compared with road reports, but name about half of the places with chain controls in California; the rule for main roads names none of them. Close up (zoom 11), only roads within about 100 m of a reported road go without an estimate, smaller ones within about 40 m. It was chosen on that one day.

Found in the data:
- DriveBC's start and end times are UTC without saying so.
- DriveBC marks roads as closed that are closed only at set hours: these are "Closed at times".
- Caltrans lists planned closures too. Only those begun and not ended are used, without ramps, rest areas and side streets.
- Washington's file was 9 hours old by its own time while it says it is renewed every hour. The hour may be Pacific time marked as UTC; shown as given.
- The Montana conditions file has no time for each road, only its own.
- Caltrans has no working chain control files for districts 4, 5 and 12.

Terms: Caltrans says public domain in general; DriveBC the Open Government Licence of British Columbia (named in the page); Washington's file CC0; Montana allows copying for personal or informational use, to be clarified before publishing; Idaho's terms not found yet.

## Stages 2 to 4 as built

| File | What |
|---|---|
| `drive.js` | Route, time at each place, forecast and dangers along it, reports on it, other start times |
| `planner.js` | The panel: places, stops, start time, routes, plots, what is on the way, saved drives |
| `nav.js`, `guide.js` | Turn logic, and the screen and voice |
| `back.js` | Without a connection: the way back to the route over the roads in the kept map |
| `kept.js`, `sw.js` | Saved drives, the map kept along a drive, the page without a connection |
| `gather.js` | Asks the sources; used by the collector and by the Android app, which needs no file of ours |
| `android/` | The app, with the page inside. `build.sh` needs only the Android SDK |

Kept for offline: the route and its directions, the map along it (up to 2,600 tiles or 50 MB, 4 at a time, only when asked), forecast, warnings, road reports and speed limits, each with its age. Drives kept get a new forecast and reports while the page is open with a connection. Not possible without a connection: a new search beyond town names, a new route far from the kept one.

Tested with simulated drives, not on a road:
- Seattle to Issaquah with a stop, to arrival. Missed turns with and without a connection. A tunnel, poor location and a road beside the route (turn logic only).
- A real closure (SR-2, California): way around while planning and while driving.
- The way back without a connection against the server's: within 7% at four places.
- The Android app is built, but has not run on a phone or an emulator.

Limits known:
- Live traffic only where a state measures it. Speed limits only where OpenStreetMap has them.
- At 60 mph a missed exit is noticed after about 1,000 feet.
- The best time to leave counts weather only; roads are as reported now.

## More sources, December 23, 2026

- Washington without a key: mountain passes (chains, conditions), alerts, closures with a detour. California: the Highway Patrol's log of crashes and hazards; only kind, place and time are kept. Iowa: winter roads.
- Roadwork and closures from the national list: Arizona, North and South Dakota, Minnesota, Wisconsin, Missouri, Oklahoma, Indiana, Kentucky, Mississippi, Georgia, Florida, Maryland, New Jersey, and New Hampshire, Vermont and Maine. Only numbered and named highways. Left out: Kansas (its certificate is not valid), Hawaii (did not answer), Louisiana (empty), Delaware, single cities.
- Every other 511 site tried now wants a key: see `keys.md`.
- The app for Android asks only for the areas in view, or ahead during a drive.
- Not checked: terms of the Highway Patrol's log, Iowa's service, and the feeds without a license (Idaho, Iowa, Florida, New England).
- Satellite: USGS photos, and close up the NAIP photos of the states on GeoPlatform (1 to 2 feet a pixel, 2021 to 2023, made by the USDA). Not kept offline. Its firewall refuses automated browsers, so it has been seen working only through the USGS copy, which is too slow to use. Canada: Sentinel, 30 feet a pixel.

## States with a key, December 23, 2026

- Read by the collector only (`keyed.js`): Oregon, Utah, Idaho, Colorado, Alberta, Alaska. The keys come from `keys.txt` here, or from the secrets KEY_OREGON and so on of the repository. The collector writes nothing if a key is in its answer.
- In the app for Android these states are gray (Idaho: only roadwork) until the website is published and the app can read its file. That reading is not built yet.
- Oregon and Colorado give only the two ends of a stretch. Oregon: the roads between are in `oregon.json`, made once with the route server for the 102 stretches of that day; a new stretch shows as a dot. Colorado: cut from the lines of its road conditions.
- Left out: Idaho's comments (names and phone numbers of contractors), contacts in the notes, city streets, statewide notices without a place, Utah's mountain passes (the same roads are in its conditions).
- Not checked: the terms of these feeds for publishing.
- Fixed: reports were lost on long drives without a turn, as the route names a road only at a turn. A report along the route now counts by its place, and the names of the roads all along the way are asked for.

## Open

- Name: Road Ahead (GitHub name `roadaheadwx` was free on December 23, 2026). Google Play and trademarks not checked.
- GitHub organization, made by the user, as for the others.
- Keys, signed up for by the user: see `keys.md`.
- Whether to pay for a route server, and how much, before stage 3 is public.

## Stretches, state maps

- `stretch.js` and `miles.json` (only for the collector) turn two ends or two mileposts in California and Washington into the line of the road; the app copies those lines from the website's file. Without two ends a report stays a symbol.
- Maps by state: built by https://github.com/roadaheadwx/maps, each month, as files of its release `maps`.

## Offline regions, Android Auto, sync, December 24, 2026

- `Areas.java` downloads the map and the roads of a state or province (checked by their SHA-256) and reads single tiles from the map. `regions.js` is its window. `roadwork.js` and `roadnet.js` find routes in the roads, across borders of downloaded regions, with stops, closures, turn restrictions and rerouting.
- Compared with the server on 41 drives in Washington, Idaho and California: half of them at least 91% the same way, the times about 10% shorter, no length more than 8% longer where all states of the way were there. Left out: turn restrictions over a way in between, about 15% of all in Washington.
- Android Auto: `CarApp`, `CarMap` (the page on the car's display, `#car`, `car.js`), `CarScreens` (lists and directions as the car wants them). A drive moves between phone and car. Tried with a stand-in for the car in the emulator (`android/trial/`), never in a car. In a car, Android Auto runs apps built with this library only when they come from Google Play (an internal test is enough, without review); its "Unknown sources" setting does not apply to them: https://developer.android.com/training/cars/testing
- Sync: `sync.js` and `syncing.js`, the server is `worker/sync.js` (Cloudflare Worker `roadahead-sync`, D1 database bound as `DB`). The button shows once the server answers.
- Not built: the forecast of a whole state offline.

## Blowing snow

A danger of its own on drives and commutes (drive.js: `blowing`, `drifts`), as it also comes with a clear sky.
- "Blowing snow": the National Weather Service's hourly weather (backup.js: `blowingAt`), asked after the main forecast and only where it freezes. Level 3 where one sees at most a quarter mile, 2 for definite or widespread or up to a mile, else 1. US only, about 7 days.
- "Blowing snow possible": our estimate elsewhere. At least an inch of snow in the last 48 hours that has not thawed or been rained on, and wind 3 mph above what moves it: 17 mph in the cold to 22 near freezing (averages for dry and wet snow, Li and Pomeroy 1997). Level 2 from 10 mph more, never 3. The margins and the inch are our own choice and not compared with reports. It knows neither shelter nor open country, nor old snow.
- Later: High Route's spot forecast and routes. Its backup.js is the same file.

## Electric cars

"Your car: Electric" in the menu of the layers puts fast chargers in the place of gas stations: the button on the map, the stops ahead in guidance and the search. A plug can be chosen. `chargers.js` reads `chargers.json`, made with `chargersmake.js` from the list of the Alternative Fuels Data Center (US and Canada, December 25, 2026; free for any purpose). Only public fast chargers; not whether one is free or broken. To renew the list by itself, the website's job needs a free key of developer.nlr.gov. The file loads only for an electric car, and is then kept for use without a connection.

## Live traffic

Travel times and speeds that states measure on main roads, shown as slow stretches beside the road and counted in drives, guidance and commutes that begin within the hour, for what one reaches within two.
- Every measured stretch is drawn, also those that move (green): with only the slow ones, a quiet day in Utah or Washington looked like no data.
- While gas, food, groceries or hotels are chosen, the panel lists those in view (`#spots` in places.js, the nearest first) in the place of the reports or the drive; opening a drive or a report takes its place.
- Between two sensors up to 5.5 miles apart the speed goes evenly from one to the other (`between`), marked as estimated. Tried on December 25, 2026 by leaving out sensors: 3.5 mph off on average, but it found only 1 of 23 slow sensors, so a jam between two sensors is mostly missed.
- `traffic.js` reads the sources and works out how many times as long as on a clear road each stretch takes; `jams.js` is the layer and asks, every 3 minutes at most, only what is in view or on a drive. `D.plan` puts the delays into `p.sec`; without traffic it is null and all is as before. Only slow stretches change the time.
- Slow from 1.3 times, very slow from 1.75, nearly stopped from 2.5. At a sensor 48 mph and more is no slowdown. Values older than 25 minutes are left out.
- `corridors.json`: the lines of the roads by direction, and which stretch each travel time or sensor stands for. `worker/corridors.js` makes it from saved answers; a stretch whose length or time does not fit its line is left out.
- Iowa (sensors) is asked by the page itself.
- California (Caltrans PeMS, averages of 5 minutes, about 10 minutes old) and Minnesota (MnDOT, every 30 seconds) need no key, but a page may not read them: the server job hands them out at `/ca` and `/mn`. California fills in a value where a sensor is out, around Los Angeles often one number for many stations; by the user's choice these count, marked as estimated, where no working sensor is within a mile.
- Ohio, through the server job (KEY_OHIO, in a header): signs with the miles and minutes to a road, counted from the sign. Its list of travel delays was empty on December 25 and is not used.
- Not open: Wisconsin (travel times; WisDOT must consent in writing), Massachusetts (form), Utah's sensors (account at udot.iteris-pems.com), Texas (agencies only), Nevada (no keys now). No speeds or times: Arizona, Georgia, New York, North Carolina, Louisiana, Connecticut, Ontario.
- Through the server job, on since December 25, 2026: Colorado (travel times), Utah (minutes on signs), Oregon (sensors). `worker/build.sh OUT` writes the file of the Cloudflare Worker `roadahead-traffic`; its secrets are KEY_COLORADO, KEY_UTAH, KEY_OREGON, KEY_WASHINGTON, KEY_OHIO. They are on in `READY` in traffic.js and raise `APP` in sw.js.
- Washington, through the server job (KEY_WASHINGTON): 56 travel times on I-5, I-405, I-90, SR 167, SR 520 and SR 14, in whole minutes. Left out: carpool and express lanes, and times over several roads. Its 1,481 sensors only say wide open to stop and go, not a speed, and are not used. Idaho, Alberta and Alaska publish no speeds or times.
- Terms: Caltrans allows copies. The pages of the others that could be read state no rule for this data.
- A second source for other roads could be asked only where `T.of` and `measured` have nothing fresh.

## Cameras (December 2026)

- `camsmake.js`, in the job of the site, asks 11 agencies for their lists at most every 12 hours and writes `cams.json`: place, name and the address of each picture. A list that fails stays for up to 14 days. Keys: Oregon, Utah, Idaho, Alberta, Ohio (`KEY_OHIO`); the others need none.
- `cams.js`: a layer (off at first) from zoom 7, a card with the picture, asked for again every minute while open, and the cameras within 150 m of a planned route. Not shown during navigation.
- No picture is copied or kept: the reader's browser gets it from the agency. A new host must be in `HOSTS` (camsmake.js) and in `img-src` (index.html); tests/cams.js compares them.
- Terms: Ohio's API is free with a key, "as is"; Caltrans says public domain in general; British Columbia's camera page names its Open Government Licence. The others state no rule for the pictures that could be found.
- Not in it: Colorado (its interface has no cameras), Missouri and Maryland (video only), Montana (waits for permission), Alaska, New Mexico, Wyoming, Arizona.

## Google Play (December 2026)

For an internal test, which Android Auto needs in a real car. The job `play` of android.yml makes `RoadAhead.aab` (artifact `google-play`), signed with an upload key of its own (secrets `PLAY_KEY`, `PLAY_KEY_PASSWORD`; there is no other copy, and Google can replace a lost upload key): Google signs what it hands out. So the app of Google Play and the one from GitHub cannot replace each other; one has to be uninstalled first. Version codes are the job's run numbers in both. The app is made for Android 16 (36), which Google Play wants since August 31, 2026; it still handles Back in the old way (`enableOnBackInvokedCallback`).

The first try in a car (December 26) ended with "not responding": build.sh left out `car-app-api.level`, a file beside the classes of the car library, so no car ever got an answer. `android/trial/` had not shown it, because it calls the screens directly. Since then `android/host.sh` opens the release build by its service from another process, as Android Auto does, and goes through a trip up to the directions.

The second try (December 26) opened, but without the base map. The map library asks only once for the style's sources and for each tile, and sw.js gave up on them after 6 and 15 seconds: one failed answer left the map empty for good while the reports were drawn. Now page.js asks again (from 3 up to 20 seconds apart), sw.js waits for slow answers and keeps the last style, and `android/host.sh` tries a dead zone.

During a drive the map lies tilted, or straight from above with the way ahead or the north at the top (`kept.look`; one button on the phone and one in the car). Saved drives can be renamed and are found by their name in both searches. Android Auto locks the keyboard while it takes the car to be moving, which an app cannot change; the car's search therefore opens with the saved drives and the last places. Saved places (the star beside a chosen place) are in localStorage under `roadahead-places`, apart from the settings, because in the app the phone and the car each have a page that writes its settings whole. They are not synced between devices yet.
