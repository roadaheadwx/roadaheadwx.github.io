// The storms that need an answer at once (tornado, severe thunderstorm, flash flood, extreme wind): the area of the warning on the map, and an overview of it and of where one is, which stays until it is answered. The area stays on the map until the warning ends
"use strict";
(() => {
const { map, dressed, el } = ahead, APP = window.RoadAheadApp ?? null, CAR = !!APP?.car?.(), NONE = { type: "FeatureCollection", features: [] }, boxes = new Map(), key = w => w.id ?? w.title;
let open = [], at = null, card = null, timer = 0, view = null;
const shapes = () => ({ type: "FeatureCollection", features: [...boxes.values()].map(w => ({ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: w.all } })) });
const draw = () => map.getSource("storms")?.setData(shapes());
const old = () => { let gone = 0; for (const [k, w] of boxes) if (w.until !== null && w.until < Date.now()) { boxes.delete(k); gone++ } if (gone) draw() }; setInterval(old, 3e4);
/** The part of the drive in this warning, if it can still be gone around */
const hazard = () => { const s = guide.on; return s && open.length ? (s.way ?? []).find(q => q.warning && open.some(o => key(o.w) === key(q.warning)) && q.a > s.f.state.d + 300) : null };

/** at: { lon, lat, way }. Gives false where the car's app is too old to ask for an answer: the area shows, and it is told the old way */
function raise(w, { title, text, at: here }) {
  if (w.all) { boxes.set(key(w), w); draw() } if (CAR && !APP.storms?.()) return false; at = here ?? at; const first = !open.length; open = [{ w, title, text }, ...open.filter(o => key(o.w) !== key(w))];
  if (first) { view = guide.on ? null : { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() }; clearInterval(timer); timer = setInterval(fit, 15000) } show(); fit(); return true;
}
function show() {
  if (!open.length) return; const q = hazard(), [{ title, text }] = open, more = open.length > 1 ? `${text}${text ? ". " : ""}And ${open.length - 1} more.` : text; if (CAR) { APP.told("storm", JSON.stringify({ title, text: more, way: !!q })); return }
  card ??= document.body.appendChild(el("div", { id: "storm", role: "alertdialog", ariaLabel: "Weather warning" })); document.body.classList.add("storming"); const pill = (name, what) => el("button", { className: "pill", textContent: name, onclick: () => answer(what) });
  card.replaceChildren(planner.mark("storm"), el("span", {}, el("b", { textContent: title }), el("small", { textContent: more })), ...(q ? [pill("Way around", "around"), pill("Keep going", "keep")] : [pill("OK", "ok")]));
}
/** The areas and the car in one view. Without an area there is nothing to zoom out to */
function fit() {
  const all = open.filter(o => o.w.all); if (!all.length || !ahead.ready) return; const b = all.map(o => o.w.box); if (at) b.push([at.lon, at.lat, at.lon, at.lat]);
  if (guide.on) guide.free(true); else { if (CAR) car.hold(true); if (at) guide.glide({ lon: at.lon, lat: at.lat, way: at.way ?? 0 }, 0) }
  const turn = guide.on && document.querySelector("#guide .turn")?.getBoundingClientRect(), top = turn ? turn.bottom : 0, low = card ? innerHeight - card.getBoundingClientRect().top : 0, own = map.getPadding(), room = CAR ? 30 : 0; map.fitBounds([[Math.min(...b.map(v => v[0])), Math.min(...b.map(v => v[1]))], [Math.max(...b.map(v => v[2])), Math.max(...b.map(v => v[3]))]], { padding: CAR ? room : { top: Math.max(0, top + 50 - own.top), bottom: Math.max(0, low + 30 - own.bottom), left: Math.max(0, 36 - own.left), right: Math.max(0, 36 - own.right) }, bearing: 0, pitch: 0, maxZoom: 12, duration: 900, essential: true });
}
function answer(what) {
  if (!open.length) return; const q = hazard(), was = view; open = []; view = null; clearInterval(timer); card?.remove(); card = null; document.body.classList.remove("storming"); if (CAR) APP.told("calm", "");
  if (guide.on) { guide.center(); if (q) guide.storm(q, what === "around") } else if (CAR) car.hold(false); else { guide.unseat(); if (was) map.easeTo({ ...was, duration: 700 }) }
}
window.storms = { raise, answer, fit, changed: show, get open() { return open.length > 0 }, /** With an area to show: else the map goes on with the car */ get wide() { return open.some(o => o.w.all) }, get boxes() { return [...boxes.values()] },
  /** Every location: the overview is fitted again now and then */
  moved(f) { if (open.length) { at = f; if (!guide.on) guide.glide({ lon: f.lon, lat: f.lat, way: f.way ?? 0 }, 0) } },
  /** A warning that is extended or changed has another area */
  renew(list) { let any = false; for (const w of list ?? []) if (w.all && boxes.has(key(w))) { boxes.set(key(w), w); any = true } if (any) draw() } };
dressed.push((under, night) => {
  const red = night ? "#ff6b62" : "#d32f2f"; map.addSource("storms", { type: "geojson", data: boxes.size ? shapes() : NONE });
  map.addLayer({ id: "storms", type: "fill", source: "storms", paint: { "fill-color": red, "fill-opacity": night ? .2 : .15 } }); map.addLayer({ id: "storms-edge", type: "line", source: "storms", layout: { "line-join": "round" }, paint: { "line-color": red, "line-width": 3 } });
});
})();
