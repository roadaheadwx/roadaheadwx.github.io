// The sources that want a key: read only by collect.js, never by the page or the app, where anyone could see the key.
// A key stands in an address as {NAME}; collect.js puts it in when it asks, so it is in no file and in no message
"use strict";
(root => {
const R = root.roads, { SOURCES, plain, shape, footing, merged, highways, NUMBERED } = R, SOON = 10 * 864e5;
const high = s => s ? s[0].toUpperCase() + s.slice(1) : s, secs = v => +v > 0 ? +v * 1000 : null, flat = v => (Array.isArray(v) ? v : v ? [v] : []).map(s => plain(s)).filter(Boolean);
const quiet = s => plain(s).replace(/\[[^\]]*\]\([^)]*\)/g, "").replace(/(project )?contact: ?\S+@\S+|\S+@\S+\.\w+/gi, "").replace(/\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/g, "").replace(/\s+/g, " ").trim();   // no phone numbers and addresses of crews
const worst = list => Math.max(-1, ...list.filter(s => !/^plowed snow$/i.test(s)).map(footing));   // each by itself: black ice stays black ice where there are icy patches too
const spaced = s => high(plain(s).replace(/([a-z])(?=[A-Z])/g, "$1 ").toLowerCase());
/** Google's encoded line */
function decoded(s) { const out = []; let i = 0, y = 0, x = 0; const next = () => { let r = 0, k = 0, c; do { c = s.charCodeAt(i++) - 63; r |= (c & 31) << k; k += 5 } while (c >= 32 && i < s.length); return r & 1 ? ~(r >> 1) : r >> 1 }; while (i < s.length) { y += next(); x += next(); out.push([x / 1e5, y / 1e5]) } return out }
const line = s => s ? shape({ type: "LineString", coordinates: decoded(s) }) : null, point = (x, y) => shape({ type: "Point", coordinates: [x, y] });
const listed = v => { if (!Array.isArray(v)) throw Error("not a list"); return v };
const RULE = /\b(chains?|traction (tires|law)|snow tires)\b/i;
/** A chain rule in the words of the state: 3 on every vehicle, 2 with exceptions, 1 snow tires will do or only advised */
const rule = s => !RULE.test(s) ? 0 : /required|law/i.test(s) && /chains/i.test(s) && !/traction tires|snow tires|recommend|advis|carry/i.test(s) ? /except/i.test(s) ? 2 : 3 : 1;

// ---- The 511 sites of one maker: Utah, Idaho, Alberta, Alaska
function events(src) {
  return (file, _, now) => merged(listed(file).flatMap(e => {
    const text = quiet(e.Description), from = secs(e.StartDate), until = secs(e.PlannedEndDate), kindOf = `${e.EventType} ${e.EventSubType}`, g = line(e.EncodedPolyline) ?? point(e.Longitude, e.Latitude); if (!g || until !== null && until <= now || from !== null && from > now + SOON) return [];
    const ramp = /\b(ramps?|rest area)\b/i.test(text), narrow = /one.{0,3}lane alt/i.test(text), season = /seasonal ?road ?closure/i.test(kindOf + text), times = flat(e.RecurrenceSchedules).length > 0 && !/active all day/i.test(text), shut = (e.IsFullClosure || /\broad closed\b/i.test(text) && !narrow) && !ramp, limit = /weight restriction/i.test(e.EventSubType), closed = shut && !times && !limit, work = shut && times || e.EventType === "roadwork" || ramp && e.IsFullClosure, kind = closed ? "closed" : limit ? "limit" : work ? "work" : "incident", road = plain(e.RoadwayName).split(/,(?=\S)/)[0];
    if (kind === "work" && !NUMBERED.test(road)) return [];
    return [{ id: `${src.toLowerCase()}-e${e.ID}`, src, kind, level: kind === "work" && (shut || !ramp && /\blanes? (is |are )?(closed|closure)|one.{0,3}lane|alternat|flagg/i.test(text)) ? 2 : 1, road, title: closed ? /\bFry\b/.test(text) ? "Ferry not running" : season ? "Closed for the season" : "Road closed" : limit ? "Vehicle limits" : shut && times ? "Closed at times" : work ? ramp && e.IsFullClosure ? "Ramp closed" : "Roadwork" : /general/i.test(e.EventSubType) ? "Notice" : /advisory|closure/i.test(e.EventSubType) ? "Travel advisory" : spaced(e.EventSubType).replace("Roughroad", "Rough road") || "Incident", text, at: secs(e.LastUpdated), from, until, ...g }];
  }));
}
const AB = { "Bare Dry": "Bare and dry", "Bare Wet": "Bare and wet", "Ptly Cvd Snw": "Partly covered with snow", "Cvd Snw": "Covered with snow", "Ptly Cvd Ice": "Partly covered with ice", "Cvd Ice": "Covered with ice", "Travel Not Recommended": "Travel not recommended" };
/** fields: the condition of the road, then what else is said, then the sky */
function winter(src, [first, more, sky]) {
  return file => merged(listed(file).flatMap(r => {
    const main = flat(r[first]).join(", "), extra = flat(r[more]), g = line(r.EncodedPolyline), name = plain(r.RoadwayName), where = plain(r.LocationDescription); if (!g || !main || /^test\b/i.test(name) || /^no report$/i.test(main)) return [];
    const own = /^(\S+) \((.*?)\)(?: \((\w+)\))?$/.exec(name), base = { src, road: own ? own[1] : name, at: secs(r.LastUpdated), from: null, until: null, ...g }, place = own ? own[2] : where, id = src.toLowerCase(), all = [main, ...extra, ...flat(r.Restriction), ...flat(r.Warnings)], out = [];
    if (/^(road )?clos(ed|ure)/i.test(main)) return [{ ...base, id: `${id}-w${r.Id}`, kind: "closed", level: 1, title: "Road closed", text: place }];
    const chain = all.filter(s => rule(s)).sort((a, b) => rule(b) - rule(a))[0]; if (chain) out.push({ ...base, id: `${id}-c${r.Id}`, kind: "chains", level: rule(chain), title: high(chain.toLowerCase()).slice(0, 90), text: place });
    const alaska = src === "AK", road = alaska ? extra : [AB[main] ?? high(main.toLowerCase())], on = extra.filter(s => !/shoulder/i.test(s)), words = on.length;
    const own_ = alaska ? words ? Math.max(1, worst(on)) : /good/i.test(main) ? 1 : 2 : footing(road[0]), level = /not recommended|difficult|no winter maintenance/i.test(main) ? 3 : Math.max(own_, own_ < 2 && worst(on) > 1 ? 2 : 0), ice = on.find(s => footing(s) > 1);
    const title = alaska ? /fair|good/i.test(main) && on.length ? high(on.slice(0, 3).join(", ").toLowerCase()) : /fair|good/i.test(main) ? `${main} winter conditions` : high(main.toLowerCase()) : own_ < 2 && level > 1 && ice ? `${road[0]}, ${ice.toLowerCase()}` : road[0];
    out.push({ ...base, id: `${id}-w${r.Id}`, kind: "surface", level, title, text: [place, (alaska && !/fair|good/i.test(main) ? on : alaska ? on.slice(3) : extra).join(", ").toLowerCase(), flat(r[sky]).join(", ").toLowerCase()].filter(s => s && !/^(good|none)$/.test(s)).map(high).join(". ") + "." }); return out;
  }));
}
const site = (src, key, host, road, fields) => ["event", road].map((p, i) => [["events", "winter"][i], `https://${host}/api/v2/get/${p}?key={${key}}&format=json`, "json", i ? winter(src, fields) : events(src)]);

// ---- Oregon (TripCheck)
const ORC = [null, [1, "Bare pavement"], [2, "Spots of ice"], [3, "Black ice"], [2, "Standing water or flooding"], [2, "Snow pack breaking up"], [3, "Packed snow"]], ORW = { 4: "Fog", 5: "Showers", 6: "Rain", 7: "Snow flurries", 8: "Heavy snow", 9: "Severe weather", 91: "Freezing rain", 92: "High winds", 93: "Whiteout", 94: "Dust storm", 95: "Falling trees" };
const ORR = { B: [1, "Chains required when towing or over 10,000 pounds"], B1: [1, "Chains required when towing or over 10,000 pounds"], C: [1, "Chains or traction tires required", "Chains required. Traction tires are enough under 10,000 pounds and not towing. Vehicles towing must use chains."], D: [3, "Chains required", "Traction tires alone are not enough."] };
const orRoad = s => plain(s).replace(/^I(?=\d)/, "I-").replace(/^(OR|US)E?(?=\d)/, "$1 ").replace(/^HWY(?=\d)/, "Highway "), title = s => plain(s).toLowerCase().replace(/(^|[\s(\/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\bSmt\b/g, "Summit").replace(/\b[NSEW]b\b/g, s => s.toUpperCase()), wrapped = (file, key) => listed(file[key] ?? Object.values(file).find(Array.isArray));
function orRoads(file, _, now) {
  return wrapped(file, "road-weather-reports").flatMap(r => {
    const a = r.location?.["start-location"], b = r.location?.["end-location"], p = a && point(a["start-long"], a["start-lat"]), until = Date.parse(r["expiry-time"]); if (!p || until <= now) return [];
    const id = r["station-id"], kept = R.oregon?.[id], g = kept ? { l: [kept] } : p, state = ORC[r["road-conditions"]?.["road-cond-id"]], sky = ORW[r["weather-conditions"]?.["weather-id"]], letter = String(r["driving-restriction"]?.["restriction-id"] ?? "0").trim(), chain = ORR[letter], note = quiet(r.comments), where = title(r.location["location-name"]), one = { src: "OR", road: orRoad(r.location["route-id"]), at: Date.parse(r["entry-time"]) || null, from: null, until: null, ...g }, out = [];
    const carry = letter === "A", said = s => s.filter(Boolean).map(t => t.replace(/\.$/, "")).join(". ") + ".";
    if (chain) out.push({ ...one, id: "or-c" + id, kind: "chains", level: chain[0], title: chain[1], text: said([where, chain[2], /^chains required/i.test(note) ? "" : high(note)]) }); else if (carry && state?.[0] > 1) out.push({ ...one, id: "or-c" + id, kind: "chains", level: 1, title: "Carry chains or traction tires", text: where + "." });
    else if (letter !== "0" && letter !== "A" && letter) out.push({ ...one, id: "or-c" + id, kind: "chains", level: 2, title: "Chain rule in force", text: said([where, high(note)]) });   // a letter that is not known: better said than left out
    if (state) out.push({ ...one, id: "or-s" + id, kind: "surface", level: state[0], title: state[1], text: said([where, sky, carry && state[0] < 2 ? "Carry chains or traction tires" : "", /^chains required/i.test(note) ? "" : high(note)]) }); return out;
  });
}
const ORT = { 60: "Air crash", 65: "Earthquake", 80: "Fire", 120: "Wildfire", 90: "Hazardous spill", 380: "Hazardous spill", 254: "Obstruction", 255: "Road collapse", 257: "Sunken grade", 260: "Avalanche", 261: "Erosion", 265: "Debris on the road", 270: "Landslide", 275: "Animal on the road", 280: "Animal on the road", 285: "Power lines down", 290: "Tree down", 295: "Rock fall", 300: "Utility pole down", 305: "High water", 310: "Pothole", 248: "Wrong-way driver", 370: "Crash", 375: "Crash", 420: "Crash", 385: "Spilled load", 390: "Vehicle fire", 395: "Disabled vehicle", 405: "Disabled vehicle", 416: "Abandoned vehicle", 425: "Poor visibility", 430: "Winter conditions", 435: "Debris flow warning", 440: "Flood warning", 445: "High wind warning", 450: "Ice warning", 455: "Weather hazard" }, SKIP = new Set(["7", "195", "200", "249", "525", "535"]);
const mercator = (x, y) => [x / 6378137 * 180 / Math.PI, (2 * Math.atan(Math.exp(y / 6378137)) - Math.PI / 2) * 180 / Math.PI];
const wkt = s => { const parts = [...String(s ?? "").matchAll(/\(([^()]+)\)/g)].map(m => m[1].split(",").map(c => mercator(...c.trim().split(/\s+/).map(Number)))).filter(q => q.length > 1); return parts.length ? shape({ type: "MultiLineString", coordinates: parts }) : null };
function orIncidents(file) {   // roadwork comes with the national form
  return merged(wrapped(file, "incidents").flatMap(i => {
    const type = i["event-type-id"], sub = String(i["event-subtype-id"]), a = i.location?.["start-location"], g = wkt(i.location?.["geometry-wkt-line"]) ?? (a && point(a["start-long"], a["start-lat"])), closed = /^(seasonal )?closure$/i.test(i["impact-desc"]); if (!g || String(i["is-active"]) !== "true" || SKIP.has(sub) || ["AL", "DR"].includes(type) || type === "RW" && !closed) return [];
    const head = quiet(i.headline), chain = rule(head), notes = quiet(i.comments), text = [a?.["location-desc"], head, notes].map(s => plain(s).replace(/\.$/, "")).filter(Boolean).join(". ") + ".";
    return [{ id: "or-i" + i["incident-id"], src: "OR", kind: closed ? "closed" : chain ? "chains" : "incident", level: chain && !closed ? /traction tires allowed/i.test(head) ? 1 : chain : 1, road: orRoad(i.location["route-id"]), title: closed ? /season/i.test(i["impact-desc"]) ? "Closed for the season" : "Road closed" : chain ? /traction tires allowed/i.test(head) ? "Chains or traction tires required" : "Chains required" : ORT[sub] ?? "Incident", text, at: Date.parse(i["update-time"]) || null, from: null, until: null, ...g }];
  }));
}
/** The reports of the stretches and the incidents both name the chain rules: once is enough */
const orJoin = parts => { const roads_ = new Set((parts["road reports"]?.list ?? []).filter(r => r.kind === "chains").map(r => r.road)), p = parts.incidents; if (p) p.list = p.list.filter(r => r.kind !== "chains" || !roads_.has(r.road)) };

// ---- Colorado (COtrip)
const coRoad = s => /\b(I|US|CO|SH)[- ]?(\d+)/.exec(s ?? "")?.slice(1, 3).join("-") ?? plain(s).slice(0, 40);
function coConditions(file) {
  return merged(listed(file.features).flatMap(f => {
    const p = f.properties, g = shape(f.geometry), now = listed(p.currentConditions).filter(c => !/forecast text/i.test(c.conditionDescription)), said = now.map(c => plain(c.conditionDescription).replace(/^[\d\s-]+(?=[a-z])/i, "")).filter(s => s && !/^no data$/i.test(s)); if (!g || !said.length) return [];
    const shut = said.find(s => /\bclos(ed|ure)\b/i.test(s)), words = high(said.join(", ")), where = plain(p.name).replace(/^[^,]*, /, ""); return [{ id: "co-r" + p.id, src: "CO", kind: shut ? "closed" : "surface", level: shut ? 1 : /impassable/i.test(words) ? 3 : worst(said.flatMap(s => s.split(/, /))), road: coRoad(p.routeName), title: shut ? /season/i.test(shut) ? "Closed for the season" : "Road closed" : words.slice(0, 90), text: high(where) + ".", at: Math.max(0, ...now.map(c => c.updateTime || 0)) || null, from: null, until: null, ...g }];
  }));
}
/** The Mountain Express Lane, a toll lane beside I-70, opens at busy times. That it is open or closed is no incident; what happens in it is */
const TOLL = /^(mexl|mountain express lanes?)\W*(is )?(now )?(open|closed)$/i, tolls = (type, text) => TOLL.test(spaced(type)) && (!text || /^\W*(the )?((i-?70 )?mountain express lanes?|mexl)( \(mexl\))?( (is|are))?( now| currently)?( open| closed)?\W*$/i.test(text));
function coIncidents(file) {
  return merged(listed(file.features).flatMap(f => {
    const p = f.properties, c = f.geometry?.coordinates, text = quiet(p.travelerInformationMessage).replace(/ Comment: .*$/, ""), type = plain(p.type), g = f.geometry?.type === "Point" ? point(c[0], c[1]) : c?.[0] && point(c[0][0], c[0][1]); if (!g || /cleared/i.test(p.status) || /reopened to traffic/i.test(text) && !/\bclosed\b/i.test(text) || tolls(type, text)) return [];
    const ends = f.geometry.type === "MultiPoint" && c.length > 1 ? { ends: [c[0], c.at(-1)] } : {}, code = +(/ Code (\d+)/.exec(type)?.[1] ?? 0), closed = /\broad (is )?closed\b/i.test(text) && !/ramp/i.test(text), chains = code === 15 || code === 16, trucks = code === 17 || code === 18, work = /maintenance|construction|paving/i.test(type);
    return [{ id: "co-i" + p.id, src: "CO", kind: closed ? "closed" : chains ? "chains" : trucks ? "limit" : work ? "work" : "incident", level: closed ? 1 : code === 16 ? 3 : work && /alternating|lanes? (is |are )?closed/i.test(text) ? 2 : 1, road: coRoad(p.routeName), title: closed ? "Road closed" : code === 15 ? "Traction law: snow tires, or chains" : code === 16 ? "Chains required" : trucks ? "Trucks must use chains" : work ? "Roadwork" : /crash/i.test(type) ? "Crash" : type && type !== "Other" && !TOLL.test(spaced(type)) ? spaced(type) : "Notice", text, at: Date.parse(p.lastUpdated) || null, from: null, until: null, ...g, ...ends }];
  }));
}
/** Colorado gives the two ends of a rule: the road between them is taken from the stretches of the road conditions */
function between(lines, a, b) {
  const k = Math.cos(a[1] * Math.PI / 180), far = (p, q) => Math.hypot((p[0] - q[0]) * k, p[1] - q[1]), out = [], near = (l, p) => l.reduce((m, q, i) => far(q, p) < m[0] ? [far(q, p), i] : m, [Infinity, 0]), hit = p => lines.reduce((m, l, i) => { const [d, j] = near(l, p); return d < m[0] ? [d, i, j] : m }, [Infinity, 0, 0]), A = hit(a), B = hit(b); if (A[0] > .03 || B[0] > .03) return null;
  if (A[1] === B[1]) { const l = lines[A[1]].slice(Math.min(A[2], B[2]), Math.max(A[2], B[2]) + 1); return l.length > 1 ? [l] : null }
  const box = [Math.min(a[0], b[0]) - .02, Math.min(a[1], b[1]) - .02, Math.max(a[0], b[0]) + .02, Math.max(a[1], b[1]) + .02], inside = p => p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3];
  lines.forEach((l, i) => { if (i === A[1] || i === B[1]) { const [j, other] = i === A[1] ? [A[2], b] : [B[2], a], left = l.slice(0, j + 1), right = l.slice(j), part = left.length < 2 ? right : right.length < 2 ? left : far(left[0], other) < far(right.at(-1), other) ? left : right; if (part.length > 1) out.push(part) } else if (l.every(inside)) out.push(l) }); return out.length ? out : null;
}
function coJoin(parts) {
  const all = parts.conditions?.list ?? []; for (const r of parts.incidents?.list ?? []) { if (!r.ends) continue; const l = between(all.filter(q => q.road === r.road && q.l).flatMap(q => q.l), ...r.ends); if (l) { delete r.p; r.l = l } delete r.ends }
}

// ---- What is asked with a key: like parts in roads.js. join: what is done when all parts are there
const lock = (id, key, parts, join) => { if (!SOURCES[id]) return; SOURCES[id].locked = keys => keys.has(key) ? parts : null; SOURCES[id].join = join };
const OR = "https://api.odot.state.or.us/", CO = "https://data.cotrip.org/api/v1/";
lock("UT", "UTAH", site("UT", "UTAH", "www.udottraffic.utah.gov", "roadconditions", ["RoadCondition", "", "WeatherCondition"]));
lock("ID", "IDAHO", site("ID", "IDAHO", "511.idaho.gov", "winterroads", ["Overall Status", "Special Conditions", "Weather Conditions"]));
lock("AB", "ALBERTA", site("AB", "ALBERTA", "511.alberta.ca", "winterroads", ["Primary Condition", "Secondary Conditions", "Visibility"]));
lock("AK", "ALASKA", site("AK", "ALASKA", "511.alaska.gov", "winterroads", ["Overall Status", "Surface Conditions", "Atmospheric Conditions"]));
lock("OR", "OREGON", [["road reports", OR + "tripcheck/RW/Reports?subscription-key={OREGON}", "json", orRoads], ["incidents", OR + "tripcheck/Incidents?subscription-key={OREGON}", "json", orIncidents], ["work", OR + "WZDx/v4.0/Workzones?subscription-key={OREGON}", "json", (f, _, now) => highways(f, "OR", now).map(r => ({ ...r, road: orRoad(r.road), text: quiet(r.text) }))]], orJoin);
lock("CO", "COLORADO", [["conditions", CO + "roadConditions?apiKey={COLORADO}&limit=1000", "json", coConditions], ["incidents", CO + "incidents?apiKey={COLORADO}&limit=1000", "json", coIncidents], ["work", CO + "wzdx?apiKey={COLORADO}&limit=1000", "json", (f, _, now) => highways(f, "CO", now).map(r => ({ ...r, text: quiet(r.text) }))]], coJoin);
root.keyed = { decoded, rule, events, winter, quiet, orRoads, orIncidents, orJoin, coConditions, coIncidents, coJoin, between };
})(globalThis);
