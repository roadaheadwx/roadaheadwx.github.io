// A drive: its route, the forecast for the time one is at each place, and the road reports on it. Nothing here touches the page. Places are [lon, lat], distances meters, times ms
"use strict";
(root => {
const HOUR = 36e5, MILE = 1609.344, RAD = Math.PI / 180, SERVER = "https://valhalla1.openstreetmap.de/";
const meters = (a, b) => { const x = (b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * RAD), y = b[1] - a[1]; return Math.hypot(x, y) * RAD * 6371008.8 }, bearing = (a, b) => (Math.atan2((b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * RAD), b[1] - a[1]) / RAD + 360) % 360, turned = (a, b) => Math.abs((b - a + 540) % 360 - 180);
function decode(s) { const out = []; let i = 0, y = 0, x = 0; const one = () => { let b = 0, n = 0, c; do { c = s.charCodeAt(i++) - 63; b |= (c & 31) << n; n += 5 } while (c >= 32); return b & 1 ? ~(b >> 1) : b >> 1 }; while (i < s.length) { y += one(); x += one(); out.push([x / 1e6, y / 1e6]) } return out }
function encode(line) { let s = "", y = 0, x = 0; const put = d => { d = d < 0 ? ~(d << 1) : d << 1; while (d >= 32) { s += String.fromCharCode((32 | d & 31) + 63); d >>= 5 } s += String.fromCharCode(d + 63) }; for (const p of line) { const b = Math.round(p[1] * 1e6), a = Math.round(p[0] * 1e6); put(b - y); put(a - x); y = b; x = a } return s }

// ---- The route
/** The question for the route server. places: [{ lon, lat, via: only to pass, road: its class or better, reach: meters }, …]; avoid: places [lon, lat] on roads that must not be used; highways: large roads first and no dirt roads, or "any": those too */
const question = (places, { avoid = [], others = 2, heading = null, highways = false } = {}) => ({ locations: places.map((p, i) => ({ lat: p.lat, lon: p.lon, ...(p.via ? { type: "via", radius: p.reach ?? 30, ...(p.road ? { search_filter: { min_road_class: p.road } } : {}) } : { type: "break" }), ...(i === 0 && heading !== null ? { heading: Math.round(heading), heading_tolerance: 60 } : {}) })), costing: "auto", ...(highways ? { costing_options: { auto: { use_highways: 1, use_living_streets: 0, ...(highways === "any" ? {} : { use_tracks: 0, exclude_unpaved: true }) } } } : {}), units: "miles", language: "en-US", ...(others && places.length === 2 ? { alternates: others } : {}), ...(avoid.length ? { exclude_polygons: avoid.slice(0, 24).map(([x, y]) => { const h = 50 / 111200, w = h / Math.cos(y * RAD); return [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h], [x - w, y - h]] }) } : {}) });
const roadName = s => String(s).replace(/^(I|US|SR|CA|WA|ID|MT|OR|NV|UT|BC) (?=\d)/, "$1-");
function read(trip) {   // one answer of the server
  const shape = [], cum = [], sec = [], turns = [], ends = [];
  for (const leg of trip.legs) {
    const line = decode(leg.shape), base = shape.length ? shape.length - 1 : 0; line.forEach((p, i) => { if (i || !shape.length) { cum.push(shape.length ? cum.at(-1) + meters(shape.at(-1), p) : 0); shape.push(p); sec.push(0) } });
    for (const m of leg.maneuvers) {
      const a = base + m.begin_shape_index, b = base + m.end_shape_index, span = cum[b] - cum[a]; for (let i = a + 1; i <= b; i++) sec[i] = sec[a] + m.time * (span ? (cum[i] - cum[a]) / span : 1);
      turns.push({ i: a, d: cum[a], type: m.type, text: m.instruction, soon: m.verbal_transition_alert_instruction ?? m.instruction, now: (m.verbal_pre_transition_instruction ?? m.instruction).replace(/(Then(?:, in [\w. -]+,)? )([A-Z])/g, (_, a, b) => a + b.toLowerCase()), after: m.verbal_post_transition_instruction ?? "", streets: (m.street_names ?? []).map(roadName), exit: m.sign?.exit_number_elements?.[0]?.text ?? "", to: (m.sign?.exit_toward_elements ?? []).slice(0, 2).map(e => e.text).join(", ") });
    }
    ends.push(cum.at(-1));
  }
  const by = new Map(); turns.forEach((t, k) => { const n = t.streets[0]?.replace(/ (North|South|East|West)$/, ""), l = (turns[k + 1]?.d ?? cum.at(-1)) - t.d; if (n) by.set(n, (by.get(n) ?? 0) + l) }); const main = [...by].sort((a, b) => b[1] - a[1]).filter(([, l], i) => i === 0 || l > cum.at(-1) * .08).slice(0, 3), order = turns.map(t => t.streets[0]?.replace(/ (North|South|East|West)$/, ""));
  return { shape, cum, sec, turns, ends, length: cum.at(-1), time: sec.at(-1), ...(trip.limits && { limits: trip.limits, names: trip.roads, local: true }), title: main.map(m => m[0]).sort((a, b) => order.indexOf(a) - order.indexOf(b)).join(", ") || "Local roads" };
}
/** Where a route comes closest to a place, between two distances along it */
function closest(r, lon, lat, a = 0, b = r.length) {
  const kx = Math.cos(lat * RAD) * 111320, ky = 111200; let best = { d: a, m: Infinity };
  for (let i = 0; i < r.shape.length - 1; i++) { if (r.cum[i + 1] < a || r.cum[i] > b) continue; const [x0, y0] = r.shape[i], [x1, y1] = r.shape[i + 1], ax = (x0 - lon) * kx, ay = (y0 - lat) * ky, dx = (x1 - x0) * kx, dy = (y1 - y0) * ky, n = dx * dx + dy * dy, f = n ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n)) : 0, m = Math.hypot(ax + f * dx, ay + f * dy); if (m < best.m - .01) best = { d: Math.max(a, Math.min(b, r.cum[i] + f * (r.cum[i + 1] - r.cum[i]))), m } }
  return best;
}
/** The server gives no leg for a place that is only passed: its spot on the route goes into ends, so that ends always goes with places.slice(1) */
function passing(r, places = []) { if (!places.some(p => p.via)) return r; const ends = [...r.ends], all = []; let at = 0; for (const p of places.slice(1)) { if (!p.via) at = ends.shift() ?? r.length; else at = closest(r, p.lon, p.lat, at, ends[0] ?? r.length).d; all.push(at) } r.ends = all; return r }
const readAll = (a, places) => [a.trip, ...(a.alternates ?? []).map(b => b.trip)].map(t => passing(read(t), places));
const seek = (list, v) => { let a = 0, b = list.length - 1; while (b - a > 1) { const m = a + b >> 1; list[m] <= v ? a = m : b = m } return a };
function spot(r, d) { const i = seek(r.cum, d), n = r.cum[i + 1] - r.cum[i], f = n ? Math.min(1, Math.max(0, (d - r.cum[i]) / n)) : 0, a = r.shape[i], b = r.shape[i + 1]; return { i, lon: a[0] + f * (b[0] - a[0]), lat: a[1] + f * (b[1] - a[1]), sec: r.sec[i] + f * (r.sec[i + 1] - r.sec[i]), way: bearing(a, b) } }
const part = (r, a, b) => { const s = spot(r, a), e = spot(r, b); return [[s.lon, s.lat], ...r.shape.slice(s.i + 1, e.i + 1), [e.lon, e.lat]] };

// ---- The plan: when one is where. stays: minutes at each stop between start and end
/** With the traffic of now, where it is measured (traffic.js, jams.js): p.sec, the seconds to each point of the route */
function retime(r, p) { const sec = root.traffic?.timed(r, root.traffic.of?.(r), p.start, p.stops) ?? null; return { start: p.start, stops: p.stops, sec, end: p.start + (r.time + (sec ? sec.at(-1) - r.sec.at(-1) : 0)) * 1000 + p.stops.reduce((s, q) => s + q.stay, 0) } }
const plan = (r, start, stays = []) => retime(r, { start, stops: r.ends.slice(0, -1).map((d, i) => ({ d, stay: (stays[i] ?? 0) * 6e4 })) });
/** Seconds of driving from the start to a place on the route */
function secs(r, p, d) { if (!p.sec) return spot(r, d).sec; const i = seek(r.cum, d), n = r.cum[i + 1] - r.cum[i]; return p.sec[i] + (n ? Math.min(1, Math.max(0, (d - r.cum[i]) / n)) : 0) * (p.sec[i + 1] - p.sec[i]) }
const timeAt = (r, p, d) => p.start + secs(r, p, d) * 1000 + p.stops.reduce((s, q) => s + (d > q.d + 1 ? q.stay : 0), 0);
function placeAt(r, p, t) { let left = t - p.start; if (left <= 0) return 0; for (const q of p.stops) { const at = secs(r, p, q.d) * 1000; if (left <= at) break; if (left <= at + q.stay) return q.d; left -= q.stay } const sec = p.sec ?? r.sec, i = seek(sec, left / 1000), n = sec[i + 1] - sec[i]; return Math.min(r.length, r.cum[i] + (n ? Math.min(1, (left / 1000 - sec[i]) / n) : 0) * (r.cum[i + 1] - r.cum[i])) }

// ---- The forecast: some places on the way, more where the road climbs, then what it is like when one is there
/** The same trip in Google Maps, with the traffic there: from where one is if the drive begins there. It chooses the way itself, by the stops and the points that the route was pulled to */
const google = places => { const at = p => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`, mid = places.slice(1, -1).map(at).join("|"); return "https://www.google.com/maps/dir/?" + new URLSearchParams({ api: 1, ...(places[0].me ? {} : { origin: at(places[0]) }), destination: at(places.at(-1)), ...(mid ? { waypoints: mid } : {}), travelmode: "driving" }) };
/** Heights every so often: the question, and the list for trip.places */
const heightGap = r => Math.max(400, r.length / 900); const heightList = r => { const g = heightGap(r), out = []; for (let d = 0; d < r.length; d += g) out.push(d); out.push(r.length); return out.map(d => { const s = spot(r, d); return { lat: s.lat, lon: s.lon, d, h: null } }) };
const heightAsk = list => ({ shape: list.map(p => ({ lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5) })) });
const heights = (list, answer) => list.map((p, i) => ({ ...p, h: Number.isFinite(answer?.height?.[i]) ? answer.height[i] : null }));
const forecastAt = places => root.forecast.along(places).replace("hourly=", "hourly=visibility%2C");
function readForecast(answer, places, now) { const list = Array.isArray(answer) ? answer : [answer]; return places.map((p, i) => { const a = list[i], s = root.forecast.readSpot(a, now), v = a.hourly.visibility_best_match ?? a.hourly.visibility, see = new Map(a.hourly.time.map((t, k) => [t * 1000, v?.[k] ?? null])); s.hours.forEach(h => h.vis = see.get(h.t) ?? null); return { ...p, hours: s.hours, ...(a.nws && { nws: true }), ...(a.blow && { blow: a.blow }) } }) }
// Where no one reports what lies on the road: an estimate from the weather of the last three days, of a road in the open that is plowed (melt.js)
const pastAsk = places => "https://api.open-meteo.com/v1/forecast?" + new URLSearchParams({ latitude: places.map(p => p.lat.toFixed(4)).join(), longitude: places.map(p => p.lon.toFixed(4)).join(), ...(places.every(p => Number.isFinite(p.h)) ? { elevation: places.map(p => Math.round(p.h)).join() } : {}), hourly: "temperature_2m,precipitation,snowfall,snow_depth,shortwave_radiation", past_days: 3, forecast_days: 10, timeformat: "unixtime", temperature_unit: "fahrenheit" });
const readPast = (answer, places) => { const list = Array.isArray(answer) ? answer : [answer]; return places.map((p, i) => { const h = list[i].hourly; return { d: p.d, t: h.time[0] * 1000, temp: h.temperature_2m, water: h.precipitation, snow: h.snowfall, deep: h.snow_depth, sun: h.shortwave_radiation } }) };
/** "Snow or ice", "Wet", "" for neither, or null where the weather is not known */
function estimate(past, d, t) {
  if (!past?.length) return null; const p = nearest(past, d), n = Math.round((t - p.t) / HOUR); if (p.codes) return ["", "Wet", "Snow or ice"][p.codes[Math.max(0, n)]] ?? null; if (n < 24 || !Number.isFinite(p.temp[n])) return null; const from = Math.max(0, n - root.melt.DAYS * 24 + 1), s = root.melt.start((p.deep[from] ?? 0) * 39.4), wet = l => (l[n] ?? 0) + (l[n - 1] ?? 0) + (l[n - 2] ?? 0);
  for (let i = from; i <= n; i++) if (Number.isFinite(p.temp[i])) root.melt.after(s, { hours: 1, temp: p.temp[i], sun: p.sun?.[i] ?? 0, snow: (p.snow[i] ?? 0) / 2.54, rain: (p.water[i] ?? 0) / 25.4 }); return ["", "Wet", "Snow or ice"][root.melt.lies(s, p.temp[n], wet(p.water) / 25.4)[0]];
}

// ---- Blowing snow, a danger of its own that also comes with a clear sky. Where the National Weather Service forecasts, its word; elsewhere an estimate, which knows neither shelter nor open country
const CALM = 17, WET = 22;   // mph of wind that on average moves dry and wet snow (Li and Pomeroy 1997: 7.7 and 9.9 m/s)
const lifts = temp => CALM + (WET - CALM) * Math.min(1, Math.max(0, (temp - 20) / 12));
/** { level, words } or null. Snow of the last two days that has neither thawed nor been rained on, and wind enough to lift it into the view */
function blowing(p, t, w) {
  const b = p.blow; if (b && t < b.until) { const m = b.list.filter(q => t >= q[0] && t < q[1]).reduce((a, q) => !a || q[2] > a[2] ? q : a, null); return m && { level: m[2], words: !m[3] ? "Blowing snow possible" : m[4] !== null && m[4] <= 1610 ? "Blowing snow, low visibility" : "Blowing snow" } }
  if (w.wind === null || w.temp === null || w.temp > 33) return null; const over = w.wind - lifts(w.temp); if (over < 3) return null;
  const n = Math.round((Math.ceil(t / HOUR) * HOUR - p.hours[0].t) / HOUR), at = k => p.hours[k] ?? (p.before && k < 0 ? p.before[p.before.length + k] : null); let loose = 0; for (let k = n - 47; k <= n; k++) { const h = at(k); if (!h) continue; if (h.temp > 33 || h.water - h.snow / .7 >= .3) loose = 0; else loose += h.snow ?? 0 } return loose >= 2.5 ? { level: over >= 13 ? 2 : 1, words: "Blowing snow possible" } : null;
}
/** Brings what blowing() needs, after the forecast itself: r.all gets it in place. Asked only where it freezes, and the snow before now only where the wind could move it and no one else says */
async function drifts(r, ask) {
  const all = r.all; if (!all) return false; const cold = all.filter(p => !p.blow && p.hours.some(h => h.temp !== null && h.temp <= 34)); if (!cold.length) return false; (await root.backup.blowingAt(cold, ask)).forEach((b, i) => { if (b) cold[i].blow = b });
  const windy = cold.filter(p => !p.blow && p.hours.slice(0, 48).some(h => h.temp !== null && h.temp <= 33 && (h.wind ?? 0) * 1.15078 >= lifts(h.temp) + 3)); if (windy.length) try { const got = readPast(await ask(pastAsk(windy.map(({ d, lat, lon, h }) => ({ d, lat, lon, h }))).replace("forecast_days=10", "forecast_days=1")), windy); windy.forEach((p, i) => { const q = got[i], n = Math.round((p.hours[0].t - q.t) / HOUR); p.before = Array.from({ length: Math.max(0, Math.min(48, n)) }, (_, k) => n - Math.min(48, n) + k).map(k => ({ temp: q.temp[k], water: q.water[k] ?? 0, snow: q.snow[k] ?? 0 })) }) } catch {} return true;
}
const gapOf = r => r.length / Math.min(14, Math.max(4, Math.round(r.length / 4e4)));   // meters between the places asked for warnings
const nearest = (all, d) => all.reduce((a, b) => Math.abs(b.d - d) < Math.abs(a.d - d) ? b : a);
function weather(all, d, t) {
  const w = root.trip.weather(all, d, t); if (!w) return null; const p = nearest(all, d), n = Math.round((Math.ceil(t / HOUR) * HOUR - p.hours[0].t) / HOUR); let wet = 0; for (let k = 0; k < 6; k++) wet += p.hours[n - k]?.water ?? 0;
  const out = { ...w, vis: p.hours[Math.max(0, Math.min(p.hours.length - 1, Math.round((t - p.hours[0].t) / HOUR)))].vis, wet, gust: w.gust === null ? null : w.gust * 1.15078, wind: w.wind === null ? null : w.wind * 1.15078 }; out.blow = blowing(p, t, out); return out;   // knots to miles per hour
}
/** What makes driving harder: [kind, level 1 to 3, words] */
function dangers(w) {
  const out = [], inch = w.snow / 2.54; if (w.kind === 3 && w.water >= .05) out.push(["ice", 3, "Freezing rain"]); else if (w.temp !== null && w.temp <= 34 && w.wet >= .3 && !(w.kind === 2 && inch >= .02)) out.push(["ice", w.temp <= 31 ? 2 : 1, "Ice possible"]);
  if (w.kind !== 3 && inch >= .02) out.push(["snow", inch >= .75 ? 3 : inch >= .2 ? 2 : 1, w.kind === 1 ? "Rain and snow" : inch >= .75 ? "Heavy snow" : inch >= .2 ? "Snow" : "Light snow"]); else if (w.kind === 0 && w.water >= 4) out.push(["rain", w.water >= 8 ? 2 : 1, w.water >= 8 ? "Very heavy rain" : "Heavy rain"]);
  if (w.gust !== null && w.gust >= 40) out.push(["wind", w.gust >= 70 ? 3 : w.gust >= 55 ? 2 : 1, `Gusts to ${Math.round(root.units.wind(w.gust) / 5) * 5} ${root.units.blow}`]); if (w.blow) out.push(["blow", w.blow.level, w.blow.words]);
  const see = w.vis ?? ([45, 48].includes(w.code) ? 1000 : Infinity), snow = out.find(o => o[0] === "snow"); if (snow && see < 800) { snow[1] = Math.max(2, snow[1]); snow[2] += ", low visibility" }
  if (see < 1200 && !w.blow && !snow) out.push(["fog", see < 300 ? 2 : 1, see < 300 ? "Dense fog" : "Fog"]);
  if (w.code >= 95 || w.storm >= 40) out.push(["storm", w.storm >= 60 || w.code >= 96 ? 2 : 1, "Thunderstorms"]); return out;
}
/** Every few minutes of the drive: { t, d, w, bad }; w is null where the forecast ends */
function steps(r, p, all) { const n = Math.min(240, Math.max(12, Math.ceil((p.end - p.start) / 3e5))), out = []; for (let i = 0; i <= n; i++) { const t = p.start + (p.end - p.start) * i / n, d = placeAt(r, p, t), w = weather(all, d, t); out.push({ t, d, w, bad: w ? dangers(w) : [] }) } return out }
function spells(list, r) {   // the same danger without a longer break is one
  const open = new Map(), out = [], gap = Math.max(12 * 6e4, 2.5 * (list[1]?.t - list[0]?.t || 0)); for (const s of list) for (const [kind, level, words] of s.bad) { let q = open.get(kind); if (q && s.t - q.to > gap) q = null; if (!q) { q = { kind, level, words, from: s.t, to: s.t, a: s.d, b: s.d }; open.set(kind, q); out.push(q) } q.to = s.t; q.b = s.d; if (level > q.level || kind === "wind" && parseInt(words.slice(9)) > parseInt(q.words.slice(9))) { q.level = Math.max(level, q.level); q.words = words } }
  const half = (list[1]?.t - list[0]?.t || 0) / 2; for (const q of out) if (q.from === q.to) { q.from -= half; q.to += half; const d = 800; q.a = Math.max(0, q.a - d); q.b = Math.min(r.length, q.b + d) } return out.sort((a, b) => a.from - b.from);
}

// ---- Road reports on the route
const NUMBER = /^(?:I|US|SR|SH|S|A[BKZ]|BC|C[AO]|FL|GA|I[ADN]|KY|M[DNOST]|N[DHJ]|O[KR]|SD|UT|VT|W[AI]|HWY|HIGHWAY|INTERSTATE|TRANS-CANADA HIGHWAY)?[- ]?0*(\d+[A-Z]{0,2})\b/i, number = s => NUMBER.exec(String(s ?? "").trim())?.[1]?.toUpperCase() ?? null, plainName = s => String(s ?? "").toLowerCase().replace(/\b(north|south|east|west|n|s|e|w|street|st|road|rd|avenue|ave|drive|dr|highway|hwy|boulevard|blvd|lane|ln)\b\.?/g, "").replace(/[^a-z0-9]/g, "");
function index(r) {   // the route in squares of about a kilometer, to find what is near
  const grid = new Map(), put = (x, y, i) => { const k = x + "/" + y, l = grid.get(k); l ? l.at(-1) !== i && l.push(i) : grid.set(k, [i]) }; for (let i = 0; i < r.shape.length - 1; i++) { const a = r.shape[i], b = r.shape[i + 1], n = Math.ceil(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) * 100) + 1; for (let k = 0; k <= n; k++) put(Math.floor((a[0] + (b[0] - a[0]) * k / n) * 100), Math.floor((a[1] + (b[1] - a[1]) * k / n) * 100), i) }
  return (p, most) => { let best = null; const x = Math.floor(p[0] * 100), y = Math.floor(p[1] * 100), c = Math.cos(p[1] * RAD); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const i of grid.get(x + u + "/" + (y + v)) ?? []) { const a = r.shape[i], b = r.shape[i + 1], ux = (b[0] - a[0]) * c, uy = b[1] - a[1], px = (p[0] - a[0]) * c, py = p[1] - a[1], n = ux * ux + uy * uy, f = n ? Math.min(1, Math.max(0, (px * ux + py * uy) / n)) : 0, off = Math.hypot(px - f * ux, py - f * uy) * RAD * 6371008.8; if (off <= most && (!best || off < best.off)) best = { i, off, d: r.cum[i] + f * (r.cum[i + 1] - r.cum[i]) } } return best };
}
const FACES = { northbound: 0, eastbound: 90, southbound: 180, westbound: 270 };
function streetsAt(r, d) { const out = []; for (let k = 0; k < r.turns.length; k++) { const t = r.turns[k], end = r.turns[k + 1]?.d ?? r.length; if (end >= d - 400 && t.d <= d + 400) out.push(...t.streets) } for (const [a, b, n] of r.names ?? []) if (b >= d - 60 && a <= d + 60) out.push(...n); return out }
/** The route names a road only at a turn. Long after it, and without the names of the way (r.names), the name there is not known */
const nameless = (r, d) => !r.names && r.turns.some((t, k) => t.d < d - 8000 && (r.turns[k + 1]?.d ?? r.length) > d);
/** [{ r: the report, a, b: from where to where on the route }]. A report beside the route counts only if it is of the same road */
function onRoute(r, reports, near = index(r)) {
  const out = []; for (const q of reports) {
    let a, b, most, along = false; if (q.l) { let on = 0, all = 0, last = null; a = Infinity; b = -1; for (const line of q.l) for (let i = 1; i < line.length; i++) { const n = Math.max(1, Math.ceil(meters(line[i - 1], line[i]) / 150)), len = meters(line[i - 1], line[i]) / n; for (let k = 0; k <= n; k++) { const f = k / n, h = near([line[i - 1][0] + f * (line[i][0] - line[i - 1][0]), line[i - 1][1] + f * (line[i][1] - line[i - 1][1])], 110); all += k ? len : 0; if (h) { on += k ? len : 0; a = Math.min(a, h.d); b = Math.max(b, h.d) } } } if (b < 0 || b - a < Math.min(350, all * .5) || on < Math.min(500, all * .5)) continue; most = 110; along = on >= 1500 }   // a road that only crosses is not on it
    else { const h = near(q.p, 350); if (!h) continue; a = b = h.d; most = h.off }
    const names = streetsAt(r, (a + b) / 2), num = q.file ? null : number(q.road); if (num) { if (!along && !names.some(n => number(n) === num) && !(most <= 30 && (!names.length || nameless(r, a)))) continue } else if (q.p) { const name = plainName(q.road); if (!(name && names.some(n => plainName(n) === name)) && most > 25) continue }
    const face = /\b(north|east|south|west)bound\b/i.exec(q.text)?.[0].toLowerCase(), both = /both directions/i.test(q.text) || (q.text.match(/\b(north|east|south|west)bound\b/gi) ?? []).length > 1; if (face && !both && q.p) { const e = Math.min(r.length, a + 1500), s = Math.max(0, a - 1500), x = spot(r, s), y = spot(r, e); if (turned(bearing([x.lon, x.lat], [y.lon, y.lat]), FACES[face]) > 125) continue }   // of the other side of the road
    out.push({ r: q, a, b });
  } return out.sort((x, y) => x.a - y.a);
}
/** Whether a report counts when one passes: "yes", "now" (it is so now, but the drive is later), or "no" */
function counts(m, r, p, now = Date.now()) { const t = timeAt(r, p, m.a), u = timeAt(r, p, m.b); if (m.r.from !== null && u < m.r.from || m.r.until !== null && t >= m.r.until) return "no"; return m.r.until !== null || t - now < 3 * HOUR ? "yes" : "now" }
const blocks = m => m.r.kind === "closed"; const avoidAt = (r, m) => (m.b - m.a > 1500 ? [.2, .5, .8].map(f => m.a + f * (m.b - m.a)) : [(m.a + m.b) / 2]).map(d => { const s = spot(r, d); return [s.lon, s.lat] });

// ---- Weather warnings at some places: which count for the time one is there
/** Is the car inside the area of a warning while it is in effect? Asked was every so many meters: each place speaks for the way around it */
const warnedAt = (w, d, t, gap) => (w.from === null || t >= w.from) && (w.until === null || t <= w.until) && w.at.some(a => Math.abs(a - d) <= (w.gap ?? gap) / 2 + 1);
/** What to say of a drive: a warning that holds now wherever the road passes through it (over: it ends before one is there); a watch, or anything else, where one is inside while it holds */
function warningsOn(list, r, p, now = Date.now()) {
  return list.flatMap(w => { const on = w.at.filter(d => { const t = timeAt(r, p, d); return (w.from === null || t >= w.from) && (w.until === null || t <= w.until) }), active = w.sort === "warning" && (w.from === null || w.from <= now) && (w.until === null || w.until > now), at = on.length ? on : active ? w.at : []; return at.length ? [{ ...w, a: Math.min(...at), b: Math.max(...at), over: !on.length }] : [] });
}

/** How hard the weather makes a start at each time: { start, end, level: the worst, minutes: in level 2 or worse, score }. null: the forecast ends before the arrival */
function starts(r, stays, all, times) { return times.map(t => { const p = plan(r, t, stays), s = steps(r, p, all); if (!s.at(-1).w || !s[0].w) return null; const each = (p.end - p.start) / (s.length - 1) / 6e4; let score = 0, level = 0, minutes = 0, words = ""; for (const q of s) { const top = q.bad.reduce((m, b) => b[1] > m[1] ? b : m, ["", 0, ""]); if (top[1] > level) { level = top[1]; words = top[2] } score += [0, 1, 5, 20][top[1]] * each; if (top[1] >= 2) minutes += each } return { start: t, end: p.end, level, minutes: Math.round(minutes), score, words } }) }

/** What the driver is told of on the way: what is serious, and all that hides the road or lies on it */
const warned = list => list.filter(q => q.level >= 2 || ["ice", "snow", "blow", "fog", "chains", "surface"].includes(q.kind)), called = q => q.kind === "fog" ? `${q.title}, low visibility` : q.guess ? "Snow or ice possible on the road" : q.title;
/** Whether a text, typed or spoken, means the drive with this name: each word begins one of the name, or the whole name is in the text */
const named = (name, text) => { const w = v => v.normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean), a = w(name), b = w(text ?? ""); return b.every(q => a.some(n => n.startsWith(q))) || a.length > 0 && a.every(n => b.includes(n)) };
root.drive = { named, warned, called, HOUR, MILE, SERVER, meters, bearing, turned, decode, encode, question, google, read, readAll, closest, spot, part, plan, retime, secs, timeAt, placeAt, heightList, heightAsk, heights, forecastAt, readForecast, pastAsk, readPast, estimate, weather, dangers, blowing, drifts, steps, spells, index, onRoute, counts, blocks, avoidAt, warningsOn, warnedAt, gapOf, starts, number, roadName, seek };
})(globalThis);
