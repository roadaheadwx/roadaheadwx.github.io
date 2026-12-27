// Whole states and provinces kept on the phone: the app downloads their map and roads (Areas.java), roadwork.js finds routes in them. A website cannot read these files, so all this is only in the app
"use strict";
(() => {
const { el, map } = ahead, APP = window.RoadAheadApp, can = !!APP?.areas, D = drive, SHARE = .25, MB = b => b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`;
let have = {}, list = null, box = null, timer = 0, worker = null, count = 0; const waiting = new Map();
/** What is on the phone: { have: { WA: { made, bytes } }, doing: { ID: { done, all, held } }, free, cell, trouble } */
const state = () => { if (!can) return { have: {}, doing: {} }; const s = JSON.parse(APP.areas()); have = s.have; return s };

/** The downloaded regions for a drive between these places, or null when an end is in none. Along the way and to its sides those too that are there */
function covers(places) {
  if (!can || !places?.length || !Object.keys(have).length) return null; const at = p => ahead.stateAt(p.lon, p.lat), on = new Set(); for (const p of places) { const id = at(p); if (id && !have[id]) return null; if (id) on.add(id) } if (!on.size) return null;
  for (let i = 1; i < places.length; i++) { const a = places[i - 1], b = places[i], n = Math.max(4, Math.min(60, Math.ceil(D.meters([a.lon, a.lat], [b.lon, b.lat]) / 25000))), dx = b.lon - a.lon, dy = b.lat - a.lat; for (let k = 0; k <= n; k++) for (const s of [0, -SHARE / 2, SHARE / 2, -SHARE, SHARE]) { const w = s * Math.sin(Math.PI * k / n), id = at({ lon: a.lon + dx * k / n - dy * w, lat: a.lat + dy * k / n + dx * w }); if (id && have[id]) on.add(id) } }
  return [...on].sort();
}
function route(ids, question) {
  if (!worker) { worker = new Worker("roadwork.js"); worker.onmessage = e => { const w = waiting.get(e.data.id); waiting.delete(e.data.id); if (e.data.answer) w?.ok(e.data.answer); else w?.no(Object.assign(Error(e.data.error), { code: e.data.code })) }; worker.onerror = () => { for (const w of waiting.values()) w.no(Error("The downloaded roads could not be used.")); waiting.clear(); worker = null } }
  return new Promise((ok, no) => { waiting.set(++count, { ok, no }); worker.postMessage({ id: count, ids, question, metric: units.set.km }) });
}

// ---- The window: what there is, and what is on the phone
async function load() { if (list) return list; const r = await fetch("area/index.json"); if (!r.ok) throw Error(r.status); return list = (await r.json()).regions }
const button = (textContent, onclick, more = {}) => el("button", { className: "pill", textContent, onclick, ...more });
function row(id, s) {
  const r = list?.[id] ?? {}, own = s.have[id], going = s.doing[id], all = r.map ? r.map.bytes + r.roads.bytes : own?.bytes ?? 0, name = r.name ?? ahead.states[id] ?? id, newer = own && r.made && r.made > own.made;
  const say = going ? going.held ? `Waiting for ${s.cell ? "a connection" : "Wi-Fi"}, ${MB(going.done)} of ${MB(going.all)}` : going.done >= going.all ? "Checking…" : `${MB(going.done)} of ${MB(going.all)}` : own ? `${MB(own.bytes)}, map of ${new Date(own.made + "T12:00").toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}` : MB(all);
  const drop = button("Delete", () => { if (drop.textContent !== "Really delete?") { drop.textContent = "Really delete?"; return } APP.dropArea(id); draw() });
  return el("li", {}, el("span", {}, el("b", { textContent: name }), el("small", { textContent: say })), ...(going ? [button("Stop", () => { APP.dropArea(id); draw() })] : own ? [...(newer ? [button("Update", () => take(id))] : []), drop] : [button("Download", () => take(id), { ariaLabel: `Download ${name}` })]));
}
async function take(id) {
  const r = list[id], s = state(), need = r.map.bytes + r.roads.bytes; if (s.free < need * 1.05 + 2e8) { note(`There is not enough room: ${MB(need)} needed, ${MB(s.free)} free.`); return }
  note(""); APP.takeArea(id, JSON.stringify({ made: r.made, map: r.map, roads: r.roads })); draw(); keeping.looks().catch(() => note("The style of the map could not be kept yet. Open this window again with a connection."));
}
function note(t) { const p = box?.querySelector(".note"); if (p) p.textContent = t }
function draw() {
  if (!box?.open) return; const s = state(), c = map.getCenter(), here = ahead.stateAt(c.lng, c.lat), ids = Object.keys(list ?? s.have), mine = ids.filter(i => s.have[i] || s.doing[i]), rest = ids.filter(i => !mine.includes(i)), CANADA = new Set(["AB", "BC", "MB", "NB", "NL", "NT", "NS", "NU", "ON", "PE", "QC", "SK", "YT"]), part = (title, l) => l.length ? [el("h3", { textContent: title }), el("ul", { className: "line areas" }, ...l.map(i => row(i, s)))] : [];
  const scroll = box.scrollTop, cell = el("input", { type: "checkbox", checked: s.cell, onchange: () => { APP.cellAreas(cell.checked); draw() } }), text = box.querySelector(".note")?.textContent ?? "", held = document.activeElement?.closest?.("#areas li"); if (held && [...held.querySelectorAll("button")].some(b => b.textContent === "Really delete?")) return;   // a question is open
  box.replaceChildren(el("h2", { textContent: "Offline states and provinces" }), el("p", { textContent: "The whole map with every road. New routes can be planned in them without a connection." }), el("label", { className: "notify" }, cell, "Download over mobile data too"), el("p", { className: "note", role: "status", textContent: s.trouble || text }),
    ...part("On this phone", mine), ...part("Here", rest.filter(i => i === here)), ...part("United States", rest.filter(i => i !== here && !CANADA.has(i))), ...part("Canada", rest.filter(i => i !== here && CANADA.has(i))), el("p", { className: "soft", textContent: `${s.free ? `${MB(s.free)} free on this phone. ` : ""}Map data © OpenStreetMap contributors.` }), el("div", { className: "shut" }, button("Close", () => box.close()))); box.scrollTop = scroll; clearTimeout(timer); if (Object.keys(s.doing).length) timer = setTimeout(draw, 1500);
}
async function open() {
  if (!box) { box = el("dialog", { id: "areas" }); document.body.append(box); box.onclose = () => clearTimeout(timer) } box.replaceChildren(el("p", { className: "note" })); box.showModal(); draw(); try { await load(); draw() } catch { draw(); note("The list of regions could not be loaded. Is there a connection?") }
  if (Object.keys(have).length && navigator.onLine) keeping.looks().catch(() => {});
}
/** The states along a route whose map is not on the phone */
function lacks(r) { if (!can || !r?.shape?.length) return []; const s = state(), out = new Set(); for (let i = 0; i <= 40; i++) { const [lon, lat] = r.shape[Math.round((r.shape.length - 1) * i / 40)], id = ahead.stateAt(lon, lat); if (id && !s.have[id] && !s.doing[id]) out.add(id) } return [...out] }
if (can) {   // the first thing in the menu of the layers
  state(); const say = el("small"), b = el("button", { type: "button", id: "regions", className: "offline", onclick: () => { document.querySelector("#photo button").click(); open() } }, el("span", {}, "Offline maps", say)), tell = () => { const s = state(), n = Object.keys(s.have), going = Object.keys(s.doing).length; say.textContent = going ? "Downloading…" : n.length ? n.length > 2 ? `${n.length} states and provinces on this phone` : n.map(i => ahead.states[i] ?? i).join(", ") : "None on this phone yet" };
  b.insertAdjacentHTML("afterbegin", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7.5 11 12 15.500 16.500 11M4.500 20h15"/></svg>'); document.getElementById("layers").prepend(b); new MutationObserver(tell).observe(document.getElementById("layers"), { attributes: true, attributeFilter: ["hidden"] }); tell();
}
window.regions = { can, covers, lacks, route, open, state, get have() { return have } };
})();
