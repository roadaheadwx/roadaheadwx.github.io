// Saved drives, and what is kept of them for when there is no connection: the route, the forecast, the reports and the map along the way
"use strict";
(() => {
const open = () => new Promise((ok, no) => { const q = indexedDB.open("roadahead", 1); q.onupgradeneeded = () => q.result.createObjectStore("drives", { keyPath: "id" }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) });
const act = async (mode, f) => { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction("drives", mode), q = f(t.objectStore("drives")); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error) }) } finally { db.close() } };
const all = () => act("readonly", s => s.getAll()).then(l => l.filter(d => d.id !== "now").sort((a, b) => b.at - a.at)), get = id => act("readonly", s => s.get(id)), put = (d, quiet) => act("readwrite", s => s.put(d)).then(() => changed(d.id, quiet)), changed = (id, quiet) => { if (!quiet && id !== "now") document.dispatchEvent(new Event("drives")) };   // quiet: it came from another device
const TILES = "https://tiles.openfreemap.org/", MAP = "kept-map", MOST = 2600, BYTES = 50e6, AT_ONCE = 4;   // what OpenFreeMap can bear: little at a time, and only what a person asked for
const cell = (lon, lat, z) => { const n = 2 ** z; return [Math.floor((lon + 180) / 360 * n), Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n)] };
/** The tiles along a route, the needed ones first: overview, then the road itself, then the surroundings of the turns, then those of the rest */
function tilesOf(r) {
  const sets = [new Set(), new Set(), new Set(), new Set()], add = (s, z, x, y, ring) => { for (let u = -ring; u <= ring; u++) for (let v = -ring; v <= ring; v++) sets[s].add(`${z}/${x + u}/${y + v}`) };
  let last = -1e9; r.shape.forEach((p, i) => { const steps = i && r.cum[i] - r.cum[i - 1] > 700 ? Math.ceil((r.cum[i] - r.cum[i - 1]) / 700) : 1; for (let k = 1; k <= steps; k++) { const q = i ? [0, 1].map(j => r.shape[i - 1][j] + (p[j] - r.shape[i - 1][j]) * k / steps) : p, d = i ? r.cum[i - 1] + (r.cum[i] - r.cum[i - 1]) * k / steps : 0; if (d - last < 350 && i < r.shape.length - 1) continue; last = d; for (let z = 4; z <= 12; z++) add(0, z, ...cell(...q, z), 1); add(1, 13, ...cell(...q, 13), 1); add(1, 14, ...cell(...q, 14), 0); const turn = r.turns.some(t => Math.abs(t.d - d) < 2500) || d < 4000 || r.length - d < 4000; add(turn ? 2 : 3, 14, ...cell(...q, 14), turn ? 2 : 1) } });
  const out = new Set(); for (const s of sets) for (const t of s) out.add(t); return [...out];
}
/** What every kept map needs: its styles, letters and symbols. Gives what loads and keeps a file, and the address of the tiles */
async function looks(signal) {
  if (!navigator.serviceWorker?.controller && !await ready()) throw Error("This browser cannot keep maps here."); navigator.storage?.persist?.(); const c = await caches.open(MAP), planet = await (await grab(TILES + "planet")).json();
  async function grab(u, key = u.split("?")[0], fresh = true) { if (!fresh) { const old = await c.match(key); if (old) return old } for (let i = 0; ; i++) try { const q = await fetch(u + (u.includes("?") ? "&" : "?") + "keep", { signal }); if (!q.ok) throw Error(q.status); const b = await q.arrayBuffer(), h = { "Content-Type": q.headers.get("Content-Type") ?? "" }; await c.put(key, new Response(b, { headers: h })); return new Response(b, { headers: h }) } catch (e) { if (signal?.aborted || i > 1) throw e; await new Promise(ok => setTimeout(ok, 800 * (i + 1))) } }
  const fonts = new Set(), sprites = new Set(); for (const n of ["positron", "dark"]) { const s = await (await grab(`${TILES}styles/${n}`)).json(); sprites.add(s.sprite); for (const l of s.layers) if (l.layout?.["text-font"]) fonts.add(l.layout["text-font"].join(",")); for (const q of Object.values(s.sources)) if (q.url) await grab(q.url) }
  for (const s of sprites) for (const e of [".json", ".png", "@2x.json", "@2x.png"]) await grab(s + e, s + e, false); for (const f of fonts) for (const g of ["0-255", "256-511", "8192-8447"]) await grab(`${TILES}fonts/${encodeURIComponent(f)}/${g}.pbf`, `${TILES}fonts/${encodeURIComponent(f)}/${g}.pbf`, false).catch(() => {});
  return { grab, url: planet.tiles[0] };
}
/** Keeps the map along a route. tell(done, all, bytes). Gives { tiles, bytes, whole }. A signal stops it */
async function map(r, tell = () => {}, signal) {
  const { grab, url } = await looks(signal), list = tilesOf(r), wanted = list.slice(0, MOST); let bytes = 0, done = 0, failed = 0;
  const held = [], queue = wanted.slice(), work = async () => { while (queue.length && bytes < BYTES) { signal?.throwIfAborted(); const t = queue.shift(), key = `${TILES}kept/${t}`; try { const [z, x, y] = t.split("/"), q = await grab(url.replace("{z}", z).replace("{x}", x).replace("{y}", y), key, false); bytes += (await q.clone().arrayBuffer()).byteLength; held.push(t) } catch (e) { if (signal?.aborted) throw e; if (++failed > 25) throw Error("The map server does not answer.") } tell(++done, wanted.length, bytes) } };
  await Promise.all(Array.from({ length: AT_ONCE }, work)); return { tiles: held, bytes, whole: held.length >= list.length - failed && !failed, at: Date.now() };
}
async function drop(id, quiet) { const list = await all(), gone = list.find(d => d.id === id); await act("readwrite", s => s.delete(id)); changed(id, quiet); if (!gone?.map) return; const used = new Set(list.filter(d => d.id !== id && d.map).flatMap(d => d.map.tiles)), c = await caches.open(MAP); await Promise.all(gone.map.tiles.filter(t => !used.has(t)).map(t => c.delete(`${TILES}kept/${t}`))) }
/** The tiles of the closest zoom around a place that are kept or can be loaded, for back.net */
async function around(place, ring = 2) { const c = await caches.open(MAP).catch(() => null); return (await Promise.all(back.tilesAround(place, ring).map(async ([x, y]) => { const r = await c?.match(`${TILES}kept/14/${x}/${y}`); return r ? { x, y, bytes: new Uint8Array(await r.arrayBuffer()) } : null }))).filter(Boolean) }
const ready = async () => { if (!navigator.serviceWorker) return false; await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(r, 5000))]); return !!navigator.serviceWorker.controller };
navigator.serviceWorker?.register("sw.js").catch(() => {});
window.keeping = { all, get, put, drop, map, looks, around, tilesOf, ready };
})();
