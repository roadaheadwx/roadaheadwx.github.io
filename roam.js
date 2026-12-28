// Weather warnings while driving without a route: as soon as one drives, the road ahead is followed as far as it is clear, and the official warnings on it are told. On the phone the app's own service gives the location, also with the screen off
"use strict";
(() => {
const { kept, keep, el } = ahead, D = drive, F = follow, APP = window.RoadAheadApp ?? null, CAR = !!APP?.car?.(), LOOK = 2 * 6e4, STILL = 10 * 6e4, QUICK = 7;   // how often warnings are asked for; standing still that long ends it; from 7 m/s (16 mph) on one is driving
const KINDS = [["tornado", "Tornado"], ["storm", "Severe thunderstorm"], ["flood", "Flood"], ["winter", "Winter weather"], ["wind", "Wind"], ["fog", "Fog and smoke"], ["other", "Other"]], off = k => (kept.unwarned ?? []).includes(k), wanted = () => kept.roam !== false && KINDS.some(([k]) => !off(k));
let s = null, before = null, quit = 0, timer = 0;
const placed = async () => { if (APP) return !!APP.placed?.(); try { return (await navigator.permissions.query({ name: "geolocation" })).state === "granted" } catch { return false } };

// ---- Is one driving? Looked at now and then while the app is open, and only where the location is allowed already
async function look() {
  clearTimeout(timer); timer = setTimeout(look, 2e4); if (s || guide.on || !wanted() || Date.now() < quit || document.hidden && !CAR || APP && !APP.roams?.() || !navigator.geolocation || !await placed()) return;
  navigator.geolocation.getCurrentPosition(({ coords: c, timestamp: t }) => { const p = { lon: c.longitude, lat: c.latitude, t }, was = before, v = c.speed ?? (was && t - was.t > 3000 && t - was.t < 9e4 && c.accuracy < 60 ? D.meters([was.lon, was.lat], [p.lon, p.lat]) / (t - was.t) * 1000 : 0); before = { ...p, quick: v >= QUICK }; if (v < QUICK || v > 70) return; if (was?.quick && t - was.t < 9e4) begin(); else { clearTimeout(timer); timer = setTimeout(look, 5000) } }, () => {}, { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 });
}
function begin() {
  if (s || guide.on) return; s = { r: null, ref: null, said: new Set(guide.recall()), moved: Date.now(), heard: Date.now(), tried: 0, checked: 0, away: 0, last: null };
  if (APP) { window.roadAheadPlace = (lon, lat, acc, speed, way, t) => fix({ lon, lat, acc, speed: speed < 0 ? null : speed, way: way < 0 ? null : way, t }); APP.roam(true) } else s.watch = navigator.geolocation.watchPosition(({ coords: c, timestamp: t }) => fix({ lon: c.longitude, lat: c.latitude, acc: c.accuracy, speed: c.speed, way: Number.isFinite(c.heading) && c.speed > 1.5 ? c.heading : null, t }), () => {}, { enableHighAccuracy: true, maximumAge: 2000 });
  s.timer = setInterval(() => { if (Date.now() - s.heard > STILL) stop() }, 3e4);
}
/** on: a route begins, which goes on with the app's service */
function stop(on = false) { if (!s) return; clearInterval(s.timer); if (s.watch !== undefined) navigator.geolocation.clearWatch(s.watch); s = null; before = null; if (!on) APP?.roam?.(false) }

// ---- With every location
function fix(f) {
  if (!s) return; const now = Date.now(); s.heard = now; if (f.acc > 100) return; const was = s.last, m = was ? D.meters([was.lon, was.lat], [f.lon, f.lat]) : 0, sec = was ? (f.t - was.t) / 1000 : 0;
  s.speed = f.speed ?? (sec > 0 ? m / sec : s.speed ?? 0); if (s.speed > 2) s.moved = now; else if (now - s.moved > STILL) { stop(); return }
  s.way = F.heading(f, was) ?? s.way; if (!was || m > 40 || f.way !== null) s.last = f; if (s.last) window.storms?.moved({ ...s.last, way: s.way }); if (s.way === undefined) return;
  const at = s.r && on(f); if (s.r && !at) { if (s.ref === null || ++s.away > 2) { if (s.ref === null) s.tried = 0; s.r = null; s.checked = 0 } } else s.away = 0;
  if (at) tell(at.d); if (!s.busy && navigator.onLine && now - s.tried > 15000 && (!s.r || now - s.checked > (s.ref === null ? 3e4 : LOOK) || s.r.length - at?.d < s.speed * 300 && now - s.checked > 3e4)) renew(f);
}
/** Where on the road ahead one is, or null when one has left it */
function on(f) { const h = D.closest(s.r, f.lon, f.lat); if (h.m > (s.ref === null ? 1500 : 120)) return null; return s.speed > 4 && D.turned(D.spot(s.r, h.d).way, s.way) > (s.ref === null ? 40 : 75) ? null : h }
async function renew(f) {
  const mine = s, way = s.way, far = Math.min(40000, Math.max(8000, s.speed * 18 * 60)), here = [f.lon, f.lat]; s.busy = true; s.tried = Date.now();
  try {
    const road = await F.follow(here, way, far, roads, s.speed).catch(() => null), known = road && F.route(road, 20).length > 3000, r = known ? F.route(road, Math.max(9, s.speed)) : F.route({ shape: [here, F.go(here, way, 10000)] }, Math.max(9, s.speed));   // no road is known: straight on, but less far
    await planner.warnings(r); if (s !== mine) return; if (r.warnFailed && !r.warned.length) { if (!s.r) s.checked = 0; return }   // what was known stays, and it is tried again soon
    s.r = r; s.ref = known ? road.ref : null; s.checked = Date.now(); const h = on(s.last ?? f); if (h) tell(h.d);
  } finally { mine.busy = false }
}
function tell(d) {
  for (const q of F.due(s.r, { d, speed: s.speed, now: Date.now(), way: s.way }, { off, said: s.said, ref: s.ref })) { guide.remember(q.id); guide.say([{ kind: "ahead", text: q.text }]); const grave = guide.GRAVE.test(q.title), w = grave && s.r.warned.find(w => (w.id ?? w.title) === q.id), held = w && window.storms?.raise(w, { title: q.title, text: q.when, at: s.last && { ...s.last, way: s.way } }); if (!(held && CAR)) guide.tell(q.title, q.when, grave, true); if (!held && !CAR && !document.hidden) planner.toast(`${q.title}: ${q.when}`) }
}
/** The roads of a tile of the map; the service worker answers from the kept map where there is no connection */
let address = null; const held = new Map();
function roads(t) {
  if (!held.has(t)) { const p = (async () => { address ??= Object.keys(ahead.map.getStyle()?.sources ?? {}).map(q => ahead.map.getSource(q)?.tiles?.[0]).find(u => /openfreemap.*pbf/.test(u ?? "")) ?? (await (await fetch("https://tiles.openfreemap.org/planet")).json()).tiles[0]; const [x, y] = t.split("/"), r = await fetch(address.replace("{z}", F.Z).replace("{x}", x).replace("{y}", y), { signal: AbortSignal.timeout(15000) }); if (r.status === 204 || r.status === 404) return []; if (!r.ok) throw Error(r.status); return F.read(t, new Uint8Array(await r.arrayBuffer())) })(); p.catch(() => held.delete(t)); held.set(t, p); if (held.size > 60) held.delete(held.keys().next().value) } return held.get(t);
}

// ---- The options: in the menu of the layers
const box = document.getElementById("warns"), line = (name, text, is, put) => { const tick = el("input", { type: "checkbox", checked: is() }), small = el("small", { textContent: text }); tick.setAttribute("role", "switch"); tick.onchange = () => { put(tick.checked); keep(); if (!wanted()) stop(); else look() }; return { row: el("label", {}, el("span", {}, name, small), tick), small } };
if (box && !CAR) {
  const free = line("Without a route", "While you drive", () => kept.roam !== false, v => { kept.roam = v; if (v) ask() }), allow = el("button", { type: "button", className: "pill", textContent: "Allow location", hidden: true, onclick: () => ask() });
  const show = async () => { const ok = await placed(); allow.hidden = ok || kept.roam === false; free.small.textContent = ok || kept.roam === false ? APP ? "While you drive" : "While you drive, with this page open" : "Needs your location" }, ask = () => { if (navigator.geolocation) navigator.geolocation.getCurrentPosition(() => { show(); look() }, e => { show(); if (e.code === 1) planner.toast(APP ? "Allow the location for Road Ahead in Android's settings." : "This browser blocks your location for Road Ahead.") }, { timeout: 15000 }) };
  box.append(free.row, allow, ...KINDS.map(([k, name]) => line(name, "", () => !off(k), v => { kept.unwarned = (kept.unwarned ?? []).filter(q => q !== k); if (!v) kept.unwarned.push(k) }).row)); free.row.querySelector("input").addEventListener("change", show); box.closest("details").addEventListener("toggle", show); show();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) look() }); timer = setTimeout(look, 4000);
/** quit: from the notification, not again on this drive */
window.roam = { stop, off, begin, fix, roads, quit() { quit = Date.now() + 2 * 36e5; stop() }, get on() { return s } };
})();
