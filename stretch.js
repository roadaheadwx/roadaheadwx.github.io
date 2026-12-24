// Only for the collector: the stretch of road of a report that names two ends, along the official lines of the roads.
// miles.json has them by state and number: [longitude, latitude, mile, then the differences …] in 1/100000 degree and 1/100 mile; from Caltrans (SHN Postmiles) and WSDOT (Milepost Values)
"use strict";
((root) => {
const open = f => { const out = []; let x = 0, y = 0, m = 0; for (let i = 0; i < f.length; i += 3) out.push([(x += f[i]) / 1e5, (y += f[i + 1]) / 1e5, (m += f[i + 2]) / 100]); return out };
const memo = new Map(), linesOf = (miles, state, road) => { const n = /\d+/.exec(road)?.[0], k = state + n; if (!memo.has(k)) memo.set(k, (miles[state]?.[n] ?? []).map(open)); return memo.get(k) };
const km = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos(a[1] * Math.PI / 180), a[1] - b[1]) * 111.2;
/** The place on the lines closest to p: { line, i, f, km } */
function near(lines, p) { let best = null; const k = Math.cos(p[1] * Math.PI / 180); lines.forEach((l, line) => { for (let i = 0; i < l.length - 1; i++) { const ax = (l[i][0] - p[0]) * k, ay = l[i][1] - p[1], dx = (l[i + 1][0] - l[i][0]) * k, dy = l[i + 1][1] - l[i][1], n = dx * dx + dy * dy, f = n ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n)) : 0, d = Math.hypot(ax + f * dx, ay + f * dy) * 111.2; if (!best || d < best.km) best = { line, i, f, km: d } } }); return best }
function atMile(lines, mile) { for (const [line, l] of lines.entries()) for (let i = 0; i < l.length - 1; i++) { const a = l[i][2], b = l[i + 1][2]; if (mile >= a && mile <= b) return { line, i, f: b > a ? (mile - a) / (b - a) : 0, km: 0 } } return null }
function between(lines, a, b) {
  if (!a || !b || a.line !== b.line) return null; if (a.i + a.f > b.i + b.f) [a, b] = [b, a]; const l = lines[a.line], at = q => [0, 1].map(k => +(l[q.i][k] + q.f * (l[q.i + 1][k] - l[q.i][k])).toFixed(5)), out = [at(a), ...l.slice(a.i + 1, b.i + 1).map(q => q.slice(0, 2)), at(b)]; let sum = 0; for (let i = 1; i < out.length; i++) sum += km(out[i - 1], out[i]);
  return sum > .05 && sum < 150 && sum < Math.max(3 * km(out[0], out.at(-1)), km(out[0], out.at(-1)) + 5) ? out : null;   // a longer way around is not the stretch that was meant
}
const drawn = (r, l) => { if (l) { r.l = [l]; delete r.p } };
/** Chain controls and winter closures of California: signs for one direction where it begins, for the other where it ends */
function pairs(list, miles) {
  const by = new Map(); for (const r of list) { const way = /^ca-cc-.*-([NSEW])-\w*$/.exec(r.id)?.[1]; if (!way || !r.p) continue; const lines = linesOf(miles, "CA", r.road), at = near(lines, r.p); if (!at || at.km > .5) continue; const k = r.road + r.kind + at.line; by.has(k) || by.set(k, { lines, on: [] }); by.get(k).on.push({ r, at, up: way === "N" || way === "E", s: at.i + at.f }) }
  for (const { lines, on } of by.values()) { on.sort((a, b) => a.s - b.s || b.up - a.up); const open = []; for (const q of on) if (q.up) open.push(q); else { const from = open.pop(); if (from) drawn(from.r, between(lines, from.at, q.at)) } }
}
const MARKS = /(?:mileposts?|mp|milepoints?)\s*(\d+(?:\.\d+)?)(?:\s*(?:to|and|-|–)\s*(?:mileposts?|mp)?\s*(\d+(?:\.\d+)?))?/gi;
function stretches(state, list, miles) {
  if (state === "CA") pairs(list, miles);
  for (const r of list) {
    if (r.ends) { const { ends } = r; delete r.ends; if (/ramp|connector/i.test(r.title)) continue; const lines = linesOf(miles, state, r.road), [a, b] = ends.map(p => near(lines, p)); if (a?.km < .4 && b?.km < .4) drawn(r, between(lines, a, b)) }
    else if (state === "WA" && r.p && ["closed", "chains", "work"].includes(r.kind)) { const said = new Set([...r.text.matchAll(MARKS)].flatMap(m => [m[1], m[2]]).filter(Boolean).map(Number)); if (said.size !== 2) continue; const lines = linesOf(miles, state, r.road), [a, b] = [...said].map(m => atMile(lines, m)), l = between(lines, a, b); if (l && l.some(q => km(q, r.p) < 8)) drawn(r, l) }
  }
  return list;
}
root.stretch = { stretches, between, near, linesOf };
})(globalThis);
