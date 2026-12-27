// Gas stations, places to eat, grocery stores and hotels: around a place on the map, and ahead along a route. From OpenStreetMap: out of the map's own tiles, so also without a connection where the map is kept; only for a wide view asked for at Photon, which gives the 50 nearest at most and is meant for few questions. The first part has no page parts, so that Node can test it
"use strict";
(root => {
const TYPES = {
  gas: { name: "Gas", many: "gas stations", one: "gas station", stay: 10, tags: ["amenity:fuel"], words: /^(gas|gas ?stations?|fuel|petrol)$/ },
  charge: { name: "Charging", many: "fast chargers", one: "fast charger", stay: 30, tags: [], words: /^(charging|chargers?|charging ?stations?|ev|ev charging|(ev|fast) ?chargers?|superchargers?)$/ },   // chargers.js has these
  food: { name: "Food", many: "places to eat", one: "place to eat", stay: 30, tags: ["amenity:restaurant", "amenity:fast_food", "amenity:cafe"], words: /^(food|restaurants?|places to eat|fast food|cafes?|coffee)$/ },
  store: { name: "Groceries", many: "grocery stores", one: "grocery store", stay: 20, tags: ["shop:supermarket", "shop:grocery", "shop:general"], words: /^(groceries|grocery|grocery ?stores?|supermarkets?)$/ },
  bed: { name: "Hotels", many: "hotels", one: "hotel", stay: 0, tags: ["tourism:hotel", "tourism:motel", "tourism:guest_house", "tourism:hostel"], words: /^(hotels?|motels?|lodging|places to stay)$/ },
};
const WHAT = { fuel: "Gas station", restaurant: "Restaurant", fast_food: "Fast food", cafe: "Cafe", bar: "Bar", pub: "Pub", supermarket: "Grocery store", grocery: "Grocery store", general: "General store", convenience: "Convenience store", hotel: "Hotel", motel: "Motel", guest_house: "Guest house", hostel: "Hostel", charging_station: "Charging station", pharmacy: "Pharmacy", hospital: "Hospital", camp_site: "Campground" };
const MOST = 50, NEAR = 1600, FAR = 200, PART = 12, ENOUGH = 10, TILES = 260, Z = 14, RAD = Math.PI / 180;   // along a route: places up to NEAR meters beside it, looked for in parts of PART km until there are ENOUGH, or after FAR km or so many TILES
const meters = (a, b) => Math.hypot((b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * RAD), b[1] - a[1]) * RAD * 6371008.8;
/** The kinds to choose from: chargers in the place of gas stations for an electric car */
const kinds = () => Object.keys(TYPES).filter(k => k !== (root.ahead?.kept.electric ? "gas" : "charge"));
/** The kind that the words of a search mean, or null */
const wanted = text => Object.keys(TYPES).find(k => TYPES[k].words.test(text.trim().toLowerCase())) ?? null;
const url = (kind, lon, lat, km) => `https://photon.komoot.io/reverse?${new URLSearchParams([["lat", lat.toFixed(3)], ["lon", lon.toFixed(3)], ["radius", Math.max(1, Math.ceil(km))], ["limit", MOST], ["lang", "en"], ...TYPES[kind].tags.map(t => ["osm_tag", t])])}`;
/** Google Maps, looking for the name right there: its page of the place, or a list with it at the top. The documented form of the link has no room for a position; with it in the words, Google looks around the reader instead */
const google = q => `https://www.google.com/maps/search/${encodeURIComponent(q.find ?? q.name)}/@${q.lat.toFixed(5)},${q.lon.toFixed(5)},18z`;
/** The answer as places; the same one twice, as a point and as a building, is one */
function read(answer) {
  const out = []; for (const f of answer.features ?? []) { const p = f.properties, [lon, lat] = f.geometry.coordinates, street = p.housenumber && p.street ? `${p.housenumber} ${p.street}` : p.street, what = WHAT[p.osm_value] ?? "", name = p.name ?? (what || street || "Place"); if (out.some(q => q.name === name && meters([q.lon, q.lat], [lon, lat]) < 150)) continue; out.push({ name, what: what === name ? "" : what, more: [street, p.city ?? p.county].filter(v => v && v !== name).join(", "), lon, lat }) }
  return out;
}
/** Those beside the route and ahead of d, in the order of the drive: { …, d, off } in meters */
function beside(r, d, list, most = NEAR) {
  const out = []; for (const q of list) { let best = null; const c = Math.cos(q.lat * RAD); for (let i = 0; i < r.shape.length - 1; i++) { if (r.cum[i + 1] < d) continue; const a = r.shape[i], b = r.shape[i + 1], ux = (b[0] - a[0]) * c, uy = b[1] - a[1], px = (q.lon - a[0]) * c, py = q.lat - a[1], n = ux * ux + uy * uy, f = n ? Math.min(1, Math.max(0, (px * ux + py * uy) / n)) : 0, off = Math.hypot(px - f * ux, py - f * uy) * RAD * 6371008.8; if (off <= most && (!best || off < best.off - (r.cum[i] - best.d < 2000 ? 0 : 100))) best = { off, d: r.cum[i] + f * (r.cum[i + 1] - r.cum[i]) } } if (best && best.d > d + 400 && !out.some(o => o.name === q.name && meters([o.lon, o.lat], [q.lon, q.lat]) < 150)) out.push({ ...q, ...best }) }
  return out.sort((a, b) => a.d - b.d);
}
/** The handiest of them: at most 3 in each 10 km, the closest to the road first, and none far off it where one is right beside it. Of chargers, a strong one may be farther off */
function handy(list, d) {
  const parts = new Map(); for (const q of list) { const k = Math.floor((q.d - d) / 1e4); parts.has(k) ? parts.get(k).push(q) : parts.set(k, [q]) }
  return [...parts.values()].flatMap(l => { const near = l.filter(q => q.off <= 600 && q.kind !== "charge"), far = q => q.off - Math.min(250, q.kw ?? 0) * 8; return (near.length ? near : l).sort((a, b) => far(a) - far(b)).slice(0, 3) }).sort((a, b) => a.d - b.d);
}
const tileAt = (lon, lat) => { const n = 2 ** Z; return [(lon + 180) / 360 * n, (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * n] };
const LOOK = Object.fromEntries(Object.entries(TYPES).flatMap(([k, t]) => t.tags.map(q => [q.split(":")[1], k])));
/** The places in a tile of the map's closest zoom, which has them all: [{ kind, name, what, more, lon, lat }] */
function inTile(bytes, tx, ty) {
  const text = new TextDecoder(), r = back.reader(bytes), out = [], n = 2 ** Z, str = (a, e) => text.decode(bytes.subarray(a, e)); r.each(bytes.length, (k, a, e) => {
    if (k !== 3) return; let name = "", extent = 4096; const keys = [], values = [], feats = [], l = back.reader(bytes); l.i = a; l.each(e, (k, a, e) => { if (k === 1) name = str(a, e); else if (k === 2) feats.push([a, e]); else if (k === 3) keys.push(str(a, e)); else if (k === 4) { let v = null; const q = back.reader(bytes); q.i = a; q.each(e, (k, a, e) => { v = k === 1 ? str(a, e) : a }); values.push(v) } else if (k === 5) extent = a }); if (name !== "poi") return;
    for (const [a, e] of feats) {
      const p = {}, g = [], f = back.reader(bytes); f.i = a; f.each(e, (k, a, e) => { if (k !== 2 && k !== 4) return; const q = back.reader(bytes), l = []; q.i = a; while (q.i < e) l.push(q.v()); if (k === 4) g.push(...l); else for (let i = 0; i < l.length; i += 2) p[keys[l[i]]] = values[l[i + 1]] });
      const kind = LOOK[p.subclass]; if (!kind || g.length < 3) continue; const zig = v => v % 2 ? -(v + 1) / 2 : v / 2, x = (tx + zig(g[1]) / extent) / n, y = (ty + zig(g[2]) / extent) / n, what = WHAT[p.subclass] ?? ""; out.push({ kind, name: p["name:latin"] || p.name || what, what: p.name ? what : "", more: "", lon: x * 360 - 180, lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD });
    }
  }); return out;
}
/** The tiles that hold what is near a stretch of the route, as "x/y" */
function tilesBy(r, a, b) {
  const out = new Set(); for (let d = a; d <= b; d += 400) { const s = root.drive.spot(r, Math.min(d, r.length)), [x, y] = tileAt(s.lon, s.lat), edge = NEAR * .75 / (40075017 * Math.cos(s.lat * RAD) / 2 ** Z); for (const u of [-edge, 0, edge]) for (const v of [-edge, 0, edge]) out.add(`${Math.floor(x + u)}/${Math.floor(y + v)}`); if (d >= r.length) break } return [...out];
}
/** What comes along the route after d. load("x/y") → the places of a tile; more(list) is told of each part as it comes. Throws where nothing could be read */
async function along(kind, r, d, load, more) {
  if (kind === "charge") { const list = handy(beside(r, d, root.chargers.close(r, d, await root.chargers.load()), 3200), d); more?.(list); return list }
  const all = [], seen = new Set(); let good = 0, found = []; for (let a = d; a < Math.min(r.length, d + FAR * 1000) && seen.size < TILES; a += PART * 1000) {
    const want = tilesBy(r, a, Math.min(r.length, a + PART * 1000)).filter(t => !seen.has(t)); want.forEach(t => seen.add(t)); const got = await Promise.allSettled(want.map(load)); for (const g of got) if (g.status === "fulfilled") { good++; all.push(...g.value.filter(q => q.kind === kind)) } if (!good && a > d) break; found = handy(beside(r, d, all), d); more?.(found); if (found.length >= ENOUGH) break }
  if (!good) throw Error("not found"); return found;
}
/** The nearest first: { q, far } with the meters from `me`, or where that is not known or over 200 km from the middle of the map, by the way from the middle and without a distance */
const nearest = (list, me, middle) => { const known = me && meters(me, middle) < 2e5, from = known ? me : middle; return list.map(q => ({ q, by: meters(from, [q.lon, q.lat]) })).sort((a, b) => a.by - b.by).map(({ q, by }) => ({ q, far: known ? by : null })) };
root.places = { TYPES, kinds, near: nearest, WHAT, MOST, wanted, url, google, read, beside, handy, along, inTile, tilesBy, tileAt };
if (!root.ahead) return;

// ---- On the map: every place of one kind in view
const { map, hooks, dressed, el } = ahead, EMPTY = { type: "FeatureCollection", features: [] }, GLYPH = {
  gas: '<path fill="#fff" d="M7 19V6.5a1.5 1.5 0 0 1 1.5-1.5h4A1.5 1.5 0 0 1 14 6.5V19zM8.6 6.8v3.4h3.8V6.8z" fill-rule="evenodd"/><path fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" d="M14 12h1.2v4.2a1.2 1.2 0 0 0 2.4 0V9L15.8 7"/>',
  charge: '<path fill="#fff" d="M13.2 4.5 7 13h4.2l-1 6.5L16.8 10.8h-4.4z"/>',
  food: '<path fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M7.5 5.5v4a1.8 1.8 0 0 0 3.6 0v-4M9.3 5.5v13M15.8 18.5v-13c-1.7 1-2.3 3.5-2.1 6.5h2.1"/>',
  store: '<path fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M5.5 6.5h2l1.7 7.5h7l1.5-5.5H8.2"/><circle cx="10" cy="17" r="1.3" fill="#fff"/><circle cx="15.5" cy="17" r="1.3" fill="#fff"/>',
  bed: '<path fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M5.5 7v10M5.5 14.5h13V17M18.5 14.5v-2a2 2 0 0 0-2-2H10v4"/><circle cx="7.9" cy="11.5" r="1.2" fill="#fff"/>' };
const picture = k => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#fff"/><circle cx="12" cy="12" r="9.8" fill="#1f7a4d"/>${GLYPH[k]}</svg>`)}`;
let down = 0; const kept = new Map(), ask = async u => { const c = kept.get(u); if (c && Date.now() - c.t < 15 * 6e4) return c.a; if (Date.now() - down < 5 * 6e4) throw Error("down"); const r = await fetch(u, { signal: AbortSignal.timeout(5000) }).catch(e => { if (navigator.onLine) down = Date.now(); throw e }); if (!r.ok) throw Error(r.status); const a = await r.json(); kept.set(u, { t: Date.now(), a }); if (kept.size > 80) kept.delete(kept.keys().next().value); return a };
const tiles = new Map(); let waiting = [], busy = 0, address = null;
/** One tile's places, at most 6 loads at a time. The service worker answers from the kept map where there is no connection */
const load = t => { if (!tiles.has(t)) { const p = new Promise((yes, no) => waiting.push([t, yes, no])); p.catch(() => tiles.delete(t)); tiles.set(t, p); if (tiles.size > 700) tiles.delete(tiles.keys().next().value); step() } return tiles.get(t) };
// The maps of downloaded regions were made without places: nothing there does not mean that there is nothing
function step() { while (busy < 6 && waiting.length) { const [t, yes, no] = waiting.shift(), [x, y] = t.split("/").map(Number); busy++; (async () => { address ??= Object.keys(map.getStyle().sources).map(s => map.getSource(s)?.tiles?.[0]).find(u => /openfreemap.*pbf/.test(u ?? "")) ?? (await (await fetch("https://tiles.openfreemap.org/planet")).json()).tiles[0]; const r = await fetch(address.replace("{z}", Z).replace("{x}", x).replace("{y}", y), { signal: AbortSignal.timeout(15000) }); if (r.status === 204 || r.status === 404) return []; if (!r.ok) throw Error(r.status); const l = inTile(new Uint8Array(await r.arrayBuffer()), x, y); if (!l.length && r.headers.get("X-Area")) throw Error("area"); return l })().then(yes, no).finally(() => { busy--; step() }) } }
/** The tiles in view, or null where there are too many */
const span = () => { const b = map.getBounds(); return [...tileAt(b.getWest(), b.getNorth()), ...tileAt(b.getEast(), b.getSouth())].map(Math.floor) }, wide = () => { const [x0, y0, x1, y1] = span(); return (x1 - x0 + 1) * (y1 - y0 + 1) };
function inView() { const [x0, y0, x1, y1] = span(); if (wide() > 170) return null; const out = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push(`${x}/${y}`); return out }
const single = list => list.filter((q, i) => !list.slice(0, i).some(o => o.name === q.name && Math.abs(o.lat - q.lat) < .002 && meters([o.lon, o.lat], [q.lon, q.lat]) < 150));
/** Places in view by their name, for when the search does not answer */
async function named(text) { const list = map.getZoom() >= 10 && inView(); if (!list) return []; const q = text.trim().toLowerCase(), got = await Promise.allSettled(list.map(load)); return single(got.flatMap(g => g.status === "fulfilled" ? g.value : []).filter(p => p.name.toLowerCase().includes(q))) }
let on = null, shown = [], full = null, mine = 0, timer, slow, listing = false; const LONG = 60, spots = document.getElementById("spots"), buttons = {}, note = el("p", { className: "note", role: "status", hidden: true }), say = (text, quiet = false) => { clearTimeout(slow); note.textContent = text; note.hidden = !text; note.classList.toggle("quiet", quiet); fillList() }, /* a short search shows no message */ looking = () => { say("Looking…", true); slow = setTimeout(() => note.classList.remove("quiet"), 800) }, closer = kind => { say(" "); note.replaceChildren(el("button", { type: "button", className: "pill", textContent: `Zoom in to see ${TYPES[kind].many}`, onclick: () => map.easeTo({ zoom: map.getZoom() + Math.log2(wide() / 130) / 2 }) })) };
const draw = (list, kind) => { shown = list; map.getSource("shops")?.setData({ type: "FeatureCollection", features: list.map((q, i) => ({ type: "Feature", properties: { i, kind, name: q.name }, geometry: { type: "Point", coordinates: [q.lon, q.lat] } })) }) };
const count = kind => {
  const b = map.getBounds(), n = shown.filter(q => b.contains([q.lon, q.lat])).length, { many, one } = TYPES[kind], text = full?.cut ? `The ${MOST} nearest ${many}. Zoom in for more.` : n ? `${n} ${n === 1 ? one : many} in view` : `No ${many} in view`; say(text, n > 0);   // the list tells it too: only read aloud
};
const inSight = () => { const b = map.getBounds(), c = map.getCenter(); return nearest(shown.filter(q => b.contains([q.lon, q.lat])), hooks.me, [c.lng, c.lat]) };
/** Where the reader is, if the browser may tell without asking */
const placed = () => navigator.permissions?.query({ name: "geolocation" }).then(p => { if (p.state === "granted") navigator.geolocation.getCurrentPosition(p => { hooks.me = [p.coords.longitude, p.coords.latitude]; fillList() }, () => {}, { maximumAge: 5 * 6e4, timeout: 1e4 }) }).catch(() => {});
/** The list in the place of the reports, or of the drive, while a kind is chosen */
function lay(yes) { listing = yes && !!on; document.body.classList.toggle("spots", listing); if (listing) document.getElementById("scroll").scrollTop = 0; fillList() }
function fillList() {
  if (!listing) { spots.replaceChildren(); return } const all = inSight(), T = TYPES[on], kind = on; spots.replaceChildren(el("ul", {}, ...all.slice(0, LONG).map(({ q, far }) => el("li", {}, el("button", { type: "button", onclick: () => pick(q, kind) }, el("span", {}, el("b", { textContent: q.name }), el("small", { textContent: [q.what, q.more].filter(Boolean).join(q.kind === "charge" ? "\n" : ", ") })), far === null ? "" : el("span", { className: "far", textContent: `${units.far(far)} ${units.mi}` }))))), all.length > LONG ? el("p", { className: "note", textContent: `${all.length - LONG} more. Zoom in to see them.` }) : full?.cut && all.length ? el("p", { className: "note", textContent: `The ${MOST} nearest. Zoom in for more.` }) : "");
}
/** One of the list: the map goes there, and its card opens */
function pick(q, kind) { if (ahead.phone.matches) ahead.low(true); ahead.pad(); card(q, kind, true); map.easeTo({ center: [q.lon, q.lat], zoom: Math.max(map.getZoom(), 14), duration: matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 700 }) }
const card = (q, kind, go) => ahead.bubble([q.lon, q.lat], [el("header", {}, el("div", {}, el("h2", { textContent: q.name }), el("div", { textContent: [q.what, q.more].filter(Boolean).join(q.kind === "charge" ? "\n" : ", "), style: "white-space:pre-line" }))), el("div", { className: "pills" }, el("button", { className: "pill", textContent: "Go here", onclick: () => planner.to(q, false) }), ...(planner.passing ? [el("button", { className: "pill", textContent: "Add as a stop", onclick: () => planner.to(q, true, TYPES[kind].stay) })] : []), el("a", { className: "pill", href: google(q), target: "_blank", rel: "noopener", textContent: "Google Maps" }))], go);
async function look() {
  clearTimeout(timer); if (!on || document.body.classList.contains("guiding")) return; const kind = on, me = ++mine; if (map.getZoom() < (kind === "charge" ? 6 : 8)) { closer(kind); return }
  if (kind === "charge") { full = null; if (!shown.length) looking(); try { const all = await chargers.load(), b = map.getBounds().toArray().flat(), dx = (b[2] - b[0]) * .2, dy = (b[3] - b[1]) * .2; if (me !== mine) return; draw(all.filter(q => q.lon > b[0] - dx && q.lon < b[2] + dx && q.lat > b[1] - dy && q.lat < b[3] + dy), kind); count(kind) } catch { if (me === mine) say("The chargers could not be loaded.") } return }
  const list = inView(); if (list) { full = null; let left = list.length, bad = 0, all = [], soon = null; const put = () => { soon = null; if (me !== mine) return; draw(single(all), kind); if (left && !shown.length) looking(); else count(kind) };
    if (!shown.length) looking(); await Promise.all(list.map(t => load(t).then(l => { all.push(...l.filter(q => q.kind === kind)) }, () => { bad++ }).finally(() => { left--; if (!left) clearTimeout(soon); soon = left ? soon ?? setTimeout(put, 300) : null }))); if (me !== mine) return; put(); if (bad && !all.length) say(navigator.onLine ? "The search does not answer right now." : `Finding ${TYPES[kind].many} here needs a connection.`); return }
  const c = map.getCenter(), b = map.getBounds(), far = Math.max(...[[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()], [b.getWest(), b.getNorth()], [b.getEast(), b.getSouth()]].map(q => meters([c.lng, c.lat], q)));
  if (full?.kind === kind && !full.cut && meters(full.at, [c.lng, c.lat]) + far <= full.reach) { count(kind); return }   // already there
  const reach = far * 1.4; if (!shown.length) looking(); try { const a = await ask(url(kind, c.lng, c.lat, reach / 1000)); if (me !== mine) return; full = { kind, at: [c.lng, c.lat], reach, cut: (a.features?.length ?? 0) >= MOST }; const list = read(a); if (full.cut) { const edge = meters([c.lng, c.lat], a.features.at(-1).geometry.coordinates); if (edge >= far) { full.cut = false; full.reach = edge } } draw(list, kind); count(kind) } catch { if (me === mine) { draw([], kind); closer(kind) } }
}
function turn(kind) { on = on === kind ? null : kind; full = null; mine++; for (const k in buttons) buttons[k].setAttribute("aria-pressed", String(k === on)); draw([]); say(""); lay(!!on); if (on) { if (ahead.phone.matches) ahead.low(true); look(); placed() } ahead.pad() }
hooks.shown = which => lay(which === "all");   // a report, a drive or another page takes its place
hooks.placed = () => fillList();
const row = el("div", { id: "near", role: "group", ariaLabel: "Places on the map" }), fill = () => { for (const k in buttons) delete buttons[k]; row.replaceChildren(...kinds().map(k => buttons[k] = el("button", { type: "button", textContent: TYPES[k].name, ariaPressed: String(k === on), title: `Show ${TYPES[k].many} on the map`, onclick: () => turn(k) }))) }; fill();
/** Another car: the chargers that fit it, or gas stations again */
document.addEventListener("car", () => { fill(); if (on === "gas" || on === "charge") { const next = ahead.kept.electric ? "charge" : "gas"; if (on !== next) turn(next); else { draw([]); look() } } if (ahead.kept.electric) chargers.load().catch(() => {}) }); chargers.plug = () => ahead.kept.electric ? ahead.kept.plug : null; if (ahead.kept.electric) setTimeout(() => chargers.load().catch(() => {}), 4000);   // so that they are kept for a drive without a connection
document.getElementById("plan").after(row, note);
map.on("moveend", () => { if (on) { clearTimeout(timer); timer = setTimeout(look, 450) } });
const was = hooks.click; hooks.click = e => {
  if (document.body.classList.contains("guiding") || !map.getLayer("shops") || !shown.length) return was?.(e); const f = map.queryRenderedFeatures([[e.point.x - 9, e.point.y - 9], [e.point.x + 9, e.point.y + 9]], { layers: ["shops"] })[0], q = f && shown[f.properties.i]; if (!q) return was?.(e);
  setTimeout(() => card(q, f.properties.kind)); return true;
};
Object.assign(root.places, { load, named, ask, draw, turn, picture, get on() { return on } });
dressed.push((under, night) => {
  map.addSource("shops", { type: "geojson", data: EMPTY }); for (const k in GLYPH) if (!map.hasImage("shop-" + k)) { const i = new Image(56, 56); i.onload = () => { if (!map.hasImage("shop-" + k)) map.addImage("shop-" + k, i, { pixelRatio: 2 }) }; i.src = picture(k) }
  map.addLayer({ id: "shops", type: "symbol", source: "shops", layout: { "icon-image": ["concat", "shop-", ["get", "kind"]], "icon-size": .95, "icon-allow-overlap": true, "text-field": ["step", ["zoom"], "", 11, ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-anchor": "top", "text-offset": [0, 1.1], "text-optional": true, "text-max-width": 9 }, paint: { "text-color": night ? "#dfe8ef" : "#14202b", "text-halo-color": night ? "#17212b" : "#fff", "text-halo-width": 1.6 } });
  if (shown.length) draw(shown, on ?? "gas");
});
})(globalThis);
