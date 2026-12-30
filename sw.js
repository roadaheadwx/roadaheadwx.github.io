// Lets the page open without a connection. The page's own files and the reports: the network first, the kept copy if it does not answer. Kept map tiles are used wherever they are
"use strict";
const APP = "app-59", HERE = new URL(registration.scope), PHONE = HERE.hostname === "appassets.androidplatform.net", MAP = "kept-map", PHOTOS = "photos-1", TILES = "https://tiles.openfreemap.org/", FILES = ["./", "index.html", "theme.js", "load.js", "maplibre-gl.js", "maplibre-gl.css", "drive.css", "roads.js", "gather.js", "units.js", "forecast.js", "backup.js", "trip.js", "melt.js", "drive.js", "traffic.js", "nav.js", "back.js", "follow.js", "roadnet.js", "roadwork.js", "page.js", "lies.js", "shade.js", "estimated.js", "jams.js", "alerts.js", "kept.js", "planner.js", "mine.js", "chargers.js", "places.js", "cams.js", "detour.js", "storm.js", "guide.js", "roam.js", "commute.js", "regions.js", "car.js", "sync.js", "syncing.js", "areas.json", "corridors.json", "towns.json", "icon.svg", "manifest.json", "https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.2/dist/maplibre-gl.js", "https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.2/dist/maplibre-gl.css"];
addEventListener("install", e => e.waitUntil(caches.open(APP).then(c => Promise.all([...FILES, "roads.json"].map(f => c.add(new Request(f, { cache: "no-cache" })).catch(() => {})))).then(() => skipWaiting())));
addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => /^app-/.test(n) && n !== APP).map(n => caches.delete(n)))).then(() => clients.claim())));
const tile = url => /^https:\/\/tiles\.openfreemap\.org\/planet\/[^/]+\/(\d+\/\d+\/\d+)\.pbf/.exec(url)?.[1], keyOf = url => { const t = tile(url); return t ? TILES + "kept/" + t : url.split("?")[0] };
/** Gives up after 20 seconds without an answer, so that it can be asked again; an answer that comes slowly has a minute more */
function ask(request, c = new AbortController()) { let t = setTimeout(() => c.abort(), 20000); return fetch(request, { signal: c.signal }).then(r => { clearTimeout(t); setTimeout(() => c.abort(), 60000); return r }, e => { clearTimeout(t); throw e }) }
const soon = (net, ms) => Promise.race([net.catch(() => null), new Promise(r => setTimeout(r, ms))]);   // what came in time, or nothing
let weak = 0;   // when the network last took too long for the map while there was a kept copy. For half a minute the kept copies then come first
const whole = r => r.ok ? r.arrayBuffer().then(b => new Response(b, { headers: { "Content-Type": r.headers.get("Content-Type") ?? "" } })) : r, slow = () => Date.now() - weak < 30000;   // with a weak signal the first bytes come long before the last
/** After `wait` the kept copy, if there is one; if not, a slow answer is still better than none. What is kept of the map's style is only for that */
async function first(request, name, key, wait) {
  const how = { ignoreSearch: true, ignoreVary: true }, c = await caches.open(name), old = async () => await c.match(key, how) ?? (name === APP ? undefined : (await caches.open(APP)).match(key, how));
  const net = ask(request).then(name === MAP ? whole : r => r).then(r => { if (r.ok) { const copy = r.clone(); caches.open(APP).then(a => a.put(key, copy)).catch(() => {}) } return r }), r = await soon(net, name === MAP && slow() ? 0 : wait); if (r?.ok) return r; const o = await old(); if (o && !r && name === MAP && !slow()) weak = Date.now(); return o ?? net;
}
/** In the Android app, a tile that does not come over the network comes from the map of a downloaded region, if there is one */
async function far(request, at) {
  if (!PHONE || !at) return ask(request); const kept = async () => { const r = await fetch(`${HERE}area/${at}.pbf`); return r.ok ? new Response(r.body, { headers: { "Content-Type": "application/x-protobuf", "X-Area": "1" } }) : null }; if (!navigator.onLine || slow()) { const r = await kept(); if (r) return r }
  const c = new AbortController(), net = ask(request, c).then(whole), r = await soon(net, 1500); if (r?.ok) return r; const k = await kept(); if (!k) return r ?? net; if (!r) { weak = Date.now(); c.abort() } return k;
}
addEventListener("notificationclick", e => { const id = e.notification.data?.commute; e.notification.close(); e.waitUntil(clients.matchAll({ type: "window" }).then(l => { if (id) l[0]?.postMessage({ commute: id }); return l[0] ? l[0].focus() : clients.openWindow(id ? `./#commute=${id}` : "./") })) });
addEventListener("fetch", e => {
  const u = e.request.url; if (e.request.method !== "GET") return;
  if (u.startsWith(TILES)) { if (tile(u) || /\/(fonts|sprites)\//.test(u)) e.respondWith(caches.open(MAP).then(c => c.match(keyOf(u))).then(r => r ?? far(e.request, tile(u)))); else e.respondWith(first(e.request, MAP, keyOf(u), 1500)); return }
  if (u.startsWith(`${registration.scope}area/`)) return;   // downloaded regions: straight from the app
  if (!PHONE && /\/load-\dw?\.webp$/.test(u)) { e.respondWith(caches.open(PHOTOS).then(async c => { const old = await c.match(u); if (old) return old; const r = await ask(e.request); if (r.ok) c.put(u, r.clone()).catch(() => {}); return r })); return }   // the photos never change
  if (u.startsWith(registration.scope)) e.respondWith(first(e.request, APP, u.split("?")[0], 6000));
});
