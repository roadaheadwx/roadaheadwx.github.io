// On the car's screen (Android Auto): the car shows lists and directions itself (CarScreens.java) and asks here for what is in them. This page draws only the map
"use strict";
(() => {
const APP = window.RoadAheadApp; if (!APP?.car?.()) return; const { map } = ahead, P = planner; document.body.classList.add("car"); const credit = ahead.el("div", { id: "credit", textContent: "© OpenStreetMap contributors" }); document.body.append(credit); let watch = 0, sent = "", asked = 0;
const tell = (what, v) => APP.told(what, typeof v === "string" ? v : JSON.stringify(v));
const spot = p => ({ name: p.name, more: ["Saved place", p.more].filter(Boolean).join(", "), lon: p.lon, lat: p.lat, own: true });
/** The first few places before the drives, the others after them: the car shows only some six rows */
const mixed = (places, drives) => [...places.slice(0, 3), ...drives, ...places.slice(3)];
/** The folders first, each with what is in it, then what is in none */
async function list() {
  const all = await P.saved("").catch(() => []), places = P.spots.read().places, drives = all.map(({ d, ...o }) => ({ ...o, folder: d.folder })), names = [...new Set([...places, ...drives].map(q => q.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b)), many = (n, one) => n ? [`${n} ${one}${n > 1 ? "s" : ""}`] : [];
  const of = f => { const p = places.filter(q => (q.folder || "") === f), d = drives.filter(q => (q.folder || "") === f); return { in: mixed(p.map(spot), d.map(({ folder, ...o }) => o)).slice(0, 60), more: [...many(p.length, "place"), ...many(d.length, "drive")].join(", ") } };
  tell("drives", [...names.map(name => ({ name, ...of(name) })), ...of("").in]);
}
/** The map without a route, around where one is; it stays where it is moved to */
let seen = null, held = false; const dot = new maplibregl.Marker({ element: ahead.el("div", { className: "me" }) });
function here() { if (guide.on || !seen) return; dot.setLngLat(seen).addTo(map); if (held) return; map.setPadding(car.pad ?? {}); map.easeTo({ center: seen, zoom: Math.max(12, Math.min(15, map.getZoom())), bearing: 0, pitch: 0, duration: 600 }) }
let watching; function watchHere(on) { if (watching !== undefined) navigator.geolocation.clearWatch(watching); watching = undefined; dot.remove(); held = false; if (on) { here(); watching = navigator.geolocation.watchPosition(({ coords: c }) => { seen = [c.longitude, c.latitude]; here() }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 }) } }
/** The routes as far as they are known, again with each piece of weather that comes */
function routes() {
  clearInterval(watch); sent = ""; const since = Date.now(), look = () => { const t = P.drive; if (P.problem) { clearInterval(watch); tell("problem", P.problem); return } if (!t.routes.length) { if (!P.busy && Date.now() - since > 4000) { clearInterval(watch); tell("problem", "No route was found.") } return }
    const now = t.routes.map(r => ({ title: `${P.lasts(r.time)}, ${P.miles(r.length)} ${units.mi}`, text: r.title || "Route", more: P.hardest(r) })), s = JSON.stringify(now); if (s !== sent) tell("routes", sent = s); if (t.routes.every(r => r.all || r.failed) && ahead.data && Date.now() - since > 15000 || Date.now() - since > 90000) clearInterval(watch) }; watch = setInterval(look, 500);
}
window.car = {
  pad: null, scale: 1, list, map: watchHere,
  /** Saved places and drives by their name first, then other places. No text: what was chosen before, for when the car lets nobody type */
  async search(text) { const me = ++asked, own = mixed(P.spots.named(text).map(spot), (await P.saved(text)).map(({ d, ...o }) => o)), found = text ? await P.search(text).catch(() => []) : P.spots.read().went; if (me === asked) tell("found", [...own.slice(0, text ? 3 : 6), ...found].slice(0, 8)) },
  go(p) { if (!p.own) P.spots.went({ name: p.name, more: p.more ?? "", lon: p.lon, lat: p.lat }); P.drive = { ...P.blank(), places: [{ name: "My location", me: true }, { name: p.name, lon: p.lon, lat: p.lat }] }; P.find(); routes() },
  async saved(id) { const d = await keeping.get(id); if (!d) { tell("problem", "This drive is no longer there."); return } P.open(d); routes() },
  start(i) { watchHere(false); clearInterval(watch); const t = P.drive; if (!t.routes[i]) return; t.pick = i; guide.start(t, false) },
  take() { guide.resume() }, end() { clearInterval(watch); if (guide.on) { guide.stop(true); P.drive = P.blank(); P.draw() } else tell("ended", "") }, voice() { guide.voices() }, center() { held = false; if (guide.on) guide.center(); else here() }, look() { guide.look() }, around() { guide.around() }, keep() { guide.keepGoing() },
  /** In pixels of the car's screen, which is `wide` */
  room(left, top, right, bottom, wide) { const f = this.scale = innerWidth / wide || 1; [left, top, right, bottom] = [left, top, right, bottom].map(v => Math.round(v * f)); this.pad = { left, top, right, bottom }; credit.style.cssText = `right:${right + 6}px;bottom:${bottom + 4}px`; if (guide.on) map.setPadding(this.pad); else if (watching !== undefined) here() },
  pan(x, y) { held = true; guide.free(); map.panBy([x * this.scale, y * this.scale], { duration: 0 }) }, zoom(by) { if (by > 0) { held = true; guide.free(); map.easeTo({ zoom: map.getZoom() + Math.log2(by), duration: 0 }) } }
};
tell("ready", "");
})();
