// Weather warnings: their areas on the map (off until asked for), and those that a drive passes through. The areas are from the National Weather Service; Canada's are drawn by its own service, and asked for at a point
"use strict";
(root => {
const WWA = "https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer/1/query?", CANADA = "https://api.weather.gc.ca/collections/weather-alerts/items?", SEA = new Set(["SC", "GL", "SR", "SE", "MA", "HF", "RB", "SI", "BW", "MF", "UP", "BH", "RP", "LO"]);   // for boats and beaches
const when = s => { const v = Date.parse(s ?? ""); return Number.isFinite(v) ? v : null }, high = s => s[0].toUpperCase() + s.slice(1);
const COUNT = WWA + "where=1%3D1&returnCountOnly=true&f=json";   // of the whole country: none only while the list is made anew
const areas = (box, fine) => WWA + new URLSearchParams({ where: "1=1", geometry: box.map(v => v.toFixed(3)).join(), geometryType: "esriGeometryEnvelope", inSR: 4326, outSR: 4326, outFields: "prod_type,phenom,sig,url,onset,ends,expiration,cap_id,wfo,event", maxAllowableOffset: fine.toFixed(4), geometryPrecision: 4, f: "geojson" });
/** The name that a warning keeps when it is extended or changed: its office, kind and number of the year. null: it has none */
const named = l => l.every(v => v?.trim()) ? l.map(v => v.trim()).join(".") : null, numbered = p => { const m = /^\/?\w\.\w{3}\.(\w{4})\.(\w\w)\.(\w)\.(\d{4})/.exec(p.parameters?.VTEC?.[0] ?? ""); return m ? m.slice(1).join(".") : p.id };
/** [{ title, sort: "warning", "watch" or "other", from, until, url, geometry, box }] */
function read(answer) {
  if (!Array.isArray(answer.features)) throw Error("form"); return answer.features.filter(f => f.geometry && !SEA.has(f.properties.phenom)).map(({ geometry, properties: p }) => {
    const all = (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates), xs = all.flatMap(q => q[0].map(v => v[0])), ys = all.flatMap(q => q[0].map(v => v[1])), least = l => l.reduce((a, b) => Math.min(a, b)), most = l => l.reduce((a, b) => Math.max(a, b));
    return { id: named([p.wfo, p.phenom, p.sig, p.event]) ?? p.cap_id, title: p.prod_type, sort: p.sig === "W" || / warning$/i.test(p.prod_type) ? "warning" : p.sig === "A" ? "watch" : "other", from: when(p.onset), until: when(p.ends) ?? when(p.expiration), url: /^https:\/\/api\.weather\.gov\//.test(p.url ?? "") ? p.url : null, geometry, all, box: [least(xs), least(ys), most(xs), most(ys)] };
  });
}
const ring = (l, x, y) => { let on = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i][1] > y !== l[j][1] > y && x < (l[j][0] - l[i][0]) * (y - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) on = !on; return on };
const holds = (w, x, y) => x >= w.box[0] && x <= w.box[2] && y >= w.box[1] && y <= w.box[3] && w.all.some(([out, ...holes]) => ring(out, x, y) && !holes.some(h => ring(h, x, y)));
/** Those that places on the way lie in, each once: { ..., at: the distances }. spots: [{ d, lon, lat }] */
function along(list, spots) { const by = new Map(); for (const w of list) { const at = spots.filter(s => holds(w, s.lon, s.lat)).map(s => s.d); if (!at.length) continue; const k = (w.id ?? w.title) + w.from + w.until, was = by.get(k); if (was) was.at = [...new Set([...was.at, ...at])].sort((a, b) => a - b); else by.set(k, { ...w, at }) } return [...by.values()] }
const GRAVE = /^(tornado|severe thunderstorm|flash flood|extreme wind) (warning|emergency)/i, area = (title, g) => { if (!GRAVE.test(title) || !/Polygon$/.test(g?.type ?? "")) return {}; const all = g.type === "Polygon" ? [g.coordinates] : g.coordinates, p = all.flatMap(q => q[0]), xs = p.map(v => v[0]), ys = p.map(v => v[1]); return { all, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] } };   // these are shown on the map as they are told (storm.js)
const LEVELS = { Extreme: 3, Severe: 3, Moderate: 2, Minor: 1 }, told = p => ({ text: [p.description, p.instruction].filter(Boolean).join("\n\n"), by: p.senderName ?? "National Weather Service", level: LEVELS[p.severity] ?? 1 });
const canada = (lon, lat) => CANADA + new URLSearchParams({ f: "json", lang: "en", limit: 50, bbox: [lon - 5e-4, lat - 5e-4, lon + 5e-4, lat + 5e-4].map(v => v.toFixed(4)) });
const readCanada = (answer, now) => (answer.features ?? []).map(f => ({ ...f.properties, geometry: f.geometry, key: String(f.id ?? "").split("_")[0] })).filter(p => p.alert_name_en && !/ended|cancel/i.test(p.status_en ?? "") && !(when(p.expiration_datetime) < now)).map(p => ({ id: p.key ? `${p.alert_name_en} ${p.key}` : p.alert_name_en, title: high(p.alert_name_en), sort: p.alert_type === "warning" ? "warning" : p.alert_type === "watch" ? "watch" : "other", level: p.alert_type === "warning" ? 3 : p.alert_type === "watch" ? 2 : 1, from: when(p.validity_datetime), until: when(p.event_end_datetime) ?? when(p.expiration_datetime), text: p.alert_text_en ?? "", by: "Environment Canada", ...area(p.alert_name_en, p.geometry) }));
/** What was known before goes on beside the new: outside of the part that was looked at, and everywhere if not all could be had, until it ends */
function kept(old, list, sure, span, now = Date.now()) {
  for (const w of old) { if (w.until !== null && w.until <= now) continue; const at = w.at.filter(d => !sure || span && (d < span[0] || d > span[1])); if (!at.length) continue; const same = list.find(q => q.id && q.id === w.id); if (same) same.at = [...new Set([...same.at, ...at])].sort((a, b) => a - b); else list.push({ ...w, at }) } return list;
}
/** The official weather warnings on the way. In the US by their areas, or at some places if those cannot be had; in Canada at some places. Each apart, so that a failure is said. span: only this part of the way is looked at, [from, to] in meters, and what is known of the rest stays */
const words = new Map();   // of each warning by its address, as they are asked for every few minutes on a drive
async function onWay(r, ask, span = null) {
  const old = r.warned ?? [], here = s => !span || s.d >= span[0] && s.d <= span[1]; let sure = false;
  const n = Math.round(r.length / root.drive.gapOf(r)), coarse = Array.from({ length: n + 1 }, (_, i) => root.drive.spot(r, r.length * i / n)).map((s, i) => ({ d: r.length * i / n, lon: s.lon, lat: s.lat })), many = Math.min(900, Math.max(20, Math.ceil(r.length / 1500))), fine = Array.from({ length: many + 1 }, (_, i) => { const d = r.length * i / many, s = root.drive.spot(r, d); return { d, lon: s.lon, lat: s.lat } });
  const north = s => s.lat > 49.002 || s.lat > 48.3 && s.lon < -123.3 && s.lat > 48.45, found = new Map(); let failed = false; const put = (k, w, d) => found.has(k) ? found.get(k).at.push(d) : found.set(k, { ...w, at: [d] });
  const south = fine.filter(s => here(s) && !north(s)); let left = coarse.filter(s => here(s) && north(s)), exact = []; if (!south.length) sure = true;
  if (south.length) try {
    const xs = south.map(s => s.lon), ys = south.map(s => s.lat), areal = read(await ask(areas([Math.min(...xs) - .01, Math.min(...ys) - .01, Math.max(...xs) + .01, Math.max(...ys) + .01], .003), 25000)), got = along(areal, south); if (areal.length) sure = true; else left = coarse.filter(here);   // the list of areas is empty for a while each time it is made anew: the places are asked too
    exact = await Promise.all(got.map(async w => { let more = { text: "", by: "National Weather Service", level: w.sort === "warning" ? 3 : w.sort === "watch" ? 2 : 1 }; if (w.url) try { more = words.get(w.url) ?? told((await ask(w.url, 15000)).properties); words.set(w.url, more) } catch {} return { id: w.id, title: w.title, sort: w.sort, from: w.from, until: w.until, at: w.at, gap: 2 * r.length / many, ...area(w.title, w.geometry), ...more } }));
  } catch { left = coarse.filter(here) }
  const work = async () => { while (left.length) { const s = left.shift(); try {
    if (north(s)) for (const w of readCanada(await ask(canada(s.lon, s.lat), 15000), Date.now())) put(w.id, w, s.d);
    else { const a = await ask(`https://api.weather.gov/alerts/active?point=${s.lat.toFixed(4)},${s.lon.toFixed(4)}`, 15000); for (const { properties: p, geometry } of a.features ?? []) put(numbered(p) ?? p.event + p.onset + p.ends, { id: numbered(p), title: p.event, sort: / warning$/i.test(p.event) ? "warning" : / watch$/i.test(p.event) ? "watch" : "other", from: Date.parse(p.onset ?? p.effective) || null, until: Date.parse(p.ends ?? p.expires) || null, ...area(p.event, geometry), ...told(p) }, s.d) }
  } catch { failed = true } } }; await Promise.all([work(), work(), work()]); r.warned = kept(old, [...exact, ...found.values()], sure && !failed, span); r.warnFailed = failed;
}
root.alerts = { GRAVE, area, kept, numbered, areas, read, holds, along, told, canada, readCanada, onWay };
if (!root.ahead) return;

const { map, hooks, dressed, el, bubble, date, clock } = ahead, NONE = { type: "FeatureCollection", features: [] }, ask = async (url, ms = 20000) => { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw Error(r.status); return r.json() };
let list = [], had = null, timer, turn = 0; const on = () => hooks.alerting(), TONE = (w, a, o) => ["match", ["get", "sort"], "warning", w, "watch", a, o];
const shapes = () => ({ type: "FeatureCollection", features: on() ? list.map((w, i) => ({ type: "Feature", properties: { i, sort: w.sort, order: { warning: 2, watch: 1 }[w.sort] ?? 0 }, geometry: w.geometry })) : [] });
async function load() {
  if (!ahead.ready || !map.getSource("alerts")) return; map.setLayoutProperty("alerts-canada", "visibility", on() ? "visible" : "none"); if (!on()) { map.getSource("alerts").setData(NONE); return } if (document.hidden) return;
  const b = map.getBounds(), w = b.getEast() - b.getWest(), h = b.getNorth() - b.getSouth(), zoom = map.getZoom(), inside = had && had.box[0] <= b.getWest() && had.box[1] <= b.getSouth() && had.box[2] >= b.getEast() && had.box[3] >= b.getNorth() && zoom - had.zoom < 2;
  if (inside && Date.now() - had.at < 5 * 6e4) { map.getSource("alerts").setData(shapes()); return }
  const mine = ++turn, box = [b.getWest() - w / 4, Math.max(10, b.getSouth() - h / 4), b.getEast() + w / 4, Math.min(75, b.getNorth() + h / 4)]; try { const got = read(await ask(areas(box, w / 1500))); if (!got.length && !(await ask(COUNT)).count) throw Error("made anew"); if (mine !== turn) return; list = got; had = { box, zoom, at: Date.now() }; hooks.alerted?.("") } catch { if (mine === turn) { if (had && Date.now() - had.at > 36e5) list = []; hooks.alerted?.("Could not be loaded"); clearTimeout(timer); timer = setTimeout(load, 3e4) } } map.getSource("alerts")?.setData(shapes());
}
const later = () => { clearTimeout(timer); timer = setTimeout(load, 300) }; map.on("moveend", later); setInterval(later, 5 * 6e4); document.addEventListener("visibilitychange", later); hooks.warnings = later;
/** A click on an area: all that holds there. The words of each are asked for when it is opened */
hooks.alert = e => {
  if (!on() || !map.getLayer("alerts")) return false; const { lng, lat } = e.lngLat, here = list.filter(w => holds(w, lng, lat)), north = ["BC", "AB", "SK", "MB", "ON", "QC", "NB", "NS", "PE", "NL", "YT", "NT", "NU"].includes(ahead.stateAt(lng, lat)); if (!here.length && !north) return false;
  const span = w => [w.from > Date.now() ? `From ${clock(w.from)}` : "", w.until ? `until ${clock(w.until)}` : ""].filter(Boolean).join(", "), one = w => { const text = el("p", { textContent: w.text ?? "Loading…" }), d = el("details", {}, el("summary", {}, el("b", { className: w.sort, textContent: w.title }), el("small", { textContent: high(span(w) || " ") })), text); if (w.text === undefined) d.ontoggle = async () => { if (!d.open || w.got) return; try { w.got = told((await ask(w.url)).properties); text.textContent = w.got.text } catch { text.textContent = "The text could not be loaded." } }; return d };
  const sorted = l => l.sort((a, b) => ["warning", "watch", "other"].indexOf(a.sort) - ["warning", "watch", "other"].indexOf(b.sort)), once = l => [...new Map(l.map(w => [w.title + w.from + w.until, w])).values()], box = el("div", { className: "alerts" }, ...sorted(once(here)).map(one));
  if (!north) { bubble([lng, lat], [box]); return true } const wait = el("p", { textContent: "Loading…" }); box.append(wait); bubble([lng, lat], [box]);
  ask(canada(lng, lat)).then(a => { const l = readCanada(a, Date.now()); wait.replaceWith(...l.length ? sorted(once(l)).map(one) : [here.length ? "" : el("p", { textContent: "No weather warning here." })]) }, () => { wait.textContent = "The warnings could not be loaded." }); return true;
};
// Last, as it runs at once where the map is ready before this script
dressed.push((under, night) => {
  const first = map.getStyle().layers.find(l => l.type === "line" && /^(highway|road|bridge|tunnel|railway)/.test(l.id))?.id, color = TONE(night ? "#ff6b62" : "#d32f2f", night ? "#ffa64d" : "#ef7d00", night ? "#e8d05a" : "#c9a400");
  map.addSource("alerts", { type: "geojson", data: shapes() }); map.addSource("alerts-canada", { type: "raster", tileSize: 512, bounds: [-141, 41.6, -52, 75], attribution: "Environment and Climate Change Canada", tiles: ["https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetMap&layers=Current-Alerts&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=512&height=512&format=image/png&transparent=true"] });
  map.addLayer({ id: "alerts-canada", type: "raster", source: "alerts-canada", layout: { visibility: on() ? "visible" : "none" }, paint: { "raster-opacity": night ? .28 : .4 } }, first);
  map.addLayer({ id: "alerts", type: "fill", source: "alerts", layout: { "fill-sort-key": ["get", "order"] }, paint: { "fill-color": color, "fill-opacity": night ? .2 : .17 } }, first);
  map.addLayer({ id: "alerts-edge", type: "line", source: "alerts", layout: { "line-sort-key": ["get", "order"] }, paint: { "line-color": color, "line-width": 1.3, "line-opacity": .85 } }, first); later();
});
})(globalThis);
