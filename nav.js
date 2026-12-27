// Following a route: where on it one is, what to say and when, and when one has left it. Nothing here touches the page
"use strict";
(root => {
const D = () => root.drive, MILE = 1609.344;
const U = () => root.units.set.km;
const round = m => { if (U()) return m < 950 ? [Math.max(50, Math.round(m / (m < 300 ? 50 : 100)) * (m < 300 ? 50 : 100)), "meters"] : [m < 9500 ? Math.round(m / 500) / 2 : Math.round(m / 1000), "km"]; const feet = m * 3.28084; if (feet < 950) return [Math.max(50, Math.round(feet / (feet < 300 ? 50 : 100)) * (feet < 300 ? 50 : 100)), "feet"]; const mi = m / MILE; return [mi < .375 ? "a quarter" : mi < .875 ? mi < .625 ? "half a" : "three quarters of a" : mi < 9.5 ? Math.round(mi * 2) / 2 : Math.round(mi), "mile"] };
const spoken = m => { const [v, u] = round(m); return u === "meters" ? `${v} meters` : u === "km" ? `${v} ${v === 1 ? "kilometer" : "kilometers"}` : u === "feet" ? `${v} feet` : v === "a quarter" ? "a quarter mile" : v === "half a" ? "half a mile" : typeof v === "string" ? `${v} mile` : `${v} ${v === 1 ? "mile" : "miles"}` };
const shown = m => { if (U()) return m < 950 ? `${Math.max(0, Math.round(m / 10) * 10)} m` : `${m < 9950 ? (m / 1000).toFixed(1) : Math.round(m / 1000)} km`; const feet = m * 3.28084; return feet < 950 ? `${Math.max(0, Math.round(feet / 50) * 50)} ft` : m / MILE < 9.95 ? `${(m / MILE).toFixed(1)} mi` : `${Math.round(m / MILE)} mi` };
const END = new Set([4, 5, 6]);
/** route: drive.read. state: { d, off, lost: no location for a while, turn: the next one, left: meters to it, speed (m/s), way, done } */
function follow(route, from = 0) {
  const near = D().index(route), s = { d: from, off: false, lost: false, turn: null, left: 0, speed: 0, way: null, done: false, stray: 0, at: null }; let last = null, away = 0, awaySince = 0, wrong = 0, jump = 0, said = new Set(), estimated = 0;
  function within(p, a, b, way, moving) {   // the best place on the part of the route from a to b: near, and in the direction of travel
    let best = null; const c = Math.cos(p[1] * Math.PI / 180), k = 111194.9; for (let i = D().seek(route.cum, Math.max(0, a)); i < route.shape.length - 1 && route.cum[i] <= b; i++) {
      const u = route.shape[i], v = route.shape[i + 1], ux = (v[0] - u[0]) * c * k, uy = (v[1] - u[1]) * k, px = (p[0] - u[0]) * c * k, py = (p[1] - u[1]) * k, n = ux * ux + uy * uy, f = n ? Math.min(1, Math.max(0, (px * ux + py * uy) / n)) : 0, off = Math.hypot(px - f * ux, py - f * uy), d = route.cum[i] + f * (route.cum[i + 1] - route.cum[i]), turn = moving && way !== null && n ? D().turned(way, D().bearing(u, v)) : 0, cost = off + (turn > 60 ? 40 : 0) + Math.abs(d - s.d) * .002; if (!best || cost < best.cost) best = { d, off, turn, cost };
    } return best;
  }
  const next = d => route.turns.find((t, k) => k > 0 && t.d > d + 4) ?? null;
  function talk() {   // what to say now, each thing once
    const out = [], t = s.turn, k = t && route.turns.indexOf(t), v = Math.max(s.speed, 3), prev = k > 0 ? route.turns[k - 1] : null;
    if (!said.has("start")) { said.add("start"); if (s.d < 60 && route.turns[0]) out.push({ kind: "turn", text: route.turns[0].now }) }
    if (prev && k > 1 && !said.has("after" + (k - 1)) && s.d > prev.d + 20) { said.add("after" + (k - 1)); if (s.left > Math.max(1.2 * MILE, v > 22 ? 4600 : 0) && prev.after && !said.has("end" + (k - 1))) out.push({ kind: "after", text: `Continue for ${spoken(s.left)}.` }) }
    if (t) {
      const end = END.has(t.type), now = Math.max(end ? 60 : 45, v * 9), mid = v > 22 ? 1200 : v > 13 ? 600 : 300, far = v > 22 ? 3400 : 0, tell = (key, text) => { said.add(key + k); out.push({ kind: "turn", text }) }, low = q => q[0].toLowerCase() + q.slice(1);
      if (!said.has("now" + k) && s.left <= now) { said.add("far" + k).add("mid" + k); tell("now", t.now) }
      else if (!said.has("mid" + k) && s.left <= mid && s.left > now * 1.5) { said.add("far" + k); tell("mid", `In ${spoken(s.left)}, ${low(t.soon)}`) }
      else if (far && !said.has("far" + k) && s.left <= far && s.left > mid * 1.5) tell("far", `In ${spoken(s.left)}, ${low(t.soon)}`);
    }
    return out;
  }
  function settle(t) { s.turn = next(s.d); s.left = s.turn ? s.turn.d - s.d : route.length - s.d; s.at = t; const k = route.ends.findIndex(e => Math.abs(e - s.d) < 45); let arrived = null; if (k >= 0 && !said.has("arrive" + k)) { said.add("arrive" + k); arrived = k === route.ends.length - 1 ? "end" : "stop"; if (arrived === "end") s.done = true } return arrived }
  /** fix: { lon, lat, acc (m), speed (m/s or null), way (degrees or null), t }. Gives { say: [{ kind, text }], arrived, left: just now off the route } */
  function feed(f) {
    if (s.done) return { say: [], arrived: null, left: false }; if (!(f.acc <= 150)) return tick(f.t); const p = [f.lon, f.lat], dt = last ? Math.max(.2, (f.t - last.t) / 1000) : 1; if (last && f.t <= last.t) return { say: [], arrived: null, left: false };
    const gone = last ? D().meters([last.lon, last.lat], p) : 0, speed = f.speed ?? (last ? gone / dt : 0), moving = speed > 2.5, way = f.way ?? (gone > 8 ? D().bearing([last.lon, last.lat], p) : s.way); s.speed = speed; if (moving) s.way = way; last = f; s.lost = false; estimated = 0;
    const slack = Math.min(130, Math.max(45, f.acc * 1.6)), here = within(p, s.d - 250, s.d + Math.max(400, speed * dt * 2.5 + 250), way, moving); let left = false;
    if (here && here.off <= slack) { s.d = moving || here.d > s.d || s.off ? here.d < s.d && s.d - here.d < 25 ? s.d : here.d : s.d; s.stray = here.off; wrong = moving && here.turn > 110 ? wrong + 1 : 0; away = 0; jump = 0; if (wrong < 6) s.off = false }
    else { const far = near(p, 40); if (far && far.d > s.d - 500 && D().turned(way ?? 0, D().spot(route, far.d).way) < 60 && ++jump >= 3) { s.d = far.d; away = 0; s.off = false; jump = 0 } else { if (!away) awaySince = f.t; if (moving || (here?.off ?? 999) > slack * 2) away++; s.stray = here?.off ?? 999 } }   // a part of the route farther on, after a shortcut
    if (!s.off && (away >= 3 && f.t - awaySince >= 3500 || wrong >= 6)) { s.off = true; left = true }
    const arrived = s.off ? null : settle(f.t); return { say: s.off ? [] : talk(), arrived, left };
  }
  /** Without a location, as in a tunnel: goes on at the last speed for up to 3 minutes */
  function tick(t) { if (s.done || !s.at || s.off) return { say: [], arrived: null, left: false }; const quiet = t - (last?.t ?? t); if (quiet < 3000) return { say: [], arrived: null, left: false }; s.lost = true; const dt = Math.min(5, (t - s.at) / 1000); if (s.speed > 3 && estimated < 180) { estimated += dt; s.d = Math.min(route.length - 60, s.d + s.speed * dt) } const arrived = settle(t); return { say: talk(), arrived, left: false } }
  return { state: s, feed, tick, route };
}
/** What is ahead, said once each in good time. items: [{ id, a (m on the route), level, words }], those of level 2 and more */
function ahead(items, d, eta, said) { return items.filter(q => { const m = q.a - d, min = eta(q.a); if (said.has(q.id) || m < 200 && !(q.inside && q.b > d) || !(min <= 15 || m <= 12 * MILE && min <= 20)) return false; said.add(q.id); return true }).map(q => { if (q.a - d < 200) return { kind: "ahead", item: q, when: "where you are now", text: `${q.words} where you are now.` }; const min = Math.round(eta(q.a)); return { kind: "ahead", item: q, when: `${min >= 3 ? `in about ${min} minutes, ` : "in "}${shown(q.a - d)}`, text: `${q.words}${min >= 3 ? ` in about ${min} minutes` : ` in ${spoken(q.a - d)}`}.` } }) }
/** A drive along a route as a phone would report it, for trying things out. wander(d, t): [lon, lat] or null for no location */
function* pretend(route, { from = 0, faster = 1, step = 1, noise = 4, t = 0, wander = null } = {}) { let k = 7; const chance = () => (k = k * 16807 % 2147483647) / 2147483647 - .5; for (let sec = D().spot(route, from).sec; ; sec += step * faster) { const i = Math.min(route.sec.length - 2, D().seek(route.sec, sec)), n = route.sec[i + 1] - route.sec[i], d = Math.min(route.length, route.cum[i] + (n ? Math.min(1, (sec - route.sec[i]) / n) : 1) * (route.cum[i + 1] - route.cum[i])), p = D().spot(route, d); t += step * 1000; const w = wander ? wander(d, p) : undefined; if (w === null) yield { t, none: true, d }; else yield { lon: (w ?? [p.lon])[0] + chance() * noise * 2.6e-5, lat: (w ?? [0, p.lat])[1] + chance() * noise * 1.8e-5, acc: 5 + noise, speed: n ? (route.cum[i + 1] - route.cum[i]) / n : 0, way: p.way, t, d }; if (sec >= route.time) return } }
root.nav = { follow, ahead, pretend, spoken, shown, MILE };
})(globalThis);
