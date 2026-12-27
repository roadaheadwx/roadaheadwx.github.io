// What the reader has saved, put in order: folders for places and drives, the window to name them, and the places on the map
"use strict";
(() => {
const { map, el, hooks, dressed, kept, keep, bubble } = ahead, EMPTY = { type: "FeatureCollection", features: [] }, spots = planner.spots, clean = s => String(s ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
const svg = (d, size = 21) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`, PEN = "M4 20l1-4.5L16.5 4 20 7.5 8.5 19z", FOLDER = "M3 6h6l2 2.5h10V19H3z", MARK = planner.MARK;
const pen = (title, onclick) => el("button", { type: "button", className: "x pen", title, ariaLabel: title, innerHTML: svg(PEN, 19), onclick });

// ---- The colors of the folders. Each gets the first one that no other has, and keeps it; the reader can choose another
const COLORS = [["Blue", "#2b78d8"], ["Pink", "#cf3f8d"], ["Green", "#4b8f2f"], ["Gold", "#c98a00"], ["Brown", "#8a5a3a"], ["Coral", "#dd5a49"], ["Violet", "#7a55cf"], ["Slate", "#5b7083"], ["Teal", "#0f8c80"]], PLAIN = "#0f8c80";
const colors = () => { const c = spots.read().colors; return c && typeof c === "object" ? c : {} }, colorOf = f => f ? colors()[f] ?? PLAIN : PLAIN;
/** Folders without a color get one. all: every folder there is */
function dye(all) { const c = colors(), lack = all.filter(f => f && !COLORS.some(q => q[1] === c[f])); if (!lack.length) return; spots.change(v => { v.colors = { ...v.colors }; for (const f of lack) { const n = h => all.filter(o => v.colors[o] === h).length; v.colors[f] = COLORS.slice(0, 8).reduce((a, b) => n(b[1]) < n(a[1]) ? b : a)[1] } }) }
function pickColor(f) {
  const now = colorOf(f); done?.(null); box.replaceChildren(el("h2", { id: "namingtitle", textContent: `Color of ${f}` }), el("div", { className: "swatches", role: "group", ariaLabel: "Colors" }, ...COLORS.map(([name, h]) => { const b = el("button", { type: "button", title: name, ariaLabel: name, ariaPressed: String(h === now), innerHTML: flag(h, 26), onclick() { box.close(); spots.change(v => { v.colors = { ...v.colors, [f]: h }; v.dyed = { ...v.dyed, [f]: Date.now() } }) } }); return b })), el("div", { className: "acts shut" }, el("button", { type: "button", className: "pill", textContent: "Cancel", onclick: () => box.close() })));
  box.setAttribute("aria-labelledby", "namingtitle"); if (!box.open) box.showModal(); box.querySelector("[aria-pressed=true]")?.focus();
}
const flag = (color, size = 22) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${MARK}" fill="${color}" stroke="#fff" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke"/></svg>`;

// ---- The window: a name, a folder, and to remove it. Answers { name, folder }, { gone: true } or null
const box = el("dialog", { id: "naming" }); document.body.append(box); let done = null;
box.addEventListener("close", () => { done?.(null); done = null });
/** The names of the folders: a folder is there as long as something is in it */
async function folders() { const all = [...spots.read().places, ...await keeping.all().catch(() => [])].map(q => q.folder).filter(Boolean); return [...new Set(all)].sort((a, b) => a.localeCompare(b)) }
async function edit({ title, name = "", folder = "", remove = "", foldered = true }) {
  const list = foldered ? await folders() : [], field = el("input", { value: name, maxLength: 60, autocomplete: "off", spellcheck: false, enterKeyHint: "done", required: true }), pick = el("select", {}, el("option", { value: "", textContent: "No folder" }), ...list.map(f => el("option", { value: "=" + f, textContent: f })), el("option", { value: "+", textContent: "New folder…" })), fresh = el("input", { maxLength: 60, autocomplete: "off", placeholder: "Name of the folder", ariaLabel: "Name of the folder", hidden: true, enterKeyHint: "done" });
  pick.value = folder ? "=" + folder : ""; pick.onchange = () => { fresh.hidden = pick.value !== "+"; if (!fresh.hidden) fresh.focus() };
  done?.(null); return new Promise(ok => {
    const end = v => { done = null; box.close(); ok(v) }, bin = remove && el("button", { type: "button", className: "pill", textContent: remove, onclick: () => { if (bin.dataset.sure) end({ gone: true }); else { bin.dataset.sure = "1"; bin.textContent = "Really remove?" } } });
    box.replaceChildren(el("h2", { id: "namingtitle", textContent: title }), el("form", { onsubmit(e) { e.preventDefault(); const n = clean(field.value); if (!n) { field.value = ""; field.reportValidity(); return } end({ name: n, folder: pick.value === "+" ? clean(fresh.value) : pick.value.slice(1) }) } }, el("label", {}, "Name", field), ...(foldered ? [el("label", {}, "Folder", pick), fresh] : []), el("div", { className: "acts shut" }, el("button", { className: "pill main", textContent: "Save" }), el("button", { type: "button", className: "pill", textContent: "Cancel", onclick: () => box.close() }), bin)));
    box.setAttribute("aria-labelledby", "namingtitle"); done = ok; if (!box.open) box.showModal(); field.focus(); field.select();
  });
}
const again = () => document.dispatchEvent(new Event("spots"));
async function editSpot(q) { const a = await edit({ title: "Saved place", name: q.name, folder: q.folder, remove: "Remove" }); if (!a) return; if (a.gone) spots.drop(q.id); else spots.set(q.id, a) }
async function changeDrive(id, f) { const d = await keeping.get(id); if (!d) return null; f(d); d.at = Date.now(); await keeping.put(d); return d }
async function editDrive(d, named) { const a = await edit({ title: "Saved drive", name: d.name, folder: d.folder, remove: "Remove" }); if (!a) return; if (a.gone) await keeping.drop(d.id); else { const now = await changeDrive(d.id, o => { o.name = a.name; o.folder = a.folder }); if (now) named?.(now) } again() }
/** Another name for a folder, or none: what is in it stays saved */
async function editFolder(f) {
  const a = await edit({ title: "Folder", name: f, remove: "Remove the folder", foldered: false }); if (!a || a.name === f) return; const to = a.gone ? "" : a.name; if (kept.unshown?.includes(f)) { kept.unshown = kept.unshown.filter(o => o !== f && o !== to); if (to) kept.unshown.push(to); keep() } if (unfolded.delete(f) && to) unfolded.add(to);
  for (const d of await keeping.all().catch(() => [])) if (d.folder === f) await changeDrive(d.id, o => { o.folder = to }); spots.change(v => { for (const p of v.places) if (p.folder === f) { p.folder = to; p.at = Date.now() } if (v.colors?.[f]) { v.colors = { ...v.colors }; v.dyed = { ...v.dyed }; if (to && !v.colors[to]) { v.colors[to] = v.colors[f]; v.dyed[to] = Date.now() } delete v.colors[f]; delete v.dyed[f] } }); again();
}

// ---- The lists of the planner. Without folders they are as they were. rows: [{ q, row }]
const unfolded = new Set();
function lists(places, drives) {
  const names = [...new Set([...places, ...drives].map(r => r.q.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b)), ul = rows => rows.length ? [el("ul", { className: "line saved" }, ...rows.map(r => r.row))] : [], of = (rows, f) => rows.filter(r => (r.q.folder || "") === f);
  const one = f => { const p = of(places, f), d = of(drives, f), change = pen(`Edit the folder ${f}`, e => { e.preventDefault(); e.stopPropagation(); editFolder(f) }), pic = el("button", { type: "button", className: "x dye", title: `Color of ${f}`, ariaLabel: `Color of ${f}`, innerHTML: svg(FOLDER, 24), onclick(e) { e.preventDefault(); e.stopPropagation(); pickColor(f) } }), e = el("details", { className: "folder", open: unfolded.has(f) }, el("summary", {}, pic, el("b", { textContent: f }), el("small", { textContent: String(p.length + d.length) }), change), ...ul([...p, ...d])); pic.style.setProperty("--dye", colorOf(f)); e.ontoggle = () => { e.open ? unfolded.add(f) : unfolded.delete(f) }; return e };
  const p = of(places, ""), d = of(drives, ""); return [...(names.length ? [el("h3", { textContent: "Folders" }), el("div", { className: "folders" }, ...names.map(one))] : []), ...(p.length ? [el("h3", { textContent: "Saved places" }), ...ul(p)] : []), ...(d.length ? [el("h3", { textContent: "Saved drives" }), ...ul(d)] : [])];
}

// ---- The places on the map
const guiding = () => document.body.classList.contains("guiding"), hidden = () => new Set(kept.unshown ?? []), shownIn = f => tick.checked && !hidden().has(f || ""); let list = [];
/** The folders with places in them; "" is for those in none */
const within = () => { const all = [...new Set(list.map(q => q.folder || ""))].sort((a, b) => !a - !b || a.localeCompare(b)); return all };
const line = ahead.group(el("i", { className: "minestar", innerHTML: flag(PLAIN, 24) }), "Saved places", on => { kept.mine = on; if (on && within().every(f => hidden().has(f))) kept.unshown = []; keep(); paint() }), tick = line.tick; line.box.id = "mineon"; tick.checked = kept.mine !== false; document.getElementById("ways").append(line.box);
function choose(f, on) {   // one folder. With all of them off, it is the only one that comes back
  const no = tick.checked ? hidden() : new Set(within()); on ? no.delete(f) : no.add(f); kept.unshown = [...no]; tick.checked = within().some(q => !no.has(q)); kept.mine = tick.checked; keep(); paint();
}
function menu() {
  const all = within(), n = all.filter(shownIn).length, some = all.length > 1; line.box.hidden = !list.length; line.open.disabled = !some; if (!some) { line.inner.hidden = true; line.open.setAttribute("aria-expanded", "false") }
  line.small.textContent = !some ? "" : !n ? "Not shown" : n === all.length ? `All ${all.length} folders` : `${n} of ${all.length} folders`; const at = [...line.inner.querySelectorAll("input")].indexOf(document.activeElement);
  line.inner.replaceChildren(...(some ? all.map(f => { const t = el("input", { type: "checkbox", checked: shownIn(f), onchange: () => choose(f, t.checked) }); t.setAttribute("role", "switch"); return el("label", {}, el("i", { className: "minestar", innerHTML: flag(colorOf(f), 22) }), el("span", { textContent: f || "Not in a folder" }), t) }) : [])); if (at >= 0) line.inner.querySelectorAll("input")[at]?.focus();
}
/** The sign in a color, drawn once for each style of the map. The foot of the pole is on the place */
function stamp(h) {   // by day with a soft shadow, at night with a white edge
  const name = "mine" + h; if (map.hasImage(name)) return name; const c = el("canvas", { width: 64, height: 64 }), g = c.getContext("2d"), p = new Path2D(MARK); g.scale(64 / 24, 64 / 24); if (document.documentElement.classList.contains("dark")) { g.lineJoin = "round"; g.lineWidth = 2.6; g.strokeStyle = "#fff"; g.stroke(p) } else { g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = 4; g.shadowOffsetY = 1.5 } g.fillStyle = h; g.fill(p); map.addImage(name, g.getImageData(0, 0, 64, 64), { pixelRatio: 2 }); return name }
function paint() {
  list = spots.read().places; menu(); if (!map.getSource?.("mine")) return;
  map.getSource("mine").setData({ type: "FeatureCollection", features: list.map((q, i) => ({ q, i })).filter(({ q }) => shownIn(q.folder)).map(({ q, i }) => ({ type: "Feature", properties: { i, name: q.name, icon: stamp(colorOf(q.folder)) }, geometry: { type: "Point", coordinates: [q.lon, q.lat] } })) });
}
const button = (textContent, onclick) => el("button", { className: "pill", textContent, onclick });
const card = q => bubble([q.lon, q.lat], [el("header", {}, el("div", {}, el("h2", { textContent: q.name }), el("div", { textContent: [q.more, q.folder].filter(Boolean).join(", ") }))), el("div", { className: "pills" }, button("Go here", () => planner.to(q, false)), button("Start here", () => planner.begin(q)), ...(planner.passing ? [button("Add as a stop", () => planner.to(q, true, 15))] : []), button("Edit", () => editSpot(q)))]);
const was = hooks.click; hooks.click = e => {
  const menu = document.getElementById("menu"); if (guiding() || !map.getLayer("mine") || !tick.checked || menu && !menu.hidden) return was?.(e); const near = [[e.point.x - 7, e.point.y - 7], [e.point.x + 7, e.point.y + 7]], f = map.queryRenderedFeatures(near, { layers: ["mine"] })[0], q = f && list[f.properties.i]; if (!q) return was?.(e); setTimeout(() => card(q)); return true;
};
dressed.push((under, night) => {
  map.addSource("mine", { type: "geojson", data: EMPTY });
  map.addLayer({ id: "mine", type: "symbol", source: "mine", layout: { "icon-image": ["get", "icon"], "icon-offset": [7.7, -13.3], "icon-size": ["interpolate", ["linear"], ["zoom"], 4, .7, 9, 1], "icon-allow-overlap": true, "text-field": ["step", ["zoom"], "", 7, ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 12.5, "text-anchor": "top", "text-offset": [0, .35], "text-optional": true, "text-max-width": 9 }, paint: ahead.ink() }); paint();
});
const dyed = async () => { try { dye(await folders()) } catch {} }, news = () => { paint(); dyed() };   // dye changes nothing once all have one
document.addEventListener("spots", news); document.addEventListener("drives", dyed); document.addEventListener("synced", dyed); addEventListener("storage", e => { if (e.key === "roadahead-places") paint() }); news();
window.mine = { edit, editSpot, editDrive, lists, pen, folders, colorOf };
})();
