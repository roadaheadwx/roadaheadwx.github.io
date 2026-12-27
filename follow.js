// The road ahead without a route: from the road one is on, along the same road or straight on, as far as that is clear. The roads are those of the map's tiles. Nothing here touches the page
"use strict";
(root => {
const D = root.drive, Z = 12, SIZE = 4096, RANK = { motorway: 0, trunk: 1, primary: 2, secondary: 3, tertiary: 4 };
const tileOf = ([lon, lat]) => { const n = 2 ** Z; return `${Math.floor((lon + 180) / 360 * n)}/${Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n)}` };
const go = ([lon, lat], way, m) => { const a = way * Math.PI / 180; return [lon + Math.sin(a) * m / 111195 / Math.cos(lat * Math.PI / 180), lat + Math.cos(a) * m / 111195] };
/** Where a line is closest to a place: { i, at, off } */
function onto(line, p) {
  const k = Math.cos(p[1] * Math.PI / 180), M = 111195; let best = null;
  for (let i = 1; i < line.length; i++) { const ax = (line[i - 1][0] - p[0]) * k * M, ay = (line[i - 1][1] - p[1]) * M, bx = (line[i][0] - p[0]) * k * M, by = (line[i][1] - p[1]) * M, ux = bx - ax, uy = by - ay, n = ux * ux + uy * uy; if (!n) continue; const f = Math.min(1, Math.max(0, -(ax * ux + ay * uy) / n)), off = Math.hypot(ax + f * ux, ay + f * uy); if (!best || off < best.off) best = { i, off, at: [line[i - 1][0] + f * (line[i][0] - line[i - 1][0]), line[i - 1][1] + f * (line[i][1] - line[i - 1][1])] } }
  return best;
}
/** The roads of a tile: [{ id, rank, oneway, ref, line, box }]. Their numbers are in a layer of their own and are found by place */
function read(tile, bytes) {
  const [x, y] = tile.split("/").map(Number), n = 2 ** Z, place = ([u, v]) => [(x + u / SIZE) / n * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + v / SIZE) / n))) * 180 / Math.PI], boxed = l => l.reduce((b, [a, c]) => [Math.min(b[0], a), Math.min(b[1], c), Math.max(b[2], a), Math.max(b[3], c)], [180, 90, -180, -90]);
  const names = root.back.roadsIn(bytes, "transportation_name").filter(r => r.ref && r.line.length > 1).map(r => { const line = r.line.map(place); return { ref: r.ref, rank: RANK[r.class], line, box: boxed(line) } });
  return root.back.roadsIn(bytes).filter(r => r.class in RANK && !r.ramp && r.line.length > 1).map((r, i) => {
    const line = r.line.map(place), mid = line[line.length >> 1], q = line.length > 2 ? mid : [(line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2]; let ref = "", off = 30; for (const m of names) { if (m.rank !== RANK[r.class] || !within(m.box, q, 60)) continue; const o = onto(m.line, q); if (o && o.off < off) { off = o.off; ref = m.ref } }
    return { id: `${tile}/${i}`, rank: RANK[r.class], oneway: r.oneway, ref, line, box: boxed(line) };
  });
}
const within = (b, p, m) => { const y = m / 111195, x = y / Math.cos(p[1] * Math.PI / 180); return p[0] >= b[0] - x && p[0] <= b[2] + x && p[1] >= b[1] - y && p[1] <= b[3] + y };
/** The ways to go on from a place, best first: [{ road, line: from the place on, way, off, turn }] */
function choices(roads, p, way, reach, most, not) {
  return roads.flatMap(road => { if (not.has(road.id) || !within(road.box, p, reach)) return []; const o = onto(road.line, p); if (!o || o.off > reach) return [];
    return [1, -1].flatMap(s => { if (road.oneway === -s) return []; const line = [o.at, ...(s > 0 ? road.line.slice(o.i) : road.line.slice(0, o.i).reverse())].filter((q, i, l) => !i || D.meters(l[i - 1], q) > 1); if (line.length < 2) return []; let m = 0, k = 1; while (k < line.length - 1 && m < 80) m += D.meters(line[k - 1], line[k++]); const to = D.bearing(line[0], line[k]), turn = D.turned(way, to); return turn > most ? [] : [{ road, line, way: to, off: o.off, turn }] }) });
}
const upto = (l, n) => { let m = 0; for (let i = 1; i <= n; i++) m += D.meters(l[i - 1], l[i]); return m };
const same = (a, b) => { const l = a.split(";"); return !!a && b.split(";").some(v => l.includes(v)) };
/** from: [lon, lat], way: the heading, far: meters, speed: a fast car is on a large road. load(tile): its roads. { shape, ref, clear: false where it is not known how the road goes on }, or null away from the roads */
async function follow(from, way, far, load, speed = 0) {
  const held = new Map(), have = async p => { const t = tileOf(p); if (!held.has(t)) held.set(t, await load(t)) }, all = () => [...held.values()].flat(), near = async (p, w) => { await have(p); await have(go(p, w, 400)) };
  await near(from, way); const first = choices(all(), from, way, 50, 45, new Set()).map(c => ({ ...c, cost: c.off + c.turn + c.road.rank * (speed > 22 ? 15 : 4) })).sort((a, b) => a.cost - b.cost)[0]; if (!first) return null;
  const shape = [first.line[0]], used = new Set(); let ref = first.road.ref, plain = !ref; let now = first, m = 0, known = ref;
  for (let n = 0; n < 600; n++) {
    used.add(now.road.id); if (now.road.ref) known = now.road.ref; if (plain && n) { plain = m < 5000 && now.road.rank === first.road.rank && now.turn < 25; if (plain && now.road.ref) { ref = now.road.ref; plain = false } }   // a piece without its number: that of the next one, straight on
    for (const q of now.line) { const was = shape.at(-1), d = D.meters(was, q); if (d < 1) continue; if (m + d >= far) { const f = (far - m) / d; shape.push([was[0] + f * (q[0] - was[0]), was[1] + f * (q[1] - was[1])]); return { shape, ref, clear: true } } m += d; shape.push(q) }
    const loop = shape.findIndex((q, i) => i < shape.length - 1 && D.meters(q, shape.at(-1)) < 250 && D.meters(q, shape.at(-1)) < (m - upto(shape, i)) / 6); if (loop > 0) return { shape: shape.slice(0, loop + 1), ref, clear: false };   // round in a circle: that is no road ahead
    let i = shape.length - 1, back = 0; while (i > 0 && back < 80) { back += D.meters(shape[i], shape[i - 1]); i-- } const end = shape.at(-1), w = shape.length > 1 ? D.bearing(shape[i], end) : way; await near(end, w);
    const next = choices(all(), end, w, 45, 70, used).map(c => ({ ...c, cost: c.turn + c.off / 2 + Math.abs(c.road.rank - now.road.rank) * 12, on: same(known, c.road.ref) })).sort((a, b) => b.on - a.on || a.cost - b.cost); if (!next.length) return { shape, ref, clear: false };
    const [a] = next, other = next.find(c => c.on === a.on && c !== a && D.turned(c.way, a.way) > 15); if (!a.on && other && other.cost - a.cost < 25) return { shape, ref, clear: false }; now = a;
  }
  return { shape, ref, clear: false };
}
/** The heading at a place f, or null: phones give 0 at times when they do not know it. was: the place before; how one came from there decides where the two do not agree */
function heading(f, was) {
  const m = was ? D.meters([was.lon, was.lat], [f.lon, f.lat]) : 0, sec = was ? (f.t - was.t) / 1000 : 0, came = m > 40 && sec > 0 && sec < 30 && m / sec < 80 ? D.bearing([was.lon, was.lat], [f.lon, f.lat]) : null;
  return came === null ? f.way || null : f.way === null || D.turned(f.way, came) > 60 ? came : f.way;
}
/** As a route for the other parts: at an even speed, in meters a second */
function route({ shape }, speed) { const cum = [0]; for (let i = 1; i < shape.length; i++) cum.push(cum[i - 1] + D.meters(shape[i - 1], shape[i])); const length = cum.at(-1); return { shape, cum, sec: cum.map(d => d / speed), length, time: length / speed, ends: [length], turns: [], title: "" } }
/** "I-84" as it is on the sign, and as it is said */
const spoken = ref => { const [, a, b] = /^(I|US)-(.+)$/.exec(ref) ?? []; return !ref ? "" : a === "I" ? `Interstate ${b}` : a ? `U.S. ${b}` : `Highway ${ref.replace(/^[A-Z]{2}[ -]/, "")}` }, sign = ref => /^(I|US)-/.test(ref) || !ref ? ref : `Hwy ${ref}`;
const SORTS = [["tornado", /tornado/i], ["storm", /thunderstorm/i], ["flood", /flood|debris/i], ["winter", /winter|snow|blizzard|\bice\b|icing|freez|frost|cold|chill|sleet/i], ["wind", /wind|dust|hurricane|tropical|typhoon/i], ["fog", /fog|smoke|ashfall|visibility/i]];
/** The switch in the options that a warning belongs to */
const sort = title => SORTS.find(([, is]) => is.test(title))?.[0] ?? "other";
const SIDES = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"], side = way => SIDES[Math.round(way / 45) % 8];
/** What to tell now of the official warnings on the road ahead: [{ title, when, text, id }]. here: { d: meters along r, speed, now, way }, off: switched off, ref: the road, or null where only the direction is known. Writes into said */
function due(r, { d, speed, now, way }, { off, said, ref }) {
  const v = Math.max(speed, 9), eta = a => Math.max(0, a - d) / v / 60, half = w => (w.gap ?? 0) / 2;
  const items = (r.warned ?? []).filter(w => w.level >= 2 && !off(sort(w.title))).flatMap(w => { const at = w.at.filter(a => a >= d - half(w)); if (!at.length) return []; const a = Math.max(d, Math.min(...at) - half(w)), then = now + eta(a) * 6e4; return w.from !== null && then < w.from || w.until !== null && then > w.until ? [] : [{ id: w.id ?? w.title, title: w.title, words: w.title, a: Math.min(...at) <= d + half(w) ? d : a, b: Math.max(...at) + half(w), inside: true }] });
  return root.nav.ahead(items, d, eta, said).map(({ item, when }) => { const inside = when === "where you are now", where = inside ? when : ref ? `ahead on ${spoken(ref)}` : ref === null ? `near you, to the ${side(way)}` : "ahead on this road", min = Math.round(eta(item.a)); return { id: item.id, title: item.title, when: inside ? "Where you are now" : `${ref ? `Ahead on ${sign(ref)}` : ref === null ? `Near you, to the ${side(way)}` : "Ahead on this road"}, ${when}`, text: `${item.title} ${where}${inside || ref === null ? "" : min >= 3 ? `, in about ${min} minutes` : `, in ${root.nav.spoken(item.a - d)}`}.` } });
}
root.follow = { sort, due, heading, Z, tileOf, read, follow, route, go, sign, said: spoken };
})(globalThis);
