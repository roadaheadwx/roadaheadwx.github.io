// The map of road reports, its list and the notes on what is not covered
"use strict";
(() => {
const $ = id => document.getElementById(id), el = (tag, set = {}, ...kids) => { const e = Object.assign(document.createElement(tag), set); e.append(...kids.filter(k => k !== null && k !== undefined && k !== "")); return e }, HOUR = 36e5, MANY = 80, SOON = 24 * HOUR;
const kept = (() => { try { return JSON.parse(localStorage.getItem("roadahead")) ?? {} } catch { return {} } })(), keep = () => { try { localStorage.setItem("roadahead", JSON.stringify(kept)) } catch {} };
// name, color, and the sign in a 24 by 24 box
const KIND = {
  closed: ["Closed", "#c62828", '<path stroke="#fff" stroke-width="3.4" stroke-linecap="round" d="M7 12h10"/>'],
  chains: ["Chains", "#6a35b5", '<g fill="none" stroke="#fff" stroke-width="2"><rect x="5" y="9" width="8" height="6" rx="3"/><rect x="11" y="9" width="8" height="6" rx="3"/></g>'],
  incident: ["Incidents", "#c74a00", '<path stroke="#fff" stroke-width="2.8" stroke-linecap="round" d="M12 6.5v6.2M12 17v.1"/>'],
  surface: ["Snow and ice", "#1565c0", '<path stroke="#fff" stroke-width="1.9" stroke-linecap="round" d="M12 6v12M6.8 9l10.4 6M17.2 9 6.8 15"/>'],
  work: ["Roadwork", "#f2b705", '<path fill="#222" d="M10.6 6.5h2.8l3.4 10H7.2z"/><path stroke="#f2b705" stroke-width="1.6" d="M9 12.6h6"/>'],
  limit: ["Vehicle limits", "#546571", '<path fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M6 8v8M18 8v8M8.5 12h7"/>'] };
// The kinds of incident, in the color of the incidents
const W2 = 'fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"', TYPE = {
  crash: ["Crash", `<g fill="#fff"><path d="M2.6 16.6v-3.5l1.3-.4 1.5-2.9h3l2 3 .9.4v3.4z"/><path d="M21.4 16.6v-3.5l-1.3-.4-1.5-2.9h-3l-2 3-.9.4v3.4z"/><g stroke="#c74a00" stroke-width=".9"><circle cx="5.6" cy="16.6" r="1.6"/><circle cx="18.4" cy="16.6" r="1.6"/></g></g><path fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" d="M12 8.8V5.2M9.5 9 8 6.5M14.5 9 16 6.5"/>`],
  stalled: ["Stalled vehicle", '<path fill="#fff" d="M5 15.2v-2.7l1.9-.7L8.7 8.4h6.6l1.8 3.4 1.9.7v2.7z"/><circle cx="8.6" cy="15.6" r="1.7" fill="#fff" stroke="#c74a00"/><circle cx="15.4" cy="15.6" r="1.7" fill="#fff" stroke="#c74a00"/>'],
  fire: ["Fire", '<path fill="#fff" d="M12.6 4.5c.6 2.6 4.6 4.6 4.6 8.700a5.2 5.2 0 0 1-10.4 0c0-2 1-3.3 2-4.3.2 1.2.7 1.9 1.4 2.2-.2-2.5.7-5 2.4-6.600z"/>'],
  water: ["Water on the road", `<path ${W2} d="M5.5 9c1.6-1.6 2.7-1.6 4.3 0s2.7 1.6 4.3 0 2.7-1.6 4.3 0M5.5 14c1.6-1.6 2.7-1.6 4.3 0s2.7 1.6 4.3 0 2.7-1.6 4.3 0"/>`],
  slide: ["Slide or rocks", '<path fill="#fff" d="M5 18V7l12 11z"/><circle cx="13.6" cy="8" r="1.9" fill="#fff"/><circle cx="17.2" cy="12" r="1.5" fill="#fff"/>'],
  animal: ["Animal on the road", '<g fill="#fff"><ellipse cx="12" cy="15" rx="3.7" ry="3"/><circle cx="6.9" cy="11.6" r="1.6"/><circle cx="10" cy="8.5" r="1.7"/><circle cx="14" cy="8.5" r="1.7"/><circle cx="17.1" cy="11.6" r="1.6"/></g>'],
  hazard: ["Hazard on the road", `<path ${W2} d="m12 5.5 6.3 11H5.700z"/><path ${W2} d="M12 10v2.600M12 14.700v.1"/>`],
  weather: ["Weather", '<path fill="#fff" d="M8 13.500a2.7 2.7 0 0 1 .2-5.4 4 4 0 0 1 7.5.7 2.4 2.4 0 0 1 .3 4.700z"/><path stroke="#fff" stroke-width="1.8" stroke-linecap="round" d="m8.8 16-.7 1.500M12.3 16l-.7 1.500M15.8 16l-.7 1.5"/>'],
  repair: ["Emergency road work", '<path fill="#fff" d="M17.9 8.3 15.6 10.6 13.4 8.4 15.7 6.100a4 4 0 0 0-5.2 5.100L5.8 15.900a1.6 1.6 0 0 0 2.3 2.300L12.8 13.500a4 4 0 0 0 5.1-5.200z"/>'],
  notice: ["Notice", '<path stroke="#fff" stroke-width="2.6" stroke-linecap="round" d="M12 11.300v5.700M12 7v.1"/>'] };
for (const k in TYPE) TYPE[k].splice(1, 0, KIND.incident[1]); TYPE.urgent = ["Emergency road work", KIND.work[1], TYPE.repair[2].replace("#fff", "#222")];
const face = r => { const t = roads.type(r); return t ? r.kind === "work" ? "urgent" : t : r.kind };   // the symbol of a report
const sign = k => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="${(KIND[k] ?? TYPE[k])[1]}" stroke="#fff" stroke-width="1.6"/>${(KIND[k] ?? TYPE[k])[2]}</svg>`)}`, off = new Set(kept.off ?? ["limit"]); if (kept.off?.includes("surface") && !kept.bare) off.add("bare"); if (!kept.bare) off.add("alerts"); if (!kept.bare) { kept.bare = true; kept.off = [...off] }   // dry and wet roads were one switch with snow and ice; the weather warnings are off until asked for
const dark = theme.dark, phone = matchMedia("(max-width:760px)"), TILES = "https://tiles.openfreemap.org/styles/";

const hooks = {}; let every = [], data = null, areas = null, reports = [], byId = new Map(), chosen = null, failed = false;
const shown = r => !off.has(r.kind === "surface" && r.level < 2 ? "bare" : r.kind), listed = r => shown(r) && !(r.kind === "surface" && r.level < 2);

// ---- Times
const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 6e4)); return m < 2 ? "just now" : m < 90 ? `${m} min ago` : m < 36 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago` };
const date = t => new Date(t).toLocaleDateString([], { month: "short", day: "numeric", ...(new Date(t).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) }), clock = t => `${new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}, ${date(t)}`;
const when = t => Date.now() - t < 14 * 864e5 ? ago(t) : date(t);

// ---- The map. A light and a dark style, by the setting of the device; the dark one has no road signs of its own and gets those of the light one
const NIGHT = [[/^background|_casing$|pier/, "#1b2733"], [/^water/, "#0c141c"], [/residential/, "#212e3b"], [/ice|glacier/, "#26333f"], [/wood|park/, "#1b2c2e"], [/highway_motorway_(inner|subtle)/, "#7d90a2"], [/highway_major_(inner|subtle)/, "#566878"], [/highway_(minor|path)/, "#33424f"], [/^boundary/, "#6b7d8d"], [/highway_name/, "#b4c1cc"], [/^place/, "#c3ced8"]];   // the dark style is nearly black: roads could not be told from land
/** The signs on the map have a soft shadow in place of their white edge */
const SHADE = 'style="filter:drop-shadow(0 .6px .8px rgba(0,0,0,.55))"/>', soft = src => src.split(",", 1)[0] + "," + encodeURIComponent(decodeURIComponent(src.slice(src.indexOf(",") + 1)).replace(/r="11" fill="(#\w+)" stroke="#fff" stroke-width="1.6"\/>/, `r="10.6" fill="$1" ${SHADE}`).replace(/<circle [^>]*r="11" fill="#fff"\/>/, "").replace(/r="9.8" fill="(#\w+)"\/>/, `r="10.6" fill="$1" ${SHADE}`).replace(/<rect [^>]*fill="#fff"\/>/, "").replace(/rx="5" fill="(#\w+)"\/>/, `rx="5" fill="$1" ${SHADE}`));
/** The names on the map: a faint edge in the color of the map, over satellite white with a dark one */
/** Map or satellite. The car has a choice of its own, until then that of the phone; `away`: no signal in the car, so the plain map shows meanwhile (car.js) */
const INCAR = !!window.RoadAheadApp?.car?.(), CARBASE = "roadahead-carbase", plainInk = new Map(), base = {
  away: false, get want() { const own = INCAR ? localStorage.getItem(CARBASE) : null; return own ? own === "photo" : !!kept.photo }, get photo() { return base.want && !base.away },
  /** In the car the satellite layers are always there, seen or not: the choice shows at once and needs nothing from the network */
  choose(photo) { localStorage.setItem(CARBASE, photo ? "photo" : "map"); base.show() },
  /** Without drawing the map anew: the roads and the route stay where they are */
  leave(away) { if (base.away === away) return; base.away = away; base.show() },
  show() { if (!ready) { if (!dressing) start(); return } drawn = base.photo; for (const l of map.getStyle().layers) { if (/^photo\d$/.test(l.id)) map.setLayoutProperty(l.id, "visibility", drawn ? "visible" : "none"); else if (l.type === "symbol" && l.layout?.["text-field"] && !/shield/.test(l.id)) for (const [k, v] of Object.entries(ink())) map.setPaintProperty(l.id, k, k === "text-color" && !drawn ? plainInk.get(l.id) ?? v : v) } hooks.based?.() }
};
let drawn = false;   // whether the map that is drawn has the satellite
const ink = () => base.photo ? { "text-color": "#fff", "text-halo-color": "rgba(8,14,13,.8)", "text-halo-width": 1.3, "text-halo-blur": 1 } : { "text-color": dark.matches ? "#dfe8ef" : "#14202b", "text-halo-color": dark.matches ? "rgba(23,33,43,.85)" : "rgba(242,242,240,.85)", "text-halo-width": 1.1, "text-halo-blur": .8 };
async function style() {
  const get = async n => { const r = await fetch(TILES + n); if (!r.ok) throw Error(r.status); return r.json() }; const signs = l => /shield/.test(l.id), early = s => { for (const l of s.layers) if (signs(l)) l.minzoom = 7; else if (l.layout?.["text-field"]) { const { "text-color": c, ...edge } = ink(); plainInk.set(l.id, l.paint?.["text-color"]); l.paint = { ...l.paint, ...edge, ...(base.photo && { "text-color": c }) } } return s }; if (!dark.matches) return early(await get("positron"));
  const [s, light] = await Promise.all([get("dark"), get("positron")]); s.layers.push(...light.layers.filter(signs));
  for (const l of s.layers) { const c = NIGHT.find(([m]) => m.test(l.id)); if (!c || signs(l)) continue; const p = l.type === "symbol" ? "text-color" : l.type + "-color"; l.paint = { ...l.paint, [p]: c[1], ...(l.type === "symbol" ? { "text-halo-color": "#17212b" } : {}) } }
  return early(s);
}
const BOX = [[-139, 32.3], [-104, 60.2]], map = new maplibregl.Map({ container: "map", style: { version: 8, sources: {}, layers: [] }, ...(kept.view ? { center: kept.view[0], zoom: kept.view[1] } : { bounds: [[-125, 34], [-106, 52]] }), attributionControl: false, maxBounds: [[-175, 10], [-45, 75]], dragRotate: false, pitchWithRotate: false, touchPitch: false });
map.touchZoomRotate.disableRotation(); map.addControl(new maplibregl.AttributionControl({ compact: true })); map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right"); { const find = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }); find.on("geolocate", p => { hooks.me = [p.coords.longitude, p.coords.latitude]; theme.here(...hooks.me); hooks.placed?.() }); map.addControl(find, "top-right") }
for (const k in units.set) units.set[k] = !!kept[k];
/** The panels of the map: the layers, and behind the gear what is set once. Only one is open */
const menu = (open, id = "layers") => { for (const [k, b] of [["layers", photo], ["settings", gear]]) { const on = open && k === id; $(k).hidden = !on; b.setAttribute("aria-expanded", on) } if (!open && $("tip")) $("tip").hidden = true }, tool = (id, name) => { const b = el("button", { type: "button", title: name, ariaLabel: name, ariaExpanded: "false", onclick: () => menu($(id).hidden, id) }); b.setAttribute("aria-controls", id); return b }, photo = tool("layers", "Map layers"), gear = tool("settings", "Settings");
/** A row of buttons of which one is chosen, as in the other apps */
function choice(id, options, key, then) { const paint = () => [...$(id).children].forEach((b, i) => b.setAttribute("aria-pressed", options[i][0] === !!kept[key])); $(id).replaceChildren(...options.map(([value, textContent]) => el("button", { type: "button", textContent, onclick() { if (!!kept[key] === value) return; kept[key] = value; keep(); paint(); then() } }))); paint() }
choice("base", [[false, "Map"], [true, "Satellite"]], "photo", () => { tint(); start() }); const newUnits = () => { for (const k in units.set) units.set[k] = !!kept[k]; document.dispatchEvent(new Event("units")) };
/** Light or dark, on this screen and, in the app, on the car's */
function shades(id, key, options) { const paint = () => { const now = theme.read()[key]; [...$(id).children].forEach((b, i) => b.setAttribute("aria-pressed", String(options[i][0] === now))) }; $(id).replaceChildren(...options.map(([value, textContent, title = ""]) => el("button", { type: "button", textContent, title, onclick() { theme.change({ [key]: value }); paint() } }))); paint() }
shades("looks", "look", [["auto", "Automatic", "Light by day, dark by night, where you are"], ["light", "Light"], ["dark", "Dark"]]); $("looklab").hidden = !window.RoadAheadApp?.night; if (window.RoadAheadApp?.night) { $("carlab").hidden = $("carlooks").hidden = false; shades("carlooks", "car", [["car", "Like the car"], ["light", "Light"], ["dark", "Dark"]]) }
choice("dists", [[false, "Miles, mph"], [true, "km, km/h"]], "km", newUnits); choice("unit", [[false, "°F, mph"], [true, "°C, km/h"]], "metric", newUnits); choice("highs", [[false, "Feet"], [true, "Meters"]], "meters", newUnits); choice("falls", [[false, "Inches"], [true, "cm, mm"]], "cm", newUnits);
{ const plug = $("plug"), pick = plug.querySelector("select"), told = () => { plug.hidden = !kept.electric; document.dispatchEvent(new Event("car")) }; pick.append(new Option("Any", ""), ...chargers.PLUGS.map(([k, name]) => new Option(name, k))); pick.value = kept.plug ?? ""; pick.onchange = () => { kept.plug = pick.value; keep(); told() }; plug.hidden = !kept.electric; choice("cars", [[false, "Gas"], [true, "Electric"]], "electric", told) }
map.on("mousedown", () => menu(false)); map.on("touchstart", () => menu(false)); document.addEventListener("keydown", e => { if (e.key === "Escape") menu(false) }); photo.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="m12 4 9 5-9 5-9-5zM4 14l8 4.500 8-4.500"/></svg>'.replaceAll("4.500", "4.5"); gear.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><circle cx="12" cy="12" r="2.9"/><path d="M10.6 4.6h2.8l.4 2 1.4.6 1.7-1.15 2 2-1.15 1.7.6 1.4 2 .4v2.8l-2 .4-.6 1.4 1.15 1.7-2 2-1.7-1.15-1.4.6-.4 2h-2.8l-.4-2-1.4-.6-1.7 1.15-2-2 1.15-1.7-.6-1.4-2-.4v-2.8l2-.4.6-1.4L4.9 8.05l2-2 1.7 1.15 1.4-.6z" transform="translate(0 -1.95) translate(12 12) scale(.92) translate(-12 -10.05)"/></svg>';
map.addControl({ onAdd: () => { const d = el("div", { className: "maplibregl-ctrl maplibregl-ctrl-group", id: "photo" }); d.append(photo, gear); return d }, onRemove() {} }, "top-right");
// The Android app: the map lies under the status bar, and buttons and windows keep clear of it and of the camera. Full screen: only the map; the app hides the phone's bars too, browsers do where they can
const APP = window.RoadAheadApp, edges = () => { if (!APP?.room) return; ["up", "lt", "rt"].forEach((k, i) => document.documentElement.style.setProperty("--" + k, APP.room().split(",")[i] + "px")); }, tint = () => { APP?.light?.(!dark.matches && !kept.photo); document.body.classList.toggle("aerial", !!kept.photo && !dark.matches && !APP?.car?.()) }; window.edges = edges; edges(); tint(); dark.addEventListener("change", tint);
const grow = el("button", { type: "button", onclick: () => bare(!document.body.classList.contains("bare")) }), bare = on => {
  const was = document.body.classList.contains("bare"); document.body.classList.toggle("bare", on); grow.title = grow.ariaLabel = on ? "Leave full screen" : "Full screen"; grow.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${on ? "M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" : "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"}"/></svg>`; if (on === was) return;
  menu(false); pad(); if (APP?.full) APP.full(on); else if (on) document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}; bare(false); document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) bare(false) });
map.addControl({ onAdd: () => { const d = el("div", { className: "maplibregl-ctrl maplibregl-ctrl-group", id: "grow" }); d.append(grow); return d }, onRemove() {} }, "top-right");
const pad = () => map.setPadding(document.body.classList.contains("bare") ? { left: 0, bottom: 0 } : phone.matches ? { left: 0, bottom: $("panel").offsetHeight } : { left: 384, bottom: 0 });
new ResizeObserver(() => document.documentElement.style.setProperty("--ph", $("panel").offsetHeight + "px")).observe($("panel"));
const none = { type: "FeatureCollection", features: [] }, LEVEL = ["get", "level"], WIDE = (a, b) => ["interpolate", ["linear"], ["zoom"], 5, a, 12, b];
const line = k => ({ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: k.l } });
function features() {
  const lines = [], points = [];
  for (const r of reports) if (shown(r)) { const p = { id: r.id, kind: r.kind, icon: face(r), level: r.level, sort: roads.rank(r) }; if (r.l) lines.push({ ...line(r), properties: p }); if (listed(r)) points.push({ type: "Feature", properties: p, geometry: { type: "Point", coordinates: roads.middle(r) } }) }
  return [{ type: "FeatureCollection", features: lines }, { type: "FeatureCollection", features: points }];
}
map.on("styleimagemissing", e => { if (!map.hasImage(e.id)) map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }) });   // the dark style names a dot that it does not have
// The map library asks once for each part of the map. What did not come, as with poor service on the road, is asked for again here, until it is there
{ const torn = new Map(); let timer = 0, pause = 3000; const again = () => { clearTimeout(timer); timer = 0; const all = [...torn]; torn.clear();
    for (const [id, tiles] of all) { const s = map.getSource(id); if (!s) continue; if (tiles.has("source")) { if (s.url) s.setUrl(s.url); continue } map.refreshTiles(id, [...tiles.values()]) } };
  map.on("error", e => { const s = e.sourceId && map.getSource(e.sourceId); if (!s || s.type !== "vector" && s.type !== "raster") return; if (!torn.has(e.sourceId)) torn.set(e.sourceId, new Map()); const c = e.tile?.tileID.canonical; torn.get(e.sourceId).set(c ? c.key ?? `${c.z}/${c.x}/${c.y}` : "source", c && { z: c.z, x: c.x, y: c.y });
    if (!timer) { timer = setTimeout(again, pause); pause = Math.min(pause * 1.6, 20000) } });
  map.on("data", e => { if (e.tile?.state === "loaded" && !torn.size) pause = 3000 }); addEventListener("online", () => { pause = 3000; if (torn.size) again() }) }
const dressed = []; let ready = false, worn = null; dressed.push = f => { dressed[dressed.length] = f; if (ready) f(...worn) };   // the style can be there before the script that adds to it
let gone = false, cut = () => {};   // the phone can take the page's graphics away at any time: the map is then drawn anew once they are back, also when it was just being drawn
const soon = why => Object.assign(Error(why), { soon: true }), had = { source: map.getSource.bind(map), layer: map.getLayer.bind(map) }; map.getSource = id => map.style ? had.source(id) : undefined; map.getLayer = id => map.style ? had.layer(id) : undefined;   // meanwhile there is no style to ask
map.on("webglcontextlost", () => { gone = true; ready = false; cut(soon("graphics")) }); map.on("webglcontextrestored", () => { gone = false; start() });
async function dress() {   // the layers over a style, again after each change of style
  ready = false; drawn = base.photo; const next = await style(); if (gone) throw soon("graphics"); let stop; const off = new Promise((_, no) => { stop = cut = no }), or = p => Promise.race([p, off]); off.catch(() => {});
  const slow = setTimeout(() => stop(soon("slow")), 10000); map.setStyle(next, { diff: false }); try { await or(new Promise(r => map.once("style.load", r))) } finally { clearTimeout(slow) }
  await or(Promise.all([...Object.keys(KIND), ...Object.keys(TYPE)].map(k => new Promise((ok, no) => { const i = new Image(56, 56); i.onload = () => { try { if (!map.hasImage(k)) map.addImage(k, i, { pixelRatio: 2 }); ok() } catch (e) { no(e) } }; i.onerror = no; i.src = soft(sign(k)) }))));
  const all = map.getStyle().layers, road = all.findLastIndex(l => l.type !== "symbol" && /^(highway|road|bridge|tunnel|railway)/.test(l.id)), under = all.find((l, i) => i > road && l.type === "symbol")?.id, night = dark.matches;
  if (base.want || INCAR) { const first = all.find(l => l.type === "line" && /^(highway|road|bridge|tunnel|railway)/.test(l.id))?.id, on = (id, tiles, minzoom, maxzoom, size, attribution) => { map.addSource(id, { type: "raster", tiles: [tiles], tileSize: size, maxzoom, bounds: [-180, 15, -45, 75], attribution }); map.addLayer({ id, type: "raster", source: id, minzoom }, first) };
    on("photo0", "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg", 0, 15, 256, '<a href="https://cloudless.eox.at">EOxCloudless</a> by EOX (Copernicus Sentinel data 2016)'); map.addSource("photo1", { type: "raster", tiles: ["https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"], tileSize: 256, minzoom: 10, maxzoom: 16, bounds: [-125, 24, -66.5, 49.4], attribution: "USGS The National Map" }); map.addLayer({ id: "photo1", type: "raster", source: "photo1", minzoom: 10 }, first);
    map.addSource("photo2", { type: "raster", tiles: ["https://imagery.geoplatform.gov/iipp/rest/services/NAIP/NAIP_plus/ImageServer/exportImage?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&format=jpg&f=image"], tileSize: 512, minzoom: 15, maxzoom: 18, bounds: [-125, 24, -66.5, 49.4], attribution: "USDA NAIP, GeoPlatform" }); map.addLayer({ id: "photo2", type: "raster", source: "photo2", minzoom: 15.5 }, first); if (!drawn) for (const id of ["photo0", "photo1", "photo2"]) map.setLayoutProperty(id, "visibility", "none") }
  map.addSource("lines", { type: "geojson", data: none }); map.addSource("points", { type: "geojson", data: none }); map.addSource("chosen", { type: "geojson", data: none });
  map.addLayer({ id: "chosen", type: "line", source: "chosen", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": night ? "#fff" : "#111", "line-width": WIDE(9, 16) } }, under);
  // Closed roads, chain controls and roadwork lie over the road, and over the route; a closed road is striped
  const OVER = ["match", ["get", "kind"], ["closed", "chains", "work"], true, false], SORT = ["-", 0, ["get", "sort"]];
  map.addLayer({ id: "lines", type: "line", source: "lines", layout: { "line-cap": "round", "line-join": "round", "line-sort-key": ["-", 0, ["get", "sort"]] }, paint: {
    "line-color": ["match", ["get", "kind"], "surface", ["match", LEVEL, 0, night ? "#94845c" : "#bda873", 1, night ? "#7fa0bb" : "#6f90aa", 2, "#4aa3f0", "#1553b0"], ...Object.entries(KIND).filter(([k]) => k !== "surface").flatMap(([k, v]) => [k, v[1]]), "#888"],
    "line-width": ["interpolate", ["linear"], ["zoom"], 5, ["case", ["all", ["==", ["get", "kind"], "surface"], ["<", LEVEL, 2]], 1.6, OVER, 5, 3.4], 12, ["case", ["all", ["==", ["get", "kind"], "surface"], ["<", LEVEL, 2]], 4, OVER, 10, 8]] } }, under);
  map.addLayer({ id: "shut", type: "line", source: "lines", filter: ["==", ["get", "kind"], "closed"], paint: { "line-color": "#fff", "line-width": WIDE(2, 4), "line-dasharray": [1.6, 2.2] } }, under);
  map.addLayer({ id: "points", type: "symbol", source: "points", layout: { "icon-image": ["get", "icon"], "icon-size": WIDE(.62, .95), "symbol-sort-key": ["get", "sort"], "icon-padding": 0 } });
  map.addLayer({ id: "worst", type: "symbol", source: "points", filter: ["==", ["get", "kind"], "closed"], layout: { "icon-image": ["get", "kind"], "icon-size": WIDE(.62, .95), "icon-allow-overlap": true, "icon-ignore-placement": true } });
  worn = [under, night]; for (const f of dressed) f(under, night); ready = true; if (drawn !== base.photo) base.show(); paint(); window.loading?.step(.8); map.once("idle", () => window.loading?.done());
}
function paint() {
  if (!ready) return; const [l, p] = features(); map.getSource("lines").setData(l); map.getSource("points").setData(p);
  const r = byId.get(chosen); map.getSource("chosen").setData(!r ? none : r.l ? line(r) : { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [r.p, r.p] } });
}

// ---- The list: what is in the part of the map that can be seen, the worst first
const touches = (r, b) => (r.l ? r.l.flat() : [r.p]).some(([x, y]) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]);
function view() { const c = map.getContainer(), low = phone.matches, h = c.clientHeight - (low ? $("panel").offsetHeight : 0), a = map.unproject([low ? 0 : 384, Math.max(h, 60)]), b = map.unproject([c.clientWidth, 0]); return [a.lng, a.lat, b.lng, b.lat] }
const inside = (ring, x, y) => { let q = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > y !== ring[j][1] > y && x < (ring[j][0] - ring[i][0]) * (y - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) q = !q; return q };
function areasIn(b) { const on = new Set(); if (areas) for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { const x = b[0] + (b[2] - b[0]) * (i + .5) / 12, y = b[1] + (b[3] - b[1]) * (j + .5) / 12; for (const [id, rings] of Object.entries(areas.areas)) if (roads.SOURCES[id] && !on.has(id) && rings.some(r => inside(r, x, y))) on.add(id) } return [...on] }
/** The state or province of a place, with reports or not */
const stateAt = (x, y) => areas ? Object.keys(areas.areas).find(id => areas.areas[id].some(r => inside(r, x, y))) ?? null : null;
const NAMES = { closed: "closures", chains: "chain rules", incident: "incidents", surface: "reports of snow and ice on the road", work: "roadwork" }, words = a => a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`;
function gaps(ids) {   // what is not known about the part of the map in view
  const many = ids.length > 2; return [...(many ? [["Not every kind of report is here yet."]] : []), ...ids.flatMap(id => { const s = roads.SOURCES[id], d = data?.sources[id], lacks = Object.keys(NAMES).filter(k => !has(id).includes(k)).map(k => NAMES[k]), out = []; if (d?.missing.length) out.push([Object.keys(d.parts).length ? `${s.name}: some reports could not be loaded.` : `${s.name}: reports could not be loaded.`, s.page]); if (lacks.length && !many) out.push([`Not covered in ${s.name}: ${words(lacks)}.`, s.page]); return out })];
}
const has = id => { const s = roads.SOURCES[id]; return data?.sources[id]?.keyed ? s.has : s.open ?? s.has };
const starts = r => r.from !== null && r.from > Date.now();
function list() {
  if (!data) return; const b = view(), here = reports.filter(r => listed(r) && touches(r, b)).sort((x, y) => roads.rank(x) - roads.rank(y) || (y.at ?? 0) - (x.at ?? 0)), on = areasIn(b);
  $("list").replaceChildren(...here.slice(0, kept.list ? MANY : 0).map(r => el("li", {}, el("button", { onclick: () => choose(r.id, true) }, el("img", { src: sign(face(r)), alt: (KIND[face(r)] ?? TYPE[face(r)])[0] }), el("span", {}, el("b", { textContent: r.file ? r.title : [r.road, r.title].filter(Boolean).join(": ") }), starts(r) ? el("span", { textContent: `Starts ${clock(r.from)}` }) : "", el("span", { textContent: r.file ? r.road : r.text }))))));
  $("gaps").replaceChildren(...gaps(on).map(([t, u]) => el("li", {}, t + " ", u ? el("a", { href: u, target: "_blank", rel: "noopener", textContent: "Official map" }) : el("button", { className: "link", textContent: "See what is missing", onclick: () => about(true) }))));
  $("more").hidden = kept.list ? here.length > 0 && here.length <= MANY : on.length > 0; $("more").textContent = here.length && kept.list ? `${here.length - MANY} more. Zoom in to see them.` : !on.length ? "No reports are collected for this part of the map." : "Nothing reported here.";
}
let timer; const later = () => { clearTimeout(timer); timer = setTimeout(list, 120) };

// ---- One report
const short = () => $("panel").classList.toggle("short", !kept.list && !$("all").hidden);   // no list: the panel is only as high as what is in it
function show(which) { if (which !== "all" && !document.body.classList.contains("guiding")) bare(false); for (const id of ["all", "one", "about", "saved", "trip", "commute"]) $(id).hidden = id !== which; document.body.classList.toggle("planning", which === "trip" || which === "commute"); document.body.classList.toggle("routed", which === "trip"); document.body.classList.toggle("stored", which === "saved"); short(); $("scroll").scrollTop = 0; hooks.shown?.(which) }
const back = () => el("button", { className: "back", textContent: "‹ Back", onclick: () => { chosen = null; paint(); if (hooks.back?.()) return; choose(null) } });
let pop = null; const unpop = () => { const p = pop; pop = null; p?.remove() };   // the details over the map, while the list is off
/** Moves the map until the whole popup can be seen beside the panel and the buttons */
function clear() {
  const e = pop?.getElement(); if (!e) return; const q = e.getBoundingClientRect(), c = map.getContainer().getBoundingClientRect(), seen = $("panel").offsetHeight > 0, left = seen && !phone.matches ? 392 : 8, right = c.width - 56, bottom = c.height - (seen && phone.matches ? $("panel").offsetHeight : 0) - 8;
  const x = q.left < left ? q.left - left : q.right > right ? Math.min(q.right - right, q.left - left) : 0, y = q.top < 8 ? q.top - 8 : q.bottom > bottom ? Math.min(q.bottom - bottom, q.top - 8) : 0; if (x || y) map.panBy([x, y], { duration: still() ? 0 : 250 }); return !!(x || y);
}
const still = () => matchMedia("(prefers-reduced-motion:reduce)").matches;
function choose(id, go, at) {   // at: where the map was clicked
  unpop(); chosen = id; const r = byId.get(id); if (!r) { show("all"); list(); paint(); return }
  const s = roads.SOURCES[r.src], part = Object.values(data.sources[r.src].parts).find(p => p.list.some(q => q.id === id)), facts = [starts(r) ? `Starts ${clock(r.from)}` : "", r.until ? `Until ${clock(r.until)}` : "", r.file ? `${s.by} list of ${ago(r.at)}` : r.at ? `Reported ${when(r.at)}, checked ${ago(part.made)}` : `Checked ${ago(part.made)}`].filter(Boolean);
  const said = [el("header", {}, el("img", { src: sign(face(r)), alt: "" }), el("div", {}, el("h2", { textContent: r.title }), el("div", { textContent: r.road }))), r.text ? el("p", { textContent: r.text }) : "", ...facts.map(f => el("p", { className: "soft", textContent: f })), el("p", {}, el("a", { href: s.page, target: "_blank", rel: "noopener", textContent: `${s.by}: official map` }))];
  if (kept.list) { $("one").replaceChildren(back(), ...said); low(false); show("one"); pad() }
  else {
    if (!$("one").hidden || !$("about").hidden) { if (!hooks.back?.()) { show("all"); list() } pad() }
    bubble(r.l && at ? at : roads.middle(r), said, go);
  }
  paint();
  if (go) { const all = r.l ? r.l.flat() : [r.p], xs = all.map(p => p[0]), ys = all.map(p => p[1]); map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: 60, maxZoom: Math.max(11, map.getZoom()), duration: still() ? 0 : 700 }) }
}
function bubble(at, said, go) {   // go: the map is about to move there
  unpop(); const p = pop = new maplibregl.Popup({ closeOnClick: false, focusAfterOpen: false, maxWidth: "300px", offset: 14, className: "report" }).setLngLat(at).setDOMContent(el("div", { className: "said" }, ...said)).addTo(map);
  p.getElement().querySelector("button").focus({ preventScroll: true });
  p.on("close", () => { if (pop !== p) return; pop = null; chosen = null; paint() }); const again = () => { if (pop === p) clear() }; if (go) map.once("moveend", () => { if (pop === p && clear()) map.once("moveend", again) }); else if (clear()) map.once("moveend", again);   // twice: after a move it may stand on the other side of its place
}
const fold = (title, open, ...what) => el("details", { open }, el("summary", { textContent: title }), ...what);
function about(reports = false) {   // reports: with what is known of each state unfolded
  unpop(); chosen = null; paint(); $("about").replaceChildren(back(), el("h2", { textContent: "About Road Ahead" }), el("p", { textContent: "Check the official map before you go, and follow the signs on the road. Not every closure is reported, and reports can be late." }), ...(window.RoadAheadApp ? [] : [el("a", { className: "pill", href: "https://github.com/roadaheadwx/roadaheadwx.github.io/releases", target: "_blank", rel: "noopener", textContent: "Get the Android app" })]),
    fold("Where the reports come from", reports, ...Object.entries(roads.SOURCES).flatMap(([id, s]) => { const d = data?.sources[id], made = d && Object.values(d.parts).map(p => p.made), lacks = Object.keys(NAMES).filter(k => !has(id).includes(k)).map(k => NAMES[k]); return [el("h3", { textContent: s.name }), el("p", { className: "soft" }, el("a", { href: s.page, target: "_blank", rel: "noopener", textContent: s.by }), made?.length ? `, ${ago(Math.min(...made))}. ` : ", not loaded. ", lacks.length ? `Not covered: ${words(lacks)}.` : "", id === "BC" ? " Contains information licensed under the Open Government Licence – British Columbia." : "")] })),
    fold("Solid and dashed lines", false, el("p", { className: "soft", textContent: "Solid lines are reported. Dashed lines are estimated from the weather of the last three days: in a test they found nine of ten roads covered with snow or ice and half of those with icy spots, but also marked one in five clear roads." })), fold("Routes, forecast and places", false, el("p", { className: "soft" }, ...[["Routes: ", "Valhalla", "https://valhalla.github.io/valhalla/"], [" on the server of ", "FOSSGIS", "https://www.fossgis.de/"], [", with roads of ", "OpenStreetMap", "https://www.openstreetmap.org/copyright"], [". Search: ", "Photon", "https://photon.komoot.io/"], [". Towns: ", "GeoNames", "https://www.geonames.org/"], [" (CC BY 4.0). Forecast: ", "Open-Meteo", "https://open-meteo.com/"], [" (CC BY 4.0). Warnings: ", "National Weather Service", "https://www.weather.gov/"], [" and ", "Environment Canada", "https://weather.gc.ca/"], [". Camera pictures: the road agencies, straight from them, and in Ohio ", "OHGO", "https://www.ohgo.com/"]].flatMap(([a, t, href]) => [a, el("a", { href, target: "_blank", rel: "noopener", textContent: t })]), "."), el("p", { className: "soft", textContent: "Your start, destination and the places on the way are sent to these services to answer you." })), fold("Live traffic", false, el("p", { className: "soft" }, "Measured on main roads by ", ...traffic.READY.flatMap((id, i) => [i ? i === traffic.READY.length - 1 ? " and " : ", " : "", el("a", { href: traffic.who(id).page, target: "_blank", rel: "noopener", textContent: traffic.who(id).by })]), ". Drives that begin within the hour count its delays; other roads and times count as clear.")), fold("Fast chargers", false, el("p", { className: "soft" }, "From the ", el("a", { href: "https://afdc.energy.gov/stations/", target: "_blank", rel: "noopener", textContent: "Alternative Fuels Data Center" }), ". Whether one is free or out of order is not known here.")));
  low(false); show("about"); pad(); $("scroll").scrollTop = 0; if (reports) $("about").querySelector("details").scrollIntoView({ block: "start" });
}

// ---- The panel
const low = v => { $("panel").classList.toggle("low", v && phone.matches); $("toggle").setAttribute("aria-expanded", !v) };
$("toggle").onclick = () => { low(!$("panel").classList.contains("low")); pad(); later() }; $("info").onclick = () => about();
{ // On phones the panel is also pulled up and pushed down, by its handle or the row of places
  let from = null, slid = 0; const p = $("panel"), held = e => phone.matches && e.target.closest("#toggle,#near");
  p.addEventListener("pointerdown", e => { from = e.isPrimary && held(e) ? e.clientY : null });
  const pull = e => { if (from === null || !e.isPrimary || Math.abs(e.clientY - from) < 24) return; const down = e.clientY > from; from = null; slid = Date.now(); if (down !== p.classList.contains("low")) { low(down); pad(); later() } };
  addEventListener("pointermove", pull); addEventListener("pointerup", e => { pull(e); from = null }); addEventListener("pointercancel", () => { from = null });   // a slow phone may leave out the last moves: where the finger lifts counts too
  p.addEventListener("click", e => { if (Date.now() - slid < 500 && held(e)) { e.stopPropagation(); e.preventDefault() } }, true);   // the end of a pull is no press
}
// What the map shows: chosen in the menu of the layers; the row in the panel says what is on and opens the menu
const ROADS = [["surface", "Snow and ice", "Reported"], ["bare", "Dry and wet", "Reported"], ["traffic", "Traffic", ""], ["guess", "Estimated", ""]], SKY = ["alerts", "Weather warnings", "Warnings, watches, advisories"], TILES_ON = Object.entries(KIND).filter(([k]) => k !== "surface");
const turn = (...ks) => { for (const k of ks) off.has(k) ? off.delete(k) : off.add(k); kept.off = [...off]; keep(); said(); paint(); list(); hooks.guessed?.(); hooks.warnings?.(); hooks.trafficked?.() };
const row = ([k, name, text]) => { const tick = el("input", { type: "checkbox", onchange: () => turn(k) }); tick.setAttribute("role", "switch"); tick.dataset.k = k; return el("label", {}, el("i", { className: "stroke " + k }), el("span", {}, name, el("small", { textContent: text })), tick) };
/** Several switches behind one: the row opens them, its switch is for all of them. fill(box) lists them anew */
function group(icon, name, all) {
  const small = el("small"), tick = el("input", { type: "checkbox", ariaLabel: name, onchange: () => all(tick.checked) }), inner = el("div", { className: "groupin", hidden: true }), open = el("button", { type: "button", className: "groupopen", ariaExpanded: "false", onclick() { inner.hidden = !inner.hidden; open.setAttribute("aria-expanded", !inner.hidden) } }, icon, el("span", {}, name, small)); tick.setAttribute("role", "switch");
  return { box: el("div", { className: "group" }, el("div", { className: "grouprow" }, open, tick), inner), inner, tick, open, small };
}
const cond = group(el("i", { className: "stroke surface" }), "Road conditions", on => { const ks = ROADS.map(q => q[0]); if (on) { const was = (kept.roadsOn ?? []).filter(k => ks.includes(k)); turn(...(was.length ? was : ks)) } else { kept.roadsOn = ks.filter(k => !off.has(k)); turn(...kept.roadsOn) } });
cond.inner.append(...ROADS.map(row)); $("ways").append(cond.box); $("sky").append(row(SKY)); hooks.alerted = t => { $("sky").querySelector("small").textContent = t || SKY[2] }; $("over").append(...TILES_ON.map(([k, [name]]) => { const b = el("button", { type: "button", onclick: () => turn(k) }, el("img", { src: sign(k), alt: "" }), name); b.dataset.k = k; return b }));
let trouble = ""; hooks.guessTrouble = t => { if (t !== trouble) { trouble = t; said() } };
function said() {
  for (const t of $("layers").querySelectorAll("[data-k][type=checkbox]")) t.checked = !off.has(t.dataset.k); for (const b of $("over").children) b.setAttribute("aria-pressed", !off.has(b.dataset.k));
  { const n = ROADS.filter(([k]) => !off.has(k)).length; cond.tick.checked = n > 0; cond.small.textContent = n === ROADS.length ? `All ${n} shown` : n ? ROADS.filter(([k]) => !off.has(k)).map(q => q[1]).join(", ") : "Not shown" }
  $("ways").querySelector("[data-k=guess]").closest("label").querySelector("small").textContent = map.getZoom() < 5 ? "Zoom in to see it" : trouble || "Where no one reports"; const on = Object.keys(KIND).filter(k => !off.has(k)); $("kinds").replaceChildren(el("span", { textContent: "Map layers" }), ...on.map(k => el("img", { src: sign(k), alt: KIND[k][0] })));
}
// What a layer shows, beside the menu while the pointer or the keyboard is on it
const HINTS = { surface: "Roads that the state reports as covered with snow, ice or slush", bare: "Roads that the state reports as dry or wet", guess: "Dashed lines where the state does not report: snow, ice or wet roads, worked out from recent weather and the snow on the ground", traffic: "Beside the road, on the side of that direction: green is moving, yellow slow, orange very slow, dark red nearly stopped. No line: not measured", alerts: "Areas with a winter storm, wind, flood or other warning from the weather service", closed: "Roads and passes that are closed", chains: "Where chains or snow tires are required", incident: "Crashes, stalled vehicles, slides and other trouble on the road", work: "Construction and lane closures", limit: "Limits on height, weight, width or trailers" }, tip = el("div", { id: "tip", role: "tooltip", hidden: true }); document.body.append(tip);
const hint = e => { const t = e.target.closest?.("#layers label, #over button"), k = t && (t.dataset.k ?? t.querySelector("[data-k]")?.dataset.k); if (!HINTS[k] || e.pointerType === "touch" || e.type === "focusin" && !e.target.matches(":focus-visible")) { tip.hidden = true; return } tip.textContent = HINTS[k]; tip.hidden = false; const m = $("layers").getBoundingClientRect(), r = t.getBoundingClientRect(), beside = m.left > tip.offsetWidth + 20; tip.style.left = `${beside ? m.left - tip.offsetWidth - 8 : Math.max(8, m.right - tip.offsetWidth)}px`; tip.style.top = `${Math.max(8, Math.min(innerHeight - tip.offsetHeight - 8, beside ? r.top + (r.height - tip.offsetHeight) / 2 : r.bottom + 4))}px` };
for (const n of ["pointerover", "focusin"]) $("layers").addEventListener(n, hint); for (const n of ["pointerleave", "focusout", "scroll"]) $("layers").addEventListener(n, () => { tip.hidden = true }); for (const [k, text] of Object.entries(HINTS)) $("layers").querySelector(`[data-k=${k}]`)?.setAttribute("aria-description", text);
for (const [id, b] of [["layers", photo], ["settings", gear]]) $(id).append(el("div", { className: "shut" }, el("button", { type: "button", className: "pill", textContent: "Close", onclick: () => { menu(false); b.focus() } }))); said(); map.on("zoomend", said); $("kinds").onclick = () => menu($("layers").hidden);
{ const tick = $("lists").querySelector("input"); tick.checked = !!kept.list; short(); tick.onchange = () => { kept.list = tick.checked; keep(); short(); list(); pad(); later() } }   // the list of the reports in view: off until asked for
low(true); phone.addEventListener("change", () => { low(phone.matches); pad(); later() });

// ---- The reports, asked for again every 5 minutes while the page is seen
function age() { $("age").textContent = !data ? failed ? "Reports could not be loaded" : "Loading…" : failed || Date.now() - data.made > 2 * HOUR ? `Old reports: ${ago(data.made)}` : ago(data.made) }
// The app for Android asks the sources itself, through GET, and keeps the answer; the website gets the file of the collector
// Some states only the collector may ask (roads.direct): the app takes these from the file of the website
const GET = window.RoadAheadApp?.get ? "/get/" : null; const asked = {}; let known; const land = new Promise(r => known = r);   // only the areas in view, or ahead during a drive
async function collected() {
  await land; const mine = async (url, as) => { const r = await fetch(GET + encodeURIComponent(url), { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw Error(r.status); return { body: await r[as](), made: Date.parse(r.headers.get("last-modified")) || Date.now() } }, c = await caches.open("reports"); let was = data ?? await c.match("/reports").then(r => r?.json()).catch(() => null) ?? null; if (was && !data) { data = was; use() }
  const t = Date.now(), wanted = (hooks.sources?.() ?? areasIn(view())).filter(id => t - (was?.sources[id]?.asked ?? 0) > 10 * 6e4 && t - (asked[id] ?? 0) > (roads.direct(id) ? 4 : 15) * 6e4); if (!wanted.length) return was; for (const id of wanted) asked[id] = t; const own = wanted.filter(roads.direct), rest = wanted.filter(id => !own.includes(id)), [fresh, file] = await Promise.all([gather.all(was, t, mine, own), rest.length || own.some(id => id === "CA" || id === "WA") ? mine(roads.FILE, "json").then(a => a.body.sources, () => null) : null]);
  for (const id of ["CA", "WA"]) if (own.includes(id) && file?.[id]) { const known = new Map(Object.values(file[id].parts).flatMap(p => p.list).filter(r => r.l).map(r => [r.id, r.l])); for (const r of Object.values(fresh.sources[id].parts).flatMap(p => p.list)) if (known.has(r.id)) { r.l = known.get(r.id); delete r.p } }   // which stretch it is, the collector works out
  for (const id of rest) { const s = file?.[id]; if (!file) asked[id] = t - 13 * 6e4; if (s) fresh.sources[id] = s; else if (!fresh.sources[id]) fresh.sources[id] = { asked: 0, missing: ["file"], old: [], parts: {} } }
  const got = { made: fresh.made, sources: { ...data?.sources, ...Object.fromEntries(Object.entries(fresh.sources).filter(([id]) => wanted.includes(id) || !data?.sources[id])) } }; if ((!rest.length || !file) && wanted.map(id => got.sources[id]).every(s => s.missing.length + s.old.length && !Object.keys(s.parts).some(p => !s.old.includes(p)))) throw Error("nothing"); await c.put("/reports", new Response(JSON.stringify(got))); return got;
}
async function load() {
  if (GET) { try { data = await collected() ?? data; failed = false } catch { failed = true } use(); age(); return }
  try { const r = await fetch("roads.json", { cache: "no-cache", signal: AbortSignal.timeout(30000) }); if (!r.ok) throw Error(r.status); const d = await r.json(); if (!d.sources) throw Error("form"); data = d; failed = false } catch { failed = true }
  use(); age();
}
function use() {
  if (data) { const t = Date.now(); reports = Object.entries(data.sources).filter(([id]) => roads.SOURCES[id]).flatMap(([, s]) => Object.values(s.parts).flatMap(p => p.list)).filter(r => KIND[r.kind] && (r.p || r.l) && (r.until === null || r.until > t) && (r.from === null || r.from < t + SOON)); byId = new Map(reports.map(r => [r.id, r])); every = Object.entries(data.sources).filter(([id]) => roads.SOURCES[id]).flatMap(([, s]) => Object.values(s.parts).flatMap(p => p.list)).filter(r => KIND[r.kind] && (r.p || r.l)); for (const r of every) if (!byId.has(r.id)) byId.set(r.id, r); hooks.reports?.(); hooks.guessed?.(); paint(); if (chosen && !byId.has(chosen)) pop ? pop.remove() : choose(null); else if (!$("all").hidden) list() }
}
setInterval(() => { if (!document.hidden) load() }, 5 * 6e4); setInterval(age, 3e4); document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - (data?.made ?? 0) > 5 * 6e4) load() });
map.on("moveend", () => { kept.view = [map.getCenter().toArray().map(v => +v.toFixed(4)), +map.getZoom().toFixed(2)]; keep(); later(); if (GET && !(INCAR && load.t)) { clearTimeout(load.t); load.t = setTimeout(() => { load.t = 0; load.at = Date.now(); load() }, INCAR && Date.now() - (load.at ?? 0) < 15000 ? 15000 : 1500) } });   // in the car the map moves every second: it does not wait for a rest
map.on("click", e => { if (!ready) return; const q = 10, hit = map.queryRenderedFeatures([[e.point.x - q, e.point.y - q], [e.point.x + q, e.point.y + q]], { layers: ["worst", "points", "lines"] }).sort((a, b) => (a.layer.id === "lines") - (b.layer.id === "lines") || a.properties.sort - b.properties.sort)[0]; const own = hooks.click?.(e); if (own) { if (!hit && own !== "traffic") pop?.remove(); return } if (hit) choose(hit.properties.id, false, e.lngLat); else if (hooks.guess?.(e)) { if (chosen) { chosen = null; paint() } } else if (!pop && hooks.alert?.(e)) ; else if (pop) pop.remove(); else if (chosen) choose(null) });
map.on("mousemove", e => { if (ready) map.getCanvas().style.cursor = map.queryRenderedFeatures(e.point, { layers: ["points", "lines", "guess", "shops", "cams", "traffic"].filter(l => map.getLayer(l)) }).length ? "pointer" : "" });
let dressing = false, anew = false, again = 0; const start = async () => { if (dressing) { anew = true; return } if (gone) return; clearTimeout(again); dressing = true; try { do { anew = false; await dress() } while (anew) } catch (e) { const quick = anew || e?.soon; if (!quick) $("age").textContent = "The map could not be loaded"; again = setTimeout(start, quick ? 300 : 15000) } dressing = false }; start(); dark.addEventListener("change", start);   // one change of style after the other
fetch("areas.json").then(r => r.json()).then(a => { areas = a; paint(); list() }).catch(() => {}).finally(() => known()); pad(); if (!kept.view) map.fitBounds([[-125, 34], [-106, 52]], { animate: false, padding: 10 }); age(); load();
hooks.guessing = () => !off.has("guess"); hooks.alerting = () => !off.has("alerts");
window.ahead = { menu, base, soft, ink, group, isOff: k => off.has(k), bare, map, choose, bubble, show, low, pad, sign, face, TYPE, KIND, el, ago, clock, date, kept, keep, hooks, dressed, WIDE, dark, phone, areasIn, stateAt, get states() { return areas?.names ?? {} }, has, NAMES, words, get every() { return every }, get data() { return data }, get ready() { return ready }, get reports() { return reports } };
})();
