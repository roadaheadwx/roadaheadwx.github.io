// What the reader has saved, put in order: folders for places and drives, the window to name them, and the places on the map
"use strict";
(() => {
const { map, el, hooks, dressed, kept, keep, bubble } = ahead, EMPTY = { type: "FeatureCollection", features: [] }, spots = planner.spots, clean = s => String(s ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
const svg = (d, size = 21) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`, PEN = "M4 20l1-4.5L16.5 4 20 7.5 8.5 19z", FOLDER = "M3 6h6l2 2.5h10V19H3z", STAR = "m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z";
const pen = (title, onclick) => el("button", { type: "button", className: "x pen", title, ariaLabel: title, innerHTML: svg(PEN, 19), onclick });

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
  const a = await edit({ title: "Folder", name: f, remove: "Remove the folder", foldered: false }); if (!a || a.name === f) return; const to = a.gone ? "" : a.name; if (unfolded.delete(f) && to) unfolded.add(to);
  for (const d of await keeping.all().catch(() => [])) if (d.folder === f) await changeDrive(d.id, o => { o.folder = to }); spots.change(v => { for (const p of v.places) if (p.folder === f) p.folder = to }); again();
}

// ---- The lists of the planner. Without folders they are as they were. rows: [{ q, row }]
const unfolded = new Set();
function lists(places, drives) {
  const names = [...new Set([...places, ...drives].map(r => r.q.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b)), ul = rows => rows.length ? [el("ul", { className: "line saved" }, ...rows.map(r => r.row))] : [], of = (rows, f) => rows.filter(r => (r.q.folder || "") === f);
  const one = f => { const p = of(places, f), d = of(drives, f), change = pen(`Edit the folder ${f}`, e => { e.preventDefault(); e.stopPropagation(); editFolder(f) }), pic = el("i", { innerHTML: svg(FOLDER) }), e = el("details", { className: "folder", open: unfolded.has(f) }, el("summary", {}, pic, el("b", { textContent: f }), el("small", { textContent: String(p.length + d.length) }), change), ...ul([...p, ...d])); e.ontoggle = () => { e.open ? unfolded.add(f) : unfolded.delete(f) }; return e };
  const p = of(places, ""), d = of(drives, ""); return [...(names.length ? [el("h3", { textContent: "Folders" }), el("div", { className: "folders" }, ...names.map(one))] : []), ...(p.length ? [el("h3", { textContent: "Saved places" }), ...ul(p)] : []), ...(d.length ? [el("h3", { textContent: "Saved drives" }), ...ul(d)] : [])];
}

// ---- The places on the map
const tick = el("input", { type: "checkbox", checked: kept.mine !== false, onchange: () => { kept.mine = tick.checked; keep(); paint() } }), guiding = () => document.body.classList.contains("guiding"); tick.setAttribute("role", "switch");
const line = el("label", { id: "mineon" }, el("i", { className: "minestar", innerHTML: svg(STAR, 24) }), el("span", { textContent: "Saved places" }), tick); document.getElementById("ways").append(line); let list = [];
function paint() {
  list = spots.read().places; line.hidden = !list.length; if (!map.getSource?.("mine")) return;
  map.getSource("mine").setData(!tick.checked ? EMPTY : { type: "FeatureCollection", features: list.map((q, i) => ({ type: "Feature", properties: { i, name: q.name }, geometry: { type: "Point", coordinates: [q.lon, q.lat] } })) });
}
const button = (textContent, onclick) => el("button", { className: "pill", textContent, onclick });
const card = q => bubble([q.lon, q.lat], [el("header", {}, el("div", {}, el("h2", { textContent: q.name }), el("div", { textContent: [q.more, q.folder].filter(Boolean).join(", ") }))), el("div", { className: "pills" }, button("Go here", () => planner.to(q, false)), button("Start here", () => planner.begin(q)), ...(planner.passing ? [button("Add as a stop", () => planner.to(q, true, 15))] : []), button("Edit", () => editSpot(q)))]);
const was = hooks.click; hooks.click = e => {
  const menu = document.getElementById("menu"); if (guiding() || !map.getLayer("mine") || !tick.checked || menu && !menu.hidden) return was?.(e); const near = [[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]], f = map.queryRenderedFeatures(near, { layers: ["mine"] })[0], q = f && list[f.properties.i]; if (!q) return was?.(e); setTimeout(() => card(q)); return true;
};
dressed.push((under, night) => {
  const name = night ? "mine-night" : "mine-day", [ink, edge] = night ? ["#2fb8ac", "#0b1110"] : ["#0f766e", "#fff"]; map.addSource("mine", { type: "geojson", data: EMPTY });
  if (!map.hasImage(name)) { const i = new Image(60, 60); i.onload = () => { if (!map.hasImage(name)) map.addImage(name, i, { pixelRatio: 2 }) }; i.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 24 24"><path d="${STAR}" fill="${ink}" stroke="${edge}" stroke-width="2.6" stroke-linejoin="round" paint-order="stroke"/></svg>`)}` }
  map.addLayer({ id: "mine", type: "symbol", source: "mine", layout: { "icon-image": name, "icon-size": ["interpolate", ["linear"], ["zoom"], 4, .7, 9, 1], "icon-allow-overlap": true, "text-field": ["step", ["zoom"], "", 7, ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 12.5, "text-anchor": "top", "text-offset": [0, 1.1], "text-optional": true, "text-max-width": 9 }, paint: { "text-color": night ? "#dfe8ef" : "#14202b", "text-halo-color": night ? "#17212b" : "#fff", "text-halo-width": 1.8 } }); paint();
});
document.addEventListener("spots", paint); addEventListener("storage", e => { if (e.key === "roadahead-places") paint() }); paint();
window.mine = { edit, editSpot, editDrive, lists, pen, folders };
})();
