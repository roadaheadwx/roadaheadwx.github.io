// Weather warnings: their areas on the map (off until asked for), and those that a drive passes through. The areas are from the National Weather Service; Canada's are drawn by its own service, and asked for at a point
"use strict";
(root => {
const WWA = "https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer/1/query?", CANADA = "https://api.weather.gc.ca/collections/weather-alerts/items?", SEA = new Set(["SC", "GL", "SR", "SE", "MA", "HF", "RB", "SI", "BW", "MF", "UP", "BH", "RP", "LO"]);   // for boats and beaches
const when = s => { const v = Date.parse(s ?? ""); return Number.isFinite(v) ? v : null }, high = s => s[0].toUpperCase() + s.slice(1);
const areas = (box, fine) => WWA + new URLSearchParams({ where: "1=1", geometry: box.map(v => v.toFixed(3)).join(), geometryType: "esriGeometryEnvelope", inSR: 4326, outSR: 4326, outFields: "prod_type,phenom,sig,url,onset,ends,expiration,cap_id", maxAllowableOffset: fine.toFixed(4), geometryPrecision: 4, f: "geojson" });
/** [{ title, sort: "warning", "watch" or "other", from, until, url, geometry, box }] */
function read(answer) {
  if (!Array.isArray(answer.features)) throw Error("form"); return answer.features.filter(f => f.geometry && !SEA.has(f.properties.phenom)).map(({ geometry, properties: p }) => {
    const all = (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates), xs = all.flatMap(q => q[0].map(v => v[0])), ys = all.flatMap(q => q[0].map(v => v[1])), least = l => l.reduce((a, b) => Math.min(a, b)), most = l => l.reduce((a, b) => Math.max(a, b));
    return { id: p.cap_id, title: p.prod_type, sort: p.sig === "W" || / warning$/i.test(p.prod_type) ? "warning" : p.sig === "A" ? "watch" : "other", from: when(p.onset), until: when(p.ends) ?? when(p.expiration), url: /^https:\/\/api\.weather\.gov\//.test(p.url ?? "") ? p.url : null, geometry, all, box: [least(xs), least(ys), most(xs), most(ys)] };
  });
}
const ring = (l, x, y) => { let on = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i][1] > y !== l[j][1] > y && x < (l[j][0] - l[i][0]) * (y - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) on = !on; return on };
const holds = (w, x, y) => x >= w.box[0] && x <= w.box[2] && y >= w.box[1] && y <= w.box[3] && w.all.some(([out, ...holes]) => ring(out, x, y) && !holes.some(h => ring(h, x, y)));
/** Those that places on the way lie in, each once: { ..., at: the distances }. spots: [{ d, lon, lat }] */
function along(list, spots) { const by = new Map(); for (const w of list) { const at = spots.filter(s => holds(w, s.lon, s.lat)).map(s => s.d); if (!at.length) continue; const k = w.title + w.from + w.until, was = by.get(k); if (was) was.at = [...new Set([...was.at, ...at])].sort((a, b) => a - b); else by.set(k, { ...w, at }) } return [...by.values()] }
const LEVELS = { Extreme: 3, Severe: 3, Moderate: 2, Minor: 1 }, told = p => ({ text: [p.description, p.instruction].filter(Boolean).join("\n\n"), by: p.senderName ?? "National Weather Service", level: LEVELS[p.severity] ?? 1 });
const canada = (lon, lat) => CANADA + new URLSearchParams({ f: "json", lang: "en", limit: 50, bbox: [lon - 5e-4, lat - 5e-4, lon + 5e-4, lat + 5e-4].map(v => v.toFixed(4)) });
const readCanada = (answer, now) => (answer.features ?? []).map(f => f.properties).filter(p => p.alert_name_en && !/ended|cancel/i.test(p.status_en ?? "") && !(when(p.expiration_datetime) < now)).map(p => ({ title: high(p.alert_name_en), sort: p.alert_type === "warning" ? "warning" : p.alert_type === "watch" ? "watch" : "other", level: p.alert_type === "warning" ? 3 : p.alert_type === "watch" ? 2 : 1, from: when(p.validity_datetime), until: when(p.event_end_datetime) ?? when(p.expiration_datetime), text: p.alert_text_en ?? "", by: "Environment Canada" }));
root.alerts = { areas, read, holds, along, told, canada, readCanada };
if (!root.ahead) return;

const { map, hooks, dressed, el, bubble, date, clock } = ahead, NONE = { type: "FeatureCollection", features: [] }, ask = async (url, ms = 20000) => { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw Error(r.status); return r.json() };
let list = [], had = null, timer, turn = 0; const on = () => hooks.alerting(), TONE = (w, a, o) => ["match", ["get", "sort"], "warning", w, "watch", a, o];
const shapes = () => ({ type: "FeatureCollection", features: on() ? list.map((w, i) => ({ type: "Feature", properties: { i, sort: w.sort, order: { warning: 2, watch: 1 }[w.sort] ?? 0 }, geometry: w.geometry })) : [] });
dressed.push((under, night) => {
  const first = map.getStyle().layers.find(l => l.type === "line" && /^(highway|road|bridge|tunnel|railway)/.test(l.id))?.id, color = TONE(night ? "#ff6b62" : "#d32f2f", night ? "#ffa64d" : "#ef7d00", night ? "#e8d05a" : "#c9a400");
  map.addSource("alerts", { type: "geojson", data: shapes() }); map.addSource("alerts-canada", { type: "raster", tileSize: 512, bounds: [-141, 41.6, -52, 75], attribution: "Environment and Climate Change Canada", tiles: ["https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetMap&layers=Current-Alerts&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=512&height=512&format=image/png&transparent=true"] });
  map.addLayer({ id: "alerts-canada", type: "raster", source: "alerts-canada", layout: { visibility: on() ? "visible" : "none" }, paint: { "raster-opacity": night ? .28 : .4 } }, first);
  map.addLayer({ id: "alerts", type: "fill", source: "alerts", layout: { "fill-sort-key": ["get", "order"] }, paint: { "fill-color": color, "fill-opacity": night ? .2 : .17 } }, first);
  map.addLayer({ id: "alerts-edge", type: "line", source: "alerts", layout: { "line-sort-key": ["get", "order"] }, paint: { "line-color": color, "line-width": 1.3, "line-opacity": .85 } }, first); later();
});
async function load() {
  if (!ahead.ready || !map.getSource("alerts")) return; map.setLayoutProperty("alerts-canada", "visibility", on() ? "visible" : "none"); if (!on()) { map.getSource("alerts").setData(NONE); return } if (document.hidden) return;
  const b = map.getBounds(), w = b.getEast() - b.getWest(), h = b.getNorth() - b.getSouth(), zoom = map.getZoom(), inside = had && had.box[0] <= b.getWest() && had.box[1] <= b.getSouth() && had.box[2] >= b.getEast() && had.box[3] >= b.getNorth() && zoom - had.zoom < 2;
  if (inside && Date.now() - had.at < 5 * 6e4) { map.getSource("alerts").setData(shapes()); return }
  const mine = ++turn, box = [b.getWest() - w / 4, Math.max(10, b.getSouth() - h / 4), b.getEast() + w / 4, Math.min(75, b.getNorth() + h / 4)]; try { const got = read(await ask(areas(box, w / 1500))); if (mine !== turn) return; list = got; had = { box, zoom, at: Date.now() }; hooks.alerted?.("") } catch { if (mine === turn) { if (had && Date.now() - had.at > 36e5) list = []; hooks.alerted?.("Could not be loaded"); clearTimeout(timer); timer = setTimeout(load, 3e4) } } map.getSource("alerts")?.setData(shapes());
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
})(globalThis);
