// Live traffic on the page (traffic.js reads it): measured stretches as a thin line beside the road, on the side of their direction, and their delay in the times of drives and commutes
"use strict";
(root => {
if (!root.ahead) return;
const { map, hooks, dressed, WIDE, el, bubble, ago } = ahead, T = traffic, D = drive, EVERY = 3 * 6e4, REST = 10 * 6e4, NONE = { type: "FeatureCollection", features: [] };
let lines = null, loading = null, live = {}, list = [], of = new WeakMap(), wanted = [], drawn = ""; const asked = new Map(), failed = new Set(), going = new Map();
const box = l => l.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]), meet = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const load = () => loading ??= fetch("corridors.json").then(r => { if (!r.ok) throw Error(r.status); return r.json() }).then(f => { lines = T.unpack(f); for (const q of lines) q.box = box(q.shape) }).catch(() => { loading = null });
const measured = b => new Set((lines ?? []).filter(q => T.READY.includes(q.state) && meet(q.box, b)).map(q => q.state));   // the states with measured roads there
async function ask(states) {   // each source every three minutes at most, and one that does not answer every ten
  if (navigator.onLine === false) return; const t = Date.now(), jobs = []; let news = false;
  T.ASK.forEach(([ids, url, read], i) => { if (!ids.some(id => states.has(id))) return; if (going.has(i)) { jobs.push(going.get(i)); return } if (t - (asked.get(i) ?? 0) < (failed.has(i) ? REST : EVERY)) return; asked.set(i, t);
    const job = (async () => { try { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error(r.status); const got = read(await r.json()); live = { ...Object.fromEntries(Object.entries(live).filter(([k]) => !ids.includes(k.slice(0, 2)))), ...got }; failed.delete(i); news = true } catch { failed.add(i) } finally { going.delete(i) } })(); going.set(i, job); jobs.push(job) });
  if (!jobs.length) return; await Promise.all(jobs); if (news) fresh(); else said();
}
/** What is known, worked out again: also as values grow too old */
function fresh() { const was = JSON.stringify(list.map(s => [s.road, s.a, s.b, Math.round(s.times * 10)])); list = lines ? T.now(lines, live).map(s => ({ ...s, box: box(s.l) })) : []; draw(); if (was !== JSON.stringify(list.map(s => [s.road, s.a, s.b, Math.round(s.times * 10)]))) { of = new WeakMap(); hooks.reports?.(); hooks.traffic?.() } }
/** The measured stretches of a route, slow or not: D.plan asks for them */
T.of = r => { if (!list.length || !r?.shape?.length) return null; let a = of.get(r); if (!a) { const b = box(r.shape), some = list.filter(s => meet(s.box, b)); of.set(r, a = some.length ? T.onRoute(r, some) : []) } return a };
/** These routes are looked at now: their traffic is asked for, and kept up to date for a while */
async function want(routes) { const t = Date.now(), b = routes.filter(r => r?.shape?.length).map(r => ({ t, box: box(r.shape) })); wanted = [...wanted.filter(q => t - q.t < 2 * EVERY && !b.some(n => String(n.box) === String(q.box))), ...b].slice(-12); if (!b.length) return; await load(); if (lines) await ask(new Set(b.flatMap(q => [...measured(q.box)]))) }
const on = () => !ahead.isOff("traffic"), view = () => { const b = map.getBounds(); return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] };
async function look() {
  if (document.hidden && !document.body.classList.contains("guiding")) return; const seen = on() && map.getZoom() >= 5; if (!seen && !wanted.length) { said(); return } await load(); if (!lines) return;
  const t = Date.now(), states = seen ? measured(view()) : new Set(); for (const q of wanted) if (t - q.t < 2 * EVERY) for (const s of measured(q.box)) states.add(s); await ask(states); said();
}

// ---- On the map
const COLOR = night => ["match", ["get", "level"], 0, night ? "#3fbf7f" : "#2e9e5b", 1, night ? "#ffd84d" : "#f5c400", 2, night ? "#ff8f2e" : "#f07800", night ? "#d8344e" : "#8b0f1a"], BESIDE = ["interpolate", ["linear"], ["zoom"], 5, 3.4, 12, 7.5, 16, 9];
function draw() {
  const a = on() ? list : [], data = a.length ? { type: "FeatureCollection", features: a.map((s, i) => ({ type: "Feature", properties: { level: s.level, i }, geometry: { type: "LineString", coordinates: s.l } })) } : NONE; map.getSource?.("traffic")?.setData(data); said();
}
function said() {
  const small = document.querySelector('#ways [data-k="traffic"]')?.parentElement.querySelector("small"); if (!small) return; const here = lines && map.getZoom() >= 5 ? measured(view()) : null, bad = here && T.ASK.some(([ids], i) => failed.has(i) && ids.some(id => here.has(id))), some = here && list.some(s => meet(s.box, view()));
  const text = map.getZoom() < 5 ? "Zoom in to see it" : here && !here.size ? "Not measured here" : here && !some && bad ? "Could not be loaded" : "Main roads that are measured"; if (text !== drawn) small.textContent = drawn = text;
}
dressed.push((under, night) => {
  const before = map.getLayer("over-edge") ? "over-edge" : under; map.addSource("traffic", { type: "geojson", data: NONE }); const layout = { "line-cap": "round", "line-join": "round", "line-sort-key": ["get", "level"] };
  map.addLayer({ id: "traffic-edge", type: "line", source: "traffic", layout: { ...layout, visibility: night ? "visible" : "none" }, paint: { "line-color": "#0a1a2b", "line-width": WIDE(4.4, 7.4), "line-offset": BESIDE } }, before); map.addLayer({ id: "traffic", type: "line", source: "traffic", layout, paint: { "line-color": COLOR(night), "line-width": WIDE(2.8, 4.8), "line-offset": BESIDE } }, before); draw(); look();
});
const click = hooks.click; hooks.click = e => {
  if (click?.(e)) return true; if (!map.getLayer("traffic")) return false; const near = n => [[e.point.x - n, e.point.y - n], [e.point.x + n, e.point.y + n]], f = [0, 4].flatMap(n => map.queryRenderedFeatures(near(n), { layers: ["traffic"] }))[0], s = f && list[f.properties.i]; if (!s || map.queryRenderedFeatures(near(2), { layers: ["worst", "points"] }).length || !s.level && map.queryRenderedFeatures(near(2), { layers: ["lines", "guess"].filter(l => map.getLayer(l)) }).length) return false;
  const by = T.who(s.state), more = Math.round(s.clear * (s.times - 1) / 60); bubble([e.lngLat.lng, e.lngLat.lat], [el("header", {}, el("div", {}, el("h2", { textContent: s.level ? T.NAMES[s.level] + " traffic" : "Traffic is moving" }), el("div", { textContent: s.road }))), el("p", { textContent: !s.level ? s.est ? "Probably not slow here." : "Measured here, and not slow." : `About ${units.limit(s.mph)} ${units.speed}${more >= 1 ? `, ${more} min longer than on a clear road` : ""}.` }), ...(s.est ? [el("p", { className: "soft", textContent: s.gap ? "Estimated from the sensors on either side." : "Estimated: a sensor here is out." })] : []), el("p", {}, el("a", { href: by.page, target: "_blank", rel: "noopener", textContent: `${by.by}: ${ago(s.at)}` }))]); return "traffic";
};
let timer; const soon = () => { clearTimeout(timer); timer = setTimeout(look, 600) }; map.on("moveend", soon); hooks.trafficked = () => { draw(); look() }; setInterval(() => { if (list.length) fresh(); look() }, 6e4); document.addEventListener("visibilitychange", () => { if (!document.hidden) soon() }); addEventListener("online", soon);
root.jams = { want, get list() { return list }, get failed() { return failed.size } };
})(globalThis);
