// What may lie on the roads: one small file for the lower 48 with southern Canada, and for Alaska, which the collector makes every hour from NOAA's numbers (liesmake.js). Also what it becomes along a drive. No page parts here, so that Node can test it
"use strict";
(root => {
const FC = root.forecast, FILE = "https://roadaheadwx.github.io/lies.gz", FINE = 2, WIDE = 6, OLD = 6 * 36e5, NAMES = ["", "Wet", "Snow or ice"];   // cells of 5 km for what lies there, of 15 km for the weather behind it
const FACTS = { temp: [v => v + 101, b => b - 101], snow: [v => 1 + 24 * Math.log2(1 + v), b => 2 ** ((b - 1) / 24) - 1], rain: [v => 1 + 48 * Math.log2(1 + v), b => 2 ** ((b - 1) / 48) - 1] };   // °F; inches of snow and of water in a day. One byte each, 0: not known
const MORE = { main: FACTS.snow, pack: [v => 1 + 600 * Math.log2(1 + v), b => 2 ** ((b - 1) / 600) - 1] };   // what lies on a plowed road, loose and packed, in inches
const byte = v => Math.min(255, Math.max(1, Math.round(v)));
/** areas: { name: { grid: { cols, rows, tie, step } of its cells, code, cols, rows, temp, snow, rain: planes of the wider cells } }: as bytes, for packing */
function pack(t, areas) {
  const parts = [], extra = [], last = [], head = { v: 1, t, areas: {} }; for (const [name, a] of Object.entries(areas)) { head.areas[name] = { grid: a.grid, wide: a.wide, ...(a.other && { more: a.pack ? 2 : 1 }) }; const plane = k => { const p = Uint8Array.from(a[k], v => v === v ? byte((FACTS[k] ?? MORE[k] ?? FACTS.snow)[0](v)) : 0), c = a.wide.cols; for (let y = 0; y < p.length; y += c) for (let x = c - 1; x > 0; x--) p[y + x] -= p[y + x - 1]; return p }; parts.push(a.code, ...Object.keys(FACTS).map(plane)); if (a.other) extra.push(a.other, plane("deep")); if (a.pack) last.push(...Object.keys(MORE).map(plane)) } parts.push(...extra, ...last);   // differences pack better. The extra planes come last: apps 0.19 and 0.20 read the file without them
  const h = new TextEncoder().encode(JSON.stringify(head) + "\n"), out = new Uint8Array(h.length + parts.reduce((s, p) => s + p.length, 0)); out.set(h); let at = h.length; for (const p of parts) { out.set(p, at); at += p.length } return out;
}
function unpack(bytes) {
  const end = bytes.indexOf(10), head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end))); if (head.v !== 1) throw Error("version"); let at = end + 1; const take = n => { if (at + n > bytes.length) throw Error("cut short"); return bytes.slice(at, at += n) }, plane = w => { const p = take(w.cols * w.rows); for (let i = 0; i < p.length; i++) if (i % w.cols) p[i] += p[i - 1]; return p }, areas = {};
  for (const [name, { grid, wide }] of Object.entries(head.areas)) { const a = areas[name] = { grid, wide, code: take(grid.cols * grid.rows) }; for (const k of Object.keys(FACTS)) a[k] = plane(wide) }
  for (const [name, h] of Object.entries(head.areas)) if (h.more) { areas[name].other = take(h.grid.cols * h.grid.rows); areas[name].deep = plane(h.wide) }
  for (const [name, h] of Object.entries(head.areas)) if (h.more > 1) for (const k of Object.keys(MORE)) areas[name][k] = plane(h.wide);
  return { t: head.t, areas };
}
const placeIn = (name, g, lon, lat) => { const A = FC.AREAS[name], [x, y] = A.at(A.ring(lat), A.side(lon)), c = Math.floor((x - g.tie[3]) / g.step[0]), r = Math.floor((g.tie[4] - y) / g.step[1]); return c >= 0 && r >= 0 && c < g.cols && r < g.rows ? r * g.cols + c : -1 };
/** At a place: 0 neither, 1 wet, 2 snow or ice; null outside the areas. small: for a smaller road; dark: in the shade of hills. other: 2 bits each for a small road, a dark one, a small dark one */
function at(m, lon, lat, small, dark) { for (const [name, a] of Object.entries(m.areas)) { const i = lat > 15 ? placeIn(name, a.grid, lon, lat) : -1; if (i >= 0 && a.code[i] < 3) return a.other && (small || dark) ? a.other[i] >> (dark ? small ? 4 : 2 : 0) & 3 : a.code[i] } return null }
/** The weather behind it: { temp, snow, rain, deep }, or null */
function facts(m, lon, lat) { for (const [name, a] of Object.entries(m.areas)) { const i = placeIn(name, a.wide, lon, lat); if (i >= 0 && a.temp[i]) return Object.fromEntries([...Object.keys(FACTS), "deep", ...Object.keys(MORE)].map(k => [k, a[k]?.[i] ? (FACTS[k] ?? MORE[k] ?? FACTS.snow)[1](a[k][i]) : null])) } return null }
/** What becomes of it with the forecast: spots along a drive [{ d, lon, lat }], all: its forecast [{ d, hours }]. For each spot that the map knows { d, t, codes: a digit for each hour } */
function outlook(m, spots, all) {
  const out = []; for (const { d, lon, lat } of spots) {
    const is = at(m, lon, lat); if (is === null || !all.length) continue; const f = facts(m, lon, lat) ?? {}, hours = all.reduce((a, b) => Math.abs(b.d - d) < Math.abs(a.d - d) ? b : a).hours, s = root.melt.start(), wet = is === 1 ? [.05, .05, .05] : [0, 0, 0]; let codes = "" + is;
    s.main = f.main ?? 0; s.pack = Math.min(root.melt.LAYER, f.pack ?? 0); s.water = is === 1 ? .05 : 0; if (is === 2) s.pack = Math.max(s.pack, .12); else { s.main = Math.min(s.main, .05); s.pack = Math.min(s.pack, .07) }   // the finer map has the last word
    for (const h of hours.slice(1)) { const rain = (h.water ?? 0) / 25.4; wet.push(rain); wet.shift(); root.melt.after(s, { hours: 1, temp: h.temp, sun: root.melt.light(lat, lon, h.t, h.sky), snow: (h.snow ?? 0) / 2.54, rain }); codes += root.melt.lies(s, h.temp, wet[0] + wet[1] + wet[2])[0] }
    out.push({ d, t: hours[0].t, codes });
  }
  return out;
}
// ---- Getting the file
let sheet = null, tried = 0, asking = null;
const fresh = () => sheet && Date.now() - sheet.t < OLD ? sheet : null;
/** The file, looked for again every 15 minutes, or null. The last one is kept for use without a connection */
const newest = () => asking ??= (async () => {
  const now = Date.now(); if (now - tried < 15 * 6e4) return; tried = now; const c = await root.caches?.open("reports").catch(() => null), read = async r => { const m = unpack(new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer())); if (m.t > (sheet?.t ?? 0)) sheet = m };
  if (!sheet) try { const r = await c?.match("/lies"); if (r) await read(r) } catch {}
  try { const r = await fetch(root.RoadAheadApp ? "/get/" + encodeURIComponent(FILE) : "lies.gz", { cache: "no-cache", signal: AbortSignal.timeout(20000) }); if (!r.ok) throw Error(r.status); const copy = r.clone(); await read(r); await c?.put("/lies", copy) } catch { tried = now - 13 * 6e4 }
})().then(fresh, fresh).finally(() => { asking = null });
/** Along a drive with its forecast, for drive.estimate: from the file, and where it does not reach from the weather of the last days, asked for at these places. Null where neither answers */
async function along(r, places, ask) {
  const D = root.drive, m = await newest(), n = Math.min(200, Math.max(20, Math.ceil(r.length / 5000))), out = m ? outlook(m, Array.from({ length: n }, (_, i) => { const d = r.length * (i + .5) / n, s = D.spot(r, d); return { d, lon: s.lon, lat: s.lat } }), r.all ?? []) : [], rest = places.filter(p => !m || at(m, p.lon, p.lat) === null).map(({ d, lat, lon, h }) => ({ d, lat, lon, h }));
  if (rest.length) try { out.push(...D.readPast(await ask(D.pastAsk(rest)), rest)) } catch {} return out.length ? out.sort((a, b) => a.d - b.d) : null;
}
root.lies = { outlook, newest, fresh, along, FILE, FINE, WIDE, OLD, NAMES, FACTS, pack, unpack, at, facts };
})(globalThis);
