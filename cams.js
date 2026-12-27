// Road cameras: on the map, and along a route. cams.json (camsmake.js) says where they are; each picture comes from the agency itself, only when somebody looks at it. The first part has no page parts, so that Node can test it
"use strict";
(root => {
const RAD = Math.PI / 180, BY = 150, CELL = 100;   // meters beside the route; squares of a hundredth of a degree
/** The file as cameras: [{ src, name, lon, lat, views: [{ name, url }] }] */
const read = file => Object.entries(file.sources).flatMap(([src, s]) => s.list.map(([lon, lat, name, views]) => ({ src, name, lon, lat, views: views.map(([n, end]) => ({ name: n, url: s.base + end })) })));
/** Those by the route, in the order of the drive: { …, d, off } in meters */
function along(r, list) {
  const at = new Map(), out = new Map(), key = (x, y) => `${x}/${y}`; for (const q of list) { const k = key(Math.floor(q.lon * CELL), Math.floor(q.lat * CELL)); at.has(k) ? at.get(k).push(q) : at.set(k, [q]) }
  for (let i = 0; i < r.shape.length - 1; i++) {
    const a = r.shape[i], b = r.shape[i + 1], n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * CELL) || 1, near = new Set(); for (let k = 0; k <= n; k++) { const x = Math.floor((a[0] + (b[0] - a[0]) * k / n) * CELL), y = Math.floor((a[1] + (b[1] - a[1]) * k / n) * CELL); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const q of at.get(key(x + u, y + v)) ?? []) near.add(q) }
    for (const q of near) { const c = Math.cos(q.lat * RAD), ux = (b[0] - a[0]) * c, uy = b[1] - a[1], px = (q.lon - a[0]) * c, py = q.lat - a[1], m = ux * ux + uy * uy, f = m ? Math.min(1, Math.max(0, (px * ux + py * uy) / m)) : 0, off = Math.hypot(px - f * ux, py - f * uy) * RAD * 6371008.8; if (off <= BY && !(out.get(q)?.off <= off)) out.set(q, { ...q, off, d: r.cum[i] + f * (r.cum[i + 1] - r.cum[i]) }) }
  }
  return [...out.values()].sort((a, b) => a.d - b.d);
}
/** Another address each minute, so that no old picture is shown */
const fresh = (url, now) => `${url}${url.includes("?") ? "&" : "?"}t=${Math.floor(now / 6e4)}`;
root.cams = { read, along, fresh };
if (!root.ahead) return;

const { map, hooks, dressed, el, kept, keep } = ahead, FROM = 7, EMPTY = { type: "FeatureCollection", features: [] }, ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24"><rect x="1" y="1" width="22" height="22" rx="6" fill="#fff"/><rect x="2.2" y="2.2" width="19.6" height="19.6" rx="5" fill="#1f2a33"/><path fill="#fff" d="M5.5 8.6A1.6 1.6 0 0 1 7.100 7h6.300A1.600 1.600 0 0 1 15 8.600v6.800a1.600 1.600 0 0 1-1.600 1.600H7.100a1.600 1.600 0 0 1-1.600-1.600zM16 10.900l3-2.100v6.400l-3-2.100z"/></svg>`, picture = `data:image/svg+xml,${encodeURIComponent(ICON)}`;
const by = q => roads.SOURCES[q.src] ?? { by: "OHGO", page: "https://www.ohgo.com/" }, guiding = () => document.body.classList.contains("guiding");
const known = new WeakMap(); let file = null, list = [], trouble = "", timer; const load = () => file ??= fetch(window.RoadAheadApp?.get ? "/get/" + encodeURIComponent("https://roadaheadwx.github.io/cams.json") : "cams.json", { cache: "no-cache", signal: AbortSignal.timeout(30000) }).then(r => { if (!r.ok) throw Error(r.status); return r.json() }).then(f => list = read(f)).catch(e => { file = null; throw e });
// The switch among the layers of the road
const tick = el("input", { type: "checkbox", checked: !!kept.cams, onchange() { kept.cams = tick.checked; keep(); paint() } }), said = el("small"); tick.setAttribute("role", "switch");
document.getElementById("ways").append(el("label", {}, el("img", { src: picture, alt: "", className: "camsign" }), el("span", {}, "Cameras", said), tick));
const tell = () => { said.textContent = trouble || (tick.checked && map.getZoom() < FROM ? "Zoom in to see them" : "Live pictures of the road") };
async function paint() {
  tell(); const on = tick.checked && !guiding(); if (map.getLayer("cams")) map.setLayoutProperty("cams", "visibility", on ? "visible" : "none"); if (!on) return;
  try { await load(); trouble = "" } catch { trouble = "They could not be loaded" } tell(); map.getSource("cams")?.setData({ type: "FeatureCollection", features: list.map((q, i) => ({ type: "Feature", properties: { i }, geometry: { type: "Point", coordinates: [q.lon, q.lat] } })) });
}
const clock = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
/** The picture of one view, with the time it was loaded */
function shot(q, lazy) {
  const img = el("img", { alt: "", ...(lazy ? { loading: "lazy" } : {}) }), note = el("span", { className: "soft" }), a = el("a", { className: "shot", target: "_blank", rel: "noopener" }, img); img.referrerPolicy = "no-referrer"; let view = 0;
  img.onload = () => { a.classList.remove("none"); note.textContent = `Loaded ${clock()}` }; img.onerror = () => { a.classList.add("none"); note.textContent = navigator.onLine ? "No picture right now" : "Pictures need a connection" };
  const turn = (n = view) => { view = n; const v = q.views[n], u = fresh(v.url, Date.now()); img.alt = [q.name, v.name].filter(Boolean).join(", "); a.href = v.url; if (img.src !== u) img.src = u }; turn(); return { a, note, turn, get name() { return q.views[view].name } };
}
/** The camera's card on the map. Its picture is asked for again every minute while it is open */
function card(q, go) {
  const s = shot(q), what = el("span"), n = q.views.length, name = k => q.views[k].name || (n > 1 ? `View ${k + 1}` : ""), picks = n < 2 ? [] : q.views.map((_, k) => el("button", { type: "button", textContent: name(k).replace(/^Looking /, "").replace(/^./, c => c.toUpperCase()), onclick: () => view(k) })), view = k => { s.turn(k); what.textContent = name(k); picks.forEach((b, i) => b.setAttribute("aria-pressed", String(i === k))) }; view(0);
  const box = el("div", { className: "cam" }, el("h2", { textContent: q.name }), s.a, ...(n > 1 ? [el("div", { className: "views", role: "group", ariaLabel: "Views of this camera" }, ...picks)] : [what]), el("p", {}, s.note, " ", el("a", { href: by(q).page, target: "_blank", rel: "noopener", textContent: by(q).by }))); ahead.bubble([q.lon, q.lat], [box], go);
  clearInterval(timer); timer = setInterval(() => { if (!box.isConnected) clearInterval(timer); else if (!document.hidden) s.turn() }, 61e3);
}
/** The cameras on the way of a route, for its page: closed until asked for */
function strip(r) {
  const row = el("div", { className: "strip", tabIndex: 0, role: "group", ariaLabel: "Cameras on the way" }), head = el("summary", { textContent: "Cameras on the way" }), box = el("details", { className: "camway", hidden: true }, head, row); box.open = !!strip.open;
  const fill = found => { if (!box.open || row.childElementCount) return; row.append(...found.map(q => { const s = shot(q, true), b = el("button", { type: "button", title: "Show on the map", onclick: () => { if (ahead.phone.matches) ahead.low(true); ahead.pad(); card(q, true); map.easeTo({ center: [q.lon, q.lat], zoom: Math.max(map.getZoom(), 12), duration: matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 700 }) } }, s.a.firstChild, el("b", { textContent: `${units.far(q.d)} ${units.mi}` }), el("span", { textContent: q.name })); return b })) };
  load().then(all => { const found = known.get(r) ?? along(r, all); known.set(r, found); if (!found.length) return; head.textContent = `Cameras on the way (${found.length})`; box.hidden = false; fill(found); box.ontoggle = () => { strip.open = box.open; fill(found) } }).catch(() => {}); return box;
}
const was = hooks.click; hooks.click = e => { if (guiding() || !tick.checked || !map.getLayer("cams")) return was?.(e); const f = map.queryRenderedFeatures([[e.point.x - 8, e.point.y - 8], [e.point.x + 8, e.point.y + 8]], { layers: ["cams"] })[0], q = f && list[f.properties.i]; if (!q) return was?.(e); setTimeout(() => card(q)); return true };
dressed.push((under, night) => {
  map.addSource("cams", { type: "geojson", data: EMPTY }); if (!map.hasImage("cam")) { const i = new Image(48, 48); i.onload = () => { if (!map.hasImage("cam")) map.addImage("cam", i, { pixelRatio: 2 }) }; i.src = ahead.soft(night ? picture.replace("1f2a33", "56697a") : picture) }   // the dark box would be lost on the dark map
  map.addLayer({ id: "cams", type: "symbol", source: "cams", minzoom: FROM, layout: { visibility: "none", "icon-image": "cam", "icon-size": ["interpolate", ["linear"], ["zoom"], 7, .7, 11, .95], "icon-padding": 3 } }, map.getLayer("points") ? "points" : undefined); paint();
});
map.on("zoomend", tell); new MutationObserver(() => { if (tick.checked && map.getLayer("cams") && (map.getLayoutProperty("cams", "visibility") === "none") !== guiding()) paint() }).observe(document.body, { attributeFilter: ["class"] }); tell();
Object.assign(root.cams, { load, card, strip });
})(globalThis);
