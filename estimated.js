// Where no one reports what lies on the road: an estimate from the weather of the last day, drawn dashed along the roads of the map: from the collector's file (lies.js), and beyond it from Open-Meteo (estimate in drive.js)
"use strict";
(root => {
const CLASSES = ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"], SMALL = new Set(["tertiary", "minor", "service"]), LEAST = 5, CLOSE = 8, MOST = 60, STEPS = [.05, .1, .25, .5, 1], KEEP = 3 * 36e5, FEW = 150;   // FEW: places asked for in 10 minutes at most; the forecast of a drive comes from the same free service
const cell = (v, step) => Math.floor(v / step + 1e-9);
/** The size of the squares, in degrees, so that a view has at most so many */
const stepOf = ([w, s, e, n]) => STEPS.find(q => (Math.ceil((e - w) / q) + 1) * (Math.ceil((n - s) / q) + 1) <= MOST) ?? null;
/** Where the reports say something: is a place within about 300 m of one of these lines? */
function covered(lines, NEAR = .003, box) {   // NEAR: more on the coarser roads of a map from afar, less close up, so that the streets beside a reported road keep their estimate. box: only there
  const set = new Set(), put = (x, y) => (!box || x > box[0] - .02 && x < box[2] + .02 && y > box[1] - .02 && y < box[3] + .02) && set.add(Math.round(x / NEAR) + "/" + Math.round(y / NEAR));
  for (const l of lines) for (let i = 0; i < l.length; i++) { put(...l[i]); if (!i) continue; const [a, b] = l[i - 1], [c, d] = l[i], n = Math.min(4000, Math.ceil(Math.max(Math.abs(c - a), Math.abs(d - b)) / NEAR)); for (let k = 1; k < n; k++) put(a + (c - a) * k / n, b + (d - b) * k / n) }
  return (x, y) => { const p = Math.round(x / NEAR), q = Math.round(y / NEAR); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) if (set.has(p + u + "/" + (q + v))) return true; return false };
}
/** Cuts the roads into the parts that lie in one square and that no report covers: Map of square → { at: a place on a road, parts } */
function cut(roads, step, told) {
  const out = new Map(), long = Math.min(step / 4, .02);
  for (const road of roads) {
    let run = null, on = null; const end = () => { if (run?.length > 1) { const [x, y] = run[run.length >> 1]; if (!out.has(on)) out.set(on, { at: [x, y], parts: [] }); out.get(on).parts.push(run) } run = null };
    for (let i = 1; i < road.length; i++) {
      const [a, b] = road[i - 1], [c, d] = road[i], n = Math.max(1, Math.ceil(Math.max(Math.abs(c - a), Math.abs(d - b)) / long));
      for (let k = 0; k < n; k++) { const p = [a + (c - a) * k / n, b + (d - b) * k / n], q = [a + (c - a) * (k + 1) / n, b + (d - b) * (k + 1) / n], x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2, key = `${step}/${cell(x, step)}/${cell(y, step)}`; if (told(x, y)) { end(); continue } if (!run || key !== on) { end(); on = key; run = [p] } run.push(q) }
    }
    end();
  }
  return out;
}
/** The parts of the roads that no report covers, by what lies there: { 1: wet, 2: snow or ice, 3: the same, for the chain controls there }. lie(x, y): lies.at; long: degrees between two looks */
function sorted(roads, lie, told, long) {
  const out = { 1: [], 2: [], 3: [] };
  for (const road of roads) {
    let run = null, on = 0; const end = () => { if (run) out[on].push(run); run = null };
    for (let i = 1; i < road.length; i++) {
      const [a, b] = road[i - 1], [c, d] = road[i], n = Math.max(1, Math.ceil(Math.max(Math.abs(c - a), Math.abs(d - b)) / long));
      for (let k = 0; k < n; k++) { const p = [a + (c - a) * k / n, b + (d - b) * k / n], q = [a + (c - a) * (k + 1) / n, b + (d - b) * (k + 1) / n], x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2, is = lie(x, y); if (!is || told(x, y)) { end(); continue } if (!run || is !== on) { end(); on = is; run = [p] } run.push(q) }
    }
    end();
  }
  return out;
}
/** Chain controls that hold now, as lines: there lies snow or ice, whatever the weather says */
const chained = (reports, now = Date.now()) => reports.filter(r => r.kind === "chains" && !(r.from > now) && !(r.until !== null && r.until <= now)).flatMap(r => r.l ?? (r.p ? [[r.p]] : []));
root.estimated = { chained, stepOf, covered, cut, sorted, LEAST };
if (!root.ahead) return;

const { map, hooks, dressed, WIDE, el, bubble } = ahead, NONE = { type: "FeatureCollection", features: [] }, known = new Map(); let data = NONE, busy = false, again = false, spent = 0, ended = 0, rest = 0, asked = [], timer;
const draw = d => { data = d; map.getSource("guess")?.setData(d) };
async function ask(want) {   // the weather at the squares that are not known yet
  const now = Date.now(); asked = asked.filter(t => now - t < 6e5); want = want.slice(0, Math.max(0, FEW - asked.length)); asked.push(...want.map(() => now)); for (let i = 0; i < want.length; i += 50) {
    const some = want.slice(i, i + 50), places = some.map(([, q]) => ({ lon: q.at[0], lat: q.at[1], d: 0 })), r = await fetch(drive.pastAsk(places).replace("forecast_days=10", "forecast_days=1"), { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw Error(r.status); const past = drive.readPast(await r.json(), places); some.forEach(([k], j) => known.set(k, { asked: now, past: past[j] }));
  }
  if (known.size > 3000) for (const k of [...known.keys()].slice(0, known.size - 3000)) known.delete(k);
}
let hills = null;   // shade.over of the view, where it is known
async function work() {
  if (busy) { again = true; return } if (!ahead.ready || document.hidden) return; if (!hooks.guessing() || map.getZoom() < LEAST) { if (data !== NONE) draw(NONE); return }
  let began = 0; busy = true; try {
    const m = await lies.newest(), zoom = map.getZoom(), b = map.getBounds(), box = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], step = stepOf(box), source = Object.entries(map.getStyle().sources).find(([, s]) => s.type === "vector")?.[0]; if (!source) return; began = performance.now();
    const all = map.querySourceFeatures(source, { sourceLayer: "transportation", filter: ["in", ["get", "class"], ["literal", CLASSES]] }).flatMap(f => (f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.type === "MultiLineString" ? f.geometry.coordinates : []).map(l => ({ l, small: SMALL.has(f.properties.class) }))).filter(({ l }) => l.some(([x, y]) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3])), roads = [false, true].map(s => all.filter(r => r.small === s).map(r => r.l));
    const reports = ahead.reports.filter(r => r.kind === "surface" && r.l).flatMap(r => r.l).filter(l => l.some(([x, y]) => x >= box[0] - 1 && x <= box[2] + 1 && y >= box[1] - 1 && y <= box[3] + 1)), near = zoom >= 11 ? [.001, .0004] : [.003 * 2 ** Math.max(0, 8 - zoom)], told = near.map(q => covered(reports, q, zoom >= 11 ? box : null)); told[1] ??= told[0]; const chains = covered(chained(ahead.every).filter(l => l.some(([x, y]) => x >= box[0] - 1 && x <= box[2] + 1 && y >= box[1] - 1 && y <= box[3] + 1)), Math.max(.003, near[0]), zoom >= 11 ? box : null), beyond = zoom >= CLOSE && step, squares = new Map(), t = Date.now(), dark = m && zoom >= 11 && roads.some((l, s) => l.some(r => [r[0], r.at(-1)].some(([x, y]) => lies.at(m, x, y, s) !== lies.at(m, x, y, s, true)))) ? await shade.over(box).catch(() => null) : null,   // the ground is only looked at where shade makes a difference
      parts = (hills = dark || null, 0) || roads.flatMap((l, s) => Object.entries(sorted(l, (x, y) => chains(x, y) ? 3 : m && lies.at(m, x, y, s, dark?.(x, y)), told[s], dark ? .002 : .02 * 2 ** Math.max(0, 8 - zoom))).map(([is, l]) => ({ is, s, l })));
    if (beyond) roads.forEach((l, s) => { for (const [k, q] of cut(l, step, (x, y) => told[s](x, y) || chains(x, y) || m && lies.at(m, x, y) !== null)) squares.has(k) ? squares.get(k).parts.push(...q.parts) : squares.set(k, q) });
    const want = [...squares].filter(([k]) => !(t - known.get(k)?.asked < KEEP)); if (want.length && t > rest) try { await ask(want) } catch { rest = Date.now() + 6e5 }   // a service that refuses is left alone for ten minutes
    hooks.guessTrouble?.(hooks.guessing() && !m && (beyond ? squares.size && ![...squares.keys()].some(k => known.has(k)) : all.length) ? "Could not be loaded" : "");
    const by = {}; for (const [k, q] of squares) { const p = known.get(k)?.past, is = p && drive.estimate([p], 0, Date.now()); if (is && hooks.guessing()) (by[is + "|" + k] ??= { is, k, l: [] }).l.push(...q.parts) }
    draw({ type: "FeatureCollection", features: [...(hooks.guessing() ? parts : []).filter(({ l }) => l.length).map(({ is, s, l }) => ({ type: "Feature", properties: { is: lies.NAMES[Math.min(2, is)], ...(is > 2 && { chains: 1 }), ...(s && { small: 1 }) }, geometry: { type: "MultiLineString", coordinates: l } })), ...Object.values(by).map(({ is, k, l }) => ({ type: "Feature", properties: { is, k }, geometry: { type: "MultiLineString", coordinates: l } }))] });
  } finally { busy = false; ended = performance.now(); if (began) spent = ended - began; if (again) { again = false; later() } }
}
/** While the map follows the car it moves every second: then it is worked out only so often that it takes a small part of the time */
const later = () => { clearTimeout(timer); timer = setTimeout(work, Math.max(500, Math.min(8000, spent * 25) - (performance.now() - ended))) };
map.on("moveend", later); map.on("sourcedata", e => { if (e.sourceId !== "guess" && e.tile && e.isSourceLoaded) later() }); document.addEventListener("visibilitychange", later); setInterval(later, 10 * 6e4); hooks.guessed = () => { spent = 0; later() };
/** A click on an estimate: what it says, and from what */
hooks.guess = e => {
  if (!map.getLayer("guess")) return false; const f = map.queryRenderedFeatures([[e.point.x - 8, e.point.y - 8], [e.point.x + 8, e.point.y + 8]], { layers: ["guess"] })[0]; if (f?.properties.chains) { bubble([e.lngLat.lng, e.lngLat.lat], [el("header", {}, el("div", {}, el("h2", { textContent: "Snow or ice on the road" }), el("div", { textContent: "Assumed from the chain controls here" }))), el("p", { textContent: "No report of the road itself." })]); return true } const q = f && !f.properties.k && lies.fresh() && lies.facts(lies.fresh(), e.lngLat.lng, e.lngLat.lat), p = f && known.get(f.properties.k)?.past; if (!p && !q) return false;
  const n = p && Math.round((Date.now() - p.t) / 36e5), sum = (l, c) => l.slice(Math.max(0, n - c + 1), n + 1).reduce((a, v) => a + (v ?? 0), 0), now = q ? q.temp : p.temp[n], deep = q ? q.deep ?? 0 : (p.deep[n] ?? 0) * 39.4, snow = q ? q.snow ?? 0 : sum(p.snow, 24) / 2.54, rain = q ? q.rain ?? 0 : sum(p.water, 24) / 25.4, inch = v => { const w = units.deep(v); return `${w < .1 ? "under 0.1" : w.toFixed(1)} ${units.inches}` };
  bubble([e.lngLat.lng, e.lngLat.lat], [el("header", {}, el("div", {}, el("h2", { textContent: f.properties.is === "Wet" ? "Wet road possible" : "Snow or ice possible" }), el("div", { textContent: "Estimated from the weather" }))), el("p", { textContent: "No report for this road." }), el("p", { className: "soft", textContent: [`${units.temp(now)}${units.degree} now`, snow >= .05 && `${inch(snow)} of snow in 24 hours`, snow < .5 && deep >= 1 && f.properties.is !== "Wet" && `${inch(deep)} of snow on the ground`, q && hills?.(e.lngLat.lng, e.lngLat.lat) && "in the shade of hills", rain >= .01 && snow < .05 && `${inch(rain)} of rain in 24 hours`].filter(Boolean).join(", ") })]); return true;
};
// Last, as it runs at once where the map is ready before this script
dressed.push((under, night) => {
  map.addSource("guess", { type: "geojson", data });
  map.addLayer({ id: "guess", type: "line", source: "guess", layout: { "line-cap": "butt", "line-join": "round" }, paint: { "line-color": ["match", ["get", "is"], "Wet", night ? "#7fa0bb" : "#6f90aa", "#4aa3f0"], "line-width": ["interpolate", ["linear"], ["zoom"], 5, ["match", ["get", "is"], "Wet", 1, 1.8], 7, ["match", ["get", "is"], "Wet", 1.6, 2.6], 13, ["*", ["match", ["get", "is"], "Wet", 3, 5], ["case", ["has", "small"], .5, 1]], 16, ["match", ["get", "is"], "Wet", 3, 5]], "line-dasharray": [2, 1.4] } }, map.getLayer("chosen") ? "chosen" : under); later();
});
})(globalThis);
