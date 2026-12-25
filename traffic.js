// Live traffic: travel times and speeds that states measure on their main roads, as times what a clear road takes. corridors.json has the lines by direction and the stretch of each travel time and sensor (worker/corridors.js makes it).
// Used by the page, by the Cloudflare Worker for the sources that want a key (worker/traffic.js), and by tests. Nothing here touches the page
"use strict";
(root => {
const FRESH = 25 * 6e4, BY = 1609, SOON = 60 * 6e4, FAR = 2 * 36e5, MPS = .44704, LEVELS = [1.3, 1.75, 2.5], NAMES = ["", "Slow", "Very slow", "Nearly stopped"];
const CLEAR = 48;   // miles an hour at a sensor that are no slowdown: in towns the limit is often 55, and the route server does not always know it
const MOST = 8;   // and no slower than about 8 miles an hour: a sensor that stands still says little about how long one stands there
const level = times => LEVELS.filter(v => times >= v).length;
// ---- Each source into { id: [value, time of it in seconds] }. The value: seconds for a stretch, miles per hour for a sensor (ids of IA, OR, CA and MN). A third value 1: the state filled it in, as the sensor did not answer
const put = (out, id, v, at) => { if (v > 0 && Number.isFinite(at)) out[id] = [Math.round(v), Math.round(at / 1000)] };
function CO(file) { const out = {}; for (const { properties: p } of file.features) put(out, "CO" + String(p.id).replace("OpenTMS-TravelTime", ""), p.travelTime, Date.parse(p.lastUpdated)); return out }
function UT(file) {   // signs beside the road: "TIME TO", then a place and its minutes on each line
  const out = {}; for (const s of file) for (const text of s.Messages ?? []) { if (/via/i.test(text)) continue; for (const line of text.split("\n")) { const g = /^(.*?)\.?\s+(?:(\d+)hr ?)?(\d+)min/.exec(line.trim().replace(/\t/g, " ")); if (g) put(out, `UT${String(s.Id).replace("ADX--", "")}/${g[1].trim().toLowerCase()}`, ((+g[2] || 0) * 60 + +g[3]) * 60, s.LastUpdated * 1000) } } return out;
}
function WA(file) { const out = {}; for (const q of file) if (!/\b(HOV|EL)\b/.test(q.Name)) put(out, "WA" + q.TravelTimeID, q.CurrentTime * 60, +/-?\d+/.exec(q.TimeUpdated)?.[0]); return out }   // whole minutes; those of the carpool and express lanes are left out
const FEWEST = 3;   // vehicles: one slow truck is no traffic
function IA(file) { if (!file.features) throw Error("no sensors"); const out = {}; for (const { attributes: a } of file.features) if (a.total_count >= FEWEST && a.status === "OK") put(out, "IA" + a.detector_id, a.avg_speed, a.EditDate); return out }
function OR(file) {   // each lane by itself. The fastest counts, as in a jam all are slow; a single lane that crawls is mostly a sensor at fault
  const by = new Map(), out = {}; for (const q of file["detector-data-items"]) { const d = q["detector-list"]?.["detector-data-detail"]; if (!d || d["detector-reliability"] < 80 || !(d["vehicle-count"] > 1) || !(d["vehicle-speed"] > 0)) continue; const s = by.get(d["station-id"]) ?? { n: 0, v: 0, at: 0, lanes: 0 }; s.lanes++; s.n += d["vehicle-count"]; s.v = Math.max(s.v, d["vehicle-speed"]); s.at = Math.max(s.at, Date.parse(d["detection-time-stamp"])); by.set(d["station-id"], s) }
  for (const [id, s] of by) if (s.n >= FEWEST && (s.lanes > 1 || s.v >= 45)) put(out, "OR" + id, s.v, s.at); return out;
}
/** California, a district: averages of 5 minutes, "station,vehicles,occupancy,mph,…,samples,percent measured", under the time in California at which they begin. Where a sensor is out the state fills in a value, in places one number for many stations: kept, as asked, and marked; now() prefers a sensor that works nearby. To { at, v: { station: mph, less than 0 where filled in } } */
function CA(text, now = Date.now()) {
  const l = text.split("\n"), at = Date.parse(l[0].trim() + " UTC") + now - Date.parse(new Date(now).toLocaleString("en-US", { timeZone: "America/Los_Angeles" }) + " UTC") + 3e5, v = {}; if (!Number.isFinite(at)) throw Error("no time");
  for (let i = 1; i < l.length; i++) { const c = l[i].split(",", 4), mph = +c[3]; if (!(mph > 0)) continue; v[c[0]] = (+l[i].slice(l[i].lastIndexOf(",") + 1) >= 50 ? 1 : -1) * Math.min(70, Math.max(1, Math.round(mph))) }
  return { at: Math.round(at / 1000), v };
}
/** Minnesota: every 30 seconds, by station; the flow is vehicles an hour */
function MN(text) { const v = {}, at = Date.parse(/time_stamp='([^']+)/.exec(text)?.[1]); if (!Number.isFinite(at)) throw Error("no time"); for (const m of text.matchAll(/sensor='S(\w+)' flow='(\d+)' speed='(\d+)'/g)) if (m[2] / 120 >= FEWEST) v["S" + m[1]] = +m[3]; return { at: Math.round(at / 1000), v } }
/** Ohio: signs beside the road with a place, the miles and the minutes to it on each line. Only places that are a road or the state line: for the others one leaves the road of the sign */
function OH(file) { const out = {}, at = Date.parse(file.lastUpdated); for (const s of file.results) for (const text of s.messages ?? []) if (/MILES\s+MIN/.test(text)) for (const line of text.split("\n")) { const g = /^\s*(\S.*?)\s+(\d+)\s+(\d+)\s*$/.exec(line); if (g && /^([NSEW] )?(I|US|SR)-\d+(\/I-\d+)?( [NSEW])?$|LINE$/.test(g[1])) put(out, `OH${s.id}/${g[1].toLowerCase()}/${g[2]}`, g[3] * 60, at) } return out }
/** The Worker's answer for a state of many sensors, [{ at, v }], as the others are */
const many = id => file => { const out = {}; for (const { at, v } of file.now) for (const k in v) out[id + k] = v[k] < 0 ? [-v[k], at, 1] : [v[k], at]; return out };
const READ = { CO, UT, CA, IA, OR, WA, MN, OH }, IOWA = "https://services.arcgis.com/8lRhdTsQyJpO52F1/arcgis/rest/services/Sensors_View/FeatureServer/0/query?where=link_ownership%3D%27NORMAL%27&outFields=detector_id,total_count,avg_speed,status,EditDate&returnGeometry=false&f=json", SERVER = "https://roadahead-traffic.snowstakeofficial.workers.dev/";
/** What the page asks: the open sources themselves, and the Worker for the rest. [states, address, reader] */
const READY = ["CA", "CO", "IA", "MN", "OH", "OR", "UT", "WA"];   // the states that are on
const who = id => root.roads?.SOURCES[id] ?? { by: "OHGO", page: "https://www.ohgo.com/" };   // Ohio has no reports here, only traffic
const ASK = [[["IA"], IOWA, IA], [["CA"], SERVER + "ca", many("CA")], [["MN"], SERVER + "mn", many("MN")], [["CO", "UT", "OR", "WA", "OH"], SERVER, f => f.now]];

// ---- The lines
function unpack(file) {
  const lines = file.lines.map(([state, road, f]) => { const l = [], sec = [], cum = []; let x = 0, y = 0, s = 0; for (let i = 0; i < f.length; i += 3) { x += f[i]; y += f[i + 1]; s += f[i + 2]; const p = [x / 1e5, y / 1e5]; cum.push(l.length ? cum.at(-1) + root.drive.meters(l.at(-1), p) : 0); l.push(p); sec.push(s) } return { state, road, shape: l, sec, cum, length: cum.at(-1), on: [] } });
  for (const [id, [n, a, b]] of Object.entries(file.spans)) lines[n].on.push({ id, a, b, sensor: /^(IA|OR|CA|MN)/.test(id) }); return lines;
}
/** The road between two sensors that answer, up to APART from each other: the speed goes evenly from one to the other, in steps. Not where the line leaves the road: there it turns back, or is slow by itself */
const APART = 8900, STEP = 600;
function bent(q, a, b) { const k = Math.round(a) + "|" + Math.round(b), had = (q.bends ??= new Map()).get(k); if (had !== undefined) return had; const D = root.drive; let bad = (b - a) / Math.max(1, D.spot(q, b).sec - D.spot(q, a).sec) < 40 * MPS; for (let d = a - 300; d < b && !bad; d += 300) { const x = D.spot(q, Math.max(0, d)), y = D.spot(q, Math.min(q.length, d + 1500)); bad = D.turned(x.way, y.way) > 150 && D.meters([x.lon, x.lat], [y.lon, y.lat]) < 1100 } q.bends.set(k, bad); return bad }
function between(q, have, clear) {
  const l = have.filter(s => s.sensor).sort((x, y) => x.a + x.b - y.a - y.b), out = []; for (let i = 1; i < l.length; i++) { const x = l[i - 1], y = l[i], len = y.a - x.b; if (len < 1 || (y.a + y.b - x.a - x.b) / 2 > APART || bent(q, x.b, y.a)) continue;
    const n = Math.ceil(len / STEP); for (let k = 0; k < n; k++) { const a = x.b + len * k / n, b = x.b + len * (k + 1) / n, mph = x.mph + (y.mph - x.mph) * (k + .5) / n; out.push({ a, b, sensor: true, secs: (b - a) / (mph * MPS), clear: Math.max(.1, clear(a, b)), at: Math.min(x.at, y.at), mph, est: true, gap: true }) } } return out;
}
/** The traffic now: [{ state, road, times: how many times as long as on a clear road, mph, level, at, l: the line in the direction of travel }]. Where stretches overlap the shortest counts, as it says best where it is slow; where only a longer one is slow, the rest of its delay lies outside the shorter ones */
function now(lines, live, t = Date.now()) {
  const out = []; for (const q of lines) {
    const clear = (a, b) => root.drive.spot(q, b).sec - root.drive.spot(q, a).sec, ok = v => v && t - v[1] * 1000 <= FRESH && v[1] * 1000 - t <= FRESH, mid = s => (s.a + s.b) / 2, good = q.on.filter(s => s.sensor && ok(live[s.id]) && !live[s.id][2]), have = q.on.flatMap(s => { let v = live[s.id]; if (v?.[2]) { let near = BY; for (const g of good) { const d = Math.abs(mid(g) - mid(s)); if (d <= near) { near = d; v = live[g.id] } } } if (!ok(v)) return []; const c = Math.max(1, clear(s.a, s.b)); const secs = s.sensor ? (s.b - s.a) / (v[0] * MPS) : v[0]; return secs / c < .5 || (s.b - s.a) / secs < 1 ? [] : [{ ...s, secs, clear: c, at: v[1] * 1000, mph: v[0], est: !!v[2] }] }).sort((x, y) => x.b - x.a - (y.b - y.a));
    if (!have.length) continue; have.push(...between(q, have, clear)); have.sort((x, y) => x.b - x.a - (y.b - y.a)); const cuts = [...new Set(have.flatMap(s => [s.a, s.b]))].sort((x, y) => x - y), cells = []; for (let i = 1; i < cuts.length; i++) if (cuts[i] - cuts[i - 1] >= 1) cells.push({ a: cuts[i - 1], b: cuts[i], times: null });
    for (const s of have) {   // from the shortest to the longest: each fills what the shorter ones left open, with what is left of its time
      const mine = cells.filter(c => c.a >= s.a && c.b <= s.b), left = mine.filter(c => c.times === null); if (!left.length) continue; const rest = s.secs - mine.reduce((n, c) => n + (c.times === null ? 0 : c.times * clear(c.a, c.b)), 0), need = left.reduce((n, c) => n + clear(c.a, c.b), 0);
      // Whole minutes, and roads that are always a little slower: only a stretch that is slow as a whole has a delay to place, and only one that is more than a minute and a half
      const times = s.secs / s.clear >= 1.25 && need >= 45 && rest - need > 90 ? rest / need : 1; for (const c of left) { c.times = s.sensor ? s.mph >= CLEAR ? Math.min(1, s.secs / s.clear) : s.secs / s.clear : times; c.at = s.at; c.est = s.est; c.gap = !!s.gap }
    }
    let open = null; for (const c of cells) { if (c.times === null) { open = null; continue } const n = level(c.times), k = clear(c.a, c.b); if (open && Math.abs(open.b - c.a) < 1 && open.level === n && open.gap === c.gap) { open.b = c.b; open.clear += k; open.secs += k * c.times; open.est += c.est ? k : 0; open.at = Math.min(open.at, c.at) } else out.push(open = { state: q.state, road: q.road, q, a: c.a, b: c.b, level: n, clear: k, secs: k * c.times, est: c.est ? k : 0, gap: c.gap, at: c.at }) }
  }
  return out.map(({ q, ...o }) => ({ ...o, est: o.est > o.clear / 2, times: o.clear ? Math.min(MOST, o.secs / o.clear) : 1, mph: Math.round((o.b - o.a) / o.secs / MPS), l: root.drive.part(q, o.a, o.b) }));
}

// ---- A drive: where measured stretches lie on it, in its direction, also those that are not slow. [{ a, b, times, level, road, mph, at }]
function onRoute(r, list, near = root.drive.index(r)) {
  const D = root.drive, out = []; for (const s of list) { const cum = [0]; for (let i = 1; i < s.l.length; i++) cum.push(cum[i - 1] + D.meters(s.l[i - 1], s.l[i])); const q = { shape: s.l, cum, sec: cum, length: cum.at(-1) }, n = Math.max(2, Math.ceil(q.length / 120)); let on = null;
    const end = () => { if (on && on.b - on.a > Math.min(250, q.length * .4)) out.push({ a: on.a, b: on.b, times: s.times, level: s.level, road: s.road, mph: s.mph, at: s.at, state: s.state }); on = null };
    for (let i = 0; i <= n; i++) { const p = D.spot(q, q.length * i / n), h = near([p.lon, p.lat], 45), same = h && D.turned(D.spot(r, h.d).way, p.way) < 50; if (!same) { if (on && ++on.miss > 2) end(); continue } if (on && (h.d < on.b - 60 || h.d - on.b > 900)) end(); if (!on) on = { a: h.d, b: h.d, miss: 0 }; else { on.b = Math.max(on.b, h.d); on.miss = 0 } } end();
  } let last = 0; return out.sort((x, y) => x.a - y.a).flatMap(s => { const a = Math.max(s.a, last); if (s.b - a < 50) return []; last = s.b; return [{ ...s, a }] });   // where two roads run together, once
}
/** The seconds from the start to each point of the route with the traffic, or null where it changes nothing. Traffic is what it is now: it counts for a drive that begins within the hour, and for what one reaches within two */
function timed(r, all, start, stops = [], t = Date.now()) {
  const slow = (all ?? []).filter(s => s.level && t - s.at < 1.5 * FRESH); if (!slow.length || start - t > SOON) return null; const stay = d => stops.reduce((n, q) => n + (d > q.d + 1 ? q.stay : 0), 0), out = [r.sec[0]]; let more = 0; for (let i = 1; i < r.sec.length; i++) { const a = r.cum[i - 1], b = r.cum[i], own = r.sec[i] - r.sec[i - 1]; if (b > a && start + (r.sec[i] + more) * 1000 + stay(b) - t < FAR) for (const s of slow) { const on = Math.min(b, s.b) - Math.max(a, s.a); if (on > 0) more += own * on / (b - a) * (s.times - 1) } out.push(r.sec[i] + more) } return more >= 30 ? out : null;
}
/** The delays of a drive as one says them: stretches of the same road close to each other are one. [{ a, b, road, level, more: seconds }] */
function delays(r, p, all) {
  if (!p.sec) return []; const D = root.drive, out = []; for (const s of all ?? []) { if (!s.level) continue; const more = D.secs(r, p, s.b) - D.secs(r, p, s.a) - (D.spot(r, s.b).sec - D.spot(r, s.a).sec); if (more < 20) continue; const l = out.at(-1); if (l && l.road === s.road && s.a - l.b < 8000) { if (s.b > l.b) { l.more += more * (s.b - Math.max(s.a, l.b)) / (s.b - s.a); l.b = s.b } l.level = Math.max(l.level, s.level) } else out.push({ a: s.a, b: s.b, road: s.road, level: s.level, more }) }
  return out.filter(q => q.more >= 100);
}
root.traffic = { who, delays, READY,  READ, ASK, SERVER, LEVELS, NAMES, FRESH, SOON, level, unpack, now, onRoute, timed };
})(globalThis);
