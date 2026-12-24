// Routes without a connection, from the routing files of downloaded regions (github.com/roadaheadwx/maps, roads.py says how they are written).
// answer() takes the question for the route server and answers in its form, so that the rest needs to know no difference. Nothing here touches the page
"use strict";
(root => {
const RAD = Math.PI / 180, text = new TextDecoder(), METER = .1112;   // meters in 1/1000000 degree of latitude
const LINK = 16, BACK = 32, ONLY = 64, ROUND = 128, PRIVATE = 1, UNPAVED = 4, FERRY = 9;
function varints(b, n) { const out = new Float64Array(n ?? b.length); let k = 0; for (let i = 0; i < b.length;) { let v = 0, m = 1, c; do { c = b[i++]; v += (c & 127) * m; m *= 128 } while (c > 127); out[k++] = v } return n === undefined ? out.slice(0, k) : out }
const zag = v => v % 2 ? -(v + 1) / 2 : v / 2;

/** One region from its file, unpacked */
function open(bytes) {
  if (text.decode(bytes.subarray(0, 4)) !== "RAR1") throw Error("not a routing file"); const at = i => bytes[i] + bytes[i + 1] * 256 + bytes[i + 2] * 65536 + bytes[i + 3] * 16777216, n = at(4), head = JSON.parse(text.decode(bytes.subarray(8, 8 + n))), c = {}; let i = 8 + n;
  for (const k of head.columns) { const m = at(i); c[k] = bytes.subarray(i + 4, i + 4 + m); i += 4 + m } if (i !== bytes.length) throw Error("the routing file is cut short");
  const N = head.nodes, E = head.edges, sum = (b, n) => { const v = varints(b, n), o = new Int32Array(n); let s = 0; for (let k = 0; k < n; k++) o[k] = s += zag(v[k]); return o }, from = new Int32Array(E), to = new Int32Array(E), f = varints(c.from, E), t = varints(c.to, E); let s = 0; for (let k = 0; k < E; k++) { s += f[k]; from[k] = s; to[k] = s + zag(t[k]) }
  const bendAt = new Uint32Array(E + 1), b = c.bends; let p = 0; const skip = () => { while (b[p] > 127) p++; p++ }; for (let e = 0; e < E; e++) { bendAt[e] = p; let v = 0, m = 1, q; do { q = b[p++]; v += (q & 127) * m; m *= 128 } while (q > 127); for (let k = 0; k < 2 * v; k++) skip() } bendAt[E] = p;
  const q = varints(c.turns, 4 * head.turns), turns = []; let a = 0, v = 0; for (let k = 0; k < q.length; k += 4) { a += zag(q[k]); v += zag(q[k + 1]); turns.push([a, v, a + zag(q[k + 2]), q[k + 3]]) }
  return { made: head.made, N, E, lon: sum(c.lon, N), lat: sum(c.lat, N), mark: c.mark, from, to, kind: c.kind, more: c.more, speed: c.speed, meters: Uint32Array.from(varints(c.meters, E)), name: Uint32Array.from(varints(c.name, E)), sign: Uint32Array.from(varints(c.sign, E)), bends: b, bendAt, turns, texts: text.decode(c.texts).split("\n") };
}
/** Several regions as one: points in the same place are one point */
function join(list) {
  const total = k => list.reduce((n, r) => n + r[k].length, 0), glue = (k, Kind) => { const o = new Kind(total(k)); let i = 0; for (const r of list) { o.set(r[k], i); i += r[k].length } return o };
  const g = { made: list.map(r => r.made).sort()[0] }; if (list.length === 1) Object.assign(g, list[0]); else {
    for (const [k, K] of [["lon", Int32Array], ["lat", Int32Array], ["mark", Uint8Array], ["kind", Uint8Array], ["more", Uint8Array], ["speed", Uint8Array], ["meters", Uint32Array], ["bends", Uint8Array]]) g[k] = glue(k, K);
    g.N = g.lon.length; g.E = g.kind.length; g.from = new Int32Array(g.E); g.to = new Int32Array(g.E); g.name = new Uint32Array(g.E); g.sign = new Uint32Array(g.E); g.bendAt = new Uint32Array(g.E + 1); g.turns = []; g.texts = []; let n = 0, e = 0, b = 0; const box = r => { let o = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < r.N; i++) o = [Math.min(o[0], r.lon[i]), Math.min(o[1], r.lat[i]), Math.max(o[2], r.lon[i]), Math.max(o[3], r.lat[i])]; return o }, boxes = list.map(box), same = new Int32Array(g.N), known = new Map();
    for (const [j, r] of list.entries()) { const near = boxes.filter((_, k) => k !== j); for (let i = 0; i < r.N; i++) { same[n + i] = n + i; const x = r.lon[i], y = r.lat[i]; if (!near.some(o => x >= o[0] && x <= o[2] && y >= o[1] && y <= o[3])) continue; const k = (x + 18e7) * 18e7 + y + 9e7, was = known.get(k); if (was === undefined) known.set(k, n + i); else same[n + i] = was }
      for (let i = 0; i < r.E; i++) { g.from[e + i] = same[n + r.from[i]]; g.to[e + i] = same[n + r.to[i]]; g.name[e + i] = r.name[i] + g.texts.length; g.sign[e + i] = r.sign[i] + g.texts.length; g.bendAt[e + i] = r.bendAt[i] + b } for (const [a, v, c, only] of r.turns) g.turns.push([a + e, same[n + v], c + e, only]); g.texts.push(...r.texts.slice(0, 0)); for (const s of r.texts) g.texts.push(s); n += r.N; e += r.E; b += r.bends.length } g.bendAt[g.E] = b;
  }
  return ready(g);
}
/** Out of each point: the ways that may be driven, as edge * 2, + 1 against its direction */
function ready(g) {
  const { E, N, from, to, kind } = g, first = new Uint32Array(N + 1), can = s => !(kind[s >> 1] & (s & 1 ? ONLY : BACK)); for (let s = 0; s < 2 * E; s++) if (can(s)) first[(s & 1 ? to : from)[s >> 1] + 1]++; for (let i = 0; i < N; i++) first[i + 1] += first[i];
  const out = new Uint32Array(first[N]), at = first.slice(); for (let s = 0; s < 2 * E; s++) if (can(s)) out[at[(s & 1 ? to : from)[s >> 1]]++] = s; g.first = first; g.out = out; g.can = can; g.rules = new Map(); for (const [a, v, b, only] of g.turns) (g.rules.get(a) ?? g.rules.set(a, []).get(a)).push([v, b, only]);
  g.end = s => (s & 1 ? from : to)[s >> 1]; g.begin = s => (s & 1 ? to : from)[s >> 1]; return g;
}
/** The points of an edge in 1/1000000 degree: [x, y, x, y, …] */
function shape(g, e) {
  const a = g.from[e], b = g.to[e], o = [g.lon[a], g.lat[a]], d = g.bends; let i = g.bendAt[e], x = even(o[0] / 10), y = even(o[1] / 10); const next = () => { let v = 0, m = 1, c; do { c = d[i++]; v += (c & 127) * m; m *= 128 } while (c > 127); return v }; for (let n = next(); n > 0; n--) { x += zag(next()); y += zag(next()); o.push(x * 10, y * 10) } o.push(g.lon[b], g.lat[b]); return o;
}
const even = v => { const f = Math.floor(v), d = v - f; return d < .5 ? f : d > .5 ? f + 1 : f % 2 ? f + 1 : f };   // rounds as Python does
const bearing = (x0, y0, x1, y1) => (Math.atan2((x1 - x0) * Math.cos(y0 / 1e6 * RAD), y1 - y0) / RAD + 360) % 360, turn = (a, b) => (b - a + 540) % 360 - 180;
/** Directions at the two ends of a way as it is driven: [at its start, at its end], over the first and last 25 meters */
function ways(g, s) {
  g.way ??= new Float32Array(2 * g.E).fill(-1); const q = s >> 1 << 1; if (g.way[q] < 0) { const p = shape(g, s >> 1), n = p.length, k = Math.cos(p[1] / 1e6 * RAD), far = (i, j) => Math.hypot((p[i] - p[j]) * k, p[i + 1] - p[j + 1]) * METER; let a = 2; while (a < n - 2 && far(0, a) < 25) a += 2; let b = n - 4; while (b > 0 && far(n - 2, b) < 25) b -= 2; g.way[q] = bearing(p[0], p[1], p[a], p[a + 1]); g.way[q + 1] = bearing(p[b], p[b + 1], p[n - 2], p[n - 1]) } const u = g.way[q], v = g.way[q + 1]; return s & 1 ? [(v + 180) % 360, (u + 180) % 360] : [u, v];
}
/** The edges by squares of 1/50 degree, in plain arrays: a region has up to millions of them */
function squares(g) {
  if (g.cells) return g.cells; const CELL = 2e4; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < g.N; i++) { const x = g.lon[i], y = g.lat[i]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y } x0 = Math.floor(x0 / CELL) - 25; y0 = Math.floor(y0 / CELL) - 25; const wide = Math.floor(x1 / CELL) + 26 - x0, high = Math.floor(y1 / CELL) + 26 - y0, first = new Uint32Array(wide * high + 1), box = new Int16Array(g.E * 4), d = g.bends;
  for (let e = 0; e < g.E; e++) {   // the box around each, without making a list of its points
    let i = g.bendAt[e], a = g.lon[g.from[e]], b = g.lat[g.from[e]], c = a, f = b, x = even(a / 10), y = even(b / 10); const u = g.lon[g.to[e]], v = g.lat[g.to[e]]; if (u < a) a = u; else c = u; if (v < b) b = v; else f = v; const next = () => { let v = 0, m = 1, q; do { q = d[i++]; v += (q & 127) * m; m *= 128 } while (q > 127); return v };
    for (let n = next(); n > 0; n--) { x += zag(next()); y += zag(next()); const p = x * 10, q = y * 10; if (p < a) a = p; else if (p > c) c = p; if (q < b) b = q; else if (q > f) f = q }
    const k = 4 * e; box[k] = Math.max(0, Math.floor(a / CELL) - x0); box[k + 1] = Math.max(0, Math.floor(b / CELL) - y0); box[k + 2] = Math.min(wide - 1, Math.floor(c / CELL) - x0); box[k + 3] = Math.min(high - 1, Math.floor(f / CELL) - y0); if (box[k + 2] - box[k] > 150 || box[k + 3] - box[k + 1] > 150) box[k + 2] = -1;   // a very long ferry
    for (let x = box[k]; x <= box[k + 2]; x++) for (let y = box[k + 1]; y <= box[k + 3]; y++) first[x * high + y + 1]++;
  }
  for (let i = 0; i < wide * high; i++) first[i + 1] += first[i]; const list = new Uint32Array(first[wide * high]), at = first.slice(); for (let e = 0; e < g.E; e++) for (let k = 4 * e, x = box[k]; x <= box[k + 2]; x++) for (let y = box[k + 1]; y <= box[k + 3]; y++) list[at[x * high + y]++] = e;
  return g.cells = { CELL, in(x, y) { x -= x0; y -= y0; return x < 0 || y < 0 || x >= wide || y >= high ? [] : list.subarray(first[x * high + y], first[x * high + y + 1]) } };
}
const CLASSES = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service_other"];
/** The roads closest to a place: [{ e, f (how far along, 0 to 1), off in meters, x, y }] */
function snap(g, lon, lat, { least = 8, reach = 6000, most = 5 } = {}) {
  const { in: at, CELL } = squares(g), X = lon * 1e6, Y = lat * 1e6, k = Math.cos(lat * RAD), cx = Math.floor(X / CELL), cy = Math.floor(Y / CELL), seen = new Set(), out = []; for (let ring = 0; ring < 5; ring++) {
    for (let x = cx - ring; x <= cx + ring; x++) for (let y = cy - ring; y <= cy + ring; y++) if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) === ring) for (const e of at(x, y)) {
      if (seen.has(e)) continue; seen.add(e); if ((g.kind[e] & 15) > least) continue; const p = shape(g, e), long = []; let best = null, sum = 0; for (let i = 2; i < p.length; i += 2) { const ax = (p[i - 2] - X) * k, ay = p[i - 1] - Y, dx = (p[i] - p[i - 2]) * k, dy = p[i + 1] - p[i - 1], n = dx * dx + dy * dy, f = n ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n)) : 0, off = Math.hypot(ax + f * dx, ay + f * dy) * METER, l = Math.sqrt(n); if (!best || off < best.off) best = { e, off, at: sum + f * l, x: p[i - 2] + f * (p[i] - p[i - 2]), y: p[i - 1] + f * dy }; sum += l } best.f = sum ? best.at / sum : 0; out.push(best) }
    out.sort((a, b) => a.off - b.off); if (out[0] && out[0].off < (ring + .3) * CELL * METER * k) break }
  const first = out[0]; return first && first.off <= reach ? out.filter(o => o.off <= Math.max(first.off * 1.5, first.off + 40)).slice(0, most) : [];
}

// ---- What a way costs. The factor makes the search prefer good roads; the seconds are what is told
const LIKE = [1, 1.01, 1.03, 1.06, 1.1, 1.2, 1.35, 1.9, 3, 1.1], seconds = (g, e) => g.meters[e] / (g.speed[e] / 3.6) * (g.more[e] & 8 ? PACE[g.kind[e] & 15] : 1), PACE = [1, 1.02, 1.05, 1.08, 1.1, 1.15, 1.25, 1.4, 1.4, 1];
const cost = (g, e) => seconds(g, e) * LIKE[g.kind[e] & 15] * (g.more[e] & UNPAVED ? 1.4 : 1);
/** Seconds lost at a point between two ways */
function delay(g, a, b) {
  const n = g.end(a), e = a >> 1, f = b >> 1, ka = g.kind[e], kb = g.kind[f], m = g.mark[n]; let s = m & 1 ? 9 : m & 2 ? 7 : 0; if (g.first[n + 1] - g.first[n] < 3 && e !== f) return s; if ((ka & 15) === FERRY !== ((kb & 15) === FERRY)) return s + 300; if (ka & kb & ROUND) return s; const t = turn(ways(g, a)[1], ways(g, b)[0]), v = Math.abs(t);
  if (e === f || v > 160) return s + 90; if ((ka & 15) === 0 || (kb & 15) === 0 && ka & LINK) return s; return s + (v < 25 ? (kb & 15) < (ka & 15) ? 2 : 0 : v < 60 ? 2 : t < 0 ? 7 : 4) + ((kb & 15) < (ka & 15) - 1 && v > 25 ? 4 : 0);
}
class Heap { constructor() { this.k = []; this.v = [] } get size() { return this.k.length } push(k, v) { const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v); while (i) { const q = i - 1 >> 1; if (K[q] <= k) break; K[i] = K[q]; V[i] = V[q]; i = q } K[i] = k; V[i] = v } pop() { const K = this.k, V = this.v, top = V[0], k = K.pop(), v = V.pop(), n = K.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c } K[i] = k; V[i] = v } return top } }
/** From one place to another: { path: ways as driven, a, b: the snapped ends } or null. shut: edges not to be used; dear: Map(edge → factor); keep: the way the car is on */
function search(g, A, B, { shut = new Set(), dear = null, heading = null, only = null, wide = false } = {}) {
  if (!A.length || !B.length) return null; const S = 2 * g.E, best = new Float32Array(S).fill(Infinity), came = new Int32Array(S).fill(-1), done = new Uint8Array(S), heap = new Heap(), goal = new Map(), bx = B[0].x, by = B[0].y, ax = A[0].x, ay = A[0].y, kx = Math.cos((ay + by) / 2e6 * RAD), far = (x, y, u, v) => Math.hypot((x - u) * kx, y - v) * METER, guess = n => Math.max(0, far(g.lon[n], g.lat[n], bx, by) - 60) / 36, price = e => cost(g, e) * (dear?.get(e) ?? 1), start = new Map(), ends = [];
  for (const b of B) for (const s of [2 * b.e, 2 * b.e + 1]) if (g.can(s) && !shut.has(b.e)) { const v = { b, s, part: s & 1 ? 1 - b.f : b.f }, l = goal.get(g.begin(s)); if (l) l.push(v); else goal.set(g.begin(s), [v]) }
  let end = null; const finish = (v, c, last) => { if (!end || c < end.c) { end = { c, last, ...v } } };
  for (const a of A) for (const s of [2 * a.e, 2 * a.e + 1]) if (g.can(s) && (only === null || only === s) && !(shut.has(a.e) && A.length > 1)) {
    let extra = a.off * .4; if (heading !== null) { const w = ways(g, s), v = Math.abs(turn(heading, a.f < .5 === !(s & 1) ? w[0] : w[1])); if (v > 100) extra += 120 } const part = s & 1 ? a.f : 1 - a.f;
    for (const b of B) if (b.e === a.e && (s & 1 ? b.f <= a.f : b.f >= a.f) && !shut.has(b.e)) finish({ b, s, a, one: true }, extra + b.off * .4 + Math.abs(b.f - a.f) * price(a.e), -1);
    const c = extra + part * price(a.e); if (c < best[s]) { best[s] = c; came[s] = -2; start.set(s, a); heap.push(c + guess(g.end(s)), s) } }
  while (heap.size) {
    if (end && heap.k[0] >= end.c) break; const s = heap.pop(); if (done[s]) continue; done[s] = 1; const e = s >> 1, n = g.end(s), c = best[s], rules = g.rules.get(e)?.filter(r => r[0] === n), must = rules?.find(r => r[2]), free = t => !rules?.length || (must ? t === must[1] : !rules.some(r => r[1] === t));
    for (const v of goal.get(n) ?? []) if (free(v.b.e)) finish(v, c + delay(g, s, v.s) + v.part * price(v.b.e) + v.b.off * .4, s);
    const away = wide ? 0 : Math.min(far(g.lon[n], g.lat[n], bx, by), far(g.lon[n], g.lat[n], ax, ay)), least = away > 2.5e5 ? 2 : away > 1.2e5 ? 3 : away > 6e4 ? 4 : away > 12e3 ? 5 : 15, dead = g.first[n + 1] - g.first[n] === 1;
    for (let i = g.first[n]; i < g.first[n + 1]; i++) { const t = g.out[i], f = t >> 1, k = g.kind[f] & 15; if (done[t] || k > least && k !== FERRY || shut.has(f) || f === e && !dead || !free(f)) continue; const o = c + price(f) + (g.more[f] & PRIVATE && !(g.more[e] & PRIVATE) ? 400 : 0); if (o >= best[t]) continue; const v = o + delay(g, s, t); if (v < best[t]) { best[t] = v; came[t] = s; heap.push(v + guess(g.end(t)), t) } }
  }
  if (!end) return wide ? null : search(g, A, B, { shut, dear, heading, only, wide: true }); if (end.one) return { path: [end.s], a: end.a, b: end.b, cost: end.c }; const path = [end.s]; let s = end.last; while (s >= 0) { path.unshift(s); if (came[s] === -2) break; s = came[s] } return { path, a: start.get(path[0]), b: end.b, cost: end.c };
}

// ---- What is said on the way
const words = s => s.replace(/\bI[ -](\d+)/g, "Interstate $1").replace(/\bUS[ -](\d+)/g, "U.S. $1").replace(/\b(?:SR|WA|ID|OR|CA|NV|UT|MT|WY|CO|AZ|NM)[ -](\d+)/g, "State Route $1"), long = m => root.nav?.spoken ? root.nav.spoken(m) : `${(m / 1609.344).toFixed(1)} miles`, NTH = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th"];
function names(g, e) { const [name, ref] = (g.texts[g.name[e]] || "\t").split("\t"), refs = (ref ?? "").split(";").map(s => s.trim()).filter(Boolean); return (g.kind[e] & 15) < 4 ? [...refs, name].filter(Boolean) : [name, ...refs].filter(Boolean) }
const along = (p, a, b) => { let m = 0; for (let i = a + 1; i <= b; i++) m += Math.hypot((p[i][0] - p[i - 1][0]) * Math.cos(p[i][1] / 1e6 * RAD), p[i][1] - p[i - 1][1]) * METER; return m };
/** The legs of a path in the form of the server */
function leg(g, { path, a, b }) {
  const pts = [], secs = [], acts = [], one = path.length === 1, call = names.bind(null, g), side = t => t < 0 ? "left" : "right", kind = s => g.kind[s >> 1], cls = s => kind(s) & 15, link = s => !!(kind(s) & LINK), big = s => cls(s) === 0 || cls(s) === 1 && !!(kind(s) & (ONLY | BACK));
  const trim = (p, s, first, last) => { let q = []; for (let i = 0; i < p.length; i += 2) q.push([p[i], p[i + 1]]); const k = Math.cos(p[1] / 1e6 * RAD), cum = [0]; for (let i = 1; i < q.length; i++) cum.push(cum[i - 1] + Math.hypot((q[i][0] - q[i - 1][0]) * k, q[i][1] - q[i - 1][1])); let from = 0, to = 1; if (s & 1) { if (first) to = a.f; if (last) from = b.f } else { if (first) from = a.f; if (last) to = b.f } const at = f => { const v = f * cum.at(-1); let i = 1; while (i < cum.length - 1 && cum[i] < v) i++; const r = (v - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [q[i - 1][0] + r * (q[i][0] - q[i - 1][0]), q[i - 1][1] + r * (q[i][1] - q[i - 1][1])] }; if (from > 0 || to < 1) q = [at(from), ...q.filter((_, i) => cum[i] > from * cum.at(-1) && cum[i] < to * cum.at(-1)), at(to)]; return [s & 1 ? q.reverse() : q, Math.max(0, to - from)] };
  const starts = []; path.forEach((s, i) => { const [q, part] = trim(shape(g, s >> 1), s, i === 0, i === path.length - 1); starts.push(Math.max(0, pts.length - 1)); q.forEach((p, k) => { if (k || !pts.length) pts.push(p) }); secs.push(seconds(g, s >> 1) * part + (i ? delay(g, path[i - 1], s) : 0)) }); starts.push(pts.length - 1); while (pts.length < 2) pts.push(pts[0]);
  const sign = s => { const [exit, to] = (g.texts[g.sign[s >> 1]] || "\t").split("\t"); return { exit: exit ?? "", to: (to ?? "").split(";").map(v => v.trim()).filter(Boolean).slice(0, 2) } }, onto = s => { const n = call(s >> 1)[0]; return n ? ` onto ${n}` : "" }, add = (i, type, instruction, more = {}) => acts.push({ i, type, instruction, ...more });
  const COMPASS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"], first = call(path[0] >> 1)[0], from = path[0] & 1 === 1 && a.f < .5 || !(path[0] & 1) && a.f > .5 ? ways(g, path[0])[1] : ways(g, path[0])[0]; add(0, 1, `Drive ${COMPASS[Math.round(from / 45) % 8]}${first ? ` on ${first}` : ""}.`);
  const turnBy = (t, s) => { const v = Math.abs(t); return v > 160 ? [t < 0 ? 13 : 12, `Make a U-turn${onto(s)}.`] : v < 25 ? [8, `Continue${onto(s)}.`] : v < 50 ? [t < 0 ? 16 : 9, `Bear ${side(t)}${onto(s)}.`] : v > 130 ? [t < 0 ? 14 : 11, `Make a sharp ${side(t)}${onto(s)}.`] : [t < 0 ? 15 : 10, `Turn ${side(t)}${onto(s)}.`] };
  for (let i = 1; i < path.length; i++) {
    const p = path[i - 1], s = path[i], n = g.end(p), t = turn(ways(g, p)[1], ways(g, s)[0]), others = []; for (let k = g.first[n]; k < g.first[n + 1]; k++) { const o = g.out[k]; if (o >> 1 !== p >> 1 && o !== s && cls(o) <= 8 && !(g.more[o >> 1] & PRIVATE && !(g.more[s >> 1] & PRIVATE))) others.push([o, turn(ways(g, p)[1], ways(g, o)[0])]) }
    if (kind(s) & ROUND) { if (kind(p) & ROUND) continue; let j = i, exits = 0; while (j < path.length && kind(path[j]) & ROUND) { const m = g.end(path[j]); for (let k = g.first[m]; k < g.first[m + 1]; k++) if (!(g.kind[g.out[k] >> 1] & ROUND) && (g.kind[g.out[k] >> 1] & 15) < 8) { exits++; break } j++ } const o = path[j]; add(i, 26, o === undefined ? "Enter the roundabout." : `Enter the roundabout and take the ${NTH[exits] ?? exits + "th"} exit${onto(o)}.`, { on: o }); i = j; continue }
    if (cls(s) === FERRY && cls(p) !== FERRY) { add(i, 28, `Take the ${call(s >> 1)[0] ?? "ferry"}.`); continue } if (cls(p) === FERRY && cls(s) !== FERRY) { add(i, 29, `Leave the ferry${onto(s)}.`); continue }
    if (link(s) && !link(p)) {
      if (!big(p)) { let j = i, m = 0; while (j < path.length && link(path[j])) m += g.meters[path[j++] >> 1]; const o = path[j]; if (o !== undefined && m < 250 && !big(o)) { const v = turn(ways(g, p)[1], ways(g, o)[0]); if (Math.abs(v) > 20) { const [type, say] = turnBy(v, o); add(i, type, say, { on: o }) } i = j; continue } }
      const q = sign(s), to = q.to.length ? ` toward ${q.to.join(", ")}` : (() => { const o = path.slice(i, i + 14).find(v => !link(v)), n = o !== undefined && call(o >> 1)[0]; return n ? ` onto ${n}` : "" })(); add(i, big(p) ? t < -8 && others.every(o => o[1] > t) ? 21 : 20 : Math.abs(t) < 25 ? 17 : t < 0 ? 19 : 18, big(p) ? `Take ${q.exit ? `exit ${q.exit}` : "the exit"}${to}.` : `${Math.abs(t) < 25 ? "Take" : `Turn ${side(t)} to take`} the ramp${to}.`, q); continue }
    const same = call(p >> 1).some(v => call(s >> 1).includes(v)), v = Math.abs(t); if (!others.length) { if (!same && v >= 50 && call(s >> 1).length) add(i, ...turnBy(t, s)); continue }   // a corner without another road is only said where the name changes
    const rival = others.filter(o => Math.abs(o[1]) < 50 && cls(o[0]) <= Math.max(cls(s), 4) + (link(s) ? 1 : 0));
    if (link(p) && !link(s) && big(s)) { add(i, 25, `Merge${onto(s)}.`); continue }
    if (link(p) && link(s) || big(p) && big(s)) { if (rival.length && v < 50) { const left = rival.every(o => o[1] > t), right = rival.every(o => o[1] < t); if (link(s) || !same) { const q = sign(s); add(i, left ? 24 : right ? 23 : 22, `Keep ${left ? "left" : right ? "right" : "straight"}${q.to.length ? ` toward ${q.to.join(", ")}` : onto(s)}.`, q) } } else if (v >= 50) add(i, ...turnBy(t, s)); continue }
    if (v >= 25 && !(same && v < 55 && !rival.some(o => Math.abs(o[1]) < v + 10))) { add(i, ...turnBy(t, s)); continue }
    if (rival.some(o => Math.abs(o[1]) < v + 5 && cls(o[0]) <= cls(s)) && v >= 8) { const left = rival.every(o => o[1] > t); add(i, left ? 24 : 23, `Keep ${left ? "left" : "right"}${onto(s)}.`); continue } if (!same && call(s >> 1).length && call(p >> 1).length) add(i, 7, `Continue${onto(s)}.`);
  }
  // Two that say the same a few steps apart are one; what is only the next name of a road that lasts a moment is left out
  const time = (i, j) => secs.slice(i, j).reduce((x, y) => x + y, 0), far = (i, j) => { let m = 0; for (let k = i; k < j; k++) m += g.meters[path[k] >> 1]; return m }, list = acts.filter((v, k) => !(k && v.type === 7 && far(v.i, acts[k + 1]?.i ?? path.length) < 150)), mile = v => v.slice(-1) === "." ? v : v + ".";
  const maneuvers = list.map((v, k) => { const j = list[k + 1]?.i ?? path.length, s = v.on ?? path[v.i], m = far(v.i, j), then = list[k + 1] && m < 160 ? ` Then ${list[k + 1].instruction[0].toLowerCase()}${words(list[k + 1].instruction.slice(1))}` : ""; return { type: v.type, instruction: v.instruction, verbal_transition_alert_instruction: words(v.instruction), verbal_pre_transition_instruction: words(mile(v.instruction)) + then, ...(m > 300 ? { verbal_post_transition_instruction: `Continue for ${long(m)}.` } : {}), street_names: call(s >> 1), time: time(v.i, j), length: m / 1609.344, begin_shape_index: starts[v.i], end_shape_index: starts[j], ...(v.exit || v.to?.length ? { sign: { ...(v.exit ? { exit_number_elements: [{ text: v.exit }] } : {}), exit_toward_elements: (v.to ?? []).map(text => ({ text })) } } : {}) } });
  const limits = [], roads = []; let d = 0; path.forEach((s, i) => { const e = s >> 1, m = along(pts, starts[i], starts[i + 1]), n = call(e), v = g.more[e] & 8 ? Math.round(g.speed[e] / 1.609344) : 0, l = limits.at(-1), r = roads.at(-1); if (v) { if (l && l[2] === v && d - l[1] < 1500) l[1] = d + m; else limits.push([d, d + m, v]) } if (n.length) { if (r && r[2].join() === n.join()) r[1] = d + m; else roads.push([d, d + m, n]) } d += m });
  const all = far(0, path.length); maneuvers.push({ type: 4, instruction: "You have arrived at your destination.", verbal_transition_alert_instruction: "You will arrive at your destination.", verbal_pre_transition_instruction: "You have arrived at your destination.", time: 0, length: 0, begin_shape_index: pts.length - 1, end_shape_index: pts.length - 1 }); return { maneuvers, summary: { time: time(0, path.length), length: all / 1609.344 }, limits, roads, end: d, shape: root.drive.encode(pts.map(([x, y]) => [x / 1e6, y / 1e6])) };
}
const fail = (code, message) => Object.assign(Error(message), { code });
/** question: the body for the server's "route". Gives what it would answer, or throws an error with its code */
function answer(g, question) {
  const spots = question.locations.map(p => snap(g, p.lon, p.lat, { least: p.search_filter?.min_road_class ? Math.max(0, CLASSES.indexOf(p.search_filter.min_road_class)) : 8 })); if (spots.some(s => !s.length)) throw fail(171, "No road near this place"); const shut = new Set();
  for (const ring of question.exclude_polygons ?? []) { const lon = (ring[0][0] + ring[2][0]) / 2, lat = (ring[0][1] + ring[2][1]) / 2; for (const s of snap(g, lon, lat, { most: 40 })) if (s.off < 30) shut.add(s.e) }
  const whole = dear => { const legs = []; let only = null, open = null, total = 0; for (let i = 1; i < spots.length; i++) { const first = question.locations[i - 1], o = { shut, dear, heading: i === 1 ? first.heading ?? null : null, only }, from = only === null ? spots[i - 1] : [open.b], r = search(g, from, spots[i], o) ?? (only !== null ? search(g, from, spots[i], { ...o, only: null }) : null); if (!r) throw fail(442, "No path could be found"); total += r.cost; if (open && only !== null) { open = { a: open.a, b: r.b, path: [...open.path.slice(0, -1), ...r.path], cut: 1 } } else open = r; if (question.locations[i].type === "via" && i < spots.length - 1) only = r.path.at(-1); else { legs.push(open); only = null; open = null } } return { legs, total } };
  const trip = w => { const legs = w.legs.map(l => leg(g, l)); const lay = k => { let from = 0; return legs.flatMap(l => { const o = l[k].map(q => [q[0] + from, q[1] + from, q[2]]); from += l.end; return o }) }; return { limits: lay("limits"), roads: lay("roads"), legs, summary: { time: legs.reduce((s, l) => s + l.summary.time, 0), length: legs.reduce((s, l) => s + l.summary.length, 0) }, units: "miles", language: "en-US", status: 0 } }, one = whole(null), out = { trip: trip(one) };
  if (question.alternates && spots.length === 2) { const dear = new Map(), taken = [one], used = w => w.legs.flatMap(l => l.path.map(s => s >> 1)), long = l => l.reduce((s, e) => s + g.meters[e], 0); for (let k = 0; k < question.alternates + 1 && taken.length <= question.alternates; k++) { for (const e of used(taken.at(-1))) dear.set(e, (dear.get(e) ?? 1) * 1.5); let w; try { w = whole(dear) } catch { break } const mine = used(w), t = trip(w); if (t.summary.time > out.trip.summary.time * 1.45 + 300) break; if (taken.some(q => { const s = new Set(used(q)); return long(mine.filter(e => s.has(e))) > .7 * long(mine) })) { for (const e of mine) dear.set(e, (dear.get(e) ?? 1) * 1.2); continue } taken.push(w); (out.alternates ??= []).push({ trip: t }) } }
  return out;
}
root.roadnet = { open, join, answer, snap, shape };
})(globalThis);
