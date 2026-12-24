// What may lie on the roads: one small file for the lower 48 with southern Canada, and for Alaska, which the collector makes every hour from NOAA's numbers (liesmake.js). No page parts here, so that Node can test it
"use strict";
(root => {
const FC = root.forecast, FILE = "https://roadaheadwx.github.io/lies.gz", FINE = 2, WIDE = 6, OLD = 6 * 36e5, NAMES = ["", "Wet", "Snow or ice"];   // cells of 5 km for what lies there, of 15 km for the weather behind it
const FACTS = { temp: [v => v + 101, b => b - 101], snow: [v => 1 + 24 * Math.log2(1 + v), b => 2 ** ((b - 1) / 24) - 1], rain: [v => 1 + 48 * Math.log2(1 + v), b => 2 ** ((b - 1) / 48) - 1] };   // °F; inches of snow and of water in a day. One byte each, 0: not known
const byte = v => Math.min(255, Math.max(1, Math.round(v)));
/** The same rule as drive.estimate, in inches and °F. rain3: of the last 3 hours; older: snow of the two days before; deep: on the ground. 0 for neither, 1 wet, 2 snow or ice, NaN not known */
const judge = ({ now, snow24, rain24, rain3, older = 0, deep = 0 }) => now !== now ? NaN : rain24 >= .03 && now <= 33 || snow24 >= .1 && now <= 35 || older >= 5 && deep >= 5 && now <= 34 ? 2 : rain3 >= .008 ? 1 : 0;
/** Smaller roads are plowed late or not at all: there, snow on the ground is enough in the cold */
const left = ({ now, deep }) => deep >= 3 && now <= 32;
/** areas: { name: { grid: { cols, rows, tie, step } of its cells, code, cols, rows, temp, snow, rain: planes of the wider cells } }: as bytes, for packing */
function pack(t, areas) {
  const parts = [], extra = [], head = { v: 1, t, areas: {} }; for (const [name, a] of Object.entries(areas)) { head.areas[name] = { grid: a.grid, wide: a.wide, ...(a.left && { more: 1 }) }; const plane = k => { const p = Uint8Array.from(a[k], v => v === v ? byte((FACTS[k] ?? FACTS.snow)[0](v)) : 0), c = a.wide.cols; for (let y = 0; y < p.length; y += c) for (let x = c - 1; x > 0; x--) p[y + x] -= p[y + x - 1]; return p }; parts.push(a.code, ...Object.keys(FACTS).map(plane)); if (a.left) extra.push(a.left, plane("deep")) } parts.push(...extra);   // differences pack better. The extra planes come last: app 0.19 reads the file without them
  const h = new TextEncoder().encode(JSON.stringify(head) + "\n"), out = new Uint8Array(h.length + parts.reduce((s, p) => s + p.length, 0)); out.set(h); let at = h.length; for (const p of parts) { out.set(p, at); at += p.length } return out;
}
function unpack(bytes) {
  const end = bytes.indexOf(10), head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end))); if (head.v !== 1) throw Error("version"); let at = end + 1; const take = n => { if (at + n > bytes.length) throw Error("cut short"); return bytes.slice(at, at += n) }, plane = w => { const p = take(w.cols * w.rows); for (let i = 0; i < p.length; i++) if (i % w.cols) p[i] += p[i - 1]; return p }, areas = {};
  for (const [name, { grid, wide }] of Object.entries(head.areas)) { const a = areas[name] = { grid, wide, code: take(grid.cols * grid.rows) }; for (const k of Object.keys(FACTS)) a[k] = plane(wide) }
  for (const [name, h] of Object.entries(head.areas)) if (h.more) { areas[name].left = take(h.grid.cols * h.grid.rows); areas[name].deep = plane(h.wide) }
  return { t: head.t, areas };
}
const placeIn = (name, g, lon, lat) => { const A = FC.AREAS[name], [x, y] = A.at(A.ring(lat), A.side(lon)), c = Math.floor((x - g.tie[3]) / g.step[0]), r = Math.floor((g.tie[4] - y) / g.step[1]); return c >= 0 && r >= 0 && c < g.cols && r < g.rows ? r * g.cols + c : -1 };
/** At a place: 0 neither, 1 wet, 2 snow or ice; null outside the areas. small: for a smaller road */
function at(m, lon, lat, small) { for (const [name, a] of Object.entries(m.areas)) { const i = lat > 15 ? placeIn(name, a.grid, lon, lat) : -1; if (i >= 0 && a.code[i] < 3) return small && a.left?.[i] ? 2 : a.code[i] } return null }
/** The weather behind it: { temp, snow, rain, deep }, or null */
function facts(m, lon, lat) { for (const [name, a] of Object.entries(m.areas)) { const i = placeIn(name, a.wide, lon, lat); if (i >= 0 && a.temp[i]) return Object.fromEntries([...Object.keys(FACTS), "deep"].map(k => [k, a[k]?.[i] ? (FACTS[k] ?? FACTS.snow)[1](a[k][i]) : null])) } return null }
root.lies = { FILE, FINE, WIDE, OLD, NAMES, FACTS, judge, left, pack, unpack, at, facts };
})(globalThis);
