// Road reports of the states and provinces, read into one form. Used by collect.js and by the page. Nothing here touches the page
"use strict";
(root => {
/* One report: { id, src, kind, level, road, title, text, at: when it was last changed or null, from, until: or null, url, p: [lon, lat] or l: [[[lon, lat], …], …] }
   kinds: closed; chains (level 1 to 3, as California's R-1 to R-3); surface (0 dry, 1 wet, 2 slippery in places, 3 snow or ice); incident; work (1 little effect, 2 lanes closed or one way); limit */
const KINDS = ["closed", "chains", "incident", "surface", "work", "limit"];
const STEP = 6e-4;   // degrees: lines are thinned to about 60 m
const round = v => Math.round(v * 1e4) / 1e4, place = (lon, lat) => { lon = +lon; lat = +lat; return Number.isFinite(lon) && Number.isFinite(lat) && lon < -50 && lon > -180 && lat > 15 && lat < 75 ? [round(lon), round(lat)] : null };
function thin(line) {
  const q = line.map(c => place(c[0], c[1])).filter(Boolean); if (q.length < 3) return q;
  const w = Math.cos(q[0][1] * Math.PI / 180), keep = new Set([0, q.length - 1]), todo = [[0, q.length - 1]];
  while (todo.length) { const [a, b] = todo.pop(), dx = (q[b][0] - q[a][0]) * w, dy = q[b][1] - q[a][1], n = dx * dx + dy * dy; let far = STEP, at = -1; for (let i = a + 1; i < b; i++) { const ex = (q[i][0] - q[a][0]) * w, ey = q[i][1] - q[a][1], t = n ? Math.min(1, Math.max(0, (ex * dx + ey * dy) / n)) : 0, d = Math.hypot(ex - t * dx, ey - t * dy); if (d > far) { far = d; at = i } } if (at > 0) { keep.add(at); todo.push([a, at], [at, b]) } }
  return q.filter((_, i) => keep.has(i));
}
function shape(g) {
  if (!g) return null; const lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : null;
  if (lines) { const l = lines.map(thin).filter(q => q.length > 1 && (q.length > 2 || q[0].join() !== q[1].join())); if (l.length) return { l }; const p = lines[0]?.[0]; const at = p && place(p[0], p[1]); return at && { p: at } }
  const c = g.type === "Point" ? g.coordinates : g.type === "MultiPoint" ? g.coordinates[0] : null, p = c && place(c[0], c[1]); return p && { p };
}
const ENTITY = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }, plain = s => String(s ?? "").replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, k) => ENTITY[k]).replace(/<br\s*\/?>/gi, ". ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").replace(/(\. ?){2,}/g, ". ").trim();
const time = s => { const t = Date.parse(s); return Number.isFinite(t) ? t : null }, high = s => s ? s[0].toUpperCase() + s.slice(1) : s;
// A clock time of a time zone. Around the change of the clocks it can be an hour off
const FORMAT = {}; function local(day, clock, zone) { const t = Date.parse(`${day}T${clock}Z`); if (!Number.isFinite(t)) return null; const f = FORMAT[zone] ??= new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }), p = Object.fromEntries(f.formatToParts(t).map(q => [q.type, q.value])); return t + (t - Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`)) }
/** Reports with the same words on the same road are one, as where each direction is listed by itself */
function merged(list) { const by = new Map(); for (const r of list) { const k = [r.kind, r.level, r.road, r.title, r.text].join("|"), was = by.get(k); if (!was) by.set(k, r); else if (was.l && r.l) was.l.push(...r.l); else if (was.p && r.l) { delete was.p; was.l = r.l } } return [...by.values()] }

// ---- California (Caltrans): chain controls and lane closures, a file for each district
/** California's levels, each with who may go without chains, so that the order is plain. dot.ca.gov/travel/winter-driving-tips/chain-controls */
const CHAINS = {
  "R-1": ["Snow tires or chains (R-1)", "Level 1 of 3, the mildest. Cars and light trucks under 6,000 pounds can go without chains if they have snow tires, but must carry chains. Towing: chains required."],
  "R-2": ["Chains, or AWD with snow tires (R-2)", "Level 2 of 3. Two-wheel drives need chains, even with snow tires. Only four- and all-wheel drives with snow tires on all wheels can go without, but must carry chains. Towing: chains required."],
  "R-3": ["Chains on every vehicle (R-3)", "Level 3 of 3, the strictest. Every vehicle needs chains, without exceptions."] };
const WAY = { North: "northbound", South: "southbound", East: "eastbound", West: "westbound" };
const caRoad = (route, suffix) => route + (suffix || ""), known = s => !s || s === "Not Reported" ? "" : tidy(s);
const tidy = s => { s = s.replace(/\s*_[\s_]*_.*$/, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim(); return /[a-z]/.test(s) ? s : s.toLowerCase().replace(/(^|[\s(\/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Sr|Us) (?=\d)/g, m => m.toUpperCase()) };   // some names carry a row of underscores and codes, some are all capitals
function caChains(file) {
  return file.data.map(d => d.cc).flatMap(c => {
    const s = c.statusData, l = c.location, level = Object.keys(CHAINS).indexOf(s.status) + 1, closed = /closed/i.test(s.status), p = place(l.longitude, l.latitude); if (!p || !level && !closed || c.inService !== "true") return [];
    const near = [known(l.locationName), known(l.nearbyPlace) && "near " + l.nearbyPlace].filter(Boolean).join(", ");
    return [{ id: "ca-cc-" + c.index, src: "CA", kind: closed ? "closed" : "chains", level: closed ? 1 : level, road: caRoad(l.route, l.routeSuffix), title: closed ? "Road closed" : CHAINS[s.status][0], text: `${closed ? "" : CHAINS[s.status][1] + " "}${high(near)}${WAY[l.direction] ? `, ${WAY[l.direction]}` : ""}.`, at: local(s.statusTimestamp?.statusDate, s.statusTimestamp?.statusTime, "America/Los_Angeles"), from: null, until: null, p }];
  });
}
const THROUGH = /^(Mainline|Conventional Hwy|Tunnels|Toll Bridge|Connector)/, epoch = s => +s ? +s * 1000 : null;
function caLanes(file) {   // only what has started and not ended, on the road itself: not ramps, rest areas and side streets
  return file.data.map(d => d.lcs).flatMap(c => {
    const q = c.closure, b = c.location.begin, e = c.location.end, t = q.closureTimestamp; if (q.code1097?.isCode1097 !== "true" || q.code1098?.isCode1098 === "true" || q.code1022?.isCode1022 === "true" || !THROUGH.test(q.facility)) return [];
    const p = place(b.beginLongitude, b.beginLatitude), z = place(e.endLongitude, e.endLatitude); if (!p) return [];
    const full = q.typeOfClosure === "Full", ramp = q.facility === "Connector", closed = full && !ramp, wait = +q.estimatedDelay, where = b.beginFreeFormDescription || b.beginLocationName, there = e.endFreeFormDescription || e.endLocationName;
    const title = closed ? "Road closed" : full ? "Connector closed" : q.typeOfClosure === "One-Way Traffic" ? "One-way traffic" : q.typeOfClosure === "Moving" ? "Moving roadwork" : "Lanes closed";
    return [{ id: "ca-lc-" + c.index, src: "CA", kind: closed ? "closed" : "work", level: closed ? 1 : q.typeOfClosure === "Moving" ? 1 : 2, road: caRoad(b.beginRoute, b.beginRouteSuffix), title, text: plain([high(q.typeOfWork?.toLowerCase()), where && (there && there !== where ? `${where} to ${there}` : where) + (b.beginNearbyPlace ? `, near ${b.beginNearbyPlace}` : ""), !full && +q.lanesClosed && +q.totalExistingLanes ? `${q.lanesClosed} of ${q.totalExistingLanes} lanes closed` : "", wait > 0 ? `About ${wait} minutes of delay` : ""].filter(Boolean).join(". ") + "."),
      at: epoch(q.code1097.code1097Timestamp?.code1097Epoch), from: epoch(t.closureStartEpoch), until: t.isClosureEndIndefinite === "true" ? null : epoch(t.closureEndEpoch), ...(z && Math.hypot(z[0] - p[0], z[1] - p[1]) > .002 && Math.hypot(z[0] - p[0], z[1] - p[1]) < .05 ? { l: [[p, z]] } : { p }), ...(z && z.join() !== p.join() ? { ends: [p, z] } : {}) }];
  });
}

// ---- British Columbia (DriveBC, Open511)
const icy = /compact|ice\b|freezing|heavy snow|blowing|winter driving|impassable/i, slick = /slippery|slush|snow/i;
const utc = s => s ? time(/Z|[+-]\d\d:\d\d$/.test(s) ? s : s + "Z") : null;   // DriveBC gives "2026-12-24T01:08/" in UTC and does not say so
const SHUT = /(^|\. )(road clos(ed|ure)|bridge closed|closed)\b(?! (inter|to (trucks|commercial)))|closed to all traffic|\bremains closed due/i;   // a sentence that begins so: "Shoulder closed" and "potential road closures" are not this
function bcEvents(file) {
  return file.events.flatMap(e => {
    const g = shape(e.geography); if (!g) return []; const road = e.roads?.[0], said = plain(e.description), text = said.replace(/\s*(Last|Next) update:? .*?\d(am|pm)( [A-Z]{2,4})?\./gi, "").trim(), shut = (e.roads ?? []).some(r => r.state === "CLOSED") || SHUT.test(text), times = shut && /intermittent|\bfrom \d+(:\d+)? ?[ap]m to \d|\d ?[ap]m ?- ?\d+ ?[ap]m|\bno closures\b/i.test(text), closed = shut && !times, type = e.event_type, words = text.split(/ (?:between|from|at|on|for) /i)[0];
    const kind = closed ? "closed" : type === "ROAD_CONDITION" ? "surface" : type === "CONSTRUCTION" ? "work" : "incident", part = times && kind === "work", level = kind === "surface" ? icy.test(words) ? 3 : slick.test(words) ? 2 : 1 : kind === "work" && !part && e.severity !== "MAJOR" ? 1 : kind === "work" ? 2 : 1;
    const ferry = /\bferry\b/i.test(text) && !/^highway/i.test(road?.name ?? "");
    return [{ id: "bc-" + (e.id ?? "").split("/").at(-1), src: "BC", kind, level, road: road?.name ?? "", title: closed ? ferry ? "Ferry not running" : "Road closed" : kind === "surface" ? high(words.replace(/,? and /g, ", ").toLowerCase()) : times ? "Closed at times" : kind === "work" ? "Roadwork" : words.length < 34 ? high(words.replace(/[.,:;].*$/s, "")) || "Incident" : "Incident", text, at: time(e.updated), from: utc(e.schedule?.intervals?.[0]?.split("/")[0]), until: utc(e.schedule?.intervals?.[0]?.split("/")[1]), ...g }];
  });
}

// ---- The national form for work zones (WZDx): Washington, Idaho
const SOON = 10 * 864e5;   // as far as a drive can be planned
const NUMBERED = /^(I|US|SR|SH|[A-Z]{2,3})[ -]?\d|^\d+[NSEW]?$|\b(hwy|highway|route|turnpike|parkway|interstate)\b/i, NAMED = /\b(I|US|SR|SH|[A-Z]{2})[- ]\d+\b/;
/** The states that came later: only numbered and named highways, as some lists are full of city streets */
function highways(file, src, now) { return workZones(file, src, now).flatMap(r => { const said = NUMBERED.test(r.road) ? r.road : NAMED.exec(r.text)?.[0]; return said ? [{ ...r, road: r.kind === "closed" ? r.road : said }] : [] }) }
function workZones(file, src, now) {
  return merged(file.features.flatMap(f => {
    const p = f.properties, c = p.core_details, from = time(p.start_date), until = time(p.end_date), g = shape(f.geometry); if (!g || !c || from !== null && from > now + SOON || until !== null && until <= now || p.event_status && !/^(active|pending|planned)$/.test(p.event_status) || p.event_status !== "active" && from !== null && from <= now && p.event_status) return [];
    const said = plain(c.description), ramp = /\bramps?\b/i.test(said), aside = /\b(rest|service|parking) areas?\b|\bweigh station closed/i.test(said) && !/\blanes?\b/i.test(said), shoulder = /\bshoulders?\b/i.test(said) && !/\blanes?\b/i.test(said); if (aside) return []; const closed = p.vehicle_impact === "all-lanes-closed" && !ramp, number = c.road_names?.[0] ?? "";
    const text = said.replace(/^Contract - (?=\S)/, "").replace(/^(?!SR|US|I\d)[A-Z]{0,2}\d{3,6} (NUM \w+ )?/, "").replace(/\s*\d+\/\d+\/\d{4} \d+:\d+ [AP]M \w+ to \d+\/\d+\/\d{4} \d+:\d+ [AP]M \w+\s*/g, " ").trim();
    return [{ id: src.toLowerCase() + "-" + f.id, src, kind: closed ? "closed" : "work", level: closed || shoulder || ramp ? 1 : /alternating|some-lanes|all-lanes-closed|flagging|temporary/.test(p.vehicle_impact) ? 2 : 1, road: src === "WA" ? waRoad(number) : number, title: closed ? "Road closed" : /alternating|flagging|temporary/.test(p.vehicle_impact) ? "One-way traffic" : shoulder ? "Roadwork" : /^some-lanes/.test(p.vehicle_impact) ? "Lanes closed" : p.vehicle_impact === "all-lanes-closed" ? "Ramp closed" : "Roadwork", text: text === number || src === "WA" && text === waRoad(number) ? "" : text, at: time(c.update_date), from, until, ...g }];
  }));
}
const US = new Set(["2", "12", "97", "101", "195", "197", "395", "730"]), waRoad = n => { const m = /^0*(\d+)(.*)$/.exec(n.trim()); return !m ? n : (/^(5|82|90|182|205|405|705)$/.test(m[1]) ? "I-" : US.has(m[1]) ? "US " : "SR ") + m[1] + m[2] };

// ---- Montana (MDT 511)
const mtTime = v => +v ? +v * 1000 : null;
function mtEvents(file, kind) {
  return file.features.flatMap(f => {
    const p = f.properties, g = shape(f.geometry); if (!g) return []; const text = plain(p.report).replace(/^(Travelers can expect the following|The following road construction project is in progress): ?/i, ""), closed = kind !== "limit" && /\b(road|highway|route) (is )?clos(ed|ure)\b/i.test(text) && !/\bno road clos/i.test(text);
    return [{ id: "mt-" + (p.event_id ?? f.id), src: "MT", kind: closed ? "closed" : kind, level: closed || kind === "work" && /NO TRAFFIC RESTRICTIONS/i.test(text) ? 1 : kind === "work" ? 2 : 1, road: p.route || (p.location_description ?? "").split(/ (?:at|from) /)[0], title: closed ? "Road closed" : kind === "work" ? "Roadwork" : kind === "limit" ? "Vehicle limits" : p.category === "warn" ? "Warning" : "Incident", text: `${plain(p.location_description).replace(/\.$/, "")}. ${high(text)}`, at: mtTime(p.last_update), from: null, until: null, ...g }];
  });
}
const MT = { dry: [0, "Dry"], wet: [1, "Wet"], slush: [2, "Slush"], icy_patches: [2, "Icy in places"], packed_snow_patches: [2, "Packed snow in places"], snow_covered_patches: [2, "Snow in places"], icy: [3, "Icy"], packed_snow: [3, "Packed snow"], snow_covered: [3, "Snow covered"], blowing_snow: [3, "Blowing snow"], reduced_vis: [1, "poor visibility"], season_closed: [9, "Closed for the season"], closed: [9, "Road closed"] };
const LOW = /^(Miles?|East|West|North|South|Of|To|The|With|And|At|Junction|Including|County|Line|Side)$/;   // "16MilesEastOfButteToCardwell"
const mtPlace = s => high(plain(plain(s)).replace(/([EWNS])To(?=[A-Z])/g, "$1 To").replace(/([a-z)])(?=[A-Z0-9(])/g, "$1 ").replace(/(\d)(?=[A-Z])/g, "$1 ").replace(/\b[Ww] ?(?=(Mt|Us|US|MT|I) ?\d)/g, "with ").replace(/\bjct ?(W(?=Mt|Us))?\b/gi, (_, w) => w ? "junction with " : "junction ").replace(/\bJctW(?=Mt|Us)/gi, "junction with ").replace(/\b(Mt|Us) ?(\d+)/gi, (_, a, n) => `${a.toUpperCase()}-${n}`).replace(/\S+/g, w => LOW.test(w) ? w.toLowerCase() : w).replace(/([(\/])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\bnorth (?=Dakota)/g, "North ").replace(/\bmiles (?=City)/g, "Miles ").replace(/\s+/g, " ").trim());
function mtSurface(kml, made) {   // the file does not say when a stretch was reported: made is the time of the file
  const out = []; for (const m of kml.matchAll(/<Placemark id="road_conditions_([^"]*)">([\s\S]*?)<\/Placemark>/g)) {
    const words = (/road_conditions:([\w,]+)<\/styleUrl>/.exec(m[2])?.[1] ?? "").split(","), all = words.map(w => MT[w] ?? [2, w.replace(/_/g, " ")]), level = Math.max(...all.map(a => a[0])), lines = [...m[2].matchAll(/<LineString>\s*<coordinates>([\s\S]*?)<\/coordinates>/g)].map(q => q[1].trim().split(/\s+/).map(c => c.split(","))), g = shape({ type: "MultiLineString", coordinates: lines }); if (!words[0] || !g) continue;
    const where = mtPlace(/location[^&]*&amp;gt;\s*&amp;lt;value&amp;gt;([\s\S]*?)&amp;lt;\/value/.exec(m[2])?.[1] ?? ""), title = high(all.map(a => a[1]).join(", ")); out.push({ id: "mt-s" + m[1], src: "MT", kind: level === 9 ? "closed" : "surface", level: level === 9 ? 1 : level, road: where, title, text: "", at: made, from: null, until: null, file: true, ...g });
  } if (!out.length) throw Error("no stretches of road in the file"); return out;
}

// ---- Services of ArcGIS: Washington's passes and alerts, Iowa's winter roads
const arc = (url, more = "") => `${url}/query?where=1%3D1&outFields=*&outSR=4326&f=json${more}`, more = url => (body, n) => { if (body.error) throw Error(body.error.message); return body.exceededTransferLimit && n < 9 && arc(url, `&resultOffset=${n * (body.features.length || 1000)}`) };
const esri = g => !g ? null : g.paths ? shape({ type: "MultiLineString", coordinates: g.paths }) : shape({ type: "Point", coordinates: [g.x, g.y] });
const said = s => { s = plain(s).replace(/\.$/, ""); return /^none$/i.test(s) ? "" : s }, places = /in (some )?(places|spots|areas)|patch(es|y)|scattered|spots|sections|partly|partially/i;
/** 0 dry, 1 wet, 2 slippery in places, 3 snow or ice */
const footing = s => /\b(snow|ice|icy|slush|frost|frosted|slick|slippery)\b/i.test(s) ? places.test(s) || !/\b(snow|ice|icy)\b/i.test(s) ? 2 : 3 : /\bwet\b/i.test(s) ? 1 : /\bdry\b/i.test(s) ? 0 : 1;
function waPasses(file) {
  if (!file.features) throw Error("no passes"); return file.features.flatMap(({ attributes: a, geometry }) => {
    const g = esri(geometry); if (!g) return []; const name = plain(a.PassName), n = /\b(I|US|SR)[ -]?(\d+)/.exec(name), road = n ? (n[1] === "I" ? "I-" : n[1] + " ") + n[2] : name, pass = name.replace(/\s*\b(I|US|SR)[ -]?\d+.*$/, ""), state = said(a.RoadCondition), sky = said(a.Weather), rules = [...new Set([said(a.PublicMessage1), said(a.PublicMessage2)])].filter(r => r && !/^no restrictions$/i.test(r)), one = { src: "WA", road, at: null, from: null, until: null, ...g }, out = [];
    if (/\bclosed for the (season|winter)|\bpass (is )?closed\b/i.test([state, ...rules].join(". "))) return [{ ...one, id: "wa-p" + a.OBJECTID, kind: "closed", level: 1, title: /season|winter/i.test(state + rules) ? "Closed for the season" : "Pass closed", text: `${pass}. ${state}.` }];
    for (const r of rules) { const level = /chains required/i.test(r) ? /except/i.test(r) ? 2 : 3 : /traction tires|chains/i.test(r) ? 1 : 0; if (level && !out.some(o => o.level >= level)) out[0] = { ...one, id: "wa-c" + a.OBJECTID, kind: "chains", level, title: level > 1 ? "Chains required" : /required/i.test(r) ? "Traction tires required" : "Traction tires advised", text: `${pass}. ${rules.join(". ")}.` } }
    if (state) { const [first, ...rest] = state.split(/(?<=\.) |\s*Advance Notice:/); out.push({ ...one, id: "wa-s" + a.OBJECTID, kind: "surface", level: footing(first), title: first.replace(/[. ]+$/, "").slice(0, 90), text: [pass, sky, rest.join(" ")].map(s => s.trim().replace(/\.$/, "")).filter(Boolean).join(". ") + "." }) } return out;
  });
}
function waAlerts(file) {
  if (!file.features) throw Error("no alerts"); return merged(file.features.flatMap(({ attributes: a, geometry }) => {
    const g = esri(geometry), what = a.EventCategoryDescription ?? "", text = plain(a.HeadlineMessage); if (!g || !text || what === "Rest Area") return []; const one = { id: "wa-a" + a.OBJECTID, src: "WA", road: a.Road ?? "", text, at: a.LastModifiedDate ?? null, from: null, until: null, ...g }, ramp = /\b(ramps?|exits?)\b/i.test(text);
    if (a.RoadClosedFlag) return [{ ...one, kind: "closed", level: 1, title: "Road closed" }]; if (what === "Road Report") { const s = high(text.replace(/^.*?:\s*/, "").replace(/^road is /i, "").replace(/\.$/, "")); return [{ ...one, kind: "surface", level: footing(s), title: s.slice(0, 90), text: text.replace(/:.*$/s, ".") }] }
    if (/construction|maintenance|road work/i.test(what)) return [{ ...one, kind: "work", level: !ramp && /one lane|single.lane|alternat|closed/i.test(text) ? 2 : 1, title: "Roadwork" }]; return [{ ...one, kind: "incident", level: 1, title: high(what.toLowerCase()) || "Incident" }];
  }));
}
function iaWinter(file) {
  if (!file.features) throw Error("no roads"); return merged(file.features.flatMap(({ attributes: a, geometry }) => { const s = a.HL_PAVEMENT_CONDITION, g = s && s !== "Seasonal" && esri(geometry); if (!g) return []; return [{ id: "ia-w" + a.SEGMENT_ID, src: "IA", kind: "surface", level: /^partially/i.test(s) ? 2 : 3, road: a.ROUTE_NAME ?? "", title: high(s.toLowerCase()).replace("with mixed", "with snow and ice"), text: plain(a.NAMEID).replace(/^.*? -- /, ""), at: a.CARS_MSG_UPDATE_DATE ?? null, from: null, until: null, ...g }] }));
}

// ---- California Highway Patrol: what its dispatchers have open. Only the kind, place and time: not their notes
const CHP = [[/fatal|collision|spinout/i, "Crash"], [/closure/i, "Closure reported"], [/car fire/i, "Vehicle fire"], [/report of fire/i, "Fire"], [/animal/i, "Animal on the road"], [/wrong way/i, "Wrong-way driver"], [/hazard/i, "Hazard on the road"], [/snow|road\/weather/i, "Snow or weather trouble"], [/wind/i, "Strong wind"], [/fog/i, "Fog"], [/traffic advisory|sig ?alert/i, "Traffic advisory"]], MONTH = "JanFebMarAprMayJunJulAugSepOctNovDec";
function chpLog(xml) {
  if (!/<State>/.test(xml)) throw Error("no log"); return [...xml.matchAll(/<Log ID\s*=\s*"([^"]+)">([\s\S]*?)<\/Log>/g)].flatMap(([, id, body]) => {
    const get = k => plain(new RegExp(`<${k}>"?([^<]*?)"?</${k}>`).exec(body)?.[1]).replace(/"/g, "").trim(), type = get("LogType"), kind = CHP.find(([m]) => m.test(type)), at = /^(\d+):(\d+)$/.exec(get("LATLON")), p = at && +at[1] && place(-at[2] / 1e6, at[1] / 1e6), t = /^(\w{3}) +(\d+) (\d{4}) +(\d+):(\d\d)([AP])M/.exec(get("LogTime")); if (!kind || !p) return [];
    const spot = get("Location"), n = /\b(I|US|SR)[- ]?(\d+)/i.exec(spot), when = t && local(`${t[3]}-${String(MONTH.indexOf(t[1]) / 3 + 1).padStart(2, "0")}-${t[2].padStart(2, "0")}`, `${String(t[4] % 12 + (t[6] === "P" ? 12 : 0)).padStart(2, "0")}:${t[5]}:00`, "America/Los_Angeles");
    return [{ id: "chp-" + id, src: "CA", kind: "incident", level: 1, road: n ? (n[1].toUpperCase() === "I" ? "I-" : n[1].toUpperCase() + "-") + n[2] : "", title: kind[1], text: [spot, get("LocationDesc")].filter(Boolean).join(", ") + ". Highway Patrol log.", at: when, from: null, until: null, p }];
  });
}

// ---- What is asked of whom. has: the kinds there are. Each part is [name, address, json or text, what reads it, the address of its next page if there is one]
const two = d => String(d).padStart(2, "0"), CC = [1, 2, 3, 6, 7, 8, 9, 10, 11], CT = "https://cwwp2.dot.ca.gov/data/d", MDT = "https://mt.cdn.iteris-atis.com/", BC = "https://api.open511.gov.bc.ca/events?format=json&status=ACTIVE&limit=500&offset=";
const WAT = "https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/TravelInfo", IAW = "https://services.arcgis.com/8lRhdTsQyJpO52F1/arcgis/rest/services/511_IA_Road_Conditions_View/FeatureServer/0";
const zones = (id, name, by, page, url) => ({ name, by, page, has: ["closed", "work"], parts: () => [["work", url, "json", (f, _, now) => highways(f, id, now)]] });   // the national list: https://data.transportation.gov/d/69qe-yiui
const SOURCES = {
  CA: { name: "California", by: "Caltrans", page: "https://quickmap.dot.ca.gov/", has: ["closed", "chains", "incident", "work"], parts: () => [["patrol", "https://media.chp.ca.gov/sa_xml/sa.xml", "text", chpLog], ...CC.map(d => ["chains " + d, `${CT}${d}/cc/ccStatusD${two(d)}.json`, "json", caChains]), ...Array.from({ length: 12 }, (_, i) => ["lanes " + (i + 1), `${CT}${i + 1}/lcs/lcsStatusD${two(i + 1)}.json`, "json", caLanes])] },
  BC: { name: "British Columbia", by: "DriveBC", page: "https://www.drivebc.ca/", has: ["closed", "incident", "surface", "work"], parts: () => [["events", BC + 0, "json", bcEvents, (body, n) => body.events.length === 500 && BC + n * 500]] },
  MT: { name: "Montana", by: "Montana DOT", page: "https://www.511mt.net/", has: ["closed", "incident", "surface", "work", "limit"], parts: () => [["surface", MDT + "kml/mdt_conditions.kml", "text", mtSurface], ...[["events", "incident"], ["construction", "work"], ["restrictions", "limit"]].map(([n, k]) => [n, `${MDT}geojson/icons/metadata/icons.${n}.geojson`, "json", f => mtEvents(f, k)])] },
  WA: { name: "Washington", by: "WSDOT", page: "https://wsdot.com/travel/real-time/mountainpasses", has: ["closed", "chains", "incident", "surface", "work"], parts: () => [["passes", arc(WAT + "MtPassReports/FeatureServer/0"), "json", waPasses], ...[0, 1, 2].map(i => ["alerts " + i, arc(`${WAT}RoadAlerts/FeatureServer/${i}`), "json", waAlerts, more(`${WAT}RoadAlerts/FeatureServer/${i}`)]), ["work", "https://wzdx.wsdot.wa.gov/api/v4/WorkZoneFeed", "json", (f, _, now) => workZones(f, "WA", now)]] },
  ID: { name: "Idaho", by: "Idaho 511", page: "https://511.idaho.gov/", has: ["closed", "incident", "surface", "work"], open: ["closed", "work"], parts: () => [["work", "https://511.idaho.gov/api/wzdx", "json", (f, _, now) => workZones(f, "ID", now)]] },
  // These want a key: only the collector reads them (keyed.js), and the page gets them from its file. open: the kinds there are without a key
  OR: { name: "Oregon", by: "TripCheck", page: "https://www.tripcheck.com/", has: ["closed", "chains", "incident", "surface", "work"], open: [], parts: () => [] },
  UT: { name: "Utah", by: "UDOT Traffic", page: "https://www.udottraffic.utah.gov/", has: ["closed", "incident", "surface", "work"], open: [], parts: () => [] },
  CO: { name: "Colorado", by: "COtrip", page: "https://www.cotrip.org/", has: ["closed", "chains", "incident", "surface", "work", "limit"], open: [], parts: () => [] },
  AB: { name: "Alberta", by: "511 Alberta", page: "https://511.alberta.ca/", has: ["closed", "incident", "surface", "work", "limit"], open: [], parts: () => [] },
  AK: { name: "Alaska", by: "Alaska 511", page: "https://511.alaska.gov/", has: ["closed", "chains", "incident", "surface", "work"], open: [], parts: () => [] },
  AZ: zones("AZ", "Arizona", "Maricopa County DOT", "https://www.az511.gov/", "https://wzdxapi.aztech.org/construction"),
  ND: zones("ND", "North Dakota", "NDDOT", "https://travel.dot.nd.gov/", "https://travelfiles.dot.nd.gov/geojson_nc/wzdx_geojson.json"),   // its terms: not to be read directly by a public app, so only the collector does
  SD: zones("SD", "South Dakota", "SDDOT", "https://sd511.org/", "https://sd.cdn.iteris-atis.com/wzdx/sd_wzdx_v1.geojson"),
  IA: { name: "Iowa", by: "Iowa DOT", page: "https://www.511ia.org/", has: ["closed", "surface", "work"], parts: () => [["winter", arc(IAW), "json", iaWinter, more(IAW)], ["work", "https://iowa-atms.cloud-q-free.com/api/rest/dataprism/wzdx/wzdxfeed", "json", (f, _, now) => highways(f, "IA", now)]] },
  MN: zones("MN", "Minnesota", "MnDOT", "https://511mn.org/", "https://mn.carsprogram.org/carsapi_v1/api/wzdx"),
  WI: zones("WI", "Wisconsin", "WisDOT", "https://511wi.gov/", "https://511wi.gov/api/wzdx"),
  MO: zones("MO", "Missouri", "MoDOT", "https://traveler.modot.org/", "https://traveler.modot.org/timconfig/feed/desktop/mo_wzdx.json"),
  OK: zones("OK", "Oklahoma", "Oklahoma DOT", "https://oktraffic.org/", "https://oktraffic.org/api/Geojsons/workzones?&access_token=feOPynfHRJ5sdx8tf3IN5yOsGz89TAUuzHsN3V0jo1Fg41LcpoLhIRltaTPmDngD"),   // this token and the ones below stand in the public list
  IN: zones("IN", "Indiana", "INDOT", "https://511in.org/", "https://in.carsprogram.org/carsapi_v1/api/wzdx"),
  KY: zones("KY", "Kentucky", "KYTC", "https://goky.ky.gov/", "https://storage.googleapis.com/kytc-its-2020-openrecords/public/feeds/WZDx/kytc_wzdx_v4.1.geojson"),
  MS: zones("MS", "Mississippi", "MDOT", "https://www.mdottraffic.com/", "https://api.mdottraffic.com/prod/v3/data/wzdx"),
  GA: zones("GA", "Georgia", "Georgia DOT", "https://511ga.org/", "https://us-datacloud.one.network/wzdxopenfeed?app_key=c4090b04-26de-c9ee-873b2bd9a38c"),
  FL: zones("FL", "Florida", "FDOT", "https://fl511.com/", "https://api.depot.fdot.gov/wzdx-latest"),
  MD: zones("MD", "Maryland", "MDOT", "https://chart.maryland.gov/", "https://filter.ritis.org/wzdx_v4.1/mdot.geojson"),
  NJ: zones("NJ", "New Jersey", "NJDOT", "https://511nj.org/", "https://smartworkzones.njit.edu/nj/wzdx"),
  NH: zones("NH", "New Hampshire, Vermont and Maine", "New England 511", "https://newengland511.org/", "https://api.dx.ne-compass.com/wzdx-latest/"),
};
// Held back: their terms ask for a written permission to publish the reports. With it, delete the name here
const HELD = {}; for (const id of ["MT", "AK"]) { HELD[id] = SOURCES[id]; delete SOURCES[id] }
// What the app for Android asks by itself. The rest it takes from the file of the website: what needs a key, and what may not be read by an app
SOURCES.ND.site = true; const FILE = "https://roadaheadwx.github.io/roads.json", direct = id => !SOURCES[id].site && !SOURCES[id].open;
const HOSTS = [...new Set([FILE, ...Object.keys(SOURCES).filter(direct).flatMap(id => SOURCES[id].parts().map(p => p[1]))].map(u => new URL(u).host))];
const OLD = 14 * 864e5, yearly = r => r.kind === "closed" && (/winter clos|for the season|seasonal/i.test(r.title + " " + r.text) || !!r.at && Date.now() - r.at > OLD);   // closed every winter or for weeks: no news, so after chains and incidents
/** What an incident is, for its symbol: by its title, then by what is said first; null when that is not clear. Emergency work also among the roadwork */
const TYPES = [["crash", /\b(crash|collision|accident|overturned|jackknifed)/], ["fire", /\b(fire|smoke)\b/], ["water", /flood|high water|water (over|on|across)|washout|washed out/], ["slide", /slide\b|rock ?fall|avalanche|erosion|sunken|sinkhole|slip-?out/], ["animal", /animal|wildlife|livestock|cattle|\bdeer\b|\belk\b/], ["stalled", /disabled|stalled|breakdown|vehicle recovery|abandoned|spun out/], ["repair", /emergency (maintenance|road ?work|work|repair|construction)|urgent repair/], ["hazard", /hazard on|debris|tree|power ?line|spill|pothole|rough road|road breakup|obstruction|object/], ["weather", /snow|winter|weather|\bfog|wind|visibility|\bice\b|\bicy\b|\bdust\b/], ["notice", /notice|advisory|special event|report\b|closure reported|information/]];
function type(r) {
  if (r.kind === "work") return /\bemergency (maintenance|road ?work|work|repair|construction)/i.test(`${r.title}. ${r.text}`) ? "repair" : null; if (r.kind !== "incident") return null;
  const find = s => TYPES.find(([, q]) => q.test(s.toLowerCase()))?.[0], first = find(r.title); return (!first || first === "notice" ? find(r.text.split(/[.,;]/)[0].slice(0, 90)) : null) ?? first ?? null;
}
/** What lies on the road by the words of a report: { on, part: only in places, base: what is between, null when not said } */
function ground(r) {
  const s = `${r.title}`.toLowerCase().replace(/(limited )?visibility with snow|\bsnowing\b|blowing snow|snow plows?/g, " "), ice = /\b(ice|icy|frost)/.test(s), snow = /snow|drift/.test(s), base = /\bwet\b/.test(s) ? "Wet" : /\b(dry|bare)\b/.test(s) ? "Bare or dry" : null;
  const on = ice && snow ? "Snow and ice" : ice ? "Ice" : snow ? "Snow" : /slush/.test(s) ? "Slush" : r.level >= 2 ? "Slippery" : /\bwet\b|rain|water/.test(s) ? "Wet" : base ?? (r.level === 0 ? "Bare or dry" : null); if (!on) return null;
  return { on, part: r.level === 2 && !["Wet", "Bare or dry"].includes(on), base };
}
const rank = r => KINDS.indexOf(r.kind) * 10 - r.level + (yearly(r) ? 25 : 0) + (r.kind === "surface" && r.level < 2 ? 40 : 0) + (r.kind === "work" && r.level < 2 ? 5 : 0);   // the worst first
const middle = r => { if (r.p) return r.p; const l = r.l.reduce((a, b) => b.length > a.length ? b : a), long = l.map((q, i) => i ? Math.hypot((q[0] - l[i - 1][0]) * .7, q[1] - l[i - 1][1]) : 0); let left = long.reduce((a, b) => a + b, 0) / 2; for (let i = 1; i < l.length; i++) { if (left <= long[i]) { const f = long[i] ? left / long[i] : 0; return [l[i - 1][0] + f * (l[i][0] - l[i - 1][0]), l[i - 1][1] + f * (l[i][1] - l[i - 1][1])] } left -= long[i] } return l[0] };
root.roads = { NUMBERED, waPasses, waAlerts, iaWinter, chpLog, highways, footing, HOSTS, FILE, direct, ground, type, KINDS, SOURCES, HELD, caChains, caLanes, bcEvents, workZones, mtEvents, mtSurface, mtPlace, waRoad, merged, thin, shape, local, plain, rank, yearly, middle };
})(globalThis);
