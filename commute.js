// Commutes: a saved drive on chosen days of the week, there and back, looked at as far as the forecast reaches. The first part works without the page, for the app's check in the background (check.html)
"use strict";
(root => {
const D = root.drive, HOUR = 36e5, DAY = 24 * HOUR, HARD = 2, FRESH = 6 * HOUR, SIDES = ["out", "back"], pause = ms => new Promise(r => setTimeout(r, ms));
const clean = c => ({ days: [...new Set(c?.days ?? [1, 2, 3, 4, 5])].filter(d => d >= 0 && d < 7).sort(), out: /^\d\d:\d\d$/.test(c?.out) ? c.out : "07:30", back: /^\d\d:\d\d$/.test(c?.back) ? c.back : "17:00", ahead: +c?.ahead || 0 });
const same = (a, b) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));
/** Every way that begins from now on: [{ side, start, day }], by time. A way back before the way out is that of a night shift: on the next day */
function trips(c, now = Date.now()) {
  const { days, out, back, ahead } = clean(c), list = [], end = ahead ? now + ahead * DAY : Infinity, t0 = new Date(now), at = (i, hm) => { const [h, m] = hm.split(":"); return +new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + i, h, m) };
  for (let i = -1; i <= 16; i++) { const day = at(i, "00:00"); if (!days.includes(new Date(day).getDay())) continue; for (const [side, start] of [["out", at(i, out)], ["back", at(back <= out ? i + 1 : i, back)]]) if (start >= now && start < end) list.push({ side, start, day }) }
  return list.sort((a, b) => a.start - b.start);
}
/** The way back as places: turned around, and from a place rather than from where one is now */
const turned = places => places.slice().reverse().map(({ me, ...p }) => me ? { ...p, name: p.name ?? "Start" } : p);
/** How one way will be: { level: 0 to 3, score, items: [{ kind, level, words, t }] }, or null where the forecast does not reach. r has what gather() put there */
function judge(r, start, now = Date.now()) {
  if (!r?.all) return null; const p = D.plan(r, start), steps = D.steps(r, p, r.all); if (!steps[0].w || !steps.at(-1).w) return null;
  const items = D.spells(steps, r).map(s => ({ kind: s.kind, level: s.level, words: s.words, t: s.from })), soon = start - now < DAY; let score = D.starts(r, [], r.all, [start])[0]?.score ?? 0;
  for (const w of D.warningsOn(r.warned ?? [], r, p, now)) if (!w.over || start - now < DAY / 2) items.push({ kind: "alert", level: w.over ? 0 : w.level, words: w.title + (w.over ? ", ends before" : ""), t: D.timeAt(r, p, w.a) });
  for (const m of r.told ?? []) {   // a report without an end counts for a day, a closed road as long as it is reported
    const c = D.counts(m, r, p, now), k = m.r.kind; if (c === "no" || c === "now" && !soon && k !== "closed" || k === "limit" || (k === "work" || k === "surface") && m.r.level < 2) continue; if (k === "surface" && c === "now") continue;
    items.push({ kind: k, level: c === "now" && k === "closed" && !soon ? 2 : k === "closed" ? 3 : k === "chains" ? Math.min(3, m.r.level + 1) : k === "surface" ? m.r.level - 1 : k === "incident" ? 2 : 1, words: m.r.title + (c === "now" ? ", as reported now" : ""), t: D.timeAt(r, p, m.a) });
  }
  if (r.past && !items.some(q => q.kind === "surface")) { const q = steps.find(s => !(items.some(i => i.kind === "chains") && r.told.some(m => m.r.kind === "chains" && s.d >= m.a - 3000 && s.d <= m.b + 3000 && D.counts(m, r, p, now) !== "no")) && D.estimate(r.past, s.d, s.t) === "Snow or ice"); if (q) items.push({ kind: "surface", level: 1, words: "Snow or ice on the road possible", t: q.t }) }
  for (const q of root.traffic?.delays(r, p, root.traffic.of?.(r)) ?? []) items.push({ kind: "traffic", level: q.more >= 600 ? 1 : 0, words: `${q.road}: ${Math.round(q.more / 60)} min of delay in traffic`, t: D.timeAt(r, p, q.a) });
  const seen = new Set(), short = items.sort((a, b) => b.level - a.level || a.t - b.t).filter(q => !seen.has(q.words) && seen.add(q.words)); for (const q of short) if (!["snow", "ice", "rain", "wind", "blow", "fog", "storm"].includes(q.kind)) score += [0, 5, 30, 120][q.level];
  return { start, end: p.end, level: short[0]?.level ?? 0, score, items: short };
}
const judged = (c, now = Date.now()) => { const l = trips(c, now).map(t => ({ ...t, is: judge(t.side === "out" ? c.there : c.home, t.start, now) })); const last = l.findLastIndex(t => t.is); return l.slice(0, last + 1) };
/** What to say now, or null: { title, text, told }. A way is told once when it first looks hard, again if it gets worse, and once more in the 14 hours before. At night only what begins within 3 hours */
function news(name, list, told = {}, now = Date.now(), say = t => new Date(t).toLocaleString([], { weekday: "short", ...(t - now > 6 * DAY && { month: "short", day: "numeric" }), hour: "numeric", minute: "2-digit" })) {
  const next = {}, due = []; for (const t of list) { const k = t.side + t.start, was = told[k] ?? 0, near = t.start - now < 14 * HOUR, level = t.is?.level ?? 0; if (was) next[k] = was; if (level < HARD) continue; if (level > Math.floor(was) || near && was % 1 === 0) { due.push(t); next[k] = level + (near ? .5 : 0) } }
  const hour = new Date(now).getHours(); if (!due.length || (hour < 6 || hour >= 21) && !due.some(t => t.start - now < 3 * HOUR)) return null;
  const one = t => `${say(t.start)}, ${t.side}: ${t.is.items[0].words}`; return { title: due.length > 1 ? `${due.length} hard commutes ahead` : `${due[0].is.level > 2 ? "Dangerous" : "Hard"} commute ${say(due[0].start)}`, text: `${name}. ${due.slice(0, 4).map(one).join(". ")}${due.length > 4 ? `, and ${due.length - 4} more` : ""}.`, told: next };
}

// ---- Asking: the way back, the forecast, the warnings and the reports, for both ways. Few places, as the weather comes from a free service with a daily limit
const ask = (url, wait = 30000, more = {}) => backup.wanted(url) && navigator.onLine !== false ? backup.through(url, () => asked(url, wait, more), asked) : asked(url, wait, more), asked = async (url, wait = 30000, more = {}) => { const r = await fetch(url, { ...more, signal: AbortSignal.timeout(wait) }); if (!r.ok) throw Error(r.status); return r.json() }, server = async (path, body) => { const a = await ask(D.SERVER + path, 30000, { method: "POST", body: JSON.stringify(body) }); await pause(1100); return a };
const lean = r => ({ shape: r.shape, cum: r.cum, sec: r.sec, turns: r.turns, ends: r.ends, length: r.length, time: r.time, title: r.title, ...(r.names && { names: r.names }) }), most = r => Math.min(10, 3 + Math.round(r.length / 15e3));
async function forecast(r, c, now) {
  if (!r.places) { let list = D.heightList(r); try { list = D.heights(list, await (c.server ?? server)("height", D.heightAsk(list))) } catch {} r.places = root.trip.places(list, most(r)) }
  const days = c.ahead ? Math.min(16, c.ahead + 2) : 16, few = r.places.filter((_, i, l) => l.length < 6 || i % 2 === 0 || i === l.length - 1);
  r.all = D.readForecast(await ask(D.forecastAt(r.places).replace("forecast_days=16", `forecast_days=${days}`)), r.places, now); r.past = await root.lies.along(r, few, ask).catch(() => null) ?? r.past;
  await D.drifts(r, ask).catch(() => {});
}
/** Brings both ways of a saved drive up to date. every: the road reports, or null to leave those there are */
async function gather(d, c, every, route = server, now = Date.now()) {
  const out = d.routes[d.pick], work = { ...c, server: route }; if (!c.there || c.there.length !== out.length) c = { ...c, there: lean(out), home: null }; else c = { ...c, there: { ...c.there }, home: c.home && { ...c.home } };
  if (!c.home) c.home = lean(D.readAll(await route("route", D.question(turned(d.places))), turned(d.places))[0]);
  for (const s of ["there", "home"]) { const r = c[s]; await forecast(r, work, now); await root.alerts.onWay(r, ask); if (every) r.told = D.onRoute(r, every).filter(m => m.r.kind !== "limit") }
  return { ...c, at: now };
}
const change = async (id, f) => { const d = await root.keeping.get(id); if (!d) return null; const c = f(d.commute ?? null); if (c) d.commute = c; else delete d.commute; await root.keeping.put(d, true); return d };
/** Looks at every commute with notifications on; post(id, title, text) shows one */
async function check(post, reports, now = Date.now()) {
  const list = (await root.keeping.all()).filter(d => d.commute?.notify), said = []; let every; for (const d of list) try {
    let c = d.commute; const next = trips(c, now)[0]; if (!next) continue; const old = !c.there?.all || now - c.at > (next.start - now < 3 * HOUR ? HOUR : FRESH) || c.span !== undefined && c.span !== c.ahead;
    if (old) { every ??= await reports().catch(() => null); const got = await gather(d, c, every, server, now); const saved = await change(d.id, was => was && same(was, c) ? { ...got, notify: was.notify, told: was.told, span: got.ahead } : was); if (!saved) continue; c = saved.commute } if (!c?.there?.all || !c.notify) continue;
    if (next.start - now < HOUR) await root.jams?.want([next.side === "out" ? c.there : c.home]).catch(() => {}); const n = news(d.name, judged(c, now), c.told, now); if (!n) continue; await change(d.id, was => was && { ...was, told: n.told }); post(d.id, n.title, n.text); said.push(n);
  } catch {} return said;
}
root.commute = { clean, same, trips, turned, judge, judged, news, gather, change, check, HARD };
if (!root.ahead) return;

// ---- The page of a commute
const { el, date, clock } = ahead, P = planner, APP = root.RoadAheadApp, $ = id => document.getElementById(id), box = $("commute"), LEVEL = P.LEVEL, WORDS = ["Easy", "Take care", "Hard", "Dangerous"], NAMES = Array.from({ length: 7 }, (_, i) => { const d = new Date(2026, 1, 1 + i); return ["short", "long"].map(w => d.toLocaleDateString([], { weekday: w })) });
let d = null, c = null, busy = false, trouble = "", at = null, mine = 0, timer = 0; const real = () => ahead.data ? ahead.every : null, stop = () => { mine++; d = null };
const about = q => `${NAMES.filter((_, i) => clean(q).days.includes(i)).map(n => n[0]).join(", ")}`, sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString(), dayName = t => sameDay(t, Date.now()) ? "Today" : new Date(t).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
async function open(id) { const got = await keeping.get(id); if (!got) { P.toast("This drive is no longer there."); return } d = got; c = { ...d.commute, ...clean(d.commute) }; at = null; trouble = ""; if (!d.commute) await store(); ahead.low(false); ahead.show("commute"); ahead.pad(); P.draw([d.routes[d.pick]], 0); P.fit(d.routes[d.pick]); draw(); if (!c.there?.all || Date.now() - c.at > HOUR) load() }
const store = async () => { const id = d.id, now = c, got = await change(id, () => now); if (got && d?.id === id) d = got; plan() };
async function load() {
  const me = ++mine, id = d.id; busy = true; trouble = ""; draw(); try { const got = await gather(d, c, real(), P.server); if (me !== mine || d?.id !== id) return; c = { ...c, there: got.there, home: got.home, at: got.at, span: c.ahead }; await store() }
  catch (e) { if (me !== mine) return; trouble = e.code === 442 || e.code === 171 ? "No way back was found by road." : c.there?.all ? "The forecast could not be brought up to date." : "The forecast could not be loaded. Try again later." } if (me === mine) { busy = false; draw() }
}
const set = more => { const longer = "ahead" in more && c.span !== undefined && (more.ahead || 99) > (c.span || 99); c = { ...c, ...more }; at = null; store(); draw(); if (longer) { clearTimeout(timer); timer = setTimeout(load, 600) } };
/** The bars: one for each day and way, higher and redder for a harder one */
function bars(list) {
  const days = [...new Set(list.map(t => t.day))], top = Math.max(60, ...list.map(t => t.is?.score ?? 0)), pick = t => { at = t.side + t.start; draw(); box.querySelector(".ways [aria-pressed=true]")?.focus({ preventScroll: true }) };
  const line = side => el("div", { className: "ways", role: "group", ariaLabel: side === "out" ? "Out" : "Back" }, ...days.map(day => { const t = list.find(q => q.side === side && q.day === day); if (!t?.is) return el("span", {}, el("i", { className: t ? "none" : "" })); const i = el("i"); i.style.height = `${8 + 40 * Math.sqrt(t.is.score / top)}px`; i.style.background = LEVEL[t.is.level]; const said = `${dayName(t.start)}, ${side}, ${P.time(t.start)}: ${WORDS[t.is.level]}${t.is.items[0]?.level ? `, ${t.is.items[0].words}` : ""}`; return el("button", { title: said, ariaLabel: said, ariaPressed: String(at === side + t.start), onclick: () => pick(t) }, i) }));
  return [...SIDES.flatMap(s => { const q = list.find(t => t.side === s); return [el("p", { className: "way" }, el("b", { textContent: s === "out" ? "Out" : "Back" }), ` ${q ? P.time(q.start) : ""}`), line(s)] }), el("div", { className: "ways dates", ariaHidden: "true" }, ...days.map(v => el("span", {}, new Date(v).toLocaleDateString([], { weekday: days.length > 11 ? "narrow" : "short" }), el("small", { textContent: new Date(v).getDate() }))))];
}
function one(t) {
  const go = el("button", { className: "pill", textContent: "Open this drive", onclick: () => { const side = t.side, base = d, r = side === "out" ? null : c.home; stop(); P.show(); P.open(r ? { ...P.blank(), places: turned(base.places), routes: [structuredClone(r)], start: t.start, now: false } : { ...base, start: t.start, now: false }) } }), hard = t.is.items;
  return [el("h3", { textContent: `${dayName(t.start)}, ${t.side}` }), el("p", { className: "sum", textContent: `${WORDS[t.is.level]}. ${P.time(t.start)} to ${P.time(t.is.end)}` }), hard.length ? el("ul", { className: "line" }, ...hard.map(q => el("li", {}, el("time", { textContent: P.time(q.t) }), P.mark(q.kind), el("div", {}, el("b", { textContent: q.words }))))) : el("p", { className: "soft", textContent: "Nothing hard is forecast or reported." }), go];
}
function draw() {
  if (!d) return; if (c.there && trips(c)[0]?.start - Date.now() < HOUR) root.jams?.want([c.there, c.home]); const list = c.there?.all ? judged(c) : [], hard = list.filter(t => t.is?.level >= HARD), now = list.find(t => t.side + t.start === at) ?? hard[0] ?? list.find(t => t.is); if (now) at = now.side + now.start; const focus = document.activeElement?.dataset?.f;
  const clockIn = (k, name) => { const i = el("input", { type: "time", value: c[k], required: true, onchange: () => i.value ? set({ [k]: i.value }) : i.value = c[k] }); i.dataset.f = k; return el("label", {}, name, i) }, far = el("select", { onchange: () => set({ ahead: +far.value }) }, ...[[0, "As far as the forecast reaches"], [1, "1 day"], ...[2, 3, 5, 7, 10, 14].map(n => [n, `${n} days`])].map(([v, n]) => new Option(n, v))); far.value = c.ahead; far.dataset.f = "ahead";
  const bell = el("input", { type: "checkbox", role: "switch", checked: !!c.notify, onchange: () => ring(bell) }); bell.dataset.f = "bell"; const can = APP ? !!APP.commutes : !!root.Notification && !!navigator.serviceWorker, last = list.findLast(t => t.is);
  box.replaceChildren(el("button", { className: "back", textContent: "‹ Drives", onclick: () => { stop(); if (P.drive.id || P.drive.routes.length) P.drive = P.blank(); P.show(); P.draw() } }), el("h2", { textContent: d.name }),
    el("div", { className: "days7", role: "group", ariaLabel: "Days" }, ...NAMES.map(([n, long], i) => { const b = el("button", { textContent: n, title: long, ariaLabel: long, ariaPressed: String(c.days.includes(i)), onclick: () => set({ days: c.days.includes(i) ? c.days.filter(v => v !== i) : [...c.days, i].sort() }) }); b.dataset.f = "day" + i; return b })),
    el("div", { className: "when" }, clockIn("out", "Leave"), clockIn("back", "Return"), el("label", { className: "wide" }, "Look ahead", far)), ...(can ? [el("label", { className: "notify" }, bell, "Notify me of hard commutes")] : []), ...(can && !APP && c.notify ? [el("p", { className: "soft", textContent: "A browser can only check while Road Ahead is open. The Android app also checks in the background." })] : []),
    ...(trouble ? [el("div", { className: "warn", role: "alert" }, el("div", {}, trouble, el("br"), el("button", { className: "pill", textContent: "Try again", onclick: load })))] : []), ...(busy && !list.length ? [el("p", { className: "sum", role: "status", textContent: "Loading the forecast…" })] : []),
    ...(!c.days.length ? [el("p", { className: "soft", textContent: "Choose the days you drive." })] : list.length ? [el("h3", { textContent: hard.length ? `${hard.length} of ${list.filter(t => t.is).length} drives look hard` : "No hard drives ahead" }), ...bars(list), el("div", { className: "key" }, ...WORDS.map((n, i) => { const b = el("i"); b.style.background = LEVEL[i]; return el("span", {}, b, n) })), ...(now?.is ? one(now) : []), el("p", { className: "soft", textContent: `Forecast of ${ahead.ago(c.at)}, reaching ${dayName(last.start)}. Later days are less certain. Traffic is not included.${c.there.warnFailed || c.home.warnFailed ? " Weather warnings could not all be loaded." : ""}` })] : c.there?.all ? [el("p", { className: "soft", textContent: "No drives in this time." })] : []),
    el("button", { className: "link", textContent: "Remove this commute", onclick: async () => { if (!confirm("Remove the commute? The saved drive stays.")) return; const id = d.id; stop(); await change(id, () => null); plan(); P.drive = P.blank(); P.show(); P.draw() } })); if (focus) box.querySelector(`[data-f=${focus}]`)?.focus({ preventScroll: true });
}

// ---- Notifications: the app checks in the background, a browser while the page is open
async function ring(bell) {
  if (!bell.checked) { set({ notify: false }); return } if (APP) { set({ notify: true, told: {} }); APP.askNotes(); return }
  const ok = await Notification.requestPermission() === "granted"; if (!d) return; if (!ok) { P.toast("This browser blocks notifications from Road Ahead."); draw(); return } set({ notify: true, told: {} }); look();
}
const answered = root.roadAheadNotes; root.roadAheadNotes = ok => { answered?.(ok); if (!ok && d && c.notify) set({ notify: false }) };
const plan = async () => { if (APP?.commutes && !APP.car?.()) APP.commutes((await keeping.all().catch(() => [])).some(q => q.commute?.notify)) };
const post = (id, title, text) => { if (APP) APP.commute(id, title, text); else navigator.serviceWorker?.ready.then(w => w.showNotification(title, { body: text, icon: "icon.svg", tag: "commute" + id, data: { commute: id } })).catch(() => {}) };
let looking = false; const look = async () => { if (looking || APP || !navigator.onLine || !root.Notification || Notification.permission !== "granted") return; looking = true; try { await check(post, async () => real()) } finally { looking = false } };
setTimeout(() => { plan(); look() }, 15000); setInterval(look, 30 * 6e4); navigator.serviceWorker?.addEventListener("message", e => { if (e.data?.commute) open(e.data.commute) });
const linked = () => { const id = /^#commute=([\w-]+)$/.exec(location.hash)?.[1]; if (id) { history.replaceState(null, "", location.pathname + location.search); open(id) } }; addEventListener("hashchange", linked); linked();
{ const was = ahead.hooks.traffic; ahead.hooks.traffic = () => { was?.(); if (d && !box.hidden && !busy) draw() } }
root.commutes = { open, about, post, get shown() { return d?.id ?? null }, stop };
})(globalThis);
