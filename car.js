// On the car's screen (Android Auto): the car shows lists and directions itself (CarScreens.java) and asks here for what is in them. This page draws only the map
"use strict";
(() => {
const APP = window.RoadAheadApp; if (!APP?.car?.()) return; const { map } = ahead, P = planner; document.body.classList.add("car"); const credit = ahead.el("div", { id: "credit", textContent: "© OpenStreetMap contributors" }); document.body.append(credit); let watch = 0, sent = "", asked = 0;
const tell = (what, v) => APP.told(what, typeof v === "string" ? v : JSON.stringify(v));
const spot = p => ({ name: p.name, more: ["Saved place", p.more].filter(Boolean).join(", "), lon: p.lon, lat: p.lat, own: true });
/** The first few places before the drives, the others after them: the car shows only some six rows */
const mixed = (places, drives) => [...places.slice(0, 3), ...drives, ...places.slice(3)];
/** The folders first, each with what is in it, then what is in none */
async function stored() {
  const all = await P.saved("").catch(() => []), places = P.spots.read().places, drives = all.map(({ d, ...o }) => ({ ...o, folder: d.folder })), names = [...new Set([...places, ...drives].map(q => q.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b)), many = (n, one) => n ? [`${n} ${one}${n > 1 ? "s" : ""}`] : [];
  const of = f => { const p = places.filter(q => (q.folder || "") === f), d = drives.filter(q => (q.folder || "") === f); return { in: mixed(p.map(spot), d.map(({ folder, ...o }) => o)).slice(0, 60), more: [...many(p.length, "place"), ...many(d.length, "drive")].join(", ") } };
  return { all: [...names.map(name => ({ name, ...of(name) })), ...of("").in], more: [...many(places.length, "place"), ...many(drives.length, "drive")].join(", ") };
}
async function list() { tell("drives", (await stored()).all) }
/** The map without a route, around where one is; it stays where it is moved to */
let seen = null, heading = null, held = false, last = 0; const arrow = guide.me.getElement();
/** It lies as chosen for the drives: tilted, or from above with the way ahead or the north at the top */
const LAST = "roadahead-carat"; let wrote = 0;   // where the car was: the map begins there, not where the phone's map was left
try { const at = JSON.parse(localStorage.getItem(LAST)); if (at?.length === 2 && at.every(Number.isFinite)) map.jumpTo({ center: at, zoom: 14 }) } catch {}
function here(ms = 0) {
  if (guide.on || !seen) return; const view = guide.lie(), way = view === "north" ? 0 : heading ?? 0; arrow.classList.toggle("still", heading === null); guide.glide({ lon: seen[0], lat: seen[1], way: heading ?? 0 }, ms); if (held) return;
  const p = { top: 0, bottom: 0, left: 0, right: 0, ...car.pad }, is = map.getPadding(); if (Object.keys(p).some(k => p[k] !== is[k])) map.setPadding(p);   // it stops the movement each time
  map.easeTo({ center: seen, zoom: Math.max(12, Math.min(15, map.getZoom())), bearing: way, animate: map.getZoom() > 10 && map.getBounds().contains(seen), pitch: view === "tilt" ? 50 : 0, offset: [0, view === "north" ? 0 : (innerHeight - p.top - p.bottom) * .2], duration: ms || 600, easing: x => x, essential: true });
}
const lies = () => tell("view", guide.lie());
let watching; function watchHere(on) { if (watching !== undefined) navigator.geolocation.clearWatch(watching); watching = undefined; if (!guide.on) guide.unseat(); arrow.classList.remove("still"); held = !!window.storms?.wide; if (on) { lies(); here(); if (held) storms.fit(); watching = navigator.geolocation.watchPosition(({ coords: c }) => { const now = Date.now(), ms = now - last < 3000 ? 1100 : 0; last = now; seen = [c.longitude, c.latitude]; if (now - wrote > 6e4) { wrote = now; try { localStorage.setItem(LAST, JSON.stringify(seen)) } catch {} } if (Number.isFinite(c.heading) && c.speed > 1.5) heading = c.heading; here(ms) }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 }) } }
// ---- Satellite needs a good signal. When its pictures, or the roads next to them, take too long, the plain map shows, from the downloaded states, until pictures come quickly again
const base = ahead.base, PHOTOS = ["photo0", "photo1"], ROADS = "openmaptiles", LONG = 4000; let hold = 1e4, next = 0, off = false, open = false, busy = false, said = "", shown = 0; const begun = new Map();
map.on("dataloading", e => { if (e.tile && [...PHOTOS, ROADS].includes(e.sourceId)) begun.set(e.tile, { id: e.sourceId, at: Date.now() }) });
/** The sources that would take long: a part in view was asked for a while ago, and as fast as the others came lately the rest needs as much again and more */
function late() {
  const now = Date.now(), old = new Set(), rest = {}, came = {}; for (const [t, b] of begun) if (!t.uses && t.state !== "loaded" || t.state === "unloaded" || b.came && now - b.came > LONG) begun.delete(t); else if (t.state === "loaded") { b.came ||= now; came[b.id] = (came[b.id] ?? 0) + 1 } else { rest[b.id] = (rest[b.id] ?? 0) + 1; if (now - Math.max(b.at, shown) > LONG) old.add(b.id) }
  return new Set([...old].filter(id => rest[id] > 2 * (came[id] ?? 0)));
}
/** Whether four pictures of here come quickly from either source. One small one also comes with a signal that is too weak for a map */
function quick(ms = 1500) {
  if (!navigator.onLine) return Promise.resolve(false); const c = map.getCenter(), [lon, lat] = seen ?? [c.lng, c.lat], n = 2 ** 12, x = Math.floor((lon + 180) / 360 * n), y = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n), stop = new AbortController(), t = setTimeout(() => stop.abort(), ms);
  const four = to => Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(async ([u, v]) => { const r = await fetch(`${to}/12/${y + v}/${x + u}`.replace(/$/, to.includes("eox") ? ".jpg" : ""), { cache: "no-store", signal: stop.signal }); if (!r.ok) throw Error(r.status); await r.arrayBuffer() }));
  return Promise.any(["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g", "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile"].map(four)).then(() => true, () => false).finally(() => { clearTimeout(t); stop.abort() });
}
const bases = (always = false) => { const c = map.getCenter(), [lon, lat] = seen ?? [c.lng, c.lat], now = JSON.stringify({ photo: base.want, off: off || base.away, weak: navigator.onLine, kept: !!window.regions?.covers([{ lon, lat }]) }); if (always || now !== said) tell("base", said = now) };
/** Each time it falls back the next look at the signal waits longer, so that the map does not go back and forth */
function leave() { off = true; next = Date.now() + hold; hold = Math.min(hold * 2, 12e4); base.leave(true) }
function back() { off = false; shown = Date.now(); base.leave(false) }
async function look() {
  if (base.want && !base.away) {   // on the map now, or being drawn
    if (!navigator.onLine) leave(); else { const l = late(); if (l.has(ROADS) || PHOTOS.every(id => l.has(id) || id === "photo1" && map.getZoom() < 10)) leave(); else { off = false; if (shown && Date.now() - shown > 3e5) hold = 1e4 } }
  } else if (!busy && (base.away ? Date.now() >= next : open && Date.now() >= next)) {
    busy = true; const ok = await quick(); busy = false; if (!base.want) { off = !ok; next = Date.now() + 5000 } else if (base.away) { if (ok) back(); else { off = true; next = Date.now() + 1e4 } }
  }
  if (open) bases();
}
setInterval(look, 1000); addEventListener("offline", look);
/** The choice counts at once, whatever the signal; satellite that cannot come yet waits behind the plain map */
async function choose(photo) {
  if (photo && !base.want) { base.away = !navigator.onLine; shown = Date.now() } if (!photo) base.away = false; base.choose(photo); hold = 1e4; bases(true); if (!photo) return;
  const ok = await quick(2500); if (!base.want) return; if (ok) { if (base.away) back(); else off = false } else { if (!base.away) leave(); tell("say", navigator.onLine ? "Weak signal. Satellite shows when it is better." : "No signal. Satellite shows when there is one.") } bases(true);
}
if (base.want) quick(2500).then(ok => { if (!ok && base.want && !base.away) { leave(); next = Date.now() + 4000; hold = 1e4 } });   // with a weak signal the plain map shows from the start

// ---- Gas, food, groceries and hotels close by
const place = () => seen && Date.now() - last < 6e4 ? Promise.resolve(seen) : new Promise((yes, no) => navigator.geolocation.getCurrentPosition(({ coords: c }) => yes([c.longitude, c.latitude]), no, { enableHighAccuracy: true, maximumAge: 6e4, timeout: 12000 }));
const kinds = () => places.kinds().map(kind => ({ kind, name: places.TYPES[kind].name })); let closeBy = 0;
async function near(kind) {
  if (guide.on) { onWay(kind); return }
  const me = ++closeBy, T = places.TYPES[kind], done = (what, v) => { if (me === closeBy) tell(what, v) }; let at; try { at = await place() } catch { done("nothing", "Your location is not known yet."); return }
  let list = null; if (kind === "charge") list = await chargers.load().catch(() => null); else {
    if (navigator.onLine) list = await places.ask(places.url(kind, ...at, 40)).then(places.read, () => null);
    if (!list) { const [x, y] = places.tileAt(...at).map(Math.floor), got = [], seenAt = new Set(); let read = 0; for (let r = 0; r <= 6 && got.length < 8; r += 2) { const want = []; for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const t = `${x + i}/${y + j}`; if (!seenAt.has(t)) { seenAt.add(t); want.push(t) } } for (const g of await Promise.allSettled(want.map(places.load))) if (g.status === "fulfilled") { read++; got.push(...g.value.filter(q => q.kind === kind)) } if (me !== closeBy) return } list = read ? got : null }
  }
  if (!list) { done("nothing", `No signal, and no ${T.many} on the downloaded map here.`); return }
  const all = places.near(list, at, at).slice(0, 24); if (!all.length) { done("nothing", `No ${T.many} within ${units.far(4e4)} ${units.mi}.`); return }
  done("near", all.map(({ q, far }) => ({ name: q.name, more: [`${units.far(far)} ${units.mi}`, q.what, q.more?.split("\n")[0]].filter(Boolean).join(", "), lon: q.lon, lat: q.lat })));
}
/** During a drive: those on the way ahead, as they are found */
async function onWay(kind) {
  const me = ++closeBy, T = places.TYPES[kind], s = guide.on, put = list => { if (me !== closeBy || guide.on !== s || !list.length) return; const d = s.f.state.d; tell("near", list.filter(q => q.d > d + 300).slice(0, 12).map(q => ({ name: q.name, more: [`${nav.shown(q.d - d)} ahead`, q.off < 250 ? "on the route" : `${nav.shown(q.off)} off the route`, q.what].filter(Boolean).join(", "), lon: q.lon, lat: q.lat, d: q.d, stay: T.stay }))) };
  try { const list = await places.along(kind, s.r, s.f.state.d, places.load, put); if (list.length) put(list); else if (me === closeBy) tell("nothing", `No ${T.many} found near the route ahead.`) } catch { if (me === closeBy) tell("nothing", navigator.onLine ? "The search does not answer right now." : `No signal, and no ${T.many} on the downloaded map here.`) }
}
/** A place that was picked during a drive: as a stop, or in the place of the route */
async function stop(p) { const q = { name: p.name, lon: p.lon, lat: p.lat }; if (!p.own && !p.stay) P.spots.went({ ...q, more: p.more ?? "" }); if (p.d !== undefined && guide.on) q.d = Math.max(p.d, guide.on.f.state.d); await guide.add(q, p.stay ?? 0) }
async function instead(p) {
  const s = guide.on; if (!s) return; clearInterval(watch); tell("say", `Finding the way to ${p.name}…`);
  if (p.saved) { const d = await keeping.get(p.saved); if (!d) { tell("say", "This drive is no longer there."); return } P.open(d) } else { if (!p.own && !p.stay) P.spots.went({ name: p.name, more: p.more ?? "", lon: p.lon, lat: p.lat }); P.drive = { ...P.blank(), places: [{ name: "My location", me: true }, { name: p.name, lon: p.lon, lat: p.lat }] }; P.find() }
  const t = P.drive, since = Date.now(); while (!t.routes.length && !P.problem && Date.now() - since < 45000) await new Promise(r => setTimeout(r, 300));
  if (P.drive !== t || guide.on !== s) return; if (!t.routes.length) { tell("say", P.problem || "No route was found. The current one goes on."); return } t.pick = p.saved ? t.pick : 0; guide.stop(true); guide.start(t, false);
}
/** The routes as far as they are known, again with each piece of weather that comes */
function routes() {
  clearInterval(watch); sent = ""; const since = Date.now(), look = () => { const t = P.drive; if (P.problem) { clearInterval(watch); tell("problem", P.problem); return } if (!t.routes.length) { if (!P.busy && Date.now() - since > 4000) { clearInterval(watch); tell("problem", "No route was found.") } return }
    const now = t.routes.map(r => ({ title: `${P.lasts(r.time)}, ${P.miles(r.length)} ${units.mi}`, text: r.title || "Route", more: P.hardest(r) })), s = JSON.stringify(now); if (s !== sent) tell("routes", sent = s); if (t.routes.every(r => r.all || r.failed) && ahead.data && Date.now() - since > 15000 || Date.now() - since > 90000) clearInterval(watch) }; watch = setInterval(look, 500);
}
window.car = {
  pad: null, scale: 1, list, map: watchHere,
  /** Saved places and drives by their name first, then other places. No text: what was chosen before, for when the car lets nobody type */
  async search(text) { const me = ++asked, own = text ? mixed(P.spots.named(text).map(spot), (await P.saved(text)).map(({ d, ...o }) => o)) : [], found = text ? await P.search(text).catch(() => []) : P.spots.read().went; const kind = text && places.wanted(text), quick = text ? kinds().filter(k => k.kind === kind) : kinds(); if (!text) { const all = await stored().catch(() => null); if (all?.all.length) quick.push({ name: "Saved places", more: all.more, in: all.all }) } if (me === asked) tell("found", [...quick, ...own.slice(0, text ? 3 : 6), ...found].slice(0, text ? 8 : 12)) },
  near, stop, instead, base: choose, bases(on) { open = on; if (on) { bases(true); look() } },
  go(p) { if (!p.own) P.spots.went({ name: p.name, more: p.more ?? "", lon: p.lon, lat: p.lat }); P.drive = { ...P.blank(), places: [{ name: "My location", me: true }, { name: p.name, lon: p.lon, lat: p.lat }] }; P.find(); routes() },
  async saved(id) { const d = await keeping.get(id); if (!d) { tell("problem", "This drive is no longer there."); return } P.open(d); routes() },
  start(i) { watchHere(false); clearInterval(watch); const t = P.drive; if (!t.routes[i]) return; t.pick = i; guide.start(t, false) },
  take() { guide.resume() }, end() { clearInterval(watch); if (guide.on) { guide.stop(true); P.drive = P.blank(); P.draw() } else tell("ended", "") }, voice() { guide.voices() }, storm(what) { storms.answer(what) }, hold(on) { held = on; if (!on) here() }, center() { if (window.storms?.wide) { storms.fit(); return } held = false; if (guide.on) guide.center(); else here() }, look() { guide.look(); lies(); here() }, around() { guide.around() }, seek() { guide.scout() }, accept() { guide.accept() }, refuse() { guide.refuse() }, again() { guide.again() }, original() { guide.original() }, keep() { guide.keepGoing() },
  /** In pixels of the car's screen, which is `wide` */
  room(left, top, right, bottom, wide) { const f = this.scale = innerWidth / wide || 1; [left, top, right, bottom] = [left, top, right, bottom].map(v => Math.round(v * f)); this.pad = { left, top, right, bottom }; credit.style.cssText = `right:${right + 6}px;bottom:${bottom + 4}px`; if (guide.on) map.setPadding(this.pad); else if (watching !== undefined) here(); if (window.storms?.open) storms.fit() },
  pan(x, y) { held = true; guide.free(); map.panBy([x * this.scale, y * this.scale], { duration: 0 }) }, zoom(by) { if (by > 0) { held = true; guide.free(); map.easeTo({ zoom: map.getZoom() + Math.log2(by), duration: 0 }) } }
};
tell("ready", "");
})();
