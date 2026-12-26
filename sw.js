// Lets the page open without a connection. The page's own files and the reports: the network first, the kept copy if it does not answer. Kept map tiles are used wherever they are
"use strict";
const APP = "app-31", HERE = new URL(registration.scope), PHONE = HERE.hostname === "appassets.androidplatform.net", MAP = "kept-map", TILES = "https://tiles.openfreemap.org/", FILES = ["./", "index.html", "maplibre-gl.js", "maplibre-gl.css", "drive.css", "roads.js", "gather.js", "units.js", "forecast.js", "backup.js", "trip.js", "melt.js", "drive.js", "traffic.js", "nav.js", "back.js", "roadnet.js", "roadwork.js", "page.js", "lies.js", "shade.js", "estimated.js", "jams.js", "alerts.js", "kept.js", "planner.js", "chargers.js", "places.js", "cams.js", "guide.js", "commute.js", "regions.js", "car.js", "sync.js", "syncing.js", "areas.json", "corridors.json", "towns.json", "icon.svg", "manifest.json", "https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.2/dist/maplibre-gl.js", "https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.2/dist/maplibre-gl.css"];
addEventListener("install", e => e.waitUntil(caches.open(APP).then(c => Promise.all([...FILES, "roads.json"].map(f => c.add(new Request(f, { cache: "no-cache" })).catch(() => {})))).then(() => skipWaiting())));
addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => /^app-/.test(n) && n !== APP).map(n => caches.delete(n)))).then(() => clients.claim())));
const tile = url => /^https:\/\/tiles\.openfreemap\.org\/planet\/[^/]+\/(\d+\/\d+\/\d+)\.pbf/.exec(url)?.[1], keyOf = url => { const t = tile(url); return t ? TILES + "kept/" + t : url.split("?")[0] };
async function first(request, name, key, wait) { const c = await caches.open(name), old = () => c.match(key, { ignoreSearch: true, ignoreVary: true }); try { const r = await fetch(request, { signal: AbortSignal.timeout(wait) }); if (r.ok) { const copy = r.clone(); if (name === APP) c.put(key, copy); return r } return await old() ?? r } catch (e) { const r = await old(); if (r) return r; throw e } }
/** In the Android app, a tile that does not come over the network comes from the map of a downloaded region, if there is one */
async function far(request, at) {
  if (!PHONE || !at) return fetch(request); const kept = async () => { const r = await fetch(`${HERE}area/${at}.pbf`); return r.ok ? new Response(r.body, { headers: { "Content-Type": "application/x-protobuf", "X-Area": "1" } }) : null }; if (!navigator.onLine) { const r = await kept(); if (r) return r }
  try { return await fetch(request, { signal: AbortSignal.timeout(15000) }) } catch (e) { const r = await kept(); if (r) return r; throw e }
}
addEventListener("notificationclick", e => { const id = e.notification.data?.commute; e.notification.close(); e.waitUntil(clients.matchAll({ type: "window" }).then(l => { if (id) l[0]?.postMessage({ commute: id }); return l[0] ? l[0].focus() : clients.openWindow(id ? `./#commute=${id}` : "./") })) });
addEventListener("fetch", e => {
  const u = e.request.url; if (e.request.method !== "GET") return;
  if (u.startsWith(TILES)) { if (tile(u) || /\/(fonts|sprites)\//.test(u)) e.respondWith(caches.open(MAP).then(c => c.match(keyOf(u))).then(r => r ?? far(e.request, tile(u)))); else e.respondWith(first(e.request, MAP, keyOf(u), 6000)); return }
  if (u.startsWith(`${registration.scope}area/`)) return;   // downloaded regions: straight from the app
  if (u.startsWith(registration.scope)) e.respondWith(first(e.request, APP, u.split("?")[0], 6000));
});
