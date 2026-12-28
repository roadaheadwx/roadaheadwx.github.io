// Ways around what is serious ahead: what is worth one, and whether another route is clearly better. Nothing here touches the page
"use strict";
(root => {
const D = () => root.drive, AREAL = new Set(["chains", "surface", "alert", "snow", "ice", "blow", "fog", "wind", "storm", "rain"]), REPORT = new Set(["closed", "chains", "incident", "surface", "work"]), KM = 1000;
/** Incidents are many, and most are small */
const GREAT = /major|serious|fatal|blocked|lanes? (is |are )?closed|all lanes|overturned|rollover|jackknife|multi|spill|slide|avalanche|flood/i;
/** Of the weather warnings only real ones: advisories and watches are everyday in winter, and the coast and the sea are not the road */
const real = q => q.kind !== "alert" || q.level >= 2 && q.warning?.sort === "warning" && !/coastal|surf|marine|gale|rip current|fire|avalanche|heat|freeze|frost/i.test(q.title);
/** What ahead is worth a look at another way: q as planner.onWay gives it */
const worth = q => !q.later && !q.over && (q.kind === "closed" || q.kind === "chains" || q.kind === "traffic" && q.more >= 600 || q.kind === "incident" && (q.r?.level >= 2 || GREAT.test(`${q.title} ${q.r?.text ?? ""}`)) || q.kind === "surface" && !q.guess && q.level >= 2 || AREAL.has(q.kind) && q.kind !== "surface" && q.level >= 2 && real(q));
const serious = (list, d, far = 25e4) => list.filter(q => worth(q) && q.a > d + 300 && q.a < d + far);
/** The one that matters most: the hardest, then the closest */
const first = list => list.reduce((a, q) => !a || q.level > a.level || q.level === a.level && q.a < a.a ? q : a, null);
/** The same thing as one that was seen before: the same report, or the same kind close by and no worse. Weather moves a little with each forecast */
const mark = (r, q) => { const s = D().spot(r, q.a); return { id: q.r?.id ?? null, kind: q.kind, level: q.level, at: [s.lon, s.lat] } };
const seen = (all, m) => all.some(o => o.kind === m.kind && o.level >= m.level && (o.id !== null && o.id === m.id || D().meters(o.at, m.at) < (AREAL.has(m.kind) ? 6e4 : 5 * KM)));
/** Places on the road that the other way must not use */
const spots = (r, q) => (q.b - q.a > 1500 ? [.1, .5, .9].map(f => q.a + f * (q.b - q.a)) : [(q.a + q.b) / 2]).map(d => { const s = D().spot(r, d); return [s.lon, s.lat] });
/** How much of a route is on small roads, in kilometers: a state road counts little, the first and last 3 km not at all */
function small(r, from = 0) { let n = 0; for (let k = 0; k < r.turns.length; k++) { const a = Math.max(r.turns[k].d, from + 3 * KM), b = Math.min(r.turns[k + 1]?.d ?? r.length, r.length - 3 * KM); if (b <= a) continue; const s = r.turns[k].streets; n += (b - a) / KM * (s.some(v => /^(I|US|TCH)[- ]?\d/.test(v)) ? 0 : s.some(v => /^[A-Z]{2,3}[- ]?\d/.test(v)) ? .15 : 1) } return n }
/** What the roads are made of, from the route server: r.made = { rough: unpaved, tiny: lanes, alleys and the like, minor: other small roads }, in kilometers, without the ends */
const made = edges => { const o = { rough: 0, tiny: 0, minor: 0 }, all = edges.reduce((n, e) => n + e.length, 0); let at = 0; for (const e of edges) { const mid = at + e.length / 2; at += e.length; if (mid < Math.min(3, all / 4) || mid > all - Math.min(3, all / 4)) continue; if (e.unpaved || /track|path/.test(e.use ?? "")) o.rough += e.length; else if (/residential|service|unclassified/.test(e.road_class ?? "")) o.tiny += e.length; else if (e.road_class === "tertiary") o.minor += e.length } return o };
const poor = r => !!r.made && (r.made.rough > .3 || r.made.tiny > 3), cost = r => r.made ? r.made.rough * 5 + r.made.tiny + r.made.minor * .3 + small(r) * .2 : small(r);
/** Where on r, after d, the other route leaves it; null if it never does */
function fork(r, d, alt) { const near = D().index(alt); for (let x = d; x <= r.length; x += 150) { const s = D().spot(r, x); if (!near([s.lon, s.lat], 60)) return Math.max(d, x - 150) } return null }
/** Whether the other route stays close to it: a road beside a snowy one is snowy too, also if no one says so */
function beside(r, q, alt, near = D().index(alt)) { if (!AREAL.has(q.kind)) return false; const n = Math.max(4, Math.min(40, Math.ceil((q.b - q.a) / 2000))); let on = 0; for (let i = 0; i <= n; i++) { const s = D().spot(r, q.a + (q.b - q.a) * i / n); let hit = false; for (const [x, y] of [[0, 0], [.012, 0], [-.012, 0], [0, .009], [0, -.009]]) hit ||= !!near([s.lon + x, s.lat + y], 1000); on += hit } return on / (n + 1) > .4 }
const long = q => Math.max(0, (q.to - q.from) / 6e4);   // minutes
/** How hard what lies ahead is, in about minutes one would drive longer to be spared it */
const burden = list => list.reduce((n, q) => n + (q.kind === "stop" || q.kind === "traffic" || q.later || q.over || q.level < 2 || !real(q) ? 0 : q.kind === "closed" ? 500 : (q.level >= 3 ? 30 : 12) * (1 + Math.min(3, long(q) / 30))), 0);
/** now, alt: { r, rest: seconds, list: what is ahead }. The gain, or null where the other way is not clearly better */
function better(q, now, alt) {
  if (alt.list.some(o => o.kind === "closed" && !o.later)) return null; const more = alt.rest - now.rest, a = burden(now.list), b = burden(alt.list);
  if (q.kind === "traffic") return more <= -300 && b <= a + 5 ? { more, gain: -more / 60 + a - b } : null; if (more > Math.max(1200, Math.min(5400, now.rest * .5))) return null;
  if (q.r && alt.list.some(o => o.r?.id === q.r.id) || beside(now.r, q, alt.r)) return null;
  if (q.kind === "chains" && alt.list.some(o => o.kind === "chains" && !o.later && o.level >= q.level)) return null;
  if (AREAL.has(q.kind) && q.kind !== "chains") { const sum = l => l.filter(o => o.kind === q.kind && real(o) && o.level >= Math.min(2, q.level)).reduce((n, o) => n + long(o), 0); if (sum(alt.list) > sum(now.list) / 2) return null }
  return b <= a * .6 ? { more, gain: a - b - more / 60 } : null;
}
/** The best of the other ways: short, spared, and on large roads. Small ones cost a minute for each kilometer; one over dirt roads or lanes comes only where there is no other */
function choose(q, now, alts, from = 0) { const own = small(now.r, from); return alts.map(alt => ({ alt, got: better(q, now, alt), small: small(alt.r) - own, poor: poor(alt.r) })).filter(o => o.got).map(o => ({ ...o, score: o.got.gain - Math.max(0, cost(o.alt.r) - (now.r.made ? cost(now.r) : own)) })).sort((a, b) => a.poor - b.poor || b.score - a.score)[0] ?? null }
const NAMES = { chains: "chain controls", surface: "snow or ice", traffic: "the traffic", closed: "the closure" }, name = q => `${NAMES[q.kind] ?? (q.kind === "alert" ? `the ${q.title}` : q.title.toLowerCase())}${q.text && q.kind !== "alert" && /\d/.test(q.text) ? ` on ${q.text}` : ""}`;
/** For the screen: { time, text }. silent: what is not known of the other way */
function words(q, best, lasts, silent = [], far = v => `${Math.round(v)} km`) { const w = best.alt.r.made, m = best.got.more, left = best.alt.list.find(o => worth(o) && o.kind !== "traffic"); return { time: m >= 60 ? `${lasts(m)} longer` : m <= -60 ? `${lasts(-m)} shorter` : "About as long", text: [`Avoids ${name(q)}`, left && `Still ahead: ${left.title.toLowerCase()}`, w?.rough > .3 ? `Includes ${far(w.rough)} of unpaved road` : best.poor ? `Includes ${far(w.tiny)} of small side roads` : (w ? w.minor + w.tiny : best.small) > 8 && "Uses smaller roads", ...silent].filter(Boolean).join(". ") + "." } }
root.detour = { worth, serious, first, mark, seen, spots, small, made, poor, fork, beside, burden, better, choose, name, words, REPORT };
})(globalThis);
